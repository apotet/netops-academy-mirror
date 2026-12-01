import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Eraser,
  FolderTree,
  Lock,
  Maximize2,
  Network,
  Play,
  RotateCcw,
  Server,
  Terminal as TerminalIcon,
} from 'lucide-react';
import {
  buildLinuxObservation,
  buildLinuxSnapshot,
  completeLinuxInput,
  executeLinuxCommand,
  formatModeSymbolic,
  LINUX_SCENARIO_CATALOG,
  type LinuxHostState,
} from '../engines/linuxEngine';
import { LabEngine } from '../../cli-lab/engine/LabEngine';
import { ciscoIosProfile } from '../../cli-lab/vendors/cisco-ios/profile';
import { ciscoIosCommands } from '../../cli-lab/vendors/cisco-ios/commands';
import type { NetworkState } from '../../cli-lab/engine/types';
import { createAttemptId, measureJsonStateBudget, savePracticeReceipt } from '../core/labCoreContract';
import {
  DrillRescueControls,
  ExamControlBar,
  ExamNoticeLine,
  ExamVerdictPanel,
  ModeSegmentedControl,
  useTrainingSession,
  type TrainingMode,
} from './TrainingModeSystem';
import { ConsoleCockpitOverlay, type CockpitDockTab } from './ConsoleCockpitOverlay';
import { FullscreenMissionHud } from './FullscreenMissionHud';

interface TermEntry {
  readonly id: number;
  readonly prompt?: string;
  readonly cmd?: string;
  readonly text: string;
  readonly kind: 'cmd' | 'stdout' | 'stderr' | 'info';
}

type LinuxDockTabId = 'tasks' | 'system';

const LINUX_DOCK_TABS: readonly CockpitDockTab[] = [
  { id: 'tasks', label: 'Задание' },
  { id: 'system', label: 'Файлы и система' },
];

function createCrossTopologySwitchEngine(): LabEngine {
  const initial: NetworkState = {
    activeDeviceId: 'sw1',
    devices: {
      sw1: {
        id: 'sw1',
        hostname: 'SW1',
        vendor: 'cisco-ios',
        privilege: 0,
        modeCtx: { mode: 'exec' },
        interfaces: {
          'FastEthernet0/1': { name: 'FastEthernet0/1', adminUp: true, switchport: { mode: 'access', accessVlan: 1 } },
          'FastEthernet0/2': { name: 'FastEthernet0/2', adminUp: true, switchport: { mode: 'access', accessVlan: 10 } },
        },
        vlans: {
          1: { id: 1, name: 'default', active: true },
          10: { id: 10, name: 'APP_VLAN', active: true },
        },
        routes: [],
      },
    },
    links: [],
  };
  return new LabEngine(ciscoIosProfile, ciscoIosCommands, initial);
}

interface LinuxLabWorkbenchProps {
  readonly onReceiptSaved: () => void;
  readonly consoleFullscreen?: boolean;
  readonly onToggleConsoleFullscreen?: (next: boolean) => void;
}

export const LinuxLabWorkbench: React.FC<LinuxLabWorkbenchProps> = ({
  onReceiptSaved,
  consoleFullscreen,
  onToggleConsoleFullscreen,
}) => {
  const [scenarioId, setScenarioId] = useState<string>(LINUX_SCENARIO_CATALOG[0].id);
  const scenario = useMemo(
    () => LINUX_SCENARIO_CATALOG.find((s) => s.id === scenarioId) ?? LINUX_SCENARIO_CATALOG[0],
    [scenarioId]
  );

  const [localFullscreen, setLocalFullscreen] = useState(false);
  const isFullscreen = consoleFullscreen ?? localFullscreen;
  const setFullscreen = useCallback(
    (next: boolean) => {
      if (onToggleConsoleFullscreen) onToggleConsoleFullscreen(next);
      else setLocalFullscreen(next);
    },
    [onToggleConsoleFullscreen]
  );

  const [dockOpen, setDockOpen] = useState<boolean>(false);
  const [dockTab, setDockTab] = useState<LinuxDockTabId>('tasks');

  const [hostState, setHostState] = useState<LinuxHostState>(() => scenario.initialState());
  const hostStateRef = useRef(hostState);
  hostStateRef.current = hostState;

  const [attemptId, setAttemptId] = useState(() => createAttemptId('linux'));
  const [resetIndex, setResetIndex] = useState(0);
  const [receiptMsg, setReceiptMsg] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'vfs' | 'net' | 'services' | 'core'>('vfs');

  // Cross-topology live Cisco SW1 bridge for scenario 4
  const switchEngineRef = useRef(createCrossTopologySwitchEngine());
  const [switchState, setSwitchState] = useState<NetworkState>(() => switchEngineRef.current.getState());
  const [activeConsole, setActiveConsole] = useState<'linux' | 'switch'>('linux');

  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState(-1);
  const seqRef = useRef(1);
  const [entries, setEntries] = useState<TermEntry[]>([]);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const pushEntries = useCallback((items: Omit<TermEntry, 'id'>[]) => {
    setEntries((prev) => [...prev.slice(-140), ...items.map((x) => ({ ...x, id: ++seqRef.current }))]);
  }, []);

  useEffect(() => {
    const freshHost = scenario.initialState();
    setHostState(freshHost);
    hostStateRef.current = freshHost;
    switchEngineRef.current = createCrossTopologySwitchEngine();
    setSwitchState(switchEngineRef.current.getState());
    setActiveConsole('linux');
    setAttemptId(createAttemptId('linux'));
    setResetIndex(0);
    setReceiptMsg(null);
    setHistory([]);
    setHistIdx(-1);
    setEntries([
      {
        id: ++seqRef.current,
        kind: 'info',
        text: `Linux Lab · ${scenario.title} · Введите help для списка команд, Tab для дополнения.`,
      },
    ]);
  }, [scenario]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [entries, isFullscreen]);

  // Auto-focus Linux terminal input on entering fullscreen
  useEffect(() => {
    if (!isFullscreen) return;
    const id = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [isFullscreen]);

  const clearConsoleView = useCallback((bannerText?: string) => {
    setEntries(
      bannerText ? [{ id: ++seqRef.current, kind: 'info', text: bannerText }] : []
    );
  }, []);

  const resetHostCore = useCallback(
    (
      bannerText = 'Хост сброшен в начальное состояние (консоль и история команд очищены).',
      clearScreen = true
    ) => {
      const freshHost = scenario.initialState();
      setHostState(freshHost);
      hostStateRef.current = freshHost;
      switchEngineRef.current = createCrossTopologySwitchEngine();
      setSwitchState(switchEngineRef.current.getState());
      setActiveConsole('linux');
      setResetIndex((r) => r + 1);
      setReceiptMsg(null);
      setInput('');
      setHistory([]);
      setHistIdx(-1);
      if (clearScreen) {
        setEntries([{ id: ++seqRef.current, kind: 'info', text: bannerText }]);
      } else {
        pushEntries([{ kind: 'info', text: bannerText }]);
      }
    },
    [scenario, pushEntries]
  );

  const handleModeSwitch = useCallback(
    (nextMode: TrainingMode) => {
      if (nextMode === 'exam') {
        resetHostCore(
          'Режим проверки: хост сброшен, консоль и история команд очищены. Выполните задание без подсказок и нажмите «Зафиксировать и проверить».',
          true
        );
      } else if (nextMode === 'drill') {
        resetHostCore(
          'Режим отработки: хост сброшен, консоль и история команд очищены. Подсказки скрыты — выполняйте команды по памяти.',
          true
        );
      } else {
        setHistory([]);
        setHistIdx(-1);
        setInput('');
        clearConsoleView('Режим обучения: консоль и история команд очищены. Включены подсказки.');
      }
      window.requestAnimationFrame(() => inputRef.current?.focus());
    },
    [clearConsoleView, resetHostCore]
  );

  const { observation, goalResults } = useMemo(
    () => buildLinuxObservation(scenario, hostState, attemptId, resetIndex),
    [scenario, hostState, attemptId, resetIndex]
  );
  const snapshot = useMemo(
    () => buildLinuxSnapshot(scenario, hostState, attemptId, resetIndex),
    [scenario, hostState, attemptId, resetIndex]
  );
  const budget = useMemo(() => measureJsonStateBudget(snapshot.state), [snapshot]);

  const scenarioDifficulty = scenario.linkedSwitchScenario ? 3 : scenario.goals.length >= 3 ? 2 : 1;
  const hasGoals = scenario.goals.length > 0;

  const getGoalsSnapshot = useCallback(() => {
    const current = buildLinuxObservation(scenario, hostStateRef.current, attemptId, resetIndex);
    return current.goalResults.map((g) => ({
      id: g.id,
      label: g.label,
      passed: g.passed,
    }));
  }, [scenario, attemptId, resetIndex]);

  const recordReceiptNow = useCallback(
    (stateToCheck: LinuxHostState) => {
      const check = buildLinuxObservation(scenario, stateToCheck, attemptId, resetIndex);
      if (check.observation.passed) {
        const saved = savePracticeReceipt(check.observation);
        if (saved.ok) {
          setReceiptMsg('Все цели выполнены · локальная квитанция записана (credit: none)');
          onReceiptSaved();
        }
      }
    },
    [scenario, attemptId, resetIndex, onReceiptSaved]
  );

  const training = useTrainingSession({
    scenarioKey: scenario.id,
    difficulty: scenarioDifficulty,
    hasGoals,
    onResetLab: () =>
      resetHostCore(
        'Режим проверки: хост сброшен, консоль и история команд очищены. Выполните задание без подсказок и нажмите «Зафиксировать и проверить».',
        true
      ),
    onModeSwitch: handleModeSwitch,
    getGoalsSnapshot,
    onExamPassed: () => recordReceiptNow(hostStateRef.current),
  });

  const prompt =
    activeConsole === 'switch'
      ? switchEngineRef.current.getPrompt()
      : `${hostState.user}@${hostState.hostname}:${hostState.cwd}${hostState.user === 'root' ? '#' : '$'}`;

  function handleResetClick() {
    if (training.mode === 'exam') {
      training.restartExam();
    } else {
      resetHostCore();
    }
  }

  function handleRequestDrillHelp() {
    const willRevealHint = training.drillRescueLevel === 0;
    training.requestDrillHint();
    if (willRevealHint && isFullscreen) {
      setDockOpen(true);
      setDockTab('tasks');
    }
  }

  function evaluateCrossPing(targetIp: string): { ok: boolean; detail: string } {
    if (targetIp !== '10.10.10.20') {
      return { ok: false, detail: `Узел ${targetIp} отсутствует в сегменте (целевой сервер db-01: 10.10.10.20)` };
    }
    const sw = switchEngineRef.current.getState().devices.sw1;
    const fa1 = sw?.interfaces['FastEthernet0/1'];
    const fa2 = sw?.interfaces['FastEthernet0/2'];
    if (!fa1?.adminUp) return { ok: false, detail: 'Порт SW1 FastEthernet0/1 выключен (admin down)' };
    if (fa1.switchport?.mode !== 'access' || fa1.switchport.accessVlan !== 10) {
      return {
        ok: false,
        detail: `Изоляция L2: SW1 Fa0/1 сейчас в VLAN ${fa1.switchport?.accessVlan ?? 1}, а db-01 на Fa0/2 в VLAN 10. Переключитесь на консоль SW1!`,
      };
    }
    if (!fa2?.adminUp || fa2.switchport?.accessVlan !== 10) {
      return { ok: false, detail: 'Порт db-01 на SW1 Fa0/2 не готов в VLAN 10' };
    }
    return { ok: true, detail: 'app-01 (eth0 UP) → SW1 Fa0/1 (VLAN 10) → SW1 Fa0/2 (VLAN 10) → db-01' };
  }

  function runLine(raw: string) {
    if (training.isExamLocked || training.checkExamExpiredBeforeCommand()) return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    setHistory((prev) => [trimmed, ...prev.filter((h) => h !== trimmed)].slice(0, 40));
    setHistIdx(-1);

    if (activeConsole === 'switch') {
      const pBefore = switchEngineRef.current.getPrompt();
      const res = switchEngineRef.current.execute(trimmed);
      setSwitchState(switchEngineRef.current.getState());
      const out: Omit<TermEntry, 'id'>[] = [{ kind: 'cmd', prompt: pBefore, cmd: trimmed, text: '' }];
      if (res.output) out.push({ kind: res.error ? 'stderr' : 'stdout', text: res.output });
      pushEntries(out);
      setInput('');
      return;
    }

    const { nextState, result } = executeLinuxCommand(hostState, trimmed, {
      peerTargets: scenario.peerTargets,
      externalPing: scenario.linkedSwitchScenario ? evaluateCrossPing : undefined,
    });
    setHostState(nextState);
    hostStateRef.current = nextState;

    if (result.cleared) {
      setEntries([]);
    } else {
      const out: Omit<TermEntry, 'id'>[] = [{ kind: 'cmd', prompt, cmd: trimmed, text: '' }];
      if (result.stdout.length) out.push({ kind: 'stdout', text: result.stdout.join('\n') });
      if (result.stderr.length) out.push({ kind: 'stderr', text: result.stderr.join('\n') });
      pushEntries(out);
    }

    if (training.mode !== 'exam' && !receiptMsg) {
      recordReceiptNow(nextState);
    }
    setInput('');
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (training.isExamLocked) return;

    if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      clearConsoleView();
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      if (activeConsole === 'switch') {
        const comp = switchEngineRef.current.complete(input);
        if (comp.completed && comp.completed !== input) setInput(comp.completed);
      } else {
        const comp = completeLinuxInput(hostState, input);
        if (comp.line !== input) setInput(comp.line);
        else if (comp.options.length > 1) {
          pushEntries([{ kind: 'info', text: `Дополнения: ${comp.options.join('  ')}` }]);
        }
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!history.length) return;
      const idx = Math.min(histIdx + 1, history.length - 1);
      setHistIdx(idx);
      setInput(history[idx]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (histIdx <= 0) {
        setHistIdx(-1);
        setInput('');
      } else {
        const idx = histIdx - 1;
        setHistIdx(idx);
        setInput(history[idx]);
      }
    }
  }

  const passedCount = goalResults.filter((g) => g.passed).length;
  const swFa1 = switchState.devices.sw1?.interfaces['FastEthernet0/1'];
  const activeQuickCommands =
    activeConsole === 'switch'
      ? ['enable', 'conf t', 'int fa0/1', 'switchport access vlan 10', 'show vlan brief']
      : scenario.suggestedCommands;

  const renderScenarioSelect = (compactSelect = false) => (
    <select
      value={scenarioId}
      onChange={(e) => setScenarioId(e.target.value)}
      aria-label="Выбор сценария Linux"
      className={`${
        compactSelect
          ? 'w-full min-w-0 max-w-full sm:max-w-[380px] px-2 py-1 text-xs'
          : 'w-full min-w-0 max-w-full sm:w-auto sm:max-w-[440px] px-3 py-1.5 text-sm'
      } truncate rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 font-medium text-stone-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1e3a8a] dark:focus:ring-sky-500`}
    >
      {LINUX_SCENARIO_CATALOG.map((item) => (
        <option key={item.id} value={item.id}>
          {item.title}
        </option>
      ))}
    </select>
  );

  // Cross-Layer Topology Strip for Scenario 4 (used inside normal view AND inside fullscreen terminal header)
  const crossLayerBanner = scenario.linkedSwitchScenario ? (
    <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 text-xs">
      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
        <span
          className={
            hostState.interfaces.find((i) => i.name === 'eth0')?.adminUp
              ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
              : 'text-rose-600 dark:text-rose-400 font-semibold'
          }
        >
          app-01 (eth0: {hostState.interfaces.find((i) => i.name === 'eth0')?.adminUp ? 'UP' : 'DOWN'})
        </span>
        <span className="text-stone-400">───</span>
        <span
          className={
            swFa1?.switchport?.accessVlan === 10
              ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
              : 'text-amber-700 dark:text-amber-400 font-semibold'
          }
        >
          SW1 Fa0/1 (VLAN {swFa1?.switchport?.accessVlan ?? 1})
        </span>
        <span className="text-stone-400">───</span>
        <span className="text-emerald-700 dark:text-emerald-400">SW1 Fa0/2 (VLAN 10)</span>
        <span className="text-stone-400">───</span>
        <span className="text-stone-800 dark:text-slate-200">db-01 (10.10.10.20)</span>
      </div>

      <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#ede7da] dark:bg-slate-800 border border-[#dfd8c8] dark:border-slate-700">
        <button
          type="button"
          onClick={() => {
            setActiveConsole('linux');
            inputRef.current?.focus();
          }}
          className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap ${
            activeConsole === 'linux'
              ? 'bg-[#fcfaf4] dark:bg-slate-900 text-stone-900 dark:text-slate-100 shadow-xs'
              : 'text-stone-600 dark:text-slate-400'
          }`}
        >
          app-01 (Linux)
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveConsole('switch');
            inputRef.current?.focus();
          }}
          className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap ${
            activeConsole === 'switch'
              ? 'bg-[#fcfaf4] dark:bg-slate-900 text-stone-900 dark:text-slate-100 shadow-xs'
              : 'text-stone-600 dark:text-slate-400'
          }`}
        >
          SW1 (Cisco IOS)
        </button>
      </div>
    </div>
  ) : null;

  // Shared Task Brief, Hints, Rescue Controls & Goals Panel
  const taskBriefContent = (
    <div className="space-y-3 text-xs">
      <div className="font-semibold text-sm text-stone-900 dark:text-slate-100">{scenario.title}</div>
      <p className="text-stone-600 dark:text-slate-300 leading-relaxed">{scenario.description}</p>
      {scenario.compatNote && (
        <p className="text-[11px] text-stone-500 dark:text-slate-400">{scenario.compatNote}</p>
      )}

      {training.mode === 'exam' && training.verdict && (
        <ExamVerdictPanel
          verdict={training.verdict}
          onRetry={training.restartExam}
          onReviewInLearn={() => training.switchMode('learn')}
        />
      )}

      {training.mode === 'drill' && (
        <DrillRescueControls
          rescueLevel={training.drillRescueLevel}
          rescueCount={training.drillRescueCount}
          onRequestHelp={handleRequestDrillHelp}
          onHideHelp={training.hideDrillHelp}
        />
      )}

      {training.showStepHints && (
        <div className="text-[11px] text-stone-500 dark:text-slate-400 pt-2 border-t border-[#ece5d7] dark:border-slate-800">
          Подсказка: <span className="font-mono text-stone-700 dark:text-slate-300">{scenario.hint}</span>
        </div>
      )}

      {receiptMsg && training.showLiveGoalStatus && (
        <div className="px-3 py-2 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-medium">
          {receiptMsg}
        </div>
      )}

      {(() => {
        const displayedLinuxGoals =
          training.mode === 'exam'
            ? !training.showLiveGoalStatus
              ? scenario.goals.map((g) => ({ id: g.id, label: g.label, passed: false }))
              : training.verdict
              ? training.verdict.goals
              : scenario.goals.map((g) => ({ id: g.id, label: g.label, passed: false }))
            : goalResults;
        const displayedLinuxPassed =
          training.mode === 'exam' ? (training.verdict?.passedCount ?? 0) : passedCount;
        return (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-stone-800 dark:text-slate-200">
                {training.mode === 'exam' && training.examPhase === 'running'
                  ? 'Критерии проверки (оцениваются после фиксации)'
                  : training.mode === 'exam' && training.verdict
                  ? 'Зафиксированные результаты проверки'
                  : 'Цели задания'}
              </span>
              {training.showLiveGoalStatus && (
                <span className="font-mono tabular-nums text-[11px] text-stone-500 dark:text-slate-400">
                  {displayedLinuxPassed}/{displayedLinuxGoals.length}
                </span>
              )}
            </div>
            <ul className="space-y-1.5">
              {displayedLinuxGoals.map((g) => (
                <li key={g.id} className="flex items-start gap-2">
                  {!training.showLiveGoalStatus ? (
                    <Lock className="w-3.5 h-3.5 text-stone-400 dark:text-slate-500 shrink-0 mt-0.5" />
                  ) : g.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-4 h-4 text-stone-300 dark:text-slate-600 shrink-0 mt-0.5" />
                  )}
                  <span
                    className={
                      !training.showLiveGoalStatus
                        ? 'text-stone-700 dark:text-slate-300'
                        : g.passed
                        ? 'text-emerald-800 dark:text-emerald-300 font-medium'
                        : 'text-stone-600 dark:text-slate-300'
                    }
                  >
                    {g.label}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        );
      })()}
    </div>
  );

  // Shared Live System State Inspector (VFS / Net / Services / Core)
  const systemInspectorContent = (
    <div className="rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 overflow-hidden">
      <div className="flex items-center gap-1 px-3 pt-2 border-b border-[#dfd8c8] dark:border-slate-800 overflow-x-auto">
        {(
          [
            ['vfs', 'Файлы и права', FolderTree],
            ['net', 'Сеть и маршруты', Network],
            ['services', 'Сервисы', Server],
            ['core', 'Lab Core', TerminalIcon],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setInspectorTab(id)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium border-b-2 whitespace-nowrap ${
              inspectorTab === id
                ? 'border-emerald-700 dark:border-emerald-400 text-stone-900 dark:text-slate-100'
                : 'border-transparent text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      <div className="p-4 text-xs max-h-[340px] overflow-y-auto">
        {inspectorTab === 'vfs' && (
          <table className="w-full text-left border-collapse font-mono text-[11px]">
            <thead>
              <tr className="border-b border-[#dfd8c8] dark:border-slate-800 text-stone-500">
                <th className="py-1 pr-2">Путь</th>
                <th className="py-1 pr-2">Права</th>
                <th className="py-1 pr-2">Octal</th>
                <th className="py-1">Владелец</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(hostState.vfs)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([path, node]) => (
                  <tr key={path} className="border-b border-[#ece5d7] dark:border-slate-800/60">
                    <td className="py-1.5 pr-2 font-medium text-stone-900 dark:text-slate-100">{path}</td>
                    <td className="py-1.5 pr-2 text-sky-700 dark:text-sky-400">{formatModeSymbolic(node)}</td>
                    <td className="py-1.5 pr-2 tabular-nums text-slate-700 dark:text-slate-300">{node.mode}</td>
                    <td className="py-1.5 text-slate-500 dark:text-slate-400">
                      {node.owner}:{node.group}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}

        {inspectorTab === 'net' && (
          <div className="space-y-3 font-mono text-[11px]">
            <div>
              <div className="text-slate-500 mb-1">Интерфейсы</div>
              {hostState.interfaces.map((i) => (
                <div
                  key={i.name}
                  className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800/60"
                >
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{i.name}</span>
                  <span className={i.adminUp ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                    {i.adminUp ? 'UP' : 'DOWN'}
                  </span>
                  <span className="tabular-nums text-slate-700 dark:text-slate-300">
                    {i.ipv4 ? `${i.ipv4.address}/${i.ipv4.prefix}` : 'no ip'}
                  </span>
                </div>
              ))}
            </div>
            <div>
              <div className="text-slate-500 mb-1">Таблица маршрутизации</div>
              {hostState.routes.map((r, idx) => (
                <div key={idx} className="py-0.5 text-slate-700 dark:text-slate-300">
                  {r.destination === 'default'
                    ? `default via ${r.gateway} dev ${r.dev}`
                    : `${r.destination} dev ${r.dev}`}
                </div>
              ))}
            </div>
          </div>
        )}

        {inspectorTab === 'services' && (
          <div className="space-y-2 font-mono text-[11px]">
            {hostState.services.map((s) => (
              <div
                key={s.name}
                className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800/60"
              >
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">{s.name}.service</div>
                  <div className="text-slate-500 font-sans">{s.description}</div>
                </div>
                <div className="text-right">
                  <div
                    className={
                      s.status === 'active'
                        ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                        : 'text-rose-600 dark:text-rose-400 font-semibold'
                    }
                  >
                    {s.status.toUpperCase()}
                  </div>
                  {s.port && (
                    <div className="text-slate-500">
                      :{s.port}/{s.proto}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {inspectorTab === 'core' && (
          <div className="space-y-2 font-mono text-[11px] text-slate-700 dark:text-slate-300">
            <div>
              scenarioRef: {snapshot.scenarioRef.id}@{snapshot.scenarioRef.revision}
            </div>
            <div>
              adapterRef: {snapshot.adapterRef.id}@{snapshot.adapterRef.revision}
            </div>
            <div>
              JSON state budget: {budget.nodes}/4096 · depth {budget.maxDepth}/12 · str {budget.maxStringLength}/1024 ·{' '}
              {budget.withinCoreLimit ? 'OK' : 'LIMIT'}
            </div>
            <div>
              attempt: {observation.attemptId} · reset #{observation.resetIndex} · credit: {observation.credit}
            </div>
            <div>
              {training.showLiveGoalStatus
                ? `passed: ${String(
                    training.mode === 'exam' && training.verdict
                      ? training.verdict.passed
                      : observation.passed
                  )}`
                : 'exam: in-progress (результат скрыт до фиксации)'}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  // Shared Terminal Pane (normal + full-height cockpit mode)
  const renderTerminalPane = (fullHeight: boolean) => (
    <div
      className={`flex flex-col bg-[#0b1220] text-slate-100 overflow-hidden ${
        fullHeight
          ? 'flex-1 min-h-0'
          : 'rounded-lg border border-[#cfc6b4] dark:border-slate-700'
      }`}
    >
      {/* Console Header */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#10192b] border-b border-slate-800">
        <div className="flex items-center gap-2 text-xs font-mono">
          <TerminalIcon className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="font-semibold text-white">
            {activeConsole === 'switch' ? 'SW1 · Cisco IOS' : `${hostState.user}@${hostState.hostname}`}
          </span>
          <span className="text-slate-400">
            · {activeConsole === 'switch' ? 'switchport / vlan' : `cwd: ${hostState.cwd}`}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {scenario.linkedSwitchScenario && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setActiveConsole('linux');
                  inputRef.current?.focus();
                }}
                className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors ${
                  activeConsole === 'linux'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                app-01
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveConsole('switch');
                  inputRef.current?.focus();
                }}
                className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors ${
                  activeConsole === 'switch'
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                SW1
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              clearConsoleView();
              inputRef.current?.focus();
            }}
            title="Очистить экран терминала (Ctrl+L)"
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border border-slate-700 bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white whitespace-nowrap transition-colors"
          >
            <Eraser className="w-3 h-3" />
            <span className="hidden sm:inline">Очистить</span>
          </button>

          {!fullHeight && (
            <button
              type="button"
              onClick={() => setFullscreen(true)}
              title="Открыть Linux-консоль на весь экран с компактным заданием"
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded bg-slate-800 text-emerald-300 hover:bg-slate-700 hover:text-white whitespace-nowrap transition-colors"
            >
              <Maximize2 className="w-3 h-3" />
              Во весь экран
            </button>
          )}
        </div>
      </div>

      {/* Scrollback Terminal Buffer */}
      <div
        className={`p-4 font-mono leading-relaxed overflow-y-auto space-y-1.5 cursor-text ${
          fullHeight ? 'flex-1 min-h-0 text-[13px]' : 'h-[390px] xl:h-[440px] text-[12.5px]'
        }`}
        onClick={() => inputRef.current?.focus()}
        role="log"
        aria-label="Вывод Linux терминала"
      >
        {entries.map((entry) => (
          <div key={entry.id} className="whitespace-pre-wrap break-words">
            {entry.kind === 'cmd' && (
              <div>
                <span className={activeConsole === 'switch' ? 'text-sky-400' : 'text-emerald-400'}>
                  {entry.prompt}{' '}
                </span>
                <span className="text-white font-medium">{entry.cmd}</span>
              </div>
            )}
            {entry.kind === 'stdout' && <div className="text-slate-200">{entry.text}</div>}
            {entry.kind === 'stderr' && <div className="text-rose-300">{entry.text}</div>}
            {entry.kind === 'info' && <div className="text-slate-400 text-[11.5px]">{entry.text}</div>}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {/* Mode-Aware Bottom Helper Bar */}
      {training.mode === 'drill' && (
        <DrillRescueControls
          rescueLevel={training.drillRescueLevel}
          rescueCount={training.drillRescueCount}
          onRequestHelp={handleRequestDrillHelp}
          onHideHelp={training.hideDrillHelp}
          darkSurface
        />
      )}

      {training.mode === 'exam' && <ExamNoticeLine phase={training.examPhase} />}

      {training.showQuickCommands && (
        <div className="shrink-0 px-3 py-2 bg-[#0f1727] border-t border-slate-800 flex items-center gap-1.5 overflow-x-auto">
          {activeQuickCommands.map((cmd) => (
            <button
              key={cmd}
              type="button"
              disabled={training.isExamLocked}
              onClick={() => runLine(cmd)}
              className="px-2 py-1 text-[11px] font-mono rounded bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              {cmd}
            </button>
          ))}
        </div>
      )}

      {/* Keyboard Command Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runLine(input);
        }}
        className="shrink-0 flex items-center gap-2 px-3.5 py-2.5 bg-[#080e1a] border-t border-slate-800"
      >
        <span
          className={`font-mono text-xs whitespace-nowrap select-none ${
            activeConsole === 'switch' ? 'text-sky-400' : 'text-emerald-400'
          }`}
        >
          {prompt}
        </span>
        <input
          ref={inputRef}
          type="text"
          value={input}
          disabled={training.isExamLocked}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            training.isExamLocked
              ? 'Попытка зафиксирована — нажмите «Новая попытка» или «Обучение»'
              : activeConsole === 'switch'
              ? 'enable, conf t, show vlan brief...'
              : 'ls -la, chmod 0740 reports, ip -br a, help'
          }
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-label="Команда Linux терминала"
          className="flex-1 min-w-0 bg-transparent text-white font-mono text-xs sm:text-[13px] placeholder:text-slate-500 focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={training.isExamLocked}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-emerald-600 text-white hover:bg-emerald-500 whitespace-nowrap shrink-0 disabled:opacity-40"
        >
          <Play className="w-3 h-3" />
          Enter
        </button>
      </form>
    </div>
  );

  // Fullscreen Desktop Cockpit View
  if (isFullscreen) {
    const dockContent = (
      <>
        {dockTab === 'tasks' && (
          <div className="space-y-4">
            {crossLayerBanner}
            {taskBriefContent}
          </div>
        )}
        {dockTab === 'system' && systemInspectorContent}
      </>
    );

    const nextLinuxIdx = LINUX_SCENARIO_CATALOG.findIndex((s) => s.id === scenario.id) + 1;
    const nextLinuxScenario =
      nextLinuxIdx > 0 && nextLinuxIdx < LINUX_SCENARIO_CATALOG.length
        ? LINUX_SCENARIO_CATALOG[nextLinuxIdx]
        : null;

    const missionStrip = (
      <FullscreenMissionHud
        scenarioKey={scenario.id}
        title={scenario.title}
        description={scenario.description}
        mode={training.mode}
        showLiveGoalStatus={training.showLiveGoalStatus}
        goals={
          training.mode === 'exam'
            ? !training.showLiveGoalStatus
              ? scenario.goals.map((g) => ({ id: g.id, label: g.label, passed: false }))
              : training.verdict
              ? training.verdict.goals
              : scenario.goals.map((g) => ({ id: g.id, label: g.label, passed: false }))
            : goalResults.map((g) => ({
                id: g.id,
                label: g.label,
                passed: g.passed,
              }))
        }
        allDone={
          training.mode === 'exam'
            ? Boolean(training.verdict?.passed)
            : hasGoals && passedCount === goalResults.length
        }
        successMessage="Все цели Linux-сценария выполнены"
        verdict={training.verdict}
        onExamRetry={training.restartExam}
        onExamReviewInLearn={() => training.switchMode('learn')}
        onNextScenario={nextLinuxScenario ? () => setScenarioId(nextLinuxScenario.id) : null}
      />
    );

    return (
      <ConsoleCockpitOverlay
        labName="Linux Lab"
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
        dockTabs={LINUX_DOCK_TABS}
        activeDockTab={dockTab}
        onSelectDockTab={(id) => setDockTab(id as LinuxDockTabId)}
        missionStrip={missionStrip}
        terminalPane={renderTerminalPane(true)}
        dockContent={dockContent}
        mobileDockTitle="Задание и файлы"
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#dfd8c8] dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-3 min-w-0 w-full sm:w-auto">
          <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 text-sm text-stone-600 dark:text-slate-300 w-full sm:w-auto min-w-0">
            <span className="font-medium whitespace-nowrap">Сценарий Linux</span>
            {renderScenarioSelect(false)}
          </label>
          <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-slate-400">
            <span>{scenario.subtitle}</span>
            {training.showLiveGoalStatus && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums font-medium text-stone-700 dark:text-slate-200">
                  Цели {passedCount}/{goalResults.length}
                </span>
              </>
            )}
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
            onClick={() => setFullscreen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-800 dark:text-slate-100 hover:bg-[#ede7da] dark:hover:bg-slate-800 whitespace-nowrap transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            Консоль на весь экран
          </button>

          <button
            type="button"
            onClick={handleResetClick}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:bg-[#ede7da] dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Сбросить хост
          </button>
        </div>
      </div>

      {/* Cross-Layer Topology Banner for Scenario 4 */}
      {crossLayerBanner}

      {/* Split Grid: Left Real Linux Terminal (7 cols), Right Live System Inspector & Goals (5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-7">{renderTerminalPane(false)}</div>

        <div className="xl:col-span-5 space-y-4">
          <div className="p-4 rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800">
            {taskBriefContent}
          </div>
          {systemInspectorContent}
        </div>
      </div>
    </div>
  );
};
