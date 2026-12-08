export interface LabNavItem<Id extends string = string> {
  readonly id: Id;
  readonly label: string;
  readonly navSubtitle?: string;
  readonly accent?: boolean;
}

interface LabNavigationProps<Id extends string> {
  readonly labs: readonly LabNavItem<Id>[];
  readonly activeLab: Id;
  readonly onSelect: (id: Id) => void;
  readonly inDrawer?: boolean;
  readonly singleLineScroll?: boolean;
}

export function LabNavigation<Id extends string>({
  labs,
  activeLab,
  onSelect,
  inDrawer,
  singleLineScroll,
}: LabNavigationProps<Id>) {
  return (
    <nav
      aria-label="Выбор инженерной лаборатории"
      role="tablist"
      className={inDrawer
        ? 'grid grid-cols-2 gap-1.5'
        : `flex min-w-0 ${singleLineScroll ? 'flex-nowrap' : 'flex-wrap lg:flex-nowrap'} items-center gap-1 p-1 rounded-lg bg-[#ede7da] dark:bg-[#131210] border border-[#dfd8c8] dark:border-[#35312b]`}
    >
      {labs.map(({ id, label, navSubtitle, accent }) => {
        const isActive = activeLab === id;
        const toneClass = isActive
          ? accent
            ? 'bg-[#fcfaf4] dark:bg-[#26231e] text-[#1e3a8a] dark:text-[#93c5fd] border border-[#c7d4ec] dark:border-[#3b5984] shadow-xs font-semibold'
            : 'bg-[#fcfaf4] dark:bg-[#26231e] text-stone-950 dark:text-[#f5f0e6] border border-transparent dark:border-[#3d3831] shadow-xs'
          : accent
          ? 'bg-[#ecf0fa]/85 dark:bg-[#1b1916] text-[#1e3a8a] dark:text-[#93c5fd] border border-[#c7d4ec]/90 dark:border-[#2e3b52] hover:bg-[#e2e9f8] dark:hover:bg-[#24211c]'
          : 'text-stone-600 dark:text-[#bfb7a9] border border-transparent hover:bg-[#fcfaf4]/60 hover:text-stone-950 dark:hover:bg-[#1e1c18] dark:hover:text-[#f5f0e6]';

        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelect(id)}
            className={`inline-flex items-center rounded-md text-xs font-medium transition-colors ${
              inDrawer ? 'px-2.5 py-2 text-left gap-1' : 'px-2.5 py-1.5 whitespace-nowrap shrink-0 gap-1'
            } ${toneClass}`}
          >
            <span>{label}</span>
            {navSubtitle && (
              <span
                className={`text-[11px] font-medium ${
                  isActive
                    ? 'text-[#1e3a8a]/85 dark:text-[#9ec1f5]'
                    : 'text-[#1e3a8a]/75 dark:text-[#8cb4f0]/80'
                }`}
              >
                · {navSubtitle}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
