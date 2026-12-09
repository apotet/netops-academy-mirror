/** CLI Lab 2.0 — core types (vendor-agnostic engine) */

export type VendorId =
  | 'cisco-ios'
  | 'eltex-mes'
  | 'huawei-vrp'
  | 'h3c-comware'
  | 'mikrotik-ros'
  | 'siemens-scalance'
  | 'linux-host';

export type LabMode = 'learn' | 'drill' | 'task';

export type DeviceMode =
  | 'exec'
  | 'privileged'
  | 'config'
  | 'config-if'
  | 'config-vlan'
  | 'config-line'
  | 'config-router'
  | 'config-router-af'
  | 'config-dhcp'
  | 'config-vrf'
  | 'config-vrf-af'
  | 'config-cmap'
  | 'config-pmap'
  | 'config-pmap-c'
  | 'config-applet'
  | 'config-tacacs'
  | 'config-vpc-domain'
  | 'config-lisp'
  | 'config-system'
  | 'config-sdwan'
  | 'config-gdoi'
  | 'config-mdt-subs'
  | 'config-archive'
  | 'config-red'
  | 'config-srmpls'
  | 'config-rtr-v6'
  | 'config-route-map'
  | 'config-ikev2-prop'
  | 'config-ikev2-pol'
  | 'config-crypto-prof'
  | 'config-isakmp'
  | 'config-crypto-map'
  | 'config-cp'
  | 'config-cmap-inspect'
  | 'config-pmap-inspect'
  | 'config-pmap-inspect-c'
  | 'config-sec-zone-pair'
  | 'config-flow-exp'
  | 'config-flow-mon'
  | 'config-network-object'
  | 'config-webvpn'
  | 'config-group-policy'
  | 'config-tunnel-general'
  | 'config-ngfw-policy'
  | 'config-wlan'
  | 'config-wireless-policy'
  | 'config-wireless-tag'
  | 'config-wireless-flex'
  | 'unknown';

export interface ModeContext {
  mode: DeviceMode;
  ifName?: string;
  vlanId?: number;
  lineName?: string;
  ospfProcessId?: number;
  ospfv3ProcessId?: number;
  bgpAsn?: number;
  bgpVrfName?: string;
  bgpAfKind?: 'ipv4-vrf' | 'l2vpn-evpn' | 'vpnv4';
  dhcpPoolName?: string;
  vrfName?: string;
  classMapName?: string;
  policyMapName?: string;
  policyClassName?: string;
  appletName?: string;
  tacacsServerName?: string;
  vpcDomainId?: number;
  gdoiGroupName?: string;
  mdtSubId?: number;
  routeMapName?: string;
  routeMapSeq?: number;
  ikev2ProposalName?: string;
  ikev2PolicyName?: string;
  ipsecProfileName?: string;
  isakmpPolicyId?: number;
  cryptoMapName?: string;
  cryptoMapSeq?: number;
  inspectClassMapName?: string;
  inspectPolicyMapName?: string;
  inspectPolicyClassName?: string;
  zonePairName?: string;
  flowExporterName?: string;
  flowMonitorName?: string;
  networkObjectName?: string;
  groupPolicyName?: string;
  tunnelGroupName?: string;
  ngfwPolicyName?: string;
  wlanProfileName?: string;
  wirelessPolicyName?: string;
  wirelessTagName?: string;
  wirelessFlexName?: string;
}

export interface Ipv4Address {
  address: string;
  prefix: number;
  mask: string;
}

export interface SwitchportConfig {
  mode: 'access' | 'trunk' | 'unset';
  accessVlan?: number;
  trunkAllowed?: number[];
  nativeVlan?: number;
}

export interface PortSecurityConfig {
  enabled: boolean;
  maximum?: number;
  violation?: 'protect' | 'restrict' | 'shutdown';
  sticky?: boolean;
}

export interface ChannelGroupConfig {
  id: number;
  mode: 'active' | 'passive' | 'on';
}

export interface HsrpGroupConfig {
  group: number;
  vip?: string;
  priority?: number;
  preempt?: boolean;
}

/** Classic CST configuration only; derived roles/states never belong in snapshots. */
export interface StpBridgeConfig {
  priority?: number;
  /** Unicast MAC, colon-separated; absent uses a deterministic locally administered MAC. */
  mac?: string;
}

export interface StpPortConfig {
  priority?: number;
  /** Explicit port number for the low 12 bits of Port ID. */
  number?: number;
  pathCost?: number;
  /** Configuration metadata only: steady-state calculation has no transition timers. */
  portfast?: boolean;
  bpduguard?: boolean;
}

export interface Dot1xPortConfig {
  portControl?: 'auto' | 'force-authorized';
  hostMode?: 'single-host' | 'multi-auth' | 'multi-domain';
  paeAuthenticator?: boolean;
  mab?: boolean;
  accessMode?: 'monitor' | 'low-impact' | 'closed';
}

export interface InterfaceState {
  mac?: string;
  name: string;
  adminUp: boolean;
  /** @deprecated Legacy scenario/snapshot input only; effective status comes from OperationalState. */
  operUp?: boolean;
  ipv4?: Ipv4Address;
  switchport?: SwitchportConfig;
  description?: string;
  stp?: StpPortConfig;
  dot1qVlan?: number;
  portSecurity?: PortSecurityConfig;
  channelGroup?: ChannelGroupConfig;
  hsrp?: Record<number, HsrpGroupConfig>;
  accessGroupIn?: number;
  accessGroupOut?: number;
  vrfForwarding?: string;
  pimMode?: 'sparse-mode' | 'dense-mode';
  dot1x?: Dot1xPortConfig;
  servicePolicyIn?: string;
  servicePolicyOut?: string;
  prpGroup?: number;
  hsrRing?: number;
  macsec?: boolean;
  macsecNetworkLink?: boolean;
  ptpEnable?: boolean;
  vpcPeerLink?: boolean;
  anycastGateway?: boolean;
  duplex?: 'auto' | 'full' | 'half';
  speed?: 'auto' | '10' | '100' | '1000';
  ipMtu?: number;
  tcpAdjustMss?: number;
  ospfCost?: number;
  stormControl?: {
    broadcastLevel?: number;
    multicastLevel?: number;
    action?: 'shutdown' | 'trap';
  };
  counters?: {
    crcErrors?: number;
    inputErrors?: number;
    collisions?: number;
    lateCollisions?: number;
    broadcastStormDrops?: number;
  };
  nve?: {
    hostReachabilityBgp?: boolean;
    sourceInterface?: string;
    vnis: Record<number, { mcastGroup?: string; suppressArp?: boolean; multisiteIngressReplication?: boolean }>;
  };
  ctsSgtStatic?: number;
  sdwanColor?: string;
  cryptoMap?: string;
  vrrp?: Record<
    number,
    { group: number; vip?: string; priority?: number; preempt?: boolean; trackObject?: number; trackDecrement?: number }
  >;
  bfd?: { interval: number; minRx: number; multiplier: number };
  mplsIp?: boolean;
  ipv6Address?: string;
  ipv6OspfArea?: { processId: number; area: number };
  natRole?: 'inside' | 'outside';
  tunnel?: { source?: string; destination?: string; ipsecProfile?: string };
  dhcpSnoopingTrust?: boolean;
  dhcpSnoopingLimitRate?: number;
  arpInspectionTrust?: boolean;
  ipVerifySource?: boolean;
  zoneMember?: string;
  urpfMode?: 'rx' | 'any';
  flowMonitorIn?: string;
  nameif?: string;
  securityLevel?: number;
  poe?: { mode: 'auto' | 'static' | 'never'; maxMw?: number; drawnMw?: number; deviceClass?: string };
  cdpEnabled?: boolean;
  lldpTransmit?: boolean;
  lldpReceive?: boolean;
}

export interface VlanState {
  id: number;
  name?: string;
  active: boolean;
  vnSegment?: number;
}

export interface RouteEntry {
  prefix: string;
  prefixLen: number;
  nextHop?: string;
  iface?: string;
  metric?: number;
}

export interface LocalUserConfig {
  username: string;
  privilege: number;
  secret: string;
}

export interface LineConfig {
  loginLocal?: boolean;
  transportInput?: string[];
  execTimeout?: number;
  execTimeoutSeconds?: number;
}

export interface OspfNetworkEntry {
  network: string;
  wildcard: string;
  area: number;
}

export interface OspfProcessConfig {
  processId: number;
  routerId?: string;
  networks: OspfNetworkEntry[];
  passiveInterfaces: string[];
  bfdAllInterfaces?: boolean;
  nsfCisco?: boolean;
}

export interface AclRuleEntry {
  action: 'permit' | 'deny';
  protocol: 'ip' | 'tcp' | 'udp' | 'icmp' | 'any';
  src: string;
  dst?: string;
  eqPort?: string;
}

export interface DhcpPoolConfig {
  name: string;
  network?: string;
  mask?: string;
  defaultRouter?: string;
  dnsServer?: string;
}

export interface AaaConfig {
  newModel?: boolean;
  tacacsServer?: { name: string; address?: string; key?: string };
  authLoginTacacs?: boolean;
  authzExecTacacs?: boolean;
  accountingCommands15?: boolean;
}

export interface EemAppletConfig {
  name: string;
  syslogPattern?: string;
  actions: string[];
}

export interface VrfConfig {
  name: string;
  rd?: string;
  ipv4Af?: boolean;
  routeTargetImport?: string[];
  routeTargetExport?: string[];
}

export interface BgpConfig {
  asn: number;
  routerId?: string;
  neighbors: Array<{ ip: string; remoteAs: number; routeMapIn?: string; routeMapOut?: string }>;
  vrfFamilies: Record<string, { redistributeConnected?: boolean }>;
  evpnAf?: {
    sendCommunityExtended?: boolean;
    activatedNeighbors: string[];
  };
  vpnv4Af?: {
    sendCommunityExtended?: boolean;
    activatedNeighbors: string[];
  };
}

export interface MulticastConfig {
  routing?: boolean;
  igmpSnooping?: boolean;
  rpAddress?: string;
}

export interface QosPolicyClassConfig {
  priorityPercent?: number;
  bandwidthPercent?: number;
  randomDetectDscp?: boolean;
  queueLimit?: number;
  setDscp?: string;
}

export interface QosConfig {
  mlsQos?: boolean;
  classMaps: Record<string, { name: string; matchDscp: string[] }>;
  policyMaps: Record<string, { name: string; classes: Record<string, QosPolicyClassConfig> }>;
}

export interface IndustrialOtConfig {
  ptpMode?: 'boundary' | 'end-to-end-transparent' | 'forward';
  ptpProfile?: 'power' | 'default' | 'aes67';
  ptpPriority1?: number;
  cyberVisionSensor?: boolean;
}

export interface DcFabricConfig {
  features: string[];
  nvOverlayEvpn?: boolean;
  anycastGatewayMac?: string;
  multisiteBorderGateway?: number;
  vpcDomain?: {
    id: number;
    peerKeepaliveDst?: string;
    peerGateway?: boolean;
    autoRecovery?: boolean;
    fabricPeering?: boolean;
  };
}

export interface SdAccessConfig {
  lisp?: {
    instanceId?: number;
    vrfName?: string;
    databaseMapping?: string;
    locatorSet?: string;
    mapServer?: string;
    mapResolver?: string;
    itr?: boolean;
    etr?: boolean;
  };
  ctsEnforcement?: boolean;
  sgtMaps: Array<{ prefix: string; sgt: number }>;
  sgtPolicies: Array<{ srcSgt: number; dstSgt: number; sgacl: string }>;
  sgacls?: Record<string, 'permit' | 'deny'>;
}

export interface SdWanConfig {
  systemIp?: string;
  siteId?: number;
  orgName?: string;
  vbond?: string;
  slaClasses: Record<string, { name: string; latency: number; jitter: number; loss: number }>;
  appRoutePolicies: Array<{ name: string; slaClass: string; preferredColor: string; backupColor?: string }>;
  gdoiGroup?: {
    name: string;
    identityNumber?: number;
    keyServerIp?: string;
  };
}

export interface NetDevOpsConfig {
  netconfYang?: boolean;
  restconf?: boolean;
  httpSecureServer?: boolean;
  telemetrySubscriptions: Record<
    number,
    {
      id: number;
      encoding?: string;
      filterXpath?: string;
      stream?: string;
      periodCsec?: number;
      receiverIp?: string;
      receiverPort?: number;
      protocol?: string;
    }
  >;
  archivePath?: string;
  archiveMax?: number;
}

export interface HaCoreConfig {
  tracks: Record<number, { id: number; ifName: string }>;
  redundancySso?: boolean;
}

export interface SpCoreConfig {
  mplsIp?: boolean;
  ldpRouterIdIf?: string;
  srMpls?: {
    srgbMin?: number;
    srgbMax?: number;
    prefixSids: Array<{ prefix: string; index: number }>;
  };
}

export interface Ipv6PolicyConfig {
  unicastRouting?: boolean;
  ospfv3?: {
    processId: number;
    routerId?: string;
  };
  prefixLists: Record<string, Array<{ seq: number; action: 'permit' | 'deny'; prefix: string }>>;
  routeMaps: Record<
    string,
    Array<{ seq: number; action: 'permit' | 'deny'; matchPrefixList?: string; setLocalPref?: number; setMetric?: number }>
  >;
}

export interface NatVpnConfig {
  natOverload?: { aclId: number; outIf: string };
  ikev2Proposals: Record<string, { name: string; encryption?: string; integrity?: string; group?: number }>;
  ikev2Policies: Record<string, { name: string; proposal?: string }>;
  transformSets: Record<string, { name: string; enc: string; auth: string }>;
  ipsecProfiles: Record<string, { name: string; transformSet?: string }>;
  isakmpPolicies?: Record<number, { id: number; encryption?: string; hash?: string; authentication?: string; group?: number }>;
  isakmpKeys?: Array<{ key: string; address: string }>;
  cryptoMaps?: Record<string, { name: string; seq: number; peer?: string; transformSet?: string; matchAcl?: string }>;
  ipsecRuntime?: {
    phase1Up: boolean;
    phase2Up: boolean;
    failureReason?: string;
    localAddr?: string;
    peerAddr?: string;
    localIdent?: string;
    remoteIdent?: string;
    pktsEncaps: number;
    pktsDecaps: number;
  };
}

export interface SecurityEdgeConfig {
  dhcpSnooping?: boolean;
  dhcpSnoopingVlans?: number[];
  daiVlans?: number[];
  coppInputPolicy?: string;
  zones: string[];
  inspectClassMaps: Record<string, { name: string; protocols: string[] }>;
  inspectPolicyMaps: Record<string, { name: string; classes: Record<string, { action?: 'inspect' | 'pass' | 'drop' }> }>;
  zonePairs: Record<string, { name: string; src: string; dst: string; servicePolicy?: string }>;
}

export interface ObservabilityConfig {
  ntpServers: Array<{ ip: string; prefer?: boolean }>;
  syslogHosts: string[];
  syslogTrap?: string;
  syslogSourceIf?: string;
  snmpGroups: Record<string, { name: string; version: string; level: string }>;
  snmpUsers: Record<string, { username: string; group: string; authProto: string; privProto: string }>;
  flowExporters: Record<string, { name: string; destination?: string; udpPort?: number }>;
  flowMonitors: Record<string, { name: string; exporter?: string; record?: string }>;
}

export interface OobmConfig {
  vrfRoutes: Array<{ vrf: string; prefix: string; mask: string; nextHop: string }>;
  sshSourceIf?: string;
  tacacsSourceIf?: string;
  terminalHosts: Array<{ name: string; port: number; ip: string }>;
  asyncLines: Record<
    string,
    {
      range: string;
      transportInput?: string;
      noExec?: boolean;
      modemInout?: boolean;
    }
  >;
  pduOutlets?: Record<string, { label: string; state: 'on' | 'off' | 'rebooted'; targetDevice: string }>;
  clearedLines?: string[];
}

export interface NetflowCacheEntry {
  srcIp: string;
  dstIp: string;
  proto: string;
  dstPort: number;
  packets: number;
  bytes: number;
  tag?: string;
}

export interface TroubleshootOpsConfig {
  macMoveNotification?: boolean;
  macChangeNotification?: boolean;
  inspectedCounters?: boolean;
  inspectedNetflowCache?: boolean;
  dfPingVerified?: boolean;
  dfPingTarget?: string;
  dfPingSize?: number;
  dfPingTunnelMtu?: number;
  effectiveTunnelMtu?: number;
  netflowCache?: NetflowCacheEntry[];
}

export interface FirewallNetworkObject {
  name: string;
  kind?: 'host' | 'subnet';
  ip?: string;
  mask?: string;
  nat?: {
    srcZone: string;
    dstZone: string;
    mode: 'dynamic-interface' | 'static';
    mappedIp?: string;
    serviceProto?: 'tcp' | 'udp';
    realPort?: string;
    mappedPort?: string;
  };
}

export interface FirewallNamedAclRule {
  action: 'permit' | 'deny';
  protocol: 'tcp' | 'udp' | 'ip' | 'icmp';
  src: string;
  dst: string;
  eqPort?: string;
}

export interface FirewallFailoverConfig {
  enabled?: boolean;
  unit?: 'primary' | 'secondary';
  lanName?: string;
  lanIf?: string;
  linkName?: string;
  linkIf?: string;
  lanIp?: string;
  lanMask?: string;
  lanStandbyIp?: string;
  linkIp?: string;
  linkMask?: string;
  linkStandbyIp?: string;
  key?: string;
  monitoredZones?: string[];
}

export interface AnyconnectAaaServer {
  protocol: 'radius' | 'ldap' | 'duo-2fa';
  hostIp?: string;
}

export interface FirewallAnyConnectConfig {
  localPools?: Record<string, { startIp: string; endIp: string; mask: string }>;
  aaaServers?: Record<string, AnyconnectAaaServer>;
  webvpnZones?: string[];
  anyconnectEnabled?: boolean;
  groupPolicies?: Record<
    string,
    {
      protocol?: 'ssl-client' | 'ikev2';
      dnsServer?: string;
      splitTunnelPolicy?: 'tunnelspecified' | 'tunnelall';
    }
  >;
  tunnelGroups?: Record<
    string,
    {
      type?: 'remote-access' | 'ipsec-l2l';
      addressPool?: string;
      authServerGroup?: string;
      secondaryAuthGroup?: string;
      defaultGroupPolicy?: string;
    }
  >;
}

export interface FirewallNgfwPolicyConfig {
  name: string;
  intrusionPolicy?: { name: string; mode: 'prevention' | 'detection' };
  blockedApps?: string[];
  blockedUrlCategories?: string[];
  sslDecryption?: { enabled: boolean; trustpoint?: string };
  defaultAction?: 'allow' | 'block';
  appliedZone?: string;
}

export interface FirewallPacketProbe {
  inZone: string;
  protocol: string;
  srcIp: string;
  srcPort: string;
  dstIp: string;
  dstPort: string;
}

export interface FirewallNgfwConfig {
  networkObjects?: Record<string, FirewallNetworkObject>;
  namedAcls?: Record<string, FirewallNamedAclRule[]>;
  accessGroups?: Record<string, { aclName: string; direction: 'in' | 'out' }>;
  failover?: FirewallFailoverConfig;
  anyconnect?: FirewallAnyConnectConfig;
  ngfwPolicies?: Record<string, FirewallNgfwPolicyConfig>;
  inspectedThreatLogs?: boolean;
}

export interface WirelessWlanProfile {
  profileName: string;
  wlanId: number;
  ssid: string;
  shutdown: boolean;
  securityMode?: 'wpa2-psk' | 'wpa3-psk' | 'wpa2-dot1x' | 'wpa3-dot1x';
  psk?: string;
  authList?: string;
  fastTransition80211r?: boolean;
  dot11k?: boolean;
  bssTransition80211v?: boolean;
}

export interface WirelessPolicyProfile {
  name: string;
  shutdown: boolean;
  vlanId?: number;
  centralSwitching: boolean;
  centralDhcp: boolean;
  aaaOverride?: boolean;
  radiusProfiling?: boolean;
  fabricVn?: string;
  dynamicSgt?: boolean;
}

export interface WirelessFlexProfile {
  name: string;
  nativeVlanId?: number;
  vlanMappings?: Record<string, number>;
}

export interface WirelessWlcConfig {
  lldpRun?: boolean;
  cdpRun?: boolean;
  wlans?: Record<string, WirelessWlanProfile>;
  policyProfiles?: Record<string, WirelessPolicyProfile>;
  policyTags?: Record<string, Record<string, string>>;
  flexProfiles?: Record<string, WirelessFlexProfile>;
  rrm5ghz?: {
    dcaAuto?: boolean;
    tpcAuto?: boolean;
    channelWidth?: 20 | 40 | 80;
  };
  fabricEnabled?: boolean;
  iseRadiusServer?: { name: string; ip: string; authList: string };
  inspectedWireless?: boolean;
}

export type SyslogSeverity = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface SyslogEntry {
  readonly id: number;
  readonly timestamp: string;
  readonly facility: string;
  readonly severity: SyslogSeverity;
  readonly mnemonic: string;
  readonly message: string;
  readonly formatted: string;
  readonly deviceId: string;
  readonly source: 'reactive' | 'fault' | 'debug' | 'system';
}

export interface DeviceSyslogRuntime {
  buffer: SyslogEntry[];
  terminalMonitor: boolean;
  activeDebugs: string[];
  inspectedLogging?: boolean;
  loggingBufferedSize?: number;
}

export type InterfaceConfig = Omit<InterfaceState, 'operUp'>;

export interface SavedDeviceConfig {
  stp?: StpBridgeConfig;
  hostname: string;
  interfaces: Record<string, InterfaceConfig>;
  vlans: Record<number, VlanState>;
  routes: RouteEntry[];
  bannerMotd?: string;
  enableSecret?: string;
  servicePasswordEncryption?: boolean;
  domainName?: string;
  sshVersion?: number;
  /** Modulus size of the simulated RSA key pair. */
  sshRsaKeyBits?: number;
  defaultGateway?: string;
  ipRouting?: boolean;
  users?: Record<string, LocalUserConfig>;
  lines?: Record<string, LineConfig>;
  ospf?: OspfProcessConfig;
  acls?: Record<number, AclRuleEntry[]>;
  dhcpExcluded?: string[];
  dhcpPools?: Record<string, DhcpPoolConfig>;
  aaa?: AaaConfig;
  dot1xSystemAuth?: boolean;
  eemApplets?: Record<string, EemAppletConfig>;
  vrfs?: Record<string, VrfConfig>;
  bgp?: BgpConfig;
  multicast?: MulticastConfig;
  qos?: QosConfig;
  ot?: IndustrialOtConfig;
  dcFabric?: DcFabricConfig;
  sdAccess?: SdAccessConfig;
  sdWan?: SdWanConfig;
  netDevOps?: NetDevOpsConfig;
  haCore?: HaCoreConfig;
  spCore?: SpCoreConfig;
  ipv6Policy?: Ipv6PolicyConfig;
  natVpn?: NatVpnConfig;
  secEdge?: SecurityEdgeConfig;
  observability?: ObservabilityConfig;
  oobm?: OobmConfig;
  opsTshoot?: TroubleshootOpsConfig;
  firewall?: FirewallNgfwConfig;
  wireless?: WirelessWlcConfig;
  loggingBufferedSize?: number;
}

export interface DeviceState {
  stp?: StpBridgeConfig;
  id: string;
  hostname: string;
  vendor: VendorId;
  /** Immutable hardware/OS platform profile defined by the scenario (never derived from hostname). */
  platform?: 'ios' | 'ios-xe' | 'nx-os' | 'asa' | 'ftd' | 'wlc';
  privilege: number;
  modeCtx: ModeContext;
  interfaces: Record<string, InterfaceState>;
  vlans: Record<number, VlanState>;
  routes: RouteEntry[];
  startupConfig?: SavedDeviceConfig;
  /** Incremented whenever user explicitly runs write memory / copy run start. */
  startupSavedCount?: number;
  bannerMotd?: string;
  enableSecret?: string;
  servicePasswordEncryption?: boolean;
  domainName?: string;
  sshVersion?: number;
  /** Modulus size of the simulated RSA key pair. */
  sshRsaKeyBits?: number;
  defaultGateway?: string;
  ipRouting?: boolean;
  users?: Record<string, LocalUserConfig>;
  lines?: Record<string, LineConfig>;
  ospf?: OspfProcessConfig;
  acls?: Record<number, AclRuleEntry[]>;
  dhcpExcluded?: string[];
  dhcpPools?: Record<string, DhcpPoolConfig>;
  aaa?: AaaConfig;
  dot1xSystemAuth?: boolean;
  eemApplets?: Record<string, EemAppletConfig>;
  vrfs?: Record<string, VrfConfig>;
  bgp?: BgpConfig;
  multicast?: MulticastConfig;
  qos?: QosConfig;
  ot?: IndustrialOtConfig;
  dcFabric?: DcFabricConfig;
  sdAccess?: SdAccessConfig;
  sdWan?: SdWanConfig;
  netDevOps?: NetDevOpsConfig;
  haCore?: HaCoreConfig;
  spCore?: SpCoreConfig;
  ipv6Policy?: Ipv6PolicyConfig;
  natVpn?: NatVpnConfig;
  secEdge?: SecurityEdgeConfig;
  observability?: ObservabilityConfig;
  oobm?: OobmConfig;
  opsTshoot?: TroubleshootOpsConfig;
  firewall?: FirewallNgfwConfig;
  wireless?: WirelessWlcConfig;
  loggingBufferedSize?: number;
  /** Ephemeral runtime syslog buffer & terminal monitor state (excluded from startup-config). */
  syslogRuntime?: DeviceSyslogRuntime;
  /** Runtime diagnostic probe counters and dynamically learned host MACs (not startup-config). */
  eltexTraffic?: {
    counters: Record<string, { rx: number; tx: number }>;
    learned: Record<string, { vlanId: number; mac: string; port: string }>;
  };
  /** Most recent simulated firewall probe (excluded from startup-config). */
  lastFirewallProbe?: { probe: FirewallPacketProbe; allowed: boolean };
}

export interface NetworkLink {
  a: string;
  aIf: string;
  b: string;
  bIf: string;
  up: boolean;
}

export interface NetworkState {
  devices: Record<string, DeviceState>;
  links: NetworkLink[];
  activeDeviceId: string;
  /** One two-switch aggregation fixture; link indexes identify members even after unconfiguring them. */
  channelPilot?: { a: string; aGroup: number; b: string; bGroup: number; links: readonly number[] };
}

export interface CommandResult {
  output: string;
  error?: boolean;
  state?: NetworkState;
  modeCtx?: ModeContext;
  /** Canonical resolved command specification ID (including unwrapped `do` subcommand ID). */
  commandId?: string;
}

export type GoalPredicate =
  | { type: 'eltex.hostProbe'; device: string; fromHost: string; toHost: string; vlanId: number }
  | { type: 'if.admin'; device: string; ifName: string; up: boolean }
  | { type: 'if.accessVlan'; device: string; ifName: string; vlanId: number }
  | { type: 'if.switchportMode'; device: string; ifName: string; mode: 'access' | 'trunk' }
  | { type: 'vlan.exists'; device: string; vlanId: number; name?: string }
  | { type: 'if.ipv4'; device: string; ifName: string; address: string; prefix: number }
  | { type: 'hostname'; device: string; hostname: string }
  | { type: 'route.exists'; device: string; prefix: string; prefixLen: number; nextHop?: string }
  | { type: 'if.trunkAllowed'; device: string; ifName: string; vlans: number[]; taggedOnly?: boolean }
  | { type: 'mode'; device: string; modes: DeviceMode[] }
  | { type: 'privilege'; device: string; min: number }
  | { type: 'config.saved'; device: string }
  | { type: 'l2.vlanReachable'; vlanId: number; fromDevice: string; fromIf: string; toDevice: string; toIf: string }
  | { type: 'ipv4.sviReachable'; device: string; destination: string }
  | { type: 'ipv4.hostReachable'; fromHost: string; toHost: string; viaRouter?: string }
  | { type: 'link.physicalDown'; linkIndex: number }
  | { type: 'lacp.pilotPath'; fromHost: string; toHost: string; vlanId: number; oneCableDown?: boolean }
  | { type: 'stp.failover'; failedLinkIndex: number; backupLinkIndex: number; rootDevice: string; backupDevice: string;
      vlanId: number; fromHost: string; toHost: string }
  | { type: 'stp.bridgePriority'; device: string; priority: number }
  | { type: 'if.description'; device: string; ifName: string; contains?: string }
  | { type: 'device.banner'; device: string }
  | { type: 'device.enableSecret'; device: string }
  | { type: 'device.passwordEncryption'; device: string }
  | { type: 'device.defaultGateway'; device: string; gateway: string }
  | { type: 'device.ipRouting'; device: string }
  | { type: 'device.sshReady'; device: string; domainName?: string; username?: string; userPrivilege?: number; requireRsa?: boolean; execTimeoutMinutes?: number }
  | { type: 'if.nativeVlan'; device: string; ifName: string; vlanId: number }
  | { type: 'if.portSecurity'; device: string; ifName: string; max?: number; violation?: 'protect' | 'restrict' | 'shutdown'; sticky?: boolean }
  | { type: 'if.stpEdge'; device: string; ifName: string; portfast?: boolean; bpduguard?: boolean }
  | { type: 'if.channelGroup'; device: string; ifName: string; groupId: number; mode?: 'active' | 'passive' | 'on' }
  | { type: 'if.dot1q'; device: string; ifName: string; vlanId: number }
  | { type: 'ospf.configured'; device: string; processId: number; routerId?: string; area?: number; minNetworks?: number; passiveIf?: string; minNeighbors?: number }
  | { type: 'acl.rule'; device: string; aclId: number; action: 'permit' | 'deny'; protocol?: string; eqPort?: string }
  | { type: 'if.accessGroup'; device: string; ifName: string; aclId: number; direction: 'in' | 'out'; requireTelnetOnlyFilter?: boolean }
  | { type: 'dhcp.pool'; device: string; poolName: string; network?: string; mask?: string; defaultRouter?: string; dnsServer?: string; requireExcluded?: boolean; requireAvailableAddress?: boolean; excludedRange?: { start: string; end: string } }
  | { type: 'hsrp.group'; device: string; ifName: string; group: number; vip: string; priority?: number; minPriority?: number; preempt?: boolean }
  | { type: 'aaa.tacacs'; device: string; serverName?: string; serverIp?: string; requireAccounting?: boolean }
  | { type: 'nac.dot1x'; device: string; ifName: string; hostMode?: 'multi-domain' | 'multi-auth'; requireMab?: boolean; accessMode?: 'monitor' | 'low-impact' | 'closed' }
  | { type: 'eem.applet'; device: string; appletName: string; patternContains?: string }
  | { type: 'vrf.configured'; device: string; vrfName: string; rd?: string; requireAfIpv4?: boolean; ifName?: string }
  | { type: 'bgp.configured'; device: string; asn: number; neighborIp?: string; remoteAs?: number; vrfRedistribute?: string }
  | { type: 'multicast.pim'; device: string; rpAddress: string; pimIfName?: string; requireIgmpSnooping?: boolean }
  | { type: 'qos.classMap'; device: string; name: string; dscp: string }
  | { type: 'qos.policyMap'; device: string; name: string; className: string; priorityPercent?: number; bandwidthPercent?: number; requireWred?: boolean; minQueueLimit?: number; setDscp?: string }
  | { type: 'if.servicePolicy'; device: string; ifName: string; direction: 'input' | 'output'; policyName: string }
  | { type: 'ot.industrial'; device: string; ptpMode?: 'boundary' | 'end-to-end-transparent'; ptpProfile?: 'power' | 'default'; maxPtpPriority1?: number; prpIfNames?: string[]; macsecIfName?: string; requireCyberVision?: boolean; ptpPriority1?: number; prpGroupId?: number }
  | { type: 'dc.vpc'; device: string; domainId: number; peerKeepaliveDst?: string; requirePeerGateway?: boolean; requireFabricPeering?: boolean; peerLinkIf?: string }
  | { type: 'dc.vxlanEvpn'; device: string; vlanId: number; vni: number; anycastMac?: string; sviIfName?: string; requireSuppressArp?: boolean; requireEvpnAf?: boolean; requireMultisite?: boolean }
  | { type: 'sda.lisp'; device: string; instanceId?: number; mapServerIp?: string; databasePrefix?: string; requireItrEtr?: boolean }
  | { type: 'sda.trustsec'; device: string; requireEnforcement?: boolean; minSgtMaps?: number; policyFromSgt?: number; policyToSgt?: number; staticSgtIf?: string; staticSgtId?: number; sgtMappings?: SdAccessConfig['sgtMaps']; policyAction?: 'permit' | 'deny' }
  | { type: 'sdwan.control'; device: string; systemIp?: string; siteId?: number; vbond?: string; slaClassName?: string; appRouteColor?: string; tunnelIfName?: string; slaThresholds?: { latency: number; jitter: number; loss: number } }
  | { type: 'wan.crypto'; device: string; gdoiGroup?: string; gdoiServerIp?: string; cryptoMapIf?: string; macsecWanIf?: string }
  | { type: 'netdevops.programmability'; device: string; requireNetconf?: boolean; requireRestconf?: boolean; requireHttps?: boolean; subscriptionId?: number; receiverIp?: string; requireArchive?: boolean; receiverPort?: number; periodCsec?: number; archiveMax?: number }
  | { type: 'vrrp.group'; device: string; ifName: string; group: number; vip: string; minPriority?: number; preempt?: boolean; trackObject?: number; trackDecrement?: number }
  | { type: 'ha.bfdNsf'; device: string; bfdIfName?: string; requireOspfBfd?: boolean; requireOspfNsf?: boolean; requireSso?: boolean; bfdTimers?: { interval: number; minRx: number; multiplier: number } }
  | { type: 'sp.mplsSr'; device: string; mplsIfName?: string; ldpRouterIdIf?: string; requireSrgb?: boolean; requirePrefixSid?: boolean; requireVpnv4Af?: boolean; vrfRtName?: string; srgb?: { min: number; max: number }; prefixSid?: { prefix: string; index: number }; vrfRouteTarget?: string }
  | { type: 'ipv6.ospfv3'; device: string; requireUnicastRouting?: boolean; processId?: number; routerId?: string; ifName?: string; ipv6Address?: string; area?: number }
  | { type: 'bgp.routePolicy'; device: string; prefixListName?: string; routeMapName?: string; minLocalPref?: number; neighborIp?: string; direction?: 'in' | 'out'; permittedPrefix?: string }
  | { type: 'nat.ipsec'; device: string; natAclId?: number; natInsideIf?: string; natOutsideIf?: string; ikev2Proposal?: string; ikev2Policy?: string; transformSet?: string; ipsecProfile?: string; tunnelIf?: string; tunnelDst?: string }
  | { type: 'sec.fhsCopp'; device: string; requireDhcpSnooping?: boolean; snoopingVlans?: number[]; daiVlans?: number[]; trustIf?: string; accessIf?: string; requireIpsg?: boolean; maxRateLimit?: number; coppPolicy?: string }
  | { type: 'sec.zbfwUrpf'; device: string; zones?: string[]; zonePairName?: string; srcZone?: string; dstZone?: string; inspectPolicy?: string; memberMap?: Record<string, string>; urpfIf?: string; inspectClass?: string; inspectProtocols?: string[] }
  | { type: 'soc.observability'; device: string; ntpServer?: string; syslogHost?: string; syslogTrap?: string; snmpGroup?: string; snmpUser?: string; flowExporter?: string; flowMonitor?: string; flowIf?: string; ntpPrefer?: boolean; syslogSourceIf?: string; flowCollectorIp?: string; flowCollectorPort?: number; flowRecord?: string }
  | { type: 'ops.liveLogs'; device: string; requireTerminalMonitor?: boolean; requireShowLogging?: boolean; requireDebugCleared?: boolean }
  | { type: 'oobm.mgmt'; device: string; vrfName: string; mgmtIf: string; mgmtIp?: string; defaultNextHop?: string; requireSshSource?: boolean; requireSyslogSource?: boolean; requireTacacsSource?: boolean; rd?: string; mgmtPrefix?: number }
  | { type: 'oobm.terminalServer'; device: string; minHosts?: number; hostName?: string; asyncRange?: string; requireTransportSsh?: boolean; requireNoExec?: boolean; requireModemInout?: boolean; clearedLine?: string; pduRebootOutlet?: string; terminalHosts?: OobmConfig['terminalHosts'] }
  | { type: 'tshoot.l1l2'; device: string; duplexIf?: string; requireSpeed?: string; stormIf?: string; maxBroadcastLevel?: number; requireStormAction?: 'shutdown' | 'trap'; requireMacMove?: boolean; requireMacChange?: boolean; requireCountersChecked?: boolean }
  | { type: 'tshoot.mtuNetflow'; device: string; tunnelIf?: string; maxIpMtu?: number; maxTcpMss?: number; requireDfPing?: boolean; dfPingTarget?: string; dfPingMinSize?: number; requireNetflowCacheChecked?: boolean; blockAclId?: number; blockSrcIp?: string; blockIf?: string; ospfCostIf?: string; minOspfCost?: number }
  | { type: 'fw.zonesNat'; device: string; zones?: Array<{ ifName: string; nameif: string; securityLevel: number }>; patObject?: { name: string; subnet: string; mask: string; srcZone: string; dstZone: string }; staticNatObject?: { name: string; hostIp: string; srcZone: string; dstZone: string; mappedIp: string; serviceProto?: 'tcp' | 'udp'; realPort?: string; mappedPort?: string }; outsideAcl?: { aclName: string; dstHost: string; port: string; appliedZone: string }; packetTracerProbe?: FirewallPacketProbe }
  | { type: 'fw.haAnyconnect'; device: string; requireFailover?: boolean; failoverUnit?: 'primary' | 'secondary'; failoverLanIf?: string; failoverLinkIf?: string; failoverKey?: string; monitoredZones?: string[]; poolName?: string; poolRange?: string; aaaPrimary?: string; aaaSecondary2fa?: string; webvpnZone?: string; groupPolicy?: string; tunnelGroup?: string; aaaPrimaryServer?: AnyconnectAaaServer; aaaSecondaryServer?: AnyconnectAaaServer }
  | { type: 'fw.ngfwFtd'; device: string; policyName: string; intrusionPolicyName?: string; intrusionMode?: 'prevention' | 'detection'; blockedApps?: string[]; blockedUrlCategories?: string[]; sslTrustpoint?: string; defaultAction?: 'allow' | 'block'; appliedZone?: string; requireThreatAudit?: boolean }
  | { type: 'fw.perimeterTriage'; device: string; staticNatObj?: { name: string; mappedIp: string; hostIp: string; realPort?: string; mappedPort?: string }; outsideAcl?: { aclName: string; dstHost: string; port: string; appliedZone: string }; requireFailoverEnabled?: boolean; monitoredZone?: string; ngfwPolicyName?: string; requireIpsPrevention?: boolean; requiredUrlBlock?: string; packetTracerProbe?: FirewallPacketProbe }
  | { type: 'wifi.apPortPoe'; device: string; apIf: string; minPoeMw?: number; requirePoeAuto?: boolean; requireLldp?: boolean; requireCdp?: boolean; requireAccessVlan?: number }
  | { type: 'wifi.wlcLocalSsid'; device: string; wlanProfile: string; wlanId: number; ssid: string; securityMode?: 'wpa2-psk' | 'wpa3-psk'; policyProfile: string; vlanId: number; policyTag: string }
  | { type: 'wifi.flexRoamingRrm'; device: string; wlanProfile: string; wlanId?: number; ssid?: string; policyProfile: string; requireLocalSwitching?: boolean; requireLocalDhcp?: boolean; flexProfile?: string; flexNativeVlan?: number; flexMappedVlan?: { name: string; id: number }; require80211r?: boolean; require80211k?: boolean; require80211v?: boolean; requireRrmDca?: boolean; requireRrmTpc?: boolean; rrmChannelWidth?: 20 | 40 | 80 }
  | { type: 'wifi.iseFabricWireless'; device: string; iseServerName?: string; iseServerIp?: string; authList: string; wlanProfile: string; wlanId?: number; ssid?: string; requireWpa3Dot1x?: boolean; policyProfile: string; policyTag?: string; requireAaaOverride?: boolean; requireRadiusProfiling?: boolean; requireFabric?: boolean; fabricVn?: string; requireDynamicSgt?: boolean; requireWirelessAudit?: boolean };

export interface GoalCheckResult {
  predicate: GoalPredicate;
  passed: boolean;
  detail: string;
}

export interface ScenarioStep {
  id: string;
  instruction: string;
  explanation?: string;
  hint?: string;
  accept: GoalPredicate[];
}

export interface Scenario {
  id: string;
  title: string;
  /** Graded requirements shown before the optional scenario context. */
  brief?: string;
  description: string;
  vendor: VendorId;
  /** Per-device Cisco IOS/Eltex MES consoles on a shared topology. */
  mixedConsole?: true;
  concepts: string[];
  difficulty: 1 | 2 | 3;
  modesAllowed: LabMode[];
  initialState: NetworkState;
  steps?: ScenarioStep[];
  goals: GoalPredicate[];
  successMessage: string;
  /** Optional guided next scenario shown only after successful completion. */
  nextScenarioId?: string;
  /** Diagnostic exercises keep the root cause and repair target hidden until solved. */
  diagnostic?: boolean;
  /** Allow user-driven physical cable failures; only enabled in explicit resilience labs. */
  allowLinkToggle?: boolean;
  /** Learner-facing goals; unlike internal predicates these must not disclose the fault. */
  publicGoalLabels?: string[];
  examGoalLabels?: readonly string[];
  /** Auto-enable Dynamic Live Logs mode when this scenario loads. */
  liveLogsDefault?: boolean;
}

export interface VendorProfile {
  id: VendorId;
  displayName: string;
  capabilities: string[];
  initialMode: ModeContext;
  prompt: (device: DeviceState) => string;
  messages: {
    invalid: string;
    incomplete: string;
    needEnable: string;
  };
}

export interface ParsedCommand {
  raw: string;
  tokens: string[];
}

export type CommandHandler = (
  tokens: string[],
  state: NetworkState,
  device: DeviceState,
  profile: VendorProfile
) => CommandResult;

/** A suffix node after a command's canonical keyword path. Validators are read-only. */
export type CommandArgument =
  | { keyword: string; description?: string }
  | { name: string; description: string;
      validate: (value: string, device: DeviceState | undefined, preceding: string[]) => boolean;
      /** Optional capability explanation when this argument rejects input. */
      invalidMessage?: string;
      /** A final free-text argument can consume multiple words (e.g. VLAN name). */
      rest?: boolean };

export interface CommandSpec {
  /** Optional read-only device capability gate, shared by Enter, TAB and help. */
  available?: (device: DeviceState) => boolean;
  id: string;
  match: string[];
  modes: DeviceMode[];
  minPrivilege?: number;
  /** Alternative argument paths; omitted means exactly the registered keywords. */
  arguments?: CommandArgument[][];
  handler: CommandHandler;
}
