const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../logic.js');

// Label formats seen on YouTube in December 2026, as minute|hour|day|week|month|year with N = 2
// (singular forms use 1). Short forms are what the signed-in playlist rows show.
const SHORT = {
  de: ['vor 2 Min.', 'vor 2 Std.', 'vor 2 Tagen', 'vor 2 Wochen', 'vor 2 Monaten', 'vor 2 Jahren'],
  es: ['hace 2 min', 'hace 2 h', 'hace 2 d', 'hace 2 sem.', 'hace 2 m', 'hace 2 a'],
  'es-419': ['Transmitido hace 2 min', 'hace 2 h', 'hace 2 días', 'hace 2 sem.', 'hace 2 m', 'hace 2 a'],
  fr: ['il y a 2 min', 'il y a 2 h', 'il y a 2 j', 'il y a 2 sem.', 'il y a 2 m.', 'il y a 2 a'],
  'fr-CA': ['Diffusée il y a 2 min', 'Diffusée il y a 2 h', 'Diffusée il y a 2 j', 'Diffusée il y a 2 sem.', 'Diffusée il y a 2 m.', 'il y a 2 a'],
  ja: ['2 分前', '2 時間前', '2 日前', '2 週間前', '2 か月前', '2 年前'],
  ko: ['2분 전', '2시간 전', '2일 전', '2주 전', '2개월 전', '2년 전'],
  vi: ['2 phút trước', '2 giờ trước', '2 ngày trước', '2 tuần trước', '2 tháng trước', '2 năm trước'],
  pt: ['há 2 min.', 'há 2 h', 'há 2 dias', 'há 2 sem.', 'há 2 meses', 'há 2 anos'],
  'pt-PT': ['há 2 min', 'há 2 h', 'há 2 dias', 'há 2 sem.', 'há 2 meses', 'há 2 anos'],
  'zh-CN': ['2分钟前', '2小时前', '2天前', '2周前', '2个月前', '2年前'],
  'zh-TW': ['2 分鐘前', '2 小時前', '2 天前', '2 週前', '2 個月前', '2 年前'],
  'zh-HK': ['2 分鐘前', '2 小時前', '2 日前', '2 星期前', '2 個月前', '2 年前'],
};
const UNITS = ['2m', '2h', '2d', '2w', '2mo', '2y'];

test('short age labels mean the same as their English equivalents', () => {
  for (const [hl, labels] of Object.entries(SHORT)) {
    labels.forEach((label, i) => {
      assert.deepEqual(L.parseAgeRange('54K • ' + label, hl), L.parseAgeRange(UNITS[i] + ' ago', 'en'), hl + ' ' + label);
    });
  }
});

test('long, singular and streamed forms are read too', () => {
  const cases = [
    ['de', 'vor 1 Monat gestreamt', '1mo'], ['de', 'vor 2 Stunden', '2h'], ['es', 'hace 3 semanas', '3w'], ['es', 'Emitido hace 2 sem.', '2w'],
    ['es-419', 'hace 1 año', '1y'], ['fr', 'il y a 2 mois', '2mo'], ['fr', 'Diffusé il y a 1 m.', '1mo'], ['pt', 'há 1 mês', '1mo'],
    ['pt-PT', 'Transmitido há 1 dia', '1d'], ['ja', '2 日前 に配信済み', '2d'], ['ko', '스트리밍 시간: 1개월 전', '1mo'], ['vi', 'Phát trực tiếp 2 tuần trước', '2w'],
    ['zh-CN', '直播时间：2天前', '2d'], ['zh-TW', '直播時間：2 週前', '2w'], ['zh-HK', '2 星期前曾經串流', '2w'], ['fr', 'il y a\u00a02\u00a0j', '2d'],
  ];
  for (const [hl, label, en] of cases) assert.deepEqual(L.parseAgeRange(label, hl), L.parseAgeRange(en + ' ago', 'en'), hl + ' ' + label);
});

test('anything else is left for an exact lookup', () => {
  for (const [hl, label] of [
    ['es', 'dentro de 2 d'], ['de', 'in 2 Tagen'], ['fr', 'dans 2 j'], ['es', '2 m de vistas'], ['de', '2 Mio. Aufrufe'], ['ja', '2 人が視聴中'],
    ['zh-CN', '2万次观看'], ['de', 'il y a 2 j'], ['nl', '2 dagen geleden'], ['es', 'hace 2 lustros'], ['constructor', 'hace 2 d'], ['ko', ''],
  ]) assert.equal(L.parseAgeRange(label, hl), null, hl + ' ' + label);
});
