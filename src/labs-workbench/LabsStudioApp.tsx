import React, { useEffect, useState } from 'react';
import { Download, Maximize2, Minimize2, Moon, Sun } from 'lucide-react';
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
import type { MobileStudioMenuProps } from './components/MobileLabShell';

type StudioTab =
  | 'network-cli'
  | 'linux-lab'
  | 'packet-lab'
  | 'network-builder'
  | 'code-lab'
  | 'cloud-lab'
  | 'architecture';

const LAB_ITEMS: readonly { id: StudioTab; label: string; shortMeta: string }[] = [
  { id: 'network-cli', label: 'Network CLI', shortMeta: '56 сценариев (Full-Stack + Capstone CCIE Boss-Fight) + полигон · 442 команды Cisco' },
  { id: 'linux-lab', label: 'Linux Lab', shortMeta: '5 сценариев · POSIX VFS + ip/route/ss/systemd' },
  { id: 'packet-lab', label: 'Packet Lab', shortMeta: 'Многохоповый захват · фильтр + декодер L2/802.1Q/L3' },
  { id: 'network-builder', label: 'Network Builder', shortMeta: 'Редактор схемы · live STP · экспорт в CLI' },
  { id: 'code-lab', label: 'Code Lab', shortMeta: 'Декларативный аудит JSON · генератор IOS (zero-eval)' },
  { id: 'cloud-lab', label: 'Cloud Lab', shortMeta: 'Сегменты VPC · Security Groups · проверка потоков' },
  { id: 'architecture', label: 'Архитектура', shortMeta: 'Карта переиспользования · Lab Core v1→v2 · миграция' },
];

export const LabsStudioApp: React.FC = () => {
  const [activeTab, setActiveTab] = useState<StudioTab>(() => {
    try {
      const saved = window.localStorage.getItem('netops_labs_active_tab');
      return LAB_ITEMS.find(({ id }) => id === saved)?.id ?? 'network-cli';
    } catch {
      return 'network-cli';
    }
  });
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );
  const [fullscreen, setFullscreen] = useState(false);
  const [consoleFullscreen, setConsoleFullscreen] = useState(false);
  const [customBuilderScenario, setCustomBuilderScenario] = useState<Scenario | null>(loadBuilderScenario);
  const [receiptCount, setReceiptCount] = useState<number>(() => listPracticeReceipts().length);

  const isConsoleLab = activeTab === 'network-cli' || activeTab === 'linux-lab';

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem('netops_labs_theme', isDark ? 'dark' : 'light');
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

  function handleTopFullscreenClick() {
    if (isConsoleLab) {
      setConsoleFullscreen((v) => !v);
    } else {
      setFullscreen((f) => !f);
    }
  }

  const currentMeta = LAB_ITEMS.find((i) => i.id === activeTab) ?? LAB_ITEMS[0];

  const mobileStudioProps: MobileStudioMenuProps = {
    activeLabTab: activeTab,
    labItems: LAB_ITEMS.map(({ id, label }) => ({ id, label })),
    onSwitchLabTab: (id) => handleSwitchTab(id as StudioTab),
    isDark,
    onToggleTheme: () => setIsDark((d) => !d),
    zipHref: `${import.meta.env.BASE_URL}netops-labs-prototype.zip`,
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f3ea] dark:bg-[#07111f] text-stone-900 dark:text-slate-100">
      {/* Strict 3-Zone Top Navigation Bar (hidden on mobile for console labs so MobileLabShell owns 100dvh) */}
      <header
        className={`w-full border-b border-[#dfd8c8] dark:border-slate-800 bg-[#fcfaf4]/95 dark:bg-[#091524]/95 ${
          isConsoleLab ? 'hidden md:block' : ''
        }`}
      >
        <div
          className={`${
            fullscreen ? 'max-w-full px-4 sm:px-6' : 'max-w-[1440px] mx-auto px-4 sm:px-8'
          } h-14 flex items-center justify-between gap-8`}
        >
          {/* Zone 1: Single text wordmark */}
          <a
            href="#network-cli"
            onClick={(e) => {
              e.preventDefault();
              handleSwitchTab('network-cli');
            }}
            className="text-lg font-bold tracking-tight text-stone-900 dark:text-slate-50 whitespace-nowrap shrink-0"
            style={{ fontFamily: "'Fraunces', Georgia, serif" }}
          >
            NetOps Academy
          </a>

          {/* Zone 2: 5 clean single-line navigation links */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-stone-600 dark:text-slate-300">
            {(
              [
                ['network-cli', 'Network CLI'],
                ['linux-lab', 'Linux Lab'],
                ['packet-lab', 'Packet Lab'],
                ['network-builder', 'Builder'],
                ['architecture', 'Архитектура'],
              ] as const
            ).map(([id, label]) => (
              <a
                key={id}
                href={`#${id}`}
                onClick={(e) => {
                  e.preventDefault();
                  handleSwitchTab(id);
                }}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  activeTab === id
                    ? 'border-[#1e3a8a] dark:border-sky-400 text-stone-950 dark:text-white'
                    : 'border-transparent hover:text-stone-950 dark:hover:text-white'
                }`}
              >
                {label}
              </a>
            ))}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleTopFullscreenClick}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-[#1e3a8a] dark:bg-sky-600 text-white hover:bg-[#1e40af] dark:hover:bg-sky-500 whitespace-nowrap shrink-0 transition-colors"
            >
              {(isConsoleLab ? consoleFullscreen : fullscreen) ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
              {isConsoleLab
                ? consoleFullscreen
                  ? 'Обычный вид'
                  : 'Консоль на весь экран'
                : fullscreen
                ? 'Обычный вид'
                : 'Полный экран'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main
        className={`flex-1 w-full ${
          isConsoleLab
            ? fullscreen
              ? 'max-w-full p-0 md:px-6 md:py-4 space-y-0 md:space-y-5'
              : 'max-w-[1440px] mx-auto p-0 md:px-8 md:py-6 space-y-0 md:space-y-5'
            : fullscreen
            ? 'max-w-full px-4 sm:px-6 py-4 space-y-5'
            : 'max-w-[1440px] mx-auto px-4 sm:px-8 py-6 space-y-5'
        }`}
      >
        {/* Editorial Studio Header + 6-Lab Segmented Bar */}
        {!fullscreen && (
          <div
            className={`${
              isConsoleLab ? 'hidden md:flex' : 'flex'
            } flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-[#dfd8c8] dark:border-slate-800`}
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-slate-400">
                <span>Инженерная среда лабораторий</span>
                <span aria-hidden="true">·</span>
                <span>6 тренажёров на общей топологической шине</span>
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
                {isDark ? 'Бежевая тема' : 'Тёмная консоль'}
              </button>
            </div>
          </div>
        )}

        {/* Complete 6-Lab + Architecture Interactive Switcher */}
        <div
          className={`${
            isConsoleLab ? 'hidden md:flex' : 'flex'
          } items-center justify-between gap-3 flex-wrap`}
        >
          <div
            role="tablist"
            aria-label="Выбор инженерной лаборатории"
            className="flex items-center gap-1 p-1 rounded-lg bg-[#ede7da] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 overflow-x-auto max-w-full"
          >
            {LAB_ITEMS.map((item) => (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={activeTab === item.id}
                onClick={() => handleSwitchTab(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === item.id
                    ? 'bg-[#fcfaf4] dark:bg-slate-800 text-stone-950 dark:text-white shadow-xs'
                    : 'text-stone-600 dark:text-slate-400 hover:text-stone-950 dark:hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {fullscreen && (
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:bg-[#ede7da] dark:hover:bg-slate-800 transition-colors"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {isDark ? 'Бежевая' : 'Тёмная'}
            </button>
          )}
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
          {activeTab === 'packet-lab' && <PacketLabWorkbench />}
          {activeTab === 'network-builder' && <NetworkBuilderWorkbench onOpenInCli={handleOpenBuilderInCli} />}
          {activeTab === 'code-lab' && <CodeLabWorkbench />}
          {activeTab === 'cloud-lab' && <CloudLabWorkbench />}
          {activeTab === 'architecture' && <ArchitectureBlueprintView />}
        </section>
      </main>

      {/* Quiet Editorial Footer */}
      {!fullscreen && (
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
      )}
    </div>
  );
};
