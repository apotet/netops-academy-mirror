import React, { useEffect, useState } from 'react';
import {
  CheckSquare,
  Download,
  Menu,
  Moon,
  Network,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Terminal as TerminalIcon,
  X,
} from 'lucide-react';

export type MobileDockTabId = 'terminal' | 'topology' | 'tasks' | 'inspector';

export interface MobileDeviceTab {
  readonly id: string;
  readonly label: string;
  readonly isHost?: boolean;
}

export interface MobileStudioMenuProps {
  readonly activeLabTab: string;
  readonly labItems: readonly { id: string; label: string }[];
  readonly onSwitchLabTab: (tabId: string) => void;
  readonly isDark: boolean;
  readonly onToggleTheme: () => void;
  readonly zipHref: string;
}

/** Reactive matchMedia hook for mobile layout (< 768px). */
export function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < 768;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  return isMobile;
}

/**
 * Tracks window.visualViewport height so the mobile shell never gets squished
 * into a tiny sliver when an iOS/Android soft keyboard opens.
 */
export function useVisualViewportHeight(): { viewportHeight: number | null; keyboardOpen: boolean } {
  const [state, setState] = useState<{ viewportHeight: number | null; keyboardOpen: boolean }>(() => {
    if (typeof window === 'undefined') return { viewportHeight: null, keyboardOpen: false };
    const vv = window.visualViewport;
    return {
      viewportHeight: vv ? Math.round(vv.height) : window.innerHeight,
      keyboardOpen: false,
    };
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;
    const handleResize = () => {
      const h = vv ? Math.round(vv.height) : window.innerHeight;
      const kbOpen = vv ? window.innerHeight - vv.height > 120 : false;
      setState({ viewportHeight: h, keyboardOpen: kbOpen });
    };
    handleResize();
    if (vv) {
      vv.addEventListener('resize', handleResize);
      vv.addEventListener('scroll', handleResize);
    }
    window.addEventListener('resize', handleResize);
    return () => {
      if (vv) {
        vv.removeEventListener('resize', handleResize);
        vv.removeEventListener('scroll', handleResize);
      }
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  return state;
}

interface MobileLabShellProps {
  readonly scenarioTitle: string;
  readonly deviceTabs: readonly MobileDeviceTab[];
  readonly activeDeviceId: string;
  readonly onSelectDevice: (id: string) => void;
  readonly activeDockTab: MobileDockTabId;
  readonly onChangeDockTab: (tab: MobileDockTabId) => void;
  readonly goalsBadge?: string;
  readonly drawerContent: React.ReactNode;
  readonly studioMenu?: MobileStudioMenuProps;
  readonly onReset: () => void;
  readonly children: React.ReactNode;
}

export const MobileLabShell: React.FC<MobileLabShellProps> = ({
  scenarioTitle,
  deviceTabs,
  activeDeviceId,
  onSelectDevice,
  activeDockTab,
  onChangeDockTab,
  goalsBadge,
  drawerContent,
  studioMenu,
  onReset,
  children,
}) => {
  const { viewportHeight, keyboardOpen } = useVisualViewportHeight();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const shellStyle: React.CSSProperties = viewportHeight
    ? { height: `${viewportHeight}px` }
    : { height: '100dvh' };

  return (
    <div
      style={shellStyle}
      className="fixed inset-x-0 top-0 z-30 flex flex-col w-full overflow-hidden bg-[#f6f3ea] dark:bg-[#07111f] text-stone-900 dark:text-slate-100"
    >
      {/* Top Chrome: Strictly max 2 compact rows */}
      <header className="shrink-0 bg-[#fcfaf4] dark:bg-[#0b1322] border-b border-[#dfd8c8] dark:border-slate-800">
        {/* Row 1: Scenario Title + Hamburger Menu Button */}
        <div className="flex items-center justify-between gap-2 px-3 h-10">
          <span className="text-[13px] font-semibold tracking-tight text-stone-900 dark:text-slate-100 truncate">
            {scenarioTitle}
          </span>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Открыть меню лаборатории"
            className="inline-flex items-center justify-center min-w-[40px] min-h-[36px] -mr-1.5 rounded-md text-stone-700 dark:text-slate-200 hover:bg-[#ede7da] dark:hover:bg-slate-800 shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>

        {/* Row 2: Device Console Switcher Tabs */}
        <div
          role="tablist"
          aria-label="Устройства стенда"
          className="flex items-center gap-1.5 px-3 pb-1.5 h-[34px] overflow-x-auto no-scrollbar"
        >
          {deviceTabs.map((tab) => {
            const isActive = tab.id === activeDeviceId;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => onSelectDevice(tab.id)}
                className={`px-2.5 py-1 text-[11.5px] font-mono font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? tab.isHost
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[#1e3a8a] dark:bg-sky-600 text-white'
                    : 'bg-[#ede7da] dark:bg-slate-800/90 text-stone-700 dark:text-slate-300'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Active Workspace View (~82%+ of screen height) */}
      <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {children}
      </main>

      {/* Fixed Bottom 4-Icon Dock (auto-collapses while soft keyboard is open to keep terminal roomy) */}
      {!keyboardOpen && (
        <nav
          aria-label="Навигация лаборатории"
          className="shrink-0 grid grid-cols-4 h-[54px] bg-[#fcfaf4] dark:bg-[#0b1322] border-t border-[#dfd8c8] dark:border-slate-800"
        >
          {(
            [
              { id: 'terminal', label: 'Терминал', Icon: TerminalIcon },
              { id: 'topology', label: 'Схема', Icon: Network },
              { id: 'tasks', label: 'Задачи', Icon: CheckSquare, badge: goalsBadge },
              { id: 'inspector', label: 'Инспектор', Icon: SlidersHorizontal },
            ] as ReadonlyArray<{
              id: MobileDockTabId;
              label: string;
              Icon: React.ComponentType<{ className?: string }>;
              badge?: string;
            }>
          ).map(({ id, label, Icon, badge }) => {
            const active = activeDockTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangeDockTab(id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition-colors ${
                  active
                    ? 'text-[#1e3a8a] dark:text-sky-400'
                    : 'text-stone-500 dark:text-slate-400'
                }`}
              >
                <div className="relative flex items-center justify-center">
                  <Icon className="w-[18px] h-[18px]" />
                  {badge && (
                    <span className="absolute -top-1.5 -right-5 px-1 py-px text-[9px] font-mono tabular-nums font-semibold rounded bg-[#1e3a8a] dark:bg-sky-600 text-white leading-tight">
                      {badge}
                    </span>
                  )}
                </div>
                <span className="whitespace-nowrap">{label}</span>
                {active && (
                  <span className="absolute top-0 inset-x-4 h-[2px] rounded-b bg-[#1e3a8a] dark:bg-sky-400" />
                )}
              </button>
            );
          })}
        </nav>
      )}

      {/* Slide-Over Hamburger Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-[1px]"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            aria-label="Меню стенда"
            className="w-[86vw] max-w-[340px] h-full flex flex-col bg-[#fcfaf4] dark:bg-[#0b1322] border-l border-[#dfd8c8] dark:border-slate-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 flex items-center justify-between px-4 h-12 border-b border-[#dfd8c8] dark:border-slate-800">
              <span
                className="text-sm font-bold text-stone-900 dark:text-slate-100"
                style={{ fontFamily: "'Fraunces', Georgia, serif" }}
              >
                NetOps Academy
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Закрыть меню"
                className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] -mr-2 rounded-md text-stone-500 hover:text-stone-900 dark:text-slate-400 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-5 text-xs">
              {/* Lab Switcher */}
              {studioMenu && (
                <div className="space-y-2">
                  <div className="font-semibold text-stone-700 dark:text-slate-300">Лаборатория</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {studioMenu.labItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          studioMenu.onSwitchLabTab(item.id);
                          setDrawerOpen(false);
                        }}
                        className={`px-2.5 py-2 text-left text-xs font-medium rounded-md border transition-colors truncate ${
                          studioMenu.activeLabTab === item.id
                            ? 'bg-[#1e3a8a] dark:bg-sky-600 text-white border-[#1e3a8a] dark:border-sky-600'
                            : 'bg-[#f3eee2] dark:bg-slate-900 text-stone-700 dark:text-slate-200 border-[#dfd8c8] dark:border-slate-800'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Lab-Specific Controls (Mastery Tiers, Scenario Picker, Training Mode) */}
              <div onClick={(e) => {
                const target = e.target as HTMLElement;
                if (target.closest('[data-close-drawer="true"]')) {
                  setDrawerOpen(false);
                }
              }}>
                {drawerContent}
              </div>

              {/* Utilities: Theme, ZIP, Reset */}
              <div className="pt-3 border-t border-[#dfd8c8] dark:border-slate-800 space-y-2">
                {studioMenu && (
                  <button
                    type="button"
                    onClick={studioMenu.onToggleTheme}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#f3eee2] dark:bg-slate-900 text-stone-800 dark:text-slate-100 font-medium"
                  >
                    <span className="inline-flex items-center gap-2">
                      {studioMenu.isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                      {studioMenu.isDark ? 'Бежевая тема' : 'Тёмная консоль'}
                    </span>
                  </button>
                )}

                {studioMenu && (
                  <a
                    href={studioMenu.zipHref}
                    download="netops-labs-prototype.zip"
                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#f3eee2] dark:bg-slate-900 text-stone-800 dark:text-slate-100 font-medium"
                  >
                    <Download className="w-4 h-4" />
                    Скачать ZIP
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onReset();
                    setDrawerOpen(false);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2.5 rounded-md border border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 font-medium"
                >
                  <RotateCcw className="w-4 h-4" />
                  Сбросить стенд
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};

interface MobileTerminalQuickKeysProps {
  readonly onTab: () => void;
  readonly onHelp: () => void;
  readonly onUp: () => void;
  readonly onDown: () => void;
  readonly onStep: () => void;
  readonly showHelpKey?: boolean;
  readonly stepDisabled?: boolean;
  readonly disabled?: boolean;
}

export const MobileTerminalQuickKeys: React.FC<MobileTerminalQuickKeysProps> = ({
  onTab,
  onHelp,
  onUp,
  onDown,
  onStep,
  showHelpKey = true,
  stepDisabled = false,
  disabled = false,
}) => (
  <div className="shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 bg-[#0e1729] border-t border-slate-800 overflow-x-auto">
    <button
      type="button"
      disabled={disabled}
      onClick={onTab}
      className="px-2.5 py-1.5 min-h-[34px] text-xs font-mono font-medium rounded bg-slate-800 text-slate-200 active:bg-slate-700 whitespace-nowrap disabled:opacity-40"
    >
      Tab
    </button>
    {showHelpKey && (
      <button
        type="button"
        disabled={disabled}
        onClick={onHelp}
        className="px-2.5 py-1.5 min-h-[34px] text-xs font-mono font-medium rounded bg-slate-800 text-slate-200 active:bg-slate-700 whitespace-nowrap disabled:opacity-40"
      >
        ?
      </button>
    )}
    <button
      type="button"
      disabled={disabled}
      onClick={onUp}
      aria-label="Предыдущая команда"
      className="px-2.5 py-1.5 min-h-[34px] text-xs font-mono font-medium rounded bg-slate-800 text-slate-200 active:bg-slate-700 whitespace-nowrap disabled:opacity-40"
    >
      ↑
    </button>
    <button
      type="button"
      disabled={disabled}
      onClick={onDown}
      aria-label="Следующая команда"
      className="px-2.5 py-1.5 min-h-[34px] text-xs font-mono font-medium rounded bg-slate-800 text-slate-200 active:bg-slate-700 whitespace-nowrap disabled:opacity-40"
    >
      ↓
    </button>
    <button
      type="button"
      disabled={disabled || stepDisabled}
      onClick={onStep}
      className="ml-auto px-3 py-1.5 min-h-[34px] text-xs font-medium rounded bg-sky-700 text-white active:bg-sky-600 whitespace-nowrap disabled:opacity-40"
    >
      Шаг
    </button>
  </div>
);
