/* Playlist Organizer for YouTube. Runs in the page's own JavaScript world (see manifest
 * "world": "MAIN") because it needs the video data and session settings YouTube keeps there. */
(function () {
  'use strict';
  if (window.__playlistOrganizerLoaded) return;
  window.__playlistOrganizerLoaded = true;

  const L = window.PlaylistOrganizerLogic;
  const I = window.PlaylistOrganizerI18n;
  const ORIGIN = 'https://www.youtube.com';
  const BATCH = 50;
  const LISTED = 12; // videos named in the confirmation dialog
  const TIMEOUT = 30000; // ms to wait for YouTube to answer a request
  const FADE = 450; // ms a deleted row takes to fade out

  let host = null;     // shadow host element
  let ui = null;       // refs into the shadow DOM
  let busy = false;
  let mountedAt = 0;
  let placeTimer = null;
  let dialog = null;   // the open confirmation dialog: { listId, close }
  // A row being deleted with its trash button is keyed by setVideoId in the current layout, which
  // reuses row elements, and by the row element in the newer one, whose rows carry no data.
  const pending = new Set(); // waiting for YouTube
  const fading = new Set(); // deleted, fading out
  const removed = new Set(); // setVideoIds it has deleted
  const goneRows = new WeakMap(); // newer layout: hidden row -> the videoId it showed
  let deletions = Promise.resolve(); // runs those deletes one at a time
  let staleList = null; // a playlist deleted from before it had fully loaded
  let lockupList = null; // the new layout's videos: { id, items (null while fetching) }
  let locale = { lang: 'en', dateLocale: 'en' };
  let t = I.translator('en');

  /* ---------- reading the page ---------- */

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const listId = () => new URL(location.href).searchParams.get('list');
  const onPlaylistPage = () => location.pathname === '/playlist' && !!listId();
  const stillOn = (id) => onPlaylistPage() && listId() === id;
  const allRows = () => Array.from(document.querySelectorAll('ytd-playlist-video-renderer'));
  const setIdOf = (row) => (row.data && row.data.setVideoId) || '';
  const rows = () => allRows().filter((row) => !removed.has(setIdOf(row)));

  // YouTube's newer layout. Its rows do not carry the data, so it is fetched (see fetchPlaylist).
  const lockupRows = (id) => Array.from(document.querySelectorAll('yt-lockup-view-model')).filter((row) => {
    const a = row.querySelector('a[href*="/watch"]');
    return !!a && new URL(a.href, ORIGIN).searchParams.get('list') === id;
  });
  const lockupVideoId = (row) => new URL(row.querySelector('a[href*="/watch"]').href, ORIGIN).searchParams.get('v');
  const isNewLayout = () => !allRows().some((row) => row.offsetParent !== null) && lockupRows(listId()).length > 0;
  const titleOf = (d) => (d && d.title && (d.title.simpleText || (d.title.runs && d.title.runs.map((r) => r.text).join('')))) || '';

  const cfg = (k) => (window.ytcfg && window.ytcfg.get ? window.ytcfg.get(k) : undefined);

  function readRow(el) {
    const d = el.data || {};
    const text = (t) => (t && (t.simpleText || (t.runs && t.runs.map((r) => r.text).join('')))) || '';

    let duration = d.lengthSeconds != null ? Number(d.lengthSeconds) : null;
    if (duration == null || Number.isNaN(duration)) {
      const badge = el.querySelector('ytd-thumbnail-overlay-time-status-renderer, badge-shape .badge-shape-wiz__text');
      duration = badge ? L.parseDuration(badge.textContent) : null;
    }

    let watchedPercent = null;
    const overlays = d.thumbnailOverlays || [];
    const resume = overlays.find((o) => o.thumbnailOverlayResumePlaybackRenderer);
    if (resume) watchedPercent = Number(resume.thumbnailOverlayResumePlaybackRenderer.percentDurationWatched);
    else {
      const bar = el.querySelector('ytd-thumbnail-overlay-resume-playback-renderer #progress');
      const m = bar && /([\d.]+)%/.exec(bar.style.width || '');
      if (m) watchedPercent = Number(m[1]);
    }
    if (Number.isNaN(watchedPercent)) watchedPercent = null;

    let channel = text(d.shortBylineText);
    if (!channel) {
      const a = el.querySelector('ytd-channel-name a');
      channel = a ? a.textContent.trim() : '';
    }

    // e.g. "54K • 11h ago"
    const info = text(d.videoInfo) || (el.querySelector('#video-info') || {}).textContent || '';
    const ageRange = L.parseAgeRange(info, cfg('HL') || document.documentElement.lang);
    const published = ageRange ? info.split('•').pop().trim() : '';

    return {
      ageRange,
      published,
      upcoming: !!d.upcomingEventData,
      videoId: d.videoId || '',
      setVideoId: d.setVideoId || '',
      title: text(d.title) || (el.querySelector('#video-title') || {}).textContent || '(untitled)',
      channel,
      duration: Number.isFinite(duration) ? duration : null,
      watchedPercent,
    };
  }

  const readAll = () => rows().map(readRow).filter((it) => it.videoId);

  // True while YouTube still has another page of videos to fetch for the visible list.
  const hasMore = () => Array.from(document.querySelectorAll('ytd-playlist-video-list-renderer'))
    .some((list) => list.offsetParent !== null && list.querySelector('ytd-continuation-item-renderer'));

  // Playlists load ~100 videos at a time as you scroll. Returns the complete list or throws.
  async function loadEverything(onProgress) {
    if (isNewLayout()) return fetchPlaylist(listId(), (n) => onProgress(t('loading', { count: n })));
    const startY = window.scrollY;
    const id = listId();
    try {
      await L.waitForAll({
        count: () => {
          if (!stillOn(id)) throw new Error(t('leftPlaylist'));
          return rows().length;
        },
        hasMore,
        isHidden: () => document.hidden,
        scroll: () => window.scrollTo(0, document.documentElement.scrollHeight),
        sleep,
        onProgress: (n, hidden) => onProgress(t(hidden ? 'paused' : 'loading', { count: n })),
      }, { stallError: (n) => t('stalled', { count: n }) });
    } finally {
      if (stillOn(id)) window.scrollTo(0, startY);
    }
    return readAll();
  }

  // Versions before this one recorded when each video was first seen. Delete those records.
  function removeOldRecords() {
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith('playlist-organizer:v1:'))
        .forEach((k) => localStorage.removeItem(k));
    } catch (e) { /* storage blocked */ }
  }

  /* ---------- talking to YouTube ---------- */

  async function sha1Hex(s) {
    const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  // A signed-in request to the service YouTube's own pages use.
  async function youtubei(endpoint, body) {
    const cookie = (n) => { const m = document.cookie.match(new RegExp('(?:^|;\\s*)' + n + '=([^;]+)')); return m && m[1]; };
    const sapisid = cookie('SAPISID') || cookie('__Secure-3PAPISID');
    const context = cfg('INNERTUBE_CONTEXT');
    if (!sapisid || !context) throw new Error(t('notSignedIn'));

    const ts = Math.floor(Date.now() / 1000);
    const hash = await sha1Hex(ts + ' ' + sapisid + ' ' + ORIGIN);
    const headers = {
      'Content-Type': 'application/json',
      Authorization: 'SAPISIDHASH ' + ts + '_' + hash,
      'X-Origin': ORIGIN,
      'X-Goog-AuthUser': String(cfg('SESSION_INDEX') || 0),
      'X-Youtube-Client-Name': String(cfg('INNERTUBE_CONTEXT_CLIENT_NAME') || 1),
      'X-Youtube-Client-Version': String(cfg('INNERTUBE_CONTEXT_CLIENT_VERSION') || ''),
    };
    const delegated = cfg('DELEGATED_SESSION_ID');
    if (delegated) headers['X-Goog-PageId'] = delegated;

    const key = cfg('INNERTUBE_API_KEY');
    const url = ORIGIN + '/youtubei/v1/' + endpoint + '?prettyPrint=false' + (key ? '&key=' + encodeURIComponent(key) : '');
    try {
      const res = await fetch(url, {
        method: 'POST', credentials: 'include', headers,
        body: JSON.stringify({ context, ...body }), signal: AbortSignal.timeout(TIMEOUT),
      });
      if (!res.ok) throw new Error(t('refused', { status: res.status }));
      return await res.json();
    } catch (e) {
      if (e.name !== 'TimeoutError') throw e;
      // The request may still have reached YouTube, so its outcome is unknown.
      const err = new Error(t('timedOut'));
      err.timedOut = true;
      throw err;
    }
  }

  async function editPlaylist(playlistId, actions) {
    const json = await youtubei('browse/edit_playlist', { playlistId, actions });
    if (json.status && json.status !== 'STATUS_SUCCEEDED') throw new Error(t('reported', { status: json.status }));
  }

  // The whole playlist, page by page, for the new layout. Returns the complete list or throws.
  // With `enough`, stops at the first page that satisfies it and returns the list so far.
  async function fetchPlaylist(id, onProgress, enough) {
    const lang = cfg('HL') || document.documentElement.lang;
    const items = [];
    const seen = new Set();
    let body = { browseId: 'VL' + id };
    while (body) {
      const page = L.readPage(await youtubei('browse', body));
      // An empty first page under a list that shows videos means the response was not understood.
      if (!items.length && !page.videos.length) throw new Error(t('unreadable'));
      page.videos.forEach((v) => items.push(v.lockup ? L.parseLockup(v.lockup, id, lang)
        : readRow({ data: v.classic, querySelector: () => null })));
      if (onProgress) onProgress(items.length);
      if (!stillOn(id)) throw new Error(t('leftPlaylist'));
      if (page.token && seen.has(page.token)) throw new Error(t('stalled', { count: items.length }));
      seen.add(page.token);
      if (enough && enough(items.filter((it) => it.videoId && !removed.has(it.setVideoId)))) break;
      body = page.token ? { continuation: page.token } : null;
    }
    return items.filter((it) => it.videoId && !removed.has(it.setVideoId));
  }

  async function applyActions(playlistId, actions, label) {
    const batches = L.chunk(actions, BATCH);
    for (let i = 0; i < batches.length; i++) {
      setStatus(t(label, { done: Math.min((i + 1) * BATCH, actions.length), total: actions.length }));
      await editPlaylist(playlistId, batches[i]);
      await sleep(250);
    }
  }

  // The exact publication time (ms) from the service YouTube's player uses, or null.
  async function fetchPublished(videoId) {
    const context = cfg('INNERTUBE_CONTEXT');
    if (!context) return null;
    const res = await fetch(ORIGIN + '/youtubei/v1/player?prettyPrint=false', {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ context, videoId }), signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const info = data.microformat && data.microformat.playerMicroformatRenderer;
    const ms = Date.parse((info && (info.publishDate || info.uploadDate)) || '');
    return Number.isFinite(ms) ? ms : null;
  }

  /* ---------- operations ---------- */

  async function run(fn) {
    if (busy || pending.size) return;
    // YouTube loads the rest of a list by position, so a delete can make it skip a video.
    if (staleList === listId()) { setStatus(t('reloadFirst')); await sleep(1500); location.reload(); return; }
    busy = true; setButtons(false);
    try { await fn(); }
    catch (e) { setStatus(t('error', { message: e && e.message ? e.message : e }), true); }
    finally { busy = false; setButtons(true); }
  }

  async function doSort(key, dir) {
    const id = listId();
    const items = await loadEverything(setStatus);
    const bad = items.filter((i) => !i.setVideoId);
    if (bad.length) throw new Error(t('unreadableCount', { count: bad.length }));
    if (items.length < 2) { setStatus(t('nothingToSort')); return; }
    if (!stillOn(id)) throw new Error(t('leftPlaylist'));
    const sorted = L.sortItems(items, key, dir);
    await applyActions(id, L.buildMoveActions(sorted.map((i) => i.setVideoId)), 'reordering');
    setStatus(t('doneReloading')); await sleep(600); location.reload();
  }

  // Videos published more than `days` days ago. Exact dates are fetched only where the
  // rounded label cannot settle it; a video whose date cannot be checked is kept.
  async function findOld(id, items, days) {
    const lookup = async (list) => {
      const dates = await L.lookupAll(list.map((i) => i.videoId), (videoId) => {
        if (!stillOn(id)) throw new Error('left the playlist');
        return fetchPublished(videoId);
      }, { onProgress: (n, of) => setStatus(t('checkingDates', { done: n, total: of })) });
      if (!stillOn(id)) throw new Error(t('leftPlaylist'));
      list.forEach((i) => { i.publishedMs = dates.get(i.videoId); });
    };

    const candidates = items.filter((i) => !i.upcoming);
    const unsure = candidates.filter((i) => L.ageVerdict(i.ageRange, days) === 'check');
    await lookup(unsure);
    const now = Date.now();
    const picked = candidates.filter((i) => {
      const verdict = L.ageVerdict(i.ageRange, days);
      return verdict === 'old' || (verdict === 'check' && i.publishedMs != null && L.isOlderThan(i.publishedMs, now, days));
    });
    const unchecked = unsure.filter((i) => i.publishedMs == null).length;
    // Real dates for the videos the confirmation dialog lists by name.
    await lookup(picked.slice(0, LISTED).filter((i) => i.publishedMs == null));
    return { picked, unchecked };
  }

  async function doRemove(kind) {
    const id = listId();
    const items = await loadEverything(setStatus);
    let picked, none, intro, unchecked = '';
    if (kind === 'old') {
      const days = clampInt(ui.days.value, 1, 3650, 30);
      const found = await findOld(id, items, days);
      picked = found.picked;
      none = t('noneOld', { count: days });
      intro = t('introOld', { count: days });
      if (found.unchecked) unchecked = t('unchecked', { count: found.unchecked });
    } else {
      const pct = clampInt(ui.pct.value, 1, 100, 80);
      picked = L.selectWatched(items, pct);
      none = t('noneWatched', { percent: pct });
      intro = t('introWatched', { percent: pct });
    }
    if (!picked.length) { setStatus(unchecked ? none + ' ' + unchecked : none); return; }
    if (picked.some((i) => !i.setVideoId)) throw new Error(t('unreadable'));
    if (!stillOn(id)) throw new Error(t('leftPlaylist'));
    const ok = await confirmDialog(picked, intro, unchecked, items.length);
    if (!ok) { setStatus(t('cancelled')); return; }
    if (!stillOn(id)) throw new Error(t('leftPlaylist'));
    await applyActions(id, L.buildRemoveActions(picked.map((i) => i.setVideoId)), 'removing');
    setStatus(t('removedReloading', { count: picked.length })); await sleep(600); location.reload();
  }

  /* ---------- one-click delete on each row ---------- */

  const TRASH = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

  // Ask YouTube's own list to drop the row, as it does after "Remove from" in the video's menu.
  // If that stops working, the plo-removed class still hides the row.
  function dropRow(row, setVideoId) {
    const list = row.closest('ytd-playlist-video-list-renderer');
    if (!list) return;
    list.dispatchEvent(new CustomEvent('yt-action', {
      bubbles: true,
      composed: true,
      detail: { actionName: 'yt-playlist-remove-videos-action', args: [{ playlistRemoveVideosAction: { setVideoIds: [setVideoId] } }], returnValue: [] },
    }));
  }

  // The entry a newer-layout row stands for, from a list fetched now: the one loaded with the page
  // goes stale, and a video saved twice has two entries that only their position tells apart.
  async function findEntry(id, row, videoId) {
    const found = lockupRows(id).filter((r) => goneRows.get(r) !== lockupVideoId(r));
    const shown = found.slice(0, found.indexOf(row) + 1).map(lockupVideoId);
    if (shown[shown.length - 1] !== videoId) throw new Error(t('listChanged'));
    const items = await fetchPlaylist(id, null, (list) => L.matchesShown(list, shown));
    const video = L.pickEntry(items, shown);
    if (!video || !video.setVideoId) throw new Error(t('listChanged'));
    return video;
  }

  // key marks the row while it is deleted (see pending); find() resolves to { setVideoId, title }.
  function deleteRow(row, key, find) {
    const id = listId();
    if (busy || pending.has(key) || fading.has(key)) return;
    pending.add(key);
    setButtons(false);
    deletions = deletions.then(async () => {
      try {
        const { setVideoId, title } = await find();
        await editPlaylist(id, L.buildRemoveActions([setVideoId]));
        if (!isNewLayout() && hasMore()) staleList = id;
        pending.delete(key);
        fading.add(key);
        decorate();
        await sleep(FADE);
        removed.add(setVideoId);
        if (row.matches('yt-lockup-view-model')) goneRows.set(row, lockupVideoId(row));
        dropRow(row, setVideoId);
        setStatus(t('removedOne', { title }));
      } catch (e) {
        if (e && e.timedOut) staleList = id;
        setStatus(t('error', { message: e && e.message ? e.message : e }), true);
        openPanel(true);
      } finally {
        pending.delete(key);
        fading.delete(key);
        setButtons(!pending.size);
      }
    });
  }

  function trashButton(onClick) {
    const b = el('button', { className: 'plo-trash', type: 'button', title: t('deleteVideo') });
    b.setAttribute('aria-label', t('deleteVideo'));
    b.append(icon(TRASH));
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClick(); });
    return b;
  }

  // Put a trash button left of the menu on every video that can be removed from this playlist.
  // YouTube adds and reuses rows as you scroll, so this re-runs every second.
  function decorate() {
    const id = listId();
    decorateLockups(id);
    allRows().forEach((row) => {
      const key = setIdOf(row);
      row.classList.toggle('plo-removed', removed.has(key));
      row.classList.toggle('plo-deleting', pending.has(key) || fading.has(key));
      row.classList.toggle('plo-fading', fading.has(key));
      let b = row.querySelector(':scope > .plo-trash');
      const menu = row.querySelector(':scope > #menu');
      if (!menu || !L.canRemove(row.data, id)) { if (b) b.remove(); return; }
      if (!b) {
        b = trashButton(() => {
          if (!L.canRemove(row.data, listId())) return;
          const video = { setVideoId: row.data.setVideoId, title: titleOf(row.data) };
          deleteRow(row, video.setVideoId, async () => video);
        });
        menu.before(b);
      }
      b.disabled = busy || pending.has(key) || fading.has(key);
    });
  }

  // The page holds data for the first videos only. It shows whether you can edit this playlist.
  const editableLockups = (id) => Array.from(document.querySelectorAll('yt-item-section-renderer'))
    .some((s) => ((s.data && s.data.contents) || []).some((c) => c.lockupViewModel && L.entryId(c.lockupViewModel, id)));

  function decorateLockups(id) {
    const found = lockupRows(id);
    if (!found.length) return;
    if (!lockupList || lockupList.id !== id) {
      if (!editableLockups(id)) return;
      const list = { id, items: null };
      lockupList = list;
      fetchPlaylist(id).then((items) => { list.items = items; decorate(); })
        .catch((e) => setStatus(t('error', { message: e && e.message ? e.message : e }), true));
    }
    if (!lockupList.items) return;

    // Match rows to fetched videos in order, so that a video saved twice keeps its own entry.
    const queues = new Map();
    lockupList.items.filter((it) => !removed.has(it.setVideoId)).forEach((it) => { if (!queues.has(it.videoId)) queues.set(it.videoId, []); queues.get(it.videoId).push(it); });
    found.forEach((row) => {
      const videoId = lockupVideoId(row);
      const gone = goneRows.get(row) === videoId;
      row.classList.toggle('plo-removed', gone);
      row.classList.toggle('plo-deleting', pending.has(row) || fading.has(row));
      row.classList.toggle('plo-fading', fading.has(row));
      let b = row.querySelector('.plo-trash');
      if (gone) return;
      const video = (queues.get(videoId) || []).shift();
      const more = row.querySelector('yt-lockup-metadata-view-model button-view-model');
      if (!video || !video.setVideoId || !more) { if (b) b.remove(); return; }
      if (!b) {
        b = trashButton(() => {
          const shown = lockupVideoId(row);
          deleteRow(row, row, () => findEntry(listId(), row, shown));
        });
        more.parentElement.before(b);
      }
      b.disabled = busy || pending.has(row) || fading.has(row);
    });
  }

  const clampInt = (v, lo, hi, dflt) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };

  /* ---------- UI (shadow DOM so YouTube's CSS cannot touch it) ---------- */

  // The trash buttons sit inside YouTube's rows, so their style goes in the page itself.
  const ROW_CSS = `
    .plo-trash { flex: none; align-self: center; width: 40px; height: 40px; padding: 8px; border: 0; border-radius: 50%;
                 background: transparent; color: var(--yt-spec-text-secondary, #606060); cursor: pointer; }
    .plo-trash svg { display: block; width: 24px; height: 24px; fill: currentColor; }
    .plo-trash:hover:not(:disabled) { background: #9e3b2c; color: #fff; }
    .plo-trash:focus-visible { outline: 2px solid currentColor; }
    .plo-trash:disabled { opacity: .35; cursor: default; }
    yt-lockup-metadata-view-model .plo-trash { align-self: flex-start; margin: 0 32px 0 auto; }
    ytd-playlist-video-renderer.plo-removed, yt-lockup-view-model.plo-removed { display: none !important; }
    ytd-playlist-video-renderer.plo-deleting, yt-lockup-view-model.plo-deleting {
      outline: 2px solid #d93025; outline-offset: -2px; border-radius: 8px; background: rgba(217,48,37,.1); }
    yt-lockup-view-model.plo-deleting { display: block; }
    ytd-playlist-video-renderer.plo-fading, yt-lockup-view-model.plo-fading {
      opacity: 0; transform: scale(.97); pointer-events: none;
      transition: opacity ${FADE}ms ease-in, transform ${FADE}ms ease-in; }
    @media (prefers-reduced-motion: reduce) {
      ytd-playlist-video-renderer.plo-fading, yt-lockup-view-model.plo-fading { transition: none; }
    }
  `;

  const CSS = `
    :host { all: initial; display: block; }
    * { box-sizing: border-box; font-family: Roboto, Arial, sans-serif; }
    .wrap { position: fixed; right: 16px; bottom: 16px; z-index: 2147483000; color: #0f0f0f;
            display: flex; flex-direction: column-reverse; }
    /* Docked under the Play all / Shuffle row on the playlist header */
    .wrap.docked { position: static; margin-top: 12px; width: 100%; flex-direction: column; }
    .dark .panel, .dark .modal { background: #212121; color: #f1f1f1; border-color: #3f3f3f; }
    .fab { border: 0; border-radius: 24px; padding: 13px 22px; font-size: 16px; font-weight: 600; letter-spacing: .01em;
           cursor: pointer; background: #9e3b2c; color: #fff; box-shadow: 0 2px 8px rgba(0,0,0,.35);
           display: flex; align-items: center; justify-content: center; gap: 10px; }
    .fab:hover { background: #853023; }
    .fab:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }
    .fab svg { width: 22px; height: 22px; fill: currentColor; flex: none; }
    .fab .caret { margin: -5px -10px -5px auto; width: 32px; height: 32px; padding: 2px; border-radius: 50%;
                  background: rgba(255,255,255,.22); transition: transform .15s; }
    .fab:hover .caret { background: rgba(255,255,255,.34); }
    .fab[aria-expanded=true] .caret { transform: rotate(180deg); }
    .docked .fab { width: 100%; min-height: 48px; box-shadow: none; }
    .panel { width: 290px; margin-bottom: 8px; padding: 14px; border-radius: 12px; border: 1px solid #ddd;
             background: #fff; box-shadow: 0 4px 18px rgba(0,0,0,.3); font-size: 13px; }
    .panel[hidden] { display: none; }
    .docked .panel { width: 100%; margin: 8px 0 0; box-shadow: 0 2px 10px rgba(0,0,0,.25); }
    h3 { margin: 0 0 6px; font-size: 12px; text-transform: uppercase; letter-spacing: .05em; opacity: .7; }
    .sec + .sec { margin-top: 14px; }
    .row { display: flex; gap: 6px; margin-bottom: 6px; align-items: center; }
    .row button { flex: 1; }
    .row input, .row .unit { flex: none; }
    :lang(ko) { word-break: keep-all; }
    button.act { border: 1px solid #aaa; background: transparent; color: inherit; border-radius: 8px; padding: 7px 8px;
                 font-size: 13px; cursor: pointer; }
    button.act:hover:not(:disabled) { background: rgba(128,128,128,.18); }
    button.act:disabled { opacity: .45; cursor: default; }
    button.danger { border-color: #c5221f; color: #c5221f; }
    .dark button.danger { color: #ff8a80; border-color: #ff8a80; }
    input[type=number] { width: 58px; padding: 4px; border-radius: 6px; border: 1px solid #aaa; background: transparent; color: inherit; }
    .status { margin-top: 12px; min-height: 16px; font-size: 12px; opacity: .85; }
    .status.err { color: #c5221f; opacity: 1; } .dark .status.err { color: #ff8a80; }
    .note { font-size: 11px; opacity: .65; margin-top: 8px; line-height: 1.35; }
    .scrim { position: fixed; inset: 0; background: rgba(0,0,0,.55); display: flex; align-items: center; justify-content: center; z-index: 2147483001; }
    .modal { width: 440px; max-width: 92vw; max-height: 80vh; overflow: auto; background: #fff; border-radius: 12px; border: 1px solid #ddd; padding: 18px; font-size: 14px; }
    .modal h2 { margin: 0 0 8px; font-size: 18px; }
    .modal ul { margin: 8px 0; padding-left: 18px; font-size: 13px; }
    .modal .btns { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
  `;

  function el(tag, props, ...kids) {
    const n = document.createElement(tag);
    Object.assign(n, props || {});
    kids.forEach((k) => n.append(k));
    return n;
  }

  function icon(d, cls) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    if (cls) svg.setAttribute('class', cls);
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
    return svg;
  }

  function openPanel(open) {
    if (!ui) return;
    ui.panel.hidden = !open;
    ui.fab.setAttribute('aria-expanded', String(open));
  }

  function mount() {
    if (host) return;
    // Follow YouTube's own display language (changing it reloads the page).
    locale = I.detect([cfg('HL'), document.documentElement.lang], navigator.language);
    t = I.translator(locale.lang);

    host = el('div');
    const root = host.attachShadow({ mode: 'open' });
    root.append(el('style', { textContent: CSS }));

    const wrap = el('div', { className: 'wrap', lang: locale.dateLocale });
    const panel = el('div', { className: 'panel', hidden: true });
    const fab = el('button', { className: 'fab', type: 'button' });
    fab.setAttribute('aria-expanded', 'false');
    fab.append(icon('M3 18h6v-2H3v2zM3 6v2h18V6H3zm0 7h12v-2H3v2z'), el('span', { textContent: t('organize') }), icon('M7 10l5 5 5-5z', 'caret'));
    fab.addEventListener('click', () => openPanel(panel.hidden));

    const btn = (label, fn, cls) => {
      const b = el('button', { className: 'act ' + (cls || ''), textContent: label });
      b.addEventListener('click', () => run(fn));
      return b;
    };

    const days = el('input', { type: 'number', value: 30, min: 1, max: 3650 });
    const pct = el('input', { type: 'number', value: 80, min: 1, max: 100 });

    const heading = (key) => el('h3', { textContent: t(key) });
    const unit = (key) => el('span', { className: 'unit', textContent: t(key) });
    panel.append(
      el('div', { className: 'sec' }, heading('sortDuration'),
        el('div', { className: 'row' }, btn(t('shortest'), () => doSort('duration', 'asc')), btn(t('longest'), () => doSort('duration', 'desc')))),
      el('div', { className: 'sec' }, heading('sortChannel'),
        el('div', { className: 'row' }, btn(t('az'), () => doSort('channel', 'asc')), btn(t('za'), () => doSort('channel', 'desc')))),
      el('div', { className: 'sec' }, heading('cleanUp'),
        el('div', { className: 'row' }, btn(t('removeOld'), () => doRemove('old'), 'danger'), days, unit('daysAgo')),
        el('div', { className: 'row' }, btn(t('removeWatched'), () => doRemove('watched'), 'danger'), pct, unit('percent'))),
    );
    const status = el('div', { className: 'status' });
    panel.append(status, el('div', { className: 'note', textContent: t('note') }));

    wrap.append(panel, fab);
    root.append(wrap);
    document.head.append(el('style', { id: 'plo-row-style', textContent: ROW_CSS }));
    mountedAt = Date.now();
    ui = { root, wrap, panel, fab, status, days, pct, buttons: () => root.querySelectorAll('button.act') };
    place();
    decorate();
    placeTimer = setInterval(() => { place(); decorate(); }, 1000);
    syncTheme();
    new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['dark'] });
  }

  function unmount() {
    clearInterval(placeTimer);
    if (!host) return;
    document.querySelectorAll('.plo-trash, #plo-row-style').forEach((n) => n.remove());
    host.remove(); host = null; ui = null;
    lockupList = null;
  }

  // Dock under the Play all / Shuffle row. YouTube has two header layouts: Watch Later and some
  // playlists use ytd-playlist-header-renderer (.play-menu); others use yt-page-header-view-model
  // with a flexible-actions row whose first button links to /watch. The header is re-rendered by
  // YouTube, so this re-runs every second. If neither is found after 6 s, float at the bottom right.
  const isVisible = (e) => e.offsetParent !== null;
  function anchorEl() {
    const legacy = Array.from(document.querySelectorAll('ytd-playlist-header-renderer .play-menu')).find(isVisible);
    if (legacy) return legacy;
    return Array.from(document.querySelectorAll('yt-page-header-view-model yt-flexible-actions-view-model'))
      .find((e) => isVisible(e) && e.querySelector('a[href*="/watch"]'));
  }
  function place() {
    if (!host || !ui) return;
    const a = anchorEl();
    if (a) {
      if (a.nextElementSibling !== host) a.after(host);
      ui.wrap.classList.add('docked');
    } else if (Date.now() - mountedAt > 6000) {
      if (host.parentNode !== document.documentElement) document.documentElement.append(host);
      ui.wrap.classList.remove('docked');
    }
  }
  function syncTheme() { if (ui) ui.wrap.classList.toggle('dark', document.documentElement.hasAttribute('dark')); }
  function setStatus(msg, isErr) { if (ui) { ui.status.textContent = msg; ui.status.classList.toggle('err', !!isErr); } }
  function setButtons(on) {
    if (!ui) return;
    ui.buttons().forEach((b) => { b.disabled = !on; });
    decorate();
  }

  function confirmDialog(picked, intro, unchecked, total) {
    return new Promise((resolve) => {
      const list = el('ul');
      const when = (p) => p.publishedMs != null
        ? t('published', { date: new Date(p.publishedMs).toLocaleDateString(locale.dateLocale, { year: 'numeric', month: 'short', day: 'numeric' }) })
        : p.published;
      picked.slice(0, LISTED).forEach((p) => list.append(el('li', { textContent: p.title + (p.channel ? ' — ' + p.channel : '') + (when(p) ? ' (' + when(p) + ')' : '') })));
      if (picked.length > LISTED) list.append(el('li', { textContent: t('andMore', { count: picked.length - LISTED }) }));
      const done = (v) => { dialog = null; w.remove(); resolve(v); };
      const cancel = el('button', { className: 'act', textContent: t('cancel') });
      const go = el('button', { className: 'act danger', textContent: t('removeButton', { count: picked.length }) });
      cancel.addEventListener('click', () => done(false));
      go.addEventListener('click', () => done(true));
      const modal = el('div', { className: 'modal' },
        el('h2', { textContent: t('confirmTitle', { selected: picked.length, count: total }) }),
        ...(unchecked ? [el('div', { textContent: unchecked })] : []),
        el('div', { textContent: intro }), list,
        el('div', { textContent: t('noUndo') }),
        el('div', { className: 'btns' }, cancel, go));
      const scrim = el('div', { className: 'scrim' }, modal);
      scrim.addEventListener('click', (e) => { if (e.target === scrim) done(false); });
      const dark = document.documentElement.hasAttribute('dark');
      const w = el('div', { className: dark ? 'dark' : '', lang: locale.dateLocale }, scrim);
      ui.root.append(w);
      dialog = { listId: listId(), close: () => done(false) };
    });
  }

  /* ---------- lifecycle: YouTube is a single-page app ---------- */

  function refresh() {
    // Cancel a dialog left open for another page, so its operation ends and the panel works again.
    if (dialog && !stillOn(dialog.listId)) dialog.close();
    onPlaylistPage() ? mount() : unmount();
  }
  document.addEventListener('yt-navigate-finish', refresh);
  window.addEventListener('popstate', refresh);
  removeOldRecords();
  refresh();
})();
