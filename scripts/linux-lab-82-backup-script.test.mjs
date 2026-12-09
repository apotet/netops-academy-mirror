import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: `
      export { executeLinuxCommand, completeLinuxInput, resolveLinuxScenarioByParam } from './src/labs-workbench/engines/linuxEngine';
      export { BACKUP_SCRIPT_PATH, BACKUP_TARGET_PATH } from './src/labs-workbench/engines/linuxBackupScript';
    `,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
});
const { executeLinuxCommand, completeLinuxInput, resolveLinuxScenarioByParam, BACKUP_SCRIPT_PATH, BACKUP_TARGET_PATH } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const lab = resolveLinuxScenarioByParam('8.2');
assert.equal(lab.id, 'linux-backup-script-repair');

let state;
const reset = () => { state = lab.initialState(); };
const run = (command) => {
  const { nextState, result } = executeLinuxCommand(state, command);
  state = nextState;
  return result;
};
const goals = () => lab.goals.map((goal) => goal.check(state));
const script = './scripts/backup_check.sh';
const write = (lines) => {
  lines.forEach((line, i) => assert.equal(run(`echo '${line}' ${i ? '>>' : '>'} ${script}`).exitCode, 0, line));
};
const repaired = [
  '#!/bin/bash',
  'set -euo pipefail',
  'TARGET_DIR="/var/backups/app"',
  'BACKUP_FILE="$TARGET_DIR/daily dump.tar.gz"',
  'if [ -f "$BACKUP_FILE" ]; then',
  '  echo "Backup found: $BACKUP_FILE"',
  'else',
  '  echo "Backup missing: $BACKUP_FILE"',
  '  exit 1',
  'fi',
];
const inspectAndReproduce = () => {
  assert.match(run(`cat ${script}`).stdout.join('\n'), /TARGET_DIR = /);
  assert.match(run(`bash ${script}`).stderr.join('\n'), /command not found/);
  assert.deepEqual(goals(), [true, false, false, false]);
};

reset();
assert.equal(state.vfs[BACKUP_SCRIPT_PATH].mode, '0644');
assert.deepEqual(goals(), [false, false, false, false]);
assert.deepEqual(completeLinuxInput(state, 'bas'), { line: 'bash ', options: ['bash'] });
assert.match(run('help').stdout.join('\n'), /echo \$\?/);
assert.equal(run(script).exitCode, 126);
assert.deepEqual(run('echo $?').stdout, ['126']);
assert.deepEqual(goals(), [false, false, false, false]);
inspectAndReproduce();

write(repaired);
assert.deepEqual(goals(), [true, true, false, false]);
assert.equal(run(`bash ${BACKUP_SCRIPT_PATH}`).exitCode, 0);
assert.deepEqual(run('echo $?').stdout, ['0']);
assert.deepEqual(goals(), [true, true, false, false]);
assert.equal(run(script).exitCode, 126);
assert.match(run(script).stderr.join('\n'), /Permission denied/);
assert.equal(run(`chmod +x ${script}`).exitCode, 0);
assert.deepEqual(goals(), [true, true, true, false]);
assert.deepEqual(run(script).stdout, [`Backup found: ${BACKUP_TARGET_PATH}`]);
assert.deepEqual(goals(), [true, true, true, false]);
assert.deepEqual(run("echo '$?'").stdout, ['$?']);
assert.deepEqual(run('echo $?').stdout, ['0']);
assert.deepEqual(goals(), [true, true, true, false], 'echo must observe the direct run, not an intervening command');
assert.equal(run(script).exitCode, 0);
assert.deepEqual(run('echo "$?"').stdout, ['0']);
assert.deepEqual(goals(), [true, true, true, true]);
delete state.vfs[BACKUP_TARGET_PATH];
assert.equal(run(script).exitCode, 1);
assert.deepEqual(run('echo $?').stdout, ['1']);
assert.deepEqual(goals(), [true, true, true, false]);

for (const [description, lines, error] of [
  ['spaced assignment', repaired.map((s, i) => i === 2 ? s.replace('=', ' = ') : s), /command not found/],
  ['unquoted expansion', repaired.map((s, i) => i === 4 ? s.replaceAll('"', '') : s), /too many arguments/],
  ['false success', repaired.map((s, i) => i === 8 ? '  exit 0' : s), null],
  ['dummy exit 0', ['#!/bin/bash', 'set -e', 'exit 0'], null],
  ['different target', repaired.map((s) => s.replace('daily dump.tar.gz', 'undeclared.tar.gz')), null],
]) {
  reset();
  inspectAndReproduce();
  write(lines);
  run(`chmod +x ${script}`);
  const result = run(script);
  if (error) assert.match(result.stderr.join('\n'), error, description);
  run('echo $?');
  assert.deepEqual(goals(), [true, false, true, false], description);
}

// A different, valid Bash style is accepted; no text/template scoring.
reset();
inspectAndReproduce();
const compact = [
  '#!/bin/bash',
  'set -e',
  `BACKUP_FILE="${BACKUP_TARGET_PATH}"`,
  '[ -f "$BACKUP_FILE" ] || exit 1',
  'echo "Backup found: $BACKUP_FILE"',
];
assert.equal(run(`printf '%s\\n' ${compact.map((line) => `'${line}'`).join(' ')} > ${script}`).exitCode, 0);
assert.equal(run(`chmod u+x ${script}`).exitCode, 0);
assert.equal(run(BACKUP_SCRIPT_PATH).exitCode, 0);
assert.deepEqual(run('echo $?').stdout, ['0']);
assert.deepEqual(goals(), [true, true, true, true]);
run(`chmod u-x ${script}`);
assert.deepEqual(goals(), [true, true, false, false]);
console.log('PASS: 8.2 manual repair, current status, permissions, missing backup, and rejected shortcuts');
