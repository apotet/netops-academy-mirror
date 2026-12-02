import { Scenario } from '../engine/types';

/**
 * Уровень 5: Architect / Principal Engineer
 * 4 флагманских сценария по фабрикам ЦОД (Nexus vPC + VXLAN BGP EVPN),
 * кампусной фабрике Cisco SD-Access (LISP + TrustSec SGT),
 * SD-WAN (cEdge + AAR + GETVPN + MACsec WAN 802.1AE) и NetDevOps/IaC (NETCONF/RESTCONF/YANG + gRPC Telemetry).
 */

export const archDcVxlanEvpnVpcScenario: Scenario = {
  id: 'arch-dc-vxlan-evpn-vpc',
  title: 'Фабрика ЦОД: Nexus vPC Fabric Peering и VXLAN BGP EVPN',
  brief: 'NX-LEAF-1: vPC 10, keepalive 10.255.255.2, peer-gateway, Fabric Peering и peer-link Po1. VLAN 100↔VNI 10100, Anycast MAC 0000.2222.3333 на Vlan100, NVE BGP, suppress-arp и Multi-Site. BGP AS65000, EVPN extended community к 10.255.0.101. wr.',
  description:
    'Настройте локальные параметры фабрики Spine-Leaf на NX-LEAF-1: задайте vPC domain 10 с Fabric Peering и peer-link на Po1, включите VXLAN BGP EVPN (VLAN 100 ↔ VNI 10100), Anycast Gateway, ARP Suppression, Multi-Site Border Gateway и активируйте address-family l2vpn evpn. Второй участник vPC и сквозной underlay находятся за пределами стенда.',
  vendor: 'cisco-ios',
  concepts: ['Nexus vPC', 'vPC Fabric Peering', 'VXLAN', 'MP-BGP EVPN', 'Anycast Gateway', 'ARP Suppression', 'Multi-Site'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'leaf1',
    devices: {
      leaf1: {
        id: 'leaf1',
        hostname: 'NX-LEAF-1',
        vendor: 'cisco-ios',
        platform: 'nx-os',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: {
          1: { id: 1, name: 'default', active: true },
          100: { id: 100, name: 'APP_TENANT_A', active: true },
        },
        interfaces: {
          Loopback0: {
            name: 'Loopback0',
            adminUp: true,
            description: 'VTEP-Underlay-Loopback',
            ipv4: { address: '10.255.0.11', prefix: 32, mask: '255.255.255.255' },
          },
          'Port-channel1': {
            name: 'Port-channel1',
            adminUp: true,
            description: 'vPC-Peer-Link-to-LEAF-2',
            switchport: { mode: 'trunk', trunkAllowed: [100] },
          },
          Vlan100: {
            name: 'Vlan100',
            adminUp: true,
            description: 'Tenant-A-Anycast-SVI',
            ipv4: { address: '10.100.0.1', prefix: 24, mask: '255.255.255.0' },
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'Uplink-to-SPINE-1',
            ipv4: { address: '172.16.0.1', prefix: 30, mask: '255.255.255.252' },
          },
          'GigabitEthernet0/2': {
            name: 'GigabitEthernet0/2',
            adminUp: true,
            description: 'Server-ESXi-01',
            switchport: { mode: 'access', accessVlan: 100 },
          },
        },
        routes: [],
      },
      spine1: {
        id: 'spine1',
        hostname: 'NX-SPINE-1',
        vendor: 'cisco-ios',
        platform: 'nx-os',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        interfaces: {
          Loopback0: {
            name: 'Loopback0',
            adminUp: true,
            ipv4: { address: '10.255.0.101', prefix: 32, mask: '255.255.255.255' },
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            ipv4: { address: '172.16.0.2', prefix: 30, mask: '255.255.255.252' },
          },
        },
        routes: [],
      },
    },
    links: [{ a: 'leaf1', aIf: 'GigabitEthernet0/1', b: 'spine1', bIf: 'GigabitEthernet0/1', up: true }],
  },
  steps: [
    {
      id: 'vpc-domain',
      instruction:
        'Настройте vPC с Fabric Peering: включите feature vpc, создайте vpc domain 10 (peer-keepalive destination 10.255.255.2, peer-gateway, auto-recovery, fabric-peering) и назначьте vpc peer-link на Port-channel1.',
      hint: 'feature vpc → vpc domain 10 → peer-keepalive destination 10.255.255.2 → peer-gateway → fabric-peering → int Po1 → vpc peer-link.',
      accept: [
        {
          type: 'dc.vpc',
          device: 'leaf1',
          domainId: 10,
          peerKeepaliveDst: '10.255.255.2',
          requirePeerGateway: true,
          requireFabricPeering: true,
          peerLinkIf: 'Port-channel1',
        },
      ],
    },
    {
      id: 'vxlan-evpn-overlay',
      instruction:
        'Включите VXLAN BGP EVPN Overlay: feature nv-overlay, feature bgp, feature vn-segment-vlan-based, nv overlay evpn, evpn multisite border-gateway 100, fabric forwarding anycast-gateway-mac 0000.2222.3333, привяжите vn-segment 10100 к VLAN 100, включите anycast-gateway на Vlan100, поднимите nve1 (BGP CP, Loopback0, VNI 10100 mcast 239.1.1.100, suppress-arp, multisite ingress-replication) и активируйте BGP l2vpn evpn с 10.255.0.101.',
      hint: 'vlan 100 → vn-segment 10100; int Vlan100 → fabric forwarding mode anycast-gateway; int nve1 → host-reachability protocol bgp, source-interface Loopback0, member vni 10100 mcast-group 239.1.1.100, suppress-arp, multisite ingress-replication; router bgp 65000 → neighbor 10.255.0.101 remote-as 65000 → address-family l2vpn evpn → neighbor 10.255.0.101 activate + send-community extended.',
      accept: [
        {
          type: 'bgp.configured',
          device: 'leaf1',
          asn: 65000,
          neighborIp: '10.255.0.101',
          remoteAs: 65000,
        },
        {
          type: 'dc.vxlanEvpn',
          device: 'leaf1',
          vlanId: 100,
          vni: 10100,
          anycastMac: '0000.2222.3333',
          sviIfName: 'Vlan100',
          requireSuppressArp: true,
          requireEvpnAf: true,
          requireMultisite: true,
        },
      ],
    },
    {
      id: 'save-dc',
      instruction: 'Сохраните конфигурацию фабрики ЦОД в startup-config (проверьте show vpc, show nve vni и show bgp l2vpn evpn summary).',
      hint: 'end → copy running-config startup-config',
      accept: [{ type: 'config.saved', device: 'leaf1' }],
    },
  ],
  goals: [
    {
      type: 'dc.vpc',
      device: 'leaf1',
      domainId: 10,
      peerKeepaliveDst: '10.255.255.2',
      requirePeerGateway: true,
      requireFabricPeering: true,
      peerLinkIf: 'Port-channel1',
    },
    {
      type: 'bgp.configured',
      device: 'leaf1',
      asn: 65000,
      neighborIp: '10.255.0.101',
      remoteAs: 65000,
    },
    {
      type: 'dc.vxlanEvpn',
      device: 'leaf1',
      vlanId: 100,
      vni: 10100,
      anycastMac: '0000.2222.3333',
      sviIfName: 'Vlan100',
      requireSuppressArp: true,
      requireEvpnAf: true,
      requireMultisite: true,
    },
    { type: 'config.saved', device: 'leaf1' },
  ],
  successMessage:
    'Локальная конфигурация NX-LEAF-1 подтверждена: vPC Fabric Peering, VXLAN VNI 10100, Anycast Gateway, ARP Suppression, MP-BGP EVPN и Multi-Site Border Gateway настроены.',
  nextScenarioId: 'arch-sdaccess-lisp-sgt',
};

export const archSdAccessLispSgtScenario: Scenario = {
  id: 'arch-sdaccess-lisp-sgt',
  title: 'Кампусная фабрика Cisco SD-Access: LISP и TrustSec SGT',
  brief: 'LISP CAMPUS-VN IID 4099, EID 10.40.0.0/24, MS/MR 10.255.10.10, ITR/ETR. TrustSec enforcement: 10.40.0.0/24→SGT 10, 10.50.0.0/24→20, deny 20→10, static SGT 10 на Gi0/1. wr.',
  description:
    'Настройте узел Fabric Edge в Cisco SD-Access: задайте параметры LISP Control Plane (VRF CAMPUS-VN, Instance-ID 4099, Map-Server/Resolver 10.255.10.10, ITR/ETR) и внедрите микросегментацию TrustSec на базе матрицы SGT с запретом из IoT (SGT 20) в сеть сотрудников (SGT 10). Достижимость Map-Server/Resolver — внешняя предпосылка. Политика DENY-IOT-TO-CORP уже определена в стенде с действием deny.',
  vendor: 'cisco-ios',
  concepts: ['Cisco SD-Access', 'LISP Control Plane', 'Fabric Edge', 'TrustSec', 'SGT Matrix', 'SGACL'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'edge1',
    devices: {
      edge1: {
        id: 'edge1',
        hostname: 'SDA-EDGE-1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: {
          1: { id: 1, name: 'default', active: true },
          40: { id: 40, name: 'EMPLOYEES_VN', active: true },
          50: { id: 50, name: 'IOT_VN', active: true },
        },
        interfaces: {
          Loopback0: {
            name: 'Loopback0',
            adminUp: true,
            description: 'Fabric-RLOC',
            ipv4: { address: '10.255.10.1', prefix: 32, mask: '255.255.255.255' },
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'Campus-Employee-Port',
            switchport: { mode: 'access', accessVlan: 40 },
          },
          'GigabitEthernet0/24': {
            name: 'GigabitEthernet0/24',
            adminUp: true,
            description: 'Underlay-to-CP-Border',
            ipv4: { address: '172.16.10.1', prefix: 30, mask: '255.255.255.252' },
          },
        },
        routes: [],
        sdAccess: {
          sgtMaps: [],
          sgtPolicies: [],
          sgacls: { 'DENY-IOT-TO-CORP': 'deny', 'PERMIT-IOT-TO-CORP': 'permit' },
        },
      },
      cp1: {
        id: 'cp1',
        hostname: 'SDA-CP-BORDER',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        interfaces: {
          Loopback0: {
            name: 'Loopback0',
            adminUp: true,
            ipv4: { address: '10.255.10.10', prefix: 32, mask: '255.255.255.255' },
          },
          'GigabitEthernet0/24': {
            name: 'GigabitEthernet0/24',
            adminUp: true,
            ipv4: { address: '172.16.10.2', prefix: 30, mask: '255.255.255.252' },
          },
        },
        routes: [],
      },
    },
    links: [{ a: 'edge1', aIf: 'GigabitEthernet0/24', b: 'cp1', bIf: 'GigabitEthernet0/24', up: true }],
  },
  steps: [
    {
      id: 'sda-lisp',
      instruction:
        'Настройте LISP Control Plane в router lisp: eid-table vrf CAMPUS-VN instance-id 4099, database-mapping 10.40.0.0/24 locator-set RLOC_FABRIC, ipv4 map-server 10.255.10.10 key SDA-LISP-KEY, ipv4 map-resolver 10.255.10.10, ipv4 itr и ipv4 etr.',
      hint: 'router lisp → eid-table vrf CAMPUS-VN instance-id 4099 → database-mapping 10.40.0.0/24 locator-set RLOC_FABRIC → ipv4 map-server / map-resolver / itr / etr.',
      accept: [
        {
          type: 'sda.lisp',
          device: 'edge1',
          instanceId: 4099,
          mapServerIp: '10.255.10.10',
          databasePrefix: '10.40.0.0/24',
          requireItrEtr: true,
        },
      ],
    },
    {
      id: 'sda-trustsec',
      instruction:
        'Включите микросегментацию TrustSec: cts role-based enforcement, привязки SGT (10.40.0.0/24 → SGT 10, 10.50.0.0/24 → SGT 20), политику запрета from 20 to 10 DENY-IOT-TO-CORP и статический тег SGT 10 trusted на GigabitEthernet0/1.',
      hint: 'cts role-based enforcement → cts role-based sgt-map ... → cts role-based permissions from 20 to 10 DENY-IOT-TO-CORP → int Gi0/1 → policy static sgt 10 trusted.',
      accept: [
        {
          type: 'sda.trustsec',
          device: 'edge1',
          requireEnforcement: true,
          sgtMappings: [{ prefix: '10.40.0.0/24', sgt: 10 }, { prefix: '10.50.0.0/24', sgt: 20 }],
          policyFromSgt: 20,
          policyToSgt: 10,
          policyAction: 'deny',
          staticSgtIf: 'GigabitEthernet0/1',
          staticSgtId: 10,
        },
      ],
    },
    {
      id: 'save-sda',
      instruction: 'Сохраните конфигурацию SD-Access в NVRAM (проверьте show lisp site, show cts role-based sgt-map all и show cts role-based permissions).',
      hint: 'end → copy running-config startup-config',
      accept: [{ type: 'config.saved', device: 'edge1' }],
    },
  ],
  goals: [
    {
      type: 'sda.lisp',
      device: 'edge1',
      instanceId: 4099,
      mapServerIp: '10.255.10.10',
      databasePrefix: '10.40.0.0/24',
      requireItrEtr: true,
    },
    {
      type: 'sda.trustsec',
      device: 'edge1',
      requireEnforcement: true,
      sgtMappings: [{ prefix: '10.40.0.0/24', sgt: 10 }, { prefix: '10.50.0.0/24', sgt: 20 }],
      policyFromSgt: 20,
      policyToSgt: 10,
      policyAction: 'deny',
      staticSgtIf: 'GigabitEthernet0/1',
      staticSgtId: 10,
    },
    { type: 'config.saved', device: 'edge1' },
  ],
  successMessage:
    'Локальная конфигурация LISP (ITR/ETR) и матрица TrustSec SGT на Fabric Edge сохранены.',
  nextScenarioId: 'arch-sdwan-aar-macsec-wan',
};

export const archSdWanAarMacsecScenario: Scenario = {
  id: 'arch-sdwan-aar-macsec-wan',
  title: 'SD-WAN (cEdge, AAR) и шифрование WAN (GETVPN + MACsec 802.1AE)',
  brief: 'cEdge system IP 10.255.20.1, site 101, vBond 198.51.100.1. AAR VOICE-SLA 100 мс/20 мс/1%, MPLS на Gi0/0. GETVPN-MPLS с 198.51.100.20 и crypto map на Gi0/0, MACsec network-link на Te0/1. wr.',
  description:
    'На cEdge задайте адрес vBond 198.51.100.1, настройте AAR с порогами SLA 100 мс задержки, 20 мс джиттера и 1% потерь, а также локальные параметры GETVPN и MACsec WAN. vBond помогает зарегистрировать cEdge, vManage управляет конфигурацией, vSmart распространяет маршруты и политики. В топологии представлен адрес vBond. Службы контроллеров находятся за пределами стенда.',
  vendor: 'cisco-ios',
  concepts: ['Cisco SD-WAN', 'vBond/vSmart/vManage', 'Application-Aware Routing', 'GETVPN (GDOI)', 'MACsec WAN 802.1AE'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'cedge1',
    devices: {
      cedge1: {
        id: 'cedge1',
        hostname: 'CEDGE-HQ-1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        interfaces: {
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            description: 'WAN-MPLS-Transport',
            ipv4: { address: '198.51.100.2', prefix: 30, mask: '255.255.255.252' },
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'WAN-Biz-Internet',
            ipv4: { address: '203.0.113.2', prefix: 30, mask: '255.255.255.252' },
          },
          'TenGigabitEthernet0/1': {
            name: 'TenGigabitEthernet0/1',
            adminUp: true,
            description: 'DCI-10G-MACsec-WAN',
            ipv4: { address: '172.20.0.1', prefix: 30, mask: '255.255.255.252' },
          },
        },
        routes: [],
      },
      vbond1: {
        id: 'vbond1',
        hostname: 'SDWAN-CTRL-CLOUD',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        interfaces: {
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            ipv4: { address: '198.51.100.1', prefix: 30, mask: '255.255.255.252' },
          },
        },
        routes: [],
      },
    },
    links: [{ a: 'cedge1', aIf: 'GigabitEthernet0/0', b: 'vbond1', bIf: 'GigabitEthernet0/0', up: true }],
  },
  steps: [
    {
      id: 'sdwan-control-aar',
      instruction:
        'Настройте SD-WAN идентичность в system (system-ip 10.255.20.1, site-id 101, organization-name NETOPS-ENT, vbond 198.51.100.1), создайте в sdwan sla-class VOICE-SLA (latency 100 jitter 20 loss 1) и app-route-policy CORP-AAR (preferred-color mpls, backup-color biz-internet), и задайте tunnel-interface color mpls на GigabitEthernet0/0.',
      hint: 'system → system-ip/site-id/organization-name/vbond → exit → sdwan → sla-class VOICE-SLA latency 100 jitter 20 loss 1 → app-route-policy CORP-AAR sla-class VOICE-SLA preferred-color mpls backup-color biz-internet → int Gi0/0 → tunnel-interface color mpls.',
      accept: [
        {
          type: 'sdwan.control',
          device: 'cedge1',
          systemIp: '10.255.20.1',
          siteId: 101,
          vbond: '198.51.100.1',
          slaClassName: 'VOICE-SLA',
          slaThresholds: { latency: 100, jitter: 20, loss: 1 },
          appRouteColor: 'mpls',
          tunnelIfName: 'GigabitEthernet0/0',
        },
      ],
    },
    {
      id: 'wan-getvpn-macsec',
      instruction:
        'Защитите WAN-каналы: создайте GETVPN-группу crypto gdoi group GETVPN-MPLS (identity number 6501, server address ipv4 198.51.100.20), примените crypto map GETVPN-MAP на GigabitEthernet0/0 и включите аппаратное шифрование macsec network-link на TenGigabitEthernet0/1.',
      hint: 'crypto gdoi group GETVPN-MPLS → identity number 6501 → server address ipv4 198.51.100.20 → int Gi0/0 → crypto map GETVPN-MAP → int Te0/1 → macsec network-link.',
      accept: [
        {
          type: 'wan.crypto',
          device: 'cedge1',
          gdoiGroup: 'GETVPN-MPLS',
          gdoiServerIp: '198.51.100.20',
          cryptoMapIf: 'GigabitEthernet0/0',
          macsecWanIf: 'TenGigabitEthernet0/1',
        },
      ],
    },
    {
      id: 'save-sdwan',
      instruction: 'Сохраните конфигурацию cEdge в NVRAM (проверьте show sdwan control connections, show sdwan policy app-route, show crypto gdoi и show macsec interface).',
      hint: 'end → copy running-config startup-config',
      accept: [{ type: 'config.saved', device: 'cedge1' }],
    },
  ],
  goals: [
    {
      type: 'sdwan.control',
      device: 'cedge1',
      systemIp: '10.255.20.1',
      siteId: 101,
      vbond: '198.51.100.1',
      slaClassName: 'VOICE-SLA',
      slaThresholds: { latency: 100, jitter: 20, loss: 1 },
      appRouteColor: 'mpls',
      tunnelIfName: 'GigabitEthernet0/0',
    },
    {
      type: 'wan.crypto',
      device: 'cedge1',
      gdoiGroup: 'GETVPN-MPLS',
      gdoiServerIp: '198.51.100.20',
      cryptoMapIf: 'GigabitEthernet0/0',
      macsecWanIf: 'TenGigabitEthernet0/1',
    },
    { type: 'config.saved', device: 'cedge1' },
  ],
  successMessage:
    'Локальные настройки cEdge, AAR, GETVPN и MACsec сохранены.',
  nextScenarioId: 'arch-netdevops-yang-telemetry',
};

export const archNetDevOpsYangTelemetryScenario: Scenario = {
  id: 'arch-netdevops-yang-telemetry',
  title: 'Промышленная автоматизация NetDevOps: NETCONF/RESTCONF/YANG и Telemetry',
  brief: 'NETCONF/YANG, RESTCONF/HTTPS. Подписка 101 YANG-Push (XPath статистики интерфейсов, KV-GPB): 10.255.30.50:57500, gRPC, период 500 csec. Архив flash:iac-backup, maximum 10. wr.',
  description:
    'Включите на устройстве NETCONF/YANG и RESTCONF поверх HTTPS, настройте подписку YANG-Push с периодом 500 сотых секунды на коллектор 10.255.30.50:57500 и архив до 10 копий. Коллектор и пайплайн Infrastructure as Code (NetBox → Jinja2 → Batfish → Ansible/Nornir) находятся за пределами стенда.',
  vendor: 'cisco-ios',
  concepts: ['NETCONF', 'RESTCONF', 'YANG Models', 'Streaming Telemetry (gRPC)', 'IaC / NetDevOps', 'Config Rollback'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'core1',
    devices: {
      core1: {
        id: 'core1',
        hostname: 'CORE-IAC-1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        interfaces: {
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            description: 'Mgmt-to-NetDevOps-Pipeline',
            ipv4: { address: '10.255.30.1', prefix: 24, mask: '255.255.255.0' },
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'Fabric-Uplink-Monitored',
            ipv4: { address: '172.30.0.1', prefix: 30, mask: '255.255.255.252' },
          },
        },
        routes: [],
      },
      collector: {
        id: 'collector',
        hostname: 'NETBOX-NORNIR-GRPC',
        vendor: 'linux-host',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        vlans: { 1: { id: 1, name: 'default', active: true } },
        interfaces: {
          'Ethernet0/0': {
            name: 'Ethernet0/0',
            adminUp: true,
            ipv4: { address: '10.255.30.50', prefix: 24, mask: '255.255.255.0' },
          },
        },
        routes: [],
      },
    },
    links: [{ a: 'core1', aIf: 'GigabitEthernet0/0', b: 'collector', bIf: 'Ethernet0/0', up: true }],
  },
  steps: [
    {
      id: 'netconf-restconf',
      instruction:
        'Включите программные API на базе YANG-моделей: netconf-yang, restconf и ip http secure-server.',
      hint: 'enable → configure terminal → netconf-yang → restconf → ip http secure-server.',
      accept: [
        {
          type: 'netdevops.programmability',
          device: 'core1',
          requireNetconf: true,
          requireRestconf: true,
          requireHttps: true,
        },
      ],
    },
    {
      id: 'mdt-grpc-archive',
      instruction:
        'Настройте Streaming Telemetry (telemetry ietf subscription 101: encode-kvgpb, filter xpath /interfaces-ios-xe-oper:interfaces/interface/statistics, stream yang-push, update-policy periodic 500, receiver ip address 10.255.30.50 57500 protocol grpc-tcp) и архив отката IaC (archive → path flash:iac-backup, maximum 10).',
      hint: 'telemetry ietf subscription 101 → encoding encode-kvgpb → filter xpath ... → stream yang-push → update-policy periodic 500 → receiver ip address 10.255.30.50 57500 protocol grpc-tcp → exit → archive → path flash:iac-backup → maximum 10.',
      accept: [
        {
          type: 'netdevops.programmability',
          device: 'core1',
          requireNetconf: true,
          requireRestconf: true,
          requireHttps: true,
          subscriptionId: 101,
          receiverIp: '10.255.30.50',
          receiverPort: 57500,
          periodCsec: 500,
          requireArchive: true,
          archiveMax: 10,
        },
      ],
    },
    {
      id: 'save-netdevops',
      instruction: 'Сохраните конфигурацию в startup-config (проверьте show netconf-yang datastores, show telemetry ietf subscription all и show archive).',
      hint: 'end → copy running-config startup-config',
      accept: [{ type: 'config.saved', device: 'core1' }],
    },
  ],
  goals: [
    {
      type: 'netdevops.programmability',
      device: 'core1',
      requireNetconf: true,
      requireRestconf: true,
      requireHttps: true,
      subscriptionId: 101,
      receiverIp: '10.255.30.50',
      receiverPort: 57500,
      periodCsec: 500,
      requireArchive: true,
      archiveMax: 10,
    },
    { type: 'config.saved', device: 'core1' },
  ],
  successMessage:
    'Локальные настройки NETCONF/RESTCONF, подписки gRPC и архива сохранены.',
  nextScenarioId: 'architect-enterprise-capstone',
};
