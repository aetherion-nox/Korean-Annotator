import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const manifest=JSON.parse(source('manifest.json'));
const popup=source('popup.js'),worker=source('service-worker.js'),content=source('content.js');
const options=source('options.js'),pkg=JSON.parse(source('package.json'));

test('EPUB does not inject content scripts into visited websites',()=>{
 assert.equal(pkg.version,manifest.version);
 assert.equal(manifest.content_scripts,undefined);
 assert.equal(manifest.web_accessible_resources,undefined);
 assert.equal(manifest.action.default_popup,undefined);
});
test('EPUB uses the standalone editor and original annotation stream',()=>{
 assert.ok(worker.includes('chrome.action.onClicked'));
 assert.ok(source('epub-app.js').includes('KRA_SENTENCE_STREAM_V1'));
 assert.ok(source('epub-core.js').includes('createParagraphPlan'));
});
test('permission-denied injections report actionable site-access guidance',()=>{
 for(const script of [popup,worker]){
  assert.ok(script.includes('chrome.scripting.insertCSS'));
  assert.ok(script.includes('chrome.scripting.executeScript'));
  assert.ok(script.includes('Extension manifest must request permission'));
  assert.ok(script.includes('网站访问权限')||script.includes('访问当前网站'));
  assert.ok(script.includes('chrome://'));
 }
 assert.ok(worker.includes('dispatchChildFrameBatch'));
 assert.ok(worker.includes('ensureContentScriptInFrame(tabId,frame.frameId)'));
});

test('API configuration verifies persistent website permissions without optional-request prompts',()=>{
 assert.ok(options.includes('async function requestEndpointPermission'));
 assert.ok(options.includes('chrome.permissions.contains({origins:[originPattern]})'));
 assert.ok(!options.includes('chrome.permissions.request({ origins:[originPattern] })'));
});
