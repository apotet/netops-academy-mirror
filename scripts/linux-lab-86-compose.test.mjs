import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundled = await build({ stdin: { contents: `
  export { executeLinuxCommand, completeLinuxInput } from './src/labs-workbench/engines/linuxEngine';
  export { LINUX_COMPOSE_86_SCENARIO, FIXED_COMPOSE } from './src/labs-workbench/engines/linuxCompose86Scenario';
  export { COMPOSE_FILE, READY_URL } from './src/labs-workbench/engines/linuxCompose86';
`, resolveDir: process.cwd(), loader:'ts' }, bundle:true, platform:'node', format:'esm', write:false });
const { executeLinuxCommand, completeLinuxInput, LINUX_COMPOSE_86_SCENARIO: lab, FIXED_COMPOSE, COMPOSE_FILE, READY_URL } =
  await import('data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].contents).toString('base64'));

let state = lab.initialState();
const run = cmd => {
  const {nextState, result} = executeLinuxCommand(state,cmd);
  state = nextState;
  return result;
};
const goals = () => lab.goals.map(goal => goal.check(state));
const setFile = (filename, text) => assert.equal(run(`printf '${text.replace(/\n/g,'\\n')}' > ${filename}`).exitCode,0);
const out = cmd => run(cmd).stdout.join('\n');
const expectFail = cmd => assert.notEqual(run(cmd).exitCode,0,cmd);
const probe = () => out('curl -i ' + READY_URL);

assert.deepEqual(goals(),[false,false,false,false]);
assert.equal(completeLinuxInput(state,'dock').line,'docker ');
assert.match(out('docker compose ps'),/Restarting/);
assert.match(out('docker compose logs web'),/ECONNREFUSED 127\.0\.0\.1:6379/);
assert.match(out('cat docker-compose.yml'),/localhost/);
assert.deepEqual(goals(),[true,false,false,false]);
assert.match(probe(),/503 Service Unavailable/);
expectFail('./ci-check.sh');

setFile('docker-compose.yml', 'services: [');
expectFail('docker compose config');
expectFail('docker compose up -d');
assert.match(probe(),/503 Service Unavailable/);

setFile('docker-compose.yml', FIXED_COMPOSE.replace('REDIS_HOST: redis', 'REDIS_HOST: localhost'));
assert.equal(run('docker compose config').exitCode,0);
assert.equal(run('docker compose up -d').exitCode,0);
assert.match(probe(),/"redis":"down"/);
assert.deepEqual(goals(),[true,false,false,false]);

setFile('docker-compose.yml', FIXED_COMPOSE.replace('    depends_on: [redis]\n', ''));
assert.equal(run('docker compose config').exitCode,0);
assert.deepEqual(goals(),[true,false,false,false]);

setFile('docker-compose.yml', FIXED_COMPOSE);
assert.equal(run('docker compose config').exitCode,0);
assert.match(probe(),/503 Service Unavailable/, 'disk edit without up must not affect live readiness');
assert.deepEqual(goals(),[true,true,false,false]);
assert.equal(run('docker compose up -d').exitCode,0);
assert.match(out('docker compose ps'),/web +web +Up/);
assert.match(probe(),/200 OK/);
assert.match(probe(),/"redis":"connected"/);
assert.deepEqual(goals(),[true,true,true,false]);
expectFail('./ci-check.sh'); // Even with a healthy stack, a skipped smoke test is not green.
setFile('ci-check.sh','#!/bin/sh\nset -e\nexit 0\ncurl -fsS ' + READY_URL + ' >/dev/null\n');
expectFail('./ci-check.sh');
setFile('ci-check.sh','#!/bin/sh\nset -e\ncurl -fsS ' + READY_URL + ' >/dev/null\necho PASS\n');
assert.match(out('./ci-check.sh'),/^PASS/);
assert.deepEqual(goals(),[true,true,true,true]);
// Receipt is bound to the validated revision and smoke script.
setFile('ci-check.sh','#!/bin/sh\necho PASS\n');
assert.deepEqual(goals(),[true,true,true,false]);
setFile('docker-compose.yml',FIXED_COMPOSE.replace('8080:8080','8081:8080'));
assert.match(probe(),/200 OK/);
assert.deepEqual(goals(),[true,false,false,false]);
assert.equal(run('docker compose up -d').exitCode,0);
expectFail('curl -i ' + READY_URL);
assert(state.vfs[COMPOSE_FILE]);

state = lab.initialState();
for (const cmd of lab.referenceSolution) assert.equal(run(cmd).exitCode,0,cmd);
assert.deepEqual(goals(),[true,true,true,true]);
console.log('PASS: 8.6 Compose diagnostics, YAML validation, live vs disk, readiness and CI negative traps');
