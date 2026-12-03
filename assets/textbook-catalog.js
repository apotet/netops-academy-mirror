// NetOps Academy — Общее оглавление раздела «Учебник» (#textbook)
// 1-to-1 structural match with Competency Map (#map): 21 directions (19 in 4 stages + 2 crosscutting).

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
          'L2 vs L3, ping, traceroute, ip neigh и встроенный параграф первого входа в CLI: режимы > / # / (config)#, running vs startup, wr, уровни привилегий 0–15, secret vs password, service password-encryption, SSH v2 и соответствие Cisco IOS ↔ Eltex MES.',
        topics: [
          'L2 против L3: границы локального сегмента, ping, traceroute и таблица соседей ip neigh',
          'Первый вход в CLI: режимы > / # / (config)#, running-config vs startup-config и wr',
          'Уровни привилегий 0–15, enable secret vs password, service password-encryption, SSH v2 и Cisco IOS ↔ Eltex MES',
        ],
        practiceLinks: [
          {
            label: 'Network CLI · Трек 1',
            href: './?tab=network-cli#practice',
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
          'Витая пара, одномод и многомод (SM/MM), трансиверы SFP/QSFP, бюджет PoE (802.3af/at/bt), DOM/DDM и диагностика CRC-ошибок через ethtool и show interfaces transceiver.',
        topics: [
          'Витая пара и волокно SM/MM: выбор патч-кордов и оптических трансиверов SFP/QSFP',
          'Расчёт бюджета мощности PoE (802.3af/at/bt) на коммутаторах доступа',
          'Чтение DOM/DDM и поиск CRC-ошибок командами ethtool и show interfaces transceiver',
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
          'Иерархия файловой системы FHS, права доступа rwx, sudo, процессы, службы systemd, пакеты apt/dnf, диски и LVM (lsblk, df -h vs df -i) — базовая опора для работы в консоли Linux с первого этапа.',
        paragraphs: [
          {
            code: '§ 1.1',
            title: 'Файловая система FHS, права rwx и sudo',
            summary: 'Навигация, владельцы, биты прав доступа, безопасная работа от обычного пользователя через sudo.',
            status: 'wip',
          },
          {
            code: '§ 1.2',
            title: 'Процессы, службы systemd и пакеты apt/dnf',
            summary: 'Диагностика процессов, управление юнитами systemctl, журналы journalctl и установка пакетов.',
            status: 'wip',
          },
          {
            code: '§ 1.3',
            title: 'Диски, LVM и диагностика заполнения (lsblk, df -h vs df -i)',
            summary: 'Разметка блочных устройств, логические тома LVM и отличие нехватки места от исчерпания inodes.',
            status: 'wip',
          },
        ],
        practiceLinks: [
          {
            label: 'Linux Lab · Треки 0–2',
            href: './?tab=linux-lab#practice',
          },
        ],
        practiceWipNote: 'Linux Lab · Трек 3 (диски и LVM) — в разработке',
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
        topics: [
          'Инкапсуляция заголовков Ethernet, 802.1Q, IP и TCP/UDP при прохождении хопов',
          'Границы ответственности L2-коммутации и L3-маршрутизации',
          'Послойная диагностика сетевых инцидентов от L1 до L7',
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
          'Таблица MAC, VLAN и 802.1Q trunk, STP/RSTP, LACP; разбор выводов show vlan, show interfaces trunk, show mac address-table, show spanning-tree, ловушка allowed vlan add и сопоставление Cisco IOS ↔ Eltex MES.',
        topics: [
          'VLAN, 802.1Q trunk и производственная ловушка switchport trunk allowed vlan add',
          'Чтение show vlan, show interfaces trunk, show mac address-table и show spanning-tree',
          'Защита от петель STP/RSTP, агрегация LACP и синтаксис Cisco IOS ↔ Eltex MES',
        ],
        practiceLinks: [
          {
            label: 'Network CLI · Треки 2–4',
            href: './?tab=network-cli#practice',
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
        practiceLinks: [
          {
            label: 'IP Lab',
            href: './?tab=ip-lab#practice',
          },
          {
            label: 'Linux Lab · 4.4 (VLSM)',
            href: './?tab=linux-lab#practice',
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
          'Рукопожатие TCP, окно перегрузки, ретрансмиссии, MTU/MSS, флаги соединений и живая диагностика через ss -ti и tcpdump.',
        topics: [
          'Рукопожатие TCP, окно перегрузки, ретрансмиссии и проблемы MTU/MSS',
          'Различия TCP, UDP и QUIC под потерями и высокой задержкой',
          'Чтение флагов SYN/ACK/FIN/RST и метрик сокетов командами ss -ti и tcpdump',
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
          'Утилиты iproute2, маски VLSM на хосте, VLAN-подынтерфейсы (eth0.10/eth0.20), DNS (dig, /etc/resolv.conf), фаервол nftables/ufw и NAT (MASQUERADE).',
        topics: [
          'Настройка интерфейсов, масок VLSM и маршрутов через iproute2 (ip addr, ip route)',
          'Тегированные VLAN-подынтерфейсы eth0.10/eth0.20 и диагностика DNS (dig, /etc/resolv.conf)',
          'Фильтрация трафика nftables/ufw без самоблокировки SSH и настройка NAT (MASQUERADE)',
        ],
        practiceLinks: [
          {
            label: 'Linux Lab · 4.1–4.5 и 5.2',
            href: './?tab=linux-lab#practice',
          },
        ],
        practiceWipNote: 'Linux Lab · 4.6, 5.1, 5.3 — в разработке',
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
          'Longest Prefix Match, статическая маршрутизация, OSPF, отказоустойчивость шлюза VRRP/HSRP, NAT/PAT и разбор выводов show ip route, show ip ospf neighbor, show standby brief.',
        topics: [
          'Выбор маршрута по Longest Prefix Match, метрике и AD (show ip route)',
          'Соседство и области OSPF (show ip ospf neighbor), резервирование VRRP/HSRP (show standby brief)',
          'Настройка и диагностика NAT/PAT и асимметричной маршрутизации',
        ],
        practiceLinks: [
          {
            label: 'Network CLI · Треки 5, 8, 9',
            href: './?tab=network-cli#practice',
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
          'Автономные системы (AS), атрибуты BGP, резервирование провайдеров, IPsec и WireGuard Site-to-Site и архитектура SD-WAN.',
        topics: [
          'Автономные системы (AS), выбор пути и управление трафиком через атрибуты BGP',
          'Построение туннелей IPsec и WireGuard Site-to-Site, валидация префиксов RPKI',
          'Сравнение MPLS, IPsec и SD-WAN для филиальных сетей',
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
          'Иерархия DNS и DHCP, синхронизация времени NTP, цепочки TLS-сертификатов и балансировка нагрузки L4/L7.',
        topics: [
          'Иерархия резолвинга DNS, DHCP Relay и синхронизация времени NTP',
          'Проверка цепочек сертификатов TLS, SNI и диагностика HTTPS-соединений',
          'Принципы балансировки нагрузки на уровнях L4 и L7',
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
          'Цепочка Nginx → Backend → БД, диагностика ошибок 502/504, Forward Proxy (Squid / SOCKS5) и туннели WireGuard Site-to-Site на Linux.',
        topics: [
          'Путь запроса Nginx → Backend → БД и локализация причин 502 Bad Gateway / 504 Timeout',
          'Forward Proxy (Squid / SOCKS5), upstream-таймауты и заголовки проксирования',
          'Построение и диагностика WireGuard Site-to-Site (wg show, AllowedIPs, MTU)',
        ],
        practiceWipNote: 'Linux Lab · Треки 6–7 — в разработке',
      },
      {
        id: 'wireless',
        code: 'NET-10',
        title: 'Беспроводные сети',
        fullTitle: 'Беспроводные сети',
        status: 'wip',
        level: 'Прикладной',
        summary:
          'Радиопланирование Wi-Fi 6/7, каналы 2,4/5/6 ГГц, контроллеры, роуминг 802.11r/k/v и WPA3-Enterprise.',
        topics: [
          'Частотный план Wi-Fi 6/7 без взаимных помех каналов',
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
        level: 'Прикладной',
        summary:
          'Сигнализация SIP, медиапотоки RTP/SRTP, Voice VLAN и приоритизация трафика QoS (DSCP).',
        topics: [
          'Разбор SIP-диалогов и диагностика односторонней слышимости RTP',
          'Выделение Voice VLAN и маркировка трафика DSCP EF (QoS)',
          'Прохождение RTP через NAT и контроль джиттера/потерь',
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
          'Топологии Spine-Leaf и 3-tier, домены отказов, расчёт пропускной способности и инженерная документация HLD/LLD.',
        topics: [
          'Кампусные архитектуры и фабрики ЦОД (Spine-Leaf)',
          'Резервирование N+1 и оценка доменов отказа',
          'Подготовка HLD/LLD-спецификаций и плана миграции',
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
          'Изоляция namespaces и cgroups, Docker, docker-compose, контейнерные сети и прямой мост к сетевой модели Kubernetes.',
        topics: [
          'Примитивы ядра Linux: namespaces, cgroups, пары veth и Linux bridge',
          'Docker и docker-compose: публикация портов, пользовательские сети и внутренний DNS',
          'Мост к Kubernetes: Pod-сеть, Services, Ingress и траблшутинг трафика',
        ],
        practiceWipNote: 'Linux Lab · Трек 8 — в разработке',
      },
      {
        id: 'cloud-virtual-net',
        code: 'CLD-01',
        title: 'Облачные сети',
        fullTitle: 'Облачные сети',
        status: 'wip',
        level: 'Архитектурный',
        summary:
          'Мульти-VPC, пиринг, оверлеи VXLAN/EVPN, сетевая модель Kubernetes CNI и Security Groups.',
        topics: [
          'Мульти-VPC топологии, пиринг и гибридное подключение к ЦОД',
          'Оверлеи VXLAN/EVPN и сетевая модель Kubernetes CNI',
          'Управление Security Groups, NACL и облачными балансировщиками',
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
          'Git для конфигураций, Bash, Python (Netmiko/Nornir), Ansible, NetBox как Source of Truth и валидация изменений в CI/CD.',
        topics: [
          'Версионирование конфигураций в Git, скрипты Bash и Python (Netmiko/Nornir)',
          'Автоматизация через Ansible и NetBox как единый Source of Truth',
          'Пайплайны CI/CD: автоматические pre/post-checks и безопасный откат',
        ],
        practiceLinks: [
          {
            label: 'Code Lab',
            href: './?tab=code-lab#practice',
          },
        ],
        practiceWipNote: 'Linux Lab · Трек 8 — в разработке',
      },
      {
        id: 'industrial-networks',
        code: 'OT-01',
        title: 'Промышленные сети',
        fullTitle: 'Промышленные сети',
        status: 'wip',
        level: 'Прикладной',
        summary:
          'Кольца MRP и HSR/PRP, точное время PTP (IEEE 1588), Modbus TCP, PROFINET и модель Пердью (IEC 62443).',
        topics: [
          'Выбор между RSTP, MRP и бесшовным HSR/PRP по времени восстановления',
          'Протокол Modbus TCP и демилитаризованная зона IDMZ по модели Пердью (IEC 62443)',
          'Детерминизм трафика и синхронизация точного времени PTP (IEEE 1588)',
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
          'Port Security, DHCP Snooping, RBAC и кастомные уровни привилегий 2–14, aaa new-model, TACACS+/RADIUS, RSA 2048+ / scrypt, Linux hardening (sudoers, sshd_config, UFW allow → enable), NGFW, IPsec/WireGuard, 802.1X и Zero Trust.',
        topics: [
          'Защита L2 (Port Security, DHCP Snooping, DAI) и RBAC: привилегии 2–14, aaa new-model, TACACS+/RADIUS, RSA 2048+ / scrypt',
          'Linux hardening: sudoers, sshd_config и безопасный порядок UFW (allow SSH → enable)',
          'Зоны NGFW, IPsec/WireGuard, 802.1X и архитектура Zero Trust',
        ],
        practiceLinks: [
          {
            label: 'Network CLI · Треки 6, 10, 12',
            href: './?tab=network-cli#practice',
          },
          {
            label: 'Linux Lab · 5.2 (UFW)',
            href: './?tab=linux-lab#practice',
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
          'Непрерывная инженерная практика: проверка кабеля, ping, tcpdump/Wireshark, journalctl, SNMP, NetFlow, gNMI Telemetry и системное расследование инцидентов (RCA).',
        topics: [
          'Проверка кабеля и оптики, ping, tcpdump/Wireshark и системные логи journalctl',
          'Наблюдаемость инфраструктуры: SNMP, NetFlow и потоковая телеметрия gNMI',
          'Методичный поиск корневой причины (RCA) и контроль SLO',
        ],
        practiceLinks: [
          {
            label: 'Packet Lab',
            href: './?tab=packet-lab#practice',
          },
        ],
      },
    ],
  },
];

export function createTextbookCatalog(F, l) {
  const { jsx, jsxs } = F;
  const { useState, useMemo } = l;

  const ALL_CHAPTERS = TEXTBOOK_STAGES.flatMap((stage) => stage.chapters);
  const READY_CHAPTERS_COUNT = ALL_CHAPTERS.filter((ch) => ch.status === 'ready').length;
  const PRACTICE_CHAPTERS_COUNT = ALL_CHAPTERS.filter(
    (ch) => Array.isArray(ch.practiceLinks) && ch.practiceLinks.length > 0
  ).length;
  const WIP_CHAPTERS_COUNT = ALL_CHAPTERS.filter((ch) => ch.status !== 'ready').length;

  return function TextbookCatalog({ dark, onOpenMap, onSelectDirectionOnMap }) {
    const [filter, setFilter] = useState('all');
    const theme = dark ? 'dark' : 'light';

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

      const practiceLinks = Array.isArray(chapter.practiceLinks) ? chapter.practiceLinks : [];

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
                        chapter.level
                          ? jsxs(F.Fragment, {
                              children: [
                                jsx('span', { 'aria-hidden': 'true', children: '·' }),
                                jsx('span', { children: chapter.level }),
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

            // Paragraphs list (NET-05 live + planned; SYS-01 planned outline)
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

            // Concise planned scope list for chapters without paragraph breakdown
            !chapter.paragraphs && chapter.topics
              ? jsx('ul', {
                  className: 'tb-topics',
                  'aria-label': `План тем ${chapter.code}`,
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

            // Footer actions: active links only for published content/labs + honest WIP text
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
                    ...practiceLinks.map((plink) =>
                      jsx(
                        'a',
                        {
                          className: 'tb-btn-practice',
                          href: withThemeParam(plink.href, theme),
                          onClick: (ev) =>
                            handleSpaPracticeClick(ev, withThemeParam(plink.href, theme)),
                          children: `Практика · ${plink.label} →`,
                        },
                        `${chapter.id}-${plink.label}`
                      )
                    ),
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
          ],
        },
        chapter.id
      );
    };

    return jsxs('div', {
      className: 'tb-page',
      'data-textbook-catalog': 'v2',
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
                    'Учебник NetOps Academy · 21 направление · 4 этапа и 2 сквозные дисциплины',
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
                'Единая структура из 21 направления, синхронная с картой компетенций без перенумерации. Готовые параграфы открываются в редакционном формате, а рабочие тренажёры Studio доступны напрямую из карточек соответствующих глав.',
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
                  onClick: (ev) =>
                    handleSpaPracticeClick(ev, withThemeParam('./?tab=ip-lab#practice', theme)),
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
                        jsx('span', { children: 'IP Lab' }),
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
