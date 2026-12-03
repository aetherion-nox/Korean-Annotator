import {buildReviewInstructions,buildReviewPayload,buildManualPrompt} from '../review-payload.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeWithoutDictionary,NO_DICTIONARY_IDENTITY,MASKED_DICTIONARY_IDENTITY,applyMaskedNativeProtection,maskedDictionaryIdentity} from '../no-dictionary-analysis.js';
import {engineConfig} from '../local-engine.js';
test('mask uses a distinct identity and no candidate senses',()=>{
 const text='기사',tokens=[{position:0,length:2,tag:'NNG',str:text}];
 const normal=analyzeWithoutDictionary(text,tokens,{allowNoDictionary:true,hanja:true});
 const masked=analyzeWithoutDictionary(text,tokens,{allowNoDictionary:true,hanja:true,maskDictionarySenses:true});
 assert.equal(normal.dictionary_fingerprint,NO_DICTIONARY_IDENTITY.dictionary_fingerprint);
 assert.equal(masked.dictionary_fingerprint,MASKED_DICTIONARY_IDENTITY.dictionary_fingerprint);
 assert.notEqual(normal.dictionary_fingerprint,masked.dictionary_fingerprint);
 assert.equal(masked.masked_dictionary,true);
 assert.deepEqual(masked.annotations,[]);
 assert.equal(masked.targets.length,1);
 assert.deepEqual(masked.targets[0].options.map(o=>o.type),['keep']);
});
test('mask is off by default and inactive without either experimental type',async()=>{
 const original=globalThis.chrome;
 try{
  let saved={};globalThis.chrome={storage:{local:{get:async()=>saved}}};
  assert.equal((await engineConfig()).maskDictionarySenses,false);
  saved={maskDictionarySenses:true,experimentalHanja:false,experimentalLoanword:false};
  assert.equal((await engineConfig()).maskDictionarySenses,false);
  saved.experimentalLoanword=true;
  assert.equal((await engineConfig()).maskDictionarySenses,true);
 }finally{globalThis.chrome=original;}
});

test('masked native guard removes exact targets and prevents smart repair over their ranges',()=>{
 const text='사람 기사',tokens=[{position:0,length:2,tag:'NNG',str:'사람'},{position:3,length:2,tag:'NNG',str:'기사'}];
 const raw=analyzeWithoutDictionary(text,tokens,{allowNoDictionary:true,hanja:true,maskDictionarySenses:true});
 const guarded=applyMaskedNativeProtection(raw,[[0,2]],'fixture-dict');
 assert.deepEqual(guarded.targets.map(t=>t.surface),['기사']);
 assert.deepEqual(guarded.targets[0].options.map(o=>o.type),['keep']);
 assert.deepEqual(guarded.repair_context.protected_ranges,[[0,2]]);
 assert.equal(guarded.stats.masked_native_kept,1);
 assert.equal(guarded.dictionary_fingerprint,maskedDictionaryIdentity('fixture-dict').dictionary_fingerprint);
 assert.notEqual(guarded.dictionary_fingerprint,maskedDictionaryIdentity('other-dict').dictionary_fingerprint);
});

test('masked dictionary review uses independent origin instructions and never exposes protected words as choices',()=>{
 const text='사람 경제';
 const tokens=[{position:0,length:2,tag:'NNG',str:'사람'},{position:3,length:2,tag:'NNG',str:'경제'}];
 const analysis=applyMaskedNativeProtection(analyzeWithoutDictionary(text,tokens,{allowNoDictionary:true,hanja:true,maskDictionarySenses:true}),[[0,2]],'fixture');
 const config={dictionaryFree:analysis.dictionary_free,experimentalHanja:true,smartSegmentation:true};
 const targets=analysis.targets.map(t=>({...t,repair_context:analysis.repair_context}));
 const {payload}=buildReviewPayload(text,targets,config);
 assert.deepEqual(payload.candidates,[]);
 assert.deepEqual(payload.targets[0].options,[]);
 assert.deepEqual(payload.sentences[0].protected_ranges,[[0,2]]);
 assert.match(buildReviewInstructions(config),/no external dictionary/i);
 assert.doesNotMatch(buildReviewInstructions(config),/using the supplied dictionary senses/);
 assert.match(buildManualPrompt(text,targets,'masked',config),/authentic generated origin/);
 assert.match(buildReviewInstructions({experimentalHanja:true}),/using the supplied dictionary senses/);
});

test('review switches are mutually exclusive but allow both off',async()=>{
 const {engineSwitchValues}=await import('../engine-defaults.js');
 const fs=await import('node:fs');
 assert.equal(engineSwitchValues({reviewAllCandidates:true,reviewLocalConversions:true}).reviewLocalConversions,false);
 assert.equal(engineSwitchValues({reviewAllCandidates:false,reviewLocalConversions:false}).reviewAllCandidates,false);
 const ui=fs.readFileSync(new URL('../engine-settings.js',import.meta.url),'utf8');
 assert.match(ui,/changed==='reviewAllCandidates'.*reviewLocalConversions'\)\.checked=false/);
 assert.match(ui,/changed==='reviewLocalConversions'.*reviewAllCandidates'\)\.checked=false/);
});
