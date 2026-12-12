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

test('selectOlderThan uses strictly more than N days and ignores untracked', () => {
  const now = 100 * L.DAY_MS;
  const items = [v('old'), v('edge'), v('new'), v('untracked')];
  const seen = { old: now - 31 * L.DAY_MS, edge: now - 30 * L.DAY_MS, new: now - 1 * L.DAY_MS };
  assert.deepEqual(L.selectOlderThan(items, seen, now, 30).map((i) => i.videoId), ['old']);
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
