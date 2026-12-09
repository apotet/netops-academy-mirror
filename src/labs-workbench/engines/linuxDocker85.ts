import type { LinuxExecResult } from './linuxEngine';

const NAME = 'api-svc';
const IMAGE = 'netops/api:1.2';
const VOLUME = 'api-data';
type Container = { id: number; name: string; hostPort?: number; containerPort?: number; mode?: string; mount?: string; running: boolean; detached: boolean };
export type LinuxDocker85State = {
  containers: Container[];
  volumes: string[];
  nextId: number;
  sawInitialStatus?: boolean;
  sawInitialLogs?: boolean;
  removedInitial?: boolean;
  psVerified?: number;
  healthVerified?: number;
};

export function initialDocker85(): LinuxDocker85State {
  return {
    containers: [{id: 1, name: NAME, hostPort: 8081, containerPort: 8080, running: false, detached: true}],
    volumes: [VOLUME],
    nextId: 2,
  };
}

export function docker85Ready(s?: LinuxDocker85State): Container | undefined {
  return s?.containers.find(c => c.name === NAME && c.id !== 1 && c.running && c.detached &&
    c.hostPort === 8080 && c.containerPort === 8080 && c.mode === 'prod' && c.mount === VOLUME);
}

function storage(c: Container) { return c.mount ?? 'ephemeral'; }

export function runLinuxDocker85(s: LinuxDocker85State, line: string): Omit<LinuxExecResult, 'mutated'> | undefined {
  if (!/^(docker|curl)(?=\s|$)/.test(line)) return undefined;
  const ok = (...stdout: string[]) => ({stdout, stderr: [], exitCode: 0});
  const error = (message: string, exitCode = 1) => ({stdout: [], stderr: [message], exitCode});
  const [cmd, sub, ...tail] = line.match(/"[^"]*"|'[^']*'|[^\s"']+/g)?.map(x => x.replace(/^['"]|['"]$/g, '')) ?? [];
  if (cmd === 'curl') {
    const args = [sub, ...tail];
    const urls = args.filter(a => a && !a.startsWith('-'));
    if (urls.length !== 1) return error('curl: specify exactly one simulated health URL', 2);
    const [url] = urls;
    if (args.some(a => a?.startsWith('-') && !/^-[siSfv]+$/.test(a))) return error('curl: unsupported option in this lab', 2);
    const match = url.match(/^(?:http:\/\/)?(?:127\.0\.0\.1|localhost):(\d+)\/health$/);
    if (!match) return error('curl: (7) Failed to connect: no such simulated endpoint', 7);
    const c = s.containers.find(c => c.running && c.hostPort === Number(match[1]) && c.containerPort === 8080);
    if (!c) return error('curl: (7) Failed to connect: Connection refused', 7);
    if (docker85Ready(s)?.id === c.id) s.healthVerified = c.id;
    return ok(...(args.some(a => a?.startsWith('-') && a.includes('i')) ? ['HTTP/1.1 200 OK', 'Content-Type: application/json', ''] : []),
      JSON.stringify({status: 'ok', mode: c.mode, storage: storage(c)}));
  }
  if (sub === 'ps') {
    if (tail.some(a => a !== '-a' && a !== '--all')) return error('docker ps: use -a to see stopped containers');
    const all = tail.length > 0;
    if (all && s.containers.some(c => c.id === 1)) s.sawInitialStatus = true;
    const ready = docker85Ready(s);
    if (!all && ready) s.psVerified = ready.id;
    return ok('CONTAINER ID    IMAGE          STATUS        PORTS                      NAMES',
      ...s.containers.filter(c => all || c.running).map(c =>
        `${String(c.id).padStart(12, '0')}    ${IMAGE}    ${c.running ? 'Up' : 'Exited (1)'}    ${c.running && c.hostPort ? `0.0.0.0:${c.hostPort}->${c.containerPort}/tcp` : ''}    ${c.name}`));
  }
  if (sub === 'volume' && tail.join(' ') === 'ls') return ok('DRIVER    VOLUME NAME', ...s.volumes.map(v => 'local     ' + v));
  if (sub === 'logs' || sub === 'inspect') {
    const c = s.containers.find(c => c.name === tail[0]);
    if (tail.length !== 1 || !c) return error('Error: No such container: ' + (tail[0] ?? ''));
    if (sub === 'inspect') return ok(JSON.stringify([{
      Name: '/' + c.name, Config: {Image: IMAGE, Env: c.mode === undefined ? [] : ['APP_MODE=' + c.mode]},
      State: {Status: c.running ? 'running' : 'exited', ExitCode: c.running ? 0 : 1},
      HostConfig: {PortBindings: c.hostPort ? {[c.containerPort + '/tcp']: [{HostIp: '0.0.0.0', HostPort: String(c.hostPort)}]} : {}},
      Mounts: c.mount ? [{Type: 'volume', Name: c.mount, Destination: '/data'}] : [],
    }], null, 2));
    if (c.id === 1) s.sawInitialLogs = true;
    return ok(...(c.running ? ['API listening on :8080'] : ['FATAL: missing required env APP_MODE=prod']),
      ...(c.mount ? [] : ['WARN: no volume mounted at /data; data will not persist']));
  }
  if (sub === 'rm') {
    const force = tail.includes('-f') || tail.includes('--force');
    const names = tail.filter(a => a !== '-f' && a !== '--force');
    const c = s.containers.find(c => c.name === names[0]);
    if (!c || names.length !== 1) return error('Error: No such container: ' + (names[0] ?? ''));
    if (c.running && !force) return error('Error: container is running; use -f to remove it');
    s.containers = s.containers.filter(item => item.id !== c.id);
    if (c.id === 1) s.removedInitial = true;
    return ok(c.name);
  }
  if (sub === 'run') {
    let name = '', mode: string | undefined, mount: string | undefined, detached = false;
    let hostPort: number | undefined, containerPort: number | undefined;
    let image = '';
    for (let i = 0; i < tail.length; i++) {
      const [key, ...attached] = tail[i].split('=');
      const arg = () => attached.length ? attached.join('=') : tail[++i];
      if (['-d', '--detach'].includes(key) && !attached.length) detached = true;
      else if (key === '--name') name = arg() ?? '';
      else if (key === '-p' || key === '--publish') {
        const m = arg()?.match(/^(?:0\.0\.0\.0:)?(\d+):(\d+)(?:\/tcp)?$/);
        if (!m || [m[1], m[2]].some(v => +v < 1 || +v > 65535)) return error('docker: invalid publish specification', 125);
        hostPort = Number(m[1]); containerPort = Number(m[2]);
      } else if (key === '-e' || key === '--env') {
        const v = arg(); if (!v) return error('docker: missing environment argument', 125);
        if (v.startsWith('APP_MODE=')) mode = v.slice(9);
      } else if (key === '-v' || key === '--volume') {
        const v = arg(); const m = v?.match(/^([\w.-]+):\/data(?::rw)?$/);
        if (!m) return error('docker: use a named volume for /data in this lab', 125);
        mount = m[1];
      } else if (tail[i].startsWith('-') || image) return error('docker: unsupported run argument: ' + tail[i], 125);
      else image = tail[i];
    }
    if (!/^[a-zA-Z0-9][\w.-]*$/.test(name) || image !== IMAGE) return error('docker: specify a container name and image ' + IMAGE, 125);
    if (s.containers.some(c => c.name === name)) return error(`Conflict. The container name "/${name}" is already in use`, 125);
    if (hostPort && s.containers.some(c => c.running && c.hostPort === hostPort)) return error('docker: port is already allocated', 125);
    if (mount && !s.volumes.includes(mount)) s.volumes.push(mount);
    const c = {id:s.nextId++, name, mode, mount, hostPort, containerPort, detached, running: mode === 'prod'};
    s.containers.push(c);
    if (detached) return ok(String(c.id).padStart(12, '0'));
    return c.running ? ok('API listening on :8080 (foreground; lab console remains available)') : error('FATAL: missing required env APP_MODE=prod');
  }
  return error('docker: supported commands in this lab: ps, logs, inspect, rm, run, volume ls', 125);
}
