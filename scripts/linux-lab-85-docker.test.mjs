import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: "export { completeLinuxInput, executeLinuxCommand } from './src/labs-workbench/engines/linuxEngine.ts'; export { LINUX_DOCKER85_SCENARIO as lab } from './src/labs-workbench/engines/linuxDocker85Scenario.ts';",
    resolveDir: process.cwd(), loader: 'ts',
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const { completeLinuxInput, executeLinuxCommand, lab } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const [psAll, logs, remove, repair, ps, health] = lab.referenceSolution;
let state = lab.initialState();
const goals = () => lab.goals.map(g => g.check(state));
function run(cmd, code=0) {
  const {nextState,result}=executeLinuxCommand(state,cmd);
  state=nextState;
  assert.equal(result.exitCode,code,cmd+': '+result.stderr.join(' '));
  return [...result.stdout,...result.stderr].join('\n');
}
assert.equal(completeLinuxInput(state, 'dock').line, 'docker ');
assert.match(run('?'), /Docker:/);
assert.match(run(health,7), /Connection refused/);
assert.match(run(psAll), /Exited \(1\)/);
assert.match(run(logs), /FATAL: missing required env APP_MODE=prod/);
assert.match(run('docker inspect api-svc'), /8081/);
assert.deepEqual(goals(),[true,false,false,false]);
assert.match(run(repair,125), /Conflict.*already in use/);
run(remove);
assert.match(run('docker volume ls'), /api-data/);
assert.deepEqual(goals(),[true,true,false,false]);
run(repair.replace(' -e APP_MODE=prod',''));
assert.match(run(psAll), /Exited \(1\)/);
run(health,7);
assert.deepEqual(goals(),[true,true,false,false]);
run(remove);
run(repair.replace(' -v api-data:/data',''));
assert.match(run(health), /"storage":"ephemeral"/);
run(ps);
assert.deepEqual(goals(),[true,true,false,false]);
run('docker rm -f api-svc');
run(repair.replace('8080:8080','8081:8080'));
run(health,7);
run(ps);
assert.deepEqual(goals(),[true,true,false,false]);
run('docker rm -f api-svc');
run(repair.replace('--name api-svc','--name not-api'));
run(ps);
run(health);
assert.deepEqual(goals(),[true,true,false,false]);
run('docker rm -f not-api');
run(repair.replace(' -d',''));
run(ps);
run(health);
assert.deepEqual(goals(),[true,true,false,false]);
run('docker rm -f api-svc');
run(repair);
assert.deepEqual(goals(),[true,true,true,false]);
assert.match(run(ps), /Up\s+0.0.0.0:8080->8080\/tcp/);
assert.deepEqual(goals(),[true,true,true,false]);
assert.match(run(health), /{"status":"ok","mode":"prod","storage":"api-data"}/);
assert.deepEqual(goals(),[true,true,true,true]);
run('docker rm -f api-svc');
run(repair);
assert.deepEqual(goals(),[true,true,true,false]);
console.log('PASS 8.5: Docker diagnosis, conflict, port/env/volume/name/background traps, instance-bound verification');
