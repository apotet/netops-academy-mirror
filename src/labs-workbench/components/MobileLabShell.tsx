import React, { useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  CheckSquare,
  ChevronDown,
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
import { LabNavigation, type LabNavItem } from './LabNavigation';
import type { LessonReturnTarget } from '../core/lessonReturnLink';

export type MobileDockTabId = 'terminal' | 'topology' | 'tasks' | 'inspector';

export interface MobileDeviceTab {
  readonly id: string;
  readonly label: string;
  readonly isHost?: boolean;
}

export interface MobileStudioMenuProps {
  readonly activeLabTab: string;
  readonly labItems: readonly LabNavItem[];
  readonly onSwitchLabTab: (tabId: string) => void;
  readonly isDark: boolean;
  readonly onToggleTheme: () => void;
  readonly zipHref: string;
  readonly lessonReturn?: LessonReturnTarget | null;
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

export interface VisualViewportMetrics {
  readonly viewportHeight: number | null;
  readonly viewportOffsetTop: number;
  readonly keyboardOpen: boolean;
}

/**
 * Tracks real window.visualViewport height & offsetTop (--vvh / --vvt) so the
 * fixed mobile terminal shell tracks the iOS Safari visual viewport seamlessly
 * without clipping or jumping when the soft keyboard opens.
 */
export function useVisualViewportHeight(): VisualViewportMetrics {
  const baselineHeightRef = useRef<number>(
    typeof window !== 'undefined' ? window.innerHeight : 0
  );
  const lastWidthRef = useRef<number>(
    typeof window !== 'undefined' ? window.innerWidth : 0
  );

  const [state, setState] = useState<VisualViewportMetrics>(() => {
    if (typeof window === 'undefined') {
      return { viewportHeight: null, viewportOffsetTop: 0, keyboardOpen: false };
    }
    const vv = window.visualViewport;
    const h = vv ? Math.round(vv.height) : window.innerHeight;
    const top = vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;
    const kbOpen = vv ? vv.height < window.innerHeight * 0.78 : false;
    return { viewportHeight: h, viewportOffsetTop: top, keyboardOpen: kbOpen };
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;

    const handleResize = () => {
      const curWidth = vv ? Math.round(vv.width) : window.innerWidth;
      if (Math.abs(curWidth - lastWidthRef.current) > 40) {
        // Orientation changed: reset baseline height
        lastWidthRef.current = curWidth;
        baselineHeightRef.current = window.innerHeight;
      }
      const h = vv ? Math.round(vv.height) : window.innerHeight;
      const top = vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;
      if (window.innerHeight > baselineHeightRef.current) {
        baselineHeightRef.current = window.innerHeight;
      }
      if (h > baselineHeightRef.current) {
        baselineHeightRef.current = h;
      }
      const refHeight = Math.max(window.innerHeight, baselineHeightRef.current);
      const kbOpen = vv
        ? vv.height < window.innerHeight * 0.78 || vv.height < refHeight * 0.78
        : false;

      document.documentElement.style.setProperty('--vvh', `${h}px`);
      document.documentElement.style.setProperty('--vvt', `${top}px`);

      setState((prev) =>
        prev.viewportHeight === h &&
        prev.viewportOffsetTop === top &&
        prev.keyboardOpen === kbOpen
          ? prev
          : { viewportHeight: h, viewportOffsetTop: top, keyboardOpen: kbOpen }
      );

      window.dispatchEvent(
        new CustomEvent('netops:vv-change', {
          detail: { height: h, offsetTop: top, keyboardOpen: kbOpen },
        })
      );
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
      document.documentElement.style.removeProperty('--vvh');
      document.documentElement.style.removeProperty('--vvt');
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
  readonly onExpandConsole: () => void;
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
  onExpandConsole,
  children,
}) => {
  const { viewportHeight, viewportOffsetTop, keyboardOpen } = useVisualViewportHeight();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Prevent underlying iOS page rubber-band scroll while fixed mobile lab shell is active
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
    };
  }, []);

  const shellStyle: React.CSSProperties & { '--vvh'?: string; '--vvt'?: string } = {
    '--vvh': viewportHeight ? `${viewportHeight}px` : '100dvh',
    '--vvt': `${viewportOffsetTop}px`,
    height: 'var(--vvh)',
    top: 'var(--vvt)',
  };

  const dismissKeyboard = () => {
    const activeEl = document.activeElement as HTMLElement | null;
    if (activeEl && typeof activeEl.blur === 'function') {
      activeEl.blur();
    }
  };

  return (
    <div
      style={shellStyle}
      data-keyboard-open={keyboardOpen ? 'true' : 'false'}
      className="fixed inset-x-0 z-30 flex flex-col w-full overflow-hidden bg-[#f6f3ea] dark:bg-[#07111f] text-stone-900 dark:text-slate-100"
    >
      {/* Top Chrome:
          - When iOS/mobile keyboard is open: compresses to 1 single compact dark row (36px) like unkernel.dev
          - Otherwise: clean 2-row header (Title + Menu, Device Tabs) */}
      {keyboardOpen ? (
        <header className="shrink-0 h-9 flex items-center justify-between gap-1.5 px-2 bg-[#0e1729] border-b border-slate-800 text-slate-100">
          <div
            role="tablist"
            aria-label="Устройства стенда"
            className="flex items-center gap-1 min-w-0 overflow-x-auto no-scrollbar"
          >
            {deviceTabs.map((tab) => {
              const isActive = tab.id === activeDeviceId;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={isActive}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onSelectDevice(tab.id)}
                  className={`px-2 py-0.5 text-[11px] font-mono font-semibold rounded whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? tab.isHost
                        ? 'bg-emerald-600 text-white'
                        : 'bg-sky-600 text-white'
                      : 'bg-slate-800/90 text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {goalsBadge && (
              <span className="px-1.5 py-0.5 text-[10px] font-mono tabular-nums font-semibold rounded bg-slate-800 text-sky-300 whitespace-nowrap">
                {goalsBadge}
              </span>
            )}
            <button
              type="button"
              onClick={dismissKeyboard}
              aria-label="Скрыть клавиатуру"
              title="Скрыть клавиатуру"
              className="inline-flex items-center justify-center w-7 h-7 rounded bg-slate-800 text-slate-300 active:bg-slate-700"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                dismissKeyboard();
                setDrawerOpen(true);
              }}
              aria-label="Открыть меню лаборатории"
              className="inline-flex items-center justify-center w-7 h-7 rounded text-slate-300 active:bg-slate-800"
            >
              <Menu className="w-4 h-4" />
            </button>
          </div>
        </header>
      ) : (
        <header className="shrink-0 bg-[#fcfaf4] dark:bg-[#0b1322] border-b border-[#dfd8c8] dark:border-slate-800">
          {/* Row 1: Scenario Title + Hamburger Menu Button */}
          <div className="flex items-center justify-between gap-2 px-3 h-10">
            <span className="text-[13px] font-semibold tracking-tight text-stone-900 dark:text-slate-100 truncate">
              {scenarioTitle}
            </span>
            {activeDockTab === 'terminal' && (
              <button
                type="button"
                aria-label="Консоль на весь экран"
                onClick={onExpandConsole}
                className="inline-flex justify-center items-center shrink-0 min-w-9 min-h-9 rounded-md text-stone-700 dark:text-slate-200 hover:bg-[#ede7da] dark:hover:bg-slate-800 ml-auto"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            )}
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
      )}

      {/* Active Workspace View */}
      <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {children}
      </main>

      {/* Fixed Bottom 4-Icon Dock (automatically hidden when soft keyboard is open so 8-12+ console lines stay visible) */}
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
              {/* Return to Lesson (if opened from NET-05 / textbook) */}
              {studioMenu?.lessonReturn && (
                <a
                  href={studioMenu.lessonReturn.href}
                  title={studioMenu.lessonReturn.title}
                  className="flex items-center justify-between px-3 py-2.5 rounded-md border border-[#c7d4ec] dark:border-[#2c4469] bg-[#ecf0fa] dark:bg-[#142238] text-xs font-semibold text-[#1e3a8a] dark:text-[#8cb4f0] hover:bg-[#dfe7f7] dark:hover:bg-[#1b2e4b] transition-colors"
                >
                  <span>{studioMenu.lessonReturn.label}</span>
                  {studioMenu.lessonReturn.paragraph && (
                    <span className="text-[11px] font-normal opacity-80">NET-05</span>
                  )}
                </a>
              )}

              {/* Lab Switcher */}
              {studioMenu && (
                <div className="space-y-2">
                  <div className="font-semibold text-stone-700 dark:text-slate-300">Лаборатория</div>
                  <LabNavigation
                    labs={studioMenu.labItems}
                    activeLab={studioMenu.activeLabTab}
                    onSelect={(id) => {
                      studioMenu.onSwitchLabTab(id);
                      setDrawerOpen(false);
                    }}
                    inDrawer
                  />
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
                      {studioMenu.isDark ? 'Светлая тема' : 'Тёмная тема'}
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
  readonly showStepKey?: boolean;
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
  showStepKey = true,
  disabled = false,
}) => (
  <div className="shrink-0 flex items-center gap-1.5 px-2 py-1 bg-[#0e1729] border-t border-slate-800 overflow-x-auto no-scrollbar">
    <button
      type="button"
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onTab}
      className="px-2.5 py-1 min-h-[28px] text-xs font-mono font-medium rounded bg-slate-800 text-slate-200 active:bg-slate-700 whitespace-nowrap disabled:opacity-40"
    >
      Tab
    </button>
    {showHelpKey && (
      <button
        type="button"
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onHelp}
        className="px-2.5 py-1 min-h-[28px] text-xs font-mono font-medium rounded bg-slate-800 text-slate-200 active:bg-slate-700 whitespace-nowrap disabled:opacity-40"
      >
        ?
      </button>
    )}
    <button
      type="button"
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onUp}
      aria-label="Предыдущая команда"
      className="px-2.5 py-1 min-h-[28px] text-xs font-mono font-medium rounded bg-slate-800 text-slate-200 active:bg-slate-700 whitespace-nowrap disabled:opacity-40"
    >
      ↑
    </button>
    <button
      type="button"
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onDown}
      aria-label="Следующая команда"
      className="px-2.5 py-1 min-h-[28px] text-xs font-mono font-medium rounded bg-slate-800 text-slate-200 active:bg-slate-700 whitespace-nowrap disabled:opacity-40"
    >
      ↓
    </button>
    {showStepKey && (
      <button
        type="button"
        disabled={disabled || stepDisabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onStep}
        className="ml-auto px-3 py-1 min-h-[28px] text-xs font-medium rounded bg-sky-700 text-white active:bg-sky-600 whitespace-nowrap disabled:opacity-40"
      >
        Шаг
      </button>
    )}
  </div>
);
