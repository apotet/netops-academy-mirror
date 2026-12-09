import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  Flag,
  HelpCircle,
  Lock,
  RotateCcw,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react';

export type TrainingMode = 'learn' | 'drill' | 'exam';

export interface EvaluatedGoalItem {
  readonly id: string;
  readonly label: string;
  readonly passed: boolean;
}

export interface ExamVerdict {
  readonly passed: boolean;
  readonly passedCount: number;
  readonly totalCount: number;
  readonly elapsedSeconds: number;
  readonly timeLimitSeconds: number;
  readonly timedOut: boolean;
  readonly goals: readonly EvaluatedGoalItem[];
}

export function getExamDurationSeconds(difficulty: number, hasGoals: boolean, goalCount = 0): number {
  if (!hasGoals) return 300;
  if (goalCount >= 8) return 900; // 15:00 for full multi-device architect capstone
  if (difficulty <= 1) return 300; // 5:00
  if (difficulty === 2) return 480; // 8:00
  return 720; // 12:00
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface UseTrainingSessionArgs {
  readonly scenarioKey: string;
  readonly difficulty: number;
  readonly hasGoals: boolean;
  readonly goalCount?: number;
  readonly disableTimer?: boolean;
  readonly onResetLab: () => void;
  readonly onModeSwitch?: (nextMode: TrainingMode) => void;
  readonly getGoalsSnapshot: () => readonly EvaluatedGoalItem[];
  readonly onExamPassed?: () => void;
}

export function useTrainingSession({
  scenarioKey,
  difficulty,
  hasGoals,
  goalCount = 0,
  disableTimer = false,
  onResetLab,
  onModeSwitch,
  getGoalsSnapshot,
  onExamPassed,
}: UseTrainingSessionArgs) {
  const [mode, setMode] = useState<TrainingMode>('learn');
  // Drill progressive rescue: 0 = no hints, 1 = conceptual hint shown, 2 = template commands also shown
  const [drillRescueLevel, setDrillRescueLevel] = useState<0 | 1 | 2>(0);
  const [drillRescueCount, setDrillRescueCount] = useState(0);

  // Timed Exam state
  const timeLimitSeconds = getExamDurationSeconds(difficulty, hasGoals, goalCount);
  const [examPhase, setExamPhase] = useState<'ready' | 'running' | 'submitted'>('ready');
  const [remainingSeconds, setRemainingSeconds] = useState(timeLimitSeconds);
  const [verdict, setVerdict] = useState<ExamVerdict | null>(null);

  const deadlineMsRef = useRef<number | null>(null);
  const startedAtMsRef = useRef<number | null>(null);
  const examPhaseRef = useRef<'ready' | 'running' | 'submitted'>(examPhase);
  examPhaseRef.current = examPhase;
  const modeRef = useRef<TrainingMode>(mode);
  modeRef.current = mode;

  const getGoalsRef = useRef(getGoalsSnapshot);
  getGoalsRef.current = getGoalsSnapshot;
  const onExamPassedRef = useRef(onExamPassed);
  onExamPassedRef.current = onExamPassed;

  function armWallClock(limitSec: number) {
    const now = Date.now();
    startedAtMsRef.current = now;
    deadlineMsRef.current = now + limitSec * 1000;
    setRemainingSeconds(limitSec);
  }

  function clearWallClock() {
    startedAtMsRef.current = null;
    deadlineMsRef.current = null;
  }

  // Reset session mode state whenever scenario changes
  useEffect(() => {
    const nextLimit = getExamDurationSeconds(difficulty, hasGoals, goalCount);
    setDrillRescueLevel(0);
    setDrillRescueCount(0);
    setVerdict(null);
    if (!hasGoals) {
      clearWallClock();
      setRemainingSeconds(nextLimit);
      setMode((prev) => (prev === 'exam' ? 'learn' : prev));
      setExamPhase('ready');
    } else {
      setMode((prev) => {
        if (prev === 'exam') {
          armWallClock(nextLimit);
          setExamPhase('running');
        } else {
          clearWallClock();
          setRemainingSeconds(nextLimit);
          setExamPhase('ready');
        }
        return prev;
      });
    }
  }, [scenarioKey, difficulty, hasGoals, goalCount]);

  function finalizeExam(timedOut = false) {
    if (examPhaseRef.current === 'submitted') return;
    const goals = getGoalsRef.current();
    const passedCount = goals.filter((g) => g.passed).length;
    const totalCount = goals.length;
    const passed = totalCount > 0 && passedCount === totalCount;
    const elapsedSeconds = startedAtMsRef.current
      ? Math.min(timeLimitSeconds, Math.max(1, Math.round((Date.now() - startedAtMsRef.current) / 1000)))
      : Math.max(1, timeLimitSeconds - remainingSeconds);
    clearWallClock();
    setRemainingSeconds(timedOut ? 0 : remainingSeconds);
    const result: ExamVerdict = {
      passed,
      passedCount,
      totalCount,
      elapsedSeconds,
      timeLimitSeconds,
      timedOut,
      goals,
    };
    examPhaseRef.current = 'submitted';
    setVerdict(result);
    setExamPhase('submitted');
    if (passed) {
      onExamPassedRef.current?.();
    }
  }

  function syncWallClockRemaining(): number {
    if (modeRef.current !== 'exam' || examPhaseRef.current !== 'running') {
      return remainingSeconds;
    }
    const deadline = deadlineMsRef.current;
    if (deadline === null) return remainingSeconds;
    const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    setRemainingSeconds(left);
    if (left <= 0) {
      finalizeExam(true);
    }
    return left;
  }

  function checkExamExpiredBeforeCommand(): boolean {
    if (disableTimer) return false;
    if (modeRef.current !== 'exam') return false;
    if (examPhaseRef.current === 'submitted') return true;
    const deadline = deadlineMsRef.current;
    if (deadline !== null && Date.now() >= deadline) {
      setRemainingSeconds(0);
      finalizeExam(true);
      return true;
    }
    return false;
  }

  // Real wall-clock countdown + visibilitychange/focus resync during exam
  useEffect(() => {
    if (disableTimer) return;
    if (mode !== 'exam' || examPhase !== 'running') return;
    if (deadlineMsRef.current === null) {
      armWallClock(timeLimitSeconds);
    }
    syncWallClockRemaining();
    const timer = window.setInterval(() => {
      syncWallClockRemaining();
    }, 500);
    const handleResume = () => {
      syncWallClockRemaining();
    };
    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, examPhase, timeLimitSeconds, disableTimer]);

  function switchMode(nextMode: TrainingMode) {
    if (nextMode === mode) return;
    setMode(nextMode);
    modeRef.current = nextMode;
    setDrillRescueLevel(0);
    setVerdict(null);

    if (nextMode === 'exam') {
      // Honest exam always begins from a clean reset state and starts wall-clock deadline immediately
      if (onModeSwitch) onModeSwitch('exam');
      else onResetLab();
      armWallClock(timeLimitSeconds);
      examPhaseRef.current = 'running';
      setExamPhase('running');
    } else if (nextMode === 'drill') {
      clearWallClock();
      setRemainingSeconds(timeLimitSeconds);
      setDrillRescueCount(0);
      examPhaseRef.current = 'ready';
      setExamPhase('ready');
      onModeSwitch?.('drill');
    } else {
      clearWallClock();
      setRemainingSeconds(timeLimitSeconds);
      examPhaseRef.current = 'ready';
      setExamPhase('ready');
      onModeSwitch?.('learn');
    }
  }

  function restartExam() {
    onResetLab();
    setVerdict(null);
    armWallClock(timeLimitSeconds);
    examPhaseRef.current = 'running';
    setExamPhase('running');
  }

  function requestDrillHint() {
    setDrillRescueLevel((prev) => {
      const next = prev === 0 ? 1 : 2;
      if (next > prev) setDrillRescueCount((c) => c + 1);
      return next as 0 | 1 | 2;
    });
  }

  function hideDrillHelp() {
    setDrillRescueLevel(0);
  }

  const showQuickCommands = mode === 'learn' || (mode === 'drill' && drillRescueLevel >= 2);
  const showStepHints = mode === 'learn' || (mode === 'drill' && drillRescueLevel >= 1);
  const isExamLocked = mode === 'exam' && examPhase === 'submitted';
  const showLiveGoalStatus = mode !== 'exam' || examPhase === 'submitted';

  return {
    mode,
    switchMode,
    drillRescueLevel,
    drillRescueCount,
    requestDrillHint,
    hideDrillHelp,
    examPhase,
    remainingSeconds,
    timeLimitSeconds,
    verdict,
    finalizeExam: () => finalizeExam(false),
    restartExam,
    checkExamExpiredBeforeCommand,
    showQuickCommands,
    showStepHints,
    isExamLocked,
    showLiveGoalStatus,
  };
}

interface ModeSegmentedControlProps {
  readonly mode: TrainingMode;
  readonly hasGoals: boolean;
  readonly onChange: (mode: TrainingMode) => void;
  readonly compact?: boolean;
}

export const ModeSegmentedControl: React.FC<ModeSegmentedControlProps> = ({
  mode,
  hasGoals,
  onChange,
  compact = false,
}) => {
  const items: readonly { id: TrainingMode; label: string; title: string; disabled?: boolean }[] = [
    { id: 'learn', label: 'Обучение', title: 'Подсказки, пошаговый маршрут и шаблонные команды' },
    { id: 'drill', label: 'Отработка', title: 'Без подсказок и шаблонов, консоль очищается при переключении' },
    {
      id: 'exam',
      label: 'Проверка',
      title: hasGoals
        ? 'На время, без подсказок, консоль и история очищаются — результат фиксируется кнопкой «Зафиксировать»'
        : 'Для свободного полигона проверка целей недоступна',
      disabled: !hasGoals,
    },
  ];

  return (
    <div
      role="group"
      aria-label="Режим работы в лаборатории"
      className="inline-flex items-center p-0.5 rounded-md bg-[#ede7da] dark:bg-[#131210] border border-[#dfd8c8] dark:border-[#35312b]"
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          disabled={item.disabled}
          title={item.title}
          onClick={() => onChange(item.id)}
          className={`${compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1 text-xs'} font-medium rounded whitespace-nowrap transition-colors ${
            item.disabled
              ? 'opacity-40 cursor-not-allowed text-stone-400 dark:text-[#6e675d]'
              : mode === item.id
              ? item.id === 'exam'
                ? 'bg-stone-900 dark:bg-[#f5f0e6] text-stone-50 dark:text-[#131210] shadow-xs'
                : 'bg-[#fcfaf4] dark:bg-[#24211c] text-stone-900 dark:text-[#f5f0e6] shadow-xs'
              : 'text-stone-600 dark:text-[#9e9688] hover:text-stone-950 dark:hover:text-[#f5f0e6]'
          }`}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
};

interface DrillRescueControlsProps {
  readonly rescueLevel: 0 | 1 | 2;
  readonly rescueCount: number;
  readonly onRequestHelp: () => void;
  readonly onHideHelp: () => void;
  readonly darkSurface?: boolean;
}

export const DrillRescueControls: React.FC<DrillRescueControlsProps> = ({
  rescueLevel,
  rescueCount,
  onRequestHelp,
  onHideHelp,
  darkSurface = false,
}) => {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs ${
        darkSurface
          ? 'bg-[#131210] border-t border-[#2a2620] text-[#d6cfc2]'
          : 'rounded-md bg-[#f3eee2] dark:bg-[#131210] border border-[#dfd8c8] dark:border-[#35312b] text-stone-700 dark:text-[#d6cfc2]'
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="font-medium">
          {rescueLevel === 0
            ? 'Отработка без подсказок'
            : rescueLevel === 1
            ? 'Открыта текстовая подсказка (шаблонные команды скрыты)'
            : 'Открыты подсказки и шаблонные команды'}
        </span>
        {rescueCount > 0 && (
          <span className="font-mono tabular-nums text-[11px] opacity-75">
            · обращений: {rescueCount}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {rescueLevel < 2 && (
          <button
            type="button"
            onClick={onRequestHelp}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
              darkSurface
                ? 'bg-[#24211c] text-amber-300 hover:bg-[#2e2a24]'
                : 'border border-[#cfc6b4] dark:border-[#35312b] bg-[#fcfaf4] dark:bg-[#1b1916] text-stone-900 dark:text-[#f5f0e6] hover:bg-[#ede7da] dark:hover:bg-[#24211c]'
            }`}
          >
            {rescueLevel === 0 ? (
              <>
                <HelpCircle className="w-3 h-3" />
                Затык? Показать подсказку
              </>
            ) : (
              <>
                <Terminal className="w-3 h-3" />
                Показать команду этапа
              </>
            )}
          </button>
        )}
        {rescueLevel > 0 && (
          <button
            type="button"
            onClick={onHideHelp}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] whitespace-nowrap transition-colors ${
              darkSurface
                ? 'text-[#9e9688] hover:text-[#f5f0e6]'
                : 'text-stone-500 hover:text-stone-900 dark:text-[#9e9688] dark:hover:text-[#f5f0e6]'
            }`}
          >
            <Eye className="w-3 h-3" />
            Скрыть помощь
          </button>
        )}
      </div>
    </div>
  );
};

interface ExamControlBarProps {
  readonly phase: 'ready' | 'running' | 'submitted';
  readonly remainingSeconds: number;
  readonly onSubmit: () => void;
  readonly onRestart: () => void;
  readonly compact?: boolean;
  readonly hideTimer?: boolean;
}

export const ExamControlBar: React.FC<ExamControlBarProps> = ({
  phase,
  remainingSeconds,
  onSubmit,
  onRestart,
  compact = false,
  hideTimer = false,
}) => {
  const isUrgent = !hideTimer && phase === 'running' && remainingSeconds <= 60;

  return (
    <div className="inline-flex items-center gap-2 shrink-0">
      {!hideTimer && (
        <div
          className={`inline-flex items-center gap-1.5 font-mono tabular-nums font-semibold ${
            compact ? 'text-xs' : 'text-xs px-2.5 py-1 rounded-md border'
          } ${
            isUrgent
              ? 'text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/50'
              : 'text-stone-800 dark:text-[#f5f0e6] border-[#dfd8c8] dark:border-[#35312b] bg-[#f3eee2] dark:bg-[#1b1916]'
          }`}
          aria-label="Оставшееся время проверки"
        >
          <Clock className="w-3.5 h-3.5" />
          <span>{formatClock(remainingSeconds)}</span>
          {phase === 'running' && !compact && (
            <span className="font-sans font-normal text-[11px] text-stone-500 dark:text-[#9e9688]">
              · без подсказок
            </span>
          )}
        </div>
      )}

      {phase === 'running' ? (
        <button
          type="button"
          onClick={onSubmit}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-700 dark:bg-emerald-600 text-white hover:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap transition-colors"
        >
          <Flag className="w-3.5 h-3.5" />
          Зафиксировать и проверить
        </button>
      ) : (
        <button
          type="button"
          onClick={onRestart}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-[#35312b] bg-[#fcfaf4] dark:bg-[#1b1916] text-stone-800 dark:text-[#e7e1d6] hover:bg-[#ede7da] dark:hover:bg-[#24211c] whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Новая попытка
        </button>
      )}
    </div>
  );
};

interface ExamVerdictPanelProps {
  readonly verdict: ExamVerdict;
  readonly onRetry: () => void;
  readonly onReviewInLearn: () => void;
  readonly hideTimer?: boolean;
}

export const ExamVerdictPanel: React.FC<ExamVerdictPanelProps> = ({
  verdict,
  onRetry,
  onReviewInLearn,
  hideTimer = false,
}) => {
  return (
    <div
      className={`p-4 rounded-lg border space-y-3 text-xs ${
        verdict.passed
          ? 'bg-emerald-50/75 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800'
          : 'bg-rose-50/65 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-sm text-stone-900 dark:text-[#f5f0e6]">
          {verdict.passed ? (
            <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
          ) : (
            <XCircle className="w-4 h-4 text-rose-700 dark:text-rose-400" />
          )}
          <span>
            {verdict.passed
              ? 'Проверка пройдена'
              : verdict.timedOut
              ? 'Время истекло — задание не завершено'
              : 'Результат зафиксирован — есть невыполненные цели'}
          </span>
        </div>

        <div className="font-mono tabular-nums text-xs text-stone-700 dark:text-[#d6cfc2]">
          {verdict.passedCount}/{verdict.totalCount} целей
          {!hideTimer && ` · время ${formatClock(verdict.elapsedSeconds)} / ${formatClock(verdict.timeLimitSeconds)}`}
        </div>
      </div>

      <ul className="space-y-1.5 pt-1 border-t border-[#dfd8c8] dark:border-[#2a2620]">
        {verdict.goals.map((g) => (
          <li key={g.id} className="flex items-start gap-2">
            {g.passed ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
            )}
            <span
              className={
                g.passed ? 'text-emerald-900 dark:text-emerald-200' : 'text-rose-900 dark:text-rose-200'
              }
            >
              {g.label}
            </span>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-stone-900 dark:bg-[#f5f0e6] text-stone-50 dark:text-[#131210] font-medium hover:bg-stone-800 dark:hover:bg-white whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Пройти проверку заново
        </button>
        <button
          type="button"
          onClick={onReviewInLearn}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#cfc6b4] dark:border-[#35312b] bg-[#fcfaf4] dark:bg-[#1b1916] text-stone-700 dark:text-[#e7e1d6] hover:bg-[#ede7da] dark:hover:bg-[#24211c] whitespace-nowrap"
        >
          Разобрать ошибки в режиме «Обучение»
        </button>
      </div>
    </div>
  );
};

export const ExamNoticeLine: React.FC<{
  readonly phase: 'ready' | 'running' | 'submitted';
  readonly hideLockIcon?: boolean;
}> = ({ phase, hideLockIcon = false }) => (
  <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#131210] border-t border-[#2a2620] text-[11px] text-[#9e9688]">
    <span className="inline-flex items-center gap-1.5">
      {!hideLockIcon && <Lock className="w-3 h-3 text-amber-400" />}
      {phase === 'submitted'
        ? 'Попытка зафиксирована. Нажмите «Новая попытка» или переключитесь в «Обучение».'
        : 'Режим проверки: шаблонные команды и пошаговые подсказки отключены. По окончании нажмите «Зафиксировать и проверить».'}
    </span>
  </div>
);
