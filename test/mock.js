/* Mock Xtream Codes server for the tests. No CORS headers on purpose: real
   providers rarely send them, so the app must work without. */
var http = require('http'), fs = require('fs'), path = require('path'), url = require('url');

var state = { mode: 'hls', delay: 0, down: false, hits: {}, slow: 0, ranges: [], posters: false };
/* a 1x1 PNG, served as every poster when state.posters is on */
var PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
function b64(s) { return Buffer.from(s, 'utf8').toString('base64'); }

function lists(user) {
  var o = { liveCats: [], live: [], vodCats: [], vod: [], serCats: [], series: [] }, i;
  if (user === 'user2') {
    o.liveCats.push({ category_id: '1', category_name: 'Other' });
    for (i = 1; i <= 5; i++) o.live.push({ num: i, stream_id: 5000 + i, name: 'Other ' + i, category_id: '1', stream_icon: '' });
    return o;
  }
  for (i = 1; i <= 14; i++) o.liveCats.push({ category_id: String(i), category_name: (i === 2 ? 'beIN Sports' : i === 3 ? 'قنوات عربية' : 'Category ' + i) });
  for (i = 1; i <= 260; i++) o.live.push({ num: i, stream_id: 1000 + i, name: (i % 5 === 0 ? 'قناة ' : 'Channel ') + i, category_id: String(1 + (i % 14)), stream_icon: '' });
  o.vodCats = [{ category_id: '50', category_name: 'Action' }, { category_id: '51', category_name: 'Drama' }];
  for (i = 1; i <= 30; i++) o.vod.push({ stream_id: 2000 + i, name: 'Movie ' + i, category_id: i % 2 ? '50' : '51', stream_icon: '', rating: '7.' + (i % 10), container_extension: 'webm' });
  o.serCats = [{ category_id: '70', category_name: 'Shows' }];
  o.series = [{ series_id: 300, name: 'Test Show', category_id: '70', cover: '', plot: 'A show about tests.', genre: 'Comedy', releaseDate: '2020-01-01', rating: '8.1', backdrop_path: ['BACK/img/back300.png'], youtube_trailer: 'https://www.youtube.com/watch?v=abcDEF_1234' }];
  return o;
}
var PASS = { user: 'p@ss/1', user2: 'pass2' };

function m3u(base) {
  var s = '#EXTM3U\n', i;
  for (i = 1; i <= 6; i++) s += '#EXTINF:-1 tvg-id="c' + i + '" tvg-logo="" group-title="' + (i % 2 ? 'News' : 'Sports') + '",List Channel ' + i + '\n' + base + '/live/user/p%40ss%2F1/' + (1000 + i) + '.m3u8\n';
  for (i = 1; i <= 3; i++) s += '#EXTINF:-1 group-title="Films",List Movie ' + i + '\n' + base + '/movie/user/p%40ss%2F1/' + (2000 + i) + '.webm\n';
  return s;
}

function handle(req, res) {
  var u = url.parse(req.url, true), p = u.pathname, a, out, L, now, m, f, st, r, s, e, mm;
  state.hits[p] = (state.hits[p] || 0) + 1;
  if (state.down) return req.socket.destroy();
  if (p === '/player_api.php') {
    res.setHeader('Content-Type', 'application/json');
    if (PASS[u.query.username] !== u.query.password || !u.query.password) return res.end(JSON.stringify({ user_info: { auth: 0 } }));
    a = u.query.action; L = lists(u.query.username);
    state.hits[a || 'auth'] = (state.hits[a || 'auth'] || 0) + 1;
    if (!a) out = { user_info: { auth: 1, exp_date: '1830000000', status: 'Active' } };
    else if (a === 'get_live_categories') out = L.liveCats;
    else if (a === 'get_live_streams') out = L.live;
    else if (a === 'get_vod_categories') out = L.vodCats;
    else if (a === 'get_vod_streams') out = state.posters ? L.vod.map(function (v) { v.stream_icon = 'http://' + req.headers.host + '/img/' + v.stream_id + '.png'; return v; }) : L.vod;
    else if (a === 'get_series_categories') out = L.serCats;
    else if (a === 'get_series') out = L.series.map(function (v) { var c = {}, k; for (k in v) c[k] = v[k]; if (c.backdrop_path) c.backdrop_path = [c.backdrop_path[0].replace('BACK', 'http://' + req.headers.host)]; if (state.posters) c.cover = 'http://' + req.headers.host + '/img/s' + c.series_id + '.png'; return c; });
    else if (a === 'get_series_info') out = {
      info: { name: 'Test Show', plot: 'A show about tests.', cast: 'Ann, Bob', genre: 'Comedy', releaseDate: '2020-01-01', rating: '8.1', backdrop_path: ['http://' + req.headers.host + '/img/back300.png'] },
      episodes: {
        '2': [{ id: 9003, title: 'Third', episode_num: 1, container_extension: 'webm' }],
        '1': [{ id: 9001, title: 'Pilot', episode_num: 1, container_extension: 'webm', info: { movie_image: 'http://' + req.headers.host + '/img/ep9001.png', duration_secs: 2446 } }, { id: 9002, title: 'Second', episode_num: 2, container_extension: 'webm', info: { movie_image: null, plot: 'The second episode.', duration_secs: 3700 } }]
      }
    };
    else if (a === 'get_vod_info') out = {
      info: { plot: 'Plot of movie ' + u.query.vod_id, releasedate: '2021-05-04', rating: '7.5', duration: '01:32:00', cast: 'Ann, Bob', genre: 'Action', director: 'Cy', youtube_trailer: +u.query.vod_id % 2 ? 'Dn-rdKa2QYc' : '', backdrop_path: ['http://' + req.headers.host + '/img/back' + u.query.vod_id + '.png'] },
      movie_data: { stream_id: +u.query.vod_id, container_extension: 'webm' }
    };
    else if (a === 'get_short_epg') {
      now = Math.floor(Date.now() / 1000);
      out = { epg_listings: [
        { title: b64('News at ' + u.query.stream_id), description: b64('الأخبار اليوم'), start_timestamp: String(now - 600), stop_timestamp: String(now + 1200) },
        { title: b64('Late Show'), description: b64('Talk'), start_timestamp: String(now + 1200), stop_timestamp: String(now + 4800) }
      ] };
    } else out = [];
    if (state.delay && a) return setTimeout(function () { res.end(JSON.stringify(out)); }, state.delay);
    return res.end(JSON.stringify(out));
  }
  if (/^\/img\//.test(p)) { state.hits.img = (state.hits.img || 0) + 1; res.setHeader('Content-Type', 'image/png'); res.setHeader('Cache-Control', 'max-age=3600'); return res.end(PNG); }
  if (p === '/list.m3u') { res.setHeader('Content-Type', 'audio/x-mpegurl'); return res.end(m3u('http://' + req.headers.host)); }
  m = /^\/live\/user\/p%40ss%2F1\/([\w.]+\.(?:m3u8|ts|vtt))$/.exec(p);
  if (m && (state.mode === 'hls' || state.mode === 'multi') && (/^\d+\.m3u8$/.test(m[1]) || fs.existsSync(path.join(__dirname, 'hls', m[1])))) {
    f = path.join(__dirname, 'hls', /^\d+\.m3u8$/.test(m[1]) ? (state.mode === 'multi' ? 'master.m3u8' : 'index.m3u8') : m[1]);
    res.setHeader('Content-Type', /m3u8$/.test(f) ? 'application/vnd.apple.mpegurl' : /vtt$/.test(f) ? 'text/vtt' : 'video/mp2t');
    return fs.createReadStream(f).pipe(res);
  }
  m = /^\/(live|movie|series)\/(user|user2)\/[^/]+\/(\d+)\.(\w+)$/.exec(p);
  if (m) {
    if (m[1] === 'live') {
      if (state.mode === 'ts' && m[4] === 'ts') { res.setHeader('Content-Type', 'video/mp2t'); return fs.createReadStream(path.join(__dirname, 'sample.ts')).pipe(res); }
      res.statusCode = 404; return res.end();
    }
    f = path.join(__dirname, 'sample.webm'); st = fs.statSync(f); r = req.headers.range; s = 0; e = st.size - 1;
    if (r) { mm = /bytes=(\d+)-(\d*)/.exec(r); s = +mm[1]; if (mm[2]) e = +mm[2]; res.statusCode = 206; res.setHeader('Content-Range', 'bytes ' + s + '-' + e + '/' + st.size); }
    res.setHeader('Accept-Ranges', 'bytes'); res.setHeader('Content-Type', 'video/webm'); res.setHeader('Content-Length', e - s + 1);
    if (r) state.ranges.push(m[3] + ':' + s);
    if (state.slow) {   /* a slow server: state.slow bytes every 50 ms */
      var buf = fs.readFileSync(f).slice(s, e + 1), off = 0;
      var tm = setInterval(function () {
        if (res.destroyed || off >= buf.length) { clearInterval(tm); if (!res.destroyed) res.end(); return; }
        if (!state.slow) { res.end(buf.slice(off)); off = buf.length; return; }   /* the server recovered */
        res.write(buf.slice(off, off += state.slow));
      }, 50);
      return;
    }
    return fs.createReadStream(f, { start: s, end: e }).pipe(res);
  }
  res.statusCode = 404; res.end('nf ' + p);
}

exports.state = state;
exports.start = function (port) {
  return new Promise(function (ok) { var srv = http.createServer(handle); srv.listen(port, '127.0.0.1', function () { ok(srv); }); });
};
if (require.main === module) exports.start(8765).then(function () { console.log('mock up on 8765'); });
