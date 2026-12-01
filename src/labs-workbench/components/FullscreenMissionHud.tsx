import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Lock,
  Target,
} from 'lucide-react';
import { ExamVerdictPanel, type ExamVerdict, type TrainingMode } from './TrainingModeSystem';

export interface MissionStepItem {
  readonly id: string;
  readonly index: number;
  readonly label: string;
  readonly completed: boolean;
  readonly active: boolean;
}

export interface MissionGoalItem {
  readonly id: string;
  readonly label: string;
  readonly passed: boolean;
}

interface FullscreenMissionHudProps {
  readonly scenarioKey: string;
  readonly title: string;
  readonly description: string;
  readonly mode: TrainingMode;
  readonly showLiveGoalStatus: boolean;
  readonly steps?: readonly MissionStepItem[];
  readonly goals: readonly MissionGoalItem[];
  readonly allDone: boolean;
  readonly successMessage?: string;
  readonly activeNote?: string;
  readonly verdict?: ExamVerdict | null;
  readonly onExamRetry?: () => void;
  readonly onExamReviewInLearn?: () => void;
  readonly onNextScenario?: (() => void) | null;
  readonly hideExamLocks?: boolean;
  readonly hideExamTimer?: boolean;
}

export const FullscreenMissionHud: React.FC<FullscreenMissionHudProps> = ({
  scenarioKey,
  title,
  description,
  mode,
  showLiveGoalStatus,
  steps = [],
  goals,
  allDone,
  successMessage,
  activeNote,
  verdict,
  onExamRetry,
  onExamReviewInLearn,
  onNextScenario,
  hideExamLocks = false,
  hideExamTimer = false,
}) => {
  const [expanded, setExpanded] = useState(false);

  // Auto-collapse on scenario switch; auto-expand on exam verdict so results are immediately visible
  useEffect(() => {
    setExpanded(false);
  }, [scenarioKey]);

  useEffect(() => {
    if (verdict) setExpanded(true);
  }, [verdict]);

  // Alt+T hotkey to expand/collapse compact mission brief in fullscreen
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        setExpanded((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const hasSteps = steps.length > 0 && mode !== 'exam';
  const completedSteps = steps.filter((s) => s.completed).length;
  const activeStep = steps.find((s) => s.active && !s.completed);
  const passedGoals = goals.filter((g) => g.passed).length;

  // Segment items for the compact visual progress bar
  const segments = hasSteps
    ? steps.map((s) => ({
        key: s.id,
        state: s.completed ? ('done' as const) : s.active ? ('active' as const) : ('pending' as const),
      }))
    : goals.map((g) => ({
        key: g.id,
        state: !showLiveGoalStatus ? ('locked' as const) : g.passed ? ('done' as const) : ('pending' as const),
      }));

  // Single-line compact headline for the always-visible strip
  let summaryHeadline = description;
  if (mode === 'exam') {
    if (verdict) {
      summaryHeadline = verdict.passed
        ? `Проверка пройдена (${verdict.passedCount}/${verdict.totalCount})`
        : `Результат проверки: ${verdict.passedCount}/${verdict.totalCount} целей`;
    } else {
      summaryHeadline = description;
    }
  } else if (allDone && goals.length > 0) {
    summaryHeadline = successMessage || 'Все цели сценария выполнены';
  } else if (activeStep) {
    summaryHeadline = `Этап ${activeStep.index + 1}/${steps.length}: ${activeStep.label}`;
  } else if (activeNote) {
    summaryHeadline = activeNote;
  }

  return (
    <div className="bg-[#f6f3ea] dark:bg-[#0d1628] border-b border-[#dfd8c8] dark:border-slate-800 text-stone-900 dark:text-slate-100">
      {/* Compact 1-Row Mission & Progress Bar */}
      <div className="px-3 sm:px-4 py-2 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          title="Развернуть или свернуть условие задания и прогресс (Alt+T)"
          className="flex items-center gap-2 min-w-0 flex-1 text-left group"
        >
          {mode === 'exam' && !verdict && !hideExamLocks ? (
            <Lock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
          ) : allDone && showLiveGoalStatus && goals.length > 0 ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
          ) : (
            <Target className="w-3.5 h-3.5 text-[#1e3a8a] dark:text-sky-400 shrink-0" />
          )}

          <span className="text-xs font-medium text-stone-800 dark:text-slate-100 truncate group-hover:text-stone-950 dark:group-hover:text-white transition-colors">
            {summaryHeadline}
          </span>
        </button>

        <div className="flex items-center gap-3 shrink-0">
          {/* Visual Segmented Progress Track */}
          {segments.length > 0 && (
            <div className="hidden sm:flex items-center gap-2">
              <div
                className="flex items-center gap-1 w-24 md:w-32"
                aria-label="Прогресс выполнения задания"
              >
                {segments.map((seg) => (
                  <span
                    key={seg.key}
                    className={`h-1.5 flex-1 rounded-full transition-colors ${
                      seg.state === 'done'
                        ? 'bg-emerald-600 dark:bg-emerald-400'
                        : seg.state === 'active'
                        ? 'bg-[#1e3a8a] dark:bg-sky-400'
                        : seg.state === 'locked'
                        ? 'bg-[#cfc6b4] dark:bg-slate-700'
                        : 'bg-[#dfd8c8] dark:bg-slate-800'
                    }`}
                  />
                ))}
              </div>
              <span className="text-[11px] font-mono tabular-nums text-stone-600 dark:text-slate-300 whitespace-nowrap">
                {mode === 'exam' && !showLiveGoalStatus
                  ? `Критериев: ${goals.length}`
                  : hasSteps
                  ? `Этапы ${completedSteps}/${steps.length} · Цели ${passedGoals}/${goals.length}`
                  : `Цели ${passedGoals}/${goals.length}`}
              </span>
            </div>
          )}

          {allDone && showLiveGoalStatus && onNextScenario && (
            <button
              type="button"
              onClick={onNextScenario}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-700 dark:bg-emerald-600 text-white hover:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap transition-colors"
            >
              Следующий урок →
            </button>
          )}

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            title="Показать/скрыть подробности задания (Alt+T)"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:bg-[#ede7da] dark:hover:bg-slate-800 whitespace-nowrap transition-colors"
          >
            <span>{expanded ? 'Свернуть' : 'Задание'}</span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Expandable Compact Horizontal Mission Sheet (zero horizontal console squeeze) */}
      {expanded && (
        <div className="px-3 sm:px-4 pb-3 pt-2 border-t border-[#e5decf] dark:border-slate-800/90 bg-[#fcfaf4] dark:bg-[#0b1322] max-h-[240px] overflow-y-auto space-y-2.5 text-xs">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="space-y-0.5 min-w-0 flex-1">
              <div className="font-semibold text-stone-900 dark:text-slate-100">{title}</div>
              <p className="text-stone-600 dark:text-slate-300 leading-relaxed">{description}</p>
            </div>
            <span className="text-[10.5px] font-mono text-stone-400 dark:text-slate-500 whitespace-nowrap">
              Alt+T — свернуть
            </span>
          </div>

          {mode === 'exam' && verdict && onExamRetry && onExamReviewInLearn && (
            <ExamVerdictPanel
              verdict={verdict}
              onRetry={onExamRetry}
              onReviewInLearn={onExamReviewInLearn}
              hideTimer={hideExamTimer}
            />
          )}

          <div className={`grid grid-cols-1 ${hasSteps && goals.length > 0 ? 'md:grid-cols-2' : ''} gap-3 pt-1`}>
            {hasSteps && (
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-stone-700 dark:text-slate-300 flex items-center justify-between">
                  <span>Процесс выполнения</span>
                  <span className="font-mono tabular-nums text-stone-500 dark:text-slate-400">
                    {completedSteps}/{steps.length}
                  </span>
                </div>
                <ol className="space-y-1">
                  {steps.map((s) => (
                    <li key={s.id} className="flex items-start gap-1.5 leading-snug">
                      {s.completed ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                      ) : s.active ? (
                        <ArrowRight className="w-3.5 h-3.5 text-[#1e3a8a] dark:text-sky-400 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-stone-300 dark:text-slate-600 shrink-0 mt-0.5" />
                      )}
                      <span
                        className={
                          s.completed
                            ? 'text-stone-400 dark:text-slate-500 line-through'
                            : s.active
                            ? 'text-stone-950 dark:text-white font-medium'
                            : 'text-stone-600 dark:text-slate-400'
                        }
                      >
                        <span className="font-mono tabular-nums mr-1 opacity-70">
                          {String(s.index + 1).padStart(2, '0')}.
                        </span>
                        {s.label}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {goals.length > 0 && !(mode === 'exam' && verdict) && (
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-stone-700 dark:text-slate-300 flex items-center justify-between">
                  <span>
                    {mode === 'exam' && !showLiveGoalStatus
                      ? 'Критерии проверки (оцениваются после фиксации)'
                      : 'Цели проверки'}
                  </span>
                  {showLiveGoalStatus && (
                    <span className="font-mono tabular-nums text-stone-500 dark:text-slate-400">
                      {passedGoals}/{goals.length}
                    </span>
                  )}
                </div>
                <ul className="space-y-1">
                  {goals.map((g) => (
                    <li key={g.id} className="flex items-start gap-1.5 leading-snug">
                      {!showLiveGoalStatus ? (
                        hideExamLocks ? (
                          <Circle className="w-3.5 h-3.5 text-stone-300 dark:text-slate-600 shrink-0 mt-0.5" />
                        ) : (
                          <Lock className="w-3.5 h-3.5 text-stone-400 dark:text-slate-500 shrink-0 mt-0.5" />
                        )
                      ) : g.passed ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-stone-300 dark:text-slate-600 shrink-0 mt-0.5" />
                      )}
                      <span
                        className={
                          !showLiveGoalStatus
                            ? 'text-stone-700 dark:text-slate-300'
                            : g.passed
                            ? 'text-emerald-800 dark:text-emerald-300 font-medium'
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
        </div>
      )}
    </div>
  );
};
