import React, { useEffect } from 'react';
import {
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  ExamControlBar,
  ModeSegmentedControl,
  type TrainingMode,
} from './TrainingModeSystem';

export interface CockpitDockTab {
  readonly id: string;
  readonly label: string;
}

interface ConsoleCockpitOverlayProps {
  readonly labName: string;
  readonly scenarioSelector: React.ReactNode;
  readonly mode: TrainingMode;
  readonly hasGoals: boolean;
  readonly onModeChange: (mode: TrainingMode) => void;
  readonly examPhase: 'ready' | 'running' | 'submitted';
  readonly remainingSeconds: number;
  readonly onExamSubmit: () => void;
  readonly onExamRestart: () => void;
  readonly onReset: () => void;
  readonly onExit: () => void;
  readonly dockOpen: boolean;
  readonly onToggleDock: () => void;
  readonly dockTabs: readonly CockpitDockTab[];
  readonly activeDockTab: string;
  readonly onSelectDockTab: (tabId: string) => void;
  readonly missionStrip?: React.ReactNode;
  readonly terminalPane: React.ReactNode;
  readonly dockContent: React.ReactNode;
  readonly mobileDockTitle?: string;
  readonly hideExamTimer?: boolean;
}

export const ConsoleCockpitOverlay: React.FC<ConsoleCockpitOverlayProps> = ({
  labName,
  scenarioSelector,
  mode,
  hasGoals,
  onModeChange,
  examPhase,
  remainingSeconds,
  onExamSubmit,
  onExamRestart,
  onReset,
  onExit,
  dockOpen,
  onToggleDock,
  dockTabs,
  activeDockTab,
  onSelectDockTab,
  missionStrip,
  terminalPane,
  dockContent,
  mobileDockTitle = 'Панель',
  hideExamTimer = false,
}) => {
  // Lock body scroll and register cockpit hotkeys: Esc exits fullscreen, Ctrl/Cmd+B toggles side dock
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onExit();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        onToggleDock();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleGlobalKeyDown);
    };
  }, [onExit, onToggleDock]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Полноэкранная консоль · ${labName}`}
      className="fixed inset-0 z-50 h-screen w-screen flex flex-col overflow-hidden bg-[#060b14] text-stone-900 dark:text-slate-100"
    >
      {/* Slim 48px Cockpit Command Bar */}
      <header className="shrink-0 min-h-12 px-3 sm:px-4 py-1.5 flex flex-wrap items-center justify-between gap-2.5 bg-[#fcfaf4] dark:bg-[#0b1322] border-b border-[#dfd8c8] dark:border-slate-800">
        {/* Left: Lab Identifier + Inline Scenario Picker */}
        <div className="flex items-center gap-2.5 min-w-0 max-w-full sm:max-w-[40%]">
          <span
            className="text-xs font-bold tracking-tight text-stone-900 dark:text-slate-100 whitespace-nowrap shrink-0"
            style={{ fontFamily: "'Fraunces', Georgia, serif" }}
          >
            {labName}
          </span>
          <span className="text-stone-300 dark:text-slate-700 select-none" aria-hidden="true">
            /
          </span>
          <div className="min-w-0 flex-1">{scenarioSelector}</div>
        </div>

        {/* Center: 3-Mode Switcher + Timed Exam Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <ModeSegmentedControl
            mode={mode}
            hasGoals={hasGoals}
            onChange={onModeChange}
            compact
          />
          {mode === 'exam' && (
            <ExamControlBar
              phase={examPhase}
              remainingSeconds={remainingSeconds}
              onSubmit={onExamSubmit}
              onRestart={onExamRestart}
              compact
              hideTimer={hideExamTimer}
            />
          )}
        </div>

        {/* Right: Dock Controls + Reset + Exit Fullscreen */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Quick Dock Tab Switchers on Desktop */}
          <div className="hidden xl:flex items-center p-0.5 rounded-md bg-[#ede7da] dark:bg-slate-800/90 border border-[#dfd8c8] dark:border-slate-700">
            {dockTabs.map((tab) => {
              const isActive = dockOpen && activeDockTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (!dockOpen) onToggleDock();
                    onSelectDockTab(tab.id);
                  }}
                  className={`px-2 py-1 text-[11px] font-medium rounded whitespace-nowrap transition-colors ${
                    isActive
                      ? 'bg-[#fcfaf4] dark:bg-slate-900 text-stone-950 dark:text-white shadow-xs'
                      : 'text-stone-600 dark:text-slate-400 hover:text-stone-950 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleDock}
            title="Показать или скрыть боковую панель (Ctrl+B)"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-800 dark:text-slate-200 hover:bg-[#ede7da] dark:hover:bg-slate-800 whitespace-nowrap transition-colors"
          >
            {dockOpen ? (
              <>
                <PanelRightClose className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Скрыть панель</span>
              </>
            ) : (
              <>
                <PanelRightOpen className="w-3.5 h-3.5" />
                <span>{mobileDockTitle}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onReset}
            title="Сбросить стенд"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-800 dark:text-slate-200 hover:bg-[#ede7da] dark:hover:bg-slate-800 whitespace-nowrap transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Сброс</span>
          </button>

          <button
            type="button"
            onClick={onExit}
            title="Выйти из полноэкранного режима (Esc)"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#1e3a8a] dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-[#1e40af] dark:hover:bg-white whitespace-nowrap transition-colors"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            <span>Выйти</span>
            <kbd className="hidden sm:inline text-[10px] font-mono opacity-75 ml-0.5">Esc</kbd>
          </button>
        </div>
      </header>

      {/* Main Split Workspace: Compact Mission HUD + Full-Height Console Left, Collapsible Side Panel Right */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {/* Primary Terminal Stage (expands to 100% when side panel is collapsed) */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#080e1a]">
          {missionStrip && <div className="shrink-0">{missionStrip}</div>}
          {terminalPane}
        </div>

        {/* Desktop Side-by-Side Collapsible Engineering Dock */}
        {dockOpen && (
          <aside
            aria-label="Боковая панель задания и инспектора"
            className="hidden lg:flex lg:flex-col w-[420px] xl:w-[470px] 2xl:w-[520px] shrink-0 h-full border-l border-[#dfd8c8] dark:border-slate-800 bg-[#fcfaf4] dark:bg-[#0b1322] overflow-hidden"
          >
            <div className="shrink-0 flex items-center justify-between gap-2 px-3 pt-2 border-b border-[#dfd8c8] dark:border-slate-800 bg-[#f3eee2] dark:bg-[#0e182a]">
              <div className="flex items-center gap-1 overflow-x-auto">
                {dockTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onSelectDockTab(tab.id)}
                    className={`px-3 py-2 text-xs font-medium border-b-2 whitespace-nowrap transition-colors ${
                      activeDockTab === tab.id
                        ? 'border-[#1e3a8a] dark:border-sky-400 text-stone-950 dark:text-white'
                        : 'border-transparent text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="text-[10px] font-mono font-semibold text-stone-700 dark:text-slate-300 bg-[#e6dfd0] dark:bg-slate-800 px-1.5 py-0.5 rounded border border-[#cfc6b4] dark:border-slate-700 whitespace-nowrap">Ctrl+B</span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">{dockContent}</div>
          </aside>
        )}

        {/* Mobile / Tablet Slide-Over Drawer for Tasks & Hints (< lg) */}
        {dockOpen && (
          <div className="lg:hidden fixed inset-x-0 bottom-0 top-12 z-20 flex justify-end bg-slate-950/60 backdrop-blur-[1px]">
            <aside
              aria-label="Мобильная панель задания"
              className="w-full max-w-[440px] h-full flex flex-col bg-[#fcfaf4] dark:bg-[#0b1322] border-l border-[#dfd8c8] dark:border-slate-800 shadow-2xl overflow-hidden"
            >
              <div className="shrink-0 flex items-center justify-between gap-2 px-3 pt-2 border-b border-[#dfd8c8] dark:border-slate-800 bg-[#f3eee2] dark:bg-[#0e182a]">
                <div className="flex items-center gap-1 overflow-x-auto">
                  {dockTabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => onSelectDockTab(tab.id)}
                      className={`px-2.5 py-2 text-xs font-medium border-b-2 whitespace-nowrap transition-colors ${
                        activeDockTab === tab.id
                          ? 'border-[#1e3a8a] dark:border-sky-400 text-stone-950 dark:text-white'
                          : 'border-transparent text-stone-500 dark:text-slate-400'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onToggleDock}
                  aria-label="Закрыть панель"
                  className="p-1.5 rounded text-stone-500 hover:text-stone-900 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">{dockContent}</div>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
};
