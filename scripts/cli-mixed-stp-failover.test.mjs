import assert from 'node:assert/strict';
import { build } from 'esbuild';

const out = await build({
  stdin: { contents: `
    export { CLI_SCENARIO_CATALOG, createCiscoLabEngine, buildCliObservation, traceNetworkPath } from './src/labs-workbench/engines/ciscoBridge';
    export { deriveSpanningTree } from './src/cli-lab/engine/SpanningTree';
  `, resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const { CLI_SCENARIO_CATALOG, createCiscoLabEngine, buildCliObservation, traceNetworkPath, deriveSpanningTree } =
  await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].contents).toString('base64'));

const { scenario } = CLI_SCENARIO_CATALOG.find(x => x.scenario.id === 'mixed-cisco-eltex-stp-failover');
const engine = createCiscoLabEngine(scenario);
const state = () => engine.getState();
const mes = () => deriveSpanningTree(state()).bridges.sw2;
const ping = () => traceNetworkPath(state(), 'pc1', 'pc2');
const grade = count => {
  const result = buildCliObservation(scenario, state(), 'stp-test', 0);
  assert.equal(result.results.filter(g => g.passed).length, count);
  assert.equal(result.observation.passed, count === scenario.goals.length);
};
const run = command => {
  const r = engine.execute(command);
  assert.ok(!r.error, command + ': ' + r.output);
  return r.output;
};

grade(0);
assert.equal(mes().rootDevice, 'sw1');
assert.equal(mes().rootPort, 'GigabitEthernet1/0/23');
assert.equal(mes().ports['GigabitEthernet1/0/24'].physicalUp, true);
assert.equal(mes().ports['GigabitEthernet1/0/24'].portState, 'blocking');
assert.ok(engine.selectDevice('sw1'));
assert.match(run('show spanning-tree'), /This bridge is the root/);
assert.ok(engine.selectDevice('sw2'));
run('enable');
const before = structuredClone(state());
const priorShow = run('show spanning-tree');
assert.match(priorShow, /Root Port: gi1\/0\/23/);
assert.match(priorShow, /gi1\/0\/24\s+Up\s+Alternate\s+Discarding/);
assert.deepEqual(state(), before, 'show command must never change configuration or state');
assert.ok(ping().reachable);
assert.ok(ping().hops.some(h => h.fromId === 'sw1' && h.toId === 'sw2'));

engine.setLinkState(1, false); // Cutting the already discarded link cannot count.
assert.ok(ping().reachable);
grade(0);
engine.setLinkState(1, true);
engine.setLinkState(0, false);
assert.equal(mes().rootDevice, 'sw1');
assert.equal(mes().rootPort, 'GigabitEthernet1/0/24');
assert.match(run('show spanning-tree'), /gi1\/0\/24\s+Up\s+Root\s+Forwarding/);
assert.match(run('show spanning-tree'), /gi1\/0\/23\s+Down\s+Disabled\s+Down/);
assert.ok(ping().reachable);
assert.deepEqual(ping().hops.map(h => h.toId), ['sw1', 'sw3', 'sw2', 'pc2']);
grade(2);

run('configure');
run('interface gi1/0/24');
run('switchport trunk allowed vlan remove 10');
grade(1); // Root/Forwarding alone cannot pass if the trunk no longer carries the lab VLAN.
assert.ok(!ping().reachable);
run('switchport trunk allowed vlan add 10');
run('end');
grade(2);
engine.setLinkState(2, false);
assert.ok(!ping().reachable);
grade(1); // Two breaks do not count as redundancy.
engine.setLinkState(2, true);
engine.setLinkState(0, true);
assert.equal(mes().ports['GigabitEthernet1/0/24'].portState, 'blocking');
assert.ok(ping().reachable);
grade(0);
console.log('PASS 3.4: root, alternate at PHY up, wrong cut, failover path, missing VLAN, double failure, restoration.');
