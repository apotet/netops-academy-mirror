import React, { useState } from 'react';

export type PracticumId = 'snmp-01' | 'flow-01' | 'vm-01' | 'ansible-01';
export type PracticumFormat = 'browser' | 'local';

export interface PracticumSpec {
  readonly id: PracticumId;
  readonly index: string;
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
    index: '01',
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
    index: '02',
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
      'Исходящий канал WAN1 100 Мбит/с забит при чистых счётчиках ошибок. Отфильтруйте коллектор потоков по интерфейсу, направлению и окну, найдите источник и подтвердите разгрузку с 96 до 12 Мбит/с.',
    compactSummary:
      'Фильтрация потоков на WAN1, суммирование байтов по источнику и проверка разгрузки канала.',
    environment: '3 цели · без установки',
    ctaLabel: 'Открыть симуляцию',
  },
  {
    id: 'vm-01',
    index: '03',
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
    ctaLabel: 'Открыть практикум',
  },
  {
    id: 'ansible-01',
    index: '04',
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
    ctaLabel: 'Открыть практикум',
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
        <svg viewBox="0 0 320 120" className={common} fill="none" aria-hidden="true">
          <defs>
            <pattern id="prac-draft-snmp" width="16" height="16" patternUnits="userSpaceOnUse">
              <path d="M 16 0 L 0 0 0 16" stroke="currentColor" strokeOpacity="0.06" strokeWidth="0.7" />
            </pattern>
          </defs>
          <rect width="320" height="120" fill="url(#prac-draft-snmp)" />
          {/* Switch chassis */}
          <rect x="24" y="22" width="112" height="76" rx="5" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.1" />
          <line x1="24" y1="38" x2="136" y2="38" stroke="currentColor" strokeOpacity="0.2" strokeWidth="0.9" />
          <text x="34" y="33" fontSize="8" fontFamily="monospace" fill="currentColor" opacity="0.65">SW-01 · SNMP</text>
          {/* Port P1 */}
          <rect x="34" y="47" width="92" height="19" rx="3" stroke="currentColor" strokeOpacity="0.28" strokeWidth="0.9" />
          <text x="42" y="60" fontSize="8.5" fontFamily="monospace" fill="currentColor" opacity="0.78">P1 · UP</text>
          <text x="118" y="60" textAnchor="end" fontSize="8" fontFamily="monospace" className="fill-[#14532d] dark:fill-[#6ee7b7]">Δ 0</text>
          {/* Port P2 */}
          <rect x="34" y="72" width="92" height="19" rx="3" className="stroke-[#14532d] dark:stroke-[#6ee7b7]" strokeWidth="1.2" />
          <text x="42" y="85" fontSize="8.5" fontFamily="monospace" fill="currentColor" opacity="0.92">P2 · UP</text>
          <text x="118" y="85" textAnchor="end" fontSize="8" fontFamily="monospace" className="fill-[#14532d] dark:fill-[#6ee7b7]" fontWeight="600">+FCS</text>
          {/* Connector */}
          <path d="M 136 81 L 166 81" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1" strokeDasharray="3 2" />
          <path d="M 161 78 L 167 81 L 161 84" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1" />
          {/* Time series plot */}
          <rect x="172" y="22" width="124" height="76" rx="5" stroke="currentColor" strokeOpacity="0.34" strokeWidth="1.1" />
          <text x="182" y="35" fontSize="7.5" fontFamily="monospace" fill="currentColor" opacity="0.62">dot3StatsFCSErrors</text>
          <line x1="182" y1="84" x2="286" y2="84" stroke="currentColor" strokeOpacity="0.26" strokeWidth="0.9" />
          <rect x="188" y="72" width="12" height="12" rx="1.5" className="fill-[#14532d]/30 dark:fill-[#6ee7b7]/30" />
          <rect x="206" y="60" width="12" height="24" rx="1.5" className="fill-[#14532d]/55 dark:fill-[#6ee7b7]/55" />
          <rect x="224" y="46" width="12" height="38" rx="1.5" className="fill-[#14532d]/85 dark:fill-[#6ee7b7]/80" />
          <line x1="244" y1="42" x2="244" y2="86" className="stroke-[#14532d] dark:stroke-[#6ee7b7]" strokeWidth="0.9" strokeDasharray="2 2" />
          <rect x="252" y="81" width="12" height="3" rx="1" className="fill-[#14532d]/50 dark:fill-[#6ee7b7]/50" />
          <rect x="270" y="81" width="12" height="3" rx="1" className="fill-[#14532d]/50 dark:fill-[#6ee7b7]/50" />
          <text x="182" y="94" fontSize="7.5" fontFamily="monospace" fill="currentColor" opacity="0.55">60s · Δ = 0</text>
        </svg>
      );

    case 'flow-01':
      return (
        <svg viewBox="0 0 320 120" className={common} fill="none" aria-hidden="true">
          <defs>
            <pattern id="prac-draft-flow" width="16" height="16" patternUnits="userSpaceOnUse">
              <path d="M 16 0 L 0 0 0 16" stroke="currentColor" strokeOpacity="0.06" strokeWidth="0.7" />
            </pattern>
          </defs>
          <rect width="320" height="120" fill="url(#prac-draft-flow)" />
          <rect x="24" y="20" width="272" height="80" rx="5" stroke="currentColor" strokeOpacity="0.36" strokeWidth="1.1" />
          <line x1="24" y1="38" x2="296" y2="38" stroke="currentColor" strokeOpacity="0.2" strokeWidth="0.9" />
          <text x="36" y="32" fontSize="8" fontFamily="monospace" fill="currentColor" opacity="0.72">WAN1 · OUT · 100M</text>
          <text x="284" y="32" textAnchor="end" fontSize="8" fontFamily="monospace" className="fill-[#14532d] dark:fill-[#6ee7b7]" fontWeight="600">96 → 12 Mbps</text>
          {/* Incident bar */}
          <text x="36" y="54" fontSize="7.5" fontFamily="monospace" fill="currentColor" opacity="0.6">t0 · 720 MB</text>
          <rect x="36" y="59" width="212" height="11" rx="2.5" stroke="currentColor" strokeOpacity="0.24" strokeWidth="0.8" />
          <rect x="36" y="59" width="184" height="11" rx="2.5" className="fill-[#14532d]/80 dark:fill-[#6ee7b7]/75" />
          <text x="284" y="68" textAnchor="end" fontSize="8" fontFamily="monospace" fill="currentColor" opacity="0.82">87.5%</text>
          {/* Recovered bar */}
          <text x="36" y="83" fontSize="7.5" fontFamily="monospace" fill="currentColor" opacity="0.6">t+2 · 90 MB</text>
          <rect x="36" y="87" width="212" height="8" rx="2" stroke="currentColor" strokeOpacity="0.24" strokeWidth="0.8" />
          <rect x="36" y="87" width="28" height="8" rx="2" className="fill-[#14532d]/45 dark:fill-[#6ee7b7]/45" />
          <text x="284" y="94" textAnchor="end" fontSize="8" fontFamily="monospace" className="fill-[#14532d] dark:fill-[#6ee7b7]">12%</text>
        </svg>
      );

    case 'vm-01':
      return (
        <svg viewBox="0 0 320 120" className={common} fill="none" aria-hidden="true">
          <defs>
            <pattern id="prac-draft-vm" width="16" height="16" patternUnits="userSpaceOnUse">
              <path d="M 16 0 L 0 0 0 16" stroke="currentColor" strokeOpacity="0.06" strokeWidth="0.7" />
            </pattern>
          </defs>
          <rect width="320" height="120" fill="url(#prac-draft-vm)" />
          <rect x="24" y="38" width="74" height="44" rx="5" stroke="currentColor" strokeOpacity="0.42" strokeWidth="1.1" />
          <text x="61" y="57" textAnchor="middle" fontSize="8.5" fontFamily="monospace" fill="currentColor" opacity="0.88">CLIENT</text>
          <text x="61" y="71" textAnchor="middle" fontSize="7.5" fontFamily="monospace" fill="currentColor" opacity="0.6">curl :8080</text>
          <path d="M 98 60 L 142 60" className="stroke-[#1e3a8a] dark:stroke-[#93c5fd]" strokeWidth="1.2" />
          <path d="M 136 56.5 L 143 60 L 136 63.5" className="stroke-[#1e3a8a] dark:stroke-[#93c5fd]" strokeWidth="1.2" />
          <text x="120" y="52" textAnchor="middle" fontSize="7.5" fontFamily="monospace" className="fill-[#1e3a8a] dark:fill-[#93c5fd]">/health</text>
          <rect x="148" y="18" width="148" height="84" rx="6" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.1" strokeDasharray="4 2.5" />
          <text x="160" y="33" fontSize="7.5" fontFamily="monospace" fill="currentColor" opacity="0.68">UBUNTU 24.04 · VM</text>
          <rect x="160" y="42" width="124" height="32" rx="4" className="stroke-[#1e3a8a] dark:stroke-[#93c5fd]" strokeWidth="1.2" />
          <text x="170" y="56" fontSize="8" fontFamily="monospace" fill="currentColor" opacity="0.9">netops-vm01.service</text>
          <text x="170" y="68" fontSize="7.5" fontFamily="monospace" className="fill-[#1e3a8a] dark:fill-[#93c5fd]">journalctl · 200 OK</text>
          <text x="160" y="92" fontSize="7.5" fontFamily="monospace" fill="currentColor" opacity="0.58">Host-only · snapshot</text>
        </svg>
      );

    case 'ansible-01':
      return (
        <svg viewBox="0 0 320 120" className={common} fill="none" aria-hidden="true">
          <defs>
            <pattern id="prac-draft-ans" width="16" height="16" patternUnits="userSpaceOnUse">
              <path d="M 16 0 L 0 0 0 16" stroke="currentColor" strokeOpacity="0.06" strokeWidth="0.7" />
            </pattern>
          </defs>
          <rect width="320" height="120" fill="url(#prac-draft-ans)" />
          <rect x="24" y="30" width="96" height="60" rx="5" className="stroke-[#1e3a8a] dark:stroke-[#93c5fd]" strokeWidth="1.25" />
          <text x="72" y="49" textAnchor="middle" fontSize="8.5" fontFamily="monospace" fill="currentColor" opacity="0.92" fontWeight="600">ANSIBLE</text>
          <text x="72" y="64" textAnchor="middle" fontSize="7.5" fontFamily="monospace" className="fill-[#1e3a8a] dark:fill-[#93c5fd]">--check --diff</text>
          <text x="72" y="79" textAnchor="middle" fontSize="7.5" fontFamily="monospace" fill="currentColor" opacity="0.6">workers: 1 → 4</text>
          <path d="M 120 50 C 152 50, 154 37, 186 37" className="stroke-[#1e3a8a] dark:stroke-[#93c5fd]" strokeWidth="1.2" />
          <path d="M 120 70 C 152 70, 154 83, 186 83" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.1" strokeDasharray="3 2" />
          <text x="152" y="63" textAnchor="middle" fontSize="7.5" fontFamily="monospace" fill="currentColor" opacity="0.65">SSH</text>
          <rect x="190" y="20" width="106" height="34" rx="4" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.1" />
          <text x="200" y="35" fontSize="8.5" fontFamily="monospace" fill="currentColor" opacity="0.9">app01</text>
          <text x="286" y="35" textAnchor="end" fontSize="7.5" fontFamily="monospace" className="fill-[#1e3a8a] dark:fill-[#93c5fd]">step 1</text>
          <text x="200" y="47" fontSize="7.5" fontFamily="monospace" fill="currentColor" opacity="0.58">changed=0</text>
          <rect x="190" y="66" width="106" height="34" rx="4" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.1" />
          <text x="200" y="81" fontSize="8.5" fontFamily="monospace" fill="currentColor" opacity="0.9">app02</text>
          <text x="286" y="81" textAnchor="end" fontSize="7.5" fontFamily="monospace" fill="currentColor" opacity="0.6">step 2</text>
          <text x="200" y="93" fontSize="7.5" fontFamily="monospace" fill="currentColor" opacity="0.58">changed=0</text>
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
      {/* Clean filter bar (Manrope for Russian copy, tabular mono strictly for counts) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Фильтр практикумов по формату"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#f3efe7] dark:bg-[#1b1916] border border-[#dcd4c6] dark:border-[#35312b]"
        >
          {(
            [
              ['all', 'Все', PRACTICUMS.length],
              ['browser', 'В браузере', browserCount],
              ['local', 'Локально · ZIP', localCount],
            ] as const
          ).map(([value, label, count]) => {
            const active = filter === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                data-practicum-filter={value}
                onClick={() => setFilter(value)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#fffdf9] dark:bg-[#2a2722] text-[#1c1917] dark:text-[#f5f0e6] shadow-xs'
                    : 'text-[#57534e] dark:text-[#bfb7a9] hover:text-[#1c1917] dark:hover:text-[#f5f0e6]'
                }`}
              >
                <span>{label}</span>
                <span className="ml-1.5 font-mono tabular-nums text-[11px] opacity-70">{count}</span>
              </button>
            );
          })}
        </div>

        <p className="text-xs text-[#6e6860] dark:text-[#9e9688]">
          Отдельные редакционные страницы · тема синхронизируется автоматически
        </p>
      </div>

      {/* Editorial 2-column monograph grid */}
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
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6e6860] dark:text-[#9e9688]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="font-mono tabular-nums text-[11px] font-medium text-[#1c1917]/75 dark:text-[#f5f0e6]/75">
                        {item.textbookCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.domain}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-[11px]">{item.duration}</span>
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
                    className="text-xl font-semibold tracking-tight text-[#1c1917] dark:text-[#f5f0e6] group-hover:text-[#1e3a8a] dark:group-hover:text-[#93c5fd] transition-colors"
                    style={{
                      fontFamily: "'Source Serif 4', 'Playfair Display', Georgia, serif",
                      textWrap: 'balance',
                    }}
                  >
                    {item.code} · {item.title}
                  </h2>

                  <p className="text-[13.5px] leading-relaxed text-[#57534e] dark:text-[#bfb7a9]">
                    {item.summary}
                  </p>
                </div>

                <div className="pt-3 border-t border-[#e9e2d6] dark:border-[#282520] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#6e6860] dark:text-[#9e9688]">
                    {item.environment}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#1e3a8a] dark:text-[#93c5fd]">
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
