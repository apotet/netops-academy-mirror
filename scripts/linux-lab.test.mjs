import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: `
      export {
        LINUX_LAB_ADAPTER_REF,
        LINUX_SCENARIO_CATALOG,
        LINUX_TRACKS,
        buildLinuxSnapshot,
        executeLinuxCommand,
      } from './src/labs-workbench/engines/linuxEngine.ts';
      export { measureJsonStateBudget } from './src/labs-workbench/core/labCoreContract.ts';
      export { buildLinuxTaskSteps } from './src/labs-workbench/components/linuxTaskSteps.ts';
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
  buildLinuxSnapshot,
  executeLinuxCommand,
  measureJsonStateBudget,
  buildLinuxTaskSteps,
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
    { destination: '10.10.20.0/28', dev: 'eth0', scope: 'link' },
  ]);
  state.routes.push({ destination: '198.51.100.0/24', dev: 'eth0', scope: 'link' });
  reject('ip addr add 10.10.20.15/24 dev eth0');
  reject('ip addr del 10.10.20.15/24 dev eth0');
  run('ip addr replace 10.10.20.15/24 dev eth0');
  assert.deepEqual(state.interfaces.find(({ name }) => name === 'eth0').ipv4, { address: '10.10.20.15', prefix: 24 });
  assert(!state.routes.some(({ destination }) => destination === '10.10.20.0/28'));
  assert(state.routes.some(({ destination }) => destination === '10.10.20.0/24'));
  run('ip addr del 10.10.20.15/24 dev eth0');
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

// 4. Track catalog integrity & preserved scenarioRef contracts
assert.equal(LINUX_LAB_ADAPTER_REF.id, 'netops-posix-vfs-net-adapter');
assert.equal(LINUX_LAB_ADAPTER_REF.revision, 2);
assert.equal(LINUX_TRACKS.length, 5);
assert.equal(LINUX_SCENARIO_CATALOG.length, 15);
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
];
const actualRefs = new Set(LINUX_SCENARIO_CATALOG.map((s) => `${s.id}@${s.revision}`));
for (const ref of preservedRefs) {
  assert(actualRefs.has(ref), `Preserved scenarioRef missing: ${ref}`);
}

function makeLinkedSwitch() {
  return new LabEngine(ciscoIosProfile, ciscoIosCommands, {
    activeDeviceId: 'sw1',
    links: [],
    devices: {
      sw1: {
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
  const sw = scenario.linkedSwitchScenario ? makeLinkedSwitch() : undefined;
  let passes = 0;
  for (; passes < 20; passes++) {
    const goals = scenario.goals.map((goal) => ({ id: goal.id, label: goal.label, passed: goal.check(state) }));
    const step = buildLinuxTaskSteps(goals, sw?.getState().devices.sw1).find((item) => !item.completed);
    if (!step) break;
    assert(step.command, `Missing hint for ${scenario.id}: ${step.id}`);
    if (step.console === 'switch') {
      const result = sw.execute(step.command);
      assert(!result.error, `${step.command}: ${result.output}`);
    } else {
      const { nextState, result } = executeLinuxCommand(state, step.command, {
        peerTargets: scenario.peerTargets,
        externalPing: sw && ((target) => {
          const ports = sw.getState().devices.sw1.interfaces;
          const ok = target === '10.10.10.20' && ['FastEthernet0/1', 'FastEthernet0/2'].every((name) =>
            ports[name].adminUp && ports[name].switchport.mode === 'access' && ports[name].switchport.accessVlan === 10);
          return { ok, detail: 'SW1 access VLAN 10' };
        }),
      });
      assert.equal(result.exitCode, 0, `${scenario.id}: ${step.command}: ${result.stderr.join('; ')}`);
      state = nextState;
    }
  }
  assert(passes < 20, scenario.id);
  assert(scenario.goals.every((goal) => goal.check(state)), scenario.id);
  const snap = buildLinuxSnapshot(scenario, state, 'test-attempt', 0);
  const budget = measureJsonStateBudget(snap.state);
  assert(budget.withinCoreLimit, `Snapshot budget exceeded for ${scenario.id}`);
}
console.log('PASS: 15/15 Linux Lab scenarios across 5 tracks (incl. PASS/FAIL for 2.1, 2.2, 3.1, 3.2) + snapshot budgets OK');
