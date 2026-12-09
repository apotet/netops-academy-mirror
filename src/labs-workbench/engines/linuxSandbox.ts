import type { DeviceState, NetworkState } from '../../cli-lab/engine/types';
import { executeLinuxCommand, getInterfaceIpv4List, type LinuxExecResult, type LinuxHostState, type LinuxInterface, type LinuxIptablesFilterRule, type LinuxRoute, type LinuxService, type VfsNode } from './linuxEngine';

export const LINUX_SANDBOX_NODES = ['client-01','gw-01','app-01','db-01'] as const;
export type LinuxSandboxNodeId = typeof LINUX_SANDBOX_NODES[number];
type Addr = { address: string; prefix: number };
type Runtime = { appBind: string; dbBind: string; dnsZone: string; dbTarget: string; dbPort: number };
export interface LinuxSandboxState { nodes: Record<LinuxSandboxNodeId, LinuxHostState>; runtime: Runtime }
const APP_CONF = '/etc/nginx/conf.d/sandbox.conf';
const DB_CONF = '/etc/postgresql/sandbox.conf';
const DNS_ZONE = '/etc/dnsmasq.hosts';
const SERVICES = { app:'nginx', db:'postgresql', dns:'dnsmasq' } as const;
const configNames: Record<string,string> = { nginx:APP_CONF, postgresql:DB_CONF, dnsmasq:DNS_ZONE };
const initialApp = 'listen=0.0.0.0:8080\ndb_host=db.lab\ndb_port=5432\n';
const initialDb = 'listen=0.0.0.0:5432\n';
const initialDns = '10.20.20.20 app.lab\n10.20.20.30 db.lab\n';
const mask = (pref:number) => pref === 0 ? 0 : (0xffffffff << (32-pref)) >>> 0;
const dotted = (value:number) => [24,16,8,0].map(n=>(value>>>n)&255).join('.');
function addrInt(s:string):number|undefined {
  const parts=s.split('.');
  return parts.length===4 && parts.every(x=>/^\d{1,3}$/.test(x)&&Number(x)<=255)
    ? parts.reduce((n,x)=>(n*256+Number(x))>>>0,0) : undefined;
}
function cidr(s:string):{n:number; p:number}|undefined {
  const [ip, pref, extra]=s.split('/');
  const n=addrInt(ip), p=pref===undefined?32:Number(pref);
  return n!==undefined && extra===undefined && (pref===undefined||/^\d{1,2}$/.test(pref)) && p<=32 ? {n,p}:undefined;
}
function match(s:string, net:string):boolean {
  if(net==='Anywhere'||net==='any'||net==='default') return true;
  const c=cidr(net), n=addrInt(s);
  return !!c && n!==undefined && ((c.n & mask(c.p))===(n & mask(c.p)));
}
const network=(a:Addr)=>dotted(addrInt(a.address)! & mask(a.prefix))+'/'+a.prefix;
const file=(content:string):VfsNode=>({kind:'file',owner:'root',group:'root',mode:'0644',content});
const dir=(owner='root'):VfsNode=>({kind:'dir',owner,group:owner,mode:'0755'});
const nic=(name:string,address:string,mac:string):LinuxInterface=>({name,mac,adminUp:true,carrierUp:true,mtu:1500,ipv4:{address,prefix:name==='lo'?8:24}});
function host(id:LinuxSandboxNodeId, interfaces:LinuxInterface[], services:LinuxService[], via?:string):LinuxHostState {
  return {
    hostname:id,user:'netops',groups:['netops','sudo'],cwd:'/home/netops',
    vfs:{
      '/':dir(), '/tmp':{...dir(),mode:'0777'}, '/home':dir(), '/home/netops':dir('netops'), '/etc':dir(),
      '/etc/hosts':file('127.0.0.1 localhost\n'), '/etc/resolv.conf':file('nameserver '+(id==='client-01'?'10.20.10.1':'10.20.20.1')+'\n'),
      '/home/netops/SANDBOX.md':file('client-01 10.20.10.10/24 → gw-01 eth0 10.20.10.1/24, eth1 10.20.20.1/24 → app-01 10.20.20.20/24 и db-01 10.20.20.30/24.\nDNS: app.lab и db.lab. HTTP: app.lab:8080/health; /db проверяет путь от приложения до базы. PostgreSQL: TCP 5432.\nПроверяйте TCP базы утилитой nc, не HTTP. Файлы настроек ниже поддерживают учебные форматы: '+APP_CONF+', '+DB_CONF+', '+DNS_ZONE+'.\n'),
    },
    interfaces:[nic('lo','127.0.0.1','00:00:00:00:00:00'),...interfaces],
    routes:[...interfaces.map(i=>({destination:network(i.ipv4!),dev:i.name,scope:'link'})), ...(via?[{destination:'default',gateway:via,dev:'eth0'}]:[])],
    services, logs:[],flags:{readFiles:[],successfulPings:[]},
    firewall:{active:false,defaultIncoming:'deny',defaultOutgoing:'allow',rules:[]},
    nat:{ipForward:id==='gw-01'?1:0,natRules:[]},filterForwardPolicy:'ACCEPT',filterRules:[],
  };
}
export function createLinuxSandbox():LinuxSandboxState {
  const nodes = {
    'client-01':host('client-01',[nic('eth0','10.20.10.10','02:00:00:10:00:10')],[], '10.20.10.1'),
    'gw-01':host('gw-01',[nic('eth0','10.20.10.1','02:00:00:10:00:01'),nic('eth1','10.20.20.1','02:00:00:20:00:01')],[{name:SERVICES.dns,description:'Учебный DNS',status:'active',port:53,proto:'udp'}]),
    'app-01':host('app-01',[nic('eth0','10.20.20.20','02:00:00:20:00:20')],[{name:SERVICES.app,description:'Учебный HTTP',status:'active',port:8080,proto:'tcp'}], '10.20.20.1'),
    'db-01':host('db-01',[nic('eth0','10.20.20.30','02:00:00:20:00:30')],[{name:SERVICES.db,description:'Учебная база PostgreSQL',status:'active',port:5432,proto:'tcp'}], '10.20.20.1'),
  };
  nodes['gw-01'].vfs[DNS_ZONE]=file(initialDns);
  nodes['gw-01'].vfs['/etc/sysctl.conf']=file('net.ipv4.ip_forward=1\n');
  nodes['app-01'].vfs['/etc/nginx']=dir();
  nodes['app-01'].vfs['/etc/nginx/conf.d']=dir();
  nodes['app-01'].vfs[APP_CONF]=file(initialApp);
  nodes['db-01'].vfs['/etc/postgresql']=dir();
  nodes['db-01'].vfs[DB_CONF]=file(initialDb);
  return {nodes, runtime:{appBind:'0.0.0.0',dbBind:'0.0.0.0',dnsZone:initialDns,dbTarget:'db.lab',dbPort:5432}};
}

const segment = (id:LinuxSandboxNodeId,iface:string) => iface==='lo'?'loop-'+id:
  id==='gw-01'?(iface==='eth0'?'users':iface==='eth1'?'servers':undefined):
  iface==='eth0'?(id==='client-01'?'users':'servers'):undefined;
const up=(i:LinuxInterface)=>i.adminUp && i.carrierUp!==false;
interface Endpoint { node:LinuxSandboxNodeId; iface:LinuxInterface; addr:Addr }
function findEndpoint(s:LinuxSandboxState,ip:string,loopOwner?:LinuxSandboxNodeId): Endpoint|undefined {
  for(const node of LINUX_SANDBOX_NODES) {
    for(const iface of s.nodes[node].interfaces) {
      if(!up(iface) || (iface.name==='lo' && node!==loopOwner)) continue;
      const addr=getInterfaceIpv4List(iface).find(x=>x.address===ip);
      if(addr) return {node,iface,addr};
    }
  }
}
function route(host:LinuxHostState,ip:string) {
  const candidates = host.routes.filter(r=>match(ip,r.destination)).map((r,i)=>({
    r, i, pref:r.destination==='default'?0:cidr(r.destination)?.p??-1,
  })).sort((a,b)=>b.pref-a.pref||a.i-b.i);
  for(const {r} of candidates) {
    const iface=host.interfaces.find(i=>i.name===r.dev&&up(i));
    if(!iface) continue;
    const next=r.gateway??ip;
    const candidates=getInterfaceIpv4List(iface);
    const src=candidates.find(a=>match(next,a.address+'/'+a.prefix));
    if(src) return { iface,src,next,r };
  }
}
type Proto = 'icmp'|'tcp'|'udp';
type Path = { ok: true; dst: EndPointLocal; source: string }|{ ok:false; reason:string };
type EndPointLocal = { node:LinuxSandboxNodeId; addr:Addr; iface:LinuxInterface };
function acl(rule:LinuxIptablesFilterRule, chain:string, src:string,dst:string,proto:Proto,est:boolean,ingress?:string,egress?:string):boolean {
  return rule.chain===chain && (!rule.protocol||rule.protocol==='all'||rule.protocol===proto) &&
    (!rule.source||match(src,rule.source)) && (!rule.destination||match(dst,rule.destination)) &&
    (!rule.inInterface||rule.inInterface===ingress) && (!rule.outInterface||rule.outInterface===egress) &&
    (!rule.ctstate||rule.ctstate.includes(est?'ESTABLISHED':'NEW'));
}
function fw(host:LinuxHostState, direction:'IN'|'OUT', peer:string, local:string, proto:Proto, port:number,est:boolean, dev:string) {
  const rule=host.filterRules?.find(r=>acl(r,direction==='IN'?'INPUT':'OUTPUT',direction==='IN'?peer:local,direction==='IN'?local:peer,proto,est,direction==='IN'?dev:undefined,direction==='OUT'?dev:undefined));
  if (rule && rule.target!=='ACCEPT') return false;
  // Simplified stateful UFW: established replies and echo request/reply have default before-rules.
  if(!host.firewall?.active || est || proto==='icmp') return true;
  const matchRule=host.firewall.rules.find(r=>r.direction===direction && r.port===port && (r.proto==='any'||r.proto===proto) && match(peer,r.from));
  return matchRule ? matchRule.action==='ALLOW' : (direction==='IN'?host.firewall.defaultIncoming:host.firewall.defaultOutgoing)==='allow';
}
function traverse(s:LinuxSandboxState,from:LinuxSandboxNodeId,source:string,dest:EndPointLocal,proto:Proto,port:number,est:boolean,requestedIf?:string):string|undefined {
  let at=from;
  let ingress:string|undefined;
  const passed=new Set<string>();
  for(let ttl=0;ttl<8;ttl++) {
    if(at===dest.node) {
      if(from===at) return undefined;
      return fw(s.nodes[at],'IN',source,dest.addr.address,proto,port,est,ingress??dest.iface.name)?undefined:'Входной фаервол '+at;
    }
    if(passed.has(at)) return 'Петля маршрутизации';
    passed.add(at);
    const local=s.nodes[at], r=route(local,dest.addr.address);
    if(!r || (from===at&&requestedIf&&r.iface.name!==requestedIf)) return 'Нет маршрута на '+at;
    if(from===at && !fw(local,'OUT',dest.addr.address,source,proto,port,est,r.iface.name)) return 'Выходной фаервол '+at;
    if(from!==at) {
      if(local.nat?.ipForward!==1) return 'Маршрутизация отключена на '+at;
      // First matching rule uses the actual egress interface, not only the peer prefix.
      const verdict=local.filterRules?.find(rule=>acl(rule,'FORWARD',source,dest.addr.address,proto,est,ingress,r.iface.name))?.target ?? local.filterForwardPolicy ?? 'ACCEPT';
      if(verdict!=='ACCEPT') return 'FORWARD '+verdict+' на '+at;
    }
    const hop=findEndpoint(s,r.next);
    if (!hop || hop.iface.name==='lo' || !segment(at,r.iface.name) || segment(at,r.iface.name)!==segment(hop.node,hop.iface.name)) return 'Нет L2-связи до следующего узла '+r.next;
    at=hop.node;
    ingress=hop.iface.name;
  }
  return 'Превышен предел переходов';
}
function path(s:LinuxSandboxState,from:LinuxSandboxNodeId,ip:string,proto:Proto,port:number,sourceSpec?:string):Path {
  const dst=findEndpoint(s,ip,from);
  if(!dst) return {ok:false,reason:'Адрес недоступен: '+ip};
  const source=sourceSpec && addrInt(sourceSpec)!==undefined ? findEndpoint(s,sourceSpec,from) : undefined;
  if(sourceSpec && addrInt(sourceSpec)!==undefined && source?.node!==from) return {ok:false,reason:'Источник не назначен на узле'};
  const r=route(s.nodes[from],ip);
  const src=source?.addr.address??(from===dst.node?ip:r?.src.address);
  if(!src) return {ok:false,reason:'Нет маршрута к сети назначения'};
  const dev=sourceSpec && !source ? sourceSpec : undefined;
  const reason=traverse(s,from,src,dst,proto,port,false,dev);
  if(reason) return {ok:false,reason};
  if(from!==dst.node) {
    const back=findEndpoint(s,src,from)!;
    const reason=traverse(s,dst.node,ip,back,proto,port,true);
    if(reason) return {ok:false,reason:'Обратный путь: '+reason};
  }
  return {ok:true,dst,source:src};
}
function hosts(content:string,name:string):string|undefined {
  for (const row of content.split('\n')) {
    const [ip,...names]=row.replace(/#.*/, '').trim().split(/\s+/);
    if(addrInt(ip)!==undefined && names.some(x=>x.toLowerCase().replace(/\.$/,'')===name)) return ip;
  }
}
function socket(s:LinuxSandboxState,node:LinuxSandboxNodeId,address:string,port:number,proto:'tcp'|'udp'):LinuxService|undefined {
  return s.nodes[node].services.find(service=>{
    if(service.status!=='active'||(service.proto??'tcp')!==proto||!(service.port===port||service.ports?.includes(port))) return false;
    const bind=service.name===SERVICES.app?s.runtime.appBind:service.name===SERVICES.db?s.runtime.dbBind:'0.0.0.0';
    return bind==='0.0.0.0'||bind===address;
  });
}
function resolve(s:LinuxSandboxState,id:LinuxSandboxNodeId,raw:string,explicit?:string):string|undefined {
  if(addrInt(raw)!==undefined) return raw;
  const name=raw.toLowerCase().replace(/\.$/,'');
  if(!/^[\w.-]+$/.test(name)) return;
  if(!explicit) {
    const found=hosts(s.nodes[id].vfs['/etc/hosts']?.content??'',name);
    if(found) return found;
  }
  const nameservers=explicit?[explicit]:
    (s.nodes[id].vfs['/etc/resolv.conf']?.content??'').split('\n').map(row=>row.match(/^\s*nameserver\s+([0-9.]+)\s*(?:#.*)?$/)?.[1]).filter((x):x is string=>Boolean(x));
  for(const ip of nameservers) {
    const p=path(s,id,ip,'udp',53);
    if(p.ok && socket(s,p.dst.node,ip,53,'udp')?.name===SERVICES.dns) {
      return hosts(s.runtime.dnsZone,name);
    }
  }
}
const out=(stdout:string[]=[],mutated=false):LinuxExecResult=>({stdout,stderr:[],exitCode:0,mutated});
const fail=(message:string,exitCode=1):LinuxExecResult=>({stdout:[],stderr:[message],exitCode,mutated:false});
const response=(state:LinuxSandboxState,result:LinuxExecResult)=>({nextState:state,result});
function serviceAction(s:LinuxSandboxState,id:LinuxSandboxNodeId,args:string[]) {
  const [action,raw]=args;
  const name=raw?.replace(/\.service$/,'');
  const service=s.nodes[id].services.find(x=>x.name===name);
  if(!service||args.length!==2||!['start','stop','restart','reload','status','is-active'].includes(action)) return undefined;
  if(action==='status'||action==='is-active') return response(s,service.status==='active'?out([name+' is active (running)']):fail(name+' is '+service.status,3));
  if(action==='reload'&&service.status!=='active') return response(s,fail(name+' is not active, cannot reload'));
  const next=structuredClone(s);
  const unit=next.nodes[id].services.find(x=>x.name===name)!;
  if(action==='stop') {
    unit.status='inactive';
    next.nodes[id].logs.push(name+': stopped');
    return response(next,out([],true));
  }
  const content=next.nodes[id].vfs[configNames[name]]?.content;
  if(content===undefined||content.length>6000) return response(s,fail(name+': файл конфигурации отсутствует или слишком велик'));
  if(name===SERVICES.dns) {
    const rows=content.split('\n').map(x=>x.replace(/#.*/, '').trim()).filter(Boolean);
    if(rows.some(x=>{const [ip,...names]=x.split(/\s+/);return addrInt(ip)===undefined||!names.length||names.some(n=>!/^[-\w.]+$/.test(n));})) return response(s,fail(name+': DNS-строка требует IPv4 и имя'));
    next.runtime.dnsZone=content;
  } else {
    const rows=content.split('\n').map(x=>x.replace(/#.*/, '').trim()).filter(Boolean);
    const vars=new Map(rows.map(x=>{const i=x.indexOf('=');return [x.slice(0,i).trim(),x.slice(i+1).trim()];}));
    const listen=vars.get('listen')?.match(/^(\d+(?:\.\d+){3}):(\d{1,5})$/);
    if(!listen||addrInt(listen[1])===undefined||Number(listen[2])<1||Number(listen[2])>65535) return response(s,fail(name+': нужен listen=IPv4:порт'));
    if(listen[1]!=='0.0.0.0' && !next.nodes[id].interfaces.some(i=>getInterfaceIpv4List(i).some(a=>a.address===listen[1]))) {
      return response(s,fail(name+': Cannot assign requested address: '+listen[1]));
    }
    unit.port=Number(listen[2]);
    if(name===SERVICES.db) next.runtime.dbBind=listen[1];
    else {
      const db=vars.get('db_host'); const port=vars.get('db_port');
      if(!db || !/^[\w.-]+$/.test(db) || !port || !/^\d{1,5}$/.test(port) || Number(port)<1||Number(port)>65535) return response(s,fail(name+': нужны db_host и db_port'));
      next.runtime.appBind=listen[1];next.runtime.dbTarget=db;next.runtime.dbPort=Number(port);
    }
  }
  unit.status='active';
  next.nodes[id].logs.push(name+': configuration loaded');
  return response(next,out([name+' is active (running)'],true));
}
function sendPing(s:LinuxSandboxState,id:LinuxSandboxNodeId,args:string[]):LinuxExecResult {
  let count=4, source:string|undefined,query:string|undefined;
  for(let i=0;i<args.length;i++) {
    const a=args[i];
    if(a==='-c') { if(!/^\d+$/.test(args[i+1]??''))return fail('ping: требуется количество пакетов',2);count=Number(args[++i]); }
    else if (a==='-I') source=args[++i]??'';
    else if (a==='-W'||a==='-w') { if(!/^\d+$/.test(args[i+1]??'')) return fail('ping: ожидается тайм-аут',2);i++; }
    else if(a==='-4'||a==='-n'||a==='-q') continue;
    else if(a.startsWith('-')||query) return fail('Использование: ping [-c ЧИСЛО] [-I ИСТОЧНИК] <узел>',2);
    else query=a;
  }
  if(!query||count<1||count>20||source==='')return fail('ping: укажите узел и до 20 пакетов',2);
  const ip=resolve(s,id,query);
  if(!ip)return fail('ping: '+query+': Name or service not known',2);
  const p=path(s,id,ip,'icmp',0,source);
  const lines=['PING '+query+' ('+ip+') 56(84) bytes of data.'];
  if(p.ok)for(let i=0;i<count;i++)lines.push('64 bytes from '+ip+': icmp_seq='+(i+1)+' time=0.12 ms');
  lines.push('--- '+ip+' ping statistics ---',count+' packets transmitted, '+(p.ok?count+' received, 0% packet loss':'0 received, 100% packet loss'));
  return {...out(lines),...(p.ok?{}:{stderr:[p.reason],exitCode:1}),pingTarget:ip,pingOk:p.ok};
}
function sendTcp(s:LinuxSandboxState,id:LinuxSandboxNodeId,args:string[]):LinuxExecResult {
  const pos:string[]=[];
  for(let i=0;i<args.length;i++) {
    const a=args[i];
    if(a==='-w') {if(!/^\d+$/.test(args[++i]??'')) return fail('nc: неверный тайм-аут');}
    else if (/^-[zvn]+$/.test(a))continue;
    else if (a.startsWith('-')) return fail('nc: поддерживаются -z -v -n -w');
    else pos.push(a);
  }
  if(pos.length!==2||!/^\d{1,5}$/.test(pos[1])||Number(pos[1])<1||Number(pos[1])>65535)return fail('Использование: nc -vz <узел> <порт>');
  const ip=resolve(s,id,pos[0]);
  if(!ip) return fail('nc: Name or service not known');
  const port=Number(pos[1]),p=path(s,id,ip,'tcp',port);
  if(!p.ok)return fail('nc: '+p.reason);
  return socket(s,p.dst.node,ip,port,'tcp')?out(['Connection to '+ip+' '+port+' port [tcp/*] succeeded!']):fail('nc: connect to '+ip+' port '+port+' (tcp) failed: Connection refused');
}
function sendHttp(s:LinuxSandboxState,id:LinuxSandboxNodeId,args:string[]):LinuxExecResult {
  let headers=false,reportOnly=false,httpFail=false,raw:string|undefined;
  for(let i=0;i<args.length;i++) {
    const a=args[i];
    if(a==='--max-time'||a==='--connect-timeout') { if(!/^\d+$/.test(args[++i]??'')) return fail('curl: неверный тайм-аут',2);continue;}
    if(/^-[isSfIv]+$/.test(a)) {headers ||= a.includes('i')||a.includes('I')||a.includes('v');reportOnly ||= a.includes('I');httpFail ||= a.includes('f');continue;}
    if(raw||a.startsWith('-'))return fail('curl: поддерживаются HTTP GET/HEAD и параметры -i, -I, -s, -S, -f, -v',2);
    raw=a;
  }
  const url=(raw??'').match(/^(?:http:\/\/)?([a-zA-Z0-9_.-]+)(?::(\d{1,5}))?(\/[^\s]*)?$/);
  if(!url) return fail('curl: укажите URL схемы HTTP',3);
  const ip=resolve(s,id,url[1]);
  if(!ip)return fail('curl: (6) Could not resolve host: '+url[1],6);
  const port=Number(url[2]??80); if(port<1||port>65535)return fail('curl: invalid port',3);
  const p=path(s,id,ip,'tcp',port);
  if(!p.ok)return fail('curl: (7) '+p.reason,7);
  const listener=socket(s,p.dst.node,ip,port,'tcp');
  if(!listener) return fail('curl: (7) Failed to connect to '+ip+' port '+port+': Connection refused',7);
  if(listener.name!==SERVICES.app)return fail('curl: (52) Сокет принимает TCP, но не говорит по HTTP',52);
  const endpoint=url[3]??'/';
  let status='200 OK',payload:Record<string,string>={status:'ok',node:p.dst.node};
  if(endpoint==='/db'||endpoint==='/ready') {
    const target=resolve(s,p.dst.node,s.runtime.dbTarget), db=target ? path(s,p.dst.node,target,'tcp',s.runtime.dbPort):undefined;
    const available=!!target&&db?.ok&&socket(s,db.dst.node,target,s.runtime.dbPort,'tcp')?.name===SERVICES.db;
    payload=available?{status:'ok',db:'connected'}:{status:'error',db:'unavailable',reason:db&&!db.ok?db.reason:'DNS или слушатель PostgreSQL'};
    if(!available) status='503 Service Unavailable';
  } else if(endpoint!=='/'&&endpoint!=='/health') {
    status='404 Not Found'; payload={status:'not_found'};
  }
  if(httpFail&&!status.startsWith('200'))return fail('curl: (22) HTTP '+status,22);
  return out([...(headers?['HTTP/1.1 '+status,'Content-Type: application/json','']:[]),...(reportOnly?[]:[JSON.stringify(payload)])]);
}
function routeCommand(s:LinuxSandboxState,id:LinuxSandboxNodeId,args:string[]) {
  const [verb,raw,...rest]=args;
  const host=s.nodes[id];
  if(verb==='get'&&raw&&addrInt(raw)!==undefined&&rest.length===0) {
    const local=findEndpoint(s,raw,id);
    if(local?.node===id)return response(s,out(['local '+raw+' dev lo src '+raw]));
    const r=route(host,raw);
    return response(s,r?out([raw+(r.r.gateway?' via '+r.r.gateway:'')+' dev '+r.iface.name+' src '+r.src.address]):fail('RTNETLINK answers: Network is unreachable'));
  }
  if(!['replace','add','del','delete'].includes(verb)||!raw)return;
  if(raw!=='default'&&!cidr(raw))return response(s,fail('ip route: требуется IPv4, префикс или default',2));
  const destination=raw==='default'?'default':network({ address:dotted(cidr(raw)!.n), prefix:cidr(raw)!.p });
  let gateway:string|undefined, dev:string|undefined;
  for(let i=0;i<rest.length;i++) {
    if(rest[i]==='via'&&addrInt(rest[i+1]??'')!==undefined)gateway=rest[++i];
    else if(rest[i]==='dev'&&rest[i+1])dev=rest[++i];
    else return response(s,fail('ip route: используйте via <IPv4> и dev <интерфейс>',2));
  }
  const target=s.nodes[id].routes.filter(r=>r.destination===destination && (!dev||r.dev===dev) && (!gateway||r.gateway===gateway));
  if(verb==='del'||verb==='delete') {
    if(!target.length)return response(s,fail('RTNETLINK answers: No such process',2));
    const newRoutes=host.routes.filter(r=>!target.includes(r));
    return response({...s,nodes:{...s.nodes,[id]:{...host,routes:newRoutes}}},out([],true));
  }
  if(verb==='add'&&host.routes.some(r=>r.destination===destination))return response(s,fail('RTNETLINK answers: File exists',2));
  const iface=host.interfaces.find(i=>dev?i.name===dev:!!gateway&&getInterfaceIpv4List(i).some(a=>match(gateway!,a.address+'/'+a.prefix)));
  if(!iface||iface.name==='lo')return response(s,fail('RTNETLINK answers: invalid nexthop device',2));
  if(gateway&&!getInterfaceIpv4List(iface).some(a=>match(gateway!,a.address+'/'+a.prefix)))return response(s,fail('Error: Nexthop has invalid gateway',2));
  const rule:LinuxRoute={destination,dev:iface.name,...(gateway?{gateway}:{scope:'link'})};
  return response({...s,nodes:{...s.nodes,[id]:{...host,routes:[...host.routes.filter(r=>r.destination!==destination),rule]}}},out([],true));
}

export function executeLinuxSandboxCommand(state:LinuxSandboxState,nodeId:LinuxSandboxNodeId,line:string):{nextState:LinuxSandboxState;result:LinuxExecResult} {
  const h=state.nodes[nodeId];
  const raw=line.trim();
  if(!raw) return response(state,out());
  if(raw.length>18000)return response(state,fail('Длина команды превышает предел учебного терминала',2));
  const args=raw.match(/"[^"]*"|'[^']*'|\S+/g)?.map(t=>t.replace(/^(['"])(.*)\1$/,'$2'))??[];
  if(args[0]==='sudo')args.shift();
  const [cmd,...tail]=args;
  if(cmd==='ping')return response(state,sendPing(state,nodeId,tail));
  if(cmd==='curl')return response(state,sendHttp(state,nodeId,tail));
  if(cmd==='nc'||cmd==='netcat')return response(state,sendTcp(state,nodeId,tail));
  if(cmd==='dig'||cmd==='nslookup'||(cmd==='getent'&&['hosts','ahostsv4'].includes(tail[0]))) {
    const rest=cmd==='getent'?tail.slice(1):tail;
    const name=rest.find(x=>!x.startsWith('-')&&!x.startsWith('+')&&!x.startsWith('@')&&x!=='A');
    const explicit=rest.find(x=>x.startsWith('@'))?.slice(1)??(cmd==='nslookup'&&rest.length===2?rest[1]:undefined);
    if(!name)return response(state,fail(cmd+': укажите имя',2));
    const ip=resolve(state,nodeId,name,explicit);
    if(!ip)return response(state,fail(cmd+': не удалось разрешить '+name,2));
    return response(state,out([tail.includes('+short')?ip:ip+' '+name]));
  }
  if(cmd==='systemctl') {
    const service=serviceAction(state,nodeId,tail);
    if(service)return service;
  }
  if(cmd==='ip') {
    const normalized=tail.filter(x=>x!=='-4');
    if(['r','route'].includes(normalized[0])) {
      const routeResult=routeCommand(state,nodeId,normalized.slice(1));
      if(routeResult)return routeResult;
    }
  }
  if(cmd==='ss'&&tail.every(x=>/^-[tulnap]+$/.test(x))) {
    const onlyTcp=tail.some(x=>x.includes('t'))&&!tail.some(x=>x.includes('u'));
    const onlyUdp=tail.some(x=>x.includes('u'))&&!tail.some(x=>x.includes('t'));
    return response(state,out(['Netid State   Local Address:Port      Process',...h.services
      .filter(s=>s.status==='active'&&(!onlyTcp||s.proto==='tcp')&&(!onlyUdp||s.proto==='udp'))
      .flatMap(s=>{
        const bind=s.name===SERVICES.app?state.runtime.appBind:s.name===SERVICES.db?state.runtime.dbBind:'0.0.0.0';
        return (s.ports??(s.port?[s.port]:[])).map(port=>(s.proto??'tcp')+'   '+(s.proto==='udp'?'UNCONN':'LISTEN')+'  '+bind+':'+port+'  users:(("'+s.name+'"))');
      })]));
  }
  if(cmd==='iptables' && tail.some(t=>['--dport','--sport','--destination-port','--source-port','nat','mangle'].includes(t))) {
    return response(state,fail('В песочнице iptables моделирует цепочки фильтра по IP, интерфейсам и протоколу. Для портов используйте UFW конечного узла.',2));
  }
  if(cmd==='help'||cmd==='?') {
    const r=executeLinuxCommand(h,raw).result;
    return response(state,{...r,stdout:[...r.stdout,'  Песочница: ping, curl (HTTP), nc (TCP), dig/getent. Схема и учебные форматы файлов: cat ~/SANDBOX.md.']});
  }
  const r=executeLinuxCommand(h,raw);
  return response(r.result.mutated ? {...state,nodes:{...state.nodes,[nodeId]:r.nextState}} : state,r.result);
}

export function buildLinuxSandboxTopology(state:LinuxSandboxState):NetworkState {
  const devices:Record<string,DeviceState>={};
  for(const id of LINUX_SANDBOX_NODES) {
    const h=state.nodes[id];
    const ports:DeviceState['interfaces']={};
    for(const iface of h.interfaces.filter(x=>x.name!=='lo')) {
      const a=getInterfaceIpv4List(iface)[0];
      ports[iface.name]={name:iface.name,adminUp:up(iface),
        ...(a?{ipv4:{address:a.address,mask:dotted(mask(a.prefix)),prefix:a.prefix}}:{}),
      };
    }
    devices[id]={id,hostname:id,vendor:'linux-host',privilege:15,modeCtx:{mode:'exec'},interfaces:ports,vlans:{},
      routes:h.routes.map(r=>({prefix:r.destination==='default'?'0.0.0.0':r.destination.split('/')[0],mask:dotted(mask(r.destination==='default'?0:cidr(r.destination)?.p??32)),prefixLen:r.destination==='default'?0:cidr(r.destination)?.p??32,nextHop:r.gateway??'0.0.0.0'}))};
  }
  // Diagram-only shared segment. It has no terminal or IP identity.
  devices['server-lan'] = {
    id:'server-lan',hostname:'Серверный LAN (L2)',vendor:'linux-host',privilege:0,
    modeCtx:{mode:'exec'},interfaces:Object.fromEntries(['port1','port2','port3'].map(name=>[name,{name,adminUp:true}])),vlans:{},routes:[],
  };
  const edges = [['client-01','eth0','gw-01','eth0'],['gw-01','eth1','server-lan','port1'],
    ['server-lan','port2','app-01','eth0'],['server-lan','port3','db-01','eth0']] as const;
  return { activeDeviceId:'client-01', devices, links:edges.filter(([a,ai,b,bi])=>devices[a].interfaces[ai]&&devices[b].interfaces[bi]).map(([a,aIf,b,bIf])=>({a,aIf,b,bIf,up:!!devices[a].interfaces[aIf].adminUp&&!!devices[b].interfaces[bIf].adminUp})) };
}
