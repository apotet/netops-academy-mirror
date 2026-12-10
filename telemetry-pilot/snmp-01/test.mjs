import { test } from 'node:test';
import assert from 'node:assert/strict';
import {newCase,step,progress,rate} from './pilot.mjs';
const action=(s,type,fields={})=>step(s,{type,...fields});
const polls=(s,n)=>{while(n--)s=action(s,'poll');return s;};
const choose=(s,port='P2',reason='growth')=>action(action(s,'select',{port}),'reason',{reason});
const diagnosed=()=>choose(polls(newCase(),2));
test('two adjacent rates are real differences; historical P1 stays flat',()=>{
 const [a,b,c]=polls(newCase(),2).history;
 assert.equal(rate(b,a,'P2'),1); assert.equal(rate(c,b,'P2'),2); assert.equal(rate(c,b,'P1'),0);
 assert.equal(rate(c,a,'P2'),null);
});
test('stale high count, link state and one interval cannot prove diagnosis',()=>{
 assert.deepEqual(progress(choose(polls(newCase(),2),'P1')),[false,false,false]);
 assert.deepEqual(progress(choose(polls(newCase(),2),'P2','link')),[false,false,false]);
 assert.deepEqual(progress(choose(polls(newCase(),1))),[false,false,false]);
});
test('repair plus baseline and two new intervals under load',()=>{
 const s=action(diagnosed(),'cycleCable');
 assert.deepEqual(progress(polls(s,2)),[true,true,false]);
 const end=polls(s,3);
 assert.deepEqual(progress(end),[true,true,true]);
 assert.equal(end.counters.P2,192);
});
test('counter reset never repairs a faulty link',()=>{
 const s=action(diagnosed(),'reset');
 const next=polls(s,3);
 assert.equal(next.history.at(-1).counters.P2,360);
 assert.deepEqual(progress(next),[true,false,false]);
});
test('stale or discontinuous samples cannot prove the repair',()=>{
 let s=polls(action(diagnosed(),'cycleCable'),2);
 s=polls(action(s,'toggle'),5);
 assert.deepEqual(progress(s),[true,true,false]);
 s=action(s,'toggle');
 assert.deepEqual(progress(polls(s,2)),[true,true,false]);
 assert.deepEqual(progress(polls(s,3)),[true,true,true]);
});
