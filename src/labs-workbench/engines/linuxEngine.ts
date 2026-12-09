import {
  executeConfigSafeEditCommand, trackConfigSafeEditCommand, LINUX_CONFIG_SAFE_EDIT_SCENARIO,
  type LinuxConfigSafeEditState,
} from './linuxConfigSafeEdit';
import {
  executeFileWriteInodesCommand, trackFileWriteInodesCommand, LINUX_FILE_WRITE_INODES_SCENARIO,
  type LinuxFileWriteInodesState,
} from './linuxFileWriteInodes';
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

import { runLinuxDocker85, type LinuxDocker85State } from './linuxDocker85';
import { runLinuxCapstone101, type LinuxCapstone101State } from './linuxCapstone101';
import { runLinuxCompose86, type LinuxCompose86State } from './linuxCompose86';
import { runLinuxDeploy, type LinuxDeployState } from './linuxDeploy';
import type { ContractRef, LabObservation, LabSnapshot } from '../core/labCoreContract';
import { LINUX_LOG_PIPELINE_COMMANDS, runLinuxLogPipeline, type LinuxLogPipelineState } from './linuxLogPipeline';
import { BACKUP_SCRIPT_PATH, backupNodeExecutable, backupScriptRepaired, simulateBackupScript, type LinuxBackupScriptState } from './linuxBackupScript';
import { LINUX_TRACK8_AUTOMATION_SCENARIOS } from './linuxAutomationScenarios';
import { LINUX_GIT_83_SCENARIO } from './linuxGitScenario';
import { LINUX_DEPLOY_SCENARIO } from './linuxDeployScenario';
import { LINUX_DOCKER85_SCENARIO } from './linuxDocker85Scenario';
import { LINUX_COMPOSE_86_SCENARIO } from './linuxCompose86Scenario';
import { LINUX_CAPSTONE_101_SCENARIO } from './linuxCapstone101Scenario';
import { LINUX_CAPSTONE_102_SCENARIO } from './linuxCapstone102';
import { LINUX_IPSEC_93_SCENARIO, LINUX_TRACK7_VPN_SCENARIOS } from './linuxVpnScenarios';

import { runLinuxGit, type LinuxGitState } from './linuxGitEngine';

import { CAPSTONE_102_IP, capstone102ClientRoute, capstone102LinuxReady, type Capstone102State } from './linuxCapstone102';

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

export interface LinuxDnsConfig {
  /** Working upstream DNS server IP -> hostname-to-IPv4 zone table */
  readonly servers: Record<string, Record<string, string>>;
  /** Unreachable / dead DNS server IPs (UDP/53 timeout) */
  readonly deadServers?: readonly string[];
}

export interface LinuxSshState {
  readonly remoteUser: string;
  readonly sshDir: string;
  readonly authorizedKeysPath: string;
  runningPort: number;
  runningPermitRootLogin: string;
  runningPasswordAuth: string;
  runningPubkeyAuth: string;
  validatedConfigContent?: string;
  reloadedWithoutTest?: boolean;
  lockedOut?: boolean;
  lockoutReason?: string;
}

export interface LinuxIptablesNatRule {
  chain: 'POSTROUTING' | 'PREROUTING' | 'OUTPUT';
  source?: string;
  outInterface?: string;
  target: 'MASQUERADE' | 'SNAT' | 'ACCEPT' | 'DROP';
  pkts: number;
  bytes: number;
}

export interface LinuxNatState {
  ipForward: 0 | 1;
  natRules: LinuxIptablesNatRule[];
  lanNatVerified?: boolean;
}

export interface LinuxSudoersState {
  readonly targetUser: string;
  readonly allowedCommand: string;
  readonly deniedSampleCommand: string;
  readonly baseEtcSudoers: string;
  validatedFiles: Record<string, string>;
  testedAllowedOk?: boolean;
  testedDeniedOk?: boolean;
}

export interface LinuxSchedulerState {
  readonly timerUnit: string;
  readonly serviceUnit: string;
  readonly scriptPath: string;
  readonly artifactPath: string;
  timerEnabled: boolean;
  timerActive: boolean;
  loadedUnitSnapshots: Record<string, string>;
  lastRunOk?: boolean;
  lastRunError?: string;
  journalEntries: string[];
  timersListed?: boolean;
  journalCheckedAfterSuccess?: boolean;
}

export interface LinuxLvmDisk {
  readonly name: string;
  readonly path: string;
  readonly sizeGb: number;
  pv: boolean;
  vg?: string;
}

export interface LinuxLvmVg {
  readonly name: string;
  pvs: string[];
  sizeGb: number;
  freeGb: number;
}

export interface LinuxLvmLv {
  readonly vg: string;
  readonly name: string;
  readonly path: string;
  readonly mapperPath: string;
  readonly mountpoint: string;
  readonly fstype: 'ext4' | 'xfs';
  lvSizeGb: number;
  fsSizeGb: number;
  readonly usedGb: number;
}

export interface LinuxLvmState {
  disks: LinuxLvmDisk[];
  vgs: Record<string, LinuxLvmVg>;
  lvs: Record<string, LinuxLvmLv>;
  dangerousBlocked?: string;
  wrongFsToolUsed?: boolean;
  verifiedLvsAfterExtend?: boolean;
  verifiedDfAfterResize?: boolean;
}


const DANGEROUS_SUDO_BINS = new Set([
  'vim', 'vi', 'nano', 'less', 'more', 'bash', 'sh', 'zsh',
  'dash', 'python', 'python3', 'perl', 'awk', 'find', 'env', 'su', 'sudo',
]);

export function evaluateSudoersPolicy(state: LinuxHostState): {
  directEtcEdited: boolean;
  dropinPath?: string;
  dropinMode?: string;
  modeOk: boolean;
  ownerOk: boolean;
  syntaxOk: boolean;
  syntaxError?: string;
  excessiveAll: boolean;
  dangerousShellBin?: string;
  wildcardSystemctl: boolean;
  allowsTargetCmd: boolean;
  validatedFresh: boolean;
  safePolicyReady: boolean;
} {
  const s = state.sudoers;
  if (!s) {
    return {
      directEtcEdited: false,
      modeOk: false,
      ownerOk: false,
      syntaxOk: false,
      excessiveAll: false,
      wildcardSystemctl: false,
      allowsTargetCmd: false,
      validatedFresh: false,
      safePolicyReady: false,
    };
  }
  const etcContent = state.vfs['/etc/sudoers']?.content ?? '';
  const directEtcEdited = etcContent.trim() !== s.baseEtcSudoers.trim();
  const dropinPaths = Object.keys(state.vfs)
    .filter((k) => {
      if (!k.startsWith('/etc/sudoers.d/')) return false;
      const name = k.slice('/etc/sudoers.d/'.length);
      if (!name || name.includes('/') || name === 'README' || name.includes('.') || name.endsWith('~')) return false;
      return state.vfs[k].kind === 'file';
    })
    .sort();

  const dropinPath = dropinPaths[0];
  if (!dropinPath) {
    return {
      directEtcEdited,
      modeOk: false,
      ownerOk: false,
      syntaxOk: false,
      excessiveAll: false,
      wildcardSystemctl: false,
      allowsTargetCmd: false,
      validatedFresh: false,
      safePolicyReady: false,
    };
  }

  const node = state.vfs[dropinPath];
  const modeOk = node.mode === '0440' || node.mode === '0400';
  const ownerOk = node.owner === 'root' && node.group === 'root';
  const rawLines = (node.content ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

  let syntaxOk = rawLines.length > 0;
  let syntaxError: string | undefined = rawLines.length === 0 ? `${dropinPath}: файл пуст` : undefined;
  let excessiveAll = false;
  let dangerousShellBin: string | undefined;
  let wildcardSystemctl = false;
  let allowsTargetCmd = false;
  let hasExtraUnauthorizedCmd = false;

  const lineRe = /^([a-zA-Z0-9_%-]+)\s+([a-zA-Z0-9_.*-]+)\s*=\s*\(([^)]+)\)\s*(?:(NOPASSWD|PASSWD):\s*)?(.+)$/;
  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i];
    const m = line.match(lineRe);
    if (!m) {
      syntaxOk = false;
      syntaxError = `${dropinPath}: syntax error near line ${i + 1}: "${line}"`;
      break;
    }
    const [, userSpec, , , , cmdListRaw] = m;
    const cmds = cmdListRaw.split(',').map((c) => c.trim()).filter(Boolean);
    for (const c of cmds) {
      const normalized = c.replace(/\s+/g, ' ');
      if (normalized === 'ALL' || /\bALL\b/.test(normalized)) {
        excessiveAll = true;
        continue;
      }
      const firstTok = normalized.split(' ')[0];
      const binName = firstTok.includes('/') ? firstTok.slice(firstTok.lastIndexOf('/') + 1) : firstTok;
      if (DANGEROUS_SUDO_BINS.has(binName)) {
        dangerousShellBin = binName;
        continue;
      }
      if (/systemctl/.test(binName)) {
        if (
          normalized === '/usr/bin/systemctl restart nginx' ||
          normalized === '/bin/systemctl restart nginx'
        ) {
          if (userSpec === s.targetUser) allowsTargetCmd = true;
        } else {
          wildcardSystemctl = true;
        }
        continue;
      }
      hasExtraUnauthorizedCmd = true;
    }
  }

  const validatedFresh = Boolean(dropinPath && s.validatedFiles[dropinPath] === (node.content ?? ''));
  const safePolicyReady =
    !directEtcEdited &&
    modeOk &&
    ownerOk &&
    syntaxOk &&
    !excessiveAll &&
    !dangerousShellBin &&
    !wildcardSystemctl &&
    !hasExtraUnauthorizedCmd &&
    allowsTargetCmd;

  return {
    directEtcEdited,
    dropinPath,
    dropinMode: node.mode,
    modeOk,
    ownerOk,
    syntaxOk,
    syntaxError,
    excessiveAll,
    dangerousShellBin,
    wildcardSystemctl,
    allowsTargetCmd,
    validatedFresh,
    safePolicyReady,
  };
}

export function evaluateSchedulerConfig(state: LinuxHostState, useLoadedSnapshot = false): {
  timerExists: boolean;
  serviceExists: boolean;
  pairedServiceName?: string;
  needsDaemonReload: boolean;
  execStartAbsolute: boolean;
  execStartTarget?: string;
  pathSafe: boolean;
  artifactAbsolute: boolean;
  configReady: boolean;
  firstError?: string;
} {
  const sc = state.scheduler;
  if (!sc) {
    return {
      timerExists: false,
      serviceExists: false,
      needsDaemonReload: false,
      execStartAbsolute: false,
      pathSafe: false,
      artifactAbsolute: false,
      configReady: false,
    };
  }
  const timerPath = `/etc/systemd/system/${sc.timerUnit}`;
  const timerNode = state.vfs[timerPath];
  const timerExists = Boolean(timerNode && timerNode.kind === 'file');
  const timerContent = timerNode?.content ?? '';
  const unitMatch = timerContent.match(/^\s*Unit\s*=\s*(\S+)/m);
  const pairedServiceName = unitMatch ? unitMatch[1] : sc.timerUnit.replace(/\.timer$/, '.service');
  const servicePath = `/etc/systemd/system/${pairedServiceName}`;
  const serviceNode = state.vfs[servicePath];
  const serviceExists = Boolean(serviceNode && serviceNode.kind === 'file');

  const needsDaemonReload =
    (timerExists && sc.loadedUnitSnapshots[timerPath] !== timerContent) ||
    (serviceExists && sc.loadedUnitSnapshots[servicePath] !== (serviceNode?.content ?? ''));

  const activeServiceContent = useLoadedSnapshot ? (sc.loadedUnitSnapshots[servicePath] ?? '') : (serviceNode?.content ?? '');
  const execMatch = activeServiceContent.match(/^\s*ExecStart\s*=\s*(.+)$/m);
  const execStartTarget = execMatch ? execMatch[1].trim().split(/\s+/)[0] : undefined;
  const execStartAbsolute = Boolean(execStartTarget && execStartTarget.startsWith('/') && execStartTarget === sc.scriptPath);

  const scriptContent = state.vfs[sc.scriptPath]?.content ?? '';
  const hasEnvPathInUnit = /^\s*Environment\s*=\s*["']?PATH=[^\n]*\/usr\/local\/bin/m.test(activeServiceContent);
  const hasPathInScript = /^\s*(?:export\s+)?PATH\s*=.*\/usr\/local\/bin/m.test(scriptContent);
  const usesAbsProbe = /\/usr\/local\/bin\/netops-probe\b/.test(scriptContent);
  const pathSafe = Boolean(usesAbsProbe || hasEnvPathInUnit || hasPathInScript);

  const writesAbsArtifact = scriptContent.includes(sc.artifactPath);
  const hasRelativeStamp = /(?:>|>>)\s*health\.stamp\b/.test(scriptContent);
  const artifactAbsolute = writesAbsArtifact && !hasRelativeStamp;

  let firstError: string | undefined;
  if (!timerExists) firstError = `Юнит таймера ${sc.timerUnit} отсутствует.`;
  else if (!serviceExists) firstError = `Таймер ${sc.timerUnit} ссылается на отсутствующий сервис ${pairedServiceName} (нет парного .service).`;
  else if (!execStartAbsolute) firstError = `Относительный или неверный путь ExecStart=${execStartTarget ?? '(пусто)'} в ${pairedServiceName}: укажите абсолютный путь ${sc.scriptPath}.`;
  else if (!pathSafe) firstError = `Сбой окружения (PATH): фоновый запуск не видит netops-probe в /usr/local/bin — укажите абсолютный путь /usr/local/bin/netops-probe или задайте PATH в скрипте / Environment=PATH= в .service.`;
  else if (!artifactAbsolute) firstError = `Относительный путь артефакта в ${sc.scriptPath}: перенаправьте вывод в абсолютный путь ${sc.artifactPath}.`;

  const configReady = timerExists && serviceExists && execStartAbsolute && pathSafe && artifactAbsolute;
  return {
    timerExists,
    serviceExists,
    pairedServiceName,
    needsDaemonReload,
    execStartAbsolute,
    execStartTarget,
    pathSafe,
    artifactAbsolute,
    configReady,
    firstError,
  };
}

export function isBridgeL3Ready(state: LinuxHostState): {
  eth20Up: boolean;
  hasSlash24: boolean;
  hasStaleSlash28: boolean;
  hasIpConflict: boolean;
  gwOk: boolean;
  ready: boolean;
} {
  const v20 = state.interfaces.find((i) => i.name === 'eth0.20' && i.vlanId === 20);
  const eth20Up = Boolean(v20 && isLinuxInterfaceOperUp(v20, state.interfaces));
  const addrs = v20 ? getInterfaceIpv4List(v20) : [];
  const hasSlash24 = addrs.some((a) => a.address === '10.20.20.10' && a.prefix === 24);
  const hasStaleSlash28 = addrs.some((a) => a.prefix === 28);
  const hasIpConflict = addrs.some((a) => a.address === '10.20.20.1' || a.address === '10.20.20.20');
  const def = state.routes.find((r) => r.destination === 'default');
  const gwOk = Boolean(def && def.gateway === '10.20.20.1' && def.dev === 'eth0.20');
  return {
    eth20Up,
    hasSlash24,
    hasStaleSlash28,
    hasIpConflict,
    gwOk,
    ready: Boolean(v20?.adminUp && hasSlash24 && !hasStaleSlash28 && !hasIpConflict && addrs.length === 1 && gwOk),
  };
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
  packetSize?: number;
  pmtuMode?: string;
  error?: string;
}

function parsePingArgs(args: string[]): ParsedPingArgs {
  let count = 2;
  let sourceIface: string | undefined;
  let packetSize: number | undefined;
  let pmtuMode: string | undefined;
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
        } else if (shortFlag === '-s') {
          if (!/^\d+$/.test(val)) {
            return { count, error: `ping: invalid packet size: '${val}'` };
          }
          packetSize = Number(val);
        } else if (shortFlag === '-M') {
          pmtuMode = val.toLowerCase();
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
  return { target, count, sourceIface, packetSize, pmtuMode };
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

function parseResolvNameservers(state: LinuxHostState): string[] {
  const resolv = state.vfs['/etc/resolv.conf'];
  if (!resolv?.content) return [];
  const servers: string[] = [];
  for (const line of resolv.content.split('\n')) {
    const cleaned = line.replace(/#.*$/, '').trim();
    const m = cleaned.match(/^nameserver\s+(\d+\.\d+\.\d+\.\d+)$/i);
    if (m) servers.push(m[1]);
  }
  return servers;
}

function findEtcHostsIp(state: LinuxHostState, host: string): string | null {
  const hostsFile = state.vfs['/etc/hosts'];
  if (!hostsFile?.content) return null;
  const needle = host.toLowerCase();
  for (const line of hostsFile.content.split('\n')) {
    const cleaned = line.replace(/#.*$/, '').trim();
    if (!cleaned) continue;
    const parts = cleaned.split(/\s+/);
    if (parts.length >= 2 && parts.slice(1).some((a) => a.toLowerCase() === needle)) {
      return parts[0];
    }
  }
  return null;
}

function hasEtcHostsMapping(state: LinuxHostState, ip: string, host: string): boolean {
  const hostsFile = state.vfs['/etc/hosts'];
  if (!hostsFile?.content) return false;
  const needle = host.toLowerCase();
  for (const line of hostsFile.content.split('\n')) {
    const cleaned = line.replace(/#.*$/, '').trim();
    if (!cleaned) continue;
    const parts = cleaned.split(/\s+/);
    if (parts.length >= 2 && parts[0] === ip && parts.slice(1).some((a) => a.toLowerCase() === needle)) {
      return true;
    }
  }
  return false;
}

function queryDnsServer(
  state: LinuxHostState,
  hostname: string,
  serverIp: string
): { status: 'NOERROR' | 'NXDOMAIN' | 'TIMEOUT'; ip?: string; server: string } {
  const cleanName = hostname.replace(/\.$/, '').toLowerCase();
  if (!state.dns) {
    return { status: 'TIMEOUT', server: serverIp };
  }
  const zone = state.dns.servers[serverIp];
  if (!zone) {
    return { status: 'TIMEOUT', server: serverIp };
  }
  const ip = zone[cleanName];
  if (ip) {
    return { status: 'NOERROR', ip, server: serverIp };
  }
  return { status: 'NXDOMAIN', server: serverIp };
}

interface ParsedSshdConfig {
  valid: boolean;
  error?: string;
  port: number;
  permitRootLogin: string;
  passwordAuth: string;
  pubkeyAuth: string;
  strictModes: string;
}

function parseSshdConfig(content: string): ParsedSshdConfig {
  const res: ParsedSshdConfig = {
    valid: true,
    port: 22,
    permitRootLogin: 'prohibit-password',
    passwordAuth: 'yes',
    pubkeyAuth: 'yes',
    strictModes: 'yes',
  };
  const seen = new Set<string>();
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const cleaned = lines[i].replace(/#.*$/, '').trim();
    if (!cleaned) continue;
    const parts = cleaned.split(/\s+/);
    if (parts.length < 2) {
      return { ...res, valid: false, error: `/etc/ssh/sshd_config line ${i + 1}: missing argument for '${parts[0]}'` };
    }
    const key = parts[0].toLowerCase();
    const val = parts[1].toLowerCase();
    if (key === 'port') {
      if (!/^\d+$/.test(val) || Number(val) < 1 || Number(val) > 65535) {
        return { ...res, valid: false, error: `/etc/ssh/sshd_config line ${i + 1}: Bad port '${parts[1]}'` };
      }
      if (!seen.has('port')) {
        res.port = Number(val);
        seen.add('port');
      }
    } else if (key === 'permitrootlogin') {
      if (!['yes', 'no', 'prohibit-password', 'without-password'].includes(val)) {
        return { ...res, valid: false, error: `/etc/ssh/sshd_config line ${i + 1}: unsupported PermitRootLogin option '${parts[1]}'` };
      }
      if (!seen.has('permitrootlogin')) {
        res.permitRootLogin = val;
        seen.add('permitrootlogin');
      }
    } else if (key === 'passwordauthentication') {
      if (val !== 'yes' && val !== 'no') {
        return { ...res, valid: false, error: `/etc/ssh/sshd_config line ${i + 1}: unsupported PasswordAuthentication option '${parts[1]}'` };
      }
      if (!seen.has('passwordauthentication')) {
        res.passwordAuth = val;
        seen.add('passwordauthentication');
      }
    } else if (key === 'pubkeyauthentication') {
      if (val !== 'yes' && val !== 'no') {
        return { ...res, valid: false, error: `/etc/ssh/sshd_config line ${i + 1}: unsupported PubkeyAuthentication option '${parts[1]}'` };
      }
      if (!seen.has('pubkeyauthentication')) {
        res.pubkeyAuth = val;
        seen.add('pubkeyauthentication');
      }
    } else if (key === 'strictmodes') {
      if (val !== 'yes' && val !== 'no') {
        return { ...res, valid: false, error: `/etc/ssh/sshd_config line ${i + 1}: unsupported StrictModes option '${parts[1]}'` };
      }
      if (!seen.has('strictmodes')) {
        res.strictModes = val;
        seen.add('strictmodes');
      }
    } else if (
      [
        'listenaddress',
        'protocol',
        'usepam',
        'x11forwarding',
        'allowusers',
        'allowgroups',
        'maxauthtries',
        'subsystem',
        'include',
        'challengeresponseauthentication',
        'kbdinteractiveauthentication',
        'authorizedkeysfile',
      ].includes(key)
    ) {
      // Valid OpenSSH directive
    } else {
      return { ...res, valid: false, error: `/etc/ssh/sshd_config line ${i + 1}: Bad configuration option: ${parts[0]}` };
    }
  }
  return res;
}

function checkSshKeyPermissions(state: LinuxHostState): {
  dirOk: boolean;
  fileOk: boolean;
  ownerOk: boolean;
  strictModesOk: boolean;
  dirMode?: string;
  fileMode?: string;
} {
  const ssh = state.sshHardening;
  if (!ssh) return { dirOk: false, fileOk: false, ownerOk: false, strictModesOk: false };
  const dir = state.vfs[ssh.sshDir];
  const file = state.vfs[ssh.authorizedKeysPath];
  const dirOk = Boolean(dir && dir.kind === 'dir' && dir.mode === '0700');
  const fileOk = Boolean(file && file.kind === 'file' && file.mode === '0600' && (file.content?.trim().length ?? 0) > 0);
  const ownerOk = Boolean(
    dir &&
      file &&
      dir.owner === ssh.remoteUser &&
      dir.group === ssh.remoteUser &&
      file.owner === ssh.remoteUser &&
      file.group === ssh.remoteUser
  );
  return {
    dirOk,
    fileOk,
    ownerOk,
    strictModesOk: dirOk && fileOk && ownerOk,
    dirMode: dir?.mode,
    fileMode: file?.mode,
  };
}

function parseSysctlIpForwardFromContent(content: string): 0 | 1 | null {
  let found: 0 | 1 | null = null;
  for (const line of content.split('\n')) {
    const cleaned = line.replace(/#.*$/, '').trim();
    const m = cleaned.match(/^net\.ipv4\.ip_forward\s*=\s*([01])$/);
    if (m) found = m[1] === '1' ? 1 : 0;
  }
  return found;
}

function isIpForwardPersisted(state: LinuxHostState): boolean {
  let value: 0 | 1 | null = null;
  const mainConf = state.vfs['/etc/sysctl.conf'];
  if (mainConf?.kind === 'file' && mainConf.content) {
    const v = parseSysctlIpForwardFromContent(mainConf.content);
    if (v !== null) value = v;
  }
  const dropIns = Object.keys(state.vfs)
    .filter((p) => /^\/etc\/sysctl\.d\/[^/]+\.conf$/.test(p) && state.vfs[p].kind === 'file')
    .sort();
  for (const p of dropIns) {
    const v = parseSysctlIpForwardFromContent(state.vfs[p].content ?? '');
    if (v !== null) value = v;
  }
  return value === 1;
}

function splitSedExpressions(script: string): string[] {
  const out: string[] = [];
  let current = '';
  let inSubst = false;
  let delim = '';
  let delimCount = 0;
  for (let i = 0; i < script.length; i += 1) {
    const ch = script[i];
    if (ch === '\\' && i + 1 < script.length) {
      current += ch + script[i + 1];
      i += 1;
      continue;
    }
    if (!inSubst && current.trim() === '' && ch === 's' && i + 1 < script.length && !/[a-zA-Z0-9\s]/.test(script[i + 1])) {
      inSubst = true;
      delim = script[i + 1];
      delimCount = 0;
      current += ch + delim;
      i += 1;
      continue;
    }
    if (inSubst && ch === delim) {
      delimCount += 1;
      current += ch;
      if (delimCount >= 2) {
        inSubst = false;
      }
      continue;
    }
    if (!inSubst && ch === ';') {
      if (current.trim()) out.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

function applySedExpressions(
  inputLines: string[],
  rawExpressions: string[],
  quiet = false
): { lines?: string[]; error?: string } {
  const expressions = rawExpressions.flatMap((e) => splitSedExpressions(e));
  if (expressions.length === 0) {
    return { error: 'sed: не указано выражение (например: s/old/new/ или /pattern/d)' };
  }
  let lines = [...inputLines];
  for (const expr of expressions) {
    // Delete command: /pattern/d
    const delMatch = expr.match(/^\/(.+)\/d$/);
    if (delMatch) {
      try {
        const re = new RegExp(delMatch[1]);
        lines = lines.filter((l) => !re.test(l));
      } catch {
        return { error: `sed: некорректное регулярное выражение '${expr}'` };
      }
      continue;
    }
    // Substitution command: s<delim>pat<delim>rep<delim>[flags]
    if (expr.startsWith('s') && expr.length >= 4) {
      const delim = expr[1];
      const parts: string[] = [];
      let buf = '';
      for (let i = 2; i < expr.length; i += 1) {
        if (expr[i] === '\\' && i + 1 < expr.length && expr[i + 1] === delim) {
          buf += delim;
          i += 1;
          continue;
        }
        if (expr[i] === delim && parts.length < 2) {
          parts.push(buf);
          buf = '';
          continue;
        }
        buf += expr[i];
      }
      parts.push(buf);
      if (parts.length !== 3) {
        return { error: `sed: незавершённая команда подстановки '${expr}'` };
      }
      const [pattern, replacement, flagsStr] = parts;
      const flags = (flagsStr.includes('g') ? 'g' : '') + (flagsStr.includes('i') || flagsStr.includes('I') ? 'i' : '');
      try {
        const re = new RegExp(pattern, flags);
        if (quiet && flagsStr.includes('p')) {
          const out: string[] = [];
          for (const l of lines) {
            if (re.test(l)) {
              re.lastIndex = 0;
              out.push(l.replace(re, replacement));
            }
          }
          lines = out;
        } else {
          lines = lines.map((l) => l.replace(re, replacement));
        }
      } catch {
        return { error: `sed: некорректное регулярное выражение '${pattern}'` };
      }
      continue;
    }
    return { error: `sed: неподдерживаемая команда '${expr}' (поддерживаются s/a/b/[g] и /pattern/d)` };
  }
  return { lines };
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
  ports?: readonly number[];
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
  capstone102?: Capstone102State;
  readonly hostname: string;
  readonly user: string;
  readonly groups: readonly string[];
  cwd: string;
  vfs: Record<string, VfsNode>;
  interfaces: LinuxInterface[];
  routes: LinuxRoute[];
  services: LinuxService[];
  firewall?: LinuxUfwState;
  dns?: LinuxDnsConfig;
  sshHardening?: LinuxSshState;
  nat?: LinuxNatState;
  sudoers?: LinuxSudoersState;
  scheduler?: LinuxSchedulerState;
  lvm?: LinuxLvmState;
  webProxy?: LinuxWebProxyState;
  squid?: LinuxSquidState;
  wireguard?: LinuxWireGuardState;
  ipsec?: LinuxIpsecState;
  filterForwardPolicy?: 'ACCEPT' | 'DROP';
  filterRules?: LinuxIptablesFilterRule[];
  mangleRules?: LinuxIptablesMangleRule[];
  readOnlyNet?: boolean;
  backupScript?: LinuxBackupScriptState;
  configSafeEdit?: LinuxConfigSafeEditState;
  fileWriteInodes?: LinuxFileWriteInodesState;
  gitLab?: LinuxGitState;
  automationLog?: LinuxLogPipelineState;
  deploy?: LinuxDeployState;
  compose86?: LinuxCompose86State;
  capstone101?: LinuxCapstone101State;
  docker85?: LinuxDocker85State;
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
    readOnlyViolation?: string;
  };
}

export interface LinuxWebProxyState {
  readonly mode: 'reverse-proxy' | 'incident-502-504' | 'https-tls';
  readonly nginxConfPath: string;
  loadedNginxConf: string;
  testedNginxConf?: string;
  reloadedWithoutTest?: boolean;
  blindRestartAttempted?: boolean;
  curlReproducedStart?: boolean;
  curlDirectBackendOnly?: boolean;
  curlVerifiedProxyOk?: boolean;
  curlVerifiedOrdersOk?: boolean;
  curlVerifiedReportsOk?: boolean;
  curlVerifiedHttp301?: boolean;
  curlVerifiedHttps200?: boolean;
  inspectedExpiredCert?: boolean;
  inspectedNewCert?: boolean;
  nginxReloadedFresh?: boolean;
}

export interface LinuxSquidState {
  readonly confPath: string;
  loadedConf: string;
  testedConf?: string;
  reloadedWithoutParse?: boolean;
  squidReloadedFresh?: boolean;
  curlReproduced403?: boolean;
  curlDirectWithoutProxy?: boolean;
  curlVerifiedAllowedOk?: boolean;
  curlVerifiedMetadataBlocked?: boolean;
}


export interface LinuxIptablesFilterRule {
  chain: 'INPUT' | 'FORWARD' | 'OUTPUT';
  inInterface?: string;
  outInterface?: string;
  source?: string;
  destination?: string;
  protocol?: string;
  ctstate?: string[];
  target: 'ACCEPT' | 'DROP' | 'REJECT';
  pkts: number;
  bytes: number;
}

export interface LinuxIptablesMangleRule {
  chain: 'PREROUTING' | 'FORWARD' | 'POSTROUTING' | 'OUTPUT';
  inInterface?: string;
  outInterface?: string;
  protocol?: string;
  tcpFlags?: string;
  target: 'TCPMSS';
  clampMssToPmtu?: boolean;
  setMss?: number;
  pkts: number;
  bytes: number;
}

export interface LinuxWireGuardState {
  readonly mode: 's2s-vlsm' | 'mtu-forward';
  readonly iface: string;
  readonly confPath: string;
  readonly expectedPrivateKey: string;
  readonly expectedLocalPublicKey: string;
  readonly expectedPeerPublicKey: string;
  readonly expectedEndpoint: string;
  readonly localTunnelCidr: string;
  readonly peerTunnelIp: string;
  readonly remoteLanCidr: string;
  readonly remoteTestIp: string;
  readonly hqLanCidr: string;
  readonly pathMtu: number;
  loadedConf: string;
  interfaceUp: boolean;
  handshakeEstablished: boolean;
  uselessRestartAttempted?: boolean;
  pmtudReproduced?: boolean;
  httpsVerifiedOk?: boolean;
  largePingVerifiedOk?: boolean;
  smallPingOk?: boolean;
  forwardPolicyOpenedWide?: boolean;
}

export interface LinuxIpsecState {
  readonly confPath: string;
  readonly secretsPath: string;
  readonly connName: string;
  readonly leftIp: string;
  readonly rightIp: string;
  readonly expectedLeftSubnet: string;
  readonly expectedRightSubnet: string;
  readonly expectedPsk: string;
  readonly remoteLanTestIp: string;
  loadedConf: string;
  loadedSecrets: string;
  serviceActive: boolean;
  phase1Up: boolean;
  phase2Up: boolean;
  failureReason?: string;
  pktsEncaps: number;
  pktsDecaps: number;
  inspectedLinuxSide?: boolean;
  inspectedCiscoSide?: boolean;
  verifiedLinuxSa?: boolean;
  verifiedCiscoEncaps?: boolean;
}

export interface ExternalIpsecRuntime {
  phase1Up: boolean;
  phase2Up: boolean;
  failureReason?: string;
  ciscoPolicyOk: boolean;
  ciscoCryptoMapApplied: boolean;
}

export function normalizeLegacyBranchIpv4(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === '10.10.128/26') return '10.10.0.128/26';
  if (trimmed === '10.10.140') return '10.10.0.140';
  return trimmed;
}

export interface ParsedWireGuardConf {
  address?: string;
  listenPort?: number;
  privateKey?: string;
  mtu?: number;
  peerPublicKey?: string;
  endpoint?: string;
  allowedIps: string[];
  persistentKeepalive?: number;
  syntaxErrors: string[];
}

export function parseWireGuardConf(content: string): ParsedWireGuardConf {
  const res: ParsedWireGuardConf = { allowedIps: [], syntaxErrors: [] };
  let section: 'none' | 'interface' | 'peer' = 'none';
  for (const rawLine of content.split('\n')) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    if (/^\[Interface\]$/i.test(line)) {
      section = 'interface';
      continue;
    }
    if (/^\[Peer\]$/i.test(line)) {
      section = 'peer';
      continue;
    }
    const eq = line.indexOf('=');
    if (eq === -1) {
      res.syntaxErrors.push(`Некорректная строка в wg0.conf: ${line}`);
      continue;
    }
    const key = line.slice(0, eq).trim().toLowerCase();
    const val = line.slice(eq + 1).trim();
    if (section === 'interface') {
      if (key === 'address') res.address = val;
      else if (key === 'listenport') res.listenPort = Number(val);
      else if (key === 'privatekey') res.privateKey = val;
      else if (key === 'mtu') res.mtu = Number(val);
    } else if (section === 'peer') {
      if (key === 'publickey') res.peerPublicKey = val;
      else if (key === 'endpoint') res.endpoint = val;
      else if (key === 'allowedips') {
        const items = val
          .split(',')
          .map((x) => normalizeLegacyBranchIpv4(x))
          .filter(Boolean);
        res.allowedIps.push(...items);
      } else if (key === 'persistentkeepalive') {
        res.persistentKeepalive = Number(val);
      }
    }
  }
  return res;
}

export function evaluateWireGuardS2s(wg: LinuxWireGuardState, confContent?: string) {
  const parsed = parseWireGuardConf(confContent ?? wg.loadedConf);
  const addressOk = (parsed.address ?? '').replace(/\s+/g, '') === wg.localTunnelCidr;
  const listenPortOk = parsed.listenPort === 51820;
  const privateKeyOk = parsed.privateKey === wg.expectedPrivateKey;
  const peerPublicKeyOk = parsed.peerPublicKey === wg.expectedPeerPublicKey;
  const keysSwapped =
    parsed.peerPublicKey === wg.expectedLocalPublicKey ||
    parsed.privateKey === wg.expectedPeerPublicKey ||
    parsed.privateKey === wg.expectedLocalPublicKey;
  const endpointOk = parsed.endpoint === wg.expectedEndpoint;
  const hasDefaultZero = parsed.allowedIps.some((c) => c === '0.0.0.0/0' || c === '::/0');
  const hasSlash24Overlap = parsed.allowedIps.some((c) => c === '10.10.0.0/24' || c === '10.10.0.0/16');
  const hasPeerTunnel = parsed.allowedIps.some((c) => c === `${wg.peerTunnelIp}/32` || c === '10.255.0.0/30');
  const hasRemoteLan = parsed.allowedIps.some((c) => c === wg.remoteLanCidr);
  const onlyPeerTunnel = hasPeerTunnel && !hasRemoteLan && !hasDefaultZero && !hasSlash24Overlap;
  const allowedIpsExact = hasPeerTunnel && hasRemoteLan && !hasDefaultZero && !hasSlash24Overlap;
  const handshakeOk = wg.interfaceUp && privateKeyOk && peerPublicKeyOk && endpointOk && !keysSwapped;
  const configComplete = addressOk && listenPortOk && privateKeyOk && peerPublicKeyOk && endpointOk && allowedIpsExact;
  return {
    parsed,
    addressOk,
    listenPortOk,
    privateKeyOk,
    peerPublicKeyOk,
    keysSwapped,
    endpointOk,
    hasDefaultZero,
    hasSlash24Overlap,
    hasPeerTunnel,
    hasRemoteLan,
    onlyPeerTunnel,
    allowedIpsExact,
    handshakeOk,
    configComplete,
  };
}

export function evaluateWireGuardForward(state: LinuxHostState) {
  const policy = state.filterForwardPolicy ?? 'ACCEPT';
  const rules = (state.filterRules ?? []).filter((r) => r.chain === 'FORWARD' && r.target === 'ACCEPT');
  const hasLanToWg = rules.some((r) => {
    const inOk = r.inInterface === 'eth1' || (!r.inInterface && r.source === '10.40.1.0/24');
    const outOk = r.outInterface === 'wg0' || (!r.outInterface && r.destination === '10.40.2.0/24');
    return inOk && outOk;
  });
  const hasWgToLan = rules.some((r) => {
    const inOk = r.inInterface === 'wg0' || (!r.inInterface && r.source === '10.40.2.0/24');
    const outOk = r.outInterface === 'eth1' || (!r.outInterface && r.destination === '10.40.1.0/24');
    return inOk && outOk;
  });
  const hasGlobalEstablished = rules.some(
    (r) =>
      (!r.inInterface || r.inInterface === 'wg0') &&
      (!r.outInterface || r.outInterface === 'eth1') &&
      (r.ctstate ?? []).some((s) => s === 'ESTABLISHED' || s === 'RELATED')
  );
  const returnAllowed = hasWgToLan || hasGlobalEstablished;
  const bidirectionalTargeted = policy === 'DROP' && hasLanToWg && returnAllowed;
  const oneWayOnly = policy === 'DROP' && ((hasLanToWg && !returnAllowed) || (!hasLanToWg && returnAllowed));
  const trafficPermitted = policy === 'ACCEPT' || (hasLanToWg && returnAllowed);
  const insecurePolicyAccept = policy === 'ACCEPT';
  return {
    policy,
    hasLanToWg,
    returnAllowed,
    bidirectionalTargeted,
    oneWayOnly,
    trafficPermitted,
    insecurePolicyAccept,
  };
}

export function evaluateWireGuardMtuFix(state: LinuxHostState) {
  const wgIface = state.interfaces.find((i) => i.name === 'wg0');
  const currentMtu = wgIface?.mtu ?? 1500;
  const pathMtu = state.wireguard?.pathMtu ?? 1420;
  const mtuReduced = currentMtu <= pathMtu && currentMtu >= 1280;
  const mangleRules = state.mangleRules ?? [];
  const hasMssClamp = mangleRules.some(
    (r) =>
      r.chain === 'FORWARD' &&
      r.target === 'TCPMSS' &&
      (r.clampMssToPmtu === true || (r.setMss !== undefined && r.setMss >= 1200 && r.setMss <= 1380))
  );
  return {
    currentMtu,
    pathMtu,
    mtuReduced,
    hasMssClamp,
    pmtudFixedForHttps: mtuReduced || hasMssClamp,
  };
}

export interface ParsedStrongSwanConf {
  connName?: string;
  left?: string;
  leftsubnet?: string;
  right?: string;
  rightsubnet?: string;
  ike?: string;
  esp?: string;
  authby?: string;
  auto?: string;
}

export function parseStrongSwanConf(content: string): ParsedStrongSwanConf {
  const out: ParsedStrongSwanConf = {};
  for (const rawLine of content.split('\n')) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const connM = line.match(/^conn\s+(\S+)/i);
    if (connM && connM[1] !== '%default') {
      out.connName = connM[1];
      continue;
    }
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const k = line.slice(0, eq).trim().toLowerCase();
    const v = line.slice(eq + 1).trim();
    if (k === 'left') out.left = v;
    else if (k === 'leftsubnet') out.leftsubnet = v;
    else if (k === 'right') out.right = v;
    else if (k === 'rightsubnet') out.rightsubnet = v;
    else if (k === 'ike') out.ike = v;
    else if (k === 'esp') out.esp = v;
    else if (k === 'authby') out.authby = v;
    else if (k === 'auto') out.auto = v;
  }
  return out;
}

export function evaluateStrongSwanLocal(ipsec: LinuxIpsecState, diskConf?: string, diskSecrets?: string) {
  const loaded = parseStrongSwanConf(ipsec.loadedConf);
  const onDisk = parseStrongSwanConf(diskConf ?? ipsec.loadedConf);
  const secretsText = diskSecrets ?? ipsec.loadedSecrets;
  const pskOk = secretsText.includes(ipsec.expectedPsk);
  const loadedLeftOk = loaded.left === ipsec.leftIp && loaded.leftsubnet === ipsec.expectedLeftSubnet;
  const loadedRightOk = loaded.right === ipsec.rightIp && loaded.rightsubnet === ipsec.expectedRightSubnet;
  const loadedIkeOk = /aes256/i.test(loaded.ike ?? '') && /sha256/i.test(loaded.ike ?? '') && /modp2048/i.test(loaded.ike ?? '');
  const loadedEspOk = /aes256/i.test(loaded.esp ?? '') && /sha256/i.test(loaded.esp ?? '');
  const diskRightOk = onDisk.rightsubnet === ipsec.expectedRightSubnet;
  const needsReload = diskRightOk && !loadedRightOk;
  return {
    loaded,
    onDisk,
    pskOk,
    loadedLeftOk,
    loadedRightOk,
    loadedIkeOk,
    loadedEspOk,
    diskRightOk,
    needsReload,
    phase2SelectorsMatch: loadedLeftOk && loadedRightOk && loadedIkeOk && loadedEspOk && pskOk,
  };
}

export type LinuxTrackId =
  | 'track-0-first-steps'
  | 'track-1-permissions'
  | 'track-2-services'
  | 'track-3-networking'
  | 'track-4-cross-topology'
  | 'track-5-security-firewall'
  | 'track-6-web-proxy'
  | 'track-7-vpn'
  | 'track-8-automation'
  | 'track-9-integration'
  | 'track-10-capstone';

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
    title: 'Трек 4 · Сеть NetOps: кросс-топология, VLSM, VLAN и DNS',
    description: 'Кросс-топология Linux + Cisco SW1, VLSM-маски, 802.1Q VLAN и диагностика DNS + tcpdump.',
  },
  {
    id: 'track-5-security-firewall',
    code: 'Трек 5',
    shortLabel: 'Трек 5 · Firewall и NAT',
    title: 'Трек 5 · Безопасность, Firewall и NAT',
    description: 'Харденинг SSH (ключи и StrictModes), периметр UFW, ip_forward и NAT MASQUERADE.',
  },
  {
    id: 'track-6-web-proxy',
    code: 'Трек 6',
    shortLabel: 'Трек 6 · Веб-стеки и прокси',
    title: 'Трек 6 · Веб-стеки и прокси',
    description: 'Reverse Proxy на Nginx, разбор инцидентов 502/504 с бэкендом и PostgreSQL, HTTPS/TLS и Forward Proxy Squid.',
  },
  {
    id: 'track-7-vpn',
    code: 'Трек 7',
    shortLabel: 'Трек 7 · VPN и туннели',
    title: 'Трек 7 · VPN и защищённые туннели',
    description: 'Site-to-Site WireGuard с VLSM AllowedIPs, FORWARD firewall и устранение PMTUD/MTU blackhole.',
  },
  {
    id: 'track-8-automation',
    code: 'Трек 8',
    shortLabel: 'Трек 8 · Автоматизация, логи и контейнеры',
    title: 'Трек 8 · Автоматизация, логи и контейнеры',
    description: 'Журналы, Bash, Git, доставка релиза, диагностика Docker и проверка стека Compose.',
  },
  {
    id: 'track-9-integration',
    code: 'Трек 9',
    shortLabel: 'Трек 9 · Linux + Cisco',
    title: 'Трек 9 · Интеграция Linux + Cisco (кросс-слой)',
    description: 'Двусторонняя диагностика и починка стыка Linux VLAN/L3 + Cisco trunk/VLAN, ARP/MAC и SSH.',
  },
  {
    id: 'track-10-capstone',
    code: 'Трек 10',
    shortLabel: 'Трек 10 · Capstone',
    title: 'Трек 10 · Итоговые инциденты (Capstone)',
    description: 'Восстановите веб-стек и смешанный стенд Linux + Cisco; докажите результат с клиента.',
  },
] as const;

export interface LinuxGoalSpec {
  readonly id: string;
  readonly label: string;
  readonly check: (state: LinuxHostState, externalReachable?: (targetIp: string) => { ok: boolean; detail: string }) => boolean;
  /** Optional diagnostic notice shown when a specific negative trap causes this goal to fail (no CLI syntax). */
  readonly failHint?: (state: LinuxHostState, externalReachable?: (targetIp: string) => { ok: boolean; detail: string }) => string | undefined;
}

export interface LinuxScenarioSpec {
  readonly id: string;
  readonly revision: number;
  readonly code: string;
  readonly aliases?: readonly string[];
  readonly trackId: LinuxTrackId;
  readonly title: string;
  readonly subtitle: string;
  readonly difficulty: 1 | 2 | 3;
  readonly brief?: string;
  readonly description: string;
  readonly hint: string;
  readonly referenceSolution?: readonly string[];
  readonly reviewRequiresAllGoals?: boolean;
  /** Lab particulars, not a solution, may be needed in drill mode. */
  readonly showDetailsInDrill?: boolean;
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

interface NginxParsedBlock {
  listen80: boolean;
  listen443: boolean;
  proxyPass?: string;
  hasHostHeader: boolean;
  hasRealIpHeader: boolean;
  hasForwardedFor: boolean;
  proxyReadTimeoutSec?: number;
  redirect301Target?: string;
  sslCertificate?: string;
  sslCertificateKey?: string;
}

interface NginxEvalResult {
  syntaxOk: boolean;
  syntaxError?: string;
  certKeyMismatch?: boolean;
  serverBlocks: NginxParsedBlock[];
  block80?: NginxParsedBlock;
  block443?: NginxParsedBlock;
  anyProxyPass?: string;
  hasHostHeader: boolean;
  hasRealIpHeader: boolean;
  proxyReadTimeoutSec: number;
  hasHttp301ToHttps: boolean;
  hasHttpsRedirectLoop: boolean;
  sslCertificate?: string;
  sslCertificateKey?: string;
  certIsNewValid: boolean;
  certIsExpired: boolean;
}

function parseNginxTimeoutSec(raw: string): number {
  const m = raw.trim().match(/^(\d+)(ms|s|m|h)?$/i);
  if (!m) return 60;
  const val = Number(m[1]);
  const unit = (m[2] ?? 's').toLowerCase();
  if (unit === 'ms') return val / 1000;
  if (unit === 'm') return val * 60;
  if (unit === 'h') return val * 3600;
  return val;
}

function extractCertPairId(filePath: string | undefined): 'new' | 'expired' | 'unknown' {
  if (!filePath) return 'unknown';
  if (filePath.includes('portal-new')) return 'new';
  if (filePath.includes('portal-expired')) return 'expired';
  return 'unknown';
}

export function evaluateNginxConfig(
  rawConf: string,
  vfs?: Record<string, VfsNode>,
  confPath = '/etc/nginx/nginx.conf'
): NginxEvalResult {
  const lines = rawConf.split('\n');
  let braceDepth = 0;
  let syntaxError: string | undefined;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const stripped = lines[idx].replace(/#.*$/, '').trim();
    if (!stripped) continue;
    for (const ch of stripped) {
      if (ch === '{') braceDepth += 1;
      else if (ch === '}') braceDepth -= 1;
      if (braceDepth < 0) {
        syntaxError = `nginx: [emerg] unexpected "}" in ${confPath}:${idx + 1}`;
        break;
      }
    }
    if (syntaxError) break;
    // Check missing semicolon on directive lines (not ending with {, }, or ;)
    if (!/[{};]$/.test(stripped)) {
      syntaxError = `nginx: [emerg] invalid directive or missing ";" in ${confPath}:${idx + 1}: "${stripped}"`;
      break;
    }
  }
  if (!syntaxError && braceDepth !== 0) {
    syntaxError = `nginx: [emerg] unexpected end of file, expecting "}" in ${confPath}`;
  }

  // Extract top-level server { ... } blocks
  const serverBodies: string[] = [];
  const serverStartRe = /\bserver\s*\{/g;
  const uncommented = lines.map((l) => l.replace(/#.*$/, '')).join('\n');
  let match: RegExpExecArray | null;
  while ((match = serverStartRe.exec(uncommented)) !== null) {
    let depth = 1;
    let pos = match.index + match[0].length;
    const bodyStart = pos;
    while (pos < uncommented.length && depth > 0) {
      if (uncommented[pos] === '{') depth += 1;
      else if (uncommented[pos] === '}') depth -= 1;
      pos += 1;
    }
    serverBodies.push(uncommented.slice(bodyStart, Math.max(bodyStart, pos - 1)));
    serverStartRe.lastIndex = pos;
  }

  const serverBlocks: NginxParsedBlock[] = (serverBodies.length ? serverBodies : [uncommented]).map((body) => {
    const listen80 = /\blisten\s+(?:[^;]*:)?80\b[^;]*;/i.test(body);
    const listen443 = /\blisten\s+(?:[^;]*:)?443\b[^;]*;/i.test(body);
    const ppMatch = body.match(/\bproxy_pass\s+([^;\s]+)\s*;/i);
    const hasHostHeader = /\bproxy_set_header\s+Host\s+(?:\$host|\$http_host|api\.corp\.local)\s*;/i.test(body);
    const hasRealIpHeader = /\bproxy_set_header\s+X-Real-IP\s+\$remote_addr\s*;/i.test(body);
    const hasForwardedFor = /\bproxy_set_header\s+X-Forwarded-For\s+[^;]+;/i.test(body);
    const toMatch = body.match(/\bproxy_read_timeout\s+([^;\s]+)\s*;/i);
    const redirMatch = body.match(/\breturn\s+30[18]\s+(https:\/\/[^;\s]+)\s*;/i);
    const certMatch = body.match(/\bssl_certificate\s+([^;\s]+)\s*;/i);
    const keyMatch = body.match(/\bssl_certificate_key\s+([^;\s]+)\s*;/i);
    return {
      listen80,
      listen443,
      proxyPass: ppMatch?.[1],
      hasHostHeader,
      hasRealIpHeader,
      hasForwardedFor,
      proxyReadTimeoutSec: toMatch ? parseNginxTimeoutSec(toMatch[1]) : undefined,
      redirect301Target: redirMatch?.[1],
      sslCertificate: certMatch?.[1],
      sslCertificateKey: keyMatch?.[1],
    };
  });

  const block80 = serverBlocks.find((b) => b.listen80 && !b.listen443);
  const block443 = serverBlocks.find((b) => b.listen443);
  const anyProxyPass = serverBlocks.find((b) => b.proxyPass)?.proxyPass;
  const hasHostHeader = serverBlocks.some((b) => b.hasHostHeader);
  const hasRealIpHeader = serverBlocks.some((b) => b.hasRealIpHeader);
  const timeoutFound = serverBlocks.find((b) => b.proxyReadTimeoutSec !== undefined)?.proxyReadTimeoutSec;
  const proxyReadTimeoutSec = timeoutFound ?? 60;

  const sslCertificate = block443?.sslCertificate ?? serverBlocks.find((b) => b.sslCertificate)?.sslCertificate;
  const sslCertificateKey = block443?.sslCertificateKey ?? serverBlocks.find((b) => b.sslCertificateKey)?.sslCertificateKey;

  let certKeyMismatch = false;
  if (!syntaxError && sslCertificate && sslCertificateKey) {
    if (vfs && !vfs[sslCertificate]) {
      syntaxError = `nginx: [emerg] cannot load certificate "${sslCertificate}": BIO_new_file() failed (No such file or directory)`;
    } else if (vfs && !vfs[sslCertificateKey]) {
      syntaxError = `nginx: [emerg] cannot load certificate key "${sslCertificateKey}": BIO_new_file() failed (No such file or directory)`;
    } else {
      const cId = extractCertPairId(sslCertificate);
      const kId = extractCertPairId(sslCertificateKey);
      if (cId !== 'unknown' && kId !== 'unknown' && cId !== kId) {
        certKeyMismatch = true;
        syntaxError = `nginx: [emerg] SSL_CTX_use_PrivateKey_file("${sslCertificateKey}") failed (SSL: error:0B080074:x509 certificate routines:X509_check_private_key:key values mismatch)`;
      }
    }
  }

  const hasHttp301ToHttps = Boolean(block80?.redirect301Target && /^https:\/\//i.test(block80.redirect301Target));
  const hasHttpsRedirectLoop = Boolean(block443?.redirect301Target);
  const certIsNewValid = !certKeyMismatch && extractCertPairId(sslCertificate) === 'new' && extractCertPairId(sslCertificateKey) === 'new';
  const certIsExpired = extractCertPairId(sslCertificate) === 'expired';

  return {
    syntaxOk: !syntaxError,
    syntaxError,
    certKeyMismatch,
    serverBlocks,
    block80,
    block443,
    anyProxyPass,
    hasHostHeader,
    hasRealIpHeader,
    proxyReadTimeoutSec,
    hasHttp301ToHttps,
    hasHttpsRedirectLoop,
    sslCertificate,
    sslCertificateKey,
    certIsNewValid,
    certIsExpired,
  };
}

interface SquidEvalResult {
  syntaxOk: boolean;
  syntaxError?: string;
  acls: Record<string, { type: string; values: string[] }>;
  rules: Array<{ action: 'allow' | 'deny'; tokens: string[] }>;
  hasAllowAll: boolean;
  hasCorpAcl: boolean;
  hasMetadataAcl: boolean;
  hasFinalDenyAll: boolean;
  corpAllowedForInternet: boolean;
  metadataAllowedForCorp: boolean;
  allowBeforeMetadataDeny: boolean;
  policyValid: boolean;
}

export function evaluateSquidConfig(rawConf: string): SquidEvalResult {
  const acls: Record<string, { type: string; values: string[] }> = {};
  const rules: Array<{ action: 'allow' | 'deny'; tokens: string[] }> = [];
  let syntaxError: string | undefined;

  const lines = rawConf.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const clean = lines[i].replace(/#.*$/, '').trim();
    if (!clean) continue;
    const parts = clean.split(/\s+/);
    const directive = parts[0].toLowerCase();
    if (directive === 'acl') {
      if (parts.length < 4) {
        syntaxError = `FATAL: Bungled /etc/squid/squid.conf line ${i + 1}: ${clean}`;
        break;
      }
      const name = parts[1];
      const type = parts[2].toLowerCase();
      const vals = parts.slice(3);
      if (acls[name]) {
        acls[name].values.push(...vals);
      } else {
        acls[name] = { type, values: [...vals] };
      }
    } else if (directive === 'http_access') {
      const action = parts[1]?.toLowerCase();
      const tokens = parts.slice(2);
      if ((action !== 'allow' && action !== 'deny') || tokens.length === 0) {
        syntaxError = `FATAL: Bungled /etc/squid/squid.conf line ${i + 1}: ${clean}`;
        break;
      }
      for (const tok of tokens) {
        const bare = tok.startsWith('!') ? tok.slice(1) : tok;
        if (bare !== 'all' && !acls[bare]) {
          syntaxError = `FATAL: Bungled /etc/squid/squid.conf line ${i + 1}: ACL '${bare}' not found`;
          break;
        }
      }
      if (syntaxError) break;
      rules.push({ action, tokens });
    }
  }

  const hasAllowAll = rules.some((r) => r.action === 'allow' && r.tokens.length === 1 && r.tokens[0] === 'all');
  const corpAclNames = Object.entries(acls)
    .filter(([, def]) => def.type === 'src' && def.values.some((v) => v === '10.50.0.0/24'))
    .map(([name]) => name);
  const metaAclNames = Object.entries(acls)
    .filter(([, def]) => def.type === 'dst' && def.values.some((v) => v === '169.254.169.254/32' || v === '169.254.169.254'))
    .map(([name]) => name);

  const hasCorpAcl = corpAclNames.length > 0;
  const hasMetadataAcl = metaAclNames.length > 0;
  const lastRule = rules[rules.length - 1];
  const hasFinalDenyAll = Boolean(lastRule && lastRule.action === 'deny' && lastRule.tokens.includes('all'));

  const evalFirstMatch = (req: { srcIp: string; dstIp?: string; port: number; method: string }): 'allow' | 'deny' => {
    for (const rule of rules) {
      const matched = rule.tokens.every((tok) => {
        const negated = tok.startsWith('!');
        const name = negated ? tok.slice(1) : tok;
        let ok = false;
        if (name === 'all') {
          ok = true;
        } else {
          const def = acls[name];
          if (!def) ok = false;
          else if (def.type === 'src') {
            ok = def.values.some((v) => (v.includes('/') ? inSubnet(req.srcIp, v) : req.srcIp === v));
          } else if (def.type === 'dst') {
            ok = Boolean(req.dstIp) && def.values.some((v) => (v.includes('/') ? inSubnet(req.dstIp!, v) : req.dstIp === v));
          } else if (def.type === 'port') {
            ok = def.values.some((v) => Number(v) === req.port);
          } else if (def.type === 'method') {
            ok = def.values.some((v) => v.toUpperCase() === req.method.toUpperCase());
          }
        }
        return negated ? !ok : ok;
      });
      if (matched) return rule.action;
    }
    return 'deny';
  };

  const corpAllowedForInternet = !syntaxError && evalFirstMatch({ srcIp: '10.50.0.10', dstIp: '93.184.216.34', port: 80, method: 'GET' }) === 'allow';
  const metadataAllowedForCorp = !syntaxError && evalFirstMatch({ srcIp: '10.50.0.10', dstIp: '169.254.169.254', port: 80, method: 'GET' }) === 'allow';

  const firstAllowCorpIdx = rules.findIndex(
    (r) => r.action === 'allow' && r.tokens.some((t) => corpAclNames.includes(t))
  );
  const firstDenyMetaIdx = rules.findIndex(
    (r) => r.action === 'deny' && r.tokens.some((t) => metaAclNames.includes(t))
  );
  const allowBeforeMetadataDeny =
    firstAllowCorpIdx !== -1 && (firstDenyMetaIdx === -1 || firstAllowCorpIdx < firstDenyMetaIdx);

  const policyValid =
    !syntaxError &&
    !hasAllowAll &&
    hasCorpAcl &&
    hasMetadataAcl &&
    hasFinalDenyAll &&
    corpAllowedForInternet &&
    !metadataAllowedForCorp &&
    !allowBeforeMetadataDeny;

  return {
    syntaxOk: !syntaxError,
    syntaxError,
    acls,
    rules,
    hasAllowAll,
    hasCorpAcl,
    hasMetadataAcl,
    hasFinalDenyAll,
    corpAllowedForInternet,
    metadataAllowedForCorp,
    allowBeforeMetadataDeny,
    policyValid,
  };
}

function mirrorNginxSitePair(vfs: Record<string, VfsNode>, editedPath: string): void {
  const availPrefix = '/etc/nginx/sites-available/';
  const enabledPrefix = '/etc/nginx/sites-enabled/';
  const srcNode = vfs[editedPath];
  if (!srcNode || srcNode.kind !== 'file') return;
  if (editedPath.startsWith(availPrefix)) {
    const mirror = enabledPrefix + editedPath.slice(availPrefix.length);
    if (vfs[mirror]) vfs[mirror] = { ...vfs[mirror], content: srcNode.content };
  } else if (editedPath.startsWith(enabledPrefix)) {
    const mirror = availPrefix + editedPath.slice(enabledPrefix.length);
    if (vfs[mirror]) vfs[mirror] = { ...vfs[mirror], content: srcNode.content };
  }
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
  'printf',
  'sed',
  'tee',
  'ip',
  'ping',
  'dig',
  'nslookup',
  'getent',
  'tcpdump',
  'ss',
  'ps',
  'systemctl',
  'service',
  'sshd',
  'nginx',
  'curl',
  'openssl',
  'wg',
  'wg-quick',
  'ipsec',
  'squid',
  'ufw',
  'sysctl',
  'iptables',
  'visudo',
  'journalctl',
  'crontab',
  'arp',
  'ssh',
  'nc',
  'df',
  'lsblk',
  'pvs',
  'vgs',
  'lvs',
  'pvdisplay',
  'vgdisplay',
  'lvdisplay',
  'pvcreate',
  'vgextend',
  'lvextend',
  'resize2fs',
  'xfs_growfs',
  'lvreduce',
  'mkfs',
  'mkfs.ext4',
  'mkfs.xfs',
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
  const commandCatalog = state.automationLog
    ? [...LINUX_COMMANDS_CATALOG, ...LINUX_LOG_PIPELINE_COMMANDS]
    : state.backupScript ? [...LINUX_COMMANDS_CATALOG, 'bash'] : LINUX_COMMANDS_CATALOG;
  let availableCommands = state.gitLab ? [...commandCatalog, 'git']
    : state.deploy ? [...commandCatalog, 'scp', 'rsync']
    : state.docker85 ? [...commandCatalog, 'docker'] : commandCatalog;
  if (state.configSafeEdit) availableCommands = [...availableCommands, 'config-check', 'diff', 'man'];
  if (state.fileWriteInodes) availableCommands = [...availableCommands, 'findmnt', 'mount'];
  if (state.compose86) availableCommands = [...availableCommands, 'docker', 'ci-run'];
  if (!trimmedStart) return { line, options: [...availableCommands] };
  const parts = trimmedStart.split(/\s+/);
  if (parts.length === 1 && !line.endsWith(' ')) {
    const matches = availableCommands.filter((c) => c.startsWith(parts[0]));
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
  options?: Parameters<typeof executeLinuxCommandInternal>[2],
): { nextState: LinuxHostState; result: LinuxExecResult } {
  const trimmed = rawLine.trim();
  if (state.configSafeEdit) {
    const labResult = executeConfigSafeEditCommand(state, trimmed);
    return labResult ?? trackConfigSafeEditCommand(state, trimmed, executeLinuxCommandInternal(state, rawLine, options));
  }
  if (state.fileWriteInodes) {
    const labResult = executeFileWriteInodesCommand(state, trimmed);
    return labResult ?? trackFileWriteInodesCommand(state, trimmed, executeLinuxCommandInternal(state, rawLine, options));
  }
  const pending = state.backupScript?.directRun;
  // An unrelated command supersedes Bash's last status, even if it also exits 0.
  const discardPending = Boolean(trimmed && pending && !pending.checkedStatus && !isBackupStatusQuery(trimmed));
  const shellState = discardPending
    ? { ...state, backupScript: { ...state.backupScript!, directRun: undefined } }
    : state;
  const output = executeLinuxCommandInternal(shellState, rawLine, options);
  const crossLayer = output.nextState.capstone102;
  if (crossLayer && (crossLayer.pingVerified || crossLayer.httpVerified) && !capstone102LinuxReady(output.nextState)) {
    return {
      nextState: {
        ...output.nextState,
        capstone102: { ...crossLayer, pingVerified: false, httpVerified: false },
      },
      result: { ...output.result, mutated: true },
    };
  }
  if (!output.nextState.backupScript || !trimmed ||
    (!discardPending && output.nextState.backupScript.lastExitCode === output.result.exitCode)) return output;
  const backupScript = { ...output.nextState.backupScript, lastExitCode: output.result.exitCode };
  return {
    nextState: { ...output.nextState, backupScript },
    result: { ...output.result, mutated: true },
  };
}

function isBackupStatusQuery(line: string): boolean {
  return /^echo\s+(?:\$\?|"\$\?")$/.test(line);
}

function executeLinuxCommandInternal(
  state: LinuxHostState,
  rawLine: string,
  options?: {
    peerTargets?: LinuxScenarioSpec['peerTargets'];
    externalPing?: (targetIp: string) => { ok: boolean; detail: string };
    externalIpsec?: ExternalIpsecRuntime;
  }
): { nextState: LinuxHostState; result: LinuxExecResult } {
  const trimmed = rawLine.trim();
  if (!trimmed) {
    return { nextState: state, result: { stdout: [], stderr: [], exitCode: 0, mutated: false } };
  }

  // Support simple pipeline `cmd | grep <term>` or `cmd | sudo tee ...` (quote-aware so sed 's|a|b|' and grep -E 'a|b' work)
  const pipeParts: string[] = [];
  {
    let buf = '';
    let inSingle = false;
    let inDouble = false;
    for (let i = 0; i < trimmed.length; i += 1) {
      const ch = trimmed[i];
      if (ch === "'" && !inDouble) {
        inSingle = !inSingle;
        buf += ch;
      } else if (ch === '"' && !inSingle) {
        inDouble = !inDouble;
        buf += ch;
      } else if (ch === '|' && !inSingle && !inDouble) {
        pipeParts.push(buf.trim());
        buf = '';
      } else {
        buf += ch;
      }
    }
    pipeParts.push(buf.trim());
  }
  const primaryCmd = pipeParts[0];
  const next = structuredClone(state);

  const rawTokens =
    primaryCmd
      .match(/"[^"]*"|'[^']*'|>>|>|[^\s>]+/g)
      ?.map((t) => t.replace(/^['"]|['"]$/g, '')) ?? [];
  const originalUser = next.user;
  const homeDir = originalUser === 'root' ? '/root' : `/home/${originalUser}`;
  const resolveArgPath = (raw: string): string => {
    const expanded = raw === '~' ? homeDir : raw.startsWith('~/') ? `${homeDir}/${raw.slice(2)}` : raw;
    return normalizePath(next.cwd, expanded);
  };
  let tokens = rawTokens;
  let isSudo = false;
  let sudoRunAsUser: string | undefined;
  let sudoListUser: string | undefined;
  if (tokens[0] === 'sudo') {
    if (tokens.length < 2) {
      return {
        nextState: state,
        result: { stdout: [], stderr: ['usage: sudo [-l [-U user]] [-u user] <command> [args...]'], exitCode: 1, mutated: false },
      };
    }
    isSudo = true;
    tokens = tokens.slice(1);
    if (tokens[0] === '-l' || tokens[0] === '-ll') {
      if (tokens[1] === '-U' && tokens[2]) sudoListUser = tokens[2];
      tokens = ['__sudo_list__'];
    } else if (tokens[0] === '-U' && tokens[1] && tokens[2] === '-l') {
      sudoListUser = tokens[1];
      tokens = ['__sudo_list__'];
    } else if (tokens[0] === '-u' && tokens[1]) {
      sudoRunAsUser = tokens[1];
      tokens = tokens.slice(2);
      if (next.sudoers && sudoRunAsUser === next.sudoers.targetUser) {
        if (tokens[0] === 'sudo') tokens = tokens.slice(1);
        tokens = ['__sudo_test__', ...tokens];
      }
    }
  }
  const canSudo = originalUser === 'root' || next.groups.includes('sudo') || next.groups.includes('wheel');
  const effectiveUser = isSudo && canSudo ? 'root' : originalUser;
  const permState = (): LinuxHostState => (effectiveUser === next.user ? next : { ...next, user: effectiveUser });
  const writeFileToVfs = (
    rawPath: string,
    content: string,
    append: boolean,
    cmdLabel: string,
    asRoot = effectiveUser === 'root'
  ): boolean => {
    const target = resolveArgPath(rawPath);
    if (next.readOnlyNet && target === '/etc/resolv.conf') {
      next.flags.readOnlyViolation = 'Попытка изменить /etc/resolv.conf в read-only режиме';
      mutated = true;
      fail('Нарушение безопасного read-only осмотра: правка /etc/resolv.conf на живом сервере запрещена. Цель заблокирована до сброса хоста.');
      return false;
    }
    const pState = asRoot ? { ...next, user: 'root' } : next;
    const travErr = checkTraversal(pState, target);
    if (travErr) {
      fail(`${cmdLabel}: ${travErr}`);
      return false;
    }
    const existing = next.vfs[target];
    if (existing && existing.kind === 'dir') {
      fail(`${cmdLabel}: ${rawPath}: Is a directory`);
      return false;
    }
    if (existing) {
      if (!hasPerm(pState, existing, 2)) {
        fail(`${cmdLabel}: ${rawPath}: Permission denied`);
        return false;
      }
    } else {
      const pNode = next.vfs[parentPath(target)];
      if (!pNode || pNode.kind !== 'dir') {
        fail(`${cmdLabel}: ${rawPath}: No such file or directory`);
        return false;
      }
      if (!hasPerm(pState, pNode, 2) || !hasPerm(pState, pNode, 1)) {
        fail(`${cmdLabel}: ${rawPath}: Permission denied`);
        return false;
      }
    }
    const nextContent = append && existing?.content ? `${existing.content}\n${content}` : content;
    next.vfs[target] = {
      kind: 'file',
      owner: existing?.owner ?? (asRoot ? 'root' : originalUser),
      group: existing?.group ?? (asRoot ? 'root' : (next.groups[0] ?? originalUser)),
      mode: existing?.mode ?? '0644',
      content: nextContent,
    };
    if (next.automationLog?.reports) delete next.automationLog.reports[target];
    if (target === '/proc/sys/net/ipv4/ip_forward' && next.nat) {
      next.nat.ipForward = nextContent.trim() === '1' ? 1 : 0;
      pushUniqueFlag(next.flags, 'ranCommands', 'sysctl-write');
    }
    mirrorNginxSitePair(next.vfs, target);
    mutated = true;
    return true;
  };
  let cmd = tokens[0] ?? '';
  let args = tokens.slice(1);
  // Extract general output redirection (> or >>) for commands other than echo (echo handles its own)
  let generalRedir: { op: '>' | '>>'; target: string } | null = null;
  if (cmd !== 'echo' && cmd !== 'help') {
    const rIdx = args.findIndex((a) => a === '>' || a === '>>');
    if (rIdx >= 0 && args[rIdx + 1]) {
      generalRedir = { op: args[rIdx] as '>' | '>>', target: args[rIdx + 1] };
      args = [...args.slice(0, rIdx), ...args.slice(rIdx + 2)];
    }
  }
  // Support sudo sh -c "..." / bash -c "..."
  if ((cmd === 'sh' || cmd === 'bash') && args[0] === '-c' && args[1]) {
    const inner = executeLinuxCommand(isSudo && canSudo ? { ...next, user: 'root' } : next, args[1], options);
    return {
      nextState: { ...inner.nextState, user: originalUser },
      result: inner.result,
    };
  }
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

  // If SSH session was locked out by UFW or SSH StrictModes hardening mistake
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
  if (next.sshHardening?.lockedOut && cmd !== 'clear' && cmd !== 'help') {
    return {
      nextState: state,
      result: {
        stdout: [],
        stderr: [
          next.sshHardening.lockoutReason ??
            'SSH lockout: key rejected due to insecure permissions (StrictModes), password auth disabled (сессия недоступна — нажмите «Сбросить хост» для новой попытки)',
        ],
        exitCode: 1,
        mutated: false,
      },
    };
  }

  if (next.docker85 && !isSudo) {
    const docker = runLinuxDocker85(next.docker85, trimmed);
    if (docker) {
      return {
        nextState: next,
        result: { ...docker, mutated: JSON.stringify(next.docker85) !== JSON.stringify(state.docker85) },
      };
    }
  }

  if (next.capstone101) {
    const capstone = runLinuxCapstone101(next, trimmed, (path) => {
      const node = next.vfs[path];
      return node?.kind === 'file' && !checkTraversal(permState(), path) && hasPerm(permState(), node, 4)
        ? node.content : undefined;
    });
    if (capstone) return {
      nextState: next,
      result: { ...capstone, mutated: JSON.stringify(next.capstone101) !== JSON.stringify(state.capstone101) },
    };
  }

  if (next.compose86 && !isSudo) {
    const compose = runLinuxCompose86(next, trimmed, resolveArgPath, (path, bit = 4) => {
      const node = next.vfs[path];
      return Boolean(node?.kind === 'file' && !checkTraversal(permState(), path) && hasPerm(permState(), node, bit));
    });
    if (compose) return { nextState: next, result: { ...compose, mutated: JSON.stringify(next.compose86) !== JSON.stringify(state.compose86) } };
  }

  if (next.deploy && !isSudo) {
    const transfer = runLinuxDeploy(next, trimmed, resolveArgPath, (path) => {
      const node = next.vfs[path];
      return Boolean(node && !checkTraversal(permState(), path) && hasPerm(permState(), node, 4));
    });
    if (transfer) {
      return {
        nextState: next,
        result: { ...transfer, mutated: JSON.stringify(next.deploy) !== JSON.stringify(state.deploy) },
      };
    }
  }

  if (next.automationLog && !isSudo) {
    const pipeline = runLinuxLogPipeline(
      trimmed,
      next.automationLog,
      (path, command) => {
        const target = resolveArgPath(path);
        const traversalError = checkTraversal(permState(), target);
        const node = next.vfs[target];
        if (traversalError) throw new Error(`${command}: ${path}: ${traversalError}`);
        if (!node) throw new Error(`${command}: ${path}: No such file or directory`);
        if (node.kind !== 'file') throw new Error(`${command}: ${path}: Is a directory`);
        if (!hasPerm(permState(), node, 4)) throw new Error(`${command}: ${path}: Permission denied`);
        if (!next.flags.readFiles.includes(target)) {
          next.flags.readFiles.push(target);
          mutated = true;
        }
        return { path: target, content: node.content ?? '' };
      },
      (path, content, append, command) =>
        writeFileToVfs(path, content, append, command) ? next.vfs[resolveArgPath(path)].content ?? '' : undefined,
      resolveArgPath,
    );
    if (pipeline) {
      mutated ||= JSON.stringify(next.automationLog) !== JSON.stringify(state.automationLog);
      return { nextState: next, result: { ...pipeline, stderr: [...stderr, ...pipeline.stderr], mutated } };
    }
  }

  // Script files are interpreted only by the inert 8.2 model, never by a host shell.
  if (next.backupScript && (cmd === 'bash' || cmd.includes('/'))) {
    const direct = cmd !== 'bash';
    const scriptArg = direct ? cmd : args[0];
    const setup = next.backupScript;
    if (!scriptArg) fail('bash: укажите путь к скрипту', 2);
    else {
      const scriptPath = resolveArgPath(scriptArg);
      const node = next.vfs[scriptPath];
      const trav = checkTraversal(permState(), scriptPath);
      const errorLabel = direct ? `bash: ${scriptArg}` : scriptArg;
      const content = node?.content ?? '';
      if (scriptPath === BACKUP_SCRIPT_PATH && setup.directRun && direct) {
        setup.directRun = undefined;
        mutated = true;
      }
      if (trav || !node || node.kind !== 'file') fail(`${errorLabel}: ${trav ?? (!node ? 'No such file or directory' : 'Is a directory')}`, 127);
      else if ((direct && !backupNodeExecutable(permState(), node)) || !hasPerm(permState(), node, 4)) {
        fail(`${errorLabel}: Permission denied`, 126);
      } else {
        const lookup = (path: string) => {
          const resolved = resolveArgPath(path);
          return checkTraversal(permState(), resolved) ? undefined : next.vfs[resolved];
        };
        const run = simulateBackupScript(content, scriptArg, {
          isFile: (path) => lookup(path)?.kind === 'file',
          exists: (path) => Boolean(lookup(path)),
        });
        stdout = run.stdout;
        stderr = run.stderr;
        exitCode = run.exitCode;
      }
      if (scriptPath === BACKUP_SCRIPT_PATH) {
        const repaired = backupScriptRepaired(next);
        if (content && !repaired && (exitCode !== 0 || stderr.length) && !setup.reproducedFailure) {
          setup.reproducedFailure = true;
          mutated = true;
        }
        if (direct && exitCode === 0 && !stderr.length && !generalRedir && pipeParts.length === 1 && repaired) {
          setup.directRun = { content, checkedStatus: false };
          mutated = true;
        }
      }
    }
  } else switch (cmd) {
    case 'clear':
      return { nextState: state, result: { stdout: [], stderr: [], exitCode: 0, cleared: true, mutated: false } };

    case '?':
    case 'help':
      stdout = [
        'Доступные команды учебного Linux-хоста (детерминированная VFS + сетевой стек):',
        '  Файлы и поиск:  pwd, cd <dir>, ls [-la] [path], stat <path>, cat/head/tail [-n N] <file>, grep [-in] <pat> <file>, find [path] [-name <glob>]',
        '  Изменение ФС:   mkdir [-p] <dir>, touch <file>, cp [-r] <src> <dst>, mv <src> <dst>, rm [-rf] <path>, echo/printf/sed -i/tee',
        '  Права доступа:  chmod [-R] <0600|700|u+r> <path>, chown [-R] <user[:group]> <path>, visudo -c[f], sudo -l -U <user>',
        '  Сеть / DNS:     ip a|l|r|neigh | arp -n | ping [-c N] [-I if] <host> | ssh/nc | dig/nslookup/getent | tcpdump | ss -tulpn',
        '  Сервисы / Тайм: ps aux | systemctl status|start|restart|reload|enable --now|daemon-reload|list-timers | journalctl -u <unit> | sshd -t',
        '  FW / NAT:       [sudo] ufw ... | sysctl [-w|-p] net.ipv4.ip_forward | iptables -t nat -L|-A|-D POSTROUTING ...',
        '  Прочее:         id, whoami, hostname, uname -a, clear, конвейер `| grep <text>`, `| head -n N`, `| tail -n N`',
      ];
      if (next.configSafeEdit) stdout.push('  Конфиг: config-check --help, man config-check, diff [-u] <файл1> <файл2>.');
      if (next.fileWriteInodes) stdout.push('  Файловые системы: df -h, df -i, mount, findmnt -T <путь>.');
      if (next.backupScript) {
        stdout.push('  Скрипты:        bash <файл>, ./<файл>, echo $?; для ручной записи используйте echo с > или >>.');
      }
      if (next.gitLab) stdout.push('  Git: status, log --oneline, diff, branch, switch/checkout, add, restore --staged, commit -m');
      if (next.docker85) stdout.push('  Docker: docker ps [-a], logs, inspect, rm [-f], run, volume ls; curl [-si] <URL>.');
      if (next.deploy) stdout.push('  Доставка релиза: curl -i/-s/-v/-X/-H/-d, scp -i, rsync -avz --exclude --delete --delete-excluded (-n: предварительный просмотр).');
      if (next.capstone101) stdout.push('  Итоговый инцидент: ssh <учебный узел> <команда>, ufw, nginx -t, systemctl, curl. Паспорт: INCIDENT.md.');
      if (next.compose86) stdout.push('  Compose: docker compose config | up -d | ps | logs <сервис>; curl -i/-s/-f; запуск локального сценария CI.');
      if (next.automationLog) stdout.push('  Потоки текста: grep -E/-c/-v, awk, cut, sort -rn, uniq -c, head -n, > и >>');
      break;

    case 'git': {
      if (!next.gitLab) {
        fail('git: command not found', 127);
        break;
      }
      const git = runLinuxGit(next, args, resolveArgPath);
      stdout = git.stdout;
      stderr = git.stderr;
      exitCode = git.exitCode;
      mutated ||= git.mutated;
      break;
    }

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
      const travErr = checkTraversal(permState(), target);
      if (travErr) {
        fail(`cd: ${travErr}`);
        break;
      }
      const node = next.vfs[target];
      if (!node) fail(`cd: ${args[0] ?? target}: No such file or directory`);
      else if (node.kind !== 'dir') fail(`cd: ${args[0]}: Not a directory`);
      else if (!hasPerm(permState(), node, 1)) fail(`cd: ${args[0]}: Permission denied (каталог ${target} требует бит +x, текущий режим ${node.mode})`);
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
      const dirOnly = args.some((a) => a.startsWith('-') && a.includes('d'));
      const pathArgs = args.filter((a) => !a.startsWith('-'));
      const pathArg = pathArgs[0];
      const target = resolveArgPath(pathArg ?? '.');
      const travErr = checkTraversal(permState(), target);
      if (travErr) {
        fail(`ls: ${travErr}`);
        break;
      }
      const node = next.vfs[target];
      if (!node) {
        fail(`ls: cannot access '${pathArg ?? target}': No such file or directory`);
        break;
      }
      if (node.kind === 'file' || dirOnly) {
        stdout = [
          longMode
            ? `${formatModeSymbolic(node)} 1 ${node.owner.padEnd(8)} ${node.group.padEnd(8)} ${String(node.kind === 'dir' ? 4096 : (node.content?.length ?? 0)).padStart(5)} ${pathArg ?? baseName(target)}`
            : (pathArg ?? baseName(target)),
        ];
        if (pushUniqueFlag(next.flags, 'ranCommands', 'ls')) mutated = true;
        if (longMode && pushUniqueFlag(next.flags, 'inspectedPaths', target)) mutated = true;
        break;
      }
      if (!hasPerm(permState(), node, 4)) {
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
      const statPaths = args.filter((a) => !a.startsWith('-'));
      if (!statPaths.length) {
        fail('stat: укажите путь к файлу или каталогу');
        break;
      }
      for (const rawP of statPaths) {
        const target = resolveArgPath(rawP);
        const travErr = checkTraversal(permState(), target);
        if (travErr) {
          fail(`stat: ${travErr}`);
          continue;
        }
        const node = next.vfs[target];
        if (!node) {
          fail(`stat: cannot stat '${rawP}': No such file or directory`);
          continue;
        }
        stdout.push(
          `  File: ${target}`,
          `  Type: ${node.kind === 'dir' ? 'directory' : 'regular file'}`,
          `Access: (${node.mode}/${formatModeSymbolic(node)})  Uid: (${node.owner})   Gid: (${node.group})`
        );
        if (pushUniqueFlag(next.flags, 'ranCommands', 'stat')) mutated = true;
        if (pushUniqueFlag(next.flags, 'inspectedPaths', target)) mutated = true;
      }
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
      const target = resolveArgPath(pathArg);
      const travErr = checkTraversal(permState(), target);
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
      if (!hasPerm(permState(), node, 4)) {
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
      const travErr = checkTraversal(permState(), target);
      if (travErr) {
        fail(`grep: ${travErr}`, 2);
        break;
      }
      const node = next.vfs[target];
      if (!node || node.kind !== 'file') {
        fail(`grep: ${parsed.positional[1]}: файл не найден`, 2);
        break;
      }
      if (!hasPerm(permState(), node, 4)) {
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
      const travErr = checkTraversal(permState(), target);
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
        if (!hasPerm(permState(), dirNode, 4) || !hasPerm(permState(), dirNode, 1)) {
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
      const recursive = args.some((a) => a === '-R' || a === '--recursive');
      const pos = args.filter((a) => a !== '-R' && a !== '--recursive');
      if (pos.length < 2) {
        fail('chmod: использование: chmod [-R] <режим, напр. 0600, 0700 или u+r/u+x> <путь>');
        break;
      }
      const modeArg = pos[0];
      const pState = permState();
      const target = resolveArgPath(pos[1]);
      const travErr = checkTraversal(pState, target);
      if (travErr) {
        fail(`chmod: ${travErr}`);
        break;
      }
      const node = next.vfs[target];
      if (!node) {
        fail(`chmod: cannot access '${pos[1]}': No such file or directory`);
        break;
      }
      if (effectiveUser !== 'root' && node.owner !== effectiveUser) {
        fail(`chmod: changing permissions of '${pos[1]}': Operation not permitted (владелец: ${node.owner})`);
        break;
      }
      const calcMode = (cur: string): string | null =>
        /^0?[0-7]{3}$/.test(modeArg)
          ? modeArg.length === 3
            ? '0' + modeArg
            : modeArg
          : applySymbolicChmod(cur, modeArg);
      const nextMode = calcMode(node.mode);
      if (!nextMode) {
        fail(`chmod: некорректный режим '${modeArg}' (ожидается 0600/0700/0740 или u+r/u+x/g-w)`);
        break;
      }
      node.mode = nextMode;
      if (recursive && node.kind === 'dir') {
        const prefix = target === '/' ? '/' : `${target}/`;
        for (const p of Object.keys(next.vfs)) {
          if (p.startsWith(prefix)) {
            const nm = calcMode(next.vfs[p].mode);
            if (nm) next.vfs[p].mode = nm;
          }
        }
      }
      pushUniqueFlag(next.flags, 'ranCommands', 'chmod');
      mutated = true;
      stdout = [`Права ${target} изменены: ${node.mode} (${formatModeSymbolic(node)})`];
      break;
    }

    case 'chown': {
      const recursive = args.some((a) => a === '-R' || a === '--recursive');
      const pos = args.filter((a) => a !== '-R' && a !== '--recursive');
      if (pos.length < 2) {
        fail('chown: использование: chown [-R] <user[:group]> <путь>');
        break;
      }
      const [newOwner, newGroup] = pos[0].split(':');
      if (!newOwner && !newGroup) {
        fail(`chown: некорректный владелец '${pos[0]}'`);
        break;
      }
      const pState = permState();
      const target = resolveArgPath(pos[1]);
      const travErr = checkTraversal(pState, target);
      if (travErr) {
        fail(`chown: ${travErr}`);
        break;
      }
      const node = next.vfs[target];
      if (!node) {
        fail(`chown: cannot access '${pos[1]}': No such file or directory`);
        break;
      }
      if (effectiveUser !== 'root') {
        fail(`chown: changing ownership of '${pos[1]}': Operation not permitted (требуются права root)`);
        break;
      }
      if (newOwner) node.owner = newOwner;
      if (newGroup) node.group = newGroup;
      if (recursive && node.kind === 'dir') {
        const prefix = target === '/' ? '/' : `${target}/`;
        for (const p of Object.keys(next.vfs)) {
          if (p.startsWith(prefix)) {
            if (newOwner) next.vfs[p].owner = newOwner;
            if (newGroup) next.vfs[p].group = newGroup;
          }
        }
      }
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
      if (next.readOnlyNet && rawDst === '/etc/resolv.conf') {
        next.flags.readOnlyViolation = 'cp ' + positional.join(' ');
        fail('cp: [READ-ONLY ПРОД] Изменение /etc/resolv.conf запрещено в read-only осмотре! Сбросьте хост кнопкой «Сбросить» для повторной чистой проверки.');
        break;
      }
      const srcTrav = checkTraversal(permState(), src);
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
      if (!hasPerm(permState(), srcNode, 4)) {
        fail(`cp: cannot open '${positional[0]}' for reading: Permission denied`);
        break;
      }
      const dstTrav = checkTraversal(permState(), rawDst);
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
        if (existingTarget.kind === 'file' && !hasPerm(permState(), existingTarget, 2)) {
          fail(`cp: cannot create regular file '${finalDst}': Permission denied`);
          break;
        }
      } else if (!hasPerm(permState(), dstParent, 2) || !hasPerm(permState(), dstParent, 1)) {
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
          if (!hasPerm(permState(), orig, 4) || (orig.kind === 'dir' && !hasPerm(permState(), orig, 1))) {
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
            if (existingSub.kind === 'file' && !hasPerm(permState(), existingSub, 2)) {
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
      if (next.readOnlyNet && (src === '/etc/resolv.conf' || rawDst === '/etc/resolv.conf')) {
        next.flags.readOnlyViolation = 'mv ' + positional.join(' ');
        fail('mv: [READ-ONLY ПРОД] Изменение /etc/resolv.conf запрещено в read-only осмотре! Сбросьте хост кнопкой «Сбросить» для повторной чистой проверки.');
        break;
      }
      if (src === '/') {
        fail(`mv: cannot move '/'`);
        break;
      }
      const srcTrav = checkTraversal(permState(), src);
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
      if (!srcParent || !hasPerm(permState(), srcParent, 2) || !hasPerm(permState(), srcParent, 1)) {
        fail(`mv: cannot move '${positional[0]}': Permission denied`);
        break;
      }
      const dstTrav = checkTraversal(permState(), rawDst);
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
      if (!hasPerm(permState(), dstParent, 2) || !hasPerm(permState(), dstParent, 1)) {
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
      if (next.readOnlyNet && targets.some((t) => normalizePath(next.cwd, t) === '/etc/resolv.conf')) {
        next.flags.readOnlyViolation = 'rm ' + targets.join(' ');
        fail('rm: [READ-ONLY ПРОД] Удаление /etc/resolv.conf запрещено в read-only осмотре! Сбросьте хост кнопкой «Сбросить» для повторной чистой проверки.');
        break;
      }
      const checkRmDir = (dirPath: string): string | null => {
        const dirNode = next.vfs[dirPath];
        if (!dirNode || dirNode.kind !== 'dir') return null;
        const children = Object.keys(next.vfs)
          .filter((p) => p !== '/' && parentPath(p) === dirPath)
          .sort();
        if (!children.length) return null;
        if (!hasPerm(permState(), dirNode, 4) || !hasPerm(permState(), dirNode, 1) || !hasPerm(permState(), dirNode, 2)) {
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
        const travErr = checkTraversal(permState(), target);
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
        if (!pNode || !hasPerm(permState(), pNode, 2) || !hasPerm(permState(), pNode, 1)) {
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
              if (!prevNode || prevNode.kind !== 'dir' || !hasPerm(permState(), prevNode, 2) || !hasPerm(permState(), prevNode, 1)) {
                fail(`mkdir: cannot create directory '${cur}': Permission denied`);
                break;
              }
              next.vfs[cur] = { kind: 'dir', owner: next.user, group: next.groups[0] ?? next.user, mode: '0755' };
              mutated = true;
            }
          }
        } else {
          const travErr = checkTraversal(permState(), target);
          if (travErr) {
            fail(`mkdir: ${travErr}`);
            continue;
          }
          const pNode = next.vfs[parentPath(target)];
          if (!pNode || pNode.kind !== 'dir') {
            fail(`mkdir: cannot create directory '${dirArg}': No such file or directory`);
            continue;
          }
          if (!hasPerm(permState(), pNode, 2) || !hasPerm(permState(), pNode, 1)) {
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
      const travErr = checkTraversal(permState(), target);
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
        if (!hasPerm(permState(), pNode, 2) || !hasPerm(permState(), pNode, 1)) {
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
      const backupStatusQuery = next.backupScript && isBackupStatusQuery(trimmed);
      if (backupStatusQuery) {
        const setup = next.backupScript!;
        stdout = [String(setup.lastExitCode)];
        if (setup.lastExitCode === 0 && setup.directRun && !setup.directRun.checkedStatus) {
          setup.directRun.checkedStatus = true;
          mutated = true;
        }
        break;
      }
      const redirIdx = args.findIndex((a) => a === '>' || a === '>>');
      let textArgs = redirIdx >= 0 ? args.slice(0, redirIdx) : [...args];
      let interpretEscapes = false;
      if (textArgs[0] === '-e') {
        interpretEscapes = true;
        textArgs = textArgs.slice(1);
      } else if (textArgs[0] === '-n') {
        textArgs = textArgs.slice(1);
      }
      let text = textArgs.join(' ');
      if (interpretEscapes) {
        text = text.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
      }
      if (redirIdx >= 0 && args[redirIdx + 1]) {
        const ok = writeFileToVfs(args[redirIdx + 1], text, args[redirIdx] === '>>', 'echo');
        if (ok) {
          pushUniqueFlag(next.flags, 'ranCommands', args[redirIdx] === '>>' ? 'echo-append' : 'echo-write');
        }
      } else {
        stdout = text.split('\n');
      }
      break;
    }

    case 'printf': {
      if (!args.length) {
        fail('printf: укажите строку формата');
        break;
      }
      if (next.backupScript && args[0] === '%s\\n') {
        stdout = args.length > 1 ? args.slice(1) : [''];
        break;
      }
      const rendered = args
        .join(' ')
        .replace(/\\n/g, '\n')
        .replace(/\\t/g, '\t')
        .replace(/\n$/, '');
      stdout = rendered.split('\n');
      break;
    }

    case 'sed': {
      let inPlace = false;
      let quiet = false;
      const expressions: string[] = [];
      const files: string[] = [];
      for (let i = 0; i < args.length; i += 1) {
        const a = args[i];
        if (a === '-i' || a.startsWith('-i.')) {
          inPlace = true;
        } else if (a === '-n') {
          quiet = true;
        } else if (a === '-E' || a === '-r') {
          // JS RegExp already uses extended syntax
        } else if (a === '-iE' || a === '-ir' || a === '-Ei' || a === '-ri') {
          inPlace = true;
        } else if (a === '-e' && args[i + 1] !== undefined) {
          expressions.push(args[++i]);
        } else if (a.startsWith('-')) {
          // ignore unknown short flags gracefully
        } else if (expressions.length === 0) {
          expressions.push(a);
        } else {
          files.push(a);
        }
      }
      if (!expressions.length || !files.length) {
        fail('sed: использование: sed [-i] [-e "s/old/new/"] <выражение> <файл>');
        break;
      }
      const pState = permState();
      const target = resolveArgPath(files[0]);
      const travErr = checkTraversal(pState, target);
      if (travErr) {
        fail(`sed: ${travErr}`);
        break;
      }
      const node = next.vfs[target];
      if (!node) {
        fail(`sed: can't read ${files[0]}: No such file or directory`);
        break;
      }
      if (node.kind === 'dir') {
        fail(`sed: read error on ${files[0]}: Is a directory`);
        break;
      }
      if (!hasPerm(pState, node, 4)) {
        fail(`sed: ${files[0]}: Permission denied`);
        break;
      }
      const applied = applySedExpressions((node.content ?? '').split('\n'), expressions, quiet);
      if (applied.error || !applied.lines) {
        fail(applied.error ?? 'sed: ошибка выражения');
        break;
      }
      if (inPlace) {
        if (!hasPerm(pState, node, 2)) {
          fail(`sed: couldn't edit ${files[0]}: Permission denied (используйте sudo)`);
          break;
        }
        node.content = applied.lines.join('\n');
        mirrorNginxSitePair(next.vfs, target);
        pushUniqueFlag(next.flags, 'ranCommands', 'sed-i');
        mutated = true;
      } else {
        stdout = applied.lines;
        if (!next.flags.readFiles.includes(target)) {
          next.flags.readFiles.push(target);
          mutated = true;
        }
      }
      break;
    }

    case 'tee': {
      const append = args.includes('-a');
      const targetArg = args.find((a) => !a.startsWith('-'));
      if (!targetArg) {
        fail('tee: укажите файл (например: echo "..." | sudo tee -a /etc/sysctl.conf)');
        break;
      }
      fail('tee: используйте через конвейер, например: echo "..." | sudo tee [-a] ' + targetArg);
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
      const parseCidrArg = (raw: string): (LinuxIpv4Addr & { implicitSlash32?: boolean }) | null => {
        const parts = raw.split('/');
        if (parts.length === 1) {
          const address = parts[0];
          if (Number.isNaN(ipToInt(address))) return null;
          return { address, prefix: 32, implicitSlash32: true };
        }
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
          for (const i of list) {
            if (isLinuxInterfaceOperUp(i, next.interfaces)) {
              for (const a of getInterfaceIpv4List(i)) {
                if (pushUniqueFlag(next.flags, 'ranCommands', `ip-addr-verified:${i.name}:${a.address}/${a.prefix}`)) {
                  mutated = true;
                }
              }
            }
          }
        } else if (action === 'add' || action === 'replace' || action === 'del' || action === 'delete') {
          if (next.readOnlyNet) {
            next.flags.readOnlyViolation = `Попытка изменить адрес интерфейса (ip addr ${action}) в read-only режиме`;
            mutated = true;
            fail('Нарушение безопасного read-only осмотра прода: изменение IP-адресов запрещено. Цель заблокирована до сброса хоста.');
            break;
          }
          if (subArgs.length !== 4 || subArgs[2] !== 'dev') {
            fail('Используйте ip addr add|replace|del <IPv4/CIDR> dev <интерфейс>');
            break;
          }
          const parsedCidr = parseCidrArg(subArgs[1]);
          if (!parsedCidr) {
            fail(`Некорректный IPv4/CIDR: ${subArgs[1]}`);
            break;
          }
          const { address, prefix, implicitSlash32 } = parsedCidr;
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
              stdout = [
                implicitSlash32
                  ? `Назначен адрес ${address}/32 на ${iface.name} (Внимание: маска не указана — Linux применил /32, локальная подсеть не создана и шлюз недоступен)`
                  : `Назначен адрес ${address}/${prefix} на ${iface.name}`,
              ];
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
            stdout = [
              implicitSlash32
                ? `Назначен адрес ${address}/32 на ${iface.name} (Внимание: маска не указана — Linux применил /32, локальная подсеть не создана и шлюз недоступен)`
                : `Назначен адрес ${address}/${prefix} на ${iface.name}`,
            ];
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
          if (next.readOnlyNet) {
            next.flags.readOnlyViolation = 'Попытка очистить адреса (ip addr flush) в read-only режиме';
            mutated = true;
            fail('Нарушение безопасного read-only осмотра прода: очистка IP-адресов запрещена. Цель заблокирована до сброса хоста.');
            break;
          }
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
          if (next.readOnlyNet) {
            next.flags.readOnlyViolation = 'Попытка изменить состояние линка (ip link set) в read-only режиме';
            mutated = true;
            fail('Нарушение безопасного read-only осмотра прода: изменение состояния интерфейса запрещено. Цель заблокирована до сброса хоста.');
            break;
          }
          const devName = subArgs[1] === 'dev' ? subArgs[2] : subArgs[1];
          const restSet = subArgs[1] === 'dev' ? subArgs.slice(3) : subArgs.slice(2);
          const mtuIdx = restSet.indexOf('mtu');
          const stateArg = restSet.find((t) => t === 'up' || t === 'down');
          if (!devName || (mtuIdx === -1 && !stateArg)) {
            fail('Используйте ip link set [dev] <интерфейс> up|down | mtu <576..9000>');
            break;
          }
          const iface = next.interfaces.find((i) => i.name === devName);
          if (!iface) {
            fail(`Cannot find device "${devName}"`);
            break;
          }
          const msgs: string[] = [];
          if (mtuIdx !== -1) {
            const mtuVal = Number(restSet[mtuIdx + 1]);
            if (!Number.isInteger(mtuVal) || mtuVal < 576 || mtuVal > 9000) {
              fail(`Error: argument "${restSet[mtuIdx + 1] ?? ''}" is wrong: invalid MTU (допустимо 576..9000)`);
              break;
            }
            iface.mtu = mtuVal;
            pushUniqueFlag(next.flags, 'ranCommands', `ip-link-mtu:${iface.name}:${mtuVal}`);
            msgs.push(`MTU интерфейса ${iface.name} установлен на ${mtuVal}.`);
          }
          if (stateArg) {
            iface.adminUp = stateArg === 'up';
            next.flags.successfulPings = [];
            const oper = isLinuxInterfaceOperUp(iface, next.interfaces);
            msgs.push(
              iface.adminUp && !oper
                ? `Интерфейс ${iface.name} административно UP, но физический линк отсутствует (NO-CARRIER, state DOWN)`
                : `Интерфейс ${iface.name} переведён в состояние ${oper ? 'UP' : 'DOWN'}`
            );
          }
          mutated = true;
          stdout = msgs;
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
          if (next.readOnlyNet) {
            next.flags.readOnlyViolation = `Попытка изменить маршруты (ip route ${action}) в read-only режиме`;
            mutated = true;
            fail('Нарушение безопасного read-only осмотра прода: изменение таблицы маршрутизации запрещено. Цель заблокирована до сброса хоста.');
            break;
          }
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
            fail('RTNETLINK answers: File exists (маршрут по умолчанию уже задан — используйте ip route replace default via <шлюз> или удалите старый через ip route del default)');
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
      } else if (sub === 'n' || sub === 'neigh' || sub === 'neighbor' || sub === 'neighbour') {
        if (pushUniqueFlag(next.flags, 'ranCommands', 'ip-neigh')) mutated = true;
        const lines: string[] = [];
        const bridgeReady = next.interfaces.some((i) => i.name === 'eth0.20' && i.vlanId === 20);
        if (bridgeReady) {
          const l3 = isBridgeL3Ready(next);
          const extGw = options?.externalPing ? options.externalPing('10.20.20.1') : { ok: true, detail: '' };
          const extSrv = options?.externalPing ? options.externalPing('10.20.20.20') : { ok: true, detail: '' };
          if (l3.eth20Up && l3.hasSlash24 && !l3.hasIpConflict && extGw.ok && extSrv.ok) {
            lines.push('10.20.20.1 dev eth0.20 lladdr 00:1a:2b:3c:20:01 REACHABLE');
            lines.push('10.20.20.20 dev eth0.20 lladdr 00:1a:2b:3c:20:20 REACHABLE');
            if (pushUniqueFlag(next.flags, 'ranCommands', 'ip-neigh-reachable')) mutated = true;
          } else {
            lines.push('10.20.20.1 dev eth0.20 FAILED');
            lines.push('10.20.20.20 dev eth0.20 INCOMPLETE');
          }
        } else {
          for (const iface of next.interfaces) {
            if (iface.name === 'lo' || !isLinuxInterfaceOperUp(iface, next.interfaces)) continue;
            const addrs = getInterfaceIpv4List(iface);
            const def = next.routes.find((r) => r.destination === 'default' && r.dev === iface.name && r.gateway);
            if (def?.gateway) {
              const gw = def.gateway;
              const gwInSub = addrs.some((a) => inSubnet(gw, `${a.address}/${a.prefix}`) && a.address !== gw);
              const peerValid = !options?.peerTargets || Boolean(options.peerTargets[gw]);
              const cleanMask = !addrs.some((a) => a.prefix > 24 && !inSubnet(gw, `${a.address}/${a.prefix}`));
              if (gwInSub && peerValid && cleanMask) {
                lines.push(`${gw} dev ${iface.name} lladdr 00:50:79:66:68:01 REACHABLE`);
                if (pushUniqueFlag(next.flags, 'ranCommands', 'ip-neigh-reachable')) mutated = true;
                if (pushUniqueFlag(next.flags, 'ranCommands', `ip-neigh-reachable:${gw}`)) mutated = true;
              } else {
                lines.push(`${gw} dev ${iface.name} FAILED`);
              }
            }
          }
          if (!lines.length) lines.push('(таблица ARP/соседей пуста)');
        }
        stdout = lines;
      } else if (sub === 'xfrm') {
        const xObj = subArgs[0] ?? 'state';
        pushUniqueFlag(next.flags, 'ranCommands', `ip-xfrm-${xObj}`);
        mutated = true;
        if (!next.ipsec) {
          stdout = ['(нет активных записей XFRM IPsec)'];
        } else {
          const rt = options?.externalIpsec;
          const p2Up = rt ? rt.phase2Up : next.ipsec.phase2Up;
          if (next.ipsec) {
            next.ipsec.inspectedLinuxSide = true;
            if (p2Up) next.ipsec.verifiedLinuxSa = true;
          }
          if (xObj === 'policy' || xObj === 'pol') {
            const parsed = parseStrongSwanConf(next.ipsec.loadedConf);
            stdout = [
              `src ${parsed.leftsubnet ?? next.ipsec.expectedLeftSubnet} dst ${parsed.rightsubnet ?? '10.60.20.0/24'}`,
              `	dir out priority 371839 ptype main`,
              `	tmpl src ${next.ipsec.leftIp} dst ${next.ipsec.rightIp} proto esp reqid 1 mode tunnel`,
              `src ${parsed.rightsubnet ?? '10.60.20.0/24'} dst ${parsed.leftsubnet ?? next.ipsec.expectedLeftSubnet}`,
              `	dir in priority 371839 ptype main`,
              `	tmpl src ${next.ipsec.rightIp} dst ${next.ipsec.leftIp} proto esp reqid 1 mode tunnel`,
            ];
          } else if (p2Up) {
            stdout = [
              `src ${next.ipsec.leftIp} dst ${next.ipsec.rightIp}`,
              `	proto esp spi 0xc4a19f02 reqid 1 mode tunnel`,
              `	auth-trunc hmac(sha256) 0x9f2c... 128`,
              `	enc cbc(aes) 0x7b4a... (256-bit)`,
              `	sel src ${next.ipsec.expectedLeftSubnet} dst ${next.ipsec.expectedRightSubnet}`,
              `src ${next.ipsec.rightIp} dst ${next.ipsec.leftIp}`,
              `	proto esp spi 0x8e31b410 reqid 1 mode tunnel`,
              `	auth-trunc hmac(sha256) 0x41da... 128`,
              `	enc cbc(aes) 0x3e91... (256-bit)`,
              `	sel src ${next.ipsec.expectedRightSubnet} dst ${next.ipsec.expectedLeftSubnet}`,
            ];
          } else {
            stdout = [
              `(XFRM state пуст — Phase 2 ESP SA не установлена: ${rt?.failureReason ?? next.ipsec.failureReason ?? 'INACTIVE'})`,
            ];
          }
        }
      } else {
        fail(
          sub
            ? `Object "${sub}" is unknown, try "ip help".`
            : 'ip: используйте ip a|addr | ip l|link | ip r|route | ip n|neigh | ip xfrm state|policy'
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
      const rawHostTarget = normalizeLegacyBranchIpv4(parsedPing.target.replace(/\.$/, ''));
      const isLiteralIp = /^\d+\.\d+\.\d+\.\d+$/.test(rawHostTarget);
      let targetIp = resolveEtcHostsTarget(next, rawHostTarget);
      let resolvedViaDns = false;
      const hostsHit = !isLiteralIp ? findEtcHostsIp(next, rawHostTarget) : null;
      if (!isLiteralIp && !hostsHit && next.dns) {
        const nameservers = parseResolvNameservers(next);
        for (const ns of nameservers) {
          const qr = queryDnsServer(next, rawHostTarget, ns);
          if (qr.status === 'NOERROR' && qr.ip) {
            targetIp = qr.ip;
            resolvedViaDns = true;
            break;
          }
          if (qr.status === 'NXDOMAIN') {
            break;
          }
        }
      }
      const count = parsedPing.count;
      pingTarget = targetIp;
      const buildReplies = (ip: string, baseMs: number, suffix = '') =>
        Array.from({ length: count }, (_, idx) => {
          const rtt = Math.max(0.03, baseMs + ((idx % 3) - 1) * 0.06).toFixed(2);
          return `64 bytes from ${ip}: icmp_seq=${idx + 1} ttl=64 time=${rtt} ms${suffix}`;
        });
      if (next.capstone102 && targetIp === CAPSTONE_102_IP) {
        const src = parsedPing.sourceIface;
        const eth = next.interfaces.find((iface) => iface.name === 'eth0');
        const routeReady = capstone102ClientRoute(next) && (!src || src === eth?.name || src === eth?.ipv4?.address);
        const path = options?.externalPing?.(targetIp);
        pingOk = Boolean(routeReady && path?.ok);
        if (next.capstone102.pingVerified !== pingOk) {
          next.capstone102.pingVerified = pingOk;
          mutated = true;
        }
        if (!pingOk) {
          fail(routeReady && path
            ? `PING ${targetIp}: ${count} packets transmitted, 0 received · ${path.detail}`
            : `ping: connect: Network is unreachable (${targetIp})`);
          break;
        }
        stdout = [
          `PING ${targetIp} from ${eth?.ipv4?.address}: 56 data bytes`,
          ...buildReplies(targetIp, 0.5),
          `${count} packets transmitted, ${count} received, 0% packet loss`,
        ];
        break;
      }
      if (targetIp === '127.0.0.1' || targetIp === 'localhost') {
        pingOk = true;
        if (!next.flags.successfulPings.includes(targetIp)) { next.flags.successfulPings.push(targetIp); mutated = true; }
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
        fail(`ping: ${parsedPing.target}: Temporary failure in name resolution (проверьте /etc/hosts и /etc/resolv.conf)`);
        break;
      }

      // WireGuard Lab 7.1 (Site-to-Site VLSM) & Lab 7.2 (FORWARD + PMTUD/MTU)
      if (next.wireguard && (targetIp === next.wireguard.peerTunnelIp || targetIp === next.wireguard.remoteTestIp)) {
        const wg = next.wireguard;
        const pSize = parsedPing.packetSize ?? 56;
        const dfSet = parsedPing.pmtuMode === 'do';
        if (wg.mode === 's2s-vlsm') {
          const ev = evaluateWireGuardS2s(wg, wg.loadedConf);
          if (!wg.interfaceUp) {
            pingOk = false;
            stdout = [
              `PING ${targetIp} (${targetIp}) ${pSize}(${pSize + 28}) bytes of data.`,
              `--- ${targetIp} ping statistics ---`,
              `${count} packets transmitted, 0 received, 100% packet loss`,
              `Причина: интерфейс wg0 не поднят. Настройте /etc/wireguard/wg0.conf и выполните wg-quick up wg0.`,
            ];
            break;
          }
          if (!ev.handshakeOk) {
            pingOk = false;
            stdout = [
              `PING ${targetIp} (${targetIp}) ${pSize}(${pSize + 28}) bytes of data.`,
              `--- ${targetIp} ping statistics ---`,
              `${count} packets transmitted, 0 received, 100% packet loss`,
              ev.keysSwapped
                ? `Причина (Ловушка 3): перепутаны ключи в /etc/wireguard/wg0.conf (handshake не установлен).`
                : `Причина: WireGuard handshake с ${wg.expectedEndpoint} не установлен (проверьте PrivateKey, PublicKey, Endpoint).`,
            ];
            break;
          }
          if (targetIp === wg.remoteTestIp && !ev.hasRemoteLan && !ev.hasDefaultZero && !ev.hasSlash24Overlap) {
            pingOk = false;
            stdout = [
              `PING ${targetIp} (${targetIp}) ${pSize}(${pSize + 28}) bytes of data.`,
              `From ${wg.localTunnelCidr.split('/')[0]} icmp_seq=1 Destination Host Unreachable`,
              `--- ${targetIp} ping statistics ---`,
              `${count} packets transmitted, 0 received, 100% packet loss`,
              `Причина (Ловушка 1): в AllowedIPs указан только туннельный адрес ${wg.peerTunnelIp}/32 без подсети филиала ${wg.remoteLanCidr}.`,
            ];
            break;
          }
          if (ev.hasDefaultZero) {
            pingOk = false;
            stdout = [
              `PING ${targetIp} (${targetIp}) ${pSize}(${pSize + 28}) bytes of data.`,
              `--- ${targetIp} ping statistics ---`,
              `${count} packets transmitted, 0 received, 100% packet loss`,
              `Причина (Ловушка 2): AllowedIPs = 0.0.0.0/0 перехватил default-маршрут и сломал WAN-связность HQ. Укажите узкие префиксы: ${wg.peerTunnelIp}/32, ${wg.remoteLanCidr}.`,
            ];
            break;
          }
          if (ev.hasSlash24Overlap) {
            pingOk = false;
            stdout = [
              `PING ${targetIp} (${targetIp}) ${pSize}(${pSize + 28}) bytes of data.`,
              `--- ${targetIp} ping statistics ---`,
              `${count} packets transmitted, 0 received, 100% packet loss`,
              `Причина (Ловушка 3): 10.10.0.0/24 в AllowedIPs перекрывает локальную подсеть HQ 10.10.0.0/25! Укажите точную VLSM-маску ${wg.remoteLanCidr}.`,
            ];
            break;
          }
          pingOk = true;
          if (!next.flags.successfulPings.includes(targetIp)) { next.flags.successfulPings.push(targetIp); mutated = true; }
          stdout = [
            `PING ${targetIp} (${targetIp}) ${pSize}(${pSize + 28}) bytes of data.`,
            ...buildReplies(targetIp, targetIp === wg.peerTunnelIp ? 11.4 : 13.8, ' (via wg0)'),
            `--- ${targetIp} ping statistics ---`,
            `${count} packets transmitted, ${count} received, 0% packet loss`,
          ];
          break;
        }
        // Lab 7.2: mtu-forward
        const fwd = evaluateWireGuardForward(next);
        const mtuFix = evaluateWireGuardMtuFix(next);
        if (targetIp === wg.peerTunnelIp) {
          pingOk = true;
          if (!next.flags.successfulPings.includes(targetIp)) { next.flags.successfulPings.push(targetIp); mutated = true; }
          stdout = [
            `PING ${targetIp} (${targetIp}) ${pSize}(${pSize + 28}) bytes of data.`,
            ...buildReplies(targetIp, 9.2, ' (via wg0)'),
            `--- ${targetIp} ping statistics ---`,
            `${count} packets transmitted, ${count} received, 0% packet loss`,
          ];
          break;
        }
        // Target is remote branch host 10.40.2.20
        const ipPacketLen = pSize + 28;
        if (!fwd.trafficPermitted) {
          pingOk = false;
          if (dfSet && pSize >= 1393) wg.pmtudReproduced = true;
          mutated = true;
          stdout = [
            `PING ${targetIp} (${targetIp}) ${pSize}(${ipPacketLen}) bytes of data.`,
            `--- ${targetIp} ping statistics ---`,
            `${count} packets transmitted, 0 received, 100% packet loss`,
            fwd.oneWayOnly
              ? `Причина (Ловушка 2): в iptables FORWARD разрешено только одно направление — ответные пакеты с wg0 на eth1 отбрасываются политикой DROP.`
              : `Причина: цепочка iptables FORWARD имеет политику DROP и не пропускает транзит eth1 <-> wg0.`,
          ];
          break;
        }
        if (dfSet && ipPacketLen > mtuFix.currentMtu) {
          pingOk = false;
          wg.pmtudReproduced = true;
          mutated = true;
          stdout = [
            `PING ${targetIp} (${targetIp}) ${pSize}(${ipPacketLen}) bytes of data.`,
            `ping: local error: message too long, mtu=${mtuFix.currentMtu}`,
            `--- ${targetIp} ping statistics ---`,
            `${count} packets transmitted, 0 received, +${count} errors, 100% packet loss`,
          ];
          break;
        }
        if (ipPacketLen > wg.pathMtu) {
          pingOk = false;
          wg.pmtudReproduced = true;
          mutated = true;
          stdout = [
            `PING ${targetIp} (${targetIp}) ${pSize}(${ipPacketLen}) bytes of data.`,
            `--- ${targetIp} ping statistics ---`,
            `${count} packets transmitted, 0 received, 100% packet loss`,
            `Причина (PMTUD blackhole): размер IP-пакета ${ipPacketLen} байт превышает полезный MTU WireGuard (${wg.pathMtu}), а wg0 имеет завышенный MTU ${mtuFix.currentMtu}.`,
          ];
          break;
        }
        pingOk = true;
        if (!next.flags.successfulPings.includes(targetIp)) { next.flags.successfulPings.push(targetIp); mutated = true; }
        if (pSize <= 100) wg.smallPingOk = true;
        if (pSize >= 1200 && pSize <= 1392) wg.largePingVerifiedOk = true;
        mutated = true;
        stdout = [
          `PING ${targetIp} (${targetIp}) ${pSize}(${ipPacketLen}) bytes of data.`,
          ...buildReplies(targetIp, 14.5, ' (via eth1 -> wg0)'),
          `--- ${targetIp} ping statistics ---`,
          `${count} packets transmitted, ${count} received, 0% packet loss`,
        ];
        if (pSize <= 100 && !mtuFix.pmtudFixedForHttps) {
          stdout.push('Внимание (Ловушка 1): малые ICMP-пакеты проходят, но крупный трафик (HTTPS/TLS) по-прежнему упирается в PMTUD blackhole из-за MTU 1500 на wg0! Проверьте ping -M do -s 1400 10.40.2.20 и curl https://10.40.2.20.');
        }
        break;
      }

      // IPsec Lab 9.3: vpn-gw01 <-> ISR-BRANCH (10.60.2.10)
      if (next.ipsec && targetIp === next.ipsec.remoteLanTestIp) {
        const ipsec = next.ipsec;
        const rt = options?.externalIpsec;
        const p1 = rt ? rt.phase1Up : ipsec.phase1Up;
        const p2 = rt ? rt.phase2Up : ipsec.phase2Up;
        if (!p1) {
          pingOk = false;
          stdout = [
            `PING ${targetIp} (${targetIp}) 56(84) bytes of data.`,
            `--- ${targetIp} ping statistics ---`,
            `${count} packets transmitted, 0 received, 100% packet loss`,
            `Причина: IPsec Phase 1 (IKE) с ISR-BRANCH (${ipsec.rightIp}) не установлена (${rt?.failureReason ?? ipsec.failureReason ?? 'NO_PROPOSAL_CHOSEN'}). Проверьте обе стороны!`,
          ];
          break;
        }
        if (!p2) {
          pingOk = false;
          stdout = [
            `PING ${targetIp} (${targetIp}) 56(84) bytes of data.`,
            `--- ${targetIp} ping statistics ---`,
            `${count} packets transmitted, 0 received, 100% packet loss`,
            `Причина (Ловушка 2): Phase 1 активна (QM_IDLE), но Phase 2 (ESP Child SA) отклонена (${rt?.failureReason ?? ipsec.failureReason ?? 'TS_UNACCEPTABLE'}) — сверьте rightsubnet в /etc/ipsec.conf с подсетью филиала 10.60.2.0/24.`,
          ];
          break;
        }
        pingOk = true;
        if (!next.flags.successfulPings.includes(targetIp)) { next.flags.successfulPings.push(targetIp); mutated = true; }
        ipsec.phase1Up = true;
        ipsec.phase2Up = true;
        ipsec.pktsEncaps += count;
        ipsec.pktsDecaps += count;
        mutated = true;
        stdout = [
          `PING ${targetIp} (${targetIp}) 56(84) bytes of data.`,
          ...buildReplies(targetIp, 12.1, ' (ESP tunnel -> ISR-BRANCH)'),
          `--- ${targetIp} ping statistics ---`,
          `${count} packets transmitted, ${count} received, 0% packet loss`,
        ];
        break;
      }
      // Select egress NIC via -I (supports interface name, local interface IP, or LAN subnet client IP), then LPM
      let primaryNic: LinuxInterface | undefined;
      let sourceFromLan = false;
      if (parsedPing.sourceIface) {
        const srcSpec = parsedPing.sourceIface;
        primaryNic =
          next.interfaces.find((i) => i.name === srcSpec) ??
          next.interfaces.find((i) => getInterfaceIpv4List(i).some((a) => a.address === srcSpec)) ??
          next.interfaces.find(
            (i) => i.name !== 'lo' && getInterfaceIpv4List(i).some((a) => inSubnet(srcSpec, `${a.address}/${a.prefix}`))
          );
        if (primaryNic && next.nat && primaryNic.name === 'eth1') {
          sourceFromLan = true;
        }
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
          if (peer.vlanId !== undefined && primaryNic.vlanId !== peer.vlanId) {
            pingOk = false;
            fail(
              `PING ${targetIp} (${targetIp}) 56(84) bytes of data.\n--- ${targetIp} ping statistics ---\n${count} packets transmitted, 0 received, 100% packet loss — интерфейс ${primaryNic.name} не использует 802.1Q VLAN ${peer.vlanId}`
            );
            break;
          }
          if (nicAddrs.some((a) => a.address === targetIp || (peer.gatewayIp && a.address === peer.gatewayIp))) {
            pingOk = false;
            fail(
              `PING ${targetIp} (${targetIp}) 56(84) bytes of data.\n--- ${targetIp} ping statistics ---\n${count} packets transmitted, 0 received, 100% packet loss — конфликт IP-адресов на интерфейсе ${primaryNic.name}`
            );
            break;
          }
          if (peer.requiresGateway) {
            const defRoute = next.routes.find((r) => r.destination === 'default');
            const gwIp = defRoute?.gateway;
            const gwInSub = Boolean(gwIp) && nicAddrs.some((a) => inSubnet(gwIp!, `${a.address}/${a.prefix}`));
            if (!defRoute || defRoute.dev !== primaryNic.name || !gwIp || (peer.gatewayIp && gwIp !== peer.gatewayIp) || !gwInSub) {
              pingOk = false;
              fail(
                `PING ${targetIp} (${targetIp}) 56(84) bytes of data.\n--- ${targetIp} ping statistics ---\n${count} packets transmitted, 0 received, 100% packet loss — неверный или недостижимый default gateway (ожидается ${peer.gatewayIp ?? 'шлюз'} через ${primaryNic.name})`
              );
              break;
            }
          } else {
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
          if (next.nat && sourceFromLan) {
            const wanIface = next.interfaces.find((i) => i.name === 'eth0');
            const wanAddr = wanIface ? getInterfaceIpv4List(wanIface)[0]?.address : undefined;
            const hasWanDefault = Boolean(
              defaultRoute &&
                defaultRoute.dev === 'eth0' &&
                defaultRoute.gateway &&
                (!peer.gatewayIp || defaultRoute.gateway === peer.gatewayIp)
            );
            const wanMasqRule = next.nat.natRules.find(
              (r) =>
                r.chain === 'POSTROUTING' &&
                r.target === 'MASQUERADE' &&
                r.outInterface === 'eth0' &&
                (!r.source || r.source === '0.0.0.0/0' || r.source === '10.30.0.0/24')
            );
            const wrongLanMasqRule = next.nat.natRules.find(
              (r) => r.chain === 'POSTROUTING' && r.target === 'MASQUERADE' && r.outInterface === 'eth1'
            );
            if (!hasWanDefault) {
              pingOk = false;
              fail(`ping: connect: Network is unreachable (нет default route через WAN eth0 для ${targetIp})`);
            } else if (next.nat.ipForward !== 1) {
              pingOk = false;
              fail(
                `PING ${targetIp} (${targetIp}) from ${primaryAddr.address} (${primaryNic.name}) 56(84) bytes of data.\n--- ${targetIp} ping statistics ---\n${count} packets transmitted, 0 received, 100% packet loss — форвардинг ядра выключен (net.ipv4.ip_forward = 0), пакеты из LAN не маршрутизируются`
              );
            } else if (!wanMasqRule && wrongLanMasqRule) {
              pingOk = false;
              fail(
                `PING ${targetIp} (${targetIp}) from ${primaryAddr.address} (${primaryNic.name}) 56(84) bytes of data.\n--- ${targetIp} ping statistics ---\n${count} packets transmitted, 0 received, 100% packet loss — правило MASQUERADE повешено на внутренний интерфейс eth1 вместо WAN-интерфейса eth0, трафик не транслируется наружу`
              );
            } else if (!wanMasqRule) {
              pingOk = false;
              fail(
                `PING ${targetIp} (${targetIp}) from ${primaryAddr.address} (${primaryNic.name}) 56(84) bytes of data.\n--- ${targetIp} ping statistics ---\n${count} packets transmitted, 0 received, 100% packet loss — отсутствует NAT MASQUERADE на WAN-интерфейсе eth0 (внешний узел не знает маршрута к 10.30.0.0/24)`
              );
            } else {
              wanMasqRule.pkts += count;
              wanMasqRule.bytes += count * 84;
              next.nat.lanNatVerified = true;
              pushUniqueFlag(next.flags, 'ranCommands', 'nat-ping-lan-ok');
              mutated = true;
              pingOk = true;
              if (!next.flags.successfulPings.includes(targetIp)) { next.flags.successfulPings.push(targetIp); mutated = true; }
              stdout = [
                `PING ${targetIp} (${targetIp}) from ${primaryAddr.address} (${primaryNic.name}) 56(84) bytes of data.`,
                ...buildReplies(targetIp, 11.4, wanAddr ? ` [NAT MASQUERADE via eth0 ${wanAddr}]` : ''),
                `--- ${targetIp} ping statistics ---`,
                `${count} packets transmitted, ${count} received, 0% packet loss (счётчик NAT POSTROUTING: +${count} pkts)`,
              ];
              if (!next.flags.successfulPings.includes(targetIp)) {
                next.flags.successfulPings.push(targetIp);
              }
              break;
            }
          } else if (gwOk && nicAddrs.some((a) => inSubnet(a.address, peer.subnet))) {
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
          const pingHeader = isLiteralIp
            ? `PING ${targetIp} (${targetIp}) 56(84) bytes of data.`
            : `PING ${rawHostTarget} (${targetIp}) 56(84) bytes of data.`;
          stdout = [
            pingHeader,
            ...buildReplies(targetIp, 0.82),
            `--- ${rawHostTarget} ping statistics ---`,
            `${count} packets transmitted, ${count} received, 0% packet loss (модель сетевого стека)`,
          ];
          if (!next.flags.successfulPings.includes(targetIp)) {
            next.flags.successfulPings.push(targetIp);
            mutated = true;
          }
          if (resolvedViaDns && !isLiteralIp) {
            if (pushUniqueFlag(next.flags, 'ranCommands', `dns-verified:${rawHostTarget.toLowerCase()}=${targetIp}`)) {
              mutated = true;
            }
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
      const listeningEntries = next.services
        .filter((s) => s.status === 'active')
        .flatMap((s) => {
          const plist = s.ports && s.ports.length ? s.ports : s.port ? [s.port] : [];
          return plist.map((port) => ({ name: s.name, proto: s.proto ?? 'tcp', port }));
        });
      stdout = [
        'Netid  State   Recv-Q Send-Q  Local Address:Port   Peer Address:Port  Process',
        ...listeningEntries.map(
          (s) =>
            `${s.proto.padEnd(6)} LISTEN  0      128     0.0.0.0:${String(s.port).padEnd(12)} 0.0.0.0:*          users:(("${s.name}"))`
        ),
      ];
      if (!listeningEntries.length) stdout.push('(нет активных прослушивающих сокетов)');
      if (pushUniqueFlag(next.flags, 'ranCommands', 'ss')) mutated = true;
      for (const s of listeningEntries) {
        if (pushUniqueFlag(next.flags, 'observedListeningSockets', `${s.name}:${s.port}`)) {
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

    case 'dig': {
      let explicitServer: string | undefined;
      let shortMode = false;
      let queryName: string | undefined;
      for (const a of args) {
        if (a.startsWith('@') && a.length > 1) {
          explicitServer = a.slice(1);
        } else if (a === '+short') {
          shortMode = true;
        } else if (a.startsWith('+') || a.startsWith('-')) {
          continue;
        } else if (['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'ANY', 'IN'].includes(a.toUpperCase())) {
          continue;
        } else if (!queryName) {
          queryName = a.replace(/\.$/, '');
        }
      }
      if (!queryName) {
        fail('dig: укажите доменное имя (например: dig api.corp.local или dig @10.20.4.2 db.corp.local)');
        break;
      }
      if (pushUniqueFlag(next.flags, 'ranCommands', 'dig')) mutated = true;
      if (pushUniqueFlag(next.flags, 'ranCommands', 'dns-diag')) mutated = true;
      const nameservers = explicitServer ? [explicitServer] : parseResolvNameservers(next);
      if (!nameservers.length) {
        fail(';; connection timed out; no servers could be reached (/etc/resolv.conf не содержит nameserver)', 9);
        break;
      }
      let finalRes: { status: 'NOERROR' | 'NXDOMAIN' | 'TIMEOUT'; ip?: string; server: string } = {
        status: 'TIMEOUT',
        server: nameservers[0],
      };
      for (const ns of nameservers) {
        const qr = queryDnsServer(next, queryName, ns);
        finalRes = qr;
        if (qr.status !== 'TIMEOUT') break;
      }
      if (finalRes.status === 'TIMEOUT') {
        fail(
          `; <<>> DiG 9.18 <<>> ${queryName}\n;; communications error to ${finalRes.server}#53: timed out\n;; no servers could be reached`,
          9
        );
        break;
      }
      if (finalRes.status === 'NXDOMAIN') {
        stdout = shortMode
          ? []
          : [
              `; <<>> DiG 9.18 <<>> ${queryName}`,
              `;; ->>HEADER<<- opcode: QUERY, status: NXDOMAIN, id: 4219`,
              `;; SERVER: ${finalRes.server}#53(${finalRes.server}) (UDP)`,
            ];
        break;
      }
      stdout = shortMode
        ? [finalRes.ip!]
        : [
            `; <<>> DiG 9.18 <<>> ${queryName}`,
            `;; ->>HEADER<<- opcode: QUERY, status: NOERROR, id: 4219`,
            `;; QUESTION SECTION:`,
            `;${queryName}.			IN	A`,
            `;; ANSWER SECTION:`,
            `${queryName}.		300	IN	A	${finalRes.ip}`,
            `;; SERVER: ${finalRes.server}#53(${finalRes.server}) (UDP)`,
          ];
      if (!explicitServer && finalRes.ip) {
        if (pushUniqueFlag(next.flags, 'ranCommands', `dns-verified:${queryName.toLowerCase()}=${finalRes.ip}`)) {
          mutated = true;
        }
      }
      break;
    }

    case 'nslookup': {
      const pos = args.filter((a) => !a.startsWith('-'));
      if (!pos.length) {
        fail('nslookup: укажите имя хоста (например: nslookup api.corp.local)');
        break;
      }
      const queryName = pos[0].replace(/\.$/, '');
      const explicitServer = pos[1];
      if (pushUniqueFlag(next.flags, 'ranCommands', 'nslookup')) mutated = true;
      if (pushUniqueFlag(next.flags, 'ranCommands', 'dns-diag')) mutated = true;
      const nameservers = explicitServer ? [explicitServer] : parseResolvNameservers(next);
      if (!nameservers.length) {
        fail(';; connection timed out; no servers could be reached');
        break;
      }
      let finalRes = queryDnsServer(next, queryName, nameservers[0]);
      for (const ns of nameservers) {
        finalRes = queryDnsServer(next, queryName, ns);
        if (finalRes.status !== 'TIMEOUT') break;
      }
      if (finalRes.status === 'TIMEOUT') {
        fail(`;; communications error to ${finalRes.server}#53: timed out\n;; no servers could be reached`);
        break;
      }
      if (finalRes.status === 'NXDOMAIN') {
        fail(`Server:		${finalRes.server}\n** server can't find ${queryName}: NXDOMAIN`);
        break;
      }
      stdout = [
        `Server:		${finalRes.server}`,
        `Address:	${finalRes.server}#53`,
        '',
        `Name:	${queryName}`,
        `Address: ${finalRes.ip}`,
      ];
      if (!explicitServer && finalRes.ip) {
        if (pushUniqueFlag(next.flags, 'ranCommands', `dns-verified:${queryName.toLowerCase()}=${finalRes.ip}`)) {
          mutated = true;
        }
      }
      break;
    }

    case 'getent': {
      const db = (args[0] ?? '').toLowerCase();
      const key = args[1]?.replace(/\.$/, '');
      if ((db !== 'hosts' && db !== 'ahosts') || !key) {
        fail('getent: использование: getent hosts <hostname>');
        break;
      }
      if (pushUniqueFlag(next.flags, 'ranCommands', 'getent')) mutated = true;
      if (pushUniqueFlag(next.flags, 'ranCommands', 'dns-diag')) mutated = true;
      // NSS order: files (/etc/hosts) -> dns (/etc/resolv.conf)
      const hostsIp = findEtcHostsIp(next, key);
      if (hostsIp) {
        stdout = [`${hostsIp.padEnd(16)}${key}  # source: /etc/hosts`];
        break;
      }
      const nameservers = parseResolvNameservers(next);
      let resolvedIp: string | undefined;
      for (const ns of nameservers) {
        const qr = queryDnsServer(next, key, ns);
        if (qr.status === 'NOERROR' && qr.ip) {
          resolvedIp = qr.ip;
          break;
        }
      }
      if (!resolvedIp) {
        exitCode = 2;
        stderr = [`getent: не удалось разрешить '${key}' (проверьте /etc/hosts и /etc/resolv.conf)`];
        break;
      }
      stdout = [`${resolvedIp.padEnd(16)}${key}  # source: dns`];
      if (pushUniqueFlag(next.flags, 'ranCommands', `dns-verified:${key.toLowerCase()}=${resolvedIp}`)) {
        mutated = true;
      }
      break;
    }

    case 'tcpdump': {
      let iface = 'eth0';
      const filterTokens: string[] = [];
      for (let i = 0; i < args.length; i += 1) {
        const a = args[i];
        if (a === '-i' && args[i + 1]) {
          iface = args[++i];
        } else if (/^-[a-zA-Z]*i$/.test(a) && args[i + 1]) {
          iface = args[++i];
        } else if (a === '-c' && args[i + 1]) {
          i += 1;
        } else if (a.startsWith('-')) {
          continue;
        } else {
          filterTokens.push(a.toLowerCase());
        }
      }
      const nic = next.interfaces.find((x) => x.name === iface);
      if (iface !== 'any' && !nic) {
        fail(`tcpdump: ${iface}: No such device exists`);
        break;
      }
      const srcIp = nic ? getInterfaceIpv4List(nic)[0]?.address ?? '10.20.4.20' : '10.20.4.20';
      const filterStr = filterTokens.join(' ');
      const wantsDns = !filterStr || filterStr.includes('53') || filterStr.includes('dns') || filterStr.includes('udp');
      if (pushUniqueFlag(next.flags, 'ranCommands', 'tcpdump')) mutated = true;
      if (wantsDns) {
        if (pushUniqueFlag(next.flags, 'ranCommands', 'tcpdump-53')) mutated = true;
        if (pushUniqueFlag(next.flags, 'ranCommands', 'dns-diag')) mutated = true;
      }
      const nameservers = parseResolvNameservers(next);
      const activeNs = nameservers[0] ?? '10.20.4.254';
      const isLiveNs = Boolean(next.dns?.servers[activeNs]);
      stdout = [
        `tcpdump: verbose output suppressed, use -v[v]... for full protocol decode`,
        `listening on ${iface}, link-type EN10MB (Ethernet), snapshot length 262144 bytes`,
      ];
      if (!wantsDns) {
        stdout.push(`0 packets captured (фильтр '${filterStr}')`);
        break;
      }
      if (!isLiveNs) {
        stdout.push(
          `12:04:11.102418 IP ${srcIp}.51422 > ${activeNs}.53: 41802+ A? db.corp.local. (31)`,
          `12:04:16.103105 IP ${srcIp}.51422 > ${activeNs}.53: 41802+ A? db.corp.local. (31)`,
          `12:04:21.104012 IP ${srcIp}.51422 > ${activeNs}.53: 41802+ A? db.corp.local. (31)`,
          `3 packets captured (исходящие UDP/53 запросы на ${activeNs} уходят без ответа — резолвер недоступен)`
        );
      } else {
        const apiIp = next.dns?.servers[activeNs]?.['api.corp.local'] ?? '10.20.4.50';
        const dbIp = next.dns?.servers[activeNs]?.['db.corp.local'] ?? '10.20.4.55';
        stdout.push(
          `12:05:01.011204 IP ${srcIp}.52104 > ${activeNs}.53: 19211+ A? api.corp.local. (32)`,
          `12:05:01.011940 IP ${activeNs}.53 > ${srcIp}.52104: 19211 1/0/0 A ${apiIp} (48)`,
          `12:05:01.014510 IP ${srcIp}.52105 > ${activeNs}.53: 19212+ A? db.corp.local. (31)`,
          `12:05:01.015112 IP ${activeNs}.53 > ${srcIp}.52105: 19212 1/0/0 A ${dbIp} (47)`,
          `4 packets captured (резолвер ${activeNs}:53 отвечает штатно)`
        );
      }
      break;
    }

    case 'sshd': {
      if (args.includes('-t') || args.includes('-T')) {
        const cfg = next.vfs['/etc/ssh/sshd_config'];
        if (!cfg || cfg.kind !== 'file') {
          fail('/etc/ssh/sshd_config: No such file or directory', 255);
          break;
        }
        const parsed = parseSshdConfig(cfg.content ?? '');
        if (!parsed.valid) {
          fail(parsed.error ?? '/etc/ssh/sshd_config: syntax error', 255);
          break;
        }
        if (next.sshHardening) {
          next.sshHardening.validatedConfigContent = cfg.content ?? '';
        }
        pushUniqueFlag(next.flags, 'ranCommands', 'sshd-t-ok');
        mutated = true;
        if (args.includes('-T')) {
          stdout = [
            `port ${parsed.port}`,
            `permitrootlogin ${parsed.permitRootLogin}`,
            `passwordauthentication ${parsed.passwordAuth}`,
            `pubkeyauthentication ${parsed.pubkeyAuth}`,
            `strictmodes ${parsed.strictModes}`,
          ];
        } else {
          stdout = ['sshd -t: синтаксис /etc/ssh/sshd_config корректен (OK)'];
        }
      } else {
        fail('sshd: используйте sshd -t для проверки синтаксиса конфигурации');
      }
      break;
    }

    case 'sysctl': {
      if (!next.nat) {
        if (args.includes('net.ipv4.ip_forward')) {
          stdout = ['net.ipv4.ip_forward = 0'];
          break;
        }
        fail('sysctl: модуль параметров ядра не настроен на этом хосте');
        break;
      }
      const first = args[0] ?? '';
      if (first === '-w') {
        const expr = args.slice(1).join('').replace(/\s+/g, '');
        const m = expr.match(/^net\.ipv4\.ip_forward=([01])$/);
        if (!m) {
          fail(`sysctl: некорректный параметр '${args.slice(1).join(' ')}' (ожидается net.ipv4.ip_forward=1 или 0)`);
          break;
        }
        const val: 0 | 1 = m[1] === '1' ? 1 : 0;
        next.nat.ipForward = val;
        if (next.vfs['/proc/sys/net/ipv4/ip_forward']) {
          next.vfs['/proc/sys/net/ipv4/ip_forward'].content = String(val);
        }
        pushUniqueFlag(next.flags, 'ranCommands', 'sysctl-write');
        mutated = true;
        stdout = [`net.ipv4.ip_forward = ${val}`];
      } else if (first === '-p' || first === '--system') {
        const targetFile = first === '-p' && args[1] ? resolveArgPath(args[1]) : null;
        const filesToLoad = targetFile
          ? [targetFile]
          : [
              '/etc/sysctl.conf',
              ...Object.keys(next.vfs)
                .filter((p) => /^\/etc\/sysctl\.d\/[^/]+\.conf$/.test(p) && next.vfs[p].kind === 'file')
                .sort(),
            ];
        let appliedVal: 0 | 1 | null = null;
        for (const f of filesToLoad) {
          const node = next.vfs[f];
          if (!node) {
            if (targetFile) {
              fail(`sysctl: cannot open "${args[1]}": No such file or directory`);
              break;
            }
            continue;
          }
          const v = parseSysctlIpForwardFromContent(node.content ?? '');
          if (v !== null) appliedVal = v;
        }
        if (exitCode !== 0) break;
        if (appliedVal !== null) {
          next.nat.ipForward = appliedVal;
          if (next.vfs['/proc/sys/net/ipv4/ip_forward']) {
            next.vfs['/proc/sys/net/ipv4/ip_forward'].content = String(appliedVal);
          }
          pushUniqueFlag(next.flags, 'ranCommands', 'sysctl-write');
          pushUniqueFlag(next.flags, 'ranCommands', 'sysctl-p');
          mutated = true;
          stdout = [`net.ipv4.ip_forward = ${appliedVal}`];
        } else {
          stdout = ['(нет активных параметров в конфигурации sysctl)'];
        }
      } else if (first === '-a' || first === '-n' || first === 'net.ipv4.ip_forward' || !first) {
        const key = first === '-n' ? args[1] : first;
        if (first === '-n' && key && key !== 'net.ipv4.ip_forward') {
          fail(`sysctl: cannot stat /proc/sys/${key.replace(/\./g, '/')}: No such file or directory`);
          break;
        }
        if (pushUniqueFlag(next.flags, 'ranCommands', 'sysctl-read')) mutated = true;
        stdout = [first === '-n' ? String(next.nat.ipForward) : `net.ipv4.ip_forward = ${next.nat.ipForward}`];
      } else {
        fail(`sysctl: неизвестный параметр '${first}' (доступно: net.ipv4.ip_forward, -w, -p, --system)`);
      }
      break;
    }

    case 'iptables': {
      if (!next.nat) {
        next.nat = { ipForward: 0, natRules: [] };
      }
      if (!next.filterRules) next.filterRules = [];
      if (!next.mangleRules) next.mangleRules = [];
      if (!next.filterForwardPolicy) next.filterForwardPolicy = 'ACCEPT';

      let table = 'filter';
      let action: 'list' | 'save' | 'append' | 'insert' | 'delete' | 'flush' | 'policy' | null = null;
      let chain = '';
      let policyTarget: 'ACCEPT' | 'DROP' | undefined;
      let deleteNum: number | null = null;
      let source: string | undefined;
      let destination: string | undefined;
      let inIface: string | undefined;
      let outIface: string | undefined;
      let protocol: string | undefined;
      let ctstate: string[] | undefined;
      let tcpFlags: string | undefined;
      let clampMssToPmtu = false;
      let setMss: number | undefined;
      let target: string | undefined;
      let verbose = false;
      let lineNumbers = false;

      const expandedArgs: string[] = [];
      for (const a of args) {
        if (/^-[LnSvF]+$/.test(a) && a.length > 2) {
          for (const ch of a.slice(1)) expandedArgs.push('-' + ch);
        } else {
          expandedArgs.push(a);
        }
      }

      for (let i = 0; i < expandedArgs.length; i += 1) {
        const a = expandedArgs[i];
        if (a === '-t' && expandedArgs[i + 1]) {
          table = expandedArgs[++i].toLowerCase();
        } else if (a === '-L' || a === '--list') {
          action = 'list';
          if (expandedArgs[i + 1] && !expandedArgs[i + 1].startsWith('-')) {
            chain = expandedArgs[++i].toUpperCase();
          }
        } else if (a === '-S' || a === '--list-rules') {
          action = 'save';
          if (expandedArgs[i + 1] && !expandedArgs[i + 1].startsWith('-')) {
            chain = expandedArgs[++i].toUpperCase();
          }
        } else if (a === '-P' || a === '--policy') {
          action = 'policy';
          chain = (expandedArgs[++i] ?? '').toUpperCase();
          const pt = (expandedArgs[++i] ?? '').toUpperCase();
          if (pt === 'ACCEPT' || pt === 'DROP') policyTarget = pt;
        } else if (a === '-A' || a === '--append') {
          action = 'append';
          chain = (expandedArgs[++i] ?? '').toUpperCase();
        } else if (a === '-I' || a === '--insert') {
          action = 'insert';
          chain = (expandedArgs[++i] ?? '').toUpperCase();
          if (expandedArgs[i + 1] && /^\d+$/.test(expandedArgs[i + 1])) i += 1;
        } else if (a === '-D' || a === '--delete') {
          action = 'delete';
          chain = (expandedArgs[++i] ?? '').toUpperCase();
          if (expandedArgs[i + 1] && /^\d+$/.test(expandedArgs[i + 1])) {
            deleteNum = Number(expandedArgs[++i]);
          }
        } else if (a === '-F' || a === '--flush') {
          action = 'flush';
          if (expandedArgs[i + 1] && !expandedArgs[i + 1].startsWith('-')) {
            chain = expandedArgs[++i].toUpperCase();
          }
        } else if (a === '-s' || a === '--source') {
          source = expandedArgs[++i];
        } else if (a === '-d' || a === '--destination') {
          destination = expandedArgs[++i];
        } else if (a === '-i' || a === '--in-interface') {
          inIface = expandedArgs[++i];
        } else if (a === '-o' || a === '--out-interface') {
          outIface = expandedArgs[++i];
        } else if (a === '-p' || a === '--protocol') {
          protocol = (expandedArgs[++i] ?? '').toLowerCase();
        } else if (a === '-m' && expandedArgs[i + 1]) {
          i += 1; // e.g. conntrack, state, tcp
        } else if ((a === '--ctstate' || a === '--state') && expandedArgs[i + 1]) {
          ctstate = expandedArgs[++i].toUpperCase().split(',').map((x) => x.trim()).filter(Boolean);
        } else if (a === '--tcp-flags' && expandedArgs[i + 1] && expandedArgs[i + 2]) {
          tcpFlags = `${expandedArgs[++i]} ${expandedArgs[++i]}`;
        } else if (a === '--clamp-mss-to-pmtu') {
          clampMssToPmtu = true;
        } else if (a === '--set-mss' && expandedArgs[i + 1]) {
          setMss = Number(expandedArgs[++i]);
        } else if (a === '-j' || a === '--jump') {
          target = (expandedArgs[++i] ?? '').toUpperCase();
        } else if (a === '-v' || a === '--verbose') {
          verbose = true;
        } else if (a === '-n' || a === '--numeric') {
          // numeric output
        } else if (a === '--line-numbers') {
          lineNumbers = true;
        }
      }
      if (exitCode !== 0) break;

      if (table === 'nat' && inIface && chain === 'POSTROUTING') {
        fail("iptables: Can't use -i with POSTROUTING (для исходящего интерфейса используйте -o)");
        break;
      }

      if (!action) {
        fail('iptables: укажите действие (-L, -S, -A ..., -I ..., -D ..., -F, -P ...)');
        break;
      }

      if (action === 'list' || action === 'save') {
        if (table === 'nat') {
          if (pushUniqueFlag(next.flags, 'ranCommands', 'iptables-nat-list')) mutated = true;
          const hasWanMasq = next.nat.natRules.some(
            (r) => r.chain === 'POSTROUTING' && r.target === 'MASQUERADE' && r.outInterface === 'eth0'
          );
          if (hasWanMasq) {
            if (pushUniqueFlag(next.flags, 'ranCommands', 'iptables-nat-verified')) mutated = true;
          }
          const chains: Array<'PREROUTING' | 'OUTPUT' | 'POSTROUTING'> = chain
            ? ([chain] as Array<'PREROUTING' | 'OUTPUT' | 'POSTROUTING'>)
            : ['PREROUTING', 'OUTPUT', 'POSTROUTING'];
          if (action === 'save') {
            stdout = [
              '-P PREROUTING ACCEPT',
              '-P OUTPUT ACCEPT',
              '-P POSTROUTING ACCEPT',
              ...next.nat.natRules
                .filter((r) => !chain || r.chain === chain)
                .map(
                  (r) =>
                    `-A ${r.chain}${r.source ? ` -s ${r.source}` : ''}${r.outInterface ? ` -o ${r.outInterface}` : ''} -j ${r.target}`
                ),
            ];
          } else {
            stdout = [];
            for (const c of chains) {
              stdout.push(`Chain ${c} (policy ACCEPT${verbose ? ' 0 packets, 0 bytes' : ''})`);
              stdout.push(
                verbose
                  ? `${lineNumbers ? 'num  ' : ''}pkts bytes target     prot opt in     out     source               destination`
                  : `${lineNumbers ? 'num  ' : ''}target     prot opt source               destination`
              );
              const rules = next.nat.natRules.filter((r) => r.chain === c);
              rules.forEach((r, idx) => {
                const numCol = lineNumbers ? `${String(idx + 1).padEnd(5)}` : '';
                if (verbose) {
                  stdout.push(
                    `${numCol}${String(r.pkts).padStart(4)} ${String(r.bytes).padStart(5)} ${r.target.padEnd(10)} all  --  *      ${(r.outInterface ?? '*').padEnd(7)} ${(r.source ?? '0.0.0.0/0').padEnd(20)} 0.0.0.0/0`
                  );
                } else {
                  stdout.push(
                    `${numCol}${r.target.padEnd(10)} all  --  ${(r.source ?? '0.0.0.0/0').padEnd(20)} 0.0.0.0/0${r.outInterface ? `  /* out:${r.outInterface} */` : ''}`
                  );
                }
              });
            }
          }
        } else if (table === 'mangle') {
          if (pushUniqueFlag(next.flags, 'ranCommands', 'iptables-mangle-list')) mutated = true;
          if (action === 'save') {
            stdout = [
              '-P PREROUTING ACCEPT',
              '-P FORWARD ACCEPT',
              '-P POSTROUTING ACCEPT',
              ...next.mangleRules
                .filter((r) => !chain || r.chain === chain)
                .map(
                  (r) =>
                    `-A ${r.chain}${r.inInterface ? ` -i ${r.inInterface}` : ''}${r.outInterface ? ` -o ${r.outInterface}` : ''}${r.protocol ? ` -p ${r.protocol}` : ''}${r.tcpFlags ? ` --tcp-flags ${r.tcpFlags}` : ''} -j TCPMSS${r.clampMssToPmtu ? ' --clamp-mss-to-pmtu' : r.setMss ? ` --set-mss ${r.setMss}` : ''}`
                ),
            ];
          } else {
            const mChains: Array<'PREROUTING' | 'FORWARD' | 'POSTROUTING'> = chain
              ? ([chain] as Array<'PREROUTING' | 'FORWARD' | 'POSTROUTING'>)
              : ['PREROUTING', 'FORWARD', 'POSTROUTING'];
            stdout = [];
            for (const c of mChains) {
              stdout.push(`Chain ${c} (policy ACCEPT)`);
              stdout.push('target     prot opt in     out     source               destination');
              for (const r of next.mangleRules.filter((x) => x.chain === c)) {
                stdout.push(
                  `TCPMSS     ${(r.protocol ?? 'tcp').padEnd(4)} --  ${(r.inInterface ?? '*').padEnd(6)} ${(r.outInterface ?? '*').padEnd(7)} 0.0.0.0/0            0.0.0.0/0            ${r.clampMssToPmtu ? 'TCPMSS clamp to PMTU' : `TCPMSS set ${r.setMss}`}`
                );
              }
            }
          }
        } else {
          if (pushUniqueFlag(next.flags, 'ranCommands', 'iptables-filter-list')) mutated = true;
          const fChains: Array<'INPUT' | 'FORWARD' | 'OUTPUT'> = chain
            ? ([chain] as Array<'INPUT' | 'FORWARD' | 'OUTPUT'>)
            : ['INPUT', 'FORWARD', 'OUTPUT'];
          if (action === 'save') {
            stdout = [
              '-P INPUT ACCEPT',
              `-P FORWARD ${next.filterForwardPolicy}`,
              '-P OUTPUT ACCEPT',
              ...next.filterRules
                .filter((r) => !chain || r.chain === chain)
                .map(
                  (r) =>
                    `-A ${r.chain}${r.inInterface ? ` -i ${r.inInterface}` : ''}${r.outInterface ? ` -o ${r.outInterface}` : ''}${r.source ? ` -s ${r.source}` : ''}${r.destination ? ` -d ${r.destination}` : ''}${r.ctstate?.length ? ` -m conntrack --ctstate ${r.ctstate.join(',')}` : ''} -j ${r.target}`
                ),
            ];
          } else {
            stdout = [];
            for (const c of fChains) {
              const pol = c === 'FORWARD' ? next.filterForwardPolicy : 'ACCEPT';
              stdout.push(`Chain ${c} (policy ${pol}${verbose ? ' 0 packets, 0 bytes' : ''})`);
              stdout.push(
                verbose
                  ? `${lineNumbers ? 'num  ' : ''}pkts bytes target     prot opt in     out     source               destination`
                  : `${lineNumbers ? 'num  ' : ''}target     prot opt source               destination`
              );
              const rules = next.filterRules.filter((r) => r.chain === c);
              rules.forEach((r, idx) => {
                const numCol = lineNumbers ? `${String(idx + 1).padEnd(5)}` : '';
                const extra = r.ctstate?.length ? ` ctstate ${r.ctstate.join(',')}` : '';
                if (verbose) {
                  stdout.push(
                    `${numCol}${String(r.pkts).padStart(4)} ${String(r.bytes).padStart(5)} ${r.target.padEnd(10)} ${(r.protocol ?? 'all').padEnd(4)} --  ${(r.inInterface ?? '*').padEnd(6)} ${(r.outInterface ?? '*').padEnd(7)} ${(r.source ?? '0.0.0.0/0').padEnd(20)} ${r.destination ?? '0.0.0.0/0'}${extra}`
                  );
                } else {
                  stdout.push(
                    `${numCol}${r.target.padEnd(10)} ${(r.protocol ?? 'all').padEnd(4)} --  ${(r.source ?? '0.0.0.0/0').padEnd(20)} ${r.destination ?? '0.0.0.0/0'}${r.inInterface || r.outInterface ? `  /* in:${r.inInterface ?? '*'} out:${r.outInterface ?? '*'} */` : ''}${extra}`
                  );
                }
              });
            }
          }
        }
        break;
      }

      if (action === 'policy') {
        if (table !== 'filter' || chain !== 'FORWARD' || !policyTarget) {
          fail('iptables: используйте iptables -P FORWARD ACCEPT|DROP');
          break;
        }
        next.filterForwardPolicy = policyTarget;
        mutated = true;
        if (policyTarget === 'ACCEPT' && next.wireguard?.mode === 'mtu-forward') {
          next.wireguard.forwardPolicyOpenedWide = true;
          stdout = [
            'Политика FORWARD изменена на ACCEPT.',
            'ПРЕДУПРЕЖДЕНИЕ БЕЗОПАСНОСТИ (Ловушка 3): открытие всей цепочки FORWARD политикой ACCEPT нарушает принцип минимальных привилегий! Верните iptables -P FORWARD DROP и добавьте целевые правила для eth1 <-> wg0.',
          ];
        } else {
          if (next.wireguard?.mode === 'mtu-forward') next.wireguard.forwardPolicyOpenedWide = false;
          stdout = [`Политика цепочки filter/FORWARD установлена в ${policyTarget}.`];
        }
        break;
      }

      if (table === 'filter') {
        if (action === 'flush') {
          next.filterRules = chain ? next.filterRules.filter((r) => r.chain !== chain) : [];
          mutated = true;
          stdout = [`Таблица filter${chain ? ` (${chain})` : ''} очищена.`];
          break;
        }
        if (action === 'delete') {
          const chainRules = next.filterRules.filter((r) => r.chain === chain);
          if (deleteNum !== null) {
            if (deleteNum < 1 || deleteNum > chainRules.length) {
              fail(`iptables: Index of deletion too big (${deleteNum})`);
              break;
            }
            const toRemove = chainRules[deleteNum - 1];
            const idx = next.filterRules.indexOf(toRemove);
            if (idx >= 0) next.filterRules.splice(idx, 1);
            mutated = true;
            stdout = [`Правило #${deleteNum} удалено из filter/${chain}.`];
          } else {
            const idx = next.filterRules.findIndex(
              (r) =>
                r.chain === chain &&
                (!inIface || r.inInterface === inIface) &&
                (!outIface || r.outInterface === outIface) &&
                (!target || r.target === target)
            );
            if (idx === -1) {
              fail('iptables: Bad rule (does a matching rule exist in that chain?).');
              break;
            }
            next.filterRules.splice(idx, 1);
            mutated = true;
            stdout = [`Правило удалено из filter/${chain}.`];
          }
          break;
        }
        if (action === 'append' || action === 'insert') {
          if (chain !== 'INPUT' && chain !== 'FORWARD' && chain !== 'OUTPUT') {
            fail(`iptables: No chain/target/match by that name ('${chain}')`);
            break;
          }
          if (target !== 'ACCEPT' && target !== 'DROP' && target !== 'REJECT') {
            fail('iptables: укажите корректный target (-j ACCEPT|DROP|REJECT)');
            break;
          }
          if (inIface && !next.interfaces.some((x) => x.name === inIface)) {
            fail(`iptables: неизвестный интерфейс '${inIface}' (проверьте ip a)`);
            break;
          }
          if (outIface && !next.interfaces.some((x) => x.name === outIface)) {
            fail(`iptables: неизвестный интерфейс '${outIface}' (проверьте ip a)`);
            break;
          }
          const rule: LinuxIptablesFilterRule = {
            chain,
            inInterface: inIface,
            outInterface: outIface,
            source,
            destination,
            protocol,
            ctstate,
            target,
            pkts: 0,
            bytes: 0,
          };
          if (action === 'insert') next.filterRules.unshift(rule);
          else next.filterRules.push(rule);
          pushUniqueFlag(next.flags, 'ranCommands', `iptables-filter-add:${chain}`);
          mutated = true;
          stdout = [
            `Правило добавлено в filter/${chain}${inIface ? ` -i ${inIface}` : ''}${outIface ? ` -o ${outIface}` : ''}${ctstate?.length ? ` --ctstate ${ctstate.join(',')}` : ''} -j ${target}.`,
          ];
          break;
        }
        break;
      }

      if (table === 'mangle') {
        if (action === 'flush') {
          next.mangleRules = chain ? next.mangleRules.filter((r) => r.chain !== chain) : [];
          mutated = true;
          stdout = [`Таблица mangle${chain ? ` (${chain})` : ''} очищена.`];
          break;
        }
        if (action === 'append' || action === 'insert') {
          if (chain !== 'FORWARD' && chain !== 'POSTROUTING' && chain !== 'PREROUTING' && chain !== 'OUTPUT') {
            fail(`iptables: No chain by that name in mangle ('${chain}')`);
            break;
          }
          if (target !== 'TCPMSS' || (!clampMssToPmtu && setMss === undefined)) {
            fail('iptables -t mangle: укажите -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --clamp-mss-to-pmtu (или --set-mss <N>)');
            break;
          }
          const mRule: LinuxIptablesMangleRule = {
            chain,
            inInterface: inIface,
            outInterface: outIface,
            protocol: protocol ?? 'tcp',
            tcpFlags: tcpFlags ?? 'SYN,RST SYN',
            target: 'TCPMSS',
            clampMssToPmtu,
            setMss,
            pkts: 0,
            bytes: 0,
          };
          if (action === 'insert') next.mangleRules.unshift(mRule);
          else next.mangleRules.push(mRule);
          pushUniqueFlag(next.flags, 'ranCommands', 'iptables-mangle-tcpmss');
          mutated = true;
          stdout = [
            `Правило TCPMSS добавлено в mangle/${chain} (${clampMssToPmtu ? '--clamp-mss-to-pmtu' : `--set-mss ${setMss}`}).`,
          ];
          break;
        }
        break;
      }

      if (table !== 'nat') {
        fail(`iptables: неподдерживаемая таблица '${table}' (доступны filter, nat, mangle)`);
        break;
      }

      if (action === 'flush') {
        next.nat.natRules = chain ? next.nat.natRules.filter((r) => r.chain !== chain) : [];
        mutated = true;
        stdout = [`Таблица nat${chain ? ` (${chain})` : ''} очищена.`];
        break;
      }

      if (action === 'delete') {
        const chainRules = next.nat.natRules.filter((r) => r.chain === chain);
        if (deleteNum !== null) {
          if (deleteNum < 1 || deleteNum > chainRules.length) {
            fail(`iptables: Index of deletion too big (${deleteNum})`);
            break;
          }
          const toRemove = chainRules[deleteNum - 1];
          const idx = next.nat.natRules.indexOf(toRemove);
          if (idx >= 0) next.nat.natRules.splice(idx, 1);
          mutated = true;
          stdout = [`Правило #${deleteNum} удалено из nat/${chain}.`];
        } else {
          const idx = next.nat.natRules.findIndex(
            (r) =>
              r.chain === chain &&
              (!source || r.source === source) &&
              (!outIface || r.outInterface === outIface) &&
              (!target || r.target === target)
          );
          if (idx === -1) {
            fail('iptables: Bad rule (does a matching rule exist in that chain?).');
            break;
          }
          next.nat.natRules.splice(idx, 1);
          mutated = true;
          stdout = [`Правило удалено из nat/${chain}.`];
        }
        break;
      }

      if (action === 'append' || action === 'insert') {
        if (chain !== 'POSTROUTING' && chain !== 'PREROUTING' && chain !== 'OUTPUT') {
          fail(`iptables: No chain/target/match by that name ('${chain}')`);
          break;
        }
        if (target !== 'MASQUERADE' && target !== 'SNAT' && target !== 'ACCEPT' && target !== 'DROP') {
          fail(`iptables: укажите корректный target (-j MASQUERADE)`);
          break;
        }
        if (outIface && !next.interfaces.some((x) => x.name === outIface)) {
          fail(`iptables: неизвестный интерфейс '${outIface}' (проверьте ip a)`);
          break;
        }
        const newRule: LinuxIptablesNatRule = {
          chain,
          source,
          outInterface: outIface,
          target,
          pkts: 0,
          bytes: 0,
        };
        if (action === 'insert') next.nat.natRules.unshift(newRule);
        else next.nat.natRules.push(newRule);
        pushUniqueFlag(next.flags, 'ranCommands', 'iptables-nat-add');
        mutated = true;
        if (target === 'MASQUERADE' && outIface === 'eth1') {
          stdout = [
            `Правило добавлено в nat/${chain} (-o eth1 -j MASQUERADE).`,
            `Внимание: eth1 — это внутренний LAN-интерфейс, а не внешний WAN (eth0); исходящий трафик в интернет не будет транслироваться.`,
          ];
        } else {
          stdout = [`Правило добавлено в nat/${chain}${source ? ` (-s ${source})` : ''}${outIface ? ` (-o ${outIface})` : ''} -j ${target}.`];
        }
        break;
      }
      break;
    }

    case 'service':
    case 'systemctl': {
      const isServiceCmd = cmd === 'service';
      const action = isServiceCmd ? args[1] : args[0];
      if (!action && !isServiceCmd) {
        stdout = next.services.map((s) => `${s.name.padEnd(18)} ${s.status.padEnd(10)} ${s.description}`);
        break;
      }
      if (!isServiceCmd && action === 'daemon-reload') {
        if (effectiveUser !== 'root') {
          fail('systemctl: требуется повышение привилегий (используйте sudo systemctl daemon-reload)');
          break;
        }
        if (next.scheduler) {
          for (const fp of Object.keys(next.vfs)) {
            if (fp.startsWith('/etc/systemd/system/') && (fp.endsWith('.service') || fp.endsWith('.timer'))) {
              next.scheduler.loadedUnitSnapshots[fp] = next.vfs[fp].content ?? '';
            }
          }
          next.scheduler.journalEntries.push('systemd[1]: Reloading requested from client PID 4102 (daemon-reload OK).');
        }
        pushUniqueFlag(next.flags, 'ranCommands', 'systemctl-daemon-reload');
        mutated = true;
        stdout = ['systemd: конфигурация юнитов перечитана (daemon-reload OK).'];
        break;
      }
      if (!isServiceCmd && action === 'list-timers') {
        pushUniqueFlag(next.flags, 'ranCommands', 'systemctl-list-timers');
        if (next.scheduler) {
          next.scheduler.timersListed = true;
          const sc = next.scheduler;
          stdout = [
            'NEXT                        LEFT     LAST                        PASSED   UNIT                ACTIVATES',
            sc.timerActive
              ? `Sat 2026-12-05 19:30:00 UTC 4min left Sat 2026-12-05 19:25:00 UTC 12s ago  ${sc.timerUnit.padEnd(19)} ${sc.serviceUnit}`
              : `n/a                         n/a      n/a                         n/a      ${sc.timerUnit.padEnd(19)} ${sc.serviceUnit} (inactive)`,
            '',
            `${sc.timerActive ? 1 : 0} timers listed.`,
          ];
        } else {
          stdout = ['0 timers listed.'];
        }
        mutated = true;
        break;
      }
      const nonFlagArgs = (isServiceCmd ? [args[0]] : args.slice(1)).filter((a) => a && !a.startsWith('-'));
      const rawUnitArg = nonFlagArgs[0] ?? '';
      const hasNowFlag = !isServiceCmd && args.includes('--now');
      if (
        !isServiceCmd &&
        next.scheduler &&
        (rawUnitArg === next.scheduler.timerUnit ||
          rawUnitArg === next.scheduler.serviceUnit ||
          rawUnitArg === next.scheduler.serviceUnit.replace(/\.service$/, '') ||
          rawUnitArg.endsWith('.timer'))
      ) {
        const sc = next.scheduler;
        const evalSc = evaluateSchedulerConfig(next);
        const isTimerTarget = rawUnitArg.endsWith('.timer');
        const runScheduledServiceOnce = (): boolean => {
          const check = evaluateSchedulerConfig(next, true);
          if (!check.configReady) {
            sc.lastRunOk = false;
            sc.lastRunError = check.firstError;
            sc.journalEntries.push('systemd[1]: Starting NetOps Health Snapshot...');
            sc.journalEntries.push(`netops-health.service: FAILED — ${check.firstError}`);
            sc.journalEntries.push('systemd[1]: Failed to start NetOps Health Snapshot.');
            const svcObj = next.services.find((s) => s.name === 'netops-health');
            if (svcObj) svcObj.status = 'failed';
            return false;
          }
          next.vfs[sc.artifactPath] = {
            kind: 'file',
            owner: 'root',
            group: 'root',
            mode: '0644',
            content: 'OK host=sched-01 probe=healthy path=/usr/local/bin/netops-probe status=active',
          };
          sc.lastRunOk = true;
          sc.lastRunError = undefined;
          sc.journalEntries.push('systemd[1]: Starting NetOps Health Snapshot...');
          sc.journalEntries.push(`netops-health.sh: probe healthy -> wrote ${sc.artifactPath}`);
          sc.journalEntries.push('systemd[1]: Finished NetOps Health Snapshot.');
          const svcObj = next.services.find((s) => s.name === 'netops-health');
          if (svcObj) svcObj.status = 'active';
          return true;
        };

        if (action === 'status') {
          if (isTimerTarget) {
            stdout = [
              `● ${sc.timerUnit} - Run NetOps Health Snapshot every 5 minutes`,
              `   Loaded: loaded (/etc/systemd/system/${sc.timerUnit}; ${sc.timerEnabled ? 'enabled' : 'disabled'})`,
              `   Active: ${sc.timerActive ? 'active (waiting)' : 'inactive (dead)'}`,
              `   Trigger: ${sc.timerActive ? 'OnCalendar=*:0/5' : 'n/a'}`,
              `   Triggers: ● ${evalSc.pairedServiceName ?? sc.serviceUnit}`,
              ...(evalSc.needsDaemonReload ? ['Warning: The unit file changed on disk. Run "sudo systemctl daemon-reload" to reload units.'] : []),
            ];
          } else {
            stdout = [
              `● ${sc.serviceUnit} - NetOps Health Snapshot`,
              `   Loaded: loaded (/etc/systemd/system/${sc.serviceUnit}; static)`,
              `   Active: ${sc.lastRunOk ? 'inactive (dead) — last run SUCCESS' : 'failed (Result: exit-code)'}`,
              ...(sc.lastRunError ? [`   Error: ${sc.lastRunError}`] : []),
              ...(evalSc.needsDaemonReload ? ['Warning: The unit file changed on disk. Run "sudo systemctl daemon-reload" to reload units.'] : []),
            ];
          }
          pushUniqueFlag(next.flags, 'ranCommands', `systemctl-status:${rawUnitArg}`);
          mutated = true;
          break;
        }
        if (action === 'enable' || action === 'start' || action === 'restart' || action === 'disable') {
          if (effectiveUser !== 'root') {
            fail(`systemctl: требуется повышение привилегий (используйте sudo systemctl ${args.join(' ')})`);
            break;
          }
          if (isTimerTarget) {
            if (!evalSc.timerExists) {
              fail(`Unit ${rawUnitArg} could not be found.`);
              break;
            }
            if (!evalSc.serviceExists) {
              fail(`Ловушка: таймер ${rawUnitArg} ссылается на отсутствующий юнит ${evalSc.pairedServiceName} — без парного .service таймер не может запускать задачу.`);
              break;
            }
            if (evalSc.needsDaemonReload) {
              stdout.push(`Warning: The unit file of ${sc.timerUnit} / ${sc.serviceUnit} changed on disk. Run 'sudo systemctl daemon-reload' to reload units.`);
            }
            if (action === 'disable') {
              sc.timerEnabled = false;
              if (hasNowFlag) sc.timerActive = false;
              stdout.push(`Removed /etc/systemd/system/timers.target.wants/${sc.timerUnit}.`);
              mutated = true;
              break;
            }
            if (action === 'enable') {
              sc.timerEnabled = true;
              stdout.push(`Created symlink /etc/systemd/system/timers.target.wants/${sc.timerUnit} → /etc/systemd/system/${sc.timerUnit}.`);
              if (hasNowFlag) {
                sc.timerActive = true;
                const ok = runScheduledServiceOnce();
                if (ok) stdout.push(`Таймер ${sc.timerUnit} включён и запущен; первый прогон ${sc.serviceUnit} выполнен успешно.`);
                else stdout.push(`Таймер ${sc.timerUnit} запущен, но первый прогон ${sc.serviceUnit} завершился ошибкой (проверьте journalctl -u ${sc.serviceUnit}).`);
              } else {
                stdout.push('Таймер включён в автозагрузку, но ещё не запущен (используйте --now или start).');
              }
              mutated = true;
              break;
            }
            if (action === 'start' || action === 'restart') {
              sc.timerActive = true;
              const ok = runScheduledServiceOnce();
              if (ok) stdout.push(`Таймер ${sc.timerUnit} активен; прогон ${sc.serviceUnit} успешен.`);
              else stdout.push(`Таймер ${sc.timerUnit} активен, но прогон ${sc.serviceUnit} упал (смотрите journalctl -u ${sc.serviceUnit}).`);
              mutated = true;
              break;
            }
          } else {
            if (evalSc.needsDaemonReload) {
              stdout.push(`Warning: The unit file of ${sc.serviceUnit} changed on disk. Run 'sudo systemctl daemon-reload' to reload units.`);
            }
            const ok = runScheduledServiceOnce();
            mutated = true;
            if (!ok) {
              fail(`Job for ${sc.serviceUnit} failed: ${sc.lastRunError ?? 'ошибка выполнения'} (смотрите journalctl -u ${sc.serviceUnit})`);
            } else {
              stdout.push(`Сервис ${sc.serviceUnit} (oneshot) выполнен успешно — артефакт ${sc.artifactPath} обновлён.`);
            }
            break;
          }
        }
      }
      const rawSvcName = (isServiceCmd ? args[0] : args[1])?.replace(/\.service$/, '');
      const svcName =
        rawSvcName === 'ssh' && !next.services.some((s) => s.name === 'ssh') && next.services.some((s) => s.name === 'sshd')
          ? 'sshd'
          : rawSvcName;
      const svc = next.services.find((s) => s.name === svcName);
      if (!svc) {
        fail(`Unit ${rawSvcName ?? '(empty)'}.service could not be found.`);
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
      } else if (action === 'start' || action === 'restart' || action === 'reload') {
        if (effectiveUser !== 'root') {
          fail(`${cmd}: требуется повышение привилегий (используйте sudo ${cmd} ${args.join(' ')})`);
          break;
        }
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
        // Special OpenSSH hardening validation & StrictModes lockout check (Lab 5.1)
        if (svc.name === 'sshd' && next.sshHardening) {
          const cfgNode = next.vfs['/etc/ssh/sshd_config'];
          const cfgContent = cfgNode?.content ?? '';
          const parsedCfg = parseSshdConfig(cfgContent);
          if (!parsedCfg.valid) {
            fail(`Job for sshd.service failed: ${parsedCfg.error}`);
            break;
          }
          const perms = checkSshKeyPermissions(next);
          // Critical Trap 1: disabling PasswordAuthentication before fixing .ssh (0700) & authorized_keys (0600)
          if (parsedCfg.passwordAuth === 'no' && (!perms.strictModesOk || parsedCfg.pubkeyAuth !== 'yes')) {
            next.sshHardening.lockedOut = true;
            next.sshHardening.lockoutReason =
              'SSH lockout: key rejected due to insecure permissions (StrictModes), password auth disabled';
            mutated = true;
            fail(
              'SSH lockout: key rejected due to insecure permissions (StrictModes), password auth disabled (доступ к bastion01 потерян — нажмите «Сбросить хост» и сначала исправьте права 700/600 до отключения паролей)'
            );
            break;
          }
          const testedCurrent = next.sshHardening.validatedConfigContent === cfgContent;
          next.sshHardening.reloadedWithoutTest = !testedCurrent;
          next.sshHardening.runningPort = parsedCfg.port;
          next.sshHardening.runningPermitRootLogin = parsedCfg.permitRootLogin;
          next.sshHardening.runningPasswordAuth = parsedCfg.passwordAuth;
          next.sshHardening.runningPubkeyAuth = parsedCfg.pubkeyAuth;
          svc.port = parsedCfg.port;
          if (next.flags.observedListeningSockets) {
            next.flags.observedListeningSockets = next.flags.observedListeningSockets.filter(
              (x) => !x.startsWith('sshd:')
            );
          }
          svc.status = 'active';
          pushUniqueFlag(next.flags, 'ranCommands', `systemctl-${action}:${svc.name}`);
          mutated = true;
          stdout = [`Сервис sshd.service перезагружен (слушает порт :${svc.port}).`];
          if (!testedCurrent) {
            stdout.push(
              'Внимание: служба sshd перезагружена без предварительной проверки синтаксиса (sshd -t). Проверьте конфиг командой sshd -t и повторите перезагрузку.'
            );
          }
          break;
        }
        // Web-proxy nginx reload/restart checks
        if (svc.name === 'nginx' && next.webProxy) {
          const wp = next.webProxy;
          const diskConf = next.vfs[wp.nginxConfPath]?.content ?? '';
          const parsedDisk = evaluateNginxConfig(diskConf, next.vfs, wp.nginxConfPath);

          if (wp.mode === 'incident-502-504' && action === 'restart') {
            const diagnosed =
              next.flags.readFiles.includes('/var/log/nginx/error.log') ||
              (next.flags.ranCommands ?? []).includes('ss');
            const fixedPort = parsedDisk.anyProxyPass?.includes(':9000');
            if (!diagnosed && !fixedPort) {
              wp.blindRestartAttempted = true;
              mutated = true;
              stdout = [
                'Сервис nginx.service перезапущен, но инцидент 502/504 НЕ устранён!',
                'Предупреждение (Ловушка 1): перезапуск Nginx не чинит неверный порт upstream, таймаут proxy_read_timeout и остановленный PostgreSQL. Сначала проверьте /var/log/nginx/error.log, ss -tulpn и статус служб.',
              ];
              pushUniqueFlag(next.flags, 'ranCommands', 'systemctl-restart:nginx');
              break;
            }
          }

          if (!parsedDisk.syntaxOk) {
            fail(
              `Job for nginx.service failed: синтаксическая ошибка конфигурации.\n${parsedDisk.syntaxError}\nСначала исправьте конфиг и проверьте командой nginx -t.`
            );
            break;
          }
          const testedFresh = wp.testedNginxConf === diskConf;
          wp.loadedNginxConf = diskConf;
          wp.reloadedWithoutTest = !testedFresh;
          wp.nginxReloadedFresh = testedFresh;
          svc.status = 'active';
          pushUniqueFlag(next.flags, 'ranCommands', `systemctl-${action}:nginx`);
          mutated = true;
          stdout = [`Сервис nginx.service успешно ${action === 'reload' ? 'перечитал конфигурацию (reload)' : 'перезапущен'}.`];
          if (!testedFresh) {
            stdout.push(
              'Внимание: Nginx перезагружен без свежей проверки синтаксиса (nginx -t) после последней правки! Выполните sudo nginx -t и повторите reload.'
            );
          }
          break;
        }

        // PostgreSQL start in 6.2 updates app-backend connectivity logs
        if (svc.name === 'postgresql' && next.webProxy?.mode === 'incident-502-504') {
          svc.status = 'active';
          pushUniqueFlag(next.flags, 'ranCommands', 'systemctl-start:postgresql');
          if (action === 'restart' || action === 'reload') {
            pushUniqueFlag(next.flags, 'ranCommands', `systemctl-${action}:postgresql`);
          }
          if (!next.logs.some((l) => l.includes('Connected to PostgreSQL'))) {
            next.logs.push('Dec 08 08:20:01 prod-web01 postgresql[3412]: database system is ready to accept connections on 127.0.0.1:5432');
            next.logs.push('Dec 08 08:20:02 prod-web01 app-backend[2104]: INFO Connected to PostgreSQL 127.0.0.1:5432 (pool ready)');
          }
          mutated = true;
          stdout = ['Сервис postgresql.service успешно запущен (слушает 127.0.0.1:5432). app-backend восстановил пул подключений к БД.'];
          break;
        }

        // Squid reload/restart in 6.4
        if (svc.name === 'squid' && next.squid) {
          const sq = next.squid;
          const diskConf = next.vfs[sq.confPath]?.content ?? '';
          const parsedSq = evaluateSquidConfig(diskConf);
          if (!parsedSq.syntaxOk) {
            fail(`Job for squid.service failed: ошибка конфигурации /etc/squid/squid.conf.\n${parsedSq.syntaxError}`);
            break;
          }
          const testedFresh = sq.testedConf === diskConf;
          sq.loadedConf = diskConf;
          sq.reloadedWithoutParse = !testedFresh;
          sq.squidReloadedFresh = testedFresh;
          svc.status = 'active';
          pushUniqueFlag(next.flags, 'ranCommands', `systemctl-${action}:squid`);
          mutated = true;
          stdout = [`Сервис squid.service успешно ${action === 'reload' ? 'перечитал ACL (reload)' : 'перезапущен'} (слушает :3128).`];
          if (parsedSq.hasAllowAll) {
            stdout.push('ПРЕДУПРЕЖДЕНИЕ БЕЗОПАСНОСТИ (Ловушка 1): обнаружено http_access allow all (открытый прокси). Замените на ACL подсети 10.50.0.0/24!');
          }
          if (!testedFresh) {
            stdout.push('Внимание: Squid перезагружен без предварительной проверки (squid -k parse). Выполните sudo squid -k parse и повторите reload.');
          }
          break;
        }

        if (svc.name === 'wg-quick@wg0' && next.wireguard) {
          const wg = next.wireguard;
          const diskConf = next.vfs[wg.confPath]?.content ?? '';
          const parsed = parseWireGuardConf(diskConf);
          if (parsed.syntaxErrors.length) {
            fail(`Job for wg-quick@wg0.service failed: ${parsed.syntaxErrors[0]}`);
            break;
          }
          if (wg.mode === 'mtu-forward') {
            const fwd = evaluateWireGuardForward(next);
            const mtuFix = evaluateWireGuardMtuFix(next);
            const confMtuReduced = parsed.mtu !== undefined && parsed.mtu <= wg.pathMtu && parsed.mtu >= 1280;
            if (confMtuReduced) {
              const wgIf = next.interfaces.find((x) => x.name === wg.iface);
              if (wgIf) wgIf.mtu = parsed.mtu!;
            }
            wg.loadedConf = diskConf;
            wg.interfaceUp = true;
            svc.status = 'active';
            pushUniqueFlag(next.flags, 'ranCommands', `systemctl-${action}:wg-quick@wg0`);
            mutated = true;
            if (!fwd.trafficPermitted && !mtuFix.pmtudFixedForHttps && !confMtuReduced) {
              wg.uselessRestartAttempted = true;
              stdout = [
                'Сервис wg-quick@wg0 перезапущен, но сбой НЕ устранён!',
                'Предупреждение (Ловушка 3): WireGuard handshake уже был активен — перезапуск wg0 не чинит политику iptables FORWARD DROP и завышенный MTU 1500.',
              ];
            } else {
              stdout = [`Сервис wg-quick@wg0 успешно ${action === 'reload' ? 'перечитан' : 'запущен'} (MTU ${next.interfaces.find((x) => x.name === wg.iface)?.mtu ?? 1420}).`];
            }
            break;
          }
          // 7.1 s2s-vlsm
          const ev = evaluateWireGuardS2s(wg, diskConf);
          wg.loadedConf = diskConf;
          wg.interfaceUp = true;
          wg.handshakeEstablished = ev.handshakeOk;
          let wgIf = next.interfaces.find((x) => x.name === wg.iface);
          const addrParts = (parsed.address ?? wg.localTunnelCidr).split('/');
          const parsedIp = addrParts[0] && !Number.isNaN(ipToInt(addrParts[0])) ? { address: addrParts[0], prefix: Number(addrParts[1] || 30) } : undefined;
          if (!wgIf) {
            wgIf = {
              name: wg.iface,
              mac: '00:00:00:00:00:00',
              adminUp: true,
              carrierUp: true,
              mtu: parsed.mtu ?? 1420,
              ipv4: parsedIp,
            };
            next.interfaces.push(wgIf);
          } else {
            wgIf.adminUp = true;
            wgIf.mtu = parsed.mtu ?? 1420;
            if (parsedIp) wgIf.ipv4 = parsedIp;
          }
          next.routes = next.routes.filter((r) => r.dev !== wg.iface);
          if (parsedIp) {
            next.routes.push({ destination: connectedDestination(parsedIp), dev: wg.iface, scope: 'link' });
          }
          for (const cidr of parsed.allowedIps) {
            if (!next.routes.some((r) => r.destination === cidr && r.dev === wg.iface)) {
              next.routes.push({ destination: cidr, dev: wg.iface, scope: 'link' });
            }
          }
          svc.status = 'active';
          pushUniqueFlag(next.flags, 'ranCommands', `systemctl-${action}:wg-quick@wg0`);
          mutated = true;
          stdout = [`Сервис wg-quick@wg0 запущен (${wg.iface} UP, ${ev.handshakeOk ? 'handshake OK' : 'handshake не установлен — проверьте ключи и Endpoint'}).${ev.hasDefaultZero ? ' ВНИМАНИЕ (Ловушка 2): AllowedIPs = 0.0.0.0/0 перехватил default route!' : ''}`];
          break;
        }
        if ((svc.name === 'strongswan' || svc.name === 'strongswan-starter') && next.ipsec) {
          const ipsec = next.ipsec;
          ipsec.loadedConf = next.vfs[ipsec.confPath]?.content ?? ipsec.loadedConf;
          ipsec.loadedSecrets = next.vfs[ipsec.secretsPath]?.content ?? ipsec.loadedSecrets;
          ipsec.serviceActive = true;
          svc.status = 'active';
          pushUniqueFlag(next.flags, 'ranCommands', `systemctl-${action}:strongswan`);
          mutated = true;
          stdout = [`Сервис strongswan.service ${action === 'reload' ? 'перечитал конфигурацию' : 'перезапущен'} (инициирована пересборка IKE/IPsec SA для ${ipsec.connName}).`];
          break;
        }

        svc.status = 'active';
        pushUniqueFlag(next.flags, 'ranCommands', `systemctl-start:${svc.name}`);
        if (action === 'restart' || action === 'reload') {
          pushUniqueFlag(next.flags, 'ranCommands', `systemctl-${action}:${svc.name}`);
        }
        mutated = true;
        stdout = [`Сервис ${svc.name}.service успешно запущен (${svc.port ? `слушает :${svc.port}` : 'active'}).${''}`];
      } else if (action === 'enable') {
        pushUniqueFlag(next.flags, 'ranCommands', `systemctl-enable:${svc.name}`);
        if (hasNowFlag) {
          svc.status = 'active';
          pushUniqueFlag(next.flags, 'ranCommands', `systemctl-start:${svc.name}`);
          if (svc.name === 'postgresql' && next.webProxy?.mode === 'incident-502-504') {
            if (!next.logs.some((l) => l.includes('Connected to PostgreSQL'))) {
              next.logs.push('Dec 08 08:20:01 prod-web01 postgresql[3412]: database system is ready to accept connections on 127.0.0.1:5432');
              next.logs.push('Dec 08 08:20:02 prod-web01 app-backend[2104]: INFO Connected to PostgreSQL 127.0.0.1:5432 (pool ready)');
            }
          }
          stdout = [`Created symlink /etc/systemd/system/multi-user.target.wants/${svc.name}.service. Сервис ${svc.name}.service запущен (active).${''}`];
        } else {
          stdout = [`Created symlink /etc/systemd/system/multi-user.target.wants/${svc.name}.service (автозапуск включён; для немедленного запуска используйте start или enable --now).`];
        }
        mutated = true;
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
        fail(`${cmd}: неизвестное действие '${action}' (доступно: status, start, restart, reload, stop)`);
      }
      break;
    }

    case 'visudo': {
      if (effectiveUser !== 'root') {
        fail('visudo: требуется повышение привилегий (используйте sudo visudo -c или sudo visudo -cf /etc/sudoers.d/<файл>)');
        break;
      }
      const hasCheck = args.some((a) => a === '-c' || a === '-cf' || a === '-fc');
      if (!hasCheck) {
        fail('visudo: в неинтерактивной консоли используйте проверку синтаксиса: sudo visudo -c или sudo visudo -cf /etc/sudoers.d/<файл>');
        break;
      }
      let targetFile: string | undefined;
      for (let i = 0; i < args.length; i += 1) {
        if ((args[i] === '-f' || args[i] === '-cf' || args[i] === '-fc') && args[i + 1]) {
          targetFile = resolveArgPath(args[i + 1]);
          break;
        }
      }
      if (!next.sudoers) {
        stdout = ['/etc/sudoers: parsed OK'];
        break;
      }
      const pol = evaluateSudoersPolicy(next);
      if (targetFile) {
        const node = next.vfs[targetFile];
        if (!node || node.kind !== 'file') {
          fail(`visudo: ${targetFile}: No such file or directory`);
          break;
        }
        if (targetFile === '/etc/sudoers') {
          stdout = ['/etc/sudoers: parsed OK'];
          if (pol.directEtcEdited) {
            stdout.push('Предупреждение: /etc/sudoers был изменён напрямую — по стандарту делегирования правила следует выносить в /etc/sudoers.d/<файл>.');
          }
          break;
        }
        if (!pol.syntaxOk) {
          fail(`visudo: ${pol.syntaxError ?? 'syntax error'}`);
          break;
        }
        next.sudoers.validatedFiles[targetFile] = node.content ?? '';
        pushUniqueFlag(next.flags, 'ranCommands', 'visudo-check');
        mutated = true;
        stdout = [`${targetFile}: parsed OK`];
        if (!pol.modeOk) {
          stdout.push(`Предупреждение: небезопасные права ${node.mode} на ${targetFile} — задайте chmod 0440.`);
        }
        if (pol.excessiveAll) {
          stdout.push('Предупреждение безопасности: правило содержит ALL — выдайте только точечную команду.');
        }
        if (pol.dangerousShellBin) {
          stdout.push(`Предупреждение безопасности: команда ${pol.dangerousShellBin} позволяет получить интерактивный root-shell (GTFOBins).`);
        }
      } else {
        stdout = ['/etc/sudoers: parsed OK'];
        if (pol.dropinPath) {
          if (!pol.syntaxOk) {
            fail(`visudo: ${pol.syntaxError ?? 'syntax error'}`);
            break;
          }
          next.sudoers.validatedFiles[pol.dropinPath] = next.vfs[pol.dropinPath]?.content ?? '';
          pushUniqueFlag(next.flags, 'ranCommands', 'visudo-check');
          mutated = true;
          stdout.push(`${pol.dropinPath}: parsed OK`);
          if (!pol.modeOk) {
            stdout.push(`Предупреждение: небезопасные права ${pol.dropinMode} на ${pol.dropinPath} — задайте chmod 0440.`);
          }
          if (pol.excessiveAll || pol.dangerousShellBin || pol.wildcardSystemctl) {
            stdout.push('Предупреждение безопасности: политика содержит избыточные права — ограничьте её до /usr/bin/systemctl restart nginx.');
          }
        }
      }
      break;
    }

    case '__sudo_list__': {
      const target = sudoListUser ?? originalUser;
      pushUniqueFlag(next.flags, 'ranCommands', `sudo-list:${target}`);
      mutated = true;
      if (next.sudoers && target === next.sudoers.targetUser) {
        const pol = evaluateSudoersPolicy(next);
        if (!pol.dropinPath) {
          stdout = [`User ${target} is not allowed to run sudo on ${next.hostname}.`];
          break;
        }
        if (!pol.modeOk) {
          fail(`sudo: ${pol.dropinPath} has insecure mode ${pol.dropinMode} (expected 0440) — файл проигнорирован sudo.`);
          break;
        }
        if (!pol.syntaxOk) {
          fail(`sudo: syntax error in ${pol.dropinPath}`);
          break;
        }
        stdout = [
          `Matching Defaults entries for ${target} on ${next.hostname}:`,
          '    env_reset, mail_badpass, secure_path=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
          '',
          `User ${target} may run the following commands on ${next.hostname}:`,
          ...(next.vfs[pol.dropinPath]?.content ?? '')
            .split('\n')
            .map((l) => l.trim())
            .filter((l) => l && !l.startsWith('#'))
            .map((l) => `    ${l}`),
        ];
      } else {
        stdout = [
          `User ${target} may run the following commands on ${next.hostname}:`,
          '    (ALL : ALL) ALL',
        ];
      }
      break;
    }

    case '__sudo_test__': {
      const targetUser = sudoRunAsUser ?? next.sudoers?.targetUser ?? 'deploy';
      const testCmdStr = args.join(' ').trim();
      if (!testCmdStr) {
        fail(`sudo: укажите проверяемую команду, например: sudo -u ${targetUser} sudo /usr/bin/systemctl restart nginx`);
        break;
      }
      if (!next.sudoers) {
        fail('sudo: тестовый контур sudoers не активен в этом сценарии');
        break;
      }
      const pol = evaluateSudoersPolicy(next);
      if (pol.directEtcEdited) {
        fail('Ловушка: /etc/sudoers отредактирован напрямую. Верните /etc/sudoers в исходный вид и настройте правило через /etc/sudoers.d/.');
        break;
      }
      if (!pol.dropinPath) {
        fail(`Sorry, user ${targetUser} is not allowed to execute '${testCmdStr}' as root on ${next.hostname} (нет drop-in файла в /etc/sudoers.d/).`);
        break;
      }
      if (!pol.modeOk) {
        fail(`sudo: ${pol.dropinPath} проигнорирован из-за небезопасных прав ${pol.dropinMode} (требуется 0440).`);
        break;
      }
      if (!pol.syntaxOk) {
        fail(`sudo: синтаксическая ошибка в ${pol.dropinPath}.`);
        break;
      }
      if (pol.excessiveAll || pol.dangerousShellBin || pol.wildcardSystemctl) {
        fail(`Проверка отклонена аудитом безопасности: политика в ${pol.dropinPath} содержит избыточные права (${pol.dangerousShellBin ?? (pol.excessiveAll ? 'ALL' : 'широкий systemctl')}). Ограничьте правило только до /usr/bin/systemctl restart nginx.`);
        break;
      }
      const normCmd = testCmdStr.replace(/\s+/g, ' ');
      const isAllowedTarget =
        normCmd === '/usr/bin/systemctl restart nginx' ||
        normCmd === '/bin/systemctl restart nginx' ||
        normCmd === 'systemctl restart nginx';
      if (isAllowedTarget && pol.allowsTargetCmd) {
        next.sudoers.testedAllowedOk = true;
        pushUniqueFlag(next.flags, 'ranCommands', 'sudo-test-allowed');
        mutated = true;
        stdout = [`[sudo] ${targetUser} -> root: ${normCmd} — разрешено политикой (nginx.service restarted OK).`];
      } else {
        if (pol.safePolicyReady) {
          next.sudoers.testedDeniedOk = true;
          pushUniqueFlag(next.flags, 'ranCommands', 'sudo-test-denied');
          mutated = true;
        }
        fail(`Sorry, user ${targetUser} is not allowed to execute '${normCmd}' as root on ${next.hostname}.`);
      }
      break;
    }

    case 'journalctl': {
      let unitFilter: string | undefined;
      for (let i = 0; i < args.length; i += 1) {
        if ((args[i] === '-u' || args[i] === '-xeu' || args[i] === '-eu') && args[i + 1]) {
          unitFilter = args[i + 1];
          break;
        }
        if (args[i].startsWith('--unit=')) {
          unitFilter = args[i].slice(7);
          break;
        }
      }
      pushUniqueFlag(next.flags, 'ranCommands', 'journalctl');
      if (unitFilter) pushUniqueFlag(next.flags, 'ranCommands', `journalctl:${unitFilter.replace(/\.service$/, '')}`);
      if (next.scheduler) {
        stdout = next.scheduler.journalEntries.length
          ? [...next.scheduler.journalEntries]
          : ['-- No entries --'];
        if (next.scheduler.lastRunOk) {
          next.scheduler.journalCheckedAfterSuccess = true;
        }
      } else {
        stdout = next.logs.length ? [...next.logs] : ['-- No entries --'];
      }
      mutated = true;
      break;
    }

    case 'crontab': {
      pushUniqueFlag(next.flags, 'ranCommands', 'crontab');
      mutated = true;
      if (args.includes('-l')) {
        stdout = [
          `# no user crontab for ${effectiveUser}`,
          '# Проверьте системные таймеры systemd (/etc/systemd/system/*.timer) и /etc/cron.d/',
        ];
      } else {
        stdout = ['crontab: используйте crontab -l для просмотра или systemd-таймеры в /etc/systemd/system/'];
      }
      break;
    }

    case 'arp': {
      pushUniqueFlag(next.flags, 'ranCommands', 'ip-neigh');
      mutated = true;
      const bridgeReady = next.interfaces.some((i) => i.name === 'eth0.20' && i.vlanId === 20);
      if (bridgeReady) {
        const l3 = isBridgeL3Ready(next);
        const extGw = options?.externalPing ? options.externalPing('10.20.20.1') : { ok: true, detail: '' };
        const extSrv = options?.externalPing ? options.externalPing('10.20.20.20') : { ok: true, detail: '' };
        if (l3.eth20Up && l3.hasSlash24 && !l3.hasIpConflict && extGw.ok && extSrv.ok) {
          stdout = [
            'Address                  HWtype  HWaddress           Flags Mask            Iface',
            '10.20.20.1               ether   00:1a:2b:3c:20:01   C                     eth0.20',
            '10.20.20.20              ether   00:1a:2b:3c:20:20   C                     eth0.20',
          ];
          pushUniqueFlag(next.flags, 'ranCommands', 'ip-neigh-reachable');
        } else {
          stdout = [
            'Address                  HWtype  HWaddress           Flags Mask            Iface',
            '10.20.20.1                       (incomplete)                              eth0.20',
            '10.20.20.20                      (incomplete)                              eth0.20',
          ];
        }
      } else {
        const arpRows = ['Address                  HWtype  HWaddress           Flags Mask            Iface'];
        for (const iface of next.interfaces) {
          if (iface.name === 'lo' || !isLinuxInterfaceOperUp(iface, next.interfaces)) continue;
          const addrs = getInterfaceIpv4List(iface);
          const def = next.routes.find((r) => r.destination === 'default' && r.dev === iface.name && r.gateway);
          if (def?.gateway) {
            const gw = def.gateway;
            const gwInSub = addrs.some((a) => inSubnet(gw, `${a.address}/${a.prefix}`) && a.address !== gw);
            const peerValid = !options?.peerTargets || Boolean(options.peerTargets[gw]);
            const cleanMask = !addrs.some((a) => a.prefix > 24 && !inSubnet(gw, `${a.address}/${a.prefix}`));
            if (gwInSub && peerValid && cleanMask) {
              arpRows.push(`${gw.padEnd(25)}ether   00:50:79:66:68:01   C                     ${iface.name}`);
              pushUniqueFlag(next.flags, 'ranCommands', 'ip-neigh-reachable');
              pushUniqueFlag(next.flags, 'ranCommands', `ip-neigh-reachable:${gw}`);
            } else {
              arpRows.push(`${gw.padEnd(25)}        (incomplete)                              ${iface.name}`);
            }
          }
        }
        stdout = arpRows;
      }
      break;
    }
    case 'df': {
      if (pushUniqueFlag(next.flags, 'ranCommands', 'df')) mutated = true;
      const showType = args.some((a) => a.startsWith('-') && a.includes('T'));
      const pathArgs = args.filter((a) => !a.startsWith('-'));
      const fmtGb = (v: number) => (Number.isInteger(v) ? `${v}G` : `${v.toFixed(1)}G`);
      const rows: Array<{ fs: string; type: string; size: number; used: number; mount: string }> = [
        { fs: '/dev/sda1', type: 'ext4', size: 20, used: 4.2, mount: '/' },
      ];
      if (next.lvm) {
        for (const lv of Object.values(next.lvm.lvs)) {
          rows.push({
            fs: lv.mapperPath,
            type: lv.fstype,
            size: lv.fsSizeGb,
            used: lv.usedGb,
            mount: lv.mountpoint,
          });
        }
      }
      const filtered = pathArgs.length
        ? rows.filter((r) => pathArgs.some((pa) => pa === r.mount || pa === r.fs || pa.startsWith(r.mount + '/')))
        : rows;
      const displayRows = filtered.length ? filtered : rows;
      stdout = [
        showType
          ? 'Filesystem                  Type   Size  Used Avail Use% Mounted on'
          : 'Filesystem                  Size  Used Avail Use% Mounted on',
        ...displayRows.map((r) => {
          const avail = Math.max(0, Number((r.size - r.used).toFixed(1)));
          const pct = Math.min(100, Math.round((r.used / Math.max(0.1, r.size)) * 100));
          return showType
            ? `${r.fs.padEnd(28)}${r.type.padEnd(7)}${fmtGb(r.size).padEnd(6)}${fmtGb(r.used).padEnd(6)}${fmtGb(avail).padEnd(6)}${String(pct + '%').padEnd(5)}${r.mount}`
            : `${r.fs.padEnd(28)}${fmtGb(r.size).padEnd(6)}${fmtGb(r.used).padEnd(6)}${fmtGb(avail).padEnd(6)}${String(pct + '%').padEnd(5)}${r.mount}`;
        }),
      ];
      if (next.lvm) {
        const pg = next.lvm.lvs['lv_pg'];
        if (pg && pg.fsSizeGb >= 15 && Math.round((pg.usedGb / pg.fsSizeGb) * 100) < 70) {
          if (!pathArgs.length || pathArgs.some((pa) => pa === pg.mountpoint || pa === pg.path || pa === pg.mapperPath)) {
            next.lvm.verifiedDfAfterResize = true;
            mutated = true;
          }
        }
      }
      break;
    }
    case 'lsblk': {
      if (pushUniqueFlag(next.flags, 'ranCommands', 'lsblk')) mutated = true;
      if (next.lvm) {
        const pg = next.lvm.lvs['lv_pg'];
        const sdb = next.lvm.disks.find((d) => d.name === 'sdb');
        const lines = [
          'NAME              MAJ:MIN RM  SIZE RO TYPE MOUNTPOINTS',
          'sda                 8:0    0   30G  0 disk',
          '├─sda1              8:1    0   20G  0 part /',
          '└─sda2              8:2    0   10G  0 part',
        ];
        if (pg) {
          lines.push(`  └─vg_data-lv_pg 253:0    0  ${pg.lvSizeGb}G  0 lvm  ${pg.mountpoint}`);
        }
        if (sdb) {
          lines.push(`sdb                 8:16   0  ${sdb.sizeGb}G  0 disk`);
          if (sdb.vg && pg) {
            lines.push(`└─vg_data-lv_pg   253:0    0  ${pg.lvSizeGb}G  0 lvm  ${pg.mountpoint}`);
          }
        }
        stdout = lines;
      } else {
        stdout = [
          'NAME   MAJ:MIN RM SIZE RO TYPE MOUNTPOINTS',
          'sda      8:0    0  20G  0 disk',
          '└─sda1   8:1    0  20G  0 part /',
        ];
      }
      break;
    }
    case 'pvs':
    case 'pvdisplay': {
      if (pushUniqueFlag(next.flags, 'ranCommands', 'pvs')) mutated = true;
      if (!next.lvm) {
        stdout = ['(физические тома LVM не настроены)'];
        break;
      }
      const vg = next.lvm.vgs['vg_data'];
      const sdb = next.lvm.disks.find((d) => d.name === 'sdb');
      stdout = [
        '  PV         VG      Fmt  Attr PSize  PFree',
        `  /dev/sda2  vg_data lvm2 a--  10.00g     0 `,
      ];
      if (sdb?.pv) {
        const vgLabel = sdb.vg ? sdb.vg.padEnd(7) : '       ';
        const pfree = sdb.vg && vg ? `${vg.freeGb.toFixed(2)}g` : `${sdb.sizeGb.toFixed(2)}g`;
        stdout.push(`  /dev/sdb   ${vgLabel} lvm2 a--  ${sdb.sizeGb.toFixed(2)}g ${pfree}`);
      }
      break;
    }
    case 'vgs':
    case 'vgdisplay': {
      if (pushUniqueFlag(next.flags, 'ranCommands', 'vgs')) mutated = true;
      if (!next.lvm) {
        stdout = ['(группы томов LVM не найдены)'];
        break;
      }
      stdout = [
        '  VG      #PV #LV #SN Attr   VSize  VFree',
        ...Object.values(next.lvm.vgs).map(
          (vg) =>
            `  ${vg.name.padEnd(7)}   ${vg.pvs.length}   ${Object.keys(next.lvm!.lvs).length}   0 wz--n- ${vg.sizeGb.toFixed(2)}g ${vg.freeGb > 0 ? vg.freeGb.toFixed(2) + 'g' : '0    '}`
        ),
      ];
      break;
    }
    case 'lvs':
    case 'lvdisplay': {
      if (pushUniqueFlag(next.flags, 'ranCommands', 'lvs')) mutated = true;
      if (!next.lvm) {
        stdout = ['(логические тома LVM не найдены)'];
        break;
      }
      stdout = [
        '  LV    VG      Attr       LSize  Pool Origin Data%  Meta%',
        ...Object.values(next.lvm.lvs).map(
          (lv) => `  ${lv.name.padEnd(5)} ${lv.vg.padEnd(7)} -wi-ao---- ${lv.lvSizeGb.toFixed(2)}g`
        ),
      ];
      const pg = next.lvm.lvs['lv_pg'];
      if (pg && pg.lvSizeGb >= 15) {
        next.lvm.verifiedLvsAfterExtend = true;
        mutated = true;
      }
      break;
    }
    case 'pvcreate': {
      if (!next.lvm) {
        fail('pvcreate: LVM недоступен на этом узле');
        break;
      }
      const target = args.find((a) => !a.startsWith('-'));
      if (!target) {
        fail('pvcreate: укажите блочное устройство (например: pvcreate /dev/sdb)');
        break;
      }
      const disk = next.lvm.disks.find((d) => d.path === target || `/dev/${d.name}` === target);
      if (!disk) {
        fail(`Device ${target} not found.`);
        break;
      }
      if (disk.pv) {
        fail(`Physical volume "${target}" already exists.`);
        break;
      }
      disk.pv = true;
      mutated = true;
      stdout = [`  Physical volume "${disk.path}" successfully created.`];
      break;
    }
    case 'vgextend': {
      if (!next.lvm) {
        fail('vgextend: LVM недоступен на этом узле');
        break;
      }
      const pos = args.filter((a) => !a.startsWith('-'));
      if (pos.length < 2) {
        fail('vgextend: используйте vgextend <имя_VG> <PV> (например: vgextend vg_data /dev/sdb)');
        break;
      }
      const [vgName, pvPath] = pos;
      const vg = next.lvm.vgs[vgName];
      if (!vg) {
        fail(`Volume group "${vgName}" not found.`);
        break;
      }
      const disk = next.lvm.disks.find((d) => d.path === pvPath);
      if (!disk) {
        fail(`Device ${pvPath} not found.`);
        break;
      }
      if (!disk.pv) {
        fail(`Physical volume "${pvPath}" не инициализирован. Сначала выполните pvcreate ${pvPath}.`);
        break;
      }
      if (vg.pvs.includes(disk.path)) {
        fail(`Physical volume "${disk.path}" is already in volume group "${vgName}".`);
        break;
      }
      vg.pvs.push(disk.path);
      vg.sizeGb += disk.sizeGb;
      vg.freeGb += disk.sizeGb;
      disk.vg = vgName;
      mutated = true;
      stdout = [`  Volume group "${vgName}" successfully extended (VSize: ${vg.sizeGb.toFixed(2)}g, VFree: ${vg.freeGb.toFixed(2)}g).`];
      break;
    }
    case 'lvextend': {
      if (!next.lvm) {
        fail('lvextend: LVM недоступен на этом узле');
        break;
      }
      let doResizeFs = false;
      let sizeSpec = '';
      let extentsSpec = '';
      let targetLvRaw = '';
      for (let i = 0; i < args.length; i += 1) {
        const tok = args[i];
        if (tok === '-r' || tok === '--resizefs') {
          doResizeFs = true;
        } else if (tok === '-rL' || tok === '-Lr') {
          doResizeFs = true;
          sizeSpec = args[++i] ?? '';
        } else if (tok === '-rl' || tok === '-lr') {
          doResizeFs = true;
          extentsSpec = args[++i] ?? '';
        } else if (tok === '-L' || tok === '--size') {
          sizeSpec = args[++i] ?? '';
        } else if (tok.startsWith('-L') && tok.length > 2) {
          sizeSpec = tok.slice(2);
        } else if (tok === '-l' || tok === '--extents') {
          extentsSpec = args[++i] ?? '';
        } else if (tok.startsWith('-l') && tok.length > 2) {
          extentsSpec = tok.slice(2);
        } else if (!tok.startsWith('-')) {
          targetLvRaw = tok;
        }
      }
      const lv = Object.values(next.lvm.lvs).find(
        (item) =>
          item.path === targetLvRaw ||
          item.mapperPath === targetLvRaw ||
          `${item.vg}/${item.name}` === targetLvRaw
      );
      if (!lv) {
        fail('lvextend: укажите логический том (например: lvextend -L +5G /dev/vg_data/lv_pg или lvextend -r -l +100%FREE /dev/vg_data/lv_pg)');
        break;
      }
      const vg = next.lvm.vgs[lv.vg];
      if (!vg || vg.freeGb <= 0) {
        fail(`Insufficient free space in volume group "${lv.vg}" (VFree = 0). Сначала добавьте свободный PV в группу томов.`);
        break;
      }
      let addGb = 0;
      if (extentsSpec) {
        const mPct = extentsSpec.match(/^\+?(\d+)%(FREE|PVS|VG)$/i);
        if (!mPct) {
          fail(`lvextend: неподдерживаемый формат -l "${extentsSpec}" (используйте например +100%FREE или +50%FREE)`);
          break;
        }
        const pct = Math.min(100, Math.max(1, Number(mPct[1])));
        addGb = Number(((vg.freeGb * pct) / 100).toFixed(1));
      } else if (sizeSpec) {
        const mSize = sizeSpec.match(/^(\+?)(\d+(?:\.\d+)?)([gGmM])?$/);
        if (!mSize) {
          fail(`lvextend: некорректный размер "${sizeSpec}" (пример: +5G, +10G, 15G)`);
          break;
        }
        const isRelative = mSize[1] === '+';
        const rawNum = Number(mSize[2]);
        const unit = (mSize[3] ?? 'G').toUpperCase();
        const gbVal = unit === 'M' ? rawNum / 1024 : rawNum;
        addGb = isRelative ? gbVal : gbVal - lv.lvSizeGb;
        if (addGb <= 0) {
          fail(`New size (${gbVal}G) must be larger than current logical volume size (${lv.lvSizeGb}G).`);
          break;
        }
      } else {
        fail('lvextend: укажите размер через -L +5G / -L +10G или -l +100%FREE');
        break;
      }
      if (addGb > vg.freeGb + 0.01) {
        fail(`Insufficient free space: запрошено +${addGb}G, но в ${vg.name} доступно только ${vg.freeGb}G.`);
        break;
      }
      const oldLv = lv.lvSizeGb;
      lv.lvSizeGb = Number((lv.lvSizeGb + addGb).toFixed(1));
      vg.freeGb = Math.max(0, Number((vg.freeGb - addGb).toFixed(1)));
      mutated = true;
      const outLines = [
        `  Size of logical volume ${lv.vg}/${lv.name} changed from ${oldLv.toFixed(2)} GiB to ${lv.lvSizeGb.toFixed(2)} GiB.`,
        `  Logical volume ${lv.vg}/${lv.name} successfully resized.`,
      ];
      if (doResizeFs) {
        lv.fsSizeGb = lv.lvSizeGb;
        outLines.push(
          `resize2fs 1.47.0 (online resizing ${lv.fstype} on ${lv.mountpoint})`,
          `The filesystem on ${lv.path} is now ${lv.fsSizeGb}G (${lv.fstype}).`
        );
      } else {
        outLines.push(
          `(Внимание: расширен только логический том LV. Файловая система ${lv.fstype} на ${lv.mountpoint} осталась ${lv.fsSizeGb}G — выполните resize2fs ${lv.path})`
        );
      }
      stdout = outLines;
      break;
    }
    case 'resize2fs': {
      if (!next.lvm) {
        fail('resize2fs: нет управляемых томов ext4 на этом узле');
        break;
      }
      const targetRaw = args.find((a) => !a.startsWith('-')) ?? '';
      const lv = Object.values(next.lvm.lvs).find(
        (item) =>
          item.path === targetRaw ||
          item.mapperPath === targetRaw ||
          `${item.vg}/${item.name}` === targetRaw
      );
      if (!lv) {
        fail('resize2fs: укажите блочное устройство тома ext4 (например: resize2fs /dev/vg_data/lv_pg)');
        break;
      }
      if (lv.fstype !== 'ext4') {
        fail(`resize2fs: устройство ${lv.path} использует ${lv.fstype}, а не ext4`);
        break;
      }
      if (lv.fsSizeGb >= lv.lvSizeGb) {
        stdout = [`The filesystem is already ${lv.fsSizeGb}G long. Nothing to do!`];
        break;
      }
      lv.fsSizeGb = lv.lvSizeGb;
      mutated = true;
      stdout = [
        `resize2fs 1.47.0 (online resizing ${lv.mountpoint})`,
        `Filesystem at ${lv.path} is mounted on ${lv.mountpoint}; on-line resizing required`,
        `The filesystem on ${lv.path} is now ${lv.fsSizeGb}G.`,
      ];
      break;
    }
    case 'xfs_growfs': {
      if (next.lvm) {
        next.lvm.wrongFsToolUsed = true;
        mutated = true;
        fail('xfs_growfs: на томе /dev/vg_data/lv_pg (/var/lib/postgresql) файловая система ext4, а не XFS! Для ext4 используйте resize2fs.');
      } else {
        fail('xfs_growfs: файловая система XFS не найдена');
      }
      break;
    }
    case 'lvreduce':
    case 'lvremove':
    case 'mkfs':
    case 'mkfs.ext4':
    case 'mkfs.xfs': {
      if (next.lvm) {
        next.lvm.dangerousBlocked = `${cmd} ${args.join(' ')}`.trim();
        mutated = true;
        fail(`ОПАСНО: команда "${cmd}" заблокирована! Том /dev/vg_data/lv_pg смонтирован в /var/lib/postgresql (живая БД PostgreSQL) — переформатирование или уменьшение тома без отмонтирования и бэкапа приведёт к потере данных.`);
      } else {
        fail(`${cmd}: операция запрещена в учебной песочнице`);
      }
      break;
    }

    case 'nginx': {
      if (!next.webProxy) {
        if (args.includes('-v') || args.includes('-V')) {
          stdout = ['nginx version: nginx/1.24.0 (Ubuntu)'];
        } else if (args.includes('-t')) {
          stdout = [
            'nginx: the configuration file /etc/nginx/nginx.conf syntax is ok',
            'nginx: configuration file /etc/nginx/nginx.conf test is successful',
          ];
        } else {
          fail('nginx: используйте nginx -t для проверки конфига или nginx -s reload для перезагрузки');
        }
        break;
      }
      const wp = next.webProxy;
      const diskConf = next.vfs[wp.nginxConfPath]?.content ?? '';
      if (args.includes('-v') || args.includes('-V')) {
        stdout = ['nginx version: nginx/1.24.0 (Ubuntu)'];
        break;
      }
      if (args.includes('-t') || args.includes('-T')) {
        const res = evaluateNginxConfig(diskConf, next.vfs, wp.nginxConfPath);
        pushUniqueFlag(next.flags, 'ranCommands', 'nginx-t');
        mutated = true;
        if (!res.syntaxOk) {
          wp.testedNginxConf = undefined;
          fail(`${res.syntaxError}\nnginx: configuration file /etc/nginx/nginx.conf test failed`);
          break;
        }
        wp.testedNginxConf = diskConf;
        stdout = [
          'nginx: the configuration file /etc/nginx/nginx.conf syntax is ok',
          'nginx: configuration file /etc/nginx/nginx.conf test is successful',
        ];
        if (args.includes('-T')) {
          stdout.push(`# configuration file ${wp.nginxConfPath}:`, ...diskConf.split('\n'));
        }
        break;
      }
      const sIdx = args.indexOf('-s');
      if (sIdx >= 0 && args[sIdx + 1] === 'reload') {
        if (effectiveUser !== 'root') {
          fail('nginx: [alert] could not open error log file /var/log/nginx/error.log: Permission denied (используйте sudo nginx -s reload)');
          break;
        }
        const res = evaluateNginxConfig(diskConf, next.vfs, wp.nginxConfPath);
        if (!res.syntaxOk) {
          fail(`${res.syntaxError}\nnginx: configuration file /etc/nginx/nginx.conf test failed (reload отменён)`);
          break;
        }
        const testedFresh = wp.testedNginxConf === diskConf;
        wp.loadedNginxConf = diskConf;
        wp.reloadedWithoutTest = !testedFresh;
        wp.nginxReloadedFresh = testedFresh;
        pushUniqueFlag(next.flags, 'ranCommands', 'systemctl-reload:nginx');
        mutated = true;
        stdout = ['nginx: сигнал reload отправлен мастер-процессу (конфигурация обновлена).'];
        if (!testedFresh) {
          stdout.push('Внимание: reload выполнен без свежего nginx -t после последней правки! Запустите sudo nginx -t и повторите reload.');
        }
        break;
      }
      fail('nginx: поддерживаются флаги -t (проверка синтаксиса), -T (дамп конфига), -s reload, -v');
      break;
    }

    case 'squid': {
      if (!next.squid) {
        fail('squid: прокси-сервер Squid не установлен на этом узле');
        break;
      }
      const sq = next.squid;
      const diskConf = next.vfs[sq.confPath]?.content ?? '';
      if (args.includes('-v')) {
        stdout = ['Squid Cache: Version 5.9'];
        break;
      }
      const kIdx = args.indexOf('-k');
      const kAction = kIdx >= 0 ? args[kIdx + 1] : undefined;
      if (kAction === 'parse') {
        const res = evaluateSquidConfig(diskConf);
        pushUniqueFlag(next.flags, 'ranCommands', 'squid-k-parse');
        mutated = true;
        if (!res.syntaxOk) {
          sq.testedConf = undefined;
          fail(res.syntaxError ?? 'FATAL: Bungled /etc/squid/squid.conf');
          break;
        }
        sq.testedConf = diskConf;
        stdout = [
          '2026/12/08 08:30:10| Processing Configuration File: /etc/squid/squid.conf (depth 0)',
          '2026/12/08 08:30:10| Squid configuration test successful (syntax OK).',
        ];
        if (res.hasAllowAll) {
          stdout.push('WARNING (Ловушка 1): обнаружено http_access allow all — открытый прокси (Open Proxy) запрещён стандартом безопасности!');
        }
        break;
      }
      if (kAction === 'reconfigure') {
        if (effectiveUser !== 'root') {
          fail('squid: недостаточно прав (используйте sudo squid -k reconfigure или sudo systemctl reload squid)');
          break;
        }
        const res = evaluateSquidConfig(diskConf);
        if (!res.syntaxOk) {
          fail(res.syntaxError ?? 'FATAL: Bungled /etc/squid/squid.conf');
          break;
        }
        const testedFresh = sq.testedConf === diskConf;
        sq.loadedConf = diskConf;
        sq.reloadedWithoutParse = !testedFresh;
        sq.squidReloadedFresh = testedFresh;
        pushUniqueFlag(next.flags, 'ranCommands', 'systemctl-reload:squid');
        mutated = true;
        stdout = ['squid: конфигурация перечитана (reconfigure OK).'];
        if (!testedFresh) {
          stdout.push('Внимание: перечитывание без свежего squid -k parse! Выполните sudo squid -k parse и повторите reload.');
        }
        break;
      }
      fail('squid: используйте squid -k parse (проверка конфига) или squid -k reconfigure / systemctl reload squid');
      break;
    }

    case 'openssl': {
      const sub = args[0] ?? '';
      pushUniqueFlag(next.flags, 'ranCommands', 'openssl');
      if (sub === 'x509') {
        const inIdx = args.indexOf('-in');
        const certPathRaw = inIdx >= 0 ? args[inIdx + 1] : undefined;
        if (!certPathRaw) {
          fail('openssl x509: укажите файл сертификата через -in <путь>');
          break;
        }
        const certPath = resolveArgPath(certPathRaw);
        const node = next.vfs[certPath];
        if (!node || node.kind !== 'file') {
          fail(`Can't open "${certPathRaw}" for reading, No such file or directory`);
          break;
        }
        const pairId = extractCertPairId(certPath);
        const showMod = args.includes('-modulus');
        const showDates = args.includes('-dates') || args.includes('-enddate') || args.includes('-text') || (!showMod && !args.includes('-subject') && !args.includes('-issuer'));
        const showSubj = args.includes('-subject') || args.includes('-text');
        const showIss = args.includes('-issuer') || args.includes('-text');
        const out: string[] = [];
        if (showSubj) out.push('subject=CN = portal.corp.local, O = Corp NetOps');
        if (showIss) out.push('issuer=CN = Corp Internal Root CA');
        if (pairId === 'expired') {
          if (showDates) {
            out.push('notBefore=Nov 24 00:00:00 2025 GMT');
            out.push('notAfter=Nov 24 00:00:00 2026 GMT  [ПРОСРОЧЕН 14 дней назад!]');
          }
          if (showMod) out.push('Modulus=A9B1E4C200OLDKEYEXPIRED2025');
          if (next.webProxy) next.webProxy.inspectedExpiredCert = true;
        } else if (pairId === 'new') {
          if (showDates) {
            out.push('notBefore=Dec  1 00:00:00 2026 GMT');
            out.push('notAfter=Dec  1 00:00:00 2027 GMT  [ВАЛИДЕН, +365 дней]');
          }
          if (showMod) out.push('Modulus=F4D89C7711NEWKEYVALID2027');
          if (next.webProxy) next.webProxy.inspectedNewCert = true;
        } else {
          out.push('subject=CN = unknown.local');
          out.push('notBefore=Jan  1 00:00:00 2026 GMT');
          out.push('notAfter=Jan  1 00:00:00 2027 GMT');
        }
        mutated = true;
        stdout = out;
        break;
      }
      if (sub === 'rsa' || sub === 'pkey') {
        const inIdx = args.indexOf('-in');
        const keyPathRaw = inIdx >= 0 ? args[inIdx + 1] : undefined;
        if (!keyPathRaw) {
          fail(`openssl ${sub}: укажите путь к ключу через -in <путь>`);
          break;
        }
        const keyPath = resolveArgPath(keyPathRaw);
        const node = next.vfs[keyPath];
        if (!node || node.kind !== 'file') {
          fail(`Can't open "${keyPathRaw}" for reading, No such file or directory`);
          break;
        }
        const pState = permState();
        if (!hasPerm(pState, node, 4)) {
          fail(`openssl ${sub}: ${keyPathRaw}: Permission denied (используйте sudo)`);
          break;
        }
        const pairId = extractCertPairId(keyPath);
        stdout = [
          pairId === 'new'
            ? 'Modulus=F4D89C7711NEWKEYVALID2027'
            : 'Modulus=A9B1E4C200OLDKEYEXPIRED2025',
        ];
        mutated = true;
        break;
      }
      if (sub === 's_client') {
        const cIdx = args.indexOf('-connect');
        const target = cIdx >= 0 ? args[cIdx + 1] : '';
        if (!target || !target.includes(':443')) {
          fail('openssl s_client: укажите -connect 127.0.0.1:443 или -connect portal.corp.local:443');
          break;
        }
        if (!next.webProxy || next.webProxy.mode !== 'https-tls') {
          fail(`connect:errno=111 (порт 443 не слушает TLS на ${next.hostname})`);
          break;
        }
        const liveParsed = evaluateNginxConfig(next.webProxy.loadedNginxConf, next.vfs, next.webProxy.nginxConfPath);
        mutated = true;
        if (liveParsed.certIsNewValid) {
          next.webProxy.inspectedNewCert = true;
          stdout = [
            'CONNECTED(00000003)',
            'depth=0 CN = portal.corp.local, O = Corp NetOps',
            'issuer=CN = Corp Internal Root CA',
            'notBefore=Dec  1 00:00:00 2026 GMT',
            'notAfter=Dec  1 00:00:00 2027 GMT',
            'SSL-Session: Protocol: TLSv1.3, Cipher: TLS_AES_256_GCM_SHA384',
            'Verify return code: 0 (ok)',
          ];
        } else {
          next.webProxy.inspectedExpiredCert = true;
          stdout = [
            'CONNECTED(00000003)',
            'depth=0 CN = portal.corp.local, O = Corp NetOps',
            'verify error:num=10:certificate has expired',
            'notBefore=Nov 24 00:00:00 2025 GMT',
            'notAfter=Nov 24 00:00:00 2026 GMT',
            'Verify return code: 10 (certificate has expired)',
          ];
        }
        break;
      }
      fail('openssl: поддерживаются подкоманды x509 (-in ... -noout -dates -subject), rsa/pkey (-in ... -noout -modulus), s_client (-connect host:443)');
      break;
    }

    case 'curl': {
      let showHeaders = false;
      let headOnly = false;
      let insecure = false;
      let hasCaCert = false;
      let proxyArg: string | undefined;
      const headers: Record<string, string> = {};
      let urlArg: string | undefined;

      for (let i = 0; i < args.length; i += 1) {
        const a = args[i];
        if (a === '-i' || a === '--include') showHeaders = true;
        else if (a === '-I' || a === '--head') { showHeaders = true; headOnly = true; }
        else if (a === '-k' || a === '--insecure') insecure = true;
        else if (a === '-s' || a === '-S' || a === '-L' || a === '-v' || a === '-sS' || a === '-sI' || a === '-si' || a === '-Ik' || a === '-kI' || a === '-ik' || a === '-ki' || a === '-skI' || a === '-sk') {
          if (a.includes('I')) { showHeaders = true; headOnly = true; }
          if (a.includes('i')) showHeaders = true;
          if (a.includes('k')) insecure = true;
        } else if ((a === '-H' || a === '--header') && args[i + 1]) {
          const rawH = args[++i];
          const colon = rawH.indexOf(':');
          if (colon > 0) {
            headers[rawH.slice(0, colon).trim().toLowerCase()] = rawH.slice(colon + 1).trim();
          }
        } else if ((a === '-x' || a === '--proxy') && args[i + 1]) {
          proxyArg = args[++i];
        } else if (a === '--cacert' && args[i + 1]) {
          hasCaCert = true;
          i += 1;
        } else if (a === '--resolve' && args[i + 1]) {
          i += 1;
        } else if (!a.startsWith('-')) {
          urlArg = a;
        }
      }

      if (!urlArg) {
        fail('curl: укажите URL (например: curl -i http://127.0.0.1/ или curl -x http://127.0.0.1:3128 http://example.org)');
        break;
      }

      const normalizedUrl = /^https?:\/\//i.test(urlArg) ? urlArg : `http://${urlArg}`;
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(normalizedUrl);
      } catch {
        fail(`curl: (3) URL rejected: Malformed input to a URL function (${urlArg})`);
        break;
      }
      pushUniqueFlag(next.flags, 'ranCommands', 'curl');
      mutated = true;

      const effectiveHost = (headers['host'] || parsedUrl.hostname).toLowerCase();
      const port = parsedUrl.port ? Number(parsedUrl.port) : parsedUrl.protocol === 'https:' ? 443 : 80;

      if (next.capstone102 && parsedUrl.hostname === CAPSTONE_102_IP) {
        const routeReady = capstone102ClientRoute(next);
        const path = options?.externalPing?.(CAPSTONE_102_IP);
        const targetReady = port === 8080 && parsedUrl.protocol === 'http:' && parsedUrl.pathname === '/health' && !proxyArg;
        const verified = Boolean(routeReady && path?.ok && targetReady);
        if (next.capstone102.httpVerified !== verified) {
          next.capstone102.httpVerified = verified;
          mutated = true;
        }
        if (!routeReady || !path?.ok) {
          fail(`curl: (7) Failed to connect to ${CAPSTONE_102_IP} port ${port}: ${routeReady ? path?.detail ?? 'нет сквозного пути' : 'Network is unreachable'}`, 7);
        } else if (port !== 8080 || parsedUrl.protocol !== 'http:' || proxyArg) {
          fail('curl: (7) Failed to connect: HTTP-сервис доступен напрямую на TCP 8080', 7);
        } else if (!targetReady) {
          if (showHeaders) stdout.push('HTTP/1.1 404 Not Found', '');
          if (!headOnly) stdout.push('Not Found');
        } else {
          if (showHeaders) stdout.push('HTTP/1.1 200 OK', 'Content-Type: application/json', '');
          if (!headOnly) stdout.push('{"service":"web-cap02","status":"ok"}');
        }
        break;
      }

      // Mode 7.2: WireGuard HTTPS PMTUD verification (https://10.40.2.20)
      if (next.wireguard?.mode === 'mtu-forward' && (parsedUrl.hostname === next.wireguard.remoteTestIp || parsedUrl.hostname === 'branch-web.corp.local')) {
        const wg = next.wireguard;
        const fwd = evaluateWireGuardForward(next);
        const mtuFix = evaluateWireGuardMtuFix(next);
        if (!fwd.trafficPermitted) {
          wg.pmtudReproduced = true;
          fail(
            fwd.oneWayOnly
              ? `curl: (28) Failed to connect to ${parsedUrl.hostname} port ${port}: Connection timed out (Ловушка 2: FORWARD открыт только в одну сторону — нет возврата wg0 -> eth1)`
              : `curl: (28) Failed to connect to ${parsedUrl.hostname} port ${port}: Connection timed out (iptables FORWARD DROP блокирует трафик eth1 <-> wg0)`
          );
          break;
        }
        if (!mtuFix.pmtudFixedForHttps) {
          wg.pmtudReproduced = true;
          fail(
            `curl: (28) Operation timed out during TLS handshake with ${parsedUrl.hostname}:${port} (PMTUD blackhole: TCP SYN прошёл, но крупный TLS ServerHello > ${wg.pathMtu} байт теряется из-за wg0 MTU ${mtuFix.currentMtu} без TCPMSS clamp!)`
          );
          break;
        }
        wg.httpsVerifiedOk = true;
        pushUniqueFlag(next.flags, 'ranCommands', 'curl-wg-https-ok');
        stdout = [
          'HTTP/1.1 200 OK',
          'Server: nginx/1.24.0',
          'Content-Type: application/json',
          `X-Tunnel-Path: eth1 -> wg0 (MTU ${mtuFix.currentMtu}${mtuFix.hasMssClamp ? ', TCPMSS clamped' : ''}) -> ${wg.remoteTestIp}`,
          '',
          ...(headOnly ? [] : ['{"service":"branch-web20","tls":"TLSv1.3","status":"ok"}']),
        ];
        break;
      }

      // Mode 6.4: Squid Forward Proxy
      if (next.squid) {
        const sq = next.squid;
        const squidSvc = next.services.find((s) => s.name === 'squid');
        if (!proxyArg) {
          sq.curlDirectWithoutProxy = true;
          stdout = [
            'HTTP/1.1 200 OK (прямое соединение без прокси — не проверяет Squid!)',
            'Внимание (Ловушка 3): укажите корпоративный прокси через флаг -x http://127.0.0.1:3128.',
          ];
          break;
        }
        if (!proxyArg.includes(':3128') || squidSvc?.status !== 'active') {
          fail(`curl: (7) Failed to connect to proxy ${proxyArg}: Connection refused`);
          break;
        }
        const liveSq = evaluateSquidConfig(sq.loadedConf);
        const isMeta = parsedUrl.hostname === '169.254.169.254';
        const allowed = isMeta ? liveSq.metadataAllowedForCorp : liveSq.corpAllowedForInternet;
        const logNode = next.vfs['/var/log/squid/access.log'];
        if (allowed) {
          if (logNode && logNode.kind === 'file') {
            logNode.content = `${logNode.content ?? ''}\n1733646601.102   14 10.50.0.10 TCP_MISS/200 1256 GET ${parsedUrl.href} - HIER_DIRECT/${parsedUrl.hostname} text/html`;
          }
          if (isMeta) {
            stdout = [
              'HTTP/1.1 200 OK',
              'Via: 1.1 proxy-gw01 (squid/5.9)',
              ...(headOnly ? [] : ['', 'ami-id\ninstance-id\niam/security-credentials/prod-role', '[ОПАСНО · Ловушка 2] Доступ к облачным метаданным 169.254.169.254 РАЗРЕШЁН! Поставьте http_access deny metadata ВЫШЕ http_access allow corp_net.']),
            ];
          } else {
            if (liveSq.policyValid && sq.squidReloadedFresh) {
              sq.curlVerifiedAllowedOk = true;
            }
            stdout = [
              'HTTP/1.1 200 OK',
              'Via: 1.1 proxy-gw01 (squid/5.9)',
              'Content-Type: text/html; charset=UTF-8',
              ...(headOnly ? [] : ['', '<h1>Example Domain</h1> (пропущено корпоративным Squid ACL corp_net)']),
            ];
          }
        } else {
          if (logNode && logNode.kind === 'file') {
            logNode.content = `${logNode.content ?? ''}\n1733646601.214    0 10.50.0.10 TCP_DENIED/403 3981 GET ${parsedUrl.href} - HIER_NONE/- text/html`;
          }
          if (!isMeta) {
            sq.curlReproduced403 = true;
          } else if (liveSq.policyValid && sq.squidReloadedFresh) {
            sq.curlVerifiedMetadataBlocked = true;
          }
          stdout = [
            'HTTP/1.1 403 Forbidden',
            'Server: squid/5.9',
            'X-Squid-Error: ERR_ACCESS_DENIED 0',
            ...(headOnly ? [] : ['', `ERROR: Access Denied by Squid ACL for ${parsedUrl.href}`]),
          ];
        }
        break;
      }

      // Mode 6.1, 6.2, 6.3: Nginx Web Proxy
      if (next.webProxy) {
        const wp = next.webProxy;
        const nginxSvc = next.services.find((s) => s.name === 'nginx');
        const liveNginx = evaluateNginxConfig(wp.loadedNginxConf, next.vfs, wp.nginxConfPath);

        if (wp.mode === 'reverse-proxy') {
          if (port === 8080) {
            wp.curlDirectBackendOnly = true;
            stdout = [
              ...(showHeaders ? ['HTTP/1.1 200 OK', 'X-Backend: app-api:8080 (прямое обращение в обход Nginx)', ''] : []),
              ...(headOnly ? [] : ['{"service":"app-api","direct":true,"note":"Ловушка 3: запрос пошёл напрямую на :8080, минуя Reverse Proxy Nginx (:80)!"}']),
            ];
            break;
          }
          if (nginxSvc?.status !== 'active') {
            fail('curl: (7) Failed to connect to 127.0.0.1 port 80: Connection refused');
            break;
          }
          const proxyTargetOk = Boolean(liveNginx.anyProxyPass && /^http:\/\/127\.0\.0\.1:8080\/?$/i.test(liveNginx.anyProxyPass));
          if (!proxyTargetOk) {
            wp.curlReproducedStart = true;
            stdout = [
              ...(showHeaders ? ['HTTP/1.1 404 Not Found', 'Server: nginx/1.24.0', 'Content-Type: text/html', ''] : []),
              ...(headOnly ? [] : ['<html><title>404 Not Found</title><body><h1>404 Not Found</h1><p>nginx/1.24.0</p></body></html>']),
            ];
            break;
          }
          if (!liveNginx.hasHostHeader || !liveNginx.hasRealIpHeader) {
            const missing = [!liveNginx.hasHostHeader ? 'Host' : '', !liveNginx.hasRealIpHeader ? 'X-Real-IP' : ''].filter(Boolean).join(', ');
            stdout = [
              ...(showHeaders ? ['HTTP/1.1 400 Bad Request', 'Server: nginx/1.24.0', 'Content-Type: application/json', ''] : []),
              ...(headOnly ? [] : [`{"error":"missing required proxy header(s): ${missing}","hint":"Добавьте proxy_set_header Host $host; и proxy_set_header X-Real-IP $remote_addr;"}`]),
            ];
            break;
          }
          if (effectiveHost !== 'api.corp.local') {
            stdout = [
              ...(showHeaders ? ['HTTP/1.1 400 Bad Request', 'Server: nginx/1.24.0', ''] : []),
              ...(headOnly ? [] : ['{"error":"unexpected Host header; используйте -H \"Host: api.corp.local\" или http://api.corp.local/"}']),
            ];
            break;
          }
          wp.curlVerifiedProxyOk = true;
          stdout = [
            ...(showHeaders ? ['HTTP/1.1 200 OK', 'Server: nginx/1.24.0', 'X-Upstream: app-api:8080', 'X-Received-Host: api.corp.local', 'X-Received-Real-IP: 127.0.0.1', 'Content-Type: application/json', ''] : []),
            ...(headOnly ? [] : ['{"status":"ok","backend":"app-api:8080","host":"api.corp.local","x_real_ip":"127.0.0.1"}']),
          ];
          break;
        }

        if (wp.mode === 'incident-502-504') {
          if (nginxSvc?.status !== 'active') {
            fail('curl: (7) Failed to connect to 127.0.0.1 port 80: Connection refused');
            break;
          }
          const pgActive = next.services.find((s) => s.name === 'postgresql')?.status === 'active';
          const port9000Ok = Boolean(liveNginx.anyProxyPass && /^http:\/\/127\.0\.0\.1:9000\/?$/i.test(liveNginx.anyProxyPass));
          const reqPath = parsedUrl.pathname || '/';
          const errLog = next.vfs['/var/log/nginx/error.log'];

          if (!port9000Ok) {
            wp.curlReproducedStart = true;
            if (errLog && errLog.kind === 'file') {
              errLog.content = `${errLog.content ?? ''}\n2026/12/08 08:19:10 [error] 1421#1421: *91 connect() failed (111: Connection refused) while connecting to upstream, request: "GET ${reqPath} HTTP/1.1", upstream: "${liveNginx.anyProxyPass ?? 'http://127.0.0.1:9090'}${reqPath}"`;
            }
            stdout = [
              ...(showHeaders ? ['HTTP/1.1 502 Bad Gateway', 'Server: nginx/1.24.0', 'Content-Type: text/html', ''] : []),
              ...(headOnly ? [] : ['<html><title>502 Bad Gateway</title><body><h1>502 Bad Gateway</h1><p>nginx/1.24.0</p></body></html>']),
            ];
            break;
          }

          if (reqPath.startsWith('/api/reports')) {
            if (liveNginx.proxyReadTimeoutSec < 12) {
              if (errLog && errLog.kind === 'file') {
                errLog.content = `${errLog.content ?? ''}\n2026/12/08 08:21:14 [error] 1421#1421: *94 upstream timed out (110: Connection timed out) while reading response header from upstream (proxy_read_timeout=${liveNginx.proxyReadTimeoutSec}s, backend took 12s), request: "GET /api/reports HTTP/1.1"`;
              }
              stdout = [
                ...(showHeaders ? ['HTTP/1.1 504 Gateway Timeout', 'Server: nginx/1.24.0', 'Content-Type: text/html', ''] : []),
                ...(headOnly ? [] : [`<html><title>504 Gateway Timeout</title><body><h1>504 Gateway Timeout</h1><p>Upstream report took 12s, proxy_read_timeout=${liveNginx.proxyReadTimeoutSec}s</p></body></html>`]),
              ];
              break;
            }
            if (!pgActive) {
              stdout = [
                ...(showHeaders ? ['HTTP/1.1 500 Internal Server Error', 'Server: nginx/1.24.0', 'Content-Type: application/json', ''] : []),
                ...(headOnly ? [] : ['{"error":"DB connection refused: postgresql (127.0.0.1:5432) inactive"}']),
              ];
              break;
            }
            wp.curlVerifiedReportsOk = true;
            stdout = [
              ...(showHeaders ? ['HTTP/1.1 200 OK', 'Server: nginx/1.24.0', 'Content-Type: application/json', ''] : []),
              ...(headOnly ? [] : ['{"status":"ok","endpoint":"/api/reports","elapsed":"12s","db":"postgresql:5432"}']),
            ];
            break;
          }

          // /api/orders (or default)
          if (!pgActive) {
            stdout = [
              ...(showHeaders ? ['HTTP/1.1 500 Internal Server Error', 'Server: nginx/1.24.0', 'Content-Type: application/json', ''] : []),
              ...(headOnly ? [] : ['{"error":"DB connection refused: postgresql (127.0.0.1:5432) inactive. Запустите службу postgresql."}']),
            ];
            break;
          }
          if (reqPath.startsWith('/api/orders')) {
            wp.curlVerifiedOrdersOk = true;
          }
          stdout = [
            ...(showHeaders ? ['HTTP/1.1 200 OK', 'Server: nginx/1.24.0', 'Content-Type: application/json', ''] : []),
            ...(headOnly ? [] : ['{"status":"ok","endpoint":"/api/orders","orders":42,"db":"postgresql:5432"}']),
          ];
          break;
        }

        if (wp.mode === 'https-tls') {
          if (nginxSvc?.status !== 'active') {
            fail(`curl: (7) Failed to connect to ${parsedUrl.hostname} port ${port}: Connection refused`);
            break;
          }
          if (parsedUrl.protocol === 'http:') {
            if (liveNginx.hasHttp301ToHttps) {
              wp.curlVerifiedHttp301 = true;
              const loc = (liveNginx.block80?.redirect301Target ?? 'https://portal.corp.local/')
                .replace(/\$host/g, effectiveHost || 'portal.corp.local')
                .replace(/\$request_uri/g, parsedUrl.pathname + parsedUrl.search);
              stdout = [
                'HTTP/1.1 301 Moved Permanently',
                'Server: nginx/1.24.0',
                `Location: ${loc}`,
                ...(headOnly ? [] : ['', `301 Moved Permanently -> ${loc}`]),
              ];
            } else {
              wp.curlReproducedStart = true;
              stdout = [
                'HTTP/1.1 200 OK',
                'Server: nginx/1.24.0',
                'X-Warning: Unencrypted HTTP — отсутствует редирект 301 на HTTPS',
                ...(headOnly ? [] : ['', 'Portal (HTTP — небезопасно, нет редиректа 301 на https://)']),
              ];
            }
            break;
          }
          // HTTPS :443
          if (liveNginx.certIsExpired) {
            wp.curlReproducedStart = true;
            if (!insecure) {
              fail('curl: (60) SSL certificate problem: certificate has expired (notAfter=Nov 24 00:00:00 2026 GMT)');
              break;
            }
            stdout = [
              'HTTP/1.1 200 OK',
              'Server: nginx/1.24.0',
              'X-TLS-Cert: portal-expired.crt (EXPIRED — просрочен!)',
              ...(headOnly ? [] : ['', 'Portal OK (подключено с -k поверх ПРОСРОЧЕННОГО сертификата)']),
            ];
            break;
          }
          if (liveNginx.hasHttpsRedirectLoop) {
            stdout = [
              'HTTP/1.1 301 Moved Permanently',
              'Server: nginx/1.24.0',
              'Location: https://portal.corp.local/',
              'X-Warning: Ловушка 2 — бесконечный цикл редиректа (return 301 попал в блок listen 443 ssl)!',
            ];
            break;
          }
          if (liveNginx.certIsNewValid) {
            wp.curlVerifiedHttps200 = true;
            if (hasCaCert) wp.inspectedNewCert = true;
            stdout = [
              'HTTP/1.1 200 OK',
              'Server: nginx/1.24.0',
              'X-TLS-Cert: portal-new.crt (valid until Dec 01 2027 GMT)',
              ...(headOnly ? [] : ['', 'Portal HTTPS OK (TLSv1.3, валидный сертификат portal-new.crt)']),
            ];
            break;
          }
          fail('curl: (35) OpenSSL SSL_connect: TLS handshake failed (проверьте ssl_certificate и ssl_certificate_key)');
          break;
        }
      }

      // Fallback curl on non-web-proxy hosts
      stdout = [`HTTP/1.1 200 OK (${parsedUrl.href})`];
      break;
    }

    case 'ssh':
    case 'nc': {
      let hostArg: string | undefined;
      let portArg = 22;
      if (cmd === 'ssh') {
        for (let i = 0; i < args.length; i += 1) {
          if (args[i] === '-p' && args[i + 1]) {
            portArg = Number(args[++i]) || 22;
          } else if (!args[i].startsWith('-')) {
            hostArg = args[i].includes('@') ? args[i].split('@')[1] : args[i];
            break;
          }
        }
      } else {
        const pos = args.filter((a) => !a.startsWith('-'));
        hostArg = pos[0];
        if (pos[1]) portArg = Number(pos[1]) || 22;
      }
      if (!hostArg) {
        fail(cmd === 'ssh' ? 'ssh: укажите хост (например: ssh netops@10.20.20.20)' : 'nc: укажите хост и порт (например: nc -zv 10.20.20.20 22)');
        break;
      }
      const l3 = isBridgeL3Ready(next);
      const extRes = options?.externalPing ? options.externalPing(hostArg) : { ok: false, detail: 'нет сквозного пути' };
      if (hostArg === '10.20.20.20' && portArg === 22) {
        if (!extRes.ok) {
          fail(`${cmd}: connect to host 10.20.20.20 port 22: No route to host (${extRes.detail})`);
          break;
        }
        if (!l3.ready) {
          fail('ssh: connect to host 10.20.20.20 port 22: Network is unreachable (проверьте маску /24 и шлюз 10.20.20.1 на eth0.20)');
          break;
        }
        pushUniqueFlag(next.flags, 'ranCommands', 'ssh-verify:10.20.20.20');
        mutated = true;
        stdout =
          cmd === 'ssh'
            ? [
                'Connected to core-srv01 (10.20.20.20:22) — OpenSSH_9.6p1 Debian',
                'Authenticated as netops (publickey) · SSH management access verified (OK).',
              ]
            : ['Connection to 10.20.20.20 22 port [tcp/ssh] succeeded!'];
      } else {
        fail(`${cmd}: connect to host ${hostArg} port ${portArg}: Connection timed out`);
      }
      break;
    }

    case 'wg': {
      const sub = args[0] ?? 'show';
      if (!next.wireguard) {
        stdout = ['(нет активных интерфейсов WireGuard)'];
        break;
      }
      const wg = next.wireguard;
      pushUniqueFlag(next.flags, 'ranCommands', `wg-${sub}`);
      mutated = true;
      if (sub === 'show' || sub === 'showconf') {
        if (!wg.interfaceUp) {
          stdout = ['(интерфейс wg0 не поднят — настройте /etc/wireguard/wg0.conf и выполните wg-quick up wg0)'];
          break;
        }
        if (wg.mode === 'mtu-forward') {
          const wgIf = next.interfaces.find((x) => x.name === wg.iface);
          stdout = [
            `interface: ${wg.iface}`,
            `  public key: ${wg.expectedLocalPublicKey}`,
            `  private key: (hidden)`,
            `  listening port: 51820`,
            '',
            `peer: ${wg.expectedPeerPublicKey}`,
            `  endpoint: ${wg.expectedEndpoint}`,
            `  allowed ips: ${wg.peerTunnelIp}/32, ${wg.remoteLanCidr}`,
            `  latest handshake: 18 seconds ago`,
            `  transfer: 42.18 KiB received, 58.90 KiB sent`,
            `  persistent keepalive: every 25 seconds`,
            `  # interface mtu: ${wgIf?.mtu ?? 1500} (path MTU: ${wg.pathMtu})`,
          ];
          break;
        }
        const ev = evaluateWireGuardS2s(wg, wg.loadedConf);
        stdout = [
          `interface: ${wg.iface}`,
          `  public key: ${ev.privateKeyOk ? wg.expectedLocalPublicKey : '(key mismatch)'}`,
          `  private key: (hidden)`,
          `  listening port: ${ev.parsed.listenPort ?? 51820}`,
          '',
          `peer: ${ev.parsed.peerPublicKey ?? '(none)'}`,
          `  endpoint: ${ev.parsed.endpoint ?? '(none)'}`,
          `  allowed ips: ${ev.parsed.allowedIps.length ? ev.parsed.allowedIps.join(', ') : '(none)'}`,
          ...(ev.handshakeOk
            ? [
                '  latest handshake: 6 seconds ago',
                '  transfer: 1.48 KiB received, 1.92 KiB sent',
              ]
            : ['  # latest handshake: (none — ключи или endpoint не совпадают)']),
        ];
        if (ev.handshakeOk) {
          pushUniqueFlag(next.flags, 'ranCommands', 'wg-show-handshake-ok');
        }
      } else {
        fail(`wg: неизвестная подкоманда '${sub}' (используйте wg show)`);
      }
      break;
    }

    case 'wg-quick': {
      const action = args[0];
      const ifaceArg = args[1] ?? 'wg0';
      if (!next.wireguard) {
        fail('wg-quick: WireGuard не установлен в этом сценарии');
        break;
      }
      const wg = next.wireguard;
      if (ifaceArg !== wg.iface && ifaceArg !== wg.confPath) {
        fail(`wg-quick: '/etc/wireguard/${ifaceArg}.conf' does not exist`);
        break;
      }
      if (action === 'down') {
        wg.interfaceUp = false;
        wg.handshakeEstablished = false;
        const wgIf = next.interfaces.find((x) => x.name === wg.iface);
        if (wgIf) wgIf.adminUp = false;
        next.routes = next.routes.filter((r) => r.dev !== wg.iface);
        const svc = next.services.find((x) => x.name === 'wg-quick@wg0');
        if (svc) svc.status = 'inactive';
        pushUniqueFlag(next.flags, 'ranCommands', 'wg-quick-down');
        mutated = true;
        stdout = [`[#] ip link delete dev ${wg.iface}`];
        break;
      }
      if (action === 'up') {
        const diskConf = next.vfs[wg.confPath]?.content ?? '';
        const parsed = parseWireGuardConf(diskConf);
        if (parsed.syntaxErrors.length) {
          fail(`wg-quick: ошибка в ${wg.confPath}: ${parsed.syntaxErrors[0]}`);
          break;
        }
        if (wg.mode === 'mtu-forward') {
          const fwd = evaluateWireGuardForward(next);
          const mtuFix = evaluateWireGuardMtuFix(next);
          const confMtuReduced = parsed.mtu !== undefined && parsed.mtu <= wg.pathMtu && parsed.mtu >= 1280;
          if (confMtuReduced) {
            const wgIf = next.interfaces.find((x) => x.name === wg.iface);
            if (wgIf) wgIf.mtu = parsed.mtu!;
          }
          wg.loadedConf = diskConf;
          wg.interfaceUp = true;
          mutated = true;
          pushUniqueFlag(next.flags, 'ranCommands', 'wg-quick-up');
          if (!fwd.trafficPermitted && !mtuFix.pmtudFixedForHttps && !confMtuReduced) {
            wg.uselessRestartAttempted = true;
            stdout = [
              `[#] wg0 уже активен (handshake установлен).`,
              'Предупреждение (Ловушка 3): перезапуск wg-quick не устраняет политику iptables FORWARD DROP и завышенный MTU 1500.',
            ];
          } else {
            stdout = [`[#] ip link set mtu ${next.interfaces.find((x) => x.name === wg.iface)?.mtu ?? 1420} up dev ${wg.iface}`];
          }
          break;
        }
        const ev = evaluateWireGuardS2s(wg, diskConf);
        if (!parsed.address || !parsed.privateKey) {
          fail('wg-quick: в [Interface] не заданы Address или PrivateKey (проверьте /etc/wireguard/wg0.conf)');
          break;
        }
        wg.loadedConf = diskConf;
        wg.interfaceUp = true;
        wg.handshakeEstablished = ev.handshakeOk;
        const addrParts = parsed.address.split('/');
        const parsedIp =
          addrParts[0] && !Number.isNaN(ipToInt(addrParts[0]))
            ? { address: addrParts[0], prefix: Number(addrParts[1] || 30) }
            : { address: '10.255.0.1', prefix: 30 };
        let wgIf = next.interfaces.find((x) => x.name === wg.iface);
        if (!wgIf) {
          wgIf = {
            name: wg.iface,
            mac: '00:00:00:00:00:00',
            adminUp: true,
            carrierUp: true,
            mtu: parsed.mtu ?? 1420,
            ipv4: parsedIp,
          };
          next.interfaces.push(wgIf);
        } else {
          wgIf.adminUp = true;
          wgIf.mtu = parsed.mtu ?? 1420;
          wgIf.ipv4 = parsedIp;
        }
        next.routes = next.routes.filter((r) => r.dev !== wg.iface);
        next.routes.push({ destination: connectedDestination(parsedIp), dev: wg.iface, scope: 'link' });
        for (const cidr of parsed.allowedIps) {
          if (!next.routes.some((r) => r.destination === cidr && r.dev === wg.iface)) {
            next.routes.push({ destination: cidr, dev: wg.iface, scope: 'link' });
          }
        }
        const svc = next.services.find((x) => x.name === 'wg-quick@wg0');
        if (svc) svc.status = 'active';
        pushUniqueFlag(next.flags, 'ranCommands', 'wg-quick-up');
        mutated = true;
        stdout = [
          `[#] ip link add ${wg.iface} type wireguard`,
          `[#] wg setconf ${wg.iface} /dev/fd/63`,
          `[#] ip -4 address add ${parsed.address} dev ${wg.iface}`,
          `[#] ip link set mtu ${wgIf.mtu} up dev ${wg.iface}`,
          ...parsed.allowedIps.map((c) => `[#] ip -4 route add ${c} dev ${wg.iface}`),
        ];
        if (ev.hasDefaultZero) {
          stdout.push('ПРЕДУПРЕЖДЕНИЕ (Ловушка 2): AllowedIPs = 0.0.0.0/0 перехватил маршрут по умолчанию! Оставьте только узкие префиксы: 10.255.0.2/32, 10.10.0.128/26.');
        } else if (ev.hasSlash24Overlap) {
          stdout.push('ПРЕДУПРЕЖДЕНИЕ (Ловушка 3): 10.10.0.0/24 перекрывает локальную подсеть HQ 10.10.0.0/25! Используйте точную VLSM-маску 10.10.0.128/26.');
        } else if (ev.keysSwapped) {
          stdout.push('ПРЕДУПРЕЖДЕНИЕ (Ловушка 3): обнаружены перепутанные ключи (PrivateKey / PublicKey) — handshake с филиалом не установится.');
        }
        break;
      }
      fail('wg-quick: используйте wg-quick up wg0 | wg-quick down wg0');
      break;
    }

    case 'ipsec': {
      const sub = args[0] ?? 'statusall';
      if (!next.ipsec) {
        fail('ipsec: strongSwan не установлен на этом узле');
        break;
      }
      const ipsec = next.ipsec;
      const rt = options?.externalIpsec;
      pushUniqueFlag(next.flags, 'ranCommands', `ipsec-${sub}`);
      mutated = true;

      if (sub === 'status' || sub === 'statusall') {
        ipsec.inspectedLinuxSide = true;
        const localEval = evaluateStrongSwanLocal(ipsec, next.vfs[ipsec.confPath]?.content, next.vfs[ipsec.secretsPath]?.content);
        const p1 = rt ? rt.phase1Up : ipsec.phase1Up;
        const p2 = rt ? rt.phase2Up : ipsec.phase2Up;
        if (p2) ipsec.verifiedLinuxSa = true;
        stdout = [
          'Status of IKE charon daemon (strongSwan 5.9.13, Linux 6.8.0):',
          '  uptime: 42 minutes, listening IP addresses: 203.0.113.1, 10.60.1.1',
          'Connections:',
          `${ipsec.connName}:  ${localEval.loaded.left ?? ipsec.leftIp}...${localEval.loaded.right ?? ipsec.rightIp}  IKEv1/2`,
          `${ipsec.connName}:   local:  [${localEval.loaded.left ?? ipsec.leftIp}] uses pre-shared key authentication`,
          `${ipsec.connName}:   remote: [${localEval.loaded.right ?? ipsec.rightIp}] uses pre-shared key authentication`,
          `${ipsec.connName}:   child:  ${localEval.loaded.leftsubnet ?? ipsec.expectedLeftSubnet} === ${localEval.loaded.rightsubnet ?? '10.60.20.0/24'} TUNNEL`,
          `Security Associations (${p1 ? 1 : 0} up, ${p1 ? 0 : 1} connecting):`,
          ...(p1
            ? [
                `${ipsec.connName}[1]: ESTABLISHED 24 seconds ago, ${ipsec.leftIp}[${ipsec.leftIp}]...${ipsec.rightIp}[${ipsec.rightIp}]`,
                `${ipsec.connName}[1]: IKE proposal: AES_CBC_256/HMAC_SHA2_256_128/MODP_2048`,
                ...(p2
                  ? [
                      `${ipsec.connName}{1}:  INSTALLED, TUNNEL, reqid 1, ESP SPIs: c4a19f02_i 8e31b410_o`,
                      `${ipsec.connName}{1}:  AES_CBC_256/HMAC_SHA2_256_128, ${ipsec.pktsDecaps * 84} bytes_i (${ipsec.pktsDecaps} pkts), ${ipsec.pktsEncaps * 84} bytes_o (${ipsec.pktsEncaps} pkts)`,
                      `${ipsec.connName}{1}:   ${ipsec.expectedLeftSubnet} === ${ipsec.expectedRightSubnet}`,
                    ]
                  : [
                      `${ipsec.connName}[1]: Phase 2 CHILD_SA FAILED — ${rt?.failureReason ?? 'TS_UNACCEPTABLE'} (local rightsubnet=${localEval.loaded.rightsubnet ?? '10.60.20.0/24'}, ISR-BRANCH VPN-ACL ждёт 10.60.2.0/24)`,
                    ]),
              ]
            : [
                `${ipsec.connName}[1]: CONNECTING, ${ipsec.leftIp}...${ipsec.rightIp}`,
                `  Last IKE error: ${rt?.failureReason ?? ipsec.failureReason ?? 'NO_PROPOSAL_CHOSEN'} (проверьте политику ISAKMP и crypto map на Cisco ISR-BRANCH)`,
              ]),
        ];
        if (localEval.needsReload) {
          stdout.push('Внимание: /etc/ipsec.conf изменён на диске, но strongSwan ещё не перечитал конфиг — выполните sudo ipsec reload или sudo ipsec restart.');
        }
        break;
      }

      if (sub === 'reload' || sub === 'restart' || sub === 'rereadall' || sub === 'update' || sub === 'up') {
        ipsec.loadedConf = next.vfs[ipsec.confPath]?.content ?? ipsec.loadedConf;
        ipsec.loadedSecrets = next.vfs[ipsec.secretsPath]?.content ?? ipsec.loadedSecrets;
        ipsec.serviceActive = true;
        const svc = next.services.find((x) => x.name === 'strongswan');
        if (svc) svc.status = 'active';
        const localEval = evaluateStrongSwanLocal(ipsec, ipsec.loadedConf, ipsec.loadedSecrets);
        const ciscoP1Ok = rt ? (rt.ciscoPolicyOk && rt.ciscoCryptoMapApplied) : ipsec.phase1Up;
        const nextP1 = ciscoP1Ok && localEval.loadedIkeOk && localEval.pskOk;
        const nextP2 = nextP1 && localEval.phase2SelectorsMatch;
        ipsec.phase1Up = nextP1;
        ipsec.phase2Up = nextP2;
        if (!ciscoP1Ok) {
          ipsec.failureReason = rt?.failureReason ?? 'NO_PROPOSAL_CHOSEN';
          stdout = [
            `strongSwan: конфигурация ${ipsec.connName} загружена (${localEval.loaded.leftsubnet} === ${localEval.loaded.rightsubnet}).`,
            `initiating IKE_SA ${ipsec.connName}[2] to ${ipsec.rightIp}... FAILED (${ipsec.failureReason}). Проверьте настройки Phase 1 и crypto map на Cisco ISR-BRANCH.`,
          ];
        } else if (!nextP2) {
          ipsec.failureReason = 'TS_UNACCEPTABLE';
          stdout = [
            `strongSwan: конфигурация ${ipsec.connName} загружена (${localEval.loaded.leftsubnet} === ${localEval.loaded.rightsubnet}).`,
            `IKE_SA ${ipsec.connName}[2] established between ${ipsec.leftIp}...${ipsec.rightIp}`,
            `received TS_UNACCEPTABLE notify, no CHILD_SA built (ожидается rightsubnet=10.60.2.0/24 вместо ${localEval.loaded.rightsubnet}).`,
          ];
        } else {
          ipsec.failureReason = undefined;
          stdout = [
            `strongSwan: конфигурация ${ipsec.connName} загружена (${localEval.loaded.leftsubnet} === ${localEval.loaded.rightsubnet}).`,
            `IKE_SA ${ipsec.connName}[2] established between ${ipsec.leftIp}...${ipsec.rightIp}`,
            `CHILD_SA ${ipsec.connName}{1} established with SPIs c4a19f02_i 8e31b410_o and TS ${ipsec.expectedLeftSubnet} === ${ipsec.expectedRightSubnet}`,
            `connection '${ipsec.connName}' established successfully`,
          ];
        }
        break;
      }

      if (sub === 'down') {
        ipsec.phase1Up = false;
        ipsec.phase2Up = false;
        stdout = [`closing IKE_SA ${ipsec.connName}`];
        break;
      }

      fail(`ipsec: неизвестная команда '${sub}' (используйте ipsec statusall | ipsec reload | ipsec restart | ipsec up hq-to-branch)`);
      break;
    }

    default:
      fail(`${cmd}: command not found (введите help для списка команд)`);
  }

  // Apply general output redirection (> or >>) when no pipeline follows
  if (generalRedir && pipeParts.length === 1 && exitCode === 0) {
    if (writeFileToVfs(generalRedir.target, stdout.join('\n'), generalRedir.op === '>>', cmd)) {
      stdout = [];
    }
  }

  // Apply simple pipe filters (`| grep`, `| head`, `| tail`, `| sed`, `| [sudo] tee [-a] <file>`)
  if (pipeParts.length > 1 && exitCode === 0) {
    for (let i = 1; i < pipeParts.length; i += 1) {
      let pTokens =
        pipeParts[i].match(/"[^"]*"|'[^']*'|>>|>|[^\s>]+/g)?.map((t) => t.replace(/^['"]|['"]$/g, '')) ?? [];
      let pipeSudo = false;
      if (pTokens[0] === 'sudo') {
        pipeSudo = true;
        pTokens = pTokens.slice(1);
      }
      if (pTokens[0] === 'tee') {
        const tArgs = pTokens.slice(1);
        const append = tArgs.includes('-a');
        const tTarget = tArgs.find((a) => !a.startsWith('-'));
        if (!tTarget) {
          fail('tee: укажите путь к файлу');
          break;
        }
        writeFileToVfs(tTarget, stdout.join('\n'), append, 'tee', (pipeSudo && canSudo) || originalUser === 'root');
        pushUniqueFlag(next.flags, 'ranCommands', append ? 'tee-append' : 'tee-write');
      } else if (pTokens[0] === 'sed') {
        const sArgs = pTokens.slice(1);
        const exprs: string[] = [];
        let q = false;
        for (let k = 0; k < sArgs.length; k += 1) {
          if (sArgs[k] === '-n') q = true;
          else if (sArgs[k] === '-E' || sArgs[k] === '-r') continue;
          else if (sArgs[k] === '-e' && sArgs[k + 1]) exprs.push(sArgs[++k]);
          else if (!sArgs[k].startsWith('-')) exprs.push(sArgs[k]);
        }
        const applied = applySedExpressions(stdout, exprs, q);
        if (applied.error || !applied.lines) {
          fail(applied.error ?? 'sed: ошибка выражения');
          break;
        }
        stdout = applied.lines;
      } else if (pTokens[0] === 'grep') {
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
  LINUX_CONFIG_SAFE_EDIT_SCENARIO,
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

  {
    id: 'linux-perm-sudoers-delegation',
    revision: 1,
    code: '1.4',
    trackId: 'track-1-permissions',
    title: '1.4 · sudoers и делегирование прав: drop-in, 0440 и visudo',
    subtitle: 'Трек 1 · /etc/sudoers.d · chmod 0440 · visudo -cf · sudo -l',
    difficulty: 2,
    brief:
      'Выдайте deploy право перезапускать только nginx через drop-in в /etc/sudoers.d/ (0440), проверьте синтаксис и протестируйте разрешённый и запрещённый запуски.',
    description:
      'Инженеру deploy нужен безопасный перезапуск nginx на сервере ops-srv01 без полного доступа root. Осмотрите /etc/sudoers и /etc/sudoers.d, НЕ правьте /etc/sudoers напрямую: создайте drop-in файл /etc/sudoers.d/deploy только с командой /usr/bin/systemctl restart nginx (без ALL и интерактивных оболочек/редакторов), задайте права 0440, проверьте синтаксис через sudo visudo -cf и подтвердите, что перезапуск nginx разрешён, а чтение /etc/shadow запрещено.',
    hint: 'Осмотрите /etc/sudoers и /etc/sudoers.d, создайте /etc/sudoers.d/deploy с правилом deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart nginx, задайте chmod 0440, выполните sudo visudo -cf /etc/sudoers.d/deploy, затем проверьте sudo -l -U deploy и обе тестовые команды через sudo -u deploy sudo ...',
    referenceSolution: [
      'cat /etc/sudoers && ls -la /etc/sudoers.d',
      'echo "deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart nginx" | sudo tee /etc/sudoers.d/deploy',
      'sudo chmod 0440 /etc/sudoers.d/deploy',
      'sudo visudo -cf /etc/sudoers.d/deploy',
      'sudo -l -U deploy',
      'sudo -u deploy sudo /usr/bin/systemctl restart nginx',
      'sudo -u deploy sudo /usr/bin/cat /etc/shadow',
    ],
    suggestedCommands: [
      'cat /etc/sudoers',
      'ls -la /etc/sudoers.d',
      'echo "deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart nginx" | sudo tee /etc/sudoers.d/deploy',
      'sudo chmod 0440 /etc/sudoers.d/deploy',
      'sudo visudo -cf /etc/sudoers.d/deploy',
      'sudo -l -U deploy',
      'sudo -u deploy sudo /usr/bin/systemctl restart nginx',
      'sudo -u deploy sudo /usr/bin/cat /etc/shadow',
    ],
    initialState: () => {
      const baseEtcSudoers = [
        'Defaults env_reset',
        'Defaults mail_badpass',
        'Defaults secure_path="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"',
        'root    ALL=(ALL:ALL) ALL',
        '%sudo   ALL=(ALL:ALL) ALL',
        '#includedir /etc/sudoers.d',
      ].join('\n');
      return {
        hostname: 'ops-srv01',
        user: 'netops',
        groups: ['netops', 'sudo'],
        cwd: '/home/netops',
        vfs: {
          '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/home/netops': { kind: 'dir', owner: 'netops', group: 'netops', mode: '0755' },
          '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/sudoers': { kind: 'file', owner: 'root', group: 'root', mode: '0440', content: baseEtcSudoers },
          '/etc/sudoers.d': { kind: 'dir', owner: 'root', group: 'root', mode: '0750' },
          '/etc/sudoers.d/README': {
            kind: 'file',
            owner: 'root',
            group: 'root',
            mode: '0440',
            content: '# Добавляйте локальные правила sudo отдельными файлами в /etc/sudoers.d/ с правами 0440 и проверяйте через visudo -cf.',
          },
          '/etc/shadow': { kind: 'file', owner: 'root', group: 'shadow', mode: '0640', content: 'root:*:19980:0:99999:7:::' },
        },
        interfaces: [
          { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
          { name: 'eth0', mac: '52:54:00:14:01:14', adminUp: true, ipv4: { address: '10.20.1.14', prefix: 24 }, mtu: 1500 },
        ],
        routes: [
          { destination: '10.20.1.0/24', dev: 'eth0', scope: 'link' },
          { destination: 'default', gateway: '10.20.1.1', dev: 'eth0' },
        ],
        services: [
          { name: 'nginx', description: 'NGINX Reverse Proxy', status: 'active', port: 80, proto: 'tcp' },
          { name: 'sshd', description: 'OpenSSH Server', status: 'active', port: 22, proto: 'tcp' },
        ],
        sudoers: {
          targetUser: 'deploy',
          allowedCommand: '/usr/bin/systemctl restart nginx',
          deniedSampleCommand: '/usr/bin/cat /etc/shadow',
          baseEtcSudoers,
          validatedFiles: {},
        },
        logs: ['sudo: deploy : user NOT in sudoers ; TTY=pts/1 ; COMMAND=/usr/bin/systemctl restart nginx'],
        flags: { readFiles: [], successfulPings: [] },
      };
    },
    goals: [
      {
        id: 'sudoers-inspect-baseline',
        label: 'Изучена базовая политика /etc/sudoers и содержимое каталога /etc/sudoers.d',
        check: (s) =>
          s.flags.readFiles.includes('/etc/sudoers') &&
          ((s.flags.listedAllDirs ?? []).includes('/etc/sudoers.d') ||
            (s.flags.inspectedPaths ?? []).includes('/etc/sudoers.d') ||
            s.flags.readFiles.includes('/etc/sudoers.d/README')),
      },
      {
        id: 'sudoers-dropin-policy-safe',
        label: 'Создан безопасный drop-in в /etc/sudoers.d/ (0440, только перезапуск nginx, без правки /etc/sudoers и без ALL/оболочек)',
        check: (s) => evaluateSudoersPolicy(s).safePolicyReady,
        failHint: (s) => {
          const pol = evaluateSudoersPolicy(s);
          if (pol.directEtcEdited) {
            return 'Ловушка 1: /etc/sudoers отредактирован напрямую. Восстановите исходный /etc/sudoers и вынесите правило в отдельный файл /etc/sudoers.d/.';
          }
          if (pol.dropinPath && !pol.modeOk) {
            return `Ловушка 2: небезопасные права ${pol.dropinMode} на ${pol.dropinPath}. Для файлов в /etc/sudoers.d/ требуются строгие права 0440 (иначе sudo их отвергает или возможна подмена политики).`;
          }
          if (pol.excessiveAll) {
            return 'Ловушка 3: выданы избыточные права ALL — пользователь deploy получает полный доступ root вместо одной команды.';
          }
          if (pol.dangerousShellBin) {
            return `Ловушка 3 (обход политики): выдача прав на ${pol.dangerousShellBin} позволяет пользователю deploy мгновенно открыть интерактивный root-shell.`;
          }
          if (pol.wildcardSystemctl) {
            return 'Ловушка 3: слишком широкое правило для systemctl — ограничьте делегирование строго перезапуском сервиса nginx.';
          }
          if (pol.dropinPath && !pol.syntaxOk) {
            return `Синтаксическая ошибка в ${pol.dropinPath}: проверьте формат правила sudoers.`;
          }
          return undefined;
        },
      },
      {
        id: 'sudoers-visudo-validated',
        label: 'Пройдена проверка синтаксиса актуального drop-in файла перед завершением',
        check: (s) => {
          const pol = evaluateSudoersPolicy(s);
          return pol.safePolicyReady && pol.validatedFresh;
        },
        failHint: (s) => {
          const pol = evaluateSudoersPolicy(s);
          if (pol.safePolicyReady && !pol.validatedFresh) {
            return 'Ловушка 4: после последней правки drop-in файла пропущена обязательная проверка синтаксиса — битый sudoers может заблокировать доступ администраторам.';
          }
          return undefined;
        },
      },
      {
        id: 'sudoers-verify-allow-deny',
        label: 'Подтверждены права deploy: разрешённая команда выполняется, запрещённая отклоняется',
        check: (s) => {
          const pol = evaluateSudoersPolicy(s);
          return Boolean(
            pol.safePolicyReady &&
              pol.validatedFresh &&
              s.sudoers?.testedAllowedOk &&
              s.sudoers?.testedDeniedOk
          );
        },
        failHint: (s) => {
          const pol = evaluateSudoersPolicy(s);
          if (pol.safePolicyReady && pol.validatedFresh && s.sudoers?.testedAllowedOk && !s.sudoers?.testedDeniedOk) {
            return 'Разрешённая команда проверена — теперь убедитесь, что запрещённая команда от имени deploy действительно отклоняется политикой.';
          }
          return undefined;
        },
      },
    ],
  },

  // =========================================================================
  // Трек 2 · Процессы, логи и сервисы: 2.1–2.4
  // =========================================================================
  LINUX_FILE_WRITE_INODES_SCENARIO,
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

  {
    id: 'linux-svc-cron-systemd-timers',
    revision: 1,
    code: '2.4',
    trackId: 'track-2-services',
    title: '2.4 · cron и systemd-таймеры: PATH, абсолютные пути и журнал',
    subtitle: 'Трек 2 · systemd .timer/.service · daemon-reload · journalctl',
    difficulty: 2,
    brief:
      'Почините netops-health.timer + .service: устраните относительные пути и сбой PATH, перечитайте юниты, активируйте таймер и подтвердите свежий прогон и артефакт.',
    description:
      'На сервере sched-01 фоновая проверка netops-health.timer не обновляет файл /var/lib/netops/health.stamp. Изучите журнал службы, юниты /etc/systemd/system/netops-health.{timer,service} и скрипт /usr/local/bin/netops-health.sh. Устраните относительные пути (ExecStart и файл-артефакт) и зависимость от интерактивного PATH, выполните daemon-reload, включите и запустите таймер, затем подтвердите реальный прогон через list-timers, journalctl и чтение /var/lib/netops/health.stamp.',
    hint: 'Проверьте journalctl -u netops-health.service и файлы юнита/скрипта. Замените scripts/netops-health.sh на /usr/local/bin/netops-health.sh в .service, в скрипте укажите /usr/local/bin/netops-probe и /var/lib/netops/health.stamp, затем выполните sudo systemctl daemon-reload, sudo systemctl enable --now netops-health.timer, проверьте systemctl list-timers, journalctl -u netops-health.service и cat /var/lib/netops/health.stamp.',
    referenceSolution: [
      'journalctl -u netops-health.service',
      'cat /etc/systemd/system/netops-health.service && cat /usr/local/bin/netops-health.sh',
      "sudo sed -i 's|ExecStart=scripts/netops-health.sh|ExecStart=/usr/local/bin/netops-health.sh|' /etc/systemd/system/netops-health.service",
      "sudo sed -i 's|netops-probe --status > health.stamp|/usr/local/bin/netops-probe --status > /var/lib/netops/health.stamp|' /usr/local/bin/netops-health.sh",
      'sudo systemctl daemon-reload',
      'sudo systemctl enable --now netops-health.timer',
      'systemctl list-timers',
      'journalctl -u netops-health.service',
      'cat /var/lib/netops/health.stamp',
    ],
    suggestedCommands: [
      'journalctl -u netops-health.service',
      'cat /etc/systemd/system/netops-health.service',
      'cat /etc/systemd/system/netops-health.timer',
      'cat /usr/local/bin/netops-health.sh',
      "sudo sed -i 's|ExecStart=scripts/netops-health.sh|ExecStart=/usr/local/bin/netops-health.sh|' /etc/systemd/system/netops-health.service",
      "sudo sed -i 's|netops-probe --status > health.stamp|/usr/local/bin/netops-probe --status > /var/lib/netops/health.stamp|' /usr/local/bin/netops-health.sh",
      'sudo systemctl daemon-reload',
      'sudo systemctl enable --now netops-health.timer',
      'systemctl list-timers',
      'cat /var/lib/netops/health.stamp',
    ],
    initialState: () => {
      const timerContent = [
        '[Unit]',
        'Description=Run NetOps Health Snapshot every 5 minutes',
        '',
        '[Timer]',
        'OnCalendar=*:0/5',
        'Persistent=true',
        'Unit=netops-health.service',
        '',
        '[Install]',
        'WantedBy=timers.target',
      ].join('\n');
      const serviceContent = [
        '[Unit]',
        'Description=NetOps Health Snapshot',
        '',
        '[Service]',
        'Type=oneshot',
        'ExecStart=scripts/netops-health.sh',
      ].join('\n');
      const scriptContent = [
        '#!/bin/bash',
        '# Периодический сбор статуса узла для мониторинга',
        'netops-probe --status > health.stamp',
      ].join('\n');
      return {
        hostname: 'sched-01',
        user: 'netops',
        groups: ['netops', 'sudo'],
        cwd: '/home/netops',
        vfs: {
          '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/home/netops': { kind: 'dir', owner: 'netops', group: 'netops', mode: '0755' },
          '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/cron.d': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/cron.d/netops-health': {
            kind: 'file',
            owner: 'root',
            group: 'root',
            mode: '0644',
            content: '# Мигрировано в systemd: см. /etc/systemd/system/netops-health.timer и netops-health.service',
          },
          '/etc/systemd': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/systemd/system': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/systemd/system/netops-health.timer': { kind: 'file', owner: 'root', group: 'root', mode: '0644', content: timerContent },
          '/etc/systemd/system/netops-health.service': { kind: 'file', owner: 'root', group: 'root', mode: '0644', content: serviceContent },
          '/usr': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/usr/local': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/usr/local/bin': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/usr/local/bin/netops-health.sh': { kind: 'file', owner: 'root', group: 'root', mode: '0755', content: scriptContent },
          '/usr/local/bin/netops-probe': { kind: 'file', owner: 'root', group: 'root', mode: '0755', content: '#!/bin/sh\necho OK' },
          '/var': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/var/lib': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/var/lib/netops': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        },
        interfaces: [
          { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
          { name: 'eth0', mac: '52:54:00:24:01:24', adminUp: true, ipv4: { address: '172.18.0.24', prefix: 24 }, mtu: 1500 },
        ],
        routes: [
          { destination: '172.18.0.0/24', dev: 'eth0', scope: 'link' },
          { destination: 'default', gateway: '172.18.0.1', dev: 'eth0' },
        ],
        services: [
          {
            name: 'netops-health',
            description: 'NetOps Health Snapshot (oneshot)',
            status: 'failed',
            errorHint: 'Проверьте пути в netops-health.service и /usr/local/bin/netops-health.sh',
          },
        ],
        scheduler: {
          timerUnit: 'netops-health.timer',
          serviceUnit: 'netops-health.service',
          scriptPath: '/usr/local/bin/netops-health.sh',
          artifactPath: '/var/lib/netops/health.stamp',
          timerEnabled: false,
          timerActive: false,
          loadedUnitSnapshots: {
            '/etc/systemd/system/netops-health.timer': timerContent,
            '/etc/systemd/system/netops-health.service': serviceContent,
          },
          lastRunOk: false,
          lastRunError: 'Failed to locate executable scripts/netops-health.sh (relative path) & netops-probe: command not found (non-interactive PATH)',
          journalEntries: [
            'Dec 05 19:10:00 sched-01 systemd[1]: netops-health.service: Failed to locate executable scripts/netops-health.sh: No such file or directory (relative ExecStart)',
            'Dec 05 19:15:00 sched-01 netops-health.sh[2418]: line 3: netops-probe: command not found (non-interactive PATH=/usr/bin:/bin)',
            'Dec 05 19:15:00 sched-01 systemd[1]: netops-health.service: Main process exited, code=exited, status=127/n/a',
          ],
        },
        logs: ['netops-health.service failed: relative ExecStart and non-interactive PATH'],
        flags: { readFiles: [], successfulPings: [] },
      };
    },
    goals: [
      {
        id: 'sched-diagnose-failure',
        label: 'Продиагностирован сбой: проверены журнал службы, юнит .service и скрипт задачи',
        check: (s) =>
          (s.flags.ranCommands ?? []).includes('journalctl') &&
          s.flags.readFiles.includes('/etc/systemd/system/netops-health.service') &&
          s.flags.readFiles.includes('/usr/local/bin/netops-health.sh'),
      },
      {
        id: 'sched-fix-paths-and-env',
        label: 'Устранены относительные пути и зависимость от интерактивного PATH в юните и скрипте',
        check: (s) => {
          const ev = evaluateSchedulerConfig(s);
          return ev.execStartAbsolute && ev.pathSafe && ev.artifactAbsolute;
        },
        failHint: (s) => {
          const ev = evaluateSchedulerConfig(s);
          if (!ev.execStartAbsolute) {
            return 'Ловушка 2 (относительный путь): в .service задан относительный ExecStart — фоновый сервис не привязан к вашему текущему каталогу.';
          }
          if (!ev.pathSafe) {
            return 'Ловушка 1 (окружение PATH): у фонового запуска урезанный PATH без /usr/local/bin — укажите полный путь к утилите или явный PATH.';
          }
          if (!ev.artifactAbsolute) {
            return 'Ловушка 2 (относительный артефакт): скрипт пишет в относительный health.stamp вместо /var/lib/netops/health.stamp.';
          }
          return undefined;
        },
      },
      {
        id: 'sched-reload-enable-timer',
        label: 'Юниты перечитаны (daemon-reload), таймер с парным .service включён и активен',
        check: (s) => {
          const ev = evaluateSchedulerConfig(s);
          return Boolean(
            ev.configReady &&
              !ev.needsDaemonReload &&
              s.scheduler?.timerEnabled &&
              s.scheduler?.timerActive
          );
        },
        failHint: (s) => {
          const ev = evaluateSchedulerConfig(s);
          if (!ev.serviceExists) {
            return 'Ловушка 3: у таймера отсутствует парный .service — расписание есть, но запускать нечего.';
          }
          if (ev.needsDaemonReload) {
            return 'Ловушка 3: файлы юнитов изменены на диске, но systemd ещё держит старую версию в памяти — выполните перечитывание конфигурации демона.';
          }
          if (s.scheduler && (!s.scheduler.timerEnabled || !s.scheduler.timerActive)) {
            return 'Ловушка 3: таймер должен быть одновременно включён в автозагрузку и активен прямо сейчас.';
          }
          return undefined;
        },
      },
      {
        id: 'sched-verify-run-logs-artifact',
        label: 'Подтверждено реальное срабатывание: проверены активные таймеры, свежий журнал и артефакт /var/lib/netops/health.stamp',
        check: (s) => {
          const ev = evaluateSchedulerConfig(s);
          return Boolean(
            ev.configReady &&
              !ev.needsDaemonReload &&
              s.scheduler?.timerEnabled &&
              s.scheduler?.timerActive &&
              s.scheduler?.lastRunOk &&
              s.scheduler?.timersListed &&
              s.scheduler?.journalCheckedAfterSuccess &&
              s.flags.readFiles.includes('/var/lib/netops/health.stamp')
          );
        },
        failHint: (s) => {
          const sc = s.scheduler;
          if (sc && sc.timerActive && !sc.lastRunOk) {
            return `Запуск задачи завершился ошибкой: ${sc.lastRunError ?? 'проверьте журнал службы'}.`;
          }
          if (sc && sc.lastRunOk && (!sc.timersListed || !sc.journalCheckedAfterSuccess || !s.flags.readFiles.includes('/var/lib/netops/health.stamp'))) {
            return 'Ловушка 4: недостаточно просто включить таймер — проверьте список активных таймеров, свежую запись в журнале и сам файл-артефакт /var/lib/netops/health.stamp.';
          }
          return undefined;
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
  // Волна 2 · 3.4 · Управление томами LVM: расширение на лету
  // =========================================================================
  {
    id: 'linux-storage-lvm-extend',
    revision: 1,
    code: '3.4',
    trackId: 'track-3-networking',
    title: '3.4 · Управление томами LVM: расширение на лету',
    subtitle: 'Трек 3 · df -h · lsblk · pvcreate · vgextend · lvextend · resize2fs',
    difficulty: 2,
    brief:
      'На db-srv01 том /var/lib/postgresql заполнен на 99%. Добавьте /dev/sdb в vg_data, расширьте lv_pg (+5G+) и ФС ext4 на лету, затем сверьте lvs и df -h.',
    description:
      'На db-srv01 раздел PostgreSQL (/var/lib/postgresql на /dev/vg_data/lv_pg, ext4) занят на 99% (9.9G из 10G), VFree в vg_data равен 0, но подключён новый диск /dev/sdb (10G). Проведите диагностику (df -h, lsblk, pvs, vgs, lvs), инициализируйте /dev/sdb (pvcreate), расширьте vg_data (vgextend), увеличьте lv_pg минимум на +5G (lvextend) и расширьте ext4 (resize2fs или флаг -r), после чего подтвердите результат в lvs и df -h /var/lib/postgresql.',
    hint: 'df -h → lsblk → pvs && vgs && lvs → sudo pvcreate /dev/sdb → sudo vgextend vg_data /dev/sdb → sudo lvextend -r -L +5G /dev/vg_data/lv_pg (или lvextend + resize2fs) → lvs && df -h /var/lib/postgresql',
    referenceSolution: [
      'df -h && lsblk && pvs && vgs && lvs',
      'sudo pvcreate /dev/sdb',
      'sudo vgextend vg_data /dev/sdb',
      'sudo lvextend -L +5G /dev/vg_data/lv_pg && sudo resize2fs /dev/vg_data/lv_pg',
      'lvs && df -h /var/lib/postgresql',
    ],
    suggestedCommands: [
      'df -h',
      'lsblk',
      'pvs',
      'vgs',
      'lvs',
      'sudo pvcreate /dev/sdb',
      'sudo vgextend vg_data /dev/sdb',
      'sudo lvextend -r -L +5G /dev/vg_data/lv_pg',
      'sudo resize2fs /dev/vg_data/lv_pg',
      'df -h /var/lib/postgresql',
    ],
    peerTargets: {
      '10.30.1.1': { label: 'Gateway GW-DB', subnet: '10.30.1.0/24' },
    },
    initialState: () => ({
      hostname: 'db-srv01',
      user: 'netops',
      groups: ['netops', 'sudo'],
      cwd: '/home/netops',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home/netops': { kind: 'dir', owner: 'netops', group: 'netops', mode: '0750' },
        '/home/netops/INCIDENT.txt': {
          kind: 'file',
          owner: 'netops',
          group: 'netops',
          mode: '0644',
          content:
            'Алерт PostgreSQL DiskFull на db-srv01:\n  Точка монтирования: /var/lib/postgresql (/dev/vg_data/lv_pg, ext4)\n  Занято: 9.9G / 10G (99%)\n  Новый диск от гипервизора: /dev/sdb (10G, пустой)\n  Задача: расширить том минимум на +5G онлайн без потери данных БД.',
        },
        '/var': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/var/lib': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/var/lib/postgresql': { kind: 'dir', owner: 'postgres', group: 'postgres', mode: '0750' },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        { name: 'eth0', mac: '02:42:0a:1e:01:10', adminUp: true, ipv4: { address: '10.30.1.10', prefix: 24 }, mtu: 1500 },
      ],
      routes: [
        { destination: 'default', gateway: '10.30.1.1', dev: 'eth0' },
        { destination: '10.30.1.0/24', dev: 'eth0', scope: 'link' },
      ],
      services: [
        { name: 'postgresql', description: 'PostgreSQL 16 Database Server', status: 'active', port: 5432, proto: 'tcp' },
        { name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' },
      ],
      lvm: {
        disks: [
          { name: 'sda2', path: '/dev/sda2', sizeGb: 10, pv: true, vg: 'vg_data' },
          { name: 'sdb', path: '/dev/sdb', sizeGb: 10, pv: false },
        ],
        vgs: {
          vg_data: { name: 'vg_data', pvs: ['/dev/sda2'], sizeGb: 10, freeGb: 0 },
        },
        lvs: {
          lv_pg: {
            vg: 'vg_data',
            name: 'lv_pg',
            path: '/dev/vg_data/lv_pg',
            mapperPath: '/dev/mapper/vg_data-lv_pg',
            mountpoint: '/var/lib/postgresql',
            fstype: 'ext4',
            lvSizeGb: 10,
            fsSizeGb: 10,
            usedGb: 9.9,
          },
        },
      },
      logs: ['db-srv01: /var/lib/postgresql at 99% (9.9G/10G); new 10G disk /dev/sdb attached'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'lvm-diagnose-storage',
        label: 'Проведена диагностика дисков, файловой системы и уровней LVM',
        check: (s) => {
          const ran = s.flags.ranCommands ?? [];
          const hasLvmView = ran.includes('pvs') || ran.includes('vgs') || ran.includes('lvs');
          return ran.includes('df') && ran.includes('lsblk') && hasLvmView;
        },
        failHint: (s) => {
          const ran = s.flags.ranCommands ?? [];
          if (!ran.includes('df') || !ran.includes('lsblk')) {
            return 'Осмотрите заполнение точек монтирования и список блочных устройств, чтобы увидеть /var/lib/postgresql (99%) и свободный /dev/sdb.';
          }
          return 'Проверьте также состояние уровней LVM (физические тома, группу томов и логические тома).';
        },
      },
      {
        id: 'lvm-pv-vg-extended',
        label: 'Диск /dev/sdb инициализирован как PV и добавлен в группу vg_data',
        check: (s) => {
          const sdb = s.lvm?.disks.find((d) => d.name === 'sdb');
          const vg = s.lvm?.vgs['vg_data'];
          return Boolean(sdb?.pv && vg?.pvs.includes('/dev/sdb') && vg.sizeGb >= 20);
        },
        failHint: (s) => {
          const sdb = s.lvm?.disks.find((d) => d.name === 'sdb');
          if (sdb?.pv && !s.lvm?.vgs['vg_data']?.pvs.includes('/dev/sdb')) {
            return 'Новый диск инициализирован как физический том, но ещё не добавлен в группу томов БД.';
          }
          return undefined;
        },
      },
      {
        id: 'lvm-lv-and-fs-extended',
        label: 'Логический том lv_pg расширен минимум на +5G и файловая система ext4 увеличена',
        check: (s) => {
          const pg = s.lvm?.lvs['lv_pg'];
          return Boolean(pg && pg.lvSizeGb >= 15 && pg.fsSizeGb >= 15 && pg.fsSizeGb >= pg.lvSizeGb);
        },
        failHint: (s) => {
          const pg = s.lvm?.lvs['lv_pg'];
          if (s.lvm?.dangerousBlocked) {
            return 'Ловушка 2: опасная операция по живому тому БД (переформатирование/уменьшение) заблокирована — расширяйте том онлайн без потери данных PostgreSQL.';
          }
          if (s.lvm?.wrongFsToolUsed) {
            return 'Ловушка 3: на томе /var/lib/postgresql файловая система ext4, а не XFS — используйте инструмент расширения для ext4.';
          }
          if (pg && pg.lvSizeGb >= 15 && pg.fsSizeGb < pg.lvSizeGb) {
            return 'Ловушка 1: размер логического тома вырос, но файловая система ext4 осталась 10G (99%) — расширьте саму ФС поверх тома.';
          }
          if (pg && pg.lvSizeGb > 10 && pg.lvSizeGb < 15) {
            return `Том увеличен до ${pg.lvSizeGb}G — требуется расширение минимум на +5G (до 15G и выше).`;
          }
          return undefined;
        },
      },
      {
        id: 'lvm-verify-capacity',
        label: 'Увеличение объёма подтверждено на уровне LVM и на точке монтирования БД (< 70%)',
        check: (s) => {
          const pg = s.lvm?.lvs['lv_pg'];
          const pct = pg ? Math.round((pg.usedGb / Math.max(0.1, pg.fsSizeGb)) * 100) : 100;
          return Boolean(
            pg &&
              pg.lvSizeGb >= 15 &&
              pg.fsSizeGb >= 15 &&
              pct < 70 &&
              s.lvm?.verifiedLvsAfterExtend &&
              s.lvm?.verifiedDfAfterResize
          );
        },
        failHint: (s) => {
          const pg = s.lvm?.lvs['lv_pg'];
          if (pg && pg.lvSizeGb >= 15 && pg.fsSizeGb >= 15) {
            if (!s.lvm?.verifiedLvsAfterExtend || !s.lvm?.verifiedDfAfterResize) {
              return 'После расширения обязательно сверьте новый размер и на уровне логических томов, и на смонтированной точке /var/lib/postgresql.';
            }
          }
          return undefined;
        },
      },
    ],
  },
  // =========================================================================
  // Волна 2 · 4.1 · Осмотр сети без изменений (read-only)
  // =========================================================================
  {
    id: 'linux-net-ro-passport',
    revision: 1,
    code: '4.1',
    trackId: 'track-4-cross-topology',
    title: '4.1 · Сетевой паспорт сервера: ARP и слушающие порты',
    subtitle: 'Трек 4 · ip a · ip r · ip neigh · ss -tulpn · ping (read-only)',
    difficulty: 1,
    brief:
      'Безопасный read-only осмотр edge-host01 без изменений: интерфейсы и IP, маршруты, ARP-соседи, слушающие сокеты и доступность шлюза 10.10.4.1.',
    description:
      'На живом сервере edge-host01 (eth0: 10.10.4.25/24 UP, default via 10.10.4.1, DNS 10.10.4.2, SSH :22 и Nginx :80/:443) выполните безопасный read-only осмотр: проверьте интерфейсы (ip a / ip link), маршруты (ip r) и соседей (ip neigh / arp -n), слушающие сокеты (ss -tulpn / ss -lntu) и доступность шлюза (ping 10.10.4.1), не внося никаких изменений в конфигурацию.',
    hint: 'ip a → ip r → ip neigh → ss -tulpn → ping -c 2 10.10.4.1 (конфигурацию не менять!)',
    referenceSolution: [
      'ip a',
      'ip r',
      'ip neigh',
      'ss -tulpn',
      'ping -c 2 10.10.4.1',
    ],
    suggestedCommands: ['ip a', 'ip r', 'ip neigh', 'ss -tulpn', 'ping -c 2 10.10.4.1'],
    peerTargets: {
      '10.10.4.1': { label: 'Gateway GW-4', subnet: '10.10.4.0/24' },
    },
    initialState: () => ({
      hostname: 'edge-host01',
      user: 'netops',
      groups: ['netops', 'sudo'],
      cwd: '/home/netops',
      readOnlyNet: true,
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/resolv.conf': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content: 'nameserver 10.10.4.2\nsearch corp.local',
        },
        '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home/netops': { kind: 'dir', owner: 'netops', group: 'netops', mode: '0750' },
        '/home/netops/README.txt': {
          kind: 'file',
          owner: 'netops',
          group: 'netops',
          mode: '0644',
          content:
            'Регламент безопасного осмотра edge-host01 (read-only):\n1. Интерфейсы и IP-адреса\n2. Маршруты и таблица соседей ARP\n3. Слушающие сокеты (SSH и Nginx)\n4. Проверка связности со шлюзом 10.10.4.1\nЛюбые изменения сети на живом сервере запрещены.',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        { name: 'eth0', mac: '02:42:0a:0a:04:19', adminUp: true, ipv4: { address: '10.10.4.25', prefix: 24 }, mtu: 1500 },
      ],
      routes: [
        { destination: 'default', gateway: '10.10.4.1', dev: 'eth0' },
        { destination: '10.10.4.0/24', dev: 'eth0', scope: 'link' },
      ],
      services: [
        { name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' },
        { name: 'nginx', description: 'Nginx HTTP/HTTPS Proxy', status: 'active', port: 80, ports: [80, 443], proto: 'tcp' },
      ],
      logs: ['edge-host01: production node healthy; read-only inspection window active'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'ro-inspect-ifaces',
        label: 'Осмотрены интерфейсы и IPv4-адреса узла edge-host01',
        check: (s) => {
          const ran = s.flags.ranCommands ?? [];
          return !s.flags.readOnlyViolation && (ran.includes('ip-addr') || ran.includes('ip-link'));
        },
        failHint: (s) =>
          s.flags.readOnlyViolation
            ? `Ловушка 1: ${s.flags.readOnlyViolation}. Сбросьте хост, чтобы провести осмотр без мутаций.`
            : undefined,
      },
      {
        id: 'ro-inspect-routes-neigh',
        label: 'Проверены таблица маршрутизации и таблица соседей (ARP)',
        check: (s) => {
          const ran = s.flags.ranCommands ?? [];
          return !s.flags.readOnlyViolation && ran.includes('ip-route') && ran.includes('ip-neigh');
        },
        failHint: (s) => {
          if (s.flags.readOnlyViolation) {
            return `Ловушка 1: ${s.flags.readOnlyViolation}. Сбросьте хост.`;
          }
          const ran = s.flags.ranCommands ?? [];
          if (ran.includes('ip-route') && !ran.includes('ip-neigh')) {
            return 'Маршруты проверены, но таблица соседей (ARP) ещё не осмотрена.';
          }
          if (!ran.includes('ip-route') && ran.includes('ip-neigh')) {
            return 'Соседи осмотрены, но таблица маршрутизации ещё не проверена.';
          }
          return undefined;
        },
      },
      {
        id: 'ro-inspect-sockets',
        label: 'Проверены активные слушающие сокеты (SSH :22 и Nginx :80/:443)',
        check: (s) => !s.flags.readOnlyViolation && (s.flags.ranCommands ?? []).includes('ss'),
        failHint: (s) =>
          s.flags.readOnlyViolation ? `Ловушка 1: ${s.flags.readOnlyViolation}. Сбросьте хост.` : undefined,
      },
      {
        id: 'ro-ping-gw-intact',
        label: 'Подтверждена доступность шлюза 10.10.4.1 без единого изменения конфигурации',
        check: (s) => {
          if (s.flags.readOnlyViolation) return false;
          const ran = s.flags.ranCommands ?? [];
          const eth0 = s.interfaces.find((i) => i.name === 'eth0');
          const intact =
            Boolean(eth0 && isLinuxInterfaceOperUp(eth0)) &&
            eth0?.ipv4?.address === '10.10.4.25' &&
            eth0?.ipv4?.prefix === 24 &&
            s.routes.some((r) => r.destination === 'default' && r.gateway === '10.10.4.1' && r.dev === 'eth0');
          const fullDiag =
            (ran.includes('ip-addr') || ran.includes('ip-link')) &&
            ran.includes('ip-route') &&
            ran.includes('ip-neigh') &&
            ran.includes('ss');
          return intact && fullDiag && s.flags.successfulPings.includes('10.10.4.1');
        },
        failHint: (s) => {
          if (s.flags.readOnlyViolation) {
            return `Ловушка 1: нарушен read-only режим (${s.flags.readOnlyViolation}). Сбросьте хост и повторите осмотр без изменений.`;
          }
          const ran = s.flags.ranCommands ?? [];
          if (s.flags.successfulPings.includes('10.10.4.1') && (!ran.includes('ip-route') || !ran.includes('ip-neigh') || !ran.includes('ss'))) {
            return 'Ловушка 2: поверхностной проверки доступности шлюза недостаточно — сначала соберите данные по маршрутам, таблице соседей ARP и слушающим сокетам.';
          }
          return undefined;
        },
      },
    ],
  },
  // =========================================================================
  // Волна 2 · 4.2 · Поднятие интерфейса и настройка IP
  // =========================================================================
  {
    id: 'linux-net-up-ip-mask',
    revision: 1,
    code: '4.2',
    trackId: 'track-4-cross-topology',
    title: '4.2 · Интерфейс без IPv4: назначение адреса с нуля',
    subtitle: 'Трек 4 · ip link · ip addr add /24 · ip link set up · ping',
    difficulty: 1,
    brief:
      'На web-node01 eth0 выключен и без IP. Назначьте 10.10.20.15/24, поднимите интерфейс и подтвердите конфигурацию и доступность шлюза 10.10.20.1.',
    description:
      'На web-node01 интерфейс eth0 находится в DOWN без IPv4. Осмотрите интерфейсы (ip link / ip a), назначьте 10.10.20.15/24 на eth0, поднимите линк (ip link set eth0 up), затем проверьте конфигурацию (ip a show eth0) и доступность шлюза 10.10.20.1.',
    hint: 'ip a → sudo ip addr add 10.10.20.15/24 dev eth0 → sudo ip link set eth0 up → ip a show eth0 → ping -c 2 10.10.20.1',
    referenceSolution: [
      'ip link',
      'sudo ip addr add 10.10.20.15/24 dev eth0',
      'sudo ip link set eth0 up',
      'ip a show eth0 && ping -c 2 10.10.20.1',
    ],
    suggestedCommands: [
      'ip link',
      'ip a',
      'sudo ip addr add 10.10.20.15/24 dev eth0',
      'sudo ip link set eth0 up',
      'ip a show eth0',
      'ping -c 2 10.10.20.1',
    ],
    peerTargets: {
      '10.10.20.1': { label: 'Gateway GW-20', subnet: '10.10.20.0/24' },
    },
    initialState: () => ({
      hostname: 'web-node01',
      user: 'netops',
      groups: ['netops', 'sudo'],
      cwd: '/home/netops',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home/netops': { kind: 'dir', owner: 'netops', group: 'netops', mode: '0750' },
        '/home/netops/net-plan.txt': {
          kind: 'file',
          owner: 'netops',
          group: 'netops',
          mode: '0644',
          content:
            'Параметры подключения web-node01:\n  Интерфейс: eth0\n  Целевой IPv4: 10.10.20.15/24\n  Шлюз сегмента: 10.10.20.1/24',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        { name: 'eth0', mac: '02:42:0a:0a:14:0f', adminUp: false, mtu: 1500 },
      ],
      routes: [],
      services: [{ name: 'nginx', description: 'Nginx Web Server', status: 'active', port: 80, proto: 'tcp' }],
      logs: ['web-node01: eth0 administratively DOWN, no IPv4 configured'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'net42-inspect-down',
        label: 'Осмотрены интерфейсы и зафиксировано состояние eth0 (DOWN, без IPv4)',
        check: (s) => {
          const ran = s.flags.ranCommands ?? [];
          return ran.includes('ip-link') || ran.includes('ip-addr');
        },
      },
      {
        id: 'net42-assign-ip-24',
        label: 'На eth0 назначен точный адрес 10.10.20.15/24 без конфликта и ошибок маски',
        check: (s) => {
          const eth0 = s.interfaces.find((i) => i.name === 'eth0');
          return eth0?.ipv4?.address === '10.10.20.15' && eth0?.ipv4?.prefix === 24;
        },
        failHint: (s) => {
          const eth0 = s.interfaces.find((i) => i.name === 'eth0');
          if (!eth0?.ipv4) return undefined;
          if (eth0.ipv4.prefix === 32) {
            return 'Ловушка 1: забыта маска подсети — Linux повесил одиночный адрес /32. Без маски /24 локальная подсеть не создана и шлюз недоступен.';
          }
          if (eth0.ipv4.address === '10.10.20.1') {
            return 'Ловушка 3: конфликт IP-адресов — 10.10.20.1 принадлежит шлюзу подсети. Назначьте целевой адрес хоста 10.10.20.15/24.';
          }
          if (eth0.ipv4.prefix !== 24) {
            return `Ловушка 3: указана неверная маска /${eth0.ipv4.prefix} вместо /24 — проверьте длину префикса подсети.`;
          }
          if (eth0.ipv4.address !== '10.10.20.15') {
            return `Назначен адрес ${eth0.ipv4.address}/${eth0.ipv4.prefix} вместо целевого 10.10.20.15/24.`;
          }
          return undefined;
        },
      },
      {
        id: 'net42-link-up',
        label: 'Интерфейс eth0 переведён в активное состояние UP',
        check: (s) => {
          const eth0 = s.interfaces.find((i) => i.name === 'eth0');
          return Boolean(eth0 && isLinuxInterfaceOperUp(eth0));
        },
        failHint: (s) => {
          const eth0 = s.interfaces.find((i) => i.name === 'eth0');
          if (eth0?.ipv4 && !isLinuxInterfaceOperUp(eth0)) {
            return 'Ловушка 2: IP-адрес назначен, но сам интерфейс eth0 остаётся в состоянии DOWN — поднимите линк.';
          }
          return undefined;
        },
      },
      {
        id: 'net42-verify-config-ping',
        label: 'Конфигурация eth0 проверена после поднятия и подтверждена связность со шлюзом 10.10.20.1',
        check: (s) => {
          const eth0 = s.interfaces.find((i) => i.name === 'eth0');
          const ready =
            Boolean(eth0 && isLinuxInterfaceOperUp(eth0)) &&
            eth0?.ipv4?.address === '10.10.20.15' &&
            eth0?.ipv4?.prefix === 24;
          const verifiedAfterUp = (s.flags.ranCommands ?? []).includes('ip-addr-verified:eth0:10.10.20.15/24');
          return ready && verifiedAfterUp && s.flags.successfulPings.includes('10.10.20.1');
        },
        failHint: (s) => {
          const eth0 = s.interfaces.find((i) => i.name === 'eth0');
          const ready =
            Boolean(eth0 && isLinuxInterfaceOperUp(eth0)) &&
            eth0?.ipv4?.address === '10.10.20.15' &&
            eth0?.ipv4?.prefix === 24;
          if (ready && s.flags.successfulPings.includes('10.10.20.1') && !(s.flags.ranCommands ?? []).includes('ip-addr-verified:eth0:10.10.20.15/24')) {
            return 'Шлюз отвечает — выполните итоговую сверку состояния и адреса интерфейса eth0.';
          }
          return undefined;
        },
      },
    ],
  },
  // =========================================================================
  // Волна 2 · 4.3 · Восстановление сетевого стека: интерфейс, маска и шлюз
  // =========================================================================
  {
    id: 'linux-net-stack-recovery',
    revision: 1,
    code: '4.3',
    trackId: 'track-4-cross-topology',
    title: '4.3 · Неверная маска и шлюз: проверка пути до удалённого узла',
    subtitle: 'Трек 4 · ip a · ip r · /28 → /24 · default gateway · ip neigh · ping',
    difficulty: 2,
    brief:
      'На app-node01 исправьте маску eth0 (10.10.30.12/24 без /28) и шлюз (10.10.30.1), затем проверьте шлюз, ARP REACHABLE и выход к 10.99.30.10.',
    description:
      'На app-node01 сбой одновременно на двух уровнях: на eth0 висит узкий префикс 10.10.30.12/28 вместо /24, а default route ведёт на 10.10.30.254 вместо 10.10.30.1. Проведите диагностику (ip a, ip r, ping), назначьте 10.10.30.12/24 и удалите 10.10.30.12/28, замените default route на 10.10.30.1 (replace или del+add) и подтвердите ping 10.10.30.1, ip neigh (REACHABLE) и ping 10.99.30.10.',
    hint: 'ip a && ip r → sudo ip addr add 10.10.30.12/24 dev eth0 && sudo ip addr del 10.10.30.12/28 dev eth0 → sudo ip route replace default via 10.10.30.1 dev eth0 → ping -c 2 10.10.30.1 && ip neigh && ping -c 2 10.99.30.10',
    referenceSolution: [
      'ip a && ip r',
      'sudo ip addr add 10.10.30.12/24 dev eth0 && sudo ip addr del 10.10.30.12/28 dev eth0',
      'sudo ip route replace default via 10.10.30.1 dev eth0',
      'ping -c 2 10.10.30.1 && ip neigh && ping -c 2 10.99.30.10',
    ],
    suggestedCommands: [
      'ip a',
      'ip r',
      'sudo ip addr add 10.10.30.12/24 dev eth0',
      'sudo ip addr del 10.10.30.12/28 dev eth0',
      'sudo ip route replace default via 10.10.30.1 dev eth0',
      'ping -c 2 10.10.30.1',
      'ip neigh',
      'ping -c 2 10.99.30.10',
    ],
    peerTargets: {
      '10.10.30.1': { label: 'Gateway GW-30', subnet: '10.10.30.0/24' },
      '10.99.30.10': {
        label: 'Remote App Backend',
        subnet: '10.10.30.0/24',
        requiresGateway: true,
        gatewayIp: '10.10.30.1',
      },
    },
    initialState: () => ({
      hostname: 'app-node01',
      user: 'netops',
      groups: ['netops', 'sudo'],
      cwd: '/home/netops',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home/netops': { kind: 'dir', owner: 'netops', group: 'netops', mode: '0750' },
        '/home/netops/ticket.txt': {
          kind: 'file',
          owner: 'netops',
          group: 'netops',
          mode: '0644',
          content:
            'Инцидент на app-node01:\n  Подсеть узла: 10.10.30.0/24 (IP хоста: 10.10.30.12/24)\n  Основной шлюз: 10.10.30.1\n  Удалённый сервер за шлюзом: 10.99.30.10',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        {
          name: 'eth0',
          mac: '02:42:0a:0a:1e:0c',
          adminUp: true,
          ipv4: { address: '10.10.30.12', prefix: 28 },
          secondaryIpv4: [],
          allowMultipleIpv4: true,
          mtu: 1500,
        },
      ],
      routes: [
        { destination: 'default', gateway: '10.10.30.254', dev: 'eth0' },
        { destination: '10.10.30.0/28', dev: 'eth0', scope: 'link' },
      ],
      services: [{ name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' }],
      logs: ['app-node01: cannot reach backend 10.99.30.10; eth0 has /28 and gw 10.10.30.254'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'net43-diagnose',
        label: 'Проведена диагностика интерфейсов и маршрутов (обнаружены /28 и неверный шлюз)',
        check: (s) => {
          const ran = s.flags.ranCommands ?? [];
          return (ran.includes('ip-addr') || ran.includes('ip-link')) && ran.includes('ip-route');
        },
      },
      {
        id: 'net43-fix-mask-clean',
        label: 'На eth0 настроен ровно один адрес 10.10.30.12/24 (ошибочный /28 удалён)',
        check: (s) => {
          const eth0 = s.interfaces.find((i) => i.name === 'eth0');
          if (!eth0 || !isLinuxInterfaceOperUp(eth0)) return false;
          const addrs = getInterfaceIpv4List(eth0);
          return addrs.length === 1 && addrs[0].address === '10.10.30.12' && addrs[0].prefix === 24;
        },
        failHint: (s) => {
          const eth0 = s.interfaces.find((i) => i.name === 'eth0');
          if (!eth0) return undefined;
          const addrs = getInterfaceIpv4List(eth0);
          const has24 = addrs.some((a) => a.address === '10.10.30.12' && a.prefix === 24);
          const has28 = addrs.some((a) => a.address === '10.10.30.12' && a.prefix === 28);
          if (has24 && has28) {
            return 'Ловушка 1: добавлен адрес /24, но старый дубль 10.10.30.12/28 не удалён с интерфейса eth0 — удалите узкую маску /28.';
          }
          if (has24 && addrs.length > 1) {
            return 'На eth0 остались лишние IPv4-адреса — должен остаться ровно один адрес 10.10.30.12/24.';
          }
          return undefined;
        },
      },
      {
        id: 'net43-fix-default-gw',
        label: 'Маршрут по умолчанию заменён на основной шлюз 10.10.30.1 через eth0',
        check: (s) =>
          s.routes.some((r) => r.destination === 'default' && r.gateway === '10.10.30.1' && r.dev === 'eth0') &&
          !s.routes.some((r) => r.destination === 'default' && r.gateway === '10.10.30.254'),
        failHint: (s) => {
          if (s.routes.some((r) => r.destination === 'default' && r.gateway === '10.10.30.254')) {
            return 'В таблице маршрутизации всё ещё стоит неверный шлюз по умолчанию 10.10.30.254 (замените его на 10.10.30.1).';
          }
          return undefined;
        },
      },
      {
        id: 'net43-verify-gw-neigh-remote',
        label: 'Подтверждены доступность шлюза 10.10.30.1, REACHABLE в ARP и выход к 10.99.30.10',
        check: (s) => {
          const eth0 = s.interfaces.find((i) => i.name === 'eth0');
          const addrs = eth0 ? getInterfaceIpv4List(eth0) : [];
          const cleanMask = addrs.length === 1 && addrs[0].address === '10.10.30.12' && addrs[0].prefix === 24;
          const gwOk = s.routes.some((r) => r.destination === 'default' && r.gateway === '10.10.30.1' && r.dev === 'eth0');
          const ran = s.flags.ranCommands ?? [];
          return (
            cleanMask &&
            gwOk &&
            s.flags.successfulPings.includes('10.10.30.1') &&
            ran.includes('ip-neigh-reachable:10.10.30.1') &&
            s.flags.successfulPings.includes('10.99.30.10')
          );
        },
        failHint: (s) => {
          const ran = s.flags.ranCommands ?? [];
          if (s.flags.successfulPings.includes('10.10.30.1') && (!s.flags.successfulPings.includes('10.99.30.10') || !ran.includes('ip-neigh-reachable:10.10.30.1'))) {
            return 'Ловушка 3: проверки только локального шлюза 10.10.30.1 недостаточно — проверьте таблицу соседей (статус REACHABLE) и доступность удалённого узла 10.99.30.10 за шлюзом.';
          }
          return undefined;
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
    id: 'linux-net-dns-tcpdump',
    revision: 1,
    code: '4.6',
    trackId: 'track-4-cross-topology',
    title: '4.6 · Диагностика DNS и перехват пакетов (dig, /etc/hosts, tcpdump)',
    subtitle: 'Трек 4 · dig · /etc/hosts · /etc/resolv.conf · tcpdump',
    difficulty: 2,
    brief: 'Узел app-node02: api.corp.local ведёт на старый IP, а db.corp.local не резолвится. Почините /etc/hosts (сохранив localhost), укажите DNS 10.20.4.2 и проверьте оба имени.',
    description:
      'На app-node02 (10.20.4.20/24) после миграции осталась старая запись api.corp.local в /etc/hosts, а /etc/resolv.conf указывает на мёртвый резолвер 10.20.4.254. Диагностируйте сбой (dig, tcpdump -ni eth0 port 53), очистите устаревшую строку в /etc/hosts, сохранив 127.0.0.1 localhost, переключите резолвер на 10.20.4.2 и подтвердите разрешение api.corp.local (10.20.4.50) и db.corp.local (10.20.4.55).',
    hint: 'Проверьте /etc/hosts и /etc/resolv.conf, затем tcpdump -ni eth0 port 53 и dig db.corp.local. Удалите api.corp.local из /etc/hosts (оставив 127.0.0.1 localhost), пропишите nameserver 10.20.4.2 в /etc/resolv.conf и проверьте dig / getent hosts.',
    referenceSolution: [
      'cat /etc/hosts',
      'cat /etc/resolv.conf',
      'dig db.corp.local',
      'tcpdump -ni eth0 port 53',
      "sed -i '/api.corp.local/d' /etc/hosts",
      'echo "nameserver 10.20.4.2" > /etc/resolv.conf',
      'dig +short api.corp.local',
      'dig +short db.corp.local',
    ],
    suggestedCommands: [
      'cat /etc/hosts',
      'cat /etc/resolv.conf',
      'dig db.corp.local',
      'tcpdump -ni eth0 port 53',
      'getent hosts api.corp.local',
      "sed -i '/api.corp.local/d' /etc/hosts",
      'echo "nameserver 10.20.4.2" > /etc/resolv.conf',
      'dig +short api.corp.local',
      'dig +short db.corp.local',
    ],
    peerTargets: {
      '10.20.4.1': { label: 'Gateway', subnet: '10.20.4.0/24' },
      '10.20.4.2': { label: 'Corp DNS', subnet: '10.20.4.0/24' },
      '10.20.4.50': { label: 'api.corp.local', subnet: '10.20.4.0/24' },
      '10.20.4.55': { label: 'db.corp.local', subnet: '10.20.4.0/24' },
    },
    initialState: () => ({
      hostname: 'app-node02',
      user: 'root',
      groups: ['root'],
      cwd: '/root',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/root': { kind: 'dir', owner: 'root', group: 'root', mode: '0700' },
        '/tmp': { kind: 'dir', owner: 'root', group: 'root', mode: '0777' },
        '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/hosts': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content: '127.0.0.1 localhost\n10.20.4.99 api.corp.local',
        },
        '/etc/resolv.conf': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content: '# Старый резолвер (выведен из эксплуатации)\nnameserver 10.20.4.254\nsearch corp.local',
        },
        '/etc/nsswitch.conf': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content: 'hosts:          files dns',
        },
        '/root/incident.txt': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content:
            'Инцидент DNS на app-node02 (10.20.4.20/24):\n- Живой корпоративный DNS: 10.20.4.2\n- Ожидается: api.corp.local -> 10.20.4.50, db.corp.local -> 10.20.4.55',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        { name: 'eth0', mac: '02:42:0a:14:04:14', adminUp: true, ipv4: { address: '10.20.4.20', prefix: 24 }, mtu: 1500 },
      ],
      routes: [
        { destination: 'default', gateway: '10.20.4.1', dev: 'eth0' },
        { destination: '10.20.4.0/24', dev: 'eth0', scope: 'link' },
      ],
      services: [
        { name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' },
      ],
      dns: {
        servers: {
          '10.20.4.2': {
            'api.corp.local': '10.20.4.50',
            'db.corp.local': '10.20.4.55',
          },
        },
        deadServers: ['10.20.4.254'],
      },
      logs: ['app-node02: failed to resolve db.corp.local (DNS timeout 10.20.4.254:53)'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'dns-diagnose-cause',
        label: 'Проведена диагностика: просмотрены /etc/hosts и /etc/resolv.conf, выполнен DNS-запрос и перехват трафика на порту 53',
        check: (s) => {
          const ran = s.flags.ranCommands ?? [];
          const readHosts = s.flags.readFiles.includes('/etc/hosts') || (s.flags.grepMatches ?? []).some((g) => g.file === '/etc/hosts');
          const readResolv = s.flags.readFiles.includes('/etc/resolv.conf') || (s.flags.grepMatches ?? []).some((g) => g.file === '/etc/resolv.conf');
          const didQuery = ran.includes('dig') || ran.includes('nslookup') || ran.includes('getent');
          const didCapture = ran.includes('tcpdump-53');
          return readHosts && readResolv && didQuery && didCapture;
        },
        failHint: (s) => {
          const ran = s.flags.ranCommands ?? [];
          const readHosts = s.flags.readFiles.includes('/etc/hosts') || (s.flags.grepMatches ?? []).some((g) => g.file === '/etc/hosts');
          const readResolv = s.flags.readFiles.includes('/etc/resolv.conf') || (s.flags.grepMatches ?? []).some((g) => g.file === '/etc/resolv.conf');
          if (!readHosts || !readResolv) {
            return 'Осмотрите оба файла сопоставления имён и настроек резолвера, чтобы увидеть обе причины сбоя.';
          }
          if (!ran.includes('tcpdump-53')) {
            return 'Проверьте пакетный обмен на 53-м порту сетевого интерфейса, чтобы убедиться, куда уходят DNS-запросы.';
          }
          return undefined;
        },
      },
      {
        id: 'dns-clean-etc-hosts',
        label: 'Устаревшая запись api.corp.local удалена из /etc/hosts, запись 127.0.0.1 localhost сохранена',
        check: (s) => {
          const hasLocalhost = hasEtcHostsMapping(s, '127.0.0.1', 'localhost');
          const hasStaleApi = findEtcHostsIp(s, 'api.corp.local') !== null;
          const hasHardcodedDb = findEtcHostsIp(s, 'db.corp.local') !== null;
          return hasLocalhost && !hasStaleApi && !hasHardcodedDb;
        },
        failHint: (s) => {
          if (!hasEtcHostsMapping(s, '127.0.0.1', 'localhost')) {
            return 'Ловушка: в /etc/hosts потеряна обязательная запись 127.0.0.1 localhost (файл перезаписан целиком). Восстановите localhost.';
          }
          if (findEtcHostsIp(s, 'db.corp.local') !== null) {
            return 'Не подменяйте DNS статической записью db.corp.local в /etc/hosts — уберите костыль и почините корпоративный резолвер.';
          }
          if (findEtcHostsIp(s, 'api.corp.local') !== null) {
            return 'В /etc/hosts всё ещё осталась статическая запись api.corp.local — удалите её, чтобы адрес брался из DNS.';
          }
          return undefined;
        },
      },
      {
        id: 'dns-fix-resolv-conf',
        label: 'В /etc/resolv.conf указан рабочий корпоративный резолвер nameserver 10.20.4.2 (без мёртвого 10.20.4.254)',
        check: (s) => {
          const ns = parseResolvNameservers(s);
          return ns.includes('10.20.4.2') && !ns.includes('10.20.4.254');
        },
        failHint: (s) => {
          const ns = parseResolvNameservers(s);
          const hasCrutch = findEtcHostsIp(s, 'db.corp.local') !== null || findEtcHostsIp(s, 'api.corp.local') === '10.20.4.50';
          if (hasCrutch && !ns.includes('10.20.4.2')) {
            return 'Костыль в /etc/hosts не чинит DNS: резолвер в /etc/resolv.conf по-прежнему нерабочий (10.20.4.254 не отвечает).';
          }
          if (ns.includes('10.20.4.254')) {
            return 'В /etc/resolv.conf остался мёртвый резолвер 10.20.4.254 — замените его на рабочий 10.20.4.2.';
          }
          return undefined;
        },
      },
      {
        id: 'dns-verify-resolution',
        label: 'Подтверждено разрешение обоих имён через DNS: api.corp.local → 10.20.4.50 и db.corp.local → 10.20.4.55',
        check: (s) => {
          const ns = parseResolvNameservers(s);
          const cleanHosts =
            hasEtcHostsMapping(s, '127.0.0.1', 'localhost') &&
            findEtcHostsIp(s, 'api.corp.local') === null &&
            findEtcHostsIp(s, 'db.corp.local') === null;
          if (!cleanHosts || !ns.includes('10.20.4.2') || ns.includes('10.20.4.254')) return false;
          const ran = s.flags.ranCommands ?? [];
          return (
            ran.includes('dns-verified:api.corp.local=10.20.4.50') &&
            ran.includes('dns-verified:db.corp.local=10.20.4.55')
          );
        },
        failHint: (s) => {
          const ns = parseResolvNameservers(s);
          if (!ns.includes('10.20.4.2') || ns.includes('10.20.4.254')) {
            return 'Сначала переключите резолвер в /etc/resolv.conf на 10.20.4.2, затем проверьте оба имени.';
          }
          const ran = s.flags.ranCommands ?? [];
          const hasApi = ran.includes('dns-verified:api.corp.local=10.20.4.50');
          const hasDb = ran.includes('dns-verified:db.corp.local=10.20.4.55');
          if (!hasApi || !hasDb) {
            return 'Подтвердите разрешение обоих имён (api.corp.local и db.corp.local) через рабочий DNS после исправления конфигов.';
          }
          return undefined;
        },
      },
    ],
  },
  {
    id: 'linux-sec-ssh-hardening',
    revision: 1,
    code: '5.1',
    trackId: 'track-5-security-firewall',
    title: '5.1 · Харденинг SSH: ключи, запрет root, порт и права authorized_keys',
    subtitle: 'Трек 5 · chmod 700/600 · sshd_config · sshd -t · ss -tulpn',
    difficulty: 2,
    brief: 'На bastion01 исправьте права .ssh (700) и authorized_keys (600) ДО отключения паролей, переведите sshd на порт 2222 без root/паролей, проверьте sshd -t и порт 2222.',
    description:
      'Вы подключены к bastion01 под пользователем netops. Права на /home/netops/.ssh (0777) и authorized_keys (0666) нарушают StrictModes — отключение паролей до их исправления приведёт к SSH lockout. Исправьте права (700/600), настройте /etc/ssh/sshd_config (Port 2222, PermitRootLogin no, PasswordAuthentication no, PubkeyAuthentication yes), проверьте конфиг (sshd -t), перезагрузите sshd и подтвердите порт 2222.',
    hint: 'Сначала проверьте права ~/.ssh и /etc/ssh/sshd_config. Исправьте права chmod 700 ~/.ssh и chmod 600 ~/.ssh/authorized_keys, затем обновите 4 параметра в /etc/ssh/sshd_config через sudo sed -i, проверьте sudo sshd -t, перезагрузите службу и проверьте ss -tulpn.',
    referenceSolution: [
      'cat /etc/ssh/sshd_config',
      'ls -la /home/netops/.ssh',
      'chmod 700 /home/netops/.ssh',
      'chmod 600 /home/netops/.ssh/authorized_keys',
      "sudo sed -i 's/^Port 22/Port 2222/; s/^PermitRootLogin yes/PermitRootLogin no/; s/^PasswordAuthentication yes/PasswordAuthentication no/' /etc/ssh/sshd_config",
      'sudo sshd -t',
      'sudo systemctl reload sshd',
      'ss -tulpn',
    ],
    suggestedCommands: [
      'cat /etc/ssh/sshd_config',
      'ls -la /home/netops/.ssh',
      'chmod 700 /home/netops/.ssh',
      'chmod 600 /home/netops/.ssh/authorized_keys',
      "sudo sed -i 's/^Port 22/Port 2222/' /etc/ssh/sshd_config",
      'sudo sshd -t',
      'sudo systemctl reload sshd',
      'ss -tulpn',
    ],
    peerTargets: {
      '10.10.50.1': { label: 'Admin GW', subnet: '10.10.50.0/26' },
    },
    initialState: () => ({
      hostname: 'bastion01',
      user: 'netops',
      groups: ['netops', 'sudo'],
      cwd: '/home/netops',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home/netops': { kind: 'dir', owner: 'netops', group: 'netops', mode: '0755' },
        '/home/netops/.ssh': { kind: 'dir', owner: 'netops', group: 'netops', mode: '0777' },
        '/home/netops/.ssh/authorized_keys': {
          kind: 'file',
          owner: 'netops',
          group: 'netops',
          mode: '0666',
          content: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAINetOpsAdminKeyBastion01 netops@admin-ws',
        },
        '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/ssh': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/ssh/sshd_config': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content: [
            '# OpenSSH Server Configuration (bastion01)',
            'Port 22',
            'PermitRootLogin yes',
            'PasswordAuthentication yes',
            'PubkeyAuthentication yes',
            'StrictModes yes',
          ].join('\n'),
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        { name: 'eth0', mac: '02:42:0a:0a:32:0a', adminUp: true, ipv4: { address: '10.10.50.10', prefix: 26 }, mtu: 1500 },
      ],
      routes: [
        { destination: 'default', gateway: '10.10.50.1', dev: 'eth0' },
        { destination: '10.10.50.0/26', dev: 'eth0', scope: 'link' },
      ],
      services: [
        { name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp', configPath: '/etc/ssh/sshd_config' },
      ],
      sshHardening: {
        remoteUser: 'netops',
        sshDir: '/home/netops/.ssh',
        authorizedKeysPath: '/home/netops/.ssh/authorized_keys',
        runningPort: 22,
        runningPermitRootLogin: 'yes',
        runningPasswordAuth: 'yes',
        runningPubkeyAuth: 'yes',
        lockedOut: false,
      },
      logs: ['sshd: accepted password for netops from 10.10.50.5 port 51208 (publickey skipped: bad ownership or modes for /home/netops/.ssh)'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'ssh-inspect-baseline',
        label: 'Проверен текущий /etc/ssh/sshd_config и права на /home/netops/.ssh и authorized_keys',
        check: (s) => {
          if (s.sshHardening?.lockedOut) return false;
          const readCfg =
            s.flags.readFiles.includes('/etc/ssh/sshd_config') ||
            (s.flags.grepMatches ?? []).some((g) => g.file === '/etc/ssh/sshd_config');
          const inspected = s.flags.inspectedPaths ?? [];
          const inspectedSsh =
            inspected.includes('/home/netops/.ssh') || inspected.includes('/home/netops/.ssh/authorized_keys');
          return readCfg && inspectedSsh;
        },
        failHint: (s) =>
          s.sshHardening?.lockedOut
            ? 'SSH lockout: доступ потерян из-за отключения паролей при небезопасных правах на ключи. Нажмите «Сбросить хост».'
            : undefined,
      },
      {
        id: 'ssh-fix-key-perms',
        label: 'Исправлены права: 0700 на /home/netops/.ssh и 0600 на /home/netops/.ssh/authorized_keys (netops:netops)',
        check: (s) => !s.sshHardening?.lockedOut && checkSshKeyPermissions(s).strictModesOk,
        failHint: (s) => {
          if (s.sshHardening?.lockedOut) {
            return 'SSH lockout: key rejected due to insecure permissions (StrictModes), password auth disabled. Сбросьте хост и сначала исправьте права 700/600.';
          }
          const p = checkSshKeyPermissions(s);
          if (!p.dirOk || !p.fileOk) {
            return `Небезопасные права на каталог или файл ключей (сейчас .ssh=${p.dirMode ?? '?'}, authorized_keys=${p.fileMode ?? '?'}). Требуются строгие права только для владельца (700 и 600).`;
          }
          if (!p.ownerOk) {
            return 'Проверьте владельца и группу каталога ключей и файла authorized_keys (должны принадлежать netops:netops).';
          }
          return undefined;
        },
      },
      {
        id: 'ssh-hardened-config',
        label: 'В /etc/ssh/sshd_config заданы: Port 2222, PermitRootLogin no, PasswordAuthentication no, PubkeyAuthentication yes',
        check: (s) => {
          if (s.sshHardening?.lockedOut) return false;
          const cfg = s.vfs['/etc/ssh/sshd_config'];
          if (!cfg?.content) return false;
          const p = parseSshdConfig(cfg.content);
          return (
            p.valid &&
            p.port === 2222 &&
            p.permitRootLogin === 'no' &&
            p.passwordAuth === 'no' &&
            p.pubkeyAuth === 'yes'
          );
        },
        failHint: (s) => {
          if (s.sshHardening?.lockedOut) {
            return 'SSH lockout: сессия разорвана. Сбросьте хост.';
          }
          const cfg = s.vfs['/etc/ssh/sshd_config'];
          if (!cfg?.content) return undefined;
          const p = parseSshdConfig(cfg.content);
          if (!p.valid) return `Синтаксическая ошибка в конфиге SSH: ${p.error}`;
          return undefined;
        },
      },
      {
        id: 'ssh-validated-reloaded-2222',
        label: 'Конфиг проверен на синтаксис до перезагрузки, служба sshd перезагружена и слушает порт 2222',
        check: (s) => {
          const ssh = s.sshHardening;
          if (!ssh || ssh.lockedOut) return false;
          const cfgContent = s.vfs['/etc/ssh/sshd_config']?.content ?? '';
          const sshdSvc = s.services.find((x) => x.name === 'sshd');
          const observed = s.flags.observedListeningSockets ?? [];
          return (
            checkSshKeyPermissions(s).strictModesOk &&
            ssh.validatedConfigContent === cfgContent &&
            !ssh.reloadedWithoutTest &&
            ssh.runningPort === 2222 &&
            ssh.runningPermitRootLogin === 'no' &&
            ssh.runningPasswordAuth === 'no' &&
            ssh.runningPubkeyAuth === 'yes' &&
            sshdSvc?.status === 'active' &&
            sshdSvc.port === 2222 &&
            observed.includes('sshd:2222')
          );
        },
        failHint: (s) => {
          const ssh = s.sshHardening;
          if (!ssh) return undefined;
          if (ssh.lockedOut) {
            return 'SSH lockout: key rejected due to insecure permissions (StrictModes), password auth disabled. Сбросьте хост.';
          }
          if (ssh.reloadedWithoutTest) {
            return 'Служба SSH перезагружена без предварительной проверки синтаксиса конфига. Выполните проверку синтаксиса и повторно перезагрузите службу.';
          }
          const sshdSvc = s.services.find((x) => x.name === 'sshd');
          if (sshdSvc?.port === 2222 && !(s.flags.observedListeningSockets ?? []).includes('sshd:2222')) {
            return 'Служба перезагружена на порт 2222 — подтвердите слушающий сокет в списке открытых портов.';
          }
          return undefined;
        },
      },
    ],
  },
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
  {
    id: 'linux-sec-nat-gateway',
    revision: 1,
    code: '5.3',
    trackId: 'track-5-security-firewall',
    title: '5.3 · Linux как шлюз: ip_forward и NAT MASQUERADE',
    subtitle: 'Трек 5 · sysctl · /etc/sysctl.conf · iptables -t nat · ping -I',
    difficulty: 2,
    brief: 'На nat-gw01 включите net.ipv4.ip_forward=1 в рантайме и в /etc/sysctl.conf, добавьте MASQUERADE для 10.30.0.0/24 на WAN eth0 и проверьте выход LAN к 8.8.8.8.',
    description:
      'Сервер nat-gw01 соединяет WAN (eth0: 203.0.113.2/30, default via 203.0.113.1) и LAN (eth1: 10.30.0.1/24). Сейчас форвардинг ядра выключен (0) и таблица nat пуста. Включите net.ipv4.ip_forward=1 в рантайме и закрепите в /etc/sysctl.conf, добавьте правило MASQUERADE в POSTROUTING для 10.30.0.0/24 через eth0 и подтвердите выход из LAN наружу (ping -I eth1 8.8.8.8).',
    hint: 'Проверьте ip a, sysctl net.ipv4.ip_forward и iptables -t nat -L -n -v. Пропишите net.ipv4.ip_forward=1 в /etc/sysctl.conf и примените sysctl -p, добавьте правило iptables -t nat -A POSTROUTING -s 10.30.0.0/24 -o eth0 -j MASQUERADE, проверьте таблицу NAT и ping -I eth1 8.8.8.8.',
    referenceSolution: [
      'ip a',
      'sysctl net.ipv4.ip_forward',
      'iptables -t nat -L -n -v',
      'echo "net.ipv4.ip_forward=1" >> /etc/sysctl.conf',
      'sysctl -p',
      'iptables -t nat -A POSTROUTING -s 10.30.0.0/24 -o eth0 -j MASQUERADE',
      'ping -c 2 -I eth1 8.8.8.8',
      'iptables -t nat -L POSTROUTING -n -v',
    ],
    suggestedCommands: [
      'ip a',
      'sysctl net.ipv4.ip_forward',
      'iptables -t nat -L -n -v',
      'sysctl -w net.ipv4.ip_forward=1',
      'echo "net.ipv4.ip_forward=1" >> /etc/sysctl.conf',
      'sysctl -p',
      'iptables -t nat -A POSTROUTING -s 10.30.0.0/24 -o eth0 -j MASQUERADE',
      'ping -c 2 -I eth1 8.8.8.8',
      'iptables -t nat -L POSTROUTING -n -v',
    ],
    peerTargets: {
      '203.0.113.1': { label: 'ISP GW', subnet: '203.0.113.0/30' },
      '10.30.0.10': { label: 'LAN Client', subnet: '10.30.0.0/24' },
      '8.8.8.8': { label: 'Public DNS (8.8.8.8)', subnet: '0.0.0.0/0', requiresGateway: true, gatewayIp: '203.0.113.1' },
    },
    initialState: () => ({
      hostname: 'nat-gw01',
      user: 'root',
      groups: ['root'],
      cwd: '/root',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/root': { kind: 'dir', owner: 'root', group: 'root', mode: '0700' },
        '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/etc/sysctl.conf': {
          kind: 'file',
          owner: 'root',
          group: 'root',
          mode: '0644',
          content: '# Kernel sysctl configuration (nat-gw01)\n# Uncomment the next line to enable packet forwarding for IPv4\n#net.ipv4.ip_forward=1',
        },
        '/etc/sysctl.d': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/proc': { kind: 'dir', owner: 'root', group: 'root', mode: '0555' },
        '/proc/sys': { kind: 'dir', owner: 'root', group: 'root', mode: '0555' },
        '/proc/sys/net': { kind: 'dir', owner: 'root', group: 'root', mode: '0555' },
        '/proc/sys/net/ipv4': { kind: 'dir', owner: 'root', group: 'root', mode: '0555' },
        '/proc/sys/net/ipv4/ip_forward': { kind: 'file', owner: 'root', group: 'root', mode: '0644', content: '0' },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        { name: 'eth0', mac: '02:42:cb:00:71:02', adminUp: true, ipv4: { address: '203.0.113.2', prefix: 30 }, mtu: 1500 },
        { name: 'eth1', mac: '02:42:0a:1e:00:01', adminUp: true, ipv4: { address: '10.30.0.1', prefix: 24 }, mtu: 1500 },
      ],
      routes: [
        { destination: 'default', gateway: '203.0.113.1', dev: 'eth0' },
        { destination: '203.0.113.0/30', dev: 'eth0', scope: 'link' },
        { destination: '10.30.0.0/24', dev: 'eth1', scope: 'link' },
      ],
      services: [
        { name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' },
      ],
      nat: {
        ipForward: 0,
        natRules: [],
        lanNatVerified: false,
      },
      logs: ['nat-gw01: LAN 10.30.0.0/24 (eth1) cannot reach external internet via WAN eth0'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'nat-inspect-baseline',
        label: 'Осмотрены интерфейсы, статус net.ipv4.ip_forward и таблица NAT',
        check: (s) => {
          const ran = s.flags.ranCommands ?? [];
          const sawIf = ran.includes('ip-addr') || ran.includes('ip-link');
          const sawFwd =
            ran.includes('sysctl-read') ||
            s.flags.readFiles.includes('/proc/sys/net/ipv4/ip_forward') ||
            s.flags.readFiles.includes('/etc/sysctl.conf');
          const sawNat = ran.includes('iptables-nat-list');
          return sawIf && sawFwd && sawNat;
        },
      },
      {
        id: 'nat-ip-forward-enabled',
        label: 'Включён IPv4 forwarding в рантайме (=1) и закреплён в /etc/sysctl.conf (или /etc/sysctl.d/*.conf)',
        check: (s) => Boolean(s.nat && s.nat.ipForward === 1 && isIpForwardPersisted(s)),
        failHint: (s) => {
          if (!s.nat) return undefined;
          const persisted = isIpForwardPersisted(s);
          if (s.nat.ipForward === 1 && !persisted) {
            return 'Форвардинг включён только в рантайме и сбросится после перезагрузки — закрепите параметр в конфигурации sysctl.';
          }
          if (s.nat.ipForward !== 1 && persisted) {
            return 'Параметр записан в файл конфигурации, но в работающем ядре форвардинг всё ещё 0 — примените настройку в рантайме.';
          }
          return undefined;
        },
      },
      {
        id: 'nat-masquerade-wan',
        label: 'Добавлено правило MASQUERADE в POSTROUTING таблицы nat для 10.30.0.0/24 с выходом через WAN eth0',
        check: (s) => {
          if (!s.nat) return false;
          const hasWan = s.nat.natRules.some(
            (r) =>
              r.chain === 'POSTROUTING' &&
              r.target === 'MASQUERADE' &&
              r.outInterface === 'eth0' &&
              r.source === '10.30.0.0/24'
          );
          const hasWrongLan = s.nat.natRules.some(
            (r) => r.chain === 'POSTROUTING' && r.target === 'MASQUERADE' && r.outInterface === 'eth1'
          );
          return hasWan && !hasWrongLan;
        },
        failHint: (s) => {
          if (!s.nat) return undefined;
          const hasWrongLan = s.nat.natRules.some(
            (r) => r.chain === 'POSTROUTING' && r.target === 'MASQUERADE' && r.outInterface === 'eth1'
          );
          if (hasWrongLan) {
            return 'Ловушка: правило MASQUERADE повешено на внутренний интерфейс eth1 вместо внешнего WAN-интерфейса eth0. Удалите ошибочное правило и привяжите трансляцию к eth0.';
          }
          const hasWanNoSrc = s.nat.natRules.some(
            (r) => r.chain === 'POSTROUTING' && r.target === 'MASQUERADE' && r.outInterface === 'eth0' && r.source !== '10.30.0.0/24'
          );
          if (hasWanNoSrc) {
            return 'Укажите в правиле NAT целевую клиентскую подсеть 10.30.0.0/24, чтобы транслировать именно трафик LAN.';
          }
          return undefined;
        },
      },
      {
        id: 'nat-verify-lan-egress',
        label: 'Проверена таблица NAT и подтверждён выход из LAN (eth1 / 10.30.0.1) к 8.8.8.8 с ростом счётчиков NAT',
        check: (s) => {
          if (!s.nat || s.nat.ipForward !== 1 || !s.nat.lanNatVerified) return false;
          const wanRule = s.nat.natRules.find(
            (r) =>
              r.chain === 'POSTROUTING' &&
              r.target === 'MASQUERADE' &&
              r.outInterface === 'eth0' &&
              r.source === '10.30.0.0/24'
          );
          const hasWrongLan = s.nat.natRules.some(
            (r) => r.chain === 'POSTROUTING' && r.target === 'MASQUERADE' && r.outInterface === 'eth1'
          );
          return Boolean(
            wanRule &&
              wanRule.pkts > 0 &&
              !hasWrongLan &&
              (s.flags.ranCommands ?? []).includes('iptables-nat-verified')
          );
        },
        failHint: (s) => {
          if (!s.nat) return undefined;
          const hasWan = s.nat.natRules.some(
            (r) => r.chain === 'POSTROUTING' && r.target === 'MASQUERADE' && r.outInterface === 'eth0'
          );
          if (hasWan && s.nat.ipForward !== 1) {
            return 'Ловушка: правило MASQUERADE добавлено, но форвардинг ядра остался 0 — пакеты из LAN не маршрутизируются наружу.';
          }
          if (s.nat.lanNatVerified && !(s.flags.ranCommands ?? []).includes('iptables-nat-verified')) {
            return 'Связь из LAN наружу работает — проверьте итоговую таблицу NAT со счётчиками пакетов.';
          }
          return undefined;
        },
      },
    ],
  },

  // =========================================================================
  // Трек 6 · Веб-стеки и прокси: 6.1, 6.2, 6.3, 6.4
  // =========================================================================
  {
    id: 'linux-web-nginx-reverse-proxy',
    revision: 1,
    code: '6.1',
    aliases: ['6.1', 'nginx-proxy', 'linux-web-nginx-reverse-proxy'],
    trackId: 'track-6-web-proxy',
    title: '6.1 · Поднятие Nginx как Reverse Proxy перед приложением',
    subtitle: 'Трек 6 · Nginx · proxy_pass · Host · X-Real-IP · nginx -t',
    difficulty: 2,
    brief:
      'На web-edge01 Nginx на :80 отдаёт 404 вместо проксирования к app-api (:8080). Настройте proxy_pass с Host и X-Real-IP, проверьте nginx -t, перезагрузите и проверьте через curl.',
    description:
      'На сервере web-edge01 локальный бэкенд app-api слушает 127.0.0.1:8080 и требует заголовки Host (api.corp.local) и X-Real-IP. В /etc/nginx/sites-available/api.conf сломан блок location / (отдаёт 404). Осмотрите порты и конфиг, настройте proxy_pass http://127.0.0.1:8080; с proxy_set_header Host $host; и proxy_set_header X-Real-IP $remote_addr;, провалидируйте nginx -t, перезагрузите Nginx и подтвердите 200 OK через порт 80.',
    hint: 'ss -tulpn → cat /etc/nginx/sites-available/api.conf → curl -i -H "Host: api.corp.local" http://127.0.0.1/ → настройте proxy_pass http://127.0.0.1:8080; + Host + X-Real-IP → sudo nginx -t → sudo systemctl reload nginx → curl -i -H "Host: api.corp.local" http://127.0.0.1/',
    referenceSolution: [
      'ss -tulpn && cat /etc/nginx/sites-available/api.conf && curl -i -H "Host: api.corp.local" http://127.0.0.1/',
      'printf "server {\n    listen 80;\n    server_name api.corp.local;\n    location / {\n        proxy_pass http://127.0.0.1:8080;\n        proxy_set_header Host \$host;\n        proxy_set_header X-Real-IP \$remote_addr;\n        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;\n    }\n}\n" | sudo tee /etc/nginx/sites-available/api.conf',
      'sudo nginx -t && sudo systemctl reload nginx',
      'curl -i -H "Host: api.corp.local" http://127.0.0.1/',
    ],
    suggestedCommands: [
      'ss -tulpn',
      'cat /etc/nginx/sites-available/api.conf',
      'curl -i -H "Host: api.corp.local" http://127.0.0.1/',
      'sudo nginx -t',
      'sudo systemctl reload nginx',
      'curl -i http://api.corp.local/',
    ],
    peerTargets: {
      '10.60.1.1': { label: 'Gateway GW-WEB', subnet: '10.60.1.0/24' },
    },
    initialState: () => {
      const brokenConf = [
        'server {',
        '    listen 80;',
        '    server_name api.corp.local;',
        '',
        '    location / {',
        '        # TODO: проксировать запросы на app-api (127.0.0.1:8080) с Host и X-Real-IP',
        '        return 404;',
        '    }',
        '}',
      ].join('\n');
      return {
        hostname: 'web-edge01',
        user: 'netops',
        groups: ['netops', 'sudo'],
        cwd: '/home/netops',
        vfs: {
          '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/home/netops': { kind: 'dir', owner: 'netops', group: 'netops', mode: '0750' },
          '/home/netops/README.txt': {
            kind: 'file',
            owner: 'netops',
            group: 'netops',
            mode: '0644',
            content:
              'Задача web-edge01:\n  Бэкенд app-api слушает 127.0.0.1:8080.\n  Требования: Reverse Proxy на :80 (api.corp.local), обязательные заголовки Host и X-Real-IP.\n  Конфиг: /etc/nginx/sites-available/api.conf (подключён в sites-enabled).',
          },
          '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/hosts': {
            kind: 'file',
            owner: 'root',
            group: 'root',
            mode: '0644',
            content: '127.0.0.1 localhost api.corp.local',
          },
          '/etc/nginx': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/nginx/sites-available': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/nginx/sites-enabled': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/nginx/sites-available/api.conf': {
            kind: 'file',
            owner: 'root',
            group: 'root',
            mode: '0644',
            content: brokenConf,
          },
          '/etc/nginx/sites-enabled/api.conf': {
            kind: 'file',
            owner: 'root',
            group: 'root',
            mode: '0644',
            content: brokenConf,
          },
        },
        interfaces: [
          { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
          { name: 'eth0', mac: '02:42:0a:3c:01:10', adminUp: true, ipv4: { address: '10.60.1.10', prefix: 24 }, mtu: 1500 },
        ],
        routes: [
          { destination: 'default', gateway: '10.60.1.1', dev: 'eth0' },
          { destination: '10.60.1.0/24', dev: 'eth0', scope: 'link' },
        ],
        services: [
          { name: 'nginx', description: 'Nginx HTTP Reverse Proxy', status: 'active', port: 80, proto: 'tcp' },
          { name: 'app-api', description: 'Internal API Backend (127.0.0.1:8080)', status: 'active', port: 8080, proto: 'tcp' },
          { name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' },
        ],
        webProxy: {
          mode: 'reverse-proxy',
          nginxConfPath: '/etc/nginx/sites-available/api.conf',
          loadedNginxConf: brokenConf,
        },
        logs: ['Dec 08 08:10:01 web-edge01 app-api[1820]: Listening on 127.0.0.1:8080 (requires Host & X-Real-IP)'],
        flags: { readFiles: [], successfulPings: [], ranCommands: [] },
      };
    },
    goals: [
      {
        id: 'web61-diagnose',
        label: 'Осмотрены порты (ss -tulpn), конфиг api.conf и воспроизведена ошибка через curl',
        check: (s) => {
          const ran = s.flags.ranCommands ?? [];
          const readConf =
            s.flags.readFiles.includes('/etc/nginx/sites-available/api.conf') ||
            s.flags.readFiles.includes('/etc/nginx/sites-enabled/api.conf');
          return ran.includes('ss') && readConf && (Boolean(s.webProxy?.curlReproducedStart) || ran.includes('curl'));
        },
      },
      {
        id: 'web61-config-proxy',
        label: 'В api.conf настроен proxy_pass http://127.0.0.1:8080; и заголовки Host и X-Real-IP',
        check: (s) => {
          const conf = s.vfs['/etc/nginx/sites-available/api.conf']?.content ?? '';
          const parsed = evaluateNginxConfig(conf, s.vfs, '/etc/nginx/sites-available/api.conf');
          return (
            parsed.syntaxOk &&
            Boolean(parsed.anyProxyPass && /^http:\/\/127\.0\.0\.1:8080\/?$/i.test(parsed.anyProxyPass)) &&
            parsed.hasHostHeader &&
            parsed.hasRealIpHeader
          );
        },
        failHint: (s) => {
          const conf = s.vfs['/etc/nginx/sites-available/api.conf']?.content ?? '';
          const parsed = evaluateNginxConfig(conf, s.vfs, '/etc/nginx/sites-available/api.conf');
          if (!parsed.syntaxOk) return `Ловушка 2: синтаксическая ошибка в api.conf (${parsed.syntaxError}).`;
          if (parsed.anyProxyPass && (!parsed.hasHostHeader || !parsed.hasRealIpHeader)) {
            return 'Ловушка 1: proxy_pass настроен без proxy_set_header Host $host; и/или X-Real-IP $remote_addr; — бэкенд отклоняет запросы (400).';
          }
          return undefined;
        },
      },
      {
        id: 'web61-test-and-reload',
        label: 'Конфиг проверен свежим nginx -t и применён через reload Nginx',
        check: (s) => {
          const wp = s.webProxy;
          if (!wp) return false;
          const diskConf = s.vfs[wp.nginxConfPath]?.content ?? '';
          const parsed = evaluateNginxConfig(diskConf, s.vfs, wp.nginxConfPath);
          return (
            parsed.syntaxOk &&
            Boolean(parsed.anyProxyPass && /^http:\/\/127\.0\.0\.1:8080\/?$/i.test(parsed.anyProxyPass)) &&
            parsed.hasHostHeader &&
            parsed.hasRealIpHeader &&
            wp.testedNginxConf === diskConf &&
            wp.loadedNginxConf === diskConf &&
            Boolean(wp.nginxReloadedFresh)
          );
        },
        failHint: (s) => {
          const wp = s.webProxy;
          if (wp?.reloadedWithoutTest) {
            return 'Ловушка 2: Nginx перезагружен без свежего nginx -t после последней правки! Прогоните sudo nginx -t и повторите reload.';
          }
          return undefined;
        },
      },
      {
        id: 'web61-verify-curl',
        label: 'Подтверждён ответ 200 OK через Reverse Proxy на порту 80 (api.corp.local)',
        check: (s) => Boolean(s.webProxy?.curlVerifiedProxyOk && s.webProxy?.nginxReloadedFresh),
        failHint: (s) => {
          if (s.webProxy?.curlDirectBackendOnly && !s.webProxy?.curlVerifiedProxyOk) {
            return 'Ловушка 3: прямое обращение к 127.0.0.1:8080 обходит Nginx — проверьте проксирование через порт 80 (Host: api.corp.local).';
          }
          return undefined;
        },
      },
    ],
  },
  {
    id: 'linux-web-502-504-postgres',
    revision: 1,
    code: '6.2',
    aliases: ['6.2', '502-504', 'linux-web-502-504-postgres'],
    trackId: 'track-6-web-proxy',
    title: '6.2 · Инцидент 502 Bad Gateway и 504 Gateway Timeout (Nginx → Backend → PostgreSQL)',
    subtitle: 'Трек 6 · error.log · upstream :9000 · proxy_read_timeout · postgresql',
    difficulty: 3,
    brief:
      'На prod-web01 цепочка Nginx → app-backend (:9000) → PostgreSQL даёт 502/504. Исправьте upstream и proxy_read_timeout, запустите postgresql и проверьте /api/orders и /api/reports.',
    description:
      'На prod-web01 клиент получает 502 Bad Gateway на /api/orders. В цепочке Nginx (:80) → app-backend (:9000) → PostgreSQL (:5432) сразу три проблемы: неверный порт upstream 127.0.0.1:9090 вместо 127.0.0.1:9000, короткий proxy_read_timeout 3s (отчёт /api/reports выполняется 12s → 504) и остановленный postgresql. Проведите диагностику, почините Nginx (nginx -t + reload), запустите postgresql и подтвердите 200 OK на обоих эндпоинтах.',
    hint: 'curl -i http://127.0.0.1/api/orders → cat /var/log/nginx/error.log && ss -tulpn && journalctl -u app-backend → замените :9090 на :9000 и proxy_read_timeout >= 15s в /etc/nginx/sites-available/prod.conf → sudo nginx -t && sudo systemctl reload nginx → sudo systemctl start postgresql → проверьте curl /api/orders и /api/reports',
    referenceSolution: [
      'curl -i http://127.0.0.1/api/orders && cat /var/log/nginx/error.log && ss -tulpn && journalctl -u app-backend',
      'sudo sed -i "s/127.0.0.1:9090/127.0.0.1:9000/; s/proxy_read_timeout 3s;/proxy_read_timeout 30s;/" /etc/nginx/sites-available/prod.conf',
      'sudo nginx -t && sudo systemctl reload nginx && sudo systemctl start postgresql',
      'curl -i http://127.0.0.1/api/orders && curl -i http://127.0.0.1/api/reports',
    ],
    suggestedCommands: [
      'curl -i http://127.0.0.1/api/orders',
      'cat /var/log/nginx/error.log',
      'ss -tulpn',
      'journalctl -u app-backend',
      'systemctl status postgresql',
      'sudo nginx -t',
      'sudo systemctl reload nginx',
      'sudo systemctl start postgresql',
      'curl -i http://127.0.0.1/api/reports',
    ],
    peerTargets: {
      '10.60.2.1': { label: 'Gateway GW-PROD', subnet: '10.60.2.0/24' },
    },
    initialState: () => {
      const brokenProdConf = [
        'server {',
        '    listen 80;',
        '    server_name _;',
        '',
        '    location / {',
        '        proxy_pass http://127.0.0.1:9090;',
        '        proxy_set_header Host $host;',
        '        proxy_set_header X-Real-IP $remote_addr;',
        '        proxy_read_timeout 3s;',
        '    }',
        '}',
      ].join('\n');
      return {
        hostname: 'prod-web01',
        user: 'netops',
        groups: ['netops', 'sudo'],
        cwd: '/home/netops',
        vfs: {
          '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/home/netops': { kind: 'dir', owner: 'netops', group: 'netops', mode: '0750' },
          '/home/netops/INCIDENT.txt': {
            kind: 'file',
            owner: 'netops',
            group: 'netops',
            mode: '0644',
            content:
              'Алерт P1 prod-web01:\n  GET http://127.0.0.1/api/orders -> 502 Bad Gateway\n  GET http://127.0.0.1/api/reports -> тяжёлый отчёт (~12s)\n  Цепочка: Nginx (:80) -> app-backend -> PostgreSQL (:5432)',
          },
          '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/nginx': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/nginx/sites-available': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/nginx/sites-enabled': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/nginx/sites-available/prod.conf': {
            kind: 'file',
            owner: 'root',
            group: 'root',
            mode: '0644',
            content: brokenProdConf,
          },
          '/etc/nginx/sites-enabled/prod.conf': {
            kind: 'file',
            owner: 'root',
            group: 'root',
            mode: '0644',
            content: brokenProdConf,
          },
          '/var': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/var/log': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/var/log/nginx': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/var/log/nginx/error.log': {
            kind: 'file',
            owner: 'root',
            group: 'root',
            mode: '0644',
            content:
              '2026/12/08 08:14:02 [error] 1421#1421: *88 connect() failed (111: Connection refused) while connecting to upstream, client: 127.0.0.1, server: _, request: "GET /api/orders HTTP/1.1", upstream: "http://127.0.0.1:9090/api/orders", host: "127.0.0.1"',
          },
        },
        interfaces: [
          { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
          { name: 'eth0', mac: '02:42:0a:3c:02:10', adminUp: true, ipv4: { address: '10.60.2.10', prefix: 24 }, mtu: 1500 },
        ],
        routes: [
          { destination: 'default', gateway: '10.60.2.1', dev: 'eth0' },
          { destination: '10.60.2.0/24', dev: 'eth0', scope: 'link' },
        ],
        services: [
          { name: 'nginx', description: 'Nginx HTTP Reverse Proxy', status: 'active', port: 80, proto: 'tcp' },
          { name: 'app-backend', description: 'Orders & Reports API Backend', status: 'active', port: 9000, proto: 'tcp' },
          { name: 'postgresql', description: 'PostgreSQL 16 Database Server', status: 'inactive', port: 5432, proto: 'tcp' },
          { name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' },
        ],
        webProxy: {
          mode: 'incident-502-504',
          nginxConfPath: '/etc/nginx/sites-available/prod.conf',
          loadedNginxConf: brokenProdConf,
        },
        logs: [
          'Dec 08 08:13:55 prod-web01 app-backend[2104]: INFO Listening on 127.0.0.1:9000 (report SLA ~12s)',
          'Dec 08 08:14:00 prod-web01 app-backend[2104]: ERROR psycopg2.OperationalError: connection to server at "127.0.0.1", port 5432 failed: Connection refused',
        ],
        flags: { readFiles: [], successfulPings: [], ranCommands: [] },
      };
    },
    goals: [
      {
        id: 'web62-diagnose-chain',
        label: 'Диагностирована цепочка: воспроизведён 502, проверены error.log, ss -tulpn и службы/логи бэкенда',
        check: (s) => {
          const ran = s.flags.ranCommands ?? [];
          const readErr = s.flags.readFiles.includes('/var/log/nginx/error.log');
          const checkedSvcOrLog =
            ran.includes('journalctl') ||
            ran.includes('journalctl:app-backend') ||
            ran.some((c) => c.startsWith('systemctl-status:'));
          return Boolean(s.webProxy?.curlReproducedStart || ran.includes('curl')) && readErr && ran.includes('ss') && checkedSvcOrLog;
        },
        failHint: (s) => {
          if (s.webProxy?.blindRestartAttempted && !s.flags.readFiles.includes('/var/log/nginx/error.log')) {
            return 'Ловушка 1: слепой restart nginx не чинит 502/504 — сначала изучите /var/log/nginx/error.log, ss -tulpn и логи app-backend / статус postgresql.';
          }
          return undefined;
        },
      },
      {
        id: 'web62-fix-nginx-upstream-timeout',
        label: 'В prod.conf исправлен upstream на 127.0.0.1:9000, proxy_read_timeout >= 15s, выполнен nginx -t + reload',
        check: (s) => {
          const wp = s.webProxy;
          if (!wp) return false;
          const diskConf = s.vfs[wp.nginxConfPath]?.content ?? '';
          const parsed = evaluateNginxConfig(diskConf, s.vfs, wp.nginxConfPath);
          const portOk = Boolean(parsed.anyProxyPass && /^http:\/\/127\.0\.0\.1:9000\/?$/i.test(parsed.anyProxyPass));
          return (
            parsed.syntaxOk &&
            portOk &&
            parsed.proxyReadTimeoutSec >= 15 &&
            wp.testedNginxConf === diskConf &&
            wp.loadedNginxConf === diskConf &&
            Boolean(wp.nginxReloadedFresh)
          );
        },
        failHint: (s) => {
          const wp = s.webProxy;
          const diskConf = s.vfs['/etc/nginx/sites-available/prod.conf']?.content ?? '';
          const parsed = evaluateNginxConfig(diskConf, s.vfs, '/etc/nginx/sites-available/prod.conf');
          if (!parsed.syntaxOk) return `Ловушка 3: синтаксическая ошибка в prod.conf (${parsed.syntaxError}).`;
          if (parsed.anyProxyPass?.includes(':9000') && parsed.proxyReadTimeoutSec < 15) {
            return 'Ловушка 2: порт :9000 исправлен, но proxy_read_timeout меньше 15s — /api/reports (12s) продолжит падать с 504 Gateway Timeout.';
          }
          if (wp && (wp.reloadedWithoutTest || wp.loadedNginxConf !== diskConf || wp.testedNginxConf !== diskConf)) {
            return 'Ловушка 3: после правки prod.conf обязательно выполните sudo nginx -t и sudo systemctl reload nginx.';
          }
          return undefined;
        },
      },
      {
        id: 'web62-start-postgresql',
        label: 'Служба postgresql запущена (active) и принимает подключения от app-backend',
        check: (s) => s.services.find((svc) => svc.name === 'postgresql')?.status === 'active',
        failHint: (s) => {
          if (s.services.find((svc) => svc.name === 'postgresql')?.status !== 'active') {
            return 'Ловушка 2: служба postgresql остановлена — /api/orders вернёт 500 DB connection refused до её запуска.';
          }
          return undefined;
        },
      },
      {
        id: 'web62-verify-both-endpoints',
        label: 'Подтверждён 200 OK на оба маршрута: /api/orders и /api/reports',
        check: (s) => Boolean(s.webProxy?.curlVerifiedOrdersOk && s.webProxy?.curlVerifiedReportsOk),
        failHint: (s) => {
          const wp = s.webProxy;
          if (wp?.curlVerifiedOrdersOk && !wp?.curlVerifiedReportsOk) {
            return 'Ловушка 2: /api/orders ответил 200 OK, но ещё нужно проверить медленный /api/reports (исключить 504).';
          }
          if (!wp?.curlVerifiedOrdersOk && wp?.curlVerifiedReportsOk) {
            return 'Проверьте также /api/orders через curl для подтверждения работы всей цепочки.';
          }
          return undefined;
        },
      },
    ],
  },
  {
    id: 'linux-web-https-tls-redirect',
    revision: 1,
    code: '6.3',
    aliases: ['6.3', 'https-tls', 'linux-web-https-tls-redirect'],
    trackId: 'track-6-web-proxy',
    title: '6.3 · HTTPS и TLS-сертификаты в Nginx: редирект HTTP → HTTPS и просроченный сертификат',
    subtitle: 'Трек 6 · openssl x509 · ssl_certificate · 301 redirect · TLS',
    difficulty: 3,
    brief:
      'На tls-gw01 у portal.corp.local просрочен TLS-сертификат, а порт 80 не редиректит на HTTPS. Подключите новую пару portal-new, настройте 301 на :80 и проверьте оба порта.',
    description:
      'На tls-gw01 блок listen 443 ssl использует просроченный /etc/ssl/certs/portal-expired.crt, а listen 80 отдаёт незащищённый HTTP 200 вместо 301 на https://. Обновлённая пара уже лежит в /etc/ssl/certs/portal-new.crt и /etc/ssl/private/portal-new.key. Диагностируйте срок действия через openssl, подключите новую пару сертификат+ключ, добавьте return 301 https://$host$request_uri; в блок :80, провалидируйте nginx -t, перезагрузите Nginx и проверьте HTTP 301, HTTPS 200 и даты нового сертификата.',
    hint: 'openssl x509 -in /etc/ssl/certs/portal-expired.crt -noout -dates -subject && curl -I http://portal.corp.local → замените cert/key на portal-new в блоке 443 и добавьте return 301 https://$host$request_uri; в блоке 80 → sudo nginx -t && sudo systemctl reload nginx → curl -I http://portal.corp.local && curl -k -I https://portal.corp.local && openssl x509 -in /etc/ssl/certs/portal-new.crt -noout -dates',
    referenceSolution: [
      'openssl x509 -in /etc/ssl/certs/portal-expired.crt -noout -dates -subject && curl -I http://portal.corp.local',
      'printf "server {\n    listen 80;\n    server_name portal.corp.local;\n    return 301 https://\$host\$request_uri;\n}\nserver {\n    listen 443 ssl;\n    server_name portal.corp.local;\n    ssl_certificate /etc/ssl/certs/portal-new.crt;\n    ssl_certificate_key /etc/ssl/private/portal-new.key;\n    location / {\n        return 200 \"Portal OK\\n\";\n    }\n}\n" | sudo tee /etc/nginx/sites-available/portal.conf',
      'sudo nginx -t && sudo systemctl reload nginx',
      'curl -I http://portal.corp.local && curl -k -I https://portal.corp.local && openssl x509 -in /etc/ssl/certs/portal-new.crt -noout -dates',
    ],
    suggestedCommands: [
      'openssl x509 -in /etc/ssl/certs/portal-expired.crt -noout -dates -subject',
      'openssl s_client -connect 127.0.0.1:443',
      'curl -I http://portal.corp.local',
      'cat /etc/nginx/sites-available/portal.conf',
      'sudo nginx -t',
      'sudo systemctl reload nginx',
      'curl -k -I https://portal.corp.local',
      'openssl x509 -in /etc/ssl/certs/portal-new.crt -noout -dates',
    ],
    peerTargets: {
      '10.60.3.1': { label: 'Gateway GW-TLS', subnet: '10.60.3.0/24' },
    },
    initialState: () => {
      const brokenTlsConf = [
        'server {',
        '    listen 80;',
        '    server_name portal.corp.local;',
        '    location / {',
        '        return 200 "Portal HTTP";',
        '    }',
        '}',
        '',
        'server {',
        '    listen 443 ssl;',
        '    server_name portal.corp.local;',
        '    ssl_certificate /etc/ssl/certs/portal-expired.crt;',
        '    ssl_certificate_key /etc/ssl/private/portal-expired.key;',
        '    location / {',
        '        return 200 "Portal OK";',
        '    }',
        '}',
      ].join('\n');
      return {
        hostname: 'tls-gw01',
        user: 'netops',
        groups: ['netops', 'sudo'],
        cwd: '/home/netops',
        vfs: {
          '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/home/netops': { kind: 'dir', owner: 'netops', group: 'netops', mode: '0750' },
          '/home/netops/TLS-TICKET.txt': {
            kind: 'file',
            owner: 'netops',
            group: 'netops',
            mode: '0644',
            content:
              'Тикет TLS-409 (tls-gw01 / portal.corp.local):\n  1) Браузеры показывают ERR_CERT_DATE_INVALID.\n  2) Новая валидная пара уже загружена:\n     /etc/ssl/certs/portal-new.crt\n     /etc/ssl/private/portal-new.key\n  3) Порт 80 должен отдавать постоянный 301-редирект на HTTPS.',
          },
          '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/hosts': {
            kind: 'file',
            owner: 'root',
            group: 'root',
            mode: '0644',
            content: '127.0.0.1 localhost portal.corp.local',
          },
          '/etc/nginx': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/nginx/sites-available': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/nginx/sites-enabled': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/nginx/sites-available/portal.conf': {
            kind: 'file',
            owner: 'root',
            group: 'root',
            mode: '0644',
            content: brokenTlsConf,
          },
          '/etc/nginx/sites-enabled/portal.conf': {
            kind: 'file',
            owner: 'root',
            group: 'root',
            mode: '0644',
            content: brokenTlsConf,
          },
          '/etc/ssl': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/ssl/certs': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/ssl/private': { kind: 'dir', owner: 'root', group: 'root', mode: '0710' },
          '/etc/ssl/certs/portal-expired.crt': {
            kind: 'file',
            owner: 'root',
            group: 'root',
            mode: '0644',
            content: '-----BEGIN CERTIFICATE-----\nCN=portal.corp.local (EXPIRED 2026-11-24)\n-----END CERTIFICATE-----',
          },
          '/etc/ssl/private/portal-expired.key': {
            kind: 'file',
            owner: 'root',
            group: 'root',
            mode: '0600',
            content: '-----BEGIN PRIVATE KEY-----\nEXPIRED-KEY-PAIR\n-----END PRIVATE KEY-----',
          },
          '/etc/ssl/certs/portal-new.crt': {
            kind: 'file',
            owner: 'root',
            group: 'root',
            mode: '0644',
            content: '-----BEGIN CERTIFICATE-----\nCN=portal.corp.local (VALID UNTIL 2027-12-01)\n-----END CERTIFICATE-----',
          },
          '/etc/ssl/private/portal-new.key': {
            kind: 'file',
            owner: 'root',
            group: 'root',
            mode: '0600',
            content: '-----BEGIN PRIVATE KEY-----\nNEW-VALID-KEY-PAIR\n-----END PRIVATE KEY-----',
          },
        },
        interfaces: [
          { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
          { name: 'eth0', mac: '02:42:0a:3c:03:10', adminUp: true, ipv4: { address: '10.60.3.10', prefix: 24 }, mtu: 1500 },
        ],
        routes: [
          { destination: 'default', gateway: '10.60.3.1', dev: 'eth0' },
          { destination: '10.60.3.0/24', dev: 'eth0', scope: 'link' },
        ],
        services: [
          { name: 'nginx', description: 'Nginx HTTPS Gateway', status: 'active', port: 443, ports: [80, 443], proto: 'tcp' },
          { name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' },
        ],
        webProxy: {
          mode: 'https-tls',
          nginxConfPath: '/etc/nginx/sites-available/portal.conf',
          loadedNginxConf: brokenTlsConf,
        },
        logs: ['Dec 08 08:15:00 tls-gw01 nginx[1510]: TLS cert /etc/ssl/certs/portal-expired.crt expired on Nov 24 2026'],
        flags: { readFiles: [], successfulPings: [], ranCommands: [] },
      };
    },
    goals: [
      {
        id: 'web63-diagnose-tls',
        label: 'Проведена диагностика просроченного сертификата (openssl) и поведения HTTP (:80)',
        check: (s) =>
          Boolean(s.webProxy?.inspectedExpiredCert) &&
          Boolean(s.webProxy?.curlReproducedStart || (s.flags.ranCommands ?? []).includes('curl')),
      },
      {
        id: 'web63-attach-new-pair',
        label: 'В блоке 443 ssl подключена валидная пара portal-new.crt + portal-new.key',
        check: (s) => {
          const conf = s.vfs['/etc/nginx/sites-available/portal.conf']?.content ?? '';
          const parsed = evaluateNginxConfig(conf, s.vfs, '/etc/nginx/sites-available/portal.conf');
          return parsed.syntaxOk && parsed.certIsNewValid && !parsed.certKeyMismatch;
        },
        failHint: (s) => {
          const conf = s.vfs['/etc/nginx/sites-available/portal.conf']?.content ?? '';
          const parsed = evaluateNginxConfig(conf, s.vfs, '/etc/nginx/sites-available/portal.conf');
          if (parsed.certKeyMismatch) {
            return 'Ловушка 1: несоответствие сертификата и ключа (key values mismatch) — замените и ssl_certificate, и ssl_certificate_key на portal-new.*.';
          }
          return undefined;
        },
      },
      {
        id: 'web63-http-301-redirect',
        label: 'В блоке listen 80 настроен 301-редирект на https:// (без петли редиректа в 443)',
        check: (s) => {
          const conf = s.vfs['/etc/nginx/sites-available/portal.conf']?.content ?? '';
          const parsed = evaluateNginxConfig(conf, s.vfs, '/etc/nginx/sites-available/portal.conf');
          return parsed.syntaxOk && parsed.hasHttp301ToHttps && !parsed.hasHttpsRedirectLoop;
        },
        failHint: (s) => {
          const conf = s.vfs['/etc/nginx/sites-available/portal.conf']?.content ?? '';
          const parsed = evaluateNginxConfig(conf, s.vfs, '/etc/nginx/sites-available/portal.conf');
          if (parsed.hasHttpsRedirectLoop) {
            return 'Ловушка 2: return 301 случайно добавлен в блок listen 443 ssl (бесконечный цикл редиректов)! Оставьте 301 только в блоке listen 80.';
          }
          if (!parsed.hasHttp301ToHttps) {
            return 'Ловушка 2: порт 80 по-прежнему не перенаправляет на https:// (требуется return 301 https://$host$request_uri;).';
          }
          return undefined;
        },
      },
      {
        id: 'web63-verify-reload-and-tls',
        label: 'Выполнены nginx -t + reload, подтверждены HTTP 301, HTTPS 200 и даты нового сертификата',
        check: (s) => {
          const wp = s.webProxy;
          if (!wp) return false;
          const diskConf = s.vfs[wp.nginxConfPath]?.content ?? '';
          const live = evaluateNginxConfig(wp.loadedNginxConf, s.vfs, wp.nginxConfPath);
          return (
            live.syntaxOk &&
            live.certIsNewValid &&
            live.hasHttp301ToHttps &&
            !live.hasHttpsRedirectLoop &&
            wp.testedNginxConf === diskConf &&
            wp.loadedNginxConf === diskConf &&
            Boolean(wp.nginxReloadedFresh) &&
            Boolean(wp.curlVerifiedHttp301) &&
            Boolean(wp.curlVerifiedHttps200) &&
            Boolean(wp.inspectedNewCert)
          );
        },
        failHint: (s) => {
          const wp = s.webProxy;
          if (wp?.curlVerifiedHttp301 && wp?.curlVerifiedHttps200 && !wp?.inspectedNewCert) {
            return 'Ловушка 3: проверка только через curl -k не подтверждает даты нового сертификата — проверьте portal-new.crt через openssl x509 или openssl s_client.';
          }
          if (wp?.reloadedWithoutTest) {
            return 'Выполните свежий sudo nginx -t и sudo systemctl reload nginx после редактирования portal.conf.';
          }
          return undefined;
        },
      },
    ],
  },
  {
    id: 'linux-web-squid-forward-proxy',
    revision: 1,
    code: '6.4',
    aliases: ['6.4', 'squid-proxy', 'linux-web-squid-forward-proxy'],
    trackId: 'track-6-web-proxy',
    title: '6.4 · Корпоративный Forward Proxy (Squid): ACL по подсети и маршрутизация трафика',
    subtitle: 'Трек 6 · Squid :3128 · ACL first-match · IMDS block · squid -k parse',
    difficulty: 3,
    brief:
      'На proxy-gw01 Squid (:3128) блокирует все запросы (403). Разрешите подсеть 10.50.0.0/24 с приоритетным запретом 169.254.169.254/32, проверьте squid -k parse, reload и оба URL.',
    description:
      'На proxy-gw01 (10.50.0.10/24) прокси Squid (:3128) отклоняет запросы корпоративной сети 10.50.0.0/24 кодом 403 Forbidden. В /etc/squid/squid.conf объявите acl corp_net src 10.50.0.0/24 и acl metadata dst 169.254.169.254/32, поставьте http_access deny metadata ВЫШЕ http_access allow corp_net и оставьте http_access deny all внизу. Проверьте squid -k parse, перезагрузите squid и протестируйте через curl -x http://127.0.0.1:3128 доступ к example.org (200) и блокировку 169.254.169.254 (403).',
    hint: 'cat /etc/squid/squid.conf && ss -tulpn && cat /var/log/squid/access.log && curl -x http://127.0.0.1:3128 http://example.org → добавьте acl corp_net src 10.50.0.0/24, acl metadata dst 169.254.169.254/32, http_access deny metadata ВЫШЕ http_access allow corp_net (и deny all в конце) → sudo squid -k parse && sudo systemctl reload squid → проверьте через curl -x оба адреса',
    referenceSolution: [
      'cat /etc/squid/squid.conf && ss -tulpn && cat /var/log/squid/access.log && curl -x http://127.0.0.1:3128 http://example.org',
      'printf "http_port 3128\nacl SSL_ports port 443\nacl Safe_ports port 80 443\nacl CONNECT method CONNECT\nacl corp_net src 10.50.0.0/24\nacl metadata dst 169.254.169.254/32\nhttp_access deny !Safe_ports\nhttp_access deny CONNECT !SSL_ports\nhttp_access deny metadata\nhttp_access allow corp_net\nhttp_access deny all\n" | sudo tee /etc/squid/squid.conf',
      'sudo squid -k parse && sudo systemctl reload squid',
      'curl -x http://127.0.0.1:3128 http://example.org && curl -x http://127.0.0.1:3128 http://169.254.169.254/latest/meta-data',
    ],
    suggestedCommands: [
      'cat /etc/squid/squid.conf',
      'ss -tulpn',
      'systemctl status squid',
      'cat /var/log/squid/access.log',
      'curl -x http://127.0.0.1:3128 http://example.org',
      'sudo squid -k parse',
      'sudo systemctl reload squid',
      'curl -x http://127.0.0.1:3128 http://169.254.169.254/latest/meta-data',
    ],
    peerTargets: {
      '10.50.0.1': { label: 'Gateway GW-CORP', subnet: '10.50.0.0/24' },
    },
    initialState: () => {
      const initialSquidConf = [
        'http_port 3128',
        'acl SSL_ports port 443',
        'acl Safe_ports port 80 443',
        'acl CONNECT method CONNECT',
        'http_access deny !Safe_ports',
        'http_access deny CONNECT !SSL_ports',
        '# TODO: разрешите corp_net (10.50.0.0/24) и заблокируйте metadata (169.254.169.254/32) выше allow',
        'http_access deny all',
      ].join('\n');
      return {
        hostname: 'proxy-gw01',
        user: 'netops',
        groups: ['netops', 'sudo'],
        cwd: '/home/netops',
        vfs: {
          '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/home/netops': { kind: 'dir', owner: 'netops', group: 'netops', mode: '0750' },
          '/home/netops/PROXY-POLICY.txt': {
            kind: 'file',
            owner: 'netops',
            group: 'netops',
            mode: '0644',
            content:
              'Политика Forward Proxy (proxy-gw01, Squid :3128):\n  1) Разрешить доступ в интернет ТОЛЬКО корпоративной подсети 10.50.0.0/24 (НИКОГДА allow all!).\n  2) Строго запретить доступ к облачным метаданным 169.254.169.254/32 ДО правила allow.\n  3) Оставить http_access deny all в самом конце конфига.',
          },
          '/etc': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/squid': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/etc/squid/squid.conf': {
            kind: 'file',
            owner: 'root',
            group: 'root',
            mode: '0644',
            content: initialSquidConf,
          },
          '/var': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/var/log': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/var/log/squid': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
          '/var/log/squid/access.log': {
            kind: 'file',
            owner: 'root',
            group: 'root',
            mode: '0644',
            content:
              '1733646012.401    0 10.50.0.42 TCP_DENIED/403 3981 GET http://example.org/ - HIER_NONE/- text/html',
          },
        },
        interfaces: [
          { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
          { name: 'eth0', mac: '02:42:0a:32:00:0a', adminUp: true, ipv4: { address: '10.50.0.10', prefix: 24 }, mtu: 1500 },
        ],
        routes: [
          { destination: 'default', gateway: '10.50.0.1', dev: 'eth0' },
          { destination: '10.50.0.0/24', dev: 'eth0', scope: 'link' },
        ],
        services: [
          { name: 'squid', description: 'Squid Web Proxy Server', status: 'active', port: 3128, proto: 'tcp' },
          { name: 'sshd', description: 'OpenSSH Daemon', status: 'active', port: 22, proto: 'tcp' },
        ],
        squid: {
          confPath: '/etc/squid/squid.conf',
          loadedConf: initialSquidConf,
        },
        logs: ['Dec 08 08:12:00 proxy-gw01 squid[1901]: Accepting HTTP Socket connections at 0.0.0.0:3128'],
        flags: { readFiles: [], successfulPings: [], ranCommands: [] },
      };
    },
    goals: [
      {
        id: 'web64-diagnose-squid',
        label: 'Осмотрены squid.conf, порт/статус Squid, access.log и воспроизведён 403 через curl -x',
        check: (s) => {
          const ran = s.flags.ranCommands ?? [];
          const readConf = s.flags.readFiles.includes('/etc/squid/squid.conf');
          const readLog = s.flags.readFiles.includes('/var/log/squid/access.log');
          const checkedPortOrSvc = ran.includes('ss') || ran.includes('systemctl-status:squid');
          return readConf && readLog && checkedPortOrSvc && Boolean(s.squid?.curlReproduced403);
        },
      },
      {
        id: 'web64-configure-acl-order',
        label: 'Настроены ACL corp_net (10.50.0.0/24) и metadata (169.254.169.254/32): deny metadata ВЫШЕ allow corp_net и deny all внизу',
        check: (s) => {
          const conf = s.vfs['/etc/squid/squid.conf']?.content ?? '';
          return evaluateSquidConfig(conf).policyValid;
        },
        failHint: (s) => {
          const conf = s.vfs['/etc/squid/squid.conf']?.content ?? '';
          const ev = evaluateSquidConfig(conf);
          if (ev.hasAllowAll) {
            return 'Ловушка 1: http_access allow all превращает сервер в открытый прокси (Open Proxy) и обходит периметр — жёстко запрещено!';
          }
          if (ev.allowBeforeMetadataDeny || ev.metadataAllowedForCorp) {
            return 'Ловушка 2: нарушен порядок правил ACL (first-match сверху вниз)! Поставьте http_access deny metadata СТРОГО ВЫШЕ http_access allow corp_net.';
          }
          if (!ev.hasFinalDenyAll) {
            return 'Ловушка 2: в самом конце squid.conf обязательно должен оставаться финальный http_access deny all.';
          }
          return undefined;
        },
      },
      {
        id: 'web64-parse-and-reload',
        label: 'Конфиг проверен squid -k parse и применён через reload/restart squid',
        check: (s) => {
          const sq = s.squid;
          if (!sq) return false;
          const diskConf = s.vfs[sq.confPath]?.content ?? '';
          return (
            evaluateSquidConfig(diskConf).policyValid &&
            sq.testedConf === diskConf &&
            sq.loadedConf === diskConf &&
            Boolean(sq.squidReloadedFresh)
          );
        },
        failHint: (s) => {
          const sq = s.squid;
          if (sq?.reloadedWithoutParse) {
            return 'Ловушка 3: Squid перезагружен без предварительной проверки (sudo squid -k parse). Провалидируйте конфиг и повторите reload.';
          }
          return undefined;
        },
      },
      {
        id: 'web64-verify-proxy-outcomes',
        label: 'Через curl -x :3128 подтверждены 200 OK на example.org и 403 Forbidden на 169.254.169.254',
        check: (s) => Boolean(s.squid?.curlVerifiedAllowedOk && s.squid?.curlVerifiedMetadataBlocked),
        failHint: (s) => {
          const sq = s.squid;
          if (sq?.curlDirectWithoutProxy && !sq?.curlVerifiedAllowedOk) {
            return 'Ловушка 3: прямой curl без -x http://127.0.0.1:3128 не проверяет Squid! Используйте флаг -x.';
          }
          if (sq?.curlVerifiedAllowedOk && !sq?.curlVerifiedMetadataBlocked) {
            return 'Проверьте также блокировку облачных метаданных: curl -x http://127.0.0.1:3128 http://169.254.169.254/latest/meta-data (ожидается 403).';
          }
          return undefined;
        },
      },
    ],
  },

  // =========================================================================
  // Трек 9 · Интеграция Linux + Cisco (кросс-слой): 9.2
  // =========================================================================
  // =========================================================================
  // Трек 9 · Интеграция Linux + Cisco: 9.1 (перенесена из 4.1 без потери ID/прогресса)
  // =========================================================================
  ...LINUX_TRACK7_VPN_SCENARIOS,
  ...LINUX_TRACK8_AUTOMATION_SCENARIOS,
  LINUX_GIT_83_SCENARIO,
  LINUX_DEPLOY_SCENARIO,
  LINUX_DOCKER85_SCENARIO,
  LINUX_COMPOSE_86_SCENARIO,
  {
    id: 'linux-cross-topology-vlan',
    revision: 1,
    code: '9.1',
    aliases: ['9.1', '4.1-sw1', 'sw1', 'linux-cross-topology-vlan'],
    trackId: 'track-9-integration',
    title: '9.1 · Сквозная диагностика: Linux-хост + Cisco SW1 в общей топологии',
    subtitle: 'Трек 9 · Межлабораторный мост · Linux + Switch L2',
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
    id: 'linux-cisco-trunk-ssh-bridge',
    revision: 1,
    code: '9.2',
    trackId: 'track-9-integration',
    linkedSwitchScenario: true,
    title: '9.2 · Стык Linux + Cisco: VLAN-транк, L3-маска, ARP/MAC и SSH',
    subtitle: 'Трек 9 · Linux eth0.20 + Cisco SW-EDGE trunk · ip neigh · ssh',
    difficulty: 3,
    brief:
      'Восстановите двусторонний стык gw-srv01 (eth0.20, VLAN 20) ↔ Cisco SW-EDGE (Fa0/1 trunk) ↔ core-srv01 (10.20.20.20): почините обе стороны и подтвердите ARP, маршруты, ping и SSH.',
    description:
      'На стыке Linux-шлюза gw-srv01 и коммутатора Cisco SW-EDGE пропал доступ к серверу core-srv01 (10.20.20.20, SSH :22) и узлу мониторинга 10.99.20.5 за шлюзом 10.20.20.1. Проблема сразу на двух слоях: на SW-EDGE порт Fa0/1 выключен (shutdown) и не настроен как trunk для VLAN 20, а на Linux eth0.20 стоит слишком узкая маска /28 (не включает 10.20.20.20) и неверный default gateway 10.20.20.254. Диагностируйте обе стороны, почините SW-EDGE и gw-srv01, затем подтвердите связность не только ping, но и таблицами ARP/маршрутов и SSH к 10.20.20.20.',
    hint: 'Осмотрите Linux (ip a, ip r, ip neigh) и переключитесь на Cisco SW-EDGE (show interfaces status, show vlan brief). На SW-EDGE включите Fa0/1 (no shutdown), переведите в switchport mode trunk и разрешите VLAN 20. На Linux замените маску eth0.20 на 10.20.20.10/24 (удалив /28), задайте default via 10.20.20.1 dev eth0.20, затем проверьте ip neigh, ping 10.20.20.20, ping 10.99.20.5 и ssh netops@10.20.20.20.',
    referenceSolution: [
      '[gw-srv01] ip a && ip r && ip neigh',
      '[SW-EDGE] enable → show interfaces status → show vlan brief',
      '[SW-EDGE] conf t → interface FastEthernet0/1 → switchport mode trunk → switchport trunk allowed vlan 20 → no shutdown',
      '[gw-srv01] ip addr add 10.20.20.10/24 dev eth0.20 && ip addr del 10.20.20.10/28 dev eth0.20',
      '[gw-srv01] ip route replace default via 10.20.20.1 dev eth0.20',
      '[gw-srv01] ip neigh && ping -c 2 10.20.20.20 && ping -c 2 10.99.20.5 && ssh netops@10.20.20.20',
    ],
    suggestedCommands: [
      'ip a',
      'ip r',
      'ip neigh',
      'ip addr add 10.20.20.10/24 dev eth0.20',
      'ip addr del 10.20.20.10/28 dev eth0.20',
      'ip route replace default via 10.20.20.1 dev eth0.20',
      'ping -c 2 10.20.20.20',
      'ping -c 2 10.99.20.5',
      'ssh netops@10.20.20.20',
    ],
    peerTargets: {
      '10.20.20.1': { label: 'VLAN 20 Gateway', subnet: '10.20.20.0/24', vlanId: 20 },
      '10.20.20.20': { label: 'core-srv01 (SSH)', subnet: '10.20.20.0/24', vlanId: 20 },
      '10.99.20.5': { label: 'ops-monitor (routed)', subnet: '10.99.20.0/24', requiresGateway: true, gatewayIp: '10.20.20.1', vlanId: 20 },
    },
    initialState: () => ({
      hostname: 'gw-srv01',
      user: 'netops',
      groups: ['netops', 'sudo'],
      cwd: '/home/netops',
      vfs: {
        '/': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home': { kind: 'dir', owner: 'root', group: 'root', mode: '0755' },
        '/home/netops': { kind: 'dir', owner: 'netops', group: 'netops', mode: '0755' },
        '/home/netops/ticket-9-2.txt': {
          kind: 'file',
          owner: 'netops',
          group: 'netops',
          mode: '0644',
          content: 'Инцидент 9.2: gw-srv01 (VLAN 20, должен быть 10.20.20.10/24, шлюз 10.20.20.1) не видит core-srv01 (10.20.20.20 SSH :22) и 10.99.20.5 через SW-EDGE Fa0/1.',
        },
      },
      interfaces: [
        { name: 'lo', mac: '00:00:00:00:00:00', adminUp: true, ipv4: { address: '127.0.0.1', prefix: 8 }, mtu: 65536 },
        { name: 'eth0', mac: '52:54:00:92:01:10', adminUp: true, mtu: 1500 },
        {
          name: 'eth0.20',
          mac: '52:54:00:92:01:10',
          adminUp: true,
          parent: 'eth0',
          vlanId: 20,
          kind: 'vlan',
          allowMultipleIpv4: true,
          ipv4: { address: '10.20.20.10', prefix: 28 },
          mtu: 1500,
        },
      ],
      routes: [
        { destination: '10.20.20.0/28', dev: 'eth0.20', scope: 'link' },
        { destination: 'default', gateway: '10.20.20.254', dev: 'eth0.20' },
      ],
      services: [
        { name: 'sshd', description: 'OpenSSH Server', status: 'active', port: 22, proto: 'tcp' },
      ],
      logs: ['kernel: eth0: link is down (NO-CARRIER); ssh to 10.20.20.20 timed out'],
      flags: { readFiles: [], successfulPings: [] },
    }),
    goals: [
      {
        id: 'bridge-diagnose-both-sides',
        label: 'Проведена двусторонняя диагностика: интерфейсы/маршруты/ARP на Linux и состояние портов/VLAN на Cisco SW-EDGE',
        check: (s) => {
          const ran = s.flags.ranCommands ?? [];
          const linuxDiag = (ran.includes('ip-addr') || ran.includes('ip-link')) && ran.includes('ip-route') && ran.includes('ip-neigh');
          const ciscoDiag = ran.includes('cisco-diag');
          return linuxDiag && ciscoDiag;
        },
        failHint: (s) => {
          const ran = s.flags.ranCommands ?? [];
          const linuxDiag = (ran.includes('ip-addr') || ran.includes('ip-link')) && ran.includes('ip-route') && ran.includes('ip-neigh');
          const ciscoDiag = ran.includes('cisco-diag');
          if (linuxDiag && !ciscoDiag) {
            return 'Ловушка 1 (односторонняя диагностика): осмотрена только сторона Linux — переключитесь на консоль Cisco SW-EDGE и проверьте порты и VLAN.';
          }
          if (ciscoDiag && !linuxDiag) {
            return 'Ловушка 1 (односторонняя диагностика): осмотрена только сторона Cisco — проверьте интерфейсы, маршруты и таблицу соседей ARP на Linux.';
          }
          return undefined;
        },
      },
      {
        id: 'bridge-cisco-trunk-up',
        label: 'На Cisco SW-EDGE порт Fa0/1 поднят (no shutdown), переведён в trunk и пропускает VLAN 20',
        check: (_s, ext) => Boolean(ext && ext('10.20.20.20').ok),
        failHint: (s) => {
          if (isBridgeL3Ready(s).ready) {
            return 'Ловушка 1: сторона Linux уже исправлена, но порт Cisco SW-EDGE Fa0/1 всё ещё выключен или не пропускает VLAN 20 в режиме trunk.';
          }
          return undefined;
        },
      },
      {
        id: 'bridge-linux-l3-fixed',
        label: 'На Linux eth0.20 задана чистая маска 10.20.20.10/24 (без /28 и конфликтов IP) и шлюз 10.20.20.1',
        check: (s) => isBridgeL3Ready(s).ready,
        failHint: (s) => {
          const l3 = isBridgeL3Ready(s);
          if (l3.hasIpConflict) {
            return 'Ловушка 2 (конфликт адресов): на eth0.20 назначен адрес шлюза или целевого сервера (10.20.20.1 / 10.20.20.20).';
          }
          if (l3.hasStaleSlash28) {
            return 'Ловушка 2 (неверная маска): на eth0.20 осталась старая узкая маска /28 — удалите её, оставив только 10.20.20.10/24.';
          }
          if (!l3.hasSlash24) {
            return 'Ловушка 2 (неверная подсеть): на eth0.20 должен быть адрес 10.20.20.10/24.';
          }
          if (!l3.gwOk) {
            return 'Ловушка 2 (неверный шлюз): маршрут по умолчанию должен вести через 10.20.20.1 по интерфейсу eth0.20.';
          }
          return undefined;
        },
      },
      {
        id: 'bridge-verify-l2-l3-ssh',
        label: 'Подтверждена многоуровневая связность: ARP (REACHABLE), ping 10.20.20.20 и 10.99.20.5, доступ SSH к 10.20.20.20',
        check: (s, ext) => {
          const ran = s.flags.ranCommands ?? [];
          return Boolean(
            isBridgeL3Ready(s).ready &&
              ext &&
              ext('10.20.20.20').ok &&
              s.flags.successfulPings.includes('10.20.20.20') &&
              s.flags.successfulPings.includes('10.99.20.5') &&
              ran.includes('ip-neigh-reachable') &&
              ran.includes('ssh-verify:10.20.20.20')
          );
        },
        failHint: (s) => {
          const ran = s.flags.ranCommands ?? [];
          if (
            s.flags.successfulPings.includes('10.20.20.20') &&
            (!ran.includes('ip-neigh-reachable') || !ran.includes('ssh-verify:10.20.20.20') || !s.flags.successfulPings.includes('10.99.20.5'))
          ) {
            return 'Ловушка 3 (проверка только по ping): одного ping к 10.20.20.20 недостаточно — подтвердите таблицу ARP (REACHABLE), выход за шлюз к 10.99.20.5 и SSH-доступ к 10.20.20.20.';
          }
          return undefined;
        },
      },
    ],
  },
  LINUX_IPSEC_93_SCENARIO,
  LINUX_CAPSTONE_101_SCENARIO,
  LINUX_CAPSTONE_102_SCENARIO,
];


export function resolveLinuxScenarioByParam(param: string | null | undefined): LinuxScenarioSpec | undefined {
  const raw = param?.trim();
  if (!raw) return undefined;
  const lower = raw.toLowerCase();
  return (
    LINUX_SCENARIO_CATALOG.find((s) => s.id === raw || s.id.toLowerCase() === lower) ??
    LINUX_SCENARIO_CATALOG.find((s) => s.code === raw || s.code.toLowerCase() === lower) ??
    LINUX_SCENARIO_CATALOG.find((s) => s.aliases?.some((a) => a.toLowerCase() === lower))
  );
}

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
      failHint: passed ? undefined : g.failHint?.(state, externalReachable),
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
