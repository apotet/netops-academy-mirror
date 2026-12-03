import React, { useEffect, useState } from 'react';
import { Download, Moon, Sun } from 'lucide-react';
import type { Scenario } from '../cli-lab/engine/types';
import { loadBuilderScenario, saveActiveCliScenarioId, saveBuilderScenario } from './core/labPersistence';
import { listPracticeReceipts } from './core/labCoreContract';
import { NetworkCliWorkbench } from './components/NetworkCliWorkbench';
import { LinuxLabWorkbench } from './components/LinuxLabWorkbench';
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
import { resolveLessonReturnTarget, type LessonReturnTarget } from './core/lessonReturnLink';
import {
  buildLessonReturnUrlWithPractice,
  readParagraphPracticeProgress,
} from './core/practiceProgress';

type StudioTab =
  | 'network-cli'
  | 'linux-lab'
  | 'ip-lab'
  | 'packet-lab'
  | 'network-builder'
  | 'code-lab'
  | 'cloud-lab'
  | 'architecture';

const LAB_ITEMS: readonly (LabNavItem<StudioTab> & { readonly shortMeta: string })[] = [
  { id: 'network-cli', label: 'Network CLI', shortMeta: '56 сценариев (Full-Stack + Capstone CCIE Boss-Fight) + полигон · 442 команды Cisco' },
  { id: 'linux-lab', label: 'Linux Lab', shortMeta: '15 сценариев (5 треков) · POSIX VFS + ip/route/ss/systemd' },
  {
    id: 'ip-lab',
    label: 'IP Lab',
    navSubtitle: 'Подсети',
    accent: true,
    shortMeta: 'Тренажёр и разбор IPv4 / IPv6 · 14 режимов, калькулятор 32 бит, 8 бит октета и RFC 5952',
  },
  { id: 'packet-lab', label: 'Packet Lab', shortMeta: 'Многохоповый захват · фильтр + декодер L2/802.1Q/L3' },
  { id: 'network-builder', label: 'Network Builder', shortMeta: 'Редактор схемы · live STP · экспорт в CLI' },
  { id: 'code-lab', label: 'Code Lab', shortMeta: 'Декларативный аудит JSON · генератор IOS (zero-eval)' },
  { id: 'cloud-lab', label: 'Cloud Lab', shortMeta: 'Сегменты VPC · Security Groups · проверка потоков' },
  { id: 'architecture', label: 'Архитектура', shortMeta: 'Карта переиспользования · Lab Core v1→v2 · миграция' },
];

export const LabsStudioApp: React.FC = () => {
  const [activeTab, setActiveTab] = useState<StudioTab>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const queryTab = params.get('tab');
      const fromQuery = LAB_ITEMS.find(({ id }) => id === queryTab)?.id;
      if (fromQuery) return fromQuery;
      const hashTab = window.location.hash.replace(/^#/, '');
      const fromHash = LAB_ITEMS.find(({ id }) => id === hashTab)?.id;
      if (fromHash) return fromHash;
      const saved = window.localStorage.getItem('netops_labs_active_tab');
      return LAB_ITEMS.find(({ id }) => id === saved)?.id ?? 'network-cli';
    } catch {
      return 'network-cli';
    }
  });
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );
  const [consoleFullscreen, setConsoleFullscreen] = useState(false);
  const [customBuilderScenario, setCustomBuilderScenario] = useState<Scenario | null>(loadBuilderScenario);
  const [receiptCount, setReceiptCount] = useState<number>(() => listPracticeReceipts().length);
  const [lessonReturn] = useState<LessonReturnTarget | null>(resolveLessonReturnTarget);
  const [practiceProgressRevision, setPracticeProgressRevision] = useState<number>(0);

  const currentTheme: 'light' | 'dark' = isDark ? 'dark' : 'light';

  const effectiveLessonReturn: LessonReturnTarget | null = (() => {
    void practiceProgressRevision;
    if (!lessonReturn) return null;
    const progress = lessonReturn.fromId
      ? readParagraphPracticeProgress(lessonReturn.fromId)
      : null;
    const enrichedHref = buildLessonReturnUrlWithPractice(lessonReturn.href, progress, {
      paragraph: lessonReturn.paragraph,
      theme: currentTheme,
    });
    if (enrichedHref === lessonReturn.href) return lessonReturn;
    return {
      ...lessonReturn,
      href: enrichedHref,
    };
  })();

  const isConsoleLab = activeTab === 'network-cli' || activeTab === 'linux-lab';

  useEffect(() => {
    const nextTheme = isDark ? 'dark' : 'light';
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem('netops_labs_theme', nextTheme);
      window.localStorage.setItem('netops_theme_v1', nextTheme);
      window.localStorage.setItem('netops_51_theme', nextTheme);
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  useEffect(() => {
    try {
      window.localStorage.setItem('netops_labs_active_tab', activeTab);
    } catch {
      // Ignore unavailable storage.
    }
  }, [activeTab]);

  useEffect(() => {
    function onHashChange() {
      const hashTab = window.location.hash.replace(/^#/, '');
      const matched = LAB_ITEMS.find(({ id }) => id === hashTab)?.id;
      if (matched) {
        setActiveTab(matched);
        setConsoleFullscreen(false);
      }
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  function handleSwitchTab(nextTab: StudioTab) {
    setActiveTab(nextTab);
    setConsoleFullscreen(false);
  }

  function handleOpenBuilderInCli(scenario: Scenario) {
    saveBuilderScenario(scenario);
    saveActiveCliScenarioId(scenario.id);
    setCustomBuilderScenario(scenario);
    setActiveTab('network-cli');
    setConsoleFullscreen(false);
  }

  const currentMeta = LAB_ITEMS.find((i) => i.id === activeTab) ?? LAB_ITEMS[0];

  const mobileStudioProps: MobileStudioMenuProps = {
    activeLabTab: activeTab,
    labItems: LAB_ITEMS,
    onSwitchLabTab: (id) => handleSwitchTab(id as StudioTab),
    isDark,
    onToggleTheme: () => setIsDark((d) => !d),
    zipHref: `${import.meta.env.BASE_URL}netops-labs-prototype.zip`,
    lessonReturn: effectiveLessonReturn,
  };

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
          <LabNavigation labs={LAB_ITEMS} activeLab={activeTab} onSelect={handleSwitchTab} />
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
              onClick={() => setIsDark((d) => !d)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:bg-[#ede7da] dark:hover:bg-slate-800 whitespace-nowrap transition-colors"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {isDark ? 'Светлая тема' : 'Тёмная тема'}
            </button>
          </div>
        </div>

        {/* Active Workbench Stage */}
        <section aria-label={currentMeta.label}>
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
              lessonReturn={lessonReturn}
              currentTheme={currentTheme}
              onPracticeProgressChange={() => setPracticeProgressRevision((v) => v + 1)}
              onReceiptSaved={() => setReceiptCount(listPracticeReceipts().length)}
            />
          )}
          {activeTab === 'packet-lab' && <PacketLabWorkbench />}
          {activeTab === 'network-builder' && <NetworkBuilderWorkbench onOpenInCli={handleOpenBuilderInCli} />}
          {activeTab === 'code-lab' && <CodeLabWorkbench />}
          {activeTab === 'cloud-lab' && <CloudLabWorkbench />}
          {activeTab === 'architecture' && <ArchitectureBlueprintView />}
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
