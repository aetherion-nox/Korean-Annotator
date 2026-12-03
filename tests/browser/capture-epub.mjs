import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir,mkdtemp,readdir,rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {resolve,join,extname} from 'node:path';
import {chromium} from 'playwright';

const zip=resolve(process.argv[2]||'Korean-EPUB-Annotator-v2.0.0.zip');
const output=resolve(process.argv[3]||'out/previews');
const work=await mkdtemp(join(tmpdir(),'kra-epub-capture-'));
const digest=createHash('sha256').update(await readFile(zip)).digest('hex');
assert.equal(digest,'476bf63dd7e0ffc7c3e3cfc77313d8c7b5d5ede7bc6c66b5023992d475379aad','not the exact public EPUB v2.0.0 ZIP');
await mkdir(output,{recursive:true});
await mkdir(join(work,'extension'));
execFileSync('unzip',['-q',zip,'-d',join(work,'extension')]);
const roots=await readdir(join(work,'extension'));
assert.equal(roots.length,1);
const installed=join(work,'extension',roots[0]);

execFileSync('python3',['-c',String.raw`
import pathlib, runpy, sqlite3, sys, zipfile
out, plugin = map(pathlib.Path, sys.argv[1:])
schema = runpy.run_path(str(plugin/'python/backend/upstream/app/schema.py'))['SCHEMA_SQL']
db = sqlite3.connect(out/'demo-dictionary.db')
db.executescript(schema)
words = [('경제','經濟','경제 활동과 자원의 교환'),('문화','文化','사회의 생활 양식'),('학교','學校','학생들이 배우는 곳'),('도서관','圖書館','책을 읽거나 빌리는 곳'),('역사','歷史','과거에 일어난 일'),('사회','社會','사람들이 함께 사는 집단'),('커피','coffee','커피콩을 볶아 만든 음료')]
db.execute('INSERT INTO import_metadata VALUES (1,?,?,?,?,?,?,?,?)', ('demo-dictionary','a'*64,'2026-12-03T00:00:00Z','fixture',len(words),len(words),0,len(words)))
for i,(word, origin, meaning) in enumerate(words,1):
 db.execute('INSERT INTO entries(id,target_code,written_form,part_of_speech,origin_raw,raw_json) VALUES (?,?,?,?,?,?)',(i,i,word,'명사',origin,'{}'))
 db.execute('INSERT INTO senses(entry_id,sense_number,definition) VALUES (?,?,?)',(i,'1',meaning))
 if not origin.isascii():
  db.execute('INSERT INTO conversion_candidates(written_form,entry_id,origin_raw,replacement,replacement_type,is_reliable) VALUES (?,?,?,?,?,1)',(word,i,origin,origin,'pure_hanja'))
db.commit()
db.execute('PRAGMA wal_checkpoint(TRUNCATE)')
db.close()
html = """<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="ko" lang="ko"><head><title>도서관에서 읽는 한국어</title><link rel="stylesheet" href="book.css" /></head><body><main><p class="folio">01 · 한국어 읽기</p><h1>도서관에서 읽는 한국어</h1><p class="lead">학교 도서관에서 한국의 문화와 역사를 읽어요.</p><p>오늘은 도서관에서 경제와 사회를 공부했어요. 책을 덮은 뒤 친구와 커피를 마셨어요.</p><p>내일도 학교에 가서 새로운 책을 골라 읽을 거예요.</p></main></body></html>"""
css = 'body{margin:0;background:#f5f1e8;color:#222d31;font:28px/2.2 "Noto Sans CJK KR",system-ui,sans-serif} main{margin:60px auto;padding:40px 58px 62px;background:#fffdf6;border:1px solid #e7decd;max-width:788px;border-radius:12px} .folio{font-size:16px;color:#626b74;font-weight:650;letter-spacing:0.12em;margin-top:0} h1{font-size:40px;line-height:1.5;margin:0 0 22px} .lead{color:#3c5662}'
container='''<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'''
opf='''<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:uuid:epub-screenshot</dc:identifier><dc:title>도서관에서 읽는 한국어</dc:title><dc:language>ko</dc:language><meta property="dcterms:modified">2026-12-03T00:00:00Z</meta></metadata><manifest><item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/><item id="style" href="book.css" media-type="text/css"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/></manifest><spine><itemref idref="chapter"/></spine></package>'''
nav='''<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>차례</title></head><body><nav epub:type="toc"><ol><li><a href="chapter.xhtml">도서관에서 읽는 한국어</a></li></ol></nav></body></html>'''
with zipfile.ZipFile(out/'Korean reading sample.epub','w') as book:
 book.writestr('mimetype','application/epub+zip',compress_type=zipfile.ZIP_STORED)
 for path,content in [('META-INF/container.xml',container),('OEBPS/book.opf',opf),('OEBPS/chapter.xhtml',html),('OEBPS/book.css',css),('OEBPS/nav.xhtml',nav)]:
  book.writestr(path,content,compress_type=zipfile.ZIP_DEFLATED)
`,work,installed]);
let browser,server;
const evidence={officialAsset:'https://github.com/aetherion-nox/Korean-Annotator/releases/download/epub-v2.0.0/Korean-EPUB-Annotator-v2.0.0.zip',assetSHA256:digest,fixture:'Synthetic Korean prose; synthetic 7-entry local SQLite dictionary; no external model',screenshots:[]};
try{
 browser=await chromium.launchPersistentContext(join(work,'profile'),{
  channel:'chromium',headless:true,acceptDownloads:true,
  viewport:{width:1160,height:800},deviceScaleFactor:1,locale:'zh-CN',colorScheme:'light',reducedMotion:'reduce',
  ...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{}),
  args:[`--disable-extensions-except=${installed}`,`--load-extension=${installed}`]
 });
 const worker=browser.serviceWorkers()[0]??await browser.waitForEvent('serviceworker',{timeout:25000});
 const version=await worker.evaluate(()=>chrome.runtime.getManifest().version);
 assert.equal(version,'2.0.0'); evidence.version=version;
 const origin='chrome-extension://'+new URL(worker.url()).host;
 await worker.evaluate(()=>chrome.storage.local.set({enableModelReview:false,manualModelReview:false,reviewAllCandidates:false,experimentalHanja:false,experimentalLoanword:false,smartSegmentation:false,reviewLocalConversions:false}));
 const logPages=page=>{
  page.on('pageerror',e=>console.error('PAGEERROR',e.message));
  page.on('console',m=>{if(m.type()==='error')console.error('BROWSER',m.text());});
 };
 const app=await browser.newPage();
 logPages(app);
 await app.goto(origin+'/epub.html');
 await app.locator('#dropZone').waitFor({state:'visible'});
 await app.evaluate(()=>document.fonts.ready);
 await app.screenshot({path:join(output,'epub-workspace.png')});
 evidence.screenshots.push('epub-workspace.png');
 console.log('WORKSPACE_CAPTURED',await app.locator('#phase').innerText());
 await app.locator('#settingsTab').click();
 await app.locator('#annotationAppearancePreview').waitFor({state:'visible'});
 await app.screenshot({path:join(output,'epub-appearance.png')});
 evidence.screenshots.push('epub-appearance.png');
 await app.locator('#annotateTab').click();

 const options=await browser.newPage();
 logPages(options);
 await options.goto(origin+'/options.html');
 await options.locator('#dictionaryFile').setInputFiles(join(work,'demo-dictionary.db'));
 await options.locator('#importDictionary').click();
 await options.waitForFunction(()=>document.querySelector('#dictionaryProgress').hidden&&!document.querySelector('#importDictionary').disabled,null,{timeout:60000});
 const state=await options.locator('#engineStatus').innerText();
 evidence.dictionaryStatus=state;
 console.log('DICTIONARY_STATUS',state);
 assert.match(state,/Dictionary imported|词典已导入|詞典已匯入|辞書を取り込み済み|사전 가져오기 완료/);
 await app.bringToFront();
 const downloadPromise=app.waitForEvent('download',{timeout:95000}).then(saved=>({saved}),error=>({error}));
 await app.locator('#epubFile').setInputFiles(join(work,'Korean reading sample.epub'));
 const progressMonitor=setInterval(async()=>{
  try{console.log('EPUB_PROGRESS',await app.locator('#phase').innerText(),await app.locator('#status').innerText());}catch{}
 },5000);
 const {saved,error}=await downloadPromise.finally(()=>clearInterval(progressMonitor));
 evidence.appStatus=await app.locator('#status').innerText();
 evidence.appPercentage=await app.locator('#percentage').innerText();
 if(error){
  await app.screenshot({path:join(output,'epub-diagnostic-not-for-docs.png')});
  throw Error('EPUB export absent: '+evidence.appStatus+' '+evidence.appPercentage,{cause:error});
 }
 const book=join(work,'annotated.epub');
 await saved.saveAs(book);
 await app.locator('#downloadEpub').waitFor({state:'visible'});
 assert.equal(await app.locator('#downloadEpub').isEnabled(),true);
 await app.screenshot({path:join(output,'epub-workspace.png')});
 for(const [type,src] of [['before','Korean reading sample.epub'],['after','annotated.epub']]){
  await mkdir(join(work,type));
  execFileSync('unzip',['-q',join(work,src),'-d',join(work,type)]);
 }
 server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   const path=join(work,url.pathname);
   assert.ok(path.startsWith(join(work,'before/'))||path.startsWith(join(work,'after/')));
   const suffix=extname(path);
   res.setHeader('Content-Type',suffix==='.xhtml'?'application/xhtml+xml; charset=utf-8':suffix==='.css'?'text/css; charset=utf-8':'application/octet-stream');
   res.end(await readFile(path));
  }catch{res.statusCode=404;res.end();}
 });
 await new Promise(ready=>server.listen(0,'127.0.0.1',ready));
 const render=await browser.newPage();
 for(const mode of ['before','after']){
  const res=await render.goto('http://127.0.0.1:'+server.address().port+'/'+mode+'/OEBPS/chapter.xhtml');
  assert.equal(res.status(),200);
  await render.evaluate(()=>document.fonts.ready);
  const rubies=await render.locator('ruby').allTextContents();
  if(mode==='before')assert.equal(rubies.length,0);
  else {
   assert.ok(rubies.length>=4,`No meaningful Ruby output: ${JSON.stringify(rubies)}; status: ${evidence.appStatus}`);
   evidence.rubyExamples=rubies.slice(0,10);
  }
  await render.screenshot({path:join(output,`epub-${mode}.png`)});
  evidence.screenshots.push(`epub-${mode}.png`);
 }
 console.log(JSON.stringify(evidence,null,2));
}finally{
 await writeFile(join(output,'epub-evidence.json'),JSON.stringify(evidence,null,2)+'\n');
 if(server){server.close();server.closeAllConnections();}
 if(browser)await Promise.race([browser.close(),new Promise(resolve=>setTimeout(resolve,7500))]);
 await rm(work,{recursive:true,force:true});
}

process.exit(0); // Chromium background workers cannot delay artifact handoff.
