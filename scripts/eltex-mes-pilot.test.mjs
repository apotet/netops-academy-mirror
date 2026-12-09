#!/usr/bin/env node
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const compiled = await build({
  stdin: { contents: `
    export { CLI_SCENARIO_CATALOG, buildCliObservation, createCiscoLabEngine, computeHostInterfaceCarrier, traceNetworkPath } from './src/labs-workbench/engines/ciscoBridge.ts';
    export { getEltexPilotScenario } from './src/labs-workbench/engines/eltexPilotScenarios.ts';
    export { computeTopologyLayout } from './src/cli-lab/components/topologyLayout.ts';
    export { checkHostIpv4Reachability } from './src/cli-lab/engine/HostIpv4Reachability.ts';
    export { createEltexLabEngine } from './src/cli-lab/vendors/eltex-mes/index.ts';
  `, resolveDir: process.cwd(), sourcefile: 'eltex-pilot-entry.ts', loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const { CLI_SCENARIO_CATALOG, getEltexPilotScenario, createEltexLabEngine, buildCliObservation, createCiscoLabEngine, computeTopologyLayout, computeHostInterfaceCarrier, checkHostIpv4Reachability, traceNetworkPath } =
  await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].contents).toString('base64'));
const variants = CLI_SCENARIO_CATALOG.flatMap(({ scenario }) => getEltexPilotScenario(scenario) ?? []);
assert.deepEqual(variants.map(({ id }) => id), ['cisco-ios-modes-basic-eltex', 'cisco-vlan-access-basic-eltex', 'cisco-trunk-basic-eltex', 'cisco-two-switch-vlan10-eltex', 'cisco-two-switch-vlan-selective-diagnostics-eltex', 'cisco-three-switch-l2-diagnostics-eltex']);
const [modes, access, trunk, twoSwitch, selective, threeSwitch] = variants;
const port = 'GigabitEthernet1/0/1';
const mapToCisco = name => name.replace(/^GigabitEthernet1\/0\//, 'FastEthernet0/');
for (const [variant, expectedHosts] of [[modes, []], [access, ['pc1', 'pc2']], [trunk, ['pc1']], [twoSwitch, ['pc1', 'pc2']], [selective, ['pc1', 'pc2', 'pc3', 'pc4']], [threeSwitch, ['pc1', 'pc2']]]) {
  const { scenario } = CLI_SCENARIO_CATALOG.find(({ scenario }) => variant.id === scenario.id + '-eltex');
  const ios = createCiscoLabEngine(scenario).getState();
  const mes = createEltexLabEngine(variant).getState();
  const hostIds = state => Object.keys(state.devices).filter(id => state.devices[id].vendor === 'linux-host');
  const positions = state => computeTopologyLayout(state).nodes.map(({ id, kind, x, y }) => ({ id, kind, x, y }));
  assert.deepEqual(hostIds(mes), expectedHosts, variant.id);
  assert.deepEqual(positions(mes), positions(ios), variant.id);
  for (const id of expectedHosts) assert.deepEqual(mes.devices[id].interfaces, ios.devices[id].interfaces);
  assert.deepEqual(mes.links.map(link => ({
    ...link, aIf: mapToCisco(link.aIf), bIf: mapToCisco(link.bIf),
  })), ios.links, variant.id);
  for (const link of mes.links) {
    assert.ok(mes.devices[link.a]?.interfaces[link.aIf]);
    assert.ok(mes.devices[link.b]?.interfaces[link.bIf]);
  }
}
assert.equal(trunk.initialState.links[0].bIf, 'GigabitEthernet1/0/2', 'Keep the gi1/0/1 trunk uplink free');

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
  const { engine, run, reject, passed, device } = fixture(access);
  assert.equal(computeHostInterfaceCarrier(engine.getState(), 'pc1'), false);
  run('enable', 'configure');
  reject('vlan 10');
  run('interface gi1/0/1', 'switchport mode access', 'no shutdown');
  reject('switchport access vlan 10');
  assert.equal(passed(), false);
  run('exit', 'vlan database', 'vlan 10', 'exit', 'interface vlan 10', 'name Users', 'exit',
    'interface gigabitethernet 1/0/1', 'switchport access vlan 10', 'end');
  assert.equal(passed(), true);
  assert.equal(device().interfaces[port].switchport.accessVlan, 10);
  assert.equal(computeHostInterfaceCarrier(engine.getState(), 'pc1'), true);
  assert.equal(checkHostIpv4Reachability(engine.getState(), 'pc1', 'pc2').reachable, false);
  run('configure', 'interface gi1/0/2', 'switchport mode access', 'switchport access vlan 10', 'no shutdown', 'end');
  assert.equal(checkHostIpv4Reachability(engine.getState(), 'pc1', 'pc2').reachable, true);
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

{
  const source = CLI_SCENARIO_CATALOG.find(x => x.scenario.id === 'cisco-two-switch-vlan10').scenario;
  for (const vendor of ['cisco-ios', 'eltex-mes']) {
    const mes = vendor === 'eltex-mes';
    const scenario = mes ? twoSwitch : source;
    const engine = mes ? createEltexLabEngine(scenario) : createCiscoLabEngine(scenario);
    const access = mes ? 'gi1/0/1' : 'fa0/1';
    const trunk = mes ? 'gi1/0/24' : 'fa0/24';
    const config = mes ? 'configure' : 'configure terminal';
    const run = (...lines) => {
      for (const line of lines) assert.ok(!engine.execute(line).error, vendor + ' · ' + line);
    };
    const connect = (id) => {
      assert.ok(engine.selectDevice(id));
      assert.equal(engine.getState().devices[id].vendor, vendor);
      run('enable', config, ...(mes ? ['vlan database'] : []), 'vlan 10', 'exit',
        'interface ' + access, 'switchport mode access', 'switchport access vlan 10', 'no shutdown', 'exit',
        'interface ' + trunk, 'switchport mode trunk', 'switchport trunk allowed vlan ' + (mes ? 'add 10' : '10'), 'no shutdown', 'end');
    };
    const ping = () => traceNetworkPath(engine.getState(), 'pc1', 'pc2');
    const goal = () => buildCliObservation(scenario, engine.getState(), 'two-switch', 0).observation.passed;
    assert.equal(ping().reachable, false);
    connect('sw1');
    assert.equal(ping().reachable, false);
    connect('sw2');
    assert.equal(ping().reachable, true);
    assert.equal(ping().hops.length, 3, 'Trace traverses the two access links and the trunk');
    assert.ok(ping().hops.every(h => h.status === 'forwarded'));
    assert.equal(goal(), false, 'Both saves required');
    run(config, 'interface ' + trunk, 'switchport trunk allowed vlan remove 10');
    assert.equal(ping().reachable, false);
    assert.ok(ping().hops.some(h => h.status === 'blocked' && h.fromId === 'sw1' && h.toId === 'sw2'));
    assert.equal(engine.getState().links[0].up, true);
    assert.equal(Object.values(engine.getState().devices.sw2.interfaces).find(i => i.name.endsWith('/24')).adminUp, true);
    run('switchport trunk allowed vlan add 10', 'end');
    assert.equal(ping().reachable, true);
    for (const id of ['sw1', 'sw2']) {
      assert.ok(engine.selectDevice(id));
      run('copy running-config startup-config', ...(mes ? ['Y'] : []));
    }
    assert.equal(goal(), true, 'Both settings saved and tagged VLAN path restored');
  }
}
console.log('PASS 2.3 Cisco/Eltex: identical topology, ping OK → loss → OK, saves isolated');

{
  const source = CLI_SCENARIO_CATALOG.find(x => x.scenario.id === 'cisco-two-switch-vlan-selective-diagnostics').scenario;
  for (const mes of [false, true]) {
    const scenario = mes ? selective : source;
    const engine = mes ? createEltexLabEngine(scenario) : createCiscoLabEngine(scenario);
    const run = (...commands) => commands.map(command => {
      const result = engine.execute(command);
      assert.ok(!result.error, command + ': ' + result.output);
      return result.output;
    }).at(-1);
    const pass = () => buildCliObservation(scenario, engine.getState(), 'selective', 0).observation.passed;
    const vlan10 = () => traceNetworkPath(engine.getState(), 'pc1', 'pc2').reachable;
    const vlan20 = () => traceNetworkPath(engine.getState(), 'pc3', 'pc4').reachable;
    assert.ok(vlan10() && !vlan20());
    assert.equal(scenario.diagnostic, true);
    assert.ok(engine.selectDevice('sw2'));
    run('enable');
    assert.match(run(mes ? 'show vlan' : 'show vlan brief'), /CAMERAS/);
    run(mes ? 'show interfaces switchport gi1/0/24' : 'show interfaces trunk');
    const conf = mes ? 'configure' : 'configure terminal';
    const port = mes ? 'interface gi1/0/24' : 'interface fa0/24';
    run(conf, port, 'switchport trunk allowed vlan add 20', 'switchport trunk allowed vlan remove 10');
    assert.ok(!vlan10() && vlan20());
    run('end', 'copy running-config startup-config', ...(mes ? ['Y'] : []));
    assert.equal(pass(), false, 'Saving a fix that breaks VLAN 10 cannot pass');
    run(conf, port, 'switchport trunk allowed vlan add 10', 'end');
    assert.ok(vlan10() && vlan20());
    assert.equal(pass(), false, 'The final repair must be saved, not the earlier config');
    run('copy running-config startup-config', ...(mes ? ['Y'] : []));
    assert.equal(pass(), true);
  }
}
console.log('PASS 2.4 Cisco/Eltex: VLAN 20 fixed, VLAN 10 preserved, final repair saved');

{
  const source = CLI_SCENARIO_CATALOG.find(x => x.scenario.id === 'cisco-three-switch-l2-diagnostics').scenario;
  for (const mes of [false, true]) {
    const scenario = mes ? threeSwitch : source;
    const engine = mes ? createEltexLabEngine(scenario) : createCiscoLabEngine(scenario);
    const run = (...commands) => commands.map(command => {
      const result = engine.execute(command);
      assert.ok(!result.error, command + ': ' + result.output);
      return result.output;
    }).at(-1);
    const pass = () => buildCliObservation(scenario, engine.getState(), 'three-switch', 0).observation.passed;
    const trace = () => traceNetworkPath(engine.getState(), 'pc1', 'pc2');
    const conf = mes ? 'configure' : 'configure terminal';
    const save = ['copy running-config startup-config', ...(mes ? ['Y'] : [])];
    assert.equal(trace().reachable, false);
    assert.ok(engine.selectDevice('sw2'));
    run('enable');
    assert.doesNotMatch(run(mes ? 'show vlan' : 'show vlan brief'), /^10\s/m);
    for (const port of Object.values(engine.getState().devices.sw2.interfaces)) {
      assert.equal(port.adminUp, true);
      assert.ok(port.switchport.trunkAllowed.includes(10), 'Allowed does not imply the VLAN exists');
    }
    run(...save);
    assert.equal(pass(), false, 'A saved broken config is not a repair');
    run(conf, ...(mes ? ['vlan database'] : []), 'vlan 10', 'end');
    assert.equal(trace().reachable, true);
    assert.equal(trace().hops.length, 4);
    assert.equal(pass(), false);
    assert.ok(engine.selectDevice('sw3'));
    run('enable', ...save);
    assert.equal(pass(), false, 'Save must be on the switch that was fixed');
    assert.ok(engine.selectDevice('sw2'));
    run(...save);
    assert.equal(pass(), true);
    run(conf, mes ? 'interface gi1/0/23' : 'interface fa0/23', 'switchport trunk allowed vlan remove 10', 'end');
    assert.equal(trace().reachable, false);
    assert.equal(pass(), false);
    run(conf, mes ? 'interface gi1/0/23' : 'interface fa0/23', 'switchport trunk allowed vlan add 10', 'end');
    assert.equal(trace().reachable, true);
    assert.equal(pass(), true);
  }
}
console.log('PASS 2.5 Cisco/Eltex: missing VLAN despite allowed trunk, correct switch save, loss and recovery');
