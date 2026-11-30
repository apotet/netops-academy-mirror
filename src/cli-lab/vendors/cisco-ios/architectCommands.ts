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
  description: 'IPv4 prefix in CIDR notation (e.g. 10.40.0.0/24)',
  validate: (v) => {
    const [ip, len] = v.split('/');
    const n = Number(len);
    return isIpv4(ip ?? '') && /^\d+$/.test(len ?? '') && n >= 0 && n <= 32;
  },
};
const macArg: CommandArgument = {
  name: 'H.H.H',
  description: 'Cisco dotted MAC address (e.g. 0000.2222.3333)',
  validate: (v) => /^[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}$/i.test(v),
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

function ensureDcFabric(device: DeviceState) {
  if (!device.dcFabric) device.dcFabric = { features: [] };
  return device.dcFabric;
}

function ensureSdAccess(device: DeviceState) {
  if (!device.sdAccess) device.sdAccess = { sgtMaps: [], sgtPolicies: [] };
  return device.sdAccess;
}

function ensureSdWan(device: DeviceState) {
  if (!device.sdWan) device.sdWan = { slaClasses: {}, appRoutePolicies: [] };
  return device.sdWan;
}

function ensureNetDevOps(device: DeviceState) {
  if (!device.netDevOps) device.netDevOps = { telemetrySubscriptions: {} };
  return device.netDevOps;
}

const isNveInterface = (device: DeviceState): boolean =>
  Boolean(device.modeCtx.ifName?.toLowerCase().startsWith('nve'));

const isNexusCapable = (device: DeviceState): boolean =>
  Boolean(
    device.dcFabric ||
      /^(nx|dc|leaf|spine|nexus)/i.test(device.hostname) ||
      Object.keys(device.interfaces).some((i) => i.toLowerCase().startsWith('nve'))
  );

export const ciscoArchitectCommands: CommandSpec[] = [
  // ── 1. Data Center Fabric: Cisco Nexus vPC + VXLAN BGP EVPN + Multi-Site ────
  {
    id: 'cisco.nxos_feature',
    match: ['feature'],
    arguments: [
      [{ keyword: 'vpc', description: 'Enable Virtual Port Channel (vPC)' }],
      [{ keyword: 'nv-overlay', description: 'Enable VXLAN Network Virtualization Overlay' }],
      [{ keyword: 'bgp', description: 'Enable Border Gateway Protocol (BGP)' }],
      [{ keyword: 'vn-segment-vlan-based', description: 'Enable VLAN-to-VNI mapping' }],
    ],
    modes: ['config'],
    available: isNexusCapable,
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const feat = tokens[1].toLowerCase();
      const dc = ensureDcFabric(device);
      if (!dc.features.includes(feat)) dc.features = [...dc.features, feat];
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.nxos_nv_overlay_evpn',
    match: ['nv', 'overlay', 'evpn'],
    modes: ['config'],
    available: isNexusCapable,
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const dc = ensureDcFabric(device);
      dc.nvOverlayEvpn = true;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.nxos_vpc_domain',
    match: ['vpc', 'domain'],
    arguments: [[intRangeArg(1, 1000, 'vPC domain ID')]],
    modes: ['config'],
    available: isNexusCapable,
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const id = Number(tokens[2]);
      const dc = ensureDcFabric(device);
      dc.vpcDomain = { ...(dc.vpcDomain ?? { id }), id };
      device.modeCtx = { mode: 'config-vpc-domain', vpcDomainId: id };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.nxos_vpc_peer_keepalive',
    match: ['peer-keepalive', 'destination'],
    arguments: [[ipv4Arg]],
    modes: ['config-vpc-domain'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const dc = ensureDcFabric(device);
      const id = device.modeCtx.vpcDomainId ?? dc.vpcDomain?.id ?? 1;
      dc.vpcDomain = { ...(dc.vpcDomain ?? { id }), peerKeepaliveDst: tokens[2] };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.nxos_vpc_peer_gateway',
    match: ['peer-gateway'],
    modes: ['config-vpc-domain'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const dc = ensureDcFabric(device);
      const id = device.modeCtx.vpcDomainId ?? dc.vpcDomain?.id ?? 1;
      dc.vpcDomain = { ...(dc.vpcDomain ?? { id }), peerGateway: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.nxos_vpc_auto_recovery',
    match: ['auto-recovery'],
    modes: ['config-vpc-domain'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const dc = ensureDcFabric(device);
      const id = device.modeCtx.vpcDomainId ?? dc.vpcDomain?.id ?? 1;
      dc.vpcDomain = { ...(dc.vpcDomain ?? { id }), autoRecovery: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.nxos_vpc_fabric_peering',
    match: ['fabric-peering'],
    modes: ['config-vpc-domain'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const dc = ensureDcFabric(device);
      const id = device.modeCtx.vpcDomainId ?? dc.vpcDomain?.id ?? 1;
      dc.vpcDomain = { ...(dc.vpcDomain ?? { id }), fabricPeering: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.nxos_if_vpc_peer_link',
    match: ['vpc', 'peer-link'],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], vpcPeerLink: true },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.nxos_anycast_gw_mac',
    match: ['fabric', 'forwarding', 'anycast-gateway-mac'],
    arguments: [[macArg]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const dc = ensureDcFabric(device);
      dc.anycastGatewayMac = tokens[3].toLowerCase();
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.nxos_if_anycast_gw',
    match: ['fabric', 'forwarding', 'mode', 'anycast-gateway'],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], anycastGateway: true },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.nxos_vlan_vn_segment',
    match: ['vn-segment'],
    arguments: [[intRangeArg(4096, 16777214, 'VXLAN Network Identifier (VNI)')]],
    modes: ['config-vlan'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const vlanId = device.modeCtx.vlanId;
      if (vlanId == null || !device.vlans[vlanId]) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.vlans = {
        ...device.vlans,
        [vlanId]: { ...device.vlans[vlanId], vnSegment: Number(tokens[1]) },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.nxos_evpn_multisite_bgw',
    match: ['evpn', 'multisite', 'border-gateway'],
    arguments: [[intRangeArg(1, 65535, 'Multi-Site Site ID')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const dc = ensureDcFabric(device);
      dc.multisiteBorderGateway = Number(tokens[3]);
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.nxos_nve_host_reachability',
    match: ['host-reachability', 'protocol', 'bgp'],
    modes: ['config-if'],
    available: isNveInterface,
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const iface = device.interfaces[ifName];
      const nve = iface.nve ?? { vnis: {} };
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...iface, nve: { ...nve, hostReachabilityBgp: true } },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.nxos_nve_source_interface',
    match: ['source-interface'],
    arguments: [[anyTokenArg('IFACE', 'VTEP loopback interface (e.g. Loopback0)')]],
    modes: ['config-if'],
    available: isNveInterface,
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const iface = device.interfaces[ifName];
      const nve = iface.nve ?? { vnis: {} };
      const src = normalizeIfaceName(tokens[1]);
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...iface, nve: { ...nve, sourceInterface: src } },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.nxos_nve_member_vni',
    match: ['member', 'vni'],
    arguments: [
      [
        intRangeArg(4096, 16777214, 'VXLAN VNI'),
        { keyword: 'mcast-group', description: 'Underlay BUM multicast group' },
        ipv4Arg,
      ],
      [intRangeArg(4096, 16777214, 'VXLAN VNI')],
    ],
    modes: ['config-if'],
    available: isNveInterface,
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const iface = device.interfaces[ifName];
      const nve = iface.nve ?? { vnis: {} };
      const vni = Number(tokens[2]);
      const mcastGroup = tokens[3]?.toLowerCase() === 'mcast-group' ? tokens[4] : undefined;
      const existing = nve.vnis[vni] ?? {};
      device.interfaces = {
        ...device.interfaces,
        [ifName]: {
          ...iface,
          nve: {
            ...nve,
            vnis: { ...nve.vnis, [vni]: { ...existing, ...(mcastGroup ? { mcastGroup } : {}) } },
          },
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.nxos_nve_suppress_arp',
    match: ['suppress-arp'],
    modes: ['config-if'],
    available: isNveInterface,
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const iface = device.interfaces[ifName];
      const nve = iface.nve ?? { vnis: {} };
      const updatedVnis = Object.fromEntries(
        Object.entries(nve.vnis).map(([k, v]) => [k, { ...v, suppressArp: true }])
      );
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...iface, nve: { ...nve, vnis: updatedVnis } },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.nxos_nve_multisite_ir',
    match: ['multisite', 'ingress-replication'],
    modes: ['config-if'],
    available: isNveInterface,
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const iface = device.interfaces[ifName];
      const nve = iface.nve ?? { vnis: {} };
      const updatedVnis = Object.fromEntries(
        Object.entries(nve.vnis).map(([k, v]) => [k, { ...v, multisiteIngressReplication: true }])
      );
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...iface, nve: { ...nve, vnis: updatedVnis } },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.bgp_af_l2vpn_evpn',
    match: ['address-family', 'l2vpn', 'evpn'],
    modes: ['config-router'],
    available: (d) => d.modeCtx.bgpAsn !== undefined,
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      if (!device.bgp) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.bgp = {
        ...device.bgp,
        evpnAf: device.bgp.evpnAf ?? { activatedNeighbors: [] },
      };
      device.modeCtx = { mode: 'config-router-af', bgpAsn: device.bgp.asn, bgpAfKind: 'l2vpn-evpn' };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.bgp_evpn_neighbor_activate',
    match: ['neighbor'],
    arguments: [[ipv4Arg, { keyword: 'activate', description: 'Activate BGP EVPN peer' }]],
    modes: ['config-router-af'],
    available: (d) => d.modeCtx.bgpAfKind === 'l2vpn-evpn',
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      if (!device.bgp) return { output: ciscoIosProfile.messages.invalid, error: true };
      const ip = tokens[1];
      const evpnAf = device.bgp.evpnAf ?? { activatedNeighbors: [] };
      const activatedNeighbors = evpnAf.activatedNeighbors.includes(ip)
        ? evpnAf.activatedNeighbors
        : [...evpnAf.activatedNeighbors, ip];
      device.bgp = { ...device.bgp, evpnAf: { ...evpnAf, activatedNeighbors } };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.bgp_evpn_send_community',
    match: ['send-community', 'extended'],
    modes: ['config-router-af'],
    available: (d) => d.modeCtx.bgpAfKind === 'l2vpn-evpn',
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      if (!device.bgp) return { output: ciscoIosProfile.messages.invalid, error: true };
      const evpnAf = device.bgp.evpnAf ?? { activatedNeighbors: [] };
      device.bgp = { ...device.bgp, evpnAf: { ...evpnAf, sendCommunityExtended: true } };
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 2. Cisco SD-Access: LISP Control Plane + TrustSec SGT Matrix ────────────
  {
    id: 'cisco.router_lisp',
    match: ['router', 'lisp'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const sda = ensureSdAccess(device);
      sda.lisp = sda.lisp ?? {};
      device.modeCtx = { mode: 'config-lisp' };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.lisp_eid_table',
    match: ['eid-table', 'vrf'],
    arguments: [
      [
        wordArgument,
        { keyword: 'instance-id', description: 'LISP Instance ID (Virtual Network)' },
        intRangeArg(1, 16777214, 'LISP Instance ID'),
      ],
    ],
    modes: ['config-lisp'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const sda = ensureSdAccess(device);
      sda.lisp = { ...(sda.lisp ?? {}), vrfName: tokens[2], instanceId: Number(tokens[4]) };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.lisp_database_mapping',
    match: ['database-mapping'],
    arguments: [[cidrArg, { keyword: 'locator-set', description: 'RLOC locator set' }, wordArgument]],
    modes: ['config-lisp'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const sda = ensureSdAccess(device);
      sda.lisp = { ...(sda.lisp ?? {}), databaseMapping: tokens[1], locatorSet: tokens[3] };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.lisp_ipv4_map_server',
    match: ['ipv4', 'map-server'],
    arguments: [[ipv4Arg, { keyword: 'key', description: 'Authentication key' }, wordArgument]],
    modes: ['config-lisp'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const sda = ensureSdAccess(device);
      sda.lisp = { ...(sda.lisp ?? {}), mapServer: tokens[2] };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.lisp_ipv4_map_resolver',
    match: ['ipv4', 'map-resolver'],
    arguments: [[ipv4Arg]],
    modes: ['config-lisp'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const sda = ensureSdAccess(device);
      sda.lisp = { ...(sda.lisp ?? {}), mapResolver: tokens[2] };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.lisp_ipv4_itr',
    match: ['ipv4', 'itr'],
    modes: ['config-lisp'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const sda = ensureSdAccess(device);
      sda.lisp = { ...(sda.lisp ?? {}), itr: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.lisp_ipv4_etr',
    match: ['ipv4', 'etr'],
    modes: ['config-lisp'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const sda = ensureSdAccess(device);
      sda.lisp = { ...(sda.lisp ?? {}), etr: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.cts_enforcement',
    match: ['cts', 'role-based', 'enforcement'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const sda = ensureSdAccess(device);
      sda.ctsEnforcement = true;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.cts_sgt_map',
    match: ['cts', 'role-based', 'sgt-map'],
    arguments: [[cidrArg, { keyword: 'sgt', description: 'Security Group Tag' }, intRangeArg(2, 65519, 'SGT ID')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const sda = ensureSdAccess(device);
      const prefix = tokens[3];
      const sgt = Number(tokens[5]);
      const rest = sda.sgtMaps.filter((m) => m.prefix !== prefix);
      sda.sgtMaps = [...rest, { prefix, sgt }];
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.cts_permissions',
    match: ['cts', 'role-based', 'permissions', 'from'],
    arguments: [
      [
        intRangeArg(2, 65519, 'Source SGT'),
        { keyword: 'to', description: 'Destination SGT' },
        intRangeArg(2, 65519, 'Destination SGT'),
        wordArgument,
      ],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const sda = ensureSdAccess(device);
      const srcSgt = Number(tokens[4]);
      const dstSgt = Number(tokens[6]);
      const sgacl = tokens[7];
      const rest = sda.sgtPolicies.filter((p) => !(p.srcSgt === srcSgt && p.dstSgt === dstSgt));
      sda.sgtPolicies = [...rest, { srcSgt, dstSgt, sgacl }];
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_cts_manual',
    match: ['cts', 'manual'],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_cts_policy_static_sgt',
    match: ['policy', 'static', 'sgt'],
    arguments: [[intRangeArg(2, 65519, 'Static SGT ID'), { keyword: 'trusted', description: 'Trust inline SGT tags' }]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], ctsSgtStatic: Number(tokens[3]) },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 3. Cisco SD-WAN (cEdge, Controllers, AAR) & WAN Crypto (GETVPN / MACsec) ─
  {
    id: 'cisco.sdwan_system',
    match: ['system'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      ensureSdWan(device);
      device.modeCtx = { mode: 'config-system' };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.sdwan_system_ip',
    match: ['system-ip'],
    arguments: [[ipv4Arg]],
    modes: ['config-system'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const sw = ensureSdWan(device);
      sw.systemIp = tokens[1];
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.sdwan_site_id',
    match: ['site-id'],
    arguments: [[intRangeArg(1, 4294967295, 'SD-WAN Site ID')]],
    modes: ['config-system'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const sw = ensureSdWan(device);
      sw.siteId = Number(tokens[1]);
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.sdwan_org_name',
    match: ['organization-name'],
    arguments: [[wordArgument]],
    modes: ['config-system'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const sw = ensureSdWan(device);
      sw.orgName = tokens[1];
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.sdwan_vbond',
    match: ['vbond'],
    arguments: [[ipv4Arg]],
    modes: ['config-system'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const sw = ensureSdWan(device);
      sw.vbond = tokens[1];
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.sdwan_mode',
    match: ['sdwan'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      ensureSdWan(device);
      device.modeCtx = { mode: 'config-sdwan' };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.sdwan_sla_class',
    match: ['sla-class'],
    arguments: [
      [
        wordArgument,
        { keyword: 'latency', description: 'Max latency (ms)' },
        intRangeArg(1, 1000, 'Latency ms'),
        { keyword: 'jitter', description: 'Max jitter (ms)' },
        intRangeArg(1, 500, 'Jitter ms'),
        { keyword: 'loss', description: 'Max packet loss (%)' },
        intRangeArg(0, 100, 'Loss %'),
      ],
    ],
    modes: ['config-sdwan'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const sw = ensureSdWan(device);
      const name = tokens[1];
      sw.slaClasses = {
        ...sw.slaClasses,
        [name]: { name, latency: Number(tokens[3]), jitter: Number(tokens[5]), loss: Number(tokens[7]) },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.sdwan_app_route_policy',
    match: ['app-route-policy'],
    arguments: [
      [
        wordArgument,
        { keyword: 'sla-class', description: 'Reference SLA class' },
        wordArgument,
        { keyword: 'preferred-color', description: 'Primary WAN transport color' },
        wordArgument,
        { keyword: 'backup-color', description: 'Fallback WAN transport color' },
        wordArgument,
      ],
    ],
    modes: ['config-sdwan'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const sw = ensureSdWan(device);
      const name = tokens[1];
      const rest = sw.appRoutePolicies.filter((p) => p.name !== name);
      sw.appRoutePolicies = [
        ...rest,
        { name, slaClass: tokens[3], preferredColor: tokens[5], backupColor: tokens[7] },
      ];
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_tunnel_color',
    match: ['tunnel-interface', 'color'],
    arguments: [
      [{ keyword: 'mpls', description: 'MPLS private WAN transport' }],
      [{ keyword: 'biz-internet', description: 'Business Internet WAN transport' }],
      [{ keyword: 'lte', description: 'LTE cellular backup transport' }],
    ],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], sdwanColor: tokens[2].toLowerCase() },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.crypto_gdoi_group',
    match: ['crypto', 'gdoi', 'group'],
    arguments: [[wordArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const sw = ensureSdWan(device);
      const name = tokens[3];
      sw.gdoiGroup = { ...(sw.gdoiGroup ?? { name }), name };
      device.modeCtx = { mode: 'config-gdoi', gdoiGroupName: name };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.gdoi_identity_number',
    match: ['identity', 'number'],
    arguments: [[intRangeArg(1, 65535, 'GETVPN Group Identity Number')]],
    modes: ['config-gdoi'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const sw = ensureSdWan(device);
      const name = device.modeCtx.gdoiGroupName ?? sw.gdoiGroup?.name ?? 'GDOI';
      sw.gdoiGroup = { ...(sw.gdoiGroup ?? { name }), identityNumber: Number(tokens[2]) };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.gdoi_server_address',
    match: ['server', 'address', 'ipv4'],
    arguments: [[ipv4Arg]],
    modes: ['config-gdoi'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const sw = ensureSdWan(device);
      const name = device.modeCtx.gdoiGroupName ?? sw.gdoiGroup?.name ?? 'GDOI';
      sw.gdoiGroup = { ...(sw.gdoiGroup ?? { name }), keyServerIp: tokens[3] };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_crypto_map',
    match: ['crypto', 'map'],
    arguments: [[wordArgument]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], cryptoMap: tokens[2] },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 4. NetDevOps / IaC: NETCONF / RESTCONF / YANG + Streaming Telemetry ─────
  {
    id: 'cisco.netconf_yang',
    match: ['netconf-yang'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const nd = ensureNetDevOps(device);
      nd.netconfYang = true;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.restconf',
    match: ['restconf'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const nd = ensureNetDevOps(device);
      nd.restconf = true;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ip_http_secure_server',
    match: ['ip', 'http', 'secure-server'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const nd = ensureNetDevOps(device);
      nd.httpSecureServer = true;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.telemetry_subscription',
    match: ['telemetry', 'ietf', 'subscription'],
    arguments: [[intRangeArg(1, 2147483647, 'MDT Subscription ID')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const nd = ensureNetDevOps(device);
      const id = Number(tokens[3]);
      nd.telemetrySubscriptions = {
        ...nd.telemetrySubscriptions,
        [id]: nd.telemetrySubscriptions[id] ?? { id },
      };
      device.modeCtx = { mode: 'config-mdt-subs', mdtSubId: id };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.mdt_encoding',
    match: ['encoding'],
    arguments: [
      [{ keyword: 'encode-kvgpb', description: 'Key-Value Google Protocol Buffers (gRPC)' }],
      [{ keyword: 'encode-xml', description: 'XML encoding' }],
    ],
    modes: ['config-mdt-subs'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const id = device.modeCtx.mdtSubId;
      if (id == null || !device.netDevOps?.telemetrySubscriptions[id]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const cur = device.netDevOps.telemetrySubscriptions[id];
      device.netDevOps.telemetrySubscriptions = {
        ...device.netDevOps.telemetrySubscriptions,
        [id]: { ...cur, encoding: tokens[1] },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.mdt_filter_xpath',
    match: ['filter', 'xpath'],
    arguments: [[anyTokenArg('XPATH', 'YANG XPath expression (e.g. /interfaces-ios-xe-oper:interfaces/interface/statistics)')]],
    modes: ['config-mdt-subs'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const id = device.modeCtx.mdtSubId;
      if (id == null || !device.netDevOps?.telemetrySubscriptions[id]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const cur = device.netDevOps.telemetrySubscriptions[id];
      device.netDevOps.telemetrySubscriptions = {
        ...device.netDevOps.telemetrySubscriptions,
        [id]: { ...cur, filterXpath: tokens[2] },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.mdt_stream',
    match: ['stream'],
    arguments: [
      [{ keyword: 'yang-push', description: 'YANG-Push operational telemetry stream' }],
      [{ keyword: 'yang-notif-native', description: 'Native YANG notification stream' }],
    ],
    modes: ['config-mdt-subs'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const id = device.modeCtx.mdtSubId;
      if (id == null || !device.netDevOps?.telemetrySubscriptions[id]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const cur = device.netDevOps.telemetrySubscriptions[id];
      device.netDevOps.telemetrySubscriptions = {
        ...device.netDevOps.telemetrySubscriptions,
        [id]: { ...cur, stream: tokens[1] },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.mdt_update_policy',
    match: ['update-policy', 'periodic'],
    arguments: [[intRangeArg(100, 360000, 'Sampling interval in centiseconds (e.g. 500 = 5 sec)')]],
    modes: ['config-mdt-subs'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const id = device.modeCtx.mdtSubId;
      if (id == null || !device.netDevOps?.telemetrySubscriptions[id]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const cur = device.netDevOps.telemetrySubscriptions[id];
      device.netDevOps.telemetrySubscriptions = {
        ...device.netDevOps.telemetrySubscriptions,
        [id]: { ...cur, periodCsec: Number(tokens[2]) },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.mdt_receiver',
    match: ['receiver', 'ip', 'address'],
    arguments: [
      [
        ipv4Arg,
        intRangeArg(1, 65535, 'Collector TCP port (e.g. 57500)'),
        { keyword: 'protocol', description: 'Transport protocol' },
        { keyword: 'grpc-tcp', description: 'gRPC Dial-Out over TCP' },
      ],
    ],
    modes: ['config-mdt-subs'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const id = device.modeCtx.mdtSubId;
      if (id == null || !device.netDevOps?.telemetrySubscriptions[id]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const cur = device.netDevOps.telemetrySubscriptions[id];
      device.netDevOps.telemetrySubscriptions = {
        ...device.netDevOps.telemetrySubscriptions,
        [id]: { ...cur, receiverIp: tokens[3], receiverPort: Number(tokens[4]), protocol: tokens[6] },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.archive',
    match: ['archive'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      ensureNetDevOps(device);
      device.modeCtx = { mode: 'config-archive' };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.archive_path',
    match: ['path'],
    arguments: [[anyTokenArg('URL', 'Backup archive path (e.g. flash:iac-backup)')]],
    modes: ['config-archive'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const nd = ensureNetDevOps(device);
      nd.archivePath = tokens[1];
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.archive_maximum',
    match: ['maximum'],
    arguments: [[intRangeArg(1, 14, 'Max saved rollback revisions')]],
    modes: ['config-archive'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const nd = ensureNetDevOps(device);
      nd.archiveMax = Number(tokens[1]);
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 5. Level 5 Architect Show Diagnostics (13 authentic outputs) ────────────
  {
    id: 'cisco.show_vpc',
    match: ['show', 'vpc'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const v = device.dcFabric?.vpcDomain;
      if (!v) return { output: '% vPC domain is not configured.' };
      const peerLink = Object.values(device.interfaces).find((i) => i.vpcPeerLink);
      return {
        output: [
          `vPC domain id                     : ${v.id}`,
          `Peer status                       : peer adjacency formed ok`,
          `vPC keep-alive status             : peer is alive (${v.peerKeepaliveDst ?? 'unset'})`,
          `Configuration consistency status  : success`,
          `Peer-gateway                      : ${v.peerGateway ? 'Enabled' : 'Disabled'}`,
          `Auto-recovery                     : ${v.autoRecovery ? 'Enabled' : 'Disabled'}`,
          `vPC Fabric Peering                : ${v.fabricPeering ? 'Active (Virtual Peer-Link)' : 'Classic'}`,
          `vPC Peer-link                     : ${peerLink ? `${peerLink.name} (Up)` : 'Not configured'}`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_nve_vni',
    match: ['show', 'nve', 'vni'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const nve = device.interfaces['nve1']?.nve;
      if (!nve || Object.keys(nve.vnis).length === 0) {
        return { output: '% No VXLAN VNIs configured on interface nve1.' };
      }
      const lines = [
        'Interface VNI      Multicast-group   State Mode  ARP-Suppress Multi-Site',
        '--------- -------- ----------------- ----- ----- ------------ ----------',
      ];
      for (const [vni, cfg] of Object.entries(nve.vnis)) {
        lines.push(
          `nve1      ${vni.padEnd(8)} ${(cfg.mcastGroup ?? 'IngressRepl').padEnd(17)} Up    ${nve.hostReachabilityBgp ? 'CP   ' : 'DP   '} ${(cfg.suppressArp ? 'Enabled' : 'Disabled').padEnd(12)} ${cfg.multisiteIngressReplication ? 'BGW-IR' : 'Local'}`
        );
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_bgp_evpn_summary',
    match: ['show', 'bgp', 'l2vpn', 'evpn', 'summary'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const bgp = device.bgp;
      if (!bgp?.evpnAf) return { output: '% BGP L2VPN EVPN address-family is not configured.' };
      const lines = [
        `BGP L2VPN EVPN Summary — Local AS ${bgp.asn}, Extended Communities: ${bgp.evpnAf.sendCommunityExtended ? 'Enabled' : 'Disabled'}`,
        'Neighbor        V    AS   State/PfxRcd',
      ];
      for (const n of bgp.neighbors) {
        const active = bgp.evpnAf.activatedNeighbors.includes(n.ip);
        lines.push(`${n.ip.padEnd(15)} 4 ${String(n.remoteAs).padStart(5)}  ${active ? 'Established (EVPN Type-2/5)' : 'Idle (Not Activated)'}`);
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_lisp_site',
    match: ['show', 'lisp', 'site'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const l = device.sdAccess?.lisp;
      if (!l) return { output: '% LISP Control Plane is not configured.' };
      return {
        output: [
          `LISP Fabric Edge/Border Status:`,
          `  Virtual Network (VRF) : ${l.vrfName ?? 'default'} (Instance-ID ${l.instanceId ?? '-'})`,
          `  EID Database Mapping  : ${l.databaseMapping ?? 'unset'} -> ${l.locatorSet ?? 'RLOC_FABRIC'}`,
          `  Map-Server / Resolver : ${l.mapServer ?? 'unset'} / ${l.mapResolver ?? 'unset'}`,
          `  Roles                 : ${l.itr ? 'ITR ' : ''}${l.etr ? 'ETR' : ''} (Registered: Yes)`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_cts_sgt_map',
    match: ['show', 'cts', 'role-based', 'sgt-map', 'all'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const maps = device.sdAccess?.sgtMaps ?? [];
      if (maps.length === 0) return { output: '% No TrustSec IP-to-SGT bindings configured.' };
      const lines = ['Active IPv4-SGT Bindings Information', 'IP Address          SGT     Source', '-------------------------------------'];
      for (const m of maps) lines.push(`${m.prefix.padEnd(19)} ${String(m.sgt).padEnd(7)} CLI`);
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_cts_permissions',
    match: ['show', 'cts', 'role-based', 'permissions'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const sda = device.sdAccess;
      if (!sda?.ctsEnforcement && !(sda?.sgtPolicies.length)) {
        return { output: '% TrustSec role-based enforcement is disabled.' };
      }
      const lines = [`TrustSec Role-Based Enforcement: ${sda.ctsEnforcement ? 'ENABLED' : 'DISABLED'}`];
      for (const p of sda.sgtPolicies) {
        lines.push(`IPv4 Role-based permissions from group ${p.srcSgt} to group ${p.dstSgt}: ${p.sgacl}`);
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_sdwan_control',
    match: ['show', 'sdwan', 'control', 'connections'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const sw = device.sdWan;
      if (!sw?.systemIp) return { output: '% SD-WAN system identity is not configured.' };
      const colors = Object.values(device.interfaces)
        .filter((i) => i.sdwanColor)
        .map((i) => `${i.name}(${i.sdwanColor})`)
        .join(', ');
      return {
        output: [
          `cEdge System-IP: ${sw.systemIp} | Site-ID: ${sw.siteId ?? '-'} | Org: ${sw.orgName ?? '-'}`,
          'PEER TYPE  PEER SYSTEM IP  PUBLIC IP       STATE  TRANSPORT',
          `vbond      ${(sw.vbond ?? '-').padEnd(15)} ${(sw.vbond ?? '-').padEnd(15)} up     ${colors || 'default'}`,
          `vsmart     10.255.20.254   ${(sw.vbond ?? '-').padEnd(15)} up     dtls/omp`,
          `vmanage    10.255.20.253   ${(sw.vbond ?? '-').padEnd(15)} up     dtls/netconf`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_sdwan_app_route',
    match: ['show', 'sdwan', 'policy', 'app-route'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const sw = device.sdWan;
      if (!sw || sw.appRoutePolicies.length === 0) return { output: '% No SD-WAN App-Route policies configured.' };
      const lines = ['SD-WAN Application-Aware Routing (AAR) Policies:'];
      for (const pol of sw.appRoutePolicies) {
        const sla = sw.slaClasses[pol.slaClass];
        lines.push(
          `  Policy ${pol.name}: SLA=${pol.slaClass}${sla ? ` (lat<=${sla.latency}ms, jit<=${sla.jitter}ms, loss<=${sla.loss}%)` : ''} -> Preferred: ${pol.preferredColor}, Backup: ${pol.backupColor ?? 'none'}`
        );
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_crypto_gdoi',
    match: ['show', 'crypto', 'gdoi'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const g = device.sdWan?.gdoiGroup;
      if (!g) return { output: '% No GETVPN GDOI groups configured.' };
      return {
        output: [
          `GROUP INFORMATION`,
          `  Group Name               : ${g.name}`,
          `  Group Identity           : ${g.identityNumber ?? '-'}`,
          `  Key Server               : ${g.keyServerIp ?? 'unset'} (Registered, KEK/TEK Active)`,
          `  Encryption               : AES-GCM-256 (MPLS Group Mesh, Zero Tunnel Overhead)`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_macsec_interface',
    match: ['show', 'macsec', 'interface'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const secured = Object.values(device.interfaces).filter((i) => i.macsec || i.macsecNetworkLink);
      if (secured.length === 0) return { output: '% No interfaces have MACsec (802.1AE) enabled.' };
      const lines = ['Interface                Mode             Cipher Suite      Status'];
      for (const i of secured) {
        lines.push(
          `${i.name.padEnd(24)} ${(i.macsecNetworkLink ? 'WAN network-link' : 'LAN hop-by-hop').padEnd(16)} GCM-AES-XPN-256   Secured (Line Rate)`
        );
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_netconf_datastores',
    match: ['show', 'netconf-yang', 'datastores'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const nd = device.netDevOps;
      if (!nd?.netconfYang) return { output: '% netconf-yang is not enabled.' };
      return {
        output: [
          'NETCONF-YANG Service: Running (TCP/830 SSH)',
          `RESTCONF Service    : ${nd.restconf && nd.httpSecureServer ? 'Running (HTTPS/443)' : 'Disabled'}`,
          'Datastores          : running, candidate, operational (Cisco-IOS-XE-native, openconfig-interfaces)',
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_telemetry_subscriptions',
    match: ['show', 'telemetry', 'ietf', 'subscription', 'all'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const subs = Object.values(device.netDevOps?.telemetrySubscriptions ?? {});
      if (subs.length === 0) return { output: '% No Model-Driven Telemetry subscriptions configured.' };
      const lines = ['ID   State  Stream     Encoding     Period(cs) Receiver'];
      for (const s of subs) {
        lines.push(
          `${String(s.id).padEnd(4)} Valid  ${(s.stream ?? '-').padEnd(10)} ${(s.encoding ?? '-').padEnd(12)} ${String(s.periodCsec ?? '-').padEnd(10)} ${s.receiverIp ? `${s.receiverIp}:${s.receiverPort ?? 57500} (${s.protocol ?? 'grpc-tcp'})` : 'unset'}`
        );
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_archive',
    match: ['show', 'archive'],
    modes: ['privileged'],
    minPrivilege: 1,
    handler: (_tokens, _state, device) => {
      const nd = device.netDevOps;
      if (!nd?.archivePath) return { output: '% Configuration archive is not configured.' };
      return {
        output: [
          `Archive Path : ${nd.archivePath}`,
          `Max Revisions: ${nd.archiveMax ?? 10} (Rollback / IaC GitOps Ready)`,
        ].join('\n'),
      };
    },
  },
];
