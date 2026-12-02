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

export interface LinuxInterface {
  readonly name: string;
  mac: string;
  adminUp: boolean;
  /** Physical link carrier state (L1). Undefined defaults to true; false renders NO-CARRIER & drops LOWER_UP. */
  carrierUp?: boolean;
  ipv4?: { address: string; prefix: number };
  mtu: number;
}

export function isLinuxInterfaceOperUp(iface: LinuxInterface): boolean {
  if (iface.name === 'lo') return iface.adminUp;
  return iface.adminUp && iface.carrierUp !== false;
}

function formatLinuxInterfaceFlags(iface: LinuxInterface): string {
  if (iface.name === 'lo') {
    return iface.adminUp ? 'LOOPBACK,UP,LOWER_UP' : 'LOOPBACK';
  }
  if (!iface.adminUp) {
    return 'BROADCAST,MULTICAST';
  }
  if (iface.carrierUp === false) {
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
  errorHint?: string;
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
  logs: string[];
  flags: {
    readFiles: string[];
    successfulPings: string[];
  };
}

export interface LinuxGoalSpec {
  readonly id: string;
  readonly label: string;
  readonly check: (state: LinuxHostState, externalReachable?: (targetIp: string) => { ok: boolean; detail: string }) => boolean;
}

export interface LinuxScenarioSpec {
  readonly id: string;
  readonly revision: number;
  readonly title: string;
  readonly subtitle: string;
  readonly difficulty: 1 | 2 | 3;
  readonly description: string;
  readonly hint: string;
  readonly compatNote?: string;
  readonly suggestedCommands: readonly string[];
  readonly initialState: () => LinuxHostState;
  readonly goals: readonly LinuxGoalSpec[];
  readonly peerTargets?: Record<string, { label: string; subnet: string; requiresGateway?: boolean; gatewayIp?: string }>;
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
  'touch',
  'mkdir',
  'echo',
  'ip',
  'ping',
  'ss',
  'ps',
  'systemctl',
  'id',
  'whoami',
  'hostname',
  'uname',
  'clear',
  'help',
] as const;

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

  const tokens = primaryCmd.match(/"[^"]*"|'[^']*'|\S+/g)?.map((t) => t.replace(/^['"]|['"]$/g, '')) ?? [];
  const cmd = tokens[0];
  const args = tokens.slice(1);

  let stdout: string[] = [];
  let stderr: string[] = [];
  let exitCode = 0;
  let mutated = false;
  let pingTarget: string | undefined;
  let pingOk: boolean | undefined;

  const fail = (msg: string, code = 1) => {
    stderr.push(msg);
    exitCode = code;
  };

  switch (cmd) {
    case 'clear':
      return { nextState: state, result: { stdout: [], stderr: [], exitCode: 0, cleared: true, mutated: false } };

    case 'help':
      stdout = [
        'Доступные команды учебного Linux-хоста (детерминированная VFS + сетевой стек):',
        '  Файлы и права:  pwd, cd <dir>, ls [-la] [path], stat <path>, cat <file>, grep <pat> <file>, find [path]',
        '                  chmod <0740|u+x> <path>, chown <user[:group]> <path>, touch <file>, mkdir <dir>, echo "..." > <file>',
        '  Сеть и сервисы: ip addr | ip a | ip link set <if> up|down | ip addr add|replace|del <cidr> dev <if>',
        '                  ip route | ip r | ip route add|replace default via <gw> dev <if> | ping <ip>',
        '                  ss -tulpn | ps aux | systemctl status|start|restart <service>',
        '  Прочее:         id, whoami, hostname, uname -a, clear, поддержка конвейера `| grep <text>`',
      ];
      break;

    case 'pwd':
      stdout = [next.cwd];
      break;

    case 'whoami':
      stdout = [next.user];
      break;

    case 'hostname':
      stdout = [next.hostname];
      break;

    case 'uname':
      stdout = [`Linux ${next.hostname} 6.8.0-netops #1 SMP x86_64 GNU/Linux`];
      break;

    case 'id':
      stdout = [`uid=1000(${next.user}) gid=1000(${next.groups[0] ?? next.user}) groups=${next.groups.join(',')}`];
      break;

    case 'cd': {
      const target = normalizePath(next.cwd, args[0] ?? '/lab');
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
        mutated = true;
      }
      break;
    }

    case 'ls': {
      const longMode = args.some((a) => a.startsWith('-') && (a.includes('l') || a.includes('a')));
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
        break;
      }
      if (!hasPerm(next, node, 4)) {
        fail(`ls: cannot open directory '${pathArg ?? target}': Permission denied (нет бита +r)`);
        break;
      }
      const children = Object.keys(next.vfs)
        .filter((p) => p !== '/' && parentPath(p) === target)
        .sort();
      if (!children.length) {
        stdout = ['(пустой каталог)'];
      } else if (longMode) {
        stdout = [
          `total ${children.length * 4}`,
          ...children.map((childPath) => {
            const c = next.vfs[childPath];
            const size = c.kind === 'dir' ? 4096 : (c.content?.length ?? 0);
            return `${formatModeSymbolic(c)}  1 ${c.owner.padEnd(8)} ${c.group.padEnd(8)} ${String(size).padStart(5)}  ${baseName(childPath)}`;
          }),
        ];
      } else {
        stdout = [children.map((p) => baseName(p)).join('  ')];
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
      break;
    }

    case 'cat':
    case 'head':
    case 'tail': {
      const pathArg = args.find((a) => !a.startsWith('-'));
      if (!pathArg) {
        fail(`${cmd}: укажите путь к файлу`);
        break;
      }
      const target = normalizePath(next.cwd, pathArg);
      const travErr = checkTraversal(next, target);
      if (travErr) {
        fail(`${cmd}: ${args[0]}: ${travErr}`);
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
      stdout = cmd === 'head' ? lines.slice(0, 10) : cmd === 'tail' ? lines.slice(-10) : lines;
      if (!next.flags.readFiles.includes(target)) {
        next.flags.readFiles.push(target);
        mutated = true;
      }
      break;
    }

    case 'grep': {
      if (args.length < 2) {
        fail('grep: использование: grep <строка> <файл>');
        break;
      }
      const pattern = args[0].toLowerCase();
      const target = normalizePath(next.cwd, args[1]);
      const travErr = checkTraversal(next, target);
      if (travErr) {
        fail(`grep: ${travErr}`);
        break;
      }
      const node = next.vfs[target];
      if (!node || node.kind !== 'file') {
        fail(`grep: ${args[1]}: файл не найден`);
        break;
      }
      if (!hasPerm(next, node, 4)) {
        fail(`grep: ${args[1]}: Permission denied`);
        break;
      }
      const matched = (node.content ?? '').split('\n').filter((l) => l.toLowerCase().includes(pattern));
      if (!matched.length) exitCode = 1;
      stdout = matched;
      break;
    }

    case 'find': {
      const target = normalizePath(next.cwd, args[0] ?? '.');
      if (!next.vfs[target]) {
        fail(`find: '${args[0]}': No such file or directory`);
        break;
      }
      stdout = Object.keys(next.vfs)
        .filter((p) => p === target || p.startsWith(target === '/' ? '/' : target + '/'))
        .sort();
      break;
    }

    case 'chmod': {
      if (args.length < 2) {
        fail('chmod: использование: chmod <режим, напр. 0740 или u+x> <путь>');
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
        fail(`chmod: некорректный режим '${modeArg}' (ожидается 0740/750 или u+x/g-w)`);
        break;
      }
      node.mode = nextMode;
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
      const target = normalizePath(next.cwd, args[1]);
      const node = next.vfs[target];
      if (!node) {
        fail(`chown: cannot access '${args[1]}': No such file or directory`);
        break;
      }
      if (newOwner) node.owner = newOwner;
      if (newGroup) node.group = newGroup;
      mutated = true;
      stdout = [`Владелец ${target}: ${node.owner}:${node.group}`];
      break;
    }

    case 'mkdir': {
      if (!args[0]) {
        fail('mkdir: укажите имя каталога');
        break;
      }
      const target = normalizePath(next.cwd, args[0]);
      if (next.vfs[target]) {
        fail(`mkdir: cannot create directory '${args[0]}': File exists`);
        break;
      }
      next.vfs[target] = { kind: 'dir', owner: next.user, group: next.groups[0] ?? next.user, mode: '0755' };
      mutated = true;
      break;
    }

    case 'touch': {
      if (!args[0]) {
        fail('touch: укажите имя файла');
        break;
      }
      const target = normalizePath(next.cwd, args[0]);
      if (!next.vfs[target]) {
        next.vfs[target] = { kind: 'file', owner: next.user, group: next.groups[0] ?? next.user, mode: '0644', content: '' };
        mutated = true;
      }
      break;
    }

    case 'echo': {
      const redirIdx = args.findIndex((a) => a === '>' || a === '>>');
      if (redirIdx >= 0 && args[redirIdx + 1]) {
        const text = args.slice(0, redirIdx).join(' ');
        const target = normalizePath(next.cwd, args[redirIdx + 1]);
        const existing = next.vfs[target];
        if (existing && existing.kind === 'dir') {
          fail(`echo: ${args[redirIdx + 1]}: Is a directory`);
          break;
        }
        next.vfs[target] = {
          kind: 'file',
          owner: existing?.owner ?? next.user,
          group: existing?.group ?? (next.groups[0] ?? next.user),
          mode: existing?.mode ?? '0644',
          content: args[redirIdx] === '>>' && existing?.content ? `${existing.content}\n${text}` : text,
        };
        mutated = true;
      } else {
        stdout = [args.join(' ')];
      }
      break;
    }

    case 'ip': {
      const sub = args[0] ?? '';
      if (sub === 'a' || sub === 'addr' || sub === 'address' || sub === '-br') {
        const effectiveSub = sub === '-br' ? (args[1] ?? 'a') : sub;
        const action = args[1];
        if (sub !== '-br' && (action === 'add' || action === 'replace' || action === 'del')) {
          if (args.length !== 5 || args[3] !== 'dev') {
            fail('Используйте ip addr add|replace|del <IPv4/CIDR> dev <интерфейс>');
            break;
          }
          const cidr = args[2].split('/');
          const [address, prefStr] = cidr;
          const prefix = Number(prefStr);
          if (cidr.length !== 2 || Number.isNaN(ipToInt(address)) || !/^\d{1,2}$/.test(prefStr) || prefix < 1 || prefix > 32) {
            fail(`Некорректный IPv4/CIDR: ${args[2]}`);
            break;
          }
          const iface = next.interfaces.find((i) => i.name === args[4]);
          if (!iface) {
            fail(`Cannot find device "${args[4]}"`);
            break;
          }
          const previous = iface.ipv4;
          if (action === 'add' && previous) {
            fail('RTNETLINK answers: File exists (симулятор хранит один IPv4 на интерфейс. Используйте replace).');
            break;
          }
          if (action === 'del' && (previous?.address !== address || previous.prefix !== prefix)) {
            fail('RTNETLINK answers: Cannot assign requested address');
            break;
          }
          if (previous) {
            const destination = connectedDestination(previous);
            next.routes = next.routes.filter((r) => !(r.dev === iface.name && r.scope === 'link' && r.destination === destination));
          }
          if (action === 'del') {
            iface.ipv4 = undefined;
            stdout = [`Адрес ${address}/${prefix} удалён с ${iface.name}`];
          } else {
            iface.ipv4 = { address, prefix };
            next.routes.push({ destination: connectedDestination(iface.ipv4), dev: iface.name, scope: 'link' });
            stdout = [`Назначен адрес ${address}/${prefix} на ${iface.name}`];
          }
          mutated = true;
          break;
        }
        if (sub === '-br' && (effectiveSub === 'a' || effectiveSub === 'addr')) {
          stdout = next.interfaces.map((i) => {
            const oper = isLinuxInterfaceOperUp(i);
            return `${i.name.padEnd(10)} ${(oper ? 'UP' : 'DOWN').padEnd(8)} ${
              i.ipv4 ? `${i.ipv4.address}/${i.ipv4.prefix}` : ''
            }`;
          });
          break;
        }
        stdout = next.interfaces.flatMap((i, idx) => {
          const oper = isLinuxInterfaceOperUp(i);
          return [
            `${idx + 1}: ${i.name}: <${formatLinuxInterfaceFlags(i)}> mtu ${i.mtu} state ${oper ? 'UP' : 'DOWN'}`,
            `    link/ether ${i.mac} brd ff:ff:ff:ff:ff:ff`,
            ...(i.ipv4 ? [`    inet ${i.ipv4.address}/${i.ipv4.prefix} scope global ${i.name}`] : []),
          ];
        });
      } else if (sub === 'link') {
        if (args[1] === 'set' && args[2] && (args[3] === 'up' || args[3] === 'down')) {
          const iface = next.interfaces.find((i) => i.name === args[2]);
          if (!iface) {
            fail(`Cannot find device "${args[2]}"`);
            break;
          }
          iface.adminUp = args[3] === 'up';
          mutated = true;
          const oper = isLinuxInterfaceOperUp(iface);
          stdout = [
            iface.adminUp && iface.carrierUp === false
              ? `Интерфейс ${iface.name} административно UP, но физический линк отсутствует (NO-CARRIER, state DOWN)`
              : `Интерфейс ${iface.name} переведён в состояние ${oper ? 'UP' : 'DOWN'}`,
          ];
        } else {
          stdout = next.interfaces.map((i, idx) => {
            const oper = isLinuxInterfaceOperUp(i);
            return `${idx + 1}: ${i.name}: <${formatLinuxInterfaceFlags(i)}> mtu ${i.mtu} state ${oper ? 'UP' : 'DOWN'} mac ${i.mac}`;
          });
        }
      } else if (sub === 'r' || sub === 'route') {
        const action = args[1];
        if (action === 'add' || action === 'replace') {
          const hasDevice = args.length === 7 && args[5] === 'dev';
          if (args[2] !== 'default' || args[3] !== 'via' || (args.length !== 5 && !hasDevice)) {
            fail('Используйте ip route add|replace default via <шлюз> [dev <интерфейс>]');
            break;
          }
          const gw = args[4];
          const devName = hasDevice ? args[6] : next.interfaces.find((i) => i.name !== 'lo')?.name;
          if (Number.isNaN(ipToInt(gw))) {
            fail(`Некорректный IP шлюза: ${gw}`);
            break;
          }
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
          mutated = true;
          stdout = [`Настроен маршрут по умолчанию: default via ${gw} dev ${devName}`];
        } else if (args[1] === 'del' && args[2] === 'default') {
          next.routes = next.routes.filter((r) => r.destination !== 'default');
          mutated = true;
          stdout = ['Маршрут по умолчанию удалён'];
        } else {
          stdout = next.routes.length
            ? next.routes.map((r) =>
                r.destination === 'default'
                  ? `default via ${r.gateway} dev ${r.dev}`
                  : `${r.destination} dev ${r.dev} proto kernel scope ${r.scope ?? 'link'}`
              )
            : ['(таблица маршрутизации пуста)'];
        }
      } else {
        fail('ip: используйте ip addr | ip link set eth0 up | ip addr add <ip/mask> dev eth0 | ip route');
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

      const primaryNic = parsedPing.sourceIface
        ? next.interfaces.find((i) => i.name === parsedPing.sourceIface)
        : next.interfaces.find((i) => i.name !== 'lo');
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
      if (primaryNic.carrierUp === false) {
        pingOk = false;
        fail(`ping: connect: Network is unreachable (интерфейс ${primaryNic.name} NO-CARRIER / state DOWN — проверьте физический линк или порт коммутатора)`);
        break;
      }
      if (!primaryNic.ipv4) {
        pingOk = false;
        fail(`ping: connect: Network is unreachable (интерфейс ${primaryNic.name} без IP)`);
        break;
      }

      if (options?.externalPing) {
        const res = options.externalPing(targetIp);
        pingOk = res.ok;
        if (res.ok) {
          stdout = [
            `PING ${targetIp} (${targetIp}) from ${primaryNic.ipv4.address}: 56 data bytes`,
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

      const peer = options?.peerTargets?.[targetIp];
      const localCidr = `${primaryNic.ipv4.address}/${primaryNic.ipv4.prefix}`;
      if (peer) {
        const sameLocalSubnet = inSubnet(targetIp, localCidr) && inSubnet(primaryNic.ipv4.address, peer.subnet);
        const defaultRoute = next.routes.find((r) => r.destination === 'default');
        const gwIp = defaultRoute?.gateway;
        const gwOk =
          !peer.requiresGateway ||
          (Boolean(gwIp) && gwIp === peer.gatewayIp && inSubnet(gwIp!, localCidr));

        if (peer.requiresGateway) {
          if (gwOk && inSubnet(primaryNic.ipv4.address, peer.subnet)) {
            pingOk = true;
          } else {
            pingOk = false;
            fail(
              !defaultRoute
                ? `ping: connect: Network is unreachable (нет default route для ${targetIp})`
                : !inSubnet(defaultRoute.gateway ?? '', localCidr)
                ? `ping: шлюз ${defaultRoute.gateway} недостижим из локальной подсети ${localCidr} — проверьте маску!`
                : `ping: ${targetIp} недоступен через шлюз ${defaultRoute.gateway} (ожидался ${peer.gatewayIp})`
            );
          }
        } else if (sameLocalSubnet) {
          pingOk = true;
        } else {
          pingOk = false;
          fail(`ping: ${targetIp} вне локальной подсети ${localCidr} (несовпадение маски/префикса)`);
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
      } else if (action === 'start' || action === 'restart') {
        if (svc.configPath && svc.requiredConfigMode) {
          const cfg = next.vfs[svc.configPath];
          if (!cfg || cfg.mode !== svc.requiredConfigMode) {
            svc.status = 'failed';
            fail(
              `Job for ${svc.name}.service failed: небезопасные или неверные права на ${svc.configPath} (сейчас ${cfg?.mode ?? 'нет'}, требуется ${svc.requiredConfigMode}).`
            );
            break;
          }
        }
        svc.status = 'active';
        mutated = true;
        stdout = [`Сервис ${svc.name}.service успешно запущен (${svc.port ? `слушает :${svc.port}` : 'active'}).`];
      } else if (action === 'stop') {
        svc.status = 'inactive';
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

  // Apply simple pipe filters (`| grep <text>`, `| head`, `| tail`)
  if (pipeParts.length > 1 && exitCode === 0) {
    for (let i = 1; i < pipeParts.length; i += 1) {
      const pTokens = pipeParts[i].split(/\s+/);
      if (pTokens[0] === 'grep' && pTokens[1]) {
        const q = pTokens[1].replace(/^['"]|['"]$/g, '').toLowerCase();
        stdout = stdout.filter((l) => l.toLowerCase().includes(q));
      } else if (pTokens[0] === 'head') {
        stdout = stdout.slice(0, 8);
      } else if (pTokens[0] === 'tail') {
        stdout = stdout.slice(-8);
      }
    }
  }

  return {
    nextState: next,
    result: { stdout, stderr, exitCode, mutated, pingTarget, pingOk },
  };
}

const NODE_PASSPORT_CONTENT = 'HOSTNAME=training-node\nASSET_ID=NETOPS-042\nROLE=Учебный сервер';

export const LINUX_SCENARIO_CATALOG: readonly LinuxScenarioSpec[] = [
  {
    id: 'linux-foundations-inventory',
    revision: 1,
    title: 'Первый вход в Linux: паспорт узла',
    subtitle: 'Стажёр · навигация, чтение файлов и перенаправление вывода',
    difficulty: 1,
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
  {
    id: 'linux-lab-report-console',
    revision: 1,
    title: 'Права доступа и бит прохода каталога (+x)',
    subtitle: 'Совместим с PR #19 · POSIX VFS',
    difficulty: 1,
    compatNote: 'Сохраняет канонический scenario.id = linux-lab-report-console из PR #19, но работает поверх полноценной VFS.',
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
  {
    id: 'linux-net-interface-routing',
    revision: 1,
    title: 'Восстановление сетевого стека: интерфейс, маска и шлюз',
    subtitle: 'ip link · ip addr · ip route · ping',
    difficulty: 2,
    description:
      'Сервер app-01 потерял связь со шлюзом 10.10.20.1 и внешним мониторингом 10.99.0.5. Интерфейс eth0 выключен и имеет неверную маску /28 вместо /24, а маршрут по умолчанию отсутствует. Поднимите интерфейс, замените неверный IPv4-префикс, настройте маршрут по умолчанию и проверьте ping. В iproute2 команда ip route add не перезаписывает существующий default. Для замены используйте ip route replace. Симулятор хранит один IPv4-адрес на интерфейс. На реальном хосте сверяйте адреса после ip addr replace и, если старый префикс остался, удаляйте только его через ip addr del. При удалённой работе сначала обеспечьте резервный доступ.',
    hint: 'Выполните: ip link set eth0 up → ip addr replace 10.10.20.15/24 dev eth0 → ip route replace default via 10.10.20.1 dev eth0 → ping 10.99.0.5',
    suggestedCommands: ['ip -br a', 'ip r', 'ip link set eth0 up', 'ip addr replace 10.10.20.15/24 dev eth0', 'ip route replace default via 10.10.20.1 dev eth0', 'ping 10.99.0.5'],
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
          content: 'Целевая схема VLAN 20:\n  IP хоста: 10.10.20.15/24\n  Шлюз:     10.10.20.1\n  Мониторинг: 10.99.0.5',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        { name: 'eth0', mac: '02:42:0a:0a:14:0f', adminUp: false, ipv4: { address: '10.10.20.15', prefix: 28 }, mtu: 1500 },
      ],
      routes: [{ destination: '10.10.20.0/28', dev: 'eth0', scope: 'link' }],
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
        label: 'Назначен адрес 10.10.20.15/24 на eth0',
        check: (s) => {
          const i = s.interfaces.find((x) => x.name === 'eth0');
          return i?.ipv4?.address === '10.10.20.15' && i?.ipv4?.prefix === 24;
        },
      },
      {
        id: 'default-route',
        label: 'Настроен default route через 10.10.20.1',
        check: (s) => s.routes.some((r) => r.destination === 'default' && r.gateway === '10.10.20.1'),
      },
      {
        id: 'ping-monitoring',
        label: 'Подтверждена связность ping 10.99.0.5',
        check: (s) => s.flags.successfulPings.includes('10.99.0.5'),
      },
    ],
  },
  {
    id: 'linux-systemd-service-incident',
    revision: 1,
    title: 'Инцидент сервиса: systemd, права конфига и сокет :8080',
    subtitle: 'systemctl · ss -tulpn · chmod · логи',
    difficulty: 2,
    description:
      'API-сервис netops-api упал после обновления: порт 8080 не слушается. Проверьте статус через systemctl и сокеты через ss -tulpn, найдите причину в правах файла /etc/netops/api.conf (слишком открытые права 0666 вместо 0640), исправьте права и запустите сервис.',
    hint: 'systemctl status netops-api → ls -la /etc/netops → chmod 0640 /etc/netops/api.conf → systemctl start netops-api → ss -tulpn',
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
          content: '[ERROR] Refusing to start: /etc/netops/api.conf is world-writable (0666). Expected 0640.',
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
          errorHint: 'См. /var/log/netops-api.log — проверьте права файла конфигурации',
        },
      ],
      logs: ['systemd: netops-api.service entered failed state.'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'api-conf-mode-0640',
        label: 'Права /etc/netops/api.conf приведены к 0640',
        check: (s) => s.vfs['/etc/netops/api.conf']?.mode === '0640',
      },
      {
        id: 'netops-api-active',
        label: 'Сервис netops-api запущен и слушает TCP :8080',
        check: (s) => s.services.find((svc) => svc.name === 'netops-api')?.status === 'active',
      },
    ],
  },
  {
    id: 'linux-cross-topology-vlan',
    revision: 1,
    title: 'Сквозная диагностика: Linux-хост + Cisco SW1 в общей топологии',
    subtitle: 'Межлабораторный мост · Linux + Switch L2',
    difficulty: 3,
    linkedSwitchScenario: true,
    description:
      'Два Linux-хоста (app-01 и db-01) подключены к Cisco-коммутатору SW1. На app-01 интерфейс eth0 выключен, а на SW1 порт Fa0/1 находится в VLAN 1 вместо VLAN 10. Исправьте Linux-хост в терминале И переключитесь на вкладку SW1 (CLI), чтобы поднять VLAN 10 — затем проверьте сквозной ping 10.10.10.20!',
    hint: '1) На app-01: ip link set eth0 up. 2) Нажмите «Консоль SW1 (Cisco IOS)»: en → conf t → vlan 10 → int fa0/1 → switchport mode access → switchport access vlan 10 → no sh. 3) Вернитесь на app-01: ping 10.10.10.20.',
    suggestedCommands: ['ip -br a', 'ip link set eth0 up', 'ping 10.10.10.20'],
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
        check: (s) => s.flags.successfulPings.includes('10.10.10.20'),
      },
    ],
  },
];

export function buildLinuxObservation(
  scenario: LinuxScenarioSpec,
  state: LinuxHostState,
  attemptId: string,
  resetIndex: number
): { observation: LabObservation; goalResults: { id: string; label: string; passed: boolean }[] } {
  const goalResults = scenario.goals.map((g) => ({
    id: g.id,
    label: g.label,
    passed: g.check(state),
  }));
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
      interfaces: state.interfaces.map((i) => ({ name: i.name, up: i.adminUp, ip: i.ipv4 })),
      routes: state.routes,
      services: state.services.map((s) => ({ name: s.name, status: s.status })),
    },
  };
}
