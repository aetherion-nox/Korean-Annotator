import {validateModelHanjaReadings} from './hanja-reading-check.js';
import {reviewOptionPosCompatibility} from './review-pos.js';

export const PERSONAL_DICTIONARY_KEY = 'kraPersonalDictionaryV1';
const HANGUL = /^[가-힣]+(?: [가-힣]+)*$/u;
const IME_HEADWORD = /^[가-힣]+(?:[ ^·ㆍ・-][가-힣]+)*$/u;
const IME_ORIGIN = /^[\p{L}\p{N}\p{Mn}\p{Mc}\p{Zs}‐‑'’.,·ㆍ・/-]+$/u;
const PURE_HANJA = /^\p{Script=Han}+$/u;
const NATIVE_ENDINGS = ['스럽다','답다','롭다','하다','되다','시키다','적'];
const UNITS = /[가-힣 ]+|\p{Script=Han}+|[\p{Script=Latin}\p{M}0-9 .,·ㆍ・'’()/&+‐‑\-]+/gu;
const PARTICLE = /^(?:에서|에게서|에게|한테서|한테|께서|으로|로부터|까지|부터|보다|처럼|마저|조차|이라도|라도|이나|나|은|는|이|가|을|를|에|께|도|만|의|와|과|로)$/u;
const WORD_CHAR = /[\p{L}\p{M}\p{N}_]/u;

export function normalizePersonalEntry(value) {
 const clean = input => typeof input === 'string' ? input.normalize('NFC').trim() : '';
 const prototype = clean(value?.prototype);
 const origin = clean(value?.origin);
 const definition = clean(value?.definition);
 const pos = clean(value?.part_of_speech);
 if (!IME_HEADWORD.test(prototype) || prototype.length > 80 ||
     !IME_ORIGIN.test(origin) || !/\p{L}/u.test(origin) || origin.length > 220 ||
     definition.length > 4000 || (value.definition != null && typeof value.definition !== 'string')) {
  throw Error('请输入谚文原型和有效词源，释义可留空。');
 }
 if (pos.length > 80 || /[<>\p{Cc}]/u.test(pos) ||
     (value.part_of_speech !== undefined && typeof value.part_of_speech !== 'string')) {
  throw Error('词性须为 80 字以内的文本。');
 }
 return {prototype, origin, ...(definition ? {definition} : {}), ...(pos ? {part_of_speech:pos} : {})};
}

export function readPersonalDictionary(data) {
 if (data?.version !== 1 || !Array.isArray(data.entries)) throw Error('请选择 version 1 自建词典 JSON。');
 const entries = [], errors = [], seen = new Set();
 for (const [index, value] of data.entries.entries()) {
  try {
   const entry = normalizePersonalEntry(value);
   const key = JSON.stringify(entry);
   if (seen.has(key)) {
    errors.push({index, reason:'重复词条'});
    continue;
   }
   seen.add(key);
   entries.push(entry);
  } catch (error) {
   errors.push({index, reason:error.message});
  }
 }
 return {entries, errors};
}

export async function getPersonalDictionary() {
 const stored = await globalThis.chrome?.storage?.local?.get(PERSONAL_DICTIONARY_KEY);
 return stored?.[PERSONAL_DICTIONARY_KEY] ?? {version:1, entries:[]};
}

function surfaceFor(prototype) {
 return prototype.replaceAll('-','').replace(/[^가-힣 ]/gu,' ');
}

export function personalOriginPlans(prototype, origin) {
 const headword = surfaceFor(prototype);
 const alternatives = origin.split('/').map(value=>value.trim());
 const variants = alternatives.length>1 && alternatives.every(value=>PURE_HANJA.test(value)) ? alternatives : [origin];
 return variants.map(spelling => {
  if (PURE_HANJA.test(spelling)) {
   const length = headword.replaceAll(' ','').length - [...spelling].length;
   const ending = NATIVE_ENDINGS.find(suffix=>suffix.length===length && headword.endsWith(suffix));
   if (ending) spelling += ending;
   if (headword.includes(' ') && PURE_HANJA.test(spelling)) {
    const letters = [...spelling];
    if (headword.replaceAll(' ','').length === letters.length) {
     spelling = headword.split(' ').map(word=>letters.splice(0,word.length).join('')).join(' ');
    }
   }
  }
  return alignPersonalOrigin(headword,spelling);
 }).filter(Boolean);
}

export function alignPersonalOrigin(headword, origin) {
 // Whitespace between source components is handled separately from spaces
 // inside an English origin such as "World Cup".
 if (!HANGUL.test(headword)) return null;
 if (headword.includes(' ')) {
  const words = headword.split(' '), origins = origin.split(/ +/u);
  if (words.length !== origins.length) return null;
  let offset = 0;
  const segments = [];
  for (const [i, word] of words.entries()) {
   if (word !== origins[i]) {
    const plan = alignPersonalOrigin(word, origins[i]);
    if (!plan) return null;
    segments.push(...plan.map(part => ({...part,start:part.start+offset,end:part.end+offset})));
   }
   offset += word.length + 1;
  }
  return segments.length ? segments : null;
 }
 const units = origin.match(UNITS);
 if (!units || units.join('') !== origin || units.length > 24) return null;
 const parts = units.map(raw => {
  const value = raw.trim();
  if (/^[가-힣]+$/u.test(value)) return {value,type:'anchor'};
  if (/^\p{Script=Han}+$/u.test(value)) return {value,type:'hanja'};
  if (/\p{Script=Latin}/u.test(value)) return {value,type:'loanword'};
  return null;
 }).filter(part => part !== null);
 if (!parts.length || units.some(raw => raw.trim() && !/^[가-힣]+$|^\p{Script=Han}+$|\p{Script=Latin}/u.test(raw.trim()))) return null;
 // Require a unique best alignment. Known readings can distinguish splits
 // with multiple Latin runs while an unfamiliar Hanja reading stays usable.
 const memo = new Map();
 function visit(i, start) {
  if (i === parts.length) return start === headword.length ? {score:0,count:1,segments:[]} : null;
  const key = i * (headword.length + 1) + start;
  if (memo.has(key)) return memo.get(key);
  const {value,type} = parts[i];
  const firstEnd = start + (type === 'loanword' ? 1 : [...value].length);
  const lastEnd = type === 'loanword' ? headword.length - (parts.length - i - 1) : firstEnd;
  let best = null;
  for (let end = firstEnd; end <= Math.min(lastEnd,headword.length); end++) {
   const surface = headword.slice(start,end);
   if (type === 'anchor' && surface !== value) continue;
   const rest = visit(i+1,end);
   if (!rest) continue;
   const segment = {start,end,surface,replacement:value,type};
   const reading = type === 'hanja' ? validateModelHanjaReadings(headword,[segment]).status : '';
   const score = rest.score + (reading === 'matched' ? 2 : reading === 'mismatch' ? -2 : 0);
   if (!best || score > best.score)
    best = {score,count:rest.count,segments:type === 'anchor' ? rest.segments : [segment,...rest.segments]};
   else if (score === best.score) best = {...best,count:2};
  }
  memo.set(key,best);
  return best;
 }
 const result = visit(0,0);
 return result?.count === 1 && result.segments.length ? result.segments : null;
}

export function indexPersonalDictionary(dictionary, modes) {
 const index = new Map();
 for (const [number, entry] of dictionary.entries.entries()) {
  const headword = surfaceFor(entry.prototype);
  const choices = index.get(headword) ?? [];
  for (const [variant,plan] of personalOriginPlans(entry.prototype,entry.origin).entries()) {
   const segments = plan.filter(part => modes[part.type]);
   if (!segments.length) continue;
   let replacement = headword;
   for (const part of [...segments].reverse()) {
    replacement = replacement.slice(0,part.start) + part.replacement + replacement.slice(part.end);
   }
   const type = segments.every(part => part.type === segments[0].type) ? segments[0].type : 'mixed';
   const option = {entry_id:'personal-'+number+'-'+variant, type, replacement, segments,
    definitions:entry.definition ? [entry.definition] : [],
    ...(entry.part_of_speech ? {part_of_speech:entry.part_of_speech,written_form:headword} : {})};
   const same = choices.find(item => item.type === type && item.replacement === replacement &&
    item.part_of_speech === option.part_of_speech &&
    JSON.stringify(item.segments) === JSON.stringify(segments));
   if (same) same.definitions = [...new Set([...same.definitions,...option.definitions])];
   else choices.push(option);
  }
  if (choices.length) index.set(headword,choices);
 }
 const byFirst = new Map();
 for (const [headword,choices] of index) {
  const candidates = byFirst.get(headword[0]) ?? [];
  candidates.push({headword,choices});
  byFirst.set(headword[0],candidates);
 }
 for (const candidates of byFirst.values()) candidates.sort((a,b)=>b.headword.length-a.headword.length);
 return byFirst;
}

export function applyPersonalDictionary(text, analysis, index, {enabled,reviewAll,reviewLocalConversions=false,selected,reviewPosFilter=true}) {
 if (!index.size) return analysis;
 const annotations = [...analysis.annotations], targets = [...analysis.targets];
 const spans = [...annotations,...targets].sort((a,b)=>a.start-b.start);
 const protectedRanges = analysis.repair_context?.protected_ranges ?? [];
 let spanIndex = 0, occupiedUntil = 0, changed = false;
 const targetsRemoved = new Set(), annotationsRemoved = new Set();
 for (const run of text.matchAll(/[가-힣]+/gu)) {
  const start = run.index;
  if (start < occupiedUntil || WORD_CHAR.test([...text.slice(Math.max(0,start-2),start)].at(-1) ?? '')) continue;
  while (spans[spanIndex]?.end <= start) spanIndex++;
  for (const {headword,choices:personalChoices} of index.get(run[0][0]) ?? []) {
   if (!text.startsWith(headword,start)) continue;
   const end = start + headword.length;
   const right = text.slice(end).match(/^[가-힣]+/u)?.[0] ?? '';
   if (right && !PARTICLE.test(right)) continue;
   if (WORD_CHAR.test(String.fromCodePoint(text.codePointAt(end+right.length) ?? 32))) continue;
   if (selected && !selected.some(range=>range.start<=start && end<=range.end)) continue;
   if (protectedRanges.some(range=>(range.start ?? range[0])<end && start<(range.end ?? range[1]))) continue;
   const overlaps = [];
   for (let j = spanIndex; spans[j]?.start < end; j++) overlaps.push(spans[j]);
   if (overlaps.some(item=>item.start<start || item.end>end ||
       item.evidence_source==='inline_hanja_parentheses' || item.proper_noun || item.suspected_person_name ||
       item.dictionary_person_name)) continue;
   const owner = overlaps.find(item=>item.target_id && item.start===start && item.end===end);
   const morphology = owner?.morphology ?? analysis.repair_context?.kiwi_tokens?.filter(token=>
    token.start<end && start<token.end);
   const occurrence = {start,end,surface:headword,morphology};
   const compatibleChoices = reviewPosFilter ? personalChoices.filter(choice=>
    reviewOptionPosCompatibility(occurrence,choice)!==false) : personalChoices;
   const choices = enabled ? personalChoices : compatibleChoices;
   if (!choices.length) continue;
   const disagreement = compatibleChoices.length!==personalChoices.length;
   // Keep independent meanings when a phrase cannot be applied locally.
   const needsReview = enabled && (reviewAll || reviewLocalConversions || disagreement || choices.length>1 ||
    owner?.options.some(option=>option.type!=='keep' && !choices.some(choice=>
     choice.type===option.type && choice.replacement===option.replacement &&
     (choice.part_of_speech ?? null)===(option.part_of_speech ?? null))));
   // A multiword entry can project locally, but model targets follow the
   // existing single-word boundary contract.
   if (needsReview && (headword.includes(' ') || (overlaps.length && !owner))) continue;
   if (!needsReview && choices.length!==1) continue;
   for (const item of overlaps) (item.target_id ? targetsRemoved : annotationsRemoved).add(item);
   if (needsReview) {
    const options = [...(owner?.options ?? [{choice_id:null,type:'keep',replacement:headword,entry_id:null,definitions:[]}])];
    for (const choice of choices) {
     const existing = options.findIndex(option=>option.type===choice.type &&
      option.replacement===choice.replacement && (option.part_of_speech ?? null)===(choice.part_of_speech ?? null));
     if (existing < 0) options.push({...choice,choice_id:choice.entry_id});
     else options[existing] = {...options[existing],definitions:[...new Set([...options[existing].definitions,...choice.definitions])]};
    }
    targets.push({...owner,target_id:owner?.target_id ?? 'personal-'+start,start,end,surface:headword,context:text,
     ...(morphology?.length ? {morphology} : {}),options});
   } else {
    annotations.push(...choices[0].segments.map(part=>({...part,start:part.start+start,end:part.end+start,
     confidence:1,entry_id:choices[0].entry_id,evidence_source:'personal_dictionary'})));
   }
   occupiedUntil = end;
   changed = true;
   break;
  }
 }
 if (!changed) return analysis;
 const finalAnnotations = annotations.filter(item=>!annotationsRemoved.has(item)).sort((a,b)=>a.start-b.start);
 const finalTargets = targets.filter(item=>!targetsRemoved.has(item)).sort((a,b)=>a.start-b.start);
 return {...analysis,annotations:finalAnnotations,targets:finalTargets,
  stats:{...analysis.stats,local_determined:finalAnnotations.length,pending:finalTargets.length}};
}
