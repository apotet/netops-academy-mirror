import type { DeviceState, FirewallPacketProbe } from './types';

export const DMZ_HTTPS_PROBE: FirewallPacketProbe = {
  inZone: 'outside',
  protocol: 'tcp',
  srcIp: '198.51.100.77',
  srcPort: '51234',
  dstIp: '203.0.113.50',
  dstPort: '443',
};

export function formatFirewallPacketProbe(probe: FirewallPacketProbe): string {
  return `packet-tracer input ${probe.inZone} ${probe.protocol} ${probe.srcIp} ${probe.srcPort} ${probe.dstIp} ${probe.dstPort}`;
}

export function evaluateFirewallPacket(device: DeviceState, probe: FirewallPacketProbe) {
  const fw = device.firewall;
  const objects = Object.values(fw?.networkObjects ?? {});
  const matchedStatic = objects.find(({ ip, nat }) =>
    Boolean(ip) && nat?.mode === 'static' && nat.dstZone === probe.inZone &&
    nat.mappedIp === probe.dstIp && (!nat.serviceProto || nat.serviceProto === probe.protocol) &&
    (!nat.mappedPort || nat.mappedPort === probe.dstPort)
  );
  const realDstIp = matchedStatic?.ip ?? probe.dstIp;
  const realDstPort = matchedStatic?.nat?.realPort ?? probe.dstPort;
  const binding = fw?.accessGroups?.[probe.inZone];
  const accessGroup = binding?.direction === 'in' ? binding : undefined;
  const rules = accessGroup ? fw?.namedAcls?.[accessGroup.aclName] ?? [] : [];
  const firstMatch = rules.find((rule) =>
    (rule.protocol === probe.protocol || rule.protocol === 'ip') &&
    (rule.src === 'any' || rule.src === `host ${probe.srcIp}`) &&
    (rule.dst === 'any' || rule.dst === `host ${realDstIp}`) &&
    (!rule.eqPort || rule.eqPort === realDstPort)
  );

  const outboundPat = probe.inZone === 'inside' && objects.some(({ nat }) =>
    nat?.mode === 'dynamic-interface' && nat.srcZone === probe.inZone
  );
  const allowed = matchedStatic
    ? firstMatch?.action === 'permit'
    : outboundPat && (!accessGroup || firstMatch?.action === 'permit');

  return { allowed, matchedStatic, realDstIp, realDstPort, accessGroup, outboundPat };
}

export function hasVerifiedFirewallPacket(device: DeviceState | undefined, probe: FirewallPacketProbe): boolean {
  const last = device?.lastFirewallProbe;
  return Boolean(device && last?.allowed &&
    formatFirewallPacketProbe(last.probe) === formatFirewallPacketProbe(probe) &&
    evaluateFirewallPacket(device, probe).allowed);
}
