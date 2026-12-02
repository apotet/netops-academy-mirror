import type { NetworkState, Scenario } from '../engine/types';

/**
 * Guided follow-up to cisco-vlan-access-basic.
 * Initial configuration represents the successful Access VLAN exercise.
 * Studio attaches a client to the configured access port.
 */
const initialState: NetworkState = {
  activeDeviceId: 'sw1',
  links: [],
  devices: {
    sw1: {
      id: 'sw1',
      hostname: 'Switch',
      vendor: 'cisco-ios',
      privilege: 0,
      modeCtx: { mode: 'exec' },
      interfaces: {
        'FastEthernet0/1': {
          name: 'FastEthernet0/1',
          adminUp: true,
          switchport: { mode: 'access', accessVlan: 10 },
        },
        'FastEthernet0/2': {
          name: 'FastEthernet0/2',
          adminUp: false,
          switchport: { mode: 'unset' },
        },
        Vlan10: { name: 'Vlan10', adminUp: false },
      },
      vlans: {
        1: { id: 1, name: 'default', active: true },
        10: { id: 10, name: 'Users', active: true },
      },
      routes: [],
    },
  },
};
const sviIp: Scenario['goals'][number] = {
  type: 'if.ipv4', device: 'sw1', ifName: 'Vlan10',
  address: '192.168.10.2', prefix: 24,
};
const sviAdmin: Scenario['goals'][number] = {
  type: 'if.admin', device: 'sw1', ifName: 'Vlan10', up: true,
};

export const ciscoAccessSviFollowupScenario: Scenario = {
  id: 'cisco-access-vlan-svi-followup',
  title: 'Продолжение Access VLAN: IP управления на SVI',
  brief: 'Поднимите существующий SVI Vlan10 (192.168.10.2/24, no shutdown). Сохраните VLAN 10 Users и активный Fa0/1 access 10. Выполните wr.',
  description:
    'VLAN 10 (Users) и Fa0/1 access VLAN 10 уже настроены. В Studio к Fa0/1 подключён ПК. Настройте существующий SVI Vlan10 с адресом 192.168.10.2/24, выполните no shutdown и сохраните конфигурацию. С исходным активным линком SVI покажет up/up.',
  vendor: 'cisco-ios',
  concepts: ['vlan', 'access-port', 'svi', 'ipv4', 'cisco-ios-modes', 'config-persistence'],
  difficulty: 1,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState,
  steps: [
    {
      id: 'select-svi-and-set-ip',
      instruction: 'Выберите существующий SVI Vlan10 и задайте 192.168.10.2 с маской 255.255.255.0, затем выполните no shutdown.',
      hint: 'Отличай vlan 10 (config-vlan) от interface vlan 10 (config-if). Начни с enable → configure terminal. В режиме config-if введи ip address ... и no shutdown.',
      explanation: 'VLAN — L2-сегмент; interface Vlan10 — собственный L3-адрес коммутатора. no shutdown снимает административную блокировку, но не создаёт физический линк.',
      accept: [sviIp, sviAdmin],
    },
    {
      id: 'save-svi',
      instruction: 'Проверьте IP через show ip interface brief и конфигурацию через show running-config. Сохраните running-config в startup-config.',
      hint: 'end → show ip interface brief → show running-config → copy running-config startup-config. При активном линке ПК на Fa0/1 ожидается up/up на Vlan10.',
      explanation: 'Сохранённая конфигурация переживёт reload. Наличие IP на SVI не означает межвлановую маршрутизацию или достижимость соседей.',
      accept: [{ type: 'config.saved', device: 'sw1' }],
    },
  ],
  goals: [
    { type: 'vlan.exists', device: 'sw1', vlanId: 10, name: 'Users' },
    { type: 'if.accessVlan', device: 'sw1', ifName: 'FastEthernet0/1', vlanId: 10 },
    { type: 'if.admin', device: 'sw1', ifName: 'FastEthernet0/1', up: true },
    sviIp, sviAdmin,
    { type: 'config.saved', device: 'sw1' },
  ],
  successMessage:
    'Готово: access VLAN 10 сохранена, Vlan10 получил 192.168.10.2/24 (admin up), running-config сохранена. Настоящая сетевая связность и ICMP здесь не проверяются.',
  nextScenarioId: 'cisco-two-switch-management-svi',
};
