import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: "export { completeLinuxInput, executeLinuxCommand, resolveLinuxScenarioByParam } from './src/labs-workbench/engines/linuxEngine.ts';",
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const { completeLinuxInput, executeLinuxCommand, resolveLinuxScenarioByParam } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const lab = resolveLinuxScenarioByParam('8.4');
assert.equal(lab?.id, 'linux-release-delivery');
const [health, scp, rsync, post] = lab.referenceSolution;
let state = lab.initialState();
function run(cmd, status = 0) {
  const { nextState, result } = executeLinuxCommand(state, cmd);
  state = nextState;
  assert.equal(result.exitCode, status, cmd + ': ' + result.stderr.join(', '));
  return [...result.stdout, ...result.stderr].join('\n');
}
const goals = () => lab.goals.map(({ check }) => check(state));
const rsyncNaked = 'rsync -av release/ backup@10.80.0.20:/srv/app/';
const deleteMode = "rsync -av --delete --exclude '*.tmp' ./release/ backup@10.80.0.20:/srv/app/";
assert.deepEqual(goals(), [false, false, false, false]);
assert.equal(completeLinuxInput(state, 'sc').line, 'scp ');
assert.equal(completeLinuxInput(state, 'rs').line, 'rsync ');
assert.match(run('cat DEPLOY.md'), /Bearer netops-prod-2026/);
assert.match(run("curl -s 10.80.0.10:8080/api/health"), /"code":200/);
assert.match(run(health), /HTTP\/1.1 200 OK/);
assert.match(run(post), /409 Conflict/);

assert.match(run('scp -i ~/.ssh/id_ed25519 release/ backup@10.80.0.20:/srv/backups/', 1), /not a regular file/);
assert.match(run(scp.replace('/srv/backups/', '/srv/app/'), 1), /No such file or directory/);
assert.match(run(scp.replace('~/.ssh/id_ed25519', '~/.ssh/nonexistent'), 255), /Permission denied/);
assert.deepEqual(goals(), [true, false, false, false]);
assert.match(run(scp), /app.conf 100%/);

assert.match(run(rsyncNaked.replace('release/', 'release')), /release\/static\/index\.html/);
assert.equal(goals()[2], false);
assert.match(run(rsyncNaked), /cache\.tmp.*остался/);
assert.equal(state.deploy.remoteApp['cache.tmp'], 'local cache — do not publish\n');
assert.match(run(deleteMode), /cache\.tmp.*остался/);
assert.equal(goals()[2], false, 'ordinary --delete protects excluded files');
assert.match(run(post), /409 Conflict/);
const cleanup = deleteMode.replace('--delete', '--delete --delete-excluded');
assert.match(run(cleanup.replace('-av', '-avn')), /DRY RUN[\s\S]*deleting cache\.tmp/);
assert.equal(goals()[2], false, 'dry run must not change destination');
assert.match(run(cleanup), /deleting cache\.tmp/);
assert.equal(goals()[2], true);
assert.ok(!Object.hasOwn(state.deploy.remoteApp, 'cache.tmp'));
assert.ok(!Object.hasOwn(state.deploy.remoteApp, 'release/static/index.html'));
const noAuth = post.replace(" -H 'Authorization: Bearer netops-prod-2026'", '');
assert.match(run(noAuth), /401 Unauthorized/);
assert.match(run(noAuth.replace('-i', '-f'), 22), /401/);
assert.equal(goals()[3], false);
assert.match(run(post.replace(" -H 'Content-Type: application/json'", '')), /415 Unsupported Media Type/);
assert.match(run(post.replace("'{}'", "'not json'")), /400 Bad Request/);
assert.match(run(post), /deployed/);
assert.deepEqual(goals(), [true, true, true, true]);
assert.match(run(rsyncNaked), /cache\.tmp.*остался/);
assert.deepEqual(goals(), [true, true, false, false], 'deploy no longer matches mutated remote tree');
assert.match(run(cleanup), /deleting cache\.tmp/);
assert.deepEqual(goals(), [true, true, true, false], 'after a transfer, deploy must be retried');
assert.match(run(post), /deployed/);
state = JSON.parse(JSON.stringify(state));
assert.deepEqual(goals(), [true, true, true, true], 'persist graded remote state');

state = lab.initialState();
for (const cmd of lab.referenceSolution) run(cmd);
assert.deepEqual(goals(), [true, true, true, true]);
console.log('PASS: 8.4 health, explicit SSH key, safe exclusion, cleanup and authorization traps');
