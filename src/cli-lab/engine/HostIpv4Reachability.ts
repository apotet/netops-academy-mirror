import type { NetworkState, DeviceState } from './types';
import { deriveSpanningTree, isStpForwarding } from './SpanningTree';
import { checkVlanPath } from './VlanPath';

/**
 * Deterministic, read-only host reachability via a switched VLAN.
 * This is a configuration/forwarding-state model, NOT generated ICMP packets,
 * ARP or FDB learning. Direct router-on-a-stick links support routing between VLANs.
 */
export interface HostPathResult {
  reachable: boolean;
  vlanId?: number;
  routedPath?: { routerId: string; linkIndex: number; sourceVlan: number; destinationVlan: number };
  detail: string;
}

function toInt(ip: string): number {
  const octets = ip.split('.').map(Number);
  if (octets.length !== 4 || octets.some(v => !Number.isInteger(v) || v < 0 || v > 255)) return NaN;
  return octets.reduce((a, v) => ((a << 8) | v) >>> 0, 0);
}
function sameSubnet(a: string, b: string, prefix: number): boolean {
  if (prefix < 0 || prefix > 32) return false;
  const m = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (toInt(a) & m) === (toInt(b) & m);
}
interface Attachment { host: DeviceState; switchId: string; switchPort: string; ip: { address: string; prefix: number } }
function attachment(state: NetworkState, id: string): Attachment | null {
  const host = state.devices[id];
  if (!host || host.vendor !== 'linux-host') return null;
  const interfaces = Object.values(host.interfaces).filter(i => i.adminUp && i.ipv4);
  if (interfaces.length !== 1) return null;
  const nic = interfaces[0];
  const links = state.links.filter(l =>
    (l.a === id && l.aIf === nic.name) || (l.b === id && l.bIf === nic.name));
  if (links.length !== 1 || !links[0].up) return null;
  const link = links[0];
  const switchId = link.a === id ? link.b : link.a;
  const switchPort = link.a === id ? link.bIf : link.aIf;
  const vendor = state.devices[switchId]?.vendor;
  if (vendor !== 'cisco-ios' && vendor !== 'eltex-mes') return null;
  return { host, switchId, switchPort, ip: nic.ipv4! };
}

export function checkHostIpv4Reachability(
  state: NetworkState, fromHost: string, toHost: string, viaRouter?: string,
): HostPathResult {
  const a = attachment(state, fromHost), b = attachment(state, toHost);
  if (!a || !b) return { reachable: false, detail: 'ПК без IP или подключённого активного интерфейса' };
  const portA = state.devices[a.switchId].interfaces[a.switchPort];
  const portB = state.devices[b.switchId].interfaces[b.switchPort];
  const vlanA = portA?.switchport?.mode === 'access' ? portA.switchport.accessVlan : undefined;
  const vlanB = portB?.switchport?.mode === 'access' ? portB.switchport.accessVlan : undefined;
  if (!vlanA || !vlanB) return { reachable: false, detail: 'Для ПК требуются настроенные access VLAN' };
  if (a.ip.address === b.ip.address) return { reachable: false, vlanId: vlanA, detail: 'Конфликт IP-адресов ПК' };
  if (vlanA !== vlanB) return checkRouterOnAStick(state, a, b, vlanA, vlanB, viaRouter);
  if (viaRouter) return { reachable: false, detail: 'Для проверки межвланового пути ПК должны находиться в разных VLAN' };
  if (!sameSubnet(a.ip.address,b.ip.address,a.ip.prefix) ||
      !sameSubnet(a.ip.address,b.ip.address,b.ip.prefix)) {
    return { reachable: false, vlanId: vlanA, detail: 'IP и маски ПК не согласованы для прямой связи' };
  }
  const result = checkVlanPath(state, vlanA, a.switchId, a.switchPort, b.switchId, b.switchPort);
  return { reachable: result.reachable, vlanId: vlanA,
    detail: result.reachable
      ? `ПК ${a.host.hostname} ↔ ${b.host.hostname}: VLAN ${vlanA}, IP и сквозная L2-проходимость подтверждены моделью (без ICMP/ARP)`
      : result.detail };
}

/** Limited to two access clients on one switch and one directly attached 802.1Q router. */
function checkRouterOnAStick(
  state: NetworkState, a: Attachment, b: Attachment, vlanA: number, vlanB: number, viaRouter?: string,
): HostPathResult {
  const unreachable = { reachable: false, detail: 'Межвлановый путь не подтверждён: проверьте порты, trunk, сабинтерфейсы и шлюзы ПК' };
  if (a.switchId !== b.switchId ||
    sameSubnet(a.ip.address, b.ip.address, a.ip.prefix) ||
    sameSubnet(a.ip.address, b.ip.address, b.ip.prefix)) return unreachable;

  const switchId = a.switchId;
  const tree = deriveSpanningTree(state);
  if (!isStpForwarding(state, tree, switchId, a.switchPort, vlanA) ||
    !isStpForwarding(state, tree, switchId, b.switchPort, vlanB)) return unreachable;

  function hasGateway(router: DeviceState, parent: string, endpoint: Attachment, vlan: number): boolean {
    const gateway = endpoint.host.routes.find(route => route.prefix === '0.0.0.0' && route.prefixLen === 0)?.nextHop;
    return Boolean(gateway && gateway !== endpoint.ip.address &&
      Object.values(router.interfaces).some(iface =>
        iface.name.startsWith(parent + '.') && iface.adminUp && iface.dot1qVlan === vlan &&
        iface.ipv4?.address === gateway && iface.ipv4.prefix === endpoint.ip.prefix &&
        sameSubnet(gateway, endpoint.ip.address, endpoint.ip.prefix)
      ));
  }

  for (const [linkIndex, link] of state.links.entries()) {
    if (!link.up || (link.a !== switchId && link.b !== switchId)) continue;
    const switchIsA = link.a === switchId;
    const switchPort = switchIsA ? link.aIf : link.bIf;
    const router = state.devices[switchIsA ? link.b : link.a];
    const parent = switchIsA ? link.bIf : link.aIf;
    if (router?.vendor !== 'cisco-ios' || !router.ipRouting ||
      (viaRouter !== undefined && router.id !== viaRouter) || !router.interfaces[parent]?.adminUp ||
      state.devices[switchId].interfaces[switchPort].switchport?.mode !== 'trunk') continue;
    if (!isStpForwarding(state, tree, switchId, switchPort, vlanA) ||
      !isStpForwarding(state, tree, switchId, switchPort, vlanB) ||
      !hasGateway(router, parent, a, vlanA) || !hasGateway(router, parent, b, vlanB)) continue;
    return {
      reachable: true,
      detail: 'ПК ' + a.host.hostname + ' ↔ ' + b.host.hostname + ': VLAN ' + vlanA + ' ↔ ' + vlanB +
        ' через ' + router.hostname + ' (модель 802.1Q и IPv4)',
      routedPath: { routerId: router.id, linkIndex, sourceVlan: vlanA, destinationVlan: vlanB },
    };
  }
  return unreachable;
}
