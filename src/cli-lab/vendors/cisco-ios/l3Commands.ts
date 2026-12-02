import { isIpv4, isAssignableIpv4, isLayer2Interface, routedInterfaceAvailable, maskToPrefix, ipv4Argument, maskArgument, interfaceMaskArgument } from './arguments';
import { CommandSpec, DeviceState, NetworkState } from '../../engine/types';
import { ciscoIosProfile } from './profile';
import { findDirectIpv4Link } from '../../engine/DirectIpv4Reachability';
import { checkSviIpv4Reachability } from '../../engine/SviIpv4Reachability';

function commitDevice(state: NetworkState, device: DeviceState): NetworkState {
  return {
    ...state,
    devices: {
      ...state.devices,
      [device.id]: { ...device },
    },
  };
}

export const ciscoL3Commands: CommandSpec[] = [
  {
    id: 'cisco.ping',
    match: ['ping'],
    arguments: [
      [ipv4Argument],
      [
        ipv4Argument,
        { keyword: 'size', description: 'Datagram size in bytes (Path MTU Discovery)' },
        {
          name: '<64-18024>',
          description: 'ICMP payload + header size in bytes',
          validate: (v) => /^\d+$/.test(v) && Number(v) >= 64 && Number(v) <= 18024,
        },
        { keyword: 'df-bit', description: 'Set Do-Not-Fragment (DF) bit in IP header' },
      ],
    ],
    modes: ['exec', 'privileged'],
    handler: (tokens, state, device) => {
      const target = tokens[1];
      if (tokens.length >= 5 && tokens[2] === 'size' && tokens[4] === 'df-bit') {
        const probeSize = Number(tokens[3]);
        const toNum = (ip: string): number | null => {
          const pts = ip.split('.');
          if (pts.length !== 4) return null;
          let acc = 0;
          for (const s of pts) {
            if (!/^\d+$/.test(s)) return null;
            const n = Number(s);
            if (n < 0 || n > 255) return null;
            acc = ((acc << 8) | n) >>> 0;
          }
          return acc;
        };
        const sameSubnet = (ipA: string, ipB: string, prefix: number): boolean => {
          const a = toNum(ipA);
          const b = toNum(ipB);
          if (a === null || b === null) return false;
          const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
          return ((a & mask) >>> 0) === ((b & mask) >>> 0);
        };
        const tunnelIf = Object.values(device.interfaces).find((i) => i.name.startsWith('Tunnel'));
        const targetViaTunnel = Boolean(
          tunnelIf &&
            tunnelIf.adminUp &&
            tunnelIf.ipv4 &&
            target !== tunnelIf.ipv4.address &&
            (sameSubnet(target, tunnelIf.ipv4.address, tunnelIf.ipv4.prefix) ||
              tunnelIf.tunnel?.destination === target)
        );
        if (!targetViaTunnel) {
          return {
            output: [
              `Type escape sequence to abort.`,
              `Sending 5, ${probeSize}-byte ICMP Echos to ${target}, timeout is 2 seconds:`,
              `Packet sent with the DF bit set`,
              `.....`,
              `Success rate is 0 percent (0/5)`,
              `% Target ${target} is not reachable via an active Tunnel interface (${tunnelIf?.name ?? 'Tunnel0'}: ${tunnelIf?.ipv4 ? `${tunnelIf.ipv4.address}/${tunnelIf.ipv4.prefix}` : 'unassigned'}).`,
            ].join('\n'),
          };
        }
        const tunnelConfiguredMtu = tunnelIf?.ipMtu ?? 1500;
        const pathLimit = device.opsTshoot?.effectiveTunnelMtu ?? 1400;
        if (probeSize > pathLimit || probeSize > tunnelConfiguredMtu || tunnelConfiguredMtu > pathLimit) {
          return {
            output: [
              `Type escape sequence to abort.`,
              `Sending 5, ${probeSize}-byte ICMP Echos to ${target}, timeout is 2 seconds:`,
              `Packet sent with the DF bit set`,
              `MMMMM`,
              `Success rate is 0 percent (0/5)`,
              `% ICMP Type 3 Code 4 (Fragmentation Needed & DF Set): effective tunnel Path MTU is ${pathLimit} bytes (current ${tunnelIf?.name ?? 'Tunnel0'} ip mtu ${tunnelConfiguredMtu}).`,
            ].join('\n'),
          };
        }
        device.opsTshoot = {
          ...(device.opsTshoot ?? {}),
          dfPingVerified: true,
          dfPingTarget: target,
          dfPingSize: probeSize,
          dfPingTunnelMtu: tunnelConfiguredMtu,
        };
        return {
          output: [
            `Type escape sequence to abort.`,
            `Sending 5, ${probeSize}-byte ICMP Echos to ${target}, timeout is 2 seconds:`,
            `Packet sent with the DF bit set`,
            `!!!!!`,
            `Success rate is 100 percent (5/5), round-trip min/avg/max = 12/14/18 ms`,
          ].join('\n'),
          state: commitDevice(state, device),
        };
      }
      const check = checkSviIpv4Reachability(state, device.id, target);
      if (!check.reachable && check.kind === 'unreachable' && findDirectIpv4Link(state, device.id, target) !== -1) {
        return { output: `CLI Lab ping ${target}: REACHABLE (direct IPv4 link; no ICMP packets).` };
      }
      const status = check.kind === 'local' ? 'LOCAL' : check.kind === 'conflict' ? 'CONFLICT' :
        check.kind === 'remote' ? 'REACHABLE' : 'UNREACHABLE';
      return { output: `CLI Lab ping ${target}: ${status} (SVI IPv4 configuration model; no ICMP packets).\n${check.detail}` };
    },
  },
  {
    id: 'cisco.ip_address',
    match: ['ip', 'address'],
    arguments: [[ipv4Argument, interfaceMaskArgument]],
    modes: ['config-if'],
    available: routedInterfaceAvailable,
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      if (tokens.length < 4) {
        return { output: ciscoIosProfile.messages.incomplete, error: true };
      }
      const addr = tokens[2];
      const mask = tokens[3];
      if (!isIpv4(addr) || !isIpv4(mask)) {
        return { output: '% Invalid IP address or mask', error: true };
      }
      const prefix = maskToPrefix(mask);
      if (prefix == null) {
        return { output: '% Incomplete or invalid netmask', error: true };
      }
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) {
        return { output: ciscoIosProfile.messages.invalid, error: true };
      }
      if (isLayer2Interface(device, ifName)) {
        return { output: '% IP address is not available on a Layer 2 switchport; use interface Vlan or a routed interface', error: true };
      }
      if (!isAssignableIpv4(addr, prefix)) {
        return { output: '% Invalid interface host address for this subnet mask', error: true };
      }
      const iface = {
        ...device.interfaces[ifName],
        ipv4: { address: addr, prefix, mask },
      };
      device.interfaces = { ...device.interfaces, [ifName]: iface };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.no_ip_address',
    match: ['no', 'ip', 'address'],
    modes: ['config-if'],
    available: routedInterfaceAvailable,
    minPrivilege: 15,
    handler: (_tokens, state, device) => {
      const ifName = device.modeCtx.ifName;
      if (!ifName || !device.interfaces[ifName]) {
        return { output: ciscoIosProfile.messages.invalid, error: true };
      }
      const cleared = { ...device.interfaces[ifName] };
      delete cleared.ipv4;
      device.interfaces = { ...device.interfaces, [ifName]: cleared };
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.ip_route',
    match: ['ip', 'route'],
    arguments: [[ipv4Argument, maskArgument, ipv4Argument]],
    modes: ['config'],
    minPrivilege: 15,
    handler: (tokens, state, device) => {
      if (tokens.length < 5) {
        return { output: ciscoIosProfile.messages.incomplete, error: true };
      }
      const dest = tokens[2];
      const mask = tokens[3];
      const nh = tokens[4];
      if (!isIpv4(dest) || !isIpv4(mask) || !isIpv4(nh)) {
        return { output: '% Invalid route prefix, mask or next-hop', error: true };
      }
      const prefixLen = maskToPrefix(mask);
      if (prefixLen == null) {
        return { output: '% Incomplete or invalid netmask', error: true };
      }
      const ipInt = (value: string) => value.split('.').reduce((n, octet) => ((n << 8) | Number(octet)) >>> 0, 0);
      const maskBits = prefixLen === 0 ? 0 : (0xffffffff << (32 - prefixLen)) >>> 0;
      if (((ipInt(dest) & maskBits) >>> 0) !== ipInt(dest) || (prefixLen === 0 && dest !== '0.0.0.0')) {
        return { output: '% Invalid route network address: host bits must be zero', error: true };
      }
      if (!isAssignableIpv4(nh, 32) || nh === '255.255.255.255') {
        return { output: '% Invalid route next-hop address', error: true };
      }
      const entry = { prefix: dest, prefixLen, nextHop: nh, metric: 1 };
      const routes = device.routes.filter((r) => !(r.prefix === dest && r.prefixLen === prefixLen));
      routes.push(entry);
      device.routes = routes;
      return { output: '', state: commitDevice(state, device) };
    },
  },
  {
    id: 'cisco.show_ip_route',
    match: ['show', 'ip', 'route'],
    modes: ['exec', 'privileged'],
    handler: (_tokens, _state, device) => {
      const lines = ['Codes: C - connected, S - static', ''];
      for (const iface of Object.values(device.interfaces)) {
        if (iface.ipv4 && iface.adminUp) {
          lines.push(`C  ${iface.ipv4.address}/${iface.ipv4.prefix} is directly connected, ${iface.name}`);
        }
      }
      for (const r of device.routes) {
        lines.push(`S  ${r.prefix}/${r.prefixLen} [1/${r.metric ?? 0}] via ${r.nextHop ?? '?'}`);
      }
      if (lines.length === 2) {
        lines.push('% Network not in table');
      }
      return { output: lines.join('\n') };
    },
  },
];
