#!/usr/bin/env node
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const compiled = await build({
  stdin: { contents: `
    export { CLI_SCENARIO_CATALOG, createCiscoLabEngine, buildCliObservation, traceNetworkPath } from './src/labs-workbench/engines/ciscoBridge.ts';
    export { getEltexPilotScenario } from './src/labs-workbench/engines/eltexPilotScenarios.ts';
    export { isEltexSavePending } from './src/cli-lab/vendors/eltex-mes/index.ts';
  `, resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const { CLI_SCENARIO_CATALOG, createCiscoLabEngine, buildCliObservation, traceNetworkPath, getEltexPilotScenario, isEltexSavePending } =
  await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].contents).toString('base64'));
const [bundle] = CLI_SCENARIO_CATALOG.filter(({ scenario }) => scenario.id === 'mixed-cisco-eltex-vlan-diagnostics');
const { scenario } = bundle;
const engine = createCiscoLabEngine(scenario);
assert.equal(getEltexPilotScenario(scenario), undefined, 'A fixed mixed lab must not get an all-Eltex override');
const run = (...commands) => commands.map(command => {
  const result = engine.execute(command);
  assert.ok(!result.error, command + ': ' + result.output);
  return result.output;
}).at(-1);
const reject = command => {
  const before = structuredClone(engine.getState());
  assert.equal(engine.execute(command).error, true, command);
  assert.deepEqual(engine.getState(), before, 'Rejected foreign syntax cannot mutate the shared state');
};
const consoleAt = (id, prompt) => {
  assert.equal(engine.selectDevice(id), true);
  assert.match(engine.getPrompt(), prompt);
};
const score = (expected) => {
  const result = buildCliObservation(scenario, engine.getState(), 'mixed-vlan', 0);
  assert.equal(result.results.filter(r => r.passed).length, expected);
  assert.equal(result.observation.passed, expected === 3);
  assert.equal(result.observation.adapterRef.id, 'mixed-cisco-eltex-engine-adapter');
};
const path = (src, dst) => traceNetworkPath(engine.getState(), src, dst);
const vlan10 = () => path('pc1', 'pc2');
const vlan20 = () => path('pc3', 'pc4');

assert.equal(engine.selectDevice('pc1'), false, 'A host has its own shell');
consoleAt('sw1', /^SW1>/);
run('enable');
assert.match(engine.help('show interfaces ?'), /\btrunk\b/);
assert.match(engine.complete('show interfaces tr').completed, /trunk\s$/);
assert.match(run('show interfaces trunk'), /FastEthernet0\/24/i);
run('configure terminal', 'interface fa0/24');
reject('vlan database');
consoleAt('sw2', /^MES2>/);
run('enable');
assert.match(engine.help('show interfaces ?'), /\bswitchport\b/);
assert.match(run('show version'), /Eltex MES/);
reject('show interfaces trunk');
run('configure', 'interface gi1/0/24');
reject('switchport trunk allowed vlan 20');
assert.match(engine.complete('switchport trunk allowed vlan ad').completed, /add\s$/);
consoleAt('sw1', /^SW1\(config-if\)#/);
consoleAt('sw2', /^MES2\(config-if\)#/);
consoleAt('sw3', /^SW3>/);
consoleAt('sw2', /^MES2\(config-if\)#/);
assert.ok(vlan10().reachable && !vlan20().reachable);
assert.ok(vlan20().hops.some(h => h.status === 'blocked' && h.fromId === 'sw2' && h.toId === 'sw3'));
assert.equal(engine.getState().links[1].up, true);
score(1);

run('switchport trunk allowed vlan add 20', 'switchport trunk allowed vlan remove 10', 'end');
assert.ok(!vlan10().reachable && vlan20().reachable);
run('copy running-config startup-config', 'Y');
score(2); // A saved repair that breaks the working VLAN must still fail.
run('configure', 'interface gi1/0/24', 'switchport trunk allowed vlan add 10', 'end');
assert.ok(vlan10().reachable && vlan20().reachable);
assert.equal(vlan20().hops.length, 4);
assert.ok(!path('pc1', 'pc4').reachable, 'No routing between VLANs');
score(2);

assert.match(run('copy running-config startup-config'), /Y\/N/i);
assert.equal(isEltexSavePending(engine), true);
consoleAt('sw3', /^SW3>/);
assert.equal(isEltexSavePending(engine), false);
run('enable', 'copy running-config startup-config');
reject('Y');
score(2); // Saved on the wrong device.
consoleAt('sw2', /^MES2#/);
assert.equal(isEltexSavePending(engine), true, 'Pending save follows the Eltex console');
run('');
assert.equal(isEltexSavePending(engine), false);
score(2); // Bare Enter defaults to N.
run('copy running-config startup-config', 'Y');
score(3);
run('configure', 'interface gi1/0/23', 'switchport trunk allowed vlan remove 20');
assert.ok(vlan10().reachable && !vlan20().reachable);
score(1);
run('switchport trunk allowed vlan add 20', 'end');
score(3);
console.log('PASS mixed 2.8: isolated Cisco/MES syntax, console modes and pending save; both trunk links, both VLANs, wrong-target/cancel save traps.');
