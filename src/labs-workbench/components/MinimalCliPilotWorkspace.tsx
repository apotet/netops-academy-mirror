import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Eraser,
  FileDiff,
  FolderKanban,
  Lightbulb,
  Maximize2,
  Minimize2,
  Network,
  Radio,
  RotateCcw,
  Terminal as TerminalIcon,
  X,
} from 'lucide-react';
import type { DeviceState, GoalPredicate, NetworkState, Scenario, VendorId } from '../../cli-lab/engine/types';
import { describeGoalCriterion, evaluatePredicate } from '../../cli-lab/engine/GoalEvaluator';
import { studyCommandCatalog } from '../../cli-lab/studyCommandCatalog';
import { formatEltexRunningConfig } from '../../cli-lab/vendors/eltex-mes';
import { getDeviceRunningConfig, type PacketPathTrace } from '../engines/ciscoBridge';
import type { DynamicCommandHint } from '../engines/ciscoDynamicHints';
import { TopologyCanvas, type TopologyOverlayMode } from './TopologyCanvas';
import { drillBrief } from './DrillGuidance';
import { DRILL_PILOT_HINTS } from './drillPilotHints';
import type { TrainingMode } from './TrainingModeSystem';

export interface PilotTerminalLine {
  readonly id: number;
  readonly prompt?: string;
  readonly command?: string;
  readonly text: string;
  readonly kind:
    | 'cmd'
    | 'output'
    | 'error'
    | 'info'
    | 'syslog-err'
    | 'syslog-warn'
    | 'syslog-info'
    | 'syslog-debug';
}

export interface PilotGoalItem {
  readonly id: string;
  readonly label: string;
  readonly passed: boolean;
}

interface ConfigDiffLine {
  readonly type: 'ctx' | 'add' | 'del';
  readonly text: string;
}

interface DeviceConfigDiff {
  readonly deviceId: string;
  readonly hostname: string;
  readonly lines: readonly ConfigDiffLine[];
  readonly addedCount: number;
  readonly removedCount: number;
}

interface NonLinearStageSpec {
  readonly id: string;
  readonly shortTitle: string;
  readonly title: string;
  readonly deviceId: string;
  readonly deviceLabel: string;
  readonly predicates: readonly GoalPredicate[];
  readonly hints: readonly [string, string, string];
  readonly fallbackStepId?: string;
}

const ROAS_STAGES: readonly NonLinearStageSpec[] = [
  {
    id: 'stage-r1-phys',
    shortTitle: 'R1 · Gi0/0',
    title: 'Поднять родительский порт Gi0/0 на R1',
    deviceId: 'r1',
    deviceLabel: 'R1',
    predicates: [{ type: 'if.admin', device: 'r1', ifName: 'GigabitEthernet0/0', up: true }],
    hints: [
      'Физический порт маршрутизатора R1 к коммутатору сейчас выключен. Без него сабинтерфейсы не поднимутся — причём включить его можно как в самом начале, так и после создания сабинтерфейсов.',
      'На устройстве R1 нужен интерфейс GigabitEthernet0/0 в состоянии административно UP, без собственного IP-адреса (адреса будут на подынтерфейсах). Проверить: состояние интерфейсов.',
      'conf t → int gi0/0 → no shutdown → exit',
    ],
  },
  {
    id: 'stage-r1-v10',
    shortTitle: 'R1 · VLAN 10',
    title: 'Шлюз VLAN 10 на R1 (Gi0/0.10)',
    deviceId: 'r1',
    deviceLabel: 'R1',
    predicates: [
      { type: 'if.dot1q', device: 'r1', ifName: 'GigabitEthernet0/0.10', vlanId: 10 },
      { type: 'if.ipv4', device: 'r1', ifName: 'GigabitEthernet0/0.10', address: '10.10.10.1', prefix: 24 },
    ],
    hints: [
      'PC1 находится в VLAN 10 и отправляет трафик к другим сетям на свой шлюз. Маршрутизатор должен принимать тегированные кадры VLAN 10 на отдельном подынтерфейсе.',
      'На R1 создайте подынтерфейс GigabitEthernet0/0.10: сначала привяжите 802.1Q-тег 10, затем назначьте IP 10.10.10.1/24 (маска 255.255.255.0). Можно настраивать до или после VLAN 20.',
      'conf t → int gi0/0.10 → encapsulation dot1Q 10 → ip address 10.10.10.1 255.255.255.0 → exit',
    ],
  },
  {
    id: 'stage-r1-v20',
    shortTitle: 'R1 · VLAN 20',
    title: 'Шлюз VLAN 20 на R1 (Gi0/0.20)',
    deviceId: 'r1',
    deviceLabel: 'R1',
    predicates: [
      { type: 'if.dot1q', device: 'r1', ifName: 'GigabitEthernet0/0.20', vlanId: 20 },
      { type: 'if.ipv4', device: 'r1', ifName: 'GigabitEthernet0/0.20', address: '10.10.20.1', prefix: 24 },
    ],
    hints: [
      'PC2 находится в VLAN 20 и ждёт шлюз в своей подсети. Понадобится второй 802.1Q-подынтерфейс на том же физическом линке R1.',
      'На R1 создайте подынтерфейс GigabitEthernet0/0.20 с 802.1Q-тегом 20 и адресом 10.10.20.1/24 (маска 255.255.255.0).',
      'conf t → int gi0/0.20 → encapsulation dot1Q 20 → ip address 10.10.20.1 255.255.255.0 → exit',
    ],
  },
  {
    id: 'stage-sw1-trunk',
    shortTitle: 'SW1 · Trunk',
    title: 'Транк Fa0/24 на SW1 для VLAN 10 и 20',
    deviceId: 'sw1',
    deviceLabel: 'SW1',
    predicates: [
      { type: 'if.trunkAllowed', device: 'sw1', ifName: 'FastEthernet0/24', vlans: [10, 20] },
      { type: 'if.admin', device: 'sw1', ifName: 'FastEthernet0/24', up: true },
    ],
    hints: [
      'Этот этап полностью независим — можно начать именно с SW1. Сейчас порт к R1 работает как access в VLAN 1 и не пропускает тегированный трафик двух VLAN.',
      'На SW1 переведите FastEthernet0/24 в режим 802.1Q trunk, разрешите именно VLAN 10 и 20 и убедитесь, что порт включён. Добавить VLAN можно списком сразу или по одной.',
      'conf t → int fa0/24 → switchport mode trunk → switchport trunk allowed vlan 10,20 → no shutdown (альтернатива: allowed vlan 10, затем allowed vlan add 20)',
    ],
  },
  {
    id: 'stage-verify-path',
    shortTitle: 'PC1 ↔ PC2',
    title: 'Сквозная связность PC1 ↔ PC2 через R1',
    deviceId: 'pc1',
    deviceLabel: 'PC1',
    predicates: [{ type: 'ipv4.hostReachable', fromHost: 'pc1', toHost: 'pc2', viaRouter: 'r1' }],
    hints: [
      'Когда обе стороны (R1 и SW1) настроены в любом порядке, проверьте прохождение пакетов между клиентами разных VLAN. При сбое схема покажет точную точку обрыва.',
      'Переключитесь на PC1 (Alt+3) и проверьте доступность адреса PC2 (10.10.20.12), либо наоборот с PC2 (Alt+4) до 10.10.10.11. Затем можно открыть «Схему» (Alt+M) и увидеть трассу.',
      'На PC1: ping 10.10.20.12  (или на PC2: ping 10.10.10.11)',
    ],
  },
];

type TopPanelTab = 'task' | 'stages' | 'hints' | 'diff' | 'commands' | null;

function inferPredicateDeviceId(p: GoalPredicate): string | undefined {
  const anyP = p as Record<string, unknown>;
  if (typeof anyP.device === 'string') return anyP.device;
  if (typeof anyP.fromDevice === 'string') return anyP.fromDevice;
  if (typeof anyP.fromHost === 'string') return anyP.fromHost;
  return undefined;
}

function buildShortStageTitle(
  stepInstruction: string,
  deviceHostname: string,
  index: number,
  multiDevice: boolean
): string {
  const cleaned = drillBrief(stepInstruction)
    .replace(/^(На|Для|Переключите консоль на|Выберите|Откройте)\s+[A-Za-z0-9_-]+[:,.\s]+/i, '')
    .trim();
  const words = cleaned.split(/\s+/).slice(0, 3).join(' ').replace(/[.,;:]+$/, '');
  if (multiDevice && deviceHostname) {
    const compact = words.length > 18 ? words.slice(0, 17).trim() + '…' : words;
    return `${deviceHostname} · ${compact || `Этап ${index + 1}`}`;
  }
  return words.length > 24 ? words.slice(0, 23).trim() + '…' : words || `Этап ${index + 1}`;
}

// Reviewed stage goals and conceptual hints for labs 2.1 and 2.2.
const CLI_STAGE_COPY: Readonly<Partial<Record<
  string,
  Readonly<Partial<Record<string, readonly [shortTitle: string, title: string, idea: string]>>>
>>> = {
  'cisco-vlan-access-basic': {
    's1': [
      'Привилегированный режим',
      'Войдите в привилегированный режим.',
      'Для начала настройки нужны повышенные права.',
    ],
    's2': [
      'Глобальная конфигурация',
      'Перейдите в режим глобальной конфигурации.',
      'Общие настройки меняются в отдельном режиме после повышения прав.',
    ],
    's3': [
      'VLAN 10 Users',
      'Создайте VLAN 10 и задайте ей имя Users.',
      'Сначала добавьте VLAN в таблицу коммутатора, затем задайте ей имя.',
    ],
    's4': [
      'Порт FastEthernet0/1',
      'Настройте FastEthernet0/1 как access-порт VLAN 10 и административно включите его.',
      'Проверьте отдельно принадлежность порта к VLAN и его административное состояние.',
    ],
  },
  'eltex-port-diagnostic': {
    'restore-port': ['Порт ПК1', 'Сравните состояние двух портов и восстановите порт ПК1.', 'Отличайте административное выключение от отсутствия физического линка.'],
    'verify-traffic': ['Проверка связности', 'Проверьте связь с ПК1 до ПК2 и изученные MAC на MES1.', 'Создайте трафик между ПК, затем сравните счётчики и MAC-таблицу с исходным состоянием.'],
  },
  'cisco-vlan-access-basic-eltex': {
    'mes-enable': [
      'Привилегированный режим',
      'Войдите в привилегированный режим.',
      'Для начала настройки нужны повышенные права.',
    ],
    'mes-configure': [
      'Глобальная конфигурация',
      'Перейдите в режим глобальной конфигурации.',
      'Общие настройки меняются в отдельном режиме после повышения прав.',
    ],
    'mes-access-create-vlan': [
      'VLAN 10 Users',
      'Создайте VLAN 10 с именем Users и вернитесь в глобальную конфигурацию.',
      'На Eltex создание VLAN и назначение имени выполняются в разных контекстах.',
    ],
    'mes-access-mode': [
      'Режим порта gi1/0/1',
      'Настройте gi1/0/1 как access-порт.',
      'Порт конечного устройства переносит кадры без тега.',
    ],
    'mes-access-membership': [
      'VLAN и состояние порта',
      'Назначьте порту VLAN 10, включите его и проверьте параметры из привилегированного режима.',
      'Проверьте отдельно принадлежность порта к VLAN и его административное состояние.',
    ],
  },
  'cisco-trunk-basic': {
    's1': [
      'Глобальная конфигурация',
      'Войдите в режим глобальной конфигурации.',
      'Настройки VLAN и портов меняются из режима конфигурации.',
    ],
    's2': [
      'VLAN 20',
      'Создайте VLAN 20. Не удаляйте существующую VLAN 10.',
      'Сначала добавьте новый сегмент в таблицу VLAN коммутатора.',
    ],
    's3': [
      'Режим порта Fa0/1',
      'Настройте FastEthernet0/1 как trunk-порт.',
      'Аплинк должен переносить кадры нескольких VLAN.',
    ],
    's4': [
      'Список VLAN и порт',
      'Оставьте на FastEthernet0/1 только VLAN 10 и 20 и административно включите порт.',
      'Добавьте VLAN 20 так, чтобы сохранить VLAN 10. Зачёт проверяет конфигурацию порта, а не физический линк.',
    ],
  },
  'cisco-trunk-basic-eltex': {
    'mes-enable': [
      'Привилегированный режим',
      'Войдите в привилегированный режим.',
      'Перед настройкой получите повышенные права.',
    ],
    'mes-configure': [
      'Глобальная конфигурация',
      'Перейдите в режим глобальной конфигурации.',
      'Настройка VLAN и портов начинается из общего режима конфигурации.',
    ],
    'mes-trunk-create-vlan': [
      'VLAN 20',
      'Создайте VLAN 20, сохраните VLAN 10 и вернитесь в глобальную конфигурацию.',
      'Список VLAN коммутатора и настройки порта меняются отдельно.',
    ],
    'mes-trunk-mode': [
      'Режим порта gi1/0/1',
      'Настройте gi1/0/1 как trunk-порт.',
      'Аплинк должен переносить тегированные кадры нескольких VLAN.',
    ],
    'mes-trunk-allow-and-up': [
      'Список VLAN и порт',
      'Оставьте на gi1/0/1 только тегированные VLAN 10 и 20 и административно включите порт.',
      'Сохраните VLAN 10 при добавлении VLAN 20. Административное состояние не гарантирует физический линк.',
    ],
  },
};

function buildUniversalStages(
  scenario: Scenario,
  devices: readonly DeviceState[],
  vendorDrillHints?: readonly [string, string]
): readonly NonLinearStageSpec[] {
  if (scenario.id === 'l3-router-on-a-stick') return ROAS_STAGES;
  const rawSteps = scenario.steps ?? [];
  if (!rawSteps.length) return [];

  const scenarioHints = vendorDrillHints ?? DRILL_PILOT_HINTS[scenario.id];
  const multiDevice = devices.length > 1;
  const fallbackDev = devices[0];

  return rawSteps.map((step, idx) => {
    let deviceId: string | undefined;
    for (const p of step.accept ?? []) {
      const id = inferPredicateDeviceId(p);
      if (id && scenario.initialState.devices[id]) {
        deviceId = id;
        break;
      }
    }
    if (!deviceId) {
      const matched = devices.find((d) =>
        step.instruction.toLowerCase().includes(d.hostname.toLowerCase())
      );
      deviceId = matched?.id ?? fallbackDev?.id ?? 'sw1';
    }
    const dev = scenario.initialState.devices[deviceId] ?? fallbackDev;
    const deviceLabel = dev?.hostname ?? deviceId.toUpperCase();

    const criteriaSummary = (step.accept ?? [])
      .map((p) => drillBrief(describeGoalCriterion(p, scenario.initialState)))
      .filter(Boolean)
      .join('; ');

    const level1 =
      (step.explanation && drillBrief(step.explanation)) ||
      (scenarioHints && idx === 0 ? scenarioHints[0] : '') ||
      drillBrief(step.instruction);

    const level2 =
      criteriaSummary ||
      (scenarioHints ? scenarioHints[1] : '') ||
      drillBrief(step.instruction);

    const level3 =
      step.hint?.trim() ||
      'Используйте контекстную справку ? и Tab в консоли для уточнения синтаксиса.';

    const copy = CLI_STAGE_COPY[scenario.id]?.[step.id];
    return {
      id: step.id || `step-${idx + 1}`,
      shortTitle: copy?.[0] ?? buildShortStageTitle(step.instruction, deviceLabel, idx, multiDevice),
      title: copy?.[1] ?? drillBrief(step.instruction),
      deviceId,
      deviceLabel,
      predicates: step.accept ?? [],
      hints: [copy?.[2] ?? level1, level2, level3],
      fallbackStepId: step.id,
    };
  });
}

function computeSimpleLineDiff(beforeText: string, afterText: string): readonly ConfigDiffLine[] {
  const a = beforeText.split('\n');
  const b = afterText.split('\n');
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const raw: ConfigDiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      raw.push({ type: 'ctx', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ type: 'del', text: a[i] });
      i++;
    } else {
      raw.push({ type: 'add', text: b[j] });
      j++;
    }
  }
  while (i < n) raw.push({ type: 'del', text: a[i++] });
  while (j < m) raw.push({ type: 'add', text: b[j++] });

  const changedIndices = new Set<number>();
  raw.forEach((line, idx) => {
    if (line.type !== 'ctx') {
      for (let k = Math.max(0, idx - 1); k <= Math.min(raw.length - 1, idx + 1); k++) {
        changedIndices.add(k);
      }
    }
  });
  if (changedIndices.size === 0) return [];
  return raw.filter((_, idx) => changedIndices.has(idx));
}

function getDeviceShortOsTag(dev: DeviceState): string | null {
  if (dev.vendor === 'linux-host') return null;
  switch (dev.vendor) {
    case 'eltex-mes': return 'MES';
    case 'huawei-vrp': return 'VRP';
    case 'h3c-comware': return 'CW';
    case 'mikrotik-ros': return 'ROS';
    case 'siemens-scalance': return 'SCAL';
    default:
      if (dev.platform === 'nx-os') return 'NX-OS';
      if (dev.platform === 'asa') return 'ASA';
      if (dev.platform === 'ftd') return 'FTD';
      if (dev.platform === 'wlc') return 'WLC';
      return 'IOS';
  }
}

function getDeviceFullOsLabel(dev?: DeviceState): string {
  if (!dev) return 'Cisco IOS';
  if (dev.vendor === 'linux-host') return 'Linux';
  switch (dev.vendor) {
    case 'eltex-mes': return 'Eltex MES';
    case 'huawei-vrp': return 'Huawei VRP';
    case 'h3c-comware': return 'H3C Comware';
    case 'mikrotik-ros': return 'MikroTik ROS';
    case 'siemens-scalance': return 'Siemens';
    default:
      if (dev.platform === 'nx-os') return 'Cisco NX-OS';
      if (dev.platform === 'asa') return 'Cisco ASA';
      if (dev.platform === 'ftd') return 'Cisco FTD';
      if (dev.platform === 'wlc') return 'Cisco WLC';
      return 'Cisco IOS';
  }
}

function shortIfName(name: string): string {
  return name
    .replace('GigabitEthernet', 'Gi')
    .replace('FastEthernet', 'Fa')
    .replace('Port-channel', 'Po')
    .replace('Loopback', 'Lo');
}

function summarizeDeviceForTopology(dev: DeviceState): string {
  const ifaces = Object.values(dev.interfaces);
  if (dev.vendor === 'linux-host') {
    const nic = ifaces[0];
    const ip = nic?.ipv4 ? `${nic.ipv4.address}/${nic.ipv4.prefix}` : 'без IP';
    const gw = dev.routes.find((r) => r.prefixLen === 0)?.nextHop;
    return `${dev.hostname} · ${nic?.name ?? 'eth0'} ${ip}${gw ? ` · gw ${gw}` : ''}`;
  }
  const parts = ifaces.slice(0, 6).map((ifc) => {
    const nm = shortIfName(ifc.name);
    if (!ifc.adminUp) return `${nm} down`;
    if (ifc.ipv4) {
      const tag = ifc.dot1qVlan ? ` (v${ifc.dot1qVlan})` : '';
      return `${nm}${tag} ${ifc.ipv4.address}/${ifc.ipv4.prefix}`;
    }
    if (ifc.switchport?.mode === 'trunk') {
      const vl = ifc.switchport.trunkAllowed?.length
        ? ifc.switchport.trunkAllowed.join(',')
        : 'all';
      return `${nm} trunk[${vl}]`;
    }
    if (ifc.switchport?.mode === 'access') {
      return `${nm} acc v${ifc.switchport.accessVlan ?? 1}`;
    }
    return `${nm} up`;
  });
  const more = ifaces.length > 6 ? ` (+${ifaces.length - 6})` : '';
  return `${dev.hostname} · ${parts.join(' · ')}${more}`;
}

export interface MinimalCliPilotWorkspaceProps {
  readonly scenario: Scenario;
  readonly isSandbox: boolean;
  readonly scenarioSelector: React.ReactNode;
  readonly trackCatalogPanel?: React.ReactNode;
  readonly trackCatalogLabel?: string;
  readonly vendorOptions?: readonly { readonly id: VendorId; readonly label: string }[];
  readonly selectedVendor?: VendorId;
  readonly onVendorChange?: (vendor: VendorId) => void;
  readonly brief: string;
  readonly description: string;
  readonly mode: TrainingMode;
  readonly onModeChange: (mode: TrainingMode) => void;
  readonly isFullscreen: boolean;
  readonly onToggleFullscreen: (next: boolean) => void;
  readonly isMobile: boolean;
  readonly resetIndex: number;
  readonly onReset: () => void;
  readonly initialState: NetworkState;
  readonly netState: NetworkState;
  readonly goalEvalState: NetworkState;
  readonly completedStepIds: readonly string[];
  readonly devices: readonly DeviceState[];
  readonly selectedNodeId: string;
  readonly isLinuxNode: boolean;
  readonly onSelectNode: (deviceId: string) => void;
  readonly currentPrompt: string;
  readonly lines: readonly PilotTerminalLine[];
  readonly input: string;
  readonly onInputChange: (val: string) => void;
  readonly onRunCommand: (raw: string) => void;
  readonly onInputKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  readonly onClearConsole: () => void;
  readonly onCiscoHelp: () => void;
  readonly onMobileTab: () => void;
  readonly onMobileUp: () => void;
  readonly onMobileDown: () => void;
  readonly inputRef: React.RefObject<HTMLInputElement | null>;
  readonly scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  readonly outputEndRef: React.RefObject<HTMLDivElement | null>;
  readonly goals: readonly PilotGoalItem[];
  readonly dynamicHint: DynamicCommandHint;
  readonly stepReference: readonly string[];
  readonly vendorDrillHints?: readonly [string, string];
  readonly activeTrace: PacketPathTrace | null;
  readonly showLiveLogsControl: boolean;
  readonly liveLogsEnabled: boolean;
  readonly onToggleLiveLogs: () => void;
  readonly terminalMonitorOn: boolean;
  readonly onToggleTerminalMonitor: () => void;
  readonly onToggleTopologyLink?: (linkIndex: number) => void;
  readonly onTopologyEdit?: (next: NetworkState, select?: string) => void;
  readonly onNextScenario?: () => void;
}

export const MinimalCliPilotWorkspace: React.FC<MinimalCliPilotWorkspaceProps> = ({
  scenario,
  isSandbox,
  scenarioSelector,
  trackCatalogPanel,
  trackCatalogLabel,
  vendorOptions,
  selectedVendor,
  onVendorChange,
  brief,
  description,
  mode,
  onModeChange,
  isFullscreen,
  onToggleFullscreen,
  isMobile,
  resetIndex,
  onReset,
  initialState,
  netState,
  goalEvalState,
  completedStepIds,
  devices,
  selectedNodeId,
  isLinuxNode,
  onSelectNode,
  currentPrompt,
  lines,
  input,
  onInputChange,
  onRunCommand,
  onInputKeyDown,
  onClearConsole,
  onCiscoHelp,
  onMobileTab,
  onMobileUp,
  onMobileDown,
  inputRef,
  scrollContainerRef,
  outputEndRef,
  goals,
  dynamicHint,
  stepReference,
  vendorDrillHints,
  activeTrace,
  showLiveLogsControl,
  liveLogsEnabled,
  onToggleLiveLogs,
  terminalMonitorOn,
  onToggleTerminalMonitor,
  onToggleTopologyLink,
  onTopologyEdit,
  onNextScenario,
}) => {
  const scenarioId = scenario.id;
  const scenarioTitle = scenario.title;
  const hasGoals = !isSandbox && goals.length > 0;
  const supportsStpOverlay = useMemo(
    () =>
      (scenario.concepts ?? []).some((c) => c.toLowerCase().includes('stp')) ||
      scenarioTitle.toLowerCase().includes('stp') ||
      scenarioTitle.toLowerCase().includes('spanning'),
    [scenario.concepts, scenarioTitle]
  );

  // Strictly 2 modes: Обучение & Отработка (no timed exam mode)
  const effectiveMode: 'learn' | 'drill' = mode === 'learn' ? 'learn' : 'drill';
  useEffect(() => {
    if (mode === 'exam') onModeChange('drill');
  }, [mode, onModeChange]);

  const [openTab, setOpenTab] = useState<TopPanelTab>('task');
  const [tracksOpen, setTracksOpen] = useState(false);
  const [taskVerbosity, setTaskVerbosity] = useState<'short' | 'detailed'>('short');
  const [hintLevelsByStage, setHintLevelsByStage] = useState<Record<string, number>>({});
  const [showReference, setShowReference] = useState(false);
  const [topologyOpen, setTopologyOpen] = useState(false);
  const [topologyLayer, setTopologyLayer] = useState<TopologyOverlayMode>('vlan');
  const [selectedLinkIndex, setSelectedLinkIndex] = useState<number | null>(null);
  const [goalPulse, setGoalPulse] = useState<string | null>(null);

  const stageSpecs = useMemo(
    () => (hasGoals ? buildUniversalStages(scenario, devices, vendorDrillHints) : []),
    [hasGoals, scenario, devices, vendorDrillHints]
  );

  const [selectedStageId, setSelectedStageId] = useState<string>(stageSpecs[0]?.id ?? '');

  // Keep selectedStageId valid when scenario switches
  useEffect(() => {
    setSelectedStageId(stageSpecs[0]?.id ?? '');
    setHintLevelsByStage({});
    setShowReference(false);
    setGoalPulse(null);
    setSelectedLinkIndex(null);
    setTracksOpen(false);
    setTopologyLayer(supportsStpOverlay ? 'stp' : 'vlan');
    if (!hasGoals && (openTab === 'stages' || openTab === 'hints')) {
      setOpenTab('task');
    }
  }, [scenarioId, resetIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  // Collapse top overlay on entering fullscreen so pure black console opens unobstructed
  const prevFsRef = useRef(isFullscreen);
  useEffect(() => {
    if (isFullscreen && !prevFsRef.current) {
      setOpenTab(null);
      setTracksOpen(false);
    }
    prevFsRef.current = isFullscreen;
  }, [isFullscreen]);

  // Auto-focus terminal input without scrolling the outer document (skip on mobile to avoid unwanted keyboard/scroll)
  useEffect(() => {
    if (isMobile || topologyOpen || tracksOpen) return;
    const id = window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(id);
  }, [isMobile, scenarioId, resetIndex, effectiveMode, isFullscreen, topologyOpen, tracksOpen, inputRef]);

  // Pin scrollback to bottom on new output, device switch, or fullscreen toggle
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines.length, selectedNodeId, isFullscreen, scrollContainerRef]);

  // Independent, non-linear stage evaluation directly against live goalEvalState!
  const stages = useMemo(
    () =>
      stageSpecs.map((stage) => {
        const passed =
          stage.predicates.length > 0
            ? stage.predicates.every((p) => evaluatePredicate(goalEvalState, p).passed)
            : Boolean(stage.fallbackStepId && completedStepIds.includes(stage.fallbackStepId));
        return { ...stage, passed };
      }),
    [stageSpecs, goalEvalState, completedStepIds]
  );

  const passedStagesCount = useMemo(() => stages.filter((s) => s.passed).length, [stages]);
  const passedGoalsCount = useMemo(() => goals.filter((g) => g.passed).length, [goals]);
  const allGoalsPassed = hasGoals && passedGoalsCount === goals.length;

  const activeStage = useMemo(
    () => stages.find((s) => s.id === selectedStageId) ?? stages[0],
    [selectedStageId, stages]
  );

  const maxHintLevel = effectiveMode === 'learn' ? 3 : 2;
  const activeHintLevel = activeStage
    ? Math.min(hintLevelsByStage[activeStage.id] ?? 0, maxHintLevel)
    : 0;

  // Auto-sync focused stage when user switches devices in console (only if current stage isn't already on that device)
  useEffect(() => {
    if (!stages.length) return;
    const current = stages.find((s) => s.id === selectedStageId);
    if (current && current.deviceId === selectedNodeId && !current.passed) return;
    const matchOnDevice = stages.find((s) => s.deviceId === selectedNodeId && !s.passed);
    if (matchOnDevice) setSelectedStageId(matchOnDevice.id);
  }, [selectedNodeId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Quiet live goal pulse toast when a stage or goal passes
  const prevPassedIdsRef = useRef<Set<string>>(new Set());
  const pulseKeyRef = useRef<string>('');
  useEffect(() => {
    const key = `${scenarioId}:${resetIndex}`;
    const items = stages.length > 0 ? stages : goals;
    const currentPassed = new Set(items.filter((s) => s.passed).map((s) => s.id));
    if (pulseKeyRef.current !== key) {
      pulseKeyRef.current = key;
      prevPassedIdsRef.current = currentPassed;
      return;
    }
    const newlyPassed = items.find((s) => s.passed && !prevPassedIdsRef.current.has(s.id));
    prevPassedIdsRef.current = currentPassed;
    if (!newlyPassed) return;
    const label = 'title' in newlyPassed ? newlyPassed.title : newlyPassed.label;
    setGoalPulse(
      allGoalsPassed
        ? `Сценарий выполнен (${passedGoalsCount}/${goals.length})`
        : `Выполнено: ${label}`
    );
    const timer = window.setTimeout(() => setGoalPulse(null), 3500);
    return () => window.clearTimeout(timer);
  }, [stages, goals, allGoalsPassed, passedGoalsCount, scenarioId, resetIndex]);

  const focusAfterTopologyClose = useRef(false);
  const closeTopologyToConsole = useCallback(() => {
    focusAfterTopologyClose.current = true;
    setTopologyOpen(false);
  }, []);

  React.useLayoutEffect(() => {
    if (topologyOpen || !focusAfterTopologyClose.current) return;
    focusAfterTopologyClose.current = false;
    inputRef.current?.focus({ preventScroll: isFullscreen });
  }, [topologyOpen, inputRef, isFullscreen]);

  // Body scroll lock in fullscreen or floating topology overlay
  useEffect(() => {
    if (!isFullscreen && !topologyOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isFullscreen, topologyOpen]);

  const closeTopPanel = useCallback(() => {
    setOpenTab(null);
    window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
  }, [inputRef]);

  const toggleTopTab = useCallback(
    (tab: Exclude<TopPanelTab, null>) => {
      setOpenTab((prev) => {
        const next = prev === tab ? null : tab;
        if (next === null) window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
        return next;
      });
    },
    [inputRef]
  );

  // Layered keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (topologyOpen) {
          e.preventDefault();
          closeTopologyToConsole();
          return;
        }
        if (tracksOpen) {
          e.preventDefault();
          setTracksOpen(false);
          window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
          return;
        }
        if (openTab === 'commands' || (isFullscreen && openTab !== null)) {
          e.preventDefault();
          closeTopPanel();
          return;
        }
        if (isFullscreen) {
          e.preventDefault();
          onToggleFullscreen(false);
          return;
        }
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const digit = Number(e.key);
        if (digit >= 1 && digit <= Math.min(9, devices.length)) {
          e.preventDefault();
          const target = devices[digit - 1];
          if (target) {
            onSelectNode(target.id);
            if (!topologyOpen) {
              window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
            }
          }
          return;
        }
        const lower = e.key.toLowerCase();
        if (lower === 'm' || lower === 'ь') {
          e.preventDefault();
          setTopologyOpen((v) => !v);
          return;
        }
        if (lower === 'f' || lower === 'а') {
          e.preventDefault();
          onToggleFullscreen(!isFullscreen);
          return;
        }
        if (lower === 't' || lower === 'е') {
          e.preventDefault();
          toggleTopTab('task');
          return;
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b' && hasGoals) {
        e.preventDefault();
        toggleTopTab('stages');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    closeTopPanel, closeTopologyToConsole,
    devices,
    hasGoals,
    inputRef,
    isFullscreen,
    onSelectNode,
    onToggleFullscreen,
    openTab,
    toggleTopTab,
    topologyOpen,
    tracksOpen,
  ]);

  // Live Config Diff vs initialState for Cisco IOS & Eltex MES devices
  const formatDevConfig = useCallback((dev: DeviceState) => {
    return dev.vendor === 'eltex-mes'
      ? formatEltexRunningConfig(dev)
      : getDeviceRunningConfig(dev);
  }, []);

  const initialConfigs = useMemo(() => {
    const map: Record<string, string> = {};
    for (const dev of Object.values(initialState.devices)) {
      if (dev.vendor !== 'linux-host') map[dev.id] = formatDevConfig(dev);
    }
    return map;
  }, [formatDevConfig, initialState]);

  const configDiffs = useMemo<readonly DeviceConfigDiff[]>(() => {
    const diffs: DeviceConfigDiff[] = [];
    for (const dev of Object.values(netState.devices)) {
      if (dev.vendor === 'linux-host') continue;
      const before = initialConfigs[dev.id] ?? '';
      const after = formatDevConfig(dev);
      if (before === after) continue;
      const diffLines = computeSimpleLineDiff(before, after);
      if (!diffLines.length) continue;
      diffs.push({
        deviceId: dev.id,
        hostname: dev.hostname,
        lines: diffLines,
        addedCount: diffLines.filter((l) => l.type === 'add').length,
        removedCount: diffLines.filter((l) => l.type === 'del').length,
      });
    }
    return diffs;
  }, [formatDevConfig, initialConfigs, netState]);

  const totalChangedLines = useMemo(
    () => configDiffs.reduce((sum, d) => sum + d.addedCount + d.removedCount, 0),
    [configDiffs]
  );

  // Fresh vs dimmed output contrast
  const lastCmdIndex = useMemo(() => {
    for (let i = lines.length - 1; i >= 0; i--) {
      if (lines[i].kind === 'cmd') return i;
    }
    return -1;
  }, [lines]);

  const traceDiagnostic = useMemo(() => {
    if (!activeTrace) return null;
    const blockedHop = activeTrace.hops.find((h) => h.status === 'blocked');
    const fromName = netState.devices[activeTrace.fromId]?.hostname ?? activeTrace.fromId;
    const toName = netState.devices[activeTrace.toId]?.hostname ?? activeTrace.toId;
    if (activeTrace.reachable) {
      const chain = [
        fromName,
        ...activeTrace.hops.map((h) => netState.devices[h.toId]?.hostname ?? h.toId),
      ].join(' → ');
      return {
        reachable: true,
        shortLabel: `Пакет: ${fromName} → ${toName} OK`,
        detail: `${chain} · ${activeTrace.summary}`,
      };
    }
    const dropNode = blockedHop
      ? netState.devices[blockedHop.toId]?.hostname ??
        netState.devices[blockedHop.fromId]?.hostname ??
        ''
      : '';
    return {
      reachable: false,
      shortLabel: dropNode ? `Обрыв на ${dropNode}` : 'Пакет не дошёл',
      detail: blockedHop?.note || activeTrace.summary,
    };
  }, [activeTrace, netState.devices]);

  const selectedDevice = netState.devices[selectedNodeId] ?? devices[0];
  const commandVendor = selectedDevice?.vendor;
  const canShowCommands = effectiveMode === 'learn' && !isLinuxNode &&
    (commandVendor === 'cisco-ios' || commandVendor === 'eltex-mes');
  const [commandQuery, setCommandQuery] = useState('');
  const catalog = useMemo(() => openTab === 'commands' && canShowCommands
    ? studyCommandCatalog(commandVendor) : [], [openTab, canShowCommands, commandVendor]);
  const commandQueryParts = commandQuery.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const visibleCommands = catalog.filter(entry => commandQueryParts.every(word =>
    `${entry.syntax} ${entry.explanation}`.toLocaleLowerCase().includes(word)));
  useEffect(() => {
    setCommandQuery('');
    if (!canShowCommands) setOpenTab(tab => tab === 'commands' ? null : tab);
  }, [canShowCommands, commandVendor, scenarioId]);

  const renderCommandButton = (className: string) => canShowCommands && (
    <button type="button" title="Справочник команд" aria-label="Справочник команд"
      aria-expanded={openTab === 'commands'} onClick={() => toggleTopTab('commands')} className={className}>
      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
      <span className="hidden lg:inline">Справочник команд</span>
    </button>
  );

  const handleTopologyClickDevice = useCallback(
    (deviceId: string) => {
      onSelectNode(deviceId);
    },
    [onSelectNode]
  );

  // Unified Collapsible Top Panel Body (works in normal mode AND pure-black fullscreen)
  const renderTopPanelBody = (darkOnly: boolean) => {
    if (openTab === null || (openTab === 'commands' && !canShowCommands)) return null;

    const surface = darkOnly
      ? 'bg-[#080808] text-[#ededed] border-b border-[#1c1c1c]'
      : 'bg-[#fcfaf4] dark:bg-[#0b0b0b] text-stone-900 dark:text-stone-100 border-b border-[#dfd8c8] dark:border-[#1f1f1f]';
    const muted = darkOnly ? 'text-[#8c8c8c]' : 'text-stone-600 dark:text-stone-400';
    const subtleBorder = darkOnly ? 'border-[#242424]' : 'border-[#dfd8c8] dark:border-[#242424]';
    const segBg = darkOnly
      ? 'bg-[#121212] border-[#222222]'
      : 'bg-[#ede7da] dark:bg-[#141414] border-[#dfd8c8] dark:border-[#242424]';
    const segActive = darkOnly
      ? 'bg-[#262626] text-white'
      : 'bg-[#fcfaf4] dark:bg-[#262626] text-stone-950 dark:text-white shadow-xs';
    const segIdle = darkOnly
      ? 'text-[#808080] hover:text-[#d4d4d4]'
      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200';
    const cardBtn = darkOnly
      ? 'border-[#242424] bg-[#101010] text-[#d4d4d4] hover:border-[#3a3a3a] hover:text-white'
      : 'border-[#dfd8c8] dark:border-[#242424] bg-[#f6f1e6] dark:bg-[#121212] text-stone-800 dark:text-stone-200 hover:border-[#bfb5a0] dark:hover:border-[#3a3a3a]';

    return (
      <div
        role="region"
        aria-label="Выплывающая панель контекста"
        className={`shrink-0 px-3.5 py-2.5 text-[13px] leading-snug max-h-[38vh] overflow-y-auto ${surface}`}
      >
        {/* TAB 1: ЗАДАНИЕ (Коротко / Подробно) */}
        {openTab === 'task' && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {description !== brief && (
                  <div
                    role="group"
                    aria-label="Детализация задания"
                    className={`inline-flex items-center p-0.5 rounded-md border ${segBg}`}
                  >
                    {(
                      [
                        ['short', 'Коротко'],
                        ['detailed', 'Подробно'],
                      ] as const
                    ).map(([v, label]) => (
                      <button
                        key={v}
                        type="button"
                        aria-pressed={taskVerbosity === v}
                        onClick={() => setTaskVerbosity(v)}
                        className={`px-2.5 py-0.5 text-[11.5px] font-medium rounded whitespace-nowrap transition-colors ${
                          taskVerbosity === v ? segActive : segIdle
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                {isSandbox && (
                  <span className={`text-[12px] ${muted}`}>
                    Свободная практика · откройте «Схему» для редактирования топологии
                  </span>
                )}
              </div>
              <div className={`flex flex-wrap items-center gap-2.5 text-[12px] ${muted}`}>
                {darkOnly && hasGoals && (
                  <>
                    <div
                      role="group"
                      aria-label="Режим в полном экране"
                      className={`inline-flex items-center p-0.5 rounded-md border ${segBg}`}
                    >
                      {(
                        [
                          ['learn', 'Обучение'],
                          ['drill', 'Отработка'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={effectiveMode === id}
                          onClick={() => onModeChange(id)}
                          className={`px-2 py-0.5 text-[11px] font-medium rounded whitespace-nowrap transition-colors ${
                            effectiveMode === id ? segActive : segIdle
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={onReset}
                      className="inline-flex items-center gap-1 text-[11.5px] hover:text-white whitespace-nowrap"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Сброс
                    </button>
                  </>
                )}
                {hasGoals && (
                  <span className="font-mono tabular-nums">
                    Цели: {passedGoalsCount}/{goals.length}
                  </span>
                )}
                {darkOnly && (
                  <button
                    type="button"
                    onClick={closeTopPanel}
                    className="inline-flex items-center gap-1 hover:underline underline-offset-4 whitespace-nowrap"
                  >
                    Скрыть
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <p className="max-w-4xl">
              {taskVerbosity === 'short' ? brief : description}
            </p>

            {hasGoals && (taskVerbosity === 'detailed' || description === brief) && (
              <ul
                className={`pt-2 border-t ${subtleBorder} grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5 text-[12px]`}
              >
                {goals.map((goal) => (
                  <li key={goal.id} className="flex items-start gap-2">
                    {goal.passed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    ) : (
                      <Circle
                        className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                          darkOnly ? 'text-[#3a3a3a]' : 'text-stone-300 dark:text-stone-600'
                        }`}
                      />
                    )}
                    <span className={goal.passed ? `${muted} line-through` : ''}>{goal.label}</span>
                  </li>
                ))}
              </ul>
            )}

            {allGoalsPassed && onNextScenario && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={onNextScenario}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    darkOnly
                      ? 'bg-white text-black hover:bg-[#e5e5e5]'
                      : 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-950'
                  }`}
                >
                  Следующий сценарий
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: ЭТАПЫ (Свободный нелинейный порядок!) */}
        {openTab === 'stages' && hasGoals && activeStage && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={`text-[12px] ${muted}`}>
                Можно выполнять этапы в любом удобном порядке — каждый проверяется по живому состоянию стенда.
              </span>
              {darkOnly && (
                <button
                  type="button"
                  onClick={closeTopPanel}
                  className={`inline-flex items-center gap-1 text-[12px] ${muted} hover:underline underline-offset-4 whitespace-nowrap`}
                >
                  Скрыть
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-2">
              {stages.map((stage, idx) => {
                const selected = stage.id === activeStage.id;
                return (
                  <button
                    key={stage.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setSelectedStageId(stage.id)}
                    className={`text-left px-3 py-2 rounded-md border transition-colors ${
                      selected
                        ? darkOnly
                          ? 'border-[#525252] bg-[#161616] text-white'
                          : 'border-stone-900 dark:border-[#525252] bg-[#efe9dc] dark:bg-[#191919] text-stone-950 dark:text-white'
                        : cardBtn
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 text-[11.5px] font-mono">
                      <span className="truncate font-semibold">
                        {idx + 1}. {stage.shortTitle}
                      </span>
                      {stage.passed ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      ) : (
                        <Circle
                          className={`w-3.5 h-3.5 shrink-0 ${
                            darkOnly ? 'text-[#3a3a3a]' : 'text-stone-400 dark:text-stone-600'
                          }`}
                        />
                      )}
                    </div>
                    <div
                      className={`mt-1 text-[11.5px] leading-snug line-clamp-2 ${
                        stage.passed ? `${muted} line-through` : muted
                      }`}
                    >
                      {stage.title}
                    </div>
                  </button>
                );
              })}
            </div>

            <div
              className={`pt-2 border-t ${subtleBorder} flex flex-wrap items-center justify-between gap-2 text-[12.5px]`}
            >
              <div className="min-w-0">
                <span className="font-medium">{activeStage.title}</span>
                {activeStage.passed && (
                  <span className="ml-2 text-emerald-500 text-[12px]">· Выполнено</span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {selectedNodeId !== activeStage.deviceId && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectNode(activeStage.deviceId);
                      window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors ${cardBtn}`}
                  >
                    Перейти на {activeStage.deviceLabel}
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setHintLevelsByStage((prev) => ({
                      ...prev,
                      [activeStage.id]: Math.max(prev[activeStage.id] ?? 0, 1),
                    }));
                    setOpenTab('hints');
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors ${cardBtn}`}
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  Подсказка по этапу
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: ПОЭТАПНЫЕ ПОДСКАЗКИ */}
        {openTab === 'hints' && hasGoals && activeStage && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {stages.map((stage, idx) => {
                  const selected = stage.id === activeStage.id;
                  return (
                    <button
                      key={stage.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setSelectedStageId(stage.id)}
                      className={`inline-flex items-center gap-1 px-2 py-1 text-[11.5px] font-mono rounded border whitespace-nowrap transition-colors ${
                        selected
                          ? darkOnly
                            ? 'border-[#525252] bg-[#1a1a1a] text-white'
                            : 'border-stone-900 dark:border-[#525252] bg-[#efe9dc] dark:bg-[#1a1a1a] text-stone-950 dark:text-white'
                          : cardBtn
                      }`}
                    >
                      <span>
                        {idx + 1}. {stage.shortTitle}
                      </span>
                      {stage.passed && <CheckCircle2 className="w-3 h-3 text-emerald-500" />}
                    </button>
                  );
                })}
              </div>

              {darkOnly && (
                <button
                  type="button"
                  onClick={closeTopPanel}
                  className={`inline-flex items-center gap-1 text-[12px] ${muted} hover:underline underline-offset-4 whitespace-nowrap`}
                >
                  Скрыть
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className={`pt-2 border-t ${subtleBorder} space-y-2.5`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[12.5px] font-medium">
                  {activeStage.title}
                  <span className={`ml-2 font-mono text-[11.5px] font-normal tabular-nums ${muted}`}>
                    уровень {activeHintLevel}/{maxHintLevel}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {activeHintLevel < maxHintLevel && (
                    <button
                      type="button"
                      onClick={() =>
                        setHintLevelsByStage((prev) => ({
                          ...prev,
                          [activeStage.id]: Math.min((prev[activeStage.id] ?? 0) + 1, maxHintLevel),
                        }))
                      }
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors ${cardBtn}`}
                    >
                      <Lightbulb className="w-3.5 h-3.5" />
                      {activeHintLevel === 0
                        ? `Показать идею (1/${maxHintLevel})`
                        : activeHintLevel === 1
                        ? `Показать параметры (2/${maxHintLevel})`
                        : 'Показать команды (3/3)'}
                    </button>
                  )}
                  {activeHintLevel > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setHintLevelsByStage((prev) => ({ ...prev, [activeStage.id]: 0 }))
                      }
                      className={`text-[11.5px] ${muted} hover:underline underline-offset-4`}
                    >
                      Свернуть
                    </button>
                  )}
                </div>
              </div>

              {activeHintLevel === 0 ? (
                <p className={`text-[12.5px] ${muted}`}>
                  Подсказки для этапа «{activeStage.shortTitle}» скрыты. Нажмите кнопку выше, чтобы открыть 1-й уровень (идея без команд)
                  {effectiveMode === 'learn'
                    ? ', затем параметры и при желании команды.'
                    : ' — в режиме «Отработка» синтаксис команд скрыт до выполнения.'}
                </p>
              ) : (
                <div className="space-y-2 max-w-4xl">
                  <div className="text-[12.5px]">
                    <span className={`font-mono text-[11px] mr-2 ${muted}`}>1 · Идея</span>
                    <span>{activeStage.hints[0]}</span>
                  </div>
                  {activeHintLevel >= 2 && (
                    <div className={`text-[12.5px] pt-1.5 border-t ${subtleBorder}`}>
                      <span className={`font-mono text-[11px] mr-2 ${muted}`}>2 · Параметры</span>
                      <span>{activeStage.hints[1]}</span>
                    </div>
                  )}
                  {effectiveMode === 'learn' && activeHintLevel >= 3 && (
                    <div className={`text-[12.5px] pt-1.5 border-t ${subtleBorder}`}>
                      <div className={`font-mono text-[11px] mb-1 ${muted}`}>
                        3 · Команды (пример)
                      </div>
                      <code
                        className={`block px-2.5 py-1.5 rounded font-mono text-[12px] break-words ${
                          darkOnly
                            ? 'bg-[#000000] border border-[#242424] text-[#ededed]'
                            : 'bg-[#0a0a0a] text-[#ededed]'
                        }`}
                      >
                        {activeStage.hints[2] || dynamicHint.nextCommand}
                      </code>
                    </div>
                  )}
                </div>
              )}

              {effectiveMode === 'drill' && allGoalsPassed && stepReference.length > 0 && (
                <div className={`pt-2 border-t ${subtleBorder} space-y-2`}>
                  <button
                    type="button"
                    onClick={() => setShowReference((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors ${cardBtn}`}
                  >
                    {showReference ? 'Скрыть разбор' : 'Разбор после попытки'}
                  </button>
                  {showReference && (
                    <ol className={`space-y-1 font-mono text-[11.5px] ${muted}`}>
                      {stepReference.map((line, i) => (
                        <li key={i} className="break-words">
                          <span className="tabular-nums opacity-60 mr-1.5">{i + 1}.</span>
                          {line}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: DIFF КОНФИГА */}
        {openTab === 'commands' && (
          <section aria-label="Справочник команд" className="min-w-0 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold">Справочник команд · {getDeviceFullOsLabel(selectedDevice)}</h3>
              <button type="button" aria-label="Закрыть справочник" className="p-1" onClick={closeTopPanel}>
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <input type="search" aria-label="Поиск команд" placeholder="Например, show vlan"
              value={commandQuery} onChange={e => setCommandQuery(e.target.value)}
              className={`w-full rounded border px-2 py-1 text-sm ${cardBtn}`} />
            <p className={muted}>Найдено: {visibleCommands.length} из {catalog.length}</p>
            {visibleCommands.length === 0 ? <p>Нет совпадений.</p> : (
              <ul className="space-y-1.5">
                {visibleCommands.map(entry => (
                  <li key={entry.id} className={`border-b pb-1.5 ${subtleBorder}`}>
                    <code className="break-words font-mono">{entry.syntax}</code>
                    <p className={muted}>{entry.modes.join(' · ')}{entry.explanation && ` · ${entry.explanation}`}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {openTab === 'diff' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[12px] ${muted}`}>
                Изменения running-config относительно стартового стенда
              </span>
              {darkOnly && (
                <button
                  type="button"
                  onClick={closeTopPanel}
                  className={`inline-flex items-center gap-1 text-[12px] ${muted} hover:underline underline-offset-4`}
                >
                  Скрыть
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {configDiffs.length === 0 ? (
              <p className={`text-[12.5px] ${muted}`}>
                Изменений конфигурации относительно стартового состояния пока нет.
              </p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {configDiffs.map((diff) => (
                  <div key={diff.deviceId} className="space-y-1">
                    <div className="font-mono text-[12px] font-semibold">
                      {diff.hostname}
                      <span className={`ml-2 font-normal tabular-nums ${muted}`}>
                        +{diff.addedCount} / -{diff.removedCount}
                      </span>
                    </div>
                    <pre className="p-2.5 rounded-md bg-[#000000] border border-[#222222] font-mono text-[11.5px] leading-[1.45] overflow-x-auto text-[#d4d4d4]">
                      {diff.lines.map((line, idx) => (
                        <div
                          key={idx}
                          className={
                            line.type === 'add'
                              ? 'text-emerald-400'
                              : line.type === 'del'
                              ? 'text-rose-400'
                              : 'text-[#6e6e6e]'
                          }
                        >
                          {line.type === 'add' ? '+ ' : line.type === 'del' ? '- ' : '  '}
                          {line.text}
                        </div>
                      ))}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  // Unified Slim Context Bar above the console in normal mode
  const renderNormalTopContextStrip = () => {
    const tabBtn = (active: boolean) =>
      `inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 rounded text-[11.5px] sm:text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
        active
          ? 'bg-stone-900 text-stone-50 dark:bg-[#24211c] dark:text-[#f5f0e6]'
          : 'text-stone-700 dark:text-[#bfb7a9] hover:bg-[#ebe4d5] dark:hover:bg-[#1c1a16]'
      }`;

    return (
      <div className="rounded-lg border border-[#dfd8c8] dark:border-[#35312b] bg-[#f7f3ea] dark:bg-[#131210] overflow-hidden">
        <div className="px-2.5 sm:px-3 py-1.5 flex flex-nowrap items-center justify-between gap-1.5">
          <div className="flex flex-nowrap items-center gap-1 min-w-0 overflow-x-auto [scrollbar-width:none]">
            <button
              type="button"
              aria-expanded={openTab === 'task'}
              onClick={() => toggleTopTab('task')}
              className={tabBtn(openTab === 'task')}
            >
              <span>{isSandbox ? 'Стенд' : 'Задание'}</span>
              {openTab === 'task' ? (
                <ChevronUp className="w-3.5 h-3.5 opacity-75" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 opacity-75" />
              )}
            </button>

            {hasGoals && stages.length > 0 && (
              <>
                <button
                  type="button"
                  aria-expanded={openTab === 'stages'}
                  onClick={() => toggleTopTab('stages')}
                  className={tabBtn(openTab === 'stages')}
                >
                  <span>Этапы</span>
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      passedStagesCount === stages.length ? 'text-emerald-500' : 'opacity-70'
                    }`}
                  >
                    {passedStagesCount}/{stages.length}
                  </span>
                </button>

                <button
                  type="button"
                  aria-expanded={openTab === 'hints'}
                  onClick={() => toggleTopTab('hints')}
                  className={tabBtn(openTab === 'hints')}
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  <span>Подсказки</span>
                </button>
              </>
            )}

            {totalChangedLines > 0 && (
              <button
                type="button"
                aria-expanded={openTab === 'diff'}
                onClick={() => toggleTopTab('diff')}
                className={tabBtn(openTab === 'diff')}
              >
                <FileDiff className="w-3.5 h-3.5" />
                <span>Diff</span>
                <span className="font-mono tabular-nums text-[11px] text-emerald-500">
                  +{totalChangedLines}
                </span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-[11.5px] font-mono text-stone-500 dark:text-[#9e9688] shrink-0">
            {renderCommandButton(tabBtn(openTab === 'commands'))}
            {openTab === null && activeStage ? (
              <span className="hidden md:inline truncate max-w-[260px]">
                Этап: {activeStage.shortTitle}
              </span>
            ) : (
              <span className="hidden md:inline">
                {devices.length > 1 ? `Alt+1..${Math.min(9, devices.length)} узлы · ` : ''}Alt+M схема · Alt+F экран
              </span>
            )}
            {openTab !== null && (
              <button
                type="button"
                onClick={closeTopPanel}
                aria-label="Скрыть панель задания"
                title="Скрыть панель"
                className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded text-[12px] font-sans hover:bg-[#e8e0cf] dark:hover:bg-[#24211c] text-stone-600 dark:text-[#bfb7a9] hover:text-stone-950 dark:hover:text-[#f5f0e6] whitespace-nowrap shrink-0 transition-colors"
              >
                <span className="hidden sm:inline">Скрыть</span>
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {renderTopPanelBody(false)}
      </div>
    );
  };

  // Pure Black #000000 Full-Width Terminal
  const renderPureBlackTerminal = (fullscreenStage: boolean) => (
    <div
      className={`flex flex-col bg-[#000000] text-[#ededed] overflow-hidden ${
        fullscreenStage
          ? 'flex-1 min-h-0'
          : isMobile
          ? 'flex-1 min-h-[380px] h-[calc(100dvh-260px)] max-h-[520px] rounded-lg border border-[#1f1f1f]'
          : 'h-[clamp(360px,calc(100vh-375px),620px)] min-h-[360px] rounded-lg border border-[#1f1f1f]'
      }`}
    >
      {/* Ultra-slim single top bar (#000000) */}
      <div className="shrink-0 min-h-10 px-3 py-1.5 flex items-center justify-between gap-2 bg-[#000000] border-b border-[#1a1a1a]">
        {/* Left: Single-line horizontally scrollable devices with OS tags & clear active marker */}
        <div
          role="group"
          aria-label="Устройства терминала"
          className="flex flex-1 flex-nowrap items-center gap-1 overflow-x-auto min-w-0 [scrollbar-width:none]"
        >
          {devices.map((dev, index) => {
            const active = dev.id === selectedNodeId;
            const osTag = getDeviceShortOsTag(dev);
            return (
              <button
                key={dev.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  onSelectNode(dev.id);
                  window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
                }}
                title={
                  index < 9
                    ? `${dev.hostname}${osTag ? ` · ${osTag}` : ''} (Alt+${index + 1})`
                    : `${dev.hostname}${osTag ? ` · ${osTag}` : ''}`
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[12px] font-mono whitespace-nowrap shrink-0 transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-white/70 ${
                  active
                    ? 'bg-[#23201b] text-[#faf6ee] border border-[#575046] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                    : 'text-[#8a8377] border border-transparent hover:text-[#e7e1d6] hover:bg-[#141311]'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)] shrink-0"
                  />
                )}
                {!isMobile && index < 9 && devices.length > 1 && (
                  <span className={`text-[10px] tabular-nums ${active ? 'text-[#a89f91]' : 'text-[#5c564e]'}`}>
                    {index + 1}
                  </span>
                )}
                <span className={active ? 'font-semibold text-white' : ''}>{dev.hostname}</span>
                {osTag && (
                  <span
                    className={`text-[10px] tracking-wide ${
                      active ? 'text-[#b8afa2]' : 'text-[#666057]'
                    }`}
                  >
                    · {osTag}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Right: Contextual Trace + Live Logs (only when scenario uses it) + Fullscreen triggers + Clear + Fullscreen */}
        <div className="flex items-center gap-1 shrink-0">
          {traceDiagnostic && (
            <button
              type="button"
              onClick={() => setTopologyOpen(true)}
              title="Показать трассу пакета на схеме (Alt+M)"
              className={`hidden md:inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-mono whitespace-nowrap transition-colors border mr-1 ${
                traceDiagnostic.reachable
                  ? 'border-[#1f3a2c] bg-[#07140d] text-emerald-400 hover:bg-[#0b1f14]'
                  : 'border-[#3f1d1d] bg-[#160808] text-rose-400 hover:bg-[#220c0c]'
              }`}
            >
              <span>{traceDiagnostic.shortLabel}</span>
            </button>
          )}

          {showLiveLogsControl && !isLinuxNode && (
            <div className="inline-flex items-center gap-1 mr-0.5">
              <button
                type="button"
                role="switch"
                aria-checked={liveLogsEnabled}
                onClick={onToggleLiveLogs}
                title="Живые логи Syslog"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono whitespace-nowrap border transition-colors ${
                  liveLogsEnabled
                    ? 'border-[#1f3a2c] bg-[#07140d] text-emerald-400'
                    : 'border-[#262626] bg-[#0d0d0d] text-[#808080] hover:text-white'
                }`}
              >
                <Radio className="w-3 h-3" />
                <span className="hidden sm:inline">Логи</span>
                <span>{liveLogsEnabled ? 'ON' : 'OFF'}</span>
              </button>
              {liveLogsEnabled && effectiveMode === 'learn' && (
                <button
                  type="button"
                  onClick={onToggleTerminalMonitor}
                  title="terminal monitor"
                  className={`hidden sm:inline-flex px-1.5 py-1 rounded text-[10.5px] font-mono border whitespace-nowrap transition-colors ${
                    terminalMonitorOn
                      ? 'border-[#2c3b4a] bg-[#0a131c] text-sky-300'
                      : 'border-[#242424] bg-[#0d0d0d] text-[#737373] hover:text-white'
                  }`}
                >
                  mon:{terminalMonitorOn ? 'ON' : 'OFF'}
                </button>
              )}
            </div>
          )}

          {fullscreenStage && (
            <>
              <button
                type="button"
                aria-expanded={openTab === 'task'}
                onClick={() => toggleTopTab('task')}
                title="Задание (Alt+T)"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11.5px] font-medium whitespace-nowrap transition-colors border ${
                  openTab === 'task'
                    ? 'border-[#333333] bg-[#171717] text-white'
                    : 'border-transparent text-[#a3a3a3] hover:text-white hover:bg-[#111111]'
                }`}
              >
                <span>{isSandbox ? 'Стенд' : 'Задание'}</span>
              </button>

              {hasGoals && stages.length > 0 && (
                <>
                  <button
                    type="button"
                    aria-expanded={openTab === 'stages'}
                    onClick={() => toggleTopTab('stages')}
                    title="Этапы (Ctrl+B)"
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11.5px] font-medium whitespace-nowrap transition-colors border ${
                      openTab === 'stages'
                        ? 'border-[#333333] bg-[#171717] text-white'
                        : 'border-transparent text-[#a3a3a3] hover:text-white hover:bg-[#111111]'
                    }`}
                  >
                    <span className="hidden sm:inline">Этапы</span>
                    <span
                      className={`font-mono tabular-nums text-[11px] ${
                        passedStagesCount === stages.length ? 'text-emerald-400' : 'text-[#737373]'
                      }`}
                    >
                      {passedStagesCount}/{stages.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-expanded={openTab === 'hints'}
                    onClick={() => toggleTopTab('hints')}
                    title="Поэтапные подсказки"
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11.5px] font-medium whitespace-nowrap transition-colors border ${
                      openTab === 'hints'
                        ? 'border-[#333333] bg-[#171717] text-white'
                        : 'border-transparent text-[#a3a3a3] hover:text-white hover:bg-[#111111]'
                    }`}
                  >
                    <Lightbulb className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">Подсказки</span>
                  </button>
                </>
              )}

              {totalChangedLines > 0 && (
                <button
                  type="button"
                  aria-expanded={openTab === 'diff'}
                  onClick={() => toggleTopTab('diff')}
                  title="Изменения конфига"
                  className={`hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded text-[11.5px] font-mono whitespace-nowrap transition-colors border ${
                    openTab === 'diff'
                      ? 'border-[#333333] bg-[#171717] text-white'
                      : 'border-transparent text-emerald-400 hover:bg-[#111111]'
                  }`}
                >
                  +{totalChangedLines}
                </button>
              )}

              <button
                type="button"
                onClick={() => setTopologyOpen((v) => !v)}
                title="Схема сети (Alt+M)"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11.5px] font-medium whitespace-nowrap transition-colors border ${
                  topologyOpen
                    ? 'border-[#333333] bg-[#171717] text-white'
                    : 'border-transparent text-[#a3a3a3] hover:text-white hover:bg-[#111111]'
                }`}
              >
                <Network className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Схема</span>
              </button>
            </>
          )}

          {fullscreenStage && renderCommandButton(`inline-flex shrink-0 items-center gap-1 px-2 py-1 rounded text-[11.5px] whitespace-nowrap
            ${openTab === 'commands' ? 'bg-[#171717] text-white' : 'text-[#a3a3a3] hover:text-white'}`)}

          {/* Compact Multi-Vendor OS Selector (active dropdown on multi-vendor labs, read-only badge on fixed-OS nodes) */}
          {vendorOptions && vendorOptions.length > 1 && onVendorChange && !isLinuxNode ? (
            <div className="relative w-[124px] sm:w-[144px] shrink-0">
              <select
                aria-label="Операционная система узла"
                value={selectedVendor ?? selectedDevice?.vendor ?? vendorOptions[0].id}
                onChange={(e) => {
                  onVendorChange(e.target.value as VendorId);
                  window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
                }}
                className="w-full appearance-none pl-2.5 pr-6 py-1 rounded text-[11.5px] font-mono bg-[#141311] hover:bg-[#1e1c18] text-[#f5f0e6] border border-[#35312b] focus:outline-none focus:border-[#6e6559] cursor-pointer truncate transition-colors"
              >
                {vendorOptions.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-[#1b1916] text-[#f5f0e6]">
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="w-3.5 h-3.5 text-[#9e9688] pointer-events-none absolute right-2 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
            </div>
          ) : (
            <span
              data-os-badge="true"
              title="Операционная система активного узла"
              className="inline-flex items-center justify-center px-2.5 py-1 rounded text-[11.5px] font-mono text-[#bfb7a9] bg-[#131210] border border-[#2b2823] whitespace-nowrap shrink-0 select-none"
            >
              {getDeviceFullOsLabel(selectedDevice)}
            </span>
          )}

          <button
            type="button"
            onClick={() => {
              onClearConsole();
              inputRef.current?.focus({ preventScroll: true });
            }}
            title="Очистить консоль (Ctrl+L)"
            aria-label="Очистить консоль"
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11.5px] text-[#808080] hover:text-white hover:bg-[#111111] whitespace-nowrap transition-colors"
          >
            <Eraser className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Очистить</span>
          </button>

          {fullscreenStage && (
            <button
              type="button"
              onClick={() => onToggleFullscreen(false)}
              title="Выйти из полноэкранного режима (Esc)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11.5px] font-medium text-[#d4d4d4] hover:text-white bg-[#141414] hover:bg-[#1f1f1f] border border-[#262626] whitespace-nowrap transition-colors ml-0.5"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>Выйти</span>
              <span className="hidden sm:inline font-mono text-[10px] text-[#737373]">Esc</span>
            </button>
          )}
        </div>
      </div>

      {/* Fullscreen: sleek top dropdown panel slides down cleanly from the top bar */}
      {fullscreenStage && renderTopPanelBody(true)}

      {/* Quiet Live Goal Pulse Strip */}
      {goalPulse && (
        <div
          role="status"
          aria-live="polite"
          className="shrink-0 px-3.5 py-1.5 bg-[#07120c] border-b border-[#163322] flex items-center justify-between gap-2 text-[12px] text-emerald-400"
        >
          <span className="inline-flex items-center gap-2 truncate">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{goalPulse}</span>
          </span>
          {allGoalsPassed && onNextScenario && (
            <button
              type="button"
              onClick={onNextScenario}
              className="shrink-0 text-[11.5px] font-medium text-emerald-300 underline underline-offset-4 hover:text-white whitespace-nowrap"
            >
              Следующий →
            </button>
          )}
        </div>
      )}

      {/* Scrollback Terminal Buffer (#000000 + Fresh vs Dimmed Output Contrast) */}
      <div
        ref={scrollContainerRef}
        onClick={() => inputRef.current?.focus({ preventScroll: true })}
        role="log"
        aria-label="Вывод терминала NetOps"
        aria-live="polite"
        className={`flex-1 min-h-0 overflow-y-auto cursor-text font-mono bg-[#000000] ${
          isMobile
            ? 'px-3 py-2.5 text-[12.5px] leading-[1.48] space-y-1.5'
            : fullscreenStage
            ? 'px-5 py-4 text-[13.5px] leading-[1.58] space-y-1.5'
            : 'px-4 py-3.5 text-[13.5px] leading-[1.56] space-y-1.5'
        }`}
      >
        {lines.map((entry, idx) => {
          const isFresh = lastCmdIndex === -1 ? false : idx >= lastCmdIndex;
          return (
            <div key={entry.id} className="whitespace-pre-wrap break-words">
              {entry.kind === 'cmd' && (
                <div>
                  <span className={`select-none ${isFresh ? 'text-[#9e9e9e]' : 'text-[#525252]'}`}>
                    {entry.prompt}{' '}
                  </span>
                  <span className={isFresh ? 'text-white font-medium' : 'text-[#8a8a8a]'}>
                    {entry.command}
                  </span>
                </div>
              )}
              {entry.kind === 'output' && (
                <div className={isFresh ? 'text-[#ededed]' : 'text-[#737373]'}>{entry.text}</div>
              )}
              {entry.kind === 'error' && (
                <div className={isFresh ? 'text-[#f87171]' : 'text-[#8f4a4a]'}>{entry.text}</div>
              )}
              {entry.kind === 'info' && (
                <div
                  className={
                    isFresh || idx === lines.length - 1
                      ? 'text-[#d4d4d4] text-[12px]'
                      : 'text-[#666666] text-[12px]'
                  }
                >
                  {entry.text}
                </div>
              )}
              {entry.kind === 'syslog-err' && (
                <div className={isFresh ? 'text-rose-400 text-[12px]' : 'text-[#8f4a4a] text-[12px]'}>
                  {entry.text}
                </div>
              )}
              {entry.kind === 'syslog-warn' && (
                <div className={isFresh ? 'text-amber-300 text-[12px]' : 'text-[#856b3a] text-[12px]'}>
                  {entry.text}
                </div>
              )}
              {(entry.kind === 'syslog-info' || entry.kind === 'syslog-debug') && (
                <div className={isFresh ? 'text-[#a3a3a3] text-[12px]' : 'text-[#5e5e5e] text-[12px]'}>
                  {entry.text}
                </div>
              )}
            </div>
          );
        })}
        <div ref={outputEndRef} />
      </div>

      {/* Pure Black Mobile Quick Keys */}
      {isMobile && (
        <div className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-[#050505] border-t border-[#1a1a1a] overflow-x-auto">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onMobileTab}
            className="px-2.5 py-1 min-h-[28px] text-xs font-mono rounded border border-[#262626] bg-[#111111] text-[#e5e5e5] active:bg-[#222222] whitespace-nowrap"
          >
            Tab
          </button>
          {!isLinuxNode && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onCiscoHelp}
              className="px-2.5 py-1 min-h-[28px] text-xs font-mono rounded border border-[#262626] bg-[#111111] text-[#e5e5e5] active:bg-[#222222] whitespace-nowrap"
            >
              ?
            </button>
          )}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onMobileUp}
            aria-label="Предыдущая команда"
            className="px-2.5 py-1 min-h-[28px] text-xs font-mono rounded border border-[#262626] bg-[#111111] text-[#e5e5e5] active:bg-[#222222] whitespace-nowrap"
          >
            ↑
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onMobileDown}
            aria-label="Следующая команда"
            className="px-2.5 py-1 min-h-[28px] text-xs font-mono rounded border border-[#262626] bg-[#111111] text-[#e5e5e5] active:bg-[#222222] whitespace-nowrap"
          >
            ↓
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onInputChange('');
              inputRef.current?.focus({ preventScroll: true });
            }}
            aria-label="Сбросить строку ввода"
            className="px-2.5 py-1 min-h-[28px] text-xs font-mono rounded border border-[#262626] bg-[#111111] text-[#a3a3a3] active:bg-[#222222] whitespace-nowrap"
          >
            ^C
          </button>
        </div>
      )}

      {/* Pure Black Input Line */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onRunCommand(input);
        }}
        className={`shrink-0 flex items-center gap-2 bg-[#000000] border-t border-[#1a1a1a] ${
          isMobile ? 'px-3 py-2' : fullscreenStage ? 'px-5 py-3' : 'px-4 py-2.5'
        }`}
      >
        <span className="font-mono text-[13px] text-[#a3a3a3] whitespace-nowrap select-none">
          {currentPrompt}
        </span>
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={onInputKeyDown}
          placeholder={
            isMobile
              ? isLinuxNode
                ? 'Команда или help'
                : 'Команда, ? или Tab'
              : isLinuxNode
              ? 'ip -br a, ping …, help'
              : selectedDevice?.vendor === 'eltex-mes' || CLI_STAGE_COPY[scenarioId]
              ? 'Команда, ? или Tab'
              : 'show ip int brief, conf t, ? или Tab'
          }
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          enterKeyHint="send"
          spellCheck={false}
          aria-label="Строка ввода команды терминала"
          className="flex-1 min-w-0 bg-transparent text-white font-mono text-[16px] md:text-[13.5px] leading-tight placeholder:text-[#404040] focus:outline-none"
        />
        {!isMobile && !isLinuxNode && (
          <button
            type="button"
            onClick={onCiscoHelp}
            title="Контекстная справка ?"
            className="px-2 py-0.5 text-xs font-mono rounded border border-[#262626] bg-[#0a0a0a] text-[#8a8a8a] hover:text-white hover:border-[#404040] shrink-0 transition-colors"
          >
            ?
          </button>
        )}
        {isMobile && (
          <button
            type="submit"
            onMouseDown={(e) => e.preventDefault()}
            className="px-2.5 py-1 text-xs font-mono rounded border border-[#2e2e2e] bg-[#141414] text-[#e5e5e5] hover:bg-[#1f1f1f] whitespace-nowrap shrink-0"
          >
            Enter
          </button>
        )}
      </form>
    </div>
  );

  // Floating Network Topology Overlay (Alt+M / Схема)
  const renderTopologyOverlay = () => {
    if (!topologyOpen) return null;
    const layerOptions: readonly (readonly [TopologyOverlayMode, string])[] = supportsStpOverlay
      ? [
          ['vlan', 'L1/L2 · VLAN'],
          ['stp', 'STP'],
          ['l3', 'L3 · IP'],
        ]
      : [
          ['vlan', 'L1/L2 · Порты и VLAN'],
          ['l3', 'L3 · IP и маршруты'],
        ];

    const selectedCable = selectedLinkIndex !== null ? netState.links[selectedLinkIndex] : undefined;
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Схема сети"
        onClick={() => {
          closeTopologyToConsole();
        }}
        className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-[2px]"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-[940px] max-h-[90vh] flex flex-col rounded-xl border border-[#35312b] bg-[#131210] text-[#f5f0e6] shadow-2xl overflow-hidden"
        >
          <div className="shrink-0 px-3 sm:px-4 py-2 sm:py-2.5 border-b border-[#35312b] flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 bg-[#1b1916]">
            <span className="order-1 text-[13px] font-semibold text-white whitespace-nowrap">
              Схема сети
            </span>
            <button
              type="button"
              onClick={() => {
                closeTopologyToConsole();
              }}
              aria-label="Закрыть схему"
              className="order-2 sm:order-3 inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs text-[#8a8a8a] hover:text-white hover:bg-[#171717] transition-colors shrink-0"
            >
              <span className="hidden sm:inline font-mono text-[10.5px]">Esc</span>
              <X className="w-4 h-4" />
            </button>
            <div className="order-3 sm:order-2 w-full sm:w-auto sm:flex-1 flex items-center gap-2.5 min-w-0 overflow-x-auto">
              <div
                role="group"
                aria-label="Вид схемы"
                className="flex items-center p-0.5 rounded-md bg-[#131210] border border-[#35312b] shrink-0"
              >
                {layerOptions.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={topologyLayer === id}
                    onClick={() => setTopologyLayer(id)}
                    className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-[11.5px] font-medium rounded whitespace-nowrap transition-colors ${
                      topologyLayer === id
                        ? 'bg-[#2a2620] text-[#f5f0e6]'
                        : 'text-[#9e9688] hover:text-[#f5f0e6]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="hidden sm:flex items-center gap-1 overflow-x-auto max-w-[340px]">
                {devices.map((dev) => {
                  const active = dev.id === selectedNodeId;
                  return (
                    <button
                      key={dev.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleTopologyClickDevice(dev.id)}
                      className={`px-2 py-0.5 text-[11px] font-mono rounded border whitespace-nowrap transition-colors ${
                        active
                          ? 'bg-[#1c1c1c] text-white border-[#3f3f3f]'
                          : 'text-[#737373] border-transparent hover:text-[#d4d4d4] hover:bg-[#121212]'
                      }`}
                    >
                      {dev.hostname}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {traceDiagnostic && (
            <div
              className={`shrink-0 px-4 py-2 border-b text-[12px] flex items-start justify-between gap-3 ${
                traceDiagnostic.reachable
                  ? 'bg-[#07140d] border-[#153022] text-emerald-300'
                  : 'bg-[#160808] border-[#381818] text-rose-300'
              }`}
            >
              <div className="min-w-0">
                <span className="font-semibold mr-2">
                  {traceDiagnostic.reachable ? '✓ Пакет доставлен' : '✕ Точка обрыва'}
                </span>
                <span className="opacity-90">{traceDiagnostic.detail}</span>
              </div>
            </div>
          )}

          <div className="dark shrink-0 h-[380px] sm:h-[460px] p-3 bg-[#131210] flex flex-col min-h-0" style={isMobile ? { flexShrink: 1 } : undefined}>
            <TopologyCanvas
              key={`${scenarioId}:${resetIndex}`}
              positionKey={isSandbox ? scenarioId : undefined}
              state={netState}
              activeDeviceId={selectedNodeId}
              overlay={topologyLayer}
              selectedLinkIndex={selectedLinkIndex}
              activeTrace={activeTrace}
              onSelectDevice={(devId) => handleTopologyClickDevice(devId)}
              onSelectLink={(idx) => setSelectedLinkIndex(idx === selectedLinkIndex ? null : idx)}
              onChangeOverlay={(next) => setTopologyLayer(next)}
              onGoToConsole={() => {
                closeTopologyToConsole();
              }}
              onGoToTasks={() => {
                setTopologyOpen(false);
                setOpenTab('task');
              }}
              onEdit={isSandbox ? onTopologyEdit : undefined}
              compact={isMobile}
              fitContainer={isMobile}
              hideFullscreenButton
            />
          </div>

          {onToggleTopologyLink && selectedCable && selectedLinkIndex !== null && (
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-t border-[#35312b] text-xs">
              <span role="status" className="font-mono">
                {netState.devices[selectedCable.a]?.hostname} ↔ {netState.devices[selectedCable.b]?.hostname} · {selectedCable.up ? 'UP' : 'DOWN'}
              </span>
              <button type="button" onClick={() => onToggleTopologyLink(selectedLinkIndex)}
                className="px-2.5 py-1 rounded border border-[#35312b] bg-[#1b1916] text-white whitespace-nowrap">
                {selectedCable.up ? 'Разорвать линк' : 'Восстановить линк'}
              </button>
            </div>
          )}

          <div className="shrink-0 px-4 py-2.5 border-t border-[#35312b] bg-[#1b1916] flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
            <div className="font-mono text-[#a3a3a3] truncate min-w-0">
              {selectedDevice ? summarizeDeviceForTopology(selectedDevice) : ''}
            </div>
            <button
              type="button"
              onClick={() => {
                closeTopologyToConsole();
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11.5px] font-medium bg-[#1a1a1a] hover:bg-[#262626] text-white border border-[#303030] whitespace-nowrap shrink-0 transition-colors"
            >
              <TerminalIcon className="w-3.5 h-3.5" />
              <span>К консоли {selectedDevice?.hostname ?? ''}</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  // FULLSCREEN VIEW — 100% Pure Black #000000
  if (isFullscreen) {
    return (
      <>
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Полноэкранная консоль · ${scenarioTitle}`}
          className="fixed inset-0 z-50 h-screen w-screen flex flex-col bg-[#000000] text-[#ededed] overflow-hidden"
        >
          {renderPureBlackTerminal(true)}
        </div>
        {renderTopologyOverlay()}
      </>
    );
  }

  // NORMAL VIEW — Slim Header + Optional Track Filter Popover + Collapsible Top Panel + 100%-Width Pure Black Terminal
  return (
    <>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#dfd8c8] dark:border-[#35312b]">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {trackCatalogPanel && (
              <button
                type="button"
                aria-expanded={tracksOpen}
                onClick={() => setTracksOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap transition-colors ${
                  tracksOpen
                    ? 'border-stone-900 bg-stone-900 text-stone-50 dark:border-stone-300 dark:bg-stone-100 dark:text-stone-950'
                    : 'border-[#cfc6b4] dark:border-[#35312b] bg-[#fcfaf4] dark:bg-[#1b1916] text-stone-800 dark:text-[#e7e1d6] hover:bg-[#ede7da] dark:hover:bg-[#24211c]'
                }`}
              >
                <FolderKanban className="w-3.5 h-3.5" />
                <span>{trackCatalogLabel ?? 'Треки'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${tracksOpen ? 'rotate-180' : ''}`}
                />
              </button>
            )}
            <div className="min-w-0">{scenarioSelector}</div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {hasGoals && (
              <div
                role="group"
                aria-label="Режим тренажёра"
                className="flex items-center p-0.5 rounded-md bg-[#ede7da] dark:bg-[#1b1916] border border-[#dfd8c8] dark:border-[#35312b]"
              >
                {(
                  [
                    ['learn', 'Обучение'],
                    ['drill', 'Отработка'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={effectiveMode === id}
                    onClick={() => onModeChange(id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                      effectiveMode === id
                        ? 'bg-[#fcfaf4] dark:bg-[#2a2620] text-stone-950 dark:text-[#f5f0e6] shadow-xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setTopologyOpen(true)}
              title="Открыть схему сети (Alt+M)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-[#35312b] bg-[#fcfaf4] dark:bg-[#1b1916] text-stone-800 dark:text-[#e7e1d6] hover:bg-[#ede7da] dark:hover:bg-[#24211c] whitespace-nowrap transition-colors"
            >
              <Network className="w-3.5 h-3.5" />
              <span>Схема</span>
            </button>

            <button
              type="button"
              onClick={onReset}
              title="Сбросить стенд"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-[#35312b] bg-[#fcfaf4] dark:bg-[#1b1916] text-stone-800 dark:text-[#e7e1d6] hover:bg-[#ede7da] dark:hover:bg-[#24211c] whitespace-nowrap transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Сброс</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleFullscreen(true)}
              title="Полный экран (Alt+F)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-stone-900 dark:bg-stone-100 text-stone-50 dark:text-stone-950 hover:bg-stone-800 dark:hover:bg-white whitespace-nowrap transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Весь экран</span>
            </button>
          </div>
        </div>

        {/* Collapsible Track Filter Bar (hidden by default so header stays 1 clean line) */}
        {tracksOpen && trackCatalogPanel && (
          <div className="rounded-lg border border-[#dfd8c8] dark:border-[#1f1f1f] bg-[#f7f3ea] dark:bg-[#0b0b0b] p-3">
            {trackCatalogPanel}
          </div>
        )}

        {/* Sleek Top Collapsible Context Panel */}
        {renderNormalTopContextStrip()}

        {/* 100%-Width Pure Black Console */}
        <div className="flex flex-col min-w-0">{renderPureBlackTerminal(false)}</div>
      </div>

      {renderTopologyOverlay()}
    </>
  );
};
