import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  Lock,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import {
  buildPoolBarBlocks,
  evaluateAllocationPlan,
  evaluateLevel1,
  evaluateSummarization,
  generateVlsmTask,
  intToIp,
  parsePrefixOnly,
  type VlsmAllocationEvaluation,
  type VlsmAllocationTask,
  type VlsmLevel,
  type VlsmLevel1Evaluation,
  type VlsmLevel1Task,
  type VlsmLevel4Mode,
  type VlsmSummarizationEvaluation,
  type VlsmSummarizationTask,
} from '../engines/vlsmEngine';

interface VlsmTrainerPanelProps {
  readonly onSolved?: (level: VlsmLevel, taskId: string) => void;
}

const LEVEL_META: readonly {
  readonly id: VlsmLevel;
  readonly short: string;
  readonly caption: string;
}[] = [
  { id: 1, short: '1 · База', caption: 'Подбор маски' },
  { id: 2, short: '2 · Классика', caption: 'Чистый /24' },
  { id: 3, short: '3 · Боевой пул', caption: 'Обход занятых' },
  { id: 4, short: '4 · Инженерный', caption: 'Мультиоктет и суммаризация' },
];

const LEVEL1_PREFIX_OPTIONS = [24, 25, 26, 27, 28, 29, 30, 31] as const;

const SEGMENT_BAR_STYLES = [
  'bg-[#1e3a8a]/85 dark:bg-[#3b82f6]/80 text-white border-[#1e3a8a] dark:border-[#60a5fa]',
  'bg-[#1f5135]/85 dark:bg-[#10b981]/75 text-white border-[#1f5135] dark:border-[#34d399]',
  'bg-[#92400e]/85 dark:bg-[#d97706]/80 text-white border-[#92400e] dark:border-[#f59e0b]',
  'bg-[#475569]/85 dark:bg-[#64748b]/85 text-white border-[#334155] dark:border-[#94a3b8]',
] as const;

function buildBarTicks(task: VlsmAllocationTask): readonly { readonly pos: number; readonly label: string }[] {
  if (task.poolPrefix === 24) {
    return [
      { pos: 0, label: '.0' },
      { pos: 25, label: '.64' },
      { pos: 50, label: '.128' },
      { pos: 75, label: '.192' },
      { pos: 100, label: '.255' },
    ];
  }
  const startOctet3 = (task.poolStartInt >>> 8) & 255;
  const endOctet3 = (task.poolEndInt >>> 8) & 255;
  const span = endOctet3 - startOctet3 + 1;
  return [
    { pos: 0, label: `.${startOctet3}.0` },
    { pos: 25, label: `.${startOctet3 + Math.floor(span * 0.25)}.0` },
    { pos: 50, label: `.${startOctet3 + Math.floor(span * 0.5)}.0` },
    { pos: 75, label: `.${startOctet3 + Math.floor(span * 0.75)}.0` },
    { pos: 100, label: `.${endOctet3}.255` },
  ];
}

export const VlsmTrainerPanel: React.FC<VlsmTrainerPanelProps> = ({ onSolved }) => {
  const [level, setLevel] = useState<VlsmLevel>(1);
  const [level4Mode, setLevel4Mode] = useState<VlsmLevel4Mode>('multi-octet');
  const [seedIndex, setSeedIndex] = useState<number>(0);

  const [showHint, setShowHint] = useState<boolean>(false);
  const [solvedByLevel, setSolvedByLevel] = useState<Record<VlsmLevel, number>>(() => {
    try {
      const raw = localStorage.getItem("netops_iplab_vlsm_v2");
      if (raw) {
        const p = JSON.parse(raw);
        return { 1: Number(p[1]) || 0, 2: Number(p[2]) || 0, 3: Number(p[3]) || 0, 4: Number(p[4]) || 0 };
      }
    } catch {}
    return { 1: 0, 2: 0, 3: 0, 4: 0 };
  });
  const vlsmScore = solvedByLevel[1] + solvedByLevel[2] + solvedByLevel[3] + solvedByLevel[4];
  const [receiptNotice, setReceiptNotice] = useState<string | null>(null);
  const [currentTaskSolved, setCurrentTaskSolved] = useState<boolean>(false);

  // Level 1 state
  const [l1Input, setL1Input] = useState<string>('');
  const [l1Result, setL1Result] = useState<VlsmLevel1Evaluation | null>(null);

  // Allocation levels (2, 3, 4A) state
  const [allocInputs, setAllocInputs] = useState<Record<string, string>>({});
  const [allocResult, setAllocResult] = useState<VlsmAllocationEvaluation | null>(null);

  // Summarization (4B) state
  const [sumInput, setSumInput] = useState<string>('');
  const [sumResult, setSumResult] = useState<VlsmSummarizationEvaluation | null>(null);

  const task = useMemo(
    () => generateVlsmTask(level, seedIndex, level4Mode),
    [level, seedIndex, level4Mode]
  );

  function resetFieldsOnly() {
    setL1Input('');
    setL1Result(null);
    setAllocInputs({});
    setAllocResult(null);
    setSumInput('');
    setSumResult(null);
    setReceiptNotice(null);
  }

  function resetTaskState() {
    resetFieldsOnly();
    setShowHint(false);
    setCurrentTaskSolved(false);
  }

  function handleSelectLevel(nextLevel: VlsmLevel) {
    setLevel(nextLevel);
    setSeedIndex(0);
    resetTaskState();
  }

  function handleSelectLevel4Mode(nextMode: VlsmLevel4Mode) {
    setLevel4Mode(nextMode);
    setSeedIndex(0);
    resetTaskState();
  }

  function handleNextTask() {
    setSeedIndex((s) => s + 1);
    resetTaskState();
  }

  function registerSolved(solvedLevel: VlsmLevel, taskId: string) {
    if (currentTaskSolved) return;
    setCurrentTaskSolved(true);
    setSolvedByLevel((prev) => {
      const next = { ...prev, [solvedLevel]: prev[solvedLevel] + 1 };
      try { localStorage.setItem("netops_iplab_vlsm_v2", JSON.stringify(next)); } catch {}
      return next;
    });
    setReceiptNotice(`Локальная квитанция сохранена (Уровень ${solvedLevel})`);
    onSolved?.(solvedLevel, taskId);
  }

  function handleCheckCurrentTask() {
    if (task.kind === 'mask-pick') {
      const parsedPrefix = parsePrefixOnly(l1Input);
      if (parsedPrefix === null) {
        setL1Result({
          ok: false,
          selectedPrefix: 0,
          capacity: 0,
          blockSize: 0,
          hostBits: 0,
          spareHosts: 0,
          formula: 'Формат: /25 … /31',
          headline: 'Выберите префикс кнопкой или введите число от /24 до /31',
          detail: 'Например: /26 или просто 26.',
        });
        return;
      }
      const ev = evaluateLevel1(task, parsedPrefix);
      setL1Result(ev);
      if (ev.ok) registerSolved(1, task.id);
      return;
    }

    if (task.kind === 'allocation') {
      const ev = evaluateAllocationPlan(task, allocInputs);
      setAllocResult(ev);
      if (ev.ok) registerSolved(task.level, task.id);
      return;
    }

    const ev = evaluateSummarization(task, sumInput);
    setSumResult(ev);
    if (ev.ok) registerSolved(4, task.id);
  }

  const poolBarData = useMemo(() => {
    if (task.kind !== 'allocation') return null;
    return buildPoolBarBlocks(task, allocInputs);
  }, [task, allocInputs]);

  return (
    <div className="space-y-5" data-vlsm-trainer="true" data-vlsm-level={String(level)}>
      {/* Level Selector + Score Strip */}
      <div className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#dfd8ca] dark:border-[#253349]">
          <div className="min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-wider text-[#726b64] dark:text-[#78869c]">
              Нарезка VLSM · От простого к сложному
            </p>
            <h2 className="text-base sm:text-lg font-semibold text-[#1c1917] dark:text-[#ede9e0] mt-0.5">
              4-уровневый тренажёр адресного планирования
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-[#57534e] dark:text-[#a5b1c4]">
            <span>
              Решено:{' '}
              <strong className="text-[#1f5135] dark:text-[#8fd1a8]" data-vlsm-score="true">
                {vlsmScore}
              </strong>
            </span>
            <span aria-hidden="true" className="text-[#a8a29e] dark:text-[#475569]">
              ·
            </span>
            <span>
              Уровень {level}: {solvedByLevel[level]}
            </span>
          </div>
        </div>

        {/* 4 Level Buttons */}
        <div
          role="tablist"
          aria-label="Уровни сложности VLSM"
          className="grid grid-cols-2 lg:grid-cols-4 gap-2"
        >
          {LEVEL_META.map((item) => {
            const active = level === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-vlsm-level-tab={String(item.id)}
                onClick={() => handleSelectLevel(item.id)}
                className={`text-left px-3 py-2.5 rounded-md border transition-colors ${
                  active
                    ? 'bg-[#ecf0fa] dark:bg-[#19263c] border-[#1e3a8a] dark:border-[#60a5fa] text-[#1e3a8a] dark:text-[#8cb4f0]'
                    : 'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#292524] dark:text-[#dad5cb] hover:border-[#c7d4ec] dark:hover:border-[#344662]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold">{item.short}</span>
                  {solvedByLevel[item.id] > 0 && (
                    <span className="font-mono text-[11px] tabular-nums text-[#1f5135] dark:text-[#8fd1a8]">
                      ✓ {solvedByLevel[item.id]}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#726b64] dark:text-[#8b98ad] mt-0.5 leading-snug">
                  {item.caption}
                </p>
              </button>
            );
          })}
        </div>

        {/* Sub-mode switcher for Level 4 */}
        {level === 4 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs text-[#726b64] dark:text-[#78869c] font-mono">
              Режим уровня 4:
            </span>
            <div
              role="group"
              aria-label="Режим 4-го уровня"
              className="inline-flex flex-wrap items-center gap-1.5"
            >
              <button
                type="button"
                data-vlsm-l4-mode="multi-octet"
                aria-pressed={level4Mode === 'multi-octet'}
                onClick={() => handleSelectLevel4Mode('multi-octet')}
                className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors ${
                  level4Mode === 'multi-octet'
                    ? 'bg-[#ecf0fa] dark:bg-[#19263c] border-[#c7d4ec] dark:border-[#2f466b] text-[#1e3a8a] dark:text-[#8cb4f0] font-semibold'
                    : 'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#57534e] dark:text-[#a5b1c4] hover:text-[#1c1917] dark:hover:text-[#ede9e0]'
                }`}
              >
                Мультиоктетный VLSM (/20–/22)
              </button>
              <button
                type="button"
                data-vlsm-l4-mode="summarization"
                aria-pressed={level4Mode === 'summarization'}
                onClick={() => handleSelectLevel4Mode('summarization')}
                className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors ${
                  level4Mode === 'summarization'
                    ? 'bg-[#ecf0fa] dark:bg-[#19263c] border-[#c7d4ec] dark:border-[#2f466b] text-[#1e3a8a] dark:text-[#8cb4f0] font-semibold'
                    : 'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#57534e] dark:text-[#a5b1c4] hover:text-[#1c1917] dark:hover:text-[#ede9e0]'
                }`}
              >
                Суммаризация (включая ловушку границы)
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main Task Surface */}
      <div className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-4 sm:p-6 space-y-5">
        {/* ==============================================================
         * LEVEL 1: MASK PICKER
         * ============================================================== */}
        {task.kind === 'mask-pick' && (
          <Level1View
            task={task}
            input={l1Input}
            onChangeInput={(val) => {
              setL1Input(val);
              setL1Result(null);
            }}
            result={l1Result}
            onSubmit={handleCheckCurrentTask}
          />
        )}

        {/* ==============================================================
         * LEVELS 2, 3, 4A: ALLOCATION + LIVE POOL BAR
         * ============================================================== */}
        {task.kind === 'allocation' && poolBarData && (
          <AllocationView
            task={task}
            inputs={allocInputs}
            onChangeInput={(segId, val) => {
              setAllocInputs((prev) => ({ ...prev, [segId]: val }));
              setAllocResult(null);
            }}
            poolBar={poolBarData}
            result={allocResult}
          />
        )}

        {/* ==============================================================
         * LEVEL 4B: ROUTE SUMMARIZATION + BOUNDARY TRAP
         * ============================================================== */}
        {task.kind === 'summarization' && (
          <SummarizationView
            task={task}
            input={sumInput}
            onChangeInput={(val) => {
              setSumInput(val);
              setSumResult(null);
            }}
            result={sumResult}
            onSubmit={handleCheckCurrentTask}
          />
        )}

        {/* Hint Drawer */}
        {showHint && (
          <div
            data-vlsm-hint-box="true"
            className="rounded-md border border-[#c7d4ec] dark:border-[#2f466b] bg-[#ecf0fa]/70 dark:bg-[#19263c]/70 px-4 py-3 text-xs sm:text-sm text-[#1e3a8a] dark:text-[#bfdbfe] leading-relaxed"
          >
            <strong className="font-semibold">Подсказка:</strong> {task.hint}
          </div>
        )}

        {/* Receipt confirmation notice */}
        {receiptNotice && (
          <div className="flex items-center gap-2 text-xs font-mono text-[#1f5135] dark:text-[#8fd1a8]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{receiptNotice}</span>
          </div>
        )}

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[#dfd8ca] dark:border-[#253349]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-vlsm-check="true"
              onClick={handleCheckCurrentTask}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs sm:text-sm border border-[#bfb29b] dark:border-[#6f624f] bg-[#e8dfd0] dark:bg-[#363027] text-[#1c1917] dark:text-[#f5efe4] font-semibold hover:bg-[#ddd1bc] dark:hover:bg-[#443c31] hover:border-[#a8997f] dark:hover:border-[#8a7a63] disabled:bg-[#f4f0e7] dark:disabled:bg-[#1a2230] disabled:border-[#dfd8ca] dark:disabled:border-[#263245] disabled:text-[#9a9287] dark:disabled:text-[#667388] disabled:opacity-80 shadow-xs disabled:shadow-none transition-colors cursor-pointer disabled:cursor-default"
            >
              Проверить план
            </button>

            <button
              type="button"
              data-vlsm-next="true"
              onClick={handleNextTask}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] text-[#1c1917] dark:text-[#ede9e0] hover:border-[#1e3a8a] dark:hover:border-[#60a5fa] text-xs sm:text-sm font-medium transition-colors"
            >
              <span>Новое задание</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              data-vlsm-reset="true"
              onClick={resetFieldsOnly}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-transparent text-[#57534e] dark:text-[#a5b1c4] hover:text-[#1c1917] dark:hover:text-[#ede9e0] text-xs sm:text-sm font-medium transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Сбросить поля</span>
            </button>
          </div>

          <button
            type="button"
            data-vlsm-hint-toggle="true"
            onClick={() => setShowHint((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-transparent text-[#57534e] dark:text-[#a5b1c4] hover:text-[#1e3a8a] dark:hover:text-[#8cb4f0] hover:border-[#c7d4ec] dark:hover:border-[#2f466b] text-xs font-medium transition-colors"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>{showHint ? 'Скрыть подсказку' : 'Показать подсказку'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

/* ==========================================================================
 * Sub-View 1: Level 1 (Mask Picker)
 * ========================================================================== */

const Level1View: React.FC<{
  readonly task: VlsmLevel1Task;
  readonly input: string;
  readonly onChangeInput: (val: string) => void;
  readonly result: VlsmLevel1Evaluation | null;
  readonly onSubmit: () => void;
}> = ({ task, input, onChangeInput, result, onSubmit }) => {
  const parsedCurrent = parsePrefixOnly(input);

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#726b64] dark:text-[#78869c]">
          <span>Уровень 1 · Подбор маски</span>
          {task.reservePercent > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#92400e] dark:text-[#fbbf24]">
                Запас роста +{task.reservePercent}%
              </span>
            </>
          )}
          {task.isP2P && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#1e3a8a] dark:text-[#8cb4f0]">P2P (/30 или /31 RFC 3021)</span>
            </>
          )}
        </div>
        <h3 className="text-lg font-semibold text-[#1c1917] dark:text-[#ede9e0]">
          {task.segmentName}
        </h3>
        <p className="text-sm text-[#57534e] dark:text-[#a5b1c4] leading-relaxed">
          {task.contextNote}
        </p>
      </div>

      {/* Requirement Facts */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] px-3.5 py-2.5">
          <p className="text-[11px] font-mono text-[#726b64] dark:text-[#78869c]">Базовая потребность</p>
          <p className="text-base font-mono font-semibold tabular-nums text-[#1c1917] dark:text-[#ede9e0]">
            {task.baseHosts} хостов
          </p>
        </div>
        <div className="rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] px-3.5 py-2.5">
          <p className="text-[11px] font-mono text-[#726b64] dark:text-[#78869c]">Запас на рост</p>
          <p className="text-base font-mono font-semibold tabular-nums text-[#1c1917] dark:text-[#ede9e0]">
            {task.reservePercent > 0 ? `+${task.reservePercent}%` : 'Без запаса'}
          </p>
        </div>
        <div className="rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] px-3.5 py-2.5">
          <p className="text-[11px] font-mono text-[#726b64] dark:text-[#78869c]">
            {task.reservePercent > 0 ? 'Посчитайте цель с запасом' : 'Цель сегмента'}
          </p>
          <p className="text-base font-mono font-semibold tabular-nums text-[#1e3a8a] dark:text-[#8cb4f0]">
            {task.reservePercent > 0 ? `${task.baseHosts} × ${(1 + task.reservePercent / 100).toFixed(2)}` : `${task.effectiveHosts} хостов`}
          </p>
        </div>
      </div>

      {/* Quick Prefix Selector + Manual Input */}
      <div className="space-y-2.5">
        <p className="text-xs font-medium text-[#57534e] dark:text-[#a5b1c4]">
          Выберите минимально достаточный префикс (или введите вручную):
        </p>
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
          {LEVEL1_PREFIX_OPTIONS.map((p) => {
            const active = parsedCurrent === p;
            return (
              <button
                key={p}
                type="button"
                data-vlsm-prefix-btn={`/${p}`}
                aria-pressed={active}
                onClick={() => onChangeInput(`/${p}`)}
                className={`py-2 rounded-md border font-mono text-xs font-semibold tabular-nums transition-colors ${
                  active
                    ? 'bg-[#1e3a8a] dark:bg-[#2563eb] border-[#1e3a8a] dark:border-[#3b82f6] text-white'
                    : 'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#1c1917] dark:text-[#ede9e0] hover:border-[#1e3a8a] dark:hover:border-[#60a5fa]'
                }`}
              >
                /{p}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 max-w-xs">
          <label htmlFor="vlsm-l1-prefix" className="text-xs font-mono text-[#726b64] dark:text-[#78869c] shrink-0">
            Префикс:
          </label>
          <input
            id="vlsm-l1-prefix"
            data-vlsm-l1-input="true"
            type="text"
            value={input}
            onChange={(e) => onChangeInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onSubmit();
            }}
            placeholder="/26"
            className="w-full px-3 py-1.5 rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] font-mono text-sm text-[#1c1917] dark:text-[#ede9e0] focus:outline-none focus:border-[#1e3a8a] dark:focus:border-[#60a5fa]"
          />
        </div>
      </div>

      {/* Level 1 Feedback with 2^n - 2 formula */}
      {result && (
        <div
          data-vlsm-feedback={result.ok ? 'ok' : 'error'}
          className={`rounded-md border p-4 space-y-2 ${
            result.ok
              ? 'bg-[#eef5f0] dark:bg-[#13251d] border-[#c6dacb] dark:border-[#264837]'
              : 'bg-[#fef2f2] dark:bg-[#2a1417] border-[#fecaca] dark:border-[#5c2329]'
          }`}
        >
          <div className="flex items-start gap-2">
            {result.ok ? (
              <CheckCircle2 className="w-4 h-4 text-[#1f5135] dark:text-[#8fd1a8] shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-4 h-4 text-[#991b1b] dark:text-[#f87171] shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 min-w-0">
              <p
                className={`text-sm font-semibold ${
                  result.ok
                    ? 'text-[#1f5135] dark:text-[#8fd1a8]'
                    : 'text-[#991b1b] dark:text-[#f87171]'
                }`}
              >
                {result.headline}
              </p>
              <p className="text-xs font-mono text-[#1c1917] dark:text-[#ede9e0]">
                Формула: {result.formula}
              </p>
              <p className="text-xs text-[#57534e] dark:text-[#a5b1c4] leading-relaxed">
                {result.detail}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ==========================================================================
 * Sub-View 2: Allocation Levels (2, 3, 4A) + Live Pool Occupancy Bar
 * ========================================================================== */

const AllocationView: React.FC<{
  readonly task: VlsmAllocationTask;
  readonly inputs: Record<string, string>;
  readonly onChangeInput: (segId: string, val: string) => void;
  readonly poolBar: ReturnType<typeof buildPoolBarBlocks>;
  readonly result: VlsmAllocationEvaluation | null;
}> = ({ task, inputs, onChangeInput, poolBar, result }) => {
  const ticks = useMemo(() => buildBarTicks(task), [task]);
  const diagBySeg = useMemo(() => {
    const map = new Map<string, VlsmAllocationEvaluation['rows'][number]>();
    if (result) {
      for (const r of result.rows) map.set(r.segmentId, r);
    }
    return map;
  }, [result]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#726b64] dark:text-[#78869c]">
            <span>Уровень {task.level}</span>
            <span aria-hidden="true">·</span>
            <span>Выделенный пул:</span>
            <strong className="text-[#1e3a8a] dark:text-[#8cb4f0]" data-vlsm-pool-cidr="true">
              {task.poolCidr}
            </strong>
          </div>
          <h3 className="text-lg font-semibold text-[#1c1917] dark:text-[#ede9e0]">
            {task.title}
          </h3>
          <p className="text-xs sm:text-sm text-[#57534e] dark:text-[#a5b1c4] leading-relaxed">
            {task.subtitle}
          </p>
        </div>

        <div className="rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] px-3 py-2 text-xs font-mono tabular-nums shrink-0">
          <div className="text-[#726b64] dark:text-[#78869c]">Диапазон пула</div>
          <div className="text-[#1c1917] dark:text-[#ede9e0] font-semibold mt-0.5">
            {intToIp(task.poolStartInt)} — {intToIp(task.poolEndInt)}
          </div>
        </div>
      </div>

      {/* Reserved Blocks List (Level 3) */}
      {task.reserved.length > 0 && (
        <div className="rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#f2ede3]/70 dark:bg-[#0f1724] px-3.5 py-2.5 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#57534e] dark:text-[#cbd5e1]">
            <Lock className="w-3.5 h-3.5 text-[#726b64] dark:text-[#94a3b8]" />
            <span>Уже занятые подсети (менять и перекрывать нельзя):</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {task.reserved.map((res) => (
              <span
                key={res.id}
                data-vlsm-reserved={res.cidr}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#cfc6b4] dark:border-[#334155] bg-[#fffdf9] dark:bg-[#1e293b] font-mono text-xs text-[#292524] dark:text-[#e2e8f0]"
              >
                <strong>{res.cidr}</strong>
                <span className="text-[#726b64] dark:text-[#94a3b8]">· {res.label}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Visual Pool Bar (0..255 or multi-octet range) */}
      <div className="space-y-2" data-vlsm-pool-bar="true">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-mono font-semibold text-[#57534e] dark:text-[#a5b1c4]">
            Карта заполнения пула ({task.poolPrefix === 24 ? '0..255' : task.poolCidr})
          </span>
          <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[11px]">
            <span className="text-[#57534e] dark:text-[#a5b1c4]">
              Свободно: <strong>{poolBar.freeAddresses}</strong> из {task.poolSize} адресов
            </span>
            {poolBar.hasOverlap && (
              <span
                data-vlsm-overlap-indicator="true"
                className="inline-flex items-center gap-1 font-semibold text-[#dc2626] dark:text-[#f87171]"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Есть перекрытие!</span>
              </span>
            )}
          </div>
        </div>

        {/* Proportional Horizontal Track */}
        <div
          className="relative w-full h-11 rounded-md border border-[#cdc4b2] dark:border-[#334155] bg-[#f4efe6] dark:bg-[#0d131d] overflow-hidden"
          role="img"
          aria-label={`Полоса распределения адресного пула ${task.poolCidr}`}
        >
          {/* Quarter hairline gridlines */}
          <div className="absolute inset-y-0 left-1/4 w-px bg-[#dfd8ca] dark:bg-[#1f2c40] pointer-events-none" />
          <div className="absolute inset-y-0 left-1/2 w-px bg-[#dfd8ca] dark:bg-[#1f2c40] pointer-events-none" />
          <div className="absolute inset-y-0 left-3/4 w-px bg-[#dfd8ca] dark:bg-[#1f2c40] pointer-events-none" />

          {/* Reserved & User Blocks */}
          {poolBar.blocks.map((blk) => {
            const leftPct = (blk.startOffset / task.poolSize) * 100;
            const widthPct = Math.max(1.2, (blk.length / task.poolSize) * 100);
            const styleClass =
              blk.kind === 'reserved'
                ? 'bg-[#78716c]/30 dark:bg-[#475569]/55 text-[#292524] dark:text-[#e2e8f0] border-[#78716c]/70 dark:border-[#64748b]'
                : blk.kind === 'misaligned'
                  ? 'bg-[#d97706]/30 dark:bg-[#d97706]/35 text-[#92400e] dark:text-[#fde68a] border-dashed border-[#dc2626] dark:border-[#f87171]'
                  : SEGMENT_BAR_STYLES[(blk.colorIndex ?? 0) % SEGMENT_BAR_STYLES.length];

            return (
              <div
                key={blk.id}
                title={`${blk.label}: ${blk.cidr}`}
                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                className={`absolute inset-y-0.5 rounded-[3px] border px-1.5 flex items-center justify-center overflow-hidden text-[10px] font-mono font-semibold whitespace-nowrap ${styleClass}`}
              >
                {widthPct >= 10 ? (
                  <span className="truncate">{blk.kind === 'reserved' ? `Занято ${blk.cidr.split('/')[1] ? '/' + blk.cidr.split('/')[1] : ''}` : blk.label}</span>
                ) : null}
              </div>
            );
          })}

          {/* Vivid Red Overlap Overlays */}
          {poolBar.overlapRanges.map((ov, idx) => {
            const leftPct = (ov.startOffset / task.poolSize) * 100;
            const widthPct = Math.max(1.5, (ov.length / task.poolSize) * 100);
            return (
              <div
                key={`ov-${idx}`}
                data-vlsm-overlap-zone="true"
                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                className="absolute inset-y-0 bg-[#dc2626]/75 dark:bg-[#ef4444]/80 border-x border-[#991b1b] pointer-events-none"
              />
            );
          })}
        </div>

        {/* Scale Ticks */}
        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#726b64] dark:text-[#78869c] px-0.5">
          {ticks.map((t) => (
            <span key={t.label}>{t.label}</span>
          ))}
        </div>
      </div>

      {/* Segment Input Rows */}
      <div className="space-y-2.5">
        <div className="hidden sm:grid sm:grid-cols-12 gap-3 px-2 text-[11px] font-mono uppercase tracking-wider text-[#726b64] dark:text-[#78869c]">
          <span className="col-span-4">Сегмент</span>
          <span className="col-span-2">Хостов</span>
          <span className="col-span-6">Подсеть (A.B.C.D/prefix)</span>
        </div>

        {task.segments.map((seg, idx) => {
          const diag = diagBySeg.get(seg.id);
          const borderState = diag
            ? diag.status === 'ok'
              ? 'border-[#1f5135]/60 dark:border-[#34d399]/60'
              : 'border-[#dc2626]/70 dark:border-[#f87171]/70'
            : 'border-[#dfd8ca] dark:border-[#253349]';

          return (
            <div
              key={seg.id}
              data-vlsm-seg-row={seg.id}
              className={`rounded-md border ${borderState} bg-[#faf8f4] dark:bg-[#0d131d] p-3 space-y-1.5 transition-colors`}
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-3 sm:items-center">
                <div className="sm:col-span-4 flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2.5 h-2.5 rounded-xs shrink-0 ${
                      idx === 0
                        ? 'bg-[#1e3a8a] dark:bg-[#3b82f6]'
                        : idx === 1
                          ? 'bg-[#1f5135] dark:bg-[#10b981]'
                          : idx === 2
                            ? 'bg-[#92400e] dark:bg-[#d97706]'
                            : 'bg-[#475569] dark:bg-[#94a3b8]'
                    }`}
                    aria-hidden="true"
                  />
                  <label
                    htmlFor={`vlsm-input-${seg.id}`}
                    className="text-sm font-semibold text-[#1c1917] dark:text-[#ede9e0] truncate"
                  >
                    {seg.name}
                  </label>
                </div>

                <div className="sm:col-span-2 font-mono text-xs tabular-nums text-[#57534e] dark:text-[#a5b1c4]">
                  {seg.hosts} хост{seg.hosts === 2 ? 'а (P2P)' : 'ов'}
                </div>

                <div className="sm:col-span-6">
                  <input
                    id={`vlsm-input-${seg.id}`}
                    data-vlsm-input={seg.id}
                    type="text"
                    value={inputs[seg.id] ?? ''}
                    onChange={(e) => onChangeInput(seg.id, e.target.value)}
                    placeholder={task.poolCidr.replace(/\/\d+$/, '/..')}
                    spellCheck={false}
                    autoComplete="off"
                    className="w-full px-3 py-1.5 rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] font-mono text-xs sm:text-sm text-[#1c1917] dark:text-[#ede9e0] placeholder:text-[#a8a29e] dark:placeholder:text-[#475569] focus:outline-none focus:border-[#1e3a8a] dark:focus:border-[#60a5fa]"
                  />
                </div>
              </div>

              {diag && (
                <p
                  data-vlsm-row-status={diag.status}
                  className={`text-xs leading-relaxed ${
                    diag.status === 'ok'
                      ? 'text-[#1f5135] dark:text-[#8fd1a8]'
                      : 'text-[#991b1b] dark:text-[#f87171]'
                  }`}
                >
                  {diag.message}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Overall Evaluation Summary */}
      {result && (
        <div
          data-vlsm-feedback={result.ok ? 'ok' : 'error'}
          className={`rounded-md border p-4 space-y-2 ${
            result.ok
              ? 'bg-[#eef5f0] dark:bg-[#13251d] border-[#c6dacb] dark:border-[#264837]'
              : 'bg-[#fef2f2] dark:bg-[#2a1417] border-[#fecaca] dark:border-[#5c2329]'
          }`}
        >
          <div className="flex items-start gap-2">
            {result.ok ? (
              <CheckCircle2 className="w-4 h-4 text-[#1f5135] dark:text-[#8fd1a8] shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-4 h-4 text-[#991b1b] dark:text-[#f87171] shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 min-w-0">
              <p
                className={`text-sm font-semibold ${
                  result.ok
                    ? 'text-[#1f5135] dark:text-[#8fd1a8]'
                    : 'text-[#991b1b] dark:text-[#f87171]'
                }`}
              >
                {result.summaryHeadline}
              </p>
              <p className="text-xs text-[#57534e] dark:text-[#a5b1c4] leading-relaxed">
                {result.summaryDetail}
              </p>
              {result.overlapMessages.length > 1 && (
                <ul className="list-disc pl-4 space-y-0.5 text-xs text-[#991b1b] dark:text-[#f87171]">
                  {result.overlapMessages.slice(1).map((msg, i) => (
                    <li key={i}>{msg}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ==========================================================================
 * Sub-View 3: Level 4B (Route Summarization + Unaligned Boundary Trap)
 * ========================================================================== */

const SummarizationView: React.FC<{
  readonly task: VlsmSummarizationTask;
  readonly input: string;
  readonly onChangeInput: (val: string) => void;
  readonly result: VlsmSummarizationEvaluation | null;
  readonly onSubmit: () => void;
}> = ({ task, input, onChangeInput, result, onSubmit }) => {
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#726b64] dark:text-[#78869c]">
          <span>Уровень 4 · Суммаризация маршрутов</span>
          {task.isUnalignedTrap && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#92400e] dark:text-[#fbbf24]">Проверка выравнивания границы</span>
            </>
          )}
        </div>
        <h3 className="text-lg font-semibold text-[#1c1917] dark:text-[#ede9e0]">
          {task.title}
        </h3>
        <p className="text-xs sm:text-sm text-[#57534e] dark:text-[#a5b1c4] leading-relaxed">
          {task.subtitle}
        </p>
      </div>

      {/* Input Networks Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {task.binaryRows.map((row) => (
          <div
            key={row.cidr}
            className="flex items-center justify-between gap-2 rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] px-3 py-2 font-mono text-xs"
          >
            <strong className="text-[#1c1917] dark:text-[#ede9e0]">{row.cidr}</strong>
            <span className="text-[#726b64] dark:text-[#8b98ad] tabular-nums">
              3-й октет: {row.binary}
            </span>
          </div>
        ))}
      </div>

      {/* Summary Route Input */}
      <div className="space-y-1.5">
        <label
          htmlFor="vlsm-sum-input"
          className="block text-xs font-medium text-[#57534e] dark:text-[#a5b1c4]"
        >
          Суммарный маршрут (или два маршрута через запятую, если один /22 невыровнен):
        </label>
        <input
          id="vlsm-sum-input"
          data-vlsm-sum-input="true"
          type="text"
          value={input}
          onChange={(e) => onChangeInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onSubmit();
          }}
          placeholder="Например: 10.30.4.0/22 или 10.20.6.0/23, 10.20.8.0/23"
          spellCheck={false}
          autoComplete="off"
          className="w-full px-3.5 py-2 rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] font-mono text-sm text-[#1c1917] dark:text-[#ede9e0] placeholder:text-[#a8a29e] dark:placeholder:text-[#475569] focus:outline-none focus:border-[#1e3a8a] dark:focus:border-[#60a5fa]"
        />
      </div>

      {/* Evaluation Feedback */}
      {result && (
        <div
          data-vlsm-feedback={result.ok ? 'ok' : 'error'}
          data-vlsm-trap-hit={result.isTrapHit ? 'true' : 'false'}
          className={`rounded-md border p-4 space-y-2 ${
            result.ok
              ? 'bg-[#eef5f0] dark:bg-[#13251d] border-[#c6dacb] dark:border-[#264837]'
              : 'bg-[#fef2f2] dark:bg-[#2a1417] border-[#fecaca] dark:border-[#5c2329]'
          }`}
        >
          <div className="flex items-start gap-2">
            {result.ok ? (
              <CheckCircle2 className="w-4 h-4 text-[#1f5135] dark:text-[#8fd1a8] shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-4 h-4 text-[#991b1b] dark:text-[#f87171] shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 min-w-0">
              <p
                className={`text-sm font-semibold ${
                  result.ok
                    ? 'text-[#1f5135] dark:text-[#8fd1a8]'
                    : 'text-[#991b1b] dark:text-[#f87171]'
                }`}
              >
                {result.headline}
              </p>
              <p className="text-xs text-[#57534e] dark:text-[#a5b1c4] leading-relaxed">
                {result.detail}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
