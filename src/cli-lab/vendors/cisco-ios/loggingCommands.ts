import { createSyslogEntry, ensureSyslogRuntime } from '../../engine/SyslogEngine';
import { CommandArgument, CommandSpec, DeviceState, NetworkState } from '../../engine/types';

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

function enableDebug(state: NetworkState, device: DeviceState, flag: string, label: string) {
  const rt = ensureSyslogRuntime(device);
  if (!rt.activeDebugs.includes(flag)) {
    rt.activeDebugs = [...rt.activeDebugs, flag];
  }
  const entry = createSyslogEntry(device.id, 'DEBUG', 7, 'ENABLED', `${label} debugging is on`, 'system');
  rt.buffer = [...rt.buffer, entry].slice(-140);
  const monHint = rt.terminalMonitor
    ? ''
    : '\n% Note: terminal monitor is OFF — run "terminal monitor" to stream debug lines to this VTY console.';
  return {
    output: `${label} debugging is on${monHint}`,
    state: commitDevice(state, device),
  };
}

export const ciscoLoggingCommands: CommandSpec[] = [
  {
    id: 'cisco.terminal_monitor',
    match: ['terminal', 'monitor'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, state, device) => {
      const rt = ensureSyslogRuntime(device);
      rt.terminalMonitor = true;
      const entry = createSyslogEntry(
        device.id,
        'SYS',
        6,
        'TERMINAL_MONITOR',
        'VTY/Console live syslog monitor enabled',
        'system'
      );
      rt.buffer = [...rt.buffer, entry].slice(-140);
      return {
        output: '% Console/VTY terminal monitor ENABLED — live syslog & debug events will stream here in real time.',
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.terminal_no_monitor',
    match: ['terminal', 'no', 'monitor'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, state, device) => {
      const rt = ensureSyslogRuntime(device);
      rt.terminalMonitor = false;
      return {
        output: '% Console/VTY terminal monitor DISABLED (logs continue recording silently in local buffer).',
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.logging_buffered',
    match: ['logging', 'buffered'],
    arguments: [[], [intRangeArg('<4096-1048576>', 'Logging buffer size in bytes', 4096, 1048576)]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const size = tokens[2] ? Number(tokens[2]) : 65536;
      device.loggingBufferedSize = size;
      const rt = ensureSyslogRuntime(device);
      rt.loggingBufferedSize = size;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.clear_logging',
    match: ['clear', 'logging'],
    modes: ['privileged'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const rt = ensureSyslogRuntime(device);
      const cleared = createSyslogEntry(device.id, 'SYS', 5, 'CLEAR_LOG', 'Logging buffer cleared by operator', 'system');
      rt.buffer = [cleared];
      return {
        output: 'Clear logging buffer [confirm]\n% Logging buffer cleared.',
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.show_logging',
    match: ['show', 'logging'],
    arguments: [
      [],
      [{ keyword: 'last', description: 'Display only last N log lines' }, intRangeArg('<1-100>', 'Number of lines', 1, 100)],
      [
        { keyword: '|', description: 'Output modifier pipe' },
        { keyword: 'include', description: 'Include lines matching pattern' },
        anyTokenArg('PATTERN', 'Substring or mnemonic (e.g. OSPF, VRRP, CDP, LINK, BGP, CRYPTO)'),
      ],
    ],
    modes: ['exec', 'privileged'],
    handler: (tokens, state, device) => {
      const rt = ensureSyslogRuntime(device);
      rt.inspectedLogging = true;
      const obs = device.observability;
      const bufSize = device.loggingBufferedSize ?? rt.loggingBufferedSize ?? 65536;
      const entries = rt.buffer;

      let displayEntries = entries;
      let filterLabel = '';
      if (tokens[2]?.toLowerCase() === 'last' && tokens[3]) {
        displayEntries = entries.slice(-Number(tokens[3]));
        filterLabel = ` (last ${tokens[3]})`;
      } else if (tokens[2] === '|' && tokens[3]?.toLowerCase() === 'include' && tokens[4]) {
        const needle = tokens.slice(4).join(' ').toLowerCase();
        displayEntries = entries.filter((e) => e.formatted.toLowerCase().includes(needle));
        filterLabel = ` | include "${tokens.slice(4).join(' ')}"`;
      }

      const logLines =
        displayEntries.length > 0
          ? displayEntries.map((e) => e.formatted)
          : [
              filterLabel
                ? `  (no log entries matching${filterLabel})`
                : '  (log buffer is empty)',
            ];

      const header = filterLabel
        ? [`Log Buffer Filter${filterLabel} — ${displayEntries.length} match(es):`]
        : [
            `Syslog logging: enabled (0 messages dropped, 0 messages rate-limited)`,
            `    Console/VTY monitor: ${rt.terminalMonitor ? 'ENABLED (terminal monitor)' : 'disabled (run "terminal monitor" for live output)'}`,
            `    Active debugs      : ${rt.activeDebugs.length ? rt.activeDebugs.join(', ') : 'none'}`,
            `    Trap logging       : level ${obs?.syslogTrap ?? 'informational'}, ${entries.length} buffered messages`,
            `        Logging to     : ${obs?.syslogHosts.join(', ') || 'local buffer only'} (udp port 514)`,
            `        Source-Iface   : ${obs?.syslogSourceIf ?? 'default'}`,
            `    Buffer logging     : level debugging, ${entries.length} messages logged (${bufSize} bytes)`,
            '',
            `Log Buffer (${bufSize} bytes):`,
          ];

      return {
        output: [...header, ...logLines].join('\n'),
        state: commitDevice(state, device),
      };
    },
  },

  // =========================================================================
  // Real Cisco IOS Debug & Undebug Commands
  // =========================================================================
  {
    id: 'cisco.debug_ip_ospf_adj',
    match: ['debug', 'ip', 'ospf', 'adj'],
    modes: ['privileged'],
    minPrivilege: 15,
    handler: (_t, state, device) => enableDebug(state, device, 'ospf-adj', 'OSPF adjacency events'),
  },
  {
    id: 'cisco.debug_ip_bgp',
    match: ['debug', 'ip', 'bgp'],
    modes: ['privileged'],
    minPrivilege: 15,
    handler: (_t, state, device) => enableDebug(state, device, 'bgp', 'BGP events & updates'),
  },
  {
    id: 'cisco.debug_vrrp',
    match: ['debug', 'vrrp'],
    modes: ['privileged'],
    minPrivilege: 15,
    handler: (_t, state, device) => enableDebug(state, device, 'vrrp', 'VRRP state/packets'),
  },
  {
    id: 'cisco.debug_crypto_ikev2',
    match: ['debug', 'crypto', 'ikev2'],
    modes: ['privileged'],
    minPrivilege: 15,
    handler: (_t, state, device) => enableDebug(state, device, 'ikev2', 'IKEv2 protocol negotiation'),
  },
  {
    id: 'cisco.debug_ip_nat',
    match: ['debug', 'ip', 'nat'],
    modes: ['privileged'],
    minPrivilege: 15,
    handler: (_t, state, device) => enableDebug(state, device, 'nat', 'IP NAT/PAT translations'),
  },
  {
    id: 'cisco.debug_spanning_tree',
    match: ['debug', 'spanning-tree'],
    modes: ['privileged'],
    minPrivilege: 15,
    handler: (_t, state, device) => enableDebug(state, device, 'spanning-tree', 'Spanning-Tree BPDU events'),
  },
  {
    id: 'cisco.debug_ip_dhcp_snooping',
    match: ['debug', 'ip', 'dhcp', 'snooping'],
    modes: ['privileged'],
    minPrivilege: 15,
    handler: (_t, state, device) => enableDebug(state, device, 'dhcp-snooping', 'DHCP Snooping packet'),
  },
  {
    id: 'cisco.undebug_all',
    match: ['undebug', 'all'],
    modes: ['privileged'],
    minPrivilege: 15,
    handler: (_t, state, device) => {
      const rt = ensureSyslogRuntime(device);
      rt.activeDebugs = [];
      return {
        output: 'All possible debugging has been turned off',
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.u_all',
    match: ['u', 'all'],
    modes: ['privileged'],
    minPrivilege: 15,
    handler: (_t, state, device) => {
      const rt = ensureSyslogRuntime(device);
      rt.activeDebugs = [];
      return {
        output: 'All possible debugging has been turned off',
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.no_debug_all',
    match: ['no', 'debug', 'all'],
    modes: ['privileged'],
    minPrivilege: 15,
    handler: (_t, state, device) => {
      const rt = ensureSyslogRuntime(device);
      rt.activeDebugs = [];
      return {
        output: 'All possible debugging has been turned off',
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.show_debugging',
    match: ['show', 'debugging'],
    modes: ['exec', 'privileged'],
    handler: (_t, _s, device) => {
      const rt = device.syslogRuntime;
      const flags = rt?.activeDebugs ?? [];
      return {
        output: [
          `Terminal monitor: ${rt?.terminalMonitor ? 'ON' : 'OFF'}`,
          flags.length
            ? ['Active debugging flags:', ...flags.map((f) => `  - ${f} debugging is on`)].join('\n')
            : 'No active debugging flags (CPU safe).',
        ].join('\n'),
      };
    },
  },
];
