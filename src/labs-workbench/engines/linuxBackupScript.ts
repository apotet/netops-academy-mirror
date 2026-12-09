/**
 * A deliberately small, pure Bash model for Linux Lab 8.2.
 * There is no host shell, JS evaluation, executable lookup, or real filesystem I/O.
 */
import type { LinuxGoalSpec, LinuxHostState, VfsNode } from './linuxEngine';

export const BACKUP_SCRIPT_PATH = '/home/netops/scripts/backup_check.sh';
export const BACKUP_TARGET_PATH = '/var/backups/app/daily dump.tar.gz';
export const BROKEN_BACKUP_SCRIPT = [
  '# Автоматическая проверка ночной копии',
  'TARGET_DIR = "/var/backups/app" || exit 127',
  'BACKUP_FILE="$TARGET_DIR/daily dump.tar.gz"',
  'if [ -f $BACKUP_FILE ]; then',
  '  echo "Backup found: $BACKUP_FILE"',
  'else',
  '  echo "Backup missing: $BACKUP_FILE"',
  '  exit 0',
  'fi',
].join('\n');

export interface LinuxBackupScriptState {
  lastExitCode: number;
  reproducedFailure?: boolean;
  directRun?: { content: string; checkedStatus: boolean };
}

type ScriptNode = { line: number; text: string } | {
  line: number;
  condition: string;
  then: ScriptNode[];
  otherwise: ScriptNode[];
};
type ScriptResult = {
  stdout: string[];
  stderr: string[];
  exitCode: number;
  testedPaths: string[];
  strictMode: boolean;
};
type ScriptFilesystem = {
  isFile: (path: string) => boolean;
  exists: (path: string) => boolean;
};

class ScriptError extends Error {
  constructor(message: string, readonly line: number, readonly code = 2) {
    super(message);
  }
}

function parseScript(content: string): ScriptNode[] {
  const lines = content.split(/\r?\n/).map((str, i) => ({ line: i + 1, text: str.trim() }));
  let index = 0;
  function block(depth = 0): ScriptNode[] {
    const nodes: ScriptNode[] = [];
    while (index < lines.length) {
      const row = lines[index];
      if (/^(else|fi)$/.test(row.text)) return nodes;
      index++;
      if (!row.text || row.text.startsWith('#')) continue;
      const condition = row.text.match(/^if\s+(.+?)\s*;\s*then$/);
      const separateIf = condition ? null : row.text.match(/^if\s+(.+)$/);
      if (condition || separateIf) {
        if (depth >= 16) throw new ScriptError('too many nested conditions (учебная оболочка)', row.line);
        if (separateIf && lines[index++]?.text !== 'then') {
          throw new ScriptError("syntax error: expected 'then'", row.line);
        }
        const yes = block(depth + 1);
        const otherwise = lines[index]?.text === 'else' ? (index++, block(depth + 1)) : [];
        if (lines[index++]?.text !== 'fi') throw new ScriptError("syntax error: expected 'fi'", row.line);
        nodes.push({ line: row.line, condition: (condition ?? separateIf)![1], then: yes, otherwise });
      } else {
        nodes.push(row);
      }
    }
    return nodes;
  }
  const ast = block();
  if (index !== lines.length) throw new ScriptError(`syntax error near unexpected token '${lines[index].text}'`, lines[index].line);
  return ast;
}

function expandWords(
  raw: string,
  values: ReadonlyMap<string, string>,
  line: number,
  nounset: boolean,
  assignment = false,
  preserveExpansion = false,
): string[] {
  let quote = '';
  let hasWord = false;
  let field = '';
  const words: string[] = [];
  const flush = () => {
    if (hasWord) words.push(field);
    field = '';
    hasWord = false;
  };
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if ((ch === '"' || ch === "'") && (!quote || quote === ch)) {
      quote = quote ? '' : ch;
      hasWord = true;
    } else if (ch === '\\' && quote !== "'" && i + 1 < raw.length) {
      const following = raw[i + 1];
      if (!quote || /[\\"$`]/.test(following)) {
        field += following;
        i++;
      } else field += ch;
      hasWord = true;
    } else if (ch === '$' && quote !== "'") {
      const variable = raw.slice(i).match(/^\$(?:\{([a-zA-Z_][\w]*)\}|([a-zA-Z_][\w]*))/);
      if (!variable) throw new ScriptError('unsupported variable expansion (учебная оболочка)', line);
      const name = variable[1] ?? variable[2];
      if (!values.has(name) && nounset) throw new ScriptError(`${name}: unbound variable`, line, 1);
      const expanded = values.get(name) ?? '';
      if (quote || assignment || preserveExpansion) {
        field += expanded;
        hasWord = true;
      } else {
        for (const c of expanded) {
          if (/\s/.test(c)) flush();
          else {
            hasWord = true;
            field += c;
          }
        }
      }
      i += variable[0].length - 1;
    } else if (!quote && ch === '#' && !hasWord && !assignment) {
      break;
    } else if (!quote && /\s/.test(ch) && !assignment) {
      flush();
    } else if (quote !== "'" && (ch === '`' || (!quote && /[<>;&|()]/.test(ch)))) {
      throw new ScriptError('unsupported operator (учебная оболочка)', line);
    } else {
      if (assignment && !quote && /\s/.test(ch)) {
        throw new ScriptError('unsupported assignment (учебная оболочка)', line);
      }
      field += ch;
      hasWord = true;
    }
  }
  if (quote) throw new ScriptError('unexpected EOF while looking for matching quote', line);
  flush();
  return words;
}

function splitControlOperator(text: string): { left: string; op: '||' | '&&'; right: string } | null {
  let quote = '';
  for (let i = 0; i < text.length - 1; i++) {
    const ch = text[i];
    if (ch === '\\' && quote !== "'") { i++; continue; }
    if ((ch === '"' || ch === "'") && (!quote || quote === ch)) {
      quote = quote ? '' : ch;
    } else if (!quote) {
      const op = text.slice(i, i + 2);
      if (op === '||' || op === '&&') {
        return { left: text.slice(0, i).trim(), op, right: text.slice(i + 2).trim() };
      }
    }
  }
  return null;
}

export function simulateBackupScript(content: string, pathLabel: string, fs: ScriptFilesystem): ScriptResult {
  const result: ScriptResult = { stdout: [], stderr: [], exitCode: 0, testedPaths: [], strictMode: false };
  if (content.length > 16384) {
    return { ...result, stderr: [`${pathLabel}: script too large (учебная оболочка)`], exitCode: 2 };
  }
  const values = new Map<string, string>();
  let errexit = false;
  let nounset = false;
  const conditionCode = (tokens: string[], line: number): number => {
    const [cmd, ...rest] = tokens;
    const expression = cmd === 'test' ? rest
      : rest.at(-1) === (cmd === '[' ? ']' : ']]') ? rest.slice(0, -1) : null;
    if (!expression) throw new ScriptError(`${cmd}: missing closing bracket`, line);
    const invert = expression[0] === '!';
    const args = invert ? expression.slice(1) : expression;
    if (args.length === 0) return invert ? 0 : 1;
    if (args.length > 2) throw new ScriptError(`${cmd}: too many arguments`, line);
    const [predicate, path] = args;
    if (!['-f', '-e'].includes(predicate) || path === undefined) {
      throw new ScriptError(`${cmd}: expected file test (учебная оболочка)`, line);
    }
    result.testedPaths.push(path);
    const truth = predicate === '-f' ? fs.isFile(path) : fs.exists(path);
    return truth !== invert ? 0 : 1;
  };
  type Step = { code: number; stop?: boolean };
  function step(text: string, line: number, conditional = false, depth = 0): Step {
    if (depth >= 32) throw new ScriptError('too many chained conditions (учебная оболочка)', line);
    const control = splitControlOperator(text);
    if (control) {
      const left = step(control.left, line, true, depth + 1);
      if (left.stop) return left;
      const runRight = control.op === '||' ? left.code !== 0 : left.code === 0;
      return runRight ? step(control.right, line, conditional, depth + 1) : left;
    }
    const assign = text.match(/^([a-zA-Z_][\w]*)=(.*)$/);
    if (assign) {
      values.set(assign[1], expandWords(assign[2], values, line, nounset, true)[0] ?? '');
      return { code: 0 };
    }
    const [cmd, ...args] = expandWords(text, values, line, nounset, false, /^\[\[\s/.test(text));
    let code = 0;
    switch (cmd) {
      case undefined:
      case ':':
        break;
      case 'set': {
        if (!args.length || args.some((arg, i) => !/^[+-](?:[eu]+o?|o)$/.test(arg)
          && !(arg === 'pipefail' && /o$/.test(args[i - 1] ?? '')))) {
          throw new ScriptError('set: unsupported option (учебная оболочка)', line);
        }
        for (const arg of args.filter((a) => /^[+-]/.test(a))) {
          if (arg.endsWith('o') && args[args.indexOf(arg) + 1] !== 'pipefail') {
            throw new ScriptError('set: expected pipefail after -o', line);
          }
          if (arg.includes('e')) errexit = arg[0] === '-';
          if (arg.includes('u')) nounset = arg[0] === '-';
        }
        if (errexit) result.strictMode = true;
        break;
      }
      case 'echo':
        result.stdout.push(args.join(' '));
        break;
      case 'exit':
        if ((args.length && !/^\d+$/.test(args[0])) || args.length > 1) {
          throw new ScriptError('exit: numeric argument required', line);
        }
        return { code: args.length ? Number(args[0]) % 256 : result.exitCode, stop: true };
      case 'ls': {
        for (const path of args) {
          if (fs.exists(path)) result.stdout.push(path);
          else {
            result.stderr.push(`ls: cannot access '${path}': No such file or directory`);
            code = 2;
          }
        }
        break;
      }
      case '[':
      case '[[':
      case 'test':
        // [[ ]] suppresses splitting on expansion in Bash; [ ] and test do not.
        try {
          code = conditionCode([cmd, ...args], line);
        } catch (error) {
          if (!(error instanceof ScriptError)) throw error;
          result.stderr.push(`${pathLabel}: line ${line}: ${error.message}`);
          code = error.code;
        }
        break;
      case 'true': code = 0; break;
      case 'false': code = 1; break;
      default:
        result.stderr.push(`${pathLabel}: line ${line}: ${cmd}: command not found`);
        code = 127;
    }
    return { code, stop: errexit && code !== 0 && !conditional };
  }
  function run(nodes: ScriptNode[]): Step {
    let last: Step = { code: 0 };
    for (const node of nodes) {
      if ('condition' in node) {
        const test = step(node.condition, node.line, true);
        if (test.stop) return test;
        last = run(test.code === 0 ? node.then : node.otherwise);
      } else last = step(node.text, node.line);
      result.exitCode = last.code;
      if (last.stop) break;
    }
    return last;
  }
  try {
    result.exitCode = run(parseScript(content)).code;
  } catch (error) {
    if (!(error instanceof ScriptError)) throw error;
    result.exitCode = error.code;
    result.stderr.push(`${pathLabel}: line ${error.line}: ${error.message}`);
  }
  return result;
}

export function backupNodeExecutable(state: LinuxHostState, node?: VfsNode): boolean {
  if (node?.kind !== 'file') return false;
  const mode = Number.parseInt(node.mode, 8);
  const shift = node.owner === state.user ? 6 : state.groups.includes(node.group) ? 3 : 0;
  return Boolean(mode & (state.user === 'root' ? 0o111 : 1 << shift));
}

export function backupScriptRepaired(state: LinuxHostState): boolean {
  const script = state.vfs[BACKUP_SCRIPT_PATH];
  const content = script?.kind === 'file' ? script.content ?? '' : '';
  if (!/^#!\/bin\/bash(?:\r?\n|$)/.test(content)) return false;
  // Counterfactuals test actual program behavior, not matching a pasted template.
  // Changing the backup's existence must change the outcome; a fake exit 0 never qualifies.
  const probe = (present: boolean) => {
    const lookup = (path: string) => path === BACKUP_TARGET_PATH ? (present ? 'file' : undefined) : state.vfs[path]?.kind;
    return simulateBackupScript(content, BACKUP_SCRIPT_PATH, {
      isFile: (path) => lookup(path) === 'file', exists: (path) => Boolean(lookup(path)),
    });
  };
  const success = probe(true);
  if (success.exitCode !== 0 || success.stderr.length || !success.testedPaths.includes(BACKUP_TARGET_PATH)) return false;
  const failure = probe(false);
  return failure.exitCode === 1 && failure.testedPaths.includes(BACKUP_TARGET_PATH);
}

export function createBackupScriptGoals(): readonly LinuxGoalSpec[] {
  return [
    {
      id: 'backup-reproduce',
      label: 'Осмотреть скрипт и воспроизвести ошибку',
      check: (s) => Boolean(s.backupScript?.reproducedFailure && s.flags.readFiles.includes(BACKUP_SCRIPT_PATH)),
    },
    {
      id: 'backup-repair',
      label: 'Восстановить проверку файла и коды завершения',
      check: backupScriptRepaired,
    },
    {
      id: 'backup-executable',
      label: 'Сделать скрипт исполняемым',
      check: (s) => backupNodeExecutable(s, s.vfs[BACKUP_SCRIPT_PATH]),
    },
    {
      id: 'backup-run',
      label: 'Запустить скрипт напрямую и проверить код завершения',
      check: (s) => Boolean(
        s.backupScript?.directRun?.checkedStatus &&
        s.backupScript.directRun.content === s.vfs[BACKUP_SCRIPT_PATH]?.content &&
        s.vfs[BACKUP_TARGET_PATH]?.kind === 'file' &&
        backupNodeExecutable(s, s.vfs[BACKUP_SCRIPT_PATH]) &&
        backupScriptRepaired(s),
      ),
    },
  ];
}
