import test from 'node:test';
import assert from 'node:assert/strict';
import {partitionMergedManualRecovery} from '../manual-merged-recovery.js';

test('merged iframe offline partition keeps each private p mapping and target ownership separate',()=>{
 const routing=[
  {sentenceId:'frame0',frameId:0,operationId:'top',localId:'p0'},
  {sentenceId:'frame1',frameId:1,operationId:'child',localId:'p0'}
 ];
 const backup={requestId:'merged',choiceIndex:{t0:{p0:['c0']},t1:{p1:['c1']}},
  bindings:[
   {target_id:'t0',sentenceId:'frame0',choices:[{choice_id:'c0'}]},
   {target_id:'t1',sentenceId:'frame1',choices:[{choice_id:'c1'}]}
  ]};
 const payload={format:'shared-pools-v5',batch_id:'merged',
  sentences:[{sentence_id:'frame0',text:'가'},{sentence_id:'frame1',text:'나'}],
  targets:[{target_id:'t0',sentence_id:'frame0',options:['p0']},
   {target_id:'t1',sentence_id:'frame1',options:['p1']}],
  candidates:[{candidate_id:'p0',replacement:'可'},{candidate_id:'p1',replacement:'羅'}]};
 const routed=partitionMergedManualRecovery(routing,{...backup,smartSegmentation:true},
  {batch_id:'merged',results:[{t:'t0',c:'p0'},{t:'t1',c:'p1'}]},
  'PROMPT\n'+JSON.stringify(payload));
 assert.equal(routed.length,2);
 assert.deepEqual(routed[0].backup.choiceIndex,{t0:{p0:['c0']}});
 assert.deepEqual(routed[1].backup.choiceIndex,{t1:{p1:['c1']}});
 for(const frame of routed){
  const data=JSON.parse(frame.originalPrompt.slice(frame.originalPrompt.indexOf('{"format":"shared-pools-v5"')));
  assert.equal(data.targets.length,1);
  assert.equal(data.candidates.length,1);
  assert.equal(data.targets[0].options.length,1);
 }
});
