// NetOps Academy — Общее оглавление раздела «Учебник» (#textbook)
// 1-to-1 structural match with Competency Map (#map) direction IDs & codes.

export const SHARED_THEME_KEYS = [
  'netops_theme_v1',
  'netops-academy-theme-v2',
  'netops_51_theme',
  'netops_labs_theme',
];

export function readSharedThemeIsDark() {
  try {
    const params = new URLSearchParams(window.location.search);
    const urlTheme = params.get('theme');
    if (urlTheme === 'dark' || urlTheme === 'light') {
      persistSharedTheme(urlTheme === 'dark');
      return urlTheme === 'dark';
    }
    for (const key of SHARED_THEME_KEYS) {
      const val = window.localStorage.getItem(key);
      if (val === 'dark') return true;
      if (val === 'light') return false;
    }
  } catch {
    // ignore storage errors
  }
  return false;
}

export function persistSharedTheme(isDark) {
  const value = isDark ? 'dark' : 'light';
  try {
    document.documentElement.dataset.theme = value;
  } catch {
    // ignore DOM errors
  }
  try {
    for (const key of SHARED_THEME_KEYS) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // ignore storage errors
  }
}


function handleSpaPracticeClick(event, href) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  event.preventDefault();
  try {
    const resolved = new URL(href, window.location.href);
    window.history.pushState(null, '', resolved.pathname + resolved.search + resolved.hash);
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.scrollTo({ top: 0, behavior: 'auto' });
  } catch {
    window.location.href = href;
  }
}

function withThemeParam(relativeHref, theme) {
  if (!relativeHref) return relativeHref;
  const hashIdx = relativeHref.indexOf('#');
  const base = hashIdx >= 0 ? relativeHref.slice(0, hashIdx) : relativeHref;
  const hash = hashIdx >= 0 ? relativeHref.slice(hashIdx) : '';
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}theme=${encodeURIComponent(theme)}${hash}`;
}

function readPracticeProgressSummary(paragraphKey) {
  try {
    const raw = window.localStorage.getItem('netops_practice_progress_v1');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const item = parsed && typeof parsed === 'object' ? parsed[paragraphKey] : null;
    if (!item || typeof item !== 'object') return null;
    const solved = Number(item.solved);
    const target = Number(item.target);
    if (!Number.isFinite(solved) || !Number.isFinite(target) || target <= 0) return null;
    return {
      solved: Math.min(target, Math.max(0, Math.floor(solved))),
      target: Math.floor(target),
      completed: Boolean(item.completed) && solved >= target,
    };
  } catch {
    return null;
  }
}

export const TEXTBOOK_STAGES = [
  {
    id: 'foundation',
    number: '01',
    title: 'Фундамент',
    meta: '3 направления · база сетей, физический уровень и Linux',
    chapters: [
      {
        id: 'net-basics',
        code: 'NET-01',
        title: 'Основы сетей',
        fullTitle: 'Основы компьютерных сетей',
        status: 'wip',
        summary: 'Узлы, среды передачи, локальные и распределённые сети, базовая логика обмена данными.',
        topics: [
          'Отличие локального L2-обмена от маршрутизируемого трафика',
          'Роли коммутатора, маршрутизатора и шлюза по умолчанию',
          'Чтение логической схемы корпоративной сети',
        ],
      },
      {
        id: 'cables-optics-poe',
        code: 'NET-02',
        title: 'Кабели, оптика, PoE',
        fullTitle: 'Кабели, оптика и PoE',
        status: 'wip',
        summary: 'Витая пара, одномод и многомод, оптический бюджет, SFP/QSFP и питание устройств по PoE.',
        topics: [
          'Подбор оптического трансивера и патч-корда под дистанцию',
          'Расчёт бюджета мощности PoE (802.3af/at/bt)',
          'Диагностика затухания (DOM/DDM), CRC-ошибок и деградации линка',
        ],
      },
      {
        id: 'linux-net',
        code: 'SYS-01',
        title: 'Linux для сетей',
        fullTitle: 'Linux для сетевого инженера',
        status: 'wip',
        featuredTools: true,
        toolsLabel: 'Инструменты NetOps · Доступно сразу',
        summary: 'Сетевой стек ядра Linux, iproute2, network namespaces, systemd-networkd, nftables, ss и tcpdump — базовый рабочий инструмент для практики с первого этапа.',
        paragraphs: [
          {
            code: '§ 1.1',
            title: 'Первый вход в Linux',
            summary: 'Навигация по файловой системе, права доступа, паспорт узла и базовые команды сетевой диагностики.',
            status: 'wip',
          },
        ],
        practice: {
          label: 'Практика доступна · Linux Lab (18 лаб)',
          href: './?tab=linux-lab#practice',
        },
      },
    ],
  },
  {
    id: 'core',
    number: '02',
    title: 'Ядро L2–L4',
    meta: '4 направления · модели стека, коммутация, IP-адресация и транспорт',
    chapters: [
      {
        id: 'osi-tcpip',
        code: 'NET-03',
        title: 'OSI и TCP/IP',
        fullTitle: 'Модели OSI и TCP/IP',
        status: 'wip',
        summary: 'Инкапсуляция, структура заголовков L2–L4, границы ответственности уровней и послойная диагностика.',
        topics: [
          'Инкапсуляция Ethernet, 802.1Q, IP и TCP/UDP по хопам',
          'Разграничение ответственности L2-коммутации и L3-маршрутизации',
          'Послойная изоляция сетевых сбоев от L1 до L7',
        ],
        practice: {
          label: 'Практика доступна · Packet Lab',
          href: './?tab=packet-lab#practice',
        },
      },
      {
        id: 'switching',
        code: 'NET-04',
        title: 'Коммутация',
        fullTitle: 'Коммутация',
        status: 'wip',
        summary: 'Таблица MAC, VLAN и 802.1Q trunk, защита от петель STP/RSTP, LACP и сегментация L2.',
        topics: [
          'Проектирование access- и trunk-портов без утечек native VLAN',
          'Выбор корневого моста и блокировка портов в STP/RSTP',
          'Агрегация каналов LACP и диагностика MAC-flapping',
        ],
        practice: {
          label: 'Практика доступна · Network CLI',
          href: './?tab=network-cli#practice',
        },
      },
      {
        id: 'ip-addressing',
        code: 'NET-05',
        title: 'IP-адресация',
        fullTitle: 'IP-адресация',
        status: 'ready',
        featuredChapter: true,
        summary: 'Маски CIDR, расчёт подсетей и хостов, нарезка VLSM, частные диапазоны RFC 1918 и переход к IPv6/SLAAC.',
        paragraphs: [
          {
            code: '§ 5.1',
            title: 'IP-адрес, маска и 8 бит',
            summary: 'Анатомия 32-битного адреса, двоичная граница сети/хоста, роли коммутатора и шлюза.',
            status: 'ready',
            href: './net05-5-1-preview-v2/',
          },
          {
            code: '§ 5.2',
            title: 'Расчёт подсети: шаг, хосты и broadcast',
            summary: 'Быстрый устный расчёт шага подсети, первого/последнего хоста и broadcast для любой маски CIDR.',
            status: 'ready',
            href: './net05-5-1-preview-v2/?section=5.2',
            progressKey: 'net05-5.2',
          },
          {
            code: '§ 5.3',
            title: 'Нарезка под задачу (VLSM)',
            summary: 'Выделение подсетей разного размера с запасом для роста и проверкой границ.',
            status: 'ready',
            href: './net05-5-1-preview-v2/?section=5.3',
          },
          {
            code: '§ 5.4',
            title: 'Частные и специальные адреса IPv4',
            summary: 'Диапазоны RFC 1918, APIPA 169.254/16, CGNAT 100.64/10, loopback и фильтрация bogon-префиксов.',
            status: 'wip',
          },
          {
            code: '§ 5.5',
            title: 'IPv6, EUI-64 и SLAAC',
            summary: 'Сокращение адресов по RFC 5952, link-local FE80::/10, префиксы /64 и автонастройка хостов SLAAC.',
            status: 'wip',
          },
        ],
        practice: {
          label: 'Практика доступна · IP Lab',
          href: './?tab=ip-lab#practice',
        },
      },
      {
        id: 'transport-protocols',
        code: 'NET-06',
        title: 'TCP, UDP и QUIC',
        fullTitle: 'Транспортные протоколы',
        status: 'wip',
        summary: 'Рукопожатие TCP, окно перегрузки, ретрансмиссии, MTU/MSS, порты, UDP и QUIC.',
        topics: [
          'Анализ TCP-ретрансмиссий, zero window и PMTUD blackhole',
          'Поведение TCP, UDP и QUIC под потерями и задержкой',
          'Чтение флагов SYN/ACK/FIN/RST и состояний соединений',
        ],
      },
    ],
  },
  {
    id: 'routing_services',
    number: '03',
    title: 'Маршруты и сервисы',
    meta: '5 направлений · IGP/BGP, WAN/VPN, базовые сервисы, Wi-Fi и голос',
    chapters: [
      {
        id: 'routing',
        code: 'NET-07',
        title: 'Маршрутизация',
        fullTitle: 'Маршрутизация',
        status: 'wip',
        summary: 'Longest Prefix Match, статические маршруты, OSPF, отказоустойчивость шлюза VRRP/HSRP и NAT/PAT.',
        topics: [
          'Выбор маршрута по Longest Prefix Match, метрике и AD',
          'Области OSPF и резервирование шлюза через VRRP/HSRP',
          'Устранение асимметричной маршрутизации и ошибок NAT',
        ],
        practice: {
          label: 'Практика доступна · Network CLI',
          href: './?tab=network-cli#practice',
        },
      },
      {
        id: 'bgp-wan',
        code: 'NET-08',
        title: 'BGP, WAN и VPN',
        fullTitle: 'BGP, WAN и VPN',
        status: 'wip',
        summary: 'Автономные системы, атрибуты BGP, резервирование провайдеров, IPSec/WireGuard-туннели и SD-WAN.',
        topics: [
          'Управление входящим и исходящим трафиком через атрибуты BGP',
          'Построение IPSec/WireGuard-туннелей и валидация RPKI',
          'Сравнение MPLS, IPSec и SD-WAN для филиальных сетей',
        ],
        practice: {
          label: 'Практика доступна · Network CLI',
          href: './?tab=network-cli#practice',
        },
      },
      {
        id: 'network-services',
        code: 'NET-09',
        title: 'DNS, DHCP, NTP',
        fullTitle: 'Сетевые сервисы',
        status: 'wip',
        summary: 'Иерархия DNS, DHCP и Relay, синхронизация NTP, L4/L7-балансировка и HTTP/TLS.',
        topics: [
          'Диагностика цепочки резолвинга DNS и DHCP Relay',
          'Отказоустойчивый NTP и проверка цепочек TLS-сертификатов',
          'Принципы L4/L7-балансировки нагрузки сервисов',
        ],
      },
      {
        id: 'wireless',
        code: 'NET-10',
        title: 'Беспроводные сети',
        fullTitle: 'Беспроводные сети',
        status: 'wip',
        summary: 'Радиопланирование Wi-Fi 6/7, каналы 2,4/5/6 ГГц, контроллеры, роуминг 802.11r/k/v и WPA3-Enterprise.',
        topics: [
          'Составление частотного плана без пересечения каналов',
          'Бесшовный роуминг 802.11r/k/v и авторизация 802.1X/RADIUS',
          'Анализ RSSI/SNR и утилизации радиоэфира',
        ],
      },
      {
        id: 'ip-telephony',
        code: 'NET-11',
        title: 'IP-телефония и QoS',
        fullTitle: 'IP-телефония и QoS',
        status: 'wip',
        summary: 'Сигнализация SIP, медиапотоки RTP/SRTP, кодеки, прохождение NAT, Voice VLAN и приоритизация QoS (DSCP).',
        topics: [
          'Чтение SIP-диалогов и диагностика односторонней слышимости',
          'Выделение Voice VLAN и маркировка DSCP EF (QoS)',
          'Конфликты SIP ALG и прохождение RTP через NAT',
        ],
      },
    ],
  },
  {
    id: 'advanced',
    number: '04',
    title: 'Масштаб и среды',
    meta: '4 направления + 2 сквозные дисциплины · архитектура, облако, автоматизация, OT',
    chapters: [
      {
        id: 'network-design',
        code: 'ARC-01',
        title: 'Проектирование сетей',
        fullTitle: 'Проектирование сетей',
        status: 'wip',
        summary: 'Топологии Spine-Leaf и 3-tier, домены отказов, расчёт пропускной способности, HLD/LLD-документация.',
        topics: [
          'Кампусные архитектуры и фабрики ЦОД (Spine-Leaf)',
          'Резервирование N+1 и оценка доменов отказа',
          'Подготовка HLD/LLD-спецификаций и плана миграции',
        ],
        practice: {
          label: 'Практика доступна · Network Builder',
          href: './?tab=network-builder#practice',
        },
      },
      {
        id: 'cloud-virtual-net',
        code: 'CLD-01',
        title: 'Облачные сети',
        fullTitle: 'Виртуальные и облачные сети',
        status: 'wip',
        summary: 'VPC, подсети и таблицы маршрутов в облаке, VXLAN/EVPN, гибридные шлюзы, CNI в Kubernetes и Ingress.',
        topics: [
          'Мульти-VPC топологии, пиринг и гибридный доступ в ЦОД',
          'Оверлеи VXLAN/EVPN и сетевая модель Kubernetes CNI',
          'Управление Security Groups, NACL и облачными балансировщиками',
        ],
        practice: {
          label: 'Практика доступна · Cloud Lab',
          href: './?tab=cloud-lab#practice',
        },
      },
      {
        id: 'net-automation',
        code: 'AUT-01',
        title: 'Автоматизация сетей',
        fullTitle: 'Автоматизация сетевой инфраструктуры',
        status: 'wip',
        summary: 'Python (Netmiko/Nornir), Ansible, NETCONF/RESTCONF, NetBox как Source of Truth и GitOps-проверки.',
        topics: [
          'Конфигурации устройств как код (Jinja2 + Ansible)',
          'Валидация изменений и pre/post-checks в CI/CD',
          'Интеграция NetBox и телеметрии в контур управления',
        ],
        practice: {
          label: 'Практика доступна · Code Lab',
          href: './?tab=code-lab#practice',
        },
      },
      {
        id: 'industrial-networks',
        code: 'OT-01',
        title: 'Промышленные сети',
        fullTitle: 'Промышленные сети',
        status: 'wip',
        summary: 'Кольца MRP и HSR/PRP, точное время PTP (IEEE 1588), Modbus TCP, PROFINET и модель Пердью (IEC 62443).',
        topics: [
          'Выбор между RSTP, MRP и бесшовным HSR/PRP',
          'Демилитаризованная зона (IDMZ) между IT и OT (IEC 62443)',
          'Детерминизм трафика и синхронизация точного времени PTP',
        ],
      },
      {
        id: 'network-security',
        code: 'SEC-X',
        title: 'Безопасность',
        fullTitle: 'Сетевая безопасность',
        status: 'wip',
        crosscutting: true,
        summary: 'Сквозная дисциплина на всех этапах: от Port Security и DHCP Snooping на L2 до NGFW, IPSec, 802.1X, Zero Trust и OT IDMZ.',
        topics: [
          'Защита L2 от ARP-spoofing, rogue DHCP и подмены корня STP',
          'Зоны NGFW, ACL, IPSec/WireGuard, RPKI и 802.1X',
          'Принципы Zero Trust в облачных и промышленных сегментах',
        ],
        practice: {
          label: 'Практика доступна · Network CLI',
          href: './?tab=network-cli#practice',
        },
      },
      {
        id: 'monitoring-diagnostics',
        code: 'OPS-X',
        title: 'Диагностика',
        fullTitle: 'Мониторинг и диагностика',
        status: 'wip',
        crosscutting: true,
        summary: 'Сквозная инженерная практика: от проверки кабеля, ping и Wireshark до SNMP, NetFlow, gNMI Telemetry и SLO.',
        topics: [
          'Послойная диагностика: кабель, линк, таблица маршрутов, Wireshark',
          'Сбор метрик и потоков: SNMP, NetFlow и gNMI Telemetry',
          'Расследование инцидентов (RCA) и контроль SLO',
        ],
        practice: {
          label: 'Практика доступна · Packet Lab',
          href: './?tab=packet-lab#practice',
        },
      },
    ],
  },
];

export function createTextbookCatalog(F, l) {
  const { jsx, jsxs } = F;
  const { useState, useMemo } = l;

  const ALL_CHAPTERS = TEXTBOOK_STAGES.flatMap((stage) => stage.chapters);
  const READY_CHAPTERS_COUNT = ALL_CHAPTERS.filter((ch) => ch.status === 'ready').length;
  const PRACTICE_CHAPTERS_COUNT = ALL_CHAPTERS.filter((ch) => Boolean(ch.practice)).length;
  const WIP_CHAPTERS_COUNT = ALL_CHAPTERS.filter((ch) => ch.status !== 'ready').length;

  return function TextbookCatalog({ dark, onOpenMap, onSelectDirectionOnMap }) {
    const [filter, setFilter] = useState('all');
    const theme = dark ? 'dark' : 'light';

    const progress52 = useMemo(() => readPracticeProgressSummary('net05-5.2'), []);

    const filteredStages = useMemo(() => {
      return TEXTBOOK_STAGES.map((stage) => {
        const chapters = stage.chapters.filter((ch) => {
          if (filter === 'ready') return ch.status === 'ready';
          if (filter === 'practice') return Boolean(ch.practice);
          if (filter === 'wip') return ch.status !== 'ready';
          return true;
        });
        return { ...stage, chapters };
      }).filter((stage) => stage.chapters.length > 0);
    }, [filter]);

    const jumpToStage = (stageId) => {
      const el = document.getElementById(`tb-stage-${stageId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };

    const renderChapterCard = (chapter) => {
      const isWide = Boolean(chapter.featuredChapter || chapter.featuredTools);
      const cardClasses = [
        'tb-card',
        isWide ? 'is-wide' : '',
        chapter.featuredTools ? 'is-tools' : '',
        chapter.featuredChapter ? 'is-active-chapter' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const readyParaCount = chapter.paragraphs
        ? chapter.paragraphs.filter((p) => p.status === 'ready').length
        : 0;

      const statusText = chapter.featuredChapter
        ? `${readyParaCount} из ${chapter.paragraphs.length} параграфов готовы`
        : chapter.featuredTools
          ? chapter.toolsLabel
          : 'В разработке';

      const statusClass = chapter.featuredChapter
        ? 'tb-status is-ready'
        : chapter.featuredTools
          ? 'tb-status is-tools-label'
          : 'tb-status is-wip';

      return jsxs(
        'article',
        {
          className: cardClasses,
          id: `chapter-${chapter.id}`,
          'data-direction-id': chapter.id,
          'data-direction-code': chapter.code,
          children: [
            jsxs('div', {
              className: 'tb-card-top',
              children: [
                jsxs('div', {
                  className: 'tb-card-meta-row',
                  children: [
                    jsxs('span', {
                      className: 'tb-card-meta',
                      children: [
                        jsx('span', { className: 'tb-code', children: chapter.code }),
                        chapter.crosscutting
                          ? jsxs(F.Fragment, {
                              children: [
                                jsx('span', { 'aria-hidden': 'true', children: '·' }),
                                jsx('span', { children: 'Сквозная дисциплина' }),
                              ],
                            })
                          : null,
                      ],
                    }),
                    jsx('span', { className: statusClass, children: statusText }),
                  ],
                }),
                jsx('h3', { className: 'tb-card-title', children: chapter.title }),
                jsx('p', { className: 'tb-card-desc', children: chapter.summary }),
              ],
            }),

            // Paragraphs block for NET-05 and SYS-01
            chapter.paragraphs
              ? jsx('div', {
                  className: 'tb-paragraphs',
                  role: 'list',
                  'aria-label': `Параграфы главы ${chapter.code}`,
                  children: chapter.paragraphs.map((para) => {
                    const isReady = para.status === 'ready' && Boolean(para.href);
                    const paraProgress =
                      para.progressKey === 'net05-5.2' ? progress52 : null;

                    const inner = [
                      jsx('span', { className: 'tb-para-code', children: para.code }, 'code'),
                      jsxs(
                        'div',
                        {
                          className: 'tb-para-body',
                          children: [
                            jsx('span', { className: 'tb-para-title', children: para.title }),
                            jsx('span', { className: 'tb-para-summary', children: para.summary }),
                          ],
                        },
                        'body'
                      ),
                      jsxs(
                        'span',
                        {
                          className: 'tb-para-right',
                          children: [
                            paraProgress && paraProgress.completed
                              ? jsx('span', {
                                  className: 'tb-para-progress',
                                  children: `Практика ${paraProgress.solved}/${paraProgress.target}`,
                                })
                              : null,
                            jsx('span', {
                              className: isReady ? 'tb-status is-ready' : 'tb-status is-wip',
                              children: isReady ? 'Готов' : 'В разработке',
                            }),
                            isReady
                              ? jsx('span', {
                                  className: 'tb-para-open',
                                  'aria-hidden': 'true',
                                  children: '→',
                                })
                              : null,
                          ],
                        },
                        'right'
                      ),
                    ];

                    if (isReady) {
                      return jsx(
                        'a',
                        {
                          className: 'tb-para-row is-ready',
                          role: 'listitem',
                          href: withThemeParam(para.href, theme),
                          children: inner,
                        },
                        para.code
                      );
                    }

                    return jsx(
                      'div',
                      {
                        className: 'tb-para-row is-wip',
                        role: 'listitem',
                        children: inner,
                      },
                      para.code
                    );
                  }),
                })
              : null,

            // Concise key topics list for WIP chapters without paragraphs
            !chapter.paragraphs && chapter.topics
              ? jsx('ul', {
                  className: 'tb-topics',
                  'aria-label': `Ключевые темы ${chapter.code}`,
                  children: chapter.topics.map((topic, idx) =>
                    jsxs(
                      'li',
                      {
                        className: 'tb-topic-item',
                        children: [
                          jsx('span', {
                            className: 'tb-topic-marker',
                            'aria-hidden': 'true',
                            children: '—',
                          }),
                          jsx('span', { children: topic }),
                        ],
                      },
                      idx
                    )
                  ),
                })
              : null,

            // Footer actions
            jsxs('div', {
              className: 'tb-card-footer',
              children: [
                jsxs('div', {
                  className: 'tb-actions-primary',
                  children: [
                    chapter.featuredChapter
                      ? jsx('a', {
                          className: 'tb-btn-primary',
                          href: withThemeParam('./net05-5-1-preview-v2/', theme),
                          children: 'Читать § 5.1 →',
                        })
                      : null,
                    chapter.practice
                      ? jsx('a', {
                          className: 'tb-btn-practice',
                          href: withThemeParam(chapter.practice.href, theme),
                          onClick: (ev) => handleSpaPracticeClick(ev, withThemeParam(chapter.practice.href, theme)),
                          children: `${chapter.practice.label} →`,
                        })
                      : jsx('span', {
                          className: 'tb-wip-note',
                          children: 'Материалы главы готовятся к публикации',
                        }),
                  ],
                }),
                jsx('button', {
                  type: 'button',
                  className: 'tb-map-link',
                  onClick: () => onSelectDirectionOnMap(chapter.id),
                  children: `На карте (${chapter.code}) →`,
                }),
              ],
            }),
          ],
        },
        chapter.id
      );
    };

    return jsxs('div', {
      className: 'tb-page',
      'data-textbook-catalog': 'v1',
      children: [
        jsxs('header', {
          className: 'tb-hero',
          children: [
            jsxs('div', {
              className: 'tb-hero-top',
              children: [
                jsx('span', {
                  className: 'tb-kicker',
                  children:
                    'Учебник NetOps Academy · 18 направлений · 4 этапа и 2 сквозные дисциплины',
                }),
                jsx('button', {
                  type: 'button',
                  className: 'tb-map-back',
                  onClick: onOpenMap,
                  children: '← Карта компетенций',
                }),
              ],
            }),
            jsx('h1', {
              className: 'tb-hero-title',
              children: 'Общее оглавление учебника',
            }),
            jsx('p', {
              className: 'tb-hero-lead',
              children:
                'Структура повторяет карту компетенций без перенумерации. Готовые параграфы открываются сразу в редакционном формате, а рабочие тренажёры и лаборатории Studio доступны из карточек соответствующих глав.',
            }),

            // Immediate entry strip for ready sections & flagship labs
            jsxs('nav', {
              className: 'tb-ready-strip',
              'aria-label': 'Доступно прямо сейчас',
              children: [
                jsxs('a', {
                  className: 'tb-ready-link is-primary',
                  href: withThemeParam('./net05-5-1-preview-v2/', theme),
                  children: [
                    jsxs('span', {
                      className: 'tb-ready-meta',
                      children: [
                        jsx('span', { children: 'NET-05 · § 5.1' }),
                        jsx('span', { className: 'tb-ready-state', children: 'Готов' }),
                      ],
                    }),
                    jsxs('span', {
                      className: 'tb-ready-title',
                      children: [
                        jsx('span', { children: 'IP-адрес, маска и 8 бит' }),
                        jsx('span', {
                          className: 'tb-ready-arrow',
                          'aria-hidden': 'true',
                          children: '→',
                        }),
                      ],
                    }),
                  ],
                }),
                jsxs('a', {
                  className: 'tb-ready-link is-primary',
                  href: withThemeParam('./net05-5-1-preview-v2/?section=5.2', theme),
                  children: [
                    jsxs('span', {
                      className: 'tb-ready-meta',
                      children: [
                        jsx('span', { children: 'NET-05 · § 5.2' }),
                        jsx('span', { className: 'tb-ready-state', children: 'Готов' }),
                      ],
                    }),
                    jsxs('span', {
                      className: 'tb-ready-title',
                      children: [
                        jsx('span', { children: 'Расчёт подсети: шаг, хосты и broadcast' }),
                        jsx('span', {
                          className: 'tb-ready-arrow',
                          'aria-hidden': 'true',
                          children: '→',
                        }),
                      ],
                    }),
                  ],
                }),
                jsxs('a', {
                  className: 'tb-ready-link',
                  href: withThemeParam('./?tab=ip-lab#practice', theme),
                  onClick: (ev) => handleSpaPracticeClick(ev, withThemeParam('./?tab=ip-lab#practice', theme)),
                  children: [
                    jsxs('span', {
                      className: 'tb-ready-meta',
                      children: [
                        jsx('span', { children: 'NET-05 · Тренажёр' }),
                        jsx('span', { className: 'tb-ready-state', children: 'Практика' }),
                      ],
                    }),
                    jsxs('span', {
                      className: 'tb-ready-title',
                      children: [
                        jsx('span', { children: 'IP Lab · Подсети IPv4 и IPv6' }),
                        jsx('span', {
                          className: 'tb-ready-arrow',
                          'aria-hidden': 'true',
                          children: '→',
                        }),
                      ],
                    }),
                  ],
                }),
                jsxs('a', {
                  className: 'tb-ready-link',
                  href: withThemeParam('./?tab=linux-lab#practice', theme),
                  onClick: (ev) => handleSpaPracticeClick(ev, withThemeParam('./?tab=linux-lab#practice', theme)),
                  children: [
                    jsxs('span', {
                      className: 'tb-ready-meta',
                      children: [
                        jsx('span', { children: 'SYS-01 · Инструменты NetOps' }),
                        jsx('span', { className: 'tb-ready-state', children: '18 лаб' }),
                      ],
                    }),
                    jsxs('span', {
                      className: 'tb-ready-title',
                      children: [
                        jsx('span', { children: 'Linux Lab · 6 треков' }),
                        jsx('span', {
                          className: 'tb-ready-arrow',
                          'aria-hidden': 'true',
                          children: '→',
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),

        // Interactive filters & stage quick-jumps
        jsxs('div', {
          className: 'tb-toolbar',
          children: [
            jsxs('div', {
              className: 'tb-filter-group',
              role: 'group',
              'aria-label': 'Фильтр глав учебника',
              children: [
                jsx('button', {
                  type: 'button',
                  className: 'tb-filter-btn',
                  'aria-pressed': filter === 'all',
                  onClick: () => setFilter('all'),
                  children: `Все главы (${ALL_CHAPTERS.length})`,
                }),
                jsx('button', {
                  type: 'button',
                  className: 'tb-filter-btn',
                  'aria-pressed': filter === 'ready',
                  onClick: () => setFilter('ready'),
                  children: `Готово к чтению (${READY_CHAPTERS_COUNT})`,
                }),
                jsx('button', {
                  type: 'button',
                  className: 'tb-filter-btn',
                  'aria-pressed': filter === 'practice',
                  onClick: () => setFilter('practice'),
                  children: `С практикой (${PRACTICE_CHAPTERS_COUNT})`,
                }),
                jsx('button', {
                  type: 'button',
                  className: 'tb-filter-btn',
                  'aria-pressed': filter === 'wip',
                  onClick: () => setFilter('wip'),
                  children: `В разработке (${WIP_CHAPTERS_COUNT})`,
                }),
              ],
            }),
            jsx('nav', {
              className: 'tb-stage-nav',
              'aria-label': 'Переход по этапам',
              children: TEXTBOOK_STAGES.map((stage) =>
                jsx(
                  'button',
                  {
                    type: 'button',
                    className: 'tb-stage-jump',
                    onClick: () => {
                      if (filter !== 'all') setFilter('all');
                      window.requestAnimationFrame(() => jumpToStage(stage.id));
                    },
                    children: `${stage.number} · ${stage.title}`,
                  },
                  stage.id
                )
              ),
            }),
          ],
        }),

        // Stages list
        jsx('div', {
          className: 'tb-stages',
          children:
            filteredStages.length > 0
              ? filteredStages.map((stage) =>
                  jsxs(
                    'section',
                    {
                      className: 'tb-stage',
                      id: `tb-stage-${stage.id}`,
                      'aria-labelledby': `tb-stage-heading-${stage.id}`,
                      children: [
                        jsxs('header', {
                          className: 'tb-stage-header',
                          children: [
                            jsxs('div', {
                              className: 'tb-stage-heading-wrap',
                              children: [
                                jsx('span', {
                                  className: 'tb-stage-num',
                                  children: stage.number,
                                }),
                                jsx('h2', {
                                  className: 'tb-stage-title',
                                  id: `tb-stage-heading-${stage.id}`,
                                  children: stage.title,
                                }),
                              ],
                            }),
                            jsx('span', {
                              className: 'tb-stage-meta',
                              children: stage.meta,
                            }),
                          ],
                        }),
                        jsx('div', {
                          className: 'tb-grid',
                          children: stage.chapters.map((chapter) => renderChapterCard(chapter)),
                        }),
                      ],
                    },
                    stage.id
                  )
                )
              : jsx('p', {
                  className: 'tb-empty',
                  children: 'В выбранном фильтре нет глав.',
                }),
        }),
      ],
    });
  };
}

export function createPracticeSurface(F, l) {
  const { jsx } = F;
  const { useEffect, useRef, useState } = l;

  return function PracticeStudioSurface({ onToggleTheme }) {
    const hostRef = useRef(null);
    const toggleRef = useRef(onToggleTheme);
    toggleRef.current = onToggleTheme;
    const [loadError, setLoadError] = useState(null);

    useEffect(() => {
      let cancelled = false;
      let handle = null;
      const host = hostRef.current;
      if (!host) return undefined;

      import('./practice-studio.js')
        .then((mod) => {
          if (cancelled || !hostRef.current) return;
          handle = mod.mountPracticeStudio(hostRef.current, {
            onRequestThemeToggle: () => {
              if (typeof toggleRef.current === 'function') toggleRef.current();
            },
          });
        })
        .catch((err) => {
          if (!cancelled) {
            setLoadError(err && err.message ? err.message : 'Не удалось загрузить среду практики.');
          }
        });

      return () => {
        cancelled = true;
        if (handle && typeof handle.unmount === 'function') {
          handle.unmount();
        }
      };
    }, []);

    if (loadError) {
      return jsx('div', {
        className: 'tb-page',
        children: jsx('p', {
          className: 'tb-empty',
          role: 'alert',
          children: 'Ошибка загрузки NetOps Studio: ' + loadError,
        }),
      });
    }

    return jsx('div', {
      ref: hostRef,
      'data-practice-studio-host': 'v1',
      style: { width: '100%', minHeight: '60vh' },
    });
  };
}
