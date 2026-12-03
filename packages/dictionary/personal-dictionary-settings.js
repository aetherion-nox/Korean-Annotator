import {personalOriginPlans,getPersonalDictionary,normalizePersonalEntry,
 PERSONAL_DICTIONARY_KEY,readPersonalDictionary} from './personal-dictionary.js';

const panel = document.querySelector('#personalDictionary');
const form = panel.querySelector('form');
const field = name => form.elements.namedItem(name);
const search = panel.querySelector('input[type="search"]');
const list = panel.querySelector('ul');
const status = panel.querySelector('[role="status"]');
const cancel = panel.querySelector('[data-cancel]');
const fileInput = panel.querySelector('input[type="file"]');
let entries = [], editing = null;

const keyFor = entry => JSON.stringify(entry);
function resetForm() {
 editing = null;
 form.reset();
 cancel.hidden = true;
}
function render() {
 const query = search.value.trim().normalize('NFC').toLowerCase();
 const matches = entries.filter(entry=>Object.values(entry).some(value=>value.toLowerCase().includes(query)));
 list.replaceChildren();
 for (const entry of matches) {
  const row = document.createElement('li');
  const label = document.createElement('span');
  label.textContent = [entry.prototype,entry.origin,entry.part_of_speech,entry.definition].filter(Boolean).join('　');
  row.append(label);
  for (const [title, handler] of [
   ['编辑',()=> {
    editing = keyFor(entry);
    for (const name of ['prototype','origin','definition','part_of_speech']) field(name).value = entry[name] ?? '';
    cancel.hidden = false;
    field('prototype').focus();
   }],
   ['删除',()=> run(async()=> {
    await mutate(rows=>rows.filter(item=>keyFor(item)!==keyFor(entry)));
    if (editing===keyFor(entry)) resetForm();
    status.textContent = '已删除词条。';
   })]
  ]) {
   const button = document.createElement('button');
   button.type = 'button';
   button.textContent = title;
   button.addEventListener('click',handler);
   row.append(' ',button);
  }
  list.append(row);
 }
 panel.querySelector('[data-count]').textContent = `显示 ${matches.length}／${entries.length} 条`;
}
async function refresh() {
 ({entries} = await getPersonalDictionary());
 render();
}
function run(action) {
 return action().catch(error=>{status.textContent = error.message;});
}
async function mutate(transform) {
 await navigator.locks.request(PERSONAL_DICTIONARY_KEY,async()=> {
  const current = await getPersonalDictionary();
  const next = transform(current.entries);
  await chrome.storage.local.set({[PERSONAL_DICTIONARY_KEY]:{version:1,entries:next}});
 });
 await refresh();
}
chrome.storage.onChanged.addListener((changes,area)=> {
 if (area==='local' && PERSONAL_DICTIONARY_KEY in changes) run(refresh);
});
search.addEventListener('input',render);
cancel.addEventListener('click',resetForm);
form.addEventListener('submit',event=> {
 event.preventDefault();
 run(async()=> {
  const entry = normalizePersonalEntry(Object.fromEntries(new FormData(form)));
  const aligned = personalOriginPlans(entry.prototype,entry.origin).length>0;
  const original = editing;
  await mutate(rows=> {
   const index = original===null ? -1 : rows.findIndex(item=>keyFor(item)===original);
   if (original!==null && index<0) throw Error('此词条已在其他设置页修改，请重新选择。');
   if (rows.some((item,i)=>i!==index && keyFor(item)===keyFor(entry))) throw Error('此词条已存在。');
   if (index<0) return [...rows,entry];
   return rows.map((item,i)=>i===index ? entry : item);
  });
  resetForm();
  status.textContent = aligned ? '已保存词条。' : '已保存词条。当前无法对齐词源，本条只参与 JSON 交换。';
 });
});
panel.querySelector('[data-import]').addEventListener('click',()=> fileInput.click());
fileInput.addEventListener('change',()=> {
 const [file] = fileInput.files;
 fileInput.value = '';
 if (!file) return;
 run(async()=> {
  const {entries:imported,errors} = readPersonalDictionary(JSON.parse(await file.text()));
  let added = 0, duplicates = 0, unaligned = 0;
  if (imported.length) await mutate(rows=> {
   const seen = new Set(rows.map(keyFor));
   const additions = [];
   for (const entry of imported) {
    const key = keyFor(entry);
    if (seen.has(key)) { duplicates++; continue; }
    seen.add(key);
    additions.push(entry);
    if (!personalOriginPlans(entry.prototype,entry.origin).length) unaligned++;
   }
   added = additions.length;
   return [...rows,...additions];
  });
  status.textContent = [
   `已合并 ${added} 条，跳过 ${duplicates+errors.length} 条。`,
   ...(unaligned ? [`${unaligned} 条保留供 JSON 交换，当前无法对齐词源。`] : []),
   ...errors.slice(0,5).map(error=>`第 ${error.index+1} 条：${error.reason}`)
  ].join(' ');
 });
});
panel.querySelector('[data-export]').addEventListener('click',()=> run(async()=> {
 const dictionary = await getPersonalDictionary();
 const blob = new Blob([JSON.stringify(dictionary,null,2)+'\n'],{type:'application/json'});
 const url = URL.createObjectURL(blob);
 const link = document.createElement('a');
 link.href = url;
 link.download = 'korean-personal-dictionary.json';
 link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
 status.textContent = `已导出 ${dictionary.entries.length} 条词条。`;
}));
run(refresh);
