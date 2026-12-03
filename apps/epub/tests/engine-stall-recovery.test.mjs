import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../engine-page.js',import.meta.url),'utf8')
 .replace(/^import .*;\r?\n/gm,'')
 .replace("new URL('./browser-worker.js',import.meta.url)","'browser-worker.js'");
function fixture(){
 const workers=[],timers=new Map();let seq=0,receive;
 class Worker{
  constructor(){workers.push(this);}
  postMessage(message){this.message=message;}
  terminate(){this.terminated=true;}
  finish(result={ready:true}){this.onmessage?.({data:{id:this.message.id,ok:true,result}});}
  progress(){this.onmessage?.({data:{id:this.message.id,progress:{stage:'analysis-phase',phase:'kiwi'}}});}
 }
 const ctx={Worker,AbortController,storage:async()=>null,NO_DICTIONARY_IDENTITY:{dictionary_free:true},
  setTimeout:(fn,ms)=>{timers.set(++seq,{fn,ms});return seq;},clearTimeout:id=>timers.delete(id),
  chrome:{runtime:{id:'test',sendMessage:async()=>{},onMessage:{addListener:fn=>{receive=fn;}}}}};
 vm.runInNewContext(source,ctx);
 const send=request=>new Promise(resolve=>receive({type:'BROWSER_ENGINE_WORK',request},{id:'test'},resolve));
 const analyze=id=>send({action:'analyze',requestId:id,text:'학교',modes:{allowNoDictionary:true}});
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 return {workers,timers,send,analyze,tick};
}
test('watchdog renews on real progress, resets stalled worker, and unblocks next request',async()=>{
 const f=fixture(),a=f.analyze('a'),b=f.analyze('b');
 await f.tick();assert.equal(f.workers.length,1);
 const old=f.workers[0],idle=[...f.timers].find(([,t])=>t.ms===120000);
 assert.ok(idle);old.progress();assert.equal(f.timers.has(idle[0]),false);
 const next=[...f.timers].find(([,t])=>t.ms===120000);
 assert.ok(next);next[1].fn();
 const failed=await a;assert.equal(failed.ok,false);assert.match(failed.error,/KRA_ENGINE_STALLED/);
 await f.tick();assert.equal(old.terminated,true);assert.equal(f.workers.length,2);
 f.workers[1].finish();assert.equal((await b).ok,true);assert.equal(f.timers.size,0);
});
test('cancel queued work without resetting active worker, then cancel active work out of band',async()=>{
 const f=fixture(),a=f.analyze('a'),b=f.analyze('b'),c=f.analyze('c');
 await f.tick();const old=f.workers[0];
 await f.send({action:'cancel',requestId:'b'});assert.equal(old.terminated,undefined);
 await f.send({action:'cancel',requestId:'a'});
 assert.equal((await a).ok,false);assert.equal((await b).ok,false);
 await f.tick();assert.equal(old.terminated,true);assert.equal(f.workers.length,2);
 f.workers[1].finish();assert.equal((await c).ok,true);assert.equal(f.timers.size,0);
});
