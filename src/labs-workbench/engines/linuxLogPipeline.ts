// Track 8.1 only: this is a text pipeline over the simulated VFS, never a shell.
const ACCESS_LOG = '/var/log/nginx/access.log';
const SUSPECT = '198.51.100.77';
const BACKEND = '203.0.113.45';
const REPORTS = new Set(['/home/netops/top_ips.txt', '/home/netops/suspect_ip.txt']);

const events: [string, number, string, string?][] = [
  ['192.0.2.14', 200, '/health'],
  [SUSPECT, 404, '/wp-login.php', 'POST'],
  ['192.0.2.32', 200, '/api/orders'],
  [BACKEND, 502, '/api/orders'],
  [SUSPECT, 429, '/api/login', 'POST'],
  ['192.0.2.14', 200, '/health'],
  [SUSPECT, 404, '/wp-login.php'],
  ['198.51.100.12', 200, '/api/orders'],
  [BACKEND, 502, '/api/orders'],
  ['203.0.113.31', 404, '/favicon.ico'],
  [SUSPECT, 429, '/api/login', 'POST'],
  ['192.0.2.32', 200, '/api/login', 'POST'],
  [BACKEND, 502, '/api/orders'],
  ['198.51.100.12', 429, '/api/orders'],
  [SUSPECT, 404, '/wp-login.php'],
  ['192.0.2.14', 200, '/health'],
  ['192.0.2.58', 200, '/api/orders'],
  [SUSPECT, 429, '/api/login', 'POST'],
  [BACKEND, 502, '/api/orders'],
  ['192.0.2.32', 200, '/api/orders'],
  [SUSPECT, 429, '/api/login', 'POST'],
  ['192.0.2.58', 200, '/api/orders'],
  ['203.0.113.73', 200, '/api/login', 'POST'],
  [SUSPECT, 429, '/api/login', 'POST'],
  [BACKEND, 502, '/api/orders'],
  ['192.0.2.14', 200, '/health'],
  [SUSPECT, 429, '/api/login', 'POST'],
  ['203.0.113.73', 200, '/api/orders'],
];

export const LINUX_LOG_PIPELINE_ACCESS_LOG = events.map(([ip, status, uri, method = 'GET'], i) =>
  `${ip} - - [09/Dec/2026:08:42:${String(i * 2).padStart(2, '0')} +0000] "${method} ${uri} HTTP/1.1" ${status} ${status === 200 ? 312 + i : 180 + i} "-" "NetOpsLab/1.0"`
).join('\n');

export interface LinuxLogPipelineState {
  filtered?: boolean;
  ranked?: boolean;
  reports?: Record<string, { written: string; checked: boolean }>;
}

export function hasLinuxLogPipelineReport(state: {
  automationLog?: LinuxLogPipelineState;
  vfs: Record<string, { kind: string; content?: string }>;
}): boolean {
  const evidence = state.automationLog;
  if (!evidence?.filtered || !evidence.ranked) return false;
  return Object.entries(evidence.reports ?? {}).some(([path, report]) =>
    report.checked && state.vfs[path]?.kind === 'file' && state.vfs[path].content === report.written);
}

type Token = { value: string; op?: true };
function tokenize(line: string): Token[] {
  const tokens: Token[] = [];
  let value = '';
  let used = false;
  let quote = '';
  const flush = () => {
    if (used) tokens.push({ value });
    value = '';
    used = false;
  };
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      if (ch === quote) quote = '';
      else if (ch === '\\' && quote === '"' && /["\\$`]/.test(line[i + 1] ?? '')) value += line[++i];
      else value += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      used = true;
    } else if (ch === '\\' && i + 1 < line.length) {
      value += line[++i];
      used = true;
    } else if (/\s/.test(ch)) flush();
    else if (ch === '|' || ch === '>') {
      flush();
      tokens.push({ value: ch === '>' && line[i + 1] === '>' ? ch + line[++i] : ch, op: true });
    } else {
      value += ch;
      used = true;
    }
  }
  if (quote) throw new Error('bash: незакрытая кавычка');
  flush();
  return tokens;
}

function linesOf(content: string) {
  return content ? content.replace(/\r?\n$/, '').split(/\r?\n/) : [];
}

function groupedCounts(lines: string[]): string[] {
  const groups: { value: string; count: number }[] = [];
  for (const value of lines) {
    const last = groups[groups.length - 1];
    if (last?.value === value) last.count += 1;
    else groups.push({ value, count: 1 });
  }
  return groups.map(({ count, value }) => `${String(count).padStart(7)} ${value}`);
}

function parseReport(lines: string[], expected: Map<string, number>): boolean {
  const seen = new Set<string>();
  const maxCount = Math.max(0, ...expected.values());
  let previous = Infinity;
  return lines.length > 0 && lines.every((line, index) => {
    const match = /^\s*(\d+)\s+(\S+)\s*$/.exec(line);
    if (!match) return false;
    const count = Number(match[1]);
    const ip = match[2];
    if (expected.get(ip) !== count || count > previous || seen.has(ip) ||
        (index === 0 && (ip !== SUSPECT || count !== maxCount))) return false;
    seen.add(ip);
    previous = count;
    return true;
  });
}

const commands = new Set(['cat', 'head', 'tail', 'grep', 'awk', 'cut', 'sort', 'uniq']);
export const LINUX_LOG_PIPELINE_COMMANDS = ['awk', 'cut', 'sort', 'uniq'] as const;

type FileReader = (path: string, command: string) => { path: string; content: string };
type FileWriter = (path: string, content: string, append: boolean, command: string) => string | undefined;

// File permissions/traversal and all VFS mutations belong to the calling engine.
export function runLinuxLogPipeline(
  input: string, evidence: LinuxLogPipelineState, read: FileReader, write: FileWriter, resolve: (path: string) => string,
): { stdout: string[]; stderr: string[]; exitCode: number } | undefined {
  if (!commands.has(input.split(/[\s|>]/, 1)[0])) return undefined;
  try {
    const tokens = tokenize(input);
    const stages: string[][] = [[]];
    let redirection: { target: string; append: boolean } | undefined;
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      if (!token.op) stages[stages.length - 1].push(token.value);
      else if (token.value === '|') stages.push([]);
      else {
        if (i !== tokens.length - 2 || tokens[i + 1].op) throw new Error('bash: укажите один файл в конце перенаправления');
        redirection = { target: tokens[++i].value, append: token.value === '>>' };
      }
    }
    if (stages.some((stage) => !stage.length)) throw new Error('bash: пустая команда конвейера');
    let stdout: string[] = [];
    let exitCode = 0;
    let rawAccessRows = false;
    let completeAccessSlice = false;
    let observedFiltered = false;
    let extractedCounts: Map<string, number> | undefined;
    let sortedAddresses = false;
    let countedAddresses = false;
    let rankedAddresses = false;
    let readReport: { path: string; content: string } | undefined;
    const load = (path: string | undefined, cmd: string, fromPipe: boolean) => {
      if (!path || path === '-') {
        if (!fromPipe) throw new Error(`${cmd}: укажите файл или входной поток`);
        return;
      }
      const file = read(path, cmd);
      stdout = linesOf(file.content);
      rawAccessRows = file.path === ACCESS_LOG && file.content.trimEnd() === LINUX_LOG_PIPELINE_ACCESS_LOG;
      completeAccessSlice = rawAccessRows;
      if (REPORTS.has(file.path)) readReport = file;
      extractedCounts = undefined;
      sortedAddresses = countedAddresses = rankedAddresses = false;
    };
    const usage = (cmd: string, args: string[]) => { throw new Error(`${cmd}: аргументы не поддерживаются: ${args.join(' ')}`); };

    for (const [index, [cmd, ...args]] of stages.entries()) {
      const fromPipe = index > 0;
      exitCode = 0; // as in an interactive shell without pipefail: status of the last stage
      switch (cmd) {
        case 'cat':
          if (args.length > 1) usage(cmd, args);
          load(args[0], cmd, fromPipe);
          break;
        case 'head':
        case 'tail': {
          let countArg = '10';
          if (args[0] === '-n') {
            args.shift();
            countArg = args.shift() ?? '';
          } else if (/^-\d+$/.test(args[0] ?? '')) countArg = args.shift()!.slice(1);
          if (!/^\d+$/.test(countArg ?? '') || args.length > 1) usage(cmd, args);
          load(args[0], cmd, fromPipe);
          const count = Number(countArg);
          if (!Number.isSafeInteger(count)) usage(cmd, args);
          if (count < stdout.length) completeAccessSlice = false;
          stdout = !count ? [] : cmd === 'head' ? stdout.slice(0, count) : stdout.slice(-count);
          if (!rankedAddresses) sortedAddresses = countedAddresses = false;
          break;
        }
        case 'grep': {
          let flags = '';
          while (/^-[Eicnv]+$/.test(args[0] ?? '')) flags += args.shift()!.slice(1);
          if (args[0] === '--' || args[0] === '-e') args.shift();
          if (!args.length || args.length > 2) usage(cmd, args);
          const [pattern, path] = args;
          load(path, cmd, fromPipe);
          // This lab supports literal grep and the ordinary status/address EREs over VFS text.
          // Keep advanced/backtracking-heavy regular expressions outside this educational subset.
          if (flags.includes('E') && (pattern.length > 180 || /\\[1-9]|\(\?|\)[*+?{]|(?:[*+?]|\})[*+?{]/.test(pattern))) {
            throw new Error('grep: выражение не поддерживается в учебной модели');
          }
          const regexp = flags.includes('E') ? new RegExp(pattern, flags.includes('i') ? 'i' : '') : undefined;
          const needle = flags.includes('i') ? pattern.toLowerCase() : pattern;
          const matches = stdout.flatMap((line, i) => {
            const hit = regexp ? regexp.test(line) : (flags.includes('i') ? line.toLowerCase() : line).includes(needle);
            return hit === flags.includes('v') ? [] : [{ line, number: i + 1 }];
          });
          const anomalies = rawAccessRows && matches.length > 0 && matches.every(({ line }) => /" (?:404|429|502) \d+ "/.test(line));
          if (anomalies) {
            observedFiltered = true;
          }
          if (matches.length !== stdout.length && !anomalies) completeAccessSlice = false;
          if (flags.includes('n') || flags.includes('c')) rawAccessRows = false;
          stdout = flags.includes('c') ? [String(matches.length)] : matches.map(({ line, number }) => flags.includes('n') ? `${number}:${line}` : line);
          if (!matches.length) exitCode = 1;
          rankedAddresses = countedAddresses = sortedAddresses = false;
          break;
        }
        case 'awk':
        case 'cut': {
          if (cmd === 'awk') {
            if (!/^\{\s*print\s+\$1\s*;?\s*\}$/.test(args.shift() ?? '') || args.length > 1) usage(cmd, args);
          } else {
            let delimiter = '\t';
            let field: string | undefined;
            while (args[0]?.startsWith('-') && args[0] !== '-') {
              const arg = args.shift()!;
              if (arg.startsWith('-d')) delimiter = arg.slice(2) || args.shift() || '';
              else if (arg.startsWith('-f')) field = arg.slice(2) || args.shift();
              else usage(cmd, [arg]);
            }
            if (delimiter !== ' ' || field !== '1' || args.length > 1) usage(cmd, args);
          }
          load(args[0], cmd, fromPipe);
          stdout = stdout.map((line) => cmd === 'awk' ? (line.trim().split(/\s+/, 1)[0] ?? '') : line.split(' ', 1)[0]);
          if (rawAccessRows && completeAccessSlice) {
            extractedCounts = new Map<string, number>();
            for (const address of stdout) extractedCounts.set(address, (extractedCounts.get(address) ?? 0) + 1);
          } else extractedCounts = undefined;
          rawAccessRows = sortedAddresses = countedAddresses = rankedAddresses = false;
          break;
        }
        case 'sort': {
          let flags = '';
          while (/^-[rn]+$/.test(args[0] ?? '')) flags += args.shift()!.slice(1);
          if (args.length > 1) usage(cmd, args);
          load(args[0], cmd, fromPipe);
          const numeric = flags.includes('n'), reverse = flags.includes('r');
          const lex = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
          stdout.sort((a, b) => (reverse ? -1 : 1) * ((numeric && (parseFloat(a) || 0) - (parseFloat(b) || 0)) || lex(a, b)));
          if (extractedCounts && !countedAddresses) sortedAddresses = !numeric;
          rankedAddresses = countedAddresses && numeric && reverse;
          break;
        }
        case 'uniq': {
          const count = args[0] === '-c';
          if (count) args.shift();
          if (args.length > 1 || args[0]?.startsWith('-') && args[0] !== '-') usage(cmd, args);
          load(args[0], cmd, fromPipe);
          stdout = count ? groupedCounts(stdout) : stdout.filter((line, i, rows) => i === 0 || rows[i - 1] !== line);
          countedAddresses = Boolean(count && sortedAddresses && extractedCounts);
          rawAccessRows = sortedAddresses = rankedAddresses = false;
          break;
        }
        default:
          return { stdout: [], stderr: [`${cmd}: command not found в конвейере учебной модели`], exitCode: 127 };
      }
    }

    const ranked = Boolean(exitCode === 0 && rankedAddresses && extractedCounts && parseReport(stdout, extractedCounts));
    if (redirection) {
      const path = resolve(redirection.target);
      const written = write(redirection.target, stdout.join('\n'), redirection.append, stages[stages.length - 1][0]);
      if (written === undefined) return { stdout: [], stderr: [], exitCode: 1 };
      if (REPORTS.has(path)) {
        evidence.reports ??= {};
        delete evidence.reports[path];
        if (ranked && extractedCounts && parseReport(linesOf(written), extractedCounts)) {
          evidence.reports[path] = { written, checked: false };
        }
      }
      stdout = [];
    } else if (stages.length === 1 && readReport && ['cat', 'head', 'tail'].includes(stages[0][0])) {
      const proof = evidence.reports?.[readReport.path];
      if (proof && proof.written === readReport.content && stdout.some((line) => line.trim().endsWith(` ${SUSPECT}`))) proof.checked = true;
    }
    if (observedFiltered) evidence.filtered = true;
    if (ranked) evidence.ranked = true;
    return { stdout, stderr: [], exitCode };
  } catch (error) {
    return { stdout: [], stderr: [error instanceof Error ? error.message : String(error)], exitCode: 2 };
  }
}
