import type { LinuxExecResult, LinuxHostState } from './linuxEngine';

export const COMPOSE_ROOT = '/home/netops/stack';
export const COMPOSE_FILE = COMPOSE_ROOT + '/docker-compose.yml';
export const CI_FILE = COMPOSE_ROOT + '/ci-check.sh';
export const READY_URL = 'http://127.0.0.1:8080/ready';
export const BROKEN_CI = '#!/bin/sh\nset -eu\n# curl -fsS ' + READY_URL + ' >/dev/null\necho PASS\n';
export const FIXED_CI = BROKEN_CI.replace('# curl', 'curl');

type Service = { image: string; env: Record<string, string>; networks: string[]; deps: string[]; ports: string[] };
type Config = { web: Service; redis: Service };
export type LinuxCompose86State = {
  loaded: Config; source: string;
  validated?: string;
  diagnosedPs?: boolean; diagnosedLogs?: boolean;
  observedPs?: boolean; observedReady?: boolean;
  applied?: boolean; checkedScript?: string;
};

type Value = string | Value[] | { [key: string]: Value };
type MapValue = { [key: string]: Value };
const record = (v: Value | undefined): MapValue | undefined =>
  v && typeof v === 'object' && !Array.isArray(v) ? v : undefined;
const scalar = (raw: string): Value => {
  const s = raw.trim();
  if (s === '{}') return Object.create(null) as MapValue;
  if (s.startsWith('[') && s.endsWith(']')) {
    const body = s.slice(1, -1).trim();
    return body ? body.split(',').map(scalar) : [];
  }
  if (!s || /^[\[\]{&*!>|]/.test(s) || /['"]$/.test(s) && s[0] !== s.at(-1)) throw new Error('неподдерживаемое значение YAML');
  if (s[0] === "'" || s[0] === '"') {
    if (s.at(-1) !== s[0]) throw new Error('незакрытые кавычки в YAML');
    return s.slice(1, -1);
  }
  return s;
};
function stripComment(line: string): string {
  let quote = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === quote) quote = '';
    else if (!quote && (ch === '"' || ch === "'")) quote = ch;
    else if (!quote && ch === '#' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
  }
  return line;
}
function yaml(content: string): MapValue {
  if (!content.trim() || content.length > 12000 || /^ *\t/m.test(content)) throw new Error('пустой, слишком длинный файл или отступ табуляцией');
  const rows = content.split(/\r?\n/).map(stripComment).filter(x => x.trim() && x.trim() !== '---')
    .map(text => ({ indent: text.length - text.trimStart().length, text: text.trim() }));
  let i = 0;
  function node(indent: number, depth = 0): Value {
    if (depth > 12) throw new Error('слишком глубокая вложенность YAML');
    const list: Value[] = [];
    const obj: MapValue = Object.create(null);
    const array = rows[i].text.startsWith('- ');
    while (i < rows.length && rows[i].indent === indent) {
      const row = rows[i++];
      if (array) {
        if (!row.text.startsWith('- ')) throw new Error('в YAML смешаны список и отображение');
        list.push(scalar(row.text.slice(2)));
      } else {
        const m = row.text.match(/^([\w.-]+)\s*:(?=\s|$)\s*(.*)$/);
        if (!m) throw new Error('ожидался ключ YAML: ' + row.text);
        const [, key, value] = m;
        if (Object.hasOwn(obj, key)) throw new Error('повтор ключа YAML: ' + key);
        obj[key] = value ? scalar(value) : rows[i]?.indent > indent ? node(rows[i].indent, depth + 1) : Object.create(null);
      }
      // YAML also allows a same-indent sequence immediately after a mapping key.
      if (!array && !list.length && rows[i]?.indent === indent && rows[i].text.startsWith('- ')) {
        const key = row.text.match(/^([\w.-]+)\s*:\s*$/)?.[1];
        if (!key) throw new Error('неожиданный список YAML');
        while (rows[i]?.indent === indent && rows[i].text.startsWith('- ')) list.push(scalar(rows[i++].text.slice(2)));
        obj[key] = list.splice(0);
      }
    }
    return array ? list : obj;
  }
  if (rows[0]?.indent !== 0) throw new Error('неверный начальный отступ YAML');
  const root = record(node(0));
  if (!root || i !== rows.length) throw new Error('некорректная структура YAML');
  return root;
}
function list(value: Value | undefined, name: string): string[] {
  if (value === undefined) return [];
  if (Array.isArray(value) && value.every(x => typeof x === 'string')) return value as string[];
  throw new Error(name + ': ожидался список строк');
}
export function parseCompose(content: string): Config {
  const root = yaml(content);
  const services = record(root.services);
  const networks = record(root.networks) ?? {};
  if (!services || Object.keys(services).sort().join(',') !== 'redis,web') throw new Error('services: нужны web и redis');
  function service(name: 'web' | 'redis'): Service {
    const item = record(services![name]);
    if (!item || typeof item.image !== 'string') throw new Error(name + ': укажите образ');
    if (item.image !== (name === 'web' ? 'netops/web:2.4' : 'redis:7-alpine')) throw new Error(name + ': образ недоступен в учебном стенде');
    const env: Record<string,string> = Object.create(null);
    if (item.environment !== undefined) {
      if (Array.isArray(item.environment)) {
        for (const row of list(item.environment, 'environment')) {
          const m = row.match(/^([A-Z_][A-Z_0-9]*)=(.*)$/);
          if (!m) throw new Error('environment: ожидается ИМЯ=значение');
          env[m[1]] = m[2];
        }
      } else {
        const vars = record(item.environment);
        if (!vars) throw new Error('environment: ожидается список или отображение');
        for (const [key, val] of Object.entries(vars)) {
          if (typeof val !== 'string') throw new Error('environment: ожидалось строковое значение');
          env[key] = val;
        }
      }
    }
    const nets = item.networks === undefined ? ['default'] : record(item.networks) ? Object.keys(record(item.networks)!) : list(item.networks, 'networks');
    const deps = record(item.depends_on) ? Object.keys(record(item.depends_on)!) : list(item.depends_on, 'depends_on');
    for (const net of nets) if (net !== 'default' && !Object.hasOwn(networks, net)) throw new Error('не объявлена сеть ' + net);
    for (const dep of deps) if (dep === name || !Object.hasOwn(services!, dep)) throw new Error('некорректная зависимость ' + dep);
    const ports = list(item.ports, 'ports');
    if (ports.some(port => !/^(?:(?:127\.0\.0\.1|0\.0\.0\.0):)?[0-9]+:[0-9]+(?:\/tcp)?$/.test(port))) throw new Error('ports: ожидался проброс хост:контейнер');
    return { image: item.image, env, networks: nets, deps, ports };
  }
  const config = { web: service('web'), redis: service('redis') };
  if (config.web.deps.includes('redis') && config.redis.deps.includes('web')) throw new Error('циклическая зависимость сервисов');
  return config;
}

const mapped = (c: Config, port: number) => c.web.ports.some(p => new RegExp('^(?:(?:127\\.0\\.0\\.1|0\\.0\\.0\\.0):)?' + port + ':8080(?:/tcp)?$').test(p));
const ready = (c: Config) => c.web.env.REDIS_HOST === 'redis' && c.web.networks.some(n => c.redis.networks.includes(n));
const design = (c: Config) => ready(c) && c.web.networks.includes('app-net') && c.redis.networks.includes('app-net') && c.web.deps.includes('redis') && mapped(c,8080);
export const composeReady = (s: LinuxHostState) => {
  const a = s.compose86;
  return Boolean(a?.applied && a.source === s.vfs[COMPOSE_FILE]?.content && a.validated === a.source &&
    design(a.loaded) && a.observedPs && a.observedReady);
};
export function composeConfigValid(s: LinuxHostState): boolean {
  const content = s.vfs[COMPOSE_FILE]?.content;
  if (!content || s.compose86?.validated !== content) return false;
  try { return design(parseCompose(content)); } catch { return false; }
}
export const composeCiPassed = (s: LinuxHostState) =>
  composeReady(s) && Boolean(s.compose86?.checkedScript && s.compose86.checkedScript === s.vfs[CI_FILE]?.content);
const result = (stdout: string[] = [], stderr: string[] = [], exitCode = 0): LinuxExecResult => ({ stdout, stderr, exitCode, mutated: false });
const fail = (message: string, code = 1) => result([], [message], code);
const shellUrl = /^['"]?(?:http:\/\/)?(?:127\.0\.0\.1|localhost):([0-9]+)\/ready['"]?$/;
function runCi(s: LinuxHostState, readable: (path:string, bit?: 1|4) => boolean): LinuxExecResult {
  const script = s.vfs[CI_FILE];
  const state = s.compose86!;
  state.checkedScript = undefined;
  if (!script) return fail('./ci-check.sh: No such file or directory',127);
  if (!readable(CI_FILE) || !readable(CI_FILE,1)) return fail('./ci-check.sh: Permission denied',126);
  const content = script.content ?? '';
  if (content.length > 3000 || !/^#!\s*\/(?:usr\/)?bin\/(?:sh|bash)\s*(?:\r?\n)/.test(content)) return fail('FAIL: не указан поддерживаемый интерпретатор скрипта');
  let stop = false, hit = false, printedPass = false;
  for (const line of content.split(/\r?\n/).map(stripComment).map(s=>s.trim()).filter(Boolean)) {
    if (/^set -(?:eu?|ue)$/.test(line)) { stop = true; continue; }
    if (/^echo\s+['"]?PASS['"]?$/.test(line)) { printedPass = true; continue; }
    if (line === 'exit 0') break;
    const test = line.match(/^curl\s+(-[fsS]+|--fail(?:\s+-[sS]+)?)\s+([^\s]+)(?:\s*>\s*\/dev\/null)?(\s*\|\|\s*exit\s+1)?$/);
    if (!test || !(/f/.test(test[1])) || !(stop || test[3]) || !shellUrl.test(test[2]) || Number(test[2].match(shellUrl)![1]) !== 8080) {
      return fail('FAIL: скрипт должен проверять готовность и возвращать ошибку при неуспешном HTTP-ответе');
    }
    if (!ready(state.loaded) || !mapped(state.loaded,8080)) return fail('FAIL: проверка готовности стека не прошла');
    hit = true;
  }
  if (!hit) return fail('FAIL: проверка готовности пропущена, даже если скрипт печатает PASS');
  if (!composeReady(s)) return fail('FAIL: сначала подтвердите состояние применённого стека');
  state.checkedScript = content;
  return result([printedPass ? 'PASS' : 'PASS: стек отвечает и видит Redis']);
}

export function runLinuxCompose86(s: LinuxHostState, line: string, resolve: (raw:string)=>string, readable: (path:string, bit?:1|4)=>boolean): LinuxExecResult | undefined {
  const state = s.compose86;
  if (!state) return undefined;
  const args = line.trim().split(/\s+/);
  const [cmd, sub, op, ...rest] = args;
  if (cmd === 'ci-run' || (cmd.includes('/') && resolve(cmd) === CI_FILE)) {
    if (args.length !== 1) return fail('Использование: ./ci-check.sh');
    return runCi(s,readable);
  }
  if (cmd === 'curl') {
    const flags = args.slice(1).filter(x => x.startsWith('-'));
    const urls = args.slice(1).filter(x => !x.startsWith('-'));
    if (urls.length !== 1 || flags.some(x => !/^-[isSf]+$/.test(x))) return fail('curl: поддерживаются параметры -i, -s, -S, -f и адрес готовности',2);
    const m = urls[0].match(shellUrl);
    const port = m ? Number(m[1]) : 0;
    if (!m || !mapped(state.loaded,port)) return fail('curl: (7) Failed to connect: Connection refused',7);
    const ok = ready(state.loaded);
    if (ok && port === 8080) state.observedReady = true;
    if (!ok && flags.some(x => x.includes('f'))) return fail('curl: (22) The requested URL returned error: 503',22);
    return result([
      ...(flags.some(x => x.includes('i')) ? [ok ? 'HTTP/1.1 200 OK' : 'HTTP/1.1 503 Service Unavailable'] : []),
      JSON.stringify({ status: ok ? 'ready' : 'unavailable', redis: ok ? 'connected' : 'down', code: ok ? 200 : 503 }),
    ]);
  }
  if (cmd !== 'docker' || sub !== 'compose') return undefined;
  if (resolve('.') !== COMPOSE_ROOT) return fail('no configuration file provided: not found');
  const cfg = () => {
    if (!readable(COMPOSE_FILE)) throw new Error('docker-compose.yml: файл не найден или нет прав чтения');
    const text = s.vfs[COMPOSE_FILE]?.content ?? '';
    return { text, config: parseCompose(text) };
  };
  try {
    if (op === 'config' && (!rest.length || (rest.length === 1 && ['-q','--quiet'].includes(rest[0])))) {
      const {text} = cfg();
      state.validated = text;
      return result(rest.length ? [] : text.trimEnd().split('\n'));
    }
    if (op === 'up' && rest.length === 1 && ['-d','--detach'].includes(rest[0])) {
      const {text, config} = cfg();
      state.loaded = config;
      state.source = text;
      state.applied = true;
      state.observedReady = false;
      state.observedPs = false;
      state.checkedScript = undefined;
      return result(['[+] Running 2/2', ...(config.web.deps.includes('redis') ? ['redis  Started','web    Started'] : ['web    Started','redis  Started'])]);
    }
    if (op === 'ps' && (rest.length === 0 || (rest.length === 1 && ['-a','--all'].includes(rest[0])))) {
      const ok = ready(state.loaded);
      if (!ok) state.diagnosedPs = true;
      else state.observedPs = true;
      return result(['NAME    SERVICE   STATUS       PORTS', 'redis   redis     Up           6379/tcp',
        'web     web       ' + (ok ? 'Up' : 'Restarting (1)') + '    ' + state.loaded.web.ports.map(p=>p.replace(/:(\d+)(?:\/tcp)?$/, '->$1/tcp')).join(', ')]);
    }
    if (op === 'logs' && rest.length === 1 && ['web','redis'].includes(rest[0])) {
      if (rest[0] === 'redis') return result(['redis | Ready to accept connections']);
      if (ready(state.loaded)) return result(['web | redis: connected', 'web | Listening on :8080']);
      state.diagnosedLogs = true;
      const host = state.loaded.web.env.REDIS_HOST;
      return result(['web | ' + (host === 'localhost' || host === '127.0.0.1' ? 'ECONNREFUSED 127.0.0.1:6379' : 'Cannot connect to Redis: ' + (host ?? 'REDIS_HOST not set'))]);
    }
  } catch (e) { return fail((e as Error).message); }
  return fail('Использование: docker compose config | up -d | ps | logs <сервис>',2);
}
