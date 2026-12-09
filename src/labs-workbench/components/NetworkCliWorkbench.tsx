import { recordEltexHostProbe } from '../../cli-lab/vendors/eltex-mes/traffic';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Circle,
  Eraser,
  Layers,
  Lightbulb,
  LightbulbOff,
  Lock,
  Maximize2,
  Play,
  Radio,
  RotateCcw,
  ScrollText,
  Terminal as TerminalIcon,
  Trash2,
  Unplug,
  Wifi,
} from 'lucide-react';
import type { DeviceState, NetworkState, Scenario, SyslogEntry } from '../../cli-lab/engine/types';
import { createEltexLabEngine, formatEltexRunningConfig, isEltexSavePending } from '../../cli-lab/vendors/eltex-mes';
import { getEltexPilotScenario, projectEltexPilotGoalState, getEltexDrillHints } from '../engines/eltexPilotScenarios';
import { findDirectIpv4Link } from '../../cli-lab/engine/DirectIpv4Reachability';
import { describeGoalCriterion } from '../../cli-lab/engine/GoalEvaluator';
import {
  appendDeviceSyslogs,
  emitLinkToggleSyslogs,
  emitReactiveSyslogs,
  generateLiveDiagnosticTick,
  seedInitialDiagnosticLogs,
} from '../../cli-lab/engine/SyslogEngine';
import {
  buildCliObservation,
  buildCompactCliSnapshot,
  CLI_MASTERY_TIERS,
  CLI_SCENARIO_CATALOG,
  computeHostInterfaceCarrier,
  createCiscoLabEngine,
  getDeviceRunningConfig,
  getSpanningTreeSnapshot,
  hasUnsavedChanges,
  traceNetworkPath,
  type CliMasteryCategory,
  type PacketPathTrace,
} from '../engines/ciscoBridge';
import {
  advanceDynamicStepProgress,
  computeDynamicCommandHint,
  type LastCommandError,
  type DynamicCommandHint,
} from '../engines/ciscoDynamicHints';
import {
  completeLinuxInput,
  executeLinuxCommand,
  type LinuxHostState,
} from '../engines/linuxEngine';
import {
  createAttemptId,
  listPracticeReceipts,
  measureJsonStateBudget,
  savePracticeReceipt,
} from '../core/labCoreContract';
import {
  clearCliSession,
  loadActiveCliScenarioId,
  loadCliSession,
  saveActiveCliScenarioId,
  saveCliSession,
  saveTopologyPositions,
} from '../core/labPersistence';
import { TaskSteps, WorkbenchInspector, WorkbenchTaskSummary, WorkbenchTaskCondition, taskButton } from './WorkbenchTaskSummary';
import { useDesktopTopologySize } from './useDesktopTopologySize';
import { TopologyCanvas, type TopologyOverlayMode } from './TopologyCanvas';
import {
  ExamControlBar,
  ExamNoticeLine,
  ExamVerdictPanel,
  ModeSegmentedControl,
  useTrainingSession,
  type TrainingMode,
} from './TrainingModeSystem';
import { ConsoleCockpitOverlay, type CockpitDockTab } from './ConsoleCockpitOverlay';
import { FullscreenMissionHud } from './FullscreenMissionHud';
import { MinimalCliPilotWorkspace } from './MinimalCliPilotWorkspace';
import { DrillGuidance, drillBrief, drillGoalLabel, useDrillGuidance } from './DrillGuidance';
import {
  MobileLabShell,
  MobileTerminalQuickKeys,
  useIsMobileViewport,
  type MobileDockTabId,
  type MobileStudioMenuProps,
} from './MobileLabShell';

const EMPTY_COMMAND_HISTORY: readonly string[] = [];
const EMPTY_TERMINAL_LINES: readonly TerminalLine[] = [];

interface TerminalLine {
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

function syslogToTerminalKind(entry: SyslogEntry): TerminalLine['kind'] {
  if (entry.severity <= 3) return 'syslog-err';
  if (entry.severity === 4) return 'syslog-warn';
  if (entry.severity === 7) return 'syslog-debug';
  return 'syslog-info';
}

function seedLogsIntoNetworkState(scenario: Scenario, state: NetworkState): NetworkState {
  let next = state;
  for (const dev of Object.values(state.devices)) {
    if (dev.vendor !== 'cisco-ios') continue;
    if ((dev.syslogRuntime?.buffer.length ?? 0) > 0) continue;
    const seeded = seedInitialDiagnosticLogs(scenario, next, dev.id);
    if (seeded.length > 0) {
      next = appendDeviceSyslogs(next, dev.id, seeded);
    }
  }
  return next;
}

interface NetworkCliWorkbenchProps {
  readonly customScenario?: Scenario | null;
  readonly onReceiptSaved: () => void;
  readonly consoleFullscreen?: boolean;
  readonly onToggleConsoleFullscreen?: (next: boolean) => void;
  readonly mobileStudioProps?: MobileStudioMenuProps;
}

type InspectorTab = 'ports' | 'stp' | 'config' | 'logs' | 'core';
type CockpitDockTabId = 'tasks' | 'topology' | 'inspector';

const CLI_DOCK_TABS: readonly CockpitDockTab[] = [
  { id: 'tasks', label: 'Задание' },
  { id: 'topology', label: 'Топология' },
  { id: 'inspector', label: 'Инспектор' },
];

function buildVirtualLinuxForHost(state: NetworkState, hostId: string, modelDefaultRoute: boolean): LinuxHostState {
  const dev = state.devices[hostId];
  const nic = dev ? Object.values(dev.interfaces)[0] : undefined;
  const nicName = nic?.name ?? 'eth0';
  const carrierUp = computeHostInterfaceCarrier(state, hostId, nicName);
  return {
    hostname: dev?.hostname.toLowerCase() ?? hostId,
    user: 'root',
    groups: ['root'],
    cwd: '/root',
    vfs: {
      '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
      '/root': { kind: 'dir', owner: 'root', group: 'root', mode: '0700' },
      '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
      '/etc/hosts': {
        kind: 'file',
        owner: 'root',
        group: 'root',
        mode: '0644',
        content: Object.values(state.devices)
          .filter((d) => d.vendor === 'linux-host')
          .map((d) => {
            const ip = Object.values(d.interfaces)[0]?.ipv4?.address ?? '127.0.0.1';
            return `${ip.padEnd(16)} ${d.hostname.toLowerCase()}`;
          })
          .join('\n'),
      },
    },
    interfaces: [
      { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, carrierUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
      {
        name: nicName,
        mac: nic?.mac ?? `02:42:ac:10:00:${hostId.slice(-2).padStart(2, '0')}`,
        adminUp: nic?.adminUp ?? true,
        carrierUp,
        ipv4: nic?.ipv4 ? { ...nic.ipv4 } : undefined,
        mtu: 1500,
      },
    ],
    routes: [
      ...(nic?.ipv4 ? [{ destination: `${nic.ipv4.address.split('.').slice(0, 3).join('.')}.0/${nic.ipv4.prefix}`, dev: nicName, scope: 'link' }] : []),
      ...(modelDefaultRoute ? (state.devices[hostId]?.routes ?? [])
        .filter(route => route.prefix === '0.0.0.0' && route.prefixLen === 0)
        .map(route => ({ destination: 'default', gateway: route.nextHop, dev: nicName })) : []),
    ],
    services: [{ name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' }],
    logs: [],
    flags: { readFiles: [], successfulPings: [] },
  };
}

function projectLiveCarrierToLinuxHost(
  state: NetworkState,
  hostId: string,
  shellState: LinuxHostState
): LinuxHostState {
  const dev = state.devices[hostId];
  const netNic = dev ? Object.values(dev.interfaces)[0] : undefined;
  return {
    ...shellState,
    interfaces: shellState.interfaces.map((iface) => {
      if (iface.name === 'lo') return { ...iface, carrierUp: true };
      const carrierUp = computeHostInterfaceCarrier(state, hostId, iface.name);
      return {
        ...iface,
        adminUp: netNic ? netNic.adminUp : iface.adminUp,
        carrierUp,
      };
    }),
  };
}

const advanceWorkbenchStepProgress = (scenario: Scenario, state: NetworkState, completed: ReadonlySet<string>) =>
  advanceDynamicStepProgress(scenario, projectEltexPilotGoalState(scenario, state), completed);

const isEltexScenario = (scenario: Scenario) => scenario.vendor === 'eltex-mes';
const createWorkbenchEngine = (scenario: Scenario) =>
  isEltexScenario(scenario) ? createEltexLabEngine(scenario) : createCiscoLabEngine(scenario);

function buildEltexTeachingHint(
  scenario: Scenario, completed: ReadonlySet<string>, prompt: string, lastError: LastCommandError | null,
): DynamicCommandHint {
  const authored = scenario.steps ?? [];
  const activeStepIndex = authored.findIndex((step) => !completed.has(step.id));
  const active = authored[activeStepIndex];
  return {
    activeStepIndex,
    allDone: activeStepIndex < 0,
    totalSteps: authored.length,
    completedSteps: authored.filter((step) => completed.has(step.id)).length,
    activeStepInstruction: active?.instruction ?? '',
    activeStepReason: active?.explanation ?? '',
    needsDeviceSwitch: false,
    currentPromptContext: prompt,
    nextCommand: active?.hint,
    nextCommandExplanation: '',
    lastErrorAdvice: lastError ? 'Проверьте режим в приглашении терминала и допустимые параметры через ?.' : undefined,
    steps: authored.map((step, index) => ({
      id: step.id, index, instruction: step.instruction,
      completed: completed.has(step.id), active: index === activeStepIndex,
    })),
  };
}

interface BootstrappedCliSession {
  readonly scenarioId: string;
  readonly engine: ReturnType<typeof createCiscoLabEngine>;
  readonly netState: NetworkState;
  readonly selectedNodeId: string;
  readonly hostShells: Record<string, LinuxHostState>;
  readonly restored: boolean;
  readonly defaultLive: boolean;
  readonly initialLines: TerminalLine[];
}

function bootstrapCliSession(
  bundle: { readonly scenario: Scenario; readonly isSandbox?: boolean },
  nextLineId: () => number,
  freshStart = false,
): BootstrappedCliSession {
  const fresh = createWorkbenchEngine(bundle.scenario);
  const defaultLive = bundle.scenario.vendor === 'cisco-ios' && Boolean(bundle.scenario.liveLogsDefault);
  const saved = freshStart ? undefined : loadCliSession(bundle.scenario, bundle.isSandbox);

  let st: NetworkState;
  let restoredNodeId: string;
  let restoredShells: Record<string, LinuxHostState> = {};

  if (saved) {
    fresh.setState(saved.netState);
    st = fresh.getState();
    restoredNodeId = st.devices[saved.selectedNodeId] ? saved.selectedNodeId : st.activeDeviceId;
    if (fresh.selectDevice(restoredNodeId)) {
      st = fresh.getState();
    }
    restoredShells = saved.hostShells ?? {};
  } else {
    st = fresh.getState();
    if (defaultLive) {
      st = seedLogsIntoNetworkState(bundle.scenario, st);
      fresh.setState(st);
    }
    restoredNodeId = st.activeDeviceId;
  }

  const initialLines: TerminalLine[] = [
    {
      id: nextLineId(),
      kind: 'info',
      text: saved
        ? `Стенд восстановлен: ${bundle.scenario.title} (сохранённые running-config и startup-config загружены)`
        : `Стенд загружен: ${bundle.scenario.title} (ID: ${bundle.scenario.id})`,
    },
  ];
  if (defaultLive) {
    initialLines.push({
      id: nextLineId(),
      kind: 'syslog-info',
      text: '● Динамический режим Live Syslog активен — введите "terminal monitor" для стрима событий в консоль или "show logging" для анализа буфера.',
    });
  }

  return {
    scenarioId: bundle.scenario.id,
    engine: fresh,
    netState: st,
    selectedNodeId: restoredNodeId,
    hostShells: restoredShells,
    restored: Boolean(saved),
    defaultLive,
    initialLines,
  };
}

export const NetworkCliWorkbench: React.FC<NetworkCliWorkbenchProps> = ({
  customScenario,
  onReceiptSaved,
  consoleFullscreen,
  onToggleConsoleFullscreen,
  mobileStudioProps,
}) => {
  const scenarios = useMemo(() => {
    if (!customScenario) return CLI_SCENARIO_CATALOG;
    return [
      {
        scenario: customScenario,
        category: 'Свободная практика' as const,
        legacyFile: 'Network Builder export',
        revision: 1,
        isSandbox: true,
      },
      ...CLI_SCENARIO_CATALOG,
    ];
  }, [customScenario]);

  const [selectedId, setSelectedId] = useState<string>(() => {
    try {
      const labParam = new URLSearchParams(window.location.search).get('lab')?.trim();
      if (labParam) {
        const hit = scenarios.find(
          (s) =>
            s.scenario.id === labParam ||
            s.scenario.title.startsWith(labParam + ' ') ||
            s.scenario.title.startsWith(labParam + '·')
        );
        if (hit) return hit.scenario.id;
      }
    } catch {
      // ignore
    }
    const savedId = loadActiveCliScenarioId();
    if (savedId && scenarios.some((s) => s.scenario.id === savedId)) return savedId;
    return scenarios[0].scenario.id;
  });

  useEffect(() => {
    const syncLabFromUrl = () => {
      try {
        const labParam = new URLSearchParams(window.location.search).get('lab')?.trim();
        if (!labParam) return;
        const hit = scenarios.find(
          (s) =>
            s.scenario.id === labParam ||
            s.scenario.title.startsWith(labParam + ' ') ||
            s.scenario.title.startsWith(labParam + '·')
        );
        if (hit) setSelectedId(hit.scenario.id);
      } catch {
        // ignore
      }
    };
    window.addEventListener('popstate', syncLabFromUrl);
    window.addEventListener('hashchange', syncLabFromUrl);
    return () => {
      window.removeEventListener('popstate', syncLabFromUrl);
      window.removeEventListener('hashchange', syncLabFromUrl);
    };
  }, [scenarios]);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [activeTierFilter, setActiveTierFilter] = useState<'all' | CliMasteryCategory>('all');
  const [completedIds, setCompletedIds] = useState<Set<string>>(() => {
    return new Set(listPracticeReceipts().filter((r) => r.outcome === 'passed').map((r) => r.scenario.id));
  });
  const isMobile = useIsMobileViewport();
  const desktopTopology = useDesktopTopologySize();
  const [mobileDockTab, setMobileDockTab] = useState<MobileDockTabId>('terminal');
  const [pcPingInput, setPcPingInput] = useState('');
  const [pcPingOutput, setPcPingOutput] = useState<string | null>(null);

  useEffect(() => {
    saveActiveCliScenarioId(selectedId);
  }, [selectedId]);

  const visibleScenarios = useMemo(() => {
    if (activeTierFilter === 'all') return scenarios;
    return scenarios.filter((s) => s.category === activeTierFilter);
  }, [scenarios, activeTierFilter]);

  const baseBundle = useMemo(
    () => scenarios.find((s) => s.scenario.id === selectedId) ?? scenarios[0],
    [scenarios, selectedId]
  );
  const eltexPilot = useMemo(
    () => !baseBundle.isSandbox ? getEltexPilotScenario(baseBundle.scenario) : undefined,
    [baseBundle]
  );
  const [selectedVendor, setSelectedVendor] = useState<'cisco-ios' | 'eltex-mes'>('cisco-ios');
  const vendorSwitchTarget = useRef<string | null>(null);
  const eltexActive = isEltexScenario(baseBundle.scenario) || Boolean(eltexPilot && selectedVendor === 'eltex-mes');
  const activeBundle = useMemo(
    () => eltexActive && eltexPilot ? { ...baseBundle, scenario: eltexPilot } : baseBundle,
    [baseBundle, eltexActive, eltexPilot]
  );

  const nextBundle = useMemo(() => {
    const idx = scenarios.findIndex((s) => s.scenario.id === baseBundle.scenario.id);
    if (idx === -1 || idx + 1 >= scenarios.length) return null;
    const candidate = scenarios[idx + 1];
    return candidate.isSandbox ? null : candidate;
  }, [scenarios, baseBundle.scenario.id]);

  const [localFullscreen, setLocalFullscreen] = useState(false);
  const isFullscreen = consoleFullscreen ?? localFullscreen;
  const setFullscreen = useCallback(
    (next: boolean) => {
      if (onToggleConsoleFullscreen) onToggleConsoleFullscreen(next);
      else setLocalFullscreen(next);
    },
    [onToggleConsoleFullscreen]
  );

  // Start fullscreen with right side dock collapsed so full-width console + compact top mission HUD take focus (Ctrl+B opens dock anytime)
  const [dockOpen, setDockOpen] = useState<boolean>(false);
  const [cockpitDockTab, setCockpitDockTab] = useState<CockpitDockTabId>('tasks');
  const [cockpitInspectorSubTab, setCockpitInspectorSubTab] = useState<'ports' | 'stp' | 'config' | 'logs' | 'core'>('ports');


  const lineIdRef = useRef(1);
  const initialBootRef = useRef<BootstrappedCliSession | null>(null);
  if (!initialBootRef.current) {
    initialBootRef.current = bootstrapCliSession(activeBundle, () => ++lineIdRef.current);
  }
  const initialBoot = initialBootRef.current;

  const engineRef = useRef(initialBoot.engine);
  const [netState, setNetState] = useState<NetworkState>(initialBoot.netState);
  const [selectedNodeId, setSelectedNodeId] = useState<string>(initialBoot.selectedNodeId);
  const [attemptId, setAttemptId] = useState<string>(() => createAttemptId('cli'));
  const [resetIndex, setResetIndex] = useState(0);
  const [overlay, setOverlay] = useState<TopologyOverlayMode>('vlan');
  const [selectedLinkIndex, setSelectedLinkIndex] = useState<number | null>(null);
  const [activeTrace, setActiveTrace] = useState<PacketPathTrace | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('ports');
  const hydratedScenarioIdRef = useRef<string>(initialBoot.scenarioId);
  const hasPersistedEditsRef = useRef<boolean>(initialBoot.restored);
  const [liveLogsEnabled, setLiveLogsEnabled] = useState<boolean>(initialBoot.defaultLive);
  const [logFilter, setLogFilter] = useState<'all' | 'alerts' | 'debug'>('all');
  const liveLogTickRef = useRef(0);
  const [dynamicHintsEnabled, setDynamicHintsEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = window.localStorage.getItem('netops-cli-dynamic-hints-v1');
    return saved === null ? true : saved === '1';
  });
  const toggleDynamicHints = useCallback(() => {
    setDynamicHintsEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('netops-cli-dynamic-hints-v1', next ? '1' : '0');
      } catch {
        // Ignore storage restrictions in private iframes
      }
      return next;
    });
  }, []);
  const [completedStepIds, setCompletedStepIds] = useState<Set<string>>(() =>
    advanceWorkbenchStepProgress(activeBundle.scenario, initialBoot.netState, new Set())
  );
  const [lastCommandError, setLastCommandError] = useState<LastCommandError | null>(null);
  const [receiptStatus, setReceiptStatus] = useState<string | null>(null);

  // Per-host Linux shell states when clicking PC nodes inside a switch topology
  const [hostShells, setHostShells] = useState<Record<string, LinuxHostState>>(initialBoot.hostShells);
  const hostShellsRef = useRef(hostShells);
  hostShellsRef.current = hostShells;

  // Terminal state (ephemeral — intentionally NOT stored in LabSnapshot.state!)
  const [input, setInput] = useState('');
  const [commandHistoryByDevice, setCommandHistoryByDevice] = useState<Record<string, string[]>>({});
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [outputHistoryByDevice, setOutputHistoryByDevice] = useState<Record<string, TerminalLine[]>>({
    [initialBoot.selectedNodeId]: initialBoot.initialLines,
  });
  const history = commandHistoryByDevice[selectedNodeId] ?? EMPTY_COMMAND_HISTORY;
  const lines = outputHistoryByDevice[selectedNodeId] ?? EMPTY_TERMINAL_LINES;
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const outputEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const scrollTerminalToBottom = useCallback((_instant = false) => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  const appendLines = useCallback((newItems: Omit<TerminalLine, 'id'>[], deviceId = selectedNodeId) => {
    const nextLines = newItems.map((item) => ({ ...item, id: ++lineIdRef.current }));
    setOutputHistoryByDevice((prev) => ({
      ...prev,
      [deviceId]: [...(prev[deviceId] ?? EMPTY_TERMINAL_LINES).slice(-160), ...nextLines].slice(-160),
    }));
  }, [selectedNodeId]);

  // Commit the new engine and terminal together, before painting a vendor switch.
  useLayoutEffect(() => {
    if (hydratedScenarioIdRef.current === activeBundle.scenario.id) return;
    const freshStart = vendorSwitchTarget.current === activeBundle.scenario.id;
    vendorSwitchTarget.current = null;
    const nextBoot = bootstrapCliSession(activeBundle, () => ++lineIdRef.current, freshStart);

    engineRef.current = nextBoot.engine;
    hydratedScenarioIdRef.current = nextBoot.scenarioId;
    hasPersistedEditsRef.current = nextBoot.restored;
    liveLogTickRef.current = 0;
    setLiveLogsEnabled(nextBoot.defaultLive);
    setNetState(nextBoot.netState);
    setSelectedNodeId(nextBoot.selectedNodeId);
    setCompletedStepIds(advanceWorkbenchStepProgress(activeBundle.scenario, nextBoot.netState, new Set()));
    setLastCommandError(null);
    setAttemptId(createAttemptId('cli'));
    setResetIndex(0);
    setSelectedLinkIndex(null);
    setActiveTrace(null);
    setPcPingOutput(null);
    setReceiptStatus(null);
    setHostShells(nextBoot.hostShells);
    setInput('');
    setCommandHistoryByDevice({});
    setHistoryIdx(-1);
    setOutputHistoryByDevice({ [nextBoot.selectedNodeId]: nextBoot.initialLines });
  }, [activeBundle]);

  useEffect(() => {
    scrollTerminalToBottom(isMobile);
  }, [lines, selectedNodeId, isFullscreen, isMobile, mobileDockTab, scrollTerminalToBottom]);

  // Immediately scroll terminal to bottom whenever iOS/mobile visualViewport shrinks (keyboard opens)
  useEffect(() => {
    if (typeof window === 'undefined' || !isMobile) return;
    const handleVvChange = () => {
      window.requestAnimationFrame(() => scrollTerminalToBottom(true));
      window.setTimeout(() => scrollTerminalToBottom(true), 120);
    };
    window.addEventListener('netops:vv-change', handleVvChange);
    return () => window.removeEventListener('netops:vv-change', handleVvChange);
  }, [isMobile, scrollTerminalToBottom]);

  // Auto-focus terminal input immediately on entering fullscreen cockpit
  useEffect(() => {
    if (!isFullscreen) return;
    const id = window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(id);
  }, [isFullscreen]);

  const clearConsoleView = useCallback((deviceId = selectedNodeId) => {
    setOutputHistoryByDevice((prev) => ({ ...prev, [deviceId]: [] }));
  }, [selectedNodeId]);

  const resetEngineCore = useCallback(
    (
      bannerText = 'Стенд сброшен к исходному состоянию (все консоли и истории команд очищены).',
      clearScreen = true
    ) => {
      clearCliSession(activeBundle.scenario.id);
      saveTopologyPositions(activeBundle.scenario.id, {});
      hasPersistedEditsRef.current = false;
      const fresh = createWorkbenchEngine(activeBundle.scenario);
      let st = fresh.getState();
      if (liveLogsEnabled) {
        st = seedLogsIntoNetworkState(activeBundle.scenario, st);
        fresh.setState(st);
      }
      engineRef.current = fresh;
      liveLogTickRef.current = 0;
      setNetState(st);
      setSelectedNodeId(st.activeDeviceId);
      setCompletedStepIds(advanceWorkbenchStepProgress(activeBundle.scenario, st, new Set()));
      setLastCommandError(null);
      setResetIndex((r) => r + 1);
      setActiveTrace(null);
      setPcPingOutput(null);
      setReceiptStatus(null);
      setHostShells({});
      setInput('');
      setCommandHistoryByDevice({});
      setHistoryIdx(-1);
      if (clearScreen) {
        setOutputHistoryByDevice({
          [st.activeDeviceId]: [{ id: ++lineIdRef.current, kind: 'info', text: bannerText }],
        });
      } else {
        appendLines([{ kind: 'info', text: bannerText }], st.activeDeviceId);
      }
    },
    [activeBundle.scenario, appendLines, liveLogsEnabled]
  );

  const handleModeSwitch = useCallback(
    (nextMode: TrainingMode) => {
      if (nextMode === 'exam') {
        resetEngineCore(
          'Режим проверки: стенд сброшен, консоль и история команд очищены. Выполните задание без подсказок и нажмите «Зафиксировать и проверить».',
          true
        );
      } else if (nextMode === 'drill') {
        resetEngineCore(
          'Режим отработки: стенд сброшен, консоль и история команд очищены. Подсказки скрыты — выполняйте настройку по памяти.',
          true
        );
      } else {
        // Switching to Learn also clears scrollback & ArrowUp history so previous session inputs don't clutter or spoil
        setCommandHistoryByDevice({});
        setHistoryIdx(-1);
        setInput('');
        setLastCommandError(null);
        setOutputHistoryByDevice({
          [selectedNodeId]: [{
            id: ++lineIdRef.current,
            kind: 'info',
            text: 'Режим обучения: все консоли и истории команд очищены. Включены пошаговые подсказки.',
          }],
        });
      }
      window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    },
    [resetEngineCore, selectedNodeId]
  );

  const { observation, results: goalResults } = useMemo(
    () => buildCliObservation(activeBundle.scenario, netState, attemptId, resetIndex),
    [activeBundle.scenario, netState, attemptId, resetIndex]
  );

  const hasGoals = activeBundle.scenario.goals.length > 0;

  const getGoalsSnapshot = useCallback(() => {
    const current = buildCliObservation(
      activeBundle.scenario,
      engineRef.current.getState(),
      attemptId,
      resetIndex
    );
    return current.results.map((g, idx) => ({
      id: `goal-${idx}`,
      label: eltexActive ? activeBundle.scenario.examGoalLabels?.[idx] ?? g.detail : g.detail,
      passed: g.passed,
    }));
  }, [activeBundle.scenario, attemptId, resetIndex, eltexActive]);

  const recordReceiptNow = useCallback(
    (stateToCheck: NetworkState) => {
      const check = buildCliObservation(activeBundle.scenario, stateToCheck, attemptId, resetIndex);
      if (check.observation.passed) {
        const saved = savePracticeReceipt(check.observation);
        if (saved.ok) {
          setReceiptStatus('Локальная квитанция записана (credit: none · netops-academy-practice-receipts-v1:)');
          setCompletedIds((prev) => new Set([...prev, activeBundle.scenario.id]));
          onReceiptSaved();
        }
      }
    },
    [activeBundle.scenario, attemptId, resetIndex, onReceiptSaved]
  );

  const training = useTrainingSession({
    scenarioKey: activeBundle.scenario.id,
    difficulty: activeBundle.scenario.difficulty,
    hasGoals,
    goalCount: activeBundle.scenario.goals.length,
    onResetLab: () =>
      resetEngineCore(
        'Режим проверки: стенд сброшен, консоль и история команд очищены. Выполните задание без подсказок и нажмите «Зафиксировать и проверить».',
        true
      ),
    onModeSwitch: handleModeSwitch,
    getGoalsSnapshot,
    onExamPassed: () => recordReceiptNow(engineRef.current.getState()),
  });

  const isDrill = training.mode === 'drill';
  const drill = useDrillGuidance(isDrill, activeBundle.scenario.id, resetIndex, observation.passed);
  const terminalLocked = false;

  const persistCliNow = useCallback(
    (
      nextNetState: NetworkState,
      nextNodeId: string,
      nextShells: Record<string, LinuxHostState>
    ) => {
      if (training.mode === 'exam') return;
      if (hydratedScenarioIdRef.current !== activeBundle.scenario.id) return;
      hasPersistedEditsRef.current = true;
      saveCliSession(activeBundle.scenario.id, nextNetState, nextNodeId, nextShells);
    },
    [activeBundle.scenario.id, training.mode]
  );

  // Backup persistence effect (strictly guarded against stale pre-hydration or pre-switch netState!)
  useEffect(() => {
    if (training.mode === 'exam') return;
    if (!hasPersistedEditsRef.current) return;
    if (hydratedScenarioIdRef.current !== activeBundle.scenario.id) return;
    if (netState !== engineRef.current.getState()) return;
    saveCliSession(activeBundle.scenario.id, netState, selectedNodeId, hostShells);
  }, [activeBundle.scenario.id, training.mode, netState, selectedNodeId, hostShells]);

  // Static exam criteria labels derived strictly from the scenario definition (never live state)
  const staticGoalCriteria = useMemo(
    () =>
      activeBundle.scenario.goals.map((g, idx) => ({
        id: `goal-${idx}`,
        label: activeBundle.scenario.examGoalLabels?.[idx] ?? describeGoalCriterion(g, activeBundle.scenario.initialState),
        passed: false,
      })),
    [activeBundle.scenario]
  );

  // Criteria list rendered in normal panel and HUD:
  // - Running exam: static criteria only (zero live state leakage)
  // - Locked exam: strictly frozen verdict goals
  // - Learn / Drill: live GoalEvaluator details
  const displayedGoals = useMemo(() => {
    if (training.mode === 'exam') {
      if (!training.showLiveGoalStatus) return staticGoalCriteria;
      if (training.verdict) return training.verdict.goals;
      return staticGoalCriteria;
    }
    return goalResults.map((g, idx) => ({
      id: `goal-${idx}`,
      label: eltexActive ? staticGoalCriteria[idx]?.label ?? g.detail
        : isDrill ? drillGoalLabel('goal-' + idx, g.detail) : g.detail,
      passed: g.passed,
    }));
  }, [training.mode, training.showLiveGoalStatus, training.verdict, staticGoalCriteria, goalResults, isDrill, eltexActive]);

  const selectedDevice = netState.devices[selectedNodeId] ?? netState.devices[netState.activeDeviceId];
  const isLinuxNode = selectedDevice?.vendor === 'linux-host';
  const isEltexNode = selectedDevice?.vendor === 'eltex-mes';
  const mixedConsole = Boolean(activeBundle.scenario.mixedConsole);
  const modelHostDefaultRoute = activeBundle.scenario.id === 'l3-router-on-a-stick';

  // Periodic live diagnostic syslog & active debug ticker (runs every 6s when Live Logs ON)
  useEffect(() => {
    if (activeBundle.scenario.mixedConsole || activeBundle.scenario.vendor !== 'cisco-ios' || !liveLogsEnabled || terminalLocked || isLinuxNode) return;
    const timer = window.setInterval(() => {
      const curState = engineRef.current.getState();
      const devId = curState.activeDeviceId;
      const entries = generateLiveDiagnosticTick(
        activeBundle.scenario,
        curState,
        devId,
        liveLogTickRef.current++
      );
      if (entries.length === 0) return;
      const nextState = appendDeviceSyslogs(curState, devId, entries);
      engineRef.current.setState(nextState);
      setNetState(nextState);
      if (nextState.devices[devId]?.syslogRuntime?.terminalMonitor) {
        appendLines(
          entries.map((entry) => ({
            kind: syslogToTerminalKind(entry),
            text: entry.formatted,
          })),
          devId
        );
      }
    }, 6000);
    return () => window.clearInterval(timer);
  }, [liveLogsEnabled, terminalLocked, isLinuxNode, activeBundle.scenario, appendLines]);

  const handleToggleLiveLogs = useCallback(() => {
    if (activeBundle.scenario.mixedConsole || activeBundle.scenario.vendor !== 'cisco-ios' || drill.finished) return;
    setLiveLogsEnabled((prev) => {
      const next = !prev;
      if (next) {
        const curState = engineRef.current.getState();
        const seeded = seedLogsIntoNetworkState(activeBundle.scenario, curState);
        engineRef.current.setState(seeded);
        setNetState(seeded);
        appendLines([
          {
            kind: 'syslog-info',
            text: isDrill ? '● Живые логи: ВКЛ · буфер Cisco Syslog активен.'
              : '● Живые логи: ВКЛ · буфер Cisco Syslog активен. Введите "terminal monitor" для вывода в консоль или "show logging" для просмотра буфера.',
          },
        ]);
      } else {
        appendLines([
          {
            kind: 'info',
            text: isDrill ? 'Живые логи: ВЫКЛ · фоновая генерация приостановлена, накопленный буфер сохранён.'
              : 'Живые логи: ВЫКЛ · фоновая генерация syslog приостановлена (накопленный буфер доступен в "show logging").',
          },
        ]);
      }
      return next;
    });
  }, [activeBundle.scenario, appendLines, selectedNodeId, drill.finished, isDrill]);

  const currentLinuxState = useMemo(() => {
    if (!isLinuxNode || !selectedDevice) return null;
    const base = hostShells[selectedDevice.id] ?? buildVirtualLinuxForHost(netState, selectedDevice.id, modelHostDefaultRoute);
    return projectLiveCarrierToLinuxHost(netState, selectedDevice.id, base);
  }, [hostShells, isLinuxNode, modelHostDefaultRoute, netState, selectedDevice]);

  const currentPrompt = isLinuxNode
    ? `root@${selectedDevice.hostname.toLowerCase()}:${currentLinuxState?.cwd ?? '/root'}#`
    : engineRef.current.getPrompt();

  const compactSnapshot = useMemo(
    () => buildCompactCliSnapshot(activeBundle.scenario, netState, attemptId, resetIndex),
    [activeBundle.scenario, netState, attemptId, resetIndex]
  );
  const budgetMetrics = useMemo(() => measureJsonStateBudget(compactSnapshot.state), [compactSnapshot]);
  const stpSnapshot = useMemo(() => getSpanningTreeSnapshot(netState), [netState]);

  const allCiscoDevices = useMemo(
    () => Object.values(netState.devices).filter((d) =>
      mixedConsole ? d.vendor === 'cisco-ios' || d.vendor === 'eltex-mes' : d.vendor === activeBundle.scenario.vendor),
    [netState, activeBundle.scenario.vendor, mixedConsole]
  );
  const allLinuxHosts = useMemo(
    () => Object.values(netState.devices).filter((d) => d.vendor === 'linux-host'),
    [netState]
  );

  function handleSelectNode(nodeId: string, keepTopologyFocus = false) {
    const dev = netState.devices[nodeId];
    if (!dev) return;
    if (nodeId === selectedNodeId) {
      if (!keepTopologyFocus) inputRef.current?.focus({ preventScroll: true });
      return;
    }
    setSelectedNodeId(nodeId);
    setInput('');
    setHistoryIdx(-1);
    setLastCommandError(null);
    if (engineRef.current.selectDevice(nodeId)) {
      const st = engineRef.current.getState();
      setNetState(st);
      setCompletedStepIds((prev) => advanceWorkbenchStepProgress(activeBundle.scenario, st, prev));
    }
    const welcome: TerminalLine = {
      id: ++lineIdRef.current,
      kind: 'info',
      text: dev.vendor === 'cisco-ios'
        ? `Открыта консоль Cisco IOS · ${dev.hostname}`
        : dev.vendor === 'eltex-mes' ? `Открыта консоль Eltex MES · ${dev.hostname}`
          : `Открыт Linux-терминал · ${dev.hostname}`,
    };
    setOutputHistoryByDevice((prev) => prev[nodeId] ? prev : { ...prev, [nodeId]: [welcome] });
    if (activeBundle.isSandbox) persistCliNow(engineRef.current.getState(), nodeId, hostShellsRef.current);
    if (!keepTopologyFocus) inputRef.current?.focus({ preventScroll: true });
  }

  function handleTopologyEdit(next: NetworkState, select?: string) {
    if (!activeBundle.isSandbox || training.mode === 'exam' || drill.finished) return;
    const engine = engineRef.current;
    const previous = engine.getState().devices;
    engine.setState(next);
    const requestedId = select ?? selectedNodeId;
    const nodeId = next.devices[requestedId] ? requestedId : next.activeDeviceId;
    if (next.devices[nodeId]?.vendor === 'cisco-ios') engine.selectDevice(nodeId);
    const updated = engine.getState();
    const keepDevice = (id: string) => Boolean(updated.devices[id] && previous[id]);
    const shells = Object.fromEntries(Object.entries(hostShellsRef.current).filter(([id]) => updated.devices[id]));
    setNetState(updated);
    setSelectedNodeId(nodeId);
    if (nodeId !== selectedNodeId) {
      setInput('');
      setHistoryIdx(-1);
    }
    setOutputHistoryByDevice((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => keepDevice(id))));
    setCommandHistoryByDevice((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => keepDevice(id))));
    setHostShells(shells);
    setSelectedLinkIndex(null);
    setActiveTrace(null);
    setPcPingOutput(null);
    setLastCommandError(null);
    if (select && updated.devices[select] && !previous[select]) appendLines([{ kind: 'info', text: `Добавлен узел ${updated.devices[select].hostname}.` }], select);
    persistCliNow(updated, nodeId, shells);
  }

  function handleResetClick() {
    if (training.mode === 'exam') {
      training.restartExam();
    } else {
      resetEngineCore();
    }
  }

  function handleToggleLink(linkIndex: number) {
    if (terminalLocked) return;
    const link = netState.links[linkIndex];
    if (!link) return;
    const nextUp = !link.up;
    engineRef.current.setLinkState(linkIndex, nextUp);
    setActiveTrace(null);
    let updated = engineRef.current.getState();
    if (liveLogsEnabled) {
      for (const [devId, ifName] of [
        [link.a, link.aIf],
        [link.b, link.bIf],
      ] as const) {
        const dev = updated.devices[devId];
        if (!dev || dev.vendor !== 'cisco-ios') continue;
        const hasBfd = Boolean(dev.interfaces[ifName]?.bfd || dev.ospf?.bfdAllInterfaces);
        const linkEntries = emitLinkToggleSyslogs(devId, ifName, nextUp, hasBfd);
        updated = appendDeviceSyslogs(updated, devId, linkEntries);
        if (devId === updated.activeDeviceId && updated.devices[devId]?.syslogRuntime?.terminalMonitor) {
          appendLines(linkEntries.map((entry) => ({
            kind: syslogToTerminalKind(entry),
            text: entry.formatted,
          })), devId);
        }
      }
      engineRef.current.setState(updated);
    }
    setNetState(updated);
    persistCliNow(updated, selectedNodeId, hostShellsRef.current);
    setCompletedStepIds((prev) => advanceWorkbenchStepProgress(activeBundle.scenario, updated, prev));
    appendLines([
      {
        kind: 'info',
        text: `L1-инъекция: линк ${link.a} (${link.aIf}) ↔ ${link.b} (${link.bIf}) переведён в ${nextUp ? 'UP' : 'DOWN'}. CST Spanning Tree пересчитан.`,
      },
    ]);
  }

  function evaluateHostPing(hostId: string, targetIp: string) {
    const directLink = findDirectIpv4Link(netState, hostId, targetIp);
    if (directLink !== -1) {
      const link = netState.links[directLink];
      const peer = link.a === hostId ? link.b : link.a;
      const summary = 'Прямая доставка по активному IPv4-линку.';
      setActiveTrace({
        fromId: hostId, toId: peer, reachable: true, summary,
        hops: [{ fromId: hostId, toId: peer, linkIndex: directLink, status: 'forwarded', note: summary }],
      });
      return { ok: true, detail: summary };
    }
    const target = Object.values(netState.devices).find(
      (device) => device.vendor === 'linux-host' &&
        Object.values(device.interfaces).some((iface) => iface.ipv4?.address === targetIp)
    );
    if (!target) {
      // Check if targetIp belongs to a Cisco router/SVI interface (e.g. default gateway 10.10.10.1)
      let gwDev: DeviceState | undefined;
      let gwIf: DeviceState["interfaces"][string] | undefined;
      for (const dev of Object.values(netState.devices)) {
        if (dev.vendor === "linux-host") continue;
        for (const ifc of Object.values(dev.interfaces)) {
          if (ifc.ipv4?.address === targetIp) {
            gwDev = dev;
            gwIf = ifc;
            break;
          }
        }
        if (gwDev) break;
      }
      if (gwDev && gwIf) {
        const hostLinkIdx = netState.links.findIndex((l) => l.a === hostId || l.b === hostId);
        const hostLink = hostLinkIdx >= 0 ? netState.links[hostLinkIdx] : undefined;
        const swId = hostLink ? (hostLink.a === hostId ? hostLink.b : hostLink.a) : undefined;
        const swHostIfName = hostLink ? (hostLink.a === hostId ? hostLink.bIf : hostLink.aIf) : undefined;
        const swDev = swId ? netState.devices[swId] : undefined;
        const hostVlan = swDev && swHostIfName ? swDev.interfaces[swHostIfName]?.switchport?.accessVlan ?? 1 : 1;
        const parentIfName = gwIf.name.includes(".") ? gwIf.name.split(".")[0] : gwIf.name;
        const parentIf = gwDev.interfaces[parentIfName];
        const swToGwIdx = swId
          ? netState.links.findIndex((l) => (l.a === swId && l.b === gwDev!.id) || (l.b === swId && l.a === gwDev!.id))
          : -1;
        const swToGw = swToGwIdx >= 0 ? netState.links[swToGwIdx] : undefined;
        const swTrunkIfName = swToGw && swId ? (swToGw.a === swId ? swToGw.aIf : swToGw.bIf) : undefined;
        const swTrunkIf = swDev && swTrunkIfName ? swDev.interfaces[swTrunkIfName] : undefined;
        const targetVlan = gwIf.dot1qVlan ?? hostVlan;

        const failTrace = (reason: string, hopIdx: number, from: string, to: string) => {
          setActiveTrace({
            fromId: hostId,
            toId: gwDev!.id,
            reachable: false,
            summary: reason,
            hops: [
              ...(hostLinkIdx >= 0 && hopIdx !== hostLinkIdx && swId
                ? [{ fromId: hostId, toId: swId, linkIndex: hostLinkIdx, status: "forwarded" as const, note: `VLAN ${hostVlan}` }]
                : []),
              { fromId: from, toId: to, linkIndex: hopIdx, status: "blocked" as const, note: reason },
            ],
          });
          return { ok: false, detail: reason };
        };

        if (!swId || !swDev || !swToGw || swToGwIdx < 0 || !swTrunkIf) {
          return { ok: false, detail: `Нет маршрута до шлюза ${targetIp}.` };
        }
        if (!parentIf?.adminUp || !gwIf.adminUp) {
          return failTrace(`Порт ${gwDev.hostname} ${parentIfName} выключен (administratively down).`, swToGwIdx, swId, gwDev.id);
        }
        if (!swTrunkIf.adminUp) {
          return failTrace(`Порт ${swDev.hostname} ${swTrunkIfName} выключен.`, swToGwIdx, swId, gwDev.id);
        }
        if (gwIf.dot1qVlan !== undefined) {
          if (swTrunkIf.switchport?.mode !== "trunk") {
            return failTrace(`${swDev.hostname} ${swTrunkIfName} не в режиме trunk — тегированный трафик VLAN ${targetVlan} не проходит.`, swToGwIdx, swId, gwDev.id);
          }
          const allowed = swTrunkIf.switchport.trunkAllowed;
          if (allowed && allowed.length > 0 && !allowed.includes(hostVlan)) {
            return failTrace(`VLAN ${hostVlan} не разрешена на trunk ${swDev.hostname} ${swTrunkIfName}.`, swToGwIdx, swId, gwDev.id);
          }
          if (hostVlan !== targetVlan) {
            return failTrace(`Несовпадение VLAN: хост в VLAN ${hostVlan}, а интерфейс ${gwDev.hostname} ${gwIf.name} ожидает VLAN ${targetVlan}.`, swToGwIdx, swId, gwDev.id);
          }
        }
        const okMsg = `Шлюз ${gwDev.hostname} (${targetIp}) отвечает по VLAN ${hostVlan}.`;
        setActiveTrace({
          fromId: hostId,
          toId: gwDev.id,
          reachable: true,
          summary: okMsg,
          hops: [
            { fromId: hostId, toId: swId, linkIndex: hostLinkIdx, status: "forwarded", note: `VLAN ${hostVlan}` },
            { fromId: swId, toId: gwDev.id, linkIndex: swToGwIdx, status: "forwarded", note: okMsg },
          ],
        });
        return { ok: true, detail: okMsg };
      }
      return { ok: false, detail: `Нет прямого IPv4-пути к ${targetIp}.` };
    }
    const trace = traceNetworkPath(netState, hostId, target.id);
    setActiveTrace(trace);
    if (eltexActive && trace.reachable) {
      const before = engineRef.current.getState();
      const after = recordEltexHostProbe(before, hostId, target.id);
      if (after !== before) {
        engineRef.current.setState(after);
        setNetState(after);
        setCompletedStepIds(prev => advanceWorkbenchStepProgress(activeBundle.scenario, after, prev));
      }
    }
    return { ok: trace.reachable, detail: trace.summary };
  }

  function runCommandLine(raw: string) {
    if (terminalLocked || training.checkExamExpiredBeforeCommand()) return;
    const trimmed = raw.trim();
    if (!trimmed) {
      // At the Eltex overwrite prompt, bare Enter accepts the documented default N.
      if (isEltexNode && isEltexSavePending(engineRef.current)) {
        appendLines([{ kind: 'output', text: engineRef.current.execute('').output }]);
        setInput('');
      }
      return;
    }

    const deviceId = selectedNodeId;
    setCommandHistoryByDevice((prev) => ({
      ...prev,
      [deviceId]: [trimmed, ...(prev[deviceId] ?? EMPTY_COMMAND_HISTORY).filter((h) => h !== trimmed)].slice(0, 40),
    }));
    setHistoryIdx(-1);

    // Bare "clear" clears only the UI buffer; IOS "clear …" commands still reach the engine.
    if (/^clear$/i.test(trimmed)) {
      clearConsoleView(deviceId);
      setInput('');
      return;
    }

    if (isLinuxNode && currentLinuxState && selectedDevice) {
      const { nextState, result } = executeLinuxCommand(currentLinuxState, trimmed, {
        externalPing: (targetIp) => evaluateHostPing(selectedDevice.id, targetIp),
      });
      if (result.cleared) {
        clearConsoleView(deviceId);
      } else {
        const out: Omit<TerminalLine, 'id'>[] = [{ kind: 'cmd', prompt: currentPrompt, command: trimmed, text: '' }];
        if (result.stdout.length) out.push({ kind: 'output', text: result.stdout.join('\n') });
        if (result.stderr.length) out.push({ kind: 'error', text: result.stderr.join('\n') });
        appendLines(out, deviceId);
      }
      const nextShellsMap = { ...hostShellsRef.current, [selectedDevice.id]: nextState };
      setHostShells(nextShellsMap);

      // Sync Linux NIC adminUp / IPv4 changes back into NetworkState so topology & reachability stay live
      const linuxNic = nextState.interfaces.find((i) => i.name !== 'lo');
      let latestNet = engineRef.current.getState();
      if (linuxNic && result.mutated) {
        const curNet = engineRef.current.getState();
        const hostDev = curNet.devices[selectedDevice.id];
        const existingNic = hostDev?.interfaces[linuxNic.name] ?? Object.values(hostDev?.interfaces ?? {})[0];
        if (hostDev && existingNic) {
          const updatedNet: NetworkState = {
            ...curNet,
            devices: {
              ...curNet.devices,
              [hostDev.id]: {
                ...hostDev,
                ...(modelHostDefaultRoute ? {
                  routes: nextState.routes
                    .filter(route => route.destination === 'default' && route.gateway)
                    .map(route => ({ prefix: '0.0.0.0', prefixLen: 0, nextHop: route.gateway! })),
                } : {}),
                interfaces: {
                  ...hostDev.interfaces,
                  [existingNic.name]: {
                    ...existingNic,
                    adminUp: linuxNic.adminUp,
                    ipv4: linuxNic.ipv4
                      ? {
                          address: linuxNic.ipv4.address,
                          prefix: linuxNic.ipv4.prefix,
                          mask: [0, 8, 16, 24].map((offset) => {
                            const bits = Math.max(0, Math.min(8, linuxNic.ipv4!.prefix - offset));
                            return 256 - 2 ** (8 - bits);
                          }).join('.'),
                        }
                      : undefined,
                  },
                },
              },
            },
          };
          engineRef.current.setState(updatedNet);
          latestNet = engineRef.current.getState();
          setNetState(latestNet);
        }
      }
      persistCliNow(latestNet, selectedDevice.id, nextShellsMap);
      setInput('');
      return;
    }

    const stateBefore = engineRef.current.getState();
    const promptBefore = engineRef.current.getPrompt();
    const modeBefore = stateBefore.devices[selectedNodeId]?.modeCtx.mode ?? 'exec';
    const res = engineRef.current.execute(trimmed);
    let updated = engineRef.current.getState();

    const reactiveLines: Omit<TerminalLine, 'id'>[] = [];
    if (!res.error && liveLogsEnabled) {
      const reactive = emitReactiveSyslogs(stateBefore, updated, updated.activeDeviceId, trimmed, res.commandId);
      if (reactive.length > 0) {
        updated = appendDeviceSyslogs(updated, updated.activeDeviceId, reactive);
        engineRef.current.setState(updated);
        if (updated.devices[updated.activeDeviceId]?.syslogRuntime?.terminalMonitor) {
          for (const entry of reactive) {
            reactiveLines.push({ kind: syslogToTerminalKind(entry), text: entry.formatted });
          }
        }
      }
    }

    setNetState(updated);
    persistCliNow(updated, selectedNodeId, hostShellsRef.current);
    setCompletedStepIds((prev) => advanceWorkbenchStepProgress(activeBundle.scenario, updated, prev));

    if (res.error) {
      setLastCommandError({
        command: trimmed,
        output: res.output || '% Invalid input detected.',
        prompt: promptBefore,
        mode: modeBefore,
      });
    } else {
      setLastCommandError(null);
    }

    const out: Omit<TerminalLine, 'id'>[] = [{ kind: 'cmd', prompt: promptBefore, command: trimmed, text: '' }];
    if (res.output) {
      out.push({ kind: res.error ? 'error' : 'output', text: res.output });
    }
    if (reactiveLines.length > 0) {
      out.push(...reactiveLines);
    }
    appendLines(out, deviceId);

    const pingMatch = trimmed.match(/^ping\s+(\d+\.\d+\.\d+\.\d+)/i);
    if (pingMatch) {
      const targetIp = pingMatch[1];
      const peerDev = Object.values(updated.devices).find((d) =>
        Object.values(d.interfaces).some((i) => i.ipv4?.address === targetIp)
      );
      if (peerDev && peerDev.id !== updated.activeDeviceId) {
        setActiveTrace(traceNetworkPath(updated, updated.activeDeviceId, peerDev.id));
      }
    }

    if (training.mode !== 'exam' && !receiptStatus) {
      recordReceiptNow(updated);
    }
    setInput('');
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (terminalLocked) return;

    if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      clearConsoleView();
      return;
    }

    if (e.key === '?' && !isLinuxNode) {
      e.preventDefault();
      const promptNow = engineRef.current.getPrompt();
      const helpText = engineRef.current.help(input);
      appendLines([
        { kind: 'cmd', prompt: promptNow, command: `${input}?`, text: '' },
        { kind: 'output', text: helpText },
      ]);
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      if (isLinuxNode && currentLinuxState) {
        const comp = completeLinuxInput(currentLinuxState, input);
        if (comp.line !== input) setInput(comp.line);
        else if (comp.options.length > 1) {
          appendLines([{ kind: 'info', text: `Варианты: ${comp.options.join('  ')}` }]);
        }
      } else {
        const comp = engineRef.current.complete(input);
        if (comp.completed && comp.completed !== input) setInput(comp.completed);
        else if (comp.candidates.length > 1) {
          appendLines([{ kind: 'info', text: `Варианты: ${comp.candidates.join('  ')}` }]);
        }
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!history.length) return;
      const nextIdx = Math.min(historyIdx + 1, history.length - 1);
      setHistoryIdx(nextIdx);
      setInput(history[nextIdx]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIdx <= 0) {
        setHistoryIdx(-1);
        setInput('');
      } else {
        const nextIdx = historyIdx - 1;
        setHistoryIdx(nextIdx);
        setInput(history[nextIdx]);
      }
    }
  }

  function runQuickHostPing(fromId: string, toId: string) {
    const trace = traceNetworkPath(netState, fromId, toId);
    setActiveTrace(trace);
    const fromHost = netState.devices[fromId];
    const toHost = netState.devices[toId];
    const targetIp = toHost ? Object.values(toHost.interfaces)[0]?.ipv4?.address : '';
    const summaryText = `[Ping ${fromHost?.hostname ?? fromId} → ${toHost?.hostname ?? toId}${targetIp ? ` (${targetIp})` : ''}] ${trace.summary}`;
    setPcPingOutput(summaryText);
    appendLines([
      {
        kind: trace.reachable ? 'output' : 'error',
        text: summaryText,
      },
    ], fromId);
  }

  function runInlinePcPingCommand(hostId: string, rawCmd: string) {
    const cleaned = rawCmd.trim();
    if (!cleaned) return;
    const cmdLine = cleaned.toLowerCase().startsWith('ping') ? cleaned : `ping -c 3 ${cleaned}`;
    const baseShell = hostShells[hostId] ?? buildVirtualLinuxForHost(netState, hostId, modelHostDefaultRoute);
    const liveShell = projectLiveCarrierToLinuxHost(netState, hostId, baseShell);
    const { nextState, result } = executeLinuxCommand(liveShell, cmdLine, {
      externalPing: (targetIp) => evaluateHostPing(hostId, targetIp),
    });
    setHostShells((prev) => ({ ...prev, [hostId]: nextState }));
    const combined = [...result.stdout, ...result.stderr].join('\n');
    setPcPingOutput(combined);
    appendLines([
      { kind: 'cmd', prompt: `${netState.devices[hostId]?.hostname ?? hostId}#`, command: cmdLine, text: '' },
      { kind: result.exitCode === 0 ? 'output' : 'error', text: combined },
    ], hostId);
  }

  const passedCount = goalResults.filter((g) => g.passed).length;
  const displayedPassedCount =
    training.mode === 'exam' ? (training.verdict?.passedCount ?? 0) : passedCount;
  const selectedLink = selectedLinkIndex !== null ? netState.links[selectedLinkIndex] : null;

  const dynamicHint = useMemo(
    () =>
      eltexActive || mixedConsole
        ? buildEltexTeachingHint(activeBundle.scenario, completedStepIds, engineRef.current.getPrompt(), lastCommandError)
        : computeDynamicCommandHint(
        activeBundle.scenario,
        netState,
        selectedNodeId,
        completedStepIds,
        lastCommandError
      ),
    [activeBundle.scenario, netState, selectedNodeId, completedStepIds, lastCommandError, eltexActive, mixedConsole]
  );

  // The command coach belongs to Learn. Drill only renders outcome milestones.
  const showDynamicCommandHint = hasGoals && training.mode === 'learn' && dynamicHintsEnabled;
  const showConceptualStepHint = showDynamicCommandHint;
  function renderDynamicHintToggle(surface: 'light' | 'dark') {
    if (!hasGoals || training.mode !== 'learn') return null;
    const isOn = dynamicHintsEnabled;
    const handleToggle = toggleDynamicHints;

    if (surface === 'dark') {
      return (
        <button
          type="button"
          role="switch"
          aria-checked={isOn}
          onClick={handleToggle}
          title={
            isOn
              ? 'Отключить динамические подсказки команд'
              : 'Включить динамические подсказки: покажет только команду для текущего этапа, где вы остановились'
          }
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium rounded border whitespace-nowrap shrink-0 transition-colors ${
            isOn
              ? 'bg-sky-950/90 border-sky-700/80 text-sky-200 hover:bg-sky-900/90'
              : 'bg-slate-800/90 border-slate-700 text-slate-300 hover:text-white hover:bg-slate-700'
          }`}
        >
          {isOn ? (
            <Lightbulb className="w-3 h-3 text-sky-400 shrink-0" />
          ) : (
            <LightbulbOff className="w-3 h-3 text-slate-400 shrink-0" />
          )}
          <span>Подсказки: {isOn ? 'ВКЛ' : 'ВЫКЛ'}</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        role="switch"
        aria-checked={isOn}
        onClick={handleToggle}
        title={
          isOn
            ? 'Выключить динамические подсказки команд'
            : 'Включить динамические подсказки: система определит текущий этап и подскажет нужную команду'
        }
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border whitespace-nowrap shrink-0 transition-colors ${
          isOn
            ? 'bg-[#e7ecf5] dark:bg-sky-950/50 border-[#b8c6e0] dark:border-sky-700 text-[#1e3a8a] dark:text-sky-200 hover:bg-[#dce3f0] dark:hover:bg-sky-900/60'
            : 'bg-[#fcfaf4] dark:bg-slate-900 border-[#cfc6b4] dark:border-slate-700 text-stone-600 dark:text-slate-300 hover:text-stone-900 dark:hover:text-slate-100 hover:bg-[#ede7da] dark:hover:bg-slate-800'
        }`}
      >
        {isOn ? (
          <Lightbulb className="w-3.5 h-3.5 text-[#1e3a8a] dark:text-sky-400 shrink-0" />
        ) : (
          <LightbulbOff className="w-3.5 h-3.5 text-stone-400 shrink-0" />
        )}
        <span>Подсказки команд: {isOn ? 'ВКЛ' : 'ВЫКЛ'}</span>
      </button>
    );
  }

  function handleQuickMonitorToggle() {
    if (training.isExamLocked || selectedDevice?.vendor !== 'cisco-ios') return;
    const isMonOn = Boolean(selectedDevice.syslogRuntime?.terminalMonitor);
    const mode = selectedDevice.modeCtx.mode;
    if (mode === 'exec' || mode === 'privileged') {
      runCommandLine(isMonOn ? 'terminal no monitor' : 'terminal monitor');
      return;
    }
    const curState = engineRef.current.getState();
    const dev = curState.devices[selectedDevice.id];
    if (!dev) return;
    const curRt = dev.syslogRuntime ?? {
      buffer: [],
      terminalMonitor: false,
      activeDebugs: [],
      inspectedLogging: false,
      loggingBufferedSize: 65536,
    };
    const nextState: NetworkState = {
      ...curState,
      devices: {
        ...curState.devices,
        [dev.id]: {
          ...dev,
          syslogRuntime: {
            ...curRt,
            terminalMonitor: !isMonOn,
          },
        },
      },
    };
    engineRef.current.setState(nextState);
    setNetState(nextState);
    appendLines([
      {
        kind: 'syslog-info',
        text: !isMonOn
          ? '% Console/VTY terminal monitor ENABLED — live syslog events will stream here.'
          : '% Console/VTY terminal monitor DISABLED (logs continue recording in buffer).',
      },
    ]);
  }

  function renderLiveLogsControls() {
    if (isLinuxNode) return null;
    if (mixedConsole) return null;
    if (isEltexNode) {
      return <span className="shrink-0 text-[11px] text-slate-400">Живые логи: недоступны в пилоте Eltex</span>;
    }
    const isMonOn = Boolean(selectedDevice?.syslogRuntime?.terminalMonitor);
    const activeDebugCount = selectedDevice?.syslogRuntime?.activeDebugs.length ?? 0;

    return (
      <div className="inline-flex items-center gap-1 shrink-0">
        <button
          type="button"
          role="switch"
          aria-checked={liveLogsEnabled}
          onClick={handleToggleLiveLogs}
          disabled={drill.finished}
          title={
            liveLogsEnabled
              ? 'Отключить динамическую генерацию живых логов Cisco Syslog'
              : isDrill ? 'Включить динамическую генерацию живых логов Cisco Syslog'
              : 'Включить динамический режим: живые логи событий, сбоев и debug (terminal monitor / show logging)'
          }
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium rounded border whitespace-nowrap shrink-0 transition-colors ${
            liveLogsEnabled
              ? 'bg-emerald-950/90 border-emerald-700/80 text-emerald-200 hover:bg-emerald-900/90'
              : 'bg-slate-800/90 border-slate-700 text-slate-300 hover:text-white hover:bg-slate-700'
          }`}
        >
          <Radio
            className={`w-3 h-3 shrink-0 ${
              liveLogsEnabled ? 'text-emerald-400 animate-pulse' : 'text-slate-400'
            }`}
          />
          <span>Живые логи: {liveLogsEnabled ? 'ВКЛ' : 'ВЫКЛ'}</span>
        </button>

        {liveLogsEnabled && training.mode === 'learn' && (
          <button
            type="button"
            onClick={handleQuickMonitorToggle}
            disabled={training.isExamLocked}
            title={
              isMonOn
                ? 'Выключить вывод логов в консоль (terminal no monitor)'
                : 'Включить вывод логов прямо в консоль (terminal monitor)'
            }
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10.5px] font-mono rounded border whitespace-nowrap shrink-0 transition-colors disabled:opacity-40 ${
              isMonOn
                ? 'bg-cyan-950/90 border-cyan-700/80 text-cyan-200 hover:bg-cyan-900/90'
                : 'bg-slate-800/80 border-slate-700 text-slate-400 hover:text-slate-200 hover:bg-slate-700'
            }`}
          >
            <span>mon:{isMonOn ? 'ON' : 'OFF'}</span>
            {activeDebugCount > 0 && (
              <span className="text-violet-300">·dbg:{activeDebugCount}</span>
            )}
          </button>
        )}
      </div>
    );
  }

  const selectedLogBuffer = selectedDevice?.syslogRuntime?.buffer ?? [];
  const selectedLogCount = selectedLogBuffer.length;

  const totalGradedScenarios = useMemo(() => scenarios.filter((s) => !s.isSandbox && s.scenario.goals.length > 0).length, [scenarios]);
  const completedGradedCount = useMemo(
    () => scenarios.filter((s) => !s.isSandbox && completedIds.has(s.scenario.id)).length,
    [scenarios, completedIds]
  );

  // Shared Scenario Select Element grouped by Mastery Tiers
  const renderScenarioSelect = (compactSelect = false) => {
    const grouped = CLI_MASTERY_TIERS.map((tier) => ({
      tier,
      items: (compactSelect ? scenarios : visibleScenarios).filter((s) => s.category === tier.id),
    })).filter((g) => g.items.length > 0);

    return (
      <select
        value={selectedId}
        onChange={(e) => {
          setSelectedId(e.target.value);
          if (!compactSelect) setCatalogOpen(false);
        }}
        aria-label="Выбор сетевого сценария"
        className={`${
          compactSelect
            ? 'w-full max-w-[320px] sm:max-w-[400px] px-2 py-1 text-xs'
            : 'max-w-[320px] sm:max-w-[460px] px-3 py-1.5 text-sm'
        } truncate rounded-md border border-[#cfc6b4] dark:border-[#35312b] bg-[#fcfaf4] dark:bg-[#1b1916] font-medium text-stone-900 dark:text-[#f5f0e6] focus:outline-none focus:ring-2 focus:ring-[#1e3a8a] dark:focus:ring-[#93c5fd]`}
      >
        {grouped.map(({ tier, items }) => (
          <optgroup key={tier.id} label={`${tier.id} · ${tier.rank}`}>
            {items.map((item) => (
              <option key={item.scenario.id} value={item.scenario.id}>
                {completedIds.has(item.scenario.id) ? '✓ ' : ''}
                {eltexActive && eltexPilot && item.scenario.id === baseBundle.scenario.id
                  ? eltexPilot.title
                  : item.scenario.title}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    );
  };

  const rawBrief = activeBundle.scenario.brief ?? activeBundle.scenario.description;
  const taskBrief = isDrill ? drillBrief(rawBrief) : rawBrief;
  const taskDescription = isDrill ? taskBrief : activeBundle.scenario.description;

  // Shared Tasks, Hints & Goals Panel Content
  const renderTasksAndGoals = (summary = false) => (
    <div className="space-y-3 text-xs">
      {!summary && (
        <WorkbenchTaskCondition key={activeBundle.scenario.id} brief={taskBrief} description={taskDescription} />
      )}

      {/* Exam Verdict Panel (appears after submission or timeout) */}
      {training.mode === 'exam' && training.verdict && (
        <ExamVerdictPanel
          verdict={training.verdict}
          onRetry={training.restartExam}
          onReviewInLearn={() => training.switchMode('learn')}
        />
      )}

      {/* Receipt Banner (hidden while exam is still running to avoid spoilers) */}
      {receiptStatus && training.showLiveGoalStatus && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-medium">
          <span>
            {activeBundle.scenario.successMessage} · {receiptStatus}
          </span>
          {nextBundle && (
            <button
              type="button"
              onClick={() => {
                setActiveTierFilter('all');
                setSelectedId(nextBundle.scenario.id);
              }}
              className="px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-500 whitespace-nowrap"
            >
              Следующий урок →
            </button>
          )}
        </div>
      )}

      {/* Dynamic step-by-step walkthrough (Learn only). */}
      {!summary && training.mode === 'learn' && dynamicHint.steps.length > 0 && (
          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-stone-800 dark:text-slate-200">
                  Пошаговый маршрут
                </span>
                <span className="font-mono tabular-nums text-[11px] text-stone-500 dark:text-slate-400">
                  {dynamicHint.completedSteps}/{dynamicHint.totalSteps}
                </span>
              </div>
              {training.mode === 'learn' && renderDynamicHintToggle('light')}
            </div>

            <ol className="space-y-1.5">
              {dynamicHint.steps.map((step) => {
                const isActive = step.active && !dynamicHint.allDone;
                return (
                  <li
                    key={step.id}
                    className={
                      isActive
                        ? 'p-2.5 rounded-md bg-[#eef1f8] dark:bg-sky-950/35 border border-[#c7d3ea] dark:border-sky-800/70 space-y-2'
                        : 'px-2 py-1.5 border-b border-[#ece5d7] dark:border-slate-800/70 last:border-0'
                    }
                  >
                    <div className="flex items-start gap-2">
                      {step.completed ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                      ) : isActive ? (
                        <ArrowRight className="w-3.5 h-3.5 text-[#1e3a8a] dark:text-sky-400 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-stone-300 dark:text-slate-600 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div
                          className={
                            step.completed
                              ? 'text-stone-400 dark:text-slate-500 line-through decoration-stone-300 dark:decoration-slate-700'
                              : isActive
                              ? 'text-stone-900 dark:text-slate-100 font-medium'
                              : 'text-stone-600 dark:text-slate-400'
                          }
                        >
                          <span className="font-mono tabular-nums text-stone-400 dark:text-slate-500 mr-1.5">
                            {String(step.index + 1).padStart(2, '0')}.
                          </span>
                          {step.instruction}
                        </div>

                        {/* ONLY the single active step gets dynamic coaching (zero future spoilers!) */}
                        {isActive && showConceptualStepHint && (
                          <div className="mt-2 space-y-2">
                            {dynamicHint.lastErrorAdvice && (
                              <div className="flex items-start gap-1.5 text-[11.5px] text-amber-800 dark:text-amber-300">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{dynamicHint.lastErrorAdvice}</span>
                              </div>
                            )}

                            <p className="text-[11.5px] text-slate-600 dark:text-slate-300 leading-relaxed">
                              {dynamicHint.activeStepReason}
                            </p>

                            {showDynamicCommandHint ? (
                              dynamicHint.needsDeviceSwitch && dynamicHint.targetDeviceId ? (
                                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Нужное устройство:{' '}
                                    <strong className="font-mono text-slate-800 dark:text-slate-200">
                                      {dynamicHint.targetDeviceHostname}
                                    </strong>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleSelectNode(dynamicHint.targetDeviceId!)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-600 text-white text-[11px] font-medium hover:bg-sky-500 whitespace-nowrap transition-colors"
                                  >
                                    Перейти на {dynamicHint.targetDeviceHostname}
                                  </button>
                                </div>
                              ) : dynamicHint.nextCommand ? (
                                <div className="space-y-1.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded bg-slate-950 text-slate-100 border border-slate-800">
                                    <div className="font-mono text-[11.5px] min-w-0 break-all">
                                      <span className="text-sky-400 select-none mr-1.5">
                                        {dynamicHint.currentPromptContext}
                                      </span>
                                      <span className="text-white font-semibold">
                                        {dynamicHint.nextCommand}
                                      </span>
                                      {dynamicHint.alternativeCommand && (
                                        <span className="text-slate-400 ml-2">
                                          (или {dynamicHint.alternativeCommand})
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {dynamicHint.nextCommandExplanation}
                                    {dynamicHint.upcomingNote && (
                                      <span className="block mt-0.5 text-slate-500 dark:text-slate-400">
                                        Далее: {dynamicHint.upcomingNote}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ) : null
                            ) : (
                              step.conceptualHint && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Направление: {step.conceptualHint}
                                </p>
                              )
                            )}
                          </div>
                        )}

                        {isActive && !showConceptualStepHint && training.mode === 'learn' && (
                          <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            Текущий этап · подсказки выключены — включите «Подсказки команд» выше, если застряли.
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        )}

      {/* Goals List (live pass/fail and dynamic detail text hidden during active exam!) */}
      {!summary && displayedGoals.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-stone-800 dark:text-slate-200">
              {training.mode === 'exam' && training.examPhase === 'running'
                ? 'Критерии проверки (оцениваются после фиксации)'
                : training.mode === 'exam' && training.verdict
                ? 'Зафиксированные результаты проверки'
                : 'Автоматическая проверка целей (GoalEvaluator)'}
            </span>
            {training.showLiveGoalStatus && (
              <span className="font-mono tabular-nums text-[11px] text-stone-500 dark:text-slate-400">
                {displayedPassedCount}/{displayedGoals.length}
              </span>
            )}
          </div>
          <ul className="space-y-1.5">
            {displayedGoals.map((g) => (
              <li key={g.id} className="flex items-start gap-2">
                {!training.showLiveGoalStatus ? (
                  <Lock className="w-3.5 h-3.5 text-stone-400 dark:text-slate-500 shrink-0 mt-0.5" />
                ) : g.passed ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <Circle className="w-3.5 h-3.5 text-stone-300 dark:text-slate-600 shrink-0 mt-0.5" />
                )}
                <span
                  className={
                    !training.showLiveGoalStatus
                      ? 'text-stone-700 dark:text-slate-300'
                      : g.passed
                      ? 'text-emerald-800 dark:text-emerald-300'
                      : 'text-stone-600 dark:text-slate-400'
                  }
                >
                  {g.label}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );

  const desktopTopologyHeight = desktopTopology.size === 'compact'
    ? activeBundle.isSandbox ? 'lg:h-[295px]' : 'lg:h-[225px]'
    : '';
  // Shared Topology Section (used in normal view & Cockpit Topology Dock)
  const renderTopologyBlock = (compactHeight = false) => (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-stone-600 dark:text-slate-300">
          <Layers className="w-3.5 h-3.5 text-[#1e3a8a] dark:text-sky-400" />
          <span>Слой схемы</span>
          <div className="flex items-center gap-1 ml-1 p-0.5 rounded-md bg-[#ede7da] dark:bg-slate-800/80 border border-[#dfd8c8] dark:border-slate-700">
            {(
              [
                ['l1', 'L1'],
                ['vlan', 'VLAN'],
                ['stp', 'STP'],
                ['l3', 'L3 IP'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setOverlay(id)}
                className={`px-2 py-1 text-xs rounded whitespace-nowrap transition-colors ${
                  overlay === id
                    ? 'bg-[#fcfaf4] dark:bg-slate-900 text-stone-900 dark:text-slate-100 shadow-xs'
                    : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {!isDrill && allLinuxHosts.length >= 2 && (() => {
          const first = allLinuxHosts[0];
          const firstSubnet = Object.values(first.interfaces)[0]?.ipv4?.address?.split('.').slice(0, 3).join('.');
          const peer =
            [...allLinuxHosts].reverse().find(
              (h) => h.id !== first.id && Object.values(h.interfaces)[0]?.ipv4?.address?.startsWith(`${firstSubnet}.`)
            ) ?? allLinuxHosts[allLinuxHosts.length - 1];
          return (
            <button
              type="button"
              onClick={() => runQuickHostPing(first.id, peer.id)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:bg-[#ede7da] dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Wifi className="w-3.5 h-3.5 text-[#1e3a8a] dark:text-sky-400" />
              Трасса {first.hostname} → {peer.hostname}
            </button>
          );
        })()}
      </div>

      <div className={`${compactHeight ? 'h-[290px]' : activeBundle.isSandbox ? 'h-[350px] md:h-[430px]' : 'h-[300px] sm:h-[330px]'} ${
        !compactHeight ? desktopTopologyHeight : ''
      }`}>
        <TopologyCanvas
          key={`${activeBundle.scenario.id}:${resetIndex}`}
          positionKey={activeBundle.isSandbox ? activeBundle.scenario.id : undefined}
          desktopSize={!compactHeight && !isFullscreen ? desktopTopology : undefined}
          onChangeOverlay={setOverlay}
          onGoToConsole={() => {
            if (isMobile) setMobileDockTab('terminal');
            else inputRef.current?.focus({ preventScroll: true });
          }}
          onGoToTasks={() => {
            if (isMobile) setMobileDockTab('tasks');
            else if (isFullscreen) setCockpitDockTab('tasks');
            else {
              document.getElementById('network-cli-tasks')?.focus();
            }
          }}
          onEdit={activeBundle.isSandbox && training.mode !== 'exam' ? handleTopologyEdit : undefined}
          state={netState}
          activeDeviceId={selectedNodeId}
          overlay={overlay}
          selectedLinkIndex={selectedLinkIndex}
          activeTrace={activeTrace}
          onSelectDevice={handleSelectNode}
          onSelectLink={(idx) => setSelectedLinkIndex(idx === selectedLinkIndex ? null : idx)}
          compact={compactHeight || isMobile}
        />
      </div>

      {/* Inline «Ping из PC» diagnostic panel when a PC / Linux host is selected */}
      {!isDrill && isLinuxNode && selectedDevice && (
        <div className="px-3.5 py-2.5 rounded-lg bg-[#fcfaf4] dark:bg-slate-900/90 border border-emerald-300/70 dark:border-emerald-800/70 text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-stone-900 dark:text-slate-100">
              <Wifi className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>Ping из {selectedDevice.hostname}</span>
              <span className="font-mono font-normal text-[11px] text-stone-500 dark:text-slate-400">
                ({Object.values(selectedDevice.interfaces)[0]?.ipv4?.address ?? 'без IP'})
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {allLinuxHosts
                .filter((h) => h.id !== selectedDevice.id)
                .map((peer) => {
                  const peerIp = Object.values(peer.interfaces)[0]?.ipv4?.address;
                  return (
                    <button
                      key={peer.id}
                      type="button"
                      onClick={() => runQuickHostPing(selectedDevice.id, peer.id)}
                      className="px-2 py-0.5 text-[11px] font-mono font-medium rounded border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 whitespace-nowrap"
                    >
                      ping {peer.hostname} {peerIp ? `(${peerIp})` : ''}
                    </button>
                  );
                })}
            </div>
          </div>

          {(() => {
            const peerHost = allLinuxHosts.find((h) => h.id !== selectedDevice.id);
            const peerIp =
              peerHost?.interfaces.eth0?.ipv4?.address ??
              (peerHost ? Object.values(peerHost.interfaces).find((i) => i.ipv4)?.ipv4?.address : undefined) ??
              '192.168.10.12';
            const defaultPcPingCmd = `ping -c 3 ${peerIp}`;
            return (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const effectiveCmd = pcPingInput.trim() || defaultPcPingCmd;
                  if (!pcPingInput.trim()) {
                    setPcPingInput(effectiveCmd);
                  }
                  runInlinePcPingCommand(selectedDevice.id, effectiveCmd);
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={pcPingInput}
                  onChange={(e) => setPcPingInput(e.target.value)}
                  placeholder={defaultPcPingCmd}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="flex-1 min-w-0 px-2.5 py-1 text-[16px] md:text-[11.5px] font-mono rounded border border-[#cfc6b4] dark:border-slate-700 bg-white dark:bg-slate-950 text-stone-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1 text-[11px] font-semibold rounded bg-emerald-700 dark:bg-emerald-600 text-white hover:bg-emerald-600 whitespace-nowrap"
                >
                  Ping
                </button>
              </form>
            );
          })()}

          {pcPingOutput && (
            <pre className="p-2 rounded bg-slate-950 text-slate-200 font-mono text-[10.5px] leading-relaxed whitespace-pre-wrap break-words max-h-[110px] overflow-y-auto">
              {pcPingOutput}
            </pre>
          )}
        </div>
      )}

      {selectedLink && selectedLinkIndex !== null && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-[#fcfaf4] dark:bg-slate-900/90 border border-[#dfd8c8] dark:border-slate-800 text-xs">
          <div className="space-y-0.5">
            <div className="font-medium text-stone-900 dark:text-slate-100 font-mono">
              {selectedLink.a} ({selectedLink.aIf}) ↔ {selectedLink.b} ({selectedLink.bIf})
            </div>
            <div className="text-stone-500 dark:text-slate-400">
              Статус:{' '}
              <strong className={selectedLink.up ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                {selectedLink.up ? 'UP' : 'DOWN (обрыв)'}
              </strong>
            </div>
          </div>
          <button
            type="button"
            disabled={training.isExamLocked}
            onClick={() => handleToggleLink(selectedLinkIndex)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium whitespace-nowrap border border-[#cfc6b4] dark:border-slate-700 bg-[#f6f3ea] dark:bg-slate-800 text-stone-800 dark:text-slate-100 hover:bg-[#ede7da] dark:hover:bg-slate-700 disabled:opacity-40"
          >
            <Unplug className="w-3.5 h-3.5" />
            {selectedLink.up ? 'Разорвать линк' : 'Восстановить линк'}
          </button>
        </div>
      )}

      {activeTrace && (
        <div className="px-3.5 py-3 rounded-lg bg-[#fcfaf4] dark:bg-slate-900/90 border border-[#dfd8c8] dark:border-slate-800 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-stone-900 dark:text-slate-100">
              Трасса: {netState.devices[activeTrace.fromId]?.hostname} → {netState.devices[activeTrace.toId]?.hostname}{' '}
              · {activeTrace.reachable ? 'ДОСТИЖИМ' : 'СБРОС'}
            </span>
            <button
              type="button"
              onClick={() => setActiveTrace(null)}
              className="text-stone-500 hover:text-stone-900 dark:hover:text-slate-100"
            >
              Скрыть
            </button>
          </div>
          <p className="text-stone-600 dark:text-slate-300">{activeTrace.summary}</p>
          {activeTrace.hops.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-stone-500 dark:text-slate-400">
              {activeTrace.hops.map((hop, i) => (
                <span key={i}>
                  {i > 0 && ' → '}
                  <span
                    className={
                      hop.status === 'blocked'
                        ? 'text-rose-600 dark:text-rose-400 font-semibold'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }
                  >
                    {hop.fromId}→{hop.toId} ({hop.note})
                  </span>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  // Shared Inspector Detail Content (Ports / STP / Running-Config / Logs / Core)
  const renderInspectorDetail = (tab: 'ports' | 'stp' | 'config' | 'logs' | 'core') => {
    const filteredLogs = selectedLogBuffer.filter((entry) => {
      if (logFilter === 'alerts') return entry.severity <= 4;
      if (logFilter === 'debug') return entry.severity === 7 || entry.source === 'debug';
      return true;
    });
    const isMonOn = Boolean(selectedDevice?.syslogRuntime?.terminalMonitor);
    const activeDebugs = selectedDevice?.syslogRuntime?.activeDebugs ?? [];

    return (
    <div className="text-xs space-y-3">
      {tab === 'ports' && selectedDevice && (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse font-mono text-[11px]">
            <thead>
              <tr className="border-b border-[#dfd8c8] dark:border-slate-800 text-stone-500 dark:text-slate-400">
                <th className="py-1.5 pr-3">Интерфейс</th>
                <th className="py-1.5 pr-3">Admin</th>
                <th className="py-1.5 pr-3">Режим</th>
                <th className="py-1.5 pr-3">VLAN / Allowed</th>
                <th className="py-1.5">IPv4</th>
              </tr>
            </thead>
            <tbody>
              {Object.values(selectedDevice.interfaces).map((iface) => (
                <tr
                  key={iface.name}
                  className="border-b border-[#ece5d7] dark:border-slate-800/60 text-stone-800 dark:text-slate-200"
                >
                  <td className="py-1.5 pr-3 font-medium">{isEltexNode ? iface.name.replace(/^GigabitEthernet/i, 'gi') : iface.name}</td>
                  <td className="py-1.5 pr-3">
                    <span className={iface.adminUp ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                      {iface.adminUp ? 'UP' : 'DOWN'}
                    </span>
                  </td>
                  <td className="py-1.5 pr-3">{iface.switchport?.mode ?? 'routed/l3'}</td>
                  <td className="py-1.5 pr-3">
                    {iface.switchport?.mode === 'access'
                      ? `VLAN ${iface.switchport.accessVlan ?? 1}`
                      : isEltexNode && iface.switchport
                      ? iface.switchport.trunkAllowed?.join(',') || (iface.switchport.trunkAllowed ? 'none' : '—')
                      : iface.switchport?.mode === 'trunk'
                      ? (iface.switchport.trunkAllowed ?? []).join(',') || 'none'
                      : '—'}
                  </td>
                  <td className="py-1.5 tabular-nums">
                    {iface.ipv4 ? `${iface.ipv4.address}/${iface.ipv4.prefix}` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'stp' && (
        <div className="space-y-2 font-mono text-[11px]">
          {Object.entries(stpSnapshot.bridges).map(([id, bridge]) => (
            <div key={id} className="pb-2 border-b border-slate-100 dark:border-slate-800 last:border-0">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {netState.devices[id]?.hostname ?? id} · Priority {bridge.bridgeId.priority} · MAC {bridge.bridgeId.mac}{' '}
                {bridge.rootDevice === id ? '· [ROOT BRIDGE]' : `· Root=${bridge.rootDevice} (cost ${bridge.rootPathCost})`}
              </div>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-slate-600 dark:text-slate-400">
                {Object.entries(bridge.ports).map(([pName, p]) => (
                  <span key={pName}>
                    {pName.replace('FastEthernet', 'Fa')}:{' '}
                    <strong
                      className={
                        p.portState === 'blocking'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }
                    >
                      {p.portRole.toUpperCase()} ({p.portState.toUpperCase()})
                    </strong>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'config' && selectedDevice && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>
              {selectedDevice.vendor !== 'linux-host'
                ? `running-config · ${selectedDevice.hostname}`
                : `Linux Host · ${selectedDevice.hostname}`}
            </span>
            {selectedDevice.vendor !== 'linux-host' && (
              <span
                className={
                  hasUnsavedChanges(selectedDevice)
                    ? 'text-amber-700 dark:text-amber-400 font-medium'
                    : 'text-emerald-700 dark:text-emerald-400 font-medium'
                }
              >
                {hasUnsavedChanges(selectedDevice)
                  ? isEltexNode ? 'Есть несохранённые изменения (write)' : 'Есть несохранённые изменения (wr)'
                  : 'Синхронизировано со startup-config'}
              </span>
            )}
          </div>
          <pre className="p-3 rounded-md bg-slate-950 text-slate-100 font-mono text-[11px] leading-relaxed overflow-x-auto">
            {selectedDevice.vendor !== 'linux-host'
              ? selectedDevice.vendor === 'eltex-mes' ? formatEltexRunningConfig(selectedDevice) : getDeviceRunningConfig(selectedDevice)
              : `# Linux host ${selectedDevice.hostname}\n# Интерфейсы: ${Object.values(selectedDevice.interfaces)
                  .map((i) => `${i.name}=${i.ipv4 ? `${i.ipv4.address}/${i.ipv4.prefix}` : 'unassigned'}`)
                  .join(', ')}`}
          </pre>
        </div>
      )}

      {tab === 'logs' && isEltexNode && (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          В пилоте Eltex MES генерация живых логов и просмотр буфера пока не реализованы.
        </p>
      )}
      {tab === 'logs' && selectedDevice && !isEltexNode && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
              <ScrollText className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
              <span className="font-mono font-medium">{selectedDevice.hostname}</span>
              <span className="text-slate-400">·</span>
              <span
                className={
                  liveLogsEnabled
                    ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                    : 'text-slate-500 dark:text-slate-400'
                }
              >
                Live: {liveLogsEnabled ? 'ВКЛ' : 'ВЫКЛ'}
              </span>
              <span className="text-slate-400">·</span>
              <span
                className={
                  isMonOn
                    ? 'text-cyan-700 dark:text-cyan-400 font-mono'
                    : 'text-slate-500 dark:text-slate-400 font-mono'
                }
              >
                terminal monitor: {isMonOn ? 'ON' : 'OFF'}
              </span>
              {activeDebugs.length > 0 && (
                <>
                  <span className="text-slate-400">·</span>
                  <span className="text-violet-700 dark:text-violet-300 font-mono">
                    debug: {activeDebugs.join(', ')}
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex rounded border border-[#cfc6b4] dark:border-slate-700 overflow-hidden">
                {(
                  [
                    ['all', `Все (${selectedLogBuffer.length})`],
                    ['alerts', 'ERR/WARN'],
                    ['debug', 'DEBUG'],
                  ] as const
                ).map(([fid, flabel]) => (
                  <button
                    key={fid}
                    type="button"
                    onClick={() => setLogFilter(fid)}
                    className={`px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      logFilter === fid
                        ? 'bg-[#1e3a8a] dark:bg-sky-600 text-white'
                        : 'bg-[#fcfaf4] dark:bg-slate-900 text-stone-600 dark:text-slate-300 hover:bg-[#ede7da] dark:hover:bg-slate-800'
                    }`}
                  >
                    {flabel}
                  </button>
                ))}
              </div>

              {!liveLogsEnabled && !isLinuxNode && (
                <button
                  type="button"
                  onClick={handleToggleLiveLogs}
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded bg-emerald-700 text-white hover:bg-emerald-600 transition-colors"
                >
                  <Radio className="w-3 h-3" />
                  Включить Live
                </button>
              )}

              {training.mode !== 'exam' && !isLinuxNode && (
                <>
                  <button
                    type="button"
                    onClick={handleQuickMonitorToggle}
                    className="px-2 py-0.5 text-[11px] font-mono rounded border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:bg-[#ede7da] dark:hover:bg-slate-800 transition-colors"
                  >
                    {isMonOn ? 'terminal no monitor' : 'terminal monitor'}
                  </button>
                  {selectedDevice.modeCtx.mode === 'privileged' && (
                    <button
                      type="button"
                      onClick={() => runCommandLine('clear logging')}
                      title="Очистить буфер логов (clear logging)"
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-600 dark:text-slate-300 hover:bg-[#ede7da] dark:hover:bg-slate-800 transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      Очистить
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="p-3 rounded-md bg-slate-950 font-mono text-[11px] leading-relaxed overflow-x-auto max-h-[210px] overflow-y-auto space-y-1">
            {filteredLogs.length === 0 ? (
              <div className="text-slate-400">
                {selectedLogBuffer.length === 0
                  ? 'Буфер Syslog пока пуст. Включите «Живые логи» в шапке консоли или выполните команды конфигурации.'
                  : 'Нет записей, подходящих под выбранный фильтр.'}
              </div>
            ) : (
              filteredLogs.slice(-60).map((entry) => (
                <div
                  key={entry.id}
                  className={
                    entry.severity <= 3
                      ? 'text-rose-400'
                      : entry.severity === 4
                      ? 'text-amber-300'
                      : entry.severity === 7
                      ? 'text-violet-300'
                      : 'text-cyan-300'
                  }
                >
                  {entry.formatted}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'core' && (
        <div className="space-y-2 font-mono text-[11px]">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-slate-700 dark:text-slate-300">
            <div>
              <div className="text-slate-400">scenarioRef</div>
              <div>
                {compactSnapshot.scenarioRef.id}@{compactSnapshot.scenarioRef.revision}
              </div>
            </div>
            <div>
              <div className="text-slate-400">adapterRef</div>
              <div>
                {compactSnapshot.adapterRef.id}@{compactSnapshot.adapterRef.revision}
              </div>
            </div>
            <div>
              <div className="text-slate-400">JSON Budget (Core ≤ 4096)</div>
              <div className={budgetMetrics.withinCoreLimit ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'}>
                {budgetMetrics.nodes} узлов · depth {budgetMetrics.maxDepth} · str {budgetMetrics.maxStringLength}/1024 · {budgetMetrics.withinCoreLimit ? 'OK' : 'LIMIT'}
              </div>
            </div>
          </div>
          <div className="text-slate-500 dark:text-slate-400 font-sans">
            Наследует исходный файл: <code className="font-mono">{activeBundle.legacyFile}</code>. История терминала вынесена в эфемерный UI-канал.
          </div>
          <pre className="p-2.5 rounded bg-slate-950 text-slate-200 overflow-x-auto max-h-[160px]">
            {JSON.stringify(
              !training.showLiveGoalStatus
                ? {
                    attemptMeta: {
                      attemptId: observation.attemptId,
                      resetIndex: observation.resetIndex,
                      scenarioRef: observation.scenarioRef,
                      adapterRef: observation.adapterRef,
                      topologyRef: observation.topologyRef,
                      examStatus: 'in-progress (результат скрыт до фиксации экзамена)',
                    },
                    snapshotMeta: {
                      schema: compactSnapshot.schema,
                      resetIndex: compactSnapshot.resetIndex,
                      nodes: budgetMetrics.nodes,
                      maxDepth: budgetMetrics.maxDepth,
                      maxStringLength: budgetMetrics.maxStringLength,
                      withinCoreLimit: budgetMetrics.withinCoreLimit,
                    },
                  }
                : {
                    observation:
                      training.mode === 'exam' && training.verdict
                        ? {
                            ...observation,
                            passed: training.verdict.passed,
                            goalIds: training.verdict.goals
                              .filter((g) => g.passed)
                              .map((g) => g.id),
                          }
                        : observation,
                    snapshotMeta: { schema: compactSnapshot.schema, resetIndex: compactSnapshot.resetIndex },
                  },
              null,
              2
            )}
          </pre>
        </div>
      )}
    </div>
    );
  };

  // Shared Interactive Terminal Pane (used in desktop left full-height split, fullscreen cockpit, and mobile shell)
  function renderConsoleContext() {
    return (
      <span
        data-console-device={selectedNodeId}
        className={`min-w-0 truncate font-mono text-[11px] font-semibold ${isLinuxNode ? 'text-emerald-300' : 'text-sky-300'}`}
      >
        {isLinuxNode ? 'Linux' : isEltexNode ? 'Eltex MES' : 'Cisco IOS'} · {selectedDevice?.hostname ?? selectedNodeId}
      </span>
    );
  }

  const renderVendorSwitch = () => eltexPilot && (
    <div role="group" aria-label="Вендор оборудования" className="shrink-0 flex items-center gap-1">
      {(['cisco-ios', 'eltex-mes'] as const).map((id) => {
        const active = id === (eltexActive ? 'eltex-mes' : 'cisco-ios');
        return (
          <button key={id} type="button" aria-pressed={active}
            onClick={() => {
              if (active) return;
              vendorSwitchTarget.current = id === 'eltex-mes' ? eltexPilot.id : baseBundle.scenario.id;
              setSelectedVendor(id);
            }}
            className={`min-h-7 px-2 py-1 rounded text-[11px] font-semibold whitespace-nowrap focus-visible:outline focus-visible:outline-sky-300 ${active
              ? 'bg-sky-800 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'}`}>
            {id === 'cisco-ios' ? 'Cisco IOS' : 'Eltex MES'}
          </button>
        );
      })}
    </div>
  );

  const renderTerminalPane = (fullHeight: boolean, mobileMode = false) => (
    <div
      className={`flex flex-col bg-[#0b1220] text-slate-100 overflow-hidden ${
        fullHeight || mobileMode
          ? 'flex-1 min-h-0'
          : 'flex-1 min-h-[540px] lg:min-h-[680px] rounded-lg border border-[#cfc6b4] dark:border-slate-700 shadow-xs'
      }`}
    >
      {/* Console Device Bar (hidden on mobile because Row 2 of MobileLabShell already renders device tabs) */}
      {!mobileMode && (
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[#10192b] border-b border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <TerminalIcon className={`w-4 h-4 shrink-0 ${isLinuxNode ? 'text-emerald-400' : 'text-sky-400'}`} />
          {renderConsoleContext()}
          {!isLinuxNode && selectedDevice?.modeCtx.mode && (
            <span className="text-[11px] text-slate-400 whitespace-nowrap">({selectedDevice.modeCtx.mode})</span>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap min-w-0 max-w-full">
          <div
            role="group"
            aria-label="Устройства консоли"
            className={`flex items-center gap-1.5 min-w-0 max-w-full ${
              allCiscoDevices.length + allLinuxHosts.length > 6 ? 'basis-full overflow-x-auto pb-1' : 'flex-wrap'
            }`}
          >
            {allCiscoDevices.map((sw) => (
              <button
                key={sw.id}
                type="button"
                onClick={() => handleSelectNode(sw.id)}
                className={`px-2 py-0.5 text-[11px] font-mono rounded shrink-0 whitespace-nowrap transition-colors ${
                  selectedNodeId === sw.id
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {sw.hostname}
              </button>
            ))}
            {allLinuxHosts.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => handleSelectNode(h.id)}
                className={`px-2 py-0.5 text-[11px] font-mono rounded shrink-0 whitespace-nowrap transition-colors ${
                  selectedNodeId === h.id
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-800/80 text-emerald-300 hover:bg-slate-700'
                }`}
              >
                {h.hostname}
              </button>
            ))}
          </div>
          {renderLiveLogsControls()}

          {renderDynamicHintToggle('dark')}

          <button
            type="button"
            onClick={() => {
              clearConsoleView();
              inputRef.current?.focus({ preventScroll: true });
            }}
            title="Очистить экран консоли (Ctrl+L)"
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border border-slate-700 bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white whitespace-nowrap transition-colors"
          >
            <Eraser className="w-3 h-3" />
            <span className="hidden sm:inline">Очистить</span>
          </button>

          {!fullHeight && (
            <button
              type="button"
              onClick={() => setFullscreen(true)}
              title="Открыть консоль на весь экран с компактным заданием и панелью"
              className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded bg-slate-800 text-sky-300 hover:bg-slate-700 hover:text-white whitespace-nowrap transition-colors"
            >
              <Maximize2 className="w-3 h-3" />
              Консоль на весь экран
            </button>
          )}
        </div>
      </div>
      )}

      {mobileMode && (
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 shrink-0 px-2.5 py-1 bg-[#10192b] border-b border-slate-800">
          {renderConsoleContext()}
          {renderDynamicHintToggle('dark')}
          <button
            type="button"
            onClick={() => {
              clearConsoleView();
              inputRef.current?.focus({ preventScroll: true });
            }}
            aria-label="Очистить экран консоли"
            className="inline-flex items-center gap-1 shrink-0 px-2 py-1 text-[11px] font-medium rounded bg-slate-800 text-slate-300 hover:text-white"
          >
            <Eraser className="w-3 h-3" />
            Очистить
          </button>
        </div>
      )}

      {eltexPilot && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 shrink-0 px-2.5 py-1 bg-[#10192b] border-b border-slate-800">
          {renderVendorSwitch()}
          {mobileMode && eltexActive && renderLiveLogsControls()}
        </div>
      )}

      {/* Scrollback Terminal Buffer */}
      <div
        ref={scrollContainerRef}
        className={`font-mono overflow-y-auto cursor-text flex-1 min-h-0 ${
          mobileMode
            ? 'p-2.5 text-[12px] leading-[1.38] space-y-1'
            : fullHeight
            ? 'p-3.5 text-[13px] leading-relaxed space-y-1.5'
            : 'p-3.5 text-[12.5px] leading-relaxed space-y-1.5'
        }`}
        onClick={() => inputRef.current?.focus({ preventScroll: true })}
        role="log"
        aria-label="Вывод терминала NetOps"
        aria-live="polite"
      >
        {lines.map((entry) => (
          <div key={entry.id} className="whitespace-pre-wrap break-words">
            {entry.kind === 'cmd' && (
              <div>
                <span className="text-sky-400 select-none">{entry.prompt} </span>
                <span className="text-white font-medium">{entry.command}</span>
              </div>
            )}
            {entry.kind === 'output' && <div className="text-slate-200">{entry.text}</div>}
            {entry.kind === 'error' && (
              <div className="text-rose-300 flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{entry.text}</span>
              </div>
            )}
            {entry.kind === 'info' && <div className="text-slate-400 text-[11.5px]">{entry.text}</div>}
            {entry.kind === 'syslog-err' && <div className="text-rose-400 text-[11.5px]">{entry.text}</div>}
            {entry.kind === 'syslog-warn' && <div className="text-amber-300 text-[11.5px]">{entry.text}</div>}
            {entry.kind === 'syslog-info' && <div className="text-cyan-300 text-[11.5px]">{
              isDrill && entry.text.startsWith('● Динамический режим Live Syslog')
                ? '● Динамический режим Live Syslog активен.'
                : entry.text
            }</div>}
            {entry.kind === 'syslog-debug' && <div className="text-violet-300 text-[11.5px]">{entry.text}</div>}
          </div>
        ))}
        <div ref={outputEndRef} />
      </div>

      {isDrill && hasGoals && (
        <DrillGuidance
          key={activeBundle.scenario.id + ':' + resetIndex}
          scenarioId={activeBundle.scenario.id}
          vendorHints={eltexActive ? getEltexDrillHints(baseBundle.scenario.id) : undefined}
          finished={drill.finished}
          onFinish={drill.finish}
          onRestart={handleResetClick}
          reference={(activeBundle.scenario.steps ?? []).map((step) => step.hint ?? '')}
        />
      )}
      {!mobileMode && training.mode === 'exam' && <ExamNoticeLine phase={training.examPhase} />}

      {mobileMode && (
        <MobileTerminalQuickKeys
          disabled={terminalLocked}
          showHelpKey={!isLinuxNode}
          onTab={() => {
            if (isLinuxNode && currentLinuxState) {
              const comp = completeLinuxInput(currentLinuxState, input);
              if (comp.line !== input) setInput(comp.line);
              else if (comp.options.length > 1) {
                appendLines([{ kind: 'info', text: `Варианты: ${comp.options.join('  ')}` }]);
              }
            } else {
              const comp = engineRef.current.complete(input);
              if (comp.completed && comp.completed !== input) setInput(comp.completed);
              else if (comp.candidates.length > 1) {
                appendLines([{ kind: 'info', text: `Варианты: ${comp.candidates.join('  ')}` }]);
              }
            }
            inputRef.current?.focus({ preventScroll: true });
          }}
          onHelp={() => {
            if (isLinuxNode) return;
            const helpText = engineRef.current.help(input);
            appendLines([
              { kind: 'cmd', prompt: currentPrompt, command: `${input}?`, text: '' },
              { kind: 'output', text: helpText },
            ]);
            inputRef.current?.focus({ preventScroll: true });
          }}
          onUp={() => {
            if (!history.length) return;
            const nextIdx = Math.min(historyIdx + 1, history.length - 1);
            setHistoryIdx(nextIdx);
            setInput(history[nextIdx]);
            inputRef.current?.focus({ preventScroll: true });
          }}
          onDown={() => {
            if (historyIdx <= 0) {
              setHistoryIdx(-1);
              setInput('');
            } else {
              const nextIdx = historyIdx - 1;
              setHistoryIdx(nextIdx);
              setInput(history[nextIdx]);
            }
            inputRef.current?.focus({ preventScroll: true });
          }}
        />
      )}

      {showDynamicCommandHint && (
        <aside aria-label="Подсказка в консоли"
          className="shrink-0 min-w-0 max-h-24 overflow-y-auto border-t border-slate-800 bg-[#10192b] px-2.5 py-1.5 text-xs text-slate-200">
          <div aria-live="polite">
            {dynamicHint.allDone ? <p>Все шаги выполнены.</p> : (
              <>
                <p className="break-words">
                  <strong className="text-sky-300">Шаг {dynamicHint.activeStepIndex + 1}/{dynamicHint.totalSteps}</strong>
                  {' · '}{dynamicHint.activeStepInstruction}
                </p>
                {dynamicHint.needsDeviceSwitch ? (
                  <p className="mt-0.5 break-words">Нужная консоль: {dynamicHint.targetDeviceHostname ?? dynamicHint.targetDeviceId}.</p>
                ) : dynamicHint.nextCommand && (
                  <code className="mt-0.5 block whitespace-pre-wrap break-words text-sky-200">{dynamicHint.nextCommand}</code>
                )}
              </>
            )}
          </div>
        </aside>
      )}

      {/* Real Keyboard Input Line (16px on mobile <768px prevents iOS Safari auto-zoom!) */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runCommandLine(input);
        }}
        className={`shrink-0 flex items-center gap-2 bg-[#080e1a] border-t border-slate-800 ${
          mobileMode ? 'px-2.5 py-1.5' : 'px-3.5 py-2.5'
        }`}
      >
        <span className="font-mono text-xs text-sky-400 whitespace-nowrap select-none">
          {currentPrompt}
        </span>
        <input
          ref={inputRef}
          type="text"
          value={input}
          disabled={terminalLocked}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (mobileMode) {
              window.requestAnimationFrame(() => scrollTerminalToBottom(true));
              window.setTimeout(() => scrollTerminalToBottom(true), 180);
            }
          }}
          placeholder={
            training.isExamLocked
              ? 'Попытка зафиксирована — нажмите «Новая попытка» или «Обучение»'
              : drill.finished
              ? 'Попытка завершена. Начните заново для новой отработки.'
              : isDrill || mobileMode
              ? 'введите команду...'
              : isLinuxNode
              ? 'ip -br a, ping 10.10.10.12, help'
              : 'show vlan brief, conf t, ? или Tab'
          }
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          enterKeyHint="send"
          spellCheck={false}
          aria-label="Строка ввода команды терминала"
          className="flex-1 min-w-0 bg-transparent text-white font-mono text-[16px] leading-tight md:text-[13px] placeholder:text-slate-500 focus:outline-none disabled:opacity-50"
        />
        {!mobileMode && !isLinuxNode && !terminalLocked && (
          <button
            type="button"
            onClick={() => {
              const helpText = engineRef.current.help(input);
              appendLines([
                { kind: 'cmd', prompt: currentPrompt, command: `${input}?`, text: '' },
                { kind: 'output', text: helpText },
              ]);
              inputRef.current?.focus({ preventScroll: true });
            }}
            title="Контекстная справка Cisco ?"
            className="px-2 py-1 text-xs font-mono rounded bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 shrink-0"
          >
            ?
          </button>
        )}
        <button
          type="submit"
          disabled={terminalLocked}
          onMouseDown={(e) => {
            if (mobileMode) e.preventDefault();
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-sky-600 text-white hover:bg-sky-500 whitespace-nowrap shrink-0 disabled:opacity-40"
        >
          <Play className="w-3 h-3" />
          Enter
        </button>
      </form>
    </div>
  );

  // Universal minimalist workspace for single-vendor, mixed and sandbox scenarios.
  if (activeBundle.scenario.id) {
    const pilotDevices = [...allCiscoDevices, ...allLinuxHosts];
    const goalEvalState = eltexActive
      ? projectEltexPilotGoalState(activeBundle.scenario, netState)
      : netState;
    const isLiveLogScenario = Boolean(
      liveLogsEnabled ||
      (!eltexActive &&
        ((activeBundle.scenario.concepts ?? []).some((c) =>
          /log|syslog|debug|triage|incident/i.test(c)
        ) ||
          /lives*syslog|лог/i.test(activeBundle.scenario.title) ||
          selectedLogCount > 0))
    );
    const activeTierMeta =
      activeTierFilter === "all"
        ? undefined
        : CLI_MASTERY_TIERS.find((t) => t.id === activeTierFilter);
    const trackCatalogLabel = activeTierMeta ? activeTierMeta.shortLabel : `Треки (${scenarios.length})`;

    const minimalVendorOptions = eltexPilot
      ? ([
          { id: "cisco-ios", label: "Cisco IOS" },
          { id: "eltex-mes", label: "Eltex MES" },
        ] as const)
      : undefined;

    const minimalTrackCatalogPanel = (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
          <span>Ступени обучения Network CLI</span>
          <span className="font-mono tabular-nums">
            Пройдено:{" "}
            <strong className="text-stone-900 dark:text-stone-100">
              {completedGradedCount}/{totalGradedScenarios}
            </strong>
          </span>
        </div>
        <div role="group" aria-label="Ступени обучения" className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTierFilter("all")}
            className={`px-2.5 py-1 text-xs font-medium rounded-md border whitespace-nowrap transition-colors ${
              activeTierFilter === "all"
                ? "bg-stone-900 dark:bg-stone-100 text-stone-50 dark:text-stone-950 border-stone-900 dark:border-stone-100"
                : "bg-[#fcfaf4] dark:bg-[#121212] text-stone-700 dark:text-stone-300 border-[#dfd8c8] dark:border-[#242424] hover:bg-[#ede7da] dark:hover:bg-[#1a1a1a]"
            }`}
          >
            Все ({scenarios.length})
          </button>
          {CLI_MASTERY_TIERS.map((tier) => {
            const tierItems = scenarios.filter((s) => s.category === tier.id);
            if (!tierItems.length) return null;
            const tierDone = tierItems.filter((s) => completedIds.has(s.scenario.id)).length;
            const isSelected = activeTierFilter === tier.id;
            return (
              <button
                key={tier.id}
                type="button"
                title={`${tier.id} — ${tier.rank}`}
                onClick={() => {
                  setActiveTierFilter(tier.id);
                  if (!tierItems.some((item) => item.scenario.id === selectedId)) {
                    setSelectedId(tierItems[0].scenario.id);
                  }
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md border whitespace-nowrap transition-colors ${
                  isSelected
                    ? "bg-stone-900 dark:bg-stone-100 text-stone-50 dark:text-stone-950 border-stone-900 dark:border-stone-100"
                    : "bg-[#fcfaf4] dark:bg-[#121212] text-stone-700 dark:text-stone-300 border-[#dfd8c8] dark:border-[#242424] hover:bg-[#ede7da] dark:hover:bg-[#1a1a1a]"
                }`}
              >
                {tier.shortLabel}
                <span className="ml-1 font-mono tabular-nums text-[10.5px] opacity-75">
                  {tier.id === "Свободная практика"
                    ? `(${tierItems.length})`
                    : `${tierDone}/${tierItems.length}`}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );

    const handlePilotCiscoHelp = () => {
      if (isLinuxNode) return;
      const helpText = engineRef.current.help(input);
      appendLines([
        { kind: "cmd", prompt: currentPrompt, command: `${input}?`, text: "" },
        { kind: "output", text: helpText },
      ]);
      inputRef.current?.focus({ preventScroll: true });
    };

    const completePilotInput = (currentLine: string) => {
      if (isLinuxNode && currentLinuxState) {
        const comp = completeLinuxInput(currentLinuxState, currentLine);
        if (comp.line !== currentLine) {
          setInput(comp.line);
          return;
        }
        const mIp = currentLine.match(/^ip\s+([a-z]+)$/i);
        if (mIp) {
          const sub = mIp[1].toLowerCase();
          const subs = ["addr", "link", "route", "neigh"].filter((s) => s.startsWith(sub));
          if (subs.length === 1) {
            setInput(`ip ${subs[0]} `);
            return;
          }
          if (subs.length > 1) {
            appendLines([{ kind: "info", text: `Варианты: ${subs.join("  ")}` }]);
            return;
          }
        }
        if (comp.options.length > 1) {
          let common = comp.options[0];
          for (const w of comp.options.slice(1)) {
            let k = 0;
            while (k < common.length && k < w.length && common[k] === w[k]) k++;
            common = common.slice(0, k);
          }
          const lastTok = currentLine.endsWith(" ") ? "" : currentLine.trim().split(/\s+/).pop() ?? "";
          if (common.length > lastTok.length && !currentLine.endsWith(" ")) {
            setInput(currentLine.slice(0, currentLine.length - lastTok.length) + common);
          }
          appendLines([{ kind: "info", text: `Варианты: ${comp.options.join("  ")}` }]);
        }
        return;
      }

      const comp = engineRef.current.complete(currentLine);
      if (comp.completed && comp.completed !== currentLine) {
        setInput(comp.completed);
        return;
      }
      if (comp.candidates.length > 1) {
        appendLines([{ kind: "info", text: `Варианты: ${comp.candidates.join("  ")}` }]);
        return;
      }

      // Hardware interface-name Tab completion (Cisco IOS & Eltex MES)
      if (selectedDevice && !currentLine.endsWith(" ")) {
        const tokens = currentLine.trimStart().split(/\s+/);
        if (tokens.length >= 2) {
          const prevTok = tokens[tokens.length - 2].toLowerCase();
          const partial = tokens[tokens.length - 1];
          const partialLow = partial.toLowerCase();
          const expectsIf =
            "interface".startsWith(prevTok) ||
            "interfaces".startsWith(prevTok) ||
            (tokens.length >= 3 && "show".startsWith(tokens[0].toLowerCase()) && "interfaces".startsWith(prevTok));
          if (expectsIf && partialLow.length > 0) {
            const expandedPrefix = partialLow
              .replace(/^gi(g(a(b(i(t(e(t(h(e(r(n(e(t)?)?)?)?)?)?)?)?)?)?)?)?)?/, "gigabitethernet")
              .replace(/^fa(s(t(e(t(h(e(r(n(e(t)?)?)?)?)?)?)?)?)?)?/, "fastethernet")
              .replace(/^po(r(t(-?(c(h(a(n(n(e(l)?)?)?)?)?)?)?)?)?)?/, "port-channel")
              .replace(/^lo(o(p(b(a(c(k)?)?)?)?)?)?/, "loopback")
              .replace(/^vl(a(n)?)?/, "vlan");
            const ifNames = Object.keys(selectedDevice.interfaces).sort();
            const matches = ifNames.filter((name) => {
              const low = name.toLowerCase();
              return low.startsWith(partialLow) || low.startsWith(expandedPrefix);
            });
            const head = currentLine.slice(0, currentLine.length - partial.length);
            if (matches.length === 1) {
              setInput(head + matches[0] + " ");
              return;
            }
            if (matches.length > 1) {
              let common = matches[0];
              for (const name of matches.slice(1)) {
                let k = 0;
                while (k < common.length && k < name.length && common[k].toLowerCase() === name[k].toLowerCase()) k++;
                common = common.slice(0, k);
              }
              if (common.length > partial.length) {
                setInput(head + common);
              }
              appendLines([{ kind: "info", text: `Варианты: ${matches.join("  ")}` }]);
              return;
            }
          }
        }
      }
    };

    const handlePilotKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Tab") {
        e.preventDefault();
        completePilotInput(input);
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === "c") {
        e.preventDefault();
        appendLines([{ kind: "cmd", prompt: currentPrompt, command: `${input}^C`, text: "" }]);
        setInput("");
        setHistoryIdx(-1);
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === "z" && !isLinuxNode) {
        e.preventDefault();
        if (selectedDevice && selectedDevice.modeCtx.mode !== "exec" && selectedDevice.modeCtx.mode !== "privileged") {
          runCommandLine("end");
        }
        return;
      }
      handleKeyDown(e);
    };

    const handlePilotMobileTab = () => {
      completePilotInput(input);
      inputRef.current?.focus({ preventScroll: true });
    };
    const handlePilotMobileUp = () => {
      if (!history.length) return;
      const nextIdx = Math.min(historyIdx + 1, history.length - 1);
      setHistoryIdx(nextIdx);
      setInput(history[nextIdx]);
      inputRef.current?.focus({ preventScroll: true });
    };
    const handlePilotMobileDown = () => {
      if (historyIdx <= 0) {
        setHistoryIdx(-1);
        setInput("");
      } else {
        const nextIdx = historyIdx - 1;
        setHistoryIdx(nextIdx);
        setInput(history[nextIdx]);
      }
      inputRef.current?.focus({ preventScroll: true });
    };

    return (
      <MinimalCliPilotWorkspace
        scenario={activeBundle.scenario}
        isSandbox={Boolean(activeBundle.isSandbox)}
        scenarioSelector={renderScenarioSelect(isMobile)}
        trackCatalogPanel={minimalTrackCatalogPanel}
        trackCatalogLabel={trackCatalogLabel}
        vendorOptions={minimalVendorOptions}
        selectedVendor={eltexActive ? "eltex-mes" : "cisco-ios"}
        onVendorChange={
          eltexPilot
            ? (nextVendor) => {
                const target = nextVendor === "eltex-mes" ? "eltex-mes" : "cisco-ios";
                if (target === (eltexActive ? "eltex-mes" : "cisco-ios")) return;
                vendorSwitchTarget.current =
                  target === "eltex-mes" ? eltexPilot.id : baseBundle.scenario.id;
                setSelectedVendor(target);
              }
            : undefined
        }
        brief={taskBrief ?? taskDescription}
        description={taskDescription}
        mode={training.mode}
        onModeChange={training.switchMode}
        isFullscreen={isFullscreen}
        onToggleFullscreen={setFullscreen}
        isMobile={isMobile}
        resetIndex={resetIndex}
        onReset={handleResetClick}
        initialState={activeBundle.scenario.initialState}
        netState={netState}
        goalEvalState={goalEvalState}
        completedStepIds={Array.from(completedStepIds)}
        devices={pilotDevices}
        selectedNodeId={selectedNodeId}
        isLinuxNode={isLinuxNode}
        onSelectNode={(devId) => handleSelectNode(devId)}
        currentPrompt={currentPrompt}
        lines={lines}
        input={input}
        onInputChange={setInput}
        onRunCommand={runCommandLine}
        onInputKeyDown={handlePilotKeyDown}
        onClearConsole={() => clearConsoleView()}
        onCiscoHelp={handlePilotCiscoHelp}
        onMobileTab={handlePilotMobileTab}
        onMobileUp={handlePilotMobileUp}
        onMobileDown={handlePilotMobileDown}
        inputRef={inputRef}
        scrollContainerRef={scrollContainerRef}
        outputEndRef={outputEndRef}
        goals={displayedGoals}
        dynamicHint={dynamicHint}
        stepReference={(activeBundle.scenario.steps ?? []).map((step) => step.hint ?? "").filter(Boolean)}
        vendorDrillHints={eltexActive ? getEltexDrillHints(baseBundle.scenario.id) : undefined}
        activeTrace={activeTrace}
        showLiveLogsControl={isLiveLogScenario}
        liveLogsEnabled={liveLogsEnabled}
        onToggleLiveLogs={handleToggleLiveLogs}
        terminalMonitorOn={Boolean(selectedDevice?.syslogRuntime?.terminalMonitor)}
        onToggleTerminalMonitor={handleQuickMonitorToggle}
        onToggleTopologyLink={mixedConsole && activeBundle.scenario.allowLinkToggle ? handleToggleLink : undefined}
        onTopologyEdit={activeBundle.isSandbox ? handleTopologyEdit : undefined}
        onNextScenario={
          nextBundle
            ? () => {
                setActiveTierFilter("all");
                setSelectedId(nextBundle.scenario.id);
              }
            : undefined
        }
      />
    );
  }

  // Cockpit Fullscreen View
  if (isFullscreen) {
    const dockContent = (
      <>
        {cockpitDockTab === 'tasks' && renderTasksAndGoals()}
        {cockpitDockTab === 'topology' && renderTopologyBlock(true)}
        {cockpitDockTab === 'inspector' && (
          <div className="space-y-3">
            <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#ede7da] dark:bg-slate-800/80 border border-[#dfd8c8] dark:border-slate-700 overflow-x-auto">
              {(
                [
                  ['ports', `Порты ${selectedDevice?.hostname ?? ''}`],
                  ['stp', 'STP'],
                  ['config', 'Config'],
                  ['logs', selectedLogCount > 0 ? `Логи (${selectedLogCount})` : 'Логи'],
                  ['core', 'Lab Core'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCockpitInspectorSubTab(id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                    cockpitInspectorSubTab === id
                      ? 'bg-[#fcfaf4] dark:bg-slate-900 text-stone-900 dark:text-slate-100 shadow-xs'
                      : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {renderInspectorDetail(cockpitInspectorSubTab)}
          </div>
        )}
      </>
    );

    const { nextCommand, targetDeviceId, targetDeviceHostname, needsDeviceSwitch } = dynamicHint;
    const missionStrip = (
      <FullscreenMissionHud
        key={`${activeBundle.scenario.id}:${training.mode}`}
        brief={taskBrief}
        description={taskDescription}
        mode={training.mode}
        step={training.mode === 'learn' && !dynamicHint.allDone && dynamicHint.activeStepIndex >= 0 ? {
          number: dynamicHint.activeStepIndex + 1,
          total: dynamicHint.totalSteps,
          label: dynamicHint.activeStepInstruction,
          command: showDynamicCommandHint && !needsDeviceSwitch ? nextCommand : undefined,
          actions: showDynamicCommandHint && needsDeviceSwitch && targetDeviceId ? (
            <button type="button" className={taskButton} onClick={() => handleSelectNode(targetDeviceId)}>
              Перейти на {targetDeviceHostname}
            </button>
          ) : undefined,
        } : undefined}
        stepsComplete={dynamicHint.allDone && dynamicHint.totalSteps > 0}
        goals={training.mode === 'exam' ? [] : displayedGoals}
        onNextScenario={nextBundle
          ? () => {
              setActiveTierFilter('all');
              setSelectedId(nextBundle.scenario.id);
            }
          : undefined}
      />
    );

    return (
      <ConsoleCockpitOverlay
        labName="Network CLI"
        scenarioSelector={renderScenarioSelect(true)}
        mode={training.mode}
        hasGoals={hasGoals}
        onModeChange={training.switchMode}
        examPhase={training.examPhase}
        remainingSeconds={training.remainingSeconds}
        onExamSubmit={training.finalizeExam}
        onExamRestart={training.restartExam}
        onReset={handleResetClick}
        onExit={() => setFullscreen(false)}
        dockOpen={dockOpen}
        onToggleDock={() => setDockOpen((v) => !v)}
        dockTabs={CLI_DOCK_TABS}
        activeDockTab={cockpitDockTab}
        onSelectDockTab={(id) => setCockpitDockTab(id as CockpitDockTabId)}
        missionStrip={missionStrip}
        terminalPane={renderTerminalPane(true)}
        dockContent={dockContent}
        mobileDockTitle="Задание и схема"
      />
    );
  }

  // Mobile Mode (< 768px, unkernel.dev style): 100dvh + visualViewport, max 2 top rows, 4-icon bottom dock
  if (isMobile && !isFullscreen) {
    const mobileDeviceTabs = [
      ...allCiscoDevices.map((d) => ({ id: d.id, label: d.hostname, isHost: false })),
      ...allLinuxHosts.map((h) => ({ id: h.id, label: h.hostname, isHost: true })),
    ];
    const goalsBadge =
      hasGoals && training.showLiveGoalStatus
        ? `${displayedPassedCount}/${displayedGoals.length}`
        : undefined;

    const mobileDrawerContent = (
      <div className="space-y-4">
        {/* Mastery Track Filter */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-stone-700 dark:text-slate-300">Ступень обучения</span>
            <span className="font-mono tabular-nums text-[11px] text-stone-500 dark:text-slate-400">
              {completedGradedCount}/{totalGradedScenarios}
            </span>
          </div>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setActiveTierFilter('all')}
              className={`px-2 py-1 text-[11px] font-medium rounded border ${
                activeTierFilter === 'all'
                  ? 'bg-[#1e3a8a] dark:bg-sky-600 text-white border-[#1e3a8a]'
                  : 'bg-[#f3eee2] dark:bg-slate-900 text-stone-700 dark:text-slate-300 border-[#dfd8c8] dark:border-slate-800'
              }`}
            >
              Все ({scenarios.length})
            </button>
            {CLI_MASTERY_TIERS.map((tier) => {
              const tierItems = scenarios.filter((s) => s.category === tier.id);
              if (!tierItems.length) return null;
              return (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => {
                    setActiveTierFilter(tier.id);
                    if (!tierItems.some((item) => item.scenario.id === selectedId)) {
                      setSelectedId(tierItems[0].scenario.id);
                    }
                  }}
                  className={`px-2 py-1 text-[11px] font-medium rounded border ${
                    activeTierFilter === tier.id
                      ? 'bg-[#1e3a8a] dark:bg-sky-600 text-white border-[#1e3a8a]'
                      : 'bg-[#f3eee2] dark:bg-slate-900 text-stone-700 dark:text-slate-300 border-[#dfd8c8] dark:border-slate-800'
                  }`}
                >
                  {tier.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scenario Select */}
        <div className="space-y-1.5">
          <label className="block font-semibold text-stone-700 dark:text-slate-300">Сценарий</label>
          {renderScenarioSelect(true)}
        </div>

        {/* Training Mode */}
        <div className="space-y-2">
          <div className="font-semibold text-stone-700 dark:text-slate-300">Режим работы</div>
          <ModeSegmentedControl mode={training.mode} hasGoals={hasGoals} onChange={training.switchMode} compact />
          {training.mode === 'exam' && (
            <div className="pt-1">
              <ExamControlBar
                phase={training.examPhase}
                remainingSeconds={training.remainingSeconds}
                onSubmit={training.finalizeExam}
                onRestart={training.restartExam}
                compact
              />
            </div>
          )}
        </div>

        {/* Toggles */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {training.mode === 'learn' && renderDynamicHintToggle('light')}
        </div>
      </div>
    );

    return (
      <MobileLabShell
        scenarioTitle={activeBundle.scenario.title}
        deviceTabs={mobileDeviceTabs}
        activeDeviceId={selectedNodeId}
        onSelectDevice={(id) => {
          handleSelectNode(id);
        }}
        activeDockTab={mobileDockTab}
        onChangeDockTab={setMobileDockTab}
        goalsBadge={goalsBadge}
        drawerContent={mobileDrawerContent}
        studioMenu={mobileStudioProps}
        onReset={handleResetClick}
        onExpandConsole={() => setFullscreen(true)}
      >
        {mobileDockTab === 'terminal' && (
          <>
            <section id="network-cli-tasks" aria-label="Задание и цели"
              className="max-h-[40%] shrink-0 overflow-y-auto border-b border-[#dfd8c8] px-3 py-1.5 text-xs dark:border-slate-800">
              <WorkbenchTaskCondition key={activeBundle.scenario.id} brief={taskBrief} description={taskDescription} />
              {isDrill && displayedGoals.length > 0 && (
                <details className="mt-1">
                  <summary className="cursor-pointer font-semibold">Вехи: {displayedPassedCount}/{displayedGoals.length}</summary>
                  <ul className="space-y-1 py-1">
                    {displayedGoals.map((goal) => (
                      <li key={goal.id}>{goal.passed ? '✓' : '○'} {goal.label}</li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
            {renderTerminalPane(true, true)}
          </>
        )}

        {mobileDockTab === 'topology' && (
          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
            {renderTopologyBlock(false)}
          </div>
        )}

        {mobileDockTab === 'tasks' && (
          <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3">
            {training.mode === 'exam' && (
              <div className="pb-2 border-b border-[#dfd8c8] dark:border-slate-800">
                <ExamControlBar
                  phase={training.examPhase}
                  remainingSeconds={training.remainingSeconds}
                  onSubmit={training.finalizeExam}
                  onRestart={training.restartExam}
                  compact
                />
              </div>
            )}
            {renderTasksAndGoals()}
          </div>
        )}

        {mobileDockTab === 'inspector' && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <div className="shrink-0 flex items-center gap-1 px-2.5 py-2 border-b border-[#dfd8c8] dark:border-slate-800 bg-[#fcfaf4] dark:bg-slate-900 overflow-x-auto">
              {(
                [
                  ['ports', `Порты ${selectedDevice?.hostname ?? ''}`],
                  ['stp', 'STP'],
                  ['config', 'Config'],
                  ['logs', selectedLogCount > 0 ? `Логи (${selectedLogCount})` : 'Логи'],
                  ['core', 'Core'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCockpitInspectorSubTab(id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                    cockpitInspectorSubTab === id
                      ? 'bg-[#1e3a8a] dark:bg-sky-600 text-white'
                      : 'bg-[#ede7da] dark:bg-slate-800 text-stone-700 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-3.5">
              {renderInspectorDetail(cockpitInspectorSubTab)}
            </div>
          </div>
        )}
      </MobileLabShell>
    );
  }

  return (
    <div className="space-y-4">
      {/* Compact Workbench Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#dfd8c8] dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <button type="button" aria-expanded={catalogOpen} aria-controls="cli-track-catalog"
            onClick={() => setCatalogOpen((open) => !open)} className={taskButton}>
            Каталог треков ({scenarios.length})
            <ChevronDown size={13} aria-hidden="true" className={`motion-safe:transition-transform ${catalogOpen ? 'rotate-180' : ''}`} />
          </button>
          <label className="flex items-center gap-2 text-sm text-stone-600 dark:text-slate-300">
            <span className="font-medium whitespace-nowrap">Сценарий</span>
            {renderScenarioSelect(false)}
          </label>

          <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-slate-400">
            <span>Сложность {activeBundle.scenario.difficulty}/3</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              {allCiscoDevices.length} SW / {allLinuxHosts.length} Host
            </span>

          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <ModeSegmentedControl
            mode={training.mode}
            hasGoals={hasGoals}
            onChange={training.switchMode}
          />

          {training.mode === 'exam' && (
            <ExamControlBar
              phase={training.examPhase}
              remainingSeconds={training.remainingSeconds}
              onSubmit={training.finalizeExam}
              onRestart={training.restartExam}
            />
          )}

          <button
            type="button"
            onClick={handleResetClick}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:bg-[#ede7da] dark:hover:bg-slate-800 whitespace-nowrap transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Сброс
          </button>
        </div>
      </div>

      <div id="cli-track-catalog" aria-hidden={!catalogOpen} inert={!catalogOpen}
        className={`grid -mt-4 motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-200 ${catalogOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
        <div className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
            <div
              role="group"
              aria-label="Ступени обучения Cisco IOS"
              className="flex flex-wrap items-center gap-1 max-w-full pb-0.5"
            >
              <button
                type="button"
                onClick={() => setActiveTierFilter('all')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md border whitespace-nowrap transition-colors ${
                  activeTierFilter === 'all'
                    ? 'bg-[#1e3a8a] dark:bg-sky-600 text-white border-[#1e3a8a] dark:border-sky-600'
                    : 'bg-[#fcfaf4] dark:bg-slate-900 text-stone-600 dark:text-slate-300 border-[#dfd8c8] dark:border-slate-800 hover:bg-[#ede7da] dark:hover:bg-slate-800'
                }`}
              >
                Все ({scenarios.length})
              </button>
              {CLI_MASTERY_TIERS.map((tier) => {
                const tierItems = scenarios.filter((s) => s.category === tier.id);
                if (!tierItems.length) return null;
                const tierDone = tierItems.filter((s) => completedIds.has(s.scenario.id)).length;
                const isSelected = activeTierFilter === tier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    title={`${tier.id} — ${tier.rank}`}
                    onClick={() => {
                      setActiveTierFilter(tier.id);
                      if (!tierItems.some((item) => item.scenario.id === selectedId)) {
                        setSelectedId(tierItems[0].scenario.id);
                      }
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md border whitespace-nowrap transition-colors ${
                      isSelected
                        ? 'bg-[#1e3a8a] dark:bg-sky-600 text-white border-[#1e3a8a] dark:border-sky-600'
                        : 'bg-[#fcfaf4] dark:bg-slate-900 text-stone-600 dark:text-slate-300 border-[#dfd8c8] dark:border-slate-800 hover:bg-[#ede7da] dark:hover:bg-slate-800'
                    }`}
                  >
                    {tier.shortLabel}
                    <span className="ml-1 font-mono tabular-nums text-[10.5px] opacity-75">
                      {tier.id === 'Свободная практика' ? `(${tierItems.length})` : `${tierDone}/${tierItems.length}`}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="text-xs font-mono tabular-nums text-stone-500 dark:text-slate-400 whitespace-nowrap">
              Путь мастера: <strong className="text-stone-900 dark:text-slate-100">{completedGradedCount}/{totalGradedScenarios}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Unified Desktop Split (>= 1024px): Left Full-Height Terminal, Right-Top Interactive Topology, Right-Bottom Inspector */}
      <div className={`grid grid-cols-1 gap-4 items-stretch ${
        desktopTopology.size === 'compact'
          ? 'lg:grid-cols-[minmax(0,17fr)_minmax(0,8fr)]'
          : 'lg:grid-cols-2'
      }`}>
        {/* LEFT STAGE: Primary Full-Height CLI / Linux Console */}
        <div className="flex flex-col gap-3 min-w-0">
          <WorkbenchTaskSummary key={activeBundle.scenario.id} id="network-cli-tasks" brief={taskBrief} description={taskDescription}
            goals={displayedGoals} showStatus={training.showLiveGoalStatus} passedCount={displayedPassedCount}>
            {training.mode === 'learn' && (
              <TaskSteps
                steps={dynamicHint.steps}
                active={dynamicHint.allDone ? undefined : dynamicHint.steps[dynamicHint.activeStepIndex]?.id}
                detail={showDynamicCommandHint ? dynamicHint.activeStepReason : undefined}
                note={showDynamicCommandHint ? dynamicHint.lastErrorAdvice : undefined}
                command={showDynamicCommandHint && !dynamicHint.needsDeviceSwitch ? dynamicHint.nextCommand ?? undefined : undefined}
                action={showDynamicCommandHint && dynamicHint.needsDeviceSwitch && dynamicHint.targetDeviceId && (
                  <button type="button" className={taskButton} onClick={() => handleSelectNode(dynamicHint.targetDeviceId!)}>
                    Перейти на {dynamicHint.targetDeviceHostname}
                  </button>
                )}
              />
            )}
            {renderTasksAndGoals(true)}
          </WorkbenchTaskSummary>
          {renderTerminalPane(false, false)}
        </div>

        {/* RIGHT STAGE: Top Interactive Topology + Bottom Inspector */}
        <div className="flex flex-col gap-3 min-w-0">
          {renderTopologyBlock(false)}

          <WorkbenchInspector
            tabs={[['ports', 'Порты'], ['stp', 'STP'], ['config', 'Config'], ['logs', 'Логи'], ['core', 'Lab Core']]}
            active={inspectorTab}
            onSelect={setInspectorTab}
          >
            {renderInspectorDetail(inspectorTab)}
          </WorkbenchInspector>
        </div>
      </div>
    </div>
  );
};
