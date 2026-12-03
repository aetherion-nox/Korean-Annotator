// Test adapter: simulate the provider's wire protocol, never smuggle raw internal
// local IDs through validation. A fixture requesting a hidden choice must fail.
import assert from 'node:assert/strict';
import {buildReviewPayload} from '../review-payload.js';

export function mockProviderChoices(config, targets, localChoice){
 const {payload,choiceIndex}=buildReviewPayload(config.context||'',targets,config);
 return {results:targets.map(target=>{
  const value=localChoice(target);
  if(value===null||config.manualReview===true)return {t:target.target_id,c:value};
  const visible=payload.targets.find(row=>row.target_id===target.target_id).options;
  const id=visible.find(key=>choiceIndex[target.target_id]?.[key]?.includes(value));
  assert.ok(id,`Fixture choice ${value} was not exposed for model target ${target.target_id}`);
  return {t:target.target_id,c:id};
 })};
}
