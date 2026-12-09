import type { LinuxExecResult, LinuxHostState } from './linuxEngine';

export const GIT_83_ROOT = '/home/netops/net-configs';
export const GIT_83_POLICY = 'vlan-policy.yml';
const TEMP = 'debug.tmp';
const INITIAL_MAIN = 'd204bc1';
const INITIAL_HOTFIX = 'e930cdf';
const BASE = 'a1020ab';
const POLICY_PREFIX = 'vlans:\n';
const POLICY_20 = POLICY_PREFIX + '  - 20\n';
const POLICY_30 = POLICY_PREFIX + '  - 30\n';
export const GIT_83_CONFLICT = [
  'vlans:', '<<<<<<< HEAD', '  - 20', '=======', '  - 30', '>>>>>>> hotfix/vlan-30', '',
].join('\n');

type Files = Record<string, string>;
type Commit = { summary: string; parents: string[]; files: Files };
export type LinuxGitState = {
  head: string;
  branches: Record<string, string>;
  commits: Record<string, Commit>;
  pendingMerge?: string;
  index: Record<string, string | null>;
  conflictStaged: boolean;
  diagnosedStatus?: boolean;
  diagnosedLog?: boolean;
  verifiedStatus?: string;
  verifiedLog?: string;
  sequence: number;
};

export function createLinuxGitState(): LinuxGitState {
  return {
    head: 'main',
    branches: { main: INITIAL_MAIN, 'hotfix/vlan-30': INITIAL_HOTFIX },
    commits: {
      [BASE]: { summary: 'Initial network policy', parents: [], files: { [GIT_83_POLICY]: 'vlans: []\n' } },
      [INITIAL_MAIN]: { summary: 'Add VLAN 20 on main', parents: [BASE], files: { [GIT_83_POLICY]: POLICY_20 } },
      [INITIAL_HOTFIX]: { summary: 'Add VLAN 30 for branch office', parents: [BASE], files: { [GIT_83_POLICY]: POLICY_30 } },
    },
    pendingMerge: INITIAL_HOTFIX,
    index: {},
    conflictStaged: false,
    sequence: 1,
  };
}
const hasMarkers = (body: string) => /^\s*(?:<{7}|={7}|>{7}|\|{7})/m.test(body);
const readFile = (host: LinuxHostState, file: string) => {
  const node = host.vfs[GIT_83_ROOT + '/' + file];
  return node?.kind === 'file' ? (node.content ?? '') : undefined;
};
const headId = (repo: LinuxGitState) => repo.branches[repo.head];
const headFiles = (repo: LinuxGitState) => repo.commits[headId(repo)].files;

export function hasResolvedVlanPolicy(body: string | null | undefined): boolean {
  if (!body || hasMarkers(body)) return false;
  const lines = body.split(/\r?\n/).map(line => line.replace(/\s+#.*$/, '')).filter(line => line.trim() && !/^\s*#/.test(line));
  const i = lines.findIndex(line => /^vlans\s*:/.test(line));
  if (i < 0 || lines.filter(line => /^vlans\s*:/.test(line)).length !== 1) return false;
  const inline = lines[i].match(/^vlans\s*:\s*\[([^\]]*)\]\s*$/);
  const block: string[] = [];
  for (let j = i + 1; j < lines.length && /^\s/.test(lines[j]); j++) block.push(lines[j]);
  if (!inline && !/^vlans\s*:\s*$/.test(lines[i])) return false;
  const items = inline
    ? inline[1].split(',').map(s => s.trim())
    : block.map(line => line.match(/^ +(?:-\s+)(?:vlan\s*:\s*)?(\d+)\s*$/)?.[1]);
  return items.length === 2 && items.includes('20') && items.includes('30');
}
function trackedChanges(host: LinuxHostState, repo: LinuxGitState) {
  const base = headFiles(repo);
  const staged = Object.keys(repo.index).filter(path => repo.index[path] !== (base[path] ?? null) ||
    (Boolean(repo.pendingMerge) && path === GIT_83_POLICY));
  const tracked = new Set([...Object.keys(base), ...Object.keys(repo.index)]);
  const dirty = [...tracked].filter(path =>
    (readFile(host, path) ?? null) !== (Object.hasOwn(repo.index, path) ? repo.index[path] : base[path] ?? null) &&
    !(repo.pendingMerge && !repo.conflictStaged && path === GIT_83_POLICY));
  const untracked = Object.entries(host.vfs).flatMap(([path, node]) => {
    if (node.kind !== 'file' || !path.startsWith(GIT_83_ROOT + '/') ||
      path.startsWith(GIT_83_ROOT + '/.git/')) return [];
    const rel = path.slice(GIT_83_ROOT.length + 1);
    return tracked.has(rel) ? [] : [rel];
  }).sort();
  return { staged, dirty, untracked };
}
export function isGit83MergeCommitted(repo: LinuxGitState | undefined): boolean {
  if (!repo || repo.head !== 'main' || repo.pendingMerge) return false;
  const commit = repo.commits[headId(repo)];
  return commit.parents.length === 2 &&
    commit.parents[0] === INITIAL_MAIN && commit.parents[1] === INITIAL_HOTFIX &&
    hasResolvedVlanPolicy(commit.files[GIT_83_POLICY]) &&
    !Object.hasOwn(commit.files, TEMP);
}
export function isGit83Verified(host: LinuxHostState): boolean {
  const repo = host.gitLab;
  if (!repo || !isGit83MergeCommitted(repo)) return false;
  const changes = trackedChanges(host, repo);
  const id = headId(repo);
  return !changes.staged.length && !changes.dirty.length &&
    repo.verifiedStatus === id && repo.verifiedLog === id;
}
const result = (stdout: string[] = [], stderr: string[] = [], exitCode = 0, mutated = false): LinuxExecResult =>
  ({ stdout, stderr, exitCode, mutated });
const reject = (msg: string, code = 1) => result([], [msg], code);
const validName = (name: string) => /^[a-zA-Z0-9][a-zA-Z0-9/_-]{0,40}$/.test(name) &&
  !name.includes('//') && !name.endsWith('/') && !['constructor', 'prototype'].includes(name);

export function runLinuxGit(
  host: LinuxHostState,
  args: string[],
  resolvePath: (path: string) => string,
): LinuxExecResult {
  const repo = host.gitLab!;
  const [cmd, ...rest] = args;
  if (host.cwd !== GIT_83_ROOT && !host.cwd.startsWith(GIT_83_ROOT + '/'))
    return reject('fatal: not a git repository (or any of the parent directories): .git', 128);
  const base = headFiles(repo);
  const changes = trackedChanges(host, repo);
  const relPath = (raw: string) => {
    const target = resolvePath(raw);
    const relative = target.slice(GIT_83_ROOT.length + 1);
    return target.startsWith(GIT_83_ROOT + '/') && relative !== '.git' &&
      !relative.startsWith('.git/') && relative !== '__proto__' ? relative : null;
  };
  const write = (path: string, saved: string) => {
    const abs = GIT_83_ROOT + '/' + path;
    host.vfs[abs] = host.vfs[abs] ? { ...host.vfs[abs], content: saved } :
      { kind: 'file', owner: 'netops', group: 'netops', mode: '0644', content: saved };
  };
  const createBranch = (name: string) => {
    if (!validName(name)) return 'fatal: invalid branch name';
    if (Object.hasOwn(repo.branches, name)) return `fatal: a branch named '${name}' already exists`;
    if (Object.keys(repo.branches).length >= 32) return 'fatal: лимит веток учебной модели';
    return undefined;
  };

  if (cmd === 'status' && !rest.length) {
    const lines = [`On branch ${repo.head}`];
    if (repo.pendingMerge && !repo.conflictStaged) lines.push('You have unmerged paths.', `  both modified:   ${GIT_83_POLICY}`);
    if (repo.pendingMerge && repo.conflictStaged) lines.push('All conflicts fixed in the index but you are still merging.');
    if (Object.values(repo.index).some(body => body !== null && hasMarkers(body)))
      lines.push('Внимание: в индексе остались маркеры конфликта.');
    if (Object.hasOwn(repo.index, TEMP)) lines.push('Внимание: debug.tmp добавлен в индекс.');
    if (changes.staged.length) lines.push('Changes to be committed:', ...changes.staged.map(path => '  ' + path));
    if (changes.dirty.length) lines.push('Changes not staged for commit:', ...changes.dirty.map(path => '  ' + path));
    if (changes.untracked.length) lines.push('Untracked files:', ...changes.untracked.map(path => '  ' + path));
    const clean = !repo.pendingMerge && !changes.staged.length && !changes.dirty.length;
    if (clean) lines.push(changes.untracked.length ? 'nothing added to commit but untracked files present' : 'nothing to commit, working tree clean');
    if (repo.pendingMerge) repo.diagnosedStatus = true;
    else if (clean && isGit83MergeCommitted(repo)) repo.verifiedStatus = headId(repo);
    return result(lines, [], 0, true);
  }

  if (cmd === 'log' && rest.every(x => x === '--oneline' || x === '--all')) {
    const seen = new Set<string>();
    const queue = rest.includes('--all') ? [headId(repo), ...Object.values(repo.branches)] : [headId(repo)];
    const lines: string[] = [];
    while (queue.length) {
      const hash = queue.shift()!;
      if (seen.has(hash)) continue;
      seen.add(hash);
      const commit = repo.commits[hash];
      lines.push(rest.includes('--oneline') ? hash + ' ' + commit.summary : 'commit ' + hash + '\n\n    ' + commit.summary);
      queue.push(...commit.parents);
    }
    if (rest.includes('--oneline')) {
      if (repo.pendingMerge) repo.diagnosedLog = true;
      else if (isGit83MergeCommitted(repo)) repo.verifiedLog = headId(repo);
    }
    return result(lines, [], 0, true);
  }

  if (cmd === 'diff' && rest.every(arg => !arg.startsWith('-') || ['--cached', '--staged', '--'].includes(arg))) {
    const cached = rest.includes('--cached') || rest.includes('--staged');
    const paths = rest.filter(x => !x.startsWith('-')).map(relPath);
    if (paths.includes(null)) return reject('fatal: pathspec is outside repository', 128);
    const files = cached ? changes.staged : [...new Set([...changes.dirty, ...(repo.pendingMerge && !repo.conflictStaged ? [GIT_83_POLICY] : [])])];
    const lines = files.filter(path => !paths.length || paths.includes(path)).flatMap(path => {
      const old = cached || !Object.hasOwn(repo.index, path) ? base[path] : repo.index[path];
      const now = cached ? repo.index[path] : readFile(host, path);
      const hunk = (text: string | null | undefined) => text?.replace(/\n$/, '').split('\n') ?? [];
      return [
        `diff --git a/${path} b/${path}`, `--- ${old == null ? '/dev/null' : 'a/' + path}`,
        `+++ ${now == null ? '/dev/null' : 'b/' + path}`,
        ...hunk(old).map(line => '-' + line), ...hunk(now).map(line => '+' + line),
      ];
    });
    return result(lines);
  }

  if (cmd === 'add' && rest.length) {
    const tokens = rest.filter(arg => arg !== '--');
    if (!tokens.length) return reject('Nothing specified, nothing added.');
    const names = new Set<string>();
    for (const path of tokens) {
      if (path === '.' && host.cwd === GIT_83_ROOT || path === '-A' || path === '--all') {
        [...Object.keys(base), ...Object.keys(repo.index), ...changes.untracked].forEach(name => names.add(name));
      } else {
        const name = relPath(path);
        if (!name || (readFile(host, name) == null && !Object.hasOwn(base, name)))
          return reject(`fatal: pathspec '${path}' did not match any files`, 128);
        names.add(name);
      }
    }
    if (names.has('__proto__')) return reject('fatal: unsupported path in training repository');
    if (names.size > 64) return reject('fatal: слишком много файлов для индекса учебной модели');
    const warnings: string[] = [];
    for (const path of names) {
      const content = readFile(host, path) ?? null;
      repo.index[path] = content;
      if (path === GIT_83_POLICY && repo.pendingMerge) repo.conflictStaged = true;
      if (content !== null && hasMarkers(content)) warnings.push(`Внимание: в ${path} остались маркеры конфликта.`);
      if (path === TEMP) warnings.push('Внимание: debug.tmp попал в индекс. Снимите с индексации, сохранив рабочий файл.');
    }
    return result([], warnings, 0, true);
  }

  if ((cmd === 'restore' && rest[0] === '--staged') || (cmd === 'reset' && rest[0] === 'HEAD')) {
    const names = rest.slice(1).filter(x => x !== '--').map(relPath);
    if (!names.length || names.some(path => !path || !Object.hasOwn(repo.index, path)))
      return reject('error: укажите файл из индекса');
    for (const name of names) {
      delete repo.index[name!];
      if (repo.pendingMerge && name === GIT_83_POLICY) repo.conflictStaged = false;
    }
    return result([], [], 0, true);
  }

  if (cmd === 'commit' && rest.length === 2 && rest[0] === '-m' && rest[1].trim()) {
    if (repo.pendingMerge && !repo.conflictStaged)
      return reject('error: Committing is not possible because you have unmerged files.');
    if (!changes.staged.length) return reject('nothing to commit (no staged changes)');
    if (Object.values(repo.index).some(body => body !== null && hasMarkers(body)))
      return reject('Проверка учебного репозитория: в индексе остались маркеры неразрешённого конфликта.');
    if (Object.hasOwn(repo.index, TEMP))
      return reject('Проверка учебного репозитория: debug.tmp попал в индекс; снимите его с индексации.');
    if (Object.keys(repo.commits).length >= 48)
      return reject('fatal: лимит истории учебной модели');
    const files = { ...base };
    for (const [path, value] of Object.entries(repo.index)) {
      if (value === null) delete files[path];
      else files[path] = value;
    }
    if (repo.pendingMerge && !hasResolvedVlanPolicy(files[GIT_83_POLICY]))
      return reject('Проверка политики: в VLAN-списке должны остаться оба сегмента, 20 и 30.');
    if (JSON.stringify(files).length > 16000) return reject('fatal: дерево коммита превышает лимит учебной модели');
    const id = (0xb700000 + repo.sequence++).toString(16);
    const parents = [headId(repo), ...(repo.pendingMerge ? [repo.pendingMerge] : [])];
    repo.commits[id] = { summary: rest[1].trim().slice(0, 120), parents, files };
    repo.branches[repo.head] = id;
    repo.index = {};
    repo.pendingMerge = undefined;
    repo.conflictStaged = false;
    repo.verifiedStatus = undefined;
    repo.verifiedLog = undefined;
    return result([`[${repo.head} ${id}] ${repo.commits[id].summary}`], [], 0, true);
  }

  if (cmd === 'branch' && !rest.length)
    return result(Object.keys(repo.branches).sort().map(name => (name === repo.head ? '* ' : '  ') + name));
  if (cmd === 'branch' && rest.length === 1 && !rest[0].startsWith('-')) {
    const err = createBranch(rest[0]);
    if (err) return reject(err, 128);
    repo.branches[rest[0]] = headId(repo);
    return result([], [], 0, true);
  }
  if (cmd === 'switch' || cmd === 'checkout') {
    const create = rest.length === 2 && rest[0] === (cmd === 'switch' ? '-c' : '-b');
    if (rest.length !== 1 && !create) return reject('usage: git switch [-c] <branch>', 129);
    const name = rest.at(-1)!;
    if (repo.pendingMerge) return reject('fatal: cannot switch branch while merging', 128);
    const err = create ? createBranch(name) : !Object.hasOwn(repo.branches, name) && `error: pathspec '${name}' did not match any branch`;
    if (err) return reject(err);
    if (repo.head === name) return result([`Already on '${name}'`]);
    if (changes.dirty.length || changes.staged.length)
      return reject('error: commit or restore your local changes before switching branches');
    const to = create ? headId(repo) : repo.branches[name];
    const target = repo.commits[to].files;
    if (changes.untracked.some(path => Object.hasOwn(target, path)))
      return reject('error: untracked working tree files would be overwritten by checkout');
    if (create) repo.branches[name] = to;
    for (const path of Object.keys(base)) if (!Object.hasOwn(target, path)) delete host.vfs[GIT_83_ROOT + '/' + path];
    for (const [path, value] of Object.entries(target)) write(path, value);
    repo.head = name;
    repo.index = {};
    return result([`Switched to ${create ? 'a new ' : ''}branch '${name}'`], [], 0, true);
  }

  return reject('usage: git status | log [--oneline] | diff [--cached] | branch | switch | checkout | add | restore --staged | commit -m', 129);
}
