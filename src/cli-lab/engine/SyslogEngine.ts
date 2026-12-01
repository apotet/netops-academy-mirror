import { evaluateGoals } from './GoalEvaluator';
import type {
  DeviceState,
  DeviceSyslogRuntime,
  GoalPredicate,
  NetworkState,
  Scenario,
  SyslogEntry,
  SyslogSeverity,
} from './types';

let syslogSeq = 1;
const MAX_SYSLOG_BUFFER = 140;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export function formatCiscoTimestamp(date = new Date()): string {
  const mon = MONTHS[date.getMonth()] ?? 'Nov';
  const day = String(date.getDate()).padStart(2, ' ');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  const ms = String(date.getMilliseconds()).padStart(3, '0');
  return `*${mon} ${day} ${hh}:${mm}:${ss}.${ms}`;
}

export function createSyslogEntry(
  deviceId: string,
  facility: string,
  severity: SyslogSeverity,
  mnemonic: string,
  message: string,
  source: SyslogEntry['source']
): SyslogEntry {
  const timestamp = formatCiscoTimestamp();
  const formatted = `${timestamp}: %${facility}-${severity}-${mnemonic}: ${message}`;
  return {
    id: syslogSeq++,
    timestamp,
    facility,
    severity,
    mnemonic,
    message,
    formatted,
    deviceId,
    source,
  };
}

export function ensureSyslogRuntime(device: DeviceState): DeviceSyslogRuntime {
  if (!device.syslogRuntime) {
    device.syslogRuntime = {
      buffer: [],
      terminalMonitor: false,
      activeDebugs: [],
      inspectedLogging: false,
      loggingBufferedSize: 65536,
    };
  }
  return device.syslogRuntime;
}

export function appendDeviceSyslogs(
  state: NetworkState,
  deviceId: string,
  entries: SyslogEntry[]
): NetworkState {
  if (entries.length === 0) return state;
  const dev = state.devices[deviceId];
  if (!dev) return state;
  const cur = dev.syslogRuntime ?? {
    buffer: [],
    terminalMonitor: false,
    activeDebugs: [],
    inspectedLogging: false,
    loggingBufferedSize: 65536,
  };
  const nextBuffer = [...cur.buffer, ...entries].slice(-MAX_SYSLOG_BUFFER);
  return {
    ...state,
    devices: {
      ...state.devices,
      [deviceId]: {
        ...dev,
        syslogRuntime: {
          ...cur,
          buffer: nextBuffer,
        },
      },
    },
  };
}

/**
 * Diffs previous vs next device state after a CLI command and generates
 * authentic Cisco IOS syslog events reflecting real configuration changes.
 */
export function emitReactiveSyslogs(
  prevState: NetworkState,
  nextState: NetworkState,
  deviceId: string,
  commandLine: string,
  commandId?: string
): SyslogEntry[] {
  const prev = prevState.devices[deviceId];
  const next = nextState.devices[deviceId];
  if (!prev || !next) return [];

  const out: SyslogEntry[] = [];
  const lower = commandLine.trim().toLowerCase();
  const stripped = lower.replace(/^do\s+/, '');

  // Leaving config mode -> SYS-5-CONFIG_I
  const wasInConfig = prev.modeCtx.mode.startsWith('config');
  const nowInConfig = next.modeCtx.mode.startsWith('config');
  if (wasInConfig && !nowInConfig && next.modeCtx.mode === 'privileged') {
    out.push(
      createSyslogEntry(deviceId, 'SYS', 5, 'CONFIG_I', 'Configured from console by console', 'reactive')
    );
  }

  // Save config -> SYS-5-CONFIG_P (prefer canonical commandId from resolver, fallback to pattern)
  const isSaveCmd = commandId
    ? commandId === 'cisco.write_memory' || commandId === 'cisco.copy_running_startup'
    : /^wr(i(t(e)?)?)?(\s+m\S*)?$/i.test(stripped) || /^cop\S*\s+ru\S*\s+st\S*/i.test(stripped);
  if (isSaveCmd) {
    out.push(
      createSyslogEntry(
        deviceId,
        'SYS',
        5,
        'CONFIG_P',
        'Running configuration written to nvram:startup-config',
        'reactive'
      )
    );
  }

  // Reload -> SYS-5-RESTART (prefer canonical commandId from resolver, fallback to pattern)
  const isReloadCmd = commandId
    ? commandId === 'cisco.reload_simulated'
    : /^rel(o(a(d)?)?)?(\s|$)/i.test(stripped);
  if (isReloadCmd) {
    out.push(
      createSyslogEntry(
        deviceId,
        'SYS',
        5,
        'RESTART',
        `System restarted from nvram:startup-config (${next.hostname})`,
        'reactive'
      )
    );
  }

  // Hostname change
  if (prev.hostname !== next.hostname) {
    out.push(
      createSyslogEntry(
        deviceId,
        'SYS',
        6,
        'HOSTNAME',
        `Hostname changed from ${prev.hostname} to ${next.hostname}`,
        'reactive'
      )
    );
  }

  // VLAN creations
  for (const [vidStr, v] of Object.entries(next.vlans)) {
    const vid = Number(vidStr);
    if (!prev.vlans[vid]) {
      out.push(
        createSyslogEntry(
          deviceId,
          'SW_VLAN',
          6,
          'VLAN_CREATED',
          `VLAN ${vid}${v.name ? ` (${v.name})` : ''} created in local VLAN database`,
          'reactive'
        )
      );
    }
  }

  // Interface transitions (adminUp, native VLAN, trunk allowed, IPv4/IPv6, VRRP, HSRP, BFD, Tunnel, FHS, ZBFW, NetFlow)
  for (const [ifName, nIf] of Object.entries(next.interfaces)) {
    const pIf = prev.interfaces[ifName];
    if (!pIf) {
      out.push(
        createSyslogEntry(
          deviceId,
          'LINEPROTO',
          5,
          'UPDOWN',
          `Logical interface ${ifName} created and initialized`,
          'reactive'
        )
      );
    } else {
      if (pIf.adminUp !== nIf.adminUp) {
        out.push(
          createSyslogEntry(
            deviceId,
            'LINK',
            3,
            'UPDOWN',
            `Interface ${ifName}, changed state to ${nIf.adminUp ? 'up' : 'administratively down'}`,
            'reactive'
          ),
          createSyslogEntry(
            deviceId,
            'LINEPROTO',
            5,
            'UPDOWN',
            `Line protocol on Interface ${ifName}, changed state to ${nIf.adminUp ? 'up' : 'down'}`,
            'reactive'
          )
        );
      }
      if (pIf.switchport?.nativeVlan !== nIf.switchport?.nativeVlan && nIf.switchport?.nativeVlan !== undefined) {
        out.push(
          createSyslogEntry(
            deviceId,
            'CDP',
            5,
            'NATIVE_VLAN_RESOLVED',
            `Native VLAN on ${ifName} aligned to VLAN ${nIf.switchport.nativeVlan}`,
            'reactive'
          )
        );
      }
      if (
        JSON.stringify(pIf.switchport?.trunkAllowed) !== JSON.stringify(nIf.switchport?.trunkAllowed) &&
        nIf.switchport?.trunkAllowed?.length
      ) {
        out.push(
          createSyslogEntry(
            deviceId,
            'ETHPORT',
            5,
            'IF_TRUNK_CHANGE',
            `${ifName} 802.1Q allowed VLANs updated to ${nIf.switchport.trunkAllowed.join(',')}`,
            'reactive'
          )
        );
      }
      if (!pIf.bfd && nIf.bfd) {
        out.push(
          createSyslogEntry(
            deviceId,
            'BFD',
            6,
            'BFD_SESS_CREATED',
            `BFD session created on ${ifName} (tx=${nIf.bfd.interval}ms rx=${nIf.bfd.minRx}ms mult=${nIf.bfd.multiplier})`,
            'reactive'
          )
        );
      }
      if (!pIf.mplsIp && nIf.mplsIp) {
        out.push(
          createSyslogEntry(
            deviceId,
            'LDP',
            5,
            'NBRCHG',
            `LDP Neighbor 10.255.0.2:0 on ${ifName} is UP (label binding synchronized)`,
            'reactive'
          )
        );
      }
      if (!pIf.tunnel?.ipsecProfile && nIf.tunnel?.ipsecProfile) {
        out.push(
          createSyslogEntry(
            deviceId,
            'CRYPTO',
            6,
            'IKEV2_SA_UP',
            `${ifName} protected by IPsec profile ${nIf.tunnel.ipsecProfile} — SA READY`,
            'reactive'
          )
        );
      }
      if (!pIf.zoneMember && nIf.zoneMember) {
        out.push(
          createSyslogEntry(
            deviceId,
            'FW',
            6,
            'ZONE_BIND',
            `Interface ${ifName} assigned to security zone ${nIf.zoneMember}`,
            'reactive'
          )
        );
      }
      if (!pIf.urpfMode && nIf.urpfMode) {
        out.push(
          createSyslogEntry(
            deviceId,
            'IP',
            5,
            'URPF_ENABLED',
            `Unicast RPF (${nIf.urpfMode}) activated on ${ifName}`,
            'reactive'
          )
        );
      }
      if (!pIf.flowMonitorIn && nIf.flowMonitorIn) {
        out.push(
          createSyslogEntry(
            deviceId,
            'FLOW',
            6,
            'MONITOR_ACTIVE',
            `Flexible NetFlow monitor ${nIf.flowMonitorIn} exporting ingress records from ${ifName}`,
            'reactive'
          )
        );
      }
      if (pIf.duplex !== nIf.duplex && nIf.duplex === 'full') {
        out.push(
          createSyslogEntry(
            deviceId,
            'CDP',
            5,
            'DUPLEX_RESOLVED',
            `${ifName} negotiated Full-Duplex — FCS/CRC and late-collision counters stabilized`,
            'reactive'
          )
        );
      }
      if (pIf.stormControl?.broadcastLevel !== nIf.stormControl?.broadcastLevel && nIf.stormControl?.broadcastLevel !== undefined) {
        out.push(
          createSyslogEntry(
            deviceId,
            'STORM_CONTROL',
            5,
            'THRESHOLD_SET',
            `Broadcast storm suppression armed on ${ifName} at ${nIf.stormControl.broadcastLevel.toFixed(2)}%`,
            'reactive'
          )
        );
      }
      if (pIf.ipMtu !== nIf.ipMtu && nIf.ipMtu !== undefined) {
        out.push(
          createSyslogEntry(
            deviceId,
            'IP',
            6,
            'MTU_CHANGE',
            `${ifName} IP MTU tuned to ${nIf.ipMtu} bytes — Path MTU blackhole mitigated`,
            'reactive'
          )
        );
      }
      if (pIf.tcpAdjustMss !== nIf.tcpAdjustMss && nIf.tcpAdjustMss !== undefined) {
        out.push(
          createSyslogEntry(
            deviceId,
            'TCP',
            6,
            'MSS_CLAMP',
            `${ifName} TCP MSS clamped to ${nIf.tcpAdjustMss} bytes for encapsulated flows`,
            'reactive'
          )
        );
      }
      if (pIf.ospfCost !== nIf.ospfCost && nIf.ospfCost !== undefined) {
        out.push(
          createSyslogEntry(
            deviceId,
            'OSPF',
            5,
            'COST_CHANGE',
            `${ifName} OSPF metric updated to ${nIf.ospfCost} — SPF recalculated for symmetric routing`,
            'reactive'
          )
        );
      }
      if (JSON.stringify(pIf.vrrp) !== JSON.stringify(nIf.vrrp) && nIf.vrrp) {
        const grp = Object.values(nIf.vrrp)[0];
        if (grp && (grp.priority ?? 100) >= 120 && grp.preempt) {
          out.push(
            createSyslogEntry(
              deviceId,
              'VRRP',
              6,
              'STATECHANGE',
              `${ifName} Grp ${grp.group} state Backup -> Master (Priority ${grp.priority}, Preempt active)`,
              'reactive'
            )
          );
        }
      }
      if (JSON.stringify(pIf.hsrp) !== JSON.stringify(nIf.hsrp) && nIf.hsrp) {
        const grp = Object.values(nIf.hsrp)[0];
        if (grp?.vip) {
          out.push(
            createSyslogEntry(
              deviceId,
              'HSRP',
              5,
              'STATECHANGE',
              `${ifName} Grp ${grp.group} state Standby -> Active (VIP ${grp.vip})`,
              'reactive'
            )
          );
        }
      }
    }
  }

  // OSPF / BGP / SSO / FHS / ZBFW / NTP / SNMP transitions
  if ((prev.ospf?.networks.length ?? 0) < (next.ospf?.networks.length ?? 0)) {
    out.push(
      createSyslogEntry(
        deviceId,
        'OSPF',
        5,
        'ADJCHG',
        `Process ${next.ospf?.processId ?? 1}, Nbr ${next.ospf?.routerId ?? '2.2.2.2'} from LOADING to FULL, Loading Done`,
        'reactive'
      )
    );
  }
  if (!prev.ospf?.nsfCisco && next.ospf?.nsfCisco) {
    out.push(
      createSyslogEntry(deviceId, 'OSPF', 5, 'NSF_ENABLED', 'Cisco NSF (Graceful Restart) activated for OSPF', 'reactive')
    );
  }
  if (!prev.haCore?.redundancySso && next.haCore?.redundancySso) {
    out.push(
      createSyslogEntry(deviceId, 'REDUNDANCY', 5, 'SSO_READY', 'Standby supervisor synchronized in Stateful Switchover (SSO) mode', 'reactive')
    );
  }
  if (JSON.stringify(prev.bgp?.neighbors) !== JSON.stringify(next.bgp?.neighbors) && next.bgp?.neighbors.length) {
    const lastNbr = next.bgp.neighbors[next.bgp.neighbors.length - 1];
    out.push(
      createSyslogEntry(
        deviceId,
        'BGP',
        5,
        'ADJCHANGE',
        `neighbor ${lastNbr.ip} (AS ${lastNbr.remoteAs}) Up${lastNbr.routeMapIn ? ` [policy ${lastNbr.routeMapIn} in]` : ''}`,
        'reactive'
      )
    );
  }
  if (!prev.secEdge?.dhcpSnooping && next.secEdge?.dhcpSnooping) {
    out.push(
      createSyslogEntry(deviceId, 'DHCP_SNOOPING', 5, 'ENABLED', 'Global DHCP Snooping binding table initialized', 'reactive')
    );
  }
  if ((prev.secEdge?.daiVlans?.length ?? 0) < (next.secEdge?.daiVlans?.length ?? 0)) {
    out.push(
      createSyslogEntry(
        deviceId,
        'SW_DAI',
        5,
        'ACTIVE',
        `Dynamic ARP Inspection enforcing binding validation on VLAN ${next.secEdge?.daiVlans?.join(',')}`,
        'reactive'
      )
    );
  }
  if (!prev.secEdge?.coppInputPolicy && next.secEdge?.coppInputPolicy) {
    out.push(
      createSyslogEntry(
        deviceId,
        'COPP',
        5,
        'POLICY_ATTACHED',
        `Control-Plane Policing policy ${next.secEdge.coppInputPolicy} protecting route-processor CPU`,
        'reactive'
      )
    );
  }
  if (!prev.firewall?.failover?.enabled && next.firewall?.failover?.enabled) {
    out.push(
      createSyslogEntry(
        deviceId,
        'ASA',
        1,
        '104001',
        `Switching to ACTIVE — Active/Standby Failover cluster synchronized (${next.firewall.failover.unit ?? 'primary'})`,
        'reactive'
      )
    );
  }
  if (!prev.firewall?.anyconnect?.anyconnectEnabled && next.firewall?.anyconnect?.anyconnectEnabled) {
    out.push(
      createSyslogEntry(
        deviceId,
        'ASA',
        6,
        '722022',
        `AnyConnect SSL/DTLS Remote Access VPN listener started on ${next.firewall.anyconnect.webvpnZones?.join(',') || 'outside'}`,
        'reactive'
      )
    );
  }
  if (JSON.stringify(prev.firewall?.ngfwPolicies) !== JSON.stringify(next.firewall?.ngfwPolicies) && next.firewall?.ngfwPolicies) {
    const pol = Object.values(next.firewall.ngfwPolicies)[0];
    if (pol?.appliedZone) {
      out.push(
        createSyslogEntry(
          deviceId,
          'FTD',
          5,
          '430003',
          `Firepower NGFW policy "${pol.name}" updated on ${pol.appliedZone} (IPS=${pol.intrusionPolicy?.mode ?? 'off'}, TLS=${pol.sslDecryption?.enabled ? 'decrypt' : 'off'})`,
          'reactive'
        )
      );
    }
  }
  if (!prev.wireless?.lldpRun && next.wireless?.lldpRun) {
    out.push(
      createSyslogEntry(
        deviceId,
        'ILPOWER',
        5,
        'POWER_GRANTED',
        `LLDP-MED enabled — Cisco 9130AX AP negotiated 25.5W PoE+ (802.3at Class 4)`,
        'reactive'
      )
    );
  }
  if (!prev.wireless?.fabricEnabled && next.wireless?.fabricEnabled) {
    out.push(
      createSyslogEntry(
        deviceId,
        'WLC',
        5,
        'FABRIC_CP_UP',
        `SD-Access Fabric-Enabled Wireless control-plane synchronized with LISP Map-Server`,
        'reactive'
      )
    );
  }
  if (JSON.stringify(prev.wireless?.wlans) !== JSON.stringify(next.wireless?.wlans) && next.wireless?.wlans) {
    const activeWlan = Object.values(next.wireless.wlans).find((w) => !w.shutdown);
    if (activeWlan) {
      out.push(
        createSyslogEntry(
          deviceId,
          'WLC',
          6,
          'WLAN_ACTIVE',
          `WLAN ${activeWlan.wlanId} ("${activeWlan.ssid}") broadcasting (${activeWlan.securityMode ?? 'wpa2'}${activeWlan.fastTransition80211r ? ', 802.11r FT' : ''})`,
          'reactive'
        )
      );
    }
  }
  if (!prev.observability?.ntpServers.length && next.observability?.ntpServers.length) {
    out.push(
      createSyslogEntry(
        deviceId,
        'NTP',
        5,
        'SYNC',
        `Clock synchronized to peer ${next.observability.ntpServers[0].ip}, stratum 2`,
        'reactive'
      )
    );
  }

  return out;
}

/**
 * Generates authentic syslog events for physical cable UP/DOWN link toggles.
 */
export function emitLinkToggleSyslogs(
  deviceId: string,
  ifName: string,
  isUp: boolean,
  hasBfd: boolean
): SyslogEntry[] {
  const out: SyslogEntry[] = [
    createSyslogEntry(
      deviceId,
      'LINK',
      3,
      'UPDOWN',
      `Interface ${ifName}, changed state to ${isUp ? 'up' : 'down'}`,
      'reactive'
    ),
    createSyslogEntry(
      deviceId,
      'LINEPROTO',
      5,
      'UPDOWN',
      `Line protocol on Interface ${ifName}, changed state to ${isUp ? 'up' : 'down'}`,
      'reactive'
    ),
    createSyslogEntry(
      deviceId,
      'SPANTREE',
      5,
      'TOPOTRAP',
      `Topology Change ${isUp ? 'recovery' : 'detected'} on ${ifName} — CST recalculating`,
      'reactive'
    ),
  ];
  if (!isUp && hasBfd) {
    out.push(
      createSyslogEntry(
        deviceId,
        'BFD',
        5,
        'SESSION_DOWN',
        `BFD neighbor on ${ifName} went DOWN in 150 ms — triggering fast reroute`,
        'reactive'
      )
    );
  }
  return out;
}

function symptomForPredicate(p: GoalPredicate, state: NetworkState, deviceId: string): SyslogEntry | null {
  const dev = state.devices[deviceId];
  if (!dev) return null;

  switch (p.type) {
    case 'if.admin':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'LINK',
        4,
        'ADMIN_DOWN',
        `Interface ${p.ifName} is ${p.up ? 'administratively down' : 'unexpectedly up'} — traffic blackholed`,
        'fault'
      );
    case 'if.nativeVlan':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'CDP',
        4,
        'NATIVE_VLAN_MISMATCH',
        `Native VLAN mismatch discovered on ${p.ifName} (local ${dev.interfaces[p.ifName]?.switchport?.nativeVlan ?? 1}), with peer (expected ${p.vlanId})`,
        'fault'
      );
    case 'vlan.exists':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'SW_VLAN',
        4,
        'VLAN_MISSING',
        `Tagged frames for VLAN ${p.vlanId} dropped — VLAN ${p.vlanId} absent in local database`,
        'fault'
      );
    case 'if.trunkAllowed':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'SPANTREE',
        3,
        'TRUNK_PRUNED',
        `Trunk ${p.ifName} dropping frames for VLAN ${p.vlans.join(',')} — missing from allowed list`,
        'fault'
      );
    case 'if.accessVlan':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'SW_MATM',
        4,
        'ACCESS_VLAN_ERR',
        `Host traffic on ${p.ifName} landing in wrong broadcast domain (current VLAN ${dev.interfaces[p.ifName]?.switchport?.accessVlan ?? 1})`,
        'fault'
      );
    case 'if.portSecurity':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'PORT_SECURITY',
        4,
        'UNPROTECTED_PORT',
        `Multiple unverified MAC addresses seen on ${p.ifName} — Port-Security policy inactive`,
        'fault'
      );
    case 'if.stpEdge':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'SPANTREE',
        4,
        'EDGE_TCN',
        `Host port ${p.ifName} triggering STP Topology Change (PortFast/BPDU Guard missing)`,
        'fault'
      );
    case 'ospf.configured':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'OSPF',
        4,
        'NO_ADJ',
        `OSPF Process ${p.processId} adjacency not established — verify router-id and transit networks in area ${p.area ?? 0}`,
        'fault'
      );
    case 'vrrp.group':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'VRRP',
        4,
        'STATECHANGE',
        `${p.ifName} Grp ${p.group} stuck in Backup (VIP ${p.vip}) — check priority/preempt/uplink track`,
        'fault'
      );
    case 'hsrp.group':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'HSRP',
        4,
        'STANDBY_STUCK',
        `${p.ifName} Grp ${p.group} gateway ${p.vip} not Active — verify priority and preempt`,
        'fault'
      );
    case 'ha.bfdNsf':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'BFD',
        4,
        'NO_SESSION',
        `Sub-second failure detection offline${p.bfdIfName ? ` on ${p.bfdIfName}` : ''} — OSPF NSF/SSO failover degraded to 40s`,
        'fault'
      );
    case 'bgp.routePolicy':
    case 'bgp.configured':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'BGP',
        3,
        'SUBOPTIMAL_PATH',
        `BGP traffic exiting backup peer (LP 100) — check prefix-list/route-map policy${'neighborIp' in p && p.neighborIp ? ` for ${p.neighborIp}` : ''}`,
        'fault'
      );
    case 'sp.mplsSr':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'LDP',
        4,
        'NO_LABEL_BINDING',
        `MPLS/SR-MPLS label forwarding incomplete${p.mplsIfName ? ` on ${p.mplsIfName}` : ''} — VPNv4 customer traffic dropped`,
        'fault'
      );
    case 'ipv6.ospfv3':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'IPV6',
        4,
        'ROUTING_DOWN',
        `IPv6 packets dropped${p.ifName ? ` on ${p.ifName}` : ''} — ipv6 unicast-routing or OSPFv3 adjacency missing`,
        'fault'
      );
    case 'nat.ipsec':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'CRYPTO',
        4,
        'IKMP_NO_SA',
        `Encrypted tunnel ${p.tunnelIf ?? 'Tunnel0'} DOWN / NAT overload incomplete — corporate WAN traffic unencrypted`,
        'fault'
      );
    case 'sec.fhsCopp':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'DHCP_SNOOPING',
        4,
        'ROGUE_OFFER',
        `Untrusted DHCP Offer & spoofed ARP detected on access segment — DHCP Snooping/DAI/IPSG/CoPP required`,
        'fault'
      );
    case 'sec.zbfwUrpf':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'FW',
        4,
        'UNZONED_BYPASS',
        `Perimeter traffic between INSIDE and OUTSIDE bypassing Stateful ZBFW / Strict uRPF anti-spoofing`,
        'fault'
      );
    case 'soc.observability':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'NTP',
        4,
        'UNSYNC_TELEMETRY',
        `Clock unsynchronized (stratum 16) and SOC SIEM/SNMPv3/NetFlow telemetry missing`,
        'fault'
      );
    case 'l2.vlanReachable':
      if (p.fromDevice !== deviceId && p.toDevice !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'SW_MATM',
        4,
        'VLAN_BLACKHOLE',
        `End-to-end L2 path for VLAN ${p.vlanId} broken between ${p.fromDevice} and ${p.toDevice}`,
        'fault'
      );
    case 'config.saved':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'SYS',
        5,
        'UNSAVED_CONFIG',
        'Running-config has unsaved changes — execute write memory to persist in NVRAM',
        'fault'
      );
    case 'oobm.mgmt':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'OOBM',
        4,
        'MGMT_UNISOLATED',
        `Management port ${p.mgmtIf} not isolated in VRF ${p.vrfName} — control-plane traffic leaking into production routing table`,
        'fault'
      );
    case 'oobm.terminalServer':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'TTY',
        4,
        'CONSOLE_HUNG',
        `RS-232 async console line busy/unconfigured and rack chassis unresponsive — check show line / show pdu status`,
        'fault'
      );
    case 'tshoot.l1l2':
      if (p.device !== deviceId) return null;
      if (p.duplexIf && dev.interfaces[p.duplexIf]?.duplex !== 'full') {
        return createSyslogEntry(
          deviceId,
          'CDP',
          4,
          'DUPLEX_MISMATCH',
          `Duplex mismatch discovered on ${p.duplexIf} (not half duplex on peer) — CRC/Late-Collision errors rising!`,
          'fault'
        );
      }
      return createSyslogEntry(
        deviceId,
        'SW_MATM',
        4,
        'MACFLAP_NOTIF',
        `Host 0050.56ab.1104 in vlan 10 is flapping between ${p.stormIf ?? 'Fa0/5'} and Gi0/1 — broadcast storm threshold exceeded`,
        'fault'
      );
    case 'tshoot.mtuNetflow':
      if (p.device !== deviceId) return null;
      if (p.tunnelIf && (dev.interfaces[p.tunnelIf]?.ipMtu ?? 1500) > (p.maxIpMtu ?? 1400)) {
        return createSyslogEntry(
          deviceId,
          'IP',
          4,
          'MTU_BLACKHOLE',
          `${p.tunnelIf} dropping oversized DF packets (>1400B) — HTTPS/SQL sessions hanging while small ICMP succeeds`,
          'fault'
        );
      }
      if (p.ospfCostIf && (dev.interfaces[p.ospfCostIf]?.ospfCost ?? 10) < (p.minOspfCost ?? 100)) {
        return createSyslogEntry(
          deviceId,
          'FW',
          3,
          'ASYMMETRIC_DROP',
          `Stateful firewall dropping TCP SYN-ACK return traffic bypassing via ${p.ospfCostIf} (low OSPF cost)`,
          'fault'
        );
      }
      return createSyslogEntry(
        deviceId,
        'FLOW',
        3,
        'ANOMALY_SPIKE',
        `NetFlow Top-Talker alert: sustained UDP flood from ${p.blockSrcIp ?? '198.51.100.66'} saturating ${p.blockIf ?? 'Gi0/0'} — inspect show flow monitor cache`,
        'fault'
      );
    case 'fw.zonesNat':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'ASA',
        3,
        '305006',
        `No translation group found for tcp src inside:10.10.10.25/51420 dst outside:93.184.216.34/443 — configure nameif/NAT/ACL`,
        'fault'
      );
    case 'fw.haAnyconnect':
      if (p.device !== deviceId) return null;
      if (!dev.firewall?.failover?.enabled) {
        return createSyslogEntry(
          deviceId,
          'ASA',
          2,
          '104004',
          `Active/Standby Failover cluster degraded — standby peer unreachable or failover disabled`,
          'fault'
        );
      }
      return createSyslogEntry(
        deviceId,
        'ASA',
        4,
        '716039',
        `AnyConnect Remote Access VPN authentication rejected — check pool, WebVPN, group-policy and 2FA AAA group`,
        'fault'
      );
    case 'fw.ngfwFtd':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'FTD',
        4,
        '430002',
        `Snort IPS / TLS Decryption gap on "${p.policyName}" — encrypted malware & BitTorrent flows bypassing perimeter NGFW`,
        'fault'
      );
    case 'fw.perimeterTriage':
      if (p.device !== deviceId) return null;
      if (p.staticNatObj && dev.firewall?.networkObjects?.[p.staticNatObj.name]?.nat?.mappedIp !== p.staticNatObj.mappedIp) {
        return createSyslogEntry(
          deviceId,
          'ASA',
          3,
          '305005',
          `No translation group found for tcp src outside:198.51.100.77/54122 dst outside:${p.staticNatObj.mappedIp}:443 (${p.staticNatObj.name} mapped to wrong IP!)`,
          'fault'
        );
      }
      if (p.outsideAcl && dev.firewall?.accessGroups?.[p.outsideAcl.appliedZone]?.aclName !== p.outsideAcl.aclName) {
        return createSyslogEntry(
          deviceId,
          'ASA',
          4,
          '106023',
          `Deny tcp src outside:198.51.100.77/54122 dst dmz:${p.outsideAcl.dstHost}/${p.outsideAcl.port} by access-group "implicit-deny"`,
          'fault'
        );
      }
      if (p.requireFailoverEnabled && !dev.firewall?.failover?.enabled) {
        return createSyslogEntry(
          deviceId,
          'ASA',
          1,
          '104003',
          `Failover OFF / interface "${p.monitoredZone ?? 'outside'}" unmonitored — HA standby unable to take over`,
          'fault'
        );
      }
      return createSyslogEntry(
        deviceId,
        'FTD',
        3,
        '430004',
        `Snort IPS alert (CVE-2024-3400) on "${p.ngfwPolicyName ?? 'CORP-EDGE-ACP'}" ONLY DETECTED (not blocked!) — switch IPS to prevention & block malware URLs`,
        'fault'
      );
    case 'wifi.apPortPoe':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'ILPOWER',
        3,
        'CONTROLLER_PORT_ERR',
        `Interface ${p.apIf} insufficient PoE+ power (${dev.interfaces[p.apIf]?.poe?.maxMw ?? 15400}mW) or LLDP negotiation missing — Cisco 9130AX AP operating in degraded 1x1 radio mode!`,
        'fault'
      );
    case 'wifi.wlcLocalSsid':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'WLC',
        4,
        'WLAN_DOWN',
        `SSID "${p.ssid}" not broadcasting — check WLAN profile, Policy Profile VLAN ${p.vlanId}, and Policy Tag ${p.policyTag}`,
        'fault'
      );
    case 'wifi.flexRoamingRrm':
      if (p.device !== deviceId) return null;
      if (p.requireLocalSwitching && dev.wireless?.policyProfiles?.[p.policyProfile]?.centralSwitching !== false) {
        return createSyslogEntry(
          deviceId,
          'WLC',
          3,
          'CAPWAP_DTLS_DOWN',
          `Branch WAN outage! Policy "${p.policyProfile}" stuck in central switching — branch Wi-Fi clients lost local LAN access (switch to FlexConnect local switching)`,
          'fault'
        );
      }
      return createSyslogEntry(
        deviceId,
        'WLC',
        4,
        'ROAM_FAIL',
        `VoIP client dropped during AP handoff on "${p.wlanProfile}" — 802.11r/k/v fast roaming or 5GHz RRM DCA/TPC not enabled`,
        'fault'
      );
    case 'wifi.iseFabricWireless':
      if (p.device !== deviceId) return null;
      return createSyslogEntry(
        deviceId,
        'WLC',
        3,
        'ISE_AAA_OVERRIDE_FAIL',
        `Cisco ISE returned Dynamic VLAN/SGT for "${p.wlanProfile}", but WLC dropped attributes — enable aaa-override, 802.1X and Fabric Wireless`,
        'fault'
      );
    default:
      return null;
  }
}

function debugEntryForFlag(flag: string, device: DeviceState): SyslogEntry {
  switch (flag) {
    case 'ospf-adj':
      return createSyslogEntry(
        device.id,
        'OSPF',
        7,
        'DEBUG_ADJ',
        `OSPF-1 ADJ: Send Hello to 224.0.0.5 area 0 (RID ${device.ospf?.routerId ?? 'unset'}, BFD=${device.ospf?.bfdAllInterfaces ? 'ON' : 'OFF'})`,
        'debug'
      );
    case 'bgp':
      return createSyslogEntry(
        device.id,
        'BGP',
        7,
        'DEBUG_FSM',
        `BGP(0): Keepalive / UPDATE check for AS ${device.bgp?.asn ?? 'none'} (${device.bgp?.neighbors.length ?? 0} peers configured)`,
        'debug'
      );
    case 'vrrp':
      return createSyslogEntry(
        device.id,
        'VRRP',
        7,
        'DEBUG_PKT',
        `VRRP: Advert pkt interval=1s preempt check on active L3 interfaces`,
        'debug'
      );
    case 'ikev2':
      return createSyslogEntry(
        device.id,
        'IKEV2',
        7,
        'DEBUG_NEG',
        `IKEv2: Checking SA proposals=${Object.keys(device.natVpn?.ikev2Proposals ?? {}).length} profiles=${Object.keys(device.natVpn?.ipsecProfiles ?? {}).length}`,
        'debug'
      );
    case 'nat':
      return createSyslogEntry(
        device.id,
        'NAT',
        7,
        'DEBUG_XLATE',
        `NAT: Overload=${device.natVpn?.natOverload ? `ACL ${device.natVpn.natOverload.aclId} -> ${device.natVpn.natOverload.outIf}` : 'NOT CONFIGURED'}`,
        'debug'
      );
    case 'spanning-tree':
      return createSyslogEntry(
        device.id,
        'STP',
        7,
        'DEBUG_BPDU',
        `STP: CST Bridge Priority=${device.stp?.priority ?? 32768} Hello=2s ForwardDelay=15s`,
        'debug'
      );
    case 'dhcp-snooping':
      return createSyslogEntry(
        device.id,
        'DHCP_SNOOP',
        7,
        'DEBUG_PKT',
        `DHCP_SNOOPING: Global=${device.secEdge?.dhcpSnooping ? 'ON' : 'OFF'} VLANs=${device.secEdge?.dhcpSnoopingVlans?.join(',') || 'none'}`,
        'debug'
      );
    default:
      return createSyslogEntry(device.id, 'DEBUG', 7, 'TRACE', `Active trace [${flag}] running on ${device.hostname}`, 'debug');
  }
}

/**
 * Seeds initial realistic diagnostic syslog entries into the device's logging
 * buffer when Live Logs mode is activated on a scenario.
 */
export function seedInitialDiagnosticLogs(
  scenario: Scenario,
  state: NetworkState,
  deviceId: string
): SyslogEntry[] {
  const dev = state.devices[deviceId];
  if (!dev || dev.vendor !== 'cisco-ios') return [];
  const evalRes = evaluateGoals(state, scenario.goals);
  const failed = evalRes.results.filter((r) => !r.passed && r.predicate.type !== 'ops.liveLogs' && r.predicate.type !== 'config.saved');
  const seeded: SyslogEntry[] = [
    createSyslogEntry(
      deviceId,
      'SYS',
      6,
      'LOGGING_ACTIVE',
      `Live Syslog Diagnostics armed on ${dev.hostname} — inspect via "show logging" or stream live via "terminal monitor"`,
      'system'
    ),
  ];
  const deviceSymptoms: SyslogEntry[] = [];
  for (const f of failed) {
    const sym = symptomForPredicate(f.predicate, state, deviceId);
    if (sym) {
      deviceSymptoms.push(sym);
      if (deviceSymptoms.length >= 3) break;
    }
  }
  seeded.push(...deviceSymptoms);
  return seeded;
}

/**
 * Emits 1 context-aware fault symptom (if any non-ops goal is still failing)
 * plus active debug traces on each periodic timer tick.
 */
export function generateLiveDiagnosticTick(
  scenario: Scenario,
  state: NetworkState,
  deviceId: string,
  tickIndex: number
): SyslogEntry[] {
  const dev = state.devices[deviceId];
  if (!dev || dev.vendor !== 'cisco-ios') return [];

  const entries: SyslogEntry[] = [];

  // 1. Active debugs always emit authentic severity-7 trace lines
  const debugs = dev.syslogRuntime?.activeDebugs ?? [];
  if (debugs.length > 0) {
    const flag = debugs[tickIndex % debugs.length];
    entries.push(debugEntryForFlag(flag, dev));
  }

  // 2. Emit one real diagnostic symptom for currently failing goals on THIS device
  const evalRes = evaluateGoals(state, scenario.goals);
  const failingNonOps = evalRes.results.filter(
    (r) => !r.passed && r.predicate.type !== 'ops.liveLogs'
  );
  const nonSaveFailures = failingNonOps.filter((r) => r.predicate.type !== 'config.saved');
  const pool = nonSaveFailures.length > 0 ? nonSaveFailures : failingNonOps;

  const deviceSymptoms = pool
    .map((item) => symptomForPredicate(item.predicate, state, deviceId))
    .filter((sym): sym is SyslogEntry => sym !== null);

  if (deviceSymptoms.length > 0) {
    entries.push(deviceSymptoms[tickIndex % deviceSymptoms.length]);
  }

  return entries;
}
