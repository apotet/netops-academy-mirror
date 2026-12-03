/**
 * Deterministic Client-Side Linux Host Engine for NetOps Academy.
 *
 * Security boundary:
 * - Zero host shell access, zero arbitrary JS eval, zero network I/O.
 * - Pure deterministic POSIX VFS (rwx permission bits + parent dir traversal),
 *   virtual network stack (ip addr/link/route, ss, ping), and systemd service model.
 * - Supports live integration with shared NetworkState when mounted on a Linux host
 *   connected to a Cisco switch!
 */

import type { ContractRef, LabObservation, LabSnapshot } from '../core/labCoreContract';

export interface VfsNode {
  readonly kind: 'dir' | 'file';
  owner: string;
  group: string;
  mode: string; // 4-digit octal e.g. '0750', '0640'
  content?: string;
}

export interface LinuxIpv4Addr {
  address: string;
  prefix: number;
}

export interface LinuxInterface {
  readonly name: string;
  mac: string;
  adminUp: boolean;
  /** Physical link carrier state (L1). Undefined defaults to true; false renders NO-CARRIER & drops LOWER_UP. */
  carrierUp?: boolean;
  ipv4?: LinuxIpv4Addr;
  /** Additional IPv4 prefixes on interfaces that allow multi-IPv4 (e.g. VLSM migration). */
  secondaryIpv4?: LinuxIpv4Addr[];
  /** Allows `ip addr add` to append secondary IPv4 prefixes without returning File exists. */
  allowMultipleIpv4?: boolean;
  /** 802.1Q VLAN subinterface metadata. */
  parent?: string;
  vlanId?: number;
  kind?: 'vlan';
  mtu: number;
}

export interface LinuxUfwRule {
  readonly action: 'ALLOW' | 'DENY';
  readonly direction: 'IN' | 'OUT';
  readonly port: number;
  readonly proto: 'tcp' | 'udp' | 'any';
  readonly from: string;
}

export interface LinuxUfwState {
  active: boolean;
  defaultIncoming: 'allow' | 'deny' | 'reject';
  defaultOutgoing: 'allow' | 'deny' | 'reject';
  rules: LinuxUfwRule[];
  sshSession?: {
    readonly adminSubnet: string;
    readonly adminIp: string;
    readonly port: number;
    readonly proto: 'tcp';
  };
  lockedOut?: boolean;
}

export function getInterfaceIpv4List(iface: LinuxInterface): LinuxIpv4Addr[] {
  return [...(iface.ipv4 ? [iface.ipv4] : []), ...(iface.secondaryIpv4 ?? [])];
}

export function isLinuxInterfaceOperUp(iface: LinuxInterface, allInterfaces?: readonly LinuxInterface[]): boolean {
  if (iface.name === 'lo') return iface.adminUp;
  if (!iface.adminUp || iface.carrierUp === false) return false;
  if (iface.parent && allInterfaces) {
    const parentIface = allInterfaces.find((i) => i.name === iface.parent);
    if (!parentIface || !isLinuxInterfaceOperUp(parentIface, allInterfaces)) return false;
  }
  return true;
}

function formatLinuxInterfaceFlags(iface: LinuxInterface, allInterfaces?: readonly LinuxInterface[]): string {
  if (iface.name === 'lo') {
    return iface.adminUp ? 'LOOPBACK,UP,LOWER_UP' : 'LOOPBACK';
  }
  if (!iface.adminUp) {
    return 'BROADCAST,MULTICAST';
  }
  if (!isLinuxInterfaceOperUp(iface, allInterfaces)) {
    return 'NO-CARRIER,BROADCAST,MULTICAST,UP';
  }
  return 'BROADCAST,MULTICAST,UP,LOWER_UP';
}

interface ParsedPingArgs {
  target?: string;
  count: number;
  sourceIface?: string;
  error?: string;
}

function parsePingArgs(args: string[]): ParsedPingArgs {
  let count = 2;
  let sourceIface: string | undefined;
  let target: string | undefined;
  const valueFlags = new Set(['-c', '-W', '-w', '-i', '-s', '-t', '-I', '-M', '-Q', '-S']);
  const boolFlags = new Set(['-n', '-q', '-4', '-6', '-v', '-a', '-A', '-D', '-O', '-f', '-R', '-b']);

  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (token === '--') {
      if (i + 1 < args.length && !target) target = args[i + 1];
      break;
    }
    if (token.startsWith('-') && token.length > 1) {
      // Support attached short form like -c3 or -W2
      const shortFlag = token.slice(0, 2);
      if (valueFlags.has(shortFlag)) {
        const val = token.length > 2 ? token.slice(2) : args[i + 1];
        if (token.length === 2) i += 1;
        if (val === undefined) {
          return { count, error: `ping: option requires an argument -- '${shortFlag[1]}'` };
        }
        if (shortFlag === '-c') {
          if (!/^\d+$/.test(val) || Number(val) < 1) {
            return { count, error: `ping: invalid count of packets to transmit: '${val}'` };
          }
          count = Math.min(20, Number(val));
        } else if (shortFlag === '-I') {
          sourceIface = val;
        }
        continue;
      }
      if (boolFlags.has(token)) continue;
      // Ignore unknown single-dash switches rather than treating them as IP
      continue;
    }
    if (!target) {
      target = token;
    }
  }
  return { target, count, sourceIface };
}

function resolveEtcHostsTarget(state: LinuxHostState, rawTarget: string): string {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(rawTarget)) return rawTarget;
  const hostsFile = state.vfs['/etc/hosts'];
  if (!hostsFile?.content) return rawTarget;
  const needle = rawTarget.toLowerCase();
  for (const line of hostsFile.content.split('\n')) {
    const cleaned = line.replace(/#.*$/, '').trim();
    if (!cleaned) continue;
    const parts = cleaned.split(/\s+/);
    if (parts.length >= 2 && parts.slice(1).some((alias) => alias.toLowerCase() === needle)) {
      return parts[0];
    }
  }
  return rawTarget;
}

export interface LinuxRoute {
  destination: string; // 'default' or CIDR e.g. '10.10.10.0/24'
  gateway?: string;
  dev: string;
  scope?: string;
}

export interface LinuxService {
  readonly name: string;
  readonly description: string;
  status: 'active' | 'failed' | 'inactive';
  port?: number;
  proto?: 'tcp' | 'udp';
  configPath?: string;
  requiredConfigMode?: string;
  requiredConfigOwner?: string;
  requiredConfigGroup?: string;
  requiredDir?: string;
  errorHint?: string;
}

export interface LinuxGrepMatchRecord {
  file?: string;
  pattern: string;
  invert: boolean;
  matchCount: number;
}

export interface LinuxHostState {
  readonly hostname: string;
  readonly user: string;
  readonly groups: readonly string[];
  cwd: string;
  vfs: Record<string, VfsNode>;
  interfaces: LinuxInterface[];
  routes: LinuxRoute[];
  services: LinuxService[];
  firewall?: LinuxUfwState;
  logs: string[];
  flags: {
    readFiles: string[];
    successfulPings: string[];
    ranCommands?: string[];
    visitedDirs?: string[];
    listedAllDirs?: string[];
    findPaths?: string[];
    matchedGreps?: string[];
    grepMatches?: LinuxGrepMatchRecord[];
    inspectedPaths?: string[];
    touchedFiles?: string[];
    observedListeningSockets?: string[];
  };
}

export type LinuxTrackId =
  | 'track-0-first-steps'
  | 'track-1-permissions'
  | 'track-2-services'
  | 'track-3-networking'
  | 'track-4-cross-topology'
  | 'track-5-security-firewall';

export interface LinuxTrackMeta {
  readonly id: LinuxTrackId;
  readonly code: string;
  readonly shortLabel: string;
  readonly title: string;
  readonly description: string;
}

export const LINUX_TRACKS: readonly LinuxTrackMeta[] = [
  {
    id: 'track-0-first-steps',
    code: 'Трек 0',
    shortLabel: 'Трек 0 · Первые шаги',
    title: 'Трек 0 · Первые шаги (с нуля)',
    description: 'Ориентация в терминале, переходы cd, скрытые файлы, поиск find/grep и создание файлов.',
  },
  {
    id: 'track-1-permissions',
    code: 'Трек 1',
    shortLabel: 'Трек 1 · Права и владельцы',
    title: 'Трек 1 · Права и владельцы',
    description: 'Базовые права rwx и octal на файлы, передача владельца chown и бит прохода каталога (+x).',
  },
  {
    id: 'track-2-services',
    code: 'Трек 2',
    shortLabel: 'Трек 2 · Сервисы и логи',
    title: 'Трек 2 · Процессы, логи и сервисы',
    description: 'Диагностика systemd-юнитов, сокетов ss и прав конфигурационных файлов.',
  },
  {
    id: 'track-3-networking',
    code: 'Трек 3',
    shortLabel: 'Трек 3 · Сеть в Linux',
    title: 'Трек 3 · Сеть в Linux (NetOps)',
    description: 'Интерфейсы ip link/addr, маршрутизация ip route и проверка связности ping.',
  },
  {
    id: 'track-4-cross-topology',
    code: 'Трек 4',
    shortLabel: 'Трек 4 · NetOps / VLAN',
    title: 'Трек 4 · Сеть NetOps: кросс-топология, VLSM и VLAN',
    description: 'Кросс-топология Linux + Cisco SW1, расширение VLSM-масок и 802.1Q VLAN-сабинтерфейсы.',
  },
  {
    id: 'track-5-security-firewall',
    code: 'Трек 5',
    shortLabel: 'Трек 5 · Firewall и NAT',
    title: 'Трек 5 · Безопасность, Firewall и NAT',
    description: 'Базовый файрвол UFW, закрытый периметр, порядок allow → enable и защита SSH.',
  },
] as const;

export interface LinuxGoalSpec {
  readonly id: string;
  readonly label: string;
  readonly check: (state: LinuxHostState, externalReachable?: (targetIp: string) => { ok: boolean; detail: string }) => boolean;
  /** Optional diagnostic notice shown when a specific negative trap causes this goal to fail (no CLI syntax). */
  readonly failHint?: (state: LinuxHostState) => string | undefined;
}

export interface LinuxScenarioSpec {
  readonly id: string;
  readonly revision: number;
  readonly code: string;
  readonly trackId: LinuxTrackId;
  readonly title: string;
  readonly subtitle: string;
  readonly difficulty: 1 | 2 | 3;
  readonly brief?: string;
  readonly description: string;
  readonly hint: string;
  readonly referenceSolution?: readonly string[];
  readonly compatNote?: string;
  readonly suggestedCommands: readonly string[];
  readonly initialState: () => LinuxHostState;
  readonly goals: readonly LinuxGoalSpec[];
  readonly peerTargets?: Record<
    string,
    { label: string; subnet: string; requiresGateway?: boolean; gatewayIp?: string; vlanId?: number }
  >;
  /** Optional cross-layer flag: scenario also attaches to a live Cisco switch VLAN model */
  readonly linkedSwitchScenario?: boolean;
}

export interface LinuxExecResult {
  readonly stdout: string[];
  readonly stderr: string[];
  readonly exitCode: number;
  readonly cleared?: boolean;
  readonly mutated: boolean;
  readonly pingTarget?: string;
  readonly pingOk?: boolean;
}

export const LINUX_LAB_ADAPTER_REF: ContractRef = {
  id: 'netops-posix-vfs-net-adapter',
  revision: 2,
};

function normalizePath(cwd: string, rawPath: string): string {
  const input = rawPath.trim();
  if (!input || input === '.') return cwd;
  const full = input.startsWith('/') ? input : `${cwd === '/' ? '' : cwd}/${input}`;
  const parts: string[] = [];
  for (const segment of full.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') parts.pop();
    else parts.push(segment);
  }
  return '/' + parts.join('/');
}

function parentPath(absPath: string): string {
  if (absPath === '/') return '/';
  const idx = absPath.lastIndexOf('/');
  return idx <= 0 ? '/' : absPath.slice(0, idx);
}

function baseName(absPath: string): string {
  if (absPath === '/') return '/';
  return absPath.slice(absPath.lastIndexOf('/') + 1);
}

function modeBits(modeStr: string): { u: number; g: number; o: number } {
  const clean = modeStr.replace(/^0+/, '').padStart(3, '0').slice(-3);
  return {
    u: parseInt(clean[0], 8) || 0,
    g: parseInt(clean[1], 8) || 0,
    o: parseInt(clean[2], 8) || 0,
  };
}

export function formatModeSymbolic(node: VfsNode): string {
  const bits = modeBits(node.mode);
  const triplet = (n: number) =>
    `${n & 4 ? 'r' : '-'}${n & 2 ? 'w' : '-'}${n & 1 ? 'x' : '-'}`;
  return `${node.kind === 'dir' ? 'd' : '-'}${triplet(bits.u)}${triplet(bits.g)}${triplet(bits.o)}`;
}

function hasPerm(state: LinuxHostState, node: VfsNode, permBit: 4 | 2 | 1): boolean {
  if (state.user === 'root') return true;
  const bits = modeBits(node.mode);
  if (node.owner === state.user) return Boolean(bits.u & permBit);
  if (state.groups.includes(node.group)) return Boolean(bits.g & permBit);
  return Boolean(bits.o & permBit);
}

function checkTraversal(state: LinuxHostState, absPath: string): string | null {
  if (absPath === '/') return null;
  const segments = absPath.split('/').filter(Boolean);
  let current = '';
  // Check every parent directory for execute (+x) traversal bit
  for (let i = 0; i < segments.length - 1; i += 1) {
    current += '/' + segments[i];
    const dir = state.vfs[current];
    if (!dir) return `No such file or directory: ${current}`;
    if (dir.kind !== 'dir') return `Not a directory: ${current}`;
    if (!hasPerm(state, dir, 1)) {
      return `Permission denied (нет бита прохода +x на каталоге ${current}, режим ${dir.mode})`;
    }
  }
  return null;
}

function applySymbolicChmod(currentMode: string, spec: string): string | null {
  const m = spec.match(/^([ugoa]*)([+-=])([rwx]+)$/);
  if (!m) return null;
  const who = m[1] || 'u';
  const op = m[2];
  const perms = m[3];
  let mask = 0;
  if (perms.includes('r')) mask |= 4;
  if (perms.includes('w')) mask |= 2;
  if (perms.includes('x')) mask |= 1;
  const bits = modeBits(currentMode);
  const targets: ('u' | 'g' | 'o')[] = [];
  if (who.includes('a')) targets.push('u', 'g', 'o');
  else {
    if (who.includes('u')) targets.push('u');
    if (who.includes('g')) targets.push('g');
    if (who.includes('o')) targets.push('o');
  }
  for (const t of targets) {
    if (op === '+') bits[t] |= mask;
    else if (op === '-') bits[t] &= ~mask;
    else bits[t] = mask;
  }
  return `0${bits.u.toString(8)}${bits.g.toString(8)}${bits.o.toString(8)}`;
}

function ipToInt(ip: string): number {
  const octets = ip.split('.');
  if (octets.length !== 4 || octets.some((octet) => !/^\d{1,3}$/.test(octet) || Number(octet) > 255)) return NaN;
  const parts = octets.map(Number);
  return parts.reduce((acc, oct) => ((acc << 8) | oct) >>> 0, 0);
}

function connectedDestination({ address, prefix }: NonNullable<LinuxInterface['ipv4']>): string {
  const network = ipToInt(address) & (0xffffffff << (32 - prefix));
  const octets = [24, 16, 8, 0].map((offset) => (network >>> offset) & 255);
  return `${octets.join('.')}/${prefix}`;
}

function inSubnet(ip: string, cidr: string): boolean {
  const [net, prefStr] = cidr.split('/');
  const prefix = Number(prefStr);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return false;
  const a = ipToInt(ip);
  const b = ipToInt(net);
  if (Number.isNaN(a) || Number.isNaN(b)) return false;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (a & mask) === (b & mask);
}

export const LINUX_COMMANDS_CATALOG = [
  'pwd',
  'cd',
  'ls',
  'stat',
  'cat',
  'head',
  'tail',
  'grep',
  'find',
  'chmod',
  'chown',
  'cp',
  'mv',
  'rm',
  'touch',
  'mkdir',
  'echo',
  'ip',
  'ping',
  'ss',
  'ps',
  'systemctl',
  'ufw',
  'sudo',
  'id',
  'whoami',
  'hostname',
  'uname',
  'clear',
  'help',
] as const;

function parseHeadTailArgs(args: string[], defaultCount = 10): { count: number; pathArg?: string; error?: string } {
  let count = defaultCount;
  let pathArg: string | undefined;
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (token === '-n') {
      const val = args[i + 1];
      i += 1;
      if (val === undefined || !/^\d+$/.test(val)) {
        return { count, error: `некорректное число строк '${val ?? ''}'` };
      }
      count = Number(val);
    } else if (/^-n\d+$/.test(token)) {
      count = Number(token.slice(2));
    } else if (/^-\d+$/.test(token)) {
      count = Number(token.slice(1));
    } else if (!token.startsWith('-') && !pathArg) {
      pathArg = token;
    }
  }
  return { count, pathArg };
}

function globToRegExp(glob: string): RegExp {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`);
}

function parseGrepArgs(args: string[]): {
  ignoreCase: boolean;
  showLineNum: boolean;
  countOnly: boolean;
  invert: boolean;
  positional: string[];
  error?: string;
} {
  let ignoreCase = false;
  let showLineNum = false;
  let countOnly = false;
  let invert = false;
  const positional: string[] = [];
  let endOfOpts = false;

  for (const a of args) {
    if (!endOfOpts && a === '--') {
      endOfOpts = true;
      continue;
    }
    if (!endOfOpts && a.startsWith('--')) {
      return {
        ignoreCase,
        showLineNum,
        countOnly,
        invert,
        positional,
        error: `unrecognized option '${a}' (допустимые флаги: -i, -n, -c, -v)`,
      };
    }
    if (!endOfOpts && a.startsWith('-') && a.length > 1) {
      for (const ch of a.slice(1)) {
        if (ch === 'i') ignoreCase = true;
        else if (ch === 'n') showLineNum = true;
        else if (ch === 'c') countOnly = true;
        else if (ch === 'v') invert = true;
        else {
          return {
            ignoreCase,
            showLineNum,
            countOnly,
            invert,
            positional,
            error: `invalid option -- '${ch}' (допустимые флаги: -i, -n, -c, -v)`,
          };
        }
      }
    } else {
      positional.push(a);
    }
  }
  return { ignoreCase, showLineNum, countOnly, invert, positional };
}

function recordGrepMatch(flags: LinuxHostState['flags'], rec: LinuxGrepMatchRecord): boolean {
  const list = flags.grepMatches ?? [];
  const exists = list.some(
    (m) => m.file === rec.file && m.pattern === rec.pattern && m.invert === rec.invert && m.matchCount === rec.matchCount
  );
  if (exists) return false;
  flags.grepMatches = [...list, rec];
  return true;
}

function pushUniqueFlag(
  flags: LinuxHostState['flags'],
  key:
    | 'ranCommands'
    | 'visitedDirs'
    | 'listedAllDirs'
    | 'findPaths'
    | 'matchedGreps'
    | 'inspectedPaths'
    | 'touchedFiles'
    | 'observedListeningSockets',
  value: string
): boolean {
  const existing = flags[key];
  if (existing && existing.includes(value)) return false;
  flags[key] = existing ? [...existing, value] : [value];
  return true;
}

export function completeLinuxInput(state: LinuxHostState, line: string): { line: string; options: string[] } {
  const trimmedStart = line.trimStart();
  if (!trimmedStart) return { line, options: [...LINUX_COMMANDS_CATALOG] };
  const parts = trimmedStart.split(/\s+/);
  if (parts.length === 1 && !line.endsWith(' ')) {
    const matches = LINUX_COMMANDS_CATALOG.filter((c) => c.startsWith(parts[0]));
    if (matches.length === 1) return { line: matches[0] + ' ', options: matches };
    return { line, options: matches };
  }
  // Complete path for last token
  const last = line.endsWith(' ') ? '' : parts[parts.length - 1];
  const baseDir = last.includes('/')
    ? normalizePath(state.cwd, last.slice(0, last.lastIndexOf('/') + 1))
    : state.cwd;
  const prefix = last.includes('/') ? last.slice(last.lastIndexOf('/') + 1) : last;
  const candidates = Object.keys(state.vfs)
    .filter((p) => p !== '/' && parentPath(p) === baseDir)
    .map((p) => baseName(p))
    .filter((name) => name.startsWith(prefix))
    .sort();
  if (candidates.length === 1) {
    const replaced = last.includes('/') ? last.slice(0, last.lastIndexOf('/') + 1) + candidates[0] : candidates[0];
    const head = line.endsWith(' ') ? line : line.slice(0, line.length - last.length);
    return { line: head + replaced, options: candidates };
  }
  return { line, options: candidates };
}

export function executeLinuxCommand(
  state: LinuxHostState,
  rawLine: string,
  options?: {
    peerTargets?: LinuxScenarioSpec['peerTargets'];
    externalPing?: (targetIp: string) => { ok: boolean; detail: string };
  }
): { nextState: LinuxHostState; result: LinuxExecResult } {
  const trimmed = rawLine.trim();
  if (!trimmed) {
    return { nextState: state, result: { stdout: [], stderr: [], exitCode: 0, mutated: false } };
  }

  // Support simple pipeline `cmd | grep <term>` or `cmd | head -n N` or `cmd | tail -n N`
  const pipeParts = trimmed.split('|').map((s) => s.trim());
  const primaryCmd = pipeParts[0];
  const next = structuredClone(state);

  const rawTokens = primaryCmd.match(/"[^"]*"|'[^']*'|\S+/g)?.map((t) => t.replace(/^['"]|['"]$/g, '')) ?? [];
  let tokens = rawTokens;
  if (tokens[0] === 'sudo') {
    if (tokens.length < 2) {
      return {
        nextState: state,
        result: { stdout: [], stderr: ['usage: sudo <command> [args...]'], exitCode: 1, mutated: false },
      };
    }
    tokens = tokens.slice(1);
    if (tokens[0] === '-u' && tokens[1]) {
      tokens = tokens.slice(2);
    }
  }
  const cmd = tokens[0] ?? '';
  const args = tokens.slice(1);

  let stdout: string[] = [];
  let stderr: string[] = [];
  let exitCode = 0;
  let mutated = false;
  let pingTarget: string | undefined;
  let pingOk: boolean | undefined;
  let pipedSourceFile: string | undefined;

  const fail = (msg: string, code = 1) => {
    stderr.push(msg);
    exitCode = code;
  };

  // If SSH session was locked out by UFW enabling deny incoming without SSH allow rule
  if (next.firewall?.lockedOut && cmd !== 'clear' && cmd !== 'help') {
    return {
      nextState: state,
      result: {
        stdout: [],
        stderr: [
          'SSH session dropped: incoming port 22 blocked by default policy (сессия недоступна — нажмите «Сбросить хост» для новой попытки)',
        ],
        exitCode: 1,
        mutated: false,
      },
    };
  }

  switch (cmd) {
    case 'clear':
      return { nextState: state, result: { stdout: [], stderr: [], exitCode: 0, cleared: true, mutated: false } };

    case 'help':
      stdout = [
        'Доступные команды учебного Linux-хоста (детерминированная VFS + сетевой стек):',
        '  Файлы и поиск:  pwd, cd <dir>, ls [-la] [path], stat <path>, cat/head/tail [-n N] <file>, grep [-in] <pat> <file>, find [path] [-name <glob>]',
        '  Изменение ФС:   mkdir [-p] <dir>, touch <file>, cp [-r] <src> <dst>, mv <src> <dst>, rm [-rf] <path>, echo "..." >|>> <file>',
        '  Права доступа:  chmod <0600|0740|u+r|u+x> <path>, chown <user[:group]> <path>',
        '  Сеть и VLAN:    ip a|addr [add|replace|del|flush] | ip l|link [set <if> up|down | add link <dev> name <subif> type vlan id <vid>]',
        '                  ip r|route [add|replace|del|get <ip>] | ping [-c N] <ip> | ss -tulpn',
        '  Сервисы / FW:   ps aux | systemctl status|start|restart <service> | [sudo] ufw status|default|allow|deny|delete|enable|disable',
        '  Прочее:         id, whoami, hostname, uname -a, clear, конвейер `| grep <text>`, `| head -n N`, `| tail -n N`',
      ];
      break;

    case 'pwd':
      stdout = [next.cwd];
      if (pushUniqueFlag(next.flags, 'ranCommands', 'pwd')) mutated = true;
      break;

    case 'whoami':
      stdout = [next.user];
      if (pushUniqueFlag(next.flags, 'ranCommands', 'whoami')) mutated = true;
      break;

    case 'hostname':
      stdout = [next.hostname];
      if (pushUniqueFlag(next.flags, 'ranCommands', 'hostname')) mutated = true;
      break;

    case 'uname':
      stdout = [`Linux ${next.hostname} 6.8.0-netops #1 SMP x86_64 GNU/Linux`];
      break;

    case 'id':
      stdout = [`uid=1000(${next.user}) gid=1000(${next.groups[0] ?? next.user}) groups=${next.groups.join(',')}`];
      break;

    case 'cd': {
      const homeFallback = next.vfs[`/home/${next.user}`] ? `/home/${next.user}` : next.vfs['/lab'] ? '/lab' : '/';
      const rawDest = args[0] ?? homeFallback;
      const target = normalizePath(next.cwd, rawDest);
      const travErr = checkTraversal(next, target);
      if (travErr) {
        fail(`cd: ${travErr}`);
        break;
      }
      const node = next.vfs[target];
      if (!node) fail(`cd: ${args[0] ?? target}: No such file or directory`);
      else if (node.kind !== 'dir') fail(`cd: ${args[0]}: Not a directory`);
      else if (!hasPerm(next, node, 1)) fail(`cd: ${args[0]}: Permission denied (каталог ${target} требует бит +x, текущий режим ${node.mode})`);
      else {
        next.cwd = target;
        pushUniqueFlag(next.flags, 'ranCommands', 'cd');
        pushUniqueFlag(next.flags, 'visitedDirs', target);
        if (rawDest.split('/').includes('..')) {
          pushUniqueFlag(next.flags, 'ranCommands', 'cd-up');
        }
        if (rawDest.startsWith('/')) {
          pushUniqueFlag(next.flags, 'ranCommands', 'cd-abs');
        }
        mutated = true;
      }
      break;
    }

    case 'ls': {
      const showAll = args.some((a) => a.startsWith('-') && a.includes('a'));
      const longMode = args.some((a) => a.startsWith('-') && a.includes('l'));
      const pathArg = args.find((a) => !a.startsWith('-'));
      const target = normalizePath(next.cwd, pathArg ?? '.');
      const travErr = checkTraversal(next, target);
      if (travErr) {
        fail(`ls: ${travErr}`);
        break;
      }
      const node = next.vfs[target];
      if (!node) {
        fail(`ls: cannot access '${pathArg ?? target}': No such file or directory`);
        break;
      }
      if (node.kind === 'file') {
        stdout = [
          longMode
            ? `${formatModeSymbolic(node)} 1 ${node.owner.padEnd(8)} ${node.group.padEnd(8)} ${String(node.content?.length ?? 0).padStart(5)} ${baseName(target)}`
            : baseName(target),
        ];
        if (pushUniqueFlag(next.flags, 'ranCommands', 'ls')) mutated = true;
        if (longMode && pushUniqueFlag(next.flags, 'inspectedPaths', target)) mutated = true;
        break;
      }
      if (!hasPerm(next, node, 4)) {
        fail(`ls: cannot open directory '${pathArg ?? target}': Permission denied (нет бита +r)`);
        break;
      }
      const allChildren = Object.keys(next.vfs)
        .filter((p) => p !== '/' && parentPath(p) === target)
        .sort();
      const children = showAll ? allChildren : allChildren.filter((p) => !baseName(p).startsWith('.'));

      if (pushUniqueFlag(next.flags, 'ranCommands', 'ls')) mutated = true;
      if (showAll) {
        if (pushUniqueFlag(next.flags, 'ranCommands', 'ls-a')) mutated = true;
        if (pushUniqueFlag(next.flags, 'listedAllDirs', target)) mutated = true;
      }
      if (longMode) {
        if (pushUniqueFlag(next.flags, 'inspectedPaths', target)) mutated = true;
        for (const childPath of children) {
          if (pushUniqueFlag(next.flags, 'inspectedPaths', childPath)) mutated = true;
        }
      }

      if (!children.length && !showAll) {
        stdout = ['(нет видимых файлов; для скрытых используйте ls -la)'];
      } else if (longMode) {
        const parentNode = next.vfs[parentPath(target)] ?? node;
        const dotRows = showAll
          ? [
              `${formatModeSymbolic(node)}  1 ${node.owner.padEnd(8)} ${node.group.padEnd(8)}  4096  .`,
              `${formatModeSymbolic(parentNode)}  1 ${parentNode.owner.padEnd(8)} ${parentNode.group.padEnd(8)}  4096  ..`,
            ]
          : [];
        stdout = [
          `total ${(children.length + dotRows.length) * 4}`,
          ...dotRows,
          ...children.map((childPath) => {
            const c = next.vfs[childPath];
            const size = c.kind === 'dir' ? 4096 : (c.content?.length ?? 0);
            return `${formatModeSymbolic(c)}  1 ${c.owner.padEnd(8)} ${c.group.padEnd(8)} ${String(size).padStart(5)}  ${baseName(childPath)}`;
          }),
        ];
      } else {
        const names = showAll ? ['.', '..', ...children.map((p) => baseName(p))] : children.map((p) => baseName(p));
        stdout = [names.join('  ')];
      }
      break;
    }

    case 'stat': {
      if (!args[0]) {
        fail('stat: укажите путь к файлу или каталогу');
        break;
      }
      const target = normalizePath(next.cwd, args[0]);
      const travErr = checkTraversal(next, target);
      if (travErr) {
        fail(`stat: ${travErr}`);
        break;
      }
      const node = next.vfs[target];
      if (!node) {
        fail(`stat: cannot stat '${args[0]}': No such file or directory`);
        break;
      }
      stdout = [
        `  File: ${target}`,
        `  Type: ${node.kind === 'dir' ? 'directory' : 'regular file'}`,
        `Access: (${node.mode}/${formatModeSymbolic(node)})  Uid: (${node.owner})   Gid: (${node.group})`,
      ];
      if (pushUniqueFlag(next.flags, 'ranCommands', 'stat')) mutated = true;
      if (pushUniqueFlag(next.flags, 'inspectedPaths', target)) mutated = true;
      break;
    }

    case 'cat':
    case 'head':
    case 'tail': {
      let lineCount = 10;
      let pathArg: string | undefined;
      if (cmd === 'head' || cmd === 'tail') {
        const parsed = parseHeadTailArgs(args, 10);
        if (parsed.error) {
          fail(`${cmd}: ${parsed.error}`);
          break;
        }
        lineCount = parsed.count;
        pathArg = parsed.pathArg;
      } else {
        pathArg = args.find((a) => !a.startsWith('-'));
      }
      if (!pathArg) {
        fail(`${cmd}: укажите путь к файлу`);
        break;
      }
      const target = normalizePath(next.cwd, pathArg);
      const travErr = checkTraversal(next, target);
      if (travErr) {
        fail(`${cmd}: ${pathArg}: ${travErr}`);
        break;
      }
      const node = next.vfs[target];
      if (!node) {
        fail(`${cmd}: ${pathArg}: No such file or directory`);
        break;
      }
      if (node.kind === 'dir') {
        fail(`${cmd}: ${pathArg}: Is a directory`);
        break;
      }
      if (!hasPerm(next, node, 4)) {
        fail(`${cmd}: ${pathArg}: Permission denied (режим ${node.mode})`);
        break;
      }
      const lines = (node.content ?? '').split('\n');
      stdout =
        cmd === 'head'
          ? lineCount === 0
            ? []
            : lines.slice(0, lineCount)
          : cmd === 'tail'
          ? lineCount === 0
            ? []
            : lines.slice(-lineCount)
          : lines;
      if (!next.flags.readFiles.includes(target)) {
        next.flags.readFiles.push(target);
        mutated = true;
      }
      pipedSourceFile = target;
      if (pushUniqueFlag(next.flags, 'ranCommands', cmd)) mutated = true;
      break;
    }

    case 'grep': {
      const parsed = parseGrepArgs(args);
      if (parsed.error) {
        fail(`grep: ${parsed.error}`, 2);
        break;
      }
      if (parsed.positional.length < 2) {
        fail('grep: использование: grep [-incv] <строка> <файл>', 2);
        break;
      }
      const rawPattern = parsed.positional[0];
      const needle = parsed.ignoreCase ? rawPattern.toLowerCase() : rawPattern;
      const target = normalizePath(next.cwd, parsed.positional[1]);
      const travErr = checkTraversal(next, target);
      if (travErr) {
        fail(`grep: ${travErr}`, 2);
        break;
      }
      const node = next.vfs[target];
      if (!node || node.kind !== 'file') {
        fail(`grep: ${parsed.positional[1]}: файл не найден`, 2);
        break;
      }
      if (!hasPerm(next, node, 4)) {
        fail(`grep: ${parsed.positional[1]}: Permission denied`, 2);
        break;
      }
      const allLines = (node.content ?? '').split('\n');
      const matched: string[] = [];
      allLines.forEach((line, idx) => {
        const hay = parsed.ignoreCase ? line.toLowerCase() : line;
        const hit = hay.includes(needle);
        if (parsed.invert ? !hit : hit) {
          matched.push(parsed.showLineNum ? `${idx + 1}:${line}` : line);
        }
      });
      if (!next.flags.readFiles.includes(target)) {
        next.flags.readFiles.push(target);
        mutated = true;
      }
      if (!matched.length) {
        exitCode = 1;
        stdout = parsed.countOnly ? ['0'] : [];
      } else {
        stdout = parsed.countOnly ? [String(matched.length)] : matched;
        if (pushUniqueFlag(next.flags, 'ranCommands', 'grep')) mutated = true;
        if (
          recordGrepMatch(next.flags, {
            file: target,
            pattern: rawPattern,
            invert: parsed.invert,
            matchCount: matched.length,
          })
        ) {
          mutated = true;
        }
        if (!parsed.invert && pushUniqueFlag(next.flags, 'matchedGreps', rawPattern.toLowerCase())) {
          mutated = true;
        }
      }
      break;
    }

    case 'find': {
      let startArg = '.';
      let nameGlob: string | undefined;
      let typeFilter: 'f' | 'd' | undefined;
      let i = 0;
      if (args[0] && !args[0].startsWith('-')) {
        startArg = args[0];
        i = 1;
      }
      for (; i < args.length; i += 1) {
        if (args[i] === '-name' && args[i + 1]) {
          nameGlob = args[i + 1];
          i += 1;
        } else if (args[i] === '-type' && (args[i + 1] === 'f' || args[i + 1] === 'd')) {
          typeFilter = args[i + 1] as 'f' | 'd';
          i += 1;
        }
      }
      const target = normalizePath(next.cwd, startArg);
      const travErr = checkTraversal(next, target);
      if (travErr) {
        fail(`find: ${travErr}`);
        break;
      }
      const startNode = next.vfs[target];
      if (!startNode) {
        fail(`find: '${startArg}': No such file or directory`);
        break;
      }
      const nameRx = nameGlob ? globToRegExp(nameGlob) : null;
      const results: string[] = [];
      const matchesFilter = (p: string, n: VfsNode) => {
        if (typeFilter === 'f' && n.kind !== 'file') return false;
        if (typeFilter === 'd' && n.kind !== 'dir') return false;
        if (nameRx && !nameRx.test(baseName(p))) return false;
        return true;
      };
      const descend = (dirPath: string) => {
        const dirNode = next.vfs[dirPath];
        if (!dirNode || dirNode.kind !== 'dir') return;
        // POSIX find requires BOTH +r (list entries) and +x (traverse/stat children) to descend
        if (!hasPerm(next, dirNode, 4) || !hasPerm(next, dirNode, 1)) {
          stderr.push(`find: '${dirPath}': Permission denied`);
          exitCode = 1;
          return;
        }
        const children = Object.keys(next.vfs)
          .filter((p) => p !== '/' && parentPath(p) === dirPath)
          .sort();
        for (const child of children) {
          const childNode = next.vfs[child];
          if (matchesFilter(child, childNode)) {
            results.push(child);
          }
          if (childNode.kind === 'dir') {
            descend(child);
          }
        }
      };

      if (matchesFilter(target, startNode)) {
        results.push(target);
      }
      if (startNode.kind === 'dir') {
        descend(target);
      }

      stdout = results;
      if (exitCode === 0) {
        if (pushUniqueFlag(next.flags, 'ranCommands', 'find')) mutated = true;
        if (pushUniqueFlag(next.flags, 'findPaths', target)) mutated = true;
      }
      for (const hit of results) {
        if (pushUniqueFlag(next.flags, 'findPaths', `find-hit:${hit}`)) mutated = true;
      }
      break;
    }

    case 'chmod': {
      if (args.length < 2) {
        fail('chmod: использование: chmod <режим, напр. 0600, 0740 или u+r/u+x> <путь>');
        break;
      }
      const modeArg = args[0];
      const target = normalizePath(next.cwd, args[1]);
      const travErr = checkTraversal(next, target);
      if (travErr) {
        fail(`chmod: ${travErr}`);
        break;
      }
      const node = next.vfs[target];
      if (!node) {
        fail(`chmod: cannot access '${args[1]}': No such file or directory`);
        break;
      }
      if (next.user !== 'root' && node.owner !== next.user) {
        fail(`chmod: changing permissions of '${args[1]}': Operation not permitted (владелец: ${node.owner})`);
        break;
      }
      let nextMode: string | null = null;
      if (/^0?[0-7]{3}$/.test(modeArg)) {
        nextMode = modeArg.length === 3 ? '0' + modeArg : modeArg;
      } else {
        nextMode = applySymbolicChmod(node.mode, modeArg);
      }
      if (!nextMode) {
        fail(`chmod: некорректный режим '${modeArg}' (ожидается 0600/0740/750 или u+r/u+x/g-w)`);
        break;
      }
      node.mode = nextMode;
      pushUniqueFlag(next.flags, 'ranCommands', 'chmod');
      mutated = true;
      stdout = [`Права ${target} изменены: ${node.mode} (${formatModeSymbolic(node)})`];
      break;
    }

    case 'chown': {
      if (args.length < 2) {
        fail('chown: использование: chown <user[:group]> <путь>');
        break;
      }
      const [newOwner, newGroup] = args[0].split(':');
      if (!newOwner && !newGroup) {
        fail(`chown: некорректный владелец '${args[0]}'`);
        break;
      }
      const target = normalizePath(next.cwd, args[1]);
      const travErr = checkTraversal(next, target);
      if (travErr) {
        fail(`chown: ${travErr}`);
        break;
      }
      const node = next.vfs[target];
      if (!node) {
        fail(`chown: cannot access '${args[1]}': No such file or directory`);
        break;
      }
      if (next.user !== 'root') {
        fail(`chown: changing ownership of '${args[1]}': Operation not permitted (требуются права root)`);
        break;
      }
      if (newOwner) node.owner = newOwner;
      if (newGroup) node.group = newGroup;
      pushUniqueFlag(next.flags, 'ranCommands', 'chown');
      mutated = true;
      stdout = [`Владелец ${target}: ${node.owner}:${node.group}`];
      break;
    }

    case 'cp': {
      let recursive = false;
      const positional: string[] = [];
      for (const a of args) {
        if (a.startsWith('-') && a.length > 1) {
          if (a.includes('r') || a.includes('R') || a.includes('a')) recursive = true;
        } else {
          positional.push(a);
        }
      }
      if (positional.length < 2) {
        fail('cp: использование: cp [-r] <источник> <назначение>');
        break;
      }
      const src = normalizePath(next.cwd, positional[0]);
      const rawDst = normalizePath(next.cwd, positional[1]);
      const srcTrav = checkTraversal(next, src);
      if (srcTrav) {
        fail(`cp: ${srcTrav}`);
        break;
      }
      const srcNode = next.vfs[src];
      if (!srcNode) {
        fail(`cp: cannot stat '${positional[0]}': No such file or directory`);
        break;
      }
      if (srcNode.kind === 'dir' && !recursive) {
        fail(`cp: -r not specified; omitting directory '${positional[0]}'`);
        break;
      }
      if (!hasPerm(next, srcNode, 4)) {
        fail(`cp: cannot open '${positional[0]}' for reading: Permission denied`);
        break;
      }
      const dstTrav = checkTraversal(next, rawDst);
      if (dstTrav) {
        fail(`cp: ${dstTrav}`);
        break;
      }
      const existingDst = next.vfs[rawDst];
      const finalDst =
        existingDst?.kind === 'dir'
          ? rawDst === '/'
            ? '/' + baseName(src)
            : `${rawDst}/${baseName(src)}`
          : rawDst;
      if (finalDst === src || finalDst.startsWith(src + '/')) {
        fail(`cp: cannot copy '${positional[0]}' into itself ('${finalDst}')`);
        break;
      }
      const dstParentPath = parentPath(finalDst);
      const dstParent = next.vfs[dstParentPath];
      if (!dstParent || dstParent.kind !== 'dir') {
        fail(`cp: cannot create '${positional[1]}': No such file or directory`);
        break;
      }
      const existingTarget = next.vfs[finalDst];
      if (srcNode.kind === 'file' && existingTarget?.kind === 'dir') {
        fail(`cp: cannot overwrite directory '${finalDst}' with non-directory`);
        break;
      }
      if (srcNode.kind === 'dir' && existingTarget?.kind === 'file') {
        fail(`cp: cannot overwrite non-directory '${finalDst}' with directory '${positional[0]}'`);
        break;
      }
      if (existingTarget) {
        if (existingTarget.kind === 'file' && !hasPerm(next, existingTarget, 2)) {
          fail(`cp: cannot create regular file '${finalDst}': Permission denied`);
          break;
        }
      } else if (!hasPerm(next, dstParent, 2) || !hasPerm(next, dstParent, 1)) {
        fail(`cp: cannot create '${finalDst}': Permission denied`);
        break;
      }
      const owner = next.user;
      const group = next.groups[0] ?? next.user;
      if (srcNode.kind === 'file') {
        next.vfs[finalDst] = {
          kind: 'file',
          owner: existingTarget?.owner ?? owner,
          group: existingTarget?.group ?? group,
          mode: existingTarget?.mode ?? srcNode.mode,
          content: srcNode.content ?? '',
        };
      } else {
        const prefix = src === '/' ? '/' : src + '/';
        const subtree = Object.keys(next.vfs)
          .filter((p) => p === src || p.startsWith(prefix))
          .sort();
        // Pre-validate read/traverse on source subtree and write permissions on existing destination entries
        let cpErr: string | null = null;
        for (const p of subtree) {
          const orig = next.vfs[p];
          if (!hasPerm(next, orig, 4) || (orig.kind === 'dir' && !hasPerm(next, orig, 1))) {
            cpErr = `cp: cannot open '${p}': Permission denied`;
            break;
          }
          const rel = p === src ? '' : p.slice(src.length);
          const targetPath = finalDst + rel;
          const existingSub = next.vfs[targetPath];
          if (existingSub) {
            if (existingSub.kind !== orig.kind) {
              cpErr = `cp: cannot overwrite '${targetPath}' with incompatible file type`;
              break;
            }
            if (existingSub.kind === 'file' && !hasPerm(next, existingSub, 2)) {
              cpErr = `cp: cannot create regular file '${targetPath}': Permission denied`;
              break;
            }
          }
        }
        if (cpErr) {
          fail(cpErr);
          break;
        }
        for (const p of subtree) {
          const rel = p === src ? '' : p.slice(src.length);
          const targetPath = finalDst + rel;
          const orig = next.vfs[p];
          const existingSub = next.vfs[targetPath];
          next.vfs[targetPath] = {
            kind: orig.kind,
            owner: existingSub?.owner ?? owner,
            group: existingSub?.group ?? group,
            mode: existingSub?.mode ?? orig.mode,
            ...(orig.kind === 'file' ? { content: orig.content ?? '' } : {}),
          };
        }
      }
      pushUniqueFlag(next.flags, 'ranCommands', 'cp');
      mutated = true;
      break;
    }

    case 'mv': {
      const positional = args.filter((a) => !a.startsWith('-'));
      if (positional.length < 2) {
        fail('mv: использование: mv <источник> <назначение>');
        break;
      }
      const src = normalizePath(next.cwd, positional[0]);
      const rawDst = normalizePath(next.cwd, positional[1]);
      if (src === '/') {
        fail(`mv: cannot move '/'`);
        break;
      }
      const srcTrav = checkTraversal(next, src);
      if (srcTrav) {
        fail(`mv: ${srcTrav}`);
        break;
      }
      const srcNode = next.vfs[src];
      if (!srcNode) {
        fail(`mv: cannot stat '${positional[0]}': No such file or directory`);
        break;
      }
      const srcParent = next.vfs[parentPath(src)];
      if (!srcParent || !hasPerm(next, srcParent, 2) || !hasPerm(next, srcParent, 1)) {
        fail(`mv: cannot move '${positional[0]}': Permission denied`);
        break;
      }
      const dstTrav = checkTraversal(next, rawDst);
      if (dstTrav) {
        fail(`mv: ${dstTrav}`);
        break;
      }
      const existingDst = next.vfs[rawDst];
      if (srcNode.kind === 'dir' && existingDst?.kind === 'file') {
        fail(`mv: cannot overwrite non-directory '${positional[1]}' with directory '${positional[0]}'`);
        break;
      }
      const finalDst =
        existingDst?.kind === 'dir'
          ? rawDst === '/'
            ? '/' + baseName(src)
            : `${rawDst}/${baseName(src)}`
          : rawDst;
      if (finalDst === src) {
        break;
      }
      if (finalDst.startsWith(src + '/')) {
        fail(`mv: cannot move '${positional[0]}' to a subdirectory of itself ('${finalDst}')`);
        break;
      }
      const finalExisting = next.vfs[finalDst];
      if (srcNode.kind === 'dir' && finalExisting?.kind === 'file') {
        fail(`mv: cannot overwrite non-directory '${finalDst}' with directory '${positional[0]}'`);
        break;
      }
      if (srcNode.kind === 'file' && finalExisting?.kind === 'dir') {
        fail(`mv: cannot overwrite directory '${finalDst}' with non-directory`);
        break;
      }
      const dstParent = next.vfs[parentPath(finalDst)];
      if (!dstParent || dstParent.kind !== 'dir') {
        fail(`mv: cannot move to '${positional[1]}': No such file or directory`);
        break;
      }
      if (!hasPerm(next, dstParent, 2) || !hasPerm(next, dstParent, 1)) {
        fail(`mv: cannot move to '${finalDst}': Permission denied`);
        break;
      }
      const prefix = src + '/';
      const toMove = Object.keys(next.vfs)
        .filter((p) => p === src || p.startsWith(prefix))
        .sort();
      const movedEntries: [string, VfsNode][] = toMove.map((p) => [
        finalDst + (p === src ? '' : p.slice(src.length)),
        next.vfs[p],
      ]);
      for (const p of toMove) delete next.vfs[p];
      for (const [newPath, nodeCopy] of movedEntries) next.vfs[newPath] = nodeCopy;
      if (next.cwd === src || next.cwd.startsWith(prefix)) {
        next.cwd = finalDst + next.cwd.slice(src.length);
      }
      pushUniqueFlag(next.flags, 'ranCommands', 'mv');
      mutated = true;
      break;
    }

    case 'rm': {
      let recursive = false;
      let force = false;
      const targets: string[] = [];
      for (const a of args) {
        if (a.startsWith('-') && a.length > 1) {
          if (a.includes('r') || a.includes('R')) recursive = true;
          if (a.includes('f')) force = true;
        } else {
          targets.push(a);
        }
      }
      if (!targets.length) {
        fail('rm: использование: rm [-rf] <путь>');
        break;
      }
      const checkRmDir = (dirPath: string): string | null => {
        const dirNode = next.vfs[dirPath];
        if (!dirNode || dirNode.kind !== 'dir') return null;
        const children = Object.keys(next.vfs)
          .filter((p) => p !== '/' && parentPath(p) === dirPath)
          .sort();
        if (!children.length) return null;
        if (!hasPerm(next, dirNode, 4) || !hasPerm(next, dirNode, 1) || !hasPerm(next, dirNode, 2)) {
          return `cannot remove '${children[0]}': Permission denied (нет права записи в каталог ${dirPath})`;
        }
        for (const child of children) {
          if (next.vfs[child]?.kind === 'dir') {
            const subErr = checkRmDir(child);
            if (subErr) return subErr;
          }
        }
        return null;
      };
      for (const rawTarget of targets) {
        const target = normalizePath(next.cwd, rawTarget);
        if (target === '/') {
          fail(`rm: отказ в удалении корневого каталога '/'`);
          break;
        }
        const travErr = checkTraversal(next, target);
        if (travErr) {
          fail(`rm: ${travErr}`);
          break;
        }
        const node = next.vfs[target];
        if (!node) {
          if (!force) {
            fail(`rm: cannot remove '${rawTarget}': No such file or directory`);
            break;
          }
          continue;
        }
        const pNode = next.vfs[parentPath(target)];
        if (!pNode || !hasPerm(next, pNode, 2) || !hasPerm(next, pNode, 1)) {
          fail(`rm: cannot remove '${rawTarget}': Permission denied`);
          break;
        }
        if (node.kind === 'dir') {
          if (!recursive) {
            fail(`rm: cannot remove '${rawTarget}': Is a directory (используйте rm -r)`);
            break;
          }
          const subRmErr = checkRmDir(target);
          if (subRmErr) {
            fail(`rm: ${subRmErr}`);
            break;
          }
        }
        const prefix = target + '/';
        for (const p of Object.keys(next.vfs)) {
          if (p === target || p.startsWith(prefix)) {
            delete next.vfs[p];
          }
        }
        if (next.cwd === target || next.cwd.startsWith(prefix)) {
          next.cwd = parentPath(target);
        }
        mutated = true;
      }
      if (exitCode === 0) {
        pushUniqueFlag(next.flags, 'ranCommands', 'rm');
      }
      break;
    }

    case 'mkdir': {
      const parents = args.some((a) => a === '-p');
      const dirArgs = args.filter((a) => !a.startsWith('-'));
      if (dirArgs.length === 0) {
        fail('mkdir: укажите имя каталога');
        break;
      }
      for (const dirArg of dirArgs) {
        const target = normalizePath(next.cwd, dirArg);
        if (next.vfs[target]) {
          if (!parents) {
            fail(`mkdir: cannot create directory '${dirArg}': File exists`);
          }
          continue;
        }
        if (parents) {
          const segments = target.split('/').filter(Boolean);
          let cur = '';
          for (const seg of segments) {
            const prev = cur || '/';
            cur += '/' + seg;
            if (!next.vfs[cur]) {
              const prevNode = next.vfs[prev];
              if (!prevNode || prevNode.kind !== 'dir' || !hasPerm(next, prevNode, 2) || !hasPerm(next, prevNode, 1)) {
                fail(`mkdir: cannot create directory '${cur}': Permission denied`);
                break;
              }
              next.vfs[cur] = { kind: 'dir', owner: next.user, group: next.groups[0] ?? next.user, mode: '0755' };
              mutated = true;
            }
          }
        } else {
          const travErr = checkTraversal(next, target);
          if (travErr) {
            fail(`mkdir: ${travErr}`);
            continue;
          }
          const pNode = next.vfs[parentPath(target)];
          if (!pNode || pNode.kind !== 'dir') {
            fail(`mkdir: cannot create directory '${dirArg}': No such file or directory`);
            continue;
          }
          if (!hasPerm(next, pNode, 2) || !hasPerm(next, pNode, 1)) {
            fail(`mkdir: cannot create directory '${dirArg}': Permission denied`);
            continue;
          }
          next.vfs[target] = { kind: 'dir', owner: next.user, group: next.groups[0] ?? next.user, mode: '0755' };
          mutated = true;
        }
      }
      if (exitCode === 0) {
        pushUniqueFlag(next.flags, 'ranCommands', 'mkdir');
      }
      break;
    }

    case 'touch': {
      if (!args[0]) {
        fail('touch: укажите имя файла');
        break;
      }
      const target = normalizePath(next.cwd, args[0]);
      const travErr = checkTraversal(next, target);
      if (travErr) {
        fail(`touch: ${travErr}`);
        break;
      }
      if (!next.vfs[target]) {
        const pNode = next.vfs[parentPath(target)];
        if (!pNode || pNode.kind !== 'dir') {
          fail(`touch: cannot touch '${args[0]}': No such file or directory`);
          break;
        }
        if (!hasPerm(next, pNode, 2) || !hasPerm(next, pNode, 1)) {
          fail(`touch: cannot touch '${args[0]}': Permission denied`);
          break;
        }
        next.vfs[target] = { kind: 'file', owner: next.user, group: next.groups[0] ?? next.user, mode: '0644', content: '' };
        mutated = true;
      }
      pushUniqueFlag(next.flags, 'ranCommands', 'touch');
      if (pushUniqueFlag(next.flags, 'touchedFiles', target)) mutated = true;
      break;
    }

    case 'echo': {
      const redirIdx = args.findIndex((a) => a === '>' || a === '>>');
      if (redirIdx >= 0 && args[redirIdx + 1]) {
        const text = args.slice(0, redirIdx).join(' ');
        const target = normalizePath(next.cwd, args[redirIdx + 1]);
        const travErr = checkTraversal(next, target);
        if (travErr) {
          fail(`echo: ${travErr}`);
          break;
        }
        const existing = next.vfs[target];
        if (existing && existing.kind === 'dir') {
          fail(`echo: ${args[redirIdx + 1]}: Is a directory`);
          break;
        }
        if (existing) {
          if (!hasPerm(next, existing, 2)) {
            fail(`echo: ${args[redirIdx + 1]}: Permission denied`);
            break;
          }
        } else {
          const pNode = next.vfs[parentPath(target)];
          if (!pNode || pNode.kind !== 'dir') {
            fail(`echo: ${args[redirIdx + 1]}: No such file or directory`);
            break;
          }
          if (!hasPerm(next, pNode, 2) || !hasPerm(next, pNode, 1)) {
            fail(`echo: ${args[redirIdx + 1]}: Permission denied`);
            break;
          }
        }
        next.vfs[target] = {
          kind: 'file',
          owner: existing?.owner ?? next.user,
          group: existing?.group ?? (next.groups[0] ?? next.user),
          mode: existing?.mode ?? '0644',
          content: args[redirIdx] === '>>' && existing?.content ? `${existing.content}\n${text}` : text,
        };
        pushUniqueFlag(next.flags, 'ranCommands', args[redirIdx] === '>>' ? 'echo-append' : 'echo-write');
        mutated = true;
      } else {
        stdout = [args.join(' ')];
      }
      break;
    }

    case 'ip': {
      let ipArgs = [...args];
      let briefMode = false;
      while (ipArgs[0] === '-4' || ipArgs[0] === '-d' || ipArgs[0] === '-br' || ipArgs[0] === '-brief' || ipArgs[0] === '-c') {
        if (ipArgs[0] === '-br' || ipArgs[0] === '-brief') briefMode = true;
        ipArgs = ipArgs.slice(1);
      }
      const sub = ipArgs[0] ?? '';
      const subArgs = ipArgs.slice(1);

      const isAddrObj = sub === 'a' || sub === 'ad' || sub === 'addr' || sub === 'address';
      const isLinkObj = sub === 'l' || sub === 'li' || sub === 'link';
      const isRouteObj = sub === 'r' || sub === 'ro' || sub === 'route';

      const formatIfaceLabel = (i: LinuxInterface) => (i.parent ? `${i.name}@${i.parent}` : i.name);
      const parseCidrArg = (raw: string): LinuxIpv4Addr | null => {
        const parts = raw.split('/');
        if (parts.length !== 2) return null;
        const [address, prefStr] = parts;
        const prefix = Number(prefStr);
        if (Number.isNaN(ipToInt(address)) || !/^\d{1,2}$/.test(prefStr) || prefix < 1 || prefix > 32) return null;
        return { address, prefix };
      };
      const syncConnectedRoutes = (iface: LinuxInterface, removedCidrs: string[], addedCidrs: string[]) => {
        const remaining = new Set(getInterfaceIpv4List(iface).map((a) => connectedDestination(a)));
        for (const oldNet of removedCidrs) {
          if (!remaining.has(oldNet)) {
            next.routes = next.routes.filter(
              (r) => !(r.dev === iface.name && r.scope === 'link' && r.destination === oldNet)
            );
          }
        }
        for (const newNet of addedCidrs) {
          if (!next.routes.some((r) => r.dev === iface.name && r.scope === 'link' && r.destination === newNet)) {
            next.routes.push({ destination: newNet, dev: iface.name, scope: 'link' });
          }
        }
      };

      if (isAddrObj) {
        const action = subArgs[0];
        if (!action || action === 'show' || action === 'list' || action === 'ls') {
          const filterDev =
            action && (subArgs[1] === 'dev' ? subArgs[2] : subArgs[1]);
          const list = filterDev ? next.interfaces.filter((i) => i.name === filterDev) : next.interfaces;
          if (filterDev && !list.length) {
            fail(`Device "${filterDev}" does not exist.`);
            break;
          }
          if (briefMode) {
            stdout = list.map((i) => {
              const oper = isLinuxInterfaceOperUp(i, next.interfaces);
              const ips = getInterfaceIpv4List(i)
                .map((a) => `${a.address}/${a.prefix}`)
                .join(' ');
              return `${formatIfaceLabel(i).padEnd(14)} ${(oper ? 'UP' : 'DOWN').padEnd(8)} ${ips}`;
            });
          } else {
            stdout = list.flatMap((i, idx) => {
              const oper = isLinuxInterfaceOperUp(i, next.interfaces);
              const ips = getInterfaceIpv4List(i);
              return [
                `${idx + 1}: ${formatIfaceLabel(i)}: <${formatLinuxInterfaceFlags(i, next.interfaces)}> mtu ${i.mtu} state ${oper ? 'UP' : 'DOWN'}`,
                `    link/ether ${i.mac} brd ff:ff:ff:ff:ff:ff${i.vlanId !== undefined ? ` vlan protocol 802.1Q id ${i.vlanId}` : ''}`,
                ...ips.map(
                  (a, aIdx) =>
                    `    inet ${a.address}/${a.prefix} scope global${aIdx > 0 ? ' secondary' : ''} ${i.name}`
                ),
              ];
            });
          }
          if (pushUniqueFlag(next.flags, 'ranCommands', 'ip-addr')) mutated = true;
        } else if (action === 'add' || action === 'replace' || action === 'del' || action === 'delete') {
          if (subArgs.length !== 4 || subArgs[2] !== 'dev') {
            fail('Используйте ip addr add|replace|del <IPv4/CIDR> dev <интерфейс>');
            break;
          }
          const parsedCidr = parseCidrArg(subArgs[1]);
          if (!parsedCidr) {
            fail(`Некорректный IPv4/CIDR: ${subArgs[1]}`);
            break;
          }
          const { address, prefix } = parsedCidr;
          const iface = next.interfaces.find((i) => i.name === subArgs[3]);
          if (!iface) {
            fail(`Cannot find device "${subArgs[3]}"`);
            break;
          }
          const currentList = getInterfaceIpv4List(iface);
          const isDel = action === 'del' || action === 'delete';

          if (action === 'add') {
            const exactExists = currentList.some((a) => a.address === address && a.prefix === prefix);
            if (exactExists) {
              fail('RTNETLINK answers: File exists');
              break;
            }
            if (iface.ipv4 && !iface.allowMultipleIpv4) {
              fail('RTNETLINK answers: File exists (симулятор хранит один IPv4 на интерфейс. Используйте replace).');
              break;
            }
            if (!iface.ipv4) {
              iface.ipv4 = { address, prefix };
              syncConnectedRoutes(iface, [], [connectedDestination(iface.ipv4)]);
              stdout = [`Назначен адрес ${address}/${prefix} на ${iface.name}`];
            } else {
              iface.secondaryIpv4 = [...(iface.secondaryIpv4 ?? []), { address, prefix }];
              syncConnectedRoutes(iface, [], [connectedDestination({ address, prefix })]);
              const sameIpOtherMask = currentList.find((a) => a.address === address && a.prefix !== prefix);
              stdout = [
                sameIpOtherMask
                  ? `Назначен вторичный адрес ${address}/${prefix} на ${iface.name} (на интерфейсе всё ещё остаётся прежний префикс ${sameIpOtherMask.address}/${sameIpOtherMask.prefix})`
                  : `Назначен вторичный адрес ${address}/${prefix} на ${iface.name}`,
              ];
            }
          } else if (action === 'replace') {
            const oldNets = currentList.map((a) => connectedDestination(a));
            iface.ipv4 = { address, prefix };
            iface.secondaryIpv4 = [];
            syncConnectedRoutes(iface, oldNets, [connectedDestination(iface.ipv4)]);
            stdout = [`Назначен адрес ${address}/${prefix} на ${iface.name}`];
          } else if (isDel) {
            const matchIdx = currentList.findIndex((a) => a.address === address && a.prefix === prefix);
            if (matchIdx < 0) {
              fail('RTNETLINK answers: Cannot assign requested address');
              break;
            }
            const oldNet = connectedDestination({ address, prefix });
            const remaining = currentList.filter((_, idx) => idx !== matchIdx);
            iface.ipv4 = remaining[0];
            iface.secondaryIpv4 = remaining.slice(1);
            syncConnectedRoutes(iface, [oldNet], []);
            stdout = [`Адрес ${address}/${prefix} удалён с ${iface.name}`];
          }
          next.flags.successfulPings = [];
          mutated = true;
        } else if (action === 'flush') {
          const devName = subArgs[1] === 'dev' ? subArgs[2] : subArgs[1];
          if (!devName) {
            fail('Используйте ip addr flush dev <интерфейс>');
            break;
          }
          const iface = next.interfaces.find((i) => i.name === devName);
          if (!iface) {
            fail(`Cannot find device "${devName}"`);
            break;
          }
          iface.ipv4 = undefined;
          iface.secondaryIpv4 = [];
          next.routes = next.routes.filter((r) => r.dev !== iface.name);
          next.flags.successfulPings = [];
          pushUniqueFlag(next.flags, 'ranCommands', `ip-addr-flush:${iface.name}`);
          mutated = true;
          stdout = [`Все IPv4-адреса и маршруты через ${iface.name} очищены (flush).`];
        } else {
          fail(`Command "${action}" is unknown, try "ip addr help".`);
        }
      } else if (isLinkObj) {
        const action = subArgs[0];
        if (!action || action === 'show' || action === 'list' || action === 'ls') {
          const filterDev = action && (subArgs[1] === 'dev' ? subArgs[2] : subArgs[1]);
          const list = filterDev ? next.interfaces.filter((i) => i.name === filterDev) : next.interfaces;
          if (filterDev && !list.length) {
            fail(`Device "${filterDev}" does not exist.`);
            break;
          }
          if (briefMode) {
            stdout = list.map((i) => {
              const oper = isLinuxInterfaceOperUp(i, next.interfaces);
              return `${formatIfaceLabel(i).padEnd(14)} ${(oper ? 'UP' : 'DOWN').padEnd(8)} ${i.mac}`;
            });
          } else {
            stdout = list.map((i, idx) => {
              const oper = isLinuxInterfaceOperUp(i, next.interfaces);
              const vlanTag = i.vlanId !== undefined ? ` vlan protocol 802.1Q id ${i.vlanId}` : '';
              return `${idx + 1}: ${formatIfaceLabel(i)}: <${formatLinuxInterfaceFlags(i, next.interfaces)}> mtu ${i.mtu} state ${oper ? 'UP' : 'DOWN'} mac ${i.mac}${vlanTag}`;
            });
          }
          if (pushUniqueFlag(next.flags, 'ranCommands', 'ip-link')) mutated = true;
        } else if (action === 'set') {
          const devName = subArgs[1] === 'dev' ? subArgs[2] : subArgs[1];
          const stateArg = subArgs[1] === 'dev' ? subArgs[3] : subArgs[2];
          if (!devName || (stateArg !== 'up' && stateArg !== 'down')) {
            fail('Используйте ip link set [dev] <интерфейс> up|down');
            break;
          }
          const iface = next.interfaces.find((i) => i.name === devName);
          if (!iface) {
            fail(`Cannot find device "${devName}"`);
            break;
          }
          iface.adminUp = stateArg === 'up';
          next.flags.successfulPings = [];
          mutated = true;
          const oper = isLinuxInterfaceOperUp(iface, next.interfaces);
          stdout = [
            iface.adminUp && !oper
              ? `Интерфейс ${iface.name} административно UP, но физический линк отсутствует (NO-CARRIER, state DOWN)`
              : `Интерфейс ${iface.name} переведён в состояние ${oper ? 'UP' : 'DOWN'}`,
          ];
        } else if (action === 'add') {
          let parentName = '';
          let subName = '';
          let linkType = '';
          let vlanIdRaw = '';
          for (let i = 1; i < subArgs.length; i += 1) {
            const tok = subArgs[i];
            if (tok === 'link' && subArgs[i + 1]) {
              parentName = subArgs[++i];
            } else if (tok === 'name' && subArgs[i + 1]) {
              subName = subArgs[++i];
            } else if (tok === 'type' && subArgs[i + 1]) {
              linkType = subArgs[++i];
            } else if (tok === 'id' && subArgs[i + 1]) {
              vlanIdRaw = subArgs[++i];
            }
          }
          if (!parentName || !subName || linkType !== 'vlan' || !vlanIdRaw) {
            fail('Используйте ip link add link <parent> name <subif> type vlan id <1..4094>');
            break;
          }
          const parentIface = next.interfaces.find((i) => i.name === parentName);
          if (!parentIface || parentIface.name === 'lo') {
            fail(`Cannot find device "${parentName}"`);
            break;
          }
          if (!/^[a-zA-Z0-9._-]{1,15}$/.test(subName)) {
            fail(`Error: argument "${subName}" is wrong: invalid interface name`);
            break;
          }
          if (next.interfaces.some((i) => i.name === subName)) {
            fail('RTNETLINK answers: File exists');
            break;
          }
          const vid = Number(vlanIdRaw);
          if (!/^\d+$/.test(vlanIdRaw) || !Number.isInteger(vid) || vid < 1 || vid > 4094) {
            fail(`Error: argument "${vlanIdRaw}" is wrong: vlan id must be 1..4094`);
            break;
          }
          next.interfaces.push({
            name: subName,
            mac: parentIface.mac,
            adminUp: false,
            carrierUp: parentIface.carrierUp,
            parent: parentIface.name,
            vlanId: vid,
            kind: 'vlan',
            allowMultipleIpv4: true,
            mtu: parentIface.mtu,
          });
          next.flags.successfulPings = [];
          pushUniqueFlag(next.flags, 'ranCommands', `ip-link-add-vlan:${subName}:${vid}`);
          mutated = true;
          stdout = [
            `Создан 802.1Q VLAN-сабинтерфейс ${subName}@${parentIface.name} (VLAN ID ${vid}, состояние DOWN).`,
          ];
        } else if (action === 'del' || action === 'delete') {
          const devName = subArgs[1] === 'dev' ? subArgs[2] : subArgs[1];
          if (!devName) {
            fail('Используйте ip link del <интерфейс>');
            break;
          }
          const idx = next.interfaces.findIndex((i) => i.name === devName);
          if (idx < 0) {
            fail(`Cannot find device "${devName}"`);
            break;
          }
          if (next.interfaces[idx].kind !== 'vlan') {
            fail(`RTNETLINK answers: Operation not supported (нельзя удалить физический интерфейс ${devName})`);
            break;
          }
          next.interfaces.splice(idx, 1);
          next.routes = next.routes.filter((r) => r.dev !== devName);
          next.flags.successfulPings = [];
          mutated = true;
          stdout = [`Интерфейс ${devName} удалён.`];
        } else {
          fail(`Command "${action}" is unknown, try "ip link help".`);
        }
      } else if (isRouteObj) {
        const action = subArgs[0];
        if (!action || action === 'show' || action === 'list' || action === 'ls') {
          stdout = next.routes.length
            ? next.routes.map((r) =>
                r.destination === 'default'
                  ? `default via ${r.gateway} dev ${r.dev}`
                  : `${r.destination} dev ${r.dev} proto kernel scope ${r.scope ?? 'link'}`
              )
            : ['(таблица маршрутизации пуста)'];
          if (pushUniqueFlag(next.flags, 'ranCommands', 'ip-route')) mutated = true;
        } else if (action === 'add' || action === 'replace') {
          const hasDevice = subArgs.length === 6 && subArgs[4] === 'dev';
          if (subArgs[1] !== 'default' || subArgs[2] !== 'via' || (subArgs.length !== 4 && !hasDevice)) {
            fail('Используйте ip route add|replace default via <шлюз> [dev <интерфейс>]');
            break;
          }
          const gw = subArgs[3];
          if (Number.isNaN(ipToInt(gw))) {
            fail(`Некорректный IP шлюза: ${gw}`);
            break;
          }
          const matchedGwDev = next.interfaces.find(
            (i) =>
              i.name !== 'lo' &&
              getInterfaceIpv4List(i).some((a) => inSubnet(gw, `${a.address}/${a.prefix}`))
          )?.name;
          const devName = hasDevice ? subArgs[5] : matchedGwDev ?? next.interfaces.find((i) => i.name !== 'lo')?.name;
          if (!devName || !next.interfaces.some((i) => i.name === devName)) {
            fail(`Cannot find device "${devName ?? ''}"`);
            break;
          }
          if (action === 'add' && next.routes.some((r) => r.destination === 'default')) {
            fail('RTNETLINK answers: File exists');
            break;
          }
          if (action === 'replace') next.routes = next.routes.filter((r) => r.destination !== 'default');
          next.routes.unshift({ destination: 'default', gateway: gw, dev: devName });
          next.flags.successfulPings = [];
          mutated = true;
          stdout = [`Настроен маршрут по умолчанию: default via ${gw} dev ${devName}`];
        } else if ((action === 'del' || action === 'delete') && subArgs[1] === 'default') {
          next.routes = next.routes.filter((r) => r.destination !== 'default');
          next.flags.successfulPings = [];
          mutated = true;
          stdout = ['Маршрут по умолчанию удалён'];
        } else if (action === 'get') {
          const dst = subArgs[1];
          if (!dst || Number.isNaN(ipToInt(dst))) {
            fail(`Error: inet prefix is expected rather than "${dst ?? ''}".`);
            break;
          }
          let bestDirect: { route: LinuxRoute; prefix: number; srcIp: string } | null = null;
          for (const r of next.routes) {
            if (r.destination === 'default') continue;
            const iface = next.interfaces.find((i) => i.name === r.dev);
            if (!iface || !isLinuxInterfaceOperUp(iface, next.interfaces)) continue;
            const ips = getInterfaceIpv4List(iface);
            if (!ips.length) continue;
            if (!inSubnet(dst, r.destination)) continue;
            const pref = Number(r.destination.split('/')[1]);
            const matchingSrc =
              ips.find((a) => inSubnet(dst, `${a.address}/${a.prefix}`))?.address ?? ips[0].address;
            if (!bestDirect || pref > bestDirect.prefix) {
              bestDirect = { route: r, prefix: pref, srcIp: matchingSrc };
            }
          }
          if (bestDirect) {
            stdout = [`${dst} dev ${bestDirect.route.dev} src ${bestDirect.srcIp} uid 0`];
            if (pushUniqueFlag(next.flags, 'ranCommands', 'ip-route-get')) mutated = true;
            if (pushUniqueFlag(next.flags, 'ranCommands', `ip-route-get:${dst}`)) mutated = true;
            if (pushUniqueFlag(next.flags, 'ranCommands', `ip-route-get-direct:${dst}`)) mutated = true;
          } else {
            const def = next.routes.find((r) => r.destination === 'default');
            const defIface = def ? next.interfaces.find((i) => i.name === def.dev) : undefined;
            const defIps = defIface ? getInterfaceIpv4List(defIface) : [];
            if (def && defIface && isLinuxInterfaceOperUp(defIface, next.interfaces) && defIps.length) {
              stdout = [`${dst} via ${def.gateway} dev ${def.dev} src ${defIps[0].address} uid 0`];
              if (pushUniqueFlag(next.flags, 'ranCommands', 'ip-route-get')) mutated = true;
              if (pushUniqueFlag(next.flags, 'ranCommands', `ip-route-get:${dst}`)) mutated = true;
            } else {
              fail('RTNETLINK answers: Network is unreachable', 2);
            }
          }
        } else {
          fail(`Command "${action}" is unknown, try "ip route help".`);
        }
      } else {
        fail(
          sub
            ? `Object "${sub}" is unknown, try "ip help".`
            : 'ip: используйте ip a|addr | ip l|link | ip r|route'
        );
      }
      break;
    }

    case 'ping': {
      const parsedPing = parsePingArgs(args);
      if (parsedPing.error) {
        fail(parsedPing.error);
        break;
      }
      if (!parsedPing.target) {
        fail('ping: укажите целевой IP-адрес (например: ping -c 3 192.168.10.14)');
        break;
      }
      const targetIp = resolveEtcHostsTarget(next, parsedPing.target);
      const count = parsedPing.count;
      pingTarget = targetIp;

      const buildReplies = (ip: string, baseMs: number) =>
        Array.from({ length: count }, (_, idx) => {
          const rtt = Math.max(0.03, baseMs + ((idx % 3) - 1) * 0.06).toFixed(2);
          return `64 bytes from ${ip}: icmp_seq=${idx + 1} ttl=64 time=${rtt} ms`;
        });

      if (targetIp === '127.0.0.1' || targetIp === 'localhost') {
        pingOk = true;
        stdout = [
          `PING 127.0.0.1 (127.0.0.1) 56(84) bytes of data.`,
          ...buildReplies('127.0.0.1', 0.04),
          `--- 127.0.0.1 ping statistics ---`,
          `${count} packets transmitted, ${count} received, 0% packet loss`,
        ];
        break;
      }

      if (Number.isNaN(ipToInt(targetIp))) {
        pingOk = false;
        fail(`ping: ${parsedPing.target}: Temporary failure in name resolution (укажите IPv4 или имя из /etc/hosts)`);
        break;
      }

      // Select egress NIC via -I, then LPM across UP interfaces, then default route dev, then matching DOWN iface, then first non-lo
      let primaryNic: LinuxInterface | undefined;
      if (parsedPing.sourceIface) {
        primaryNic = next.interfaces.find((i) => i.name === parsedPing.sourceIface);
      } else {
        let bestUpMatch: { iface: LinuxInterface; prefix: number } | null = null;
        for (const iface of next.interfaces) {
          if (iface.name === 'lo' || !isLinuxInterfaceOperUp(iface, next.interfaces)) continue;
          for (const addr of getInterfaceIpv4List(iface)) {
            if (inSubnet(targetIp, `${addr.address}/${addr.prefix}`)) {
              if (!bestUpMatch || addr.prefix > bestUpMatch.prefix) {
                bestUpMatch = { iface, prefix: addr.prefix };
              }
            }
          }
        }
        if (bestUpMatch) {
          primaryNic = bestUpMatch.iface;
        } else {
          const def = next.routes.find((r) => r.destination === 'default');
          const defIface = def ? next.interfaces.find((i) => i.name === def.dev) : undefined;
          if (defIface && defIface.name !== 'lo' && isLinuxInterfaceOperUp(defIface, next.interfaces) && getInterfaceIpv4List(defIface).length) {
            primaryNic = defIface;
          } else {
            const downMatch = next.interfaces.find(
              (iface) =>
                iface.name !== 'lo' &&
                getInterfaceIpv4List(iface).some((a) => inSubnet(targetIp, `${a.address}/${a.prefix}`))
            );
            primaryNic = downMatch ?? next.interfaces.find((i) => i.name !== 'lo');
          }
        }
      }

      if (!primaryNic) {
        pingOk = false;
        fail(`ping: unknown interface ${parsedPing.sourceIface ?? 'eth0'}`);
        break;
      }
      if (!primaryNic.adminUp) {
        pingOk = false;
        fail(`ping: connect: Network is unreachable (интерфейс ${primaryNic.name} DOWN)`);
        break;
      }
      if (!isLinuxInterfaceOperUp(primaryNic, next.interfaces)) {
        pingOk = false;
        fail(`ping: connect: Network is unreachable (интерфейс ${primaryNic.name} NO-CARRIER / state DOWN — проверьте физический линк или порт коммутатора)`);
        break;
      }
      const nicAddrs = getInterfaceIpv4List(primaryNic);
      if (nicAddrs.length === 0) {
        pingOk = false;
        fail(`ping: connect: Network is unreachable (интерфейс ${primaryNic.name} без IP)`);
        break;
      }

      const primaryAddr = nicAddrs[0];
      const localCidr = `${primaryAddr.address}/${primaryAddr.prefix}`;
      const peer = options?.peerTargets?.[targetIp];

      if (options?.externalPing) {
        if (peer) {
          const sameL3 = nicAddrs.some(
            (a) =>
              inSubnet(targetIp, `${a.address}/${a.prefix}`) &&
              inSubnet(a.address, peer.subnet) &&
              a.address !== targetIp
          );
          if (!sameL3) {
            pingOk = false;
            fail(
              `PING ${targetIp} (${targetIp}) 56(84) bytes of data.\n--- ${targetIp} ping statistics ---\n${count} packets transmitted, 0 received, 100% packet loss — L3-подсеть ${localCidr} не совпадает с сегментом ${peer.label} (${peer.subnet})`
            );
            break;
          }
        }
        const res = options.externalPing(targetIp);
        pingOk = res.ok;
        if (res.ok) {
          stdout = [
            `PING ${targetIp} (${targetIp}) from ${primaryAddr.address}: 56 data bytes`,
            ...buildReplies(targetIp, 1.15),
            `--- ${targetIp} ping statistics ---`,
            `${count} packets transmitted, ${count} received, 0% packet loss · ${res.detail}`,
          ];
          if (!next.flags.successfulPings.includes(targetIp)) {
            next.flags.successfulPings.push(targetIp);
            mutated = true;
          }
        } else {
          fail(
            `PING ${targetIp} (${targetIp}) 56(84) bytes of data.\n--- ${targetIp} ping statistics ---\n${count} packets transmitted, 0 received, 100% packet loss — ${res.detail}`
          );
        }
        break;
      }

      if (peer) {
        // 802.1Q VLAN tag verification when peer resides in a tagged VLAN
        if (peer.vlanId !== undefined && primaryNic.vlanId !== peer.vlanId) {
          pingOk = false;
          fail(
            primaryNic.vlanId === undefined
              ? `PING ${targetIp} (${targetIp}) 56(84) bytes of data.\n--- ${targetIp} ping statistics ---\n${count} packets transmitted, 0 received, 100% packet loss — интерфейс ${primaryNic.name} отправляет нетегированный трафик (untagged), а шлюз ${targetIp} ожидает 802.1Q VLAN ${peer.vlanId}`
              : `PING ${targetIp} (${targetIp}) 56(84) bytes of data.\n--- ${targetIp} ping statistics ---\n${count} packets transmitted, 0 received, 100% packet loss — несовпадение VLAN ID: ${primaryNic.name} использует VLAN ${primaryNic.vlanId}, а шлюз ${targetIp} в VLAN ${peer.vlanId}`
          );
          break;
        }

        const matchingDirectAddr = nicAddrs.find(
          (a) =>
            inSubnet(targetIp, `${a.address}/${a.prefix}`) &&
            inSubnet(a.address, peer.subnet) &&
            a.address !== targetIp
        );
        const defaultRoute = next.routes.find((r) => r.destination === 'default');
        const gwIp = defaultRoute?.gateway;
        const routeIface = defaultRoute ? next.interfaces.find((i) => i.name === defaultRoute.dev) : undefined;
        const routeDevValid =
          Boolean(routeIface) &&
          routeIface!.name !== 'lo' &&
          routeIface!.name === primaryNic.name &&
          isLinuxInterfaceOperUp(routeIface!, next.interfaces) &&
          getInterfaceIpv4List(routeIface!).length > 0;
        const gwInLocalSubnet = Boolean(gwIp) && nicAddrs.some((a) => inSubnet(gwIp!, `${a.address}/${a.prefix}`));
        const gwOk = !peer.requiresGateway || (Boolean(gwIp) && routeDevValid && gwIp === peer.gatewayIp && gwInLocalSubnet);

        if (peer.requiresGateway) {
          if (gwOk && nicAddrs.some((a) => inSubnet(a.address, peer.subnet))) {
            pingOk = true;
          } else {
            pingOk = false;
            fail(
              !defaultRoute
                ? `ping: connect: Network is unreachable (нет default route для ${targetIp})`
                : !routeDevValid
                ? `ping: маршрут по умолчанию указывает на неверный интерфейс dev ${defaultRoute.dev} (ожидается ${primaryNic.name})`
                : !gwInLocalSubnet
                ? `ping: шлюз ${defaultRoute.gateway} недостижим из локальной подсети ${localCidr} — проверьте маску!`
                : `ping: ${targetIp} недоступен через шлюз ${defaultRoute.gateway} (ожидался ${peer.gatewayIp})`
            );
          }
        } else if (matchingDirectAddr) {
          pingOk = true;
        } else {
          pingOk = false;
          fail(
            `PING ${targetIp} (${targetIp}) 56(84) bytes of data.\n--- ${targetIp} ping statistics ---\n${count} packets transmitted, 0 received, 100% packet loss — ${targetIp} вне локальной подсети ${localCidr} (несовпадение маски/префикса)`
          );
        }

        if (pingOk) {
          stdout = [
            `PING ${targetIp} (${targetIp}) 56(84) bytes of data.`,
            ...buildReplies(targetIp, 0.82),
            `--- ${targetIp} ping statistics ---`,
            `${count} packets transmitted, ${count} received, 0% packet loss (модель сетевого стека)`,
          ];
          if (!next.flags.successfulPings.includes(targetIp)) {
            next.flags.successfulPings.push(targetIp);
            mutated = true;
          }
        }
      } else {
        pingOk = false;
        fail(
          `PING ${targetIp} (${targetIp}) 56(84) bytes of data.\n--- ${targetIp} ping statistics ---\n${count} packets transmitted, 0 received, 100% packet loss — Destination Host Unreachable`
        );
      }
      break;
    }

    case 'ufw': {
      if (!next.firewall) {
        next.firewall = {
          active: false,
          defaultIncoming: 'deny',
          defaultOutgoing: 'allow',
          rules: [],
        };
      }
      const fw = next.firewall;

      const isSshPermitted = (stateFw: LinuxUfwState): boolean => {
        if (!stateFw.sshSession) return true;
        const { adminIp, adminSubnet, port, proto } = stateFw.sshSession;
        for (const r of stateFw.rules) {
          if (r.direction !== 'IN') continue;
          if (r.port !== port) continue;
          if (r.proto !== 'any' && r.proto !== proto) continue;
          const fromMatches =
            r.from === 'Anywhere' ||
            r.from === adminIp ||
            r.from === adminSubnet ||
            (r.from.includes('/') && inSubnet(adminIp, r.from));
          if (fromMatches) {
            return r.action === 'ALLOW';
          }
        }
        return stateFw.defaultIncoming === 'allow';
      };

      const checkLockout = (): boolean => {
        if (fw.active && !isSshPermitted(fw)) {
          fw.lockedOut = true;
          return true;
        }
        return false;
      };

      const parsePortSpec = (raw: string): { port: number; proto?: 'tcp' | 'udp' } | null => {
        const clean = raw.toLowerCase();
        if (clean === 'ssh') return { port: 22, proto: 'tcp' };
        if (clean === 'http') return { port: 80, proto: 'tcp' };
        if (clean === 'https') return { port: 443, proto: 'tcp' };
        const m = clean.match(/^(\d+)(?:\/(tcp|udp))?$/);
        if (!m) return null;
        const port = Number(m[1]);
        if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
        return { port, proto: m[2] as 'tcp' | 'udp' | undefined };
      };

      const parseFromSpec = (raw: string): string | null => {
        if (raw.toLowerCase() === 'any' || raw.toLowerCase() === 'anywhere') return 'Anywhere';
        if (raw.includes('/')) {
          const [ip, prefStr] = raw.split('/');
          const pref = Number(prefStr);
          if (Number.isNaN(ipToInt(ip)) || !/^\d{1,2}$/.test(prefStr) || pref < 0 || pref > 32) return null;
          return `${ip}/${pref}`;
        }
        if (Number.isNaN(ipToInt(raw))) return null;
        return raw;
      };

      const parseRuleArgs = (
        action: 'ALLOW' | 'DENY',
        rArgs: string[]
      ): { rule?: LinuxUfwRule; error?: string } => {
        let rest = [...rArgs];
        let direction: 'IN' | 'OUT' = 'IN';
        if (rest[0] === 'in' || rest[0] === 'out') {
          direction = rest[0] === 'out' ? 'OUT' : 'IN';
          rest = rest.slice(1);
        }
        if (rest.length === 0) {
          return { error: `ERROR: Invalid syntax for ufw ${action.toLowerCase()}` };
        }
        // Simple form: `ufw allow 443/tcp` or `ufw allow 22` or `ufw allow https`
        if (rest.length === 1) {
          const ps = parsePortSpec(rest[0]);
          if (!ps) return { error: `ERROR: Bad port '${rest[0]}'` };
          return {
            rule: {
              action,
              direction,
              port: ps.port,
              proto: ps.proto ?? 'any',
              from: 'Anywhere',
            },
          };
        }
        // Extended form: `ufw allow from <src> [proto tcp|udp] to any port <port> [proto tcp|udp]`
        let from = 'Anywhere';
        let port: number | undefined;
        let proto: 'tcp' | 'udp' | 'any' = 'any';
        for (let i = 0; i < rest.length; i += 1) {
          const tok = rest[i].toLowerCase();
          if (tok === 'from' && rest[i + 1]) {
            const parsedFrom = parseFromSpec(rest[++i]);
            if (!parsedFrom) return { error: `ERROR: Bad source address '${rest[i]}'` };
            from = parsedFrom;
          } else if (tok === 'to' && rest[i + 1]) {
            i += 1; // accept 'any' or destination IP
          } else if (tok === 'port' && rest[i + 1]) {
            const ps = parsePortSpec(rest[++i]);
            if (!ps) return { error: `ERROR: Bad port '${rest[i]}'` };
            port = ps.port;
            if (ps.proto) proto = ps.proto;
          } else if (tok === 'proto' && rest[i + 1]) {
            const pr = rest[++i].toLowerCase();
            if (pr !== 'tcp' && pr !== 'udp') return { error: `ERROR: Unsupported protocol '${pr}'` };
            proto = pr;
          } else {
            return { error: `ERROR: Invalid syntax near '${rest[i]}'` };
          }
        }
        if (port === undefined) {
          return { error: 'ERROR: Missing port specification (e.g. port 22 proto tcp)' };
        }
        return { rule: { action, direction, port, proto, from } };
      };

      const formatRuleTarget = (r: LinuxUfwRule) =>
        r.proto === 'any' ? String(r.port) : `${r.port}/${r.proto}`;

      let ufwArgs = [...args];
      if (ufwArgs[0] === '--force') ufwArgs = ufwArgs.slice(1);
      const ufwCmd = (ufwArgs[0] ?? '').toLowerCase();

      if (ufwCmd === 'status') {
        const mode = (ufwArgs[1] ?? '').toLowerCase();
        if (mode && mode !== 'verbose' && mode !== 'numbered') {
          fail(`ERROR: Invalid syntax — unknown status option '${ufwArgs[1]}'`);
          break;
        }
        if (pushUniqueFlag(next.flags, 'ranCommands', 'ufw-status')) mutated = true;
        if (mode === 'verbose' || mode === 'numbered') {
          if (pushUniqueFlag(next.flags, 'ranCommands', 'ufw-status-detail')) mutated = true;
        }
        if (!fw.active) {
          stdout = ['Status: inactive'];
        } else {
          if (pushUniqueFlag(next.flags, 'ranCommands', 'ufw-status-active')) mutated = true;
          if (mode === 'verbose' || mode === 'numbered') {
            if (pushUniqueFlag(next.flags, 'ranCommands', 'ufw-status-active-detail')) mutated = true;
          }
          const lines: string[] = ['Status: active'];
          if (mode === 'verbose') {
            lines.push('Logging: on (low)');
            lines.push(
              `Default: ${fw.defaultIncoming} (incoming), ${fw.defaultOutgoing} (outgoing), disabled (routed)`
            );
            lines.push('');
          }
          if (fw.rules.length > 0) {
            if (mode === 'numbered') {
              lines.push('     To                         Action      From');
              lines.push('     --                         ------      ----');
              fw.rules.forEach((r, idx) => {
                lines.push(
                  `[${String(idx + 1).padStart(2)}] ${formatRuleTarget(r).padEnd(26)} ${(r.action + ' ' + r.direction).padEnd(11)} ${r.from}`
                );
              });
            } else {
              lines.push('To                         Action      From');
              lines.push('--                         ------      ----');
              fw.rules.forEach((r) => {
                lines.push(
                  `${formatRuleTarget(r).padEnd(26)} ${(r.action + ' ' + r.direction).padEnd(11)} ${r.from}`
                );
              });
            }
          }
          stdout = lines;
        }
      } else if (ufwCmd === 'default') {
        const policy = (ufwArgs[1] ?? '').toLowerCase();
        const dir = (ufwArgs[2] ?? '').toLowerCase();
        if (policy !== 'allow' && policy !== 'deny' && policy !== 'reject') {
          fail(`ERROR: Invalid default policy '${ufwArgs[1] ?? ''}' (expected allow|deny|reject)`);
          break;
        }
        if (dir === 'incoming' || dir === 'in') {
          fw.defaultIncoming = policy;
          pushUniqueFlag(next.flags, 'ranCommands', `ufw-default-in:${policy}`);
          mutated = true;
          if (checkLockout()) {
            fail(
              `Default incoming policy changed to '${policy}'\nSSH session dropped: incoming port 22 blocked by default policy`
            );
          } else {
            stdout = [`Default incoming policy changed to '${policy}'`];
          }
        } else if (dir === 'outgoing' || dir === 'out') {
          fw.defaultOutgoing = policy;
          pushUniqueFlag(next.flags, 'ranCommands', `ufw-default-out:${policy}`);
          mutated = true;
          stdout = [`Default outgoing policy changed to '${policy}'`];
        } else {
          fail(`ERROR: Invalid direction '${ufwArgs[2] ?? ''}' (expected incoming|outgoing)`);
        }
      } else if (ufwCmd === 'allow' || ufwCmd === 'deny') {
        const parsed = parseRuleArgs(ufwCmd === 'allow' ? 'ALLOW' : 'DENY', ufwArgs.slice(1));
        if (parsed.error || !parsed.rule) {
          fail(parsed.error ?? 'ERROR: Invalid ufw rule syntax');
          break;
        }
        const rule = parsed.rule;
        const dup = fw.rules.some(
          (r) =>
            r.action === rule.action &&
            r.direction === rule.direction &&
            r.port === rule.port &&
            r.proto === rule.proto &&
            r.from === rule.from
        );
        if (dup) {
          stdout = ['Skipping adding existing rule'];
        } else {
          fw.rules.push(rule);
          pushUniqueFlag(next.flags, 'ranCommands', `ufw-${ufwCmd}`);
          mutated = true;
          if (checkLockout()) {
            fail('Rule added\nSSH session dropped: incoming port 22 blocked by default policy');
          } else {
            stdout = [
              rule.action === 'ALLOW' && rule.port === 22 && rule.from === 'Anywhere'
                ? 'Rule added (внимание: порт 22/tcp открыт для Anywhere — доступен снаружи)'
                : 'Rule added',
            ];
          }
        }
      } else if (ufwCmd === 'delete') {
        const target = ufwArgs[1];
        if (!target) {
          fail('ERROR: Specify rule number or rule to delete (e.g. ufw delete 1 or ufw delete allow 22/tcp)');
          break;
        }
        if (/^\d+$/.test(target)) {
          const idx = Number(target) - 1;
          if (idx < 0 || idx >= fw.rules.length) {
            fail(`ERROR: Could not delete non-existent rule #${target}`);
            break;
          }
          fw.rules.splice(idx, 1);
          mutated = true;
          if (checkLockout()) {
            fail('Rule deleted\nSSH session dropped: incoming port 22 blocked by default policy');
          } else {
            stdout = ['Rule deleted'];
          }
        } else if (target.toLowerCase() === 'allow' || target.toLowerCase() === 'deny') {
          const parsed = parseRuleArgs(target.toLowerCase() === 'allow' ? 'ALLOW' : 'DENY', ufwArgs.slice(2));
          if (parsed.error || !parsed.rule) {
            fail(parsed.error ?? 'ERROR: Invalid delete syntax');
            break;
          }
          const rule = parsed.rule;
          const idx = fw.rules.findIndex(
            (r) =>
              r.action === rule.action &&
              r.direction === rule.direction &&
              r.port === rule.port &&
              r.proto === rule.proto &&
              r.from === rule.from
          );
          if (idx < 0) {
            fail('Could not delete non-existent rule');
            break;
          }
          fw.rules.splice(idx, 1);
          mutated = true;
          if (checkLockout()) {
            fail('Rule deleted\nSSH session dropped: incoming port 22 blocked by default policy');
          } else {
            stdout = ['Rule deleted'];
          }
        } else {
          fail(`ERROR: Invalid delete target '${target}'`);
        }
      } else if (ufwCmd === 'enable') {
        fw.active = true;
        pushUniqueFlag(next.flags, 'ranCommands', 'ufw-enable');
        mutated = true;
        if (checkLockout()) {
          fail(
            'Command may disrupt existing ssh connections. Proceeding with operation...\nFirewall is active and enabled on system startup\nSSH session dropped: incoming port 22 blocked by default policy'
          );
        } else {
          stdout = ['Firewall is active and enabled on system startup'];
        }
      } else if (ufwCmd === 'disable') {
        fw.active = false;
        mutated = true;
        stdout = ['Firewall stopped and disabled on system startup'];
      } else if (ufwCmd === 'reset') {
        fw.active = false;
        fw.defaultIncoming = 'deny';
        fw.defaultOutgoing = 'allow';
        fw.rules = [];
        mutated = true;
        stdout = ['Resetting all rules to installed defaults. Firewall is inactive.'];
      } else {
        fail(
          ufwCmd
            ? `ERROR: Invalid syntax — unknown ufw command '${ufwArgs[0]}' (try: ufw status | default | allow | deny | delete | enable | disable | reset)`
            : 'Usage: ufw status [verbose|numbered] | default <allow|deny> <incoming|outgoing> | allow|deny <rule> | enable | disable'
        );
      }
      break;
    }

    case 'ss': {
      const listening = next.services.filter((s) => s.status === 'active' && s.port);
      stdout = [
        'Netid  State   Recv-Q Send-Q  Local Address:Port   Peer Address:Port  Process',
        ...listening.map(
          (s) =>
            `${(s.proto ?? 'tcp').padEnd(6)} LISTEN  0      128     0.0.0.0:${String(s.port).padEnd(12)} 0.0.0.0:*          users:(("${s.name}"))`
        ),
      ];
      if (!listening.length) stdout.push('(нет активных прослушивающих сокетов)');
      if (pushUniqueFlag(next.flags, 'ranCommands', 'ss')) mutated = true;
      for (const s of listening) {
        if (s.port && pushUniqueFlag(next.flags, 'observedListeningSockets', `${s.name}:${s.port}`)) {
          mutated = true;
        }
      }
      break;
    }

    case 'ps': {
      stdout = [
        'USER       PID %CPU %MEM STAT COMMAND',
        'root         1  0.0  0.2 Ss   /sbin/init',
        ...next.services
          .filter((s) => s.status === 'active')
          .map((s, i) => `netops    ${1040 + i * 17}  0.1  0.6 Ssl  /usr/bin/${s.name}`),
      ];
      if (pushUniqueFlag(next.flags, 'ranCommands', 'ps')) mutated = true;
      break;
    }

    case 'systemctl': {
      const action = args[0];
      const svcName = args[1]?.replace(/\.service$/, '');
      if (!action) {
        stdout = next.services.map((s) => `${s.name.padEnd(18)} ${s.status.padEnd(10)} ${s.description}`);
        break;
      }
      const svc = next.services.find((s) => s.name === svcName);
      if (!svc) {
        fail(`Unit ${svcName ?? '(empty)'}.service could not be found.`);
        break;
      }
      if (action === 'status') {
        stdout = [
          `● ${svc.name}.service - ${svc.description}`,
          `   Active: ${svc.status === 'active' ? 'active (running)' : svc.status === 'failed' ? 'failed (Result: exit-code)' : 'inactive (dead)'}`,
          ...(svc.port ? [`   Socket: ${svc.proto ?? 'tcp'}:${svc.port}`] : []),
          ...(svc.status !== 'active' && svc.errorHint ? [`   Hint: ${svc.errorHint}`] : []),
        ];
        if (pushUniqueFlag(next.flags, 'ranCommands', 'systemctl-status')) mutated = true;
        if (pushUniqueFlag(next.flags, 'ranCommands', `systemctl-status:${svc.name}`)) mutated = true;
      } else if (action === 'start' || action === 'restart') {
        if (svc.requiredDir) {
          const dirNode = next.vfs[svc.requiredDir];
          if (!dirNode || dirNode.kind !== 'dir') {
            svc.status = 'failed';
            fail(
              `Job for ${svc.name}.service failed: отсутствует рабочий каталог ${svc.requiredDir} (проверьте логи сервиса).`
            );
            break;
          }
        }
        if (svc.configPath && (svc.requiredConfigMode || svc.requiredConfigOwner || svc.requiredConfigGroup)) {
          const cfg = next.vfs[svc.configPath];
          if (svc.requiredConfigMode && (!cfg || cfg.mode !== svc.requiredConfigMode)) {
            svc.status = 'failed';
            fail(
              `Job for ${svc.name}.service failed: небезопасные или неверные права на ${svc.configPath} (сейчас ${cfg?.mode ?? 'нет'}, требуется ${svc.requiredConfigMode}).`
            );
            break;
          }
          if (
            (svc.requiredConfigOwner && cfg?.owner !== svc.requiredConfigOwner) ||
            (svc.requiredConfigGroup && cfg?.group !== svc.requiredConfigGroup)
          ) {
            svc.status = 'failed';
            fail(
              `Job for ${svc.name}.service failed: неверный владелец ${svc.configPath} (сейчас ${cfg?.owner ?? 'нет'}:${cfg?.group ?? 'нет'}, требуется ${svc.requiredConfigOwner ?? '*'}:${svc.requiredConfigGroup ?? '*'}).`
            );
            break;
          }
        }
        svc.status = 'active';
        pushUniqueFlag(next.flags, 'ranCommands', `systemctl-start:${svc.name}`);
        if (action === 'restart') {
          pushUniqueFlag(next.flags, 'ranCommands', `systemctl-restart:${svc.name}`);
        }
        mutated = true;
        stdout = [`Сервис ${svc.name}.service успешно запущен (${svc.port ? `слушает :${svc.port}` : 'active'}).`];
      } else if (action === 'stop') {
        svc.status = 'inactive';
        if (svc.port && next.flags.observedListeningSockets) {
          next.flags.observedListeningSockets = next.flags.observedListeningSockets.filter(
            (x) => x !== `${svc.name}:${svc.port}`
          );
        }
        mutated = true;
        stdout = [`Сервис ${svc.name}.service остановлен.`];
      } else {
        fail(`systemctl: неизвестное действие '${action}' (доступно: status, start, restart, stop)`);
      }
      break;
    }

    default:
      fail(`${cmd}: command not found (введите help для списка команд)`);
  }

  // Apply simple pipe filters (`| grep [-incv] <text>`, `| head [-n N]`, `| tail [-n N]`)
  if (pipeParts.length > 1 && exitCode === 0) {
    for (let i = 1; i < pipeParts.length; i += 1) {
      const pTokens =
        pipeParts[i].match(/"[^"]*"|'[^']*'|\S+/g)?.map((t) => t.replace(/^['"]|['"]$/g, '')) ?? [];
      if (pTokens[0] === 'grep') {
        const parsed = parseGrepArgs(pTokens.slice(1));
        if (parsed.error) {
          fail(`grep: ${parsed.error}`, 2);
          break;
        }
        const rawPattern = parsed.positional[0];
        if (!rawPattern) {
          fail('grep: укажите шаблон поиска', 2);
          break;
        }
        const needle = parsed.ignoreCase ? rawPattern.toLowerCase() : rawPattern;
        const matched: string[] = [];
        stdout.forEach((line, idx) => {
          const hay = parsed.ignoreCase ? line.toLowerCase() : line;
          const hit = hay.includes(needle);
          if (parsed.invert ? !hit : hit) {
            matched.push(parsed.showLineNum ? `${idx + 1}:${line}` : line);
          }
        });
        if (!matched.length) {
          exitCode = 1;
          stdout = parsed.countOnly ? ['0'] : [];
        } else {
          stdout = parsed.countOnly ? [String(matched.length)] : matched;
          if (pushUniqueFlag(next.flags, 'ranCommands', 'grep')) mutated = true;
          if (
            recordGrepMatch(next.flags, {
              file: pipedSourceFile,
              pattern: rawPattern,
              invert: parsed.invert,
              matchCount: matched.length,
            })
          ) {
            mutated = true;
          }
          if (!parsed.invert && pushUniqueFlag(next.flags, 'matchedGreps', rawPattern.toLowerCase())) {
            mutated = true;
          }
        }
      } else if (pTokens[0] === 'head') {
        const parsed = parseHeadTailArgs(pTokens.slice(1), 10);
        if (parsed.error) {
          fail(`head: ${parsed.error}`);
          break;
        }
        stdout = parsed.count === 0 ? [] : stdout.slice(0, parsed.count);
      } else if (pTokens[0] === 'tail') {
        const parsed = parseHeadTailArgs(pTokens.slice(1), 10);
        if (parsed.error) {
          fail(`tail: ${parsed.error}`);
          break;
        }
        stdout = parsed.count === 0 ? [] : stdout.slice(-parsed.count);
      }
    }
  }

  return {
    nextState: next,
    result: { stdout, stderr, exitCode, mutated, pingTarget, pingOk },
  };
}

const NODE_PASSPORT_CONTENT = 'HOSTNAME=training-node\nASSET_ID=NETOPS-042\nROLE=Учебный сервер';

const APP_INCIDENT_LOG_CONTENT = [
  '2026-04-01 09:10:02 INFO  netops-agent boot completed',
  '2026-04-01 09:11:15 INFO  polling switch SW-EDGE-01 (10.20.0.2)',
  '2026-04-01 09:12:40 WARN  high latency detected on uplink eth0 (148ms)',
  '2026-04-01 09:14:22 ERROR uplink eth0 timeout to gateway 10.20.0.1',
  '2026-04-01 09:14:28 WARN  retrying telemetry batch #412',
  '2026-04-01 09:14:35 ERROR retry limit exceeded for collector 10.99.0.5',
  '2026-04-01 09:15:00 INFO  fallback buffer saved locally',
].join('\n');

export const LINUX_SCENARIO_CATALOG: readonly LinuxScenarioSpec[] = [
  // =========================================================================
  // Трек 0 · Первые шаги (с нуля): 0.1–0.5
  // =========================================================================
  {
    id: 'linux-intro-whoami-pwd',
    revision: 1,
    code: '0.1',
    trackId: 'track-0-first-steps',
    title: '0.1 · Где я и кто я',
    subtitle: 'Трек 0 · whoami · hostname · pwd · ls',
    difficulty: 1,
    description:
      'Проверьте контекст сеанса на новом Linux-сервере: текущего пользователя (whoami), имя хоста (hostname), рабочий каталог (pwd) и список файлов (ls).',
    hint: 'Выполните по очереди: whoami → hostname → pwd → ls',
    suggestedCommands: ['whoami', 'hostname', 'pwd', 'ls', 'ls -la'],
    initialState: () => ({
      hostname: 'starter-01',
      user: 'student',
      groups: ['student'],
      cwd: '/home/student',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home/student': { kind: 'dir', owner: 'student', group: 'student', mode: '0750' },
        '/home/student/welcome.txt': {
          kind: 'file',
          owner: 'student',
          group: 'student',
          mode: '0644',
          content: 'Добро пожаловать на starter-01!\nНачните с whoami, hostname, pwd и ls.',
        },
        '/home/student/notes': { kind: 'dir', owner: 'student', group: 'student', mode: '0755' },
        '/home/student/notes/cheatsheet.txt': {
          kind: 'file',
          owner: 'student',
          group: 'student',
          mode: '0644',
          content: 'whoami — текущий пользователь\nhostname — имя узла\npwd — текущий каталог\nls — список файлов',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
      ],
      routes: [],
      services: [],
      logs: [],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'intro-whoami',
        label: 'Проверено имя текущего пользователя (whoami)',
        check: (s) => (s.flags.ranCommands ?? []).includes('whoami'),
      },
      {
        id: 'intro-hostname',
        label: 'Проверено имя хоста (hostname)',
        check: (s) => (s.flags.ranCommands ?? []).includes('hostname'),
      },
      {
        id: 'intro-pwd',
        label: 'Определён текущий рабочий каталог (pwd)',
        check: (s) => (s.flags.ranCommands ?? []).includes('pwd'),
      },
      {
        id: 'intro-ls',
        label: 'Просмотрен список файлов в каталоге (ls)',
        check: (s) => (s.flags.ranCommands ?? []).includes('ls'),
      },
    ],
  },
  {
    id: 'linux-intro-cd-hidden',
    revision: 1,
    code: '0.2',
    trackId: 'track-0-first-steps',
    title: '0.2 · Переход по каталогам и скрытые файлы',
    subtitle: 'Трек 0 · cd · cd .. · ls -la · cat',
    difficulty: 1,
    description:
      'Перейдите в каталог workspace (cd), раскройте скрытые файлы (ls -la), прочитайте .env.hint через cat и вернитесь на уровень выше (cd ..).',
    hint: 'Выполните: cd workspace → ls -la → cat .env.hint → cd .. (работает и абсолютный путь: cd /home/student/workspace)',
    suggestedCommands: ['ls', 'cd workspace', 'ls -la', 'cat .env.hint', 'cd ..', 'pwd'],
    initialState: () => ({
      hostname: 'starter-02',
      user: 'student',
      groups: ['student'],
      cwd: '/home/student',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home/student': { kind: 'dir', owner: 'student', group: 'student', mode: '0750' },
        '/home/student/workspace': { kind: 'dir', owner: 'student', group: 'student', mode: '0755' },
        '/home/student/workspace/README.txt': {
          kind: 'file',
          owner: 'student',
          group: 'student',
          mode: '0644',
          content: 'В этом каталоге лежит скрытый файл с точкой в начале имени. Обычный ls его скрывает — выполните ls -la.',
        },
        '/home/student/workspace/.env.hint': {
          kind: 'file',
          owner: 'student',
          group: 'student',
          mode: '0640',
          content: 'LAB_ENV=staging\nDOTFILE_RULE=names_starting_with_dot_are_hidden\nNEXT_STEP=cd ..',
        },
        '/home/student/archive': { kind: 'dir', owner: 'student', group: 'student', mode: '0755' },
        '/home/student/archive/old.txt': {
          kind: 'file',
          owner: 'student',
          group: 'student',
          mode: '0644',
          content: 'Старая запись — нужный файл находится в /home/student/workspace.',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
      ],
      routes: [],
      services: [],
      logs: [],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'cd-into-workspace',
        label: 'Выполнен переход в каталог /home/student/workspace (cd)',
        check: (s) => (s.flags.visitedDirs ?? []).includes('/home/student/workspace'),
      },
      {
        id: 'ls-hidden-workspace',
        label: 'Скрытые файлы раскрыты в workspace командой ls -la (или ls -a)',
        check: (s) => (s.flags.listedAllDirs ?? []).includes('/home/student/workspace'),
      },
      {
        id: 'read-env-hint',
        label: 'Прочитан скрытый файл /home/student/workspace/.env.hint (cat)',
        check: (s) => s.flags.readFiles.includes('/home/student/workspace/.env.hint'),
      },
      {
        id: 'cd-parent-return',
        label: 'Освоен возврат на уровень выше (cd .. → /home/student)',
        check: (s) => (s.flags.ranCommands ?? []).includes('cd-up') && s.cwd === '/home/student',
      },
    ],
  },
  {
    id: 'linux-intro-find-grep',
    revision: 1,
    code: '0.3',
    trackId: 'track-0-first-steps',
    title: '0.3 · Чтение и поиск в файлах',
    subtitle: 'Трек 0 · find · cat/head/tail · grep · пайп |',
    difficulty: 1,
    description:
      'Найдите журнал инцидента в /var/log через find, прочитайте его и отфильтруйте строки с ERROR командой grep или пайпом cat ... | grep ERROR.',
    hint: 'Выполните: find /var/log -name "*.log" → grep ERROR /var/log/netops/app-incident.log (или cat /var/log/netops/app-incident.log | grep ERROR)',
    suggestedCommands: [
      'find /var/log -name "*.log"',
      'head -n 4 /var/log/netops/app-incident.log',
      'grep ERROR /var/log/netops/app-incident.log',
      'cat /var/log/netops/app-incident.log | grep ERROR',
    ],
    initialState: () => ({
      hostname: 'log-node-01',
      user: 'student',
      groups: ['student'],
      cwd: '/home/student',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home/student': { kind: 'dir', owner: 'student', group: 'student', mode: '0750' },
        '/var': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/var/log': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/var/log/netops': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/var/log/netops/health.log': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content: '2026-04-01 08:00:01 INFO  systemd started\n2026-04-01 08:05:10 INFO  disk check ok',
        },
        '/var/log/netops/app-incident.log': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content: APP_INCIDENT_LOG_CONTENT,
        },
        '/var/log/netops/archive': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/var/log/netops/archive/notes.txt': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content: 'INFO  archived shift log',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
      ],
      routes: [],
      services: [],
      logs: [],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'find-incident-log',
        label: 'Найден файл /var/log/netops/app-incident.log через find',
        check: (s) => (s.flags.findPaths ?? []).includes('find-hit:/var/log/netops/app-incident.log'),
      },
      {
        id: 'read-incident-log',
        label: 'Журнал /var/log/netops/app-incident.log прочитан',
        check: (s) => s.flags.readFiles.includes('/var/log/netops/app-incident.log'),
      },
      {
        id: 'grep-error-lines',
        label: 'Отфильтрованы строки с ERROR (grep или cat ... | grep)',
        check: (s) =>
          (s.flags.grepMatches ?? []).some(
            (m) =>
              m.file === '/var/log/netops/app-incident.log' &&
              !m.invert &&
              m.matchCount > 0 &&
              m.pattern.toLowerCase() === 'error'
          ),
      },
    ],
  },
  {
    id: 'linux-intro-mkdir-echo',
    revision: 1,
    code: '0.4',
    trackId: 'track-0-first-steps',
    title: '0.4 · Создание папок и файлов',
    subtitle: 'Трек 0 · mkdir · touch · echo > · echo >>',
    difficulty: 1,
    description:
      'Создайте папку shift (mkdir) и файл shift/log.txt (touch), запишите в него SHIFT=DAY оператором > и допишите STATUS=READY оператором >>.',
    hint: 'Выполните: mkdir shift → touch shift/log.txt → echo "SHIFT=DAY" > shift/log.txt → echo "STATUS=READY" >> shift/log.txt',
    suggestedCommands: [
      'mkdir shift',
      'touch shift/log.txt',
      'echo "SHIFT=DAY" > shift/log.txt',
      'echo "STATUS=READY" >> shift/log.txt',
      'cat shift/log.txt',
    ],
    initialState: () => ({
      hostname: 'starter-04',
      user: 'student',
      groups: ['student'],
      cwd: '/home/student',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home/student': { kind: 'dir', owner: 'student', group: 'student', mode: '0750' },
        '/home/student/README.txt': {
          kind: 'file',
          owner: 'student',
          group: 'student',
          mode: '0644',
          content: 'Задание:\n1) mkdir shift\n2) touch shift/log.txt\n3) echo "SHIFT=DAY" > shift/log.txt\n4) echo "STATUS=READY" >> shift/log.txt',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
      ],
      routes: [],
      services: [],
      logs: [],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'mkdir-shift-dir',
        label: 'Создан каталог /home/student/shift (mkdir)',
        check: (s) => s.vfs['/home/student/shift']?.kind === 'dir',
      },
      {
        id: 'touch-shift-log',
        label: 'Создан файл /home/student/shift/log.txt (touch)',
        check: (s) =>
          s.vfs['/home/student/shift/log.txt']?.kind === 'file' &&
          (s.flags.touchedFiles ?? []).includes('/home/student/shift/log.txt'),
      },
      {
        id: 'echo-first-line',
        label: 'Записана первая строка SHIFT=DAY (echo "..." >)',
        check: (s) => {
          const lines = (s.vfs['/home/student/shift/log.txt']?.content ?? '')
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean);
          return lines[0] === 'SHIFT=DAY';
        },
      },
      {
        id: 'echo-append-line',
        label: 'Дописана вторая строка STATUS=READY строго после SHIFT=DAY (>>)',
        check: (s) => {
          const lines = (s.vfs['/home/student/shift/log.txt']?.content ?? '')
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean);
          return lines.length === 2 && lines[0] === 'SHIFT=DAY' && lines[1] === 'STATUS=READY';
        },
      },
    ],
  },
  {
    id: 'linux-foundations-inventory',
    revision: 1,
    code: '0.5',
    trackId: 'track-0-first-steps',
    title: '0.5 · Первый вход в Linux: паспорт узла',
    subtitle: 'Трек 0 · навигация, чтение файлов и перенаправление вывода',
    difficulty: 1,
    brief:
      'Прочитайте паспорт узла в /home/learner/inbox/node-passport.txt и запишите только ASSET_ID в /home/learner/handover/asset-id.txt.',
    description:
      'Вы приняли смену на учебном сервере. Найдите и прочитайте паспорт узла в каталоге inbox. Сохраните только значение ASSET_ID в /home/learner/handover/asset-id.txt одной строкой. Оставьте содержимое паспорта без изменений.',
    hint: 'Проверьте ls -l /home/learner/inbox, прочитайте cat /home/learner/inbox/node-passport.txt и запишите код: echo NETOPS-042 > /home/learner/handover/asset-id.txt',
    suggestedCommands: [
      'pwd',
      'ls -l /home/learner/inbox',
      'cat /home/learner/inbox/node-passport.txt',
      'echo NETOPS-042 > /home/learner/handover/asset-id.txt',
    ],
    initialState: () => ({
      hostname: 'training-node',
      user: 'learner',
      groups: ['training'],
      cwd: '/home/learner',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home/learner': { kind: 'dir', owner: 'learner', group: 'training', mode: '0750' },
        '/home/learner/inbox': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home/learner/inbox/node-passport.txt': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content: NODE_PASSPORT_CONTENT,
        },
        '/home/learner/inbox/contacts.txt': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content: 'По вопросам инвентаризации обращайтесь к дежурному инженеру.',
        },
        '/home/learner/handover': { kind: 'dir', owner: 'learner', group: 'training', mode: '0750' },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
      ],
      routes: [],
      services: [],
      logs: [],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'node-passport-read',
        label: 'Прочитан исходный паспорт узла',
        check: (s) =>
          s.vfs['/home/learner/inbox/node-passport.txt']?.content === NODE_PASSPORT_CONTENT &&
          s.flags.readFiles.includes('/home/learner/inbox/node-passport.txt'),
      },
      {
        id: 'asset-id-recorded',
        label: 'Инвентарный код сохранён в handover/asset-id.txt',
        check: (s) => {
          const f = s.vfs['/home/learner/handover/asset-id.txt'];
          return f?.kind === 'file' && (f.content === 'NETOPS-042' || f.content === 'NETOPS-042\n');
        },
      },
    ],
  },

  // =========================================================================
  // Трек 1 · Права и владельцы: 1.1–1.3
  // =========================================================================
  {
    id: 'linux-perm-file-chmod',
    revision: 1,
    code: '1.1',
    trackId: 'track-1-permissions',
    title: '1.1 · Базовые права на файл (rwx и octal)',
    subtitle: 'Трек 1 · stat · ls -la · chmod 0600 · chmod u+r',
    difficulty: 1,
    description:
      'Проверьте права ключа .ssh/id_netops (сейчас 0664, нужно 0600) через stat или ls -la, задайте ключу 0600, верните чтение deploy.env (chmod u+r) и прочитайте его.',
    hint: 'Выполните: stat .ssh/id_netops → chmod 0600 .ssh/id_netops → chmod u+r deploy.env → cat deploy.env',
    suggestedCommands: [
      'ls -la',
      'stat .ssh/id_netops',
      'chmod 0600 .ssh/id_netops',
      'stat deploy.env',
      'chmod u+r deploy.env',
      'cat deploy.env',
    ],
    initialState: () => ({
      hostname: 'sec-host-01',
      user: 'student',
      groups: ['student', 'netops'],
      cwd: '/home/student',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home/student': { kind: 'dir', owner: 'student', group: 'student', mode: '0750' },
        '/home/student/.ssh': { kind: 'dir', owner: 'student', group: 'student', mode: '0700' },
        '/home/student/.ssh/id_netops': {
          kind: 'file',
          owner: 'student',
          group: 'student',
          mode: '0664',
          content: '-----BEGIN OPENSSH PRIVATE KEY-----\nNETOPS-TRAINING-DEMO-KEY\n-----END OPENSSH PRIVATE KEY-----',
        },
        '/home/student/deploy.env': {
          kind: 'file',
          owner: 'student',
          group: 'student',
          mode: '0200',
          content: 'DEPLOY_TARGET=edge-gw-01\nSSH_KEY_MODE=0600\nSTATUS=PERMISSIONS_OK',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
      ],
      routes: [],
      services: [],
      logs: [],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'inspect-key-perms',
        label: 'Проверены текущие права ключа .ssh/id_netops (stat или ls -la)',
        check: (s) => (s.flags.inspectedPaths ?? []).includes('/home/student/.ssh/id_netops'),
      },
      {
        id: 'key-mode-0600',
        label: 'Приватному ключу .ssh/id_netops задан режим 0600 (rw-------)',
        check: (s) => s.vfs['/home/student/.ssh/id_netops']?.mode === '0600',
      },
      {
        id: 'deploy-env-readable',
        label: 'Файлу deploy.env добавлено чтение владельца без лишних прав (0600, chmod u+r)',
        check: (s) => s.vfs['/home/student/deploy.env']?.mode === '0600',
      },
      {
        id: 'deploy-env-read',
        label: 'Файл deploy.env успешно прочитан при правах 0600 (cat deploy.env)',
        check: (s) =>
          s.vfs['/home/student/deploy.env']?.mode === '0600' &&
          s.flags.readFiles.includes('/home/student/deploy.env'),
      },
    ],
  },
  {
    id: 'linux-perm-chown-owner',
    revision: 1,
    code: '1.2',
    trackId: 'track-1-permissions',
    title: '1.2 · Владелец и группа (chown)',
    subtitle: 'Трек 1 · ls -la · stat · chown user:group',
    difficulty: 1,
    description:
      'Проверьте владельца /etc/netops/collector.conf (ls -la или stat) и передайте collector.conf и /var/lib/netops/metrics.db от root:root к netops:netops (chown).',
    hint: 'Выполните: ls -la /etc/netops → chown netops:netops /etc/netops/collector.conf → chown netops:netops /var/lib/netops/metrics.db',
    suggestedCommands: [
      'ls -la /etc/netops',
      'stat /etc/netops/collector.conf',
      'chown netops:netops /etc/netops/collector.conf',
      'ls -la /var/lib/netops',
      'chown netops:netops /var/lib/netops/metrics.db',
    ],
    initialState: () => ({
      hostname: 'collector-01',
      user: 'root',
      groups: ['root'],
      cwd: '/etc/netops',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/netops': { kind: 'dir', owner: 'root', group: 'netops', mode: '0750' },
        '/etc/netops/collector.conf': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0640',
          content: 'SERVICE_USER=netops\nSERVICE_GROUP=netops\nPOLL_INTERVAL=30s',
        },
        '/var': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/var/lib': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/var/lib/netops': { kind: 'dir', owner: 'netops', group: 'netops', mode: '0750' },
        '/var/lib/netops/metrics.db': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0640',
          content: '# metrics buffer initialized by root',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
      ],
      routes: [],
      services: [],
      logs: [],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'inspect-collector-owner',
        label: 'Проверен текущий владелец /etc/netops/collector.conf (ls -la или stat)',
        check: (s) => (s.flags.inspectedPaths ?? []).includes('/etc/netops/collector.conf'),
      },
      {
        id: 'chown-collector-conf',
        label: 'Файл /etc/netops/collector.conf передан netops:netops (chown)',
        check: (s) => {
          const n = s.vfs['/etc/netops/collector.conf'];
          return n?.owner === 'netops' && n?.group === 'netops';
        },
      },
      {
        id: 'chown-metrics-db',
        label: 'Файл /var/lib/netops/metrics.db передан netops:netops (chown)',
        check: (s) => {
          const n = s.vfs['/var/lib/netops/metrics.db'];
          return n?.owner === 'netops' && n?.group === 'netops';
        },
      },
    ],
  },
  {
    id: 'linux-lab-report-console',
    revision: 1,
    code: '1.3',
    trackId: 'track-1-permissions',
    title: '1.3 · Права доступа и бит прохода каталога (+x)',
    subtitle: 'Трек 1 · Совместим с PR #19 · POSIX VFS',
    difficulty: 1,
    compatNote: 'Сохраняет канонический scenario.id = linux-lab-report-console из PR #19, но работает поверх полноценной VFS.',
    brief:
      'Добавьте только бит прохода (+x) владельцу каталога /lab/reports (0640 → 0740) и прочитайте /lab/reports/daily.txt.',
    description:
      'Из каталога /lab попробуйте прочитать файл reports/daily.txt. Каталог reports имеет режим 0640 (нет бита +x для прохода). Добавьте только право прохода владельцу (0740), не меняя права группы и остальных, затем прочитайте отчёт.',
    hint: 'Проверьте ls -la и stat reports. Выполните chmod 0740 reports (или chmod u+x reports), затем cat reports/daily.txt.',
    suggestedCommands: ['ls -la', 'stat reports', 'cat reports/daily.txt', 'chmod 0740 reports'],
    initialState: () => ({
      hostname: 'lab-host',
      user: 'learner',
      groups: ['training'],
      cwd: '/lab',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/lab': { kind: 'dir', owner: 'learner', group: 'training', mode: '0750' },
        '/lab/README.txt': {
          kind: 'file',
          owner: 'learner',
          group: 'training',
          mode: '0640',
          content: 'Задача: проверьте права на /lab/reports и прочитайте reports/daily.txt.\nНе выдавайте лишние права группе или остальным.',
        },
        '/lab/reports': { kind: 'dir', owner: 'learner', group: 'training', mode: '0640' },
        '/lab/reports/daily.txt': {
          kind: 'file',
          owner: 'learner',
          group: 'training',
          mode: '0640',
          content: 'NETOPS DAILY REPORT · OK\nSwitch uplink utilization: 18%\nPacket drops: 0\nTraversal permission verified.',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        { name: 'eth0', mac: '02:42:ac:11:00:10', adminUp: true, ipv4: { address: '10.20.0.10', prefix: 24 }, mtu: 1500 },
      ],
      routes: [{ destination: '10.20.0.0/24', dev: 'eth0', scope: 'link' }],
      services: [{ name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' }],
      logs: ['kernel: eth0 link up 1000Mbps full-duplex'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'owner-search-only',
        label: 'Каталог /lab/reports имеет режим 0740 (добавлен только +x владельцу)',
        check: (s) => s.vfs['/lab/reports']?.mode === '0740',
      },
      {
        id: 'report-read-after-fix',
        label: 'Отчёт /lab/reports/daily.txt успешно прочитан после исправления прав',
        check: (s) => s.vfs['/lab/reports']?.mode === '0740' && s.flags.readFiles.includes('/lab/reports/daily.txt'),
      },
    ],
  },

  // =========================================================================
  // Трек 2 · Процессы, логи и сервисы: 2.1–2.3
  // =========================================================================
  {
    id: 'linux-svc-ps-ss-start',
    revision: 1,
    code: '2.1',
    trackId: 'track-2-services',
    title: '2.1 · Процессы, порты и статус сервиса',
    subtitle: 'Трек 2 · ps aux · ss -tulpn · systemctl status/start',
    difficulty: 1,
    description:
      'Проверьте процессы (ps aux) и статус node-exporter (systemctl status), запустите сервис и подтвердите открытый порт :9100 командой ss -tulpn.',
    hint: 'Выполните: ps aux → systemctl status node-exporter → systemctl start node-exporter → ss -tulpn',
    suggestedCommands: [
      'ps aux',
      'systemctl status node-exporter',
      'systemctl start node-exporter',
      'ss -tulpn',
    ],
    initialState: () => ({
      hostname: 'mon-node-01',
      user: 'root',
      groups: ['root', 'netops'],
      cwd: '/root',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/root': { kind: 'dir', owner: 'root', group: 'root', mode: '0700' },
        '/root/README.txt': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content: 'Чек-лист смены:\n1) ps aux\n2) systemctl status node-exporter\n3) systemctl start node-exporter\n4) ss -tulpn (проверить :9100 после старта)',
        },
        '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/netops': { kind: 'dir', owner: 'root', group: 'netops', mode: '0750' },
        '/etc/netops/node-exporter.conf': {
          kind: 'file',
          owner: 'root',
          group: 'netops',
          mode: '0644',
          content: 'LISTEN_PORT=9100\nMETRICS_PATH=/metrics',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        { name: 'eth0', mac: '02:42:ac:12:00:15', adminUp: true, ipv4: { address: '172.18.0.15', prefix: 24 }, mtu: 1500 },
      ],
      routes: [
        { destination: 'default', gateway: '172.18.0.1', dev: 'eth0' },
        { destination: '172.18.0.0/24', dev: 'eth0', scope: 'link' },
      ],
      services: [
        { name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' },
        {
          name: 'node-exporter',
          description: 'Prometheus Node Exporter',
          status: 'inactive',
          port: 9100,
          proto: 'tcp',
          errorHint: 'Сервис остановлен — запустите его командой systemctl start node-exporter',
        },
      ],
      logs: ['systemd: node-exporter.service is inactive (dead).'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'svc-check-ps',
        label: 'Просмотрен список процессов (ps aux)',
        check: (s) => (s.flags.ranCommands ?? []).includes('ps'),
      },
      {
        id: 'svc-check-status',
        label: 'Проверен статус node-exporter (systemctl status)',
        check: (s) => (s.flags.ranCommands ?? []).includes('systemctl-status:node-exporter'),
      },
      {
        id: 'svc-exporter-active',
        label: 'Сервис node-exporter запущен (systemctl start node-exporter)',
        check: (s) => s.services.find((svc) => svc.name === 'node-exporter')?.status === 'active',
      },
      {
        id: 'svc-check-ss',
        label: 'Сокет TCP :9100 подтверждён после запуска сервиса (ss -tulpn)',
        check: (s) =>
          s.services.find((svc) => svc.name === 'node-exporter')?.status === 'active' &&
          (s.flags.observedListeningSockets ?? []).includes('node-exporter:9100'),
      },
    ],
  },
  {
    id: 'linux-svc-log-diagnose',
    revision: 1,
    code: '2.2',
    trackId: 'track-2-services',
    title: '2.2 · Диагностика сервиса по логам',
    subtitle: 'Трек 2 · tail -n · grep ERROR · mkdir · systemctl start/restart',
    difficulty: 1,
    description:
      'Сервис netops-worker упал при старте. Найдите ошибку в /var/log/netops/worker.log (tail -n / grep ERROR), создайте каталог и запустите сервис (start или restart).',
    hint: 'Выполните: tail -n 5 /var/log/netops/worker.log → grep ERROR /var/log/netops/worker.log → mkdir /var/lib/netops-worker → systemctl restart netops-worker (или start)',
    suggestedCommands: [
      'tail -n 5 /var/log/netops/worker.log',
      'grep ERROR /var/log/netops/worker.log',
      'mkdir /var/lib/netops-worker',
      'systemctl restart netops-worker',
      'ss -tulpn',
    ],
    initialState: () => ({
      hostname: 'worker-01',
      user: 'root',
      groups: ['root', 'netops'],
      cwd: '/var/log/netops',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/netops': { kind: 'dir', owner: 'root', group: 'netops', mode: '0750' },
        '/etc/netops/worker.conf': {
          kind: 'file',
          owner: 'root',
          group: 'netops',
          mode: '0640',
          content: 'DATA_DIR=/var/lib/netops-worker\nLISTEN_PORT=9200',
        },
        '/var': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/var/lib': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/var/log': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/var/log/netops': { kind: 'dir', owner: 'root', group: 'netops', mode: '0755' },
        '/var/log/netops/worker.log': {
          kind: 'file',
          owner: 'root',
          group: 'netops',
          mode: '0644',
          content: [
            '2026-04-02 10:00:01 INFO  starting netops-worker v2.1',
            '2026-04-02 10:00:01 INFO  loading config /etc/netops/worker.conf',
            '2026-04-02 10:00:02 WARN  spool directory check failed',
            '2026-04-02 10:00:02 ERROR missing runtime directory /var/lib/netops-worker',
            '2026-04-02 10:00:02 ERROR worker exited with code 1 (create /var/lib/netops-worker and restart)',
          ].join('\n'),
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        { name: 'eth0', mac: '02:42:ac:12:00:18', adminUp: true, ipv4: { address: '172.18.0.18', prefix: 24 }, mtu: 1500 },
      ],
      routes: [
        { destination: 'default', gateway: '172.18.0.1', dev: 'eth0' },
        { destination: '172.18.0.0/24', dev: 'eth0', scope: 'link' },
      ],
      services: [
        { name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' },
        {
          name: 'netops-worker',
          description: 'NetOps Telemetry Worker',
          status: 'failed',
          port: 9200,
          proto: 'tcp',
          requiredDir: '/var/lib/netops-worker',
          errorHint: 'См. /var/log/netops/worker.log (tail -n 5 или grep ERROR)',
        },
      ],
      logs: ['systemd: netops-worker.service entered failed state.'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'log-worker-read',
        label: 'Изучен журнал /var/log/netops/worker.log (tail, cat или grep)',
        check: (s) => s.flags.readFiles.includes('/var/log/netops/worker.log'),
      },
      {
        id: 'log-error-found',
        label: 'Отфильтрованы строки ERROR в /var/log/netops/worker.log (grep ERROR)',
        check: (s) =>
          (s.flags.grepMatches ?? []).some(
            (m) =>
              m.file === '/var/log/netops/worker.log' &&
              !m.invert &&
              m.matchCount > 0 &&
              m.pattern.toLowerCase() === 'error'
          ),
      },
      {
        id: 'worker-dir-created',
        label: 'Создан рабочий каталог /var/lib/netops-worker (mkdir)',
        check: (s) => s.vfs['/var/lib/netops-worker']?.kind === 'dir',
      },
      {
        id: 'worker-service-active',
        label: 'Сервис netops-worker запущен (start или restart) и слушает TCP :9200',
        check: (s) =>
          s.vfs['/var/lib/netops-worker']?.kind === 'dir' &&
          s.services.find((svc) => svc.name === 'netops-worker')?.status === 'active',
      },
    ],
  },
  {
    id: 'linux-systemd-service-incident',
    revision: 1,
    code: '2.3',
    trackId: 'track-2-services',
    title: '2.3 · Инцидент сервиса: systemd, права конфига и сокет :8080',
    subtitle: 'Трек 2 · systemctl · ss -tulpn · chmod · логи',
    difficulty: 2,
    brief:
      'Сервис netops-api упал и не слушает TCP :8080. Исправьте права /etc/netops/api.conf (0666 → 0640, root:netops) и запустите сервис.',
    description:
      'API-сервис netops-api упал после обновления: порт 8080 не слушается. Подсказка для диагностики: проверьте статус через systemctl status и сокеты через ss -tulpn. Найдите причину в правах файла /etc/netops/api.conf (слишком открытые права 0666 вместо 0640 при владельце root:netops), исправьте права и запустите сервис.',
    hint: 'Диагностика: systemctl status netops-api и ss -tulpn. Исправление: chmod 0640 /etc/netops/api.conf → systemctl start netops-api',
    suggestedCommands: ['ss -tulpn', 'systemctl status netops-api', 'ls -la /etc/netops', 'chmod 0640 /etc/netops/api.conf', 'systemctl start netops-api'],
    initialState: () => ({
      hostname: 'api-edge-02',
      user: 'root',
      groups: ['root', 'netops'],
      cwd: '/etc/netops',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/netops': { kind: 'dir', owner: 'root', group: 'netops', mode: '0750' },
        '/etc/netops/api.conf': {
          kind: 'file',
          owner: 'root',
          group: 'netops',
          mode: '0666',
          content: 'LISTEN_ADDR=0.0.0.0:8080\nMETRICS_ENABLED=true\nSECRET_POLICY=require_mode_0640',
        },
        '/var': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/var/log': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/var/log/netops-api.log': {
          kind: 'file',
          owner: 'root',
          group: 'netops',
          mode: '0640',
          content: '[ERROR] Refusing to start: /etc/netops/api.conf is world-writable (0666). Expected 0640 (root:netops).',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        { name: 'eth0', mac: '02:42:ac:12:00:22', adminUp: true, ipv4: { address: '172.18.0.22', prefix: 24 }, mtu: 1500 },
      ],
      routes: [
        { destination: 'default', gateway: '172.18.0.1', dev: 'eth0' },
        { destination: '172.18.0.0/24', dev: 'eth0', scope: 'link' },
      ],
      services: [
        { name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' },
        {
          name: 'netops-api',
          description: 'NetOps Inventory API',
          status: 'failed',
          port: 8080,
          proto: 'tcp',
          configPath: '/etc/netops/api.conf',
          requiredConfigMode: '0640',
          requiredConfigOwner: 'root',
          requiredConfigGroup: 'netops',
          errorHint: 'См. /var/log/netops-api.log — проверьте права и владельца файла конфигурации',
        },
      ],
      logs: ['systemd: netops-api.service entered failed state.'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'api-conf-mode-0640',
        label: 'Файл /etc/netops/api.conf имеет права 0640 и владельца root:netops',
        check: (s) => {
          const cfg = s.vfs['/etc/netops/api.conf'];
          return cfg?.mode === '0640' && cfg?.owner === 'root' && cfg?.group === 'netops';
        },
      },
      {
        id: 'netops-api-active',
        label: 'Сервис netops-api запущен и слушает TCP :8080',
        check: (s) => {
          const cfg = s.vfs['/etc/netops/api.conf'];
          return (
            cfg?.mode === '0640' &&
            cfg?.owner === 'root' &&
            cfg?.group === 'netops' &&
            s.services.find((svc) => svc.name === 'netops-api')?.status === 'active'
          );
        },
      },
    ],
  },

  // =========================================================================
  // Трек 3 · Сеть в Linux (NetOps): 3.1–3.3
  // =========================================================================
  {
    id: 'linux-net-readonly-inspect',
    revision: 1,
    code: '3.1',
    trackId: 'track-3-networking',
    title: '3.1 · Осмотр сети без изменений',
    subtitle: 'Трек 3 · ip a · ip r · ping (read-only)',
    difficulty: 1,
    description:
      'Осмотрите рабочую сеть без внесения правок: проверьте интерфейсы и IP (ip a), таблицу маршрутизации (ip r) и доступность шлюза 10.20.0.1 командой ping.',
    hint: 'Выполните по очереди: ip a → ip r → ping 10.20.0.1',
    suggestedCommands: ['ip a', 'ip -br a', 'ip r', 'ping 10.20.0.1'],
    peerTargets: {
      '10.20.0.1': { label: 'Gateway GW-20', subnet: '10.20.0.0/24' },
    },
    initialState: () => ({
      hostname: 'net-probe-01',
      user: 'student',
      groups: ['student'],
      cwd: '/home/student',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home/student': { kind: 'dir', owner: 'student', group: 'student', mode: '0750' },
        '/home/student/net-checklist.txt': {
          kind: 'file',
          owner: 'student',
          group: 'student',
          mode: '0644',
          content: 'Диагностика без правок:\n1) ip a — адрес и состояние интерфейса\n2) ip r — таблица маршрутов и шлюз\n3) ping 10.20.0.1 — связность до шлюза',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        { name: 'eth0', mac: '02:42:0a:14:00:0c', adminUp: true, ipv4: { address: '10.20.0.12', prefix: 24 }, mtu: 1500 },
      ],
      routes: [
        { destination: 'default', gateway: '10.20.0.1', dev: 'eth0' },
        { destination: '10.20.0.0/24', dev: 'eth0', scope: 'link' },
      ],
      services: [{ name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' }],
      logs: ['kernel: eth0 link up 1000Mbps full-duplex'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'net-inspect-addr',
        label: 'Проверены сетевые интерфейсы и IPv4-адрес (ip a / ip addr)',
        check: (s) => (s.flags.ranCommands ?? []).includes('ip-addr'),
      },
      {
        id: 'net-inspect-route',
        label: 'Проверена таблица маршрутизации (ip r / ip route)',
        check: (s) => (s.flags.ranCommands ?? []).includes('ip-route'),
      },
      {
        id: 'net-ping-gw-ok',
        label: 'Сеть не изменена, подтверждена доступность шлюза 10.20.0.1 (ping 10.20.0.1)',
        check: (s) => {
          const eth0 = s.interfaces.find((i) => i.name === 'eth0');
          const lo = s.interfaces.find((i) => i.name === 'lo');
          const baselineIntact =
            Boolean(eth0 && isLinuxInterfaceOperUp(eth0)) &&
            eth0?.ipv4?.address === '10.20.0.12' &&
            eth0?.ipv4?.prefix === 24 &&
            Boolean(lo?.adminUp) &&
            lo?.ipv4?.address === '127.0.0.1' &&
            lo?.ipv4?.prefix === 8 &&
            s.routes.length === 2 &&
            s.routes.some((r) => r.destination === 'default' && r.gateway === '10.20.0.1' && r.dev === 'eth0') &&
            s.routes.some((r) => r.destination === '10.20.0.0/24' && r.dev === 'eth0');
          return baselineIntact && s.flags.successfulPings.includes('10.20.0.1');
        },
      },
    ],
  },
  {
    id: 'linux-net-link-ip-gw',
    revision: 1,
    code: '3.2',
    trackId: 'track-3-networking',
    title: '3.2 · Поднятие интерфейса и настройка IP',
    subtitle: 'Трек 3 · ip link set up · ip addr replace · ping',
    difficulty: 1,
    description:
      'Интерфейс eth0 выключен и имеет неверную маску /28. Поднимите eth0 (ip link set eth0 up), замените адрес на 10.20.0.25/24 и проверьте ping до шлюза 10.20.0.1.',
    hint: 'Выполните: ip link set eth0 up → ip addr replace 10.20.0.25/24 dev eth0 → ping 10.20.0.1',
    suggestedCommands: [
      'ip -br a',
      'ip link set eth0 up',
      'ip addr replace 10.20.0.25/24 dev eth0',
      'ping 10.20.0.1',
    ],
    peerTargets: {
      '10.20.0.1': { label: 'Gateway GW-20', subnet: '10.20.0.0/24' },
    },
    initialState: () => ({
      hostname: 'edge-host-01',
      user: 'root',
      groups: ['root'],
      cwd: '/etc/network',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/network': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/network/target.txt': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content: 'Целевые параметры eth0:\n  IPv4/маска: 10.20.0.25/24\n  Шлюз LAN:   10.20.0.1',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        { name: 'eth0', mac: '02:42:0a:14:00:19', adminUp: false, ipv4: { address: '10.20.0.25', prefix: 28 }, mtu: 1500 },
      ],
      routes: [{ destination: '10.20.0.16/28', dev: 'eth0', scope: 'link' }],
      services: [{ name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' }],
      logs: ['eth0: link administratively down'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'link32-eth0-up',
        label: 'Интерфейс eth0 переведён в состояние UP (ip link set eth0 up)',
        check: (s) => Boolean(s.interfaces.find((i) => i.name === 'eth0')?.adminUp),
      },
      {
        id: 'link32-cidr-24',
        label: 'Назначен адрес 10.20.0.25/24 на eth0 (ip addr replace)',
        check: (s) => {
          const i = s.interfaces.find((x) => x.name === 'eth0');
          return i?.ipv4?.address === '10.20.0.25' && i?.ipv4?.prefix === 24;
        },
      },
      {
        id: 'link32-ping-gw',
        label: 'Подтверждена связность со шлюзом 10.20.0.1 (ping 10.20.0.1)',
        check: (s) => s.flags.successfulPings.includes('10.20.0.1'),
      },
    ],
  },
  {
    id: 'linux-net-interface-routing',
    revision: 1,
    code: '3.3',
    trackId: 'track-3-networking',
    title: '3.3 · Восстановление сетевого стека: интерфейс, маска и шлюз',
    subtitle: 'Трек 3 · ip link · ip addr · ip route · ping',
    difficulty: 2,
    brief:
      'Поднимите eth0, замените маску на 10.10.20.25/24, добавьте default route через 10.10.20.1 (dev eth0) и проверьте ping 10.99.0.5.',
    description:
      'Сервер app-01 потерял связь со шлюзом 10.10.20.1 и внешним мониторингом 10.99.0.5. Интерфейс eth0 выключен и имеет неверную маску /28 (10.10.20.25/28 — подсеть .16–.31, шлюз .1 вне подсети), а маршрут по умолчанию отсутствует. Поднимите интерфейс, замените IPv4-префикс на 10.10.20.25/24, настройте default route через 10.10.20.1 dev eth0 и проверьте ping 10.99.0.5. В iproute2 команда ip route add не перезаписывает существующий default — для замены используйте ip route replace. Симулятор хранит один IPv4-адрес на интерфейс.',
    hint: 'Выполните: ip link set eth0 up → ip addr replace 10.10.20.25/24 dev eth0 → ip route replace default via 10.10.20.1 dev eth0 → ping 10.99.0.5',
    suggestedCommands: ['ip -br a', 'ip r', 'ip link set eth0 up', 'ip addr replace 10.10.20.25/24 dev eth0', 'ip route replace default via 10.10.20.1 dev eth0', 'ping 10.99.0.5'],
    peerTargets: {
      '10.10.20.1': { label: 'Gateway GW-20', subnet: '10.10.20.0/24' },
      '10.99.0.5': { label: 'Zabbix Collector', subnet: '10.10.20.0/24', requiresGateway: true, gatewayIp: '10.10.20.1' },
    },
    initialState: () => ({
      hostname: 'app-01',
      user: 'root',
      groups: ['root'],
      cwd: '/etc/network',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/network': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/network/target.txt': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content: 'Целевая схема VLAN 20:\n  IP хоста: 10.10.20.25/24\n  Шлюз:     10.10.20.1 (dev eth0)\n  Мониторинг: 10.99.0.5',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        { name: 'eth0', mac: '02:42:0a:0a:14:19', adminUp: false, ipv4: { address: '10.10.20.25', prefix: 28 }, mtu: 1500 },
      ],
      routes: [{ destination: '10.10.20.16/28', dev: 'eth0', scope: 'link' }],
      services: [{ name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' }],
      logs: ['eth0: link administratively down'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'eth0-up',
        label: 'Интерфейс eth0 переведён в состояние UP',
        check: (s) => Boolean(s.interfaces.find((i) => i.name === 'eth0')?.adminUp),
      },
      {
        id: 'eth0-cidr-24',
        label: 'Назначен адрес 10.10.20.25/24 на eth0',
        check: (s) => {
          const i = s.interfaces.find((x) => x.name === 'eth0');
          return i?.ipv4?.address === '10.10.20.25' && i?.ipv4?.prefix === 24;
        },
      },
      {
        id: 'default-route',
        label: 'Настроен default route через 10.10.20.1 dev eth0',
        check: (s) =>
          s.routes.some((r) => r.destination === 'default' && r.gateway === '10.10.20.1' && r.dev === 'eth0'),
      },
      {
        id: 'ping-monitoring',
        label: 'Подтверждена связность ping 10.99.0.5',
        check: (s) => {
          const eth0 = s.interfaces.find((x) => x.name === 'eth0');
          return (
            Boolean(eth0 && isLinuxInterfaceOperUp(eth0)) &&
            eth0?.ipv4?.address === '10.10.20.25' &&
            eth0?.ipv4?.prefix === 24 &&
            s.routes.some((r) => r.destination === 'default' && r.gateway === '10.10.20.1' && r.dev === 'eth0') &&
            s.flags.successfulPings.includes('10.99.0.5')
          );
        },
      },
    ],
  },

  // =========================================================================
  // Трек 4 · Кросс-топология Linux + Cisco: 4.1
  // =========================================================================
  {
    id: 'linux-cross-topology-vlan',
    revision: 1,
    code: '4.1',
    trackId: 'track-4-cross-topology',
    title: '4.1 · Сквозная диагностика: Linux-хост + Cisco SW1 в общей топологии',
    subtitle: 'Трек 4 · Межлабораторный мост · Linux + Switch L2',
    difficulty: 3,
    linkedSwitchScenario: true,
    brief:
      'Поднимите eth0 на app-01, переведите порт Fa0/1 на Cisco SW1 в access VLAN 10 и проверьте сквозной ping 10.10.10.20.',
    description:
      'Два Linux-хоста (app-01 и db-01) подключены к Cisco-коммутатору SW1. На app-01 интерфейс eth0 выключен, а на SW1 порт Fa0/1 находится в VLAN 1 вместо VLAN 10. Исправьте Linux-хост в терминале И переключитесь на вкладку SW1 (CLI), чтобы поднять VLAN 10 — затем проверьте сквозной ping 10.10.10.20!',
    hint: '1) На app-01: ip link set eth0 up. 2) Нажмите «Консоль SW1 (Cisco IOS)»: en → conf t → vlan 10 → int fa0/1 → switchport mode access → switchport access vlan 10 → no sh. 3) Вернитесь на app-01: ping 10.10.10.20.',
    suggestedCommands: ['ip -br a', 'ip link set eth0 up', 'ping 10.10.10.20'],
    peerTargets: {
      '10.10.10.20': { label: 'db-01', subnet: '10.10.10.0/24' },
    },
    initialState: () => ({
      hostname: 'app-01',
      user: 'root',
      groups: ['root'],
      cwd: '/root',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/root': { kind: 'dir', owner: 'root', group: 'root', mode: '0700' },
        '/root/runbook.txt': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0600',
          content: 'Топология:\n  app-01 (10.10.10.10/24) --- SW1 Fa0/1\n  db-01  (10.10.10.20/24) --- SW1 Fa0/2 (VLAN 10)\nПроверьте и Linux eth0, и порт SW1 Fa0/1!',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        { name: 'eth0', mac: '02:42:0a:0a:0a:0a', adminUp: false, ipv4: { address: '10.10.10.10', prefix: 24 }, mtu: 1500 },
      ],
      routes: [{ destination: '10.10.10.0/24', dev: 'eth0', scope: 'link' }],
      services: [{ name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' }],
      logs: ['app-01: eth0 down, awaiting link activation'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'app01-eth0-up',
        label: 'На Linux-хосте app-01 поднят интерфейс eth0',
        check: (s) => Boolean(s.interfaces.find((i) => i.name === 'eth0')?.adminUp),
      },
      {
        id: 'cross-vlan-ping-ok',
        label: 'Сквозной ping 10.10.10.20 (app-01 → SW1 VLAN 10 → db-01) успешен',
        check: (s, externalReachable) => {
          const eth0 = s.interfaces.find((i) => i.name === 'eth0');
          if (!eth0 || !isLinuxInterfaceOperUp(eth0) || !eth0.ipv4) return false;
          const localCidr = `${eth0.ipv4.address}/${eth0.ipv4.prefix}`;
          const sameL3 =
            inSubnet('10.10.10.20', localCidr) &&
            inSubnet(eth0.ipv4.address, '10.10.10.0/24') &&
            eth0.ipv4.address !== '10.10.10.20';
          if (!sameL3) return false;
          if (!s.flags.successfulPings.includes('10.10.10.20')) return false;
          if (externalReachable && !externalReachable('10.10.10.20').ok) return false;
          return true;
        },
      },
    ],
  },
  {
    id: 'linux-net-vlsm-mask-expand',
    revision: 1,
    code: '4.4',
    trackId: 'track-4-cross-topology',
    title: '4.4 · VLSM на Linux: расширение маски /26 → /25 без потери шлюза',
    subtitle: 'Трек 4 · ip a · ip r · VLSM /26 → /25 · ping',
    difficulty: 2,
    brief:
      'На net-srv01 расширьте маску eth0 с /26 до /25 (10.20.4.10/25) без дубля /26, сохраните default route через 10.20.4.1 и проверьте ping 10.20.4.70.',
    description:
      'Подсеть отдела расширили с /26 (10.20.4.0–.63) до /25 (10.20.4.0–.127), и новый сервер dept-70 (10.20.4.70) стал недоступен с net-srv01. Проверьте адреса и маршруты (ip a, ip r), добавьте 10.20.4.10/25 и удалите старый 10.20.4.10/26 (или замените без потери default via 10.20.4.1 dev eth0), затем подтвердите связность ping 10.20.4.70.',
    hint: 'ip a → ip r → ip addr add 10.20.4.10/25 dev eth0 → ip addr del 10.20.4.10/26 dev eth0 → ping -c 3 10.20.4.70',
    referenceSolution: [
      'ip a',
      'ip r',
      'ip addr add 10.20.4.10/25 dev eth0',
      'ip addr del 10.20.4.10/26 dev eth0',
      'ip r',
      'ping -c 3 10.20.4.70',
    ],
    suggestedCommands: [
      'ip a',
      'ip r',
      'ip addr add 10.20.4.10/25 dev eth0',
      'ip addr del 10.20.4.10/26 dev eth0',
      'ping -c 3 10.20.4.70',
    ],
    peerTargets: {
      '10.20.4.1': { label: 'Gateway GW-4', subnet: '10.20.4.0/25' },
      '10.20.4.70': { label: 'dept-70', subnet: '10.20.4.0/25' },
    },
    initialState: () => ({
      hostname: 'net-srv01',
      user: 'root',
      groups: ['root'],
      cwd: '/etc/network',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/network': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/network/vlsm-change.txt': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content:
            'Заявка на расширение подсети отдела:\n  Текущая маска eth0: 10.20.4.10/26 (10.20.4.0–10.20.4.63)\n  Новая маска eth0:   10.20.4.10/25 (10.20.4.0–10.20.4.127)\n  Шлюз по умолчанию:  10.20.4.1 (dev eth0)\n  Узел контроля:      10.20.4.70 (dept-70)',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        {
          name: 'eth0',
          mac: '02:42:0a:14:04:0a',
          adminUp: true,
          ipv4: { address: '10.20.4.10', prefix: 26 },
          allowMultipleIpv4: true,
          mtu: 1500,
        },
      ],
      routes: [
        { destination: 'default', gateway: '10.20.4.1', dev: 'eth0' },
        { destination: '10.20.4.0/26', dev: 'eth0', scope: 'link' },
      ],
      services: [{ name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' }],
      logs: ['net-srv01: eth0 up with 10.20.4.10/26; peer 10.20.4.70 outside connected /26'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'vlsm-inspect-net',
        label: 'Проверены текущие адреса и таблица маршрутизации (ip a и ip r)',
        check: (s) =>
          (s.flags.ranCommands ?? []).includes('ip-addr') && (s.flags.ranCommands ?? []).includes('ip-route'),
      },
      {
        id: 'vlsm-mask-25-clean',
        label: 'На eth0 настроен ровно один адрес 10.20.4.10/25 (старый /26 удалён)',
        check: (s) => {
          const eth0 = s.interfaces.find((i) => i.name === 'eth0');
          if (!eth0 || !isLinuxInterfaceOperUp(eth0, s.interfaces)) return false;
          const addrs = getInterfaceIpv4List(eth0);
          return addrs.length === 1 && addrs[0].address === '10.20.4.10' && addrs[0].prefix === 25;
        },
        failHint: (s) => {
          const eth0 = s.interfaces.find((i) => i.name === 'eth0');
          if (!eth0 || !isLinuxInterfaceOperUp(eth0, s.interfaces)) {
            return 'Интерфейс eth0 выключен — убедитесь, что он в состоянии UP.';
          }
          const addrs = getInterfaceIpv4List(eth0);
          const has25 = addrs.some((a) => a.address === '10.20.4.10' && a.prefix === 25);
          const has26 = addrs.some((a) => a.address === '10.20.4.10' && a.prefix === 26);
          if (has25 && has26) {
            return 'На eth0 остался дублирующий старый префикс 10.20.4.10/26 — удалите /26, чтобы осталась только маска /25.';
          }
          if (has25 && addrs.length > 1) {
            return 'На eth0 остались лишние IPv4-адреса — должен остаться ровно один адрес 10.20.4.10/25.';
          }
          return undefined;
        },
      },
      {
        id: 'vlsm-default-gw-preserved',
        label: 'Сохранён маршрут по умолчанию default via 10.20.4.1 dev eth0',
        check: (s) =>
          s.routes.some((r) => r.destination === 'default' && r.gateway === '10.20.4.1' && r.dev === 'eth0'),
        failHint: (s) =>
          s.routes.some((r) => r.destination === 'default' && r.gateway === '10.20.4.1' && r.dev === 'eth0')
            ? undefined
            : 'Маршрут по умолчанию через шлюз 10.20.4.1 (eth0) потерян — восстановите default route.',
      },
      {
        id: 'vlsm-ping-dept70',
        label: 'Подтверждена связность с узлом отдела 10.20.4.70 (ping 10.20.4.70)',
        check: (s) => {
          const eth0 = s.interfaces.find((i) => i.name === 'eth0');
          if (!eth0 || !isLinuxInterfaceOperUp(eth0, s.interfaces)) return false;
          const addrs = getInterfaceIpv4List(eth0);
          const cleanMask = addrs.length === 1 && addrs[0].address === '10.20.4.10' && addrs[0].prefix === 25;
          const hasGw = s.routes.some(
            (r) => r.destination === 'default' && r.gateway === '10.20.4.1' && r.dev === 'eth0'
          );
          return cleanMask && hasGw && s.flags.successfulPings.includes('10.20.4.70');
        },
      },
    ],
  },
  {
    id: 'linux-net-vlan-8021q',
    revision: 1,
    code: '4.5',
    trackId: 'track-4-cross-topology',
    title: '4.5 · VLAN 802.1Q в Linux: подынтерфейсы eth0.10 и eth0.20',
    subtitle: 'Трек 4 · ip link add type vlan · 802.1Q · ping',
    difficulty: 2,
    brief:
      'На edge-gw01 поверх транка eth0 создайте eth0.10 (VLAN 10, 192.168.10.2/24) и eth0.20 (VLAN 20, 192.168.20.2/24), поднимите их и проверьте шлюзы.',
    description:
      'Шлюз edge-gw01 подключён к транковому порту коммутатора через eth0 (VLAN 10 и VLAN 20). Создайте 802.1Q-подынтерфейсы eth0.10 (id 10) и eth0.20 (id 20), назначьте адреса 192.168.10.2/24 и 192.168.20.2/24, переведите оба подынтерфейса в состояние UP и подтвердите связность со шлюзами 192.168.10.1 и 192.168.20.1.',
    hint: 'ip link add link eth0 name eth0.10 type vlan id 10 → eth0.20 (id 20) → ip addr add на оба → ip link set eth0.10 up & eth0.20 up → ping 192.168.10.1 и 192.168.20.1',
    referenceSolution: [
      'ip -br link',
      'ip link add link eth0 name eth0.10 type vlan id 10',
      'ip link add link eth0 name eth0.20 type vlan id 20',
      'ip addr add 192.168.10.2/24 dev eth0.10',
      'ip addr add 192.168.20.2/24 dev eth0.20',
      'ip link set eth0.10 up',
      'ip link set eth0.20 up',
      'ping -c 2 192.168.10.1',
      'ping -c 2 192.168.20.1',
    ],
    suggestedCommands: [
      'ip -br link',
      'ip link add link eth0 name eth0.10 type vlan id 10',
      'ip link add link eth0 name eth0.20 type vlan id 20',
      'ip addr add 192.168.10.2/24 dev eth0.10',
      'ip addr add 192.168.20.2/24 dev eth0.20',
      'ip link set eth0.10 up',
      'ip link set eth0.20 up',
      'ping 192.168.10.1',
      'ping 192.168.20.1',
    ],
    peerTargets: {
      '192.168.10.1': { label: 'GW-VLAN10', subnet: '192.168.10.0/24', vlanId: 10 },
      '192.168.20.1': { label: 'GW-VLAN20', subnet: '192.168.20.0/24', vlanId: 20 },
    },
    initialState: () => ({
      hostname: 'edge-gw01',
      user: 'root',
      groups: ['root'],
      cwd: '/etc/network',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/network': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/network/vlan-plan.txt': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content:
            '802.1Q Trunk на eth0:\n  eth0.10 (VLAN 10): 192.168.10.2/24 -> шлюз 192.168.10.1\n  eth0.20 (VLAN 20): 192.168.20.2/24 -> шлюз 192.168.20.1\n  Физический eth0 остаётся нетегированным транком без IP.',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        { name: 'eth0', mac: '02:42:c0:a8:00:01', adminUp: true, mtu: 1500 },
      ],
      routes: [],
      services: [{ name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' }],
      logs: ['edge-gw01: eth0 802.1Q trunk link up (tagged VLAN 10, 20)'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'vlan-subifs-created',
        label: 'Созданы 802.1Q-подынтерфейсы eth0.10 (VLAN 10) и eth0.20 (VLAN 20) поверх eth0',
        check: (s) => {
          const eth0 = s.interfaces.find((i) => i.name === 'eth0');
          const v10 = s.interfaces.find((i) => i.name === 'eth0.10');
          const v20 = s.interfaces.find((i) => i.name === 'eth0.20');
          return Boolean(
            eth0 &&
              getInterfaceIpv4List(eth0).length === 0 &&
              v10?.kind === 'vlan' &&
              v10.parent === 'eth0' &&
              v10.vlanId === 10 &&
              v20?.kind === 'vlan' &&
              v20.parent === 'eth0' &&
              v20.vlanId === 20
          );
        },
        failHint: (s) => {
          const eth0 = s.interfaces.find((i) => i.name === 'eth0');
          const v10 = s.interfaces.find((i) => i.name === 'eth0.10');
          const v20 = s.interfaces.find((i) => i.name === 'eth0.20');
          if (eth0 && getInterfaceIpv4List(eth0).length > 0) {
            return 'На физическом транке eth0 назначен нетегированный IP — удалите его с eth0 и используйте VLAN-подынтерфейсы eth0.10 и eth0.20.';
          }
          if (v10 && v10.vlanId !== 10) {
            return `Неверный VLAN ID на eth0.10: указан ${v10.vlanId ?? 'нет'}, ожидается 10.`;
          }
          if (v20 && v20.vlanId !== 20) {
            return `Неверный VLAN ID на eth0.20: указан ${v20.vlanId ?? 'нет'}, ожидается 20.`;
          }
          return undefined;
        },
      },
      {
        id: 'vlan-ips-assigned',
        label: 'Назначены адреса 192.168.10.2/24 (eth0.10) и 192.168.20.2/24 (eth0.20)',
        check: (s) => {
          const eth0 = s.interfaces.find((i) => i.name === 'eth0');
          const v10 = s.interfaces.find((i) => i.name === 'eth0.10');
          const v20 = s.interfaces.find((i) => i.name === 'eth0.20');
          if (!eth0 || getInterfaceIpv4List(eth0).length > 0) return false;
          const ip10 = v10 ? getInterfaceIpv4List(v10) : [];
          const ip20 = v20 ? getInterfaceIpv4List(v20) : [];
          return (
            ip10.some((a) => a.address === '192.168.10.2' && a.prefix === 24) &&
            ip20.some((a) => a.address === '192.168.20.2' && a.prefix === 24)
          );
        },
      },
      {
        id: 'vlan-subifs-up',
        label: 'Оба подынтерфейса eth0.10 и eth0.20 переведены в состояние UP',
        check: (s) => {
          const v10 = s.interfaces.find((i) => i.name === 'eth0.10');
          const v20 = s.interfaces.find((i) => i.name === 'eth0.20');
          return Boolean(
            v10 &&
              v20 &&
              isLinuxInterfaceOperUp(v10, s.interfaces) &&
              isLinuxInterfaceOperUp(v20, s.interfaces)
          );
        },
        failHint: (s) => {
          const v10 = s.interfaces.find((i) => i.name === 'eth0.10');
          const v20 = s.interfaces.find((i) => i.name === 'eth0.20');
          if ((v10 && !v10.adminUp) || (v20 && !v20.adminUp)) {
            return 'Подынтерфейс создан в состоянии DOWN — переведите eth0.10 и eth0.20 в состояние UP.';
          }
          return undefined;
        },
      },
      {
        id: 'vlan-ping-gateways',
        label: 'Подтверждена связность с обоими VLAN-шлюзами: 192.168.10.1 и 192.168.20.1',
        check: (s) => {
          const eth0 = s.interfaces.find((i) => i.name === 'eth0');
          const v10 = s.interfaces.find((i) => i.name === 'eth0.10');
          const v20 = s.interfaces.find((i) => i.name === 'eth0.20');
          const ready =
            Boolean(eth0 && getInterfaceIpv4List(eth0).length === 0) &&
            v10?.kind === 'vlan' &&
            v10.vlanId === 10 &&
            isLinuxInterfaceOperUp(v10, s.interfaces) &&
            v20?.kind === 'vlan' &&
            v20.vlanId === 20 &&
            isLinuxInterfaceOperUp(v20, s.interfaces);
          return (
            ready &&
            s.flags.successfulPings.includes('192.168.10.1') &&
            s.flags.successfulPings.includes('192.168.20.1')
          );
        },
      },
    ],
  },

  // =========================================================================
  // Трек 5 · Безопасность, Firewall и NAT: 5.2
  // =========================================================================
  {
    id: 'linux-sec-ufw-perimeter',
    revision: 1,
    code: '5.2',
    trackId: 'track-5-security-firewall',
    title: '5.2 · Периметр UFW: политика deny incoming и безопасный SSH',
    subtitle: 'Трек 5 · ufw default · ufw allow · ufw enable · ss',
    difficulty: 2,
    brief:
      'На app-srv01 настройте UFW: deny incoming, allow outgoing, SSH 22/tcp только из 10.10.50.0/26, HTTPS 443/tcp, без порта 8080, включите без потери SSH.',
    description:
      'Вы подключены к боевому серверу app-srv01 по SSH из админской подсети 10.10.50.0/26. На сервере открыты порты 22 (sshd), 443 (nginx) и внутренний отладочный 8080 (debug-http). Настройте закрытый периметр UFW: default deny incoming, default allow outgoing, разрешите 22/tcp строго из 10.10.50.0/26 и 443/tcp, оставьте 8080 закрытым, включите UFW без потери SSH-сессии и проверьте итог через ufw status verbose или numbered.',
    hint: 'ufw default deny incoming → ufw default allow outgoing → ufw allow from 10.10.50.0/26 to any port 22 proto tcp → ufw allow 443/tcp → ufw enable → ufw status verbose',
    referenceSolution: [
      'ufw status verbose',
      'ss -tulpn',
      'ufw default deny incoming',
      'ufw default allow outgoing',
      'ufw allow from 10.10.50.0/26 to any port 22 proto tcp',
      'ufw allow 443/tcp',
      'ufw enable',
      'ufw status verbose',
    ],
    suggestedCommands: [
      'ufw status verbose',
      'ss -tulpn',
      'ufw default deny incoming',
      'ufw default allow outgoing',
      'ufw allow from 10.10.50.0/26 to any port 22 proto tcp',
      'ufw allow 443/tcp',
      'ufw enable',
      'ufw status numbered',
    ],
    peerTargets: {
      '10.10.50.1': { label: 'Admin GW', subnet: '10.10.50.0/26' },
    },
    initialState: () => ({
      hostname: 'app-srv01',
      user: 'root',
      groups: ['root'],
      cwd: '/etc/ufw',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/ufw': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/ufw/policy.txt': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content:
            'Политика периметра app-srv01:\n  Incoming: deny\n  Outgoing: allow\n  SSH 22/tcp: строго из админской подсети 10.10.50.0/26\n  HTTPS 443/tcp: разрешён\n  Отладочный 8080/tcp: закрыт снаружи',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        { name: 'eth0', mac: '02:42:0a:0a:32:0f', adminUp: true, ipv4: { address: '10.10.50.15', prefix: 26 }, mtu: 1500 },
      ],
      routes: [
        { destination: 'default', gateway: '10.10.50.1', dev: 'eth0' },
        { destination: '10.10.50.0/26', dev: 'eth0', scope: 'link' },
      ],
      services: [
        { name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' },
        { name: 'nginx', description: 'HTTPS Reverse Proxy', status: 'active', port: 443, proto: 'tcp' },
        { name: 'debug-http', description: 'Internal Debug HTTP (не публиковать наружу)', status: 'active', port: 8080, proto: 'tcp' },
      ],
      firewall: {
        active: false,
        defaultIncoming: 'allow',
        defaultOutgoing: 'allow',
        rules: [],
        sshSession: {
          adminSubnet: '10.10.50.0/26',
          adminIp: '10.10.50.5',
          port: 22,
          proto: 'tcp',
        },
        lockedOut: false,
      },
      logs: ['sshd: accepted publickey for root from 10.10.50.5 port 54120'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'ufw-default-policies',
        label: 'Заданы политики по умолчанию: deny incoming и allow outgoing',
        check: (s) => {
          const fw = s.firewall;
          return Boolean(fw && !fw.lockedOut && fw.defaultIncoming === 'deny' && fw.defaultOutgoing === 'allow');
        },
        failHint: (s) =>
          s.firewall?.lockedOut
            ? 'SSH-сессия разорвана (lockout): UFW включён до добавления правила для SSH. Сбросьте хост и сначала добавьте правило SSH.'
            : undefined,
      },
      {
        id: 'ufw-ssh-admin-only',
        label: 'SSH 22/tcp разрешён строго из админской подсети 10.10.50.0/26 (без Anywhere)',
        check: (s) => {
          const fw = s.firewall;
          if (!fw || fw.lockedOut) return false;
          const sshAllowRules = fw.rules.filter(
            (r) => r.direction === 'IN' && r.action === 'ALLOW' && r.port === 22 && (r.proto === 'tcp' || r.proto === 'any')
          );
          const hasAdminAllow = sshAllowRules.some((r) => r.from === '10.10.50.0/26');
          const hasBroadAllow = sshAllowRules.some((r) => r.from !== '10.10.50.0/26');
          const hasBlockingDeny = fw.rules.some(
            (r) =>
              r.direction === 'IN' &&
              r.action === 'DENY' &&
              r.port === 22 &&
              (r.proto === 'tcp' || r.proto === 'any') &&
              (r.from === 'Anywhere' || r.from === '10.10.50.0/26')
          );
          return hasAdminAllow && !hasBroadAllow && !hasBlockingDeny;
        },
        failHint: (s) => {
          const fw = s.firewall;
          if (!fw) return undefined;
          if (fw.lockedOut) {
            return 'SSH-сессия разорвана: порт 22 заблокирован политикой по умолчанию. Сбросьте хост.';
          }
          const broad = fw.rules.some(
            (r) => r.direction === 'IN' && r.action === 'ALLOW' && r.port === 22 && r.from !== '10.10.50.0/26'
          );
          if (broad) {
            return 'Обнаружено слишком широкое правило для SSH (порт 22/tcp открыт не только для 10.10.50.0/26). Удалите широкое правило и оставьте доступ только для админской подсети.';
          }
          return undefined;
        },
      },
      {
        id: 'ufw-https-and-no-8080',
        label: 'Разрешён входящий HTTPS 443/tcp; отладочный порт 8080 закрыт',
        check: (s) => {
          const fw = s.firewall;
          if (!fw || fw.lockedOut) return false;
          const hasHttps = fw.rules.some(
            (r) => r.direction === 'IN' && r.action === 'ALLOW' && r.port === 443 && (r.proto === 'tcp' || r.proto === 'any')
          );
          const allows8080 = fw.rules.some(
            (r) => r.direction === 'IN' && r.action === 'ALLOW' && r.port === 8080
          );
          return hasHttps && !allows8080;
        },
        failHint: (s) => {
          const allows8080 = s.firewall?.rules.some(
            (r) => r.direction === 'IN' && r.action === 'ALLOW' && r.port === 8080
          );
          if (allows8080) {
            return 'Отладочный порт 8080 открыт в правилах UFW — удалите разрешающее правило для 8080.';
          }
          return undefined;
        },
      },
      {
        id: 'ufw-active-and-verified',
        label: 'UFW активен без потери SSH и проверен командой статуса (verbose / numbered)',
        check: (s) => {
          const fw = s.firewall;
          if (!fw || fw.lockedOut || !fw.active) return false;
          if (fw.defaultIncoming !== 'deny' || fw.defaultOutgoing !== 'allow') return false;
          const sshAllowRules = fw.rules.filter(
            (r) => r.direction === 'IN' && r.action === 'ALLOW' && r.port === 22 && (r.proto === 'tcp' || r.proto === 'any')
          );
          const sshStrict =
            sshAllowRules.some((r) => r.from === '10.10.50.0/26') &&
            !sshAllowRules.some((r) => r.from !== '10.10.50.0/26');
          const hasHttps = fw.rules.some(
            (r) => r.direction === 'IN' && r.action === 'ALLOW' && r.port === 443 && (r.proto === 'tcp' || r.proto === 'any')
          );
          const allows8080 = fw.rules.some(
            (r) => r.direction === 'IN' && r.action === 'ALLOW' && r.port === 8080
          );
          return sshStrict && hasHttps && !allows8080 && (s.flags.ranCommands ?? []).includes('ufw-status-active-detail');
        },
        failHint: (s) => {
          const fw = s.firewall;
          if (fw?.lockedOut) {
            return 'SSH-сессия разорвана (lockout). Сбросьте хост, чтобы восстановить доступ.';
          }
          if (fw?.active && !(s.flags.ranCommands ?? []).includes('ufw-status-active-detail')) {
            return 'Файрвол активен — выполните итоговую проверку статуса с подробностями или нумерацией правил.';
          }
          return undefined;
        },
      },
    ],
  },
];

export function buildLinuxObservation(
  scenario: LinuxScenarioSpec,
  state: LinuxHostState,
  attemptId: string,
  resetIndex: number,
  externalReachable?: (targetIp: string) => { ok: boolean; detail: string }
): {
  observation: LabObservation;
  goalResults: { id: string; label: string; passed: boolean; failHint?: string }[];
} {
  const goalResults = scenario.goals.map((g) => {
    const passed = g.check(state, externalReachable);
    return {
      id: g.id,
      label: g.label,
      passed,
      failHint: passed ? undefined : g.failHint?.(state),
    };
  });
  const goalIds = goalResults.filter((g) => g.passed).map((g) => g.id);
  return {
    goalResults,
    observation: {
      kind: 'lab-observation',
      execution: 'simulation',
      credit: 'none',
      attemptId,
      resetIndex,
      scenarioRef: { id: scenario.id, revision: scenario.revision },
      adapterRef: LINUX_LAB_ADAPTER_REF,
      topologyRef: { id: `topology-${scenario.id}`, revision: 1 },
      practiceRef: { id: `practice-${scenario.id}`, revision: 1 },
      passed: goalResults.length > 0 && goalIds.length === goalResults.length,
      goalIds,
    },
  };
}

export function buildLinuxSnapshot(
  scenario: LinuxScenarioSpec,
  state: LinuxHostState,
  attemptId: string,
  resetIndex: number
): LabSnapshot {
  return {
    schema: 1,
    attemptId,
    resetIndex,
    scenarioRef: { id: scenario.id, revision: scenario.revision },
    adapterRef: LINUX_LAB_ADAPTER_REF,
    topologyRef: { id: `topology-${scenario.id}`, revision: 1 },
    state: {
      hostname: state.hostname,
      cwd: state.cwd,
      modes: Object.fromEntries(Object.entries(state.vfs).map(([k, v]) => [k, v.mode])),
      interfaces: state.interfaces.map((i) => ({
        name: i.name,
        up: i.adminUp,
        ...(i.ipv4 ? { ip: i.ipv4 } : {}),
        ...(i.secondaryIpv4?.length ? { extraIps: i.secondaryIpv4 } : {}),
        ...(i.vlanId !== undefined ? { vlanId: i.vlanId } : {}),
      })),
      routes: state.routes,
      services: state.services.map((s) => ({ name: s.name, status: s.status })),
      ...(state.firewall
        ? {
            firewall: {
              active: state.firewall.active,
              in: state.firewall.defaultIncoming,
              out: state.firewall.defaultOutgoing,
              rulesCount: state.firewall.rules.length,
              lockedOut: Boolean(state.firewall.lockedOut),
            },
          }
        : {}),
    },
  };
}
