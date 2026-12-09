import type { DeviceState, NetworkState } from '../../cli-lab/engine/types';
import type { LinuxHostState, LinuxScenarioSpec } from './linuxEngine';

export const CAPSTONE_102_ID = 'linux-capstone-cross-layer';
export const CAPSTONE_102_IP = '10.70.20.80';
export const CAPSTONE_102_URL = 'http://' + CAPSTONE_102_IP + ':8080/health';
export const CAPSTONE_102_SWITCH_PROBE = '__capstone102_switch__';
const NIC = 'eth0';
const CLIENT_IP = '10.70.20.14';
const LAN = '10.70.20.0/24';
const VLAN = 20;
const CLIENT_PORT = 'FastEthernet0/1';
const SERVER_PORT = 'FastEthernet0/2';

export interface Capstone102State {
  switchSeen?: boolean;
  pingVerified?: boolean;
  httpVerified?: boolean;
}

export function createCapstone102SwitchState(): NetworkState {
  return {
    activeDeviceId: 'sw1',
    devices: {
      sw1: {
        id: 'sw1', hostname: 'SW-CAP', vendor: 'cisco-ios', privilege: 0, modeCtx: { mode: 'exec' },
        interfaces: {
          [CLIENT_PORT]: { name: CLIENT_PORT, adminUp: true, switchport: { mode: 'access', accessVlan: 10 } },
          [SERVER_PORT]: { name: SERVER_PORT, adminUp: true, switchport: { mode: 'access', accessVlan: VLAN } },
        },
        vlans: {
          1: { id: 1, active: true, name: 'default' },
          10: { id: 10, active: true, name: 'MGMT' },
          20: { id: 20, active: true, name: 'APP' },
        },
        routes: [],
      },
    },
    links: [],
  };
}

function addressNumber(ip: string): number {
  return ip.split('.').reduce((acc, octet) => (acc << 8) | Number(octet), 0) >>> 0;
}

function capstone102SelectedRoute(state: LinuxHostState) {
  const target = addressNumber(CAPSTONE_102_IP);
  let best: LinuxHostState['routes'][number] | undefined;
  let longest = -1;
  for (const route of state.routes) {
    const [network, cidr] = route.destination.split('/');
    const prefix = route.destination === 'default' ? 0 : cidr === undefined ? 32 : Number(cidr);
    if (prefix < 0 || prefix > 32 || !Number.isInteger(prefix) || prefix <= longest) continue;
    const mask = prefix === 0 ? 0 : ~0 << (32 - prefix);
    if ((target & mask) !== (addressNumber(network) & mask)) continue;
    best = route;
    longest = prefix;
  }
  return best;
}

export function capstone102ClientRoute(state: LinuxHostState): boolean {
  const eth = state.interfaces.find((x) => x.name === NIC);
  const route = capstone102SelectedRoute(state);
  // The lab has no router. The remote /24 must also be able to answer on-link.
  return Boolean(eth?.adminUp && eth.carrierUp !== false && eth.ipv4 &&
    /^10\.70\.20\./.test(eth.ipv4.address) && eth.ipv4.address !== CAPSTONE_102_IP &&
    route?.dev === NIC && !route.gateway);
}

export function capstone102LinuxReady(state: LinuxHostState): boolean {
  const eth = state.interfaces.find((x) => x.name === NIC);
  const route = capstone102SelectedRoute(state);
  return capstone102ClientRoute(state) && eth?.ipv4?.address === CLIENT_IP && eth.ipv4.prefix === 24 &&
    !eth.secondaryIpv4?.length && route?.destination === LAN && route.scope === 'link';
}

export function evaluateCapstone102Path(network: NetworkState, cableUp: boolean, target: string) {
  const sw = network.devices.sw1;
  const client = sw?.interfaces[CLIENT_PORT];
  const server = sw?.interfaces[SERVER_PORT];
  if (target !== CAPSTONE_102_IP && target !== CAPSTONE_102_SWITCH_PROBE) {
    return { ok: false, detail: 'Целевой узел отсутствует в учебной топологии.' };
  }
  if (!cableUp || !client?.adminUp || !server?.adminUp) {
    return { ok: false, detail: 'Нет физического пути между клиентом и сервером.' };
  }
  if (client.switchport?.mode !== 'access' || server.switchport?.mode !== 'access' ||
      client.switchport.accessVlan !== VLAN || server.switchport.accessVlan !== VLAN || !sw?.vlans[VLAN]?.active) {
    return { ok: false, detail: 'Кадры клиента не доходят до серверного сегмента VLAN 20.' };
  }
  return { ok: true, detail: 'ops-client02 → SW-CAP (VLAN 20) → web-cap02' };
}

export function recordCapstone102SwitchStep(
  host: LinuxHostState, network: NetworkState, cableUp: boolean, command: string, commandSucceeded: boolean,
): LinuxHostState {
  const cap = host.capstone102;
  if (!cap) return host;
  const seen = commandSucceeded && /^(?:(?:do\s+)?sh(?:ow)?\s+(?:int(?:erfaces)?|vlan|run(?:ning-config)?)(?:\s|$))/i.test(command);
  const okay = evaluateCapstone102Path(network, cableUp, CAPSTONE_102_IP).ok;
  if ((!seen || cap.switchSeen) && (okay || !cap.pingVerified && !cap.httpVerified)) return host;
  return {
    ...host,
    capstone102: { ...cap, ...(seen ? { switchSeen: true } : {}), ...(!okay ? { pingVerified: false, httpVerified: false } : {}) },
  };
}

export function buildCapstone102Topology(host: DeviceState, network: NetworkState, cableUp: boolean): NetworkState {
  const initial = createCapstone102SwitchState().devices.sw1;
  const observed = network.devices.sw1;
  const sw = observed?.hostname === initial.hostname ? structuredClone(observed) : initial;
  if (!host.interfaces[NIC]) host.interfaces[NIC] = { name: NIC, adminUp: true };
  const server: DeviceState = {
    id: 'web-cap02', hostname: 'web-cap02 (:8080)', vendor: 'linux-host', privilege: 15, modeCtx: { mode: 'exec' },
    interfaces: { eth0: { name: 'eth0', adminUp: true, ipv4: { address: CAPSTONE_102_IP, mask: '255.255.255.0', prefix: 24 } } },
    vlans: {}, routes: [],
  };
  return {
    activeDeviceId: 'linux-host',
    devices: { 'linux-host': host, sw1: sw, 'web-cap02': server },
    links: [
      { a: 'linux-host', aIf: NIC, b: 'sw1', bIf: CLIENT_PORT, up: cableUp && Boolean(sw.interfaces[CLIENT_PORT]?.adminUp) },
      { a: 'sw1', aIf: SERVER_PORT, b: 'web-cap02', bIf: NIC, up: Boolean(sw.interfaces[SERVER_PORT]?.adminUp) },
    ],
  };
}

const brief = 'После работ клиент перестал видеть веб-сервис. Проверьте клиент и коммутатор по паспорту инцидента, затем восстановите ping и HTTP.';
const description = 'Клиент ops-client02 (eth0) обращается к web-cap02: ' + CAPSTONE_102_URL +
  '. По паспорту клиент и сервер находятся в одной подсети 10.70.20.0/24, VLAN 20. ' +
  'Клиент включён в SW-CAP Fa0/1, сервер — в Fa0/2. Исправьте обе стороны стыка и проверьте ICMP и HTTP с клиента.';
export const LINUX_CAPSTONE_102_SCENARIO: LinuxScenarioSpec = {
  id: CAPSTONE_102_ID,
  code: '10.2',
  aliases: ['10.2', 'capstone-cross-layer'],
  trackId: 'track-10-capstone',
  title: 'Итоговый смешанный стенд: Linux ↔ Cisco IOS',
  subtitle: 'ops-client02 · SW-CAP · web-cap02',
  difficulty: 3,
  revision: 1,
  brief,
  description,
  showDetailsInDrill: true,
  hint: 'Сравните фактический и предусмотренный паспортом адрес клиента, затем проверьте, что клиентский и серверный порты принадлежат одному сегменту.',
  compatNote: 'Тренажёр моделирует один физический стык, два порта доступа и учебный HTTP-ответ.',
  reviewRequiresAllGoals: true,
  linkedSwitchScenario: true,
  suggestedCommands: [],
  referenceSolution: [
    'Linux · ip -br a',
    'Linux · ip r',
    'SW-CAP · show vlan brief',
    'SW-CAP · enable',
    'SW-CAP · configure terminal',
    'SW-CAP · interface FastEthernet0/1',
    'SW-CAP · switchport access vlan 20',
    'SW-CAP · end',
    'Linux · ip addr del 10.70.20.14/28 dev eth0',
    'Linux · ip addr add 10.70.20.14/24 dev eth0',
    'Linux · ping -c 2 ' + CAPSTONE_102_IP,
    'Linux · curl -i ' + CAPSTONE_102_URL,
  ],
  peerTargets: { [CAPSTONE_102_IP]: { label: 'web-cap02', subnet: LAN } },
  initialState: () => ({
    hostname: 'ops-client02', user: 'root', groups: ['root'], cwd: '/root',
    vfs: {
      '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
      '/root': { kind: 'dir', owner: 'root', group: 'root', mode: '0700' },
      '/root/INCIDENT.txt': { kind: 'file', owner: 'root', group: 'root', mode: '0644', content: description + '\n' },
    },
    interfaces: [
      { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, carrierUp: true, mtu: 65536, ipv4: { address: '127.0.0.1', prefix: 8 } },
      { name: NIC, mac: '52:54:00:10:02:14', adminUp: true, carrierUp: true, mtu: 1500, ipv4: { address: CLIENT_IP, prefix: 28 } },
    ],
    routes: [{ destination: '10.70.20.0/28', dev: NIC, scope: 'link' }],
    services: [], logs: [], flags: { readFiles: [], successfulPings: [] },
    capstone102: {},
  }),
  goals: [
    { id: 'cap102-diagnose', label: 'Сверены адреса и маршруты Linux, а также порты или VLAN коммутатора', check: (s) => Boolean(s.capstone102?.switchSeen && s.flags.ranCommands?.includes('ip-addr') && s.flags.ranCommands?.includes('ip-route')) },
    { id: 'cap102-linux', label: 'Восстановлен адрес и подключённая подсеть Linux-клиента', check: capstone102LinuxReady },
    { id: 'cap102-switch', label: 'Клиентский и серверный порты работают в VLAN сервиса', check: (_s, ext) => Boolean(ext?.(CAPSTONE_102_SWITCH_PROBE).ok) },
    { id: 'cap102-probes', label: 'Клиент подтвердил связность и HTTP-ответ восстановленного сервиса', check: (s, ext) => Boolean(s.capstone102?.pingVerified && s.capstone102.httpVerified && capstone102LinuxReady(s) && ext?.(CAPSTONE_102_IP).ok) },
  ],
};
