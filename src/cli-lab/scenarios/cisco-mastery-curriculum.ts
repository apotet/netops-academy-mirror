import type { DeviceState, Scenario } from '../engine/types';

/**
 * Progressive Cisco IOS Mastery Curriculum (Zero -> Enterprise Architect).
 * 13 brand-new hands-on scenarios covering IOS Foundations, Hardening & SSH,
 * L2 Port-Security & Native VLAN, LACP EtherChannel, STP Root Design,
 * Router-on-a-Stick, Branch-HQ Static Routing, OSPF Area 0, DHCP + Extended ACL,
 * HSRP Redundancy, and the Full Enterprise Core Capstone Exam.
 */

// ── TIER 1: ОСНОВЫ CISCO IOS (С НУЛЯ) ─────────────────────────────────────────

export const iosBasicsPassportNvramScenario: Scenario = {
  id: 'ios-basics-passport-nvram',
  title: '1.3 · Паспорт коммутатора: Hostname, Description, Banner и сохранение NVRAM',
  brief: 'Назовите коммутатор SW-FLOOR-1, добавьте баннер MOTD, подпишите Gi0/1 (Uplink) и Fa0/1 (PC). Сохраните конфигурацию (wr).',
  description:
    'Новый коммутатор только что извлекли из коробки и установили в стойку доступа. Задайте ему корпоративное имя SW-FLOOR-1, подпишите аплинк и клиентский порт через description, добавьте юридический баннер MOTD и обязательно сохраните конфигурацию в NVRAM, чтобы она пережила перезагрузку.',
  vendor: 'cisco-ios',
  concepts: ['ios-basics', 'hostname', 'description', 'banner', 'persistence'],
  difficulty: 1,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'sw1',
    devices: {
      sw1: {
        id: 'sw1',
        hostname: 'Switch',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        interfaces: {
          'FastEthernet0/1': { name: 'FastEthernet0/1', adminUp: true, switchport: { mode: 'access', accessVlan: 1 } },
          'FastEthernet0/2': { name: 'FastEthernet0/2', adminUp: false, switchport: { mode: 'access', accessVlan: 1 } },
          'GigabitEthernet0/1': { name: 'GigabitEthernet0/1', adminUp: true, switchport: { mode: 'unset' } },
        },
        vlans: { 1: { id: 1, name: 'default', active: true } },
        routes: [],
      },
      pc1: {
        id: 'pc1',
        hostname: 'PC-1',
        vendor: 'linux-host',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        interfaces: {
          eth0: { name: 'eth0', adminUp: true, ipv4: { address: '192.168.1.10', prefix: 24, mask: '255.255.255.0' } },
        },
        vlans: {},
        routes: [],
      },
    },
    links: [{ a: 'sw1', aIf: 'FastEthernet0/1', b: 'pc1', bIf: 'eth0', up: true }],
  },
  steps: [
    {
      id: 'passport-hostname',
      instruction: 'Войдите в привилегированный и глобальный режимы и переименуйте коммутатор в SW-FLOOR-1.',
      hint: 'enable → configure terminal → hostname SW-FLOOR-1',
      accept: [{ type: 'hostname', device: 'sw1', hostname: 'SW-FLOOR-1' }],
    },
    {
      id: 'passport-banner',
      instruction: 'Добавьте предупреждающий баннер при входе (banner motd).',
      hint: 'banner motd #Authorized Access Only#',
      accept: [{ type: 'device.banner', device: 'sw1' }],
    },
    {
      id: 'passport-descriptions',
      instruction: 'Подпишите аплинк GigabitEthernet0/1 (укажите в описании слово Uplink) и порт FastEthernet0/1 (укажите PC).',
      hint: 'interface gi0/1 → description Uplink-Core → exit → interface fa0/1 → description Office-PC',
      accept: [
        { type: 'if.description', device: 'sw1', ifName: 'GigabitEthernet0/1', contains: 'Uplink' },
        { type: 'if.description', device: 'sw1', ifName: 'FastEthernet0/1', contains: 'PC' },
      ],
    },
    {
      id: 'passport-save',
      instruction: 'Вернитесь в привилегированный режим (end) и сохраните running-config в startup-config.',
      hint: 'end → copy running-config startup-config (или wr)',
      accept: [{ type: 'config.saved', device: 'sw1' }],
    },
  ],
  goals: [
    { type: 'hostname', device: 'sw1', hostname: 'SW-FLOOR-1' },
    { type: 'device.banner', device: 'sw1' },
    { type: 'if.description', device: 'sw1', ifName: 'GigabitEthernet0/1', contains: 'Uplink' },
    { type: 'if.description', device: 'sw1', ifName: 'FastEthernet0/1', contains: 'PC' },
    { type: 'config.saved', device: 'sw1' },
  ],
  successMessage: 'Отличный старт! Коммутатор промаркирован, порты задокументированы, конфиг сохранён в NVRAM.',
};

export const iosBasicsCdpPortRecoveryScenario: Scenario = {
  id: 'ios-basics-cdp-port-recovery',
  title: '1.4 · Аварийное восстановление портов и диагностика соседей CDP',
  brief: 'Включите аплинк Gi0/1 на SW-ACCESS, укажите SW-CORE в description и выполните wr.',
  description:
    'На время перекоммутации в серверной аплинк SW-ACCESS к SW-CORE административно отключили. Найдите выключенный порт через show ip interface brief, включите его (no shutdown), подпишите соседа в description и сохраните конфигурацию. После включения вручную проверьте появление SW-CORE командой show cdp neighbors.',
  vendor: 'cisco-ios',
  concepts: ['ios-basics', 'cdp', 'show', 'interface-admin', 'description'],
  difficulty: 1,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'sw1',
    devices: {
      sw1: {
        id: 'sw1',
        hostname: 'SW-ACCESS',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        interfaces: {
          'FastEthernet0/1': { name: 'FastEthernet0/1', adminUp: true, switchport: { mode: 'access', accessVlan: 1 } },
          'GigabitEthernet0/1': { name: 'GigabitEthernet0/1', adminUp: false, switchport: { mode: 'trunk', trunkAllowed: [1, 10] } },
        },
        vlans: { 1: { id: 1, name: 'default', active: true }, 10: { id: 10, name: 'OFFICE', active: true } },
        routes: [],
      },
      sw2: {
        id: 'sw2',
        hostname: 'SW-CORE',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        interfaces: {
          'GigabitEthernet0/1': { name: 'GigabitEthernet0/1', adminUp: true, switchport: { mode: 'trunk', trunkAllowed: [1, 10] } },
        },
        vlans: { 1: { id: 1, name: 'default', active: true }, 10: { id: 10, name: 'OFFICE', active: true } },
        routes: [],
      },
    },
    links: [{ a: 'sw1', aIf: 'GigabitEthernet0/1', b: 'sw2', bIf: 'GigabitEthernet0/1', up: true }],
  },
  steps: [
    {
      id: 'cdp-inspect',
      instruction: 'На SW-ACCESS проверьте статус портов командой show ip interface brief и убедитесь, что show cdp neighbors пока пуст.',
      hint: 'show ip interface brief → show cdp neighbors',
      accept: [],
    },
    {
      id: 'cdp-up',
      instruction: 'Включите аплинк GigabitEthernet0/1 командой no shutdown и вручную проверьте появление SW-CORE в show cdp neighbors.',
      hint: 'enable → conf t → int gi0/1 → no shutdown → do show cdp neighbors',
      accept: [{ type: 'if.admin', device: 'sw1', ifName: 'GigabitEthernet0/1', up: true }],
    },
    {
      id: 'cdp-desc',
      instruction: 'Подпишите интерфейс GigabitEthernet0/1, указав имя соседа SW-CORE в description, и сохраните конфигурацию.',
      hint: 'description Link-to-SW-CORE → end → wr',
      accept: [
        { type: 'if.description', device: 'sw1', ifName: 'GigabitEthernet0/1', contains: 'SW-CORE' },
        { type: 'config.saved', device: 'sw1' },
      ],
    },
  ],
  goals: [
    { type: 'if.admin', device: 'sw1', ifName: 'GigabitEthernet0/1', up: true },
    { type: 'if.description', device: 'sw1', ifName: 'GigabitEthernet0/1', contains: 'SW-CORE' },
    { type: 'config.saved', device: 'sw1' },
  ],
  successMessage: 'Аплинк административно включён, описание SW-CORE задано, конфигурация сохранена.',
};

export const iosBasicsHardeningMgmtScenario: Scenario = {
  id: 'ios-basics-hardening-mgmt',
  title: '1.5 · Базовая защита доступа: Enable Secret, обфускация паролей и Default Gateway',
  brief: 'Настройте enable secret и service password-encryption. Поднимите Vlan1 с IP 10.99.0.10/24, задайте шлюз 10.99.0.1 и выполните wr.',
  description:
    'Подготовьте L2-коммутатор SW-MGMT к работе в корпоративной сети управления: защитите вход в privileged mode (enable secret), включите обфускацию поддерживаемых паролей (service password-encryption), назначьте IP на SVI Vlan1 (10.99.0.10/24), укажите шлюз управления ip default-gateway 10.99.0.1 и сохраните конфигурацию командой wr.',
  vendor: 'cisco-ios',
  concepts: ['ios-basics', 'security', 'enable-secret', 'management', 'default-gateway'],
  difficulty: 1,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'sw1',
    devices: {
      sw1: {
        id: 'sw1',
        hostname: 'SW-MGMT',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        interfaces: {
          'FastEthernet0/1': { name: 'FastEthernet0/1', adminUp: true, switchport: { mode: 'access', accessVlan: 1 } },
          'Vlan1': { name: 'Vlan1', adminUp: false },
        },
        vlans: { 1: { id: 1, name: 'default', active: true } },
        routes: [],
      },
    },
    links: [],
  },
  steps: [
    {
      id: 'hardening-secret',
      instruction: 'Перейдите в conf t, задайте enable secret (минимум 4 символа) и включите обфускацию поддерживаемых паролей через service password-encryption.',
      hint: 'enable → conf t → enable secret NetOps2026 → service password-encryption',
      accept: [
        { type: 'device.enableSecret', device: 'sw1' },
        { type: 'device.passwordEncryption', device: 'sw1' },
      ],
    },
    {
      id: 'hardening-svi',
      instruction: 'Настройте интерфейс Vlan1 с адресом 10.99.0.10 255.255.255.0 и включите его (no shutdown).',
      hint: 'interface vlan 1 → ip address 10.99.0.10 255.255.255.0 → no shutdown → exit',
      accept: [
        { type: 'if.ipv4', device: 'sw1', ifName: 'Vlan1', address: '10.99.0.10', prefix: 24 },
        { type: 'if.admin', device: 'sw1', ifName: 'Vlan1', up: true },
      ],
    },
    {
      id: 'hardening-gw',
      instruction: 'Настройте ip default-gateway 10.99.0.1, чтобы коммутатор отвечал администраторам из других подсетей, и сохраните конфиг.',
      hint: 'ip default-gateway 10.99.0.1 → end → wr',
      accept: [
        { type: 'device.defaultGateway', device: 'sw1', gateway: '10.99.0.1' },
        { type: 'config.saved', device: 'sw1' },
      ],
    },
  ],
  goals: [
    { type: 'device.enableSecret', device: 'sw1' },
    { type: 'device.passwordEncryption', device: 'sw1' },
    { type: 'if.ipv4', device: 'sw1', ifName: 'Vlan1', address: '10.99.0.10', prefix: 24 },
    { type: 'if.admin', device: 'sw1', ifName: 'Vlan1', up: true },
    { type: 'device.defaultGateway', device: 'sw1', gateway: '10.99.0.1' },
    { type: 'config.saved', device: 'sw1' },
  ],
  successMessage: 'Enable secret, обфускация паролей, адрес SVI и шлюз управления настроены и сохранены.',
};

export const iosBasicsSshVtyScenario: Scenario = {
  id: 'ios-basics-ssh-vty',
  title: '1.6 · Безопасное управление по SSHv2: VTY, локальный админ и запрет Telnet',
  brief: 'R-EDGE: SSHv2, RSA, corp.local, admin privilege 15. VTY 0–4: login local, только SSH, exec-timeout 5 0. Сохраните (wr).',
  description:
    'Передавать пароли открытым текстом по Telnet недопустимо. Настройте полноценный SSHv2 на R-EDGE: задайте домен corp.local, создайте учётную запись admin с privilege 15, сгенерируйте ключи RSA и включите ip ssh version 2. На линиях line vty 0 4 задайте login local, transport input ssh и exec-timeout 5 0. Сохраните конфигурацию командой wr.',
  vendor: 'cisco-ios',
  concepts: ['ios-basics', 'ssh', 'vty', 'security'],
  difficulty: 1,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'r1',
    devices: {
      r1: {
        id: 'r1',
        hostname: 'R-EDGE',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        interfaces: {
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            ipv4: { address: '10.0.0.1', prefix: 24, mask: '255.255.255.0' },
          },
        },
        vlans: {},
        routes: [],
      },
    },
    links: [],
  },
  steps: [
    {
      id: 'ssh-domain-user',
      instruction: 'Задайте доменное имя corp.local и локального администратора admin с privilege 15.',
      hint: 'enable → conf t → ip domain-name corp.local → username admin privilege 15 secret StrongPass1',
      accept: [],
    },
    {
      id: 'ssh-crypto-v2',
      instruction: 'Сгенерируйте RSA-ключи и активируйте SSH версии 2.',
      hint: 'crypto key generate rsa modulus 2048 → ip ssh version 2',
      accept: [],
    },
    {
      id: 'ssh-vty',
      instruction: 'Настройте line vty 0 4: включите login local, разрешите только SSH (transport input ssh) и задайте exec-timeout 5 0 (5 минут). Затем сохраните конфигурацию командой wr.',
      hint: 'line vty 0 4 → login local → transport input ssh → exec-timeout 5 0 → end → wr',
      accept: [
        { type: 'device.sshReady', device: 'r1', domainName: 'corp.local', username: 'admin', userPrivilege: 15, requireRsa: true, execTimeoutMinutes: 5 },
        { type: 'config.saved', device: 'r1' },
      ],
    },
  ],
  goals: [
    { type: 'device.sshReady', device: 'r1', domainName: 'corp.local', username: 'admin', userPrivilege: 15, requireRsa: true, execTimeoutMinutes: 5 },
    { type: 'config.saved', device: 'r1' },
  ],
  successMessage: 'SSHv2 настроен по стандарту безопасности, небезопасный Telnet полностью отключён!',
};

// ── TIER 2: L2 ЗАЩИТА ДОСТУПА ─────────────────────────────────────────────────

export const l2PortSecurityNativeVlanScenario: Scenario = {
  id: 'l2-port-security-native-vlan',
  title: '2.6 · Защита уровня доступа: Port-Security, Sticky MAC, BPDU Guard и Native VLAN',
  brief: 'На SW-SEC настройте Fa0/1: access VLAN 20, Port-Security (2 MAC, restrict, sticky), PortFast и BPDU Guard. На trunk Gi0/1 задайте native VLAN 99.',
  description:
    'На коммутаторе доступа SW-SEC переведите Fa0/1 в access VLAN 20 и настройте Port-Security (maximum 2, violation restrict, sticky MAC), PortFast и BPDU Guard. На транке Gi0/1 смените native VLAN с 1 на 99. К Gi0/1 не подключён второй коммутатор: стенд проверяет только локальную конфигурацию SW-SEC. В выводе порт может оставаться down.',
  vendor: 'cisco-ios',
  concepts: ['vlan', 'trunk', 'port-security', 'bpduguard', 'native-vlan', 'security'],
  difficulty: 2,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'sw1',
    devices: {
      sw1: {
        id: 'sw1',
        hostname: 'SW-SEC',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        interfaces: {
          'FastEthernet0/1': { name: 'FastEthernet0/1', adminUp: true, switchport: { mode: 'access', accessVlan: 1 } },
          'GigabitEthernet0/1': { name: 'GigabitEthernet0/1', adminUp: true, switchport: { mode: 'trunk', trunkAllowed: [1, 20, 99] } },
        },
        vlans: {
          1: { id: 1, name: 'default', active: true },
          20: { id: 20, name: 'USERS', active: true },
          99: { id: 99, name: 'NATIVE_UNUSED', active: true },
        },
        routes: [],
      },
      pc1: {
        id: 'pc1',
        hostname: 'PC-USER',
        vendor: 'linux-host',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        interfaces: {
          eth0: { name: 'eth0', adminUp: true, ipv4: { address: '10.20.0.15', prefix: 24, mask: '255.255.255.0' } },
        },
        vlans: {},
        routes: [],
      },
    },
    links: [{ a: 'sw1', aIf: 'FastEthernet0/1', b: 'pc1', bIf: 'eth0', up: true }],
  },
  steps: [
    {
      id: 'sec-access',
      instruction: 'Переведите FastEthernet0/1 в access VLAN 20.',
      hint: 'enable → conf t → int fa0/1 → switchport mode access → switchport access vlan 20',
      accept: [{ type: 'if.accessVlan', device: 'sw1', ifName: 'FastEthernet0/1', vlanId: 20 }],
    },
    {
      id: 'sec-portsec',
      instruction: 'На Fa0/1 включите switchport port-security: maximum 2, violation restrict и mac-address sticky.',
      hint: 'switchport port-security → switchport port-security maximum 2 → switchport port-security violation restrict → switchport port-security mac-address sticky',
      accept: [
        { type: 'if.portSecurity', device: 'sw1', ifName: 'FastEthernet0/1', max: 2, violation: 'restrict', sticky: true },
      ],
    },
    {
      id: 'sec-edge',
      instruction: 'На том же порту Fa0/1 активируйте spanning-tree portfast и spanning-tree bpduguard enable.',
      hint: 'spanning-tree portfast → spanning-tree bpduguard enable → exit',
      accept: [{ type: 'if.stpEdge', device: 'sw1', ifName: 'FastEthernet0/1', portfast: true, bpduguard: true }],
    },
    {
      id: 'sec-native',
      instruction: 'На магистральном порту GigabitEthernet0/1 задайте Native VLAN 99. Проверьте столбец Native vlan в show interfaces trunk.',
      hint: 'int gi0/1 → switchport trunk native vlan 99 → end → show interfaces trunk',
      accept: [{ type: 'if.nativeVlan', device: 'sw1', ifName: 'GigabitEthernet0/1', vlanId: 99 }],
    },
  ],
  goals: [
    { type: 'if.accessVlan', device: 'sw1', ifName: 'FastEthernet0/1', vlanId: 20 },
    { type: 'if.portSecurity', device: 'sw1', ifName: 'FastEthernet0/1', max: 2, violation: 'restrict', sticky: true },
    { type: 'if.stpEdge', device: 'sw1', ifName: 'FastEthernet0/1', portfast: true, bpduguard: true },
    { type: 'if.nativeVlan', device: 'sw1', ifName: 'GigabitEthernet0/1', vlanId: 99 },
  ],
  successMessage: 'На SW-SEC настроены access VLAN 20, Port-Security, PortFast и BPDU Guard. Локальная native VLAN на Gi0/1 — 99.',
};

// ── TIER 3: АГРЕГАЦИЯ И STP ───────────────────────────────────────────────────

export const l2EtherchannelLacpScenario: Scenario = {
  id: 'l2-etherchannel-lacp',
  title: '3.1 · EtherChannel (LACP): агрегация двойного аплинка в Port-Channel1',
  brief: 'На SW1 и SW2 объедините Fa0/23 и Fa0/24 в LACP-группу 1 (active). Настройте Po1 как trunk с VLAN 10 и 20.',
  description:
    'Между SW1 и SW2 проложены два параллельных линка через Fa0/23 и Fa0/24. На обоих коммутаторах настройте эти порты как активные участники LACP-группы 1, а Port-channel1 как trunk с VLAN 10 и 20. Зачёт проверяет локальную конфигурацию на обоих устройствах. Согласование LACP и передача трафика через агрегат в модели отсутствуют.',
  vendor: 'cisco-ios',
  concepts: ['etherchannel', 'lacp', 'trunk', 'stp'],
  difficulty: 2,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'sw1',
    devices: {
      sw1: {
        id: 'sw1',
        hostname: 'SW1',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        interfaces: {
          'FastEthernet0/23': { name: 'FastEthernet0/23', adminUp: true, switchport: { mode: 'trunk', trunkAllowed: [10, 20] } },
          'FastEthernet0/24': { name: 'FastEthernet0/24', adminUp: true, switchport: { mode: 'trunk', trunkAllowed: [10, 20] } },
        },
        vlans: {
          1: { id: 1, name: 'default', active: true },
          10: { id: 10, name: 'CORP', active: true },
          20: { id: 20, name: 'VOICE', active: true },
        },
        routes: [],
      },
      sw2: {
        id: 'sw2',
        hostname: 'SW2',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        interfaces: {
          'FastEthernet0/23': { name: 'FastEthernet0/23', adminUp: true, switchport: { mode: 'trunk', trunkAllowed: [10, 20] } },
          'FastEthernet0/24': { name: 'FastEthernet0/24', adminUp: true, switchport: { mode: 'trunk', trunkAllowed: [10, 20] } },
        },
        vlans: {
          1: { id: 1, name: 'default', active: true },
          10: { id: 10, name: 'CORP', active: true },
          20: { id: 20, name: 'VOICE', active: true },
        },
        routes: [],
      },
    },
    links: [
      { a: 'sw1', aIf: 'FastEthernet0/23', b: 'sw2', bIf: 'FastEthernet0/23', up: true },
      { a: 'sw1', aIf: 'FastEthernet0/24', b: 'sw2', bIf: 'FastEthernet0/24', up: true },
    ],
  },
  steps: [
    {
      id: 'lacp-sw1',
      instruction: 'На SW1 добавьте Fa0/23 и Fa0/24 в channel-group 1 mode active.',
      hint: 'conf t → int fa0/23 → channel-group 1 mode active → int fa0/24 → channel-group 1 mode active',
      accept: [
        { type: 'if.channelGroup', device: 'sw1', ifName: 'FastEthernet0/23', groupId: 1, mode: 'active' },
        { type: 'if.channelGroup', device: 'sw1', ifName: 'FastEthernet0/24', groupId: 1, mode: 'active' },
      ],
    },
    {
      id: 'lacp-po1-sw1',
      instruction: 'На SW1 настройте Port-channel1 в режиме trunk с разрешёнными VLAN 10,20. Полная запись списка — только для нового выделенного транка. На рабочем транке добавляйте VLAN через add.',
      hint: 'int po1 → switchport mode trunk → switchport trunk allowed vlan 10,20 → end → show etherchannel summary',
      accept: [{ type: 'if.trunkAllowed', device: 'sw1', ifName: 'Port-channel1', vlans: [10, 20] }],
    },
    {
      id: 'lacp-sw2',
      instruction: 'Переключитесь на SW2 (в шапке консоли или на схеме), соберите аналогичный LACP channel-group 1 mode active и настройте Port-channel1 trunk для VLAN 10,20. Полная запись списка — только для нового выделенного транка. На рабочем транке добавляйте VLAN через add.',
      hint: 'На SW2: conf t → int fa0/23 → channel-group 1 mode active → int fa0/24 → channel-group 1 mode active → int po1 → switchport mode trunk → switchport trunk allowed vlan 10,20',
      accept: [
        { type: 'if.channelGroup', device: 'sw2', ifName: 'FastEthernet0/23', groupId: 1, mode: 'active' },
        { type: 'if.channelGroup', device: 'sw2', ifName: 'FastEthernet0/24', groupId: 1, mode: 'active' },
        { type: 'if.trunkAllowed', device: 'sw2', ifName: 'Port-channel1', vlans: [10, 20] },
      ],
    },
  ],
  goals: [
    { type: 'if.channelGroup', device: 'sw1', ifName: 'FastEthernet0/23', groupId: 1, mode: 'active' },
    { type: 'if.channelGroup', device: 'sw1', ifName: 'FastEthernet0/24', groupId: 1, mode: 'active' },
    { type: 'if.trunkAllowed', device: 'sw1', ifName: 'Port-channel1', vlans: [10, 20] },
    { type: 'if.channelGroup', device: 'sw2', ifName: 'FastEthernet0/23', groupId: 1, mode: 'active' },
    { type: 'if.channelGroup', device: 'sw2', ifName: 'FastEthernet0/24', groupId: 1, mode: 'active' },
    { type: 'if.trunkAllowed', device: 'sw2', ifName: 'Port-channel1', vlans: [10, 20] },
  ],
  successMessage: 'На SW1 и SW2 настроены участники LACP-группы 1 и Port-channel1 с VLAN 10 и 20.',
};

export const stpRootElectionScenario: Scenario = {
  id: 'stp-root-election-cost-tuning',
  title: '3.2 · Дизайн Spanning Tree: Primary/Secondary Root Bridge и защита Edge-портов',
  brief: 'Задайте STP priority 4096 на Core-1 и 8192 на Core-2. На Access-1 включите PortFast и BPDU Guard на Fa0/1.',
  description:
    'Корень STP определяется по наименьшему Bridge ID. При равном приоритете 32768 выигрывает Access-1 с наименьшим MAC-адресом. Настройте Core-1 как основной Root Bridge с приоритетом 4096, Core-2 как резервный с приоритетом 8192 и включите PortFast и BPDU Guard на Fa0/1 коммутатора Access-1. Отдельно проверьте корень и роли портов командой show spanning-tree.',
  vendor: 'cisco-ios',
  concepts: ['stp', 'root-bridge', 'portfast', 'bpduguard'],
  difficulty: 2,
  modesAllowed: ['learn', 'drill', 'task'],
  allowLinkToggle: true,
  initialState: {
    activeDeviceId: 'core1',
    devices: {
      core1: {
        id: 'core1',
        hostname: 'Core-1',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        stp: { priority: 32768, mac: '02:00:00:00:00:30' },
        interfaces: {
          'FastEthernet0/23': { name: 'FastEthernet0/23', adminUp: true, switchport: { mode: 'trunk', trunkAllowed: [1, 10] } },
          'FastEthernet0/24': { name: 'FastEthernet0/24', adminUp: true, switchport: { mode: 'trunk', trunkAllowed: [1, 10] } },
        },
        vlans: { 1: { id: 1, name: 'default', active: true }, 10: { id: 10, name: 'OFFICE', active: true } },
        routes: [],
      },
      core2: {
        id: 'core2',
        hostname: 'Core-2',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        stp: { priority: 32768, mac: '02:00:00:00:00:20' },
        interfaces: {
          'FastEthernet0/23': { name: 'FastEthernet0/23', adminUp: true, switchport: { mode: 'trunk', trunkAllowed: [1, 10] } },
          'FastEthernet0/24': { name: 'FastEthernet0/24', adminUp: true, switchport: { mode: 'trunk', trunkAllowed: [1, 10] } },
        },
        vlans: { 1: { id: 1, name: 'default', active: true }, 10: { id: 10, name: 'OFFICE', active: true } },
        routes: [],
      },
      acc1: {
        id: 'acc1',
        hostname: 'Access-1',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        stp: { priority: 32768, mac: '02:00:00:00:00:10' },
        interfaces: {
          'FastEthernet0/1': { name: 'FastEthernet0/1', adminUp: true, switchport: { mode: 'access', accessVlan: 10 } },
          'FastEthernet0/23': { name: 'FastEthernet0/23', adminUp: true, switchport: { mode: 'trunk', trunkAllowed: [1, 10] } },
          'FastEthernet0/24': { name: 'FastEthernet0/24', adminUp: true, switchport: { mode: 'trunk', trunkAllowed: [1, 10] } },
        },
        vlans: { 1: { id: 1, name: 'default', active: true }, 10: { id: 10, name: 'OFFICE', active: true } },
        routes: [],
      },
    },
    links: [
      { a: 'core1', aIf: 'FastEthernet0/24', b: 'core2', bIf: 'FastEthernet0/24', up: true },
      { a: 'core1', aIf: 'FastEthernet0/23', b: 'acc1', bIf: 'FastEthernet0/23', up: true },
      { a: 'core2', aIf: 'FastEthernet0/23', b: 'acc1', bIf: 'FastEthernet0/24', up: true },
    ],
  },
  steps: [
    {
      id: 'stp-primary',
      instruction: 'На Core-1 проверьте show spanning-tree (сейчас Root — Access-1 из-за меньшего MAC!) и задайте Core-1 приоритет 4096.',
      hint: 'show spanning-tree → conf t → spanning-tree vlan 1 priority 4096',
      accept: [{ type: 'stp.bridgePriority', device: 'core1', priority: 4096 }],
    },
    {
      id: 'stp-secondary',
      instruction: 'Переключитесь на Core-2 и назначьте ему резервный приоритет 8192.',
      hint: 'На Core-2: conf t → spanning-tree vlan 1 priority 8192',
      accept: [{ type: 'stp.bridgePriority', device: 'core2', priority: 8192 }],
    },
    {
      id: 'stp-edge',
      instruction: 'На Access-1 защитите клиентский порт FastEthernet0/1 командами spanning-tree portfast и spanning-tree bpduguard enable.',
      hint: 'На Access-1: conf t → int fa0/1 → spanning-tree portfast → spanning-tree bpduguard enable',
      accept: [{ type: 'if.stpEdge', device: 'acc1', ifName: 'FastEthernet0/1', portfast: true, bpduguard: true }],
    },
  ],
  goals: [
    { type: 'stp.bridgePriority', device: 'core1', priority: 4096 },
    { type: 'stp.bridgePriority', device: 'core2', priority: 8192 },
    { type: 'if.stpEdge', device: 'acc1', ifName: 'FastEthernet0/1', portfast: true, bpduguard: true },
  ],
  successMessage: 'Детерминированная топология STP построена: Core-1 стал Root Bridge, Core-2 готов к подхвату, край защищён.',
};

// ── TIER 4: L3, INTER-VLAN & STATIC ROUTING ───────────────────────────────────

function routerOnAStickClient(id: string, hostname: string, address: string, gateway: string): DeviceState {
  return {
    id, hostname, vendor: 'linux-host', privilege: 15, modeCtx: { mode: 'exec' },
    interfaces: { eth0: { name: 'eth0', adminUp: true, ipv4: { address, prefix: 24, mask: '255.255.255.0' } } },
    vlans: {},
    routes: [{ prefix: '0.0.0.0', prefixLen: 0, nextHop: gateway }],
  };
}

const roasTrunkUp: Scenario['goals'][number] = {
  type: 'if.admin', device: 'sw1', ifName: 'FastEthernet0/24', up: true,
};
const roasClientPath: Scenario['goals'][number] = {
  type: 'ipv4.hostReachable', fromHost: 'pc1', toHost: 'pc2', viaRouter: 'r1',
};

export const l3RouterOnAStickScenario: Scenario = {
  id: 'l3-router-on-a-stick',
  title: '4.4 · Router-on-a-Stick: Inter-VLAN маршрутизация через 802.1Q сабинтерфейсы',
  brief: 'Поднимите R1 Gi0/0 и SW1 Fa0/24 (trunk 10,20). На R1 настройте Gi0/0.10 и .20 с тегами 10/20 и адресами 10.10.10.1/24 и 10.10.20.1/24. Обеспечьте связь PC1↔PC2 через R1.',
  description:
    'R1 соединён портом Gi0/0 с Fa0/24 на SW1. PC1 подключён к VLAN 10, PC2 — к VLAN 20, шлюзы клиентов уже заданы. Настройте Router-on-a-Stick: оба конца аплинка должны быть административно включены, Fa0/24 должен быть trunk для VLAN 10 и 20, а сабинтерфейсы R1 должны иметь адреса 10.10.10.1/24 и 10.10.20.1/24 с тегами своих VLAN. Зачёт проверяет конфигурацию и модельный IPv4-путь между ПК.',
  vendor: 'cisco-ios',
  concepts: ['inter-vlan', 'router-on-a-stick', 'dot1q', 'trunk'],
  difficulty: 2,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'r1',
    devices: {
      pc1: routerOnAStickClient('pc1', 'PC1', '10.10.10.11', '10.10.10.1'),
      pc2: routerOnAStickClient('pc2', 'PC2', '10.10.20.12', '10.10.20.1'),
      r1: {
        id: 'r1',
        hostname: 'R1',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        ipRouting: true,
        interfaces: {
          'GigabitEthernet0/0': { name: 'GigabitEthernet0/0', adminUp: false },
        },
        vlans: {},
        routes: [],
      },
      sw1: {
        id: 'sw1',
        hostname: 'SW1',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        interfaces: {
          'FastEthernet0/1': { name: 'FastEthernet0/1', adminUp: true, switchport: { mode: 'access', accessVlan: 10 } },
          'FastEthernet0/2': { name: 'FastEthernet0/2', adminUp: true, switchport: { mode: 'access', accessVlan: 20 } },
          'FastEthernet0/24': { name: 'FastEthernet0/24', adminUp: true, switchport: { mode: 'access', accessVlan: 1 } },
        },
        vlans: {
          1: { id: 1, name: 'default', active: true },
          10: { id: 10, name: 'STAFF', active: true },
          20: { id: 20, name: 'FINANCE', active: true },
        },
        routes: [],
      },
    },
    links: [
      { a: 'r1', aIf: 'GigabitEthernet0/0', b: 'sw1', bIf: 'FastEthernet0/24', up: true },
      { a: 'pc1', aIf: 'eth0', b: 'sw1', bIf: 'FastEthernet0/1', up: true },
      { a: 'pc2', aIf: 'eth0', b: 'sw1', bIf: 'FastEthernet0/2', up: true },
    ],
  },
  steps: [
    {
      id: 'roas-phys',
      instruction: 'На маршрутизаторе R1 включите родительский порт GigabitEthernet0/0 (без IP-адреса).',
      hint: 'conf t → int gi0/0 → no shutdown → exit',
      accept: [{ type: 'if.admin', device: 'r1', ifName: 'GigabitEthernet0/0', up: true }],
    },
    {
      id: 'roas-sub10',
      instruction: 'Создайте сабинтерфейс GigabitEthernet0/0.10 с encapsulation dot1Q 10 и IP 10.10.10.1/24.',
      hint: 'int gi0/0.10 → encapsulation dot1Q 10 → ip address 10.10.10.1 255.255.255.0 → exit',
      accept: [
        { type: 'if.dot1q', device: 'r1', ifName: 'GigabitEthernet0/0.10', vlanId: 10 },
        { type: 'if.ipv4', device: 'r1', ifName: 'GigabitEthernet0/0.10', address: '10.10.10.1', prefix: 24 },
      ],
    },
    {
      id: 'roas-sub20',
      instruction: 'Создайте сабинтерфейс GigabitEthernet0/0.20 с encapsulation dot1Q 20 и IP 10.10.20.1/24.',
      hint: 'int gi0/0.20 → encapsulation dot1Q 20 → ip address 10.10.20.1 255.255.255.0 → end',
      accept: [
        { type: 'if.dot1q', device: 'r1', ifName: 'GigabitEthernet0/0.20', vlanId: 20 },
        { type: 'if.ipv4', device: 'r1', ifName: 'GigabitEthernet0/0.20', address: '10.10.20.1', prefix: 24 },
      ],
    },
    {
      id: 'roas-trunk',
      instruction: 'На SW1 настройте FastEthernet0/24 как 802.1Q trunk с разрешёнными VLAN 10 и 20 и административно включите порт. Проверьте путь между PC1 и PC2.',
      hint: 'На SW1: conf t → int fa0/24 → switchport mode trunk → switchport trunk allowed vlan 10,20 → no shutdown',
      accept: [
        { type: 'if.trunkAllowed', device: 'sw1', ifName: 'FastEthernet0/24', vlans: [10, 20] },
        roasTrunkUp,
        roasClientPath,
      ],
    },
  ],
  goals: [
    { type: 'if.admin', device: 'r1', ifName: 'GigabitEthernet0/0', up: true },
    { type: 'if.dot1q', device: 'r1', ifName: 'GigabitEthernet0/0.10', vlanId: 10 },
    { type: 'if.ipv4', device: 'r1', ifName: 'GigabitEthernet0/0.10', address: '10.10.10.1', prefix: 24 },
    { type: 'if.dot1q', device: 'r1', ifName: 'GigabitEthernet0/0.20', vlanId: 20 },
    { type: 'if.ipv4', device: 'r1', ifName: 'GigabitEthernet0/0.20', address: '10.10.20.1', prefix: 24 },
    { type: 'if.trunkAllowed', device: 'sw1', ifName: 'FastEthernet0/24', vlans: [10, 20] },
    roasTrunkUp,
    roasClientPath,
  ],
  successMessage: 'Конфигурация Router-on-a-Stick и модельный IPv4-путь между PC1 и PC2 через R1 подтверждены.',
};

export const l3BranchHqStaticRoutingScenario: Scenario = {
  id: 'l3-branch-hq-static-routing',
  title: '4.5 · Двусторонняя статическая маршрутизация (HQ ↔ Филиал + Loopback0)',
  brief: 'HQ-R1: Lo0 10.100.0.1/32, маршрут 192.168.50.0/24 через 172.16.0.2. Branch-R2: маршрут по умолчанию через 172.16.0.1. Выполните wr на обоих.',
  description:
    'HQ-R1 и Branch-R2 соединены транзитной сетью 172.16.0.0/30 (.1 и .2). Создайте Loopback0 на HQ-R1 (10.100.0.1/32), пропишите на HQ-R1 статический маршрут к сети филиала 192.168.50.0/24 через 172.16.0.2, а на Branch-R2 — маршрут по умолчанию 0.0.0.0/0 через 172.16.0.1 и сохраните оба устройства.',
  vendor: 'cisco-ios',
  concepts: ['routing', 'static-route', 'loopback', 'default-route'],
  difficulty: 2,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'hq',
    devices: {
      hq: {
        id: 'hq',
        hostname: 'HQ-R1',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        ipRouting: true,
        interfaces: {
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            ipv4: { address: '172.16.0.1', prefix: 30, mask: '255.255.255.252' },
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            ipv4: { address: '10.1.0.1', prefix: 24, mask: '255.255.255.0' },
          },
        },
        vlans: {},
        routes: [],
      },
      branch: {
        id: 'branch',
        hostname: 'Branch-R2',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        ipRouting: true,
        interfaces: {
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            ipv4: { address: '172.16.0.2', prefix: 30, mask: '255.255.255.252' },
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            ipv4: { address: '192.168.50.1', prefix: 24, mask: '255.255.255.0' },
          },
        },
        vlans: {},
        routes: [],
      },
    },
    links: [{ a: 'hq', aIf: 'GigabitEthernet0/0', b: 'branch', bIf: 'GigabitEthernet0/0', up: true }],
  },
  steps: [
    {
      id: 'static-lo0',
      instruction: 'На HQ-R1 создайте интерфейс Loopback0 с адресом 10.100.0.1 255.255.255.255.',
      hint: 'conf t → int lo0 → ip address 10.100.0.1 255.255.255.255 → exit',
      accept: [{ type: 'if.ipv4', device: 'hq', ifName: 'Loopback0', address: '10.100.0.1', prefix: 32 }],
    },
    {
      id: 'static-hq-route',
      instruction: 'На HQ-R1 добавьте статический маршрут в сеть филиала 192.168.50.0/24 через 172.16.0.2 и сохраните конфиг.',
      hint: 'ip route 192.168.50.0 255.255.255.0 172.16.0.2 → end → show ip route → wr',
      accept: [
        { type: 'route.exists', device: 'hq', prefix: '192.168.50.0', prefixLen: 24, nextHop: '172.16.0.2' },
        { type: 'config.saved', device: 'hq' },
      ],
    },
    {
      id: 'static-branch-default',
      instruction: 'Переключитесь на Branch-R2, добавьте маршрут по умолчанию 0.0.0.0 0.0.0.0 через 172.16.0.1 и сохраните конфиг.',
      hint: 'На Branch-R2: conf t → ip route 0.0.0.0 0.0.0.0 172.16.0.1 → end → wr',
      accept: [
        { type: 'route.exists', device: 'branch', prefix: '0.0.0.0', prefixLen: 0, nextHop: '172.16.0.1' },
        { type: 'config.saved', device: 'branch' },
      ],
    },
  ],
  goals: [
    { type: 'if.ipv4', device: 'hq', ifName: 'Loopback0', address: '10.100.0.1', prefix: 32 },
    { type: 'route.exists', device: 'hq', prefix: '192.168.50.0', prefixLen: 24, nextHop: '172.16.0.2' },
    { type: 'config.saved', device: 'hq' },
    { type: 'route.exists', device: 'branch', prefix: '0.0.0.0', prefixLen: 0, nextHop: '172.16.0.1' },
    { type: 'config.saved', device: 'branch' },
  ],
  successMessage: 'Двусторонняя маршрутизация между штаб-квартирой и филиалом настроена и сохранена!',
};

// ── TIER 5: OSPF, DHCP, EXTENDED ACL & HSRP (SENIOR / CCNP) ───────────────────

export const proOspfSingleAreaScenario: Scenario = {
  id: 'pro-ospf-single-area',
  title: '5.1 · Динамическая маршрутизация OSPF Area 0 (3 маршрутизатора + Passive Interface)',
  brief: 'OSPF 1 area 0 на R1/R2/R3: Router ID 1.1.1.1/2.2.2.2/3.3.3.3, объявите LAN и транзит. На R1 Gi0/1 — passive. Добейтесь FULL на обоих транзитных линках.',
  description:
    'Настройте OSPF в Area 0 поверх существующих подключённых сетей R1, R2 и R3. Задайте явные Router-ID (1.1.1.1, 2.2.2.2, 3.3.3.3), объявите транзитные и LAN-сети, отключите рассылку Hello в клиентскую сеть через passive-interface GigabitEthernet0/1 на R1 и проверьте соседство командой show ip ospf neighbor.',
  vendor: 'cisco-ios',
  concepts: ['ospf', 'routing', 'passive-interface', 'ccnp'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'r1',
    devices: {
      r1: {
        id: 'r1',
        hostname: 'R1',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        ipRouting: true,
        interfaces: {
          'GigabitEthernet0/0': { name: 'GigabitEthernet0/0', adminUp: true, ipv4: { address: '10.0.12.1', prefix: 30, mask: '255.255.255.252' } },
          'GigabitEthernet0/1': { name: 'GigabitEthernet0/1', adminUp: true, ipv4: { address: '192.168.10.1', prefix: 24, mask: '255.255.255.0' } },
        },
        vlans: {},
        routes: [],
      },
      r2: {
        id: 'r2',
        hostname: 'R2',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        ipRouting: true,
        interfaces: {
          'GigabitEthernet0/0': { name: 'GigabitEthernet0/0', adminUp: true, ipv4: { address: '10.0.12.2', prefix: 30, mask: '255.255.255.252' } },
          'GigabitEthernet0/1': { name: 'GigabitEthernet0/1', adminUp: true, ipv4: { address: '10.0.23.1', prefix: 30, mask: '255.255.255.252' } },
        },
        vlans: {},
        routes: [],
      },
      r3: {
        id: 'r3',
        hostname: 'R3',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        ipRouting: true,
        interfaces: {
          'GigabitEthernet0/0': { name: 'GigabitEthernet0/0', adminUp: true, ipv4: { address: '10.0.23.2', prefix: 30, mask: '255.255.255.252' } },
          'GigabitEthernet0/1': { name: 'GigabitEthernet0/1', adminUp: true, ipv4: { address: '192.168.30.1', prefix: 24, mask: '255.255.255.0' } },
        },
        vlans: {},
        routes: [],
      },
    },
    links: [
      { a: 'r1', aIf: 'GigabitEthernet0/0', b: 'r2', bIf: 'GigabitEthernet0/0', up: true },
      { a: 'r2', aIf: 'GigabitEthernet0/1', b: 'r3', bIf: 'GigabitEthernet0/0', up: true },
    ],
  },
  steps: [
    {
      id: 'ospf-r1',
      instruction: 'На R1 запустите router ospf 1, задайте router-id 1.1.1.1, объявите 10.0.12.0 0.0.0.3 и 192.168.10.0 0.0.0.255 в area 0, и сделайте GigabitEthernet0/1 пассивным.',
      hint: 'conf t → router ospf 1 → router-id 1.1.1.1 → network 10.0.12.0 0.0.0.3 area 0 → network 192.168.10.0 0.0.0.255 area 0 → passive-interface GigabitEthernet0/1',
      accept: [{ type: 'ospf.configured', device: 'r1', processId: 1, routerId: '1.1.1.1', area: 0, minNetworks: 2, passiveIf: 'GigabitEthernet0/1' }],
    },
    {
      id: 'ospf-r2',
      instruction: 'На R2 настройте router ospf 1, router-id 2.2.2.2 и оба транзитных линка (10.0.12.0/30 и 10.0.23.0/30) в area 0.',
      hint: 'На R2: conf t → router ospf 1 → router-id 2.2.2.2 → network 10.0.12.0 0.0.0.3 area 0 → network 10.0.23.0 0.0.0.3 area 0',
      accept: [{ type: 'ospf.configured', device: 'r2', processId: 1, routerId: '2.2.2.2', area: 0, minNetworks: 2 }],
    },
    {
      id: 'ospf-r3',
      instruction: 'На R3 настройте router ospf 1, router-id 3.3.3.3, сети 10.0.23.0/30 и 192.168.30.0/24 в area 0, затем переключитесь на R2 и проверьте оба соседства через show ip ospf neighbor.',
      hint: 'На R3: conf t → router ospf 1 → router-id 3.3.3.3 → network 10.0.23.0 0.0.0.3 area 0 → network 192.168.30.0 0.0.0.255 area 0. Затем консоль R2 → do show ip ospf neighbor (или show ip ospf neighbor в EXEC)',
      accept: [{ type: 'ospf.configured', device: 'r3', processId: 1, routerId: '3.3.3.3', area: 0, minNetworks: 2, minNeighbors: 1 }],
    },
  ],
  goals: [
    { type: 'ospf.configured', device: 'r1', processId: 1, routerId: '1.1.1.1', area: 0, minNetworks: 2, passiveIf: 'GigabitEthernet0/1', minNeighbors: 1 },
    { type: 'ospf.configured', device: 'r2', processId: 1, routerId: '2.2.2.2', area: 0, minNetworks: 2, minNeighbors: 2 },
    { type: 'ospf.configured', device: 'r3', processId: 1, routerId: '3.3.3.3', area: 0, minNetworks: 2, minNeighbors: 1 },
  ],
  successMessage: 'OSPF Area 0 сошёлся! R2 установил FULL-соседство с R1 и R3, а клиентский сегмент защищён passive-interface.',
};

export const proDhcpExtendedAclScenario: Scenario = {
  id: 'pro-dhcp-extended-acl',
  title: '5.2 · Корпоративный DHCP-сервер и фильтрация трафика Extended ACL 110',
  brief: 'DHCP OFFICE: 10.30.0.0/24, GW .1, DNS 8.8.8.8. Исключите .1–.20, оставьте свободные IP. ACL 110 inbound Gi0/1: запрет из LAN на TCP dst 23, разрешите остальной IP-трафик.',
  description:
    'На GW-R1 настройте DHCP-пул OFFICE для сети 10.30.0.0/24 со шлюзом 10.30.0.1 и DNS 8.8.8.8. Исключите диапазон 10.30.0.1–10.30.0.20 и оставьте адреса для выдачи. ACL 110 на входе LAN-интерфейса Gi0/1 должна запрещать соединения из LAN на порт назначения TCP 23 и разрешать остальной IP-трафик.',
  vendor: 'cisco-ios',
  concepts: ['dhcp', 'acl', 'extended-acl', 'security'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'gw1',
    devices: {
      gw1: {
        id: 'gw1',
        hostname: 'GW-R1',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        ipRouting: true,
        interfaces: {
          'GigabitEthernet0/0': { name: 'GigabitEthernet0/0', adminUp: true, ipv4: { address: '203.0.113.2', prefix: 30, mask: '255.255.255.252' } },
          'GigabitEthernet0/1': { name: 'GigabitEthernet0/1', adminUp: true, ipv4: { address: '10.30.0.1', prefix: 24, mask: '255.255.255.0' } },
        },
        vlans: {},
        routes: [{ prefix: '0.0.0.0', prefixLen: 0, nextHop: '203.0.113.1', metric: 1 }],
      },
    },
    links: [],
  },
  steps: [
    {
      id: 'dhcp-pool',
      instruction: 'Исключите диапазон 10.30.0.1–10.30.0.20, оставьте свободные адреса для выдачи и создайте DHCP-пул OFFICE (network 10.30.0.0/24, default-router 10.30.0.1, dns-server 8.8.8.8).',
      hint: 'conf t → ip dhcp excluded-address 10.30.0.1 10.30.0.20 → ip dhcp pool OFFICE → network 10.30.0.0 255.255.255.0 → default-router 10.30.0.1 → dns-server 8.8.8.8 → exit',
      accept: [
        { type: 'dhcp.pool', device: 'gw1', poolName: 'OFFICE', network: '10.30.0.0', mask: '255.255.255.0', defaultRouter: '10.30.0.1', dnsServer: '8.8.8.8', requireExcluded: true, requireAvailableAddress: true, excludedRange: { start: '10.30.0.1', end: '10.30.0.20' } },
      ],
    },
    {
      id: 'acl-rules',
      instruction: 'Создайте Extended ACL 110: запретите соединения из LAN на порт назначения TCP 23 (Telnet) и разрешите весь остальной IP-трафик (иначе сработает implicit deny any!).',
      hint: 'access-list 110 deny tcp any any eq 23 → access-list 110 permit ip any any',
      accept: [
        { type: 'acl.rule', device: 'gw1', aclId: 110, action: 'deny', protocol: 'tcp', eqPort: '23' },
        { type: 'acl.rule', device: 'gw1', aclId: 110, action: 'permit', protocol: 'ip' },
      ],
    },
    {
      id: 'acl-apply',
      instruction: 'Примените ACL 110 на входящий трафик LAN-интерфейса GigabitEthernet0/1 (ip access-group 110 in) и проверьте show access-lists.',
      hint: 'int gi0/1 → ip access-group 110 in → end → show access-lists → show ip dhcp pool',
      accept: [{ type: 'if.accessGroup', device: 'gw1', ifName: 'GigabitEthernet0/1', aclId: 110, direction: 'in' }],
    },
  ],
  goals: [
    { type: 'dhcp.pool', device: 'gw1', poolName: 'OFFICE', network: '10.30.0.0', mask: '255.255.255.0', defaultRouter: '10.30.0.1', dnsServer: '8.8.8.8', requireExcluded: true, requireAvailableAddress: true, excludedRange: { start: '10.30.0.1', end: '10.30.0.20' } },
    { type: 'acl.rule', device: 'gw1', aclId: 110, action: 'deny', protocol: 'tcp', eqPort: '23' },
    { type: 'acl.rule', device: 'gw1', aclId: 110, action: 'permit', protocol: 'ip' },
    { type: 'if.accessGroup', device: 'gw1', ifName: 'GigabitEthernet0/1', aclId: 110, direction: 'in' },
  ],
  successMessage: 'В DHCP-пуле OFFICE есть адреса для выдачи. По модели ACL 110 на входе LAN блокирует TCP-соединения с портом назначения 23 и разрешает остальной IP-трафик.',
};

export const proHsrpActiveStandbyScenario: Scenario = {
  id: 'pro-hsrp-active-standby',
  title: '5.3 · Отказоустойчивый шлюз HSRP (Active / Standby + Preempt)',
  brief: 'HSRP 10 на Vlan50: VIP 10.50.0.1, Dist-1 priority 120, Dist-2 priority 100 (по умолчанию), preempt на обоих.',
  description:
    'Чтобы выход из строя одного шлюза не парализовал весь офис, настройте HSRP Group 10 с общим виртуальным IP 10.50.0.1 на интерфейсах Vlan50 двух коммутаторов распределения (Dist-1 и Dist-2). Сделайте Dist-1 активным шлюзом (priority 120 + preempt), а Dist-2 — резервным (priority 100 по умолчанию + preempt) и проверьте роли через show standby brief.',
  vendor: 'cisco-ios',
  concepts: ['hsrp', 'fhrp', 'redundancy', 'svi', 'ccnp'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'dist1',
    devices: {
      dist1: {
        id: 'dist1',
        hostname: 'Dist-1',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        ipRouting: true,
        interfaces: {
          'GigabitEthernet0/1': { name: 'GigabitEthernet0/1', adminUp: true, switchport: { mode: 'trunk', trunkAllowed: [50] } },
          'Vlan50': { name: 'Vlan50', adminUp: true, ipv4: { address: '10.50.0.2', prefix: 24, mask: '255.255.255.0' } },
        },
        vlans: { 1: { id: 1, name: 'default', active: true }, 50: { id: 50, name: 'SERVERS', active: true } },
        routes: [],
      },
      dist2: {
        id: 'dist2',
        hostname: 'Dist-2',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        ipRouting: true,
        interfaces: {
          'GigabitEthernet0/1': { name: 'GigabitEthernet0/1', adminUp: true, switchport: { mode: 'trunk', trunkAllowed: [50] } },
          'Vlan50': { name: 'Vlan50', adminUp: true, ipv4: { address: '10.50.0.3', prefix: 24, mask: '255.255.255.0' } },
        },
        vlans: { 1: { id: 1, name: 'default', active: true }, 50: { id: 50, name: 'SERVERS', active: true } },
        routes: [],
      },
    },
    links: [{ a: 'dist1', aIf: 'GigabitEthernet0/1', b: 'dist2', bIf: 'GigabitEthernet0/1', up: true }],
  },
  steps: [
    {
      id: 'hsrp-dist1',
      instruction: 'На Dist-1 зайдите в interface Vlan50, задайте standby 10 ip 10.50.0.1, priority 120 и preempt.',
      hint: 'conf t → int vlan 50 → standby 10 ip 10.50.0.1 → standby 10 priority 120 → standby 10 preempt → end',
      accept: [{ type: 'hsrp.group', device: 'dist1', ifName: 'Vlan50', group: 10, vip: '10.50.0.1', minPriority: 120, preempt: true }],
    },
    {
      id: 'hsrp-dist2',
      instruction: 'Переключитесь на Dist-2, настройте на Vlan50 ту же группу standby 10 ip 10.50.0.1 и standby 10 preempt. Оставьте приоритет 100 по умолчанию или явно задайте standby 10 priority 100, если его меняли. Затем выполните show standby brief.',
      hint: 'На Dist-2: conf t → int vlan 50 → standby 10 ip 10.50.0.1 → standby 10 preempt → end → show standby brief',
      accept: [{ type: 'hsrp.group', device: 'dist2', ifName: 'Vlan50', group: 10, vip: '10.50.0.1', priority: 100, preempt: true }],
    },
  ],
  goals: [
    { type: 'hsrp.group', device: 'dist1', ifName: 'Vlan50', group: 10, vip: '10.50.0.1', minPriority: 120, preempt: true },
    { type: 'hsrp.group', device: 'dist2', ifName: 'Vlan50', group: 10, vip: '10.50.0.1', priority: 100, preempt: true },
  ],
  successMessage: 'Отказоустойчивый шлюз HSRP Group 10 работает! Dist-1 — Active (120), Dist-2 — Standby (100), VIP 10.50.0.1 защищён.',
};

// ── TIER 6: АРХИТЕКТОР СЕТЕЙ (ФИНАЛЬНЫЙ ЭКЗАМЕН NOC / CCIE-СТАЙЛ) ─────────────

export const architectEnterpriseCapstoneScenario: Scenario = {
  id: 'architect-enterprise-capstone',
  title: '6.1 · Финальный экзамен архитектора: Корпоративное ядро (L2 + L3 + OSPF + HSRP + SSH + ACL)',
  brief: 'Core-SW1: ip routing, STP 4096, Vlan10 up 10.10.10.2/24, HSRP 10 VIP 10.10.10.1, priority 120/preempt. OSPF 1 area 0 с FULL, ID ядра 10.0.0.1 и Edge-R1 10.0.0.2. На Edge-R1 SSHv2 corp.local/admin и ACL 120 in Gi0/0 (deny TCP dst 23, остальной IP permit). Access-SW2 Fa0/1: access 10, Port-Security sticky, PortFast и BPDU Guard. wr на всех.',
  description:
    'Комплексный инженерный экзамен из 3 устройств (Core-SW1, Edge-R1, Access-SW2). Соберите корпоративную сеть целиком: (1) на Core-SW1 включите ip routing, станьте STP Root (priority 4096), настройте SVI Vlan10 (10.10.10.2/24) + HSRP VIP 10.10.10.1 (prio 120, preempt) и OSPF Area 0; (2) на Edge-R1 поднимите OSPF Area 0 к ядру, настройте SSHv2 (corp.local, admin) и ACL 120 с запретом Telnet (TCP 23) + permit ip any any на входе Gi0/0; (3) на Access-SW2 защитите клиентский порт Fa0/1 (VLAN 10 + Port-Security + BPDU Guard) и сохраните конфиги на всех узлах. HSRP на Core-SW1 — настройка для будущей пары шлюзов. Access-SW2 выполняет роль L2-коммутатора доступа.',
  vendor: 'cisco-ios',
  concepts: ['capstone', 'ospf', 'hsrp', 'ssh', 'acl', 'stp', 'port-security', 'architect'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'core1',
    devices: {
      core1: {
        id: 'core1',
        hostname: 'Core-SW1',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        stp: { priority: 32768 },
        interfaces: {
          'GigabitEthernet0/1': { name: 'GigabitEthernet0/1', adminUp: true, ipv4: { address: '172.16.10.1', prefix: 30, mask: '255.255.255.252' } },
          'FastEthernet0/24': { name: 'FastEthernet0/24', adminUp: true, switchport: { mode: 'trunk', trunkAllowed: [10] } },
          'Vlan10': { name: 'Vlan10', adminUp: false },
        },
        vlans: { 1: { id: 1, name: 'default', active: true }, 10: { id: 10, name: 'CORP_LAN', active: true } },
        routes: [],
      },
      edge1: {
        id: 'edge1',
        hostname: 'Edge-R1',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        ipRouting: true,
        interfaces: {
          'GigabitEthernet0/0': { name: 'GigabitEthernet0/0', adminUp: true, ipv4: { address: '198.51.100.2', prefix: 30, mask: '255.255.255.252' } },
          'GigabitEthernet0/1': { name: 'GigabitEthernet0/1', adminUp: true, ipv4: { address: '172.16.10.2', prefix: 30, mask: '255.255.255.252' } },
        },
        vlans: {},
        routes: [{ prefix: '0.0.0.0', prefixLen: 0, nextHop: '198.51.100.1', metric: 1 }],
      },
      acc2: {
        id: 'acc2',
        hostname: 'Access-SW2',
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        interfaces: {
          'FastEthernet0/1': { name: 'FastEthernet0/1', adminUp: true, switchport: { mode: 'access', accessVlan: 1 } },
          'FastEthernet0/24': { name: 'FastEthernet0/24', adminUp: true, switchport: { mode: 'trunk', trunkAllowed: [10] } },
        },
        vlans: { 1: { id: 1, name: 'default', active: true }, 10: { id: 10, name: 'CORP_LAN', active: true } },
        routes: [],
      },
    },
    links: [
      { a: 'edge1', aIf: 'GigabitEthernet0/1', b: 'core1', bIf: 'GigabitEthernet0/1', up: true },
      { a: 'core1', aIf: 'FastEthernet0/24', b: 'acc2', bIf: 'FastEthernet0/24', up: true },
    ],
  },
  steps: [
    {
      id: 'cap-core-l2l3',
      instruction: 'Core-SW1: включите ip routing, задайте STP priority 4096, поднимите Vlan10 (10.10.10.2/24, no shutdown) с HSRP Group 10 VIP 10.10.10.1 (priority 120, preempt) для будущей пары шлюзов.',
      hint: 'conf t → ip routing → spanning-tree vlan 1 priority 4096 → int vlan 10 → ip address 10.10.10.2 255.255.255.0 → no shutdown → standby 10 ip 10.10.10.1 → standby 10 priority 120 → standby 10 preempt → exit',
      accept: [
        { type: 'device.ipRouting', device: 'core1' },
        { type: 'stp.bridgePriority', device: 'core1', priority: 4096 },
        { type: 'if.ipv4', device: 'core1', ifName: 'Vlan10', address: '10.10.10.2', prefix: 24 },
        { type: 'if.admin', device: 'core1', ifName: 'Vlan10', up: true },
        { type: 'hsrp.group', device: 'core1', ifName: 'Vlan10', group: 10, vip: '10.10.10.1', minPriority: 120, preempt: true },
      ],
    },
    {
      id: 'cap-core-ospf',
      instruction: 'Core-SW1: запустите router ospf 1 (router-id 10.0.0.1), объявите 172.16.10.0 0.0.0.3 и 10.10.10.0 0.0.0.255 в area 0, и сохраните (wr).',
      hint: 'router ospf 1 → router-id 10.0.0.1 → network 172.16.10.0 0.0.0.3 area 0 → network 10.10.10.0 0.0.0.255 area 0 → end → wr',
      accept: [
        { type: 'ospf.configured', device: 'core1', processId: 1, routerId: '10.0.0.1', area: 0, minNetworks: 2 },
        { type: 'config.saved', device: 'core1' },
      ],
    },
    {
      id: 'cap-edge-ospf-ssh-acl',
      instruction: 'Edge-R1: настройте OSPF 1 (router-id 10.0.0.2, network 172.16.10.0 0.0.0.3 area 0), SSHv2 (corp.local, username admin, line vty 0 4) и ACL 120. Сначала добавьте deny tcp any any eq 23, затем permit ip any any. Проверьте порядок через show access-lists, только после этого примените ACL на Gi0/0 in и сохраните (wr). Без permit неявный deny блокирует весь IP-трафик, включая SSH.',
      hint: 'На Edge-R1: conf t → router ospf 1 → router-id 10.0.0.2 → network 172.16.10.0 0.0.0.3 area 0 → exit → ip domain-name corp.local → username admin privilege 15 secret NetOps99 → ip ssh version 2 → line vty 0 4 → login local → transport input ssh → exit → access-list 120 deny tcp any any eq 23 → access-list 120 permit ip any any → do show access-lists → int gi0/0 → ip access-group 120 in → end → wr',
      accept: [
        { type: 'ospf.configured', device: 'edge1', processId: 1, routerId: '10.0.0.2', area: 0, minNetworks: 1 },
        { type: 'device.sshReady', device: 'edge1', domainName: 'corp.local', username: 'admin' },
        { type: 'if.accessGroup', device: 'edge1', ifName: 'GigabitEthernet0/0', aclId: 120, direction: 'in', requireTelnetOnlyFilter: true },
        { type: 'config.saved', device: 'edge1' },
      ],
    },
    {
      id: 'cap-access-sec',
      instruction: 'Access-SW2: назначьте Fa0/1 в access VLAN 10, включите Port-Security (sticky), PortFast + BPDU Guard и сохраните (wr).',
      hint: 'На Access-SW2: conf t → int fa0/1 → switchport mode access → switchport access vlan 10 → switchport port-security → switchport port-security mac-address sticky → spanning-tree portfast → spanning-tree bpduguard enable → end → wr',
      accept: [
        { type: 'if.accessVlan', device: 'acc2', ifName: 'FastEthernet0/1', vlanId: 10 },
        { type: 'if.portSecurity', device: 'acc2', ifName: 'FastEthernet0/1', sticky: true },
        { type: 'if.stpEdge', device: 'acc2', ifName: 'FastEthernet0/1', portfast: true, bpduguard: true },
        { type: 'config.saved', device: 'acc2' },
      ],
    },
  ],
  goals: [
    { type: 'device.ipRouting', device: 'core1' },
    { type: 'stp.bridgePriority', device: 'core1', priority: 4096 },
    { type: 'if.ipv4', device: 'core1', ifName: 'Vlan10', address: '10.10.10.2', prefix: 24 },
    { type: 'if.admin', device: 'core1', ifName: 'Vlan10', up: true },
    { type: 'hsrp.group', device: 'core1', ifName: 'Vlan10', group: 10, vip: '10.10.10.1', minPriority: 120, preempt: true },
    { type: 'ospf.configured', device: 'core1', processId: 1, routerId: '10.0.0.1', area: 0, minNetworks: 2, minNeighbors: 1 },
    { type: 'config.saved', device: 'core1' },
    { type: 'ospf.configured', device: 'edge1', processId: 1, routerId: '10.0.0.2', area: 0, minNetworks: 1, minNeighbors: 1 },
    { type: 'device.sshReady', device: 'edge1', domainName: 'corp.local', username: 'admin' },
    { type: 'if.accessGroup', device: 'edge1', ifName: 'GigabitEthernet0/0', aclId: 120, direction: 'in', requireTelnetOnlyFilter: true },
    { type: 'config.saved', device: 'edge1' },
    { type: 'if.accessVlan', device: 'acc2', ifName: 'FastEthernet0/1', vlanId: 10 },
    { type: 'if.portSecurity', device: 'acc2', ifName: 'FastEthernet0/1', sticky: true },
    { type: 'if.stpEdge', device: 'acc2', ifName: 'FastEthernet0/1', portfast: true, bpduguard: true },
    { type: 'config.saved', device: 'acc2' },
  ],
  successMessage: 'Настройки трёх узлов сохранены. На Core-SW1 настроена локальная сторона будущей пары HSRP.',
};
