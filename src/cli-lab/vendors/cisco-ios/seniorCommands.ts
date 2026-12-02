import { CommandArgument, CommandSpec, DeviceState, NetworkState } from '../../engine/types';
import { ciscoIosProfile } from './profile';
import { wordArgument } from './arguments';

function commitDevice(state: NetworkState, device: DeviceState): NetworkState {
  return {
    ...state,
    devices: {
      ...state.devices,
      [device.id]: { ...device },
    },
  };
}

function isIpv4(value: string): boolean {
  const parts = value.split('.');
  return parts.length === 4 && parts.every((p) => /^\d+$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

const ipv4Arg: CommandArgument = {
  name: 'A.B.C.D',
  description: 'IPv4 address',
  validate: (v) => isIpv4(v),
};

const intRangeArg = (min: number, max: number, description: string): CommandArgument => ({
  name: `<${min}-${max}>`,
  description,
  validate: (v) => /^\d+$/.test(v) && Number(v) >= min && Number(v) <= max,
});

const freeTextArg: CommandArgument = {
  name: 'LINE',
  description: 'Free-text argument',
  validate: (v) => v.trim().length > 0,
  rest: true,
};

const rdArg: CommandArgument = {
  name: 'ASN:nn',
  description: 'Route Distinguisher (e.g. 65001:10)',
  validate: (v) => /^\d+:\d+$/.test(v),
};

const dscpValues = new Set(['ef', 'af41', 'af42', 'af31', 'af21', 'af11', 'cs3', 'cs6', 'default']);
const dscpArg: CommandArgument = {
  name: 'DSCP',
  description: 'DSCP value (ef, af41, af31, cs3, default)',
  validate: (v) => dscpValues.has(v.toLowerCase()),
};

export const ciscoSeniorCommands: CommandSpec[] = [
  // ── 1. AAA / TACACS+ / NAC 802.1X / EEM ─────────────────────────────────────
  {
    id: 'cisco.aaa_new_model',
    match: ['aaa', 'new-model'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      device.aaa = { ...device.aaa, newModel: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.tacacs_server',
    match: ['tacacs', 'server'],
    arguments: [[wordArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[2];
      const existing = device.aaa?.tacacsServer;
      device.aaa = {
        ...device.aaa,
        tacacsServer: existing?.name === name ? existing : { name },
      };
      device.modeCtx = { mode: 'config-tacacs', tacacsServerName: name };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.tacacs_address_ipv4',
    match: ['address', 'ipv4'],
    arguments: [[ipv4Arg]],
    modes: ['config-tacacs'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.tacacsServerName ?? 'ISE-TACACS';
      device.aaa = {
        ...device.aaa,
        tacacsServer: { ...(device.aaa?.tacacsServer ?? { name }), name, address: tokens[2] },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.tacacs_key',
    match: ['key'],
    arguments: [[wordArgument]],
    modes: ['config-tacacs'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.tacacsServerName ?? 'ISE-TACACS';
      device.aaa = {
        ...device.aaa,
        tacacsServer: { ...(device.aaa?.tacacsServer ?? { name }), name, key: tokens[1] },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.aaa_auth_login',
    match: ['aaa', 'authentication', 'login', 'default', 'group', 'tacacs+', 'local'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      device.aaa = { ...device.aaa, authLoginTacacs: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.aaa_authz_exec',
    match: ['aaa', 'authorization', 'exec', 'default', 'group', 'tacacs+', 'local'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      device.aaa = { ...device.aaa, authzExecTacacs: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.aaa_accounting_cmds',
    match: ['aaa', 'accounting', 'commands', '15', 'default', 'start-stop', 'group', 'tacacs+'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      device.aaa = { ...device.aaa, accountingCommands15: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.dot1x_system_auth',
    match: ['dot1x', 'system-auth-control'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      device.dot1xSystemAuth = true;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.auth_port_control',
    match: ['authentication', 'port-control'],
    arguments: [[{ keyword: 'auto', description: 'Enable 802.1X authentication' }], [{ keyword: 'force-authorized', description: 'Force port authorized' }]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const cur = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...cur, dot1x: { ...cur.dot1x, portControl: tokens[2] as 'auto' | 'force-authorized' } },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.auth_host_mode',
    match: ['authentication', 'host-mode'],
    arguments: [
      [{ keyword: 'multi-domain', description: 'Allow 1 PC (data) + 1 IP Phone (voice)' }],
      [{ keyword: 'multi-auth', description: 'Authenticate multiple hosts independently' }],
      [{ keyword: 'single-host', description: 'Single authenticated host per port' }],
    ],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const cur = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...cur, dot1x: { ...cur.dot1x, hostMode: tokens[2] as 'multi-domain' | 'multi-auth' | 'single-host' } },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.auth_closed',
    match: ['authentication', 'closed'],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const cur = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...cur, dot1x: { ...cur.dot1x, accessMode: 'closed' } },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.auth_open',
    match: ['authentication', 'open'],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const cur = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...cur, dot1x: { ...cur.dot1x, accessMode: 'monitor' } },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.dot1x_pae_authenticator',
    match: ['dot1x', 'pae', 'authenticator'],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const cur = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...cur, dot1x: { ...cur.dot1x, paeAuthenticator: true } },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.mab',
    match: ['mab'],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const cur = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...cur, dot1x: { ...cur.dot1x, mab: true } },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.eem_applet',
    match: ['event', 'manager', 'applet'],
    arguments: [[wordArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[3];
      const existing = device.eemApplets?.[name] ?? { name, actions: [] };
      device.eemApplets = { ...(device.eemApplets ?? {}), [name]: existing };
      device.modeCtx = { mode: 'config-applet', appletName: name };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.eem_event_syslog',
    match: ['event', 'syslog', 'pattern'],
    arguments: [[freeTextArg]],
    modes: ['config-applet'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.appletName;
      if (!name || !device.eemApplets?.[name]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const pat = tokens.slice(3).join(' ').replace(/^"|"$/g, '');
      device.eemApplets = {
        ...device.eemApplets,
        [name]: { ...device.eemApplets[name], syslogPattern: pat },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.eem_action',
    match: ['action'],
    arguments: [[wordArgument, { keyword: 'syslog', description: 'Emit syslog message' }, { keyword: 'msg', description: 'Message text' }, freeTextArg], [wordArgument, { keyword: 'cli', description: 'Run CLI command' }, { keyword: 'command', description: 'Command string' }, freeTextArg]],
    modes: ['config-applet'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.appletName;
      if (!name || !device.eemApplets?.[name]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const line = tokens.join(' ');
      const cur = device.eemApplets[name];
      const actions = cur.actions.includes(line) ? cur.actions : [...cur.actions, line];
      device.eemApplets = { ...device.eemApplets, [name]: { ...cur, actions } };
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 2. VRF-Lite, BGP & Corporate Multicast (PIM-SM + IGMP Snooping) ─────────
  {
    id: 'cisco.vrf_definition',
    match: ['vrf', 'definition'],
    arguments: [[wordArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const vrfName = tokens[2];
      const existing = device.vrfs?.[vrfName] ?? { name: vrfName };
      device.vrfs = { ...(device.vrfs ?? {}), [vrfName]: existing };
      device.modeCtx = { mode: 'config-vrf', vrfName };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.vrf_rd',
    match: ['rd'],
    arguments: [[rdArg]],
    modes: ['config-vrf'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const vrfName = device.modeCtx.vrfName;
      if (!vrfName || !device.vrfs?.[vrfName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.vrfs = { ...device.vrfs, [vrfName]: { ...device.vrfs[vrfName], rd: tokens[1] } };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.vrf_address_family_ipv4',
    match: ['address-family', 'ipv4'],
    modes: ['config-vrf'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const vrfName = device.modeCtx.vrfName;
      if (!vrfName || !device.vrfs?.[vrfName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.vrfs = { ...device.vrfs, [vrfName]: { ...device.vrfs[vrfName], ipv4Af: true } };
      device.modeCtx = { mode: 'config-vrf-af', vrfName };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.vrf_rt',
    match: ['route-target'],
    arguments: [
      [{ keyword: 'import', description: 'Import route-target' }, rdArg],
      [{ keyword: 'export', description: 'Export route-target' }, rdArg],
    ],
    modes: ['config-vrf', 'config-vrf-af'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const vrfName = device.modeCtx.vrfName;
      if (!vrfName || !device.vrfs?.[vrfName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const cur = device.vrfs[vrfName];
      const dir = tokens[1];
      const rt = tokens[2];
      const next =
        dir === 'import'
          ? { ...cur, routeTargetImport: Array.from(new Set([...(cur.routeTargetImport ?? []), rt])) }
          : { ...cur, routeTargetExport: Array.from(new Set([...(cur.routeTargetExport ?? []), rt])) };
      device.vrfs = { ...device.vrfs, [vrfName]: next };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.no_vrf_rt',
    match: ['no', 'route-target'],
    arguments: [
      [{ keyword: 'import', description: 'Import route-target' }, rdArg],
      [{ keyword: 'export', description: 'Export route-target' }, rdArg],
    ],
    modes: ['config-vrf', 'config-vrf-af'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const vrfName = device.modeCtx.vrfName;
      const vrf = vrfName ? device.vrfs?.[vrfName] : undefined;
      if (!vrf) return { output: ciscoIosProfile.messages.invalid, error: true };
      const key = tokens[2] === 'import' ? 'routeTargetImport' : 'routeTargetExport';
      vrf[key] = (vrf[key] ?? []).filter((target) => target !== tokens[3]);
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.exit_address_family',
    match: ['exit-address-family'],
    modes: ['config-vrf-af', 'config-router-af'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      if (device.modeCtx.mode === 'config-vrf-af') {
        device.modeCtx = { mode: 'config-vrf', vrfName: device.modeCtx.vrfName };
      } else {
        device.modeCtx = { mode: 'config-router', bgpAsn: device.modeCtx.bgpAsn };
      }
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.vrf_forwarding',
    match: ['vrf', 'forwarding'],
    arguments: [[wordArgument]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      const vrfName = tokens[2];
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      if (!device.vrfs?.[vrfName]) {
        return { output: `% VRF ${vrfName} not configured. Create it via "vrf definition ${vrfName}".`, error: true };
      }
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], vrfForwarding: vrfName },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.router_bgp',
    match: ['router', 'bgp'],
    arguments: [[intRangeArg(1, 65535, 'BGP Autonomous System Number')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const asn = Number(tokens[2]);
      device.bgp =
        device.bgp?.asn === asn
          ? device.bgp
          : { asn, neighbors: [], vrfFamilies: {} };
      device.modeCtx = { mode: 'config-router', bgpAsn: asn };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.bgp_neighbor_remote_as',
    match: ['neighbor'],
    arguments: [
      [ipv4Arg, { keyword: 'remote-as', description: 'Specify peer AS number' }, intRangeArg(1, 65535, 'Remote AS')],
      [
        ipv4Arg,
        { keyword: 'route-map', description: 'Apply route-map policy to BGP neighbor' },
        wordArgument,
        { keyword: 'in', description: 'Inbound route-map policy' },
      ],
      [
        ipv4Arg,
        { keyword: 'route-map', description: 'Apply route-map policy to BGP neighbor' },
        wordArgument,
        { keyword: 'out', description: 'Outbound route-map policy' },
      ],
    ],
    modes: ['config-router', 'config-router-af'],
    available: (d) => d.modeCtx.bgpAsn !== undefined,
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      if (!device.bgp) return { output: '% Enter router bgp <asn> first.', error: true };
      const ip = tokens[1];
      const kw = tokens[2].toLowerCase();
      if (kw === 'remote-as') {
        const remoteAs = Number(tokens[3]);
        const existing = device.bgp.neighbors.find((n) => n.ip === ip);
        const filtered = device.bgp.neighbors.filter((n) => n.ip !== ip);
        device.bgp = { ...device.bgp, neighbors: [...filtered, { ...(existing ?? { ip, remoteAs }), ip, remoteAs }] };
        return { output: '', state: commitDevice(state, device) };
      }
      if (kw === 'route-map') {
        const rmName = tokens[3];
        const dir = tokens[4].toLowerCase();
        const existing = device.bgp.neighbors.find((n) => n.ip === ip) ?? { ip, remoteAs: device.bgp.asn };
        const filtered = device.bgp.neighbors.filter((n) => n.ip !== ip);
        const updated = dir === 'out' ? { ...existing, routeMapOut: rmName } : { ...existing, routeMapIn: rmName };
        device.bgp = { ...device.bgp, neighbors: [...filtered, updated] };
        return { output: '', state: commitDevice(state, device) };
      }
      return { output: ciscoIosProfile.messages.invalid, error: true };
    },
  },
  {
    id: 'cisco.bgp_af_ipv4_vrf',
    match: ['address-family', 'ipv4', 'vrf'],
    arguments: [[wordArgument]],
    modes: ['config-router'],
    available: (d) => d.modeCtx.bgpAsn !== undefined,
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      if (!device.bgp) return { output: '% Enter router bgp <asn> first.', error: true };
      const vrfName = tokens[3];
      device.bgp = {
        ...device.bgp,
        vrfFamilies: {
          ...device.bgp.vrfFamilies,
          [vrfName]: device.bgp.vrfFamilies[vrfName] ?? {},
        },
      };
      device.modeCtx = { mode: 'config-router-af', bgpAsn: device.bgp.asn, bgpVrfName: vrfName };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.bgp_redistribute_connected',
    match: ['redistribute', 'connected'],
    modes: ['config-router-af'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const vrfName = device.modeCtx.bgpVrfName;
      if (!device.bgp || !vrfName) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.bgp = {
        ...device.bgp,
        vrfFamilies: {
          ...device.bgp.vrfFamilies,
          [vrfName]: { ...(device.bgp.vrfFamilies[vrfName] ?? {}), redistributeConnected: true },
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ip_multicast_routing',
    match: ['ip', 'multicast-routing'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      device.multicast = { ...(device.multicast ?? {}), routing: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ip_igmp_snooping',
    match: ['ip', 'igmp', 'snooping'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      device.multicast = { ...(device.multicast ?? {}), igmpSnooping: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ip_pim_rp_address',
    match: ['ip', 'pim', 'rp-address'],
    arguments: [[ipv4Arg]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      device.multicast = { ...(device.multicast ?? {}), rpAddress: tokens[3] };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_ip_pim_sparse',
    match: ['ip', 'pim', 'sparse-mode'],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], pimMode: 'sparse-mode' },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 3. Enterprise QoS (Class-Map, Policy-Map, LLQ, WRED, Queue-Limit) ───────
  {
    id: 'cisco.mls_qos',
    match: ['mls', 'qos'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      device.qos = { classMaps: {}, policyMaps: {}, ...(device.qos ?? {}), mlsQos: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.class_map',
    match: ['class-map', 'match-any'],
    arguments: [[wordArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[2];
      const qos = device.qos ?? { classMaps: {}, policyMaps: {} };
      const existing = qos.classMaps[name] ?? { name, matchDscp: [] };
      device.qos = { ...qos, classMaps: { ...qos.classMaps, [name]: existing } };
      device.modeCtx = { mode: 'config-cmap', classMapName: name };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.match_dscp',
    match: ['match', 'dscp'],
    arguments: [[dscpArg]],
    modes: ['config-cmap'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.classMapName;
      if (!name || !device.qos?.classMaps[name]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const cur = device.qos.classMaps[name];
      const dscp = tokens[2].toLowerCase();
      const matchDscp = cur.matchDscp.includes(dscp) ? cur.matchDscp : [...cur.matchDscp, dscp];
      device.qos = { ...device.qos, classMaps: { ...device.qos.classMaps, [name]: { ...cur, matchDscp } } };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.policy_map',
    match: ['policy-map'],
    arguments: [[wordArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[1];
      const qos = device.qos ?? { classMaps: {}, policyMaps: {} };
      const existing = qos.policyMaps[name] ?? { name, classes: {} };
      device.qos = { ...qos, policyMaps: { ...qos.policyMaps, [name]: existing } };
      device.modeCtx = { mode: 'config-pmap', policyMapName: name };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.policy_class',
    match: ['class'],
    arguments: [[wordArgument]],
    modes: ['config-pmap', 'config-pmap-c'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const pmapName = device.modeCtx.policyMapName;
      if (!pmapName || !device.qos?.policyMaps[pmapName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const clsName = tokens[1];
      const pmap = device.qos.policyMaps[pmapName];
      const existing = pmap.classes[clsName] ?? {};
      device.qos = {
        ...device.qos,
        policyMaps: {
          ...device.qos.policyMaps,
          [pmapName]: { ...pmap, classes: { ...pmap.classes, [clsName]: existing } },
        },
      };
      device.modeCtx = { mode: 'config-pmap-c', policyMapName: pmapName, policyClassName: clsName };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.qos_priority_percent',
    match: ['priority', 'percent'],
    arguments: [[intRangeArg(1, 100, 'Strict LLQ priority percentage')]],
    modes: ['config-pmap-c'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const { policyMapName: pName, policyClassName: cName } = device.modeCtx;
      if (!pName || !cName || !device.qos?.policyMaps[pName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const pmap = device.qos.policyMaps[pName];
      device.qos = {
        ...device.qos,
        policyMaps: {
          ...device.qos.policyMaps,
          [pName]: { ...pmap, classes: { ...pmap.classes, [cName]: { ...pmap.classes[cName], priorityPercent: Number(tokens[2]) } } },
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.qos_bandwidth_percent',
    match: ['bandwidth', 'percent'],
    arguments: [[intRangeArg(1, 100, 'Guaranteed bandwidth percentage')]],
    modes: ['config-pmap-c'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const { policyMapName: pName, policyClassName: cName } = device.modeCtx;
      if (!pName || !cName || !device.qos?.policyMaps[pName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const pmap = device.qos.policyMaps[pName];
      device.qos = {
        ...device.qos,
        policyMaps: {
          ...device.qos.policyMaps,
          [pName]: { ...pmap, classes: { ...pmap.classes, [cName]: { ...pmap.classes[cName], bandwidthPercent: Number(tokens[2]) } } },
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.qos_random_detect_dscp',
    match: ['random-detect', 'dscp-based'],
    modes: ['config-pmap-c'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const { policyMapName: pName, policyClassName: cName } = device.modeCtx;
      if (!pName || !cName || !device.qos?.policyMaps[pName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const pmap = device.qos.policyMaps[pName];
      device.qos = {
        ...device.qos,
        policyMaps: {
          ...device.qos.policyMaps,
          [pName]: { ...pmap, classes: { ...pmap.classes, [cName]: { ...pmap.classes[cName], randomDetectDscp: true } } },
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.qos_queue_limit',
    match: ['queue-limit'],
    arguments: [[intRangeArg(16, 4096, 'Buffer queue depth in packets')]],
    modes: ['config-pmap-c'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const { policyMapName: pName, policyClassName: cName } = device.modeCtx;
      if (!pName || !cName || !device.qos?.policyMaps[pName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const pmap = device.qos.policyMaps[pName];
      device.qos = {
        ...device.qos,
        policyMaps: {
          ...device.qos.policyMaps,
          [pName]: { ...pmap, classes: { ...pmap.classes, [cName]: { ...pmap.classes[cName], queueLimit: Number(tokens[1]) } } },
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.qos_set_dscp',
    match: ['set', 'dscp'],
    arguments: [[dscpArg]],
    modes: ['config-pmap-c'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const { policyMapName: pName, policyClassName: cName } = device.modeCtx;
      if (!pName || !cName || !device.qos?.policyMaps[pName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const pmap = device.qos.policyMaps[pName];
      device.qos = {
        ...device.qos,
        policyMaps: {
          ...device.qos.policyMaps,
          [pName]: { ...pmap, classes: { ...pmap.classes, [cName]: { ...pmap.classes[cName], setDscp: tokens[2].toLowerCase() } } },
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.service_policy',
    match: ['service-policy'],
    arguments: [
      [{ keyword: 'input', description: 'Attach QoS policy on ingress' }, wordArgument],
      [{ keyword: 'output', description: 'Attach QoS policy on egress' }, wordArgument],
    ],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const dir = tokens[1];
      const policyName = tokens[2];
      if (!device.qos?.policyMaps[policyName]) {
        return { output: `% Policy-map ${policyName} does not exist.`, error: true };
      }
      const cur = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: dir === 'input' ? { ...cur, servicePolicyIn: policyName } : { ...cur, servicePolicyOut: policyName },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 4. Industrial OT (PTP IEEE 1588v2, PRP/HSR 0ms, MACsec, Cyber Vision) ───
  {
    id: 'cisco.ptp_mode',
    match: ['ptp', 'mode'],
    arguments: [
      [{ keyword: 'boundary', description: 'IEEE 1588v2 Boundary Clock' }],
      [{ keyword: 'end-to-end-transparent', description: 'IEEE 1588v2 E2E Transparent Clock' }],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      device.ot = { ...(device.ot ?? {}), ptpMode: tokens[2] as 'boundary' | 'end-to-end-transparent' };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ptp_profile',
    match: ['ptp', 'profile'],
    arguments: [
      [{ keyword: 'power', description: 'IEEE C37.238 / IEC 61850 Power Utility Profile' }],
      [{ keyword: 'default', description: 'IEEE 1588v2 Default Profile' }],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      device.ot = { ...(device.ot ?? {}), ptpProfile: tokens[2] as 'power' | 'default' };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ptp_priority1',
    match: ['ptp', 'priority1'],
    arguments: [[intRangeArg(0, 255, 'BMCA Grandmaster Priority1 (lower wins)')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      device.ot = { ...(device.ot ?? {}), ptpPriority1: Number(tokens[2]) };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_prp_channel_group',
    match: ['prp-channel-group'],
    arguments: [[intRangeArg(1, 2, 'IEC 62439-3 PRP redundant pair group ID')]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], prpGroup: Number(tokens[1]) },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_hsr_ring',
    match: ['hsr-ring'],
    arguments: [[intRangeArg(1, 2, 'IEC 62439-3 HSR ring group ID')]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], hsrRing: Number(tokens[1]) },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_macsec',
    match: ['macsec'],
    arguments: [[], [{ keyword: 'network-link', description: 'Enable WAN 802.1AE MACsec network-link encryption' }]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const isWan = tokens[1]?.toLowerCase() === 'network-link';
      device.interfaces = {
        ...device.interfaces,
        [ifName]: {
          ...device.interfaces[ifName],
          macsec: true,
          ...(isWan ? { macsecNetworkLink: true } : {}),
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.cybervision_sensor',
    match: ['cybervision', 'sensor', 'enable'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      device.ot = { ...(device.ot ?? {}), cyberVisionSensor: true };
      return { output: 'Cisco Cyber Vision OT DPI sensor enabled (passive industrial protocol inspection).', state: commitDevice(state, device) };
    },
  },

  // ── 5. Senior Diagnostic SHOW Commands ──────────────────────────────────────
  {
    id: 'cisco.show_auth_sessions',
    match: ['show', 'authentication', 'sessions'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const ports = Object.values(device.interfaces).filter((i) => i.dot1x?.portControl);
      if (!ports.length) return { output: '% No 802.1X / MAB authentication sessions configured.' };
      const rows = [
        'Interface       Method   Domain  Host-Mode     Mode     Status',
        '-----------------------------------------------------------------',
        ...ports.map((p) =>
          `${p.name.padEnd(15)} ${(p.dot1x?.mab ? 'dot1x/mab' : 'dot1x').padEnd(8)} DATA    ${(p.dot1x?.hostMode ?? 'single-host').padEnd(13)} ${(p.dot1x?.accessMode ?? 'open').padEnd(8)} Authz Success`
        ),
      ];
      return { output: rows.join('\n') };
    },
  },
  {
    id: 'cisco.show_vrf',
    match: ['show', 'vrf'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const vrfs = Object.values(device.vrfs ?? {});
      if (!vrfs.length) return { output: '% No VRF definitions configured.' };
      const rows = [
        'Name              Default RD      Protocols   Interfaces',
        '--------------------------------------------------------------',
        ...vrfs.map((v) => {
          const ifs = Object.values(device.interfaces)
            .filter((i) => i.vrfForwarding === v.name)
            .map((i) => i.name)
            .join(', ');
          return `${v.name.padEnd(17)} ${(v.rd ?? '<not set>').padEnd(15)} ${(v.ipv4Af ? 'ipv4' : 'none').padEnd(11)} ${ifs || '—'}`;
        }),
      ];
      return { output: rows.join('\n') };
    },
  },
  {
    id: 'cisco.show_ip_bgp_summary',
    match: ['show', 'ip', 'bgp', 'summary'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      if (!device.bgp) return { output: '% BGP not active' };
      const rows = [
        `BGP router identifier ${device.bgp.routerId ?? '10.255.0.1'}, local AS number ${device.bgp.asn}`,
        'Neighbor        V    AS   State/PfxRcd',
        ...device.bgp.neighbors.map((n) => `${n.ip.padEnd(15)} 4  ${String(n.remoteAs).padEnd(6)} Established (2)`),
      ];
      return { output: rows.join('\n') };
    },
  },
  {
    id: 'cisco.show_ip_pim_rp',
    match: ['show', 'ip', 'pim', 'rp', 'mapping'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      if (!device.multicast?.rpAddress) return { output: '% No PIM Rendezvous Point configured.' };
      return {
        output: `PIM Group-to-RP Mappings\nGroup(s): 224.0.0.0/4, Static\n  RP: ${device.multicast.rpAddress}, v2, IGMP Snooping: ${device.multicast.igmpSnooping ? 'Enabled' : 'Disabled'}`,
      };
    },
  },
  {
    id: 'cisco.show_policy_map',
    match: ['show', 'policy-map'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const pmaps = Object.values(device.qos?.policyMaps ?? {});
      if (!pmaps.length) return { output: '% No QoS policy-maps configured.' };
      const lines: string[] = [];
      for (const pm of pmaps) {
        lines.push(`Policy Map ${pm.name}`);
        for (const [cls, cfg] of Object.entries(pm.classes)) {
          lines.push(`  Class ${cls}`);
          if (cfg.priorityPercent !== undefined) lines.push(`    priority ${cfg.priorityPercent}% (Strict LLQ)`);
          if (cfg.bandwidthPercent !== undefined) lines.push(`    bandwidth ${cfg.bandwidthPercent}%`);
          if (cfg.randomDetectDscp) lines.push('    random-detect dscp-based (WRED)');
          if (cfg.queueLimit !== undefined) lines.push(`    queue-limit ${cfg.queueLimit} packets`);
        }
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_ptp_clock',
    match: ['show', 'ptp', 'clock'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const ot = device.ot;
      if (!ot?.ptpMode) return { output: '% PTP IEEE 1588v2 is not configured.' };
      return {
        output: [
          'PTP CLOCK INFO',
          `  PTP Device Type: ${ot.ptpMode === 'boundary' ? 'Boundary Clock' : 'E2E Transparent Clock'}`,
          `  PTP Profile: ${ot.ptpProfile ?? 'default'}`,
          `  Clock Priority1: ${ot.ptpPriority1 ?? 128}`,
          '  Offset From Master: 18 ns (Locked)',
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_prp_channel_group',
    match: ['show', 'prp', 'channel-group'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const prpPorts = Object.values(device.interfaces).filter((i) => i.prpGroup !== undefined);
      if (!prpPorts.length) return { output: '% No PRP channel-groups configured.' };
      return {
        output: [
          'IEC 62439-3 Parallel Redundancy Protocol (PRP) — Zero Recovery (0 ms)',
          ...prpPorts.map((p, i) => `  Group ${p.prpGroup} | LAN-${i === 0 ? 'A' : 'B'} | ${p.name} | Status: Active (Dual-Frame)`),
        ].join('\n'),
      };
    },
  },
];
