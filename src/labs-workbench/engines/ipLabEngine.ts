export type Ipv4PracticeMode =
  | 'cidr-to-mask'
  | 'mask-to-cidr'
  | 'step'
  | 'network'
  | 'broadcast'
  | 'first-host'
  | 'last-host'
  | 'same-subnet'
  | 'gateway-or-direct';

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
}

export type Ipv6PracticeMode = 'compress' | 'expand' | 'type' | 'prefix' | 'concept';

export interface Ipv6Task {
  mode: Ipv6PracticeMode;
  question: string;
  answer: string;
  input: boolean;
  options?: string[];
  explanation: string;
}

export interface Ipv6Inspection {
  valid: boolean;
  error?: string;
  input: string;
  expanded: string;
  compressed: string;
  hextets: string[];
  prefix64: string;
  typeName: string;
  typeRange: string;
  typeNote: string;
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
 * IPv4 MATH & TASK ENGINE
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

export function interestingOctet(prefix: number): { octet: number; mask: number; step: number } {
  if (prefix === 32) return { octet: 4, mask: 255, step: 1 };
  const octetIndex = Math.floor(prefix / 8) + 1;
  const bitsIn = prefix % 8;
  if (bitsIn === 0) {
    return { octet: Math.max(1, octetIndex - 1), mask: 255, step: 1 };
  }
  const value = 256 - Math.pow(2, 8 - bitsIn);
  return { octet: octetIndex, mask: value, step: 256 - value };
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
  const wildcard = intToIp(~mask >>> 0);
  const stepInfo = interestingOctet(clamped);

  const ipBits = parsed.map((o) => o.toString(2).padStart(8, '0')).join('');
  const maskBits = '1'.repeat(clamped) + '0'.repeat(32 - clamped);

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
  };
}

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
  group: 'basics' | 'hosts';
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
];

export function generateIpv4Task(mode: Ipv4PracticeMode): Ipv4Task {
  const prefixes = [16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30];
  const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
  const octet1 = [10, 172, 192][Math.floor(Math.random() * 3)];
  const octet2 =
    octet1 === 10
      ? 1 + Math.floor(Math.random() * 250)
      : octet1 === 172
      ? 16 + Math.floor(Math.random() * 16)
      : 168;
  const octet3 = 1 + Math.floor(Math.random() * 250);
  const octet4 = 2 + Math.floor(Math.random() * 250);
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
        stepFormula: `Рабочий октет №${info.stepOctet}: 256 − ${info.stepMaskOctet} = ${info.stepSize}`,
        isMonoOptions: true,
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
        hint: `Посчитайте число единичных битов: каждое 255 даёт 8 бит, остаток — из рабочего октета (${info.stepMaskOctet}).`,
        correctAnswer: correct,
        options: uniqueOptions(correct, candidates, 4),
        explanation: `Маска ${mask} содержит ровно ${prefix} единичных битов подряд слева, поэтому префикс — /${prefix}.`,
        isMonoOptions: true,
      };
    }

    case 'step': {
      const correct = String(info.stepSize);
      const allSteps = [1, 2, 4, 8, 16, 32, 64, 128];
      const candidates = shuffled(allSteps.filter((s) => String(s) !== correct)).map(String);
      return {
        mode,
        question: `Чему равен шаг сети в рабочем октете для префикса /${prefix}?`,
        hint: `Рабочий октет №${info.stepOctet}, значение маски в нём — ${info.stepMaskOctet}.`,
        correctAnswer: correct,
        options: uniqueOptions(correct, candidates, 4),
        explanation: `Формула шага: 256 − значение маски в рабочем октете. Для /${prefix} (октет №${info.stepOctet} = ${info.stepMaskOctet}) шаг равен 256 − ${info.stepMaskOctet} = ${info.stepSize}.`,
        stepFormula: `Шаг = 256 − ${info.stepMaskOctet} = ${info.stepSize}`,
        isMonoOptions: true,
      };
    }

    case 'network': {
      const correct = info.network;
      const nextNet = intToIp((netInt + blockSize) >>> 0);
      const prevNet = intToIp((netInt - blockSize) >>> 0);
      const candidates = [nextNet, prevNet, info.broadcast, info.first];
      return {
        mode,
        question: `Определите адрес сети для хоста ${ip}/${prefix}:`,
        hint: `Рабочий октет №${info.stepOctet}, шаг сети = ${info.stepSize}. Ищите ближайшее кратное снизу.`,
        correctAnswer: correct,
        options: uniqueOptions(correct, candidates, 4),
        explanation: `В ${info.stepOctet}-м октете шаг равен ${info.stepSize}. Ближайшая граница снизу, кратная ${info.stepSize}, даёт адрес сети ${info.network}.`,
        stepFormula: `Сеть: ${info.network}/${prefix} · Шаг: ${info.stepSize}`,
        isMonoOptions: true,
      };
    }

    case 'broadcast': {
      const correct = info.broadcast;
      const nextNet = intToIp((netInt + blockSize) >>> 0);
      const candidates = [info.network, info.last, nextNet, intToIp((bcastInt + blockSize) >>> 0)];
      return {
        mode,
        question: `Какой broadcast-адрес у подсети, в которую входит ${ip}/${prefix}?`,
        hint: `Broadcast равен адресу следующей подсети минус 1.`,
        correctAnswer: correct,
        options: uniqueOptions(correct, candidates, 4),
        explanation: `Сеть начинается с ${info.network}, следующая — с ${nextNet}. Значит последний (широковещательный) адрес этой подсети — ${info.broadcast}.`,
        stepFormula: `Следующая сеть ${nextNet} − 1 = ${info.broadcast}`,
        isMonoOptions: true,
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
        hint: `Сравните границы подсети (октет №${info.stepOctet}, шаг ${info.stepSize}) для обоих адресов.`,
        correctAnswer: correct,
        options: ['Да, в одной подсети', 'Нет, в разных подсетях'],
        explanation: isSame
          ? `Оба адреса попадают в блок ${info.network}/${prefix} (рабочие адреса ${info.first} – ${info.last}).`
          : `Адрес ${ip} принадлежит ${info.network}/${prefix}, а ${secondIp} лежит уже в другой подсети (${subnetCalc(secondIp, prefix)!.network}/${prefix}).`,
        stepFormula: `Блок отправителя: ${info.network} – ${info.broadcast}`,
        isMonoOptions: false,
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
          ? `Узел ${targetIp} находится в вашей же подсети ${info.network}/${prefix}. ПК узнаёт его MAC по ARP и отправляет кадр через коммутатор напрямую — шлюз не участвует.`
          : `Узел ${targetIp} вне подсети ${info.network}/${prefix}. Кадр всё равно идёт через коммутатор L2, но адресуется на MAC шлюза, чтобы тот вывел пакет в другую сеть.`,
        stepFormula: `Локальный блок: ${info.network}/${prefix}`,
        isMonoOptions: false,
      };
    }
  }
}

/* ============================================================================
 * IPv6 MATH, INSPECTOR & TASK ENGINE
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

export function prefix64Of(addr: string): string | null {
  const full = expandIpv6(addr);
  if (!full) return null;
  const netFull = [...full.split(':').slice(0, 4), '0000', '0000', '0000', '0000'].join(':');
  const netShort = compressIpv6(netFull);
  return netShort ? `${netShort}/64` : null;
}

export function samePrefix64(given: string, expected: string): boolean {
  const a = given.trim().split('/');
  const b = expected.trim().split('/');
  if (a.length !== 2 || a[1] !== '64') return false;
  const ea = expandIpv6(a[0]);
  const eb = expandIpv6(b[0]);
  return ea !== null && eb !== null && ea === eb;
}

export function inspectIpv6(raw: string): Ipv6Inspection {
  const full = expandIpv6(raw);
  if (!full) {
    return {
      valid: false,
      error: 'Введите корректный IPv6-адрес (до 8 hex-групп по 16 бит, допускается не более одного ::).',
      input: raw,
      expanded: '',
      compressed: '',
      hextets: [],
      prefix64: '',
      typeName: '',
      typeRange: '',
      typeNote: '',
    };
  }

  const hextets = full.split(':');
  const compressed = compressIpv6(full)!;
  const p64 = prefix64Of(full)!;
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
    typeNote = 'Официальный документационный блок RFC 3849 внутри 2000::/3 — используется в примерах и учебниках, в интернете не маршрутизируется.';
  } else if ((first16 & 0xe000) === 0x2000) {
    typeName = 'Global Unicast (GUA)';
    typeRange = '2000::/3';
    typeNote = 'Публичный маршрутизируемый в интернете IPv6-адрес.';
  } else if ((first16 & 0xffc0) === 0xfe80) {
    typeName = 'Link-Local';
    typeRange = 'fe80::/10';
    typeNote = 'Обязательный адрес на каждом IPv6-интерфейсе. Действует только в пределах одного L2-канала, маршрутизатор его не пересылает.';
  } else if ((first16 & 0xfe00) === 0xfc00) {
    typeName = 'Unique Local (ULA)';
    typeRange = 'fc00::/7 (обычно fd00::/8)';
    typeNote = 'Внутренний локальный адрес организации, ближайший аналог частных сетей RFC 1918 в IPv4.';
  } else if ((first16 & 0xff00) === 0xff00) {
    typeName = 'Multicast';
    typeRange = 'ff00::/8';
    typeNote = 'Групповой адрес (например, ff02::1 — все узлы на канале, ff02::2 — все маршрутизаторы). Broadcast в IPv6 отсутствует.';
  }

  return {
    valid: true,
    input: raw.trim(),
    expanded: full,
    compressed,
    hextets,
    prefix64: p64,
    typeName,
    typeRange,
    typeNote,
  };
}

export const IPV6_PRACTICE_MODES: readonly { id: Ipv6PracticeMode; label: string }[] = [
  { id: 'compress', label: 'Сжатие (::)' },
  { id: 'expand', label: 'Развёртывание' },
  { id: 'type', label: 'Тип адреса' },
  { id: 'prefix', label: 'Префикс /64' },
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
];

const IPV6_TYPE_POOL: readonly [string, string][] = [
  ['2001:db8:1234::10', 'Global Unicast'],
  ['2606:4700:4700::1111', 'Global Unicast'],
  ['fe80::21c:7eff:fe12:3456', 'Link-Local'],
  ['fe80::1', 'Link-Local'],
  ['fd12:3456:789a::1', 'Unique Local'],
  ['fc00::42', 'Unique Local'],
  ['ff02::1', 'Multicast'],
  ['ff02::2', 'Multicast'],
  ['::1', 'Loopback'],
];

const IPV6_PREFIX_POOL: readonly string[] = [
  '2001:db8:1234:5678:abcd:ef01:2345:6789',
  'fd12:3456:789a:10::25',
  '2001:db8:aa:bb:1:2:3:4',
  '2001:db8:0:40::100',
  'fd00:cafe:1:20::abcd',
  '2606:4700:4700:0:1::1111',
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
    e: 'Broadcast полностью убран из IPv6 — его заменяют адресные multicast-группы (например, ff02::1 для всех узлов на канале).',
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
    e: 'Шлюз по умолчанию в IPv6 практически всегда указывается через Link-Local адрес маршрутизатора (fe80::...), потому что он стабилен даже при смене глобального префикса.',
  },
];

export function generateIpv6Task(mode: Ipv6PracticeMode): Ipv6Task {
  if (mode === 'compress') {
    const pair = IPV6_COMPRESS_POOL[Math.floor(Math.random() * IPV6_COMPRESS_POOL.length)];
    return {
      mode,
      question: `Запишите адрес в канонической сокращённой форме (RFC 5952): ${pair[0]}`,
      answer: pair[1],
      input: true,
      explanation:
        'Уберите ведущие нули в каждой группе, а самую длинную цепочку из 2+ нулевых групп замените на :: (при равной длине — первую слева; одиночный 0 не сжимается).',
    };
  }
  if (mode === 'expand') {
    const pair = IPV6_COMPRESS_POOL[Math.floor(Math.random() * IPV6_COMPRESS_POOL.length)];
    return {
      mode,
      question: `Разверните адрес до полных 8 групп по 4 hex-цифры: ${pair[1]}`,
      answer: pair[0],
      input: true,
      explanation:
        'Восстановите недостающие группы 0000 на месте :: так, чтобы всего получилось 8 групп, и дополните каждую ведущими нулями до 4 символов.',
    };
  }
  if (mode === 'type') {
    const pick = IPV6_TYPE_POOL[Math.floor(Math.random() * IPV6_TYPE_POOL.length)];
    return {
      mode,
      question: `К какому типу относится IPv6-адрес ${pick[0]}?`,
      answer: pick[1],
      input: false,
      options: shuffled(['Global Unicast', 'Link-Local', 'Unique Local', 'Multicast', 'Loopback']),
      explanation:
        '2000::/3 — Global Unicast (включая учебный 2001:db8::/32), fe80::/10 — Link-Local, fc00::/7 — Unique Local, ff00::/8 — Multicast, ::1 — Loopback.',
    };
  }
  if (mode === 'prefix') {
    const addr = IPV6_PREFIX_POOL[Math.floor(Math.random() * IPV6_PREFIX_POOL.length)];
    const expected = prefix64Of(addr)!;
    return {
      mode,
      question: `Укажите сетевой префикс /64 для адреса ${addr}/64:`,
      answer: expected,
      input: true,
      explanation:
        'При /64 сетевую часть образуют первые 4 хекстета (64 бита), а оставшиеся 4 хекстета обнуляются и сворачиваются в ::/64.',
    };
  }
  const concept = IPV6_CONCEPTS[Math.floor(Math.random() * IPV6_CONCEPTS.length)];
  return {
    mode,
    question: concept.q,
    answer: concept.a,
    input: false,
    options: shuffled(concept.opts),
    explanation: concept.e,
  };
}
