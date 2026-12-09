import type { DeviceState, GoalPredicate, Scenario } from '../engine/types';

const fa1 = 'FastEthernet0/1';
const fa23 = 'FastEthernet0/23';
const fa24 = 'FastEthernet0/24';
const gi1 = 'GigabitEthernet1/0/1';
const gi23 = 'GigabitEthernet1/0/23';
const gi24 = 'GigabitEthernet1/0/24';

function bridge(id: string, hostname: string, vendor: DeviceState['vendor'],
  priority: number, trunkPorts: string[], accessPort?: string): DeviceState {
  const interfaces: DeviceState['interfaces'] = Object.fromEntries(trunkPorts.map(name => [name, {
    name, adminUp: true, operUp: true, stp: { pathCost: 19 },
    switchport: { mode: 'trunk', nativeVlan: 1, trunkAllowed: [1, 10] },
  }]));
  if (accessPort) interfaces[accessPort] = {
    name: accessPort, adminUp: true, operUp: true, switchport: { mode: 'access', accessVlan: 10 },
  };
  return {
    id, hostname, vendor, privilege: 0, modeCtx: { mode: 'exec' }, stp: { priority }, interfaces, routes: [],
    vlans: { 1: { id: 1, name: 'default', active: true }, 10: { id: 10, name: 'LAB', active: true } },
  };
}

function pc(id: string, address: string): DeviceState {
  return {
    id, hostname: id.toUpperCase(), vendor: 'linux-host', privilege: 15, modeCtx: { mode: 'exec' },
    interfaces: { eth0: { name: 'eth0', adminUp: true, ipv4: { address, prefix: 24, mask: '255.255.255.0' } } },
    routes: [], vlans: {},
  };
}

const cut: GoalPredicate = { type: 'link.physicalDown', linkIndex: 0 };
const failover: GoalPredicate = {
  type: 'stp.failover', failedLinkIndex: 0, backupLinkIndex: 1,
  rootDevice: 'sw1', backupDevice: 'sw2', vlanId: 10, fromHost: 'pc1', toHost: 'pc2',
};
const labels = ['Обрыв основного пути от MES2 к корню', 'Резервный порт MES2 передаёт VLAN 10; оба ПК доступны'];

export const ciscoEltexStpFailoverScenario: Scenario = {
  id: 'mixed-cisco-eltex-stp-failover',
  title: '3.4 · STP: Cisco и Eltex · переход на резерв',
  brief: 'Найдите корень и заблокированный порт. В схеме отключите рабочий транк от MES2 к корню и проверьте пинг по резерву.',
  description: 'Три коммутатора образуют кольцо; VLAN 10 и адреса ПК уже настроены. На коммутаторах сравните вывод show spanning-tree: корень, корневой порт MES2 и порт, который не передаёт трафик. На PC1 проверьте ping -c 1 192.0.2.12. В «Схеме сети» выберите кабель, который ведёт от корневого порта MES2, и нажмите «Разорвать линк». Сравните роли и повторите ping. Зачёт проверяет обрыв основного линка и доступность через резерв в устойчивом состоянии. Модель использует одно CST и одинаковую учебную стоимость транков; BPDU, время сходимости и отдельные деревья по VLAN не симулируются. Сохранять конфигурацию не нужно.',
  vendor: 'cisco-ios', mixedConsole: true, diagnostic: true,
  concepts: ['stp', 'vlan', 'trunk', 'l2-path', 'multi-device'],
  difficulty: 2, modesAllowed: ['learn', 'drill', 'task'],
  allowLinkToggle: true, publicGoalLabels: labels, examGoalLabels: labels,
  initialState: {
    activeDeviceId: 'sw1',
    devices: {
      sw1: bridge('sw1', 'SW1', 'cisco-ios', 4096, [fa23, fa24], fa1),
      sw2: bridge('sw2', 'MES2', 'eltex-mes', 32768, [gi23, gi24], gi1),
      sw3: bridge('sw3', 'SW3', 'cisco-ios', 24576, [fa23, fa24]),
      pc1: pc('pc1', '192.0.2.11'), pc2: pc('pc2', '192.0.2.12'),
    },
    links: [
      { a: 'sw1', aIf: fa24, b: 'sw2', bIf: gi23, up: true },
      { a: 'sw2', aIf: gi24, b: 'sw3', bIf: fa23, up: true },
      { a: 'sw3', aIf: fa24, b: 'sw1', bIf: fa23, up: true },
      { a: 'pc1', aIf: 'eth0', b: 'sw1', bIf: fa1, up: true },
      { a: 'pc2', aIf: 'eth0', b: 'sw2', bIf: gi1, up: true },
    ],
  },
  steps: [
    {
      id: 'identify-and-cut', accept: [cut],
      instruction: 'Найдите корень, заблокированный порт и рабочий путь MES2. В «Схеме сети» отключите рабочий линк от MES2 к корню.',
      hint: 'В терминале коммутатора: enable → show spanning-tree. Сверьте Root ID и Bridge ID, затем найдите Root Port на MES2. Отключайте его кабель, а не уже заблокированный.',
      explanation: 'Заблокированный порт перед обрывом физически поднят. STP блокирует передачу, а не сам кабель.',
    },
    {
      id: 'verify-backup', accept: [failover],
      instruction: 'Убедитесь, что резервный порт MES2 стал корневым, и проверьте связь между ПК.',
      hint: 'Повторите show spanning-tree на MES2. С PC1: ping -c 1 192.0.2.12. В схеме посмотрите, как пакет проходит через третий свитч.',
      explanation: 'После обрыва прежний Root Port недоступен; резервный транк ведёт к тому же корню через третий свитч.',
    },
  ],
  goals: [cut, failover],
  successMessage: 'Линк основного пути отключён, резервный порт MES2 ведёт к прежнему корню, PC1 и PC2 связаны в VLAN 10. Для возврата к исходному состоянию включите кабель обратно или сбросьте стенд.',
};
