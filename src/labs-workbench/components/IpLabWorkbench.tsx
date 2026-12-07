import React, { useEffect, useMemo, useState } from 'react';
import { VlsmTrainerPanel } from './VlsmTrainerPanel';
import { WildcardAclPanel } from './WildcardAclPanel';
import { LpmTrainerPanel } from './LpmTrainerPanel';
import { Ipv6ToolsPanel } from './Ipv6ToolsPanel';
import { ArrowRight, Check, CheckCircle2, Copy, RotateCcw, XCircle } from 'lucide-react';
import {
  checkIpv4ManualAnswer,
  generateIpv4Task,
  generateIpv6Series,
  inspectIpv6,
  interestingOctet,
  IPV4_PRACTICE_MODES,
  IPV6_PRACTICE_MODES,
  maskText,
  parseIpv4OrCidr,
  samePrefix64,
  subnetCalc,
  wildcardText,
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
type Ipv4SubTab = 'practice' | 'vlsm' | 'wildcard' | 'lpm' | 'calculator' | 'bits' | 'cheatsheet';
type Ipv6SubTab = 'practice' | 'inspector' | 'tools' | 'guide';

const BIT_WEIGHTS = [128, 64, 32, 16, 8, 4, 2, 1] as const;
const IPV6_SERIES_TOTAL = 10;
const V4_MASTERY_KEY = 'netops_iplab_v4_mastery_v2';
const V6_MASTERY_KEY = 'netops_iplab_v6_mastery_v2';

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
  { label: 'CGNAT /10', ip: '100.77.12.4', prefix: 10 },
  { label: 'RFC 1918 /12', ip: '172.20.14.9', prefix: 12 },
  { label: 'Офис /24', ip: '192.168.10.45', prefix: 24 },
  { label: 'Отдел /26', ip: '10.20.4.77', prefix: 26 },
  { label: 'Стык P2P /30', ip: '172.16.1.6', prefix: 30 },
  { label: 'RFC 3021 /31', ip: '10.255.0.1', prefix: 31 },
] as const;

const IPV6_INSPECT_PRESETS = [
  { label: 'Документация /64', value: '2001:0db8:0000:0000:0000:0000:0000:0042/64', prefix: 64 },
  { label: 'Филиал /56', value: '2001:db8:abcd:0120::15/56', prefix: 56 },
  { label: 'P2P RFC 6164 /127', value: '2001:db8:ffff::1/127', prefix: 127 },
  { label: 'Link-Local', value: 'fe80:0000:0000:0000:021c:7eff:fe12:3456/64', prefix: 64 },
  { label: 'Unique Local (ULA)', value: 'fd12:3456:789a:0010::ab/48', prefix: 48 },
  { label: 'Loopback /128', value: '::1/128', prefix: 128 },
] as const;

const IPV6_PREFIX_CHOICES = [32, 48, 56, 64, 127, 128] as const;

const CIDR_COMMON_PREFIXES = [16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32] as const;
const CIDR_ALL_PREFIXES = [
  8, 9, 10, 11, 12, 13, 14, 15,
  16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32,
] as const;

function readMasteryMap(key: string): Record<string, number> {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) || {};
  } catch {}
  return {};
}

function writeMasteryMap(key: string, map: Record<string, number>) {
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {}
}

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
    return { solved: 0, target: missionTarget, completed: false, updatedAt: '' };
  });

  const [stack, setStack] = useState<StackTab>(() => {
    if (typeof window !== 'undefined') {
      const toolVal = new URLSearchParams(window.location.search).get('tool')?.trim().toLowerCase();
      if (toolVal === 'ipv6' || toolVal === 'eui64' || toolVal === 'ipv6-subnet') return 'ipv6';
    }
    return 'ipv4';
  });

  // IPv4 state
  const [v4Tab, setV4Tab] = useState<Ipv4SubTab>(() => {
    if (lessonReturn?.paragraph === '5.3') return 'vlsm';
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const fromVal = params.get('from')?.trim().toLowerCase();
      const toolVal = params.get('tool')?.trim().toLowerCase();
      if (fromVal === 'net05-5.3' || toolVal === 'vlsm') return 'vlsm';
      if (toolVal === 'wildcard' || toolVal === 'acl') return 'wildcard';
      if (toolVal === 'lpm' || toolVal === 'route') return 'lpm';
      if (toolVal === 'calculator' || toolVal === 'calc') return 'calculator';
      if (toolVal === 'bits') return 'bits';
      if (toolVal === 'cheatsheet' || toolVal === 'cidr') return 'cheatsheet';
    }
    return 'practice';
  });

  const [v4Mode, setV4Mode] = useState<Ipv4PracticeMode>(() => {
    if (lessonReturn?.paragraph === '5.4') return 'special-range';
    if (typeof window !== 'undefined') {
      const fromVal = new URLSearchParams(window.location.search).get('from')?.trim().toLowerCase();
      if (fromVal === 'net05-5.4') return 'special-range';
    }
    return 'network';
  });

  useEffect(() => {
    if (lessonReturn?.paragraph === '5.3') {
      setStack('ipv4');
      setV4Tab('vlsm');
    } else if (lessonReturn?.paragraph === '5.4') {
      setStack('ipv4');
      setV4Tab('practice');
      setV4Mode('special-range');
      setV4Task(generateIpv4Task('special-range'));
    }
  }, [lessonReturn?.paragraph]);

  const [v4ExamInputMode, setV4ExamInputMode] = useState<boolean>(false);
  const [v4Task, setV4Task] = useState<Ipv4Task>(() => generateIpv4Task(v4Mode));
  const [v4Selected, setV4Selected] = useState<string>('');
  const [v4ManualInput, setV4ManualInput] = useState<string>('');
  const [v4Answered, setV4Answered] = useState<boolean>(false);
  const [v4Correct, setV4Correct] = useState<boolean>(false);
  const [v4ShowHint, setV4ShowHint] = useState<boolean>(false);
  const [v4Round, setV4Round] = useState<number>(1);
  const [v4Mastery, setV4Mastery] = useState<Record<string, number>>(() => readMasteryMap(V4_MASTERY_KEY));

  const v4Score = useMemo(
    () => Object.values(v4Mastery).reduce((sum, n) => sum + (Number(n) || 0), 0),
    [v4Mastery]
  );

  // Calculator state (supports IP or IP/CIDR!)
  const [calcIp, setCalcIp] = useState<string>('10.20.4.77');
  const [calcPrefix, setCalcPrefix] = useState<number>(26);
  const [copiedCalcKey, setCopiedCalcKey] = useState<string>('');

  // 8-bit octet lab state (with selectable working octet 2, 3, or 4)
  const [bits, setBits] = useState<number[]>([1, 1, 1, 0, 0, 0, 0, 0]);
  const [workingOctet, setWorkingOctet] = useState<2 | 3 | 4>(4);

  // CIDR cheatsheet range toggle
  const [cidrScope, setCidrScope] = useState<'common' | 'all'>('common');

  // IPv6 state (zero-repeat 10-task series!)
  const [v6Tab, setV6Tab] = useState<Ipv6SubTab>(() => {
    if (typeof window !== 'undefined') {
      const toolVal = new URLSearchParams(window.location.search).get('tool')?.trim().toLowerCase();
      if (toolVal === 'eui64' || toolVal === 'ipv6-subnet') return 'tools';
    }
    return 'practice';
  });
  const [v6Mode, setV6Mode] = useState<Ipv6PracticeMode>('compress');
  const [v6Series, setV6Series] = useState<Ipv6Task[]>(() => generateIpv6Series('compress', IPV6_SERIES_TOTAL));
  const [v6Index, setV6Index] = useState<number>(0);
  const [v6CorrectCount, setV6CorrectCount] = useState<number>(0);
  const [v6Input, setV6Input] = useState<string>('');
  const [v6Picked, setV6Picked] = useState<string>('');
  const [v6Checked, setV6Checked] = useState<boolean>(false);
  const [v6Ok, setV6Ok] = useState<boolean>(false);
  const [v6Done, setV6Done] = useState<boolean>(false);
  const [v6ReceiptSaved, setV6ReceiptSaved] = useState<boolean | null>(null);
  const [v6Mastery, setV6Mastery] = useState<Record<string, number>>(() => readMasteryMap(V6_MASTERY_KEY));

  // IPv6 inspector state (multi-prefix support!)
  const [v6InspectInput, setV6InspectInput] = useState<string>('2001:0db8:0000:0000:0000:0000:0000:0042');
  const [v6InspectPrefix, setV6InspectPrefix] = useState<number>(64);
  const [copiedV6Key, setCopiedV6Key] = useState<string>('');

  const v6Task = v6Series[v6Index] ?? v6Series[0];

  const calcResult = useMemo(() => {
    const parsed = parseIpv4OrCidr(calcIp);
    if (!parsed) return null;
    return subnetCalc(parsed.ip, parsed.prefix ?? calcPrefix);
  }, [calcIp, calcPrefix]);

  const v6Inspection = useMemo(
    () => inspectIpv6(v6InspectInput, v6InspectPrefix),
    [v6InspectInput, v6InspectPrefix]
  );

  const octetDecimal = useMemo(
    () => bits.reduce((acc, b, idx) => acc + (b ? BIT_WEIGHTS[idx] : 0), 0),
    [bits]
  );
  const octetOnes = useMemo(() => bits.filter((b) => b === 1).length, [bits]);
  const octetStep = 256 - octetDecimal;
  const octetWildcardByte = 255 - octetDecimal;
  const octetCidr = (workingOctet - 1) * 8 + octetOnes;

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
  function handleCalcIpChange(val: string) {
    setCalcIp(val);
    const parsed = parseIpv4OrCidr(val);
    if (parsed && parsed.prefix !== null && parsed.prefix >= 8 && parsed.prefix <= 32) {
      setCalcPrefix(parsed.prefix);
    }
  }

  function copyCalcField(key: string, val: string) {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedCalcKey(key);
    setTimeout(() => setCopiedCalcKey((p) => (p === key ? '' : p)), 1300);
  }

  function copyV6Field(key: string, val: string) {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedV6Key(key);
    setTimeout(() => setCopiedV6Key((p) => (p === key ? '' : p)), 1300);
  }

  function selectV4Mode(nextMode: Ipv4PracticeMode) {
    setV4Mode(nextMode);
    setV4Task(generateIpv4Task(nextMode));
    setV4Selected('');
    setV4ManualInput('');
    setV4Answered(false);
    setV4ShowHint(false);
  }

  const useManualForCurrentTask = v4ExamInputMode && v4Task.supportsManualInput;

  function handleCheckV4() {
    if (v4Answered) return;
    let isOk = false;
    if (useManualForCurrentTask) {
      if (!v4ManualInput.trim()) return;
      isOk = checkIpv4ManualAnswer(v4Task, v4ManualInput);
    } else {
      if (!v4Selected) return;
      isOk = v4Selected === v4Task.correctAnswer;
    }

    setV4Correct(isOk);
    setV4Answered(true);
    if (isOk) {
      setV4Mastery((prev) => {
        const next = { ...prev, [v4Mode]: (prev[v4Mode] || 0) + 1 };
        writeMasteryMap(V4_MASTERY_KEY, next);
        return next;
      });
      const nextScore = v4Score + 1;
      recordLessonPracticeSolved();
      if (nextScore > 0 && nextScore % 5 === 0) {
        recordIpReceipt(`ipv4-${v4Mode}`, `ipv4-streak-${nextScore}`);
      }
    }
  }

  function handleNextV4() {
    setV4Round((r) => r + 1);
    setV4Task(generateIpv4Task(v4Mode, v4Task.question));
    setV4Selected('');
    setV4ManualInput('');
    setV4Answered(false);
    setV4ShowHint(false);
  }

  // Keyboard shortcuts for IPv4 practice (1-4 & Enter)
  useEffect(() => {
    if (stack !== 'ipv4' || v4Tab !== 'practice') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!useManualForCurrentTask && !v4Answered) {
        const d = Number(e.key);
        if (d >= 1 && d <= v4Task.options.length) {
          setV4Selected(v4Task.options[d - 1]);
          return;
        }
      }
      if (e.key === 'Enter') {
        if (!v4Answered && ((useManualForCurrentTask && v4ManualInput.trim()) || (!useManualForCurrentTask && v4Selected))) {
          e.preventDefault();
          handleCheckV4();
        } else if (v4Answered) {
          e.preventDefault();
          handleNextV4();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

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
    setV6Series(generateIpv6Series(nextMode, IPV6_SERIES_TOTAL));
    setV6Index(0);
    setV6CorrectCount(0);
    setV6Done(false);
    setV6ReceiptSaved(null);
    setV6Checked(false);
    setV6Input('');
    setV6Picked('');
  }

  function handleCheckV6() {
    if (v6Checked || !v6Task) return;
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
      setV6Mastery((prev) => {
        const next = { ...prev, [v6Mode]: (prev[v6Mode] || 0) + 1 };
        writeMasteryMap(V6_MASTERY_KEY, next);
        return next;
      });
      recordLessonPracticeSolved();
    }
  }

  function handleNextV6() {
    if (v6Index + 1 >= v6Series.length) {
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
  }

  // Keyboard shortcuts for IPv6 MCQ practice (1-5 & Enter)
  useEffect(() => {
    if (stack !== 'ipv6' || v6Tab !== 'practice' || v6Done || !v6Task) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!v6Task.input && !v6Checked && v6Task.options) {
        const d = Number(e.key);
        if (d >= 1 && d <= v6Task.options.length) {
          setV6Picked(v6Task.options[d - 1]);
          return;
        }
      }
      if (e.key === 'Enter') {
        if (!v6Checked && (v6Task.input ? v6Input.trim() : v6Picked)) {
          e.preventDefault();
          handleCheckV6();
        } else if (v6Checked) {
          e.preventDefault();
          handleNextV6();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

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
  const missionRemaining = missionProgress ? Math.max(0, missionProgress.target - missionProgress.solved) : 0;

  const cidrPrefixes = cidrScope === 'all' ? CIDR_ALL_PREFIXES : CIDR_COMMON_PREFIXES;

  return (
    <div className="space-y-5 min-w-0">
      {/* Contextual Lesson Mission Strip */}
      {lessonReturn && missionParagraphId && missionProgress && (
        <div
          data-practice-mission-banner="true"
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
                : `Решите ещё ${formatTasksRemaining(missionRemaining)} в тренажёре IP Lab, чтобы засчитать практику к ${missionParagraphLabel}.`}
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

      {/* Direct Lesson Return Strip for non-goal paragraphs such as § 5.3 / § 5.4 */}
      {lessonReturn && !missionParagraphId && (
        <div
          data-practice-lesson-strip="true"
          className="rounded-[10px] border border-[#c7d4ec] dark:border-[#2f466b] bg-[#fffdf9] dark:bg-[#141d2c] px-3.5 py-2.5 sm:px-5 sm:py-3 flex items-center justify-between gap-3"
        >
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs font-semibold text-[#1e3a8a] dark:text-[#8cb4f0]">
              Практика к {missionParagraphLabel} ·{' '}
              {lessonReturn.paragraph === '5.4' ? 'Спецдиапазоны, Wildcard и LPM' : 'Нарезка VLSM и маршруты'}
            </p>
            <p className="hidden sm:block text-xs text-[#57534e] dark:text-[#a5b1c4]">
              {lessonReturn.paragraph === '5.4'
                ? 'Отработайте границы RFC 1918 / CGNAT / Link-Local, правила Wildcard ACL и выбор маршрута LPM, затем вернитесь к § 5.4.'
                : 'Отработайте подбор масок, обход занятых блоков, мультиоктетный VLSM и суммаризацию, затем вернитесь к § 5.3.'}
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
          className="grid grid-cols-2 w-full sm:w-auto sm:inline-flex items-center gap-1 p-1 rounded-lg bg-[#f2ede3] dark:bg-[#131b29] border border-[#dfd8ca] dark:border-[#253349]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={stack === 'ipv4'}
            onClick={() => setStack('ipv4')}
            className={`px-2.5 sm:px-3.5 py-1.5 rounded-md text-xs font-semibold text-center sm:whitespace-nowrap transition-colors ${
              stack === 'ipv4'
                ? 'bg-[#fffdf9] dark:bg-[#1b2638] text-[#1e3a8a] dark:text-[#8cb4f0] shadow-xs'
                : 'text-[#57534e] dark:text-[#a5b1c4] hover:text-[#1c1917] dark:hover:text-[#ede9e0]'
            }`}
          >
            <span className="sm:hidden">IPv4 · подсети</span>
            <span className="hidden sm:inline">IPv4 · подсети и Wildcard</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={stack === 'ipv6'}
            onClick={() => setStack('ipv6')}
            className={`px-2.5 sm:px-3.5 py-1.5 rounded-md text-xs font-semibold text-center sm:whitespace-nowrap transition-colors ${
              stack === 'ipv6'
                ? 'bg-[#fffdf9] dark:bg-[#1b2638] text-[#1e3a8a] dark:text-[#8cb4f0] shadow-xs'
                : 'text-[#57534e] dark:text-[#a5b1c4] hover:text-[#1c1917] dark:hover:text-[#ede9e0]'
            }`}
          >
            <span className="sm:hidden">IPv6 · префиксы</span>
            <span className="hidden sm:inline">IPv6 · EUI-64 и префиксы</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-[#726b64] dark:text-[#78869c]">
          {stack === 'ipv4' ? (
            <>
              <span>32 бита · 4 октета</span>
              <span aria-hidden="true">·</span>
              <span>Wildcard = 255 − маска</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[#1f5135] dark:text-[#8fd1a8]">
                Освоено ответов: {v4Score}
              </span>
            </>
          ) : (
            <>
              <span>128 бит · 8 хекстетов</span>
              <span aria-hidden="true">·</span>
              <span>RFC 5952 · EUI-64 · /48→/64 · /127</span>
            </>
          )}
        </div>
      </div>

      {/* ====================================================================
       * STACK 1: IPv4
       * ==================================================================== */}
      {stack === 'ipv4' && (
        <div className="space-y-5 min-w-0">
          {/* Sub-tabs (clean wrapping row, mobile-friendly touch height) */}
          <div
            role="tablist"
            aria-label="Инструменты IPv4"
            className="flex flex-wrap items-center gap-1.5"
          >
            {(
              [
                ['practice', 'Тренажёр · 11 навыков'],
                ['vlsm', 'Нарезка VLSM · 4 уровня'],
                ['wildcard', 'Wildcard и ACL'],
                ['lpm', 'Выбор маршрута (LPM)'],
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

          {/* 1A: 11-Skill IPv4 Drill with Exam Mode + Persistent Mastery */}
          {v4Tab === 'practice' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left Rail: 11 Skill Modes */}
              <aside className="order-2 lg:order-1 lg:col-span-4 rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-4 space-y-4">
                {(
                  [
                    ['basics', 'Маски, шаг и границы'],
                    ['hosts', 'Хосты и доставка пакетов'],
                    ['ops', 'Wildcard и спецдиапазоны (§ 5.4)'],
                  ] as const
                ).map(([groupKey, groupTitle]) => (
                  <div key={groupKey}>
                    <div className="text-xs font-semibold text-[#726b64] dark:text-[#78869c] mb-2">
                      {groupTitle}
                    </div>
                    <div className="space-y-1">
                      {IPV4_PRACTICE_MODES.filter((m) => m.group === groupKey).map((item) => {
                        const active = v4Mode === item.id;
                        const count = v4Mastery[item.id] || 0;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => selectV4Mode(item.id)}
                            className={`w-full text-left px-3 py-2 rounded-md border text-xs transition-colors flex items-center justify-between gap-2 ${
                              active
                                ? 'bg-[#ecf0fa] dark:bg-[#19263c] border-[#c7d4ec] dark:border-[#2f466b] text-[#1e3a8a] dark:text-[#8cb4f0] font-semibold'
                                : 'bg-[#faf8f4] dark:bg-[#0d131d] border-transparent text-[#292524] dark:text-[#dad5cb] hover:border-[#dfd8ca] dark:hover:border-[#253349]'
                            }`}
                          >
                            <span className="truncate">{item.label}</span>
                            {count > 0 && (
                              <span className="font-mono tabular-nums text-[11px] text-[#1f5135] dark:text-[#8fd1a8] shrink-0">
                                ✓ {count}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <div className="pt-3 border-t border-[#dfd8ca] dark:border-[#253349] flex items-center justify-between text-xs text-[#57534e] dark:text-[#a5b1c4]">
                  <span>
                    Раунд <strong className="font-mono tabular-nums text-[#1c1917] dark:text-[#ede9e0]">{v4Round}</strong>
                  </span>
                  <span>
                    Всего верно:{' '}
                    <strong className="font-mono tabular-nums text-[#1f5135] dark:text-[#8fd1a8]">{v4Score}</strong>
                  </span>
                </div>
              </aside>

              {/* Right Stage: Active Question Card */}
              <div className="order-1 lg:order-2 lg:col-span-8 rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 sm:p-6 space-y-5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#726b64] dark:text-[#78869c]">
                  <span className="font-mono tabular-nums">
                    Задача {String(v4Round).padStart(2, '0')} · {currentV4ModeLabel}
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    {v4Task.supportsManualInput && (
                      <div
                        role="group"
                        aria-label="Формат ответа"
                        className="grid grid-cols-2 w-full sm:w-auto sm:inline-flex p-0.5 rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#101723]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setV4ExamInputMode(false);
                            setV4Selected('');
                          }}
                          aria-pressed={!v4ExamInputMode}
                          className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                            !v4ExamInputMode
                              ? 'bg-[#fffdf9] dark:bg-[#1b2638] text-[#1e3a8a] dark:text-[#8cb4f0]'
                              : 'text-[#57534e] dark:text-[#a5b1c4]'
                          }`}
                        >
                          4 варианта
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setV4ExamInputMode(true);
                            setV4ManualInput('');
                          }}
                          aria-pressed={v4ExamInputMode}
                          className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                            v4ExamInputMode
                              ? 'bg-[#fffdf9] dark:bg-[#1b2638] text-[#1e3a8a] dark:text-[#8cb4f0]'
                              : 'text-[#57534e] dark:text-[#a5b1c4]'
                          }`}
                        >
                          Экзамен (ввод)
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setV4ShowHint((h) => !h)}
                      className="text-[#1e3a8a] dark:text-[#8cb4f0] hover:underline font-medium"
                    >
                      {v4ShowHint ? 'Скрыть подсказку' : 'Показать подсказку'}
                    </button>
                  </div>
                </div>

                <h2
                  className="text-xl sm:text-2xl font-semibold text-[#1c1917] dark:text-[#ede9e0] leading-snug"
                  style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif", textWrap: 'balance' }}
                >
                  {v4Task.question}
                </h2>

                {v4ShowHint && (
                  <div className="px-4 py-3 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#131b29] text-xs sm:text-sm text-[#57534e] dark:text-[#a5b1c4] leading-relaxed">
                    <strong className="font-semibold text-[#1c1917] dark:text-[#ede9e0]">Подсказка:</strong>{' '}
                    {v4Task.hint}
                  </div>
                )}

                {useManualForCurrentTask ? (
                  <div className="space-y-1.5 max-w-md">
                    <label
                      htmlFor="iplab-v4-manual"
                      className="block text-xs font-medium text-[#726b64] dark:text-[#78869c]"
                    >
                      Введите точный ответ вручную (Enter — проверить / дальше)
                    </label>
                    <input
                      id="iplab-v4-manual"
                      type="text"
                      value={v4ManualInput}
                      disabled={v4Answered}
                      onChange={(e) => setV4ManualInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          if (!v4Answered) handleCheckV4();
                          else handleNextV4();
                        }
                      }}
                      placeholder={v4Task.manualPlaceholder || 'Введите ответ'}
                      className="w-full px-3.5 py-2.5 rounded-md border border-[#cdc4b2] dark:border-[#344662] bg-[#faf8f4] dark:bg-[#0d131d] font-mono tabular-nums text-base sm:text-sm text-[#1c1917] dark:text-[#ede9e0] focus:outline-none focus:border-[#1e3a8a] dark:focus:border-[#8cb4f0]"
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {v4Task.options.map((opt, idx) => {
                      const isSelected = v4Selected === opt;
                      const isTarget = opt === v4Task.correctAnswer;
                      const hasSelection = Boolean(v4Selected);
                      let stateClass =
                        'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#1c1917] dark:text-[#ede9e0] hover:bg-[#f2ece0] dark:hover:bg-[#1b1a18] hover:border-[#c6b69d] dark:hover:border-[#635643]';
                      let railClass = 'bg-transparent';
                      let keycapClass =
                        'border-[#d6cec0] dark:border-[#2c3d57] bg-[#fffdf9] dark:bg-[#141d2c] text-[#726b64] dark:text-[#8a99b0]';
                      if (v4Answered) {
                        if (isTarget) {
                          stateClass =
                            'bg-[#e8f4ec] dark:bg-[#12291f] border-[#2d7a4f] dark:border-[#4ade80] ring-2 ring-[#2d7a4f]/20 dark:ring-[#4ade80]/25 text-[#17422a] dark:text-[#a7f3c4] font-semibold shadow-[0_2px_10px_-3px_rgba(31,81,53,0.18)]';
                          railClass = 'bg-[#1f5135] dark:bg-[#4ade80]';
                          keycapClass =
                            'border-[#1f5135] dark:border-[#4ade80] bg-[#1f5135] dark:bg-[#4ade80] text-[#fffdf9] dark:text-[#081c11] font-bold';
                        } else if (isSelected && !isTarget) {
                          stateClass =
                            'bg-[#f9ebeb] dark:bg-[#2c171a] border-[#b43c3c] dark:border-[#f87171] ring-2 ring-[#b43c3c]/20 dark:ring-[#f87171]/25 text-[#7f2323] dark:text-[#fecaca] font-medium';
                          railClass = 'bg-[#b43c3c] dark:bg-[#f87171]';
                          keycapClass =
                            'border-[#b43c3c] dark:border-[#f87171] bg-[#b43c3c] dark:bg-[#f87171] text-[#fffdf9] dark:text-[#23090a] font-bold';
                        } else {
                          stateClass =
                            'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#726b64] dark:text-[#78869c] opacity-55';
                        }
                      } else if (isSelected) {
                        stateClass =
                          'bg-[#efe7d8] dark:bg-[#2c261d] border-[#8c6d46] dark:border-[#c8a97e] ring-2 ring-[#8c6d46]/25 dark:ring-[#c8a97e]/30 text-[#1c1917] dark:text-[#faf5eb] font-semibold shadow-[0_4px_14px_-4px_rgba(120,90,52,0.22)] dark:shadow-[0_4px_16px_-4px_rgba(200,169,126,0.22)]';
                        railClass = 'bg-[#7c5c36] dark:bg-[#c8a97e]';
                        keycapClass =
                          'border-[#7c5c36] dark:border-[#c8a97e] bg-[#7c5c36] dark:bg-[#c8a97e] text-[#fffdf9] dark:text-[#1a150f] font-bold';
                      } else if (hasSelection) {
                        stateClass += ' opacity-80 hover:opacity-100';
                      }
                      return (
                        <button
                          key={opt}
                          type="button"
                          disabled={v4Answered}
                          aria-pressed={isSelected}
                          onClick={() => setV4Selected(opt)}
                          className={`group relative overflow-hidden pl-4 pr-3.5 py-3.5 rounded-lg border text-left transition-all duration-150 flex items-center justify-between gap-3 min-h-[52px] cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6d46]/50 dark:focus-visible:ring-[#c8a97e]/60 ${stateClass}`}
                        >
                          <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 transition-colors duration-150 ${railClass}`} />
                          <span className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-[5px] border font-mono text-xs flex items-center justify-center shrink-0 transition-colors duration-150 ${keycapClass}`}
                            >
                              {idx + 1}
                            </span>
                            <span
                              className={
                                v4Task.isMonoOptions
                                  ? 'font-mono tabular-nums text-sm break-words'
                                  : 'text-sm leading-snug break-words'
                              }
                            >
                              {opt}
                            </span>
                          </span>
                          {v4Answered ? (
                            isTarget ? (
                              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#1f5135] dark:text-[#4ade80]" />
                            ) : isSelected ? (
                              <XCircle className="w-4 h-4 shrink-0 text-[#b43c3c] dark:text-[#f87171]" />
                            ) : null
                          ) : (
                            <span
                              aria-hidden="true"
                              className={`w-4 h-4 rounded-full border-[1.5px] flex items-center justify-center shrink-0 transition-all duration-150 ${
                                isSelected
                                  ? 'border-[#7c5c36] dark:border-[#c8a97e] bg-[#7c5c36] dark:bg-[#c8a97e] text-[#fffdf9] dark:text-[#1a150f] scale-105'
                                  : 'border-[#cdc4b2] dark:border-[#364964] group-hover:border-[#a88d67] dark:group-hover:border-[#c8a97e]/70'
                              }`}
                            >
                              {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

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

                <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-[#726b64] dark:text-[#78869c]">
                    {useManualForCurrentTask
                      ? 'Прогресс сохраняется локально по каждому навыку'
                      : 'Клавиши 1–4 для выбора, Enter для проверки · прогресс сохраняется'}
                  </span>
                  {!v4Answered ? (
                    <button
                      type="button"
                      disabled={useManualForCurrentTask ? !v4ManualInput.trim() : !v4Selected}
                      onClick={handleCheckV4}
                      className="px-5 py-2.5 rounded-md text-xs sm:text-sm border border-[#bfb29b] dark:border-[#6f624f] bg-[#e8dfd0] dark:bg-[#363027] text-[#1c1917] dark:text-[#f5efe4] font-semibold hover:bg-[#ddd1bc] dark:hover:bg-[#443c31] hover:border-[#a8997f] dark:hover:border-[#8a7a63] disabled:bg-[#f4f0e7] dark:disabled:bg-[#1a2230] disabled:border-[#dfd8ca] dark:disabled:border-[#263245] disabled:text-[#9a9287] dark:disabled:text-[#667388] disabled:opacity-80 shadow-xs disabled:shadow-none transition-colors cursor-pointer disabled:cursor-default whitespace-nowrap"
                    >
                      Проверить ответ
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleNextV4}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-md text-xs sm:text-sm border border-[#bfb29b] dark:border-[#6f624f] bg-[#e8dfd0] dark:bg-[#363027] text-[#1c1917] dark:text-[#f5efe4] font-semibold hover:bg-[#ddd1bc] dark:hover:bg-[#443c31] hover:border-[#a8997f] dark:hover:border-[#8a7a63] disabled:bg-[#f4f0e7] dark:disabled:bg-[#1a2230] disabled:border-[#dfd8ca] dark:disabled:border-[#263245] disabled:text-[#9a9287] dark:disabled:text-[#667388] disabled:opacity-80 shadow-xs disabled:shadow-none transition-colors cursor-pointer disabled:cursor-default whitespace-nowrap"
                    >
                      <span>Следующее задание</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 1B: 4-Level VLSM Trainer */}
          {v4Tab === 'vlsm' && (
            <VlsmTrainerPanel
              onSolved={(solvedLevel, taskId) => {
                recordIpReceipt(`vlsm-l${solvedLevel}`, taskId);
                recordLessonPracticeSolved();
              }}
            />
          )}

          {/* 1C: Wildcard & ACL / OSPF */}
          {v4Tab === 'wildcard' && (
            <WildcardAclPanel
              onSolved={(wcLevel) => {
                recordIpReceipt(`wildcard-l${wcLevel}`, `wildcard-l${wcLevel}`);
                recordLessonPracticeSolved();
              }}
            />
          )}

          {/* 1D: Longest Prefix Match (LPM) Routing Simulator */}
          {v4Tab === 'lpm' && (
            <LpmTrainerPanel
              onSolved={(taskId) => {
                recordIpReceipt('ipv4-lpm', taskId);
                recordLessonPracticeSolved();
              }}
            />
          )}

          {/* 1E: IPv4 Subnet Calculator + 3-Row 32-Bit Visualizer (IP / Mask / Wildcard) */}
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
                    Принимает <code className="font-mono">IP</code> или сразу <code className="font-mono">IP/CIDR</code>{' '}
                    (например, <code className="font-mono">10.20.4.77/26</code>); поддерживаются /8–/32 и RFC 3021 /31.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {IPV4_CALC_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setCalcIp(`${p.ip}/${p.prefix}`);
                        setCalcPrefix(p.prefix);
                      }}
                      className={`px-2.5 py-1.5 rounded-md border text-xs transition-colors ${
                        calcResult?.ip === p.ip && calcResult?.prefix === p.prefix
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
                    IPv4-адрес или IP/CIDR
                  </label>
                  <input
                    id="iplab-v4-ip"
                    type="text"
                    value={calcIp}
                    onChange={(e) => handleCalcIpChange(e.target.value)}
                    placeholder="10.20.4.77/26"
                    className="w-full px-3.5 py-2.5 rounded-md border border-[#cdc4b2] dark:border-[#344662] bg-[#faf8f4] dark:bg-[#0d131d] font-mono tabular-nums text-base sm:text-sm text-[#1c1917] dark:text-[#ede9e0] focus:outline-none focus:border-[#1e3a8a] dark:focus:border-[#8cb4f0]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label htmlFor="iplab-v4-prefix" className="font-semibold text-[#726b64] dark:text-[#78869c]">
                      Префикс маски
                    </label>
                    <span className="font-mono tabular-nums font-semibold text-[#1e3a8a] dark:text-[#8cb4f0]">
                      /{calcResult?.prefix ?? calcPrefix} · {maskText(calcResult?.prefix ?? calcPrefix)}
                    </span>
                  </div>
                  <input
                    id="iplab-v4-prefix"
                    type="range"
                    min={8}
                    max={32}
                    value={calcResult?.prefix ?? calcPrefix}
                    onChange={(e) => {
                      const nextP = Number(e.target.value);
                      setCalcPrefix(nextP);
                      const parsed = parseIpv4OrCidr(calcIp);
                      if (parsed && parsed.prefix !== null) {
                        setCalcIp(`${parsed.ip}/${nextP}`);
                      }
                    }}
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
                  Введите корректный IPv4-адрес или префикс (например,{' '}
                  <code className="font-mono">10.20.4.77/26</code> или <code className="font-mono">192.168.10.77</code>).
                </div>
              ) : (
                <>
                  {/* IANA / RFC space classification line */}
                  <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#101723] flex flex-wrap items-baseline justify-between gap-2 text-xs sm:text-sm">
                    <div className="space-y-0.5">
                      <span className="font-semibold text-[#1c1917] dark:text-[#ede9e0]">
                        {calcResult.special.category}
                      </span>
                      <span className="mx-2 text-[#726b64]" aria-hidden="true">·</span>
                      <span className="font-mono text-xs text-[#1e3a8a] dark:text-[#8cb4f0]">
                        {calcResult.special.prefix} ({calcResult.special.rfc})
                      </span>
                      <p className="text-xs text-[#57534e] dark:text-[#a5b1c4]">{calcResult.special.note}</p>
                    </div>
                    <span className="text-xs font-mono text-[#726b64] dark:text-[#78869c] shrink-0">
                      Глобально в IANA: {calcResult.special.globallyReachable}
                    </span>
                  </div>

                  {/* 6-cell editorial metric grid with 1-click Copy */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {[
                      {
                        key: 'net',
                        label: 'Адрес сети',
                        val: `${calcResult.network}/${calcResult.prefix}`,
                        tone: 'text-[#1e3a8a] dark:text-[#8cb4f0]',
                        sub: null,
                      },
                      {
                        key: 'bcast',
                        label: calcResult.isRfc3021
                          ? 'Второй узел P2P (RFC 3021)'
                          : calcResult.isHostRoute
                          ? 'Одиночный узел (/32)'
                          : 'Broadcast-адрес',
                        val: calcResult.broadcast,
                        tone: 'text-[#1c1917] dark:text-[#ede9e0]',
                        sub: null,
                      },
                      {
                        key: 'range',
                        label: 'Диапазон рабочих хостов',
                        val: `${calcResult.first} – ${calcResult.last}`,
                        tone: 'text-[#1f5135] dark:text-[#8fd1a8]',
                        sub: `Рабочих хостов: ${calcResult.usable.toLocaleString('ru-RU')} (из ${calcResult.total.toLocaleString('ru-RU')})`,
                      },
                      {
                        key: 'mask',
                        label: 'Десятичная маска',
                        val: calcResult.mask,
                        tone: 'text-[#1c1917] dark:text-[#ede9e0]',
                        sub:
                          calcResult.prefix % 8 === 0
                            ? `Граница октета №${calcResult.prefix / 8}`
                            : `Шаг ${calcResult.stepSize} в ${calcResult.stepOctet}-м октете`,
                      },
                      {
                        key: 'wc',
                        label: 'Обратная маска (Wildcard)',
                        val: calcResult.wildcard,
                        tone: 'text-[#1c1917] dark:text-[#ede9e0]',
                        sub: `Cisco ACL / OSPF: ${calcResult.network} ${calcResult.wildcard}`,
                      },
                      {
                        key: 'hosts',
                        label: 'Ёмкость блока',
                        val: `${calcResult.usable.toLocaleString('ru-RU')} хостов`,
                        tone: 'text-[#1c1917] dark:text-[#ede9e0]',
                        sub: calcResult.isRfc3021
                          ? 'RFC 3021: оба адреса рабочие на P2P-линке'
                          : `Всего адресов: ${calcResult.total.toLocaleString('ru-RU')}`,
                        noCopy: true,
                      },
                    ].map((cell) => (
                      <div
                        key={cell.key}
                        className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] flex items-start justify-between gap-2 min-w-0"
                      >
                        <div className="min-w-0">
                          <div className="text-xs text-[#726b64] dark:text-[#78869c]">{cell.label}</div>
                          <div className={`font-mono tabular-nums text-sm sm:text-base font-semibold mt-0.5 break-all ${cell.tone}`}>
                            {cell.val}
                          </div>
                          {cell.sub && (
                            <div className="text-[11px] text-[#57534e] dark:text-[#a5b1c4] mt-0.5">{cell.sub}</div>
                          )}
                        </div>
                        {!cell.noCopy && (
                          <button
                            type="button"
                            onClick={() => copyCalcField(cell.key, cell.val)}
                            className="shrink-0 p-1.5 rounded border border-transparent hover:border-[#dfd8ca] dark:hover:border-[#253349] text-[#726b64] hover:text-[#1c1917] dark:hover:text-[#ede9e0]"
                            title="Скопировать значение"
                            aria-label={`Скопировать ${cell.label}`}
                          >
                            {copiedCalcKey === cell.key ? (
                              <Check className="w-3.5 h-3.5 text-[#1f5135] dark:text-[#8fd1a8]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* 3-Row 32-Bit Visualizer: IP / Mask / Wildcard */}
                  <div className="p-4 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#1c1917] dark:text-[#ede9e0]">
                        32 бита: IP-адрес · Маска (1/0) · Wildcard (0/1)
                      </span>
                      <span className="font-mono text-[#726b64] dark:text-[#78869c]">
                        Сеть: {calcResult.prefix} бит · Хост: {32 - calcResult.prefix} бит
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      {[0, 1, 2, 3].map((octIdx) => {
                        const startBit = octIdx * 8;
                        const ipSlice = calcResult.ipBits.slice(startBit, startBit + 8);
                        const maskSlice = calcResult.maskBits.slice(startBit, startBit + 8);
                        const wcSlice = calcResult.wildcardBits.slice(startBit, startBit + 8);
                        const decVal = parseInt(ipSlice, 2);
                        return (
                          <div
                            key={octIdx}
                            className="p-2.5 rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] space-y-1"
                          >
                            <div className="flex items-center justify-between text-[11px] text-[#726b64] dark:text-[#78869c] mb-1">
                              <span>Октет {octIdx + 1}</span>
                              <span className="font-mono tabular-nums font-semibold text-[#1c1917] dark:text-[#ede9e0]">
                                {decVal}
                              </span>
                            </div>
                            {[
                              { tag: 'IP', bitsStr: ipSlice, kind: 'ip' },
                              { tag: 'M', bitsStr: maskSlice, kind: 'mask' },
                              { tag: 'W', bitsStr: wcSlice, kind: 'wc' },
                            ].map((row) => (
                              <div key={row.tag} className="grid grid-cols-9 gap-0.5 font-mono text-[11px] text-center tabular-nums items-center">
                                <span className="text-[10px] text-[#726b64] dark:text-[#78869c] text-left">{row.tag}</span>
                                {row.bitsStr.split('').map((bit, bIdx) => {
                                  const isNet = startBit + bIdx < calcResult.prefix;
                                  const cls =
                                    row.kind === 'ip'
                                      ? isNet
                                        ? 'bg-[#ecf0fa] dark:bg-[#19263c] text-[#1e3a8a] dark:text-[#8cb4f0] font-semibold'
                                        : 'bg-[#f1ece3] dark:bg-[#1b2535] text-[#57534e] dark:text-[#a5b1c4]'
                                      : row.kind === 'mask'
                                      ? bit === '1'
                                        ? 'bg-[#eef5f0] dark:bg-[#13251d] text-[#1f5135] dark:text-[#8fd1a8]'
                                        : 'text-[#a8a29e] dark:text-[#64748b]'
                                      : bit === '1'
                                      ? 'bg-[#f4f0e7] dark:bg-[#1b2535] text-[#1c1917] dark:text-[#dad5cb]'
                                      : 'text-[#a8a29e] dark:text-[#64748b]';
                                  return (
                                    <span key={bIdx} className={`py-0.5 rounded-[2px] ${cls}`}>
                                      {bit}
                                    </span>
                                  );
                                })}
                              </div>
                            ))}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* 1F: 8 Bits of an Octet (with Working Octet Selector + Wildcard Byte!) */}
          {v4Tab === 'bits' && (
            <div className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2
                    className="text-xl sm:text-2xl font-semibold text-[#1c1917] dark:text-[#ede9e0]"
                    style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
                  >
                    8 битов рабочего октета: 128, 64, 32, 16, 8, 4, 2, 1
                  </h2>
                  <p className="text-xs sm:text-sm text-[#57534e] dark:text-[#a5b1c4] mt-1 max-w-2xl">
                    Выберите рабочий октет (2-й, 3-й или 4-й) и кликните по любому биту — увидите маску, шаг и байт Wildcard.
                  </p>
                </div>

                <div
                  role="group"
                  aria-label="Рабочий октет"
                  className="grid grid-cols-3 w-full sm:w-auto sm:inline-flex gap-1 p-1 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#101723]"
                >
                  {([2, 3, 4] as const).map((oct) => (
                    <button
                      key={oct}
                      type="button"
                      onClick={() => setWorkingOctet(oct)}
                      aria-pressed={workingOctet === oct}
                      className={`px-2 sm:px-2.5 py-1.5 rounded-md text-xs font-semibold text-center sm:whitespace-nowrap transition-colors ${
                        workingOctet === oct
                          ? 'bg-[#fffdf9] dark:bg-[#1b2638] text-[#1e3a8a] dark:text-[#8cb4f0] shadow-xs'
                          : 'text-[#57534e] dark:text-[#a5b1c4]'
                      }`}
                    >
                      <span className="sm:hidden">{oct}-й (/{(oct - 1) * 8}–{oct * 8})</span>
                      <span className="hidden sm:inline">{oct}-й октет (/{(oct - 1) * 8}–/{oct * 8})</span>
                    </button>
                  ))}
                </div>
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

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d]">
                  <div className="text-xs text-[#726b64] dark:text-[#78869c]">Двоичный октет</div>
                  <div className="font-mono tabular-nums text-base font-semibold text-[#1e3a8a] dark:text-[#8cb4f0] mt-0.5 tracking-wider">
                    {bits.join('')}
                  </div>
                  <div className="text-xs text-[#57534e] dark:text-[#a5b1c4] mt-0.5">
                    {octetOnes} из 8 бит · префикс /{octetCidr}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d]">
                  <div className="text-xs text-[#726b64] dark:text-[#78869c]">Байт маски</div>
                  <div className="font-mono tabular-nums text-2xl font-semibold text-[#1c1917] dark:text-[#ede9e0] mt-0.5">
                    {octetDecimal}
                  </div>
                  <div className="font-mono text-xs text-[#57534e] dark:text-[#a5b1c4] mt-0.5">{maskText(octetCidr)}</div>
                </div>
                <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d]">
                  <div className="text-xs text-[#726b64] dark:text-[#78869c]">Шаг подсети</div>
                  <div className="font-mono tabular-nums text-2xl font-semibold text-[#1f5135] dark:text-[#8fd1a8] mt-0.5">
                    {octetStep}
                  </div>
                  <div className="font-mono text-xs text-[#57534e] dark:text-[#a5b1c4] mt-0.5">256 − {octetDecimal}</div>
                </div>
                <div className="p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d]">
                  <div className="text-xs text-[#726b64] dark:text-[#78869c]">Байт Wildcard</div>
                  <div className="font-mono tabular-nums text-2xl font-semibold text-[#1c1917] dark:text-[#ede9e0] mt-0.5">
                    {octetWildcardByte}
                  </div>
                  <div className="font-mono text-xs text-[#57534e] dark:text-[#a5b1c4] mt-0.5">
                    255 − {octetDecimal} · {wildcardText(octetCidr)}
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

          {/* 1G: CIDR Cheatsheet Table (/8–/32 + Wildcard column + keyboard access) */}
          {v4Tab === 'cheatsheet' && (
            <div className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2
                    className="text-xl sm:text-2xl font-semibold text-[#1c1917] dark:text-[#ede9e0]"
                    style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
                  >
                    Справочная таблица префиксов CIDR и Wildcard
                  </h2>
                  <p className="text-xs sm:text-sm text-[#57534e] dark:text-[#a5b1c4] mt-1">
                    Выберите любую строку (кликом или Enter), чтобы сразу открыть этот префикс в калькуляторе.
                  </p>
                </div>

                <div
                  role="group"
                  aria-label="Диапазон префиксов"
                  className="grid grid-cols-2 w-full sm:w-auto sm:inline-flex gap-1 p-1 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#101723]"
                >
                  <button
                    type="button"
                    onClick={() => setCidrScope('common')}
                    aria-pressed={cidrScope === 'common'}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                      cidrScope === 'common'
                        ? 'bg-[#fffdf9] dark:bg-[#1b2638] text-[#1e3a8a] dark:text-[#8cb4f0] shadow-xs'
                        : 'text-[#57534e] dark:text-[#a5b1c4]'
                    }`}
                  >
                    Частые (/16–/32)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCidrScope('all')}
                    aria-pressed={cidrScope === 'all'}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                      cidrScope === 'all'
                        ? 'bg-[#fffdf9] dark:bg-[#1b2638] text-[#1e3a8a] dark:text-[#8cb4f0] shadow-xs'
                        : 'text-[#57534e] dark:text-[#a5b1c4]'
                    }`}
                  >
                    Все (/8–/32 · § 5.4)
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-[#dfd8ca] dark:border-[#253349]">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#131b29] text-[#57534e] dark:text-[#a5b1c4]">
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">CIDR</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Маска</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Wildcard</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Шаг / октет</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-right">Рабочих</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-right">Разбор</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#dfd8ca] dark:divide-[#253349]">
                    {cidrPrefixes.map((p) => {
                      const step = interestingOctet(p);
                      const total = Math.pow(2, 32 - p);
                      const usable = p === 32 ? 1 : p === 31 ? 2 : total - 2;
                      const openPrefix = () => {
                        setCalcPrefix(p);
                        const parsed = parseIpv4OrCidr(calcIp);
                        if (parsed) setCalcIp(`${parsed.ip}/${p}`);
                        setV4Tab('calculator');
                      };
                      return (
                        <tr
                          key={p}
                          tabIndex={0}
                          onClick={openPrefix}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openPrefix();
                            }
                          }}
                          className="cursor-pointer hover:bg-[#f4f0e7]/70 dark:hover:bg-[#1b2638]/60 focus:outline-none focus:bg-[#ecf0fa]/70 dark:focus:bg-[#19263c]/70 transition-colors text-[#292524] dark:text-[#dad5cb]"
                        >
                          <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-[#1e3a8a] dark:text-[#8cb4f0] whitespace-nowrap">
                            /{p}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">{maskText(p)}</td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-[#57534e] dark:text-[#a5b1c4] whitespace-nowrap">
                            {wildcardText(p)}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap text-xs">
                            {step.isFullBoundary ? (
                              <span>Граница {step.octet}-го октета</span>
                            ) : (
                              <span>
                                Шаг <span className="font-mono tabular-nums font-semibold">{step.step}</span> · {step.octet}-й окт.
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-[#1f5135] dark:text-[#8fd1a8] text-right whitespace-nowrap">
                            {usable.toLocaleString('ru-RU')}
                            {p === 31 ? ' (P2P)' : ''}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap text-xs text-[#1e3a8a] dark:text-[#8cb4f0] font-medium">
                            Открыть →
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
        <div className="space-y-5 min-w-0">
          {/* Sub-tabs */}
          <div role="tablist" aria-label="Инструменты IPv6" className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['practice', 'Тренажёр · 7 навыков'],
                ['inspector', 'Разбор адреса IPv6'],
                ['tools', 'EUI-64 и /48→/64'],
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

          {/* 2A: IPv6 7-Skill Drill (No-repeat deck!) */}
          {v6Tab === 'practice' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <aside className="order-2 lg:order-1 lg:col-span-4 rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-4 space-y-3">
                <div className="text-xs font-semibold text-[#726b64] dark:text-[#78869c]">
                  Навыки IPv6 (серия без повторов)
                </div>
                <div className="space-y-1">
                  {IPV6_PRACTICE_MODES.map((m) => {
                    const active = v6Mode === m.id;
                    const count = v6Mastery[m.id] || 0;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => startV6Mode(m.id)}
                        className={`w-full text-left px-3 py-2 rounded-md border text-xs transition-colors flex items-center justify-between gap-2 ${
                          active
                            ? 'bg-[#ecf0fa] dark:bg-[#19263c] border-[#c7d4ec] dark:border-[#2f466b] text-[#1e3a8a] dark:text-[#8cb4f0] font-semibold'
                            : 'bg-[#faf8f4] dark:bg-[#0d131d] border-transparent text-[#292524] dark:text-[#dad5cb] hover:border-[#dfd8ca] dark:hover:border-[#253349]'
                        }`}
                      >
                        <span>{m.label}</span>
                        {count > 0 && (
                          <span className="font-mono tabular-nums text-[11px] text-[#1f5135] dark:text-[#8fd1a8]">
                            ✓ {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="pt-3 border-t border-[#dfd8ca] dark:border-[#253349] flex items-center justify-between text-xs text-[#57534e] dark:text-[#a5b1c4]">
                  <span>
                    Прогресс{' '}
                    <strong className="font-mono tabular-nums text-[#1c1917] dark:text-[#ede9e0]">
                      {Math.min(v6Index + 1, v6Series.length)}/{v6Series.length}
                    </strong>
                  </span>
                  <span>
                    Верно:{' '}
                    <strong className="font-mono tabular-nums text-[#1f5135] dark:text-[#8fd1a8]">
                      {v6CorrectCount}
                    </strong>
                  </span>
                </div>
              </aside>

              <div className="order-1 lg:order-2 lg:col-span-8 rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 sm:p-6 space-y-5 min-w-0">
                {v6Done ? (
                  <div className="space-y-4">
                    <div className="text-xs font-mono text-[#726b64] dark:text-[#78869c]">Серия IPv6 завершена</div>
                    <h2
                      className="text-2xl font-semibold text-[#1c1917] dark:text-[#ede9e0]"
                      style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
                    >
                      Результат: {v6CorrectCount} из {v6Series.length}
                    </h2>
                    <p className="text-sm text-[#57534e] dark:text-[#a5b1c4]">
                      {v6CorrectCount >= 7
                        ? 'Порог зачёта (7/10) пройден. Можно переходить к следующему навыку или повторить серию.'
                        : 'Для зачёта серии нужно минимум 7 верных ответов. Попробуйте ещё раз.'}
                    </p>
                    {v6ReceiptSaved !== null && (
                      <p
                        role="status"
                        className={`text-xs font-medium ${
                          v6ReceiptSaved
                            ? 'text-[#1f5135] dark:text-[#8fd1a8]'
                            : 'text-[#8a2c2c] dark:text-[#e59898]'
                        }`}
                      >
                        {v6ReceiptSaved ? 'Локальная квитанция сохранена.' : 'Не удалось сохранить локальную квитанцию.'}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => startV6Mode(v6Mode)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md text-xs sm:text-sm border border-[#bfb29b] dark:border-[#6f624f] bg-[#e8dfd0] dark:bg-[#363027] text-[#1c1917] dark:text-[#f5efe4] font-semibold hover:bg-[#ddd1bc] dark:hover:bg-[#443c31] hover:border-[#a8997f] dark:hover:border-[#8a7a63] disabled:bg-[#f4f0e7] dark:disabled:bg-[#1a2230] disabled:border-[#dfd8ca] dark:disabled:border-[#263245] disabled:text-[#9a9287] dark:disabled:text-[#667388] disabled:opacity-80 shadow-xs disabled:shadow-none transition-colors cursor-pointer disabled:cursor-default"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Ещё {IPV6_SERIES_TOTAL} заданий</span>
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="text-xs font-mono tabular-nums text-[#726b64] dark:text-[#78869c]">
                      Задание {String(v6Index + 1).padStart(2, '0')} / {v6Series.length} ·{' '}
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
                          placeholder={v6Task.placeholder || 'Введите IPv6-адрес'}
                          className="w-full px-3.5 py-2.5 rounded-md border border-[#cdc4b2] dark:border-[#344662] bg-[#faf8f4] dark:bg-[#0d131d] font-mono text-base sm:text-sm text-[#1c1917] dark:text-[#ede9e0] focus:outline-none focus:border-[#1e3a8a] dark:focus:border-[#8cb4f0]"
                        />
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-2">
                        {v6Task.options?.map((opt, idx) => {
                          const isSelected = v6Picked === opt;
                          const isTarget = opt === v6Task.answer;
                          const hasSelection = Boolean(v6Picked);
                          let cls =
                            'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#1c1917] dark:text-[#ede9e0] hover:bg-[#f2ece0] dark:hover:bg-[#1b1a18] hover:border-[#c6b69d] dark:hover:border-[#635643]';
                          let railClass = 'bg-transparent';
                          let keycapClass =
                            'border-[#d6cec0] dark:border-[#2c3d57] bg-[#fffdf9] dark:bg-[#141d2c] text-[#726b64] dark:text-[#8a99b0]';
                          if (v6Checked) {
                            if (isTarget) {
                              cls =
                                'bg-[#e8f4ec] dark:bg-[#12291f] border-[#2d7a4f] dark:border-[#4ade80] ring-2 ring-[#2d7a4f]/20 dark:ring-[#4ade80]/25 text-[#17422a] dark:text-[#a7f3c4] font-semibold shadow-[0_2px_10px_-3px_rgba(31,81,53,0.18)]';
                              railClass = 'bg-[#1f5135] dark:bg-[#4ade80]';
                              keycapClass =
                                'border-[#1f5135] dark:border-[#4ade80] bg-[#1f5135] dark:bg-[#4ade80] text-[#fffdf9] dark:text-[#081c11] font-bold';
                            } else if (isSelected && !isTarget) {
                              cls =
                                'bg-[#f9ebeb] dark:bg-[#2c171a] border-[#b43c3c] dark:border-[#f87171] ring-2 ring-[#b43c3c]/20 dark:ring-[#f87171]/25 text-[#7f2323] dark:text-[#fecaca] font-medium';
                              railClass = 'bg-[#b43c3c] dark:bg-[#f87171]';
                              keycapClass =
                                'border-[#b43c3c] dark:border-[#f87171] bg-[#b43c3c] dark:bg-[#f87171] text-[#fffdf9] dark:text-[#23090a] font-bold';
                            } else {
                              cls =
                                'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#726b64] dark:text-[#78869c] opacity-55';
                            }
                          } else if (isSelected) {
                            cls =
                              'bg-[#efe7d8] dark:bg-[#2c261d] border-[#8c6d46] dark:border-[#c8a97e] ring-2 ring-[#8c6d46]/25 dark:ring-[#c8a97e]/30 text-[#1c1917] dark:text-[#faf5eb] font-semibold shadow-[0_4px_14px_-4px_rgba(120,90,52,0.22)] dark:shadow-[0_4px_16px_-4px_rgba(200,169,126,0.22)]';
                            railClass = 'bg-[#7c5c36] dark:bg-[#c8a97e]';
                            keycapClass =
                              'border-[#7c5c36] dark:border-[#c8a97e] bg-[#7c5c36] dark:bg-[#c8a97e] text-[#fffdf9] dark:text-[#1a150f] font-bold';
                          } else if (hasSelection) {
                            cls += ' opacity-80 hover:opacity-100';
                          }
                          return (
                            <button
                              key={opt}
                              type="button"
                              disabled={v6Checked}
                              aria-pressed={isSelected}
                              onClick={() => setV6Picked(opt)}
                              className={`group relative overflow-hidden pl-4 pr-3.5 py-3 rounded-lg border text-left text-sm flex items-center justify-between gap-3 transition-all duration-150 cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6d46]/50 dark:focus-visible:ring-[#c8a97e]/60 ${cls}`}
                            >
                              <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 transition-colors duration-150 ${railClass}`} />
                              <span className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className={`w-6 h-6 rounded-[5px] border font-mono text-xs flex items-center justify-center shrink-0 transition-colors duration-150 ${keycapClass}`}
                                >
                                  {idx + 1}
                                </span>
                                <span className="break-words">{opt}</span>
                              </span>
                              {v6Checked ? (
                                isTarget ? (
                                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#1f5135] dark:text-[#4ade80]" />
                                ) : isSelected ? (
                                  <XCircle className="w-4 h-4 shrink-0 text-[#b43c3c] dark:text-[#f87171]" />
                                ) : null
                              ) : (
                                <span
                                  aria-hidden="true"
                                  className={`w-4 h-4 rounded-full border-[1.5px] flex items-center justify-center shrink-0 transition-all duration-150 ${
                                    isSelected
                                      ? 'border-[#7c5c36] dark:border-[#c8a97e] bg-[#7c5c36] dark:bg-[#c8a97e] text-[#fffdf9] dark:text-[#1a150f] scale-105'
                                      : 'border-[#cdc4b2] dark:border-[#364964] group-hover:border-[#a88d67] dark:group-hover:border-[#c8a97e]/70'
                                  }`}
                                >
                                  {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                </span>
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
                        <div className="font-semibold">{v6Ok ? 'Верно.' : 'Не совсем.'}</div>
                        {!v6Ok && (
                          <div className="text-xs font-mono break-all text-[#1c1917] dark:text-[#ede9e0]">
                            Эталон: {v6Task.answer}
                          </div>
                        )}
                        <p className="text-xs sm:text-sm text-[#292524] dark:text-[#dad5cb]">{v6Task.explanation}</p>
                      </div>
                    )}

                    <div className="pt-1 flex justify-end">
                      {!v6Checked ? (
                        <button
                          type="button"
                          disabled={v6Task.input ? !v6Input.trim() : !v6Picked}
                          onClick={handleCheckV6}
                          className="px-5 py-2.5 rounded-md text-xs sm:text-sm border border-[#bfb29b] dark:border-[#6f624f] bg-[#e8dfd0] dark:bg-[#363027] text-[#1c1917] dark:text-[#f5efe4] font-semibold hover:bg-[#ddd1bc] dark:hover:bg-[#443c31] hover:border-[#a8997f] dark:hover:border-[#8a7a63] disabled:bg-[#f4f0e7] dark:disabled:bg-[#1a2230] disabled:border-[#dfd8ca] dark:disabled:border-[#263245] disabled:text-[#9a9287] dark:disabled:text-[#667388] disabled:opacity-80 shadow-xs disabled:shadow-none transition-colors cursor-pointer disabled:cursor-default"
                        >
                          Проверить
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleNextV6}
                          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-md text-xs sm:text-sm border border-[#bfb29b] dark:border-[#6f624f] bg-[#e8dfd0] dark:bg-[#363027] text-[#1c1917] dark:text-[#f5efe4] font-semibold hover:bg-[#ddd1bc] dark:hover:bg-[#443c31] hover:border-[#a8997f] dark:hover:border-[#8a7a63] disabled:bg-[#f4f0e7] dark:disabled:bg-[#1a2230] disabled:border-[#dfd8ca] dark:disabled:border-[#263245] disabled:text-[#9a9287] dark:disabled:text-[#667388] disabled:opacity-80 shadow-xs disabled:shadow-none transition-colors cursor-pointer disabled:cursor-default"
                        >
                          <span>{v6Index + 1 >= v6Series.length ? 'Завершить серию' : 'Дальше'}</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* 2B: Multi-Prefix IPv6 Inspector (/32, /48, /56, /64, /127, /128) */}
          {v6Tab === 'inspector' && (
            <div className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2
                    className="text-xl sm:text-2xl font-semibold text-[#1c1917] dark:text-[#ede9e0]"
                    style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
                  >
                    Разбор адреса IPv6 и префиксов (/32–/128)
                  </h2>
                  <p className="text-xs sm:text-sm text-[#57534e] dark:text-[#a5b1c4] mt-1">
                    Вставьте адрес или <code className="font-mono">IPv6/префикс</code> — инспектор разложит 8 хекстетов и посчитает сеть для выбранной маски.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {IPV6_INSPECT_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setV6InspectInput(p.value);
                        setV6InspectPrefix(p.prefix);
                      }}
                      className="px-2.5 py-1.5 rounded-md border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] text-xs text-[#57534e] dark:text-[#a5b1c4] hover:border-[#cdc4b2] dark:hover:border-[#344662] transition-colors"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-8">
                  <label htmlFor="iplab-v6-inspect" className="block text-xs font-semibold text-[#726b64] dark:text-[#78869c] mb-1">
                    IPv6-адрес (можно сразу с /48, /56, /64 или /127)
                  </label>
                  <input
                    id="iplab-v6-inspect"
                    type="text"
                    value={v6InspectInput}
                    onChange={(e) => {
                      const v = e.target.value;
                      setV6InspectInput(v);
                      const m = v.match(/\/(\d{1,3})$/);
                      if (m) {
                        const n = Number(m[1]);
                        if (n >= 0 && n <= 128) setV6InspectPrefix(n);
                      }
                    }}
                    placeholder="2001:db8:abcd:100::1/56"
                    className="w-full px-3.5 py-2.5 rounded-md border border-[#cdc4b2] dark:border-[#344662] bg-[#faf8f4] dark:bg-[#0d131d] font-mono text-base sm:text-sm text-[#1c1917] dark:text-[#ede9e0]"
                  />
                </div>
                <div className="md:col-span-4">
                  <div className="text-xs font-semibold text-[#726b64] dark:text-[#78869c] mb-1">
                    Быстрая маска префикса
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {IPV6_PREFIX_CHOICES.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          setV6InspectPrefix(p);
                          setV6InspectInput((prev) => `${prev.trim().split('/')[0]}/${p}`);
                        }}
                        className={`px-2 py-2 rounded-md border font-mono text-xs transition-colors ${
                          v6Inspection.prefixLength === p
                            ? 'bg-[#ecf0fa] dark:bg-[#19263c] border-[#c7d4ec] dark:border-[#2f466b] text-[#1e3a8a] dark:text-[#8cb4f0] font-semibold'
                            : 'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349] text-[#57534e] dark:text-[#a5b1c4]'
                        }`}
                      >
                        /{p}
                      </button>
                    ))}
                  </div>
                </div>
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
                  {/* 8 Hextets Visual Grid */}
                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                    {v6Inspection.hextets.map((hx, idx) => {
                      const inPrefix = (idx + 1) * 16 <= v6Inspection.prefixLength;
                      const partial = idx * 16 < v6Inspection.prefixLength && !inPrefix;
                      return (
                        <div
                          key={idx}
                          className={`p-2 rounded-md border text-center ${
                            inPrefix
                              ? 'bg-[#ecf0fa] dark:bg-[#19263c] border-[#c7d4ec] dark:border-[#2f466b]'
                              : partial
                              ? 'bg-[#f4f0e7] dark:bg-[#192434] border-[#1e3a8a]/50 dark:border-[#8cb4f0]/50'
                              : 'bg-[#faf8f4] dark:bg-[#0d131d] border-[#dfd8ca] dark:border-[#253349]'
                          }`}
                        >
                          <div className="text-[10px] text-[#726b64] dark:text-[#78869c]">H{idx + 1}</div>
                          <div className="font-mono text-xs sm:text-sm font-semibold text-[#1c1917] dark:text-[#ede9e0] mt-0.5">
                            {hx}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Key decoded forms with 1-click Copy */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {[
                      {
                        key: 'comp',
                        label: 'Каноническая форма (RFC 5952)',
                        val: v6Inspection.compressed,
                        tone: 'text-[#1e3a8a] dark:text-[#8cb4f0]',
                      },
                      {
                        key: 'net',
                        label: `Сетевой префикс /${v6Inspection.prefixLength}`,
                        val: v6Inspection.networkAtPrefix,
                        tone: 'text-[#1f5135] dark:text-[#8fd1a8]',
                      },
                      {
                        key: 'exp',
                        label: 'Полная форма (8 × 4 hex)',
                        val: v6Inspection.expanded,
                        tone: 'text-[#1c1917] dark:text-[#ede9e0]',
                        wide: true,
                      },
                    ].map((row) => (
                      <div
                        key={row.key}
                        className={`p-3.5 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#faf8f4] dark:bg-[#0d131d] flex items-start justify-between gap-2 ${
                          row.wide ? 'md:col-span-2' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs text-[#726b64] dark:text-[#78869c]">{row.label}</div>
                          <div className={`font-mono text-sm font-semibold mt-1 break-all ${row.tone}`}>
                            {row.val}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyV6Field(row.key, row.val)}
                          className="shrink-0 p-1.5 rounded border border-transparent hover:border-[#dfd8ca] dark:hover:border-[#253349] text-[#726b64] hover:text-[#1c1917] dark:hover:text-[#ede9e0]"
                          title="Скопировать"
                          aria-label={`Скопировать ${row.label}`}
                        >
                          {copiedV6Key === row.key ? (
                            <Check className="w-3.5 h-3.5 text-[#1f5135] dark:text-[#8fd1a8]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    ))}

                    <div className="p-4 rounded-lg border border-[#dfd8ca] dark:border-[#253349] bg-[#f4f0e7] dark:bg-[#131b29] md:col-span-2 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <strong className="font-semibold text-[#1c1917] dark:text-[#ede9e0]">
                          {v6Inspection.typeName}
                        </strong>
                        <span aria-hidden="true" className="text-[#726b64]">·</span>
                        <span className="font-mono text-xs text-[#1e3a8a] dark:text-[#8cb4f0]">
                          {v6Inspection.typeRange}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-[#57534e] dark:text-[#a5b1c4] leading-relaxed">
                        {v6Inspection.typeNote}
                      </p>
                      <p className="text-xs text-[#1e3a8a] dark:text-[#8cb4f0] font-medium">
                        {v6Inspection.prefixNote}
                      </p>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* 2C: EUI-64 & IPv6 Prefix Slicer */}
          {v6Tab === 'tools' && <Ipv6ToolsPanel />}

          {/* 2D: Concise IPv6 Editorial Guide */}
          {v6Tab === 'guide' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <section className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 space-y-2.5">
                <div className="font-mono text-xs text-[#726b64] dark:text-[#78869c]">01</div>
                <h3
                  className="text-lg font-semibold text-[#1c1917] dark:text-[#ede9e0]"
                  style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
                >
                  Иерархия /48 → /56 → /64 и P2P /127
                </h3>
                <p className="text-sm text-[#292524] dark:text-[#dad5cb] leading-relaxed">
                  Один hex-символ (nibble) = 4 бита. Организация обычно получает <code className="font-mono">/48</code>{' '}
                  (256 филиалов <code className="font-mono">/56</code> или 65 536 сетей <code className="font-mono">/64</code>).
                  Клиентские VLAN всегда оставляют <code className="font-mono">/64</code> ради SLAAC, а для P2P-линков
                  RFC 6164 рекомендует <code className="font-mono">/127</code>.
                </p>
              </section>

              <section className="rounded-[10px] border border-[#dfd8ca] dark:border-[#253349] bg-[#fffdf9] dark:bg-[#141d2c] p-5 space-y-2.5">
                <div className="font-mono text-xs text-[#726b64] dark:text-[#78869c]">02</div>
                <h3
                  className="text-lg font-semibold text-[#1c1917] dark:text-[#ede9e0]"
                  style={{ fontFamily: "'Source Serif 4', 'Fraunces', Georgia, serif" }}
                >
                  Modified EUI-64 (3 шага из MAC)
                </h3>
                <p className="text-sm text-[#292524] dark:text-[#dad5cb] leading-relaxed">
                  1) Разделите 48-битный MAC пополам (OUI | NIC). 2) Вставьте в середину{' '}
                  <code className="font-mono">ff:fe</code>. 3) Инвертируйте 7-й бит первого байта (U/L,{' '}
                  <code className="font-mono">XOR 0x02</code>): например, <code className="font-mono">00 → 02</code>.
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
                    <strong>Link-Local:</strong> интерфейс сразу формирует адрес из <span className="font-mono">fe80::/10</span>.
                  </li>
                  <li>
                    <span className="font-mono text-[#1e3a8a] dark:text-[#8cb4f0] mr-2">02</span>
                    <strong>DAD:</strong> проверка уникальности адреса через Neighbor Solicitation с источником{' '}
                    <span className="font-mono">::</span>.
                  </li>
                  <li>
                    <span className="font-mono text-[#1e3a8a] dark:text-[#8cb4f0] mr-2">03</span>
                    <strong>RA + SLAAC:</strong> маршрутизатор шлёт префикс <span className="font-mono">/64</span> в Router Advertisement, хост собирает глобальный адрес.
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
