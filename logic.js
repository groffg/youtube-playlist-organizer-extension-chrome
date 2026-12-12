/* Pure helpers: no DOM, no network. Unit-tested in test/logic.test.js. */
(function (root) {
  'use strict';

  // "1:02:03" -> 3723, "4:05" -> 245. Returns null when it cannot be parsed.
  function parseDuration(text) {
    if (typeof text !== 'string') return null;
    const parts = text.trim().split(':');
    if (parts.length < 2 || parts.length > 3) return null;
    let total = 0;
    for (const p of parts) {
      if (!/^\d+$/.test(p)) return null;
      total = total * 60 + Number(p);
    }
    return total;
  }

  function byDuration(dir) {
    return (a, b) => {
      // Videos with no known duration (live, unavailable) always go last.
      if (a.duration == null && b.duration == null) return 0;
      if (a.duration == null) return 1;
      if (b.duration == null) return -1;
      return dir === 'desc' ? b.duration - a.duration : a.duration - b.duration;
    };
  }

  function byChannel(dir) {
    return (a, b) => {
      const x = (a.channel || '').trim();
      const y = (b.channel || '').trim();
      if (!x && !y) return 0;
      if (!x) return 1;
      if (!y) return -1;
      const c = x.localeCompare(y, undefined, { sensitivity: 'base', numeric: true });
      return dir === 'desc' ? -c : c;
    };
  }

  // Stable sort; returns a new array. key: 'duration' | 'channel'; dir: 'asc' | 'desc'.
  function sortItems(items, key, dir) {
    const cmp = key === 'duration' ? byDuration(dir) : key === 'channel' ? byChannel(dir) : null;
    if (!cmp) throw new Error('Unknown sort key: ' + key);
    return items
      .map((item, i) => ({ item, i }))
      .sort((p, q) => cmp(p.item, q.item) || p.i - q.i)
      .map((p) => p.item);
  }

  // YouTube only shows a rounded age such as "3h ago", "2w ago", "Streamed 5mo ago" or
  // "1 year ago". Returns the number of days that label guarantees (2w -> 14), or null if
  // there is no such label (non-English page, upcoming or live video).
  const UNIT_DAYS = { s: 1 / 86400, mi: 1 / 1440, h: 1 / 24, d: 1, w: 7, mo: 30, y: 365 };
  function parseAgeDays(text) {
    const m = /(\d+)\s*(seconds?|secs?|s|minutes?|mins?|months?|mo|m|hours?|hrs?|h|days?|d|weeks?|wks?|w|years?|yrs?|y)\s+ago\b/i
      .exec(typeof text === 'string' ? text : '');
    if (!m) return null;
    const u = m[2].toLowerCase();
    const key = u.startsWith('mo') ? 'mo' : u.startsWith('m') ? 'mi' : u[0];
    return Number(m[1]) * UNIT_DAYS[key];
  }

  // Items published at least `days` days ago. Items with no known age are never selected.
  function selectPublishedOlderThan(items, days) {
    return items.filter((it) => typeof it.ageDays === 'number' && it.ageDays >= days);
  }

  // Items whose watched percentage is at least `percent`.
  function selectWatched(items, percent) {
    return items.filter((it) => typeof it.watchedPercent === 'number' && it.watchedPercent >= percent);
  }

  // Order-independent move list: each video goes right after the previous one in the
  // target order, so it works whatever order the server currently holds.
  function buildMoveActions(orderedSetVideoIds) {
    return orderedSetVideoIds.map((id, i) => {
      const action = { action: 'ACTION_MOVE_VIDEO_AFTER', setVideoId: id };
      if (i > 0) action.movedSetVideoIdPredecessor = orderedSetVideoIds[i - 1];
      return action;
    });
  }

  function buildRemoveActions(setVideoIds) {
    return setVideoIds.map((id) => ({ action: 'ACTION_REMOVE_VIDEO', setVideoId: id }));
  }

  function chunk(list, size) {
    const out = [];
    for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
    return out;
  }

  // Keeps scrolling until YouTube says there is nothing more to load (its "more to load"
  // marker is gone), never just because loading is slow. Throws instead of returning a
  // partial list. Time spent with the tab hidden does not count as stalling, because
  // YouTube does not load more videos in a hidden tab.
  async function waitForAll(page, options) {
    const { stepMs = 500, settleRounds = 3, stallMs = 30000 } = options || {};
    let last = -1, quiet = 0, stalled = 0;
    for (;;) {
      const count = page.count();
      const more = page.hasMore();
      const hidden = page.isHidden();
      if (count !== last) { quiet = 0; stalled = 0; last = count; }
      else if (!more) quiet++;
      else {
        quiet = 0;
        if (!hidden) stalled += stepMs;
      }
      if (!more && quiet >= settleRounds) return count;
      if (stalled >= stallMs) {
        throw new Error('Stopped after ' + count + ' videos: YouTube did not load the rest. ' +
          'Nothing was changed. Check your connection, reload the page and try again.');
      }
      page.onProgress(count, hidden);
      page.scroll();
      await page.sleep(stepMs);
    }
  }

  const api = {
    waitForAll, parseDuration, parseAgeDays, sortItems, selectPublishedOlderThan, selectWatched,
    buildMoveActions, buildRemoveActions, chunk,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PlaylistOrganizerLogic = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
