import { Scenario } from '../engine/types';

/**
 * Этап 3 — Уровень 6: CCIE / Distinguished Engineer (Service Provider, IPv6, Zero-Downtime Core & War-Room)
 * 4 экспертных сценария:
 * 8.1 — Бесшовное переключение ядра (VRRP Preempt + Object Tracking + BFD + OSPF NSF + SSO)
 * 8.2 — Провайдерское ядро MPLS L3VPN и Segment Routing (LDP + SR-MPLS + MP-BGP VPNv4)
 * 8.3 — IPv6 Dual-Stack, OSPFv3, Prefix-List и BGP Route-Policy (Traffic Engineering)
 * 8.4 — Аварийный War-Room (CCIE Troubleshooting: 4 скрытых сбоя в продакшене)
 */

export const ccieZeroDowntimeVrrpBfdScenario: Scenario = {
  id: 'ccie-zero-downtime-vrrp-bfd',
  title: 'Локальная настройка отказоустойчивости ядра: VRRP Preempt, BFD и NSF/SSO',
  brief: 'Vlan100: VRRP 10, VIP 10.100.0.1, priority 150, preempt, track 1 Gi0/0. Gi0/0: BFD 50/50/3. OSPF BFD all-interfaces и NSF Cisco, redundancy SSO. wr.',
  description:
    'Подготовьте узел ядра CORE-HA-1 к отказу аплинка. Стенд оценивает локальную конфигурацию CORE-HA-1: настройте Object Tracking аплинка Gi0/0, VRRP v3 на Vlan100 с priority 150, preempt и track-decrement, BFD с интервалами передачи и приёма 50 мс и множителем 3 на Gi0/0, OSPF bfd all-interfaces + nsf cisco и redundancy mode sso.',
  vendor: 'cisco-ios',
  concepts: ['VRRP Preempt', 'Object Tracking', 'BFD Sub-Second', 'OSPF NSF', 'SSO Redundancy', 'Core High Availability'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'core1',
    devices: {
      core1: {
        id: 'core1',
        hostname: 'CORE-HA-1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: {
          1: { id: 1, name: 'default', active: true },
          100: { id: 100, name: 'PROD_CORE_GW', active: true },
        },
        ospf: {
          processId: 1,
          routerId: '10.255.0.1',
          networks: [
            { network: '172.16.0.0', wildcard: '0.0.0.3', area: 0 },
            { network: '10.100.0.0', wildcard: '0.0.0.255', area: 0 },
          ],
          passiveInterfaces: ['Vlan100'],
        },
        interfaces: {
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            description: 'Core-Uplink-to-SPINE-WAN',
            ipv4: { address: '172.16.0.1', prefix: 30, mask: '255.255.255.252' },
          },
          Vlan100: {
            name: 'Vlan100',
            adminUp: true,
            description: 'Production-SVI-Gateway',
            ipv4: { address: '10.100.0.2', prefix: 24, mask: '255.255.255.0' },
          },
        },
        routes: [],
      },
      core2: {
        id: 'core2',
        hostname: 'CORE-HA-2',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: {
          1: { id: 1, name: 'default', active: true },
          100: { id: 100, name: 'PROD_CORE_GW', active: true },
        },
        interfaces: {
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            ipv4: { address: '172.16.0.2', prefix: 30, mask: '255.255.255.252' },
          },
          Vlan100: {
            name: 'Vlan100',
            adminUp: true,
            ipv4: { address: '10.100.0.3', prefix: 24, mask: '255.255.255.0' },
          },
        },
        routes: [],
      },
    },
    links: [{ a: 'core1', aIf: 'GigabitEthernet0/0', b: 'core2', bIf: 'GigabitEthernet0/0', up: true }],
  },
  steps: [
    {
      id: 'ha-vrrp-track',
      instruction:
        'Создайте трекер аплинка track 1 interface GigabitEthernet0/0 line-protocol и настройте VRRP #10 на Vlan100 (vip 10.100.0.1, priority 150, preempt, track 1 decrement 40).',
      hint: 'track 1 interface GigabitEthernet0/0 line-protocol → int Vlan100 → vrrp 10 ip 10.100.0.1 → vrrp 10 priority 150 → vrrp 10 preempt → vrrp 10 track 1 decrement 40.',
      accept: [
        {
          type: 'vrrp.group',
          device: 'core1',
          ifName: 'Vlan100',
          group: 10,
          vip: '10.100.0.1',
          minPriority: 150,
          preempt: true,
          trackObject: 1,
        },
      ],
    },
    {
      id: 'ha-bfd-nsf-sso',
      instruction:
        'Настройте субсекундную сходимость и бесшовное переключение супервизоров: bfd interval 50 min_rx 50 multiplier 3 на GigabitEthernet0/0, bfd all-interfaces и nsf cisco в router ospf 1, а также redundancy → mode sso.',
      hint: 'int Gi0/0 → bfd interval 50 min_rx 50 multiplier 3 → router ospf 1 → bfd all-interfaces → nsf cisco → exit → redundancy → mode sso.',
      accept: [
        {
          type: 'ha.bfdNsf',
          device: 'core1',
          bfdIfName: 'GigabitEthernet0/0',
          bfdTimers: { interval: 50, minRx: 50, multiplier: 3 },
          requireOspfBfd: true,
          requireOspfNsf: true,
          requireSso: true,
        },
      ],
    },
    {
      id: 'ha-save',
      instruction: 'Сохраните конфигурацию в NVRAM (проверьте show vrrp brief, show track, show bfd neighbors и show redundancy).',
      hint: 'end → copy running-config startup-config',
      accept: [{ type: 'config.saved', device: 'core1' }],
    },
  ],
  goals: [
    {
      type: 'vrrp.group',
      device: 'core1',
      ifName: 'Vlan100',
      group: 10,
      vip: '10.100.0.1',
      minPriority: 150,
      preempt: true,
      trackObject: 1,
    },
    {
      type: 'ha.bfdNsf',
      device: 'core1',
      bfdIfName: 'GigabitEthernet0/0',
      bfdTimers: { interval: 50, minRx: 50, multiplier: 3 },
      requireOspfBfd: true,
      requireOspfNsf: true,
      requireSso: true,
    },
    { type: 'config.saved', device: 'core1' },
  ],
  successMessage:
    'На CORE-HA-1 настроены VRRP с отслеживанием аплинка, BFD 50/50/3, OSPF NSF и SSO.',
  nextScenarioId: 'ccie-sp-mpls-l3vpn-sr',
};

export const ccieSpMplsL3vpnSrScenario: Scenario = {
  id: 'ccie-sp-mpls-l3vpn-sr',
  title: 'Провайдерское ядро: MPLS L3VPN и Segment Routing (SR-MPLS)',
  brief: 'PE-1: MPLS на Gi0/0, LDP ID Lo0. CUST-A IPv4 на Gi0/1, RD и RT import/export 65000:101. SRGB 16000–23999, SID 10.255.0.1/32 index 1. MP-BGP AS65000 VPNv4 с 10.255.0.2, extended community. wr.',
  description:
    'Настройте локальную сторону PE-1: включите MPLS LDP (router-id Loopback0 force, mpls ip на аплинке Gi0/0), разверните Segment Routing (SRGB 16000–23999, Prefix-SID index 1 для 10.255.0.1/32), настройте VRF CUST-A с Route-Targets 65000:101 и задайте соседа MP-BGP VPNv4 PE-2 (10.255.0.2). Достижимость Loopback0 удалённого PE через underlay — внешняя предпосылка.',
  vendor: 'cisco-ios',
  concepts: ['MPLS LDP', 'Segment Routing (SR-MPLS)', 'MPLS L3VPN', 'MP-BGP VPNv4', 'Route-Target'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'pe1',
    devices: {
      pe1: {
        id: 'pe1',
        hostname: 'SP-PE-1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        interfaces: {
          Loopback0: {
            name: 'Loopback0',
            adminUp: true,
            description: 'MPLS-LDP-and-SR-Node-SID',
            ipv4: { address: '10.255.0.1', prefix: 32, mask: '255.255.255.255' },
          },
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            description: 'Core-P-Link-to-PE2',
            ipv4: { address: '172.16.1.1', prefix: 30, mask: '255.255.255.252' },
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'Customer-A-CE-Link',
            ipv4: { address: '10.101.0.1', prefix: 30, mask: '255.255.255.252' },
          },
        },
        routes: [],
      },
      pe2: {
        id: 'pe2',
        hostname: 'SP-PE-2',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        interfaces: {
          Loopback0: {
            name: 'Loopback0',
            adminUp: true,
            ipv4: { address: '10.255.0.2', prefix: 32, mask: '255.255.255.255' },
          },
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            ipv4: { address: '172.16.1.2', prefix: 30, mask: '255.255.255.252' },
          },
        },
        routes: [],
      },
    },
    links: [{ a: 'pe1', aIf: 'GigabitEthernet0/0', b: 'pe2', bIf: 'GigabitEthernet0/0', up: true }],
  },
  steps: [
    {
      id: 'sp-vrf-rt',
      instruction:
        'Создайте клиентский VRF CUST-A (rd 65000:101, address-family ipv4, route-target export 65000:101, route-target import 65000:101) и привяжите vrf forwarding CUST-A к GigabitEthernet0/1.',
      hint: 'vrf definition CUST-A → rd 65000:101 → address-family ipv4 → route-target export 65000:101 → route-target import 65000:101 → int Gi0/1 → vrf forwarding CUST-A.',
      accept: [
        {
          type: 'vrf.configured',
          device: 'pe1',
          vrfName: 'CUST-A',
          rd: '65000:101',
          requireAfIpv4: true,
          ifName: 'GigabitEthernet0/1',
        },
      ],
    },
    {
      id: 'sp-mpls-sr-vpnv4',
      instruction:
        'Настройте MPLS, Segment Routing и VPNv4 на PE-1: mpls ip, mpls ldp router-id Loopback0 force, mpls ip на GigabitEthernet0/0, segment-routing mpls (global-block 16000 23999, prefix-sid 10.255.0.1/32 index 1) и MP-BGP VPNv4 в router bgp 65000 с соседом 10.255.0.2 (address-family vpnv4 → neighbor 10.255.0.2 activate + send-community extended).',
      hint: 'mpls ip → mpls ldp router-id Loopback0 force → int Gi0/0 → mpls ip → segment-routing mpls → global-block 16000 23999 → prefix-sid 10.255.0.1/32 index 1 → router bgp 65000 → neighbor 10.255.0.2 remote-as 65000 → address-family vpnv4 → neighbor 10.255.0.2 activate → send-community extended.',
      accept: [
        {
          type: 'bgp.configured',
          device: 'pe1',
          asn: 65000,
          neighborIp: '10.255.0.2',
          remoteAs: 65000,
        },
        {
          type: 'sp.mplsSr',
          device: 'pe1',
          mplsIfName: 'GigabitEthernet0/0',
          ldpRouterIdIf: 'Loopback0',
          requireSrgb: true,
          srgb: { min: 16000, max: 23999 },
          requirePrefixSid: true,
          prefixSid: { prefix: '10.255.0.1/32', index: 1 },
          requireVpnv4Af: true,
          vrfRtName: 'CUST-A',
          vrfRouteTarget: '65000:101',
        },
      ],
    },
    {
      id: 'sp-save',
      instruction: 'Сохраните конфигурацию PE-1 (проверьте show mpls ldp neighbor, show segment-routing mpls lb и show bgp vpnv4 unicast all summary).',
      hint: 'end → copy running-config startup-config',
      accept: [{ type: 'config.saved', device: 'pe1' }],
    },
  ],
  goals: [
    {
      type: 'vrf.configured',
      device: 'pe1',
      vrfName: 'CUST-A',
      rd: '65000:101',
      requireAfIpv4: true,
      ifName: 'GigabitEthernet0/1',
    },
    {
      type: 'bgp.configured',
      device: 'pe1',
      asn: 65000,
      neighborIp: '10.255.0.2',
      remoteAs: 65000,
    },
    {
      type: 'sp.mplsSr',
      device: 'pe1',
      mplsIfName: 'GigabitEthernet0/0',
      ldpRouterIdIf: 'Loopback0',
      requireSrgb: true,
      srgb: { min: 16000, max: 23999 },
      requirePrefixSid: true,
      prefixSid: { prefix: '10.255.0.1/32', index: 1 },
      requireVpnv4Af: true,
      vrfRtName: 'CUST-A',
      vrfRouteTarget: '65000:101',
    },
    { type: 'config.saved', device: 'pe1' },
  ],
  successMessage:
    'На PE-1 сохранены параметры MPLS LDP, SR-MPLS, VRF CUST-A и MP-BGP VPNv4.',
  nextScenarioId: 'ccie-ipv6-dualstack-ospfv3-bgp',
};

export const ccieIpv6DualStackOspfv3BgpScenario: Scenario = {
  id: 'ccie-ipv6-dualstack-ospfv3-bgp',
  title: 'IPv6 Dual-Stack, OSPFv3 и BGP Traffic Engineering (Prefix-List / Route-Map)',
  brief: 'IPv6 и OSPFv3 1 area 0, ID 1.1.1.1: Lo0 2001:db8:ffff::1/128, Gi0/0 2001:db8:10::1/64. BGP 65010 ↔ 198.51.100.2 AS64500, ISP-PRIMARY in через EDGE-OUT: только 10.10.0.0/16, local-pref 200. wr.',
  description:
    'На EDGE-DUAL-1 настройте IPv6 и OSPFv3 area 0: Loopback0 объявляется в OSPFv3, Gi0/0 смотрит в сторону CORE-V6. Gi0/1 связывает узел с ISP AS 64500. На входе от ISP разрешите только маршрут 10.10.0.0/16 с local-preference 200. Остальные префиксы должны отклоняться неявным запретом route-map.',
  vendor: 'cisco-ios',
  concepts: ['IPv6 Dual-Stack', 'OSPFv3', 'Prefix-List', 'Route-Map', 'BGP Local-Preference', 'Traffic Engineering'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'edge1',
    devices: {
      edge1: {
        id: 'edge1',
        hostname: 'EDGE-DUAL-1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        interfaces: {
          Loopback0: {
            name: 'Loopback0',
            adminUp: true,
            description: 'DualStack-Loopback',
            ipv4: { address: '10.255.10.1', prefix: 32, mask: '255.255.255.255' },
          },
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            description: 'Core-OSPFv3-Link',
            ipv4: { address: '10.20.0.1', prefix: 30, mask: '255.255.255.252' },
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'eBGP-ISP-Primary',
            ipv4: { address: '198.51.100.1', prefix: 30, mask: '255.255.255.252' },
          },
        },
        routes: [],
      },
      corev6: {
        id: 'corev6',
        hostname: 'CORE-V6',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        interfaces: {
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            ipv4: { address: '10.20.0.2', prefix: 30, mask: '255.255.255.252' },
            ipv6Address: '2001:db8:10::2/64',
            ipv6OspfArea: { processId: 1, area: 0 },
          },
        },
        ipv6Policy: {
          unicastRouting: true,
          ospfv3: { processId: 1, routerId: '2.2.2.2' },
          prefixLists: {},
          routeMaps: {},
        },
        routes: [],
      },
      isp1: {
        id: 'isp1',
        hostname: 'ISP-TIER1-GW',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        interfaces: {
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            ipv4: { address: '198.51.100.2', prefix: 30, mask: '255.255.255.252' },
          },
        },
        routes: [],
      },
    },
    links: [
      { a: 'edge1', aIf: 'GigabitEthernet0/0', b: 'corev6', bIf: 'GigabitEthernet0/0', up: true },
      { a: 'edge1', aIf: 'GigabitEthernet0/1', b: 'isp1', bIf: 'GigabitEthernet0/1', up: true },
    ],
  },
  steps: [
    {
      id: 'v6-ospfv3',
      instruction:
        'Включите ipv6 unicast-routing, запустите ipv6 router ospf 1 (router-id 1.1.1.1), задайте IPv6-адреса и OSPFv3 area 0 на Loopback0 (2001:db8:ffff::1/128) и GigabitEthernet0/0 (2001:db8:10::1/64).',
      hint: 'ipv6 unicast-routing → ipv6 router ospf 1 → router-id 1.1.1.1 → int Lo0 → ipv6 address 2001:db8:ffff::1/128 → ipv6 ospf 1 area 0 → int Gi0/0 → ipv6 address 2001:db8:10::1/64 → ipv6 ospf 1 area 0.',
      accept: [
        {
          type: 'ipv6.ospfv3',
          device: 'edge1',
          requireUnicastRouting: true,
          processId: 1,
          routerId: '1.1.1.1',
          ifName: 'Loopback0',
          ipv6Address: '2001:db8:ffff::1/128',
          area: 0,
        },
        {
          type: 'ipv6.ospfv3',
          device: 'edge1',
          requireUnicastRouting: true,
          ifName: 'GigabitEthernet0/0',
          ipv6Address: '2001:db8:10::1/64',
          area: 0,
        },
      ],
    },
    {
      id: 'bgp-policy',
      instruction:
        'На входе от ISP разрешите только 10.10.0.0/16. Создайте ip prefix-list EDGE-OUT seq 10 permit 10.10.0.0/16, route-map ISP-PRIMARY permit 10 (match ip address prefix-list EDGE-OUT, set local-preference 200), затем в router bgp 65010 поднимите соседа 198.51.100.2 (AS 64500) и примените neighbor 198.51.100.2 route-map ISP-PRIMARY in.',
      hint: 'ip prefix-list EDGE-OUT seq 10 permit 10.10.0.0/16 → route-map ISP-PRIMARY permit 10 → match ip address prefix-list EDGE-OUT → set local-preference 200 → router bgp 65010 → neighbor 198.51.100.2 remote-as 64500 → neighbor 198.51.100.2 route-map ISP-PRIMARY in.',
      accept: [
        {
          type: 'bgp.configured',
          device: 'edge1',
          asn: 65010,
          neighborIp: '198.51.100.2',
          remoteAs: 64500,
        },
        {
          type: 'bgp.routePolicy',
          device: 'edge1',
          prefixListName: 'EDGE-OUT',
          permittedPrefix: '10.10.0.0/16',
          routeMapName: 'ISP-PRIMARY',
          minLocalPref: 200,
          neighborIp: '198.51.100.2',
          direction: 'in',
        },
      ],
    },
    {
      id: 'v6-save',
      instruction: 'Сохраните конфигурацию в NVRAM (проверьте show ipv6 interface brief, show ipv6 ospf neighbor, show ip prefix-list и show route-map).',
      hint: 'end → copy running-config startup-config',
      accept: [{ type: 'config.saved', device: 'edge1' }],
    },
  ],
  goals: [
    {
      type: 'ipv6.ospfv3',
      device: 'edge1',
      requireUnicastRouting: true,
      processId: 1,
      routerId: '1.1.1.1',
      ifName: 'Loopback0',
      ipv6Address: '2001:db8:ffff::1/128',
      area: 0,
    },
    {
      type: 'ipv6.ospfv3',
      device: 'edge1',
      requireUnicastRouting: true,
      ifName: 'GigabitEthernet0/0',
      ipv6Address: '2001:db8:10::1/64',
      area: 0,
    },
    {
      type: 'bgp.configured',
      device: 'edge1',
      asn: 65010,
      neighborIp: '198.51.100.2',
      remoteAs: 64500,
    },
    {
      type: 'bgp.routePolicy',
      device: 'edge1',
      prefixListName: 'EDGE-OUT',
      permittedPrefix: '10.10.0.0/16',
      routeMapName: 'ISP-PRIMARY',
      minLocalPref: 200,
      neighborIp: '198.51.100.2',
      direction: 'in',
    },
    { type: 'config.saved', device: 'edge1' },
  ],
  successMessage:
    'Настройки IPv6/OSPFv3 и входящая BGP-политика для 10.10.0.0/16 с local-preference 200 сохранены.',
  nextScenarioId: 'ccie-warroom-incident-triage',
};

export const ccieWarRoomIncidentTriageScenario: Scenario = {
  id: 'ccie-warroom-incident-triage',
  title: 'Аварийный War-Room (CCIE): Устранение 4 сбоев в продакшене',
  brief: 'Vlan200: VRRP 20 VIP 10.200.0.1, priority 150/preempt, track 10 Gi0/0 decrement 40; IPv6 2001:db8:200::1/64 + routing. Gi0/0 BFD 50/50/3, OSPF BFD/NSF, SSO. PROD-NET/TO-ISP in от 203.0.113.2, local-pref 250. wr.',
  description:
    'Восстановите локальную конфигурацию CORE-PROD-1 после ночного обновления. Диагностируйте четыре сбоя: (1) шлюз VRRP #20 потерял приоритет и preempt без трекинга аплинка, (2) на ядре OSPF отключены BFD и NSF, (3) не применена BGP Route-Policy TO-ISP с высоким Local-Preference 250, (4) остановлена маршрутизация IPv6 на Vlan200. Сохраните исправления на CORE-PROD-1.',
  vendor: 'cisco-ios',
  concepts: ['CCIE War-Room', 'Incident Troubleshooting', 'VRRP Failover', 'BFD/NSF', 'BGP Policy', 'IPv6 Recovery'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'prod1',
    devices: {
      prod1: {
        id: 'prod1',
        hostname: 'CORE-PROD-1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: {
          1: { id: 1, name: 'default', active: true },
          200: { id: 200, name: 'CRITICAL_BILLING', active: true },
        },
        ospf: {
          processId: 1,
          routerId: '10.200.255.1',
          networks: [{ network: '172.20.0.0', wildcard: '0.0.0.3', area: 0 }],
          passiveInterfaces: ['Vlan200'],
        },
        bgp: {
          asn: 65200,
          neighbors: [{ ip: '203.0.113.2', remoteAs: 64510 }],
          vrfFamilies: {},
        },
        interfaces: {
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            description: 'Primary-Core-ISP-Uplink',
            ipv4: { address: '203.0.113.1', prefix: 30, mask: '255.255.255.252' },
          },
          Vlan200: {
            name: 'Vlan200',
            adminUp: true,
            description: 'Billing-Critical-SVI',
            ipv4: { address: '10.200.0.2', prefix: 24, mask: '255.255.255.0' },
            vrrp: {
              20: { group: 20, vip: '10.200.0.1', priority: 90, preempt: false },
            },
          },
        },
        routes: [],
      },
      isp_prod: {
        id: 'isp_prod',
        hostname: 'ISP-PROD-EDGE',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        interfaces: {
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            ipv4: { address: '203.0.113.2', prefix: 30, mask: '255.255.255.252' },
          },
        },
        routes: [],
      },
    },
    links: [{ a: 'prod1', aIf: 'GigabitEthernet0/0', b: 'isp_prod', bIf: 'GigabitEthernet0/0', up: true }],
  },
  steps: [
    {
      id: 'wr-fix-vrrp',
      instruction:
        'Инцидент #1 (VRRP): создайте track 10 interface GigabitEthernet0/0 line-protocol, поднимите на Vlan200 приоритет VRRP #20 до 150, включите preempt и привяжите track 10 decrement 40.',
      hint: 'track 10 interface GigabitEthernet0/0 line-protocol → int Vlan200 → vrrp 20 priority 150 → vrrp 20 preempt → vrrp 20 track 10 decrement 40.',
      accept: [
        {
          type: 'vrrp.group',
          device: 'prod1',
          ifName: 'Vlan200',
          group: 20,
          vip: '10.200.0.1',
          minPriority: 150,
          preempt: true,
          trackObject: 10,
          trackDecrement: 40,
        },
      ],
    },
    {
      id: 'wr-fix-bfd-nsf',
      instruction:
        'Инцидент #2 (Core HA): включите BFD (50/50/3) на GigabitEthernet0/0, активируйте bfd all-interfaces и nsf cisco в router ospf 1 и режим redundancy → mode sso.',
      hint: 'int Gi0/0 → bfd interval 50 min_rx 50 multiplier 3 → router ospf 1 → bfd all-interfaces → nsf cisco → exit → redundancy → mode sso.',
      accept: [
        {
          type: 'ha.bfdNsf',
          device: 'prod1',
          bfdIfName: 'GigabitEthernet0/0',
          bfdTimers: { interval: 50, minRx: 50, multiplier: 3 },
          requireOspfBfd: true,
          requireOspfNsf: true,
          requireSso: true,
        },
      ],
    },
    {
      id: 'wr-fix-bgp-policy',
      instruction:
        'Инцидент #3 (BGP Policy): создайте ip prefix-list PROD-NET seq 10 permit 10.200.0.0/24, route-map TO-ISP permit 10 (match ip address prefix-list PROD-NET, set local-preference 250) и примените к соседу 203.0.113.2 на вход (in).',
      hint: 'ip prefix-list PROD-NET seq 10 permit 10.200.0.0/24 → route-map TO-ISP permit 10 → match ip address prefix-list PROD-NET → set local-preference 250 → router bgp 65200 → neighbor 203.0.113.2 route-map TO-ISP in.',
      accept: [
        {
          type: 'bgp.routePolicy',
          device: 'prod1',
          prefixListName: 'PROD-NET',
          routeMapName: 'TO-ISP',
          minLocalPref: 250,
          neighborIp: '203.0.113.2',
          direction: 'in',
        },
      ],
    },
    {
      id: 'wr-fix-ipv6-save',
      instruction:
        'Инцидент #4 (IPv6 & NVRAM): включите ipv6 unicast-routing, назначьте 2001:db8:200::1/64 на Vlan200 и сохраните исправленную конфигурацию в startup-config.',
      hint: 'ipv6 unicast-routing → int Vlan200 → ipv6 address 2001:db8:200::1/64 → end → copy running-config startup-config.',
      accept: [
        {
          type: 'ipv6.ospfv3',
          device: 'prod1',
          requireUnicastRouting: true,
          ifName: 'Vlan200',
          ipv6Address: '2001:db8:200::1/64',
        },
        { type: 'config.saved', device: 'prod1' },
      ],
    },
  ],
  goals: [
    {
      type: 'vrrp.group',
      device: 'prod1',
      ifName: 'Vlan200',
      group: 20,
      vip: '10.200.0.1',
      minPriority: 150,
      preempt: true,
      trackObject: 10,
      trackDecrement: 40,
    },
    {
      type: 'ha.bfdNsf',
      device: 'prod1',
      bfdIfName: 'GigabitEthernet0/0',
      bfdTimers: { interval: 50, minRx: 50, multiplier: 3 },
      requireOspfBfd: true,
      requireOspfNsf: true,
      requireSso: true,
    },
    {
      type: 'bgp.routePolicy',
      device: 'prod1',
      prefixListName: 'PROD-NET',
      routeMapName: 'TO-ISP',
      minLocalPref: 250,
      neighborIp: '203.0.113.2',
      direction: 'in',
    },
    {
      type: 'ipv6.ospfv3',
      device: 'prod1',
      requireUnicastRouting: true,
      ifName: 'Vlan200',
      ipv6Address: '2001:db8:200::1/64',
    },
    { type: 'config.saved', device: 'prod1' },
  ],
  successMessage:
    'Настройки VRRP, BFD/NSF/SSO, BGP Route-Policy и IPv6 восстановлены на CORE-PROD-1 и сохранены в NVRAM.',
};
