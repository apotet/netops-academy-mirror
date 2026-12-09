import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: `
      export { executeLinuxCommand, resolveLinuxScenarioByParam, buildLinuxObservation } from './src/labs-workbench/engines/linuxEngine.ts';
      export { CAPSTONE_102_IP, CAPSTONE_102_URL, createCapstone102SwitchState, evaluateCapstone102Path, recordCapstone102SwitchStep } from './src/labs-workbench/engines/linuxCapstone102.ts';
      export { buildLinuxScenarioTopology } from './src/labs-workbench/engines/ciscoBridge.ts';
      export { LabEngine } from './src/cli-lab/engine/LabEngine.ts';
      export { ciscoIosProfile } from './src/cli-lab/vendors/cisco-ios/profile.ts';
      export { ciscoIosCommands } from './src/cli-lab/vendors/cisco-ios/commands.ts';
    `,
    loader: 'ts',
    resolveDir: process.cwd(),
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
});
const {
  executeLinuxCommand, resolveLinuxScenarioByParam, buildLinuxObservation, buildLinuxScenarioTopology,
  CAPSTONE_102_IP, CAPSTONE_102_URL, createCapstone102SwitchState, evaluateCapstone102Path,
  recordCapstone102SwitchStep, LabEngine, ciscoIosProfile, ciscoIosCommands,
} = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const scenario = resolveLinuxScenarioByParam('10.2');
assert.equal(scenario?.id, 'linux-capstone-cross-layer');
assert.equal(scenario.reviewRequiresAllGoals, true);
assert.equal(scenario.suggestedCommands.length, 0);
assert.equal(scenario.linkedSwitchScenario, true);

function setup() {
  const switchEngine = new LabEngine(ciscoIosProfile, ciscoIosCommands, createCapstone102SwitchState());
  let cable = true;
  let state = scenario.initialState();
  const externalPing = (target) => evaluateCapstone102Path(switchEngine.getState(), cable, target);
  return {
    linux(command) {
      const { nextState, result } = executeLinuxCommand(state, command, { peerTargets: scenario.peerTargets, externalPing });
      state = nextState;
      return result;
    },
    ios(command) {
      if (command === 'enable' && switchEngine.getPrompt().endsWith('#')) return;
      const result = switchEngine.execute(command);
      state = recordCapstone102SwitchStep(state, switchEngine.getState(), cable, command, !result.error);
      assert.equal(Boolean(result.error), false, String(result.output));
    },
    cable(isUp) {
      cable = isUp;
      state = recordCapstone102SwitchStep(state, switchEngine.getState(), cable, '', false);
    },
    goals: () => buildLinuxObservation(scenario, state, 'test-102', 0, externalPing).goalResults.map((x) => x.passed),
    topo: () => buildLinuxScenarioTopology(scenario, state, switchEngine.getState(), cable),
  };
}

const ping = 'ping -c 2 ' + CAPSTONE_102_IP;
const curl = 'curl -i ' + CAPSTONE_102_URL;
const prepareLinux = (session) => {
  assert.equal(session.linux('ip addr del 10.70.20.14/28 dev eth0').exitCode, 0);
  assert.equal(session.linux('ip addr add 10.70.20.14/24 dev eth0').exitCode, 0);
};
const configureIos = (session, command) => {
  for (const line of ['enable', 'configure terminal', 'interface FastEthernet0/1', command, 'end']) session.ios(line);
};
const verify = (session, expected) => {
  const p = session.linux(ping);
  const h = session.linux(curl);
  assert.equal(p.pingOk, expected, p.stderr.join('\n'));
  assert.equal(h.exitCode === 0, expected, h.stderr.join('\n'));
  if (expected) {
    assert.match(p.stdout.join('\n'), /2 received/);
    assert.match(h.stdout.join('\n'), /200 OK/);
  }
};

const linuxOnly = setup();
assert.deepEqual(linuxOnly.goals(), [false, false, false, false]);
verify(linuxOnly, false);
prepareLinux(linuxOnly);
verify(linuxOnly, false);
assert.deepEqual(linuxOnly.goals(), [false, true, false, false]);

const iosOnly = setup();
configureIos(iosOnly, 'switchport access vlan 20');
verify(iosOnly, false);
assert.deepEqual(iosOnly.goals(), [false, false, true, false]);
assert.equal(iosOnly.linux('ip addr del 10.70.20.14/28 dev eth0').exitCode, 0);
assert.equal(iosOnly.linux('ip addr add 10.70.20.14/25 dev eth0').exitCode, 0);
verify(iosOnly, true);
assert.deepEqual(iosOnly.goals(), [false, false, true, false], 'an alternate mask may work but does not satisfy the incident passport');


const session = setup();
for (const step of scenario.referenceSolution) {
  const [node, command] = step.split(' · ');
  if (node === 'Linux') assert.equal(session.linux(command).exitCode, 0, command);
  else {
    assert.equal(node, 'SW-CAP');
    session.ios(command);
  }
}
assert.deepEqual(session.goals(), [true, true, true, true]);
const topo = session.topo();
assert.equal(topo.devices['linux-host'].interfaces.eth0.ipv4.prefix, 24);
assert.equal(topo.devices.sw1.interfaces['FastEthernet0/1'].switchport.accessVlan, 20);
assert.deepEqual(topo.links.map((x) => [x.a, x.aIf, x.b, x.bIf]), [
  ['linux-host', 'eth0', 'sw1', 'FastEthernet0/1'],
  ['sw1', 'FastEthernet0/2', 'web-cap02', 'eth0'],
]);
assert.equal(session.linux('ping -I lo ' + CAPSTONE_102_IP).pingOk, false);
assert.equal(session.goals()[3], false);
verify(session, true);
session.cable(false);
assert.equal(session.topo().links[0].up, false);
assert.deepEqual(session.goals(), [true, true, false, false]);
session.cable(true);
assert.deepEqual(session.goals(), [true, true, true, false], 'reconnection requires fresh verification');
verify(session, true);
configureIos(session, 'switchport access vlan 10');
assert.deepEqual(session.goals(), [true, true, false, false]);
configureIos(session, 'switchport access vlan 20');
assert.deepEqual(session.goals(), [true, true, true, false]);
verify(session, true);
assert.equal(session.linux('ip link set eth0 down').exitCode, 0);
assert.deepEqual(session.goals(), [true, false, true, false]);
assert.equal(session.linux('ip link set eth0 up').exitCode, 0);
assert.deepEqual(session.goals(), [true, true, true, false]);
assert.equal(session.linux(ping).pingOk, true);
assert.equal(session.goals()[3], false, 'ICMP alone does not count');
assert.match(session.linux(curl.replace('/health', '/missing')).stdout.join('\n'), /404/);
assert.equal(session.goals()[3], false, 'unrelated HTTP does not count');
assert.equal(session.linux(curl).exitCode, 0);
assert.deepEqual(session.goals(), [true, true, true, true]);

console.log('PASS: Linux Lab 10.2 real IOS + Linux, both one-sided failure traps, live invalidation and direct ping + HTTP');
