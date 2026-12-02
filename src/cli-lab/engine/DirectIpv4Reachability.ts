import type { NetworkState } from './types';

const ipv4Number = (address: string) => address.split('.').reduce((value, octet) => (value << 8) | Number(octet), 0);
const subnet = (address: string, prefix: number) => prefix ? ipv4Number(address) >>> (32 - prefix) : 0;

/** Point-to-point IPv4 on a physical routed port or Linux NIC. Switched paths use the existing VLAN/STP checks. */
export function findDirectIpv4Link(state: NetworkState, sourceId: string, targetIp: string): number {
  return state.links.findIndex((link) => {
    if (!link.up || (link.a !== sourceId && link.b !== sourceId)) return false;
    const sourceIsA = link.a === sourceId;
    const source = state.devices[sourceId]?.interfaces[sourceIsA ? link.aIf : link.bIf];
    const target = state.devices[sourceIsA ? link.b : link.a]?.interfaces[sourceIsA ? link.bIf : link.aIf];
    if (!source?.adminUp || !target?.adminUp || source.switchport || target.switchport ||
        !source.ipv4 || target.ipv4?.address !== targetIp) return false;
    const { address: fromIp, prefix: fromPrefix } = source.ipv4;
    const { prefix: targetPrefix } = target.ipv4;
    return subnet(fromIp, fromPrefix) === subnet(targetIp, fromPrefix) &&
      subnet(fromIp, targetPrefix) === subnet(targetIp, targetPrefix);
  });
}
