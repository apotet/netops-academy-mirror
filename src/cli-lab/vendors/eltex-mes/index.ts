import { pilotMemberFlag } from '../../engine/Lacp';
import { deriveSpanningTree } from '../../engine/SpanningTree';
import { ciscoIosCommands } from '../cisco-ios/commands';
import { ciscoIosProfile } from '../cisco-ios/profile';
import { activeLearnedMacs } from './traffic';
import { LabEngine } from '../../engine/LabEngine';
import { saveStartup } from '../../engine/ConfigPersistence';
import { inspectCommand } from '../../engine/CommandResolution';
import { interfaceStatus } from '../../engine/OperationalState';
import type {
  CommandArgument, CommandResult, CommandSpec, DeviceMode, DeviceState,
  InterfaceState, NetworkState, Scenario, VendorProfile,
} from '../../engine/types';

// Training subset: MES23xx/MES33xx 4.0.22, User Manual §§5.7, 5.10, 5.17.
// Save dialog: Eltex design guide pageId=692227855; no Cisco bare trunk-list syntax.
const SAVE = 'Overwrite file [startup-config].... (Y/N)[N] ?';
const INVALID = '% Unrecognized command.';
const INCOMPLETE = '% Incomplete command.';
const PRIV: DeviceMode[] = ['privileged'];
const EXEC: DeviceMode[] = ['exec', 'privileged'];
const CONF: DeviceMode[] = ['config'];
const SUBCONF: DeviceMode[] = ['config', 'config-if', 'config-vlan'];
const IFACE: DeviceMode[] = ['config-if'];
const VLAN: DeviceMode[] = ['config-vlan'];

export const eltexMesProfile: VendorProfile = {
  id: 'eltex-mes',
  displayName: 'Eltex MES',
  initialMode: { mode: 'exec' },
  capabilities: ['hostname', 'vlan', 'switchport-access', 'switchport-trunk', 'interface-admin', 'show-basic'],
  prompt: device => {
    const host = device.hostname || 'console';
    switch (device.modeCtx.mode) {
      case 'exec': return host + '>';
      case 'config': return host + '(config)#';
      case 'config-if': return host + '(config-if)#';
      case 'config-vlan': return host + '(config-vlan)#';
      default: return host + '#';
    }
  },
  messages: { invalid: INVALID, incomplete: INCOMPLETE, needEnable: '% Privileged EXEC mode required.' },
};

const numericPort = /^[1-8]\/0\/(?:[1-9]|[1-3][0-9]|4[0-8])$/;
const shortPort = (name: string) => name.replace(/^GigabitEthernet/i, 'gi');
const cliPort = (name: string) => name.replace(/^GigabitEthernet/i, 'gigabitethernet ');
const canonicalPort = (value: string): string | undefined => {
  const match = /^(?:(?:gi|gigabitethernet)\s*)?([1-8]\/0\/\d+)$/i.exec(value);
  return match && numericPort.test(match[1]) ? 'GigabitEthernet' + match[1] : undefined;
};
const rangeText = (values: number[]) => {
  const sorted = [...new Set(values)].sort((a, b) => a - b);
  const items: string[] = [];
  for (let i = 0; i < sorted.length;) {
    const start = sorted[i++];
    let end = start;
    while (i < sorted.length && sorted[i] === end + 1) end = sorted[i++];
    items.push(start === end ? String(start) : start + '-' + end);
  }
  return items.join(',');
};
function parseVlanList(value: string, minimum = 1): number[] | undefined {
  if (!/^\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*$/.test(value)) return;
  const ids = new Set<number>();
  for (const piece of value.split(',')) {
    const [start, end = start] = piece.split('-').map(Number);
    if (start < minimum || end > 4094 || end < start || start > 4094) return;
    for (let n = start; n <= end; n++) ids.add(n);
  }
  return [...ids].sort((a, b) => a - b);
}
const isVlan = (value: string) => /^\d{1,4}$/.test(value) && Number(value) >= 1 && Number(value) <= 4094;
const vlanIdArg: CommandArgument = { name: '<1-4094>', description: 'VLAN ID', validate: isVlan };
const vlanListArg: CommandArgument = {
  name: '<vlan-list>', description: 'Comma-separated VLAN IDs and ranges (2-4094)',
  validate: value => Boolean(parseVlanList(value, 2)),
};
const portNumberArg: CommandArgument = {
  name: '<unit/0/port>', description: 'Gigabit Ethernet port in this lab',
  validate: (value, device) => numericPort.test(value) && (!device || !!device.interfaces['GigabitEthernet' + value]),
};
const compactPortArg: CommandArgument = {
  name: '<giUnit/0/port>', description: 'Compact interface name, e.g. gi1/0/1',
  validate: (value, device) => {
    const name = canonicalPort(value);
    return /^(gi|gigabitethernet)\d/i.test(value) && !!name && (!device || !!device.interfaces[name]);
  },
};
const portArgs: CommandArgument[][] = [[{ keyword: 'gigabitethernet', description: 'Gigabit Ethernet interface' }, portNumberArg], [compactPortArg]];
const shortNameArg: CommandArgument = { name: '<name>', description: 'Name (1–32 characters)', validate: value => /^[\w.-]{1,32}$/.test(value) };
const descriptionArg: CommandArgument = { name: '<description>', description: 'Interface description (1–64 characters)', validate: value => !/[\u0000-\u001f]/.test(value), rest: true };

const success = (state: NetworkState, output = ''): CommandResult => ({ state, output });
const fail = (output = INVALID): CommandResult => ({ output, error: true });
const selectMode = (mode: DeviceMode): CommandResult => ({ output: '', modeCtx: { mode } });
const targetPort = (tokens: string[]) => canonicalPort(tokens[tokens.length - 1]);
const physical = (device: DeviceState) => Object.values(device.interfaces).filter(iface => /^GigabitEthernet/i.test(iface.name))
  .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
const portInMode = (mode: 'access' | 'trunk') => (device: DeviceState) =>
  device.interfaces[device.modeCtx.ifName ?? '']?.switchport?.mode === mode;
const vlanInterface = (device: DeviceState) => {
  const match = /^Vlan(\d+)$/.exec(device.modeCtx.ifName ?? '');
  return match ? device.vlans[Number(match[1])] : undefined;
};
function allowedText(iface: InterfaceState): string {
  const list = iface.switchport?.trunkAllowed;
  return list === undefined ? 'all' : rangeText(list) || 'none';
}
function describePort(iface: InterfaceState): string {
  return iface.switchport?.mode === 'trunk'
    ? 'Trunk (' + (iface.switchport.nativeVlan ?? 1) + ')'
    : 'Access (' + (iface.switchport?.accessVlan ?? 1) + ')';
}
type ConfigView = Pick<DeviceState, 'hostname' | 'vlans' | 'interfaces'>;
function formatConfig(device: ConfigView): string {
  const lines = ['!', 'hostname ' + device.hostname, '!'];
  const vlans = Object.values(device.vlans).filter(vlan => vlan.id > 1).sort((a, b) => a.id - b.id);
  if (vlans.length) lines.push('vlan database', ' vlan ' + rangeText(vlans.map(v => v.id)), 'exit', '!');
  for (const vlan of vlans) {
    if (vlan.name && vlan.name !== String(vlan.id) && vlan.name !== 'VLAN' + String(vlan.id).padStart(4, '0')) {
      lines.push('interface vlan ' + vlan.id, ' name ' + vlan.name, 'exit', '!');
    }
  }
  for (const iface of Object.values(device.interfaces)) {
    const group = /^Port-channel(\d+)$/.exec(iface.name);
    if (!group && !/^GigabitEthernet/.test(iface.name)) continue;
    lines.push('interface ' + (group ? 'port-channel ' + group[1] : cliPort(iface.name)));
    if (iface.channelGroup) lines.push(' channel-group ' + iface.channelGroup.id + ' mode ' +
      (iface.channelGroup.mode === 'on' ? 'on' : 'auto'));
    if (iface.description) lines.push(' description ' + iface.description);
    const sw = iface.switchport;
    if (sw?.mode === 'trunk') lines.push(' switchport mode trunk');
    if (sw?.mode === 'access') lines.push(' switchport mode access', ' switchport access vlan ' + (sw.accessVlan ?? 1));
    if (sw && (sw.mode === 'trunk' || sw.trunkAllowed !== undefined)) {
      // Show a staged trunk list even when the current mode is unset or access.
      // Showing that configuration must not imply that the port carries these VLANs.
      if ((sw.nativeVlan ?? 1) !== 1) lines.push(' switchport trunk native vlan ' + sw.nativeVlan);
      if (sw.trunkAllowed === undefined) lines.push(' switchport trunk allowed vlan all');
      else {
        const list = rangeText(sw.trunkAllowed.filter(v => v !== (sw.nativeVlan ?? 1) && v !== 1));
        if (list) lines.push(' switchport trunk allowed vlan add ' + list);
        else if (!sw.trunkAllowed.length) lines.push(' switchport trunk allowed vlan remove all');
      }
    }
    if (!iface.adminUp) lines.push(' shutdown');
    lines.push('exit', '!');
  }
  return lines.join('\n');
}
export function formatEltexRunningConfig(device: DeviceState): string {
  return formatConfig(device);
}

function showVlans(device: DeviceState, filter?: number): string {
  const lines = ['VLAN  Name                 Tagged Ports          Untagged Ports        State'];
  for (const vlan of Object.values(device.vlans).sort((a, b) => a.id - b.id)) {
    if (filter !== undefined && vlan.id !== filter) continue;
    const tagged: string[] = [], untagged: string[] = [];
    for (const iface of physical(device)) {
      const sw = iface.switchport;
      if (sw?.mode === 'trunk' && (sw.trunkAllowed === undefined || sw.trunkAllowed.includes(vlan.id))) {
        ((sw.nativeVlan ?? 1) === vlan.id ? untagged : tagged).push(shortPort(iface.name));
      } else if ((sw?.mode === 'access' || sw?.mode === 'unset') && (sw.accessVlan ?? 1) === vlan.id) {
        untagged.push(shortPort(iface.name));
      }
    }
    lines.push(String(vlan.id).padEnd(6) + (vlan.name ?? String(vlan.id)).padEnd(21) + (tagged.join(',') || '-').padEnd(22) + (untagged.join(',') || '-').padEnd(22) + (vlan.active ? 'Active' : 'Inactive'));
  }
  return lines.join('\n');
}
function showPorts(state: NetworkState, device: DeviceState, name?: string): string {
  return ['Port       Admin  Link  Mode', ...physical(device).filter(p => !name || p.name === name).map(p => {
    const status = interfaceStatus(state, device, p);
    return shortPort(p.name).padEnd(11) + (p.adminUp ? 'Up' : 'Down').padEnd(7) + (status.operUp ? 'Up' : 'Down').padEnd(6) + describePort(p);
  })].join('\n');
}
function showSwitchports(device: DeviceState, name?: string): string {
  return physical(device).filter(p => !name || p.name === name).map(p =>
    ['Port: ' + shortPort(p.name), 'Port Mode: ' + (p.switchport?.mode === 'trunk' ? 'Trunk' : 'Access'),
      'Access VLAN: ' + (p.switchport?.accessVlan ?? 1), 'Trunk Native VLAN: ' + (p.switchport?.nativeVlan ?? 1),
      'Trunking VLANs ' + (p.switchport?.mode === 'trunk' ? 'Enabled: ' : 'Configured (not active in current mode): ') + allowedText(p)].join('\n')).join('\n\n');
}

const make = (
  id: string, match: string, modes: DeviceMode[], handler: CommandSpec['handler'],
  extra: Partial<Pick<CommandSpec, 'arguments' | 'available'>> = {},
): CommandSpec => ({ id: 'eltex.' + id, match: match.split(' '), modes, handler, ...extra });
const promptSave: CommandSpec['handler'] = () => ({ output: SAVE });

export const eltexMesCommands: CommandSpec[] = [
  make('enable', 'enable', ['exec'], (_, state, device) => {
    device.privilege = 15; device.modeCtx = { mode: 'privileged' }; return success(state);
  }),
  make('disable', 'disable', PRIV, (_, state, device) => {
    device.privilege = 0; device.modeCtx = { mode: 'exec' }; return success(state);
  }),
  make('configure', 'configure', PRIV, () => selectMode('config'), { arguments: [[], [{ keyword: 'terminal' }]] }),
  make('exit', 'exit', [...EXEC, ...SUBCONF], (_, state, device) => {
    const mode = device.modeCtx.mode;
    device.modeCtx = { mode: mode === 'config-if' || mode === 'config-vlan' ? 'config' : mode === 'config' ? 'privileged' : 'exec' };
    if (device.modeCtx.mode === 'exec') device.privilege = 0;
    return success(state);
  }),
  make('end', 'end', SUBCONF, () => selectMode('privileged')),
  make('hostname', 'hostname', CONF, (tokens, state, device) => {
    device.hostname = tokens[1]; return success(state);
  }, { arguments: [[shortNameArg]] }),
  make('vlan_database', 'vlan database', CONF, () => selectMode('config-vlan')),
  make('vlan_create', 'vlan', VLAN, (tokens, state, device) => {
    const ids = parseVlanList(tokens[1], 2)!;
    for (const id of ids) {
      device.vlans[id] ??= { id, active: true };
      if (tokens[3]) device.vlans[id].name = tokens[3];
    }
    return success(state);
  }, { arguments: [[vlanListArg], [vlanListArg, { keyword: 'name' }, shortNameArg]] }),
  make('vlan_remove', 'no vlan', VLAN, (tokens, state, device) => {
    for (const id of parseVlanList(tokens[2], 2)!) {
      delete device.vlans[id];
      delete device.interfaces['Vlan' + id];
      for (const iface of physical(device)) {
        const sw = iface.switchport;
        if (!sw) continue;
        if (sw.accessVlan === id) sw.accessVlan = 1;
        if (sw.nativeVlan === id) sw.nativeVlan = 1;
        if (sw.trunkAllowed) sw.trunkAllowed = sw.trunkAllowed.filter(v => v !== id);
      }
    }
    return success(state);
  }, { arguments: [[vlanListArg]] }),
  make('interface', 'interface', CONF, tokens => ({ output: '', modeCtx: { mode: 'config-if', ifName: targetPort(tokens) } }), { arguments: portArgs }),
  make('interface_vlan', 'interface vlan', CONF, (tokens, state, device) => {
    const id = Number(tokens[2]);
    if (!device.vlans[id]) return fail('% VLAN does not exist.');
    return { output: '', modeCtx: { mode: 'config-if', ifName: 'Vlan' + id } };
  }, { arguments: [[vlanIdArg]] }),
  make('vlan_name', 'name', IFACE, (tokens, state, device) => {
    vlanInterface(device)!.name = tokens[1]; return success(state);
  }, { available: device => !!vlanInterface(device), arguments: [[shortNameArg]] }),
  make('vlan_name_default', 'no name', IFACE, (_, state, device) => {
    delete vlanInterface(device)!.name; return success(state);
  }, { available: device => !!vlanInterface(device) }),
  ...[true, false].map(up => make(up ? 'no_shutdown' : 'shutdown', up ? 'no shutdown' : 'shutdown', IFACE, (_, state, device) => {
    device.interfaces[device.modeCtx.ifName!]!.adminUp = up; return success(state);
  }, { available: device => !!device.interfaces[device.modeCtx.ifName ?? ''] })),
  make('description', 'description', IFACE, (tokens, state, device) => {
    const value = tokens.slice(1).join(' ');
    if (value.length > 64) return fail('% Description too long.');
    device.interfaces[device.modeCtx.ifName!]!.description = value; return success(state);
  }, { available: device => !!device.interfaces[device.modeCtx.ifName ?? ''], arguments: [[descriptionArg]] }),
  ...(['access', 'trunk'] as const).map(mode => make('mode_' + mode, 'switchport mode ' + mode, IFACE, (_, state, device) => {
    const sw = device.interfaces[device.modeCtx.ifName!]!.switchport!;
    if (mode === 'trunk' && sw.mode !== 'trunk') sw.trunkAllowed ??= [sw.nativeVlan ?? 1];
    if (mode === 'access') sw.accessVlan ??= 1;
    sw.mode = mode; return success(state);
  }, { available: device => !!device.interfaces[device.modeCtx.ifName ?? '']?.switchport })),
  make('access_vlan', 'switchport access vlan', IFACE, (tokens, state, device) => {
    const id = Number(tokens[3]);
    if (!device.vlans[id]) return fail('% VLAN does not exist.');
    device.interfaces[device.modeCtx.ifName!]!.switchport!.accessVlan = id; return success(state);
  }, { available: portInMode('access'), arguments: [[vlanIdArg]] }),
  make('access_vlan_default', 'no switchport access vlan', IFACE, (_, state, device) => {
    device.interfaces[device.modeCtx.ifName!]!.switchport!.accessVlan = 1; return success(state);
  }, { available: portInMode('access') }),
  make('trunk_native', 'switchport trunk native vlan', IFACE, (tokens, state, device) => {
    const sw = device.interfaces[device.modeCtx.ifName!]!.switchport!;
    const id = Number(tokens[4]);
    if (!device.vlans[id]) return fail('% VLAN does not exist.');
    if (sw.trunkAllowed) sw.trunkAllowed = [...new Set([...sw.trunkAllowed.filter(v => v !== (sw.nativeVlan ?? 1)), id])].sort((a, b) => a - b);
    sw.nativeVlan = id; return success(state);
  }, { available: portInMode('trunk'), arguments: [[vlanIdArg]] }),
  ...(['add', 'remove'] as const).map(operation => make('trunk_' + operation, 'switchport trunk allowed vlan ' + operation, IFACE, (tokens, state, device) => {
    const sw = device.interfaces[device.modeCtx.ifName!]!.switchport!;
    const input = tokens[5];
    if (input === 'all') {
      sw.trunkAllowed = operation === 'add' ? undefined : [sw.nativeVlan ?? 1];
      return success(state);
    }
    const ids = parseVlanList(input, 2)!;
    if (operation === 'add' && ids.some(id => !device.vlans[id])) return fail('% VLAN does not exist.');
    const current = new Set(sw.trunkAllowed ?? Array.from({ length: 4094 }, (_, i) => i + 1));
    for (const id of ids) {
      if (operation === 'add') current.add(id);
      else if (id !== (sw.nativeVlan ?? 1)) current.delete(id);
    }
    sw.trunkAllowed = [...current].sort((a, b) => a - b);
    return success(state);
  }, { available: portInMode('trunk'), arguments: [[vlanListArg], [{ keyword: 'all' }]] })),
  make('trunk_all', 'switchport trunk allowed vlan all', IFACE, (_, state, device) => {
    device.interfaces[device.modeCtx.ifName!]!.switchport!.trunkAllowed = undefined; return success(state);
  }, { available: portInMode('trunk') }),
  // Read-only training subset of the MES manual §5.17.5.1.
  make('show_spanning_tree', 'show spanning-tree', PRIV, (_, state, device) => {
    const tree = deriveSpanningTree(state);
    const bridge = tree.bridges[device.id];
    if (!bridge) return { output: 'No modeled Layer 2 bridge.' };
    const lines = [
      'Spanning Tree: common tree (CST)',
      `Root ID: priority ${bridge.rootBridge.priority}, address ${bridge.rootBridge.mac}`,
      `Bridge ID: priority ${bridge.bridgeId.priority}, address ${bridge.bridgeId.mac}`,
      `Root Port: ${bridge.rootPort ? shortPort(bridge.rootPort) : 'none (this bridge is root)'}`,
      `Root Path Cost: ${bridge.rootPathCost}`,
      '',
      'Port           Link   Role          State        Cost',
    ];
    for (const [name, port] of Object.entries(bridge.ports)) {
      const role = { root: 'Root', designated: 'Designated', nondesignated: 'Alternate', disabled: 'Disabled' }[port.portRole];
      const st = !port.physicalUp ? 'Down' : port.portState === 'forwarding' ? 'Forwarding' : 'Discarding';
      lines.push(shortPort(name).padEnd(15) + (port.physicalUp ? 'Up' : 'Down').padEnd(7) + role.padEnd(14) +
        st.padEnd(13) + port.pathCost);
    }
    lines.push('', 'CLI Lab: stable CST only; no BPDU exchange, timers or per-VLAN instances.');
    return { output: lines.join('\n') };
  }),
  // MES 4.0.22 §5.13, table 94. Read-only view of the modeled group.
  make('show_interfaces_channel_group', 'show interfaces channel-group', EXEC, (tokens, state, device) => {
    const group = tokens[3] ? Number(tokens[3]) : undefined;
    const rows = physical(device).filter(port => port.channelGroup &&
      (group === undefined || port.channelGroup.id === group)).map(port => {
      const flag = pilotMemberFlag(state, device.id, port.name);
      const status = flag === 'P' ? 'Selected' : flag === 'D' ? 'Down' : flag === 's' ? 'Suspended' : 'Not modeled';
      return [String(port.channelGroup!.id).padEnd(8), shortPort(port.name).padEnd(15),
        (port.channelGroup!.mode === 'on' ? 'on' : 'auto (active)').padEnd(17), status].join('');
    });
    return { output: rows.length ? ['Group   Port           Mode             Member', ...rows].join('\n') : 'No channel groups configured.' };
  }, { arguments: [[], [{ name: '<1-48>', description: 'Channel group', validate: v => /^\d+$/.test(v) && +v >= 1 && +v <= 48 }]] }),
  make('show_vlan', 'show vlan', PRIV, (_, __, device) => ({ output: showVlans(device) })),
  make('show_vlan_tag', 'show vlan tag', PRIV, (tokens, _, device) => ({ output: showVlans(device, Number(tokens[3])) }), { arguments: [[vlanIdArg]] }),
  make('show_interface', 'show interfaces', EXEC, (tokens, state, device) => ({ output: showPorts(state, device, targetPort(tokens)) }), { arguments: portArgs }),
  make('show_ports', 'show interfaces status', EXEC, (tokens, state, device) => ({ output: showPorts(state, device, tokens.length > 3 ? targetPort(tokens) : undefined) }), { arguments: [[], ...portArgs] }),
  make('show_switchport', 'show interfaces switchport', EXEC, (tokens, _, device) => ({ output: showSwitchports(device, tokens.length > 3 ? targetPort(tokens) : undefined) }), { arguments: [[], ...portArgs] }),
  make('show_version', 'show version', EXEC, () => ({
    output: 'Software version: 4.0.22\nPlatform: Eltex MES (учебная модель)',
  })),
  make('show_counters', 'show interfaces counters', EXEC, (tokens, _, device) => {
    const port = tokens.length > 3 ? targetPort(tokens) : undefined;
    const counters = device.eltexTraffic?.counters;
    const rows = physical(device).filter(iface => !port || iface.name === port).map(iface => {
      const value = counters?.[iface.name];
      return shortPort(iface.name).padEnd(11) + String(value?.rx ?? 0).padStart(12) + String(value?.tx ?? 0).padStart(14);
    });
    return { output: ['Port         InUcastPkts  OutUcastPkts', ...rows].join('\n') };
  }, { arguments: [[], ...portArgs] }),
  make('show_mac_table', 'show mac address-table', EXEC, (tokens, state, device) => {
    const vlan = tokens[3] === 'vlan' ? Number(tokens[4]) : undefined;
    const port = tokens.includes('interface') ? targetPort(tokens) : undefined;
    const rows = activeLearnedMacs(state, device)
      .filter(row => (vlan === undefined || row.vlanId === vlan) && (!port || row.port === port))
      .sort((a, b) => a.vlanId - b.vlanId || a.mac.localeCompare(b.mac))
      .map(row => String(row.vlanId).padEnd(6) + row.mac.padEnd(20) + shortPort(row.port).padEnd(12) + 'Dynamic');
    return { output: ['VLAN  MAC Address         Port        Type', ...rows, 'Total entries: ' + rows.length].join('\n') };
  }, { arguments: [[], [{ keyword: 'vlan' }, vlanIdArg],
    ...portArgs.flatMap(args => [[{ keyword: 'interface' }, ...args], [{ keyword: 'vlan' }, vlanIdArg, { keyword: 'interface' }, ...args]])] }),
  make('show_running', 'show running-config', PRIV, (_, __, device) => ({ output: formatEltexRunningConfig(device) })),
  make('show_startup', 'show startup-config', PRIV, (_, __, device) => ({ output: device.startupConfig ? formatConfig(device.startupConfig) : '% No configuration saved.' })),
  make('write_memory', 'write', PRIV, promptSave, { arguments: [[], [{ keyword: 'memory' }]] }),
  make('copy_running_startup', 'copy running-config startup-config', PRIV, promptSave),
];

class EltexLabEngine extends LabEngine {
  private pending = new Map<string, string>();

  constructor(state: NetworkState, mixed = false) {
    super(eltexMesProfile, eltexMesCommands, state,
      mixed ? { 'cisco-ios': { profile: ciscoIosProfile, commands: ciscoIosCommands } } : {});
  }
  private isEltexConsole(): boolean {
    const state = this.getState();
    return state.devices[state.activeDeviceId]?.vendor === 'eltex-mes';
  }
  isSavePending(): boolean { return this.isEltexConsole() && this.pending.has(this.getState().activeDeviceId); }

  override reset(initial: NetworkState) { this.pending.clear(); super.reset(initial); }
  override setState(state: NetworkState) { this.pending.clear(); super.setState(state); }

  override execute(line: string): CommandResult {
    if (!this.isEltexConsole()) return super.execute(line);
    const state = this.getState();
    const id = state.activeDeviceId;
    const saveCommand = this.pending.get(id);
    if (saveCommand) {
      const word = line.trim().toLowerCase();
      if (word.endsWith('?')) return { output: this.help(line) };
      if (word === 'y' || word === 'yes') {
        this.pending.delete(id);
        const next = structuredClone(state);
        saveStartup(next.devices[id]);
        super.setState(next);
        return { output: '%COPY-N-TRAP: The copy operation was completed successfully', state: this.getState(), modeCtx: this.getState().devices[id].modeCtx, commandId: saveCommand };
      }
      if (word === '' || word === 'n' || word === 'no') {
        this.pending.delete(id);
        return { output: 'Copy cancelled.', state, modeCtx: state.devices[id].modeCtx, commandId: saveCommand };
      }
      return { output: SAVE, error: true };
    }
    const result = super.execute(line);
    if (!result.error && result.output === SAVE && result.commandId) this.pending.set(id, result.commandId);
    return result;
  }

  private portCompletions(line: string): string[] {
    const parts = line.trim().split(/\s+/);
    const partial = parts.pop()?.toLowerCase() ?? '';
    if (!/^(?:gi\d|gigabitethernet\d|\d)/.test(partial)) return [];
    const state = this.getState();
    const dev = state.devices[state.activeDeviceId];
    const info = inspectCommand(eltexMesCommands, parts, dev.modeCtx.mode, dev.privilege, dev);
    return physical(dev).flatMap(iface => {
      const spelling = /^\d/.test(partial) ? iface.name.slice('GigabitEthernet'.length) :
        partial.startsWith('gigabitethernet') ? iface.name.toLowerCase() : shortPort(iface.name);
      return spelling.startsWith(partial) && info.next.some(arg => 'validate' in arg &&
        (arg.name === '<unit/0/port>' || arg.name === '<giUnit/0/port>') &&
        arg.validate(spelling, dev, info.tokens)) ? [spelling] : [];
    });
  }

  override complete(line: string): ReturnType<LabEngine['complete']> {
    if (!this.isEltexConsole()) return super.complete(line);
    if (this.pending.has(this.getState().activeDeviceId)) return { candidates: [] };
    const normal = super.complete(line);
    if (/\s$/.test(line) || normal.candidates.length) return normal;
    const candidates = this.portCompletions(line);
    return candidates.length === 1
      ? { completed: line.trimEnd().replace(/\S+$/, candidates[0]) + ' ', candidates }
      : { candidates };
  }

  override help(line: string): string {
    if (!this.isEltexConsole()) return super.help(line);
    if (this.pending.has(this.getState().activeDeviceId)) return '  Y  Confirm save\n  N  Cancel save (default)';
    const raw = line.trimEnd().replace(/\?$/, '');
    const choices = /\s$/.test(raw) ? [] : this.portCompletions(raw);
    return choices.length ? choices.map(p => '  ' + p + '  Gigabit Ethernet interface').join('\n') : super.help(line);
  }
}

export function isEltexSavePending(engine: LabEngine): boolean {
  return engine instanceof EltexLabEngine && engine.isSavePending();
}

export function createEltexLabEngine(scenario: Scenario): LabEngine {
  return new EltexLabEngine(scenario.initialState);
}


/** Use one shared topology/state with real CLI resolution per node. */
export function createMixedCiscoEltexLabEngine(scenario: Scenario): LabEngine {
  return new EltexLabEngine(scenario.initialState, true);
}
