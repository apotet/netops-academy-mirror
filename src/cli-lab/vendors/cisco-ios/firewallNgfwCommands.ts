import {
  interfaceArgument,
  ipv4Argument,
  isIpv4,
  maskArgument,
  maskToPrefix,
  normalizeIfaceName,
  wordArgument,
} from './arguments';
import { createSyslogEntry, ensureSyslogRuntime } from '../../engine/SyslogEngine';
import {
  CommandArgument,
  CommandSpec,
  DeviceState,
  FirewallNgfwConfig,
  NetworkState,
} from '../../engine/types';

function commitDevice(state: NetworkState, device: DeviceState): NetworkState {
  return { ...state, devices: { ...state.devices, [device.id]: device } };
}

function ensureFirewall(device: DeviceState): FirewallNgfwConfig {
  if (!device.firewall) {
    device.firewall = {};
  }
  return device.firewall;
}

function normalizePort(p: string): string {
  const lower = p.toLowerCase();
  if (lower === 'https') return '443';
  if (lower === 'http' || lower === 'www') return '80';
  if (lower === 'ssh') return '22';
  if (lower === 'dns' || lower === 'domain') return '53';
  return p;
}

const secLevelArg: CommandArgument = {
  name: '<0-100>',
  description: 'Security level (0=outside, 50=dmz, 100=inside)',
  validate: (v) => /^\d+$/.test(v) && Number(v) >= 0 && Number(v) <= 100,
};

const zonePairParenArg: CommandArgument = {
  name: '(<SRC>,<DST>)',
  description: 'Source and destination zones, e.g. (inside,outside)',
  validate: (v) => /^\([A-Za-z0-9_-]+,[A-Za-z0-9_-]+\)$/.test(v),
};

const portNumArg: CommandArgument = {
  name: '<port|https|http|ssh>',
  description: 'TCP/UDP port number or service name',
  validate: (v) =>
    /^(https|http|www|ssh|dns|domain)$/i.test(v) ||
    (/^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 65535),
};

const ipRangeArg: CommandArgument = {
  name: '<START_IP-END_IP>',
  description: 'Local IP pool range (e.g. 10.250.0.10-10.250.0.200)',
  validate: (v) => {
    const parts = v.split('-');
    return parts.length === 2 && isIpv4(parts[0]) && isIpv4(parts[1]);
  },
};

const protoSvcArg: CommandArgument = {
  name: 'tcp|udp',
  description: 'Service protocol',
  validate: (v) => v.toLowerCase() === 'tcp' || v.toLowerCase() === 'udp',
};

const ptProtoArg: CommandArgument = {
  name: 'tcp|udp|icmp',
  description: 'Packet protocol',
  validate: (v) => ['tcp', 'udp', 'icmp'].includes(v.toLowerCase()),
};

export const ciscoFirewallCommands: CommandSpec[] = [
  // ── 1. Security Zones (ASA nameif & security-level) ──
  {
    id: 'cisco.fw_nameif',
    match: ['nameif'],
    arguments: [[wordArgument]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const zone = tokens[1].toLowerCase();
      const prev = device.interfaces[ifName];
      const autoLevel = prev.securityLevel !== undefined ? prev.securityLevel : zone === 'inside' ? 100 : 0;
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...prev, nameif: zone, securityLevel: autoLevel },
      };
      return {
        output: `INFO: Security level for "${zone}" set to ${autoLevel} by default.`,
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.fw_security_level',
    match: ['security-level'],
    arguments: [[secLevelArg]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const level = Number(tokens[1]);
      const prev = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...prev, securityLevel: level },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 2. Network Objects, Dynamic PAT & Static NAT / Port Forwarding ──
  {
    id: 'cisco.fw_object_network',
    match: ['object', 'network'],
    arguments: [[wordArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[2];
      const fw = ensureFirewall(device);
      const objs = fw.networkObjects ?? {};
      if (!objs[name]) {
        fw.networkObjects = { ...objs, [name]: { name } };
      }
      device.modeCtx = { mode: 'config-network-object', networkObjectName: name };
      return {
        output: '',
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.fw_obj_host',
    match: ['host'],
    arguments: [[ipv4Argument]],
    modes: ['config-network-object'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const objName = device.modeCtx.networkObjectName!;
      const ip = tokens[1];
      const fw = ensureFirewall(device);
      const prev = fw.networkObjects?.[objName] ?? { name: objName };
      fw.networkObjects = {
        ...(fw.networkObjects ?? {}),
        [objName]: { ...prev, kind: 'host', ip, mask: undefined },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_obj_subnet',
    match: ['subnet'],
    arguments: [[ipv4Argument, maskArgument]],
    modes: ['config-network-object'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const objName = device.modeCtx.networkObjectName!;
      const ip = tokens[1];
      const mask = tokens[2];
      if (!isIpv4(ip) || maskToPrefix(mask) === null) {
        return { output: '% Invalid subnet address or netmask', error: true };
      }
      const fw = ensureFirewall(device);
      const prev = fw.networkObjects?.[objName] ?? { name: objName };
      fw.networkObjects = {
        ...(fw.networkObjects ?? {}),
        [objName]: { ...prev, kind: 'subnet', ip, mask },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_obj_nat',
    match: ['nat'],
    arguments: [
      [
        zonePairParenArg,
        { keyword: 'dynamic', description: 'Dynamic PAT overload' },
        { keyword: 'interface', description: 'Translate to egress interface IP' },
      ],
      [
        zonePairParenArg,
        { keyword: 'static', description: 'Static 1:1 NAT' },
        ipv4Argument,
      ],
      [
        zonePairParenArg,
        { keyword: 'static', description: 'Static NAT with Port Forwarding' },
        ipv4Argument,
        { keyword: 'service', description: 'Port forwarding service mapping' },
        protoSvcArg,
        portNumArg,
        portNumArg,
      ],
    ],
    modes: ['config-network-object'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const objName = device.modeCtx.networkObjectName!;
      const pairMatch = /^\(([A-Za-z0-9_-]+),([A-Za-z0-9_-]+)\)$/.exec(tokens[1]);
      if (!pairMatch) return { output: '% Invalid NAT zone pair format; use (src,dst)', error: true };
      const srcZone = pairMatch[1].toLowerCase();
      const dstZone = pairMatch[2].toLowerCase();
      const fw = ensureFirewall(device);
      const prev = fw.networkObjects?.[objName] ?? { name: objName };

      if (tokens[2].toLowerCase() === 'dynamic') {
        fw.networkObjects = {
          ...(fw.networkObjects ?? {}),
          [objName]: {
            ...prev,
            nat: { srcZone, dstZone, mode: 'dynamic-interface' },
          },
        };
      } else {
        const mappedIp = tokens[3];
        const hasSvc = tokens[4]?.toLowerCase() === 'service';
        const serviceProto = hasSvc ? (tokens[5].toLowerCase() as 'tcp' | 'udp') : undefined;
        const realPort = hasSvc ? normalizePort(tokens[6]) : undefined;
        const mappedPort = hasSvc ? normalizePort(tokens[7]) : undefined;
        fw.networkObjects = {
          ...(fw.networkObjects ?? {}),
          [objName]: {
            ...prev,
            nat: { srcZone, dstZone, mode: 'static', mappedIp, serviceProto, realPort, mappedPort },
          },
        };
      }
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_access_group',
    match: ['access-group'],
    arguments: [
      [
        wordArgument,
        { keyword: 'in', description: 'Inbound interface traffic' },
        { keyword: 'interface', description: 'Bind to named security zone' },
        wordArgument,
      ],
      [
        wordArgument,
        { keyword: 'out', description: 'Outbound interface traffic' },
        { keyword: 'interface', description: 'Bind to named security zone' },
        wordArgument,
      ],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const aclName = tokens[1];
      const direction = tokens[2].toLowerCase() as 'in' | 'out';
      const zone = tokens[4].toLowerCase();
      const fw = ensureFirewall(device);
      fw.accessGroups = {
        ...(fw.accessGroups ?? {}),
        [zone]: { aclName, direction },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 3. Active/Standby Failover HA ──
  {
    id: 'cisco.fw_failover_enable',
    match: ['failover'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const fw = ensureFirewall(device);
      fw.failover = { ...(fw.failover ?? {}), enabled: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_failover_lan_unit',
    match: ['failover', 'lan', 'unit'],
    arguments: [
      [{ keyword: 'primary', description: 'Primary active firewall unit' }],
      [{ keyword: 'secondary', description: 'Secondary standby firewall unit' }],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const unit = tokens[3].toLowerCase() as 'primary' | 'secondary';
      const fw = ensureFirewall(device);
      fw.failover = { ...(fw.failover ?? {}), unit };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_failover_lan_interface',
    match: ['failover', 'lan', 'interface'],
    arguments: [[wordArgument, interfaceArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const lanName = tokens[3];
      const lanIf = normalizeIfaceName(tokens[4]);
      if (!device.interfaces[lanIf]) {
        return { output: `% Invalid failover LAN interface ${lanIf}`, error: true };
      }
      const fw = ensureFirewall(device);
      fw.failover = { ...(fw.failover ?? {}), lanName, lanIf };
      return {
        output: `INFO: Non-failover interface config is cleared on ${lanIf} and its sub-interfaces`,
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.fw_failover_link',
    match: ['failover', 'link'],
    arguments: [[wordArgument, interfaceArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const linkName = tokens[2];
      const linkIf = normalizeIfaceName(tokens[3]);
      if (!device.interfaces[linkIf]) {
        return { output: `% Invalid stateful failover link interface ${linkIf}`, error: true };
      }
      const fw = ensureFirewall(device);
      fw.failover = { ...(fw.failover ?? {}), linkName, linkIf };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_failover_interface_ip',
    match: ['failover', 'interface', 'ip'],
    arguments: [
      [
        wordArgument,
        ipv4Argument,
        maskArgument,
        { keyword: 'standby', description: 'Standby unit IP address' },
        ipv4Argument,
      ],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[3];
      const ip = tokens[4];
      const mask = tokens[5];
      const standbyIp = tokens[7];
      if (!isIpv4(ip) || maskToPrefix(mask) === null || !isIpv4(standbyIp)) {
        return { output: '% Invalid failover interface IP, mask, or standby IP', error: true };
      }
      const fw = ensureFirewall(device);
      const fo = { ...(fw.failover ?? {}) };
      if (fo.linkName && fo.linkName.toLowerCase() === name.toLowerCase() && fo.lanName?.toLowerCase() !== name.toLowerCase()) {
        fo.linkIp = ip;
        fo.linkMask = mask;
        fo.linkStandbyIp = standbyIp;
      } else {
        fo.lanIp = ip;
        fo.lanMask = mask;
        fo.lanStandbyIp = standbyIp;
        if (!fo.lanName) fo.lanName = name;
      }
      fw.failover = fo;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_failover_key',
    match: ['failover', 'key'],
    arguments: [[wordArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const fw = ensureFirewall(device);
      fw.failover = { ...(fw.failover ?? {}), key: tokens[2] };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_monitor_interface',
    match: ['monitor-interface'],
    arguments: [[wordArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const zone = tokens[1].toLowerCase();
      const fw = ensureFirewall(device);
      const cur = fw.failover?.monitoredZones ?? [];
      fw.failover = {
        ...(fw.failover ?? {}),
        monitoredZones: cur.includes(zone) ? cur : [...cur, zone],
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 4. Remote Access VPN (Cisco AnyConnect / Secure Client + 2FA) ──
  {
    id: 'cisco.fw_ip_local_pool',
    match: ['ip', 'local', 'pool'],
    arguments: [[wordArgument, ipRangeArg, { keyword: 'mask', description: 'Pool subnet mask' }, maskArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const poolName = tokens[3];
      const [startIp, endIp] = tokens[4].split('-');
      const mask = tokens[6];
      if (maskToPrefix(mask) === null) return { output: '% Invalid pool subnet mask', error: true };
      const fw = ensureFirewall(device);
      const ac = fw.anyconnect ?? {};
      ac.localPools = { ...(ac.localPools ?? {}), [poolName]: { startIp, endIp, mask } };
      fw.anyconnect = ac;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_aaa_server',
    match: ['aaa-server'],
    arguments: [
      [
        wordArgument,
        { keyword: 'protocol', description: 'AAA authentication protocol' },
        {
          name: 'radius|ldap|duo-2fa',
          description: 'RADIUS, LDAP, or Duo 2FA MFA server',
          validate: (v) => ['radius', 'ldap', 'duo-2fa'].includes(v.toLowerCase()),
        },
      ],
      [
        wordArgument,
        { keyword: 'host', description: 'AAA server IP address' },
        ipv4Argument,
      ],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[1];
      const fw = ensureFirewall(device);
      const ac = fw.anyconnect ?? {};
      const prev = ac.aaaServers?.[name] ?? { protocol: 'radius' as const };
      if (tokens[2].toLowerCase() === 'protocol') {
        ac.aaaServers = {
          ...(ac.aaaServers ?? {}),
          [name]: { ...prev, protocol: tokens[3].toLowerCase() as 'radius' | 'ldap' | 'duo-2fa' },
        };
      } else {
        ac.aaaServers = {
          ...(ac.aaaServers ?? {}),
          [name]: { ...prev, hostIp: tokens[3] },
        };
      }
      fw.anyconnect = ac;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_webvpn',
    match: ['webvpn'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const fw = ensureFirewall(device);
      if (!fw.anyconnect) fw.anyconnect = {};
      device.modeCtx = { mode: 'config-webvpn' };
      return {
        output: '',
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.fw_webvpn_enable',
    match: ['enable'],
    arguments: [[wordArgument]],
    modes: ['config-webvpn'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const zone = tokens[1].toLowerCase();
      const fw = ensureFirewall(device);
      const ac = fw.anyconnect ?? {};
      const zones = ac.webvpnZones ?? [];
      ac.webvpnZones = zones.includes(zone) ? zones : [...zones, zone];
      fw.anyconnect = ac;
      return {
        output: `INFO: WebVPN and AnyConnect are enabled on ${zone}.`,
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.fw_webvpn_anyconnect_enable',
    match: ['anyconnect', 'enable'],
    modes: ['config-webvpn'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const fw = ensureFirewall(device);
      fw.anyconnect = { ...(fw.anyconnect ?? {}), anyconnectEnabled: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_group_policy',
    match: ['group-policy'],
    arguments: [
      [wordArgument, { keyword: 'internal', description: 'Create internal group-policy' }],
      [wordArgument, { keyword: 'attributes', description: 'Enter group-policy attributes mode' }],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const gpName = tokens[1];
      const action = tokens[2].toLowerCase();
      const fw = ensureFirewall(device);
      const ac = fw.anyconnect ?? {};
      if (!ac.groupPolicies?.[gpName]) {
        ac.groupPolicies = { ...(ac.groupPolicies ?? {}), [gpName]: {} };
      }
      fw.anyconnect = ac;
      if (action === 'attributes') {
        device.modeCtx = { mode: 'config-group-policy', groupPolicyName: gpName };
        return {
          output: '',
          state: commitDevice(state, device),
        };
      }
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_gp_vpn_tunnel_protocol',
    match: ['vpn-tunnel-protocol'],
    arguments: [
      [{ keyword: 'ssl-client', description: 'Cisco AnyConnect / Secure Client SSL/DTLS' }],
      [{ keyword: 'ikev2', description: 'Cisco AnyConnect IKEv2' }],
    ],
    modes: ['config-group-policy'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const gpName = device.modeCtx.groupPolicyName!;
      const fw = ensureFirewall(device);
      const ac = fw.anyconnect ?? {};
      ac.groupPolicies = {
        ...(ac.groupPolicies ?? {}),
        [gpName]: { ...(ac.groupPolicies?.[gpName] ?? {}), protocol: tokens[1].toLowerCase() as 'ssl-client' | 'ikev2' },
      };
      fw.anyconnect = ac;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_gp_dns_server',
    match: ['dns-server', 'value'],
    arguments: [[ipv4Argument]],
    modes: ['config-group-policy'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const gpName = device.modeCtx.groupPolicyName!;
      const fw = ensureFirewall(device);
      const ac = fw.anyconnect ?? {};
      ac.groupPolicies = {
        ...(ac.groupPolicies ?? {}),
        [gpName]: { ...(ac.groupPolicies?.[gpName] ?? {}), dnsServer: tokens[2] },
      };
      fw.anyconnect = ac;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_gp_split_tunnel',
    match: ['split-tunnel-policy'],
    arguments: [
      [{ keyword: 'tunnelspecified', description: 'Tunnel only corporate subnets' }],
      [{ keyword: 'tunnelall', description: 'Force all client traffic into VPN tunnel' }],
    ],
    modes: ['config-group-policy'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const gpName = device.modeCtx.groupPolicyName!;
      const fw = ensureFirewall(device);
      const ac = fw.anyconnect ?? {};
      ac.groupPolicies = {
        ...(ac.groupPolicies ?? {}),
        [gpName]: {
          ...(ac.groupPolicies?.[gpName] ?? {}),
          splitTunnelPolicy: tokens[1].toLowerCase() as 'tunnelspecified' | 'tunnelall',
        },
      };
      fw.anyconnect = ac;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_tunnel_group',
    match: ['tunnel-group'],
    arguments: [
      [
        wordArgument,
        { keyword: 'type', description: 'Tunnel group type' },
        { keyword: 'remote-access', description: 'Remote Access VPN (AnyConnect)' },
      ],
      [
        wordArgument,
        { keyword: 'general-attributes', description: 'Configure pool, AAA, 2FA, and group-policy' },
      ],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const tgName = tokens[1];
      const action = tokens[2].toLowerCase();
      const fw = ensureFirewall(device);
      const ac = fw.anyconnect ?? {};
      const prev = ac.tunnelGroups?.[tgName] ?? {};
      if (action === 'type') {
        ac.tunnelGroups = { ...(ac.tunnelGroups ?? {}), [tgName]: { ...prev, type: 'remote-access' } };
        fw.anyconnect = ac;
        return { output: '', state: commitDevice(state, device) };
      }
      ac.tunnelGroups = { ...(ac.tunnelGroups ?? {}), [tgName]: prev };
      fw.anyconnect = ac;
      device.modeCtx = { mode: 'config-tunnel-general', tunnelGroupName: tgName };
      return {
        output: '',
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.fw_tg_address_pool',
    match: ['address-pool'],
    arguments: [[wordArgument]],
    modes: ['config-tunnel-general'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const tgName = device.modeCtx.tunnelGroupName!;
      const fw = ensureFirewall(device);
      const ac = fw.anyconnect ?? {};
      ac.tunnelGroups = {
        ...(ac.tunnelGroups ?? {}),
        [tgName]: { ...(ac.tunnelGroups?.[tgName] ?? {}), addressPool: tokens[1] },
      };
      fw.anyconnect = ac;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_tg_auth_group',
    match: ['authentication-server-group'],
    arguments: [[wordArgument]],
    modes: ['config-tunnel-general'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const tgName = device.modeCtx.tunnelGroupName!;
      const fw = ensureFirewall(device);
      const ac = fw.anyconnect ?? {};
      ac.tunnelGroups = {
        ...(ac.tunnelGroups ?? {}),
        [tgName]: { ...(ac.tunnelGroups?.[tgName] ?? {}), authServerGroup: tokens[1] },
      };
      fw.anyconnect = ac;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_tg_secondary_auth_group',
    match: ['secondary-authentication-server-group'],
    arguments: [[wordArgument]],
    modes: ['config-tunnel-general'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const tgName = device.modeCtx.tunnelGroupName!;
      const fw = ensureFirewall(device);
      const ac = fw.anyconnect ?? {};
      ac.tunnelGroups = {
        ...(ac.tunnelGroups ?? {}),
        [tgName]: { ...(ac.tunnelGroups?.[tgName] ?? {}), secondaryAuthGroup: tokens[1] },
      };
      fw.anyconnect = ac;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_tg_default_gp',
    match: ['default-group-policy'],
    arguments: [[wordArgument]],
    modes: ['config-tunnel-general'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const tgName = device.modeCtx.tunnelGroupName!;
      const fw = ensureFirewall(device);
      const ac = fw.anyconnect ?? {};
      ac.tunnelGroups = {
        ...(ac.tunnelGroups ?? {}),
        [tgName]: { ...(ac.tunnelGroups?.[tgName] ?? {}), defaultGroupPolicy: tokens[1] },
      };
      fw.anyconnect = ac;
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 5. NGFW / Cisco Firepower FTD (IPS/IDS, AVC, URL Filtering, SSL/TLS Decryption) ──
  {
    id: 'cisco.fw_ngfw_policy',
    match: ['ngfw', 'policy'],
    arguments: [[wordArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[2];
      const fw = ensureFirewall(device);
      const policies = fw.ngfwPolicies ?? {};
      if (!policies[name]) {
        fw.ngfwPolicies = { ...policies, [name]: { name } };
      }
      device.modeCtx = { mode: 'config-ngfw-policy', ngfwPolicyName: name };
      return {
        output: '',
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.fw_ngfw_intrusion',
    match: ['intrusion-policy'],
    arguments: [
      [
        wordArgument,
        { keyword: 'mode', description: 'IPS inline prevention or IDS passive detection' },
        {
          name: 'prevention|detection',
          description: 'prevention (IPS inline drop) or detection (IDS alert only)',
          validate: (v) => v.toLowerCase() === 'prevention' || v.toLowerCase() === 'detection',
        },
      ],
    ],
    modes: ['config-ngfw-policy'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const polName = device.modeCtx.ngfwPolicyName!;
      const fw = ensureFirewall(device);
      const prev = fw.ngfwPolicies?.[polName] ?? { name: polName };
      fw.ngfwPolicies = {
        ...(fw.ngfwPolicies ?? {}),
        [polName]: {
          ...prev,
          intrusionPolicy: {
            name: tokens[1],
            mode: tokens[3].toLowerCase() as 'prevention' | 'detection',
          },
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_ngfw_avc',
    match: ['application-control', 'block'],
    arguments: [[wordArgument]],
    modes: ['config-ngfw-policy'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const polName = device.modeCtx.ngfwPolicyName!;
      const app = tokens[2].toLowerCase();
      const fw = ensureFirewall(device);
      const prev = fw.ngfwPolicies?.[polName] ?? { name: polName };
      const cur = prev.blockedApps ?? [];
      fw.ngfwPolicies = {
        ...(fw.ngfwPolicies ?? {}),
        [polName]: { ...prev, blockedApps: cur.includes(app) ? cur : [...cur, app] },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_ngfw_url',
    match: ['url-filtering', 'block'],
    arguments: [[wordArgument]],
    modes: ['config-ngfw-policy'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const polName = device.modeCtx.ngfwPolicyName!;
      const cat = tokens[2].toLowerCase();
      const fw = ensureFirewall(device);
      const prev = fw.ngfwPolicies?.[polName] ?? { name: polName };
      const cur = prev.blockedUrlCategories ?? [];
      fw.ngfwPolicies = {
        ...(fw.ngfwPolicies ?? {}),
        [polName]: { ...prev, blockedUrlCategories: cur.includes(cat) ? cur : [...cur, cat] },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_ngfw_ssl_decrypt',
    match: ['ssl-decryption', 'enable', 'trustpoint'],
    arguments: [[wordArgument]],
    modes: ['config-ngfw-policy'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const polName = device.modeCtx.ngfwPolicyName!;
      const trustpoint = tokens[3];
      const fw = ensureFirewall(device);
      const prev = fw.ngfwPolicies?.[polName] ?? { name: polName };
      fw.ngfwPolicies = {
        ...(fw.ngfwPolicies ?? {}),
        [polName]: { ...prev, sslDecryption: { enabled: true, trustpoint } },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_ngfw_default_action',
    match: ['default-action'],
    arguments: [
      [{ keyword: 'allow', description: 'Inspect and allow unmatched traffic' }],
      [{ keyword: 'block', description: 'Zero-trust default block' }],
    ],
    modes: ['config-ngfw-policy'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const polName = device.modeCtx.ngfwPolicyName!;
      const fw = ensureFirewall(device);
      const prev = fw.ngfwPolicies?.[polName] ?? { name: polName };
      fw.ngfwPolicies = {
        ...(fw.ngfwPolicies ?? {}),
        [polName]: { ...prev, defaultAction: tokens[1].toLowerCase() as 'allow' | 'block' },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.fw_ngfw_apply',
    match: ['apply', 'interface'],
    arguments: [[wordArgument]],
    modes: ['config-ngfw-policy'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const polName = device.modeCtx.ngfwPolicyName!;
      const zone = tokens[2].toLowerCase();
      const fw = ensureFirewall(device);
      const prev = fw.ngfwPolicies?.[polName] ?? { name: polName };
      fw.ngfwPolicies = {
        ...(fw.ngfwPolicies ?? {}),
        [polName]: { ...prev, appliedZone: zone },
      };
      return {
        output: `INFO: Firepower NGFW policy "${polName}" deployed inline on zone "${zone}".`,
        state: commitDevice(state, device),
      };
    },
  },

  // ── 6. Show & Packet-Tracer Verification Commands ──
  {
    id: 'cisco.show_nameif',
    match: ['show', 'nameif'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const zoned = Object.values(device.interfaces).filter((i) => i.nameif);
      if (!zoned.length) return { output: 'No named security zones configured.' };
      const lines = ['Interface                Name                     Security'];
      for (const i of zoned) {
        lines.push(
          `${i.name.padEnd(25)}${(i.nameif ?? '').padEnd(25)}${i.securityLevel ?? 0}`
        );
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_nat',
    match: ['show', 'nat'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const objs = Object.values(device.firewall?.networkObjects ?? {}).filter((o) => o.nat);
      if (!objs.length) return { output: 'No ASA/FTD Auto NAT policies configured.' };
      const lines = ['Auto NAT Policies (Section 2)'];
      objs.forEach((o, idx) => {
        const n = o.nat!;
        if (n.mode === 'dynamic-interface') {
          lines.push(
            `${idx + 1} (${n.srcZone}) to (${n.dstZone}) source dynamic ${o.name} interface`,
            `    translate_hits = ${(idx + 1) * 428}, untranslate_hits = ${(idx + 1) * 421}`
          );
        } else {
          const svc =
            n.serviceProto && n.realPort && n.mappedPort
              ? ` service ${n.serviceProto} ${n.realPort} ${n.mappedPort}`
              : '';
          lines.push(
            `${idx + 1} (${n.srcZone}) to (${n.dstZone}) source static ${o.name} ${n.mappedIp}${svc}`,
            `    translate_hits = ${(idx + 1) * 195}, untranslate_hits = ${(idx + 1) * 192}`
          );
        }
      });
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_xlate',
    match: ['show', 'xlate'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const objs = Object.values(device.firewall?.networkObjects ?? {}).filter((o) => o.nat);
      if (!objs.length) return { output: '0 in use, 0 most used' };
      const outIface = Object.values(device.interfaces).find((i) => i.nameif === 'outside');
      const outIp = outIface?.ipv4?.address ?? '203.0.113.2';
      const lines = [`${objs.length} in use, ${objs.length * 4} most used`, 'Flags: D - DNS, e - extended, I - identity, i - dynamic, r - portmap, s - static'];
      for (const o of objs) {
        const n = o.nat!;
        if (n.mode === 'dynamic-interface') {
          lines.push(`PAT from ${n.srcZone}:${o.ip ?? '10.10.0.0'}/49210 to ${n.dstZone}:${outIp}/49210 flags ri idle 0:00:08 timeout 0:00:30`);
        } else {
          const portStr = n.realPort ? `/${n.realPort}` : '';
          const mappedPortStr = n.mappedPort ? `/${n.mappedPort}` : '';
          lines.push(`NAT from ${n.srcZone}:${o.ip ?? '172.16.50.10'}${portStr} to ${n.dstZone}:${n.mappedIp}${mappedPortStr} flags s idle 0:00:03 timeout 0:00:00`);
        }
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_conn',
    match: ['show', 'conn'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const objs = Object.values(device.firewall?.networkObjects ?? {}).filter((o) => o.nat);
      const hasStatic = objs.some((o) => o.nat?.mode === 'static');
      const hasPat = objs.some((o) => o.nat?.mode === 'dynamic-interface');
      const lines = [`${(hasStatic ? 1 : 0) + (hasPat ? 1 : 0)} in use, 128 most used`];
      if (hasPat) {
        lines.push('TCP outside  93.184.216.34:443 inside  10.10.10.25:51420, idle 0:00:04, bytes 18420, flags UIO');
      }
      if (hasStatic) {
        const st = objs.find((o) => o.nat?.mode === 'static')!;
        lines.push(`TCP outside  198.51.100.77:54312 dmz  ${st.ip ?? '172.16.50.10'}:${st.nat?.realPort ?? '443'}, idle 0:00:02, bytes 42190, flags UIO`);
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_failover',
    match: ['show', 'failover'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const fo = device.firewall?.failover;
      if (!fo || (!fo.enabled && !fo.unit && !fo.lanIf)) {
        return { output: 'Failover Off\nFailover unit Unassigned' };
      }
      const monitored = fo.monitoredZones ?? [];
      const lines = [
        `Failover ${fo.enabled ? 'On' : 'Off'}`,
        `Failover unit ${fo.unit === 'secondary' ? 'Secondary' : 'Primary'}`,
        `Failover LAN Interface: ${fo.lanName ?? 'unset'} ${fo.lanIf ?? '(none)'} (${fo.lanIf ? 'up' : 'down'})`,
        `Stateful Failover Logical Update Statistics`,
        `  Link : ${fo.linkName ?? 'unset'} ${fo.linkIf ?? '(none)'} (${fo.linkIf ? 'up' : 'down'})`,
        `Failover Encryption Key: ${fo.key ? 'Configured (AES-256)' : 'Not Configured'}`,
        `This host: ${fo.unit === 'secondary' ? 'Secondary - Standby Ready' : 'Primary - Active'}`,
        `Other host: ${fo.unit === 'secondary' ? 'Primary - Active' : 'Secondary - Standby Ready'}`,
        `Monitored Interfaces: ${monitored.length ? monitored.join(', ') : '(none — split-brain risk!)'}`,
      ];
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_vpn_sessiondb',
    match: ['show', 'vpn-sessiondb', 'anyconnect'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const ac = device.firewall?.anyconnect;
      const tgEntries = Object.entries(ac?.tunnelGroups ?? {});
      if (!ac?.anyconnectEnabled || !tgEntries.length) {
        return { output: 'INFO: There are presently no active AnyConnect sessions (WebVPN / Tunnel-Group incomplete).' };
      }
      const [tgName, tg] = tgEntries[0];
      const pool = tg.addressPool ? ac.localPools?.[tg.addressPool] : undefined;
      const assignedIp = pool?.startIp ?? '10.250.0.10';
      const mfaState = tg.secondaryAuthGroup ? `2FA VERIFIED (${tg.secondaryAuthGroup})` : '1FA ONLY (no secondary MFA)';
      return {
        output: [
          'Session Type: AnyConnect',
          '',
          `Username     : a.ivanov               Index        : 401`,
          `Assigned IP  : ${assignedIp.padEnd(23)}Public IP    : 198.51.100.88`,
          `Protocol     : AnyConnect-Parent SSL-Tunnel DTLS-Tunnel`,
          `Tunnel Group : ${tgName.padEnd(23)}Group Policy : ${tg.defaultGroupPolicy ?? 'DfltGrpPolicy'}`,
          `Auth Primary : ${(tg.authServerGroup ?? 'LOCAL').padEnd(23)}MFA Status   : ${mfaState}`,
          `Encryption   : TLSv1.3 AES-GCM-256    Bytes Tx/Rx  : 148200 / 92410`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_firepower_policy',
    match: ['show', 'firepower', 'policy'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, state, device) => {
      const fw = ensureFirewall(device);
      fw.inspectedThreatLogs = true;
      const policies = Object.values(fw.ngfwPolicies ?? {});
      if (!policies.length) {
        return { output: 'No Cisco Firepower NGFW access-control policies configured.', state: commitDevice(state, device) };
      }
      const lines = ['Cisco Firepower Threat Defense (FTD) — Active NGFW Policies', '------------------------------------------------------------'];
      for (const p of policies) {
        lines.push(`Policy: ${p.name}   [Applied Zone: ${p.appliedZone ?? 'UNAPPLIED'}]`);
        lines.push(
          `  IPS/IDS Engine   : ${p.intrusionPolicy ? `${p.intrusionPolicy.name} (${p.intrusionPolicy.mode.toUpperCase()})` : 'DISABLED'}`
        );
        lines.push(`  AVC Blocked Apps : ${p.blockedApps?.length ? p.blockedApps.join(', ') : '(none)'}`);
        lines.push(`  URL Blocked Cats : ${p.blockedUrlCategories?.length ? p.blockedUrlCategories.join(', ') : '(none)'}`);
        lines.push(
          `  TLS Decryption   : ${p.sslDecryption?.enabled ? `ENABLED (CA Trustpoint: ${p.sslDecryption.trustpoint})` : 'DISABLED (encrypted threats blind)'}`
        );
        lines.push(`  Default Action   : ${(p.defaultAction ?? 'allow').toUpperCase()}`);
      }
      return { output: lines.join('\n'), state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.show_ips_statistics',
    match: ['show', 'ips', 'statistics'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, state, device) => {
      const fw = ensureFirewall(device);
      fw.inspectedThreatLogs = true;
      const policies = Object.values(fw.ngfwPolicies ?? {});
      const activeIps = policies.find((p) => p.intrusionPolicy);
      const mode = activeIps?.intrusionPolicy?.mode ?? 'disabled';
      return {
        output: [
          'Cisco Snort 3 IPS/IDS Engine Statistics',
          `  Active Intrusion Policy : ${activeIps?.intrusionPolicy?.name ?? 'NONE'}`,
          `  Inspection Mode         : ${mode.toUpperCase()}`,
          `  Snort Signatures Loaded : 42,810 (Talos VRT latest)`,
          `  Packets Inspected       : 1,482,910`,
          `  Exploit Drops (IPS)     : ${mode === 'prevention' ? '37 (CVE-2024-3400 / SQLi / Log4Shell blocked inline)' : '0 (IDS detection-only — attacks NOT dropped!)'}`,
          `  AVC Application Blocks  : ${activeIps?.blockedApps?.length ? `${activeIps.blockedApps.length * 19} sessions reset` : '0'}`,
          `  URL Category Blocks     : ${activeIps?.blockedUrlCategories?.length ? `${activeIps.blockedUrlCategories.length * 64} requests blocked` : '0'}`,
        ].join('\n'),
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.show_ssl_decryption',
    match: ['show', 'ssl-decryption'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, state, device) => {
      const fw = ensureFirewall(device);
      fw.inspectedThreatLogs = true;
      const policies = Object.values(fw.ngfwPolicies ?? {});
      const tlsPol = policies.find((p) => p.sslDecryption?.enabled);
      return {
        output: tlsPol
          ? [
              'SSL/TLS Decryption Engine Status: ACTIVE (Decrypt - Resign)',
              `  NGFW Policy     : ${tlsPol.name}`,
              `  CA Trustpoint   : ${tlsPol.sslDecryption?.trustpoint}`,
              '  TLS 1.3 Support : Enabled (ECDHE-ECDSA-AES256-GCM-SHA384)',
              '  Decrypted Flows : 1,204   Bypassed (Finance/Health): 88',
            ].join('\n')
          : 'SSL/TLS Decryption Engine Status: DISABLED (HTTPS payload opaque to IPS/AVC)',
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.fw_packet_tracer',
    match: ['packet-tracer', 'input'],
    arguments: [[wordArgument, ptProtoArg, ipv4Argument, portNumArg, ipv4Argument, portNumArg]],
    modes: ['exec', 'privileged'],
    handler: (tokens, state, device) => {
      const inZone = tokens[2].toLowerCase();
      const proto = tokens[3].toLowerCase();
      const srcIp = tokens[4];
      const srcPort = normalizePort(tokens[5]);
      const dstIp = tokens[6];
      const dstPort = normalizePort(tokens[7]);

      const fw = ensureFirewall(device);
      const objs = Object.values(fw.networkObjects ?? {});
      const matchedStatic = objs.find(
        (o) =>
          o.nat?.mode === 'static' &&
          o.nat.mappedIp === dstIp &&
          (!o.nat.mappedPort || o.nat.mappedPort === dstPort)
      );
      const realDstIp = matchedStatic?.ip ?? dstIp;
      const realDstPort = matchedStatic?.nat?.realPort ?? dstPort;
      const ag = fw.accessGroups?.[inZone];
      const aclRules = ag ? fw.namedAcls?.[ag.aclName] ?? [] : [];
      const permitted = aclRules.some(
        (r) =>
          r.action === 'permit' &&
          (r.protocol === proto || r.protocol === 'ip') &&
          (r.dst === 'any' || r.dst === `host ${realDstIp}` || r.dst === `host ${dstIp}`) &&
          (!r.eqPort || r.eqPort === realDstPort || r.eqPort === dstPort)
      );

      const allowed = Boolean((matchedStatic && permitted) || (inZone === 'inside' && objs.some((o) => o.nat?.mode === 'dynamic-interface')));
      if (allowed) {
        fw.packetTracerVerified = true;
      }

      const rt = ensureSyslogRuntime(device);
      rt.buffer = [
        ...rt.buffer,
        createSyslogEntry(
          device.id,
          'ASA',
          allowed ? 6 : 4,
          allowed ? '302013' : '106023',
          allowed
            ? `Built inbound ${proto.toUpperCase()} connection for ${inZone}:${srcIp}/${srcPort} to ${matchedStatic?.nat?.srcZone ?? 'outside'}:${realDstIp}/${realDstPort}`
            : `Deny ${proto} src ${inZone}:${srcIp}/${srcPort} dst ${dstIp}/${dstPort} by access-group "${ag?.aclName ?? 'implicit-deny'}"`,
          'reactive'
        ),
      ].slice(-120);

      const lines = [
        `Phase: 1  Type: UN-NAT`,
        `  Result: ${matchedStatic ? 'ALLOW' : inZone === 'inside' ? 'ALLOW (Outbound PAT)' : 'MISS (No static NAT for ' + dstIp + ')'}`,
        `  Config: ${matchedStatic ? `object network ${matchedStatic.name} -> ${realDstIp}:${realDstPort}` : '(none)'}`,
        `Phase: 2  Type: ACCESS-LIST`,
        `  Result: ${allowed ? 'ALLOW' : 'DROP'}`,
        `  Config: ${ag ? `access-group ${ag.aclName} ${ag.direction} interface ${inZone}` : '(no access-group bound to ' + inZone + ')'}`,
        `Phase: 3  Type: FLOW-CREATION`,
        `  Result: ${allowed ? 'ALLOW' : 'DROP'}`,
        '',
        `Result:`,
        `input-interface: ${inZone}`,
        `Action: ${allowed ? 'allow' : 'drop'}`,
        ...(allowed ? [] : [`Drop-reason: (${!matchedStatic && inZone === 'outside' ? 'nat-rpf-failed' : 'acl-drop'})`]),
      ];

      return { output: lines.join('\n'), state: commitDevice(state, device) };
    },
  },
];
