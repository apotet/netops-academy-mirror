import { NetworkState, Scenario } from '../engine/types';

function buildInitialState(): NetworkState {
  return {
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
            adminUp: false,
            operUp: false,
            switchport: { mode: 'unset', trunkAllowed: [10] },
          },
          'FastEthernet0/2': {
            name: 'FastEthernet0/2',
            adminUp: false,
            operUp: false,
            switchport: { mode: 'unset' },
          },
        },
        vlans: {
          1: { id: 1, name: 'default', active: true },
          10: { id: 10, name: 'VLAN0010', active: true },
        },
        routes: [],
      },
    },
  };
}

export const ciscoTrunkScenario: Scenario = {
  id: 'cisco-trunk-basic',
  title: 'Trunk 802.1Q',
  description:
    'VLAN 10 уже создана. На выключенном FastEthernet0/1 заранее задан список для будущего trunk с VLAN 10. Создайте VLAN 20, переведите порт в trunk, добавьте VLAN 20 командой switchport trunk allowed vlan add 20 и выполните no shutdown. После перевода в trunk проверьте список командой show interfaces trunk.',
  vendor: 'cisco-ios',
  concepts: ['vlan', 'trunk', '802.1q', 'cisco-ios-modes'],
  difficulty: 2,
  modesAllowed: ['learn', 'drill', 'task'],
  initialState: buildInitialState(),
  steps: [
    {
      id: 's1',
      instruction: 'enable → configure terminal',
      explanation: 'Конфигурация VLAN и портов — из global config.',
      hint: 'enable → conf t',
      accept: [{ type: 'mode', device: 'sw1', modes: ['config', 'config-if', 'config-vlan'] }],
    },
    {
      id: 's2',
      instruction: 'Создайте VLAN 20. VLAN 10 уже существует.',
      explanation: 'Trunk несёт несколько VLAN; они должны существовать на коммутаторе.',
      hint: 'vlan 20 → exit',
      accept: [
        { type: 'vlan.exists', device: 'sw1', vlanId: 20 },
      ],
    },
    {
      id: 's3',
      instruction: 'Fa0/1: switchport mode trunk',
      explanation: 'Trunk-порт тегирует кадры 802.1Q (кроме native VLAN).',
      hint: 'interface FastEthernet0/1 → switchport mode trunk',
      accept: [
        { type: 'if.switchportMode', device: 'sw1', ifName: 'FastEthernet0/1', mode: 'trunk' },
      ],
    },
    {
      id: 's4',
      instruction: 'Добавьте VLAN 20 на транк через add, сохранив VLAN 10. Выполните no shutdown и проверьте список командой show interfaces trunk.',
      explanation: 'Прямое задание списка перезаписывает его и может убрать VLAN управления. Для добавления на рабочем транке используйте add.',
      hint: 'switchport trunk allowed vlan add 20 → no shutdown → do show interfaces trunk',
      accept: [
        { type: 'if.trunkAllowed', device: 'sw1', ifName: 'FastEthernet0/1', vlans: [10, 20] },
        { type: 'if.admin', device: 'sw1', ifName: 'FastEthernet0/1', up: true },
      ],
    },
  ],
  goals: [
    { type: 'vlan.exists', device: 'sw1', vlanId: 10 },
    { type: 'vlan.exists', device: 'sw1', vlanId: 20 },
    { type: 'if.switchportMode', device: 'sw1', ifName: 'FastEthernet0/1', mode: 'trunk' },
    { type: 'if.trunkAllowed', device: 'sw1', ifName: 'FastEthernet0/1', vlans: [10, 20] },
    { type: 'if.admin', device: 'sw1', ifName: 'FastEthernet0/1', up: true },
  ],
  successMessage:
    'Готово: VLAN 10/20, Fa0/1 trunk, allowed 10,20, порт admin up. Trunk настроен; его operational-состояние проверьте через show interfaces trunk.',
};
