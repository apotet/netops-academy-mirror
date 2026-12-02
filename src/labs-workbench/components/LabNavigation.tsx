interface LabNavigationProps<Id extends string> {
  readonly labs: readonly { id: Id; label: string }[];
  readonly activeLab: Id;
  readonly onSelect: (id: Id) => void;
  readonly inDrawer?: boolean;
}

export function LabNavigation<Id extends string>({ labs, activeLab, onSelect, inDrawer }: LabNavigationProps<Id>) {
  return (
    <nav
      aria-label="Выбор инженерной лаборатории"
      role="tablist"
      className={inDrawer
        ? 'grid grid-cols-2 gap-1.5'
        : 'flex min-w-0 flex-wrap items-center gap-1 p-1 rounded-lg bg-[#ede7da] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-700'}
    >
      {labs.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={activeLab === id}
          onClick={() => onSelect(id)}
          className={`rounded-md text-xs font-medium transition-colors ${inDrawer ? 'px-2.5 py-2 text-left' : 'px-2.5 py-1.5 whitespace-nowrap'} ${
            activeLab === id
              ? 'bg-[#fcfaf4] dark:bg-slate-700 text-stone-950 dark:text-white shadow-xs'
              : 'text-stone-600 dark:text-slate-300 hover:bg-[#fcfaf4]/60 hover:text-stone-950 dark:hover:bg-slate-800 dark:hover:text-white'
          }`}
        >
          {label}
        </button>
      ))}
    </nav>
  );
}
