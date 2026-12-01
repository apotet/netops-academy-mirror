import React from 'react';
import { Shield, Layers, GitMerge, AlertCircle } from 'lucide-react';

const REUSE_MAP = [
  {
    source: 'my-gemini-mirror-site/src/cli-lab/engine/*',
    loc: '1 317 LOC',
    verdict: 'Перенести без переписывания (обернуть в адаптер)',
    reason:
      'Зрелое детерминированное ядро: 39 команд Cisco IOS, сокращения, Tab, ?, CST STP, VLAN/Trunk forwarding, SVI и Host reachability, running/startup-config, GoalEvaluator (16 предикатов).',
  },
  {
    source: 'my-gemini-mirror-site/src/cli-lab/vendors/cisco-ios/*',
    loc: '1 252 LOC',
    verdict: 'Перенести без изменений',
    reason:
      'Полная грамматика Cisco IOS в 11 модулях; в 10× богаче игрушечной грамматики terminal-grammar.ts (117 LOC) из PR #19.',
  },
  {
    source: 'my-gemini-mirror-site/src/cli-lab/scenarios/*.ts (11 шт.)',
    loc: '1 019 LOC',
    verdict: 'Перенести с сохранением исходных ID',
    reason:
      'Готовая линейка от cisco-ios-modes до cisco-four-switch-host-ring (4 коммутатора + 8 ПК + STP). Все ID сохраняются 1-в-1.',
  },
  {
    source: 'my-gemini-mirror-site/src/cli-lab/CliLabShell.tsx + 3 топологии',
    loc: '4 313 LOC',
    verdict: 'Заменить единым Workbench + TopologyCanvas',
    reason:
      'Монолитная оболочка и 3 дублирующихся графа (TopologyPanel / ExperimentalTopology / V2) несовместимы с Lab Core, Linux-хостами и редакционной системой Academy.',
  },
  {
    source: 'netops-academy (PR #19) src/laboratories/core/*',
    loc: '731 LOC',
    verdict: 'Сохранить как конверт жизненного цикла + расширить в v2',
    reason:
      'Сильные контракты версионирования (ContractRef), capabilities, PracticeReceipt (credit: none), неразрушающий журнал. Не превращать в универсальный симулятор!',
  },
  {
    source: 'netops-academy (PR #19) network-cli/terminal* и linux-lab/filesystem.ts',
    loc: '409 LOC',
    verdict: 'Заменить на адаптер legacy Cisco + POSIX VFS/Net Linux Engine',
    reason:
      'Ограничены 2-свичовым trunk и 3 жёстко зашитыми файлами; сценарий linux-lab-report-console сохраняется по точному ID поверх нового VFS-движка.',
  },
] as const;

export const ArchitectureBlueprintView: React.FC = () => {
  return (
    <div className="space-y-8 max-w-5xl">
      {/* Header */}
      <div className="space-y-2 pb-5 border-b border-[#dfd8c8] dark:border-slate-800">
        <div className="text-xs font-mono text-stone-500 dark:text-slate-400">
          Сверка репозиториев · my-gemini-mirror-site@6fb4b3b1 · netops-academy PR #19@a93a04c0 · develop@2e9ed0d6
        </div>
        <h2 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-slate-100">
          Архитектура инженерной среды лабораторий NetOps Academy
        </h2>
        <p className="text-sm text-stone-600 dark:text-slate-300 leading-relaxed max-w-3xl">
          Главный принцип: <strong className="text-stone-900 dark:text-slate-100">Lab Core остаётся тонким контрактом жизненного цикла</strong> (версии, capabilities, валидация снимков, квитанции, границы безопасности), а моделирование технологий выполняют независимые специализированные движки, объединённые общей топологической шиной <code className="font-mono">UnifiedTopologyGraph</code>.
        </p>
      </div>

      {/* 3 Core Architectural Decisions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="p-5 rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-slate-100">
            <Layers className="w-4 h-4 text-[#1e3a8a] dark:text-sky-400" />
            1. Разделение State и UI-буфера
          </div>
          <p className="text-xs text-stone-600 dark:text-slate-300 leading-relaxed">
            В PR #19 <code className="font-mono">isJsonState()</code> ограничивает снимок 4096 узлами и глубиной 12. Поэтому в <code className="font-mono">LabSnapshot.state</code> хранится только компактное каноническое состояние конфигов/VFS/линков (~250–600 узлов даже для кольца из 4 SW + 8 ПК), а история терминала, scrollback и кадры анимации пакетов живут в эфемерном UI-слое.
          </p>
        </div>

        <div className="p-5 rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-slate-100">
            <GitMerge className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            2. Единая топология 6 лабораторий
          </div>
          <p className="text-xs text-stone-600 dark:text-slate-300 leading-relaxed">
            Один и тот же граф узлов (<code className="font-mono">cisco-ios</code>, <code className="font-mono">linux-host</code>, <code className="font-mono">segment</code>) позволяет кликнуть по ПК на схеме Cisco и открыть Linux-терминал, собрать кольцо в Network Builder и запустить его в Network CLI, а затем инспектировать кадры в Packet Lab.
          </p>
        </div>

        <div className="p-5 rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-slate-100">
            <Shield className="w-4 h-4 text-stone-700 dark:text-slate-300" />
            3. Границы безопасности и R1-совместимость
          </div>
          <p className="text-xs text-stone-600 dark:text-slate-300 leading-relaxed">
            Ноль host shell, ноль <code className="font-mono">eval</code>, ноль сетевых запросов к облакам. Квитанции пишутся строго в <code className="font-mono">netops-academy-practice-receipts-v1:</code> с <code className="font-mono">credit: none</code> и не касаются <code className="font-mono">ModuleProgress</code> и R1-восстановления.
          </p>
        </div>
      </div>

      {/* File-by-File Reuse Map */}
      <div className="space-y-3">
        <h3 className="text-base font-semibold text-stone-900 dark:text-slate-100">
          Карта переиспользования конкретных файлов
        </h3>
        <div className="rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#dfd8c8] dark:border-slate-800 bg-[#f3eee2] dark:bg-slate-950/60 text-stone-500">
                <th className="py-2.5 px-4">Модуль / Файлы</th>
                <th className="py-2.5 px-3">Объём</th>
                <th className="py-2.5 px-3">Решение</th>
                <th className="py-2.5 px-4">Инженерное обоснование</th>
              </tr>
            </thead>
            <tbody>
              {REUSE_MAP.map((row) => (
                <tr key={row.source} className="border-b border-[#ece5d7] dark:border-slate-800/70 align-top">
                  <td className="py-3 px-4 font-mono text-[11px] text-stone-900 dark:text-slate-100">{row.source}</td>
                  <td className="py-3 px-3 font-mono tabular-nums text-stone-500 whitespace-nowrap">{row.loc}</td>
                  <td className="py-3 px-3 font-medium text-[#1e3a8a] dark:text-sky-300">{row.verdict}</td>
                  <td className="py-3 px-4 text-stone-600 dark:text-slate-300 leading-relaxed">{row.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Versioning & Honest Limitations */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
        <div className="p-5 rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 space-y-2">
          <div className="font-semibold text-sm text-stone-900 dark:text-slate-100">
            Версионирование и миграция без потерь
          </div>
          <ul className="space-y-1.5 text-stone-600 dark:text-slate-300 leading-relaxed">
            <li>• Сохраняем <code className="font-mono">LabSnapshot.schema = 1</code> для совместимости с тестами PR #19; расширенный адаптер получает <code className="font-mono">adapterRef.revision = 2</code>.</li>
            <li>• Все 11 legacy-сценариев переносятся под исходными ID (<code className="font-mono">cisco-four-switch-host-ring</code> и др.), а сценарий PR #19 <code className="font-mono">linux-lab-report-console</code> сохраняет ID и цели поверх нового VFS-движка.</li>
            <li>• Поэтапная интеграция с Федотом: (1) PR с переносом <code className="font-mono">cli-lab/engine</code> + адаптера в <code className="font-mono">engines/network-cli</code>; (2) PR с POSIX Linux Engine; (3) PR с единым Workbench UI и Network Builder handoff.</li>
          </ul>
        </div>

        <div className="p-5 rounded-lg bg-[#fcfaf4] dark:bg-slate-900 border border-[#dfd8c8] dark:border-slate-800 space-y-2">
          <div className="font-semibold text-sm text-stone-900 dark:text-slate-100 flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-500" />
            Честные ограничения текущего прототипа
          </div>
          <ul className="space-y-1.5 text-stone-600 dark:text-slate-300 leading-relaxed">
            <li>• L2/L3 связность в Cisco-движке — конфигурационно-форвардинговая модель CST STP + VLAN + SVI (реальные ICMP/ARP-пакеты, динамический OSPF/BGP и MAC learning пока не эмулируются).</li>
            <li>• Linux Lab — детерминированный клиентский POSIX-симулятор без реального ядра/контейнера и без запуска произвольных бинарников.</li>
            <li>• Code Lab выполняет статический разбор JSON и шаблонизацию без выполнения пользовательского JS/Python.</li>
            <li>• Квитанции имеют статус <code className="font-mono">credit: none</code> и хранятся локально в браузере (F5 не восстанавливает незавершённый CLI-сеанс).</li>
          </ul>
        </div>
      </div>
    </div>
  );
};
