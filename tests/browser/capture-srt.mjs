import assert from 'node:assert/strict';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';

const installed = resolve(process.env.EXTENSION_DIR || '');
const dictionary = resolve(process.env.SRT_DICTIONARY_PATH || process.env.DICTIONARY_PATH || process.env.DICTIONARY_ZIP || 'out/dictionaries/hanja_dict.zip');
const out = resolve(process.env.PREVIEW_DIR || 'out/previews');
const manifest = JSON.parse(await readFile(join(installed, 'manifest.json'), 'utf8'));
assert.equal(manifest.version, '2.0.0');
assert.match(manifest.name, /Korean SRT/);
await mkdir(out, {recursive:true});
const profile = await mkdtemp(join(tmpdir(), 'kra-srt-readme-'));
const createSubtitle = (lines, times) => lines.map((line,i) => `${i+1}\n${times[i]}\n${line}\n`).join('\n');
const times = [
  '00:00:00,000 --> 00:00:03,250',
  '00:00:03,500 --> 00:00:07,000',
  '00:00:07,300 --> 00:00:10,200'
];
const original = createSubtitle([
  '경제(經濟) 상황을 먼저 살펴봤어요.',
  '경제 자료는 컴퓨터로 확인했어요.',
  '교육 자료는 오늘 안에 보내 주세요.'
], times);
const reference = createSubtitle([
  'We looked at the economy first.',
  'We checked the economic data on a computer.',
  'Please send the teaching materials today.'
], times);
const hash = data => createHash('sha256').update(data).digest('hex');
let context;
try {
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless: true,
    ...(process.env.CHROME_EXECUTABLE ? {executablePath: process.env.CHROME_EXECUTABLE} : {}),
    viewport: {width: 1240, height: 1120},
    locale: 'zh-CN', acceptDownloads:true,
    args: [`--disable-extensions-except=${installed}`, `--load-extension=${installed}`]
  });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker',{timeout:30000});
  const loaded = await worker.evaluate(() => chrome.runtime.getManifest());
  assert.equal(loaded.name, manifest.name);
  assert.equal(loaded.version, manifest.version);
  const origin = "chrome-extension://" + new URL(worker.url()).host;
  const options = await context.newPage();
  const errors = [];
  options.on('pageerror', error => errors.push(error.message));
  await options.goto(origin + '/options.html');
  await options.locator('#engineStatus').waitFor({state:'visible'});
  await options.waitForFunction(() => document.querySelector('#engineStatus').textContent.trim().length > 0);
  await options.locator('#enableModelReview').uncheck();
  await options.waitForFunction(async () => (await chrome.storage.local.get('enableModelReview')).enableModelReview === false);
  await options.locator('#dictionaryFile').setInputFiles(dictionary);
  await options.locator('#importDictionary').click();
  try {
    await options.waitForFunction(() => /词典已导入|Dictionary imported|詞典已匯入/.test(document.querySelector('#engineStatus').textContent),null,{timeout:210000});
  } catch (error) {
    throw new Error(`Dictionary import did not succeed: ${await options.locator('#engineStatus').textContent()}`, {cause:error});
  }
  const tab = await context.newPage();
  tab.on('pageerror', error => errors.push(error.message));
  await tab.goto(origin + '/srt.html');
  await tab.locator('#subtitleFile').setInputFiles({name:'sample-ko.srt',mimeType:'application/x-subrip',buffer:Buffer.from(original)});
  await tab.waitForFunction(() => document.querySelector('#original').textContent.includes('경제 자료'));
  await tab.locator('#referenceFile').setInputFiles({name:'sample-en.srt',mimeType:'application/x-subrip',buffer:Buffer.from(reference)});
  await tab.waitForFunction(() => document.querySelector('#referenceInfo').textContent.includes('sample-en.srt'));
  await tab.locator('#start').click();
  await tab.waitForFunction(() => /完成：|处理失败：|等待手动聊天审核/.test(document.querySelector('#status').textContent),null,{timeout:180000});
  const status = await tab.locator('#status').textContent();
  assert.match(status, /完成：3 条字幕，(?:[1-9]\d*) 处标注/);
  const originalPreview = await tab.locator('#original').textContent();
  const annotation = await tab.locator('#output').textContent();
  assert.equal(originalPreview.trim(), original.trim());
  assert.notEqual(annotation, originalPreview);
  for (const time of times) assert.ok(annotation.includes(time), 'each timestamp is preserved');
  assert.ok(!annotation.includes('We looked at'), 'the separate reference must not leak into output');
  const stats = Object.fromEntries(await Promise.all(['localCount','pendingCount','modelCount','unresolvedCount'].map(async id => [id,Number(await tab.locator('#'+id).textContent())])));
  assert.equal(stats.modelCount,0);
  assert.deepEqual(errors,[]);
  await tab.evaluate(async () => await document.fonts.ready);
  await tab.screenshot({path:join(out,'srt-v2.0.0.png'),fullPage:true,animations:'disabled',scale:'css'});
  const previewCard = tab.locator('section.card').filter({has:tab.locator('#output')});
  await previewCard.screenshot({path:join(out,'srt-v2.0.0-preview.png'),animations:'disabled',scale:'css'});
  const [download] = await Promise.all([tab.waitForEvent('download'),tab.locator('#download').click()]);
  const downloaded = await readFile(await download.path(),'utf8');
  assert.equal(downloaded.trim(),annotation.trim(),'export matches real annotated preview');
  await writeFile(join(out,'srt-v2.0.0-proof.json'), JSON.stringify({
    manifest: {name:loaded.name,version:loaded.version},
    release:'https://github.com/aetherion-nox/Korean-Annotator/releases/tag/srt-v2.0.0',
    releaseZipSha256:'c26b6caa600a48aaa5440c84f24b3f7f5bdd592be65161f201ac7a76f6fa1eb5',
    browser:context.browser()?.version() || 'Chromium',
    workflow:'official extension, imported dictionary, real input controls, local-only annotation, verified UTF-8 download',
    syntheticFixtureSha256:hash(original),
    referenceFixtureSha256:hash(reference),
    exportSha256:hash(downloaded),
    viewport:tab.viewportSize(),status,stats,annotation
  },null,2)+'\n');
  console.log(status, stats, annotation);
} finally {
  await context?.close();
  await rm(profile,{recursive:true,force:true});
}
