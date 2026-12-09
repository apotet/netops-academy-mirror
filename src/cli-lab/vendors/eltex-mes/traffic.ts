import { checkHostIpv4Reachability } from '../../engine/HostIpv4Reachability';
import { interfaceStatus } from '../../engine/OperationalState';
import type { DeviceState, NetworkState } from '../../engine/types';

export function activeLearnedMacs(state: NetworkState, device: DeviceState) {
  return Object.values(device.eltexTraffic?.learned ?? {}).filter(row => {
    const iface = device.interfaces[row.port];
    return iface && device.vlans[row.vlanId]?.active && iface.switchport?.mode === 'access' &&
      iface.switchport.accessVlan === row.vlanId && interfaceStatus(state, device, iface).operUp;
  });
}

/** One simulated request/reply sample per successful same-switch probe. Not a packet capture or full FDB. */
export function recordEltexHostProbe(state: NetworkState, fromId: string, toId: string): NetworkState {
  if (fromId === toId) return state;
  const endpoints = [fromId, toId].map(hostId => {
    const host = state.devices[hostId];
    const link = state.links.find(l => l.up && (l.a === hostId || l.b === hostId));
    if (host?.vendor !== 'linux-host' || !link) return;
    const fromA = link.a === hostId;
    const nic = host.interfaces[fromA ? link.aIf : link.bIf];
    const switchId = fromA ? link.b : link.a;
    if (!nic?.mac || state.devices[switchId]?.vendor !== 'eltex-mes') return;
    return { switchId, port: fromA ? link.bIf : link.aIf, mac: nic.mac };
  });
  const [a, b] = endpoints;
  if (!a || !b || a.switchId !== b.switchId || a.port === b.port) return state;
  const path = checkHostIpv4Reachability(state, fromId, toId);
  if (!path.reachable || !path.vlanId || path.routedPath) return state;
  const device = state.devices[a.switchId];
  const counters = { ...device.eltexTraffic?.counters };
  const learned = { ...device.eltexTraffic?.learned };
  for (const endpoint of [a, b]) {
    const { port, mac } = endpoint;
    const previous = counters[port] ?? { rx: 0, tx: 0 };
    counters[port] = { rx: previous.rx + 1, tx: previous.tx + 1 };
    learned[`${path.vlanId}:${mac}`] = { vlanId: path.vlanId, mac, port };
  }
  return { ...state, devices: { ...state.devices, [device.id]: { ...device, eltexTraffic: { counters, learned } } } };
}
