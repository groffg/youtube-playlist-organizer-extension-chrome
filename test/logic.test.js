const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../logic.js');

const v = (videoId, channel, duration, watchedPercent) => ({ videoId, channel, duration, watchedPercent });

test('parseDuration', () => {
  assert.equal(L.parseDuration('4:05'), 245);
  assert.equal(L.parseDuration('1:02:03'), 3723);
  assert.equal(L.parseDuration('LIVE'), null);
  assert.equal(L.parseDuration(''), null);
  assert.equal(L.parseDuration(null), null);
});

test('sort by duration, both directions, unknown last, stable', () => {
  const items = [v('a', 'x', 300), v('b', 'x', null), v('c', 'x', 60), v('d', 'x', 300)];
  assert.deepEqual(L.sortItems(items, 'duration', 'asc').map((i) => i.videoId), ['c', 'a', 'd', 'b']);
  assert.deepEqual(L.sortItems(items, 'duration', 'desc').map((i) => i.videoId), ['a', 'd', 'c', 'b']);
  assert.deepEqual(items.map((i) => i.videoId), ['a', 'b', 'c', 'd'], 'input not mutated');
});

test('sort by channel is case-insensitive, stable, empty last', () => {
  const items = [v('1', 'beta', 1), v('2', 'Alpha', 1), v('3', '', 1), v('4', 'alpha', 1), v('5', 'Zed', 1)];
  assert.deepEqual(L.sortItems(items, 'channel', 'asc').map((i) => i.videoId), ['2', '4', '1', '5', '3']);
  assert.deepEqual(L.sortItems(items, 'channel', 'desc').map((i) => i.videoId), ['5', '1', '2', '4', '3']);
});

test('unknown sort key throws', () => assert.throws(() => L.sortItems([], 'nope', 'asc')));

test('parseAgeDays reads YouTube age labels', () => {
  assert.equal(L.parseAgeDays('54K • 11h ago'), 11 / 24);
  assert.equal(L.parseAgeDays('3d ago'), 3);
  assert.equal(L.parseAgeDays('2w ago'), 14);
  assert.equal(L.parseAgeDays('7.1K • Streamed 5mo ago'), 150);
  assert.equal(L.parseAgeDays('1y ago'), 365);
  assert.equal(L.parseAgeDays('1 month ago'), 30);
  assert.ok(Math.abs(L.parseAgeDays('30 minutes ago') - 30 / 1440) < 1e-9);
  assert.ok(Math.abs(L.parseAgeDays('45m ago') - 45 / 1440) < 1e-9);
  assert.equal(L.parseAgeDays('2 years ago'), 730);
  assert.equal(L.parseAgeDays('1.2M views'), null);
  assert.equal(L.parseAgeDays('hace 2 días'), null);
  assert.equal(L.parseAgeDays(''), null);
  assert.equal(L.parseAgeDays(undefined), null);
});

test('selectPublishedOlderThan keeps newer and undated videos', () => {
  const items = ['4w ago', '1mo ago', '2mo ago', ''].map((t, i) => ({ videoId: String(i), ageDays: L.parseAgeDays(t) }));
  assert.deepEqual(L.selectPublishedOlderThan(items, 30).map((i) => i.videoId), ['1', '2']);
  assert.deepEqual(L.selectPublishedOlderThan(items, 45).map((i) => i.videoId), ['2']);
});

test('selectWatched is inclusive at the threshold and ignores unknown progress', () => {
  const items = [v('a', '', 1, 80), v('b', '', 1, 79.9), v('c', '', 1, 100), v('d', '', 1, null), v('e', '', 1, undefined)];
  assert.deepEqual(L.selectWatched(items, 80).map((i) => i.videoId), ['a', 'c']);
});

test('buildMoveActions chains each video after the previous', () => {
  assert.deepEqual(L.buildMoveActions(['s1', 's2', 's3']), [
    { action: 'ACTION_MOVE_VIDEO_AFTER', setVideoId: 's1' },
    { action: 'ACTION_MOVE_VIDEO_AFTER', setVideoId: 's2', movedSetVideoIdPredecessor: 's1' },
    { action: 'ACTION_MOVE_VIDEO_AFTER', setVideoId: 's3', movedSetVideoIdPredecessor: 's2' },
  ]);
});

test('buildRemoveActions and chunk', () => {
  assert.deepEqual(L.buildRemoveActions(['x']), [{ action: 'ACTION_REMOVE_VIDEO', setVideoId: 'x' }]);
  assert.deepEqual(L.chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(L.chunk([], 2), []);
});

// A fake playlist page: `arrivals` maps a sleep number to the video count from then on.
function fakePage({ total, arrivals, hiddenUntil = 0 }) {
  let ticks = 0, count = 100;
  const seen = [];
  return {
    ticks: () => ticks,
    seen,
    count: () => count,
    hasMore: () => count < total,
    isHidden: () => ticks < hiddenUntil,
    scroll: () => {},
    sleep: async () => { ticks++; if (arrivals[ticks] != null) count = arrivals[ticks]; },
    onProgress: (n, hidden) => seen.push([n, hidden]),
  };
}
const opts = { stepMs: 500, settleRounds: 3, stallMs: 30000 };

test('waitForAll waits through slow pages instead of returning a partial list', async () => {
  // Each page takes 20 s (40 steps), far longer than the old 2 s cut-off.
  const page = fakePage({ total: 297, arrivals: { 40: 200, 80: 297 } });
  assert.equal(await L.waitForAll(page, opts), 297);
});

test('waitForAll handles thousands of videos', async () => {
  const arrivals = {};
  for (let i = 1; i < 50; i++) arrivals[i * 2] = (i + 1) * 100;
  assert.equal(await L.waitForAll(fakePage({ total: 5000, arrivals }), opts), 5000);
});

test('waitForAll throws, rather than returning, when loading stalls', async () => {
  const page = fakePage({ total: 500, arrivals: { 2: 200 } });
  await assert.rejects(L.waitForAll(page, opts), /Stopped after 200 videos.*Nothing was changed/);
});

test('waitForAll does not count time in a hidden tab as stalling', async () => {
  const page = fakePage({ total: 200, arrivals: { 210: 200 }, hiddenUntil: 200 });
  assert.equal(await L.waitForAll(page, opts), 200);
  assert.ok(page.seen.some(([, hidden]) => hidden));
});

test('waitForAll settles quickly when everything is already loaded', async () => {
  const page = fakePage({ total: 100, arrivals: {} });
  assert.equal(await L.waitForAll(page, opts), 100);
  assert.equal(page.ticks(), 3);
});
