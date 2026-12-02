import { Scenario } from '../engine/types';

/**
 * Tier 09 · Периметр, VPN и Безопасность (CCIE Security / Edge)
 * 4 flagship production scenarios:
 *  9.1 · NAT/PAT Overload & Site-to-Site IPsec IKEv2 VPN (Tunnel0 VTI)
 *  9.2 · First-Hop Security (DHCP Snooping, DAI, IP Source Guard) & CoPP
 *  9.3 · Zone-Based Policy Firewall (ZBFW) & Strict uRPF Perimeter Defense
 *  9.4 · SOC/NOC Observability: NTP, Syslog, SNMPv3 AuthPriv & Flexible NetFlow
 */

export const secNatPatIpsecIkev2Scenario: Scenario = {
  id: 'sec-nat-pat-ipsec-ikev2',
  title: 'NAT/PAT Overload и Site-to-Site IPsec VPN (IKEv2 + Tunnel0)',
  brief: 'PAT ACL 10 для 10.10.0.0/24 (inside Gi0/1, outside Gi0/0). IKEv2 CORP-PROP/CORP-POL, AES-256/SHA256/DH14; CORP-TS/CORP-PROF и VTI Tunnel0 172.16.255.1/30 до 203.0.113.2. wr.',
  description:
    'На EDGE-GW-1 настройте PAT для сети 10.10.0.0/24 и локальную сторону IKEv2/IPsec VTI Tunnel0 (AES-256 / SHA256 / DH14). WAN-адрес EDGE — 203.0.113.1/30, адрес HQ — 203.0.113.2/30. Этот же адрес задан как next hop маршрута по умолчанию. Зачёт оценивает конфигурацию EDGE; параметры IPsec на HQ находятся за пределами задания.',
  vendor: 'cisco-ios',
  concepts: ['NAT/PAT Overload', 'IPsec IKEv2', 'VTI Tunnel0', 'Perimeter VPN'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'edgegw1',
    devices: {
      edgegw1: {
        id: 'edgegw1',
        hostname: 'EDGE-GW-1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        routes: [{ prefix: '0.0.0.0', prefixLen: 0, nextHop: '203.0.113.2' }],
        interfaces: {
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            description: 'ISP-WAN-OUTSIDE',
            ipv4: { address: '203.0.113.1', prefix: 30, mask: '255.255.255.252' },
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'BRANCH-LAN-INSIDE',
            ipv4: { address: '10.10.0.1', prefix: 24, mask: '255.255.255.0' },
          },
        },
      },
      hqgw: {
        id: 'hqgw',
        hostname: 'HQ-VPN-PEER',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        routes: [],
        interfaces: {
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            description: 'HQ-WAN-PEER',
            ipv4: { address: '203.0.113.2', prefix: 30, mask: '255.255.255.252' },
          },
        },
      },
    },
    links: [{ a: 'edgegw1', aIf: 'GigabitEthernet0/0', b: 'hqgw', bIf: 'GigabitEthernet0/0', up: true }],
  },
  steps: [
    {
      id: 'nat-pat-overload',
      instruction:
        'На EDGE-GW-1 создайте стандартный ACL 10 (permit 10.10.0.0 0.0.0.255), назначьте ip nat inside на Gi0/1, ip nat outside на Gi0/0 и включите PAT (ip nat inside source list 10 interface GigabitEthernet0/0 overload).',
      hint: 'access-list 10 permit 10.10.0.0 0.0.0.255 -> int Gi0/1 (ip nat inside) -> int Gi0/0 (ip nat outside) -> ip nat inside source list 10 interface GigabitEthernet0/0 overload',
      accept: [
        {
          type: 'nat.ipsec',
          device: 'edgegw1',
          natAclId: 10,
          natInsideIf: 'GigabitEthernet0/1',
          natOutsideIf: 'GigabitEthernet0/0',
        },
      ],
    },
    {
      id: 'ikev2-proposal-policy',
      instruction:
        'Настройте IKEv2 Phase 1: crypto ikev2 proposal CORP-PROP (encryption aes-cbc-256, integrity sha256, group 14) и привяжите его в crypto ikev2 policy CORP-POL (proposal CORP-PROP).',
      hint: 'crypto ikev2 proposal CORP-PROP -> encryption aes-cbc-256 -> integrity sha256 -> group 14 -> exit -> crypto ikev2 policy CORP-POL -> proposal CORP-PROP',
      accept: [
        {
          type: 'nat.ipsec',
          device: 'edgegw1',
          ikev2Proposal: 'CORP-PROP',
          ikev2Policy: 'CORP-POL',
        },
      ],
    },
    {
      id: 'ipsec-profile-tunnel0',
      instruction:
        'Настройте Phase 2 и VTI: crypto ipsec transform-set CORP-TS esp-aes 256 esp-sha256-hmac, crypto ipsec profile CORP-PROF (set transform-set CORP-TS) и настройте локальный interface Tunnel0 (172.16.255.1/30, source Gi0/0, destination 203.0.113.2, tunnel protection ipsec profile CORP-PROF, no shutdown).',
      hint: 'interface Tunnel0 -> ip address 172.16.255.1 255.255.255.252 -> tunnel source GigabitEthernet0/0 -> tunnel destination 203.0.113.2 -> tunnel protection ipsec profile CORP-PROF -> no shutdown',
      accept: [
        {
          type: 'nat.ipsec',
          device: 'edgegw1',
          transformSet: 'CORP-TS',
          ipsecProfile: 'CORP-PROF',
          tunnelIf: 'Tunnel0',
          tunnelDst: '203.0.113.2',
        },
      ],
    },
    {
      id: 'nat-ipsec-save',
      instruction: 'Сохраните конфигурацию периметрового шлюза в NVRAM (write memory) и при желании проверьте show crypto ikev2 sa / show ip nat translations.',
      hint: 'end -> write memory',
      accept: [{ type: 'config.saved', device: 'edgegw1' }],
    },
  ],
  goals: [
    {
      type: 'nat.ipsec',
      device: 'edgegw1',
      natAclId: 10,
      natInsideIf: 'GigabitEthernet0/1',
      natOutsideIf: 'GigabitEthernet0/0',
      ikev2Proposal: 'CORP-PROP',
      ikev2Policy: 'CORP-POL',
      transformSet: 'CORP-TS',
      ipsecProfile: 'CORP-PROF',
      tunnelIf: 'Tunnel0',
      tunnelDst: '203.0.113.2',
    },
    { type: 'config.saved', device: 'edgegw1' },
  ],
  successMessage:
    'На EDGE-GW-1 сохранены настройки PAT и локального интерфейса Tunnel0 с IKEv2/IPsec.',
  nextScenarioId: 'sec-campus-fhs-copp',
};

export const secCampusFhsCoppScenario: Scenario = {
  id: 'sec-campus-fhs-copp',
  title: 'First-Hop Security (DHCP Snooping, DAI, IPSG) и CoPP',
  brief: 'DHCP Snooping и DAI для VLAN 10,20, оба trust на Gi0/1. На Fa0/1 IPSG и DHCP ≤15 пакетов/с. Примените COPP-STRICT на входе control plane и выполните wr.',
  description:
    'Защитите кампусный коммутатор доступа ACCESS-SEC-1 от атак подмены DHCP-сервера, ARP-спуфинга, подделки IP-адресов и DoS-атак на CPU коммутатора (Control Plane Policing). На Fa0/1 настройте ограничение DHCP Snooping не более 15 пакетов/с и сохраните конфигурацию (wr).',
  vendor: 'cisco-ios',
  concepts: ['DHCP Snooping', 'Dynamic ARP Inspection (DAI)', 'IP Source Guard', 'CoPP'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'accsec1',
    devices: {
      accsec1: {
        id: 'accsec1',
        hostname: 'ACCESS-SEC-1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        vlans: {
          1: { id: 1, name: 'default', active: true },
          10: { id: 10, name: 'USERS', active: true },
          20: { id: 20, name: 'VOICE', active: true },
        },
        routes: [],
        qos: {
          classMaps: {
            'COPP-CRITICAL': { name: 'COPP-CRITICAL', matchDscp: ['cs6'] },
          },
          policyMaps: {
            'COPP-STRICT': {
              name: 'COPP-STRICT',
              classes: { 'COPP-CRITICAL': { bandwidthPercent: 25 } },
            },
          },
        },
        interfaces: {
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'UPLINK-TO-CORE-AND-DHCP',
            switchport: { mode: 'trunk', trunkAllowed: [10, 20] },
          },
          'FastEthernet0/1': {
            name: 'FastEthernet0/1',
            adminUp: true,
            description: 'WORKSTATION-UNTRUSTED',
            switchport: { mode: 'access', accessVlan: 10 },
          },
        },
      },
    },
    links: [],
  },
  steps: [
    {
      id: 'fhs-global',
      instruction:
        'Глобально включите DHCP Snooping (ip dhcp snooping), активируйте его на VLAN 10,20 (ip dhcp snooping vlan 10,20) и включите Dynamic ARP Inspection на тех же VLAN (ip arp inspection vlan 10,20).',
      hint: 'ip dhcp snooping -> ip dhcp snooping vlan 10,20 -> ip arp inspection vlan 10,20',
      accept: [
        {
          type: 'sec.fhsCopp',
          device: 'accsec1',
          requireDhcpSnooping: true,
          snoopingVlans: [10, 20],
          daiVlans: [10, 20],
        },
      ],
    },
    {
      id: 'fhs-trusted-uplink',
      instruction:
        'На аплинке GigabitEthernet0/1 (в сторону ядра и корпоративного DHCP-сервера) откройте доверие: ip dhcp snooping trust и ip arp inspection trust.',
      hint: 'interface GigabitEthernet0/1 -> ip dhcp snooping trust -> ip arp inspection trust',
      accept: [
        {
          type: 'sec.fhsCopp',
          device: 'accsec1',
          trustIf: 'GigabitEthernet0/1',
        },
      ],
    },
    {
      id: 'fhs-untrusted-access',
      instruction:
        'На пользовательском порту FastEthernet0/1 ограничьте DHCP-трафик значением не более 15 пакетов/с (ip dhcp snooping limit rate 15) и активируйте IP Source Guard (ip verify source).',
      hint: 'interface FastEthernet0/1 -> ip dhcp snooping limit rate 15 -> ip verify source',
      accept: [
        {
          type: 'sec.fhsCopp',
          device: 'accsec1',
          accessIf: 'FastEthernet0/1',
          maxRateLimit: 15,
          requireIpsg: true,
        },
      ],
    },
    {
      id: 'copp-attach',
      instruction:
        'Защитите CPU коммутатора политикой CoPP: перейдите в control-plane и привяжите преднастроенную политику service-policy input COPP-STRICT, затем сохраните конфиг (wr).',
      hint: 'control-plane -> service-policy input COPP-STRICT -> end -> write memory',
      accept: [
        { type: 'sec.fhsCopp', device: 'accsec1', coppPolicy: 'COPP-STRICT' },
        { type: 'config.saved', device: 'accsec1' },
      ],
    },
  ],
  goals: [
    {
      type: 'sec.fhsCopp',
      device: 'accsec1',
      requireDhcpSnooping: true,
      snoopingVlans: [10, 20],
      daiVlans: [10, 20],
      trustIf: 'GigabitEthernet0/1',
      accessIf: 'FastEthernet0/1',
      maxRateLimit: 15,
      requireIpsg: true,
      coppPolicy: 'COPP-STRICT',
    },
    { type: 'config.saved', device: 'accsec1' },
  ],
  successMessage:
    'Блестяще! Уровень доступа защищён полным стеком Cisco First-Hop Security (DHCP Snooping + DAI + IPSG) и политикой защиты управляющей плоскости CoPP.',
  nextScenarioId: 'sec-zbfw-urpf-perimeter',
};

export const secZbfwUrpfPerimeterScenario: Scenario = {
  id: 'sec-zbfw-urpf-perimeter',
  title: 'Zone-Based Firewall (ZBFW) и антиспуфинг uRPF на периметре',
  brief: 'Зоны Gi0/1 INSIDE, Gi0/0 OUTSIDE, Gi0/2 DMZ. Свяжите IN-TO-OUT-CMAP (TCP/UDP/ICMP) → IN-TO-OUT-PMAP (inspect) → IN-TO-OUT (INSIDE→OUTSIDE). Strict uRPF на Gi0/0. wr.',
  description:
    'Постройте межсетевой экран с контролем состояния (Stateful ZBFW) на маршрутизаторе FW-EDGE-1: разделите сеть на зоны INSIDE, OUTSIDE и DMZ, настройте инспекцию TCP/UDP/ICMP для транзита INSIDE → OUTSIDE и включите строгий Strict uRPF на внешнем интерфейсе.',
  vendor: 'cisco-ios',
  concepts: ['Zone-Based Firewall (ZBFW)', 'Stateful Inspection', 'Strict uRPF', 'DMZ'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'fwedge1',
    devices: {
      fwedge1: {
        id: 'fwedge1',
        hostname: 'FW-EDGE-1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        routes: [{ prefix: '0.0.0.0', prefixLen: 0, nextHop: '198.51.100.1' }],
        interfaces: {
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            description: 'ISP-OUTSIDE',
            ipv4: { address: '198.51.100.2', prefix: 30, mask: '255.255.255.252' },
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'CORP-INSIDE',
            ipv4: { address: '10.20.0.1', prefix: 24, mask: '255.255.255.0' },
          },
          'GigabitEthernet0/2': {
            name: 'GigabitEthernet0/2',
            adminUp: true,
            description: 'PUBLIC-DMZ',
            ipv4: { address: '172.16.50.1', prefix: 24, mask: '255.255.255.0' },
          },
        },
      },
    },
    links: [],
  },
  steps: [
    {
      id: 'zbfw-zones',
      instruction: 'Создайте три зоны безопасности: zone security INSIDE, zone security OUTSIDE и zone security DMZ.',
      hint: 'zone security INSIDE -> zone security OUTSIDE -> zone security DMZ',
      accept: [{ type: 'sec.zbfwUrpf', device: 'fwedge1', zones: ['INSIDE', 'OUTSIDE', 'DMZ'] }],
    },
    {
      id: 'zbfw-inspect-policy',
      instruction:
        'Создайте class-map type inspect match-any IN-TO-OUT-CMAP (match protocol tcp, match protocol udp, match protocol icmp), затем policy-map type inspect IN-TO-OUT-PMAP -> class type inspect IN-TO-OUT-CMAP -> inspect.',
      hint: 'class-map type inspect match-any IN-TO-OUT-CMAP -> match protocol tcp -> match protocol udp -> match protocol icmp -> exit -> policy-map type inspect IN-TO-OUT-PMAP -> class type inspect IN-TO-OUT-CMAP -> inspect',
      accept: [
        {
          type: 'sec.zbfwUrpf',
          device: 'fwedge1',
          inspectPolicy: 'IN-TO-OUT-PMAP',
          inspectClass: 'IN-TO-OUT-CMAP',
          inspectProtocols: ['tcp', 'udp', 'icmp'],
        },
      ],
    },
    {
      id: 'zbfw-zone-pair',
      instruction:
        'Свяжите зоны в однонаправленную пару: zone-pair security IN-TO-OUT source INSIDE destination OUTSIDE и примените service-policy type inspect IN-TO-OUT-PMAP.',
      hint: 'zone-pair security IN-TO-OUT source INSIDE destination OUTSIDE -> service-policy type inspect IN-TO-OUT-PMAP',
      accept: [
        {
          type: 'sec.zbfwUrpf',
          device: 'fwedge1',
          zonePairName: 'IN-TO-OUT',
          srcZone: 'INSIDE',
          dstZone: 'OUTSIDE',
          inspectPolicy: 'IN-TO-OUT-PMAP',
          inspectClass: 'IN-TO-OUT-CMAP',
          inspectProtocols: ['tcp', 'udp', 'icmp'],
        },
      ],
    },
    {
      id: 'zbfw-members-urpf',
      instruction:
        'Назначьте интерфейсы в зоны (Gi0/1 -> INSIDE, Gi0/2 -> DMZ, Gi0/0 -> OUTSIDE), включите Strict uRPF на внешнем Gi0/0 (ip verify unicast source reachable-via rx) и сохраните конфиг (wr).',
      hint: 'int Gi0/1 (zone-member security INSIDE) -> int Gi0/2 (zone-member security DMZ) -> int Gi0/0 (zone-member security OUTSIDE + ip verify unicast source reachable-via rx) -> end -> wr',
      accept: [
        {
          type: 'sec.zbfwUrpf',
          device: 'fwedge1',
          memberMap: {
            'GigabitEthernet0/1': 'INSIDE',
            'GigabitEthernet0/2': 'DMZ',
            'GigabitEthernet0/0': 'OUTSIDE',
          },
          urpfIf: 'GigabitEthernet0/0',
        },
        { type: 'config.saved', device: 'fwedge1' },
      ],
    },
  ],
  goals: [
    {
      type: 'sec.zbfwUrpf',
      device: 'fwedge1',
      zones: ['INSIDE', 'OUTSIDE', 'DMZ'],
      zonePairName: 'IN-TO-OUT',
      srcZone: 'INSIDE',
      dstZone: 'OUTSIDE',
      inspectPolicy: 'IN-TO-OUT-PMAP',
      inspectClass: 'IN-TO-OUT-CMAP',
      inspectProtocols: ['tcp', 'udp', 'icmp'],
      memberMap: {
        'GigabitEthernet0/1': 'INSIDE',
        'GigabitEthernet0/2': 'DMZ',
        'GigabitEthernet0/0': 'OUTSIDE',
      },
      urpfIf: 'GigabitEthernet0/0',
    },
    { type: 'config.saved', device: 'fwedge1' },
  ],
  successMessage:
    'Мощно! Межсетевой экран FW-EDGE-1 выполняет Stateful ZBFW-инспекцию между зонами и отбрасывает спуфинговые пакеты на границе через Strict uRPF.',
  nextScenarioId: 'sec-soc-netflow-snmpv3-audit',
};

export const secSocNetflowSnmpv3AuditScenario: Scenario = {
  id: 'sec-soc-netflow-snmpv3-audit',
  title: 'SOC/NOC Observability: Flexible NetFlow, SNMPv3 AuthPriv, Syslog и NTP',
  brief: 'NTP 10.10.0.10 prefer; Syslog 10.10.0.20 informational с Lo0. SNMPv3 AuthPriv NOC-RO/netops. NetFlow SOC-MON in Gi0/0, original-input через SOC-EXP на 10.10.0.30:2055 UDP. wr.',
  description:
    'Подключите узел ядра CORE-SOC-1 к корпоративному SIEM/SOC: синхронизируйте время по NTP, направьте аудит Syslog с Loopback0, разверните защищённый SNMPv3 AuthPriv (SHA + AES-128) без уязвимых community-строк и настройте экспорт телеметрии потоков через Flexible NetFlow v9.',
  vendor: 'cisco-ios',
  concepts: ['Flexible NetFlow', 'SNMPv3 AuthPriv', 'Syslog Audit', 'NTP', 'SOC Telemetry'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'coresoc1',
    devices: {
      coresoc1: {
        id: 'coresoc1',
        hostname: 'CORE-SOC-1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        routes: [],
        interfaces: {
          Loopback0: {
            name: 'Loopback0',
            adminUp: true,
            description: 'MGMT-SOURCE-ID',
            ipv4: { address: '10.255.1.1', prefix: 32, mask: '255.255.255.255' },
          },
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            description: 'CORE-TRAFFIC-UPLINK',
            ipv4: { address: '10.10.0.1', prefix: 24, mask: '255.255.255.0' },
          },
        },
      },
    },
    links: [],
  },
  steps: [
    {
      id: 'soc-ntp-syslog',
      instruction:
        'Настройте единую временную шкалу и SIEM-логирование: ntp server 10.10.0.10 prefer, logging host 10.10.0.20, logging trap informational и logging source-interface Loopback0.',
      hint: 'ntp server 10.10.0.10 prefer -> logging host 10.10.0.20 -> logging trap informational -> logging source-interface Loopback0',
      accept: [
        {
          type: 'soc.observability',
          device: 'coresoc1',
          ntpServer: '10.10.0.10',
          ntpPrefer: true,
          syslogHost: '10.10.0.20',
          syslogSourceIf: 'Loopback0',
          syslogTrap: 'informational',
        },
      ],
    },
    {
      id: 'soc-snmpv3',
      instruction:
        'Настройте защищённый SNMPv3 AuthPriv: snmp-server group NOC-RO v3 priv и snmp-server user netops NOC-RO v3 auth sha NetOpsAuth2026 priv aes 128 NetOpsPriv2026.',
      hint: 'snmp-server group NOC-RO v3 priv -> snmp-server user netops NOC-RO v3 auth sha NetOpsAuth2026 priv aes 128 NetOpsPriv2026',
      accept: [
        {
          type: 'soc.observability',
          device: 'coresoc1',
          snmpGroup: 'NOC-RO',
          snmpUser: 'netops',
        },
      ],
    },
    {
      id: 'soc-flexible-netflow',
      instruction:
        'Соберите Flexible NetFlow: flow exporter SOC-EXP (destination 10.10.0.30, transport udp 2055), flow monitor SOC-MON (exporter SOC-EXP, record netflow ipv4 original-input) и примените ip flow monitor SOC-MON input на GigabitEthernet0/0.',
      hint: 'flow exporter SOC-EXP -> destination 10.10.0.30 -> transport udp 2055 -> exit -> flow monitor SOC-MON -> exporter SOC-EXP -> record netflow ipv4 original-input -> int Gi0/0 -> ip flow monitor SOC-MON input',
      accept: [
        {
          type: 'soc.observability',
          device: 'coresoc1',
          flowExporter: 'SOC-EXP',
          flowCollectorIp: '10.10.0.30',
          flowCollectorPort: 2055,
          flowMonitor: 'SOC-MON',
          flowRecord: 'netflow ipv4 original-input',
          flowIf: 'GigabitEthernet0/0',
        },
      ],
    },
    {
      id: 'soc-save',
      instruction: 'Сохраните конфигурацию аудита и телеметрии в NVRAM (write memory).',
      hint: 'end -> write memory',
      accept: [{ type: 'config.saved', device: 'coresoc1' }],
    },
  ],
  goals: [
    {
      type: 'soc.observability',
      device: 'coresoc1',
      ntpServer: '10.10.0.10',
      ntpPrefer: true,
      syslogHost: '10.10.0.20',
      syslogSourceIf: 'Loopback0',
      syslogTrap: 'informational',
      snmpGroup: 'NOC-RO',
      snmpUser: 'netops',
      flowExporter: 'SOC-EXP',
      flowCollectorIp: '10.10.0.30',
      flowCollectorPort: 2055,
      flowMonitor: 'SOC-MON',
      flowRecord: 'netflow ipv4 original-input',
      flowIf: 'GigabitEthernet0/0',
    },
    { type: 'config.saved', device: 'coresoc1' },
  ],
  successMessage:
    'Идеально! Узел CORE-SOC-1 полностью интегрирован с SOC/NOC: точное время NTP, централизованный Syslog, шифрованный SNMPv3 AuthPriv и потоковая телеметрия Flexible NetFlow.',
};
