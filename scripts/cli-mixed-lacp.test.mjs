import assert from 'node:assert/strict';
import { build } from 'esbuild';

const out = await build({
  stdin: { contents: `
    export { CLI_SCENARIO_CATALOG, createCiscoLabEngine, buildCliObservation, traceNetworkPath } from './src/labs-workbench/engines/ciscoBridge';
    export { deriveSpanningTree } from './src/cli-lab/engine/SpanningTree';
    export { channelProtocol, derivePilotChannel } from './src/cli-lab/engine/Lacp';
  `, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', write: false,
});
const { CLI_SCENARIO_CATALOG, createCiscoLabEngine, buildCliObservation, traceNetworkPath, deriveSpanningTree, channelProtocol, derivePilotChannel } =
  await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].contents).toString('base64'));

const { scenario } = CLI_SCENARIO_CATALOG.find(x => x.scenario.id === 'mixed-cisco-eltex-lacp');
const engine = createCiscoLabEngine(scenario);
const state = () => engine.getState();
const ping = () => traceNetworkPath(state(), 'pc1', 'pc2');
const members = () => derivePilotChannel(state()).selected.size;
const grade = count => {
  const result = buildCliObservation(scenario, state(), 'lacp-test', 0);
  assert.equal(result.results.filter(g => g.passed).length, count);
  assert.equal(result.observation.passed, count === 2);
};
const run = command => {
  const r = engine.execute(command);
  assert.ok(!r.error, command + ': ' + r.output);
  return r.output;
};
const mode = (port, value, group = 1) => {
  run('conf t'); run('interface gi0/' + port); run('no channel-group');
  if (value) run('channel-group ' + group + ' mode ' + value);
  run('end');
};
assert.equal(channelProtocol('active', 'active'), 'LACP');
assert.equal(channelProtocol('passive', 'active'), 'LACP');
assert.equal(channelProtocol('active', 'passive'), 'LACP');
assert.equal(channelProtocol('passive', 'passive'), undefined);
assert.equal(channelProtocol('on', 'active'), undefined);
assert.equal(channelProtocol('active', 'on'), undefined);
assert.equal(channelProtocol('on', 'on'), 'static');

grade(0);
assert.equal(members(), 0);
assert.ok(!ping().reachable);
assert.match(run('show etherchannel summary'), /Po1\(SD\).*Gi0\/1\(s\).*Gi0\/2\(s\)/);
assert.ok(engine.selectDevice('sw2'));
const old = structuredClone(state());
assert.match(run('show interfaces channel-group 7'), /auto \(active\)\s+Suspended/);
assert.deepEqual(state(), old, 'Diagnostics are read-only');
assert.ok(engine.selectDevice('sw1'));
run('enable');
mode(1, 'passive');
assert.equal(members(), 1);
assert.ok(ping().reachable);
grade(0); // A wrong second member cannot pass, even if the first already carries traffic.
engine.setLinkState(1, false);
grade(0); // Unplugging the misconfigured member does not hide it from scoring.
engine.setLinkState(1, true);
mode(2, 'passive', 2);
assert.equal(members(), 1);
grade(0);
mode(2, 'passive');
grade(1);
assert.equal(members(), 2);
assert.match(run('show etherchannel summary'), /Po1\(SU\).*Gi0\/1\(P\).*Gi0\/2\(P\)/);
const tree = deriveSpanningTree(state());
assert.equal(tree.bridges.sw2.rootPort === 'Port-channel7' || tree.bridges.sw1.rootPort === 'Port-channel1', true);
assert.equal(tree.bridges.sw1.ports['GigabitEthernet0/1'], undefined, 'Physical members are not CST segments');
assert.deepEqual(ping().hops.map(x => x.linkIndex), [2, 0, 3]);

for (const first of [0, 1]) {
  const second = 1 - first;
  engine.setLinkState(first, false);
  assert.equal(members(), 1);
  grade(2);
  assert.ok(ping().reachable);
  assert.equal(ping().hops[1].linkIndex, second);
  assert.ok(engine.selectDevice('sw2'));
  assert.match(run('show interfaces channel-group 7'), /Selected/);
  assert.match(run('show interfaces channel-group 7'), /Down/);
  assert.ok(engine.selectDevice('sw1'));
  engine.setLinkState(second, false);
  assert.equal(members(), 0);
  assert.ok(!ping().reachable);
  grade(0);
  engine.setLinkState(first, true); engine.setLinkState(second, true);
  grade(1);
}
// A working bundle by itself does not prove that it carries the lab VLAN.
const fixed = structuredClone(state());
const noVlan = structuredClone(fixed);
noVlan.devices.sw2.interfaces['Port-channel7'].switchport.trunkAllowed = [1];
engine.setState(noVlan);
assert.equal(members(), 2);
assert.ok(!ping().reachable);
grade(0);

// Full projection with two Cisco peers in passive mode, not invented MES CLI syntax.
const passivePair = structuredClone(fixed);
passivePair.devices.sw2.vendor = 'cisco-ios';
for (const p of ['GigabitEthernet1/0/23', 'GigabitEthernet1/0/24']) {
  passivePair.devices.sw2.interfaces[p].channelGroup.mode = 'passive';
}
engine.setState(passivePair);
assert.equal(members(), 0);
assert.ok(!ping().reachable);
grade(0);

engine.setState(fixed);
mode(1, undefined); mode(2, undefined);
assert.equal(members(), 0);
assert.ok(!ping().reachable, 'Removed members must not reappear as independent trunks in the pilot');
grade(0);
engine.reset(scenario.initialState);
assert.equal(members(), 0);
grade(0);
console.log('PASS 3.5: mode matrix, local group IDs, Po/STP and VLAN, incomplete/wrong groups, both 1-of-2 cuts, both down, reset.');
