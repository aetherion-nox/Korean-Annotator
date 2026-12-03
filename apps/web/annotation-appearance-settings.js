import {APPEARANCE_KEY,DEFAULT_APPEARANCE,normalizeAnnotationAppearance,applyAnnotationAppearance} from './annotation-appearance.js';
const $=id=>document.getElementById(id);
const size=$('annotationSize'),opacity=$('annotationOpacity'),underline=$('experimentalUnderline'),hangul=$('hangulDisplay'),loanword=$('loanwordDisplay'),preview=$('annotationAppearancePreview');
const hangulLabels={
 'zh-CN':['汉字词上方谚文','全部显示（默认）','悬停／轻点显示','不显示'],
 'zh-TW':['漢字詞上方諺文','全部顯示（預設）','懸停／輕觸顯示','不顯示'],
 en:['Hangul above Hanja','Show all (default)','Show on hover / tap','Hide all'],
 ja:['漢字語の上のハングル','すべて表示（既定）','ホバー／タップで表示','表示しない'],
 ko:['한자어 위 한글','모두 표시 (기본값)','마우스 오버 / 탭 시 표시','표시 안 함']
};
const loanwordLabels={'zh-CN':'外来语上方原词','zh-TW':'外來語上方原詞',
 en:'Original word above loanwords',ja:'外来語の上の原語',ko:'외래어 위 원어'};
const underlineLabels={
 'zh-CN':['实验性标注断续线','始终显示（默认）','仅鼠标悬停时显示','不显示'],
 'zh-TW':['實驗性標註斷續線','始終顯示（預設）','僅滑鼠懸停時顯示','不顯示'],
 en:['Experimental annotation underline','Always show (default)','Only on hover','Never show'],
 ja:['実験的注釈の点線','常に表示（既定）','マウスオーバー時のみ','表示しない'],
 ko:['실험적 주석 점선','항상 표시 (기본값)','마우스를 올릴 때만','표시 안 함']
};
const labels={
 'zh-CN':['标注大小（相对正文）','标注深浅（不透明度）','恢复默认','仅调整上方标注文字，正文不变。已有标注立即生效，无需重新分析。','已保存'],
 'zh-TW':['標註大小（相對正文）','標註深淺（不透明度）','恢復預設','只調整上方標註文字，正文不變。現有標註立即生效，不必重新分析。','已儲存'],
 en:['Annotation size (relative to text)','Annotation opacity','Reset defaults','Changes only the ruby text. Existing annotations update without reanalysis.','Saved'],
 ja:['注釈サイズ（本文比）','注釈の不透明度','初期値に戻す','本文は変更せず、既存の注釈に即時反映します。再解析は不要です。','保存しました'],
 ko:['주석 크기 (본문 대비)','주석 불투명도','기본값 복원','본문은 그대로 유지되며 기존 주석에 즉시 반영됩니다. 재분석은 필요하지 않습니다.','저장됨']
};
const tr=()=>labels[$('uiLocale').value]||labels.en;
const headings={'zh-CN':'标注样式','zh-TW':'標註樣式',en:'Annotation appearance',ja:'注釈スタイル',ko:'주석 스타일'};
function translate(){const locale=$('uiLocale').value;document.querySelector('[data-appearance-i18n="loanword"]').textContent=loanwordLabels[locale]||loanwordLabels.en;for(const [i,key] of ['loanwordAlways','loanwordHover','loanwordNever'].entries())document.querySelector('[data-appearance-i18n="'+key+'"]').textContent=(hangulLabels[locale]||hangulLabels.en)[i+1];for(const [i,key] of ['hangul','hangulAlways','hangulHover','hangulNever'].entries())document.querySelector('[data-appearance-i18n="'+key+'"]').textContent=(hangulLabels[$('uiLocale').value]||hangulLabels.en)[i];for(const [i,key] of ['underline','always','hover','never'].entries())document.querySelector('[data-appearance-i18n="'+key+'"]').textContent=(underlineLabels[$('uiLocale').value]||underlineLabels.en)[i];document.querySelector('[data-appearance-i18n="heading"]').textContent=headings[$('uiLocale').value]||headings.en;for(const [i,key] of ['size','opacity','reset','hint'].entries())document.querySelector('[data-appearance-i18n="'+key+'"]').textContent=tr()[i];}
function render(value){const a=normalizeAnnotationAppearance(value);size.value=a.size;opacity.value=a.opacity;underline.value=a.experimentalUnderline;hangul.value=a.hangulDisplay;loanword.value=a.loanwordDisplay;if(preview.getAttribute('data-kra-hangul-display')!==a.hangulDisplay||preview.getAttribute('data-kra-loanword-display')!==a.loanwordDisplay){clearPreviewTap();clearPreviewHover();}$('annotationSizeValue').textContent=a.size+'%';$('annotationOpacityValue').textContent=a.opacity+'%';applyAnnotationAppearance($('annotationAppearancePreview'),a);}
let queue=Promise.resolve(), appearanceRevision=0;
async function publishAppearance(value,revision){
 // Notify open content scripts from the trusted popup as soon as saving
 // succeeds. The background storage listener still covers other writers.
 const tabs=await chrome.tabs.query({});
 if(revision!==appearanceRevision)return;
 await Promise.allSettled(tabs.filter(tab=>Number.isInteger(tab.id)).map(tab=>
  chrome.tabs.sendMessage(tab.id,{type:'APPLY_UI_SETTINGS',uiSettings:{annotationAppearance:value}})));
}
function save(){const value=normalizeAnnotationAppearance({size:Number(size.value),opacity:Number(opacity.value),experimentalUnderline:underline.value,hangulDisplay:hangul.value,loanwordDisplay:loanword.value});render(value);const revision=++appearanceRevision;queue=queue.catch(()=>{}).then(()=>chrome.storage.local.set({[APPEARANCE_KEY]:value})).then(()=>{void publishAppearance(value,revision).catch(()=>{});$('annotationAppearanceStatus').textContent=tr()[4];}).catch(e=>{$('annotationAppearanceStatus').textContent=e.message;});}
for(const el of [size,opacity]){el.addEventListener('input',()=>render({size:Number(size.value),opacity:Number(opacity.value),experimentalUnderline:underline.value,hangulDisplay:hangul.value,loanwordDisplay:loanword.value}));el.addEventListener('change',save);}
underline.addEventListener('change',save);
hangul.addEventListener('change',save);
loanword.addEventListener('change',save);
let previewTap=null,previewHover=null,previewRects=[],previewPoint=null,touchStart=null;
function clearPreviewTap(){previewTap?.removeAttribute('data-kra-reading-tapped');previewTap=null;touchStart=null;}
function clearPreviewHover(){previewHover?.removeAttribute('data-kra-reading-hovered');previewHover=null;previewRects=[];previewPoint=null;}
function previewRuby(e){
 const ruby=e.target.closest?.('ruby[data-kra-type]')||null;
 const type=ruby?.getAttribute('data-kra-type');
 return (type==='hanja'&&hangul.value==='hover')||(type==='loanword'&&loanword.value==='hover')?ruby:null;
}
const previewHoverEnabled=()=>hangul.value==='hover'||loanword.value==='hover';
function previewMove(e){
 if(!previewHoverEnabled()||e.pointerType!=='mouse')return;
 const x=e.clientX,y=e.clientY;
 if(previewPoint?.x===x&&previewPoint?.y===y)return;
 if(previewHover&&previewRects.some(r=>x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom)){previewPoint={x,y};return;}
 clearPreviewTap();clearPreviewHover();previewPoint={x,y};
 const ruby=previewRuby(e);
 if(ruby){previewRects=[...ruby.getClientRects()];previewHover=ruby;ruby.setAttribute('data-kra-reading-hovered','');}
}
preview.addEventListener('pointermove',previewMove);preview.addEventListener('pointerover',previewMove);
preview.addEventListener('pointerleave',clearPreviewHover);
preview.addEventListener('pointerdown',e=>{if(previewHoverEnabled()&&e.pointerType!=='mouse'){clearPreviewHover();touchStart={id:e.pointerId,x:e.clientX,y:e.clientY,ruby:previewRuby(e)};}});
preview.addEventListener('pointercancel',()=>{touchStart=null;});
preview.addEventListener('pointerup',e=>{
 const t=touchStart;touchStart=null;
 if(!t||t.id!==e.pointerId||!previewHoverEnabled()||Math.hypot(e.clientX-t.x,e.clientY-t.y)>10)return;
 const next=t.ruby===previewTap?null:t.ruby;clearPreviewTap();
 if(next){previewTap=next;next.setAttribute('data-kra-reading-tapped','');}
});
document.addEventListener('pointerdown',event=>{if(!preview.contains(event.target)){clearPreviewTap();clearPreviewHover();}});
$('resetAnnotationAppearance').addEventListener('click',()=>{render(DEFAULT_APPEARANCE);save();});
$('uiLocale').addEventListener('change',translate);
translate();
chrome.storage.local.get([APPEARANCE_KEY,'uiSettings']).then(data=>{render(data[APPEARANCE_KEY]);translate();}).catch(e=>{$('annotationAppearanceStatus').textContent=e.message;});
