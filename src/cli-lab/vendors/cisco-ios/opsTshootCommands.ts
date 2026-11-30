import {
  interfaceArgument,
  ipv4Argument,
  isIpv4,
  l2InterfaceAvailable,
  maskArgument,
  maskToPrefix,
  normalizeIfaceName,
  routedInterfaceAvailable,
  wordArgument,
} from './arguments';
import { createSyslogEntry, ensureSyslogRuntime } from '../../engine/SyslogEngine';
import { CommandArgument, CommandSpec, DeviceState, NetworkState, OobmConfig } from '../../engine/types';

function commitDevice(state: NetworkState, device: DeviceState): NetworkState {
  return { ...state, devices: { ...state.devices, [device.id]: device } };
}

function ensureOobm(device: DeviceState): OobmConfig {
  if (!device.oobm) {
    device.oobm = {
      vrfRoutes: [],
      terminalHosts: [],
      asyncLines: {},
    };
  }
  return device.oobm;
}

const intRangeArg = (name: string, description: string, min: number, max: number): CommandArgument => ({
  name,
  description,
  validate: (v) => /^\d+$/.test(v) && Number(v) >= min && Number(v) <= max,
});

const floatPercentArg: CommandArgument = {
  name: '<0.00-100.00>',
  description: 'Traffic threshold percentage',
  validate: (v) => /^\d+(?:\.\d+)?$/.test(v) && Number(v) >= 0 && Number(v) <= 100,
};

export const ciscoOpsTshootCommands: CommandSpec[] = [
  // ── 1. OOBM Management VRF & Control-Plane Isolation ──
  {
    id: 'cisco.ip_route_vrf',
    match: ['ip', 'route', 'vrf'],
    arguments: [[wordArgument, ipv4Argument, maskArgument, ipv4Argument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const vrf = tokens[3];
      const prefix = tokens[4];
      const mask = tokens[5];
      const nextHop = tokens[6];
      if (!isIpv4(prefix) || maskToPrefix(mask) === null || !isIpv4(nextHop)) {
        return { output: '% Invalid VRF route prefix, mask, or next-hop', error: true };
      }
      const oobm = ensureOobm(device);
      oobm.vrfRoutes = oobm.vrfRoutes.filter(
        (r) => !(r.vrf === vrf && r.prefix === prefix && r.mask === mask)
      );
      oobm.vrfRoutes.push({ vrf, prefix, mask, nextHop });
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ip_ssh_source_interface',
    match: ['ip', 'ssh', 'source-interface'],
    arguments: [[interfaceArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = normalizeIfaceName(tokens[3]);
      if (!device.interfaces[ifName]) {
        return { output: `% Invalid source interface ${ifName}`, error: true };
      }
      ensureOobm(device).sshSourceIf = ifName;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ip_tacacs_source_interface',
    match: ['ip', 'tacacs', 'source-interface'],
    arguments: [[interfaceArgument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = normalizeIfaceName(tokens[3]);
      if (!device.interfaces[ifName]) {
        return { output: `% Invalid source interface ${ifName}`, error: true };
      }
      ensureOobm(device).tacacsSourceIf = ifName;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.show_ip_route_vrf',
    match: ['show', 'ip', 'route', 'vrf'],
    arguments: [[wordArgument]],
    modes: ['exec', 'privileged'],
    handler: (tokens, _state, device) => {
      const vrfName = tokens[4];
      const lines = [`Routing Table: ${vrfName}`, 'Codes: C - connected, S - static', ''];
      for (const iface of Object.values(device.interfaces)) {
        if (iface.vrfForwarding === vrfName && iface.ipv4 && iface.adminUp) {
          lines.push(`C        ${iface.ipv4.address}/${iface.ipv4.prefix} is directly connected, ${iface.name}`);
        }
      }
      const routes = (device.oobm?.vrfRoutes ?? []).filter((r) => r.vrf === vrfName);
      for (const r of routes) {
        const pfxLen = maskToPrefix(r.mask) ?? 0;
        lines.push(`S*       ${r.prefix}/${pfxLen} [1/0] via ${r.nextHop}`);
      }
      if (lines.length === 3) {
        lines.push(`% Routing table for VRF ${vrfName} is empty.`);
      }
      return { output: lines.join('\n') };
    },
  },

  // ── 2. Out-of-Band Terminal Server (ISR HWIC-16A) & Smart PDU ──
  {
    id: 'cisco.ip_host_port',
    match: ['ip', 'host'],
    arguments: [[wordArgument, intRangeArg('<2001-2099>', 'Reverse console TCP port (e.g. 2001)', 2001, 2099), ipv4Argument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const name = tokens[2];
      const port = Number(tokens[3]);
      const ip = tokens[4];
      const oobm = ensureOobm(device);
      oobm.terminalHosts = oobm.terminalHosts.filter((h) => h.name !== name && h.port !== port);
      oobm.terminalHosts.push({ name, port, ip });
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.line_tty',
    match: ['line', 'tty'],
    arguments: [
      [
        intRangeArg('<1-32>', 'First async RS-232 TTY line (HWIC-16A)', 1, 32),
        intRangeArg('<1-32>', 'Last async RS-232 TTY line', 1, 32),
      ],
    ],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const range = `tty ${tokens[2]} ${tokens[3]}`;
      device.lines = { ...(device.lines ?? {}), [range]: device.lines?.[range] ?? {} };
      const oobm = ensureOobm(device);
      oobm.asyncLines[range] = oobm.asyncLines[range] ?? { range };
      device.modeCtx = { mode: 'config-line', lineName: range };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.line_no_exec',
    match: ['no', 'exec'],
    modes: ['config-line'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const lineName = device.modeCtx.lineName ?? 'tty 1 16';
      const oobm = ensureOobm(device);
      oobm.asyncLines[lineName] = { ...(oobm.asyncLines[lineName] ?? { range: lineName }), noExec: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.line_modem_inout',
    match: ['modem', 'inout'],
    modes: ['config-line'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const lineName = device.modeCtx.lineName ?? 'tty 1 16';
      const oobm = ensureOobm(device);
      oobm.asyncLines[lineName] = { ...(oobm.asyncLines[lineName] ?? { range: lineName }), modemInout: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.show_line',
    match: ['show', 'line'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const hosts = device.oobm?.terminalHosts ?? [];
      const cleared = new Set(device.oobm?.clearedLines ?? []);
      const asyncEntries = Object.values(device.oobm?.asyncLines ?? {});
      const lines = [
        '   Tty Line Typ     Tx/Rx    A Modem  Roty AccO AccI  Uses  Noise Overruns  Int',
        '     0    0 CTY              -    -      -    -    -     1      0    0/0      -',
      ];
      for (const h of hosts) {
        const ttyNum = String(h.port - 2000);
        const busyMark = cleared.has(ttyNum) ? ' ' : '*';
        lines.push(
          `${busyMark}  ${ttyNum.padStart(3)} ${ttyNum.padStart(4)} TTY  9600/9600 - inout     -    -    -     3      0    0/0      -> ${h.name} (${h.ip}:${h.port})`
        );
      }
      if (hosts.length === 0) {
        lines.push('   * 1    1 TTY  9600/9600 -    -      -    -    -     1      0    0/0      (unmapped RS-232)');
      }
      if (asyncEntries.length > 0) {
        lines.push('', 'Configured Async Line Profiles:');
        for (const a of asyncEntries) {
          const transport = device.lines?.[a.range]?.transportInput?.join(',') || 'default';
          lines.push(
            `  line ${a.range}: transport-input=${transport}, no-exec=${a.noExec ? 'yes' : 'no'}, modem-inout=${a.modemInout ? 'yes' : 'no'}`
          );
        }
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.clear_line',
    match: ['clear', 'line'],
    arguments: [[intRangeArg('<1-32>', 'Async TTY line number to reset', 1, 32)]],
    modes: ['privileged'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const lineNum = tokens[2];
      const oobm = ensureOobm(device);
      const prev = oobm.clearedLines ?? [];
      if (!prev.includes(lineNum)) oobm.clearedLines = [...prev, lineNum];
      const rt = ensureSyslogRuntime(device);
      rt.buffer = [
        ...rt.buffer,
        createSyslogEntry(device.id, 'TTY', 5, 'LINE_CLEARED', `Async console line ${lineNum} cleared — RS-232 port ready`, 'reactive'),
      ].slice(-140);
      return {
        output: `[confirm]\n [OK] Async line ${lineNum} session terminated and RS-232 console released.`,
        state: commitDevice(state, device),
      };
    },
  },
  {
    id: 'cisco.show_pdu_status',
    match: ['show', 'pdu', 'status'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const outlets = device.oobm?.pduOutlets ?? {};
      const keys = Object.keys(outlets);
      if (keys.length === 0) {
        return { output: '% No Smart PDU controller paired with this console server.' };
      }
      const lines = [
        'Smart OOBM PDU Controller Status (Rack-A1)',
        'Outlet  Label              Target Device    Power State',
        '------  -----------------  ---------------  -----------',
      ];
      for (const id of keys) {
        const o = outlets[id];
        lines.push(`${id.padEnd(6)}  ${o.label.padEnd(17)}  ${o.targetDevice.padEnd(15)}  ${o.state.toUpperCase()}`);
      }
      return { output: lines.join('\n') };
    },
  },
  {
    id: 'cisco.pdu_power_cycle',
    match: ['pdu', 'power-cycle'],
    arguments: [[intRangeArg('<1-24>', 'Smart PDU outlet number', 1, 24)]],
    modes: ['privileged'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const outletId = tokens[2];
      const oobm = ensureOobm(device);
      const outlet = oobm.pduOutlets?.[outletId];
      if (!outlet) {
        return { output: `% Smart PDU outlet ${outletId} not found.`, error: true };
      }
      oobm.pduOutlets = {
        ...oobm.pduOutlets,
        [outletId]: { ...outlet, state: 'rebooted' },
      };
      const rt = ensureSyslogRuntime(device);
      rt.buffer = [
        ...rt.buffer,
        createSyslogEntry(
          device.id,
          'PDU',
          5,
          'OUTLET_CYCLE',
          `Outlet ${outletId} (${outlet.targetDevice}) power-cycled via OOBM Smart PDU — chassis booting`,
          'reactive'
        ),
      ].slice(-140);
      return {
        output: `% Smart PDU Outlet ${outletId} [${outlet.targetDevice}]: OFF (5s delay) -> ON.\n% Out-of-band power cycle completed; monitor boot on RS-232 console.`,
        state: commitDevice(state, device),
      };
    },
  },

  // ── 3. L1/L2 Invisible Faults: Duplex, Speed, Storm-Control, MAC Move, Counters ──
  {
    id: 'cisco.duplex',
    match: ['duplex'],
    arguments: [
      [{ keyword: 'full', description: 'Force full-duplex operation' }],
      [{ keyword: 'half', description: 'Force half-duplex operation' }],
      [{ keyword: 'auto', description: 'Enable AUTO duplex negotiation' }],
    ],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const mode = tokens[1] as 'full' | 'half' | 'auto';
      const prev = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: {
          ...prev,
          duplex: mode,
          ...(mode === 'full' && prev.counters
            ? { counters: { ...prev.counters, lateCollisions: 0, crcErrors: 0, inputErrors: 0 } }
            : {}),
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.speed',
    match: ['speed'],
    arguments: [
      [{ keyword: 'auto', description: 'Enable AUTO speed negotiation' }],
      [{ keyword: '10', description: 'Force 10 Mbps operation' }],
      [{ keyword: '100', description: 'Force 100 Mbps operation' }],
      [{ keyword: '1000', description: 'Force 1000 Mbps operation' }],
    ],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const spd = tokens[1] as 'auto' | '10' | '100' | '1000';
      const prev = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...prev, speed: spd },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.storm_control_broadcast',
    available: l2InterfaceAvailable,
    match: ['storm-control', 'broadcast', 'level'],
    arguments: [[floatPercentArg]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const pct = Number(tokens[3]);
      const prev = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: {
          ...prev,
          stormControl: { ...(prev.stormControl ?? {}), broadcastLevel: pct },
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.storm_control_action',
    available: l2InterfaceAvailable,
    match: ['storm-control', 'action'],
    arguments: [
      [{ keyword: 'trap', description: 'Send SNMP/Syslog trap when storm threshold exceeded' }],
      [{ keyword: 'shutdown', description: 'Err-disable port when storm threshold exceeded' }],
    ],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const action = tokens[2] as 'trap' | 'shutdown';
      const prev = device.interfaces[ifName];
      device.interfaces = {
        ...device.interfaces,
        [ifName]: {
          ...prev,
          stormControl: { ...(prev.stormControl ?? {}), action },
        },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.mac_notification_mac_move',
    match: ['mac', 'address-table', 'notification', 'mac-move'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      device.opsTshoot = { ...(device.opsTshoot ?? {}), macMoveNotification: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.mac_notification_change',
    match: ['mac', 'address-table', 'notification', 'change'],
    modes: ['config'],
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      device.opsTshoot = { ...(device.opsTshoot ?? {}), macChangeNotification: true };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.show_interfaces_counters_errors',
    match: ['show', 'interfaces', 'counters', 'errors'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, state, device) => {
      device.opsTshoot = { ...(device.opsTshoot ?? {}), inspectedCounters: true };
      const lines = [
        'Port                 Duplex  Speed  FCS-Err(CRC)  Input-Err  Late-Col  Storm-Drops',
        '-------------------  ------  -----  ------------  ---------  --------  -----------',
      ];
      for (const iface of Object.values(device.interfaces)) {
        const c = iface.counters;
        const dup = iface.duplex ?? 'auto';
        const spd = iface.speed ?? 'auto';
        lines.push(
          `${iface.name.padEnd(19)}  ${dup.padEnd(6)}  ${spd.padEnd(5)}  ${String(c?.crcErrors ?? 0).padStart(12)}  ${String(c?.inputErrors ?? 0).padStart(9)}  ${String(c?.lateCollisions ?? 0).padStart(8)}  ${String(c?.broadcastStormDrops ?? 0).padStart(11)}`
        );
      }
      return { output: lines.join('\n'), state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.show_storm_control',
    match: ['show', 'storm-control'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const lines = [
        'Interface            Filter State   Upper        Lower        Action',
        '-------------------  -------------  -----------  -----------  --------',
      ];
      for (const iface of Object.values(device.interfaces)) {
        if (!iface.switchport) continue;
        const sc = iface.stormControl;
        lines.push(
          `${iface.name.padEnd(19)}  ${(sc?.broadcastLevel !== undefined ? 'Forwarding' : 'Inactive').padEnd(13)}  ${(sc?.broadcastLevel !== undefined ? `${sc.broadcastLevel.toFixed(2)}%` : '100.00%').padEnd(11)}  ${(sc?.broadcastLevel !== undefined ? `${sc.broadcastLevel.toFixed(2)}%` : '100.00%').padEnd(11)}  ${sc?.action ?? 'none'}`
        );
      }
      return { output: lines.join('\n') };
    },
  },

  // ── 4. L3 MTU/MSS Blackhole, OSPF Cost Symmetry & NetFlow Cache Analysis ──
  {
    id: 'cisco.ip_mtu',
    available: routedInterfaceAvailable,
    match: ['ip', 'mtu'],
    arguments: [[intRangeArg('<576-1500>', 'IP Maximum Transmission Unit (bytes)', 576, 1500)]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const mtu = Number(tokens[2]);
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], ipMtu: mtu },
      };
      if (device.opsTshoot?.dfPingVerified) {
        device.opsTshoot = { ...device.opsTshoot, dfPingVerified: false };
      }
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ip_tcp_adjust_mss',
    available: routedInterfaceAvailable,
    match: ['ip', 'tcp', 'adjust-mss'],
    arguments: [[intRangeArg('<500-1460>', 'Maximum Segment Size clamp (bytes)', 500, 1460)]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const mss = Number(tokens[3]);
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], tcpAdjustMss: mss },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ip_ospf_cost',
    available: routedInterfaceAvailable,
    match: ['ip', 'ospf', 'cost'],
    arguments: [[intRangeArg('<1-65535>', 'OSPF interface cost metric', 1, 65535)]],
    modes: ['config-if'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      const ifName = device.modeCtx.ifName!;
      const cost = Number(tokens[3]);
      device.interfaces = {
        ...device.interfaces,
        [ifName]: { ...device.interfaces[ifName], ospfCost: cost },
      };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.show_ip_ospf_interface_brief',
    match: ['show', 'ip', 'ospf', 'interface', 'brief'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const pid = device.ospf?.processId ?? 1;
      const lines = [
        'Interface            PID   Area   IP Address/Mask     Cost  State  Nbrs F/C',
        '-------------------  ----  -----  ------------------  ----  -----  --------',
      ];
      for (const iface of Object.values(device.interfaces)) {
        if (!iface.ipv4) continue;
        const cost = iface.ospfCost ?? (iface.name.startsWith('Tunnel') ? 1000 : 10);
        lines.push(
          `${iface.name.padEnd(19)}  ${String(pid).padEnd(4)}  0      ${`${iface.ipv4.address}/${iface.ipv4.prefix}`.padEnd(18)}  ${String(cost).padEnd(4)}  ${iface.adminUp ? 'P2P  ' : 'DOWN '}  ${iface.adminUp ? '1/1' : '0/0'}`
        );
      }
      return { output: lines.join('\n') };
    },
  },
];
