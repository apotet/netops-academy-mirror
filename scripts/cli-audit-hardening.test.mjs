import assert from 'node:assert/strict';
import { bundleEntry } from './load-bank.mjs';

const mod = await bundleEntry('scripts/cli-audit-hardening-entry.ts', 'cli-audit-hardening.mjs');
const {
  CLI_SCENARIO_CATALOG,
  ciscoIosCommands,
  buildCompactCliSnapshot,
  createCiscoLabEngine,
  encodeBoundedVlanSet,
  advanceDynamicStepProgress,
  computeDynamicCommandHint,
  describeGoalCriterion,
  evaluateGoals,
  emitReactiveSyslogs,
  LAB_CORE_MAX_STRING_LENGTH,
  isJsonState,
  measureJsonStateBudget,
} = mod;

function findScenario(id) {
  const found = CLI_SCENARIO_CATALOG.find((b) => b.scenario.id === id);
  assert.ok(found, `Scenario ${id} must exist in CLI_SCENARIO_CATALOG`);
  return found.scenario;
}

function runLines(engine, lines) {
  let last = null;
  for (const line of lines) {
    last = engine.execute(line);
  }
  return last;
}

function autoSolveScenario(scenario, maxSteps = 260) {
  const engine = createCiscoLabEngine(scenario);
  let state = engine.getState();
  let completed = advanceDynamicStepProgress(scenario, state, new Set());
  const commands = [];
  for (let i = 0; i < maxSteps; i += 1) {
    const { allPassed } = evaluateGoals(state, scenario.goals);
    if (allPassed) return { passed: true, steps: i, engine, state, commands };
    const hint = computeDynamicCommandHint(scenario, state, state.activeDeviceId, completed);
    if (hint.needsDeviceSwitch && hint.targetDeviceId && hint.targetDeviceId !== state.activeDeviceId) {
      engine.selectDevice(hint.targetDeviceId);
      state = engine.getState();
      completed = advanceDynamicStepProgress(scenario, state, completed);
      continue;
    }
    if (!hint.nextCommand) break;
    commands.push(hint.nextCommand);
    const res = engine.execute(hint.nextCommand);
    assert.ok(!res.error, `Auto-solve error in ${scenario.id} on "${hint.nextCommand}": ${res.output}`);
    state = engine.getState();
    completed = advanceDynamicStepProgress(scenario, state, completed);
  }
  const finalCheck = evaluateGoals(state, scenario.goals);
  return { passed: finalCheck.allPassed, results: finalCheck.results, engine, state };
}

// ── 1. Catalog Integrity & Initial Snapshot Budgets ──────────────────────────
const graded = CLI_SCENARIO_CATALOG.filter((b) => !b.isSandbox);
assert.equal(CLI_SCENARIO_CATALOG.length, 59, 'Catalog must have 59 entries (58 graded + 1 sandbox)');
assert.equal(graded.length, 58, 'Catalog must have 58 graded scenarios');
const ciscoGraded = graded.filter(b => b.scenario.vendor === "cisco-ios" && !b.scenario.mixedConsole);
assert.equal(ciscoGraded.length, 56);
assert.equal(graded.filter(b => b.scenario.mixedConsole).length, 1);
assert.equal(graded.filter(b => b.scenario.vendor === "eltex-mes").length, 1);

const commandIds = new Set();
for (const spec of ciscoIosCommands) {
  assert.ok(!commandIds.has(spec.id), `Duplicate Cisco command ID: ${spec.id}`);
  commandIds.add(spec.id);
}

const scenarioIds = new Set();
let totalSteps = 0;
for (const bundle of CLI_SCENARIO_CATALOG) {
  assert.ok(!scenarioIds.has(bundle.scenario.id), `Duplicate scenario ID: ${bundle.scenario.id}`);
  scenarioIds.add(bundle.scenario.id);
  const perScenarioStepIds = new Set();
  for (const step of bundle.scenario.steps) {
    assert.ok(!perScenarioStepIds.has(step.id), `Duplicate step ID ${step.id} in ${bundle.scenario.id}`);
    perScenarioStepIds.add(step.id);
    totalSteps += 1;
  }
  const snap = buildCompactCliSnapshot(bundle.scenario, bundle.scenario.initialState, 'audit', 0);
  const budget = measureJsonStateBudget(snap.state);
  assert.equal(budget.withinCoreLimit, true, `Initial snapshot exceeds Lab Core budget for ${bundle.scenario.id}`);
  assert.ok(budget.maxStringLength <= LAB_CORE_MAX_STRING_LENGTH, `Initial string length > 1024 in ${bundle.scenario.id}`);
}
console.log(`PASS 1: Catalog integrity (${CLI_SCENARIO_CATALOG.length} scenarios, ${totalSteps} steps, ${commandIds.size} unique command IDs, all snapshots within Lab Core budget)`);

// ── 2. P0.1 Static Exam Criteria Invariance ──────────────────────────────────
{
  const s = findScenario('cisco-ios-modes-basic');
  const beforeLabels = s.goals.map((g) => describeGoalCriterion(g, s.initialState));
  assert.ok(beforeLabels.every((l) => l.length > 0 && !l.includes('сейчас')), 'Static criteria must not leak live state');
  const engine = createCiscoLabEngine(s);
  runLines(engine, ['enable', 'configure terminal', 'hostname NETOPS', 'end', 'write memory']);
  const afterLabels = s.goals.map((g) => describeGoalCriterion(g, s.initialState));
  assert.deepEqual(afterLabels, beforeLabels, 'Static exam criteria must remain invariant after configuration changes');

  for (const b of graded) {
    for (const g of b.scenario.goals) {
      const label = describeGoalCriterion(g, b.scenario.initialState);
      assert.ok(typeof label === 'string' && label.trim().length > 0, `Empty static criterion in ${b.scenario.id}`);
    }
  }
}
console.log('PASS 2: P0.1 static exam criteria invariance across all 58 graded scenarios');

// ── 3. P0.2 ACL 110 & DHCP 5.2 Negative + Positive Cases ─────────────────────
{
  const s52 = findScenario('pro-dhcp-extended-acl');

  // Negative DHCP: only .99 excluded
  const eDhcp1 = createCiscoLabEngine(s52);
  runLines(eDhcp1, [
    'conf t',
    'ip dhcp excluded-address 10.30.0.99',
    'ip dhcp pool OFFICE',
    'network 10.30.0.0 255.255.255.0',
    'default-router 10.30.0.1',
    'dns-server 8.8.8.8',
    'end',
  ]);
  const rDhcp1 = evaluateGoals(eDhcp1.getState(), s52.goals).results;
  assert.equal(rDhcp1[0].passed, false, 'DHCP must FAIL with only 10.30.0.99 excluded');

  // Negative DHCP: incomplete range .1-.10 instead of .1-.20
  const eDhcp2 = createCiscoLabEngine(s52);
  runLines(eDhcp2, [
    'conf t',
    'ip dhcp excluded-address 10.30.0.1 10.30.0.10',
    'ip dhcp pool OFFICE',
    'network 10.30.0.0 255.255.255.0',
    'default-router 10.30.0.1',
    'dns-server 8.8.8.8',
    'end',
  ]);
  assert.equal(evaluateGoals(eDhcp2.getState(), s52.goals).results[0].passed, false, 'DHCP must FAIL with incomplete .1-.10 range');

  // Negative DHCP: wrong subnet mask
  const eDhcp3 = createCiscoLabEngine(s52);
  runLines(eDhcp3, [
    'conf t',
    'ip dhcp excluded-address 10.30.0.1 10.30.0.20',
    'ip dhcp pool OFFICE',
    'network 10.30.0.0 255.255.0.0',
    'default-router 10.30.0.1',
    'dns-server 8.8.8.8',
    'end',
  ]);
  assert.equal(evaluateGoals(eDhcp3.getState(), s52.goals).results[0].passed, false, 'DHCP must FAIL with wrong mask 255.255.0.0');

  // Negative ACL 110: reversed order (permit ip any any BEFORE deny tcp eq 23)
  const eAcl1 = createCiscoLabEngine(s52);
  runLines(eAcl1, [
    'conf t',
    'access-list 110 permit ip any any',
    'access-list 110 deny tcp any any eq 23',
    'end',
  ]);
  const rAcl1 = evaluateGoals(eAcl1.getState(), s52.goals).results;
  assert.equal(rAcl1[1].passed, false, 'ACL 110 must FAIL when permit ip any any shadows deny telnet');

  // Negative ACL 110 (Stage 9.1 Codex P0.2 catch): deny HTTPS (tcp 443) before permit ip any any
  const eAcl2 = createCiscoLabEngine(s52);
  runLines(eAcl2, [
    'conf t',
    'access-list 110 deny tcp any any eq 23',
    'access-list 110 deny tcp any any eq 443',
    'access-list 110 permit ip any any',
    'end',
  ]);
  const rAcl2 = evaluateGoals(eAcl2.getState(), s52.goals).results;
  assert.equal(rAcl2[1].passed, true, 'Telnet is still denied');
  assert.equal(rAcl2[2].passed, false, 'ACL 110 permit ip any any MUST FAIL when HTTPS TCP/443 is blocked');

  // Negative ACL 110: deny DNS (udp 53) before permit ip any any
  const eAcl3 = createCiscoLabEngine(s52);
  runLines(eAcl3, [
    'conf t',
    'access-list 110 deny tcp any any eq 23',
    'access-list 110 deny udp any any eq 53',
    'access-list 110 permit ip any any',
    'end',
  ]);
  assert.equal(evaluateGoals(eAcl3.getState(), s52.goals).results[2].passed, false, 'ACL 110 MUST FAIL when DNS UDP/53 is blocked');
}
console.log('PASS 3: P0.2 ACL 110 & DHCP 5.2 negative/positive hardening');

// ── 4. P0.3 OSPF 5.1, EVPN 7.1, WAN 11.4 Negative + Positive Cases ──────────
{
  // 5.1 OSPF: dummy networks outside topology must fail; broken R1-R2 link must fail
  const s51 = findScenario('pro-ospf-single-area');
  const eDummy = createCiscoLabEngine(s51);
  runLines(eDummy, ['conf t', 'router ospf 1', 'router-id 1.1.1.1', 'network 203.0.113.0 0.0.0.255 area 0', 'network 203.0.113.0 0.0.0.127 area 0', 'end']);
  assert.equal(evaluateGoals(eDummy.getState(), s51.goals).results[0].passed, false, 'OSPF must FAIL for out-of-topology 203.0.113.x networks');

  const solved51 = autoSolveScenario(s51);
  assert.equal(solved51.passed, true, '5.1 auto-solve must pass');
  const brokenState51 = structuredClone(solved51.state);
  brokenState51.links[0].up = false; // Cut R1-R2 link
  const rBroken51 = evaluateGoals(brokenState51, s51.goals);
  assert.equal(rBroken51.allPassed, false, '5.1 MUST FAIL when R1-R2 link is down (0 FULL neighbors on R1)');
  assert.equal(rBroken51.results[0].passed, false, 'R1 OSPF goal must fail without FULL neighbor');
  assert.equal(rBroken51.results[1].passed, false, 'R2 OSPF goal must fail with only 1 of 2 FULL neighbors');

  // 7.1 EVPN: missing Loopback999 as NVE source must fail
  const s71 = findScenario('arch-dc-vxlan-evpn-vpc');
  const solved71 = autoSolveScenario(s71);
  assert.equal(solved71.passed, true, '7.1 auto-solve must pass');
  solved71.engine.selectDevice('leaf1');
  runLines(solved71.engine, ['conf t', 'interface nve1', 'source-interface loopback999', 'end']);
  assert.equal(evaluateGoals(solved71.engine.getState(), s71.goals).allPassed, false, 'EVPN must FAIL when NVE source-interface Loopback999 does not exist');

  // 11.4 WAN MTU + NetFlow ACL 150
  const s114 = findScenario('tshoot-mtu-mss-asymmetric-netflow');
  const e114 = createCiscoLabEngine(s114);
  // Configure MTU/MSS + OSPF cost + valid ACL 150, then test DF-ping edge cases
  runLines(e114, [
    'enable',
    'show flow monitor SOC_MON cache',
    'conf t',
    'interface Tunnel0',
    'ip mtu 1400',
    'ip tcp adjust-mss 1360',
    'exit',
    'interface GigabitEthernet0/2',
    'ip ospf cost 100',
    'exit',
    'access-list 150 deny ip host 198.51.100.66 any',
    'access-list 150 permit ip any any',
    'interface GigabitEthernet0/0',
    'ip access-group 150 in',
    'end',
    'wr',
  ]);
  // Out-of-topology DF-ping must return 0% and not satisfy goal
  const badPing1 = e114.execute('ping 203.0.113.241 size 1400 df-bit');
  assert.match(badPing1.output, /0 percent/, 'Out-of-topology DF-ping must return 0%');
  assert.equal(evaluateGoals(e114.getState(), s114.goals).allPassed, false, '11.4 must FAIL on out-of-topology DF-ping');

  // Small 64-byte DF-ping must NOT satisfy 1400-byte PMTUD check
  e114.execute('ping 10.200.0.2 size 64 df-bit');
  assert.equal(evaluateGoals(e114.getState(), s114.goals).allPassed, false, '11.4 MUST FAIL when DF-ping size is only 64 bytes');

  // Valid 1400-byte DF-ping passes!
  const goodPing = e114.execute('ping 10.200.0.2 size 1400 df-bit');
  assert.match(goodPing.output, /100 percent/, 'Valid 1400-byte DF-ping to 10.200.0.2 must succeed');
  e114.execute('wr');
  assert.equal(evaluateGoals(e114.getState(), s114.goals).allPassed, true, '11.4 must PASS with 1400-byte DF-ping and valid UDP/IP ACL');

  // Shutting down Tunnel0 + wr after passing MUST invalidate pass!
  runLines(e114, ['conf t', 'interface Tunnel0', 'shutdown', 'end', 'wr']);
  assert.equal(evaluateGoals(e114.getState(), s114.goals).allPassed, false, '11.4 MUST FAIL after shutting down Tunnel0');

  // Restore Tunnel0 + re-verify DF-ping, then replace ACL 150 deny ip with deny tcp -> MUST FAIL (UDP flood!)
  runLines(e114, [
    'conf t',
    'interface Tunnel0',
    'no shutdown',
    'end',
    'ping 10.200.0.2 size 1400 df-bit',
    'conf t',
    'no access-list 150',
    'access-list 150 deny tcp host 198.51.100.66 any',
    'access-list 150 permit ip any any',
    'end',
    'wr',
  ]);
  assert.equal(evaluateGoals(e114.getState(), s114.goals).allPassed, false, '11.4 MUST FAIL when ACL 150 blocks TCP instead of the UDP NetFlow flood');

  // Replace with deny udp host 198.51.100.66 any -> MUST PASS!
  runLines(e114, [
    'conf t',
    'no access-list 150',
    'access-list 150 deny udp host 198.51.100.66 any',
    'access-list 150 permit ip any any',
    'end',
    'wr',
  ]);
  assert.equal(evaluateGoals(e114.getState(), s114.goals).allPassed, true, '11.4 must PASS when ACL 150 blocks UDP flood from 198.51.100.66');
}
console.log('PASS 4: P0.3 OSPF 5.1, EVPN 7.1, and WAN 11.4 negative/positive hardening');

// ── 5. P1.1 Platform Profile (Not Hostname Regex) ────────────────────────────
{
  const s51 = findScenario('pro-ospf-single-area');
  const eIos = createCiscoLabEngine(s51);
  runLines(eIos, ['enable', 'conf t', 'hostname LEAF-AUDIT']);
  assert.equal(eIos.getState().devices.r1.hostname, 'LEAF-AUDIT');
  assert.equal(eIos.getState().devices.r1.modeCtx.mode, 'config');
  const vpcOnIos = eIos.execute('feature vpc');
  assert.equal(vpcOnIos.error, true, 'IOS router renamed LEAF-AUDIT MUST reject feature vpc');

  const s71 = findScenario('arch-dc-vxlan-evpn-vpc');
  const eNx = createCiscoLabEngine(s71);
  runLines(eNx, ['enable', 'conf t', 'hostname R1-GENERIC']);
  assert.equal(eNx.getState().devices.leaf1.hostname, 'R1-GENERIC');
  assert.equal(eNx.getState().devices.leaf1.modeCtx.mode, 'config');
  const vpcOnNx = eNx.execute('feature vpc');
  assert.ok(!vpcOnNx.error, 'NX-OS device (platform: nx-os) renamed R1-GENERIC MUST still accept feature vpc');
}
console.log('PASS 5: P1.1 platform profile gating independent of hostname');

// ── 6. P1.3 Canonical commandId Syslog & NVRAM Logging Buffer ────────────────
{
  const s = findScenario('cisco-ios-modes-basic');
  const e = createCiscoLabEngine(s);
  e.execute('enable');

  // Empty show logging must have 0 messages and no fake CONFIG_I
  const emptyLog = e.execute('show logging');
  assert.match(emptyLog.output, /0 messages logged/, 'Empty log buffer must report 0 messages');
  assert.ok(!emptyLog.output.includes('SYS-5-CONFIG_I'), 'Empty log buffer must not fabricate SYS-5-CONFIG_I');

  // Abbreviated wr m -> SYS-5-CONFIG_P via canonical commandId
  let before = e.getState();
  let res = e.execute('wr m');
  assert.ok(!res.error, 'wr m must succeed');
  assert.equal(res.commandId, 'cisco.write_memory');
  let evs = emitReactiveSyslogs(before, e.getState(), 'sw1', 'wr m', res.commandId);
  assert.ok(evs.some((x) => x.mnemonic === 'CONFIG_P' && x.formatted.includes('%SYS-5-CONFIG_P')), 'wr m must emit %SYS-5-CONFIG_P');

  // Abbreviated do wr m inside config mode -> %SYS-5-CONFIG_P
  e.execute('conf t');
  before = e.getState();
  res = e.execute('do wr m');
  assert.ok(!res.error, 'do wr m must succeed');
  assert.equal(res.commandId, 'cisco.write_memory');
  evs = emitReactiveSyslogs(before, e.getState(), 'sw1', 'do wr m', res.commandId);
  assert.ok(evs.some((x) => x.mnemonic === 'CONFIG_P' && x.formatted.includes('%SYS-5-CONFIG_P')), 'do wr m must emit %SYS-5-CONFIG_P');

  // NVRAM persistence for logging buffered size across abbreviated rel
  runLines(e, ['logging buffered 4096', 'end', 'wr m', 'conf t', 'logging buffered 8192', 'end']);
  assert.equal(e.getState().devices.sw1.loggingBufferedSize, 8192);
  before = e.getState();
  res = e.execute('rel');
  assert.ok(!res.error, 'rel must succeed');
  assert.equal(res.commandId, 'cisco.reload_simulated');
  evs = emitReactiveSyslogs(before, e.getState(), 'sw1', 'rel', res.commandId);
  assert.ok(evs.some((x) => x.mnemonic === 'RESTART' && x.formatted.includes('%SYS-5-RESTART')), 'rel must emit %SYS-5-RESTART');
  assert.equal(e.getState().devices.sw1.loggingBufferedSize, 4096, 'logging buffered size must restore from NVRAM on rel');
}
console.log('PASS 6: P1.3 canonical commandId syslog (wr m, do wr m, rel) and NVRAM logging buffered');

// ── 7. P1.4 Trunk all vs none & Bounded 1024-char Lab Core Snapshot ──────────
{
  // isJsonState / measureJsonStateBudget enforce <= 1024 chars
  assert.equal(isJsonState({ ok: 'x'.repeat(1024) }), true, '1024-char string allowed');
  assert.equal(isJsonState({ tooLong: 'x'.repeat(1025) }), false, '1025-char string rejected');
  assert.equal(measureJsonStateBudget({ tooLong: 'x'.repeat(1025) }).withinCoreLimit, false, 'budget must fail >1024 chars');

  const sTrunk = findScenario('cisco-trunk-basic');
  const eAll = createCiscoLabEngine(sTrunk);
  runLines(eAll, ['en', 'conf t', 'int fa0/1', 'sw mo tr', 'sw tr al vl all', 'end']);
  const snapAll = buildCompactCliSnapshot(sTrunk, eAll.getState(), 't', 0);

  const eNone = createCiscoLabEngine(sTrunk);
  runLines(eNone, ['en', 'conf t', 'int fa0/1', 'sw mo tr', 'sw tr al vl none', 'end']);
  const snapNone = buildCompactCliSnapshot(sTrunk, eNone.getState(), 't', 0);

  assert.equal(snapAll.state.devices.sw1.interfaces['FastEthernet0/1'].trunk, 'all');
  assert.equal(snapNone.state.devices.sw1.interfaces['FastEthernet0/1'].trunk, 'none');
  assert.notEqual(JSON.stringify(snapAll.state), JSON.stringify(snapNone.state), 'trunk all vs none snapshots must differ');

  // 1,000 odd VLANs (worst-case fragmented sparse set: 1,3,5,...,1999)
  const oddVlans = Array.from({ length: 1000 }, (_, i) => i * 2 + 1);
  const encodedOdd = encodeBoundedVlanSet(oddVlans);
  assert.ok(encodedOdd.startsWith('b64:'), '1000 odd VLANs must switch to bounded base64 bitset');
  assert.ok(encodedOdd.length <= LAB_CORE_MAX_STRING_LENGTH, `Encoded sparse VLANs length ${encodedOdd.length} must be <= 1024`);

  const sparseState = structuredClone(eAll.getState());
  sparseState.devices.sw1.interfaces['FastEthernet0/1'].switchport.trunkAllowed = oddVlans;
  for (const v of oddVlans) {
    sparseState.devices.sw1.vlans[v] = { id: v, name: `VLAN${String(v).padStart(4, '0')}`, active: true };
  }
  const snapSparse = buildCompactCliSnapshot(sTrunk, sparseState, 't', 0);
  const sparseBudget = measureJsonStateBudget(snapSparse.state);
  assert.equal(sparseBudget.withinCoreLimit, true, '1000 odd VLANs snapshot MUST fit within Lab Core budget (<=1024 chars)');
  assert.ok(sparseBudget.maxStringLength <= LAB_CORE_MAX_STRING_LENGTH);
}
console.log('PASS 7: P1.4 trunk all/none distinction and bounded <=1024-char sparse VLAN snapshots');

// Production-safe ACL and edge-port goals.
{
  const capstone = findScenario('architect-enterprise-capstone');
  const edgeStep = capstone.steps.find(({ id }) => id === 'cap-edge-ospf-ssh-acl');
  const binding = edgeStep.accept.find(({ type }) => type === 'if.accessGroup');
  assert(capstone.goals.some((goal) => goal.type === binding.type && goal.requireTelnetOnlyFilter));
  const e = createCiscoLabEngine(capstone);
  e.selectDevice('edge1');
  runLines(e, ['enable', 'conf t', 'access-list 120 deny tcp any any eq 23',
    'interface GigabitEthernet0/0', 'ip access-group 120 in', 'end', 'write memory']);
  const check = () => evaluateGoals(e.getState(), [binding]).results[0];
  assert.equal(check().passed, false);
  assert.match(check().detail, /implicit deny.*SSH/);
  runLines(e, ['conf t', 'access-list 120 permit ip any any']);
  assert.equal(check().passed, true);
  runLines(e, ['no access-list 120', 'access-list 120 permit ip any any',
    'access-list 120 deny tcp any any eq 23']);
  assert.equal(check().passed, false);
  assert.match(check().detail, /порядок/);
}
{
  const security = findScenario('l2-port-security-native-vlan');
  const edge = security.goals.find((p) => p.type === 'if.stpEdge');
  const state = structuredClone(security.initialState);
  const port = state.devices[edge.device].interfaces[edge.ifName];
  port.stp = { portfast: true, bpduguard: true };
  const check = () => evaluateGoals(state, [edge]).results[0];
  assert.equal(check().passed, true);
  port.switchport.mode = 'trunk';
  assert.equal(check().passed, false);
  assert.match(check().detail, /access/);
  port.switchport.mode = 'access';
  port.stp.bpduguard = false;
  assert.equal(check().passed, false);
}
{
  const trunk = findScenario('cisco-trunk-basic');
  const goal = trunk.goals.find((p) => p.type === 'if.trunkAllowed');
  const e = createCiscoLabEngine(trunk);
  runLines(e, ['en', 'conf t', 'int fa0/1', 'switchport mode trunk', 'switchport trunk allowed vlan 20']);
  const check = () => evaluateGoals(e.getState(), [goal]).results[0];
  assert.equal(check().passed, false);
  assert.match(check().detail, /Отсутствуют VLAN 10.*используйте add/i);
  runLines(e, ['switchport trunk allowed vlan add 10']);
  assert.equal(check().passed, true);
  const emptyListGoal = { ...goal, vlans: [] };
  runLines(e, ['switchport trunk allowed vlan all']);
  assert.equal(evaluateGoals(e.getState(), [emptyListGoal]).allPassed, false);
  runLines(e, ['switchport trunk allowed vlan none']);
  assert.equal(evaluateGoals(e.getState(), [emptyListGoal]).allPassed, true);
}
console.log('PASS: ordered ACL 120, access-only PortFast, and trunk list safety');

// ── 8. Full 56/56 Dynamic-Hint Auto-Solve Regression ─────────────────────────
let passedScenarios = 0;
const failures = [];
for (const b of ciscoGraded) {
  const res = autoSolveScenario(b.scenario);
  if (res.passed) {
    if (b.scenario.id === 'architect-enterprise-capstone') {
      const deny = res.commands.indexOf('access-list 120 deny tcp any any eq 23');
      const permit = res.commands.indexOf('access-list 120 permit ip any any');
      const bind = res.commands.indexOf('ip access-group 120 in');
      assert(deny >= 0 && permit > deny && bind > permit, 'ACL checks must precede attachment');
    }
    if (b.scenario.id === 'cisco-trunk-basic' || b.scenario.id === 'cisco-two-switch-vlan-selective-diagnostics') {
      assert.deepEqual(res.commands.filter((command) => command.startsWith('switchport trunk allowed vlan')),
        ['switchport trunk allowed vlan add 20']);
    }
    if (b.scenario.id === 'live-log-campus-triage') {
      const device = res.state.devices.distlog1;
      assert.equal(device.vlans[99].name, 'NATIVE_UNUSED');
      assert.deepEqual(device.interfaces['FastEthernet0/24'].switchport.trunkAllowed, [10, 30]);
      assert(res.commands.includes('switchport trunk allowed vlan add 30'));
    }
    passedScenarios += 1;
  } else {
    failures.push({
      id: b.scenario.id,
      failedGoals: (res.results ?? []).filter((g) => !g.passed).map((g) => g.detail),
    });
  }
}
assert.equal(
  failures.length,
  0,
  `Expected 56/56 auto-solve passes, got ${passedScenarios}/${ciscoGraded.length}. Failures: ${JSON.stringify(failures, null, 2)}`
);
console.log(`PASS 8: Full dynamic-hint auto-solve (${passedScenarios}/${ciscoGraded.length} graded scenarios green)`);
console.log('ALL AUDIT HARDENING TESTS PASSED');
