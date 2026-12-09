import type { DeviceState, GoalPredicate, Scenario } from '../engine/types';

export const ELTEX_PORT_DIAGNOSTIC_ID = 'eltex-port-diagnostic';
const PORT = 'GigabitEthernet1/0/1';
const PEER_PORT = 'GigabitEthernet1/0/2';
const probe: GoalPredicate = { type: 'eltex.hostProbe', device: 'sw1', fromHost: 'pc1', toHost: 'pc2', vlanId: 10 };
const enabled: GoalPredicate = { type: 'if.admin', device: 'sw1', ifName: PORT, up: true };

function host(id: string, octet: number, macSuffix: string): DeviceState {
  return {
    id, hostname: id.toUpperCase(), vendor: 'linux-host', privilege: 0, modeCtx: { mode: 'exec' },
    vlans: {}, routes: [], interfaces: {
      eth0: {
        name: 'eth0', mac: '02:42:ac:10:00:' + macSuffix, adminUp: true, operUp: true,
        ipv4: { address: '192.0.2.' + octet, prefix: 24, mask: '255.255.255.0' },
      },
    },
  };
}

export const eltexPortDiagnosticScenario: Scenario = {
  id: ELTEX_PORT_DIAGNOSTIC_ID, vendor: 'eltex-mes', title: '2.7 · Eltex MES: порт не работает',
  brief: 'ПК1 потерял связь с ПК2 (192.0.2.20). Найдите причину на MES1, восстановите связь и подтвердите её трафиком.',
  description: 'Оба ПК уже адресованы, кабели подключены, VLAN 10 менять не надо. Снимите версию ПО и проверьте состояние порта ПК1. Сравните счётчики и MAC-таблицу до и после проверки связи с ПК1. Счётчики модели учитывают одну пару запрос–ответ на успешный запуск проверки, а не весь фоновый трафик реального коммутатора.',
  difficulty: 1, concepts: ['diagnostics', 'access-port', 'l2-path'], modesAllowed: ['learn', 'drill'],
  initialState: {
    activeDeviceId: 'sw1',
    devices: {
      sw1: {
        id: 'sw1', hostname: 'MES1', vendor: 'eltex-mes', privilege: 0, modeCtx: { mode: 'exec' },
        vlans: { 1: { id: 1, active: true }, 10: { id: 10, active: true } }, routes: [],
        interfaces: {
          [PORT]: { name: PORT, adminUp: false, operUp: false, switchport: { mode: 'access', accessVlan: 10 } },
          [PEER_PORT]: { name: PEER_PORT, adminUp: true, operUp: true, switchport: { mode: 'access', accessVlan: 10 } },
        },
      },
      pc1: host('pc1', 10, '01'), pc2: host('pc2', 20, '02'),
    },
    links: [
      { a: 'pc1', aIf: 'eth0', b: 'sw1', bIf: PORT, up: true },
      { a: 'pc2', aIf: 'eth0', b: 'sw1', bIf: PEER_PORT, up: true },
    ],
  },
  steps: [
    { id: 'restore-port', instruction: 'Сравните статус двух портов и восстановите порт ПК1.',
      hint: 'show version → show interfaces status → enable → configure → interface gigabitethernet 1/0/1 → no shutdown → end',
      accept: [enabled] },
    { id: 'verify-traffic', instruction: 'Проверьте связь с ПК1 до ПК2 и сверяйте MAC с портом и VLAN на MES1.',
      hint: 'На ПК1: ping -c 1 192.0.2.20. На MES1: show interfaces counters → show mac address-table',
      accept: [probe] },
  ],
  goals: [enabled, probe],
  examGoalLabels: ['Порт ПК1 административно включён', 'Связь ПК1 ↔ ПК2 подтверждена трафиком в VLAN 10'],
  successMessage: 'Связь восстановлена. На MES1 сравните счётчики и MAC-таблицу с исходным состоянием.',
};
