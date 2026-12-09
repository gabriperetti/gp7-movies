import * as C from './core.js';
const { fmt, setting, lib, plural } = C;
const $ = s => document.querySelector(s), view = $('#view'), dlg = $('#sheet');

// ---------- Safe HTML: everything interpolated is escaped unless it came from h`` ----------
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const out = v => v == null || v === false ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(out).join('') : esc(v);
const h = (st, ...vs) => new Raw(st.reduce((a, s, i) => a + s + (i < vs.length ? out(vs[i]) : ''), ''));
const ICONS = {
  up: '<rect x="4" y="9" width="16" height="12" rx="3"/><path d="M7 5.5h10M9 2.5h6M10.5 12.5v5l4-2.5z"/>', library: '<rect x="3" y="4" width="4.5" height="17" rx="1"/><rect x="7.5" y="4" width="4.5" height="17" rx="1"/><path d="m14 5.5 3.6-1 4 15.2-3.6 1z"/>',
  discover: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5.5 5.5M10.500 7v7M7 10.500h7"/>', stats: '<path d="M3 21h18M5 17v-6M10 17V4M15 17V7M20 17v-5"/>', gear: '<circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="7.500"/><path d="M12 1.500v3M12 19.500v3M1.500 12h3M19.500 12h3M4.600 4.600l2.100 2.100M17.300 17.300l2.100 2.100M4.600 19.400l2.100-2.100M17.300 6.700l2.100-2.100"/>',
  sort: '<circle cx="12" cy="12" r="10"/><path d="M7 9h10M8.500 12.500h7M10 16h4"/>', check: '<path d="m5 13 4.500 4.500L19 7"/>', search: '<circle cx="10.500" cy="10.500" r="7"/><path d="m16 16 5 5"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', back: '<path d="m15 4-8 8 8 8"/>', chev: '<path d="m9 5 7 7-7 7"/>', more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.500"/>',
  heart: '<path d="M12 20.500S3 15 3 8.800A4.800 4.800 0 0 1 12 6.500a4.800 4.800 0 0 1 9 2.300c0 6.200-9 11.700-9 11.700z"/>', film: '<rect x="2.500" y="4" width="19" height="16" rx="2"/><path d="M7 4v16M17 4v16M2.500 12h19M2.500 8H7M2.500 16H7M17 8h4.500M17 16h4.500"/>', tv: '<rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 21.500h8"/>', clock: '<circle cx="12" cy="12" r="9.500"/><path d="M12 6v6H8"/>', cal: '<rect x="3" y="4.500" width="18" height="17" rx="3"/><path d="M3 10h18M8 2v4M16 2v4"/>', plus: '<rect x="3" y="4.500" width="18" height="17" rx="3"/><path d="M8 2v4M16 2v4M12 9v8M8 13h8"/>', ticket: '<path d="M2 6h20v4a2 2 0 0 0 0 4v4H2v-4a2 2 0 0 0 0-4zM15 6v12"/>', grid: '<rect x="3" y="3" width="7.500" height="7.500" rx="1"/><rect x="13.500" y="3" width="7.500" height="7.500" rx="1"/><rect x="3" y="13.500" width="7.500" height="7.500" rx="1"/><rect x="13.500" y="13.500" width="7.500" height="7.500" rx="1"/>', seal: '<circle cx="12" cy="12" r="9.500"/><path d="m8 12.500 3 3 5-6"/>', save: '<path d="M4 6v12l4-4 4 6V4"/>', mark: '<path d="M6 3h12v18l-6-4.500L6 21z"/>', person: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/>',
};
const ic = n => new Raw(`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`);

// ---------- State ----------
let route = [], depth = 0, seq = 0;
const scrolls = {}, details = new Map(), open = new Set();
const ui = { kind: setting.get('kind', 'tv'), status: null, tag: null, fav: false, find: '', year: new Date().getFullYear(), q: '', scope: 'titles', results: [], dirs: [], dir: null, films: [], busy: false, err: '', shelves: [], shelfErr: '', loading: false };
const acts = {};
const hash = (kind, id) => `#/title/${kind}/${id}`;

let toastTimer;
function toast(t) { const el = $('#toast'); el.textContent = t; el.className = 'on'; clearTimeout(toastTimer); toastTimer = setTimeout(() => el.className = '', 3200); }
const keep = (...i) => C.save(...i).catch(() => toast("Couldn't save. Your phone may be out of space."));

// ---------- Pieces ----------
// Pictures fade in the first time; ones already seen appear at once, so going back doesn't flicker.
const seenImages = new Set();
const image = (path, size, cls = '', label = '') => {
  if (!path) return '';
  const src = C.img(path, size), seen = seenImages.has(src);
  return h`<img class="${cls}${seen ? '' : ' fade'}" src="${src}" alt="${label}" ${seen ? h`decoding="sync"` : h`loading="lazy" decoding="async"`} crossorigin="anonymous">`;
};
const poster = (path, name, extra = '', size = 'w342', style = '') => h`<span class="po" style="${style}"><span class="t">${name}</span>${image(path, size)}${extra}</span>`;
const empty = (icon, t, s, more = '') => h`<div class="empty">${ic(icon)}<h2>${t}</h2><p>${s}</p>${more}</div>`;
const chip = (label, on, act, data = '', n = null) => h`<button class="chip ${on ? 'on' : ''}" aria-pressed="${!!on}" data-act="${act}" data-v="${data}">${label}${n === null ? '' : h`<i>${n}</i>`}</button>`;
const spin = h`<div class="spin" role="status" aria-label="Loading"></div>`;
const libBadges = i => h`${i.rating ? h`<span class="badge num">★ ${fmt.rating(i.rating)}</span>` : ''}${i.isFavorite ? h`<span class="badge l">♥</span>` : ''}`;
const shelf = (title, list, key) => h`<section class="sec"><h2>${title}</h2><div class="hs shelf" data-hs="${key || title}">${list}</div></section>`;
const libCard = i => h`<a href="${hash(i.kind, i.tmdbID)}">${poster(i.posterPath, i.name, libBadges(i))}<div class="nm">${i.name}</div></a>`;
/** What a search or shelf already knows about a title, shown while its page loads. */
const hints = new Map(), hint = m => { hints.set(m.key, m); return ''; };
const mediaCard = m => h`${hint(m)}<a href="${hash(m.kind, m.id)}" data-quick="${m.key}">${poster(m.poster, m.name, lib.has(m.key) ? h`<span class="badge ok">✓</span>` : '')}<div class="nm">${m.name}</div><div class="xs dim">${m.date.slice(0, 4)}</div></a>`;
const result = m => h`${hint(m)}<a class="res row" href="${hash(m.kind, m.id)}" data-quick="${m.key}">${poster(m.poster, m.name, '', 'w154', 'width:52px')}<div class="grow"><div class="b">${m.name}</div><div class="xs" style="color:var(--${m.kind})">${m.kind === 'movie' ? 'Movie' : 'TV Show'} <span class="dim">${m.date.slice(0, 4)}</span></div><div class="sm dim two">${m.overview}</div></div>${lib.has(m.key) ? h`<span style="color:var(--accent)">${ic('seal')}</span>` : ''}</a>`;

// ---------- Up Next ----------
function upView() {
  const all = C.items().sort((a, b) => new Date(b.lastActivityAt) - new Date(a.lastActivityAt)), shows = all.filter(i => i.kind === 'tv');
  const head = h`<div class="head"><h1>Up Next</h1><a class="round" href="#/settings" aria-label="Settings">${ic('gear')}</a></div>`;
  if (!all.length) return h`${head}${empty('film', 'Welcome', 'Bring in your Omniphile library or a backup, and add your TMDB token to search for new titles.', h`<a class="btn pri" style="margin-top:20px" href="#/settings">Set Up</a>`)}`;
  const next = new Map(shows.map(i => [i, C.nextEpisode(i)])), seen = new Map(shows.map(i => [i, C.watchedAired(i)]));
  const progress = shows.filter(i => next.get(i) && (i.status === 'watching' || i.status === 'planned' && seen.get(i)));
  const fresh = shows.filter(i => i.status === 'planned' && !seen.get(i) && next.get(i));
  const soon = shows.filter(i => i.status === 'watching' && !next.get(i)).map(i => [i, C.nextUpcoming(i)]).filter(x => x[1]).sort((a, b) => a[1].airDate.localeCompare(b[1].airDate));
  const movies = all.filter(i => i.kind === 'movie' && i.status === 'planned' && i.releaseDate && i.releaseDate <= C.today()), paused = shows.filter(i => i.status === 'paused');
  const last = setting.get('backupAt', ''), nag = Date.now() - new Date(last || 0) > 30 * 864e5 && Date.now() > +setting.get('nagAfter', 0);
  return h`${head}
  ${nag ? h`<div class="card row"><div class="grow"><div class="b">Back up your library</div><div class="sm dim">${last ? 'Last backup ' + fmt.date(last) : "It's only on this phone"}</div></div><button class="link" data-act="backup">Back Up</button><button class="tick" style="background:none;color:var(--dim)" data-act="nag" aria-label="Later">${ic('x')}</button></div>` : ''}
  ${progress.length ? h`<section class="sec"><h2>Continue Watching</h2>${progress.map(i => { const e = next.get(i), n = C.aired(i).length, w = seen.get(i); return h`<div class="ep row"><a class="row grow" href="${hash('tv', i.tmdbID)}"><span class="st">${image(e.stillPath || i.backdropPath, 'w300', 'fit')}</span><span class="grow"><div class="b clip">${i.name}</div><div class="sm b" style="color:var(--tv)">S${e.season} · E${e.number}</div><div class="sm dim clip">${e.name || 'Episode ' + e.number}</div><div class="row" style="gap:8px"><div class="bar grow"><i style="width:${w / n * 100}%"></i></div><span class="xs dim num">${w}/${n}</span></div></span></a><button class="tick" data-act="epNext" data-k="${i.key}" aria-label="Mark ${i.name} S${e.season} E${e.number} watched">${ic('check')}</button></div>`; })}</section>` : ''}
  ${soon.length ? h`<section class="sec"><h2>Coming Up</h2>${soon.map(([i, e]) => h`<a class="lrow row" href="${hash('tv', i.tmdbID)}">${poster(i.posterPath, i.name, '', 'w154', 'width:44px')}<div class="grow"><div class="b clip">${i.name}</div><div class="sm dim clip">S${e.season}E${e.number} ${e.name}</div></div><div class="sm b" style="color:var(--tv)">${fmt.countdown(e.airDate)}</div></a>`)}</section>` : ''}
  ${fresh.length ? shelf('Start Something New', fresh.map(libCard)) : ''}${movies.length ? shelf('Movies on Your Watchlist', movies.map(libCard)) : ''}${paused.length ? shelf('On Hold', paused.map(libCard)) : ''}
  ${progress.length || soon.length || fresh.length || movies.length || paused.length ? '' : empty('seal', 'All caught up', 'Find something new in Discover.')}`;
}
acts.epNext = el => { const i = lib.get(el.dataset.k), e = C.nextEpisode(i); if (!e) return; C.markWatched(i, [e]); keep(i); toast(`${i.name} S${e.season}E${e.number} watched`); render(); };
acts.nag = () => { setting.set('nagAfter', Date.now() + 7 * 864e5); render(); };

// ---------- Library ----------
const SORTS = { activity: 'Recently Active', added: 'Date Added', title: 'Title', rating: 'Your Rating', release: 'Release Date' };
function libraryList() {
  const q = ui.find.trim().toLowerCase(), by = setting.get('sort', 'activity');
  const l = C.items().filter(i => i.kind === ui.kind && (!ui.status || i.status === ui.status) && (!ui.tag || i.tags.includes(ui.tag)) && (!ui.fav || i.isFavorite) && (!q || (i.name + '\n' + i.originalName).toLowerCase().includes(q)));
  const D = s => +new Date(s || 0);
  l.sort({ activity: (a, b) => D(b.lastActivityAt) - D(a.lastActivityAt), added: (a, b) => D(b.addedAt) - D(a.addedAt), title: (a, b) => a.name.localeCompare(b.name), rating: (a, b) => (b.rating ?? -1) - (a.rating ?? -1), release: (a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || '') }[by]);
  if (!l.length) return q ? empty('search', 'No matches', 'Try a different search.') : empty(ui.kind === 'tv' ? 'tv' : 'film', 'Nothing here', 'Titles you add from Discover appear here.');
  return setting.get('grid', '1') === '1' ? h`<div class="grid">${l.map(i => h`<a href="${hash(i.kind, i.tmdbID)}">${poster(i.posterPath, i.name, libBadges(i))}<div class="nm clip">${i.name}</div></a>`)}</div>`
    : l.map(i => h`<a class="lrow row" href="${hash(i.kind, i.tmdbID)}">${poster(i.posterPath, i.name, '', 'w154', 'width:54px')}<div class="grow"><div class="b clip">${i.name}</div><div class="sm dim">${[i.releaseDate?.slice(0, 4), C.statusLabel(i.status, i.kind)].filter(Boolean).join(' · ')}</div>${i.rating ? h`<div class="sm" style="color:var(--star)">★ ${fmt.rating(i.rating)}</div>` : ''}</div></a>`);
}
function libraryView() {
  const of = C.items().filter(i => i.kind === ui.kind);
  return h`<div class="head"><h1>Library</h1><div class="row"><button class="round" data-act="libMenu" aria-label="Sort and filter">${ic('sort')}</button><a class="round" href="#/settings" aria-label="Settings">${ic('gear')}</a></div></div>
  <div class="seg"><button class="${ui.kind === 'movie' ? 'on' : ''}" data-act="kind" data-v="movie">Movies</button><button class="${ui.kind === 'tv' ? 'on' : ''}" data-act="kind" data-v="tv">Shows</button></div>
  <label class="find">${ic('search')}<input id="find" type="search" placeholder="Search your library" aria-label="Search your library" autocomplete="off" value="${ui.find}"></label>
  <div class="hs chips" data-hs="st">${chip('All', !ui.status, 'status', '', of.length)}${C.STATUSES[ui.kind].map(s => chip(C.statusLabel(s, ui.kind), ui.status === s, 'status', s, of.filter(i => i.status === s).length))}${ui.fav ? chip('♥ Favorites ✕', true, 'fav') : ''}${ui.tag ? chip('# ' + ui.tag + ' ✕', true, 'tag') : ''}</div>
  <div id="list">${libraryList()}</div>`;
}
acts.kind = el => { ui.kind = el.dataset.v; setting.set('kind', ui.kind); ui.status = ui.tag = null; render(); };
acts.status = el => { ui.status = ui.status === el.dataset.v ? null : el.dataset.v || null; render(); };
acts.fav = () => { ui.fav = !ui.fav; render(); };
acts.tag = () => { ui.tag = null; render(); };
acts.libMenu = () => {
  const s = setting.get('sort', 'activity'), g = setting.get('grid', '1') === '1', tags = [...new Set(C.items().filter(i => i.kind === ui.kind).flatMap(i => i.tags))].sort();
  menu('Sort and Filter', '', [...Object.entries(SORTS).map(([k, l]) => [(k === s ? '✓ ' : '') + l, () => setting.set('sort', k)]), [g ? 'Show as List' : 'Show as Posters', () => setting.set('grid', g ? '0' : '1')], [ui.fav ? 'Show All, Not Only Favorites' : 'Favorites Only', () => ui.fav = !ui.fav],
    ...tags.map(t => ['# ' + t, () => ui.tag = t])].map(([l, f]) => [l, () => { f(); render(); }]));
};

// ---------- Discover ----------
const SHELVES = [['Trending This Week', 'trending/all/week'], ['Popular Shows', 'tv/popular', 'tv'], ['In Theaters', 'movie/now_playing', 'movie'], ['Coming Soon to Theaters', 'movie/upcoming', 'movie'], ['On the Air', 'tv/on_the_air', 'tv'], ['Top Rated Movies', 'movie/top_rated', 'movie'], ['Top Rated Shows', 'tv/top_rated', 'tv']];
async function loadShelves() {
  if (!C.token() || ui.loading || ui.shelves.length) return;
  ui.loading = true; ui.shelfErr = '';
  const got = await Promise.all(SHELVES.map(([t, p, k]) => C.list(p, k).then(l => [t, l], e => { ui.shelfErr = e.message; return null; })));
  ui.shelves = got.filter(x => x && x[1].length); ui.loading = false;
  if (route[0] === 'discover') paintDiscover();
}
function discoverBody() {
  if (!C.token()) return empty('search', 'Add your TMDB token', "It's free, and loads movies, shows and posters.", h`<a class="btn pri" style="margin-top:20px" href="#/settings">Open Settings</a>`);
  if (!ui.q.trim()) return ui.shelves.length ? ui.shelves.map(([t, l]) => shelf(t, l.map(mediaCard))) : ui.shelfErr ? empty('x', "Couldn't load", ui.shelfErr, h`<button class="btn" style="margin-top:16px" data-act="retry">Try Again</button>`) : spin;
  if (ui.err) return empty('x', "Couldn't search", ui.err);
  if (ui.scope === 'titles') return ui.results.length ? ui.results.map(result) : ui.busy ? spin : empty('search', 'No matches', 'Try a different title.');
  if (!ui.dirs.length) return ui.busy ? spin : empty('person', 'No directors found', 'Try a surname, like Nolan or Miyazaki.');
  return h`${ui.dirs.length > 1 ? h`<div class="hs chips" data-hs="dirs">${ui.dirs.map(d => chip(d.name, d.id === ui.dir?.id, 'dir', d.id))}</div>` : ''}<div class="row" style="margin-bottom:8px"><span class="av" style="width:40px;height:40px;margin:0">${image(ui.dir.profile_path, 'w185', 'fit')}</span><div><div class="b">Directed by ${ui.dir.name}</div>${ui.films.length ? h`<div class="xs dim">${plural(ui.films.length, 'film')}</div>` : ''}</div></div>${ui.films.length ? ui.films.map(result) : ui.busy ? spin : h`<p class="dim">No films directed by ${ui.dir.name} on TMDB.</p>`}`;
}
const discoverView = () => h`<div class="head"><h1>Discover</h1><a class="round" href="#/settings" aria-label="Settings">${ic('gear')}</a></div>
  <div class="find">${ic('search')}<input id="q" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" placeholder="${ui.scope === 'titles' ? 'Movies and shows' : 'Director, e.g. Miyazaki'}" aria-label="Search" value="${ui.q}"><button id="clr" data-act="clear" aria-label="Clear search" style="padding:10px 0 10px 10px" ${ui.q ? '' : 'hidden'}>${ic('x')}</button></div>
  <div class="seg"><button class="${ui.scope === 'titles' ? 'on' : ''}" data-act="scope" data-v="titles">Titles</button><button class="${ui.scope === 'directors' ? 'on' : ''}" data-act="scope" data-v="directors">Directors</button></div><div id="disc">${discoverBody()}</div>`;
const paintDiscover = () => { const el = $('#disc'); if (!el) return; const hs = saveHS(); el.innerHTML = out(discoverBody()); loadHS(hs); $('#clr').hidden = !ui.q; };
let searchTimer;
function queueSearch(wait = 350) {
  const n = ++seq; clearTimeout(searchTimer); ui.err = '';
  if (!ui.q.trim()) { ui.results = []; ui.dirs = []; ui.dir = null; ui.films = []; ui.busy = false; return paintDiscover(); }
  ui.busy = true;
  searchTimer = setTimeout(async () => {
    try {
      if (ui.scope === 'titles') { const r = await C.search(ui.q.trim()); if (n !== seq) return; ui.results = r; }
      else { const r = await C.findDirectors(ui.q.trim()); if (n !== seq) return; ui.dirs = r; ui.films = []; ui.dir = r[0] || null; if (ui.dir) return pickDirector(n); }
    } catch (e) { if (n !== seq) return; ui.err = e.message; }
    ui.busy = false; paintDiscover();
  }, wait);
}
async function pickDirector(n) {
  ui.busy = true; ui.films = []; paintDiscover();
  try { const f = await C.filmsBy(ui.dir.id); if (n !== seq) return; ui.films = f; } catch (e) { if (n !== seq) return; ui.err = e.message; }
  ui.busy = false; paintDiscover();
}
acts.dir = el => { ui.dir = ui.dirs.find(d => d.id === +el.dataset.v); pickDirector(++seq); };
acts.scope = el => { ui.scope = el.dataset.v; ui.results = []; ui.dirs = []; if (ui.q.trim()) ui.busy = true; render(); queueSearch(0); };
acts.clear = () => { ui.q = ''; $('#q').value = ''; queueSearch(); $('#q').focus(); };
acts.retry = () => { ui.shelfErr = ''; loadShelves(); paintDiscover(); };

// ---------- Stats ----------
function statsView() {
  const yr = d => new Date(d).getFullYear(), all = C.items().flatMap(i => i.history.map(e => ({ ...e, item: i }))), Y = ui.year, thisYear = new Date().getFullYear();
  const years = [...new Set([thisYear, ...all.map(e => yr(e.date))])].sort((a, b) => b - a), ev = Y ? all.filter(e => yr(e.date) === Y) : all;
  const head = h`<div class="head"><h1>Stats</h1></div><div class="hs chips" data-hs="yr">${chip('All Time', !Y, 'year', 0)}${years.map(y => chip(y, y === Y, 'year', y))}</div>`;
  if (!all.length) return h`${head}${empty('stats', 'No stats yet', 'Mark episodes and log movies, and they add up here.')}`;
  const mins = l => l.reduce((a, e) => a + e.minutes, 0), eps = ev.filter(C.isEpEvent), mov = ev.filter(e => !C.isEpEvent(e));
  const fin = C.items().filter(i => i.kind === 'tv' && i.status === 'completed' && i.completedAt && (!Y || yr(i.completedAt) === Y)).length;
  const tile = (icon, n, l, d, c) => h`<div class="tile" style="--c:${c}">${ic(icon)}<b class="num">${n}</b><div class="sm dim">${l}</div><div class="xs dim">${d}</div></div>`;
  // Calendar
  const cy = Y || thisYear, lastM = cy === thisYear ? new Date().getMonth() : 11, seen = new Set(), months = Array.from({ length: 12 }, () => []);
  for (const e of all.filter(e => yr(e.date) === cy).sort((a, b) => new Date(a.date) - new Date(b.date))) { const m = new Date(e.date).getMonth(), k = m + e.item.key; if (!seen.has(k)) { seen.add(k); months[m].push(e.item); } }
  const mName = (m, f) => new Date(2000, m, 1).toLocaleDateString('en', { month: f });
  // Theaters
  const th = mov.filter(e => e.inTheaters).length, C2 = 2 * Math.PI * 60, arc = mov.length ? th / mov.length * C2 : 0;
  // Hours
  let buckets;
  if (Y) buckets = Array.from({ length: 12 }, (_, m) => [mName(m, 'narrow'), ev.filter(e => new Date(e.date).getMonth() === m)]);
  else buckets = [...years].reverse().map(y => [y, ev.filter(e => yr(e.date) === y)]);
  buckets = buckets.map(([l, x]) => [l, mins(x.filter(e => !C.isEpEvent(e))) / 60, mins(x.filter(C.isEpEvent)) / 60]);
  const peak = Math.max(1, ...buckets.map(b => b[1] + b[2]));
  // Heatmap
  let heat = '';
  if (Y) {
    const per = {}; for (const e of ev) { const k = C.ymd(new Date(e.date)); per[k] = (per[k] || 0) + Math.max(e.minutes, 20); }
    const cells = Array.from({ length: (new Date(Y, 0, 1).getDay() + 6) % 7 }, () => h`<i></i>`);
    for (let d = new Date(Y, 0, 1); d.getFullYear() === Y; d = new Date(Y, d.getMonth(), d.getDate() + 1)) { const m = per[C.ymd(d)]; cells.push(h`<i style="background:${m ? `rgba(255,181,71,${.3 + .7 * Math.min(1, m / 240)})` : 'var(--fill)'}"></i>`); }
    const n = Object.keys(per).length;
    heat = h`<div class="card"><h3>Watch Days</h3><div class="sub">${plural(n, 'day')} with something watched</div><div class="heat" data-hs="heat${Y}" data-end>${cells}</div></div>`;
  }
  const g = {}; for (const e of ev) for (const x of e.item.genres) g[x] = (g[x] || 0) + e.minutes / 60;
  const gs = Object.entries(g).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const rated = C.items().map(i => i.rating).filter(Boolean), sc = C.ratingScale(), rb = Array.from({ length: sc }, (_, n) => rated.filter(r => r > n * 10 / sc && r <= (n + 1) * 10 / sc).length), rp = Math.max(1, ...rb);
  const counts = new Map(); for (const e of eps) counts.set(e.item, (counts.get(e.item) || 0) + 1);
  const leg = (c, l, n) => h`<div class="row" style="gap:8px;margin:8px 0"><span class="dot" style="background:${c}"></span><div><div class="sm">${l}</div><div class="xs dim">${plural(n, 'watch', 'watches')}</div></div></div>`;
  return h`${head}
  <div class="card"><h3>${ic('grid')}In a Nutshell</h3><div class="nut"><span class="sm dim">${ic('clock')} Time Spent</span><b>${fmt.long(mins(ev))}</b></div><div class="tiles">${tile('film', mov.length, 'Movies', fmt.duration(mins(mov)), 'var(--movie)')}${tile('tv', new Set(eps.map(e => e.item)).size, 'Shows', plural(eps.length, 'episode'), 'var(--tv)')}${tile('seal', fin, 'Finished', fin === 1 ? 'show' : 'shows', '#30d158')}</div></div>
  <div class="card"><h3>${ic('cal')}Calendar ${cy}</h3><div>${months.slice(0, lastM + 1).map((l, m) => h`<div class="cal"><span>${mName(m, 'short')}</span><div data-hs="m${m}">${l.map(i => h`<a href="${hash(i.kind, i.tmdbID)}" aria-label="${i.name}">${poster(i.posterPath, i.name, '', 'w154')}</a>`)}</div></div>`)}</div></div>
  <div class="card"><h3>${ic('ticket')}Theaters vs At Home</h3>${mov.length ? h`<div class="row" style="justify-content:space-around"><svg width="170" height="170" viewBox="0 0 160 160" role="img" aria-label="${th} of ${mov.length} movies in theaters"><circle cx="80" cy="80" r="60" fill="none" stroke="var(--movie)" stroke-width="24"/><circle cx="80" cy="80" r="60" fill="none" stroke="var(--theater)" stroke-width="24" stroke-dasharray="${arc} ${C2}" transform="rotate(-90 80 80)"/><text x="80" y="66" text-anchor="middle" fill="#fff" font-size="11">In Theaters</text><text x="80" y="92" text-anchor="middle" fill="#fff" font-size="25" font-weight="700">${th}</text><text x="80" y="108" text-anchor="middle" fill="#98989f" font-size="11">${fmt.rating(th / mov.length * 100, 10).replace(/([.,]\d)\d+/, '$1')}%</text></svg><div>${leg('var(--theater)', 'In Theaters', th)}${leg('var(--movie)', 'At Home', mov.length - th)}</div></div>` : h`<p class="sm dim">Log a movie and say where you saw it.</p>`}</div>
  <div class="card"><h3>Hours by ${Y ? 'Month' : 'Year'}</h3><div class="sub"><span class="dot" style="background:var(--movie)"></span> Movies &nbsp; <span class="dot" style="background:var(--tv)"></span> Shows</div><div class="bars">${buckets.map(([l, a, b]) => h`<div>${a + b >= .5 ? Math.round(a + b) : ''}<i style="height:${b / peak * 125}px;background:var(--tv)"></i><i style="height:${a / peak * 125}px;background:var(--movie)"></i>${l}</div>`)}</div></div>
  ${heat}
  ${gs.length ? h`<div class="card"><h3>Top Genres</h3><div class="sub">by hours watched</div><div>${gs.map(([n, x]) => h`<div class="g"><span class="clip">${n}</span><span class="grow"><i style="width:${x / gs[0][1] * 100}%"></i></span><span class="dim num xs">${Math.round(x)}h</span></div>`)}</div></div>` : ''}
  ${rated.length ? h`<div class="card"><h3>Your Ratings</h3><div class="sub">${rated.length} rated · average ${fmt.rating(rated.reduce((a, b) => a + b) / rated.length)}</div><div class="bars">${rb.map((n, x) => h`<div>${n || ''}<i style="height:${n / rp * 125}px;background:var(--star)"></i>${x + 1}</div>`)}</div></div>` : ''}
  ${counts.size ? h`<div class="card"><h3>Most Watched Shows</h3><div>${[...counts].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([i, n]) => h`<a class="row" style="padding:5px 0" href="${hash('tv', i.tmdbID)}">${poster(i.posterPath, i.name, '', 'w154', 'width:36px')}<span class="grow clip sm b">${i.name}</span><span class="sm dim">${n} ep</span></a>`)}</div></div>` : ''}`;
}
acts.year = el => { ui.year = +el.dataset.v || null; render(); };

// ---------- Title ----------
const current = () => lib.get(C.keyOf(route[1], +route[2]));
async function loadTitle(kind, id) {
  const key = C.keyOf(kind, id), old = details.get(key) || {};
  if (old.loading || old.d || !C.token()) return;
  details.set(key, { loading: true });
  const x = {};
  try { x.d = await C.details(kind, id); x.p = await C.providers(kind, id).catch(() => null); } catch (e) { x.err = e.message; }
  details.set(key, x);
  if (route[0] === 'title' && key === C.keyOf(route[1], +route[2]) && !route[3]) renderSoft();
}
function titleView() {
  const kind = route[1], id = +route[2], i = current(), x = details.get(C.keyOf(kind, id)) || {}, d = x.d;
  const nav = h`<div class="nav"><button class="round" data-act="back" aria-label="Back">${ic('back')}</button>${i ? h`<button class="round" data-act="more" aria-label="More">${ic('more')}</button>` : ''}</div>`;
  const known = hints.get(C.keyOf(kind, id));
  if (!i && !d && known && C.token() && !x.err) return h`${nav}<div class="hero"></div><div class="dt">${poster(known.poster, known.name)}<div class="grow"><h1>${known.name}</h1><div class="sm dim">${known.date.slice(0, 4)}</div><span class="pill" style="color:var(--${kind})">${kind === 'tv' ? 'TV Show' : 'Movie'}</span></div></div>${spin}`;
  if (!i && !d) return h`${nav}<div style="height:200px"></div>${!C.token() ? empty('search', 'Add your TMDB token', 'Open Settings to add it.') : x.err ? empty('x', "Couldn't load", x.err, h`<button class="btn" style="margin-top:16px" data-act="reload">Try Again</button>`) : spin}`;
  const s = d || i, rt = kind === 'tv' && i?.runtime || d?.runtime || i?.runtime || 0;
  const meta = [s.releaseDate?.slice(0, 4), rt ? fmt.runtime(rt) + (kind === 'tv' ? '/ep' : '') : '', s.genres.slice(0, 2).join(', ')].filter(Boolean).join(' · ');
  const prov = [['Stream', x.p?.flatrate], ['Free', [...(x.p?.free || []), ...(x.p?.ads || [])]], ['Rent', x.p?.rent], ['Buy', x.p?.buy]].filter(p => p[1]?.length);
  const hist = i ? i.history.map((e, n) => [e, n]).sort((a, b) => new Date(b[0].date) - new Date(a[0].date)) : [], allH = open.has('hist' + i?.key), ovOpen = open.has('ov' + s.name);
  return h`${nav}<div class="hero">${image(s.backdropPath, 'w780', 'fit')}</div>
  <div class="dt">${poster(s.posterPath, s.name)}<div class="grow"><h1>${s.name}</h1><div class="sm dim">${meta}</div>${kind === 'tv' ? h`<div class="xs dim">${[s.network, s.remoteStatus].filter(Boolean).join(' · ')}</div>` : ''}<span class="pill" style="color:var(--${kind})">${kind === 'tv' ? 'TV Show' : 'Movie'}</span>${d?.vote > 0 ? h`<span class="pill">TMDB ${C.num(d.vote, 1)}</span>` : ''}</div></div>
  ${i ? controls(i) : h`<div class="ctl"><button class="btn" data-act="add" data-v="planned">${ic('mark')}Watchlist</button>${kind === 'tv' ? h`<button class="btn pri" data-act="add" data-v="watching">Start Watching</button>` : h`<button class="btn pri" data-act="log">${ic('check')}Watched</button>`}</div>`}
  ${s.overview ? h`<section class="sec">${s.tagline ? h`<p class="sm dim"><em>${s.tagline}</em></p>` : ''}<p class="over ${ovOpen ? 'open' : ''}">${s.overview}</p>${s.overview.length > 180 ? h`<button class="link" data-act="expand" data-v="ov${s.name}">${ovOpen ? 'Less' : 'More'}</button>` : ''}</section>` : ''}
  ${kind === 'tv' && i?.episodes.length ? h`<h2>Seasons</h2><div class="list">${C.seasonsOf(i).map(n => { const eps = C.inSeason(i, n), a = eps.filter(C.hasAired), w = a.filter(e => C.isWatched(e, i)).length; return h`<a href="${hash('tv', id)}/${n}"><span class="ring" style="background:conic-gradient(var(--tv) ${a.length ? w / a.length * 360 : 0}deg,var(--fill) 0)"><i>${a.length && w === a.length ? '✓' : ''}</i></span><span class="grow"><div class="b">${n ? 'Season ' + n : 'Specials'}</div><div class="xs dim">${w}/${a.length} watched${eps.length > a.length ? ` · ${eps.length - a.length} upcoming` : ''}</div></span><span class="dim">${ic('chev')}</span></a>`; })}</div>` : kind === 'tv' && d ? h`<section class="sec"><h2>Seasons</h2><p class="dim">${plural(d.seasons.filter(n => n > 0).length, 'season')}${d.episodeCount ? ` · ${plural(d.episodeCount, 'episode')}` : ''}</p></section>` : ''}
  ${prov.length ? h`<section class="sec"><h2>Where to Watch</h2>${prov.map(([l, ps]) => h`<div class="xs dim b">${l}</div><div class="hs" style="padding-top:6px;padding-bottom:10px">${ps.map(p => h`<span class="lg">${image(p.logo_path, 'w92', 'fit', p.provider_name)}</span>`)}</div>`)}<div class="xs dim">via JustWatch</div></section>` : ''}
  ${d?.cast.length ? h`<section class="sec"><h2>Cast</h2><div class="hs cast" data-hs="cast">${d.cast.map(c => h`<div><span class="av">${image(c.profile_path, 'w185', 'fit')}</span><div class="b">${c.name}</div><div class="dim">${c.character}</div></div>`)}</div></section>` : ''}
  ${hist.length ? h`<h2>History <span class="sm dim">${plural(hist.length, 'watch', 'watches')}</span></h2><div class="list">${hist.slice(0, allH ? 1e4 : 5).map(([e, n]) => h`<button data-act="event" data-v="${n}"><span class="grow sm">${C.isEpEvent(e) ? `S${e.season}E${e.episode}` : e.inTheaters ? 'In Theaters' : 'At Home'}</span><span class="sm dim">${fmt.date(e.date)}</span><span class="dim">${ic('more')}</span></button>`)}${hist.length > 5 ? h`<button class="link" style="padding:10px 14px" data-act="expand" data-v="hist${i.key}">${allH ? 'Show Less' : 'Show All ' + hist.length}</button>` : ''}</div>` : ''}
  ${i ? h`<section class="sec"><h2>Notes</h2><textarea class="notes" id="notes" placeholder="What did you think?" aria-label="Notes">${i.notes}</textarea></section><section class="sec"><h2>Tags</h2><div class="hs chips">${i.tags.map(t => h`<button class="chip on" data-act="untag" data-v="${t}" aria-label="Remove tag ${t}">${t} ✕</button>`)}<input class="tagin" id="newtag" placeholder="Add tag" aria-label="Add tag" enterkeyhint="done" autocapitalize="off"></div></section>` : ''}
  ${d?.recs.length ? shelf('More Like This', d.recs.map(mediaCard)) : ''}${x.err ? h`<p class="sm dim">${x.err}</p>` : ''}`;
}
function controls(i) {
  const sc = C.ratingScale(), aired = i.kind === 'tv' ? C.aired(i) : [], w = i.kind === 'tv' ? C.watchedAired(i) : 0, n = i.kind === 'tv' && C.nextEpisode(i), up = i.kind === 'tv' && !n && C.nextUpcoming(i), st = '★'.repeat(sc);
  return h`<div class="ctl"><button class="btn" data-act="pickStatus">${C.statusLabel(i.status, i.kind)} ▾</button>${i.kind === 'movie' ? h`<button class="btn sq" data-act="log" aria-label="Log a watch">${ic('plus')}</button>` : ''}<button class="btn sq" data-act="heart" aria-pressed="${i.isFavorite}" aria-label="Favorite" style="${i.isFavorite ? 'color:#ff4d6d' : ''}">${ic('heart')}</button></div>
  <div class="card" style="text-align:center"><div class="stars ${sc === 5 ? 'five' : ''}" data-act="rate" role="slider" tabindex="0" aria-label="Rating" aria-valuemin="0" aria-valuemax="${sc}" aria-valuenow="${(i.rating || 0) * sc / 10}">${st}<i style="width:${(i.rating || 0) * 10}%">${st}</i></div><div class="sm b">${i.rating ? h`${fmt.rating(i.rating)} / ${sc} <button class="dim" style="padding:8px" data-act="unrate" aria-label="Clear rating">✕</button>` : 'Not rated'}</div></div>
  ${i.kind === 'tv' ? h`<div class="card"><div class="row"><b class="grow">${i.rewatchPass > 1 ? 'Rewatch #' + (i.rewatchPass - 1) : 'Progress'}</b><span class="sm dim num">${w} of ${aired.length} episodes</span></div><div class="bar"><i style="width:${aired.length ? w / aired.length * 100 : 0}%"></i></div>${n ? h`<div class="row" style="margin-top:12px"><div class="grow"><div class="xs b" style="color:var(--tv)">Up next · S${n.season} E${n.number}</div><div class="sm clip">${n.name || 'Episode ' + n.number}</div></div><button class="btn tv" style="width:auto" data-act="epNext" data-k="${i.key}">Watched</button></div>` : h`<p class="sm dim" style="margin-top:10px">${up ? `Caught up. S${up.season}E${up.number} airs ${fmt.countdown(up.airDate)}.` : C.allAiredWatched(i) ? C.isEnded(i) ? "You've finished this show." : "You're all caught up." : ''}</p>`}</div>`
    : i.history.length ? h`<div class="row sm" style="margin:-8px 0 20px"><span class="grow">✓ Watched ${i.history.length === 1 ? 'once' : i.history.length + ' times'}</span><span class="dim">${fmt.date(i.history.map(e => e.date).sort().at(-1))}</span></div>` : ''}`;
}
acts.back = () => depth > 0 ? history.back() : location.hash = '#/up';
acts.reload = () => { details.delete(C.keyOf(route[1], +route[2])); loadTitle(route[1], +route[2]); render(); };
acts.expand = el => { const v = el.dataset.v; open.has(v) ? open.delete(v) : open.add(v); render(); };
const change = f => (...a) => { const i = current(); if (!i) return; f(i, ...a); keep(i); render(); };
acts.heart = change(i => i.isFavorite = !i.isFavorite);
acts.unrate = change(i => i.rating = null);
acts.rate = change((i, el, e) => { const r = el.getBoundingClientRect(), st = C.ratingStep(), sc = C.ratingScale(); i.rating = Math.min(10, Math.max(st, Math.ceil((e.clientX - r.left) / r.width * sc / st) * st) * 10 / sc); });
acts.untag = change((i, el) => i.tags = i.tags.filter(t => t !== el.dataset.v));
acts.pickStatus = () => { const i = current(); menu('Status', '', C.STATUSES[i.kind].map(s => [(i.status === s ? '✓ ' : '') + C.statusLabel(s, i.kind), () => { C.setStatus(i, s); keep(i); render(); }])); };
async function addTitle(kind, id, after, d) {
  try { const i = await C.fetchIntoLibrary(kind, id, d); after(i); await C.save(i); toast(`${i.name} added`); renderSoft(); } catch (e) { toast(e.message || "Couldn't add this title."); renderSoft(); }
}
acts.add = el => { document.querySelectorAll('.ctl .btn').forEach(b => b.disabled = true); const s = el.dataset.v, [, k, id] = route; addTitle(k, +id, i => i.status = s, details.get(C.keyOf(k, +id))?.d); };
acts.log = () => {
  const [, k, id] = route, i = current();
  sheet(h`<h2>Log a Watch</h2>${i?.history.length ? h`<p class="msg">This will be watch #${i.history.length + 1}.</p>` : ''}<div class="list" style="background:#2c2c2e"><label><span class="grow">Watched on</span><input id="wd" type="date" max="${C.today()}" value="${C.today()}" style="flex:none"></label><label><span class="grow">${ic('ticket')} Watched in Theaters</span><input id="wt" class="sw" type="checkbox" role="switch"></label></div>`, [['Save', () => {
    const v = $('#wd').value || C.today(), th = $('#wt').checked, day = v > C.today() ? C.today() : v, now = new Date(), dt = C.dayDate(day); dt.setHours(now.getHours(), now.getMinutes(), now.getSeconds());
    addTitle(k, +id, x => C.logWatch(x, dt.toISOString(), th), details.get(C.keyOf(k, +id))?.d);
  }, 'pri']]);
};
acts.event = el => {
  const i = current(), e = i.history[+el.dataset.v], go = f => () => { f(); keep(i); render(); };
  menu(C.isEpEvent(e) ? `S${e.season}E${e.episode}` : i.name, fmt.date(e.date), [...(C.isEpEvent(e) ? [] : [[e.inTheaters ? 'Seen at Home' : 'Seen in Theaters', go(() => e.inTheaters = !e.inTheaters)]]), ['Delete This Watch', go(() => C.deleteEvent(i, e)), 'red']]);
};
acts.more = () => {
  const i = current(), go = f => () => { f(); keep(i); render(); };
  menu(i.name, '', [['Refresh Data', async () => { try { await C.refresh(i); details.delete(i.key); loadTitle(i.kind, i.tmdbID); toast('Updated'); renderSoft(); } catch (e) { toast(e.message); } }],
    ...(i.kind === 'tv' ? [['Mark All Aired Watched', go(() => C.markWatched(i, C.aired(i), 'none'))], ...(C.watchedAired(i) ? [['Start a Rewatch', go(() => C.startRewatch(i))]] : [])] : []),
    ...(navigator.share ? [['Share', () => navigator.share({ url: `https://www.themoviedb.org/${i.kind}/${i.tmdbID}` }).catch(() => {})]] : []),
    ['Remove from Library', () => menu(`Remove ${i.name}?`, 'Your rating, notes and watch history for it will be deleted.', [['Remove', async () => { await C.remove(i); toast('Removed'); acts.back(); }, 'red']]), 'red']]);
};

// ---------- Season ----------
function seasonView() {
  const i = current(), n = +route[3], nav = h`<div class="nav"><button class="round" data-act="back" aria-label="Back">${ic('back')}</button></div>`;
  if (!i) return h`${nav}<div style="height:200px"></div>${empty('tv', 'Not in your library', '')}`;
  const eps = C.inSeason(i, n), left = eps.filter(e => C.hasAired(e) && !C.isWatched(e, i));
  return h`${nav}<div style="height:calc(var(--top) + 62px)"></div><div class="dim sm">${i.name}</div><h1 style="margin-bottom:14px">${n ? 'Season ' + n : 'Specials'}</h1>${left.length ? h`<button class="btn" style="margin-bottom:14px" data-act="bulk" data-v="999999">Mark Season Watched</button>` : ''}
  <div class="list">${eps.map(e => { const a = C.hasAired(e), w = C.isWatched(e, i); return h`<div><button class="grow" data-act="epSheet" data-v="${e.number}" style="${a ? '' : 'opacity:.6'}"><div class="sm b"><span class="dim">${e.number}</span> ${e.name || 'Episode ' + e.number}</div><div class="xs dim">${[(a ? '' : e.airDate ? 'Airs ' : '') + fmt.date(e.airDate), fmt.runtime(e.runtime), e.watchCount > 1 ? '×' + e.watchCount : ''].filter(Boolean).join(' · ')}</div></button><button class="tick" style="${w ? 'background:var(--tv);color:#fff' : 'background:none;box-shadow:inset 0 0 0 2px #fff4;color:transparent'}" data-act="epToggle" data-v="${e.number}" aria-pressed="${w}" aria-label="Episode ${e.number} watched" ${a || w ? '' : 'disabled'}>${ic('check')}</button></div>`; })}</div>`;
}
const epAt = el => C.inSeason(current(), +route[3]).find(e => e.number === +el.dataset.v);
acts.epToggle = change((i, el) => { const e = epAt(el); C.isWatched(e, i) ? C.unwatch(i, e) : C.markWatched(i, [e]); });
acts.bulk = el => {
  const i = current(), eps = C.inSeason(i, +route[3]).filter(e => e.number <= +el.dataset.v && C.hasAired(e) && !C.isWatched(e, i)), go = m => () => { C.markWatched(i, eps, m); keep(i); render(); };
  menu(`When did you watch ${plural(eps.length, 'episode')}?`, '"Don\'t add to history" leaves them out of your stats.', [['Just now', go('now')], ['On their air dates', go('airDate')], ["Don't add to history", go('none')]]);
};
acts.epSheet = el => {
  const i = current(), e = epAt(el), w = C.isWatched(e, i), go = f => () => { f(); keep(i); render(); }, before = C.inSeason(i, e.season).filter(x => x.number <= e.number && C.hasAired(x) && !C.isWatched(x, i)).length;
  sheet(h`${e.stillPath ? h`<div class="hero" style="height:200px;margin:-20px -16px 14px">${image(e.stillPath, 'w780', 'fit')}</div>` : ''}<div class="sm b" style="color:var(--tv)">S${e.season} · E${e.number}</div><h2 style="text-align:left">${e.name || 'Episode ' + e.number}</h2><p class="sm dim">${fmt.date(e.airDate)} ${e.runtime ? '· ' + fmt.runtime(e.runtime) : ''}</p><p class="sm" style="margin:10px 0">${e.overview}</p>${e.watchCount ? h`<p class="sm" style="color:var(--tv)">✓ Watched ${e.watchCount === 1 ? 'once' : e.watchCount + ' times'}${e.lastWatchedAt ? ', last on ' + fmt.date(e.lastWatchedAt) : ''}</p>` : ''}`,
    w ? [['Watched Again', go(() => C.watchAgain(i, e))], ['Unwatch', go(() => C.unwatch(i, e)), 'red']] : C.hasAired(e) ? [['Mark Watched', go(() => C.markWatched(i, [e])), 'tv'], ...(before > 1 ? [['Mark All Up to Here', () => acts.bulk(el)]] : [])] : []);
};

// ---------- Settings ----------
const settingsView = () => h`<div class="head"><h1>Settings</h1><button class="link" data-act="back">Done</button></div>
  <h2>Your Library</h2><div class="list"><button data-act="pick">Import from Omniphile or a Backup…</button><button data-act="backup">Back Up My Library…</button><div class="sm dim">${plural(lib.size, 'title')} on this device${setting.get('backupAt', '') ? ' · last backup ' + fmt.date(setting.get('backupAt')) : ''}</div></div><input id="file" type="file" accept=".zip,.json,application/zip,application/json" hidden>
  <p class="sm dim" style="margin:-12px 0 24px">Your library lives only on this device. Deleting the app from your Home Screen deletes it too, so back it up to iCloud Drive now and then. Importing the same file twice adds nothing twice.</p>
  <h2>The Movie Database</h2><div class="list"><label><input id="token" type="password" autocomplete="off" style="text-align:left" placeholder="${C.token() ? 'Token saved. Paste to replace' : 'API Read Access Token'}" aria-label="TMDB token"></label><button class="b" style="color:var(--accent)" data-act="token">Save & Test</button><a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener noreferrer">Get a Free Token ↗</a><label><span class="grow">Language</span><input data-set="language" placeholder="${navigator.language}" value="${setting.get('language', '')}" autocapitalize="off"></label><label><span class="grow">Streaming region</span><input data-set="region" placeholder="${C.region()}" value="${setting.get('region', '')}"></label></div>
  <h2>Ratings</h2><div class="list"><label><span class="grow">Scale</span><select data-set="scale">${[10, 5].map(n => h`<option value="${n}" ${C.ratingScale() === n ? 'selected' : ''}>${n} stars</option>`)}</select></label><label><span class="grow">Precision</span><select data-set="step">${[[1, 'Whole stars'], [.5, 'Half stars'], [.25, 'Quarter stars']].map(([n, l]) => h`<option value="${n}" ${C.ratingStep() === n ? 'selected' : ''}>${l}</option>`)}</select></label></div>
  <p class="sm dim">This product uses the TMDB API but is not endorsed or certified by TMDB. Streaming availability is provided by JustWatch.</p>`;
acts.pick = () => $('#file').click();
acts.token = async () => {
  const t = $('#token').value.trim(); if (!t) return toast('Paste your token first.');
  toast('Checking…');
  try { await C.tmdb('trending/all/day', {}, t); setting.set('token', t); details.clear(); ui.shelves = []; toast('Connected to TMDB'); render(); background(); } catch (e) { toast(e.message); }
};
acts.backup = async () => {
  const name = `GP7 Movies Backup ${C.today()}.json`, file = new File([C.backup()], name, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer:coarse)').matches) await navigator.share({ files: [file] });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
    setting.set('backupAt', new Date().toISOString()); toast('Backup created'); render();
  } catch (e) { if (e.name !== 'AbortError') toast("Couldn't create the backup."); }
};

// ---------- Sheets ----------
let sheetFns = [];
function sheet(body, buttons = []) {
  sheetFns = buttons.map(b => b[1]);
  dlg.innerHTML = h`${body}${buttons.map(([l, , c], n) => h`<button class="btn ${c || ''}" data-act="sheetBtn" data-v="${n}">${l}</button>`)}<button class="btn" data-act="sheetBtn" data-v="-1">${buttons.length ? 'Cancel' : 'Done'}</button>`;
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
}
const menu = (title, msg, buttons) => sheet(h`<h2>${title}</h2>${msg ? h`<p class="msg">${msg}</p>` : ''}`, buttons);
acts.sheetBtn = el => { const f = sheetFns[+el.dataset.v]; dlg.close(); f?.(); };
dlg.addEventListener('click', e => { if (e.target === dlg) { const r = dlg.getBoundingClientRect(); if (e.clientY < r.top || e.clientX < r.left || e.clientX > r.right) dlg.close(); } });

// ---------- Rendering ----------
const TABS = { up: 'Up Next', library: 'Library', discover: 'Discover', stats: 'Stats' };
const saveHS = () => Object.fromEntries([...document.querySelectorAll('[data-hs]')].map(e => [e.dataset.hs, e.scrollLeft]));
const loadHS = m => document.querySelectorAll('[data-hs]').forEach(e => { if (m[e.dataset.hs] != null) e.scrollLeft = m[e.dataset.hs]; else if ('end' in e.dataset) e.scrollLeft = e.scrollWidth; });
let tab = 'up', shown = '';
const hsMem = {};
$('#tabs').innerHTML = h`${Object.entries(TABS).map(([k, l]) => h`<a href="#/${k}">${ic(k)}${l}</a>`)}`;
function render() {
  const r = route[0], key = route.join('/');
  if (shown) hsMem[shown] = saveHS();
  shown = key;
  view.className = r === 'title' ? 'detail' : '';
  view.innerHTML = ({ up: upView, library: libraryView, discover: discoverView, stats: statsView, settings: settingsView, title: route[3] != null ? seasonView : titleView })[r]();
  loadHS(hsMem[key] || {});
  $('#art').className = r === 'title' || r === 'settings' ? 'none' : r;
  Object.keys(TABS).forEach((k, n) => {
    const a = $('#tabs').children[n], on = k === tab;
    a.classList.toggle('on', on);
    if (on) { a.setAttribute('aria-current', 'page'); $('#tabs').style.setProperty('--i', n); } else a.removeAttribute('aria-current');
  });
}
/** For updates that arrive on their own: never interrupt typing or a page animation. */
const renderSoft = async () => { await moving; if (!view.contains(document.activeElement) || !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) render(); };

// ---------- Moving between pages ----------
// tab: crossfade with a small slide. push and pop: slide over and back. zoom: the poster flies into place.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let moving = Promise.resolve(), newest = null, tapped = null, swiped = false;
const onScreen = el => { if (!el?.isConnected) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
function move(kind, dir, paint, from, findTarget) {
  if (!kind || calm.matches) return paint();
  if (!document.startViewTransition) { paint(); view.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' }); return; }
  let target = null;
  document.documentElement.dataset.nav = kind;
  document.documentElement.style.setProperty('--dir', dir);
  if (from) from.style.viewTransitionName = 'poster';
  const t = newest = document.startViewTransition(() => {
    if (from) from.style.viewTransitionName = '';
    paint();
    target = findTarget?.();
    if (target) target.style.viewTransitionName = 'poster';
  });
  t.ready.catch(() => {});
  moving = t.finished.catch(() => {}).then(() => {
    if (target) target.style.viewTransitionName = '';
    if (newest === t) delete document.documentElement.dataset.nav;
  });
}
function go() {
  flushNotes();
  const from = route, old = from.join('/'), oldTab = tab, oldDepth = depth; scrolls[old] = scrollY;
  let p = location.hash.slice(2).split('/').filter(Boolean);
  if (!(p[0] in TABS) && p[0] !== 'settings' && !(p[0] === 'title' && ['movie', 'tv'].includes(p[1]) && /^\d+$/.test(p[2]) && (p[3] == null || /^\d+$/.test(p[3])))) p = ['up'];
  const back = history.state?.n != null;
  if (back) depth = history.state.n; else { depth = old ? depth + 1 : 0; history.replaceState({ n: depth }, ''); }
  route = p; if (p[0] in TABS) tab = p[0];
  if (dlg.open) dlg.close();

  const y = back || p[0] in TABS ? scrolls[p.join('/')] || 0 : 0, isTitle = r => r[0] === 'title' && r[3] == null;
  let kind = p[0] in TABS && (from[0] in TABS || depth >= oldDepth) ? 'tab' : depth < oldDepth ? 'pop' : 'push', src = null, find = null;
  // The phone's own swipe-back already animates, so don't animate twice.
  if (!old || old === p.join('/') || swiped) kind = '';
  if (kind === 'push' && isTitle(p) && onScreen(tapped)) { kind = 'zoom'; src = tapped; find = () => $('.dt .po'); }
  else if (kind === 'pop' && isTitle(from) && onScreen($('.dt .po'))) { src = $('.dt .po'); find = () => [...view.querySelectorAll(`a[href="#/${old}"] .po`)].find(onScreen); }
  tapped = null; swiped = false;
  const names = Object.keys(TABS);
  move(kind, Math.sign(names.indexOf(tab) - names.indexOf(oldTab)), () => {
    render(); scrollTo(0, y);
    // Back to the poster it came from: fly it home instead of sliding the page.
    if (kind === 'pop' && find && find()) document.documentElement.dataset.nav = 'zoom';
  }, src, find);
  if (isTitle(p)) loadTitle(p[1], +p[2]);
  if (p[0] === 'discover') loadShelves();
}
addEventListener('popstate', e => swiped = !!e.hasUAVisualTransition);
addEventListener('hashchange', go);

// ---------- Input ----------
let held = false, holdTimer, startAt;
document.addEventListener('click', e => {
  if (held) { held = false; e.preventDefault(); return; }
  const a = e.target.closest('#tabs a'); if (a && a.hash === location.hash) scrollTo({ top: 0, behavior: 'smooth' });
  const link = e.target.closest('a[href^="#/title/"]'); if (link) tapped = link.querySelector('.po');
  const el = e.target.closest('[data-act]'); if (el && !el.disabled) acts[el.dataset.act](el, e);
});
// Press and hold a poster to add it.
function quick(el) {
  held = true;
  const [kind, id] = el.dataset.quick.split(':');
  if (lib.has(el.dataset.quick)) return toast('Already in your library');
  menu('Add to Library', '', [['Add to Watchlist', () => addTitle(kind, +id, i => i.status = 'planned')], kind === 'tv' ? ['Start Watching', () => addTitle(kind, +id, i => i.status = 'watching')] : ['Mark as Watched', () => addTitle(kind, +id, i => C.setStatus(i, 'completed'))]]);
}
addEventListener('pointerdown', e => { held = false; clearTimeout(holdTimer); const el = e.target.closest?.('[data-quick]'); if (el && e.button === 0) { startAt = [e.clientX, e.clientY]; holdTimer = setTimeout(() => quick(el), 500); } });
addEventListener('pointermove', e => { if (startAt && Math.hypot(e.clientX - startAt[0], e.clientY - startAt[1]) > 10) clearTimeout(holdTimer); });
for (const t of ['pointerup', 'pointercancel', 'scroll']) addEventListener(t, () => clearTimeout(holdTimer), true);
addEventListener('contextmenu', e => { if (e.target.closest?.('[data-quick]')) e.preventDefault(); });
let notesTimer, notesItem;
function flushNotes() { clearTimeout(notesTimer); if (notesItem) { keep(notesItem); notesItem = null; } }
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') { ui.q = t.value; $('#clr').hidden = !ui.q; queueSearch(); }
  if (t.id === 'find') { ui.find = t.value; $('#list').innerHTML = out(libraryList()); }
  if (t.id === 'notes') { notesItem = current(); notesItem.notes = t.value; clearTimeout(notesTimer); notesTimer = setTimeout(flushNotes, 500); }
});
document.addEventListener('visibilitychange', () => { flushNotes(); if (!document.hidden) background(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && (e.target.id === 'q' || e.target.id === 'find')) e.target.blur();
  if (e.key === 'Enter' && e.target.id === 'newtag') addTag(e.target);
  if (e.key === 'Enter' && e.target.id === 'token') acts.token();
  const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
  if (d && e.target.matches('.stars')) { e.preventDefault(); change(i => { const v = (i.rating || 0) + d * C.ratingStep() * 10 / C.ratingScale(); i.rating = v <= 0 ? null : Math.min(10, v); })(); $('.stars').focus(); }
});
function addTag(el) { const t = el.value.trim(), i = current(); if (!t || !i) return; if (!i.tags.includes(t)) { i.tags.push(t); keep(i); } render(); }
document.addEventListener('focusout', e => { if (e.target.id === 'newtag') addTag(e.target); });
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.set) { setting.set(t.dataset.set, t.value.trim()); ui.shelves = []; details.clear(); }
  if (t.id === 'file' && t.files[0]) {
    toast('Importing…');
    try { const msg = await C.importFile(t.files[0]); menu('Import Complete', msg, []); background(); } catch (x) { menu("Couldn't Import", x.message, []); }
    t.value = ''; render();
  }
});
document.addEventListener('load', e => { if (e.target.tagName === 'IMG') { seenImages.add(e.target.getAttribute('src')); e.target.classList.add('in'); } }, true);
addEventListener('touchstart', () => {}, { passive: true }); // lets iOS show the pressed state
document.addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);
async function background() { if (await C.refreshStale() && ['up', 'library', 'title'].includes(route[0])) renderSoft(); }

// ---------- Start ----------
history.scrollRestoration = 'manual';
try {
  await C.openLibrary();
  go();
  navigator.storage?.persist?.();
  background();
} catch (e) { view.innerHTML = out(empty('x', "Couldn't open your library", e?.message || 'Turn off Private Browsing and reload.')); }
navigator.serviceWorker?.register('sw.js').catch(() => {});
