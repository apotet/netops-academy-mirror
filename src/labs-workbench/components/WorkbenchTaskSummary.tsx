import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

interface GoalStatus {
  readonly id: string;
  readonly label: string;
  readonly passed: boolean;
  readonly failHint?: string;
}

export const taskButton = 'inline-flex shrink-0 items-center gap-1 rounded border border-[#cfc6b4] bg-[#fcfaf4] px-2 py-1 text-[11px] font-medium text-stone-700 hover:bg-[#ede7da] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';

export function WorkbenchTaskCondition({ brief, description }: { brief: string; description: string }) {
  const hasLegend = description.trim() !== '' && description.trim() !== brief.trim();
  return (
    <div className="relative min-w-0 break-words text-stone-700 dark:text-slate-200">
      <p className={hasLegend ? 'pr-6' : undefined}>{brief}</p>
      {hasLegend && (
        <details className="group">
          <summary
            aria-label="Подробный контекст"
            title="Подробный контекст"
            className="absolute right-0 top-0 cursor-pointer list-none rounded p-0.5 hover:bg-[#ede7da] dark:hover:bg-slate-800 [&::-webkit-details-marker]:hidden"
          >
            <ChevronDown aria-hidden="true" size={13} className="group-open:rotate-180" />
          </summary>
          <p className="mt-1.5 max-h-40 overflow-y-auto border-t border-[#ece5d7] pt-1.5 text-stone-600 dark:border-slate-800 dark:text-slate-300 md:max-h-none">
            {description}
          </p>
        </details>
      )}
    </div>
  );
}

export function WorkbenchTaskSummary({
  id, description, brief, goals, showStatus, passedCount, children,
}: {
  id: string;
  description: string;
  brief?: string;
  goals: readonly GoalStatus[];
  showStatus: boolean;
  passedCount: number;
  children: ReactNode;
}) {
  const [detailId, setDetailId] = useState<string>();
  const detail = goals.find((goal) => goal.id === detailId);
  const activeAlerts = showStatus ? goals.filter((goal) => !goal.passed && goal.failHint) : [];
  const status = (goal: GoalStatus) => !showStatus ? 'Критерий проверки' : goal.passed ? 'Выполнено' : 'Есть расхождение';
  return (
    <section id={id} aria-label="Задание и цели" tabIndex={-1}
      className="shrink-0 rounded-lg border border-[#dfd8c8] bg-[#fcfaf4] px-3 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h2 className="font-semibold text-stone-900 dark:text-slate-100">
          Задание и цели{showStatus && goals.length > 0 && ` (${passedCount}/${goals.length})`}
        </h2>
        {goals.length > 0 && (
          <div className="flex flex-wrap gap-1" role="group" aria-label="Состояние целей">
            {goals.map((goal, index) => {
              const explanation = `${status(goal)} · ${goal.label}`;
              return (
                <button key={goal.id} type="button" title={explanation} aria-label={`Цель ${index + 1}: ${explanation}`}
                  aria-pressed={detailId === goal.id}
                  onClick={() => setDetailId(detailId === goal.id ? undefined : goal.id)}
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono tabular-nums aria-pressed:ring-1 ${
                    showStatus && goal.passed
                      ? 'border-emerald-200 text-emerald-800 dark:border-emerald-800 dark:text-emerald-300'
                      : showStatus && goal.failHint
                      ? 'border-amber-300 text-amber-800 dark:border-amber-700 dark:text-amber-300'
                      : 'border-[#dfd8c8] text-stone-600 dark:border-slate-700 dark:text-slate-300'
                  }`}>
                  {index + 1}{showStatus && <span aria-hidden="true">{goal.passed ? '✓' : '○'}</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {detail && (
        <p className="mt-1 text-stone-700 dark:text-slate-200">
          {status(detail)} · {detail.label}
          {showStatus && !detail.passed && detail.failHint ? ` — ${detail.failHint}` : ''}
        </p>
      )}
      {activeAlerts.length > 0 && (
        <div role="status" className="mt-1.5 space-y-1 rounded border border-amber-300/80 bg-amber-50/90 px-2 py-1 text-[11px] text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
          {activeAlerts.map((alert) => (
            <p key={alert.id}>{alert.failHint}</p>
          ))}
        </div>
      )}
      {brief !== undefined ? (
        <div className="mt-1">
          <WorkbenchTaskCondition brief={brief} description={description} />
        </div>
      ) : (
        <details className="group mt-1.5 text-stone-600 dark:text-slate-300">
          <summary className="flex cursor-pointer list-none items-start gap-1 [&::-webkit-details-marker]:hidden">
            <span className="line-clamp-2 group-open:line-clamp-none">{description}</span>
            <ChevronDown aria-hidden="true" size={13} className="mt-0.5 shrink-0 group-open:rotate-180" />
          </summary>
        </details>
      )}
      {children}
    </section>
  );
}

export function TaskSteps({
  steps, active, command, action, detail, note,
}: {
  steps: readonly { id: string; instruction: string; completed: boolean }[];
  active?: string;
  command?: string;
  action?: ReactNode;
  detail?: string;
  note?: string;
}) {
  const current = steps.find((step) => step.id === active);
  if (!steps.length) return null;
  return (
    <div className="mt-2 border-t border-[#ece5d7] pt-2 dark:border-slate-800">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p title={current?.instruction} className="min-w-0 flex-1 basis-44 truncate font-medium text-stone-800 dark:text-slate-100">
          {current ? `Шаг ${steps.indexOf(current) + 1}/${steps.length} · ${current.instruction}` : 'Все шаги выполнены'}
        </p>
        {command && (
          <code title={command} className="max-w-full truncate rounded bg-[#ede7da] px-1.5 py-1 text-[11px] dark:bg-slate-800">{command}</code>
        )}
        {action}
      </div>
      {note && <p className="mt-1 text-amber-800 dark:text-amber-300">{note}</p>}
      <details className="group mt-1.5">
        <summary className={`${taskButton} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
          Все шаги <ChevronDown size={12} className="group-open:rotate-180" />
        </summary>
        <ol className="mt-2 max-h-52 space-y-1 overflow-y-auto text-stone-700 dark:text-slate-200">
          {steps.map((step, index) => (
            <li key={step.id} aria-current={step.id === active ? 'step' : undefined}>
              <span className="mr-1.5 font-mono">{step.completed ? '✓' : `${index + 1}.`}</span>
              {step.instruction}
              {step.id === active && detail && <p className="ml-5 mt-0.5 text-stone-600 dark:text-slate-400">{detail}</p>}
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}

export function WorkbenchInspector<Id extends string>({
  tabs, active, onSelect, children,
}: {
  tabs: readonly (readonly [Id, string])[];
  active: Id;
  onSelect: (id: Id) => void;
  children: ReactNode;
}) {
  return (
    <section aria-label="Инспектор" className="overflow-hidden rounded-lg border border-[#dfd8c8] bg-[#fcfaf4] dark:border-slate-800 dark:bg-slate-900">
      <div role="group" aria-label="Вкладки инспектора" className="flex flex-nowrap overflow-x-auto border-b border-[#dfd8c8] px-1 dark:border-slate-800">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={active === id} onClick={() => onSelect(id)}
            className={`flex-1 shrink-0 whitespace-nowrap border-b-2 px-1.5 py-2 text-xs font-medium transition-colors ${
              active === id
                ? 'border-[#1e3a8a] text-stone-900 dark:border-sky-400 dark:text-slate-100'
                : 'border-transparent text-stone-600 hover:text-stone-950 dark:text-slate-400 dark:hover:text-slate-200'
            }`}>
            {label}
          </button>
        ))}
      </div>
      <div className="max-h-[340px] overflow-auto p-4 text-xs">{children}</div>
    </section>
  );
}
