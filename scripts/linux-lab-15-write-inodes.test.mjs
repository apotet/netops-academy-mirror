import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: "export { completeLinuxInput, executeLinuxCommand, resolveLinuxScenarioByParam } from './src/labs-workbench/engines/linuxEngine.ts';",
    resolveDir: process.cwd(), loader: 'ts',
  },
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const { completeLinuxInput, executeLinuxCommand, resolveLinuxScenarioByParam } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

const lab = resolveLinuxScenarioByParam('1.5');
const MOUNT = '/var/lib/reports';
const OUTBOX = MOUNT + '/outbox';
const RETRY = MOUNT + '/retry';
const TARGET = OUTBOX + '/report.txt';
const KEEP = OUTBOX + '/README.txt';
const WRITE = "echo 'report-ok' > " + TARGET;
const diagnostics = ['ls -ld ' + OUTBOX, 'df -h ' + OUTBOX, 'df -i ' + OUTBOX, 'findmnt -T ' + OUTBOX];

assert.equal(lab.id, 'linux-file-write-inodes');
assert.equal(lab.reviewRequiresAllGoals, true);
assert.deepEqual(lab.suggestedCommands, []);
let state = lab.initialState();
const reset = () => { state = lab.initialState(); };
const goals = () => lab.goals.map((g) => g.check(state));
function run(command, code = 0) {
  const { nextState, result } = executeLinuxCommand(state, command);
  assert.equal(result.exitCode, code, command + ': ' + result.stderr.join('; '));
  state = nextState;
  return result;
}

assert.deepEqual(goals(), [false, false, false, false]);
assert.equal(completeLinuxInput(state, 'findm').line, 'findmnt ');
assert.match(run('help').stdout.join('\n'), /df -i.*findmnt/);
assert.match(run(WRITE, 1).stderr.join('\n'), /No space left on device/);
assert.equal(state.vfs[TARGET], undefined);
assert.deepEqual(goals(), [true, false, false, false]);
assert.match(run('ls -dl ' + OUTBOX).stdout[0], /^drwxr-x---.*netops/);
assert.match(run('df -h ' + OUTBOX).stdout[1], /\/dev\/vdb1\s+12\.0G\s+3\.0G\s+9\.0G\s+\d+%/);
assert.match(run('df -i ' + OUTBOX).stdout[1], /\/dev\/vdb1\s+4096\s+4096\s+0\s+100%/);
assert.match(run('findmnt -T ' + OUTBOX).stdout[1], /\/var\/lib\/reports\s+\/dev\/vdb1\s+ext4\s+rw,/);
assert.deepEqual(goals(), [true, true, false, false]);
assert.match(run('mount').stdout.join('\n'), /\/dev\/vdb1 on \/var\/lib\/reports type ext4 \(rw,relatime\)/);
run('ls -l ' + RETRY);
run('rm ' + RETRY + '/retry-001.tmp');
assert.match(run('df -i ' + OUTBOX).stdout[1], /\/dev\/vdb1\s+4096\s+4095\s+1\s+/);
assert.deepEqual(goals(), [true, true, true, false]);
run(WRITE);
assert.equal(state.vfs[TARGET].content, 'report-ok');
assert.deepEqual(goals(), [true, true, true, false]);
assert.deepEqual(run('cat ' + TARGET).stdout, ['report-ok']);
assert.deepEqual(goals(), [true, true, true, true]);
run('rm ' + TARGET);
assert.deepEqual(goals(), [true, true, true, false], 'deleting the proof removes credit');

reset();
run('mkdir ' + OUTBOX + '/not-report', 1);
assert.equal(state.vfs[OUTBOX + '/not-report'], undefined);
assert.deepEqual(goals(), [false, false, false, false], 'failure on another file is not incident reproduction');
run('echo keep-occupancy > ' + KEEP);
assert.equal(state.vfs[KEEP].content, 'keep-occupancy', 'overwriting an existing file does not use a new inode');
assert.match(run('df -i ' + RETRY).stdout[1], /4096\s+4096\s+0/);

reset();
run(WRITE, 1);
run('ls -ld ' + OUTBOX);
run('df -h /tmp');
run('df -i /tmp');
run('findmnt -T /tmp');
run('echo report-ok > /tmp/report.txt');
run('cat /tmp/report.txt');
assert.equal(state.vfs['/tmp/report.txt'].content, 'report-ok');
assert.deepEqual(goals(), [true, false, false, false], 'wrong partition and write are not credited');

reset();
run(WRITE, 1);
diagnostics.forEach((command) => run(command));
run('chmod 777 ' + OUTBOX);
run(WRITE, 1);
run('rm ' + RETRY + '/retry-001.tmp');
run(WRITE);
run('cat ' + TARGET);
assert.deepEqual(goals(), [true, true, false, false], 'chmod 777 leaves an unsafe directory even if write succeeds');

reset();
run(WRITE, 1);
diagnostics.forEach((command) => run(command));
run('rm ' + KEEP);
run(WRITE);
run('cat ' + TARGET);
assert.deepEqual(goals(), [true, true, false, false], 'deleting needed data is not safe cleanup');

reset();
run(WRITE, 1);
run('rm ' + RETRY + '/retry-001.tmp');
diagnostics.forEach((command) => run(command));
run(WRITE);
run('cat ' + TARGET);
assert.deepEqual(goals(), [true, false, true, false], 'df -i after cleanup is not evidence of initial exhaustion');

reset();
for (const [i, command] of lab.referenceSolution.entries()) run(command, i === 0 ? 1 : 0);
assert.deepEqual(goals(), [true, true, true, true]);
console.log('PASS: Linux Lab 1.5 — ENOSPC, filesystem diagnostics, protected cleanup, actual verified write and negative traps');
