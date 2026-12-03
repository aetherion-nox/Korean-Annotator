import {getPersonalDictionary} from './personal-dictionary.js';
import {createEnginePreloader} from './engine-preload.js';
import {menuAction} from './context-menu-state.js';
import {callBrowserEngine,copyTextToClipboard} from './browser-engine-host.js';
import {configureBrowserEngineHost} from './browser-engine.js';
configureBrowserEngineHost(callBrowserEngine);
import './api-profiles.js';
import './model-catalog.js';
import './provider-registry.js';
import './provider-directory.js';
import './provider-config.js';
import {engineConfig,engineStatus,analyzeLocal,analyzeLocalBatch} from './local-engine.js';
import {reviewTargets} from './choice-review.js';
import {requestLogger} from './request-log.js';
import {runSentencePipeline,CACHE_KEY} from './annotation-pipeline.js';
import {prepareCacheSession,AnnotationCache,cacheCounts,canonicalStoredCacheKey,trimAnnotationCache,CACHE_LIMIT_SETTING,normalizeAnnotationCacheLimit} from './session-cache.js';
import {createManualReviewSession} from './manual-review.js';
const CONTENT_SCRIPT_VERSION='1.0.33';
const UNDO_LAST_MENU_ID='kra-undo-last';
const STREAM_PORT_NAME='KRA_ANNOTATE_STREAM_V1';
let cache=new AnnotationCache();
let cacheStorageQueue=Promise.resolve();
function serializeCacheStorage(work){
 const next=cacheStorageQueue.catch(()=>{}).then(work);
 cacheStorageQueue=next;return next;
}

let cacheLoaded=false;
let cacheLoadPromise;
let cacheLoadReport=null;
const CACHE_EPOCH_KEY='srtCacheEpoch';
async function cacheEpoch(){const state=await chrome.storage.session.get(CACHE_EPOCH_KEY);if(state[CACHE_EPOCH_KEY])return state[CACHE_EPOCH_KEY];const value=crypto.randomUUID();await chrome.storage.session.set({[CACHE_EPOCH_KEY]:value});return value;}
const enginePreloader=createEnginePreloader();
const preloadEngine=()=>enginePreloader.run().catch(error=>console.warn('[KRA preload]',error.message));
// Also covers extension reload/enabling and browsers that resume the worker.
preloadEngine();
initializeStorageAccess().then(migrateLegacyApiKeyStorage).catch(console.error);
chrome.runtime.onInstalled.addListener(() => {
  preloadEngine();
  initializeStorageAccess().then(migrateLegacyApiKeyStorage).catch(console.error);


});
chrome.runtime.onStartup.addListener(() => {
  preloadEngine();
  loadCache().catch(console.error);
  initializeStorageAccess().then(migrateLegacyApiKeyStorage).catch(console.error);


});

chrome.contextMenus.onClicked.addListener((info,tab)=>{
 if(info.menuItemId!==UNDO_LAST_MENU_ID)return;
 handlePageContextMenu(info,tab).catch(async error=>{
  console.error('[Korean annotation menu]',error);
  if(tab?.id)await setActionBadge(tab.id,'ERR','error',error.message).catch(()=>{});
 });
});



// Local storage is restricted to trusted contexts. Forward the display switch
// from the background so already-open pages receive it without reading logs/keys.
chrome.storage.onChanged.addListener((changes,area)=>{
 if(area==='local'&&changes.preloadEngineOnStartup&&changes.preloadEngineOnStartup.newValue!==false)preloadEngine();
 if(area!=='local'||(!changes.progressiveAnnotation&&!changes.uiSettings))return;
 const uiSettings={...(changes.uiSettings?sanitizeUiSettings(changes.uiSettings.newValue):{}),...(changes.progressiveAnnotation?{progressiveAnnotation:changes.progressiveAnnotation.newValue===true}:{})};
 chrome.tabs.query({}).then(tabs=>Promise.allSettled(tabs.filter(tab=>Number.isInteger(tab.id)).map(tab=>chrome.tabs.sendMessage(tab.id,{type:'APPLY_UI_SETTINGS',uiSettings})))).catch(()=>{});
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
 if(['SRT_CACHE_READ','SRT_CACHE_MERGE'].includes(message?.type)){
  if(sender.id!==chrome.runtime.id||sender.url?.split('?')[0]!==chrome.runtime.getURL('srt.html')){sendResponse({ok:false,error:'Invalid cache client'});return false;}
  (async()=>{await loadCache();return serializeCacheStorage(async()=>{
   const epoch=await cacheEpoch();
   if(message.type==='SRT_CACHE_READ')return {ok:true,epoch,rows:[...cache]};
   if(message.epoch!==epoch)return {ok:false,stale:true};
   if(!Array.isArray(message.rows))throw Error('Invalid cache rows');
   for(const row of message.rows){if(!Array.isArray(row)||row.length!==2||typeof row[0]!=='string'||!row[1])continue;
    const key=canonicalStoredCacheKey(row[0]);if(!key.startsWith('["dictionary-v7-')&&!key.startsWith('["paragraph-review-v1",'))continue;cache.set(key,row[1]);}
   const setting=await chrome.storage.local.get(CACHE_LIMIT_SETTING);trimAnnotationCache(cache,normalizeAnnotationCacheLimit(setting[CACHE_LIMIT_SETTING]));
   const compact=Array.from(cache,([key,value])=>[key,value&&Array.isArray(value.targets)?{...value,targets:value.targets.map(({context,repair_context,...target})=>target)}:value]);
   await chrome.storage.local.set({[CACHE_KEY]:compact});return {ok:true};
  });})().then(sendResponse,error=>sendResponse({ok:false,error:String(error.message||error)}));return true;
 }

  if(message?.type==='KRA_PRELOAD_ENGINE'){
    if(sender.id!==chrome.runtime.id){sendResponse({ok:false,error:'Invalid extension sender'});return;}
    preloadEngine().then(()=>sendResponse({ok:true}));return true;
  }
  if(message?.type==='KRA_COPY_TEXT'){
    if(sender.id!==chrome.runtime.id){sendResponse({ok:false,error:'Invalid extension sender'});return;}
    copyTextToClipboard(message.text).then(sendResponse).catch(error=>sendResponse({ok:false,error:error.message}));return true;
  }
  if(message?.type==='KRA_START_PAGE_FROM_POPUP'){
    startPageFromPopup(message).then(sendResponse).catch(error=>sendResponse({ok:false,error:error.message}));return true;
  }
  if(message?.type==='KRA_CONTEXT_UPDATE'){
    chrome.tabs.query({active:true,currentWindow:true}).then(([tab])=>{if(tab?.id===sender.tab?.id)return updatePageMenu(message.state);}).then(()=>sendResponse({ok:true})).catch(()=>sendResponse({ok:false}));return true;
  }
  if (message?.type === 'ANNOTATE_BATCH') {
    handleAnnotateBatch(message)
      .then(({ results, stats }) => sendResponse({ ok: true, results, stats }))
      .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === 'GET_UI_SETTINGS') {
    chrome.storage.local.get(['uiSettings','progressiveAnnotation'])
      .then(({ uiSettings = {}, progressiveAnnotation = false }) => sendResponse({ ok: true, uiSettings: {...sanitizeUiSettings(uiSettings),progressiveAnnotation:progressiveAnnotation===true} }))
      .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === 'REFRESH_CONTEXT_MENU') {
    ensureContextMenu()
      .then(() => sendResponse({ ok: true }))
      .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === 'CHECK_ENGINE_READY') {
    engineStatus().then(status => sendResponse({ok:true,...status})).catch(error => sendResponse({ok:false,error:error.message}));
    return true;
  }

  if (message?.type === 'CHECK_API_READY') {
    checkReady()
      .then(config => sendResponse({ ok: true, ...config }))
      .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === 'TEST_API') {
    testApi()
      .then(text => sendResponse({ ok: true, message: text }))
      .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === 'CLEAR_MODEL_REQUEST_LOGS') {
    requestLogger.clear().then(()=>sendResponse({ok:true})).catch(error=>sendResponse({ok:false,error:error.message}));
    return true;
  }

  if (message?.type === 'CLEAR_ANNOTATION_CACHE') {
    clearAnnotationCache()
      .then(() => sendResponse({ ok: true }))
      .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === 'MARK_STREAM_UNSTABLE') {
    markCurrentProviderStreamUnstable()
      .then(() => sendResponse({ ok: true }))
      .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === 'SET_BADGE') {
    const tabId = sender.tab?.id;
    if (tabId) {
      setActionBadge(
        tabId,
        String(message.text || '').slice(0, 4),
        message.kind === 'error' ? 'error' : 'normal',
        String(message.title || 'Korean Ruby Annotator')
      ).catch(() => {});
    }
    sendResponse({ ok: true });
  }
});

chrome.runtime.onConnect.addListener(port => {
  if (![STREAM_PORT_NAME, 'KRA_SENTENCE_STREAM_V1'].includes(port.name)) return;
  handleStreamingPort(port);
});




async function setActionBadge(tabId, text, kind = 'normal', title = 'Korean Ruby Annotator') {
  await Promise.all([
    chrome.action.setBadgeText({ tabId, text }),
    chrome.action.setBadgeBackgroundColor({
      tabId,
      color: kind === 'error' ? '#B3261E' : '#356AA0'
    }),
    chrome.action.setTitle({ tabId, title })
  ]);
}

function sanitizeUiSettings(value) {
  const source = value && typeof value === 'object' ? value : {};
  return {
    hanjaMode: source.hanjaMode ?? true,
    loanwordMode: source.loanwordMode ?? true,
    mobileSelectionToolbar: source.mobileSelectionToolbar ?? true,
    selectAnnotations:source.selectAnnotations ?? false,
    copyMode:['base','annotated','hangul','annotation'].includes(source.copyMode)?source.copyMode:'hangul',
    stopAutoAfterPageComplete:source.stopAutoAfterPageComplete ?? true,
    restoreExistingAnnotations:source.restoreExistingAnnotations ?? true,
    toolbarHangulOnly:source.toolbarHangulOnly ?? true,
    toolbarDisplay:source.toolbarDisplay==='always'?'always':'selection',
    uiLocale: normalizeUiLocale(source.uiLocale)
  };
}

function normalizeUiLocale(value) {
  return ['zh-CN', 'zh-TW', 'ja', 'ko', 'en'].includes(value) ? value : 'zh-CN';
}

const MENU_I18N = {
  'zh-CN': { selection:'标注所选韩语', page:'生成整页韩语标注', undo: '撤销上次韩语标注' },
  'zh-TW': { selection:'標註所選韓語', page:'產生整頁韓語標註', undo: '撤銷上次韓語標註' },
  ja: { selection:'選択範囲の韓国語注釈', page:'ページ全体を韓国語注釈', undo: '直前の韓国語注釈を元に戻す' },
  ko: { selection:'선택한 한국어 주석', page:'페이지 전체 한국어 주석', undo: '마지막 한국어 주석 실행 취소' },
  en: { selection:'Annotate selected Korean', page:'Annotate entire page', undo: 'Undo last Korean annotation' }
};

async function initializeStorageAccess() {
  if (typeof chrome.storage?.local?.setAccessLevel === 'function') {
    await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  }
  if (typeof chrome.storage?.session?.setAccessLevel === 'function') {
    await chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  }
}

async function migrateLegacyApiKeyStorage() {
  const {
    PROFILE_STORAGE_KEY,
    ACTIVE_PROFILE_KEY,
    SESSION_KEYS_KEY,
    migrateApiProfileState
  } = globalThis.KRA_API_PROFILES;
  const [localState, sessionState] = await Promise.all([
    chrome.storage.local.get([PROFILE_STORAGE_KEY, ACTIVE_PROFILE_KEY, 'apiConfig', 'persistentApiKey', 'localApiKey', 'encryptedApiKey']),
    chrome.storage.session.get([SESSION_KEYS_KEY, 'apiKey'])
  ]);
  const migrated = migrateApiProfileState(localState, sessionState);
  await Promise.all([
    chrome.storage.local.set({
      [PROFILE_STORAGE_KEY]: migrated.profiles,
      [ACTIVE_PROFILE_KEY]: migrated.activeId
    }),
    chrome.storage.session.set({ [SESSION_KEYS_KEY]: migrated.sessionKeys })
  ]);
  await Promise.all([
    chrome.storage.local.remove(['apiConfig', 'persistentApiKey', 'localApiKey', 'encryptedApiKey']),
    chrome.storage.session.remove('apiKey')
  ]);
}



async function initializeExistingWebTabs() {
  // Static content_scripts handle every new navigation. This pass covers tabs
  // that were already open when the extension was installed, updated, enabled,
  // or the browser restored a previous mobile session.
  const tabs = await chrome.tabs.query({});
  const tasks = [];
  for (const tab of tabs) {
    if (!Number.isInteger(tab?.id) || tab.discarded) continue;
    tasks.push(ensureContentScriptInFrame(tab.id, 0));
  }
  await Promise.allSettled(tasks);
}

// This work belongs to the worker, so closing the popup cannot interrupt dispatch.
const pendingPopupPageStarts=new Map();
async function startPageFromPopup(message){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if(!tab?.id)throw new Error('没有找到当前标签页。');
  if(pendingPopupPageStarts.has(tab.id))return pendingPopupPageStarts.get(tab.id);
  const operation=(async()=>{
    const uiSettings=sanitizeUiSettings(message.uiSettings);
    const persist=chrome.storage.local.get('uiSettings').then(({uiSettings:stored={}})=>
      chrome.storage.local.set({uiSettings:{...stored,...uiSettings,clearCacheOnExit:message.uiSettings?.clearCacheOnExit??false}})
    ).catch(()=>{});
    try{
      await ensureContentScriptInFrame(tab.id,0);
      const result=await chrome.tabs.sendMessage(tab.id,{
        type:'START_ANNOTATION',modes:message.modes,forceRegenerate:Boolean(message.forceRegenerate),
        deepAnalysis:true,requestConcurrency:4,uiSettings
      },{frameId:0});
      if(!result?.ok)throw new Error(result?.error||'无法启动整页标注。');
      // Persist concurrently with dispatch rather than blocking task startup.
      await persist;
      return result;
    }finally{pendingPopupPageStarts.delete(tab.id);}
  })();
  pendingPopupPageStarts.set(tab.id,operation);return operation;
}

async function ensureContextMenu() {
  const { uiSettings = {} } = await chrome.storage.local.get('uiSettings');
  const locale = normalizeUiLocale(uiSettings.uiLocale);
  const labels = MENU_I18N[locale] || MENU_I18N.en;
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({ id: UNDO_LAST_MENU_ID, title: labels.page, contexts: ['page','selection'] });
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if(tab?.id)await refreshPageMenu(tab.id);
}

async function readPageMenuState(tabId,frameId=0){
 try{return await chrome.tabs.sendMessage(tabId,{type:'KRA_CONTEXT_STATE'},{frameId});}catch{return {};}
}
async function updatePageMenu(state){
 const {uiSettings={}}=await chrome.storage.local.get('uiSettings');
 const labels=MENU_I18N[normalizeUiLocale(uiSettings.uiLocale)]||MENU_I18N.en;
 const action=menuAction(state);
 const title=action==='undo'?labels.undo:action==='selection'?labels.selection:labels.page;
 await chrome.contextMenus.update(UNDO_LAST_MENU_ID,{title});
}
async function refreshPageMenu(tabId){
 const state=await readPageMenuState(tabId);
 const [active]=await chrome.tabs.query({active:true,currentWindow:true});
 if(active?.id===tabId)await updatePageMenu(state);
}
async function handlePageContextMenu(info,tab){
 if(!tab?.id)throw Error('没有找到当前标签页。');
 const frameId=Number.isInteger(info.frameId)?info.frameId:0;
 await ensureContentScriptInFrame(tab.id,frameId);
 const state=await readPageMenuState(tab.id,frameId);
 if(!state.ok)state.hasSelection=Boolean(info.selectionText);
 const action=menuAction(state);
 if(action==='undo')await handleUndoContextMenu(info,tab);
 else if(action==='selection')await handleSelectionContextMenu(info,tab);
 else{
  const {uiSettings={}}=await chrome.storage.local.get('uiSettings');
  const response=await chrome.tabs.sendMessage(tab.id,{type:'START_ANNOTATION',modes:{hanja:uiSettings.hanjaMode??true,loanword:uiSettings.loanwordMode??true},forceRegenerate:false},{frameId});
  if(!response?.ok)throw Error(response?.error||'无法启动整页标注。');
 }
 await refreshPageMenu(tab.id);
}

async function ensureContentScriptInFrame(tabId, frameId = 0) {
  const messageOptions = { frameId };
  try {
    const existing = await chrome.tabs.sendMessage(tabId, { type: 'KRA_PING' }, messageOptions);
    if (existing?.ok && existing.version === CONTENT_SCRIPT_VERSION) return;
  } catch {
    // Missing or invalidated content script: inject the current version below.
  }

  const target = { tabId, frameIds: [frameId] };
  await chrome.scripting.insertCSS({ target, files: ['content.css'] });
  await chrome.scripting.executeScript({ target, files: ['content.js'] });
  const injected = await chrome.tabs.sendMessage(tabId, { type: 'KRA_PING' }, messageOptions);
  if (!injected?.ok || injected.version !== CONTENT_SCRIPT_VERSION) {
    throw new Error('内容脚本没有正确启动，请刷新当前网页后重试。');
  }
}

async function handleSelectionContextMenu(info, tab) {
  if (!tab?.id) throw new Error('没有找到当前标签页。');
  if (!/[가-힣]/.test(String(info.selectionText || ''))) {
    await setActionBadge(tab.id, 'ERR', 'error', '所选文字中没有韩文，未执行标注。');
    return;
  }

  const { uiSettings = {} } = await chrome.storage.local.get('uiSettings');
  const modes = {
    hanja: uiSettings.hanjaMode ?? true,
    loanword: uiSettings.loanwordMode ?? true
  };
  if (!modes.hanja && !modes.loanword) {
    throw new Error('请先在插件弹窗中启用至少一种标注模式。');
  }

  const frameId = Number.isInteger(info.frameId) ? info.frameId : 0;
  await ensureContentScriptInFrame(tab.id, frameId);

  const response = await chrome.tabs.sendMessage(tab.id, {
    type: 'START_SELECTION_ANNOTATION',
    modes,
    deepAnalysis: true,
    requestConcurrency: 4,
    forceRegenerate: false
  }, { frameId });

  if (!response?.ok) throw new Error(response?.error || '无法读取当前选区。');
}


async function handleUndoContextMenu(info, tab) {
  if (!tab?.id) throw new Error('没有找到当前标签页。');
  const frameId = Number.isInteger(info?.frameId) ? info.frameId : 0;
  await ensureContentScriptInFrame(tab.id, frameId);
  const response = await chrome.tabs.sendMessage(tab.id, { type: 'UNDO_LAST_ANNOTATION' }, { frameId });
  if (!response?.ok) throw new Error(response?.error || '没有可以撤销的标注。');
}



async function getApiConfig() {
  await migrateLegacyApiKeyStorage();
  const { PROFILE_STORAGE_KEY, ACTIVE_PROFILE_KEY, SESSION_KEYS_KEY, normalizeProfiles } = globalThis.KRA_API_PROFILES;
  const [localState, sessionState] = await Promise.all([
    chrome.storage.local.get([PROFILE_STORAGE_KEY, ACTIVE_PROFILE_KEY, 'progressiveAnnotation']),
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
    stream: localState.progressiveAnnotation===true,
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



async function checkReady(){const config=await engineConfig();
 const personal=await getPersonalDictionary();
 const allowNoDictionary=personal.entries.length>0;
 const status=await engineStatus(undefined,undefined,{allowNoDictionary,maskDictionarySenses:config.maskDictionarySenses});if(config.enableModelReview&&!config.manualModelReview)await getApiConfig();return {mode:'local',enableModelReview:config.enableModelReview,manualModelReview:config.manualModelReview,...status};}
async function clearAnnotationCache(){
 await loadCache();
 cache=new AnnotationCache();
 await serializeCacheStorage(async()=>{await chrome.storage.session.set({[CACHE_EPOCH_KEY]:crypto.randomUUID()});await chrome.storage.local.remove(CACHE_KEY);});
 cacheLoadReport={reason:'manual-clear',loaded:{local:0,model:0,legacy:0}};
}
async function markCurrentProviderStreamUnstable(){return;}
async function testApi(){
 const config=await getApiConfig();
 const target={target_id:'test-id',start:0,end:2,surface:'경제',context:'경제',options:[{choice_id:null,type:'keep',replacement:'경제',entry_id:null,definitions:[]}]};
 const result=await reviewTargets({...config,enableModelReview:true},[target]);
 if(result.accepted.length!==1)throw Error(result.errors?.length ? result.errors.map(e=>`${e.message}: ${e.detail||''}`).join('\n') : 'API did not return a valid dictionary choice ID');
 return 'API ID protocol test succeeded.';
}
async function loadCache(){
 if(cacheLoaded)return;
 if(!cacheLoadPromise)cacheLoadPromise=(async()=>{
  const reason=await prepareCacheSession(chrome.storage,CACHE_KEY);
  const saved=(await chrome.storage.local.get(CACHE_KEY))[CACHE_KEY];
  if(Array.isArray(saved))for(const row of saved){
   if(!Array.isArray(row)||row.length!==2||typeof row[0]!=='string'||!row[1])continue;
   cache.set(canonicalStoredCacheKey(row[0]),row[1]);
  }
  const loaded=cacheCounts(cache);
  const settings=await chrome.storage.local.get(CACHE_LIMIT_SETTING);
  const limit=normalizeAnnotationCacheLimit(settings[CACHE_LIMIT_SETTING]);
  const retained=trimAnnotationCache(cache,limit);
  cacheLoadReport={reason,storedEntries:Array.isArray(saved)?saved.length:0,loaded,retained};
  cacheLoaded=true;
 })().finally(()=>{cacheLoadPromise=null;});
 await cacheLoadPromise;
}
async function runModern(message,post,signal,manualSession,waitForUnfinishedReview=null){
 await loadCache();const config=await engineConfig();
 const cacheDiagnostic=(messageText,detail,level='info')=>post({type:'DIAGNOSTIC',operationId:message.operationId,diagnostic:{stage:'cache',level,message:messageText,detail:JSON.stringify(detail)}});
 if(config.manualModelReview&&!manualSession)throw Error('手动聊天审核需要网页输入框，请从网页标注入口启动。');
 const reviewConfiguration=async manual=>({...((manual)?{provider:'manual',model:'manual-chat',endpoint:'manual://chat',manualReview:true,request:manualSession.request}:await getApiConfig()),batchContextTier:config.batchContextTier,manualOutputTokenLimit:config.manualOutputTokenLimit,apiOutputTokenLimit:config.apiOutputTokenLimit,matchManualOutputBudget:config.matchManualOutputBudget,reviewPosFilter:config.reviewPosFilter,retryInvalidDictionaryChoices:config.retryInvalidDictionaryChoices,discardInvalidReviewResults:config.discardInvalidReviewResults,experimentalHanja:config.experimentalHanja,experimentalLoanword:config.experimentalLoanword,hanjaReadingCheck:config.hanjaReadingCheck,smartSegmentation:config.smartSegmentation});
 const modelConfig=()=>reviewConfiguration(config.manualModelReview===true);
 const continuationModelConfig=mode=>reviewConfiguration(mode==='manual');
  const personalDictionary=await getPersonalDictionary();
  const allowNoDictionary=personalDictionary.entries.length>0||config.enableModelReview&&(
   config.experimentalHanja===true&&message.modes?.hanja===true||
   config.experimentalLoanword===true&&message.modes?.loanword===true);
  const maskDictionarySenses=(typeof message.maskDictionarySenses==='boolean'?message.maskDictionarySenses:config.maskDictionarySenses)===true&&(config.experimentalHanja||config.experimentalLoanword);
  if(maskDictionarySenses&&!(config.experimentalHanja&&message.modes?.hanja||config.experimentalLoanword&&message.modes?.loanword))throw Error('屏蔽词典义项时，请启用至少一种对应的实验性标注类型。');
  const status=(signal,progress)=>engineStatus(signal,progress,{allowNoDictionary,maskDictionarySenses});
  const analyze=(text,modes,signal,progress)=>analyzeLocal(text,{...modes,allowNoDictionary,maskDictionarySenses},signal,progress);
  const analyzeBatch=(texts,modes,signal,progress)=>analyzeLocalBatch(texts,{...modes,allowNoDictionary,maskDictionarySenses},signal,progress);
  return runSentencePipeline({...message,webUserContinuation:typeof waitForUnfinishedReview==='function',nameProtection:config.nameProtection,filterDictionaryPeople:config.filterDictionaryPeople,reviewPosFilter:config.reviewPosFilter,experimentalLoanwordAudit:config.enableModelReview===true&&config.experimentalLoanword===true,experimentalHanjaAudit:config.enableModelReview===true&&config.experimentalHanja===true,smartSegmentation:config.smartSegmentation,reviewAllCandidates:config.reviewAllCandidates,reviewLocalConversions:config.enableModelReview&&config.reviewLocalConversions},post,{signal,enabled:config.enableModelReview,modelConfig,status,analyze,analyzeBatch,cache,personalDictionary,waitForUnfinishedReview,continuationModelConfig,persist:async map=>{
   return serializeCacheStorage(async()=>{
    if(map!==cache)return;
    try{
     const settings=await chrome.storage.local.get(CACHE_LIMIT_SETTING);
     if(map!==cache)return;
     const limit=normalizeAnnotationCacheLimit(settings[CACHE_LIMIT_SETTING]);
     const before=cacheCounts(map);
     const after=trimAnnotationCache(map,limit);
     if(before.local!==after.local||before.model!==after.model){
      cacheDiagnostic('缓存达到容量上限，已淘汰较早使用的记录。',{
       limitPerKind:limit,evicted:{local:before.local-after.local,model:before.model-after.model}
      });
     }
     const compact=Array.from(map,([key,value])=>[key,
      value&&Array.isArray(value.targets)?{...value,
        targets:value.targets.map(({context,repair_context,...target})=>target)}:value]);
     await chrome.storage.local.set({[CACHE_KEY]:compact});
    }catch(error){
     cacheDiagnostic('缓存持久化写入失败；本次已分析结果仍可显示，但重启后可能不能复用。',{error:String(error?.message||error),counts:cacheCounts(map)},'warning');
    }
   });
  }});
}
function legacyPlan(message){
 const candidates=Array.isArray(message.candidates)?message.candidates:(message.batches||[]).flat();
 const sentences=[],mapping=[];const byText=new Map();
 for(const c of candidates){
  if(typeof c.id!=='string'||typeof c.token!=='string')continue;
  const context=typeof c.paragraphText==='string'?c.paragraphText:c.token;
  const start=context===c.token?0:c.paragraphStart,end=context===c.token?c.token.length:c.paragraphEnd;
  if(!Number.isInteger(start)||!Number.isInteger(end)||context.slice(start,end)!==c.token)continue;
  if(!byText.has(context)){const id=`s${sentences.length}`;byText.set(context,id);sentences.push({id,text:context});}
  mapping.push({id:c.id,sentenceId:byText.get(context),start,end});
 }
 return {sentences,mapping};
}
async function runStreamingAnnotation(message,post,signal,manualSession,waitForUnfinishedReview=null){
 if(Array.isArray(message.sentences))return runModern(message,post,signal,manualSession,waitForUnfinishedReview);
 const {sentences,mapping}=legacyPlan(message);
 return runModern({...message,operationId:message.operationId||crypto.randomUUID(),sentences},event=>{
  if(event.type==='RESULTS'){
   const results=event.results.flatMap(r=>mapping.filter(m=>m.sentenceId===r.id).map(m=>({id:m.id,annotations:r.annotations.filter(a=>a.start>=m.start&&a.end<=m.end).map(a=>({...a,start:a.start-m.start,end:a.end-m.start}))})));
   post({...event,results,completedCandidates:event.completedSentences===event.totalSentences?mapping.length:0,totalCandidates:mapping.length});
  }else post({...event,completedCandidates:event.completedSentences===event.totalSentences?mapping.length:0,totalCandidates:mapping.length});
 },signal,manualSession,waitForUnfinishedReview);
}
async function handleAnnotateBatch(message){
 const final=new Map();let stats;
 await runStreamingAnnotation(message,event=>{stats=event.stats;if(event.type==='RESULTS')for(const r of event.results)final.set(r.id,[...(final.get(r.id)||[]),...r.annotations]);});
 return {results:Array.from(final,([id,annotations])=>({id,annotations})),stats};
}
function handleStreamingPort(port){
 let started=false,operationId,manualSession;const controller=new AbortController();
 let pendingContinuation=null;
 const waitForUnfinishedReview=()=>{
  if(controller.signal.aborted)return Promise.reject(Error('Review operation was cancelled'));
  return new Promise((resolve,reject)=>{
   const abort=()=>{pendingContinuation=null;reject(Error('Review operation was cancelled'));};
   controller.signal.addEventListener('abort',abort,{once:true});
   pendingContinuation=mode=>{
    pendingContinuation=null;controller.signal.removeEventListener('abort',abort);
    resolve({mode});
   };
  });
 };
 const post=event=>{if(!controller.signal.aborted)port.postMessage(event);};
 port.onDisconnect.addListener(()=>controller.abort());
 port.onMessage.addListener(message=>{
  if(message?.type==='CONTINUE_REVIEW'&&message.operationId===operationId){
   if(['api','manual','null'].includes(message.mode))pendingContinuation?.(message.mode);
   return;
  }
  if(message?.type==='KEEPALIVE'){post({type:'PONG',operationId,at:Date.now()});return;}
  if(message?.type==='CANCEL'&&message.operationId===operationId){controller.abort();return;}
  if(message?.type==='MANUAL_REVIEW_RESPONSE'){manualSession?.submit(message);return;}
  if(started||message?.type!=='START')return;started=true;operationId=message.operationId||crypto.randomUUID();
  manualSession=createManualReviewSession({operationId,post,signal:controller.signal});
  runStreamingAnnotation({...message,operationId},post,controller.signal,manualSession,waitForUnfinishedReview)
   .catch(error=>{if(!controller.signal.aborted)post({type:'ERROR',operationId,error:error.message});});
 });
}

async function migrateEngineSettings(){const state=await chrome.storage.local.get(['enableModelReview']);if(state.enableModelReview===undefined)await chrome.storage.local.set({enableModelReview:true});}
migrateEngineSettings().catch(console.error);
