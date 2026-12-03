import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeSrtResults,snapshotConfirmedSrtResults} from '../srt-core.js';

test('model null overrides a locally determined conversion',()=>{
 const state=new Map();
 mergeSrtResults(state,{type:'RESULTS',source:'local',results:[{id:'s1',annotations:[{start:0,end:2,surface:'경제',replacement:'經濟',type:'hanja'}]}]});
 assert.equal(state.get('s1').length,1);
 mergeSrtResults(state,{type:'RESULTS',source:'model',replaceModel:true,results:[{id:'s1',annotations:[],reviewed:[{start:0,end:2,surface:'경제'}]}]});
 assert.equal(state.get('s1').length,0);
 mergeSrtResults(state,{type:'ROLLBACK_PREVIEWS'});
 assert.equal(state.get('s1').length,0);
});

test('rollback restores committed model spans after a provisional preview',()=>{
 const state=new Map();
 mergeSrtResults(state,{type:'RESULTS',source:'local',results:[{id:'s1',annotations:[{start:0,end:2,surface:'경제',replacement:'經濟',type:'hanja'}]}]});
 mergeSrtResults(state,{type:'RESULTS',source:'model',replaceModel:true,results:[{id:'s1',annotations:[],reviewed:[{start:0,end:2,surface:'경제'}]}]});
 mergeSrtResults(state,{type:'RESULTS',source:'model',replaceModel:true,provisional:true,results:[{id:'s1',annotations:[{start:0,end:2,surface:'경제',replacement:'經濟',type:'hanja'}],reviewed:[{start:0,end:2,surface:'경제'}]}]});
 assert.equal(state.get('s1').length,1);
 mergeSrtResults(state,{type:'ROLLBACK_PREVIEWS'});
 assert.equal(state.get('s1').length,0);
});

test('paused export excludes provisional replacement without changing live review state',()=>{
 const state=new Map();
 const local={start:0,end:2,surface:'경제',replacement:'經濟',type:'hanja'};
 const pending={start:0,end:2,surface:'경제',replacement:'經貿',type:'hanja'};
 mergeSrtResults(state,{type:'RESULTS',source:'local',results:[{id:'s0',annotations:[local]}]});
 mergeSrtResults(state,{type:'RESULTS',source:'model',provisional:true,results:[{id:'s0',annotations:[pending],reviewed:[{start:0,end:2,surface:'경제'}]}]});
 assert.equal(state.get('s0')[0].replacement,'經貿');
 const saved=snapshotConfirmedSrtResults(state);
 assert.deepEqual(saved.get('s0').map(a=>a.replacement),['經濟']);
 assert.deepEqual(state.get('s0').map(a=>a.replacement),['經貿']);
});

test('paused export preserves a committed model null against later provisional changes',()=>{
 const state=new Map();
 const local={start:0,end:2,surface:'경제',replacement:'經濟',type:'hanja'};
 const preview={start:0,end:2,surface:'경제',replacement:'經貿',type:'hanja'};
 mergeSrtResults(state,{type:'RESULTS',source:'local',results:[{id:'s0',annotations:[local]}]});
 mergeSrtResults(state,{type:'RESULTS',source:'model',results:[{id:'s0',annotations:[],reviewed:[{start:0,end:2,surface:'경제'}]}]});
 mergeSrtResults(state,{type:'RESULTS',source:'model',provisional:true,results:[{id:'s0',annotations:[preview],reviewed:[]}]});
 const saved=snapshotConfirmedSrtResults(state);
 assert.equal(saved.get('s0').length,0);
 assert.deepEqual(state.get('s0').map(a=>a.replacement),['經貿']);
});

test('transport disconnect retains validated preview while explicit rollback still discards unfinished previews',()=>{
 const state=new Map();
 const annotation={start:0,end:2,surface:'경제',replacement:'經濟',type:'hanja'};
 mergeSrtResults(state,{type:'RESULTS',source:'model',provisional:true,results:[{id:'s1',annotations:[annotation],reviewed:[{start:0,end:2,surface:'경제'}]}]});
 assert.equal(snapshotConfirmedSrtResults(state).get('s1').length,0);
 mergeSrtResults(state,{type:'COMMIT_VALIDATED_PREVIEWS'});
 mergeSrtResults(state,{type:'ROLLBACK_PREVIEWS'});
 assert.equal(snapshotConfirmedSrtResults(state).get('s1')[0].replacement,'經濟');
});
