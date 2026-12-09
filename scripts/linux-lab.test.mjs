import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: `
      export {
        LINUX_LAB_ADAPTER_REF,
        LINUX_SCENARIO_CATALOG,
        LINUX_TRACKS,
        buildLinuxObservation,
        buildLinuxSnapshot,
        evaluateStrongSwanLocal,
        executeLinuxCommand,
        resolveLinuxScenarioByParam,
      } from './src/labs-workbench/engines/linuxEngine.ts';
      export { measureJsonStateBudget } from './src/labs-workbench/core/labCoreContract.ts';
      export { buildLinuxTaskSteps } from './src/labs-workbench/components/linuxTaskSteps.ts';
      export { buildLinuxScenarioTopology } from './src/labs-workbench/engines/ciscoBridge.ts';
      export { createCapstone102SwitchState, evaluateCapstone102Path, recordCapstone102SwitchStep } from './src/labs-workbench/engines/linuxCapstone102.ts';
      export { LabEngine } from './src/cli-lab/engine/LabEngine.ts';
      export { ciscoIosCommands } from './src/cli-lab/vendors/cisco-ios/commands.ts';
      export { ciscoIosProfile } from './src/cli-lab/vendors/cisco-ios/profile.ts';
    `,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
});
const {
  LINUX_LAB_ADAPTER_REF,
  LINUX_SCENARIO_CATALOG,
  LINUX_TRACKS,
  buildLinuxObservation,
  buildLinuxSnapshot,
  evaluateStrongSwanLocal,
  executeLinuxCommand,
  resolveLinuxScenarioByParam,
  measureJsonStateBudget,
  buildLinuxTaskSteps,
  buildLinuxScenarioTopology,
  createCapstone102SwitchState,
  evaluateCapstone102Path,
  recordCapstone102SwitchStep,
  LabEngine,
  ciscoIosCommands,
  ciscoIosProfile,
} = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

// 1. Existing iproute2 network stack checks
const routing = LINUX_SCENARIO_CATALOG.find(({ id }) => id === 'linux-net-interface-routing');
{
  let state = routing.initialState();
  state.routes.unshift({ destination: 'default', gateway: '10.10.20.2', dev: 'eth0' });
  const run = (command) => {
    const { nextState, result } = executeLinuxCommand(state, command);
    assert.equal(result.exitCode, 0, command);
    state = nextState;
  };
  const reject = (command) => {
    const { nextState, result } = executeLinuxCommand(state, command);
    assert.notEqual(result.exitCode, 0, command);
    assert.deepEqual(nextState, state, command + ' must preserve network configuration');
  };

  reject('ip route add default via 10.10.20.1 dev eth0');
  reject('ip route replace default via 10.10.20.1 dev missing');
  reject('ip route replace default via 10.10..1 dev eth0');
  run('ip route replace default via 10.10.20.1 dev eth0');
  run('ip route replace default via 10.10.20.1 dev eth0');
  assert.deepEqual(state.routes, [
    { destination: 'default', gateway: '10.10.20.1', dev: 'eth0' },
    { destination: '10.10.20.16/28', dev: 'eth0', scope: 'link' },
  ]);
  state.routes.push({ destination: '198.51.100.0/24', dev: 'eth0', scope: 'link' });
  reject('ip addr add 10.10.20.25/24 dev eth0');
  reject('ip addr del 10.10.20.25/24 dev eth0');
  run('ip addr replace 10.10.20.25/24 dev eth0');
  assert.deepEqual(state.interfaces.find(({ name }) => name === 'eth0').ipv4, { address: '10.10.20.25', prefix: 24 });
  assert(!state.routes.some(({ destination }) => destination === '10.10.20.16/28'));
  assert(state.routes.some(({ destination }) => destination === '10.10.20.0/24'));
  run('ip addr del 10.10.20.25/24 dev eth0');
  assert(!state.interfaces.find(({ name }) => name === 'eth0').ipv4);
  assert.deepEqual(state.routes.map(({ destination }) => destination), ['default', '198.51.100.0/24']);
}
console.log('PASS: route replace, add conflict, and targeted IPv4 replace/delete');

// 2. POSIX VFS adapter v2 extensions: cp, mv, rm, head, tail, echo >>, ls dotfiles, find -name, grep flags
{
  const introFiles = LINUX_SCENARIO_CATALOG.find(({ id }) => id === 'linux-intro-mkdir-echo');
  let state = introFiles.initialState();
  const run = (command) => {
    const out = executeLinuxCommand(state, command);
    assert.equal(out.result.exitCode, 0, `${command}: ${out.result.stderr.join('; ')}`);
    state = out.nextState;
    return out.result;
  };
  const fail = (command) => {
    const out = executeLinuxCommand(state, command);
    assert.notEqual(out.result.exitCode, 0, `Expected failure for: ${command}`);
    return out.result;
  };

  run('mkdir -p work/sub');
  run('touch work/sub/data.txt');
  run('echo "line1" > work/sub/data.txt');
  run('echo "line2" >> work/sub/data.txt');
  run('echo "line3" >> work/sub/data.txt');
  run('echo "line4" >> work/sub/data.txt');
  assert.equal(state.vfs['/home/student/work/sub/data.txt'].content, 'line1\nline2\nline3\nline4');

  // head & tail standalone + piped
  assert.deepEqual(run('head -n 2 work/sub/data.txt').stdout, ['line1', 'line2']);
  assert.deepEqual(run('tail -n 2 work/sub/data.txt').stdout, ['line3', 'line4']);
  assert.deepEqual(run('cat work/sub/data.txt | head -n 1').stdout, ['line1']);
  assert.deepEqual(run('cat work/sub/data.txt | tail -n 1').stdout, ['line4']);

  // cp file & cp -r dir
  run('cp work/sub/data.txt work/copy.txt');
  assert.equal(state.vfs['/home/student/work/copy.txt'].content, 'line1\nline2\nline3\nline4');
  fail('cp work work-backup');
  run('cp -r work work-backup');
  assert.equal(state.vfs['/home/student/work-backup/sub/data.txt'].content, 'line1\nline2\nline3\nline4');

  // mv file & mv dir
  run('mv work/copy.txt work/renamed.txt');
  assert(!state.vfs['/home/student/work/copy.txt']);
  assert.equal(state.vfs['/home/student/work/renamed.txt'].content, 'line1\nline2\nline3\nline4');
  run('mv work-backup archive-work');
  assert(!state.vfs['/home/student/work-backup']);
  assert.equal(state.vfs['/home/student/archive-work/sub/data.txt'].content, 'line1\nline2\nline3\nline4');

  // rm file & rm -r dir & safety guards
  run('rm work/renamed.txt');
  assert(!state.vfs['/home/student/work/renamed.txt']);
  fail('rm archive-work');
  fail('rm -rf /');
  run('rm -r archive-work');
  assert(!state.vfs['/home/student/archive-work']);
  assert(!state.vfs['/home/student/archive-work/sub/data.txt']);
  run('rm -rf does-not-exist');

  // ls hides dotfiles unless -a is passed
  const cdHidden = LINUX_SCENARIO_CATALOG.find(({ id }) => id === 'linux-intro-cd-hidden');
  let hState = cdHidden.initialState();
  hState = executeLinuxCommand(hState, 'cd workspace').nextState;
  const plainLs = executeLinuxCommand(hState, 'ls').result.stdout.join(' ');
  assert(!plainLs.includes('.env.hint'), 'Plain ls must hide dotfiles');
  const allLs = executeLinuxCommand(hState, 'ls -la').result.stdout.join('\n');
  assert(allLs.includes('.env.hint'), 'ls -la must reveal hidden dotfiles');

  // pipe cat | grep also satisfies 0.3 log reading + ERROR filtering
  const findGrep = LINUX_SCENARIO_CATALOG.find(({ id }) => id === 'linux-intro-find-grep');
  let fgState = findGrep.initialState();
  fgState = executeLinuxCommand(fgState, 'find /var/log -name "*.log"').nextState;
  const piped = executeLinuxCommand(fgState, 'cat /var/log/netops/app-incident.log | grep ERROR');
  assert.equal(piped.result.exitCode, 0);
  assert.equal(piped.result.stdout.length, 2);
  fgState = piped.nextState;
  assert(findGrep.goals.every((g) => g.check(fgState)), '0.3 must pass with piped cat | grep ERROR');
}
console.log('PASS: POSIX VFS commands (cp, mv, rm, head, tail, echo >>, ls -la dotfiles, find -name, grep/pipe)');

// 3. Explicit PASS & FAIL checks for Stage 2 labs (2.1, 2.2, 3.1, 3.2)
{
  const checkPassed = (sc, s) => sc.goals.every((g) => g.check(s));

  // 2.1 · Процессы, порты и статус сервиса
  const s21 = LINUX_SCENARIO_CATALOG.find(({ id }) => id === 'linux-svc-ps-ss-start');
  {
    let st = s21.initialState();
    // FAIL: starting unknown service fails, and starting without inspection doesn't complete all goals
    const bad = executeLinuxCommand(st, 'systemctl start ghost-svc');
    assert.notEqual(bad.result.exitCode, 0, '2.1 FAIL: unknown service must fail');
    st = executeLinuxCommand(st, 'systemctl start node-exporter').nextState;
    assert(!checkPassed(s21, st), '2.1 FAIL: starting without ps/ss/status must not pass all goals');
    // PASS: inspect ps, ss, systemctl status -> port 9100 active
    st = executeLinuxCommand(st, 'ps aux').nextState;
    const ssOut = executeLinuxCommand(st, 'ss -tulpn');
    st = ssOut.nextState;
    assert(ssOut.result.stdout.join('\n').includes(':9100'), '2.1 PASS: ss -tulpn must show :9100');
    st = executeLinuxCommand(st, 'systemctl status node-exporter').nextState;
    assert(checkPassed(s21, st), '2.1 PASS: all 4 goals must pass');
  }

  // 2.2 · Диагностика сервиса по логам
  const s22 = LINUX_SCENARIO_CATALOG.find(({ id }) => id === 'linux-svc-log-diagnose');
  {
    let st = s22.initialState();
    // FAIL: restarting before creating /var/lib/netops-worker must fail and keep service failed
    const premature = executeLinuxCommand(st, 'systemctl restart netops-worker');
    assert.notEqual(premature.result.exitCode, 0, '2.2 FAIL: restart without runtime dir must fail');
    assert.equal(
      premature.nextState.services.find((svc) => svc.name === 'netops-worker').status,
      'failed',
      '2.2 FAIL: service stays failed'
    );
    assert(!checkPassed(s22, premature.nextState), '2.2 FAIL: goals remain incomplete');
    // PASS with systemctl start as well as restart
    let stStart = s22.initialState();
    stStart = executeLinuxCommand(stStart, 'tail -n 5 /var/log/netops/worker.log').nextState;
    stStart = executeLinuxCommand(stStart, 'grep ERROR /var/log/netops/worker.log').nextState;
    stStart = executeLinuxCommand(stStart, 'mkdir /var/lib/netops-worker').nextState;
    const okStart = executeLinuxCommand(stStart, 'systemctl start netops-worker');
    assert.equal(okStart.result.exitCode, 0, '2.2 PASS: start after mkdir must succeed');
    assert(checkPassed(s22, okStart.nextState), '2.2 PASS: start must also satisfy all 4 goals');

    // PASS: read tail + grep ERROR + mkdir + restart
    st = executeLinuxCommand(st, 'tail -n 5 /var/log/netops/worker.log').nextState;
    const grepRes = executeLinuxCommand(st, 'grep ERROR /var/log/netops/worker.log');
    assert.equal(grepRes.result.exitCode, 0);
    st = grepRes.nextState;
    st = executeLinuxCommand(st, 'mkdir /var/lib/netops-worker').nextState;
    const okRestart = executeLinuxCommand(st, 'systemctl restart netops-worker');
    assert.equal(okRestart.result.exitCode, 0, '2.2 PASS: restart after mkdir must succeed');
    st = okRestart.nextState;
    assert(checkPassed(s22, st), '2.2 PASS: all 4 goals must pass');
  }

  // 3.1 · Осмотр сети без изменений
  const s31 = LINUX_SCENARIO_CATALOG.find(({ id }) => id === 'linux-net-readonly-inspect');
  {
    let st = s31.initialState();
    // FAIL: pinging unreachable IP fails and doesn't pass
    const badPing = executeLinuxCommand(st, 'ping 10.99.99.99', { peerTargets: s31.peerTargets });
    assert.notEqual(badPing.result.exitCode, 0, '3.1 FAIL: unreachable host must fail ping');
    assert(!checkPassed(s31, badPing.nextState), '3.1 FAIL: goals incomplete without ip a / ip r / gw ping');
    // PASS: ip a + ip r + ping 10.20.0.1
    st = executeLinuxCommand(st, 'ip a').nextState;
    st = executeLinuxCommand(st, 'ip r').nextState;
    const gwPing = executeLinuxCommand(st, 'ping 10.20.0.1', { peerTargets: s31.peerTargets });
    assert.equal(gwPing.result.exitCode, 0, '3.1 PASS: ping 10.20.0.1 must succeed');
    st = gwPing.nextState;
    assert(checkPassed(s31, st), '3.1 PASS: all 3 goals must pass');
  }

  // 3.2 · Поднятие интерфейса и настройка IP
  const s32 = LINUX_SCENARIO_CATALOG.find(({ id }) => id === 'linux-net-link-ip-gw');
  {
    let st = s32.initialState();
    // FAIL 1: ping while eth0 DOWN
    const downPing = executeLinuxCommand(st, 'ping 10.20.0.1', { peerTargets: s32.peerTargets });
    assert.notEqual(downPing.result.exitCode, 0, '3.2 FAIL: ping while eth0 DOWN must fail');
    // FAIL 2: bring eth0 UP but keep wrong /28 mask -> ping to 10.20.0.1 still outside 10.20.0.16/28!
    st = executeLinuxCommand(st, 'ip link set eth0 up').nextState;
    const wrongMaskPing = executeLinuxCommand(st, 'ping 10.20.0.1', { peerTargets: s32.peerTargets });
    assert.notEqual(wrongMaskPing.result.exitCode, 0, '3.2 FAIL: ping with wrong /28 mask must fail');
    assert(!checkPassed(s32, st), '3.2 FAIL: wrong mask must not pass');
    // PASS: replace with /24 and ping gateway
    st = executeLinuxCommand(st, 'ip addr replace 10.20.0.25/24 dev eth0').nextState;
    const okPing = executeLinuxCommand(st, 'ping 10.20.0.1', { peerTargets: s32.peerTargets });
    assert.equal(okPing.result.exitCode, 0, '3.2 PASS: ping 10.20.0.1 after /24 replace must succeed');
    st = okPing.nextState;
    assert(checkPassed(s32, st), '3.2 PASS: all 3 goals must pass');
  }
}
console.log('PASS: Stage 2 PASS & FAIL checks for 2.1, 2.2, 3.1, 3.2');

// 4. Audit Hardening Negative Tests (all 9 audit items)
{
  const byId = (id) => LINUX_SCENARIO_CATALOG.find((s) => s.id === id);
  const allGoalsPass = (sc, st, ext) => sc.goals.every((g) => g.check(st, ext));

  // Audit #1: 0.3 & 2.2 — grep -v ERROR must NOT pass (and wrong file must NOT pass)
  {
    const s03 = byId('linux-intro-find-grep');
    let st = s03.initialState();
    st = executeLinuxCommand(st, 'find /var/log -name "*.log"').nextState;
    const inv = executeLinuxCommand(st, 'grep -v ERROR /var/log/netops/app-incident.log');
    assert.equal(inv.result.exitCode, 0);
    st = inv.nextState;
    assert(!allGoalsPass(s03, st), 'Audit #1: 0.3 grep -v ERROR must FAIL');

    let stPipe = s03.initialState();
    stPipe = executeLinuxCommand(stPipe, 'find /var/log -name "*.log"').nextState;
    stPipe = executeLinuxCommand(stPipe, 'cat /var/log/netops/app-incident.log | grep -v ERROR').nextState;
    assert(!allGoalsPass(s03, stPipe), 'Audit #1: 0.3 piped grep -v ERROR must FAIL');

    let stWrongFile = s03.initialState();
    stWrongFile = executeLinuxCommand(stWrongFile, 'find /var/log -name "*.log"').nextState;
    stWrongFile = executeLinuxCommand(stWrongFile, 'grep ERROR /var/log/netops/health.log').nextState;
    assert(!allGoalsPass(s03, stWrongFile), 'Audit #1: 0.3 grep ERROR on wrong file must FAIL');

    const s22 = byId('linux-svc-log-diagnose');
    let st22 = s22.initialState();
    st22 = executeLinuxCommand(st22, 'tail -n 5 /var/log/netops/worker.log').nextState;
    st22 = executeLinuxCommand(st22, 'grep -v ERROR /var/log/netops/worker.log').nextState;
    st22 = executeLinuxCommand(st22, 'mkdir /var/lib/netops-worker').nextState;
    st22 = executeLinuxCommand(st22, 'systemctl restart netops-worker').nextState;
    assert(!allGoalsPass(s22, st22), 'Audit #1: 2.2 grep -v ERROR must FAIL');
  }
  console.log('PASS [Audit #1]: 0.3 & 2.2 reject grep -v ERROR and wrong-file grep');

  // Audit #2: 0.4 — reversed line order fails, missing touch fails
  {
    const s04 = byId('linux-intro-mkdir-echo');
    let stRev = s04.initialState();
    stRev = executeLinuxCommand(stRev, 'mkdir -p shift/notes').nextState;
    stRev = executeLinuxCommand(stRev, 'touch shift/notes/handover.txt').nextState;
    stRev = executeLinuxCommand(stRev, 'echo "STATUS=READY" > shift/notes/handover.txt').nextState;
    stRev = executeLinuxCommand(stRev, 'echo "SHIFT=DAY" >> shift/notes/handover.txt').nextState;
    assert(!allGoalsPass(s04, stRev), 'Audit #2: 0.4 reversed lines (STATUS=READY then SHIFT=DAY) must FAIL');

    let stNoTouch = s04.initialState();
    stNoTouch = executeLinuxCommand(stNoTouch, 'mkdir -p shift/notes').nextState;
    stNoTouch = executeLinuxCommand(stNoTouch, 'echo "SHIFT=DAY" > shift/notes/handover.txt').nextState;
    stNoTouch = executeLinuxCommand(stNoTouch, 'echo "STATUS=READY" >> shift/notes/handover.txt').nextState;
    assert(!allGoalsPass(s04, stNoTouch), 'Audit #2: 0.4 without touch must FAIL');
  }
  console.log('PASS [Audit #2]: 0.4 enforces exact line order and explicit touch');

  // Audit #3: 1.1 — chmod 0777 deploy.env must FAIL
  {
    const s11 = byId('linux-perm-file-chmod');
    let st = s11.initialState();
    st = executeLinuxCommand(st, 'ls -l deploy.env').nextState;
    st = executeLinuxCommand(st, 'chmod 0777 deploy.env').nextState;
    st = executeLinuxCommand(st, 'cat deploy.env').nextState;
    assert(!allGoalsPass(s11, st), 'Audit #3: 1.1 chmod 0777 deploy.env must FAIL');
    assert.equal(s11.goals.find((g) => g.id === 'deploy-env-readable').check(st), false);
    assert.equal(s11.goals.find((g) => g.id === 'deploy-env-read').check(st), false);
  }
  console.log('PASS [Audit #3]: 1.1 rejects chmod 0777 (requires exact 0600)');

  // Audit #4: 2.1 — ss -tulpn only BEFORE starting node-exporter must FAIL
  {
    const s21 = byId('linux-svc-ps-ss-start');
    let st = s21.initialState();
    st = executeLinuxCommand(st, 'ps aux').nextState;
    st = executeLinuxCommand(st, 'ss -tulpn').nextState;
    st = executeLinuxCommand(st, 'systemctl status node-exporter').nextState;
    st = executeLinuxCommand(st, 'systemctl start node-exporter').nextState;
    assert(!allGoalsPass(s21, st), 'Audit #4: 2.1 ss -tulpn before start must FAIL');
    assert.equal(s21.goals.find((g) => g.id === 'svc-check-ss').check(st), false);
    // Running ss -tulpn AFTER service is active passes
    st = executeLinuxCommand(st, 'ss -tulpn').nextState;
    assert(allGoalsPass(s21, st), 'Audit #4: 2.1 ss -tulpn after start must PASS');
  }
  console.log('PASS [Audit #4]: 2.1 requires ss -tulpn AFTER node-exporter is listening on :9100');

  // Audit #5: 2.3 — 0640 with wrong owner student:student must FAIL both systemctl start and goals
  {
    const s23 = byId('linux-systemd-service-incident');
    let st = s23.initialState();
    st = executeLinuxCommand(st, 'chmod 0640 /etc/netops/api.conf').nextState;
    st = executeLinuxCommand(st, 'chown student:student /etc/netops/api.conf').nextState;
    const startFail = executeLinuxCommand(st, 'systemctl start netops-api');
    assert.notEqual(startFail.result.exitCode, 0, 'Audit #5: 2.3 systemctl start with student:student must FAIL');
    assert(!allGoalsPass(s23, startFail.nextState), 'Audit #5: 2.3 wrong owner must FAIL goals');
    // Even if started properly first, changing owner afterwards drops goal
    let st2 = s23.initialState();
    st2 = executeLinuxCommand(st2, 'chmod 0640 /etc/netops/api.conf').nextState;
    st2 = executeLinuxCommand(st2, 'systemctl start netops-api').nextState;
    assert(allGoalsPass(s23, st2), 'Audit #5: 2.3 with 0640 root:netops passes');
    st2 = executeLinuxCommand(st2, 'chown student:student /etc/netops/api.conf').nextState;
    assert(!allGoalsPass(s23, st2), 'Audit #5: 2.3 chown student:student after start must drop pass');
  }
  console.log('PASS [Audit #5]: 2.3 enforces 0640 AND root:netops in both systemctl and goals');

  // Audit #6: 3.1 — mutating network or bringing eth0 down after ping drops pass
  {
    const s31 = byId('linux-net-readonly-inspect');
    let st = s31.initialState();
    st = executeLinuxCommand(st, 'ip a').nextState;
    st = executeLinuxCommand(st, 'ip r').nextState;
    st = executeLinuxCommand(st, 'ping 10.20.0.1', { peerTargets: s31.peerTargets }).nextState;
    assert(allGoalsPass(s31, st), 'Audit #6: 3.1 clean inspect passes');
    const stDown = executeLinuxCommand(st, 'ip link set eth0 down').nextState;
    assert(!allGoalsPass(s31, stDown), 'Audit #6: 3.1 ip link set eth0 down after ping must FAIL');
    const stDelRoute = executeLinuxCommand(st, 'ip route del default').nextState;
    assert(!allGoalsPass(s31, stDelRoute), 'Audit #6: 3.1 ip route del default after ping must FAIL');
  }
  console.log('PASS [Audit #6]: 3.1 drops pass on eth0 down or route/IP mutation after ping');

  // Audit #7: 3.3 — starting /28 genuinely breaks ping to 10.10.20.1, and default via dev lo fails
  {
    const s33 = byId('linux-net-interface-routing');
    let st = s33.initialState();
    assert.equal(st.interfaces.find((i) => i.name === 'eth0').ipv4.address, '10.10.20.25');
    assert.equal(st.interfaces.find((i) => i.name === 'eth0').ipv4.prefix, 28);
    st = executeLinuxCommand(st, 'ip link set eth0 up').nextState;
    // Starting /28 (10.10.20.16/28) must NOT reach gateway 10.10.20.1
    const gwPingWrongMask = executeLinuxCommand(st, 'ping 10.10.20.1', { peerTargets: s33.peerTargets });
    assert.notEqual(gwPingWrongMask.result.exitCode, 0, 'Audit #7: 3.3 starting /28 must fail ping to 10.10.20.1');
    // Fix mask to /24, then add bogus default route via dev lo
    st = executeLinuxCommand(st, 'ip addr replace 10.10.20.25/24 dev eth0').nextState;
    st = executeLinuxCommand(st, 'ip route replace default via 10.10.20.1 dev lo').nextState;
    const pingViaLo = executeLinuxCommand(st, 'ping 10.99.0.5', { peerTargets: s33.peerTargets });
    assert.notEqual(pingViaLo.result.exitCode, 0, 'Audit #7: 3.3 default via dev lo must fail ping to 10.99.0.5');
    assert.equal(s33.goals.find((g) => g.id === 'default-route').check(pingViaLo.nextState), false, 'Audit #7: default-route goal rejects dev lo');
    assert(!allGoalsPass(s33, pingViaLo.nextState), 'Audit #7: 3.3 default via dev lo must FAIL');
  }
  console.log('PASS [Audit #7]: 3.3 starting 10.10.20.25/28 blocks GW ping & rejects default via dev lo');

  // Audit #8: 4.1 — alien L3 subnet fails ping; SW1 shutdown after 2/2 drops pass immediately
  {
    const s41 = byId('linux-cross-topology-vlan');
    const sw = makeLinkedSwitch();
    const evalSw = (target) => {
      const ports = sw.getState().devices.sw1.interfaces;
      const ok = target === '10.10.10.20' && ['FastEthernet0/1', 'FastEthernet0/2'].every((name) =>
        ports[name].adminUp && ports[name].switchport.mode === 'access' && ports[name].switchport.accessVlan === 10);
      return { ok, detail: 'SW1 access VLAN 10' };
    };
    // Configure SW1 VLAN 10 first
    for (const cmd of ['enable', 'configure terminal', 'interface fa0/1', 'switchport access vlan 10', 'end']) {
      assert(!sw.execute(cmd).error, cmd);
    }
    // Alien L3 subnet on app-01 (even with eth0 UP and SW1 VLAN 10 UP) must FAIL ping
    let stAlien = s41.initialState();
    stAlien = executeLinuxCommand(stAlien, 'ip link set eth0 up').nextState;
    stAlien = executeLinuxCommand(stAlien, 'ip addr replace 192.0.2.10/24 dev eth0').nextState;
    const alienPing = executeLinuxCommand(stAlien, 'ping 10.10.10.20', {
      peerTargets: s41.peerTargets,
      externalPing: evalSw,
    });
    assert.notEqual(alienPing.result.exitCode, 0, 'Audit #8: 4.1 alien subnet 192.0.2.10/24 must FAIL ping');
    assert(!allGoalsPass(s41, alienPing.nextState, evalSw), 'Audit #8: 4.1 alien subnet must FAIL goals');

    // Reach 2/2 cleanly, then shutdown SW1 Fa0/1 -> must drop immediately via buildLinuxObservation
    let stOk = s41.initialState();
    stOk = executeLinuxCommand(stOk, 'ip link set eth0 up').nextState;
    const okPing = executeLinuxCommand(stOk, 'ping 10.10.10.20', {
      peerTargets: s41.peerTargets,
      externalPing: evalSw,
    });
    assert.equal(okPing.result.exitCode, 0, 'Audit #8: 4.1 clean ping must PASS');
    stOk = okPing.nextState;
    assert.equal(buildLinuxObservation(s41, stOk, 'att', 0, evalSw).observation.passed, true);

    // Now break SW1 Fa0/1 with shutdown
    for (const cmd of ['configure terminal', 'interface fa0/1', 'shutdown', 'end']) {
      assert(!sw.execute(cmd).error, cmd);
    }
    assert.equal(evalSw('10.10.10.20').ok, false);
    const afterShutdown = buildLinuxObservation(s41, stOk, 'att', 0, evalSw);
    assert.equal(afterShutdown.observation.passed, false, 'Audit #8: 4.1 SW1 shutdown must drop pass immediately');
    assert.equal(afterShutdown.goalResults.find((g) => g.id === 'cross-vlan-ping-ok').passed, false);

    // Also test bringing eth0 down on app-01 drops pass immediately even if SW1 is up
    for (const cmd of ['configure terminal', 'interface fa0/1', 'no shutdown', 'end']) {
      assert(!sw.execute(cmd).error, cmd);
    }
    const stEthDown = executeLinuxCommand(stOk, 'ip link set eth0 down').nextState;
    assert.equal(buildLinuxObservation(s41, stEthDown, 'att', 0, evalSw).observation.passed, false);
  }
  console.log('PASS [Audit #8]: 4.1 rejects alien L3 subnet & reactively drops 2/2 on SW1 shutdown / eth0 down');

  // Audit #9: Adapter POSIX permissions & types (find, cp, mv, rm -r) + strict grep
  {
    const s04 = byId('linux-intro-mkdir-echo');
    let st = s04.initialState(); // user: student (non-root)
    const runOk = (cmd) => {
      const out = executeLinuxCommand(st, cmd);
      assert.equal(out.result.exitCode, 0, `Audit #9 setup failed: ${cmd}: ${out.result.stderr.join('; ')}`);
      st = out.nextState;
    };
    runOk('mkdir -p box/locked box/noread box/rodir box/srcdir');
    runOk('echo "secret" > box/locked/hidden.txt');
    runOk('echo "hidden2" > box/noread/file.txt');
    runOk('echo "keep-me" > box/rodir/pinned.txt');
    runOk('echo "original" > box/readonly.txt');
    runOk('echo "replacement" > box/new.txt');
    runOk('echo "regular" > box/target-file.txt');
    runOk('echo "ERROR boom" > box/case.log');
    runOk('chmod 0644 box/locked'); // no +x
    runOk('chmod 0111 box/noread'); // no +r
    runOk('chmod 0555 box/rodir');  // no +w
    runOk('chmod 0444 box/readonly.txt'); // read-only file

    // find without +x must not leak hidden.txt and must return Permission denied
    const findNoX = executeLinuxCommand(st, 'find box/locked');
    assert.notEqual(findNoX.result.exitCode, 0, 'Audit #9: find without +x must fail');
    assert(findNoX.result.stderr.join('\n').includes('Permission denied'), 'Audit #9: find without +x must report Permission denied');
    assert(!findNoX.result.stdout.join('\n').includes('hidden.txt'), 'Audit #9: find without +x must not list children');

    // find without +r must not leak file.txt and must return Permission denied
    const findNoR = executeLinuxCommand(st, 'find box/noread');
    assert.notEqual(findNoR.result.exitCode, 0, 'Audit #9: find without +r must fail');
    assert(findNoR.result.stderr.join('\n').includes('Permission denied'), 'Audit #9: find without +r must report Permission denied');
    assert(!findNoR.result.stdout.join('\n').includes('file.txt'), 'Audit #9: find without +r must not list children');

    // cp overwriting 0444 file must fail with Permission denied and preserve content
    const cpRo = executeLinuxCommand(st, 'cp box/new.txt box/readonly.txt');
    assert.notEqual(cpRo.result.exitCode, 0, 'Audit #9: cp over 0444 must fail');
    assert(cpRo.result.stderr.join('\n').includes('Permission denied'), 'Audit #9: cp over 0444 must report Permission denied');
    assert.equal(cpRo.nextState.vfs['/home/student/box/readonly.txt'].content, 'original');

    // mv directory over regular file must fail and preserve both
    const mvDirOverFile = executeLinuxCommand(st, 'mv box/srcdir box/target-file.txt');
    assert.notEqual(mvDirOverFile.result.exitCode, 0, 'Audit #9: mv dir over regular file must fail');
    assert(mvDirOverFile.result.stderr.join('\n').includes('cannot overwrite non-directory'), 'Audit #9: mv dir over file must report type error');
    assert.equal(mvDirOverFile.nextState.vfs['/home/student/box/target-file.txt'].kind, 'file');
    assert.equal(mvDirOverFile.nextState.vfs['/home/student/box/srcdir'].kind, 'dir');

    // rm -r and rm -rf inside 0555 directory must fail with Permission denied and preserve pinned.txt
    const rmRo = executeLinuxCommand(st, 'rm -r box/rodir');
    assert.notEqual(rmRo.result.exitCode, 0, 'Audit #9: rm -r on 0555 dir with entries must fail');
    assert(rmRo.result.stderr.join('\n').includes('Permission denied'), 'Audit #9: rm -r on 0555 must report Permission denied');
    assert(rmRo.nextState.vfs['/home/student/box/rodir/pinned.txt'], 'Audit #9: pinned.txt must survive failed rm -r');
    const rmRfRo = executeLinuxCommand(st, 'rm -rf box/rodir');
    assert.notEqual(rmRfRo.result.exitCode, 0, 'Audit #9: rm -rf on 0555 dir with entries must fail');
    assert(rmRfRo.result.stderr.join('\n').includes('Permission denied'), 'Audit #9: rm -rf on 0555 must report Permission denied');
    assert(rmRfRo.nextState.vfs['/home/student/box/rodir/pinned.txt'], 'Audit #9: pinned.txt must survive failed rm -rf');

    // grep case-sensitivity by default, -i enables ignore-case, unknown flag errors
    const grepWrongCase = executeLinuxCommand(st, 'grep error box/case.log');
    assert.equal(grepWrongCase.result.exitCode, 1, 'Audit #9: grep without -i must be case-sensitive');
    const grepIgnoreCase = executeLinuxCommand(st, 'grep -i error box/case.log');
    assert.equal(grepIgnoreCase.result.exitCode, 0, 'Audit #9: grep -i must match case-insensitively');
    const grepBadFlag = executeLinuxCommand(st, 'grep -z ERROR box/case.log');
    assert.equal(grepBadFlag.result.exitCode, 2, 'Audit #9: grep unknown flag -z must fail with exitCode 2');
    const grepBadLong = executeLinuxCommand(st, 'grep --invalid ERROR box/case.log');
    assert.equal(grepBadLong.result.exitCode, 2, 'Audit #9: grep unknown long flag must fail with exitCode 2');
    const pipeBadFlag = executeLinuxCommand(st, 'cat box/case.log | grep -z ERROR');
    assert.equal(pipeBadFlag.result.exitCode, 2, 'Audit #9: piped grep unknown flag must fail with exitCode 2');
  }
  console.log('PASS [Audit #9]: adapter POSIX permissions (find/cp/mv/rm -r) & strict grep flags/case');
}

// 5. Wave 1 Batch 1 (4.4 VLSM, 4.5 802.1Q VLAN, 5.2 UFW Perimeter) — PASS + 6 production negative traps
{
  const byId = (id) => LINUX_SCENARIO_CATALOG.find((s) => s.id === id);
  const obsOf = (sc, st) => buildLinuxObservation(sc, st, 'w1b1', 0);

  // 4.4 · VLSM /26 -> /25 + Traps 1 & 2 + ip route get + typo
  {
    const s44 = byId('linux-net-vlsm-mask-expand');
    assert(s44, '4.4 scenario must exist');

    // Initial state: 10.20.4.70 is outside /26 (0..63), so ping must fail or route via gw
    let st = s44.initialState();
    const typo = executeLinuxCommand(st, 'ip roote');
    assert.notEqual(typo.result.exitCode, 0, '4.4 typo ip roote must return error');

    // Trap 1: adding /25 while leaving old /26 on eth0 -> goal fails with explicit /26 failHint
    st = executeLinuxCommand(st, 'ip a').nextState;
    st = executeLinuxCommand(st, 'ip r').nextState;
    const add25 = executeLinuxCommand(st, 'ip addr add 10.20.4.10/25 dev eth0');
    assert.equal(add25.result.exitCode, 0, '4.4 adding /25 alongside /26 must succeed');
    st = add25.nextState;
    const pingWithDup = executeLinuxCommand(st, 'ping -c 2 10.20.4.70', { peerTargets: s44.peerTargets });
    st = pingWithDup.nextState;
    const obsTrap1 = obsOf(s44, st);
    assert.equal(obsTrap1.observation.passed, false, '4.4 Trap 1: leaving old /26 must FAIL');
    const maskGoalTrap1 = obsTrap1.goalResults.find((g) => g.id === 'vlsm-mask-25-clean');
    assert.equal(maskGoalTrap1.passed, false);
    assert(maskGoalTrap1.failHint && maskGoalTrap1.failHint.includes('/26'), '4.4 Trap 1: failHint must mention /26');

    // Removing /26 + pinging 10.20.4.70 -> PASS
    const del26 = executeLinuxCommand(st, 'ip addr del 10.20.4.10/26 dev eth0');
    assert.equal(del26.result.exitCode, 0);
    st = del26.nextState;
    const routeGet = executeLinuxCommand(st, 'ip route get 10.20.4.70');
    assert.equal(routeGet.result.exitCode, 0);
    assert(routeGet.result.stdout.join('\n').includes('dev eth0'));
    const pingOk = executeLinuxCommand(st, 'ping -c 3 10.20.4.70', { peerTargets: s44.peerTargets });
    assert.equal(pingOk.result.exitCode, 0, '4.4 PASS: ping 10.20.4.70 must succeed');
    st = pingOk.nextState;
    assert.equal(obsOf(s44, st).observation.passed, true, '4.4 PASS: clean /25 + default GW + ping passes');

    // Trap 2: ip addr flush dev eth0 + add /25 WITHOUT restoring default via 10.20.4.1 -> default-gw goal fails
    let stFlush = s44.initialState();
    stFlush = executeLinuxCommand(stFlush, 'ip addr').nextState;
    stFlush = executeLinuxCommand(stFlush, 'ip route').nextState;
    stFlush = executeLinuxCommand(stFlush, 'ip addr flush dev eth0').nextState;
    stFlush = executeLinuxCommand(stFlush, 'ip addr add 10.20.4.10/25 dev eth0').nextState;
    stFlush = executeLinuxCommand(stFlush, 'ping -c 2 10.20.4.70', { peerTargets: s44.peerTargets }).nextState;
    const obsTrap2 = obsOf(s44, stFlush);
    assert.equal(obsTrap2.observation.passed, false, '4.4 Trap 2: missing default route after flush must FAIL');
    assert.equal(obsTrap2.goalResults.find((g) => g.id === 'vlsm-default-gw-preserved').passed, false);
    // Restoring default route recovers cleanly
    stFlush = executeLinuxCommand(stFlush, 'ip route add default via 10.20.4.1 dev eth0').nextState;
    stFlush = executeLinuxCommand(stFlush, 'ping -c 2 10.20.4.70', { peerTargets: s44.peerTargets }).nextState;
    assert.equal(obsOf(s44, stFlush).observation.passed, true, '4.4 Trap 2 recovery must PASS');
  }
  console.log('PASS [Wave 1 · 4.4]: VLSM /26 → /25 PASS + Trap 1 (dup /26) + Trap 2 (flush lost default GW)');

  // 4.5 · VLAN 802.1Q + Traps 1 & 2
  {
    const s45 = byId('linux-net-vlan-8021q');
    assert(s45, '4.5 scenario must exist');

    // Trap 1: subinterfaces created + IPs assigned, but left DOWN -> ping fails & goal fails
    let stDown = s45.initialState();
    stDown = executeLinuxCommand(stDown, 'ip l').nextState;
    assert.equal(executeLinuxCommand(stDown, 'ip link add link eth0 name eth0.10 type vlan id 10').result.exitCode, 0);
    stDown = executeLinuxCommand(stDown, 'ip link add link eth0 name eth0.10 type vlan id 10').nextState;
    stDown = executeLinuxCommand(stDown, 'ip link add link eth0 name eth0.20 type vlan id 20').nextState;
    stDown = executeLinuxCommand(stDown, 'ip addr add 192.168.10.2/24 dev eth0.10').nextState;
    stDown = executeLinuxCommand(stDown, 'ip addr add 192.168.20.2/24 dev eth0.20').nextState;
    const pingDown10 = executeLinuxCommand(stDown, 'ping -c 2 192.168.10.1', { peerTargets: s45.peerTargets });
    assert.notEqual(pingDown10.result.exitCode, 0, '4.5 Trap 1: ping on DOWN eth0.10 must fail');
    const obsDown = obsOf(s45, stDown);
    assert.equal(obsDown.observation.passed, false, '4.5 Trap 1: DOWN subinterfaces must FAIL');
    assert.equal(obsDown.goalResults.find((g) => g.id === 'vlan-subifs-up').passed, false);

    // Bringing both UP + pinging both gateways -> PASS
    stDown = executeLinuxCommand(stDown, 'ip link set eth0.10 up').nextState;
    stDown = executeLinuxCommand(stDown, 'ip link set eth0.20 up').nextState;
    const ping10 = executeLinuxCommand(stDown, 'ping -c 2 192.168.10.1', { peerTargets: s45.peerTargets });
    assert.equal(ping10.result.exitCode, 0, '4.5 PASS: ping 192.168.10.1 must succeed');
    stDown = ping10.nextState;
    const ping20 = executeLinuxCommand(stDown, 'ping -c 2 192.168.20.1', { peerTargets: s45.peerTargets });
    assert.equal(ping20.result.exitCode, 0, '4.5 PASS: ping 192.168.20.1 must succeed');
    stDown = ping20.nextState;
    assert.equal(obsOf(s45, stDown).observation.passed, true, '4.5 PASS: both 802.1Q VLANs pass');

    // Trap 2a: wrong VLAN ID (id 20 on eth0.10) -> ping fails & goal fails
    let stWrongVid = s45.initialState();
    stWrongVid = executeLinuxCommand(stWrongVid, 'ip link add link eth0 name eth0.10 type vlan id 20').nextState;
    stWrongVid = executeLinuxCommand(stWrongVid, 'ip addr add 192.168.10.2/24 dev eth0.10').nextState;
    stWrongVid = executeLinuxCommand(stWrongVid, 'ip link set eth0.10 up').nextState;
    const pingWrongVid = executeLinuxCommand(stWrongVid, 'ping -c 2 192.168.10.1', { peerTargets: s45.peerTargets });
    assert.notEqual(pingWrongVid.result.exitCode, 0, '4.5 Trap 2a: wrong VLAN tag must fail ping');
    const obsWrongVid = obsOf(s45, stWrongVid);
    assert.equal(obsWrongVid.observation.passed, false);
    assert(
      obsWrongVid.goalResults.find((g) => g.id === 'vlan-subifs-created').failHint?.includes('10'),
      '4.5 Trap 2a: failHint must report wrong VLAN ID'
    );

    // Trap 2b: IP directly on untagged eth0 -> ping fails & goal fails
    let stUntagged = s45.initialState();
    stUntagged = executeLinuxCommand(stUntagged, 'ip addr add 192.168.10.2/24 dev eth0').nextState;
    const pingUntagged = executeLinuxCommand(stUntagged, 'ping -c 2 192.168.10.1', { peerTargets: s45.peerTargets });
    assert.notEqual(pingUntagged.result.exitCode, 0, '4.5 Trap 2b: untagged eth0 must NOT reach tagged VLAN 10 gateway');
    assert.equal(obsOf(s45, stUntagged).observation.passed, false);
  }
  console.log('PASS [Wave 1 · 4.5]: 802.1Q VLAN PASS + Trap 1 (DOWN subifs) + Trap 2 (wrong VLAN ID & untagged eth0)');

  // 5.2 · UFW Closed Perimeter + Traps 1 (SSH Lockout) & 2 (Broad Anywhere SSH) + sudo + typos
  {
    const s52 = byId('linux-sec-ufw-perimeter');
    assert(s52, '5.2 scenario must exist');

    // Typo error check
    const ufwTypo = executeLinuxCommand(s52.initialState(), 'ufw enbale');
    assert.notEqual(ufwTypo.result.exitCode, 0, '5.2 typo ufw enbale must return error');

    // Trap 1 (CRITICAL): ufw enable under default deny incoming BEFORE allowing 22/tcp -> SSH lockout!
    let stLock = s52.initialState();
    stLock = executeLinuxCommand(stLock, 'sudo ufw default deny incoming').nextState;
    stLock = executeLinuxCommand(stLock, 'sudo ufw default allow outgoing').nextState;
    const enableLocked = executeLinuxCommand(stLock, 'sudo ufw enable');
    assert.notEqual(enableLocked.result.exitCode, 0, '5.2 Trap 1: ufw enable without SSH allow must fail');
    assert(
      enableLocked.result.stderr.join('\n').includes('SSH session dropped: incoming port 22 blocked by default policy'),
      '5.2 Trap 1: exact SSH lockout message required'
    );
    stLock = enableLocked.nextState;
    assert.equal(stLock.firewall.lockedOut, true, '5.2 Trap 1: lockedOut must be true');
    const afterLockCmd = executeLinuxCommand(stLock, 'ufw status');
    assert.notEqual(afterLockCmd.result.exitCode, 0, '5.2 Trap 1: further commands blocked while locked out');
    assert.equal(obsOf(s52, stLock).observation.passed, false, '5.2 Trap 1: locked out state must FAIL');

    // Trap 2: overly broad `ufw allow 22/tcp` (Anywhere) -> SSH security goal fails, recovery via ufw delete works
    let stBroad = s52.initialState();
    stBroad = executeLinuxCommand(stBroad, 'sudo ufw default deny incoming').nextState;
    stBroad = executeLinuxCommand(stBroad, 'sudo ufw default allow outgoing').nextState;
    stBroad = executeLinuxCommand(stBroad, 'sudo ufw allow 22/tcp').nextState;
    stBroad = executeLinuxCommand(stBroad, 'sudo ufw allow 443/tcp').nextState;
    stBroad = executeLinuxCommand(stBroad, 'sudo ufw enable').nextState;
    stBroad = executeLinuxCommand(stBroad, 'sudo ufw status numbered').nextState;
    assert.equal(stBroad.firewall.lockedOut, false, '5.2 Trap 2: broad SSH does not lock out');
    const obsBroad = obsOf(s52, stBroad);
    assert.equal(obsBroad.observation.passed, false, '5.2 Trap 2: broad SSH Anywhere must FAIL');
    const sshGoalBroad = obsBroad.goalResults.find((g) => g.id === 'ufw-ssh-admin-only');
    assert.equal(sshGoalBroad.passed, false);
    assert(sshGoalBroad.failHint && sshGoalBroad.failHint.includes('10.10.50.0/26'));

    // Recover from Trap 2 safely: add strict rule FIRST, then delete broad rule #1, then verify status verbose
    stBroad = executeLinuxCommand(stBroad, 'sudo ufw allow from 10.10.50.0/26 to any port 22 proto tcp').nextState;
    const delBroad = executeLinuxCommand(stBroad, 'sudo ufw delete 1');
    assert.equal(delBroad.result.exitCode, 0, '5.2 Trap 2 recovery: deleting broad rule while strict rule exists must not lock out');
    stBroad = delBroad.nextState;
    stBroad = executeLinuxCommand(stBroad, 'sudo ufw status verbose').nextState;
    assert.equal(obsOf(s52, stBroad).observation.passed, true, '5.2 PASS: strict SSH + 443/tcp + no 8080 + active + status verbose');
  }
  console.log('PASS [Wave 1 · 5.2]: UFW Perimeter PASS + Trap 1 (SSH lockout) + Trap 2 (broad SSH & recovery)');

  const goalOf = (sc, st, id) => { const g = sc.goals.find((x) => x.id === id); return { passed: g.check(st), failHint: g.failHint?.(st) }; };

  // 4.6 · DNS Diagnostics & tcpdump + Trap 1 (overwrite /etc/hosts losing localhost) + Trap 2 (/etc/hosts crutch)
  {
    const s46 = byId('linux-net-dns-tcpdump');
    assert(s46, '4.6 scenario missing');

    // Initial diagnosis fails DNS query to dead 10.20.4.254
    let st = s46.initialState();
    st = executeLinuxCommand(st, 'cat /etc/hosts', { peerTargets: s46.peerTargets }).nextState;
    st = executeLinuxCommand(st, 'cat /etc/resolv.conf', { peerTargets: s46.peerTargets }).nextState;
    const digDead = executeLinuxCommand(st, 'dig db.corp.local', { peerTargets: s46.peerTargets });
    assert.notEqual(digDead.result.exitCode, 0, '4.6: dig against dead 10.20.4.254 must fail');
    st = digDead.nextState;
    // Explicit @10.20.4.2 works for diagnosis but must NOT mark host DNS verified
    const digExplicit = executeLinuxCommand(st, 'dig @10.20.4.2 db.corp.local', { peerTargets: s46.peerTargets });
    assert.equal(digExplicit.result.exitCode, 0);
    assert(digExplicit.result.stdout.join('\\n').includes('10.20.4.55'));
    st = digExplicit.nextState;
    const dumpDead = executeLinuxCommand(st, 'tcpdump -ni eth0 port 53', { peerTargets: s46.peerTargets });
    assert.equal(dumpDead.result.exitCode, 0);
    assert(dumpDead.result.stdout.join('\\n').includes('10.20.4.254.53'));
    st = dumpDead.nextState;
    assert.equal(goalOf(s46, st, 'dns-diagnose-cause').passed, true, '4.6: diagnosis milestone must pass');

    // Trap 1: overwriting /etc/hosts via > and losing 127.0.0.1 localhost
    let stTrap1 = structuredClone(st);
    stTrap1 = executeLinuxCommand(stTrap1, 'echo "" > /etc/hosts', { peerTargets: s46.peerTargets }).nextState;
    const gHostsTrap1 = goalOf(s46, stTrap1, 'dns-clean-etc-hosts');
    assert.equal(gHostsTrap1.passed, false, '4.6 Trap 1: deleting 127.0.0.1 localhost must fail hosts milestone');
    assert(gHostsTrap1.failHint?.includes('127.0.0.1 localhost'), '4.6 Trap 1 must warn about lost localhost');
    // Recover Trap 1
    stTrap1 = executeLinuxCommand(stTrap1, 'echo "127.0.0.1 localhost" > /etc/hosts', { peerTargets: s46.peerTargets }).nextState;
    assert.equal(goalOf(s46, stTrap1, 'dns-clean-etc-hosts').passed, true, '4.6 Trap 1 recovery must pass hosts milestone');

    // Trap 2: crutch in /etc/hosts for db.corp.local while /etc/resolv.conf still dead
    let stTrap2 = structuredClone(st);
    stTrap2 = executeLinuxCommand(stTrap2, "sed -i '/api.corp.local/d' /etc/hosts", { peerTargets: s46.peerTargets }).nextState;
    stTrap2 = executeLinuxCommand(stTrap2, 'echo "10.20.4.55 db.corp.local" >> /etc/hosts', { peerTargets: s46.peerTargets }).nextState;
    stTrap2 = executeLinuxCommand(stTrap2, 'getent hosts db.corp.local', { peerTargets: s46.peerTargets }).nextState;
    assert.equal(goalOf(s46, stTrap2, 'dns-fix-resolv-conf').passed, false, '4.6 Trap 2: dead resolv.conf must fail DNS goal');
    assert(goalOf(s46, stTrap2, 'dns-fix-resolv-conf').failHint?.includes('нерабочий'), '4.6 Trap 2 must emit DNS failHint');
    assert.equal(goalOf(s46, stTrap2, 'dns-verify-resolution').passed, false, '4.6 Trap 2: crutch must NOT pass verification');

    // Positive pass using sed -i, tee, dig + ping
    st = executeLinuxCommand(st, "sed -i '/api.corp.local/d' /etc/hosts", { peerTargets: s46.peerTargets }).nextState;
    st = executeLinuxCommand(st, 'echo "nameserver 10.20.4.2" | sudo tee /etc/resolv.conf', { peerTargets: s46.peerTargets }).nextState;
    const digApi = executeLinuxCommand(st, 'dig +short api.corp.local', { peerTargets: s46.peerTargets });
    assert.equal(digApi.result.exitCode, 0);
    assert.equal(digApi.result.stdout[0], '10.20.4.50');
    st = digApi.nextState;
    const pingDb = executeLinuxCommand(st, 'ping -c 2 db.corp.local', { peerTargets: s46.peerTargets });
    assert.equal(pingDb.result.exitCode, 0, '4.6: ping db.corp.local via live DNS must succeed');
    st = pingDb.nextState;
    assert.equal(obsOf(s46, st).observation.passed, true, '4.6 PASS: clean hosts + 10.20.4.2 DNS + both names verified');
  }
  console.log('PASS [Wave 1 · 4.6]: DNS + tcpdump PASS + Trap 1 (lost localhost) + Trap 2 (/etc/hosts crutch)');

  // 5.1 · SSH Hardening + Trap 1 (SSH Lockout StrictModes) + Trap 2 (broad perms / skipped sshd -t)
  {
    const s51 = byId('linux-sec-ssh-hardening');
    assert(s51, '5.1 scenario missing');

    // Non-sudo edit of /etc/ssh/sshd_config must fail with Permission denied for user netops
    const noSudo = executeLinuxCommand(s51.initialState(), "sed -i 's/^Port 22/Port 2222/' /etc/ssh/sshd_config");
    assert.notEqual(noSudo.result.exitCode, 0, '5.1: editing /etc/ssh/sshd_config without sudo must fail');

    // Trap 1: Disable PasswordAuthentication & reload BEFORE fixing .ssh 700 / authorized_keys 600 -> SSH lockout!
    let stLock = s51.initialState();
    stLock = executeLinuxCommand(stLock, "sudo sed -i 's/^PasswordAuthentication yes/PasswordAuthentication no/' /etc/ssh/sshd_config").nextState;
    stLock = executeLinuxCommand(stLock, 'sudo sshd -t').nextState;
    const reloadLock = executeLinuxCommand(stLock, 'sudo systemctl reload sshd');
    assert.notEqual(reloadLock.result.exitCode, 0, '5.1 Trap 1: reload must fail with SSH lockout');
    assert(reloadLock.result.stderr.join('\\n').includes('StrictModes'), '5.1 Trap 1 must report StrictModes lockout');
    assert.equal(reloadLock.nextState.sshHardening?.lockedOut, true, '5.1 Trap 1 must set sshHardening.lockedOut');
    const afterLock = executeLinuxCommand(reloadLock.nextState, 'ls -la');
    assert.notEqual(afterLock.result.exitCode, 0, '5.1 Trap 1: subsequent commands must be blocked after lockout');
    assert.equal(obsOf(s51, reloadLock.nextState).observation.passed, false);

    // Trap 2a: Overly broad permissions (644 on authorized_keys) must fail perms goal
    let stBroad = s51.initialState();
    stBroad = executeLinuxCommand(stBroad, 'chmod 700 ~/.ssh').nextState;
    stBroad = executeLinuxCommand(stBroad, 'chmod 644 ~/.ssh/authorized_keys').nextState;
    assert.equal(goalOf(s51, stBroad, 'ssh-fix-key-perms').passed, false, '5.1 Trap 2a: 0644 on authorized_keys must fail');
    assert(goalOf(s51, stBroad, 'ssh-fix-key-perms').failHint?.includes('0644'), '5.1 Trap 2a must warn about 0644');

    // Trap 2b: Fix perms & config, but reload WITHOUT running sshd -t -> fails validation goal until sshd -t + reload
    let stNoTest = s51.initialState();
    stNoTest = executeLinuxCommand(stNoTest, 'cat /etc/ssh/sshd_config').nextState;
    stNoTest = executeLinuxCommand(stNoTest, 'ls -la ~/.ssh').nextState;
    stNoTest = executeLinuxCommand(stNoTest, 'chmod 700 ~/.ssh').nextState;
    stNoTest = executeLinuxCommand(stNoTest, 'chmod 600 ~/.ssh/authorized_keys').nextState;
    stNoTest = executeLinuxCommand(
      stNoTest,
      "sudo sed -i 's/^Port 22/Port 2222/; s/^PermitRootLogin yes/PermitRootLogin no/; s/^PasswordAuthentication yes/PasswordAuthentication no/' /etc/ssh/sshd_config"
    ).nextState;
    stNoTest = executeLinuxCommand(stNoTest, 'sudo service ssh reload').nextState;
    stNoTest = executeLinuxCommand(stNoTest, 'ss -tulpn').nextState;
    assert.equal(goalOf(s51, stNoTest, 'ssh-validated-reloaded-2222').passed, false, '5.1 Trap 2b: skipping sshd -t must fail');
    assert(goalOf(s51, stNoTest, 'ssh-validated-reloaded-2222').failHint?.includes('синтаксис'), '5.1 Trap 2b must warn');

    // Recover Trap 2b: run sudo sshd -t -> sudo service ssh reload -> ss -tulpn
    const testOk = executeLinuxCommand(stNoTest, 'sudo sshd -t');
    assert.equal(testOk.result.exitCode, 0);
    stNoTest = testOk.nextState;
    stNoTest = executeLinuxCommand(stNoTest, 'sudo service ssh reload').nextState;
    const ssOut = executeLinuxCommand(stNoTest, 'ss -tulpn');
    assert(ssOut.result.stdout.join('\\n').includes(':2222'), '5.1: ss -tulpn must show sshd on port 2222');
    stNoTest = ssOut.nextState;
    assert.equal(obsOf(s51, stNoTest).observation.passed, true, '5.1 PASS: 700/600 + hardened config + sshd -t + reload + ss :2222');
  }
  console.log('PASS [Wave 1 · 5.1]: SSH Hardening PASS + Trap 1 (StrictModes lockout) + Trap 2 (644 & skipped sshd -t)');

  // 5.3 · Linux NAT Gateway + Trap 1 (-o eth1) + Trap 2 (runtime-only / file-only) + Trap 3 (NAT with ip_forward=0)
  {
    const s53 = byId('linux-sec-nat-gateway');
    assert(s53, '5.3 scenario missing');
    const opts53 = { peerTargets: s53.peerTargets };

    // Trap 3: MASQUERADE on eth0 while ip_forward=0 -> ping -I eth1 8.8.8.8 fails
    let stT3 = s53.initialState();
    stT3 = executeLinuxCommand(stT3, 'iptables -t nat -A POSTROUTING -s 10.30.0.0/24 -o eth0 -j MASQUERADE', opts53).nextState;
    const pingNoFwd = executeLinuxCommand(stT3, 'ping -c 2 -I eth1 8.8.8.8', opts53);
    assert.notEqual(pingNoFwd.result.exitCode, 0, '5.3 Trap 3: ping from LAN must fail when ip_forward=0');
    assert(pingNoFwd.result.stderr.join('\\n').includes('ip_forward = 0'));
    assert.equal(goalOf(s53, stT3, 'nat-verify-lan-egress').passed, false);
    assert(goalOf(s53, stT3, 'nat-verify-lan-egress').failHint?.includes('0'));

    // Trap 2a: runtime sysctl -w only (not persisted)
    let stT2a = s53.initialState();
    stT2a = executeLinuxCommand(stT2a, 'sysctl -w net.ipv4.ip_forward=1', opts53).nextState;
    assert.equal(goalOf(s53, stT2a, 'nat-ip-forward-enabled').passed, false, '5.3 Trap 2a: runtime-only must not pass');
    assert(goalOf(s53, stT2a, 'nat-ip-forward-enabled').failHint?.includes('перезагрузки'));

    // Trap 2b: file persisted only (not applied to runtime)
    let stT2b = s53.initialState();
    stT2b = executeLinuxCommand(stT2b, 'echo "net.ipv4.ip_forward=1" >> /etc/sysctl.conf', opts53).nextState;
    assert.equal(goalOf(s53, stT2b, 'nat-ip-forward-enabled').passed, false, '5.3 Trap 2b: file-only must not pass');
    assert(goalOf(s53, stT2b, 'nat-ip-forward-enabled').failHint?.includes('0'));

    // Trap 1: wrong interface -o eth1 instead of -o eth0
    let stT1 = s53.initialState();
    stT1 = executeLinuxCommand(stT1, 'ip a', opts53).nextState;
    stT1 = executeLinuxCommand(stT1, 'sysctl net.ipv4.ip_forward', opts53).nextState;
    stT1 = executeLinuxCommand(stT1, 'iptables -t nat -L -n -v', opts53).nextState;
    stT1 = executeLinuxCommand(stT1, 'echo "net.ipv4.ip_forward=1" | sudo tee /etc/sysctl.d/99-nat.conf', opts53).nextState;
    stT1 = executeLinuxCommand(stT1, 'sysctl --system', opts53).nextState;
    stT1 = executeLinuxCommand(stT1, 'iptables -t nat -A POSTROUTING -s 10.30.0.0/24 -o eth1 -j MASQUERADE', opts53).nextState;
    const pingWrongIf = executeLinuxCommand(stT1, 'ping -c 2 -I eth1 8.8.8.8', opts53);
    assert.notEqual(pingWrongIf.result.exitCode, 0, '5.3 Trap 1: -o eth1 must fail LAN->WAN ping');
    assert.equal(goalOf(s53, stT1, 'nat-masquerade-wan').passed, false, '5.3 Trap 1: -o eth1 must fail MASQUERADE goal');
    assert(goalOf(s53, stT1, 'nat-masquerade-wan').failHint?.includes('eth1'));

    // Recover Trap 1 cleanly: delete rule 1, add -o eth0, ping -I 10.30.0.1 8.8.8.8, verify iptables -t nat -Lnv
    stT1 = executeLinuxCommand(stT1, 'iptables -t nat -D POSTROUTING 1', opts53).nextState;
    stT1 = executeLinuxCommand(stT1, 'iptables -t nat -A POSTROUTING -s 10.30.0.0/24 -o eth0 -j MASQUERADE', opts53).nextState;
    const pingOk = executeLinuxCommand(stT1, 'ping -c 3 -I 10.30.0.1 8.8.8.8', opts53);
    assert.equal(pingOk.result.exitCode, 0, '5.3 PASS: ping -I 10.30.0.1 8.8.8.8 must succeed with NAT');
    stT1 = pingOk.nextState;
    assert.equal(stT1.nat?.natRules[0]?.pkts, 3, '5.3: NAT rule packet counter must increment by ping count');
    const natList = executeLinuxCommand(stT1, 'iptables -t nat -L POSTROUTING -n -v', opts53);
    assert(natList.result.stdout.join('\\n').includes('MASQUERADE'));
    stT1 = natList.nextState;
    assert.equal(obsOf(s53, stT1).observation.passed, true, '5.3 PASS: ip_forward runtime+persisted + MASQUERADE eth0 + LAN ping + counters');
  }
  console.log('PASS [Wave 1 · 5.3]: NAT Gateway PASS + Trap 1 (-o eth1) + Trap 2 (runtime/file split) + Trap 3 (ip_forward=0)');
}


// 5d. Wave 1 Batch 3 — 1.4 sudoers delegation: PASS + Traps 1..4
{
  const s14 = LINUX_SCENARIO_CATALOG.find((s) => s.id === 'linux-perm-sudoers-delegation');
  assert(s14, '1.4 scenario missing');
  const opts14 = { peerTargets: s14.peerTargets };
  const goalOf14 = (st, id) => buildLinuxObservation(s14, st, 'a', 0).goalResults.find((g) => g.id === id);

  // Trap 1: direct edit of /etc/sudoers must fail safePolicyReady with failHint
  {
    let st = s14.initialState();
    st = executeLinuxCommand(st, 'sudo cat /etc/sudoers', opts14).nextState;
    st = executeLinuxCommand(st, 'sudo ls -la /etc/sudoers.d', opts14).nextState;
    st = executeLinuxCommand(st, 'echo "deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart nginx" | sudo tee -a /etc/sudoers', opts14).nextState;
    const g = goalOf14(st, 'sudoers-dropin-policy-safe');
    assert.equal(g.passed, false, '1.4 Trap 1: direct /etc/sudoers edit must fail');
    assert(g.failHint?.includes('Ловушка 1'), '1.4 Trap 1 failHint expected');
  }

  // Trap 2: insecure mode 0644 / 0666 on /etc/sudoers.d/deploy must fail
  {
    let st = s14.initialState();
    st = executeLinuxCommand(st, 'echo "deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart nginx" | sudo tee /etc/sudoers.d/deploy', opts14).nextState;
    st = executeLinuxCommand(st, 'sudo chmod 0666 /etc/sudoers.d/deploy', opts14).nextState;
    const g = goalOf14(st, 'sudoers-dropin-policy-safe');
    assert.equal(g.passed, false, '1.4 Trap 2: mode 0666 must fail');
    assert(g.failHint?.includes('Ловушка 2'), '1.4 Trap 2 failHint expected');
  }

  // Trap 3a & 3b: excessive ALL or GTFOBins shell/editor (vim / bash) must fail
  for (const badRule of [
    'deploy ALL=(ALL) NOPASSWD: ALL',
    'deploy ALL=(root) NOPASSWD: /usr/bin/vim',
    'deploy ALL=(root) NOPASSWD: /bin/bash',
    'deploy ALL=(root) NOPASSWD: /usr/bin/systemctl *',
  ]) {
    let st = s14.initialState();
    st = executeLinuxCommand(st, `echo "${badRule}" | sudo tee /etc/sudoers.d/deploy`, opts14).nextState;
    st = executeLinuxCommand(st, 'sudo chmod 0440 /etc/sudoers.d/deploy', opts14).nextState;
    const g = goalOf14(st, 'sudoers-dropin-policy-safe');
    assert.equal(g.passed, false, `1.4 Trap 3 must fail for: ${badRule}`);
    assert(g.failHint?.includes('Ловушка 3'), `1.4 Trap 3 failHint expected for: ${badRule}`);
  }

  // Trap 4: skipping visudo -cf after edit blocks validation & completion; running it + verifying allow/deny passes
  {
    let st = s14.initialState();
    st = executeLinuxCommand(st, 'sudo cat /etc/sudoers', opts14).nextState;
    st = executeLinuxCommand(st, 'sudo ls -la /etc/sudoers.d', opts14).nextState;
    st = executeLinuxCommand(st, 'echo "deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart nginx" | sudo tee /etc/sudoers.d/deploy', opts14).nextState;
    st = executeLinuxCommand(st, 'sudo chmod 0440 /etc/sudoers.d/deploy', opts14).nextState;
    assert.equal(goalOf14(st, 'sudoers-dropin-policy-safe').passed, true);
    const gValBefore = goalOf14(st, 'sudoers-visudo-validated');
    assert.equal(gValBefore.passed, false, '1.4 Trap 4: missing visudo -cf must fail');
    assert(gValBefore.failHint?.includes('Ловушка 4'), '1.4 Trap 4 failHint expected');

    const vis = executeLinuxCommand(st, 'sudo visudo -cf /etc/sudoers.d/deploy', opts14);
    assert.equal(vis.result.exitCode, 0, '1.4 visudo -cf must succeed');
    st = vis.nextState;
    assert.equal(goalOf14(st, 'sudoers-visudo-validated').passed, true);

    const allow = executeLinuxCommand(st, 'sudo -u deploy sudo /usr/bin/systemctl restart nginx', opts14);
    assert.equal(allow.result.exitCode, 0, '1.4 allowed nginx restart must pass');
    st = allow.nextState;
    assert.equal(goalOf14(st, 'sudoers-verify-allow-deny').passed, false, '1.4 must also verify denied command');

    const deny = executeLinuxCommand(st, 'sudo -u deploy sudo /usr/bin/cat /etc/shadow', opts14);
    assert.notEqual(deny.result.exitCode, 0, '1.4 denied /etc/shadow must be rejected');
    st = deny.nextState;
    assert.equal(buildLinuxObservation(s14, st, 'a', 0).observation.passed, true, '1.4 PASS');
  }
  console.log('PASS [Wave 1 · 1.4]: sudoers PASS + Trap 1 (direct /etc/sudoers) + Trap 2 (0666) + Trap 3 (ALL/vim/bash/systemctl*) + Trap 4 (skipped visudo)');
}

// 5e. Wave 1 Batch 3 — 2.4 cron & systemd timers: PASS + Traps 1..4
{
  const s24 = LINUX_SCENARIO_CATALOG.find((s) => s.id === 'linux-svc-cron-systemd-timers');
  assert(s24, '2.4 scenario missing');
  const opts24 = { peerTargets: s24.peerTargets };
  const goalOf24 = (st, id) => buildLinuxObservation(s24, st, 'a', 0).goalResults.find((g) => g.id === id);

  // Trap 2 & Trap 1: relative ExecStart, then non-interactive PATH, then relative artifact
  {
    let st = s24.initialState();
    st = executeLinuxCommand(st, 'journalctl -u netops-health.service', opts24).nextState;
    st = executeLinuxCommand(st, 'cat /etc/systemd/system/netops-health.service', opts24).nextState;
    st = executeLinuxCommand(st, 'cat /usr/local/bin/netops-health.sh', opts24).nextState;
    assert.equal(goalOf24(st, 'sched-diagnose-failure').passed, true);
    assert(goalOf24(st, 'sched-fix-paths-and-env').failHint?.includes('Ловушка 2'), '2.4 Trap 2 relative ExecStart');

    st = executeLinuxCommand(st, "sudo sed -i 's|ExecStart=scripts/netops-health.sh|ExecStart=/usr/local/bin/netops-health.sh|' /etc/systemd/system/netops-health.service", opts24).nextState;
    assert(goalOf24(st, 'sched-fix-paths-and-env').failHint?.includes('Ловушка 1'), '2.4 Trap 1 non-interactive PATH');

    st = executeLinuxCommand(st, "sudo sed -i 's|netops-probe --status|/usr/local/bin/netops-probe --status|' /usr/local/bin/netops-health.sh", opts24).nextState;
    assert(goalOf24(st, 'sched-fix-paths-and-env').failHint?.includes('Ловушка 2'), '2.4 Trap 2 relative health.stamp');

    st = executeLinuxCommand(st, "sudo sed -i 's|> health.stamp|> /var/lib/netops/health.stamp|' /usr/local/bin/netops-health.sh", opts24).nextState;
    assert.equal(goalOf24(st, 'sched-fix-paths-and-env').passed, true);

    // Trap 3a: forgot daemon-reload
    assert.equal(goalOf24(st, 'sched-reload-enable-timer').passed, false);
    assert(goalOf24(st, 'sched-reload-enable-timer').failHint?.includes('Ловушка 3'), '2.4 Trap 3 daemon-reload');

    // Trap 3b: missing paired .service
    const stNoSvc = executeLinuxCommand(st, 'sudo rm /etc/systemd/system/netops-health.service', opts24).nextState;
    assert(goalOf24(stNoSvc, 'sched-reload-enable-timer').failHint?.includes('парный .service'), '2.4 Trap 3 missing paired .service');

    // Reload + enable without --now (Trap 3c)
    st = executeLinuxCommand(st, 'sudo systemctl daemon-reload', opts24).nextState;
    st = executeLinuxCommand(st, 'sudo systemctl enable netops-health.timer', opts24).nextState;
    assert.equal(goalOf24(st, 'sched-reload-enable-timer').passed, false, '2.4 Trap 3: enabled but not active');
    assert(goalOf24(st, 'sched-reload-enable-timer').failHint?.includes('Ловушка 3'));

    st = executeLinuxCommand(st, 'sudo systemctl enable --now netops-health.timer', opts24).nextState;
    assert.equal(goalOf24(st, 'sched-reload-enable-timer').passed, true);

    // Trap 4: stopping without list-timers / fresh journalctl / reading artifact
    assert.equal(goalOf24(st, 'sched-verify-run-logs-artifact').passed, false);
    assert(goalOf24(st, 'sched-verify-run-logs-artifact').failHint?.includes('Ловушка 4'), '2.4 Trap 4 verification');

    st = executeLinuxCommand(st, 'systemctl list-timers', opts24).nextState;
    st = executeLinuxCommand(st, 'journalctl -u netops-health.service -n 5', opts24).nextState;
    st = executeLinuxCommand(st, 'cat /var/lib/netops/health.stamp', opts24).nextState;
    assert.equal(buildLinuxObservation(s24, st, 'a', 0).observation.passed, true, '2.4 PASS');
  }
  console.log('PASS [Wave 1 · 2.4]: systemd timer PASS + Trap 1 (PATH) + Trap 2 (relative paths) + Trap 3 (daemon-reload/paired/active) + Trap 4 (verify)');
}

// 5f. Wave 1 Batch 3 — 9.2 Linux + Cisco SW-EDGE: PASS + Traps 1..3
{
  const s92 = LINUX_SCENARIO_CATALOG.find((s) => s.id === 'linux-cisco-trunk-ssh-bridge');
  assert(s92, '9.2 scenario missing');
  const makeSw92 = () =>
    new LabEngine(ciscoIosProfile, ciscoIosCommands, {
      activeDeviceId: 'sw1',
      links: [],
      devices: {
        sw1: {
          id: 'sw1', hostname: 'SW-EDGE', vendor: 'cisco-ios', privilege: 0, modeCtx: { mode: 'exec' },
          interfaces: {
            'FastEthernet0/1': { name: 'FastEthernet0/1', adminUp: false, switchport: { mode: 'access', accessVlan: 1 } },
            'FastEthernet0/2': { name: 'FastEthernet0/2', adminUp: true, switchport: { mode: 'access', accessVlan: 20 } },
          },
          vlans: {
            1: { id: 1, name: 'default', active: true },
            10: { id: 10, name: 'MGMT', active: true },
            20: { id: 20, name: 'PROD_VLAN', active: true },
          },
          routes: [],
        },
      },
    });
  const eval92 = (sw) => (target) => {
    const ports = sw.getState().devices.sw1.interfaces;
    const fa1 = ports['FastEthernet0/1'];
    const fa2 = ports['FastEthernet0/2'];
    const ta = fa1.switchport?.trunkAllowed;
    const vlan20Ok = ta === undefined || ta.includes(20);
    const ok =
      ['10.20.20.1', '10.20.20.20', '10.99.20.5'].includes(target) &&
      fa1.adminUp &&
      fa1.switchport.mode === 'trunk' &&
      vlan20Ok &&
      fa2.adminUp &&
      fa2.switchport.accessVlan === 20;
    return { ok, detail: 'SW-EDGE trunk VLAN 20' };
  };

  let st = s92.initialState();
  const sw = makeSw92();
  const ext = eval92(sw);
  const opts = { peerTargets: s92.peerTargets, externalPing: ext };
  const goalOf92 = (state, id) => buildLinuxObservation(s92, state, 'a', 0, ext).goalResults.find((g) => g.id === id);

  // Trap 1a: Linux-only diagnosis triggers one-sided failHint
  st = executeLinuxCommand(st, 'ip a', opts).nextState;
  st = executeLinuxCommand(st, 'ip r', opts).nextState;
  st = executeLinuxCommand(st, 'ip neigh', opts).nextState;
  assert.equal(goalOf92(st, 'bridge-diagnose-both-sides').passed, false, '9.2 Trap 1: Linux-only diag must fail');
  assert(goalOf92(st, 'bridge-diagnose-both-sides').failHint?.includes('Ловушка 1'));

  // Trap 2: IP conflict (10.20.20.1) & stale /28 & wrong GW
  const stConflict = executeLinuxCommand(st, 'ip addr add 10.20.20.1/24 dev eth0.20', opts).nextState;
  assert(goalOf92(stConflict, 'bridge-linux-l3-fixed').failHint?.includes('конфликт'), '9.2 Trap 2 IP conflict');

  st = executeLinuxCommand(st, 'ip addr add 10.20.20.10/24 dev eth0.20', opts).nextState;
  assert(goalOf92(st, 'bridge-linux-l3-fixed').failHint?.includes('/28'), '9.2 Trap 2 stale /28');
  st = executeLinuxCommand(st, 'ip addr del 10.20.20.10/28 dev eth0.20', opts).nextState;
  assert(goalOf92(st, 'bridge-linux-l3-fixed').failHint?.includes('шлюз'), '9.2 Trap 2 wrong GW');
  st = executeLinuxCommand(st, 'ip route replace default via 10.20.20.1 dev eth0.20', opts).nextState;
  assert.equal(goalOf92(st, 'bridge-linux-l3-fixed').passed, true);

  // Trap 1b: Linux L3 fixed, but Cisco SW-EDGE Fa0/1 still shutdown/access -> ping fails & failHint fires
  const failPing = executeLinuxCommand(st, 'ping -c 2 10.20.20.20', opts);
  assert.notEqual(failPing.result.exitCode, 0, '9.2 Trap 1: ping must fail while SW-EDGE Fa0/1 is shutdown');
  assert(goalOf92(st, 'bridge-cisco-trunk-up').failHint?.includes('Ловушка 1'));

  // Diagnose & fix Cisco SW-EDGE
  assert(!sw.execute('show interfaces status').error);
  st = { ...st, flags: { ...st.flags, ranCommands: [...(st.flags.ranCommands ?? []), 'cisco-diag'] } };
  assert.equal(goalOf92(st, 'bridge-diagnose-both-sides').passed, true);
  for (const cmd of ['enable', 'configure terminal', 'interface FastEthernet0/1', 'switchport mode trunk', 'switchport trunk allowed vlan 20', 'no shutdown']) {
    const r = sw.execute(cmd);
    assert(!r.error, `SW-EDGE ${cmd}: ${r.output}`);
  }
  assert.equal(goalOf92(st, 'bridge-cisco-trunk-up').passed, true);

  // Trap 3: ping-only is insufficient without ip neigh REACHABLE + routed 10.99.20.5 + ssh
  const pCore = executeLinuxCommand(st, 'ping -c 2 10.20.20.20', opts);
  assert.equal(pCore.result.exitCode, 0, '9.2 ping 10.20.20.20 must pass after both sides fixed');
  st = pCore.nextState;
  assert.equal(goalOf92(st, 'bridge-verify-l2-l3-ssh').passed, false, '9.2 Trap 3: ping-only must fail');
  assert(goalOf92(st, 'bridge-verify-l2-l3-ssh').failHint?.includes('Ловушка 3'));

  st = executeLinuxCommand(st, 'ip neigh', opts).nextState;
  const pRouted = executeLinuxCommand(st, 'ping -c 2 10.99.20.5', opts);
  assert.equal(pRouted.result.exitCode, 0, '9.2 routed ping 10.99.20.5 must pass');
  st = pRouted.nextState;
  const sshOk = executeLinuxCommand(st, 'ssh netops@10.20.20.20', opts);
  assert.equal(sshOk.result.exitCode, 0, '9.2 SSH to 10.20.20.20 must pass');
  st = sshOk.nextState;
  assert.equal(buildLinuxObservation(s92, st, 'a', 0, ext).observation.passed, true, '9.2 PASS');
  console.log('PASS [Wave 1 · 9.2]: Linux+Cisco PASS + Trap 1 (one-sided) + Trap 2 (/28 & conflict & GW) + Trap 3 (ping-only)');
}

// 6. Track catalog integrity & preserved scenarioRef contracts
assert.equal(LINUX_LAB_ADAPTER_REF.id, 'netops-posix-vfs-net-adapter');
assert.equal(LINUX_LAB_ADAPTER_REF.revision, 2);
assert.equal(LINUX_TRACKS.length, 11);
// 5g. Wave 2 Batch 4 — 3.4 LVM extend: PASS + Traps 1, 2, 3
{
  const s34 = LINUX_SCENARIO_CATALOG.find((s) => s.id === 'linux-storage-lvm-extend');
  assert(s34 && s34.code === '3.4' && s34.trackId === 'track-3-networking', '3.4 LVM scenario missing');
  const opts = { peerTargets: s34.peerTargets };
  const goalOf = (state, id) => {
    const g = s34.goals.find((x) => x.id === id);
    return { passed: g.check(state), failHint: g.failHint ? g.failHint(state) : undefined };
  };
  let st = s34.initialState();
  for (const cmd of ['df -h', 'lsblk', 'pvs', 'vgs', 'lvs']) {
    const r = executeLinuxCommand(st, cmd, opts);
    assert.equal(r.result.exitCode, 0, '3.4 diag failed: ' + cmd);
    st = r.nextState;
  }
  assert.equal(goalOf(st, 'lvm-diagnose-storage').passed, true, '3.4 goal 1');

  // Trap 2: dangerous mkfs / lvreduce on live DB LV must be blocked
  const trapMkfs = executeLinuxCommand(st, 'sudo mkfs.ext4 /dev/vg_data/lv_pg', opts);
  assert.notEqual(trapMkfs.result.exitCode, 0, '3.4 Trap 2 mkfs must fail');
  assert(trapMkfs.result.stderr.join(' ').includes('PostgreSQL'), '3.4 Trap 2 mkfs warning');
  const trapReduce = executeLinuxCommand(st, 'sudo lvreduce -L -2G /dev/vg_data/lv_pg', opts);
  assert.notEqual(trapReduce.result.exitCode, 0, '3.4 Trap 2 lvreduce must fail');
  assert(trapReduce.result.stderr.join(' ').includes('PostgreSQL'), '3.4 Trap 2 lvreduce warning');

  // PV + VG
  st = executeLinuxCommand(st, 'sudo pvcreate /dev/sdb', opts).nextState;
  st = executeLinuxCommand(st, 'sudo vgextend vg_data /dev/sdb', opts).nextState;
  assert.equal(goalOf(st, 'lvm-pv-vg-extended').passed, true, '3.4 goal 2');

  // Trap 1: lvextend without -r and without resize2fs -> lvs grows, df -h still 10G (99%), goal 3 blocked
  const extNoFs = executeLinuxCommand(st, 'sudo lvextend -L +5G /dev/vg_data/lv_pg', opts);
  assert.equal(extNoFs.result.exitCode, 0, '3.4 lvextend +5G');
  st = extNoFs.nextState;
  const dfStillFull = executeLinuxCommand(st, 'df -h /var/lib/postgresql', opts);
  assert(dfStillFull.result.stdout.join('\n').includes('99%'), '3.4 Trap 1 df -h must still show 99% before resize2fs');
  assert.equal(goalOf(st, 'lvm-lv-and-fs-extended').passed, false, '3.4 Trap 1 goal 3 blocked without resize2fs');
  assert(goalOf(st, 'lvm-lv-and-fs-extended').failHint?.includes('Ловушка 1'), '3.4 Trap 1 failHint');

  // Trap 3: xfs_growfs on ext4 -> clear error
  const trapXfs = executeLinuxCommand(st, 'sudo xfs_growfs /var/lib/postgresql', opts);
  assert.notEqual(trapXfs.result.exitCode, 0, '3.4 Trap 3 xfs_growfs must fail on ext4');
  assert(trapXfs.result.stderr.join(' ').includes('ext4'), '3.4 Trap 3 mentions ext4');

  // Fix with resize2fs + verify
  const r2fs = executeLinuxCommand(st, 'sudo resize2fs /dev/vg_data/lv_pg', opts);
  assert.equal(r2fs.result.exitCode, 0, '3.4 resize2fs');
  st = r2fs.nextState;
  assert.equal(goalOf(st, 'lvm-lv-and-fs-extended').passed, true, '3.4 goal 3 passed after resize2fs');

  st = executeLinuxCommand(st, 'lvs', opts).nextState;
  const dfAfter = executeLinuxCommand(st, 'df -h /var/lib/postgresql', opts);
  assert.equal(dfAfter.result.exitCode, 0);
  assert(!dfAfter.result.stdout.join('\n').includes('99%'), '3.4 df -h updated below 70%');
  st = dfAfter.nextState;
  assert.equal(buildLinuxObservation(s34, st, 'a', 0).observation.passed, true, '3.4 PASS (lvextend + resize2fs)');

  // Also test lvextend -r -l +100%FREE path
  let st2 = s34.initialState();
  for (const cmd of ['df -h', 'lsblk', 'pvs', 'vgs', 'lvs', 'sudo pvcreate /dev/sdb', 'sudo vgextend vg_data /dev/sdb', 'sudo lvextend -r -l +100%FREE /dev/vg_data/lv_pg', 'lvs', 'df -h /var/lib/postgresql']) {
    const r = executeLinuxCommand(st2, cmd, opts);
    assert.equal(r.result.exitCode, 0, '3.4 -r +100%FREE cmd failed: ' + cmd);
    st2 = r.nextState;
  }
  assert.equal(buildLinuxObservation(s34, st2, 'a', 0).observation.passed, true, '3.4 PASS (lvextend -r -l +100%FREE)');
  console.log('PASS [Wave 2 · 3.4]: LVM extend PASS (+5G/resize2fs & -r +100%FREE) + Trap 1 (unresized FS) + Trap 2 (mkfs/lvreduce blocked) + Trap 3 (xfs_growfs on ext4)');
}

// 5h. Wave 2 Batch 4 — 4.1 Read-Only Network Passport: PASS + Traps 1, 2
{
  const s41 = LINUX_SCENARIO_CATALOG.find((s) => s.id === 'linux-net-ro-passport');
  assert(s41 && s41.code === '4.1' && s41.trackId === 'track-4-cross-topology', '4.1 RO scenario missing');
  const opts = { peerTargets: s41.peerTargets };
  const goalOf = (state, id) => {
    const g = s41.goals.find((x) => x.id === id);
    return { passed: g.check(state), failHint: g.failHint ? g.failHint(state) : undefined };
  };

  // Trap 2: ping-only without routes/ARP/ss must fail
  let stPingOnly = s41.initialState();
  const pOnly = executeLinuxCommand(stPingOnly, 'ping -c 2 10.10.4.1', opts);
  assert.equal(pOnly.result.exitCode, 0);
  stPingOnly = pOnly.nextState;
  assert.equal(buildLinuxObservation(s41, stPingOnly, 'a', 0).observation.passed, false, '4.1 Trap 2 ping-only must fail');

  // Trap 1: mutating network or /etc/resolv.conf locks scenario until host reset
  let stMut = s41.initialState();
  const mutIp = executeLinuxCommand(stMut, 'ip link set eth0 down', opts);
  assert.notEqual(mutIp.result.exitCode, 0, '4.1 Trap 1 ip link set down blocked');
  stMut = mutIp.nextState;
  for (const cmd of ['ip a', 'ip r', 'ip neigh', 'ss -tulpn', 'ping -c 2 10.10.4.1']) {
    stMut = executeLinuxCommand(stMut, cmd, opts).nextState;
  }
  assert.equal(goalOf(stMut, 'ro-ping-gw-intact').passed, false, '4.1 Trap 1 remains locked after mutation');
  assert(goalOf(stMut, 'ro-ping-gw-intact').failHint?.includes('Ловушка 1'), '4.1 Trap 1 failHint');

  const mutResolv = executeLinuxCommand(s41.initialState(), 'echo "nameserver 8.8.8.8" > /etc/resolv.conf', opts);
  assert.notEqual(mutResolv.result.exitCode, 0, '4.1 Trap 1 resolv.conf edit blocked');
  assert(mutResolv.nextState.flags.readOnlyViolation, '4.1 Trap 1 sets readOnlyViolation on resolv.conf');

  // Clean read-only pass (reset host)
  let st = s41.initialState();
  const ssRes = executeLinuxCommand(st, 'ss -tulpn', opts);
  const ssOut = ssRes.result.stdout.join('\n');
  assert(ssOut.includes(':22') && ssOut.includes(':80') && ssOut.includes(':443'), '4.1 ss shows :22, :80, :443');
  st = ssRes.nextState;
  for (const cmd of ['ip a', 'ip r', 'ip neigh', 'ping -c 2 10.10.4.1']) {
    const r = executeLinuxCommand(st, cmd, opts);
    assert.equal(r.result.exitCode, 0, '4.1 cmd failed: ' + cmd);
    st = r.nextState;
  }
  assert.equal(buildLinuxObservation(s41, st, 'a', 0).observation.passed, true, '4.1 PASS');
  console.log('PASS [Wave 2 · 4.1]: Read-Only passport PASS + Trap 1 (network/resolv mutation lock) + Trap 2 (ping-only)');
}

// 5i. Wave 2 Batch 4 — 4.2 Interface UP + IP/Mask: PASS + Traps 1, 2, 3
{
  const s42 = LINUX_SCENARIO_CATALOG.find((s) => s.id === 'linux-net-up-ip-mask');
  assert(s42 && s42.code === '4.2' && s42.trackId === 'track-4-cross-topology', '4.2 scenario missing');
  const opts = { peerTargets: s42.peerTargets };
  const goalOf = (state, id) => {
    const g = s42.goals.find((x) => x.id === id);
    return { passed: g.check(state), failHint: g.failHint ? g.failHint(state) : undefined };
  };

  let st = s42.initialState();
  st = executeLinuxCommand(st, 'ip a', opts).nextState;
  assert.equal(goalOf(st, 'net42-inspect-down').passed, true, '4.2 goal 1');

  // Trap 1: bare IP without /24 attaches /32 with warning
  const bareIp = executeLinuxCommand(st, 'ip addr add 10.10.20.15 dev eth0', opts);
  assert.equal(bareIp.result.exitCode, 0);
  assert(bareIp.result.stdout.join(' ').includes('/32'), '4.2 Trap 1 warns about /32');
  assert.equal(goalOf(bareIp.nextState, 'net42-assign-ip-24').passed, false, '4.2 Trap 1 /32 rejected');
  assert(goalOf(bareIp.nextState, 'net42-assign-ip-24').failHint?.includes('Ловушка 1'), '4.2 Trap 1 failHint');

  // Trap 3: gateway IP conflict 10.10.20.1/24
  const conflictIp = executeLinuxCommand(st, 'ip addr add 10.10.20.1/24 dev eth0', opts);
  assert.equal(goalOf(conflictIp.nextState, 'net42-assign-ip-24').passed, false, '4.2 Trap 3 conflict rejected');
  assert(goalOf(conflictIp.nextState, 'net42-assign-ip-24').failHint?.includes('Ловушка 3'), '4.2 Trap 3 failHint');

  // Trap 2: valid IP /24 while link is still DOWN -> ping fails
  st = executeLinuxCommand(st, 'ip addr add 10.10.20.15/24 dev eth0', opts).nextState;
  assert.equal(goalOf(st, 'net42-assign-ip-24').passed, true, '4.2 goal 2');
  const pingDown = executeLinuxCommand(st, 'ping -c 2 10.10.20.1', opts);
  assert.notEqual(pingDown.result.exitCode, 0, '4.2 Trap 2 ping fails while DOWN');
  assert.equal(goalOf(st, 'net42-link-up').passed, false, '4.2 Trap 2 link still DOWN');

  // Bring link UP + verify ip a + ping
  st = executeLinuxCommand(st, 'ip link set eth0 up', opts).nextState;
  assert.equal(goalOf(st, 'net42-link-up').passed, true, '4.2 goal 3');
  st = executeLinuxCommand(st, 'ip a', opts).nextState;
  const pingUp = executeLinuxCommand(st, 'ping -c 2 10.10.20.1', opts);
  assert.equal(pingUp.result.exitCode, 0, '4.2 ping passes when UP');
  st = pingUp.nextState;
  assert.equal(buildLinuxObservation(s42, st, 'a', 0).observation.passed, true, '4.2 PASS');
  console.log('PASS [Wave 2 · 4.2]: Interface UP + IP/24 PASS + Trap 1 (bare /32) + Trap 2 (DOWN) + Trap 3 (GW conflict)');
}

// 5j. Wave 2 Batch 4 — 4.3 Network Stack Recovery: PASS + Traps 1, 2, 3
{
  const s43 = LINUX_SCENARIO_CATALOG.find((s) => s.id === 'linux-net-stack-recovery');
  assert(s43 && s43.code === '4.3' && s43.trackId === 'track-4-cross-topology', '4.3 scenario missing');
  const opts = { peerTargets: s43.peerTargets };
  const goalOf = (state, id) => {
    const g = s43.goals.find((x) => x.id === id);
    return { passed: g.check(state), failHint: g.failHint ? g.failHint(state) : undefined };
  };

  let st = s43.initialState();
  for (const cmd of ['ip a', 'ip r', 'ip neigh']) {
    st = executeLinuxCommand(st, cmd, opts).nextState;
  }
  assert.equal(goalOf(st, 'net43-diagnose').passed, true, '4.3 goal 1');

  // Trap 1: add /24 without removing stale /28
  st = executeLinuxCommand(st, 'ip addr add 10.10.30.12/24 dev eth0', opts).nextState;
  assert.equal(goalOf(st, 'net43-fix-mask-clean').passed, false, '4.3 Trap 1 duplicate /28 must fail');
  assert(goalOf(st, 'net43-fix-mask-clean').failHint?.includes('Ловушка 1'), '4.3 Trap 1 failHint');
  st = executeLinuxCommand(st, 'ip addr del 10.10.30.12/28 dev eth0', opts).nextState;
  assert.equal(goalOf(st, 'net43-fix-mask-clean').passed, true, '4.3 goal 2');

  // Trap 2: ip route add default without del/replace returns RTNETLINK answers: File exists
  const trapRoute = executeLinuxCommand(st, 'ip route add default via 10.10.30.1 dev eth0', opts);
  assert.notEqual(trapRoute.result.exitCode, 0, '4.3 Trap 2 ip route add default must fail');
  assert(trapRoute.result.stderr.join(' ').includes('RTNETLINK answers: File exists'), '4.3 Trap 2 RTNETLINK File exists');

  st = executeLinuxCommand(st, 'ip route replace default via 10.10.30.1 dev eth0', opts).nextState;
  assert.equal(goalOf(st, 'net43-fix-default-gw').passed, true, '4.3 goal 3');

  // Trap 3: ping gateway only (without ip neigh REACHABLE and remote 10.99.30.10) must fail
  const pGw = executeLinuxCommand(st, 'ping -c 2 10.10.30.1', opts);
  assert.equal(pGw.result.exitCode, 0, '4.3 ping GW');
  st = pGw.nextState;
  assert.equal(goalOf(st, 'net43-verify-gw-neigh-remote').passed, false, '4.3 Trap 3 GW-only must fail');
  assert(goalOf(st, 'net43-verify-gw-neigh-remote').failHint?.includes('Ловушка 3'), '4.3 Trap 3 failHint');

  const neighRes = executeLinuxCommand(st, 'ip neigh', opts);
  assert(neighRes.result.stdout.join('\n').includes('REACHABLE'), '4.3 ip neigh REACHABLE');
  st = neighRes.nextState;
  const pRem = executeLinuxCommand(st, 'ping -c 2 10.99.30.10', opts);
  assert.equal(pRem.result.exitCode, 0, '4.3 remote ping 10.99.30.10');
  st = pRem.nextState;
  assert.equal(buildLinuxObservation(s43, st, 'a', 0).observation.passed, true, '4.3 PASS');
  console.log('PASS [Wave 2 · 4.3]: Stack recovery PASS + Trap 1 (dup /28) + Trap 2 (RTNETLINK File exists) + Trap 3 (GW-only)');
}

// 5k. Wave 2 Batch 4 — 4.1 <-> 9.1 migration & legacy alias resolution
{
  const s91 = LINUX_SCENARIO_CATALOG.find((s) => s.id === 'linux-cross-topology-vlan');
  assert(s91, 'Moved 9.1 scenario missing');
  assert.equal(s91.code, '9.1', 'linux-cross-topology-vlan must now be code 9.1');
  assert.equal(s91.trackId, 'track-9-integration', 'linux-cross-topology-vlan must be in track-9-integration');
  assert.equal(resolveLinuxScenarioByParam('9.1')?.id, 'linux-cross-topology-vlan');
  assert.equal(resolveLinuxScenarioByParam('4.1-sw1')?.id, 'linux-cross-topology-vlan');
  assert.equal(resolveLinuxScenarioByParam('sw1')?.id, 'linux-cross-topology-vlan');
  assert.equal(resolveLinuxScenarioByParam('linux-cross-topology-vlan')?.id, 'linux-cross-topology-vlan');
  assert.equal(resolveLinuxScenarioByParam('4.1')?.id, 'linux-net-ro-passport');
  assert.equal(LINUX_TRACKS.length, 11, 'intro plus ten tracks expected');
  console.log('PASS [Wave 2 · 4.1<->9.1]: SW1 moved to Track 9 as 9.1 with preserved scenarioRef + legacy aliases');
}

// 5l. Wave 2 Batch 5 — 6.1 Nginx Reverse Proxy: PASS + Traps 1, 2, 3
{
  const s61 = LINUX_SCENARIO_CATALOG.find((s) => s.id === 'linux-web-nginx-reverse-proxy');
  assert(s61 && s61.code === '6.1' && s61.trackId === 'track-6-web-proxy', '6.1 missing');
  const opts = { peerTargets: s61.peerTargets };
  const goalOf = (state, id) => {
    const g = s61.goals.find((x) => x.id === id);
    return { passed: g.check(state), failHint: g.failHint ? g.failHint(state) : undefined };
  };
  let st = s61.initialState();
  for (const cmd of ['ss -tulpn', 'cat /etc/nginx/sites-available/api.conf', 'curl -i -H "Host: api.corp.local" http://127.0.0.1/']) {
    const r = executeLinuxCommand(st, cmd, opts);
    assert.equal(r.result.exitCode, 0, '6.1 diag failed: ' + cmd);
    st = r.nextState;
  }
  assert.equal(goalOf(st, 'web61-diagnose').passed, true, '6.1 goal 1');

  // Trap 2a: broken syntax (missing semicolon) fails nginx -t
  const badSyntax = executeLinuxCommand(
    st,
    "printf 'server {\n    listen 80;\n    location / {\n        proxy_pass http://127.0.0.1:8080\n    }\n}\n' | sudo tee /etc/nginx/sites-available/api.conf",
    opts
  ).nextState;
  const badTest = executeLinuxCommand(badSyntax, 'sudo nginx -t', opts);
  assert.notEqual(badTest.result.exitCode, 0, '6.1 Trap 2 missing semicolon must fail nginx -t');

  // Trap 1: proxy_pass without Host & X-Real-IP -> 400 Bad Request, goal 2 blocked
  let stNoHdr = executeLinuxCommand(
    st,
    "printf 'server {\n    listen 80;\n    server_name api.corp.local;\n    location / {\n        proxy_pass http://127.0.0.1:8080;\n    }\n}\n' | sudo tee /etc/nginx/sites-available/api.conf",
    opts
  ).nextState;
  stNoHdr = executeLinuxCommand(stNoHdr, 'sudo nginx -t', opts).nextState;
  stNoHdr = executeLinuxCommand(stNoHdr, 'sudo systemctl reload nginx', opts).nextState;
  const curl400 = executeLinuxCommand(stNoHdr, 'curl -i -H "Host: api.corp.local" http://127.0.0.1/', opts);
  assert(curl400.result.stdout.join('\n').includes('400 Bad Request'), '6.1 Trap 1 missing headers must return 400');
  assert.equal(goalOf(stNoHdr, 'web61-config-proxy').passed, false, '6.1 Trap 1 goal 2 blocked');
  assert(goalOf(stNoHdr, 'web61-config-proxy').failHint?.includes('Ловушка 1'), '6.1 Trap 1 failHint');

  // Valid config
  st = executeLinuxCommand(
    st,
    "printf 'server {\n    listen 80;\n    server_name api.corp.local;\n    location / {\n        proxy_pass http://127.0.0.1:8080;\n        proxy_set_header Host $host;\n        proxy_set_header X-Real-IP $remote_addr;\n    }\n}\n' | sudo tee /etc/nginx/sites-available/api.conf",
    opts
  ).nextState;
  assert.equal(goalOf(st, 'web61-config-proxy').passed, true, '6.1 goal 2');

  // Trap 2b: reload WITHOUT fresh nginx -t -> goal 3 blocked
  const stNoTest = executeLinuxCommand(st, 'sudo systemctl reload nginx', opts).nextState;
  assert.equal(goalOf(stNoTest, 'web61-test-and-reload').passed, false, '6.1 Trap 2 reload without nginx -t blocked');
  assert(goalOf(stNoTest, 'web61-test-and-reload').failHint?.includes('Ловушка 2'), '6.1 Trap 2 failHint');

  // Proper nginx -t + reload
  st = executeLinuxCommand(st, 'sudo nginx -t', opts).nextState;
  st = executeLinuxCommand(st, 'sudo systemctl reload nginx', opts).nextState;
  assert.equal(goalOf(st, 'web61-test-and-reload').passed, true, '6.1 goal 3');

  // Trap 3: direct curl to :8080 bypasses proxy -> goal 4 blocked
  st = executeLinuxCommand(st, 'curl -i http://127.0.0.1:8080/', opts).nextState;
  assert.equal(goalOf(st, 'web61-verify-curl').passed, false, '6.1 Trap 3 direct :8080 must not pass');
  assert(goalOf(st, 'web61-verify-curl').failHint?.includes('Ловушка 3'), '6.1 Trap 3 failHint');

  // Verify via port 80
  const okProxy = executeLinuxCommand(st, 'curl -i -H "Host: api.corp.local" http://127.0.0.1/', opts);
  assert(okProxy.result.stdout.join('\n').includes('200 OK'), '6.1 proxy curl 200 OK');
  st = okProxy.nextState;
  assert.equal(buildLinuxObservation(s61, st, 'a', 0).observation.passed, true, '6.1 PASS');
  console.log('PASS [Wave 2 · 6.1]: Nginx Reverse Proxy PASS + Trap 1 (no headers) + Trap 2 (syntax/no nginx -t) + Trap 3 (direct :8080)');
}

// 5m. Wave 2 Batch 5 — 6.2 502/504 + PostgreSQL Incident: PASS + Traps 1, 2, 3
{
  const s62 = LINUX_SCENARIO_CATALOG.find((s) => s.id === 'linux-web-502-504-postgres');
  assert(s62 && s62.code === '6.2' && s62.trackId === 'track-6-web-proxy', '6.2 missing');
  const opts = { peerTargets: s62.peerTargets };
  const goalOf = (state, id) => {
    const g = s62.goals.find((x) => x.id === id);
    return { passed: g.check(state), failHint: g.failHint ? g.failHint(state) : undefined };
  };

  // Trap 1: blind restart nginx without checking logs/ports
  const blind = executeLinuxCommand(s62.initialState(), 'sudo systemctl restart nginx', opts);
  assert(blind.result.stdout.join(' ').includes('Ловушка 1'), '6.2 Trap 1 blind restart warning');
  assert.equal(goalOf(blind.nextState, 'web62-diagnose-chain').passed, false, '6.2 Trap 1 diag not passed');

  let st = s62.initialState();
  const c502 = executeLinuxCommand(st, 'curl -i http://127.0.0.1/api/orders', opts);
  assert(c502.result.stdout.join('\n').includes('502 Bad Gateway'), '6.2 starts with 502');
  st = c502.nextState;
  for (const cmd of ['cat /var/log/nginx/error.log', 'ss -tulpn', 'journalctl -u app-backend']) {
    st = executeLinuxCommand(st, cmd, opts).nextState;
  }
  assert.equal(goalOf(st, 'web62-diagnose-chain').passed, true, '6.2 goal 1');

  // Trap 2: fix only port :9000 (keep timeout 3s and postgresql down) -> 500 on orders, 504 on reports
  let stHalf = executeLinuxCommand(st, 'sudo sed -i "s/127.0.0.1:9090/127.0.0.1:9000/" /etc/nginx/sites-available/prod.conf', opts).nextState;
  // Trap 3: without nginx -t + reload
  assert.equal(goalOf(stHalf, 'web62-fix-nginx-upstream-timeout').passed, false, '6.2 Trap 3 not tested/reloaded');
  stHalf = executeLinuxCommand(stHalf, 'sudo nginx -t', opts).nextState;
  stHalf = executeLinuxCommand(stHalf, 'sudo systemctl reload nginx', opts).nextState;
  assert.equal(goalOf(stHalf, 'web62-fix-nginx-upstream-timeout').passed, false, '6.2 Trap 2 timeout 3s still fails');
  assert(goalOf(stHalf, 'web62-fix-nginx-upstream-timeout').failHint?.includes('Ловушка 2'), '6.2 Trap 2 timeout hint');
  const c500 = executeLinuxCommand(stHalf, 'curl -i http://127.0.0.1/api/orders', opts);
  assert(c500.result.stdout.join('\n').includes('500 Internal Server Error'), '6.2 DB down gives 500');
  const c504 = executeLinuxCommand(stHalf, 'curl -i http://127.0.0.1/api/reports', opts);
  assert(c504.result.stdout.join('\n').includes('504 Gateway Timeout'), '6.2 3s timeout gives 504 on reports');

  // Full fix: timeout 30s + nginx -t + reload + start postgresql + verify both endpoints
  st = executeLinuxCommand(stHalf, 'sudo sed -i "s/proxy_read_timeout 3s;/proxy_read_timeout 30s;/" /etc/nginx/sites-available/prod.conf', opts).nextState;
  st = executeLinuxCommand(st, 'sudo nginx -t', opts).nextState;
  st = executeLinuxCommand(st, 'sudo systemctl reload nginx', opts).nextState;
  assert.equal(goalOf(st, 'web62-fix-nginx-upstream-timeout').passed, true, '6.2 goal 2');
  st = executeLinuxCommand(st, 'sudo systemctl start postgresql', opts).nextState;
  assert.equal(goalOf(st, 'web62-start-postgresql').passed, true, '6.2 goal 3');

  const okOrd = executeLinuxCommand(st, 'curl -i http://127.0.0.1/api/orders', opts);
  assert(okOrd.result.stdout.join('\n').includes('200 OK'), '6.2 orders 200 OK');
  st = okOrd.nextState;
  assert.equal(goalOf(st, 'web62-verify-both-endpoints').passed, false, '6.2 Trap 2 must also verify /api/reports');
  const okRep = executeLinuxCommand(st, 'curl -i http://127.0.0.1/api/reports', opts);
  assert(okRep.result.stdout.join('\n').includes('200 OK'), '6.2 reports 200 OK');
  st = okRep.nextState;
  assert.equal(buildLinuxObservation(s62, st, 'a', 0).observation.passed, true, '6.2 PASS');
  console.log('PASS [Wave 2 · 6.2]: 502/504+PostgreSQL PASS + Trap 1 (blind restart) + Trap 2 (500/504 partial fix) + Trap 3 (nginx -t)');
}

// 5n. Wave 2 Batch 5 — 6.3 HTTPS/TLS + 301 Redirect: PASS + Traps 1, 2, 3
{
  const s63 = LINUX_SCENARIO_CATALOG.find((s) => s.id === 'linux-web-https-tls-redirect');
  assert(s63 && s63.code === '6.3' && s63.trackId === 'track-6-web-proxy', '6.3 missing');
  const opts = { peerTargets: s63.peerTargets };
  const goalOf = (state, id) => {
    const g = s63.goals.find((x) => x.id === id);
    return { passed: g.check(state), failHint: g.failHint ? g.failHint(state) : undefined };
  };

  let st = s63.initialState();
  const expCheck = executeLinuxCommand(st, 'openssl x509 -in /etc/ssl/certs/portal-expired.crt -noout -dates -subject', opts);
  assert(expCheck.result.stdout.join('\n').includes('Nov 24'), '6.3 expired cert date');
  st = expCheck.nextState;
  st = executeLinuxCommand(st, 'curl -I http://portal.corp.local', opts).nextState;
  assert.equal(goalOf(st, 'web63-diagnose-tls').passed, true, '6.3 goal 1');

  // Trap 1: cert/key mismatch -> nginx -t fails with key values mismatch
  const stMismatch = executeLinuxCommand(st, 'sudo sed -i "s/portal-expired.crt/portal-new.crt/" /etc/nginx/sites-available/portal.conf', opts).nextState;
  const mismatchTest = executeLinuxCommand(stMismatch, 'sudo nginx -t', opts);
  assert.notEqual(mismatchTest.result.exitCode, 0, '6.3 Trap 1 cert/key mismatch must fail nginx -t');
  assert(mismatchTest.result.stderr.join(' ').includes('key values mismatch'), '6.3 Trap 1 key values mismatch error');
  assert.equal(goalOf(stMismatch, 'web63-attach-new-pair').passed, false, '6.3 Trap 1 goal 2 blocked');

  // Trap 2: redirect loop inside 443 block
  const stLoop = executeLinuxCommand(
    st,
    "printf 'server {\n    listen 80;\n    server_name portal.corp.local;\n    return 301 https://$host$request_uri;\n}\nserver {\n    listen 443 ssl;\n    server_name portal.corp.local;\n    ssl_certificate /etc/ssl/certs/portal-new.crt;\n    ssl_certificate_key /etc/ssl/private/portal-new.key;\n    return 301 https://$host$request_uri;\n}\n' | sudo tee /etc/nginx/sites-available/portal.conf",
    opts
  ).nextState;
  assert.equal(goalOf(stLoop, 'web63-http-301-redirect').passed, false, '6.3 Trap 2 redirect loop blocked');
  assert(goalOf(stLoop, 'web63-http-301-redirect').failHint?.includes('Ловушка 2'), '6.3 Trap 2 failHint');

  // Proper config + reload
  st = executeLinuxCommand(
    st,
    "printf 'server {\n    listen 80;\n    server_name portal.corp.local;\n    return 301 https://$host$request_uri;\n}\nserver {\n    listen 443 ssl;\n    server_name portal.corp.local;\n    ssl_certificate /etc/ssl/certs/portal-new.crt;\n    ssl_certificate_key /etc/ssl/private/portal-new.key;\n    location / {\n        return 200 Portal_OK;\n    }\n}\n' | sudo tee /etc/nginx/sites-available/portal.conf",
    opts
  ).nextState;
  st = executeLinuxCommand(st, 'sudo nginx -t', opts).nextState;
  st = executeLinuxCommand(st, 'sudo systemctl reload nginx', opts).nextState;
  assert.equal(goalOf(st, 'web63-attach-new-pair').passed, true, '6.3 goal 2');
  assert.equal(goalOf(st, 'web63-http-301-redirect').passed, true, '6.3 goal 3');

  // Trap 3: curl -I http + curl -k https WITHOUT verifying new cert dates -> goal 4 still blocked
  const h301 = executeLinuxCommand(st, 'curl -I http://portal.corp.local', opts);
  assert(h301.result.stdout.join('\n').includes('301 Moved Permanently'), '6.3 HTTP 301');
  st = h301.nextState;
  const h200 = executeLinuxCommand(st, 'curl -k -I https://portal.corp.local', opts);
  assert(h200.result.stdout.join('\n').includes('200 OK'), '6.3 HTTPS 200');
  st = h200.nextState;
  assert.equal(goalOf(st, 'web63-verify-reload-and-tls').passed, false, '6.3 Trap 3 curl -k without cert date check blocked');
  assert(goalOf(st, 'web63-verify-reload-and-tls').failHint?.includes('Ловушка 3'), '6.3 Trap 3 failHint');

  // Check new cert dates via openssl -> PASS
  st = executeLinuxCommand(st, 'openssl x509 -in /etc/ssl/certs/portal-new.crt -noout -dates', opts).nextState;
  assert.equal(buildLinuxObservation(s63, st, 'a', 0).observation.passed, true, '6.3 PASS');
  console.log('PASS [Wave 2 · 6.3]: HTTPS/TLS + 301 PASS + Trap 1 (key mismatch) + Trap 2 (443 loop) + Trap 3 (curl -k without cert check)');
}

// 5o. Wave 2 Batch 5 — 6.4 Squid Forward Proxy ACL: PASS + Traps 1, 2, 3
{
  const s64 = LINUX_SCENARIO_CATALOG.find((s) => s.id === 'linux-web-squid-forward-proxy');
  assert(s64 && s64.code === '6.4' && s64.trackId === 'track-6-web-proxy', '6.4 missing');
  const opts = { peerTargets: s64.peerTargets };
  const goalOf = (state, id) => {
    const g = s64.goals.find((x) => x.id === id);
    return { passed: g.check(state), failHint: g.failHint ? g.failHint(state) : undefined };
  };

  let st = s64.initialState();
  for (const cmd of ['cat /etc/squid/squid.conf', 'ss -tulpn', 'cat /var/log/squid/access.log', 'curl -x http://127.0.0.1:3128 http://example.org']) {
    const r = executeLinuxCommand(st, cmd, opts);
    assert.equal(r.result.exitCode, 0, '6.4 diag failed: ' + cmd);
    st = r.nextState;
  }
  assert.equal(goalOf(st, 'web64-diagnose-squid').passed, true, '6.4 goal 1');

  // Trap 1: open proxy (http_access allow all)
  const stOpen = executeLinuxCommand(
    st,
    "printf 'http_port 3128\nhttp_access allow all\n' | sudo tee /etc/squid/squid.conf",
    opts
  ).nextState;
  assert.equal(goalOf(stOpen, 'web64-configure-acl-order').passed, false, '6.4 Trap 1 open proxy blocked');
  assert(goalOf(stOpen, 'web64-configure-acl-order').failHint?.includes('Ловушка 1'), '6.4 Trap 1 failHint');

  // Trap 2: wrong ACL order (allow corp_net ABOVE deny metadata) -> 169.254.169.254 leaks 200 OK
  let stWrongOrder = executeLinuxCommand(
    st,
    "printf 'http_port 3128\nacl Safe_ports port 80 443\nacl corp_net src 10.50.0.0/24\nacl metadata dst 169.254.169.254/32\nhttp_access allow corp_net\nhttp_access deny metadata\nhttp_access deny all\n' | sudo tee /etc/squid/squid.conf",
    opts
  ).nextState;
  stWrongOrder = executeLinuxCommand(stWrongOrder, 'sudo squid -k parse', opts).nextState;
  stWrongOrder = executeLinuxCommand(stWrongOrder, 'sudo systemctl reload squid', opts).nextState;
  const leakMeta = executeLinuxCommand(stWrongOrder, 'curl -x http://127.0.0.1:3128 http://169.254.169.254/latest/meta-data', opts);
  assert(leakMeta.result.stdout.join('\n').includes('200 OK'), '6.4 Trap 2 wrong ACL order leaks metadata');
  assert.equal(goalOf(stWrongOrder, 'web64-configure-acl-order').passed, false, '6.4 Trap 2 blocked');
  assert(goalOf(stWrongOrder, 'web64-configure-acl-order').failHint?.includes('Ловушка 2'), '6.4 Trap 2 failHint');

  // Proper ACL order: deny metadata ABOVE allow corp_net + deny all
  st = executeLinuxCommand(
    st,
    "printf 'http_port 3128\nacl SSL_ports port 443\nacl Safe_ports port 80 443\nacl CONNECT method CONNECT\nacl corp_net src 10.50.0.0/24\nacl metadata dst 169.254.169.254/32\nhttp_access deny !Safe_ports\nhttp_access deny CONNECT !SSL_ports\nhttp_access deny metadata\nhttp_access allow corp_net\nhttp_access deny all\n' | sudo tee /etc/squid/squid.conf",
    opts
  ).nextState;
  assert.equal(goalOf(st, 'web64-configure-acl-order').passed, true, '6.4 goal 2');

  // Trap 3a: reload without squid -k parse
  const stNoParse = executeLinuxCommand(st, 'sudo systemctl reload squid', opts).nextState;
  assert.equal(goalOf(stNoParse, 'web64-parse-and-reload').passed, false, '6.4 Trap 3 no parse blocked');
  assert(goalOf(stNoParse, 'web64-parse-and-reload').failHint?.includes('Ловушка 3'), '6.4 Trap 3 failHint');

  st = executeLinuxCommand(st, 'sudo squid -k parse', opts).nextState;
  st = executeLinuxCommand(st, 'sudo systemctl reload squid', opts).nextState;
  assert.equal(goalOf(st, 'web64-parse-and-reload').passed, true, '6.4 goal 3');

  // Trap 3b: direct curl without -x
  st = executeLinuxCommand(st, 'curl http://example.org', opts).nextState;
  assert.equal(goalOf(st, 'web64-verify-proxy-outcomes').passed, false, '6.4 Trap 3 direct curl blocked');

  // Verify both proxy outcomes
  const okExt = executeLinuxCommand(st, 'curl -x http://127.0.0.1:3128 http://example.org', opts);
  assert(okExt.result.stdout.join('\n').includes('200 OK'), '6.4 proxy example.org 200 OK');
  st = okExt.nextState;
  const denyMeta = executeLinuxCommand(st, 'curl -x http://127.0.0.1:3128 http://169.254.169.254/latest/meta-data', opts);
  assert(denyMeta.result.stdout.join('\n').includes('403 Forbidden'), '6.4 proxy metadata 403 Forbidden');
  st = denyMeta.nextState;
  assert.equal(buildLinuxObservation(s64, st, 'a', 0).observation.passed, true, '6.4 PASS');
  console.log('PASS [Wave 2 · 6.4]: Squid Forward Proxy PASS + Trap 1 (allow all) + Trap 2 (ACL order/IMDS leak) + Trap 3 (no parse/direct curl)');
}


// ── Wave 2 · Batch 6 · Lab 7.1: WireGuard Site-to-Site (VLSM AllowedIPs + 3 Traps) ──
{
  const s71 = LINUX_SCENARIO_CATALOG.find((s) => s.id === 'linux-vpn-wireguard-s2s');
  assert(s71, '7.1 scenario present');
  assert.equal(s71.code, '7.1');
  assert.equal(s71.trackId, 'track-7-vpn');

  // Trap 1: AllowedIPs only 10.255.0.2/32 (tunnel pings, branch LAN 10.10.0.140 unreachable)
  let st = s71.initialState();
  st = executeLinuxCommand(st, 'cat /etc/wireguard/hq.key').nextState;
  st = executeLinuxCommand(st, 'cat /etc/wireguard/branch.pub').nextState;
  st = executeLinuxCommand(st, 'ip r').nextState;
  st = executeLinuxCommand(
    st,
    'printf "[Interface]\nAddress = 10.255.0.1/30\nListenPort = 51820\nPrivateKey = qK7mN3pR9vX2cB5fH8jL1nP4sT7wY0zA3dG6kM9qV2U=\n\n[Peer]\nPublicKey = B4rT8nM2qX6cV9fH1jL5pS7wY3zA0dG4kN8mP2vU9E4=\nEndpoint = 198.51.100.10:51820\nAllowedIPs = 10.255.0.2/32\n" > /etc/wireguard/wg0.conf'
  ).nextState;
  st = executeLinuxCommand(st, 'wg-quick up wg0').nextState;
  const pTun = executeLinuxCommand(st, 'ping -c 2 10.255.0.2', { peerTargets: s71.peerTargets });
  assert.equal(pTun.result.exitCode, 0, '7.1 Trap 1: tunnel ping succeeds');
  const pLanFail = executeLinuxCommand(pTun.nextState, 'ping -c 2 10.10.0.140', { peerTargets: s71.peerTargets });
  assert(pLanFail.result.stdout.join('\n').includes('Ловушка 1'), '7.1 Trap 1: branch LAN ping fails with Trap 1');
  assert.equal(buildLinuxObservation(s71, pLanFail.nextState, 'a', 0).observation.passed, false, '7.1 Trap 1 must NOT pass');

  // Trap 2: AllowedIPs = 0.0.0.0/0 (WAN hijack)
  let st2 = s71.initialState();
  st2 = executeLinuxCommand(
    st2,
    'printf "[Interface]\nAddress = 10.255.0.1/30\nListenPort = 51820\nPrivateKey = qK7mN3pR9vX2cB5fH8jL1nP4sT7wY0zA3dG6kM9qV2U=\n\n[Peer]\nPublicKey = B4rT8nM2qX6cV9fH1jL5pS7wY3zA0dG4kN8mP2vU9E4=\nEndpoint = 198.51.100.10:51820\nAllowedIPs = 0.0.0.0/0\n" > /etc/wireguard/wg0.conf'
  ).nextState;
  const up2 = executeLinuxCommand(st2, 'wg-quick up wg0');
  assert(up2.result.stdout.join('\n').includes('Ловушка 2'), '7.1 Trap 2 warning on 0.0.0.0/0');
  assert.equal(buildLinuxObservation(s71, up2.nextState, 'a', 0).observation.passed, false, '7.1 Trap 2 must NOT pass');

  // Trap 3a: /24 overlap with HQ 10.10.0.0/25
  let st3 = s71.initialState();
  st3 = executeLinuxCommand(
    st3,
    'printf "[Interface]\nAddress = 10.255.0.1/30\nListenPort = 51820\nPrivateKey = qK7mN3pR9vX2cB5fH8jL1nP4sT7wY0zA3dG6kM9qV2U=\n\n[Peer]\nPublicKey = B4rT8nM2qX6cV9fH1jL5pS7wY3zA0dG4kN8mP2vU9E4=\nEndpoint = 198.51.100.10:51820\nAllowedIPs = 10.255.0.2/32, 10.10.0.0/24\n" > /etc/wireguard/wg0.conf'
  ).nextState;
  const up3 = executeLinuxCommand(st3, 'wg-quick up wg0');
  assert(up3.result.stdout.join('\n').includes('Ловушка 3'), '7.1 Trap 3 warning on /24 overlap');
  assert.equal(buildLinuxObservation(s71, up3.nextState, 'a', 0).observation.passed, false, '7.1 Trap 3a must NOT pass');

  // Trap 3b: swapped keys -> no handshake
  let st3b = s71.initialState();
  st3b = executeLinuxCommand(
    st3b,
    'printf "[Interface]\nAddress = 10.255.0.1/30\nListenPort = 51820\nPrivateKey = qK7mN3pR9vX2cB5fH8jL1nP4sT7wY0zA3dG6kM9qV2U=\n\n[Peer]\nPublicKey = H8pL4mN9qR2vX5cB7fJ1kT3wY6zA0dG8sM2nP5vU1W0=\nEndpoint = 198.51.100.10:51820\nAllowedIPs = 10.255.0.2/32, 10.10.0.128/26\n" > /etc/wireguard/wg0.conf'
  ).nextState;
  const up3b = executeLinuxCommand(st3b, 'wg-quick up wg0');
  assert(up3b.result.stdout.join('\n').includes('Ловушка 3'), '7.1 Trap 3b swapped keys warning');
  assert.equal(buildLinuxObservation(s71, up3b.nextState, 'a', 0).observation.passed, false, '7.1 Trap 3b must NOT pass');

  // Happy path (also verifies legacy 10.10.128/26 & 10.10.140 graceful normalization)
  let ok = s71.initialState();
  ok = executeLinuxCommand(ok, 'cat /etc/wireguard/hq.key').nextState;
  ok = executeLinuxCommand(ok, 'cat /etc/wireguard/branch.pub').nextState;
  ok = executeLinuxCommand(ok, 'ip r').nextState;
  ok = executeLinuxCommand(
    ok,
    'printf "[Interface]\nAddress = 10.255.0.1/30\nListenPort = 51820\nPrivateKey = qK7mN3pR9vX2cB5fH8jL1nP4sT7wY0zA3dG6kM9qV2U=\n\n[Peer]\nPublicKey = B4rT8nM2qX6cV9fH1jL5pS7wY3zA0dG4kN8mP2vU9E4=\nEndpoint = 198.51.100.10:51820\nAllowedIPs = 10.255.0.2/32, 10.10.0.128/26\n" > /etc/wireguard/wg0.conf'
  ).nextState;
  ok = executeLinuxCommand(ok, 'wg-quick up wg0').nextState;
  ok = executeLinuxCommand(ok, 'wg show').nextState;
  ok = executeLinuxCommand(ok, 'ping -c 2 10.255.0.2', { peerTargets: s71.peerTargets }).nextState;
  ok = executeLinuxCommand(ok, 'ping -c 2 10.10.0.140', { peerTargets: s71.peerTargets }).nextState;
  assert.equal(buildLinuxObservation(s71, ok, 'a', 0).observation.passed, true, '7.1 PASS');
  console.log('PASS [Wave 2 · 7.1]: WireGuard S2S VLSM PASS + Trap 1 (tunnel-only) + Trap 2 (0.0.0.0/0) + Trap 3 (/24 overlap & swapped keys)');
}

// ── Wave 2 · Batch 6 · Lab 7.2: WireGuard FORWARD DROP + PMTUD/MTU blackhole + 3 Traps ──
{
  const s72 = LINUX_SCENARIO_CATALOG.find((s) => s.id === 'linux-vpn-wireguard-mtu-forward');
  assert(s72, '7.2 scenario present');
  assert.equal(s72.code, '7.2');

  let st = s72.initialState();
  st = executeLinuxCommand(st, 'wg show').nextState;
  st = executeLinuxCommand(st, 'iptables -L -nv').nextState;
  st = executeLinuxCommand(st, 'ip a').nextState;

  // Trap 3a: useless restart of wg0 without fixing FORWARD/MTU
  const useless = executeLinuxCommand(st, 'systemctl restart wg-quick@wg0');
  assert(useless.result.stdout.join('\n').includes('Ловушка 3'), '7.2 Trap 3a useless wg0 restart');

  // Trap 3b: iptables -P FORWARD ACCEPT (blanket policy open)
  const wideOpen = executeLinuxCommand(st, 'iptables -P FORWARD ACCEPT');
  assert(wideOpen.result.stdout.join('\n').includes('Ловушка 3'), '7.2 Trap 3b policy ACCEPT warning');
  assert.equal(buildLinuxObservation(s72, wideOpen.nextState, 'a', 0).observation.passed, false, '7.2 Trap 3b must NOT pass');

  // Trap 2: one-way FORWARD only
  let st2 = executeLinuxCommand(st, 'iptables -A FORWARD -i eth1 -o wg0 -j ACCEPT').nextState;
  const oneWayPing = executeLinuxCommand(st2, 'ping -c 2 10.40.2.20', { peerTargets: s72.peerTargets });
  assert(oneWayPing.result.stdout.join('\n').includes('Ловушка 2'), '7.2 Trap 2 one-way FORWARD');

  // Trap 1: bidirectional FORWARD ok, small ping succeeds, but MTU 1500 still breaks HTTPS & DF-1400
  st2 = executeLinuxCommand(st2, 'iptables -A FORWARD -i wg0 -o eth1 -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT').nextState;
  const smallOk = executeLinuxCommand(st2, 'ping -c 2 10.40.2.20', { peerTargets: s72.peerTargets });
  assert.equal(smallOk.result.exitCode, 0, '7.2 small ping succeeds');
  assert(smallOk.result.stdout.join('\n').includes('Ловушка 1'), '7.2 Trap 1 warns about MTU 1500 / HTTPS');
  const curlFail = executeLinuxCommand(smallOk.nextState, 'curl -i https://10.40.2.20');
  assert.notEqual(curlFail.result.exitCode, 0, '7.2 Trap 1: HTTPS times out under PMTUD blackhole');
  assert.equal(buildLinuxObservation(s72, curlFail.nextState, 'a', 0).observation.passed, false, '7.2 Trap 1 must NOT pass');

  // Fix MTU (1420) + verify HTTPS 200 OK -> PASS
  let fixed = executeLinuxCommand(curlFail.nextState, 'ip link set wg0 mtu 1420').nextState;
  const curlOk = executeLinuxCommand(fixed, 'curl -i https://10.40.2.20');
  assert.equal(curlOk.result.exitCode, 0, '7.2 HTTPS succeeds after MTU 1420');
  assert(curlOk.result.stdout.join('\n').includes('HTTP/1.1 200 OK'), '7.2 HTTP/1.1 200 OK');
  assert.equal(buildLinuxObservation(s72, curlOk.nextState, 'a', 0).observation.passed, true, '7.2 PASS (MTU fix)');

  // Alternate valid path: TCPMSS clamp in mangle table also passes
  let fixedMss = executeLinuxCommand(
    curlFail.nextState,
    'iptables -t mangle -A FORWARD -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --clamp-mss-to-pmtu'
  ).nextState;
  fixedMss = executeLinuxCommand(fixedMss, 'curl -i https://10.40.2.20').nextState;
  assert.equal(buildLinuxObservation(s72, fixedMss, 'a', 0).observation.passed, true, '7.2 PASS (TCPMSS clamp)');
  console.log('PASS [Wave 2 · 7.2]: WireGuard FORWARD+PMTUD PASS (MTU & TCPMSS) + Trap 1 (small ping) + Trap 2 (one-way) + Trap 3 (ACCEPT/restart)');
}

// ── Wave 2 · Batch 6 · Lab 9.3: strongSwan ↔ Cisco ISR IPsec S2S + 3 Traps ──
{
  const s93 = LINUX_SCENARIO_CATALOG.find((s) => s.id === 'linux-cisco-ipsec-s2s');
  assert(s93, '9.3 scenario present');
  assert.equal(s93.code, '9.3');
  assert.equal(s93.trackId, 'track-9-integration');
  assert.equal(s93.linkedSwitchScenario, true);

  const sw93 = makeLinkedSwitch('linux-cisco-ipsec-s2s');
  const evalIpsecRt = (host) => {
    const isr = sw93.getState().devices.sw1;
    const gi00 = isr.interfaces['GigabitEthernet0/0'];
    const ciscoCryptoMapApplied = gi00?.cryptoMap === 'VPN-MAP';
    const pol = Object.values(isr.natVpn?.isakmpPolicies ?? {}).find(
      (p) => (p.encryption === 'aes 256' || p.encryption === 'aes-256') && p.hash === 'sha256' && p.authentication === 'pre-share' && p.group === 14
    );
    const ciscoPolicyOk = Boolean(pol);
    const local = evaluateStrongSwanLocal(host.ipsec, host.vfs['/etc/ipsec.conf']?.content, host.vfs['/etc/ipsec.secrets']?.content);
    const phase1Up = Boolean(gi00?.adminUp && ciscoCryptoMapApplied && ciscoPolicyOk && host.ipsec.serviceActive && local.loadedIkeOk && local.pskOk);
    const phase2Up = Boolean(phase1Up && local.phase2SelectorsMatch);
    const failureReason = !ciscoCryptoMapApplied ? 'NO_CRYPTO_MAP_APPLIED' : !ciscoPolicyOk ? 'NO_PROPOSAL_CHOSEN' : !phase2Up ? 'TS_UNACCEPTABLE' : undefined;
    isr.natVpn.ipsecRuntime = {
      phase1Up, phase2Up, failureReason,
      localAddr: '203.0.113.2', peerAddr: '203.0.113.1',
      localIdent: '10.60.2.0/255.255.255.0/0/0', remoteIdent: '10.60.1.0/255.255.255.0/0/0',
      pktsEncaps: host.ipsec.pktsEncaps, pktsDecaps: host.ipsec.pktsDecaps,
    };
    return { phase1Up, phase2Up, failureReason, ciscoPolicyOk, ciscoCryptoMapApplied };
  };
  const makeExt93 = (host) => (target) => {
    const rt = evalIpsecRt(host);
    if (target === '__ipsec_p1__') return { ok: rt.ciscoPolicyOk && rt.ciscoCryptoMapApplied, detail: rt.failureReason ?? 'ok' };
    return { ok: rt.phase2Up, detail: rt.failureReason ?? 'ok' };
  };

  let st = s93.initialState();
  // Trap 1: Linux-only diagnosis does NOT satisfy diagnose-both
  st = executeLinuxCommand(st, 'ipsec statusall', { externalIpsec: evalIpsecRt(st) }).nextState;
  st = executeLinuxCommand(st, 'cat /etc/ipsec.conf', { externalIpsec: evalIpsecRt(st) }).nextState;
  assert.equal(buildLinuxObservation(s93, st, 'a', 0, makeExt93(st)).goalResults[0].passed, false, '9.3 Trap 1: one-sided diag must fail');

  // Inspect Cisco side -> Goal 1 passes
  const sh1 = sw93.execute('show crypto isakmp sa');
  assert(!sh1.error && sh1.output.includes('MM_NO_STATE'), '9.3 ISR initial MM_NO_STATE');
  st = { ...st, ipsec: { ...st.ipsec, inspectedCiscoSide: true }, flags: { ...st.flags, ranCommands: [...(st.flags.ranCommands ?? []), 'cisco-ipsec-diag'] } };
  assert.equal(buildLinuxObservation(s93, st, 'a', 0, makeExt93(st)).goalResults[0].passed, true, '9.3 Goal 1 PASS');

  // Fix Cisco Phase 1 + crypto map on Gi0/0
  for (const c of ['enable', 'configure terminal', 'crypto isakmp policy 10', 'encryption aes 256', 'group 14', 'exit', 'interface GigabitEthernet0/0', 'crypto map VPN-MAP', 'end']) {
    const r = sw93.execute(c);
    assert(!r.error, '9.3 Cisco cmd failed: ' + c + ' -> ' + r.output);
  }
  const rtAfterCisco = evalIpsecRt(st);
  assert.equal(rtAfterCisco.phase1Up, true, '9.3 Phase 1 UP after Cisco fix');
  assert.equal(rtAfterCisco.phase2Up, false, '9.3 Trap 2: Phase 2 still DOWN (TS_UNACCEPTABLE)');
  const shIsakmpUp = sw93.execute('show crypto isakmp sa');
  assert(shIsakmpUp.output.includes('QM_IDLE'), '9.3 Cisco QM_IDLE after Phase 1 fix');
  const pingTrap2 = executeLinuxCommand(st, 'ping -c 2 10.60.2.10', { externalIpsec: rtAfterCisco, peerTargets: s93.peerTargets });
  assert(pingTrap2.result.stdout.join('\n').includes('TS_UNACCEPTABLE'), '9.3 Trap 2 TS_UNACCEPTABLE on ping');

  // Fix Linux rightsubnet=10.60.2.0/24 and reload strongSwan -> Phase 2 UP
  st = executeLinuxCommand(st, "sed -i 's|10.60.20.0/24|10.60.2.0/24|' /etc/ipsec.conf", { externalIpsec: evalIpsecRt(st) }).nextState;
  st = executeLinuxCommand(st, 'ipsec reload', { externalIpsec: evalIpsecRt(st) }).nextState;
  assert.equal(evalIpsecRt(st).phase2Up, true, '9.3 Phase 2 UP after Linux fix');

  // Trap 3: ping + ipsec statusall WITHOUT Cisco show crypto ipsec sa -> Goal 4 still false!
  st = executeLinuxCommand(st, 'ping -c 2 -I 10.60.1.1 10.60.2.10', { externalIpsec: evalIpsecRt(st), peerTargets: s93.peerTargets }).nextState;
  st = executeLinuxCommand(st, 'ipsec statusall', { externalIpsec: evalIpsecRt(st) }).nextState;
  assert.equal(buildLinuxObservation(s93, st, 'a', 0, makeExt93(st)).goalResults[3].passed, false, '9.3 Trap 3: must verify Cisco encaps/decaps > 0');

  // Verify show crypto ipsec sa on ISR-BRANCH -> encaps/decaps > 0 -> PASS!
  evalIpsecRt(st);
  const shIpsec = sw93.execute('show crypto ipsec sa');
  assert(shIpsec.output.includes('#pkts encaps: 2') && shIpsec.output.includes('#pkts decaps: 2'), '9.3 Cisco show crypto ipsec sa encaps/decaps > 0');
  st = { ...st, ipsec: { ...st.ipsec, verifiedCiscoEncaps: true }, flags: { ...st.flags, ranCommands: [...(st.flags.ranCommands ?? []), 'cisco-ipsec-encaps-verified'] } };
  assert.equal(buildLinuxObservation(s93, st, 'a', 0, makeExt93(st)).observation.passed, true, '9.3 PASS');
  console.log('PASS [Wave 2 · 9.3]: strongSwan <-> Cisco ISR IPsec S2S PASS + Trap 1 (one-sided) + Trap 2 (QM_IDLE + TS_UNACCEPTABLE) + Trap 3 (encaps/decaps both sides)');
}

assert.equal(LINUX_SCENARIO_CATALOG.length, 45);
assert.deepEqual(LINUX_SCENARIO_CATALOG.filter(s => s.trackId === 'track-10-capstone').map(s => s.code), ['10.1', '10.2']);
assert.equal(LINUX_SCENARIO_CATALOG.filter(s => s.linkedSwitchScenario).length, 4);

assert.deepEqual(
  LINUX_SCENARIO_CATALOG.filter((scenario) => scenario.trackId === 'track-8-automation').map((scenario) => scenario.code),
  ['8.1', '8.2', '8.3', '8.4', '8.5', '8.6'],
);

assert.equal(LINUX_TRACKS.length, 11);
for (const s of LINUX_SCENARIO_CATALOG) {
  const visibleBrief = s.brief ?? s.description;
  assert(
    visibleBrief.length <= 180,
    `Visible brief too long (${visibleBrief.length} chars) for ${s.code} ${s.id}`
  );
}

const preservedRefs = [
  'linux-foundations-inventory@1',
  'linux-lab-report-console@1',
  'linux-systemd-service-incident@1',
  'linux-net-interface-routing@1',
  'linux-cross-topology-vlan@1',
  'linux-net-vlsm-mask-expand@1',
  'linux-net-vlan-8021q@1',
  'linux-net-dns-tcpdump@1',
  'linux-sec-ssh-hardening@1',
  'linux-sec-ufw-perimeter@1',
  'linux-sec-nat-gateway@1',
  'linux-perm-sudoers-delegation@1',
  'linux-svc-cron-systemd-timers@1',
  'linux-cisco-trunk-ssh-bridge@1',
  'linux-storage-lvm-extend@1',
  'linux-net-ro-passport@1',
  'linux-net-up-ip-mask@1',
  'linux-net-stack-recovery@1',
  'linux-web-nginx-reverse-proxy@1',
  'linux-web-502-504-postgres@1',
  'linux-web-https-tls-redirect@1',
  'linux-web-squid-forward-proxy@1',
  'linux-vpn-wireguard-s2s@1',
  'linux-vpn-wireguard-mtu-forward@1',
  'linux-cisco-ipsec-s2s@1',
];
const actualRefs = new Set(LINUX_SCENARIO_CATALOG.map((s) => `${s.id}@${s.revision}`));
for (const ref of preservedRefs) {
  assert(actualRefs.has(ref), `Preserved scenarioRef missing: ${ref}`);
}

function makeLinkedSwitch(scenarioId) {
  const is93 = scenarioId === 'linux-cisco-ipsec-s2s';
  const is92 = scenarioId === 'linux-cisco-trunk-ssh-bridge';
  return new LabEngine(ciscoIosProfile, ciscoIosCommands, {
    activeDeviceId: 'sw1',
    links: [],
    devices: {
      sw1: is93
        ? {
            id: 'sw1', hostname: 'ISR-BRANCH', vendor: 'cisco-ios', privilege: 0, modeCtx: { mode: 'exec' },
            interfaces: {
              'GigabitEthernet0/0': { name: 'GigabitEthernet0/0', adminUp: true, ipv4: { address: '203.0.113.2', mask: '255.255.255.252', prefix: 30 } },
              'GigabitEthernet0/1': { name: 'GigabitEthernet0/1', adminUp: true, ipv4: { address: '10.60.2.1', mask: '255.255.255.0', prefix: 24 } },
            },
            vlans: {},
            routes: [{ prefix: '0.0.0.0', prefixLen: 0, nextHop: '203.0.113.1' }],
            acls: { 100: [{ action: 'permit', protocol: 'ip', src: '10.60.2.0 0.0.0.255', dst: '10.60.1.0 0.0.0.255' }] },
            natVpn: {
              ikev2Proposals: {}, ikev2Policies: {}, ipsecProfiles: {},
              transformSets: { 'ESP-AES256-SHA256': { name: 'ESP-AES256-SHA256', enc: 'esp-aes 256', auth: 'esp-sha256-hmac' } },
              isakmpPolicies: { 10: { id: 10, encryption: 'aes 128', hash: 'sha256', authentication: 'pre-share', group: 2 } },
              isakmpKeys: [{ key: 'NetOpsS2S!2026', address: '203.0.113.1' }],
              cryptoMaps: { 'VPN-MAP': { name: 'VPN-MAP', seq: 10, peer: '203.0.113.1', transformSet: 'ESP-AES256-SHA256', matchAcl: '100' } },
              ipsecRuntime: { phase1Up: false, phase2Up: false, failureReason: 'NO_CRYPTO_MAP_APPLIED', localAddr: '203.0.113.2', peerAddr: '203.0.113.1', pktsEncaps: 0, pktsDecaps: 0 },
            },
          }
        : is92
        ? {
            id: 'sw1', hostname: 'SW-EDGE', vendor: 'cisco-ios', privilege: 0, modeCtx: { mode: 'exec' },
            interfaces: {
              'FastEthernet0/1': { name: 'FastEthernet0/1', adminUp: false, switchport: { mode: 'access', accessVlan: 1 } },
              'FastEthernet0/2': { name: 'FastEthernet0/2', adminUp: true, switchport: { mode: 'access', accessVlan: 20 } },
            },
            vlans: {
              1: { id: 1, name: 'default', active: true },
              10: { id: 10, name: 'MGMT', active: true },
              20: { id: 20, name: 'PROD_VLAN', active: true },
            },
            routes: [],
          }
        : {
            id: 'sw1', hostname: 'SW1', vendor: 'cisco-ios', privilege: 0, modeCtx: { mode: 'exec' },
            interfaces: {
              'FastEthernet0/1': { name: 'FastEthernet0/1', adminUp: true, switchport: { mode: 'access', accessVlan: 1 } },
              'FastEthernet0/2': { name: 'FastEthernet0/2', adminUp: true, switchport: { mode: 'access', accessVlan: 10 } },
            },
            vlans: { 1: { id: 1, name: 'default', active: true }, 10: { id: 10, name: 'APP_VLAN', active: true } },
            routes: [],
          },
    },
  });
}

for (const scenario of LINUX_SCENARIO_CATALOG) {
  let state = scenario.initialState();
  if (scenario.code === '10.2') {
    const ios = new LabEngine(ciscoIosProfile, ciscoIosCommands, createCapstone102SwitchState());
    const externalPing = (target) => evaluateCapstone102Path(ios.getState(), true, target);
    assert(!buildLinuxObservation(scenario, state, 'test-attempt', 0, externalPing).observation.passed);
    for (const step of scenario.referenceSolution) {
      const [console, ...pieces] = step.split(' · ');
      const command = pieces.join(' · ');
      assert(command && (console === 'Linux' || console === 'SW-CAP'), step);
      if (console === 'SW-CAP') {
        const result = ios.execute(command);
        assert(!result.error, command + ': ' + result.output);
        state = recordCapstone102SwitchStep(state, ios.getState(), true, command, !result.error);
      } else {
        const { nextState, result } = executeLinuxCommand(state, command, { peerTargets: scenario.peerTargets, externalPing });
        assert.equal(result.exitCode, 0, command + ': ' + result.stderr.join('; '));
        state = nextState;
      }
    }
    const snapshot = buildLinuxSnapshot(scenario, state, 'test-attempt', 0);
    assert(measureJsonStateBudget(snapshot.state).withinCoreLimit, scenario.id);
    assert(buildLinuxObservation(scenario, JSON.parse(JSON.stringify(state)), 'test-attempt', 0, externalPing).observation.passed, scenario.id);
    console.log('PASS [Track 10 · 10.2]: two consoles, grading, snapshot, reopen');
    continue;
  }

  const sw = scenario.linkedSwitchScenario ? makeLinkedSwitch(scenario.id) : undefined;
  const getIpsecRt = () => {
    if (!sw || scenario.id !== 'linux-cisco-ipsec-s2s') return undefined;
    const isr = sw.getState().devices.sw1;
    const gi00 = isr.interfaces['GigabitEthernet0/0'];
    const ciscoCryptoMapApplied = gi00?.cryptoMap === 'VPN-MAP';
    const pol = Object.values(isr.natVpn?.isakmpPolicies ?? {}).find(
      (p) => (p.encryption === 'aes 256' || p.encryption === 'aes-256') && p.hash === 'sha256' && p.authentication === 'pre-share' && p.group === 14
    );
    const ciscoPolicyOk = Boolean(pol);
    const local = evaluateStrongSwanLocal(state.ipsec, state.vfs['/etc/ipsec.conf']?.content, state.vfs['/etc/ipsec.secrets']?.content);
    const phase1Up = Boolean(gi00?.adminUp && ciscoCryptoMapApplied && ciscoPolicyOk && state.ipsec.serviceActive && local.loadedIkeOk && local.pskOk);
    const phase2Up = Boolean(phase1Up && local.phase2SelectorsMatch);
    const failureReason = !ciscoCryptoMapApplied ? 'NO_CRYPTO_MAP_APPLIED' : !ciscoPolicyOk ? 'NO_PROPOSAL_CHOSEN' : !phase2Up ? 'TS_UNACCEPTABLE' : undefined;
    isr.natVpn.ipsecRuntime = {
      phase1Up, phase2Up, failureReason,
      localAddr: '203.0.113.2', peerAddr: '203.0.113.1',
      localIdent: '10.60.2.0/255.255.255.0/0/0', remoteIdent: '10.60.1.0/255.255.255.0/0/0',
      pktsEncaps: state.ipsec.pktsEncaps, pktsDecaps: state.ipsec.pktsDecaps,
    };
    return { phase1Up, phase2Up, failureReason, ciscoPolicyOk, ciscoCryptoMapApplied };
  };
  const evalSwitchReachable = sw
    ? (target) => {
        if (scenario.id === 'linux-cisco-ipsec-s2s') {
          const rt = getIpsecRt();
          if (target === '__ipsec_p1__') return { ok: rt.ciscoPolicyOk && rt.ciscoCryptoMapApplied, detail: rt.failureReason ?? 'ok' };
          return { ok: rt.phase2Up, detail: rt.failureReason ?? 'ok' };
        }
        const ports = sw.getState().devices.sw1.interfaces;
        if (scenario.id === 'linux-cisco-trunk-ssh-bridge') {
          const fa1 = ports['FastEthernet0/1'];
          const fa2 = ports['FastEthernet0/2'];
          const ta = fa1.switchport?.trunkAllowed;
          const vlan20Ok = ta === undefined || ta.includes(20);
          const ok =
            ['10.20.20.1', '10.20.20.20', '10.99.20.5'].includes(target) &&
            fa1.adminUp &&
            fa1.switchport.mode === 'trunk' &&
            vlan20Ok &&
            fa2.adminUp &&
            fa2.switchport.accessVlan === 20;
          return { ok, detail: 'SW-EDGE trunk VLAN 20' };
        }
        const ok =
          target === '10.10.10.20' &&
          ['FastEthernet0/1', 'FastEthernet0/2'].every(
            (name) =>
              ports[name].adminUp &&
              ports[name].switchport.mode === 'access' &&
              ports[name].switchport.accessVlan === 10
          );
        return { ok, detail: 'SW1 access VLAN 10' };
      }
    : undefined;
  if (['0.6', '1.5'].includes(scenario.code) || scenario.trackId === 'track-8-automation' || scenario.code === '10.1') {
    assert.equal(scenario.suggestedCommands.length, 0, 'New labs are manual input only');
    assert.equal(scenario.reviewRequiresAllGoals, true);
    assert(!buildLinuxObservation(scenario, state, 'test-attempt', 0).observation.passed);
    for (const [stepIndex, command] of scenario.referenceSolution.entries()) {
      const { nextState, result } = executeLinuxCommand(state, command);
      const expectedBrokenRun = (scenario.code === '8.2' && command === 'bash scripts/backup_check.sh') ||
        (scenario.code === '10.1' && stepIndex === 0);
      // Intro labs intentionally reproduce a failed check/write and diff exits 1 for changed files.
      if (scenario.code === '0.6' || scenario.code === '1.5') {
        assert([0, 1].includes(result.exitCode), command + ': ' + result.stderr.join('; '));
      } else if (expectedBrokenRun) assert.notEqual(result.exitCode, 0, command);
      else assert.equal(result.exitCode, 0, command + ': ' + result.stderr.join('; '));
      state = nextState;
    }
    const snapshot = buildLinuxSnapshot(scenario, state, 'test-attempt', 0);
    assert(measureJsonStateBudget(snapshot.state).withinCoreLimit, scenario.id);
    const restoredState = JSON.parse(JSON.stringify(state));
    assert(buildLinuxObservation(scenario, restoredState, 'test-attempt', 0).observation.passed, scenario.id);
    console.log('PASS [Track ' + scenario.code.split('.')[0] + ' · ' + scenario.code + ']: reference commands, grading, snapshot, reopen');
    continue;
  }
  let passes = 0;
  for (; passes < 30; passes++) {
    const goals = scenario.goals.map((goal) => ({ id: goal.id, label: goal.label, passed: goal.check(state, evalSwitchReachable) }));
    const step = buildLinuxTaskSteps(goals, sw?.getState().devices.sw1, state).find((item) => !item.completed);
    if (!step) break;
    assert(step.command, `Missing hint for ${scenario.id}: ${step.id}`);
    if (step.console === 'switch') {
      const result = sw.execute(step.command);
      assert(!result.error, `${step.command}: ${result.output}`);
      if (/^(?:do\s+)?show\b/i.test(step.command)) {
        const extra = ['cisco-diag'];
        let nextIpsec = state.ipsec ? { ...state.ipsec } : undefined;
        if (scenario.id === 'linux-cisco-ipsec-s2s' && nextIpsec) {
          extra.push('cisco-ipsec-diag');
          nextIpsec.inspectedCiscoSide = true;
          const rtNow = getIpsecRt();
          if (/show\s+crypto\s+ipsec\s+sa/i.test(step.command) && rtNow?.phase2Up && nextIpsec.pktsEncaps > 0 && nextIpsec.pktsDecaps > 0) {
            extra.push('cisco-ipsec-encaps-verified');
            nextIpsec.verifiedCiscoEncaps = true;
          }
        }
        state = {
          ...state,
          ...(nextIpsec ? { ipsec: nextIpsec } : {}),
          flags: {
            ...state.flags,
            ranCommands: Array.from(new Set([...(state.flags.ranCommands ?? []), ...extra])),
          },
        };
      }
    } else {
      const { nextState, result } = executeLinuxCommand(state, step.command, {
        peerTargets: scenario.peerTargets,
        externalPing: evalSwitchReachable,
        externalIpsec: getIpsecRt(),
      });
      const isExpectedDenyTest =
        scenario.id === 'linux-perm-sudoers-delegation' && step.command.includes('/etc/shadow');
      if (isExpectedDenyTest) {
        assert.notEqual(result.exitCode, 0, `${scenario.id}: expected sudo deny exitCode != 0`);
      } else {
        assert.equal(result.exitCode, 0, `${scenario.id}: ${step.command}: ${result.stderr.join('; ')}`);
      }
      state = nextState;
    }
  }
  assert(passes < 30, scenario.id);
  const finalObs = buildLinuxObservation(scenario, state, 'test-attempt', 0, evalSwitchReachable);
  assert(finalObs.observation.passed, `Final observation must pass for ${scenario.id}`);
  const snap = buildLinuxSnapshot(scenario, state, 'test-attempt', 0);
  const budget = measureJsonStateBudget(snap.state);
  assert(budget.withinCoreLimit, `Snapshot budget exceeded for ${scenario.id}`);
}
// Regression test: topology links must have valid endpoints for all 21 scenarios,
// including transitional single-NIC hostState -> multi-NIC lab 5.3 switches.
{
  const singleNicHost = LINUX_SCENARIO_CATALOG[0].initialState();
  const emptySwitchState = makeLinkedSwitch().getState();
  for (const scenario of LINUX_SCENARIO_CATALOG) {
    for (const [label, host] of [
      ['own', scenario.initialState()],
      ['transitional-single-nic', singleNicHost],
    ]) {
      const topo = buildLinuxScenarioTopology(scenario, host, emptySwitchState, true);
      for (const link of topo.links) {
        assert(
          topo.devices[link.a]?.interfaces?.[link.aIf],
          `Missing endpoint ${link.a}/${link.aIf} in ${scenario.id} (${label})`
        );
        assert(
          topo.devices[link.b]?.interfaces?.[link.bIf],
          `Missing endpoint ${link.b}/${link.bIf} in ${scenario.id} (${label})`
        );
      }
    }
  }
}

// Regression test: re-opening already-completed 4.6, 5.1, and 5.3 from serialized localStorage state
// and switching into them from other single-NIC scenarios (0.1, 4.1, 5.2).
{
  const targetIds = [
    'linux-perm-sudoers-delegation',
    'linux-svc-cron-systemd-timers',
    'linux-storage-lvm-extend',
    'linux-net-ro-passport',
    'linux-net-up-ip-mask',
    'linux-net-stack-recovery',
    'linux-net-dns-tcpdump',
    'linux-sec-ssh-hardening',
    'linux-sec-nat-gateway',
    'linux-web-nginx-reverse-proxy',
    'linux-web-502-504-postgres',
    'linux-web-https-tls-redirect',
    'linux-web-squid-forward-proxy',
    'linux-cross-topology-vlan',
    'linux-cisco-trunk-ssh-bridge',
    'linux-vpn-wireguard-s2s',
    'linux-vpn-wireguard-mtu-forward',
    'linux-cisco-ipsec-s2s',
  ];
  const emptySwitchState = makeLinkedSwitch().getState();
  const prevHosts = [
    'linux-nav-pwd-ls',
    'linux-cross-topology-vlan',
    'linux-sec-ufw-perimeter',
  ]
    .map((id) => LINUX_SCENARIO_CATALOG.find((s) => s.id === id))
    .filter(Boolean)
    .map((s) => s.initialState());

  for (const id of targetIds) {
    const scenario = LINUX_SCENARIO_CATALOG.find((s) => s.id === id);
    assert(scenario, `Scenario not found: ${id}`);
    let state = scenario.initialState();
    const swR = scenario.linkedSwitchScenario ? makeLinkedSwitch(scenario.id) : undefined;
    const getIpsecRtR = () => {
      if (!swR || scenario.id !== 'linux-cisco-ipsec-s2s') return undefined;
      const isr = swR.getState().devices.sw1;
      const gi00 = isr.interfaces['GigabitEthernet0/0'];
      const ciscoCryptoMapApplied = gi00?.cryptoMap === 'VPN-MAP';
      const pol = Object.values(isr.natVpn?.isakmpPolicies ?? {}).find(
        (p) => (p.encryption === 'aes 256' || p.encryption === 'aes-256') && p.hash === 'sha256' && p.authentication === 'pre-share' && p.group === 14
      );
      const ciscoPolicyOk = Boolean(pol);
      const local = evaluateStrongSwanLocal(state.ipsec, state.vfs['/etc/ipsec.conf']?.content, state.vfs['/etc/ipsec.secrets']?.content);
      const phase1Up = Boolean(gi00?.adminUp && ciscoCryptoMapApplied && ciscoPolicyOk && state.ipsec.serviceActive && local.loadedIkeOk && local.pskOk);
      const phase2Up = Boolean(phase1Up && local.phase2SelectorsMatch);
      const failureReason = !ciscoCryptoMapApplied ? 'NO_CRYPTO_MAP_APPLIED' : !ciscoPolicyOk ? 'NO_PROPOSAL_CHOSEN' : !phase2Up ? 'TS_UNACCEPTABLE' : undefined;
      isr.natVpn.ipsecRuntime = {
        phase1Up, phase2Up, failureReason,
        localAddr: '203.0.113.2', peerAddr: '203.0.113.1',
        localIdent: '10.60.2.0/255.255.255.0/0/0', remoteIdent: '10.60.1.0/255.255.255.0/0/0',
        pktsEncaps: state.ipsec.pktsEncaps, pktsDecaps: state.ipsec.pktsDecaps,
      };
      return { phase1Up, phase2Up, failureReason, ciscoPolicyOk, ciscoCryptoMapApplied };
    };
    const extR = swR
      ? (target) => {
          if (scenario.id === 'linux-cisco-ipsec-s2s') {
            const rt = getIpsecRtR();
            if (target === '__ipsec_p1__') return { ok: rt.ciscoPolicyOk && rt.ciscoCryptoMapApplied, detail: rt.failureReason ?? 'ok' };
            return { ok: rt.phase2Up, detail: rt.failureReason ?? 'ok' };
          }
          const ports = swR.getState().devices.sw1.interfaces;
          if (scenario.id === 'linux-cisco-trunk-ssh-bridge') {
            const fa1 = ports['FastEthernet0/1'];
            const fa2 = ports['FastEthernet0/2'];
            const ta = fa1.switchport?.trunkAllowed;
            const ok =
              ['10.20.20.1', '10.20.20.20', '10.99.20.5'].includes(target) &&
              fa1.adminUp &&
              fa1.switchport.mode === 'trunk' &&
              (ta === undefined || ta.includes(20)) &&
              fa2.adminUp &&
              fa2.switchport.accessVlan === 20;
            return { ok, detail: 'SW-EDGE trunk VLAN 20' };
          }
          const ok =
            target === '10.10.10.20' &&
            ['FastEthernet0/1', 'FastEthernet0/2'].every(
              (name) =>
                ports[name].adminUp &&
                ports[name].switchport.mode === 'access' &&
                ports[name].switchport.accessVlan === 10
            );
          return { ok, detail: 'SW1 access VLAN 10' };
        }
      : undefined;
    for (let i = 0; i < 30; i += 1) {
      const goals = scenario.goals.map((g) => ({ id: g.id, label: g.label, passed: g.check(state, extR) }));
      const nextStep = buildLinuxTaskSteps(goals, swR?.getState().devices.sw1, state).find((item) => !item.completed);
      if (!nextStep) break;
      if (nextStep.console === 'switch') {
        const res = swR.execute(nextStep.command);
        assert(!res.error, `Re-open switch failed ${id}: ${nextStep.command}`);
        if (/^(?:do\s+)?show\b/i.test(nextStep.command)) {
          const extra = ['cisco-diag'];
          let nextIpsec = state.ipsec ? { ...state.ipsec } : undefined;
          if (scenario.id === 'linux-cisco-ipsec-s2s' && nextIpsec) {
            extra.push('cisco-ipsec-diag');
            nextIpsec.inspectedCiscoSide = true;
            const rtNow = getIpsecRtR();
            if (/show\s+crypto\s+ipsec\s+sa/i.test(nextStep.command) && rtNow?.phase2Up && nextIpsec.pktsEncaps > 0 && nextIpsec.pktsDecaps > 0) {
              extra.push('cisco-ipsec-encaps-verified');
              nextIpsec.verifiedCiscoEncaps = true;
            }
          }
          state = { ...state, ...(nextIpsec ? { ipsec: nextIpsec } : {}), flags: { ...state.flags, ranCommands: Array.from(new Set([...(state.flags.ranCommands ?? []), ...extra])) } };
        }
      } else {
        const { nextState, result } = executeLinuxCommand(state, nextStep.command, {
          peerTargets: scenario.peerTargets,
          externalPing: extR,
          externalIpsec: getIpsecRtR(),
        });
        if (!(id === 'linux-perm-sudoers-delegation' && nextStep.command.includes('/etc/shadow'))) {
          assert.equal(result.exitCode, 0, `Re-open test solve failed ${id}: ${nextStep.command}`);
        }
        state = nextState;
      }
    }
    const restoredSolved = JSON.parse(JSON.stringify(state));
    const obs = buildLinuxObservation(scenario, restoredSolved, 'reopen-attempt', 0, extR);
    assert(obs.observation.passed, `Restored completed state must still pass for ${id}`);
    for (const hostVariant of [restoredSolved, ...prevHosts]) {
      const topo = buildLinuxScenarioTopology(scenario, hostVariant, emptySwitchState, true);
      for (const link of topo.links) {
        assert(topo.devices[link.a]?.interfaces?.[link.aIf], `Restored reopen missing ${link.a}/${link.aIf} in ${id}`);
        assert(topo.devices[link.b]?.interfaces?.[link.bIf], `Restored reopen missing ${link.b}/${link.bIf} in ${id}`);
      }
    }
  }
}

console.log('PASS: Linux Lab catalog 45/45 across 10 tracks plus intro + Wave-1/Wave-2 traps (incl. 7.1/7.2/9.3) + 9/9 audit hardening negative tests + topology link guards + completed reopen (incl. 7.1/7.2/9.3/5.3/6.1) + snapshot budgets OK');
