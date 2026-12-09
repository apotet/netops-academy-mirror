import assert from 'node:assert/strict';
import { build } from 'esbuild';
const compiled = await build({
  stdin: { contents: `
    export { CLI_SCENARIO_CATALOG, traceNetworkPath } from './src/labs-workbench/engines/ciscoBridge.ts';
    export { createEltexLabEngine, eltexMesCommands } from './src/cli-lab/vendors/eltex-mes/index.ts';
    export { recordEltexHostProbe } from './src/cli-lab/vendors/eltex-mes/traffic.ts';
    export { studyCommandCatalog } from './src/cli-lab/studyCommandCatalog.ts';
    export { evaluatePredicate } from './src/cli-lab/engine/GoalEvaluator.ts';
  `, resolveDir: process.cwd(), sourcefile: 'eltex-diagnostic-entry.ts', loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const { CLI_SCENARIO_CATALOG, traceNetworkPath, createEltexLabEngine, eltexMesCommands,
  recordEltexHostProbe, studyCommandCatalog, evaluatePredicate } =
  await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].contents).toString('base64'));
assert.deepEqual(studyCommandCatalog('eltex-mes').map(x => x.id), eltexMesCommands.map(x => x.id));
assert(studyCommandCatalog('cisco-ios').every(x => x.id.startsWith('cisco.')));
assert.deepEqual(studyCommandCatalog('linux-host'), []);
const scenario = CLI_SCENARIO_CATALOG.find(x => x.scenario.id === 'eltex-port-diagnostic').scenario;
const engine = createEltexLabEngine(scenario);
const state = () => engine.getState();
const passes = () => scenario.goals.filter(p => evaluatePredicate(state(), p).passed).length;
const run = (...lines) => lines.map(line => {
  const out = engine.execute(line);
  assert.ok(!out.error, line + ': ' + out.output);
  return out.output;
}).at(-1);
const probe = () => recordEltexHostProbe(state(), 'pc1', 'pc2');
const verify = (value) => assert.match(run('show interfaces counters gi1/0/1'), new RegExp('gi1/0/1\\s+' + value + '\\s+' + value + '$'));
assert.match(run('show version'), /4\.0\.22/);
assert.match(run('show interfaces status'), /gi1\/0\/1\s+Down\s+Down/i);
assert.match(run('show mac address-table'), /Total entries: 0/);
assert.strictEqual(probe(), state(), 'Failed ping must not create successful-packet stats');
assert.equal(traceNetworkPath(state(), 'pc1', 'pc2').reachable, false);
verify(0);
assert.equal(passes(), 0);
run('enable', 'configure', 'interface gigabitethernet 1/0/1', 'no shutdown', 'end');
assert.equal(passes(), 1, 'Raising the port is not equivalent to sending traffic');
verify(0);
assert.equal(traceNetworkPath(state(), 'pc1', 'pc2').reachable, true);
engine.setState(probe());
assert.equal(passes(), 2);
verify(1);
const table = run('show mac address-table vlan 10');
assert.match(table, /10\s+02:42:ac:10:00:01\s+gi1\/0\/1\s+Dynamic/);
assert.match(table, /10\s+02:42:ac:10:00:02\s+gi1\/0\/2\s+Dynamic/);
assert.match(run('show mac address-table vlan 10 interface gigabitethernet 1/0/2'), /Total entries: 1/);
assert.match(run('show mac address-table vlan 1'), /Total entries: 0/);
assert.equal(engine.execute('show interfaces counters gi1/0/99').error, true);
engine.setState(probe());
verify(2);
engine.setLinkState(0, false);
assert.equal(passes(), 1);
assert.strictEqual(probe(), state());
verify(2);
assert.match(run('show mac address-table interface gi1/0/1'), /Total entries: 0/);
engine.reset(scenario.initialState);
verify(0);
assert.match(run('show mac address-table'), /Total entries: 0/);
assert.equal(passes(), 0);
console.log('PASS Eltex: catalog isolation, down/up, traffic counters, VLAN/port FDB, link-down and reset');
