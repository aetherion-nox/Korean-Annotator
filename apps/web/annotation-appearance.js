// Defaults match Furigana Maker's 75% and currentColor.
export const APPEARANCE_KEY='annotationAppearance';
export const DEFAULT_APPEARANCE=Object.freeze({size:75,opacity:100,experimentalUnderline:'always',hangulDisplay:'always',loanwordDisplay:'always'});
export function normalizeAnnotationAppearance(value){
 const percent=(v,min,max,fallback)=>typeof v==='number'&&Number.isFinite(v)?Math.min(max,Math.max(min,Math.round(v))):fallback;
 return {size:percent(value?.size,25,150,75),opacity:percent(value?.opacity,0,100,100),
  experimentalUnderline:['always','hover','never'].includes(value?.experimentalUnderline)?value.experimentalUnderline:'always',
  hangulDisplay:['always','hover','never'].includes(value?.hangulDisplay)?value.hangulDisplay:'always',
  loanwordDisplay:['always','hover','never'].includes(value?.loanwordDisplay)?value.loanwordDisplay:'always'};
}
export function applyAnnotationAppearance(root,value){
 const {size,opacity,experimentalUnderline,hangulDisplay,loanwordDisplay}=normalizeAnnotationAppearance(value);
 root.style.setProperty('--kra-annotation-size',size+'%');
 root.style.setProperty('--kra-annotation-opacity',String(opacity/100));
 root.setAttribute('data-kra-experimental-underline',experimentalUnderline);
 root.setAttribute('data-kra-hangul-display',hangulDisplay);
 root.setAttribute('data-kra-loanword-display',loanwordDisplay);
}
