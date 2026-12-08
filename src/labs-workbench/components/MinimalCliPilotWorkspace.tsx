import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Eraser,
  FileDiff,
  HelpCircle,
  Maximize2,
  Minimize2,
  Network,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  X,
} from 'lucide-react';
import type { DeviceState, NetworkState } from '../../cli-lab/engine/types';
import { getDeviceRunningConfig, type PacketPathTrace } from '../engines/ciscoBridge';
import type { DynamicCommandHint } from '../engines/ciscoDynamicHints';
import { TopologyCanvas } from './TopologyCanvas';
import { DRILL_PILOT_HINTS } from './drillPilotHints';
import type { TrainingMode } from './TrainingModeSystem';
import { MobileTerminalQuickKeys } from './MobileLabShell';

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
  while (i < n) {
    raw.push({ type: 'del', text: a[i++] });
  }
  while (j < m) {
    raw.push({ type: 'add', text: b[j++] });
  }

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

export interface MinimalCliPilotWorkspaceProps {
  readonly scenarioId: string;
  readonly scenarioTitle: string;
  readonly scenarioSelector: React.ReactNode;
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
  readonly activeTrace: PacketPathTrace | null;
  readonly onNextScenario?: () => void;
}

export const MinimalCliPilotWorkspace: React.FC<MinimalCliPilotWorkspaceProps> = ({
  scenarioId,
  scenarioTitle,
  scenarioSelector,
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
  activeTrace,
  onNextScenario,
}) => {
  // Enforce strictly 2 modes: learn & drill (no timed exam mode in minimalist pilot)
  const effectiveMode: 'learn' | 'drill' = mode === 'learn' ? 'learn' : 'drill';
  useEffect(() => {
    if (mode === 'exam') onModeChange('drill');
  }, [mode, onModeChange]);

  const [topologyOpen, setTopologyOpen] = useState(false);
  const [topologyLayer, setTopologyLayer] = useState<'vlan' | 'l3'>('vlan');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mobileTaskOpen, setMobileTaskOpen] = useState(false);
  const [showFullDescription, setShowFullDescription] = useState(false);
  const [showLearnCommand, setShowLearnCommand] = useState(false);
  const [drillNudgeLevel, setDrillNudgeLevel] = useState<0 | 1 | 2>(0);
  const [showReference, setShowReference] = useState(false);
  const [diffOpen, setDiffOpen] = useState(false);
  const [selectedLinkIndex, setSelectedLinkIndex] = useState<number | null>(null);
  const [goalPulse, setGoalPulse] = useState<string | null>(null);

  const passedCount = useMemo(() => goals.filter((g) => g.passed).length, [goals]);
  const allGoalsPassed = goals.length > 0 && passedCount === goals.length;

  // Reset pilot UI disclosures on scenario reset
  useEffect(() => {
    setDrillNudgeLevel(0);
    setShowReference(false);
    setShowLearnCommand(false);
    setDiffOpen(false);
    setGoalPulse(null);
  }, [resetIndex, scenarioId]);

  // Quiet live goal pulse toast when a new goal passes
  const prevPassedIdsRef = useRef<Set<string>>(new Set());
  const pulseResetKeyRef = useRef<string>(`${scenarioId}:${resetIndex}`);
  useEffect(() => {
    const key = `${scenarioId}:${resetIndex}`;
    const currentPassed = new Set(goals.filter((g) => g.passed).map((g) => g.id));
    if (pulseResetKeyRef.current !== key) {
      pulseResetKeyRef.current = key;
      prevPassedIdsRef.current = currentPassed;
      return;
    }
    const newlyPassed = goals.find((g) => g.passed && !prevPassedIdsRef.current.has(g.id));
    prevPassedIdsRef.current = currentPassed;
    if (!newlyPassed) return;
    setGoalPulse(
      currentPassed.size === goals.length
        ? `Все цели выполнены (${currentPassed.size}/${goals.length})`
        : newlyPassed.label
    );
    const timer = window.setTimeout(() => setGoalPulse(null), 3600);
    return () => window.clearTimeout(timer);
  }, [goals, scenarioId, resetIndex]);

  // Lock body scroll in fullscreen or floating topology overlay
  useEffect(() => {
    if (!isFullscreen && !topologyOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isFullscreen, topologyOpen]);

  // Keyboard shortcuts: Alt+1..9 devices, Alt+M topology, Alt+F fullscreen, Alt+T/Ctrl+B drawer, Esc layered close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (topologyOpen) {
          e.preventDefault();
          setTopologyOpen(false);
          window.requestAnimationFrame(() => inputRef.current?.focus());
          return;
        }
        if (isFullscreen && drawerOpen) {
          e.preventDefault();
          setDrawerOpen(false);
          window.requestAnimationFrame(() => inputRef.current?.focus());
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
        if (digit >= 1 && digit <= devices.length) {
          e.preventDefault();
          const target = devices[digit - 1];
          if (target) {
            onSelectNode(target.id);
            window.requestAnimationFrame(() => inputRef.current?.focus());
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
        if ((lower === 't' || lower === 'е') && isFullscreen) {
          e.preventDefault();
          setDrawerOpen((v) => !v);
          return;
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b' && isFullscreen) {
        e.preventDefault();
        setDrawerOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [devices, drawerOpen, inputRef, isFullscreen, onSelectNode, onToggleFullscreen, topologyOpen]);

  // Config Diff vs initialState for Cisco devices
  const initialConfigs = useMemo(() => {
    const map: Record<string, string> = {};
    for (const dev of Object.values(initialState.devices)) {
      if (dev.vendor === 'cisco-ios') {
        map[dev.id] = getDeviceRunningConfig(dev);
      }
    }
    return map;
  }, [initialState]);

  const configDiffs = useMemo<readonly DeviceConfigDiff[]>(() => {
    const diffs: DeviceConfigDiff[] = [];
    for (const dev of Object.values(netState.devices)) {
      if (dev.vendor !== 'cisco-ios') continue;
      const before = initialConfigs[dev.id] ?? '';
      const after = getDeviceRunningConfig(dev);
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
  }, [initialConfigs, netState]);

  const totalChangedLines = useMemo(
    () => configDiffs.reduce((sum, d) => sum + d.addedCount + d.removedCount, 0),
    [configDiffs]
  );

  // Fresh vs dimmed output contrast: everything before the latest command is subtly dimmed
  const lastCmdIndex = useMemo(() => {
    for (let i = lines.length - 1; i >= 0; i--) {
      if (lines[i].kind === 'cmd') return i;
    }
    return -1;
  }, [lines]);

  // Trace diagnostic summary for floating topology & terminal top bar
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
      shortLabel: dropNode ? `Обрыв на ${dropNode}` : `Пакет не дошёл`,
      detail: blockedHop?.note || activeTrace.summary,
    };
  }, [activeTrace, netState.devices]);

  const drillHints = DRILL_PILOT_HINTS[scenarioId];

  const handleTopologySelectDevice = useCallback(
    (deviceId: string) => {
      onSelectNode(deviceId);
      setTopologyOpen(false);
      window.requestAnimationFrame(() => inputRef.current?.focus());
    },
    [inputRef, onSelectNode]
  );

  // Compact rack addressing passport for topology footer
  const rackPassport = useMemo(() => {
    const items: string[] = [];
    for (const dev of devices) {
      if (dev.vendor === 'linux-host') {
        const nic = Object.values(dev.interfaces)[0];
        const ip = nic?.ipv4 ? `${nic.ipv4.address}/${nic.ipv4.prefix}` : 'без IP';
        items.push(`${dev.hostname} ${ip}`);
      }
    }
    for (const link of netState.links) {
      const a = netState.devices[link.a];
      const b = netState.devices[link.b];
      if (a?.vendor === 'cisco-ios' && b?.vendor === 'cisco-ios') {
        const shortIf = (name: string) =>
          name.replace('GigabitEthernet', 'Gi').replace('FastEthernet', 'Fa');
        items.push(`${a.hostname} ${shortIf(link.aIf)} ↔ ${b.hostname} ${shortIf(link.bIf)}`);
      }
    }
    return items.join('  ·  ');
  }, [devices, netState.devices, netState.links]);

  // Shared Task Content (renders cleanly in light/dark normal column OR pure-dark fullscreen drawer)
  const renderTaskContent = (darkOnly: boolean) => {
    const textMain = darkOnly ? 'text-[#ededed]' : 'text-stone-900 dark:text-stone-100';
    const textMuted = darkOnly ? 'text-[#8c8c8c]' : 'text-stone-600 dark:text-stone-400';
    const hairline = darkOnly ? 'border-[#1f1f1f]' : 'border-[#e4ddd0] dark:border-stone-800';
    const subtleBtn = darkOnly
      ? 'border-[#262626] bg-[#111111] text-[#d4d4d4] hover:bg-[#1a1a1a] hover:text-white'
      : 'border-[#d8d0c0] dark:border-stone-700 bg-transparent text-stone-700 dark:text-stone-300 hover:bg-[#efe9dc] dark:hover:bg-stone-800/80';

    return (
      <div className="space-y-5 text-[13px] leading-relaxed">
        {/* Condition */}
        <section className="space-y-2">
          <div className={`text-[12px] font-medium ${textMuted}`}>Условие</div>
          <p className={textMain}>{brief}</p>
          {description && description !== brief && (
            <div>
              <button
                type="button"
                onClick={() => setShowFullDescription((v) => !v)}
                className={`inline-flex items-center gap-1 text-[12px] font-medium underline underline-offset-4 decoration-current/30 hover:decoration-current ${textMuted}`}
              >
                {showFullDescription ? 'Скрыть подробности' : 'Подробнее о стенде'}
                {showFullDescription ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
              {showFullDescription && (
                <p className={`mt-2 text-[12.5px] leading-relaxed ${textMuted}`}>{description}</p>
              )}
            </div>
          )}
        </section>

        {/* Live Goals */}
        <section className={`pt-4 border-t ${hairline} space-y-2.5`}>
          <div className="flex items-center justify-between gap-2">
            <span className={`text-[12px] font-medium ${textMuted}`}>Цели</span>
            <span className={`font-mono text-[12px] tabular-nums ${allGoalsPassed ? 'text-emerald-500 font-semibold' : textMuted}`}>
              {passedCount}/{goals.length}
            </span>
          </div>
          <ul className="space-y-1.5">
            {goals.map((goal) => (
              <li key={goal.id} className="flex items-start gap-2 text-[12.5px] leading-snug">
                {goal.passed ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                ) : (
                  <Circle
                    className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                      darkOnly ? 'text-[#3a3a3a]' : 'text-stone-300 dark:text-stone-600'
                    }`}
                  />
                )}
                <span
                  className={
                    goal.passed
                      ? darkOnly
                        ? 'text-[#666666] line-through'
                        : 'text-stone-400 dark:text-stone-500 line-through'
                      : textMain
                  }
                >
                  {goal.label}
                </span>
              </li>
            ))}
          </ul>
          {allGoalsPassed && onNextScenario && (
            <div className="pt-2">
              <button
                type="button"
                onClick={onNextScenario}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  darkOnly
                    ? 'bg-[#ededed] text-[#050505] hover:bg-white'
                    : 'bg-stone-900 text-stone-50 hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-950 dark:hover:bg-white'
                }`}
              >
                Следующий сценарий
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </section>

        {/* Learn Mode: Single Focused Current Step */}
        {effectiveMode === 'learn' && dynamicHint.totalSteps > 0 && (
          <section className={`pt-4 border-t ${hairline} space-y-2.5`}>
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[12px] font-medium ${textMuted}`}>
                {dynamicHint.allDone
                  ? 'Этапы завершены'
                  : `Текущий шаг · ${dynamicHint.activeStepIndex + 1}/${dynamicHint.totalSteps}`}
              </span>
              {!dynamicHint.allDone && (dynamicHint.nextCommand || dynamicHint.needsDeviceSwitch) && (
                <button
                  type="button"
                  onClick={() => setShowLearnCommand((v) => !v)}
                  className={`text-[11.5px] font-medium underline underline-offset-4 decoration-current/30 hover:decoration-current ${textMuted}`}
                >
                  {showLearnCommand ? 'Скрыть команду' : 'Подсказать команду'}
                </button>
              )}
            </div>

            {dynamicHint.allDone ? (
              <p className="text-[12.5px] text-emerald-500">
                Все этапы сценария закрыты. Можно сверить diff конфигурации ниже.
              </p>
            ) : (
              <div className="space-y-2">
                <p className={`text-[12.5px] font-medium ${textMain}`}>
                  {dynamicHint.activeStepInstruction}
                </p>
                {dynamicHint.lastErrorAdvice && (
                  <p className="text-[12px] text-amber-500 leading-snug">
                    {dynamicHint.lastErrorAdvice}
                  </p>
                )}
                {dynamicHint.activeStepReason && (
                  <p className={`text-[12px] leading-relaxed ${textMuted}`}>
                    {dynamicHint.activeStepReason}
                  </p>
                )}
                {showLearnCommand && (
                  <div className="pt-1">
                    {dynamicHint.needsDeviceSwitch && dynamicHint.targetDeviceId ? (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectNode(dynamicHint.targetDeviceId!);
                          window.requestAnimationFrame(() => inputRef.current?.focus());
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors ${subtleBtn}`}
                      >
                        Переключиться на {dynamicHint.targetDeviceHostname}
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    ) : (
                      dynamicHint.nextCommand && (
                        <code
                          className={`block px-2.5 py-1.5 rounded font-mono text-[12px] break-all ${
                            darkOnly
                              ? 'bg-[#121212] text-[#e5e5e5] border border-[#242424]'
                              : 'bg-[#ede7da] dark:bg-stone-900 text-stone-900 dark:text-stone-100'
                          }`}
                        >
                          {dynamicHint.nextCommand}
                        </code>
                      )
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Drill Mode: 2-Level Conceptual "Stuck?" Nudges (Zero Syntax) + Reference only after 100% */}
        {effectiveMode === 'drill' && (
          <section className={`pt-4 border-t ${hairline} space-y-2.5`}>
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[12px] font-medium ${textMuted}`}>Отработка без спойлеров</span>
              {drillHints && drillNudgeLevel < 2 && !allGoalsPassed && (
                <button
                  type="button"
                  onClick={() => setDrillNudgeLevel((lvl) => (lvl === 0 ? 1 : 2))}
                  className={`inline-flex items-center gap-1 text-[12px] font-medium underline underline-offset-4 decoration-current/30 hover:decoration-current ${textMuted}`}
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  {drillNudgeLevel === 0 ? 'Застрял?' : 'Ещё подсказка'}
                </button>
              )}
            </div>
            {drillHints && drillNudgeLevel >= 1 && (
              <div className="space-y-2">
                <p className={`text-[12.5px] leading-relaxed ${textMain}`}>{drillHints[0]}</p>
                {drillNudgeLevel >= 2 && (
                  <p className={`text-[12.5px] leading-relaxed ${textMuted}`}>{drillHints[1]}</p>
                )}
              </div>
            )}
            {allGoalsPassed && stepReference.length > 0 && (
              <div className="pt-1 space-y-2">
                <button
                  type="button"
                  onClick={() => setShowReference((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors ${subtleBtn}`}
                >
                  {showReference ? 'Скрыть разбор' : 'Разбор после попытки'}
                </button>
                {showReference && (
                  <ol className={`space-y-1.5 font-mono text-[11.5px] ${textMuted}`}>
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
          </section>
        )}

        {/* Config Diff Section (replaces permanent Config/Ports/STP inspector!) */}
        <section className={`pt-4 border-t ${hairline} space-y-2`}>
          <button
            type="button"
            onClick={() => setDiffOpen((v) => !v)}
            className={`w-full flex items-center justify-between gap-2 text-left text-[12px] font-medium ${textMuted} hover:${textMain}`}
          >
            <span className="inline-flex items-center gap-1.5">
              <FileDiff className="w-3.5 h-3.5" />
              Изменения конфига
              {totalChangedLines > 0 && (
                <span className="font-mono tabular-nums text-emerald-500">+{totalChangedLines}</span>
              )}
            </span>
            {diffOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {diffOpen && (
            <div className="space-y-3 pt-1">
              {configDiffs.length === 0 ? (
                <p className={`text-[12px] ${textMuted}`}>
                  Конфигурация R1 и SW1 пока совпадает со стартовой.
                </p>
              ) : (
                configDiffs.map((diff) => (
                  <div key={diff.deviceId} className="space-y-1">
                    <div className={`font-mono text-[11.5px] font-semibold ${textMain}`}>
                      {diff.hostname}
                      <span className={`ml-2 font-normal tabular-nums ${textMuted}`}>
                        +{diff.addedCount} / -{diff.removedCount}
                      </span>
                    </div>
                    <pre
                      className={`p-2.5 rounded-md font-mono text-[11px] leading-[1.45] overflow-x-auto ${
                        darkOnly
                          ? 'bg-[#000000] border border-[#1f1f1f]'
                          : 'bg-[#0a0a0a] text-[#d4d4d4]'
                      }`}
                    >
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
                ))
              )}
            </div>
          )}
        </section>

        {/* Quiet Hotkey Reference on Desktop */}
        {!isMobile && (
          <section className={`pt-4 border-t ${hairline} text-[11px] ${textMuted} flex flex-wrap gap-x-3 gap-y-1 font-mono`}>
            <span>Alt+1..{devices.length} узлы</span>
            <span>Alt+M схема</span>
            <span>Alt+F экран</span>
            <span>Ctrl+L очистить</span>
          </section>
        )}
      </div>
    );
  };

  // Pure Black #000000 Terminal Component (identical crisp minimalism in normal & fullscreen)
  const renderPureBlackTerminal = (fullscreenStage: boolean) => (
    <div
      className={`flex flex-col bg-[#000000] text-[#ededed] overflow-hidden ${
        fullscreenStage
          ? 'flex-1 min-h-0'
          : isMobile
          ? 'flex-1 min-h-[420px] rounded-lg border border-[#1f1f1f]'
          : 'flex-1 min-h-[580px] lg:min-h-[680px] rounded-lg border border-[#1f1f1f]'
      }`}
    >
      {/* Ultra-slim single top bar (#000000) */}
      <div className="shrink-0 min-h-10 px-3 py-1.5 flex items-center justify-between gap-2 bg-[#000000] border-b border-[#1a1a1a]">
        {/* Left: Devices with Alt+1..N hints */}
        <div
          role="group"
          aria-label="Устройства терминала"
          className="flex items-center gap-1 overflow-x-auto min-w-0"
        >
          {devices.map((dev, index) => {
            const active = dev.id === selectedNodeId;
            return (
              <button
                key={dev.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  onSelectNode(dev.id);
                  window.requestAnimationFrame(() => inputRef.current?.focus());
                }}
                title={`${dev.hostname} (Alt+${index + 1})`}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[12px] font-mono whitespace-nowrap shrink-0 transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-white/70 ${
                  active
                    ? 'bg-[#171717] text-white border border-[#333333]'
                    : 'text-[#808080] border border-transparent hover:text-[#d4d4d4] hover:bg-[#0d0d0d]'
                }`}
              >
                {!isMobile && (
                  <span className="text-[10px] tabular-nums text-[#525252]">{index + 1}</span>
                )}
                <span>{dev.hostname}</span>
              </button>
            );
          })}
        </div>

        {/* Right: Contextual Trace + Minimal Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          {traceDiagnostic && (
            <button
              type="button"
              onClick={() => setTopologyOpen(true)}
              title="Показать трассу пакета на схеме (Alt+M)"
              className={`hidden sm:inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-mono whitespace-nowrap transition-colors border ${
                traceDiagnostic.reachable
                  ? 'border-[#1f3a2c] bg-[#07140d] text-emerald-400 hover:bg-[#0b1f14]'
                  : 'border-[#3f1d1d] bg-[#160808] text-rose-400 hover:bg-[#220c0c]'
              }`}
            >
              <span>{traceDiagnostic.shortLabel}</span>
            </button>
          )}

          {fullscreenStage && (
            <>
              <button
                type="button"
                onClick={() => setDrawerOpen((v) => !v)}
                title="Задание и цели (Alt+T или Ctrl+B)"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11.5px] font-medium whitespace-nowrap transition-colors border focus-visible:outline focus-visible:outline-1 focus-visible:outline-white/70 ${
                  drawerOpen
                    ? 'border-[#333333] bg-[#171717] text-white'
                    : 'border-transparent text-[#a3a3a3] hover:text-white hover:bg-[#111111]'
                }`}
              >
                {drawerOpen ? (
                  <PanelRightClose className="w-3.5 h-3.5" />
                ) : (
                  <PanelRightOpen className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">Задание</span>
                <span
                  className={`font-mono tabular-nums text-[11px] ${
                    allGoalsPassed ? 'text-emerald-400' : 'text-[#737373]'
                  }`}
                >
                  {passedCount}/{goals.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setTopologyOpen((v) => !v)}
                title="Схема сети (Alt+M)"
                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11.5px] font-medium whitespace-nowrap transition-colors border focus-visible:outline focus-visible:outline-1 focus-visible:outline-white/70 ${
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

          <button
            type="button"
            onClick={() => {
              onClearConsole();
              inputRef.current?.focus();
            }}
            title="Очистить консоль (Ctrl+L)"
            aria-label="Очистить консоль"
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11.5px] text-[#808080] hover:text-white hover:bg-[#111111] whitespace-nowrap transition-colors"
          >
            <Eraser className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Очистить</span>
          </button>

          {fullscreenStage ? (
            <button
              type="button"
              onClick={() => onToggleFullscreen(false)}
              title="Выйти из полноэкранного режима (Esc)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11.5px] font-medium text-[#d4d4d4] hover:text-white bg-[#141414] hover:bg-[#1f1f1f] border border-[#262626] whitespace-nowrap transition-colors"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>Выйти</span>
              <span className="hidden sm:inline font-mono text-[10px] text-[#737373]">Esc</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onToggleFullscreen(true)}
              title="Открыть на весь экран (Alt+F)"
              aria-label="Открыть консоль на весь экран"
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11.5px] text-[#a3a3a3] hover:text-white hover:bg-[#111111] whitespace-nowrap transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Весь экран</span>
            </button>
          )}
        </div>
      </div>

      {/* Quiet Live Goal Pulse Strip (appears smoothly for 3.6s when a goal passes) */}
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
        onClick={() => inputRef.current?.focus()}
        role="log"
        aria-label="Вывод терминала NetOps"
        aria-live="polite"
        className={`flex-1 min-h-0 overflow-y-auto cursor-text font-mono bg-[#000000] ${
          isMobile
            ? 'px-3 py-2.5 text-[12.5px] leading-[1.48] space-y-1.5'
            : fullscreenStage
            ? 'px-5 py-4 text-[13.5px] leading-[1.58] space-y-1.5'
            : 'px-4 py-3.5 text-[13px] leading-[1.55] space-y-1.5'
        }`}
      >
        {lines.map((entry, idx) => {
          const isFresh = lastCmdIndex === -1 ? false : idx >= lastCmdIndex;
          return (
            <div key={entry.id} className="whitespace-pre-wrap break-words">
              {entry.kind === 'cmd' && (
                <div>
                  <span
                    className={`select-none ${
                      isFresh ? 'text-[#9e9e9e]' : 'text-[#525252]'
                    }`}
                  >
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
                <div className="text-[#666666] text-[12px]">{entry.text}</div>
              )}
              {(entry.kind === 'syslog-err' ||
                entry.kind === 'syslog-warn' ||
                entry.kind === 'syslog-info' ||
                entry.kind === 'syslog-debug') && (
                <div className={isFresh ? 'text-[#a3a3a3] text-[12px]' : 'text-[#5e5e5e] text-[12px]'}>
                  {entry.text}
                </div>
              )}
            </div>
          );
        })}
        <div ref={outputEndRef} />
      </div>

      {/* Mobile Quick Keys */}
      {isMobile && (
        <div className="bg-[#050505] border-t border-[#1a1a1a]">
          <MobileTerminalQuickKeys
            disabled={false}
            showHelpKey={!isLinuxNode}
            onTab={onMobileTab}
            onHelp={onCiscoHelp}
            onUp={onMobileUp}
            onDown={onMobileDown}
          />
        </div>
      )}

      {/* Pure Black Input Line (16px on mobile to prevent iOS Safari zoom; no bright blue Enter button on desktop) */}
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
            isLinuxNode
              ? 'ip -br a, ping 10.10.20.12'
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
            title="Контекстная справка Cisco ?"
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

  // Floating Network Topology Overlay (Alt+M / Схема — works identically in normal & fullscreen)
  const renderTopologyOverlay = () => {
    if (!topologyOpen) return null;
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Схема сети"
        onClick={() => {
          setTopologyOpen(false);
          window.requestAnimationFrame(() => inputRef.current?.focus());
        }}
        className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-[2px]"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-[880px] max-h-[88vh] flex flex-col rounded-xl border border-[#262626] bg-[#080808] text-[#ededed] shadow-2xl overflow-hidden"
        >
          {/* Floating Topology Header */}
          <div className="shrink-0 px-4 py-2.5 border-b border-[#1c1c1c] flex flex-wrap items-center justify-between gap-2 bg-[#050505]">
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-[13px] font-semibold text-white whitespace-nowrap">
                Схема сети
              </span>
              {/* Strictly 2 meaningful layers */}
              <div
                role="group"
                aria-label="Вид схемы"
                className="flex items-center p-0.5 rounded-md bg-[#121212] border border-[#222222]"
              >
                <button
                  type="button"
                  aria-pressed={topologyLayer === 'vlan'}
                  onClick={() => setTopologyLayer('vlan')}
                  className={`px-2.5 py-1 text-[11.5px] font-medium rounded whitespace-nowrap transition-colors ${
                    topologyLayer === 'vlan'
                      ? 'bg-[#242424] text-white'
                      : 'text-[#8a8a8a] hover:text-[#d4d4d4]'
                  }`}
                >
                  L1/L2 · Порты и VLAN
                </button>
                <button
                  type="button"
                  aria-pressed={topologyLayer === 'l3'}
                  onClick={() => setTopologyLayer('l3')}
                  className={`px-2.5 py-1 text-[11.5px] font-medium rounded whitespace-nowrap transition-colors ${
                    topologyLayer === 'l3'
                      ? 'bg-[#242424] text-white'
                      : 'text-[#8a8a8a] hover:text-[#d4d4d4]'
                  }`}
                >
                  L3 · IP и маршруты
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setTopologyOpen(false);
                window.requestAnimationFrame(() => inputRef.current?.focus());
              }}
              aria-label="Закрыть схему"
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs text-[#8a8a8a] hover:text-white hover:bg-[#171717] transition-colors"
            >
              <span className="hidden sm:inline font-mono text-[10.5px]">Esc</span>
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Live Ping Trace Diagnostic Banner (appears automatically after ping from PC1/PC2) */}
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

          {/* Interactive Topology Canvas */}
          <div className="flex-1 min-h-[340px] sm:min-h-[420px] p-3 bg-[#0a0a0a]">
            <TopologyCanvas
              key={`${scenarioId}:${resetIndex}`}
              state={netState}
              activeDeviceId={selectedNodeId}
              overlay={topologyLayer}
              selectedLinkIndex={selectedLinkIndex}
              activeTrace={activeTrace}
              onSelectDevice={(devId) => handleTopologySelectDevice(devId)}
              onSelectLink={(idx) => setSelectedLinkIndex(idx === selectedLinkIndex ? null : idx)}
              onChangeOverlay={(next) => setTopologyLayer(next === 'l3' ? 'l3' : 'vlan')}
              onGoToConsole={() => {
                setTopologyOpen(false);
                window.requestAnimationFrame(() => inputRef.current?.focus());
              }}
              onGoToTasks={() => {
                setTopologyOpen(false);
                if (isFullscreen) setDrawerOpen(true);
              }}
              compact={isMobile}
            />
          </div>

          {/* Quiet Rack Passport Footer */}
          <div className="shrink-0 px-4 py-2 border-t border-[#1c1c1c] bg-[#050505] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#737373]">
            <span className="font-mono truncate">{rackPassport}</span>
            <span className="whitespace-nowrap">Клик по устройству откроет его консоль</span>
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
          className="fixed inset-0 z-50 h-screen w-screen flex bg-[#000000] text-[#ededed] overflow-hidden"
        >
          {/* Main Pure-Black Terminal Stage (100% width when drawer closed) */}
          <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#000000]">
            {renderPureBlackTerminal(true)}
          </div>

          {/* Slide-over Pure-Dark Task Drawer (Alt+T / Ctrl+B) */}
          {drawerOpen && (
            <aside
              aria-label="Панель задания"
              className={`${
                isMobile
                  ? 'fixed inset-y-0 right-0 z-20 w-full max-w-[380px] shadow-2xl'
                  : 'w-[360px] xl:w-[400px] shrink-0'
              } h-full flex flex-col bg-[#080808] border-l border-[#1c1c1c] overflow-hidden`}
            >
              <div className="shrink-0 px-4 py-2.5 border-b border-[#1c1c1c] flex items-center justify-between gap-2">
                {/* 2-mode switch inside drawer */}
                <div
                  role="group"
                  aria-label="Режим работы"
                  className="flex items-center p-0.5 rounded-md bg-[#121212] border border-[#222222]"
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
                      className={`px-2.5 py-1 text-[11.5px] font-medium rounded whitespace-nowrap transition-colors ${
                        effectiveMode === id
                          ? 'bg-[#262626] text-white'
                          : 'text-[#808080] hover:text-[#d4d4d4]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={onReset}
                    title="Сбросить стенд"
                    aria-label="Сбросить стенд"
                    className="p-1.5 rounded text-[#808080] hover:text-white hover:bg-[#161616] transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    aria-label="Закрыть панель задания"
                    className="p-1.5 rounded text-[#808080] hover:text-white hover:bg-[#161616] transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4">
                {renderTaskContent(true)}
              </div>
            </aside>
          )}
        </div>
        {renderTopologyOverlay()}
      </>
    );
  }

  // NORMAL VIEW — Minimalist 1-row bar + Calm Left Task + Pure Black Terminal Right
  return (
    <>
      <div className="space-y-3">
        {/* Single Minimalist Top Row */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-[#dfd8c8] dark:border-stone-800">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="min-w-0">{scenarioSelector}</div>
            <span className="hidden sm:inline text-xs text-stone-500 dark:text-stone-400 whitespace-nowrap">
              · Минималистичный режим
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Strictly 2 Modes: Обучение | Отработка */}
            <div
              role="group"
              aria-label="Режим тренажёра"
              className="flex items-center p-0.5 rounded-md bg-[#ede7da] dark:bg-stone-900 border border-[#dfd8c8] dark:border-stone-800"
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
                      ? 'bg-[#fcfaf4] dark:bg-stone-800 text-stone-950 dark:text-white shadow-xs'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setTopologyOpen(true)}
              title="Открыть схему сети (Alt+M)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-stone-700 bg-[#fcfaf4] dark:bg-stone-900 text-stone-800 dark:text-stone-200 hover:bg-[#ede7da] dark:hover:bg-stone-800 whitespace-nowrap transition-colors"
            >
              <Network className="w-3.5 h-3.5" />
              <span>Схема</span>
            </button>

            <button
              type="button"
              onClick={onReset}
              title="Сбросить стенд"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-stone-700 bg-[#fcfaf4] dark:bg-stone-900 text-stone-800 dark:text-stone-200 hover:bg-[#ede7da] dark:hover:bg-stone-800 whitespace-nowrap transition-colors"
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

        {/* Mobile: Collapsible Task Summary above Pure-Black Terminal */}
        {isMobile ? (
          <div className="space-y-2.5">
            <div className="rounded-lg border border-[#dfd8c8] dark:border-stone-800 bg-[#fcfaf4] dark:bg-stone-950 overflow-hidden">
              <button
                type="button"
                onClick={() => setMobileTaskOpen((v) => !v)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left text-xs font-medium text-stone-800 dark:text-stone-200"
              >
                <span className="truncate">
                  Задание ·{' '}
                  <span className="font-mono tabular-nums text-stone-500 dark:text-stone-400">
                    {passedCount}/{goals.length}
                  </span>
                </span>
                {mobileTaskOpen ? (
                  <ChevronUp className="w-4 h-4 shrink-0 text-stone-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 shrink-0 text-stone-500" />
                )}
              </button>
              {mobileTaskOpen && (
                <div className="px-3.5 pb-3.5 pt-1 border-t border-[#e8e1d2] dark:border-stone-800">
                  {renderTaskContent(false)}
                </div>
              )}
            </div>
            {renderPureBlackTerminal(false)}
          </div>
        ) : (
          /* Desktop: Calm Left Task (~30%) + Pure-Black Console (~70%), ZERO right inspector/topology clutter */
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(280px,31%)_minmax(0,1fr)] gap-4 items-stretch">
            <aside
              aria-label="Задание и цели"
              className="rounded-lg border border-[#dfd8c8] dark:border-stone-800 bg-[#fcfaf4] dark:bg-[#0d0d0d] p-4 overflow-y-auto max-h-[720px]"
            >
              {renderTaskContent(false)}
            </aside>
            <div className="flex flex-col min-w-0">{renderPureBlackTerminal(false)}</div>
          </div>
        )}
      </div>

      {renderTopologyOverlay()}
    </>
  );
};
