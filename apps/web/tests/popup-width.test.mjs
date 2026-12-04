import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync(new URL('../popup.css', import.meta.url), 'utf8');
const main = css.match(/^main\s*\{([^}]+)\}/m)?.[1] ?? '';

test('annotation panel opened in a tab uses a comfortable desktop width without exceeding the available viewport', () => {
  assert.match(main, /(?:^|;)\s*width:\s*420px\s*;/);
  assert.match(main, /(?:^|;)\s*max-width:\s*100%\s*;/);
  assert.match(main, /box-sizing:\s*border-box/);
});

test('the toolbar popup requests the old desktop width independently of the host viewport', () => {
  assert.match(css, /\.toolbar-popup body\s*\{\s*width:\s*360px\s*;\s*\}/);
});
