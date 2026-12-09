import assert from 'node:assert/strict';
import { build } from 'esbuild';

const { outputFiles } = await build({
  stdin: {
    contents: `
      export { executeLinuxCommand, completeLinuxInput, resolveLinuxScenarioByParam, buildLinuxSnapshot } from './src/labs-workbench/engines/linuxEngine';
      export { measureJsonStateBudget } from './src/labs-workbench/core/labCoreContract';
    `,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const { executeLinuxCommand, completeLinuxInput, resolveLinuxScenarioByParam, buildLinuxSnapshot, measureJsonStateBudget } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
const lab = resolveLinuxScenarioByParam('8.3');
assert.equal(lab.id, 'linux-git-conflict');
const temporary = '/home/netops/net-configs/debug.tmp';
let state = lab.initialState();
const run = (cmd) => {
  const { nextState, result } = executeLinuxCommand(state, cmd);
  state = nextState;
  return result;
};
const good = (cmd) => {
  const res = run(cmd);
  assert.equal(res.exitCode, 0, cmd + ': ' + res.stderr.join('; '));
  return res.stdout.join('\n');
};
const bad = (cmd, msg) => {
  const res = run(cmd);
  assert.notEqual(res.exitCode, 0, cmd);
  assert.match(res.stderr.join('\n'), msg);
};
const goals = () => lab.goals.map((goal) => goal.check(state));
const edit = (vlans) => good(`printf 'vlans:\\n${vlans.map(v => '  - ' + v + '\\n').join('')}' > vlan-policy.yml`);

assert.deepEqual(goals(), [false, false, false, false]);
assert.deepEqual(completeLinuxInput(state, 'gi'), { line: 'git ', options: ['git'] });
assert.match(good('?'), /Git: status/);
assert.match(good('git status'), /unmerged paths/);
assert.match(good('git log --oneline'), /Add VLAN 20/);
assert.match(good('git log --oneline --all'), /Add VLAN 30/);
assert.match(good('git diff'), /\+<<<<<<< HEAD/);
assert.match(good('cat vlan-policy.yml'), />>>>>>> hotfix\/vlan-30/);
assert.deepEqual(goals(), [true, false, false, false]);
bad('git checkout hotfix/vlan-30', /while merging/);
bad('git commit -m "Not staged"', /unmerged files/);

// Trap 1: standard Git stages the file; the lab policy blocks committing markers.
assert.match(run('git add vlan-policy.yml').stderr.join('\n'), /маркеры/);
bad('git commit -m "Still conflicted"', /маркеры/);
assert.deepEqual(goals(), [true, false, false, false]);

// Trap 3: updating worktree alone does not update the index snapshot; only one VLAN is insufficient.
edit([20]);
good('git add vlan-policy.yml');
bad('git commit -m "Missing a VLAN"', /20 и 30/);
assert.deepEqual(goals(), [true, false, false, false]);
edit([30, 20]);
assert.match(good('git diff'), /\+  - 30/);
assert.doesNotMatch(good('git diff --cached'), /\+  - 30/);
bad('git commit -m "Stale index"', /20 и 30/);
assert.deepEqual(goals(), [true, true, false, false]);

// Trap 2: broad staging is visible. Unstage the temporary file without deleting it.
assert.match(run('git add .').stderr.join('\n'), /debug\.tmp попал в индекс/);
assert.match(good('git status'), /debug\.tmp добавлен в индекс/);
bad('git commit -m "Accidental debug file"', /debug\.tmp/);
assert.deepEqual(goals(), [true, true, false, false]);
good('git restore --staged debug.tmp');
assert(state.vfs[temporary]);
assert.match(good('git diff --staged'), /\/vlan-policy\.yml/);
assert.doesNotMatch(good('git diff --staged'), /debug\.tmp/);
assert.match(good('git commit -m "Merge VLAN policy"'), /^\[main b700001\]/);
assert.deepEqual(state.gitLab.commits.b700001.parents, ['d204bc1', 'e930cdf']);
assert.equal(state.gitLab.commits.b700001.files['debug.tmp'], undefined);
assert.deepEqual(goals(), [true, true, true, false]);
assert.match(good('git status'), /untracked files present/);
assert.match(good('git log --oneline'), /^b700001 Merge VLAN policy/);
assert.deepEqual(goals(), [true, true, true, true]);

// Branches look at different snapshots and cannot silently overwrite tracked edits.
assert.match(good('git branch'), /\* main/);
good('git branch audit/restore');
assert.equal(state.gitLab.branches['audit/restore'], 'b700001');
good('git switch hotfix/vlan-30');
assert.match(good('cat vlan-policy.yml'), /- 30/);
assert.doesNotMatch(good('cat vlan-policy.yml'), /- 20/);
assert(!goals()[3]);
good('git checkout main');
assert.match(good('cat vlan-policy.yml'), /- 30\n  - 20/);
edit([20]);
bad('git switch hotfix/vlan-30', /local changes/);
assert(!goals()[3]);
edit([30, 20]);
good('rm debug.tmp');
assert.match(good('git status'), /working tree clean/);
assert.deepEqual(goals(), [true, true, true, true]);
assert(measureJsonStateBudget(buildLinuxSnapshot(lab, state, 'g', 0).state).withinCoreLimit);

state = lab.initialState();
for (const line of lab.referenceSolution) good(line);
assert.deepEqual(goals(), [true, true, true, true]);
good('cd /home/netops');
bad('git status', /not a git repository/);

console.log('PASS: 8.3 Git conflict, staged snapshots, temp recovery, merge parents, live status/log, branch snapshots');
