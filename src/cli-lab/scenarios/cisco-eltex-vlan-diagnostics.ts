import type { DeviceState, GoalPredicate, Scenario } from '../engine/types';

const A = 'FastEthernet0/1';
const B = 'FastEthernet0/2';
const IOS_TRUNK = 'FastEthernet0/24';
const MES_LEFT = 'GigabitEthernet1/0/23';
const MES_RIGHT = 'GigabitEthernet1/0/24';

function access(name: string, vlan: number): DeviceState['interfaces'][string] {
  return { name, adminUp: true, operUp: true, switchport: { mode: 'access', accessVlan: vlan } };
}

function trunk(name: string, vlanIds: number[]): DeviceState['interfaces'][string] {
  return {
    name, adminUp: true, operUp: true,
    switchport: { mode: 'trunk', nativeVlan: 1, trunkAllowed: vlanIds },
  };
}

function makeSwitch(id: string, hostname: string, vendor: DeviceState['vendor'],
  ports: DeviceState['interfaces'][string][]): DeviceState {
  return {
    id, hostname, vendor, privilege: 0, modeCtx: { mode: 'exec' }, routes: [],
    interfaces: Object.fromEntries(ports.map(port => [port.name, port])),
    vlans: {
      1: { id: 1, name: 'default', active: true },
      10: { id: 10, name: 'STAFF', active: true },
      20: { id: 20, name: 'CAMERAS', active: true },
    },
  };
}

function host(id: string, address: string): DeviceState {
  return {
    id, hostname: id.toUpperCase(), vendor: 'linux-host', privilege: 15, modeCtx: { mode: 'exec' },
    interfaces: { eth0: { name: 'eth0', adminUp: true, ipv4: { address, prefix: 24, mask: '255.255.255.0' } } },
    routes: [], vlans: {},
  };
}

const good: GoalPredicate = { type: 'l2.vlanReachable', vlanId: 10, fromDevice: 'sw1', fromIf: A, toDevice: 'sw3', toIf: A };
const broken: GoalPredicate = { type: 'l2.vlanReachable', vlanId: 20, fromDevice: 'sw1', fromIf: B, toDevice: 'sw3', toIf: B };
const saved: GoalPredicate = { type: 'config.saved', device: 'sw2' };
const publicGoals = [
  'Не потерять рабочий путь VLAN 10',
  'Восстановить сквозной путь VLAN 20',
  'Сохранить исправление на изменённом коммутаторе',
];

export const ciscoEltexVlanDiagnosticScenario: Scenario = {
  id: 'mixed-cisco-eltex-vlan-diagnostics',
  title: '2.8 · Cisco ↔ Eltex ↔ Cisco · частичная потеря связи',
  brief: 'Восстановите связь в VLAN 20 через три коммутатора, не сломайте VLAN 10 и сохраните исправление.',
  description: 'SW1 и SW3 работают на Cisco IOS, между ними Eltex MES2. Сотрудники (PC1 → PC2, VLAN 10, 192.0.2.12) по-прежнему на связи, камеры (PC3 → PC4, VLAN 20, 198.51.100.12) перестали отвечать. Оба транка подняты. Сравните настройки обоих концов каждого транка. Проверка использует модель сквозного L2-пути, а ping в терминалах ПК позволяет проверить результат отдельно.',
  vendor: 'cisco-ios',
  mixedConsole: true,
  diagnostic: true,
  publicGoalLabels: publicGoals,
  examGoalLabels: publicGoals,
  difficulty: 2,
  modesAllowed: ['learn', 'drill', 'task'],
  concepts: ['vlan', 'trunk', 'diagnostics', 'multi-device', 'l2-path'],
  initialState: {
    activeDeviceId: 'sw1',
    devices: {
      sw1: makeSwitch('sw1', 'SW1', 'cisco-ios', [access(A, 10), access(B, 20), trunk(IOS_TRUNK, [1, 10, 20])]),
      sw2: makeSwitch('sw2', 'MES2', 'eltex-mes', [trunk(MES_LEFT, [1, 10, 20]), trunk(MES_RIGHT, [1, 10])]),
      sw3: makeSwitch('sw3', 'SW3', 'cisco-ios', [access(A, 10), access(B, 20), trunk(IOS_TRUNK, [1, 10, 20])]),
      pc1: host('pc1', '192.0.2.11'), pc2: host('pc2', '192.0.2.12'),
      pc3: host('pc3', '198.51.100.11'), pc4: host('pc4', '198.51.100.12'),
    },
    links: [
      { a: 'sw1', aIf: IOS_TRUNK, b: 'sw2', bIf: MES_LEFT, up: true },
      { a: 'sw2', aIf: MES_RIGHT, b: 'sw3', bIf: IOS_TRUNK, up: true },
      { a: 'pc1', aIf: 'eth0', b: 'sw1', bIf: A, up: true },
      { a: 'pc2', aIf: 'eth0', b: 'sw3', bIf: A, up: true },
      { a: 'pc3', aIf: 'eth0', b: 'sw1', bIf: B, up: true },
      { a: 'pc4', aIf: 'eth0', b: 'sw3', bIf: B, up: true },
    ],
  },
  steps: [
    {
      id: 'repair-vlan-path', accept: [good, broken],
      instruction: 'Сравните состояние транков и списки VLAN на трёх коммутаторах. Устраните расхождение и проверьте обе пары ПК.',
      explanation: 'Один и тот же тег 802.1Q должен проходить по каждому участку независимо от производителя коммутатора.',
      hint: 'Cisco: show interfaces trunk. Eltex: show interfaces switchport. Сопоставьте VLAN на обоих концах каждого транка.',
    },
    {
      id: 'save-at-repair', accept: [saved],
      instruction: 'Сохраните конфигурацию на том коммутаторе, где внесли исправление.',
      explanation: 'Сохранение на соседнем узле не записывает ваш ремонт в startup-config изменённого узла.',
      hint: 'В режиме # выполните copy running-config startup-config на исправленном свитче. Если появится запрос Eltex, подтвердите Y.',
    },
  ],
  goals: [good, broken, saved],
  successMessage: 'Обе VLAN проходят через Cisco и Eltex, исправление сохранено на нужном коммутаторе.',
};
