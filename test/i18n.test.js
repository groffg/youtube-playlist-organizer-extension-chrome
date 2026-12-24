const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { MESSAGES, detect, translator } = require('../i18n.js');

const placeholders = (m) => [...new Set((typeof m === 'string' ? m : m.other).match(/\{\w+\}/g) || [])].sort();

test('every language has every message with the same placeholders', () => {
  for (const [lang, messages] of Object.entries(MESSAGES)) {
    assert.deepEqual(Object.keys(messages).sort(), Object.keys(MESSAGES.en).sort(), lang);
    for (const [key, message] of Object.entries(messages)) {
      assert.deepEqual(placeholders(message), placeholders(MESSAGES.en[key]), lang + '.' + key);
      for (const form of typeof message === 'string' ? [message] : Object.values(message)) {
        assert.ok(form.trim(), lang + '.' + key);
        for (const p of form.match(/\{\w+\}/g) || []) assert.ok(placeholders(MESSAGES.en[key]).includes(p), lang + '.' + key);
      }
    }
  }
});

test('the panel and the store listing support the same languages', () => {
  assert.deepEqual(fs.readdirSync(path.join(__dirname, '..', '_locales')).sort(), Object.keys(MESSAGES).sort());
});

test('every message key used by content.js exists', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'content.js'), 'utf8');
  const used = [...source.matchAll(/\b(?:t|heading|unit)\('(\w+)'/g)].map((m) => m[1]);
  assert.ok(used.length > 30);
  for (const key of [...used, 'paused', 'loading', 'reordering', 'removing']) assert.ok(MESSAGES.en[key], key);
});

test('detect follows the page language, then the browser, then English', () => {
  assert.deepEqual(detect(['ja', 'ja-JP'], 'en-US'), { lang: 'ja', dateLocale: 'ja' });
  assert.deepEqual(detect([undefined, 'es-419'], 'en-US'), { lang: 'es', dateLocale: 'es-419' });
  assert.deepEqual(detect([undefined, ''], 'ko-KR'), { lang: 'ko', dateLocale: 'ko-KR' });
  assert.deepEqual(detect(['en'], 'en-GB'), { lang: 'en', dateLocale: 'en-GB' });
  assert.deepEqual(detect(['fr_CA'], 'en-US'), { lang: 'fr', dateLocale: 'fr-CA' });
  assert.deepEqual(detect(['nl-NL'], 'fr-FR'), { lang: 'en', dateLocale: 'en' });
  assert.deepEqual(detect([], undefined), { lang: 'en', dateLocale: 'en' });
  for (const [tag, key] of [['zh-CN', 'zh_CN'], ['zh-TW', 'zh_TW'], ['zh-HK', 'zh_TW'], ['zh-Hans', 'zh_CN'], ['pt', 'pt_BR'], ['pt-BR', 'pt_BR'], ['pt-PT', 'pt_PT'], ['de-AT', 'de'], ['vi', 'vi']]) {
    assert.equal(detect([tag], 'en-US').lang, key, tag);
    assert.ok(translator(key)('removeButton', { count: 2 }).includes('2'), tag);
  }
});

test('translator fills values and picks plural forms', () => {
  const en = translator('en');
  assert.equal(en('removeButton', { count: 1 }), 'Remove 1 video');
  assert.equal(en('removeButton', { count: 2 }), 'Remove 2 videos');
  assert.equal(en('confirmTitle', { selected: 1, count: 5 }), 'Remove 1 of 5 videos?');
  assert.equal(translator('fr')('confirmTitle', { selected: 1, count: 5 }), 'Retirer 1 sur 5 vidéos ?');
  assert.equal(translator('ja')('loading', { count: 7 }), '動画を読み込んでいます… 7');
  assert.equal(translator('fr')('removeButton', { count: 1000000 }), 'Retirer 1000000 vidéos');
  assert.throws(() => en('nope'), /Unknown message/);
});

test('the screenshot mock page loads and serves every content script', () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const page = read('store-assets/src/mock-playlist.html');
  const server = read('store-assets/src/screenshots.js');
  for (const script of JSON.parse(read('manifest.json')).content_scripts.flatMap((c) => c.js)) {
    assert.ok(page.includes(`<script src="/${script}"></script>`), 'mock page: ' + script);
    assert.ok(server.includes(`'/${script}': '${script}'`), 'screenshot server: ' + script);
  }
});
