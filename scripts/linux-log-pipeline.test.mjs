import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: "export { completeLinuxInput, executeLinuxCommand, resolveLinuxScenarioByParam } from './src/labs-workbench/engines/linuxEngine.ts';",
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
});
const { completeLinuxInput, executeLinuxCommand, resolveLinuxScenarioByParam } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const lab = resolveLinuxScenarioByParam('8.1');
assert.equal(lab?.id, 'linux-log-pipelines');
const log = '/var/log/nginx/access.log';
const report = '/home/netops/top_ips.txt';
const top = `cat ${log} | awk '{print $1}' | sort | uniq -c | sort -rn | head -n 5`;
const leader = /^\s*9 198\.51\.100\.77$/;
let state = lab.initialState();
const goals = () => lab.goals.map(({ check }) => check(state));
function run(command, expectedCode = 0) {
  const { nextState, result } = executeLinuxCommand(state, command);
  state = nextState;
  assert.equal(result.exitCode, expectedCode, `${command}: ${result.stderr.join('; ')}`);
  return result;
}

assert.deepEqual(goals(), [false, false, false]);
assert.equal(completeLinuxInput(state, 'aw').line, 'awk ');
assert.match(run('help').stdout.join('\n'), /sort -rn/);
assert.equal(run(`cat ${log}`).stdout.length, 28);
assert.deepEqual(run(`grep -Ec ' (429|502) ' ${log}`).stdout, ['12']);
assert.deepEqual(goals(), [true, false, false]);
assert.deepEqual(run(`cat ${log} | grep -vc ' 200 '`).stdout, ['15']);
assert.deepEqual(run(`cat ${log} | grep -E ' 5[0-9]{2} ' | head -n 1`).stdout.map((line) => line.match(/^\S+/)[0]), ['203.0.113.45']);
assert.deepEqual(run(`cat ${log} | grep -c 'impossible-pattern'`, 1).stdout, ['0']);

const ungrouped = run(`awk '{print $1}' ${log} | uniq -c`).stdout;
assert.equal(ungrouped.length, 28, 'uniq counts neighbors, not all occurrences');
assert.equal(ungrouped.filter((line) => /^\s*1 198\.51\.100\.77$/.test(line)).length, 9);
run(`awk '{print $1}' ${log} | uniq -c | sort -rn > top_ips.txt`);
run('cat top_ips.txt');
assert.deepEqual(goals(), [true, false, false]);
run('echo "9 198.51.100.77" > top_ips.txt');
run('cat top_ips.txt');
assert.deepEqual(goals(), [true, false, false], 'even a guessed correct count is not pipeline evidence');
run(`head -n 2 ${log} | awk '{print $1}' | sort | uniq -c | sort -rn > top_ips.txt`);
run('cat top_ips.txt');
assert.deepEqual(goals(), [true, false, false], 'a truncated raw sample is not the report');
assert.match(run(top).stdout[0], leader);
assert.deepEqual(goals(), [true, true, false]);
run('echo random > top_ips.txt');
run('cat top_ips.txt');
assert.deepEqual(goals(), [true, true, false]);
assert.deepEqual(run(`${top} > ~/top_ips.txt`).stdout, []);
assert.match(state.vfs[report].content.split('\n')[0], leader);
assert.deepEqual(goals(), [true, true, false], 'must read back the completed report');
assert.match(run('head -n 1 top_ips.txt').stdout[0], leader);
assert.deepEqual(goals(), [true, true, true]);
run('echo garbage >> top_ips.txt');
assert.deepEqual(goals(), [true, true, false], 'a modified report loses credit');
run(`${top} >> top_ips.txt`);
run('cat top_ips.txt');
assert.deepEqual(goals(), [true, true, false], 'appending a good line to a bad report is not enough');
assert.match(run(`${top} > /var/log/nginx/access.log`, 1).stderr[0], /Permission denied/);

state = lab.initialState();
run(`grep -E ' (429|502) ' ${log} | cut -d' ' -f1 | sort | uniq -c | sort -r -n | head -n 1 >> suspect_ip.txt`);
assert.deepEqual(goals(), [true, true, false]);
assert.match(run('cat ~/suspect_ip.txt').stdout[0], /^\s*6 198\.51\.100\.77$/);
assert.deepEqual(goals(), [true, true, true]);

state = lab.initialState();
for (const line of lab.referenceSolution) run(line);
assert.deepEqual(goals(), [true, true, true]);
console.log('PASS: Linux Lab 8.1 manual commands, VFS pipeline, both reports and negative traps');
