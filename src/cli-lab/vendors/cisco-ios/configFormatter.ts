import type { DeviceState, SavedDeviceConfig } from '../../engine/types';
import { formatAllowedVlans } from './trunkCommands';

/** One IOS-style renderer for both running and startup snapshots. */
export function formatDeviceConfig(config: SavedDeviceConfig): string {
  const lines = ['!', `hostname ${config.hostname}`, '!'];
  if (config.servicePasswordEncryption) lines.push('service password-encryption');
  if (config.enableSecret) lines.push('enable secret 5 $1$netops$********');
  if (config.loggingBufferedSize !== undefined) lines.push(`logging buffered ${config.loggingBufferedSize}`);
  if (config.ipRouting) lines.push('ip routing');
  if (config.multicast?.routing) lines.push('ip multicast-routing');
  if (config.multicast?.igmpSnooping) lines.push('ip igmp snooping');
  if (config.multicast?.rpAddress) lines.push(`ip pim rp-address ${config.multicast.rpAddress}`);
  if (config.aaa?.newModel) lines.push('aaa new-model');
  if (config.aaa?.authLoginTacacs) lines.push('aaa authentication login default group tacacs+ local');
  if (config.aaa?.authzExecTacacs) lines.push('aaa authorization exec default group tacacs+ local');
  if (config.aaa?.accountingCommands15) lines.push('aaa accounting commands 15 default start-stop group tacacs+');
  if (config.aaa?.tacacsServer) {
    lines.push(`tacacs server ${config.aaa.tacacsServer.name}`);
    if (config.aaa.tacacsServer.address) lines.push(` address ipv4 ${config.aaa.tacacsServer.address}`);
    if (config.aaa.tacacsServer.key) lines.push(' key 7 ********');
    lines.push('!');
  }
  if (config.dot1xSystemAuth) lines.push('dot1x system-auth-control');
  if (config.qos?.mlsQos) lines.push('mls qos');
  if (config.ot?.ptpMode) lines.push(`ptp mode ${config.ot.ptpMode}`);
  if (config.ot?.ptpProfile) lines.push(`ptp profile ${config.ot.ptpProfile}`);
  if (config.ot?.ptpPriority1 !== undefined) lines.push(`ptp priority1 ${config.ot.ptpPriority1}`);
  if (config.ot?.cyberVisionSensor) lines.push('cybervision sensor enable');
  if (config.vrfs) {
    for (const vrf of Object.values(config.vrfs)) {
      lines.push(`vrf definition ${vrf.name}`);
      if (vrf.rd) lines.push(` rd ${vrf.rd}`);
      if (vrf.ipv4Af) {
        lines.push(' address-family ipv4');
        for (const rt of vrf.routeTargetImport ?? []) lines.push(`  route-target import ${rt}`);
        for (const rt of vrf.routeTargetExport ?? []) lines.push(`  route-target export ${rt}`);
        lines.push(' exit-address-family');
      }
      lines.push('!');
    }
  }
  if (config.qos?.classMaps) {
    for (const cm of Object.values(config.qos.classMaps)) {
      lines.push(`class-map match-any ${cm.name}`);
      for (const dscp of cm.matchDscp) lines.push(` match dscp ${dscp}`);
      lines.push('!');
    }
  }
  if (config.qos?.policyMaps) {
    for (const pm of Object.values(config.qos.policyMaps)) {
      lines.push(`policy-map ${pm.name}`);
      for (const [clsName, clsCfg] of Object.entries(pm.classes)) {
        lines.push(` class ${clsName}`);
        if (clsCfg.priorityPercent !== undefined) lines.push(`  priority percent ${clsCfg.priorityPercent}`);
        if (clsCfg.bandwidthPercent !== undefined) lines.push(`  bandwidth percent ${clsCfg.bandwidthPercent}`);
        if (clsCfg.randomDetectDscp) lines.push('  random-detect dscp-based');
        if (clsCfg.queueLimit !== undefined) lines.push(`  queue-limit ${clsCfg.queueLimit}`);
        if (clsCfg.setDscp) lines.push(`  set dscp ${clsCfg.setDscp}`);
      }
      lines.push('!');
    }
  }
  if (config.domainName) lines.push(`ip domain-name ${config.domainName}`);
  if (config.sshVersion) lines.push(`ip ssh version ${config.sshVersion}`);
  if (config.users) {
    for (const u of Object.values(config.users)) {
      lines.push(`username ${u.username} privilege ${u.privilege} secret 5 $1$netops$********`);
    }
  }
  if (config.dhcpExcluded?.length) {
    for (const ex of config.dhcpExcluded) {
      lines.push(`ip dhcp excluded-address ${ex}`);
    }
  }
  if (config.dhcpPools) {
    for (const pool of Object.values(config.dhcpPools)) {
      lines.push(`ip dhcp pool ${pool.name}`);
      if (pool.network && pool.mask) lines.push(` network ${pool.network} ${pool.mask}`);
      if (pool.defaultRouter) lines.push(` default-router ${pool.defaultRouter}`);
      if (pool.dnsServer) lines.push(` dns-server ${pool.dnsServer}`);
      lines.push('!');
    }
  }

  const hasStp = config.stp?.priority !== undefined || Object.values(config.interfaces).some(iface =>
    iface.stp?.pathCost !== undefined || iface.stp?.priority !== undefined);
  if (hasStp) lines.push('! CLI Lab: CST-only STP configuration applies to ALL VLANs; no PVST.');
  if (config.stp?.priority !== undefined) {
    lines.push('! VLAN 1 priority is a compatibility mapping to the single common tree.',
      `spanning-tree vlan 1 priority ${config.stp.priority}`, '!');
  }
  for (const vlan of Object.values(config.vlans).sort((a, b) => a.id - b.id)) {
    if (vlan.id === 1) continue;
    lines.push(`vlan ${vlan.id}`);
    if (vlan.name) lines.push(` name ${vlan.name}`);
    if (vlan.vnSegment !== undefined) lines.push(` vn-segment ${vlan.vnSegment}`);
    lines.push('!');
  }
  for (const iface of Object.values(config.interfaces)) {
    lines.push(`interface ${iface.name}`);
    if (iface.nameif) lines.push(` nameif ${iface.nameif}`);
    if (iface.securityLevel !== undefined) lines.push(` security-level ${iface.securityLevel}`);
    if (iface.description) lines.push(` description ${iface.description}`);
    if (iface.poe) {
      if (iface.poe.mode === 'never') lines.push(' power inline never');
      else if (iface.poe.mode === 'static') lines.push(` power inline static max ${iface.poe.maxMw ?? 30000}`);
      else lines.push(` power inline auto${iface.poe.maxMw ? ` max ${iface.poe.maxMw}` : ''}`);
    }
    if (iface.cdpEnabled) lines.push(' cdp enable');
    if (iface.lldpTransmit) lines.push(' lldp transmit');
    if (iface.lldpReceive) lines.push(' lldp receive');
    if (iface.dot1qVlan !== undefined) lines.push(` encapsulation dot1Q ${iface.dot1qVlan}`);
    if (iface.switchport?.mode === 'access') {
      lines.push(' switchport mode access');
      if (iface.switchport.accessVlan != null && iface.switchport.accessVlan !== 1) {
        lines.push(` switchport access vlan ${iface.switchport.accessVlan}`);
      }
    } else if (iface.switchport?.mode === 'trunk') {
      lines.push(' switchport mode trunk');
      if (iface.switchport.nativeVlan !== undefined) {
        lines.push(` switchport trunk native vlan ${iface.switchport.nativeVlan}`);
      }
    }
    // An explicit allowed list is configuration, independent of the current port mode.
    if (iface.switchport?.trunkAllowed !== undefined) {
      lines.push(` switchport trunk allowed vlan ${formatAllowedVlans(iface.switchport.trunkAllowed)}`);
    }
    if (iface.portSecurity?.enabled) {
      lines.push(' switchport port-security');
      if (iface.portSecurity.maximum !== undefined) lines.push(` switchport port-security maximum ${iface.portSecurity.maximum}`);
      if (iface.portSecurity.violation) lines.push(` switchport port-security violation ${iface.portSecurity.violation}`);
      if (iface.portSecurity.sticky) lines.push(' switchport port-security mac-address sticky');
    }
    if (iface.channelGroup) {
      lines.push(` channel-group ${iface.channelGroup.id} mode ${iface.channelGroup.mode}`);
    }
    if (iface.stp?.pathCost !== undefined) lines.push(` spanning-tree cost ${iface.stp.pathCost}`);
    if (iface.stp?.priority !== undefined) lines.push(` spanning-tree port-priority ${iface.stp.priority}`);
    if (iface.stp?.portfast) lines.push(' spanning-tree portfast');
    if (iface.stp?.bpduguard) lines.push(' spanning-tree bpduguard enable');
    if (iface.vrfForwarding) lines.push(` vrf forwarding ${iface.vrfForwarding}`);
    if (iface.ipv4) lines.push(` ip address ${iface.ipv4.address} ${iface.ipv4.mask}`);
    if (iface.pimMode) lines.push(` ip pim ${iface.pimMode}`);
    if (iface.dot1x?.portControl) lines.push(` authentication port-control ${iface.dot1x.portControl}`);
    if (iface.dot1x?.hostMode) lines.push(` authentication host-mode ${iface.dot1x.hostMode}`);
    if (iface.dot1x?.accessMode === 'closed') lines.push(' authentication closed');
    if (iface.dot1x?.accessMode === 'monitor') lines.push(' authentication open');
    if (iface.dot1x?.paeAuthenticator) lines.push(' dot1x pae authenticator');
    if (iface.dot1x?.mab) lines.push(' mab');
    if (iface.servicePolicyIn) lines.push(` service-policy input ${iface.servicePolicyIn}`);
    if (iface.servicePolicyOut) lines.push(` service-policy output ${iface.servicePolicyOut}`);
    if (iface.prpGroup !== undefined) lines.push(` prp-channel-group ${iface.prpGroup}`);
    if (iface.hsrRing !== undefined) lines.push(` hsr-ring ${iface.hsrRing}`);
    if (iface.macsecNetworkLink) lines.push(' macsec network-link');
    else if (iface.macsec) lines.push(' macsec');
    if (iface.ptpEnable) lines.push(' ptp enable');
    if (iface.vpcPeerLink) lines.push(' vpc peer-link');
    if (iface.anycastGateway) lines.push(' fabric forwarding mode anycast-gateway');
    if (iface.nve) {
      if (iface.nve.hostReachabilityBgp) lines.push(' host-reachability protocol bgp');
      if (iface.nve.sourceInterface) lines.push(` source-interface ${iface.nve.sourceInterface}`);
      for (const [vniStr, vniCfg] of Object.entries(iface.nve.vnis)) {
        lines.push(` member vni ${vniStr}${vniCfg.mcastGroup ? ` mcast-group ${vniCfg.mcastGroup}` : ''}`);
        if (vniCfg.suppressArp) lines.push('  suppress-arp');
        if (vniCfg.multisiteIngressReplication) lines.push('  multisite ingress-replication');
      }
    }
    if (iface.ctsSgtStatic !== undefined) {
      lines.push(' cts manual', `  policy static sgt ${iface.ctsSgtStatic} trusted`);
    }
    if (iface.sdwanColor) lines.push(` tunnel-interface color ${iface.sdwanColor}`);
    if (iface.cryptoMap) lines.push(` crypto map ${iface.cryptoMap}`);
    if (iface.mplsIp) lines.push(' mpls ip');
    if (iface.bfd) lines.push(` bfd interval ${iface.bfd.interval} min_rx ${iface.bfd.minRx} multiplier ${iface.bfd.multiplier}`);
    if (iface.ipv6Address) lines.push(` ipv6 address ${iface.ipv6Address}`);
    if (iface.ipv6OspfArea) lines.push(` ipv6 ospf ${iface.ipv6OspfArea.processId} area ${iface.ipv6OspfArea.area}`);
    if (iface.natRole) lines.push(` ip nat ${iface.natRole}`);
    if (iface.tunnel) {
      if (iface.tunnel.source) lines.push(` tunnel source ${iface.tunnel.source}`);
      if (iface.tunnel.destination) lines.push(` tunnel destination ${iface.tunnel.destination}`);
      if (iface.tunnel.ipsecProfile) lines.push(` tunnel protection ipsec profile ${iface.tunnel.ipsecProfile}`);
    }
    if (iface.dhcpSnoopingTrust) lines.push(' ip dhcp snooping trust');
    if (iface.dhcpSnoopingLimitRate !== undefined) lines.push(` ip dhcp snooping limit rate ${iface.dhcpSnoopingLimitRate}`);
    if (iface.arpInspectionTrust) lines.push(' ip arp inspection trust');
    if (iface.ipVerifySource) lines.push(' ip verify source');
    if (iface.zoneMember) lines.push(` zone-member security ${iface.zoneMember}`);
    if (iface.urpfMode) lines.push(` ip verify unicast source reachable-via ${iface.urpfMode}`);
    if (iface.flowMonitorIn) lines.push(` ip flow monitor ${iface.flowMonitorIn} input`);
    if (iface.duplex) lines.push(` duplex ${iface.duplex}`);
    if (iface.speed) lines.push(` speed ${iface.speed}`);
    if (iface.ipMtu !== undefined) lines.push(` ip mtu ${iface.ipMtu}`);
    if (iface.tcpAdjustMss !== undefined) lines.push(` ip tcp adjust-mss ${iface.tcpAdjustMss}`);
    if (iface.ospfCost !== undefined) lines.push(` ip ospf cost ${iface.ospfCost}`);
    if (iface.stormControl?.broadcastLevel !== undefined) {
      lines.push(` storm-control broadcast level ${iface.stormControl.broadcastLevel.toFixed(2)}`);
    }
    if (iface.stormControl?.action) {
      lines.push(` storm-control action ${iface.stormControl.action}`);
    }
    if (iface.vrrp) {
      for (const v of Object.values(iface.vrrp).sort((a, b) => a.group - b.group)) {
        if (v.vip) lines.push(` vrrp ${v.group} ip ${v.vip}`);
        if (v.priority !== undefined) lines.push(` vrrp ${v.group} priority ${v.priority}`);
        if (v.preempt) lines.push(` vrrp ${v.group} preempt`);
        if (v.trackObject !== undefined) lines.push(` vrrp ${v.group} track ${v.trackObject} decrement ${v.trackDecrement ?? 40}`);
      }
    }
    if (iface.accessGroupIn !== undefined) lines.push(` ip access-group ${iface.accessGroupIn} in`);
    if (iface.accessGroupOut !== undefined) lines.push(` ip access-group ${iface.accessGroupOut} out`);
    if (iface.hsrp) {
      for (const h of Object.values(iface.hsrp).sort((a, b) => a.group - b.group)) {
        if (h.vip) lines.push(` standby ${h.group} ip ${h.vip}`);
        if (h.priority !== undefined) lines.push(` standby ${h.group} priority ${h.priority}`);
        if (h.preempt) lines.push(` standby ${h.group} preempt`);
      }
    }
    lines.push(iface.adminUp ? ' no shutdown' : ' shutdown', '!');
  }
  if (config.ospf) {
    lines.push(`router ospf ${config.ospf.processId}`);
    if (config.ospf.routerId) lines.push(` router-id ${config.ospf.routerId}`);
    if (config.ospf.bfdAllInterfaces) lines.push(' bfd all-interfaces');
    if (config.ospf.nsfCisco) lines.push(' nsf cisco');
    for (const pIf of config.ospf.passiveInterfaces) {
      lines.push(` passive-interface ${pIf}`);
    }
    for (const net of config.ospf.networks) {
      lines.push(` network ${net.network} ${net.wildcard} area ${net.area}`);
    }
    lines.push('!');
  }
  if (config.bgp) {
    lines.push(`router bgp ${config.bgp.asn}`);
    if (config.bgp.routerId) lines.push(` bgp router-id ${config.bgp.routerId}`);
    for (const n of config.bgp.neighbors) {
      lines.push(` neighbor ${n.ip} remote-as ${n.remoteAs}`);
      if (n.routeMapIn) lines.push(` neighbor ${n.ip} route-map ${n.routeMapIn} in`);
      if (n.routeMapOut) lines.push(` neighbor ${n.ip} route-map ${n.routeMapOut} out`);
    }
    for (const [vrfName, fam] of Object.entries(config.bgp.vrfFamilies)) {
      lines.push(` address-family ipv4 vrf ${vrfName}`);
      if (fam.redistributeConnected) lines.push('  redistribute connected');
      lines.push(' exit-address-family');
    }
    if (config.bgp.evpnAf) {
      lines.push(' address-family l2vpn evpn');
      for (const ip of config.bgp.evpnAf.activatedNeighbors) {
        lines.push(`  neighbor ${ip} activate`);
      }
      if (config.bgp.evpnAf.sendCommunityExtended) lines.push('  send-community extended');
      lines.push(' exit-address-family');
    }
    if (config.bgp.vpnv4Af) {
      lines.push(' address-family vpnv4');
      for (const ip of config.bgp.vpnv4Af.activatedNeighbors) {
        lines.push(`  neighbor ${ip} activate`);
      }
      if (config.bgp.vpnv4Af.sendCommunityExtended) lines.push('  send-community extended');
      lines.push(' exit-address-family');
    }
    lines.push('!');
  }
  if (config.dcFabric) {
    for (const feat of config.dcFabric.features) lines.push(`feature ${feat}`);
    if (config.dcFabric.nvOverlayEvpn) lines.push('nv overlay evpn');
    if (config.dcFabric.anycastGatewayMac) lines.push(`fabric forwarding anycast-gateway-mac ${config.dcFabric.anycastGatewayMac}`);
    if (config.dcFabric.multisiteBorderGateway !== undefined) {
      lines.push(`evpn multisite border-gateway ${config.dcFabric.multisiteBorderGateway}`);
    }
    if (config.dcFabric.vpcDomain) {
      const v = config.dcFabric.vpcDomain;
      lines.push(`vpc domain ${v.id}`);
      if (v.peerKeepaliveDst) lines.push(` peer-keepalive destination ${v.peerKeepaliveDst}`);
      if (v.peerGateway) lines.push(' peer-gateway');
      if (v.autoRecovery) lines.push(' auto-recovery');
      if (v.fabricPeering) lines.push(' fabric-peering');
    }
    lines.push('!');
  }
  if (config.sdAccess) {
    if (config.sdAccess.lisp) {
      const l = config.sdAccess.lisp;
      lines.push('router lisp');
      if (l.vrfName && l.instanceId !== undefined) lines.push(` eid-table vrf ${l.vrfName} instance-id ${l.instanceId}`);
      if (l.databaseMapping) lines.push(` database-mapping ${l.databaseMapping} locator-set ${l.locatorSet ?? 'RLOC_FABRIC'}`);
      if (l.mapServer) lines.push(` ipv4 map-server ${l.mapServer} key 7 *******`);
      if (l.mapResolver) lines.push(` ipv4 map-resolver ${l.mapResolver}`);
      if (l.itr) lines.push(' ipv4 itr');
      if (l.etr) lines.push(' ipv4 etr');
      lines.push('!');
    }
    if (config.sdAccess.ctsEnforcement) lines.push('cts role-based enforcement');
    for (const m of config.sdAccess.sgtMaps) lines.push(`cts role-based sgt-map ${m.prefix} sgt ${m.sgt}`);
    for (const pol of config.sdAccess.sgtPolicies) {
      lines.push(`cts role-based permissions from ${pol.srcSgt} to ${pol.dstSgt} ${pol.sgacl}`);
    }
    lines.push('!');
  }
  if (config.sdWan) {
    if (config.sdWan.systemIp || config.sdWan.siteId !== undefined || config.sdWan.vbond) {
      lines.push('system');
      if (config.sdWan.systemIp) lines.push(` system-ip ${config.sdWan.systemIp}`);
      if (config.sdWan.siteId !== undefined) lines.push(` site-id ${config.sdWan.siteId}`);
      if (config.sdWan.orgName) lines.push(` organization-name ${config.sdWan.orgName}`);
      if (config.sdWan.vbond) lines.push(` vbond ${config.sdWan.vbond}`);
      lines.push('!');
    }
    if (Object.keys(config.sdWan.slaClasses).length > 0 || config.sdWan.appRoutePolicies.length > 0) {
      lines.push('sdwan');
      for (const s of Object.values(config.sdWan.slaClasses)) {
        lines.push(` sla-class ${s.name} latency ${s.latency} jitter ${s.jitter} loss ${s.loss}`);
      }
      for (const a of config.sdWan.appRoutePolicies) {
        lines.push(` app-route-policy ${a.name} sla-class ${a.slaClass} preferred-color ${a.preferredColor}${a.backupColor ? ` backup-color ${a.backupColor}` : ''}`);
      }
      lines.push('!');
    }
    if (config.sdWan.gdoiGroup) {
      const g = config.sdWan.gdoiGroup;
      lines.push(`crypto gdoi group ${g.name}`);
      if (g.identityNumber !== undefined) lines.push(` identity number ${g.identityNumber}`);
      if (g.keyServerIp) lines.push(` server address ipv4 ${g.keyServerIp}`);
      lines.push('!');
    }
  }
  if (config.netDevOps) {
    if (config.netDevOps.netconfYang) lines.push('netconf-yang');
    if (config.netDevOps.restconf) lines.push('restconf');
    if (config.netDevOps.httpSecureServer) lines.push('ip http secure-server');
    for (const sub of Object.values(config.netDevOps.telemetrySubscriptions)) {
      lines.push(`telemetry ietf subscription ${sub.id}`);
      if (sub.encoding) lines.push(` encoding ${sub.encoding}`);
      if (sub.filterXpath) lines.push(` filter xpath ${sub.filterXpath}`);
      if (sub.stream) lines.push(` stream ${sub.stream}`);
      if (sub.periodCsec !== undefined) lines.push(` update-policy periodic ${sub.periodCsec}`);
      if (sub.receiverIp) {
        lines.push(` receiver ip address ${sub.receiverIp} ${sub.receiverPort ?? 57500} protocol ${sub.protocol ?? 'grpc-tcp'}`);
      }
      lines.push('!');
    }
    if (config.netDevOps.archivePath) {
      lines.push('archive', ` path ${config.netDevOps.archivePath}`);
      if (config.netDevOps.archiveMax !== undefined) lines.push(` maximum ${config.netDevOps.archiveMax}`);
      lines.push('!');
    }
  }
  if (config.haCore) {
    for (const t of Object.values(config.haCore.tracks).sort((a, b) => a.id - b.id)) {
      lines.push(`track ${t.id} interface ${t.ifName} line-protocol`);
    }
    if (config.haCore.redundancySso) {
      lines.push('redundancy', ' mode sso', '!');
    }
  }
  if (config.spCore) {
    if (config.spCore.mplsIp) lines.push('mpls ip');
    if (config.spCore.ldpRouterIdIf) lines.push(`mpls ldp router-id ${config.spCore.ldpRouterIdIf} force`);
    if (config.spCore.srMpls) {
      lines.push('segment-routing mpls');
      if (config.spCore.srMpls.srgbMin !== undefined && config.spCore.srMpls.srgbMax !== undefined) {
        lines.push(` global-block ${config.spCore.srMpls.srgbMin} ${config.spCore.srMpls.srgbMax}`);
      }
      for (const sid of config.spCore.srMpls.prefixSids) {
        lines.push(` prefix-sid ${sid.prefix} index ${sid.index}`);
      }
      lines.push('!');
    }
  }
  if (config.ipv6Policy) {
    if (config.ipv6Policy.unicastRouting) lines.push('ipv6 unicast-routing');
    if (config.ipv6Policy.ospfv3) {
      lines.push(`ipv6 router ospf ${config.ipv6Policy.ospfv3.processId}`);
      if (config.ipv6Policy.ospfv3.routerId) lines.push(` router-id ${config.ipv6Policy.ospfv3.routerId}`);
      lines.push('!');
    }
    for (const [name, entries] of Object.entries(config.ipv6Policy.prefixLists)) {
      for (const e of entries) {
        lines.push(`ip prefix-list ${name} seq ${e.seq} ${e.action} ${e.prefix}`);
      }
    }
    for (const [name, clauses] of Object.entries(config.ipv6Policy.routeMaps)) {
      for (const c of clauses) {
        lines.push(`route-map ${name} ${c.action} ${c.seq}`);
        if (c.matchPrefixList) lines.push(` match ip address prefix-list ${c.matchPrefixList}`);
        if (c.setLocalPref !== undefined) lines.push(` set local-preference ${c.setLocalPref}`);
        if (c.setMetric !== undefined) lines.push(` set metric ${c.setMetric}`);
        lines.push('!');
      }
    }
  }
  if (config.natVpn) {
    if (config.natVpn.natOverload) {
      lines.push(`ip nat inside source list ${config.natVpn.natOverload.aclId} interface ${config.natVpn.natOverload.outIf} overload`);
    }
    for (const p of Object.values(config.natVpn.ikev2Proposals)) {
      lines.push(`crypto ikev2 proposal ${p.name}`);
      if (p.encryption) lines.push(` encryption ${p.encryption}`);
      if (p.integrity) lines.push(` integrity ${p.integrity}`);
      if (p.group !== undefined) lines.push(` group ${p.group}`);
      lines.push('!');
    }
    for (const pol of Object.values(config.natVpn.ikev2Policies)) {
      lines.push(`crypto ikev2 policy ${pol.name}`);
      if (pol.proposal) lines.push(` proposal ${pol.proposal}`);
      lines.push('!');
    }
    for (const ts of Object.values(config.natVpn.transformSets)) {
      lines.push(`crypto ipsec transform-set ${ts.name} ${ts.enc} ${ts.auth}`);
    }
    for (const prof of Object.values(config.natVpn.ipsecProfiles)) {
      lines.push(`crypto ipsec profile ${prof.name}`);
      if (prof.transformSet) lines.push(` set transform-set ${prof.transformSet}`);
      lines.push('!');
    }
    for (const pol of Object.values(config.natVpn.isakmpPolicies ?? {})) {
      lines.push(`crypto isakmp policy ${pol.id}`);
      if (pol.encryption) lines.push(` encryption ${pol.encryption}`);
      if (pol.hash) lines.push(` hash ${pol.hash}`);
      if (pol.authentication) lines.push(` authentication ${pol.authentication}`);
      if (pol.group !== undefined) lines.push(` group ${pol.group}`);
      lines.push('!');
    }
    for (const k of config.natVpn.isakmpKeys ?? []) {
      lines.push(`crypto isakmp key ${k.key} address ${k.address}`);
    }
    for (const cm of Object.values(config.natVpn.cryptoMaps ?? {})) {
      lines.push(`crypto map ${cm.name} ${cm.seq} ipsec-isakmp`);
      if (cm.peer) lines.push(` set peer ${cm.peer}`);
      if (cm.transformSet) lines.push(` set transform-set ${cm.transformSet}`);
      if (cm.matchAcl) lines.push(` match address ${cm.matchAcl}`);
      lines.push('!');
    }
  }
  if (config.secEdge) {
    if (config.secEdge.dhcpSnooping) lines.push('ip dhcp snooping');
    if (config.secEdge.dhcpSnoopingVlans?.length) lines.push(`ip dhcp snooping vlan ${config.secEdge.dhcpSnoopingVlans.join(',')}`);
    if (config.secEdge.daiVlans?.length) lines.push(`ip arp inspection vlan ${config.secEdge.daiVlans.join(',')}`);
    for (const z of config.secEdge.zones) lines.push(`zone security ${z}`);
    for (const cm of Object.values(config.secEdge.inspectClassMaps)) {
      lines.push(`class-map type inspect match-any ${cm.name}`);
      for (const proto of cm.protocols) lines.push(` match protocol ${proto}`);
      lines.push('!');
    }
    for (const pm of Object.values(config.secEdge.inspectPolicyMaps)) {
      lines.push(`policy-map type inspect ${pm.name}`);
      for (const [clsName, cfg] of Object.entries(pm.classes)) {
        lines.push(` class type inspect ${clsName}`);
        if (cfg.action) lines.push(`  ${cfg.action}`);
      }
      lines.push('!');
    }
    for (const zp of Object.values(config.secEdge.zonePairs)) {
      lines.push(`zone-pair security ${zp.name} source ${zp.src} destination ${zp.dst}`);
      if (zp.servicePolicy) lines.push(` service-policy type inspect ${zp.servicePolicy}`);
      lines.push('!');
    }
    if (config.secEdge.coppInputPolicy) {
      lines.push('control-plane', ` service-policy input ${config.secEdge.coppInputPolicy}`, '!');
    }
  }
  if (config.observability) {
    for (const n of config.observability.ntpServers) {
      lines.push(`ntp server ${n.ip}${n.prefer ? ' prefer' : ''}`);
    }
    if (config.observability.syslogTrap) lines.push(`logging trap ${config.observability.syslogTrap}`);
    if (config.observability.syslogSourceIf) lines.push(`logging source-interface ${config.observability.syslogSourceIf}`);
    for (const h of config.observability.syslogHosts) lines.push(`logging host ${h}`);
    for (const g of Object.values(config.observability.snmpGroups)) {
      lines.push(`snmp-server group ${g.name} ${g.version} ${g.level}`);
    }
    for (const u of Object.values(config.observability.snmpUsers)) {
      lines.push(`snmp-server user ${u.username} ${u.group} v3 auth ${u.authProto} ******* priv ${u.privProto} *******`);
    }
    for (const exp of Object.values(config.observability.flowExporters)) {
      lines.push(`flow exporter ${exp.name}`);
      if (exp.destination) lines.push(` destination ${exp.destination}`);
      if (exp.udpPort !== undefined) lines.push(` transport udp ${exp.udpPort}`);
      lines.push('!');
    }
    for (const mon of Object.values(config.observability.flowMonitors)) {
      lines.push(`flow monitor ${mon.name}`);
      if (mon.exporter) lines.push(` exporter ${mon.exporter}`);
      if (mon.record) lines.push(` record ${mon.record}`);
      lines.push('!');
    }
  }
  if (config.eemApplets) {
    for (const app of Object.values(config.eemApplets)) {
      lines.push(`event manager applet ${app.name}`);
      if (app.syslogPattern) lines.push(` event syslog pattern "${app.syslogPattern}"`);
      for (const act of app.actions) lines.push(` ${act}`);
      lines.push('!');
    }
  }
  if (config.defaultGateway) {
    lines.push(`ip default-gateway ${config.defaultGateway}`);
  }
  for (const route of config.routes) {
    const prefix = route.prefixLen;
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    const dottedMask = [24, 16, 8, 0].map(shift => (mask >>> shift) & 255).join('.');
    if (route.nextHop) lines.push(`ip route ${route.prefix} ${dottedMask} ${route.nextHop}`);
  }
  if (config.acls) {
    for (const [idStr, rules] of Object.entries(config.acls).sort(([a], [b]) => Number(a) - Number(b))) {
      for (const r of rules) {
        if (Number(idStr) < 100) {
          lines.push(`access-list ${idStr} ${r.action} ${r.src}`);
        } else {
          lines.push(`access-list ${idStr} ${r.action} ${r.protocol} ${r.src} ${r.dst ?? 'any'}${r.eqPort ? ` eq ${r.eqPort}` : ''}`);
        }
      }
    }
  }
  if (config.opsTshoot) {
    if (config.opsTshoot.macMoveNotification) lines.push('mac address-table notification mac-move');
    if (config.opsTshoot.macChangeNotification) lines.push('mac address-table notification change');
  }
  if (config.oobm) {
    if (config.oobm.sshSourceIf) lines.push(`ip ssh source-interface ${config.oobm.sshSourceIf}`);
    if (config.oobm.tacacsSourceIf) lines.push(`ip tacacs source-interface ${config.oobm.tacacsSourceIf}`);
    for (const r of config.oobm.vrfRoutes) {
      lines.push(`ip route vrf ${r.vrf} ${r.prefix} ${r.mask} ${r.nextHop}`);
    }
    for (const h of config.oobm.terminalHosts) {
      lines.push(`ip host ${h.name} ${h.port} ${h.ip}`);
    }
  }
  if (config.firewall) {
    const fw = config.firewall;
    if (fw.networkObjects) {
      for (const obj of Object.values(fw.networkObjects)) {
        lines.push(`object network ${obj.name}`);
        if (obj.kind === 'host' && obj.ip) lines.push(` host ${obj.ip}`);
        if (obj.kind === 'subnet' && obj.ip && obj.mask) lines.push(` subnet ${obj.ip} ${obj.mask}`);
        if (obj.nat) {
          if (obj.nat.mode === 'dynamic-interface') {
            lines.push(` nat (${obj.nat.srcZone},${obj.nat.dstZone}) dynamic interface`);
          } else if (obj.nat.mappedIp) {
            const svc =
              obj.nat.serviceProto && obj.nat.realPort && obj.nat.mappedPort
                ? ` service ${obj.nat.serviceProto} ${obj.nat.realPort} ${obj.nat.mappedPort}`
                : '';
            lines.push(` nat (${obj.nat.srcZone},${obj.nat.dstZone}) static ${obj.nat.mappedIp}${svc}`);
          }
        }
        lines.push('!');
      }
    }
    if (fw.namedAcls) {
      for (const [aclName, rules] of Object.entries(fw.namedAcls)) {
        for (const r of rules) {
          lines.push(
            `access-list ${aclName} extended ${r.action} ${r.protocol} ${r.src} ${r.dst}${r.eqPort ? ` eq ${r.eqPort}` : ''}`
          );
        }
      }
    }
    if (fw.accessGroups) {
      for (const [zone, ag] of Object.entries(fw.accessGroups)) {
        lines.push(`access-group ${ag.aclName} ${ag.direction} interface ${zone}`);
      }
    }
    if (fw.failover) {
      const fo = fw.failover;
      if (fo.enabled) lines.push('failover');
      if (fo.unit) lines.push(`failover lan unit ${fo.unit}`);
      if (fo.lanName && fo.lanIf) lines.push(`failover lan interface ${fo.lanName} ${fo.lanIf}`);
      if (fo.linkName && fo.linkIf) lines.push(`failover link ${fo.linkName} ${fo.linkIf}`);
      if (fo.lanName && fo.lanIp && fo.lanMask && fo.lanStandbyIp) {
        lines.push(`failover interface ip ${fo.lanName} ${fo.lanIp} ${fo.lanMask} standby ${fo.lanStandbyIp}`);
      }
      if (fo.linkName && fo.linkIp && fo.linkMask && fo.linkStandbyIp) {
        lines.push(`failover interface ip ${fo.linkName} ${fo.linkIp} ${fo.linkMask} standby ${fo.linkStandbyIp}`);
      }
      if (fo.key) lines.push('failover key ********');
      for (const z of fo.monitoredZones ?? []) lines.push(`monitor-interface ${z}`);
    }
    if (fw.anyconnect) {
      const ac = fw.anyconnect;
      for (const [pName, pool] of Object.entries(ac.localPools ?? {})) {
        lines.push(`ip local pool ${pName} ${pool.startIp}-${pool.endIp} mask ${pool.mask}`);
      }
      for (const [sName, srv] of Object.entries(ac.aaaServers ?? {})) {
        lines.push(`aaa-server ${sName} protocol ${srv.protocol}`);
        if (srv.hostIp) lines.push(`aaa-server ${sName} host ${srv.hostIp}`);
      }
      if (ac.webvpnZones?.length || ac.anyconnectEnabled) {
        lines.push('webvpn');
        for (const z of ac.webvpnZones ?? []) lines.push(` enable ${z}`);
        if (ac.anyconnectEnabled) lines.push(' anyconnect enable');
        lines.push('!');
      }
      for (const [gpName, gp] of Object.entries(ac.groupPolicies ?? {})) {
        lines.push(`group-policy ${gpName} internal`);
        lines.push(`group-policy ${gpName} attributes`);
        if (gp.protocol) lines.push(` vpn-tunnel-protocol ${gp.protocol}`);
        if (gp.dnsServer) lines.push(` dns-server value ${gp.dnsServer}`);
        if (gp.splitTunnelPolicy) lines.push(` split-tunnel-policy ${gp.splitTunnelPolicy}`);
        lines.push('!');
      }
      for (const [tgName, tg] of Object.entries(ac.tunnelGroups ?? {})) {
        if (tg.type) lines.push(`tunnel-group ${tgName} type ${tg.type}`);
        lines.push(`tunnel-group ${tgName} general-attributes`);
        if (tg.addressPool) lines.push(` address-pool ${tg.addressPool}`);
        if (tg.authServerGroup) lines.push(` authentication-server-group ${tg.authServerGroup}`);
        if (tg.secondaryAuthGroup) lines.push(` secondary-authentication-server-group ${tg.secondaryAuthGroup}`);
        if (tg.defaultGroupPolicy) lines.push(` default-group-policy ${tg.defaultGroupPolicy}`);
        lines.push('!');
      }
    }
    if (fw.ngfwPolicies) {
      for (const pol of Object.values(fw.ngfwPolicies)) {
        lines.push(`ngfw policy ${pol.name}`);
        if (pol.intrusionPolicy) {
          lines.push(` intrusion-policy ${pol.intrusionPolicy.name} mode ${pol.intrusionPolicy.mode}`);
        }
        for (const app of pol.blockedApps ?? []) lines.push(` application-control block ${app}`);
        for (const cat of pol.blockedUrlCategories ?? []) lines.push(` url-filtering block ${cat}`);
        if (pol.sslDecryption?.enabled && pol.sslDecryption.trustpoint) {
          lines.push(` ssl-decryption enable trustpoint ${pol.sslDecryption.trustpoint}`);
        }
        if (pol.defaultAction) lines.push(` default-action ${pol.defaultAction}`);
        if (pol.appliedZone) lines.push(` apply interface ${pol.appliedZone}`);
        lines.push('!');
      }
    }
  }
  if (config.wireless) {
    const w = config.wireless;
    if (w.lldpRun) lines.push('lldp run');
    if (w.cdpRun) lines.push('cdp run');
    if (w.fabricEnabled) lines.push('wireless fabric enable');
    if (w.iseRadiusServer) {
      lines.push(
        `radius server ${w.iseRadiusServer.name} address ipv4 ${w.iseRadiusServer.ip} auth-list ${w.iseRadiusServer.authList}`
      );
    }
    if (w.rrm5ghz?.dcaAuto) lines.push('ap dot11 5ghz rrm channel dca');
    if (w.rrm5ghz?.tpcAuto) lines.push('ap dot11 5ghz rrm txpower auto');
    if (w.rrm5ghz?.channelWidth) lines.push(`ap dot11 5ghz rrm channel width ${w.rrm5ghz.channelWidth}`);
    for (const wlan of Object.values(w.wlans ?? {})) {
      lines.push(`wlan ${wlan.profileName} ${wlan.wlanId} ${wlan.ssid}`);
      if (wlan.securityMode === 'wpa2-psk') lines.push(' security wpa wpa2');
      if (wlan.securityMode === 'wpa3-psk' || wlan.securityMode === 'wpa3-dot1x') lines.push(' security wpa wpa3');
      if (wlan.psk) lines.push(' security wpa psk set-key ascii 0 ********');
      if (wlan.authList) lines.push(` security dot1x authentication-list ${wlan.authList}`);
      if (wlan.fastTransition80211r) lines.push(' security ft');
      if (wlan.dot11k) lines.push(' radio policy dot11k');
      if (wlan.bssTransition80211v) lines.push(' bss-transition');
      lines.push(wlan.shutdown ? ' shutdown' : ' no shutdown');
      lines.push('!');
    }
    for (const pp of Object.values(w.policyProfiles ?? {})) {
      lines.push(`wireless profile policy ${pp.name}`);
      if (pp.vlanId !== undefined) lines.push(` vlan ${pp.vlanId}`);
      lines.push(pp.centralSwitching ? ' central switching' : ' no central switching');
      if (!pp.centralDhcp) lines.push(' no central dhcp');
      if (pp.aaaOverride) lines.push(' aaa-override');
      if (pp.radiusProfiling) lines.push(' radius-profiling');
      if (pp.fabricVn) lines.push(` fabric vn ${pp.fabricVn}`);
      if (pp.dynamicSgt) lines.push(' sgt-policy dynamic');
      lines.push(pp.shutdown ? ' shutdown' : ' no shutdown');
      lines.push('!');
    }
    for (const [tagName, mappings] of Object.entries(w.policyTags ?? {})) {
      lines.push(`wireless tag policy ${tagName}`);
      for (const [wlanName, polName] of Object.entries(mappings)) {
        lines.push(` wlan ${wlanName} policy ${polName}`);
      }
      lines.push('!');
    }
    for (const fp of Object.values(w.flexProfiles ?? {})) {
      lines.push(`wireless profile flex ${fp.name}`);
      if (fp.nativeVlanId !== undefined) lines.push(` native-vlan-id ${fp.nativeVlanId}`);
      for (const [vName, vId] of Object.entries(fp.vlanMappings ?? {})) {
        lines.push(` vlan-name ${vName} vlan-id ${vId}`);
      }
      lines.push('!');
    }
  }
  if (config.bannerMotd) {
    lines.push(`banner motd ^C${config.bannerMotd}^C`);
  }
  if (config.lines) {
    for (const [lineName, lcfg] of Object.entries(config.lines)) {
      lines.push(`line ${lineName}`);
      const asyncCfg = config.oobm?.asyncLines?.[lineName];
      if (asyncCfg?.noExec) lines.push(' no exec');
      if (asyncCfg?.modemInout) lines.push(' modem InOut');
      if (lcfg.execTimeout !== undefined) lines.push(` exec-timeout ${lcfg.execTimeout} ${lcfg.execTimeoutSeconds ?? 0}`);
      if (lcfg.loginLocal) lines.push(' login local');
      if (lcfg.transportInput?.length) lines.push(` transport input ${lcfg.transportInput.join(' ')}`);
      lines.push('!');
    }
  }
  lines.push('end');
  return lines.join('\n');
}

export function formatRunningConfig(device: DeviceState): string {
  return ['Building configuration...', '', 'Current configuration:', formatDeviceConfig(device)].join('\n');
}

export function formatStartupConfig(config?: SavedDeviceConfig): string {
  return config ? ['Using saved startup configuration:', formatDeviceConfig(config)].join('\n')
    : '% Non-volatile configuration memory is not available';
}
