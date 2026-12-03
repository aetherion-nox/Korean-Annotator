import assert from 'node:assert/strict';
import test from 'node:test';
import {alignPersonalOrigin,applyPersonalDictionary,indexPersonalDictionary,personalOriginPlans,readPersonalDictionary} from '../personal-dictionary.js';
import {runSentencePipeline} from '../annotation-pipeline.js';
import {createManualReviewSession} from '../manual-review.js';
import {filterReviewTarget} from '../review-pos.js';
import {NO_DICTIONARY_IDENTITY} from '../no-dictionary-analysis.js';

const dictionary = {
 version:1,
 entries:[
  {prototype:'두통',origin:'頭痛',definition:'headache'},
  {prototype:'인터넷은행',origin:'Internet銀行'},
  {prototype:'한자 문화권',origin:'漢字 文化圈'}
 ]
};
const modes = {hanja:true,loanword:true};
const emptyAnalysis = {annotations:[],targets:[],stats:{}};

test('IME backups preserve entries, optional definitions and homographs',()=>{
 const entries = [...dictionary.entries,{prototype:'두통',origin:'頭痛',definition:'another sense'}];
 const input = {version:1,entries:[...entries,entries[0],{prototype:'bad',origin:'X'}]};
 const parsed = readPersonalDictionary(input);
 assert.deepEqual(parsed.entries,entries);
 assert.deepEqual(parsed.errors.map(error=>error.index),[4,5]);
 assert.deepEqual(readPersonalDictionary(JSON.parse(JSON.stringify({version:1,entries:parsed.entries}))).entries,entries);
 assert.throws(()=>readPersonalDictionary({version:2,entries:[]}));
});

test('mixed origins, multiword entries and annotation mode switches',()=>{
 assert.deepEqual(alignPersonalOrigin('인터넷은행','Internet銀行').map(part=>part.replacement),['Internet','銀行']);
 assert.deepEqual(alignPersonalOrigin('월드컵','World Cup').map(part=>part.replacement),['World Cup']);
 const text = '인터넷은행이 한자 문화권을 연구한다. 두통약과 A두통은 다르다.';
 const index = indexPersonalDictionary(dictionary,{hanja:true,loanword:false});
 const output = applyPersonalDictionary(text,emptyAnalysis,index,{enabled:false});
 assert.deepEqual(output.annotations.map(part=>part.replacement),['銀行','漢字','文化圈']);
 assert.ok(output.annotations.every(part=>text.slice(part.start,part.end)===part.surface));
});

test('review-all preserves single-word targets when a personal entry spans spaces',()=>{
 const text = '한자 문화권';
 const index = indexPersonalDictionary(dictionary,modes);
 const result = applyPersonalDictionary(text,emptyAnalysis,index,{enabled:true,reviewAll:true});
 assert.deepEqual(result.targets,[]);
 assert.deepEqual(result.annotations,[]);
});
test('existing names and source spellings win, and homographs enter review',()=>{
 const text = '두통 두통 두통';
 const spans = [
  {start:0,end:2,surface:'두통',replacement:'頭通',type:'hanja',evidence_source:'inline_hanja_parentheses'},
  {start:3,end:5,surface:'두통',replacement:'頭通',type:'hanja',proper_noun:true}
 ];
 const owner = {target_id:'w0',start:6,end:8,surface:'두통',options:[
  {choice_id:null,type:'keep',replacement:'두통',entry_id:null,definitions:[]},
  {choice_id:'c0',type:'hanja',replacement:'頭通',entry_id:1,definitions:['other']}
 ]};
 const result = applyPersonalDictionary(text,{...emptyAnalysis,annotations:spans,targets:[owner]},
  indexPersonalDictionary(dictionary,modes),{enabled:true});
 assert.deepEqual(result.annotations,spans);
 assert.deepEqual(result.targets[0].options.map(o=>o.replacement),['두통','頭通','頭痛']);
});

test('a personal-only dictionary works offline, including when raw analysis is cached',async()=>{
 const events=[];
 const settings = {operationId:'personal-test',modes,sentences:[{id:'a',text:'두통이 있다.'}]};
 const cache = new Map();
 let reads = 0;
 const dependencies = {
  analyze:async()=>{reads++;return {...NO_DICTIONARY_IDENTITY,...emptyAnalysis};},
  status:async()=>NO_DICTIONARY_IDENTITY, cache
 };
 const run = entries=>runSentencePipeline(settings,event=>events.push(event),{
  ...dependencies,personalDictionary:{version:1,entries}
 });
 await run(dictionary.entries);
 await run([{prototype:'두통',origin:'頭通'}]);
 const replacements = events.filter(event=>event.type==='RESULTS').map(event=>event.results[0].annotations[0]?.replacement);
 assert.deepEqual(replacements,['頭痛','頭通']);
 assert.equal(reads,1);
});

test('optional POS round-trips and lets the existing review filter distinguish homographs',()=>{
 const text = '이상';
 const entries = [
  {prototype:text,origin:'異常',definition:'abnormality',part_of_speech:'명사'},
  {prototype:text,origin:'以上',definition:'higher',part_of_speech:'부사'}
 ];
 const imported = readPersonalDictionary(JSON.parse(JSON.stringify({version:1,entries})));
 assert.deepEqual(imported.entries,entries);
 const index = indexPersonalDictionary(imported,modes);
 const analysis = {...emptyAnalysis,repair_context:{kiwi_tokens:[{form:text,start:0,end:2,tag:'NNG'}]}};
 const offline = applyPersonalDictionary(text,analysis,index,{enabled:false});
 assert.deepEqual(offline.annotations.map(option=>option.replacement),['異常']);
 const reviewed = applyPersonalDictionary(text,analysis,index,{enabled:true});
 assert.deepEqual(reviewed.targets[0].options.map(option=>option.replacement),[text,'異常','以上']);
 assert.deepEqual(filterReviewTarget(reviewed.targets[0]).options.map(option=>option.replacement),[text,'異常']);
 assert.deepEqual(filterReviewTarget(reviewed.targets[0],{reviewPosFilter:false}).options.map(option=>option.replacement),[text,'異常','以上']);
 assert.deepEqual(applyPersonalDictionary(text,analysis,index,{enabled:false,reviewPosFilter:false}).annotations,[]);
});

test('IME headword separators and origin alternatives remain usable after import',()=>{
 const entries = [
  {prototype:'일산화-물',origin:'一酸化物'},
  {prototype:'한자^문화권',origin:'漢字文化圈'},
  {prototype:'공부하다',origin:'工夫'},
  {prototype:'찬성',origin:'贊成/賛成'}
 ];
 assert.deepEqual(readPersonalDictionary({version:1,entries}).entries,entries);
 assert.deepEqual(personalOriginPlans('일산화-물','一酸化物')[0].map(part=>part.replacement),['一酸化物']);
 assert.deepEqual(personalOriginPlans('한자^문화권','漢字文化圈')[0].map(part=>part.replacement),['漢字','文化圈']);
 assert.deepEqual(personalOriginPlans('공부하다','工夫')[0].map(part=>part.replacement),['工夫']);
 assert.deepEqual(personalOriginPlans('찬성','贊成/賛成').map(plan=>plan[0].replacement),['贊成','賛成']);
});

test('selective local-conversion review includes unique personal Hanja and loanword candidates',()=>{
 const entries=[{prototype:'두통',origin:'頭痛'},{prototype:'인터넷',origin:'Internet'},
  {prototype:'인터넷은행',origin:'Internet銀行'}];
 const index=indexPersonalDictionary({version:1,entries},modes);
 const text='두통 인터넷 인터넷은행';
 const reviewed=applyPersonalDictionary(text,emptyAnalysis,index,{enabled:true,reviewLocalConversions:true});
 assert.deepEqual(reviewed.annotations,[]);
 assert.deepEqual(reviewed.targets.map(t=>t.surface),['두통','인터넷','인터넷은행']);
 assert.deepEqual(reviewed.targets.map(t=>t.options.map(o=>o.replacement)),
  [['두통','頭痛'],['인터넷','Internet'],['인터넷은행','Internet銀行']]);
 for(const flags of [{enabled:true,reviewLocalConversions:false},{enabled:false,reviewLocalConversions:true}]){
  const local=applyPersonalDictionary(text,emptyAnalysis,index,flags);
  assert.deepEqual(local.annotations.map(a=>a.replacement),['頭痛','Internet','Internet','銀行']);
  assert.deepEqual(local.targets,[]);
 }
});
test('selective personal review respects original source spelling, names and cross-space boundaries',()=>{
 const text='두통 두통 한자 문화권';
 const protectedAnnotations=[
  {start:0,end:2,surface:'두통',replacement:'頭通',type:'hanja',evidence_source:'inline_hanja_parentheses'},
  {start:3,end:5,surface:'두통',replacement:'頭通',type:'hanja',proper_noun:true}
 ];
 const result=applyPersonalDictionary(text,{...emptyAnalysis,annotations:protectedAnnotations},
  indexPersonalDictionary(dictionary,modes),{enabled:true,reviewLocalConversions:true});
 assert.deepEqual(result.annotations,protectedAnnotations);
 assert.deepEqual(result.targets,[]);
});
test('pipeline sends an unambiguous personal entry to manual review, never publishes it locally, and honors null',async()=>{
 const events=[],cache=new Map(),signal=new AbortController().signal;
 const settings={operationId:'personal-selective-review',modes,reviewLocalConversions:true,
  sentences:[{id:'a',text:'두통이 있다.'}]};
 const session=createManualReviewSession({operationId:settings.operationId,signal,post:event=>{
  events.push(event);
  if(event.type==='MANUAL_REVIEW_REQUEST'){
   const response={batch_id:event.requestId,results:event.bindings.map(b=>({t:b.target_id,c:null}))};
   queueMicrotask(()=>session.submit({operationId:settings.operationId,requestId:event.requestId,text:JSON.stringify(response)}));
  }
 }});
 await runSentencePipeline(settings,e=>events.push(e),{
  signal,enabled:true,cache,personalDictionary:dictionary,status:async()=>NO_DICTIONARY_IDENTITY,
  analyze:async()=>({...NO_DICTIONARY_IDENTITY,...emptyAnalysis}),
  modelConfig:async()=>({manualReview:true,request:session.request,batchContextTier:'32k'})
 });
 const request=events.find(e=>e.type==='MANUAL_REVIEW_REQUEST');
 assert.ok(request,'personal conversion must enter actual model-review request');
 assert.match(request.text,/頭痛/);
 assert.ok(events.some(e=>e.type==='MANUAL_REVIEW_ACCEPTED'));
 assert.ok(events.some(e=>e.type==='DONE'));
 assert.ok(events.filter(e=>e.type==='RESULTS').every(e=>e.results.every(r=>r.annotations.length===0)));
});
