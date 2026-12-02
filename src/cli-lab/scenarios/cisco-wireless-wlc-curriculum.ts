import type { Scenario } from '../engine/types';

/**
 * Stage 8: Корпоративный Wi-Fi (Wireless LAN — Cisco Catalyst / WLC 9800)
 * 4 progressive production scenarios: Junior -> Middle -> Senior -> Senior Incident Live Triage
 */

// ── 13.1 · Junior: Switch AP Port (PoE+/CDP/LLDP) + WLC 9800 Local Mode (WPA2/WPA3-Personal) ──
export const wifiApPoeWlcLocalModeScenario: Scenario = {
  id: 'wifi-ap-poe-wlc-local-mode',
  title: '13.1 · Порт AP (PoE+/CDP/LLDP) и Cisco WLC 9800 Local Mode (WPA3-Personal)',
  brief: 'Gi0/1 access 20: PoE+ auto 30 Вт, CDP/LLDP. Включите CORP-LOCAL (1, CORP-OFFICE, WPA3-PSK) и POL-LOCAL-30 (VLAN 30, central switching). Свяжите в TAG-HQ-OFFICE. wr на обоих.',
  description:
    'Сквозной запуск корпоративного Wi-Fi от порта коммутатора доступа до контроллера Cisco Catalyst 9800: подготовка порта под точку доступа Wi-Fi 6 (PoE+ бюджет 30 Вт, CDP + LLDP-MED, management VLAN 20) и создание защищённого SSID CORP-OFFICE в режиме Local Mode. На WLC включите WLAN CORP-LOCAL, включите Policy Profile POL-LOCAL-30 с VLAN 30 и central switching, свяжите их в Policy Tag TAG-HQ-OFFICE. Сохраните оба устройства.',
  vendor: 'cisco-ios',
  concepts: ['PoE+ 802.3at', 'CDP & LLDP-MED', 'Cisco WLC 9800', 'Local Mode CAPWAP', 'WPA3-Personal'],
  difficulty: 1,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'acc-sw1',
    devices: {
      'acc-sw1': {
        id: 'acc-sw1',
        hostname: 'ACC-SW-1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        vlans: {
          1: { id: 1, name: 'default', active: true },
          20: { id: 20, name: 'AP_MGMT', active: true },
          30: { id: 30, name: 'CORP_WIFI', active: true },
        },
        routes: [],
        interfaces: {
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'AP-FL1-01 (Cisco C9130AXI-E)',
            switchport: { mode: 'access', accessVlan: 1 },
            poe: { mode: 'static', maxMw: 15400, drawnMw: 15400, deviceClass: '3 (802.3af)' },
          },
          'GigabitEthernet0/24': {
            name: 'GigabitEthernet0/24',
            adminUp: true,
            description: 'Uplink to WLC-9800-HQ',
            switchport: { mode: 'trunk', trunkAllowed: [20, 30] },
          },
        },
      },
      'wlc-hq1': {
        id: 'wlc-hq1',
        hostname: 'WLC-9800-HQ',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: {
          1: { id: 1, name: 'default', active: true },
          20: { id: 20, name: 'AP_MGMT', active: true },
          30: { id: 30, name: 'CORP_WIFI', active: true },
        },
        routes: [],
        interfaces: {
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'Trunk to ACC-SW-1',
            switchport: { mode: 'trunk', trunkAllowed: [20, 30] },
          },
          Vlan20: {
            name: 'Vlan20',
            adminUp: true,
            description: 'WLC-Wireless-Management',
            ipv4: { address: '10.20.20.5', prefix: 24, mask: '255.255.255.0' },
          },
        },
      },
    },
    links: [
      { a: 'acc-sw1', aIf: 'GigabitEthernet0/24', b: 'wlc-hq1', bIf: 'GigabitEthernet0/1', up: true },
    ],
  },
  steps: [
    {
      id: 'wifi1-sw-poe-lldp',
      instruction:
        'На коммутаторе ACC-SW-1 войдите в global config и включите глобальный LLDP (lldp run), а на порту точки доступа GigabitEthernet0/1 назначьте access VLAN 20, выделите PoE+ бюджет (power inline auto max 30000) и включите cdp enable, lldp transmit и lldp receive.',
      hint: 'enable -> conf t -> lldp run -> int gi0/1 -> switchport access vlan 20 -> power inline auto max 30000 -> cdp enable -> lldp transmit -> lldp receive',
      explanation:
        '802.3at предусматривает до 30 Вт на порту коммутатора (PSE) и до 25,5 Вт на входе точки доступа (PD). Здесь проверяется бюджет порта 30 Вт.',
      accept: [
        {
          type: 'wifi.apPortPoe',
          device: 'acc-sw1',
          apIf: 'GigabitEthernet0/1',
          requirePoeAuto: true,
          minPoeMw: 30000,
          requireCdp: true,
          requireLldp: true,
          requireAccessVlan: 20,
        },
      ],
    },
    {
      id: 'wifi1-wlc-wlan',
      instruction:
        'Переключитесь на контроллер WLC-9800-HQ, войдите в global config и создайте WLAN-профиль: wlan CORP-LOCAL 1 CORP-OFFICE, включите security wpa wpa3, задайте ключ security wpa psk set-key ascii 0 CorpWifi2026! и активируйте профиль (no shutdown). Вернитесь в global config. Создайте wireless profile policy POL-LOCAL-30, укажите vlan 30 и central switching, активируйте профиль (no shutdown). Вернитесь в global config и в wireless tag policy TAG-HQ-OFFICE свяжите WLAN с профилем командой wlan CORP-LOCAL policy POL-LOCAL-30.',
      hint: 'enable -> conf t -> wlan CORP-LOCAL 1 CORP-OFFICE -> security wpa wpa3 -> security wpa psk set-key ascii 0 CorpWifi2026! -> no shutdown -> exit -> wireless profile policy POL-LOCAL-30 -> vlan 30 -> central switching -> no shutdown -> exit -> wireless tag policy TAG-HQ-OFFICE -> wlan CORP-LOCAL policy POL-LOCAL-30',
      explanation:
        'Модель конфигурации Catalyst 9800 разделяет радиопараметры (WLAN Profile), сетевые параметры (Policy Profile) и их привязку (Policy Tag).',
      accept: [
        {
          type: 'wifi.wlcLocalSsid',
          device: 'wlc-hq1',
          wlanProfile: 'CORP-LOCAL',
          wlanId: 1,
          ssid: 'CORP-OFFICE',
          securityMode: 'wpa3-psk',
          policyProfile: 'POL-LOCAL-30',
          vlanId: 30,
          policyTag: 'TAG-HQ-OFFICE',
        },
      ],
    },
    {
      id: 'wifi1-save-both',
      instruction:
        'Сохраните конфигурации (wr) на обоих устройствах — ACC-SW-1 и WLC-9800-HQ.',
      hint: 'end -> wr (на ACC-SW-1 и WLC-9800-HQ)',
      explanation:
        'Фиксирует параметры PoE+/LLDP на коммутаторе и профиль SSID на контроллере в NVRAM.',
      accept: [
        { type: 'config.saved', device: 'acc-sw1' },
        { type: 'config.saved', device: 'wlc-hq1' },
      ],
    },
  ],
  goals: [
    {
      type: 'wifi.apPortPoe',
      device: 'acc-sw1',
      apIf: 'GigabitEthernet0/1',
      requirePoeAuto: true,
      minPoeMw: 30000,
      requireCdp: true,
      requireLldp: true,
      requireAccessVlan: 20,
    },
    {
      type: 'wifi.wlcLocalSsid',
      device: 'wlc-hq1',
      wlanProfile: 'CORP-LOCAL',
      wlanId: 1,
      ssid: 'CORP-OFFICE',
      securityMode: 'wpa3-psk',
      policyProfile: 'POL-LOCAL-30',
      vlanId: 30,
      policyTag: 'TAG-HQ-OFFICE',
    },
    { type: 'config.saved', device: 'acc-sw1' },
    { type: 'config.saved', device: 'wlc-hq1' },
  ],
  nextScenarioId: 'wifi-flexconnect-roaming-rrm',
  successMessage:
    'Базовый корпоративный Wi-Fi запущен: AP получила 25.5W PoE+ по LLDP-MED, а Catalyst 9800 вещает защищённый WPA3 SSID «CORP-OFFICE» в Local Mode!',
};

// ── 13.2 · Middle: Branch FlexConnect Local Switching, 802.11r/k/v Seamless Roaming & 5GHz RRM ──
export const wifiFlexconnectRoamingRrmScenario: Scenario = {
  id: 'wifi-flexconnect-roaming-rrm',
  title: '13.2 · Филиальный Wi-Fi: настройка профилей FlexConnect, 802.11r/k/v и RRM',
  brief: 'POL-BRANCH-FLEX: local switching/DHCP. FLEX-SPB: native 20, BRANCH_USERS→40. WLAN-BRANCH: 802.11r/k/v. RRM 5 ГГц: DCA/TPC auto, 40 МГц. wr.',
  description:
    'На WLC настройте Policy Profile для FlexConnect Local Switching и Local DHCP, отдельный Flex Profile с локальными VLAN, параметры 802.11r/k/v и RRM 5 ГГц (DCA, TPC, 40 МГц). Зачёт оценивает настройки профилей и RRM. Привязка Flex Profile через Site Tag к AP и проверка работы клиентов относятся к развёртыванию вне стенда.',
  vendor: 'cisco-ios',
  concepts: ['FlexConnect Local Switching', '802.11r Fast Transition', '802.11k/v Roaming', '5GHz RRM DCA/TPC'],
  difficulty: 2,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'wlc-core1',
    devices: {
      'wlc-core1': {
        id: 'wlc-core1',
        hostname: 'WLC-9800-CORE',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: {
          1: { id: 1, name: 'default', active: true },
          20: { id: 20, name: 'AP_MGMT', active: true },
          40: { id: 40, name: 'BRANCH_USERS', active: true },
        },
        routes: [],
        interfaces: {
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'WAN-Core-Uplink',
            ipv4: { address: '10.20.20.5', prefix: 24, mask: '255.255.255.0' },
          },
        },
        wireless: {
          wlans: {
            'WLAN-BRANCH': {
              profileName: 'WLAN-BRANCH',
              wlanId: 2,
              ssid: 'CORP-BRANCH',
              shutdown: false,
              securityMode: 'wpa2-psk',
              psk: 'BranchKey2026!',
            },
          },
          policyProfiles: {
            'POL-BRANCH-FLEX': {
              name: 'POL-BRANCH-FLEX',
              shutdown: false,
              vlanId: 40,
              centralSwitching: true,
              centralDhcp: true,
            },
          },
          policyTags: {
            'TAG-BRANCH-SPB': {
              'WLAN-BRANCH': 'POL-BRANCH-FLEX',
            },
          },
        },
      },
    },
    links: [],
  },
  steps: [
    {
      id: 'wifi2-flex-policy',
      instruction:
        'Подготовьте политику POL-BRANCH-FLEX для FlexConnect: отключите централизованную коммутацию (no central switching) и централизованный DHCP (no central dhcp).',
      hint: 'wireless profile policy POL-BRANCH-FLEX -> no central switching -> no central dhcp',
      explanation:
        'На развёрнутой точке доступа FlexConnect Local Switching направляет пользовательский трафик на локальный коммутатор филиала.',
      accept: [
        {
          type: 'wifi.flexRoamingRrm',
          device: 'wlc-core1',
          wlanProfile: 'WLAN-BRANCH',
          policyProfile: 'POL-BRANCH-FLEX',
          requireLocalSwitching: true,
          requireLocalDhcp: true,
        },
      ],
    },
    {
      id: 'wifi2-flex-profile',
      instruction:
        'Создайте FlexConnect-профиль wireless profile flex FLEX-SPB: задайте native-vlan-id 20 (management AP) и сопоставление локального VLAN vlan-name BRANCH_USERS vlan-id 40.',
      hint: 'exit -> wireless profile flex FLEX-SPB -> native-vlan-id 20 -> vlan-name BRANCH_USERS vlan-id 40',
      explanation:
        'Эти параметры используются точкой доступа после привязки профиля через Site Tag в рабочей сети.',
      accept: [
        {
          type: 'wifi.flexRoamingRrm',
          device: 'wlc-core1',
          wlanProfile: 'WLAN-BRANCH',
          policyProfile: 'POL-BRANCH-FLEX',
          requireLocalSwitching: true,
          requireLocalDhcp: true,
          flexProfile: 'FLEX-SPB',
          flexNativeVlan: 20,
          flexMappedVlan: { name: 'BRANCH_USERS', id: 40 },
        },
      ],
    },
    {
      id: 'wifi2-roaming-80211rkv',
      instruction:
        'Включите функции 802.11r/k/v в профиле wlan WLAN-BRANCH 2 CORP-BRANCH: security ft (11r), radio policy dot11k (11k) и bss-transition (11v).',
      hint: 'exit -> wlan WLAN-BRANCH 2 CORP-BRANCH -> security ft -> radio policy dot11k -> bss-transition',
      explanation:
        '802.11r ускоряет обмен ключами, 802.11k предоставляет список соседей, а 802.11v помогает клиенту выбрать точку доступа.',
      accept: [
        {
          type: 'wifi.flexRoamingRrm',
          device: 'wlc-core1',
          wlanProfile: 'WLAN-BRANCH',
          policyProfile: 'POL-BRANCH-FLEX',
          require80211r: true,
          require80211k: true,
          require80211v: true,
        },
      ],
    },
    {
      id: 'wifi2-rrm-save',
      instruction:
        'Настройте радиопланирование 5 GHz RRM: включите автоподбор каналов (ap dot11 5ghz rrm channel dca), авторегулировку мощности (ap dot11 5ghz rrm txpower auto), ширину канала 40 МГц (ap dot11 5ghz rrm channel width 40) и сохраните конфигурацию (wr).',
      hint: 'exit -> ap dot11 5ghz rrm channel dca -> ap dot11 5ghz rrm txpower auto -> ap dot11 5ghz rrm channel width 40 -> end -> wr',
      explanation:
        'RRM динамически устраняет межканальную интерференцию и балансирует соты Wi-Fi без ручной настройки каждой AP.',
      accept: [
        {
          type: 'wifi.flexRoamingRrm',
          device: 'wlc-core1',
          wlanProfile: 'WLAN-BRANCH',
          policyProfile: 'POL-BRANCH-FLEX',
          requireLocalSwitching: true,
          requireLocalDhcp: true,
          flexProfile: 'FLEX-SPB',
          flexNativeVlan: 20,
          flexMappedVlan: { name: 'BRANCH_USERS', id: 40 },
          require80211r: true,
          require80211k: true,
          require80211v: true,
          requireRrmDca: true,
          requireRrmTpc: true,
          rrmChannelWidth: 40,
        },
        { type: 'config.saved', device: 'wlc-core1' },
      ],
    },
  ],
  goals: [
    {
      type: 'wifi.flexRoamingRrm',
      device: 'wlc-core1',
      wlanProfile: 'WLAN-BRANCH',
      policyProfile: 'POL-BRANCH-FLEX',
      requireLocalSwitching: true,
      requireLocalDhcp: true,
      flexProfile: 'FLEX-SPB',
      flexNativeVlan: 20,
      flexMappedVlan: { name: 'BRANCH_USERS', id: 40 },
      require80211r: true,
      require80211k: true,
      require80211v: true,
      requireRrmDca: true,
      requireRrmTpc: true,
      rrmChannelWidth: 40,
    },
    { type: 'config.saved', device: 'wlc-core1' },
  ],
  nextScenarioId: 'wifi-ise-dot1x-sgt-fabric',
  successMessage:
    'На WLC сохранены настройки профилей FlexConnect, функций 802.11r/k/v и RRM 5 ГГц.',
};

// ── 13.3 · Senior: Cisco ISE 802.1X, Dynamic VLAN/SGT over Air & Fabric-Enabled Wireless ──
export const wifiIseDot1xSgtFabricScenario: Scenario = {
  id: 'wifi-ise-dot1x-sgt-fabric',
  title: '13.3 · Enterprise Wi-Fi: Cisco ISE 802.1X, динамические VLAN/SGT и Fabric Wireless',
  brief: 'ISE-PSN-1 10.10.10.50 / ISE_DOT1X. Включите WLAN-ENT-8021X (10, CORP-ENTERPRISE, WPA3/802.1X) и POL-FABRIC-CORP (aaa-override, RADIUS profiling, VN_CORP, dynamic SGT). Свяжите в TAG-SDA-CAMPUS, включите Fabric, проверьте сводку Fabric, wr.',
  description:
    'Архитектура беспроводной сети крупного энтерпрайза: интеграция Catalyst 9800 с Cisco ISE (WPA3-Enterprise + 802.1X), динамическое назначение VLAN и TrustSec SGT-тегов по воздуху (aaa-override + radius-profiling) и включение Fabric-Enabled Wireless. Настройте WLAN-ENT-8021X (SSID CORP-ENTERPRISE, ID 10), включите Policy Profile POL-FABRIC-CORP с VN_CORP и динамическим SGT, свяжите их в TAG-SDA-CAMPUS. Проверьте сводку Fabric и сохраните конфигурацию.',
  vendor: 'cisco-ios',
  concepts: ['Cisco ISE 802.1X', 'WPA3-Enterprise', 'Dynamic VLAN & SGT', 'Fabric-Enabled Wireless', 'SD-Access'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'wlc-sda1',
    devices: {
      'wlc-sda1': {
        id: 'wlc-sda1',
        hostname: 'WLC-9800-SDA',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: {
          1: { id: 1, name: 'default', active: true },
          20: { id: 20, name: 'FABRIC_AP', active: true },
          100: { id: 100, name: 'CAMPUS_VN', active: true },
        },
        routes: [],
        interfaces: {
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'To SD-Access Control-Plane / Border',
            ipv4: { address: '10.100.0.5', prefix: 24, mask: '255.255.255.0' },
          },
        },
      },
    },
    links: [],
  },
  steps: [
    {
      id: 'wifi3-ise-fabric-global',
      instruction:
        'Войдите в global config и подключите Cisco ISE RADIUS (radius server ISE-PSN-1 address ipv4 10.10.10.50 auth-list ISE_DOT1X) и активируйте SD-Access Fabric-Enabled Wireless (wireless fabric enable). Создайте wlan WLAN-ENT-8021X 10 CORP-ENTERPRISE, укажите security dot1x authentication-list ISE_DOT1X и security wpa wpa3, включите WLAN (no shutdown). В global config создайте wireless profile policy POL-FABRIC-CORP, включите aaa-override и radius-profiling, задайте fabric vn VN_CORP и sgt-policy dynamic, включите профиль (no shutdown). Вернитесь в global config и в wireless tag policy TAG-SDA-CAMPUS свяжите WLAN с профилем командой wlan WLAN-ENT-8021X policy POL-FABRIC-CORP.',
      hint: 'enable -> conf t -> radius server ISE-PSN-1 address ipv4 10.10.10.50 auth-list ISE_DOT1X -> wireless fabric enable -> wlan WLAN-ENT-8021X 10 CORP-ENTERPRISE -> security dot1x authentication-list ISE_DOT1X -> security wpa wpa3 -> no shutdown -> exit -> wireless profile policy POL-FABRIC-CORP -> aaa-override -> radius-profiling -> fabric vn VN_CORP -> sgt-policy dynamic -> no shutdown -> exit -> wireless tag policy TAG-SDA-CAMPUS -> wlan WLAN-ENT-8021X policy POL-FABRIC-CORP',
      explanation:
        'В Fabric-Enabled Wireless контроллер 9800 отвечает за плоскость управления (Control Plane), а точки доступа сами инкапсулируют трафик клиентов в VXLAN с SGT-тегами прямо на фабричный коммутатор.',
      accept: [
        {
          type: 'wifi.iseFabricWireless',
          device: 'wlc-sda1',
          iseServerName: 'ISE-PSN-1',
          iseServerIp: '10.10.10.50',
          authList: 'ISE_DOT1X',
          wlanProfile: 'WLAN-ENT-8021X',
          wlanId: 10,
          ssid: 'CORP-ENTERPRISE',
          requireWpa3Dot1x: true,
          policyProfile: 'POL-FABRIC-CORP',
          policyTag: 'TAG-SDA-CAMPUS',
          requireAaaOverride: true,
          requireRadiusProfiling: true,
          requireFabric: true,
          fabricVn: 'VN_CORP',
          requireDynamicSgt: true,
        },
      ],
    },
    {
      id: 'wifi3-audit-save',
      instruction:
        'Проверьте состояние Fabric-Enabled Wireless и динамической выдачи SGT командой show wireless fabric summary и сохраните конфигурацию (wr).',
      hint: 'end -> show wireless fabric summary -> wr',
      explanation:
        'Сводка показывает настроенное состояние Fabric, привязку VN_CORP и включение динамического SGT в модели контроллера.',
      accept: [
        {
          type: 'wifi.iseFabricWireless',
          device: 'wlc-sda1',
          iseServerName: 'ISE-PSN-1',
          iseServerIp: '10.10.10.50',
          authList: 'ISE_DOT1X',
          wlanProfile: 'WLAN-ENT-8021X',
          wlanId: 10,
          ssid: 'CORP-ENTERPRISE',
          requireWpa3Dot1x: true,
          policyProfile: 'POL-FABRIC-CORP',
          policyTag: 'TAG-SDA-CAMPUS',
          requireAaaOverride: true,
          requireRadiusProfiling: true,
          requireFabric: true,
          fabricVn: 'VN_CORP',
          requireDynamicSgt: true,
          requireWirelessAudit: true,
        },
        { type: 'config.saved', device: 'wlc-sda1' },
      ],
    },
  ],
  goals: [
    {
      type: 'wifi.iseFabricWireless',
      device: 'wlc-sda1',
      iseServerName: 'ISE-PSN-1',
      iseServerIp: '10.10.10.50',
      authList: 'ISE_DOT1X',
      wlanProfile: 'WLAN-ENT-8021X',
      wlanId: 10,
      ssid: 'CORP-ENTERPRISE',
      requireWpa3Dot1x: true,
      policyProfile: 'POL-FABRIC-CORP',
      policyTag: 'TAG-SDA-CAMPUS',
      requireAaaOverride: true,
      requireRadiusProfiling: true,
      requireFabric: true,
      fabricVn: 'VN_CORP',
      requireDynamicSgt: true,
      requireWirelessAudit: true,
    },
    { type: 'config.saved', device: 'wlc-sda1' },
  ],
  nextScenarioId: 'wifi-incident-live-triage',
  successMessage:
    'Уровень Senior Wireless Architect подтверждён: WPA3-Enterprise 802.1X через Cisco ISE, динамические VLAN/SGT и SD-Access Fabric-Enabled Wireless полностью развёрнуты!',
};

// ── 13.4 · Senior Incident Live Triage: PoE+ Degraded AP + WAN Outage FlexConnect + Roaming + ISE AAA-Override ──
export const wifiIncidentLiveTriageScenario: Scenario = {
  id: 'wifi-incident-live-triage',
  title: '13.4 · Авария корпоративного Wi-Fi (Live Syslog): PoE+, FlexConnect, 802.11r/k/v и ISE',
  brief: 'На BR-SW-1 включите terminal monitor и прочитайте логи. Gi0/2: VLAN 20, PoE+ auto ≥25,5 Вт, CDP/LLDP. POL-CORP-BR: local switching/DHCP, ISE_DOT1X, aaa-override, RADIUS profiling и dynamic SGT. WLAN-CORP-BR: 802.11r/k/v, RRM DCA/TPC. show wireless client summary, wr на обоих.',
  description:
    'Массовые жалобы из филиала после замены коммутатора и обновления WLC: точка доступа на BR-SW-1 работает в урезанном режиме (мало PoE+, выключен LLDP), при обрыве WAN филиальный Wi-Fi падает (central switching), обрываются звонки при роуминге (нет 802.11r/k/v), а ISE не может назначить динамический VLAN/SGT (нет aaa-override). Разберите учебные live-логи и исправьте конфигурацию коммутатора и WLC. Результат конфигурационный: AP, клиент и моделируемый обрыв WAN в стенде отсутствуют.',
  vendor: 'cisco-ios',
  concepts: ['Wireless Incident Triage', 'Live Syslog', 'PoE+ Troubleshooting', 'FlexConnect Recovery', 'ISE AAA-Override'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  liveLogsDefault: true,
  initialState: {
    activeDeviceId: 'br-sw1',
    devices: {
      'br-sw1': {
        id: 'br-sw1',
        hostname: 'BR-SW-1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        vlans: {
          1: { id: 1, name: 'default', active: true },
          20: { id: 20, name: 'AP_MGMT', active: true },
          40: { id: 40, name: 'BRANCH_WIFI', active: true },
        },
        routes: [],
        interfaces: {
          'GigabitEthernet0/2': {
            name: 'GigabitEthernet0/2',
            adminUp: true,
            description: 'AP-BR-01 (Cisco C9130AXI-E)',
            switchport: { mode: 'access', accessVlan: 20 },
            // Fault 1: capped at 7000mW static and no LLDP!
            poe: { mode: 'static', maxMw: 7000, drawnMw: 7000, deviceClass: '2 (Low-Power!)' },
            cdpEnabled: false,
            lldpTransmit: false,
            lldpReceive: false,
          },
          'GigabitEthernet0/24': {
            name: 'GigabitEthernet0/24',
            adminUp: true,
            description: 'WAN Uplink to WLC-9800-PROD',
            switchport: { mode: 'trunk', trunkAllowed: [20, 40] },
          },
        },
      },
      'wlc-prod1': {
        id: 'wlc-prod1',
        hostname: 'WLC-9800-PROD',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: {
          1: { id: 1, name: 'default', active: true },
          20: { id: 20, name: 'AP_MGMT', active: true },
          40: { id: 40, name: 'BRANCH_WIFI', active: true },
        },
        routes: [],
        interfaces: {
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'From Branch WAN',
            switchport: { mode: 'trunk', trunkAllowed: [20, 40] },
          },
        },
        wireless: {
          iseRadiusServer: { name: 'ISE-PSN-1', ip: '10.10.10.50', authList: 'ISE_DOT1X' },
          wlans: {
            'WLAN-CORP-BR': {
              profileName: 'WLAN-CORP-BR',
              wlanId: 5,
              ssid: 'CORP-SECURE',
              shutdown: false,
              securityMode: 'wpa3-dot1x',
              authList: 'ISE_DOT1X',
              // Fault 3: 802.11r/k/v disabled!
              fastTransition80211r: false,
              dot11k: false,
              bssTransition80211v: false,
            },
          },
          policyProfiles: {
            'POL-CORP-BR': {
              name: 'POL-CORP-BR',
              shutdown: false,
              vlanId: 40,
              // Fault 2: stuck in central switching/dhcp instead of FlexConnect!
              centralSwitching: true,
              centralDhcp: true,
              // Fault 4: aaa-override & dynamic SGT disabled!
              aaaOverride: false,
              radiusProfiling: false,
              dynamicSgt: false,
            },
          },
          policyTags: {
            'TAG-BR-PROD': { 'WLAN-CORP-BR': 'POL-CORP-BR' },
          },
        },
      },
    },
    links: [
      { a: 'br-sw1', aIf: 'GigabitEthernet0/24', b: 'wlc-prod1', bIf: 'GigabitEthernet0/1', up: true },
    ],
  },
  steps: [
    {
      id: 'wifi4-live-logs',
      instruction:
        'На BR-SW-1 включите terminal monitor и проверьте show logging, чтобы увидеть аварию питания %ILPOWER-3-CONTROLLER_PORT_ERR на порту точки доступа Gi0/2.',
      hint: 'en -> terminal monitor -> show logging',
      explanation:
        'Сислог сразу показывает нехватку PoE+ (7000 mW вместо 25500+ mW) и отсутствие LLDP-согласования.',
      accept: [
        { type: 'ops.liveLogs', device: 'br-sw1', requireTerminalMonitor: true, requireShowLogging: true },
      ],
    },
    {
      id: 'wifi4-fix-poe-switch',
      instruction:
        'Восстановите PoE+ на BR-SW-1: включите lldp run, а на GigabitEthernet0/2 задайте power inline auto max 30000, cdp enable, lldp transmit и lldp receive.',
      hint: 'conf t -> lldp run -> int gi0/2 -> power inline auto max 30000 -> cdp enable -> lldp transmit -> lldp receive',
      explanation:
        'Исправляет локальный лимит мощности и настройки обнаружения соседей на порту AP.',
      accept: [
        {
          type: 'wifi.apPortPoe',
          device: 'br-sw1',
          apIf: 'GigabitEthernet0/2',
          requirePoeAuto: true,
          minPoeMw: 25500,
          requireCdp: true,
          requireLldp: true,
          requireAccessVlan: 20,
        },
      ],
    },
    {
      id: 'wifi4-fix-wlc-flex-roam',
      instruction:
        'Переключитесь на WLC-9800-PROD: переведите POL-CORP-BR в FlexConnect (no central switching, no central dhcp), включите 802.11r/k/v (security ft, radio policy dot11k, bss-transition) в WLAN-CORP-BR и активируйте 5 GHz RRM (dca + txpower auto).',
      hint: 'wireless profile policy POL-CORP-BR -> no central switching -> no central dhcp -> exit -> wlan WLAN-CORP-BR 5 CORP-SECURE -> security ft -> radio policy dot11k -> bss-transition -> exit -> ap dot11 5ghz rrm channel dca -> ap dot11 5ghz rrm txpower auto',
      explanation:
        'Настраивает локальную коммутацию и DHCP в Policy Profile, а также функции роуминга и RRM на WLC.',
      accept: [
        {
          type: 'wifi.flexRoamingRrm',
          device: 'wlc-prod1',
          wlanProfile: 'WLAN-CORP-BR',
          policyProfile: 'POL-CORP-BR',
          requireLocalSwitching: true,
          requireLocalDhcp: true,
          require80211r: true,
          require80211k: true,
          require80211v: true,
          requireRrmDca: true,
          requireRrmTpc: true,
        },
      ],
    },
    {
      id: 'wifi4-fix-ise-save',
      instruction:
        'Включите динамическую выдачу VLAN/SGT от Cisco ISE в POL-CORP-BR (aaa-override, radius-profiling, sgt-policy dynamic), проверьте show wireless client summary и сохраните конфигурацию (wr) на обоих устройствах.',
      hint: 'wireless profile policy POL-CORP-BR -> aaa-override -> radius-profiling -> sgt-policy dynamic -> end -> show wireless client summary -> wr (и wr на BR-SW-1)',
      explanation:
        'Включает параметры динамического VLAN и SGT от Cisco ISE в профиле WLC.',
      accept: [
        {
          type: 'wifi.iseFabricWireless',
          device: 'wlc-prod1',
          authList: 'ISE_DOT1X',
          wlanProfile: 'WLAN-CORP-BR',
          policyProfile: 'POL-CORP-BR',
          requireAaaOverride: true,
          requireRadiusProfiling: true,
          requireDynamicSgt: true,
          requireWirelessAudit: true,
        },
        { type: 'config.saved', device: 'br-sw1' },
        { type: 'config.saved', device: 'wlc-prod1' },
      ],
    },
  ],
  goals: [
    { type: 'ops.liveLogs', device: 'br-sw1', requireTerminalMonitor: true, requireShowLogging: true },
    {
      type: 'wifi.apPortPoe',
      device: 'br-sw1',
      apIf: 'GigabitEthernet0/2',
      requirePoeAuto: true,
      minPoeMw: 25500,
      requireCdp: true,
      requireLldp: true,
      requireAccessVlan: 20,
    },
    {
      type: 'wifi.flexRoamingRrm',
      device: 'wlc-prod1',
      wlanProfile: 'WLAN-CORP-BR',
      policyProfile: 'POL-CORP-BR',
      requireLocalSwitching: true,
      requireLocalDhcp: true,
      require80211r: true,
      require80211k: true,
      require80211v: true,
      requireRrmDca: true,
      requireRrmTpc: true,
    },
    {
      type: 'wifi.iseFabricWireless',
      device: 'wlc-prod1',
      authList: 'ISE_DOT1X',
      wlanProfile: 'WLAN-CORP-BR',
      policyProfile: 'POL-CORP-BR',
      requireAaaOverride: true,
      requireRadiusProfiling: true,
      requireDynamicSgt: true,
      requireWirelessAudit: true,
    },
    { type: 'config.saved', device: 'br-sw1' },
    { type: 'config.saved', device: 'wlc-prod1' },
  ],
  successMessage:
    'На коммутаторе и WLC сохранены исправленные настройки PoE+, FlexConnect, 802.11r/k/v, RRM и ISE VLAN/SGT.',
};
