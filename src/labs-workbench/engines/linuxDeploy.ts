import type { LinuxExecResult, LinuxHostState } from './linuxEngine';

export const DEPLOY_ROOT = '/home/netops/release';
export const DEPLOY_KEY = '/home/netops/.ssh/id_ed25519';
export const DEPLOY_TOKEN = 'netops-prod-2026'; // Synthetic lab token; never sent over the network.
export const DEPLOY_URL = 'http://10.80.0.10:8080';
export const DEPLOY_PEER = 'backup@10.80.0.20';
export const DEPLOY_FILES = ['app.conf', 'nginx.conf', 'static/index.html'] as const;
const CACHE = 'cache.tmp';

export interface LinuxDeployState {
  remoteApp: Record<string, string>;
  remoteBackup: Record<string, string>;
  healthSeen?: boolean;
  scpBackup?: boolean;
  rsyncRun?: boolean;
  deployedSnapshot?: string;
}

const local = (s: LinuxHostState, rel: string) => s.vfs[DEPLOY_ROOT + '/' + rel];

export function deployBackupReady(s: LinuxHostState): boolean {
  const app = local(s, 'app.conf');
  return Boolean(s.deploy?.scpBackup && app?.kind === 'file' &&
    s.deploy.remoteBackup['app.conf'] === (app.content ?? ''));
}

export function deploySyncReady(s: LinuxHostState): boolean {
  return Boolean(s.deploy?.rsyncRun && !Object.hasOwn(s.deploy.remoteApp, CACHE) && DEPLOY_FILES.every((rel) => {
    const file = local(s, rel);
    return file?.kind === 'file' && s.deploy!.remoteApp[rel] === (file.content ?? '');
  }));
}

function snapshot(s: LinuxDeployState): string {
  return JSON.stringify(Object.entries(s.remoteApp).sort(([a], [b]) => a.localeCompare(b)));
}

export function deployApplied(s: LinuxHostState): boolean {
  return Boolean(s.deploy?.deployedSnapshot && deploySyncReady(s) &&
    s.deploy.deployedSnapshot === snapshot(s.deploy));
}

// Tokenize only this command's argv. No shell expansion, evaluation, or execution.
function words(line: string): string[] | undefined {
  const argv: string[] = [];
  let word = '', open = false, quote = '';
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === quote) quote = '';
    else if (!quote && (char === "'" || char === '"')) { quote = char; open = true; }
    else if (char === '\\' && quote !== "'") {
      const next = line[i + 1];
      if (next === undefined) return undefined;
      if (!quote || /[\\"$`]/.test(next)) { word += next; i += 1; } else word += char;
      open = true;
    } else if (!quote && /\s/.test(char)) {
      if (open) argv.push(word);
      word = '';
      open = false;
    } else if (!quote && /[<>|;&`]/.test(char)) return undefined;
    else { word += char; open = true; }
  }
  if (quote) return undefined;
  if (open) argv.push(word);
  return argv;
}

type Read = (path: string) => boolean;
type Result = Omit<LinuxExecResult, 'mutated'>;
const result = (stdout: string[] = [], stderr: string[] = [], exitCode = 0): Result => ({ stdout, stderr, exitCode });
const error = (message: string, status = 1): Result => result([], [message], status);

export function runLinuxDeploy(
  s: LinuxHostState,
  line: string,
  resolve: (path: string) => string,
  readable: Read,
): Result | undefined {
  const setup = s.deploy;
  if (!setup || !/^(?:curl|scp|rsync)(?=\s|$)/.test(line)) return undefined;
  const argv = words(line);
  if (!argv) return error('Учебный стенд: проверьте кавычки; конвейеры и управляющие операторы здесь не поддерживаются.', 2);
  const [cmd, ...args] = argv;
  if (cmd === 'curl') {
    let include = false, verbose = false, fail = false, method = '', body: string | undefined;
    const headers = new Map<string, string>();
    const urls: string[] = [];
    for (let i = 0; i < args.length; i += 1) {
      const a = args[i];
      if (a === '-X' || a === '--request') {
        if (args[i + 1] === undefined) return error('curl: option requires a method', 2);
        method = args[++i].toUpperCase();
      } else if (a === '-H' || a === '--header') {
        const h = args[++i];
        const at = h?.indexOf(':') ?? -1;
        if (at <= 0) return error('curl: expected Header: value', 2);
        headers.set(h.slice(0, at).trim().toLowerCase(), h.slice(at + 1).trim());
      } else if (a === '-d' || a === '--data' || a === '--data-raw') {
        body = args[++i];
        if (body === undefined) return error('curl: option requires data', 2);
      } else if (/^-[isSfsv]+$/.test(a)) {
        include ||= a.includes('i');
        verbose ||= a.includes('v');
        fail ||= a.includes('f');
      } else if (a === '--silent' || a === '--show-error') continue;
      else if (a === '--include') include = true;
      else if (a === '--verbose') verbose = true;
      else if (a === '--fail') fail = true;
      else if (a.startsWith('-')) return error('curl: unknown option ' + a, 2);
      else urls.push(a);
    }
    if (urls.length !== 1) return error('curl: укажите ровно один адрес', 2);
    const url = /^https?:\/\//i.test(urls[0]) ? urls[0] : 'http://' + urls[0];
    if (!url.startsWith(DEPLOY_URL + '/')) return error('curl: (7) Failed to connect to host (адрес вне учебного API)', 7);
    const path = url.slice(DEPLOY_URL.length);
    const verb = method || (body === undefined ? 'GET' : 'POST');
    const send = (status: number, reason: string, data: Record<string, unknown>): Result => {
      const statusLine = 'HTTP/1.1 ' + status + ' ' + reason;
      return result(
        fail && status >= 400 ? [] : [
          ...(include ? [statusLine, 'Content-Type: application/json', ''] : []),
          JSON.stringify({ ...data, code: status }),
        ],
        [
          ...(verbose ? ['> ' + verb + ' ' + path + ' HTTP/1.1', '< ' + statusLine] : []),
          ...(fail && status >= 400 ? ['curl: (22) The requested URL returned error: ' + status] : []),
        ],
        fail && status >= 400 ? 22 : 0,
      );
    };
    if (path === '/api/health') {
      if (verb !== 'GET') return send(405, 'Method Not Allowed', { error: 'method not allowed' });
      setup.healthSeen = true;
      return send(200, 'OK', { status: 'ok' });
    }
    if (path !== '/api/deploy') return send(404, 'Not Found', { error: 'not found' });
    if (verb !== 'POST') return send(405, 'Method Not Allowed', { error: 'method not allowed' });
    if (headers.get('authorization') !== 'Bearer ' + DEPLOY_TOKEN) {
      return send(401, 'Unauthorized', { error: 'Unauthorized' });
    }
    if (headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return send(415, 'Unsupported Media Type', { error: 'Content-Type must be application/json' });
    }
    try {
      const object: unknown = JSON.parse(body ?? '');
      if (!object || typeof object !== 'object' || Array.isArray(object)) throw new Error();
    } catch { return send(400, 'Bad Request', { error: 'Expected a JSON object' }); }
    if (!deploySyncReady(s)) return send(409, 'Conflict', { error: 'Release not ready: проверьте файлы и отсутствие временного кэша' });
    setup.deployedSnapshot = snapshot(setup);
    return send(200, 'OK', { status: 'deployed' });
  }

  function validKey(path: string): boolean {
    const key = s.vfs[path];
    return path === DEPLOY_KEY && key?.kind === 'file' && key.owner === s.user &&
      /^0?[4567]00$/.test(key.mode) && readable(path);
  }
  const pos: string[] = [];
  let keyArg = '', recurse = false, archive = false, deleteMode = false, deleteExcluded = false, dryRun = false;
  const excludes: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (cmd === 'scp' && a === '-i') {
      keyArg = args[++i];
      if (!keyArg) return error('scp: option requires a key path');
    } else if (cmd === 'scp' && /^-[rqpv]+$/.test(a)) {
      recurse ||= a.includes('r');
    } else if (cmd === 'rsync' && /^-[avzrn]+$/.test(a)) {
      archive ||= a.includes('a');
      recurse ||= a.includes('r');
      dryRun ||= a.includes('n');
    } else if (cmd === 'rsync' && a === '--delete') deleteMode = true;
    else if (cmd === 'rsync' && a === '--delete-excluded') deleteExcluded = true;
    else if (cmd === 'rsync' && a === '--dry-run') dryRun = true;
    else if (cmd === 'rsync' && (a === '--exclude' || a.startsWith('--exclude='))) {
      const filter = a === '--exclude' ? args[++i] : a.slice('--exclude='.length);
      if (!filter) return error('rsync: --exclude needs a pattern', 1);
      excludes.push(filter);
    } else if (cmd === 'rsync' && a === '-e') {
      const transport = words(args[++i] ?? '');
      if (!transport || transport[0] !== 'ssh' || transport.length > 1 && (transport.length !== 3 || transport[1] !== '-i')) {
        return error('rsync: поддерживается транспорт SSH с необязательным ключом', 1);
      }
      keyArg = transport[2] ?? '';
    } else if (a.startsWith('-')) return error(cmd + ': unknown option ' + a, 1);
    else pos.push(a);
  }
  if (pos.length !== 2) return error(cmd + ': укажите один источник и одно удалённое назначение');
  const [input, output] = pos;
  const source = resolve(input);
  const node = s.vfs[source];
  if (!node) return error(cmd + ': ' + input + ': No such file or directory');
  if (!readable(source)) return error(cmd + ': ' + input + ': Permission denied');
  if (cmd === 'scp' && node.kind === 'dir' && !recurse) return error('scp: ' + input + ': not a regular file');
  if (!output.startsWith(DEPLOY_PEER + ':')) return error(cmd + ': неизвестный учебный SSH-хост или пользователь');
  if (!validKey(keyArg ? resolve(keyArg) : DEPLOY_KEY)) return error(cmd + ': Permission denied (publickey): проверьте учебный ключ и права файла', 255);
  const destination = output.slice(DEPLOY_PEER.length + 1);
  if (cmd === 'scp') {
    // The lab allows a single known writable backup directory; no public network is used.
    if (destination !== '/srv/backups/' && destination !== '/srv/backups' && destination !== '/srv/backups/app.conf') {
      return error('scp: ' + destination + ': No such file or directory (доступен /srv/backups/)');
    }
    if (node.kind !== 'file' || source !== DEPLOY_ROOT + '/app.conf') {
      return error('scp: в этом стенде резервируется одиночный файл app.conf');
    }
    setup.remoteBackup['app.conf'] = node.content ?? '';
    setup.scpBackup ||= Boolean(keyArg);
    return result(['app.conf 100% · сохранён в учебном /srv/backups/']);
  }

  if (destination !== '/srv/app/' && destination !== '/srv/app') return error('rsync: ' + destination + ': No such file or directory', 3);
  if (source !== DEPLOY_ROOT || node.kind !== 'dir' || !(archive || recurse)) {
    return error('rsync: укажите каталог релиза и рекурсивный режим (-a или -r)', 3);
  }

  const excluded = (rel: string): boolean => excludes.some((filter) => {
    // The subset supports *, ?, anchored relative paths and basename patterns.
    const base = rel.split('/').at(-1) ?? rel;
    const p = filter.startsWith('/') ? rel : !filter.includes('/') ? base : rel;
    const glob = filter.replace(/^\//, '').slice(0, 100);
    const rx = Array.from(glob, (c) => c === '*' ? '[^/]*' : c === '?' ? '[^/]' : c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('');
    return new RegExp('^' + rx + '$').test(p);
  });
  const sourceFiles = [...DEPLOY_FILES, CACHE].filter((rel) => local(s, rel)?.kind === 'file');
  const includes = sourceFiles.filter((rel) => !excluded(rel));
  if (includes.some((rel) => !readable(DEPLOY_ROOT + '/' + rel))) return error('rsync: Permission denied reading source files', 23);
  const queued = Object.fromEntries(includes.map((rel) => [
    input.endsWith('/') ? rel : 'release/' + rel, local(s, rel)?.content ?? '',
  ]));
  const deleted: string[] = [];
  if (deleteMode || deleteExcluded) {
    for (const rel of Object.keys(setup.remoteApp)) {
      // Without the source slash, rsync only manages the nested release/ tree.
      if (!input.endsWith('/') && !rel.startsWith('release/')) continue;
      if (Object.hasOwn(queued, rel)) continue;
      const relative = input.endsWith('/') ? rel : rel.slice('release/'.length);
      if (!deleteExcluded && excluded(relative)) continue;
      deleted.push(rel);
    }
  }
  if (!dryRun) {
    const before = snapshot(setup);
    deleted.forEach((rel) => delete setup.remoteApp[rel]);
    Object.assign(setup.remoteApp, queued);
    if (archive && input.endsWith('/') && excluded(CACHE)) setup.rsyncRun = true;
    if (snapshot(setup) !== before) setup.deployedSnapshot = undefined;
  }
  const warnings: string[] = [];
  if (!input.endsWith('/')) warnings.push('Источник без завершающего /: файлы попадают в подкаталог release/.');
  if (!dryRun && (Object.hasOwn(setup.remoteApp, CACHE) || Object.hasOwn(setup.remoteApp, 'release/' + CACHE))) {
    warnings.push('Временный cache.tmp остался на приёмнике. Обычное исключение не удаляет ранее скопированный файл; исключите его и включите удаление исключённых файлов.');
  }
  return result([
    dryRun ? 'sending incremental file list (DRY RUN)' : 'sending incremental file list',
    ...deleted.map((rel) => 'deleting ' + rel),
    ...Object.keys(queued),
    ...warnings,
  ]);
}
