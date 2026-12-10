import React from 'react';
import { PRACTICUMS, practicumHref } from './Practicums';

export type PracticeWorkbenchId =
  | 'network-cli'
  | 'linux-lab'
  | 'ip-lab'
  | 'packet-lab'
  | 'network-builder'
  | 'code-lab'
  | 'cloud-lab';

export interface PracticeHubCardSpec {
  readonly id: PracticeWorkbenchId;
  readonly title: string;
  readonly kicker: string;
  readonly metric: string;
  readonly summary: string;
  readonly featured?: boolean;
  readonly accent?: 'cobalt' | 'emerald' | 'bronze';
}

export const PRACTICE_HUB_CARDS: readonly PracticeHubCardSpec[] = [
  {
    id: 'network-cli',
    title: 'Network CLI',
    kicker: 'NET-04 · NET-07 · NET-08 · SEC-X',
    metric: '56 сценариев · 442 команды Cisco',
    summary:
      'Полноценная консоль Cisco IOS: VLAN, 802.1Q trunk, STP, OSPF, BGP, VXLAN EVPN, NAT, ZBFW и свободный полигон.',
    featured: true,
    accent: 'cobalt',
  },
  {
    id: 'linux-lab',
    title: 'Linux Lab',
    kicker: 'SYS-01 · Инструменты NetOps',
    metric: '45 сценариев · 10 треков + вводный · Sandbox',
    summary:
      'POSIX VFS, права и владельцы, systemd-сервисы, диагностика по логам, iproute2/VLSM/VLAN 802.1Q, UFW и кросс-топология Linux + Cisco.',
    featured: true,
    accent: 'emerald',
  },
  {
    id: 'ip-lab',
    title: 'IP Lab',
    kicker: 'NET-05 · IPv4 & IPv6',
    metric: '14 режимов · 32 бита и RFC 5952',
    summary:
      'Устный и побитовый тренажёр масок CIDR, шага подсети, хостов, broadcast, VLSM, калькулятор 8 бит октета и IPv6.',
    featured: true,
    accent: 'cobalt',
  },
  {
    id: 'packet-lab',
    title: 'Packet Lab',
    kicker: 'NET-03 · OPS-X',
    metric: 'Захват и разбор L2 / 802.1Q / L3',
    summary:
      'Пошаговая инспекция заголовков кадра на каждом хопе маршрута и диагностика сброса на асимметричном trunk.',
    accent: 'bronze',
  },
  {
    id: 'network-builder',
    title: 'Network Builder',
    kicker: 'ARC-01 · Проектирование',
    metric: 'Редактор схемы · live STP',
    summary:
      'Конструктор топологии коммутаторов и хостов с живым расчётом STP и прямым экспортом схемы в Network CLI.',
    accent: 'cobalt',
  },
  {
    id: 'code-lab',
    title: 'Code Lab',
    kicker: 'AUT-01 · Автоматизация',
    metric: 'Аудит JSON · генератор IOS',
    summary:
      'Декларативная проверка намерений сети по JSON-модели и детерминированная генерация конфигураций устройств.',
    accent: 'emerald',
  },
  {
    id: 'cloud-lab',
    title: 'Cloud Lab',
    kicker: 'CLD-01 · Облачные сети',
    metric: 'VPC · Security Groups · потоки',
    summary:
      'Проектирование сегментов VPC, таблиц маршрутизации и правил Security Groups с проверкой прохождения трафика.',
    accent: 'cobalt',
  },
];

function IsometricSchematicPlate({ id }: { readonly id: PracticeWorkbenchId }) {
  // Architectural 30-degree isometric vector schematics in editorial drafting ink.
  const gridPatternId = `iso-grid-${id}`;

  return (
    <svg
      viewBox="0 0 320 148"
      className="w-full h-full block"
      role="img"
      aria-hidden="true"
    >
      <defs>
        <pattern
          id={gridPatternId}
          width="24"
          height="14"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M0 7 L12 0 L24 7 L12 14 Z"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.075"
            strokeWidth="0.7"
          />
        </pattern>
      </defs>

      {/* Subtle architectural isometric drafting grid */}
      <rect width="320" height="148" fill={`url(#${gridPatternId})`} />

      {id === 'network-cli' && (
        <g transform="translate(18, 6)">
          {/* Shadow base */}
          <polygon
            points="142,126 244,90 142,54 40,90"
            className="fill-stone-300/45 dark:fill-slate-950/60"
          />
          {/* Lower Switch 3D Isometric Chassis */}
          <polygon
            points="142,64 232,96 142,128 52,96"
            className="fill-[#f3efe7] dark:fill-[#1f242c] stroke-[#8b8274] dark:stroke-slate-500"
            strokeWidth="1.2"
          />
          <polygon
            points="52,96 142,128 142,114 52,82"
            className="fill-[#e6dfd2] dark:fill-[#171b22] stroke-[#8b8274] dark:stroke-slate-500"
            strokeWidth="1.2"
          />
          <polygon
            points="142,128 232,96 232,82 142,114"
            className="fill-[#d7cebd] dark:fill-[#12161c] stroke-[#8b8274] dark:stroke-slate-500"
            strokeWidth="1.2"
          />
          <polygon
            points="142,50 232,82 142,114 52,82"
            className="fill-[#fffdf9] dark:fill-[#262d38] stroke-[#1e3a8a] dark:stroke-[#93c5fd]"
            strokeWidth="1.35"
          />
          {/* Port array along front-left bevel */}
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <polygon
              key={i}
              points={`${66 + i * 12},${90 + i * 4.2} ${73 + i * 12},${92.5 + i * 4.2} ${73 + i * 12},${98 + i * 4.2} ${66 + i * 12},${95.5 + i * 4.2}`}
              className={
                i < 4
                  ? 'fill-[#1e3a8a] dark:fill-[#93c5fd]'
                  : 'fill-[#14532d] dark:fill-[#6ee7b7]'
              }
            />
          ))}
          {/* Upper Router / Core Unit */}
          <polygon
            points="72,56 142,81 142,68 72,43"
            className="fill-[#e6dfd2] dark:fill-[#1a2028] stroke-[#7c7467] dark:stroke-slate-500"
            strokeWidth="1.15"
          />
          <polygon
            points="142,81 212,56 212,43 142,68"
            className="fill-[#d4cab7] dark:fill-[#131820] stroke-[#7c7467] dark:stroke-slate-500"
            strokeWidth="1.15"
          />
          <polygon
            points="142,18 212,43 142,68 72,43"
            className="fill-[#ecf0fa] dark:fill-[#182842] stroke-[#1e3a8a] dark:stroke-[#93c5fd]"
            strokeWidth="1.35"
          />
          {/* Isometric routing cross arrows on top face */}
          <path
            d="M116,43 L168,43 M142,31 L142,55"
            className="stroke-[#1e3a8a] dark:stroke-[#93c5fd]"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          {/* Floating CLI card */}
          <rect
            x="206"
            y="16"
            width="64"
            height="34"
            rx="4"
            className="fill-[#1c1917] dark:fill-[#0c121a] stroke-[#1e3a8a] dark:stroke-[#93c5fd]"
            strokeWidth="1.2"
          />
          <text
            x="215"
            y="36"
            className="fill-[#faf8f4] dark:fill-[#93c5fd] font-mono"
            fontSize="11"
            fontWeight="600"
          >
            SW1#
          </text>
          <path
            d="M206,34 L182,42"
            className="stroke-[#1e3a8a] dark:stroke-[#93c5fd]"
            strokeWidth="1.2"
            strokeDasharray="3 2.5"
          />
        </g>
      )}

      {id === 'linux-lab' && (
        <g transform="translate(16, 4)">
          {/* Base kernel plane */}
          <polygon
            points="144,82 238,112 144,136 50,112"
            className="fill-[#e6dfd2] dark:fill-[#1a2220] stroke-[#7c7467] dark:stroke-slate-600"
            strokeWidth="1.15"
          />
          {/* Middle netns plane */}
          <polygon
            points="144,54 234,84 144,108 54,84"
            className="fill-[#eaf5ee] dark:fill-[#132922] stroke-[#14532d] dark:stroke-[#6ee7b7]"
            strokeWidth="1.25"
          />
          {/* Top VFS / systemd 3D block */}
          <polygon
            points="72,48 144,72 144,56 72,32"
            className="fill-[#d7e8dd] dark:fill-[#163329] stroke-[#14532d] dark:stroke-[#6ee7b7]"
            strokeWidth="1.2"
          />
          <polygon
            points="144,72 216,48 216,32 144,56"
            className="fill-[#c3dccb] dark:fill-[#0f261e] stroke-[#14532d] dark:stroke-[#6ee7b7]"
            strokeWidth="1.2"
          />
          <polygon
            points="144,12 216,32 144,56 72,32"
            className="fill-[#fffdf9] dark:fill-[#1f2926] stroke-[#14532d] dark:stroke-[#6ee7b7]"
            strokeWidth="1.35"
          />
          {/* Vertical namespace axes */}
          <line x1="94" y1="45" x2="94" y2="108" className="stroke-[#14532d]/50 dark:stroke-[#6ee7b7]/45" strokeWidth="1" strokeDasharray="3 2.5" />
          <line x1="194" y1="45" x2="194" y2="108" className="stroke-[#14532d]/50 dark:stroke-[#6ee7b7]/45" strokeWidth="1" strokeDasharray="3 2.5" />
          {/* Prompt badge */}
          <rect
            x="220"
            y="18"
            width="58"
            height="32"
            rx="4"
            className="fill-[#1c1917] dark:fill-[#0d1814] stroke-[#14532d] dark:stroke-[#6ee7b7]"
            strokeWidth="1.2"
          />
          <text
            x="230"
            y="38"
            className="fill-[#eaf5ee] dark:fill-[#6ee7b7] font-mono"
            fontSize="11.5"
            fontWeight="600"
          >
            $ ip
          </text>
          <text
            x="122"
            y="37"
            className="fill-[#14532d] dark:fill-[#6ee7b7] font-mono"
            fontSize="9.5"
            fontWeight="600"
          >
            eth0 · VFS
          </text>
        </g>
      )}

      {id === 'ip-lab' && (
        <g transform="translate(14, 4)">
          {/* Large /24 base isometric slab */}
          <polygon
            points="146,132 252,94 146,56 40,94"
            className="fill-[#f3efe7] dark:fill-[#1a2230] stroke-[#8b8274] dark:stroke-slate-600"
            strokeWidth="1.15"
          />
          {/* Left /25 raised isometric half-prism */}
          <polygon
            points="52,88 144,121 144,96 52,63"
            className="fill-[#d7e2f7] dark:fill-[#1d3458] stroke-[#1e3a8a] dark:stroke-[#93c5fd]"
            strokeWidth="1.2"
          />
          <polygon
            points="144,121 190,104 190,79 144,96"
            className="fill-[#c3d3f2] dark:fill-[#142642] stroke-[#1e3a8a] dark:stroke-[#93c5fd]"
            strokeWidth="1.2"
          />
          <polygon
            points="98,46 190,79 144,96 52,63"
            className="fill-[#ecf0fa] dark:fill-[#223c66] stroke-[#1e3a8a] dark:stroke-[#93c5fd]"
            strokeWidth="1.35"
          />
          {/* Right-back /26 smaller elevated block */}
          <polygon
            points="154,58 202,75 202,52 154,35"
            className="fill-[#d7e8dd] dark:fill-[#16362b] stroke-[#14532d] dark:stroke-[#6ee7b7]"
            strokeWidth="1.2"
          />
          <polygon
            points="202,75 246,59 246,36 202,52"
            className="fill-[#c0d9c8] dark:fill-[#102920] stroke-[#14532d] dark:stroke-[#6ee7b7]"
            strokeWidth="1.2"
          />
          <polygon
            points="198,19 246,36 202,52 154,35"
            className="fill-[#eaf5ee] dark:fill-[#1c4536] stroke-[#14532d] dark:stroke-[#6ee7b7]"
            strokeWidth="1.35"
          />
          {/* CIDR callout ticks */}
          <text
            x="98"
            y="75"
            className="fill-[#1e3a8a] dark:fill-[#bfdbfe] font-mono"
            fontSize="11"
            fontWeight="700"
          >
            /25
          </text>
          <text
            x="189"
            y="39"
            className="fill-[#14532d] dark:fill-[#6ee7b7] font-mono"
            fontSize="10.5"
            fontWeight="700"
          >
            /26
          </text>
          <text
            x="38"
            y="32"
            className="fill-stone-500 dark:fill-slate-400 font-mono"
            fontSize="9.5"
          >
            11000000 · /24
          </text>
        </g>
      )}

      {id === 'packet-lab' && (
        <g transform="translate(20, 4)">
          {/* 4 floating isometric protocol plates: ETH -> 802.1Q -> IPv4 -> TCP */}
          {[
            { dy: 72, label: 'L2 · ETH', cls: 'fill-[#f3efe7] dark:fill-[#22201c] stroke-[#8b8274] dark:stroke-slate-500' },
            { dy: 50, label: '802.1Q', cls: 'fill-[#fbf1ea] dark:fill-[#2c1f16] stroke-[#7c2d12] dark:stroke-[#fdba74]' },
            { dy: 28, label: 'L3 · IPv4', cls: 'fill-[#ecf0fa] dark:fill-[#1b2b44] stroke-[#1e3a8a] dark:stroke-[#93c5fd]' },
            { dy: 6, label: 'L4 · TCP', cls: 'fill-[#eaf5ee] dark:fill-[#152d25] stroke-[#14532d] dark:stroke-[#6ee7b7]' },
          ].map((plate, i) => (
            <g key={plate.label} transform={`translate(0, ${plate.dy})`}>
              <polygon
                points="140,12 222,36 140,60 58,36"
                className={plate.cls}
                strokeWidth="1.25"
              />
              <text
                x="114"
                y="39"
                className={
                  i === 1
                    ? 'fill-[#7c2d12] dark:fill-[#fdba74] font-mono'
                    : i === 2
                    ? 'fill-[#1e3a8a] dark:fill-[#93c5fd] font-mono'
                    : i === 3
                    ? 'fill-[#14532d] dark:fill-[#6ee7b7] font-mono'
                    : 'fill-stone-600 dark:fill-slate-300 font-mono'
                }
                fontSize="9.5"
                fontWeight="600"
              >
                {plate.label}
              </text>
            </g>
          ))}
          <line x1="140" y1="18" x2="140" y2="128" className="stroke-stone-400/50 dark:stroke-slate-500/40" strokeWidth="1" strokeDasharray="2.5 2.5" />
        </g>
      )}

      {id === 'network-builder' && (
        <g transform="translate(18, 6)">
          {/* Base topology platform */}
          <polygon
            points="142,18 256,66 142,118 28,66"
            className="fill-[#f3efe7]/70 dark:fill-[#1b1f26]/80 stroke-[#bfb6a6] dark:stroke-slate-600"
            strokeWidth="1.1"
          />
          {/* Forwarding links (cobalt) */}
          <line x1="142" y1="36" x2="88" y2="68" className="stroke-[#1e3a8a] dark:stroke-[#93c5fd]" strokeWidth="2" />
          <line x1="142" y1="36" x2="196" y2="68" className="stroke-[#1e3a8a] dark:stroke-[#93c5fd]" strokeWidth="2" />
          <line x1="88" y1="68" x2="142" y2="96" className="stroke-[#14532d] dark:stroke-[#6ee7b7]" strokeWidth="1.8" />
          {/* STP Blocked alternate link (dashed bronze) */}
          <line x1="196" y1="68" x2="142" y2="96" className="stroke-[#7c2d12] dark:stroke-[#fdba74]" strokeWidth="1.8" strokeDasharray="4 3" />
          {/* 4 isometric node cubes */}
          {[
            { cx: 142, cy: 36, root: true },
            { cx: 88, cy: 68, root: false },
            { cx: 196, cy: 68, root: false },
            { cx: 142, cy: 96, root: false },
          ].map((n, idx) => (
            <g key={idx} transform={`translate(${n.cx}, ${n.cy})`}>
              <polygon
                points="0,-13 18,-5 0,3 -18,-5"
                className={
                  n.root
                    ? 'fill-[#ecf0fa] dark:fill-[#1d3458] stroke-[#1e3a8a] dark:stroke-[#93c5fd]'
                    : 'fill-[#fffdf9] dark:fill-[#262b33] stroke-[#6e6860] dark:stroke-slate-400'
                }
                strokeWidth="1.25"
              />
              <polygon
                points="-18,-5 0,3 0,12 -18,4"
                className="fill-[#e6dfd2] dark:fill-[#181c22] stroke-[#6e6860] dark:stroke-slate-500"
                strokeWidth="1"
              />
              <polygon
                points="0,3 18,-5 18,4 0,12"
                className="fill-[#d7cebd] dark:fill-[#12161c] stroke-[#6e6860] dark:stroke-slate-500"
                strokeWidth="1"
              />
            </g>
          ))}
          <text x="176" y="102" className="fill-[#7c2d12] dark:fill-[#fdba74] font-mono" fontSize="9" fontWeight="600">
            STP BLK
          </text>
        </g>
      )}

      {id === 'code-lab' && (
        <g transform="translate(22, 8)">
          {/* Left tilted JSON source card */}
          <polygon
            points="36,34 128,16 144,104 52,122"
            className="fill-[#fffdf9] dark:fill-[#1d2420] stroke-[#14532d] dark:stroke-[#6ee7b7]"
            strokeWidth="1.3"
          />
          <text x="58" y="54" className="fill-[#14532d] dark:fill-[#6ee7b7] font-mono" fontSize="10" fontWeight="700">
            {'{ "vlan": 20 }'}
          </text>
          <line x1="60" y1="68" x2="122" y2="56" className="stroke-stone-400 dark:stroke-slate-500" strokeWidth="1.4" />
          <line x1="63" y1="82" x2="118" y2="71" className="stroke-stone-400 dark:stroke-slate-500" strokeWidth="1.4" />
          <line x1="66" y1="96" x2="108" y2="88" className="stroke-stone-400 dark:stroke-slate-500" strokeWidth="1.4" />
          {/* Projection arrow */}
          <path d="M138,66 L168,66" className="stroke-[#1e3a8a] dark:stroke-[#93c5fd]" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M163,61 L169,66 L163,71" fill="none" className="stroke-[#1e3a8a] dark:stroke-[#93c5fd]" strokeWidth="1.8" strokeLinecap="round" />
          {/* Right generated IOS config plate */}
          <polygon
            points="174,26 258,42 242,120 158,104"
            className="fill-[#ecf0fa] dark:fill-[#18263d] stroke-[#1e3a8a] dark:stroke-[#93c5fd]"
            strokeWidth="1.3"
          />
          <text x="180" y="58" className="fill-[#1e3a8a] dark:fill-[#93c5fd] font-mono" fontSize="9.5" fontWeight="700">
            vlan 20
          </text>
          <line x1="178" y1="70" x2="232" y2="80" className="stroke-[#1e3a8a]/60 dark:stroke-[#93c5fd]/60" strokeWidth="1.4" />
          <line x1="175" y1="84" x2="225" y2="93" className="stroke-[#1e3a8a]/60 dark:stroke-[#93c5fd]/60" strokeWidth="1.4" />
        </g>
      )}

      {id === 'cloud-lab' && (
        <g transform="translate(16, 6)">
          {/* Outer VPC isometric perimeter */}
          <polygon
            points="144,16 266,64 144,122 22,64"
            className="fill-[#f3efe7]/75 dark:fill-[#18202b] stroke-[#1e3a8a] dark:stroke-[#93c5fd]"
            strokeWidth="1.25"
            strokeDasharray="4 3"
          />
          {/* Public subnet slab */}
          <polygon
            points="98,42 156,66 106,90 48,66"
            className="fill-[#ecf0fa] dark:fill-[#1b2f4d] stroke-[#1e3a8a] dark:stroke-[#93c5fd]"
            strokeWidth="1.25"
          />
          <text x="82" y="70" className="fill-[#1e3a8a] dark:fill-[#93c5fd] font-mono" fontSize="9.5" fontWeight="600">
            Public
          </text>
          {/* Private subnet slab */}
          <polygon
            points="188,42 246,66 196,90 138,66"
            className="fill-[#eaf5ee] dark:fill-[#142d24] stroke-[#14532d] dark:stroke-[#6ee7b7]"
            strokeWidth="1.25"
          />
          <text x="170" y="70" className="fill-[#14532d] dark:fill-[#6ee7b7] font-mono" fontSize="9.5" fontWeight="600">
            Private
          </text>
          {/* Security Group vertical translucent divider plane */}
          <polygon
            points="144,32 152,36 152,102 144,98"
            className="fill-[#7c2d12]/20 dark:fill-[#fdba74]/20 stroke-[#7c2d12] dark:stroke-[#fdba74]"
            strokeWidth="1.2"
          />
          <text x="128" y="25" className="fill-[#7c2d12] dark:fill-[#fdba74] font-mono" fontSize="9" fontWeight="600">
            SG / VPC
          </text>
        </g>
      )}
    </svg>
  );
}

export interface PracticeHubGridProps {
  readonly receiptCount: number;
  readonly onSelectLab: (id: PracticeWorkbenchId) => void;
  readonly isDark?: boolean;
  readonly onOpenPracticums?: () => void;
}

export const PracticeHubGrid: React.FC<PracticeHubGridProps> = ({
  receiptCount,
  onSelectLab,
  isDark = false,
  onOpenPracticums,
}) => {
  const flagship = PRACTICE_HUB_CARDS.filter((c) => c.featured);
  const specialized = PRACTICE_HUB_CARDS.filter((c) => !c.featured);

  return (
    <div className="space-y-6" data-practice-hub="v1">
      {/* Editorial Section Intro */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 pb-4 border-b border-[#dcd4c6] dark:border-[#35312b]">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#6e6860] dark:text-[#9e9688] tabular-nums">
            <span>NetOps Studio</span>
            <span aria-hidden="true">·</span>
            <span>7 интерактивных тренажёров</span>
            <span aria-hidden="true">·</span>
            <span>Локальных квитанций: {receiptCount}</span>
          </div>
          <h1
            className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1c1917] dark:text-[#f5f0e6]"
            style={{ fontFamily: "'Playfair Display', 'Fraunces', Georgia, serif", textWrap: 'balance' }}
          >
            Инженерная практика и лаборатории
          </h1>
          <p className="text-sm text-[#57534e] dark:text-[#bfb7a9] max-w-2xl">
            Выберите стенд для отработки: все тренажёры работают локально в браузере без ожидания и детерминированно проверяют каждый шаг.
          </p>
        </div>
      </div>

      {/* Flagship 3-tile row (Network CLI, Linux Lab, IP Lab) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        {flagship.map((card) => (
          <button
            key={card.id}
            type="button"
            data-practice-tile={card.id}
            onClick={() => onSelectLab(card.id)}
            className="group text-left flex flex-col rounded-[10px] border border-[#dcd4c6] dark:border-[#35312b] bg-[#fffdf9] dark:bg-[#1b1916] hover:border-[#1e3a8a] dark:hover:border-[#93c5fd] hover:-translate-y-0.5 transition-all duration-150 overflow-hidden focus-visible:outline-2 focus-visible:outline-[#1e3a8a] dark:focus-visible:outline-[#93c5fd] focus-visible:outline-offset-2 cursor-pointer"
          >
            <div className="w-full h-36 sm:h-40 bg-[#f3efe7]/85 dark:bg-[#22201c] border-b border-[#e9e2d6] dark:border-[#282520] text-[#57534e] dark:text-[#9e9688] px-3 py-2">
              <IsometricSchematicPlate id={card.id} />
            </div>

            <div className="flex-1 p-4 sm:p-5">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[#6e6860] dark:text-[#9e9688]">
                  <span>{card.kicker}</span>
                  <span
                    className={
                      card.accent === 'emerald'
                        ? 'text-[#14532d] dark:text-[#6ee7b7] font-semibold'
                        : 'text-[#1e3a8a] dark:text-[#93c5fd] font-semibold'
                    }
                  >
                    {card.metric}
                  </span>
                </div>
                <h2
                  className="text-xl font-bold text-[#1c1917] dark:text-[#f5f0e6] group-hover:text-[#1e3a8a] dark:group-hover:text-[#93c5fd] transition-colors"
                  style={{ fontFamily: "'Playfair Display', 'Fraunces', Georgia, serif" }}
                >
                  {card.title}
                </h2>
                <p className="text-[13px] leading-relaxed text-[#57534e] dark:text-[#bfb7a9]">
                  {card.summary}
                </p>
              </div>

            </div>
          </button>
        ))}
      </div>

      {/* Specialized 4-tile row (Packet Lab, Network Builder, Code Lab, Cloud Lab) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
        {specialized.map((card) => (
          <button
            key={card.id}
            type="button"
            data-practice-tile={card.id}
            onClick={() => onSelectLab(card.id)}
            className="group text-left flex flex-col rounded-[10px] border border-[#dcd4c6] dark:border-[#35312b] bg-[#fffdf9] dark:bg-[#1b1916] hover:border-[#1e3a8a] dark:hover:border-[#93c5fd] hover:-translate-y-0.5 transition-all duration-150 overflow-hidden focus-visible:outline-2 focus-visible:outline-[#1e3a8a] dark:focus-visible:outline-[#93c5fd] focus-visible:outline-offset-2 cursor-pointer"
          >
            <div className="w-full h-32 bg-[#f3efe7]/85 dark:bg-[#22201c] border-b border-[#e9e2d6] dark:border-[#282520] text-[#57534e] dark:text-[#9e9688] px-2 py-1.5">
              <IsometricSchematicPlate id={card.id} />
            </div>

            <div className="flex-1 p-4">
              <div className="space-y-1">
                <div className="text-[11px] font-mono tabular-nums text-[#6e6860] dark:text-[#9e9688]">
                  {card.kicker}
                </div>
                <h2
                  className="text-lg font-bold text-[#1c1917] dark:text-[#f5f0e6] group-hover:text-[#1e3a8a] dark:group-hover:text-[#93c5fd] transition-colors"
                  style={{ fontFamily: "'Playfair Display', 'Fraunces', Georgia, serif" }}
                >
                  {card.title}
                </h2>
                <div className="text-[11px] font-mono font-medium text-[#1e3a8a] dark:text-[#93c5fd]">
                  {card.metric}
                </div>
                <p className="text-xs leading-relaxed text-[#57534e] dark:text-[#bfb7a9] pt-0.5">
                  {card.summary}
                </p>
              </div>

            </div>
          </button>
        ))}
      </div>

      {/* Standalone Practicums & Telemetry Pilots — Editorial Monograph Shelf */}
      <section
        aria-labelledby="hub-practicums-heading"
        className="pt-6 border-t border-[#dcd4c6] dark:border-[#35312b] space-y-4"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#6e6860] dark:text-[#9e9688]">
              <span>Отдельные практикумы</span>
              <span aria-hidden="true">·</span>
              <span>2 в браузере · 2 локально (ZIP)</span>
            </div>
            <h2
              id="hub-practicums-heading"
              className="text-xl font-semibold tracking-tight text-[#1c1917] dark:text-[#f5f0e6]"
              style={{
                fontFamily: "'Source Serif 4', 'Playfair Display', Georgia, serif",
                textWrap: 'balance',
              }}
            >
              Практикумы: телеметрия, VM и Ansible
            </h2>
          </div>

          {onOpenPracticums && (
            <button
              type="button"
              data-open-practicums="true"
              onClick={onOpenPracticums}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1e3a8a] dark:text-[#93c5fd] hover:underline underline-offset-4 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1e3a8a] dark:focus-visible:outline-[#93c5fd] focus-visible:outline-offset-2 rounded"
            >
              <span>Все практикумы ({PRACTICUMS.length})</span>
              <span aria-hidden="true">→</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
          {PRACTICUMS.map((item) => {
            const isBrowser = item.format === 'browser';
            return (
              <a
                key={item.id}
                href={practicumHref(item.path, isDark)}
                data-practicum-tile={item.id}
                className="group text-left flex flex-col justify-between gap-3 rounded-[10px] border border-[#dcd4c6] dark:border-[#35312b] bg-[#fffdf9] dark:bg-[#1b1916] hover:border-[#1e3a8a] dark:hover:border-[#93c5fd] hover:-translate-y-0.5 transition-all duration-150 p-4 focus-visible:outline-2 focus-visible:outline-[#1e3a8a] dark:focus-visible:outline-[#93c5fd] focus-visible:outline-offset-2"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#6e6860] dark:text-[#9e9688]">
                    <span className="font-mono tabular-nums text-[11px] font-medium">
                      {item.index} · {item.code}
                    </span>
                    <span
                      className={
                        isBrowser
                          ? 'text-[#14532d] dark:text-[#6ee7b7] font-semibold'
                          : 'text-[#1e3a8a] dark:text-[#93c5fd] font-semibold'
                      }
                    >
                      {item.formatShort}
                    </span>
                  </div>
                  <h3
                    className="text-[16.5px] font-semibold leading-snug text-[#1c1917] dark:text-[#f5f0e6] group-hover:text-[#1e3a8a] dark:group-hover:text-[#93c5fd] transition-colors"
                    style={{
                      fontFamily: "'Source Serif 4', 'Playfair Display', Georgia, serif",
                    }}
                  >
                    {item.shortTitle}
                  </h3>
                  <p className="text-xs leading-relaxed text-[#57534e] dark:text-[#bfb7a9]">
                    {item.compactSummary}
                  </p>
                </div>

                <div className="pt-2.5 border-t border-[#e9e2d6] dark:border-[#282520] flex items-center justify-between gap-2 text-xs text-[#6e6860] dark:text-[#9e9688]">
                  <span className="truncate">
                    <span className="font-mono tabular-nums text-[11px]">{item.duration}</span>
                    <span> · </span>
                    <span className="font-mono text-[11px]">{item.textbookCode}</span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="text-[#1e3a8a] dark:text-[#93c5fd] font-semibold transition-transform duration-150 group-hover:translate-x-0.5"
                  >
                    →
                  </span>
                </div>
              </a>
            );
          })}
        </div>
      </section>
    </div>
  );
};
