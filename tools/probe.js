/* Looks at what an Xtream provider really sends, so features are built on fields that exist.

     node tools/probe.js [path to config.js]      (default: ..\lg-iptv\app\config.js)

   The login is read from config.js by this script and used only for requests to that server.
   It is never printed. The report (test/out/probe.json, git-ignored) holds field names, how
   often each field is filled and short sample values, with every address replaced by a label
   and the server name, username and password removed from every text. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');

const CFG = process.argv[2] || path.join(__dirname, '..', '..', 'lg-iptv', 'app', 'config.js');
const OUT = path.join(__dirname, '..', 'test', 'out', 'probe.json');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const KNOWN = [['tmdb', /tmdb\.org|themoviedb/i], ['imdb', /imdb\.com|media-amazon\.com/i], ['youtube', /youtube|youtu\.be|ytimg/i], ['wikimedia', /wikimedia|wikipedia/i]];

function readLogin() {
  const box = { window: {} };
  vm.runInNewContext(fs.readFileSync(CFG, 'utf8'), box, { timeout: 1000 });
  const c = box.window.IPTV_CONFIG || {};
  if (!c.server || !c.username || !c.password) throw new Error('config.js has no server / username / password');
  let s = String(c.server).trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  return { server: s, username: String(c.username), password: String(c.password) };
}

let acc, secrets = [];
function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function hostKind(u) {
  let h = '';
  try { h = new URL(u).hostname; } catch (e) { return 'bad'; }
  if (h === new URL(acc.server).hostname) return 'provider';
  for (const [n, re] of KNOWN) if (re.test(h)) return n;
  return /^\d+\.\d+\.\d+\.\d+$/.test(h) ? 'other-ip' : 'other';
}
/* every text that leaves this script goes through here */
function clean(v) {
  let s = String(v);
  s = s.replace(/https?:\/\/[^\s"'<>]+/gi, (u) => {
    const ext = (/\.([a-z0-9]{2,5})(?:\?|$)/i.exec(u) || [0, ''])[1];
    return '<url:' + hostKind(u) + (ext ? ' .' + ext.toLowerCase() : '') + '>';
  });
  for (const x of secrets) s = s.replace(new RegExp(esc(x), 'gi'), '<removed>');
  return s.length > 90 ? s.slice(0, 90) + '...' : s;
}
function filled(v) { return !(v == null || v === '' || v === '0' || v === 0 || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length)); }

/* field name -> how many of the objects have it filled, plus a few samples */
function fields(list) {
  const out = {};
  for (const o of list) {
    if (!o || typeof o !== 'object') continue;
    for (const k of Object.keys(o)) {
      const f = out[k] || (out[k] = { filled: 0, of: 0, samples: [] });
      f.of++;
      if (!filled(o[k])) continue;
      f.filled++;
      if (f.samples.length < 3) {
        const v = o[k], s = clean(typeof v === 'object' ? JSON.stringify(v) : v);
        if (f.samples.indexOf(s) < 0) f.samples.push(s);
      }
      if (typeof o[k] === 'string' && /^https?:\/\//i.test(o[k])) { f.hosts = f.hosts || {}; const h = hostKind(o[k]); f.hosts[h] = (f.hosts[h] || 0) + 1; }
    }
  }
  return out;
}

async function api(action, extra) {
  const u = acc.server + '/player_api.php?username=' + encodeURIComponent(acc.username) + '&password=' + encodeURIComponent(acc.password) +
    (action ? '&action=' + action : '') + (extra || '');
  const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(180000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const t = await r.text();
  try { return JSON.parse(t); } catch (e) { throw new Error('not JSON (' + t.length + ' bytes)'); }
}
async function tryApi(report, name, action, extra) {
  const t0 = Date.now();
  try { const d = await api(action, extra); report.calls[name] = { ok: true, ms: Date.now() - t0 }; return d; }
  catch (e) { report.calls[name] = { ok: false, error: clean(e.message) }; return null; }
}
function arr(d) { return Array.isArray(d) ? d : (d && typeof d === 'object' ? Object.keys(d).map((k) => d[k]) : []); }
function spread(list, n) { const out = []; for (let i = 0; i < n && list.length; i++) out.push(list[Math.floor((i + 0.5) * list.length / n)]); return out; }

/* width x height from the first bytes of a JPEG / PNG / WebP */
function dims(b) {
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 12, 16) === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}
async function image(u) {
  const o = { host: hostKind(u) };
  try {
    const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
    o.status = r.status;
    if (!r.ok) return o;
    const b = Buffer.from(await r.arrayBuffer());
    o.type = clean(r.headers.get('content-type') || ''); o.kb = Math.round(b.length / 1024);
    const d = dims(b); if (d) o.size = d[0] + 'x' + d[1];
  } catch (e) { o.error = clean(e.name === 'TimeoutError' ? 'timeout' : e.message); }
  return o;
}
/* the folder part of an address, host and file name removed: shows whether a size is in the path */
function shape(u) {
  try { const p = new URL(u); return clean(hostKind(u) + ' ' + p.pathname.replace(/[^/]+$/, '<file>') + (p.search ? '?<query>' : '')); } catch (e) { return 'bad'; }
}
function shapes(list, key) {
  const out = {};
  for (const x of list) { const v = x && x[key]; if (typeof v === 'string' && /^https?:/i.test(v)) { const k = shape(v); out[k] = (out[k] || 0) + 1; } }
  return Object.keys(out).sort((a, b) => out[b] - out[a]).slice(0, 6).map((k) => out[k] + ' x ' + k);
}
async function images(list, key, n) {
  const urls = spread(list.filter((x) => x && typeof x[key] === 'string' && /^https?:\/\//i.test(x[key])), n).map((x) => x[key]);
  return Promise.all(urls.map(image));
}

(async () => {
  acc = readLogin();
  const host = new URL(acc.server);
  secrets = [host.host, host.hostname, acc.username, acc.password, encodeURIComponent(acc.username), encodeURIComponent(acc.password)]
    .filter((x) => x && x.length >= 3).sort((a, b) => b.length - a.length);
  const R = { made: new Date().toISOString().slice(0, 10), calls: {}, lists: {}, images: {} };

  const me = await tryApi(R, 'login');
  if (me && me.user_info) R.account = { status: clean(me.user_info.status || ''), maxConnections: clean(me.user_info.max_connections || ''), formats: clean(JSON.stringify(me.user_info.allowed_output_formats || [])), https: host.protocol === 'https:' };

  const live = arr(await tryApi(R, 'live list', 'get_live_streams'));
  const vod = arr(await tryApi(R, 'movie list', 'get_vod_streams'));
  const series = arr(await tryApi(R, 'series list', 'get_series'));
  R.lists.live = { count: live.length, fields: fields(live) };
  R.lists.movies = { count: vod.length, fields: fields(vod) };
  R.lists.series = { count: series.length, fields: fields(series) };
  R.images.channelLogos = await images(live, 'stream_icon', 6);
  R.images.moviePosters = await images(vod, 'stream_icon', 6);
  R.images.seriesCovers = await images(series, 'cover', 6);

  /* details of a few movies */
  const mInfo = [], mData = [], backs = [];
  for (const m of spread(vod, 8)) {
    const d = await tryApi(R, 'movie details', 'get_vod_info', '&vod_id=' + encodeURIComponent(m.stream_id));
    if (!d) continue;
    if (d.info && !Array.isArray(d.info)) { mInfo.push(d.info); const b = d.info.backdrop_path; if (b) backs.push({ u: Array.isArray(b) ? b[0] : b }); }
    if (d.movie_data) mData.push(d.movie_data);
  }
  R.movieDetails = { asked: 8, withInfo: mInfo.length, info: fields(mInfo), movie_data: fields(mData) };
  R.images.movieBackdrops = await images(backs, 'u', 3);
  R.paths = { moviePosters: shapes(vod, 'stream_icon'), seriesCovers: shapes(series, 'cover'), seriesBackdrops: shapes(series.map((x) => ({ u: Array.isArray(x.backdrop_path) ? x.backdrop_path[0] : x.backdrop_path })), 'u'), movieBackdrops: shapes(backs, 'u') };

  /* details of a few series */
  const sInfo = [], seasons = [], eps = [], epInfo = [];
  for (const s of spread(series, 6)) {
    const d = await tryApi(R, 'series details', 'get_series_info', '&series_id=' + encodeURIComponent(s.series_id));
    if (!d) continue;
    if (d.info && !Array.isArray(d.info)) sInfo.push(d.info);
    for (const x of arr(d.seasons)) seasons.push(x);
    for (const se of arr(d.episodes)) for (const e of arr(se)) { eps.push(e); if (e && e.info && !Array.isArray(e.info)) epInfo.push(e.info); }
  }
  R.seriesDetails = { asked: 6, withInfo: sInfo.length, info: fields(sInfo), seasons: fields(seasons), episodes: { count: eps.length, fields: fields(eps), info: fields(epInfo) } };
  R.images.episodeThumbs = await images(epInfo, 'movie_image', 6);
  R.images.seasonCovers = await images(seasons, 'cover', 3);
  R.paths.episodeThumbs = shapes(epInfo, 'movie_image');

  /* TV guide */
  const withEpg = live.filter((c) => filled(c.epg_channel_id));
  R.guide = { channelsWithGuideId: withEpg.length, of: live.length, samples: [] };
  for (const c of spread(withEpg.length ? withEpg : live, 5)) {
    const d = await tryApi(R, 'guide', 'get_short_epg', '&stream_id=' + encodeURIComponent(c.stream_id) + '&limit=4');
    const l = arr(d && d.epg_listings);
    R.guide.samples.push({ entries: l.length, fields: l.length ? Object.keys(l[0]).join(', ') : '', hasDescription: l.some((x) => filled(x.description)) });
  }

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const text = JSON.stringify(R, null, 1);
  for (const x of secrets) if (text.toLowerCase().indexOf(x.toLowerCase()) >= 0) throw new Error('refusing to write: a login value is still in the report');
  fs.writeFileSync(OUT, text);
  console.log('Report written: ' + OUT + ' (' + Math.round(text.length / 1024) + ' KB)');
})().catch((e) => { console.log('Probe failed: ' + (acc ? clean(e.message) : 'could not read the login from config.js')); process.exit(1); });
