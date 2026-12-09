import { derivePilotChannel } from './Lacp';
import { deriveSpanningTree, isStpLinkForwarding } from './SpanningTree';
import { activeLearnedMacs } from '../vendors/eltex-mes/traffic';
import { hasUnsavedChanges } from './ConfigPersistence';
import { formatFirewallPacketProbe, hasVerifiedFirewallPacket } from './FirewallPacketTracer';
import { checkVlanPath } from './VlanPath';
import { checkSviIpv4Reachability } from './SviIpv4Reachability';
import { checkHostIpv4Reachability } from './HostIpv4Reachability';
import { AclRuleEntry, DeviceState, GoalCheckResult, GoalPredicate, NetworkState } from './types';

function deviceOf(state: NetworkState, id: string): DeviceState | undefined {
  return state.devices[id];
}

function ipv4ToUint32(ip: string): number | null {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return null;
  let out = 0;
  for (const seg of parts) {
    if (!/^\d+$/.test(seg)) return null;
    const n = Number(seg);
    if (n < 0 || n > 255) return null;
    out = ((out << 8) | n) >>> 0;
  }
  return out;
}

function wildcardMatchesIpv4(ifIp: string, netIp: string, wildcard: string): boolean {
  const a = ipv4ToUint32(ifIp);
  const b = ipv4ToUint32(netIp);
  const w = ipv4ToUint32(wildcard);
  if (a === null || b === null || w === null) return false;
  const mask = (~w) >>> 0;
  return ((a & mask) >>> 0) === ((b & mask) >>> 0);
}

function sameIpv4Subnet(ipA: string, prefixA: number, ipB: string, prefixB: number): boolean {
  if (prefixA !== prefixB) return false;
  const a = ipv4ToUint32(ipA);
  const b = ipv4ToUint32(ipB);
  if (a === null || b === null) return false;
  const mask = prefixA === 0 ? 0 : (~0 << (32 - prefixA)) >>> 0;
  return ((a & mask) >>> 0) === ((b & mask) >>> 0);
}

function activeOspfAreaForInterface(dev: DeviceState, ifName: string): number | null {
  if (!dev.ospf) return null;
  const iface = dev.interfaces[ifName];
  if (!iface?.adminUp || !iface.ipv4?.address) return null;
  if (dev.ospf.passiveInterfaces.some((p) => p.toLowerCase() === ifName.toLowerCase())) return null;
  for (const net of dev.ospf.networks) {
    if (wildcardMatchesIpv4(iface.ipv4.address, net.network, net.wildcard)) {
      return net.area;
    }
  }
  return null;
}

function countLiveOspfFullNeighbors(state: NetworkState, dev: DeviceState, requiredArea?: number): number {
  let count = 0;
  for (const link of state.links) {
    if (!link.up) continue;
    const isA = link.a === dev.id;
    const isB = link.b === dev.id;
    if (!isA && !isB) continue;
    const localIfName = isA ? link.aIf : link.bIf;
    const peer = state.devices[isA ? link.b : link.a];
    const peerIfName = isA ? link.bIf : link.aIf;
    if (!peer || !peer.ospf) continue;
    const myArea = activeOspfAreaForInterface(dev, localIfName);
    const peerArea = activeOspfAreaForInterface(peer, peerIfName);
    if (myArea === null || peerArea === null || myArea !== peerArea) continue;
    if (requiredArea !== undefined && myArea !== requiredArea) continue;
    const myIp = dev.interfaces[localIfName]?.ipv4;
    const peerIp = peer.interfaces[peerIfName]?.ipv4;
    if (!myIp || !peerIp || myIp.address === peerIp.address) continue;
    if (!sameIpv4Subnet(myIp.address, myIp.prefix, peerIp.address, peerIp.prefix)) continue;
    if (dev.ospf?.routerId && peer.ospf.routerId && dev.ospf.routerId === peer.ospf.routerId) continue;
    count += 1;
  }
  return count;
}

export interface AclProbePacket {
  readonly protocol: 'tcp' | 'udp' | 'icmp' | 'ip';
  readonly srcIp: string;
  readonly dstIp: string;
  readonly dstPort?: string;
}

function normalizeAclPort(port: string): string {
  const lower = port.trim().toLowerCase();
  if (lower === 'telnet') return '23';
  if (lower === 'ssh') return '22';
  if (lower === 'www' || lower === 'http') return '80';
  if (lower === 'https') return '443';
  if (lower === 'dns' || lower === 'domain') return '53';
  return lower;
}

function aclAddressMatches(spec: string | undefined, packetIp: string): boolean {
  const raw = (spec ?? 'any').trim().toLowerCase();
  if (!raw || raw === 'any' || raw === '0.0.0.0' || raw === '0.0.0.0 255.255.255.255') return true;
  if (raw.startsWith('host ')) {
    return raw.slice(5).trim() === packetIp;
  }
  const parts = raw.split(/\s+/);
  if (parts.length === 1) {
    return parts[0] === packetIp;
  }
  if (parts.length === 2) {
    return wildcardMatchesIpv4(packetIp, parts[0], parts[1]);
  }
  return false;
}

/** Shared first-match Cisco ACL evaluator over concrete control packets (with implicit deny any). */
export function evaluateAclPacket(
  rules: readonly AclRuleEntry[],
  packet: AclProbePacket
): { verdict: 'permit' | 'deny'; matchedRule?: AclRuleEntry; implicitDeny: boolean } {
  for (const rule of rules) {
    const rp = (rule.protocol ?? 'ip').toLowerCase();
    const pp = packet.protocol.toLowerCase();
    const protoOk = rp === 'ip' || rp === pp;
    if (!protoOk) continue;
    if (!aclAddressMatches(rule.src, packet.srcIp)) continue;
    if (!aclAddressMatches(rule.dst, packet.dstIp)) continue;
    if (rule.eqPort) {
      if (!packet.dstPort) continue;
      if (normalizeAclPort(rule.eqPort) !== normalizeAclPort(packet.dstPort)) continue;
    }
    return { verdict: rule.action, matchedRule: rule, implicitDeny: false };
  }
  return { verdict: 'deny', implicitDeny: true };
}

/** The exercise filters only Telnet. IOS uses the first matching ACE. */
export function checkTelnetOnlyFilter(rules: readonly AclRuleEntry[]): 'missing-deny' | 'missing-permit' | 'wrong-order' | 'ready' {
  const deny = rules.findIndex((rule) => rule.action === 'deny' && rule.protocol === 'tcp' &&
    rule.src === 'any' && rule.dst === 'any' && normalizeAclPort(rule.eqPort ?? '') === '23');
  const permit = rules.findIndex((rule) => rule.action === 'permit' && rule.protocol === 'ip' &&
    rule.src === 'any' && rule.dst === 'any' && !rule.eqPort);
  if (deny === -1) return rules.length === 0 ? 'missing-deny' : 'wrong-order';
  if (deny !== 0) return 'wrong-order';
  if (permit === -1) return rules.length === 1 ? 'missing-permit' : 'wrong-order';
  return permit === 1 ? 'ready' : 'wrong-order';
}

export function evaluatePredicate(state: NetworkState, p: GoalPredicate): GoalCheckResult {
  const dev = 'device' in p ? deviceOf(state, p.device) : undefined;

  switch (p.type) {
    case 'eltex.hostProbe': {
      const path = checkHostIpv4Reachability(state, p.fromHost, p.toHost);
      const learned = dev?.vendor === 'eltex-mes' ? activeLearnedMacs(state, dev) : [];
      const passed = path.reachable && path.vlanId === p.vlanId && [p.fromHost, p.toHost].every(id =>
        Object.values(state.devices[id]?.interfaces ?? {}).some(nic =>
          learned.some(row => row.vlanId === p.vlanId && row.mac === nic.mac)));
      return { predicate: p, passed, detail: passed
        ? 'Трафик прошёл, оба MAC изучены в VLAN ' + p.vlanId
        : 'Подтвердите связь ПК1 ↔ ПК2 трафиком в VLAN ' + p.vlanId };
    }
    case 'ipv4.hostReachable': {
      const result = checkHostIpv4Reachability(state, p.fromHost, p.toHost, p.viaRouter);
      return { predicate: p, passed: result.reachable, detail: result.detail };
    }
    case 'link.physicalDown': {
      const passed = state.links[p.linkIndex]?.up === false;
      return { predicate: p, passed, detail: passed ? 'Линк основного пути физически отключён' : 'Линк основного пути ещё подключён' };
    }
    case 'lacp.pilotPath': {
      const channel = derivePilotChannel(state);
      const count = channel?.selected.size ?? 0;
      const cableCuts = channel && [...channel.members.keys()].filter(link => !link.up).length;
      const path = checkHostIpv4Reachability(state, p.fromHost, p.toHost);
      const passed = channel?.protocol === 'LACP' && channel.members.size === 2 &&
        [...channel.members.values()].every(member => member.configured === 'LACP') && path.reachable && path.vlanId === p.vlanId &&
        (p.oneCableDown ? count === 1 && cableCuts === 1 : count + (cableCuts ?? 0) === 2);
      return { predicate: p, passed, detail: passed
        ? `VLAN ${p.vlanId} проходит через согласованный LACP (портов: ${count})`
        : 'Нужен согласованный LACP с рабочим путём VLAN' +
          (p.oneCableDown ? ' и ровно одним физически отключённым кабелем' : '') };
    }
    case 'stp.failover': {
      const failed = state.links[p.failedLinkIndex];
      const backup = state.links[p.backupLinkIndex];
      if (failed?.up !== false || !backup?.up) {
        return { predicate: p, passed: false, detail: 'Основной линк должен быть отключён, резервный — подключён' };
      }
      const tree = deriveSpanningTree(state);
      const bridge = tree.bridges[p.backupDevice];
      const backupPort = backup.a === p.backupDevice ? backup.aIf : backup.b === p.backupDevice ? backup.bIf : null;
      const path = checkHostIpv4Reachability(state, p.fromHost, p.toHost);
      const passed = !!backupPort && bridge?.rootDevice === p.rootDevice && bridge.rootPort === backupPort &&
        isStpLinkForwarding(state, tree, backup, p.vlanId) && path.reachable && path.vlanId === p.vlanId;
      return { predicate: p, passed, detail: passed ? 'Резерв стал корневым путём; VLAN проходит между ПК'
        : 'Резерв ещё не ведёт к нужному корню или VLAN не проходит между ПК' };
    }
    case 'stp.bridgePriority': {
      const ok = dev?.stp?.priority === p.priority;
      return { predicate: p, passed: ok,
        detail: ok ? `${dev?.hostname}: CST bridge priority ${p.priority}`
          : `${dev?.hostname ?? p.device}: ожидается CST bridge priority ${p.priority}` };
    }
    case 'ipv4.sviReachable': {
      const result = checkSviIpv4Reachability(state, p.device, p.destination);
      return { predicate: p, passed: result.kind === 'remote', detail: result.detail };
    }
    case 'l2.vlanReachable': {
      const result = checkVlanPath(state, p.vlanId, p.fromDevice, p.fromIf, p.toDevice, p.toIf);
      return { predicate: p, passed: result.reachable, detail: result.detail };
    }
    case 'config.saved': {
      const explicitlySaved = (dev?.startupSavedCount ?? 0) > 0;
      const ok = !!dev && explicitlySaved && !hasUnsavedChanges(dev);
      return { predicate: p, passed: ok, detail: ok
        ? `${dev.hostname}: running-config сохранена в startup-config`
        : !explicitlySaved
        ? `${dev?.hostname ?? p.device}: конфигурация ещё не сохранена. Выполните copy running-config startup-config`
        : `${dev?.hostname ?? p.device}: есть несохранённые изменения. Выполните copy running-config startup-config` };
    }
    case 'hostname': {
      const ok = !!dev && dev.hostname.toLowerCase() === p.hostname.toLowerCase();
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `Hostname = ${p.hostname}`
          : `Ожидался hostname ${p.hostname}, сейчас ${dev?.hostname ?? '—'}`,
      };
    }
    case 'mode': {
      const current = dev?.modeCtx.mode;
      const ok = !!current && p.modes.includes(current);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `Режим ${current}`
          : `Режим сейчас ${current ?? '—'}, нужен один из: ${p.modes.join(', ')}`,
      };
    }
    case 'privilege': {
      const ok = !!dev && dev.privilege >= p.min;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `Privilege ≥ ${p.min}`
          : `Privilege сейчас ${dev?.privilege ?? 0}, нужно ≥ ${p.min}`,
      };
    }
    case 'vlan.exists': {
      const vlan = dev?.vlans[p.vlanId];
      const exists = !!vlan;
      const nameOk = p.name ? vlan?.name?.toLowerCase() === p.name.toLowerCase() : true;
      const ok = exists && nameOk;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `VLAN ${p.vlanId}${p.name ? ` (${p.name})` : ''} есть`
          : `Нет VLAN ${p.vlanId}${p.name ? ` с именем ${p.name}` : ''}`,
      };
    }
    case 'if.admin': {
      const iface = dev?.interfaces[p.ifName];
      const ok = !!iface && iface.adminUp === p.up;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${p.ifName} admin ${p.up ? 'up' : 'down'}`
          : `${p.ifName}: ожидался admin ${p.up ? 'up' : 'down'}`,
      };
    }
    case 'if.switchportMode': {
      const iface = dev?.interfaces[p.ifName];
      const ok = iface?.switchport?.mode === p.mode;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${p.ifName} mode ${p.mode}`
          : `${p.ifName}: mode сейчас ${iface?.switchport?.mode ?? 'unset'}, нужен ${p.mode}`,
      };
    }
    case 'if.accessVlan': {
      const iface = dev?.interfaces[p.ifName];
      const ok =
        iface?.switchport?.mode === 'access' && iface.switchport.accessVlan === p.vlanId;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${p.ifName} access VLAN ${p.vlanId}`
          : `${p.ifName}: access VLAN сейчас ${iface?.switchport?.accessVlan ?? '—'}, нужен ${p.vlanId}`,
      };
    }
    case 'if.ipv4': {
      const iface = dev?.interfaces[p.ifName];
      const ok = iface?.ipv4?.address === p.address && iface?.ipv4?.prefix === p.prefix;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${p.ifName} ${p.address}/${p.prefix}`
          : `${p.ifName}: сейчас ${iface?.ipv4 ? `${iface.ipv4.address}/${iface.ipv4.prefix}` : 'без IP'}`,
      };
    }
    case 'if.trunkAllowed': {
      const iface = dev?.interfaces[p.ifName];
      const configured = iface?.switchport?.trunkAllowed;
      const allowed = p.taggedOnly
        ? configured?.filter(vlan => vlan !== (iface?.switchport?.nativeVlan ?? 1))
        : configured;
      const isTrunk = iface?.switchport?.mode === 'trunk';
      const need = [...p.vlans].sort((a, b) => a - b);
      const have = [...(allowed ?? [])].sort((a, b) => a - b);
      const ok = isTrunk && allowed !== undefined &&
        need.length === have.length && need.every((v, i) => v === have[i]);
      const missing = isTrunk && allowed !== undefined ? need.filter((vlan) => !have.includes(vlan)) : [];
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${p.ifName} trunk allowed ${need.join(',')}`
          : `${p.ifName}: allowed сейчас ${isTrunk && allowed === undefined ? 'all' : have.join(',') || 'none'}, нужно ${need.join(',')}` +
            (missing.length ? `. Отсутствуют VLAN ${missing.join(',')}. Полная запись заменяет список. Используйте add, чтобы сохранить уже разрешённые VLAN.` : ''),
      };
    }
    case 'route.exists': {
      const routes = dev?.routes ?? [];
      const found = routes.find((r) => {
        if (r.prefix !== p.prefix || r.prefixLen !== p.prefixLen) return false;
        if (p.nextHop && r.nextHop !== p.nextHop) return false;
        return true;
      });
      const ok = !!found;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `Маршрут ${p.prefix}/${p.prefixLen}${p.nextHop ? ` via ${p.nextHop}` : ''}`
          : `Нет маршрута ${p.prefix}/${p.prefixLen}${p.nextHop ? ` via ${p.nextHop}` : ''}`,
      };
    }
    case 'if.description': {
      const desc = dev?.interfaces[p.ifName]?.description?.trim() ?? '';
      const ok = desc.length > 0 && (!p.contains || desc.toLowerCase().includes(p.contains.toLowerCase()));
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname} ${p.ifName}: description "${desc}"`
          : `${dev?.hostname ?? p.device} ${p.ifName}: задайте description${p.contains ? ` (с текстом "${p.contains}")` : ''}`,
      };
    }
    case 'device.banner': {
      const ok = Boolean(dev?.bannerMotd && dev.bannerMotd.trim().length > 0);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: banner motd настроен`
          : `${dev?.hostname ?? p.device}: настройте предупреждающий banner motd`,
      };
    }
    case 'device.enableSecret': {
      const ok = Boolean(dev?.enableSecret && dev.enableSecret.length >= 4);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: enable secret задан`
          : `${dev?.hostname ?? p.device}: задайте enable secret (мин. 4 символа)`,
      };
    }
    case 'device.passwordEncryption': {
      const ok = dev?.servicePasswordEncryption === true;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: service password-encryption включён`
          : `${dev?.hostname ?? p.device}: включите service password-encryption`,
      };
    }
    case 'device.defaultGateway': {
      const ok = dev?.defaultGateway === p.gateway;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: ip default-gateway ${p.gateway}`
          : `${dev?.hostname ?? p.device}: настройте ip default-gateway ${p.gateway}`,
      };
    }
    case 'device.ipRouting': {
      const ok = dev?.ipRouting === true;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: L3 ip routing активирован`
          : `${dev?.hostname ?? p.device}: включите ip routing в глобальной конфигурации`,
      };
    }
    case 'device.sshReady': {
      const domainOk = p.domainName
        ? dev?.domainName?.toLowerCase() === p.domainName.toLowerCase()
        : Boolean(dev?.domainName);
      const userOk = Object.entries(dev?.users ?? {}).some(([username, user]) =>
        (p.username === undefined || username === p.username) &&
        (p.userPrivilege === undefined || user.privilege === p.userPrivilege)
      );
      const sshOk = dev?.sshVersion === 2 && (!p.requireRsa || Boolean(dev.sshRsaKeyBits));
      const vty = dev?.lines?.['vty 0 4'];
      const timeoutOk = p.execTimeoutMinutes === undefined ||
        (vty?.execTimeout === p.execTimeoutMinutes && (vty.execTimeoutSeconds ?? 0) === 0);
      const vtyOk = Boolean(vty?.loginLocal && vty.transportInput?.includes('ssh') && !vty.transportInput?.includes('telnet'));
      const ok = domainOk && userOk && sshOk && vtyOk && timeoutOk;
      const extraRequirements = [
        p.userPrivilege === undefined ? undefined : `username ${p.username ?? '<имя>'} privilege ${p.userPrivilege}`,
        p.requireRsa ? 'crypto key generate rsa' : undefined,
        p.execTimeoutMinutes === undefined ? undefined : `exec-timeout ${p.execTimeoutMinutes} 0`,
      ].filter(Boolean).map((command) => `, ${command}`).join('');
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: SSHv2 + VTY (login local, transport input ssh) готов`
          : `${dev?.hostname ?? p.device}: завершите настройку SSHv2 (domain-name, username, ip ssh version 2, line vty 0 4 -> login local + transport input ssh${extraRequirements})`,
      };
    }
    case 'if.nativeVlan': {
      const swp = dev?.interfaces[p.ifName]?.switchport;
      const ok = swp?.mode === 'trunk' && swp.nativeVlan === p.vlanId;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname} ${p.ifName}: Native VLAN ${p.vlanId}`
          : `${dev?.hostname ?? p.device} ${p.ifName}: назначьте switchport trunk native vlan ${p.vlanId}`,
      };
    }
    case 'if.portSecurity': {
      const ps = dev?.interfaces[p.ifName]?.portSecurity;
      const maxOk = p.max !== undefined ? ps?.maximum === p.max : true;
      const violOk = p.violation !== undefined ? ps?.violation === p.violation : true;
      const stickyOk = p.sticky !== undefined ? ps?.sticky === p.sticky : true;
      const ok = Boolean(ps?.enabled) && maxOk && violOk && stickyOk;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname} ${p.ifName}: Port-Security активен (max ${ps?.maximum ?? 1}, ${ps?.violation ?? 'shutdown'}${ps?.sticky ? ', sticky' : ''})`
          : `${dev?.hostname ?? p.device} ${p.ifName}: настройте switchport port-security${p.max ? ` max ${p.max}` : ''}${p.violation ? ` violation ${p.violation}` : ''}${p.sticky ? ' sticky' : ''}`,
      };
    }
    case 'if.stpEdge': {
      const iface = dev?.interfaces[p.ifName];
      const stp = iface?.stp;
      const pfOk = p.portfast ? stp?.portfast === true : true;
      const bgOk = p.bpduguard ? stp?.bpduguard === true : true;
      const accessOk = !p.portfast || iface?.switchport?.mode === 'access';
      const ok = accessOk && pfOk && bgOk;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname} ${p.ifName}: STP Edge (${p.portfast ? 'PortFast' : ''}${p.portfast && p.bpduguard ? ' + ' : ''}${p.bpduguard ? 'BPDU Guard' : ''})`
          : !accessOk
            ? `${p.ifName}: PortFast засчитывается только на клиентском порту в режиме access.`
            : `${dev?.hostname ?? p.device} ${p.ifName}: включите ${[p.portfast && 'spanning-tree portfast', p.bpduguard && 'spanning-tree bpduguard enable'].filter(Boolean).join(' и ')}`,
      };
    }
    case 'if.channelGroup': {
      const cg = dev?.interfaces[p.ifName]?.channelGroup;
      const ok = cg?.id === p.groupId && (!p.mode || cg.mode === p.mode);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname} ${p.ifName}: channel-group ${p.groupId} mode ${cg?.mode}`
          : `${dev?.hostname ?? p.device} ${p.ifName}: добавьте в channel-group ${p.groupId}${p.mode ? ` mode ${p.mode}` : ''}`,
      };
    }
    case 'if.dot1q': {
      const iface = dev?.interfaces[p.ifName];
      const ok = iface?.dot1qVlan === p.vlanId;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname} ${p.ifName}: encapsulation dot1Q ${p.vlanId}`
          : `${dev?.hostname ?? p.device} ${p.ifName}: задайте encapsulation dot1Q ${p.vlanId}`,
      };
    }
    case 'ospf.configured': {
      const ospf = dev?.ospf;
      const pidOk = ospf?.processId === p.processId;
      const ridOk = p.routerId ? ospf?.routerId === p.routerId : true;
      const areaNets = ospf?.networks.filter((n) => (p.area !== undefined ? n.area === p.area : true)) ?? [];
      // Match OSPF network statements against real admin-up IPv4 interfaces on the device
      const matchedIfs = new Set<string>();
      const validAreaNets = areaNets.filter((n) => {
        let hits = false;
        for (const [ifName, iface] of Object.entries(dev?.interfaces ?? {})) {
          if (iface.adminUp && iface.ipv4?.address && wildcardMatchesIpv4(iface.ipv4.address, n.network, n.wildcard)) {
            matchedIfs.add(ifName);
            hits = true;
          }
        }
        return hits;
      });
      const requiredNets = p.minNetworks ?? 1;
      const netOk = validAreaNets.length >= requiredNets && matchedIfs.size >= requiredNets;
      const passiveOk = p.passiveIf
        ? Boolean(ospf?.passiveInterfaces.some((i) => i.toLowerCase() === p.passiveIf!.toLowerCase()))
        : true;
      const liveNeighbors = dev ? countLiveOspfFullNeighbors(state, dev, p.area) : 0;
      const nbrOk = p.minNeighbors !== undefined ? liveNeighbors >= p.minNeighbors : true;
      const ok = Boolean(pidOk && ridOk && netOk && passiveOk && nbrOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: OSPF ${p.processId} готов (${matchedIfs.size} интерфейсов в area ${p.area ?? 0}${ospf?.routerId ? `, RID ${ospf.routerId}` : ''}${p.minNeighbors ? `, FULL-соседей: ${liveNeighbors}` : ''})`
          : `${dev?.hostname ?? p.device}: настройте router ospf ${p.processId}${p.routerId ? `, router-id ${p.routerId}` : ''}${p.minNetworks ? `, мин. ${p.minNetworks} реальных сетей/интерфейсов в area ${p.area ?? 0}` : ''}${p.passiveIf ? `, passive-interface ${p.passiveIf}` : ''}${!nbrOk && p.minNeighbors ? ` (FULL-соседей: ${liveNeighbors}/${p.minNeighbors} — проверьте линк и соседа)` : ''}`,
      };
    }
    case 'acl.rule': {
      const rules = dev?.acls?.[p.aclId] ?? [];
      const hasMatchingEntry = rules.some(
        (r) =>
          r.action === p.action &&
          (!p.protocol || r.protocol.toLowerCase() === p.protocol.toLowerCase()) &&
          (!p.eqPort || (r.eqPort !== undefined && normalizeAclPort(r.eqPort) === normalizeAclPort(p.eqPort)))
      );

      // Evaluate concrete control flows with full Cisco first-match semantics
      let flowsOk = false;
      let blockedProbeNote = '';
      const rawProto = (p.protocol ?? 'ip').toLowerCase();
      if (p.action === 'permit' && rawProto === 'ip' && !p.eqPort) {
        const generalProbes: Array<{ label: string; pkt: AclProbePacket }> = [
          { label: 'HTTPS (TCP/443)', pkt: { protocol: 'tcp', srcIp: '10.30.0.50', dstIp: '198.51.100.10', dstPort: '443' } },
          { label: 'HTTP (TCP/80)', pkt: { protocol: 'tcp', srcIp: '10.30.0.50', dstIp: '198.51.100.10', dstPort: '80' } },
          { label: 'SSH (TCP/22)', pkt: { protocol: 'tcp', srcIp: '10.30.0.50', dstIp: '198.51.100.10', dstPort: '22' } },
          { label: 'DNS (UDP/53)', pkt: { protocol: 'udp', srcIp: '10.30.0.50', dstIp: '8.8.8.8', dstPort: '53' } },
          { label: 'ICMP', pkt: { protocol: 'icmp', srcIp: '10.30.0.50', dstIp: '8.8.8.8' } },
        ];
        const failedProbe = generalProbes.find((g) => evaluateAclPacket(rules, g.pkt).verdict !== 'permit');
        flowsOk = !failedProbe;
        if (failedProbe) blockedProbeNote = ` (блокируется ${failedProbe.label})`;
      } else {
        const probeProto: AclProbePacket['protocol'] =
          rawProto === 'tcp' || rawProto === 'udp' || rawProto === 'icmp' ? rawProto : 'tcp';
        const res = evaluateAclPacket(rules, {
          protocol: probeProto,
          srcIp: '10.30.0.50',
          dstIp: '198.51.100.10',
          dstPort: p.eqPort ?? (probeProto === 'tcp' ? '443' : probeProto === 'udp' ? '53' : undefined),
        });
        flowsOk = res.verdict === p.action && !res.implicitDeny;
        if (hasMatchingEntry && !flowsOk) blockedProbeNote = ' (перекрыто более ранним правилом!)';
      }

      const ok = hasMatchingEntry && flowsOk;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: ACL ${p.aclId} корректно применяет ${p.action} ${p.protocol ?? 'rule'}${p.eqPort ? ` eq ${p.eqPort}` : ''} (first-match OK)`
          : `${dev?.hostname ?? p.device}: проверьте порядок и правило в access-list ${p.aclId}: ${p.action} ${p.protocol ?? ''}${p.eqPort ? ` eq ${p.eqPort}` : ''}${blockedProbeNote}`.trim(),
      };
    }
    case 'if.accessGroup': {
      const iface = dev?.interfaces[p.ifName];
      const applied = p.direction === 'in' ? iface?.accessGroupIn : iface?.accessGroupOut;
      const rules = dev?.acls?.[p.aclId] ?? [];
      if (p.requireTelnetOnlyFilter && checkTelnetOnlyFilter(rules) !== 'ready') {
        const hasPermit = rules.some((rule) => rule.action === 'permit');
        return {
          predicate: p,
          passed: false,
          detail: !hasPermit
            ? `ACL ${p.aclId}: implicit deny блокирует весь IP-трафик, включая SSH, если привязать список без permit. Перед привязкой добавьте deny tcp any any eq 23, затем permit ip any any.`
            : `ACL ${p.aclId}: перед привязкой проверьте порядок правил: сначала deny tcp any any eq 23, затем permit ip any any.`,
        };
      }
      const ok = applied === p.aclId;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname} ${p.ifName}: ip access-group ${p.aclId} ${p.direction}`
          : `${dev?.hostname ?? p.device} ${p.ifName}: примените ip access-group ${p.aclId} ${p.direction}`,
      };
    }
    case 'dhcp.pool': {
      const pool = dev?.dhcpPools?.[p.poolName];
      const netOk = p.network ? pool?.network === p.network : Boolean(pool?.network);
      const maskOk = p.mask ? pool?.mask === p.mask : true;
      const gwOk = p.defaultRouter ? pool?.defaultRouter === p.defaultRouter : Boolean(pool?.defaultRouter);
      const dnsOk = p.dnsServer ? pool?.dnsServer === p.dnsServer : true;
      const excludedIntervals: Array<[number, number]> = [];
      for (const raw of dev?.dhcpExcluded ?? []) {
        const parts = raw.trim().split(/[\s-]+/).filter(Boolean);
        if (parts.length === 1) {
          const n = ipv4ToUint32(parts[0]);
          if (n !== null) excludedIntervals.push([n, n]);
        } else if (parts.length >= 2) {
          const s = ipv4ToUint32(parts[0]);
          const e = ipv4ToUint32(parts[1]);
          if (s !== null && e !== null) excludedIntervals.push([Math.min(s, e), Math.max(s, e)]);
        }
      }
      excludedIntervals.sort((a, b) => a[0] - b[0]);
      const coversRange = (s: number, e: number): boolean => {
        if (s > e) return false;
        let coveredUntil = s - 1;
        for (const [lo, hi] of excludedIntervals) {
          if (hi < s) continue;
          if (lo > coveredUntil + 1) return false;
          if (hi > coveredUntil) coveredUntil = hi;
          if (coveredUntil >= e) return true;
        }
        return coveredUntil >= e;
      };
      let exOk = true;
      if (p.excludedRange) {
        const start = ipv4ToUint32(p.excludedRange.start);
        const end = ipv4ToUint32(p.excludedRange.end);
        exOk = start !== null && end !== null && coversRange(start, end);
      } else if (p.requireExcluded) {
        const anchorIp = p.defaultRouter ?? pool?.defaultRouter;
        const anchor = anchorIp ? ipv4ToUint32(anchorIp) : null;
        exOk = anchorIp ? anchor !== null && coversRange(anchor, anchor) : excludedIntervals.length > 0;
      }
      let available = true;
      if (p.requireAvailableAddress) {
        const network = pool?.network ? ipv4ToUint32(pool.network) : null;
        const mask = pool?.mask ? ipv4ToUint32(pool.mask) : null;
        if (network === null || mask === null) {
          available = false;
        } else {
          const hostMask = (~mask) >>> 0;
          const base = (network & mask) >>> 0;
          const broadcast = (base | hostMask) >>> 0;
          available = hostMask > 1 && (hostMask & (hostMask + 1)) === 0 &&
            !coversRange(base + 1, broadcast - 1);
        }
      }
      const configured = Boolean(pool) && netOk && maskOk && gwOk && dnsOk && exOk;
      const ok = configured && available;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: DHCP-пул ${p.poolName} настроен (${pool?.network}${pool?.mask ? ` ${pool.mask}` : ''}, GW ${pool?.defaultRouter})`
          : configured
            ? `${dev?.hostname ?? p.device}: в DHCP-пуле ${p.poolName} нет адресов для выдачи. Проверьте диапазоны excluded-address.`
            : `${dev?.hostname ?? p.device}: настройте ip dhcp pool ${p.poolName}${p.excludedRange ? ` + excluded-address ${p.excludedRange.start} ${p.excludedRange.end}` : p.requireExcluded ? ' + excluded-address' : ''}`,
      };
    }
    case 'hsrp.group': {
      const h = dev?.interfaces[p.ifName]?.hsrp?.[p.group];
      const vipOk = h?.vip === p.vip;
      const priority = h?.priority ?? 100;
      const prioOk = (p.priority === undefined || priority === p.priority) &&
        (p.minPriority === undefined || priority >= p.minPriority);
      const preOk = p.preempt ? h?.preempt === true : true;
      const ok = vipOk && prioOk && preOk;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname} ${p.ifName}: HSRP #${p.group} VIP ${p.vip} (prio ${h?.priority ?? 100}${h?.preempt ? ', preempt' : ''})`
          : `${dev?.hostname ?? p.device} ${p.ifName}: настройте standby ${p.group} ip ${p.vip}${p.priority !== undefined ? ` priority ${p.priority}` : p.minPriority !== undefined ? ` priority >= ${p.minPriority}` : ''}${p.preempt ? ' + preempt' : ''}`,
      };
    }
    case 'aaa.tacacs': {
      const aaa = dev?.aaa;
      const serverOk = p.serverName
        ? aaa?.tacacsServer?.name === p.serverName && Boolean(aaa?.tacacsServer?.address) && Boolean(aaa?.tacacsServer?.key)
        : Boolean(aaa?.tacacsServer?.address);
      const acctOk = p.requireAccounting ? aaa?.accountingCommands15 === true : true;
      const ok = Boolean(aaa?.newModel && serverOk && aaa?.authLoginTacacs && aaa?.authzExecTacacs && acctOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: AAA TACACS+ (${aaa?.tacacsServer?.name ?? 'ISE'}) + аудит команд настроены`
          : `${dev?.hostname ?? p.device}: настройте aaa new-model, tacacs server${p.serverName ? ` ${p.serverName}` : ''}, auth/authz${p.requireAccounting ? ' и accounting commands 15' : ''}`,
      };
    }
    case 'nac.dot1x': {
      const d = dev?.interfaces[p.ifName]?.dot1x;
      const hostOk = p.hostMode ? d?.hostMode === p.hostMode : true;
      const mabOk = p.requireMab ? d?.mab === true : true;
      const accessOk = p.accessMode ? d?.accessMode === p.accessMode : true;
      const ok = Boolean(dev?.dot1xSystemAuth && d?.portControl === 'auto' && d?.paeAuthenticator && hostOk && mabOk && accessOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname} ${p.ifName}: 802.1X NAC (${d?.hostMode ?? 'auto'}${d?.mab ? ' + MAB' : ''}${d?.accessMode ? `, ${d.accessMode}` : ''})`
          : `${dev?.hostname ?? p.device} ${p.ifName}: настройте dot1x system-auth-control, 802.1X authenticator${p.hostMode ? ` (${p.hostMode})` : ''}${p.requireMab ? ' + MAB' : ''}${p.accessMode ? ` + ${p.accessMode}` : ''}`,
      };
    }
    case 'eem.applet': {
      const app = dev?.eemApplets?.[p.appletName];
      const patOk = p.patternContains
        ? Boolean(app?.syslogPattern?.toLowerCase().includes(p.patternContains.toLowerCase()))
        : Boolean(app?.syslogPattern);
      const ok = Boolean(app && patOk && app.actions.length > 0);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: EEM applet ${p.appletName} активен (${app?.actions.length} action)`
          : `${dev?.hostname ?? p.device}: создайте event manager applet ${p.appletName} с event syslog pattern и action`,
      };
    }
    case 'vrf.configured': {
      const vrf = dev?.vrfs?.[p.vrfName];
      const rdOk = p.rd ? vrf?.rd === p.rd : Boolean(vrf?.rd);
      const afOk = p.requireAfIpv4 ? vrf?.ipv4Af === true : true;
      const ifOk = p.ifName ? dev?.interfaces[p.ifName]?.vrfForwarding === p.vrfName : true;
      const ok = Boolean(vrf && rdOk && afOk && ifOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: VRF ${p.vrfName} (RD ${vrf?.rd})${p.ifName ? ` привязан к ${p.ifName}` : ''}`
          : `${dev?.hostname ?? p.device}: настройте vrf definition ${p.vrfName}${p.rd ? ` rd ${p.rd}` : ''}${p.requireAfIpv4 ? ' + address-family ipv4' : ''}${p.ifName ? ` и vrf forwarding на ${p.ifName}` : ''}`,
      };
    }
    case 'bgp.configured': {
      const bgp = dev?.bgp;
      const asnOk = bgp?.asn === p.asn;
      const nbrOk = p.neighborIp
        ? Boolean(bgp?.neighbors.some((n) => n.ip === p.neighborIp && (!p.remoteAs || n.remoteAs === p.remoteAs)))
        : true;
      const vrfOk = p.vrfRedistribute ? bgp?.vrfFamilies[p.vrfRedistribute]?.redistributeConnected === true : true;
      const ok = Boolean(asnOk && nbrOk && vrfOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: BGP AS ${p.asn}${p.neighborIp ? ` neighbor ${p.neighborIp}` : ''}${p.vrfRedistribute ? ` + VRF ${p.vrfRedistribute} redistribute` : ''}`
          : `${dev?.hostname ?? p.device}: настройте router bgp ${p.asn}${p.neighborIp ? ` neighbor ${p.neighborIp} remote-as ${p.remoteAs ?? ''}` : ''}${p.vrfRedistribute ? ` + address-family ipv4 vrf ${p.vrfRedistribute}` : ''}`,
      };
    }
    case 'multicast.pim': {
      const mc = dev?.multicast;
      const rpOk = mc?.rpAddress === p.rpAddress;
      const igmpOk = p.requireIgmpSnooping ? mc?.igmpSnooping === true : true;
      const pimIfOk = p.pimIfName ? dev?.interfaces[p.pimIfName]?.pimMode === 'sparse-mode' : true;
      const ok = Boolean(mc?.routing && rpOk && igmpOk && pimIfOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: PIM Sparse-Mode (RP ${p.rpAddress}${mc?.igmpSnooping ? ', IGMP Snooping' : ''})`
          : `${dev?.hostname ?? p.device}: включите ip multicast-routing, RP ${p.rpAddress}${p.requireIgmpSnooping ? ', ip igmp snooping' : ''}${p.pimIfName ? ` и ip pim sparse-mode на ${p.pimIfName}` : ''}`,
      };
    }
    case 'qos.classMap': {
      const cm = dev?.qos?.classMaps?.[p.name];
      const ok = Boolean(cm && cm.matchDscp.some((d) => d.toLowerCase() === p.dscp.toLowerCase()));
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: class-map ${p.name} (match dscp ${p.dscp})`
          : `${dev?.hostname ?? p.device}: создайте class-map match-any ${p.name} с match dscp ${p.dscp}`,
      };
    }
    case 'qos.policyMap': {
      const cls = dev?.qos?.policyMaps?.[p.name]?.classes?.[p.className];
      const prioOk = p.priorityPercent !== undefined ? cls?.priorityPercent === p.priorityPercent : true;
      const bwOk = p.bandwidthPercent !== undefined ? cls?.bandwidthPercent === p.bandwidthPercent : true;
      const wredOk = p.requireWred ? cls?.randomDetectDscp === true : true;
      const qlOk = p.minQueueLimit !== undefined ? (cls?.queueLimit ?? 0) >= p.minQueueLimit : true;
      const dscpOk = p.setDscp ? cls?.setDscp?.toLowerCase() === p.setDscp.toLowerCase() : true;
      const ok = Boolean(cls && prioOk && bwOk && wredOk && qlOk && dscpOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: policy-map ${p.name} → class ${p.className} настроен`
          : `${dev?.hostname ?? p.device}: в policy-map ${p.name} настройте class ${p.className}${p.priorityPercent ? ` priority percent ${p.priorityPercent}` : ''}${p.bandwidthPercent ? ` bandwidth percent ${p.bandwidthPercent}` : ''}${p.requireWred ? ' + WRED' : ''}${p.minQueueLimit ? ` + queue-limit ${p.minQueueLimit}` : ''}`,
      };
    }
    case 'if.servicePolicy': {
      const iface = dev?.interfaces[p.ifName];
      const applied = p.direction === 'input' ? iface?.servicePolicyIn : iface?.servicePolicyOut;
      const ok = applied === p.policyName;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname} ${p.ifName}: service-policy ${p.direction} ${p.policyName}`
          : `${dev?.hostname ?? p.device} ${p.ifName}: примените service-policy ${p.direction} ${p.policyName}`,
      };
    }
    case 'ot.industrial': {
      const ot = dev?.ot;
      const ptpModeOk = p.ptpMode ? ot?.ptpMode === p.ptpMode : true;
      const ptpProfOk = p.ptpProfile ? ot?.ptpProfile === p.ptpProfile : true;
      const ptpPrioOk = p.ptpPriority1 !== undefined
        ? ot?.ptpPriority1 === p.ptpPriority1
        : p.maxPtpPriority1 === undefined || (ot?.ptpPriority1 ?? 255) <= p.maxPtpPriority1;
      const prpOk = p.prpIfNames
        ? p.prpIfNames.every((name) => {
            const group = dev?.interfaces[name]?.prpGroup;
            return p.prpGroupId === undefined ? group !== undefined : group === p.prpGroupId;
          })
        : true;
      const macsecOk = p.macsecIfName ? dev?.interfaces[p.macsecIfName]?.macsec === true : true;
      const cvOk = p.requireCyberVision ? ot?.cyberVisionSensor === true : true;
      const ok = Boolean(ptpModeOk && ptpProfOk && ptpPrioOk && prpOk && macsecOk && cvOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: Industrial OT параметры подтверждены`
          : `${dev?.hostname ?? p.device}: завершите настройку Industrial OT (${[
              p.ptpMode && `ptp mode ${p.ptpMode}`,
              p.ptpProfile && `ptp profile ${p.ptpProfile}`,
              p.ptpPriority1 !== undefined && `ptp priority1 ${p.ptpPriority1}`,
              p.maxPtpPriority1 !== undefined && `ptp priority1 <= ${p.maxPtpPriority1}`,
              p.prpIfNames && `prp-channel-group ${p.prpGroupId ?? ''} на ${p.prpIfNames.join(', ')}`,
              p.macsecIfName && `macsec на ${p.macsecIfName}`,
              p.requireCyberVision && 'cybervision sensor enable',
            ].filter(Boolean).join(', ')})`,
      };
    }
    case 'dc.vpc': {
      const dc = dev?.dcFabric;
      const v = dc?.vpcDomain;
      const hasFeature = Boolean(dc?.features.includes('vpc'));
      const domOk = v?.id === p.domainId;
      const kaOk = p.peerKeepaliveDst ? v?.peerKeepaliveDst === p.peerKeepaliveDst : Boolean(v?.peerKeepaliveDst);
      const pgOk = p.requirePeerGateway ? v?.peerGateway === true : true;
      const fpOk = p.requireFabricPeering ? v?.fabricPeering === true : true;
      const plOk = p.peerLinkIf ? dev?.interfaces[p.peerLinkIf]?.vpcPeerLink === true : true;
      const ok = Boolean(hasFeature && domOk && kaOk && pgOk && fpOk && plOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: vPC domain ${p.domainId}${v?.fabricPeering ? ' (Fabric Peering)' : ''} + peer-link настроены`
          : `${dev?.hostname ?? p.device}: настройте feature vpc, vpc domain ${p.domainId}${p.peerKeepaliveDst ? ` (peer-keepalive ${p.peerKeepaliveDst})` : ''}${p.requireFabricPeering ? ' + fabric-peering' : ''}${p.peerLinkIf ? ` и vpc peer-link на ${p.peerLinkIf}` : ''}`,
      };
    }
    case 'dc.vxlanEvpn': {
      const dc = dev?.dcFabric;
      const vlan = dev?.vlans[p.vlanId];
      const nve = dev?.interfaces['nve1']?.nve;
      const vniCfg = nve?.vnis?.[p.vni];
      const featsOk = Boolean(
        dc?.nvOverlayEvpn &&
          dc.features.includes('nv-overlay') &&
          dc.features.includes('vn-segment-vlan-based')
      );
      const vniMapOk = vlan?.vnSegment === p.vni;
      const macOk = p.anycastMac
        ? dc?.anycastGatewayMac?.toLowerCase() === p.anycastMac.toLowerCase()
        : Boolean(dc?.anycastGatewayMac);
      const sviOk = p.sviIfName ? dev?.interfaces[p.sviIfName]?.anycastGateway === true : true;
      const nveSrcIf = nve?.sourceInterface
        ? Object.values(dev?.interfaces ?? {}).find(
            (i) => i.name.toLowerCase() === nve.sourceInterface!.toLowerCase()
          )
        : undefined;
      const nveSrcValid = Boolean(nveSrcIf && nveSrcIf.adminUp && nveSrcIf.ipv4?.address);
      const nveOk = Boolean(nve?.hostReachabilityBgp && nveSrcValid && vniCfg);
      const arpOk = p.requireSuppressArp ? vniCfg?.suppressArp === true : true;
      const evpnOk = p.requireEvpnAf ? dev?.bgp?.evpnAf?.sendCommunityExtended === true : true;
      const msOk = p.requireMultisite
        ? dc?.multisiteBorderGateway !== undefined && vniCfg?.multisiteIngressReplication === true
        : true;
      const ok = Boolean(featsOk && vniMapOk && macOk && sviOk && nveOk && arpOk && evpnOk && msOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: VXLAN BGP EVPN (VLAN ${p.vlanId} ↔ VNI ${p.vni}, Anycast GW${p.requireSuppressArp ? ', ARP Suppression' : ''}${p.requireMultisite ? ', Multi-Site' : ''})`
          : `${dev?.hostname ?? p.device}: завершите VXLAN EVPN (vn-segment ${p.vni} на VLAN ${p.vlanId}, Anycast GW, nve1${p.requireSuppressArp ? ' + suppress-arp' : ''}${p.requireEvpnAf ? ' + BGP l2vpn evpn' : ''}${p.requireMultisite ? ' + Multi-Site' : ''})`,
      };
    }
    case 'sda.lisp': {
      const l = dev?.sdAccess?.lisp;
      const instOk = p.instanceId !== undefined ? l?.instanceId === p.instanceId : Boolean(l?.instanceId);
      const msOk = p.mapServerIp ? l?.mapServer === p.mapServerIp && l?.mapResolver === p.mapServerIp : Boolean(l?.mapServer);
      const dbOk = p.databasePrefix ? l?.databaseMapping === p.databasePrefix : Boolean(l?.databaseMapping);
      const roleOk = p.requireItrEtr ? Boolean(l?.itr && l?.etr) : true;
      const ok = Boolean(l && instOk && msOk && dbOk && roleOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: SD-Access LISP Control Plane (IID ${l?.instanceId}, MS/MR ${l?.mapServer}, ITR/ETR)`
          : `${dev?.hostname ?? p.device}: настройте router lisp (eid-table IID ${p.instanceId ?? ''}, database-mapping, map-server/resolver, ipv4 itr/etr)`,
      };
    }
    case 'sda.trustsec': {
      const sda = dev?.sdAccess;
      const enfOk = p.requireEnforcement ? sda?.ctsEnforcement === true : true;
      const mapsOk = p.sgtMappings
        ? p.sgtMappings.every(({ prefix, sgt }) => sda?.sgtMaps.some((m) => m.prefix === prefix && m.sgt === sgt))
        : p.minSgtMaps === undefined || (sda?.sgtMaps.length ?? 0) >= p.minSgtMaps;
      const polOk =
        p.policyFromSgt !== undefined && p.policyToSgt !== undefined
          ? Boolean(sda?.sgtPolicies.some((pol) =>
              pol.srcSgt === p.policyFromSgt &&
              pol.dstSgt === p.policyToSgt &&
              (!p.policyAction || sda.sgacls?.[pol.sgacl] === p.policyAction)
            ))
          : true;
      const staticOk = p.staticSgtIf
        ? p.staticSgtId !== undefined
          ? dev?.interfaces[p.staticSgtIf]?.ctsSgtStatic === p.staticSgtId
          : dev?.interfaces[p.staticSgtIf]?.ctsSgtStatic !== undefined
        : true;
      const ok = Boolean(sda && enfOk && mapsOk && polOk && staticOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: TrustSec SGT-матрица и микросегментация активны`
          : `${dev?.hostname ?? p.device}: настройте cts role-based enforcement, SGT-map, матрицу permissions${p.staticSgtIf ? ` и static sgt на ${p.staticSgtIf}` : ''}`,
      };
    }
    case 'sdwan.control': {
      const sw = dev?.sdWan;
      const ipOk = p.systemIp ? sw?.systemIp === p.systemIp : Boolean(sw?.systemIp);
      const siteOk = p.siteId !== undefined ? sw?.siteId === p.siteId : Boolean(sw?.siteId);
      const vbOk = p.vbond ? sw?.vbond === p.vbond : Boolean(sw?.vbond);
      const sla = p.slaClassName ? sw?.slaClasses[p.slaClassName] : undefined;
      const thresholds = p.slaThresholds;
      const slaOk = thresholds
        ? sla?.latency === thresholds.latency && sla.jitter === thresholds.jitter && sla.loss === thresholds.loss
        : !p.slaClassName || Boolean(sla);
      const aarOk = p.appRouteColor
        ? Boolean(sw?.appRoutePolicies.some((a) =>
            a.preferredColor === p.appRouteColor && (!thresholds || a.slaClass === p.slaClassName)
          ))
        : true;
      const tunOk = p.tunnelIfName ? Boolean(dev?.interfaces[p.tunnelIfName]?.sdwanColor) : true;
      const ok = Boolean(sw && ipOk && siteOk && vbOk && slaOk && aarOk && tunOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: SD-WAN cEdge (site ${sw?.siteId}, vBond ${sw?.vbond}) + AAR настроены`
          : `${dev?.hostname ?? p.device}: настройте system (system-ip, site-id, vbond), sdwan sla-class/app-route-policy${p.tunnelIfName ? ` и tunnel-interface color на ${p.tunnelIfName}` : ''}`,
      };
    }
    case 'wan.crypto': {
      const g = dev?.sdWan?.gdoiGroup;
      const gdoiOk = p.gdoiGroup
        ? g?.name === p.gdoiGroup &&
          g?.identityNumber !== undefined &&
          (!p.gdoiServerIp || g?.keyServerIp === p.gdoiServerIp)
        : true;
      const cmOk = p.cryptoMapIf ? Boolean(dev?.interfaces[p.cryptoMapIf]?.cryptoMap) : true;
      const msOk = p.macsecWanIf ? dev?.interfaces[p.macsecWanIf]?.macsecNetworkLink === true : true;
      const ok = Boolean(gdoiOk && cmOk && msOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: GETVPN (${g?.name ?? 'GDOI'}) и MACsec WAN 802.1AE активны`
          : `${dev?.hostname ?? p.device}: настройте GETVPN (${p.gdoiGroup ?? 'crypto gdoi group'})${p.cryptoMapIf ? ` + crypto map на ${p.cryptoMapIf}` : ''}${p.macsecWanIf ? ` и macsec network-link на ${p.macsecWanIf}` : ''}`,
      };
    }
    case 'netdevops.programmability': {
      const nd = dev?.netDevOps;
      const ncOk = p.requireNetconf ? nd?.netconfYang === true : true;
      const rcOk = p.requireRestconf ? nd?.restconf === true : true;
      const httpsOk = p.requireHttps ? nd?.httpSecureServer === true : true;
      const sub = p.subscriptionId !== undefined ? nd?.telemetrySubscriptions[p.subscriptionId] : undefined;
      const subOk =
        p.subscriptionId !== undefined
          ? Boolean(
              sub &&
                sub.encoding &&
                sub.filterXpath &&
                sub.stream &&
                sub.periodCsec &&
                (!p.receiverIp || sub.receiverIp === p.receiverIp) &&
                (p.receiverPort === undefined || sub.receiverPort === p.receiverPort) &&
                (p.periodCsec === undefined || sub.periodCsec === p.periodCsec)
            )
          : true;
      const archOk = !p.requireArchive || Boolean(
        nd?.archivePath && (p.archiveMax === undefined ? nd.archiveMax : nd.archiveMax === p.archiveMax)
      );
      const ok = Boolean(nd && ncOk && rcOk && httpsOk && subOk && archOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: NETCONF/RESTCONF (YANG), Streaming Telemetry и IaC Archive готовы`
          : `${dev?.hostname ?? p.device}: настройте netconf-yang, restconf, ip http secure-server${p.subscriptionId ? `, telemetry ietf subscription ${p.subscriptionId}` : ''}${p.requireArchive ? ' и archive' : ''}`,
      };
    }
    case 'vrrp.group': {
      const v = dev?.interfaces[p.ifName]?.vrrp?.[p.group];
      const vipOk = v?.vip === p.vip;
      const prioOk = p.minPriority !== undefined ? (v?.priority ?? 100) >= p.minPriority : true;
      const preOk = p.preempt ? v?.preempt === true : true;
      const trkOk = p.trackObject !== undefined ? v?.trackObject === p.trackObject && Boolean(dev?.haCore?.tracks[p.trackObject]) : true;
      const decrementOk = p.trackDecrement === undefined || v?.trackDecrement === p.trackDecrement;
      const ok = Boolean(vipOk && prioOk && preOk && trkOk && decrementOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname} ${p.ifName}: VRRP #${p.group} VIP ${p.vip} (prio ${v?.priority ?? 100}${v?.preempt ? ', preempt' : ''}${v?.trackObject ? `, track ${v.trackObject}` : ''})`
          : `${dev?.hostname ?? p.device} ${p.ifName}: настройте vrrp ${p.group} ip ${p.vip}${p.minPriority ? ` priority >= ${p.minPriority}` : ''}${p.preempt ? ' + preempt' : ''}${p.trackObject ? ` + track ${p.trackObject}` : ''}`,
      };
    }
    case 'ha.bfdNsf': {
      const bfd = p.bfdIfName ? dev?.interfaces[p.bfdIfName]?.bfd : undefined;
      const timers = p.bfdTimers;
      const bfdIfOk = timers
        ? bfd?.interval === timers.interval && bfd.minRx === timers.minRx && bfd.multiplier === timers.multiplier
        : !p.bfdIfName || Boolean(bfd);
      const ospfBfdOk = p.requireOspfBfd ? dev?.ospf?.bfdAllInterfaces === true : true;
      const ospfNsfOk = p.requireOspfNsf ? dev?.ospf?.nsfCisco === true : true;
      const ssoOk = p.requireSso ? dev?.haCore?.redundancySso === true : true;
      const ok = Boolean(bfdIfOk && ospfBfdOk && ospfNsfOk && ssoOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? timers
            ? `${dev?.hostname}: BFD ${timers.interval}/${timers.minRx}/${timers.multiplier} и OSPF NSF${p.requireSso ? ' + SSO' : ''} настроены`
            : `${dev?.hostname}: Бесшовное переключение ядра (BFD + OSPF NSF${p.requireSso ? ' + SSO' : ''}) активно`
          : `${dev?.hostname ?? p.device}: настройте ${[
              p.bfdIfName && `bfd interval на ${p.bfdIfName}`,
              p.requireOspfBfd && 'bfd all-interfaces в OSPF',
              p.requireOspfNsf && 'nsf cisco в OSPF',
              p.requireSso && 'redundancy -> mode sso',
            ].filter(Boolean).join(', ')}`,
      };
    }
    case 'sp.mplsSr': {
      const sp = dev?.spCore;
      const mplsGlobalOk = Boolean(sp?.mplsIp);
      const mplsIfOk = p.mplsIfName ? dev?.interfaces[p.mplsIfName]?.mplsIp === true : true;
      const ldpOk = p.ldpRouterIdIf ? sp?.ldpRouterIdIf?.toLowerCase() === p.ldpRouterIdIf.toLowerCase() : true;
      const sr = sp?.srMpls;
      const srgbOk = p.srgb
        ? sr?.srgbMin === p.srgb.min && sr.srgbMax === p.srgb.max
        : !p.requireSrgb || Boolean(sr?.srgbMin && sr?.srgbMax);
      const sidOk = p.prefixSid
        ? Boolean(sr?.prefixSids.some(({ prefix, index }) => prefix === p.prefixSid?.prefix && index === p.prefixSid.index))
        : !p.requirePrefixSid || Boolean(sr?.prefixSids.length);
      const vpnv4Ok = p.requireVpnv4Af
        ? Boolean(dev?.bgp?.vpnv4Af?.sendCommunityExtended && (dev.bgp.vpnv4Af.activatedNeighbors.length > 0))
        : true;
      const vrf = p.vrfRtName ? dev?.vrfs?.[p.vrfRtName] : undefined;
      const importTargets = vrf?.routeTargetImport ?? [];
      const exportTargets = vrf?.routeTargetExport ?? [];
      const vrfRtOk = !p.vrfRtName || (p.vrfRouteTarget
        ? importTargets.length === 1 && importTargets[0] === p.vrfRouteTarget &&
          exportTargets.length === 1 && exportTargets[0] === p.vrfRouteTarget
        : importTargets.length > 0 && exportTargets.length > 0);
      const ok = Boolean(mplsGlobalOk && mplsIfOk && ldpOk && srgbOk && sidOk && vpnv4Ok && vrfRtOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: MPLS LDP / Segment Routing (SR-MPLS) и MP-BGP VPNv4 активны`
          : `${dev?.hostname ?? p.device}: завершите MPLS/SR-MPLS (${[
              'mpls ip',
              p.ldpRouterIdIf && `ldp router-id ${p.ldpRouterIdIf}`,
              p.requireSrgb && 'segment-routing global-block',
              p.requirePrefixSid && 'prefix-sid',
              p.requireVpnv4Af && 'BGP address-family vpnv4',
              p.vrfRtName && `route-target import/export на VRF ${p.vrfRtName}`,
            ].filter(Boolean).join(', ')})`,
      };
    }
    case 'ipv6.ospfv3': {
      const v6 = dev?.ipv6Policy;
      const uniOk = p.requireUnicastRouting ? v6?.unicastRouting === true : true;
      const procOk = p.processId !== undefined ? v6?.ospfv3?.processId === p.processId : true;
      const ridOk = p.routerId ? v6?.ospfv3?.routerId === p.routerId : true;
      const iface = p.ifName ? dev?.interfaces[p.ifName] : undefined;
      const addrOk = p.ipv6Address
        ? iface?.ipv6Address?.toLowerCase() === p.ipv6Address.toLowerCase()
        : p.ifName
          ? Boolean(iface?.ipv6Address)
          : true;
      const areaOk = p.area !== undefined && p.ifName ? iface?.ipv6OspfArea?.area === p.area : true;
      const ok = Boolean(uniOk && procOk && ridOk && addrOk && areaOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}${p.ifName ? ` ${p.ifName}` : ''}: IPv6 Dual-Stack${p.area !== undefined ? ` + OSPFv3 area ${p.area}` : ''} активен`
          : `${dev?.hostname ?? p.device}: настройте ipv6 unicast-routing${p.ifName ? `, ipv6 address на ${p.ifName}` : ''}${p.processId ? `, ipv6 router ospf ${p.processId}` : ''}`,
      };
    }
    case 'bgp.routePolicy': {
      const v6 = dev?.ipv6Policy;
      const entries = p.prefixListName ? v6?.prefixLists[p.prefixListName] ?? [] : [];
      const plOk = p.permittedPrefix
        ? entries.find((entry) => entry.prefix === p.permittedPrefix)?.action === 'permit' &&
          entries.every((entry) => entry.action !== 'permit' || entry.prefix === p.permittedPrefix)
        : !p.prefixListName || entries.length > 0;
      const rmClauses = p.routeMapName ? v6?.routeMaps[p.routeMapName] ?? [] : [];
      const rmOk = p.permittedPrefix
        ? rmClauses.some((clause) => clause.action === 'permit') &&
          rmClauses.every((clause) =>
            clause.action === 'permit' && clause.matchPrefixList === p.prefixListName &&
            (p.minLocalPref === undefined || (clause.setLocalPref ?? 0) >= p.minLocalPref)
          )
        : !p.routeMapName || rmClauses.some(
            (c) =>
              (!p.prefixListName || c.matchPrefixList === p.prefixListName) &&
              (p.minLocalPref === undefined || (c.setLocalPref ?? 0) >= p.minLocalPref)
          );
      const nbr = p.neighborIp ? dev?.bgp?.neighbors.find((n) => n.ip === p.neighborIp) : undefined;
      const nbrOk =
        p.neighborIp && p.routeMapName
          ? p.direction === 'out'
            ? nbr?.routeMapOut === p.routeMapName
            : nbr?.routeMapIn === p.routeMapName
          : true;
      const ok = Boolean(plOk && rmOk && nbrOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: BGP Route-Policy (${p.prefixListName ?? ''} → ${p.routeMapName ?? ''}) применена`
          : `${dev?.hostname ?? p.device}: настройте ip prefix-list ${p.prefixListName ?? ''}, route-map ${p.routeMapName ?? ''} и примените к BGP-соседу ${p.neighborIp ?? ''}`,
      };
    }
    case 'nat.ipsec': {
      const nv = dev?.natVpn;
      const aclOk = p.natAclId !== undefined ? Boolean(dev?.acls?.[p.natAclId]?.length) : true;
      const inOk = p.natInsideIf ? dev?.interfaces[p.natInsideIf]?.natRole === 'inside' : true;
      const outOk = p.natOutsideIf ? dev?.interfaces[p.natOutsideIf]?.natRole === 'outside' : true;
      const ovOk =
        p.natAclId !== undefined && p.natOutsideIf
          ? nv?.natOverload?.aclId === p.natAclId && nv?.natOverload?.outIf === p.natOutsideIf
          : true;
      const prop = p.ikev2Proposal ? nv?.ikev2Proposals[p.ikev2Proposal] : undefined;
      const propOk = p.ikev2Proposal ? Boolean(prop?.encryption && prop?.integrity && prop?.group) : true;
      const polOk = p.ikev2Policy
        ? Boolean(nv?.ikev2Policies[p.ikev2Policy]?.proposal && (!p.ikev2Proposal || nv?.ikev2Policies[p.ikev2Policy]?.proposal === p.ikev2Proposal))
        : true;
      const tsOk = p.transformSet ? Boolean(nv?.transformSets[p.transformSet]) : true;
      const profOk = p.ipsecProfile
        ? Boolean(nv?.ipsecProfiles[p.ipsecProfile]?.transformSet && (!p.transformSet || nv?.ipsecProfiles[p.ipsecProfile]?.transformSet === p.transformSet))
        : true;
      const tunIf = p.tunnelIf ? dev?.interfaces[p.tunnelIf] : undefined;
      const tunOk = p.tunnelIf
        ? Boolean(
            tunIf?.adminUp &&
              tunIf?.ipv4 &&
              tunIf?.tunnel?.source &&
              (!p.tunnelDst || tunIf?.tunnel?.destination === p.tunnelDst) &&
              (!p.ipsecProfile || tunIf?.tunnel?.ipsecProfile === p.ipsecProfile)
          )
        : true;
      const ok = Boolean(aclOk && inOk && outOk && ovOk && propOk && polOk && tsOk && profOk && tunOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: NAT/PAT Overload и IPsec IKEv2 VPN (${p.tunnelIf ?? 'Tunnel0'}) активны`
          : `${dev?.hostname ?? p.device}: завершите NAT/PAT и IKEv2 IPsec (${[
              !aclOk && `access-list ${p.natAclId}`,
              !inOk && `ip nat inside (${p.natInsideIf})`,
              !outOk && `ip nat outside (${p.natOutsideIf})`,
              !ovOk && `ip nat inside source list ${p.natAclId} ... overload`,
              !propOk && `ikev2 proposal ${p.ikev2Proposal}`,
              !polOk && `ikev2 policy ${p.ikev2Policy}`,
              !tsOk && `transform-set ${p.transformSet}`,
              !profOk && `ipsec profile ${p.ipsecProfile}`,
              !tunOk && `${p.tunnelIf} (ip/source/dest/protection)`,
            ].filter(Boolean).join(', ')})`,
      };
    }
    case 'sec.fhsCopp': {
      const se = dev?.secEdge;
      const snoopOk = p.requireDhcpSnooping ? se?.dhcpSnooping === true : true;
      const snoopVlanOk = p.snoopingVlans?.length
        ? p.snoopingVlans.every((v) => se?.dhcpSnoopingVlans?.includes(v))
        : true;
      const daiOk = p.daiVlans?.length ? p.daiVlans.every((v) => se?.daiVlans?.includes(v)) : true;
      const trustOk = p.trustIf
        ? Boolean(dev?.interfaces[p.trustIf]?.dhcpSnoopingTrust && dev?.interfaces[p.trustIf]?.arpInspectionTrust)
        : true;
      const accessIfObj = p.accessIf ? dev?.interfaces[p.accessIf] : undefined;
      const ipsgOk = p.requireIpsg && p.accessIf ? accessIfObj?.ipVerifySource === true : true;
      const rateOk =
        p.maxRateLimit !== undefined && p.accessIf
          ? accessIfObj?.dhcpSnoopingLimitRate !== undefined && accessIfObj.dhcpSnoopingLimitRate <= p.maxRateLimit
          : true;
      const coppOk = p.coppPolicy ? se?.coppInputPolicy === p.coppPolicy : true;
      const ok = Boolean(snoopOk && snoopVlanOk && daiOk && trustOk && ipsgOk && rateOk && coppOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: First-Hop Security (DHCP Snooping + DAI + IPSG) и CoPP активны`
          : `${dev?.hostname ?? p.device}: завершите FHS/CoPP (${[
              !snoopOk && 'ip dhcp snooping',
              !snoopVlanOk && `ip dhcp snooping vlan ${p.snoopingVlans?.join(',')}`,
              !daiOk && `ip arp inspection vlan ${p.daiVlans?.join(',')}`,
              !trustOk && `trust на ${p.trustIf}`,
              !rateOk && `limit rate на ${p.accessIf}`,
              !ipsgOk && `ip verify source на ${p.accessIf}`,
              !coppOk && `control-plane -> service-policy input ${p.coppPolicy}`,
            ].filter(Boolean).join(', ')})`,
      };
    }
    case 'sec.zbfwUrpf': {
      const se = dev?.secEdge;
      const zonesOk = p.zones?.length ? p.zones.every((z) => se?.zones.includes(z)) : true;
      const zp = p.zonePairName ? se?.zonePairs[p.zonePairName] : undefined;
      const pm = p.inspectPolicy ? se?.inspectPolicyMaps[p.inspectPolicy] : undefined;
      const inspectProtocols = p.inspectClass ? se?.inspectClassMaps[p.inspectClass]?.protocols : undefined;
      const pmInspectOk = p.inspectClass
        ? pm?.classes[p.inspectClass]?.action === 'inspect' &&
          (p.inspectProtocols ?? []).every((protocol) => inspectProtocols?.includes(protocol))
        : !p.inspectPolicy || Boolean(pm && Object.values(pm.classes).some((c) => c.action === 'inspect'));
      const zpOk = p.zonePairName
        ? Boolean(
            zp &&
              (!p.srcZone || zp.src === p.srcZone) &&
              (!p.dstZone || zp.dst === p.dstZone) &&
              (!p.inspectPolicy || zp.servicePolicy === p.inspectPolicy)
          )
        : true;
      const memberOk = p.memberMap
        ? Object.entries(p.memberMap).every(([ifName, zone]) => dev?.interfaces[ifName]?.zoneMember === zone)
        : true;
      const urpfOk = p.urpfIf ? dev?.interfaces[p.urpfIf]?.urpfMode === 'rx' : true;
      const ok = Boolean(zonesOk && pmInspectOk && zpOk && memberOk && urpfOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: Zone-Based Firewall (${p.zonePairName ?? ''}) и uRPF активны`
          : `${dev?.hostname ?? p.device}: завершите ZBFW/uRPF (${[
              !zonesOk && `zone security ${p.zones?.join('/')}`,
              !pmInspectOk && `policy-map type inspect ${p.inspectPolicy}`,
              !zpOk && `zone-pair ${p.zonePairName}`,
              !memberOk && 'zone-member на интерфейсах',
              !urpfOk && `uRPF rx на ${p.urpfIf}`,
            ].filter(Boolean).join(', ')})`,
      };
    }
    case 'soc.observability': {
      const obs = dev?.observability;
      const ntpOk = !p.ntpServer || Boolean(obs?.ntpServers.some((s) =>
        s.ip === p.ntpServer && (p.ntpPrefer === undefined || Boolean(s.prefer) === p.ntpPrefer)
      ));
      const sourceOk = !p.syslogSourceIf || obs?.syslogSourceIf?.toLowerCase() === p.syslogSourceIf.toLowerCase();
      const syslogOk = p.syslogHost ? Boolean(obs?.syslogHosts.includes(p.syslogHost)) : true;
      const trapOk = p.syslogTrap ? obs?.syslogTrap === p.syslogTrap : true;
      const grpOk = p.snmpGroup ? Boolean(obs?.snmpGroups[p.snmpGroup]?.level === 'priv') : true;
      const usrOk = p.snmpUser
        ? Boolean(obs?.snmpUsers[p.snmpUser] && (!p.snmpGroup || obs.snmpUsers[p.snmpUser].group === p.snmpGroup))
        : true;
      const exporter = p.flowExporter ? obs?.flowExporters[p.flowExporter] : undefined;
      const expOk = !p.flowExporter || Boolean(
        exporter?.destination && exporter.udpPort &&
        (!p.flowCollectorIp || exporter.destination === p.flowCollectorIp) &&
        (p.flowCollectorPort === undefined || exporter.udpPort === p.flowCollectorPort)
      );
      const monOk = p.flowMonitor
        ? Boolean(
            obs?.flowMonitors[p.flowMonitor]?.exporter &&
              obs.flowMonitors[p.flowMonitor]?.record &&
              (!p.flowRecord || obs.flowMonitors[p.flowMonitor].record === p.flowRecord) &&
              (!p.flowExporter || obs.flowMonitors[p.flowMonitor].exporter === p.flowExporter)
          )
        : true;
      const flowIfOk = p.flowIf && p.flowMonitor ? dev?.interfaces[p.flowIf]?.flowMonitorIn === p.flowMonitor : true;
      const ok = Boolean(ntpOk && syslogOk && sourceOk && trapOk && grpOk && usrOk && expOk && monOk && flowIfOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: SOC/NOC Observability (NTP, Syslog, SNMPv3 AuthPriv, Flexible NetFlow) активен`
          : `${dev?.hostname ?? p.device}: завершите Observability (${[
              !ntpOk && `ntp server ${p.ntpServer}`,
              !syslogOk && `logging host ${p.syslogHost}`,
              !sourceOk && `logging source-interface ${p.syslogSourceIf}`,
              !trapOk && `logging trap ${p.syslogTrap}`,
              !grpOk && `snmp-server group ${p.snmpGroup} v3 priv`,
              !usrOk && `snmp-server user ${p.snmpUser}`,
              !expOk && `flow exporter ${p.flowExporter}`,
              !monOk && `flow monitor ${p.flowMonitor}`,
              !flowIfOk && `ip flow monitor ${p.flowMonitor} input на ${p.flowIf}`,
            ].filter(Boolean).join(', ')})`,
      };
    }
    case 'ops.liveLogs': {
      const rt = dev?.syslogRuntime;
      const monOk = p.requireTerminalMonitor ? rt?.terminalMonitor === true : true;
      const showOk = p.requireShowLogging ? rt?.inspectedLogging === true : true;
      const dbgOk = p.requireDebugCleared ? (rt?.activeDebugs.length ?? 0) === 0 : true;
      const ok = Boolean(monOk && showOk && dbgOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: диагностика по живым логам выполнена (terminal monitor / show logging${p.requireDebugCleared ? ' / debug чист' : ''})`
          : `${dev?.hostname ?? p.device}: выполните диагностику логов (${[
              !monOk && 'terminal monitor',
              !showOk && 'show logging',
              !dbgOk && 'undebug all',
            ].filter(Boolean).join(', ')})`,
      };
    }
    case 'oobm.mgmt': {
      const vrf = dev?.vrfs?.[p.vrfName];
      const iface = dev?.interfaces[p.mgmtIf];
      const vrfOk = Boolean(vrf?.rd && vrf.ipv4Af && (!p.rd || vrf.rd === p.rd));
      const ifVrfOk = iface?.vrfForwarding === p.vrfName;
      const ifIpOk = Boolean(
        iface?.ipv4?.address && (!p.mgmtIp || iface.ipv4.address === p.mgmtIp) &&
        (p.mgmtPrefix === undefined || iface.ipv4.prefix === p.mgmtPrefix)
      );
      const ifUpOk = iface?.adminUp === true;
      const routeOk = p.defaultNextHop
        ? Boolean(
            dev?.oobm?.vrfRoutes.some(
              (r) => r.vrf === p.vrfName && r.prefix === '0.0.0.0' && r.nextHop === p.defaultNextHop
            )
          )
        : true;
      const sshOk = p.requireSshSource ? dev?.oobm?.sshSourceIf === p.mgmtIf : true;
      const syslogOk = p.requireSyslogSource ? dev?.observability?.syslogSourceIf === p.mgmtIf : true;
      const tacacsOk = p.requireTacacsSource ? dev?.oobm?.tacacsSourceIf === p.mgmtIf : true;
      const ok = Boolean(vrfOk && ifVrfOk && ifIpOk && ifUpOk && routeOk && sshOk && syslogOk && tacacsOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: изолированный OOBM (${p.vrfName} на ${p.mgmtIf}) настроен`
          : `${dev?.hostname ?? p.device}: завершите OOBM (${[
              !vrfOk && `vrf definition ${p.vrfName}${p.rd ? ' (RD ' + p.rd + ')' : ''}`,
              !ifVrfOk && `vrf forwarding ${p.vrfName} на ${p.mgmtIf}`,
              !ifIpOk && `ip address ${p.mgmtIp ?? ''}${p.mgmtPrefix === undefined ? '' : '/' + p.mgmtPrefix} на ${p.mgmtIf}`,
              !ifUpOk && `no shutdown на ${p.mgmtIf}`,
              !routeOk && `ip route vrf ${p.vrfName} 0.0.0.0 0.0.0.0 ${p.defaultNextHop}`,
              !sshOk && `ip ssh source-interface ${p.mgmtIf}`,
              !syslogOk && `logging source-interface ${p.mgmtIf}`,
              !tacacsOk && `ip tacacs source-interface ${p.mgmtIf}`,
            ].filter(Boolean).join(', ')})`,
      };
    }
    case 'oobm.terminalServer': {
      const oobm = dev?.oobm;
      const hostsOk =
        (p.minHosts ? (oobm?.terminalHosts.length ?? 0) >= p.minHosts : true) &&
        (!p.hostName || Boolean(oobm?.terminalHosts.some((h) => h.name === p.hostName))) &&
        (p.terminalHosts ?? []).every(({ name, ip, port }) =>
          oobm?.terminalHosts.some((host) => host.name === name && host.ip === ip && host.port === port)
        );
      const asyncCfg = p.asyncRange ? oobm?.asyncLines[p.asyncRange] : Object.values(oobm?.asyncLines ?? {})[0];
      const lineCfg = p.asyncRange ? dev?.lines?.[p.asyncRange] : undefined;
      const rangeOk = p.asyncRange ? Boolean(asyncCfg) : true;
      const transport = lineCfg?.transportInput;
      const sshOk = !p.requireTransportSsh || Boolean(
        transport?.includes('ssh') && (!p.terminalHosts || transport.length === 1)
      );
      const noExecOk = p.requireNoExec ? asyncCfg?.noExec === true : true;
      const modemOk = p.requireModemInout ? asyncCfg?.modemInout === true : true;
      const clearOk = p.clearedLine ? Boolean(oobm?.clearedLines?.includes(p.clearedLine)) : true;
      const pduOk = p.pduRebootOutlet ? oobm?.pduOutlets?.[p.pduRebootOutlet]?.state === 'rebooted' : true;
      const ok = Boolean(hostsOk && rangeOk && sshOk && noExecOk && modemOk && clearOk && pduOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: Terminal Server (RS-232) и Smart PDU настроены и проверены`
          : `${dev?.hostname ?? p.device}: завершите OOBM Terminal Server (${[
              !hostsOk && (p.terminalHosts
                ? p.terminalHosts.map(({ name, port, ip }) => `ip host ${name} ${port} ${ip}`).join(', ')
                : `ip host ${p.hostName ?? ''} 2001/2002`),
              !rangeOk && `line ${p.asyncRange}`,
              !noExecOk && 'no exec',
              !modemOk && 'modem InOut',
              !sshOk && 'transport input ssh',
              !clearOk && `clear line ${p.clearedLine}`,
              !pduOk && `pdu power-cycle ${p.pduRebootOutlet}`,
            ].filter(Boolean).join(', ')})`,
      };
    }
    case 'tshoot.l1l2': {
      const dupIf = p.duplexIf ? dev?.interfaces[p.duplexIf] : undefined;
      const dupOk = p.duplexIf ? dupIf?.duplex === 'full' : true;
      const spdOk = p.duplexIf && p.requireSpeed ? dupIf?.speed === p.requireSpeed : true;
      const stIf = p.stormIf ? dev?.interfaces[p.stormIf] : undefined;
      const stormLvlOk =
        p.stormIf && p.maxBroadcastLevel !== undefined
          ? stIf?.stormControl?.broadcastLevel !== undefined && stIf.stormControl.broadcastLevel <= p.maxBroadcastLevel
          : true;
      const stormActOk =
        p.stormIf && p.requireStormAction ? stIf?.stormControl?.action === p.requireStormAction : true;
      const macMoveOk = p.requireMacMove ? dev?.opsTshoot?.macMoveNotification === true : true;
      const macChgOk = p.requireMacChange ? dev?.opsTshoot?.macChangeNotification === true : true;
      const cntOk = p.requireCountersChecked ? dev?.opsTshoot?.inspectedCounters === true : true;
      const ok = Boolean(dupOk && spdOk && stormLvlOk && stormActOk && macMoveOk && macChgOk && cntOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: L1/L2 неисправности устранены (Duplex/Speed, Storm-Control, MAC Notification)`
          : `${dev?.hostname ?? p.device}: устраните L1/L2 аномалии (${[
              !cntOk && 'show interfaces counters errors',
              !dupOk && `duplex full на ${p.duplexIf}`,
              !spdOk && `speed ${p.requireSpeed} на ${p.duplexIf}`,
              !macMoveOk && 'mac address-table notification mac-move',
              !macChgOk && 'mac address-table notification change',
              !stormLvlOk && `storm-control broadcast level <= ${p.maxBroadcastLevel} на ${p.stormIf}`,
              !stormActOk && `storm-control action ${p.requireStormAction} на ${p.stormIf}`,
            ].filter(Boolean).join(', ')})`,
      };
    }
    case 'tshoot.mtuNetflow': {
      const tuIf = p.tunnelIf ? dev?.interfaces[p.tunnelIf] : undefined;
      const tunnelUpOk = p.tunnelIf ? tuIf?.adminUp === true : true;
      const mtuOk =
        p.tunnelIf && p.maxIpMtu !== undefined
          ? tuIf?.ipMtu !== undefined && tuIf.ipMtu <= p.maxIpMtu
          : true;
      const mssOk =
        p.tunnelIf && p.maxTcpMss !== undefined
          ? tuIf?.tcpAdjustMss !== undefined && tuIf.tcpAdjustMss <= p.maxTcpMss
          : true;
      const requiredDfSize = p.dfPingMinSize ?? p.maxIpMtu ?? 1400;
      const dfTarget = dev?.opsTshoot?.dfPingTarget;
      const dfTargetMatchesTunnel = Boolean(
        dfTarget &&
          (!p.dfPingTarget || dfTarget === p.dfPingTarget) &&
          tuIf?.adminUp &&
          tuIf.ipv4 &&
          dfTarget !== tuIf.ipv4.address &&
          (sameIpv4Subnet(dfTarget, tuIf.ipv4.prefix, tuIf.ipv4.address, tuIf.ipv4.prefix) ||
            tuIf.tunnel?.destination === dfTarget)
      );
      const dfOk = p.requireDfPing
        ? Boolean(
            tunnelUpOk &&
              dev?.opsTshoot?.dfPingVerified === true &&
              dfTargetMatchesTunnel &&
              (dev.opsTshoot.dfPingSize ?? 0) >= requiredDfSize &&
              (p.maxIpMtu === undefined ||
                (tuIf?.ipMtu !== undefined &&
                  tuIf.ipMtu <= p.maxIpMtu &&
                  dev.opsTshoot.dfPingTunnelMtu === tuIf.ipMtu))
          )
        : true;
      const nfOk = p.requireNetflowCacheChecked ? dev?.opsTshoot?.inspectedNetflowCache === true : true;
      const aclRules = p.blockAclId !== undefined ? dev?.acls?.[p.blockAclId] ?? [] : [];
      let aclOk = true;
      if (p.blockAclId !== undefined && p.blockSrcIp) {
        // Evaluate ACL against the ACTUAL anomalous flow from NetFlow cache + legitimate WAN traffic
        const anomaly = dev?.opsTshoot?.netflowCache?.find((f) => f.srcIp === p.blockSrcIp);
        const rawAttackProto = (anomaly?.proto ?? 'UDP').toLowerCase();
        const attackProto: AclProbePacket['protocol'] =
          rawAttackProto === 'tcp' || rawAttackProto === 'udp' || rawAttackProto === 'icmp' ? rawAttackProto : 'udp';
        const attackRes = evaluateAclPacket(aclRules, {
          protocol: attackProto,
          srcIp: p.blockSrcIp,
          dstIp: anomaly?.dstIp ?? '203.0.113.1',
          dstPort: anomaly?.dstPort !== undefined ? String(anomaly.dstPort) : '53',
        });
        const legitHttps = evaluateAclPacket(aclRules, {
          protocol: 'tcp',
          srcIp: '10.10.20.14',
          dstIp: '10.50.0.100',
          dstPort: '443',
        });
        const legitDns = evaluateAclPacket(aclRules, {
          protocol: 'udp',
          srcIp: '192.0.2.10',
          dstIp: '203.0.113.1',
          dstPort: '53',
        });
        const legitIcmp = evaluateAclPacket(aclRules, {
          protocol: 'icmp',
          srcIp: '192.0.2.10',
          dstIp: '203.0.113.1',
        });
        aclOk =
          attackRes.verdict === 'deny' &&
          !attackRes.implicitDeny &&
          legitHttps.verdict === 'permit' &&
          legitDns.verdict === 'permit' &&
          legitIcmp.verdict === 'permit';
      }
      const blockIfOk =
        p.blockIf && p.blockAclId !== undefined
          ? dev?.interfaces[p.blockIf]?.accessGroupIn === p.blockAclId
          : true;
      const costOk =
        p.ospfCostIf && p.minOspfCost !== undefined
          ? (dev?.interfaces[p.ospfCostIf]?.ospfCost ?? 0) >= p.minOspfCost
          : true;
      const ok = Boolean(tunnelUpOk && mtuOk && mssOk && dfOk && nfOk && aclOk && blockIfOk && costOk);
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: MTU/MSS туннеля, асимметрия OSPF и NetFlow DDoS устранены`
          : `${dev?.hostname ?? p.device}: завершите L3/NetFlow траблшутинг (${[
              !nfOk && 'show flow monitor <NAME> cache',
              !aclOk && `ACL ${p.blockAclId} блокировка UDP/IP от ${p.blockSrcIp} + permit ip any any`,
              !blockIfOk && `ip access-group ${p.blockAclId} in на ${p.blockIf}`,
              !tunnelUpOk && `no shutdown на ${p.tunnelIf}`,
              !mtuOk && `ip mtu ${p.maxIpMtu} на ${p.tunnelIf}`,
              !mssOk && `ip tcp adjust-mss ${p.maxTcpMss} на ${p.tunnelIf}`,
              !dfOk && `ping ${p.dfPingTarget ?? '<IP>'} size ${requiredDfSize} df-bit`,
              !costOk && `ip ospf cost >= ${p.minOspfCost} на ${p.ospfCostIf}`,
            ].filter(Boolean).join(', ')})`,
      };
    }
    case 'fw.zonesNat': {
      const fw = dev?.firewall;
      const missing: string[] = [];
      for (const z of p.zones ?? []) {
        const iface = dev?.interfaces[z.ifName];
        if (!iface || iface.nameif !== z.nameif || iface.securityLevel !== z.securityLevel) {
          missing.push(`${z.ifName}: nameif ${z.nameif}, security-level ${z.securityLevel}`);
        }
      }
      if (p.patObject) {
        const obj = fw?.networkObjects?.[p.patObject.name];
        const patOk =
          obj?.kind === 'subnet' &&
          obj.ip === p.patObject.subnet &&
          obj.mask === p.patObject.mask &&
          obj.nat?.mode === 'dynamic-interface' &&
          obj.nat.srcZone === p.patObject.srcZone &&
          obj.nat.dstZone === p.patObject.dstZone;
        if (!patOk) missing.push(`object network ${p.patObject.name} (PAT ${p.patObject.srcZone}→${p.patObject.dstZone})`);
      }
      if (p.staticNatObject) {
        const obj = fw?.networkObjects?.[p.staticNatObject.name];
        const stOk =
          obj?.kind === 'host' &&
          obj.ip === p.staticNatObject.hostIp &&
          obj.nat?.mode === 'static' &&
          obj.nat.srcZone === p.staticNatObject.srcZone &&
          obj.nat.dstZone === p.staticNatObject.dstZone &&
          obj.nat.mappedIp === p.staticNatObject.mappedIp &&
          (!p.staticNatObject.serviceProto || obj.nat.serviceProto === p.staticNatObject.serviceProto) &&
          (!p.staticNatObject.realPort || obj.nat.realPort === p.staticNatObject.realPort) &&
          (!p.staticNatObject.mappedPort || obj.nat.mappedPort === p.staticNatObject.mappedPort);
        if (!stOk) {
          missing.push(`object network ${p.staticNatObject.name} (Static NAT ${p.staticNatObject.hostIp}→${p.staticNatObject.mappedIp})`);
        }
      }
      if (p.outsideAcl) {
        const rules = fw?.namedAcls?.[p.outsideAcl.aclName] ?? [];
        const hasRule = rules.some(
          (r) =>
            r.action === 'permit' &&
            (r.protocol === 'tcp' || r.protocol === 'ip') &&
            r.dst === `host ${p.outsideAcl!.dstHost}` &&
            (!p.outsideAcl!.port || r.eqPort === p.outsideAcl!.port)
        );
        const ag = fw?.accessGroups?.[p.outsideAcl.appliedZone];
        const agOk = ag?.aclName === p.outsideAcl.aclName && ag.direction === 'in';
        if (!hasRule) missing.push(`ACL ${p.outsideAcl.aclName} permit tcp any host ${p.outsideAcl.dstHost} eq ${p.outsideAcl.port}`);
        if (!agOk) missing.push(`access-group ${p.outsideAcl.aclName} in interface ${p.outsideAcl.appliedZone}`);
      }
      if (p.packetTracerProbe && !hasVerifiedFirewallPacket(dev, p.packetTracerProbe)) {
        missing.push(`${formatFirewallPacketProbe(p.packetTracerProbe)} (ALLOW на текущей конфигурации)`);
      }
      const ok = missing.length === 0;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: зоны безопасности ASA, Dynamic PAT, Static NAT DMZ и ACL настроены`
          : `${dev?.hostname ?? p.device}: завершите настройку периметра (${missing.join(', ')})`,
      };
    }
    case 'fw.haAnyconnect': {
      const fw = dev?.firewall;
      const fo = fw?.failover;
      const ac = fw?.anyconnect;
      const missing: string[] = [];
      if (p.requireFailover && !fo?.enabled) missing.push('failover');
      if (p.failoverUnit && fo?.unit !== p.failoverUnit) missing.push(`failover lan unit ${p.failoverUnit}`);
      if (p.failoverLanIf && fo?.lanIf !== p.failoverLanIf) missing.push(`failover lan interface ... ${p.failoverLanIf}`);
      if (p.failoverLinkIf && fo?.linkIf !== p.failoverLinkIf) missing.push(`failover link ... ${p.failoverLinkIf}`);
      if (p.failoverKey && fo?.key !== p.failoverKey) missing.push('failover key');
      if (p.failoverLanIf && (!fo?.lanIp || !fo?.lanStandbyIp)) missing.push('failover interface ip <LAN>');
      for (const mz of p.monitoredZones ?? []) {
        if (!fo?.monitoredZones?.includes(mz)) missing.push(`monitor-interface ${mz}`);
      }
      if (p.poolName) {
        const pool = ac?.localPools?.[p.poolName];
        const expectedRange = p.poolRange?.split('-');
        const poolOk = Boolean(pool && (!expectedRange || (pool.startIp === expectedRange[0] && pool.endIp === expectedRange[1])));
        if (!poolOk) missing.push(`ip local pool ${p.poolName}`);
      }
      for (const [name, expected] of [
        [p.aaaPrimary, p.aaaPrimaryServer],
        [p.aaaSecondary2fa, p.aaaSecondaryServer],
      ] as const) {
        if (!name) continue;
        const server = ac?.aaaServers?.[name];
        if (!server?.hostIp || (expected && (
          server.protocol !== expected.protocol || (expected.hostIp && server.hostIp !== expected.hostIp)
        ))) {
          missing.push(expected
            ? `aaa-server ${name} (${expected.protocol}, ${expected.hostIp ?? 'host'})`
            : `aaa-server ${name} (protocol + host)`);
        }
      }
      if (p.webvpnZone && (!ac?.webvpnZones?.includes(p.webvpnZone) || !ac?.anyconnectEnabled)) {
        missing.push(`webvpn enable ${p.webvpnZone} + anyconnect enable`);
      }
      if (p.groupPolicy) {
        const gp = ac?.groupPolicies?.[p.groupPolicy];
        if (!gp?.protocol || !gp?.dnsServer || !gp?.splitTunnelPolicy) {
          missing.push(`group-policy ${p.groupPolicy} (ssl-client, dns, split-tunnel)`);
        }
      }
      if (p.tunnelGroup) {
        const tg = ac?.tunnelGroups?.[p.tunnelGroup];
        const tgOk =
          tg?.type === 'remote-access' &&
          (!p.poolName || tg.addressPool === p.poolName) &&
          (!p.aaaPrimary || tg.authServerGroup === p.aaaPrimary) &&
          (!p.aaaSecondary2fa || tg.secondaryAuthGroup === p.aaaSecondary2fa) &&
          (!p.groupPolicy || tg.defaultGroupPolicy === p.groupPolicy);
        if (!tgOk) missing.push(`tunnel-group ${p.tunnelGroup} (pool, primary AAA, secondary 2FA, group-policy)`);
      }
      const ok = missing.length === 0;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: Active/Standby Failover и AnyConnect Remote Access VPN с 2FA активны`
          : `${dev?.hostname ?? p.device}: завершите настройку HA и AnyConnect (${missing.join(', ')})`,
      };
    }
    case 'fw.ngfwFtd': {
      const fw = dev?.firewall;
      const pol = fw?.ngfwPolicies?.[p.policyName];
      const missing: string[] = [];
      if (!pol) {
        missing.push(`ngfw policy ${p.policyName}`);
      } else {
        if (
          p.intrusionPolicyName &&
          (pol.intrusionPolicy?.name !== p.intrusionPolicyName ||
            (p.intrusionMode && pol.intrusionPolicy?.mode !== p.intrusionMode))
        ) {
          missing.push(`intrusion-policy ${p.intrusionPolicyName} mode ${p.intrusionMode ?? 'prevention'}`);
        }
        for (const app of p.blockedApps ?? []) {
          if (!pol.blockedApps?.includes(app.toLowerCase())) missing.push(`application-control block ${app}`);
        }
        for (const cat of p.blockedUrlCategories ?? []) {
          if (!pol.blockedUrlCategories?.includes(cat.toLowerCase())) missing.push(`url-filtering block ${cat}`);
        }
        if (p.sslTrustpoint && (!pol.sslDecryption?.enabled || pol.sslDecryption.trustpoint !== p.sslTrustpoint)) {
          missing.push(`ssl-decryption enable trustpoint ${p.sslTrustpoint}`);
        }
        if (p.defaultAction && pol.defaultAction !== p.defaultAction) {
          missing.push(`default-action ${p.defaultAction}`);
        }
        if (p.appliedZone && pol.appliedZone !== p.appliedZone) {
          missing.push(`apply interface ${p.appliedZone}`);
        }
      }
      if (p.requireThreatAudit && !fw?.inspectedThreatLogs) {
        missing.push('show firepower policy / show ips statistics');
      }
      const ok = missing.length === 0;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: Cisco Firepower NGFW (${p.policyName}) — IPS, AVC, URL-фильтрация и TLS-дешифрование активны`
          : `${dev?.hostname ?? p.device}: завершите NGFW-политику (${missing.join(', ')})`,
      };
    }
    case 'fw.perimeterTriage': {
      const fw = dev?.firewall;
      const missing: string[] = [];
      if (p.staticNatObj) {
        const obj = fw?.networkObjects?.[p.staticNatObj.name];
        const okObj =
          obj?.ip === p.staticNatObj.hostIp &&
          obj.nat?.mode === 'static' &&
          obj.nat.mappedIp === p.staticNatObj.mappedIp &&
          (!p.staticNatObj.realPort || obj.nat.realPort === p.staticNatObj.realPort) &&
          (!p.staticNatObj.mappedPort || obj.nat.mappedPort === p.staticNatObj.mappedPort);
        if (!okObj) missing.push(`исправить Static NAT ${p.staticNatObj.name} → ${p.staticNatObj.mappedIp}`);
      }
      if (p.outsideAcl) {
        const rules = fw?.namedAcls?.[p.outsideAcl.aclName] ?? [];
        const hasPermit = rules.some(
          (r) =>
            r.action === 'permit' &&
            (r.protocol === 'tcp' || r.protocol === 'ip') &&
            r.dst === `host ${p.outsideAcl!.dstHost}` &&
            (!p.outsideAcl!.port || r.eqPort === p.outsideAcl!.port)
        );
        const ag = fw?.accessGroups?.[p.outsideAcl.appliedZone];
        if (!hasPermit) missing.push(`ACL ${p.outsideAcl.aclName} permit tcp any host ${p.outsideAcl.dstHost} eq ${p.outsideAcl.port}`);
        if (ag?.aclName !== p.outsideAcl.aclName || ag.direction !== 'in') {
          missing.push(`access-group ${p.outsideAcl.aclName} in interface ${p.outsideAcl.appliedZone}`);
        }
      }
      if (p.requireFailoverEnabled && !fw?.failover?.enabled) missing.push('failover');
      if (p.monitoredZone && !fw?.failover?.monitoredZones?.includes(p.monitoredZone)) {
        missing.push(`monitor-interface ${p.monitoredZone}`);
      }
      if (p.ngfwPolicyName) {
        const pol = fw?.ngfwPolicies?.[p.ngfwPolicyName];
        if (p.requireIpsPrevention && pol?.intrusionPolicy?.mode !== 'prevention') {
          missing.push(`IPS prevention в ${p.ngfwPolicyName}`);
        }
        if (p.requiredUrlBlock && !pol?.blockedUrlCategories?.includes(p.requiredUrlBlock.toLowerCase())) {
          missing.push(`url-filtering block ${p.requiredUrlBlock}`);
        }
      }
      if (p.packetTracerProbe && !hasVerifiedFirewallPacket(dev, p.packetTracerProbe)) {
        missing.push(`${formatFirewallPacketProbe(p.packetTracerProbe)} (ALLOW на текущей конфигурации)`);
      }
      const ok = missing.length === 0;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: инцидент периметра устранён (DMZ Static NAT, ACL, Failover HA, FTD IPS)`
          : `${dev?.hostname ?? p.device}: устраните сбои периметра (${missing.join(', ')})`,
      };
    }
    case 'wifi.apPortPoe': {
      const iface = dev?.interfaces[p.apIf];
      const missing: string[] = [];
      if (!iface) {
        missing.push(`интерфейс ${p.apIf}`);
      } else {
        if (p.requirePoeAuto && iface.poe?.mode !== 'auto') missing.push(`power inline auto на ${p.apIf}`);
        if (p.minPoeMw !== undefined && (iface.poe?.maxMw ?? 0) < p.minPoeMw) {
          missing.push(`PoE+ бюджет >= ${p.minPoeMw} mW на ${p.apIf}`);
        }
        if (p.requireCdp && !iface.cdpEnabled) missing.push(`cdp enable на ${p.apIf}`);
        if (p.requireLldp) {
          if (!dev?.wireless?.lldpRun) missing.push('lldp run');
          if (!iface.lldpTransmit) missing.push(`lldp transmit на ${p.apIf}`);
          if (!iface.lldpReceive) missing.push(`lldp receive на ${p.apIf}`);
        }
        if (
          p.requireAccessVlan !== undefined &&
          (iface.switchport?.mode !== 'access' || iface.switchport.accessVlan !== p.requireAccessVlan)
        ) {
          missing.push(`switchport access vlan ${p.requireAccessVlan} на ${p.apIf}`);
        }
      }
      const ok = missing.length === 0;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: порт точки доступа ${p.apIf} готов (PoE+, CDP/LLDP, VLAN)`
          : `${dev?.hostname ?? p.device}: настройте порт AP (${missing.join(', ')})`,
      };
    }
    case 'wifi.wlcLocalSsid': {
      const w = dev?.wireless;
      const wl = w?.wlans?.[p.wlanProfile];
      const pp = w?.policyProfiles?.[p.policyProfile];
      const tagMap = w?.policyTags?.[p.policyTag];
      const missing: string[] = [];
      if (!wl || wl.wlanId !== p.wlanId || wl.ssid !== p.ssid) {
        missing.push(`wlan ${p.wlanProfile} ${p.wlanId} ${p.ssid}`);
      } else {
        if (p.securityMode && wl.securityMode !== p.securityMode) missing.push(`security ${p.securityMode}`);
        if (!wl.psk) missing.push('WPA PSK ключ');
        if (wl.shutdown) missing.push(`no shutdown в wlan ${p.wlanProfile}`);
      }
      if (!pp) {
        missing.push(`wireless profile policy ${p.policyProfile}`);
      } else {
        if (pp.vlanId !== p.vlanId) missing.push(`vlan ${p.vlanId} в ${p.policyProfile}`);
        if (!pp.centralSwitching) missing.push('central switching (Local Mode)');
        if (pp.shutdown) missing.push(`no shutdown в policy ${p.policyProfile}`);
      }
      if (!tagMap || tagMap[p.wlanProfile] !== p.policyProfile) {
        missing.push(`wireless tag policy ${p.policyTag} (${p.wlanProfile} -> ${p.policyProfile})`);
      }
      const ok = missing.length === 0;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: WLC 9800 Local Mode SSID «${p.ssid}» (VLAN ${p.vlanId}) активен`
          : `${dev?.hostname ?? p.device}: завершите настройку WLC Local Mode (${missing.join(', ')})`,
      };
    }
    case 'wifi.flexRoamingRrm': {
      const w = dev?.wireless;
      const wl = w?.wlans?.[p.wlanProfile];
      const pp = w?.policyProfiles?.[p.policyProfile];
      const missing: string[] = [];
      if (!wl) {
        missing.push(`wlan ${p.wlanProfile}`);
      } else {
        if (p.require80211r && !wl.fastTransition80211r) missing.push('security ft (802.11r)');
        if (p.require80211k && !wl.dot11k) missing.push('radio policy dot11k (802.11k)');
        if (p.require80211v && !wl.bssTransition80211v) missing.push('bss-transition (802.11v)');
        if (wl.shutdown) missing.push(`no shutdown в wlan ${p.wlanProfile}`);
      }
      if (!pp) {
        missing.push(`wireless profile policy ${p.policyProfile}`);
      } else {
        if (p.requireLocalSwitching && pp.centralSwitching) missing.push('no central switching (FlexConnect)');
        if (p.requireLocalDhcp && pp.centralDhcp) missing.push('no central dhcp');
        if (pp.shutdown) missing.push(`no shutdown в policy ${p.policyProfile}`);
      }
      if (p.flexProfile) {
        const fp = w?.flexProfiles?.[p.flexProfile];
        if (!fp) {
          missing.push(`wireless profile flex ${p.flexProfile}`);
        } else {
          if (p.flexNativeVlan !== undefined && fp.nativeVlanId !== p.flexNativeVlan) {
            missing.push(`native-vlan-id ${p.flexNativeVlan}`);
          }
          if (p.flexMappedVlan && fp.vlanMappings?.[p.flexMappedVlan.name] !== p.flexMappedVlan.id) {
            missing.push(`vlan-name ${p.flexMappedVlan.name} vlan-id ${p.flexMappedVlan.id}`);
          }
        }
      }
      if (p.requireRrmDca && !w?.rrm5ghz?.dcaAuto) missing.push('ap dot11 5ghz rrm channel dca');
      if (p.requireRrmTpc && !w?.rrm5ghz?.tpcAuto) missing.push('ap dot11 5ghz rrm txpower auto');
      if (p.rrmChannelWidth && w?.rrm5ghz?.channelWidth !== p.rrmChannelWidth) {
        missing.push(`ap dot11 5ghz rrm channel width ${p.rrmChannelWidth}`);
      }
      const ok = missing.length === 0;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: FlexConnect Local Switching, бесшовный роуминг 802.11r/k/v и 5 GHz RRM настроены`
          : `${dev?.hostname ?? p.device}: завершите FlexConnect / Roaming / RRM (${missing.join(', ')})`,
      };
    }
    case 'wifi.iseFabricWireless': {
      const w = dev?.wireless;
      const wl = w?.wlans?.[p.wlanProfile];
      const pp = w?.policyProfiles?.[p.policyProfile];
      const missing: string[] = [];
      if (
        p.iseServerName &&
        (!w?.iseRadiusServer ||
          w.iseRadiusServer.name !== p.iseServerName ||
          (p.iseServerIp && w.iseRadiusServer.ip !== p.iseServerIp) ||
          w.iseRadiusServer.authList !== p.authList)
      ) {
        missing.push(`radius server ${p.iseServerName} (ISE ${p.iseServerIp ?? ''} auth-list ${p.authList})`);
      }
      if (!wl) {
        missing.push(`wlan ${p.wlanProfile}`);
      } else {
        if (wl.authList !== p.authList) missing.push(`security dot1x authentication-list ${p.authList}`);
        if (p.requireWpa3Dot1x && wl.securityMode !== 'wpa3-dot1x') missing.push('security wpa wpa3 (Enterprise)');
        if (wl.shutdown) missing.push(`no shutdown в wlan ${p.wlanProfile}`);
      }
      if (!pp) {
        missing.push(`wireless profile policy ${p.policyProfile}`);
      } else {
        if (p.requireAaaOverride && !pp.aaaOverride) missing.push('aaa-override');
        if (p.requireRadiusProfiling && !pp.radiusProfiling) missing.push('radius-profiling');
        if (p.fabricVn && pp.fabricVn !== p.fabricVn) missing.push(`fabric vn ${p.fabricVn}`);
        if (p.requireDynamicSgt && !pp.dynamicSgt) missing.push('sgt-policy dynamic');
        if (pp.shutdown) missing.push(`no shutdown в policy ${p.policyProfile}`);
      }
      if (p.policyTag && w?.policyTags?.[p.policyTag]?.[p.wlanProfile] !== p.policyProfile) {
        missing.push(`wireless tag policy ${p.policyTag}`);
      }
      if (p.requireFabric && !w?.fabricEnabled) missing.push('wireless fabric enable');
      if (p.requireWirelessAudit && !w?.inspectedWireless) missing.push('show wireless fabric summary');
      const ok = missing.length === 0;
      return {
        predicate: p,
        passed: ok,
        detail: ok
          ? `${dev?.hostname}: Wi-Fi интегрирован с Cisco ISE (802.1X, динамические VLAN/SGT) и SD-Access Fabric Wireless`
          : `${dev?.hostname ?? p.device}: завершите интеграцию ISE / Fabric Wireless (${missing.join(', ')})`,
      };
    }
    default:
      return { predicate: p, passed: false, detail: 'Неизвестный предикат' };
  }
}

export function evaluateGoals(
  state: NetworkState,
  goals: GoalPredicate[]
): { allPassed: boolean; results: GoalCheckResult[] } {
  const results = goals.map((g) => evaluatePredicate(state, g));
  return { allPassed: results.every((r) => r.passed), results };
}

/**
 * Pure static requirement description derived solely from the goal predicate and
 * immutable initial scenario state — NEVER inspects mutated runtime state.
 * Used in Exam mode prior to submission so criteria text cannot leak pass/fail state.
 */
export function describeGoalCriterion(p: GoalPredicate, initialState: NetworkState): string {
  const devLabel =
    'device' in p ? initialState.devices[p.device]?.hostname ?? p.device : '';
  switch (p.type) {
    case 'hostname':
      return `${devLabel}: задать hostname ${p.hostname}`;
    case 'mode':
      return `${devLabel}: перейти в режим ${p.modes.join(' / ')}`;
    case 'privilege':
      return `${devLabel}: повысить уровень привилегий до ${p.min}`;
    case 'config.saved':
      return `${devLabel}: сохранить running-config в startup-config`;
    case 'if.admin':
      return `${devLabel} ${p.ifName}: ${p.up ? 'включить интерфейс (no shutdown)' : 'выключить интерфейс (shutdown)'}`;
    case 'if.switchportMode':
      return `${devLabel} ${p.ifName}: режим switchport mode ${p.mode}`;
    case 'if.accessVlan':
      return `${devLabel} ${p.ifName}: назначить access VLAN ${p.vlanId}`;
    case 'if.trunkAllowed':
      return `${devLabel} ${p.ifName}: разрешить VLAN ${p.vlans.join(', ')} на trunk`;
    case 'if.nativeVlan':
      return `${devLabel} ${p.ifName}: задать native VLAN ${p.vlanId}`;
    case 'if.ipv4':
      return `${devLabel} ${p.ifName}: назначить IPv4 ${p.address}/${p.prefix}`;
    case 'vlan.exists':
      return `${devLabel}: создать VLAN ${p.vlanId}${p.name ? ` (${p.name})` : ''}`;
    case 'route.exists':
      return `${devLabel}: настроить маршрут ${p.prefix}/${p.prefixLen}${p.nextHop ? ` via ${p.nextHop}` : ''}`;
    case 'link.physicalDown':
      return 'Отключить линк основного пути';
    case 'lacp.pilotPath':
      return p.oneCableDown ? 'Связь VLAN сохраняется после обрыва одного кабеля' : 'Согласован LACP; VLAN проходит между ПК';
    case 'stp.failover':
      return 'Резервный порт ведёт к прежнему корню; VLAN проходит между ПК';
    case 'stp.bridgePriority':
      return `${devLabel}: задать CST bridge priority ${p.priority}`;
    case 'ospf.configured':
      return `${devLabel}: настроить OSPF ${p.processId}${p.routerId ? ` (RID ${p.routerId})` : ''}, area ${p.area ?? 0}${p.passiveIf ? `, passive-interface ${p.passiveIf}` : ''}${p.minNeighbors ? `, FULL-соседей >= ${p.minNeighbors}` : ''}`;
    case 'acl.rule':
      return `${devLabel}: ACL ${p.aclId} — ${p.action} ${p.protocol ?? 'ip'}${p.eqPort ? ` eq ${p.eqPort}` : ''}`;
    case 'if.accessGroup':
      return `${devLabel} ${p.ifName}: применить ip access-group ${p.aclId} ${p.direction}` +
        (p.requireTelnetOnlyFilter ? ' после проверки deny TCP/23 и следующего за ним permit IP' : '');
    case 'dhcp.pool':
      return `${devLabel}: DHCP-пул ${p.poolName}${p.network ? ` (${p.network}${p.mask ? ` ${p.mask}` : ''})` : ''}${p.excludedRange ? `, исключить ${p.excludedRange.start}–${p.excludedRange.end}` : ''}${p.requireAvailableAddress ? ', оставить адреса для выдачи' : ''}`;
    case 'tshoot.mtuNetflow':
      return `${devLabel}: устранить DDoS (ACL ${p.blockAclId ?? '—'}), MTU/MSS на ${p.tunnelIf ?? 'Tunnel0'}, DF-пробу и асимметрию OSPF`;
    case 'l2.vlanReachable':
      return `Связность L2 VLAN ${p.vlanId}: ${initialState.devices[p.fromDevice]?.hostname ?? p.fromDevice} ↔ ${initialState.devices[p.toDevice]?.hostname ?? p.toDevice}`;
    case 'ipv4.sviReachable':
      return `${devLabel}: IPv4-доступность SVI до ${p.destination}`;
    case 'ipv4.hostReachable':
      return `IPv4-доступность между ${initialState.devices[p.fromHost]?.hostname ?? p.fromHost} и ${initialState.devices[p.toHost]?.hostname ?? p.toHost}${p.viaRouter ? ` через ${initialState.devices[p.viaRouter]?.hostname ?? p.viaRouter}` : ''}`;
    default: {
      const initialEval = evaluatePredicate(initialState, p);
      return initialEval.detail;
    }
  }
}
