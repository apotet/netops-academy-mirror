import assert from 'node:assert/strict';
import {build} from 'esbuild';
const bundle=await build({stdin:{contents:"export * from './src/labs-workbench/engines/linuxSandbox';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false});
const {createLinuxSandbox,executeLinuxSandboxCommand,buildLinuxSandboxTopology,LINUX_SANDBOX_NODES}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const clean=createLinuxSandbox();
let s=structuredClone(clean);
const [c,g,a,d]=LINUX_SANDBOX_NODES;
const run=(node,cmd)=>{
  const {nextState,result}=executeLinuxSandboxCommand(s,node,cmd);
  s=nextState;
  return result;
};
const expectOk=(node,cmd,regex)=>{
  const r=run(node,cmd);
  assert.equal(r.exitCode,0,cmd+': '+r.stderr.join('\n'));
  if(regex)assert.match(r.stdout.join('\n'),regex);
  return r;
};
const expectFail=(node,cmd,regex)=>{
  const r=run(node,cmd);
  assert.notEqual(r.exitCode,0,cmd+' must fail: '+r.stdout.join('\n'));
  if(regex)assert.match(r.stderr.join('\n'),regex);
};
const ping='ping -c 1 10.20.20.20';
const app='curl -i http://app.lab:8080/health';
const db='nc -vz db.lab 5432';
const ready='curl -i http://app.lab:8080/ready';
expectOk(c,'dig +short app.lab',/^10\.20\.20\.20$/);
expectOk(c,ping,/1 received/);
expectOk(c,app,/200 OK/);
expectOk(c,db,/succeeded/);
expectOk(c,ready,/"db":"connected"/);
expectFail(c,'curl -i http://db.lab:5432',/HTTP/);
const topology=buildLinuxSandboxTopology(s);
assert.equal(Object.keys(s.nodes).length,4);
assert.deepEqual(Object.keys(topology.devices).sort(),[...LINUX_SANDBOX_NODES,'server-lan'].sort());
const ports=topology.links.flatMap(x=>[x.a+'/'+x.aIf,x.b+'/'+x.bIf]);
assert.equal(new Set(ports).size,ports.length,'diagram ports have one physical cable each');

expectOk(a,'sudo ip link set eth0 down');
assert.equal(buildLinuxSandboxTopology(s).links.find(x=>x.b===a).up,false);
expectFail(c,ping,/недоступен/);
expectFail(c,app,/недоступен/);
expectOk(a,'sudo ip link set eth0 up');
expectOk(c,ping,/1 received/);
expectOk(c,app,/200 OK/);

expectOk(a,'sudo ip addr replace 10.20.20.33/24 dev eth0');
expectFail(c,ping);
expectOk(c,'ping -c 1 10.20.20.33',/1 received/);
expectFail(c,app);
expectOk(a,'sudo ip addr replace 10.20.20.20/24 dev eth0');
expectOk(c,ping,/1 received/);

expectOk(a,'sudo ip route del default');
expectFail(c,ping,/Обратный путь/);
expectFail(c,app,/Обратный путь/);
expectOk(a,'sudo ip route add default via 10.20.20.1 dev eth0');
expectOk(c,'ip route get 10.20.20.20',/via 10\.20\.10\.1/);
expectOk(c,app,/200 OK/);

expectOk(g,'sudo sysctl -w net.ipv4.ip_forward=0');
expectFail(c,ping,/Маршрутизация отключена/);
expectOk(a,'ping -c 1 10.20.20.30',/1 received/); // Same LAN needs no router.
expectOk(g,'sudo sysctl -p');
expectOk(c,ping,/1 received/);
expectOk(g,'sudo iptables -P FORWARD DROP');
expectFail(c,ping,/FORWARD DROP/);
expectOk(g,'sudo iptables -A FORWARD -s 10.20.10.0/24 -d 10.20.20.0/24 -j ACCEPT');
expectFail(c,ping,/Обратный путь/);
expectOk(g,'sudo iptables -A FORWARD -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT');
expectOk(c,app,/200 OK/);
expectOk(g,'sudo iptables -P FORWARD ACCEPT');
expectOk(g,'sudo iptables -F FORWARD');

expectOk(a,'sudo ufw --force enable');
expectFail(c,app,/фаервол/);
expectOk(c,ping,/1 received/); // UFW default before rules allow lab ICMP.
expectOk(a,'sudo ufw allow from 10.20.10.0/24 to any port 8080 proto tcp');
expectOk(c,app,/200 OK/);
expectOk(a,'sudo ufw disable');

expectOk(a,'sudo systemctl stop nginx');
expectOk(a,'ss -lntp',/^Netid[^\n]*$/);
expectFail(c,app,/Connection refused/);
expectOk(a,'sudo systemctl start nginx');
expectOk(a,'ss -lntp',/0\.0\.0\.0:8080/);
expectOk(c,app,/200 OK/);
expectOk(a,"sudo sed -i 's/0.0.0.0:8080/127.0.0.1:8081/' /etc/nginx/conf.d/sandbox.conf");
expectOk(c,app,/200 OK/); // Disk edit alone does not affect loaded listener.
expectOk(a,'sudo systemctl reload nginx');
expectOk(a,'ss -lntp',/127\.0\.0\.1:8081/);
expectFail(c,app,/Connection refused/);
expectOk(a,'curl -i http://127.0.0.1:8081/health',/200 OK/);
expectOk(a,"sudo sed -i 's/127.0.0.1:8081/0.0.0.0:8080/' /etc/nginx/conf.d/sandbox.conf");
expectOk(a,'sudo systemctl reload nginx');
expectOk(c,app,/200 OK/);

expectOk(d,'sudo systemctl stop postgresql');
expectOk(c,app,/200 OK/);
expectOk(c,ready,/503 Service Unavailable/);
expectFail(c,db,/Connection refused/);
expectOk(d,'sudo systemctl start postgresql');
expectOk(c,db,/succeeded/);
expectOk(c,ready,/"db":"connected"/);

expectOk(g,"sudo sed -i 's/10.20.20.20 app.lab/10.20.20.30 app.lab/' /etc/dnsmasq.hosts");
expectOk(c,app,/200 OK/);
expectOk(g,'sudo systemctl reload dnsmasq');
expectOk(c,'dig +short app.lab',/^10\.20\.20\.30$/);
expectFail(c,app,/Connection refused/);
expectOk(g,'sudo systemctl stop dnsmasq');
expectFail(c,app,/Could not resolve/);
expectOk(c,'curl -i http://10.20.20.20:8080/health',/200 OK/);

expectOk(d,'touch /tmp/sandbox-proof');
assert.ok(s.nodes[d].vfs['/tmp/sandbox-proof']);
assert.ok(!s.nodes[c].vfs['/tmp/sandbox-proof']);
assert.deepEqual(createLinuxSandbox(),clean);
s=createLinuxSandbox();
expectOk(c,app,/200 OK/);
expectOk(c,db,/succeeded/);
console.log('PASS Sandbox: four nodes; link/IP/routes, reverse path, forwarding/firewall, services/ports, DNS, and reset');
