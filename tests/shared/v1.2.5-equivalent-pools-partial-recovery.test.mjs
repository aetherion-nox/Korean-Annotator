import test from 'node:test';
import assert from 'node:assert/strict';
import {buildReviewPayload,normalizePooledChoiceAnswers} from '../review-payload.js';
import {validateChoices} from '../choice-review.js';
import {createManualReviewSession} from '../manual-review.js';

const keep=surface=>({choice_id:null,type:'keep',replacement:surface,entry_id:null,definitions:[]});
const gloss='말하는 이가 대등한 관계에 있는 사람이나 아랫사람을 상대하여 자기를 가리키는 일인칭 대명사. 주격 조사 ‘가’나 보격 조사 ‘가’가 붙으면 ‘내’가 된다.';
const origin=(choice_id,replacement,entry_id=490411,extras={})=>({
 choice_id,type:'nonconversion',replacement,entry_id,definitions:[gloss],
 written_form:'나',part_of_speech:'대명사',...extras
});
const word=(target_id,surface,choice_id,replacement,entry_id=490411,extras={})=>({
 target_id,context:surface,surface,start:0,end:surface.length,
 options:[keep(surface),origin(choice_id,replacement,entry_id,extras)]
});
const config={reviewPosFilter:false,retryInvalidDictionaryChoices:true,discardInvalidReviewResults:false};

test('real-world na/nae morphology: visually equivalent no-op pools are accepted without changing target options',()=>{
 const original=word('t354','나','n2','나'),inflected=word('t379','내','n7','내');
 const built=buildReviewPayload('나 내가',[original,inflected],config);
 const [a,b]=built.payload.targets;
 assert.deepEqual(a.options,['p0']);
 assert.deepEqual(b.options,['p0']);
 assert.equal(a.options.includes('p1'),false);
 assert.equal(b.options.includes('p0'),true,'same base lexeme and no-op output share one pool');
 assert.deepEqual(built.choiceIndex.__noOpPoolIds,['p0']);
 const raw={results:[{t:'t379',c:'p0'}]};
 const resolved=normalizePooledChoiceAnswers(raw,built.choiceIndex);
 assert.deepEqual(resolved.results,[{t:'t379',c:'n7'}]);
 assert.deepEqual(raw.results,[{t:'t379',c:'p0'}],'never mutate original output');
 const accepted=validateChoices([inflected],resolved,config);
 assert.equal(accepted.accepted.length,1);
 assert.equal(accepted.accepted[0].option.type,'nonconversion');
 assert.equal(accepted.accepted[0].option.replacement,'내');
});

test('any nonconversion pool means no visible annotation, even when the source meaning differs',()=>{
 const source=word('source','나','n1','나');
 const target=word('target','내','n8','내',12345,
   {definitions:['unrelated sense'],written_form:'내',part_of_speech:'명사'});
 const {choiceIndex}=buildReviewPayload('나 내',[source,target],config);
 assert.ok(choiceIndex.__noOpPoolIds.includes('p0'));
 assert.deepEqual(normalizePooledChoiceAnswers({results:[{t:'target',c:'p0'}]},choiceIndex).results,
  [{t:'target',c:null}],'the output is unchanged, so the dictionary entry identity does not matter');
 assert.equal(normalizePooledChoiceAnswers({results:[{t:'target',c:'p999'}]},choiceIndex).results[0].c,'p999');
 assert.equal(normalizePooledChoiceAnswers({results:[{t:'target',c:'n0'}]},choiceIndex).results[0].c,'invalid_local_key:n0');
});

const hanja=(choice_id,replacement,entry_id=1)=>({
 choice_id,type:'hanja',replacement,entry_id,definitions:['unrelated dictionary definition'],
 written_form:'경제',part_of_speech:'명사'
});
const hanjaTarget=(target_id,surface,choice_id,replacement,entry_id)=>({
 target_id,context:surface,surface,start:0,end:surface.length,
 options:[keep(surface),hanja(choice_id,replacement,entry_id)]
});

test('Hanja candidates with different dictionary entry IDs match when the actual projected annotation is identical',()=>{
 const src=hanjaTarget('source','경제','c0','經濟',1);
 const dest=hanjaTarget('dest','경제','c9','經濟',999);
 const built=buildReviewPayload('',[src,dest],config);
 assert.deepEqual(built.payload.targets.map(t=>t.options),[['p0'],['p0']]);
 assert.deepEqual(built.choiceIndex.dest.p0,['c9']);
 assert.deepEqual(normalizePooledChoiceAnswers({results:[{t:'dest',c:'p0'}]},built.choiceIndex).results,
  [{t:'dest',c:'c9'}]);
 const selected=validateChoices([dest],{results:[{t:'dest',c:'c9'}]},config);
 assert.equal(selected.accepted.length,1);
});

test('safe suffix inflection: exact same Hanja run may be rebased onto an allowed local target option',()=>{
 const src=hanjaTarget('source','경제','c0','經濟',1);
 const dest=hanjaTarget('dest','경제가','c8','經濟가',999);
 const built=buildReviewPayload('',[src,dest],config);
 assert.deepEqual(built.choiceIndex.dest.p0,['c8']);
 assert.deepEqual(normalizePooledChoiceAnswers({results:[{t:'dest',c:'p0'}]},built.choiceIndex).results,
  [{t:'dest',c:'c8'}]);
});

test('different rendered annotations or ambiguous source locations remain invalid',()=>{
 const source=hanjaTarget('source','경제','c0','經濟',1);
 const mismatched=hanjaTarget('wrong','경제','c1','景帝',2);
 const multi=hanjaTarget('multi','경제경제','c2','經濟경제',3);
 const built=buildReviewPayload('',[source,mismatched,multi],config);
 assert.equal(built.choiceIndex.wrong.p0,undefined);
 assert.equal(built.choiceIndex.multi.p0,undefined,'repeated substring is ambiguous, no automatic alias');
 for(const id of ['wrong','multi']){
  assert.equal(normalizePooledChoiceAnswers({results:[{t:id,c:'p0'}]},built.choiceIndex).results[0].c,'p0');
 }
});

test('original target dictionary conversions remain eligible for exact-result recovery after model-facing POS filtering',()=>{
 const original=hanjaTarget('source','경제','c0','經濟',1);
 const dest={...hanjaTarget('dest','경제','c1','經濟',2),
  morphology:[{form:'경제',tag:'VV',start:0,end:2}],
  options:[keep('경제'),hanja('c1','經濟',2),{
   choice_id:'n1',type:'nonconversion',replacement:'경제',entry_id:3,
   definitions:['verb-like native form'],written_form:'경제',part_of_speech:'동사'
  }]};
 const built=buildReviewPayload('',[original,dest],{reviewPosFilter:true});
 assert.deepEqual(built.payload.targets[1].options.length,1,'POS-filtered Hanja must stay filtered');
 assert.deepEqual(built.choiceIndex.dest.p0,['c1'],'hidden noun sense is accessible only as exact-output recovery');
 const missing={...hanjaTarget('missing','경제','c0','經濟',1),options:[keep('경제')]};
 const builtEmpty=buildReviewPayload('',[original,missing],config);
 assert.equal(builtEmpty.choiceIndex.missing.p0,undefined);
});

test('multiple local choices with the SAME visible output are safe to canonicalize',()=>{
 const source=hanjaTarget('source','경제','c0','經濟',1);
 const dest=hanjaTarget('dest','경제','c1','經濟',2);
 dest.options.push(hanja('c2','經濟',3));
 const built=buildReviewPayload('',[source,dest],config);
 assert.deepEqual(built.choiceIndex.dest.p0,['c1']);
});

test('manual reviewer accepts na/nae same-output alias without requiring an unnecessary correction',async()=>{
 const events=[],session=createManualReviewSession({operationId:'equivalent',post:x=>events.push(x)});
 const done=session.request({...config,context:'나 내가'},[
  word('original0','나','n2','나'),word('original1','내','n7','내')
 ]);
 const prompt=events.find(e=>e.type==='MANUAL_REVIEW_REQUEST');
 assert.deepEqual(prompt.choiceIndex.__noOpPoolIds,['p0']);
 const ok=session.submit({operationId:'equivalent',requestId:prompt.requestId,
  text:JSON.stringify({batch_id:prompt.requestId,results:[{t:'t0',c:'p0'},{t:'t1',c:'p0'}]})});
 assert.equal(ok,true);
 assert.deepEqual((await done).results,[{t:'original0',c:'n2'},{t:'original1',c:'n7'}]);
});
