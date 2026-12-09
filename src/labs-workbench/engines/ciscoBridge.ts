import { CAPSTONE_102_ID, buildCapstone102Topology } from './linuxCapstone102';
import { ciscoEltexLacpScenario } from '../../cli-lab/scenarios/cisco-eltex-lacp';
import { ciscoEltexStpFailoverScenario } from '../../cli-lab/scenarios/cisco-eltex-stp-failover';
import { createMixedCiscoEltexLabEngine } from '../../cli-lab/vendors/eltex-mes';
import { ciscoEltexVlanDiagnosticScenario } from '../../cli-lab/scenarios/cisco-eltex-vlan-diagnostics';
import { eltexPortDiagnosticScenario } from '../../cli-lab/scenarios/eltex-port-diagnostic';
/**
 * Adapter bridging the REAL 39-command Cisco IOS simulator from legacy NetOps
 * (`src/cli-lab/engine/*`, `src/cli-lab/vendors/cisco-ios/*`, `src/cli-lab/scenarios/*`)
 * into the NetOps Academy Lab Core lifecycle & Unified Topology projection.
 */

import { projectEltexPilotGoalState } from './eltexPilotScenarios';
import { LabEngine } from '../../cli-lab/engine/LabEngine';
import { deriveSpanningTree, isStpLinkForwarding, type SpanningTreeResult } from '../../cli-lab/engine/SpanningTree';
import { deriveVlanForwarding } from '../../cli-lab/engine/VlanForwarding';
import { evaluateGoals } from '../../cli-lab/engine/GoalEvaluator';
import { hasUnsavedChanges } from '../../cli-lab/engine/ConfigPersistence';
import { checkHostIpv4Reachability } from '../../cli-lab/engine/HostIpv4Reachability';
import { checkSviIpv4Reachability } from '../../cli-lab/engine/SviIpv4Reachability';
import { ciscoIosProfile } from '../../cli-lab/vendors/cisco-ios/profile';
import { ciscoIosCommands } from '../../cli-lab/vendors/cisco-ios/commands';
import { formatRunningConfig } from '../../cli-lab/vendors/cisco-ios/configFormatter';
import type { DeviceState, GoalCheckResult, NetworkState, Scenario } from '../../cli-lab/engine/types';
import type { LinuxHostState, LinuxScenarioSpec } from './linuxEngine';
import { WEB101_APP_IP, WEB101_CLIENT_IP } from './linuxCapstone101';

// All 11 real legacy Cisco IOS scenarios preserved with original IDs
import { ciscoIosModesScenario } from '../../cli-lab/scenarios/cisco-ios-modes';
import { ciscoShowDiagnosticScenario } from '../../cli-lab/scenarios/cisco-show-diagnostic';
import { ciscoVlanAccessScenario } from '../../cli-lab/scenarios/cisco-vlan-access';
import { ciscoAccessSviFollowupScenario } from '../../cli-lab/scenarios/cisco-access-svi-followup';
import { ciscoTrunkScenario } from '../../cli-lab/scenarios/cisco-trunk';
import { ciscoL3GatewayScenario } from '../../cli-lab/scenarios/cisco-l3-gateway';
import { ciscoTwoSwitchVlanScenario } from '../../cli-lab/scenarios/cisco-two-switch-vlan';
import { ciscoTwoSwitchTrunkDiagnosticScenario } from '../../cli-lab/scenarios/cisco-two-switch-trunk-diagnostics';
import { ciscoTwoSwitchSviScenario } from '../../cli-lab/scenarios/cisco-two-switch-svi';
import { ciscoThreeSwitchMissingVlanScenario } from '../../cli-lab/scenarios/cisco-three-switch-missing-vlan';
import { ciscoFourSwitchHostRingScenario } from '../../cli-lab/scenarios/cisco-four-switch-host-ring';

// 13 new progressive Cisco IOS mastery scenarios (Zero -> Enterprise Architect)
import {
  architectEnterpriseCapstoneScenario,
  iosBasicsCdpPortRecoveryScenario,
  iosBasicsHardeningMgmtScenario,
  iosBasicsPassportNvramScenario,
  iosBasicsSshVtyScenario,
  l2EtherchannelLacpScenario,
  l2PortSecurityNativeVlanScenario,
  l3BranchHqStaticRoutingScenario,
  l3RouterOnAStickScenario,
  proDhcpExtendedAclScenario,
  proHsrpActiveStandbyScenario,
  proOspfSingleAreaScenario,
  stpRootElectionScenario,
} from '../../cli-lab/scenarios/cisco-mastery-curriculum';
import {
  seniorAaaNacEemScenario,
  seniorEnterpriseQosScenario,
  seniorIndustrialOtScenario,
  seniorVrfBgpMulticastScenario,
} from '../../cli-lab/scenarios/cisco-senior-curriculum';
import {
  archDcVxlanEvpnVpcScenario,
  archNetDevOpsYangTelemetryScenario,
  archSdAccessLispSgtScenario,
  archSdWanAarMacsecScenario,
} from '../../cli-lab/scenarios/cisco-architect-curriculum';
import {
  ccieIpv6DualStackOspfv3BgpScenario,
  ccieSpMplsL3vpnSrScenario,
  ccieWarRoomIncidentTriageScenario,
  ccieZeroDowntimeVrrpBfdScenario,
} from '../../cli-lab/scenarios/cisco-ccie-curriculum';
import {
  secCampusFhsCoppScenario,
  secNatPatIpsecIkev2Scenario,
  secSocNetflowSnmpv3AuditScenario,
  secZbfwUrpfPerimeterScenario,
} from '../../cli-lab/scenarios/cisco-security-curriculum';
import {
  liveLogCampusTriageScenario,
  liveLogCoreBgpVpnOutageScenario,
} from '../../cli-lab/scenarios/cisco-live-logs-curriculum';
import {
  oobmMgmtVrfScenario,
  oobmTerminalServerPduScenario,
  tshootL1L2DuplexStormScenario,
  tshootMtuAsymmetricNetflowScenario,
} from '../../cli-lab/scenarios/cisco-oobm-tshoot-curriculum';
import {
  fwAsaFailoverAnyconnect2faScenario,
  fwAsaZonesNatDmzScenario,
  fwFtdNgfwIpsAvcTlsScenario,
  fwPerimeterIncidentTriageScenario,
} from '../../cli-lab/scenarios/cisco-firewall-ngfw-curriculum';
import {
  wifiApPoeWlcLocalModeScenario,
  wifiFlexconnectRoamingRrmScenario,
  wifiIncidentLiveTriageScenario,
  wifiIseDot1xSgtFabricScenario,
} from '../../cli-lab/scenarios/cisco-wireless-wlc-curriculum';
import {
  capstoneCampusWifiNgfwOutageScenario,
  capstoneDcWanSreBlackoutScenario,
} from '../../cli-lab/scenarios/cisco-capstone-curriculum';

import type { ContractRef, LabObservation, LabSnapshot, LabTopology } from '../core/labCoreContract';

export type CliMasteryCategory =
  | '01 · Основы IOS'
  | '02 · L2 VLAN и Trunk'
  | '03 · Агрегация и STP'
  | '04 · L3, SVI и Inter-VLAN'
  | '05 · OSPF, ACL, DHCP и HSRP'
  | '06 · Senior Enterprise и OT'
  | '07 · Архитектор сетей'
  | '08 · SP, IPv6 и War-Room'
  | '09 · Периметр, VPN и Безопасность'
  | '10 · Диагностика по логам (Live)'
  | '11 · OOBM и Глубокий Траблшутинг'
  | '12 · Периметр и NGFW (ASA / FTD)'
  | '13 · Корпоративный Wi-Fi (WLC 9800)'
  | '14 · Финальный экзамен (Capstone)'
  | 'Свободная практика';

export const CLI_MASTERY_TIERS: readonly { id: CliMasteryCategory; shortLabel: string; rank: string }[] = [
  { id: '01 · Основы IOS', shortLabel: '01 Основы IOS', rank: 'Старт с нуля' },
  { id: '02 · L2 VLAN и Trunk', shortLabel: '02 VLAN & Trunk', rank: 'Junior' },
  { id: '03 · Агрегация и STP', shortLabel: '03 STP & LACP', rank: 'Middle' },
  { id: '04 · L3, SVI и Inter-VLAN', shortLabel: '04 L3 & Inter-VLAN', rank: 'CCNA' },
  { id: '05 · OSPF, ACL, DHCP и HSRP', shortLabel: '05 OSPF · ACL · HSRP', rank: 'Pro / CCNP' },
  { id: '06 · Senior Enterprise и OT', shortLabel: '06 Senior & OT', rank: 'Senior / Lead' },
  { id: '07 · Архитектор сетей', shortLabel: '07 Архитектор', rank: 'Principal' },
  { id: '08 · SP, IPv6 и War-Room', shortLabel: '08 CCIE & War-Room', rank: 'CCIE / Distinguished' },
  { id: '09 · Периметр, VPN и Безопасность', shortLabel: '09 Security & VPN', rank: 'CCIE Security' },
  { id: '10 · Диагностика по логам (Live)', shortLabel: '10 Live Syslog', rank: 'Live NOC / SRE' },
  { id: '11 · OOBM и Глубокий Траблшутинг', shortLabel: '11 OOBM & T-Shoot', rank: 'Principal SRE / Ops' },
  { id: '12 · Периметр и NGFW (ASA / FTD)', shortLabel: '12 NGFW / ASA / FTD', rank: 'Junior → Senior Firewall' },
  { id: '13 · Корпоративный Wi-Fi (WLC 9800)', shortLabel: '13 Wi-Fi & WLC 9800', rank: 'Junior → Senior Wireless' },
  { id: '14 · Финальный экзамен (Capstone)', shortLabel: '14 Capstone Exam', rank: 'CCIE Boss-Fight' },
  { id: 'Свободная практика', shortLabel: 'Полигон', rank: 'Sandbox' },
];

export interface CliScenarioBundle {
  readonly scenario: Scenario;
  readonly category: CliMasteryCategory;
  readonly legacyFile: string;
  readonly revision: number;
  readonly isSandbox?: boolean;
}

function buildFreeSandboxScenario(): Scenario {
  const base = structuredClone(ciscoFourSwitchHostRingScenario.initialState);
  for (const swId of ['sw1', 'sw2', 'sw3', 'sw4']) {
    const sw = base.devices[swId];
    if (!sw) continue;
    sw.privilege = 15;
    sw.modeCtx = { mode: 'privileged' };
    sw.vlans[10] = { id: 10, name: 'OFFICE', active: true };
    sw.vlans[20] = { id: 20, name: 'SERVERS', active: true };
    sw.interfaces['Vlan10'] = {
      name: 'Vlan10',
      adminUp: true,
      ipv4: {
        address: `10.10.10.${swId === 'sw1' ? 1 : swId === 'sw2' ? 2 : swId === 'sw3' ? 3 : 4}`,
        prefix: 24,
        mask: '255.255.255.0',
      },
    };
  }
  return {
    id: 'netops-sandbox-four-switch-ring',
    title: 'Свободный полигон: 4 коммутатора, 8 Linux-хостов и STP',
    description:
      'Полноценная свободная практика без ограничений по шагам: управляйте всеми 4 Cisco-коммутаторами, подключайтесь к Linux-хостам PC1–PC8, рвите физические линки на топологии и тестируйте любые из 70+ команд Cisco IOS.',
    vendor: 'cisco-ios',
    concepts: ['vlan', 'trunk', 'stp', 'svi', 'linux-host', 'free-practice'],
    difficulty: 2,
    modesAllowed: ['learn', 'drill', 'task'],
    initialState: base,
    steps: [
      {
        id: 'sandbox-explore',
        instruction: 'Свободная практика: настройте STP priority, VLAN, EtherChannel, SSH, OSPF или протестируйте отказ линка прямо на схеме.',
        hint: 'Попробуйте: show spanning-tree, show cdp neighbors, show vlan brief, ping 10.10.10.2, или кликните по ПК PC1.',
        explanation: 'Все изменения немедленно отражаются в модели STP, таблице портов и трассировке пакетов.',
        accept: [],
      },
    ],
    goals: [],
    successMessage: 'Свободный полигон активен.',
  };
}

export const CLI_SCENARIO_CATALOG: readonly CliScenarioBundle[] = [
  // ── 01 · Основы IOS (6 сценариев: от первого enable до SSHv2) ──
  {
    scenario: { ...ciscoIosModesScenario, title: `1.1 · ${ciscoIosModesScenario.title}` },
    category: '01 · Основы IOS',
    legacyFile: 'src/cli-lab/scenarios/cisco-ios-modes.ts',
    revision: 1,
  },
  {
    scenario: { ...ciscoShowDiagnosticScenario, title: `1.2 · ${ciscoShowDiagnosticScenario.title}` },
    category: '01 · Основы IOS',
    legacyFile: 'src/cli-lab/scenarios/cisco-show-diagnostic.ts',
    revision: 1,
  },
  {
    scenario: iosBasicsPassportNvramScenario,
    category: '01 · Основы IOS',
    legacyFile: 'src/cli-lab/scenarios/cisco-mastery-curriculum.ts',
    revision: 1,
  },
  {
    scenario: iosBasicsCdpPortRecoveryScenario,
    category: '01 · Основы IOS',
    legacyFile: 'src/cli-lab/scenarios/cisco-mastery-curriculum.ts',
    revision: 1,
  },
  {
    scenario: iosBasicsHardeningMgmtScenario,
    category: '01 · Основы IOS',
    legacyFile: 'src/cli-lab/scenarios/cisco-mastery-curriculum.ts',
    revision: 1,
  },
  {
    scenario: iosBasicsSshVtyScenario,
    category: '01 · Основы IOS',
    legacyFile: 'src/cli-lab/scenarios/cisco-mastery-curriculum.ts',
    revision: 1,
  },

  // ── 02 · L2 VLAN и Trunk (6 сценариев) ──
  {
    scenario: { ...ciscoVlanAccessScenario, title: `2.1 · ${ciscoVlanAccessScenario.title}` },
    category: '02 · L2 VLAN и Trunk',
    legacyFile: 'src/cli-lab/scenarios/cisco-vlan-access.ts',
    revision: 1,
  },
  {
    scenario: { ...ciscoTrunkScenario, title: `2.2 · ${ciscoTrunkScenario.title}` },
    category: '02 · L2 VLAN и Trunk',
    legacyFile: 'src/cli-lab/scenarios/cisco-trunk.ts',
    revision: 1,
  },
  {
    scenario: { ...ciscoTwoSwitchVlanScenario, title: `2.3 · ${ciscoTwoSwitchVlanScenario.title}` },
    category: '02 · L2 VLAN и Trunk',
    legacyFile: 'src/cli-lab/scenarios/cisco-two-switch-vlan.ts',
    revision: 1,
  },
  {
    scenario: { ...ciscoTwoSwitchTrunkDiagnosticScenario, title: `2.4 · ${ciscoTwoSwitchTrunkDiagnosticScenario.title}` },
    category: '02 · L2 VLAN и Trunk',
    legacyFile: 'src/cli-lab/scenarios/cisco-two-switch-trunk-diagnostics.ts',
    revision: 1,
  },
  {
    scenario: { ...ciscoThreeSwitchMissingVlanScenario, title: `2.5 · ${ciscoThreeSwitchMissingVlanScenario.title}` },
    category: '02 · L2 VLAN и Trunk',
    legacyFile: 'src/cli-lab/scenarios/cisco-three-switch-missing-vlan.ts',
    revision: 1,
  },
  {
    scenario: l2PortSecurityNativeVlanScenario,
    category: '02 · L2 VLAN и Trunk',
    legacyFile: 'src/cli-lab/scenarios/cisco-mastery-curriculum.ts',
    revision: 1,
  },

  {
    scenario: eltexPortDiagnosticScenario,
    category: '02 · L2 VLAN и Trunk',
    legacyFile: 'src/cli-lab/scenarios/eltex-port-diagnostic.ts',
    revision: 1,
  },

  {
    scenario: ciscoEltexVlanDiagnosticScenario,
    category: '02 · L2 VLAN и Trunk',
    legacyFile: 'src/cli-lab/scenarios/cisco-eltex-vlan-diagnostics.ts',
    revision: 1,
  },

  // ── 03 · Агрегация и STP (3 сценария) ──
  {
    scenario: l2EtherchannelLacpScenario,
    category: '03 · Агрегация и STP',
    legacyFile: 'src/cli-lab/scenarios/cisco-mastery-curriculum.ts',
    revision: 1,
  },
  {
    scenario: stpRootElectionScenario,
    category: '03 · Агрегация и STP',
    legacyFile: 'src/cli-lab/scenarios/cisco-mastery-curriculum.ts',
    revision: 1,
  },
  {
    scenario: { ...ciscoFourSwitchHostRingScenario, title: `3.3 · ${ciscoFourSwitchHostRingScenario.title}` },
    category: '03 · Агрегация и STP',
    legacyFile: 'src/cli-lab/scenarios/cisco-four-switch-host-ring.ts',
    revision: 1,
  },

  {
    scenario: ciscoEltexStpFailoverScenario,
    category: '03 · Агрегация и STP',
    legacyFile: 'src/cli-lab/scenarios/cisco-eltex-stp-failover.ts',
    revision: 1,
  },

  {
    scenario: ciscoEltexLacpScenario,
    category: '03 · Агрегация и STP',
    legacyFile: 'src/cli-lab/scenarios/cisco-eltex-lacp.ts',
    revision: 1,
  },

  // ── 04 · L3, SVI и Inter-VLAN (5 сценариев) ──
  {
    scenario: { ...ciscoAccessSviFollowupScenario, title: `4.1 · ${ciscoAccessSviFollowupScenario.title}` },
    category: '04 · L3, SVI и Inter-VLAN',
    legacyFile: 'src/cli-lab/scenarios/cisco-access-svi-followup.ts',
    revision: 1,
  },
  {
    scenario: { ...ciscoL3GatewayScenario, title: `4.2 · ${ciscoL3GatewayScenario.title}` },
    category: '04 · L3, SVI и Inter-VLAN',
    legacyFile: 'src/cli-lab/scenarios/cisco-l3-gateway.ts',
    revision: 1,
  },
  {
    scenario: { ...ciscoTwoSwitchSviScenario, title: `4.3 · ${ciscoTwoSwitchSviScenario.title}` },
    category: '04 · L3, SVI и Inter-VLAN',
    legacyFile: 'src/cli-lab/scenarios/cisco-two-switch-svi.ts',
    revision: 1,
  },
  {
    scenario: l3RouterOnAStickScenario,
    category: '04 · L3, SVI и Inter-VLAN',
    legacyFile: 'src/cli-lab/scenarios/cisco-mastery-curriculum.ts',
    revision: 1,
  },
  {
    scenario: l3BranchHqStaticRoutingScenario,
    category: '04 · L3, SVI и Inter-VLAN',
    legacyFile: 'src/cli-lab/scenarios/cisco-mastery-curriculum.ts',
    revision: 1,
  },

  // ── 05 · OSPF, ACL, DHCP и HSRP (3 сценария) ──
  {
    scenario: proOspfSingleAreaScenario,
    category: '05 · OSPF, ACL, DHCP и HSRP',
    legacyFile: 'src/cli-lab/scenarios/cisco-mastery-curriculum.ts',
    revision: 1,
  },
  {
    scenario: proDhcpExtendedAclScenario,
    category: '05 · OSPF, ACL, DHCP и HSRP',
    legacyFile: 'src/cli-lab/scenarios/cisco-mastery-curriculum.ts',
    revision: 1,
  },
  {
    scenario: proHsrpActiveStandbyScenario,
    category: '05 · OSPF, ACL, DHCP и HSRP',
    legacyFile: 'src/cli-lab/scenarios/cisco-mastery-curriculum.ts',
    revision: 1,
  },

  // ── 06 · Senior Enterprise и OT (4 сценария: NAC/AAA/EEM, VRF/BGP/Multicast, QoS, Industrial OT) ──
  {
    scenario: seniorAaaNacEemScenario,
    category: '06 · Senior Enterprise и OT',
    legacyFile: 'src/cli-lab/scenarios/cisco-senior-curriculum.ts',
    revision: 1,
  },
  {
    scenario: seniorVrfBgpMulticastScenario,
    category: '06 · Senior Enterprise и OT',
    legacyFile: 'src/cli-lab/scenarios/cisco-senior-curriculum.ts',
    revision: 1,
  },
  {
    scenario: seniorEnterpriseQosScenario,
    category: '06 · Senior Enterprise и OT',
    legacyFile: 'src/cli-lab/scenarios/cisco-senior-curriculum.ts',
    revision: 1,
  },
  {
    scenario: seniorIndustrialOtScenario,
    category: '06 · Senior Enterprise и OT',
    legacyFile: 'src/cli-lab/scenarios/cisco-senior-curriculum.ts',
    revision: 1,
  },

  // ── 07 · Архитектор сетей (4 флагманских сценария Principal + Финальный экзамен + Полигон) ──
  {
    scenario: {
      ...archDcVxlanEvpnVpcScenario,
      title: `7.1 · ${archDcVxlanEvpnVpcScenario.title}`,
    },
    category: '07 · Архитектор сетей',
    legacyFile: 'src/cli-lab/scenarios/cisco-architect-curriculum.ts',
    revision: 1,
  },
  {
    scenario: {
      ...archSdAccessLispSgtScenario,
      title: `7.2 · ${archSdAccessLispSgtScenario.title}`,
    },
    category: '07 · Архитектор сетей',
    legacyFile: 'src/cli-lab/scenarios/cisco-architect-curriculum.ts',
    revision: 1,
  },
  {
    scenario: {
      ...archSdWanAarMacsecScenario,
      title: `7.3 · ${archSdWanAarMacsecScenario.title}`,
    },
    category: '07 · Архитектор сетей',
    legacyFile: 'src/cli-lab/scenarios/cisco-architect-curriculum.ts',
    revision: 1,
  },
  {
    scenario: {
      ...archNetDevOpsYangTelemetryScenario,
      title: `7.4 · ${archNetDevOpsYangTelemetryScenario.title}`,
    },
    category: '07 · Архитектор сетей',
    legacyFile: 'src/cli-lab/scenarios/cisco-architect-curriculum.ts',
    revision: 1,
  },
  {
    scenario: {
      ...architectEnterpriseCapstoneScenario,
      title: architectEnterpriseCapstoneScenario.title.replace(/^6\.1/, '7.5'),
      nextScenarioId: 'ccie-zero-downtime-vrrp-bfd',
    },
    category: '07 · Архитектор сетей',
    legacyFile: 'src/cli-lab/scenarios/cisco-mastery-curriculum.ts',
    revision: 1,
  },

  // ── 08 · Service Provider, IPv6 и War-Room (CCIE / Distinguished, 4 сценария) ──
  {
    scenario: {
      ...ccieZeroDowntimeVrrpBfdScenario,
      title: `8.1 · ${ccieZeroDowntimeVrrpBfdScenario.title}`,
    },
    category: '08 · SP, IPv6 и War-Room',
    legacyFile: 'src/cli-lab/scenarios/cisco-ccie-curriculum.ts',
    revision: 1,
  },
  {
    scenario: {
      ...ccieSpMplsL3vpnSrScenario,
      title: `8.2 · ${ccieSpMplsL3vpnSrScenario.title}`,
    },
    category: '08 · SP, IPv6 и War-Room',
    legacyFile: 'src/cli-lab/scenarios/cisco-ccie-curriculum.ts',
    revision: 1,
  },
  {
    scenario: {
      ...ccieIpv6DualStackOspfv3BgpScenario,
      title: `8.3 · ${ccieIpv6DualStackOspfv3BgpScenario.title}`,
    },
    category: '08 · SP, IPv6 и War-Room',
    legacyFile: 'src/cli-lab/scenarios/cisco-ccie-curriculum.ts',
    revision: 1,
  },
  {
    scenario: {
      ...ccieWarRoomIncidentTriageScenario,
      title: `8.4 · ${ccieWarRoomIncidentTriageScenario.title}`,
      nextScenarioId: 'sec-nat-pat-ipsec-ikev2',
    },
    category: '08 · SP, IPv6 и War-Room',
    legacyFile: 'src/cli-lab/scenarios/cisco-ccie-curriculum.ts',
    revision: 1,
  },

  // ── 09 · Периметр, VPN и Безопасность (CCIE Security / Edge, 4 сценария) ──
  {
    scenario: {
      ...secNatPatIpsecIkev2Scenario,
      title: `9.1 · ${secNatPatIpsecIkev2Scenario.title}`,
    },
    category: '09 · Периметр, VPN и Безопасность',
    legacyFile: 'src/cli-lab/scenarios/cisco-security-curriculum.ts',
    revision: 1,
  },
  {
    scenario: {
      ...secCampusFhsCoppScenario,
      title: `9.2 · ${secCampusFhsCoppScenario.title}`,
    },
    category: '09 · Периметр, VPN и Безопасность',
    legacyFile: 'src/cli-lab/scenarios/cisco-security-curriculum.ts',
    revision: 1,
  },
  {
    scenario: {
      ...secZbfwUrpfPerimeterScenario,
      title: `9.3 · ${secZbfwUrpfPerimeterScenario.title}`,
    },
    category: '09 · Периметр, VPN и Безопасность',
    legacyFile: 'src/cli-lab/scenarios/cisco-security-curriculum.ts',
    revision: 1,
  },
  {
    scenario: {
      ...secSocNetflowSnmpv3AuditScenario,
      title: `9.4 · ${secSocNetflowSnmpv3AuditScenario.title}`,
      nextScenarioId: 'live-log-campus-triage',
    },
    category: '09 · Периметр, VPN и Безопасность',
    legacyFile: 'src/cli-lab/scenarios/cisco-security-curriculum.ts',
    revision: 1,
  },

  // ── 10 · Диагностика по логам (Live Syslog / NOC Triage, 2 сценария) ──
  {
    scenario: {
      ...liveLogCampusTriageScenario,
      title: `10.1 · ${liveLogCampusTriageScenario.title}`,
    },
    category: '10 · Диагностика по логам (Live)',
    legacyFile: 'src/cli-lab/scenarios/cisco-live-logs-curriculum.ts',
    revision: 1,
  },
  {
    scenario: {
      ...liveLogCoreBgpVpnOutageScenario,
      title: `10.2 · ${liveLogCoreBgpVpnOutageScenario.title}`,
      nextScenarioId: 'oobm-mgmt-vrf-isolation',
    },
    category: '10 · Диагностика по логам (Live)',
    legacyFile: 'src/cli-lab/scenarios/cisco-live-logs-curriculum.ts',
    revision: 1,
  },

  // ── 11 · OOBM и Глубокий Траблшутинг (Principal SRE / Ops, 4 сценария) ──
  {
    scenario: oobmMgmtVrfScenario,
    category: '11 · OOBM и Глубокий Траблшутинг',
    legacyFile: 'src/cli-lab/scenarios/cisco-oobm-tshoot-curriculum.ts',
    revision: 1,
  },
  {
    scenario: oobmTerminalServerPduScenario,
    category: '11 · OOBM и Глубокий Траблшутинг',
    legacyFile: 'src/cli-lab/scenarios/cisco-oobm-tshoot-curriculum.ts',
    revision: 1,
  },
  {
    scenario: tshootL1L2DuplexStormScenario,
    category: '11 · OOBM и Глубокий Траблшутинг',
    legacyFile: 'src/cli-lab/scenarios/cisco-oobm-tshoot-curriculum.ts',
    revision: 1,
  },
  {
    scenario: {
      ...tshootMtuAsymmetricNetflowScenario,
      nextScenarioId: 'fw-asa-zones-nat-dmz',
    },
    category: '11 · OOBM и Глубокий Траблшутинг',
    legacyFile: 'src/cli-lab/scenarios/cisco-oobm-tshoot-curriculum.ts',
    revision: 1,
  },

  // ── 12 · Периметр и NGFW (ASA / FTD, Junior -> Senior, 4 сценария) ──
  {
    scenario: fwAsaZonesNatDmzScenario,
    category: '12 · Периметр и NGFW (ASA / FTD)',
    legacyFile: 'src/cli-lab/scenarios/cisco-firewall-ngfw-curriculum.ts',
    revision: 1,
  },
  {
    scenario: fwAsaFailoverAnyconnect2faScenario,
    category: '12 · Периметр и NGFW (ASA / FTD)',
    legacyFile: 'src/cli-lab/scenarios/cisco-firewall-ngfw-curriculum.ts',
    revision: 1,
  },
  {
    scenario: fwFtdNgfwIpsAvcTlsScenario,
    category: '12 · Периметр и NGFW (ASA / FTD)',
    legacyFile: 'src/cli-lab/scenarios/cisco-firewall-ngfw-curriculum.ts',
    revision: 1,
  },
  {
    scenario: {
      ...fwPerimeterIncidentTriageScenario,
      nextScenarioId: 'wifi-ap-poe-wlc-local-mode',
    },
    category: '12 · Периметр и NGFW (ASA / FTD)',
    legacyFile: 'src/cli-lab/scenarios/cisco-firewall-ngfw-curriculum.ts',
    revision: 1,
  },

  // ── 13 · Корпоративный Wi-Fi (WLC 9800, Junior -> Senior, 4 сценария) ──
  {
    scenario: wifiApPoeWlcLocalModeScenario,
    category: '13 · Корпоративный Wi-Fi (WLC 9800)',
    legacyFile: 'src/cli-lab/scenarios/cisco-wireless-wlc-curriculum.ts',
    revision: 1,
  },
  {
    scenario: wifiFlexconnectRoamingRrmScenario,
    category: '13 · Корпоративный Wi-Fi (WLC 9800)',
    legacyFile: 'src/cli-lab/scenarios/cisco-wireless-wlc-curriculum.ts',
    revision: 1,
  },
  {
    scenario: wifiIseDot1xSgtFabricScenario,
    category: '13 · Корпоративный Wi-Fi (WLC 9800)',
    legacyFile: 'src/cli-lab/scenarios/cisco-wireless-wlc-curriculum.ts',
    revision: 1,
  },
  {
    scenario: {
      ...wifiIncidentLiveTriageScenario,
      nextScenarioId: 'capstone-campus-wifi-ngfw-outage',
    },
    category: '13 · Корпоративный Wi-Fi (WLC 9800)',
    legacyFile: 'src/cli-lab/scenarios/cisco-wireless-wlc-curriculum.ts',
    revision: 1,
  },

  // ── 14 · Финальный экзамен Capstone (2 сквозных CCIE Boss-Fight сценария на 4 устройства) ──
  {
    scenario: capstoneCampusWifiNgfwOutageScenario,
    category: '14 · Финальный экзамен (Capstone)',
    legacyFile: 'src/cli-lab/scenarios/cisco-capstone-curriculum.ts',
    revision: 1,
  },
  {
    scenario: capstoneDcWanSreBlackoutScenario,
    category: '14 · Финальный экзамен (Capstone)',
    legacyFile: 'src/cli-lab/scenarios/cisco-capstone-curriculum.ts',
    revision: 1,
  },
  {
    scenario: buildFreeSandboxScenario(),
    category: 'Свободная практика',
    legacyFile: 'sandbox (derived from cisco-four-switch-host-ring)',
    revision: 1,
    isSandbox: true,
  },
];

/** Returns context-relevant Cisco IOS template commands for the active scenario (used in Learn & Drill rescue L2). */
export function getScenarioQuickCommands(scenario: Scenario): readonly string[] {
  const c = new Set(scenario.concepts);
  if (c.has('Capstone Exam')) {
    return [
      'terminal monitor',
      'show logging',
      'show interfaces counters errors',
      'show power inline',
      'show wireless client summary',
      'show flow monitor SOC_MON cache',
      'show firepower policy',
      'wr',
    ];
  }
  if (c.has('Wireless Incident Triage')) {
    return ['terminal monitor', 'show logging', 'show power inline', 'show lldp neighbors', 'show wlan summary', 'show wireless client summary', 'wr'];
  }
  if (c.has('Fabric-Enabled Wireless') || c.has('Cisco ISE 802.1X')) {
    return ['show wireless fabric summary', 'show wireless client summary', 'show wlan summary', 'show wireless profile policy summary', 'conf t', 'wr'];
  }
  if (c.has('FlexConnect Local Switching') || c.has('802.11r Fast Transition')) {
    return ['show wlan summary', 'show wireless profile policy summary', 'show ap dot11 5ghz rrm summary', 'show ap summary', 'conf t', 'wr'];
  }
  if (c.has('PoE+ 802.3at') || c.has('Cisco WLC 9800')) {
    return ['show power inline', 'show lldp neighbors', 'show wlan summary', 'show wireless tag policy summary', 'conf t', 'wr'];
  }
  if (c.has('Perimeter Incident Triage')) {
    return ['terminal monitor', 'show logging', 'show nat', 'show failover', 'show firepower policy', 'packet-tracer input outside tcp 198.51.100.77 51234 203.0.113.50 443', 'wr'];
  }
  if (c.has('Cisco Firepower FTD') || c.has('Snort IPS Prevention')) {
    return ['show firepower policy', 'show ips statistics', 'show ssl-decryption', 'conf t', 'ngfw policy CORP-NGFW-ACP', 'wr'];
  }
  if (c.has('Active/Standby Failover') || c.has('AnyConnect SSL VPN')) {
    return ['show failover', 'show vpn-sessiondb anyconnect', 'show running-config', 'conf t', 'webvpn', 'wr'];
  }
  if (c.has('ASA Security Zones') || c.has('Static NAT / Port Forwarding')) {
    return ['show nameif', 'show nat', 'show xlate', 'show access-lists', 'packet-tracer input outside tcp 198.51.100.77 51234 203.0.113.50 443', 'wr'];
  }
  if (c.has('pmtud') || c.has('netflow-cache')) {
    return ['show flow monitor SOC_MON cache', 'show ip ospf interface brief', 'ping 10.200.0.2 size 1400 df-bit', 'conf t', 'int tu0', 'wr'];
  }
  if (c.has('duplex-mismatch') || c.has('storm-control')) {
    return ['show interfaces counters errors', 'show storm-control', 'terminal monitor', 'show logging', 'conf t', 'wr'];
  }
  if (c.has('terminal-server') || c.has('smart-pdu')) {
    return ['show line', 'show pdu status', 'clear line 1', 'pdu power-cycle 1', 'conf t', 'wr'];
  }
  if (c.has('oobm') || c.has('mgmt-vrf')) {
    return ['show vrf', 'show ip route vrf Mgmt-vrf', 'show ip interface brief', 'conf t', 'int mgmt0/0', 'wr'];
  }
  if (c.has('Live Syslog') || c.has('Log Triage') || c.has('NOC Triage')) {
    return ['terminal monitor', 'show logging', 'show logging last 10', 'show debugging', 'undebug all', 'conf t', 'wr'];
  }
  if (c.has('Flexible NetFlow') || c.has('SNMPv3 AuthPriv')) {
    return ['show ntp status', 'show logging', 'show snmp user', 'show flow exporter', 'show flow monitor', 'conf t', 'wr'];
  }
  if (c.has('Zone-Based Firewall (ZBFW)') || c.has('Strict uRPF')) {
    return ['show zone security', 'show zone-pair security', 'show policy-map type inspect zone-pair', 'conf t', 'wr'];
  }
  if (c.has('DHCP Snooping') || c.has('Dynamic ARP Inspection (DAI)')) {
    return ['show ip dhcp snooping', 'show ip arp inspection', 'show ip verify source', 'show policy-map control-plane', 'conf t', 'wr'];
  }
  if (c.has('NAT/PAT Overload') || c.has('IPsec IKEv2')) {
    return ['show ip nat translations', 'show ip nat statistics', 'show crypto ikev2 sa', 'show crypto ipsec sa', 'conf t', 'wr'];
  }
  if (c.has('CCIE War-Room') || c.has('Incident Troubleshooting')) {
    return ['show vrrp brief', 'show bfd neighbors', 'show route-map', 'show ipv6 interface brief', 'conf t', 'wr'];
  }
  if (c.has('MPLS LDP') || c.has('Segment Routing (SR-MPLS)')) {
    return ['show mpls ldp neighbor', 'show segment-routing mpls lb', 'show bgp vpnv4 unicast all summary', 'show vrf', 'conf t', 'wr'];
  }
  if (c.has('IPv6 Dual-Stack') || c.has('OSPFv3')) {
    return ['show ipv6 interface brief', 'show ipv6 ospf neighbor', 'show ip prefix-list', 'show route-map', 'conf t', 'wr'];
  }
  if (c.has('VRRP Preempt') || c.has('BFD Sub-Second')) {
    return ['show vrrp brief', 'show track', 'show bfd neighbors', 'show redundancy', 'conf t', 'wr'];
  }
  if (c.has('VXLAN') || c.has('Nexus vPC')) {
    return ['show vpc', 'show nve vni', 'show bgp l2vpn evpn summary', 'conf t', 'feature vpc', 'int nve1', 'wr'];
  }
  if (c.has('Cisco SD-Access') || c.has('TrustSec')) {
    return ['show lisp site', 'show cts role-based sgt-map all', 'show cts role-based permissions', 'conf t', 'router lisp', 'wr'];
  }
  if (c.has('Cisco SD-WAN') || c.has('GETVPN (GDOI)')) {
    return ['show sdwan control connections', 'show sdwan policy app-route', 'show crypto gdoi', 'show macsec interface', 'conf t', 'wr'];
  }
  if (c.has('NETCONF') || c.has('Streaming Telemetry (gRPC)')) {
    return ['show netconf-yang datastores', 'show telemetry ietf subscription all', 'show archive', 'conf t', 'netconf-yang', 'wr'];
  }
  if (c.has('industrial-ot')) {
    return ['show ptp clock', 'show prp channel-group', 'show running-config', 'conf t', 'ptp mode boundary', 'wr'];
  }
  if (c.has('qos')) {
    return ['show policy-map', 'show running-config', 'conf t', 'class-map match-any VOICE', 'policy-map EDGE-QOS', 'wr'];
  }
  if (c.has('vrf-lite')) {
    return ['show vrf', 'show ip bgp summary', 'show ip pim rp mapping', 'conf t', 'show running-config', 'wr'];
  }
  if (c.has('802.1x') || c.has('aaa')) {
    return ['show authentication sessions', 'show running-config', 'enable', 'conf t', 'aaa new-model', 'wr'];
  }
  if (c.has('capstone')) {
    return ['show running-config', 'show ip ospf neighbor', 'show standby brief', 'show access-lists', 'show port-security', 'conf t', 'wr'];
  }
  if (c.has('ospf')) {
    return ['show ip ospf neighbor', 'show ip protocols', 'show ip interface brief', 'conf t', 'router ospf 1', 'show running-config'];
  }
  if (c.has('hsrp')) {
    return ['show standby brief', 'show ip interface brief', 'conf t', 'int vlan 50', 'show running-config'];
  }
  if (c.has('dhcp') || c.has('acl')) {
    return ['show ip dhcp pool', 'show access-lists', 'show ip interface brief', 'conf t', 'show running-config'];
  }
  if (c.has('ssh')) {
    return ['enable', 'conf t', 'show running-config', 'show version', 'line vty 0 4', 'wr'];
  }
  if (c.has('port-security')) {
    return ['show port-security', 'show interfaces trunk', 'show mac address-table', 'enable', 'conf t', 'show running-config'];
  }
  if (c.has('etherchannel')) {
    return ['show etherchannel summary', 'show interfaces trunk', 'conf t', 'int fa0/23', 'int po1'];
  }
  if (c.has('router-on-a-stick')) {
    return ['show ip interface brief', 'show interfaces trunk', 'conf t', 'int gi0/0', 'int gi0/0.10', 'show running-config'];
  }
  if (c.has('static-route')) {
    return ['show ip route', 'show ip interface brief', 'conf t', 'int lo0', 'wr'];
  }
  if (c.has('cdp')) {
    return ['show ip interface brief', 'show cdp neighbors', 'enable', 'conf t', 'int gi0/1', 'wr'];
  }
  if (c.has('ios-basics')) {
    return ['enable', 'conf t', 'show ip interface brief', 'show version', 'show running-config', 'wr'];
  }
  return ['show vlan brief', 'show interfaces trunk', 'show ip interface brief', 'show spanning-tree', 'enable', 'conf t'];
}

export const CISCO_LAB_ADAPTER_REF: ContractRef = {
  id: 'legacy-cisco-ios-engine-adapter',
  revision: 2,
};

const ELTEX_LAB_ADAPTER_REF: ContractRef = { id: 'eltex-mes-engine-adapter', revision: 1 };

const cliAdapterRef = (scenario: Scenario) =>
  scenario.mixedConsole ? { id: 'mixed-cisco-eltex-engine-adapter', revision: 1 }
    : scenario.vendor === 'eltex-mes' ? ELTEX_LAB_ADAPTER_REF : CISCO_LAB_ADAPTER_REF;

function inferScenarioSubnets(scenario: Scenario, state: NetworkState): string[] {
  const usedIps = new Set<string>();
  const prefixes: string[] = [];
  const pushPrefix = (ip: string) => {
    const parts = ip.split('.');
    if (parts.length !== 4) return;
    const prefix = parts.slice(0, 3).join('.');
    if (!prefixes.includes(prefix)) prefixes.push(prefix);
  };

  for (const dev of Object.values(state.devices)) {
    for (const iface of Object.values(dev.interfaces)) {
      if (iface.ipv4?.address) {
        usedIps.add(iface.ipv4.address);
        if (!iface.name.startsWith('Loopback') && !iface.name.startsWith('Management')) {
          pushPrefix(iface.ipv4.address);
        }
      }
    }
    for (const pool of Object.values(dev.dhcpPools ?? {})) {
      if (pool.network) pushPrefix(pool.network);
    }
  }

  const descIps = `${scenario.title} ${scenario.description}`.match(/\b(?:10|172|192)\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g) ?? [];
  for (const ip of descIps) {
    if (!ip.startsWith('127.')) pushPrefix(ip);
  }
  if (prefixes.length === 0) prefixes.push('192.168.10');
  return prefixes;
}

function pickFreeHostIp(subnetPrefix: string, preferredLastOctet: number, usedIps: Set<string>): string {
  for (let oct = preferredLastOctet; oct <= 240; oct += 1) {
    const candidate = `${subnetPrefix}.${oct}`;
    if (!usedIps.has(candidate)) {
      usedIps.add(candidate);
      return candidate;
    }
  }
  return `${subnetPrefix}.${preferredLastOctet}`;
}

/**
 * Attaches simulated PC / Linux end-hosts to scenarios testing VLAN, ARP, DHCP, L3, or ping
 * when the baseline scenario defines only switches/routers.
 * Never mutates switch configuration or existing links so GoalEvaluator contracts remain 100% intact.
 */
export function augmentTopologyWithEndHosts(scenario: Scenario, state: NetworkState): NetworkState {
  if (scenario.id.startsWith('builder-custom-')) return state;
  const existingHosts = Object.values(state.devices).filter((d) => d.vendor === 'linux-host');
  if (existingHosts.length > 0) return state;

  const text = `${scenario.id} ${scenario.title} ${scenario.description}`.toLowerCase();
  const hasNetworkGoal = scenario.goals.some((g) =>
    /^(vlan\.|interface\.(access|ip|trunk)|svi\.|dhcp\.|hsrp\.|ospf\.|host\.|route\.|nat\.|acl\.)/i.test(
      g.type
    )
  );
  const shouldAttachHosts =
    /vlan|arp|dhcp|l3|ping|svi|roas|inter-vlan|hsrp|ospf|access|trunk|gw|gateway/.test(text) ||
    hasNetworkGoal;

  if (!shouldAttachHosts) return state;

  const linkedPorts = new Set<string>();
  for (const link of state.links) {
    linkedPorts.add(`${link.a}:${link.aIf}`);
    linkedPorts.add(`${link.b}:${link.bIf}`);
  }

  const isEdgeCandidatePort = (deviceId: string, ifName: string, iface: DeviceState['interfaces'][string]): boolean => {
    if (scenario.id === 'cisco-trunk-basic' && deviceId === 'sw1' && ifName === 'FastEthernet0/1') return false;
    if (/^(Vlan|Loopback|Port-channel|Tunnel|Management|nve)/i.test(ifName)) return false;
    if (ifName.includes('.')) return false;
    // Prefer access switchports or unlinked LAN interfaces; never hijack trunk or routed WAN/P2P ports
    if (iface.switchport?.mode === 'trunk') return false;
    if (!/^(FastEthernet|GigabitEthernet|Ethernet)/i.test(ifName)) return false;
    if (iface.ipv4 && !iface.switchport) {
      if (iface.ipv4.prefix >= 30) return false;
      if (/^(198\.51\.100\.|203\.0\.113\.|192\.0\.2\.)/.test(iface.ipv4.address)) return false;
    }
    return true;
  };

  const ciscoDevices = Object.values(state.devices).filter((d) => d.vendor === 'cisco-ios');
  const candidates: Array<{ deviceId: string; ifName: string; accessVlan?: number }> = [];

  // First pass: one unused edge port per switch/router (preferring switches with access ports)
  const orderedDevices = [...ciscoDevices].sort((a, b) => {
    const aSw = Object.values(a.interfaces).some((i) => i.switchport) ? 0 : 1;
    const bSw = Object.values(b.interfaces).some((i) => i.switchport) ? 0 : 1;
    return aSw - bSw;
  });

  for (const dev of orderedDevices) {
    const freePorts = Object.entries(dev.interfaces)
      .filter(([name, iface]) => !linkedPorts.has(`${dev.id}:${name}`) && isEdgeCandidatePort(dev.id, name, iface))
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
    if (freePorts.length > 0) {
      candidates.push({
        deviceId: dev.id,
        ifName: freePorts[0][0],
        accessVlan: freePorts[0][1].switchport?.accessVlan,
      });
    }
  }

  // Second pass: if only 1 candidate found (single-switch lab), grab a second free port on that switch
  if (candidates.length === 1) {
    const first = candidates[0];
    const dev = state.devices[first.deviceId];
    const secondPort = Object.entries(dev.interfaces)
      .filter(
        ([name, iface]) =>
          name !== first.ifName &&
          !linkedPorts.has(`${dev.id}:${name}`) &&
          isEdgeCandidatePort(dev.id, name, iface)
      )
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))[0];
    if (secondPort) {
      candidates.push({
        deviceId: dev.id,
        ifName: secondPort[0],
        accessVlan: secondPort[1].switchport?.accessVlan,
      });
    }
  }

  const chosen = candidates.slice(0, 2);
  if (chosen.length === 0) return state;

  const usedIps = new Set<string>();
  for (const dev of Object.values(state.devices)) {
    for (const iface of Object.values(dev.interfaces)) {
      if (iface.ipv4?.address) usedIps.add(iface.ipv4.address);
    }
  }

  const subnets = inferScenarioSubnets(scenario, state);
  const next: NetworkState = {
    ...state,
    devices: { ...state.devices },
    links: [...state.links],
  };

  chosen.forEach((slot, idx) => {
    const hostId = `pc${idx + 1}`;
    if (next.devices[hostId]) return;
    const hostname = `PC${idx + 1}`;
    const subnetPrefix =
      chosen.length >= 2 && subnets.length >= 2 && slot.accessVlan && chosen[0].accessVlan !== chosen[1].accessVlan
        ? subnets[idx % subnets.length]
        : subnets[0];
    const ipAddress = pickFreeHostIp(subnetPrefix, 11 + idx, usedIps);
    next.devices[hostId] = {
      id: hostId,
      hostname,
      vendor: 'linux-host',
      privilege: 15,
      modeCtx: { mode: 'exec' },
      interfaces: {
        eth0: {
          name: 'eth0',
          adminUp: true,
          ipv4: { address: ipAddress, mask: '255.255.255.0', prefix: 24 },
        },
      },
      vlans: {},
      routes: [],
    };
    next.links.push({
      a: hostId,
      aIf: 'eth0',
      b: slot.deviceId,
      bIf: slot.ifName,
      up: true,
    });
  });

  return next;
}

/**
 * Computes physical L1 carrier status for a Linux host interface connected to a switch/router.
 * Returns false (NO-CARRIER / loss of LOWER_UP) if the cable is cut OR the peer switch port is shutdown.
 */
export function computeHostInterfaceCarrier(
  state: NetworkState,
  hostId: string,
  ifName = 'eth0'
): boolean {
  const link =
    state.links.find(
      (l) => (l.a === hostId && l.aIf === ifName) || (l.b === hostId && l.bIf === ifName)
    ) ?? state.links.find((l) => l.a === hostId || l.b === hostId);
  if (!link) return true;
  if (!link.up) return false;
  const peerId = link.a === hostId ? link.b : link.a;
  const peerIfName = link.a === hostId ? link.bIf : link.aIf;
  const peerDev = state.devices[peerId];
  const peerIf = peerDev?.interfaces[peerIfName];
  if (!peerIf) return true;
  return Boolean(peerIf.adminUp);
}

/**
 * Synthesizes a live NetworkState for Linux Lab scenarios so Linux Lab renders
 * the exact same interactive visual topology (UnifiedTopologyGraph) as Network CLI.
 */
export function buildLinuxScenarioTopology(
  scenario: LinuxScenarioSpec,
  hostState: LinuxHostState,
  switchState: NetworkState,
  cableUp = true
): NetworkState {
  const primaryNic = hostState.interfaces.find((i) => i.name !== 'lo') ?? hostState.interfaces[0];
  const hostIp = primaryNic?.ipv4
    ? {
        address: primaryNic.ipv4.address,
        mask: primaryNic.ipv4.prefix === 16 ? '255.255.0.0' : primaryNic.ipv4.prefix === 8 ? '255.0.0.0' : '255.255.255.0',
        prefix: primaryNic.ipv4.prefix,
      }
    : undefined;
  const nicName = primaryNic?.name ?? 'eth0';
  const hostAdminUp = Boolean(primaryNic?.adminUp);

  const hostInterfaces: DeviceState['interfaces'] = {};
  for (const iface of hostState.interfaces) {
    if (iface.name === 'lo') continue;
    const prefix = iface.ipv4?.prefix;
    const maskInt = prefix !== undefined ? (prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0) : 0;
    const maskStr =
      prefix !== undefined
        ? [(maskInt >>> 24) & 255, (maskInt >>> 16) & 255, (maskInt >>> 8) & 255, maskInt & 255].join('.')
        : '255.255.255.0';
    hostInterfaces[iface.name] = {
      name: iface.name,
      adminUp: Boolean(iface.adminUp),
      ipv4: iface.ipv4 ? { address: iface.ipv4.address, mask: maskStr, prefix: iface.ipv4.prefix } : undefined,
    };
  }
  if (!hostInterfaces[nicName]) {
    hostInterfaces[nicName] = { name: nicName, adminUp: hostAdminUp, ipv4: hostIp };
  }
  const hostDevice: DeviceState = {
    id: 'linux-host',
    hostname: hostState.hostname,
    vendor: 'linux-host',
    privilege: 15,
    modeCtx: { mode: 'exec' },
    interfaces: hostInterfaces,
    vlans: {},
    routes: hostState.routes
      .filter((r) => r.destination === 'default' && r.gateway)
      .map((r) => ({ prefix: '0.0.0.0', mask: '0.0.0.0', prefixLen: 0, nextHop: r.gateway! })),
  };

  if (scenario.id === 'linux-capstone-web-blackout') {
    const peer = (name: string, address: string): DeviceState => ({
      id: name, hostname: name, vendor: 'linux-host', privilege: 15, modeCtx: { mode: 'exec' },
      interfaces: { eth0: { name: 'eth0', adminUp: true, ipv4: { address, mask: '255.255.255.0', prefix: 24 } } },
      vlans: {}, routes: [],
    });
    const client = peer('client-01', WEB101_CLIENT_IP);
    const app = peer('app-01', WEB101_APP_IP);
    for (const name of ['eth0', 'eth1']) {
      if (!hostDevice.interfaces[name]) hostDevice.interfaces[name] = { name, adminUp: false };
    }
    return {
      activeDeviceId: 'linux-host',
      devices: { 'linux-host': hostDevice, [client.id]: client, [app.id]: app },
      links: [
        { a: client.id, aIf: 'eth0', b: 'linux-host', bIf: 'eth0', up: cableUp && hostDevice.interfaces.eth0.adminUp },
        { a: 'linux-host', aIf: 'eth1', b: app.id, bIf: 'eth0', up: cableUp && hostDevice.interfaces.eth1.adminUp },
      ],
    };
  }

  if (scenario.id === 'linux-cisco-ipsec-s2s') {
    if (!hostDevice.interfaces.eth0) {
      hostDevice.interfaces.eth0 = { name: 'eth0', adminUp: true };
    }
    const isr = switchState.devices.sw1;
    const isrClone: DeviceState = isr
      ? structuredClone(isr)
      : {
          id: 'sw1',
          hostname: 'ISR-BRANCH',
          vendor: 'cisco-ios',
          privilege: 0,
          modeCtx: { mode: 'exec' },
          interfaces: {
            'GigabitEthernet0/0': {
              name: 'GigabitEthernet0/0',
              adminUp: true,
              ipv4: { address: '203.0.113.2', mask: '255.255.255.252', prefix: 30 },
            },
            'GigabitEthernet0/1': {
              name: 'GigabitEthernet0/1',
              adminUp: true,
              ipv4: { address: '10.60.2.1', mask: '255.255.255.0', prefix: 24 },
            },
          },
          vlans: {},
          routes: [{ prefix: '0.0.0.0', prefixLen: 0, nextHop: '203.0.113.1' }],
        };
    if (!isrClone.interfaces['GigabitEthernet0/0']) {
      isrClone.interfaces['GigabitEthernet0/0'] = {
        name: 'GigabitEthernet0/0',
        adminUp: true,
        ipv4: { address: '203.0.113.2', mask: '255.255.255.252', prefix: 30 },
      };
    }
    if (!isrClone.interfaces['GigabitEthernet0/1']) {
      isrClone.interfaces['GigabitEthernet0/1'] = {
        name: 'GigabitEthernet0/1',
        adminUp: true,
        ipv4: { address: '10.60.2.1', mask: '255.255.255.0', prefix: 24 },
      };
    }
    const branchApp: DeviceState = {
      id: 'branch-app01',
      hostname: 'branch-app01',
      vendor: 'linux-host',
      privilege: 15,
      modeCtx: { mode: 'exec' },
      interfaces: {
        eth0: {
          name: 'eth0',
          adminUp: true,
          ipv4: { address: '10.60.2.10', mask: '255.255.255.0', prefix: 24 },
        },
      },
      vlans: {},
      routes: [],
    };
    return {
      activeDeviceId: 'linux-host',
      devices: {
        'linux-host': hostDevice,
        sw1: isrClone,
        'branch-app01': branchApp,
      },
      links: [
        {
          a: 'linux-host',
          aIf: 'eth0',
          b: 'sw1',
          bIf: 'GigabitEthernet0/0',
          up: cableUp && Boolean(isrClone.interfaces['GigabitEthernet0/0']?.adminUp),
        },
        { a: 'sw1', aIf: 'GigabitEthernet0/1', b: 'branch-app01', bIf: 'eth0', up: true },
      ],
    };
  }

  if (scenario.id === 'linux-vpn-wireguard-s2s') {
    if (!hostDevice.interfaces.eth0) {
      hostDevice.interfaces.eth0 = { name: 'eth0', adminUp: true };
    }
    const wgBranch: DeviceState = {
      id: 'wg-branch01',
      hostname: 'wg-branch01',
      vendor: 'linux-host',
      privilege: 15,
      modeCtx: { mode: 'exec' },
      interfaces: {
        eth0: {
          name: 'eth0',
          adminUp: true,
          ipv4: { address: '198.51.100.10', mask: '255.255.255.252', prefix: 30 },
        },
        wg0: {
          name: 'wg0',
          adminUp: true,
          ipv4: { address: '10.255.0.2', mask: '255.255.255.252', prefix: 30 },
        },
        eth1: {
          name: 'eth1',
          adminUp: true,
          ipv4: { address: '10.10.0.129', mask: '255.255.255.192', prefix: 26 },
        },
      },
      vlans: {},
      routes: [],
    };
    const branchSrv: DeviceState = {
      id: 'branch-srv',
      hostname: 'branch-srv (10.10.0.140)',
      vendor: 'linux-host',
      privilege: 15,
      modeCtx: { mode: 'exec' },
      interfaces: {
        eth0: {
          name: 'eth0',
          adminUp: true,
          ipv4: { address: '10.10.0.140', mask: '255.255.255.192', prefix: 26 },
        },
      },
      vlans: {},
      routes: [],
    };
    return {
      activeDeviceId: 'linux-host',
      devices: {
        'linux-host': hostDevice,
        'wg-branch01': wgBranch,
        'branch-srv': branchSrv,
      },
      links: [
        { a: 'linux-host', aIf: 'eth0', b: 'wg-branch01', bIf: 'eth0', up: cableUp },
        { a: 'wg-branch01', aIf: 'eth1', b: 'branch-srv', bIf: 'eth0', up: true },
      ],
    };
  }

  if (scenario.id === 'linux-vpn-wireguard-mtu-forward') {
    if (!hostDevice.interfaces.wg0) {
      hostDevice.interfaces.wg0 = { name: 'wg0', adminUp: true };
    }
    const wgBranch: DeviceState = {
      id: 'wg-branch02',
      hostname: 'wg-branch02',
      vendor: 'linux-host',
      privilege: 15,
      modeCtx: { mode: 'exec' },
      interfaces: {
        eth0: {
          name: 'eth0',
          adminUp: true,
          ipv4: { address: '203.0.113.20', mask: '255.255.255.252', prefix: 30 },
        },
        wg0: {
          name: 'wg0',
          adminUp: true,
          ipv4: { address: '10.255.10.2', mask: '255.255.255.252', prefix: 30 },
        },
        eth1: {
          name: 'eth1',
          adminUp: true,
          ipv4: { address: '10.40.2.1', mask: '255.255.255.0', prefix: 24 },
        },
      },
      vlans: {},
      routes: [],
    };
    const branchWeb: DeviceState = {
      id: 'branch-web20',
      hostname: 'branch-web20 (:443)',
      vendor: 'linux-host',
      privilege: 15,
      modeCtx: { mode: 'exec' },
      interfaces: {
        eth0: {
          name: 'eth0',
          adminUp: true,
          ipv4: { address: '10.40.2.20', mask: '255.255.255.0', prefix: 24 },
        },
      },
      vlans: {},
      routes: [],
    };
    return {
      activeDeviceId: 'linux-host',
      devices: {
        'linux-host': hostDevice,
        'wg-branch02': wgBranch,
        'branch-web20': branchWeb,
      },
      links: [
        { a: 'linux-host', aIf: 'wg0', b: 'wg-branch02', bIf: 'wg0', up: cableUp },
        { a: 'wg-branch02', aIf: 'eth1', b: 'branch-web20', bIf: 'eth0', up: true },
      ],
    };
  }

  if (scenario.id === CAPSTONE_102_ID) return buildCapstone102Topology(hostDevice, switchState, cableUp);

  if (scenario.id === 'linux-cisco-trunk-ssh-bridge') {
    if (!hostDevice.interfaces.eth0) {
      hostDevice.interfaces.eth0 = { name: 'eth0', adminUp: true };
    }
    const sw1 = switchState.devices.sw1;
    const swClone: DeviceState = sw1
      ? structuredClone(sw1)
      : {
          id: 'sw1',
          hostname: 'SW-EDGE',
          vendor: 'cisco-ios',
          privilege: 0,
          modeCtx: { mode: 'exec' },
          interfaces: {
            'FastEthernet0/1': { name: 'FastEthernet0/1', adminUp: false, switchport: { mode: 'access', accessVlan: 1 } },
            'FastEthernet0/2': { name: 'FastEthernet0/2', adminUp: true, switchport: { mode: 'access', accessVlan: 20 } },
          },
          vlans: {
            1: { id: 1, name: 'default', active: true },
            10: { id: 10, name: 'MGMT', active: true },
            20: { id: 20, name: 'PROD_VLAN', active: true },
          },
          routes: [],
        };
    if (!swClone.interfaces['FastEthernet0/1']) {
      swClone.interfaces['FastEthernet0/1'] = { name: 'FastEthernet0/1', adminUp: false, switchport: { mode: 'access', accessVlan: 1 } };
    }
    if (!swClone.interfaces['FastEthernet0/2']) {
      swClone.interfaces['FastEthernet0/2'] = { name: 'FastEthernet0/2', adminUp: true, switchport: { mode: 'access', accessVlan: 20 } };
    }
    const coreSrv: DeviceState = {
      id: 'core-srv01',
      hostname: 'core-srv01 (VLAN 20)',
      vendor: 'linux-host',
      privilege: 15,
      modeCtx: { mode: 'exec' },
      interfaces: {
        eth0: {
          name: 'eth0',
          adminUp: true,
          ipv4: { address: '10.20.20.20', mask: '255.255.255.0', prefix: 24 },
        },
      },
      vlans: {},
      routes: [],
    };
    return {
      activeDeviceId: 'linux-host',
      devices: {
        'linux-host': hostDevice,
        sw1: swClone,
        'core-srv01': coreSrv,
      },
      links: [
        { a: 'linux-host', aIf: 'eth0', b: 'sw1', bIf: 'FastEthernet0/1', up: cableUp && Boolean(swClone.interfaces['FastEthernet0/1']?.adminUp) },
        { a: 'sw1', aIf: 'FastEthernet0/2', b: 'core-srv01', bIf: 'eth0', up: true },
      ],
    };
  }

  if (scenario.linkedSwitchScenario) {
    const sw1 = switchState.devices.sw1;
    const sw1Clone: DeviceState = sw1
      ? structuredClone(sw1)
      : {
          id: 'sw1',
          hostname: 'SW1',
          vendor: 'cisco-ios',
          privilege: 0,
          modeCtx: { mode: 'exec' },
          interfaces: {
            'FastEthernet0/1': { name: 'FastEthernet0/1', adminUp: true, switchport: { mode: 'access', accessVlan: 1 } },
            'FastEthernet0/2': { name: 'FastEthernet0/2', adminUp: true, switchport: { mode: 'access', accessVlan: 10 } },
          },
          vlans: {
            1: { id: 1, name: 'default', active: true },
            10: { id: 10, name: 'APP_VLAN', active: true },
          },
          routes: [],
        };

    const dbDevice: DeviceState = {
      id: 'db-01',
      hostname: 'db-01',
      vendor: 'linux-host',
      privilege: 15,
      modeCtx: { mode: 'exec' },
      interfaces: {
        eth0: {
          name: 'eth0',
          adminUp: true,
          ipv4: { address: '10.10.10.20', mask: '255.255.255.0', prefix: 24 },
        },
      },
      vlans: {},
      routes: [],
    };

    return {
      activeDeviceId: 'linux-host',
      devices: {
        'linux-host': hostDevice,
        sw1: sw1Clone,
        'db-01': dbDevice,
      },
      links: [
        { a: 'linux-host', aIf: nicName, b: 'sw1', bIf: 'FastEthernet0/1', up: cableUp },
        { a: 'sw1', aIf: 'FastEthernet0/2', b: 'db-01', bIf: 'eth0', up: true },
      ],
    };
  }

  if (scenario.id === 'linux-net-interface-routing') {
    const gwDevice: DeviceState = {
      id: 'gw-20',
      hostname: 'GW-20',
      vendor: 'cisco-ios',
      privilege: 15,
      modeCtx: { mode: 'privileged' },
      interfaces: {
        'GigabitEthernet0/0': {
          name: 'GigabitEthernet0/0',
          adminUp: true,
          ipv4: { address: '10.10.20.1', mask: '255.255.255.0', prefix: 24 },
        },
        'GigabitEthernet0/1': {
          name: 'GigabitEthernet0/1',
          adminUp: true,
          ipv4: { address: '10.99.0.1', mask: '255.255.255.0', prefix: 24 },
        },
      },
      vlans: {},
      routes: [],
    };
    const zabbixDevice: DeviceState = {
      id: 'zabbix',
      hostname: 'zabbix-srv',
      vendor: 'linux-host',
      privilege: 15,
      modeCtx: { mode: 'exec' },
      interfaces: {
        eth0: {
          name: 'eth0',
          adminUp: true,
          ipv4: { address: '10.99.0.5', mask: '255.255.255.0', prefix: 24 },
        },
      },
      vlans: {},
      routes: [],
    };
    return {
      activeDeviceId: 'linux-host',
      devices: {
        'linux-host': hostDevice,
        'gw-20': gwDevice,
        zabbix: zabbixDevice,
      },
      links: [
        { a: 'linux-host', aIf: nicName, b: 'gw-20', bIf: 'GigabitEthernet0/0', up: cableUp },
        { a: 'gw-20', aIf: 'GigabitEthernet0/1', b: 'zabbix', bIf: 'eth0', up: true },
      ],
    };
  }

  if (scenario.id === 'linux-net-vlsm-mask-expand') {
    const gw4: DeviceState = {
      id: 'gw-4',
      hostname: 'GW-4',
      vendor: 'cisco-ios',
      privilege: 15,
      modeCtx: { mode: 'privileged' },
      interfaces: {
        'GigabitEthernet0/0': {
          name: 'GigabitEthernet0/0',
          adminUp: true,
          ipv4: { address: '10.20.4.1', mask: '255.255.255.128', prefix: 25 },
        },
        'GigabitEthernet0/1': {
          name: 'GigabitEthernet0/1',
          adminUp: true,
          switchport: { mode: 'access', accessVlan: 40 },
        },
      },
      vlans: { 40: { id: 40, name: 'DEPT_NET', active: true } },
      routes: [],
    };
    const dept70: DeviceState = {
      id: 'dept-70',
      hostname: 'dept-70',
      vendor: 'linux-host',
      privilege: 15,
      modeCtx: { mode: 'exec' },
      interfaces: {
        eth0: {
          name: 'eth0',
          adminUp: true,
          ipv4: { address: '10.20.4.70', mask: '255.255.255.128', prefix: 25 },
        },
      },
      vlans: {},
      routes: [],
    };
    return {
      activeDeviceId: 'linux-host',
      devices: {
        'linux-host': hostDevice,
        'gw-4': gw4,
        'dept-70': dept70,
      },
      links: [
        { a: 'linux-host', aIf: nicName, b: 'gw-4', bIf: 'GigabitEthernet0/0', up: cableUp },
        { a: 'gw-4', aIf: 'GigabitEthernet0/1', b: 'dept-70', bIf: 'eth0', up: true },
      ],
    };
  }

  if (scenario.id === 'linux-net-vlan-8021q') {
    const v10 = hostState.interfaces.find((i) => i.name === 'eth0.10');
    const v20 = hostState.interfaces.find((i) => i.name === 'eth0.20');
    const hostWithVlans: DeviceState = {
      ...hostDevice,
      interfaces: {
        ...hostDevice.interfaces,
        ...(v10
          ? {
              'eth0.10': {
                name: 'eth0.10',
                adminUp: v10.adminUp,
                ipv4: v10.ipv4 ? { address: v10.ipv4.address, mask: '255.255.255.0', prefix: v10.ipv4.prefix } : undefined,
              },
            }
          : {}),
        ...(v20
          ? {
              'eth0.20': {
                name: 'eth0.20',
                adminUp: v20.adminUp,
                ipv4: v20.ipv4 ? { address: v20.ipv4.address, mask: '255.255.255.0', prefix: v20.ipv4.prefix } : undefined,
              },
            }
          : {}),
      },
    };
    const trunkSw: DeviceState = {
      id: 'trunk-sw',
      hostname: 'TRUNK-SW',
      vendor: 'cisco-ios',
      privilege: 15,
      modeCtx: { mode: 'privileged' },
      interfaces: {
        'GigabitEthernet0/1': {
          name: 'GigabitEthernet0/1',
          adminUp: true,
          switchport: { mode: 'trunk', trunkAllowed: [10, 20] },
        },
        'FastEthernet0/10': {
          name: 'FastEthernet0/10',
          adminUp: true,
          switchport: { mode: 'access', accessVlan: 10 },
        },
        'FastEthernet0/20': {
          name: 'FastEthernet0/20',
          adminUp: true,
          switchport: { mode: 'access', accessVlan: 20 },
        },
      },
      vlans: {
        10: { id: 10, name: 'VLAN10', active: true },
        20: { id: 20, name: 'VLAN20', active: true },
      },
      routes: [],
    };
    const gw10: DeviceState = {
      id: 'gw-v10',
      hostname: 'GW-V10',
      vendor: 'linux-host',
      privilege: 15,
      modeCtx: { mode: 'exec' },
      interfaces: {
        eth0: {
          name: 'eth0',
          adminUp: true,
          ipv4: { address: '192.168.10.1', mask: '255.255.255.0', prefix: 24 },
        },
      },
      vlans: {},
      routes: [],
    };
    const gw20: DeviceState = {
      id: 'gw-v20',
      hostname: 'GW-V20',
      vendor: 'linux-host',
      privilege: 15,
      modeCtx: { mode: 'exec' },
      interfaces: {
        eth0: {
          name: 'eth0',
          adminUp: true,
          ipv4: { address: '192.168.20.1', mask: '255.255.255.0', prefix: 24 },
        },
      },
      vlans: {},
      routes: [],
    };
    return {
      activeDeviceId: 'linux-host',
      devices: {
        'linux-host': hostWithVlans,
        'trunk-sw': trunkSw,
        'gw-v10': gw10,
        'gw-v20': gw20,
      },
      links: [
        { a: 'linux-host', aIf: nicName, b: 'trunk-sw', bIf: 'GigabitEthernet0/1', up: cableUp },
        { a: 'trunk-sw', aIf: 'FastEthernet0/10', b: 'gw-v10', bIf: 'eth0', up: true },
        { a: 'trunk-sw', aIf: 'FastEthernet0/20', b: 'gw-v20', bIf: 'eth0', up: true },
      ],
    };
  }

  if (scenario.id === 'linux-net-dns-tcpdump') {
    const dnsGw: DeviceState = {
      id: 'corp-dns',
      hostname: 'DNS-10.20.4.2',
      vendor: 'cisco-ios',
      privilege: 15,
      modeCtx: { mode: 'privileged' },
      interfaces: {
        'GigabitEthernet0/0': {
          name: 'GigabitEthernet0/0',
          adminUp: true,
          ipv4: { address: '10.20.4.2', mask: '255.255.255.0', prefix: 24 },
        },
        'GigabitEthernet0/1': {
          name: 'GigabitEthernet0/1',
          adminUp: true,
          ipv4: { address: '10.20.4.1', mask: '255.255.255.0', prefix: 24 },
        },
      },
      vlans: {},
      routes: [],
    };
    const apiSrv: DeviceState = {
      id: 'corp-services',
      hostname: 'api/db (.50/.55)',
      vendor: 'cisco-ios',
      privilege: 15,
      modeCtx: { mode: 'privileged' },
      interfaces: {
        eth0: {
          name: 'eth0',
          adminUp: true,
          ipv4: { address: '10.20.4.50', mask: '255.255.255.0', prefix: 24 },
        },
      },
      vlans: {},
      routes: [],
    };
    return {
      activeDeviceId: 'linux-host',
      devices: {
        'linux-host': hostDevice,
        'corp-dns': dnsGw,
        'corp-services': apiSrv,
      },
      links: [
        { a: 'linux-host', aIf: nicName, b: 'corp-dns', bIf: 'GigabitEthernet0/0', up: cableUp },
        { a: 'corp-dns', aIf: 'GigabitEthernet0/1', b: 'corp-services', bIf: 'eth0', up: true },
      ],
    };
  }
  if (scenario.id === 'linux-sec-ssh-hardening') {
    const adminGw: DeviceState = {
      id: 'admin-gw',
      hostname: 'ADMIN-GW',
      vendor: 'cisco-ios',
      privilege: 15,
      modeCtx: { mode: 'privileged' },
      interfaces: {
        'GigabitEthernet0/0': {
          name: 'GigabitEthernet0/0',
          adminUp: true,
          ipv4: { address: '10.10.50.1', mask: '255.255.255.192', prefix: 26 },
        },
      },
      vlans: {},
      routes: [],
    };
    return {
      activeDeviceId: 'linux-host',
      devices: {
        'linux-host': hostDevice,
        'admin-gw': adminGw,
      },
      links: [
        { a: 'linux-host', aIf: nicName, b: 'admin-gw', bIf: 'GigabitEthernet0/0', up: cableUp },
      ],
    };
  }
  if (scenario.id === 'linux-sec-nat-gateway') {
    // Guarantee both WAN (eth0) and LAN (eth1) endpoints exist even on transitional renders
    if (!hostDevice.interfaces.eth0) {
      hostDevice.interfaces.eth0 = {
        name: 'eth0',
        adminUp: true,
        ipv4: { address: '203.0.113.2', mask: '255.255.255.252', prefix: 30 },
      };
    }
    if (!hostDevice.interfaces.eth1) {
      hostDevice.interfaces.eth1 = {
        name: 'eth1',
        adminUp: true,
        ipv4: { address: '10.30.0.1', mask: '255.255.255.0', prefix: 24 },
      };
    }
    const ispGw: DeviceState = {
      id: 'isp-gw',
      hostname: 'ISP-GW (WAN)',
      vendor: 'cisco-ios',
      privilege: 15,
      modeCtx: { mode: 'privileged' },
      interfaces: {
        'GigabitEthernet0/0': {
          name: 'GigabitEthernet0/0',
          adminUp: true,
          ipv4: { address: '203.0.113.1', mask: '255.255.255.252', prefix: 30 },
        },
      },
      vlans: {},
      routes: [],
    };
    const lanClient: DeviceState = {
      id: 'lan-client',
      hostname: 'LAN-10.30.0.10',
      vendor: 'cisco-ios',
      privilege: 15,
      modeCtx: { mode: 'privileged' },
      interfaces: {
        eth0: {
          name: 'eth0',
          adminUp: true,
          ipv4: { address: '10.30.0.10', mask: '255.255.255.0', prefix: 24 },
        },
      },
      vlans: {},
      routes: [],
    };
    return {
      activeDeviceId: 'linux-host',
      devices: {
        'lan-client': lanClient,
        'linux-host': hostDevice,
        'isp-gw': ispGw,
      },
      links: [
        { a: 'lan-client', aIf: 'eth0', b: 'linux-host', bIf: 'eth1', up: true },
        { a: 'linux-host', aIf: 'eth0', b: 'isp-gw', bIf: 'GigabitEthernet0/0', up: cableUp },
      ],
    };
  }
  if (scenario.id === 'linux-sec-ufw-perimeter') {
    const adminGw: DeviceState = {
      id: 'admin-gw',
      hostname: 'ADMIN-GW',
      vendor: 'cisco-ios',
      privilege: 15,
      modeCtx: { mode: 'privileged' },
      interfaces: {
        'GigabitEthernet0/0': {
          name: 'GigabitEthernet0/0',
          adminUp: true,
          ipv4: { address: '10.10.50.1', mask: '255.255.255.192', prefix: 26 },
        },
      },
      vlans: {},
      routes: [],
    };
    return {
      activeDeviceId: 'linux-host',
      devices: {
        'linux-host': hostDevice,
        'admin-gw': adminGw,
      },
      links: [
        { a: 'linux-host', aIf: nicName, b: 'admin-gw', bIf: 'GigabitEthernet0/0', up: cableUp },
      ],
    };
  }

  if (scenario.id === 'linux-net-readonly-inspect' || scenario.id === 'linux-net-link-ip-gw') {
    const gw20: DeviceState = {
      id: 'gw-20',
      hostname: 'GW-20',
      vendor: 'cisco-ios',
      privilege: 15,
      modeCtx: { mode: 'privileged' },
      interfaces: {
        'GigabitEthernet0/0': {
          name: 'GigabitEthernet0/0',
          adminUp: true,
          ipv4: { address: '10.20.0.1', mask: '255.255.255.0', prefix: 24 },
        },
      },
      vlans: {},
      routes: [],
    };
    return {
      activeDeviceId: 'linux-host',
      devices: {
        'linux-host': hostDevice,
        'gw-20': gw20,
      },
      links: [
        { a: 'linux-host', aIf: nicName, b: 'gw-20', bIf: 'GigabitEthernet0/0', up: cableUp },
      ],
    };
  }

  if (
    scenario.id === 'linux-systemd-service-incident' ||
    scenario.id === 'linux-svc-ps-ss-start' ||
    scenario.id === 'linux-svc-log-diagnose'
  ) {
    const lbDevice: DeviceState = {
      id: 'lb-gw',
      hostname: 'LB-GW',
      vendor: 'cisco-ios',
      privilege: 15,
      modeCtx: { mode: 'privileged' },
      interfaces: {
        'GigabitEthernet0/0': {
          name: 'GigabitEthernet0/0',
          adminUp: true,
          ipv4: { address: '172.18.0.1', mask: '255.255.255.0', prefix: 24 },
        },
      },
      vlans: {},
      routes: [],
    };
    return {
      activeDeviceId: 'linux-host',
      devices: {
        'linux-host': hostDevice,
        'lb-gw': lbDevice,
      },
      links: [
        { a: 'linux-host', aIf: nicName, b: 'lb-gw', bIf: 'GigabitEthernet0/0', up: cableUp },
      ],
    };
  }

  // Standalone local host (e.g. linux-foundations-inventory with loopback only)
  if (!hostState.interfaces.some((i) => i.name !== 'lo')) {
    return {
      activeDeviceId: 'linux-host',
      devices: {
        'linux-host': hostDevice,
      },
      links: [],
    };
  }

  // Default (e.g. VFS permissions scenario): lab-host <-> SW-LAB
  const swLab: DeviceState = {
    id: 'sw-lab',
    hostname: 'SW-LAB',
    vendor: 'cisco-ios',
    privilege: 15,
    modeCtx: { mode: 'privileged' },
    interfaces: {
      'FastEthernet0/1': {
        name: 'FastEthernet0/1',
        adminUp: true,
        switchport: { mode: 'access', accessVlan: 20 },
      },
    },
    vlans: {
      1: { id: 1, name: 'default', active: true },
      20: { id: 20, name: 'LAB_MGMT', active: true },
    },
    routes: [],
  };

  return {
    activeDeviceId: 'linux-host',
    devices: {
      'linux-host': hostDevice,
      'sw-lab': swLab,
    },
    links: [
      { a: 'linux-host', aIf: nicName, b: 'sw-lab', bIf: 'FastEthernet0/1', up: cableUp },
    ],
  };
}

export function createCiscoLabEngine(scenario: Scenario): LabEngine {
  if (scenario.mixedConsole) return createMixedCiscoEltexLabEngine(scenario);
  const base = structuredClone(scenario.initialState);
  const augmented = augmentTopologyWithEndHosts(scenario, base);
  return new LabEngine(ciscoIosProfile, ciscoIosCommands, augmented);
}

export function projectNetworkTopology(scenarioId: string, state: NetworkState): LabTopology {
  const nodes = Object.values(state.devices).map((dev) => ({
    id: dev.id,
    kind: (dev.vendor === 'linux-host' ? 'host' : 'device') as 'device' | 'host',
    label: dev.hostname,
    ports: Object.keys(dev.interfaces),
  }));
  const links = state.links.map((link, idx) => ({
    id: `link-${idx}-${link.a}-${link.b}`,
    a: { nodeId: link.a, port: link.aIf },
    b: { nodeId: link.b, port: link.bIf },
    up: link.up,
  }));
  return {
    id: `topology-${scenarioId}`,
    revision: 1,
    nodes,
    links,
  };
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function encodeUint8ToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += BASE64_ALPHABET[b0 >> 2];
    out += BASE64_ALPHABET[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? BASE64_ALPHABET[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    out += i + 2 < bytes.length ? BASE64_ALPHABET[b2 & 63] : '=';
  }
  return out;
}

function encodeVlanRanges(ids: readonly number[]): string {
  const unique = [...new Set(ids)].filter((n) => Number.isInteger(n)).sort((a, b) => a - b);
  if (unique.length === 0) return '';
  const ranges: string[] = [];
  let start = unique[0];
  let prev = unique[0];
  for (let i = 1; i < unique.length; i++) {
    const cur = unique[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = cur;
      prev = cur;
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
  return ranges.join(',');
}

/**
 * Lossless VLAN set encoding guaranteed to stay within Lab Core's 1024-char string limit.
 * Uses human-readable range strings up to 512 chars; falls back to a compact trimmed 4096-bit
 * base64 bitset (`b64:...`, max 688 chars for all 4094 VLANs) for highly fragmented sparse lists.
 */
export function encodeBoundedVlanSet(ids: readonly number[], maxRangeLen = 512): string {
  const rangeStr = encodeVlanRanges(ids);
  if (rangeStr.length <= maxRangeLen) return rangeStr;
  const valid = [...new Set(ids)].filter((n) => Number.isInteger(n) && n >= 0 && n <= 4095);
  if (valid.length === 0) return '';
  let maxId = 0;
  for (const v of valid) {
    if (v > maxId) maxId = v;
  }
  const bytes = new Uint8Array((maxId >> 3) + 1);
  for (const v of valid) {
    bytes[v >> 3] |= 1 << (v & 7);
  }
  return `b64:${encodeUint8ToBase64(bytes)}`;
}

/** Compact canonical Lab Core v1 snapshot (strict JSON, no undefined keys, bounded VLAN encoding). */
export function buildCompactCliSnapshot(
  scenario: Scenario,
  state: NetworkState,
  attemptId: string,
  resetIndex: number
): LabSnapshot {
  const compactDevices: Record<string, unknown> = {};
  for (const [id, dev] of Object.entries(state.devices)) {
    const compactInterfaces: Record<string, Record<string, unknown>> = {};
    for (const [name, iface] of Object.entries(dev.interfaces)) {
      const entry: Record<string, unknown> = { up: Boolean(iface.adminUp) };
      if (iface.switchport?.mode !== undefined) entry.mode = iface.switchport.mode;
      if (iface.switchport?.accessVlan !== undefined) entry.vlan = iface.switchport.accessVlan;
      if (iface.switchport?.nativeVlan !== undefined) entry.nativeVlan = iface.switchport.nativeVlan;
      if (iface.switchport?.mode === 'trunk' || iface.switchport?.trunkAllowed !== undefined) {
        const allowed = iface.switchport.trunkAllowed;
        if (allowed === undefined) {
          entry.trunk = 'all';
        } else if (allowed.length === 0) {
          entry.trunk = 'none';
        } else {
          entry.trunk = encodeBoundedVlanSet(allowed);
        }
      }
      if (iface.ipv4) {
        entry.ip = `${iface.ipv4.address}/${iface.ipv4.prefix}`;
      }
      compactInterfaces[name] = entry;
    }
    const vlanIds = Object.keys(dev.vlans).map(Number);
    compactDevices[id] = {
      hostname: dev.hostname,
      vendor: dev.vendor,
      mode: dev.modeCtx.mode,
      privilege: dev.privilege,
      stpPriority: dev.stp?.priority ?? 32768,
      vlans: encodeBoundedVlanSet(vlanIds),
      saved: !hasUnsavedChanges(dev),
      interfaces: compactInterfaces,
      routes: dev.routes.map((r) => `${r.prefix}/${r.prefixLen}>${r.nextHop}`),
    };
  }
  return {
    schema: 1,
    attemptId,
    resetIndex,
    scenarioRef: { id: scenario.id, revision: 1 },
    adapterRef: cliAdapterRef(scenario),
    topologyRef: { id: `topology-${scenario.id}`, revision: 1 },
    state: {
      activeDeviceId: state.activeDeviceId,
      devices: compactDevices,
      linksUp: state.links.map((l) => Boolean(l.up)),
    },
  };
}

export function buildCliObservation(
  scenario: Scenario,
  state: NetworkState,
  attemptId: string,
  resetIndex: number
): { observation: LabObservation; results: GoalCheckResult[] } {
  const { allPassed, results } = evaluateGoals(projectEltexPilotGoalState(scenario, state), scenario.goals);
  const goalIds = results
    .map((r, idx) => (r.passed ? `goal-${idx + 1}-${r.predicate.type.replace(/[^a-z0-9]/gi, '-')}` : null))
    .filter((id): id is string => id !== null);

  return {
    results,
    observation: {
      kind: 'lab-observation',
      execution: 'simulation',
      credit: 'none',
      attemptId,
      resetIndex,
      scenarioRef: { id: scenario.id, revision: 1 },
      adapterRef: cliAdapterRef(scenario),
      topologyRef: { id: `topology-${scenario.id}`, revision: 1 },
      practiceRef: { id: `practice-${scenario.id}`, revision: 1 },
      passed: scenario.goals.length > 0 && allPassed,
      goalIds,
    },
  };
}

export interface TracedHop {
  readonly fromId: string;
  readonly toId: string;
  readonly linkIndex: number;
  readonly vlanId?: number;
  readonly status: 'forwarded' | 'blocked';
  readonly note: string;
}

export interface PacketPathTrace {
  readonly fromId: string;
  readonly toId: string;
  readonly reachable: boolean;
  readonly vlanId?: number;
  readonly hops: readonly TracedHop[];
  readonly summary: string;
}

/**
 * Computes the exact L2/STP forwarding hop list between two hosts or switches
 * for live visual animation on the TopologyCanvas.
 */
export function traceNetworkPath(
  state: NetworkState,
  fromId: string,
  toId: string
): PacketPathTrace {
  const srcDev = state.devices[fromId];
  const dstDev = state.devices[toId];
  if (!srcDev || !dstDev) {
    return { fromId, toId, reachable: false, hops: [], summary: 'Узел не найден в топологии.' };
  }

  // Host-to-host reachability using real HostIpv4Reachability + BFS over forwarding links
  if (srcDev.vendor === 'linux-host' && dstDev.vendor === 'linux-host') {
    const check = checkHostIpv4Reachability(state, fromId, toId);
    const vlanId = check.vlanId;
    const tree = deriveSpanningTree(state);
    const isSwitchConsole = (id: string) => {
      const vendor = state.devices[id]?.vendor;
      return vendor === 'cisco-ios' || vendor === 'eltex-mes';
    };

    const findAttachment = (hostId: string) => {
      const idx = state.links.findIndex((l) => l.a === hostId || l.b === hostId);
      if (idx === -1) return null;
      const link = state.links[idx];
      const swId = link.a === hostId ? link.b : link.a;
      return { linkIndex: idx, swId, up: link.up };
    };

    const attA = findAttachment(fromId);
    const attB = findAttachment(toId);
    if (!attA || !attB) {
      return { fromId, toId, reachable: false, vlanId, hops: [], summary: check.detail };
    }

    if (check.routedPath) {
      const { routerId, linkIndex, sourceVlan, destinationVlan } = check.routedPath;
      return {
        fromId,
        toId,
        reachable: true,
        hops: [
          { fromId, toId: attA.swId, linkIndex: attA.linkIndex, vlanId: sourceVlan, status: 'forwarded', note: 'Access' },
          { fromId: attA.swId, toId: routerId, linkIndex, vlanId: sourceVlan, status: 'forwarded', note: '802.1Q к шлюзу' },
          { fromId: routerId, toId: attB.swId, linkIndex, vlanId: destinationVlan, status: 'forwarded', note: 'IPv4-маршрутизация и 802.1Q' },
          { fromId: attB.swId, toId, linkIndex: attB.linkIndex, vlanId: destinationVlan, status: 'forwarded', note: 'Access' },
        ],
        summary: check.detail,
      };
    }

    if (!vlanId) {
      return {
        fromId,
        toId,
        reachable: false,
        hops: [{ fromId, toId: attA.swId, linkIndex: attA.linkIndex, status: 'blocked', note: check.detail }],
        summary: check.detail,
      };
    }

    // BFS across switches on vlanId using real CST forwarding
    const parent = new Map<string, { prev: string; linkIndex: number }>();
    const visited = new Set<string>([attA.swId]);
    const queue = [attA.swId];
    let found = attA.swId === attB.swId;

    while (queue.length && !found) {
      const cur = queue.shift()!;
      for (let i = 0; i < state.links.length; i += 1) {
        const link = state.links[i];
        const peer = link.a === cur ? link.b : link.b === cur ? link.a : null;
        if (!peer || visited.has(peer)) continue;
        if (!isSwitchConsole(peer)) continue;
        if (isStpLinkForwarding(state, tree, link, vlanId)) {
          visited.add(peer);
          parent.set(peer, { prev: cur, linkIndex: i });
          if (peer === attB.swId) {
            found = true;
            break;
          }
          queue.push(peer);
        }
      }
    }

    const hops: TracedHop[] = [
      {
        fromId,
        toId: attA.swId,
        linkIndex: attA.linkIndex,
        vlanId,
        status: attA.up ? 'forwarded' : 'blocked',
        note: `Access VLAN ${vlanId} ingress`,
      },
    ];

    if (found) {
      const swPath: TracedHop[] = [];
      let curr = attB.swId;
      while (curr !== attA.swId) {
        const p = parent.get(curr)!;
        swPath.unshift({
          fromId: p.prev,
          toId: curr,
          linkIndex: p.linkIndex,
          vlanId,
          status: 'forwarded',
          note: `802.1Q Trunk · VLAN ${vlanId} · STP FWD`,
        });
        curr = p.prev;
      }
      hops.push(...swPath);
      hops.push({
        fromId: attB.swId,
        toId,
        linkIndex: attB.linkIndex,
        vlanId,
        status: check.reachable ? 'forwarded' : 'blocked',
        note: check.reachable ? `Access VLAN ${vlanId} egress` : check.detail,
      });
    } else {
      // Find a candidate blocked/mismatched link leaving the visited component to explain WHY
      const blockingIdx = state.links.findIndex(
        (l) =>
          (visited.has(l.a) && !visited.has(l.b) && isSwitchConsole(l.b)) ||
          (visited.has(l.b) && !visited.has(l.a) && isSwitchConsole(l.a))
      );
      if (blockingIdx >= 0) {
        const l = state.links[blockingIdx];
        const fromSw = visited.has(l.a) ? l.a : l.b;
        const toSw = visited.has(l.a) ? l.b : l.a;
        hops.push({
          fromId: fromSw,
          toId: toSw,
          linkIndex: blockingIdx,
          vlanId,
          status: 'blocked',
          note: !l.up
            ? 'Линк физически down (L1)'
            : `Сброс на trunk/STP для VLAN ${vlanId}`,
        });
      }
    }

    return {
      fromId,
      toId,
      reachable: check.reachable,
      vlanId,
      hops,
      summary: check.detail,
    };
  }

  // Switch-to-switch SVI ping trace
  const dstSvi = Object.values(dstDev.interfaces).find((i) => /^Vlan\d+$/i.test(i.name) && i.ipv4);
  if (dstSvi?.ipv4) {
    const vlanId = Number(dstSvi.name.slice(4));
    const sviCheck = checkSviIpv4Reachability(state, fromId, dstSvi.ipv4.address);
    const tree = deriveSpanningTree(state);
    const hops: TracedHop[] = [];
    const visited = new Set<string>([fromId]);
    const parent = new Map<string, { prev: string; linkIndex: number }>();
    const queue = [fromId];
    let found = false;
    while (queue.length && !found) {
      const cur = queue.shift()!;
      for (let i = 0; i < state.links.length; i += 1) {
        const link = state.links[i];
        const peer = link.a === cur ? link.b : link.b === cur ? link.a : null;
        if (!peer || visited.has(peer)) continue;
        if (isStpLinkForwarding(state, tree, link, vlanId)) {
          visited.add(peer);
          parent.set(peer, { prev: cur, linkIndex: i });
          if (peer === toId) {
            found = true;
            break;
          }
          queue.push(peer);
        }
      }
    }
    if (found) {
      let curr = toId;
      while (curr !== fromId) {
        const p = parent.get(curr)!;
        hops.unshift({
          fromId: p.prev,
          toId: curr,
          linkIndex: p.linkIndex,
          vlanId,
          status: 'forwarded',
          note: `SVI Vlan${vlanId} L2/STP forwarding`,
        });
        curr = p.prev;
      }
    }
    return {
      fromId,
      toId,
      reachable: sviCheck.reachable,
      vlanId,
      hops,
      summary: sviCheck.detail,
    };
  }

  return {
    fromId,
    toId,
    reachable: false,
    hops: [],
    summary: 'Выберите два хоста или коммутатора с настроенными SVI IP.',
  };
}

export function getDeviceRunningConfig(device: DeviceState): string {
  return formatRunningConfig(device);
}

export function getSpanningTreeSnapshot(state: NetworkState): SpanningTreeResult {
  return deriveSpanningTree(state);
}

export { deriveVlanForwarding, hasUnsavedChanges };
