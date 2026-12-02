import { Scenario } from '../engine/types';

/**
 * 11.1 · Out-of-Band Management (OOBM): Isolated Mgmt-vrf on Management0/0
 */
export const oobmMgmtVrfScenario: Scenario = {
  id: 'oobm-mgmt-vrf-isolation',
  title: '11.1 · OOBM: Изолированный Mgmt-vrf на порту Management0/0',
  brief: 'Mgmt-vrf IPv4 RD 65000:999, Management0/0 up 10.254.0.10/24, default через 10.254.0.1 в этом VRF. Источник SSH, Syslog и TACACS+ — Management0/0. wr.',
  description:
    'Если в ядре упадёт BGP/OSPF или сломается продуктивный VLAN управления, инженер потеряет доступ к коммутатору. Настройте локальную сторону Out-of-Band Management. В стенде к Management0/0 не подключён OOBM-коммутатор. На CORE-SW1 создайте VRF Mgmt-vrf (RD 65000:999), переведите порт Management0/0 в Mgmt-vrf (10.254.0.10/24), задайте изолированный маршрут по умолчанию через 10.254.0.1 и привяжите SSH, Syslog и TACACS+ строго к Management0/0.',
  vendor: 'cisco-ios',
  concepts: ['oobm', 'mgmt-vrf', 'vrf-lite', 'ssh-source', 'control-plane-isolation'],
  difficulty: 2,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'coresw1',
    devices: {
      coresw1: {
        id: 'coresw1',
        hostname: 'CORE-SW1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: {
          1: { id: 1, name: 'default', active: true },
          10: { id: 10, name: 'PROD_USERS', active: true },
        },
        routes: [],
        interfaces: {
          'Management0/0': {
            name: 'Management0/0',
            adminUp: false,
            description: 'OOBM-DEDICATED-SWITCH',
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'PROD-CORE-UPLINK',
            ipv4: { address: '10.10.0.1', prefix: 30, mask: '255.255.255.252' },
          },
          Vlan10: {
            name: 'Vlan10',
            adminUp: true,
            ipv4: { address: '10.10.10.1', prefix: 24, mask: '255.255.255.0' },
          },
        },
      },
    },
    links: [],
  },
  steps: [
    {
      id: 'oobm-vrf-create',
      instruction:
        'Создайте изолированный VRF управления Mgmt-vrf с Route Distinguisher 65000:999 и включите address-family ipv4.',
      hint: 'vrf definition Mgmt-vrf -> rd 65000:999 -> address-family ipv4 -> exit -> exit',
      explanation:
        'Mgmt-vrf полностью отделяет таблицу маршрутизации управления от продуктивного трафика и сбоев IGP/BGP.',
      accept: [
        {
          type: 'vrf.configured',
          device: 'coresw1',
          vrfName: 'Mgmt-vrf',
          rd: '65000:999',
          requireAfIpv4: true,
        },
      ],
    },
    {
      id: 'oobm-mgmt-iface',
      instruction:
        'На интерфейсе Management0/0 привяжите vrf forwarding Mgmt-vrf, назначьте IP 10.254.0.10 255.255.255.0 и поднимите порт (no shutdown).',
      hint: 'interface Management0/0 -> vrf forwarding Mgmt-vrf -> ip address 10.254.0.10 255.255.255.0 -> no shutdown',
      explanation:
        'На этом шаге проверяется административное включение Management0/0. Для физического линка в рабочей сети требуется отдельный OOBM-коммутатор.',
      accept: [
        {
          type: 'oobm.mgmt',
          device: 'coresw1',
          vrfName: 'Mgmt-vrf',
          mgmtIf: 'Management0/0',
          mgmtIp: '10.254.0.10',
          mgmtPrefix: 24,
          rd: '65000:999',
        },
      ],
    },
    {
      id: 'oobm-route-and-sources',
      instruction:
        'Добавьте маршрут по умолчанию внутри Mgmt-vrf через 10.254.0.1 и привяжите SSH, Syslog и TACACS+ к источнику Management0/0.',
      hint: 'ip route vrf Mgmt-vrf 0.0.0.0 0.0.0.0 10.254.0.1 + ip ssh/logging/ip tacacs source-interface Management0/0',
      explanation:
        'Привязка source-interface задаёт локальный интерфейс-источник для SSH, Syslog и TACACS+.',
      accept: [
        {
          type: 'oobm.mgmt',
          device: 'coresw1',
          vrfName: 'Mgmt-vrf',
          mgmtIf: 'Management0/0',
          mgmtIp: '10.254.0.10',
          mgmtPrefix: 24,
          rd: '65000:999',
          defaultNextHop: '10.254.0.1',
          requireSshSource: true,
          requireSyslogSource: true,
          requireTacacsSource: true,
        },
      ],
    },
    {
      id: 'oobm-save',
      instruction: 'Сохраните конфигурацию OOBM в NVRAM (write memory).',
      hint: 'end -> wr',
      explanation: 'При перезагрузке коммутатор восстановит сохранённые локальные настройки OOBM.',
      accept: [{ type: 'config.saved', device: 'coresw1' }],
    },
  ],
  goals: [
    {
      type: 'oobm.mgmt',
      device: 'coresw1',
      vrfName: 'Mgmt-vrf',
      mgmtIf: 'Management0/0',
      mgmtIp: '10.254.0.10',
      mgmtPrefix: 24,
      rd: '65000:999',
      defaultNextHop: '10.254.0.1',
      requireSshSource: true,
      requireSyslogSource: true,
      requireTacacsSource: true,
    },
    { type: 'config.saved', device: 'coresw1' },
  ],
  successMessage:
    'На CORE-SW1 сохранена локальная конфигурация Mgmt-vrf и Management0/0.',
};

/**
 * 11.2 · Emergency OOBM: Cisco ISR Terminal Server (HWIC-16A) & Smart PDU Power-Cycle
 */
const rackTerminalHosts = [
  { name: 'CORE-SW1', ip: '10.254.0.1', port: 2001 },
  { name: 'EDGE-FW1', ip: '10.254.0.1', port: 2002 },
];

export const oobmTerminalServerPduScenario: Scenario = {
  id: 'oobm-terminal-server-pdu',
  title: '11.2 · Аварийный OOBM: Terminal Server (HWIC-16A) и Smart PDU',
  brief: 'Reverse SSH 10.254.0.1: CORE-SW1 TCP 2001/PDU 1, EDGE-FW1 TCP 2002/PDU 2. TTY 1–16: no exec, modem InOut, только SSH. Очистите линию 1, перезапустите PDU 1 и выполните wr.',
  description:
    'В стойке завис ключевой коммутатор CORE-SW1 и не отвечает по сети. На консольном сервере OOB-TS1 (Cisco ISR с модулем HWIC-16A) настройте Reverse SSH на Loopback0 (10.254.0.1). CORE-SW1 соответствует TCP 2001, TTY 1 и розетке PDU 1, а EDGE-FW1 — TCP 2002, TTY 2 и розетке PDU 2. Настройте асинхронные линии line tty 1 16 (no exec, modem InOut, transport input ssh), сбросьте зависшую сессию clear line 1 и выполните удалённую перезагрузку по питанию через Smart PDU (pdu power-cycle 1).',
  vendor: 'cisco-ios',
  concepts: ['terminal-server', 'reverse-ssh', 'rs232', 'hwic-16a', 'smart-pdu', 'oobm'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'oobts1',
    devices: {
      oobts1: {
        id: 'oobts1',
        hostname: 'OOB-TS1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        routes: [],
        oobm: {
          vrfRoutes: [],
          terminalHosts: [],
          asyncLines: {},
          pduOutlets: {
            '1': { label: 'RACK-A1-CORE', state: 'on', targetDevice: 'CORE-SW1' },
            '2': { label: 'RACK-A1-FW', state: 'on', targetDevice: 'EDGE-FW1' },
          },
        },
        interfaces: {
          Loopback0: {
            name: 'Loopback0',
            adminUp: true,
            description: 'REVERSE-CONSOLE-SRC',
            ipv4: { address: '10.254.0.1', prefix: 32, mask: '255.255.255.255' },
          },
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            description: 'OOBM-4G-LTE-UPLINK',
            ipv4: { address: '10.254.0.2', prefix: 24, mask: '255.255.255.0' },
          },
        },
      },
    },
    links: [],
  },
  steps: [
    {
      id: 'ts-hosts',
      instruction:
        'Задайте обе записи Reverse SSH с IP Loopback0 10.254.0.1: CORE-SW1 на TCP 2001 (TTY 1, PDU 1) и EDGE-FW1 на TCP 2002 (TTY 2, PDU 2).',
      hint: 'ip host CORE-SW1 2001 10.254.0.1 и ip host EDGE-FW1 2002 10.254.0.1',
      explanation:
        'TCP-порт 2000 + номер TTY-линии позволяет подключаться к физическому RS-232 разъёму устройства в стойке напрямую с консольного сервера.',
      accept: [
        {
          type: 'oobm.terminalServer',
          device: 'oobts1',
          terminalHosts: rackTerminalHosts,
        },
      ],
    },
    {
      id: 'ts-async-lines',
      instruction:
        'Настройте асинхронные консольные линии line tty 1 16: отключите локальный EXEC (no exec), включите modem InOut и разрешите только SSH (transport input ssh).',
      hint: 'line tty 1 16 -> no exec -> modem InOut -> transport input ssh',
      explanation:
        'Команда no exec критична: без неё Cisco IOS на консольном сервере будет отправлять свой prompt в RS-232 порт соседнего коммутатора, вызывая зацикливание.',
      accept: [
        {
          type: 'oobm.terminalServer',
          device: 'oobts1',
          terminalHosts: rackTerminalHosts,
          asyncRange: 'tty 1 16',
          requireNoExec: true,
          requireModemInout: true,
          requireTransportSsh: true,
        },
      ],
    },
    {
      id: 'ts-clear-and-pdu',
      instruction:
        'Освободите зависшую консольную линию 1 (clear line 1) и выполните жёсткую перезагрузку зависшего CORE-SW1 через умную розетку Smart PDU (pdu power-cycle 1).',
      hint: 'end -> clear line 1 -> pdu power-cycle 1',
      explanation:
        'Когда устройство зависло намертво и не реагирует даже на консоль, связка clear line + Smart PDU позволяет вернуть стойку в строй без выезда в ЦОД.',
      accept: [
        {
          type: 'oobm.terminalServer',
          device: 'oobts1',
          terminalHosts: rackTerminalHosts,
          asyncRange: 'tty 1 16',
          requireNoExec: true,
          requireModemInout: true,
          requireTransportSsh: true,
          clearedLine: '1',
          pduRebootOutlet: '1',
        },
      ],
    },
    {
      id: 'ts-save',
      instruction: 'Сохраните конфигурацию консольного сервера в NVRAM (wr).',
      hint: 'wr',
      explanation: 'Сохранение закрепляет карту портов RS-232 и настройки асинхронных линий.',
      accept: [{ type: 'config.saved', device: 'oobts1' }],
    },
  ],
  goals: [
    {
      type: 'oobm.terminalServer',
      device: 'oobts1',
      terminalHosts: rackTerminalHosts,
      asyncRange: 'tty 1 16',
      requireNoExec: true,
      requireModemInout: true,
      requireTransportSsh: true,
      clearedLine: '1',
      pduRebootOutlet: '1',
    },
    { type: 'config.saved', device: 'oobts1' },
  ],
  successMessage:
    'Обе привязки Reverse SSH сохранены. В модели очищена TTY 1 и выполнен цикл питания розетки CORE-SW1.',
};

/**
 * 11.3 · Invisible L1/L2 Faults: Duplex Mismatch, CRC Errors, Broadcast Storm & MAC Flap
 */
export const tshootL1L2DuplexStormScenario: Scenario = {
  id: 'tshoot-l1l2-duplex-storm-macflap',
  title: '11.3 · Траблшутинг L1/L2: Duplex Mismatch, CRC-ошибки и Broadcast Storm',
  brief: 'Прочитайте счётчики ошибок. Gi0/1: full duplex и 1000 Мбит/с. Включите уведомления MAC move/change. Fa0/5: storm-control broadcast ≤10%, action trap. wr.',
  description:
    'Пользователи на этаже жалуются на дикие тормоза и обрывы VoIP, хотя по сводке интерфейсы активны. Признаки Duplex Mismatch даны в подготовленном снимке счётчиков. Дальний порт в стенде отсутствует. Включён динамический режим живых логов: проверьте физические счётчики ошибок (show interfaces counters errors), найдите признаки Duplex Mismatch и исправьте локальные настройки аплинка GigabitEthernet0/1 (duplex full, speed 1000), включите syslog-мониторинг флаппинга MAC-адресов и защитите проблемный порт FastEthernet0/5 через Storm-Control (broadcast <= 10%, action trap).',
  vendor: 'cisco-ios',
  concepts: ['duplex-mismatch', 'crc-errors', 'storm-control', 'mac-flap', 'l1-l2-troubleshooting'],
  difficulty: 3,
  liveLogsDefault: true,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'accsw1',
    devices: {
      accsw1: {
        id: 'accsw1',
        hostname: 'ACC-SW1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        vlans: {
          1: { id: 1, name: 'default', active: true },
          10: { id: 10, name: 'FLOOR_OFFICE', active: true },
        },
        routes: [],
        interfaces: {
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'UPLINK-TO-DIST1',
            duplex: 'half',
            speed: '100',
            switchport: { mode: 'trunk', trunkAllowed: [10], nativeVlan: 1 },
            counters: { crcErrors: 4821, inputErrors: 5190, collisions: 940, lateCollisions: 612, broadcastStormDrops: 0 },
          },
          'FastEthernet0/5': {
            name: 'FastEthernet0/5',
            adminUp: true,
            description: 'OPENSPACE-HUB-PORT',
            duplex: 'full',
            speed: '100',
            switchport: { mode: 'access', accessVlan: 10 },
            counters: { crcErrors: 0, inputErrors: 12, collisions: 0, lateCollisions: 0, broadcastStormDrops: 84200 },
          },
        },
      },
    },
    links: [],
  },
  steps: [
    {
      id: 'l1l2-inspect-counters',
      instruction:
        'Прочитайте подготовленный снимок ошибок физического уровня командой show interfaces counters errors, чтобы локализовать порты с CRC / Late Collisions и штормом.',
      hint: 'enable -> show interfaces counters errors',
      explanation:
        'Рост FCS/CRC и Late-Collisions на активном порту — классический признак Duplex Mismatch (half-duplex против full-duplex).',
      accept: [{ type: 'tshoot.l1l2', device: 'accsw1', requireCountersChecked: true }],
    },
    {
      id: 'l1l2-fix-duplex',
      instruction:
        'Исправьте локальные параметры аплинка GigabitEthernet0/1: переведите порт в duplex full и speed 1000.',
      hint: 'conf t -> interface GigabitEthernet0/1 -> duplex full -> speed 1000',
      explanation:
        'На рабочем линке согласуйте скорость и дуплекс с дальним портом, затем проверьте, перестали ли расти счётчики ошибок.',
      accept: [
        {
          type: 'tshoot.l1l2',
          device: 'accsw1',
          requireCountersChecked: true,
          duplexIf: 'GigabitEthernet0/1',
          requireSpeed: '1000',
        },
      ],
    },
    {
      id: 'l1l2-mac-and-storm',
      instruction:
        'Включите глобальное отслеживание MAC-флаппинга и изменений MAC-таблицы (mac address-table notification mac-move / change) и ограничьте широковещательный шторм на FastEthernet0/5 (storm-control broadcast level 10, storm-control action trap).',
      hint: 'mac address-table notification mac-move / change + int Fa0/5 -> storm-control broadcast level 10 -> storm-control action trap',
      explanation:
        'Storm-Control отсекает широковещательный флуд на границе доступа, а MAC-move уведомления сразу показывают порт с петлёй.',
      accept: [
        {
          type: 'tshoot.l1l2',
          device: 'accsw1',
          requireCountersChecked: true,
          duplexIf: 'GigabitEthernet0/1',
          requireSpeed: '1000',
          requireMacMove: true,
          requireMacChange: true,
          stormIf: 'FastEthernet0/5',
          maxBroadcastLevel: 10,
          requireStormAction: 'trap',
        },
      ],
    },
    {
      id: 'l1l2-save',
      instruction: 'Сохраните исправленную конфигурацию коммутатора (write memory).',
      hint: 'end -> wr',
      explanation: 'Закрепляет настройки дуплекса и защиты от шторма в startup-config.',
      accept: [{ type: 'config.saved', device: 'accsw1' }],
    },
  ],
  goals: [
    {
      type: 'tshoot.l1l2',
      device: 'accsw1',
      requireCountersChecked: true,
      duplexIf: 'GigabitEthernet0/1',
      requireSpeed: '1000',
      requireMacMove: true,
      requireMacChange: true,
      stormIf: 'FastEthernet0/5',
      maxBroadcastLevel: 10,
      requireStormAction: 'trap',
    },
    { type: 'config.saved', device: 'accsw1' },
  ],
  successMessage:
    'Снимок счётчиков разобран. Локальные настройки скорости и дуплекса, Storm-Control и мониторинга MAC-Flap сохранены.',
};

/**
 * 11.4 · Invisible L3/WAN Faults: MTU/MSS Tunnel Blackhole, Asymmetric OSPF & NetFlow DDoS
 */
export const tshootMtuAsymmetricNetflowScenario: Scenario = {
  id: 'tshoot-mtu-mss-asymmetric-netflow',
  title: '11.4 · Траблшутинг L3/WAN: MTU/MSS Blackhole, Асимметрия и NetFlow DDoS',
  brief: 'По SOC_MON найдите источник флуда и заблокируйте ACL 150 in на Gi0/0. Tunnel0: MTU 1400, MSS 1360, DF-проба 10.200.0.2 size 1400. OSPF cost 100 на Gi0/2. wr.',
  description:
    'Разберите три симптома на WAN-маршрутизаторе. (1) Через IPsec-туннель Tunnel0 мелкий ping проходит, а HTTPS и SQL-запросы «виснут» (Path MTU Blackhole — подберите ip mtu 1400 и ip tcp adjust-mss 1360 и подтвердите ping 10.200.0.2 size 1400 df-bit); (2) Низкая стоимость OSPF на резервном GigabitEthernet0/2 даёт локальное предпочтение обходному пути. Увеличьте cost этого интерфейса до 100; (3) В NetFlow-кэше SOC_MON идёт UDP-флуд — найдите IP атакующего командой show flow monitor SOC_MON cache и заблокируйте его ACL 150 на входе GigabitEthernet0/0.',
  vendor: 'cisco-ios',
  concepts: ['pmtud', 'ip-mtu', 'tcp-mss', 'asymmetric-routing', 'netflow-cache', 'ddos-mitigation'],
  difficulty: 3,
  liveLogsDefault: true,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'wanedge1',
    devices: {
      wanedge1: {
        id: 'wanedge1',
        hostname: 'WAN-EDGE-1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        routes: [],
        ospf: {
          processId: 1,
          routerId: '10.255.100.1',
          networks: [
            { network: '10.10.0.0', wildcard: '0.0.0.3', area: 0 },
            { network: '10.10.0.4', wildcard: '0.0.0.3', area: 0 },
          ],
          passiveInterfaces: [],
        },
        observability: {
          ntpServers: [{ ip: '10.50.0.10', prefer: true }],
          syslogHosts: ['10.50.0.20'],
          syslogTrap: 'informational',
          snmpGroups: {},
          snmpUsers: {},
          flowExporters: { SOC_EXP: { name: 'SOC_EXP', destination: '10.50.0.30', udpPort: 2055 } },
          flowMonitors: { SOC_MON: { name: 'SOC_MON', exporter: 'SOC_EXP', record: 'netflow ipv4 original-input' } },
        },
        opsTshoot: {
          effectiveTunnelMtu: 1400,
          netflowCache: [
            { srcIp: '10.10.20.14', dstIp: '10.50.0.100', proto: 'TCP', dstPort: 443, packets: 890, bytes: 1120400, tag: 'normal (HTTPS)' },
            { srcIp: '198.51.100.66', dstIp: '203.0.113.1', proto: 'UDP', dstPort: 53, packets: 984210, bytes: 612400000, tag: 'ANOMALY: UDP FLOOD' },
            { srcIp: '10.10.30.22', dstIp: '10.50.0.50', proto: 'TCP', dstPort: 5432, packets: 120, bytes: 16400, tag: 'stalled (MSS/MTU)' },
          ],
        },
        interfaces: {
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            description: 'ISP-WAN-INGRESS',
            ipv4: { address: '203.0.113.1', prefix: 30, mask: '255.255.255.252' },
            flowMonitorIn: 'SOC_MON',
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'PRIMARY-VIA-FIREWALL',
            ipv4: { address: '10.10.0.1', prefix: 30, mask: '255.255.255.252' },
            ospfCost: 10,
          },
          'GigabitEthernet0/2': {
            name: 'GigabitEthernet0/2',
            adminUp: true,
            description: 'BACKUP-BYPASS-LINK',
            ipv4: { address: '10.10.0.5', prefix: 30, mask: '255.255.255.252' },
            ospfCost: 10,
          },
          Tunnel0: {
            name: 'Tunnel0',
            adminUp: true,
            description: 'IPSEC-HQ-BRANCH-VTI',
            ipv4: { address: '10.200.0.1', prefix: 30, mask: '255.255.255.252' },
            ipMtu: 1500,
            tunnel: { source: 'GigabitEthernet0/0', destination: '198.51.100.2', ipsecProfile: 'HQ_IPSEC' },
          },
        },
      },
    },
    links: [],
  },
  steps: [
    {
      id: 'tshoot-netflow-inspect',
      instruction:
        'Откройте живой кэш NetFlow командой show flow monitor SOC_MON cache, чтобы обнаружить источник DDoS-аномалии.',
      hint: 'enable -> show flow monitor SOC_MON cache',
      explanation:
        'В таблице потоков сразу виден аномальный UDP-флуд с адреса 198.51.100.66 (~984 тыс. пакетов).',
      accept: [{ type: 'tshoot.mtuNetflow', device: 'wanedge1', requireNetflowCacheChecked: true }],
    },
    {
      id: 'tshoot-block-ddos',
      instruction:
        'Заблокируйте атакующий хост 198.51.100.66 с помощью ACL 150 (deny ip host 198.51.100.66 any + permit ip any any) и примените ip access-group 150 in на GigabitEthernet0/0.',
      hint: 'access-list 150 deny ip host 198.51.100.66 any -> access-list 150 permit ip any any -> int Gi0/0 -> ip access-group 150 in',
      explanation:
        'Не забудьте разрешить остальной легитимный трафик (permit ip any any), иначе неявный deny any положит весь WAN.',
      accept: [
        {
          type: 'tshoot.mtuNetflow',
          device: 'wanedge1',
          requireNetflowCacheChecked: true,
          blockAclId: 150,
          blockSrcIp: '198.51.100.66',
          blockIf: 'GigabitEthernet0/0',
        },
      ],
    },
    {
      id: 'tshoot-mtu-mss',
      instruction:
        'Устраните Path MTU Blackhole на Tunnel0: задайте ip mtu 1400 и ip tcp adjust-mss 1360 (с запасом 40 байт под заголовки IP+TCP).',
      hint: 'interface Tunnel0 -> ip mtu 1400 -> ip tcp adjust-mss 1360',
      explanation:
        'IPsec/GRE инкапсуляция съедает ~60–100 байт. Без снижения MTU и зажима TCP MSS (1400 - 40 = 1360) крупные TLS/SQL пакеты с флагом DF бесшумно отбрасываются.',
      accept: [
        {
          type: 'tshoot.mtuNetflow',
          device: 'wanedge1',
          requireNetflowCacheChecked: true,
          blockAclId: 150,
          blockSrcIp: '198.51.100.66',
          blockIf: 'GigabitEthernet0/0',
          tunnelIf: 'Tunnel0',
          maxIpMtu: 1400,
          maxTcpMss: 1360,
        },
      ],
    },
    {
      id: 'tshoot-asymmetric-cost',
      instruction:
        'Увеличьте стоимость OSPF на резервном GigabitEthernet0/2 до 100, чтобы локально предпочесть путь через фаервол (Gi0/1, cost 10).',
      hint: 'interface GigabitEthernet0/2 -> ip ospf cost 100',
      explanation:
        'Stateful-фаервол отбрасывает обратные TCP-пакеты, если запрос и ответ идут разными маршрутами. Смена OSPF cost меняет локальный выбор пути. Обратный маршрут определяется настройками удалённой стороны.',
      accept: [
        {
          type: 'tshoot.mtuNetflow',
          device: 'wanedge1',
          requireNetflowCacheChecked: true,
          blockAclId: 150,
          blockSrcIp: '198.51.100.66',
          blockIf: 'GigabitEthernet0/0',
          tunnelIf: 'Tunnel0',
          maxIpMtu: 1400,
          maxTcpMss: 1360,
          ospfCostIf: 'GigabitEthernet0/2',
          minOspfCost: 100,
        },
      ],
    },
    {
      id: 'tshoot-df-ping-and-save',
      instruction:
        'Подтвердите Path MTU Discovery без фрагментации командой ping 10.200.0.2 size 1400 df-bit и сохраните конфигурацию (wr).',
      hint: 'end -> ping 10.200.0.2 size 1400 df-bit -> wr',
      explanation:
        'Проверка с флагом DF (Don\'t Fragment) доказывает, что 1400-байтовые кадры проходят туннель на 100% без потерь.',
      accept: [
        {
          type: 'tshoot.mtuNetflow',
          device: 'wanedge1',
          requireNetflowCacheChecked: true,
          blockAclId: 150,
          blockSrcIp: '198.51.100.66',
          blockIf: 'GigabitEthernet0/0',
          tunnelIf: 'Tunnel0',
          maxIpMtu: 1400,
          maxTcpMss: 1360,
          ospfCostIf: 'GigabitEthernet0/2',
          minOspfCost: 100,
          requireDfPing: true,
          dfPingTarget: '10.200.0.2',
          dfPingMinSize: 1400,
        },
        { type: 'config.saved', device: 'wanedge1' },
      ],
    },
  ],
  goals: [
    {
      type: 'tshoot.mtuNetflow',
      device: 'wanedge1',
      requireNetflowCacheChecked: true,
      blockAclId: 150,
      blockSrcIp: '198.51.100.66',
      blockIf: 'GigabitEthernet0/0',
      tunnelIf: 'Tunnel0',
      maxIpMtu: 1400,
      maxTcpMss: 1360,
      ospfCostIf: 'GigabitEthernet0/2',
      minOspfCost: 100,
      requireDfPing: true,
      dfPingTarget: '10.200.0.2',
      dfPingMinSize: 1400,
    },
    { type: 'config.saved', device: 'wanedge1' },
  ],
  successMessage:
    'Сохранены настройки входного ACL, MTU/MSS туннеля и локального OSPF cost. Учебная DF-проба прошла.',
};
