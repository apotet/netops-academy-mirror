// NetOps Academy — Общее оглавление раздела «Учебник» (#textbook)
// 1-to-1 structural match with Competency Map (#map): 21 directions with full § paragraph outlines.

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
    if (!Number.isInteger(solved) || !Number.isInteger(target) || target <= 0) return null;
    return {
      solved,
      target,
      completed: Boolean(item.completed) && solved >= target,
    };
  } catch {
    return null;
  }
}

function pluralParagraphs(count) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} параграф`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} параграфа`;
  return `${count} параграфов`;
}

function pluralScenarios(count) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} сценарий`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} сценария`;
  return `${count} сценариев`;
}

function pluralPracticeEntries(count) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} стенд`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} стенда`;
  return `${count} стендов`;
}

function splitChapterPracticeLinks(links) {
  if (!Array.isArray(links) || links.length <= 3) {
    return { primary: Array.isArray(links) ? links : [], secondary: [] };
  }
  const explicitPrimary = links.filter((item) => item && item.primary);
  if (explicitPrimary.length > 0) {
    return {
      primary: explicitPrimary,
      secondary: links.filter((item) => !item || !item.primary),
    };
  }
  return { primary: links.slice(0, 2), secondary: links.slice(2) };
}

const CHAPTER_CYCLE_STEPS = [
  { num: '01', label: 'Суть' },
  { num: '02', label: 'Вывод команды CLI с разбором' },
  { num: '03', label: 'Мини-инцидент на 1 минуту' },
  { num: '04', label: 'Переход в тренажёр' },
];

const TEXTBOOK_STAGES = [
  {
    id: 'foundation',
    number: '01',
    title: 'Фундамент',
    meta: '3 направления · базовые сети, первый вход в CLI, физика линка и архитектура Linux',
    chapters: [
      {
        id: 'net-basics',
        code: 'NET-01',
        title: 'Основы сетей и первый вход в сетевой CLI',
        fullTitle: 'Основы сетей и первый вход в сетевой CLI',
        status: 'wip',
        level: 'Базовый',
        summary:
          'L2 vs L3, базовая диагностика пути и первый вход в сетевой CLI: режимы, running vs startup, уровни привилегий 0–15, SSH v2 и соответствие Cisco IOS ↔ Eltex MES.',
        paragraphs: [
          {
            code: '§ 1.1',
            title: 'Зачем нужны сети: L2 vs L3, коммутатор, роутер и шлюз',
            status: 'wip',
          },
          {
            code: '§ 1.2',
            title: 'Базовая диагностика пути: ping, traceroute, ip neigh',
            status: 'wip',
          },
          {
            code: '§ 1.3',
            title: 'Первый вход в сетевой CLI: режимы > / # / (config)#, running vs startup, wr',
            status: 'wip',
          },
          {
            code: '§ 1.4',
            title: 'Уровни привилегий (0–15), secret vs password, SSH v2 и Cisco IOS ↔ Eltex MES',
            status: 'wip',
          },
        ],
        practiceLinks: [
          {
            label: 'Network CLI · Трек 1',
            href: './?tab=network-cli&lab=1.1#practice',
          },
        ],
      },
      {
        id: 'cables-optics-poe',
        code: 'NET-02',
        title: 'Кабели, оптика, PoE',
        fullTitle: 'Кабели, оптика, PoE',
        status: 'wip',
        level: 'Базовый',
        summary:
          'Витая пара, одномод/многомод, SFP/QSFP, расчёт бюджета PoE (802.3af/at/bt), DOM/DDM и диагностика CRC-ошибок.',
        paragraphs: [
          {
            code: '§ 2.1',
            title: 'Медь (UTP/STP), категории, обжим и физические стандарты Ethernet',
            status: 'wip',
          },
          {
            code: '§ 2.2',
            title: 'Оптика и трансиверы: одномод/многомод, SFP/QSFP',
            status: 'wip',
          },
          {
            code: '§ 2.3',
            title: 'PoE (802.3af/at/bt): расчёт бюджета и кейс «камера не включается / перезагружается»',
            status: 'wip',
          },
          {
            code: '§ 2.4',
            title: 'Диагностика линка: DOM/DDM, CRC-ошибки и флапающий порт (ethtool, show interfaces transceiver)',
            status: 'wip',
          },
        ],
      },
      {
        id: 'linux-net',
        code: 'SYS-01',
        title: 'Архитектура Linux и базовый CLI',
        fullTitle: 'Архитектура Linux и базовый CLI',
        status: 'wip',
        level: 'Базовый',
        featuredTools: true,
        toolsLabel: 'Инструменты NetOps · Доступно в Linux Lab',
        summary:
          'Иерархия FHS, права доступа rwx, sudo/sudoers, процессы, службы systemd, логи journalctl, пакеты apt/dnf, диски, inodes и LVM — базовая опора для практики с первого этапа.',
        paragraphs: [
          {
            code: '§ 1.1',
            title: 'Файловая система FHS, навигация и первый паспорт узла',
            status: 'wip',
          },
          {
            code: '§ 1.2',
            title: 'Права доступа (rwx, octal), владельцы и настройка sudo / sudoers',
            status: 'wip',
          },
          {
            code: '§ 1.3',
            title: 'Процессы, службы systemd, логи journalctl и пакеты apt/dnf',
            status: 'wip',
          },
          {
            code: '§ 1.4',
            title: 'Диски, разделы, переполнение inodes (df -h vs df -i) и расширение LVM',
            status: 'wip',
          },
        ],
        practiceLinks: [
          {
            label: 'Linux Lab · Маршрут «Linux с нуля»',
            href: './?tab=linux-lab&route=beginner#practice',
            primary: true,
          },
          {
            label: 'VM 01 · Первый инцидент Linux (ВМ · ZIP)',
            href: './vm-labs/01-systemd/',
            standalone: true,
            primary: true,
          },
          {
            label: 'Linux Lab · 0.6 · Безопасная правка конфига и откат',
            href: './?tab=linux-lab&lab=0.6#practice',
          },
          {
            label: 'Linux Lab · 1.5 · Почему файл не записывается',
            href: './?tab=linux-lab&lab=1.5#practice',
          },
          {
            label: 'Linux Lab · 0.1–3.4 (вкл. sudo, systemd, LVM)',
            href: './?tab=linux-lab&lab=0.1#practice',
          },
          {
            label: 'LVM · 3.4 · Расширение на лету',
            href: './?tab=linux-lab&lab=3.4#practice',
          },
          {
            label: 'Дальше · Linux Lab 8.3 · Git и конфликт конфигов',
            href: './?tab=linux-lab&lab=8.3#practice',
          },
          {
            label: 'Дальше · Linux Lab 8.4 · Доставка релиза',
            href: './?tab=linux-lab&lab=8.4#practice',
          },
        ],
      },
    ],
  },
  {
    id: 'core',
    number: '02',
    title: 'Ядро L2–L4',
    meta: '5 направлений · модели стека, коммутация L2, IP-адресация L3, транспорт L4 и сетевой стек Linux',
    chapters: [
      {
        id: 'osi-tcpip',
        code: 'NET-03',
        title: 'OSI и TCP/IP',
        fullTitle: 'OSI и TCP/IP',
        status: 'wip',
        level: 'Базовый',
        summary:
          'Инкапсуляция, структура заголовков L2–L4, границы ответственности уровней и методичная послойная диагностика.',
        paragraphs: [
          {
            code: '§ 3.1',
            title: 'Модели OSI и TCP/IP: инкапсуляция и разбор кадра/пакета',
            status: 'wip',
          },
          {
            code: '§ 3.2',
            title: 'Заголовки L2–L4 и поля, которые реально нужны в диагностике',
            status: 'wip',
          },
          {
            code: '§ 3.3',
            title: 'Послойный траблшутинг: как не гадать, на каком уровне сломалась связь',
            status: 'wip',
          },
        ],
        practiceLinks: [
          {
            label: 'Packet Lab',
            href: './?tab=packet-lab#practice',
          },
        ],
      },
      {
        id: 'switching',
        code: 'NET-04',
        title: 'Коммутация (L2)',
        fullTitle: 'Коммутация (L2)',
        status: 'wip',
        level: 'Углублённый',
        summary:
          'Таблица MAC, VLAN и 802.1Q trunk, STP/RSTP, LACP, страховка reload in, ловушка allowed vlan add и сравнение Cisco IOS ↔ Eltex MES.',
        paragraphs: [
          {
            code: '§ 4.1',
            title: 'Таблица MAC-адресов, флудинг и поиск устройства на порту',
            status: 'wip',
          },
          {
            code: '§ 4.2',
            title: 'VLAN и 802.1Q trunk: ловушка allowed vlan без add и сравнение Cisco IOS ↔ Eltex MES',
            status: 'wip',
          },
          {
            code: '§ 4.3',
            title: 'Петли L2, STP/RSTP и внезапная смена root-коммутатора',
            status: 'wip',
          },
          {
            code: '§ 4.4',
            title: 'Агрегация каналов (LACP): разбор «один линк не вошёл в агрегат»',
            status: 'wip',
          },
          {
            code: '§ 4.5',
            title: 'Страховка перед удалённой правкой: reload in и потеря управления после смены VLAN',
            status: 'wip',
          },
        ],
        practiceLinks: [
          {
            label: 'Network CLI · Треки 2–4',
            href: './?tab=network-cli&lab=2.1#practice',
          },
        ],
      },
      {
        id: 'ip-addressing',
        code: 'NET-05',
        title: 'IP-адресация (L3)',
        fullTitle: 'IP-адресация (L3)',
        status: 'ready',
        level: 'Углублённый',
        featuredChapter: true,
        summary:
          'Маски CIDR, математика подсетей, нарезка VLSM, суммаризация маршрутов, планирование с запасом под рост, диапазоны RFC 1918 и переход к IPv6/SLAAC.',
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
            title: 'Нарезка под задачу (VLSM) и суммаризация маршрутов',
            summary: 'Выделение подсетей разного размера с запасом под рост, проверка границ и суммаризация префиксов.',
            status: 'ready',
            href: './net05-5-1-preview-v2/vlsm.html?section=5.3',
          },
          {
            code: '§ 5.4',
            title: 'Частные и специальные адреса IPv4',
            summary: 'Диапазоны RFC 1918, APIPA 169.254/16, CGNAT 100.64/10, loopback и фильтрация bogon-префиксов.',
            status: 'ready',
            href: './net05-5-1-preview-v2/special-ipv4.html',
          },
          {
            code: '§ 5.5',
            title: 'IPv6, EUI-64, SLAAC и кейс fe80:: без шлюза',
            summary: 'Сокращение адресов по RFC 5952, link-local fe80::/10, префиксы /64 и автонастройка хостов SLAAC.',
            status: 'ready',
            href: './net05-5-1-preview-v2/ipv6.html',
          },
        ],
        practiceLinks: [
          {
            label: 'IP Lab',
            href: './?tab=ip-lab#practice',
          },
          {
            label: 'Linux Lab · 4.4 (VLSM)',
            href: './?tab=linux-lab&lab=4.4#practice',
          },
        ],
      },
      {
        id: 'transport-protocols',
        code: 'NET-06',
        title: 'TCP, UDP и QUIC (L4)',
        fullTitle: 'TCP, UDP и QUIC (L4)',
        status: 'wip',
        level: 'Углублённый',
        summary:
          'Рукопожатие TCP, окно перегрузки, ретрансмиссии, UDP/QUIC, MTU/MSS и живая диагностика через ss -ti и tcpdump.',
        paragraphs: [
          {
            code: '§ 6.1',
            title: 'Рукопожатие TCP, состояния соединений и чтение флагов',
            status: 'wip',
          },
          {
            code: '§ 6.2',
            title: 'Окно перегрузки, ретрансмиссии и диагностика через ss -ti',
            status: 'wip',
          },
          {
            code: '§ 6.3',
            title: 'UDP и QUIC: когда отсутствие подтверждений быстрее и важнее',
            status: 'wip',
          },
          {
            code: '§ 6.4',
            title: 'MTU, MSS и кейс «малый ping идёт, большие пакеты теряются» (tcpdump)',
            status: 'wip',
          },
        ],
      },
      {
        id: 'linux-net-stack',
        code: 'SYS-02',
        title: 'Сетевой стек Linux (NetOps)',
        fullTitle: 'Сетевой стек Linux (NetOps)',
        status: 'wip',
        level: 'Углублённый',
        summary:
          'Утилиты iproute2, расширение VLSM-масок на лету, VLAN-подынтерфейсы eth0.10/eth0.20, DNS (dig, /etc/resolv.conf), ufw/nftables и NAT MASQUERADE.',
        paragraphs: [
          {
            code: '§ 2.1',
            title: 'Сетевой стек iproute2 и расширение VLSM-масок на лету',
            status: 'wip',
          },
          {
            code: '§ 2.2',
            title: 'VLAN 802.1Q в Linux: сабинтерфейсы eth0.10, eth0.20',
            status: 'wip',
          },
          {
            code: '§ 2.3',
            title: 'Диагностика DNS (dig, /etc/resolv.conf) и перехват пакетов (tcpdump)',
            status: 'wip',
          },
          {
            code: '§ 2.4',
            title: 'Периметр ufw/nftables (порядок allow → enable) и шлюз NAT MASQUERADE',
            status: 'wip',
          },
        ],
        practiceLinks: [
          {
            label: 'Linux Lab · 4.1–4.6 и 5.1–5.3',
            href: './?tab=linux-lab&lab=4.1#practice',
            primary: true,
          },
          {
            label: 'Linux Lab · Sandbox · 4 узла',
            href: './?tab=linux-lab&lab=sandbox#practice',
            primary: true,
          },
          {
            label: 'Интеграция · 9.1–9.3 (SW1, SW-EDGE, ISR-BRANCH)',
            href: './?tab=linux-lab&lab=9.1#practice',
          },
          {
            label: 'Linux Lab · 10.2 · Итоговый стык Linux + Cisco',
            href: './?tab=linux-lab&lab=10.2#practice',
          },
        ],
      },
    ],
  },
  {
    id: 'routing_services',
    number: '03',
    title: 'Маршруты и сервисы',
    meta: '6 направлений · IGP/BGP, WAN/VPN, DNS/DHCP/TLS, веб-стеки на Linux, Wi-Fi и VoIP/QoS',
    chapters: [
      {
        id: 'routing',
        code: 'NET-07',
        title: 'Маршрутизация',
        fullTitle: 'Маршрутизация',
        status: 'wip',
        level: 'Углублённый',
        summary:
          'Longest Prefix Match, статическая маршрутизация, OSPF, отказоустойчивость шлюза VRRP/HSRP и NAT/PAT.',
        paragraphs: [
          {
            code: '§ 7.1',
            title: 'Longest Prefix Match, таблица маршрутизации и статика',
            status: 'wip',
          },
          {
            code: '§ 7.2',
            title: 'OSPF: соседство (show ip ospf neighbor), области и DR/BDR',
            status: 'wip',
          },
          {
            code: '§ 7.3',
            title: 'Отказоустойчивость шлюза: VRRP и HSRP (show standby brief)',
            status: 'wip',
          },
          {
            code: '§ 7.4',
            title: 'NAT/PAT: путь пакета и диагностика трансляций',
            status: 'wip',
          },
        ],
        practiceLinks: [
          {
            label: 'Network CLI · Треки 5, 8, 9',
            href: './?tab=network-cli&lab=5.1#practice',
          },
        ],
      },
      {
        id: 'bgp-wan',
        code: 'NET-08',
        title: 'BGP, WAN и VPN',
        fullTitle: 'BGP, WAN и VPN',
        status: 'wip',
        level: 'Архитектурный',
        summary:
          'Автономные системы (AS), атрибуты BGP, резервирование провайдеров, IPsec Site-to-Site, WireGuard и SD-WAN.',
        paragraphs: [
          {
            code: '§ 8.1',
            title: 'Автономные системы, eBGP vs iBGP и установление пиринга',
            status: 'wip',
          },
          {
            code: '§ 8.2',
            title: 'Атрибуты BGP и управление входящим/исходящим трафиком',
            status: 'wip',
          },
          {
            code: '§ 8.3',
            title: 'IPsec Site-to-Site (в т.ч. гибрид strongSwan ↔ Cisco ISR)',
            status: 'wip',
          },
          {
            code: '§ 8.4',
            title: 'WireGuard и SD-WAN: архитектура туннелей и разбор падений',
            status: 'wip',
          },
        ],
        practiceLinks: [
          {
            label: 'Linux Lab · 7.1–7.2 (WireGuard VLSM, FORWARD & MTU)',
            href: './?tab=linux-lab&lab=7.1#practice',
          },
          {
            label: 'Интеграция · 9.3 (strongSwan ↔ Cisco ISR IPsec)',
            href: './?tab=linux-lab&lab=9.3#practice',
          },
        ],
      },
      {
        id: 'network-services',
        code: 'NET-09',
        title: 'DNS, DHCP, NTP и HTTP/TLS',
        fullTitle: 'DNS, DHCP, NTP и HTTP/TLS',
        status: 'wip',
        level: 'Углублённый',
        summary:
          'Иерархия DNS, DHCP (DORA) и Relay/Option 82, синхронизация времени NTP, цепочки TLS и L4/L7-балансировка.',
        paragraphs: [
          {
            code: '§ 9.1',
            title: 'Иерархия DNS, типы записей и поиск сбоев резолвинга',
            status: 'wip',
          },
          {
            code: '§ 9.2',
            title: 'DHCP (DORA), Relay/Option 82 и диагностика неполучения адреса',
            status: 'wip',
          },
          {
            code: '§ 9.3',
            title: 'Точное время NTP и последствия рассинхрона в проде',
            status: 'wip',
          },
          {
            code: '§ 9.4',
            title: 'HTTP/TLS: цепочки сертификатов и L4/L7-балансировка',
            status: 'wip',
          },
        ],
      },
      {
        id: 'linux-web-vpn',
        code: 'SYS-03',
        title: 'Веб-стеки, Reverse Proxy и VPN на Linux',
        fullTitle: 'Веб-стеки, Reverse Proxy и VPN на Linux',
        status: 'wip',
        level: 'Углублённый',
        summary:
          'Nginx как Reverse Proxy, инциденты 502/504 (Nginx → Backend → БД), HTTPS/TLS, Forward Proxy (Squid/SOCKS5) и WireGuard Site-to-Site.',
        paragraphs: [
          {
            code: '§ 3.1',
            title: 'Nginx как Reverse Proxy: proxy_pass, Host и X-Real-IP',
            status: 'wip',
          },
          {
            code: '§ 3.2',
            title: 'Инциденты 502 Bad Gateway и 504 Gateway Timeout (Nginx → Backend → БД)',
            status: 'wip',
          },
          {
            code: '§ 3.3',
            title: 'HTTPS/TLS в Nginx и просроченные сертификаты',
            status: 'wip',
          },
          {
            code: '§ 3.4',
            title: 'Forward Proxy (Squid/SOCKS5) и WireGuard Site-to-Site между офисами',
            status: 'wip',
          },
        ],
        practiceLinks: [
          {
            label: 'Linux Lab · 6.1–6.4 (Nginx, TLS, Squid)',
            href: './?tab=linux-lab&lab=6.1#practice',
          },
          {
            label: 'Linux Lab · 7.1–7.2 (WireGuard Site-to-Site и MTU/FORWARD)',
            href: './?tab=linux-lab&lab=7.1#practice',
          },
          {
            label: 'Linux Lab · 10.1 · Итоговый инцидент веб-стека',
            href: './?tab=linux-lab&lab=10.1#practice',
          },
        ],
      },
      {
        id: 'wireless',
        code: 'NET-10',
        title: 'Беспроводные сети',
        fullTitle: 'Беспроводные сети',
        status: 'wip',
        level: 'Прикладной',
        summary:
          'Физика Wi-Fi 6/7, каналы и MIMO, бесшовный роуминг 802.11r/k/v и диагностика радиопомех.',
        paragraphs: [
          {
            code: '§ 10.1',
            title: 'Физика Wi-Fi 6/7: каналы, ширина полосы, MIMO и эфирное время',
            status: 'wip',
          },
          {
            code: '§ 10.2',
            title: 'Бесшовный роуминг в корпоративной сети: 802.11r/k/v',
            status: 'wip',
          },
          {
            code: '§ 10.3',
            title: 'Диагностика деградации Wi-Fi и радиопомех',
            status: 'wip',
          },
        ],
      },
      {
        id: 'ip-telephony',
        code: 'NET-11',
        title: 'IP-телефония и QoS',
        fullTitle: 'IP-телефония и QoS',
        status: 'wip',
        level: 'Прикладной',
        summary:
          'Сигнализация SIP, медиапотоки RTP, маркировка QoS (DSCP) и диагностика потерь и джиттера.',
        paragraphs: [
          {
            code: '§ 11.1',
            title: 'Сигнализация SIP и медиапоток RTP: почему «звонок идёт, а голоса нет»',
            status: 'wip',
          },
          {
            code: '§ 11.2',
            title: 'QoS на практике: маркировка DSCP, очереди и защита критичного трафика',
            status: 'wip',
          },
          {
            code: '§ 11.3',
            title: 'Диагностика потерь и джиттера в голосе и видео',
            status: 'wip',
          },
        ],
      },
    ],
  },
  {
    id: 'advanced',
    number: '04',
    title: 'Масштаб и среды',
    meta: '5 направлений · проектирование, контейнеры (DevOps-старт), облако, автоматизация и OT',
    chapters: [
      {
        id: 'network-design',
        code: 'ARC-01',
        title: 'Проектирование сетей',
        fullTitle: 'Проектирование сетей',
        status: 'wip',
        level: 'Архитектурный',
        summary:
          'Топологии Spine-Leaf и фабрики Clos, домены отказов, резервирование и документация HLD/LLD.',
        paragraphs: [
          {
            code: '§ 1.1',
            title: 'Архитектура кампуса и ЦОД: Spine-Leaf и фабрики Clos',
            status: 'wip',
          },
          {
            code: '§ 1.2',
            title: 'Домены отказов, резервирование и планирование замены коммутатора',
            status: 'wip',
          },
          {
            code: '§ 1.3',
            title: 'Инженерная документация HLD и LLD',
            status: 'wip',
          },
        ],
        practiceLinks: [
          {
            label: 'Network Builder',
            href: './?tab=network-builder#practice',
          },
        ],
      },
      {
        id: 'containers-devops',
        code: 'SYS-04',
        title: 'Контейнеры и оркестрация (DevOps-старт)',
        fullTitle: 'Контейнеры и оркестрация (DevOps-старт)',
        status: 'wip',
        level: 'Архитектурный',
        summary:
          'Изоляция namespaces и cgroups, Docker в продакшне, docker-compose, сети контейнеров и мостик к Kubernetes.',
        paragraphs: [
          {
            code: '§ 4.1',
            title: 'Что под капотом контейнеров: namespaces и cgroups',
            status: 'wip',
          },
          {
            code: '§ 4.2',
            title: 'Docker в продакшне: диагностика упавшего контейнера (logs, inspect, порты)',
            status: 'wip',
          },
          {
            code: '§ 4.3',
            title: 'Связка сервисов в docker-compose и сети контейнеров',
            status: 'wip',
          },
          {
            code: '§ 4.4',
            title: 'Мостик от Docker к Kubernetes: поды, сервисы и ingress',
            status: 'wip',
          },
        ],
        practiceLinks: [
          {
            label: 'Linux Lab · 8.5 · Контейнер не запускается',
            href: './?tab=linux-lab&lab=8.5#practice',
          },
          {
            label: 'Linux Lab · 8.6 · Сеть Compose и CI',
            href: './?tab=linux-lab&lab=8.6#practice',
          },
        ],
      },
      {
        id: 'cloud-virtual-net',
        code: 'CLD-01',
        title: 'Облачные сети',
        fullTitle: 'Облачные сети',
        status: 'wip',
        level: 'Архитектурный',
        summary:
          'Multi-VPC, таблицы маршрутизации и пиринг, оверлеи VXLAN/EVPN, сетевая модель Kubernetes CNI и Security Groups.',
        paragraphs: [
          {
            code: '§ 1.1',
            title: 'Multi-VPC, таблицы маршрутизации и пиринг',
            status: 'wip',
          },
          {
            code: '§ 1.2',
            title: 'Оверлейные сети VXLAN / EVPN',
            status: 'wip',
          },
          {
            code: '§ 1.3',
            title: 'Сетевая модель Kubernetes CNI и Security Groups',
            status: 'wip',
          },
        ],
        practiceLinks: [
          {
            label: 'Cloud Lab',
            href: './?tab=cloud-lab#practice',
          },
        ],
      },
      {
        id: 'net-automation',
        code: 'AUT-01',
        title: 'Автоматизация, Git и CI/CD',
        fullTitle: 'Автоматизация, Git и CI/CD',
        status: 'wip',
        level: 'Углублённый',
        summary:
          'Git для конфигов, Bash-конвейеры, Python (Netmiko/Nornir), Ansible, NetBox как Source of Truth и валидация в CI/CD.',
        paragraphs: [
          {
            code: '§ 1.1',
            title: 'Базовый Git для конфигов и безопасный откат сломанного деплоя',
            status: 'wip',
          },
          {
            code: '§ 1.2',
            title: 'Bash-автоматизация и конвейеры разбора логов (grep | awk | sort | uniq -c)',
            status: 'wip',
          },
          {
            code: '§ 1.3',
            title: 'Python (Netmiko/Nornir) и Ansible для массовых изменений',
            status: 'wip',
          },
          {
            code: '§ 1.4',
            title: 'NetBox как Source of Truth и проверка изменений в CI/CD',
            status: 'wip',
          },
        ],
        practiceLinks: [
          {
            label: 'Code Lab',
            href: './?tab=code-lab#practice',
            primary: true,
          },
          {
            label: 'Ansible 01 · Два узла, один конфиг (ZIP)',
            href: './automation-labs/01-ansible/',
            standalone: true,
            primary: true,
          },
          {
            label: 'Linux Lab · 8.1 · Разбор логов конвейерами',
            href: './?tab=linux-lab&lab=8.1#practice',
          },
          {
            label: 'Linux Lab · 8.2 · Ремонт Bash-скрипта',
            href: './?tab=linux-lab&lab=8.2#practice',
          },
          {
            label: 'Linux Lab · 8.3 · Git и конфликт конфигов',
            href: './?tab=linux-lab&lab=8.3#practice',
          },
          {
            label: 'Linux Lab · 8.4 · Доставка релиза по сети',
            href: './?tab=linux-lab&lab=8.4#practice',
          },
          {
            label: 'Linux Lab · 8.5 · Диагностика Docker',
            href: './?tab=linux-lab&lab=8.5#practice',
          },
          {
            label: 'Linux Lab · 8.6 · Compose и проверка релиза',
            href: './?tab=linux-lab&lab=8.6#practice',
          },
        ],
      },
      {
        id: 'industrial-networks',
        code: 'OT-01',
        title: 'Промышленные сети',
        fullTitle: 'Промышленные сети',
        status: 'wip',
        level: 'Прикладной',
        summary:
          'Кольца MRP, HSR, PRP (SCALANCE / Moxa), точное время PTP (IEEE 1588), Modbus TCP и модель Пердью (IEC 62443).',
        paragraphs: [
          {
            code: '§ 1.1',
            title: 'Промышленные кольца MRP, HSR, PRP и кейс «кольцо разомкнуто» (SCALANCE / Moxa)',
            status: 'wip',
          },
          {
            code: '§ 1.2',
            title: 'Точное время PTP (IEEE 1588) и протокол Modbus TCP',
            status: 'wip',
          },
          {
            code: '§ 1.3',
            title: 'Модель Пердью и сегментация по IEC 62443',
            status: 'wip',
          },
        ],
      },
    ],
  },
  {
    id: 'crosscutting',
    number: 'X',
    title: 'Сквозные дисциплины',
    meta: '2 направления · безопасность и диагностика на каждом этапе обучения',
    chapters: [
      {
        id: 'network-security',
        code: 'SEC-X',
        title: 'Безопасность',
        fullTitle: 'Безопасность',
        status: 'wip',
        level: 'Углублённый',
        crosscutting: true,
        summary:
          'Защита L2, RBAC и кастомные уровни привилегий 2–14, aaa new-model, TACACS+/RADIUS, RSA 2048+ / scrypt, Linux hardening, NGFW, IPsec/WireGuard, 802.1X и Zero Trust.',
        paragraphs: [
          {
            code: '§ S.1',
            title: 'Безопасность L2: Port Security, DHCP Snooping и защита от спуфинга',
            status: 'wip',
          },
          {
            code: '§ S.2',
            title: 'RBAC и кастомные уровни привилегий (2–14), aaa new-model, TACACS+/RADIUS',
            status: 'wip',
          },
          {
            code: '§ S.3',
            title: 'Криптография доступа: RSA 2048+, scrypt (type 9) и SSH-ключи',
            status: 'wip',
          },
          {
            code: '§ S.4',
            title: 'Харденинг Linux: sudoers, sshd_config, UFW (allow → enable)',
            status: 'wip',
          },
          {
            code: '§ S.5',
            title: 'Периметр и доступ: NGFW, IPsec/WireGuard, 802.1X и Zero Trust',
            status: 'wip',
          },
        ],
        practiceLinks: [
          {
            label: 'Network CLI · Треки 6, 10, 12',
            href: './?tab=network-cli&lab=6.1#practice',
          },
          {
            label: 'Linux Lab · 5.2 (UFW)',
            href: './?tab=linux-lab&lab=5.2#practice',
          },
        ],
      },
      {
        id: 'monitoring-diagnostics',
        code: 'OPS-X',
        title: 'Диагностика и Observability',
        fullTitle: 'Диагностика и Observability',
        status: 'wip',
        level: 'Углублённый',
        crosscutting: true,
        summary:
          'Поиск пропавшего участка VLAN, tcpdump/Wireshark и journalctl, SNMP/NetFlow/gNMI и расследование инцидентов (RCA).',
        paragraphs: [
          {
            code: '§ O.1',
            title: 'Поиск пропавшего участка VLAN и восстановление неизвестного тракта',
            status: 'wip',
          },
          {
            code: '§ O.2',
            title: 'Сбор доказательств: tcpdump, Wireshark и логи journalctl',
            status: 'wip',
          },
          {
            code: '§ O.3',
            title: 'Наблюдаемость: SNMP, NetFlow и gNMI',
            status: 'wip',
          },
          {
            code: '§ O.4',
            title: 'Расследование инцидентов (RCA) и регламент замены оборудования',
            status: 'wip',
          },
        ],
        practiceLinks: [
          {
            label: 'Packet Lab',
            href: './?tab=packet-lab#practice',
            primary: true,
          },
          {
            label: 'SNMP 01 · Ошибки порта при живом линке',
            href: './telemetry-pilot/snmp-01/',
            standalone: true,
            primary: true,
          },
          {
            label: 'NetFlow 01 · Кто забил канал?',
            href: './telemetry-pilot/flow-01/',
            standalone: true,
            primary: true,
          },
        ],
      },
    ],
  },
];

export function createTextbookCatalog(F, l) {
  const { jsx, jsxs } = F;
  const { useState, useMemo, useEffect } = l;

  const ALL_CHAPTERS = TEXTBOOK_STAGES.flatMap((stage) => stage.chapters);
  const TOTAL_PARAGRAPHS_COUNT = ALL_CHAPTERS.reduce(
    (sum, ch) => sum + (Array.isArray(ch.paragraphs) ? ch.paragraphs.length : 0),
    0
  );
  const READY_CHAPTERS_COUNT = ALL_CHAPTERS.filter((ch) => ch.status === 'ready').length;
  const PRACTICE_CHAPTERS_COUNT = ALL_CHAPTERS.filter(
    (ch) => Array.isArray(ch.practiceLinks) && ch.practiceLinks.length > 0
  ).length;
  const WIP_CHAPTERS_COUNT = ALL_CHAPTERS.filter((ch) => ch.status !== 'ready').length;

  return function TextbookCatalog({ dark, onOpenMap, onSelectDirectionOnMap }) {
    const [filter, setFilter] = useState('all');
    const [expandedPracticeIds, setExpandedPracticeIds] = useState({});
    const [focusedChapterId, setFocusedChapterId] = useState(null);
    const theme = dark ? 'dark' : 'light';

    useEffect(() => {
      let targetId = null;
      try {
        targetId = window.sessionStorage.getItem('netops_tb_focus_chapter');
        if (targetId) window.sessionStorage.removeItem('netops_tb_focus_chapter');
      } catch {
        targetId = null;
      }
      if (!targetId) return undefined;
      setFilter('all');
      setFocusedChapterId(targetId);
      const rafId = window.requestAnimationFrame(() => {
        const el = document.getElementById(`chapter-${targetId}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      const timerId = window.setTimeout(() => {
        setFocusedChapterId((prev) => (prev === targetId ? null : prev));
      }, 2400);
      return () => {
        window.cancelAnimationFrame(rafId);
        window.clearTimeout(timerId);
      };
    }, []);

    const togglePracticeDrawer = (chapterId) => {
      setExpandedPracticeIds((prev) => ({ ...prev, [chapterId]: !prev[chapterId] }));
    };

    const progress52 = useMemo(() => readPracticeProgressSummary('net05-5.2'), []);

    const filteredStages = useMemo(() => {
      return TEXTBOOK_STAGES.map((stage) => {
        const chapters = stage.chapters.filter((ch) => {
          if (filter === 'ready') return ch.status === 'ready';
          if (filter === 'practice') {
            return Array.isArray(ch.practiceLinks) && ch.practiceLinks.length > 0;
          }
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

      const paragraphs = Array.isArray(chapter.paragraphs) ? chapter.paragraphs : [];
      const readyParaCount = paragraphs.filter((p) => p.status === 'ready').length;

      const practiceLinks = Array.isArray(chapter.practiceLinks) ? chapter.practiceLinks : [];
      const { primary: primaryPracticeLinks, secondary: secondaryPracticeLinks } =
        splitChapterPracticeLinks(practiceLinks);
      const isDrawerOpen = Boolean(expandedPracticeIds[chapter.id]);

      const statusText = chapter.featuredChapter
        ? `${readyParaCount} из ${paragraphs.length} параграфов готовы`
        : chapter.featuredTools
          ? chapter.toolsLabel
          : practiceLinks.length > 0
            ? `Практика открыта · ${pluralPracticeEntries(practiceLinks.length)}`
            : 'В разработке';

      const statusClass = chapter.featuredChapter
        ? 'tb-status is-ready'
        : chapter.featuredTools || practiceLinks.length > 0
          ? 'tb-status is-tools-label'
          : 'tb-status is-wip';

      const isCompactList = !chapter.featuredChapter;
      const fullCardClasses =
        focusedChapterId === chapter.id ? `${cardClasses} is-focused` : cardClasses;

      return jsxs(
        'article',
        {
          className: fullCardClasses,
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
                        chapter.level
                          ? jsxs(F.Fragment, {
                              children: [
                                jsx('span', { 'aria-hidden': 'true', children: '·' }),
                                jsx('span', { children: chapter.level }),
                              ],
                            })
                          : null,
                        paragraphs.length > 0
                          ? jsxs(F.Fragment, {
                              children: [
                                jsx('span', { 'aria-hidden': 'true', children: '·' }),
                                jsx('span', { children: pluralParagraphs(paragraphs.length) }),
                              ],
                            })
                          : null,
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

            // Full § paragraph outline for every chapter
            paragraphs.length > 0
              ? jsx('div', {
                  className: isCompactList ? 'tb-paragraphs is-compact' : 'tb-paragraphs',
                  role: 'list',
                  'aria-label': `Параграфы главы ${chapter.code}`,
                  children: paragraphs.map((para) => {
                    const isReady = para.status === 'ready' && Boolean(para.href);
                    const paraProgress =
                      para.progressKey === 'net05-5.2' ? progress52 : null;
                    const rowClass = [
                      'tb-para-row',
                      isReady ? 'is-ready' : 'is-wip',
                      isCompactList ? 'is-compact' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');
                    const inner = [
                      jsx('span', { className: 'tb-para-code', children: para.code }, 'code'),
                      jsxs(
                        'div',
                        {
                          className: 'tb-para-body',
                          children: [
                            jsx('span', { className: 'tb-para-title', children: para.title }),
                            para.summary
                              ? jsx('span', {
                                  className: 'tb-para-summary',
                                  children: para.summary,
                                })
                              : null,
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
                          className: rowClass,
                          role: 'listitem',
                          href: withThemeParam(para.href, theme),
                          children: inner,
                        },
                        `${chapter.id}-${para.code}`
                      );
                    }
                    return jsx(
                      'div',
                      {
                        className: rowClass,
                        role: 'listitem',
                        children: inner,
                      },
                      `${chapter.id}-${para.code}`
                    );
                  }),
                })
              : null,

            // Footer actions: primary practice entries + collapsible drawer for long lab lists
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
                    ...primaryPracticeLinks.map((plink) =>
                      jsx(
                        'a',
                        {
                          className: 'tb-btn-practice',
                          href: withThemeParam(plink.href, theme),
                          onClick: plink.standalone
                            ? undefined
                            : (ev) =>
                                handleSpaPracticeClick(ev, withThemeParam(plink.href, theme)),
                          children: plink.standalone
                            ? `Практикум · ${plink.label} →`
                            : `Практика · ${plink.label} →`,
                        },
                        `${chapter.id}-${plink.label}`
                      )
                    ),
                    secondaryPracticeLinks.length > 0
                      ? jsx('button', {
                          type: 'button',
                          className: 'tb-more-practice-btn',
                          'aria-expanded': isDrawerOpen,
                          onClick: () => togglePracticeDrawer(chapter.id),
                          children: isDrawerOpen
                            ? 'Скрыть доп. сценарии ▴'
                            : `Ещё ${pluralScenarios(secondaryPracticeLinks.length)} ▾`,
                        })
                      : null,
                    chapter.practiceWipNote
                      ? jsx('span', {
                          className: 'tb-practice-wip',
                          children: chapter.practiceWipNote,
                        })
                      : null,
                    !chapter.featuredChapter &&
                    practiceLinks.length === 0 &&
                    !chapter.practiceWipNote
                      ? jsx('span', {
                          className: 'tb-wip-note',
                          children: 'Параграфы и практикум готовятся к публикации',
                        })
                      : null,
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
            secondaryPracticeLinks.length > 0 && isDrawerOpen
              ? jsx('div', {
                  className: 'tb-practice-drawer',
                  role: 'list',
                  'aria-label': `Дополнительные сценарии главы ${chapter.code}`,
                  children: secondaryPracticeLinks.map((plink) =>
                    jsxs(
                      'a',
                      {
                        className: 'tb-practice-drawer-link',
                        role: 'listitem',
                        href: withThemeParam(plink.href, theme),
                        onClick: plink.standalone
                          ? undefined
                          : (ev) =>
                              handleSpaPracticeClick(ev, withThemeParam(plink.href, theme)),
                        children: [
                          jsx('span', {
                            className: 'tb-practice-drawer-label',
                            children: plink.label,
                          }),
                          jsx('span', {
                            className: 'tb-practice-drawer-arrow',
                            'aria-hidden': 'true',
                            children: '→',
                          }),
                        ],
                      },
                      `${chapter.id}-drawer-${plink.label}`
                    )
                  ),
                })
              : null,
          ],
        },
        chapter.id
      );
    };

    return jsxs('div', {
      className: 'tb-page',
      'data-textbook-catalog': 'v3',
      children: [
        jsxs('header', {
          className: 'tb-hero',
          children: [
            jsxs('div', {
              className: 'tb-hero-top',
              children: [
                jsx('span', {
                  className: 'tb-kicker',
                  children: `Учебник NetOps Academy · 21 направление · ${pluralParagraphs(TOTAL_PARAGRAPHS_COUNT)} · 4 этапа и 2 сквозные дисциплины`,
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
                'Единая структура из 21 направления с полным оглавлением параграфов, синхронная с картой компетенций. Готовые параграфы открываются в редакционном формате, а рабочие тренажёры Studio доступны напрямую из карточек соответствующих глав.',
            }),

            // Unified chapter cycle banner in editorial style
            jsxs('div', {
              className: 'tb-cycle',
              'aria-label': 'Единый учебный цикл параграфа',
              children: [
                jsx('span', {
                  className: 'tb-cycle-kicker',
                  children: 'Единый цикл параграфа',
                }),
                jsx('ol', {
                  className: 'tb-cycle-steps',
                  children: CHAPTER_CYCLE_STEPS.map((step, idx) =>
                    jsxs(
                      'li',
                      {
                        className: 'tb-cycle-step',
                        children: [
                          jsx('span', { className: 'tb-cycle-num', children: step.num }),
                          jsx('span', { className: 'tb-cycle-label', children: step.label }),
                          idx < CHAPTER_CYCLE_STEPS.length - 1
                            ? jsx('span', {
                                className: 'tb-cycle-arrow',
                                'aria-hidden': 'true',
                                children: '→',
                              })
                            : null,
                        ],
                      },
                      step.num
                    )
                  ),
                }),
              ],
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
                        jsx('span', { children: 'NET-05 · § 5.1–5.5' }),
                        jsx('span', { className: 'tb-ready-state', children: 'Готово 5/5' }),
                      ],
                    }),
                    jsxs('span', {
                      className: 'tb-ready-title',
                      children: [
                        jsx('span', { children: 'IP-адресация (L3)' }),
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
                  href: withThemeParam('./?tab=network-cli#practice', theme),
                  onClick: (ev) =>
                    handleSpaPracticeClick(ev, withThemeParam('./?tab=network-cli#practice', theme)),
                  children: [
                    jsxs('span', {
                      className: 'tb-ready-meta',
                      children: [
                        jsx('span', { children: 'NET-04 / NET-07 · CLI' }),
                        jsx('span', { className: 'tb-ready-state', children: '56 + 7 Eltex' }),
                      ],
                    }),
                    jsxs('span', {
                      className: 'tb-ready-title',
                      children: [
                        jsx('span', { children: 'Network CLI · Cisco & Eltex' }),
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
                  onClick: (ev) =>
                    handleSpaPracticeClick(ev, withThemeParam('./?tab=linux-lab#practice', theme)),
                  children: [
                    jsxs('span', {
                      className: 'tb-ready-meta',
                      children: [
                        jsx('span', { children: 'SYS-01 / SYS-02 · NetOps' }),
                        jsx('span', { className: 'tb-ready-state', children: '45 лаб' }),
                      ],
                    }),
                    jsxs('span', {
                      className: 'tb-ready-title',
                      children: [
                        jsx('span', { children: 'Linux Lab · 10 треков + вводный' }),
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
                  onClick: (ev) =>
                    handleSpaPracticeClick(ev, withThemeParam('./?tab=ip-lab#practice', theme)),
                  children: [
                    jsxs('span', {
                      className: 'tb-ready-meta',
                      children: [
                        jsx('span', { children: 'NET-05 · Тренажёр' }),
                        jsx('span', { className: 'tb-ready-state', children: '14 режимов' }),
                      ],
                    }),
                    jsxs('span', {
                      className: 'tb-ready-title',
                      children: [
                        jsx('span', { children: 'IP Lab · Подсети и маршруты' }),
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

      import('./practice-studio.js?v=20261210-stage3-progress')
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


const CHAPTER_BY_DIRECTION_ID = new Map(
  TEXTBOOK_STAGES.flatMap((stage) => stage.chapters).map((chapter) => [chapter.id, chapter])
);

export function getDirectionCatalogData(directionId) {
  return CHAPTER_BY_DIRECTION_ID.get(directionId) || null;
}

export function createMapDirectionSlot(F, l) {
  const { jsx, jsxs } = F;
  const { useState, useEffect } = l;

  return function MapDirectionSlot({ direction, onOpenTextbook, onOpenPractice }) {
    const [showAllPractice, setShowAllPractice] = useState(false);

    useEffect(() => {
      setShowAllPractice(false);
    }, [direction && direction.id]);

    const chapter = direction ? CHAPTER_BY_DIRECTION_ID.get(direction.id) || null : null;
    const isDark =
      typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
    const theme = isDark ? 'dark' : 'light';

    const paragraphs = chapter && Array.isArray(chapter.paragraphs) ? chapter.paragraphs : [];
    const readyParagraphs = paragraphs.filter((p) => p.status === 'ready');
    const practiceLinks = chapter && Array.isArray(chapter.practiceLinks) ? chapter.practiceLinks : [];
    const hasReadyTheory = readyParagraphs.length > 0;
    const hasPractice = practiceLinks.length > 0;

    const { primary: primaryLinks, secondary: secondaryLinks } =
      splitChapterPracticeLinks(practiceLinks);
    const visibleLinks = showAllPractice ? practiceLinks : primaryLinks;

    const openChapterInTextbook = () => {
      if (chapter && chapter.id) {
        try {
          window.sessionStorage.setItem('netops_tb_focus_chapter', chapter.id);
        } catch {
          // ignore storage errors
        }
      }
      if (typeof onOpenTextbook === 'function') onOpenTextbook();
    };

    const statusKicker = hasReadyTheory
      ? `Учебник и практика · ${readyParagraphs.length}/${paragraphs.length} параграфов готовы`
      : hasPractice
      ? `Доступна практика · ${pluralPracticeEntries(practiceLinks.length)}`
      : `В разработке · ${pluralParagraphs(paragraphs.length)} в плане`;

    const statusTitle = hasReadyTheory
      ? `Глава ${chapter.code} опубликована полностью`
      : hasPractice
      ? `Стенды по теме уже работают`
      : `Глава готовится к публикации`;

    const statusSummary = hasReadyTheory
      ? `Все ${readyParagraphs.length} параграфов с примерами CLI и интерактивные тренажёры открыты прямо сейчас.`
      : hasPractice
      ? `Текстовые параграфы в работе, но практические сценарии NetOps Studio по этой теме уже доступны.`
      : `Структура параграфов утверждена в оглавлении учебника; разборы и тренажёры появятся в следующих выпусках.`;

    const slotStateClass = hasReadyTheory
      ? 'map-live-slot is-ready'
      : hasPractice
      ? 'map-live-slot is-practice'
      : 'map-live-slot is-wip';

    return jsxs('div', {
      className: slotStateClass,
      children: [
        jsxs('div', {
          className: 'map-live-head',
          children: [
            jsx('span', {
              className: 'map-live-kicker',
              children: statusKicker,
            }),
            jsx('strong', {
              className: 'map-live-title',
              children: statusTitle,
            }),
          ],
        }),
        jsx('p', {
          className: 'map-live-summary',
          children: statusSummary,
        }),
        hasReadyTheory
          ? jsx('a', {
              className: 'map-live-cta',
              href: withThemeParam(readyParagraphs[0].href, theme),
              children: `Читать ${chapter.code} (§ 5.1–5.5) →`,
            })
          : null,
        hasPractice
          ? jsxs('div', {
              className: 'map-live-links',
              children: [
                ...visibleLinks.map((plink) =>
                  jsxs(
                    'a',
                    {
                      className: 'map-live-link',
                      href: withThemeParam(plink.href, theme),
                      onClick: plink.standalone
                        ? undefined
                        : (ev) =>
                            handleSpaPracticeClick(ev, withThemeParam(plink.href, theme)),
                      children: [
                        jsx('span', {
                          className: 'map-live-link-label',
                          children: plink.label,
                        }),
                        jsx('span', {
                          className: 'map-live-link-arrow',
                          'aria-hidden': 'true',
                          children: '→',
                        }),
                      ],
                    },
                    `map-${chapter.id}-${plink.label}`
                  )
                ),
                secondaryLinks.length > 0
                  ? jsx('button', {
                      type: 'button',
                      className: 'map-live-more',
                      'aria-expanded': showAllPractice,
                      onClick: () => setShowAllPractice((v) => !v),
                      children: showAllPractice
                        ? 'Свернуть список ▴'
                        : `Ещё ${pluralScenarios(secondaryLinks.length)} ▾`,
                    })
                  : null,
              ],
            })
          : null,
        jsxs('div', {
          className: 'map-live-footer',
          children: [
            jsx('button', {
              type: 'button',
              className: 'map-live-textbook-btn',
              onClick: openChapterInTextbook,
              children: hasReadyTheory
                ? 'Оглавление главы в учебнике →'
                : 'Открыть план главы в учебнике →',
            }),
            !hasReadyTheory && !hasPractice && typeof onOpenPractice === 'function'
              ? jsx('button', {
                  type: 'button',
                  className: 'map-live-secondary-btn',
                  onClick: onOpenPractice,
                  children: 'Все тренажёры Studio →',
                })
              : null,
          ],
        }),
      ],
    });
  };
}


function pluralDirections(count) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} ключевое направление`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} ключевых направления`;
  return `${count} ключевых направлений`;
}

export function createOverviewPage(F, l) {
  const { jsx, jsxs } = F;
  const { useState } = l;

  return function OverviewPage({
    activeRoleId,
    roles = [],
    roleGroups = [],
    directions = [],
    frontispieceUrl,
    onOpenMap,
    onOpenTextbook,
    onOpenPractice,
    onOpenProgress,
  }) {
    const [imgFailed, setImgFailed] = useState(false);
    const isDark =
      typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
    const theme = isDark ? 'dark' : 'light';

    const tieredCount = directions.filter((d) => d.tier !== 'crosscutting').length || 19;
    const crossCount = directions.filter((d) => d.tier === 'crosscutting').length || 2;
    const activeRole = roles.find((r) => r.id === activeRoleId) || null;

    const coreGroup = roleGroups.find((g) => g.id === 'core');
    const growthGroup = roleGroups.find((g) => g.id === 'growth');
    const specGroup = roleGroups.find((g) => g.id === 'specialization');
    const adjacentGroup = roleGroups.find((g) => g.id === 'adjacent');

    const coreRole = roles.find((r) => r.category === 'core') || null;
    const growthRoles = roles.filter((r) => r.category === 'growth');
    const specRoles = roles.filter((r) => r.category === 'specialization');
    const adjacentRoles = roles.filter((r) => r.category === 'adjacent');

    const renderRoleCard = (role, compact = false) =>
      jsxs(
        'button',
        {
          type: 'button',
          className: `ov-role-card ${activeRoleId === role.id ? 'is-active' : ''} ${compact ? 'is-compact' : ''}`,
          onClick: () => onOpenMap(role.id),
          children: [
            jsxs('span', {
              className: 'ov-role-card-body',
              children: [
                jsx('span', {
                  className: 'ov-role-meta',
                  children: pluralDirections(role.criticalNodeIds.length),
                }),
                jsx('strong', {
                  className: 'ov-role-title',
                  children: role.title,
                }),
                jsx('span', {
                  className: 'ov-role-tagline',
                  children: role.tagline,
                }),
              ],
            }),
            jsx('span', {
              className: 'ov-role-arrow',
              'aria-hidden': 'true',
              children: '→',
            }),
          ],
        },
        role.id
      );

    return jsxs('div', {
      className: 'overview-page ov-v2',
      children: [
        // 1. Hero section
        jsxs('section', {
          className: 'overview-hero',
          children: [
            jsxs('div', {
              className: 'overview-hero-copy',
              children: [
                jsx('p', {
                  className: 'editorial-kicker',
                  children: 'Инженерная академия сетей и инфраструктуры',
                }),
                jsx('h1', {
                  className: 'overview-title',
                  children: 'Спокойная система профессионального роста инженера',
                }),
                jsx('p', {
                  className: 'overview-lead',
                  children:
                    'NetOps Academy объединяет нелинейную карту из 21 направления, редакционный учебник с разбором выводов CLI и интерактивные тренажёры в браузере — от базового Linux и подсетей до Cisco IOS, Eltex MES, маршрутизации и расследования инцидентов.',
                }),
                jsxs('div', {
                  className: 'overview-actions',
                  children: [
                    jsxs('button', {
                      type: 'button',
                      className: 'btn-primary',
                      onClick: onOpenPractice,
                      children: [
                        jsx('span', { children: 'Начать практику в Studio' }),
                        jsx('span', { 'aria-hidden': 'true', children: '→' }),
                      ],
                    }),
                    jsx('button', {
                      type: 'button',
                      className: 'btn-secondary',
                      onClick: () => onOpenMap(activeRoleId || undefined),
                      children: activeRole
                        ? `Продолжить маршрут: ${activeRole.shortTitle}`
                        : 'Карта компетенций',
                    }),
                    jsx('a', {
                      className: 'ov-hero-link',
                      href: withThemeParam('./net05-5-1-preview-v2/', theme),
                      children: 'Читать NET-05 (§ 5.1–5.5) →',
                    }),
                  ],
                }),
                jsxs('p', {
                  className: 'overview-honesty-note',
                  children: [
                    'Открыто прямо сейчас: ',
                    jsx('strong', { children: '7 интерактивных тренажёров' }),
                    ' (56 сценариев Cisco IOS, 7 Eltex MES, 45 лаб Linux Lab), ',
                    jsx('strong', { children: '4 инженерных практикума' }),
                    ' и полная глава ',
                    jsx('strong', { children: 'NET-05 · IP-адресация' }),
                    '.',
                  ],
                }),
              ],
            }),
            jsxs('figure', {
              className: 'overview-figure',
              children: [
                jsx('div', {
                  className: 'overview-plate',
                  children: imgFailed
                    ? jsx('div', {
                        className: 'overview-plate-fallback',
                        children: jsx('span', {
                          children: 'Топология инженерных компетенций · 21 направление',
                        }),
                      })
                    : jsx('img', {
                        src: frontispieceUrl,
                        alt: 'Архитектурный чертёж многоуровневой топологии сетевых компетенций',
                        referrerPolicy: 'no-referrer',
                        onError: () => setImgFailed(true),
                        className: 'overview-plate-img',
                      }),
                }),
                jsx('figcaption', {
                  className: 'editorial-caption',
                  children:
                    'Илл. 01 — Многослойная геометрия инженерной подготовки: от физического уровня и Linux до облачных, автоматизированных и промышленных сред.',
                }),
              ],
            }),
          ],
        }),

        // 2. Live platform metrics strip (4 equal columns)
        jsxs('section', {
          className: 'overview-index',
          'aria-label': 'Ключевые показатели платформы',
          children: [
            jsxs('div', {
              className: 'overview-index-item',
              children: [
                jsx('span', { className: 'index-figure', children: String(tieredCount + crossCount) }),
                jsx('h2', { children: 'Направление топологии' }),
                jsx('p', {
                  children: `${tieredCount} тем в четырёх структурных уровнях и ${crossCount} сквозные дисциплины — безопасность (SEC-X) и диагностика (OPS-X) на каждом этапе.`,
                }),
              ],
            }),
            jsxs('div', {
              className: 'overview-index-item',
              children: [
                jsx('span', { className: 'index-figure', children: '100+' }),
                jsx('h2', { children: 'Интерактивных сценариев' }),
                jsx('p', {
                  children:
                    '56 лабораторных Network CLI (7 Eltex MES и 3 смешанных стенда), 45 сценариев Linux Lab, 14 режимов IP Lab и 4 инженерных практикума.',
                }),
              ],
            }),
            jsxs('div', {
              className: 'overview-index-item',
              children: [
                jsx('span', { className: 'index-figure', children: String(roles.length || 9) }),
                jsx('h2', { children: 'Инженерных ролей' }),
                jsx('p', {
                  children:
                    'Базовая профессия сетевого инженера, две ветки роста, две узкие специализации и четыре смежные IT-роли с честным указанием границ навыков.',
                }),
              ],
            }),
            jsxs('div', {
              className: 'overview-index-item',
              children: [
                jsx('span', { className: 'index-figure', children: '100%' }),
                jsx('h2', { children: 'Ручной ввод и проверка' }),
                jsx('p', {
                  children:
                    'Живые терминалы Cisco IOS, Eltex MES и Linux прямо в браузере: без автоподстановок, с детерминированной проверкой состояния каждого узла.',
                }),
              ],
            }),
          ],
        }),

        // 3. Quick-start live entry cards ("С чего начать прямо сейчас")
        jsxs('section', {
          className: 'ov-quickstart',
          'aria-labelledby': 'ov-quickstart-heading',
          children: [
            jsxs('div', {
              className: 'section-head',
              children: [
                jsxs('div', {
                  children: [
                    jsx('p', {
                      className: 'editorial-kicker',
                      children: 'Прямой вход без регистрации',
                    }),
                    jsx('h2', {
                      id: 'ov-quickstart-heading',
                      className: 'section-title',
                      children: 'С чего начать прямо сейчас',
                    }),
                  ],
                }),
                jsx('button', {
                  type: 'button',
                  className: 'btn-quiet',
                  onClick: onOpenPractice,
                  children: 'Открыть всю NetOps Studio →',
                }),
              ],
            }),
            jsxs('div', {
              className: 'ov-quickstart-grid',
              children: [
                jsxs('article', {
                  className: 'ov-qs-card',
                  children: [
                    jsx('span', {
                      className: 'ov-qs-kicker',
                      children: 'Тренажёры CLI и Linux · 101 сценарий',
                    }),
                    jsx('h3', { children: 'Консоль Cisco IOS, Eltex MES и Linux' }),
                    jsx('p', {
                      children:
                        'VLAN, STP, LACP, OSPF, BGP, VXLAN, iptables/UFW, systemd, LVM и смешанные стенды Linux ↔ Cisco прямо в браузере.',
                    }),
                    jsxs('div', {
                      className: 'ov-qs-links',
                      children: [
                        jsx('a', {
                          className: 'ov-qs-action is-accent',
                          href: withThemeParam('./?tab=network-cli#practice', theme),
                          onClick: (ev) =>
                            handleSpaPracticeClick(ev, withThemeParam('./?tab=network-cli#practice', theme)),
                          children: 'Network CLI →',
                        }),
                        jsx('a', {
                          className: 'ov-qs-action is-green',
                          href: withThemeParam('./?tab=linux-lab#practice', theme),
                          onClick: (ev) =>
                            handleSpaPracticeClick(ev, withThemeParam('./?tab=linux-lab#practice', theme)),
                          children: 'Linux Lab (45 лаб) →',
                        }),
                      ],
                    }),
                  ],
                }),
                jsxs('article', {
                  className: 'ov-qs-card',
                  children: [
                    jsx('span', {
                      className: 'ov-qs-kicker',
                      children: 'Редакционный учебник · 5/5 параграфов',
                    }),
                    jsx('h3', { children: 'NET-05 · IP-адресация (L3)' }),
                    jsx('p', {
                      children:
                        'Полная глава от 8 бит октета и быстрого устного расчёта подсетей до нарезки VLSM, спецдиапазонов IPv4 и IPv6/SLAAC.',
                    }),
                    jsxs('div', {
                      className: 'ov-qs-links',
                      children: [
                        jsx('a', {
                          className: 'ov-qs-action is-accent',
                          href: withThemeParam('./net05-5-1-preview-v2/', theme),
                          children: 'Читать § 5.1 →',
                        }),
                        jsx('a', {
                          className: 'ov-qs-action',
                          href: withThemeParam('./?tab=ip-lab#practice', theme),
                          onClick: (ev) =>
                            handleSpaPracticeClick(ev, withThemeParam('./?tab=ip-lab#practice', theme)),
                          children: 'IP Lab (14 режимов) →',
                        }),
                      ],
                    }),
                  ],
                }),
                jsxs('article', {
                  className: 'ov-qs-card',
                  children: [
                    jsx('span', {
                      className: 'ov-qs-kicker',
                      children: 'Инженерные практикумы · 4 инцидента',
                    }),
                    jsx('h3', { children: 'SNMP, NetFlow, Linux ВМ и Ansible' }),
                    jsx('p', {
                      children:
                        'Разбор реальных телеметрических и системных кейсов: рост FCS-ошибок на порту, перегрузка канала, отказ systemd и доставка конфига.',
                    }),
                    jsxs('div', {
                      className: 'ov-qs-links',
                      children: [
                        jsx('a', {
                          className: 'ov-qs-action is-green',
                          href: withThemeParam('./?tab=practicums#practice', theme),
                          onClick: (ev) =>
                            handleSpaPracticeClick(ev, withThemeParam('./?tab=practicums#practice', theme)),
                          children: 'Открыть практикумы · 4 →',
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),

        // 4. Balanced 3-tier Role Trajectories (zero orphan column gaps, zero ROLE-* codes)
        jsxs('section', {
          className: 'overview-roles',
          'aria-labelledby': 'overview-roles-heading',
          children: [
            jsxs('div', {
              className: 'section-head',
              children: [
                jsxs('div', {
                  children: [
                    jsx('p', {
                      className: 'editorial-kicker',
                      children: 'Выбор персональной траектории',
                    }),
                    jsx('h2', {
                      id: 'overview-roles-heading',
                      className: 'section-title',
                      children: 'Перейти на карту с фокусом на роль',
                    }),
                  ],
                }),
                jsx('button', {
                  type: 'button',
                  className: 'btn-quiet',
                  onClick: () => onOpenMap(),
                  children: 'Смотреть все 21 направление →',
                }),
              ],
            }),

            // Tier 1: Full-width anchor card for the Core Profession
            coreRole
              ? jsxs('button', {
                  type: 'button',
                  className: `ov-core-role ${activeRoleId === coreRole.id ? 'is-active' : ''}`,
                  onClick: () => onOpenMap(coreRole.id),
                  children: [
                    jsxs('div', {
                      className: 'ov-core-role-copy',
                      children: [
                        jsx('span', {
                          className: 'ov-role-meta',
                          children: `${coreGroup ? coreGroup.title : 'Базовая профессия'} · ${pluralDirections(coreRole.criticalNodeIds.length)}`,
                        }),
                        jsx('strong', {
                          className: 'ov-core-role-title',
                          children: coreRole.title,
                        }),
                        jsx('span', {
                          className: 'ov-core-role-desc',
                          children: coreRole.tagline,
                        }),
                      ],
                    }),
                    jsx('span', {
                      className: 'ov-core-role-cta',
                      children: 'Открыть базовый маршрут →',
                    }),
                  ],
                })
              : null,

            // Tier 2: Balanced 2-column split (2 Growth roles vs 2 Specialization roles)
            jsxs('div', {
              className: 'ov-role-split',
              children: [
                growthGroup
                  ? jsxs('div', {
                      className: 'ov-role-cluster',
                      children: [
                        jsxs('div', {
                          className: 'role-group-header',
                          children: [
                            jsx('h3', { children: growthGroup.title }),
                            jsx('p', { children: growthGroup.subtitle }),
                          ],
                        }),
                        jsx('div', {
                          className: 'ov-role-stack',
                          children: growthRoles.map((r) => renderRoleCard(r)),
                        }),
                      ],
                    })
                  : null,
                specGroup
                  ? jsxs('div', {
                      className: 'ov-role-cluster',
                      children: [
                        jsxs('div', {
                          className: 'role-group-header',
                          children: [
                            jsx('h3', { children: specGroup.title }),
                            jsx('p', { children: specGroup.subtitle }),
                          ],
                        }),
                        jsx('div', {
                          className: 'ov-role-stack',
                          children: specRoles.map((r) => renderRoleCard(r)),
                        }),
                      ],
                    })
                  : null,
              ],
            }),

            // Tier 3: Balanced 4-column horizontal row (4 Adjacent IT roles)
            adjacentGroup
              ? jsxs('div', {
                  className: 'ov-role-cluster',
                  children: [
                    jsxs('div', {
                      className: 'role-group-header',
                      children: [
                        jsx('h3', { children: adjacentGroup.title }),
                        jsx('p', { children: adjacentGroup.subtitle }),
                      ],
                    }),
                    jsx('div', {
                      className: 'ov-role-quad',
                      children: adjacentRoles.map((r) => renderRoleCard(r, true)),
                    }),
                  ],
                })
              : null,
          ],
        }),

        // 5. Four connected spaces (truthful product copy)
        jsxs('section', {
          className: 'overview-workflow',
          'aria-labelledby': 'overview-workflow-heading',
          children: [
            jsx('div', {
              className: 'section-head',
              children: jsxs('div', {
                children: [
                  jsx('p', {
                    className: 'editorial-kicker',
                    children: 'Единый учебный цикл с сохранением контекста',
                  }),
                  jsx('h2', {
                    id: 'overview-workflow-heading',
                    className: 'section-title',
                    children: 'Четыре связанных пространства Академии',
                  }),
                ],
              }),
            }),
            jsxs('div', {
              className: 'workflow-grid',
              children: [
                jsxs('button', {
                  type: 'button',
                  className: 'workflow-step',
                  onClick: () => onOpenMap(),
                  children: [
                    jsx('span', { className: 'mono-meta', children: '01 · Ориентация' }),
                    jsx('h3', { children: 'Карта и роли' }),
                    jsx('p', {
                      children:
                        'Выбирайте направление или профессию, включайте сквозные слои безопасности и диагностики и переходите напрямую к открытым стендам и главам.',
                    }),
                  ],
                }),
                jsxs('button', {
                  type: 'button',
                  className: 'workflow-step',
                  onClick: onOpenTextbook,
                  children: [
                    jsx('span', { className: 'mono-meta', children: '02 · Осмысление' }),
                    jsx('h3', { children: 'Редакционный учебник' }),
                    jsx('p', {
                      children:
                        'Оглавление из 21 направления, спокойная колонка чтения с разбором выводов CLI, мини-инцидентами и прямыми переходами в тренажёры.',
                    }),
                  ],
                }),
                jsxs('button', {
                  type: 'button',
                  className: 'workflow-step',
                  onClick: onOpenPractice,
                  children: [
                    jsx('span', { className: 'mono-meta', children: '03 · Действие' }),
                    jsx('h3', { children: 'Инженерная практика' }),
                    jsx('p', {
                      children:
                        'Семь интерактивных лабораторий (Network CLI, Linux Lab, IP, Packet, Builder, Code и Cloud Lab) и четыре практикума по реальным инцидентам.',
                    }),
                  ],
                }),
                jsxs('button', {
                  type: 'button',
                  className: 'workflow-step',
                  onClick: onOpenProgress,
                  children: [
                    jsx('span', { className: 'mono-meta', children: '04 · Подтверждение' }),
                    jsx('h3', { children: 'Личный прогресс' }),
                    jsx('p', {
                      children:
                        'Учёт пройденных сценариев, параграфов и практических квитанций локально в браузере — без вымышленных процентов квалификации.',
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    });
  };
}


// === Stage 3: Real Local Progress Dashboard (#progress) ===
const PROGRESS_EXACT_KEYS = new Set([
  "netops-cli-active-scenario-v1",
  "netops-linux-active-scenario-v1",
  "netops-builder-graph-v1",
  "netops-builder-scenario-v1",
  "netops_iplab_v4_mastery_v2",
  "netops_iplab_v6_mastery_v2",
  "netops_iplab_vlsm_v2",
  "netops_iplab_wildcard_v2",
  "netops_iplab_lpm_v2",
  "netops_practice_progress_v1",
  "netops_51_completed",
  "netops_52_completed",
  "netops_53_completed",
  "netops_54_completed",
  "netops_53_warmup_v2",
  "netops_53_allocation_v1",
  "netops_53_deep_allocation_v1",
  "netops_vm01_checks_v1",
  "netops_ansible01_checks_v1",
]);

const PROGRESS_KEY_PREFIXES = [
  "netops-academy-practice-receipts-v1:",
  "netops-cli-state-v2:",
  "netops-linux-state-v2:",
  "netops_net05_assessment_v1:",
  "netops-textbook-read:",
  "netops-academy-progress-v1:",
  "netops-topology-positions-v1:",
];

const NET05_PARAGRAPHS = [
  {
    num: "1",
    code: "§ 5.1",
    title: "Биты, октет и логика подсетей",
    readKey: "netops_51_completed",
    href: "./net05-5-1-preview-v2/",
  },
  {
    num: "2",
    code: "§ 5.2",
    title: "Расчёт подсети: шаг, хосты и CIDR",
    readKey: "netops_52_completed",
    href: "./net05-5-1-preview-v2/?section=5.2",
  },
  {
    num: "3",
    code: "§ 5.3",
    title: "VLSM и иерархическая адресация",
    readKey: "netops_53_completed",
    href: "./net05-5-1-preview-v2/vlsm.html?section=5.3",
  },
  {
    num: "4",
    code: "§ 5.4",
    title: "Частные и спецдиапазоны IPv4",
    readKey: "netops_54_completed",
    href: "./net05-5-1-preview-v2/special-ipv4.html",
  },
  {
    num: "5",
    code: "§ 5.5",
    title: "IPv6: структура, сжатие и SLAAC",
    readKey: "netops-textbook-read:netops-55",
    href: "./net05-5-1-preview-v2/ipv6.html",
  },
];

function isNetOpsProgressKey(key) {
  if (typeof key !== "string" || !key) return false;
  if (SHARED_THEME_KEYS.includes(key)) return false;
  if (PROGRESS_EXACT_KEYS.has(key)) return true;
  return PROGRESS_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function safeJsonParse(raw) {
  if (!raw || typeof raw !== "string") return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function sumNumericMap(raw) {
  const obj = safeJsonParse(raw);
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return 0;
  return Object.values(obj).reduce((acc, v) => {
    const n = Number(v);
    return acc + (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  }, 0);
}

function countCheckedSteps(raw, total) {
  const obj = safeJsonParse(raw);
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return 0;
  const count = Object.values(obj).filter(Boolean).length;
  return Math.min(total, count);
}

function classifyReceipt(rec) {
  const adapterId = String(rec?.adapter?.id || "").toLowerCase();
  const topoId = String(rec?.topology?.id || "").toLowerCase();
  const scenarioId = String(rec?.scenario?.id || "").toLowerCase();
  if (adapterId.includes("posix") || adapterId.includes("linux") || scenarioId.startsWith("linux-")) {
    return "linux";
  }
  if (topoId.includes("ip-addressing") || adapterId.includes("ip-")) {
    return "ip";
  }
  return "cli";
}

function formatScenarioId(id) {
  if (!id) return "Сценарий";
  return String(id)
    .replace(/^(cisco|eltex|linux|mixed)-/i, (m) => m.toUpperCase())
    .replace(/-/g, " ");
}

function collectLocalProgressSnapshot() {
  const ls = typeof window !== "undefined" ? window.localStorage : null;
  const empty = {
    storageAvailable: false,
    storedKeyCount: 0,
    cli: { completedIds: [], draftIds: [], total: 56 },
    linux: { completedIds: [], draftIds: [], total: 45 },
    ipLab: {
      ipv4: 0,
      ipv6: 0,
      vlsm: 0,
      wildcard: 0,
      lpm: 0,
      linkedSolved: 0,
      linkedCompleted: 0,
      totalSolved: 0,
      receiptIds: [],
    },
    builder: { hasSavedGraph: false },
    net05: {
      paragraphs: NET05_PARAGRAPHS.map((p) => ({ ...p, status: "idle" })),
      completedCount: 0,
      revisitCount: 0,
      total: NET05_PARAGRAPHS.length,
    },
    practicums: {
      vm01Done: 0,
      vm01Total: 4,
      ansible01Done: 0,
      ansible01Total: 4,
      totalStepsDone: 0,
      totalSteps: 8,
    },
    receipts: [],
    totalSignals: 0,
  };

  if (!ls) return empty;

  try {
    const cliDoneSet = new Set();
    const linuxDoneSet = new Set();
    const ipReceiptSet = new Set();
    const cliDraftSet = new Set();
    const linuxDraftSet = new Set();
    const receipts = [];
    let storedKeyCount = 0;

    for (let i = 0; i < ls.length; i += 1) {
      const key = ls.key(i);
      if (!key) continue;
      if (isNetOpsProgressKey(key)) storedKeyCount += 1;

      if (key.startsWith("netops-academy-practice-receipts-v1:r:")) {
        const rec = safeJsonParse(ls.getItem(key));
        if (rec && rec.kind === "practice-receipt" && rec.outcome === "passed") {
          const kind = classifyReceipt(rec);
          const scenarioId = String(rec?.scenario?.id || rec?.practice?.id || key);
          const goalCount = Array.isArray(rec.goalIds) ? rec.goalIds.length : 0;
          if (kind === "linux") linuxDoneSet.add(scenarioId);
          else if (kind === "ip") ipReceiptSet.add(scenarioId);
          else cliDoneSet.add(scenarioId);
          receipts.push({
            key,
            kind,
            scenarioId,
            adapterId: String(rec?.adapter?.id || ""),
            goalCount,
          });
        }
      } else if (key.startsWith("netops-cli-state-v2:")) {
        const sid = key.slice("netops-cli-state-v2:".length);
        if (sid) cliDraftSet.add(sid);
      } else if (key.startsWith("netops-linux-state-v2:")) {
        const sid = key.slice("netops-linux-state-v2:".length);
        if (sid) linuxDraftSet.add(sid);
      }
    }

    const ipv4 = sumNumericMap(ls.getItem("netops_iplab_v4_mastery_v2"));
    const ipv6 = sumNumericMap(ls.getItem("netops_iplab_v6_mastery_v2"));
    const vlsm = sumNumericMap(ls.getItem("netops_iplab_vlsm_v2"));
    const wildcard = sumNumericMap(ls.getItem("netops_iplab_wildcard_v2"));
    const lpmRaw = Number(ls.getItem("netops_iplab_lpm_v2"));
    const lpm = Number.isFinite(lpmRaw) && lpmRaw > 0 ? Math.floor(lpmRaw) : 0;

    let linkedSolved = 0;
    let linkedCompleted = 0;
    const practiceMap = safeJsonParse(ls.getItem("netops_practice_progress_v1"));
    if (practiceMap && typeof practiceMap === "object" && !Array.isArray(practiceMap)) {
      for (const entry of Object.values(practiceMap)) {
        if (!entry || typeof entry !== "object") continue;
        const solved = Number(entry.solved);
        if (Number.isFinite(solved) && solved > 0) linkedSolved += Math.floor(solved);
        if (entry.completed) linkedCompleted += 1;
      }
    }

    const ipTotalSolved = ipv4 + ipv6 + vlsm + wildcard + lpm + linkedSolved;

    const builderGraph = safeJsonParse(ls.getItem("netops-builder-graph-v1"));
    const hasSavedGraph = !!(
      builderGraph &&
      typeof builderGraph === "object" &&
      ((Array.isArray(builderGraph.nodes) && builderGraph.nodes.length > 0) ||
        (Array.isArray(builderGraph.devices) && builderGraph.devices.length > 0))
    );

    let net05Completed = 0;
    let net05Revisit = 0;
    const paragraphs = NET05_PARAGRAPHS.map((p) => {
      const readVal = ls.getItem(p.readKey);
      const isRead = readVal === "1" || readVal === "true";
      const assess = safeJsonParse(ls.getItem("netops_net05_assessment_v1:" + p.num));
      const choice = assess && typeof assess === "object" ? assess.choice : null;
      let status = "idle";
      if (choice === "revisit") {
        status = "revisit";
        net05Revisit += 1;
      } else if (choice === "understood" || isRead) {
        status = "done";
        net05Completed += 1;
      }
      return { ...p, status };
    });

    const vm01Done = countCheckedSteps(ls.getItem("netops_vm01_checks_v1"), 4);
    const ansible01Done = countCheckedSteps(ls.getItem("netops_ansible01_checks_v1"), 4);
    const totalStepsDone = vm01Done + ansible01Done;

    const cliDraftOnly = [...cliDraftSet].filter((id) => !cliDoneSet.has(id));
    const linuxDraftOnly = [...linuxDraftSet].filter((id) => !linuxDoneSet.has(id));

    const totalSignals =
      cliDoneSet.size +
      linuxDoneSet.size +
      cliDraftOnly.length +
      linuxDraftOnly.length +
      ipTotalSolved +
      ipReceiptSet.size +
      (hasSavedGraph ? 1 : 0) +
      net05Completed +
      net05Revisit +
      totalStepsDone;

    return {
      storageAvailable: true,
      storedKeyCount,
      cli: {
        completedIds: [...cliDoneSet],
        draftIds: cliDraftOnly,
        total: 56,
      },
      linux: {
        completedIds: [...linuxDoneSet],
        draftIds: linuxDraftOnly,
        total: 45,
      },
      ipLab: {
        ipv4,
        ipv6,
        vlsm,
        wildcard,
        lpm,
        linkedSolved,
        linkedCompleted,
        totalSolved: ipTotalSolved,
        receiptIds: [...ipReceiptSet],
      },
      builder: { hasSavedGraph },
      net05: {
        paragraphs,
        completedCount: net05Completed,
        revisitCount: net05Revisit,
        total: NET05_PARAGRAPHS.length,
      },
      practicums: {
        vm01Done,
        vm01Total: 4,
        ansible01Done,
        ansible01Total: 4,
        totalStepsDone,
        totalSteps: 8,
      },
      receipts,
      totalSignals,
    };
  } catch {
    return empty;
  }
}

function exportLocalProgressEntries() {
  const entries = {};
  for (let i = 0; i < window.localStorage.length; i += 1) {
    const key = window.localStorage.key(i);
    if (!key || !isNetOpsProgressKey(key)) continue;
    const val = window.localStorage.getItem(key);
    if (val !== null) entries[key] = val;
  }
  return entries;
}

function clearLocalProgressEntries() {
  const toDelete = [];
  for (let i = 0; i < window.localStorage.length; i += 1) {
    const key = window.localStorage.key(i);
    if (key && isNetOpsProgressKey(key)) toDelete.push(key);
  }
  for (const key of toDelete) {
    window.localStorage.removeItem(key);
  }
  return toDelete.length;
}

export function createProgressPage(F, l) {
  return function ProgressPage({ onOpenPractice, onOpenTextbook, onOpenMap }) {
    const [snapshot, setSnapshot] = l.useState(() => collectLocalProgressSnapshot());
    const [notice, setNotice] = l.useState(null);
    const [confirmReset, setConfirmReset] = l.useState(false);
    const [showAllReceipts, setShowAllReceipts] = l.useState(false);
    const fileInputRef = l.useRef(null);

    const refresh = l.useCallback(() => {
      setSnapshot(collectLocalProgressSnapshot());
    }, []);

    l.useEffect(() => {
      const onSync = () => refresh();
      window.addEventListener("storage", onSync);
      window.addEventListener("focus", onSync);
      return () => {
        window.removeEventListener("storage", onSync);
        window.removeEventListener("focus", onSync);
      };
    }, [refresh]);

    const theme = readSharedThemeIsDark() ? "dark" : "light";

    const handleExport = () => {
      try {
        const entries = exportLocalProgressEntries();
        const keyCount = Object.keys(entries).length;
        const payload = {
          schema: 1,
          app: "netops-academy",
          exportedAt: new Date().toISOString(),
          keyCount,
          entries,
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], {
          type: "application/json;charset=utf-8",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const dateTag = new Date().toISOString().slice(0, 10);
        a.href = url;
        a.download = "netops-academy-progress-" + dateTag + ".json";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setConfirmReset(false);
        setNotice({
          tone: "ok",
          text:
            keyCount > 0
              ? "Резервная копия выгружена (" + keyCount + " записей локального прогресса)."
              : "Файл выгружен (локальных записей прогресса пока нет).",
        });
      } catch {
        setNotice({
          tone: "error",
          text: "Не удалось сформировать JSON-файл в этом браузере.",
        });
      }
    };

    const handleImportFile = (event) => {
      const file = event.target?.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ""));
          if (
            !parsed ||
            typeof parsed !== "object" ||
            parsed.app !== "netops-academy" ||
            !parsed.entries ||
            typeof parsed.entries !== "object" ||
            Array.isArray(parsed.entries)
          ) {
            setNotice({
              tone: "error",
              text: "Файл не распознан как резервная копия прогресса NetOps Academy.",
            });
            return;
          }
          let restored = 0;
          for (const [k, v] of Object.entries(parsed.entries)) {
            if (!isNetOpsProgressKey(k) || typeof v !== "string") continue;
            window.localStorage.setItem(k, v);
            restored += 1;
          }
          refresh();
          setConfirmReset(false);
          setNotice({
            tone: "ok",
            text:
              restored > 0
                ? "Импорт выполнен: восстановлено записей — " + restored + "."
                : "Файл прочитан, но подходящих записей прогресса внутри не найдено.",
          });
        } catch {
          setNotice({
            tone: "error",
            text: "Ошибка чтения JSON: проверьте целостность файла.",
          });
        } finally {
          if (fileInputRef.current) fileInputRef.current.value = "";
        }
      };
      reader.readAsText(file);
    };

    const handleConfirmReset = () => {
      try {
        const removed = clearLocalProgressEntries();
        refresh();
        setConfirmReset(false);
        setNotice({
          tone: "ok",
          text:
            removed > 0
              ? "Локальный прогресс очищен (удалено записей: " + removed + "). Тема оформления сохранена."
              : "Локальных записей прогресса уже нет.",
        });
      } catch {
        setNotice({
          tone: "error",
          text: "Не удалось очистить localStorage.",
        });
      }
    };

    const totalScenariosDone = snapshot.cli.completedIds.length + snapshot.linux.completedIds.length;
    const totalScenariosMax = snapshot.cli.total + snapshot.linux.total;
    const totalDrafts = snapshot.cli.draftIds.length + snapshot.linux.draftIds.length;
    const cliPct = Math.round((snapshot.cli.completedIds.length / snapshot.cli.total) * 100);
    const linuxPct = Math.round((snapshot.linux.completedIds.length / snapshot.linux.total) * 100);
    const vmPct = Math.round((snapshot.practicums.vm01Done / snapshot.practicums.vm01Total) * 100);
    const ansPct = Math.round(
      (snapshot.practicums.ansible01Done / snapshot.practicums.ansible01Total) * 100
    );

    const visibleReceipts = showAllReceipts
      ? snapshot.receipts
      : snapshot.receipts.slice(0, 6);

    return (0, F.jsxs)("div", {
      className: "page-progress pg-page",
      children: [
        // Header + local backup actions
        (0, F.jsxs)("section", {
          className: "pg-header",
          children: [
            (0, F.jsxs)("div", {
              className: "pg-header-copy",
              children: [
                (0, F.jsx)("p", {
                  className: "kicker",
                  children: "Личный прогресс · Локальное хранение в браузере",
                }),
                (0, F.jsx)("h1", {
                  className: "pg-title",
                  children: "Инженерный журнал прогресса",
                }),
                (0, F.jsx)("p", {
                  className: "pg-lead",
                  children:
                    "Здесь собираются реальные отметки из этого браузера: пройденные сценарии Network CLI и Linux Lab, решённые задачи IP Lab, статус параграфов NET-05 и шаги инженерных практикумов. Данные не отправляются на сервер и доступны для переноса через JSON.",
                }),
              ],
            }),
            (0, F.jsxs)("div", {
              className: "pg-actions",
              children: [
                (0, F.jsx)("button", {
                  type: "button",
                  className: "btn-secondary pg-action-btn",
                  onClick: handleExport,
                  children: "Экспорт JSON",
                }),
                (0, F.jsx)("button", {
                  type: "button",
                  className: "btn-secondary pg-action-btn",
                  onClick: () => fileInputRef.current?.click(),
                  children: "Импорт JSON",
                }),
                (0, F.jsx)("input", {
                  ref: fileInputRef,
                  type: "file",
                  accept: "application/json,.json",
                  className: "pg-hidden-input",
                  "aria-label": "Импортировать файл прогресса JSON",
                  onChange: handleImportFile,
                }),
                (0, F.jsx)("button", {
                  type: "button",
                  className: "btn-secondary pg-action-btn pg-action-danger",
                  disabled: snapshot.storedKeyCount === 0,
                  onClick: () => {
                    setNotice(null);
                    setConfirmReset((v) => !v);
                  },
                  children: "Сбросить",
                }),
              ],
            }),
          ],
        }),

        // Inline reset confirmation (no window.confirm)
        confirmReset &&
          (0, F.jsxs)("div", {
            className: "pg-confirm-bar",
            role: "alert",
            children: [
              (0, F.jsxs)("span", {
                className: "pg-confirm-text",
                children: [
                  "Удалить все локальные записи прогресса в этом браузере (",
                  snapshot.storedKeyCount,
                  ")? Выбор темы оформления сохранится.",
                ],
              }),
              (0, F.jsxs)("div", {
                className: "pg-confirm-actions",
                children: [
                  (0, F.jsx)("button", {
                    type: "button",
                    className: "pg-btn-danger-solid",
                    onClick: handleConfirmReset,
                    children: "Подтвердить сброс",
                  }),
                  (0, F.jsx)("button", {
                    type: "button",
                    className: "btn-secondary pg-action-btn",
                    onClick: () => setConfirmReset(false),
                    children: "Отмена",
                  }),
                ],
              }),
            ],
          }),

        // Status notice banner
        notice &&
          (0, F.jsxs)("div", {
            className: "pg-notice " + (notice.tone === "error" ? "is-error" : "is-ok"),
            role: "status",
            children: [
              (0, F.jsx)("span", { children: notice.text }),
              (0, F.jsx)("button", {
                type: "button",
                className: "pg-notice-close",
                "aria-label": "Скрыть уведомление",
                onClick: () => setNotice(null),
                children: "×",
              }),
            ],
          }),

        // 4-Column KPI Strip (exact architectural hairline rhythm of Overview)
        (0, F.jsxs)("section", {
          className: "metrics-band pg-metrics",
          "aria-label": "Сводка локального прогресса",
          children: [
            (0, F.jsxs)("article", {
              className: "metric-cell",
              children: [
                (0, F.jsxs)("span", {
                  className: "metric-value",
                  children: [totalScenariosDone, " / ", totalScenariosMax],
                }),
                (0, F.jsx)("h2", { children: "Сценарии CLI и Linux" }),
                (0, F.jsx)("p", {
                  children:
                    "Network CLI: " +
                    snapshot.cli.completedIds.length +
                    "/" +
                    snapshot.cli.total +
                    " · Linux Lab: " +
                    snapshot.linux.completedIds.length +
                    "/" +
                    snapshot.linux.total +
                    (totalDrafts > 0 ? " · в работе: " + totalDrafts : ""),
                }),
              ],
            }),
            (0, F.jsxs)("article", {
              className: "metric-cell",
              children: [
                (0, F.jsx)("span", {
                  className: "metric-value",
                  children: String(snapshot.ipLab.totalSolved),
                }),
                (0, F.jsx)("h2", { children: "Решено задач IP Lab" }),
                (0, F.jsx)("p", {
                  children:
                    "IPv4, IPv6, VLSM, Wildcard, LPM и связанные тренажёры из главы NET-05.",
                }),
              ],
            }),
            (0, F.jsxs)("article", {
              className: "metric-cell",
              children: [
                (0, F.jsxs)("span", {
                  className: "metric-value",
                  children: [snapshot.net05.completedCount, " / ", snapshot.net05.total],
                }),
                (0, F.jsx)("h2", { children: "Параграфы NET-05" }),
                (0, F.jsx)("p", {
                  children:
                    snapshot.net05.revisitCount > 0
                      ? "Отмечено «повторить»: " + snapshot.net05.revisitCount + " из 5 параграфов главы."
                      : "Самооценка и прочтение параграфов § 5.1–5.5 редакционного учебника.",
                }),
              ],
            }),
            (0, F.jsxs)("article", {
              className: "metric-cell",
              children: [
                (0, F.jsxs)("span", {
                  className: "metric-value",
                  children: [
                    snapshot.practicums.totalStepsDone,
                    " / ",
                    snapshot.practicums.totalSteps,
                  ],
                }),
                (0, F.jsx)("h2", { children: "Шаги практикумов" }),
                (0, F.jsx)("p", {
                  children:
                    "Linux BM (VM-01): " +
                    snapshot.practicums.vm01Done +
                    "/4 · Ansible (ANS-01): " +
                    snapshot.practicums.ansible01Done +
                    "/4.",
                }),
              ],
            }),
          ],
        }),

        // Calm empty-state guidance strip when no activity has been recorded yet
        snapshot.totalSignals === 0 &&
          (0, F.jsxs)("section", {
            className: "pg-empty-strip",
            children: [
              (0, F.jsxs)("div", {
                className: "pg-empty-copy",
                children: [
                  (0, F.jsx)("span", {
                    className: "mono-meta",
                    children: "Начало работы · Чистый профиль браузера",
                  }),
                  (0, F.jsx)("h2", {
                    children: "В этом браузере пока нет сохранённых отметок",
                  }),
                  (0, F.jsx)("p", {
                    children:
                      "Как только вы завершите сценарий в Network CLI или Linux Lab, решите задачу в IP Lab, отметите параграф в NET-05 или пройдёте шаги практикума, результаты появятся здесь автоматически.",
                  }),
                ],
              }),
              (0, F.jsxs)("div", {
                className: "pg-empty-links",
                children: [
                  (0, F.jsx)("a", {
                    className: "btn-primary",
                    href: "./?tab=network-cli#practice",
                    onClick: (ev) => handleSpaPracticeClick(ev, "./?tab=network-cli#practice"),
                    children: "Открыть Network CLI →",
                  }),
                  (0, F.jsx)("a", {
                    className: "btn-secondary",
                    href: "./?tab=linux-lab#practice",
                    onClick: (ev) => handleSpaPracticeClick(ev, "./?tab=linux-lab#practice"),
                    children: "Linux Lab →",
                  }),
                  (0, F.jsx)("a", {
                    className: "ov-hero-link",
                    href: withThemeParam("./net05-5-1-preview-v2/", theme),
                    children: "Читать NET-05 § 5.1 →",
                  }),
                ],
              }),
            ],
          }),

        // Main 2-column engineering breakdown
        (0, F.jsxs)("section", {
          className: "pg-grid",
          children: [
            // LEFT COLUMN: NetOps Studio Interactive Labs
            (0, F.jsxs)("div", {
              className: "pg-col",
              children: [
                (0, F.jsxs)("div", {
                  className: "pg-section-head",
                  children: [
                    (0, F.jsx)("p", {
                      className: "kicker",
                      children: "NetOps Studio · Интерактивные тренажёры",
                    }),
                    (0, F.jsx)("h2", { children: "Лаборатории и тренажёры" }),
                  ],
                }),

                // Card 1: Network CLI
                (0, F.jsxs)("article", {
                  className: "pg-card",
                  children: [
                    (0, F.jsxs)("div", {
                      className: "pg-card-top",
                      children: [
                        (0, F.jsxs)("div", {
                          children: [
                            (0, F.jsx)("span", {
                              className: "mono-meta",
                              children: "Cisco IOS · 7 Eltex MES · 3 смешанных",
                            }),
                            (0, F.jsx)("h3", { children: "Network CLI" }),
                          ],
                        }),
                        (0, F.jsxs)("span", {
                          className: "pg-counter",
                          children: [snapshot.cli.completedIds.length, " / ", snapshot.cli.total],
                        }),
                      ],
                    }),
                    (0, F.jsx)("div", {
                      className: "pg-bar",
                      children: (0, F.jsx)("div", {
                        className: "pg-bar-fill",
                        style: { width: cliPct + "%" },
                      }),
                    }),
                    (0, F.jsxs)("div", {
                      className: "pg-card-foot",
                      children: [
                        (0, F.jsx)("span", {
                          className: "pg-meta-note",
                          children:
                            snapshot.cli.draftIds.length > 0
                              ? "Сохранённых черновиков в работе: " + snapshot.cli.draftIds.length
                              : snapshot.cli.completedIds.length > 0
                              ? "Локальные квитанции записаны в браузере"
                              : "Сценарии пока не пройдены",
                        }),
                        (0, F.jsx)("a", {
                          className: "pg-link",
                          href: "./?tab=network-cli#practice",
                          onClick: (ev) =>
                            handleSpaPracticeClick(ev, "./?tab=network-cli#practice"),
                          children: "Перейти в Network CLI →",
                        }),
                      ],
                    }),
                  ],
                }),

                // Card 2: Linux Lab
                (0, F.jsxs)("article", {
                  className: "pg-card",
                  children: [
                    (0, F.jsxs)("div", {
                      className: "pg-card-top",
                      children: [
                        (0, F.jsxs)("div", {
                          children: [
                            (0, F.jsx)("span", {
                              className: "mono-meta",
                              children: "10 треков · systemd · iptables · маршрутизация",
                            }),
                            (0, F.jsx)("h3", { children: "Linux Lab" }),
                          ],
                        }),
                        (0, F.jsxs)("span", {
                          className: "pg-counter",
                          children: [
                            snapshot.linux.completedIds.length,
                            " / ",
                            snapshot.linux.total,
                          ],
                        }),
                      ],
                    }),
                    (0, F.jsx)("div", {
                      className: "pg-bar",
                      children: (0, F.jsx)("div", {
                        className: "pg-bar-fill pg-bar-emerald",
                        style: { width: linuxPct + "%" },
                      }),
                    }),
                    (0, F.jsxs)("div", {
                      className: "pg-card-foot",
                      children: [
                        (0, F.jsx)("span", {
                          className: "pg-meta-note",
                          children:
                            snapshot.linux.draftIds.length > 0
                              ? "Сохранённых черновиков в работе: " + snapshot.linux.draftIds.length
                              : snapshot.linux.completedIds.length > 0
                              ? "Квитанции POSIX-симулятора подтверждены"
                              : "Сценарии пока не пройдены",
                        }),
                        (0, F.jsx)("a", {
                          className: "pg-link pg-link-emerald",
                          href: "./?tab=linux-lab#practice",
                          onClick: (ev) => handleSpaPracticeClick(ev, "./?tab=linux-lab#practice"),
                          children: "Перейти в Linux Lab →",
                        }),
                      ],
                    }),
                  ],
                }),

                // Card 3: IP Lab Breakdown
                (0, F.jsxs)("article", {
                  className: "pg-card",
                  children: [
                    (0, F.jsxs)("div", {
                      className: "pg-card-top",
                      children: [
                        (0, F.jsxs)("div", {
                          children: [
                            (0, F.jsx)("span", {
                              className: "mono-meta",
                              children: "14 режимов адресации и маршрутизации",
                            }),
                            (0, F.jsx)("h3", { children: "IP Lab" }),
                          ],
                        }),
                        (0, F.jsxs)("span", {
                          className: "pg-counter",
                          children: [snapshot.ipLab.totalSolved, " задач"],
                        }),
                      ],
                    }),
                    (0, F.jsxs)("div", {
                      className: "pg-ip-grid",
                      children: [
                        (0, F.jsxs)("div", {
                          className: "pg-ip-cell",
                          children: [
                            (0, F.jsx)("span", { className: "pg-ip-label", children: "IPv4" }),
                            (0, F.jsx)("strong", { children: String(snapshot.ipLab.ipv4) }),
                          ],
                        }),
                        (0, F.jsxs)("div", {
                          className: "pg-ip-cell",
                          children: [
                            (0, F.jsx)("span", { className: "pg-ip-label", children: "VLSM" }),
                            (0, F.jsx)("strong", { children: String(snapshot.ipLab.vlsm) }),
                          ],
                        }),
                        (0, F.jsxs)("div", {
                          className: "pg-ip-cell",
                          children: [
                            (0, F.jsx)("span", { className: "pg-ip-label", children: "Wildcard" }),
                            (0, F.jsx)("strong", { children: String(snapshot.ipLab.wildcard) }),
                          ],
                        }),
                        (0, F.jsxs)("div", {
                          className: "pg-ip-cell",
                          children: [
                            (0, F.jsx)("span", { className: "pg-ip-label", children: "LPM" }),
                            (0, F.jsx)("strong", { children: String(snapshot.ipLab.lpm) }),
                          ],
                        }),
                        (0, F.jsxs)("div", {
                          className: "pg-ip-cell",
                          children: [
                            (0, F.jsx)("span", { className: "pg-ip-label", children: "IPv6" }),
                            (0, F.jsx)("strong", { children: String(snapshot.ipLab.ipv6) }),
                          ],
                        }),
                      ],
                    }),
                    (0, F.jsxs)("div", {
                      className: "pg-card-foot",
                      children: [
                        (0, F.jsx)("span", {
                          className: "pg-meta-note",
                          children:
                            snapshot.ipLab.linkedSolved > 0
                              ? "Связанные задания NET-05: решено " +
                                snapshot.ipLab.linkedSolved +
                                (snapshot.ipLab.linkedCompleted > 0
                                  ? " (закрыто серий: " + snapshot.ipLab.linkedCompleted + ")"
                                  : "")
                              : "Счётчики обновляются по мере решения задач",
                        }),
                        (0, F.jsx)("a", {
                          className: "pg-link",
                          href: "./?tab=ip-lab#practice",
                          onClick: (ev) => handleSpaPracticeClick(ev, "./?tab=ip-lab#practice"),
                          children: "Открыть IP Lab →",
                        }),
                      ],
                    }),
                  ],
                }),

                // Card 4: Builder Lab + Other Studio labs
                (0, F.jsxs)("article", {
                  className: "pg-card pg-card-compact",
                  children: [
                    (0, F.jsxs)("div", {
                      className: "pg-card-top",
                      children: [
                        (0, F.jsxs)("div", {
                          children: [
                            (0, F.jsx)("span", {
                              className: "mono-meta",
                              children: "Конструктор топологий и сессионные стенды",
                            }),
                            (0, F.jsx)("h3", { children: "Builder, Packet, Code и Cloud Lab" }),
                          ],
                        }),
                        (0, F.jsx)("span", {
                          className:
                            "pg-status-text " +
                            (snapshot.builder.hasSavedGraph ? "is-done" : "is-idle"),
                          children: snapshot.builder.hasSavedGraph
                            ? "Схема сохранена"
                            : "Сессионные",
                        }),
                      ],
                    }),
                    (0, F.jsxs)("div", {
                      className: "pg-card-foot",
                      children: [
                        (0, F.jsx)("span", {
                          className: "pg-meta-note",
                          children: snapshot.builder.hasSavedGraph
                            ? "В Builder Lab есть локально сохранённый граф топологии."
                            : "Packet, Code и Cloud Lab работают в рамках текущей сессии.",
                        }),
                        (0, F.jsx)("button", {
                          type: "button",
                          className: "pg-link-btn",
                          onClick: () => onOpenPractice && onOpenPractice(),
                          children: "Открыть NetOps Studio →",
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),

            // RIGHT COLUMN: Textbook NET-05 & Engineering Practicums
            (0, F.jsxs)("div", {
              className: "pg-col",
              children: [
                // NET-05 Textbook
                (0, F.jsxs)("div", {
                  className: "pg-section-head",
                  children: [
                    (0, F.jsx)("p", {
                      className: "kicker",
                      children: "Редакционный учебник · Глава NET-05",
                    }),
                    (0, F.jsx)("h2", { children: "IP-адресация (§ 5.1–5.5)" }),
                  ],
                }),

                (0, F.jsxs)("article", {
                  className: "pg-card",
                  children: [
                    (0, F.jsx)("div", {
                      className: "pg-list",
                      children: snapshot.net05.paragraphs.map((p) =>
                        (0, F.jsxs)(
                          "a",
                          {
                            className: "pg-list-row",
                            href: withThemeParam(p.href, theme),
                            children: [
                              (0, F.jsxs)("div", {
                                className: "pg-row-main",
                                children: [
                                  (0, F.jsx)("span", {
                                    className: "pg-row-code",
                                    children: p.code,
                                  }),
                                  (0, F.jsx)("span", {
                                    className: "pg-row-title",
                                    children: p.title,
                                  }),
                                ],
                              }),
                              (0, F.jsx)("span", {
                                className:
                                  "pg-status-text " +
                                  (p.status === "done"
                                    ? "is-done"
                                    : p.status === "revisit"
                                    ? "is-revisit"
                                    : "is-idle"),
                                children:
                                  p.status === "done"
                                    ? "Пройден"
                                    : p.status === "revisit"
                                    ? "Повторить"
                                    : "Открыть →",
                              }),
                            ],
                          },
                          p.num
                        )
                      ),
                    }),
                    (0, F.jsxs)("div", {
                      className: "pg-card-foot",
                      children: [
                        (0, F.jsx)("span", {
                          className: "pg-meta-note",
                          children:
                            "Отметьте статус в конце любого параграфа учебника — он сразу отразится здесь.",
                        }),
                        (0, F.jsx)("button", {
                          type: "button",
                          className: "pg-link-btn",
                          onClick: () => onOpenTextbook && onOpenTextbook(),
                          children: "Оглавление учебника →",
                        }),
                      ],
                    }),
                  ],
                }),

                // Engineering Practicums
                (0, F.jsxs)("div", {
                  className: "pg-section-head pg-section-head-spaced",
                  children: [
                    (0, F.jsx)("p", {
                      className: "kicker",
                      children: "Прикладные разборы инцидентов",
                    }),
                    (0, F.jsx)("h2", { children: "Инженерные практикумы (4)" }),
                  ],
                }),

                (0, F.jsxs)("article", {
                  className: "pg-card",
                  children: [
                    (0, F.jsxs)("div", {
                      className: "pg-prac-list",
                      children: [
                        // VM-01
                        (0, F.jsxs)("div", {
                          className: "pg-prac-item",
                          children: [
                            (0, F.jsxs)("div", {
                              className: "pg-prac-top",
                              children: [
                                (0, F.jsxs)("div", {
                                  children: [
                                    (0, F.jsx)("span", {
                                      className: "mono-meta",
                                      children: "SYS-01 · Виртуальная машина",
                                    }),
                                    (0, F.jsx)("h3", {
                                      children: "VM-01 · Первый инцидент Linux (systemd)",
                                    }),
                                  ],
                                }),
                                (0, F.jsxs)("span", {
                                  className: "pg-counter",
                                  children: [
                                    snapshot.practicums.vm01Done,
                                    " / ",
                                    snapshot.practicums.vm01Total,
                                  ],
                                }),
                              ],
                            }),
                            (0, F.jsx)("div", {
                              className: "pg-bar pg-bar-thin",
                              children: (0, F.jsx)("div", {
                                className: "pg-bar-fill pg-bar-emerald",
                                style: { width: vmPct + "%" },
                              }),
                            }),
                            (0, F.jsx)("a", {
                              className: "pg-link",
                              href: withThemeParam("./vm-labs/01-systemd/", theme),
                              children: "Открыть практикум VM-01 →",
                            }),
                          ],
                        }),

                        // ANS-01
                        (0, F.jsxs)("div", {
                          className: "pg-prac-item",
                          children: [
                            (0, F.jsxs)("div", {
                              className: "pg-prac-top",
                              children: [
                                (0, F.jsxs)("div", {
                                  children: [
                                    (0, F.jsx)("span", {
                                      className: "mono-meta",
                                      children: "AUT-01 · Автоматизация",
                                    }),
                                    (0, F.jsx)("h3", {
                                      children: "ANS-01 · Ansible: два узла, один конфиг",
                                    }),
                                  ],
                                }),
                                (0, F.jsxs)("span", {
                                  className: "pg-counter",
                                  children: [
                                    snapshot.practicums.ansible01Done,
                                    " / ",
                                    snapshot.practicums.ansible01Total,
                                  ],
                                }),
                              ],
                            }),
                            (0, F.jsx)("div", {
                              className: "pg-bar pg-bar-thin",
                              children: (0, F.jsx)("div", {
                                className: "pg-bar-fill pg-bar-emerald",
                                style: { width: ansPct + "%" },
                              }),
                            }),
                            (0, F.jsx)("a", {
                              className: "pg-link",
                              href: withThemeParam("./automation-labs/01-ansible/", theme),
                              children: "Открыть практикум ANS-01 →",
                            }),
                          ],
                        }),

                        // SNMP-01 & FLOW-01 (session-based telemetry labs)
                        (0, F.jsxs)("div", {
                          className: "pg-prac-row-pair",
                          children: [
                            (0, F.jsxs)("a", {
                              className: "pg-prac-mini",
                              href: withThemeParam("./telemetry-pilot/snmp-01/", theme),
                              children: [
                                (0, F.jsx)("span", {
                                  className: "mono-meta",
                                  children: "OPS-X · Сессионный разбор",
                                }),
                                (0, F.jsx)("strong", { children: "SNMP 01 · Ошибки порта" }),
                                (0, F.jsx)("span", { className: "pg-link", children: "Открыть →" }),
                              ],
                            }),
                            (0, F.jsxs)("a", {
                              className: "pg-prac-mini",
                              href: withThemeParam("./telemetry-pilot/flow-01/", theme),
                              children: [
                                (0, F.jsx)("span", {
                                  className: "mono-meta",
                                  children: "OPS-X · Сессионный разбор",
                                }),
                                (0, F.jsx)("strong", { children: "NetFlow 01 · Поток и канал" }),
                                (0, F.jsx)("span", { className: "pg-link", children: "Открыть →" }),
                              ],
                            }),
                          ],
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),

        // Local Practice Receipts Ledger (only when receipts exist)
        snapshot.receipts.length > 0 &&
          (0, F.jsxs)("section", {
            className: "pg-receipts",
            children: [
              (0, F.jsxs)("div", {
                className: "pg-receipts-head",
                children: [
                  (0, F.jsxs)("div", {
                    children: [
                      (0, F.jsx)("p", {
                        className: "kicker",
                        children: "Подтверждённые локальные квитанции",
                      }),
                      (0, F.jsxs)("h2", {
                        children: ["Пройденные сценарии (", snapshot.receipts.length, ")"],
                      }),
                    ],
                  }),
                  snapshot.receipts.length > 6 &&
                    (0, F.jsx)("button", {
                      type: "button",
                      className: "pg-link-btn",
                      onClick: () => setShowAllReceipts((v) => !v),
                      children: showAllReceipts
                        ? "Свернуть список"
                        : "Показать все (" + snapshot.receipts.length + ")",
                    }),
                ],
              }),
              (0, F.jsx)("div", {
                className: "pg-receipt-list",
                children: visibleReceipts.map((r) => {
                  const labLabel =
                    r.kind === "linux"
                      ? "Linux Lab"
                      : r.kind === "ip"
                      ? "IP Lab"
                      : "Network CLI";
                  const tabHref =
                    r.kind === "linux"
                      ? "./?tab=linux-lab#practice"
                      : r.kind === "ip"
                      ? "./?tab=ip-lab#practice"
                      : "./?tab=network-cli#practice";
                  return (0, F.jsxs)(
                    "div",
                    {
                      className: "pg-receipt-row",
                      children: [
                        (0, F.jsxs)("div", {
                          className: "pg-receipt-main",
                          children: [
                            (0, F.jsx)("span", {
                              className: "pg-receipt-lab",
                              children: labLabel,
                            }),
                            (0, F.jsx)("span", {
                              className: "pg-receipt-id",
                              children: formatScenarioId(r.scenarioId),
                            }),
                          ],
                        }),
                        (0, F.jsxs)("div", {
                          className: "pg-receipt-right",
                          children: [
                            r.goalCount > 0 &&
                              (0, F.jsxs)("span", {
                                className: "pg-meta-note",
                                children: ["Целей: ", r.goalCount],
                              }),
                            (0, F.jsx)("a", {
                              className: "pg-link",
                              href: tabHref,
                              onClick: (ev) => handleSpaPracticeClick(ev, tabHref),
                              children: "Открыть →",
                            }),
                          ],
                        }),
                      ],
                    },
                    r.key
                  );
                }),
              }),
            ],
          }),

        // Quiet footer orientation link back to Competency Map
        (0, F.jsxs)("section", {
          className: "pg-bottom-strip",
          children: [
            (0, F.jsx)("span", {
              className: "pg-meta-note",
              children:
                "Нужно выбрать следующее направление по профессии? Перейдите на карту из 21 дисциплины.",
            }),
            (0, F.jsx)("button", {
              type: "button",
              className: "pg-link-btn",
              onClick: () => onOpenMap && onOpenMap(),
              children: "Открыть карту компетенций →",
            }),
          ],
        }),
      ],
    });
  };
}
