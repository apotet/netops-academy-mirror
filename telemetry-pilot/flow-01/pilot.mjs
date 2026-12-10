const BACKUP='192.0.2.31';
const traffic=(iface,dir,src,dst,app,mb)=>({iface,dir,src,dst,app,bytes:mb*1e6});
function windowAt(min, moved=false) {
  const lane=(src,dst,app,mb)=>traffic('WAN1','out',src,dst,app,mb);
  const backup=min<0||moved?0:min===0?630:600;
  return {min, rows:[
    ...(backup?[lane(BACKUP,'198.51.100.20','TCP/873',Math.round(backup*2/3)),lane(BACKUP,'198.51.100.21','TCP/873',backup-Math.round(backup*2/3))]:[]),
    lane('192.0.2.40','198.51.100.42','TCP/443',52),
    lane('192.0.2.51','198.51.100.43','TCP/443',38),
    traffic('WAN1','in','203.0.113.90','192.0.2.40','UDP/443',680),
    traffic('LAN1','out','192.0.2.44','192.0.2.50','TCP/445',730)
  ]};
}
export const newCase=()=>({min:0,windows:[windowAt(-1),windowAt(0)],active:true,epoch:0,filter:{iface:'',dir:'',time:''},diagnosed:false,movedAt:null,feedback:'Выберите интерфейс, направление и минуту из тикета.'});
export function rows(s){
  let x=s.filter.time==='now'?s.windows.find(w=>w.min===s.min):s.filter.time==='earlier'?s.windows[0]:null;
  return (x?.rows??[]).filter(r=>(!s.filter.iface||r.iface===s.filter.iface)&&(!s.filter.dir||r.dir===s.filter.dir));
}
export function top(items){
  const sums=new Map();
  for(const r of items)sums.set(r.src,(sums.get(r.src)??0)+r.bytes);
  return [...sums].map(([src,bytes])=>({src,bytes})).sort((a,b)=>b.bytes-a.bytes);
}
export const mbps=list=>list.reduce((sum,r)=>sum+r.bytes,0)*8/60/1e6;
export function progress(s){
  const latest=s.windows.at(-1),prev=s.windows.at(-2);
  const verified=s.movedAt!==null && s.active && latest?.min===s.min && prev?.min===s.min-1 &&
    prev.min>s.movedAt && latest.epoch===s.epoch && prev.epoch===s.epoch &&
    [prev,latest].every(w=>{
      const target=w.rows.filter(r=>r.iface==='WAN1'&&r.dir==='out');
      const used=mbps(target);
      return used>0 && used<70 && !target.some(r=>r.src===BACKUP);
    });
  return [s.diagnosed,s.movedAt!==null,verified];
}
export function step(s,a){
  const x=structuredClone(s), done=feedback=>({...x,feedback});
  if(a.type==='reset') return newCase();
  if(a.type==='filter'&&Object.hasOwn(x.filter,a.key)){x.filter[a.key]=a.value;return done('Показаны только выбранные записи.');}
  if(a.type==='identify'){
    if(x.diagnosed)return s;
    if(!x.active||x.filter.iface!=='WAN1'||x.filter.dir!=='out'||x.filter.time!=='now')
      return done('Проверьте все три условия из тикета: интерфейс, направление и текущее окно.');
    if(!rows(x).length||top(rows(x))[0]?.src!==BACKUP||a.src!==BACKUP)
      return done('Сравните суммарные байты по источникам, а не отдельные соединения.');
    x.diagnosed=true;return done('Источник подтверждён. В журнале заданий этот адрес принадлежит серверу резервного копирования.');
  }
  if(a.type==='tick'){
    x.min++;if(x.active)x.windows.push({...windowAt(x.min,x.movedAt!==null),epoch:x.epoch});
    return done(x.active?'Коллектор получил записи за следующую минуту.':'Свежих записей нет. Это не означает, что канал разгружен.');
  }
  if(a.type==='toggle'){x.active=!x.active;x.epoch++;return done(x.active?'Экспорт возобновлён. Соберите два свежих окна.':'Экспорт остановлен. Без свежих записей результат не подтверждён.');}
  if(a.type==='block')return done('Отключать весь исходящий трафик нельзя: это остановит рабочие приложения.');
  if(a.type==='move'&&x.diagnosed&&x.movedAt===null){x.movedAt=x.min;return done('Окно резервного копирования перенесено. Проверьте две новые минуты: рабочий трафик должен остаться.');}
  return s;
}
