import type { DeviceState, GoalPredicate, NetworkState, Scenario, ScenarioStep } from '../../cli-lab/engine/types';

import { augmentTopologyWithEndHosts } from './ciscoBridge';

// Eltex MES23xx/MES33xx 4.0.22 operating manual, §§ 5.5, 5.7.2, 5.10.1 and 5.10.2.
// https://api.prod.eltex-co.ru/storage/upload_center/files/35/MES_Series_user_manual_4.0.22_en.pdf
const DEVICE = 'sw1';
const UPLINK = 'GigabitEthernet1/0/1';
const SELECT_UPLINK = 'interface gigabitethernet 1/0/1';
const INSPECT_UPLINK = 'show interfaces switchport gigabitethernet 1/0/1';

const TRUNK_PILOT_ID = 'cisco-trunk-basic-eltex';
const TWO_SWITCH_CISCO_ID = 'cisco-two-switch-vlan10';
const THREE_SWITCH_CISCO_ID = 'cisco-three-switch-l2-diagnostics';
const SELECTIVE_CISCO_ID = 'cisco-two-switch-vlan-selective-diagnostics';
const TWO_SWITCH_TRUNK = 'GigabitEthernet1/0/24';

/** Present tagged membership to the shared grader without changing the device or its configuration. */
export function projectEltexPilotGoalState(scenario: Scenario, state: NetworkState): NetworkState {
  if (scenario.vendor !== 'eltex-mes' || scenario.id !== TRUNK_PILOT_ID) return state;
  const device = state.devices[DEVICE];
  const port = device?.interfaces[UPLINK];
  const switchport = port?.switchport;
  const allowed = switchport?.trunkAllowed;
  const nativeVlan = switchport?.nativeVlan ?? 1;
  if (!device || !port || !switchport || !allowed?.includes(nativeVlan)) return state;
  return {
    ...state,
    devices: {
      ...state.devices,
      [DEVICE]: {
        ...device,
        interfaces: {
          ...device.interfaces,
          [UPLINK]: {
            ...port,
            switchport: { ...switchport, trunkAllowed: allowed.filter((id) => id !== nativeVlan) },
          },
        },
      },
    },
  };
}

export const ELTEX_TRUNK_DRILL_HINTS: readonly [string, string] = [
  'На MES1 сопоставьте таблицу VLAN с состоянием аплинка gi1/0/1. Новый сегмент не должен вытеснить уже работающий.',
  'VLAN 10 и 20 должны существовать. На gi1/0/1 проверьте режим trunk, список тегированных VLAN 10 и 20 и административное состояние порта.',
];

export function getEltexDrillHints(id: string): readonly [string, string] | undefined {
  if (id === 'cisco-trunk-basic') return ELTEX_TRUNK_DRILL_HINTS;
  if (id === THREE_SWITCH_CISCO_ID) return [
    'Проследите путь MES1 → MES2 → MES3. Сравните состояние портов и таблицы VLAN на каждом узле.',
    'Недостаточно указать VLAN в списке тегов: она должна существовать на каждом коммутаторе пути. После ремонта сохраните изменения.',
  ];
  return undefined;
}

type EltexExercise = 'modes' | 'access' | 'trunk';

function initialState(exercise: EltexExercise): NetworkState {
  const vlans: DeviceState['vlans'] = { 1: { id: 1, name: 'default', active: true } };
  if (exercise === 'trunk') vlans[10] = { id: 10, name: 'VLAN0010', active: true };
  return {
    activeDeviceId: DEVICE,
    links: [],
    devices: {
      [DEVICE]: {
        id: DEVICE,
        hostname: 'MES1',
        vendor: 'eltex-mes',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        interfaces: {
          [UPLINK]: {
            name: UPLINK, adminUp: false, operUp: false,
            // The seeded list represents tagged VLANs, independent of the native VLAN.
            switchport: exercise === 'trunk' ? { mode: 'unset', trunkAllowed: [10] } : { mode: 'unset' },
          },
          ...(exercise === 'modes' ? {} : {
            'GigabitEthernet1/0/2': {
              name: 'GigabitEthernet1/0/2', adminUp: false, operUp: false, switchport: { mode: 'unset' },
            },
          }),
        },
        vlans,
        routes: [],
      },
    },
  };
}

function beginSteps(): ScenarioStep[] {
  return [
    {
      id: 'mes-enable',
      instruction: 'Перейдите в привилегированный режим MES1#.',
      hint: 'enable',
      accept: [{ type: 'privilege', device: DEVICE, min: 15 }],
    },
    {
      id: 'mes-configure',
      instruction: 'Откройте глобальную конфигурацию.',
      hint: 'configure',
      accept: [{ type: 'mode', device: DEVICE, modes: ['config', 'config-if', 'config-vlan'] }],
    },
  ];
}

function modesScenario(): Pick<Scenario, 'title' | 'brief' | 'description' | 'initialState' | 'steps' | 'goals' | 'examGoalLabels' | 'successMessage'> {
  const name: GoalPredicate = { type: 'hostname', device: DEVICE, hostname: 'NETOPS' };
  const saved: GoalPredicate = { type: 'config.saved', device: DEVICE };
  return {
    title: '1.1 · Режимы Eltex MES и сохранение',
    brief: 'Назовите коммутатор NETOPS и сохраните текущую конфигурацию в загрузочную.',
    description: 'На MES1 научитесь отличать привилегированный режим, глобальную конфигурацию и настройку порта gi1/0/1. Измените имя на NETOPS и сохраните конфигурацию, которая используется при загрузке.',
    initialState: initialState('modes'),
    steps: [
      ...beginSteps(),
      {
        id: 'mes-select-port',
        instruction: 'Выберите gi1/0/1 и найдите в приглашении (config-if)#.',
        hint: SELECT_UPLINK,
        accept: [{ type: 'mode', device: DEVICE, modes: ['config-if'] }],
      },
      {
        id: 'mes-leave-port',
        instruction: 'Вернитесь из настроек порта ровно на один уровень, в глобальную конфигурацию.',
        hint: 'exit',
        accept: [{ type: 'mode', device: DEVICE, modes: ['config'] }],
      },
      {
        id: 'mes-name',
        instruction: 'Назовите коммутатор NETOPS, затем вернитесь к приглашению NETOPS#.',
        hint: 'hostname NETOPS → exit',
        accept: [name, { type: 'mode', device: DEVICE, modes: ['privileged'] }],
      },
      {
        id: 'mes-save',
        instruction: 'Запишите текущую конфигурацию в загрузочную.',
        explanation: 'Если появится запрос на подтверждение записи, ответьте Y.',
        hint: 'copy running-config startup-config',
        accept: [saved],
      },
    ],
    goals: [name, saved],
    examGoalLabels: ['Коммутатор назван NETOPS', 'Текущая конфигурация записана в загрузочную'],
    successMessage: 'Имя NETOPS задано. Текущая конфигурация записана в загрузочную.',
  };
}

function accessScenario(): ReturnType<typeof modesScenario> {
  const vlan: GoalPredicate = { type: 'vlan.exists', device: DEVICE, vlanId: 10, name: 'Users' };
  const access: GoalPredicate = { type: 'if.switchportMode', device: DEVICE, ifName: UPLINK, mode: 'access' };
  const membership: GoalPredicate = { type: 'if.accessVlan', device: DEVICE, ifName: UPLINK, vlanId: 10 };
  const up: GoalPredicate = { type: 'if.admin', device: DEVICE, ifName: UPLINK, up: true };
  return {
    title: '2.1 · Access VLAN на Eltex MES',
    brief: 'Создайте VLAN 10 с именем Users. Настройте gi1/0/1 как access-порт VLAN 10 и административно включите его.',
    description: 'Подготовьте порт gi1/0/1 коммутатора MES1 для подключения конечного устройства к сети Users. Нужна VLAN 10; порт должен переносить её нетегированные кадры. Административное включение не гарантирует, что физическое соединение уже поднялось.',
    initialState: initialState('access'),
    steps: [
      ...beginSteps(),
      {
        id: 'mes-access-create-vlan',
        instruction: 'Создайте VLAN 10 в базе VLAN, задайте имя Users в настройках VLAN 10 и вернитесь в глобальную конфигурацию.',
        hint: 'vlan database → vlan 10 → exit → interface vlan 10 → name Users → exit',
        accept: [vlan, { type: 'mode', device: DEVICE, modes: ['config'] }],
      },
      {
        id: 'mes-access-mode',
        instruction: 'Выберите gi1/0/1 и назначьте режим access.',
        hint: SELECT_UPLINK + ' → switchport mode access',
        accept: [access],
      },
      {
        id: 'mes-access-membership',
        instruction: 'Назначьте VLAN 10, включите порт и проверьте его параметры из привилегированного режима.',
        hint: 'switchport access vlan 10 → no shutdown',
        explanation: 'После выхода в привилегированный режим посмотрите параметры порта: ' + INSPECT_UPLINK + '.',
        accept: [membership, up],
      },
    ],
    goals: [vlan, access, membership, up],
    examGoalLabels: ['VLAN 10 Users существует', 'gi1/0/1 настроен как access-порт', 'gi1/0/1 назначен в VLAN 10', 'gi1/0/1 административно включён'],
    successMessage: 'VLAN 10 Users создана, gi1/0/1 настроен как access-порт VLAN 10 и административно включён.',
  };
}

function trunkScenario(): ReturnType<typeof modesScenario> {
  const oldVlan: GoalPredicate = { type: 'vlan.exists', device: DEVICE, vlanId: 10 };
  const newVlan: GoalPredicate = { type: 'vlan.exists', device: DEVICE, vlanId: 20 };
  const trunk: GoalPredicate = { type: 'if.switchportMode', device: DEVICE, ifName: UPLINK, mode: 'trunk' };
  const allowed: GoalPredicate = { type: 'if.trunkAllowed', device: DEVICE, ifName: UPLINK, vlans: [10, 20] };
  const up: GoalPredicate = { type: 'if.admin', device: DEVICE, ifName: UPLINK, up: true };
  return {
    title: '2.2 · Trunk 802.1Q на Eltex MES',
    brief: 'На gi1/0/1 сохраните VLAN 10 и добавьте VLAN 20 в список тегированных VLAN. Порт должен работать в режиме trunk и быть административно включён.',
    description: 'VLAN 10 уже создана и есть в списке тегированных VLAN порта gi1/0/1 на MES1. Подготовьте аплинк для нового сегмента: на коммутаторе должны существовать обе VLAN, а на порту в режиме trunk должны остаться только тегированные VLAN 10 и 20. Native VLAN не учитывается как тегированная; ею не должна быть VLAN 10 или 20. Порт должен быть административно включён.',
    initialState: initialState('trunk'),
    steps: [
      ...beginSteps(),
      {
        id: 'mes-trunk-create-vlan',
        instruction: 'Создайте VLAN 20 в базе VLAN, не удаляя VLAN 10, затем вернитесь в глобальную конфигурацию.',
        hint: 'vlan database → vlan 20 → exit',
        accept: [oldVlan, newVlan, { type: 'mode', device: DEVICE, modes: ['config'] }],
      },
      {
        id: 'mes-trunk-mode',
        instruction: 'Выберите gi1/0/1 и настройте его как trunk.',
        hint: SELECT_UPLINK + ' → switchport mode trunk',
        accept: [trunk],
      },
      {
        id: 'mes-trunk-allow-and-up',
        instruction: 'Дополните список тегированных VLAN и включите аплинк.',
        explanation: 'В Eltex MES расширяйте список через add: VLAN 20 добавится, а VLAN 10 останется. Не переносите форму Cisco без подкоманды. После выхода в привилегированный режим проверьте параметры: ' + INSPECT_UPLINK + '.',
        hint: 'switchport trunk allowed vlan add 20 → no shutdown',
        accept: [allowed, up],
      },
    ],
    goals: [oldVlan, newVlan, trunk, allowed, up],
    examGoalLabels: ['VLAN 10 сохранена', 'VLAN 20 существует', 'gi1/0/1 настроен как trunk', 'На gi1/0/1 разрешены только тегированные VLAN 10 и 20', 'gi1/0/1 административно включён'],
    successMessage: 'gi1/0/1 административно включён и настроен как trunk для тегированных VLAN 10 и 20.',
  };
}

const ELTEX_PORT_BY_CISCO_PORT: Readonly<Record<string, string>> = {
  'FastEthernet0/1': UPLINK,
  'FastEthernet0/2': 'GigabitEthernet1/0/2',
  'FastEthernet0/23': 'GigabitEthernet1/0/23',
  'FastEthernet0/24': TWO_SWITCH_TRUNK,
};

/** Use the same host placement and wiring as the Cisco exercise, not a second diagram. */
function withCiscoPilotTopology(cisco: Scenario, mes: NetworkState): NetworkState {
  const reference = augmentTopologyWithEndHosts(cisco, structuredClone(cisco.initialState));
  const mapPort = (deviceId: string, port: string) =>
    mes.devices[deviceId]?.vendor === 'eltex-mes' ? ELTEX_PORT_BY_CISCO_PORT[port] ?? port : port;
  return {
    ...mes,
    devices: { ...reference.devices, ...mes.devices },
    links: reference.links.map((link) => ({
      ...link,
      aIf: mapPort(link.a, link.aIf),
      bIf: mapPort(link.b, link.bIf),
    })),
  };
}

function mesPort(port: string): string {
  return ELTEX_PORT_BY_CISCO_PORT[port] ?? port;
}

function projectMesPredicate(goal: GoalPredicate): GoalPredicate {
  if (goal.type === 'l2.vlanReachable') return { ...goal, fromIf: mesPort(goal.fromIf), toIf: mesPort(goal.toIf) };
  if (goal.type === 'if.trunkAllowed') return { ...goal, ifName: mesPort(goal.ifName), taggedOnly: true };
  if (goal.type === 'if.admin' || goal.type === 'if.accessVlan') return { ...goal, ifName: mesPort(goal.ifName) };
  return goal;
}

function projectMesState(cisco: Scenario): NetworkState {
  const state = structuredClone(cisco.initialState);
  for (const device of Object.values(state.devices)) {
    if (device.vendor !== 'cisco-ios') continue;
    device.vendor = 'eltex-mes';
    device.hostname = device.hostname.replace(/^SW(\d+)$/, 'MES$1');
    device.interfaces = Object.fromEntries(Object.entries(device.interfaces).map(([port, iface]) => {
      iface.name = mesPort(port);
      if (iface.switchport?.mode === 'trunk' && iface.switchport.trunkAllowed) {
        const native = iface.switchport.nativeVlan ?? 1;
        iface.switchport.trunkAllowed = [...new Set([native, ...iface.switchport.trunkAllowed])].sort((a, b) => a - b);
      }
      return [iface.name, iface];
    }));
  }
  return state;
}

function twoSwitchScenario(cisco: Scenario): ReturnType<typeof modesScenario> {
  const steps = (cisco.steps ?? []).map((step): ScenarioStep => {
    const host = step.id.endsWith('sw1') || step.id.startsWith('sw1') ? 'MES1' : 'MES2';
    const access = step.id.endsWith('-access');
    const save = step.id.startsWith('save-');
    return {
      id: step.id,
      accept: step.accept.map(projectMesPredicate),
      instruction: save ? `Сохраните конфигурацию ${host} в загрузочную.` : access
        ? `На ${host} создайте VLAN 10 и включите порт ПК в эту VLAN.`
        : `На ${host} включите межкоммутаторный порт и оставьте на транке только VLAN 10 с тегом.`,
      explanation: save ? 'Сохранение нужно выполнить отдельно на каждом коммутаторе.' : access
        ? 'Сначала создайте VLAN, затем назначьте её порту компьютера как нетегированную.'
        : 'Native VLAN 1 остаётся нетегированной. Рабочая VLAN 10 должна проходить с тегом на обоих концах.',
      hint: save ? `На ${host}: вернитесь к приглашению # → copy running-config startup-config → Y` : access
        ? `На ${host}: enable → configure → vlan database → vlan 10 → exit → interface gi1/0/1 → switchport mode access → switchport access vlan 10 → no shutdown`
        : `На ${host}: exit из настроек порта → interface gi1/0/24 → switchport mode trunk → switchport trunk allowed vlan add 10 → no shutdown`,
    };
  });
  return {
    title: '2.3 · Два коммутатора Eltex MES · VLAN 10',
    brief: 'Свяжите ПК через два Eltex MES в VLAN 10. Настройте access-порты ПК и транк между коммутаторами. Сохраните настройки на обоих.',
    description: 'MES1 и MES2 соединены портами gi1/0/24. ПК подключены к gi1/0/1 на своих коммутаторах. VLAN 10 должна быть единственной тегированной VLAN на транке; native VLAN 1 остаётся нетегированной. После настройки проверьте связь между ПК и сохраните конфигурацию на обоих коммутаторах.',
    initialState: projectMesState(cisco),
    steps, goals: cisco.goals.map(projectMesPredicate),
    examGoalLabels: ['На транке MES1 тегирована только VLAN 10', 'На транке MES2 тегирована только VLAN 10',
      'Сквозной путь VLAN 10 работает', 'Настройки MES1 сохранены', 'Настройки MES2 сохранены'],
    successMessage: 'Сквозной путь VLAN 10 подтверждён, конфигурации обоих MES сохранены. Проверьте связь командой ping с ПК1.',
  };
}

function selectiveTrunkScenario(cisco: Scenario): ReturnType<typeof modesScenario> & Partial<Scenario> {
  return {
    title: '2.4 · Два Eltex MES · частичная потеря связи',
    brief: 'Восстановите путь VLAN 20 и сохраните рабочую связь в VLAN 10. Запишите исправленную конфигурацию на изменённом коммутаторе.',
    description: 'MES1 и MES2 соединены портами gi1/0/24. На каждом MES ПК VLAN 10 подключён к gi1/0/1, ПК VLAN 20 — к gi1/0/2. Обе пары находятся каждая в своей подсети. Линк поднят, но связь в VLAN 20 пропала. Сравните состояние портов, таблицу VLAN и списки разрешённых VLAN на обоих концах транка. После ремонта проверьте обе пары и сохраните изменение.',
    initialState: projectMesState(cisco),
    diagnostic: true,
    publicGoalLabels: [...(cisco.publicGoalLabels ?? [])],
    examGoalLabels: [...(cisco.publicGoalLabels ?? [])],
    goals: cisco.goals.map(projectMesPredicate),
    steps: (cisco.steps ?? []).map((step): ScenarioStep => ({
      ...step,
      accept: step.accept.map(projectMesPredicate),
      hint: step.id === 'save'
        ? 'Вернитесь к приглашению # → copy running-config startup-config → Y.'
        : 'На обоих MES: enable → show interfaces status → show vlan → show interfaces switchport gi1/0/24. Сопоставьте списки тегированных VLAN; для добавления используйте switchport trunk allowed vlan add <id>.',
    })),
    successMessage: 'L2-пути VLAN 10 и VLAN 20 работают; исправление сохранено. Проверьте обе пары ПК командой ping.',
  };
}

function threeSwitchScenario(cisco: Scenario): ReturnType<typeof modesScenario> & Partial<Scenario> {
  return {
    title: '2.5 · Три Eltex MES · нет связи',
    brief: 'Восстановите сквозной путь VLAN 10 между крайними коммутаторами и сохраните исправление там, где оно внесено.',
    description: 'MES1 gi1/0/24 соединён с MES2 gi1/0/23, а MES2 gi1/0/24 — с MES3 gi1/0/23. ПК подключены к gi1/0/1 крайних коммутаторов. После частичного восстановления из резервной копии связь между ПК пропала. Выясните, что изменилось, проверьте сквозной путь и сохраните исправление.',
    initialState: projectMesState(cisco),
    diagnostic: true,
    publicGoalLabels: [...(cisco.publicGoalLabels ?? [])],
    examGoalLabels: [...(cisco.publicGoalLabels ?? [])],
    goals: cisco.goals.map(projectMesPredicate),
    steps: (cisco.steps ?? []).map((step): ScenarioStep => ({
      ...step,
      accept: step.accept.map(projectMesPredicate),
      instruction: step.id === 'investigate-and-fix'
        ? 'Сравните состояние линков, таблицу VLAN и настройки транков на MES1, MES2 и MES3. Устраните подтверждённую причину.'
        : step.instruction,
      hint: step.id === 'save-repair'
        ? 'На устройстве с изменениями вернитесь к приглашению # → copy running-config startup-config → Y.'
        : 'На каждом MES: enable → show interfaces status → show vlan → show interfaces switchport. Сверьте, что VLAN существует на всех узлах пути, а не только указана в настройках порта. Для работы с VLAN используется режим vlan database.',
    })),
    successMessage: 'Сквозной L2-путь VLAN 10 восстановлен, исправление сохранено. Проверьте связь командой ping с PC1.',
  };
}

export function getEltexPilotScenario(cisco: Scenario): Scenario | undefined {
  if (cisco.vendor !== 'cisco-ios' || cisco.mixedConsole) return undefined;
  let exercise: ReturnType<typeof modesScenario> & Partial<Scenario>;
  switch (cisco.id) {
    case 'cisco-ios-modes-basic': exercise = modesScenario(); break;
    case 'cisco-vlan-access-basic': exercise = accessScenario(); break;
    case 'cisco-trunk-basic': exercise = trunkScenario(); break;
    case THREE_SWITCH_CISCO_ID: exercise = threeSwitchScenario(cisco); break;
    case SELECTIVE_CISCO_ID: exercise = selectiveTrunkScenario(cisco); break;
    case TWO_SWITCH_CISCO_ID: exercise = twoSwitchScenario(cisco); break;
    default: return undefined;
  }
  return {
    ...exercise,
    initialState: withCiscoPilotTopology(cisco, exercise.initialState),
    id: `${cisco.id}-eltex`,
    vendor: 'eltex-mes',
    concepts: cisco.concepts.map((concept) => concept === 'cisco-ios-modes' ? 'eltex-mes-modes' : concept),
    difficulty: cisco.difficulty,
    modesAllowed: [...cisco.modesAllowed],
  };
}
