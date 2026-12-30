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

test('parseAgeRange reads YouTube age labels', () => {
  const near = (text, min, max) => {
    const r = L.parseAgeRange(text);
    assert.ok(Math.abs(r.min - min) < 1e-9 && Math.abs(r.max - max) < 1e-9, text + ' -> ' + JSON.stringify(r));
  };
  near('3d ago', 2, 5);
  near('54K • 2w ago', 13, 22);
  near('7.1K • Streamed 5mo ago', 139, 187);
  near('1 month ago', 27, 63);
  near('1y ago', 364, 733);
  near('11h ago', 0, 1.5);
  near('30 minutes ago', 0, 31 / 1440 + 1);
  near('45m ago', 0, 46 / 1440 + 1);
  for (const t of ['1.2M views', 'hace 2 días', '', undefined]) assert.equal(L.parseAgeRange(t), null);
});

test('ageVerdict only trusts a label that settles the question', () => {
  const v = (t, days) => L.ageVerdict(L.parseAgeRange(t), days);
  assert.equal(v('2mo ago', 45), 'old');
  assert.equal(v('2w ago', 45), 'new');
  assert.equal(v('1mo ago', 45), 'check');
  assert.equal(v('4w ago', 30), 'check');
  assert.equal(v('', 30), 'check');
});

test('isOlderThan is strictly more than N days', () => {
  const now = 100 * 86400000;
  assert.equal(L.isOlderThan(now - 30 * 86400000, now, 30), false);
  assert.equal(L.isOlderThan(now - 30 * 86400000 - 1, now, 30), true);
});

test('lookupAll returns every result, a few at a time', async () => {
  let active = 0, peak = 0;
  const out = await L.lookupAll(['a', 'b', 'c', 'd', 'e', 'f', 'a'], async (id) => {
    peak = Math.max(peak, ++active);
    await new Promise((r) => setTimeout(r, 2));
    active--;
    if (id === 'c') throw new Error('nope');
    return id.toUpperCase();
  }, { concurrency: 3 });
  assert.equal(peak, 3);
  assert.deepEqual([...out], [['a', 'A'], ['b', 'B'], ['c', null], ['d', 'D'], ['e', 'E'], ['f', 'F']]);
});

test('lookupAll gives up after repeated failures', async () => {
  let calls = 0;
  const ids = Array.from({ length: 100 }, (_, i) => String(i));
  const out = await L.lookupAll(ids, async () => { calls++; return null; }, { concurrency: 1, maxFailures: 10 });
  assert.equal(calls, 10);
  assert.equal(out.size, 100);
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

test('waitForAll reports a stall with the caller\'s message', async () => {
  const page = fakePage({ total: 500, arrivals: { 2: 200 } });
  await assert.rejects(L.waitForAll(page, { ...opts, stallError: (n) => 'detenido ' + n }), { message: 'detenido 200' });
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

test('canRemove: only rows whose menu can remove them from this playlist', () => {
  const row = (playlistId, action) => ({ setVideoId: 's', menu: { menuRenderer: { items: [
    { menuNavigationItemRenderer: {} },
    { menuServiceItemRenderer: { serviceEndpoint: { playlistEditEndpoint: { playlistId, actions: [{ action }] } } } },
  ] } } });
  assert.equal(L.canRemove(row('WL', 'ACTION_REMOVE_VIDEO'), 'WL'), true);
  assert.equal(L.canRemove(row('WL', 'ACTION_REMOVE_VIDEO'), 'PLabc'), false);
  assert.equal(L.canRemove(row('WL', 'ACTION_ADD_VIDEO'), 'WL'), false);
  assert.equal(L.canRemove({ setVideoId: 's' }, 'WL'), false);
  assert.equal(L.canRemove(undefined, 'WL'), false);
});

// Shaped like YouTube's new-layout data. The remove command is modelled on the classic row menu.
const lockup = ({ id = 'vid', lines = [['Chan'], ['5.5M', '3w ago']], badge = '2:01', percent, entry } = {}) => ({
  contentId: id,
  contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
  contentImage: { thumbnailViewModel: { overlays: [{ thumbnailBottomOverlayViewModel: {
    badges: [{ thumbnailBadgeViewModel: { text: badge } }],
    ...(percent == null ? {} : { progressBar: { thumbnailOverlayProgressBarViewModel: { startPercent: percent } } }),
  } }] } },
  metadata: { lockupMetadataViewModel: {
    title: { content: 'Title' },
    metadata: { contentMetadataViewModel: { metadataRows: lines.map((l) => ({ metadataParts: l.map((content) => ({ text: { content } })) })) } },
    menuButton: entry ? { listItems: [{ onTap: { playlistEditEndpoint: { playlistId: 'PL1', actions: [{ action: 'ACTION_REMOVE_VIDEO', setVideoId: entry }] } } }] } : {},
  } },
});

test('parseLockup reads a video of the new layout', () => {
  const item = L.parseLockup(lockup({ percent: 92, entry: 'E1' }), 'PL1', 'en');
  assert.deepEqual([item.videoId, item.setVideoId, item.title, item.channel, item.duration, item.watchedPercent, item.published, item.upcoming],
    ['vid', 'E1', 'Title', 'Chan', 121, 92, '3w ago', false]);
  assert.ok(item.ageRange);
  const bare = L.parseLockup(lockup({ lines: [['5.5M', '3w ago']] }), 'PL1', 'en');
  assert.deepEqual([bare.setVideoId, bare.channel, bare.watchedPercent], ['', '', null]);
  assert.equal(L.parseLockup(lockup({ lines: [['Chan']], badge: 'LIVE' }), 'PL1', 'en').upcoming, true);
});

test('entryId only accepts a remove command for this playlist', () => {
  assert.equal(L.entryId(lockup({ entry: 'E1' }), 'PL1'), 'E1');
  assert.equal(L.entryId(lockup({ entry: 'E1' }), 'PL2'), '');
  assert.equal(L.entryId(lockup(), 'PL1'), '');
});

test('readPage returns videos of either layout and the next page token', () => {
  const next = { continuationItemViewModel: { continuationCommand: { innertubeCommand: { continuationCommand: { token: 'T' } } } } };
  const first = L.readPage({ contents: { a: [{ itemSectionRenderer: { contents: [{ lockupViewModel: lockup() }, { playlistVideoRenderer: { videoId: 'c' } }] } }, next] } });
  assert.deepEqual([first.videos.length, first.token], [2, 'T']);
  const last = L.readPage({ contents: {}, onResponseReceivedActions: [{ appendContinuationItemsAction: { continuationItems: [{ lockupViewModel: lockup() }] } }] });
  assert.deepEqual([last.videos.length, last.token], [1, '']);
});

test('pickEntry tells two copies of a video apart by position, and will not guess', () => {
  const e = (videoId, setVideoId) => ({ videoId, setVideoId });
  const items = [e('a', 's1'), e('b', 's2'), e('a', 's3')];
  assert.equal(L.pickEntry(items, ['a']).setVideoId, 's1');
  assert.equal(L.pickEntry(items, ['a', 'b', 'a']).setVideoId, 's3');
  // The page shows an order the list no longer has.
  assert.equal(L.pickEntry(items, ['a', 'a']), null);
  assert.equal(L.pickEntry(items, ['a', 'a', 'b']).setVideoId, 's2');
  assert.equal(L.pickEntry(items, ['z']), null);
  assert.equal(L.matchesShown(items.slice(0, 1), ['a', 'b']), false);
});
