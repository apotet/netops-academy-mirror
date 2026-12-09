import {
  evaluateStrongSwanLocal,
  evaluateWireGuardForward,
  evaluateWireGuardMtuFix,
  evaluateWireGuardS2s,
  type LinuxScenarioSpec,
} from './linuxEngine';

const HQ_PRIV_KEY = 'qK7mN3pR9vX2cB5fH8jL1nP4sT7wY0zA3dG6kM9qV2U=';
const HQ_PUB_KEY = 'H8pL4mN9qR2vX5cB7fJ1kT3wY6zA0dG8sM2nP5vU1W0=';
const BRANCH_PUB_KEY = 'B4rT8nM2qX6cV9fH1jL5pS7wY3zA0dG4kN8mP2vU9E4=';

const WG71_INITIAL_CONF = `# WireGuard Site-to-Site HQ <-> Branch
# Заполните PrivateKey (из /etc/wireguard/hq.key),
# PublicKey филиала (из /etc/wireguard/branch.pub),
# Endpoint филиала (198.51.100.10:51820)
# и узкие AllowedIPs (туннель 10.255.0.2/32 + LAN филиала 10.10.0.128/26).
[Interface]
Address = 10.255.0.1/30
ListenPort = 51820
# PrivateKey =

[Peer]
# PublicKey =
# Endpoint =
# AllowedIPs =
PersistentKeepalive = 25
`;

const WG72_INITIAL_CONF = `[Interface]
Address = 10.255.10.1/30
ListenPort = 51820
PrivateKey = mX9cV4bN7qW2eR5tY8uI1oP3aS6dF9gH2jK5lZ8xC1M=
MTU = 1500

[Peer]
PublicKey = P3kL7mN2qR8vX4cB6fH9jT1wY5zA0dG3sM7nP2vU4Q8=
Endpoint = 203.0.113.20:51820
AllowedIPs = 10.255.10.2/32, 10.40.2.0/24
PersistentKeepalive = 25
`;

const IPSEC93_INITIAL_CONF = `# strongSwan Site-to-Site IPsec: HQ (vpn-gw01) <-> Branch (ISR-BRANCH)
config setup
    charondebug="ike 1, knl 1, cfg 2"

conn hq-to-branch
    left=203.0.113.1
    leftsubnet=10.60.1.0/24
    right=203.0.113.2
    rightsubnet=10.60.20.0/24
    ike=aes256-sha256-modp2048!
    esp=aes256-sha256!
    authby=secret
    keyexchange=ikev1
    auto=start
`;

const IPSEC93_INITIAL_SECRETS = `203.0.113.1 203.0.113.2 : PSK "NetOpsS2S!2026"
`;

export const LINUX_TRACK7_VPN_SCENARIOS: readonly LinuxScenarioSpec[] = [
  {
    id: 'linux-vpn-wireguard-s2s',
    code: '7.1',
    aliases: ['7.1', 'wg-s2s', 'wireguard', 'linux-vpn-wireguard-s2s'],
    trackId: 'track-7-vpn',
    title: 'Site-to-Site VPN на WireGuard: HQ ↔ Branch (AllowedIPs под VLSM)',
    subtitle: 'wg-hq01 · WireGuard Site-to-Site · VLSM AllowedIPs',
    difficulty: 2,
    description:
      'Соберите Site-to-Site VPN между HQ (10.10.0.0/25) и филиалом Branch (10.10.0.128/26) на WireGuard (wg0). Проверьте ключи в /etc/wireguard/, заполните /etc/wireguard/wg0.conf с узкими AllowedIPs (10.255.0.2/32, 10.10.0.128/26 — без 0.0.0.0/0 и без перекрытия /24), поднимите интерфейс и проверьте handshake + ping до 10.255.0.2 и 10.10.0.140.',
    hint: 'Прочитайте /etc/wireguard/hq.key и /etc/wireguard/branch.pub, запишите PrivateKey, PublicKey, Endpoint = 198.51.100.10:51820 и AllowedIPs = 10.255.0.2/32, 10.10.0.128/26 в /etc/wireguard/wg0.conf, затем выполните wg-quick up wg0, wg show, ip r и ping.',
    referenceSolution: [
      'cat /etc/wireguard/hq.key && cat /etc/wireguard/branch.pub && ip r',
      'printf "[Interface]\nAddress = 10.255.0.1/30\nListenPort = 51820\nPrivateKey = qK7mN3pR9vX2cB5fH8jL1nP4sT7wY0zA3dG6kM9qV2U=\n\n[Peer]\nPublicKey = B4rT8nM2qX6cV9fH1jL5pS7wY3zA0dG4kN8mP2vU9E4=\nEndpoint = 198.51.100.10:51820\nAllowedIPs = 10.255.0.2/32, 10.10.0.128/26\nPersistentKeepalive = 25\n" > /etc/wireguard/wg0.conf',
      'wg-quick up wg0 && wg show && ip r',
      'ping -c 2 10.255.0.2 && ping -c 2 10.10.0.140',
    ],
    suggestedCommands: ['cat /etc/wireguard/hq.key', 'cat /etc/wireguard/branch.pub', 'wg-quick up wg0', 'wg show', 'ip r', 'ping -c 2 10.10.0.140'],
    brief:
      'Настройте Site-to-Site WireGuard (wg0) HQ ↔ Branch с узкими VLSM AllowedIPs (10.255.0.2/32, 10.10.0.128/26), поднимите туннель и проверьте handshake и ping.',
    revision: 1,
    peerTargets: {
      '203.0.113.9': { label: 'WAN-шлюз провайдера HQ', subnet: '203.0.113.8/30' },
      '198.51.100.10': { label: 'Внешний WAN-интерфейс wg-branch01', subnet: '198.51.100.8/30', requiresGateway: true, gatewayIp: '203.0.113.9' },
      '10.255.0.2': { label: 'Туннельный адрес wg-branch01 (wg0)', subnet: '10.255.0.0/30' },
      '10.10.0.140': { label: 'Сервер в LAN филиала Branch (10.10.0.128/26)', subnet: '10.10.0.128/26' },
    },
    initialState: () => ({
      hostname: 'wg-hq01',
      user: 'root',
      groups: ['root', 'sudo'],
      cwd: '/etc/wireguard',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/wireguard': { kind: 'dir', owner: 'root', group: 'root', mode: '0700' },
        '/etc/wireguard/hq.key': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0600',
          content: `${HQ_PRIV_KEY}\n`,
        },
        '/etc/wireguard/hq.pub': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content: `${HQ_PUB_KEY}\n`,
        },
        '/etc/wireguard/branch.pub': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content: `${BRANCH_PUB_KEY}\n`,
        },
        '/etc/wireguard/wg0.conf': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0600',
          content: WG71_INITIAL_CONF,
        },
        '/etc/wireguard/README.txt': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content: [
            '=== Паспорт Site-to-Site VPN HQ <-> Branch ===',
            'HQ (wg-hq01):    WAN eth0=203.0.113.10/30, LAN eth1=10.10.0.1/25, wg0=10.255.0.1/30 (UDP 51820)',
            'Branch (peer):   Endpoint=198.51.100.10:51820, wg0=10.255.0.2/32, LAN=10.10.0.128/26',
            'Тестовый хост филиала: 10.10.0.140',
            'ВАЖНО: не указывайте 0.0.0.0/0 (уведёт WAN HQ) и не расширяйте маску филиала до /24 (перекроет HQ 10.10.0.0/25).',
          ].join('\n'),
        },
        '/var': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/var/log': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/root': { kind: 'dir', owner: 'root', group: 'root', mode: '0700' },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, carrierUp: true, mtu: 65536, ipv4: { address: '127.0.0.1', prefix: 8 } },
        { name: 'eth0', mac: '52:54:00:71:00:01', adminUp: true, carrierUp: true, mtu: 1500, ipv4: { address: '203.0.113.10', prefix: 30 } },
        { name: 'eth1', mac: '52:54:00:71:00:02', adminUp: true, carrierUp: true, mtu: 1500, ipv4: { address: '10.10.0.1', prefix: 25 } },
      ],
      routes: [
        { destination: 'default', gateway: '203.0.113.9', dev: 'eth0' },
        { destination: '203.0.113.8/30', dev: 'eth0', scope: 'link' },
        { destination: '10.10.0.0/25', dev: 'eth1', scope: 'link' },
      ],
      services: [
        { name: 'wg-quick@wg0', description: 'WireGuard via wg-quick(8) for wg0', status: 'inactive' },
        { name: 'sshd', description: 'OpenBSD Secure Shell server', status: 'active', port: 22 },
      ],
      wireguard: {
        mode: 's2s-vlsm',
        iface: 'wg0',
        confPath: '/etc/wireguard/wg0.conf',
        expectedPrivateKey: HQ_PRIV_KEY,
        expectedLocalPublicKey: HQ_PUB_KEY,
        expectedPeerPublicKey: BRANCH_PUB_KEY,
        expectedEndpoint: '198.51.100.10:51820',
        localTunnelCidr: '10.255.0.1/30',
        peerTunnelIp: '10.255.0.2',
        remoteLanCidr: '10.10.0.128/26',
        remoteTestIp: '10.10.0.140',
        hqLanCidr: '10.10.0.0/25',
        pathMtu: 1420,
        loadedConf: WG71_INITIAL_CONF,
        interfaceUp: false,
        handshakeEstablished: false,
      },
      logs: [
        'Dec 09 09:00:01 wg-hq01 systemd[1]: WireGuard keys provisioned in /etc/wireguard/ (hq.key, hq.pub, branch.pub).',
        'Dec 09 09:00:02 wg-hq01 netops[412]: Waiting for /etc/wireguard/wg0.conf and wg-quick up wg0.',
      ],
      flags: { readFiles: [], successfulPings: [], ranCommands: [] },
    }),
    goals: [
      {
        id: 'wg71-inspect-keys',
        label: 'Осмотреть ключи HQ/Branch (/etc/wireguard/hq.key, branch.pub) и текущую сеть (ip a / ip r)',
        check: (s) => {
          const readKeys =
            s.flags.readFiles.includes('/etc/wireguard/hq.key') &&
            s.flags.readFiles.includes('/etc/wireguard/branch.pub');
          const inspectedNet =
            (s.flags.ranCommands ?? []).includes('ip-addr') ||
            (s.flags.ranCommands ?? []).includes('ip-route') ||
            s.flags.readFiles.includes('/etc/wireguard/wg0.conf');
          return readKeys && inspectedNet;
        },
        failHint: (s) => {
          if (!s.flags.readFiles.includes('/etc/wireguard/hq.key')) {
            return 'Прочитайте приватный ключ HQ: cat /etc/wireguard/hq.key.';
          }
          if (!s.flags.readFiles.includes('/etc/wireguard/branch.pub')) {
            return 'Прочитайте публичный ключ филиала: cat /etc/wireguard/branch.pub.';
          }
          return 'Осмотрите текущую конфигурацию интерфейсов или wg0.conf (ip a, ip r, cat /etc/wireguard/wg0.conf).';
        },
      },
      {
        id: 'wg71-config-vlsm',
        label: 'Настроить /etc/wireguard/wg0.conf: ключи, Endpoint 198.51.100.10:51820 и VLSM AllowedIPs (10.255.0.2/32, 10.10.0.128/26)',
        check: (s) => {
          if (!s.wireguard) return false;
          const disk = s.vfs['/etc/wireguard/wg0.conf']?.content ?? '';
          return evaluateWireGuardS2s(s.wireguard, disk).configComplete;
        },
        failHint: (s) => {
          if (!s.wireguard) return 'WireGuard state отсутствует.';
          const disk = s.vfs['/etc/wireguard/wg0.conf']?.content ?? '';
          const ev = evaluateWireGuardS2s(s.wireguard, disk);
          if (ev.hasDefaultZero) {
            return 'Ловушка 2: AllowedIPs = 0.0.0.0/0 перехватывает default-маршрут HQ и ломает WAN-выход! Замените на 10.255.0.2/32, 10.10.0.128/26.';
          }
          if (ev.hasSlash24Overlap) {
            return 'Ловушка 3: маска 10.10.0.0/24 перекрывает локальную подсеть HQ 10.10.0.0/25! Укажите точную VLSM-подсеть филиала 10.10.0.128/26.';
          }
          if (ev.keysSwapped) {
            return 'Ловушка 3: перепутаны ключи — в [Interface] нужен приватный hq.key, а в [Peer] — публичный ключ филиала branch.pub.';
          }
          if (!ev.privateKeyOk) return 'В секции [Interface] задайте PrivateKey из /etc/wireguard/hq.key.';
          if (!ev.peerPublicKeyOk) return 'В секции [Peer] задайте PublicKey из /etc/wireguard/branch.pub.';
          if (!ev.endpointOk) return 'В секции [Peer] задайте Endpoint = 198.51.100.10:51820.';
          if (ev.onlyPeerTunnel) {
            return 'Ловушка 1: в AllowedIPs указан только туннельный IP 10.255.0.2/32 — добавьте подсеть филиала 10.10.0.128/26.';
          }
          return 'Проверьте в /etc/wireguard/wg0.conf поля Address = 10.255.0.1/30, ListenPort = 51820 и AllowedIPs = 10.255.0.2/32, 10.10.0.128/26.';
        },
      },
      {
        id: 'wg71-bring-up-handshake',
        label: 'Поднять wg0 (wg-quick up wg0 / systemctl) и подтвердить latest handshake (wg show) + маршрут на 10.10.0.128/26 (ip r)',
        check: (s) => {
          if (!s.wireguard) return false;
          const ev = evaluateWireGuardS2s(s.wireguard, s.wireguard.loadedConf);
          const hasRoute = s.routes.some((r) => r.dev === 'wg0' && r.destination === '10.10.0.128/26');
          const verifiedWg = (s.flags.ranCommands ?? []).includes('wg-show-handshake-ok');
          return s.wireguard.interfaceUp && ev.configComplete && ev.handshakeOk && hasRoute && verifiedWg;
        },
        failHint: (s) => {
          if (!s.wireguard?.interfaceUp) return 'Поднимите интерфейс командой wg-quick up wg0 (или systemctl start wg-quick@wg0).';
          const ev = evaluateWireGuardS2s(s.wireguard, s.wireguard.loadedConf);
          if (!ev.configComplete) return 'Обновлённый /etc/wireguard/wg0.conf ещё не применён: выполните wg-quick down wg0 && wg-quick up wg0 (или systemctl restart wg-quick@wg0).';
          if (!(s.flags.ranCommands ?? []).includes('wg-show-handshake-ok')) {
            return 'Проверьте статус туннеля и latest handshake командой wg show.';
          }
          return 'Убедитесь, что маршрут 10.10.0.128/26 dev wg0 появился в ip r.';
        },
      },
      {
        id: 'wg71-verify-tunnel-and-lan',
        label: 'Подтвердить связность туннеля (ping 10.255.0.2) и узла в LAN филиала (ping 10.10.0.140)',
        check: (s) => {
          if (!s.wireguard) return false;
          const ev = evaluateWireGuardS2s(s.wireguard, s.wireguard.loadedConf);
          return (
            s.wireguard.interfaceUp &&
            ev.configComplete &&
            s.flags.successfulPings.includes('10.255.0.2') &&
            s.flags.successfulPings.includes('10.10.0.140')
          );
        },
        failHint: (s) => {
          if (!s.flags.successfulPings.includes('10.255.0.2')) {
            return 'Проверьте туннельный адрес филиала командой ping -c 2 10.255.0.2.';
          }
          return 'Проверьте доступность сервера в LAN филиала командой ping -c 2 10.10.0.140 (если недоступен — проверьте AllowedIPs 10.10.0.128/26 и перезапустите wg0).';
        },
      },
    ],
  },
  {
    id: 'linux-vpn-wireguard-mtu-forward',
    code: '7.2',
    aliases: ['7.2', 'wg-mtu', 'pmtud', 'linux-vpn-wireguard-mtu-forward'],
    trackId: 'track-7-vpn',
    title: 'WireGuard траблшутинг: iptables FORWARD DROP + PMTUD/MTU blackhole',
    subtitle: 'wg-gw02 · iptables FORWARD · PMTUD / MTU / TCPMSS',
    difficulty: 3,
    description:
      'Туннель WireGuard на wg-gw02 уже поднят и имеет свежий handshake, но пользователи LAN (eth1) не могут открыть https://10.40.2.20. Диагностируйте две независимые причины — политику iptables FORWARD DROP и завышенный MTU 1500 на wg0 (PMTUD blackhole) — настройте целевые двусторонние правила FORWARD, исправьте MTU/TCPMSS и подтвердите ping + curl https://10.40.2.20.',
    hint: 'Проверьте wg show, iptables -L -nv и ip a. Оставьте политику FORWARD DROP, добавьте правила -i eth1 -o wg0 -j ACCEPT и -i wg0 -o eth1 -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT (или -i wg0 -o eth1 -j ACCEPT), снизьте MTU wg0 до 1420 (ip link set wg0 mtu 1420) и/или добавьте TCPMSS clamp, затем проверьте ping и curl https://10.40.2.20.',
    referenceSolution: [
      'wg show && iptables -L -nv && ip a',
      'iptables -A FORWARD -i eth1 -o wg0 -j ACCEPT',
      'iptables -A FORWARD -i wg0 -o eth1 -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT',
      'ip link set wg0 mtu 1420',
      'iptables -t mangle -A FORWARD -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --clamp-mss-to-pmtu',
      'ping -c 2 -M do -s 1360 10.40.2.20 && curl -i https://10.40.2.20',
    ],
    suggestedCommands: ['wg show', 'iptables -L -nv', 'ip a', 'ip link set wg0 mtu 1420', 'ping -M do -s 1400 10.40.2.20', 'curl -i https://10.40.2.20'],
    brief:
      'WireGuard handshake активен, но eth1 ↔ wg0 режется FORWARD DROP, а MTU 1500 ломает HTTPS (10.40.2.20). Добавьте правила FORWARD, исправьте MTU/TCPMSS и проверьте curl.',
    revision: 1,
    peerTargets: {
      '198.51.100.1': { label: 'WAN-шлюз провайдера', subnet: '198.51.100.0/30' },
      '10.255.10.2': { label: 'Туннельный адрес филиала (wg0)', subnet: '10.255.10.0/30' },
      '10.40.2.20': { label: 'HTTPS-сервер филиала Branch (443/TCP)', subnet: '10.40.2.0/24' },
    },
    initialState: () => ({
      hostname: 'wg-gw02',
      user: 'root',
      groups: ['root', 'sudo'],
      cwd: '/root',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/wireguard': { kind: 'dir', owner: 'root', group: 'root', mode: '0700' },
        '/etc/wireguard/wg0.conf': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0600',
          content: WG72_INITIAL_CONF,
        },
        '/root': { kind: 'dir', owner: 'root', group: 'root', mode: '0700' },
        '/root/incident.txt': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content: [
            'Инцидент #INC-702: после включения firewall на wg-gw02 пользователи LAN (eth1 10.40.1.0/24) не могут открыть https://10.40.2.20 через WireGuard (wg0).',
            'Симптомы:',
            '1) wg show показывает живой handshake с 203.0.113.20:51820.',
            '2) Транзитный трафик eth1 <-> wg0 блокируется в iptables FORWARD (policy DROP).',
            '3) После открытия FORWARD малый ping может пойти, но HTTPS зависает на TLS handshake из-за wg0 MTU 1500 (Path MTU = 1420).',
          ].join('\n'),
        },
        '/var': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/var/log': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, carrierUp: true, mtu: 65536, ipv4: { address: '127.0.0.1', prefix: 8 } },
        { name: 'eth0', mac: '52:54:00:72:00:01', adminUp: true, carrierUp: true, mtu: 1500, ipv4: { address: '198.51.100.2', prefix: 30 } },
        { name: 'eth1', mac: '52:54:00:72:00:02', adminUp: true, carrierUp: true, mtu: 1500, ipv4: { address: '10.40.1.1', prefix: 24 } },
        { name: 'wg0', mac: '00:00:00:00:00:00', adminUp: true, carrierUp: true, mtu: 1500, ipv4: { address: '10.255.10.1', prefix: 30 } },
      ],
      routes: [
        { destination: 'default', gateway: '198.51.100.1', dev: 'eth0' },
        { destination: '198.51.100.0/30', dev: 'eth0', scope: 'link' },
        { destination: '10.40.1.0/24', dev: 'eth1', scope: 'link' },
        { destination: '10.255.10.0/30', dev: 'wg0', scope: 'link' },
        { destination: '10.255.10.2/32', dev: 'wg0', scope: 'link' },
        { destination: '10.40.2.0/24', dev: 'wg0', scope: 'link' },
      ],
      services: [
        { name: 'wg-quick@wg0', description: 'WireGuard via wg-quick(8) for wg0', status: 'active' },
        { name: 'sshd', description: 'OpenBSD Secure Shell server', status: 'active', port: 22 },
      ],
      nat: { ipForward: 1, natRules: [] },
      filterForwardPolicy: 'DROP',
      filterRules: [],
      mangleRules: [],
      wireguard: {
        mode: 'mtu-forward',
        iface: 'wg0',
        confPath: '/etc/wireguard/wg0.conf',
        expectedPrivateKey: 'mX9cV4bN7qW2eR5tY8uI1oP3aS6dF9gH2jK5lZ8xC1M=',
        expectedLocalPublicKey: 'G2wQ9mN5rT1vX7cB3fH6jL8pS4wY2zA9dG1kN4mP7vE=',
        expectedPeerPublicKey: 'P3kL7mN2qR8vX4cB6fH9jT1wY5zA0dG3sM7nP2vU4Q8=',
        expectedEndpoint: '203.0.113.20:51820',
        localTunnelCidr: '10.255.10.1/30',
        peerTunnelIp: '10.255.10.2',
        remoteLanCidr: '10.40.2.0/24',
        remoteTestIp: '10.40.2.20',
        hqLanCidr: '10.40.1.0/24',
        pathMtu: 1420,
        loadedConf: WG72_INITIAL_CONF,
        interfaceUp: true,
        handshakeEstablished: true,
      },
      logs: [
        'Dec 09 09:10:02 wg-gw02 kernel: WireGuard wg0 handshake active with 203.0.113.20:51820',
        'Dec 09 09:10:15 wg-gw02 kernel: [IPTABLES FORWARD DROP] IN=eth1 OUT=wg0 SRC=10.40.1.15 DST=10.40.2.20 PROTO=TCP DPT=443',
      ],
      flags: { readFiles: [], successfulPings: [], ranCommands: [] },
    }),
    goals: [
      {
        id: 'wg72-diagnose',
        label: 'Диагностировать handshake (wg show), политику FORWARD DROP (iptables -L/-S) и MTU wg0 (ip a / ip l)',
        check: (s) => {
          const cmds = s.flags.ranCommands ?? [];
          const checkedWg = cmds.includes('wg-show');
          const checkedFwd = cmds.includes('iptables-filter-list');
          const checkedMtu = cmds.includes('ip-addr') || cmds.includes('ip-link');
          return checkedWg && checkedFwd && checkedMtu;
        },
        failHint: (s) => {
          const cmds = s.flags.ranCommands ?? [];
          if (!cmds.includes('wg-show')) return 'Сначала проверьте, что туннель жив: wg show.';
          if (!cmds.includes('iptables-filter-list')) return 'Проверьте правила и политику цепочки FORWARD: iptables -L -nv или iptables -S.';
          return 'Проверьте MTU интерфейса wg0 командой ip a или ip l.';
        },
      },
      {
        id: 'wg72-forward-rules',
        label: 'Разрешить двусторонний транзит eth1 ↔ wg0 в iptables FORWARD (сохраняя политику FORWARD DROP)',
        check: (s) => evaluateWireGuardForward(s).bidirectionalTargeted,
        failHint: (s) => {
          const fwd = evaluateWireGuardForward(s);
          if (fwd.insecurePolicyAccept) {
            return 'Ловушка 3: политика iptables -P FORWARD ACCEPT слишком широкая! Верните iptables -P FORWARD DROP и добавьте целевые правила для eth1 ↔ wg0.';
          }
          if (fwd.oneWayOnly) {
            return 'Ловушка 2: разрешено только одно направление! Добавьте обратное правило (-i wg0 -o eth1 -j ACCEPT или -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT).';
          }
          return 'Добавьте в FORWARD целевые правила для eth1 -> wg0 и обратного трафика wg0 -> eth1 (при политике DROP).';
        },
      },
      {
        id: 'wg72-fix-mtu-mss',
        label: 'Устранить PMTUD blackhole: снизить MTU wg0 до ≤1420 (ip link set wg0 mtu 1420) и/или добавить TCPMSS clamp в mangle',
        check: (s) => evaluateWireGuardMtuFix(s).pmtudFixedForHttps,
        failHint: (s) => {
          if (s.wireguard?.uselessRestartAttempted) {
            return 'Ловушка 3: перезапуск wg0 не снижает MTU 1500! Выполните ip link set wg0 mtu 1420 и/или iptables -t mangle -A FORWARD -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --clamp-mss-to-pmtu.';
          }
          return 'MTU на wg0 всё ещё 1500 без TCPMSS clamp (Ловушка 1: малый ping проходит, но HTTPS виснет). Снизьте MTU до 1420 (ip link set wg0 mtu 1420) и/или добавьте TCPMSS clamp.';
        },
      },
      {
        id: 'wg72-verify-forward-and-https',
        label: 'Подтвердить прохождение трафика (ping 10.40.2.20 и curl https://10.40.2.20 -> HTTP/1.1 200 OK)',
        check: (s) => {
          const fwd = evaluateWireGuardForward(s);
          const mtuFix = evaluateWireGuardMtuFix(s);
          return (
            fwd.bidirectionalTargeted &&
            mtuFix.pmtudFixedForHttps &&
            Boolean(s.wireguard?.httpsVerifiedOk) &&
            (s.flags.successfulPings.includes('10.40.2.20') || Boolean(s.wireguard?.largePingVerifiedOk))
          );
        },
        failHint: (s) => {
          const fwd = evaluateWireGuardForward(s);
          const mtuFix = evaluateWireGuardMtuFix(s);
          if (!fwd.bidirectionalTargeted) return 'Сначала завершите целевые двусторонние правила FORWARD (при политике DROP).';
          if (!mtuFix.pmtudFixedForHttps) return 'Ловушка 1: малый ping уже работает, но curl https://10.40.2.20 зависает из-за MTU 1500! Сначала исправьте MTU/TCPMSS.';
          if (!s.flags.successfulPings.includes('10.40.2.20')) {
            return 'Подтвердите ICMP-связность до сервера филиала: ping -c 2 10.40.2.20 (или ping -M do -s 1360 10.40.2.20).';
          }
          return 'Подтвердите отсутствие PMTUD blackhole реальным HTTPS-запросом: curl https://10.40.2.20.';
        },
      },
    ],
  },
];

export const LINUX_IPSEC_93_SCENARIO: LinuxScenarioSpec = {
  id: 'linux-cisco-ipsec-s2s',
  code: '9.3',
  aliases: ['9.3', 'ipsec', 'strongswan', 'isr-branch', 'linux-cisco-ipsec-s2s'],
  trackId: 'track-9-integration',
  title: 'Site-to-Site IPsec VPN: Linux strongSwan ↔ Cisco ISR (Phase 1 & Phase 2)',
  subtitle: 'vpn-gw01 (strongSwan) ↔ ISR-BRANCH (Cisco IOS) · IKE Phase 1 & ESP Phase 2',
  difficulty: 3,
  linkedSwitchScenario: true,
  description:
    'Диагностируйте и восстановите Site-to-Site IPsec между Linux strongSwan (vpn-gw01, LAN 10.60.1.0/24) и маршрутизатором Cisco ISR-BRANCH (LAN 10.60.2.0/24). На ISR-BRANCH исправьте параметры ISAKMP policy 10 (AES-256, DH group 14) и привяжите crypto map VPN-MAP к GigabitEthernet0/0; на Linux исправьте rightsubnet=10.60.2.0/24 в /etc/ipsec.conf, перечитайте strongSwan и подтвердите шифрование с обеих сторон.',
  hint: 'На Linux проверьте ipsec statusall и cat /etc/ipsec.conf (ошибка в rightsubnet=10.60.20.0/24). На ISR-BRANCH проверьте show crypto isakmp sa, show crypto ipsec sa и show running-config: в crypto isakmp policy 10 задайте encryption aes 256 и group 14, а на GigabitEthernet0/0 — crypto map VPN-MAP. После reload и ping 10.60.2.10 проверьте ipsec statusall на Linux и show crypto ipsec sa на ISR-BRANCH.',
  referenceSolution: [
    '# На vpn-gw01 (Linux): ipsec statusall && cat /etc/ipsec.conf',
    '# На ISR-BRANCH (Cisco IOS): show crypto isakmp sa / show crypto ipsec sa / show running-config',
    '# ISR-BRANCH: conf t -> crypto isakmp policy 10 -> encryption aes 256 -> group 14 -> exit -> int Gi0/0 -> crypto map VPN-MAP -> end',
    '# vpn-gw01: sed -i "s|10.60.20.0/24|10.60.2.0/24|" /etc/ipsec.conf && ipsec reload',
    '# vpn-gw01: ping -c 2 -I 10.60.1.1 10.60.2.10 && ipsec statusall',
    '# ISR-BRANCH: show crypto ipsec sa  (#pkts encaps/decaps > 0)',
  ],
  suggestedCommands: ['ipsec statusall', 'cat /etc/ipsec.conf', 'ipsec reload', 'ip xfrm state', 'ping -c 2 -I 10.60.1.1 10.60.2.10'],
  brief:
    'Согласуйте IPsec strongSwan ↔ Cisco ISR-BRANCH (Phase 1 AES-256/DH14 + crypto map VPN-MAP на Gi0/0, Phase 2 rightsubnet=10.60.2.0/24) и проверьте encaps/decaps + ping.',
  revision: 1,
  peerTargets: {
    '203.0.113.2': { label: 'WAN-интерфейс Cisco ISR-BRANCH (Gi0/0)', subnet: '203.0.113.0/30' },
    '10.60.2.10': { label: 'Сервер филиала branch-app01 за ISR-BRANCH (10.60.2.0/24)', subnet: '10.60.2.0/24', requiresGateway: true, gatewayIp: '203.0.113.2' },
  },
  initialState: () => ({
    hostname: 'vpn-gw01',
    user: 'root',
    groups: ['root', 'sudo'],
    cwd: '/etc',
    vfs: {
      '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
      '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
      '/etc/ipsec.conf': {
        kind: 'file',
        owner: 'root',
        group: 'root',
        mode: '0644',
        content: IPSEC93_INITIAL_CONF,
      },
      '/etc/ipsec.secrets': {
        kind: 'file',
        owner: 'root',
        group: 'root',
        mode: '0600',
        content: IPSEC93_INITIAL_SECRETS,
      },
      '/root': { kind: 'dir', owner: 'root', group: 'root', mode: '0700' },
      '/root/topology-notes.txt': {
        kind: 'file',
        owner: 'root',
        group: 'root',
        mode: '0644',
        content: [
          '=== Стык IPsec Site-to-Site: vpn-gw01 (strongSwan) <-> ISR-BRANCH (Cisco IOS) ===',
          'HQ (vpn-gw01):      WAN eth0=203.0.113.1/30, LAN eth1=10.60.1.1/24 (сеть 10.60.1.0/24)',
          'Branch (ISR-BRANCH): WAN Gi0/0=203.0.113.2/30, LAN Gi0/1=10.60.2.1/24 (сеть 10.60.2.0/24)',
          'Тестовый сервер филиала: branch-app01 = 10.60.2.10',
          'Целевой профиль IKE Phase 1: AES-256, SHA-256, pre-share, DH Group 14 (modp2048)',
          'Целевой профиль ESP Phase 2: AES-256, SHA-256, Proxy ID: 10.60.1.0/24 <-> 10.60.2.0/24',
        ].join('\n'),
      },
      '/var': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
      '/var/log': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
    },
    interfaces: [
      { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, carrierUp: true, mtu: 65536, ipv4: { address: '127.0.0.1', prefix: 8 } },
      { name: 'eth0', mac: '52:54:00:93:00:01', adminUp: true, carrierUp: true, mtu: 1500, ipv4: { address: '203.0.113.1', prefix: 30 } },
      { name: 'eth1', mac: '52:54:00:93:00:02', adminUp: true, carrierUp: true, mtu: 1500, ipv4: { address: '10.60.1.1', prefix: 24 } },
    ],
    routes: [
      { destination: 'default', gateway: '203.0.113.2', dev: 'eth0' },
      { destination: '203.0.113.0/30', dev: 'eth0', scope: 'link' },
      { destination: '10.60.1.0/24', dev: 'eth1', scope: 'link' },
    ],
    services: [
      { name: 'strongswan', description: 'strongSwan IPsec IKEv1/IKEv2 daemon', status: 'active', port: 500 },
      { name: 'sshd', description: 'OpenBSD Secure Shell server', status: 'active', port: 22 },
    ],
    ipsec: {
      confPath: '/etc/ipsec.conf',
      secretsPath: '/etc/ipsec.secrets',
      connName: 'hq-to-branch',
      leftIp: '203.0.113.1',
      rightIp: '203.0.113.2',
      expectedLeftSubnet: '10.60.1.0/24',
      expectedRightSubnet: '10.60.2.0/24',
      expectedPsk: 'NetOpsS2S!2026',
      remoteLanTestIp: '10.60.2.10',
      loadedConf: IPSEC93_INITIAL_CONF,
      loadedSecrets: IPSEC93_INITIAL_SECRETS,
      serviceActive: true,
      phase1Up: false,
      phase2Up: false,
      failureReason: 'NO_CRYPTO_MAP_APPLIED',
      pktsEncaps: 0,
      pktsDecaps: 0,
    },
    logs: [
      'Dec 09 09:30:01 vpn-gw01 charon[912]: initiating Main Mode IKE_SA hq-to-branch[1] to 203.0.113.2',
      'Dec 09 09:30:03 vpn-gw01 charon[912]: received NO_PROPOSAL_CHOSEN error notify from 203.0.113.2',
    ],
    flags: { readFiles: [], successfulPings: [], ranCommands: [] },
  }),
  goals: [
    {
      id: 'ipsec93-diagnose-both',
      label: 'Диагностировать обе стороны: ipsec statusall / /etc/ipsec.conf на Linux И show crypto isakmp/ipsec sa / show run на ISR-BRANCH',
      check: (s) => {
        const linuxDiag =
          Boolean(s.ipsec?.inspectedLinuxSide) ||
          s.flags.readFiles.includes('/etc/ipsec.conf') ||
          (s.flags.ranCommands ?? []).includes('ipsec-statusall') ||
          (s.flags.ranCommands ?? []).includes('ipsec-status');
        const ciscoDiag =
          Boolean(s.ipsec?.inspectedCiscoSide) ||
          (s.flags.ranCommands ?? []).includes('cisco-ipsec-diag');
        return linuxDiag && ciscoDiag;
      },
      failHint: (s) => {
        const linuxDiag =
          Boolean(s.ipsec?.inspectedLinuxSide) ||
          s.flags.readFiles.includes('/etc/ipsec.conf');
        if (!linuxDiag) {
          return 'Ловушка 1 (односторонняя диагностика): осмотрите Linux-сторону — выполните ipsec statusall и cat /etc/ipsec.conf.';
        }
        return 'Ловушка 1 (односторонняя диагностика): переключитесь на консоль 2 (ISR-BRANCH · IOS) и проверьте show crypto isakmp sa, show crypto ipsec sa и show running-config.';
      },
    },
    {
      id: 'ipsec93-fix-cisco-phase1',
      label: 'На ISR-BRANCH согласовать Phase 1 (encryption aes 256, group 14) и привязать crypto map VPN-MAP к GigabitEthernet0/0',
      check: (_s, ext) => {
        if (!ext) return false;
        return ext('__ipsec_p1__').ok;
      },
      failHint: (_s, ext) => {
        if (ext) {
          const r = ext('__ipsec_p1__');
          if (!r.ok) return r.detail;
        }
        return 'Переключитесь на ISR-BRANCH: в crypto isakmp policy 10 установите encryption aes 256 и group 14, а на interface GigabitEthernet0/0 выполните crypto map VPN-MAP.';
      },
    },
    {
      id: 'ipsec93-fix-linux-phase2',
      label: 'На vpn-gw01 исправить rightsubnet=10.60.2.0/24 в /etc/ipsec.conf и перечитать strongSwan (Phase 2 INSTALLED)',
      check: (s, ext) => {
        if (!s.ipsec) return false;
        const local = evaluateStrongSwanLocal(s.ipsec, s.vfs['/etc/ipsec.conf']?.content, s.vfs['/etc/ipsec.secrets']?.content);
        const extP2 = ext ? ext('__ipsec_p2__').ok : s.ipsec.phase2Up;
        return local.phase2SelectorsMatch && extP2;
      },
      failHint: (s, ext) => {
        if (!s.ipsec) return 'IPsec state отсутствует.';
        const local = evaluateStrongSwanLocal(s.ipsec, s.vfs['/etc/ipsec.conf']?.content, s.vfs['/etc/ipsec.secrets']?.content);
        if (!local.diskRightOk) {
          return 'Ловушка 2 (TS_UNACCEPTABLE): Phase 1 на ISR-BRANCH поднимается, но в /etc/ipsec.conf указан неверный rightsubnet=10.60.20.0/24 вместо 10.60.2.0/24!';
        }
        if (local.needsReload) {
          return 'Файл /etc/ipsec.conf исправлен, но strongSwan не перечитал его — выполните ipsec reload или ipsec restart.';
        }
        if (ext && !ext('__ipsec_p1__').ok) {
          return ext('__ipsec_p1__').detail;
        }
        return 'Перечитайте strongSwan (ipsec reload / ipsec up hq-to-branch) после исправления обеих сторон.';
      },
    },
    {
      id: 'ipsec93-verify-both-sides',
      label: 'Подтвердить шифрование трафика: ping 10.60.2.10, ipsec statusall/ip xfrm state на Linux и show crypto ipsec sa (encaps/decaps > 0) на ISR-BRANCH',
      check: (s, ext) => {
        if (!s.ipsec) return false;
        const p2Ok = ext ? ext('__ipsec_p2__').ok : s.ipsec.phase2Up;
        const pingOk = s.flags.successfulPings.includes('10.60.2.10');
        const encapsOk = s.ipsec.pktsEncaps > 0 && s.ipsec.pktsDecaps > 0;
        const linuxVerified = Boolean(s.ipsec.verifiedLinuxSa);
        const ciscoVerified =
          Boolean(s.ipsec.verifiedCiscoEncaps) ||
          (s.flags.ranCommands ?? []).includes('cisco-ipsec-encaps-verified');
        return p2Ok && pingOk && encapsOk && linuxVerified && ciscoVerified;
      },
      failHint: (s, ext) => {
        if (ext && !ext('__ipsec_p2__').ok) {
          return 'Сначала доведите обе фазы IPsec (Phase 1 и Phase 2) до состояния ACTIVE / INSTALLED.';
        }
        if (!s.flags.successfulPings.includes('10.60.2.10')) {
          return 'Отправьте трафик через туннель: ping -c 2 -I 10.60.1.1 10.60.2.10 (или ping -c 2 10.60.2.10).';
        }
        if (!s.ipsec?.verifiedLinuxSa) {
          return 'Ловушка 3: подтвердите установленную SA на Linux командой ipsec statusall или ip xfrm state.';
        }
        return 'Ловушка 3: переключитесь на ISR-BRANCH и подтвердите счётчики #pkts encaps/decaps > 0 командой show crypto ipsec sa.';
      },
    },
  ],
};
