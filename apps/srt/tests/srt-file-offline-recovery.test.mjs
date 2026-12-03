import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSrt,mergeSrtResults,renderSrt,snapshotConfirmedSrtResults} from '../srt-core.js';

const clip='1\n00:00:00,000 --> 00:00:03,000\n학교 정부\n\n';
function setup(){
 const document=parseSrt(clip),[{id}]=document.sentences;
 const state=new Map();
 const a={start:0,end:2,surface:'학교',replacement:'學校',type:'hanja'};
 const b={start:3,end:5,surface:'정부',replacement:'政府',type:'hanja'};
 const result=(annotations,provisional=false)=>mergeSrtResults(state,{type:'RESULTS',source:'model',provisional,results:[{id,annotations}]});
 return {document,state,a,b,result};
}

test('SRT partial export keeps prior decisions but never exports tentative values',()=>{
 const {document,state,a,b,result}=setup();
 result([a]);
 result([a,b],true);
 assert.match(renderSrt(document,state),/學校\(학교\) 政府\(정부\)/);
 const confirmed=snapshotConfirmedSrtResults(state);
 assert.match(renderSrt(document,confirmed),/學校\(학교\) 정부/);
 assert.doesNotMatch(renderSrt(document,confirmed),/政府/);
});
test('SRT correction and replay preserve a single annotation per source span',()=>{
 const {document,state,a,b,result}=setup();
 result([a]); result([a,b]);
 const expected=renderSrt(document,snapshotConfirmedSrtResults(state));
 result([a,b]);
 assert.equal(renderSrt(document,snapshotConfirmedSrtResults(state)),expected);
 assert.equal(expected.match(/學校/g)?.length,1);
 assert.equal(expected.match(/政府/g)?.length,1);
 assert.match(expected,/00:00:00,000 --> 00:00:03,000/);
});
test('SRT stale source revision aborts at the file boundary without writing a partial export',()=>{
 const {document,state,a,result}=setup();
 result([a]);
 const stale={...document,source:document.source.replace('학교','회계')};
 assert.throws(()=>renderSrt(stale,snapshotConfirmedSrtResults(state)),/原文与分析位置不一致/);
 assert.match(renderSrt(document,snapshotConfirmedSrtResults(state)),/學校\(학교\)/);
});
test('SRT rollback drops tentative conversions without erasing the completed subset',()=>{
 const {document,state,a,b,result}=setup();
 result([a]); result([a,b],true);
 assert.match(renderSrt(document,state),/政府/);
 mergeSrtResults(state,{type:'ROLLBACK_PREVIEWS'});
 assert.doesNotMatch(renderSrt(document,state),/政府/);
 assert.match(renderSrt(document,state),/學校\(학교\)/);
});
