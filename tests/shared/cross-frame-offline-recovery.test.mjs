import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

function frameFixture(){
 const entry={id:'p0',text:'가 나',selected:[{start:0,end:3}],
  annotations:[],localAnnotations:[],committedModelAnnotations:[]};
 const task={operationId:'top',mergeGroupId:'frame-group-9',mergedGroup:true,
  finished:false,entries:new Map([['p0',entry]]),
  modes:{hanja:true,loanword:false},manualRequest:null,manualBackup:null,
  paragraphPlan:{sentences:[{id:'p0',text:'가 나'}],
   projectBinding:(b,choice)=>[{
    sentenceId:b.sentenceId,start:b.start,end:b.end,
    surface:b.surface,annotations:choice.annotations
   }]},
  paint:()=>entry.annotations.length};
 const elements=new Map(),panel={querySelector:selector=>{
  if(!elements.has(selector))elements.set(selector,{value:'',textContent:'',disabled:false});
  return elements.get(selector);
 }};
 const context={currentTask:task,document:{querySelector:()=>panel},
  clearTimeout(){},clearInterval(){},status(){},console,JSON};
 vm.createContext(context);
 const src=readFileSync(new URL('../content.js',import.meta.url),'utf8');
 vm.runInContext(src.slice(src.indexOf('  function recoverManualConnection'),
  src.indexOf('  function status(')),context);
 const binding=(target_id,start,surface,choice_id,replacement)=>({
  target_id,sentenceId:'p0',start,end:start+surface.length,surface,
  choices:[{choice_id:null,annotations:[]},{choice_id,
   annotations:[{start,end:start+surface.length,surface,replacement,type:'hanja'}]}]
 });
 const backup={requestId:'batch-9',retryInvalidDictionaryChoices:true,
  discardInvalidReviewResults:false,choiceIndex:{t0:{p0:['c0']},t1:{p1:['c1']}},
  bindings:[binding('t0',0,'가','c0','可'),binding('t1',2,'나','c1','羅')]};
 const frame=(results)=>({frameId:0,operationId:'top',backup,originalPrompt:'',
  answer:JSON.stringify({batch_id:'batch-9',results})});
 const call=(phase,rows,partial=true)=>context.applyMergedOfflineFrame({
  groupId:'frame-group-9',phase,frame:frame(rows),partial});
 return {context,task,entry,elements,call};
}

test('two-phase offline recovery commits only validated answers, then accepts corrections with no replay',async()=>{
 const {task,entry,call}=frameFixture();
 const initial=[{t:'t0',c:'p0'},{t:'t1',c:'p999'}];
 const check=await call('validate',initial);
 assert.equal(check.ok,true,check.error);
 assert.equal(check.checked.accepted,1);
 assert.deepEqual(Array.from(check.checked.missingIds),['t1']);
 assert.equal(entry.annotations.length,0,'validate stage never writes DOM');
 const partial=await call('commit',initial);
 assert.equal(partial.ok,true,partial.error);
 assert.equal(partial.checked.partial,true);
 assert.equal(task.manualRecoveryAccepted.size,1);
 assert.deepEqual(Array.from(entry.annotations,a=>a.replacement),['可']);
 assert.equal(task.manualOfflineCommitted?.has('batch-9')||false,false);
 const repair=[{t:'t1',c:'p1'}];
 assert.equal((await call('validate',repair)).ok,true);
 const completed=await call('commit',repair);
 assert.equal(completed.ok,true,completed.error);
 assert.equal(completed.checked.partial,false);
 assert.equal(task.manualRecoveryAccepted.size,2,'prior validated choice is retained');
 assert.equal(task.manualOfflineCommitted.has('batch-9'),true);
 assert.deepEqual(Array.from(entry.annotations,a=>a.replacement),['可','羅']);
 const again=await call('commit',repair);
 assert.equal(again.alreadyApplied,true,'complete batch cannot be applied twice');
 assert.equal(entry.annotations.length,2);
});

test('partial frame application still refuses stale source spans before writing',async()=>{
 const {entry,call}=frameFixture();
 entry.text='다 나';
 const response=await call('validate',[{t:'t0',c:'p0'},{t:'t1',c:'p999'}]);
 assert.equal(response.ok,true,'unaffected targets may still be valid');
 assert.equal(response.checked.partial,true);
 assert.equal(response.checked.accepted,0,'changed target cannot count as verified');
 const commit=await call('commit',[{t:'t0',c:'p0'},{t:'t1',c:'p999'}]);
 assert.equal(commit.ok,true);
 assert.equal(entry.annotations.length,0);
});

test('worker still validates all frames first, commits safe subsets, and reports missing targets',async()=>{
 const src=readFileSync(new URL('../service-worker.js',import.meta.url),'utf8');
 const code=src.slice(src.indexOf('async function recoverMergedManualBatch('),
   src.indexOf('async function handleAnnotateBatch('));
 const received=[];
 const frames=[{frameId:0,operationId:'a'},{frameId:7,operationId:'b'}];
 const chrome={tabs:{async sendMessage(tabId,message,opts){
  received.push([message.phase,message.frame.frameId,message.partial]);
  if(message.phase==='validate')return {ok:true,checked:{accepted:1,partial:true,missingIds:['t1']}};
  return {ok:true,checked:message.frame.frameId===0?
   {accepted:1,partial:false,missingIds:[]}:
   {accepted:0,partial:true,missingIds:['t1'],missingReasons:{t1:'bad p999'}}};
 }}};
 const context={partitionMergedManualRecovery:()=>frames,chrome};
 vm.createContext(context);vm.runInContext(code,context);
 const reply=await context.recoverMergedManualBatch(3,{
  groupId:'frame-group-9',frameRouting:[],backup:{
   requestId:'batch-9',retryInvalidDictionaryChoices:true,discardInvalidReviewResults:false
  },
  response:{results:[]}
 });
 assert.equal(reply.ok,true);
 assert.equal(reply.partial,true);
 assert.equal(reply.acceptedCount,1);
 assert.deepEqual(Array.from(reply.missingTargetIds),['t1']);
 assert.equal(reply.missingReasons.t1,'bad p999');
 assert.deepEqual(received,[
  ['validate',0,true],['validate',7,true],['commit',0,true],['commit',7,true]
 ]);
});

test('worker never commits if a frame has a stale DOM or invalid batch identity',async()=>{
 const src=readFileSync(new URL('../service-worker.js',import.meta.url),'utf8');
 const code=src.slice(src.indexOf('async function recoverMergedManualBatch('),
   src.indexOf('async function handleAnnotateBatch('));
 const calls=[];
 const frames=[{frameId:0},{frameId:8}];
 const context={partitionMergedManualRecovery:()=>frames,chrome:{tabs:{async sendMessage(_,m){
  calls.push(m.phase+':'+m.frame.frameId);
  if(m.frame.frameId===8)return {ok:false,error:'原文位置失效'};
  return {ok:true,checked:{accepted:1}};
 }}}};
 vm.createContext(context);vm.runInContext(code,context);
 await assert.rejects(
  context.recoverMergedManualBatch(3,{groupId:'frame-group-9',backup:{requestId:'batch-9'},response:{}}),
  /子框架 8校验失败.*原文位置失效/
 );
 assert.deepEqual(calls,['validate:0','validate:8']);
});
