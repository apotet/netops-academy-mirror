import React, { useState } from 'react';

export type PracticumId = 'snmp-01' | 'flow-01' | 'vm-01' | 'ansible-01';
export type PracticumFormat = 'browser' | 'local';

export interface PracticumSpec {
  readonly id: PracticumId;
  readonly code: string;
  readonly path: string;
  readonly title: string;
  readonly shortTitle: string;
  readonly domain: string;
  readonly textbookCode: string;
  readonly format: PracticumFormat;
  readonly formatLabel: string;
  readonly formatShort: string;
  readonly duration: string;
  readonly summary: string;
  readonly compactSummary: string;
  readonly environment: string;
  readonly ctaLabel: string;
}

export const PRACTICUMS: readonly PracticumSpec[] = [
  {
    id: 'snmp-01',
    code: 'SNMP 01',
    path: 'telemetry-pilot/snmp-01',
    title: 'Ошибки порта при живом линке',
    shortTitle: 'Ошибки порта при живом линке',
    domain: 'Телеметрия · Zabbix / SNMP',
    textbookCode: 'OPS-X',
    format: 'browser',
    formatLabel: 'В браузере · симуляция',
    formatShort: 'В браузере',
    duration: '8 мин',
    summary:
      'Оба порта коммутатора в состоянии UP, но хост теряет пакеты. Сравните последовательные замеры FCS, отличите накопленный счётчик от активного роста и подтвердите ремонт под нагрузкой.',
    compactSummary:
      'Разбор счётчиков FCS при живом линке: отличить накопленное число от роста под нагрузкой.',
    environment: '3 цели · без установки',
    ctaLabel: 'Открыть симуляцию',
  },
  {
    id: 'flow-01',
    code: 'NetFlow 01',
    path: 'telemetry-pilot/flow-01',
    title: 'Кто забил канал?',
    shortTitle: 'Кто забил канал?',
    domain: 'Телеметрия · NetFlow',
    textbookCode: 'OPS-X',
    format: 'browser',
    formatLabel: 'В браузере · симуляция',
    formatShort: 'В браузере',
    duration: '8 мин',
    summary:
      'Исходящий канал WAN1 100 Мбит/с забит при чистых счётчиках ошибок. Отфильтруйте коллектор потоков по интерфейсу, направлению и окну, найдите источник (96 → 12 Мбит/с) и подтвердите разгрузку.',
    compactSummary:
      'Фильтрация потоков на WAN1, суммирование байтов по источнику и проверка разгрузки канала.',
    environment: '3 цели · без установки',
    ctaLabel: 'Открыть симуляцию',
  },
  {
    id: 'vm-01',
    code: 'VM 01',
    path: 'vm-labs/01-systemd',
    title: 'Первый инцидент Linux: служба не запускается',
    shortTitle: 'Первый инцидент Linux',
    domain: 'Администрирование · systemd',
    textbookCode: 'SYS-01',
    format: 'local',
    formatLabel: 'Локально · ВМ + ZIP',
    formatShort: 'Локально · ZIP',
    duration: '20–30 мин',
    summary:
      'После правки конфига служба netops-vm01.service перестала отвечать на TCP 8080 /health. Подтвердите отказ с клиента, найдите первопричину в journalctl, снимите diff и верните HTTP 200.',
    compactSummary:
      'Инцидент на отдельной Ubuntu 24.04 VM: journalctl, правка конфига с diff и проверка HTTP 200.',
    environment: 'Ubuntu 24.04 VM · архив .zip',
    ctaLabel: 'Инструкция и ZIP',
  },
  {
    id: 'ansible-01',
    code: 'Ansible 01',
    path: 'automation-labs/01-ansible',
    title: 'Два узла, один конфиг',
    shortTitle: 'Два узла, один конфиг',
    domain: 'Автоматизация · Ansible',
    textbookCode: 'AUT-01',
    format: 'local',
    formatLabel: 'Локально · Docker + ZIP',
    formatShort: 'Локально · ZIP',
    duration: '20 мин',
    summary:
      'Поднимите число воркеров с 1 до 4 поэтапно: сначала --check --diff и выкладка на app01 без влияния на app02, затем второй узел и доказательство идемпотентности (changed=0).',
    compactSummary:
      'Поэтапная выкладка шаблона на app01 и app02 через --check --diff и проверка changed=0.',
    environment: 'Docker, SSH, Ansible · архив .zip',
    ctaLabel: 'Инструкция и ZIP',
  },
];

export function practicumHref(path: string, isDark: boolean): string {
  const cleanPath = path.replace(/^\/+|\/+$/g, '');
  const theme = isDark ? 'dark' : 'light';
  return `./${cleanPath}/?theme=${theme}`;
}

const PracticumSchematicPlate: React.FC<{ readonly id: PracticumId }> = ({ id }) => {
  const common = 'w-full h-full select-none';
  switch (id) {
    case 'snmp-01':
      return (
        <svg viewBox="0 0 280 120" className={common} fill="none" aria-hidden="true">
          <defs>
            <pattern id="prac-grid-snmp" width="16" height="16" patternUnits="userSpaceOnUse">
              <path d="M 16 0 L 0 0 0 16" stroke="currentColor" strokeOpacity="0.06" strokeWidth="0.7" />
            </pattern>
          </defs>
          <rect width="280" height="120" fill="url(#prac-grid-snmp)" />
          {/* Switch bar */}
          <rect x="20" y="22" width="102" height="76" rx="4" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.2" />
          <line x1="20" y1="38" x2="122" y2="38" stroke="currentColor" strokeOpacity="0.22" strokeWidth="0.9" />
          <text x="28" y="33" fontSize="7" fontFamily="monospace" fill="currentColor" opacity="0.7">SW-ACCESS · SNMP</text>
          {/* Port P1 */}
          <rect x="28" y="47" width="86" height="18" rx="3" stroke="currentColor" strokeOpacity="0.3" strokeWidth="0.9" />
          <text x="34" y="59" fontSize="7.5" fontFamily="monospace" fill="currentColor" opacity="0.8">P1 · UP</text>
          <text x="108" y="59" textAnchor="end" fontSize="7" fontFamily="monospace" className="fill-[#14532d] dark:fill-[#6ee7b7]">Δ 0</text>
          {/* Port P2 */}
          <rect x="28" y="71" width="86" height="18" rx="3" className="stroke-[#14532d] dark:stroke-[#6ee7b7]" strokeWidth="1.2" />
          <text x="34" y="83" fontSize="7.5" fontFamily="monospace" fill="currentColor" opacity="0.9">P2 · UP</text>
          <text x="108" y="83" textAnchor="end" fontSize="7" fontFamily="monospace" className="fill-[#14532d] dark:fill-[#6ee7b7]" fontWeight="600">+FCS</text>
          {/* Poll arrow */}
          <path d="M 122 80 L 146 80" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1" strokeDasharray="3 2" />
          <path d="M 142 77 L 147 80 L 142 83" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1" />
          {/* Time series chart */}
          <rect x="150" y="22" width="110" height="76" rx="4" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.1" />
          <text x="158" y="34" fontSize="7" fontFamily="monospace" fill="currentColor" opacity="0.65">dot3StatsFCSErrors</text>
          <line x1="158" y1="84" x2="252" y2="84" stroke="currentColor" strokeOpacity="0.28" strokeWidth="0.9" />
          {/* Rising error bars then flat after repair */}
          <rect x="164" y="74" width="10" height="10" className="fill-[#14532d]/30 dark:fill-[#6ee7b7]/30" />
          <rect x="180" y="64" width="10" height="20" className="fill-[#14532d]/50 dark:fill-[#6ee7b7]/50" />
          <rect x="196" y="48" width="10" height="36" className="fill-[#14532d]/80 dark:fill-[#6ee7b7]/80" />
          <line x1="213" y1="42" x2="213" y2="86" className="stroke-[#14532d] dark:stroke-[#6ee7b7]" strokeWidth="0.9" strokeDasharray="2 2" />
          <rect x="220" y="81" width="10" height="3" className="fill-[#14532d]/45 dark:fill-[#6ee7b7]/45" />
          <rect x="236" y="81" width="10" height="3" className="fill-[#14532d]/45 dark:fill-[#6ee7b7]/45" />
          <text x="158" y="94" fontSize="6.5" fontFamily="monospace" fill="currentColor" opacity="0.55">60s poll · Δ = 0 after fix</text>
        </svg>
      );

    case 'flow-01':
      return (
        <svg viewBox="0 0 280 120" className={common} fill="none" aria-hidden="true">
          <defs>
            <pattern id="prac-grid-flow" width="16" height="16" patternUnits="userSpaceOnUse">
              <path d="M 16 0 L 0 0 0 16" stroke="currentColor" strokeOpacity="0.06" strokeWidth="0.7" />
            </pattern>
          </defs>
          <rect width="280" height="120" fill="url(#prac-grid-flow)" />
          {/* WAN pipe frame */}
          <rect x="20" y="20" width="240" height="80" rx="4" stroke="currentColor" strokeOpacity="0.38" strokeWidth="1.1" />
          <line x1="20" y1="36" x2="260" y2="36" stroke="currentColor" strokeOpacity="0.2" strokeWidth="0.9" />
          <text x="28" y="31" fontSize="7" fontFamily="monospace" fill="currentColor" opacity="0.75">WAN1 · OUT · 100 Мбит/с</text>
          <text x="252" y="31" textAnchor="end" fontSize="7" fontFamily="monospace" className="fill-[#14532d] dark:fill-[#6ee7b7]" fontWeight="600">96 → 12 Мбит/с</text>
          {/* Before bar (backup 87.5% + work 12.5%) */}
          <text x="28" y="51" fontSize="7" fontFamily="monospace" fill="currentColor" opacity="0.65">t0 · инцидент</text>
          <rect x="28" y="55" width="194" height="12" rx="2" stroke="currentColor" strokeOpacity="0.25" strokeWidth="0.8" />
          <rect x="28" y="55" width="164" height="12" rx="2" className="fill-[#14532d]/75 dark:fill-[#6ee7b7]/70" />
          <rect x="194" y="55" width="24" height="12" rx="1" fill="currentColor" fillOpacity="0.2" />
          <text x="228" y="64" fontSize="7" fontFamily="monospace" fill="currentColor" opacity="0.8">720 MB</text>
          {/* After bar */}
          <text x="28" y="81" fontSize="7" fontFamily="monospace" fill="currentColor" opacity="0.65">t+2 · после переноса</text>
          <rect x="28" y="85" width="194" height="9" rx="2" stroke="currentColor" strokeOpacity="0.25" strokeWidth="0.8" />
          <rect x="28" y="85" width="24" height="9" rx="2" className="fill-[#14532d]/45 dark:fill-[#6ee7b7]/45" />
          <text x="228" y="92" fontSize="7" fontFamily="monospace" className="fill-[#14532d] dark:fill-[#6ee7b7]">90 MB</text>
        </svg>
      );

    case 'vm-01':
      return (
        <svg viewBox="0 0 280 120" className={common} fill="none" aria-hidden="true">
          <defs>
            <pattern id="prac-grid-vm" width="16" height="16" patternUnits="userSpaceOnUse">
              <path d="M 16 0 L 0 0 0 16" stroke="currentColor" strokeOpacity="0.06" strokeWidth="0.7" />
            </pattern>
          </defs>
          <rect width="280" height="120" fill="url(#prac-grid-vm)" />
          {/* Client box */}
          <rect x="20" y="38" width="66" height="44" rx="4" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.1" />
          <text x="53" y="56" textAnchor="middle" fontSize="7.5" fontFamily="monospace" fill="currentColor" opacity="0.85">CLIENT</text>
          <text x="53" y="69" textAnchor="middle" fontSize="6.5" fontFamily="monospace" fill="currentColor" opacity="0.6">curl :8080</text>
          {/* Probe arrow */}
          <path d="M 86 60 L 122 60" className="stroke-[#1e3a8a] dark:stroke-[#93c5fd]" strokeWidth="1.2" />
          <path d="M 117 57 L 123 60 L 117 63" className="stroke-[#1e3a8a] dark:stroke-[#93c5fd]" strokeWidth="1.2" />
          <text x="104" y="53" textAnchor="middle" fontSize="6.5" fontFamily="monospace" className="fill-[#1e3a8a] dark:fill-[#93c5fd]">/health</text>
          {/* Isolated VM container */}
          <rect x="126" y="18" width="134" height="84" rx="5" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.2" strokeDasharray="4 2" />
          <text x="135" y="31" fontSize="7" fontFamily="monospace" fill="currentColor" opacity="0.7">UBUNTU 24.04 · VM</text>
          {/* Service unit card inside VM */}
          <rect x="136" y="38" width="114" height="30" rx="3" className="stroke-[#1e3a8a] dark:stroke-[#93c5fd]" strokeWidth="1.2" />
          <text x="143" y="50" fontSize="7" fontFamily="monospace" fill="currentColor" opacity="0.9">netops-vm01.service</text>
          <text x="143" y="61" fontSize="6.5" fontFamily="monospace" className="fill-[#1e3a8a] dark:fill-[#93c5fd]">journalctl · diff · 200 OK</text>
          {/* Snapshot footer */}
          <line x1="136" y1="80" x2="250" y2="80" stroke="currentColor" strokeOpacity="0.2" strokeWidth="0.9" />
          <text x="136" y="93" fontSize="6.5" fontFamily="monospace" fill="currentColor" opacity="0.6">Host-only · snapshot ready</text>
        </svg>
      );

    case 'ansible-01':
      return (
        <svg viewBox="0 0 280 120" className={common} fill="none" aria-hidden="true">
          <defs>
            <pattern id="prac-grid-ans" width="16" height="16" patternUnits="userSpaceOnUse">
              <path d="M 16 0 L 0 0 0 16" stroke="currentColor" strokeOpacity="0.06" strokeWidth="0.7" />
            </pattern>
          </defs>
          <rect width="280" height="120" fill="url(#prac-grid-ans)" />
          {/* Control node */}
          <rect x="20" y="32" width="84" height="56" rx="4" className="stroke-[#1e3a8a] dark:stroke-[#93c5fd]" strokeWidth="1.3" />
          <text x="62" y="48" textAnchor="middle" fontSize="7.5" fontFamily="monospace" fill="currentColor" opacity="0.9" fontWeight="600">ANSIBLE</text>
          <text x="62" y="61" textAnchor="middle" fontSize="6.5" fontFamily="monospace" className="fill-[#1e3a8a] dark:fill-[#93c5fd]">--check --diff</text>
          <text x="62" y="75" textAnchor="middle" fontSize="6.5" fontFamily="monospace" fill="currentColor" opacity="0.6">workers: 1 → 4</text>
          {/* SSH fanout */}
          <path d="M 104 52 C 132 52, 134 38, 162 38" className="stroke-[#1e3a8a] dark:stroke-[#93c5fd]" strokeWidth="1.2" />
          <path d="M 104 68 C 132 68, 134 82, 162 82" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.1" strokeDasharray="3 2" />
          <text x="133" y="41" textAnchor="middle" fontSize="6.5" fontFamily="monospace" fill="currentColor" opacity="0.65">SSH</text>
          {/* Managed node 1 */}
          <rect x="164" y="20" width="96" height="34" rx="4" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.1" />
          <text x="172" y="34" fontSize="7.5" fontFamily="monospace" fill="currentColor" opacity="0.9">app01</text>
          <text x="252" y="34" textAnchor="end" fontSize="6.5" fontFamily="monospace" className="fill-[#1e3a8a] dark:fill-[#93c5fd]">step 1</text>
          <text x="172" y="46" fontSize="6.5" fontFamily="monospace" fill="currentColor" opacity="0.6">changed=0 on re-run</text>
          {/* Managed node 2 */}
          <rect x="164" y="66" width="96" height="34" rx="4" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.1" />
          <text x="172" y="80" fontSize="7.5" fontFamily="monospace" fill="currentColor" opacity="0.9">app02</text>
          <text x="252" y="80" textAnchor="end" fontSize="6.5" fontFamily="monospace" fill="currentColor" opacity="0.6">step 2</text>
          <text x="172" y="92" fontSize="6.5" fontFamily="monospace" fill="currentColor" opacity="0.6">changed=0 on re-run</text>
        </svg>
      );
  }
};

export interface PracticumsViewProps {
  readonly isDark: boolean;
}

type FormatFilter = 'all' | PracticumFormat;

export const PracticumsView: React.FC<PracticumsViewProps> = ({ isDark }) => {
  const [filter, setFilter] = useState<FormatFilter>('all');

  const visibleItems =
    filter === 'all' ? PRACTICUMS : PRACTICUMS.filter((item) => item.format === filter);

  const browserCount = PRACTICUMS.filter((item) => item.format === 'browser').length;
  const localCount = PRACTICUMS.filter((item) => item.format === 'local').length;

  return (
    <div className="space-y-5">
      {/* Compact filter toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Фильтр практикумов по формату"
          className="flex flex-wrap items-center gap-1.5"
        >
          {(
            [
              ['all', `Все · ${PRACTICUMS.length}`],
              ['browser', `В браузере · ${browserCount}`],
              ['local', `Локально · ZIP · ${localCount}`],
            ] as const
          ).map(([value, label]) => {
            const active = filter === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                data-practicum-filter={value}
                onClick={() => setFilter(value)}
                className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1c1917] dark:bg-[#f5f0e6] text-[#faf8f4] dark:text-[#131210] border-[#1c1917] dark:border-[#f5f0e6]'
                    : 'bg-[#fffdf9] dark:bg-[#1b1916] text-[#57534e] dark:text-[#bfb7a9] border-[#dcd4c6] dark:border-[#35312b] hover:border-[#1c1917]/40 dark:hover:border-[#f5f0e6]/40 hover:text-[#1c1917] dark:hover:text-[#f5f0e6]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <p className="text-xs font-mono tabular-nums text-[#6e6860] dark:text-[#9e9688]">
          Отдельные страницы · независимые кейсы без квитанций
        </p>
      </div>

      {/* Editorial 2-column grid matching PracticeHubGrid card craft */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
        {visibleItems.map((item) => {
          const isBrowser = item.format === 'browser';
          return (
            <a
              key={item.id}
              href={practicumHref(item.path, isDark)}
              data-practicum-item={item.id}
              className="group text-left flex flex-col rounded-[10px] border border-[#dcd4c6] dark:border-[#35312b] bg-[#fffdf9] dark:bg-[#1b1916] hover:border-[#1e3a8a] dark:hover:border-[#93c5fd] hover:-translate-y-0.5 transition-all duration-150 overflow-hidden focus-visible:outline-2 focus-visible:outline-[#1e3a8a] dark:focus-visible:outline-[#93c5fd] focus-visible:outline-offset-2"
            >
              <div className="w-full h-36 sm:h-40 bg-[#f3efe7]/85 dark:bg-[#22201c] border-b border-[#e9e2d6] dark:border-[#282520] text-[#57534e] dark:text-[#9e9688] px-3 py-2">
                <PracticumSchematicPlate id={item.id} />
              </div>

              <div className="flex-1 p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[#6e6860] dark:text-[#9e9688]">
                    <span>
                      {item.textbookCode} · {item.domain} · {item.duration}
                    </span>
                    <span
                      className={
                        isBrowser
                          ? 'text-[#14532d] dark:text-[#6ee7b7] font-semibold'
                          : 'text-[#1e3a8a] dark:text-[#93c5fd] font-semibold'
                      }
                    >
                      {item.formatLabel}
                    </span>
                  </div>

                  <h2
                    className="text-xl font-bold tracking-tight text-[#1c1917] dark:text-[#f5f0e6] group-hover:text-[#1e3a8a] dark:group-hover:text-[#93c5fd] transition-colors"
                    style={{ fontFamily: "'Playfair Display', 'Fraunces', Georgia, serif" }}
                  >
                    {item.code} · {item.title}
                  </h2>

                  <p className="text-[13px] leading-relaxed text-[#57534e] dark:text-[#bfb7a9]">
                    {item.summary}
                  </p>
                </div>

                <div className="pt-3 border-t border-[#e9e2d6] dark:border-[#282520] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono tabular-nums text-[#6e6860] dark:text-[#9e9688]">
                    {item.environment}
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-[#1e3a8a] dark:text-[#93c5fd]">
                    <span>{item.ctaLabel}</span>
                    <span
                      aria-hidden="true"
                      className="transition-transform duration-150 group-hover:translate-x-0.5"
                    >
                      →
                    </span>
                  </span>
                </div>
              </div>
            </a>
          );
        })}
      </div>
    </div>
  );
};
