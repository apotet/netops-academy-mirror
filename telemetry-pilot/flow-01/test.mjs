import {test} from 'node:test'; import assert from 'node:assert/strict';
import {newCase,rows,top,mbps,progress,step} from './pilot.mjs';
const a=(s,type,fields={})=>step(s,{type,...fields});
const filters=(s,iface='WAN1',dir='out',time='now')=>Object.entries({iface,dir,time}).reduce((x,[key,value])=>a(x,'filter',{key,value}),s);
const identify=(s,src='192.0.2.31')=>a(s,'identify',{src});
const ready=()=>a(identify(filters(newCase())),'move');
test('aggregate by source, exact 630 / 720 MB and 96 Mbit/s',()=>{
 const x=rows(filters(newCase()));assert.equal(top(x)[0].bytes,630e6);assert.equal(mbps(x),96);
 assert.equal(top(x)[0].bytes/x.reduce((n,r)=>n+r.bytes,0),.875);
});
test('unfiltered, wrong window, interface, direction or candidate never pass',()=>{
 for(const s of [newCase(),filters(newCase(),'LAN1'),filters(newCase(),'WAN1','in'),filters(newCase(),'WAN1','out','earlier')])assert.deepEqual(progress(identify(s)),[false,false,false]);
 assert.deepEqual(progress(identify(filters(newCase()),'192.0.2.40')),[false,false,false]);
});
test('only rescheduling and two fresh windows with working traffic pass',()=>{
 assert.deepEqual(progress(a(identify(filters(newCase())),'block')),[true,false,false]);
 const s=a(ready(),'tick');assert.deepEqual(progress(s),[true,true,false]);
 const next=a(s,'tick');assert.deepEqual(progress(next),[true,true,true]);assert.equal(mbps(rows(next)),12);
});
test('export off is no data, not a successful repair',()=>{
 let s=a(a(ready(),'tick'),'toggle');s=a(a(s,'tick'),'tick');
 assert.deepEqual(rows(s),[]);assert.deepEqual(progress(s),[true,true,false]);
 s=a(a(s,'toggle'),'tick');assert.deepEqual(progress(s),[true,true,false]);
 assert.deepEqual(progress(a(s,'tick')),[true,true,true]);
});
