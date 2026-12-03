import {runSentencePipeline} from './annotation-pipeline.js';
import {createManualReviewSession} from './manual-review.js';
import {engineStatus,analyzeLocal,analyzeLocalBatch} from './local-engine.js';
import './api-profiles.js';
import './model-catalog.js';
import './provider-registry.js';
import './provider-directory.js';
import './provider-config.js';
import {AnnotationCache,stableCacheStringify} from './session-cache.js';

async function getApiConfig() {
  const { PROFILE_STORAGE_KEY, ACTIVE_PROFILE_KEY, SESSION_KEYS_KEY, normalizeProfiles } = globalThis.KRA_API_PROFILES;
  const [localState, sessionState] = await Promise.all([
    chrome.storage.local.get([PROFILE_STORAGE_KEY, ACTIVE_PROFILE_KEY]),
    chrome.storage.session.get(SESSION_KEYS_KEY)
  ]);
  const profiles = normalizeProfiles(localState[PROFILE_STORAGE_KEY]);
  const activeId = String(localState[ACTIVE_PROFILE_KEY] || '');
  const profile = profiles[activeId] || profiles[Object.keys(profiles)[0]];
  if (!profile) throw new Error('请先在 API 设置中建立一个模型配置。');

  const sessionKeys = sessionState[SESSION_KEYS_KEY] && typeof sessionState[SESSION_KEYS_KEY] === 'object'
    ? sessionState[SESSION_KEYS_KEY]
    : {};
  const endpoint = String(profile.endpoint || '');
  const model = String(profile.model || '');
  const apiKey = String(sessionKeys[profile.id] || (profile.keyStorageMode === 'local' ? profile.localApiKey : '') || '');
  const minConfidence = Number(profile.minConfidence ?? 0.88);
  const disableThinking = profile.disableThinking ?? true;
  const paragraphFastPath = profile.paragraphFastPath ?? true;

  if (!endpoint || !model) throw new Error('请先在 API 设置中填写接口地址和模型名。');
  const registry = globalThis.KRA_PROVIDER_REGISTRY;
  const directory = globalThis.KRA_PROVIDER_DIRECTORY;
  const provider = registry.idOf(profile);
  const url = new URL(registry.endpoint(endpoint,provider));
  if (!apiKey && profile.keyStorageMode === 'encrypted' && profile.encryptedApiKey) {
    throw new Error('当前配置的 API Key 已加密保存但尚未解锁，请在 API 设置中解锁。');
  }
  if (!apiKey && !registry.keyOptional(url,provider)) {
    throw new Error('没有找到 API Key。');
  }

  if(chrome.permissions?.contains && !await chrome.permissions.contains({origins:[registry.originPattern(url)]})) {
    throw new Error('尚未授权访问此 API 域名。请在 API 设置页重新保存配置并允许域名访问。');
  }

  const discovered = provider === 'ollama'
    ? await directory.loadDetail({provider,endpoint,model,profileId:profile.id})
    : (await directory.load({provider,endpoint,profileId:profile.id}))?.models.find(item=>item.id===model);
  const reference=await globalThis.KRA_PROVIDER_CONFIG.channel(provider);
  const modelReference=globalThis.KRA_PROVIDER_CONFIG.modelRule(reference,model);
  const modelCapability=globalThis.KRA_PROVIDER_CONFIG.mergeModelRule(modelReference,discovered);
  return {
    endpoint: url.href,
    model,
    apiKey,
    minConfidence,
    disableThinking,
    provider, modelCapability,
    stream: profile.providerStream ?? reference?.defaults.stream ?? false,
    localReasoningMode: profile.localReasoningMode,
    localReasoningValue: profile.localReasoningValue,
    routerMode: profile.routerMode,
    routerAdvanced: profile.routerAdvanced,
    routerProvider: profile.routerProvider,
    routerProviderParameters: profile.routerProviderParameters,
    routerProviderModel: profile.routerProviderModel,
    reasoningEffort: profile.reasoningEffort || reference?.defaults.effort,
    paragraphFastPath,
    keyStorageMode: profile.keyStorageMode || 'session',
    profileId: profile.id,
    profileName: profile.name
  };
}




// Human-paced review runs in the visible extension document, not a service
// worker that may be suspended while the user consults a model.
export function createSrtManualChannel(settings){
 const listeners=new Set(),disconnectListeners=new Set(),controller=new AbortController();
 let started=false,closed=false,operationId,session,pendingContinuation=null;
 const post=event=>{if(!closed)for(const listener of listeners)listener(event);};
 const waitForUnfinishedReview=()=>new Promise((resolve,reject)=>{
  if(controller.signal.aborted){reject(Error('Review operation was cancelled'));return;}
  const abort=()=>{pendingContinuation=null;reject(Error('Review operation was cancelled'));};
  controller.signal.addEventListener('abort',abort,{once:true});
  pendingContinuation=mode=>{
   pendingContinuation=null;controller.signal.removeEventListener('abort',abort);
   resolve({mode});
  };
 });
 const reviewConfiguration=async manual=>({
  ...(manual?{provider:'manual',model:'manual-chat',endpoint:'manual://chat',manualReview:true,request:session.request}:await getApiConfig()),
  batchContextTier:settings.batchContextTier,
  manualOutputTokenLimit:settings.manualOutputTokenLimit,
  apiOutputTokenLimit:settings.apiOutputTokenLimit,
  matchManualOutputBudget:settings.matchManualOutputBudget,
  reviewPosFilter:settings.reviewPosFilter,
  retryInvalidDictionaryChoices:settings.retryInvalidDictionaryChoices,
  discardInvalidReviewResults:settings.discardInvalidReviewResults,
  experimentalHanja:settings.experimentalHanja,
  experimentalLoanword:settings.experimentalLoanword,
  hanjaReadingCheck:settings.hanjaReadingCheck,
  smartSegmentation:settings.smartSegmentation
 });
 return {
  onMessage:{addListener:listener=>listeners.add(listener)},
  onDisconnect:{addListener:listener=>disconnectListeners.add(listener)},
  disconnect(){
   if(closed)return;closed=true;controller.abort();
   for(const listener of disconnectListeners)listener();
  },
  postMessage(message){
   if(closed)throw Error('手动审核已结束。');
   if(message.type==='KEEPALIVE'){post({type:'PONG',operationId});return;}
   if(message.type==='CANCEL'){if(message.operationId===operationId)controller.abort();return;}
   if(message.type==='MANUAL_REVIEW_RESPONSE'){session?.submit(message);return;}
   if(message.type==='CONTINUE_REVIEW'&&message.operationId===operationId){
    if(['api','manual','null'].includes(message.mode))pendingContinuation?.(message.mode);
    return;
   }
   if(started||message.type!=='START')return;
   started=true;operationId=message.operationId;
   session=createManualReviewSession({operationId,post,signal:controller.signal});
   const allowNoDictionary=settings.enableModelReview&&
     ((settings.experimentalHanja===true&&message.modes?.hanja===true)||
      (settings.experimentalLoanword===true&&message.modes?.loanword===true));
   const maskDictionarySenses=settings.maskDictionarySenses===true&&(settings.experimentalHanja||settings.experimentalLoanword);
   if(maskDictionarySenses&&!allowNoDictionary){post({type:'ERROR',operationId,error:'屏蔽词典义项时，请启用至少一种对应的实验性标注类型。'});return;}
   const status=(signal,progress)=>engineStatus(signal,progress,{allowNoDictionary,maskDictionarySenses});
   const analyze=(text,modes,signal,progress)=>analyzeLocal(text,{...modes,allowNoDictionary,maskDictionarySenses},signal,progress);
   const analyzeBatch=(texts,modes,signal,progress)=>analyzeLocalBatch(texts,{...modes,allowNoDictionary,maskDictionarySenses},signal,progress);
   const runMessage={...message,nameProtection:settings.nameProtection,
    filterDictionaryPeople:settings.filterDictionaryPeople,reviewPosFilter:settings.reviewPosFilter,
    reviewAllCandidates:settings.reviewAllCandidates,
    experimentalHanjaAudit:settings.enableModelReview&&settings.experimentalHanja===true,
    experimentalLoanwordAudit:settings.enableModelReview&&settings.experimentalLoanword===true,
    smartSegmentation:settings.smartSegmentation,
    reviewLocalConversions:settings.enableModelReview&&settings.reviewLocalConversions,
    webUserContinuation:true};
   (async()=>{
    let snapshot;
    try{snapshot=await chrome.runtime.sendMessage({type:'SRT_CACHE_READ'});}catch{}
    const sharedCache=new AnnotationCache(snapshot?.ok?snapshot.rows:[]);
    const written=new Map([...sharedCache].map(([key,value])=>[key,stableCacheStringify(value)]));
    const persist=async map=>{
     if(!snapshot?.ok)return;
     const changed=[...map].filter(([key,value])=>written.get(key)!==stableCacheStringify(value));
     if(!changed.length)return;
     try{
      const result=await chrome.runtime.sendMessage({type:'SRT_CACHE_MERGE',epoch:snapshot.epoch,rows:changed});
      if(result?.ok){for(const [key,value] of changed)written.set(key,stableCacheStringify(value));}
      else if(result?.stale)snapshot=null;
      else throw Error(result?.error||'缓存保存失败');
     }catch(error){post({type:'DIAGNOSTIC',operationId,diagnostic:{stage:'cache',level:'warning',message:'手动审核缓存未保存：'+error.message}});}
    };
    controller.signal.throwIfAborted();
    return runSentencePipeline(runMessage,post,{cache:sharedCache,persist,
    signal:controller.signal,enabled:settings.enableModelReview,
    modelConfig:()=>reviewConfiguration(true),
    continuationModelConfig:mode=>reviewConfiguration(mode==='manual'),
    waitForUnfinishedReview,status,analyze,analyzeBatch
   });})().catch(error=>{if(!controller.signal.aborted)post({type:'ERROR',operationId,error:error.message});});
  }
 };
}
