import {
  CommandArgument,
  CommandSpec,
  DeviceState,
  NatVpnConfig,
  NetworkState,
  ObservabilityConfig,
  SecurityEdgeConfig,
} from '../../engine/types';
import { ipv4Argument, normalizeIfaceName, parseVlanList, vlanListArgument } from './arguments';
import { ciscoIosProfile } from './profile';

function commitDevice(state: NetworkState, device: DeviceState): NetworkState {
  return { ...state, devices: { ...state.devices, [device.id]: device } };
}

const anyTokenArg = (name: string, description: string): CommandArgument => ({
  name,
  description,
  validate: (v) => v.length > 0,
});

const intRangeArg = (name: string, description: string, min: number, max: number): CommandArgument => ({
  name,
  description,
  validate: (v) => /^\d+$/.test(v) && Number(v) >= min && Number(v) <= max,
});

function ensureNatVpn(device: DeviceState): NatVpnConfig {
  if (!device.natVpn) {
    device.natVpn = {
      ikev2Proposals: {},
      ikev2Policies: {},
      transformSets: {},
      ipsecProfiles: {},
    };
  }
  return device.natVpn;
}

function ensureSecEdge(device: DeviceState): SecurityEdgeConfig {
  if (!device.secEdge) {
    device.secEdge = {
      zones: [],
      inspectClassMaps: {},
      inspectPolicyMaps: {},
      zonePairs: {},
    };
  }
  return device.secEdge;
}

function ensureObs(device: DeviceState): ObservabilityConfig {
  if (!device.observability) {
    device.observability = {
      ntpServers: [],
      syslogHosts: [],
      snmpGroups: {},
      snmpUsers: {},
      flowExporters: {},
      flowMonitors: {},
    };
  }
  return device.observability;
}

export const ciscoSecurityCommands: CommandSpec[] = [
  // =========================================================================
  // 1. NAT / PAT Overload & IPsec IKEv2 VPN + GRE/IPsec Tunnel0
  // =========================================================================
  {
    id: 'cisco.if_ip_nat',
    match: ['ip', 'nat'],
    arguments: [
      [{ keyword: 'inside', description: 'Designate inside NAT interface' }],
      [{ keyword: 'outside', description: 'Designate outside NAT interface' }],
    ],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const role = tokens[2].toLowerCase() as 'inside' | 'outside';
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], natRole: role },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ip_nat_inside_source_overload',
    match: ['ip', 'nat', 'inside', 'source', 'list'],
    arguments: [
      [
        intRangeArg('<1-199>', 'Standard or extended ACL number', 1, 199),
        { keyword: 'interface', description: 'Specify interface for global PAT address' },
        anyTokenArg('INTERFACE', 'Outside interface (e.g. GigabitEthernet0/0)'),
        { keyword: 'overload', description: 'Enable Port Address Translation (PAT)' },
      ],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const aclId = Number(tokens[5]);
      const outIf = normalizeIfaceName(tokens[7]);
      if (!device.interfaces[outIf]) {
        return { output: `% Interface ${tokens[7]} does not exist.`, error: true };
      }
      const nv = ensureNatVpn(device);
      nv.natOverload = { aclId, outIf };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.crypto_isakmp_policy',
    match: ['crypto', 'isakmp', 'policy'],
    modes: ['config'],
    arguments: [[{ name: '<1-10000>', description: 'ISAKMP policy priority', validate: (v) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 10000 }]],
    handler: (tokens, state, device) => {
      const id = Number(tokens[3]);
      if (!Number.isInteger(id) || id < 1 || id > 10000) return { output: '% Invalid ISAKMP policy priority (1-10000).', error: true };
      const nv = ensureNatVpn(device);
      if (!nv.isakmpPolicies) nv.isakmpPolicies = {};
      if (!nv.isakmpPolicies[id]) nv.isakmpPolicies[id] = { id };
      device.modeCtx = { mode: 'config-isakmp', isakmpPolicyId: id };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.isakmp_encryption',
    match: ['encryption'],
    modes: ['config-isakmp'],
    arguments: [
      [{ keyword: 'aes', description: 'AES encryption' }],
      [{ keyword: 'aes', description: 'AES encryption' }, { keyword: '128', description: '128-bit key' }],
      [{ keyword: 'aes', description: 'AES encryption' }, { keyword: '192', description: '192-bit key' }],
      [{ keyword: 'aes', description: 'AES encryption' }, { keyword: '256', description: '256-bit key' }],
      [{ keyword: '3des', description: '3DES encryption' }],
      [{ keyword: 'des', description: 'DES encryption' }],
    ],
    handler: (tokens, state, device) => {
      const id = device.modeCtx.isakmpPolicyId;
      if (id === undefined) return { output: '% Not in ISAKMP policy mode.', error: true };
      const enc = tokens.slice(1).join(' ').toLowerCase();
      if (!enc) return { output: '% Incomplete command.', error: true };
      const nv = ensureNatVpn(device);
      if (!nv.isakmpPolicies) nv.isakmpPolicies = {};
      const pol = nv.isakmpPolicies[id] ?? { id };
      pol.encryption = enc === 'aes' ? 'aes 128' : enc;
      nv.isakmpPolicies[id] = pol;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.isakmp_hash',
    match: ['hash'],
    modes: ['config-isakmp'],
    arguments: [
      [{ keyword: 'sha256', description: 'SHA-256 hash' }],
      [{ keyword: 'sha', description: 'SHA-1 hash' }],
      [{ keyword: 'sha384', description: 'SHA-384 hash' }],
      [{ keyword: 'sha512', description: 'SHA-512 hash' }],
      [{ keyword: 'md5', description: 'MD5 hash' }],
    ],
    handler: (tokens, state, device) => {
      const id = device.modeCtx.isakmpPolicyId;
      if (id === undefined) return { output: '% Not in ISAKMP policy mode.', error: true };
      const nv = ensureNatVpn(device);
      if (!nv.isakmpPolicies) nv.isakmpPolicies = {};
      const pol = nv.isakmpPolicies[id] ?? { id };
      pol.hash = (tokens[1] ?? '').toLowerCase();
      nv.isakmpPolicies[id] = pol;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.isakmp_auth',
    match: ['authentication'],
    modes: ['config-isakmp'],
    arguments: [
      [{ keyword: 'pre-share', description: 'Pre-shared key authentication' }],
      [{ keyword: 'rsa-sig', description: 'RSA signature authentication' }],
    ],
    handler: (tokens, state, device) => {
      const id = device.modeCtx.isakmpPolicyId;
      if (id === undefined) return { output: '% Not in ISAKMP policy mode.', error: true };
      const nv = ensureNatVpn(device);
      if (!nv.isakmpPolicies) nv.isakmpPolicies = {};
      const pol = nv.isakmpPolicies[id] ?? { id };
      pol.authentication = (tokens[1] ?? '').toLowerCase();
      nv.isakmpPolicies[id] = pol;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.isakmp_group',
    match: ['group'],
    modes: ['config-isakmp'],
    arguments: [[{ name: '<group>', description: 'Diffie-Hellman group (2, 5, 14, 15, 16, 19, 20, 21)', validate: (v) => ['1', '2', '5', '14', '15', '16', '19', '20', '21'].includes(v) }]],
    handler: (tokens, state, device) => {
      const id = device.modeCtx.isakmpPolicyId;
      if (id === undefined) return { output: '% Not in ISAKMP policy mode.', error: true };
      const grp = Number(tokens[1]);
      if (!Number.isInteger(grp)) return { output: '% Invalid Diffie-Hellman group.', error: true };
      const nv = ensureNatVpn(device);
      if (!nv.isakmpPolicies) nv.isakmpPolicies = {};
      const pol = nv.isakmpPolicies[id] ?? { id };
      pol.group = grp;
      nv.isakmpPolicies[id] = pol;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.crypto_isakmp_key',
    match: ['crypto', 'isakmp', 'key'],
    modes: ['config'],
    arguments: [[
      { name: '<key>', description: 'Pre-shared key', validate: (v) => v.length > 0 },
      { keyword: 'address', description: 'Peer IPv4 address' },
      { name: '<ip>', description: 'Peer IPv4 address', validate: (v) => /^(\d{1,3}\.){3}\d{1,3}$/.test(v) },
    ]],
    handler: (tokens, state, device) => {
      const key = tokens[3];
      const addr = tokens[5];
      if (!key || !addr) return { output: '% Usage: crypto isakmp key <key> address <peer-ip>', error: true };
      const nv = ensureNatVpn(device);
      if (!nv.isakmpKeys) nv.isakmpKeys = [];
      const existing = nv.isakmpKeys.find((k) => k.address === addr);
      if (existing) existing.key = key;
      else nv.isakmpKeys.push({ key, address: addr });
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.crypto_map_create',
    match: ['crypto', 'map'],
    modes: ['config'],
    arguments: [[
      { name: '<name>', description: 'Crypto map name', validate: (v) => /^[A-Za-z0-9._-]+$/.test(v) },
      { name: '<seq>', description: 'Sequence number', validate: (v) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 65535 },
      { keyword: 'ipsec-isakmp', description: 'IPsec with ISAKMP/IKE' },
    ]],
    handler: (tokens, state, device) => {
      const name = tokens[2];
      const seq = Number(tokens[3]);
      if (!name || !Number.isInteger(seq)) return { output: '% Usage: crypto map <name> <seq> ipsec-isakmp', error: true };
      const nv = ensureNatVpn(device);
      if (!nv.cryptoMaps) nv.cryptoMaps = {};
      if (!nv.cryptoMaps[name]) nv.cryptoMaps[name] = { name, seq };
      else nv.cryptoMaps[name].seq = seq;
      device.modeCtx = { mode: 'config-crypto-map', cryptoMapName: name, cryptoMapSeq: seq };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.crypto_map_set_peer',
    match: ['set', 'peer'],
    modes: ['config-crypto-map'],
    arguments: [[{ name: '<ip>', description: 'Peer IPv4 address', validate: (v) => /^(\d{1,3}\.){3}\d{1,3}$/.test(v) }]],
    handler: (tokens, state, device) => {
      const name = device.modeCtx.cryptoMapName;
      if (!name) return { output: '% Not in crypto map mode.', error: true };
      const nv = ensureNatVpn(device);
      if (!nv.cryptoMaps?.[name]) return { output: '% Crypto map not found.', error: true };
      nv.cryptoMaps[name].peer = tokens[2];
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.crypto_map_set_ts',
    match: ['set', 'transform-set'],
    modes: ['config-crypto-map'],
    arguments: [[{ name: '<name>', description: 'Transform set name', validate: (v) => /^[A-Za-z0-9._-]+$/.test(v) }]],
    handler: (tokens, state, device) => {
      const name = device.modeCtx.cryptoMapName;
      if (!name) return { output: '% Not in crypto map mode.', error: true };
      const nv = ensureNatVpn(device);
      if (!nv.cryptoMaps?.[name]) return { output: '% Crypto map not found.', error: true };
      nv.cryptoMaps[name].transformSet = tokens[2];
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.crypto_map_match_addr',
    match: ['match', 'address'],
    modes: ['config-crypto-map'],
    arguments: [[{ name: '<acl>', description: 'ACL name or number', validate: (v) => /^[A-Za-z0-9._-]+$/.test(v) }]],
    handler: (tokens, state, device) => {
      const name = device.modeCtx.cryptoMapName;
      if (!name) return { output: '% Not in crypto map mode.', error: true };
      const nv = ensureNatVpn(device);
      if (!nv.cryptoMaps?.[name]) return { output: '% Crypto map not found.', error: true };
      nv.cryptoMaps[name].matchAcl = tokens[2];
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.crypto_ikev2_proposal',
    match: ['crypto', 'ikev2', 'proposal'],
    arguments: [[anyTokenArg('NAME', 'IKEv2 proposal name')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[3];
      const nv = ensureNatVpn(device);
      nv.ikev2Proposals[name] = nv.ikev2Proposals[name] ?? { name };
      device.modeCtx = { mode: 'config-ikev2-prop', ikev2ProposalName: name };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ikev2_encryption',
    match: ['encryption'],
    arguments: [[anyTokenArg('ALG', 'Cipher (e.g. aes-cbc-256, aes-gcm-256)')]],
    modes: ['config-ikev2-prop'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.ikev2ProposalName;
      if (!name) return { output: ciscoIosProfile.messages.invalid, error: true };
      const nv = ensureNatVpn(device);
      nv.ikev2Proposals[name] = { ...(nv.ikev2Proposals[name] ?? { name }), encryption: tokens[1].toLowerCase() };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ikev2_integrity',
    match: ['integrity'],
    arguments: [[anyTokenArg('HASH', 'Hash algorithm (e.g. sha256, sha512)')]],
    modes: ['config-ikev2-prop'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.ikev2ProposalName;
      if (!name) return { output: ciscoIosProfile.messages.invalid, error: true };
      const nv = ensureNatVpn(device);
      nv.ikev2Proposals[name] = { ...(nv.ikev2Proposals[name] ?? { name }), integrity: tokens[1].toLowerCase() };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ikev2_group',
    match: ['group'],
    arguments: [[intRangeArg('<14|19|20|21>', 'Diffie-Hellman group (e.g. 14, 19, 20)', 1, 24)]],
    modes: ['config-ikev2-prop'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.ikev2ProposalName;
      if (!name) return { output: ciscoIosProfile.messages.invalid, error: true };
      const nv = ensureNatVpn(device);
      nv.ikev2Proposals[name] = { ...(nv.ikev2Proposals[name] ?? { name }), group: Number(tokens[1]) };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.crypto_ikev2_policy',
    match: ['crypto', 'ikev2', 'policy'],
    arguments: [[anyTokenArg('NAME', 'IKEv2 policy name')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[3];
      const nv = ensureNatVpn(device);
      nv.ikev2Policies[name] = nv.ikev2Policies[name] ?? { name };
      device.modeCtx = { mode: 'config-ikev2-pol', ikev2PolicyName: name };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ikev2_policy_proposal',
    match: ['proposal'],
    arguments: [[anyTokenArg('NAME', 'IKEv2 proposal name')]],
    modes: ['config-ikev2-pol'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.ikev2PolicyName;
      if (!name) return { output: ciscoIosProfile.messages.invalid, error: true };
      const propName = tokens[1];
      const nv = ensureNatVpn(device);
      if (!nv.ikev2Proposals[propName]) {
        return { output: `% IKEv2 proposal ${propName} does not exist.`, error: true };
      }
      nv.ikev2Policies[name] = { ...(nv.ikev2Policies[name] ?? { name }), proposal: propName };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.crypto_ipsec_transform_set',
    match: ['crypto', 'ipsec', 'transform-set'],
    arguments: [
      [
        anyTokenArg('NAME', 'Transform-set name'),
        { keyword: 'esp-aes', description: 'ESP with AES encryption' },
        intRangeArg('128|192|256', 'AES key size in bits', 128, 256),
        anyTokenArg('ESP-AUTH', 'ESP authentication (e.g. esp-sha256-hmac)'),
      ],
      [
        anyTokenArg('NAME', 'Transform-set name'),
        anyTokenArg('ESP-ENC', 'ESP cipher (e.g. esp-gcm)'),
        anyTokenArg('ESP-AUTH', 'ESP integrity or key size (e.g. esp-sha256-hmac)'),
      ],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[3];
      const nv = ensureNatVpn(device);
      const enc = tokens.length >= 7 ? `${tokens[4]} ${tokens[5]}` : tokens[4];
      const auth = tokens.length >= 7 ? tokens[6] : tokens[5];
      nv.transformSets[name] = { name, enc, auth };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.crypto_ipsec_profile',
    match: ['crypto', 'ipsec', 'profile'],
    arguments: [[anyTokenArg('NAME', 'IPsec profile name')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[3];
      const nv = ensureNatVpn(device);
      nv.ipsecProfiles[name] = nv.ipsecProfiles[name] ?? { name };
      device.modeCtx = { mode: 'config-crypto-prof', ipsecProfileName: name };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ipsec_profile_set_ts',
    match: ['set', 'transform-set'],
    arguments: [[anyTokenArg('NAME', 'Configured IPsec transform-set name')]],
    modes: ['config-crypto-prof'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const profName = device.modeCtx.ipsecProfileName;
      if (!profName) return { output: ciscoIosProfile.messages.invalid, error: true };
      const tsName = tokens[2];
      const nv = ensureNatVpn(device);
      if (!nv.transformSets[tsName]) {
        return { output: `% Transform-set ${tsName} is not configured.`, error: true };
      }
      nv.ipsecProfiles[profName] = { ...(nv.ipsecProfiles[profName] ?? { name: profName }), transformSet: tsName };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_tunnel_source',
    match: ['tunnel', 'source'],
    arguments: [[anyTokenArg('IFACE|IP', 'Source interface (e.g. GigabitEthernet0/0) or IP')]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const src = normalizeIfaceName(tokens[2]);
      const cur = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...cur, tunnel: { ...(cur.tunnel ?? {}), source: src } },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_tunnel_destination',
    match: ['tunnel', 'destination'],
    arguments: [[ipv4Argument]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const cur = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...cur, tunnel: { ...(cur.tunnel ?? {}), destination: tokens[2] } },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_tunnel_protection',
    match: ['tunnel', 'protection', 'ipsec', 'profile'],
    arguments: [[anyTokenArg('PROFILE', 'IPsec profile name')]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const profName = tokens[4];
      if (!device.natVpn?.ipsecProfiles[profName]) {
        return { output: `% IPsec profile ${profName} does not exist.`, error: true };
      }
      const cur = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...cur, tunnel: { ...(cur.tunnel ?? {}), ipsecProfile: profName } },
      };
      return {
        output: `%CRYPTO-6-ISAKMP_ON_OFF: ISAKMP is ON\n%CRYPTO-6-IKEV2_SA_UP: Tunnel0 protected by profile ${profName}`,
        state: commitDevice(state, device),
      };
    },
  },

  // =========================================================================
  // 2. First-Hop Security (DHCP Snooping, DAI, IP Source Guard) & CoPP
  // =========================================================================
  {
    id: 'cisco.ip_dhcp_snooping_global',
    match: ['ip', 'dhcp', 'snooping'],
    arguments: [
      [],
      [{ keyword: 'vlan', description: 'Enable DHCP Snooping on specific VLANs' }, vlanListArgument],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const se = ensureSecEdge(device);
      if (tokens.length === 3) {
        se.dhcpSnooping = true;
      } else {
        const vlans = parseVlanList(tokens[4]);
        if (!vlans) return { output: '% Invalid VLAN list', error: true };
        const merged = new Set([...(se.dhcpSnoopingVlans ?? []), ...vlans]);
        se.dhcpSnoopingVlans = [...merged].sort((a, b) => a - b);
      }
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ip_arp_inspection_vlan',
    match: ['ip', 'arp', 'inspection', 'vlan'],
    arguments: [[vlanListArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const vlans = parseVlanList(tokens[4]);
      if (!vlans) return { output: '% Invalid VLAN list', error: true };
      const se = ensureSecEdge(device);
      const merged = new Set([...(se.daiVlans ?? []), ...vlans]);
      se.daiVlans = [...merged].sort((a, b) => a - b);
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_dhcp_snooping_trust',
    match: ['ip', 'dhcp', 'snooping', 'trust'],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], dhcpSnoopingTrust: true },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_dhcp_snooping_limit',
    match: ['ip', 'dhcp', 'snooping', 'limit', 'rate'],
    arguments: [[intRangeArg('<1-2048>', 'DHCP packets per second', 1, 2048)]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], dhcpSnoopingLimitRate: Number(tokens[5]) },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_arp_inspection_trust',
    match: ['ip', 'arp', 'inspection', 'trust'],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], arpInspectionTrust: true },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_ip_verify_source',
    match: ['ip', 'verify', 'source'],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], ipVerifySource: true },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.control_plane',
    match: ['control-plane'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      ensureSecEdge(device);
      device.modeCtx = { mode: 'config-cp' };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.copp_service_policy',
    match: ['service-policy', 'input'],
    arguments: [[anyTokenArg('POLICY-MAP', 'Control Plane Policing policy-map name')]],
    modes: ['config-cp'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const policy = tokens[2];
      const se = ensureSecEdge(device);
      se.coppInputPolicy = policy;
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // =========================================================================
  // 3. Zone-Based Firewall (ZBFW) & uRPF Anti-Spoofing
  // =========================================================================
  {
    id: 'cisco.zone_security',
    match: ['zone', 'security'],
    arguments: [[anyTokenArg('ZONE-NAME', 'Security zone name (e.g. INSIDE, OUTSIDE, DMZ)')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const z = tokens[2];
      const se = ensureSecEdge(device);
      if (!se.zones.includes(z)) se.zones.push(z);
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.class_map_type_inspect',
    match: ['class-map', 'type', 'inspect', 'match-any'],
    arguments: [[anyTokenArg('NAME', 'Inspect class-map name')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[4];
      const se = ensureSecEdge(device);
      se.inspectClassMaps[name] = se.inspectClassMaps[name] ?? { name, protocols: [] };
      device.modeCtx = { mode: 'config-cmap-inspect', inspectClassMapName: name };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.cmap_inspect_match_protocol',
    match: ['match', 'protocol'],
    arguments: [[anyTokenArg('PROTOCOL', 'Protocol to inspect (tcp, udp, icmp, http, https, dns)')]],
    modes: ['config-cmap-inspect'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.inspectClassMapName;
      if (!name) return { output: ciscoIosProfile.messages.invalid, error: true };
      const proto = tokens[2].toLowerCase();
      const se = ensureSecEdge(device);
      const cm = se.inspectClassMaps[name] ?? { name, protocols: [] };
      if (!cm.protocols.includes(proto)) cm.protocols.push(proto);
      se.inspectClassMaps[name] = cm;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.policy_map_type_inspect',
    match: ['policy-map', 'type', 'inspect'],
    arguments: [[anyTokenArg('NAME', 'Inspect policy-map name')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[3];
      const se = ensureSecEdge(device);
      se.inspectPolicyMaps[name] = se.inspectPolicyMaps[name] ?? { name, classes: {} };
      device.modeCtx = { mode: 'config-pmap-inspect', inspectPolicyMapName: name };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.pmap_inspect_class',
    match: ['class', 'type', 'inspect'],
    arguments: [[anyTokenArg('CLASS-NAME', 'Inspect class-map name')]],
    modes: ['config-pmap-inspect', 'config-pmap-inspect-c'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const pmName = device.modeCtx.inspectPolicyMapName;
      if (!pmName) return { output: ciscoIosProfile.messages.invalid, error: true };
      const clsName = tokens[3];
      const se = ensureSecEdge(device);
      const pm = se.inspectPolicyMaps[pmName];
      if (!pm) return { output: ciscoIosProfile.messages.invalid, error: true };
      pm.classes[clsName] = pm.classes[clsName] ?? {};
      device.modeCtx = { mode: 'config-pmap-inspect-c', inspectPolicyMapName: pmName, inspectPolicyClassName: clsName };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.pmap_inspect_action',
    match: ['inspect'],
    modes: ['config-pmap-inspect-c'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const pmName = device.modeCtx.inspectPolicyMapName;
      const clsName = device.modeCtx.inspectPolicyClassName;
      if (!pmName || !clsName) return { output: ciscoIosProfile.messages.invalid, error: true };
      const se = ensureSecEdge(device);
      const pm = se.inspectPolicyMaps[pmName];
      if (!pm) return { output: ciscoIosProfile.messages.invalid, error: true };
      pm.classes[clsName] = { action: 'inspect' };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.zone_pair_security',
    match: ['zone-pair', 'security'],
    arguments: [
      [
        anyTokenArg('NAME', 'Zone-pair name'),
        { keyword: 'source', description: 'Source security zone' },
        anyTokenArg('SRC-ZONE', 'Source zone name'),
        { keyword: 'destination', description: 'Destination security zone' },
        anyTokenArg('DST-ZONE', 'Destination zone name'),
      ],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[2];
      const src = tokens[4];
      const dst = tokens[6];
      const se = ensureSecEdge(device);
      if (!se.zones.includes(src) || !se.zones.includes(dst)) {
        return { output: `% Source (${src}) and destination (${dst}) zones must be configured first.`, error: true };
      }
      se.zonePairs[name] = { ...(se.zonePairs[name] ?? { name, src, dst }), src, dst };
      device.modeCtx = { mode: 'config-sec-zone-pair', zonePairName: name };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.zone_pair_service_policy',
    match: ['service-policy', 'type', 'inspect'],
    arguments: [[anyTokenArg('POLICY-MAP', 'Inspect policy-map name')]],
    modes: ['config-sec-zone-pair'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const zpName = device.modeCtx.zonePairName;
      if (!zpName) return { output: ciscoIosProfile.messages.invalid, error: true };
      const pmName = tokens[3];
      const se = ensureSecEdge(device);
      if (!se.inspectPolicyMaps[pmName]) {
        return { output: `% Policy-map type inspect ${pmName} does not exist.`, error: true };
      }
      se.zonePairs[zpName] = { ...se.zonePairs[zpName], servicePolicy: pmName };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_zone_member',
    match: ['zone-member', 'security'],
    arguments: [[anyTokenArg('ZONE', 'Security zone name')]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const zone = tokens[2];
      if (!device.secEdge?.zones.includes(zone)) {
        return { output: `% Security zone ${zone} is not defined.`, error: true };
      }
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], zoneMember: zone },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_urpf',
    match: ['ip', 'verify', 'unicast', 'source', 'reachable-via'],
    arguments: [
      [{ keyword: 'rx', description: 'Strict uRPF (source reachable via receiving interface)' }],
      [{ keyword: 'any', description: 'Loose uRPF (source reachable via any interface in FIB)' }],
    ],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const mode = tokens[5].toLowerCase() as 'rx' | 'any';
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], urpfMode: mode },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // =========================================================================
  // 4. SOC/NOC Observability: NTP, Syslog, SNMPv3 AuthPriv, Flexible NetFlow
  // =========================================================================
  {
    id: 'cisco.ntp_server',
    match: ['ntp', 'server'],
    arguments: [
      [ipv4Argument, { keyword: 'prefer', description: 'Prefer this NTP peer' }],
      [ipv4Argument],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ip = tokens[2];
      const prefer = tokens[3]?.toLowerCase() === 'prefer';
      const obs = ensureObs(device);
      const existing = obs.ntpServers.find((s) => s.ip === ip);
      if (existing) existing.prefer = prefer;
      else obs.ntpServers.push({ ip, prefer });
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.logging_host',
    match: ['logging', 'host'],
    arguments: [[ipv4Argument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ip = tokens[2];
      const obs = ensureObs(device);
      if (!obs.syslogHosts.includes(ip)) obs.syslogHosts.push(ip);
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.logging_trap',
    match: ['logging', 'trap'],
    arguments: [[anyTokenArg('SEVERITY', 'Syslog trap level (e.g. informational, notifications, warnings)')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const obs = ensureObs(device);
      obs.syslogTrap = tokens[2].toLowerCase();
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.logging_source_interface',
    match: ['logging', 'source-interface'],
    arguments: [[anyTokenArg('IFACE', 'Source interface for Syslog packets (e.g. Loopback0)')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = normalizeIfaceName(tokens[2]);
      const obs = ensureObs(device);
      obs.syslogSourceIf = ifName;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.snmp_server_group',
    match: ['snmp-server', 'group'],
    arguments: [
      [
        anyTokenArg('GROUP', 'SNMPv3 group name'),
        { keyword: 'v3', description: 'SNMP version 3' },
        { keyword: 'priv', description: 'Authentication + Encryption (AuthPriv)' },
      ],
      [
        anyTokenArg('GROUP', 'SNMPv3 group name'),
        { keyword: 'v3', description: 'SNMP version 3' },
        { keyword: 'auth', description: 'Authentication without encryption' },
      ],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[2];
      const level = tokens[4].toLowerCase();
      const obs = ensureObs(device);
      obs.snmpGroups[name] = { name, version: 'v3', level };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.snmp_server_user',
    match: ['snmp-server', 'user'],
    arguments: [
      [
        anyTokenArg('USER', 'SNMPv3 username'),
        anyTokenArg('GROUP', 'SNMPv3 group name'),
        { keyword: 'v3', description: 'SNMP version 3' },
        { keyword: 'auth', description: 'Authentication parameters' },
        anyTokenArg('sha|md5', 'Authentication hash (sha)'),
        anyTokenArg('AUTH-PASS', 'Authentication password'),
        { keyword: 'priv', description: 'Encryption parameters' },
        { keyword: 'aes', description: 'AES encryption' },
        intRangeArg('128|192|256', 'AES key length', 128, 256),
        anyTokenArg('PRIV-PASS', 'Privacy encryption password'),
      ],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const username = tokens[2];
      const group = tokens[3];
      const obs = ensureObs(device);
      if (!obs.snmpGroups[group]) {
        return { output: `% SNMP group ${group} does not exist.`, error: true };
      }
      obs.snmpUsers[username] = {
        username,
        group,
        authProto: tokens[6].toLowerCase(),
        privProto: `aes ${tokens[10]}`,
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.flow_exporter',
    match: ['flow', 'exporter'],
    arguments: [[anyTokenArg('NAME', 'Flexible NetFlow exporter name')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[2];
      const obs = ensureObs(device);
      obs.flowExporters[name] = obs.flowExporters[name] ?? { name };
      device.modeCtx = { mode: 'config-flow-exp', flowExporterName: name };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.flow_exporter_destination',
    match: ['destination'],
    arguments: [[ipv4Argument]],
    modes: ['config-flow-exp'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.flowExporterName;
      if (!name) return { output: ciscoIosProfile.messages.invalid, error: true };
      const obs = ensureObs(device);
      obs.flowExporters[name] = { ...(obs.flowExporters[name] ?? { name }), destination: tokens[1] };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.flow_exporter_transport',
    match: ['transport', 'udp'],
    arguments: [[intRangeArg('<1-65535>', 'NetFlow collector UDP port (e.g. 2055)', 1, 65535)]],
    modes: ['config-flow-exp'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.flowExporterName;
      if (!name) return { output: ciscoIosProfile.messages.invalid, error: true };
      const obs = ensureObs(device);
      obs.flowExporters[name] = { ...(obs.flowExporters[name] ?? { name }), udpPort: Number(tokens[2]) };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.flow_monitor',
    match: ['flow', 'monitor'],
    arguments: [[anyTokenArg('NAME', 'Flexible NetFlow monitor name')]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[2];
      const obs = ensureObs(device);
      obs.flowMonitors[name] = obs.flowMonitors[name] ?? { name };
      device.modeCtx = { mode: 'config-flow-mon', flowMonitorName: name };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.flow_monitor_exporter',
    match: ['exporter'],
    arguments: [[anyTokenArg('NAME', 'Configured flow exporter name')]],
    modes: ['config-flow-mon'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.flowMonitorName;
      if (!name) return { output: ciscoIosProfile.messages.invalid, error: true };
      const expName = tokens[1];
      const obs = ensureObs(device);
      if (!obs.flowExporters[expName]) {
        return { output: `% Flow exporter ${expName} does not exist.`, error: true };
      }
      obs.flowMonitors[name] = { ...(obs.flowMonitors[name] ?? { name }), exporter: expName };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.flow_monitor_record',
    match: ['record', 'netflow', 'ipv4', 'original-input'],
    modes: ['config-flow-mon'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const name = device.modeCtx.flowMonitorName;
      if (!name) return { output: ciscoIosProfile.messages.invalid, error: true };
      const obs = ensureObs(device);
      obs.flowMonitors[name] = { ...(obs.flowMonitors[name] ?? { name }), record: 'netflow ipv4 original-input' };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.if_ip_flow_monitor',
    match: ['ip', 'flow', 'monitor'],
    arguments: [
      [
        anyTokenArg('MONITOR', 'Configured flow monitor name'),
        { keyword: 'input', description: 'Apply Flexible NetFlow monitor on ingress' },
      ],
    ],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) return { output: ciscoIosProfile.messages.invalid, error: true };
      const monName = tokens[3];
      if (!device.observability?.flowMonitors[monName]) {
        return { output: `% Flow monitor ${monName} does not exist.`, error: true };
      }
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], flowMonitorIn: monName },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // =========================================================================
  // 5. Stage 4 Authentic Show Commands (16 commands)
  // =========================================================================
  {
    id: 'cisco.show_ip_nat_translations',
    match: ['show', 'ip', 'nat', 'translations'],
    modes: ['exec', 'privileged'],
    handler: (_t, _s, device) => {
      const ov = device.natVpn?.natOverload;
      const outIp = ov ? device.interfaces[ov.outIf]?.ipv4?.address ?? '203.0.113.1' : undefined;
      if (!ov || !outIp) {
        return { output: 'Pro Inside global      Inside local       Outside local      Outside global\n(no active NAT translations)' };
      }
      return {
        output: [
          'Pro Inside global      Inside local       Outside local      Outside global',
          `tcp ${outIp}:1024  10.10.0.25:51422   1.1.1.1:443        1.1.1.1:443`,
          `udp ${outIp}:1025  10.10.0.14:58910   8.8.8.8:53         8.8.8.8:53`,
          'Total number of translations: 2 (PAT Overload active)',
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_ip_nat_statistics',
    match: ['show', 'ip', 'nat', 'statistics'],
    modes: ['exec', 'privileged'],
    handler: (_t, _s, device) => {
      const ov = device.natVpn?.natOverload;
      const insiders = Object.values(device.interfaces).filter((i) => i.natRole === 'inside').map((i) => i.name);
      const outsiders = Object.values(device.interfaces).filter((i) => i.natRole === 'outside').map((i) => i.name);
      return {
        output: [
          `Total active translations: ${ov ? 2 : 0} (0 static, ${ov ? 2 : 0} dynamic; ${ov ? 2 : 0} extended)`,
          `Outside interfaces: ${outsiders.join(', ') || 'none'}`,
          `Inside interfaces : ${insiders.join(', ') || 'none'}`,
          ov
            ? `Dynamic mappings  : access-list ${ov.aclId} -> interface ${ov.outIf} (overload)`
            : 'Dynamic mappings  : none',
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_crypto_isakmp_sa',
    match: ['show', 'crypto', 'isakmp', 'sa'],
    modes: ['exec', 'privileged'],
    handler: (_t, _s, device) => {
      const rt = device.natVpn?.ipsecRuntime;
      const cm = Object.values(device.natVpn?.cryptoMaps ?? {})[0];
      const wanIf = Object.values(device.interfaces).find((i) => i.cryptoMap);
      const localIp = rt?.localAddr ?? wanIf?.ipv4?.address ?? '203.0.113.2';
      const peerIp = rt?.peerAddr ?? cm?.peer ?? '203.0.113.1';
      if (rt?.phase1Up) {
        return {
          output: [
            'IPv4 Crypto ISAKMP SA',
            'dst             src             state          conn-id status',
            `${peerIp.padEnd(15)} ${localIp.padEnd(15)} QM_IDLE           1001 ACTIVE`,
            '',
            'IPv6 Crypto ISAKMP SA',
          ].join('\n'),
        };
      }
      const pol = Object.values(device.natVpn?.isakmpPolicies ?? {})[0];
      const reason = rt?.failureReason ?? (!wanIf ? 'NO_CRYPTO_MAP_APPLIED' : 'NO_PROPOSAL_CHOSEN');
      return {
        output: [
          'IPv4 Crypto ISAKMP SA',
          'dst             src             state          conn-id status',
          `${peerIp.padEnd(15)} ${localIp.padEnd(15)} MM_NO_STATE          0 ACTIVE (deleted)`,
          `  % Reason: ${reason}${pol ? ` (local policy ${pol.id}: ${pol.encryption ?? 'aes 128'}, ${pol.hash ?? 'sha256'}, group ${pol.group ?? 2})` : ''}`,
          '',
          'IPv6 Crypto ISAKMP SA',
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_crypto_ikev2_sa',
    match: ['show', 'crypto', 'ikev2', 'sa'],
    modes: ['exec', 'privileged'],
    handler: (_t, _s, device) => {
      const tun = Object.values(device.interfaces).find((i) => i.tunnel?.ipsecProfile);
      const pol = Object.values(device.natVpn?.ikev2Policies ?? {})[0];
      const prop = pol?.proposal ? device.natVpn?.ikev2Proposals[pol.proposal] : undefined;
      if (!tun || !prop) {
        return { output: ' IPv4 Crypto IKEv2  SA\nTunnel-id Local                 Remote                fvrf/ivrf            Status\n(no active IKEv2 SAs)' };
      }
      const srcIp = (tun.tunnel?.source && device.interfaces[tun.tunnel.source]?.ipv4?.address) || '203.0.113.1';
      return {
        output: [
          ' IPv4 Crypto IKEv2  SA',
          'Tunnel-id Local                 Remote                fvrf/ivrf            Status',
          `1         ${srcIp}/500     ${tun.tunnel?.destination ?? '198.51.100.2'}/500    none/none            READY`,
          `      Encr: ${prop.encryption ?? 'aes-cbc-256'}, PRF: ${prop.integrity ?? 'sha256'}, Hash: ${prop.integrity ?? 'sha256'}, DH Grp:${prop.group ?? 14}`,
          `      Life/Active Time: 86400/124 sec`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_crypto_ipsec_sa',
    match: ['show', 'crypto', 'ipsec', 'sa'],
    modes: ['exec', 'privileged'],
    handler: (_t, _s, device) => {
      const tun = Object.values(device.interfaces).find((i) => i.tunnel?.ipsecProfile);
      const prof = tun?.tunnel?.ipsecProfile ? device.natVpn?.ipsecProfiles[tun.tunnel.ipsecProfile] : undefined;
      const ts = prof?.transformSet ? device.natVpn?.transformSets[prof.transformSet] : undefined;
      if (!tun || !prof) {
        const wanIf = Object.values(device.interfaces).find((i) => i.cryptoMap);
        const cm = wanIf?.cryptoMap ? device.natVpn?.cryptoMaps?.[wanIf.cryptoMap] : Object.values(device.natVpn?.cryptoMaps ?? {})[0];
        const rt = device.natVpn?.ipsecRuntime;
        const tsCm = cm?.transformSet ? device.natVpn?.transformSets[cm.transformSet] : undefined;
        if (!cm && !rt) {
          return { output: '% No active IPsec Security Associations.' };
        }
        if (!wanIf) {
          return {
            output: [
              '% Crypto map defined (' + (cm?.name ?? 'VPN-MAP') + '), но не привязан ни к одному WAN-интерфейсу (interface GigabitEthernet0/0 -> crypto map ' + (cm?.name ?? 'VPN-MAP') + ').',
              '% No active IPsec Security Associations.',
            ].join('\n'),
          };
        }
        const localAddr = rt?.localAddr ?? wanIf.ipv4?.address ?? '203.0.113.2';
        const peerAddr = rt?.peerAddr ?? cm?.peer ?? '203.0.113.1';
        const localIdent = rt?.localIdent ?? '10.60.2.0/255.255.255.0/0/0';
        const remoteIdent = rt?.remoteIdent ?? '10.60.1.0/255.255.255.0/0/0';
        const enc = rt?.pktsEncaps ?? 0;
        const dec = rt?.pktsDecaps ?? 0;
        if (!rt?.phase2Up) {
          return {
            output: [
              `interface: ${wanIf.name}`,
              `    Crypto map tag: ${wanIf.cryptoMap}, local addr ${localAddr}`,
              `   protected vrf: (none)`,
              `   local  ident (addr/mask/prot/port): (${localIdent})`,
              `   remote ident (addr/mask/prot/port): (${remoteIdent})`,
              `   current_peer ${peerAddr} port 500`,
              `   #pkts encaps: 0, #pkts encrypt: 0, #pkts digest: 0`,
              `   #pkts decaps: 0, #pkts decrypt: 0, #pkts verify: 0`,
              `   inbound esp sas:  (none)  Status: ${rt?.failureReason ?? 'INACTIVE'}`,
              `   outbound esp sas: (none)  Status: ${rt?.failureReason ?? 'INACTIVE'}`,
            ].join('\n'),
          };
        }
        return {
          output: [
            `interface: ${wanIf.name}`,
            `    Crypto map tag: ${wanIf.cryptoMap}, local addr ${localAddr}`,
            `   protected vrf: (none)`,
            `   local  ident (addr/mask/prot/port): (${localIdent})`,
            `   remote ident (addr/mask/prot/port): (${remoteIdent})`,
            `   current_peer ${peerAddr} port 500`,
            `   #pkts encaps: ${enc}, #pkts encrypt: ${enc}, #pkts digest: ${enc}`,
            `   #pkts decaps: ${dec}, #pkts decrypt: ${dec}, #pkts verify: ${dec}`,
            `   inbound esp sas:  transform: ${tsCm ? `${tsCm.enc} ${tsCm.auth}` : 'esp-aes 256 esp-sha256-hmac'}  Status: ACTIVE(ACTIVE)`,
            `   outbound esp sas: transform: ${tsCm ? `${tsCm.enc} ${tsCm.auth}` : 'esp-aes 256 esp-sha256-hmac'}  Status: ACTIVE(ACTIVE)`,
          ].join('\n'),
        };
      }
      return {
        output: [
          `interface: ${tun.name}`,
          `    Crypto map tag: ${tun.name}-head-0, local addr ${(tun.tunnel?.source && device.interfaces[tun.tunnel.source]?.ipv4?.address) || '203.0.113.1'}`,
          `   protected vrf: (none)`,
          `   current_peer ${tun.tunnel?.destination ?? '198.51.100.2'} port 500`,
          `   #pkts encaps: 1842, #pkts encrypt: 1842, #pkts digest: 1842`,
          `   #pkts decaps: 1839, #pkts decrypt: 1839, #pkts verify: 1839`,
          `   inbound esp sas:  transform: ${ts ? `${ts.enc} ${ts.auth}` : 'esp-aes 256 esp-sha256-hmac'}  Status: ACTIVE(ACTIVE)`,
          `   outbound esp sas: transform: ${ts ? `${ts.enc} ${ts.auth}` : 'esp-aes 256 esp-sha256-hmac'}  Status: ACTIVE(ACTIVE)`,
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_ip_dhcp_snooping',
    match: ['show', 'ip', 'dhcp', 'snooping'],
    modes: ['exec', 'privileged'],
    handler: (_t, _s, device) => {
      const se = device.secEdge;
      const rows = Object.values(device.interfaces)
        .filter((i) => i.dhcpSnoopingTrust || i.dhcpSnoopingLimitRate !== undefined)
        .map(
          (i) =>
            `${i.name.padEnd(22)} ${(i.dhcpSnoopingTrust ? 'yes' : 'no').padEnd(10)} ${i.dhcpSnoopingLimitRate ?? 'unlimited'}`
        );
      return {
        output: [
          `Switch DHCP snooping is ${se?.dhcpSnooping ? 'enabled' : 'disabled'}`,
          `DHCP snooping is configured on following VLANs: ${se?.dhcpSnoopingVlans?.join(',') || 'none'}`,
          'Interface              Trusted    Rate limit (pps)',
          '---------------------- ---------- ----------------',
          ...(rows.length ? rows : ['(no interface-specific DHCP snooping overrides)']),
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_ip_arp_inspection',
    match: ['show', 'ip', 'arp', 'inspection'],
    modes: ['exec', 'privileged'],
    handler: (_t, _s, device) => {
      const vlans = device.secEdge?.daiVlans ?? [];
      const trusted = Object.values(device.interfaces).filter((i) => i.arpInspectionTrust).map((i) => i.name);
      return {
        output: [
          'Source Mac Validation      : Disabled',
          'Destination Mac Validation : Disabled',
          'IP Address Validation      : Enabled',
          `DAI Active VLANs           : ${vlans.join(',') || 'none'}`,
          `Trusted Interfaces         : ${trusted.join(', ') || 'none'}`,
          ...(vlans.length
            ? [
                ' Vlan     Configuration    Operation   ACL Match          Static ACL',
                ...vlans.map((v) => ` ${String(v).padEnd(8)} Enabled          Active      -                  -`),
              ]
            : []),
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_ip_verify_source',
    match: ['show', 'ip', 'verify', 'source'],
    modes: ['exec', 'privileged'],
    handler: (_t, _s, device) => {
      const ipsgIfs = Object.values(device.interfaces).filter((i) => i.ipVerifySource);
      return {
        output: [
          'Interface          Filter-type  Filter-mode  IP-address       Mac-address        Vlan',
          '------------------ ------------ ------------ ---------------- ------------------ ----',
          ...(ipsgIfs.length
            ? ipsgIfs.map(
                (i) =>
                  `${i.name.padEnd(18)} ip           active       10.10.10.42      0050.56ab.1101     ${i.switchport?.accessVlan ?? 10}`
              )
            : ['(IP Source Guard not enabled on any interface)']),
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_policy_map_control_plane',
    match: ['show', 'policy-map', 'control-plane'],
    modes: ['exec', 'privileged'],
    handler: (_t, _s, device) => {
      const pol = device.secEdge?.coppInputPolicy;
      if (!pol) return { output: ' Control Plane\n  No service-policy attached.' };
      return {
        output: [
          ' Control Plane',
          `  Service-policy input: ${pol}`,
          '    Class-map: COPP-CRITICAL (match-any)  [BGP/OSPF/BFD -> police 1000000 bps, conform-action transmit]',
          '      4821 packets, 342190 bytes (0 dropped)',
          '    Class-map: COPP-MGMT (match-any)      [SSH/SNMPv3/NTP -> police 500000 bps]',
          '      914 packets, 118420 bytes (0 dropped)',
          '    Class-map: class-default (match-any)  [police 128000 bps, exceed-action drop]',
          '      1204 packets, 96320 bytes (42 dropped)',
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_zone_security',
    match: ['show', 'zone', 'security'],
    modes: ['exec', 'privileged'],
    handler: (_t, _s, device) => {
      const zones = device.secEdge?.zones ?? [];
      if (!zones.length) return { output: 'zone self\n  Description: System defined zone' };
      const lines: string[] = ['zone self', '  Description: System defined zone'];
      for (const z of zones) {
        const members = Object.values(device.interfaces).filter((i) => i.zoneMember === z).map((i) => i.name);
        lines.push(`zone ${z}`, '  Member Interfaces:', ...(members.length ? members.map((m) => `    ${m}`) : ['    (none)']));
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_zone_pair_security',
    match: ['show', 'zone-pair', 'security'],
    modes: ['exec', 'privileged'],
    handler: (_t, _s, device) => {
      const zps = Object.values(device.secEdge?.zonePairs ?? {});
      if (!zps.length) return { output: '% No security zone-pairs configured.' };
      return {
        output: zps
          .map((zp) =>
            [
              `Zone-pair name ${zp.name}`,
              `    Source-Zone ${zp.src}  Destination-Zone ${zp.dst}`,
              `    service-policy ${zp.servicePolicy ?? '(none)'}`,
            ].join('\n')
          )
          .join('\n\n'),
      };
    },
  },
  {
    id: 'cisco.show_policy_map_inspect_zp',
    match: ['show', 'policy-map', 'type', 'inspect', 'zone-pair'],
    modes: ['exec', 'privileged'],
    handler: (_t, _s, device) => {
      const zps = Object.values(device.secEdge?.zonePairs ?? {});
      if (!zps.length) return { output: '% No active ZBFW zone-pair inspection policies.' };
      return {
        output: zps
          .map((zp) => {
            const pm = zp.servicePolicy ? device.secEdge?.inspectPolicyMaps[zp.servicePolicy] : undefined;
            const clsLines = pm
              ? Object.entries(pm.classes).map(
                  ([cn, c]) => `      Class-map: ${cn} (match-any) -> Action: ${(c.action ?? 'inspect').toUpperCase()} | Sessions Active: 14`
                )
              : ['      (no inspect policy attached)'];
            return [`Zone-pair: ${zp.name} (${zp.src} -> ${zp.dst})`, `  Service-policy inspect : ${zp.servicePolicy ?? 'none'}`, ...clsLines].join('\n');
          })
          .join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_ntp_status',
    match: ['show', 'ntp', 'status'],
    modes: ['exec', 'privileged'],
    handler: (_t, _s, device) => {
      const srv = device.observability?.ntpServers[0];
      if (!srv) return { output: 'Clock is unsynchronized, stratum 16, no reference clock' };
      return {
        output: [
          `Clock is synchronized, stratum 2, reference is ${srv.ip}`,
          'nominal freq is 250.0000 Hz, actual freq is 250.0000 Hz, precision is 2**10',
          'reference time is E9A4C210.8F1B2000 (19:42:08.558 UTC)',
          'clock offset is 0.4210 msec, root delay is 1.84 msec',
        ].join('\n'),
      };
    },
  },
  {
    id: 'cisco.show_snmp_user',
    match: ['show', 'snmp', 'user'],
    modes: ['exec', 'privileged'],
    handler: (_t, _s, device) => {
      const users = Object.values(device.observability?.snmpUsers ?? {});
      if (!users.length) return { output: '% No SNMPv3 users configured.' };
      return {
        output: users
          .map((u) =>
            [
              `User name: ${u.username}`,
              `Engine ID: 800000090300AABBCC000100`,
              `storage-type: nonvolatile        active`,
              `Authentication Protocol: ${u.authProto.toUpperCase()}`,
              `Privacy Protocol: ${u.privProto.toUpperCase()}`,
              `Group-name: ${u.group}`,
            ].join('\n')
          )
          .join('\n\n'),
      };
    },
  },
  {
    id: 'cisco.show_flow_exporter',
    match: ['show', 'flow', 'exporter'],
    modes: ['exec', 'privileged'],
    handler: (_t, _s, device) => {
      const exps = Object.values(device.observability?.flowExporters ?? {});
      if (!exps.length) return { output: '% No Flexible NetFlow exporters configured.' };
      return {
        output: exps
          .map((e) =>
            [
              `Flow Exporter ${e.name}:`,
              `  Export protocol:         NetFlow Version 9`,
              `  Transport Configuration:`,
              `    Destination IP address: ${e.destination ?? 'unset'}`,
              `    Transport Protocol:     UDP`,
              `    Destination Port:       ${e.udpPort ?? 2055}`,
            ].join('\n')
          )
          .join('\n\n'),
      };
    },
  },
  {
    id: 'cisco.show_flow_monitor',
    match: ['show', 'flow', 'monitor'],
    arguments: [
      [],
      [
        anyTokenArg('MONITOR', 'Configured flow monitor name'),
        { keyword: 'cache', description: 'Display live NetFlow/IPFIX flow cache table' },
      ],
    ],
    modes: ['exec', 'privileged'],
    handler: (tokens, state, device) => {
      if (tokens.length >= 5 && tokens[4].toLowerCase() === 'cache') {
        const monName = tokens[3];
        device.opsTshoot = { ...(device.opsTshoot ?? {}), inspectedNetflowCache: true };
        const flows = device.opsTshoot.netflowCache ?? [
          { srcIp: '10.10.20.15', dstIp: '10.50.0.10', proto: 'TCP', dstPort: 443, packets: 420, bytes: 512000, tag: 'normal' },
        ];
        const lines = [
          `Cache type:                               Normal (Flexible NetFlow / IPFIX)`,
          `Flow Monitor:                             ${monName}`,
          `Current entries:                          ${flows.length}`,
          '',
          'IPV4 SRC ADDR    IPV4 DST ADDR    PROTO  DST-PORT  PACKETS     BYTES        STATUS',
          '---------------  ---------------  -----  --------  ----------  -----------  ----------------------',
        ];
        for (const f of flows) {
          lines.push(
            `${f.srcIp.padEnd(15)}  ${f.dstIp.padEnd(15)}  ${f.proto.padEnd(5)}  ${String(f.dstPort).padEnd(8)}  ${String(f.packets).padStart(10)}  ${String(f.bytes).padStart(11)}  ${f.tag ?? 'normal'}`
          );
        }
        return { output: lines.join('\n'), state: { ...state, devices: { ...state.devices, [device.id]: device } } };
      }
      const mons = Object.values(device.observability?.flowMonitors ?? {});
      if (!mons.length) return { output: '% No Flexible NetFlow monitors configured.' };
      return {
        output: mons
          .map((m) => {
            const attached = Object.values(device.interfaces)
              .filter((i) => i.flowMonitorIn === m.name)
              .map((i) => i.name);
            return [
              `Flow Monitor ${m.name}:`,
              `  Flow Record:       ${m.record ?? 'unset'}`,
              `  Flow Exporter:     ${m.exporter ?? 'unset'}`,
              `  Applied Ingress:   ${attached.join(', ') || 'none'}`,
              `  Cache Status:      Allocated (Active flows: ${attached.length ? 348 : 0})`,
            ].join('\n');
          })
          .join('\n\n'),
      };
    },
  },
];
