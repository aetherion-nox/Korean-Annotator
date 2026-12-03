import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const out=resolve(process.argv[2] || 'out/previews');
const extension=resolve(process.env.EXTENSION_DIR);
const officialUrl='https://kr.people.com.cn/n3/2022/0919/c207466-10148936.html';
const sample=`<!doctype html><html lang=ko><meta charset=utf-8><meta name=viewport content="width=device-width"><title>도시를 걷다</title><style>body{margin:0;font:21px/2.1 "Noto Sans CJK KR",sans-serif;color:#152b34;background:#eef4f4}main{max-width:640px;padding:45px 54px;margin:40px auto;background:#fff;border:1px solid #cddde0;border-radius:16px;box-shadow:0 4px 18px #15454412}h1{font-size:44px;line-height:1.35;margin:6px 0 28px}small{font-size:14px;color:#137575;font-weight:700}p{margin:22px 0}.kicker{border-top:1px solid #dce8e8;padding-top:15px;color:#466369;font-size:14px}</style><main><small>한국어 읽기 연습 · 原创韩语样例</small><h1>도시를 걷다</h1><p>토요일에는 도서관에 갔다. 새 전시를 보고 도시의 역사와 문화를 배웠다.</p><p>오후에는 동네 카페에서 커피를 마셨다. 친구와 함께 여행 계획을 세웠다.</p><p>집에 돌아와 컴퓨터로 사진을 정리했다. 다음 주에는 박물관에 가고 싶다.</p><p class=kicker>한국어 문장 속에서 한자와 외래어의 어원을 찾아보세요.</p></main></html>`;
await mkdir(out,{recursive:true});
const user=await mkdtemp(join(tmpdir(),'kra-web-shot-'));
const server=createServer((_q,res)=>{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(sample);});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const fixtureUrl=`http://127.0.0.1:${server.address().port}/`;
let context;
const evidence={release:'web-v2.0.2',officialUrl,images:[]};
try {
 context=await chromium.launchPersistentContext(user,{channel:'chromium',headless:true,viewport:{width:970,height:820},deviceScaleFactor:1.25,args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
 const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');
 const extId=new URL(worker.url()).host;
 assert.equal(await worker.evaluate(()=>chrome.runtime.getManifest().version),'2.0.2');
 await worker.evaluate(()=>chrome.storage.local.set({uiSettings:{uiLocale:'zh-CN'},enableModelReview:false,manualModelReview:false,reviewAllCandidates:false,experimentalHanja:false,experimentalLoanword:false,smartSegmentation:false,reviewLocalConversions:false}));
 const popup=await context.newPage();
 await popup.setViewportSize({width:420,height:1050});
 await popup.goto(`chrome-extension://${extId}/popup.html`);
 await popup.locator('#uiLocale').selectOption('zh-CN');
 await popup.locator('#loanwordDisplay').waitFor();
 await popup.locator('main').screenshot({path:join(out,'web-settings.png')});
 evidence.images.push('web-settings.png');
 await popup.close();
 const options=await context.newPage();
 await options.goto(`chrome-extension://${extId}/options.html`);
 if(process.env.HANJA_ZIP) {
  await options.locator('#dictionaryFile').setInputFiles(resolve(process.env.HANJA_ZIP));
  await options.locator('#importDictionary').click();
  await options.waitForFunction(()=>document.querySelector('#dictionaryProgress').hidden&&!document.querySelector('#importDictionary').disabled,null,{timeout:160000});
  evidence.dictionaryStatus=await options.locator('#engineStatus').textContent();
  assert.match(evidence.dictionaryStatus,/词典已导入|Dictionary imported|詞典已匯入/);
  evidence.dictionary='official hanja_dict.zip extracted SQLite, imported through UI';
 }
 const fixture=await context.newPage();
 const start=async url=>worker.evaluate(async u=>{
  const tab=(await chrome.tabs.query({})).find(t=>t.url===u);
  if(!tab)throw Error(`Couldn't find ${u}`);
  return chrome.tabs.sendMessage(tab.id,{type:'START_ANNOTATION',modes:{hanja:true,loanword:true}});
 },url);
 await fixture.goto(fixtureUrl);
 await fixture.evaluate(()=>document.fonts.ready);
 await fixture.locator('main').screenshot({path:join(out,'web-demo-before.png')});
 const report=await start(fixtureUrl);
 assert.ok(report?.ok&&report?.started,JSON.stringify(report));
 await fixture.waitForFunction(()=>document.querySelectorAll('main ruby.kra-ruby rt').length>=3,null,{timeout:165000});
 const referenceReads=await fixture.locator('main ruby.kra-ruby rt').allTextContents();
 evidence.readings=referenceReads; 
 await fixture.locator('main').screenshot({path:join(out,'web-demo-after.png')});
 evidence.images.push('web-demo-before.png','web-demo-after.png');
 const news=await context.newPage();
 try {
  await news.goto(officialUrl,{waitUntil:'domcontentloaded',timeout:30000});
  const header=news.locator('.p1_content h1').first();
  await header.waitFor();
  assert.match(await header.innerText(),/고고학/);
  const newsReport=await start(news.url());
  assert.ok(newsReport?.ok&&newsReport?.started,JSON.stringify(newsReport));
  await news.waitForFunction(()=>document.querySelectorAll('.p1_content h1 ruby.kra-ruby rt').length>=2,null,{timeout:135000});
  evidence.liveReadings=await header.locator('ruby.kra-ruby rt').allTextContents();
  await header.screenshot({path:join(out,'web-people-korean.png')});
  evidence.images.push('web-people-korean.png');
 }catch(error){
  evidence.liveError=String(error).slice(0,350);
  console.log('Public-site screenshot not obtained:',evidence.liveError)
 }finally{await news.close()}
} finally {
 await writeFile(join(out,'web-evidence.json'),JSON.stringify(evidence,null,2));
 console.log(JSON.stringify(evidence));
 await context?.close();
 server.close();
 await rm(user,{recursive:true,force:true});
}
