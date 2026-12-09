import type { ChannelGroupConfig, NetworkLink, NetworkState } from './types';

/** Pair compatibility, not a PDU/state-machine implementation. Static on/on is not LACP. */
export function channelProtocol(a?: ChannelGroupConfig['mode'], b?: ChannelGroupConfig['mode']) {
  if (a === 'on' || b === 'on') return a === 'on' && b === 'on' ? 'static' : undefined;
  if ((a === 'active' && (b === 'active' || b === 'passive')) ||
      (a === 'passive' && b === 'active')) return 'LACP';
  return undefined;
}

export function derivePilotChannel(state: NetworkState) {
  const pilot = state.channelPilot;
  if (!pilot) return undefined;
  const aDevice = state.devices[pilot.a], bDevice = state.devices[pilot.b];
  const aIf = `Port-channel${pilot.aGroup}`, bIf = `Port-channel${pilot.bGroup}`;
  const aPort = aDevice?.interfaces[aIf], bPort = bDevice?.interfaces[bIf];
  const members = new Map<NetworkLink, { physicalUp: boolean; configured?: 'LACP' | 'static' }>();
  for (const index of pilot.links) {
    const link = state.links[index];
    if (!link || link.a !== pilot.a || link.b !== pilot.b) continue;
    const a = aDevice?.interfaces[link.aIf], b = bDevice?.interfaces[link.bIf];
    const physicalUp = Boolean(link.up && a?.adminUp && b?.adminUp);
    const configured =
      a?.channelGroup?.id === pilot.aGroup && b?.channelGroup?.id === pilot.bGroup
      ? channelProtocol(a.channelGroup.mode, b.channelGroup.mode) : undefined;
    members.set(link, { physicalUp, configured });
  }
  // Do not mix static and negotiated members in the same logical channel.
  const ready = (m: { physicalUp: boolean }) => m.physicalUp && aPort?.adminUp && bPort?.adminUp;
  const compatible = [...members.values()].filter(ready).map(x => x.configured).filter(Boolean);
  const protocol = compatible.every(value => value === compatible[0]) ? compatible[0] : undefined;
  const selected = new Set([...members].filter(([, m]) => protocol && ready(m) && m.configured === protocol).map(([link]) => link));
  const logical: NetworkLink = { a: pilot.a, aIf, b: pilot.b, bIf, up: selected.size > 0 };
  return { logical, members, selected, protocol };
}

export function pilotMemberFlag(state: NetworkState, device: string, name: string): 'P' | 'D' | 's' | undefined {
  const channel = derivePilotChannel(state);
  if (!channel) return;
  for (const [link, member] of channel.members) {
    if ((device === link.a && name === link.aIf) || (device === link.b && name === link.bIf)) {
      return channel.selected.has(link) ? 'P' : member.physicalUp ? 's' : 'D';
    }
  }
}
