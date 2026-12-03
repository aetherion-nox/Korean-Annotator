import {engineSwitchValues} from './engine-defaults.js';
const row=document.getElementById('maskDictionarySensesRow'),input=document.getElementById('maskDictionarySenses');
const keys=['maskDictionarySenses','enableModelReview','experimentalHanja','experimentalLoanword'];
async function sync(){
 const saved=await chrome.storage.local.get(keys),flags=engineSwitchValues(saved);
 const available=flags.experimentalHanja||flags.experimentalLoanword;
 row.hidden=!available;row.style.display=available?'':'none';
 input.checked=available&&saved.maskDictionarySenses===true;
 input.disabled=!available;
}
input.addEventListener('change',()=>chrome.storage.local.set({maskDictionarySenses:input.checked}).catch(console.error));
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&keys.some(k=>k in changes))sync().catch(console.error);});
sync().catch(console.error);
