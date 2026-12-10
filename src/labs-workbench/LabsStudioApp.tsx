import React, { useEffect, useState } from 'react';
import { Download, Moon, Sun } from 'lucide-react';
import type { Scenario } from '../cli-lab/engine/types';
import { loadBuilderScenario, saveActiveCliScenarioId, saveBuilderScenario } from './core/labPersistence';
import { listPracticeReceipts } from './core/labCoreContract';
import { NetworkCliWorkbench } from './components/NetworkCliWorkbench';
import { LinuxLabWorkbench } from './components/LinuxLabWorkbench';
import { WorkbenchErrorBoundary } from './components/WorkbenchErrorBoundary';
import {
  CloudLabWorkbench,
  CodeLabWorkbench,
  NetworkBuilderWorkbench,
  PacketLabWorkbench,
} from './components/ExtendedLabsWorkbenches';
import { ArchitectureBlueprintView } from './components/ArchitectureBlueprintView';
import { IpLabWorkbench } from './components/IpLabWorkbench';
import { LabNavigation, type LabNavItem } from './components/LabNavigation';
import type { MobileStudioMenuProps } from './components/MobileLabShell';
import { PracticeHubGrid, type PracticeWorkbenchId } from './components/PracticeHubGrid';
import { PracticumsView } from './components/Practicums';
import { resolveLessonReturnTarget, type LessonReturnTarget } from './core/lessonReturnLink';
import {
  buildLessonReturnUrlWithPractice,
  readParagraphPracticeProgress,
} from './core/practiceProgress';

type StudioTab =
  | 'hub'
  | 'network-cli'
  | 'linux-lab'
  | 'ip-lab'
  | 'packet-lab'
  | 'network-builder'
  | 'code-lab'
  | 'cloud-lab'
  | 'practicums'
  | 'architecture';

const LAB_ITEMS: readonly (LabNavItem<Exclude<StudioTab, 'hub'>> & { readonly shortMeta: string })[] = [
  { id: 'network-cli', label: 'Network CLI', shortMeta: '56 сценариев Cisco · 7 лаб Eltex · 3 смешанных стенда · Полигон' },
  { id: 'linux-lab', label: 'Linux Lab', shortMeta: '45 сценариев (10 треков + вводный) · Sandbox: 4 узла · 4 стенда Linux + IOS' },
  {
    id: 'ip-lab',
    label: 'IP Lab',
    accent: true,
    shortMeta: 'Тренажёр и разбор IPv4 / IPv6 · 14 режимов, калькулятор 32 бит, 8 бит октета и RFC 5952',
  },
  { id: 'packet-lab', label: 'Packet Lab', shortMeta: 'Многохоповый захват · фильтр + декодер L2/802.1Q/L3' },
  { id: 'network-builder', label: 'Network Builder', shortMeta: 'Редактор схемы · live STP · экспорт в CLI' },
  { id: 'code-lab', label: 'Code Lab', shortMeta: 'Декларативный аудит JSON · генератор IOS (zero-eval)' },
  { id: 'cloud-lab', label: 'Cloud Lab', shortMeta: 'Сегменты VPC · Security Groups · проверка потоков' },
  { id: 'practicums', label: 'Практикумы · 4', shortMeta: '2 браузерных пилота телеметрии (SNMP, NetFlow) и 2 локальных практикума с ZIP (VM Linux, Ansible)' },
  { id: 'architecture', label: 'Архитектура', shortMeta: 'Карта переиспользования · Lab Core v1→v2 · миграция' },
];

const EMBEDDED_LAB_ITEMS: readonly (LabNavItem<StudioTab> & { readonly shortMeta: string })[] = [
  { id: 'hub', label: 'Все стенды', shortMeta: 'Обзор всех 7 интерактивных тренажёров NetOps Studio' },
  ...LAB_ITEMS.filter((item) => item.id !== 'architecture'),
];

const TAB_ALIASES: Record<string, StudioTab> = {
  hub: 'hub',
  all: 'hub',
  'network-cli': 'network-cli',
  cli: 'network-cli',
  'linux-lab': 'linux-lab',
  linux: 'linux-lab',
  'ip-lab': 'ip-lab',
  ip: 'ip-lab',
  'packet-lab': 'packet-lab',
  packet: 'packet-lab',
  'network-builder': 'network-builder',
  builder: 'network-builder',
  'code-lab': 'code-lab',
  code: 'code-lab',
  'cloud-lab': 'cloud-lab',
  cloud: 'cloud-lab',
  practicums: 'practicums',
  practicum: 'practicums',
  pilots: 'practicums',
  architecture: 'architecture',
};

export function resolveStudioTabParam(raw: string | null | undefined, embedded: boolean): StudioTab | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  const mapped = TAB_ALIASES[normalized];
  if (!mapped) return null;
  if (!embedded && mapped === 'hub') return null;
  if (embedded && mapped === 'architecture') return 'hub';
  return mapped;
}

function readDocumentIsDark(): boolean {
  if (typeof document === 'undefined') return false;
  return (
    document.documentElement.dataset.theme === 'dark' ||
    document.documentElement.classList.contains('dark')
  );
}

export interface LabsStudioAppProps {
  readonly embedded?: boolean;
  readonly onRequestThemeToggle?: () => void;
}

export const LabsStudioApp: React.FC<LabsStudioAppProps> = ({
  embedded = false,
  onRequestThemeToggle,
}) => {
  const [activeTab, setActiveTab] = useState<StudioTab>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromQuery = resolveStudioTabParam(params.get('tab'), embedded);
      if (fromQuery) return fromQuery;

      if (embedded) {
        return 'hub';
      }

      const hashTab = window.location.hash.replace(/^#/, '');
      const fromHash = resolveStudioTabParam(hashTab, false);
      if (fromHash) return fromHash;

      const saved = window.localStorage.getItem('netops_labs_active_tab');
      const fromSaved = resolveStudioTabParam(saved, false);
      return fromSaved ?? 'network-cli';
    } catch {
      return embedded ? 'hub' : 'network-cli';
    }
  });

  const [isDark, setIsDark] = useState<boolean>(readDocumentIsDark);
  const [consoleFullscreen, setConsoleFullscreen] = useState(false);
  const [customBuilderScenario, setCustomBuilderScenario] = useState<Scenario | null>(loadBuilderScenario);
  const [receiptCount, setReceiptCount] = useState<number>(() => listPracticeReceipts().length);
  const [lessonReturn, setLessonReturn] = useState<LessonReturnTarget | null>(resolveLessonReturnTarget);
  const [practiceProgressRevision, setPracticeProgressRevision] = useState<number>(0);

  const currentTheme: 'light' | 'dark' = isDark ? 'dark' : 'light';

  // The return belongs to the practice launched by a lesson, not the general hub
  // or a different lab opened later in the same tab.
  const activeLessonReturn = lessonReturn?.source === 'from-param' && (
    lessonReturn.fromId?.startsWith('sys01-')
      ? activeTab === 'linux-lab'
      : lessonReturn.fromId?.startsWith('net05-') || /^5\.[1-5]$/.test(lessonReturn.paragraph ?? '')
        ? activeTab === 'ip-lab' || activeTab === 'linux-lab' || activeTab === 'network-cli'
        : activeTab === 'ip-lab'
  ) ? lessonReturn : null;

  const effectiveLessonReturn: LessonReturnTarget | null = (() => {
    void practiceProgressRevision;
    if (!activeLessonReturn) return null;
    const progress = activeLessonReturn.fromId
      ? readParagraphPracticeProgress(activeLessonReturn.fromId)
      : null;
    const enrichedHref = buildLessonReturnUrlWithPractice(activeLessonReturn.href, progress, {
      paragraph: activeLessonReturn.paragraph,
      theme: currentTheme,
    });
    if (enrichedHref === activeLessonReturn.href) return activeLessonReturn;
    return {
      ...activeLessonReturn,
      href: enrichedHref,
    };
  })();

  const isConsoleLab = activeTab === 'network-cli' || activeTab === 'linux-lab';

  // Theme sync: in standalone mode, LabsStudioApp owns `.dark` & storage;
  // in embedded mode, root site owns `data-theme="dark"` and we mirror it bidirectionally.
  useEffect(() => {
    if (embedded) {
      const syncFromHost = () => {
        const hostDark = readDocumentIsDark();
        setIsDark(hostDark);
      };
      syncFromHost();
      const observer = new MutationObserver(syncFromHost);
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme', 'class'],
      });
      return () => observer.disconnect();
    }

    const nextTheme = isDark ? 'dark' : 'light';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.dataset.theme = nextTheme;
    try {
      window.localStorage.setItem('netops_labs_theme', nextTheme);
      window.localStorage.setItem('netops_theme_v1', nextTheme);
      window.localStorage.setItem('netops_51_theme', nextTheme);
      window.localStorage.setItem('netops-academy-theme-v2', nextTheme);
    } catch {
      // ignore storage errors
    }
    return undefined;
  }, [embedded, isDark]);

  useEffect(() => {
    if (activeTab === 'hub') return;
    try {
      window.localStorage.setItem('netops_labs_active_tab', activeTab);
    } catch {
      // Ignore unavailable storage.
    }
  }, [activeTab]);

  useEffect(() => {
    function syncFromUrl() {
      const params = new URLSearchParams(window.location.search);
      const fromQuery = resolveStudioTabParam(params.get('tab'), embedded);
      if (fromQuery) {
        setActiveTab(fromQuery);
        setConsoleFullscreen(false);
      } else if (embedded && window.location.hash === '#practice') {
        setActiveTab('hub');
        setConsoleFullscreen(false);
      } else if (!embedded) {
        const hashTab = window.location.hash.replace(/^#/, '');
        const matched = resolveStudioTabParam(hashTab, false);
        if (matched) {
          setActiveTab(matched);
          setConsoleFullscreen(false);
        }
      }
      setLessonReturn(resolveLessonReturnTarget());
    }
    window.addEventListener('hashchange', syncFromUrl);
    window.addEventListener('popstate', syncFromUrl);
    return () => {
      window.removeEventListener('hashchange', syncFromUrl);
      window.removeEventListener('popstate', syncFromUrl);
    };
  }, [embedded]);

  function handleSwitchTab(nextTab: StudioTab) {
    setActiveTab(nextTab);
    setConsoleFullscreen(false);
    const leavingLessonPractice = nextTab !== activeTab;
    if (leavingLessonPractice) setLessonReturn(null);
    if (embedded || leavingLessonPractice) {
      try {
        const url = new URL(window.location.href);
        if (leavingLessonPractice) {
          url.searchParams.delete('from');
          url.searchParams.delete('goal');
          url.searchParams.delete('lab');
        }
        if (embedded) {
          if (nextTab === 'hub') url.searchParams.delete('tab');
          else url.searchParams.set('tab', nextTab);
          url.hash = '#practice';
        }
        window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
      } catch {
        // ignore history errors
      }
    }
  }

  function handleOpenBuilderInCli(scenario: Scenario) {
    saveBuilderScenario(scenario);
    saveActiveCliScenarioId(scenario.id);
    setCustomBuilderScenario(scenario);
    handleSwitchTab('network-cli');
  }

  function handleToggleTheme() {
    if (embedded && onRequestThemeToggle) {
      onRequestThemeToggle();
      return;
    }
    setIsDark((d) => !d);
  }

  const navItems = embedded ? EMBEDDED_LAB_ITEMS : LAB_ITEMS;
  const currentMeta =
    navItems.find((i) => i.id === activeTab) ?? navItems[0];

  const mobileStudioProps: MobileStudioMenuProps = {
    activeLabTab: activeTab,
    labItems: navItems,
    onSwitchLabTab: (id) => handleSwitchTab(id as StudioTab),
    isDark,
    onToggleTheme: handleToggleTheme,
    zipHref: `${import.meta.env.BASE_URL}netops-labs-prototype.zip`,
    lessonReturn: effectiveLessonReturn,
  };

  // =========================================================================
  // EMBEDDED MODE (native inside root netops-academy-mirror #practice)
  // Zero duplicate headers, zero duplicate footers, zero double scroll.
  // =========================================================================
  if (embedded) {
    return (
      <div className="w-full bg-[#faf8f4] dark:bg-[#131210] text-[#1c1917] dark:text-[#f5f0e6]">
        {/* Single-line Studio Lab Sub-Navigation Bar */}
        {activeTab !== 'hub' && (
          <div
            className={`w-full border-b border-[#dcd4c6] dark:border-[#35312b] bg-[#fffdf9]/90 dark:bg-[#1b1916]/90 ${
              isConsoleLab ? 'hidden md:block' : ''
            }`}
          >
            <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-1.5 flex items-center justify-between gap-2 overflow-x-auto">
              <div className="flex items-center gap-2 min-w-0">
                {effectiveLessonReturn && (
                  <a
                    href={effectiveLessonReturn.href}
                    title={effectiveLessonReturn.title}
                    data-lesson-return="true"
                    className="inline-flex items-center px-2.5 py-1.5 rounded-md border border-[#c7d4ec] dark:border-[#2c4469] bg-[#ecf0fa] dark:bg-[#142238] text-xs font-medium text-[#1e3a8a] dark:text-[#93c5fd] hover:bg-[#dfe7f7] dark:hover:bg-[#1b2e4b] whitespace-nowrap shrink-0 transition-colors"
                  >
                    {effectiveLessonReturn.label}
                  </a>
                )}
                <LabNavigation
                  labs={EMBEDDED_LAB_ITEMS}
                  activeLab={activeTab}
                  onSelect={handleSwitchTab}
                  singleLineScroll
                />
              </div>
            </div>
          </div>
        )}

        {/* Main Embedded Workspace */}
        <div
          className={`w-full max-w-[1440px] mx-auto ${
            isConsoleLab
              ? 'p-0 md:px-8 md:py-2.5 space-y-0 md:space-y-2.5'
              : 'px-4 sm:px-8 py-5 sm:py-6 space-y-5'
          }`}
        >
          {activeTab === 'hub' ? (
            <PracticeHubGrid
              receiptCount={receiptCount}
              isDark={isDark}
              onSelectLab={(id: PracticeWorkbenchId) => handleSwitchTab(id)}
              onOpenPracticums={() => handleSwitchTab('practicums')}
            />
          ) : (
            <>
              {/* Compact active workbench context header (hidden on mobile console labs to maximize terminal) */}
              <div
                className={`${
                  isConsoleLab
                    ? 'hidden md:flex items-baseline justify-between gap-4 pb-2'
                    : activeTab === 'practicums'
                      ? 'flex items-end justify-between gap-4 pb-3'
                      : 'hidden sm:flex items-end justify-between gap-4 pb-3'
                } border-b border-[#dcd4c6] dark:border-[#35312b]`}
              >
                {isConsoleLab ? (
                  <>
                    <div className="flex items-baseline gap-3 min-w-0">
                      <h1
                        className="text-xl font-bold tracking-tight text-[#1c1917] dark:text-[#f5f0e6] whitespace-nowrap shrink-0"
                        style={{ fontFamily: "'Playfair Display', 'Fraunces', Georgia, serif" }}
                      >
                        {currentMeta.label}
                      </h1>
                      <p className="text-xs text-[#57534e] dark:text-[#bfb7a9] truncate">{currentMeta.shortMeta}</p>
                    </div>
                    <div className="flex items-center gap-2 text-xs font-mono text-[#6e6860] dark:text-[#9e9688] tabular-nums whitespace-nowrap shrink-0">
                      <span>NetOps Studio</span>
                      <span aria-hidden="true">·</span>
                      <span>Квитанций: {receiptCount}</span>
                    </div>
                  </>
                ) : (
                  <div className="space-y-0.5 min-w-0">
                    <div className={`flex flex-wrap items-center gap-2 text-xs text-[#6e6860] dark:text-[#9e9688] tabular-nums ${activeTab === 'practicums' ? 'font-sans' : 'font-mono'}`}>
                      <span>NetOps Studio</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {activeTab === 'practicums'
                          ? 'Отдельные кейсы и пилоты · 4 практикума'
                          : `Локальных квитанций: ${receiptCount}`}
                      </span>
                    </div>
                    <h1
                      className={`text-2xl ${activeTab === 'practicums' ? 'font-semibold' : 'font-bold'} tracking-tight text-[#1c1917] dark:text-[#f5f0e6]`}
                      style={{ fontFamily: activeTab === 'practicums' ? "'Source Serif 4', 'Playfair Display', Georgia, serif" : "'Playfair Display', 'Fraunces', Georgia, serif" }}
                    >
                      {currentMeta.label}
                    </h1>
                    <p className="text-sm text-[#57534e] dark:text-[#bfb7a9]">{currentMeta.shortMeta}</p>
                  </div>
                )}
              </div>

              {/* Active Workbench Stage */}
              <section aria-label={currentMeta.label}>
                <WorkbenchErrorBoundary resetKey={activeTab} labLabel={currentMeta.label}>
                {activeTab === 'network-cli' && (
                  <NetworkCliWorkbench
                    customScenario={customBuilderScenario}
                    onReceiptSaved={() => setReceiptCount(listPracticeReceipts().length)}
                    consoleFullscreen={consoleFullscreen}
                    onToggleConsoleFullscreen={setConsoleFullscreen}
                    mobileStudioProps={mobileStudioProps}
                  />
                )}
                {activeTab === 'linux-lab' && (
                  <LinuxLabWorkbench
                    onReceiptSaved={() => setReceiptCount(listPracticeReceipts().length)}
                    consoleFullscreen={consoleFullscreen}
                    onToggleConsoleFullscreen={setConsoleFullscreen}
                    mobileStudioProps={mobileStudioProps}
                  />
                )}
                {activeTab === 'ip-lab' && (
                  <IpLabWorkbench
                    lessonReturn={activeLessonReturn}
                    currentTheme={currentTheme}
                    onPracticeProgressChange={() => setPracticeProgressRevision((v) => v + 1)}
                    onReceiptSaved={() => setReceiptCount(listPracticeReceipts().length)}
                  />
                )}
                {activeTab === 'packet-lab' && <PacketLabWorkbench />}
                {activeTab === 'network-builder' && (
                  <NetworkBuilderWorkbench onOpenInCli={handleOpenBuilderInCli} />
                )}
                {activeTab === 'code-lab' && <CodeLabWorkbench />}
                {activeTab === 'cloud-lab' && <CloudLabWorkbench />}
                {activeTab === 'practicums' && <PracticumsView isDark={isDark} />}
                </WorkbenchErrorBoundary>
              </section>
            </>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // STANDALONE MODE (/gennady-labs-preview/ & local dev preview)
  // =========================================================================
  return (
    <div className="min-h-screen flex flex-col bg-[#f6f3ea] dark:bg-[#07111f] text-stone-900 dark:text-slate-100">
      <header
        className={`w-full border-b border-[#dfd8c8] dark:border-slate-800 bg-[#fcfaf4]/95 dark:bg-[#091524]/95 ${
          isConsoleLab ? 'hidden md:block' : ''
        }`}
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-2 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 lg:gap-4">
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <a
              href="#network-cli"
              onClick={(event) => {
                event.preventDefault();
                handleSwitchTab('network-cli');
              }}
              className="text-lg font-bold tracking-tight text-stone-900 dark:text-slate-50 whitespace-nowrap shrink-0"
              style={{ fontFamily: "'Fraunces', Georgia, serif" }}
            >
              NetOps Academy
            </a>
            {effectiveLessonReturn && (
              <a
                href={effectiveLessonReturn.href}
                title={effectiveLessonReturn.title}
                data-lesson-return="true"
                className="inline-flex items-center px-2.5 py-1 rounded-md border border-[#c7d4ec] dark:border-[#2c4469] bg-[#ecf0fa] dark:bg-[#142238] text-xs font-medium text-[#1e3a8a] dark:text-[#8cb4f0] hover:bg-[#dfe7f7] dark:hover:bg-[#1b2e4b] whitespace-nowrap shrink-0 transition-colors"
              >
                {effectiveLessonReturn.label}
              </a>
            )}
          </div>
          <LabNavigation
            labs={LAB_ITEMS}
            activeLab={activeTab === 'hub' ? 'network-cli' : activeTab}
            onSelect={handleSwitchTab}
          />
        </div>
      </header>

      <main className={`flex-1 w-full max-w-[1440px] mx-auto ${
        isConsoleLab ? 'p-0 md:px-8 md:py-6 space-y-0 md:space-y-5' : 'px-4 sm:px-8 py-6 space-y-5'
      }`}>
        <div
          className={`${isConsoleLab ? 'hidden md:flex' : 'flex'} flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-[#dfd8c8] dark:border-slate-800`}
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-slate-400">
              <span>Инженерная среда лабораторий</span>
              <span aria-hidden="true">·</span>
              <span>7 тренажёров на общей топологической шине</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">Локальных квитанций: {receiptCount}</span>
            </div>
            <h1
              className="text-2xl sm:text-3xl font-semibold tracking-tight text-stone-900 dark:text-slate-50"
              style={{ fontFamily: "'Fraunces', Georgia, serif", textWrap: 'balance' }}
            >
              {currentMeta.label}
            </h1>
            <p className="text-sm text-stone-600 dark:text-slate-400">{currentMeta.shortMeta}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={`${import.meta.env.BASE_URL}netops-labs-prototype.zip`}
              download="netops-labs-prototype.zip"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:bg-[#ede7da] dark:hover:bg-slate-800 whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Скачать ZIP
            </a>
            <button
              type="button"
              onClick={handleToggleTheme}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:bg-[#ede7da] dark:hover:bg-slate-800 whitespace-nowrap transition-colors"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {isDark ? 'Светлая тема' : 'Тёмная тема'}
            </button>
          </div>
        </div>

        {/* Active Workbench Stage */}
        <section aria-label={currentMeta.label}>
          <WorkbenchErrorBoundary resetKey={activeTab} labLabel={currentMeta.label}>
          {activeTab === 'network-cli' && (
            <NetworkCliWorkbench
              customScenario={customBuilderScenario}
              onReceiptSaved={() => setReceiptCount(listPracticeReceipts().length)}
              consoleFullscreen={consoleFullscreen}
              onToggleConsoleFullscreen={setConsoleFullscreen}
              mobileStudioProps={mobileStudioProps}
            />
          )}
          {activeTab === 'linux-lab' && (
            <LinuxLabWorkbench
              onReceiptSaved={() => setReceiptCount(listPracticeReceipts().length)}
              consoleFullscreen={consoleFullscreen}
              onToggleConsoleFullscreen={setConsoleFullscreen}
              mobileStudioProps={mobileStudioProps}
            />
          )}
          {activeTab === 'ip-lab' && (
            <IpLabWorkbench
              lessonReturn={activeLessonReturn}
              currentTheme={currentTheme}
              onPracticeProgressChange={() => setPracticeProgressRevision((v) => v + 1)}
              onReceiptSaved={() => setReceiptCount(listPracticeReceipts().length)}
            />
          )}
          {activeTab === 'packet-lab' && <PacketLabWorkbench />}
          {activeTab === 'network-builder' && <NetworkBuilderWorkbench onOpenInCli={handleOpenBuilderInCli} />}
          {activeTab === 'code-lab' && <CodeLabWorkbench />}
          {activeTab === 'cloud-lab' && <CloudLabWorkbench />}
          {activeTab === 'practicums' && <PracticumsView isDark={isDark} />}
          {activeTab === 'architecture' && <ArchitectureBlueprintView />}
          </WorkbenchErrorBoundary>
        </section>
      </main>

      {/* Quiet Editorial Footer */}
      <footer
          className={`w-full border-t border-[#dfd8c8] dark:border-slate-800 py-4 mt-8 ${
            isConsoleLab ? 'hidden md:block' : ''
          }`}
        >
          <div className="max-w-[1440px] mx-auto px-4 sm:px-8 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-slate-400">
            <span>NetOps Academy · Изолированный прототип инженерных лабораторий (Issue #20)</span>
            <span>Клиентская детерминированная симуляция · без исполнения кода на хосте · credit: none</span>
          </div>
      </footer>
    </div>
  );
};
