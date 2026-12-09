import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: `
      export { executeLinuxCommand, resolveLinuxScenarioByParam } from './src/labs-workbench/engines/linuxEngine';
      export { SAFE_CONFIG_PATH, SAFE_CONFIG_BACKUP_PATH, SAFE_CONFIG_ORIGINAL, SAFE_CONFIG_REPAIRED } from './src/labs-workbench/engines/linuxConfigSafeEdit';
    `,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
});
const { executeLinuxCommand, resolveLinuxScenarioByParam, SAFE_CONFIG_PATH, SAFE_CONFIG_BACKUP_PATH, SAFE_CONFIG_ORIGINAL, SAFE_CONFIG_REPAIRED } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const lab = resolveLinuxScenarioByParam('0.6');
assert.equal(lab.id, 'linux-config-safe-edit');
assert.equal(lab.reviewRequiresAllGoals, true);
assert.deepEqual(lab.suggestedCommands, []);

let state;
const reset = () => { state = lab.initialState(); };
const run = (command) => {
  const { nextState, result } = executeLinuxCommand(state, command);
  state = nextState;
  return result;
};
const goals = () => lab.goals.map((goal) => goal.check(state));
const diagnose = 'config-check';
const backUp = 'cp app.conf app.conf.bak';
const repair = "sed -i 's/^LISTEN_PORT=.*/LISTEN_PORT=8080/' app.conf";
const compare = 'diff -u app.conf.bak app.conf';
const restore = 'cp app.conf.bak app.conf';

reset();
assert.deepEqual(goals(), [false, false, false, false]);
assert.match(run('man config-check').stdout.join('\n'), /LISTEN_PORT/);
assert.match(run(diagnose).stderr.join('\n'), /LISTEN_PORT.*not-set/);
assert.deepEqual(goals(), [true, false, false, false]);
assert.equal(run(backUp).exitCode, 0);
assert.equal(state.vfs[SAFE_CONFIG_BACKUP_PATH].content, SAFE_CONFIG_ORIGINAL);
assert.equal(run(compare).exitCode, 0);
assert.deepEqual(goals(), [true, true, false, false], 'an empty diff is not proof');
assert.equal(run(repair).exitCode, 0);
assert.equal(state.vfs[SAFE_CONFIG_PATH].content, SAFE_CONFIG_REPAIRED);
assert.equal(run(diagnose).exitCode, 0);
run("echo '--- app.conf.bak +++ app.conf -LISTEN_PORT=not-set +LISTEN_PORT=8080'");
assert.deepEqual(goals(), [true, true, false, false], 'displaying diff-like text is not proof');
assert.equal(run('diff -u app.conf missing.conf').exitCode, 2);
assert.deepEqual(goals(), [true, true, false, false]);
const delta = run(compare);
assert.equal(delta.exitCode, 1);
assert.match(delta.stdout.join('\n'), /-LISTEN_PORT=not-set\n\+LISTEN_PORT=8080/);
assert.deepEqual(goals(), [true, true, true, false]);
run("sed -i 's/^LISTEN_PORT=.*/LISTEN_PORT=not-set/' app.conf");
assert.equal(run(diagnose).exitCode, 1);
assert.deepEqual(goals(), [true, true, false, false], 'editing the value back is not restoration from backup');
run(repair);
run(compare);
run(restore);
assert.equal(state.vfs[SAFE_CONFIG_PATH].content, SAFE_CONFIG_ORIGINAL);
assert.deepEqual(goals(), [true, true, true, false], 'rollback must be verified with diagnosis');
assert.match(run(diagnose).stderr.join('\n'), /LISTEN_PORT.*not-set/);
assert.deepEqual(goals(), [true, true, true, true]);
run(repair);
assert.deepEqual(goals(), [true, true, true, false], 'subsequent edits revoke successful rollback');

reset();
run('config-check --help'); run(diagnose);
assert.equal(run(repair).exitCode, 0);
assert.equal(run(backUp).exitCode, 0);
assert.deepEqual(goals(), [true, false, false, false], 'late backup cannot score');
run("sed -i 's/^LISTEN_PORT=.*/LISTEN_PORT=not-set/' app.conf");
assert.equal(run(backUp).exitCode, 0);
assert.deepEqual(goals(), [true, false, false, false], 'reconstructing original bytes cannot backdate proof');
assert.match(lab.goals[1].failHint(state), /раньше/);

reset();
run('help config-check'); run(diagnose);
assert.equal(run('cp "./app.conf" /home/student/app.conf.bak').exitCode, 0);
run(repair);
assert.equal(run("sed -i 's/^LOG_LEVEL=.*/LOG_LEVEL=debug/' app.conf").exitCode, 0);
assert.equal(run(compare).exitCode, 1);
assert.deepEqual(goals(), [true, true, false, false], 'unintended edits also prevent comparison credit');
run("sed -i 's/^LOG_LEVEL=.*/LOG_LEVEL=info/' app.conf");
assert.equal(run('diff --unified -- /home/student/app.conf ~/app.conf.bak').exitCode, 1);
assert.deepEqual(goals(), [true, true, true, false]);
run('rm app.conf.bak');
assert.deepEqual(goals(), [true, false, false, false], 'removing the real backup revokes backup evidence');

reset();
assert.equal(run('diff --help').exitCode, 0);
assert.equal(run(diagnose).exitCode, 1);
assert.deepEqual(goals(), [true, false, false, false]);
assert.equal(run(backUp).exitCode, 0);
assert.equal(run('chmod 000 app.conf.bak').exitCode, 0);
assert.equal(run(repair).exitCode, 0);
assert.match(run(compare).stderr.join('\n'), /Permission denied/);
assert.deepEqual(goals(), [true, true, false, false]);

reset();
for (const command of lab.referenceSolution) {
  const result = run(command);
  assert.ok(result.exitCode === 0 || result.exitCode === 1 && /^(config-check|diff)(\s|$)/.test(command), command);
}
assert.deepEqual(goals(), [true, true, true, true]);
console.log('PASS: 0.6 help, actual before-edit backup, nonempty diff, and verified rollback; false proofs rejected');
