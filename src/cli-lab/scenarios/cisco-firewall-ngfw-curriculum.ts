import { DMZ_HTTPS_PROBE } from '../engine/FirewallPacketTracer';
import type { Scenario } from '../engine/types';

/**
 * Stage 7: Периметровая безопасность и Межсетевые экраны (NGFW / Cisco ASA / FTD)
 * 4 progressive production scenarios: Junior -> Middle -> Senior -> Senior Incident Live Triage
 */

// ── 12.1 · Junior: Security Zones, Dynamic PAT & DMZ Static NAT / Port Forwarding ──
export const fwAsaZonesNatDmzScenario: Scenario = {
  id: 'fw-asa-zones-nat-dmz',
  title: '12.1 · Периметр ASA: Зоны Inside/Outside/DMZ, Dynamic PAT и Static NAT DMZ',
  brief: 'ASA Gi0/0 outside/0, Gi0/1 inside/100, Gi0/2 dmz/50. PAT 10.10.10.0/24 (OBJ-LAN-INSIDE); Static NAT OBJ-DMZ-WEB 203.0.113.50:443→172.16.50.10:443. OUTSIDE-IN разрешает HTTPS. packet-tracer outside с 198.51.100.77:51234 на VIP:443 → ALLOW. wr.',
  description:
    'Базовая настройка корпоративного межсетевого экрана Cisco ASA на стыке ядра, DMZ и провайдера: изоляция зон безопасности (inside/100, dmz/50, outside/0), трансляция серой LAN в белый IP провайдера (Dynamic PAT) и публикация внутреннего HTTPS-портала из DMZ наружу через Static NAT + входящий ACL.',
  vendor: 'cisco-ios',
  concepts: ['ASA Security Zones', 'nameif & security-level', 'Dynamic PAT', 'Static NAT / Port Forwarding', 'packet-tracer'],
  difficulty: 1,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'asa-edge1',
    devices: {
      'asa-edge1': {
        id: 'asa-edge1',
        hostname: 'ASA-EDGE-1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        routes: [{ prefix: '0.0.0.0', prefixLen: 0, nextHop: '203.0.113.1' }],
        interfaces: {
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            description: 'ISP-Uplink-Outside',
            ipv4: { address: '203.0.113.2', prefix: 24, mask: '255.255.255.0' },
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'Core-LAN-Inside',
            ipv4: { address: '10.10.10.1', prefix: 24, mask: '255.255.255.0' },
          },
          'GigabitEthernet0/2': {
            name: 'GigabitEthernet0/2',
            adminUp: true,
            description: 'DMZ-Web-Segment',
            ipv4: { address: '172.16.50.1', prefix: 24, mask: '255.255.255.0' },
          },
        },
      },
      'core-sw1': {
        id: 'core-sw1',
        hostname: 'CORE-SW-1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        routes: [{ prefix: '0.0.0.0', prefixLen: 0, nextHop: '10.10.10.1' }],
        interfaces: {
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'To ASA-EDGE-1 Inside',
            ipv4: { address: '10.10.10.2', prefix: 24, mask: '255.255.255.0' },
          },
        },
      },
      'dmz-web1': {
        id: 'dmz-web1',
        hostname: 'DMZ-WEB-01',
        vendor: 'linux-host',
        privilege: 15,
        modeCtx: { mode: 'exec' },
        vlans: {},
        routes: [{ prefix: '0.0.0.0', prefixLen: 0, nextHop: '172.16.50.1' }],
        interfaces: {
          eth0: {
            name: 'eth0',
            adminUp: true,
            description: 'DMZ Web Portal (TCP/443)',
            ipv4: { address: '172.16.50.10', prefix: 24, mask: '255.255.255.0' },
          },
        },
      },
    },
    links: [
      { a: 'asa-edge1', aIf: 'GigabitEthernet0/1', b: 'core-sw1', bIf: 'GigabitEthernet0/1', up: true },
      { a: 'asa-edge1', aIf: 'GigabitEthernet0/2', b: 'dmz-web1', bIf: 'eth0', up: true },
    ],
  },
  steps: [
    {
      id: 'fw1-zones',
      instruction:
        'Настройте 3 зоны безопасности на ASA-EDGE-1: Gi0/0 → nameif outside (security-level 0), Gi0/1 → nameif inside (security-level 100), Gi0/2 → nameif dmz (security-level 50).',
      hint: 'int gi0/0 -> nameif outside -> security-level 0; int gi0/1 -> nameif inside -> security-level 100; int gi0/2 -> nameif dmz -> security-level 50',
      explanation:
        'На Cisco ASA трафик из зоны с более высоким security-level в более низкий разрешён stateful-движком, а из outside (0) в dmz (50) или inside (100) по умолчанию заблокирован.',
      accept: [
        {
          type: 'fw.zonesNat',
          device: 'asa-edge1',
          zones: [
            { ifName: 'GigabitEthernet0/0', nameif: 'outside', securityLevel: 0 },
            { ifName: 'GigabitEthernet0/1', nameif: 'inside', securityLevel: 100 },
            { ifName: 'GigabitEthernet0/2', nameif: 'dmz', securityLevel: 50 },
          ],
        },
      ],
    },
    {
      id: 'fw1-pat',
      instruction:
        'Настройте Dynamic PAT для выхода корпоративной сети в интернет: создайте object network OBJ-LAN-INSIDE, задайте subnet 10.10.10.0 255.255.255.0 и правило nat (inside,outside) dynamic interface.',
      hint: 'object network OBJ-LAN-INSIDE -> subnet 10.10.10.0 255.255.255.0 -> nat (inside,outside) dynamic interface',
      explanation:
        'Auto NAT (Object NAT) транслирует тысячи серых хостов 10.10.10.0/24 в один белый адрес интерфейса outside (203.0.113.2) с подменой портов.',
      accept: [
        {
          type: 'fw.zonesNat',
          device: 'asa-edge1',
          zones: [
            { ifName: 'GigabitEthernet0/0', nameif: 'outside', securityLevel: 0 },
            { ifName: 'GigabitEthernet0/1', nameif: 'inside', securityLevel: 100 },
            { ifName: 'GigabitEthernet0/2', nameif: 'dmz', securityLevel: 50 },
          ],
          patObject: {
            name: 'OBJ-LAN-INSIDE',
            subnet: '10.10.10.0',
            mask: '255.255.255.0',
            srcZone: 'inside',
            dstZone: 'outside',
          },
        },
      ],
    },
    {
      id: 'fw1-static-nat-dmz',
      instruction:
        'Опубликуйте DMZ веб-сервер 172.16.50.10 наружу: создайте object network OBJ-DMZ-WEB, укажите host 172.16.50.10 и Static Port Forwarding nat (dmz,outside) static 203.0.113.50 service tcp 443 443.',
      hint: 'object network OBJ-DMZ-WEB -> host 172.16.50.10 -> nat (dmz,outside) static 203.0.113.50 service tcp 443 443',
      explanation:
        'Пробрасывает только HTTPS (TCP/443) с белого IP 203.0.113.50 на реальный адрес DMZ-сервера 172.16.50.10, оставляя остальные порты закрытыми.',
      accept: [
        {
          type: 'fw.zonesNat',
          device: 'asa-edge1',
          patObject: {
            name: 'OBJ-LAN-INSIDE',
            subnet: '10.10.10.0',
            mask: '255.255.255.0',
            srcZone: 'inside',
            dstZone: 'outside',
          },
          staticNatObject: {
            name: 'OBJ-DMZ-WEB',
            hostIp: '172.16.50.10',
            srcZone: 'dmz',
            dstZone: 'outside',
            mappedIp: '203.0.113.50',
            serviceProto: 'tcp',
            realPort: '443',
            mappedPort: '443',
          },
        },
      ],
    },
    {
      id: 'fw1-outside-acl',
      instruction:
        'Разрешите входящие HTTPS-подключения из интернета к реальному IP сервера: access-list OUTSIDE-IN extended permit tcp any host 172.16.50.10 eq 443 и примените access-group OUTSIDE-IN in interface outside.',
      hint: 'exit -> access-list OUTSIDE-IN extended permit tcp any host 172.16.50.10 eq 443 -> access-group OUTSIDE-IN in interface outside',
      explanation:
        'Важнейшее правило Cisco ASA 8.3+: входящий ACL на outside проверяется ПОСЛЕ UN-NAT, поэтому в качестве назначения указывается реальный IP 172.16.50.10, а не белый 203.0.113.50.',
      accept: [
        {
          type: 'fw.zonesNat',
          device: 'asa-edge1',
          outsideAcl: {
            aclName: 'OUTSIDE-IN',
            dstHost: '172.16.50.10',
            port: '443',
            appliedZone: 'outside',
          },
        },
      ],
    },
    {
      id: 'fw1-verify-save',
      instruction:
        'Проверьте прохождение пакета из интернета до DMZ через packet-tracer input outside tcp 198.51.100.77 51234 203.0.113.50 443 и сохраните конфигурацию (wr).',
      hint: 'end -> packet-tracer input outside tcp 198.51.100.77 51234 203.0.113.50 443 -> wr',
      explanation:
        'packet-tracer пошагово эмулирует пайплайн ASA (UN-NAT → ACL → Flow-Creation) и сразу показывает Action: allow.',
      accept: [
        {
          type: 'fw.zonesNat',
          device: 'asa-edge1',
          zones: [
            { ifName: 'GigabitEthernet0/0', nameif: 'outside', securityLevel: 0 },
            { ifName: 'GigabitEthernet0/1', nameif: 'inside', securityLevel: 100 },
            { ifName: 'GigabitEthernet0/2', nameif: 'dmz', securityLevel: 50 },
          ],
          patObject: {
            name: 'OBJ-LAN-INSIDE',
            subnet: '10.10.10.0',
            mask: '255.255.255.0',
            srcZone: 'inside',
            dstZone: 'outside',
          },
          staticNatObject: {
            name: 'OBJ-DMZ-WEB',
            hostIp: '172.16.50.10',
            srcZone: 'dmz',
            dstZone: 'outside',
            mappedIp: '203.0.113.50',
            serviceProto: 'tcp',
            realPort: '443',
            mappedPort: '443',
          },
          outsideAcl: {
            aclName: 'OUTSIDE-IN',
            dstHost: '172.16.50.10',
            port: '443',
            appliedZone: 'outside',
          },
          packetTracerProbe: DMZ_HTTPS_PROBE,
        },
        { type: 'config.saved', device: 'asa-edge1' },
      ],
    },
  ],
  goals: [
    {
      type: 'fw.zonesNat',
      device: 'asa-edge1',
      zones: [
        { ifName: 'GigabitEthernet0/0', nameif: 'outside', securityLevel: 0 },
        { ifName: 'GigabitEthernet0/1', nameif: 'inside', securityLevel: 100 },
        { ifName: 'GigabitEthernet0/2', nameif: 'dmz', securityLevel: 50 },
      ],
      patObject: {
        name: 'OBJ-LAN-INSIDE',
        subnet: '10.10.10.0',
        mask: '255.255.255.0',
        srcZone: 'inside',
        dstZone: 'outside',
      },
      staticNatObject: {
        name: 'OBJ-DMZ-WEB',
        hostIp: '172.16.50.10',
        srcZone: 'dmz',
        dstZone: 'outside',
        mappedIp: '203.0.113.50',
        serviceProto: 'tcp',
        realPort: '443',
        mappedPort: '443',
      },
      outsideAcl: {
        aclName: 'OUTSIDE-IN',
        dstHost: '172.16.50.10',
        port: '443',
        appliedZone: 'outside',
      },
      packetTracerProbe: DMZ_HTTPS_PROBE,
    },
    { type: 'config.saved', device: 'asa-edge1' },
  ],
  nextScenarioId: 'fw-asa-failover-anyconnect-2fa',
  successMessage:
    'Базовый периметр Cisco ASA готов к продакшену: зоны inside/dmz/outside изолированы, PAT работает, а DMZ HTTPS-сервер опубликован и проверен через packet-tracer!',
};

// ── 12.2 · Middle: Active/Standby Failover HA & AnyConnect Remote Access VPN with 2FA ──
export const fwAsaFailoverAnyconnect2faScenario: Scenario = {
  id: 'fw-asa-failover-anyconnect-2fa',
  title: '12.2 · Отказоустойчивый периметр: Active/Standby Failover и AnyConnect VPN с 2FA',
  brief: 'ASA primary: FOLAN Gi0/2, STATEFUL Gi0/3, ключ HA-KEY-2026, мониторинг inside/outside. AnyConnect outside: CORP-RA-VPN/GP_CORP_VPN, VPN_POOL 10.250.0.10–.200, AD_RADIUS RADIUS 10.10.10.50 → DUO_MFA Duo 10.10.10.55. wr.',
  description:
    'Устранение единой точки отказа на периметре: построение кластера Active/Standby Stateful Failover (LAN + Stateful линки, шифрованный ключ, мониторинг зон) и запуск удалённого доступа Cisco AnyConnect / Secure Client с двухфакторной аутентификацией (RADIUS AD + Duo 2FA). Настраивайте ASA-HA-PRI. На ASA-HA-SEC уже заданы роль secondary, состояние failover и интерфейсы FOLAN и STATEFUL.',
  vendor: 'cisco-ios',
  concepts: ['Active/Standby Failover', 'Stateful HA', 'AnyConnect SSL VPN', '2FA / MFA', 'Split-Tunneling'],
  difficulty: 2,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'asa-pri',
    devices: {
      'asa-pri': {
        id: 'asa-pri',
        hostname: 'ASA-HA-PRI',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        routes: [{ prefix: '0.0.0.0', prefixLen: 0, nextHop: '203.0.113.1' }],
        interfaces: {
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            nameif: 'outside',
            securityLevel: 0,
            description: 'ISP-Outside-VIP',
            ipv4: { address: '203.0.113.2', prefix: 24, mask: '255.255.255.0' },
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            nameif: 'inside',
            securityLevel: 100,
            description: 'Corp-Inside-VIP',
            ipv4: { address: '10.10.10.1', prefix: 24, mask: '255.255.255.0' },
          },
          'GigabitEthernet0/2': {
            name: 'GigabitEthernet0/2',
            adminUp: true,
            description: 'HA-Failover-LAN-Link',
          },
          'GigabitEthernet0/3': {
            name: 'GigabitEthernet0/3',
            adminUp: true,
            description: 'HA-Stateful-Sync-Link',
          },
        },
      },
      'asa-sec': {
        id: 'asa-sec',
        hostname: 'ASA-HA-SEC',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        routes: [],
        interfaces: {
          'GigabitEthernet0/2': {
            name: 'GigabitEthernet0/2',
            adminUp: true,
            description: 'HA-Failover-LAN-Peer',
          },
          'GigabitEthernet0/3': {
            name: 'GigabitEthernet0/3',
            adminUp: true,
            description: 'HA-Stateful-Sync-Peer',
          },
        },
        firewall: {
          failover: {
            enabled: true,
            unit: 'secondary',
            lanName: 'FOLAN',
            lanIf: 'GigabitEthernet0/2',
            linkName: 'STATEFUL',
            linkIf: 'GigabitEthernet0/3',
          },
        },
      },
    },
    links: [
      { a: 'asa-pri', aIf: 'GigabitEthernet0/2', b: 'asa-sec', bIf: 'GigabitEthernet0/2', up: true },
      { a: 'asa-pri', aIf: 'GigabitEthernet0/3', b: 'asa-sec', bIf: 'GigabitEthernet0/3', up: true },
    ],
  },
  steps: [
    {
      id: 'fw2-ha-failover',
      instruction:
        'Соберите Active/Standby Failover на ASA-HA-PRI: роль primary, LAN-интерфейс FOLAN на Gi0/2 (IP 10.254.0.1/30 standby 10.254.0.2), Stateful-линк STATEFUL на Gi0/3, ключ HA-KEY-2026, monitor-interface inside и outside, и включите failover.',
      hint: 'failover lan unit primary -> failover lan interface FOLAN gi0/2 -> failover interface ip FOLAN 10.254.0.1 255.255.255.252 standby 10.254.0.2 -> failover link STATEFUL gi0/3 -> failover key HA-KEY-2026 -> monitor-interface inside -> monitor-interface outside -> failover',
      explanation:
        'Stateful Failover реплицирует не только конфигурацию, но и активные TCP/VPN-сессии на резервный узел ASA-HA-SEC.',
      accept: [
        {
          type: 'fw.haAnyconnect',
          device: 'asa-pri',
          requireFailover: true,
          failoverUnit: 'primary',
          failoverLanIf: 'GigabitEthernet0/2',
          failoverLinkIf: 'GigabitEthernet0/3',
          failoverKey: 'HA-KEY-2026',
          monitoredZones: ['inside', 'outside'],
        },
      ],
    },
    {
      id: 'fw2-pool-aaa-2fa',
      instruction:
        'Подготовьте пул и двухфакторную аутентификацию для удалённых сотрудников: ip local pool VPN_POOL 10.250.0.10-10.250.0.200 mask 255.255.255.0, первичный AAA-сервер AD_RADIUS (protocol radius, host 10.10.10.50) и вторичный 2FA-сервер DUO_MFA (protocol duo-2fa, host 10.10.10.55).',
      hint: 'ip local pool VPN_POOL 10.250.0.10-10.250.0.200 mask 255.255.255.0 -> aaa-server AD_RADIUS protocol radius -> aaa-server AD_RADIUS host 10.10.10.50 -> aaa-server DUO_MFA protocol duo-2fa -> aaa-server DUO_MFA host 10.10.10.55',
      explanation:
        'Комбинация AD RADIUS (1FA пароль) + Duo MFA (2FA Push/OTP) — отраслевой стандарт защиты Remote Access VPN.',
      accept: [
        {
          type: 'fw.haAnyconnect',
          device: 'asa-pri',
          poolName: 'VPN_POOL',
          poolRange: '10.250.0.10-10.250.0.200',
          aaaPrimary: 'AD_RADIUS',
          aaaPrimaryServer: { hostIp: '10.10.10.50', protocol: 'radius' },
          aaaSecondary2fa: 'DUO_MFA',
          aaaSecondaryServer: { hostIp: '10.10.10.55', protocol: 'duo-2fa' },
        },
      ],
    },
    {
      id: 'fw2-webvpn-gp',
      instruction:
        'Активируйте WebVPN AnyConnect на outside (webvpn -> enable outside -> anyconnect enable) и настройте групповую политику GP_CORP_VPN (ssl-client, dns-server value 10.10.10.10, split-tunnel-policy tunnelspecified).',
      hint: 'webvpn -> enable outside -> anyconnect enable -> exit -> group-policy GP_CORP_VPN internal -> group-policy GP_CORP_VPN attributes -> vpn-tunnel-protocol ssl-client -> dns-server value 10.10.10.10 -> split-tunnel-policy tunnelspecified',
      explanation:
        'Групповая политика задаёт протокол SSL/DTLS, корпоративный DNS и раздельный туннель для удалённых рабочих станций.',
      accept: [
        {
          type: 'fw.haAnyconnect',
          device: 'asa-pri',
          webvpnZone: 'outside',
          groupPolicy: 'GP_CORP_VPN',
        },
      ],
    },
    {
      id: 'fw2-tunnel-group-save',
      instruction:
        'Соберите профиль подключения tunnel-group CORP-RA-VPN (type remote-access), привяжите в general-attributes пул VPN_POOL, AD_RADIUS, secondary DUO_MFA и default-group-policy GP_CORP_VPN, затем сохраните конфигурацию (wr).',
      hint: 'exit -> tunnel-group CORP-RA-VPN type remote-access -> tunnel-group CORP-RA-VPN general-attributes -> address-pool VPN_POOL -> authentication-server-group AD_RADIUS -> secondary-authentication-server-group DUO_MFA -> default-group-policy GP_CORP_VPN -> end -> wr',
      explanation:
        'После сборки tunnel-group можно сразу проверить активный статус через show failover и show vpn-sessiondb anyconnect.',
      accept: [
        {
          type: 'fw.haAnyconnect',
          device: 'asa-pri',
          requireFailover: true,
          failoverUnit: 'primary',
          failoverLanIf: 'GigabitEthernet0/2',
          failoverLinkIf: 'GigabitEthernet0/3',
          failoverKey: 'HA-KEY-2026',
          monitoredZones: ['inside', 'outside'],
          poolName: 'VPN_POOL',
          poolRange: '10.250.0.10-10.250.0.200',
          aaaPrimary: 'AD_RADIUS',
          aaaPrimaryServer: { hostIp: '10.10.10.50', protocol: 'radius' },
          aaaSecondary2fa: 'DUO_MFA',
          aaaSecondaryServer: { hostIp: '10.10.10.55', protocol: 'duo-2fa' },
          webvpnZone: 'outside',
          groupPolicy: 'GP_CORP_VPN',
          tunnelGroup: 'CORP-RA-VPN',
        },
        { type: 'config.saved', device: 'asa-pri' },
      ],
    },
  ],
  goals: [
    {
      type: 'fw.haAnyconnect',
      device: 'asa-pri',
      requireFailover: true,
      failoverUnit: 'primary',
      failoverLanIf: 'GigabitEthernet0/2',
      failoverLinkIf: 'GigabitEthernet0/3',
      failoverKey: 'HA-KEY-2026',
      monitoredZones: ['inside', 'outside'],
      poolName: 'VPN_POOL',
      poolRange: '10.250.0.10-10.250.0.200',
      aaaPrimary: 'AD_RADIUS',
      aaaPrimaryServer: { hostIp: '10.10.10.50', protocol: 'radius' },
      aaaSecondary2fa: 'DUO_MFA',
      aaaSecondaryServer: { hostIp: '10.10.10.55', protocol: 'duo-2fa' },
      webvpnZone: 'outside',
      groupPolicy: 'GP_CORP_VPN',
      tunnelGroup: 'CORP-RA-VPN',
    },
    { type: 'config.saved', device: 'asa-pri' },
  ],
  nextScenarioId: 'fw-ftd-ngfw-ips-avc-tls',
  successMessage:
    'На ASA-HA-PRI сохранены настройки Stateful Failover и профиля AnyConnect с AD RADIUS и Duo 2FA.',
};

// ── 12.3 · Senior: Cisco Firepower NGFW (FTD) — IPS/IDS, AVC, URL Filtering & TLS Decryption ──
export const fwFtdNgfwIpsAvcTlsScenario: Scenario = {
  id: 'fw-ftd-ngfw-ips-avc-tls',
  title: '12.3 · Cisco Firepower NGFW (FTD): IPS, контроль приложений (AVC), URL и TLS-дешифрование',
  brief: 'CORP-NGFW-ACP на outside: BALANCED_SEC prevention, блок BitTorrent/Tor и malware/phishing, TLS trustpoint CORP-SUB-CA, default allow. Проверьте show firepower policy и выполните wr.',
  description:
    'Внедрение глубокой L7-инспекции на межсетевом экране нового поколения Cisco Firepower Threat Defense (FTD): включение inline-предотвращения вторжений (Snort 3 IPS), блокировка рискованных приложений (BitTorrent, Tor) через AVC, фильтрация вредоносных URL-категорий и настройка TLS/SSL-дешифрования. Для этой лабы используйте учебный синтаксис CLI Studio (ngfw policy).',
  vendor: 'cisco-ios',
  concepts: ['Cisco Firepower FTD', 'Snort IPS Prevention', 'AVC L7 Control', 'URL Filtering', 'SSL/TLS Decryption'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: {
    activeDeviceId: 'ftd-ngfw1',
    devices: {
      'ftd-ngfw1': {
        id: 'ftd-ngfw1',
        hostname: 'FTD-NGFW-01',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        routes: [{ prefix: '0.0.0.0', prefixLen: 0, nextHop: '203.0.113.1' }],
        interfaces: {
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            nameif: 'outside',
            securityLevel: 0,
            description: 'ISP-Perimeter-FTD',
            ipv4: { address: '203.0.113.10', prefix: 24, mask: '255.255.255.0' },
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            nameif: 'inside',
            securityLevel: 100,
            description: 'Enterprise-Core-FTD',
            ipv4: { address: '10.20.0.1', prefix: 24, mask: '255.255.255.0' },
          },
        },
        firewall: {
          networkObjects: {
            'OBJ-CORP-LAN': {
              name: 'OBJ-CORP-LAN',
              kind: 'subnet',
              ip: '10.20.0.0',
              mask: '255.255.255.0',
              nat: { srcZone: 'inside', dstZone: 'outside', mode: 'dynamic-interface' },
            },
          },
        },
      },
      'core-dist1': {
        id: 'core-dist1',
        hostname: 'CORE-DIST-01',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        routes: [{ prefix: '0.0.0.0', prefixLen: 0, nextHop: '10.20.0.1' }],
        interfaces: {
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            description: 'To FTD-NGFW-01 Inside',
            ipv4: { address: '10.20.0.2', prefix: 24, mask: '255.255.255.0' },
          },
        },
      },
    },
    links: [
      { a: 'ftd-ngfw1', aIf: 'GigabitEthernet0/1', b: 'core-dist1', bIf: 'GigabitEthernet0/1', up: true },
    ],
  },
  steps: [
    {
      id: 'fw3-ips-avc',
      instruction:
        'Создайте политику ngfw policy CORP-NGFW-ACP, подключите inline IPS intrusion-policy BALANCED_SEC mode prevention и заблокируйте приложения bittorrent и tor через application-control block.',
      hint: 'ngfw policy CORP-NGFW-ACP -> intrusion-policy BALANCED_SEC mode prevention -> application-control block bittorrent -> application-control block tor',
      explanation:
        'В отличие от обычного L4-фаервола, NGFW распознаёт P2P и анонимайзеры на уровне сигнатур L7, даже если они маскируются под TCP/443.',
      accept: [
        {
          type: 'fw.ngfwFtd',
          device: 'ftd-ngfw1',
          policyName: 'CORP-NGFW-ACP',
          intrusionPolicyName: 'BALANCED_SEC',
          intrusionMode: 'prevention',
          blockedApps: ['bittorrent', 'tor'],
        },
      ],
    },
    {
      id: 'fw3-url-tls',
      instruction:
        'Настройте URL-фильтрацию (url-filtering block malware и phishing) и включите дешифрование HTTPS-трафика через корпоративный ЦС: ssl-decryption enable trustpoint CORP-SUB-CA.',
      hint: 'url-filtering block malware -> url-filtering block phishing -> ssl-decryption enable trustpoint CORP-SUB-CA',
      explanation:
        'TLS Decryption (Decrypt-Resign) позволяет движку Snort 3 и AVC инспектировать полезную нагрузку внутри зашифрованных HTTPS/TLS 1.3 соединений.',
      accept: [
        {
          type: 'fw.ngfwFtd',
          device: 'ftd-ngfw1',
          policyName: 'CORP-NGFW-ACP',
          blockedUrlCategories: ['malware', 'phishing'],
          sslTrustpoint: 'CORP-SUB-CA',
        },
      ],
    },
    {
      id: 'fw3-apply-audit-save',
      instruction:
        'Задайте default-action allow, примените политику на внешнюю зону (apply interface outside), проверьте развёрнутую политику командой show firepower policy и сохраните конфигурацию (wr).',
      hint: 'default-action allow -> apply interface outside -> end -> show firepower policy -> wr',
      explanation:
        'show firepower policy показывает применённую в стенде политику и параметры её модулей.',
      accept: [
        {
          type: 'fw.ngfwFtd',
          device: 'ftd-ngfw1',
          policyName: 'CORP-NGFW-ACP',
          intrusionPolicyName: 'BALANCED_SEC',
          intrusionMode: 'prevention',
          blockedApps: ['bittorrent', 'tor'],
          blockedUrlCategories: ['malware', 'phishing'],
          sslTrustpoint: 'CORP-SUB-CA',
          defaultAction: 'allow',
          appliedZone: 'outside',
          requireThreatAudit: true,
        },
        { type: 'config.saved', device: 'ftd-ngfw1' },
      ],
    },
  ],
  goals: [
    {
      type: 'fw.ngfwFtd',
      device: 'ftd-ngfw1',
      policyName: 'CORP-NGFW-ACP',
      intrusionPolicyName: 'BALANCED_SEC',
      intrusionMode: 'prevention',
      blockedApps: ['bittorrent', 'tor'],
      blockedUrlCategories: ['malware', 'phishing'],
      sslTrustpoint: 'CORP-SUB-CA',
      defaultAction: 'allow',
      appliedZone: 'outside',
      requireThreatAudit: true,
    },
    { type: 'config.saved', device: 'ftd-ngfw1' },
  ],
  nextScenarioId: 'fw-perimeter-incident-triage',
  successMessage:
    'Политика NGFW применена и сохранена. Настройки IPS, AVC, URL-фильтрации и TLS-дешифрования подтверждены.',
};

// ── 12.4 · Senior Live Incident Triage: Broken DMZ NAT, Failover OFF & Passive IPS ──
export const fwPerimeterIncidentTriageScenario: Scenario = {
  id: 'fw-perimeter-incident-triage',
  title: '12.4 · Авария периметра (Live Syslog): сбой DMZ Static NAT, Failover и Snort IPS',
  brief: 'terminal monitor + show logging. Восстановите OBJ-DMZ-PORTAL: 203.0.113.50:443→172.16.50.10:443, OUTSIDE-IN с верным порядком ACL. Failover + monitor outside; CORP-EDGE-ACP: IPS prevention и блок malware. HTTPS-проба outside с 198.51.100.77:51234 на VIP:443 → ALLOW. wr.',
  description:
    'Боевой инцидент на периметровом NGFW после ночного обновления: клиенты не могут открыть HTTPS-портал в DMZ (203.0.113.50:443), кластер HA Failover не активен и не мониторит outside, а Snort IPS перешёл в пассивный режим detection и пропускает эксплойты. Включите Live Syslog, найдите все 3 сбоя и восстановите защиту.',
  vendor: 'cisco-ios',
  concepts: ['Perimeter Incident Triage', 'Live Syslog', 'NAT/ACL Debugging', 'Failover Recovery', 'IPS Prevention'],
  difficulty: 3,
  modesAllowed: ['learn', 'drill', 'task'],
  liveLogsDefault: true,
  initialState: {
    activeDeviceId: 'fw-prod1',
    devices: {
      'fw-prod1': {
        id: 'fw-prod1',
        hostname: 'FTD-PROD-EDGE',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        ipRouting: true,
        vlans: { 1: { id: 1, name: 'default', active: true } },
        routes: [{ prefix: '0.0.0.0', prefixLen: 0, nextHop: '203.0.113.1' }],
        interfaces: {
          'GigabitEthernet0/0': {
            name: 'GigabitEthernet0/0',
            adminUp: true,
            nameif: 'outside',
            securityLevel: 0,
            description: 'ISP-Primary-Outside',
            ipv4: { address: '203.0.113.2', prefix: 24, mask: '255.255.255.0' },
          },
          'GigabitEthernet0/1': {
            name: 'GigabitEthernet0/1',
            adminUp: true,
            nameif: 'inside',
            securityLevel: 100,
            description: 'Core-LAN-Inside',
            ipv4: { address: '10.10.10.1', prefix: 24, mask: '255.255.255.0' },
          },
          'GigabitEthernet0/2': {
            name: 'GigabitEthernet0/2',
            adminUp: true,
            nameif: 'dmz',
            securityLevel: 50,
            description: 'DMZ-Portal-Segment',
            ipv4: { address: '172.16.50.1', prefix: 24, mask: '255.255.255.0' },
          },
          'GigabitEthernet0/3': {
            name: 'GigabitEthernet0/3',
            adminUp: true,
            description: 'HA-Failover-Link',
          },
        },
        firewall: {
          networkObjects: {
            'OBJ-LAN-INSIDE': {
              name: 'OBJ-LAN-INSIDE',
              kind: 'subnet',
              ip: '10.10.10.0',
              mask: '255.255.255.0',
              nat: { srcZone: 'inside', dstZone: 'outside', mode: 'dynamic-interface' },
            },
            'OBJ-DMZ-PORTAL': {
              name: 'OBJ-DMZ-PORTAL',
              kind: 'host',
              ip: '172.16.50.10',
              // Seeded fault 1: wrong public IP (.99 instead of .50)
              nat: {
                srcZone: 'dmz',
                dstZone: 'outside',
                mode: 'static',
                mappedIp: '203.0.113.99',
                serviceProto: 'tcp',
                realPort: '443',
                mappedPort: '443',
              },
            },
          },
          // Seeded fault 2: OUTSIDE-IN ACL lacks permit for 172.16.50.10:443 and is not bound via access-group
          namedAcls: {
            'OUTSIDE-IN': [
              { action: 'deny', protocol: 'ip', src: 'host 198.51.100.66', dst: 'any' },
            ],
          },
          // Seeded fault 3: Failover disabled and outside not monitored
          failover: {
            enabled: false,
            unit: 'primary',
            lanName: 'FOLAN',
            lanIf: 'GigabitEthernet0/3',
            lanIp: '10.254.0.1',
            lanMask: '255.255.255.252',
            lanStandbyIp: '10.254.0.2',
            key: 'PROD-HA-KEY',
            monitoredZones: ['inside'],
          },
          // Seeded fault 4: IPS stuck in passive detection mode and missing malware URL block
          ngfwPolicies: {
            'CORP-EDGE-ACP': {
              name: 'CORP-EDGE-ACP',
              intrusionPolicy: { name: 'BALANCED_SEC', mode: 'detection' },
              blockedApps: ['bittorrent'],
              blockedUrlCategories: ['phishing'],
              sslDecryption: { enabled: true, trustpoint: 'CORP-SUB-CA' },
              defaultAction: 'allow',
              appliedZone: 'outside',
            },
          },
        },
      },
      'dmz-portal': {
        id: 'dmz-portal',
        hostname: 'DMZ-PORTAL-01',
        vendor: 'linux-host',
        privilege: 15,
        modeCtx: { mode: 'exec' },
        vlans: {},
        routes: [{ prefix: '0.0.0.0', prefixLen: 0, nextHop: '172.16.50.1' }],
        interfaces: {
          eth0: {
            name: 'eth0',
            adminUp: true,
            description: 'Customer Portal HTTPS',
            ipv4: { address: '172.16.50.10', prefix: 24, mask: '255.255.255.0' },
          },
        },
      },
    },
    links: [
      { a: 'fw-prod1', aIf: 'GigabitEthernet0/2', b: 'dmz-portal', bIf: 'eth0', up: true },
    ],
  },
  steps: [
    {
      id: 'fw4-live-logs',
      instruction:
        'Активируйте live-поток сислогов (terminal monitor) и изучите буфер инцидента командой show logging, чтобы увидеть коды %ASA-3-305005, %ASA-4-106023, %ASA-1-104003 и %FTD-3-430004.',
      hint: 'en -> terminal monitor -> show logging',
      explanation:
        'Логи %ASA и %FTD точно указывают на сломанный Static NAT, сброс по ACL, выключенный Failover и пассивный IPS.',
      accept: [
        { type: 'ops.liveLogs', device: 'fw-prod1', requireTerminalMonitor: true, requireShowLogging: true },
      ],
    },
    {
      id: 'fw4-fix-nat-acl',
      instruction:
        'Восстановите доступ к DMZ-порталу 172.16.50.10: исправьте Static NAT в OBJ-DMZ-PORTAL на 203.0.113.50 (service tcp 443 443), добавьте permit tcp any host 172.16.50.10 eq 443 в OUTSIDE-IN и привяжите access-group OUTSIDE-IN in interface outside. Проверьте порядок правил командой show access-lists: первое совпадение для HTTPS-пробы должно разрешать пакет.',
      hint: 'object network OBJ-DMZ-PORTAL -> nat (dmz,outside) static 203.0.113.50 service tcp 443 443 -> exit -> access-list OUTSIDE-IN extended permit tcp any host 172.16.50.10 eq 443 -> access-group OUTSIDE-IN in interface outside',
      explanation:
        'Исправление публичного IP Static NAT и привязка входящего ACL сразу возвращают клиентский портал в строй.',
      accept: [
        {
          type: 'fw.perimeterTriage',
          device: 'fw-prod1',
          staticNatObj: {
            name: 'OBJ-DMZ-PORTAL',
            hostIp: '172.16.50.10',
            mappedIp: '203.0.113.50',
            realPort: '443',
            mappedPort: '443',
          },
          outsideAcl: {
            aclName: 'OUTSIDE-IN',
            dstHost: '172.16.50.10',
            port: '443',
            appliedZone: 'outside',
          },
        },
      ],
    },
    {
      id: 'fw4-fix-ha-ips',
      instruction:
        'Восстановите отказоустойчивость и защиту: добавьте monitor-interface outside, включите failover, а в ngfw policy CORP-EDGE-ACP переведите IPS в mode prevention и добавьте url-filtering block malware.',
      hint: 'monitor-interface outside -> failover -> ngfw policy CORP-EDGE-ACP -> intrusion-policy BALANCED_SEC mode prevention -> url-filtering block malware',
      explanation:
        'Устраняет критический риск отказа периметра и останавливает пропуск эксплойтов в пассивном IDS-режиме.',
      accept: [
        {
          type: 'fw.perimeterTriage',
          device: 'fw-prod1',
          requireFailoverEnabled: true,
          monitoredZone: 'outside',
          ngfwPolicyName: 'CORP-EDGE-ACP',
          requireIpsPrevention: true,
          requiredUrlBlock: 'malware',
        },
      ],
    },
    {
      id: 'fw4-verify-save',
      instruction:
        'Подтвердите восстановление доступа к DMZ через packet-tracer input outside tcp 198.51.100.77 51234 203.0.113.50 443 и сохраните конфигурацию (wr).',
      hint: 'end -> packet-tracer input outside tcp 198.51.100.77 51234 203.0.113.50 443 -> wr',
      explanation:
        'Сквозная трассировка подтверждает UN-NAT + ACL = ALLOW и закрывает инцидент P1.',
      accept: [
        {
          type: 'fw.perimeterTriage',
          device: 'fw-prod1',
          staticNatObj: {
            name: 'OBJ-DMZ-PORTAL',
            hostIp: '172.16.50.10',
            mappedIp: '203.0.113.50',
            realPort: '443',
            mappedPort: '443',
          },
          outsideAcl: {
            aclName: 'OUTSIDE-IN',
            dstHost: '172.16.50.10',
            port: '443',
            appliedZone: 'outside',
          },
          requireFailoverEnabled: true,
          monitoredZone: 'outside',
          ngfwPolicyName: 'CORP-EDGE-ACP',
          requireIpsPrevention: true,
          requiredUrlBlock: 'malware',
          packetTracerProbe: DMZ_HTTPS_PROBE,
        },
        { type: 'config.saved', device: 'fw-prod1' },
      ],
    },
  ],
  goals: [
    { type: 'ops.liveLogs', device: 'fw-prod1', requireTerminalMonitor: true, requireShowLogging: true },
    {
      type: 'fw.perimeterTriage',
      device: 'fw-prod1',
      staticNatObj: {
        name: 'OBJ-DMZ-PORTAL',
        hostIp: '172.16.50.10',
        mappedIp: '203.0.113.50',
        realPort: '443',
        mappedPort: '443',
      },
      outsideAcl: {
        aclName: 'OUTSIDE-IN',
        dstHost: '172.16.50.10',
        port: '443',
        appliedZone: 'outside',
      },
      requireFailoverEnabled: true,
      monitoredZone: 'outside',
      ngfwPolicyName: 'CORP-EDGE-ACP',
      requireIpsPrevention: true,
      requiredUrlBlock: 'malware',
      packetTracerProbe: DMZ_HTTPS_PROBE,
    },
    { type: 'config.saved', device: 'fw-prod1' },
  ],
  successMessage:
    'Инцидент P1 на периметре полностью закрыт: DMZ HTTPS-портал восстановлен (packet-tracer ALLOW), HA Failover активен, а Firepower Snort IPS снова блокирует атаки в режиме prevention!',
};
