import type { DeviceState, GoalPredicate, NetworkState, Scenario } from '../engine/types';

const ciscoPorts = ['GigabitEthernet0/1', 'GigabitEthernet0/2'];
const mesPorts = ['GigabitEthernet1/0/23', 'GigabitEthernet1/0/24'];
const trunk = () => ({ mode: 'trunk' as const, nativeVlan: 1, trunkAllowed: [1, 10] });

function bridge(id: string, mes: boolean): DeviceState {
  const group = mes ? 7 : 1;
  const access = mes ? 'GigabitEthernet1/0/1' : 'GigabitEthernet0/3';
  const interfaces: DeviceState['interfaces'] = Object.fromEntries((mes ? mesPorts : ciscoPorts).map(name => [name, {
    name, adminUp: true, switchport: trunk(), channelGroup: { id: group, mode: mes ? 'active' : 'on' },
  }]));
  interfaces[access] = { name: access, adminUp: true, switchport: { mode: 'access', accessVlan: 10 } };
  const name = `Port-channel${group}`;
  interfaces[name] = { name, adminUp: true, switchport: trunk() };
  return { id, hostname: mes ? 'MES2' : 'SW1', vendor: mes ? 'eltex-mes' : 'cisco-ios',
    privilege: 0, modeCtx: { mode: 'exec' }, interfaces, routes: [],
    vlans: { 1: { id: 1, active: true }, 10: { id: 10, active: true, name: 'LAB' } } };
}

function pc(id: string, address: string): DeviceState {
  return { id, hostname: id.toUpperCase(), vendor: 'linux-host', privilege: 15, modeCtx: { mode: 'exec' },
    interfaces: { eth0: { name: 'eth0', adminUp: true, ipv4: { address, prefix: 24, mask: '255.255.255.0' } } },
    vlans: {}, routes: [] };
}

const initialState: NetworkState = {
  activeDeviceId: 'sw1',
  devices: { sw1: bridge('sw1', false), sw2: bridge('sw2', true),
    pc1: pc('pc1', '192.0.2.11'), pc2: pc('pc2', '192.0.2.12') },
  links: [
    ...ciscoPorts.map((aIf, i) => ({ a: 'sw1', aIf, b: 'sw2', bIf: mesPorts[i], up: true })),
    { a: 'pc1', aIf: 'eth0', b: 'sw1', bIf: 'GigabitEthernet0/3', up: true },
    { a: 'pc2', aIf: 'eth0', b: 'sw2', bIf: 'GigabitEthernet1/0/1', up: true },
  ],
  channelPilot: { a: 'sw1', aGroup: 1, b: 'sw2', bGroup: 7, links: [0, 1] },
};

const repaired: GoalPredicate = { type: 'lacp.pilotPath', fromHost: 'pc1', toHost: 'pc2', vlanId: 10 };
const redundant: GoalPredicate = { ...repaired, oneCableDown: true };
const labels = ['Согласовать оба порта LACP; восстановить VLAN 10', 'Сохранить связь после обрыва одного кабеля'];

export const ciscoEltexLacpScenario: Scenario = {
  id: 'mixed-cisco-eltex-lacp', title: '3.5 · LACP: Cisco и Eltex · отказ одного линка',
  brief: 'Между свитчами два живых кабеля, но ПК не видят друг друга. Восстановите LACP, затем проверьте связь с одним кабелем.',
  description: 'VLAN 10, адреса ПК и логические транки уже настроены. Сравните Cisco и Eltex: номера групп 1 и 7 локальны, менять их не нужно. На Eltex mode auto означает LACP active, на Cisco mode on означает статическую агрегацию без LACP. Исправьте только режим двух портов SW1. Затем отключите один из двух кабелей в «Схеме сети» и повторите ping с PC1. Оба отключённых кабеля не засчитываются. Модель проверяет совместимость и пересчитывает состояние сразу: без LACPDU, таймеров, хеширования и режима индивидуального порта. Для пути достаточно одного выбранного порта (min-links = 1); один пробный поток в схеме идёт по первому доступному кабелю. Сохранять конфигурацию не нужно.',
  vendor: 'cisco-ios', mixedConsole: true, diagnostic: true, allowLinkToggle: true,
  concepts: ['lacp', 'vlan', 'trunk', 'l2-path', 'multi-device'], difficulty: 2,
  modesAllowed: ['learn', 'drill', 'task'], publicGoalLabels: labels, examGoalLabels: labels,
  initialState,
  steps: [
    {
      id: 'repair-negotiation', accept: [repaired],
      instruction: 'Найдите причину, по которой два физически поднятых порта не вошли в LACP. Исправьте режим обоих портов SW1.',
      hint: 'Cisco: show etherchannel summary. Eltex: show interfaces channel-group 7. На Gi0/1 и Gi0/2 Cisco выполните no channel-group, затем channel-group 1 mode passive (также подходит active).',
      explanation: 'Eltex auto начинает согласование; Cisco passive отвечает. Статический Cisco on не обменивается LACP. Локальные номера 1 и 7 не обязаны совпадать.',
    },
    {
      id: 'verify-one-member', accept: [redundant],
      instruction: 'В «Схеме сети» отключите один кабель между свитчами и убедитесь, что ПК всё ещё связаны.',
      hint: 'На PC1: ping -c 1 192.0.2.12. Сверьте вывод по агрегации до и после обрыва: из двух портов в группе остался один.',
      explanation: 'Оставшийся выбранный порт поддерживает логический линк. Если разорвать и второй кабель, канал перестанет передавать VLAN 10.',
    },
  ],
  goals: [repaired, redundant],
  successMessage: 'Оба порта настроены для LACP. При одном отключённом кабеле VLAN 10 проходит через оставшийся. Верните кабель, чтобы снова увидеть два выбранных порта.',
};
