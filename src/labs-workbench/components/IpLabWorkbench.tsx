import React, { useEffect, useMemo, useState } from 'react';
import { VlsmTrainerPanel } from './VlsmTrainerPanel';
import { ArrowRight, CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import {
  generateIpv4Task,
  generateIpv6Task,
  inspectIpv6,
  interestingOctet,
  IPV4_PRACTICE_MODES,
  IPV6_PRACTICE_MODES,
  maskText,
  samePrefix64,
  subnetCalc,
  type Ipv4PracticeMode,
  type Ipv4Task,
  type Ipv6PracticeMode,
  type Ipv6Task,
} from '../engines/ipLabEngine';
import { createAttemptId, savePracticeReceipt } from '../core/labCoreContract';
import type { LessonReturnTarget } from '../core/lessonReturnLink';
import {
  buildLessonReturnUrlWithPractice,
  DEFAULT_PRACTICE_GOAL,
  readParagraphPracticeProgress,
  saveParagraphPracticeProgress,
  type PracticeProgressEntry,
} from '../core/practiceProgress';

function formatTasksRemaining(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${count} задач`;
  if (mod10 === 1) return `${count} задачу`;
  if (mod10 >= 2 && mod10 <= 4) return `${count} задачи`;
  return `${count} задач`;
}

type StackTab = 'ipv4' | 'ipv6';
type Ipv4SubTab = 'practice' | 'vlsm' | 'calculator' | 'bits' | 'cheatsheet';
type Ipv6SubTab = 'practice' | 'inspector' | 'guide';

const BIT_WEIGHTS = [128, 64, 32, 16, 8, 4, 2, 1] as const;
const IPV6_SERIES_TOTAL = 10;

const QUICK_OCTET_MASKS = [
  { count: 0, val: 0 },
  { count: 1, val: 128 },
  { count: 2, val: 192 },
  { count: 3, val: 224 },
  { count: 4, val: 240 },
  { count: 5, val: 248 },
  { count: 6, val: 252 },
  { count: 7, val: 254 },
  { count: 8, val: 255 },
] as const;

const IPV4_CALC_PRESETS = [
  { label: 'Офис /24', ip: '192.168.10.45', prefix: 24 },
  { label: 'Отдел /26', ip: '192.168.10.77', prefix: 26 },
  { label: 'Стойка /27', ip: '10.20.30.50', prefix: 27 },
  { label: 'Стык P2P /30', ip: '172.16.1.6', prefix: 30 },
  { label: 'RFC 3021 /31', ip: '10.255.0.1', prefix: 31 },
] as const;

const IPV6_INSPECT_PRESETS = [
  { label: 'Документация /64', value: '2001:0db8:0000:0000:0000:0000:0000:0042' },
  { label: 'Link-Local', value: 'fe80:0000:0000:0000:021c:7eff:fe12:3456' },
  { label: 'Unique Local (ULA)', value: 'fd12:3456:789a:0010::ab' },
  { label: 'Multicast (все узлы)', value: 'ff02::1' },
  { label: 'Loopback', value: '::1' },
] as const;

const CIDR_TABLE_PREFIXES = [
  16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32,
] as const;

interface IpLabWorkbenchProps {
  lessonReturn?: LessonReturnTarget | null;
  currentTheme?: 'light' | 'dark';
  onPracticeProgressChange?: () => void;
  onReceiptSaved?: () => void;
}

export const IpLabWorkbench: React.FC<IpLabWorkbenchProps> = ({
  lessonReturn,
  currentTheme,
  onPracticeProgressChange,
  onReceiptSaved,
}) => {
  const missionParagraphId = lessonReturn?.fromId ?? null;
  const missionParagraphLabel = lessonReturn?.paragraph ? `§ ${lessonReturn.paragraph}` : 'уроку';
  const missionTarget = lessonReturn?.goal ?? DEFAULT_PRACTICE_GOAL;

  const [missionProgress, setMissionProgress] = useState<PracticeProgressEntry | null>(() => {
    if (!missionParagraphId) return null;
    const stored = readParagraphPracticeProgress(missionParagraphId);
    if (stored) {
      return {
        ...stored,
        target: missionTarget,
        completed: stored.completed || stored.solved >= missionTarget,
      };
    }
    return {
      solved: 0,
      target: missionTarget,
      completed: false,
      updatedAt: '',
    };
  });

  const [stack, setStack] = useState<StackTab>('ipv4');

  // IPv4 state
  const [v4Tab, setV4Tab] = useState<Ipv4SubTab>(() => {
    if (lessonReturn?.paragraph === '5.3') return 'vlsm';
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const fromVal = params.get('from')?.trim().toLowerCase();
      const toolVal = params.get('tool')?.trim().toLowerCase();
      if (fromVal === 'net05-5.3' || toolVal === 'vlsm') return 'vlsm';
    }
    return 'practice';
  });

  useEffect(() => {
    if (lessonReturn?.paragraph === '5.3') {
      setStack('ipv4');
      setV4Tab('vlsm');
    }
  }, [lessonReturn?.paragraph]);
  const [v4Mode, setV4Mode] = useState<Ipv4PracticeMode>('network');
  const [v4Task, setV4Task] = useState<Ipv4Task>(() => generateIpv4Task('network'));
  const [v4Selected, setV4Selected] = useState<string>('');
  const [v4Answered, setV4Answered] = useState<boolean>(false);
  const [v4Correct, setV4Correct] = useState<boolean>(false);
  const [v4ShowHint, setV4ShowHint] = useState<boolean>(false);
  const [v4Round, setV4Round] = useState<number>(1);
  const [v4Score, setV4Score] = useState<number>(0);

  // IPv4 calculator state
  const [calcIp, setCalcIp] = useState<string>('192.168.10.77');
  const [calcPrefix, setCalcPrefix] = useState<number>(26);

  // IPv4 8-bit explorer state
  const [bits, setBits] = useState<number[]>([1, 1, 1, 0, 0, 0, 0, 0]);
  const octetDecimal = bits.reduce((sum, b, i) => sum + b * BIT_WEIGHTS[i], 0);
  const octetOnes = bits.filter((b) => b === 1).length;
  const octetStep = octetDecimal === 0 ? 256 : octetDecimal === 255 ? 1 : 256 - octetDecimal;

  // IPv6 state
  const [v6Tab, setV6Tab] = useState<Ipv6SubTab>('practice');
  const [v6Mode, setV6Mode] = useState<Ipv6PracticeMode>('compress');
  const [v6Task, setV6Task] = useState<Ipv6Task>(() => generateIpv6Task('compress'));
  const [v6Index, setV6Index] = useState<number>(0);
  const [v6CorrectCount, setV6CorrectCount] = useState<number>(0);
  const [v6Input, setV6Input] = useState<string>('');
  const [v6Picked, setV6Picked] = useState<string>('');
  const [v6Checked, setV6Checked] = useState<boolean>(false);
  const [v6Ok, setV6Ok] = useState<boolean>(false);
  const [v6Done, setV6Done] = useState<boolean>(false);
  const [v6ReceiptSaved, setV6ReceiptSaved] = useState<boolean | null>(null);

  // IPv6 inspector state
  const [v6InspectInput, setV6InspectInput] = useState<string>(
    '2001:0db8:0000:0000:0000:0000:0000:0042'
  );

  const calcResult = useMemo(() => subnetCalc(calcIp, calcPrefix), [calcIp, calcPrefix]);
  const v6Inspection = useMemo(() => inspectIpv6(v6InspectInput), [v6InspectInput]);
  const v6Progress = useMemo(
    () => (v6Done ? 100 : (v6Index / IPV6_SERIES_TOTAL) * 100),
    [v6Done, v6Index]
  );

  function recordIpReceipt(id: string, goalId: string) {
    const res = savePracticeReceipt({
      kind: 'lab-observation',
      execution: 'simulation',
      credit: 'none',
      attemptId: createAttemptId('ip'),
      resetIndex: 0,
      scenarioRef: { id, revision: 1 },
      adapterRef: { id: 'ip-lab-engine', revision: 1 },
      topologyRef: { id: 'ip-addressing-v1', revision: 1 },
      practiceRef: { id, revision: 1 },
      passed: true,
      goalIds: [goalId],
    });
    if (res.ok) onReceiptSaved?.();
    return res.ok;
  }

  function recordLessonPracticeSolved() {
    if (!missionParagraphId) return;
    const nextSolved = (missionProgress?.solved ?? 0) + 1;
    const saved = saveParagraphPracticeProgress(missionParagraphId, nextSolved, missionTarget);
    setMissionProgress(saved);
    onPracticeProgressChange?.();
  }

  /* ---- IPv4 handlers ---- */
  function selectV4Mode(nextMode: Ipv4PracticeMode) {
    setV4Mode(nextMode);
    setV4Task(generateIpv4Task(nextMode));
    setV4Selected('');
    setV4Answered(false);
    setV4ShowHint(false);
  }

  function handleCheckV4() {
    if (!v4Selected || v4Answered) return;
    const isOk = v4Selected === v4Task.correctAnswer;
    setV4Correct(isOk);
    setV4Answered(true);
    if (isOk) {
      const nextScore = v4Score + 1;
      setV4Score(nextScore);
      recordLessonPracticeSolved();
      if (nextScore > 0 && nextScore % 5 === 0) {
        recordIpReceipt(`ipv4-${v4Mode}`, `ipv4-streak-${nextScore}`);
      }
    }
  }

  function handleNextV4() {
    setV4Round((r) => r + 1);
    setV4Task(generateIpv4Task(v4Mode));
    setV4Selected('');
    setV4Answered(false);
    setV4ShowHint(false);
  }

  function toggleOctetBit(index: number) {
    const activeCount = bits.filter((b) => b === 1).length;
    const nextCount = activeCount === index + 1 ? index : index + 1;
    setBits(Array.from({ length: 8 }, (_, i) => (i < nextCount ? 1 : 0)));
  }

  function setOctetOnes(count: number) {
    setBits(Array.from({ length: 8 }, (_, i) => (i < count ? 1 : 0)));
  }

  /* ---- IPv6 handlers ---- */
  function startV6Mode(nextMode: Ipv6PracticeMode) {
    setV6Mode(nextMode);
    setV6Index(0);
    setV6CorrectCount(0);
    setV6Done(false);
    setV6ReceiptSaved(null);
    setV6Checked(false);
    setV6Input('');
    setV6Picked('');
    setV6Task(generateIpv6Task(nextMode));
  }

  function handleCheckV6() {
    if (v6Checked) return;
    const given = v6Task.input ? v6Input : v6Picked;
    if (!given.trim()) return;
    const good =
      v6Mode === 'prefix'
        ? samePrefix64(given, v6Task.answer)
        : given.trim().toLowerCase() === v6Task.answer.toLowerCase();
    setV6Ok(good);
    setV6Checked(true);
    if (good) {
      setV6CorrectCount((n) => n + 1);
      recordLessonPracticeSolved();
    }
  }

  function handleNextV6() {
    if (v6Index + 1 >= IPV6_SERIES_TOTAL) {
      setV6Done(true);
      if (v6CorrectCount >= 7) {
        setV6ReceiptSaved(recordIpReceipt(`ipv6-${v6Mode}`, `ipv6-series-${v6Mode}`));
      }
      return;
    }
    setV6Index((n) => n + 1);
    setV6Checked(false);
    setV6Input('');
    setV6Picked('');
    setV6Task(generateIpv6Task(v6Mode));
  }

  const currentV4ModeLabel =
    IPV4_PRACTICE_MODES.find((m) => m.id === v4Mode)?.label ?? 'Адрес сети';

  const missionReturnHref =
    lessonReturn && missionProgress
      ? buildLessonReturnUrlWithPractice(lessonReturn.href, missionProgress, {
          paragraph: lessonReturn.paragraph,
          theme: currentTheme,
        })
      : lessonReturn?.href ?? '';
  const missionPercent = missionProgress
    ? Math.min(100, Math.round((missionProgress.solved / Math.max(1, missionProgress.target)) * 100))
    : 0;
  const missionRemaining = missionProgress
    ? Math.max(0, missionProgress.target - missionProgress.solved)
    : 0;

  return (
    <div
      className="space-y-5"
      style={{ fontFamily: "'Manrope', 'Plus Jakarta Sans', system-ui, sans-serif" }}
    >
      {/* Lesson Practice Mission Banner (compact 1-2 lines on 390px, full editorial strip on desktop) */}
      {lessonReturn && missionParagraphId && missionProgress && (
        <div
          data-practice-mission="true"
          data-practice-completed={missionProgress.completed ? 'true' : 'false'}
          className={`rounded-[10px] border px-3 py-2 sm:px-5 sm:py-3.5 flex items-center justify-between gap-2.5 sm:gap-4 transition-colors ${
            missionProgress.completed
              ? 'bg-[#eef5f0] dark:bg-[#13251d] border-[#c6dacb] dark:border-[#264837]'
              : 'bg-[#fffdf9] dark:bg-[#141d2c] border-[#c7d4ec] dark:border-[#2f466b]'
          }`}
        >
          <div className="space-y-1 sm:space-y-1.5 min-w-0 flex-1">
            <div className="flex items-center gap-1.5 sm:gap-2 text-xs min-w-0">
              <span
                className={`font-semibold truncate ${
                  missionProgress.completed
                    ? 'text-[#1f5135] dark:text-[#8fd1a8]'
                    : 'text-[#1e3a8a] dark:text-[#8cb4f0]'
                }`}
              >
                <span className="hidden sm:inline">Практика к </span>
                {missionParagraphLabel}
              </span>
              <span aria-hidden="true" className="text-[#a8a29e] dark:text-[#475569]">
                ·
              </span>
              <span className="font-mono tabular-nums font-semibold text-[#1c1917] dark:text-[#ede9e0] whitespace-nowrap">
                {missionProgress.solved}/{missionProgress.target}
              </span>
              {missionProgress.completed && (
                <span className="inline-flex items-center gap-1 text-[#1f5135] dark:text-[#8fd1a8] font-semibold whitespace-nowrap">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Выполнено</span>
                </span>
              )}
            </div>

            <div className="w-full max-w-[160px] sm:max-w-md h-1 sm:h-1.5 rounded-full bg-[#e6dfd1] dark:bg-[#1f2c40] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  missionProgress.completed
                    ? 'bg-[#1f5135] dark:bg-[#4ade80]'
                    : 'bg-[#1e3a8a] dark:bg-[#60a5fa]'
                }`}
                style={{ width: `${missionPercent}%` }}
              />
            </div>

            <p className="hidden sm:block text-xs text-[#57534e] dark:text-[#a5b1c4] leading-relaxed">
              {missionProgress.completed
                ? `Цель практики для ${missionParagraphLabel} закрыта — результат сохранён и передаётся при возврате в учебник.`
                : `Решите ещё ${formatTasksRemaining(missionRemaining)} в тренажёре IPv4, чтобы засчитать практику к ${missionParagraphLabel}.`}
            </p>
          </div>

          <div className="shrink-0 flex items-center">
            <a
              href={missionReturnHref}
              data-practice-return-cta="true"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                missionProgress.completed
                  ? 'bg-[#1f5135] hover:bg-[#18412a] dark:bg-[#1f6a42] dark:hover:bg-[#185535] text-white shadow-xs'
                  : 'border border-[#c7d4ec] dark:border-[#2f466b] bg-[#ecf0fa] dark:bg-[#19263c] text-[#1e3a8a] dark:text-[#8cb4f0] hover:bg-[#dfe7f7] dark:hover:bg-[#223350]'
              }`}
            >
              {missionProgress.completed ? (
                <>
                  <span className="sm:hidden">В {missionParagraphLabel}</span>
                  <span className="hidden sm:inline">Вернуться в {missionParagraphLabel} с результатом</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              ) : (
                <span>{lessonReturn.label}</span>
              )}
            </a>
          </div>
        </div>
      )}

      {/* Direct Lesson Return Strip for non-goal paragraphs such as § 5.3 */}
      {lessonReturn && !missionParagraphId && (
        <div
          data-practice-lesson-strip="true"
          className="rounded-[10px] border border-[#c7d4ec] dark:border-[#2f466b] bg-[#fffdf9] dark:bg-[#141d2c] px-3.5 py-2.5 sm:px-5 sm:py-3 flex items-center justify-between gap-3"
        >
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs font-semibold text-[#1e3a8a] dark:text-[#8cb4f0]">
              Практика к {missionParagraphLabel} · Нарезка VLSM
            </p>
            <p className="hidden sm:block text-xs text-[#57534e] dark:text-[#a5b1c4]">
              Отработайте подбор масок, обход занятых блоков, мультиоктетный VLSM и суммаризацию, затем вернитесь к § 5.3.
            </p>
          </div>
          <a
            href={buildLessonReturnUrlWithPractice(lessonReturn.href, null, {
              paragraph: lessonReturn.paragraph,
              theme: currentTheme,
            })}
            data-practice-return-cta="true"
            className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-[#c7d4ec] dark:border-[#2f466b] bg-[#ecf0fa] dark:bg-[#19263c] text-[#1e3a8a] dark:text-[#8cb4f0] hover:bg-[#dfe7f7] dark:hover:bg-[#223350] text-xs font-semibold whitespace-nowrap transition-colors"
          >
            <span>{lessonReturn.label}</span>
          </a>
        </div>
      )}

      {/* Top Stack Switcher: IPv4 vs IPv6 */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#dfd8ca] dark:border-[#253349]">
        <div
          role="tablist"
          aria-label="Стек протоколов IP"
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#f2ede3] dark:bg-[#131b29] border border-[#dfd8ca] dark:border-[#253349]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={stack === 'ipv4'}
            onClick={() => setStack('ipv4')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
              stack === 'ipv4'
                ? 'bg-[#fffdf9] dark:bg-[#1b2638] text-[#1e3a8a] dark:text-[#8cb4f0] shadow-xs'
                : 'text-[#57534e] dark:text-[#a5b1c4] hover:text-[#1c1917] dark:hover:text-[#ede9e0]'
            }`}
          >
            IPv4 · подсети и CIDR
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={stack === 'ipv6'}
            onClick={() => setStack('ipv6')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
              stack === 'ipv6'
                ? 'bg-[#fffdf9] dark:bg-[#1b2638] text-[#1e3a8a] dark:text-[#8cb4f0] shadow-xs'
                : 'text-[#57534e] dark:text-[#a5b1c4] hover:text-[#1c1917] dark:hover:text-[#ede9e0]'
            }`}
          >
            IPv6 · префиксы и сжатие
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-[#726b64] dark:text-[#78869c]">
          {stack === 'ipv4' ? (
            <>
              <span>32 бита · 4 октета</span>
              <span aria-hidden="true">·</span>
              <span>Шаг сети = 256 − октет маски</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[#1f5135] dark:text-[#8fd1a8]">
                Верно: {v4Score}
              </span>
            </>
          ) : (
            <>
              <span>128 бит · 8 хекстетов</span>
              <span aria-hidden="true">·</span>
              <span>RFC 5952 · /64 · NDP и SLAAC</span>
            </>
          )}
        </div>
      </div>

      {/* ====================================================================
       * STACK 1: IPv4
       * ==================================================================== */}
      {stack === 'ipv4' && (
        <div className="space-y-5">
          {/* Sub-tabs */}
          <div
            role="tablist"
            aria-label="Инструменты IPv4"
            className="flex flex-wrap items-center gap-1.5"
          >
            {(
              [
                ['practice', 'Тренажёр · 9 навыков'],
                ['vlsm', 'Нарезка VLSM · 4 уровня'],
                ['calculator', 'Калькулятор и 32 бита'],
                ['bits', '8 бит октета'],
                ['cheatsheet', 'Таблица CIDR'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={v4Tab === id}
                onClick={() => setV4Tab(id)}
                className={`px-3 py-2 rounded-md border text-xs font-medium whitespace-nowrap transition-colors ${
                  v4Tab === id
                    ? 'bg-[#ecf0fa] dark:bg-[#19263c] border-[#c7d4ec] dark:border-[#2f466b] text-[#1e3a8a] dark:text-[#8cb4f0] font-semibold'
                    : 'bg-[#fffdf9] dark:bg-[#141d2c] border-[#dfd8ca] dark:border-[#253349] text-[#57534e] dark:text-[#a5b1c4] hover:border-[#cdc4b2] dark:hover:border-[#344662] hover:text-[#1c1917] dark:hover:text-[#ede9e0]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* 1V: 4-Level VLSM & Summarization Trainer */}
          {v4Tab === 'vlsm' && (
            <VlsmTrainerPanel
              onSolved={(lvl, taskId) => {
                setV4Score((s) => s + 1);
                recordLessonPracticeSolved();
                recordIpReceipt(`ipv4-vlsm-l${lvl}`, `vlsm-${taskId}`);
              }}
            />
          )}

          {/* 1A: IPv4 Drill Trainer */}
          {v4Tab === 'practice' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left Rail: Skill selector (below question card on mobile) */}
              <aside className="order-2 lg:order-1 lg:col-span-4 rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-4 space-y-4">
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#726b64] dark:text-[#78869c]">
                    1. Маски и границы подсети
                  </p>
                  <div className="grid grid-cols-1 gap-1">
                    {IPV4_PRACTICE_MODES.filter((m) => m.group === 'basics').map((item) => {
                      const active = v4Mode === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => selectV4Mode(item.id)}
                          className={`w-full text-left px-3 py-2 rounded-md border text-xs transition-colors ${
                            active
                              ? 'bg-[#ecf0fa] dark:bg-[#19263c] border-[#c7d4ec] dark:border-[#2f466b] text-[#1e3a8a] dark:text-[#8cb4f0] font-semibold'
                              : 'bg-[#faf8f4] dark:bg-[#0d131d] border-transparent text-[#292524] dark:text-[#dad5cb] hover:border-[#dfd8ca] dark:hover:border-[#253349]'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5 pt-3 border-t border-[#dfd8ca] dark:border-[#253349]">
                  <p className="text-xs font-semibold text-[#726b64] dark:text-[#78869c]">
                    2. Рабочие хосты и доставка
                  </p>
                  <div className="grid grid-cols-1 gap-1">
                    {IPV4_PRACTICE_MODES.filter((m) => m.group === 'hosts').map((item) => {
                      const active = v4Mode === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => selectV4Mode(item.id)}
                          className={`w-full text-left px-3 py-2 rounded-md border text-xs transition-colors ${
                            active
                              ? 'bg-[#ecf0fa] dark:bg-[#19263c] border-[#c7d4ec] dark:border-[#2f466b] text-[#1e3a8a] dark:text-[#8cb4f0] font-semibold'
                              : 'bg-[#faf8f4] dark:bg-[#0d131d] border-transparent text-[#292524] dark:text-[#dad5cb] hover:border-[#dfd8ca] dark:hover:border-[#253349]'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-3 border-t border-[#dfd8ca] dark:border-[#253349] flex items-center justify-between text-xs text-[#57534e] dark:text-[#a5b1c4]">
                  <span>
                    Раунд <strong className="font-mono tabular-nums text-[#1c1917] dark:text-[#ede9e0]">{v4Round}</strong>
                  </span>
                  <span>
                    Верно:{' '}
                    <strong className="font-mono tabular-nums text-[#1f5135] dark:text-[#8fd1a8]">
                      {v4Score}
                    </strong>
                  </span>
                </div>
              </aside>

              {/* Right Stage: Active Question Card (first on mobile) */}
              <div className="order-1 lg:order-2 lg:col-span-8 rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#726b64] dark:text-[#78869c]">
                  <span className="font-mono tabular-nums">
                    Задача {String(v4Round).padStart(2, '0')} · {currentV4ModeLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => setV4ShowHint((h) => !h)}
                    className="text-[#1e3a8a] dark:text-[#8cb4f0] hover:underline font-medium"
                  >
                    {v4ShowHint ? 'Скрыть подсказку' : 'Показать подсказку'}
                  </button>
                </div>

                <h2
                  className="text-xl sm:text-2xl font-semibold text-[#1c1917] dark:text-[#ede9e0] leading-snug"
                  style={{ fontFamily: 'var(--font-serif)', textWrap: 'balance' }}
                >
                  {v4Task.question}
                </h2>

                {v4ShowHint && (
                  <div className="px-4 py-3 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#131b29] text-xs sm:text-sm text-[#57534e] dark:text-[#a5b1c4] leading-relaxed">
                    <strong className="font-semibold text-[#1c1917] dark:text-[#ede9e0]">Подсказка:</strong>{' '}
                    {v4Task.hint}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {v4Task.options.map((opt) => {
                    const isSelected = v4Selected === opt;
                    const isTarget = opt === v4Task.correctAnswer;

                    let stateClass =
                      'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#1c1917] dark:text-[#ede9e0] hover:border-[#cdc4b2] dark:hover:border-[#344662]';
                    if (v4Answered) {
                      if (isTarget) {
                        stateClass =
                          'bg-[#eef5f0] dark:bg-[#13251d] border-[#c6dacb] dark:border-[#264837] text-[#1f5135] dark:text-[#8fd1a8] font-semibold';
                      } else if (isSelected && !isTarget) {
                        stateClass =
                          'bg-[#f8efef] dark:bg-[#2a181a] border-[#e3c8c8] dark:border-[#512c30] text-[#8a2c2c] dark:text-[#e59898]';
                      } else {
                        stateClass =
                          'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#726b64] dark:text-[#78869c] opacity-65';
                      }
                    } else if (isSelected) {
                      stateClass =
                        'bg-[#ecf0fa] dark:bg-[#19263c] border-[#1e3a8a] dark:border-[#8cb4f0] text-[#1e3a8a] dark:text-[#8cb4f0] font-semibold';
                    }

                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={v4Answered}
                        onClick={() => setV4Selected(opt)}
                        className={`px-4 py-3.5 rounded-lg border text-left transition-colors flex items-center justify-between gap-2 min-h-[50px] ${stateClass}`}
                      >
                        <span
                          className={
                            v4Task.isMonoOptions
                              ? 'font-mono tabular-nums text-sm'
                              : 'text-sm leading-snug'
                          }
                        >
                          {opt}
                        </span>
                        {v4Answered && isTarget && (
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#1f5135] dark:text-[#8fd1a8]" />
                        )}
                        {v4Answered && isSelected && !isTarget && (
                          <XCircle className="w-4 h-4 shrink-0 text-[#8a2c2c] dark:text-[#e59898]" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {v4Answered && (
                  <div
                    role="status"
                    className={`p-4 rounded-lg border space-y-1.5 text-sm leading-relaxed ${
                      v4Correct
                        ? 'bg-[#eef5f0] dark:bg-[#13251d] border-[#c6dacb] dark:border-[#264837] text-[#1f5135] dark:text-[#8fd1a8]'
                        : 'bg-[#f8efef] dark:bg-[#2a181a] border-[#e3c8c8] dark:border-[#512c30] text-[#8a2c2c] dark:text-[#e59898]'
                    }`}
                  >
                    <div className="font-semibold">
                      {v4Correct
                        ? 'Верно.'
                        : `Неверно. Правильный ответ: ${v4Task.correctAnswer}`}
                    </div>
                    <p className="text-[#292524] dark:text-[#dad5cb] text-xs sm:text-sm">
                      {v4Task.explanation}
                    </p>
                    {v4Task.stepFormula && (
                      <div className="pt-1 font-mono tabular-nums text-xs text-[#1e3a8a] dark:text-[#8cb4f0]">
                        {v4Task.stepFormula}
                      </div>
                    )}
                  </div>
                )}

                <div className="pt-1 flex items-center justify-between gap-3">
                  <span className="text-xs text-[#726b64] dark:text-[#78869c]">
                    Серии по 5 верных ответов сохраняются в локальные квитанции
                  </span>
                  {!v4Answered ? (
                    <button
                      type="button"
                      disabled={!v4Selected}
                      onClick={handleCheckV4}
                      className="px-5 py-2.5 rounded-md bg-[#1e3a8a] dark:bg-[#2563eb] text-white text-xs sm:text-sm font-medium hover:bg-[#172e6e] dark:hover:bg-[#1d4ed8] disabled:opacity-40 transition-colors whitespace-nowrap"
                    >
                      Проверить ответ
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleNextV4}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-md bg-[#1e3a8a] dark:bg-[#2563eb] text-white text-xs sm:text-sm font-medium hover:bg-[#172e6e] dark:hover:bg-[#1d4ed8] transition-colors whitespace-nowrap"
                    >
                      <span>Следующее задание</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 1B: IPv4 Calculator + 32-Bit Visualizer */}
          {v4Tab === 'calculator' && (
            <div className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2
                    className="text-xl sm:text-2xl font-semibold text-[#1c1917] dark:text-[#ede9e0]"
                    style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
                  >
                    Калькулятор подсетей IPv4 и 32-битная граница
                  </h2>
                  <p className="text-xs sm:text-sm text-[#57534e] dark:text-[#a5b1c4] mt-1">
                    Введите адрес и выберите префикс от /8 до /32 (поддерживаются RFC 3021 /31 и host-маршрут /32).
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {IPV4_CALC_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setCalcIp(p.ip);
                        setCalcPrefix(p.prefix);
                      }}
                      className={`px-2.5 py-1.5 rounded-md border text-xs transition-colors ${
                        calcIp === p.ip && calcPrefix === p.prefix
                          ? 'bg-[#ecf0fa] dark:bg-[#19263c] border-[#c7d4ec] dark:border-[#2f466b] text-[#1e3a8a] dark:text-[#8cb4f0] font-semibold'
                          : 'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#57534e] dark:text-[#a5b1c4] hover:border-[#cdc4b2]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="iplab-v4-ip"
                    className="block text-xs font-semibold text-[#726b64] dark:text-[#78869c] mb-1.5"
                  >
                    IPv4-адрес узла
                  </label>
                  <input
                    id="iplab-v4-ip"
                    type="text"
                    value={calcIp}
                    onChange={(e) => setCalcIp(e.target.value)}
                    placeholder="192.168.10.77"
                    className="w-full px-3.5 py-2.5 rounded-md border border-[#cdc4b2] dark:border-[#344662] bg-[#faf8f4] dark:bg-[#0d131d] font-mono tabular-nums text-base sm:text-sm text-[#1c1917] dark:text-[#ede9e0] focus:outline-none focus:border-[#1e3a8a] dark:focus:border-[#8cb4f0]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label
                      htmlFor="iplab-v4-prefix"
                      className="font-semibold text-[#726b64] dark:text-[#78869c]"
                    >
                      Префикс маски
                    </label>
                    <span className="font-mono tabular-nums font-semibold text-[#1e3a8a] dark:text-[#8cb4f0]">
                      /{calcPrefix} · {maskText(calcPrefix)}
                    </span>
                  </div>
                  <input
                    id="iplab-v4-prefix"
                    type="range"
                    min={8}
                    max={32}
                    value={calcPrefix}
                    onChange={(e) => setCalcPrefix(Number(e.target.value))}
                    className="w-full h-2 rounded-lg appearance-none cursor-pointer bg-[#dfd8ca] dark:bg-[#253349] accent-[#1e3a8a] dark:accent-[#8cb4f0] mt-2"
                  />
                  <div className="flex justify-between font-mono text-[11px] text-[#726b64] dark:text-[#78869c] mt-1.5">
                    <span>/8</span>
                    <span>/16</span>
                    <span>/24</span>
                    <span>/30</span>
                    <span>/32</span>
                  </div>
                </div>
              </div>

              {!calcResult ? (
                <div
                  role="status"
                  className="p-4 rounded-lg border border-[#e3c8c8] dark:border-[#512c30] bg-[#f8efef] dark:bg-[#2a181a] text-sm text-[#8a2c2c] dark:text-[#e59898]"
                >
                  Введите корректный IPv4-адрес из четырёх чисел от 0 до 255 (например,{' '}
                  <code className="font-mono">192.168.10.77</code>).
                </div>
              ) : (
                <>
                  {/* 6-cell editorial metric grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d]">
                      <div className="text-xs text-[#726b64] dark:text-[#78869c]">Адрес сети</div>
                      <div className="font-mono tabular-nums text-base font-semibold text-[#1e3a8a] dark:text-[#8cb4f0] mt-0.5 whitespace-nowrap">
                        {calcResult.network}/{calcResult.prefix}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d]">
                      <div className="text-xs text-[#726b64] dark:text-[#78869c]">
                        {calcResult.isRfc3021
                          ? 'Второй адрес стыка (нет broadcast)'
                          : calcResult.isHostRoute
                          ? 'Одиночный хост (нет broadcast)'
                          : 'Broadcast подсети'}
                      </div>
                      <div className="font-mono tabular-nums text-base font-semibold text-[#1c1917] dark:text-[#ede9e0] mt-0.5 whitespace-nowrap">
                        {calcResult.broadcast}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d]">
                      <div className="text-xs text-[#726b64] dark:text-[#78869c]">Диапазон рабочих хостов</div>
                      <div className="font-mono tabular-nums text-sm font-semibold text-[#1f5135] dark:text-[#8fd1a8] mt-1 whitespace-nowrap">
                        {calcResult.first} — {calcResult.last}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d]">
                      <div className="text-xs text-[#726b64] dark:text-[#78869c]">Маска и шаг блока</div>
                      <div className="font-mono tabular-nums text-sm font-semibold text-[#1c1917] dark:text-[#ede9e0] mt-1 whitespace-nowrap">
                        {calcResult.mask}
                      </div>
                      <div className="text-xs text-[#57534e] dark:text-[#a5b1c4] mt-0.5">
                        Шаг {calcResult.stepSize} в {calcResult.stepOctet}-м октете
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d]">
                      <div className="text-xs text-[#726b64] dark:text-[#78869c]">Адресов всего / рабочих</div>
                      <div className="font-mono tabular-nums text-base font-semibold text-[#1c1917] dark:text-[#ede9e0] mt-0.5">
                        {calcResult.total.toLocaleString('ru-RU')} / {calcResult.usable.toLocaleString('ru-RU')}
                      </div>
                      {calcResult.isRfc3021 && (
                        <div className="text-xs text-[#1e3a8a] dark:text-[#8cb4f0] mt-0.5">
                          RFC 3021: оба адреса рабочие на P2P-линке
                        </div>
                      )}
                    </div>

                    <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d]">
                      <div className="text-xs text-[#726b64] dark:text-[#78869c]">Обратная маска (Wildcard)</div>
                      <div className="font-mono tabular-nums text-sm font-semibold text-[#1c1917] dark:text-[#ede9e0] mt-1 whitespace-nowrap">
                        {calcResult.wildcard}
                      </div>
                      <div className="text-xs text-[#57534e] dark:text-[#a5b1c4] mt-0.5">
                        Для ACL и OSPF <span className="font-mono">network</span>
                      </div>
                    </div>
                  </div>

                  {/* 32-bit visual bar */}
                  <div className="p-4 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#101723] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534e] dark:text-[#a5b1c4]">
                      <span className="font-semibold text-[#1c1917] dark:text-[#ede9e0]">
                        32 бита адреса · граница сети и хоста (/{calcResult.prefix})
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="text-[#1e3a8a] dark:text-[#8cb4f0] font-medium">
                          Сетевая часть: {calcResult.prefix} бит
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Хостовая часть: {32 - calcResult.prefix} бит</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                      {[0, 1, 2, 3].map((octIdx) => {
                        const startBit = octIdx * 8;
                        const slice = calcResult.ipBits.slice(startBit, startBit + 8);
                        const decVal = parseInt(slice, 2);
                        return (
                          <div
                            key={octIdx}
                            className="p-2.5 rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c]"
                          >
                            <div className="flex items-center justify-between text-[11px] text-[#726b64] dark:text-[#78869c] mb-1.5">
                              <span>Октет {octIdx + 1}</span>
                              <span className="font-mono tabular-nums font-semibold text-[#1c1917] dark:text-[#ede9e0]">
                                {decVal}
                              </span>
                            </div>
                            <div className="grid grid-cols-8 gap-0.5 font-mono text-xs text-center">
                              {slice.split('').map((bit, bIdx) => {
                                const globalBit = startBit + bIdx;
                                const isNet = globalBit < calcResult.prefix;
                                return (
                                  <span
                                    key={bIdx}
                                    className={`py-1 rounded-[3px] tabular-nums ${
                                      isNet
                                        ? 'bg-[#ecf0fa] dark:bg-[#19263c] text-[#1e3a8a] dark:text-[#8cb4f0] font-semibold'
                                        : 'bg-[#f1ece3] dark:bg-[#1b2535] text-[#57534e] dark:text-[#a5b1c4]'
                                    }`}
                                  >
                                    {bit}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* 1C: 8 Bits of an Octet */}
          {v4Tab === 'bits' && (
            <div className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 sm:p-6 space-y-5">
              <div>
                <h2
                  className="text-xl sm:text-2xl font-semibold text-[#1c1917] dark:text-[#ede9e0]"
                  style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
                >
                  8 битов рабочего октета: 128, 64, 32, 16, 8, 4, 2, 1
                </h2>
                <p className="text-xs sm:text-sm text-[#57534e] dark:text-[#a5b1c4] mt-1 max-w-2xl">
                  В маске IPv4 единицы всегда идут сплошным рядом слева направо — перед{' '}
                  <code className="font-mono bg-[#f1ece2] dark:bg-[#101723] px-1 rounded">1</code> не может
                  стоять <code className="font-mono bg-[#f1ece2] dark:bg-[#101723] px-1 rounded">0</code>.
                  Клик по любому биту автоматически заполняет все позиции левее.
                </p>
              </div>

              <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 max-w-2xl">
                {bits.map((b, idx) => (
                  <div key={idx} className="flex flex-col items-center gap-1.5">
                    <span className="font-mono tabular-nums text-xs text-[#726b64] dark:text-[#78869c]">
                      {BIT_WEIGHTS[idx]}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleOctetBit(idx)}
                      aria-pressed={b === 1}
                      className={`w-full aspect-square rounded-lg border font-mono text-lg font-semibold transition-colors ${
                        b === 1
                          ? 'bg-[#ecf0fa] dark:bg-[#19263c] border-[#1e3a8a] dark:border-[#8cb4f0] text-[#1e3a8a] dark:text-[#8cb4f0]'
                          : 'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#726b64] dark:text-[#78869c] hover:border-[#cdc4b2] dark:hover:border-[#344662]'
                      }`}
                    >
                      {b}
                    </button>
                    <span className="font-mono text-[11px] text-[#726b64] dark:text-[#78869c]">
                      2^{7 - idx}
                    </span>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl">
                <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d]">
                  <div className="text-xs text-[#726b64] dark:text-[#78869c]">Двоичный октет</div>
                  <div className="font-mono tabular-nums text-base font-semibold text-[#1e3a8a] dark:text-[#8cb4f0] mt-0.5 tracking-wider">
                    {bits.join('')}
                  </div>
                  <div className="text-xs text-[#57534e] dark:text-[#a5b1c4] mt-0.5">
                    {octetOnes} из 8 бит · префикс /{24 + octetOnes} (в 4-м октете)
                  </div>
                </div>

                <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d]">
                  <div className="text-xs text-[#726b64] dark:text-[#78869c]">Значение маски</div>
                  <div className="font-mono tabular-nums text-2xl font-semibold text-[#1c1917] dark:text-[#ede9e0] mt-0.5">
                    {octetDecimal}
                  </div>
                </div>

                <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d]">
                  <div className="text-xs text-[#726b64] dark:text-[#78869c]">Шаг подсети</div>
                  <div className="font-mono tabular-nums text-2xl font-semibold text-[#1f5135] dark:text-[#8fd1a8] mt-0.5">
                    {octetStep}
                  </div>
                  <div className="font-mono text-xs text-[#57534e] dark:text-[#a5b1c4] mt-0.5">
                    256 − {octetDecimal}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#dfd8ca] dark:border-[#253349] flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-[#726b64] dark:text-[#78869c] mr-1">
                  Допустимые значения октета маски:
                </span>
                {QUICK_OCTET_MASKS.map((item) => (
                  <button
                    key={item.val}
                    type="button"
                    onClick={() => setOctetOnes(item.count)}
                    className={`px-2.5 py-1 rounded-md border font-mono tabular-nums text-xs transition-colors ${
                      octetDecimal === item.val
                        ? 'bg-[#ecf0fa] dark:bg-[#19263c] border-[#c7d4ec] dark:border-[#2f466b] text-[#1e3a8a] dark:text-[#8cb4f0] font-semibold'
                        : 'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#57534e] dark:text-[#a5b1c4] hover:border-[#cdc4b2]'
                    }`}
                  >
                    {item.val}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 1D: CIDR Cheatsheet Table */}
          {v4Tab === 'cheatsheet' && (
            <div className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 sm:p-6 space-y-4">
              <div>
                <h2
                  className="text-xl sm:text-2xl font-semibold text-[#1c1917] dark:text-[#ede9e0]"
                  style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
                >
                  Справочная таблица префиксов CIDR (/16–/32)
                </h2>
                <p className="text-xs sm:text-sm text-[#57534e] dark:text-[#a5b1c4] mt-1">
                  Нажмите на любую строку, чтобы сразу разобрать этот префикс в калькуляторе.
                </p>
              </div>

              <div className="overflow-x-auto rounded-lg border border-[#dfd8ca] dark:border-[#253349]">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#131b29] text-[#57534e] dark:text-[#a5b1c4]">
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">CIDR</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Маска</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Рабочий октет и шаг</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-right">Адресов</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-right">Рабочих</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#dfd8ca] dark:divide-[#253349]">
                    {CIDR_TABLE_PREFIXES.map((p) => {
                      const step = interestingOctet(p);
                      const total = Math.pow(2, 32 - p);
                      const usable = p === 32 ? 1 : p === 31 ? 2 : total - 2;
                      return (
                        <tr
                          key={p}
                          onClick={() => {
                            setCalcPrefix(p);
                            setV4Tab('calculator');
                          }}
                          className="cursor-pointer hover:bg-[#f4f0e7]/70 dark:hover:bg-[#1b2638]/60 transition-colors text-[#292524] dark:text-[#dad5cb]"
                        >
                          <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-[#1e3a8a] dark:text-[#8cb4f0] whitespace-nowrap">
                            /{p}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                            {maskText(p)}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            Шаг <span className="font-mono tabular-nums font-semibold">{step.step}</span> в{' '}
                            {step.octet}-м октете
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                            {total.toLocaleString('ru-RU')}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-[#1f5135] dark:text-[#8fd1a8] text-right whitespace-nowrap">
                            {usable.toLocaleString('ru-RU')}
                            {p === 31 ? ' (RFC 3021)' : ''}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
       * STACK 2: IPv6
       * ==================================================================== */}
      {stack === 'ipv6' && (
        <div className="space-y-5">
          {/* Sub-tabs */}
          <div
            role="tablist"
            aria-label="Инструменты IPv6"
            className="flex flex-wrap items-center gap-1.5"
          >
            {(
              [
                ['practice', 'Тренажёр · 5 навыков'],
                ['inspector', 'Разбор адреса IPv6'],
                ['guide', 'Шпаргалка IPv6'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={v6Tab === id}
                onClick={() => setV6Tab(id)}
                className={`px-3 py-2 rounded-md border text-xs font-medium whitespace-nowrap transition-colors ${
                  v6Tab === id
                    ? 'bg-[#ecf0fa] dark:bg-[#19263c] border-[#c7d4ec] dark:border-[#2f466b] text-[#1e3a8a] dark:text-[#8cb4f0] font-semibold'
                    : 'bg-[#fffdf9] dark:bg-[#141d2c] border-[#dfd8ca] dark:border-[#253349] text-[#57534e] dark:text-[#a5b1c4] hover:border-[#cdc4b2] dark:hover:border-[#344662] hover:text-[#1c1917] dark:hover:text-[#ede9e0]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* 2A: IPv6 Drill Trainer */}
          {v6Tab === 'practice' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <aside className="order-2 lg:order-1 lg:col-span-4 rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-4 space-y-3">
                <p className="text-xs font-semibold text-[#726b64] dark:text-[#78869c]">
                  Режимы тренировки · серия 10 заданий
                </p>
                <div className="grid grid-cols-1 gap-1">
                  {IPV6_PRACTICE_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => startV6Mode(m.id)}
                      className={`w-full text-left px-3 py-2 rounded-md border text-xs transition-colors ${
                        v6Mode === m.id
                          ? 'bg-[#ecf0fa] dark:bg-[#19263c] border-[#c7d4ec] dark:border-[#2f466b] text-[#1e3a8a] dark:text-[#8cb4f0] font-semibold'
                          : 'bg-[#faf8f4] dark:bg-[#0d131d] border-transparent text-[#292524] dark:text-[#dad5cb] hover:border-[#dfd8ca] dark:hover:border-[#253349]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div className="pt-3 border-t border-[#dfd8ca] dark:border-[#253349] space-y-2">
                  <div className="flex items-center justify-between text-xs text-[#57534e] dark:text-[#a5b1c4]">
                    <span>
                      {v6Done
                        ? 'Подход завершён'
                        : `Задание ${v6Index + 1} из ${IPV6_SERIES_TOTAL}`}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[#1f5135] dark:text-[#8fd1a8]">
                      {v6CorrectCount} верно
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#dfd8ca] dark:bg-[#253349] overflow-hidden">
                    <div
                      className="h-full bg-[#1e3a8a] dark:bg-[#8cb4f0] transition-all duration-200"
                      style={{ width: `${v6Progress}%` }}
                    />
                  </div>
                </div>
              </aside>

              <div className="order-1 lg:order-2 lg:col-span-8 rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 sm:p-6 space-y-5">
                {v6Done ? (
                  <div className="space-y-4">
                    <div className="text-xs font-mono text-[#726b64] dark:text-[#78869c]">
                      Итог серии · {IPV6_PRACTICE_MODES.find((m) => m.id === v6Mode)?.label}
                    </div>
                    <h2
                      className="text-2xl font-semibold text-[#1c1917] dark:text-[#ede9e0]"
                      style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
                    >
                      {v6CorrectCount} из {IPV6_SERIES_TOTAL} верных ответов
                    </h2>
                    <p className="text-sm text-[#57534e] dark:text-[#a5b1c4] max-w-xl">
                      {v6CorrectCount >= 8
                        ? 'Отличный результат: основные конструкции IPv6 читаются уверенно.'
                        : v6CorrectCount >= 7
                        ? 'Хороший темп. Загляните в шпаргалку по RFC 5952 и закрепите граничные случаи.'
                        : 'Откройте вкладку «Разбор адреса IPv6» — проверьте сжатие :: и структуру /64, затем повторите серию.'}
                    </p>
                    {v6ReceiptSaved !== null && (
                      <p role="status" className="text-sm text-[#57534e] dark:text-[#a5b1c4]">
                        {v6ReceiptSaved ? 'Локальная квитанция сохранена.' : 'Не удалось сохранить локальную квитанцию.'}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => startV6Mode(v6Mode)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md bg-[#1e3a8a] dark:bg-[#2563eb] text-white text-xs sm:text-sm font-medium hover:bg-[#172e6e] transition-colors"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Ещё 10 заданий
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="text-xs font-mono tabular-nums text-[#726b64] dark:text-[#78869c]">
                      Задание {String(v6Index + 1).padStart(2, '0')} / {IPV6_SERIES_TOTAL} ·{' '}
                      {IPV6_PRACTICE_MODES.find((m) => m.id === v6Mode)?.label}
                    </div>

                    <h2
                      className="text-lg sm:text-xl font-semibold text-[#1c1917] dark:text-[#ede9e0] leading-relaxed break-words"
                      style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
                    >
                      {v6Task.question}
                    </h2>

                    {v6Task.input ? (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="iplab-v6-answer"
                          className="block text-xs font-medium text-[#726b64] dark:text-[#78869c]"
                        >
                          Ваш ответ (ввод и Enter для проверки)
                        </label>
                        <input
                          id="iplab-v6-answer"
                          type="text"
                          value={v6Input}
                          onChange={(e) => setV6Input(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              if (!v6Checked) handleCheckV6();
                              else handleNextV6();
                            }
                          }}
                          disabled={v6Checked}
                          placeholder={
                            v6Mode === 'prefix'
                              ? 'Например, 2001:db8:1234:5678::/64'
                              : v6Mode === 'expand'
                              ? '8 групп по 4 hex-цифры через :'
                              : 'Например, 2001:db8::42'
                          }
                          className="w-full px-3.5 py-2.5 rounded-md border border-[#cdc4b2] dark:border-[#344662] bg-[#faf8f4] dark:bg-[#0d131d] font-mono text-base sm:text-sm text-[#1c1917] dark:text-[#ede9e0] focus:outline-none focus:border-[#1e3a8a] dark:focus:border-[#8cb4f0]"
                        />
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-2">
                        {v6Task.options?.map((opt) => {
                          const isSelected = v6Picked === opt;
                          const isTarget = opt === v6Task.answer;
                          let cls =
                            'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#1c1917] dark:text-[#ede9e0] hover:border-[#cdc4b2] dark:hover:border-[#344662]';
                          if (v6Checked) {
                            if (isTarget) {
                              cls =
                                'bg-[#eef5f0] dark:bg-[#13251d] border-[#c6dacb] dark:border-[#264837] text-[#1f5135] dark:text-[#8fd1a8] font-semibold';
                            } else if (isSelected && !isTarget) {
                              cls =
                                'bg-[#f8efef] dark:bg-[#2a181a] border-[#e3c8c8] dark:border-[#512c30] text-[#8a2c2c] dark:text-[#e59898]';
                            } else {
                              cls =
                                'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#726b64] opacity-65';
                            }
                          } else if (isSelected) {
                            cls =
                              'bg-[#ecf0fa] dark:bg-[#19263c] border-[#1e3a8a] dark:border-[#8cb4f0] text-[#1e3a8a] dark:text-[#8cb4f0] font-semibold';
                          }
                          return (
                            <button
                              key={opt}
                              type="button"
                              disabled={v6Checked}
                              onClick={() => setV6Picked(opt)}
                              className={`px-4 py-3 rounded-lg border text-left text-sm flex items-center justify-between gap-2 transition-colors ${cls}`}
                            >
                              <span>{opt}</span>
                              {v6Checked && isTarget && (
                                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#1f5135] dark:text-[#8fd1a8]" />
                              )}
                              {v6Checked && isSelected && !isTarget && (
                                <XCircle className="w-4 h-4 shrink-0 text-[#8a2c2c] dark:text-[#e59898]" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {v6Checked && (
                      <div
                        role="status"
                        className={`p-4 rounded-lg border space-y-1.5 text-sm leading-relaxed ${
                          v6Ok
                            ? 'bg-[#eef5f0] dark:bg-[#13251d] border-[#c6dacb] dark:border-[#264837] text-[#1f5135] dark:text-[#8fd1a8]'
                            : 'bg-[#f8efef] dark:bg-[#2a181a] border-[#e3c8c8] dark:border-[#512c30] text-[#8a2c2c] dark:text-[#e59898]'
                        }`}
                      >
                        <div className="font-semibold">
                          {v6Ok ? 'Верно.' : 'Не совсем.'}
                        </div>
                        {!v6Ok && (
                          <div className="text-xs font-mono break-all text-[#1c1917] dark:text-[#ede9e0]">
                            Эталон: {v6Task.answer}
                          </div>
                        )}
                        <p className="text-xs sm:text-sm text-[#292524] dark:text-[#dad5cb]">
                          {v6Task.explanation}
                        </p>
                      </div>
                    )}

                    <div className="pt-1 flex justify-end">
                      {!v6Checked ? (
                        <button
                          type="button"
                          disabled={v6Task.input ? !v6Input.trim() : !v6Picked}
                          onClick={handleCheckV6}
                          className="px-5 py-2.5 rounded-md bg-[#1e3a8a] dark:bg-[#2563eb] text-white text-xs sm:text-sm font-medium hover:bg-[#172e6e] disabled:opacity-40 transition-colors"
                        >
                          Проверить
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleNextV6}
                          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-md bg-[#1e3a8a] dark:bg-[#2563eb] text-white text-xs sm:text-sm font-medium hover:bg-[#172e6e] transition-colors"
                        >
                          <span>{v6Index + 1 >= IPV6_SERIES_TOTAL ? 'Завершить серию' : 'Дальше'}</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* 2B: Interactive IPv6 Address Inspector */}
          {v6Tab === 'inspector' && (
            <div className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2
                    className="text-xl sm:text-2xl font-semibold text-[#1c1917] dark:text-[#ede9e0]"
                    style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
                  >
                    Разбор адреса IPv6: 8 хекстетов, RFC 5952 и /64
                  </h2>
                  <p className="text-xs sm:text-sm text-[#57534e] dark:text-[#a5b1c4] mt-1">
                    Введите любой сокращённый или полный адрес — инструмент разложит его на 128 бит, сожмёт по RFC 5952 и определит область действия.
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {IPV6_INSPECT_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setV6InspectInput(p.value)}
                      className={`px-2.5 py-1.5 rounded-md border text-xs transition-colors ${
                        v6InspectInput.trim().toLowerCase() === p.value.toLowerCase()
                          ? 'bg-[#ecf0fa] dark:bg-[#19263c] border-[#c7d4ec] dark:border-[#2f466b] text-[#1e3a8a] dark:text-[#8cb4f0] font-semibold'
                          : 'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#57534e] dark:text-[#a5b1c4] hover:border-[#cdc4b2]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="iplab-v6-inspect"
                  className="block text-xs font-semibold text-[#726b64] dark:text-[#78869c] mb-1.5"
                >
                  IPv6-адрес для разбора
                </label>
                <input
                  id="iplab-v6-inspect"
                  type="text"
                  value={v6InspectInput}
                  onChange={(e) => setV6InspectInput(e.target.value)}
                  placeholder="2001:db8::42"
                  className="w-full px-3.5 py-2.5 rounded-md border border-[#cdc4b2] dark:border-[#344662] bg-[#faf8f4] dark:bg-[#0d131d] font-mono text-base sm:text-sm text-[#1c1917] dark:text-[#ede9e0] focus:outline-none focus:border-[#1e3a8a] dark:focus:border-[#8cb4f0]"
                />
              </div>

              {!v6Inspection.valid ? (
                <div
                  role="status"
                  className="p-4 rounded-lg border border-[#e3c8c8] dark:border-[#512c30] bg-[#f8efef] dark:bg-[#2a181a] text-sm text-[#8a2c2c] dark:text-[#e59898]"
                >
                  {v6Inspection.error}
                </div>
              ) : (
                <>
                  {/* 8 hextets visual strip */}
                  <div className="p-4 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#101723] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534e] dark:text-[#a5b1c4]">
                      <span className="font-semibold text-[#1c1917] dark:text-[#ede9e0]">
                        8 групп по 16 бит (128 бит)
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="text-[#1e3a8a] dark:text-[#8cb4f0] font-medium">
                          Группы 1–4: префикс сети (/64)
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Группы 5–8: Interface ID (64 бита)</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                      {v6Inspection.hextets.map((hex, idx) => {
                        const isNet = idx < 4;
                        return (
                          <div
                            key={idx}
                            className={`p-2 rounded-md border text-center ${
                              isNet
                                ? 'bg-[#ecf0fa] dark:bg-[#19263c] border-[#c7d4ec] dark:border-[#2f466b]'
                                : 'bg-[#fffdf9] dark:bg-[#141d2c] border-[#dfd8ca] dark:border-[#253349]'
                            }`}
                          >
                            <div className="text-[10px] font-mono text-[#726b64] dark:text-[#78869c]">
                              #{idx + 1}
                            </div>
                            <div
                              className={`font-mono tabular-nums text-xs sm:text-sm font-semibold mt-0.5 ${
                                isNet
                                  ? 'text-[#1e3a8a] dark:text-[#8cb4f0]'
                                  : 'text-[#1c1917] dark:text-[#ede9e0]'
                              }`}
                            >
                              {hex}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Key decoded forms */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d]">
                      <div className="text-xs text-[#726b64] dark:text-[#78869c]">
                        Каноническая форма (RFC 5952)
                      </div>
                      <div className="font-mono text-sm sm:text-base font-semibold text-[#1e3a8a] dark:text-[#8cb4f0] mt-1 break-all">
                        {v6Inspection.compressed}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d]">
                      <div className="text-xs text-[#726b64] dark:text-[#78869c]">Сетевой префикс /64</div>
                      <div className="font-mono text-sm sm:text-base font-semibold text-[#1f5135] dark:text-[#8fd1a8] mt-1 break-all">
                        {v6Inspection.prefix64}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] md:col-span-2">
                      <div className="text-xs text-[#726b64] dark:text-[#78869c]">Полная форма (8 × 4 hex)</div>
                      <div className="font-mono text-xs sm:text-sm text-[#1c1917] dark:text-[#ede9e0] mt-1 break-all">
                        {v6Inspection.expanded}
                      </div>
                    </div>

                    <div className="p-4 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#131b29] md:col-span-2 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <strong className="font-semibold text-[#1c1917] dark:text-[#ede9e0]">
                          {v6Inspection.typeName}
                        </strong>
                        <span aria-hidden="true" className="text-[#726b64]">
                          ·
                        </span>
                        <span className="font-mono text-xs text-[#1e3a8a] dark:text-[#8cb4f0]">
                          {v6Inspection.typeRange}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-[#57534e] dark:text-[#a5b1c4] leading-relaxed">
                        {v6Inspection.typeNote}
                      </p>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* 2C: Concise IPv6 Editorial Guide */}
          {v6Tab === 'guide' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <section className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 space-y-2.5">
                <div className="font-mono text-xs text-[#726b64] dark:text-[#78869c]">01</div>
                <h3
                  className="text-lg font-semibold text-[#1c1917] dark:text-[#ede9e0]"
                  style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
                >
                  Структура /64 и 128 бит
                </h3>
                <p className="text-sm text-[#292524] dark:text-[#dad5cb] leading-relaxed">
                  IPv6 состоит из 8 групп по 16 бит (1 hex-цифра = 4 бита). В стандартной локальной сети{' '}
                  <code className="font-mono bg-[#f1ece2] dark:bg-[#101723] px-1 rounded">/64</code> первые 4
                  группы задают префикс сети, а последние 4 — идентификатор интерфейса. На P2P-стыках между
                  маршрутизаторами часто используют{' '}
                  <code className="font-mono bg-[#f1ece2] dark:bg-[#101723] px-1 rounded">/127</code>.
                </p>
              </section>

              <section className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 space-y-2.5">
                <div className="font-mono text-xs text-[#726b64] dark:text-[#78869c]">02</div>
                <h3
                  className="text-lg font-semibold text-[#1c1917] dark:text-[#ede9e0]"
                  style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
                >
                  Правила сокращения (RFC 5952)
                </h3>
                <p className="text-sm text-[#292524] dark:text-[#dad5cb] leading-relaxed">
                  Убирайте ведущие нули внутри каждой группы. Самую длинную серию из двух и более нулевых групп
                  заменяйте на <code className="font-mono bg-[#f1ece2] dark:bg-[#101723] px-1 rounded">::</code>{' '}
                  (только один раз в адресе). При равной длине цепочек сжимается первая слева; одиночный ноль
                  остаётся <code className="font-mono bg-[#f1ece2] dark:bg-[#101723] px-1 rounded">0</code>.
                </p>
              </section>

              <section className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 space-y-2.5">
                <div className="font-mono text-xs text-[#726b64] dark:text-[#78869c]">03</div>
                <h3
                  className="text-lg font-semibold text-[#1c1917] dark:text-[#ede9e0]"
                  style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
                >
                  Основные типы адресов
                </h3>
                <div className="divide-y divide-[#dfd8ca] dark:divide-[#253349] text-xs sm:text-sm">
                  {(
                    [
                      ['2000::/3', 'Global Unicast (2001:db8::/32 — документация)'],
                      ['fe80::/10', 'Link-Local · только внутри одного канала L2'],
                      ['fc00::/7', 'Unique Local · внутренние сети (обычно fd00::/8)'],
                      ['ff00::/8', 'Multicast · заменяет broadcast (ff02::1 — все узлы)'],
                      ['::1', 'Loopback · аналог 127.0.0.1'],
                    ] as const
                  ).map(([range, desc]) => (
                    <div key={range} className="py-2 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3">
                      <span className="font-mono font-semibold text-[#1e3a8a] dark:text-[#8cb4f0] shrink-0 w-24">
                        {range}
                      </span>
                      <span className="text-[#57534e] dark:text-[#a5b1c4]">{desc}</span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 space-y-2.5">
                <div className="font-mono text-xs text-[#726b64] dark:text-[#78869c]">04</div>
                <h3
                  className="text-lg font-semibold text-[#1c1917] dark:text-[#ede9e0]"
                  style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
                >
                  NDP, Router Advertisement и SLAAC
                </h3>
                <ol className="space-y-2 text-xs sm:text-sm text-[#292524] dark:text-[#dad5cb]">
                  <li>
                    <span className="font-mono text-[#1e3a8a] dark:text-[#8cb4f0] mr-2">01</span>
                    <strong>Link-Local:</strong> интерфейс сразу формирует адрес из{' '}
                    <span className="font-mono">fe80::/10</span>.
                  </li>
                  <li>
                    <span className="font-mono text-[#1e3a8a] dark:text-[#8cb4f0] mr-2">02</span>
                    <strong>Router Advertisement (RA):</strong> маршрутизатор объявляет префикс{' '}
                    <span className="font-mono">/64</span> и шлюз.
                  </li>
                  <li>
                    <span className="font-mono text-[#1e3a8a] dark:text-[#8cb4f0] mr-2">03</span>
                    <strong>SLAAC + DAD:</strong> хост собирает глобальный адрес и проверяет его уникальность на канале.
                  </li>
                  <li>
                    <span className="font-mono text-[#1e3a8a] dark:text-[#8cb4f0] mr-2">04</span>
                    <strong>NDP (NS/NA):</strong> поверх ICMPv6 находит MAC-адреса соседей вместо ARP.
                  </li>
                </ol>
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
