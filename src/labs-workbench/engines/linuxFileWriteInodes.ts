import type { LinuxExecResult, LinuxHostState, LinuxScenarioSpec, VfsNode } from './linuxEngine';

const MOUNT = '/var/lib/reports';
const DEVICE = '/dev/vdb1';
const OUTBOX = MOUNT + '/outbox';
const RETRY = MOUNT + '/retry';
const TARGET = OUTBOX + '/report.txt';
const INODES = 4096;
const TARGET_CONTENT = 'report-ok';
const RETRIES = Array.from({ length: 8 }, (_, i) => RETRY + '/retry-' + String(i + 1).padStart(3, '0') + '.tmp');

const dir = (owner = 'root', mode = '0755'): VfsNode => ({ kind: 'dir', owner, group: owner, mode });
const file = (content: string, owner = 'root', mode = '0644'): VfsNode => ({ kind: 'file', owner, group: owner, mode, content });
const mountRequiredVfs: Record<string, VfsNode> = {
  [MOUNT]: dir(),
  [OUTBOX]: dir('netops', '0750'),
  [OUTBOX + '/README.txt']: file('Служебное описание для отчётов. Не удалять.', 'netops', '0640'),
  [RETRY]: dir('netops', '0750'),
  [RETRY + '/active.retry']: file('Активная попытка. Файл нужно оставить.', 'netops', '0640'),
};

const INODES_OUTSIDE_VISIBLE_VFS = INODES - Object.keys(mountRequiredVfs).length - RETRIES.length;
const onMount = (path: string) => path === MOUNT || path.startsWith(MOUNT + '/');
const inodeUsed = (state: LinuxHostState) =>
  INODES_OUTSIDE_VISIBLE_VFS + Object.keys(state.vfs).filter(onMount).length;

export interface LinuxFileWriteInodesState {
  reproduced?: boolean;
  inspectedPermissions?: boolean;
  inspectedBlocks?: boolean;
  inspectedInodes?: boolean;
  inspectedMount?: boolean;
  verifiedContent?: string;
}

type Output = { nextState: LinuxHostState; result: LinuxExecResult };

function shellWords(raw: string): string[] {
  return (raw.trim().match(/"[^"]*"|'[^']*'|[^\s]+/g) ?? []).map((arg) => arg.replace(/^(['"])(.*)\1$/, '$2'));
}

function absolutePath(state: LinuxHostState, raw: string): string {
  const home = state.user === 'root' ? '/root' : '/home/' + state.user;
  const path = raw === '~' ? home : raw.startsWith('~/') ? home + raw.slice(1) : raw;
  const parts: string[] = [];
  for (const segment of (path.startsWith('/') ? path : state.cwd + '/' + path).split('/')) {
    if (segment === '..') parts.pop();
    else if (segment && segment !== '.') parts.push(segment);
  }
  return '/' + parts.join('/');
}

const type = 'ext4';
const mountOptions = 'rw,relatime';
const mounts = [
  { target: '/', source: '/dev/sda1', type, options: mountOptions },
  { target: '/tmp', source: 'tmpfs', type: 'tmpfs', options: 'rw,nosuid,nodev' },
  { target: MOUNT, source: DEVICE, type, options: mountOptions },
] as const;

function selectedMount(state: LinuxHostState, path: string) {
  const absolute = absolutePath(state, path);
  if (absolute === DEVICE || onMount(absolute)) return mounts[2];
  if (absolute === '/tmp' || absolute.startsWith('/tmp/')) return mounts[1];
  return mounts[0];
}

function observed(state: LinuxHostState, key: keyof Omit<LinuxFileWriteInodesState, 'verifiedContent'>, stdout: string[]): Output {
  const previous = state.fileWriteInodes!;
  if (previous[key]) return { nextState: state, result: { stdout, stderr: [], exitCode: 0, mutated: false } };
  return {
    nextState: { ...state, fileWriteInodes: { ...previous, [key]: true } },
    result: { stdout, stderr: [], exitCode: 0, mutated: true },
  };
}

export function executeFileWriteInodesCommand(state: LinuxHostState, raw: string): Output | undefined {
  if (!state.fileWriteInodes) return undefined;
  const [first, ...words] = shellWords(raw);
  const [command, ...args] = first === 'sudo' ? words : [first, ...words];
  if (!['df', 'mount', 'findmnt'].includes(command)) return undefined;
  const result = (stdout: string[], stderr: string[] = [], exitCode = 0): Output =>
    ({ nextState: state, result: { stdout, stderr, exitCode, mutated: false } });
  const unsupported = () => result([], [command + ': аргументы не поддерживаются в учебной модели'], 1);

  if (command === 'mount') {
    if (args.length) return unsupported();
    return observed(state, 'inspectedMount', mounts.map(({ source, target, type: fsType, options }) =>
      source + ' on ' + target + ' type ' + fsType + ' (' + options + ')'));
  }

  if (command === 'findmnt') {
    const query = args[0] === '-T' || args[0] === '--target' ? args.slice(1) : args;
    if (query.length > 1 || (args.length && query.length !== 1) || query[0]?.startsWith('-')) return unsupported();
    const targets = query.length ? [selectedMount(state, query[0])] : mounts;
    const stdout = [
      'TARGET                  SOURCE     FSTYPE  OPTIONS',
      ...targets.map((m) => m.target.padEnd(24) + m.source.padEnd(11) + m.type.padEnd(8) + m.options),
    ];
    return targets.some((m) => m.target === MOUNT) ? observed(state, 'inspectedMount', stdout) : result(stdout);
  }

  let inodes = false;
  let human = false;
  let showType = false;
  const targets: string[] = [];
  for (const arg of args) {
    if (arg === '--inodes') inodes = true;
    else if (arg === '--human-readable') human = true;
    else if (arg === '--print-type') showType = true;
    else if (/^-[ihTP]+$/.test(arg)) {
      inodes ||= arg.includes('i');
      human ||= arg.includes('h');
      showType ||= arg.includes('T');
    } else if (arg.startsWith('-') || /^(?:[|;&<>]|&&|\|\|)$/.test(arg)) return unsupported();
    else targets.push(arg);
  }
  const absent = targets.find((p) => !state.vfs[absolutePath(state, p)] &&
    !mounts.some((m) => m.source.startsWith('/dev/') && m.source === absolutePath(state, p)));
  if (absent) return result([], ["df: " + absent + ': No such file or directory'], 1);
  const rows = targets.length ? [...new Set(targets.map((p) => selectedMount(state, p)))] : mounts;
  const numInodes = inodeUsed(state);
  const bytesInUse = Object.entries(state.vfs).filter(([path]) => onMount(path)).reduce((sum, [, node]) => {
    // A directory or any nonempty file occupies at least one 4 KiB block, independent of its inode.
    const length = node.kind === 'file' ? new TextEncoder().encode(node.content ?? '').length : 4096;
    return sum + Math.ceil(length / 4096) * 4096;
  }, 0);
  const stdout = [
    'Filesystem'.padEnd(14) + (showType ? 'Type'.padEnd(9) : '') +
      (inodes ? 'Inodes     IUsed    IFree   IUse%  Mounted on'
        : (human ? 'Size'.padEnd(11) : '1K-blocks'.padEnd(11)) + 'Used'.padEnd(11) + 'Avail'.padEnd(11) + 'Use%'.padEnd(7) + 'Mounted on'),
    ...rows.map((m) => {
      const prefix = m.source.padEnd(14) + (showType ? m.type.padEnd(9) : '');
      if (inodes) {
        const [total, used] = m.target === MOUNT ? [INODES, numInodes] : m.target === '/tmp' ? [16384, 4] : [65536, 9353];
        const available = Math.max(0, total - used);
        return prefix + String(total).padEnd(11) + String(used).padEnd(9) +
          String(available).padEnd(8) + (Math.min(100, Math.ceil(100 * used / total)) + '%').padEnd(7) + m.target;
      }
      const size = (m.target === MOUNT ? 12 : m.target === '/tmp' ? 0.5 : 20) * 1024 * 1024;
      const used = m.target === MOUNT ? 3 * 1024 * 1024 + Math.ceil(bytesInUse / 1024)
        : m.target === '/tmp' ? 16 : 4 * 1024 * 1024;
      const format = (kib: number) => {
        if (!human) return String(kib);
        if (kib >= 1024 * 1024) return (kib / (1024 * 1024)).toFixed(1) + 'G';
        if (kib >= 1024) return (kib / 1024).toFixed(0) + 'M';
        return kib + 'K';
      };
      return prefix + format(size).padEnd(11) + format(used).padEnd(11) +
        format(size - used).padEnd(11) + (Math.ceil(100 * used / size) + '%').padEnd(7) + m.target;
    }),
  ];
  if (rows.some((m) => m.target === MOUNT)) {
    if (inodes && numInodes === INODES) return observed(state, 'inspectedInodes', stdout);
    if (!inodes) return observed(state, 'inspectedBlocks', stdout);
  }
  return result(stdout);
}

function hasSafeMount(state: LinuxHostState): boolean {
  return Object.entries(mountRequiredVfs).every(([path, expected]) => {
    const actual = state.vfs[path];
    return actual?.kind === expected.kind && actual.mode === expected.mode && actual.owner === expected.owner &&
      actual.group === expected.group && actual.content === expected.content;
  });
}

function diagnosed(state: LinuxHostState): boolean {
  const entry = state.fileWriteInodes;
  return Boolean(entry?.inspectedPermissions && entry.inspectedBlocks && entry.inspectedInodes && entry.inspectedMount);
}

function staleCleared(state: LinuxHostState): boolean {
  return hasSafeMount(state) && RETRIES.some((path) => !state.vfs[path]) &&
    inodeUsed(state) < INODES + (state.vfs[TARGET]?.kind === 'file' ? 1 : 0);
}

export function trackFileWriteInodesCommand(before: LinuxHostState, raw: string, output: Output): Output {
  if (!before.fileWriteInodes || !output.nextState.fileWriteInodes) return output;
  const { nextState, result } = output;
  const evidence = nextState.fileWriteInodes!;
  const created = Object.keys(nextState.vfs).filter((path) => onMount(path) && !before.vfs[path]);
  if (created.length && inodeUsed(nextState) > INODES) {
    const exhaustedAt = created[0];
    const reproduced = Boolean(evidence.reproduced || (
      exhaustedAt === TARGET && nextState.vfs[TARGET]?.kind === 'file' && inodeUsed(before) === INODES && hasSafeMount(before)
    ));
    return {
      nextState: { ...before, fileWriteInodes: { ...before.fileWriteInodes, reproduced } },
      result: {
        stdout: [], stderr: [exhaustedAt + ': No space left on device'], exitCode: 1,
        mutated: reproduced !== Boolean(before.fileWriteInodes.reproduced),
      },
    };
  }

  const proposed = { ...evidence };
  const [first, ...words] = shellWords(raw);
  const [command, ...args] = first === 'sudo' ? words : [first, ...words];
  if (result.exitCode === 0) {
    const flags = args.filter((arg) => arg.startsWith('-')).join('');
    const paths = args.filter((arg) => !arg.startsWith('-'));
    if (hasSafeMount(nextState) && ((command === 'ls' && flags.includes('d') && flags.includes('l')) || command === 'stat') &&
        paths.some((arg) => absolutePath(before, arg) === OUTBOX) &&
        result.stdout.some((line) => /(?:^|[\s/])drwxr-x---(?:\s|\))/.test(line))) {
      proposed.inspectedPermissions = true;
    }
    if (command === 'cat' && paths.length === 1 && absolutePath(before, paths[0]) === TARGET &&
        result.stdout.join('\n') === nextState.vfs[TARGET]?.content &&
        nextState.vfs[TARGET]?.content === TARGET_CONTENT) {
      proposed.verifiedContent = TARGET_CONTENT;
    }
  }
  if (nextState.vfs[TARGET]?.kind !== 'file' || nextState.vfs[TARGET]?.content !== proposed.verifiedContent) {
    delete proposed.verifiedContent;
  }
  if (proposed.inspectedPermissions === evidence.inspectedPermissions && proposed.verifiedContent === evidence.verifiedContent) return output;
  return { nextState: { ...nextState, fileWriteInodes: proposed }, result: { ...result, mutated: true } };
}

export const LINUX_FILE_WRITE_INODES_HINTS = [
  'Сравните права каталога, свободное место и состояние файловой системы именно там, где должна появиться запись.',
  'Для каждого нового файла нужна отдельная запись метаданных, даже если сам файл пуст. Уберите только подтверждённые временные файлы и проверьте новую запись в исходном каталоге.',
] as const;

export const LINUX_FILE_WRITE_INODES_SCENARIO: LinuxScenarioSpec = {
  id: 'linux-file-write-inodes', code: '1.5', aliases: ['1.5', 'file-write-inodes'], revision: 1,
  trackId: 'track-1-permissions', difficulty: 2,
  title: 'Файл не записывается: права, место или inode?',
  subtitle: 'fs-ops01 · права каталога · блоки · inode · точка монтирования',
  brief: 'Служба не может создать очередной отчёт. Воспроизведите сбой, выясните причину и проверьте запись после исправления.',
  description: 'Воспроизведите отказ при записи строки report-ok в ' + TARGET +
    '. Проверьте права каталога, свободные блоки и inode на целевой файловой системе, а также режим её монтирования. ' +
    'На стенде разрешено удалять только подтверждённые устаревшие файлы retry-*.tmp в ' + RETRY +
    '. Остальные файлы и права оставьте без изменений. Запишите report-ok именно в исходный файл и прочитайте его.',
  hint: LINUX_FILE_WRITE_INODES_HINTS[0],
  suggestedCommands: [], reviewRequiresAllGoals: true, showDetailsInDrill: true,
  compatNote: 'Диагностика и запись работают с учебной файловой системой. На реальном сервере сначала согласуйте безопасную очистку.',
  referenceSolution: [
    "echo 'report-ok' > " + TARGET,
    'ls -ld ' + OUTBOX,
    'df -h ' + OUTBOX,
    'df -i ' + OUTBOX,
    'findmnt -T ' + OUTBOX,
    'ls -l ' + RETRY,
    'rm ' + RETRIES[0],
    "echo 'report-ok' > " + TARGET,
    'cat ' + TARGET,
  ],
  initialState: () => ({
    hostname: 'fs-ops01', user: 'netops', groups: ['netops'], cwd: '/home/netops',
    vfs: {
      '/': dir(), '/home': dir(), '/home/netops': dir('netops'), '/tmp': dir('root', '0777'),
      '/var': dir(), '/var/lib': dir(), ...structuredClone(mountRequiredVfs),
      ...Object.fromEntries(RETRIES.map((path) => [path, file('', 'netops', '0640')])),
    },
    interfaces: [{ name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, carrierUp: true, mtu: 65536,
      ipv4: { address: '127.0.0.1', prefix: 8 } }],
    routes: [], services: [], logs: [], flags: { readFiles: [], successfulPings: [] },
    fileWriteInodes: {},
  }),
  goals: [
    { id: 'inode15-reproduce', label: 'Воспроизведён отказ создания отчёта в исходном каталоге', check: (s) => Boolean(s.fileWriteInodes?.reproduced) },
    { id: 'inode15-diagnosis', label: 'Проверены права, блоки, inode и режим монтирования', check: diagnosed },
    { id: 'inode15-safe-cleanup', label: 'Освобождён inode без изменения прав и удаления нужных файлов', check: staleCleared },
    { id: 'inode15-actual-write', label: 'Отчёт записан в исходный файл и прочитан обратно', check: (s) =>
      Boolean(s.fileWriteInodes?.reproduced) && diagnosed(s) && staleCleared(s) &&
      s.vfs[TARGET]?.kind === 'file' && s.vfs[TARGET]?.content === TARGET_CONTENT &&
      s.fileWriteInodes?.verifiedContent === TARGET_CONTENT },
  ],
};
