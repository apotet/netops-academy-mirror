import { Scenario } from '../engine/types';

/**
 * Tier 10 · Диагностика по логам (Live Syslog, terminal monitor & debug)
 * Dedicated log-driven incident triage scenarios with Dynamic Live Logs enabled by default.
 */

export const liveLogCampusTriageScenario: Scenario = {
  id: 'live-log-campus-triage',
  title: 'Слепая диагностика кампуса по логам (terminal monitor + show logging)',
  brief: 'Включите terminal monitor и прочитайте show logging. Создайте VLAN 30 SERVERS, поднимите Fa0/1 access 30. Fa0/24: trunk 10,30, native 99, DHCP Snooping и DAI trust. Включите DHCP Snooping и DAI для VLAN 10,30. wr.',
  description:
    'Динамический режим логов активен! Коммутатор DIST-LOG-1 шлёт системные аварии в буфер. Включите terminal monitor, прочитайте show logging, расшифруйте мнемоники (%CDP-4-NATIVE_VLAN_MISMATCH, %SW_VLAN-4-VLAN_MISSING, %LINK-4-ADMIN_DOWN, %DHCP_SNOOPING-4-ROGUE_OFFER) и устраните локальные сбои. На дальнем конце Fa0/24 уже задана native VLAN 99, а VLAN 10 и 30 разрешены. Это фиксированная внешняя предпосылка. На локальном аплинке нужны обе настройки доверия: DHCP Snooping trust и DAI trust.',
  vendor: 'cisco-ios',
  concepts: ['Live Syslog', 'terminal monitor', 'show logging', 'Log Triage', 'DHCP Snooping'],
  difficulty: 2,
  modesAllowed: ['learn', 'drill', 'task'],
  liveLogsDefault: true,
  initialState: {
    activeDeviceId: 'distlog1',
    devices: {
      distlog1: {
        id: 'distlog1',
        hostname: 'DIST-LOG-1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        vlans: {
          1: { id: 1, name: 'default', active: true },
          10: { id: 10, name: 'OFFICE', active: true },
          99: { id: 99, name: 'NATIVE_UNUSED', active: true },
        },
        routes: [],
        interfaces: {
          'FastEthernet0/24': {
            name: 'FastEthernet0/24',
            adminUp: true,
            description: 'UPLINK-TO-CORE',
            switchport: { mode: 'trunk', trunkAllowed: [10], nativeVlan: 1 },
          },
          'FastEthernet0/1': {
            name: 'FastEthernet0/1',
            adminUp: false,
            description: 'SERVER-ACCESS-PORT',
            switchport: { mode: 'access', accessVlan: 1 },
          },
        },
      },
    },
    links: [],
  },
  steps: [
    {
      id: 'log-campus-monitor',
      instruction:
        'Активируйте вывод живых логов в консоль (terminal monitor) и просмотрите накопленный буфер аварий (show logging), чтобы определить причины сбоя.',
      hint: 'enable -> terminal monitor -> show logging',
      accept: [
        {
          type: 'ops.liveLogs',
          device: 'distlog1',
          requireTerminalMonitor: true,
          requireShowLogging: true,
        },
      ],
    },
    {
      id: 'log-campus-vlan-trunk',
      instruction:
        'По логам %SW_VLAN-4-VLAN_MISSING и %CDP-4-NATIVE_VLAN_MISMATCH создайте VLAN 30 (name SERVERS), выровняйте native VLAN на Fa0/24 с дальним концом (VLAN 99) и добавьте VLAN 30, сохранив VLAN 10. VLAN 99 выделена как неиспользуемая native VLAN: клиентского трафика и управления в ней нет, поэтому её нет в списке allowed. На рабочем линке сверяйте оба конца до смены native VLAN.',
      hint: 'vlan 30 -> name SERVERS -> int Fa0/24 -> switchport trunk native vlan 99 -> switchport trunk allowed vlan add 30',
      accept: [
        { type: 'vlan.exists', device: 'distlog1', vlanId: 30, name: 'SERVERS' },
        { type: 'if.nativeVlan', device: 'distlog1', ifName: 'FastEthernet0/24', vlanId: 99 },
        { type: 'if.trunkAllowed', device: 'distlog1', ifName: 'FastEthernet0/24', vlans: [10, 30] },
      ],
    },
    {
      id: 'log-campus-access-fhs',
      instruction:
        'По логам %LINK-4-ADMIN_DOWN и %DHCP_SNOOPING-4-ROGUE_OFFER переведите FastEthernet0/1 в VLAN 30 + no shutdown, включите ip dhcp snooping + vlan 10,30, ip arp inspection vlan 10,30 и включите на FastEthernet0/24 DHCP Snooping trust (ip dhcp snooping trust) и DAI trust (ip arp inspection trust).',
      hint: 'int Fa0/1 (switchport access vlan 30 + no shutdown) -> ip dhcp snooping -> ip dhcp snooping vlan 10,30 -> ip arp inspection vlan 10,30 -> int Fa0/24 (ip dhcp snooping trust + ip arp inspection trust)',
      accept: [
        { type: 'if.accessVlan', device: 'distlog1', ifName: 'FastEthernet0/1', vlanId: 30 },
        { type: 'if.admin', device: 'distlog1', ifName: 'FastEthernet0/1', up: true },
        {
          type: 'sec.fhsCopp',
          device: 'distlog1',
          requireDhcpSnooping: true,
          snoopingVlans: [10, 30],
          daiVlans: [10, 30],
          trustIf: 'FastEthernet0/24',
        },
      ],
    },
    {
      id: 'log-campus-save',
      instruction: 'Убедитесь, что аварийные логи прекратились, и сохраните конфигурацию в NVRAM (write memory).',
      hint: 'end -> write memory',
      accept: [{ type: 'config.saved', device: 'distlog1' }],
    },
  ],
  goals: [
    {
      type: 'ops.liveLogs',
      device: 'distlog1',
      requireTerminalMonitor: true,
      requireShowLogging: true,
    },
    { type: 'vlan.exists', device: 'distlog1', vlanId: 30, name: 'SERVERS' },
    { type: 'if.nativeVlan', device: 'distlog1', ifName: 'FastEthernet0/24', vlanId: 99 },
    { type: 'if.trunkAllowed', device: 'distlog1', ifName: 'FastEthernet0/24', vlans: [10, 30] },
    { type: 'if.accessVlan', device: 'distlog1', ifName: 'FastEthernet0/1', vlanId: 30 },
    { type: 'if.admin', device: 'distlog1', ifName: 'FastEthernet0/1', up: true },
    {
      type: 'sec.fhsCopp',
      device: 'distlog1',
      requireDhcpSnooping: true,
      snoopingVlans: [10, 30],
      daiVlans: [10, 30],
      trustIf: 'FastEthernet0/24',
    },
    { type: 'config.saved', device: 'distlog1' },
  ],
  successMessage:
    'Отличная работа по логам! Все аварийные syslog-мнемоники устранены, транк, серверный порт и First-Hop Security восстановлены.',
  nextScenarioId: 'live-log-core-bgp-vpn-outage',
};

export const liveLogCoreBgpVpnOutageScenario: Scenario = {
  id: 'live-log-core-bgp-vpn-outage',
  title: 'Авария магистрали в реальном времени: разбор debug и Syslog (OSPF/BFD + BGP)',
  brief: 'terminal monitor + show logging. Gi0/0 BFD 50/50/3; OSPF BFD all-interfaces/NSF, SSO. ISP-MAIN in от 198.51.100.1: NOC-NET, local-pref 220. Если включали debug: undebug all. wr.',
  description:
    'Живой NOC-инцидент на пограничном маршрутизаторе EDGE-NOC-1. Включите terminal monitor, проанализируйте show logging (и при необходимости debug ip ospf adj / debug ip bgp), восстановите настройки BFD 50/50/3, NSF/SSO и BGP Local-Preference 220. Если включали debug, выключите его (undebug all). Сохраните конфигурацию.',
  vendor: 'cisco-ios',
  concepts: ['Live Syslog', 'debug / undebug all', 'BFD & OSPF NSF', 'BGP Route-Policy', 'NOC Triage'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  liveLogsDefault: true,
  initialState: {
    activeDeviceId: 'edgenoc1',
    devices: {
      edgenoc1: {
        id: 'edgenoc1',
        hostname: 'EDGE-NOC-1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        routes: [],
        ospf: {
          processId: 1,
          routerId: '10.255.10.1',
          networks: [{ network: '203.0.113.0', wildcard: '0.0.0.3', area: 0 }],
          passiveInterfaces: [],
        },
        bgp: {
          asn: 65050,
          neighbors: [{ ip: '198.51.100.1', remoteAs: 65100 }],
          vrfFamilies: {},
        },
        interfaces: {
          Loopback0: {
            name: 'Loopback0',
            adminUp: true,
            ipv4: { address: '10.255.10.1', prefix: 32, mask: '255.255.255.255' },
          },
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            description: 'ISP-PRIMARY-UPLINK',
            ipv4: { address: '203.0.113.1', prefix: 30, mask: '255.255.255.252' },
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'CORE-LAN-SEGMENT',
            ipv4: { address: '10.10.0.1', prefix: 24, mask: '255.255.255.0' },
          },
        },
      },
    },
    links: [],
  },
  steps: [
    {
      id: 'noc-log-inspect',
      instruction:
        'Включите живой поток логов (terminal monitor) и изучите буфер (show logging). При желании используйте debug ip ospf adj / debug ip bgp для глубокого разбора.',
      hint: 'enable -> terminal monitor -> show logging',
      accept: [
        {
          type: 'ops.liveLogs',
          device: 'edgenoc1',
          requireTerminalMonitor: true,
          requireShowLogging: true,
        },
      ],
    },
    {
      id: 'noc-bfd-nsf-sso',
      instruction:
        'По аварии %BFD-4-NO_SESSION включите BFD с интервалами передачи и приёма 50 мс и множителем 3 на GigabitEthernet0/0, активируйте bfd all-interfaces + nsf cisco в router ospf 1 и режим redundancy -> mode sso.',
      hint: 'int Gi0/0 (bfd interval 50 min_rx 50 multiplier 3) -> router ospf 1 (bfd all-interfaces + nsf cisco) -> redundancy (mode sso)',
      accept: [
        {
          type: 'ha.bfdNsf',
          device: 'edgenoc1',
          bfdIfName: 'GigabitEthernet0/0',
          bfdTimers: { interval: 50, minRx: 50, multiplier: 3 },
          requireOspfBfd: true,
          requireOspfNsf: true,
          requireSso: true,
        },
      ],
    },
    {
      id: 'noc-bgp-policy',
      instruction:
        'По аварии %BGP-3-SUBOPTIMAL_PATH создайте ip prefix-list NOC-NET seq 10 permit 10.10.0.0/16, route-map ISP-MAIN permit 10 (match ip address prefix-list NOC-NET, set local-preference 220) и примените neighbor 198.51.100.1 route-map ISP-MAIN in.',
      hint: 'ip prefix-list NOC-NET seq 10 permit 10.10.0.0/16 -> route-map ISP-MAIN permit 10 -> match ip address prefix-list NOC-NET -> set local-preference 220 -> router bgp 65050 -> neighbor 198.51.100.1 route-map ISP-MAIN in',
      accept: [
        {
          type: 'bgp.routePolicy',
          device: 'edgenoc1',
          prefixListName: 'NOC-NET',
          routeMapName: 'ISP-MAIN',
          minLocalPref: 220,
          neighborIp: '198.51.100.1',
          direction: 'in',
        },
      ],
    },
    {
      id: 'noc-clean-save',
      instruction:
        'Если включали debug, выключите его (undebug all). Сохраните восстановленную конфигурацию в NVRAM (write memory).',
      hint: 'end -> undebug all (если включали debug) -> write memory',
      accept: [
        { type: 'ops.liveLogs', device: 'edgenoc1', requireDebugCleared: true },
        { type: 'config.saved', device: 'edgenoc1' },
      ],
    },
  ],
  goals: [
    {
      type: 'ops.liveLogs',
      device: 'edgenoc1',
      requireTerminalMonitor: true,
      requireShowLogging: true,
      requireDebugCleared: true,
    },
    {
      type: 'ha.bfdNsf',
      device: 'edgenoc1',
      bfdIfName: 'GigabitEthernet0/0',
      bfdTimers: { interval: 50, minRx: 50, multiplier: 3 },
      requireOspfBfd: true,
      requireOspfNsf: true,
      requireSso: true,
    },
    {
      type: 'bgp.routePolicy',
      device: 'edgenoc1',
      prefixListName: 'NOC-NET',
      routeMapName: 'ISP-MAIN',
      minLocalPref: 220,
      neighborIp: '198.51.100.1',
      direction: 'in',
    },
    { type: 'config.saved', device: 'edgenoc1' },
  ],
  successMessage:
    'Блестящий разбор живого NOC-инцидента! BFD/NSF/SSO и BGP Route-Policy восстановлены по логам, отладка чисто закрыта, конфиг сохранён.',
};
