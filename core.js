// Data, TMDB, tracking rules and imports. Mirrors the rules of the iPhone app.

// ---------- Dates ----------
const p2 = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const today = () => ymd(new Date());
/** A calendar day as a local Date. */
export const dayDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
/** Calendar day from "YYYY-MM-DD" or a full timestamp. */
const toDay = s => !s ? null : s.length === 10 ? s : isNaN(new Date(s)) ? null : ymd(new Date(s));
/** Timestamp without milliseconds: the iPhone app's backup reader needs it that way. */
const stamp = d => { const x = new Date(d); return isNaN(x) ? null : x.toISOString().replace(/\.\d+Z$/, 'Z'); };
const dayStamp = s => s ? stamp(dayDate(s)) : undefined;
const now = () => new Date().toISOString();
const later = (a, b) => !a ? b : !b ? a : new Date(a) > new Date(b) ? a : b;

// ---------- Settings ----------
const LS = globalThis.localStorage;
export const setting = {
  get: (k, d) => LS?.getItem('gp7.' + k) ?? d,
  set: (k, v) => v === null || v === '' ? LS.removeItem('gp7.' + k) : LS.setItem('gp7.' + k, v),
};
export const ratingScale = () => +setting.get('scale', 10);
export const ratingStep = () => +setting.get('step', 0.5);

// ---------- Formatting ----------
export const num = (v, max = 2) => v.toLocaleString(undefined, { maximumFractionDigits: max });
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const fmt = {
  runtime(m) { if (!(m > 0)) return ''; const h = Math.floor(m / 60), r = m % 60; return !h ? `${r}m` : r ? `${h}h ${r}m` : `${h}h`; },
  duration(m) { const d = Math.floor(m / 1440); return d ? `${d}d ${Math.floor(m % 1440 / 60)}h` : fmt.runtime(m) || '0m'; },
  long(m) {
    const d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), r = m % 60;
    if (d) return plural(d, 'day') + (h ? ', ' + plural(h, 'hour') : '');
    if (h) return plural(h, 'hour') + (r ? ', ' + plural(r, 'minute') : '');
    return plural(r, 'minute');
  },
  date(s) { return s ? (s.length === 10 ? dayDate(s) : new Date(s)).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'TBA'; },
  countdown(s) {
    const n = Math.round((dayDate(s) - dayDate(today())) / 864e5);
    return n < 0 ? 'aired' : n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 14 ? `in ${n} days` : n < 60 ? `in ${Math.floor(n / 7)} weeks` : `in ${Math.floor(n / 30)} months`;
  },
  rating(v, scale = ratingScale()) { return v == null ? '–' : num(scale === 5 ? v / 2 : v); },
};

// ---------- Storage (IndexedDB) ----------
export const lib = new Map();
let db = null;
const done = tx => new Promise((ok, no) => { tx.oncomplete = ok; tx.onabort = tx.onerror = () => no(tx.error); });
export async function openLibrary() {
  db = await new Promise((ok, no) => {
    const r = indexedDB.open('gp7', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('items', { keyPath: 'key' });
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  const rows = await new Promise((ok, no) => {
    const r = db.transaction('items').objectStore('items').getAll();
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  for (const i of rows) lib.set(i.key, i);
}
export async function save(...items) {
  if (!db) return;
  const tx = db.transaction('items', 'readwrite');
  for (const i of items) if (lib.has(i.key)) tx.objectStore('items').put(i);
  await done(tx);
}
export async function remove(item) {
  lib.delete(item.key);
  if (!db) return;
  const tx = db.transaction('items', 'readwrite'); tx.objectStore('items').delete(item.key); await done(tx);
}
export const items = () => [...lib.values()];
export const keyOf = (kind, id) => `${kind}:${id}`;
export function newItem(kind, tmdbID, name) {
  return {
    key: keyOf(kind, tmdbID), tmdbID, kind, name, originalName: '', overview: '', tagline: '', posterPath: null, backdropPath: null,
    releaseDate: null, genres: [], runtime: 0, status: 'planned', rating: null, notes: '', tags: [], isFavorite: false, addedAt: now(),
    lastActivityAt: now(), completedAt: null, remoteStatus: '', network: '', rewatchPass: 1, lastRefreshed: null, episodes: [], history: [],
  };
}
const newEpisode = (season, number, name = '') => ({ season, number, name, overview: '', airDate: null, runtime: 0, stillPath: null, watchCount: 0, passWatched: 0, lastWatchedAt: null });

// ---------- Status ----------
export const STATUSES = { movie: ['planned', 'completed', 'dropped'], tv: ['watching', 'planned', 'paused', 'completed', 'dropped'] };
export const statusLabel = (s, kind) => ({ planned: 'Watchlist', watching: 'Watching', paused: 'On Hold', completed: kind === 'movie' ? 'Watched' : 'Completed', dropped: 'Dropped' })[s];

// ---------- Episodes ----------
export const epOrder = (a, b) => a.season - b.season || a.number - b.number;
export const hasAired = e => !!e.airDate && e.airDate <= today();
export const isWatched = (e, item) => e.passWatched >= item.rewatchPass;
export const regular = i => i.episodes.filter(e => e.season > 0).sort(epOrder);
export const aired = i => regular(i).filter(hasAired);
export const watchedAired = i => aired(i).filter(e => isWatched(e, i)).length;
/** First aired episode after the furthest one watched. */
export function nextEpisode(i) {
  const eps = regular(i); let start = 0;
  eps.forEach((e, n) => { if (isWatched(e, i)) start = n + 1; });
  return eps.slice(start).find(hasAired) || null;
}
export const nextUpcoming = i => regular(i).find(e => e.airDate && !hasAired(e)) || null;
export const allAiredWatched = i => { const a = aired(i); return a.length > 0 && a.every(e => isWatched(e, i)); };
export const isEnded = i => ['Ended', 'Canceled', 'Cancelled'].includes(i.remoteStatus);
export const seasonsOf = i => [...new Set(i.episodes.map(e => e.season))].sort((a, b) => (a || 1e9) - (b || 1e9));
export const inSeason = (i, s) => i.episodes.filter(e => e.season === s).sort(epOrder);
export const isEpEvent = e => e.season != null;

// ---------- Tracking rules ----------
const event = (date, minutes, extra = {}) => ({ date, minutes, season: null, episode: null, inTheaters: false, ...extra });
export function logWatch(i, date = now(), inTheaters = false) {
  i.history.push(event(date, i.runtime, { inTheaters }));
  i.status = 'completed'; i.completedAt = later(i.completedAt, date); i.lastActivityAt = now();
}
function watchOne(i, e, date) {
  e.watchCount++; e.passWatched = i.rewatchPass;
  if (date) { e.lastWatchedAt = date; i.history.push(event(date, e.runtime || i.runtime, { season: e.season, episode: e.number })); }
}
/** dating: 'now', 'airDate' or 'none' (don't add to history). */
export function markWatched(i, eps, dating = 'now') {
  const todo = eps.filter(e => !isWatched(e, i)).sort(epOrder);
  if (!todo.length) return;
  for (const e of todo) watchOne(i, e, dating === 'none' ? null : dating === 'airDate' && e.airDate ? dayDate(e.airDate).toISOString() : now());
  i.lastActivityAt = now();
  if (['planned', 'paused', 'dropped'].includes(i.status)) i.status = 'watching';
  if (isEnded(i) && allAiredWatched(i)) { i.status = 'completed'; i.completedAt = now(); }
}
export function watchAgain(i, e) {
  e.watchCount++; e.lastWatchedAt = now();
  i.history.push(event(e.lastWatchedAt, e.runtime || i.runtime, { season: e.season, episode: e.number }));
  i.lastActivityAt = now();
}
export function unwatch(i, e) {
  e.watchCount = Math.max(0, e.watchCount - 1);
  e.passWatched = e.watchCount === 0 ? 0 : Math.max(0, i.rewatchPass - 1);
  const mine = i.history.filter(h => h.season === e.season && h.episode === e.number).sort((a, b) => new Date(b.date) - new Date(a.date));
  if (mine[0]) i.history.splice(i.history.indexOf(mine[0]), 1);
  e.lastWatchedAt = mine[1]?.date ?? null;
  if (i.status === 'completed') { i.status = 'watching'; i.completedAt = null; }
}
export function setStatus(i, s) {
  if (s === 'completed') {
    if (i.kind === 'movie' && !i.history.length) logWatch(i);
    else { i.status = s; i.completedAt ??= now(); }
  } else { i.status = s; i.completedAt = null; }
  i.lastActivityAt = now();
}
export function startRewatch(i) { i.rewatchPass++; i.status = 'watching'; i.completedAt = null; i.lastActivityAt = now(); }
export function deleteEvent(i, ev) {
  if (isEpEvent(ev)) {
    const e = i.episodes.find(x => x.season === ev.season && x.number === ev.episode);
    if (e) { e.watchCount = Math.max(0, e.watchCount - 1); if (!e.watchCount) e.passWatched = 0; }
  } else if (i.history.length <= 1) { i.status = 'planned'; i.completedAt = null; }
  i.history.splice(i.history.indexOf(ev), 1);
}

// ---------- TMDB ----------
export const token = () => setting.get('token', '');
export const region = () => (setting.get('region', '') || (() => { try { return new Intl.Locale(navigator.language).maximize().region; } catch { return 'US'; } })()).toUpperCase();
export const img = (path, size) => path ? `https://image.tmdb.org/t/p/${size}${path}` : null;

export async function tmdb(path, query = {}, tk = token()) {
  if (!tk) throw new Error('Add your TMDB token in Settings to load movies and shows.');
  const u = new URL('https://api.themoviedb.org/3/' + path);
  u.search = new URLSearchParams({ language: setting.get('language', '') || navigator.language || 'en-US', ...query });
  const v3 = tk.length <= 40 && !tk.includes('.');
  if (v3) u.searchParams.set('api_key', tk);
  let r;
  try { r = await fetch(u, { headers: v3 ? {} : { Authorization: 'Bearer ' + tk }, signal: AbortSignal.timeout(20000) }); }
  catch { throw new Error("Couldn't reach TMDB. Check your connection."); }
  if (r.status === 401) throw new Error('TMDB rejected the token. Check it in Settings.');
  if (!r.ok) throw new Error(`TMDB returned an error (${r.status}).`);
  return r.json();
}
const media = (m, kind) => {
  kind = m.media_type || kind;
  return kind !== 'movie' && kind !== 'tv' ? null : { kind, id: m.id, key: keyOf(kind, m.id), name: m.title || m.name || 'Untitled', overview: m.overview || '', poster: m.poster_path, date: m.release_date || m.first_air_date || '' };
};
const medias = (l, kind) => (l || []).map(m => media(m, kind)).filter(Boolean);
export const search = async q => medias((await tmdb('search/multi', { query: q, include_adult: 'false' })).results);
export const list = async (path, kind) => medias((await tmdb(path, { region: region() })).results, kind);
export async function findDirectors(q) {
  const all = (await tmdb('search/person', { query: q, include_adult: 'false' })).results;
  const dirs = all.filter(p => p.known_for_department === 'Directing');
  return (dirs.length ? dirs : all).slice(0, 6);
}
export async function filmsBy(id) {
  const seen = new Set();
  return medias((await tmdb(`person/${id}/movie_credits`)).crew.filter(c => c.job === 'Director' && !seen.has(c.id) && seen.add(c.id)), 'movie')
    .sort((a, b) => (b.date || '9999').localeCompare(a.date || '9999') || a.name.localeCompare(b.name));
}
export async function details(kind, id) {
  const d = await tmdb(`${kind}/${id}`, { append_to_response: 'credits,recommendations' });
  const rt = d.episode_run_time || [];
  return {
    kind, id, name: d.title || d.name, originalName: d.original_title || d.original_name || '', overview: d.overview || '', tagline: d.tagline || '',
    posterPath: d.poster_path, backdropPath: d.backdrop_path, releaseDate: d.release_date || d.first_air_date || null,
    runtime: kind === 'movie' ? d.runtime || 0 : rt.length ? Math.round(rt.reduce((a, b) => a + b) / rt.length) : 0,
    genres: (d.genres || []).map(g => g.name), remoteStatus: d.status || '', network: d.networks?.[0]?.name || '', vote: d.vote_average,
    cast: (d.credits?.cast || []).slice(0, 20), recs: medias(d.recommendations?.results, kind).slice(0, 15),
    seasons: (d.seasons || []).map(s => s.season_number), episodeCount: d.number_of_episodes,
  };
}
export const providers = async (kind, id) => (await tmdb(`${kind}/${id}/watch/providers`)).results?.[region()];

const median = eps => { const r = eps.filter(e => e.season > 0 && e.runtime > 0).map(e => e.runtime).sort((a, b) => a - b); return r.length ? r[Math.floor(r.length / 2)] : 0; };
function applyDetails(i, d) {
  for (const k of ['name', 'originalName', 'overview', 'tagline', 'posterPath', 'backdropPath', 'releaseDate', 'genres', 'remoteStatus', 'network']) i[k] = d[k];
  if (d.runtime > 0) i.runtime = d.runtime;
}
async function loadEpisodes(i, seasons) {
  const all = (await Promise.all(seasons.map(s => tmdb(`tv/${i.tmdbID}/season/${s}`).then(r => r.episodes || [], () => [])))).flat();
  const have = new Map(i.episodes.map(e => [e.season + '-' + e.number, e]));
  for (const r of all) {
    const k = r.season_number + '-' + r.episode_number;
    let e = have.get(k);
    if (!e) { e = newEpisode(r.season_number, r.episode_number); i.episodes.push(e); have.set(k, e); }
    e.name = r.name ?? e.name; e.overview = r.overview ?? e.overview; e.airDate = r.air_date || e.airDate; e.runtime = r.runtime ?? e.runtime; e.stillPath = r.still_path ?? e.stillPath;
  }
  i.runtime = median(i.episodes) || i.runtime;
}
const adding = new Map();
/** Adds a title to the library, or returns the one already there. */
export function fetchIntoLibrary(kind, id, d) {
  const key = keyOf(kind, id);
  if (lib.has(key)) return Promise.resolve(lib.get(key));
  if (!adding.has(key)) adding.set(key, (async () => {
    d ||= await details(kind, id);
    const i = newItem(kind, id, d.name);
    applyDetails(i, d);
    if (kind === 'tv') await loadEpisodes(i, d.seasons);
    i.lastRefreshed = now();
    lib.set(key, i);
    return i;
  })().finally(() => adding.delete(key)));
  return adding.get(key);
}
export async function refresh(i, d) {
  d ||= await details(i.kind, i.tmdbID);
  const before = aired(i).length, caughtUp = before > 0 && watchedAired(i) === before;
  applyDetails(i, d);
  if (i.kind === 'tv') {
    await loadEpisodes(i, d.seasons);
    if (i.status === 'completed' && caughtUp && aired(i).length > before) { i.status = 'watching'; i.completedAt = null; }
  }
  i.lastRefreshed = now();
  await save(i);
}
let refreshing = false;
export async function refreshStale() {
  if (!token() || refreshing || !navigator.onLine) return 0;
  refreshing = true;
  const age = i => Date.now() - new Date(i.lastRefreshed || 0);
  const stale = items().filter(i => i.status !== 'dropped' && (i.kind === 'tv'
    ? age(i) > (isEnded(i) ? 7 : 1) * 864e5 : (!i.releaseDate || i.releaseDate > today()) && age(i) > 864e5)).slice(0, 25);
  let n = 0;
  for (const i of stale) { if (!lib.has(i.key)) continue; try { await refresh(i); n++; } catch { if (!navigator.onLine) break; } }
  refreshing = false;
  return n;
}

// ---------- Files ----------
async function unzipJSON(buf) {
  const v = new DataView(buf), bytes = new Uint8Array(buf), bad = () => new Error('The ZIP file is damaged or not supported. Unzip it in the Files app and pick the file inside.');
  let end = -1;
  for (let n = buf.byteLength - 22; n >= Math.max(0, buf.byteLength - 65557); n--) if (v.getUint32(n, true) === 0x06054b50) { end = n; break; }
  if (end < 0) throw bad();
  let p = v.getUint32(end + 16, true);
  const entries = [];
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw bad();
    const nl = v.getUint16(p + 28, true);
    entries.push({ method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true), name: new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nl)) });
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  const ok = e => e.name.endsWith('.json') && !e.name.split('/').pop().startsWith('._');
  const e = entries.find(x => ok(x) && x.name.endsWith('omniphile-library.json')) || entries.find(ok);
  if (!e) throw new Error("That ZIP doesn't contain an Omniphile library export.");
  const start = e.at + 30 + v.getUint16(e.at + 26, true) + v.getUint16(e.at + 28, true), data = bytes.subarray(start, start + e.size);
  if (e.method === 0) return new TextDecoder().decode(data);
  if (e.method !== 8) throw bad();
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
}
/** Imports an Omniphile export (.zip or .json) or a GP7 - Movies backup. Returns a message. */
export async function importFile(file) {
  const buf = await file.arrayBuffer();
  const zip = buf.byteLength > 4 && new DataView(buf).getUint32(0, true) === 0x04034b50;
  const text = zip ? await unzipJSON(buf) : new TextDecoder().decode(buf);
  let root;
  try { root = JSON.parse(text); } catch { throw new Error("That file isn't an Omniphile export or a GP7 - Movies backup."); }
  let msg;
  if (Array.isArray(root?.tables) && root.tables.some(t => t.name === 'movies' || t.name === 'shows')) msg = importOmniphile(root.tables);
  else if (Array.isArray(root?.items) && root.app === 'Marquee') msg = restore(root);
  else throw new Error("That file isn't an Omniphile export or a GP7 - Movies backup.");
  await save(...items());
  return msg;
}
// The same watch matches to within a second, because exports round their timestamps.
function historyIndex(i) {
  const seen = new Map(), slot = (s, e) => `${s ?? -1}-${e ?? -1}`;
  const put = (d, s, e) => { const k = slot(s, e); seen.has(k) ? seen.get(k).push(+new Date(d)) : seen.set(k, [+new Date(d)]); };
  i.history.forEach(h => put(h.date, h.season, h.episode));
  return (d, s, e) => { if ((seen.get(slot(s, e)) || []).some(t => Math.abs(t - new Date(d)) < 1000)) return false; put(d, s, e); return true; };
}

export function backup() {
  const clean = { version: 1, app: 'Marquee', exportedAt: stamp(now()), items: items().map(({ lastRefreshed, ...i }) => ({
    ...i, releaseDate: dayStamp(i.releaseDate), addedAt: stamp(i.addedAt), lastActivityAt: stamp(i.lastActivityAt), completedAt: i.completedAt ? stamp(i.completedAt) : undefined,
    episodes: [...i.episodes].sort(epOrder).map(e => ({ ...e, airDate: dayStamp(e.airDate), lastWatchedAt: e.lastWatchedAt ? stamp(e.lastWatchedAt) : undefined })),
    history: [...i.history].sort((a, b) => new Date(a.date) - new Date(b.date)).map(h => ({ ...h, date: stamp(h.date) })),
  })) };
  return JSON.stringify(clean, (k, v) => v === null ? undefined : v);
}
function restore(b) {
  for (const x of b.items) {
    if (!['movie', 'tv'].includes(x.kind) || !Number.isInteger(x.tmdbID)) continue;
    const key = keyOf(x.kind, x.tmdbID), had = lib.get(key), i = had || newItem(x.kind, x.tmdbID, x.name);
    for (const k of ['name', 'originalName', 'overview', 'tagline', 'posterPath', 'backdropPath', 'genres', 'runtime', 'remoteStatus', 'network', 'rating']) i[k] = x[k] ?? i[k];
    if (x.status in { planned: 1, watching: 1, paused: 1, completed: 1, dropped: 1 }) i.status = x.status;
    i.releaseDate = toDay(x.releaseDate) ?? i.releaseDate;
    i.notes = x.notes || i.notes;
    i.tags = [...new Set([...i.tags, ...(x.tags || [])])].sort();
    i.isFavorite ||= !!x.isFavorite;
    if (!had) i.addedAt = x.addedAt || i.addedAt;
    i.lastActivityAt = had ? later(i.lastActivityAt, x.lastActivityAt) : x.lastActivityAt || i.lastActivityAt;
    i.completedAt = x.completedAt ?? i.completedAt;
    i.rewatchPass = Math.max(i.rewatchPass, x.rewatchPass || 1);
    const eps = new Map(i.episodes.map(e => [e.season + '-' + e.number, e]));
    for (const y of x.episodes || []) {
      let e = eps.get(y.season + '-' + y.number);
      if (!e) { e = newEpisode(y.season, y.number); i.episodes.push(e); eps.set(y.season + '-' + y.number, e); }
      for (const k of ['name', 'overview', 'runtime', 'stillPath', 'lastWatchedAt']) e[k] = y[k] ?? e[k];
      e.airDate = toDay(y.airDate) ?? e.airDate;
      e.watchCount = Math.max(e.watchCount, y.watchCount || 0); e.passWatched = Math.max(e.passWatched, y.passWatched || 0);
    }
    const isNew = historyIndex(i);
    for (const h of x.history || []) if (isNew(h.date, h.season, h.episode)) i.history.push(event(h.date, h.minutes || 0, { season: h.season ?? null, episode: h.episode ?? null, inTheaters: !!h.inTheaters }));
    lib.set(key, i);
  }
  return `Imported ${plural(b.items.length, 'title')}.`;
}

function importOmniphile(list) {
  const tables = Object.fromEntries(list.map(t => [t.name, t.rows || []])), rows = n => tables[n] || [];
  const text = v => typeof v === 'string' && v.trim() ? v.trim() : null;
  const instant = s => { s = text(s); if (!s) return null; const d = new Date(/^\d{4}-\d\d-\d\d \d/.test(s) ? s.replace(' ', 'T') + 'Z' : s.length === 10 ? dayDate(s) : s); return isNaN(d) ? null : d.toISOString(); };
  const day = s => text(s) && s.length >= 10 ? s.slice(0, 10) : null;
  const group = (n, k) => { const m = new Map(); for (const r of rows(n)) m.has(r[k]) ? m.get(r[k]).push(r) : m.set(r[k], [r]); return m; };
  const names = n => new Map(rows(n).map(r => [r.id, r.name]));
  const links = (n, owner, target, nm) => { const m = new Map(); for (const r of rows(n)) { const x = nm.get(r[target]); if (!x) continue; const l = m.get(r[owner]) || []; if (!l.includes(x)) l.push(x); m.set(r[owner], l); } return m; };
  const genres = names('genres'), movieGenres = links('movies_genres', 'movie_id', 'genre_id', genres), showGenres = links('shows_genres', 'show_id', 'genre_id', genres), nets = links('shows_networks', 'show_id', 'network_id', names('networks'));
  const sum = { movies: 0, shows: 0, added: 0, watches: 0, skipped: 0 };
  const addNote = (i, t) => { if (!i.notes.includes(t)) i.notes = i.notes ? i.notes + '\n\n' + t : t; };
  const addTag = (i, t) => { if (!i.tags.includes(t)) i.tags = [...i.tags, t].sort(); };
  const get = (kind, id, name) => { const key = keyOf(kind, id); let i = lib.get(key); if (i) return [i, false]; i = newItem(kind, id, name); lib.set(key, i); sum.added++; return [i, true]; };
  const STATUS = { watched: 'completed', completed: 'completed', watching: 'watching', gaveUp: 'dropped', dropped: 'dropped', paused: 'paused', onHold: 'paused' };
  const fill = (i, r, name, orig, date, gs) => {
    i.name = text(r[name]) ?? i.name; i.originalName = text(r[orig]) ?? i.originalName; i.overview = text(r.overview) ?? i.overview; i.tagline = text(r.tagline) ?? i.tagline;
    i.posterPath = text(r.poster_path) ?? i.posterPath; i.backdropPath = text(r.backdrop_path) ?? i.backdropPath; i.releaseDate = day(r[date]) ?? i.releaseDate;
    if (gs?.length) i.genres = gs;
    i.remoteStatus = text(r.status) ?? i.remoteStatus; i.status = STATUS[r.library_status] || 'planned';
    if (r.user_rating > 0) i.rating = Math.min(10, r.user_rating);
    if (r.is_favorite) i.isFavorite = true;
    if (text(r.user_review)) addNote(i, text(r.user_review));
    if (r.shaped_me_slot != null) addTag(i, 'Shaped Me');
  };
  const finish = (i, r, isNew, latest) => {
    const added = instant(r.added_date), act = later(latest, added);
    if (added) i.addedAt = isNew || new Date(added) < new Date(i.addedAt) ? added : i.addedAt;
    if (act) i.lastActivityAt = isNew ? act : later(i.lastActivityAt, act);
    const fin = latest || instant(r.updated_at) || added;
    if (i.status === 'completed' && fin) i.completedAt = later(i.completedAt, fin);
  };
  const mw = group('movie_completions', 'movie_id');
  for (const r of rows('movies')) {
    if (!(r.tmdb_id > 0)) { sum.skipped++; continue; }
    const [i, isNew] = get('movie', r.tmdb_id, text(r.title) || 'Untitled');
    fill(i, r, 'title', 'original_title', 'release_date', movieGenres.get(r.id));
    if (r.runtime > 0) i.runtime = r.runtime;
    if (r.library_status === 'upNext') addTag(i, 'Up Next');
    const fresh = historyIndex(i); let latest = null;
    for (const c of mw.get(r.id) || []) {
      const d = instant(c.completion_date); if (!d) continue;
      latest = later(latest, d);
      if (fresh(d, null, null)) { i.history.push(event(d, i.runtime, { inTheaters: !!c.watched_in_theaters })); sum.watches++; }
    }
    finish(i, r, isNew, latest); sum.movies++;
  }
  const eb = group('episodes', 'show_id'), sb = group('seasons', 'show_id'), wb = group('episode_completions', 'episode_id');
  for (const r of rows('shows')) {
    if (!(r.tmdb_id > 0)) { sum.skipped++; continue; }
    const [i, isNew] = get('tv', r.tmdb_id, text(r.name) || 'Untitled');
    fill(i, r, 'name', 'original_name', 'first_air_date', showGenres.get(r.id));
    i.network = nets.get(r.id)?.[0] || i.network;
    const have = new Map(i.episodes.map(e => [e.season + '-' + e.number, e]));
    const ers = (eb.get(r.id) || []).filter(e => e.season_number != null && e.episode_number != null).sort((a, b) => a.season_number - b.season_number || a.episode_number - b.episode_number);
    const epOf = x => have.get(x.season_number + '-' + x.episode_number);
    for (const x of ers) {
      let e = epOf(x);
      if (!e) { e = newEpisode(x.season_number, x.episode_number); i.episodes.push(e); have.set(e.season + '-' + e.number, e); }
      e.name = text(x.name) ?? e.name; e.overview = text(x.overview) ?? e.overview; e.airDate = day(x.air_date) ?? e.airDate; if (x.runtime > 0) e.runtime = x.runtime; e.stillPath = text(x.still_path) ?? e.stillPath;
    }
    i.runtime = median(i.episodes) || i.runtime;
    const fresh = historyIndex(i), er = []; let latest = null;
    for (const x of ers) {
      const e = epOf(x), ws = (wb.get(x.id) || []).map(w => instant(w.completion_date)).filter(Boolean).sort();
      if (x.is_watched || ws.length) { e.watchCount = Math.max(e.watchCount, ws.length, 1); e.passWatched = Math.max(e.passWatched, 1); if (ws.length) e.lastWatchedAt = later(e.lastWatchedAt, ws.at(-1)); }
      for (const d of ws) { latest = later(latest, d); if (fresh(d, e.season, e.number)) { i.history.push(event(d, e.runtime || i.runtime, { season: e.season, episode: e.number })); sum.watches++; } }
      if (x.user_rating > 0) er.push(`S${e.season}E${e.number} ${fmt.rating(Math.min(10, x.user_rating))}`);
    }
    const sr = [];
    for (const s of (sb.get(r.id) || []).sort((a, b) => a.season_number - b.season_number)) {
      if (s.user_rating > 0) sr.push(`Season ${s.season_number} ${fmt.rating(Math.min(10, s.user_rating))}`);
      if (text(s.user_review)) addNote(i, `Season ${s.season_number}: ${text(s.user_review)}`);
    }
    const sc = ratingScale();
    if (sr.length) addNote(i, `Season ratings from Omniphile (out of ${sc}): ${sr.join(' · ')}`);
    if (er.length) addNote(i, `Episode ratings from Omniphile (out of ${sc}): ${er.join(' · ')}`);
    finish(i, r, isNew, latest); sum.shows++;
  }
  const t = `${plural(sum.movies, 'movie')} and ${plural(sum.shows, 'show')}`;
  return (sum.added || sum.watches ? `Imported ${t}, adding ${plural(sum.watches, 'watch', 'watches')} to your history.` : `Your library already has everything in this export (${t}), so nothing was added twice.`)
    + (sum.skipped ? ` ${plural(sum.skipped, 'title')} without a TMDB ID couldn't be imported.` : '');
}
