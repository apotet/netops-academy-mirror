import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Ellipsis,
  Eraser,
  FolderKanban,
  Layers,
  Lightbulb,
  Maximize2,
  Minimize2,
  Network,
  Play,
  RotateCcw,
  Terminal as TerminalIcon,
  Unplug,
  Wifi,
  X,
} from 'lucide-react';
import type { NetworkState } from '../../cli-lab/engine/types';
import { TopologyCanvas, type TopologyOverlayMode } from './TopologyCanvas';
import { DRILL_PILOT_HINTS } from './drillPilotHints';
import {
  ExamVerdictPanel,
  type ExamVerdict,
  type TrainingMode,
} from './TrainingModeSystem';

export interface MinimalLinuxTermEntry {
  readonly id: number;
  readonly prompt?: string;
  readonly cmd?: string;
  readonly text: string;
  readonly kind: 'cmd' | 'stdout' | 'stderr' | 'info';
}

export interface MinimalLinuxGoalView {
  readonly id: string;
  readonly label: string;
  readonly passed: boolean;
  readonly failHint?: string;
}

export type MinimalLinuxInspectorTab = 'vfs' | 'net' | 'services' | 'core';

export type ExamPhase = 'ready' | 'running' | 'submitted';

export interface MinimalLinuxLabWorkspaceProps {
  readonly scenarioId: string;
  readonly scenarioTitle: string;
  readonly brief: string;
  readonly description: string;
  readonly showDetailsInDrill?: boolean;
  readonly compatNote?: string;
  readonly hintText: string;
  readonly referenceSolution: readonly string[];
  readonly scenarioSelector: React.ReactNode;
  readonly trackCatalogPanel: React.ReactNode;
  readonly trackCatalogLabel: string;
  readonly beginnerStep?: { readonly need: string; readonly why: string };
  readonly mode: TrainingMode;
  readonly hasGoals: boolean;
  readonly onModeChange: (mode: TrainingMode) => void;
  readonly showLiveGoalStatus: boolean;
  readonly examPhase: ExamPhase;
  readonly examVerdict: ExamVerdict | null;
  readonly onExamSubmit: () => void;
  readonly onExamRestart: () => void;
  readonly drillFinished: boolean;
  readonly receiptMsg: string | null;
  readonly isFullscreen: boolean;
  readonly onToggleFullscreen: (next: boolean) => void;
  readonly isMobile: boolean;
  readonly compactMobileContext?: boolean;
  readonly lessonReturn?: { readonly href: string; readonly title: string; readonly label: string } | null;
  readonly resetIndex: number;
  readonly onReset: () => void;
  readonly hasLinkedSwitch: boolean;
  readonly activeConsole: 'linux' | 'switch';
  readonly sandboxConsole?: {
    readonly nodes: readonly string[];
    readonly active: string;
    readonly onSelect: (nodeId: string) => void;
  };
  readonly onSwitchConsole: (next: 'linux' | 'switch') => void;
  readonly linuxHostname: string;
  readonly linuxUser: string;
  readonly linuxCwd: string;
  readonly switchHostname: string;
  readonly prompt: string;
  readonly entries: readonly MinimalLinuxTermEntry[];
  readonly input: string;
  readonly terminalLocked: boolean;
  readonly onInputChange: (val: string) => void;
  readonly onRunLine: (cmd: string) => void;
  readonly onInputKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  readonly onClearConsole: () => void;
  readonly onQuickTab: () => void;
  readonly onQuickHelp: () => void;
  readonly onQuickUp: () => void;
  readonly onQuickDown: () => void;
  readonly onQuickCtrlC: () => void;
  readonly inputRef: React.RefObject<HTMLInputElement | null>;
  readonly scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  readonly endRef: React.RefObject<HTMLDivElement | null>;
  readonly goals: readonly MinimalLinuxGoalView[];
  readonly passedGoalsCount: number;
  readonly allPassed: boolean;
  readonly topologyState: NetworkState;
  readonly topologyOverlay: TopologyOverlayMode;
  readonly onTopologyOverlayChange: (next: TopologyOverlayMode) => void;
  readonly selectedLinkIndex: number | null;
  readonly onSelectLink: (idx: number | null) => void;
  readonly onSelectTopologyDevice: (deviceId: string, keepTopologyFocus?: boolean) => void;
  readonly cableUp: boolean;
  readonly onToggleCable: () => void;
  readonly pingTarget: string;
  readonly onPingTargetChange: (val: string) => void;
  readonly onQuickPing?: () => void;
  readonly renderInspectorDetail: (tab: MinimalLinuxInspectorTab) => React.ReactNode;
  readonly onNextScenario?: () => void;
}

type TopPanelTab = 'task' | 'goals' | 'hints' | null;

const INSPECTOR_TABS: readonly { readonly id: MinimalLinuxInspectorTab; readonly label: string }[] = [
  { id: 'vfs', label: 'Файлы' },
  { id: 'net', label: 'Сеть' },
  { id: 'services', label: 'Сервисы' },
  { id: 'core', label: 'Lab Core' },
];

const TOPOLOGY_LAYERS: readonly (readonly [TopologyOverlayMode, string])[] = [
  ['l1', 'L1'],
  ['vlan', 'VLAN'],
  ['stp', 'STP'],
  ['l3', 'L3'],
];

export const MinimalLinuxLabWorkspace: React.FC<MinimalLinuxLabWorkspaceProps> = ({
  scenarioId,
  scenarioTitle,
  brief,
  description,
  showDetailsInDrill,
  compatNote,
  hintText,
  referenceSolution,
  scenarioSelector,
  trackCatalogPanel,
  trackCatalogLabel,
  beginnerStep,
  mode,
  hasGoals,
  onModeChange,
  showLiveGoalStatus,
  examPhase,
  examVerdict,
  onExamSubmit,
  onExamRestart,
  drillFinished,
  receiptMsg,
  isFullscreen,
  onToggleFullscreen,
  isMobile,
  compactMobileContext,
  lessonReturn,
  resetIndex,
  onReset,
  hasLinkedSwitch,
  activeConsole,
  sandboxConsole,
  onSwitchConsole,
  linuxHostname,
  linuxUser,
  linuxCwd,
  switchHostname,
  prompt,
  entries,
  input,
  terminalLocked,
  onInputChange,
  onRunLine,
  onInputKeyDown,
  onClearConsole,
  onQuickTab,
  onQuickHelp,
  onQuickUp,
  onQuickDown,
  onQuickCtrlC,
  inputRef,
  scrollContainerRef,
  endRef,
  goals,
  passedGoalsCount,
  allPassed,
  topologyState,
  topologyOverlay,
  onTopologyOverlayChange,
  selectedLinkIndex,
  onSelectLink,
  onSelectTopologyDevice,
  cableUp,
  onToggleCable,
  pingTarget,
  onPingTargetChange,
  onQuickPing,
  renderInspectorDetail,
  onNextScenario,
}) => {
  const isDrill = mode === 'drill';
  const isExam = mode === 'exam';

  const [openTab, setOpenTab] = useState<TopPanelTab>(sandboxConsole ? null : 'task');
  const [taskVerbosity, setTaskVerbosity] = useState<'short' | 'detailed'>('short');
  const [tracksOpen, setTracksOpen] = useState(false);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);
  const mobileActionsRef = useRef<HTMLDivElement>(null);
  const mobileActionsButtonRef = useRef<HTMLButtonElement>(null);
  const [topologyOpen, setTopologyOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<MinimalLinuxInspectorTab>('vfs');
  const [drillHintLevel, setDrillHintLevel] = useState<0 | 1 | 2>(0);
  const [learnHintOpen, setLearnHintOpen] = useState(false);
  const [goalPulse, setGoalPulse] = useState<string | null>(null);

  // Reset per-scenario UI state cleanly on lab switch or reset
  useEffect(() => {
    setDrillHintLevel(0);
    setLearnHintOpen(false);
    setGoalPulse(null);
    setTracksOpen(false);
    setMobileActionsOpen(false);
    if (isExam && openTab === 'hints') setOpenTab('task');
  }, [scenarioId, resetIndex, isExam]); // eslint-disable-line react-hooks/exhaustive-deps

  // Collapse top panel on entering fullscreen so pure black console opens unobstructed
  const prevFsRef = useRef(isFullscreen);
  useEffect(() => {
    if (isFullscreen && !prevFsRef.current) {
      setOpenTab(null);
      setTracksOpen(false);
    }
    prevFsRef.current = isFullscreen;
  }, [isFullscreen]);

  useEffect(() => {
    if (!mobileActionsOpen) return;
    const onOutside = (event: PointerEvent) => {
      if (!mobileActionsRef.current?.contains(event.target as Node)) setMobileActionsOpen(false);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setMobileActionsOpen(false);
      mobileActionsButtonRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('keydown', onEscape, true);
    return () => {
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('keydown', onEscape, true);
    };
  }, [mobileActionsOpen]);

  // Auto-open task panel when exam verdict arrives so user immediately sees results
  useEffect(() => {
    if (isExam && examVerdict) {
      setOpenTab('task');
    }
  }, [isExam, examVerdict]);

  // Auto-focus terminal input without scrolling outer page (skip on mobile mount)
  useEffect(() => {
    if (isMobile || topologyOpen || inspectorOpen || tracksOpen || terminalLocked) return;
    const id = window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(id);
  }, [
    isMobile,
    scenarioId,
    resetIndex,
    mode,
    isFullscreen,
    topologyOpen,
    inspectorOpen,
    tracksOpen,
    terminalLocked,
    inputRef,
  ]);

  // Keep scrollback pinned to bottom inside terminal only
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [entries.length, activeConsole, sandboxConsole?.active, isFullscreen, scrollContainerRef]);

  // Quiet live goal pulse toast — pulseKeyRef starts empty so initial mount NEVER fires a fake banner
  const prevPassedIdsRef = useRef<Set<string>>(new Set());
  const pulseKeyRef = useRef<string>('');
  useEffect(() => {
    const key = `${scenarioId}:${resetIndex}:${mode}`;
    const currentPassed = new Set(goals.filter((g) => g.passed).map((g) => g.id));
    if (pulseKeyRef.current !== key) {
      pulseKeyRef.current = key;
      prevPassedIdsRef.current = currentPassed;
      return;
    }
    if (!showLiveGoalStatus) {
      prevPassedIdsRef.current = currentPassed;
      return;
    }
    const newlyPassed = goals.find((g) => g.passed && !prevPassedIdsRef.current.has(g.id));
    prevPassedIdsRef.current = currentPassed;
    if (!newlyPassed) return;
    setGoalPulse(
      allPassed
        ? `Сценарий выполнен (${passedGoalsCount}/${goals.length})`
        : `Выполнено: ${newlyPassed.label}`
    );
    const timer = window.setTimeout(() => setGoalPulse(null), 3500);
    return () => window.clearTimeout(timer);
  }, [goals, allPassed, passedGoalsCount, scenarioId, resetIndex, mode, showLiveGoalStatus]);

  // Lock body scroll when fullscreen or modals are open
  useEffect(() => {
    if (!isFullscreen && !topologyOpen && !inspectorOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isFullscreen, topologyOpen, inspectorOpen]);

  const closeTopPanel = useCallback(() => {
    setOpenTab(null);
    window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
  }, [inputRef]);

  const toggleTopTab = useCallback(
    (tab: Exclude<TopPanelTab, null>) => {
      setOpenTab((prev) => {
        const next = prev === tab ? null : tab;
        if (next === null) {
          window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
        }
        return next;
      });
    },
    [inputRef]
  );

  // Layered keyboard shortcuts (Alt+1..2 nodes, Alt+M topology, Alt+I inspector, Alt+F fullscreen, Alt+T task, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (topologyOpen) {
          e.preventDefault();
          setTopologyOpen(false);
          window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
          return;
        }
        if (inspectorOpen) {
          e.preventDefault();
          setInspectorOpen(false);
          window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
          return;
        }
        if (tracksOpen) {
          e.preventDefault();
          setTracksOpen(false);
          window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
          return;
        }
        if (isFullscreen && openTab !== null) {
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
        const lower = e.key.toLowerCase();
        const sandboxNode = /^[1-4]$/.test(e.key) ? sandboxConsole?.nodes[Number(e.key) - 1] : undefined;
        if (sandboxNode) {
          e.preventDefault();
          sandboxConsole?.onSelect(sandboxNode);
          if (!topologyOpen && !inspectorOpen) {
            window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
          }
          return;
        }
        if (hasLinkedSwitch && (e.key === '1' || e.key === '2')) {
          e.preventDefault();
          onSwitchConsole(e.key === '1' ? 'linux' : 'switch');
          if (!topologyOpen && !inspectorOpen) {
            window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
          }
          return;
        }
        if (lower === 'm' || lower === 'ь') {
          e.preventDefault();
          setInspectorOpen(false);
          setTopologyOpen((v) => !v);
          return;
        }
        if (lower === 'i' || lower === 'ш') {
          e.preventDefault();
          setTopologyOpen(false);
          setInspectorOpen((v) => !v);
          return;
        }
        if (lower === 'f' || lower === 'а') {
          e.preventDefault();
          onToggleFullscreen(!isFullscreen);
          return;
        }
        if (!sandboxConsole && (lower === 't' || lower === 'е')) {
          e.preventDefault();
          toggleTopTab('task');
          return;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    closeTopPanel,
    hasLinkedSwitch,
    sandboxConsole,
    inputRef,
    inspectorOpen,
    isFullscreen,
    onSwitchConsole,
    onToggleFullscreen,
    openTab,
    toggleTopTab,
    topologyOpen,
    tracksOpen,
  ]);

  const lastCmdIndex = useMemo(() => {
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i].kind === 'cmd') return i;
    }
    return -1;
  }, [entries]);

  const drillHints = useMemo<readonly [string, string]>(() => {
    if (Object.hasOwn(DRILL_PILOT_HINTS, scenarioId)) {
      return DRILL_PILOT_HINTS[scenarioId];
    }
    const pending = goals.filter((g) => !g.passed);
    const firstPending = pending[0]?.label ?? brief;
    const secondPending =
      pending.length > 1
        ? `Осталось выполнить: ${pending.map((g) => g.label).join('; ')}.`
        : 'Сверьте фактическое состояние хоста (файлы, права, сетевые параметры или сервисы) с критериями задания.';
    return [
      `Сфокусируйтесь на незакрытой цели: ${firstPending}`,
      secondPending,
    ];
  }, [scenarioId, goals, brief]);

  const cleanReference = useMemo(
    () => referenceSolution.filter((line) => line.trim().length > 0),
    [referenceSolution]
  );

  const selectedLink =
    selectedLinkIndex !== null ? topologyState.links[selectedLinkIndex] : undefined;
  const isHostCableSelected =
    selectedLink?.a === 'linux-host' || selectedLink?.b === 'linux-host';

  const activeOsLabel = activeConsole === 'switch' ? 'Cisco IOS' : 'Linux';
  const activeNodeName = activeConsole === 'switch' ? switchHostname : linuxHostname;

  // Shared Top Dropdown Panel Body (used in both Normal mode and Fullscreen mode)
  const renderTopPanelBody = (darkOnly: boolean) => {
    if (!openTab) return null;

    const surface = darkOnly
      ? 'bg-[#131210] border-b border-[#35312b] text-[#e7e1d6]'
      : 'bg-[#fffdf9] dark:bg-[#1b1916] border-t border-[#dfd8c8] dark:border-[#35312b] text-stone-800 dark:text-[#e7e1d6]';
    const muted = darkOnly ? 'text-[#9e9688]' : 'text-stone-500 dark:text-[#9e9688]';
    const subtleBorder = darkOnly ? 'border-[#35312b]' : 'border-[#e6dfd0] dark:border-[#35312b]';
    const segBg = darkOnly
      ? 'bg-[#1b1916] border-[#35312b]'
      : 'bg-[#ede7da] dark:bg-[#131210] border-[#dfd8c8] dark:border-[#35312b]';
    const segActive = darkOnly
      ? 'bg-[#2a2620] text-[#f5f0e6]'
      : 'bg-[#fcfaf4] dark:bg-[#2a2620] text-stone-950 dark:text-[#f5f0e6] shadow-xs';
    const segIdle = darkOnly
      ? 'text-[#9e9688] hover:text-[#f5f0e6]'
      : 'text-stone-600 dark:text-[#9e9688] hover:text-stone-900 dark:hover:text-[#f5f0e6]';
    const cardBtn = darkOnly
      ? 'border-[#35312b] bg-[#1b1916] text-[#e7e1d6] hover:border-[#524b41] hover:text-white'
      : 'border-[#dfd8c8] dark:border-[#35312b] bg-[#f7f3ea] dark:bg-[#131210] text-stone-800 dark:text-[#e7e1d6] hover:border-[#bfb5a0] dark:hover:border-[#524b41]';

    const effectiveDescription = isDrill && !showDetailsInDrill ? brief : description;
    const hasDetailedDiff = effectiveDescription.trim() !== brief.trim();

    return (
      <div
        role="region"
        aria-label="Выплывающая панель контекста"
        className={`shrink-0 px-3.5 py-2.5 text-[13px] leading-snug max-h-[38vh] overflow-y-auto ${surface}`}
      >
        {/* TAB 1: ЗАДАНИЕ */}
        {openTab === 'task' && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {hasDetailedDiff && (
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
                {isExam && examPhase === 'running' && (
                  <button
                    type="button"
                    onClick={onExamSubmit}
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11.5px] font-medium rounded bg-emerald-700 hover:bg-emerald-600 text-white whitespace-nowrap transition-colors"
                  >
                    Зафиксировать и проверить
                  </button>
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
                          ['exam', 'Проверка'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={mode === id}
                          onClick={() => onModeChange(id)}
                          className={`px-2 py-0.5 text-[11px] font-medium rounded whitespace-nowrap transition-colors ${
                            mode === id ? segActive : segIdle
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
                {hasGoals && showLiveGoalStatus && (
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

            {beginnerStep && (
              <div className={`grid gap-0.5 text-[11.5px] ${muted}`}>
                <p><strong>Что уже надо знать:</strong> {beginnerStep.need}</p>
                <p><strong>Зачем эта лаба:</strong> {beginnerStep.why}</p>
              </div>
            )}
            <p className="max-w-4xl">
              {taskVerbosity === 'short' || !hasDetailedDiff ? brief : effectiveDescription}
            </p>

            {!isDrill && compatNote && taskVerbosity === 'detailed' && (
              <p className={`text-[11.5px] ${muted}`}>{compatNote}</p>
            )}

            {isExam && examVerdict && (
              <ExamVerdictPanel
                verdict={examVerdict}
                onRetry={onExamRestart}
                onReviewInLearn={() => onModeChange('learn')}
                hideTimer
              />
            )}

            {receiptMsg && showLiveGoalStatus && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-md bg-emerald-50 dark:bg-[#0c1d14] border border-emerald-200 dark:border-[#1c422c] text-emerald-800 dark:text-emerald-300 text-[12px] font-medium">
                <span>{receiptMsg}</span>
                {onNextScenario && (
                  <button
                    type="button"
                    onClick={onNextScenario}
                    className="inline-flex items-center gap-1 text-emerald-900 dark:text-emerald-200 underline underline-offset-4 whitespace-nowrap"
                  >
                    Следующий сценарий
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {hasGoals && (taskVerbosity === 'detailed' || !hasDetailedDiff) && !examVerdict && (
              <ul
                className={`pt-2 border-t ${subtleBorder} grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5 text-[12px]`}
              >
                {goals.map((goal) => (
                  <li key={goal.id} className="flex items-start gap-2">
                    {!showLiveGoalStatus ? (
                      <Circle className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${darkOnly ? 'text-[#474139]' : 'text-stone-300 dark:text-[#474139]'}`} />
                    ) : goal.passed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    ) : (
                      <Circle className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${darkOnly ? 'text-[#474139]' : 'text-stone-300 dark:text-[#474139]'}`} />
                    )}
                    <span className={showLiveGoalStatus && goal.passed ? `${muted} line-through` : ''}>
                      {goal.label}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* TAB 2: ЦЕЛИ */}
        {openTab === 'goals' && hasGoals && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={`text-[12px] ${muted}`}>
                {isExam && examPhase === 'running'
                  ? 'Критерии проверки оцениваются после нажатия «Зафиксировать и проверить».'
                  : 'Каждая цель проверяется по живому состоянию хоста и сети.'}
              </span>
              <div className="flex items-center gap-2">
                {isExam && examPhase === 'running' && (
                  <button
                    type="button"
                    onClick={onExamSubmit}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px] font-medium rounded bg-emerald-700 hover:bg-emerald-600 text-white whitespace-nowrap transition-colors"
                  >
                    Зафиксировать и проверить
                  </button>
                )}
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
            </div>

            <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2 text-[12.5px]">
              {goals.map((goal) => (
                <li key={goal.id} className="flex items-start gap-2">
                  {!showLiveGoalStatus ? (
                    <Circle className={`w-4 h-4 shrink-0 mt-0.5 ${darkOnly ? 'text-[#474139]' : 'text-stone-300 dark:text-[#474139]'}`} />
                  ) : goal.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className={`w-4 h-4 shrink-0 mt-0.5 ${darkOnly ? 'text-[#474139]' : 'text-stone-300 dark:text-[#474139]'}`} />
                  )}
                  <div className="min-w-0">
                    <span className={showLiveGoalStatus && goal.passed ? `${muted} line-through` : ''}>
                      {goal.label}
                    </span>
                    {showLiveGoalStatus && !goal.passed && !isDrill && goal.failHint && (
                      <div className="mt-0.5 text-[11.5px] text-amber-700 dark:text-amber-300">
                        {goal.failHint}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* TAB 3: ПОДСКАЗКИ (Обучение) / ЗАСТРЯЛ? (Отработка) */}
        {openTab === 'hints' && !isExam && (
          <div className="space-y-2.5">
            {isDrill ? (
              drillFinished ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[12.5px]">Разбор после попытки</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={onReset}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border transition-colors ${cardBtn}`}
                      >
                        <RotateCcw className="w-3 h-3" />
                        Начать заново
                      </button>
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
                  </div>
                  {cleanReference.length > 0 ? (
                    <ol
                      aria-label="Пример решения"
                      className="list-decimal pl-5 space-y-1 font-mono text-[12px] text-stone-800 dark:text-[#e7e1d6]"
                    >
                      {cleanReference.map((line, i) => (
                        <li key={i} className="whitespace-pre-wrap break-words">
                          {line}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className={`text-[12px] ${muted}`}>Эталон для этой лабораторной не задан.</p>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`text-[12px] ${muted}`}>
                      Отработка · концептуальные подсказки без CLI-синтаксиса (2 уровня)
                    </span>
                    <div className="flex items-center gap-2">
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
                  </div>

                  {drillHintLevel === 0 ? (
                    <button
                      type="button"
                      onClick={() => setDrillHintLevel(1)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors ${cardBtn}`}
                    >
                      <Lightbulb className="w-3.5 h-3.5" />
                      Показать идею (1/2)
                    </button>
                  ) : (
                    <div className="space-y-1.5 text-[12.5px]" aria-live="polite">
                      <p>
                        <strong className="font-semibold">Куда посмотреть:</strong> {drillHints[0]}
                      </p>
                      {drillHintLevel === 1 ? (
                        <button
                          type="button"
                          onClick={() => setDrillHintLevel(2)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors ${cardBtn}`}
                        >
                          Что проверить? (2/2)
                        </button>
                      ) : (
                        <p>
                          <strong className="font-semibold">Что проверить:</strong> {drillHints[1]}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )
            ) : (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`text-[12px] ${muted}`}>
                    Подсказка по сценарию (вводите команды вручную в терминале · Tab дополняет имена и пути)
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

                {!learnHintOpen ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[12.5px]">{drillHints[0]}</p>
                    <button
                      type="button"
                      onClick={() => setLearnHintOpen(true)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors ${cardBtn}`}
                    >
                      <Lightbulb className="w-3.5 h-3.5" />
                      Показать ориентир команд
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <p className="text-[12.5px]">{drillHints[0]}</p>
                    <div
                      className={`px-3 py-2 rounded-md border ${subtleBorder} bg-[#f7f3ea] dark:bg-[#131210] font-mono text-[12px] break-words`}
                    >
                      {hintText}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  // Unified Slim Context Bar above the console in normal mode (1-to-1 with Network CLI)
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
              <span>Задание</span>
              {openTab === 'task' ? (
                <ChevronUp className="w-3.5 h-3.5 opacity-75" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 opacity-75" />
              )}
            </button>

            {hasGoals && (
              <button
                type="button"
                aria-expanded={openTab === 'goals'}
                onClick={() => toggleTopTab('goals')}
                className={tabBtn(openTab === 'goals')}
              >
                <span>Цели</span>
                {showLiveGoalStatus && (
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      allPassed ? 'text-emerald-500' : 'opacity-70'
                    }`}
                  >
                    {passedGoalsCount}/{goals.length}
                  </span>
                )}
              </button>
            )}

            {!isExam && (
              <button
                type="button"
                aria-expanded={openTab === 'hints'}
                onClick={() => toggleTopTab('hints')}
                className={tabBtn(openTab === 'hints')}
              >
                <Lightbulb className="w-3.5 h-3.5" />
                <span>{isDrill ? (drillFinished ? 'Разбор' : 'Застрял?') : 'Подсказки'}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-[11.5px] font-mono text-stone-500 dark:text-[#9e9688] shrink-0">
            <span className="hidden lg:inline">
              {hasLinkedSwitch ? 'Alt+1..2 узлы · ' : ''}Alt+M схема · Alt+I инспектор · Alt+F экран
            </span>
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

  // Pure Black #000000 Full-Width Terminal (1-to-1 with Network CLI)
  const renderPureBlackTerminal = (fullscreenStage: boolean) => {
    const consoleNodes: readonly {
      readonly id: string;
      readonly name: string;
      readonly osTag: string;
    }[] = sandboxConsole
      ? sandboxConsole.nodes.map((id) => ({ id, name: id, osTag: 'Linux' }))
      : hasLinkedSwitch
      ? [
          { id: 'linux', name: linuxHostname, osTag: 'Linux' },
          { id: 'switch', name: switchHostname, osTag: 'IOS' },
        ]
      : [{ id: 'linux', name: linuxHostname, osTag: 'Linux' }];

    return (
      <div
        className={`flex flex-col bg-[#000000] text-[#ededed] overflow-hidden ${
          fullscreenStage
            ? 'flex-1 min-h-0'
            : isMobile && compactMobileContext
            ? 'flex-1 min-h-0 rounded-lg border border-[#1f1f1f]'
            : isMobile
            ? 'flex-1 min-h-[360px] h-[calc(100dvh-265px)] max-h-[520px] rounded-lg border border-[#1f1f1f]'
            : 'h-[clamp(360px,calc(100vh-375px),620px)] min-h-[360px] rounded-lg border border-[#1f1f1f]'
        }`}
      >
        {/* Ultra-slim single top bar (#000000) */}
        <div className={`shrink-0 min-h-10 px-3 py-1.5 flex items-center justify-between gap-2 bg-[#000000] border-b border-[#1a1a1a] ${sandboxConsole && fullscreenStage && isMobile ? 'flex-wrap' : ''}`}>
          {/* Left: Single-line horizontally scrollable node tabs with emerald dot & OS tag */}
          <div
            role="group"
            aria-label="Устройства терминала"
            className={`flex flex-1 flex-nowrap items-center min-w-0 ${sandboxConsole && isMobile ? 'gap-0.5' : 'gap-1.5 overflow-x-auto [scrollbar-width:none]'} ${sandboxConsole && isMobile && fullscreenStage ? 'basis-full' : ''}`}
          >
            {consoleNodes.map((node, index) => {
              const active = node.id === (sandboxConsole?.active ?? activeConsole);
              return (
                <button
                  key={node.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    if (sandboxConsole) sandboxConsole.onSelect(node.id);
                    else onSwitchConsole(node.id === 'switch' ? 'switch' : 'linux');
                    if (!(sandboxConsole && isMobile)) {
                      window.requestAnimationFrame(() =>
                        inputRef.current?.focus({ preventScroll: true })
                      );
                    }
                  }}
                  title={
                    hasLinkedSwitch || sandboxConsole
                      ? `${node.name} · ${node.osTag} (Alt+${index + 1})`
                      : `${node.name} · ${node.osTag}`
                  }
                  className={`inline-flex items-center rounded py-1 font-mono whitespace-nowrap transition-colors ${sandboxConsole && isMobile ? 'justify-center gap-1 px-1.5 text-[11px] flex-1' : 'gap-1.5 px-2.5 text-[12px] shrink-0'} focus-visible:outline focus-visible:outline-1 focus-visible:outline-white/70 ${
                    active
                      ? 'bg-[#23201b] text-[#faf6ee] border border-[#575046] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                      : 'text-[#8a8377] border border-transparent hover:text-[#e7e1d6] hover:bg-[#141311]'
                  }`}
                >
                  {active && (!sandboxConsole || !isMobile) && (
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)] shrink-0"
                    />
                  )}
                  {!isMobile && (hasLinkedSwitch || sandboxConsole) && (
                    <span
                      className={`text-[10px] tabular-nums ${
                        active ? 'text-[#a89f91]' : 'text-[#5c564e]'
                      }`}
                    >
                      {index + 1}
                    </span>
                  )}
                  <span className={active ? 'font-semibold text-white' : ''}>{node.name}</span>
                  {!(sandboxConsole && isMobile) && <span
                    className={`text-[10px] tracking-wide ${
                      active ? 'text-[#b8afa2]' : 'text-[#666057]'
                    }`}
                  >
                    · {node.osTag}
                  </span>}
                </button>
              );
            })}

            <span className="hidden sm:inline font-mono text-[11px] text-[#736c62] truncate ml-1 select-none">
              {activeConsole === 'switch'
                ? 'switchport / vlan'
                : `${linuxUser} · ${linuxCwd}`}
            </span>
          </div>

          {/* Right: Fullscreen panel triggers + OS badge + Clear + Fullscreen exit */}
          <div className="flex items-center gap-1 shrink-0">
            {fullscreenStage && (
              <>
                {!sandboxConsole && <button
                  type="button"
                  aria-expanded={openTab === 'task'}
                  onClick={() => toggleTopTab('task')}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11.5px] font-medium whitespace-nowrap transition-colors border ${
                    openTab === 'task'
                      ? 'border-[#575046] bg-[#23201b] text-white'
                      : 'border-transparent text-[#a39a8e] hover:text-white hover:bg-[#141311]'
                  }`}
                >
                  <span>Задание</span>
                </button>}
                {hasGoals && (
                  <button
                    type="button"
                    aria-expanded={openTab === 'goals'}
                    onClick={() => toggleTopTab('goals')}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11.5px] font-medium whitespace-nowrap transition-colors border ${
                      openTab === 'goals'
                        ? 'border-[#575046] bg-[#23201b] text-white'
                        : 'border-transparent text-[#a39a8e] hover:text-white hover:bg-[#141311]'
                    }`}
                  >
                    <span>Цели</span>
                    {showLiveGoalStatus && (
                      <span
                        className={`font-mono text-[10.5px] ${
                          allPassed ? 'text-emerald-400' : 'text-[#80776b]'
                        }`}
                      >
                        {passedGoalsCount}/{goals.length}
                      </span>
                    )}
                  </button>
                )}
                {!sandboxConsole && !isExam && (
                  <button
                    type="button"
                    aria-expanded={openTab === 'hints'}
                    onClick={() => toggleTopTab('hints')}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11.5px] font-medium whitespace-nowrap transition-colors border ${
                      openTab === 'hints'
                        ? 'border-[#575046] bg-[#23201b] text-white'
                        : 'border-transparent text-[#a39a8e] hover:text-white hover:bg-[#141311]'
                    }`}
                  >
                    <Lightbulb className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">
                      {isDrill ? (drillFinished ? 'Разбор' : 'Застрял?') : 'Подсказки'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setInspectorOpen(false);
                    setTopologyOpen((v) => !v);
                  }}
                  title="Схема сети (Alt+M)"
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11.5px] font-medium whitespace-nowrap transition-colors border ${
                    topologyOpen
                      ? 'border-[#575046] bg-[#23201b] text-white'
                      : 'border-transparent text-[#a39a8e] hover:text-white hover:bg-[#141311]'
                  }`}
                >
                  <Network className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Схема</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTopologyOpen(false);
                    setInspectorOpen((v) => !v);
                  }}
                  title="Инспектор системы (Alt+I)"
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11.5px] font-medium whitespace-nowrap transition-colors border ${
                    inspectorOpen
                      ? 'border-[#575046] bg-[#23201b] text-white'
                      : 'border-transparent text-[#a39a8e] hover:text-white hover:bg-[#141311]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Инспектор</span>
                </button>
              </>
            )}

            {/* Read-only OS badge of active node */}
            <span
              data-os-badge="true"
              title="Операционная система активного узла"
              className="inline-flex items-center justify-center px-2.5 py-1 rounded text-[11.5px] font-mono text-[#bfb7a9] bg-[#131210] border border-[#2b2823] whitespace-nowrap shrink-0 select-none"
            >
              {activeOsLabel}
            </span>

            <button
              type="button"
              onClick={() => {
                onClearConsole();
                inputRef.current?.focus({ preventScroll: true });
              }}
              title="Очистить консоль (Ctrl+L)"
              aria-label="Очистить консоль"
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11.5px] text-[#8a8377] hover:text-white hover:bg-[#141311] whitespace-nowrap transition-colors"
            >
              <Eraser className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Очистить</span>
            </button>

            {fullscreenStage && (
              <button
                type="button"
                onClick={() => onToggleFullscreen(false)}
                title="Выйти из полноэкранного режима (Esc)"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11.5px] font-medium text-[#e7e1d6] hover:text-white bg-[#1b1916] hover:bg-[#26231e] border border-[#35312b] whitespace-nowrap transition-colors ml-0.5"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Выйти</span>
                <span className="hidden sm:inline font-mono text-[10px] text-[#8a8377]">Esc</span>
              </button>
            )}
          </div>
        </div>

        {/* Fullscreen: top dropdown panel */}
        {fullscreenStage && !sandboxConsole && renderTopPanelBody(true)}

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
            {allPassed && onNextScenario && (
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

        {/* Pure Black Scrollback Terminal Buffer */}
        <div
          ref={scrollContainerRef}
          onClick={() => inputRef.current?.focus({ preventScroll: true })}
          role="log"
          aria-label="Вывод терминала Linux Lab"
          aria-live="polite"
          className={`flex-1 min-h-0 overflow-y-auto cursor-text font-mono bg-[#000000] ${
            isMobile
              ? 'px-3 py-2.5 text-[12.5px] leading-[1.48] space-y-1.5'
              : fullscreenStage
              ? 'px-5 py-4 text-[13.5px] leading-[1.58] space-y-1.5'
              : 'px-4 py-3.5 text-[13.5px] leading-[1.56] space-y-1.5'
          }`}
        >
          {entries.map((entry, idx) => {
            const isFresh = lastCmdIndex === -1 ? false : idx >= lastCmdIndex;
            return (
              <div key={entry.id} className="whitespace-pre-wrap break-words">
                {entry.kind === 'cmd' && (
                  <div>
                    <span className={`select-none ${isFresh ? 'text-[#9e9e9e]' : 'text-[#525252]'}`}>
                      {entry.prompt}{' '}
                    </span>
                    <span className={isFresh ? 'text-white font-medium' : 'text-[#8a8a8a]'}>
                      {entry.cmd}
                    </span>
                  </div>
                )}
                {entry.kind === 'stdout' && (
                  <div className={isFresh ? 'text-[#ededed]' : 'text-[#737373]'}>{entry.text}</div>
                )}
                {entry.kind === 'stderr' && (
                  <div className={isFresh ? 'text-[#f87171]' : 'text-[#8f4a4a]'}>{entry.text}</div>
                )}
                {entry.kind === 'info' && (
                  <div
                    className={
                      isFresh || idx === entries.length - 1
                        ? 'text-[#d4d4d4] text-[12px]'
                        : 'text-[#666666] text-[12px]'
                    }
                  >
                    {entry.text}
                  </div>
                )}
              </div>
            );
          })}
          <div ref={endRef} />
        </div>

        {/* Native Pure Black Mobile Quick-Keys Bar (Tab, ?, ↑, ↓, ^C) */}
        {isMobile && (
          <div className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-[#050505] border-t border-[#1a1a1a] overflow-x-auto [scrollbar-width:none]">
            <button
              type="button"
              disabled={terminalLocked}
              onMouseDown={(e) => e.preventDefault()}
              onClick={onQuickTab}
              className="px-2.5 py-1 min-h-[28px] text-xs font-mono rounded border border-[#2b2823] bg-[#131210] text-[#f5f0e6] active:bg-[#24211c] whitespace-nowrap disabled:opacity-40"
            >
              Tab
            </button>
            <button
              type="button"
              disabled={terminalLocked}
              onMouseDown={(e) => e.preventDefault()}
              onClick={onQuickHelp}
              className="px-2.5 py-1 min-h-[28px] text-xs font-mono rounded border border-[#2b2823] bg-[#131210] text-[#f5f0e6] active:bg-[#24211c] whitespace-nowrap disabled:opacity-40"
            >
              ?
            </button>
            <button
              type="button"
              disabled={terminalLocked}
              onMouseDown={(e) => e.preventDefault()}
              onClick={onQuickUp}
              aria-label="Предыдущая команда"
              className="px-2.5 py-1 min-h-[28px] text-xs font-mono rounded border border-[#2b2823] bg-[#131210] text-[#f5f0e6] active:bg-[#24211c] whitespace-nowrap disabled:opacity-40"
            >
              ↑
            </button>
            <button
              type="button"
              disabled={terminalLocked}
              onMouseDown={(e) => e.preventDefault()}
              onClick={onQuickDown}
              aria-label="Следующая команда"
              className="px-2.5 py-1 min-h-[28px] text-xs font-mono rounded border border-[#2b2823] bg-[#131210] text-[#f5f0e6] active:bg-[#24211c] whitespace-nowrap disabled:opacity-40"
            >
              ↓
            </button>
            <button
              type="button"
              disabled={terminalLocked}
              onMouseDown={(e) => e.preventDefault()}
              onClick={onQuickCtrlC}
              aria-label="Прервать ввод Ctrl+C"
              className="px-2.5 py-1 min-h-[28px] text-xs font-mono rounded border border-[#2b2823] bg-[#131210] text-[#f5f0e6] active:bg-[#24211c] whitespace-nowrap disabled:opacity-40"
            >
              ^C
            </button>
          </div>
        )}

        {/* Pure Black Input Line */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onRunLine(input);
          }}
          className={`shrink-0 flex items-center gap-2 bg-[#000000] border-t border-[#1a1a1a] ${
            isMobile ? 'px-3 py-2' : fullscreenStage ? 'px-5 py-3' : 'px-4 py-2.5'
          }`}
        >
          <span className={`font-mono text-[13px] text-[#a3a3a3] whitespace-nowrap select-none ${sandboxConsole && isMobile ? 'max-w-[42%] truncate' : ''}`} title={sandboxConsole ? prompt : undefined}>
            {prompt}
          </span>
          <input
            ref={inputRef}
            type="text"
            value={input}
            disabled={terminalLocked}
            onChange={(e) => onInputChange(e.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder={
              terminalLocked
                ? 'Попытка завершена — нажмите «Сброс»'
                : isMobile
                ? activeConsole === 'switch'
                  ? 'Команда, ? или Tab'
                  : 'Команда, help или Tab'
                : activeConsole === 'switch'
                ? 'enable, conf t, ? или Tab'
                : isDrill
                ? 'Команда, help или Tab'
                : 'ip a, ls -la, help или Tab'
            }
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            enterKeyHint="send"
            spellCheck={false}
            aria-label="Строка ввода команды терминала"
            className="flex-1 min-w-0 bg-transparent text-white font-mono text-[16px] md:text-[13.5px] leading-tight placeholder:text-[#4a4640] focus:outline-none disabled:opacity-50"
          />
          {!isMobile && activeConsole === 'switch' && (
            <button
              type="button"
              disabled={terminalLocked}
              onClick={onQuickHelp}
              title="Контекстная справка ?"
              className="px-2 py-0.5 text-xs font-mono rounded border border-[#2b2823] bg-[#0a0a0a] text-[#8a8377] hover:text-white hover:border-[#474139] shrink-0 transition-colors disabled:opacity-40"
            >
              ?
            </button>
          )}
          {isMobile && (
            <button
              type="submit"
              disabled={terminalLocked}
              onMouseDown={(e) => e.preventDefault()}
              className="px-2.5 py-1 text-xs font-mono rounded border border-[#35312b] bg-[#1b1916] text-[#f5f0e6] active:bg-[#2a2620] whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              Enter
            </button>
          )}
        </form>
      </div>
    );
  };

  // Floating Topology Modal (Alt+M / Схема) — warm graphite #131210 / #1b1916
  const renderTopologyModal = () => {
    if (!topologyOpen) return null;
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Схема сети"
        onClick={() => {
          setTopologyOpen(false);
          window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
        }}
        className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-[2px]"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-[940px] max-h-[90vh] flex flex-col rounded-xl border border-[#35312b] bg-[#131210] text-[#f5f0e6] shadow-2xl overflow-hidden"
        >
          {/* Single-row title + X on 390px mobile */}
          <div className="shrink-0 px-3 sm:px-4 py-2 sm:py-2.5 border-b border-[#35312b] flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 bg-[#1b1916]">
            <span className="order-1 text-[13px] font-semibold text-[#f5f0e6] whitespace-nowrap">
              Схема сети
            </span>
            <button
              type="button"
              onClick={() => {
                setTopologyOpen(false);
                window.requestAnimationFrame(() =>
                  inputRef.current?.focus({ preventScroll: true })
                );
              }}
              aria-label="Закрыть схему"
              className="order-2 sm:order-3 inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs text-[#9e9688] hover:text-white hover:bg-[#26231e] transition-colors shrink-0"
            >
              <span className="hidden sm:inline font-mono text-[10.5px]">Esc</span>
              <X className="w-4 h-4" />
            </button>
            <div className="order-3 sm:order-2 w-full sm:w-auto sm:flex-1 flex items-center gap-2 min-w-0 overflow-x-auto [scrollbar-width:none]">
              <div
                role="group"
                aria-label="Слой топологии"
                className="flex items-center p-0.5 rounded-md bg-[#131210] border border-[#35312b] shrink-0"
              >
                {TOPOLOGY_LAYERS.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={topologyOverlay === id}
                    onClick={() => onTopologyOverlayChange(id)}
                    className={`px-2.5 py-1 text-[11px] sm:text-[11.5px] font-medium rounded whitespace-nowrap transition-colors ${
                      topologyOverlay === id
                        ? 'bg-[#2a2620] text-[#f5f0e6]'
                        : 'text-[#9e9688] hover:text-[#f5f0e6]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Warm Graphite Topology Canvas */}
          <div className="dark shrink-0 h-[360px] sm:h-[440px] p-3 bg-[#131210] flex flex-col min-h-0">
            <TopologyCanvas
              key={`${scenarioId}:${resetIndex}`}
              state={topologyState}
              activeDeviceId={sandboxConsole?.active ?? (activeConsole === 'switch' ? 'sw1' : 'linux-host')}
              passiveDeviceIds={sandboxConsole ? Object.keys(topologyState.devices).filter((id) => !sandboxConsole.nodes.includes(id)) : undefined}
              overlay={topologyOverlay}
              selectedLinkIndex={selectedLinkIndex}
              activeTrace={null}
              onSelectDevice={(devId) => onSelectTopologyDevice(devId, true)}
              onSelectLink={(idx) => onSelectLink(selectedLinkIndex === idx ? null : idx)}
              onChangeOverlay={onTopologyOverlayChange}
              onGoToConsole={() => {
                setTopologyOpen(false);
                window.requestAnimationFrame(() =>
                  inputRef.current?.focus({ preventScroll: true })
                );
              }}
              onGoToTasks={() => {
                if (sandboxConsole) return;
                setTopologyOpen(false);
                setOpenTab('task');
              }}
              compact={isMobile}
              hideFullscreenButton
            />
          </div>

          {/* Selected Cable L1 Break / Restore Strip */}
          {selectedLink && (
            <div className="shrink-0 px-4 py-2 border-t border-[#35312b] bg-[#181613] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-mono text-[11.5px] text-[#e7e1d6]">
                <span className="font-semibold">
                  {topologyState.devices[selectedLink.a]?.hostname ?? selectedLink.a} ({selectedLink.aIf})
                </span>
                <span className="mx-1.5 text-[#736c62]">↔</span>
                <span className="font-semibold">
                  {topologyState.devices[selectedLink.b]?.hostname ?? selectedLink.b} ({selectedLink.bIf})
                </span>
                <span
                  className={`ml-2 font-semibold ${
                    selectedLink.up ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {selectedLink.up ? 'PHY UP' : 'PHY DOWN'}
                </span>
              </div>
              {!sandboxConsole && isHostCableSelected && (
                <button
                  type="button"
                  disabled={terminalLocked}
                  onClick={onToggleCable}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border whitespace-nowrap transition-colors disabled:opacity-40 ${
                    cableUp
                      ? 'border-rose-800 bg-rose-950/60 text-rose-200 hover:bg-rose-900/60'
                      : 'border-emerald-800 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/60'
                  }`}
                >
                  <Unplug className="w-3 h-3" />
                  {cableUp ? 'Разорвать кабель (L1)' : 'Восстановить кабель'}
                </button>
              )}
            </div>
          )}

          {/* Footer: Quick Ping (non-Drill) + Go to Console */}
          <div className="shrink-0 px-3 sm:px-4 py-2.5 border-t border-[#35312b] bg-[#1b1916] flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
            {!isDrill && onQuickPing ? (
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <Wifi className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="font-mono text-[11px] text-[#bfb7a9] whitespace-nowrap">
                  Ping из {linuxHostname}:
                </span>
                <input
                  type="text"
                  value={pingTarget}
                  disabled={terminalLocked}
                  onChange={(e) => onPingTargetChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      onQuickPing();
                      setTopologyOpen(false);
                    }
                  }}
                  aria-label="Целевой IP для ping"
                  className="w-32 px-2 py-1 text-[11.5px] font-mono rounded border border-[#35312b] bg-[#131210] text-[#f5f0e6] focus:outline-none focus:border-[#6e6559]"
                />
                <button
                  type="button"
                  disabled={terminalLocked}
                  onClick={() => {
                    onQuickPing();
                    setTopologyOpen(false);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-emerald-700 hover:bg-emerald-600 text-white whitespace-nowrap transition-colors disabled:opacity-40"
                >
                  <Play className="w-3 h-3" />
                  Ping
                </button>
              </div>
            ) : (
              <span className="font-mono text-[11px] text-[#9e9688]">
                {isDrill ? 'Отработка · проверяйте связность командами в консоли' : 'Проверяйте связность командами в консоли'}
              </span>
            )}

            <button
              type="button"
              onClick={() => {
                setTopologyOpen(false);
                window.requestAnimationFrame(() =>
                  inputRef.current?.focus({ preventScroll: true })
                );
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11.5px] font-medium bg-[#26231e] hover:bg-[#332f28] text-[#f5f0e6] border border-[#3d372f] whitespace-nowrap shrink-0 transition-colors"
            >
              <TerminalIcon className="w-3.5 h-3.5" />
              <span>К консоли {activeNodeName}</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  // Floating System Inspector Modal (Alt+I / Инспектор) — preserves all 4 tabs (Файлы | Сеть | Сервисы | Lab Core)
  const renderInspectorModal = () => {
    if (!inspectorOpen) return null;
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Инспектор системы"
        onClick={() => {
          setInspectorOpen(false);
          window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
        }}
        className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-[2px]"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-[820px] max-h-[86vh] flex flex-col rounded-xl border border-[#dfd8c8] dark:border-[#35312b] bg-[#fffdf9] dark:bg-[#131210] text-stone-900 dark:text-[#f5f0e6] shadow-2xl overflow-hidden"
        >
          {/* Single-row title + X on 390px mobile */}
          <div className="shrink-0 px-3 sm:px-4 py-2 sm:py-2.5 border-b border-[#dfd8c8] dark:border-[#35312b] flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 bg-[#f7f3ea] dark:bg-[#1b1916]">
            <span className="order-1 text-[13px] font-semibold text-stone-900 dark:text-[#f5f0e6] whitespace-nowrap">
              Инспектор · {linuxHostname}
            </span>
            <button
              type="button"
              onClick={() => {
                setInspectorOpen(false);
                window.requestAnimationFrame(() =>
                  inputRef.current?.focus({ preventScroll: true })
                );
              }}
              aria-label="Закрыть инспектор"
              className="order-2 sm:order-3 inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs text-stone-600 dark:text-[#9e9688] hover:text-stone-950 dark:hover:text-white hover:bg-[#ebe4d5] dark:hover:bg-[#26231e] transition-colors shrink-0"
            >
              <span className="hidden sm:inline font-mono text-[10.5px]">Esc</span>
              <X className="w-4 h-4" />
            </button>
            <div className="order-3 sm:order-2 w-full sm:w-auto sm:flex-1 flex items-center gap-1 min-w-0 overflow-x-auto [scrollbar-width:none]">
              <div
                role="tablist"
                aria-label="Вкладки инспектора Linux"
                className="inline-flex items-center p-0.5 rounded-md bg-[#ede7da] dark:bg-[#131210] border border-[#dfd8c8] dark:border-[#35312b] shrink-0"
              >
                {INSPECTOR_TABS.map((tab) => {
                  const active = inspectorTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setInspectorTab(tab.id)}
                      className={`px-2.5 py-1 text-[11.5px] font-medium rounded whitespace-nowrap transition-colors ${
                        active
                          ? 'bg-[#fcfaf4] dark:bg-[#2a2620] text-stone-950 dark:text-[#f5f0e6] shadow-xs'
                          : 'text-stone-600 dark:text-[#9e9688] hover:text-stone-950 dark:hover:text-[#f5f0e6]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4">
            {renderInspectorDetail(inspectorTab)}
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
        {renderTopologyModal()}
        {renderInspectorModal()}
      </>
    );
  }

  const mobileToolButton =
    'border-[#cfc6b4] dark:border-[#35312b] bg-[#fcfaf4] dark:bg-[#1b1916] text-stone-800 dark:text-[#e7e1d6] hover:bg-[#ede7da] dark:hover:bg-[#24211c]';
  // NORMAL VIEW — Single-Row Toolbar + Collapsible Track Filter + Compact Context Strip + Full-Width Pure Black Terminal
  return (
    <>
      <div className="space-y-2">
        <div className={`flex ${isMobile ? 'flex-col items-stretch' : 'flex-wrap items-center justify-between'} gap-2 pb-2 border-b border-[#dfd8c8] dark:border-[#35312b]`}>
          <div className={`flex ${isMobile ? 'flex-nowrap' : 'flex-wrap'} items-center gap-2 min-w-0`}>
            {!sandboxConsole && <button
              type="button"
              aria-expanded={tracksOpen}
              onClick={() => setTracksOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap transition-colors ${
                tracksOpen
                  ? 'border-stone-900 bg-stone-900 text-stone-50 dark:border-[#e7e1d6] dark:bg-[#f5f0e6] dark:text-[#131210]'
                  : 'border-[#cfc6b4] dark:border-[#35312b] bg-[#fcfaf4] dark:bg-[#1b1916] text-stone-800 dark:text-[#e7e1d6] hover:bg-[#ede7da] dark:hover:bg-[#24211c]'
              }`}
            >
              <FolderKanban className="w-3.5 h-3.5" />
              <span>{trackCatalogLabel}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${tracksOpen ? 'rotate-180' : ''}`}
              />
            </button>}
            <div className={isMobile ? "min-w-0 flex-1" : "min-w-0"}>{scenarioSelector}</div>
          </div>

          <div className={`flex items-center gap-1.5 ${isMobile ? 'min-w-0 flex-nowrap' : 'flex-wrap shrink-0'}`}>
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
                    ['exam', 'Проверка'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={mode === id}
                    onClick={() => onModeChange(id)}
                    className={`${isMobile ? 'px-2' : 'px-2.5'} py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                      mode === id
                        ? 'bg-[#fcfaf4] dark:bg-[#2a2620] text-stone-950 dark:text-[#f5f0e6] shadow-xs'
                        : 'text-stone-600 dark:text-[#9e9688] hover:text-stone-900 dark:hover:text-[#f5f0e6]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {isMobile ? (
              <div className="flex shrink-0 items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  onClick={() => {
                    onReset();
                    window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
                  }}
                  title={sandboxConsole ? 'Сбросить все узлы Sandbox' : 'Сбросить хост'}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium whitespace-nowrap ${mobileToolButton}`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Сброс</span>
                </button>
                <div className="relative" ref={mobileActionsRef}>
                  <button
                    type="button"
                    ref={mobileActionsButtonRef}
                    aria-label="Ещё действия"
                    aria-expanded={mobileActionsOpen}
                    aria-controls={mobileActionsOpen ? 'linux-mobile-actions' : undefined}
                    onClick={() => setMobileActionsOpen((open) => !open)}
                    className={`inline-flex items-center justify-center rounded-md border px-2 py-1.5 text-xs font-medium ${mobileToolButton}`}
                  >
                    <Ellipsis className="w-4 h-4" />
                  </button>
                  {mobileActionsOpen && (
                    <div
                      id="linux-mobile-actions"
                      role="group"
                      aria-label="Действия стенда"
                      className="absolute right-0 top-full z-50 mt-1 w-40 rounded-md border border-[#dfd8c8] dark:border-[#35312b] bg-[#fcfaf4] dark:bg-[#1b1916] p-1 shadow-md"
                    >
                      {lessonReturn && (
                        <a
                          href={lessonReturn.href}
                          title={lessonReturn.title}
                          className="flex w-full items-center gap-2 rounded px-2.5 py-2 text-left text-xs font-medium text-stone-800 dark:text-[#e7e1d6] hover:bg-[#ede7da] dark:hover:bg-[#24211c] focus-visible:outline focus-visible:outline-1"
                        >
                          {lessonReturn.label}
                        </a>
                      )}
                      {([
                        { label: 'Схема', Icon: Network, run: () => { setInspectorOpen(false); setTopologyOpen(true); } },
                        { label: 'Инспектор', Icon: Layers, run: () => { setTopologyOpen(false); setInspectorOpen(true); } },
                        { label: 'Весь экран', Icon: Maximize2, run: () => onToggleFullscreen(true) },
                      ]).map(({ label, Icon, run }) => (
                        <button
                          key={label}
                          type="button"
                          onClick={() => { setMobileActionsOpen(false); run(); }}
                          className="flex w-full items-center gap-2 rounded px-2.5 py-2 text-left text-xs font-medium text-stone-800 dark:text-[#e7e1d6] hover:bg-[#ede7da] dark:hover:bg-[#24211c] focus-visible:outline focus-visible:outline-1"
                        >
                          <Icon className="w-3.5 h-3.5" />
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setInspectorOpen(false);
                    setTopologyOpen(true);
                  }}
                  title="Открыть схему сети (Alt+M)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-[#35312b] bg-[#fcfaf4] dark:bg-[#1b1916] text-stone-800 dark:text-[#e7e1d6] hover:bg-[#ede7da] dark:hover:bg-[#24211c] whitespace-nowrap transition-colors"
                >
                  <Network className="w-3.5 h-3.5" />
                  <span>Схема</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTopologyOpen(false);
                    setInspectorOpen(true);
                  }}
                  title="Открыть системный инспектор (Alt+I)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-[#35312b] bg-[#fcfaf4] dark:bg-[#1b1916] text-stone-800 dark:text-[#e7e1d6] hover:bg-[#ede7da] dark:hover:bg-[#24211c] whitespace-nowrap transition-colors"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Инспектор</span>
                </button>

                <button
                  type="button"
                  onClick={onReset}
                  title={sandboxConsole ? "Сбросить все узлы Sandbox" : "Сбросить хост"}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-[#35312b] bg-[#fcfaf4] dark:bg-[#1b1916] text-stone-800 dark:text-[#e7e1d6] hover:bg-[#ede7da] dark:hover:bg-[#24211c] whitespace-nowrap transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Сброс</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleFullscreen(true)}
                  title="Полный экран (Alt+F)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-stone-900 dark:bg-[#f5f0e6] text-stone-50 dark:text-[#131210] hover:bg-stone-800 dark:hover:bg-white whitespace-nowrap transition-colors"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Весь экран</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Collapsible Track Filter Bar */}
        {tracksOpen && (
          <div className="rounded-lg border border-[#dfd8c8] dark:border-[#35312b] bg-[#f7f3ea] dark:bg-[#131210] p-3">
            {trackCatalogPanel}
          </div>
        )}

        {isMobile && compactMobileContext ? (
          <div
            className="flex flex-col gap-2 min-w-0"
            style={{ height: 'calc(clamp(360px, 100dvh - 265px, 520px) + 44px)' }}
          >
            <div className="shrink-0">{renderNormalTopContextStrip()}</div>
            {renderPureBlackTerminal(false)}
          </div>
        ) : (
          <>
            {!sandboxConsole && renderNormalTopContextStrip()}
            <div className="flex flex-col min-w-0">{renderPureBlackTerminal(false)}</div>
          </>
        )}
      </div>

      {renderTopologyModal()}
      {renderInspectorModal()}
    </>
  );
};
