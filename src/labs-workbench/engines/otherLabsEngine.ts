/**
 * Deterministic client-side engines for:
 * 3. Packet Lab (multi-hop capture + Wireshark-style display filter + L2/802.1Q/L3/L4 header decoder)
 * 4. Network Builder (interactive graph editor + live CST STP calculation + NetworkState export for Network CLI)
 * 5. Code Lab (declarative inventory audit & Cisco IOS template generator — zero eval, zero host execution)
 * 6. Cloud Lab (multi-segment VPC placement, directional Security Group rules & live flow reachability analyzer)
 */

import type { DeviceState, NetworkLink, NetworkState, Scenario } from '../../cli-lab/engine/types';
import { classifyDevice, type DeviceKind } from '../../cli-lab/components/topologyLayout';
import { proOspfSingleAreaScenario } from '../../cli-lab/scenarios/cisco-mastery-curriculum';
import { deriveSpanningTree } from '../../cli-lab/engine/SpanningTree';

/* ============================================================================
 * 3. PACKET LAB ENGINE
 * ============================================================================ */

export interface CapturedFrame {
  readonly id: number;
  readonly timeMs: string;
  readonly observationPoint: string;
  readonly hopNode: string;
  readonly direction: 'ingress' | 'egress' | 'drop';
  readonly proto: 'ARP' | 'ICMP' | 'TCP' | 'STP-BPDU';
  readonly vlanTag?: number;
  readonly ethSrc: string;
  readonly ethDst: string;
  readonly ethType: string;
  readonly ipSrc?: string;
  readonly ipDst?: string;
  readonly ttl?: number;
  readonly info: string;
  readonly verdict: 'forwarded' | 'rewritten' | 'dropped';
  readonly explanation: string;
}

export interface PacketCaptureScenario {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly hops: readonly { id: string; label: string; role: string }[];
  readonly frames: readonly CapturedFrame[];
  readonly question: string;
  readonly options: readonly { id: string; label: string }[];
  readonly correctOptionId: string;
  readonly solutionNote: string;
}

export const PACKET_LAB_SCENARIOS: readonly PacketCaptureScenario[] = [
  {
    id: 'pkt-l3-mac-rewrite-trunk',
    title: 'Маршрутизация L3 + 802.1Q Trunk: что меняется на каждом хопе',
    summary:
      'ПК app-01 (10.10.10.10, VLAN 10) отправляет ICMP Echo Request к серверу db-01 (10.10.20.20, VLAN 20) через L2-коммутатор SW1 и L3-шлюз R1.',
    hops: [
      { id: 'app-01', label: 'app-01 (NIC)', role: 'VLAN 10 · 10.10.10.10' },
      { id: 'sw1-tr', label: 'SW1 → R1 (Trunk)', role: '802.1Q Tag 10 / 20' },
      { id: 'r1-gw', label: 'R1 (L3 Gateway)', role: 'ARP + MAC Rewrite, TTL-1' },
      { id: 'db-01', label: 'db-01 (NIC)', role: 'VLAN 20 · 10.10.20.20' },
    ],
    frames: [
      {
        id: 1,
        timeMs: '0.000',
        observationPoint: 'app-01:eth0',
        hopNode: 'app-01',
        direction: 'egress',
        proto: 'ARP',
        ethSrc: '02:00:00:10:00:10',
        ethDst: 'ff:ff:ff:ff:ff:ff',
        ethType: '0x0806 (ARP)',
        info: 'Who has 10.10.10.1? Tell 10.10.10.10 (шлюз по умолчанию)',
        verdict: 'forwarded',
        explanation: 'Перед отправкой IP-пакета в другую подсеть хост узнаёт MAC-адрес своего шлюза 10.10.10.1.',
      },
      {
        id: 2,
        timeMs: '0.420',
        observationPoint: 'app-01:eth0',
        hopNode: 'app-01',
        direction: 'ingress',
        proto: 'ARP',
        ethSrc: '02:00:00:01:00:01',
        ethDst: '02:00:00:10:00:10',
        ethType: '0x0806 (ARP)',
        info: '10.10.10.1 is at 02:00:00:01:00:01',
        verdict: 'forwarded',
        explanation: 'Шлюз R1 отвечает своим MAC-адресом на subinterface VLAN 10.',
      },
      {
        id: 3,
        timeMs: '0.610',
        observationPoint: 'app-01:eth0',
        hopNode: 'app-01',
        direction: 'egress',
        proto: 'ICMP',
        ethSrc: '02:00:00:10:00:10',
        ethDst: '02:00:00:01:00:01',
        ethType: '0x0800 (IPv4)',
        ipSrc: '10.10.10.10',
        ipDst: '10.10.20.20',
        ttl: 64,
        info: 'Echo Request seq=1 (untagged access VLAN 10)',
        verdict: 'forwarded',
        explanation: 'IP назначения — конечный сервер 10.10.20.20, но MAC назначения — шлюз R1 (02:00:00:01:00:01).',
      },
      {
        id: 4,
        timeMs: '0.890',
        observationPoint: 'sw1:Gi0/1',
        hopNode: 'sw1-tr',
        direction: 'egress',
        proto: 'ICMP',
        vlanTag: 10,
        ethSrc: '02:00:00:10:00:10',
        ethDst: '02:00:00:01:00:01',
        ethType: '0x8100 (802.1Q → IPv4)',
        ipSrc: '10.10.10.10',
        ipDst: '10.10.20.20',
        ttl: 64,
        info: '802.1Q VID=10 · Echo Request seq=1',
        verdict: 'forwarded',
        explanation: 'SW1 добавляет тег 802.1Q VLAN 10 на trunk-порту; MAC и IP адреса на L2-коммутаторе не меняются.',
      },
      {
        id: 5,
        timeMs: '1.310',
        observationPoint: 'r1:Gi0/0.20',
        hopNode: 'r1-gw',
        direction: 'egress',
        proto: 'ICMP',
        vlanTag: 20,
        ethSrc: '02:00:00:01:00:02',
        ethDst: '02:00:00:20:00:20',
        ethType: '0x8100 (802.1Q → IPv4)',
        ipSrc: '10.10.10.10',
        ipDst: '10.10.20.20',
        ttl: 63,
        info: '802.1Q VID=20 · L2 MAC rewritten, TTL 64→63',
        verdict: 'rewritten',
        explanation: 'Маршрутизатор R1 снимает L2-заголовок VLAN 10, уменьшает TTL на 1 и собирает новый Ethernet-кадр с MAC назначения db-01 и тегом VLAN 20. IP Src/Dst неизменны!',
      },
      {
        id: 6,
        timeMs: '1.650',
        observationPoint: 'db-01:eth0',
        hopNode: 'db-01',
        direction: 'ingress',
        proto: 'ICMP',
        ethSrc: '02:00:00:01:00:02',
        ethDst: '02:00:00:20:00:20',
        ethType: '0x0800 (IPv4)',
        ipSrc: '10.10.10.10',
        ipDst: '10.10.20.20',
        ttl: 63,
        info: 'Echo Request seq=1 delivered (tag stripped on access port)',
        verdict: 'forwarded',
        explanation: 'На access-порту SW1 снимает тег 802.1Q VLAN 20; db-01 получает обычный Ethernet-кадр с TTL=63.',
      },
    ],
    question: 'Что изменилось в кадре #5 после прохождения маршрутизатора R1?',
    options: [
      { id: 'mac-ttl-vlan', label: 'Изменились Src/Dst MAC, тег VLAN (10→20) и TTL (64→63); IPv4 Src/Dst остались прежними' },
      { id: 'ip-rewritten', label: 'Изменился IP-адрес источника на адрес R1, а MAC-адреса остались от app-01' },
      { id: 'only-vlan', label: 'Поменялся только тег 802.1Q VLAN, заголовки Ethernet и TTL не трогались' },
    ],
    correctOptionId: 'mac-ttl-vlan',
    solutionNote: 'Верно! На границе L3 переписывается L2-инкапсуляция (MAC, VLAN tag) и декрементируется TTL, а end-to-end IPv4-адреса (без NAT) остаются неизменными.',
  },
  {
    id: 'pkt-trunk-vlan-drop',
    title: 'Диагностика сброса кадра на асимметричном Trunk (VLAN 20)',
    summary:
      'Трафик VLAN 10 проходит между SW1 и SW2, а кадры VLAN 20 пропадают. Используйте фильтр (например `vlan == 20` или `drop`), чтобы локализовать точку сброса.',
    hops: [
      { id: 'pc-v20', label: 'PC-20 (Access)', role: 'VLAN 20 · 10.10.20.11' },
      { id: 'sw1-eg', label: 'SW1 Gi0/1 (Trunk)', role: 'allowed: 10, 20' },
      { id: 'sw2-in', label: 'SW2 Gi0/1 (Trunk)', role: 'allowed: 10 ONLY!' },
      { id: 'srv-20', label: 'SRV-20 (Target)', role: 'Недостижим' },
    ],
    frames: [
      {
        id: 1,
        timeMs: '0.000',
        observationPoint: 'sw1:Gi0/1',
        hopNode: 'sw1-eg',
        direction: 'egress',
        proto: 'ICMP',
        vlanTag: 10,
        ethSrc: '02:00:00:10:00:11',
        ethDst: '02:00:00:10:00:22',
        ethType: '0x8100 (802.1Q → IPv4)',
        ipSrc: '10.10.10.11',
        ipDst: '10.10.10.22',
        ttl: 64,
        info: 'VLAN 10 control probe — OK',
        verdict: 'forwarded',
        explanation: 'VLAN 10 разрешена на обоих концах trunk.',
      },
      {
        id: 2,
        timeMs: '0.250',
        observationPoint: 'sw2:Gi0/1',
        hopNode: 'sw2-in',
        direction: 'ingress',
        proto: 'ICMP',
        vlanTag: 10,
        ethSrc: '02:00:00:10:00:11',
        ethDst: '02:00:00:10:00:22',
        ethType: '0x8100 (802.1Q → IPv4)',
        ipSrc: '10.10.10.11',
        ipDst: '10.10.10.22',
        ttl: 64,
        info: 'VLAN 10 accepted on SW2 Gi0/1',
        verdict: 'forwarded',
        explanation: 'SW2 принимает кадр VLAN 10 и передаёт его в локальный access-порт.',
      },
      {
        id: 3,
        timeMs: '1.000',
        observationPoint: 'pc-v20:eth0',
        hopNode: 'pc-v20',
        direction: 'egress',
        proto: 'ICMP',
        ethSrc: '02:00:00:20:00:11',
        ethDst: '02:00:00:20:00:99',
        ethType: '0x0800 (IPv4)',
        ipSrc: '10.10.20.11',
        ipDst: '10.10.20.99',
        ttl: 64,
        info: 'Echo Request from PC-20 (untagged)',
        verdict: 'forwarded',
        explanation: 'Кадр поступает на access-порт VLAN 20 коммутатора SW1.',
      },
      {
        id: 4,
        timeMs: '1.120',
        observationPoint: 'sw1:Gi0/1',
        hopNode: 'sw1-eg',
        direction: 'egress',
        proto: 'ICMP',
        vlanTag: 20,
        ethSrc: '02:00:00:20:00:11',
        ethDst: '02:00:00:20:00:99',
        ethType: '0x8100 (802.1Q → IPv4)',
        ipSrc: '10.10.20.11',
        ipDst: '10.10.20.99',
        ttl: 64,
        info: '802.1Q VID=20 transmitted by SW1',
        verdict: 'forwarded',
        explanation: 'На SW1 Gi0/1 VLAN 20 присутствует в allowed list, кадр уходит в линию.',
      },
      {
        id: 5,
        timeMs: '1.210',
        observationPoint: 'sw2:Gi0/1',
        hopNode: 'sw2-in',
        direction: 'drop',
        proto: 'ICMP',
        vlanTag: 20,
        ethSrc: '02:00:00:20:00:11',
        ethDst: '02:00:00:20:00:99',
        ethType: '0x8100 (802.1Q → IPv4)',
        ipSrc: '10.10.20.11',
        ipDst: '10.10.20.99',
        ttl: 64,
        info: 'DROPPED on ingress: VID 20 not in trunk allowed vlan list',
        verdict: 'dropped',
        explanation: 'SW2 Gi0/1 фильтрует входящий кадр с тегом VLAN 20, потому что в `switchport trunk allowed vlan` на SW2 разрешена только VLAN 10.',
      },
    ],
    question: 'На каком устройстве и по какой причине отбрасывается кадр VLAN 20?',
    options: [
      { id: 'sw2-trunk-filter', label: 'На входе SW2 Gi0/1: VLAN 20 отсутствует в trunk allowed list' },
      { id: 'sw1-access', label: 'На access-порту SW1 из-за неверной IP-маски' },
      { id: 'stp-loop', label: 'Из-за петли STP BPDU на порту PC-20' },
    ],
    correctOptionId: 'sw2-trunk-filter',
    solutionNote: 'Точно! На SW1 кадр #4 вышел с тегом VID=20, а на входе SW2 Gi0/1 (#5) был отброшен входным VLAN-фильтром trunk.',
  },
];

export function filterPacketFrames(frames: readonly CapturedFrame[], rawQuery: string): CapturedFrame[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [...frames];
  return frames.filter((f) => {
    if (q === 'drop' || q === 'dropped') return f.verdict === 'dropped';
    if (q.startsWith('vlan ==') || q.startsWith('vlan=')) {
      const val = Number(q.replace(/^vlan\s*==?\s*/, '').trim());
      return f.vlanTag === val;
    }
    if (q.startsWith('proto ==') || q.startsWith('proto=')) {
      const val = q.replace(/^proto\s*==?\s*/, '').trim();
      return f.proto.toLowerCase() === val;
    }
    if (q.startsWith('ip.dst ==') || q.startsWith('ip.dst=')) {
      const val = q.replace(/^ip\.dst\s*==?\s*/, '').trim();
      return (f.ipDst ?? '').toLowerCase() === val;
    }
    if (q.startsWith('eth.dst ==') || q.startsWith('eth.dst=')) {
      const val = q.replace(/^eth\.dst\s*==?\s*/, '').trim();
      return f.ethDst.toLowerCase().includes(val);
    }
    return (
      f.proto.toLowerCase().includes(q) ||
      f.observationPoint.toLowerCase().includes(q) ||
      f.info.toLowerCase().includes(q) ||
      (f.ipSrc ?? '').includes(q) ||
      (f.ipDst ?? '').includes(q) ||
      f.ethSrc.includes(q) ||
      f.ethDst.includes(q) ||
      (f.vlanTag !== undefined && `vlan ${f.vlanTag}`.includes(q))
    );
  });
}

/* ============================================================================
 * 4. NETWORK BUILDER ENGINE (Builds real NetworkState + live CST STP!)
 * ============================================================================ */

export interface BuilderNode {
  readonly id: string;
  readonly hostname: string;
  readonly kind: 'switch' | 'host';
  x: number;
  y: number;
  stpPriority?: number;
  ip?: string;
}

export interface BuilderLink {
  readonly id: string;
  readonly a: string;
  readonly aPort: string;
  readonly b: string;
  readonly bPort: string;
  up: boolean;
}

export interface BuilderTopologyState {
  revision: number;
  nodes: BuilderNode[];
  links: BuilderLink[];
}

export function createInitialBuilderTopology(): BuilderTopologyState {
  return {
    revision: 1,
    nodes: [
      { id: 'sw1', hostname: 'SW1', kind: 'switch', x: 260, y: 110, stpPriority: 4096 },
      { id: 'sw2', hostname: 'SW2', kind: 'switch', x: 540, y: 110, stpPriority: 32768 },
      { id: 'sw3', hostname: 'SW3', kind: 'switch', x: 400, y: 265, stpPriority: 32768 },
      { id: 'pc1', hostname: 'PC1', kind: 'host', x: 110, y: 110, ip: '10.10.10.11' },
      { id: 'pc2', hostname: 'PC2', kind: 'host', x: 690, y: 110, ip: '10.10.10.12' },
    ],
    links: [
      { id: 'l1', a: 'sw1', aPort: 'FastEthernet0/24', b: 'sw2', bPort: 'FastEthernet0/24', up: true },
      { id: 'l2', a: 'sw2', aPort: 'FastEthernet0/23', b: 'sw3', bPort: 'FastEthernet0/24', up: true },
      { id: 'l3', a: 'sw1', aPort: 'FastEthernet0/23', b: 'sw3', bPort: 'FastEthernet0/23', up: true },
      { id: 'l4', a: 'pc1', aPort: 'eth0', b: 'sw1', bPort: 'FastEthernet0/1', up: true },
      { id: 'l5', a: 'pc2', aPort: 'eth0', b: 'sw2', bPort: 'FastEthernet0/1', up: true },
    ],
  };
}

/** Converts a user-built topology directly into a runnable Cisco CLI + STP NetworkState! */
export function compileBuilderToNetworkState(topo: BuilderTopologyState): NetworkState {
  const devices: Record<string, DeviceState> = {};
  const links: NetworkLink[] = [];

  for (const node of topo.nodes) {
    if (node.kind === 'switch') {
      devices[node.id] = {
        id: node.id,
        hostname: node.hostname,
        vendor: 'cisco-ios',
        privilege: 15,
        modeCtx: { mode: 'privileged' },
        stp: { priority: node.stpPriority ?? 32768 },
        interfaces: {
          'FastEthernet0/1': { name: 'FastEthernet0/1', adminUp: true, switchport: { mode: 'access', accessVlan: 10 } },
          'FastEthernet0/2': { name: 'FastEthernet0/2', adminUp: true, switchport: { mode: 'access', accessVlan: 10 } },
          'FastEthernet0/22': { name: 'FastEthernet0/22', adminUp: true, switchport: { mode: 'trunk', trunkAllowed: [10, 20] } },
          'FastEthernet0/23': { name: 'FastEthernet0/23', adminUp: true, switchport: { mode: 'trunk', trunkAllowed: [10, 20] } },
          'FastEthernet0/24': { name: 'FastEthernet0/24', adminUp: true, switchport: { mode: 'trunk', trunkAllowed: [10, 20] } },
          Vlan10: {
            name: 'Vlan10',
            adminUp: true,
            ipv4: { address: `10.10.10.${Object.keys(devices).length + 1}`, prefix: 24, mask: '255.255.255.0' },
          },
        },
        vlans: {
          1: { id: 1, name: 'default', active: true },
          10: { id: 10, name: 'OFFICE', active: true },
          20: { id: 20, name: 'SERVERS', active: true },
        },
        routes: [],
      };
    } else {
      devices[node.id] = {
        id: node.id,
        hostname: node.hostname,
        vendor: 'linux-host',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        interfaces: {
          eth0: {
            name: 'eth0',
            adminUp: true,
            ipv4: { address: node.ip ?? '10.10.10.50', prefix: 24, mask: '255.255.255.0' },
          },
        },
        vlans: {},
        routes: [],
      };
    }
  }

  for (const link of topo.links) {
    if (devices[link.a] && devices[link.b]) {
      links.push({ a: link.a, aIf: link.aPort, b: link.b, bIf: link.bPort, up: link.up });
    }
  }

  const firstSwitch = topo.nodes.find((n) => n.kind === 'switch')?.id ?? topo.nodes[0]?.id ?? 'sw1';
  return { activeDeviceId: firstSwitch, devices, links };
}

export function compileBuilderToCliScenario(initialState: NetworkState, revision: number): Scenario {
  return {
    id: `builder-custom-rev-${revision}`,
    title: `Пользовательская топология (rev.${revision})`,
    description:
      'Топология собрана вами в Network Builder и скомпилирована в реальный Cisco IOS + Linux стенд. Все команды CLI, STP и ping работают на ваших связях.',
    vendor: 'cisco-ios',
    concepts: ['network-builder', 'stp', 'vlan', 'trunk', 'custom-topology'],
    difficulty: 2,
    modesAllowed: ['learn', 'drill', 'task'],
    initialState,
    steps: [
      {
        id: 'custom-verify',
        instruction: 'Проверьте show spanning-tree, show interfaces trunk или отправьте ping между хостами вашей схемы.',
        hint: 'Кликайте по узлам на схеме для переключения между Cisco CLI и Linux-хостами.',
        explanation: 'Топология передана через общий контракт UnifiedTopologyGraph без потери состояния.',
        accept: [],
      },
    ],
    goals: [],
    successMessage: 'Схема активна.',
  };
}

export function evaluateBuilderStp(state: NetworkState) {
  const tree = deriveSpanningTree(state);
  return {
    rootDevice: Object.values(tree.bridges)[0]?.rootDevice ?? '—',
    blockedLinks: new Set(state.links.flatMap((link, index) =>
      tree.bridges[link.a]?.ports[link.aIf]?.portState === 'blocking' ||
      tree.bridges[link.b]?.ports[link.bIf]?.portState === 'blocking' ? [index] : []
    )),
  };
}

export type BuilderNetworkChange =
  | { type: 'add-node'; kind: DeviceKind }
  | { type: 'remove-node'; id: string }
  | { type: 'connect'; from: string; to: string }
  | { type: 'remove-link' | 'toggle-link'; index: number }
  | { type: 'root'; id: string };

export function editBuilderNetwork(state: NetworkState, change: BuilderNetworkChange): {
  state: NetworkState; message: string; selectedNode?: string;
} {
  const result = (next: NetworkState, message: string, selectedNode?: string) => ({ state: next, message, selectedNode });
  if (change.type === 'add-node') {
    const prefix = { switch: 'sw', router: 'r', host: 'pc' }[change.kind];
    // Never reuse a lower ID while another node with this prefix is still present.
    const pattern = new RegExp(`^${prefix}(\\d+)$`);
    const usedNumbers = Object.keys(state.devices).map((id) => Number(id.match(pattern)?.[1] ?? 0));
    const number = Math.max(0, ...usedNumbers) + 1;
    const id = prefix + number;
    const hostname = id.toUpperCase();
    // Start with the same device profiles as the builder and OSPF track, without scenario IPs.
    const profile = change.kind === 'router'
      ? structuredClone(proOspfSingleAreaScenario.initialState.devices.r1)
      : compileBuilderToNetworkState({ revision: 1, nodes: [{ id, hostname, kind: change.kind, x: 0, y: 0 }], links: [] }).devices[id];
    for (const iface of Object.values(profile.interfaces)) delete iface.ipv4;
    const device = { ...profile, id, hostname };
    return result({ ...state, devices: { ...state.devices, [id]: device } }, `Добавлен узел ${hostname}.`, id);
  }
  if (change.type === 'remove-node') {
    if (!state.devices[change.id] || Object.keys(state.devices).length < 2) return result(state, 'В схеме должен остаться хотя бы один узел.');
    const devices = { ...state.devices };
    delete devices[change.id];
    const activeDeviceId = devices[state.activeDeviceId] ? state.activeDeviceId
      : Object.values(devices).find((device) => device.vendor === 'cisco-ios')?.id ?? Object.keys(devices)[0];
    const links = state.links.filter((link) => link.a !== change.id && link.b !== change.id);
    return result({ ...state, devices, links, activeDeviceId }, `Удалён узел ${state.devices[change.id].hostname}.`, activeDeviceId);
  }
  if (change.type === 'connect') {
    const a = state.devices[change.from];
    const b = state.devices[change.to];
    if (!a || !b || a === b) return result(state, 'Выберите два разных узла.');
    const freePort = (device: DeviceState, peer: DeviceState) => {
      const used = new Set(state.links.flatMap((link) =>
        link.a === device.id ? [link.aIf] : link.b === device.id ? [link.bIf] : []
      ));
      const preferTrunk = classifyDevice(peer) === 'switch';
      return Object.values(device.interfaces)
        .filter((iface) => /^(?:FastEthernet|GigabitEthernet|Ethernet|eth)\d+(?:\/\d+)*$/i.test(iface.name) && !used.has(iface.name))
        .sort((left, right) =>
          Number((right.switchport?.mode === 'trunk') === preferTrunk) -
          Number((left.switchport?.mode === 'trunk') === preferTrunk)
        )[0]?.name;
    };
    const aIf = freePort(a, b);
    const bIf = freePort(b, a);
    if (!aIf || !bIf) return result(state, `Нет свободного порта: ${!aIf ? a.hostname : b.hostname}.`);
    const links = [...state.links, { a: a.id, b: b.id, aIf, bIf, up: true }];
    return result({ ...state, links }, `${a.hostname} ${aIf} ↔ ${b.hostname} ${bIf}`);
  }
  if (change.type === 'root') {
    const devices = Object.fromEntries(Object.entries(state.devices).map(([id, device]) => [
      id, classifyDevice(device) === 'switch' ? { ...device, stp: { ...device.stp, priority: id === change.id ? 4096 : 32768 } } : device,
    ]));
    return result({ ...state, devices }, 'Приоритеты STP обновлены.');
  }
  if (!state.links[change.index]) return result(state, '');
  const links = change.type === 'remove-link' ? state.links.filter((_, index) => index !== change.index)
    : state.links.map((link, index) => index === change.index ? { ...link, up: !link.up } : link);
  return result({ ...state, links }, change.type === 'remove-link' ? 'Кабель удалён.' : 'Состояние кабеля изменено.');
}

/* ============================================================================
 * 5. CODE LAB ENGINE (Safe Declarative Inventory & Config Generator — NO eval)
 * ============================================================================ */

export interface InventoryPortItem {
  readonly device: string;
  readonly port: string;
  readonly role: 'access' | 'trunk';
  readonly vlan: number | number[];
  readonly enabled: unknown;
}

export interface CodeLabAuditResult {
  readonly generatedCli: string[];
  readonly warnings: string[];
  readonly activePortsCount: number;
  readonly passed: boolean;
}

export const DEFAULT_INVENTORY_JSON = JSON.stringify(
  {
    site: 'msk-dc1',
    requiredVlans: [10, 20],
    ports: [
      { device: 'SW1', port: 'FastEthernet0/1', role: 'access', vlan: 10, enabled: true },
      { device: 'SW1', port: 'FastEthernet0/2', role: 'access', vlan: 20, enabled: 'false' },
      { device: 'SW1', port: 'FastEthernet0/24', role: 'trunk', vlan: [10, 20], enabled: true },
      { device: 'SW2', port: 'FastEthernet0/24', role: 'trunk', vlan: [10], enabled: true },
    ],
  },
  null,
  2
);

export function evaluateDeclarativeInventory(
  rawJson: string,
  strictBooleanEnabled: boolean,
  enforceSymmetricTrunks: boolean
): CodeLabAuditResult {
  try {
    const parsed = JSON.parse(rawJson) as {
      site?: string;
      requiredVlans?: number[];
      ports?: InventoryPortItem[];
    };
    if (!Array.isArray(parsed.ports)) {
      return { generatedCli: [], warnings: ['Ошибка схемы: ожидается массив "ports".'], activePortsCount: 0, passed: false };
    }
    const cli: string[] = [];
    const warnings: string[] = [];
    let activeCount = 0;
    const required = Array.isArray(parsed.requiredVlans) ? parsed.requiredVlans : [10, 20];

    for (const item of parsed.ports) {
      const isEnabled = strictBooleanEnabled ? item.enabled === true : Boolean(item.enabled);
      if (typeof item.enabled !== 'boolean') {
        warnings.push(
          `${item.device} ${item.port}: поле enabled имеет тип ${typeof item.enabled} (${JSON.stringify(item.enabled)}) — ${
            strictBooleanEnabled ? 'безопасно пропущено строгой проверкой === true' : 'ОШИБКА: нестрогий Boolean() ошибочно включил порт!'
          }`
        );
      }
      if (!isEnabled) continue;
      activeCount += 1;
      cli.push(`! ${item.device}`);
      cli.push(`interface ${item.port}`);
      if (item.role === 'access') {
        cli.push(' switchport mode access');
        cli.push(` switchport access vlan ${item.vlan}`);
      } else {
        const list = Array.isArray(item.vlan) ? item.vlan : [item.vlan];
        cli.push(' switchport mode trunk');
        cli.push(` switchport trunk allowed vlan ${list.join(',')}`);
        if (enforceSymmetricTrunks) {
          const missing = required.filter((v) => !list.includes(v));
          if (missing.length) {
            warnings.push(`${item.device} ${item.port}: на trunk не хватает обязательных VLAN: ${missing.join(', ')}`);
          }
        }
      }
      cli.push(' no shutdown');
    }

    const trunkWarnings = warnings.filter((w) => w.includes('не хватает обязательных VLAN'));
    const hasBadEnabled = parsed.ports.some((p) => typeof p.enabled !== 'boolean');
    const passed = strictBooleanEnabled && enforceSymmetricTrunks && trunkWarnings.length === 0 && !hasBadEnabled;

    return { generatedCli: cli, warnings, activePortsCount: activeCount, passed };
  } catch (err) {
    return {
      generatedCli: [],
      warnings: [`Ошибка парсинга JSON: ${err instanceof Error ? err.message : 'некорректный синтаксис'}`],
      activePortsCount: 0,
      passed: false,
    };
  }
}

/* ============================================================================
 * 6. CLOUD LAB ENGINE (VPC Segments + Directional Security Groups + Flow Probe)
 * ============================================================================ */

export type CloudSegmentId = 'edge' | 'app' | 'data';

export interface CloudWorkload {
  readonly id: string;
  readonly name: string;
  readonly port: number;
  segment: CloudSegmentId;
  readonly expectedSegment: CloudSegmentId;
}

export interface CloudSecurityRule {
  readonly id: string;
  readonly from: CloudSegmentId;
  readonly to: CloudSegmentId;
  readonly port: number;
  readonly label: string;
  action: 'allow' | 'deny';
}

export interface CloudLabState {
  workloads: CloudWorkload[];
  rules: CloudSecurityRule[];
}

export function createInitialCloudState(): CloudLabState {
  return {
    workloads: [
      { id: 'ingress-gw', name: 'Ingress LB', port: 443, segment: 'edge', expectedSegment: 'edge' },
      { id: 'api-svc', name: 'Orders API', port: 8080, segment: 'edge', expectedSegment: 'app' },
      { id: 'pg-primary', name: 'Postgres DB', port: 5432, segment: 'app', expectedSegment: 'data' },
    ],
    rules: [
      { id: 'r-edge-app', from: 'edge', to: 'app', port: 8080, label: 'Edge → App :8080 (API)', action: 'deny' },
      { id: 'r-app-data', from: 'app', to: 'data', port: 5432, label: 'App → Data :5432 (SQL)', action: 'allow' },
      { id: 'r-edge-data', from: 'edge', to: 'data', port: 5432, label: 'Edge → Data :5432 (прямой доступ в БД)', action: 'allow' },
      { id: 'r-data-edge', from: 'data', to: 'edge', port: 443, label: 'Data → Edge :443 (исходящий доступ)', action: 'deny' },
    ],
  };
}

export interface CloudFlowCheck {
  readonly label: string;
  readonly allowed: boolean;
  readonly expectedAllowed: boolean;
  readonly reason: string;
}

export function evaluateCloudArchitecture(state: CloudLabState): {
  placementOk: boolean;
  flows: CloudFlowCheck[];
  allPassed: boolean;
} {
  const placementOk = state.workloads.every((w) => w.segment === w.expectedSegment);
  const findRule = (from: CloudSegmentId, to: CloudSegmentId, port: number) =>
    state.rules.find((r) => r.from === from && r.to === to && r.port === port);

  const apiSeg = state.workloads.find((w) => w.id === 'api-svc')?.segment ?? 'edge';
  const dbSeg = state.workloads.find((w) => w.id === 'pg-primary')?.segment ?? 'app';

  const r1 = findRule('edge', apiSeg, 8080);
  const edgeToApiAllowed = apiSeg === 'edge' ? true : r1?.action === 'allow';

  const r2 = findRule(apiSeg, dbSeg, 5432);
  const apiToDbAllowed = apiSeg === dbSeg ? true : r2?.action === 'allow';

  const r3 = findRule('edge', 'data', 5432);
  const edgeToDbDirectAllowed = dbSeg === 'edge' ? true : r3?.action === 'allow';

  const flows: CloudFlowCheck[] = [
    {
      label: 'Ingress LB (edge) → Orders API :8080',
      allowed: edgeToApiAllowed,
      expectedAllowed: true,
      reason:
        apiSeg !== 'app'
          ? 'Orders API должен быть изолирован в сегменте Application, а не на Edge.'
          : edgeToApiAllowed
          ? 'Разрешено правилом Edge → App :8080.'
          : 'Заблокировано правилом Edge → App :8080.',
    },
    {
      label: 'Orders API (app) → Postgres DB :5432',
      allowed: apiToDbAllowed,
      expectedAllowed: true,
      reason:
        dbSeg !== 'data'
          ? 'Postgres DB должна находиться в приватном сегменте Data.'
          : apiToDbAllowed
          ? 'Разрешено правилом App → Data :5432.'
          : 'Заблокировано правилом App → Data :5432.',
    },
    {
      label: 'Прямой доступ Edge → Data :5432 (должен быть ЗАПРЕЩЁН)',
      allowed: edgeToDbDirectAllowed,
      expectedAllowed: false,
      reason: edgeToDbDirectAllowed
        ? 'Уязвимость: внешний Edge имеет прямой доступ к порту БД :5432!'
        : 'Безопасно: прямой доступ из Edge в Data закрыт.',
    },
  ];

  const flowsOk = flows.every((f) => f.allowed === f.expectedAllowed);
  return { placementOk, flows, allPassed: placementOk && flowsOk };
}
