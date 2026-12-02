import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: `
      export { LINUX_SCENARIO_CATALOG, executeLinuxCommand } from './src/labs-workbench/engines/linuxEngine.ts';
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
const { LINUX_SCENARIO_CATALOG, executeLinuxCommand, buildLinuxTaskSteps, LabEngine, ciscoIosCommands, ciscoIosProfile } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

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

assert.equal(LINUX_SCENARIO_CATALOG.length, 5);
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
      assert.equal(result.exitCode, 0, `${scenario.id}: ${step.command}`);
      state = nextState;
    }
  }
  assert(passes < 20, scenario.id);
  assert(scenario.goals.every((goal) => goal.check(state)), scenario.id);
}
console.log('PASS: 5/5 Linux Lab scenarios using task hints');
