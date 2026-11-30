import { ipv4Argument, vlanArgument, wordArgument } from './arguments';
import {
  CommandArgument,
  CommandSpec,
  DeviceState,
  NetworkState,
  WirelessWlcConfig,
} from '../../engine/types';

function commitDevice(state: NetworkState, device: DeviceState): NetworkState {
  return { ...state, devices: { ...state.devices, [device.id]: device } };
}

function ensureWireless(device: DeviceState): WirelessWlcConfig {
  if (!device.wireless) {
    device.wireless = {};
  }
  return device.wireless;
}

const hasWlanCtx = (d: DeviceState) => Boolean(d.modeCtx.wlanProfileName && d.wireless?.wlans?.[d.modeCtx.wlanProfileName]);
const hasPolicyCtx = (d: DeviceState) => Boolean(d.modeCtx.wirelessPolicyName && d.wireless?.policyProfiles?.[d.modeCtx.wirelessPolicyName]);
const hasTagCtx = (d: DeviceState) => Boolean(d.modeCtx.wirelessTagName && d.wireless?.policyTags?.[d.modeCtx.wirelessTagName]);
const hasFlexCtx = (d: DeviceState) => Boolean(d.modeCtx.wirelessFlexName && d.wireless?.flexProfiles?.[d.modeCtx.wirelessFlexName]);

const poeMwArg: CommandArgument = {
  name: '<4000-60000>',
  description: 'Maximum PoE/PoE+/UPOE power budget in milliwatts (e.g. 30000)',
  validate: (v) => /^\d+$/.test(v) && Number(v) >= 4000 && Number(v) <= 60000,
};

const wlanIdArg: CommandArgument = {
  name: '<1-512>',
  description: 'WLAN ID (1-512)',
  validate: (v) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 512,
};

const channelWidthArg: CommandArgument = {
  name: '20|40|80',
  description: '5 GHz RRM channel width (MHz)',
  validate: (v) => v === '20' || v === '40' || v === '80',
};

export const ciscoWirelessWlcCommands: CommandSpec[] = [
  // ── 1. Access Switch AP Port Preparation (PoE/PoE+, CDP, LLDP) ──
  {
    id: 'cisco.wlc_lldp_run',
    match: ['lldp', 'run'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      ensureWireless(device).lldpRun = true;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_cdp_run',
    match: ['cdp', 'run'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      ensureWireless(device).cdpRun = true;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_power_inline',
    match: ['power', 'inline'],
    arguments: [
      [{ keyword: 'auto', description: 'Automatically negotiate PoE/PoE+ power' }],
      [
        { keyword: 'auto', description: 'Auto negotiate PoE with max cap' },
        { keyword: 'max', description: 'Maximum power allocation in mW' },
        poeMwArg,
      ],
      [
        { keyword: 'static', description: 'Pre-allocate static PoE budget' },
        { keyword: 'max', description: 'Static power allocation in mW' },
        poeMwArg,
      ],
      [{ keyword: 'never', description: 'Disable PoE on interface' }],
    ],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const mode = tokens[2].toLowerCase() as 'auto' | 'static' | 'never';
      const maxMw = tokens[3]?.toLowerCase() === 'max' && tokens[4] ? Number(tokens[4]) : mode === 'auto' ? 30000 : 0;
      const prev = device.interfaces[ifName];
      const drawnMw = mode === 'never' ? 0 : Math.min(maxMw, 25500);
      device.interfaces = {
        ...device.interfaces,
        [ifName]: {
          ...prev,
          poe: {
            mode,
            maxMw,
            drawnMw,
            deviceClass: mode === 'never' ? 'n/a' : maxMw >= 25500 ? '4 (PoE+ 802.3at)' : '3 (802.3af)',
          },
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_cdp_enable',
    match: ['cdp', 'enable'],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], cdpEnabled: true },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_lldp_transmit',
    match: ['lldp', 'transmit'],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], lldpTransmit: true },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_lldp_receive',
    match: ['lldp', 'receive'],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], lldpReceive: true },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 2. Cisco Catalyst 9800 WLC — WLAN Profile (SSID, WPA2/WPA3, 802.1X, 802.11r/k/v) ──
  {
    id: 'cisco.wlc_wlan',
    match: ['wlan'],
    arguments: [[wordArgument, wlanIdArg, wordArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const profileName = tokens[1];
      const wlanId = Number(tokens[2]);
      const ssid = tokens[3];
      const w = ensureWireless(device);
      const existing = w.wlans?.[profileName];
      w.wlans = {
        ...(w.wlans ?? {}),
        [profileName]: existing
          ? { ...existing, wlanId, ssid }
          : { profileName, wlanId, ssid, shutdown: true },
      };
      device.modeCtx = { mode: 'config-wlan', wlanProfileName: profileName };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_wlan_sec_psk',
    match: ['security', 'wpa', 'psk', 'set-key', 'ascii', '0'],
    arguments: [[wordArgument]],
    modes: ['config-wlan'],
    minPrivilege: 15,
    available: hasWlanCtx,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.wlanProfileName!;
      const psk = tokens[6];
      if (psk.length < 8) {
        return { output: '% WPA2/WPA3 PSK passphrase must be at least 8 characters.', error: true };
      }
      const w = ensureWireless(device);
      const prev = w.wlans![name];
      w.wlans = {
        ...(w.wlans ?? {}),
        [name]: {
          ...prev,
          psk,
          securityMode: prev.securityMode === 'wpa3-psk' ? 'wpa3-psk' : 'wpa2-psk',
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_wlan_sec_wpa',
    match: ['security', 'wpa'],
    arguments: [
      [{ keyword: 'wpa2', description: 'Enable WPA2 (AES-CCMP)' }],
      [{ keyword: 'wpa3', description: 'Enable WPA3 (SAE / Enterprise 192-bit)' }],
    ],
    modes: ['config-wlan'],
    minPrivilege: 15,
    available: hasWlanCtx,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.wlanProfileName!;
      const ver = tokens[2].toLowerCase();
      const w = ensureWireless(device);
      const prev = w.wlans![name];
      const isDot1x = Boolean(prev.authList);
      w.wlans = {
        ...(w.wlans ?? {}),
        [name]: {
          ...prev,
          securityMode:
            ver === 'wpa3'
              ? isDot1x
                ? 'wpa3-dot1x'
                : 'wpa3-psk'
              : isDot1x
              ? 'wpa2-dot1x'
              : 'wpa2-psk',
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_wlan_sec_dot1x',
    match: ['security', 'dot1x', 'authentication-list'],
    arguments: [[wordArgument]],
    modes: ['config-wlan'],
    minPrivilege: 15,
    available: hasWlanCtx,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.wlanProfileName!;
      const authList = tokens[3];
      const w = ensureWireless(device);
      const prev = w.wlans![name];
      w.wlans = {
        ...(w.wlans ?? {}),
        [name]: {
          ...prev,
          authList,
          securityMode: prev.securityMode === 'wpa3-psk' || prev.securityMode === 'wpa3-dot1x' ? 'wpa3-dot1x' : 'wpa2-dot1x',
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_wlan_sec_ft',
    match: ['security', 'ft'],
    modes: ['config-wlan'],
    minPrivilege: 15,
    available: hasWlanCtx,
    handler: (_tokens, state, device) => {
      const name = device.modeCtx.wlanProfileName!;
      const w = ensureWireless(device);
      w.wlans = {
        ...(w.wlans ?? {}),
        [name]: { ...w.wlans![name], fastTransition80211r: true },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_wlan_dot11k',
    match: ['radio', 'policy', 'dot11k'],
    modes: ['config-wlan'],
    minPrivilege: 15,
    available: hasWlanCtx,
    handler: (_tokens, state, device) => {
      const name = device.modeCtx.wlanProfileName!;
      const w = ensureWireless(device);
      w.wlans = {
        ...(w.wlans ?? {}),
        [name]: { ...w.wlans![name], dot11k: true },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_wlan_bss_transition',
    match: ['bss-transition'],
    modes: ['config-wlan'],
    minPrivilege: 15,
    available: hasWlanCtx,
    handler: (_tokens, state, device) => {
      const name = device.modeCtx.wlanProfileName!;
      const w = ensureWireless(device);
      w.wlans = {
        ...(w.wlans ?? {}),
        [name]: { ...w.wlans![name], bssTransition80211v: true },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_no_shutdown',
    match: ['no', 'shutdown'],
    modes: ['config-wlan', 'config-wireless-policy'],
    minPrivilege: 15,
    available: (d) => hasWlanCtx(d) || hasPolicyCtx(d),
    handler: (_tokens, state, device) => {
      const w = ensureWireless(device);
      if (device.modeCtx.mode === 'config-wlan' && device.modeCtx.wlanProfileName) {
        const n = device.modeCtx.wlanProfileName;
        w.wlans = { ...(w.wlans ?? {}), [n]: { ...w.wlans![n], shutdown: false } };
      } else if (device.modeCtx.mode === 'config-wireless-policy' && device.modeCtx.wirelessPolicyName) {
        const n = device.modeCtx.wirelessPolicyName;
        w.policyProfiles = { ...(w.policyProfiles ?? {}), [n]: { ...w.policyProfiles![n], shutdown: false } };
      }
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_shutdown',
    match: ['shutdown'],
    modes: ['config-wlan', 'config-wireless-policy'],
    minPrivilege: 15,
    available: (d) => hasWlanCtx(d) || hasPolicyCtx(d),
    handler: (_tokens, state, device) => {
      const w = ensureWireless(device);
      if (device.modeCtx.mode === 'config-wlan' && device.modeCtx.wlanProfileName) {
        const n = device.modeCtx.wlanProfileName;
        w.wlans = { ...(w.wlans ?? {}), [n]: { ...w.wlans![n], shutdown: true } };
      } else if (device.modeCtx.mode === 'config-wireless-policy' && device.modeCtx.wirelessPolicyName) {
        const n = device.modeCtx.wirelessPolicyName;
        w.policyProfiles = { ...(w.policyProfiles ?? {}), [n]: { ...w.policyProfiles![n], shutdown: true } };
      }
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 3. Policy Profile (Local Mode vs FlexConnect, ISE AAA Override, Fabric VN/SGT) ──
  {
    id: 'cisco.wlc_policy_profile',
    match: ['wireless', 'profile', 'policy'],
    arguments: [[wordArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[3];
      const w = ensureWireless(device);
      if (!w.policyProfiles?.[name]) {
        w.policyProfiles = {
          ...(w.policyProfiles ?? {}),
          [name]: { name, shutdown: true, centralSwitching: true, centralDhcp: true },
        };
      }
      device.modeCtx = { mode: 'config-wireless-policy', wirelessPolicyName: name };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_policy_vlan',
    match: ['vlan'],
    arguments: [[vlanArgument]],
    modes: ['config-wireless-policy'],
    minPrivilege: 15,
    available: hasPolicyCtx,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.wirelessPolicyName!;
      const vlanId = Number(tokens[1]);
      const w = ensureWireless(device);
      w.policyProfiles = {
        ...(w.policyProfiles ?? {}),
        [name]: { ...w.policyProfiles![name], vlanId },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_policy_central_switching',
    match: ['central', 'switching'],
    modes: ['config-wireless-policy'],
    minPrivilege: 15,
    available: hasPolicyCtx,
    handler: (_tokens, state, device) => {
      const name = device.modeCtx.wirelessPolicyName!;
      const w = ensureWireless(device);
      w.policyProfiles = {
        ...(w.policyProfiles ?? {}),
        [name]: { ...w.policyProfiles![name], centralSwitching: true },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_policy_no_central_switching',
    match: ['no', 'central', 'switching'],
    modes: ['config-wireless-policy'],
    minPrivilege: 15,
    available: hasPolicyCtx,
    handler: (_tokens, state, device) => {
      const name = device.modeCtx.wirelessPolicyName!;
      const w = ensureWireless(device);
      w.policyProfiles = {
        ...(w.policyProfiles ?? {}),
        [name]: { ...w.policyProfiles![name], centralSwitching: false },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_policy_no_central_dhcp',
    match: ['no', 'central', 'dhcp'],
    modes: ['config-wireless-policy'],
    minPrivilege: 15,
    available: hasPolicyCtx,
    handler: (_tokens, state, device) => {
      const name = device.modeCtx.wirelessPolicyName!;
      const w = ensureWireless(device);
      w.policyProfiles = {
        ...(w.policyProfiles ?? {}),
        [name]: { ...w.policyProfiles![name], centralDhcp: false },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_policy_aaa_override',
    match: ['aaa-override'],
    modes: ['config-wireless-policy'],
    minPrivilege: 15,
    available: hasPolicyCtx,
    handler: (_tokens, state, device) => {
      const name = device.modeCtx.wirelessPolicyName!;
      const w = ensureWireless(device);
      w.policyProfiles = {
        ...(w.policyProfiles ?? {}),
        [name]: { ...w.policyProfiles![name], aaaOverride: true },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_policy_radius_profiling',
    match: ['radius-profiling'],
    modes: ['config-wireless-policy'],
    minPrivilege: 15,
    available: hasPolicyCtx,
    handler: (_tokens, state, device) => {
      const name = device.modeCtx.wirelessPolicyName!;
      const w = ensureWireless(device);
      w.policyProfiles = {
        ...(w.policyProfiles ?? {}),
        [name]: { ...w.policyProfiles![name], radiusProfiling: true },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_policy_fabric_vn',
    match: ['fabric', 'vn'],
    arguments: [[wordArgument]],
    modes: ['config-wireless-policy'],
    minPrivilege: 15,
    available: hasPolicyCtx,
    handler: (tokens, state, device) => {
      const name = device.modeCtx.wirelessPolicyName!;
      const vn = tokens[2];
      const w = ensureWireless(device);
      w.policyProfiles = {
        ...(w.policyProfiles ?? {}),
        [name]: { ...w.policyProfiles![name], fabricVn: vn },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_policy_sgt_dynamic',
    match: ['sgt-policy', 'dynamic'],
    modes: ['config-wireless-policy'],
    minPrivilege: 15,
    available: hasPolicyCtx,
    handler: (_tokens, state, device) => {
      const name = device.modeCtx.wirelessPolicyName!;
      const w = ensureWireless(device);
      w.policyProfiles = {
        ...(w.policyProfiles ?? {}),
        [name]: { ...w.policyProfiles![name], dynamicSgt: true },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 4. Policy Tag & FlexConnect Profile ──
  {
    id: 'cisco.wlc_tag_policy',
    match: ['wireless', 'tag', 'policy'],
    arguments: [[wordArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const tagName = tokens[3];
      const w = ensureWireless(device);
      if (!w.policyTags?.[tagName]) {
        w.policyTags = { ...(w.policyTags ?? {}), [tagName]: {} };
      }
      device.modeCtx = { mode: 'config-wireless-tag', wirelessTagName: tagName };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_tag_bind_wlan',
    match: ['wlan'],
    arguments: [[wordArgument, { keyword: 'policy', description: 'Map WLAN to Policy Profile' }, wordArgument]],
    modes: ['config-wireless-tag'],
    minPrivilege: 15,
    available: hasTagCtx,
    handler: (tokens, state, device) => {
      const tagName = device.modeCtx.wirelessTagName!;
      const wlanProfile = tokens[1];
      const policyProfile = tokens[3];
      const w = ensureWireless(device);
      w.policyTags = {
        ...(w.policyTags ?? {}),
        [tagName]: { ...(w.policyTags?.[tagName] ?? {}), [wlanProfile]: policyProfile },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_flex_profile',
    match: ['wireless', 'profile', 'flex'],
    arguments: [[wordArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const flexName = tokens[3];
      const w = ensureWireless(device);
      if (!w.flexProfiles?.[flexName]) {
        w.flexProfiles = { ...(w.flexProfiles ?? {}), [flexName]: { name: flexName, vlanMappings: {} } };
      }
      device.modeCtx = { mode: 'config-wireless-flex', wirelessFlexName: flexName };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_flex_native_vlan',
    match: ['native-vlan-id'],
    arguments: [[vlanArgument]],
    modes: ['config-wireless-flex'],
    minPrivilege: 15,
    available: hasFlexCtx,
    handler: (tokens, state, device) => {
      const flexName = device.modeCtx.wirelessFlexName!;
      const nativeVlanId = Number(tokens[1]);
      const w = ensureWireless(device);
      w.flexProfiles = {
        ...(w.flexProfiles ?? {}),
        [flexName]: { ...w.flexProfiles![flexName], nativeVlanId },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_flex_vlan_name',
    match: ['vlan-name'],
    arguments: [[wordArgument, { keyword: 'vlan-id', description: 'Local branch VLAN ID' }, vlanArgument]],
    modes: ['config-wireless-flex'],
    minPrivilege: 15,
    available: hasFlexCtx,
    handler: (tokens, state, device) => {
      const flexName = device.modeCtx.wirelessFlexName!;
      const vName = tokens[1];
      const vId = Number(tokens[3]);
      const w = ensureWireless(device);
      const prev = w.flexProfiles![flexName];
      w.flexProfiles = {
        ...(w.flexProfiles ?? {}),
        [flexName]: { ...prev, vlanMappings: { ...(prev.vlanMappings ?? {}), [vName]: vId } },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 5. RRM (5 GHz DCA/TPC/Channel Width), ISE RADIUS & SD-Access Fabric Wireless ──
  {
    id: 'cisco.wlc_rrm_dca',
    match: ['ap', 'dot11', '5ghz', 'rrm', 'channel', 'dca'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const w = ensureWireless(device);
      w.rrm5ghz = { ...(w.rrm5ghz ?? {}), dcaAuto: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_rrm_tpc',
    match: ['ap', 'dot11', '5ghz', 'rrm', 'txpower', 'auto'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const w = ensureWireless(device);
      w.rrm5ghz = { ...(w.rrm5ghz ?? {}), tpcAuto: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_rrm_width',
    match: ['ap', 'dot11', '5ghz', 'rrm', 'channel', 'width'],
    arguments: [[channelWidthArg]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const w = ensureWireless(device);
      w.rrm5ghz = { ...(w.rrm5ghz ?? {}), channelWidth: Number(tokens[6]) as 20 | 40 | 80 };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.wlc_fabric_enable',
    match: ['wireless', 'fabric', 'enable'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      ensureWireless(device).fabricEnabled = true;
      return {
        output: 'INFO: SD-Access Fabric-Enabled Wireless control-plane (LISP/VXLAN) activated on WLC 9800.',
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.wlc_radius_server_ise',
    match: ['radius', 'server'],
    arguments: [
      [
        wordArgument,
        { keyword: 'address', description: 'RADIUS / Cisco ISE IPv4 address' },
        { keyword: 'ipv4', description: 'IPv4 transport' },
        ipv4Argument,
        { keyword: 'auth-list', description: '802.1X authentication method list' },
        wordArgument,
      ],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      ensureWireless(device).iseRadiusServer = {
        name: tokens[2],
        ip: tokens[5],
        authList: tokens[7],
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },

  // ── 6. Show & Verification Commands ──
  {
    id: 'cisco.show_power_inline',
    match: ['show', 'power', 'inline'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const poeIfs = Object.values(device.interfaces).filter((i) => i.poe || /ap/i.test(i.description ?? ''));
      const rows = poeIfs.length ? poeIfs : Object.values(device.interfaces).slice(0, 4);
      const lines = [
        'Interface Admin  Oper       Power   Device              Class Max',
        '                            (Watts)',
        '--------- ------ ---------- ------- ------------------- ----- ----',
      ];
      for (const i of rows) {
        const admin = i.poe?.mode ?? 'auto';
        const maxW = ((i.poe?.maxMw ?? 15400) / 1000).toFixed(1);
        const drawnW = admin === 'never' ? '0.0' : ((i.poe?.drawnMw ?? 15400) / 1000).toFixed(1);
        const oper = admin === 'never' ? 'off' : Number(maxW) < 25.5 && /ap/i.test(i.description ?? '') ? 'fault-low' : 'on';
        const devLabel = /ap/i.test(i.description ?? '') ? 'C9130AXI-E' : 'n/a';
        const cls = i.poe?.deviceClass?.split(' ')[0] ?? '3';
        lines.push(
          `${i.name.replace('GigabitEthernet', 'Gi').replace('FastEthernet', 'Fa').padEnd(10)}${admin.padEnd(7)}${oper.padEnd(11)}${drawnW.padEnd(8)}${devLabel.padEnd(20)}${cls.padEnd(6)}${maxW}`
        );
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_lldp_neighbors',
    match: ['show', 'lldp', 'neighbors'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      if (!device.wireless?.lldpRun) {
        return { output: '% LLDP is not enabled (configure "lldp run" globally).' };
      }
      const apIfs = Object.values(device.interfaces).filter((i) => i.lldpTransmit || i.lldpReceive || /ap/i.test(i.description ?? ''));
      const lines = [
        'Capability codes: (R) Router, (B) Bridge, (W) WLAN Access Point',
        'Device ID           Local Intf     Hold-time  Capability      Port ID',
      ];
      for (const i of apIfs) {
        const negotiated = i.lldpTransmit && i.lldpReceive && (i.poe?.maxMw ?? 0) >= 25500;
        lines.push(
          `${('AP-9130-' + i.name.slice(-3)).padEnd(20)}${i.name.replace('GigabitEthernet', 'Gi').padEnd(15)}120        ${negotiated ? 'W (PoE+ 25.5W)' : 'W (Low-Power!)'}  Gi0`
        );
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.show_wlan_summary',
    match: ['show', 'wlan', 'summary'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, state, device) => {
      const w = ensureWireless(device);
      w.inspectedWireless = true;
      const wlans = Object.values(w.wlans ?? {});
      if (!wlans.length) return { output: 'Number of WLANs: 0', state: commitDevice(state, device) };
      const lines = [
        `Number of WLANs: ${wlans.length}`,
        'ID  Profile Name         SSID                 Status  Security / Roaming',
        '--- -------------------- -------------------- ------- -----------------------------',
      ];
      for (const wl of wlans) {
        const roam = [
          wl.fastTransition80211r && '11r',
          wl.dot11k && '11k',
          wl.bssTransition80211v && '11v',
        ]
          .filter(Boolean)
          .join('/');
        lines.push(
          `${String(wl.wlanId).padEnd(4)}${wl.profileName.padEnd(21)}${wl.ssid.padEnd(21)}${(wl.shutdown ? 'DOWN' : 'UP').padEnd(8)}${wl.securityMode ?? 'open'}${roam ? ` [${roam}]` : ''}`
        );
      }
      return { output: lines.join('\n'), state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.show_wireless_policy_summary',
    match: ['show', 'wireless', 'profile', 'policy', 'summary'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, state, device) => {
      const w = ensureWireless(device);
      w.inspectedWireless = true;
      const list = Object.values(w.policyProfiles ?? {});
      if (!list.length) return { output: 'Number of Policy Profiles: 0', state: commitDevice(state, device) };
      const lines = [
        `Number of Policy Profiles: ${list.length}`,
        'Policy Name          State     VLAN  Switching      AAA-Over  Fabric VN / SGT',
        '-------------------- --------- ----- -------------- --------- ----------------------',
      ];
      for (const p of list) {
        lines.push(
          `${p.name.padEnd(21)}${(p.shutdown ? 'DISABLED' : 'ENABLED').padEnd(10)}${String(p.vlanId ?? '-').padEnd(6)}${(p.centralSwitching ? 'Central(Local)' : 'Flex(Local-SW)').padEnd(15)}${(p.aaaOverride ? 'ON' : 'OFF').padEnd(10)}${p.fabricVn ? `${p.fabricVn}${p.dynamicSgt ? '+DynSGT' : ''}` : '-'}`
        );
      }
      return { output: lines.join('\n'), state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.show_wireless_tag_summary',
    match: ['show', 'wireless', 'tag', 'policy', 'summary'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, state, device) => {
      const w = ensureWireless(device);
      w.inspectedWireless = true;
      const entries = Object.entries(w.policyTags ?? {});
      if (!entries.length) return { output: 'Number of Policy Tags: 0', state: commitDevice(state, device) };
      const lines = ['Policy Tag           WLAN Profile -> Policy Profile'];
      for (const [tag, map] of entries) {
        const pairs = Object.entries(map).map(([wl, pp]) => `${wl} -> ${pp}`).join(', ') || '(empty)';
        lines.push(`${tag.padEnd(21)}${pairs}`);
      }
      return { output: lines.join('\n'), state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.show_ap_summary',
    match: ['show', 'ap', 'summary'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, state, device) => {
      const w = ensureWireless(device);
      w.inspectedWireless = true;
      const hasFlex = Object.values(w.policyProfiles ?? {}).some((p) => !p.centralSwitching);
      const mode = w.fabricEnabled ? 'Fabric-AP' : hasFlex ? 'FlexConnect' : 'Local';
      const tag = Object.keys(w.policyTags ?? {})[0] ?? 'default-policy-tag';
      return {
        output: [
          'Number of APs: 2',
          'AP Name         Model        Mode         Policy Tag           State',
          '--------------- ------------ ------------ -------------------- ----------',
          `AP-FL1-01       C9130AXI-E   ${mode.padEnd(13)}${tag.padEnd(21)}Registered`,
          `AP-FL2-02       C9130AXI-E   ${mode.padEnd(13)}${tag.padEnd(21)}Registered`,
        ].join('\n'),
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.show_rrm_5ghz_summary',
    match: ['show', 'ap', 'dot11', '5ghz', 'rrm', 'summary'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, state, device) => {
      const w = ensureWireless(device);
      w.inspectedWireless = true;
      const rrm = w.rrm5ghz;
      return {
        output: [
          '802.11a/n/ac/ax (5 GHz) Radio Resource Management (RRM) Summary',
          `  Dynamic Channel Assignment (DCA) : ${rrm?.dcaAuto ? 'AUTO (UNII-1/2e/3 clean channels 36, 44, 149)' : 'STATIC (Co-channel interference risk!)'}`,
          `  Transmit Power Control (TPC)     : ${rrm?.tpcAuto ? 'AUTO (-67 dBm cell boundary)' : 'MANUAL (100% max power — sticky clients!)'}`,
          `  Channel Width                    : ${rrm?.channelWidth ?? 20} MHz`,
        ].join('\n'),
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.show_wireless_client_summary',
    match: ['show', 'wireless', 'client', 'summary'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, state, device) => {
      const w = ensureWireless(device);
      w.inspectedWireless = true;
      const activeWlan = Object.values(w.wlans ?? {}).find((x) => !x.shutdown);
      const activePol = Object.values(w.policyProfiles ?? {}).find((x) => !x.shutdown);
      if (!activeWlan || !activePol) {
        return { output: 'Number of Clients: 0 (no active WLAN / Policy Profile)', state: commitDevice(state, device) };
      }
      const sgtInfo = activePol.aaaOverride && activePol.dynamicSgt ? 'SGT:10 (Employees-ISE)' : activePol.aaaOverride ? 'DynVLAN:30 (ISE)' : 'Static';
      return {
        output: [
          'Number of Clients: 2',
          'MAC Address    AP Name     SSID                 State  VLAN  Auth / ISE SGT',
          '-------------- ----------- -------------------- ------ ----- ----------------------',
          `a483.e711.02aa AP-FL1-01   ${activeWlan.ssid.padEnd(21)}Run    ${String(activePol.vlanId ?? 30).padEnd(6)}${activeWlan.securityMode ?? 'wpa2'} (${sgtInfo})`,
          `b827.eb99.44cc AP-FL2-02   ${activeWlan.ssid.padEnd(21)}Run    ${String(activePol.vlanId ?? 30).padEnd(6)}${activeWlan.securityMode ?? 'wpa2'} (${sgtInfo})`,
        ].join('\n'),
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.show_wireless_fabric_summary',
    match: ['show', 'wireless', 'fabric', 'summary'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, state, device) => {
      const w = ensureWireless(device);
      w.inspectedWireless = true;
      const fabPol = Object.values(w.policyProfiles ?? {}).find((p) => p.fabricVn);
      return {
        output: w.fabricEnabled
          ? [
              'Cisco SD-Access Fabric-Enabled Wireless Summary',
              `  Fabric Control Plane : ENABLED (LISP Map-Server / VXLAN Fabric APs)`,
              `  ISE RADIUS Server    : ${w.iseRadiusServer ? `${w.iseRadiusServer.name} (${w.iseRadiusServer.ip}, list ${w.iseRadiusServer.authList})` : 'NOT CONFIGURED'}`,
              `  Mapped Fabric VN     : ${fabPol?.fabricVn ?? 'NONE'}`,
              `  Dynamic SGT over Air : ${fabPol?.aaaOverride && fabPol?.dynamicSgt ? 'ACTIVE (TrustSec SGT pushed via ISE AAA-Override)' : 'INACTIVE'}`,
            ].join('\n')
          : 'Fabric-Enabled Wireless is DISABLED (enable via "wireless fabric enable").',
        state: commitDevice(state, device),
      };
    },
  },
];
