import type { Scenario } from '../engine/types';

/**
 * Stage 1 Expansion: Level 4 — Senior / Lead Network Engineer
 * (Large Enterprise Access Control NAC/AAA/EEM, VRF-Lite + BGP + PIM Multicast,
 * Enterprise QoS + Microburst Protection, and Critical Industrial OT Networks).
 */

// ── 6.1: NAC (802.1X + MAB Multi-Domain), TACACS+ AAA & EEM Automation ───────

export const seniorAaaNacEemScenario: Scenario = {
  id: 'senior-aaa-nac-8021x-eem',
  title: '6.1 · NAC (802.1X + MAB Multi-Domain), TACACS+ AAA и EEM-автоматизация',
  brief: 'TACACS+ ISE-TACACS 10.255.1.10, accounting 15. Fa0/1: 802.1X Multi-Domain + MAB, closed. EEM PORT-QUARANTINE по AUTHFAIL. Выполните wr.',
  description:
    'Корпоративный коммутатор доступа SW-ACCESS-NAC переводится на централизованный контроль доступа через Cisco ISE. Включите AAA с сервером TACACS+ (10.255.1.10) и полным аудитом команд (accounting commands 15), переведите клиентский порт FastEthernet0/1 (ПК + IP-телефон) в строгий режим 802.1X Multi-Domain + MAB (Closed Mode), создайте EEM-скрипт автоматической реакции на syslog и сохраните конфигурацию. RADIUS для клиентского 802.1X/MAB и заранее выделенная voice VLAN — внешние предпосылки. Для Fa0/1 проверяется локальный профиль порта.',
  vendor: 'cisco-ios',
  concepts: ['aaa', 'tacacs+', '802.1x', 'mab', 'nac', 'eem', 'enterprise-security'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'sw1',
    devices: {
      sw1: {
        id: 'sw1',
        hostname: 'SW-ACCESS-NAC',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        interfaces: {
          'FastEthernet0/1': {
            name: 'FastEthernet0/1',
            adminUp: true,
            description: 'Workstation+IP-Phone',
            switchport: { mode: 'access', accessVlan: 10 },
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'Uplink-Core-ISE',
            switchport: { mode: 'trunk', trunkAllowed: [10, 20, 99] },
          },
          Vlan99: {
            name: 'Vlan99',
            adminUp: true,
            ipv4: { address: '10.255.99.21', prefix: 24, mask: '255.255.255.0' },
          },
        },
        vlans: {
          1: { id: 1, name: 'default', active: true },
          10: { id: 10, name: 'DATA', active: true },
          20: { id: 20, name: 'VOICE', active: true },
          99: { id: 99, name: 'MGMT', active: true },
        },
        routes: [],
      },
      pc1: {
        id: 'pc1',
        hostname: 'PC-Phone-1',
        vendor: 'linux-host',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        interfaces: {
          eth0: { name: 'eth0', adminUp: true, ipv4: { address: '10.10.10.50', prefix: 24, mask: '255.255.255.0' } },
        },
        vlans: {},
        routes: [],
      },
    },
    links: [{ a: 'sw1', aIf: 'FastEthernet0/1', b: 'pc1', bIf: 'eth0', up: true }],
  },
  steps: [
    {
      id: 'nac-aaa-tacacs',
      instruction:
        'Включите aaa new-model, добавьте сервер tacacs server ISE-TACACS (address ipv4 10.255.1.10, key), настройте аутентификацию/авторизацию и аудит команд 15 уровня.',
      hint: 'aaa new-model → tacacs server ISE-TACACS → address ipv4 10.255.1.10 → key CiscoISE2026 → exit → aaa authentication/authorization/accounting...',
      accept: [{ type: 'aaa.tacacs', device: 'sw1', serverName: 'ISE-TACACS', serverIp: '10.255.1.10', requireAccounting: true }],
    },
    {
      id: 'nac-8021x-port',
      instruction:
        'Включите глобально dot1x system-auth-control и настройте FastEthernet0/1 для ПК + телефона: port-control auto, host-mode multi-domain, authentication closed, dot1x pae authenticator и mab.',
      hint: 'dot1x system-auth-control → int fa0/1 → authentication port-control auto → authentication host-mode multi-domain → authentication closed → dot1x pae authenticator → mab',
      accept: [
        {
          type: 'nac.dot1x',
          device: 'sw1',
          ifName: 'FastEthernet0/1',
          hostMode: 'multi-domain',
          requireMab: true,
          accessMode: 'closed',
        },
      ],
    },
    {
      id: 'nac-eem-applet',
      instruction:
        'Создайте EEM-апплет PORT-QUARANTINE, реагирующий на syslog-паттерн AUTHFAIL с автоматическим syslog/CLI действием.',
      hint: 'event manager applet PORT-QUARANTINE → event syslog pattern AUTHFAIL → action 1.0 syslog msg NAC-Alert',
      accept: [{ type: 'eem.applet', device: 'sw1', appletName: 'PORT-QUARANTINE', patternContains: 'AUTHFAIL' }],
    },
    {
      id: 'nac-save',
      instruction: 'При желании просмотрите локальное состояние через show authentication sessions. Сохраните конфигурацию в NVRAM.',
      hint: 'end → wr',
      accept: [{ type: 'config.saved', device: 'sw1' }],
    },
  ],
  goals: [
    { type: 'aaa.tacacs', device: 'sw1', serverName: 'ISE-TACACS', serverIp: '10.255.1.10', requireAccounting: true },
    {
      type: 'nac.dot1x',
      device: 'sw1',
      ifName: 'FastEthernet0/1',
      hostMode: 'multi-domain',
      requireMab: true,
      accessMode: 'closed',
    },
    { type: 'eem.applet', device: 'sw1', appletName: 'PORT-QUARANTINE', patternContains: 'AUTHFAIL' },
    { type: 'config.saved', device: 'sw1' },
  ],
  successMessage:
    'Конфигурация TACACS+ и EEM, а также локальный профиль 802.1X Multi-Domain с MAB на Fa0/1 настроены и сохранены.',
};

// ── 6.2: VRF-Lite Isolation, BGP Route Leaking & Corporate Multicast (PIM-SM) ──

export const seniorVrfBgpMulticastScenario: Scenario = {
  id: 'senior-vrf-bgp-multicast',
  title: '6.2 · VRF-Lite изоляция сегментов, BGP Route Leaking и корпоративный Multicast (PIM-SM)',
  brief: 'VRF IPv4 CORP RD 65001:10 на Vlan10, CCTV RD 65001:20 на Vlan20. BGP 65001 → 172.16.100.2 AS65100, экспорт connected CORP. Multicast: PIM-SM Vlan20, RP 10.255.0.1, IGMP Snooping. wr.',
  description:
    'На одном ядре CORE-VRF-1 нужно жёстко изолировать таблицы маршрутизации корпоративной сети (VRF CORP, RD 65001:10) и СКУД/видеонаблюдения (VRF CCTV, RD 65001:20), поднять BGP-пиринг с провайдером WAN-PE-1 (AS 65001 ↔ AS 65100) с перераспределением маршрутов VRF CORP, а также настроить multicast для видеонаблюдения в VRF CCTV: PIM Sparse-Mode на Vlan20 с RP 10.255.0.1 и IGMP Snooping. В Studio включение multicast и адрес RP задаются глобально. При смене VRF на реальном IOS нужно заново назначить IPv4-адрес SVI, а в Studio адрес сохраняется.',
  vendor: 'cisco-ios',
  concepts: ['vrf-lite', 'bgp', 'route-leaking', 'multicast', 'pim-sm', 'igmp-snooping'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'core1',
    devices: {
      core1: {
        id: 'core1',
        hostname: 'CORE-VRF-1',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        ipRouting: true,
        interfaces: {
          Vlan10: {
            name: 'Vlan10',
            adminUp: true,
            description: 'Corp-Users-SVI',
            ipv4: { address: '10.10.10.1', prefix: 24, mask: '255.255.255.0' },
          },
          Vlan20: {
            name: 'Vlan20',
            adminUp: true,
            description: 'CCTV-Security-SVI',
            ipv4: { address: '10.20.20.1', prefix: 24, mask: '255.255.255.0' },
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'WAN-PE-Uplink',
            ipv4: { address: '172.16.100.1', prefix: 30, mask: '255.255.255.252' },
          },
          Loopback0: {
            name: 'Loopback0',
            adminUp: true,
            ipv4: { address: '10.255.0.1', prefix: 32, mask: '255.255.255.255' },
          },
        },
        vlans: {
          1: { id: 1, name: 'default', active: true },
          10: { id: 10, name: 'CORP', active: true },
          20: { id: 20, name: 'CCTV', active: true },
        },
        routes: [],
      },
      pe1: {
        id: 'pe1',
        hostname: 'WAN-PE-1',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        ipRouting: true,
        bgp: {
          asn: 65100,
          routerId: '10.255.0.2',
          neighbors: [{ ip: '172.16.100.1', remoteAs: 65001 }],
          vrfFamilies: {},
        },
        interfaces: {
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            ipv4: { address: '172.16.100.2', prefix: 30, mask: '255.255.255.252' },
          },
        },
        vlans: { 1: { id: 1, name: 'default', active: true } },
        routes: [],
      },
    },
    links: [{ a: 'core1', aIf: 'GigabitEthernet0/1', b: 'pe1', bIf: 'GigabitEthernet0/1', up: true }],
  },
  steps: [
    {
      id: 'vrf-corp',
      instruction:
        'На CORE-VRF-1 создайте vrf definition CORP (rd 65001:10, address-family ipv4) и привяжите Vlan10 к VRF CORP (vrf forwarding CORP).',
      hint: 'vrf definition CORP → rd 65001:10 → address-family ipv4 → exit-address-family → exit → int vlan10 → vrf forwarding CORP',
      accept: [{ type: 'vrf.configured', device: 'core1', vrfName: 'CORP', rd: '65001:10', requireAfIpv4: true, ifName: 'Vlan10' }],
    },
    {
      id: 'vrf-cctv',
      instruction:
        'Создайте изолированный vrf definition CCTV (rd 65001:20, address-family ipv4) и перенесите Vlan20 в VRF CCTV.',
      hint: 'vrf definition CCTV → rd 65001:20 → address-family ipv4 → exit-address-family → exit → int vlan20 → vrf forwarding CCTV',
      accept: [{ type: 'vrf.configured', device: 'core1', vrfName: 'CCTV', rd: '65001:20', requireAfIpv4: true, ifName: 'Vlan20' }],
    },
    {
      id: 'vrf-bgp',
      instruction:
        'Настройте router bgp 65001: добавьте соседа 172.16.100.2 (remote-as 65100) и в address-family ipv4 vrf CORP включите redistribute connected.',
      hint: 'router bgp 65001 → neighbor 172.16.100.2 remote-as 65100 → address-family ipv4 vrf CORP → redistribute connected',
      accept: [{ type: 'bgp.configured', device: 'core1', asn: 65001, neighborIp: '172.16.100.2', remoteAs: 65100, vrfRedistribute: 'CORP' }],
    },
    {
      id: 'vrf-multicast',
      instruction:
        'Настройте multicast для CCTV на Vlan20: ip multicast-routing, ip igmp snooping, Rendezvous Point 10.255.0.1 и ip pim sparse-mode на Vlan20.',
      hint: 'ip multicast-routing → ip igmp snooping → ip pim rp-address 10.255.0.1 → int vlan20 → ip pim sparse-mode',
      accept: [{ type: 'multicast.pim', device: 'core1', rpAddress: '10.255.0.1', pimIfName: 'Vlan20', requireIgmpSnooping: true }],
    },
    {
      id: 'vrf-save',
      instruction: 'Проверьте show vrf, show ip bgp summary, show ip pim rp mapping и сохраните конфигурацию.',
      hint: 'end → wr',
      accept: [{ type: 'config.saved', device: 'core1' }],
    },
  ],
  goals: [
    { type: 'vrf.configured', device: 'core1', vrfName: 'CORP', rd: '65001:10', requireAfIpv4: true, ifName: 'Vlan10' },
    { type: 'vrf.configured', device: 'core1', vrfName: 'CCTV', rd: '65001:20', requireAfIpv4: true, ifName: 'Vlan20' },
    { type: 'bgp.configured', device: 'core1', asn: 65001, neighborIp: '172.16.100.2', remoteAs: 65100, vrfRedistribute: 'CORP' },
    { type: 'multicast.pim', device: 'core1', rpAddress: '10.255.0.1', pimIfName: 'Vlan20', requireIgmpSnooping: true },
    { type: 'config.saved', device: 'core1' },
  ],
  successMessage:
    'Блестяще! Сегменты CORP и CCTV изолированы через VRF-Lite, BGP-пиринг с VRF-экспортом и PIM Sparse-Mode на Vlan20 (CCTV) настроены.',
};

// ── 6.3: Enterprise QoS (DSCP, LLQ Priority Queue, WRED & Microburst Buffers) ─

export const seniorEnterpriseQosScenario: Scenario = {
  id: 'senior-enterprise-qos-microburst',
  title: '6.3 · Enterprise QoS: DSCP, LLQ Priority Queue, WRED и защита от микроберстов (1G→100M)',
  brief: 'EDGE-QOS out на Fa0/1: VOICE (EF) LLQ 20%, VIDEO (AF41) bandwidth 30%, DSCP-WRED и очередь ≥512 пакетов. Выполните wr.',
  description:
    'На узле распределения SW-DIST-QOS при переходе скоростей 1 Гбит/с (аплинк Gi0/1) → 100 Мбит/с (выход Fa0/1) возникают микроберсты и хвостовые сбросы IP-телефонии и ВКС. Создайте классы VOICE (DSCP EF) и VIDEO (DSCP AF41), постройте политику EDGE-QOS со строгой очередью LLQ (priority percent 20), гарантированной полосой (bandwidth percent 30), предотвращением перегрузок WRED (random-detect dscp-based) и лимитом очереди не менее 512 пакетов, затем примените её на выходе Fa0/1.',
  vendor: 'cisco-ios',
  concepts: ['qos', 'dscp', 'llq', 'wred', 'microburst', 'queue-limit'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'sw1',
    devices: {
      sw1: {
        id: 'sw1',
        hostname: 'SW-DIST-QOS',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        interfaces: {
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: '1G-Core-Uplink',
            speed: '1000',
            switchport: { mode: 'trunk', trunkAllowed: [10, 20] },
          },
          'FastEthernet0/1': {
            name: 'FastEthernet0/1',
            adminUp: true,
            description: '100M-Edge-Downlink',
            speed: '100',
            switchport: { mode: 'trunk', trunkAllowed: [10, 20] },
          },
        },
        vlans: {
          1: { id: 1, name: 'default', active: true },
          10: { id: 10, name: 'DATA', active: true },
          20: { id: 20, name: 'VOICE_VIDEO', active: true },
        },
        routes: [],
      },
    },
    links: [],
  },
  steps: [
    {
      id: 'qos-cmap-voice',
      instruction: 'Создайте class-map match-any VOICE для выделения голосового трафика по метке DSCP EF (Expedited Forwarding).',
      hint: 'class-map match-any VOICE → match dscp ef',
      accept: [{ type: 'qos.classMap', device: 'sw1', name: 'VOICE', dscp: 'ef' }],
    },
    {
      id: 'qos-cmap-video',
      instruction: 'Создайте class-map match-any VIDEO для трафика видеоконференцсвязи (DSCP AF41).',
      hint: 'class-map match-any VIDEO → match dscp af41',
      accept: [{ type: 'qos.classMap', device: 'sw1', name: 'VIDEO', dscp: 'af41' }],
    },
    {
      id: 'qos-pmap-voice',
      instruction: 'В policy-map EDGE-QOS выделите для класса VOICE строгую низколатентную очередь LLQ: priority percent 20.',
      hint: 'policy-map EDGE-QOS → class VOICE → priority percent 20',
      accept: [{ type: 'qos.policyMap', device: 'sw1', name: 'EDGE-QOS', className: 'VOICE', priorityPercent: 20 }],
    },
    {
      id: 'qos-pmap-video',
      instruction:
        'В той же policy-map EDGE-QOS для класса VIDEO задайте bandwidth percent 30, включите WRED (random-detect dscp-based) и задайте лимит очереди не менее 512 пакетов (например, queue-limit 512).',
      hint: 'class VIDEO → bandwidth percent 30 → random-detect dscp-based → queue-limit 512',
      accept: [
        {
          type: 'qos.policyMap',
          device: 'sw1',
          name: 'EDGE-QOS',
          className: 'VIDEO',
          bandwidthPercent: 30,
          requireWred: true,
          minQueueLimit: 512,
        },
      ],
    },
    {
      id: 'qos-attach',
      instruction: 'Примените политику service-policy output EDGE-QOS на исходящем порту FastEthernet0/1 и сохраните конфигурацию.',
      hint: 'interface fa0/1 → service-policy output EDGE-QOS → end → wr',
      accept: [
        { type: 'if.servicePolicy', device: 'sw1', ifName: 'FastEthernet0/1', direction: 'output', policyName: 'EDGE-QOS' },
        { type: 'config.saved', device: 'sw1' },
      ],
    },
  ],
  goals: [
    { type: 'qos.classMap', device: 'sw1', name: 'VOICE', dscp: 'ef' },
    { type: 'qos.classMap', device: 'sw1', name: 'VIDEO', dscp: 'af41' },
    { type: 'qos.policyMap', device: 'sw1', name: 'EDGE-QOS', className: 'VOICE', priorityPercent: 20 },
    {
      type: 'qos.policyMap',
      device: 'sw1',
      name: 'EDGE-QOS',
      className: 'VIDEO',
      bandwidthPercent: 30,
      requireWred: true,
      minQueueLimit: 512,
    },
    { type: 'if.servicePolicy', device: 'sw1', ifName: 'FastEthernet0/1', direction: 'output', policyName: 'EDGE-QOS' },
    { type: 'config.saved', device: 'sw1' },
  ],
  successMessage:
    'Выходная политика QoS на Fa0/1 настроена: LLQ для голоса, WRED для видео и лимит очереди не менее 512 пакетов.',
};

// ── 6.4: Industrial OT Networks — PTP 1588v2, PRP (0ms), MACsec & Purdue ─────

export const seniorIndustrialOtScenario: Scenario = {
  id: 'senior-ot-ptp-prp-purdue',
  title: '6.4 · Критические промышленные сети (OT): PTP IEEE 1588v2, PRP, MACsec и Cyber Vision',
  brief: 'PTP boundary / power / priority1 64, PRP-группа 1 на Gi0/1 и Gi0/2, MACsec на Gi0/24, сенсор Cyber Vision. Выполните wr.',
  description:
    'Промышленный коммутатор цифровой подстанции IE-SUBSTATION-1 (стандарт IEC 61850, уровень 2 модели Пердью) обслуживает релейную защиту и сервоприводы. Настройте синхронизацию времени PTP IEEE 1588v2 (Boundary Clock, профиль power, priority1 64), объедините порты Gi0/1 (LAN-A) и Gi0/2 (LAN-B) в PRP-группу 1, защитите аплинк в IT/OT DMZ (Gi0/24) аппаратным шифрованием MACsec (802.1AE) и активируйте сенсор DPI Cisco Cyber Vision.',
  vendor: 'cisco-ios',
  concepts: ['industrial-ot', 'ptp-1588v2', 'prp-0ms', 'macsec', 'purdue-model', 'cyber-vision'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'ie1',
    devices: {
      ie1: {
        id: 'ie1',
        hostname: 'IE-SUBSTATION-1',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        interfaces: {
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'IEC61850-PRP-LAN-A',
            switchport: { mode: 'trunk', trunkAllowed: [100] },
          },
          'GigabitEthernet0/2': {
            name: 'GigabitEthernet0/2',
            adminUp: true,
            description: 'IEC61850-PRP-LAN-B',
            switchport: { mode: 'trunk', trunkAllowed: [100] },
          },
          'GigabitEthernet0/24': {
            name: 'GigabitEthernet0/24',
            adminUp: true,
            description: 'Purdue-L3.5-IT-OT-DMZ-Uplink',
            switchport: { mode: 'trunk', trunkAllowed: [100, 350] },
          },
        },
        vlans: {
          1: { id: 1, name: 'default', active: true },
          100: { id: 100, name: 'OT_PROCESS_BUS', active: true },
          350: { id: 350, name: 'IT_OT_DMZ', active: true },
        },
        routes: [],
      },
    },
    links: [],
  },
  steps: [
    {
      id: 'ot-ptp',
      instruction:
        'Настройте PTP IEEE 1588v2: ptp mode boundary, ptp profile power и ptp priority1 64.',
      hint: 'ptp mode boundary → ptp profile power → ptp priority1 64',
      accept: [
        { type: 'ot.industrial', device: 'ie1', ptpMode: 'boundary', ptpProfile: 'power', ptpPriority1: 64 },
      ],
    },
    {
      id: 'ot-prp',
      instruction:
        'Настройте дублирование кадров PRP: назначьте prp-channel-group 1 на GigabitEthernet0/1 и GigabitEthernet0/2.',
      hint: 'int gi0/1 → prp-channel-group 1 → int gi0/2 → prp-channel-group 1',
      accept: [{ type: 'ot.industrial', device: 'ie1', prpGroupId: 1, prpIfNames: ['GigabitEthernet0/1', 'GigabitEthernet0/2'] }],
    },
    {
      id: 'ot-macsec-cv',
      instruction:
        'Включите аппаратное канальное шифрование macsec на аплинке в DMZ (GigabitEthernet0/24) и активируйте сенсор DPI cybervision sensor enable.',
      hint: 'int gi0/24 → macsec → exit → cybervision sensor enable',
      accept: [
        { type: 'ot.industrial', device: 'ie1', macsecIfName: 'GigabitEthernet0/24', requireCyberVision: true },
      ],
    },
    {
      id: 'ot-save',
      instruction: 'Проверьте show ptp clock и show prp channel-group, затем сохраните конфигурацию в NVRAM.',
      hint: 'end → wr',
      accept: [{ type: 'config.saved', device: 'ie1' }],
    },
  ],
  goals: [
    { type: 'ot.industrial', device: 'ie1', ptpMode: 'boundary', ptpProfile: 'power', ptpPriority1: 64 },
    { type: 'ot.industrial', device: 'ie1', prpGroupId: 1, prpIfNames: ['GigabitEthernet0/1', 'GigabitEthernet0/2'] },
    { type: 'ot.industrial', device: 'ie1', macsecIfName: 'GigabitEthernet0/24', requireCyberVision: true },
    { type: 'config.saved', device: 'ie1' },
  ],
  successMessage:
    'На коммутаторе настроены PTP 1588v2, PRP-группа 1 на LAN-A/B, MACsec на аплинке и сенсор Cyber Vision.',
  nextScenarioId: 'arch-dc-vxlan-evpn-vpc',
};
