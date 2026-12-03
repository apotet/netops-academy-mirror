import { useState, type ReactNode } from 'react';
import type { TrainingMode } from './TrainingModeSystem';
import { taskButton, WorkbenchTaskCondition } from './WorkbenchTaskSummary';

interface MissionStep {
  readonly number: number;
  readonly total: number;
  readonly label: string;
  readonly command?: string;
  readonly actions?: ReactNode;
}

interface MissionGoal {
  readonly id: string;
  readonly label: string;
  readonly passed: boolean;
}

type MissionView = 'task' | 'step' | 'goals';

interface FullscreenMissionHudProps {
  readonly description: string;
  readonly brief?: string;
  readonly mode: TrainingMode;
  readonly step?: MissionStep;
  readonly stepsComplete: boolean;
  readonly goals: readonly MissionGoal[];
  readonly onNextScenario?: () => void;
}

export function FullscreenMissionHud({
  description, brief, mode, step, stepsComplete, goals, onNextScenario,
}: FullscreenMissionHudProps) {
  const [view, setView] = useState<MissionView>('task');
  const segments: readonly (readonly [MissionView, string])[] = mode === 'learn'
    ? [['task', 'Задание'], ['step', 'Этап'], ['goals', 'Цели проверки']]
    : [['task', 'Задание'], ['goals', 'Цели проверки']];
  const passed = goals.filter((goal) => goal.passed).length;
  const task = brief === undefined
    ? <p title={description} className="line-clamp-2 break-words leading-4">{description}</p>
    : <WorkbenchTaskCondition brief={brief} description={description} />;

  return (
    <section aria-label="Контекст полноэкранного терминала"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#dfd8c8] bg-[#f6f3ea] px-3 py-1.5 text-xs text-stone-800 dark:border-slate-800 dark:bg-[#0d1628] dark:text-slate-100">
      {mode === 'exam' ? (
        <>
          <strong className="shrink-0">Задание</strong>
          <div className="min-w-0 flex-1">{task}</div>
        </>
      ) : (
        <>
          <div role="group" aria-label="Контекст задания"
            className="flex shrink-0 rounded-md border border-[#dfd8c8] bg-[#ede7da] p-0.5 dark:border-slate-700 dark:bg-slate-800">
            {segments.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}
                className="whitespace-nowrap rounded px-2 py-1 text-[11px] font-semibold text-stone-700 hover:bg-[#f6f3ea] aria-pressed:bg-[#fcfaf4] aria-pressed:text-[#1e3a8a] aria-pressed:shadow-xs dark:text-slate-300 dark:hover:bg-slate-700 dark:aria-pressed:bg-slate-950 dark:aria-pressed:text-sky-300">
                {label}
              </button>
            ))}
          </div>
          <div className="order-last min-w-0 flex-1 basis-48 sm:order-none">
            {view === 'task' && task}
            {view === 'step' && (step ? (
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 sm:flex-nowrap">
                <p title={step.label} className="min-w-0 flex-1 basis-full line-clamp-2 break-words sm:basis-auto leading-4">
                  <strong className="font-semibold tabular-nums">Этап {step.number}/{step.total}</strong> · {step.label}
                </p>
                {step.command && (
                  <code title={step.command} className="max-w-[45%] shrink-0 truncate rounded bg-[#ede7da] px-1.5 py-0.5 dark:bg-slate-800">
                    {step.command}
                  </code>
                )}
                {step.actions}
              </div>
            ) : (
              <p>{stepsComplete ? 'Все этапы выполнены' : 'Для этого сценария нет подсказок по этапам'}</p>
            ))}
            {view === 'goals' && (goals.length > 0 ? (
              <div className="flex min-w-0 items-center gap-2">
                <strong aria-label={`Выполнено целей: ${passed} из ${goals.length}`} className="shrink-0 tabular-nums">
                  {passed}/{goals.length}
                </strong>
                <ul aria-label="Критерии проверки" className="flex min-w-0 items-center gap-1 overflow-x-auto p-0.5">
                  {goals.map((goal, index) => {
                    const status = `${goal.label} · ${goal.passed ? 'Выполнено' : 'Ожидает выполнения'}`;
                    return (
                      <li key={goal.id} tabIndex={0} title={status} aria-label={`Цель ${index + 1}. ${status}`}
                        className={`shrink-0 rounded border px-1.5 py-0.5 font-mono tabular-nums ${
                          goal.passed
                            ? 'border-emerald-200 text-emerald-800 dark:border-emerald-800 dark:text-emerald-300'
                            : 'border-[#dfd8c8] text-stone-700 dark:border-slate-700 dark:text-slate-200'
                        }`}>
                        <span aria-hidden="true">{goal.passed ? '✓' : '○'} {index + 1}</span>
                      </li>
                    );
                  })}
                </ul>
                {passed === goals.length && onNextScenario && (
                  <button type="button" className={taskButton} onClick={onNextScenario}>Следующий урок →</button>
                )}
              </div>
            ) : <p>Для этого сценария нет целей проверки</p>)}
          </div>
          {mode === 'drill' && step && (
            <button type="button" className={`${taskButton} ml-auto`} aria-expanded={view === 'step'}
              onClick={() => setView(view === 'step' ? 'task' : 'step')}>
              {view === 'step' ? 'Скрыть этап' : 'Показать этап'}
            </button>
          )}
        </>
      )}
    </section>
  );
}
