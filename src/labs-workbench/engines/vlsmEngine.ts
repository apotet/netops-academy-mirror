// 4-Level VLSM & Route Summarization Engine for NetOps Studio IP Lab
// Pure deterministic IPv4 math, generators, visual pool layout, and smart diagnostics.

export type VlsmLevel = 1 | 2 | 3 | 4;
export type VlsmLevel4Mode = 'multi-octet' | 'summarization';

export interface ParsedCidr {
  readonly raw: string;
  readonly ip: string;
  readonly ipInt: number;
  readonly prefix: number;
  readonly blockSize: number;
  readonly networkInt: number;
  readonly networkIp: string;
  readonly broadcastInt: number;
  readonly broadcastIp: string;
  readonly usableHosts: number;
  readonly aligned: boolean;
  readonly hostBits: number;
  readonly canonical: string;
}

export interface VlsmSegmentSpec {
  readonly id: string;
  readonly name: string;
  readonly hosts: number;
  readonly requiredPrefix: number;
  readonly allowRfc3021?: boolean;
}

export interface VlsmReservedBlock {
  readonly id: string;
  readonly label: string;
  readonly cidr: string;
  readonly startInt: number;
  readonly endInt: number;
  readonly prefix: number;
}

export interface VlsmLevel1Task {
  readonly kind: 'mask-pick';
  readonly id: string;
  readonly segmentName: string;
  readonly baseHosts: number;
  readonly reservePercent: number;
  readonly effectiveHosts: number;
  readonly isP2P: boolean;
  readonly optimalPrefix: number;
  readonly acceptedPrefixes: readonly number[];
  readonly contextNote: string;
  readonly hint: string;
}

export interface VlsmAllocationTask {
  readonly kind: 'allocation';
  readonly level: 2 | 3 | 4;
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly poolCidr: string;
  readonly poolStartInt: number;
  readonly poolEndInt: number;
  readonly poolSize: number;
  readonly poolPrefix: number;
  readonly reserved: readonly VlsmReservedBlock[];
  readonly segments: readonly VlsmSegmentSpec[];
  readonly hint: string;
  readonly referencePlan: readonly { readonly segmentId: string; readonly cidr: string }[];
}

export interface VlsmSummarizationTask {
  readonly kind: 'summarization';
  readonly level: 4;
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly inputNetworks: readonly string[];
  readonly expectedRoutes: readonly string[];
  readonly isUnalignedTrap: boolean;
  readonly trapExampleCidr?: string;
  readonly hint: string;
  readonly explanation: string;
  readonly binaryRows: readonly { readonly cidr: string; readonly octet3: number; readonly binary: string }[];
}

export type VlsmTask = VlsmLevel1Task | VlsmAllocationTask | VlsmSummarizationTask;

export interface VlsmLevel1Evaluation {
  readonly ok: boolean;
  readonly selectedPrefix: number;
  readonly capacity: number;
  readonly blockSize: number;
  readonly hostBits: number;
  readonly spareHosts: number;
  readonly formula: string;
  readonly headline: string;
  readonly detail: string;
}

export interface VlsmRowDiagnostic {
  readonly segmentId: string;
  readonly segmentName: string;
  readonly status: 'ok' | 'error';
  readonly parsed: ParsedCidr | null;
  readonly message: string;
}

export interface VlsmPoolBarBlock {
  readonly id: string;
  readonly label: string;
  readonly cidr: string;
  readonly startOffset: number;
  readonly length: number;
  readonly kind: 'reserved' | 'user' | 'overlap' | 'misaligned';
  readonly colorIndex?: number;
}

export interface VlsmAllocationEvaluation {
  readonly ok: boolean;
  readonly rows: readonly VlsmRowDiagnostic[];
  readonly overlapMessages: readonly string[];
  readonly summaryHeadline: string;
  readonly summaryDetail: string;
}

export interface VlsmSummarizationEvaluation {
  readonly ok: boolean;
  readonly headline: string;
  readonly detail: string;
  readonly isTrapHit: boolean;
}

/* ==========================================================================
 * IPv4 Math Helpers
 * ========================================================================== */

export function ipToInt(ip: string): number | null {
  const trimmed = ip.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    if (part.length > 1 && part.startsWith('0')) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    value = value * 256 + n;
  }
  return value;
}

export function intToIp(num: number): string {
  const u = Math.floor(num) >>> 0;
  return `${(u >>> 24) & 255}.${(u >>> 16) & 255}.${(u >>> 8) & 255}.${u & 255}`;
}

export function blockSizeForPrefix(prefix: number): number {
  return Math.pow(2, 32 - prefix);
}

export function usableHostsForPrefix(prefix: number): number {
  if (prefix === 32) return 1;
  if (prefix === 31) return 2;
  return Math.max(0, blockSizeForPrefix(prefix) - 2);
}

export function requiredPrefixForHosts(hosts: number): number {
  for (let p = 30; p >= 16; p--) {
    if (usableHostsForPrefix(p) >= hosts) return p;
  }
  return 16;
}

export function parseCidr(rawInput: string): ParsedCidr | null {
  const raw = rawInput.trim();
  const match = /^(\d{1,3}(?:\.\d{1,3}){3})\s*\/\s*(\d{1,2})$/.exec(raw);
  if (!match) return null;
  const ip = match[1];
  const prefix = Number(match[2]);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return null;
  const ipInt = ipToInt(ip);
  if (ipInt === null) return null;

  const blockSize = blockSizeForPrefix(prefix);
  const aligned = ipInt % blockSize === 0;
  const networkInt = Math.floor(ipInt / blockSize) * blockSize;
  const broadcastInt = networkInt + blockSize - 1;
  const networkIp = intToIp(networkInt);
  const broadcastIp = intToIp(broadcastInt);
  const usableHosts = usableHostsForPrefix(prefix);

  return {
    raw,
    ip,
    ipInt,
    prefix,
    blockSize,
    networkInt,
    networkIp,
    broadcastInt,
    broadcastIp,
    usableHosts,
    aligned,
    hostBits: 32 - prefix,
    canonical: `${networkIp}/${prefix}`,
  };
}

export function parsePrefixOnly(rawInput: string): number | null {
  const trimmed = rawInput.trim();
  const match = /^\/?(\d{1,2})$/.exec(trimmed);
  if (!match) return null;
  const p = Number(match[1]);
  if (!Number.isInteger(p) || p < 16 || p > 32) return null;
  return p;
}

function octetByteBinary(n: number): string {
  return (n & 255).toString(2).padStart(8, '0');
}

function makeReserved(id: string, label: string, cidr: string): VlsmReservedBlock {
  const parsed = parseCidr(cidr);
  if (!parsed) throw new Error(`Invalid reserved CIDR: ${cidr}`);
  return {
    id,
    label,
    cidr: parsed.canonical,
    startInt: parsed.networkInt,
    endInt: parsed.broadcastInt,
    prefix: parsed.prefix,
  };
}

function makeSegment(id: string, name: string, hosts: number, allowRfc3021 = false): VlsmSegmentSpec {
  return {
    id,
    name,
    hosts,
    requiredPrefix: requiredPrefixForHosts(hosts),
    allowRfc3021,
  };
}

/* ==========================================================================
 * Level 1 · База (подбор маски под задачу)
 * ========================================================================== */

interface Level1Seed {
  readonly id: string;
  readonly segmentName: string;
  readonly baseHosts: number;
  readonly reservePercent: number;
  readonly isP2P?: boolean;
  readonly contextNote: string;
}

const LEVEL1_SEEDS: readonly Level1Seed[] = [
  {
    id: 'l1-office-45',
    segmentName: 'Офисный VLAN (этаж 2)',
    baseHosts: 45,
    reservePercent: 0,
    contextNote: 'Нужно разместить 45 рабочих станций и принтеров с минимальным расходом адресов.',
  },
  {
    id: 'l1-sales-110-30',
    segmentName: 'Отдел продаж (+30% на рост)',
    baseHosts: 110,
    reservePercent: 30,
    contextNote: 'Сейчас 110 рабочих мест, архитектор заложил запас +30% на найм в этом году.',
  },
  {
    id: 'l1-p2p-link',
    segmentName: 'Транзитный P2P-линк R1 ↔ R2',
    baseHosts: 2,
    reservePercent: 0,
    isP2P: true,
    contextNote: 'Стык двух маршрутизаторов точка-точка. Допускается классический /30 или /31 по RFC 3021.',
  },
  {
    id: 'l1-wifi-90-30',
    segmentName: 'Корпоративный Wi-Fi (+30% на рост)',
    baseHosts: 90,
    reservePercent: 30,
    contextNote: '90 активных устройств и обязательный резерв +30% на гостевые и мобильные подключения.',
  },
  {
    id: 'l1-cameras-24',
    segmentName: 'Сегмент IP-камер',
    baseHosts: 24,
    reservePercent: 0,
    contextNote: '24 камеры видеонаблюдения и 1 шлюз (уже учтён в потребности сегмента).',
  },
  {
    id: 'l1-servers-12-25',
    segmentName: 'Серверная стойка (+25% на рост)',
    baseHosts: 12,
    reservePercent: 25,
    contextNote: '12 серверов сейчас и запас +25% под новые узлы кластера.',
  },
  {
    id: 'l1-branch-45-30',
    segmentName: 'Филиал (+30% на рост)',
    baseHosts: 45,
    reservePercent: 30,
    contextNote: '45 рабочих станций сегодня, плюс +30% запаса на расширение штата.',
  },
  {
    id: 'l1-mgmt-6',
    segmentName: 'Management VLAN коммутаторов',
    baseHosts: 6,
    reservePercent: 0,
    contextNote: '6 управляемых коммутаторов доступа в одном шкафу.',
  },
  {
    id: 'l1-dmz-10',
    segmentName: 'Периметр DMZ (публичные сервисы)',
    baseHosts: 10,
    reservePercent: 0,
    contextNote: '10 хостов на границе периметра — лишние адреса выделять нежелательно.',
  },
  {
    id: 'l1-p2p-wan',
    segmentName: 'Магистральный стык Core ↔ ISP',
    baseHosts: 2,
    reservePercent: 0,
    isP2P: true,
    contextNote: 'Соединение точка-точка между двумя роутерами. Подойдёт /30 или RFC 3021 (/31).',
  },
];

export function generateLevel1Task(seedIndex: number): VlsmLevel1Task {
  const seed = LEVEL1_SEEDS[((seedIndex % LEVEL1_SEEDS.length) + LEVEL1_SEEDS.length) % LEVEL1_SEEDS.length];
  const effectiveHosts =
    seed.reservePercent > 0
      ? Math.ceil(seed.baseHosts * (1 + seed.reservePercent / 100))
      : seed.baseHosts;
  const optimalPrefix = requiredPrefixForHosts(effectiveHosts);
  const acceptedPrefixes = seed.isP2P ? [30, 31] : [optimalPrefix];

  const hint = seed.isP2P
    ? 'Для стыка точка-точка нужно ровно 2 адреса. Проверьте формулу 2ⁿ − 2 для минимального блока, а также исключение RFC 3021 для P2P-линков.'
    : seed.reservePercent > 0
      ? `Сначала посчитайте итоговую потребность с запасом: ${seed.baseHosts} × ${(1 + seed.reservePercent / 100).toFixed(2)} = ${effectiveHosts} хостов. Затем найдите наименьшую степень двойки, где 2ⁿ − 2 ≥ ${effectiveHosts}.`
      : `Подберите наименьшее число хостовых битов n, при котором 2ⁿ − 2 ≥ ${effectiveHosts}, затем вычтите n из 32.`;

  return {
    kind: 'mask-pick',
    id: seed.id,
    segmentName: seed.segmentName,
    baseHosts: seed.baseHosts,
    reservePercent: seed.reservePercent,
    effectiveHosts,
    isP2P: Boolean(seed.isP2P),
    optimalPrefix,
    acceptedPrefixes,
    contextNote: seed.contextNote,
    hint,
  };
}

export function evaluateLevel1(task: VlsmLevel1Task, selectedPrefix: number): VlsmLevel1Evaluation {
  const hostBits = 32 - selectedPrefix;
  const blockSize = blockSizeForPrefix(selectedPrefix);
  const capacity = usableHostsForPrefix(selectedPrefix);
  const spareHosts = capacity - task.effectiveHosts;
  const formula =
    selectedPrefix === 31
      ? 'RFC 3021 (/31): 2¹ = 2 адреса точка-точка (без network и broadcast)'
      : `2^${hostBits} − 2 = ${blockSize} − 2 = ${capacity} хостов`;

  const ok = task.acceptedPrefixes.includes(selectedPrefix);
  if (ok) {
    const spareNote =
      selectedPrefix === 31
        ? 'RFC 3021 экономит 50% адресного пространства на транзитных линках.'
        : `В блоке остаётся ${spareHosts} свободных хост-адресов сверху от целевых ${task.effectiveHosts}.`;
    return {
      ok: true,
      selectedPrefix,
      capacity,
      blockSize,
      hostBits,
      spareHosts,
      formula,
      headline: `Верно! Префикс /${selectedPrefix} оптимален для задачи.`,
      detail: `${formula}. Ёмкость блока — ${blockSize} адресов (${capacity} рабочих). ${spareNote}`,
    };
  }

  if (capacity < task.effectiveHosts) {
    return {
      ok: false,
      selectedPrefix,
      capacity,
      blockSize,
      hostBits,
      spareHosts,
      formula,
      headline: `Мало ёмкости: /${selectedPrefix} вмещает только ${capacity} хостов`,
      detail: `${formula}. Для целевых ${task.effectiveHosts} хостов не хватает ${task.effectiveHosts - capacity} адресов — нужно на 1 или более битов короче префикс.`,
    };
  }

  return {
    ok: false,
    selectedPrefix,
    capacity,
    blockSize,
    hostBits,
    spareHosts,
    formula,
    headline: `Избыточный блок: /${selectedPrefix} тратит лишние адреса`,
    detail: `${formula}. Блок даёт ${capacity} хостов (избыток +${spareHosts}), хотя для ${task.effectiveHosts} хостов можно подобрать более компактный префикс.`,
  };
}

/* ==========================================================================
 * Level 2 · Классика (нарезка чистого /24 в перемешанном порядке)
 * ========================================================================== */

const LEVEL2_TASKS: readonly VlsmAllocationTask[] = [
  (() => {
    const pool = parseCidr('192.168.10.0/24')!;
    return {
      kind: 'allocation',
      level: 2,
      id: 'l2-office-mix',
      title: 'Чистый пул /24 · Корпоративный этаж',
      subtitle: 'Сегменты указаны вперемешку. Сначала отсортируйте их от большего к меньшему и нарежьте без перекрытий.',
      poolCidr: pool.canonical,
      poolStartInt: pool.networkInt,
      poolEndInt: pool.broadcastInt,
      poolSize: pool.blockSize,
      poolPrefix: pool.prefix,
      reserved: [],
      segments: [
        makeSegment('cam', 'Камеры', 20),
        makeSegment('office', 'Офис', 80),
        makeSegment('p2p', 'P2P-линк', 2, true),
        makeSegment('srv', 'Серверная', 40),
      ],
      hint: 'Правило VLSM: начните с крупнейшего сегмента (80 хостов → шаг 128), затем 40 (шаг 64), 20 (шаг 32) и P2P (шаг 4). Каждый адрес сети должен делиться на свой шаг без остатка.',
      referencePlan: [
        { segmentId: 'office', cidr: '192.168.10.0/25' },
        { segmentId: 'srv', cidr: '192.168.10.128/26' },
        { segmentId: 'cam', cidr: '192.168.10.192/27' },
        { segmentId: 'p2p', cidr: '192.168.10.224/30' },
      ],
    };
  })(),
  (() => {
    const pool = parseCidr('10.10.40.0/24')!;
    return {
      kind: 'allocation',
      level: 2,
      id: 'l2-warehouse-mix',
      title: 'Чистый пул /24 · Логистический центр',
      subtitle: 'Разместите 4 разноразмерных сегмента в одном /24. Порядок в таблице намеренно не отсортирован.',
      poolCidr: pool.canonical,
      poolStartInt: pool.networkInt,
      poolEndInt: pool.broadcastInt,
      poolSize: pool.blockSize,
      poolPrefix: pool.prefix,
      reserved: [],
      segments: [
        makeSegment('p2p', 'Стык с ядром (P2P)', 2, true),
        makeSegment('scanners', 'ТСД и сканеры', 50),
        makeSegment('mgmt', 'Управление свитчами', 10),
        makeSegment('wifi', 'Wi-Fi склада', 100),
      ],
      hint: 'Отсортируйте по убыванию: 100 → блок 128, 50 → блок 64, 10 → блок 16, P2P → блок 4. Проверьте кратность последнего октета шагу каждой маски.',
      referencePlan: [
        { segmentId: 'wifi', cidr: '10.10.40.0/25' },
        { segmentId: 'scanners', cidr: '10.10.40.128/26' },
        { segmentId: 'mgmt', cidr: '10.10.40.192/28' },
        { segmentId: 'p2p', cidr: '10.10.40.208/30' },
      ],
    };
  })(),
  (() => {
    const pool = parseCidr('172.16.20.0/24')!;
    return {
      kind: 'allocation',
      level: 2,
      id: 'l2-clinic-mix',
      title: 'Чистый пул /24 · Филиал и VoIP',
      subtitle: 'Распределите адресный блок /24 под 4 сегмента так, чтобы не было наложений и кривых границ.',
      poolCidr: pool.canonical,
      poolStartInt: pool.networkInt,
      poolEndInt: pool.broadcastInt,
      poolSize: pool.blockSize,
      poolPrefix: pool.prefix,
      reserved: [],
      segments: [
        makeSegment('voip', 'IP-телефония', 26),
        makeSegment('printers', 'Принтеры и МФУ', 12),
        makeSegment('users', 'Сотрудники', 58),
        makeSegment('guests', 'Гостевой Wi-Fi', 44),
      ],
      hint: 'Сразу два сегмента требуют блок по 64 адреса (58 и 44 хоста), затем 26 → блок 32, и 12 → блок 16. Границы /26 кратны 64 (.0, .64, .128, .192).',
      referencePlan: [
        { segmentId: 'users', cidr: '172.16.20.0/26' },
        { segmentId: 'guests', cidr: '172.16.20.64/26' },
        { segmentId: 'voip', cidr: '172.16.20.128/27' },
        { segmentId: 'printers', cidr: '172.16.20.160/28' },
      ],
    };
  })(),
];

/* ==========================================================================
 * Level 3 · Боевой пул (обход уже занятых подсетей в /24)
 * ========================================================================== */

const LEVEL3_TASKS: readonly VlsmAllocationTask[] = [
  (() => {
    const pool = parseCidr('10.20.8.0/24')!;
    return {
      kind: 'allocation',
      level: 3,
      id: 'l3-occupied-windows',
      title: 'Боевой пул /24 · Два занятых блока',
      subtitle: 'В пуле уже работают два продакшн-сегмента (заблокированы на полосе). Уложите 3 новых сегмента в оставшиеся «окна».',
      poolCidr: pool.canonical,
      poolStartInt: pool.networkInt,
      poolEndInt: pool.broadcastInt,
      poolSize: pool.blockSize,
      poolPrefix: pool.prefix,
      reserved: [
        makeReserved('res-prod', 'Продакшн (занято)', '10.20.8.64/26'),
        makeReserved('res-mgmt', 'Управление (занято)', '10.20.8.192/27'),
      ],
      segments: [
        makeSegment('s-cam', 'Видеонаблюдение', 12),
        makeSegment('s-office', 'Новый офис', 50),
        makeSegment('s-wh', 'Склад', 25),
      ],
      hint: 'Свободные «окна»: .0–.63 (64 адреса), .128–.191 (64 адреса) и .224–.255 (32 адреса). Сегмент на 50 хостов (шаг 64) поместится только в .0/26 или .128/26.',
      referencePlan: [
        { segmentId: 's-office', cidr: '10.20.8.0/26' },
        { segmentId: 's-wh', cidr: '10.20.8.128/27' },
        { segmentId: 's-cam', cidr: '10.20.8.160/28' },
      ],
    };
  })(),
  (() => {
    const pool = parseCidr('192.168.88.0/24')!;
    return {
      kind: 'allocation',
      level: 3,
      id: 'l3-alignment-window',
      title: 'Боевой пул /24 · Ловушка выравнивания окна',
      subtitle: 'Обратите внимание: свободное окно начинается с .32, но /26 нельзя поставить на .32 — проверьте кратность шагу 64!',
      poolCidr: pool.canonical,
      poolStartInt: pool.networkInt,
      poolEndInt: pool.broadcastInt,
      poolSize: pool.blockSize,
      poolPrefix: pool.prefix,
      reserved: [
        makeReserved('res-dmz', 'DMZ (занято)', '192.168.88.0/27'),
        makeReserved('res-legacy', 'Старый офис (занято)', '192.168.88.128/25'),
      ],
      segments: [
        makeSegment('s-p2p', 'P2P-шлюз', 2, true),
        makeSegment('s-dept', 'Разработка', 48),
        makeSegment('s-term', 'Терминалы', 12),
      ],
      hint: 'Свободен участок .32–.127 (96 адресов). Для /26 (шаг 64) адрес .32 не кратен 64 — его нужно поставить на .64/26, а меньшие блоки положить в окно .32–.63.',
      referencePlan: [
        { segmentId: 's-dept', cidr: '192.168.88.64/26' },
        { segmentId: 's-term', cidr: '192.168.88.32/28' },
        { segmentId: 's-p2p', cidr: '192.168.88.48/30' },
      ],
    };
  })(),
  (() => {
    const pool = parseCidr('172.16.44.0/24')!;
    return {
      kind: 'allocation',
      level: 3,
      id: 'l3-dual-gap',
      title: 'Боевой пул /24 · Два изолированных кармана',
      subtitle: 'Заняты .0/26 и .128/26. Уложите 3 новых сегмента в оставшиеся карманы .64–.127 и .192–.255.',
      poolCidr: pool.canonical,
      poolStartInt: pool.networkInt,
      poolEndInt: pool.broadcastInt,
      poolSize: pool.blockSize,
      poolPrefix: pool.prefix,
      reserved: [
        makeReserved('res-core', 'Ядро (занято)', '172.16.44.0/26'),
        makeReserved('res-db', 'Базы данных (занято)', '172.16.44.128/26'),
      ],
      segments: [
        makeSegment('s-wifi', 'Гостевой Wi-Fi', 24),
        makeSegment('s-branch', 'Отдел поддержки', 45),
        makeSegment('s-iot', 'Датчики СКУД', 10),
      ],
      hint: 'В кармане .64–.127 (шаг 64) идеально встанет блок на 45 хостов (/26), а в .192–.255 легко поместятся /27 (24 хоста) и /28 (10 хостов).',
      referencePlan: [
        { segmentId: 's-branch', cidr: '172.16.44.64/26' },
        { segmentId: 's-wifi', cidr: '172.16.44.192/27' },
        { segmentId: 's-iot', cidr: '172.16.44.224/28' },
      ],
    };
  })(),
];

/* ==========================================================================
 * Level 4A · Инженерный (Мультиоктетный VLSM /20–/22)
 * ========================================================================== */

const LEVEL4_MULTIOCTET_TASKS: readonly VlsmAllocationTask[] = [
  (() => {
    const pool = parseCidr('10.40.0.0/21')!;
    return {
      kind: 'allocation',
      level: 4,
      id: 'l4-multi-21',
      title: 'Мультиоктетный VLSM · Пул /21 (границы 3-го октета)',
      subtitle: 'Распределите крупный корпоративный блок 10.40.0.0/21 (.0.0–.7.255) под филиалы и внутренние сегменты.',
      poolCidr: pool.canonical,
      poolStartInt: pool.networkInt,
      poolEndInt: pool.broadcastInt,
      poolSize: pool.blockSize,
      poolPrefix: pool.prefix,
      reserved: [],
      segments: [
        makeSegment('m-dc', 'Серверный ЦОД', 200),
        makeSegment('m-south', 'Филиал Юг', 900),
        makeSegment('m-mgmt', 'Управление', 50),
        makeSegment('m-north', 'Филиал Север', 400),
      ],
      hint: 'Шаг в 3-м октете: для 900 хостов (/22) шаг = 4 (.0.0 или .4.0), для 400 хостов (/23) шаг = 2 (.0.0, .2.0, .4.0, .6.0), для 200 хостов (/24) шаг = 1. Начинайте с /22!',
      referencePlan: [
        { segmentId: 'm-south', cidr: '10.40.0.0/22' },
        { segmentId: 'm-north', cidr: '10.40.4.0/23' },
        { segmentId: 'm-dc', cidr: '10.40.6.0/24' },
        { segmentId: 'm-mgmt', cidr: '10.40.7.0/26' },
      ],
    };
  })(),
  (() => {
    const pool = parseCidr('172.20.16.0/20')!;
    return {
      kind: 'allocation',
      level: 4,
      id: 'l4-multi-20',
      title: 'Мультиоктетный VLSM · Пул /20 (кампусная сеть)',
      subtitle: 'Выделен блок 172.20.16.0/20 (.16.0–.31.255). Разместите 4 крупных сегмента с выравниванием по 3-му октету.',
      poolCidr: pool.canonical,
      poolStartInt: pool.networkInt,
      poolEndInt: pool.broadcastInt,
      poolSize: pool.blockSize,
      poolPrefix: pool.prefix,
      reserved: [],
      segments: [
        makeSegment('m-wh', 'Склад и логистика', 350),
        makeSegment('m-campus-a', 'Кампус А', 1800),
        makeSegment('m-p2p', 'Магистраль P2P', 2, true),
        makeSegment('m-campus-b', 'Кампус Б', 800),
      ],
      hint: '1800 хостов требуют /21 (шаг 8 в 3-м октете: .16.0 или .24.0), 800 хостов — /22 (шаг 4: кратно 4), 350 хостов — /23 (шаг 2: чётный 3-й октет), P2P — /30 или /31.',
      referencePlan: [
        { segmentId: 'm-campus-a', cidr: '172.20.16.0/21' },
        { segmentId: 'm-campus-b', cidr: '172.20.24.0/22' },
        { segmentId: 'm-wh', cidr: '172.20.28.0/23' },
        { segmentId: 'm-p2p', cidr: '172.20.30.0/30' },
      ],
    };
  })(),
  (() => {
    const pool = parseCidr('10.120.8.0/22')!;
    return {
      kind: 'allocation',
      level: 4,
      id: 'l4-multi-22',
      title: 'Мультиоктетный VLSM · Пул /22 (4 смежных /24)',
      subtitle: 'Нарежьте 10.120.8.0/22 (.8.0–.11.255) под крупный офис, серверы, Wi-Fi и камеры.',
      poolCidr: pool.canonical,
      poolStartInt: pool.networkInt,
      poolEndInt: pool.broadcastInt,
      poolSize: pool.blockSize,
      poolPrefix: pool.prefix,
      reserved: [],
      segments: [
        makeSegment('m-cam', 'Камеры', 50),
        makeSegment('m-hq', 'Главный офис', 420),
        makeSegment('m-wifi', 'Корпоративный Wi-Fi', 100),
        makeSegment('m-srv', 'Серверная', 180),
      ],
      hint: '420 хостов → /23 (шаг 2 в 3-м октете: .8.0 или .10.0), 180 хостов → /24 (шаг 1), 100 хостов → /25, 50 хостов → /26.',
      referencePlan: [
        { segmentId: 'm-hq', cidr: '10.120.8.0/23' },
        { segmentId: 'm-srv', cidr: '10.120.10.0/24' },
        { segmentId: 'm-wifi', cidr: '10.120.11.0/25' },
        { segmentId: 'm-cam', cidr: '10.120.11.128/26' },
      ],
    };
  })(),
];

/* ==========================================================================
 * Level 4B · Инженерный (Суммаризация маршрутов + ловушка границы)
 * ========================================================================== */

function makeBinaryRows(prefixBase: string, octets: readonly number[]) {
  return octets.map((octet3) => ({
    cidr: `${prefixBase}.${octet3}.0/24`,
    octet3,
    binary: octetByteBinary(octet3),
  }));
}

const LEVEL4_SUMMARIZATION_TASKS: readonly VlsmSummarizationTask[] = [
  {
    kind: 'summarization',
    level: 4,
    id: 'l4-sum-trap-6-9',
    title: 'Суммаризация маршрутов · Ловушка границы (.6–.9)',
    subtitle:
      'Нужно проанонсировать в OSPF ровно эти 4 сети максимально компактно — без захвата лишних чужих подсетей. Если одним маршрутом нельзя, укажите несколько через запятую.',
    inputNetworks: ['10.20.6.0/24', '10.20.7.0/24', '10.20.8.0/24', '10.20.9.0/24'],
    expectedRoutes: ['10.20.6.0/23', '10.20.8.0/23'],
    isUnalignedTrap: true,
    trapExampleCidr: '10.20.6.0/22',
    hint: 'Проверьте делимость начального 3-го октета (6) на шаг /22 (4) и посмотрите на двоичную границу между .7 (00000111) и .8 (00001000). Меняется 4-й бит — значит, одним /22 их объединить нельзя!',
    explanation:
      '6 не кратно 4: маршрут 10.20.6.0/22 некорректен (роутер сбросит биты в 10.20.4.0/22 и захватит чужие .4 и .5, потеряв .8 и .9). Точная суммаризация без лишних сетей — два /23: 10.20.6.0/23 (.6–.7) и 10.20.8.0/23 (.8–.9).',
    binaryRows: makeBinaryRows('10.20', [6, 7, 8, 9]),
  },
  {
    kind: 'summarization',
    level: 4,
    id: 'l4-sum-aligned-4-7',
    title: 'Суммаризация маршрутов · Выровненный блок /22',
    subtitle:
      'Сверните 4 смежные сети /24 в минимальное количество суммарных маршрутов без захвата лишних адресов.',
    inputNetworks: ['10.30.4.0/24', '10.30.5.0/24', '10.30.6.0/24', '10.30.7.0/24'],
    expectedRoutes: ['10.30.4.0/22'],
    isUnalignedTrap: false,
    hint: 'Сравните двоичную запись 3-го октета для 4, 5, 6 и 7. Сколько старших битов совпадает у всех четырёх чисел? Проверьте, делится ли 4 на 4.',
    explanation:
      'Третий октет 4..7 (00000100..00000111) имеет 6 общих старших битов (8 + 8 + 6 = /22), а начало 4 кратно шагу 4. Все 4 сети идеально сворачиваются в один маршрут 10.30.4.0/22.',
    binaryRows: makeBinaryRows('10.30', [4, 5, 6, 7]),
  },
  {
    kind: 'summarization',
    level: 4,
    id: 'l4-sum-trap-10-13',
    title: 'Суммаризация маршрутов · Проверка кратности (.10–.13)',
    subtitle:
      'Проанонсируйте ровно эти 4 подсети минимальным числом префиксов без утечки соседних сетей.',
    inputNetworks: ['172.16.10.0/24', '172.16.11.0/24', '172.16.12.0/24', '172.16.13.0/24'],
    expectedRoutes: ['172.16.10.0/23', '172.16.12.0/23'],
    isUnalignedTrap: true,
    trapExampleCidr: '172.16.10.0/22',
    hint: 'Для /22 первый октет блока (3-й октет адреса) обязан делиться на 4. Проверьте 10 mod 4 и найдите, на каких чётных границах можно собрать пары /23.',
    explanation:
      '10 не делится на 4, поэтому /22 невозможен без захвата чужих .8–.9 и .14–.15. Минимальное точное покрытие — два /23: 172.16.10.0/23 (.10–.11) и 172.16.12.0/23 (.12–.13).',
    binaryRows: makeBinaryRows('172.16', [10, 11, 12, 13]),
  },
  {
    kind: 'summarization',
    level: 4,
    id: 'l4-sum-aligned-12-15',
    title: 'Суммаризация маршрутов · Чистое сворачивание /22',
    subtitle:
      'Объедините 4 смежные подсети филиала в минимальное число суммарных маршрутов.',
    inputNetworks: ['192.168.12.0/24', '192.168.13.0/24', '192.168.14.0/24', '192.168.15.0/24'],
    expectedRoutes: ['192.168.12.0/22'],
    isUnalignedTrap: false,
    hint: 'Проверьте кратность 12 шагу 4 и посчитайте общие старшие биты у 12, 13, 14, 15.',
    explanation:
      '12 кратно 4 (00001100₂), все 4 сети занимают диапазон .12–.15 с 22 общими битами. Один точный суммарный маршрут: 192.168.12.0/22.',
    binaryRows: makeBinaryRows('192.168', [12, 13, 14, 15]),
  },
];

export function generateVlsmTask(
  level: VlsmLevel,
  seedIndex: number,
  level4Mode: VlsmLevel4Mode = 'multi-octet'
): VlsmTask {
  if (level === 1) return generateLevel1Task(seedIndex);
  if (level === 2) {
    return LEVEL2_TASKS[((seedIndex % LEVEL2_TASKS.length) + LEVEL2_TASKS.length) % LEVEL2_TASKS.length];
  }
  if (level === 3) {
    return LEVEL3_TASKS[((seedIndex % LEVEL3_TASKS.length) + LEVEL3_TASKS.length) % LEVEL3_TASKS.length];
  }
  if (level4Mode === 'summarization') {
    return LEVEL4_SUMMARIZATION_TASKS[
      ((seedIndex % LEVEL4_SUMMARIZATION_TASKS.length) + LEVEL4_SUMMARIZATION_TASKS.length) %
        LEVEL4_SUMMARIZATION_TASKS.length
    ];
  }
  return LEVEL4_MULTIOCTET_TASKS[
    ((seedIndex % LEVEL4_MULTIOCTET_TASKS.length) + LEVEL4_MULTIOCTET_TASKS.length) %
      LEVEL4_MULTIOCTET_TASKS.length
  ];
}

/* ==========================================================================
 * Allocation Evaluation & Live Pool Bar Builder (Levels 2, 3, 4A)
 * ========================================================================== */

function formatAlignmentError(parsed: ParsedCidr, poolPrefix: number): string {
  const step = parsed.blockSize;
  if (parsed.prefix >= 24) {
    const lastOctet = parsed.ipInt & 255;
    const validExamples: string[] = [];
    for (let v = 0; v < 256 && validExamples.length < 4; v += step) {
      validExamples.push(`.${v}`);
    }
    return `Адрес .${lastOctet} не кратен шагу /${parsed.prefix} (${step}): допустимы ${validExamples.join(', ')}${256 / step > 4 ? '…' : ''}`;
  }
  const stepOctet3 = step / 256;
  const octet3 = (parsed.ipInt >>> 8) & 255;
  const lastOctet = parsed.ipInt & 255;
  if (lastOctet !== 0) {
    return `Для /${parsed.prefix} 4-й октет должен быть .0 (сейчас .${lastOctet}), а 3-й октет кратен ${stepOctet3}`;
  }
  const poolOctet3Start = Math.floor((parsed.networkInt >>> 8) & 255);
  return `Адрес ${parsed.ip} не кратен шагу /${parsed.prefix} (${stepOctet3} в 3-м октете): 3-й октет .${octet3} должен делиться на ${stepOctet3} (например, .${poolOctet3Start}.0)`;
}

export function buildPoolBarBlocks(
  task: VlsmAllocationTask,
  inputs: Record<string, string>
): {
  readonly blocks: readonly VlsmPoolBarBlock[];
  readonly overlapRanges: readonly { readonly startOffset: number; readonly length: number }[];
  readonly freeAddresses: number;
  readonly hasOverlap: boolean;
} {
  const blocks: VlsmPoolBarBlock[] = [];
  const intervals: {
    id: string;
    label: string;
    start: number;
    end: number;
    kind: 'reserved' | 'user';
  }[] = [];

  for (const res of task.reserved) {
    blocks.push({
      id: res.id,
      label: res.label,
      cidr: res.cidr,
      startOffset: res.startInt - task.poolStartInt,
      length: res.endInt - res.startInt + 1,
      kind: 'reserved',
    });
    intervals.push({
      id: res.id,
      label: res.label,
      start: res.startInt,
      end: res.endInt,
      kind: 'reserved',
    });
  }

  task.segments.forEach((seg, idx) => {
    const raw = (inputs[seg.id] ?? '').trim();
    if (!raw) return;
    const parsed = parseCidr(raw);
    if (!parsed) return;

    const rawStart = parsed.aligned ? parsed.networkInt : parsed.ipInt;
    const rawEnd = rawStart + parsed.blockSize - 1;
    // Only render on bar if it intersects the pool
    if (rawEnd < task.poolStartInt || rawStart > task.poolEndInt) return;

    const clampedStart = Math.max(task.poolStartInt, rawStart);
    const clampedEnd = Math.min(task.poolEndInt, rawEnd);

    blocks.push({
      id: `user-${seg.id}`,
      label: seg.name,
      cidr: parsed.raw,
      startOffset: clampedStart - task.poolStartInt,
      length: clampedEnd - clampedStart + 1,
      kind: parsed.aligned ? 'user' : 'misaligned',
      colorIndex: idx,
    });

    intervals.push({
      id: seg.id,
      label: seg.name,
      start: clampedStart,
      end: clampedEnd,
      kind: 'user',
    });
  });

  // Compute exact pairwise overlap ranges
  const overlapRanges: { startOffset: number; length: number }[] = [];
  for (let i = 0; i < intervals.length; i++) {
    for (let j = i + 1; j < intervals.length; j++) {
      const a = intervals[i];
      const b = intervals[j];
      const s = Math.max(a.start, b.start);
      const e = Math.min(a.end, b.end);
      if (s <= e) {
        overlapRanges.push({
          startOffset: s - task.poolStartInt,
          length: e - s + 1,
        });
      }
    }
  }

  // Compute union coverage to count free addresses accurately
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  let covered = 0;
  let curS = -1;
  let curE = -1;
  for (const iv of sorted) {
    if (curS === -1) {
      curS = iv.start;
      curE = iv.end;
    } else if (iv.start <= curE + 1) {
      curE = Math.max(curE, iv.end);
    } else {
      covered += curE - curS + 1;
      curS = iv.start;
      curE = iv.end;
    }
  }
  if (curS !== -1) covered += curE - curS + 1;

  return {
    blocks,
    overlapRanges,
    freeAddresses: Math.max(0, task.poolSize - covered),
    hasOverlap: overlapRanges.length > 0,
  };
}

export function evaluateAllocationPlan(
  task: VlsmAllocationTask,
  inputs: Record<string, string>
): VlsmAllocationEvaluation {
  const rows: VlsmRowDiagnostic[] = [];
  const validIntervals: {
    segmentId: string;
    segmentName: string;
    start: number;
    end: number;
    cidr: string;
  }[] = [];

  for (const seg of task.segments) {
    const raw = (inputs[seg.id] ?? '').trim();
    if (!raw) {
      rows.push({
        segmentId: seg.id,
        segmentName: seg.name,
        status: 'error',
        parsed: null,
        message: 'Поле не заполнено — введите подсеть в формате A.B.C.D/prefix.',
      });
      continue;
    }

    const parsed = parseCidr(raw);
    if (!parsed) {
      rows.push({
        segmentId: seg.id,
        segmentName: seg.name,
        status: 'error',
        parsed: null,
        message: 'Неверный формат: используйте запись вида 192.168.10.0/26.',
      });
      continue;
    }

    // Track interval even if misaligned (so overlaps are still caught)
    const effectiveStart = parsed.aligned ? parsed.networkInt : parsed.ipInt;
    const effectiveEnd = effectiveStart + parsed.blockSize - 1;

    if (!parsed.aligned) {
      rows.push({
        segmentId: seg.id,
        segmentName: seg.name,
        status: 'error',
        parsed,
        message: formatAlignmentError(parsed, task.poolPrefix),
      });
      continue;
    }

    if (parsed.networkInt < task.poolStartInt || parsed.broadcastInt > task.poolEndInt) {
      rows.push({
        segmentId: seg.id,
        segmentName: seg.name,
        status: 'error',
        parsed,
        message: `Подсеть ${parsed.canonical} выходит за границы выделенного пула ${task.poolCidr} (${intToIp(task.poolStartInt)}–${intToIp(task.poolEndInt)}).`,
      });
      continue;
    }

    // Track every aligned in-pool block so collisions with reserved/other blocks are always reported
    validIntervals.push({
      segmentId: seg.id,
      segmentName: seg.name,
      start: effectiveStart,
      end: effectiveEnd,
      cidr: parsed.canonical,
    });

    const acceptedPrefixes = seg.allowRfc3021
      ? [seg.requiredPrefix, 31]
      : [seg.requiredPrefix];

    if (parsed.usableHosts < seg.hosts) {
      rows.push({
        segmentId: seg.id,
        segmentName: seg.name,
        status: 'error',
        parsed,
        message: `Нехватка ёмкости: /${parsed.prefix} даёт ${parsed.usableHosts} хостов, а сегменту «${seg.name}» нужно ${seg.hosts}.`,
      });
      continue;
    }

    if (!acceptedPrefixes.includes(parsed.prefix)) {
      rows.push({
        segmentId: seg.id,
        segmentName: seg.name,
        status: 'error',
        parsed,
        message: `Избыточная маска /${parsed.prefix} (${parsed.usableHosts} хостов): для ${seg.hosts} хостов оптимален префикс /${seg.requiredPrefix} (${usableHostsForPrefix(seg.requiredPrefix)} хостов).`,
      });
      continue;
    }

    rows.push({
      segmentId: seg.id,
      segmentName: seg.name,
      status: 'ok',
      parsed,
      message: `${parsed.canonical} · диапазон ${parsed.networkIp}–${parsed.broadcastIp} (${parsed.usableHosts} раб. хостов)`,
    });
  }

  // Check collisions with reserved blocks and between user segments
  const overlapMessages: string[] = [];
  const collidingSegmentIds = new Set<string>();

  for (const iv of validIntervals) {
    for (const res of task.reserved) {
      if (iv.start <= res.endInt && res.startInt <= iv.end) {
        collidingSegmentIds.add(iv.segmentId);
        overlapMessages.push(
          `Перекрытие с занятым блоком: «${iv.segmentName}» (${iv.cidr}) накладывается на ${res.cidr} (${res.label}).`
        );
      }
    }
  }

  for (let i = 0; i < validIntervals.length; i++) {
    for (let j = i + 1; j < validIntervals.length; j++) {
      const a = validIntervals[i];
      const b = validIntervals[j];
      if (a.start <= b.end && b.start <= a.end) {
        collidingSegmentIds.add(a.segmentId);
        collidingSegmentIds.add(b.segmentId);
        overlapMessages.push(
          `Перекрытие диапазонов: «${a.segmentName}» (${a.cidr}) пересекается с «${b.segmentName}» (${b.cidr}).`
        );
      }
    }
  }

  const finalRows: VlsmRowDiagnostic[] = rows.map((row) => {
    if (row.status === 'ok' && collidingSegmentIds.has(row.segmentId)) {
      return {
        ...row,
        status: 'error',
        message: `${row.parsed?.canonical ?? ''} — есть перекрытие с другим блоком (см. ниже).`,
      };
    }
    return row;
  });

  const allRowsOk = finalRows.every((r) => r.status === 'ok');
  const ok = allRowsOk && overlapMessages.length === 0;

  return {
    ok,
    rows: finalRows,
    overlapMessages,
    summaryHeadline: ok
      ? 'План VLSM корректен: все границы выровнены, перекрытий нет!'
      : 'В адресном плане есть ошибки — проверьте диагностику по строкам.',
    summaryDetail: ok
      ? `Все ${task.segments.length} сегментов размещены в пуле ${task.poolCidr} с оптимальными масками и чистыми границами.`
      : overlapMessages.length > 0
        ? overlapMessages[0]
        : 'Исправьте выделенные сегменты и нажмите «Проверить план» ещё раз.',
  };
}

/* ==========================================================================
 * Summarization Evaluation (Level 4B)
 * ========================================================================== */

export function evaluateSummarization(
  task: VlsmSummarizationTask,
  rawInput: string
): VlsmSummarizationEvaluation {
  const tokens = rawInput
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    return {
      ok: false,
      isTrapHit: false,
      headline: 'Введите суммарный маршрут (или несколько через запятую)',
      detail: 'Например: 10.30.4.0/22 или два маршрута через запятую, если один /22 нарушает границу.',
    };
  }

  const parsedList: ParsedCidr[] = [];
  for (const token of tokens) {
    const p = parseCidr(token);
    if (!p) {
      return {
        ok: false,
        isTrapHit: false,
        headline: `Неверный формат маршрута: «${token}»`,
        detail: 'Используйте запись CIDR вида A.B.C.D/prefix (например, 10.20.6.0/23, 10.20.8.0/23).',
      };
    }
    parsedList.push(p);
  }

  // Detect unaligned boundary trap explicitly!
  const misaligned = parsedList.find((p) => !p.aligned);
  if (misaligned) {
    const isExactTrap = task.isUnalignedTrap && misaligned.prefix === 22;
    const stepOctet3 = misaligned.blockSize >= 256 ? misaligned.blockSize / 256 : 1;
    return {
      ok: false,
      isTrapHit: isExactTrap,
      headline: isExactTrap
        ? `Ловушка границы! ${misaligned.raw} нельзя свернуть в один /22`
        : `Невыровненная граница маршрута: ${misaligned.raw}`,
      detail: isExactTrap
        ? `Адрес ${misaligned.ip} не кратен шагу /22 (${stepOctet3} в 3-м октете): роутер сбросит биты в ${misaligned.canonical}, захватит лишние сети и потеряет часть целевых. Разбейте диапазон на два точных /23.`
        : `${formatAlignmentError(misaligned, misaligned.prefix)}. Выровненный адрес для этой маски — ${misaligned.canonical}.`,
    };
  }

  // Exact set comparison against expectedRoutes
  const expectedSet = new Set(task.expectedRoutes.map((r) => parseCidr(r)!.canonical));
  const userSet = new Set(parsedList.map((p) => p.canonical));

  if (
    parsedList.length === expectedSet.size &&
    userSet.size === expectedSet.size &&
    [...expectedSet].every((r) => userSet.has(r))
  ) {
    return {
      ok: true,
      isTrapHit: false,
      headline: task.isUnalignedTrap
        ? 'Точно! Вы обошли ловушку границы и дали минимальное точное покрытие.'
        : 'Верно! Все 4 подсети точно свёрнуты в один маршрут.',
      detail: task.explanation,
    };
  }

  // Check if user covered input networks but over-summarized (leaked extra networks)
  const inputParsed = task.inputNetworks.map((c) => parseCidr(c)!);
  const inputMin = Math.min(...inputParsed.map((p) => p.networkInt));
  const inputMax = Math.max(...inputParsed.map((p) => p.broadcastInt));

  const userCoversAll = inputParsed.every((inp) =>
    parsedList.some((u) => u.networkInt <= inp.networkInt && u.broadcastInt >= inp.broadcastInt)
  );

  if (userCoversAll) {
    const totalUserAddrs = parsedList.reduce((sum, p) => sum + p.blockSize, 0);
    const totalInputAddrs = inputParsed.reduce((sum, p) => sum + p.blockSize, 0);

    if (totalUserAddrs > totalInputAddrs) {
      return {
        ok: false,
        isTrapHit: task.isUnalignedTrap,
        headline: 'Слишком широкий маршрут — захвачены чужие подсети!',
        detail: `Ваш вариант (${[...userSet].join(', ')}) покрывает больше адресов, чем исходные 4 сети (${intToIp(inputMin)}–${intToIp(inputMax)}). ${task.isUnalignedTrap ? 'В этой задаче один общий префикс неизбежно захватывает чужие сети — используйте два точных /23.' : 'Подберите точную маску без захвата соседних блоков.'}`,
      };
    }

    if (parsedList.length > expectedSet.size) {
      return {
        ok: false,
        isTrapHit: false,
        headline: `Маршруты покрывают сети, но их можно свернуть компактнее (${expectedSet.size} вместо ${parsedList.length})`,
        detail: `Вы указали ${parsedList.length} префикса, однако исходные сети объединяются в ${expectedSet.size} выровненный(х) маршрут(а).`,
      };
    }
  }

  return {
    ok: false,
    isTrapHit: false,
    headline: 'Указанные маршруты не покрывают точно все 4 исходные сети',
    detail: `Проверьте, что объединение ваших префиксов в точности совпадает с диапазоном ${task.inputNetworks[0]} … ${task.inputNetworks[task.inputNetworks.length - 1]} без пропусков и лишних сетей.`,
  };
}
