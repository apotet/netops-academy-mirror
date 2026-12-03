#!/usr/bin/env node
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const compiled = await build({
  stdin: { contents: `
    export { CLI_SCENARIO_CATALOG, buildCliObservation } from './src/labs-workbench/engines/ciscoBridge.ts';
    export { getEltexPilotScenario } from './src/labs-workbench/engines/eltexPilotScenarios.ts';
    export { createEltexLabEngine } from './src/cli-lab/vendors/eltex-mes/index.ts';
  `, resolveDir: process.cwd(), sourcefile: 'eltex-pilot-entry.ts', loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const { CLI_SCENARIO_CATALOG, getEltexPilotScenario, createEltexLabEngine, buildCliObservation } =
  await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].contents).toString('base64'));
const variants = CLI_SCENARIO_CATALOG.flatMap(({ scenario }) => getEltexPilotScenario(scenario) ?? []);
assert.deepEqual(variants.map(({ id }) => id), ['cisco-ios-modes-basic-eltex', 'cisco-vlan-access-basic-eltex', 'cisco-trunk-basic-eltex']);
const [modes, access, trunk] = variants;
const port = 'GigabitEthernet1/0/1';
function fixture(scenario) {
  const engine = createEltexLabEngine(scenario);
  const run = (...lines) => lines.map(line => {
    const result = engine.execute(line);
    assert.ok(!result.error, line + ': ' + result.output);
    return result.output;
  }).at(-1);
  const reject = line => {
    const before = structuredClone(engine.getState());
    assert.equal(engine.execute(line).error, true, line);
    assert.deepEqual(engine.getState(), before, line + ' cannot mutate state');
  };
  const passed = () => buildCliObservation(scenario, engine.getState(), 'eltex-pilot', 0).observation.passed;
  const device = () => engine.getState().devices[engine.getState().activeDeviceId];
  return { engine, run, reject, passed, device };
}
{
  const { engine, run, reject, passed, device } = fixture(modes);
  assert.match(engine.help('ena'), /enable/i);
  assert.match(engine.complete('ena').completed ?? '', /^enable\s/);
  run('enable');
  run('configure', 'interface gigabitethernet 1/0/1');
  assert.match(engine.getPrompt(), /config-if/);
  run('exit', 'hostname NETOPS', 'end');
  assert.equal(passed(), false);
  assert.notEqual(device().startupConfig.hostname, 'NETOPS');
  const prompt = run('copy running-config startup-config');
  assert.match(prompt, /overwrite|\(Y\/N\)/i);
  run('n');
  assert.equal(passed(), false);
  run('write', 'y');
  assert.equal(passed(), true);
  assert.equal(device().startupConfig.hostname, 'NETOPS');
  assert.match(run('show running-config'), /hostname NETOPS/);
  assert.equal(buildCliObservation(modes, engine.getState(), 'eltex-pilot', 0).observation.adapterRef.id,
    'eltex-mes-engine-adapter');
}
{
  const { run, reject, passed, device } = fixture(access);
  run('enable', 'configure');
  reject('vlan 10');
  run('interface gi1/0/1', 'switchport mode access', 'no shutdown');
  reject('switchport access vlan 10');
  assert.equal(passed(), false);
  run('exit', 'vlan database', 'vlan 10', 'exit', 'interface vlan 10', 'name Users', 'exit',
    'interface gigabitethernet 1/0/1', 'switchport access vlan 10', 'end');
  assert.equal(passed(), true);
  assert.equal(device().interfaces[port].switchport.accessVlan, 10);
  assert.match(run('show vlan'), /Users/);
  assert.match(run('show interfaces status'), /gi1\/0\/1/i);
}
{
  const { engine, run, reject, passed, device } = fixture(trunk);
  run('enable');
  assert.match(run('show running-config'), /allowed vlan add 10\b/);
  run('configure', 'interface gi1/0/1', 'switchport mode trunk');
  reject('switchport trunk allowed vlan 20');
  reject('switchport trunk allowed vlan add 20');
  assert.equal(passed(), false);
  run('exit', 'vlan database', 'vlan 20', 'exit', 'interface gi1/0/1');
  assert.match(engine.help('switchport trunk allowed vlan '), /\badd\b/);
  run('switchport trunk allowed vlan add 20');
  assert.equal(passed(), false, 'administrative down must fail');
  run('no shutdown');
  assert.equal(passed(), true);
  assert.deepEqual(device().interfaces[port].switchport.trunkAllowed, [10, 20]);
  run('switchport trunk allowed vlan remove 10');
  assert.equal(passed(), false, 'losing VLAN 10 must fail');
  run('switchport trunk allowed vlan add 10', 'end');
  assert.equal(passed(), true);
  assert.match(run('show interfaces switchport gigabitethernet 1/0/1'), /\b20\b/);
}
for (const native of [10, 20, 99]) {
  const { engine, run, passed, device } = fixture(trunk);
  run('enable', 'configure', 'vlan database', 'vlan 20,99', 'exit', 'interface gi1/0/1',
    'switchport mode trunk', 'switchport trunk allowed vlan add 20', 'no shutdown');
  assert.equal(passed(), true, 'default native VLAN is a positive control');
  run('switchport trunk native vlan ' + native, 'end');
  const before = structuredClone(engine.getState());
  const vlanRow = id => run('show vlan').split('\n').find(row => new RegExp('^' + id + '\\s').test(row));
  assert.match(vlanRow(native), /-\s+gi1\/0\/1\s+Active/);
  assert.equal(passed(), native === 99, 'grade the tagged list, not native VLAN ' + native);
  assert.deepEqual(engine.getState(), before, 'checking cannot change device state');
  assert.equal(device().interfaces[port].switchport.nativeVlan, native);
  if (native === 99) {
    assert.match(vlanRow(10), /gi1\/0\/1\s+-\s+Active/);
    assert.match(vlanRow(20), /gi1\/0\/1\s+-\s+Active/);
  }
}
console.log('PASS Eltex pilot: 3/3 positive; unsaved/declined, missing VLAN, wrong syntax, down port, lost VLAN and native VLAN cases pass.');
