import { CommandArgument, CommandSpec, DeviceState, NetworkState } from '../../engine/types';
import { isIpv4, normalizeIfaceName, wordArgument } from './arguments';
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

const ipv4Arg: CommandArgument = { name: 'A.B.C.D', description: 'IPv4 address', validate: isIpv4 };
const cidrArg: CommandArgument = {
  name: 'A.B.C.D/LEN',
  description: 'IPv4 CIDR prefix (e.g. 10.10.0.0/16)',
  validate: (v) => {
    const [ip, len] = v.split('/');
    const n = Number(len);
    return isIpv4(ip ?? '') && /^\d+$/.test(len ?? '') && n >= 0 && n <= 32;
  },
};
const ipv6CidrArg: CommandArgument = {
  name: 'X:X:X:X::X/LEN',
  description: 'IPv6 address with prefix length (e.g. 2001:db8:10::1/64)',
  validate: (v) => {
    const [addr, len] = v.split('/');
    const n = Number(len);
    return Boolean(addr && addr.includes(':')) && /^[0-9a-f:]+$/i.test(addr) && /^\d+$/.test(len ?? '') && n >= 0 && n <= 128;
  },
};
const intRangeArg = (min: number, max: number, desc: string): CommandArgument => ({
  name: `<${min}-${max}>`,
  description: desc,
  validate: (v) => /^\d+$/.test(v) && Number(v) >= min && Number(v) <= max,
});
const anyTokenArg = (name: string, description: string): CommandArgument => ({
  name,
  description,
  validate: (v) => v.length > 0,
});

function ensureHaCore(device: DeviceState) {
  if (!device.haCore) device.haCore = { tracks: {} };
  return device.haCore;
}

function ensureSpCore(device: DeviceState) {
  if (!device.spCore) device.spCore = {};
  return device.spCore;
}

function ensureIpv6Policy(device: DeviceState) {
  if (!device.ipv6Policy) device.ipv6Policy = { prefixLists: {}, routeMaps: {} };
  return device.ipv6Policy;
}

export const ciscoCcieCommands: CommandSpec[] = [
  // ── 1. Zero-Downtime Core HA: VRRP Preempt, Object Tracking, BFD, NSF, SSO ──
  {
    id: 'cisco.track_interface',
    match: ['track'],
    arguments: [
      [
        intRangeArg(1, 100, 'Track object ID'),
        { keyword: 'interface', description: 'Track interface status' },
        anyTokenArg('IFACE', 'Interface name (e.g. GigabitEthernet0/0)'),
        { keyword: 'line-protocol', description: 'Track interface line-protocol state' },
      ],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const id = Number(tokens[1]);
      const ifName = normalizeIfaceName(tokens[3]);
      const ha = ensureHaCore(device);
      ha.tracks = { ...ha.tracks, [id]: { id, ifName } };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_vrrp',
    match: ['vrrp'],
    arguments: [
      [intRangeArg(1, 255, 'VRRP group number'), { keyword: 'ip', description: 'Virtual IPv4 gateway address' }, ipv4Arg],
      [intRangeArg(1, 255, 'VRRP group number'), { keyword: 'priority', description: 'VRRP priority (higher wins Master)' }, intRangeArg(1, 254, 'Priority')],
      [intRangeArg(1, 255, 'VRRP group number'), { keyword: 'preempt', description: 'Allow higher-priority router to preempt Master' }],
      [
        intRangeArg(1, 255, 'VRRP group number'),
        { keyword: 'track', description: 'Track an object for dynamic failover' },
        intRangeArg(1, 100, 'Track object ID'),
        { keyword: 'decrement', description: 'Priority decrement on object down' },
        intRangeArg(1, 254, 'Decrement value'),
      ],
    ],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const group = Number(tokens[1]);
      const kw = tokens[2].toLowerCase();
      const iface = device.interfaces[ifName];
      const existing = iface.vrrp?.[group] ?? { group };
      let next = { ...existing };
      if (kw === 'ip') next.vip = tokens[3];
      else if (kw === 'priority') next.priority = Number(tokens[3]);
      else if (kw === 'preempt') next.preempt = true;
      else if (kw === 'track') {
        next.trackObject = Number(tokens[3]);
        next.trackDecrement = Number(tokens[5]);
      }
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...iface, vrrp: { ...(iface.vrrp ?? {}), [group]: next } },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_bfd_interval',
    match: ['bfd', 'interval'],
    arguments: [
      [
        intRangeArg(50, 999, 'Transmit interval in ms'),
        { keyword: 'min_rx', description: 'Minimum receive interval' },
        intRangeArg(50, 999, 'Min RX interval in ms'),
        { keyword: 'multiplier', description: 'Detection multiplier' },
        intRangeArg(3, 50, 'Missed packets multiplier'),
      ],
    ],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.interfaces = {
        ...device.interfaces,
        [ifName]: {
          ...device.interfaces[ifName],
          bfd: { interval: Number(tokens[2]), minRx: Number(tokens[4]), multiplier: Number(tokens[6]) },
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ospf_bfd_all',
    match: ['bfd', 'all-interfaces'],
    modes: ['config-router'],
    available: (d) => d.modeCtx.ospfProcessId !== undefined,
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      if (!device.ospf) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.ospf = { ...device.ospf, bfdAllInterfaces: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ospf_nsf_cisco',
    match: ['nsf', 'cisco'],
    modes: ['config-router'],
    available: (d) => d.modeCtx.ospfProcessId !== undefined,
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      if (!device.ospf) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.ospf = { ...device.ospf, nsfCisco: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.redundancy',
    match: ['redundancy'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      ensureHaCore(device);
      device.modeCtx = { mode: 'config-red' };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.redundancy_mode_sso',
    match: ['mode', 'sso'],
    modes: ['config-red'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ha = ensureHaCore(device);
      ha.redundancySso = true;
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 2. Service Provider Core: MPLS LDP, Segment Routing (SR-MPLS) & VPNv4 ───
  {
    id: 'cisco.mpls_ip_global',
    match: ['mpls', 'ip'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const sp = ensureSpCore(device);
      sp.mplsIp = true;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.mpls_ip_if',
    match: ['mpls', 'ip'],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], mplsIp: true },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.mpls_ldp_router_id',
    match: ['mpls', 'ldp', 'router-id'],
    arguments: [
      [anyTokenArg('IFACE', 'Loopback interface for LDP Router-ID'), { keyword: 'force', description: 'Immediately apply LDP router-id' }],
      [anyTokenArg('IFACE', 'Loopback interface for LDP Router-ID')],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const sp = ensureSpCore(device);
      sp.ldpRouterIdIf = normalizeIfaceName(tokens[3]);
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.segment_routing_mpls',
    match: ['segment-routing', 'mpls'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const sp = ensureSpCore(device);
      sp.srMpls = sp.srMpls ?? { prefixSids: [] };
      device.modeCtx = { mode: 'config-srmpls' };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.sr_global_block',
    match: ['global-block'],
    arguments: [[intRangeArg(16000, 1048575, 'SRGB lower bound'), intRangeArg(16000, 1048575, 'SRGB upper bound')]],
    modes: ['config-srmpls'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const sp = ensureSpCore(device);
      const sr = sp.srMpls ?? { prefixSids: [] };
      sp.srMpls = { ...sr, srgbMin: Number(tokens[1]), srgbMax: Number(tokens[2]) };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.sr_prefix_sid',
    match: ['prefix-sid'],
    arguments: [[cidrArg, { keyword: 'index', description: 'SR-MPLS global node SID index' }, intRangeArg(1, 65535, 'SID index')]],
    modes: ['config-srmpls'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const sp = ensureSpCore(device);
      const sr = sp.srMpls ?? { prefixSids: [] };
      const prefix = tokens[1];
      const index = Number(tokens[3]);
      const rest = sr.prefixSids.filter((s) => s.prefix !== prefix);
      sp.srMpls = { ...sr, prefixSids: [...rest, { prefix, index }] };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.bgp_af_vpnv4',
    match: ['address-family', 'vpnv4'],
    modes: ['config-router'],
    available: (d) => d.modeCtx.bgpAsn !== undefined,
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      if (!device.bgp) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.bgp = {
        ...device.bgp,
        vpnv4Af: device.bgp.vpnv4Af ?? { activatedNeighbors: [] },
      };
      device.modeCtx = { mode: 'config-router-af', bgpAsn: device.bgp.asn, bgpAfKind: 'vpnv4' };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.bgp_vpnv4_neighbor_activate',
    match: ['neighbor'],
    arguments: [[ipv4Arg, { keyword: 'activate', description: 'Activate MP-BGP VPNv4 peer' }]],
    modes: ['config-router-af'],
    available: (d) => d.modeCtx.bgpAfKind === 'vpnv4',
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      if (!device.bgp) return { output: ciscoIosProfile.messages.invalid, error: true };
      const ip = tokens[1];
      const af = device.bgp.vpnv4Af ?? { activatedNeighbors: [] };
      const activatedNeighbors = af.activatedNeighbors.includes(ip) ? af.activatedNeighbors : [...af.activatedNeighbors, ip];
      device.bgp = { ...device.bgp, vpnv4Af: { ...af, activatedNeighbors } };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.bgp_vpnv4_send_community',
    match: ['send-community', 'extended'],
    modes: ['config-router-af'],
    available: (d) => d.modeCtx.bgpAfKind === 'vpnv4',
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      if (!device.bgp) return { output: ciscoIosProfile.messages.invalid, error: true };
      const af = device.bgp.vpnv4Af ?? { activatedNeighbors: [] };
      device.bgp = { ...device.bgp, vpnv4Af: { ...af, sendCommunityExtended: true } };
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 3. IPv6 Dual-Stack, OSPFv3 & Enterprise BGP Route-Policy ────────────────
  {
    id: 'cisco.ipv6_unicast_routing',
    match: ['ipv6', 'unicast-routing'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const v6 = ensureIpv6Policy(device);
      v6.unicastRouting = true;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ipv6_router_ospf',
    match: ['ipv6', 'router', 'ospf'],
    arguments: [[intRangeArg(1, 65535, 'OSPFv3 process ID')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const processId = Number(tokens[3]);
      const v6 = ensureIpv6Policy(device);
      v6.ospfv3 = { ...(v6.ospfv3 ?? { processId }), processId };
      device.modeCtx = { mode: 'config-rtr-v6', ospfv3ProcessId: processId };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ospfv3_router_id',
    match: ['router-id'],
    arguments: [[ipv4Arg]],
    modes: ['config-rtr-v6'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const v6 = ensureIpv6Policy(device);
      const processId = device.modeCtx.ospfv3ProcessId ?? v6.ospfv3?.processId ?? 1;
      v6.ospfv3 = { ...(v6.ospfv3 ?? { processId }), routerId: tokens[1] };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_ipv6_address',
    match: ['ipv6', 'address'],
    arguments: [[ipv6CidrArg]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], ipv6Address: tokens[2].toLowerCase() },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_ipv6_ospf',
    match: ['ipv6', 'ospf'],
    arguments: [[intRangeArg(1, 65535, 'OSPFv3 process ID'), { keyword: 'area', description: 'OSPFv3 area ID' }, intRangeArg(0, 4294967295, 'Area ID')]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.interfaces = {
        ...device.interfaces,
        [ifName]: {
          ...device.interfaces[ifName],
          ipv6OspfArea: { processId: Number(tokens[2]), area: Number(tokens[4]) },
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ip_prefix_list',
    match: ['ip', 'prefix-list'],
    arguments: [
      [wordArgument, { keyword: 'seq', description: 'Sequence number' }, intRangeArg(1, 4294967294, 'Sequence'), { keyword: 'permit', description: 'Permit prefix' }, cidrArg],
      [wordArgument, { keyword: 'seq', description: 'Sequence number' }, intRangeArg(1, 4294967294, 'Sequence'), { keyword: 'deny', description: 'Deny prefix' }, cidrArg],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const v6 = ensureIpv6Policy(device);
      const name = tokens[2];
      const seq = Number(tokens[4]);
      const action = tokens[5].toLowerCase() as 'permit' | 'deny';
      const prefix = tokens[6];
      const prev = v6.prefixLists[name] ?? [];
      const rest = prev.filter((e) => e.seq !== seq);
      v6.prefixLists = { ...v6.prefixLists, [name]: [...rest, { seq, action, prefix }].sort((a, b) => a.seq - b.seq) };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.no_ip_prefix_list_seq',
    match: ['no', 'ip', 'prefix-list'],
    arguments: [[wordArgument, { keyword: 'seq', description: 'Sequence number' }, intRangeArg(1, 4294967294, 'Sequence')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const [, , , name, , sequence] = tokens;
      const lists = device.ipv6Policy?.prefixLists;
      if (lists?.[name]) lists[name] = lists[name].filter((entry) => entry.seq !== Number(sequence));
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.route_map',
    match: ['route-map'],
    arguments: [
      [wordArgument, { keyword: 'permit', description: 'Permit matched routes' }, intRangeArg(1, 65535, 'Clause sequence')],
      [wordArgument, { keyword: 'deny', description: 'Deny matched routes' }, intRangeArg(1, 65535, 'Clause sequence')],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const v6 = ensureIpv6Policy(device);
      const name = tokens[1];
      const action = tokens[2].toLowerCase() as 'permit' | 'deny';
      const seq = Number(tokens[3]);
      const prev = v6.routeMaps[name] ?? [];
      if (!prev.some((c) => c.seq === seq)) {
        v6.routeMaps = { ...v6.routeMaps, [name]: [...prev, { seq, action }].sort((a, b) => a.seq - b.seq) };
      }
      device.modeCtx = { mode: 'config-route-map', routeMapName: name, routeMapSeq: seq };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.no_route_map_clause',
    match: ['no', 'route-map'],
    arguments: [
      [wordArgument, { keyword: 'permit', description: 'Permit matched routes' }, intRangeArg(1, 65535, 'Clause sequence')],
      [wordArgument, { keyword: 'deny', description: 'Deny matched routes' }, intRangeArg(1, 65535, 'Clause sequence')],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const [, , name, action, sequence] = tokens;
      const maps = device.ipv6Policy?.routeMaps;
      if (maps?.[name]) maps[name] = maps[name].filter((clause) =>
        clause.seq !== Number(sequence) || clause.action !== action.toLowerCase()
      );
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.rm_match_prefix_list',
    match: ['match', 'ip', 'address', 'prefix-list'],
    arguments: [[wordArgument]],
    modes: ['config-route-map'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const { routeMapName: name, routeMapSeq: seq } = device.modeCtx;
      if (!name || seq == null || !device.ipv6Policy?.routeMaps[name]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const clauses = device.ipv6Policy.routeMaps[name].map((c) =>
        c.seq === seq ? { ...c, matchPrefixList: tokens[4] } : c
      );
      device.ipv6Policy.routeMaps = { ...device.ipv6Policy.routeMaps, [name]: clauses };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.rm_set_local_pref',
    match: ['set', 'local-preference'],
    arguments: [[intRangeArg(1, 4294967295, 'BGP Local Preference (higher preferred)')]],
    modes: ['config-route-map'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const { routeMapName: name, routeMapSeq: seq } = device.modeCtx;
      if (!name || seq == null || !device.ipv6Policy?.routeMaps[name]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const clauses = device.ipv6Policy.routeMaps[name].map((c) =>
        c.seq === seq ? { ...c, setLocalPref: Number(tokens[2]) } : c
      );
      device.ipv6Policy.routeMaps = { ...device.ipv6Policy.routeMaps, [name]: clauses };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.rm_set_metric',
    match: ['set', 'metric'],
    arguments: [[intRangeArg(0, 4294967295, 'BGP MED / Metric')]],
    modes: ['config-route-map'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const { routeMapName: name, routeMapSeq: seq } = device.modeCtx;
      if (!name || seq == null || !device.ipv6Policy?.routeMaps[name]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const clauses = device.ipv6Policy.routeMaps[name].map((c) =>
        c.seq === seq ? { ...c, setMetric: Number(tokens[2]) } : c
      );
      device.ipv6Policy.routeMaps = { ...device.ipv6Policy.routeMaps, [name]: clauses };
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 4. Stage 3 CCIE Show Diagnostics (12 authentic outputs) ─────────────────
  {
    id: 'cisco.show_vrrp_brief',
    match: ['show', 'vrrp', 'brief'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const rows: string[] = ['Interface          Grp Pri Time  Own Pre State   Master addr     Group addr'];
      let found = false;
      for (const iface of Object.values(device.interfaces)) {
        if (!iface.vrrp) continue;
        for (const v of Object.values(iface.vrrp)) {
          found = true;
          const prio = v.priority ?? 100;
          const st = prio >= 110 ? 'Master ' : 'Backup ';
          rows.push(
            `${iface.name.padEnd(18)} ${String(v.group).padEnd(3)} ${String(prio).padEnd(3)} 3414   -   ${v.preempt ? 'Y  ' : 'N  '} ${st} ${(iface.ipv4?.address ?? 'local').padEnd(15)} ${v.vip ?? 'unset'}`
          );
        }
      }
      return { output: found ? rows.join('\n') : '% No VRRP groups configured.' };
    },
  },
  {
    id: 'cisco.show_track',
    match: ['show', 'track'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const tracks = Object.values(device.haCore?.tracks ?? {});
      if (tracks.length === 0) return { output: '% No tracking objects configured.' };
      return {
        output: tracks
          .map((t) => `Track ${t.id}\n  Interface ${t.ifName} line-protocol\n  Line protocol is Up`)
          .join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_bfd_neighbors',
    match: ['show', 'bfd', 'neighbors'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const bfdIfs = Object.values(device.interfaces).filter((i) => i.bfd);
      if (bfdIfs.length === 0) return { output: '% No BFD sessions configured.' };
      const lines = ['NeighAddr       LD/RD    RH/RS     State     Int                  Timers'];
      for (const i of bfdIfs) {
        const b = i.bfd!;
        lines.push(`172.16.0.2      1/1      Up        Up        ${i.name.padEnd(20)} ${b.interval}/${b.minRx}x${b.multiplier} (~${b.minRx * b.multiplier}ms)`);
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_redundancy',
    match: ['show', 'redundancy'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const sso = device.haCore?.redundancySso;
      return {
        output: [
          `Redundant System Information :`,
          `  Configured Redundancy Mode = ${sso ? 'sso (Stateful Switchover)' : 'rpr'}`,
          `  Operating Redundancy Mode  = ${sso ? 'sso (Hitless Switchover Ready)' : 'Non-redundant'}`,
          `  OSPF NSF/Graceful Restart  = ${device.ospf?.nsfCisco ? 'Cisco NSF Enabled' : 'Disabled'}`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_mpls_ldp_neighbor',
    match: ['show', 'mpls', 'ldp', 'neighbor'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      if (!device.spCore?.mplsIp) return { output: '% MPLS LDP is not enabled.' };
      return {
        output: [
          `Peer LDP Ident: 10.255.0.2:0; Local LDP Ident (${device.spCore.ldpRouterIdIf ?? 'Loopback0'}): 10.255.0.1:0`,
          `  TCP connection: 10.255.0.2.646 - 10.255.0.1.51204`,
          `  State: Oper; Msgs sent/rcvd: 148/152; Downstream`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_mpls_forwarding',
    match: ['show', 'mpls', 'forwarding-table'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      if (!device.spCore?.mplsIp) return { output: '% MPLS forwarding is disabled.' };
      const srgbMin = device.spCore.srMpls?.srgbMin ?? 16000;
      const lines = [
        'Local      Outgoing   Prefix           Bytes Label   Outgoing   Next Hop',
        'Label      Label      or Tunnel Id     Switched      interface',
        `${srgbMin + 1}      Pop Label  10.255.0.2/32    24580         Gi0/0      172.16.1.2`,
      ];
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_sr_mpls_lb',
    match: ['show', 'segment-routing', 'mpls', 'lb'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const sr = device.spCore?.srMpls;
      if (!sr) return { output: '% Segment Routing MPLS is not configured.' };
      const lines = [
        `SRGB (Segment Routing Global Block): ${sr.srgbMin ?? 16000} - ${sr.srgbMax ?? 23999}`,
        'Prefix              SID Index   Global Label',
      ];
      for (const s of sr.prefixSids) {
        lines.push(`${s.prefix.padEnd(19)} ${String(s.index).padEnd(11)} ${(sr.srgbMin ?? 16000) + s.index}`);
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_bgp_vpnv4_summary',
    match: ['show', 'bgp', 'vpnv4', 'unicast', 'all', 'summary'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const bgp = device.bgp;
      if (!bgp?.vpnv4Af) return { output: '% BGP VPNv4 unicast address-family is not configured.' };
      const lines = [
        `MP-BGP VPNv4 Summary — Local AS ${bgp.asn}, Extended Communities: ${bgp.vpnv4Af.sendCommunityExtended ? 'Enabled' : 'Disabled'}`,
        'Neighbor        V    AS   State/PfxRcd',
      ];
      for (const n of bgp.neighbors) {
        const active = bgp.vpnv4Af.activatedNeighbors.includes(n.ip);
        lines.push(`${n.ip.padEnd(15)} 4 ${String(n.remoteAs).padStart(5)}  ${active ? 'Established (VPNv4 Labels: 4)' : 'Idle'}`);
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_ipv6_int_brief',
    match: ['show', 'ipv6', 'interface', 'brief'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const v6Ifs = Object.values(device.interfaces).filter((i) => i.ipv6Address);
      if (v6Ifs.length === 0) return { output: '% No IPv6 addresses configured.' };
      return {
        output: v6Ifs
          .map((i) => `${i.name.padEnd(22)} [${i.adminUp ? 'up/up' : 'administratively down/down'}]\n    ${i.ipv6Address}`)
          .join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_ipv6_ospf_neighbor',
    match: ['show', 'ipv6', 'ospf', 'neighbor'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, state, device) => {
      const o = device.ipv6Policy?.ospfv3;
      if (!o) return { output: '% OSPFv3 is not configured.' };
      const neighbors = state.links.flatMap((link) => {
        if (!link.up || (link.a !== device.id && link.b !== device.id)) return [];
        const onA = link.a === device.id;
        const local = device.interfaces[onA ? link.aIf : link.bIf];
        const peer = state.devices[onA ? link.b : link.a];
        const remote = peer?.interfaces[onA ? link.bIf : link.aIf];
        const peerOspf = peer?.ipv6Policy?.ospfv3;
        if (
          !local?.adminUp || !remote?.adminUp || !local.ipv6Address || !remote.ipv6Address ||
          !device.ipv6Policy?.unicastRouting || !peer.ipv6Policy?.unicastRouting ||
          local.ipv6OspfArea?.processId !== o.processId ||
          !peerOspf?.routerId || peerOspf.routerId === o.routerId ||
          remote.ipv6OspfArea?.processId !== peerOspf.processId ||
          local.ipv6OspfArea.area !== remote.ipv6OspfArea.area
        ) return [];
        return [`${peerOspf.routerId.padEnd(16)}  1   FULL            00:00:36    ${local.name}`];
      });
      return {
        output: [
          `OSPFv3 Router with ID (${o.routerId ?? 'unset'}) (Process ID ${o.processId})`,
          'Neighbor ID     Pri   State           Dead Time   Interface',
          ...neighbors,
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_ip_prefix_list',
    match: ['show', 'ip', 'prefix-list'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const lists = device.ipv6Policy?.prefixLists ?? {};
      const names = Object.keys(lists);
      if (names.length === 0) return { output: '% No IP prefix-lists configured.' };
      const lines: string[] = [];
      for (const name of names) {
        lines.push(`ip prefix-list ${name}: ${lists[name].length} entries`);
        for (const e of lists[name]) lines.push(`   seq ${e.seq} ${e.action} ${e.prefix}`);
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_route_map',
    match: ['show', 'route-map'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const rms = device.ipv6Policy?.routeMaps ?? {};
      const names = Object.keys(rms);
      if (names.length === 0) return { output: '% No route-maps configured.' };
      const lines: string[] = [];
      for (const name of names) {
        for (const c of rms[name]) {
          lines.push(`route-map ${name}, ${c.action}, sequence ${c.seq}`);
          lines.push(`  Match clauses: ${c.matchPrefixList ? `ip address prefix-lists: ${c.matchPrefixList}` : 'none'}`);
          lines.push(`  Set clauses: ${[c.setLocalPref !== undefined && `local-preference ${c.setLocalPref}`, c.setMetric !== undefined && `metric ${c.setMetric}`].filter(Boolean).join(', ') || 'none'}`);
        }
      }
      return { output: lines.join('\n') };
    },
  },
];
