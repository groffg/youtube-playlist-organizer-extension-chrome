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

  const DAY_MS = 24 * 60 * 60 * 1000;

  // The playlist only shows a rounded age such as "3h ago", "2w ago" or "Streamed 5mo ago".
  const UNIT_DAYS = { s: [1 / 86400, 1 / 86400], mi: [1 / 1440, 1 / 1440], h: [1 / 24, 1 / 24], d: [1, 1], w: [7, 7], mo: [28, 31], y: [365, 366] };

  // Age labels as YouTube writes them in other display languages (short and long forms, taken
  // from real pages in December 2026). The whole label must match, so anything unfamiliar gets
  // an exact date lookup instead of a guess. Note "m" / "m." are months in Spanish and French.
  const age = (before, units, after) => Object.entries(units).map(([unit, words]) =>
    [unit, new RegExp(('^' + before + '(\\d+) ?(?:' + words + ')' + after + '$').normalize('NFC'), 'u')]);
  const AGE_LABELS = {
    de: age('vor ', { mi: 'Min\\.|Minuten?', h: 'Std\\.|Stunden?', d: 'Tag|Tagen', w: 'Woche|Wochen', mo: 'Monat|Monaten', y: 'Jahr|Jahren' }, '(?: gestreamt)?'),
    es: age('(?:(?:Emitido|Transmitido) )?hace ', { mi: 'min|minutos?', h: 'h|horas?', d: 'd|días?', w: 'sem\\.|semanas?', mo: 'm|mes|meses', y: 'a|años?' }, ''),
    fr: age('(?:Diffusée? )?il y a ', { mi: 'min|minutes?', h: 'h|heures?', d: 'j|jours?', w: 'sem\\.|semaines?', mo: 'm\\.|mois', y: 'a|ans?' }, ''),
    pt: age('(?:Transmitido )?há ', { mi: 'min\\.?|minutos?', h: 'h|horas?', d: 'dias?', w: 'sem\\.|semanas?', mo: 'mês|meses', y: 'anos?' }, ''),
    vi: age('(?:Phát trực tiếp )?', { mi: 'phút', h: 'giờ', d: 'ngày', w: 'tuần', mo: 'tháng', y: 'năm' }, ' trước'),
    ja: age('', { mi: '分', h: '時間', d: '日', w: '週間', mo: 'か月', y: '年' }, ' ?前(?: に配信済み)?'),
    ko: age('(?:스트리밍 시간: )?', { mi: '분', h: '시간', d: '일', w: '주', mo: '개월', y: '년' }, ' 전'),
    zh: age('(?:(?:直播时间|直播時間)：)?', { mi: '分钟|分鐘', h: '小时|小時', d: '天|日', w: '周|週|星期', mo: '个月|個月', y: '年' }, ' ?前(?:曾經串流)?'),
  };

  function labelUnit(text, lang) {
    if (lang === 'en') {
      const m = /(\d+)\s*(seconds?|secs?|s|minutes?|mins?|months?|mo|m|hours?|hrs?|h|days?|d|weeks?|wks?|w|years?|yrs?|y)\s+ago\b/i.exec(text);
      if (!m) return null;
      const u = m[2].toLowerCase();
      return [Number(m[1]), u.startsWith('mo') ? 'mo' : u.startsWith('m') ? 'mi' : u[0]];
    }
    // The label follows the view count: "54K • 11h ago".
    const label = text.split('•').pop().replace(/\s+/g, ' ').trim().normalize('NFC');
    for (const [unit, pattern] of Object.prototype.hasOwnProperty.call(AGE_LABELS, lang) ? AGE_LABELS[lang] : []) {
      const m = pattern.exec(label);
      if (m) return [Number(m[1]), unit];
    }
    return null;
  }

  // Returns the range of days the true age can fall in, deliberately a little wide, or null
  // if there is no label we recognize (unsupported language, live video). `hl` is YouTube's
  // display language.
  function parseAgeRange(text, hl) {
    const lang = String(hl || 'en').split(/[-_]/)[0].toLowerCase();
    const found = labelUnit(typeof text === 'string' ? text : '', lang);
    if (!found) return null;
    const [n, unit] = found;
    return { min: Math.max(0, n * UNIT_DAYS[unit][0] - 1), max: (n + 1) * UNIT_DAYS[unit][1] + 1 };
  }

  // 'old' / 'new' when the label alone settles "more than `days` days old", else 'check'.
  function ageVerdict(range, days) {
    if (!range) return 'check';
    if (range.min > days) return 'old';
    if (range.max <= days) return 'new';
    return 'check';
  }

  const isOlderThan = (publishedMs, now, days) => now - publishedMs > days * DAY_MS;

  // Looks up each id, a few at a time. Returns Map(id -> result or null). Gives up after
  // `maxFailures` failures in a row so a throttled or changed service is not hammered.
  async function lookupAll(ids, lookupOne, options) {
    const { concurrency = 4, maxFailures = 10, onProgress } = options || {};
    const results = new Map(ids.map((id) => [id, null]));
    const queue = Array.from(results.keys());
    let next = 0, done = 0, failures = 0;
    async function worker() {
      while (next < queue.length && failures < maxFailures) {
        const id = queue[next++];
        let value = null;
        try { value = await lookupOne(id); } catch (e) { value = null; }
        if (value == null) failures++;
        else { failures = 0; results.set(id, value); }
        done++;
        if (onProgress) onProgress(done, queue.length);
      }
    }
    await Promise.all(Array.from({ length: concurrency }, worker));
    return results;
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
    const { stepMs = 500, settleRounds = 3, stallMs = 30000, stallError } = options || {};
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
        throw new Error(stallError ? stallError(count) : 'Stopped after ' + count + ' videos: YouTube did not load the rest. ' +
          'Nothing was changed. Check your connection, reload the page and try again.');
      }
      page.onProgress(count, hidden);
      page.scroll();
      await page.sleep(stepMs);
    }
  }

  // True when a row's own menu offers to remove it from this playlist, so it is one you can edit.
  function canRemove(data, playlistId) {
    const menu = data && data.menu && data.menu.menuRenderer;
    return !!(data && data.setVideoId && menu) && (menu.items || []).some((item) => {
      const service = item.menuServiceItemRenderer;
      const edit = service && service.serviceEndpoint && service.serviceEndpoint.playlistEditEndpoint;
      return !!edit && edit.playlistId === playlistId && (edit.actions || []).some((a) => a.action === 'ACTION_REMOVE_VIDEO');
    });
  }

  const api = { canRemove,
    waitForAll, parseDuration, parseAgeRange, ageVerdict, isOlderThan, lookupAll, sortItems, selectWatched,
    buildMoveActions, buildRemoveActions, chunk,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PlaylistOrganizerLogic = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
