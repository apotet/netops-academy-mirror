import type { LinuxExecResult, LinuxHostState } from './linuxEngine';

export const WEB101_CONF = '/etc/nginx/conf.d/web.conf';
export const WEB101_EDGE_IP = '10.20.10.10';
export const WEB101_CLIENT_IP = '10.20.10.50';
export const WEB101_APP_IP = '10.20.20.20';
export const WEB101_CLIENT_SUBNET = '10.20.10.0/24';
export const WEB101_SPOOL = '/var/cache/webapp/spool';
export const WEB101_BAD_CONF = 'server {\n    listen 80;\n    location / {\n        proxy_pass http://' + WEB101_APP_IP + ':9001;\n    }\n}\n';
export const WEB101_GOOD_CONF = WEB101_BAD_CONF.replace(':9001;', ':9000;');

export interface LinuxCapstone101State {
  spool: string[];
  appUp: boolean;
  appJournal: string[];
  firewallUp: boolean;
  rules: string[];
  nginxUp: boolean;
  nginxLoadedConf: string;
  testedConf?: string;
  loadedAfterTest?: boolean;
  checkedInodes?: boolean;
  checkedJournal?: boolean;
  verifiedClient?: boolean;
}
export function createWeb101State(): LinuxCapstone101State {
  return {
    spool: Array.from({ length: 8 }, (_, i) => 'retry-' + (i + 1) + '.tmp'),
    appUp: false,
    appJournal: ['webapp: failed to create /var/cache/webapp/spool/session.lock: No space left on device'],
    firewallUp: true, rules: [], nginxUp: true, nginxLoadedConf: WEB101_BAD_CONF,
  };
}
const free = (s: LinuxCapstone101State) => 8 - s.spool.length;
const restricted = (s: LinuxCapstone101State) => s.firewallUp && s.rules.includes(WEB101_CLIENT_SUBNET) && !s.rules.includes('Anywhere');
const reachable = (s: LinuxCapstone101State) => !s.firewallUp || s.rules.includes(WEB101_CLIENT_SUBNET) || s.rules.includes('Anywhere');
const ok = (stdout: string[] = []): LinuxExecResult => ({ stdout, stderr: [], exitCode: 0, mutated: false });
const error = (message: string, exitCode = 1): LinuxExecResult => ({ stdout: [], stderr: [message], exitCode, mutated: false });
const nginxUpstream = (content: string) => {
  const cleaned = content.split('\n').map(line => line.replace(/#.*/, '')).join('\n');
  const m = cleaned.match(/^\s*server\s*\{\s*listen\s+80\s*;\s*location\s+\/\s*\{\s*proxy_pass\s+http:\/\/(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})\s*;\s*}\s*}\s*$/);
  if (!m || m[1].split('.').some(x => Number(x)>255) || Number(m[2]) < 1 || Number(m[2]) > 65535) return undefined;
  return m[1]+':'+Number(m[2]);
};
const expectedUpstream = WEB101_APP_IP + ':9000';
const hasLink = (host: LinuxHostState, name: 'eth0' | 'eth1') =>
  host.interfaces.some(i => i.name === name && i.adminUp && i.carrierUp !== false);
export const web101BackendGoal = (h: LinuxHostState) => {
  const s = h.capstone101;
  return Boolean(s?.checkedInodes && s.checkedJournal && free(s) > 0 && s.appUp);
};
export const web101FirewallGoal = (h: LinuxHostState) => Boolean(h.capstone101 && restricted(h.capstone101));
export const web101NginxGoal = (h: LinuxHostState) => {
  const s = h.capstone101;
  return Boolean(s?.nginxUp && s.loadedAfterTest && s.nginxLoadedConf === h.vfs[WEB101_CONF]?.content && nginxUpstream(s.nginxLoadedConf) === expectedUpstream);
};
export const web101VerifiedGoal = (h: LinuxHostState) =>
  Boolean(h.capstone101?.verifiedClient && hasLink(h, 'eth0') && hasLink(h, 'eth1') && web101BackendGoal(h) && web101FirewallGoal(h) && web101NginxGoal(h));

function runBackend(s: LinuxCapstone101State, words: string[]): LinuxExecResult {
  const [cmd,...args] = words[0] === 'sudo' ? words.slice(1) : words;
  if (cmd === 'df' && (args[0] === '-i' || (args.length === 0 || args[0] === '-h'))) {
    if (args[0] === '-i') {
      s.checkedInodes = true;
      return ok(['Filesystem     Inodes IUsed IFree IUse% Mounted on', '/dev/vdb1         100    ' + (100-free(s)) + '     ' + free(s) + '  ' + (100-free(s)) + '% /var/cache/webapp']);
    }
    return ok(['Filesystem      Size  Used Avail Use% Mounted on','/dev/vdb1       4.0G  1.0G  3.0G  25% /var/cache/webapp']);
  }
  if (cmd === 'journalctl' && args[0] === '-u' && ['webapp.service','webapp'].includes(args[1])) {
    s.checkedJournal = true;
    return ok(s.appJournal.slice());
  }
  if (cmd === 'ls' && args.filter(x=>x!=='-l').join(' ') === WEB101_SPOOL) {
    return ok(s.spool.length ? [...s.spool] : ['total 0']);
  }
  if (cmd === 'rm') {
    const paths = args.filter(x=>x!=='--' && x!=='-f');
    if (!paths.length || paths.some(p => !p.startsWith(WEB101_SPOOL + '/') || !/^(?:\*|retry-[1-8])\.tmp$/.test(p.slice(WEB101_SPOOL.length+1)))) {
      return error('rm: в лаборатории доступны только подтверждённые временные файлы в spool');
    }
    const before = s.spool.length;
    s.spool = s.spool.filter(file=>!paths.includes(WEB101_SPOOL + '/*.tmp') && !paths.includes(WEB101_SPOOL + '/' + file));
    if (s.spool.length === before && !args.includes('-f')) return error('rm: no such file or directory');
    if (s.spool.length !== before) s.verifiedClient = false;
    return ok();
  }
  if ((cmd === 'touch' || cmd === 'truncate') && args.length === 1 && /^retry-[1-8]\.tmp$/.test(args[0].split('/').at(-1) ?? '') && args[0].startsWith(WEB101_SPOOL+'/')) {
    const file = args[0].split('/').at(-1)!;
    if (!s.spool.includes(file)) { s.spool.push(file); s.verifiedClient = false; }
    return ok();
  }
  if (cmd === 'systemctl' && args.length === 2 && ['webapp.service','webapp'].includes(args[1])) {
    const action = args[0];
    if (action === 'stop') { s.appUp = false; s.verifiedClient = false; return ok(); }
    if (action === 'restart' || action === 'start') {
      s.verifiedClient = false;
      s.appUp = free(s) > 0;
      if (!s.appUp) return error('Job for webapp.service failed: No space left on device');
      if (!s.appJournal.includes('webapp: listening on port 9000')) s.appJournal.push('webapp: listening on port 9000');
      return ok(['webapp.service: active (running)']);
    }
    if (action === 'status' || action === 'is-active') return s.appUp ? ok(['active (running)']) : error('webapp.service: failed',3);
  }
  return error('app-01: доступны df, journalctl, осмотр/очистка учебного spool и управление webapp.service',127);
}

function curlRequest(s: LinuxCapstone101State, args: string[], fromClient: boolean, frontendLink: boolean, backendLink: boolean): LinuxExecResult {
  const flagArgs = args.filter(a=>a.startsWith('-'));
  const urls = args.filter(a=>!a.startsWith('-'));
  if (urls.length !== 1 || flagArgs.some(a=>!/^-[isSf]+$/.test(a))) return error('curl: используйте адрес и параметры -i, -s, -S или -f',2);
  const addr = urls[0].replace(/^https?:\/\//, '');
  const flags = flagArgs.join('');
  const reply = (status: string, body: string) =>
    flags.includes('f') && Number.parseInt(status) >= 400 ? error('curl: (22) HTTP ' + status,22) :
      ok([...(flags.includes('i') ? ['HTTP/1.1 '+status, 'Content-Type: application/json', ''] : []), body]);
  if (!fromClient && (addr === WEB101_APP_IP + ':9000/health')) {
    if (!backendLink || !s.appUp) return error('curl: (7) Failed to connect to ' + WEB101_APP_IP + ' port 9000',7);
    return reply(free(s) ? '200 OK' : '503 Service Unavailable', free(s) ? '{"status":"ok","node":"app-01"}' : '{"status":"error","reason":"spool full"}');
  }
  const edgeUrls = [WEB101_EDGE_IP + '/health', WEB101_EDGE_IP + ':80/health'];
  if (!fromClient) edgeUrls.push('127.0.0.1/health','127.0.0.1:80/health','localhost/health','localhost:80/health');
  if (!edgeUrls.includes(addr)) return error('curl: адрес вне сценария',6);
  if (fromClient && (!reachable(s) || !frontendLink)) return error('curl: (28) Connection timed out',28);
  if (!s.nginxUp) return error('curl: (7) Failed to connect to edge-01 port 80',7);
  if (!backendLink || !s.appUp || nginxUpstream(s.nginxLoadedConf) !== expectedUpstream) return reply('502 Bad Gateway','{"status":"bad_gateway","upstream":"unreachable"}');
  if (!free(s)) return reply('503 Service Unavailable','{"status":"error","reason":"spool full"}');
  if (fromClient) s.verifiedClient = true;
  return reply('200 OK','{"status":"ok","path":"client → nginx → webapp"}');
}

export function runLinuxCapstone101(
  h: LinuxHostState, line: string, read: (p: string) => string | undefined,
): LinuxExecResult | undefined {
  const s = h.capstone101;
  if (!s) return undefined;
  // SSH command syntax parses only this finite set of virtual commands, not shell text.
  const words = line.match(/"[^"]*"|'[^']*'|\S+/g)?.map(w=>w.replace(/^(['"])(.*)\1$/, '$2')) ?? [];
  if (!words.length) return undefined;
  const frontendLink = hasLink(h, 'eth0');
  const backendLink = hasLink(h, 'eth1');
  const cmdWords = words[0] === 'sudo' ? words.slice(1) : words;
  const [cmd,...args] = cmdWords;
  if (cmd === 'ssh') {
    const node = args[0]?.replace(/^(?:netops|root)@/, '') ?? '';
    const remote = args.slice(1).length === 1 ? args[1].split(/\s+/) : args.slice(1);
    if (!['app-01',WEB101_APP_IP,'client-01',WEB101_CLIENT_IP].includes(node)) return error('ssh: узел вне учебной схемы',255);
    if (!remote.length) return error('Учебный SSH: добавьте команду после имени узла');
    if (node === 'app-01' || node === WEB101_APP_IP) {
      return backendLink ? runBackend(s,remote) : error('ssh: no route to host',255);
    }
    if (!frontendLink) return error('ssh: no route to host',255);
    if (remote[0] !== 'curl') return error('client-01: для проверки сервиса используйте curl',127);
    return curlRequest(s,remote.slice(1),true,frontendLink,backendLink);
  }
  if (cmd === 'curl') return curlRequest(s,args,false,frontendLink,backendLink);
  if (cmd === 'nginx') {
    if (args.join(' ') !== '-t') return error('nginx: поддерживается проверка конфигурации (-t)',2);
    const content = read(WEB101_CONF);
    s.testedConf = content && nginxUpstream(content) ? content : undefined;
    return s.testedConf ? ok(['nginx: configuration syntax is ok', 'nginx: configuration test is successful']) :
      error('nginx: [emerg] invalid or unreadable configuration in ' + WEB101_CONF);
  }
  if (cmd === 'systemctl' && /^nginx(?:\.service)?$/.test(args[1] ?? '')) {
    if (args[0] === 'status' || args[0] === 'is-active') return s.nginxUp ? ok(['nginx.service: active (running)']) : error('nginx.service: inactive',3);
    if (args[0] === 'stop') { s.nginxUp = false; s.verifiedClient = false; return ok(); }
    if (['start','restart','reload'].includes(args[0])) {
      const content = read(WEB101_CONF);
      if (!content || !nginxUpstream(content)) return error('nginx.service: проверка конфигурации не прошла');
      if (args[0] === 'reload' && !s.nginxUp) return error('nginx.service: inactive, cannot reload');
      s.nginxLoadedConf = content;
      s.loadedAfterTest = s.testedConf === content;
      s.nginxUp = true;
      s.verifiedClient = false;
      return ok(['nginx.service: configuration loaded']);
    }
    return error('systemctl: в этой лаборатории поддерживается управление nginx');
  }
  if (cmd === 'ufw') {
    if (args[0] === 'status') return ok([
      'Status: '+(s.firewallUp?'active':'inactive'), 'Default: deny (incoming), allow (outgoing)',
      ...(s.firewallUp ? s.rules.map((rule,i)=> (args.includes('numbered') ? '['+(i+1)+'] ' : '')+'80/tcp   ALLOW IN   '+rule) : []),
    ]);
    if (args.length === 1 && ['enable','disable'].includes(args[0])) {
      s.firewallUp = args[0] === 'enable'; s.verifiedClient = false;
      return ok(['Firewall is '+(s.firewallUp?'active':'inactive')]);
    }
    if (args[0] === 'delete' && args.length===2 && /^[1-9]\d*$/.test(args[1])) {
      const n = Number(args[1]);
      if (n > s.rules.length) return error('ERROR: Could not find rule');
      s.rules.splice(n-1,1); s.verifiedClient=false;
      return ok(['Rule deleted']);
    }
    const remove = args[0] === 'delete';
    const action = args.slice(remove ? 1 : 0).join(' ');
    const rule = action === 'allow 80/tcp' || action === 'allow 80' ? 'Anywhere' :
      action === 'allow from '+WEB101_CLIENT_SUBNET+' to any port 80 proto tcp' ? WEB101_CLIENT_SUBNET : undefined;
    if (!rule) return error('ufw: в сценарии проверяется входящий TCP-порт 80');
    if (remove) s.rules = s.rules.filter(r=>r!==rule);
    else if (!s.rules.includes(rule)) s.rules.push(rule);
    s.verifiedClient = false;
    return ok([remove?'Rule deleted':'Rule added']);
  }
  return undefined;
}
