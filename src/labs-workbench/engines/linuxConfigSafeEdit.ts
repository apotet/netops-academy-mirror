import type { LinuxExecResult, LinuxHostState, LinuxScenarioSpec, VfsNode } from './linuxEngine';

export const SAFE_CONFIG_PATH = '/home/student/app.conf';
export const SAFE_CONFIG_BACKUP_PATH = '/home/student/app.conf.bak';
export const SAFE_CONFIG_ORIGINAL = ['APP_NAME=inventory', 'LISTEN_PORT=not-set', 'LOG_LEVEL=info'].join('\n');
export const SAFE_CONFIG_REPAIRED = SAFE_CONFIG_ORIGINAL.replace('LISTEN_PORT=not-set', 'LISTEN_PORT=8080');

export interface LinuxConfigSafeEditState {
  readHelp?: boolean;
  sawInitialError?: boolean;
  everEdited?: boolean;
  editedWithoutBackup?: boolean;
  backupCreated?: boolean;
  comparedRepair?: boolean;
  restoredFromBackup?: boolean;
  verifiedRollback?: boolean;
}

type CommandOutcome = { nextState: LinuxHostState; result: LinuxExecResult };
const commandHelpLines = [
  'Использование: config-check [ФАЙЛ]',
  'Проверяет конфигурацию приложения (по умолчанию: ~/app.conf).',
  'LISTEN_PORT должен быть целым числом от 1 до 65535. Проверка не меняет файл.',
  'Код завершения: 0 — конфигурация допустима; 1 — ошибка конфигурации.',
];

function pathFrom(state: LinuxHostState, name: string): string {
  const home = state.user === 'root' ? '/root' : `/home/${state.user}`;
  const path = name === '~' ? home : name.startsWith('~/') ? `${home}/${name.slice(2)}` : name;
  const parts: string[] = [];
  for (const part of (path.startsWith('/') ? path : `${state.cwd}/${path}`).split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return `/${parts.join('/')}`;
}

function words(raw: string): string[] | null {
  const lexed = raw.trim().match(/"(?:[^"\\]|\\.)*"|'[^']*'|[^\s'"|<>;&]+|[|<>;&]/g) ?? [];
  if (lexed.some((s) => '>|<;&'.includes(s) && s.length === 1)) return null;
  // Refuse unmatched quotes rather than silently dropping them.
  if (lexed.join('') !== raw.trim().replace(/\s+(?=(?:[^'"]|'[^']*'|"[^"]*")*$)/g, '')) return null;
  return lexed.map((w) => w.replace(/^(['"])(.*)\1$/, '$2'));
}

function access(state: LinuxHostState, node: VfsNode, bit: 1 | 4): boolean {
  if (state.user === 'root') return true;
  const shift = state.user === node.owner ? 6 : state.groups.includes(node.group) ? 3 : 0;
  return Boolean(Number.parseInt(node.mode, 8) & (bit << shift));
}

function readable(state: LinuxHostState, path: string): { content: string } | { error: string } {
  const elements = path.split('/').filter(Boolean);
  let current = '';
  for (const name of elements.slice(0, -1)) {
    current += `/${name}`;
    const parent = state.vfs[current];
    if (!parent) return { error: 'No such file or directory' };
    if (parent.kind !== 'dir') return { error: 'Not a directory' };
    if (!access(state, parent, 1)) return { error: 'Permission denied' };
  }
  const node = state.vfs[path];
  if (!node) return { error: 'No such file or directory' };
  if (node.kind === 'dir') return { error: 'Is a directory' };
  if (!access(state, node, 4)) return { error: 'Permission denied' };
  return { content: node.content ?? '' };
}

function fileContent(state: LinuxHostState, path: string): string | undefined {
  const node = state.vfs[path];
  return node?.kind === 'file' ? node.content ?? '' : undefined;
}

function diagnose(content: string): { err?: string; port?: number } {
  const portLines = content.split(/\r?\n/).map((line) => line.trim()).filter((line) => /^LISTEN_PORT\s*=/.test(line));
  if (portLines.length !== 1) return { err: 'ожидается ровно одна настройка LISTEN_PORT' };
  const value = portLines[0].slice(portLines[0].indexOf('=') + 1).trim();
  const port = Number(value);
  if (!/^\d{1,5}$/.test(value) || port < 1 || port > 65535) {
    return { err: `LISTEN_PORT: «${value}» не является номером порта от 1 до 65535` };
  }
  return { port };
}

function diffLines(left: string, right: string, leftPath: string, rightPath: string, unified: boolean): string[] {
  if (left === right) return [];
  const a = left.length === 0 ? [] : left.split('\n');
  const b = right.length === 0 ? [] : right.split('\n');
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < a.length - prefix && suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++;
  const aDiff = a.slice(prefix, a.length - suffix);
  const bDiff = b.slice(prefix, b.length - suffix);
  const range = (start: number, count: number) => count <= 1 ? String(start + Number(count === 1)) : `${start + 1},${start + count}`;
  if (!unified) {
    const operation = aDiff.length === 0 ? 'a' : bDiff.length === 0 ? 'd' : 'c';
    return [
      `${range(prefix, aDiff.length)}${operation}${range(prefix, bDiff.length)}`,
      ...aDiff.map((line) => `< ${line}`),
      ...(operation === 'c' ? ['---'] : []),
      ...bDiff.map((line) => `> ${line}`),
    ];
  }
  const contextBefore = a.slice(Math.max(0, prefix - 3), prefix);
  const contextAfter = a.slice(a.length - suffix, a.length - suffix + 3);
  const contextSize = contextBefore.length + contextAfter.length;
  const hunkStart = prefix - contextBefore.length;
  const unifiedRange = (count: number) => `${hunkStart + Number(count > 0)},${count}`;
  return [
    `--- ${leftPath}`,
    `+++ ${rightPath}`,
    `@@ -${unifiedRange(aDiff.length + contextSize)} +${unifiedRange(bDiff.length + contextSize)} @@`,
    ...contextBefore.map((line) => ` ${line}`),
    ...aDiff.map((line) => `-${line}`),
    ...bDiff.map((line) => `+${line}`),
    ...contextAfter.map((line) => ` ${line}`),
  ];
}

export function executeConfigSafeEditCommand(state: LinuxHostState, raw: string): CommandOutcome | undefined {
  if (!state.configSafeEdit) return undefined;
  const tokens = words(raw);
  if (!tokens) return undefined;
  const [cmd, ...args] = tokens;
  const output = (stdout: string[] = [], stderr: string[] = [], exitCode = 0,
    patch?: Partial<LinuxConfigSafeEditState>): CommandOutcome => ({
    nextState: patch ? { ...state, configSafeEdit: { ...state.configSafeEdit, ...patch } } : state,
    result: { stdout, stderr, exitCode, mutated: Boolean(patch) },
  });
  if ((cmd === 'config-check' && args.length === 1 && args[0] === '--help') ||
    ((cmd === 'man' || cmd === 'help') && args.length === 1 && args[0] === 'config-check')) {
    return output(commandHelpLines, [], 0, { readHelp: true });
  }
  if (cmd === 'help' && !args.length) {
    return output([
      'Локальная справка учебного хоста:',
      '  Ориентация и чтение: pwd, ls, cat, head, grep',
      '  Файлы и правка: cp, mv, rm, echo, sed',
      '  Проверка конфига: config-check [ФАЙЛ], config-check --help, man config-check',
      '  Сравнение файлов: diff [-u] ИСХОДНЫЙ ИЗМЕНЁННЫЙ',
    ]);
  }
  if (cmd === 'config-check') {
    if (args.length > 1 || args[0]?.startsWith('-')) return output([], ['config-check: используйте --help'], 2);
    const label = args[0] ?? SAFE_CONFIG_PATH;
    const path = pathFrom(state, label);
    const source = readable(state, path);
    if ('error' in source) return output([], [`config-check: ${label}: ${source.error}`], 2);
    const result = diagnose(source.content);
    if (result.err) {
      const initialError = path === SAFE_CONFIG_PATH && source.content === SAFE_CONFIG_ORIGINAL;
      const patch: Partial<LinuxConfigSafeEditState> | undefined = initialError
        ? { sawInitialError: state.configSafeEdit.sawInitialError || !state.configSafeEdit.everEdited,
          verifiedRollback: Boolean(state.configSafeEdit.restoredFromBackup && state.configSafeEdit.comparedRepair) }
        : undefined;
      return output([], [`config-check: ${label}: ${result.err}`], 1, patch);
    }
    return output([`config-check: OK, LISTEN_PORT=${result.port}`]);
  }
  if (cmd !== 'diff') return undefined;
  if (args.length === 1 && args[0] === '--help') {
    return output(['diff [-u] ФАЙЛ1 ФАЙЛ2', 'Коды: 0 — одинаковы; 1 — различаются; 2 — ошибка.'], [], 0, { readHelp: true });
  }
  const unified = args[0] === '-u' || args[0] === '--unified';
  const positional = (unified ? args.slice(1) : args).filter((arg, i) => !(i === 0 && arg === '--'));
  if (positional.length !== 2 || positional.some((arg) => arg.startsWith('-'))) {
    return output([], ['diff: использование: diff [-u] ФАЙЛ1 ФАЙЛ2'], 2);
  }
  const [leftPath, rightPath] = positional.map((label) => pathFrom(state, label));
  const left = readable(state, leftPath);
  const right = readable(state, rightPath);
  if ('error' in left) return output([], [`diff: ${positional[0]}: ${left.error}`], 2);
  if ('error' in right) return output([], [`diff: ${positional[1]}: ${right.error}`], 2);
  if (left.content.length > 16384 || right.content.length > 16384) {
    return output([], ['diff: файлы превышают лимит учебного сравнения (16 КБ)'], 2);
  }
  const stdout = diffLines(left.content, right.content, positional[0], positional[1], unified);
  const representsRepair = stdout.length > 0 && state.configSafeEdit.backupCreated &&
    ((leftPath === SAFE_CONFIG_BACKUP_PATH && rightPath === SAFE_CONFIG_PATH) ||
      (leftPath === SAFE_CONFIG_PATH && rightPath === SAFE_CONFIG_BACKUP_PATH)) &&
    fileContent(state, SAFE_CONFIG_BACKUP_PATH) === SAFE_CONFIG_ORIGINAL &&
    fileContent(state, SAFE_CONFIG_PATH) === SAFE_CONFIG_REPAIRED;
  return output(stdout, [], Number(stdout.length > 0), representsRepair ? { comparedRepair: true } : undefined);
}

export function trackConfigSafeEditCommand(before: LinuxHostState, raw: string, out: CommandOutcome): CommandOutcome {
  const previous = before.configSafeEdit;
  const tracked = out.nextState.configSafeEdit;
  if (!previous || !tracked) return out;
  const oldConfig = fileContent(before, SAFE_CONFIG_PATH);
  const newConfig = fileContent(out.nextState, SAFE_CONFIG_PATH);
  const oldBackup = fileContent(before, SAFE_CONFIG_BACKUP_PATH);
  const newBackup = fileContent(out.nextState, SAFE_CONFIG_BACKUP_PATH);
  const rawTokens = words(raw);
  const cmd = rawTokens?.[0];
  const paths = rawTokens?.slice(1).filter((token) => !token.startsWith('-')).map((token) => pathFrom(before, token));
  const copied = out.result.exitCode === 0 && cmd === 'cp' && paths?.length === 2;
  const correctBackup = copied && paths[0] === SAFE_CONFIG_PATH && paths[1] === SAFE_CONFIG_BACKUP_PATH &&
    oldConfig === SAFE_CONFIG_ORIGINAL && newBackup === SAFE_CONFIG_ORIGINAL && !previous.everEdited;
  const restored = copied && paths[0] === SAFE_CONFIG_BACKUP_PATH && paths[1] === SAFE_CONFIG_PATH &&
    oldBackup === SAFE_CONFIG_ORIGINAL && newConfig === SAFE_CONFIG_ORIGINAL &&
    oldConfig !== SAFE_CONFIG_ORIGINAL && previous.backupCreated && previous.comparedRepair;
  const patch: Partial<LinuxConfigSafeEditState> = {};
  if (correctBackup) patch.backupCreated = true;
  if (oldBackup !== newBackup && newBackup !== SAFE_CONFIG_ORIGINAL) {
    patch.backupCreated = false;
    patch.comparedRepair = false;
    patch.restoredFromBackup = false;
    patch.verifiedRollback = false;
  }
  if (oldConfig !== newConfig) {
    patch.everEdited = true;
    if (!previous.everEdited && !previous.backupCreated) patch.editedWithoutBackup = true;
    patch.restoredFromBackup = Boolean(restored);
    patch.verifiedRollback = false;
  }
  if (!Object.keys(patch).length) return out;
  return {
    nextState: { ...out.nextState, configSafeEdit: { ...tracked, ...patch } },
    result: { ...out.result, mutated: true },
  };
}

const starterDir = (owner: 'root' | 'student'): VfsNode => ({ kind: 'dir', owner, group: owner, mode: '0755' });
export const CONFIG_SAFE_EDIT_HINTS: readonly [string, string] = [
  'Сначала выясните, что делает проверка и на какую строку она жалуется. Сохраните исходное состояние до любых правок.',
  'Исправьте только настройку порта, сравните старый и новый файлы. Для учебного отката верните именно сохранённую копию и повторите ту же проверку.',
];

export const LINUX_CONFIG_SAFE_EDIT_SCENARIO: LinuxScenarioSpec = {
  id: 'linux-config-safe-edit',
  code: '0.6',
  aliases: ['0.6', 'config-safe-edit'],
  revision: 1,
  trackId: 'track-0-first-steps',
  title: 'Безопасная правка конфига и откат',
  subtitle: 'cfg-lab01 · справка, резервная копия, сравнение и откат',
  difficulty: 1,
  brief: 'У приложения неверный порт. Разберитесь с проверкой, сохраните исходник, исправьте конфиг и отрепетируйте откат.',
  description: 'В домашнем каталоге есть app.conf и учебная проверка config-check. Прочитайте справку и воспроизведите ошибку. До изменения сохраните app.conf.bak. Измените только порт на 8080, сравните оба файла, потом восстановите оригинал из копии и повторите проверку: исходная ошибка должна вернуться.',
  hint: CONFIG_SAFE_EDIT_HINTS[0],
  showDetailsInDrill: true,
  reviewRequiresAllGoals: true,
  suggestedCommands: [],
  referenceSolution: [
    'config-check --help',
    'config-check',
    'cat app.conf',
    'cp app.conf app.conf.bak',
    "sed -i 's/^LISTEN_PORT=.*/LISTEN_PORT=8080/' app.conf",
    'diff -u app.conf.bak app.conf',
    'config-check',
    'cp app.conf.bak app.conf',
    'config-check',
  ],
  initialState: () => ({
    hostname: 'cfg-lab01',
    user: 'student',
    groups: ['student'],
    cwd: '/home/student',
    vfs: {
      '/': starterDir('root'),
      '/home': starterDir('root'),
      '/home/student': starterDir('student'),
      [SAFE_CONFIG_PATH]: { kind: 'file', owner: 'student', group: 'student', mode: '0644', content: SAFE_CONFIG_ORIGINAL },
    },
    interfaces: [{ name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 }],
    routes: [],
    services: [],
    logs: [],
    flags: { readFiles: [], successfulPings: [] },
    configSafeEdit: {},
  }),
  goals: [
    {
      id: 'config-understand-error',
      label: 'Прочитать справку и воспроизвести исходную ошибку',
      check: (s) => Boolean(s.configSafeEdit?.readHelp && s.configSafeEdit.sawInitialError),
    },
    {
      id: 'config-backup-before-edit',
      label: 'Сохранить резервную копию до правки',
      check: (s) => Boolean(s.configSafeEdit?.backupCreated && fileContent(s, SAFE_CONFIG_BACKUP_PATH) === SAFE_CONFIG_ORIGINAL),
      failHint: (s) => s.configSafeEdit?.editedWithoutBackup
        ? 'Изменения появились раньше резервной копии. Начните заново и сохраните исходник до правки.'
        : undefined,
    },
    {
      id: 'config-compare-change',
      label: 'Сравнить копию и исправленный конфиг',
      check: (s) => Boolean(s.configSafeEdit?.comparedRepair &&
        (fileContent(s, SAFE_CONFIG_PATH) === SAFE_CONFIG_REPAIRED || s.configSafeEdit.restoredFromBackup)),
    },
    {
      id: 'config-restore-and-verify',
      label: 'Восстановить оригинал из копии и подтвердить исходное поведение',
      check: (s) => Boolean(s.configSafeEdit?.restoredFromBackup && s.configSafeEdit.verifiedRollback &&
        fileContent(s, SAFE_CONFIG_PATH) === SAFE_CONFIG_ORIGINAL),
    },
  ],
};
