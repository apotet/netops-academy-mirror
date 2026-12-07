// Deterministic IPv4, Wildcard/ACL, LPM Routing, Special IPv4, and IPv6/EUI-64 Engine for IP Lab v2

export type Ipv4PracticeMode =
  | 'cidr-to-mask'
  | 'mask-to-cidr'
  | 'step'
  | 'network'
  | 'broadcast'
  | 'first-host'
  | 'last-host'
  | 'same-subnet'
  | 'gateway-or-direct'
  | 'wildcard'
  | 'special-range';

export interface Ipv4SpecialClassification {
  category: string;
  shortLabel: string;
  prefix: string;
  rfc: string;
  globallyReachable: string;
  note: string;
  tone: 'accent' | 'ok' | 'err';
}

export interface Ipv4SubnetInfo {
  ip: string;
  prefix: number;
  mask: string;
  wildcard: string;
  network: string;
  broadcast: string;
  first: string;
  last: string;
  total: number;
  usable: number;
  isRfc3021: boolean;
  isHostRoute: boolean;
  stepOctet: number;
  stepMaskOctet: number;
  stepSize: number;
  ipBits: string;
  maskBits: string;
  wildcardBits: string;
  special: Ipv4SpecialClassification;
}

export interface Ipv4Task {
  mode: Ipv4PracticeMode;
  question: string;
  hint: string;
  correctAnswer: string;
  options: string[];
  explanation: string;
  stepFormula?: string;
  isMonoOptions: boolean;
  supportsManualInput: boolean;
  manualPlaceholder?: string;
}

export type WildcardLevel = 1 | 2 | 3;

export interface WildcardOctetComparison {
  octetIndex: number;
  netDec: number;
  wcDec: number;
  pktDec: number;
  netBits: string;
  wcBits: string;
  pktBits: string;
  matched: boolean;
  bitStates: ('match' | 'ignore' | 'mismatch')[];
}

export interface WildcardEvaluation {
  valid: boolean;
  error?: string;
  matched: boolean;
  isContiguous: boolean;
  contiguousPrefix: number | null;
  octets: WildcardOctetComparison[];
  iosAclLine: string;
  ospfLine: string;
  summary: string;
}

export interface WildcardTask {
  level: WildcardLevel;
  kind: 'to-wildcard' | 'match-check';
  question: string;
  hint: string;
  correctAnswer: string;
  networkIp?: string;
  wildcardIp?: string;
  packetIp?: string;
  iosPreview?: string;
  explanation: string;
  formula?: string;
}

export interface LpmRouteEntry {
  id: string;
  cidr: string;
  networkInt: number;
  prefix: number;
  nextHop: string;
  iface: string;
  proto: string;
  note?: string;
}

export interface LpmTask {
  id: string;
  title: string;
  context: string;
  targetIp: string;
  routes: LpmRouteEntry[];
  winnerId: string;
  matchingIds: string[];
  explanation: string;
  hint: string;
}

export type Ipv6PracticeMode =
  | 'compress'
  | 'expand'
  | 'type'
  | 'prefix'
  | 'concept'
  | 'eui64'
  | 'subnet6';

export interface Ipv6Task {
  mode: Ipv6PracticeMode;
  question: string;
  answer: string;
  input: boolean;
  options?: string[];
  explanation: string;
  placeholder?: string;
}

export interface Ipv6Inspection {
  valid: boolean;
  error?: string;
  input: string;
  prefixLength: number;
  expanded: string;
  compressed: string;
  hextets: string[];
  prefix64: string;
  networkAtPrefix: string;
  typeName: string;
  typeRange: string;
  typeNote: string;
  prefixNote: string;
}

export interface Eui64Result {
  valid: boolean;
  error?: string;
  normalizedMac: string;
  oui: string;
  nic: string;
  inserted: string;
  firstByteBefore: string;
  firstByteAfter: string;
  firstByteHexBefore: string;
  firstByteHexAfter: string;
  interfaceId: string;
  linkLocal: string;
  globalAddress: string | null;
}

export interface Ipv6SliceResult {
  valid: boolean;
  error?: string;
  baseNetwork: string;
  basePrefix: number;
  targetPrefix: number;
  borrowedBits: number;
  totalSubnetsText: string;
  firstSubnets: string[];
  lastSubnet: string;
}

function shuffled<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/* ============================================================================
 * IPv4 CORE MATH & SPECIAL SPACE CLASSIFIER
 * ============================================================================ */

export function parseIpv4(raw: string): [number, number, number, number] | null {
  const parts = raw.trim().split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    if (part.length > 1 && part.startsWith('0')) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return [nums[0], nums[1], nums[2], nums[3]];
}

export function parseIpv4OrCidr(raw: string): { ip: string; prefix: number | null } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const slashIdx = trimmed.indexOf('/');
  if (slashIdx === -1) {
    const parsed = parseIpv4(trimmed);
    return parsed ? { ip: parsed.join('.'), prefix: null } : null;
  }
  const ipPart = trimmed.slice(0, slashIdx).trim();
  const prefixPart = trimmed.slice(slashIdx + 1).trim();
  const parsed = parseIpv4(ipPart);
  if (!parsed || !/^\d{1,2}$/.test(prefixPart)) return null;
  const p = Number(prefixPart);
  if (p < 0 || p > 32) return null;
  return { ip: parsed.join('.'), prefix: p };
}

export function maskInt(prefix: number): number {
  if (prefix <= 0) return 0;
  if (prefix >= 32) return 0xffffffff;
  return (0xffffffff << (32 - prefix)) >>> 0;
}

export function intToIp(n: number): string {
  const u = n >>> 0;
  return [(u >>> 24) & 255, (u >>> 16) & 255, (u >>> 8) & 255, u & 255].join('.');
}

export function ipToInt(ip: string): number {
  const octets = parseIpv4(ip);
  if (!octets) return 0;
  return (((octets[0] << 24) >>> 0) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0;
}

export function maskText(prefix: number): string {
  return intToIp(maskInt(prefix));
}

export function wildcardText(prefix: number): string {
  return intToIp((~maskInt(prefix)) >>> 0);
}

export function interestingOctet(prefix: number): {
  octet: number;
  mask: number;
  step: number;
  isFullBoundary: boolean;
} {
  if (prefix === 32) return { octet: 4, mask: 255, step: 1, isFullBoundary: true };
  if (prefix === 0) return { octet: 1, mask: 0, step: 256, isFullBoundary: true };
  const octetIndex = Math.floor(prefix / 8) + 1;
  const bitsIn = prefix % 8;
  if (bitsIn === 0) {
    return { octet: Math.max(1, octetIndex - 1), mask: 255, step: 1, isFullBoundary: true };
  }
  const value = 256 - Math.pow(2, 8 - bitsIn);
  return { octet: octetIndex, mask: value, step: 256 - value, isFullBoundary: false };
}

const IANA_SPECIAL_RANGES: readonly {
  prefix: string;
  baseInt: number;
  size: number;
  category: string;
  shortLabel: string;
  rfc: string;
  globallyReachable: string;
  note: string;
  tone: 'accent' | 'ok' | 'err';
}[] = [
  ['0.0.0.0/32', 'Неопределённый адрес хоста', '0.0.0.0/8', 'RFC 1122', 'Нет', 'Используется как адрес источника до получения IP (DHCPDISCOVER) или bind на все интерфейсы (ss -tulnp).', 'accent'],
  ['255.255.255.255/32', 'Ограниченный broadcast', 'Broadcast', 'RFC 919 / 8190', 'Нет', 'Широковещательная рассылка строго в пределах локального L2-сегмента.', 'accent'],
  ['192.0.2.0/24', 'Документация (TEST-NET-1)', 'TEST-NET', 'RFC 5737', 'Нет', 'Зарезервирован для примеров, учебников и стендов; в боевом трафике отбрасывается.', 'accent'],
  ['198.51.100.0/24', 'Документация (TEST-NET-2)', 'TEST-NET', 'RFC 5737', 'Нет', 'Зарезервирован для документации и примеров конфигураций.', 'accent'],
  ['203.0.113.0/24', 'Документация (TEST-NET-3)', 'TEST-NET', 'RFC 5737', 'Нет', 'Зарезервирован для документации и учебных схем WAN.', 'accent'],
  ['169.254.0.0/16', 'Link-Local / APIPA', 'Link-Local', 'RFC 3927', 'Нет', 'На ПК обычно сигнал сбоя DHCP; в облаках 169.254.169.254 — IMDS, на стыках — BGP /30.', 'accent'],
  ['192.168.0.0/16', 'Частная сеть (RFC 1918)', 'Частный (RFC 1918)', 'RFC 1918', 'Нет', 'Внутренние сети офисов и домашних роутеров; выходит в Интернет через NAT.', 'accent'],
  ['198.18.0.0/15', 'Стендовые измерения', 'Benchmarking', 'RFC 2544', 'Нет', 'Только для изолированного нагрузочного тестирования сетевого оборудования.', 'accent'],
  ['172.16.0.0/12', 'Частная сеть (RFC 1918)', 'Частный (RFC 1918)', 'RFC 1918', 'Нет', 'Средние корпоративные сети, облачные VPC и мосты Docker (172.16–172.31 во 2-м октете).', 'accent'],
  ['100.64.0.0/10', 'CGNAT / Shared Address Space', 'CGNAT (100.64/10)', 'RFC 6598', 'Нет', 'Операторский NAT (двойной NAT на WAN) или оверлейные VPN вроде Tailscale (100.64–100.127).', 'accent'],
  ['0.0.0.0/8', 'Текущая сеть ("This network")', '0.0.0.0/8', 'RFC 791', 'Нет', 'Служебный блок для маршрута по умолчанию и инициализации стека.', 'accent'],
  ['10.0.0.0/8', 'Частная сеть (RFC 1918)', 'Частный (RFC 1918)', 'RFC 1918', 'Нет', 'Крупнейший частный блок для корпоративных сетей, филиалов и ЦОД.', 'accent'],
  ['127.0.0.0/8', 'Loopback (петля на хост)', 'Loopback (127/8)', 'RFC 1122', 'Нет', 'Весь первый октет 127 остаётся внутри машины (127.0.0.1, 127.0.0.53 — systemd-resolved).', 'accent'],
  ['224.0.0.0/4', 'Multicast (групповая доставка)', 'Multicast (224/4)', 'RFC 1112 / 5771', 'По группе', '224.0.0.0/24 — локальный канал (OSPF .5/.6, VRRP .18, mDNS .251), остальные — маршрутизируемые группы.', 'accent'],
  ['240.0.0.0/4', 'Зарезервированный блок', 'Зарезервирован', 'RFC 1112', 'Нет', 'Не назначается рабочим станциям; большинство стеков отбрасывает такой трафик.', 'err'],
].map(([prefix, category, shortLabel, rfc, globallyReachable, note, tone]) => {
  const [base, lenStr] = (prefix as string).split('/');
  return {
    prefix: prefix as string,
    baseInt: ipToInt(base),
    size: Math.pow(2, 32 - Number(lenStr)),
    category: category as string,
    shortLabel: shortLabel as string,
    rfc: rfc as string,
    globallyReachable: globallyReachable as string,
    note: note as string,
    tone: tone as 'accent' | 'ok' | 'err',
  };
});

export function classifyIpv4Special(ip: string): Ipv4SpecialClassification {
  const parsed = parseIpv4(ip);
  if (!parsed) {
    return {
      category: 'Некорректный IPv4',
      shortLabel: 'Ошибка',
      prefix: '—',
      rfc: '—',
      globallyReachable: '—',
      note: 'Проверьте четыре октета 0..255.',
      tone: 'err',
    };
  }
  const val = ipToInt(parsed.join('.'));
  for (const item of IANA_SPECIAL_RANGES) {
    if (val >= item.baseInt && val < item.baseInt + item.size) {
      return {
        category: item.category,
        shortLabel: item.shortLabel,
        prefix: item.prefix,
        rfc: item.rfc,
        globallyReachable: item.globallyReachable,
        note: item.note,
        tone: item.tone,
      };
    }
  }
  return {
    category: 'Публичный unicast',
    shortLabel: 'Публичный',
    prefix: 'Глобальный unicast',
    rfc: 'Вне RFC 6890',
    globallyReachable: 'Допустима (BGP/RIR)',
    note: 'Адрес вне специальных исключений IANA. Фактическое выделение и маршрут проверяйте по RIR/BGP.',
    tone: 'ok',
  };
}

export function subnetCalc(ip: string, prefix: number): Ipv4SubnetInfo | null {
  const parsed = parseIpv4(ip);
  if (!parsed) return null;
  const clamped = Math.max(8, Math.min(32, Math.round(prefix)));
  const value = ipToInt(ip);
  const mask = maskInt(clamped);
  const network = (value & mask) >>> 0;
  const broadcast = (network | (~mask >>> 0)) >>> 0;
  const total = Math.pow(2, 32 - clamped);
  const isRfc3021 = clamped === 31;
  const isHostRoute = clamped === 32;
  const usable = isHostRoute ? 1 : isRfc3021 ? 2 : Math.max(0, total - 2);
  const first = clamped >= 31 ? network : (network + 1) >>> 0;
  const last = clamped >= 31 ? broadcast : (broadcast - 1) >>> 0;
  const wildcard = intToIp((~mask) >>> 0);
  const stepInfo = interestingOctet(clamped);
  const ipBits = parsed.map((o) => o.toString(2).padStart(8, '0')).join('');
  const maskBits = '1'.repeat(clamped) + '0'.repeat(32 - clamped);
  const wildcardBits = '0'.repeat(clamped) + '1'.repeat(32 - clamped);

  return {
    ip: parsed.join('.'),
    prefix: clamped,
    mask: maskText(clamped),
    wildcard,
    network: intToIp(network),
    broadcast: intToIp(broadcast),
    first: intToIp(first),
    last: intToIp(last),
    total,
    usable,
    isRfc3021,
    isHostRoute,
    stepOctet: stepInfo.octet,
    stepMaskOctet: stepInfo.mask,
    stepSize: stepInfo.step,
    ipBits,
    maskBits,
    wildcardBits,
    special: classifyIpv4Special(parsed.join('.')),
  };
}

/* ============================================================================
 * IPv4 11-SKILL DRILL GENERATOR (WITH MANUAL EXAM MODE & ANTI-REPEAT)
 * ============================================================================ */

function uniqueOptions(correct: string, candidates: string[], count = 4): string[] {
  const set = new Set<string>([correct]);
  for (const c of candidates) {
    if (set.size >= count) break;
    if (c && c !== correct) set.add(c);
  }
  return shuffled(Array.from(set));
}

export const IPV4_PRACTICE_MODES: readonly {
  id: Ipv4PracticeMode;
  label: string;
  group: 'basics' | 'hosts' | 'ops';
}[] = [
  { id: 'cidr-to-mask', label: 'CIDR → Маска', group: 'basics' },
  { id: 'mask-to-cidr', label: 'Маска → CIDR', group: 'basics' },
  { id: 'step', label: 'Шаг сети (256 − октет)', group: 'basics' },
  { id: 'network', label: 'Адрес сети', group: 'basics' },
  { id: 'broadcast', label: 'Broadcast подсети', group: 'basics' },
  { id: 'first-host', label: 'Первый хост', group: 'hosts' },
  { id: 'last-host', label: 'Последний хост', group: 'hosts' },
  { id: 'same-subnet', label: 'В одной ли подсети?', group: 'hosts' },
  { id: 'gateway-or-direct', label: 'Напрямую или через шлюз?', group: 'hosts' },
  { id: 'wildcard', label: 'CIDR → Wildcard', group: 'ops' },
  { id: 'special-range', label: 'Спецдиапазон IPv4 (§ 5.4)', group: 'ops' },
];

const SPECIAL_RANGE_POOL: readonly {
  ip: string;
  correct: string;
  explanation: string;
  formula: string;
}[] = [
  {
    ip: '172.15.42.10',
    correct: 'Публичный',
    explanation: 'Частный блок RFC 1918 начинается с 172.16.0.0/12. Второй октет 15 лежит ниже границы — это публичный адрес.',
    formula: 'Граница RFC 1918 /12: 172.16.0.0 – 172.31.255.255',
  },
  {
    ip: '172.31.255.1',
    correct: 'Частный (RFC 1918)',
    explanation: '31 — последний допустимый второй октет частного блока 172.16.0.0/12.',
    formula: '172.16.0.0/12 → 2-й октет 16..31',
  },
  {
    ip: '172.32.1.10',
    correct: 'Публичный',
    explanation: 'Частный диапазон 172.16.0.0/12 заканчивается на 172.31.255.255; 172.32.x.x — публичное пространство.',
    formula: '172.32 > 172.31 → вне RFC 1918',
  },
  {
    ip: '100.77.12.4',
    correct: 'CGNAT (100.64/10)',
    explanation: 'Второй октет 77 попадает в полосу 64–127 блока 100.64.0.0/10 (RFC 6598 Shared Address Space).',
    formula: '100.64.0.0/10 → 2-й октет 64..127',
  },
  {
    ip: '100.128.0.1',
    correct: 'Публичный',
    explanation: 'CGNAT 100.64.0.0/10 заканчивается на 100.127.255.255; второй октет 128 — уже публичный unicast.',
    formula: '100.128 > 100.127 → вне RFC 6598',
  },
  {
    ip: '169.254.169.254',
    correct: 'Link-Local',
    explanation: 'Диапазон 169.254.0.0/16 — Link-Local (RFC 3927); конкретно .169.254 в облаках служит сервисом метаданных (IMDS).',
    formula: '169.254.0.0/16 · RFC 3927',
  },
  {
    ip: '169.254.83.12',
    correct: 'Link-Local',
    explanation: 'APIPA / Link-Local (169.254.0.0/16). На офисной станции почти всегда указывает на отсутствие ответа от DHCP.',
    formula: '169.254.0.0/16 · RFC 3927',
  },
  {
    ip: '127.0.0.53',
    correct: 'Loopback (127/8)',
    explanation: 'Весь первый октет 127 принадлежит loopback (127.0.0.0/8). В Linux 127.0.0.53 — локальный stub-резолвер systemd-resolved.',
    formula: '127.0.0.0/8 · RFC 1122',
  },
  {
    ip: '198.51.100.4',
    correct: 'TEST-NET',
    explanation: 'Блок 198.51.100.0/24 (TEST-NET-2, RFC 5737) зарезервирован исключительно для примеров и документации.',
    formula: '192.0.2/24 · 198.51.100/24 · 203.0.113/24',
  },
  {
    ip: '203.0.113.10',
    correct: 'TEST-NET',
    explanation: 'Блок 203.0.113.0/24 (TEST-NET-3, RFC 5737) используется только в документации и стендах.',
    formula: 'RFC 5737 · глобально не маршрутизируется',
  },
  {
    ip: '224.0.0.5',
    correct: 'Multicast (224/4)',
    explanation: 'Локальный служебный multicast OSPF AllSPFRouters в блоке 224.0.0.0/24 (не маршрутизируется за канал).',
    formula: '224.0.0.0/4 · RFC 1112 / 5771',
  },
  {
    ip: '192.169.1.5',
    correct: 'Публичный',
    explanation: 'Частный блок 192.168.0.0/16 охватывает только второй октет 168. 192.169.x.x — публичный диапазон.',
    formula: '192.168.0.0/16 → строго 2-й октет = 168',
  },
  {
    ip: '10.40.6.129',
    correct: 'Частный (RFC 1918)',
    explanation: 'Весь блок 10.0.0.0/8 относится к частному пространству RFC 1918.',
    formula: '10.0.0.0/8 · 16 777 216 адресов',
  },
];

const SPECIAL_RANGE_CATEGORIES = [
  'Частный (RFC 1918)',
  'CGNAT (100.64/10)',
  'Link-Local',
  'Loopback (127/8)',
  'TEST-NET',
  'Multicast (224/4)',
  'Публичный',
];

function generateSingleIpv4Task(mode: Ipv4PracticeMode): Ipv4Task {
  if (mode === 'special-range') {
    const pick = SPECIAL_RANGE_POOL[Math.floor(Math.random() * SPECIAL_RANGE_POOL.length)];
    const distractors = shuffled(SPECIAL_RANGE_CATEGORIES.filter((c) => c !== pick.correct));
    return {
      mode,
      question: `К какой категории IANA / RFC относится адрес ${pick.ip}?`,
      hint: 'Проверьте первый октет, а для 172.x, 100.x и 192.x — точную границу второго октета.',
      correctAnswer: pick.correct,
      options: uniqueOptions(pick.correct, distractors, 4),
      explanation: pick.explanation,
      stepFormula: pick.formula,
      isMonoOptions: false,
      supportsManualInput: false,
    };
  }

  if (mode === 'wildcard') {
    const wcPrefixes = [8, 10, 12, 16, 18, 20, 22, 23, 24, 25, 26, 27, 28, 29, 30];
    const p = wcPrefixes[Math.floor(Math.random() * wcPrefixes.length)];
    const correct = wildcardText(p);
    const candidates = [
      wildcardText(Math.max(8, p - 1)),
      wildcardText(Math.min(30, p + 1)),
      wildcardText(Math.min(30, p + 2)),
      maskText(p),
    ];
    return {
      mode,
      question: `Какая обратная маска (Wildcard) соответствует префиксу /${p} (${maskText(p)})?`,
      hint: `Вычтите каждый октет маски ${maskText(p)} из 255 (255.255.255.255 − маска).`,
      correctAnswer: correct,
      options: uniqueOptions(correct, candidates, 4),
      explanation: `Wildcard инвертирует биты маски: 255.255.255.255 − ${maskText(p)} = ${correct}. В ACL и OSPF нули означают «проверять бит», единицы — «любой бит».`,
      stepFormula: `255.255.255.255 − ${maskText(p)} = ${correct}`,
      isMonoOptions: true,
      supportsManualInput: true,
      manualPlaceholder: 'Например, 0.0.0.63',
    };
  }

  // For step mode, avoid full-octet /16 and /24 ambiguity or explain it explicitly; use split-octet masks primarily
  const stepPrefixes = [17, 18, 19, 20, 21, 22, 23, 25, 26, 27, 28, 29, 30];
  const standardPrefixes = [16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30];
  const pool = mode === 'step' ? stepPrefixes : standardPrefixes;
  const prefix = pool[Math.floor(Math.random() * pool.length)];

  const octet1 = [10, 172, 192][Math.floor(Math.random() * 3)];
  const octet2 =
    octet1 === 10
      ? 1 + Math.floor(Math.random() * 240)
      : octet1 === 172
      ? 16 + Math.floor(Math.random() * 14) // 16..29 so +block stays safely inside 172.16/12
      : 168;
  const octet3 = 1 + Math.floor(Math.random() * 230);
  const octet4 = 2 + Math.floor(Math.random() * 240);
  const ip = `${octet1}.${octet2}.${octet3}.${octet4}`;
  const info = subnetCalc(ip, prefix)!;
  const blockSize = info.total;
  const netInt = ipToInt(info.network);
  const bcastInt = ipToInt(info.broadcast);

  switch (mode) {
    case 'cidr-to-mask': {
      const correct = maskText(prefix);
      const candidates = [
        maskText(Math.max(8, prefix - 1)),
        maskText(Math.min(30, prefix + 1)),
        maskText(Math.min(30, prefix + 2)),
        maskText(Math.max(8, prefix - 2)),
      ];
      return {
        mode,
        question: `Какая маска подсети соответствует префиксу /${prefix}?`,
        hint: `Слева подряд стоят ${prefix} единичных битов, остальные ${32 - prefix} — нули.`,
        correctAnswer: correct,
        options: uniqueOptions(correct, candidates, 4),
        explanation: `Префикс /${prefix} задаёт ${prefix} единиц слева. В десятичной записи это ${correct}.`,
        stepFormula:
          prefix % 8 === 0
            ? `Граница ровного октета (${prefix} = ${prefix / 8} × 8 бит)`
            : `Рабочий октет №${info.stepOctet}: 256 − ${info.stepMaskOctet} = ${info.stepSize}`,
        isMonoOptions: true,
        supportsManualInput: true,
        manualPlaceholder: 'Например, 255.255.255.192',
      };
    }

    case 'mask-to-cidr': {
      const mask = maskText(prefix);
      const correct = `/${prefix}`;
      const candidates = [
        `/${Math.max(8, prefix - 1)}`,
        `/${Math.min(30, prefix + 1)}`,
        `/${Math.min(30, prefix + 2)}`,
        `/${Math.max(8, prefix - 2)}`,
      ];
      return {
        mode,
        question: `Какой префикс CIDR соответствует маске ${mask}?`,
        hint: `Каждое 255 даёт 8 единичных бит, остаток — из рабочего октета (${info.stepMaskOctet}).`,
        correctAnswer: correct,
        options: uniqueOptions(correct, candidates, 4),
        explanation: `Маска ${mask} содержит ровно ${prefix} единичных битов подряд слева, поэтому префикс — /${prefix}.`,
        isMonoOptions: true,
        supportsManualInput: true,
        manualPlaceholder: 'Например, /26',
      };
    }

    case 'step': {
      const correct = String(info.stepSize);
      const allSteps = [2, 4, 8, 16, 32, 64, 128];
      const candidates = shuffled(allSteps.filter((s) => String(s) !== correct)).map(String);
      return {
        mode,
        question: `Чему равен шаг сети в ${info.stepOctet}-м октете для префикса /${prefix} (${maskText(prefix)})?`,
        hint: `Рабочий октет №${info.stepOctet}, значение маски в нём — ${info.stepMaskOctet}. Формула: 256 − маска.`,
        correctAnswer: correct,
        options: uniqueOptions(correct, candidates, 4),
        explanation: `Формула шага: 256 − значение маски в рабочем октете. Для /${prefix} (${info.stepOctet}-й октет = ${info.stepMaskOctet}) шаг равен 256 − ${info.stepMaskOctet} = ${info.stepSize}.`,
        stepFormula: `Шаг = 256 − ${info.stepMaskOctet} = ${info.stepSize}`,
        isMonoOptions: true,
        supportsManualInput: true,
        manualPlaceholder: 'Число (например, 64)',
      };
    }

    case 'network': {
      const correct = info.network;
      const nextNet = intToIp((netInt + blockSize) >>> 0);
      const prevNet = intToIp((netInt - blockSize) >>> 0);
      const candidates = [nextNet, prevNet, info.broadcast, info.first];
      const boundaryHint =
        prefix % 8 === 0
          ? `Маска /${prefix} проходит ровно по границе октета: обнулите октеты правее ${prefix / 8}-го.`
          : `Рабочий октет №${info.stepOctet}, шаг сети = ${info.stepSize}. Ищите ближайшее кратное снизу.`;
      return {
        mode,
        question: `Определите адрес сети для хоста ${ip}/${prefix}:`,
        hint: boundaryHint,
        correctAnswer: correct,
        options: uniqueOptions(correct, candidates, 4),
        explanation:
          prefix % 8 === 0
            ? `Маска /${prefix} фиксирует первые ${prefix / 8} октета и обнуляет остальные → адрес сети ${info.network}.`
            : `В ${info.stepOctet}-м октете шаг равен ${info.stepSize}. Ближайшая граница снизу, кратная ${info.stepSize}, даёт адрес сети ${info.network}.`,
        stepFormula:
          prefix % 8 === 0
            ? `Сеть: ${info.network}/${prefix} (ровная граница октета)`
            : `Сеть: ${info.network}/${prefix} · Шаг: ${info.stepSize} в ${info.stepOctet}-м октете`,
        isMonoOptions: true,
        supportsManualInput: true,
        manualPlaceholder: 'Например, 192.168.10.64',
      };
    }

    case 'broadcast': {
      const correct = info.broadcast;
      const nextNet = intToIp((netInt + blockSize) >>> 0);
      const candidates = [info.network, info.last, nextNet, intToIp((bcastInt + blockSize) >>> 0)];
      return {
        mode,
        question: `Какой broadcast-адрес у подсети, в которую входит ${ip}/${prefix}?`,
        hint: `Broadcast равен адресу следующей подсети минус 1 (все биты хоста равны 1).`,
        correctAnswer: correct,
        options: uniqueOptions(correct, candidates, 4),
        explanation: `Сеть начинается с ${info.network}, следующая — с ${nextNet}. Последний (широковещательный) адрес этой подсети — ${info.broadcast}.`,
        stepFormula: `Следующая сеть ${nextNet} − 1 = ${info.broadcast}`,
        isMonoOptions: true,
        supportsManualInput: true,
        manualPlaceholder: 'Например, 192.168.10.127',
      };
    }

    case 'first-host': {
      const correct = info.first;
      const candidates = [
        info.network,
        info.last,
        info.broadcast,
        intToIp((ipToInt(info.first) + 1) >>> 0),
      ];
      return {
        mode,
        question: `Укажите первый рабочий IP-адрес хоста в подсети ${ip}/${prefix}:`,
        hint: `Первый рабочий адрес = адрес сети + 1.`,
        correctAnswer: correct,
        options: uniqueOptions(correct, candidates, 4),
        explanation: `Адрес сети ${info.network} служебный. Первый адрес, который можно назначить узлу или шлюзу, — ${info.first}.`,
        stepFormula: `${info.network} + 1 = ${info.first}`,
        isMonoOptions: true,
        supportsManualInput: true,
        manualPlaceholder: 'Например, 10.20.4.65',
      };
    }

    case 'last-host': {
      const correct = info.last;
      const candidates = [
        info.broadcast,
        info.first,
        info.network,
        intToIp((ipToInt(info.last) - 1) >>> 0),
      ];
      return {
        mode,
        question: `Укажите последний рабочий IP-адрес хоста в подсети ${ip}/${prefix}:`,
        hint: `Последний рабочий адрес = broadcast − 1.`,
        correctAnswer: correct,
        options: uniqueOptions(correct, candidates, 4),
        explanation: `Адрес ${info.broadcast} зарезервирован под broadcast. Последний рабочий адрес для хоста — ${info.last}.`,
        stepFormula: `${info.broadcast} − 1 = ${info.last}`,
        isMonoOptions: true,
        supportsManualInput: true,
        manualPlaceholder: 'Например, 10.20.4.126',
      };
    }

    case 'same-subnet': {
      const isSame = Math.random() > 0.5;
      const ipVal = ipToInt(ip);
      const firstVal = ipToInt(info.first);
      const lastVal = ipToInt(info.last);
      const secondIp = isSame
        ? intToIp(ipVal === firstVal ? lastVal : firstVal)
        : intToIp((bcastInt + 2) >>> 0);
      const correct = isSame ? 'Да, в одной подсети' : 'Нет, в разных подсетях';
      return {
        mode,
        question: `Находятся ли адреса ${ip} и ${secondIp} в одной подсети с маской /${prefix}?`,
        hint:
          prefix % 8 === 0
            ? `Сверьте первые ${prefix / 8} октета у обоих адресов.`
            : `Сравните границы подсети (октет №${info.stepOctet}, шаг ${info.stepSize}) для обоих адресов.`,
        correctAnswer: correct,
        options: ['Да, в одной подсети', 'Нет, в разных подсетях'],
        explanation: isSame
          ? `Оба адреса попадают в блок ${info.network}/${prefix} (рабочие адреса ${info.first} – ${info.last}).`
          : `Адрес ${ip} принадлежит ${info.network}/${prefix}, а ${secondIp} лежит уже в другой подсети (${subnetCalc(secondIp, prefix)!.network}/${prefix}).`,
        stepFormula: `Блок отправителя: ${info.network} – ${info.broadcast}`,
        isMonoOptions: false,
        supportsManualInput: false,
      };
    }

    case 'gateway-or-direct': {
      const isDirect = Math.random() > 0.5;
      const ipVal = ipToInt(ip);
      const firstVal = ipToInt(info.first);
      const lastVal = ipToInt(info.last);
      const targetIp = isDirect
        ? intToIp(ipVal === firstVal ? lastVal : firstVal)
        : intToIp((bcastInt + 3) >>> 0);
      const correct = isDirect ? 'Напрямую через коммутатор (L2, без шлюза)' : 'Через шлюз по умолчанию (L3)';
      return {
        mode,
        question: `Хост ${ip}/${prefix} отправляет пакет на ${targetIp}. Как пойдёт доставка?`,
        hint: `Проверьте, входит ли ${targetIp} в локальную подсеть ${info.network}/${prefix}.`,
        correctAnswer: correct,
        options: ['Напрямую через коммутатор (L2, без шлюза)', 'Через шлюз по умолчанию (L3)'],
        explanation: isDirect
          ? `Узел ${targetIp} находится в вашей же подсети ${info.network}/${prefix}. ПК узнаёт его MAC по ARP и отправляет кадр напрямую — шлюз не участвует.`
          : `Узел ${targetIp} вне подсети ${info.network}/${prefix}. Кадр отправляется на MAC шлюза по умолчанию, чтобы маршрутизатор передал пакет дальше.`,
        stepFormula: `Локальный блок: ${info.network}/${prefix}`,
        isMonoOptions: false,
        supportsManualInput: false,
      };
    }
  }
}

export function generateIpv4Task(mode: Ipv4PracticeMode, previousQuestion?: string): Ipv4Task {
  for (let attempt = 0; attempt < 12; attempt++) {
    const task = generateSingleIpv4Task(mode);
    if (!previousQuestion || task.question !== previousQuestion) return task;
  }
  return generateSingleIpv4Task(mode);
}

export function checkIpv4ManualAnswer(task: Ipv4Task, rawInput: string): boolean {
  const cleaned = rawInput.trim().replace(/\s+/g, '');
  if (!cleaned) return false;
  if (task.mode === 'mask-to-cidr') {
    const normalized = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
    return normalized === task.correctAnswer;
  }
  if (task.mode === 'step') {
    return cleaned === task.correctAnswer;
  }
  // Allow IP/prefix if user enters e.g. "10.20.4.64/26" for network question
  const stripped = cleaned.split('/')[0];
  return stripped === task.correctAnswer;
}

/* ============================================================================
 * WILDCARD & ACL / OSPF ENGINE (LEVELS 1-3 + LIVE BITWISE TESTER)
 * ============================================================================ */

export function evaluateWildcardMatch(
  networkRaw: string,
  wildcardRaw: string,
  packetRaw: string
): WildcardEvaluation {
  const net = parseIpv4(networkRaw);
  const wc = parseIpv4(wildcardRaw);
  const pkt = parseIpv4(packetRaw);
  if (!net || !wc || !pkt) {
    return {
      valid: false,
      error: 'Укажите три корректных IPv4-адреса: базовый адрес правила, Wildcard-маску и адрес пакета.',
      matched: false,
      isContiguous: true,
      contiguousPrefix: null,
      octets: [],
      iosAclLine: '',
      ospfLine: '',
      summary: '',
    };
  }

  const netInt = ipToInt(net.join('.'));
  const wcInt = ipToInt(wc.join('.'));
  const pktInt = ipToInt(pkt.join('.'));

  // Detect contiguous wildcard (0s followed by 1s -> inverted is valid CIDR mask)
  const invMask = (~wcInt) >>> 0;
  let contiguousPrefix: number | null = null;
  for (let p = 0; p <= 32; p++) {
    if (maskInt(p) === invMask) {
      contiguousPrefix = p;
      break;
    }
  }
  const isContiguous = contiguousPrefix !== null;

  const octets: WildcardOctetComparison[] = [0, 1, 2, 3].map((idx) => {
    const nB = net[idx].toString(2).padStart(8, '0');
    const wB = wc[idx].toString(2).padStart(8, '0');
    const pB = pkt[idx].toString(2).padStart(8, '0');
    const bitStates: ('match' | 'ignore' | 'mismatch')[] = [];
    let octetOk = true;
    for (let b = 0; b < 8; b++) {
      if (wB[b] === '1') {
        bitStates.push('ignore');
      } else if (nB[b] === pB[b]) {
        bitStates.push('match');
      } else {
        bitStates.push('mismatch');
        octetOk = false;
      }
    }
    return {
      octetIndex: idx + 1,
      netDec: net[idx],
      wcDec: wc[idx],
      pktDec: pkt[idx],
      netBits: nB,
      wcBits: wB,
      pktBits: pB,
      matched: octetOk,
      bitStates,
    };
  });

  const matched = ((pktInt & (~wcInt >>> 0)) >>> 0) === ((netInt & (~wcInt >>> 0)) >>> 0);
  const netStr = net.join('.');
  const wcStr = wc.join('.');
  const iosAclLine = `permit ip ${netStr} ${wcStr} any`;
  const ospfLine = `network ${netStr} ${wcStr} area 0`;
  const summary = matched
    ? `MATCH · Все контролируемые биты (где Wildcard = 0) у пакета ${pkt.join('.')} совпали с правилом ${netStr} ${wcStr}.`
    : `NO MATCH · Есть расхождение в битах, где Wildcard = 0 (см. выделенные позиции ниже).`;

  return {
    valid: true,
    matched,
    isContiguous,
    contiguousPrefix,
    octets,
    iosAclLine,
    ospfLine,
    summary,
  };
}

const WILDCARD_L1_POOL: readonly { prefix: number; label: string }[] = [
  { prefix: 8, label: 'RFC 1918 /8 (10.0.0.0/8)' },
  { prefix: 10, label: 'CGNAT /10 (100.64.0.0/10)' },
  { prefix: 12, label: 'RFC 1918 /12 (172.16.0.0/12)' },
  { prefix: 16, label: 'RFC 1918 /16 (192.168.0.0/16)' },
  { prefix: 20, label: 'Региональный агрегат /20' },
  { prefix: 22, label: 'Филиал /22 (10.40.4.0/22)' },
  { prefix: 23, label: 'Агрегат двух /24 (/23)' },
  { prefix: 24, label: 'Офисный VLAN /24' },
  { prefix: 25, label: 'Половина /24 (/25)' },
  { prefix: 26, label: 'Отдел на 62 хоста /26' },
  { prefix: 27, label: 'Камеры /27 (30 хостов)' },
  { prefix: 28, label: 'Сегмент DMZ /28' },
  { prefix: 29, label: 'Транзит /29 (6 хостов)' },
  { prefix: 30, label: 'P2P-линк /30' },
];

const WILDCARD_L2_POOL: readonly {
  net: string;
  wc: string;
  pkt: string;
  context: string;
  explanation: string;
}[] = [
  {
    net: '172.16.0.0',
    wc: '0.15.255.255',
    pkt: '172.31.200.5',
    context: 'Входящий WAN-ACL LAB-WAN-IN (блок RFC 1918 /12)',
    explanation: 'Wildcard 0.15.255.255 проверяет 1-й октет (172) и 4 старших бита 2-го октета (диапазон 16–31). 31 попадает в 16–31 → MATCH.',
  },
  {
    net: '172.16.0.0',
    wc: '0.15.255.255',
    pkt: '172.32.1.10',
    context: 'Входящий WAN-ACL LAB-WAN-IN (блок RFC 1918 /12)',
    explanation: 'Во 2-м октете 16 = 00010000, а 32 = 00100000 — старшие 4 бита не совпали (правило покрывает только 172.16–172.31) → NO MATCH.',
  },
  {
    net: '100.64.0.0',
    wc: '0.63.255.255',
    pkt: '100.120.5.2',
    context: 'Фильтр CGNAT (100.64.0.0/10) на внешнем интерфейсе',
    explanation: 'Wildcard 0.63.255.255 фиксирует два старших бита 2-го октета (64–127). 120 лежит внутри 64–127 → MATCH.',
  },
  {
    net: '100.64.0.0',
    wc: '0.63.255.255',
    pkt: '100.128.0.1',
    context: 'Фильтр CGNAT (100.64.0.0/10) на внешнем интерфейсе',
    explanation: '128 = 10000000, тогда как правило требует 01xxxxxx (64–127). Пакет не подпадает под правило → NO MATCH.',
  },
  {
    net: '10.40.4.0',
    wc: '0.0.3.255',
    pkt: '10.40.7.99',
    context: 'OSPF network 10.40.4.0 0.0.3.255 area 10 (агрегат /22)',
    explanation: 'В 3-м октете Wildcard = 3 (00000011) разрешает младшие 2 бита: 4, 5, 6, 7. Значение 7 входит в диапазон → MATCH.',
  },
  {
    net: '10.40.4.0',
    wc: '0.0.3.255',
    pkt: '10.40.8.1',
    context: 'OSPF network 10.40.4.0 0.0.3.255 area 10 (агрегат /22)',
    explanation: 'Блок 10.40.4.0/22 охватывает 3-й октет 4..7. Значение 8 (00001000) меняет проверяемый бит → NO MATCH.',
  },
  {
    net: '10.20.4.64',
    wc: '0.0.0.63',
    pkt: '10.20.4.126',
    context: 'ACL серверного сегмента 10.20.4.64/26',
    explanation: 'Wildcard 63 в 4-м октете покрывает 64..127. Хост .126 лежит в этой подсети → MATCH.',
  },
  {
    net: '10.20.4.64',
    wc: '0.0.0.63',
    pkt: '10.20.4.129',
    context: 'ACL серверного сегмента 10.20.4.64/26',
    explanation: '129 = 10000001, а 64 = 01000000 — два старших контролируемых бита 4-го октета не совпали → NO MATCH.',
  },
];

const WILDCARD_L3_POOL: readonly {
  net: string;
  wc: string;
  pkt: string;
  context: string;
  explanation: string;
}[] = [
  {
    net: '10.20.0.1',
    wc: '0.0.255.0',
    pkt: '10.20.47.1',
    context: 'Несмежная Wildcard: разрешить SSH только к шлюзам .1 во всех /24 подсетях 10.20.x.1',
    explanation: '3-й октет Wildcard = 255 (любой VLAN 0..255), а 4-й октет Wildcard = 0 (строго .1). У 10.20.47.1 четвёртый октет равен 1 → MATCH.',
  },
  {
    net: '10.20.0.1',
    wc: '0.0.255.0',
    pkt: '10.20.47.2',
    context: 'Несмежная Wildcard: только шлюзы .1 во всех /24 подсетях 10.20.x.1',
    explanation: '4-й октет Wildcard = 0 требует точного совпадения .1, но у пакета .2 → NO MATCH.',
  },
  {
    net: '192.168.0.0',
    wc: '0.0.254.255',
    pkt: '192.168.14.55',
    context: 'Несмежная Wildcard: только ЧЁТНЫЕ /24 подсети (младший бит 3-го октета зафиксирован в 0)',
    explanation: '254 = 11111110: проверяется только младший бит 3-го октета (должен быть 0 = чётное число). 14 чётное → MATCH.',
  },
  {
    net: '192.168.0.0',
    wc: '0.0.254.255',
    pkt: '192.168.15.55',
    context: 'Несмежная Wildcard: только ЧЁТНЫЕ /24 подсети (0.0.254.255)',
    explanation: '254 = 11111110 фиксирует младший бит 3-го октета равным 0. У 15 младший бит равен 1 (нечётное) → NO MATCH.',
  },
  {
    net: '192.168.1.0',
    wc: '0.0.254.255',
    pkt: '192.168.23.10',
    context: 'Несмежная Wildcard: только НЕЧЁТНЫЕ /24 подсети (192.168.1.0 0.0.254.255)',
    explanation: 'В базовом адресе младший бит 3-го октета равен 1, в Wildcard = 0 (проверяется). 23 нечётное (младший бит 1) → MATCH.',
  },
  {
    net: '10.50.0.0',
    wc: '0.0.252.255',
    pkt: '10.50.12.8',
    context: 'Несмежная Wildcard: каждая 4-я подсеть /24 (3-й октет кратен 4: 0, 4, 8, 12...)',
    explanation: '252 = 11111100 фиксирует два младших бита 3-го октета в 00 (кратность 4). 12 делится на 4 без остатка → MATCH.',
  },
  {
    net: '10.50.0.0',
    wc: '0.0.252.255',
    pkt: '10.50.10.8',
    context: 'Несмежная Wildcard: каждая 4-я подсеть /24 (10.50.0.0 0.0.252.255)',
    explanation: '252 = 11111100 требует 00 в двух младших битах 3-го октета. 10 = 00001010 не кратно 4 → NO MATCH.',
  },
];

export function generateWildcardTask(level: WildcardLevel, prevQuestion?: string): WildcardTask {
  for (let attempt = 0; attempt < 12; attempt++) {
    let task: WildcardTask;
    if (level === 1) {
      const pick = WILDCARD_L1_POOL[Math.floor(Math.random() * WILDCARD_L1_POOL.length)];
      const mask = maskText(pick.prefix);
      const wc = wildcardText(pick.prefix);
      task = {
        level: 1,
        kind: 'to-wildcard',
        question: `Запишите обратную маску (Wildcard) для ${pick.label} — маска ${mask}:`,
        hint: `Вычтите каждый октет маски ${mask} из 255.255.255.255.`,
        correctAnswer: wc,
        explanation: `255.255.255.255 − ${mask} = ${wc}. Это значение используется в Cisco IOS ACL и OSPF network.`,
        formula: `/${pick.prefix} → маска ${mask} → wildcard ${wc}`,
      };
    } else {
      const pool = level === 2 ? WILDCARD_L2_POOL : WILDCARD_L3_POOL;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      const ev = evaluateWildcardMatch(pick.net, pick.wc, pick.pkt);
      task = {
        level,
        kind: 'match-check',
        question: `Сработает ли правило «${pick.net} ${pick.wc}» для пакета с адресом ${pick.pkt}?`,
        hint:
          level === 2
            ? 'Определите диапазон октета, в котором Wildcard не равен 0 и не равен 255: шаг = Wildcard + 1.'
            : 'Переведите контрольный октет Wildcard в двоичный вид: где стоит 0 — бит пакета обязан совпасть с правилом.',
        correctAnswer: ev.matched ? 'MATCH' : 'NO MATCH',
        networkIp: pick.net,
        wildcardIp: pick.wc,
        packetIp: pick.pkt,
        iosPreview: `${pick.context}\npermit ip ${pick.net} ${pick.wc} any`,
        explanation: pick.explanation,
      };
    }
    if (!prevQuestion || task.question !== prevQuestion) return task;
  }
  return generateWildcardTask(level);
}

/* ============================================================================
 * LPM (LONGEST PREFIX MATCH) ROUTING ENGINE
 * ============================================================================ */

interface RawLpmScenario {
  id: string;
  title: string;
  context: string;
  targetIp: string;
  routes: { cidr: string; nextHop: string; iface: string; proto: string; note?: string }[];
  hint: string;
  explanation: string;
}

const LPM_SCENARIOS: readonly RawLpmScenario[] = [
  {
    id: 'lpm-docker-vpn',
    title: 'Коллизия Docker и корпоративного VPN (§ 5.4)',
    context: 'На ноутбуке разработчика поднят корпоративный VPN и локальный Docker. Пакет идёт на внутренний сервер 172.17.5.20.',
    targetIp: '172.17.5.20',
    routes: [
      { cidr: '0.0.0.0/0', nextHop: '192.168.1.1', iface: 'wlan0', proto: 'DHCP' },
      { cidr: '10.40.0.0/16', nextHop: '10.99.0.1', iface: 'tun0', proto: 'VPN' },
      { cidr: '172.16.0.0/12', nextHop: '10.99.0.1', iface: 'tun0', proto: 'VPN' },
      { cidr: '172.17.0.0/16', nextHop: 'directly connected', iface: 'docker0', proto: 'Kernel' },
    ],
    hint: 'Проверьте, какие строки вообще охватывают 172.17.5.20, а затем сравните длину их префиксов.',
    explanation: 'Под 172.17.5.20 подходят три строки: /0, /12 (tun0) и /16 (docker0). По правилу Longest Prefix Match побеждает самая длинная маска /16 → пакет перехватывает локальный мост docker0.',
  },
  {
    id: 'lpm-abr-null0',
    title: 'Защита от петли через Null0 на ABR (§ 5.3)',
    context: 'Пограничный маршрутизатор филиала анонсирует агрегат 10.40.4.0/22 и защищён discard-маршрутом. Пришёл пакет на незанятый 10.40.7.55.',
    targetIp: '10.40.7.55',
    routes: [
      { cidr: '0.0.0.0/0', nextHop: '203.0.113.1', iface: 'Gi0/0', proto: 'OSPF E2' },
      { cidr: '10.40.4.0/22', nextHop: 'Null0', iface: 'Null0', proto: 'Static (discard)' },
      { cidr: '10.40.4.0/24', nextHop: 'directly connected', iface: 'Vlan10', proto: 'Connected' },
      { cidr: '10.40.5.0/24', nextHop: 'directly connected', iface: 'Vlan20', proto: 'Connected' },
      { cidr: '10.40.6.0/25', nextHop: 'directly connected', iface: 'Vlan30', proto: 'Connected' },
    ],
    hint: 'Входит ли .7.55 в 10.40.4.0/22? Сравните его маску с маршрутом по умолчанию 0.0.0.0/0.',
    explanation: 'Блок 10.40.4.0/22 покрывает 3-й октет 4..7. Ни один конкретный /24 или /25 для .7 не задан, поэтому /22 → Null0 перебивает 0.0.0.0/0 и безопасно отбрасывает пакет, разрывая петлю.',
  },
  {
    id: 'lpm-abr-specific-wins',
    title: 'Конкретный VLSM-сегмент внутри агрегата с Null0 (§ 5.3)',
    context: 'Тот же маршрутизатор филиала с защитным 10.40.4.0/22 → Null0. Пакет адресован в серверную на 10.40.6.140.',
    targetIp: '10.40.6.140',
    routes: [
      { cidr: '0.0.0.0/0', nextHop: '203.0.113.1', iface: 'Gi0/0', proto: 'OSPF' },
      { cidr: '10.40.4.0/22', nextHop: 'Null0', iface: 'Null0', proto: 'Discard' },
      { cidr: '10.40.6.0/25', nextHop: 'directly connected', iface: 'Vlan30', proto: 'Connected' },
      { cidr: '10.40.6.128/26', nextHop: 'directly connected', iface: 'Vlan31', proto: 'Connected' },
      { cidr: '10.40.6.192/27', nextHop: 'directly connected', iface: 'Vlan32', proto: 'Connected' },
    ],
    hint: 'Определите, в какой диапазон 4-го октета попадает .140: 0–127 (/25), 128–191 (/26) или 192–223 (/27).',
    explanation: '10.40.6.128/26 покрывает 128..191. Маска /26 длиннее /22 (Null0) и /0, поэтому пакет штатно доставляется в Vlan31.',
  },
  {
    id: 'lpm-host-route-32',
    title: 'Точечный host-маршрут /32 поверх корпоративной /24',
    context: 'Для одного узла мониторинга 10.20.4.50 прописан выделенный маршрут через резервный шлюз.',
    targetIp: '10.20.4.50',
    routes: [
      { cidr: '10.0.0.0/8', nextHop: '10.255.0.1', iface: 'eth0', proto: 'BGP' },
      { cidr: '10.20.4.0/24', nextHop: '10.20.4.1', iface: 'eth1', proto: 'OSPF' },
      { cidr: '10.20.4.0/26', nextHop: '10.20.4.62', iface: 'eth2', proto: 'Static' },
      { cidr: '10.20.4.50/32', nextHop: '10.255.1.2', iface: 'tun1', proto: 'Static' },
    ],
    hint: 'Все четыре строки охватывают 10.20.4.50 — какая длина маски максимальна в IPv4?',
    explanation: 'Все четыре префикса (/8, /24, /26, /32) совпали, но host-маршрут /32 всегда имеет высший приоритет LPM — трафик пойдёт в tun1.',
  },
  {
    id: 'lpm-vlsm-boundaries',
    title: 'Соседние VLSM-подсети внутри 10.20.4.0/24',
    context: 'Маршрутизатор держит нарезку из § 5.3 и отправляет пакет на камеру 10.20.4.198.',
    targetIp: '10.20.4.198',
    routes: [
      { cidr: '0.0.0.0/0', nextHop: '198.51.100.1', iface: 'wan0', proto: 'Static' },
      { cidr: '10.20.4.0/25', nextHop: 'directly connected', iface: 'Vlan10 (Офис)', proto: 'Connected' },
      { cidr: '10.20.4.128/26', nextHop: 'directly connected', iface: 'Vlan20 (Серверы)', proto: 'Connected' },
      { cidr: '10.20.4.192/27', nextHop: 'directly connected', iface: 'Vlan30 (Камеры)', proto: 'Connected' },
      { cidr: '10.20.4.224/30', nextHop: 'directly connected', iface: 'Gi0/2 (P2P)', proto: 'Connected' },
    ],
    hint: 'Проверьте границы: /25 = .0–.127, /26 = .128–.191, /27 = .192–.223, /30 = .224–.227.',
    explanation: 'Адрес .198 лежит в диапазоне .192–.223 → срабатывает 10.20.4.192/27 (Vlan30), который длиннее 0.0.0.0/0.',
  },
  {
    id: 'lpm-tailscale-cgnat',
    title: 'Оверлей CGNAT (100.64/10) против шлюза по умолчанию',
    context: 'На сервере запущен mesh-VPN Tailscale, использующий RFC 6598. Приложение обращается к 100.105.4.12.',
    targetIp: '100.105.4.12',
    routes: [
      { cidr: '0.0.0.0/0', nextHop: '192.168.10.1', iface: 'eth0', proto: 'DHCP' },
      { cidr: '100.64.0.0/10', nextHop: 'directly connected', iface: 'tailscale0', proto: 'Overlay' },
      { cidr: '100.128.0.0/10', nextHop: '192.168.10.1', iface: 'eth0', proto: 'Static' },
      { cidr: '192.168.10.0/24', nextHop: 'directly connected', iface: 'eth0', proto: 'Connected' },
    ],
    hint: 'Вспомните границы второго октета у 100.64.0.0/10: от 64 до 127.',
    explanation: '105 входит в 64..127, значит 100.64.0.0/10 совпадает и побеждает 0.0.0.0/0 — пакет уходит в туннель tailscale0.',
  },
  {
    id: 'lpm-default-fallback',
    title: 'Выход в Интернет через маршрут по умолчанию',
    context: 'Корпоративный шлюз отправляет DNS-запрос на 1.1.1.1.',
    targetIp: '1.1.1.1',
    routes: [
      { cidr: '0.0.0.0/0', nextHop: '203.0.113.1', iface: 'wan0', proto: 'Static' },
      { cidr: '10.0.0.0/8', nextHop: '10.0.0.1', iface: 'lan0', proto: 'OSPF' },
      { cidr: '172.16.0.0/12', nextHop: '10.0.0.2', iface: 'tun0', proto: 'VPN' },
      { cidr: '192.168.0.0/16', nextHop: '192.168.1.1', iface: 'lan1', proto: 'Connected' },
    ],
    hint: 'Ни один из частных блоков не начинается с 1.x.x.x.',
    explanation: '1.1.1.1 не совпадает ни с одним частным префиксом — единственная подходящая строка это 0.0.0.0/0 через wan0.',
  },
  {
    id: 'lpm-metric-trap',
    title: 'Ловушка: короткая маска Connected vs длинная маска Static',
    context: 'На маршрутизаторе есть /16 через прямое подключение и более точный статический /24 на транзитный шлюз. Пакет на 172.20.14.9.',
    targetIp: '172.20.14.9',
    routes: [
      { cidr: '0.0.0.0/0', nextHop: '203.0.113.1', iface: 'wan0', proto: 'Static' },
      { cidr: '172.20.0.0/16', nextHop: 'directly connected', iface: 'eth0', proto: 'Connected (AD 0)' },
      { cidr: '172.20.14.0/24', nextHop: '172.20.0.254', iface: 'eth1', proto: 'Static (AD 1)' },
      { cidr: '172.20.15.0/24', nextHop: '172.20.0.253', iface: 'eth2', proto: 'OSPF (AD 110)' },
    ],
    hint: 'Внимание: административная дистанция (AD) сравнивается ТОЛЬКО для одинаковых префиксов! При разных масках всегда решает LPM.',
    explanation: 'Даже несмотря на AD 0 у Connected /16, при разных длинах префикса маршрутизатор ВСЕГДА выбирает более длинную маску — 172.20.14.0/24 через eth1.',
  },
];

function hydrateLpmScenario(raw: RawLpmScenario): LpmTask {
  const targetInt = ipToInt(raw.targetIp);
  const routes: LpmRouteEntry[] = raw.routes.map((r, idx) => {
    const [base, lenStr] = r.cidr.split('/');
    const prefix = Number(lenStr);
    return {
      id: `${raw.id}-r${idx}`,
      cidr: r.cidr,
      networkInt: (ipToInt(base) & maskInt(prefix)) >>> 0,
      prefix,
      nextHop: r.nextHop,
      iface: r.iface,
      proto: r.proto,
      note: r.note,
    };
  });

  const matches = routes.filter((r) => ((targetInt & maskInt(r.prefix)) >>> 0) === r.networkInt);
  matches.sort((a, b) => b.prefix - a.prefix);
  const winner = matches[0];

  return {
    id: raw.id,
    title: raw.title,
    context: raw.context,
    targetIp: raw.targetIp,
    routes,
    winnerId: winner.id,
    matchingIds: matches.map((m) => m.id),
    explanation: raw.explanation,
    hint: raw.hint,
  };
}

export function getLpmDeck(): LpmTask[] {
  return shuffled(LPM_SCENARIOS).map(hydrateLpmScenario);
}

/* ============================================================================
 * IPv6 MATH, MULTI-PREFIX INSPECTOR, EUI-64, PREFIX SLICER & NO-REPEAT SERIES
 * ============================================================================ */

export function expandIpv6(addr: string): string | null {
  const clean = addr.trim().toLowerCase().split('/')[0];
  if (!clean || !/^[0-9a-f:]+$/.test(clean) || clean.split('::').length > 2) return null;
  const halves = clean.split('::');
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  if ([...left, ...right].some((x) => !/^[0-9a-f]{1,4}$/.test(x))) return null;
  const missing = 8 - left.length - right.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  return [...left, ...(halves.length === 2 ? Array(missing).fill('0') : []), ...right]
    .map((x) => x.padStart(4, '0'))
    .join(':');
}

export function compressIpv6(addr: string): string | null {
  const full = expandIpv6(addr);
  if (!full) return null;
  const parts = full.split(':').map((x) => x.replace(/^0+(?=[0-9a-f])/, ''));
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  for (let i = 0; i <= parts.length; i++) {
    if (i < parts.length && parts[i] === '0') {
      if (curStart < 0) curStart = i;
    } else if (curStart >= 0) {
      const len = i - curStart;
      if (len >= 2 && len > bestLen) {
        bestStart = curStart;
        bestLen = len;
      }
      curStart = -1;
    }
  }
  if (bestStart >= 0) {
    const before = parts.slice(0, bestStart).join(':');
    const after = parts.slice(bestStart + bestLen).join(':');
    return `${before}::${after}`;
  }
  return parts.join(':');
}

export function ipv6ToBigInt(addr: string): bigint | null {
  const full = expandIpv6(addr);
  if (!full) return null;
  return BigInt('0x' + full.replace(/:/g, ''));
}

export function bigIntToIpv6Full(val: bigint): string {
  const hex = val.toString(16).padStart(32, '0');
  const groups: string[] = [];
  for (let i = 0; i < 32; i += 4) {
    groups.push(hex.slice(i, i + 4));
  }
  return groups.join(':');
}

export function networkOfIpv6(addr: string, prefixLen: number): string | null {
  const big = ipv6ToBigInt(addr);
  if (big === null) return null;
  const clamped = Math.max(0, Math.min(128, Math.round(prefixLen)));
  const shift = BigInt(128 - clamped);
  const net = clamped === 0 ? 0n : (big >> shift) << shift;
  const short = compressIpv6(bigIntToIpv6Full(net));
  return short ? `${short}/${clamped}` : null;
}

export function prefix64Of(addr: string): string | null {
  return networkOfIpv6(addr, 64);
}

export function samePrefix64(given: string, expected: string): boolean {
  const a = given.trim().split('/');
  const b = expected.trim().split('/');
  if (a.length !== 2 || b.length !== 2 || a[1] !== b[1]) return false;
  const ea = expandIpv6(a[0]);
  const eb = expandIpv6(b[0]);
  return ea !== null && eb !== null && ea === eb;
}

export function inspectIpv6(raw: string, overridePrefix?: number): Ipv6Inspection {
  const trimmed = raw.trim();
  const slashParts = trimmed.split('/');
  let prefixLength = overridePrefix ?? 64;
  if (slashParts.length === 2 && /^\d{1,3}$/.test(slashParts[1].trim())) {
    const parsedLen = Number(slashParts[1].trim());
    if (parsedLen >= 0 && parsedLen <= 128) prefixLength = parsedLen;
  }

  const full = expandIpv6(trimmed);
  if (!full) {
    return {
      valid: false,
      error: 'Введите корректный IPv6-адрес (до 8 hex-групп по 16 бит, допускается один :: и опциональный /префикс).',
      input: raw,
      prefixLength,
      expanded: '',
      compressed: '',
      hextets: [],
      prefix64: '',
      networkAtPrefix: '',
      typeName: '',
      typeRange: '',
      typeNote: '',
      prefixNote: '',
    };
  }

  const hextets = full.split(':');
  const compressed = compressIpv6(full)!;
  const p64 = prefix64Of(full)!;
  const networkAtPrefix = networkOfIpv6(full, prefixLength)!;
  const first16 = parseInt(hextets[0], 16);

  let typeName = 'Специальный / зарезервированный';
  let typeRange = '—';
  let typeNote = 'Диапазон вне основных рабочих пространств IPv6.';

  if (full === '0000:0000:0000:0000:0000:0000:0000:0001') {
    typeName = 'Loopback';
    typeRange = '::1/128';
    typeNote = 'Адрес петли обратной связи внутри хоста, прямой аналог 127.0.0.1 в IPv4.';
  } else if (full === '0000:0000:0000:0000:0000:0000:0000:0000') {
    typeName = 'Unspecified';
    typeRange = '::/128';
    typeNote = 'Неопределённый адрес (аналог 0.0.0.0), используется как источник при DAD до назначения адреса.';
  } else if (hextets[0] === '2001' && hextets[1] === '0db8') {
    typeName = 'Documentation (Global Unicast)';
    typeRange = '2001:db8::/32';
    typeNote = 'Официальный документационный блок RFC 3849 внутри 2000::/3 — для примеров и стендов, в Интернете не маршрутизируется.';
  } else if ((first16 & 0xe000) === 0x2000) {
    typeName = 'Global Unicast (GUA)';
    typeRange = '2000::/3';
    typeNote = 'Публичный маршрутизируемый в Интернете IPv6-адрес.';
  } else if ((first16 & 0xffc0) === 0xfe80) {
    typeName = 'Link-Local';
    typeRange = 'fe80::/10';
    typeNote = 'Обязательный адрес на каждом IPv6-интерфейсе. Действует только в пределах одного L2-канала.';
  } else if ((first16 & 0xfe00) === 0xfc00) {
    typeName = 'Unique Local (ULA)';
    typeRange = 'fc00::/7 (обычно fd00::/8)';
    typeNote = 'Внутренний локальный адрес организации, аналог частных сетей RFC 1918 в IPv4.';
  } else if ((first16 & 0xff00) === 0xff00) {
    typeName = 'Multicast';
    typeRange = 'ff00::/8';
    typeNote = 'Групповой адрес (ff02::1 — все узлы канала, ff02::2 — все маршрутизаторы). Broadcast в IPv6 отсутствует.';
  }

  const prefixNote =
    prefixLength === 48
      ? 'Стандартный корпоративный сайт (/48): 65 536 подсетей /64 или 256 площадок /56.'
      : prefixLength === 56
      ? 'Филиал или домашнее подключение (/56): ровно 256 стандартных подсетей /64.'
      : prefixLength === 64
      ? 'Стандартная локальная подсеть (VLAN / SLAAC): 64 бита сети + 64 бита Interface ID.'
      : prefixLength === 127
      ? 'Межмаршрутизаторный P2P-линк по RFC 6164 (/127): 2 адреса, защита от Neighbor Cache exhaustion.'
      : prefixLength === 128
      ? 'Одиночный host-маршрут / loopback (/128), аналог /32 в IPv4.'
      : `Произвольная граница префикса /${prefixLength}: обнуляются младшие ${128 - prefixLength} бит.`;

  return {
    valid: true,
    input: trimmed,
    prefixLength,
    expanded: full,
    compressed,
    hextets,
    prefix64: p64,
    networkAtPrefix,
    typeName,
    typeRange,
    typeNote,
    prefixNote,
  };
}

export function computeEui64(macRaw: string, prefix64Raw?: string): Eui64Result {
  const cleanHex = macRaw.trim().toLowerCase().replace(/[^0-9a-f]/g, '');
  if (cleanHex.length !== 12) {
    return {
      valid: false,
      error: 'Введите MAC-адрес из 12 hex-символов (например, 00:1a:2b:3c:4d:5e или 021c.7e12.3456).',
      normalizedMac: '',
      oui: '',
      nic: '',
      inserted: '',
      firstByteBefore: '',
      firstByteAfter: '',
      firstByteHexBefore: '',
      firstByteHexAfter: '',
      interfaceId: '',
      linkLocal: '',
      globalAddress: null,
    };
  }

  const bytes: number[] = [];
  for (let i = 0; i < 12; i += 2) bytes.push(parseInt(cleanHex.slice(i, i + 2), 16));
  const hexBytes = bytes.map((b) => b.toString(16).padStart(2, '0'));
  const normalizedMac = hexBytes.join(':');
  const oui = hexBytes.slice(0, 3).join(':');
  const nic = hexBytes.slice(3, 6).join(':');

  const insertedBytes = [bytes[0], bytes[1], bytes[2], 0xff, 0xfe, bytes[3], bytes[4], bytes[5]];
  const inserted = insertedBytes.map((b) => b.toString(16).padStart(2, '0')).join(':');

  const flippedFirst = bytes[0] ^ 0x02;
  const euiBytes = [flippedFirst, bytes[1], bytes[2], 0xff, 0xfe, bytes[3], bytes[4], bytes[5]];
  const h1 = ((euiBytes[0] << 8) | euiBytes[1]).toString(16).padStart(4, '0');
  const h2 = ((euiBytes[2] << 8) | euiBytes[3]).toString(16).padStart(4, '0');
  const h3 = ((euiBytes[4] << 8) | euiBytes[5]).toString(16).padStart(4, '0');
  const h4 = ((euiBytes[6] << 8) | euiBytes[7]).toString(16).padStart(4, '0');

  const interfaceId = [h1, h2, h3, h4].map((h) => h.replace(/^0+(?=[0-9a-f])/, '')).join(':');
  const linkLocal = compressIpv6(`fe80:0000:0000:0000:${h1}:${h2}:${h3}:${h4}`)!;

  let globalAddress: string | null = null;
  if (prefix64Raw && prefix64Raw.trim()) {
    const expPrefix = expandIpv6(prefix64Raw.trim());
    if (expPrefix) {
      const p4 = expPrefix.split(':').slice(0, 4).join(':');
      globalAddress = compressIpv6(`${p4}:${h1}:${h2}:${h3}:${h4}`);
    }
  }

  return {
    valid: true,
    normalizedMac,
    oui,
    nic,
    inserted,
    firstByteBefore: bytes[0].toString(2).padStart(8, '0'),
    firstByteAfter: flippedFirst.toString(2).padStart(8, '0'),
    firstByteHexBefore: hexBytes[0],
    firstByteHexAfter: flippedFirst.toString(16).padStart(2, '0'),
    interfaceId,
    linkLocal,
    globalAddress,
  };
}

export function sliceIpv6Prefix(baseAddrRaw: string, basePrefix: number, targetPrefix: number): Ipv6SliceResult {
  const big = ipv6ToBigInt(baseAddrRaw);
  if (big === null || targetPrefix <= basePrefix || targetPrefix > 128 || basePrefix < 16) {
    return {
      valid: false,
      error: 'Введите корректный базовый префикс IPv6 и выберите целевую длину больше базовой.',
      baseNetwork: '',
      basePrefix,
      targetPrefix,
      borrowedBits: 0,
      totalSubnetsText: '0',
      firstSubnets: [],
      lastSubnet: '',
    };
  }
  const shiftBase = BigInt(128 - basePrefix);
  const netBase = (big >> shiftBase) << shiftBase;
  const borrowedBits = targetPrefix - basePrefix;
  const totalCount = 1n << BigInt(borrowedBits);
  const step = 1n << BigInt(128 - targetPrefix);

  const previewCount = totalCount < 8n ? Number(totalCount) : 8;
  const firstSubnets: string[] = [];
  for (let i = 0; i < previewCount; i++) {
    const subVal = netBase + step * BigInt(i);
    firstSubnets.push(`${compressIpv6(bigIntToIpv6Full(subVal))!}/${targetPrefix}`);
  }
  const lastVal = netBase + step * (totalCount - 1n);
  const lastSubnet = `${compressIpv6(bigIntToIpv6Full(lastVal))!}/${targetPrefix}`;

  return {
    valid: true,
    baseNetwork: `${compressIpv6(bigIntToIpv6Full(netBase))!}/${basePrefix}`,
    basePrefix,
    targetPrefix,
    borrowedBits,
    totalSubnetsText: totalCount.toLocaleString('ru-RU'),
    firstSubnets,
    lastSubnet,
  };
}

export const IPV6_PRACTICE_MODES: readonly { id: Ipv6PracticeMode; label: string }[] = [
  { id: 'compress', label: 'Сжатие (::)' },
  { id: 'expand', label: 'Развёртывание' },
  { id: 'type', label: 'Тип адреса' },
  { id: 'prefix', label: 'Префикс /64' },
  { id: 'eui64', label: 'MAC → EUI-64' },
  { id: 'subnet6', label: 'Деление /48→/64' },
  { id: 'concept', label: 'NDP · RA · SLAAC' },
];

const IPV6_COMPRESS_POOL: readonly [string, string][] = [
  ['2001:0db8:0000:0000:0000:0000:0000:0042', '2001:db8::42'],
  ['2001:0db8:1234:0000:0000:0000:0000:0001', '2001:db8:1234::1'],
  ['fe80:0000:0000:0000:021c:7eff:fe12:3456', 'fe80::21c:7eff:fe12:3456'],
  ['fd12:3456:789a:0000:0000:0000:0000:00ab', 'fd12:3456:789a::ab'],
  ['2001:0db8:0000:0001:0000:0000:0000:0009', '2001:db8:0:1::9'],
  ['2001:0db8:0000:0000:0001:0000:0000:0005', '2001:db8::1:0:0:5'],
  ['ff02:0000:0000:0000:0000:0000:0000:0002', 'ff02::2'],
  ['0000:0000:0000:0000:0000:0000:0000:0001', '::1'],
  ['2001:0db8:00a0:0000:0000:0000:0000:0010', '2001:db8:a0::10'],
  ['fd00:0010:0000:0000:0000:0000:0000:0001', 'fd00:10::1'],
  ['2001:0db8:0000:0000:0000:00ff:0000:0001', '2001:db8::ff:0:1'],
  ['fe80:0000:0000:0000:0000:0000:0000:0001', 'fe80::1'],
];

const IPV6_TYPE_POOL: readonly [string, string][] = [
  ['2001:db8:1234::10', 'Global Unicast'],
  ['2606:4700:4700::1111', 'Global Unicast'],
  ['2a02:6b8::feed:0ff', 'Global Unicast'],
  ['fe80::21c:7eff:fe12:3456', 'Link-Local'],
  ['fe80::1', 'Link-Local'],
  ['fd12:3456:789a::1', 'Unique Local'],
  ['fc00::42', 'Unique Local'],
  ['fd00:cafe:10::5', 'Unique Local'],
  ['ff02::1', 'Multicast'],
  ['ff02::2', 'Multicast'],
  ['ff05::1:3', 'Multicast'],
  ['::1', 'Loopback'],
];

const IPV6_PREFIX_POOL: readonly string[] = [
  '2001:db8:1234:5678:abcd:ef01:2345:6789',
  'fd12:3456:789a:10::25',
  '2001:db8:aa:bb:1:2:3:4',
  '2001:db8:0:40::100',
  'fd00:cafe:1:20::abcd',
  '2606:4700:4700:0:1::1111',
  '2001:db8:100:ff::9',
  'fe80::21c:7eff:fe12:3456',
  '2001:db8:abcd:0012:1111:2222:3333:4444',
  'fd42:10:20:30::77',
];

const IPV6_EUI64_MAC_POOL: readonly string[] = [
  '00:1a:2b:3c:4d:5e',
  '02:1c:7e:12:34:56',
  '52:54:00:ab:cd:ef',
  '00:0c:29:4f:11:22',
  '08:00:27:10:20:30',
  'bc:24:11:aa:bb:cc',
  'a0:36:9f:01:02:03',
  '00:50:56:9a:bc:de',
  '12:34:56:78:9a:bc',
  'de:ad:be:ef:00:01',
];

const IPV6_SUBNET6_POOL: readonly { q: string; a: string; opts: string[]; e: string }[] = [
  {
    q: 'Сколько стандартных подсетей /64 помещается в корпоративном префиксе /48?',
    a: '65 536',
    opts: ['65 536', '256', '4 096', '16'],
    e: 'Разница 64 − 48 = 16 бит (целый 4-й хекстет от 0000 до ffff), итого 2^16 = 65 536 подсетей /64.',
  },
  {
    q: 'Сколько подсетей /64 помещается в префиксе филиала /56?',
    a: '256',
    opts: ['256', '16', '65 536', '1 024'],
    e: 'Разница 64 − 56 = 8 бит (два hex-символа от 00 до ff) → 2^8 = 256 подсетей /64.',
  },
  {
    q: 'Сколько блоков филиалов /56 можно нарезать из корпоративного /48?',
    a: '256',
    opts: ['256', '16', '64', '4 096'],
    e: 'Разница 56 − 48 = 8 бит → ровно 256 блоков /56.',
  },
  {
    q: 'Сколько подсетей /64 помещается в префиксе /60?',
    a: '16',
    opts: ['16', '4', '32', '256'],
    e: 'Разница 64 − 60 = 4 бита (один hex-символ от 0 до f) → 2^4 = 16 подсетей /64.',
  },
  {
    q: 'Какой префикс рекомендует RFC 6164 для P2P-линков между маршрутизаторами в IPv6?',
    a: '/127',
    opts: ['/127', '/126', '/120', '/128'],
    e: 'RFC 6164 рекомендует /127 (два адреса на линк) — аналог /31 в IPv4, защищающий от исчерпания Neighbor Cache.',
  },
  {
    q: 'Из 2001:db8:abcd::/48 нарезали блоки /56. Каким будет второй по счёту блок (после :0000::/56)?',
    a: '2001:db8:abcd:100::/56',
    opts: [
      '2001:db8:abcd:100::/56',
      '2001:db8:abcd:1::/56',
      '2001:db8:abcd:10::/56',
      '2001:db8:abce::/56',
    ],
    e: 'Префикс /56 занимает старшие 8 бит 4-го хекстета (xx00), поэтому шаг идёт по 0100: 0000, 0100, 0200…',
  },
  {
    q: 'Сколько бит занимает один hex-символ (nibble) в IPv6 и почему сети стараются резать кратно 4 битам (/48, /52, /56, /60, /64)?',
    a: '4 бита — границы подсетей совпадают с целыми hex-символами',
    opts: [
      '4 бита — границы подсетей совпадают с целыми hex-символами',
      '8 бит — как октет в IPv4',
      '2 бита — для совместимости с Ethernet',
      '16 бит — чтобы не сжимать нули',
    ],
    e: 'Один hex-символ = 4 бита (nibble). Нарезка по границам nibble (/48, /52, /56, /60, /64) позволяет читать номер площадки и VLAN прямо глазами без двоичной арифметики.',
  },
  {
    q: 'Из 2001:db8:10:ab00::/56 выделяют подсети /64. Какой последний префикс /64 в этом блоке?',
    a: '2001:db8:10:abff::/64',
    opts: [
      '2001:db8:10:abff::/64',
      '2001:db8:10:ac00::/64',
      '2001:db8:10:ab0f::/64',
      '2001:db8:10:ffff::/64',
    ],
    e: 'В /56 зафиксированы старшие два hex-символа 4-го хекстета (ab), младшие меняются от 00 до ff → последний /64 это abff::/64.',
  },
  {
    q: 'Почему стандартную клиентскую локальную сеть в IPv6 НЕ рекомендуют резать мельче /64 (например, /80 или /96)?',
    a: 'Ломается SLAAC и часть механизмов автонастройки, требующих 64-битный Interface ID',
    opts: [
      'Ломается SLAAC и часть механизмов автонастройки, требующих 64-битный Interface ID',
      'В IPv6 запрещены маски длиннее /64 даже на loopback',
      'Маршрутизаторы не умеют хранить префиксы длиннее /64',
      'Перестаёт работать ICMPv6 Ping',
    ],
    e: 'SLAAC (RFC 4862) жёстко рассчитан на 64-битный Interface ID. Маски длиннее /64 применяют на loopback (/128) и P2P (/127), но не в клиентских LAN.',
  },
  {
    q: 'В блоке 2001:db8:cafe::/48 выделена сеть /52 для региона. Сколько таких регионов /52 помещается в /48?',
    a: '16',
    opts: ['16', '8', '256', '64'],
    e: 'Разница 52 − 48 = 4 бита (один hex-символ 0..f) → ровно 16 регионов /52.',
  },
];

const IPV6_CONCEPTS: readonly { q: string; a: string; opts: string[]; e: string }[] = [
  {
    q: 'Что в IPv6 решает задачи поиска канального (MAC) адреса соседа, аналогичные ARP?',
    a: 'NDP (ICMPv6)',
    opts: ['NDP (ICMPv6)', 'DNS', 'NAT64', 'STP'],
    e: 'Neighbor Discovery Protocol (NDP) работает поверх ICMPv6 (сообщения NS/NA) и заменяет ARP.',
  },
  {
    q: 'Какой механизм позволяет хосту получить глобальный IPv6-адрес без обязательного DHCPv6-сервера?',
    a: 'SLAAC',
    opts: ['SLAAC', 'ARP', 'PAT', 'VTP'],
    e: 'SLAAC (Stateless Address Autoconfiguration) собирает адрес из префикса в Router Advertisement и локального Interface ID.',
  },
  {
    q: 'В каком сообщении маршрутизатор объявляет префикс сети и шлюз для SLAAC?',
    a: 'Router Advertisement (RA)',
    opts: ['Router Advertisement (RA)', 'ARP Reply', 'TCP SYN', 'DHCP Offer'],
    e: 'Маршрутизатор рассылает ICMPv6 Router Advertisement (RA). Флаг A=1 разрешает хостам автонастройку SLAAC.',
  },
  {
    q: 'Есть ли широковещательный (broadcast) трафик в IPv6?',
    a: 'Нет, вместо него используется multicast',
    opts: [
      'Нет, вместо него используется multicast',
      'Да, последний адрес в каждой /64',
      'Да, только на Link-Local',
      'Только при работе DHCPv6',
    ],
    e: 'Broadcast полностью убран из IPv6 — его заменяют адресные multicast-группы (ff02::1 для всех узлов на канале).',
  },
  {
    q: 'Что означает термин Dual Stack в корпоративной сети?',
    a: 'Одновременная работа IPv4 и IPv6 на интерфейсах',
    opts: [
      'Одновременная работа IPv4 и IPv6 на интерфейсах',
      'Два IPv6-адреса одного типа на интерфейсе',
      'Обязательное резервирование двух маршрутизаторов',
      'Туннелирование IPv6 поверх UDP',
    ],
    e: 'Dual Stack означает параллельную поддержку обоих протоколов (IPv4 и IPv6) на хостах, маршрутизаторах и сервисах.',
  },
  {
    q: 'Для чего нужен механизм DAD (Duplicate Address Detection) перед активацией IPv6-адреса?',
    a: 'Проверить, что адрес ещё не занят в локальном канале',
    opts: [
      'Проверить, что адрес ещё не занят в локальном канале',
      'Запросить DNS-серверы у провайдера',
      'Вычислить путь до шлюза по умолчанию',
      'Сжать нулевые группы в адресе',
    ],
    e: 'Перед назначением адреса хост отправляет Neighbor Solicitation с источником ::, чтобы убедиться в уникальности адреса на канале.',
  },
  {
    q: 'Из какого диапазона маршрутизаторы обычно берут адрес шлюза по умолчанию в локальной IPv6-сети?',
    a: 'Link-Local (fe80::/10)',
    opts: ['Link-Local (fe80::/10)', 'Multicast (ff00::/8)', 'Loopback (::1)', 'Documentation (2001:db8::/32)'],
    e: 'Шлюз по умолчанию в IPv6 практически всегда указывается через Link-Local адрес маршрутизатора (fe80::...), потому что он стабилен при смене префикса.',
  },
  {
    q: 'На какой multicast-адрес обращается хост, когда ищет все маршрутизаторы в своём локальном канале (Router Solicitation)?',
    a: 'ff02::2',
    opts: ['ff02::2', 'ff02::1', 'fe80::1', '::1'],
    e: 'ff02::1 — все узлы на канале, ff02::2 — все маршрутизаторы на канале.',
  },
  {
    q: 'Какой бит первого байта MAC-адреса инвертируется при построении EUI-64 (Modified EUI-64)?',
    a: '7-й бит (бит U/L, маска XOR 0x02)',
    opts: [
      '7-й бит (бит U/L, маска XOR 0x02)',
      '1-й старший бит (XOR 0x80)',
      '8-й младший бит multicast (XOR 0x01)',
      'Биты не меняются, только вставляется ff:fe',
    ],
    e: 'В Modified EUI-64 между OUI и NIC вставляется ff:fe, а 7-й бит первого байта (Universal/Local) инвертируется операцией XOR 0x02.',
  },
  {
    q: 'Можно ли полностью заблокировать весь ICMPv6 на корпоративном файрволе, как иногда делают с ICMPv4?',
    a: 'Нет — без ICMPv6 сломаются NDP, SLAAC, DAD и Path MTU Discovery',
    opts: [
      'Нет — без ICMPv6 сломаются NDP, SLAAC, DAD и Path MTU Discovery',
      'Да, ICMPv6 нужен только для команды ping6',
      'Да, если на сети включён DHCPv6',
      'Нет, но только на Link-Local портах',
    ],
    e: 'ICMPv6 — критическая часть работы IPv6 (NDP заменяет ARP, Packet Too Big отвечает за PMTUD). Полная блокировка ICMPv6 ломает связность.',
  },
];

export function generateIpv6Series(mode: Ipv6PracticeMode, count = 10): Ipv6Task[] {
  if (mode === 'compress') {
    return shuffled(IPV6_COMPRESS_POOL)
      .slice(0, count)
      .map(([full, short]) => ({
        mode,
        question: `Запишите адрес в канонической сокращённой форме (RFC 5952): ${full}`,
        answer: short,
        input: true,
        placeholder: 'Например, 2001:db8::42',
        explanation:
          'Уберите ведущие нули в каждой группе, а самую длинную цепочку из 2+ нулевых групп замените на :: (при равной длине — первую слева; одиночный 0 не сжимается).',
      }));
  }
  if (mode === 'expand') {
    return shuffled(IPV6_COMPRESS_POOL)
      .slice(0, count)
      .map(([full, short]) => ({
        mode,
        question: `Разверните адрес до полных 8 групп по 4 hex-цифры: ${short}`,
        answer: full,
        input: true,
        placeholder: '8 групп по 4 hex-цифры через :',
        explanation:
          'Восстановите недостающие группы 0000 на месте :: так, чтобы всего получилось 8 групп, и дополните каждую ведущими нулями до 4 символов.',
      }));
  }
  if (mode === 'type') {
    return shuffled(IPV6_TYPE_POOL)
      .slice(0, count)
      .map(([addr, typeName]) => ({
        mode,
        question: `К какому типу относится IPv6-адрес ${addr}?`,
        answer: typeName,
        input: false,
        options: shuffled(['Global Unicast', 'Link-Local', 'Unique Local', 'Multicast', 'Loopback']),
        explanation:
          '2000::/3 — Global Unicast (включая 2001:db8::/32), fe80::/10 — Link-Local, fc00::/7 — Unique Local, ff00::/8 — Multicast, ::1 — Loopback.',
      }));
  }
  if (mode === 'prefix') {
    return shuffled(IPV6_PREFIX_POOL)
      .slice(0, count)
      .map((addr) => ({
        mode,
        question: `Укажите сетевой префикс /64 для адреса ${addr}/64:`,
        answer: prefix64Of(addr)!,
        input: true,
        placeholder: 'Например, 2001:db8:1234:5678::/64',
        explanation:
          'При /64 сетевую часть образуют первые 4 хекстета (64 бита), а оставшиеся 4 хекстета обнуляются и сворачиваются в ::/64.',
      }));
  }
  if (mode === 'eui64') {
    return shuffled(IPV6_EUI64_MAC_POOL)
      .slice(0, count)
      .map((mac) => {
        const res = computeEui64(mac);
        return {
          mode,
          question: `Вычислите Link-Local адрес IPv6 (EUI-64) для интерфейса с MAC ${mac}:`,
          answer: res.linkLocal,
          input: true,
          placeholder: 'Например, fe80::21a:2bff:fe3c:4d5e',
          explanation: `1) Делим MAC: ${res.oui} | ${res.nic}. 2) Вставляем ff:fe → ${res.inserted}. 3) Инвертируем 7-й бит первого байта (${res.firstByteHexBefore} → ${res.firstByteHexAfter}) → ${res.linkLocal}.`,
        };
      });
  }
  if (mode === 'subnet6') {
    return shuffled(IPV6_SUBNET6_POOL)
      .slice(0, count)
      .map((item) => ({
        mode,
        question: item.q,
        answer: item.a,
        input: false,
        options: shuffled(item.opts),
        explanation: item.e,
      }));
  }
  return shuffled(IPV6_CONCEPTS)
    .slice(0, count)
    .map((concept) => ({
      mode,
      question: concept.q,
      answer: concept.a,
      input: false,
      options: shuffled(concept.opts),
      explanation: concept.e,
    }));
}

export function generateIpv6Task(mode: Ipv6PracticeMode): Ipv6Task {
  return generateIpv6Series(mode, 1)[0];
}
