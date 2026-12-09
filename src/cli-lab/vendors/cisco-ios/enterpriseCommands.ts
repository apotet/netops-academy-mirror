import { pilotMemberFlag } from '../../engine/Lacp';
import {
  interfaceArgument,
  ipv4Argument,
  isIpv4,
  isLayer2Interface,
  l2InterfaceAvailable,
  maskArgument,
  maskToPrefix,
  normalizeIfaceName,
  routedInterfaceAvailable,
  vlanArgument,
  wordArgument,
} from './arguments';
import {
  AclRuleEntry,
  CommandArgument,
  CommandSpec,
  DeviceState,
  NetworkState,
} from '../../engine/types';
import { ciscoIosProfile } from './profile';

function commitDevice(state: NetworkState, device: DeviceState): NetworkState {
  return {
    ...state,
    devices: {
      ...state.devices,
      [device.id]: { ...device },
    },
  };
}

const freeTextArg: CommandArgument = {
  name: 'LINE',
  description: 'Text line',
  rest: true,
  validate: (value) => value.length > 0,
};

const aclNumArg: CommandArgument = {
  name: '<1-199>',
  description: 'Standard (1-99) or Extended (100-199) ACL number',
  validate: (v) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 199,
};

const extAclNumArg: CommandArgument = {
  name: '<100-199>',
  description: 'Extended IP access-list number (100-199)',
  validate: (v) => /^\d+$/.test(v) && Number(v) >= 100 && Number(v) <= 199,
};

const stdAclNumArg: CommandArgument = {
  name: '<1-99>',
  description: 'Standard IP access-list number (1-99)',
  validate: (v) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 99,
};

const aclActionArg: CommandArgument = {
  name: 'permit|deny',
  description: 'Permit or deny matching packets',
  validate: (v) => v.toLowerCase() === 'permit' || v.toLowerCase() === 'deny',
};

const aclProtoArg: CommandArgument = {
  name: 'ip|tcp|udp|icmp',
  description: 'Protocol to match',
  validate: (v) => ['ip', 'tcp', 'udp', 'icmp'].includes(v.toLowerCase()),
};

const aclAddrArg: CommandArgument = {
  name: 'any|A.B.C.D',
  description: 'Source/destination address or any',
  validate: (v) => v.toLowerCase() === 'any' || isIpv4(v),
};

const portArg: CommandArgument = {
  name: 'PORT',
  description: 'TCP/UDP port number or service (22, 23, 80, 443, ssh, telnet, www)',
  validate: (v) => /^(\d{1,5}|ssh|telnet|www|http|https|dns|domain)$/i.test(v),
};

const intRangeArg = (min: number, max: number, description: string): CommandArgument => ({
  name: `<${min}-${max}>`,
  description,
  validate: (v) => /^\d+$/.test(v) && Number(v) >= min && Number(v) <= max,
});

function normalizePort(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower === 'telnet') return '23';
  if (lower === 'ssh') return '22';
  if (lower === 'www' || lower === 'http') return '80';
  if (lower === 'https') return '443';
  if (lower === 'dns' || lower === 'domain') return '53';
  return lower;
}

function ipToInt(ip: string): number {
  return ip.split('.').reduce((acc, octet) => ((acc << 8) | Number(octet)) >>> 0, 0);
}

function ipMatchesWildcard(ip: string, network: string, wildcard: string): boolean {
  if (!isIpv4(ip) || !isIpv4(network) || !isIpv4(wildcard)) return false;
  const mask = (~ipToInt(wildcard)) >>> 0;
  return (ipToInt(ip) & mask) === (ipToInt(network) & mask);
}

function ospfAreaForInterface(device: DeviceState, ifName: string): number | null {
  const ospf = device.ospf;
  const iface = device.interfaces[ifName];
  if (!ospf || !iface?.adminUp || !iface.ipv4) return null;
  if (ospf.passiveInterfaces.some((p) => p.toLowerCase() === ifName.toLowerCase())) return null;
  for (const net of ospf.networks) {
    if (ipMatchesWildcard(iface.ipv4.address, net.network, net.wildcard)) {
      return net.area;
    }
  }
  return null;
}

export const ciscoEnterpriseCommands: CommandSpec[] = [
  // ── 1. IOS Foundations, Documentation, Hardening & SSH ──
  {
    id: 'cisco.description',
    match: ['description'],
    arguments: [[freeTextArg]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const text = tokens.slice(1).join(' ');
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], description: text },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.no_description',
    match: ['no', 'description'],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const next = { ...device.interfaces[ifName] };
      delete next.description;
      device.interfaces = { ...device.interfaces, [ifName]: next };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.banner_motd',
    match: ['banner', 'motd'],
    arguments: [[freeTextArg]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const raw = tokens.slice(2).join(' ').replace(/^#|#$|^"|"$/g, '').trim();
      device.bannerMotd = raw || 'Authorized Access Only';
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.enable_secret',
    match: ['enable', 'secret'],
    arguments: [[wordArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      device.enableSecret = tokens[2];
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.service_password_encryption',
    match: ['service', 'password-encryption'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      device.servicePasswordEncryption = true;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ip_default_gateway',
    match: ['ip', 'default-gateway'],
    arguments: [[ipv4Argument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      device.defaultGateway = tokens[2];
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ip_routing',
    match: ['ip', 'routing'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      device.ipRouting = true;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ip_domain_name',
    match: ['ip', 'domain-name'],
    arguments: [[wordArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      device.domainName = tokens[2];
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ip_ssh_version',
    match: ['ip', 'ssh', 'version'],
    arguments: [[intRangeArg(1, 2, 'SSH protocol version (use 2)')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      if (!device.domainName) {
        return { output: '% Please define a domain-name first (ip domain-name <domain>).', error: true };
      }
      device.sshVersion = Number(tokens[3]);
      return { output: `SSH version ${device.sshVersion} configured.`, state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.crypto_key_generate_rsa',
    match: ['crypto', 'key', 'generate', 'rsa'],
    arguments: [[], [{ keyword: 'modulus', description: 'Key modulus size' }, intRangeArg(1024, 4096, 'RSA bits')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      if (!device.domainName) {
        return { output: '% Please define a domain-name first.', error: true };
      }
      const bits = Number(tokens[5] ?? 2048);
      device.sshRsaKeyBits = bits;
      return {
        output: `The name for the keys will be: ${device.hostname}.${device.domainName}\n% Generating ${bits} bit RSA keys ... [OK]`,
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.username',
    match: ['username'],
    arguments: [
      [wordArgument, { keyword: 'privilege', description: 'Privilege level' }, intRangeArg(1, 15, 'Privilege level'), { keyword: 'secret', description: 'Encrypted secret' }, wordArgument],
      [wordArgument, { keyword: 'secret', description: 'Encrypted secret' }, wordArgument],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const username = tokens[1];
      const hasPriv = tokens[2] === 'privilege';
      const privilege = hasPriv ? Number(tokens[3]) : 15;
      const secret = hasPriv ? tokens[5] : tokens[3];
      device.users = {
        ...(device.users ?? {}),
        [username]: { username, privilege, secret },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.line_vty',
    match: ['line', 'vty'],
    arguments: [[intRangeArg(0, 15, 'First VTY line'), intRangeArg(0, 15, 'Last VTY line')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const lineName = `vty ${tokens[2]} ${tokens[3]}`;
      device.lines = { ...(device.lines ?? {}), [lineName]: device.lines?.[lineName] ?? {} };
      device.modeCtx = { mode: 'config-line', lineName };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.line_console',
    match: ['line', 'console'],
    arguments: [[intRangeArg(0, 0, 'Console line 0')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const lineName = 'console 0';
      device.lines = { ...(device.lines ?? {}), [lineName]: device.lines?.[lineName] ?? {} };
      device.modeCtx = { mode: 'config-line', lineName };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.login_local',
    match: ['login', 'local'],
    modes: ['config-line'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const lineName = device.modeCtx.lineName ?? 'vty 0 4';
      device.lines = {
        ...(device.lines ?? {}),
        [lineName]: { ...(device.lines?.[lineName] ?? {}), loginLocal: true },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.transport_input',
    match: ['transport', 'input'],
    arguments: [
      [{ keyword: 'ssh', description: 'Allow SSH only' }],
      [{ keyword: 'telnet', description: 'Allow Telnet' }],
      [{ keyword: 'all', description: 'Allow all protocols' }],
      [{ keyword: 'none', description: 'Disable all protocols' }],
    ],
    modes: ['config-line'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const lineName = device.modeCtx.lineName ?? 'vty 0 4';
      const proto = tokens[2];
      device.lines = {
        ...(device.lines ?? {}),
        [lineName]: {
          ...(device.lines?.[lineName] ?? {}),
          transportInput: proto === 'none' ? [] : proto === 'all' ? ['ssh', 'telnet'] : [proto],
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.exec_timeout',
    match: ['exec-timeout'],
    arguments: [
      [intRangeArg(0, 35791, 'Timeout minutes')],
      [intRangeArg(0, 35791, 'Timeout minutes'), intRangeArg(0, 59, 'Timeout seconds')],
    ],
    modes: ['config-line'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const lineName = device.modeCtx.lineName ?? 'vty 0 4';
      device.lines = {
        ...(device.lines ?? {}),
        [lineName]: {
          ...(device.lines?.[lineName] ?? {}),
          execTimeout: Number(tokens[1]),
          execTimeoutSeconds: Number(tokens[2] ?? 0) || undefined,
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 2. L2 Security, Native VLAN, PortFast/BPDU Guard, EtherChannel ──
  {
    id: 'cisco.switchport_trunk_native_vlan',
    available: l2InterfaceAvailable,
    match: ['switchport', 'trunk', 'native', 'vlan'],
    arguments: [[vlanArgument]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const vlanId = Number(tokens[4]);
      const prev = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: {
          ...prev,
          switchport: {
            ...(prev.switchport ?? { mode: 'trunk' }),
            nativeVlan: vlanId,
          },
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.switchport_port_security',
    available: l2InterfaceAvailable,
    match: ['switchport', 'port-security'],
    arguments: [
      [],
      [{ keyword: 'maximum', description: 'Max secure MAC addresses' }, intRangeArg(1, 128, 'Max MAC count')],
      [{ keyword: 'violation', description: 'Security violation mode' }, { keyword: 'protect' }],
      [{ keyword: 'violation', description: 'Security violation mode' }, { keyword: 'restrict' }],
      [{ keyword: 'violation', description: 'Security violation mode' }, { keyword: 'shutdown' }],
      [{ keyword: 'mac-address', description: 'Secure MAC configuration' }, { keyword: 'sticky', description: 'Learn MACs dynamically and stick to config' }],
    ],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const prev = device.interfaces[ifName];
      if (prev.switchport?.mode !== 'access') {
        return { output: '% Command rejected: interface must be in static access mode (switchport mode access).', error: true };
      }
      const ps = { ...(prev.portSecurity ?? { enabled: true }) };
      if (tokens.length === 2) {
        ps.enabled = true;
      } else if (tokens[2] === 'maximum') {
        ps.enabled = true;
        ps.maximum = Number(tokens[3]);
      } else if (tokens[2] === 'violation') {
        ps.enabled = true;
        ps.violation = tokens[3] as 'protect' | 'restrict' | 'shutdown';
      } else if (tokens[2] === 'mac-address' && tokens[3] === 'sticky') {
        ps.enabled = true;
        ps.sticky = true;
      }
      device.interfaces = { ...device.interfaces, [ifName]: { ...prev, portSecurity: ps } };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.stp_portfast',
    available: l2InterfaceAvailable,
    match: ['spanning-tree', 'portfast'],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const prev = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...prev, stp: { ...(prev.stp ?? {}), portfast: true } },
      };
      return {
        output: '%Warning: portfast should only be enabled on ports connected to a single host.',
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.stp_bpduguard',
    available: l2InterfaceAvailable,
    match: ['spanning-tree', 'bpduguard', 'enable'],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const prev = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...prev, stp: { ...(prev.stp ?? {}), bpduguard: true } },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.channel_group',
    available: l2InterfaceAvailable,
    match: ['channel-group'],
    arguments: [
      [intRangeArg(1, 48, 'Channel group number'), { keyword: 'mode' }, { keyword: 'active', description: 'LACP active' }],
      [intRangeArg(1, 48, 'Channel group number'), { keyword: 'mode' }, { keyword: 'passive', description: 'LACP passive' }],
      [intRangeArg(1, 48, 'Channel group number'), { keyword: 'mode' }, { keyword: 'on', description: 'Static EtherChannel' }],
    ],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const groupId = Number(tokens[1]);
      const mode = tokens[3] as 'active' | 'passive' | 'on';
      const poName = `Port-channel${groupId}`;
      const prev = device.interfaces[ifName];
      const nextInterfaces = {
        ...device.interfaces,
        [ifName]: { ...prev, channelGroup: { id: groupId, mode } },
      };
      if (!nextInterfaces[poName]) {
        nextInterfaces[poName] = {
          name: poName,
          adminUp: true,
          switchport: { mode: 'access', accessVlan: 1 },
        };
      }
      device.interfaces = nextInterfaces;
      return {
        output: `Creating/updating port-channel interface ${poName}`,
        state: commitDevice(state, device),
      };
    },
  },

  {
    id: 'cisco.no_channel_group',
    available: l2InterfaceAvailable,
    match: ['no', 'channel-group'],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      delete device.interfaces[device.modeCtx.ifName!].channelGroup;
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 3. L3 Router-on-a-Stick, No IP Route, OSPF, ACL, DHCP, HSRP ──
  {
    id: 'cisco.encapsulation_dot1q',
    match: ['encapsulation', 'dot1q'],
    arguments: [[vlanArgument]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      if (!ifName.includes('.')) {
        return { output: '% Command only valid on a router subinterface (e.g. GigabitEthernet0/0.10).', error: true };
      }
      const vlanId = Number(tokens[2]);
      const prev = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...prev, dot1qVlan: vlanId },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.no_ip_route',
    match: ['no', 'ip', 'route'],
    arguments: [[ipv4Argument, maskArgument], [ipv4Argument, maskArgument, ipv4Argument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const dest = tokens[3];
      const prefixLen = maskToPrefix(tokens[4]);
      if (prefixLen == null) return { output: '% Invalid netmask', error: true };
      const nh = tokens[5];
      device.routes = device.routes.filter(
        (r) => !(r.prefix === dest && r.prefixLen === prefixLen && (!nh || r.nextHop === nh))
      );
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.router_ospf',
    match: ['router', 'ospf'],
    arguments: [[intRangeArg(1, 65535, 'OSPF process ID')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const processId = Number(tokens[2]);
      if (!device.ospf || device.ospf.processId !== processId) {
        device.ospf = { processId, networks: [], passiveInterfaces: [] };
      }
      device.modeCtx = { mode: 'config-router', ospfProcessId: processId };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ospf_router_id',
    match: ['router-id'],
    arguments: [[ipv4Argument]],
    modes: ['config-router'],
    available: (d) => d.modeCtx.ospfProcessId !== undefined,
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      if (!device.ospf) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.ospf = { ...device.ospf, routerId: tokens[1] };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ospf_network',
    match: ['network'],
    arguments: [
      [ipv4Argument, ipv4Argument, { keyword: 'area', description: 'OSPF area ID' }, intRangeArg(0, 65535, 'Area ID')],
    ],
    modes: ['config-router'],
    available: (d) => d.modeCtx.ospfProcessId !== undefined,
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      if (!device.ospf) return { output: ciscoIosProfile.messages.invalid, error: true };
      const entry = { network: tokens[1], wildcard: tokens[2], area: Number(tokens[4]) };
      const exists = device.ospf.networks.some(
        (n) => n.network === entry.network && n.wildcard === entry.wildcard && n.area === entry.area
      );
      if (!exists) {
        device.ospf = { ...device.ospf, networks: [...device.ospf.networks, entry] };
      }
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ospf_passive_interface',
    match: ['passive-interface'],
    arguments: [[interfaceArgument]],
    modes: ['config-router'],
    available: (d) => d.modeCtx.ospfProcessId !== undefined,
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      if (!device.ospf) return { output: ciscoIosProfile.messages.invalid, error: true };
      const ifName = normalizeIfaceName(tokens[1]);
      if (!device.ospf.passiveInterfaces.includes(ifName)) {
        device.ospf = {
          ...device.ospf,
          passiveInterfaces: [...device.ospf.passiveInterfaces, ifName],
        };
      }
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.access_list_std',
    match: ['access-list'],
    arguments: [
      [stdAclNumArg, aclActionArg, aclAddrArg],
      [stdAclNumArg, aclActionArg, ipv4Argument, ipv4Argument],
      [extAclNumArg, aclActionArg, aclProtoArg, aclAddrArg, aclAddrArg],
      [extAclNumArg, aclActionArg, aclProtoArg, { keyword: 'host', description: 'Single source host' }, ipv4Argument, aclAddrArg],
      [extAclNumArg, aclActionArg, aclProtoArg, aclAddrArg, aclAddrArg, { keyword: 'eq', description: 'Match port' }, portArg],
      // Cisco ASA / FTD Named Extended ACLs
      [
        { name: '<ACL-NAME>', description: 'Named ASA ACL', validate: (v) => /^[A-Za-z][A-Za-z0-9_-]{1,31}$/.test(v) },
        { keyword: 'extended', description: 'Extended ASA access-list' },
        aclActionArg,
        aclProtoArg,
        { keyword: 'any', description: 'Any source' },
        { keyword: 'host', description: 'Single destination host' },
        ipv4Argument,
        { keyword: 'eq', description: 'Match destination port' },
        portArg,
      ],
      [
        { name: '<ACL-NAME>', description: 'Named ASA ACL', validate: (v) => /^[A-Za-z][A-Za-z0-9_-]{1,31}$/.test(v) },
        { keyword: 'extended', description: 'Extended ASA access-list' },
        aclActionArg,
        aclProtoArg,
        { keyword: 'any', description: 'Any source' },
        { keyword: 'host', description: 'Single destination host' },
        ipv4Argument,
      ],
      [
        { name: '<ACL-NAME>', description: 'Named ASA ACL', validate: (v) => /^[A-Za-z][A-Za-z0-9_-]{1,31}$/.test(v) },
        { keyword: 'extended', description: 'Extended ASA access-list' },
        aclActionArg,
        aclProtoArg,
        { keyword: 'any', description: 'Any source' },
        { keyword: 'any', description: 'Any destination' },
      ],
      [
        { name: '<ACL-NAME>', description: 'Named ASA ACL', validate: (v) => /^[A-Za-z][A-Za-z0-9_-]{1,31}$/.test(v) },
        { keyword: 'extended', description: 'Extended ASA access-list' },
        aclActionArg,
        aclProtoArg,
        { keyword: 'host', description: 'Single source host' },
        ipv4Argument,
        { keyword: 'any', description: 'Any destination' },
      ],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      if (tokens[2]?.toLowerCase() === 'extended') {
        const aclName = tokens[1];
        const action = tokens[3].toLowerCase() as 'permit' | 'deny';
        const protocol = tokens[4].toLowerCase() as 'tcp' | 'udp' | 'ip' | 'icmp';
        let idx = 5;
        let src = 'any';
        if (tokens[idx]?.toLowerCase() === 'host') {
          src = `host ${tokens[idx + 1]}`;
          idx += 2;
        } else {
          src = (tokens[idx] ?? 'any').toLowerCase();
          idx += 1;
        }
        let dst = 'any';
        if (tokens[idx]?.toLowerCase() === 'host') {
          dst = `host ${tokens[idx + 1]}`;
          idx += 2;
        } else {
          dst = (tokens[idx] ?? 'any').toLowerCase();
          idx += 1;
        }
        const eqPort = tokens[idx]?.toLowerCase() === 'eq' && tokens[idx + 1] ? normalizePort(tokens[idx + 1]) : undefined;
        if (!device.firewall) device.firewall = {};
        const namedAcls = device.firewall.namedAcls ?? {};
        const prevRules = namedAcls[aclName] ?? [];
        const dup = prevRules.some(
          (r) => r.action === action && r.protocol === protocol && r.src === src && r.dst === dst && r.eqPort === eqPort
        );
        device.firewall.namedAcls = {
          ...namedAcls,
          [aclName]: dup ? prevRules : [...prevRules, { action, protocol, src, dst, eqPort }],
        };
        return { output: '', state: commitDevice(state, device) };
      }
      const aclId = Number(tokens[1]);
      const action = tokens[2].toLowerCase() as 'permit' | 'deny';
      let rule: AclRuleEntry;
      if (aclId < 100) {
        const src = tokens.length >= 5 ? `${tokens[3]} ${tokens[4]}` : tokens[3].toLowerCase();
        rule = { action, protocol: 'any', src };
      } else if (tokens[4]?.toLowerCase() === 'host') {
        const protocol = tokens[3].toLowerCase() as AclRuleEntry['protocol'];
        const src = `host ${tokens[5]}`;
        const dst = (tokens[6] ?? 'any').toLowerCase();
        rule = { action, protocol, src, dst };
      } else {
        const protocol = tokens[3].toLowerCase() as AclRuleEntry['protocol'];
        const src = tokens[4].toLowerCase();
        const dst = tokens[5].toLowerCase();
        const eqPort = tokens[6] === 'eq' && tokens[7] ? normalizePort(tokens[7]) : undefined;
        rule = { action, protocol, src, dst, eqPort };
      }
      const existing = device.acls?.[aclId] ?? [];
      device.acls = { ...(device.acls ?? {}), [aclId]: [...existing, rule] };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.no_access_list',
    match: ['no', 'access-list'],
    arguments: [
      [aclNumArg],
      [{ name: '<ACL-NAME>', description: 'Named ASA ACL', validate: (v) => /^[A-Za-z][A-Za-z0-9_-]{1,31}$/.test(v) }],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const target = tokens[2];
      const numericId = Number(target);
      if (Number.isInteger(numericId) && numericId >= 1 && numericId <= 199) {
        if (device.acls && numericId in device.acls) {
          const nextAcls = { ...device.acls };
          delete nextAcls[numericId];
          device.acls = nextAcls;
        }
        return { output: '', state: commitDevice(state, device) };
      }
      if (device.firewall?.namedAcls && target in device.firewall.namedAcls) {
        const nextNamed = { ...device.firewall.namedAcls };
        delete nextNamed[target];
        device.firewall = { ...device.firewall, namedAcls: nextNamed };
      }
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ip_access_group',
    match: ['ip', 'access-group'],
    available: routedInterfaceAvailable,
    arguments: [
      [aclNumArg, { keyword: 'in', description: 'Inbound packets' }],
      [aclNumArg, { keyword: 'out', description: 'Outbound packets' }],
    ],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const aclId = Number(tokens[2]);
      const dir = tokens[3];
      const prev = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: {
          ...prev,
          ...(dir === 'in' ? { accessGroupIn: aclId } : { accessGroupOut: aclId }),
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ip_dhcp_excluded',
    match: ['ip', 'dhcp', 'excluded-address'],
    arguments: [[ipv4Argument], [ipv4Argument, ipv4Argument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const entry = tokens.slice(3).join(' ');
      const list = device.dhcpExcluded ?? [];
      if (!list.includes(entry)) device.dhcpExcluded = [...list, entry];
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.no_ip_dhcp_excluded',
    match: ['no', 'ip', 'dhcp', 'excluded-address'],
    arguments: [[ipv4Argument], [ipv4Argument, ipv4Argument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const entry = tokens.slice(4).join(' ');
      const excluded = (device.dhcpExcluded ?? []).filter(range => range !== entry);
      if (excluded.length) device.dhcpExcluded = excluded;
      else delete device.dhcpExcluded;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ip_dhcp_pool',
    match: ['ip', 'dhcp', 'pool'],
    arguments: [[wordArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[3];
      device.dhcpPools = {
        ...(device.dhcpPools ?? {}),
        [name]: device.dhcpPools?.[name] ?? { name },
      };
      device.modeCtx = { mode: 'config-dhcp', dhcpPoolName: name };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.dhcp_network',
    match: ['network'],
    arguments: [[ipv4Argument, maskArgument]],
    modes: ['config-dhcp'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.dhcpPoolName!;
      const pool = device.dhcpPools?.[name] ?? { name };
      device.dhcpPools = {
        ...(device.dhcpPools ?? {}),
        [name]: { ...pool, network: tokens[1], mask: tokens[2] },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.dhcp_default_router',
    match: ['default-router'],
    arguments: [[ipv4Argument]],
    modes: ['config-dhcp'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.dhcpPoolName!;
      const pool = device.dhcpPools?.[name] ?? { name };
      device.dhcpPools = {
        ...(device.dhcpPools ?? {}),
        [name]: { ...pool, defaultRouter: tokens[1] },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.dhcp_dns_server',
    match: ['dns-server'],
    arguments: [[ipv4Argument]],
    modes: ['config-dhcp'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.dhcpPoolName!;
      const pool = device.dhcpPools?.[name] ?? { name };
      device.dhcpPools = {
        ...(device.dhcpPools ?? {}),
        [name]: { ...pool, dnsServer: tokens[1] },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.standby',
    match: ['standby'],
    available: routedInterfaceAvailable,
    arguments: [
      [intRangeArg(0, 255, 'HSRP group'), { keyword: 'ip', description: 'Virtual IP address' }, ipv4Argument],
      [intRangeArg(0, 255, 'HSRP group'), { keyword: 'priority', description: 'HSRP priority (default 100)' }, intRangeArg(0, 255, 'Priority')],
      [intRangeArg(0, 255, 'HSRP group'), { keyword: 'preempt', description: 'Take over Active role when higher priority' }],
    ],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const group = Number(tokens[1]);
      const prev = device.interfaces[ifName];
      const existing = prev.hsrp?.[group] ?? { group };
      const updated = { ...existing };
      if (tokens[2] === 'ip') updated.vip = tokens[3];
      else if (tokens[2] === 'priority') updated.priority = Number(tokens[3]);
      else if (tokens[2] === 'preempt') updated.preempt = true;

      device.interfaces = {
        ...device.interfaces,
        [ifName]: {
          ...prev,
          hsrp: { ...(prev.hsrp ?? {}), [group]: updated },
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 4. Rich Show Diagnostics ──
  {
    id: 'cisco.show_version',
    match: ['show', 'version'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const ifCount = Object.keys(device.interfaces).length;
      return {
        output: [
          'Cisco IOS Software, NetOps Enterprise Image, Version 15.2(7)E',
          `${device.hostname} uptime is 14 days, 6 hours, 22 minutes`,
          `Configuration register is 0x2102`,
          `Interfaces: ${ifCount} · IP Routing: ${device.ipRouting ? 'enabled' : 'disabled'} · SSHv${device.sshVersion ?? 'off'}`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_cdp_neighbors',
    match: ['show', 'cdp', 'neighbors'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, state, device) => {
      const lines = [
        'Capability Codes: R - Router, S - Switch, H - Host',
        'Device ID        Local Intrfce     Holdtme    Capability  Port ID',
      ];
      let count = 0;
      for (const link of state.links) {
        if (!link.up) continue;
        const isA = link.a === device.id;
        const isB = link.b === device.id;
        if (!isA && !isB) continue;
        const localIf = isA ? link.aIf : link.bIf;
        const remoteId = isA ? link.b : link.a;
        const remoteIf = isA ? link.bIf : link.aIf;
        const remoteDev = state.devices[remoteId];
        if (!remoteDev || remoteDev.vendor === 'linux-host') continue;
        if (!device.interfaces[localIf]?.adminUp || !remoteDev.interfaces[remoteIf]?.adminUp) continue;
        const cap = remoteDev.ipRouting ? 'R S' : 'S';
        lines.push(
          `${remoteDev.hostname.padEnd(16)} ${localIf.padEnd(17)} 150        ${cap.padEnd(11)} ${remoteIf}`
        );
        count++;
      }
      if (count === 0) lines.push('(нет активных CDP-соседей — проверьте статус портов show ip interface brief)');
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_mac_address_table',
    match: ['show', 'mac', 'address-table'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, state, device) => {
      const lines = [
        '          Mac Address Table',
        '-------------------------------------------',
        'Vlan    Mac Address       Type        Ports',
        '----    -----------       ----        -----',
      ];
      let idx = 1;
      for (const link of state.links) {
        if (!link.up) continue;
        const isA = link.a === device.id;
        const isB = link.b === device.id;
        if (!isA && !isB) continue;
        const localIf = isA ? link.aIf : link.bIf;
        const peer = state.devices[isA ? link.b : link.a];
        const iface = device.interfaces[localIf];
        if (!iface?.adminUp || !peer) continue;
        const vlan = iface.switchport?.mode === 'access' ? iface.switchport.accessVlan ?? 1 : 1;
        const mac = `0050.7966.68${String(idx++).padStart(2, '0')}`;
        const type = iface.portSecurity?.sticky ? 'STATIC' : 'DYNAMIC';
        lines.push(`${String(vlan).padEnd(7)} ${mac.padEnd(17)} ${type.padEnd(11)} ${localIf}`);
      }
      if (idx === 1) lines.push('(таблица MAC пуста)');
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_port_security',
    match: ['show', 'port-security'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const lines = [
        'Secure Port  MaxSecureAddr  CurrentAddr  SecurityViolation  Security Action',
        '                 (Count)       (Count)         (Count)',
        '---------------------------------------------------------------------------',
      ];
      let count = 0;
      for (const iface of Object.values(device.interfaces)) {
        if (!iface.portSecurity?.enabled) continue;
        count++;
        const max = iface.portSecurity.maximum ?? 1;
        const act = iface.portSecurity.violation ?? 'shutdown';
        lines.push(
          `${iface.name.padEnd(14)} ${String(max).padEnd(14)} ${'1'.padEnd(13)} ${'0'.padEnd(18)} ${act}${iface.portSecurity.sticky ? ' (sticky)' : ''}`
        );
      }
      if (count === 0) lines.push('(port-security не активирован ни на одном порту)');
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_etherchannel_summary',
    match: ['show', 'etherchannel', 'summary'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, state, device) => {
      const groups = new Map<number, { proto: string; members: string[] }>();
      for (const iface of Object.values(device.interfaces)) {
        if (!iface.channelGroup) continue;
        const g = groups.get(iface.channelGroup.id) ?? {
          proto: iface.channelGroup.mode === 'on' ? '-' : 'LACP',
          members: [],
        };
        g.members.push(`${iface.name.replace('FastEthernet', 'Fa').replace('GigabitEthernet', 'Gi')}(${pilotMemberFlag(state, device.id, iface.name) ?? (iface.adminUp ? 'P' : 'D')})`);
        groups.set(iface.channelGroup.id, g);
      }
      const lines = [
        'Flags:  D - down  P - bundled in port-channel  s - suspended  S - Layer2  U - in use',
        'Group  Port-channel  Protocol    Ports',
        '------+-------------+-----------+---------------------------------------',
      ];
      if (!groups.size) {
        lines.push('(нет настроенных EtherChannel)');
      } else {
        for (const [id, info] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
          const po = device.interfaces[`Port-channel${id}`];
          const status = po?.adminUp && info.members.some(member => member.endsWith('(P)')) ? 'SU' : 'SD';
          lines.push(
            `${String(id).padEnd(6)} Po${id}(${status})`.padEnd(21) +
              `${info.proto.padEnd(12)}${info.members.join(' ')}`
          );
        }
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_ip_ospf_neighbor',
    match: ['show', 'ip', 'ospf', 'neighbor'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, state, device) => {
      if (!device.ospf) return { output: '% OSPF process is not configured on this device.' };
      const lines = ['Neighbor ID     Pri   State           Dead Time   Address         Interface'];
      let count = 0;
      for (const link of state.links) {
        if (!link.up) continue;
        const isA = link.a === device.id;
        const isB = link.b === device.id;
        if (!isA && !isB) continue;
        const localIf = isA ? link.aIf : link.bIf;
        const peer = state.devices[isA ? link.b : link.a];
        const peerIf = isA ? link.bIf : link.aIf;
        if (!peer) continue;
        const myArea = ospfAreaForInterface(device, localIf);
        const peerArea = ospfAreaForInterface(peer, peerIf);
        if (myArea === null || peerArea === null || myArea !== peerArea) continue;
        const peerIp = peer.interfaces[peerIf]?.ipv4?.address ?? '0.0.0.0';
        const peerRid = peer.ospf?.routerId ?? peerIp;
        lines.push(
          `${peerRid.padEnd(15)} 1     FULL/DR         00:00:36    ${peerIp.padEnd(15)} ${localIf}`
        );
        count++;
      }
      if (count === 0) lines.push('(нет установленных OSPF-соседей FULL — проверьте network/area/passive-interface)');
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_ip_protocols',
    match: ['show', 'ip', 'protocols'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      if (!device.ospf) return { output: 'No dynamic routing protocols currently configured.' };
      const lines = [
        `Routing Protocol is "ospf ${device.ospf.processId}"`,
        `  Router ID ${device.ospf.routerId ?? 'auto'}`,
        `  Passive Interface(s): ${device.ospf.passiveInterfaces.join(', ') || 'none'}`,
        '  Routing for Networks:',
        ...device.ospf.networks.map((n) => `    ${n.network} ${n.wildcard} area ${n.area}`),
      ];
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_access_lists',
    match: ['show', 'access-lists'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const acls = device.acls;
      const namedAcls = device.firewall?.namedAcls;
      const hasNumeric = Boolean(acls && Object.keys(acls).length);
      const hasNamed = Boolean(namedAcls && Object.keys(namedAcls).length);
      if (!hasNumeric && !hasNamed) return { output: '(нет настроенных access-list)' };
      const lines: string[] = [];
      if (acls) {
        for (const [idStr, rules] of Object.entries(acls).sort(([a], [b]) => Number(a) - Number(b))) {
          const id = Number(idStr);
          lines.push(`${id < 100 ? 'Standard' : 'Extended'} IP access list ${id}`);
          rules.forEach((r, idx) => {
            const seq = (idx + 1) * 10;
            if (id < 100) {
              lines.push(`    ${seq} ${r.action} ${r.src}`);
            } else {
              lines.push(`    ${seq} ${r.action} ${r.protocol} ${r.src} ${r.dst ?? 'any'}${r.eqPort ? ` eq ${r.eqPort}` : ''}`);
            }
          });
        }
      }
      if (namedAcls) {
        for (const [aclName, rules] of Object.entries(namedAcls)) {
          lines.push(`access-list ${aclName}; ${rules.length} elements`);
          rules.forEach((r, idx) => {
            lines.push(
              `  access-list ${aclName} line ${idx + 1} extended ${r.action} ${r.protocol} ${r.src} ${r.dst}${r.eqPort ? ` eq ${r.eqPort}` : ''} (hitcnt=${(idx + 1) * 14})`
            );
          });
        }
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_ip_dhcp_pool',
    match: ['show', 'ip', 'dhcp', 'pool'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const pools = device.dhcpPools;
      if (!pools || !Object.keys(pools).length) return { output: '(нет настроенных DHCP-пулов)' };
      const lines: string[] = [];
      if (device.dhcpExcluded?.length) {
        lines.push(`Excluded ranges: ${device.dhcpExcluded.join(', ')}`, '');
      }
      for (const p of Object.values(pools)) {
        lines.push(`Pool ${p.name} :`);
        lines.push(`  Network        : ${p.network ?? 'unset'} ${p.mask ?? ''}`);
        lines.push(`  Default router : ${p.defaultRouter ?? 'unset'}`);
        lines.push(`  DNS server     : ${p.dnsServer ?? 'unset'}`);
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_standby_brief',
    match: ['show', 'standby', 'brief'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, state, device) => {
      const lines = [
        'Interface   Grp  Pri P State    Active          Standby         Virtual IP',
      ];
      let count = 0;
      for (const iface of Object.values(device.interfaces)) {
        if (!iface.hsrp) continue;
        for (const h of Object.values(iface.hsrp)) {
          count++;
          const myPrio = h.priority ?? 100;
          // Find peer sharing same HSRP group + VIP
          let peerAddr = 'unknown';
          let isActive = true;
          for (const other of Object.values(state.devices)) {
            if (other.id === device.id) continue;
            for (const oIf of Object.values(other.interfaces)) {
              const oh = oIf.hsrp?.[h.group];
              if (oh && oh.vip === h.vip && oIf.adminUp) {
                peerAddr = oIf.ipv4?.address ?? other.hostname;
                const peerPrio = oh.priority ?? 100;
                if (peerPrio > myPrio || (peerPrio === myPrio && other.hostname > device.hostname)) {
                  isActive = false;
                }
              }
            }
          }
          const myIp = iface.ipv4?.address ?? 'local';
          lines.push(
            `${iface.name.padEnd(11)} ${String(h.group).padEnd(4)} ${String(myPrio).padEnd(3)} ${h.preempt ? 'P' : ' '} ${(isActive ? 'Active' : 'Standby').padEnd(8)} ${(isActive ? 'local' : peerAddr).padEnd(15)} ${(isActive ? peerAddr : 'local').padEnd(15)} ${h.vip ?? 'unset'}`
          );
        }
      }
      if (count === 0) lines.push('(HSRP не настроен)');
      return { output: lines.join('\n') };
    },
  },
];
