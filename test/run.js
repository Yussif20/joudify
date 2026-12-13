/* End-to-end tests: starts the mock server, launches the real Electron app
   with a throw-away profile and drives it with the keyboard and mouse.
   Run all: npm test      Run some: node test/run.js hls search */
const { _electron } = require('playwright-core');
const fs = require('fs'), os = require('os'), path = require('path');
const mock = require('./mock');
const ROOT = path.join(__dirname, '..');
const SERVER = '127.0.0.1:8765';
let failed = [], current = '';

function check(name, cond) {
  console.log((cond ? '  PASS ' : '  FAIL ') + name);
  if (!cond) failed.push(current + ': ' + name);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launch(dir, extraEnv) {
  dir = dir || fs.mkdtempSync(path.join(os.tmpdir(), 'iptv-test-'));
  // IPTV_EXE=path\to\exe tests a packaged build instead of the source tree
  const exe = process.env.IPTV_EXE;
  const app = await _electron.launch({ executablePath: exe || undefined, args: exe ? [] : [ROOT], env: Object.assign({}, process.env, { IPTV_TEST: '1', IPTV_USER_DATA: dir }, extraEnv || {}) });
  const pg = await app.firstWindow();
  pg.on('pageerror', (e) => { console.log('  PAGEERROR ' + e.message); failed.push(current + ': page error ' + e.message); });
  const errors = [];
  pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
  const keys = async (...ks) => { for (const k of ks) { await pg.keyboard.press(k); await sleep(40); } };
  const playing = (min) => pg.waitForFunction((m) => document.getElementById('video').currentTime > m, min || 0.5, { timeout: 20000 }).then(() => true, () => false);
  const shot = (name) => { fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true }); return pg.screenshot({ path: path.join(__dirname, 'out', name + '.png') }); };
  const tab = async (n) => { for (let i = 0; i < 8 && !(await pg.evaluate(() => window.IPTV.ui.screen === 'main' && window.IPTV.ui.zone === 'tabs')); i++) { await pg.keyboard.press('Escape'); await sleep(120); } if (typeof n === 'string') n = await pg.evaluate((id) => window.IPTV.TABS.map((x) => x.id).indexOf(id), n); const rtl = await pg.evaluate(() => !!window.IPTV.rtl); for (let i = 0; i < 8; i++) await pg.keyboard.press(rtl ? 'ArrowRight' : 'ArrowLeft'); for (let i = 0; i < n; i++) await pg.keyboard.press(rtl ? 'ArrowLeft' : 'ArrowRight'); await sleep(150); };
  return { app, pg, dir, keys, playing, errors, shot, tab, text: (sel) => pg.innerText(sel), ev: (f, a) => pg.evaluate(f, a), close: () => app.close() };
}
async function login(t, user, pass) {
  await t.pg.waitForSelector('#login:not(.hidden)');
  await t.pg.waitForFunction(() => document.getElementById('loginMsg').textContent.indexOf('Connecting') < 0);
  await t.pg.fill('#fServer', SERVER); await t.pg.fill('#fUser', user || 'user'); await t.pg.fill('#fPass', pass || 'p@ss/1');
  await t.pg.click('[data-f=go]');
  await t.pg.waitForSelector('#items .row');
}

// Open a row of a list that may be longer than the window: reach it with the keyboard.
async function openRow(t, txt) {
  if (await t.ev(() => window.IPTV.ui.zone === 'tabs')) await t.keys('ArrowDown');
  const [sel, idx] = await t.ev((x) => [window.IPTV.V.viewState().itemSel, window.IPTV.V.viewItems().map((r) => r.n).findIndex((n) => n.indexOf(x) >= 0)], txt);
  if (idx < 0) throw new Error('no row ' + txt);
  for (let i = 0; i < Math.abs(idx - sel); i++) await t.keys(idx > sel ? 'ArrowDown' : 'ArrowUp');
  await t.keys('Enter'); await sleep(150);
}

const tests = {};

tests.hls = async () => {
  mock.state.mode = 'hls';
  const t = await launch(); await login(t);
  check('PC hints', (await t.text('#hint')).includes('F11'));
  await t.keys('ArrowDown', 'ArrowDown', 'h');
  check('H hides category', !(await t.text('#cats')).includes('Category 1\n'));
  await t.keys('ArrowRight', 'f');
  check('F adds favorite', await t.pg.locator('#items .star').count() === 1);
  await t.keys('Enter'); await t.pg.waitForSelector('#player:not(.hidden)');
  check('live plays through hls.js', await t.playing() && (await t.pg.evaluate(() => document.getElementById('video').src)).startsWith('blob:'));
  const t1 = await t.text('#osdTitle'); await t.keys('ArrowUp'); await sleep(300);
  check('zap changes channel', await t.text('#osdTitle') !== t1);
  check('plays after zap', await t.playing());
  await t.keys('Backspace'); await t.pg.waitForSelector('#main:not(.hidden)'); check('Backspace goes back', true);
  await t.close();
};

tests.movie = async () => {
  const t = await launch(); await login(t);
  await t.keys('ArrowRight');
  await t.pg.waitForFunction(() => document.getElementById('itemsHead').textContent.indexOf('30') >= 0);
  await t.keys('ArrowDown', 'ArrowRight');
  await t.pg.waitForFunction(() => { const e = document.querySelector('#itemsHead .hinfo'); return e && e.textContent.indexOf('Plot of movie') >= 0; });
  check('the selected movie is described next to the list title after a short rest', /2021.*01:32:00.*7\.5.*Action/.test(await t.text('#itemsHead .hinfo')));
  const hits = mock.state.hits.get_vod_info;
  await t.keys('ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft'); await sleep(900);
  check('moving quickly asks for nothing; coming back uses what is known', mock.state.hits.get_vod_info === hits && (await t.text('#itemsHead .hinfo')).includes('Plot of movie'));
  await t.keys('Enter'); await t.pg.waitForSelector('.detail'); await t.pg.waitForSelector('#backImg.on');
  check('backdrop behind the movie page', await t.pg.isVisible('#backdrop'));
  const tr = await t.ev(() => window.IPTV.ui.sub.info.trailer);
  check('trailer button only on a movie that has a trailer', (await t.text('.dbtns')).includes('Trailer') === !!tr);
  if (!tr) { await t.keys('Escape', 'ArrowRight', 'Enter'); await t.pg.waitForSelector('.detail'); await t.pg.waitForFunction(() => document.querySelector('.dbtns').textContent.indexOf('Trailer') >= 0); }
  await t.keys('End', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter'); await sleep(200);   // Trailer is the last button
  check('the Trailer button asks for that trailer', await t.ev(() => window.IPTV.trailerShown === 'Dn-rdKa2QYc'));
  await t.ev(() => { window.IPTV.trailerShown = ''; }); await t.keys('t'); await sleep(150);
  check('T opens it too', await t.ev(() => window.IPTV.trailerShown === 'Dn-rdKa2QYc'));
  check('the main process refuses anything that is not a video id', await t.ev(() => window.pcBridge.trailer('https://evil.example/x')) === false);
  await t.keys('ArrowLeft');
  await t.shot('movie-backdrop');
  await t.keys('Escape'); await sleep(150);
  check('backdrop goes when the page is left', !(await t.pg.isVisible('#backdrop')));
  await t.keys('Enter'); await t.pg.waitForSelector('.detail'); await t.keys('Enter');
  check('movie plays', await t.playing(0.3));
  await t.keys(' ');
  check('Space pauses movie', await t.pg.evaluate(() => document.getElementById('video').paused));
  await t.keys('Escape'); await t.pg.waitForSelector('#main:not(.hidden)');
  await t.close();
};

tests.search = async () => {
  const t = await launch(); await login(t);
  await t.keys('ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'Enter');
  await t.pg.keyboard.type('channel 1'); await sleep(900);
  check('typing h/f in search does not trigger shortcuts', await t.pg.inputValue('#q') === 'channel 1' && await t.pg.locator('#items .cell').count() > 0);
  await t.keys('Enter', 'f'); await sleep(150);
  check('search results are posters and F adds a favorite', await t.pg.locator('#items .cell.sel .cstar').count() === 1 && await t.pg.inputValue('#q') === 'channel 1');
  await t.keys('ArrowRight', 'ArrowDown'); check('2D navigation in search results', (await t.text('#items .cell.sel')).includes('Channel 19'));
  await t.pg.click('#items .cell >> nth=3', { button: 'right' }); await sleep(150);
  check('right-click adds a favorite without opening', await t.pg.locator('#items .cstar').count() === 2 && await t.pg.isVisible('#main'));
  await t.pg.hover('#items .cell >> nth=5'); await t.shot('search');
  await t.pg.click('#items .cell >> nth=5 >> .favb'); await sleep(150);
  check('star on a poster adds a favorite without opening', await t.pg.locator('#items .cstar').count() === 3 && await t.pg.isVisible('#main'));
  await t.pg.click('#items .cell >> nth=5 >> .favb'); await sleep(150);
  await t.pg.fill('#q', 'test show'); await sleep(700); await t.pg.click('#items .cell >> nth=0'); await t.pg.waitForSelector('#strip.tall');
  await t.pg.click('#items .row >> nth=0'); await t.playing(0.3); await t.keys('f'); await sleep(200);
  check('F while watching an episode favorites the series', (await t.text('#toast')).includes('Series added') && await t.pg.locator('#osdTitle .star').count() === 1);
  await t.keys('Escape'); await t.tab('live'); await t.pg.click('#items .row >> nth=4'); await t.playing();
  await t.pg.mouse.move(300, 300); await t.pg.mouse.move(310, 310); await sleep(350); await t.pg.click('[data-a=fav]'); await sleep(200);
  check('Favorite button in the player', (await t.text('[data-a=fav]')).includes('In favorites'));
  await t.keys('Escape'); await t.tab('fav'); await t.keys('ArrowDown'); await sleep(200);
  const favs = await t.text('#items');
  check('favorites list has all four, shown as posters', ['Channel 1', 'Test Show', 'Series', 'Live'].every((x) => favs.includes(x)) && await t.pg.locator('#items .cell').count() === 4);
  await t.keys('ArrowDown', 'ArrowDown'); await sleep(150);
  check('Live TV filter in favorites stays a list', await t.pg.locator('#items .row').count() === 3 && await t.pg.locator('#items .cell').count() === 0);
  await t.close();
};

tests.ts = async () => {
  mock.state.mode = 'ts';
  const t = await launch(); await login(t);
  await t.keys('ArrowDown', 'ArrowRight', 'Enter');
  check('falls back to MPEG-TS through mpegts.js', await t.playing());
  mock.state.mode = 'hls';
  await t.close();
};


tests.infra = async () => {
  const t = await launch(); await login(t);
  check('lists are parsed in a worker', await t.ev(() => window.IPTV.usesWorker()));
  check('no console errors (CSP etc.)', t.errors.length === 0); if (t.errors.length) console.log('   ', t.errors.slice(0, 3));
  await sleep(300);
  const bin = fs.readFileSync(path.join(t.dir, 'accounts.bin'));
  check('saved account file is encrypted', bin[0] === 1 && bin.indexOf('p@ss/1') < 0 && bin.indexOf('127.0.0.1') < 0);
  check('no password in localStorage', !(await t.ev(() => JSON.stringify(localStorage))).includes('p@ss'));
  check('password field is masked', await t.ev(() => document.getElementById('fPass').type) === 'password');
  await t.close();
};

tests.cache = async () => {
  const t = await launch(); await login(t);
  await t.keys('ArrowDown', 'ArrowRight', 'Enter'); check('plays', await t.playing());
  await t.keys('Escape'); await sleep(500); await t.close();
  const before = mock.state.hits.get_live_streams;
  const t2 = await launch(t.dir);
  await t2.pg.waitForSelector('#player:not(.hidden)', { timeout: 15000 });
  check('second start logs in and re-opens the last channel', await t2.playing());
  await t2.keys('Escape'); await t2.pg.waitForSelector('#items .row');
  check('second start uses the saved list (no new download)', mock.state.hits.get_live_streams === before);
  await t2.close();
};

tests.race = async () => {
  mock.state.delay = 1500;
  const t = await launch();
  await t.pg.waitForSelector('#login:not(.hidden)');
  await t.pg.fill('#fServer', SERVER); await t.pg.fill('#fUser', 'user'); await t.pg.fill('#fPass', 'p@ss/1'); await t.pg.click('[data-f=go]');
  await t.pg.waitForSelector('#main:not(.hidden)');
  await t.pg.click('#tabs .tab >> text=Settings');              // Settings while the list is still loading
  await t.keys('ArrowDown'); await openRow(t, 'Accounts and playlists'); await t.pg.click('text=Remove the active one');
  await t.pg.waitForSelector('#login:not(.hidden)');
  await t.pg.fill('#fUser', 'user2'); await t.pg.fill('#fPass', 'pass2'); await t.pg.click('[data-f=go]');
  await t.pg.waitForSelector('#items .row', { timeout: 15000 });
  await sleep(1800);
  const txt = await t.text('#items');
  check('log out during load: no crash, new account shows its own list', txt.includes('Other 1') && !txt.includes('Channel'));
  await t.close();
};

tests.accounts = async () => {
  const t = await launch(); await login(t);
  await t.keys('ArrowDown', 'ArrowRight', 'f');
  check('favorite added on account 1', await t.pg.locator('#items .star').count() === 1);
  await t.tab('settings'); await openRow(t, 'Accounts and playlists'); await t.pg.click('text=Add another account');
  await t.pg.waitForSelector('#login:not(.hidden)');
  check('add screen has Cancel', await t.pg.isVisible('[data-f=cancel]'));
  await t.pg.fill('#fServer', SERVER); await t.pg.fill('#fUser', 'user2'); await t.pg.fill('#fPass', 'pass2'); await t.pg.click('[data-f=go]');
  await t.pg.waitForFunction(() => document.getElementById('items').textContent.indexOf('Other 1') >= 0);
  check('second account has its own list and no favorites', await t.pg.locator('#items .star').count() === 0);
  await t.tab('settings'); await openRow(t, 'Accounts and playlists');
  check('both accounts listed', await t.pg.locator('#items .row').count() === 4);
  await t.pg.click('#items .row >> nth=0');
  await t.pg.waitForFunction(() => document.getElementById('items').textContent.indexOf('Channel') >= 0, null, { timeout: 15000 });
  check('switching back restores favorites', await t.pg.locator('#items .star').count() === 1);
  await t.close();
};

tests.retry = async () => {
  const t = await launch(); await login(t); await sleep(300); await t.close();
  mock.state.down = true;
  const t2 = await launch(t.dir);
  await t2.pg.waitForFunction(() => document.getElementById('loginMsg').className === 'err', null, { timeout: 15000 });
  check('offline start shows an error with retry', (await t2.text('#loginMsg')).includes('try again'));
  check('saved password is not put on screen', await t2.pg.inputValue('#fPass') === '');
  mock.state.down = false;
  await t2.keys('Enter');
  await t2.pg.waitForSelector('#items .row', { timeout: 15000 });
  check('Enter retries with the saved password', true);
  await t2.close();
};

tests.recover = async () => {
  const t = await launch(); await login(t);
  await t.keys('ArrowDown', 'ArrowRight', 'Enter'); check('plays', await t.playing(1));
  mock.state.mode = 'dead';
  await t.pg.waitForFunction(() => /Reconnecting|not working/.test(document.getElementById('pmsg').textContent), null, { timeout: 60000 });
  check('a mid-stream drop does not change the saved format', await t.ev(() => window.IPTV.settings.fmt) === 'm3u8');
  await t.pg.waitForFunction(() => /not working/.test(document.getElementById('pmsg').textContent), null, { timeout: 60000 });
  mock.state.mode = 'hls';
  await t.keys('Enter');
  check('OK retries and it plays again', await t.pg.waitForFunction(() => document.getElementById('pmsg').textContent === '' && !document.getElementById('video').paused, null, { timeout: 20000 }).then(() => true, () => false));
  await t.close();
};

tests.numbers = async () => {
  const t = await launch(); await login(t);
  await t.keys('ArrowDown', 'ArrowRight', '4', '2');
  check('number overlay shows', await t.text('#num') === '42');
  await sleep(1800);
  check('list jumps to channel 42', (await t.text('#items .row.sel')).includes('Channel 42'));
  await t.keys('Enter'); await t.pg.waitForSelector('#player:not(.hidden)');
  await t.keys('1', '7', 'Enter'); await sleep(300);
  check('number in player switches channel', (await t.text('#osdTitle')).includes('Channel 17'));
  check('channel 17 plays', await t.playing());
  await t.close();
};

tests.epg = async () => {
  const t = await launch(); await login(t);
  await t.keys('ArrowDown', 'ArrowRight'); await sleep(900);
  const s = await t.text('#strip');
  check('EPG now/next under the list', s.includes('News at 1001') && s.includes('Late Show'));
  await t.shot('live-list');
  await t.keys('Enter'); await t.pg.waitForSelector('#player:not(.hidden)'); await t.playing(); await t.keys('Enter'); await sleep(300);
  check('EPG in the player overlay', (await t.text('#osdEpg')).includes('News at 1001'));
  await t.shot('player-live');
  await t.keys('Escape'); await t.tab('fav'); await t.keys('ArrowDown', 'ArrowDown'); await sleep(200);
  check('recently watched lists the channel', (await t.text('#items')).includes('Channel 1'));
  await t.close();
};

tests.grid = async () => {
  const t = await launch(); await login(t);
  await t.keys('ArrowRight'); await t.pg.waitForSelector('#items .cell');
  check('movies show as a poster grid', await t.pg.locator('#items .cell').count() === 21);
  await t.keys('ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown');
  check('2D navigation', (await t.text('#items .cell.sel')).includes('Movie 10'));
  await t.shot('grid');
  await t.keys('PageDown'); check('page down scrolls the grid', (await t.text('#items .cell.sel')).includes('Movie 30'));
  await t.keys('Home', 'Enter'); await t.pg.waitForSelector('.detail');
  await t.pg.waitForFunction(() => document.querySelector('.dplot').textContent.indexOf('Plot of movie 2001') >= 0);
  check('details show plot and meta', (await t.text('.dmeta')).includes('2021'));
  await t.shot('detail');
  await t.keys('ArrowRight', 'Enter');
  check('favorite from details', (await t.text('.dbtns')).includes('Remove from favorites'));
  await t.keys('ArrowLeft', 'Enter'); check('plays from details', await t.playing(0.3));
  await t.ev(() => { document.getElementById('video').currentTime = 100; }); await sleep(600);
  await t.keys('Escape'); await t.pg.waitForSelector('.detail');
  check('details offer resume after watching', (await t.text('.dbtns')).includes('Resume from 1:4'));
  await t.keys('Enter'); await t.playing(0.3);
  check('resume starts at the saved position', await t.ev(() => document.getElementById('video').currentTime) > 95);
  await t.keys('Escape', 'Escape');
  await t.tab('settings'); await t.pg.click('text=Movies and series view'); await t.tab('vod'); await t.pg.waitForSelector('#items .row');
  check('list view setting', await t.pg.locator('#items .cell').count() === 0 && await t.pg.locator('#items .row').count() === 9);
  await t.close();
};

tests.sizes = async () => {
  const t = await launch(); await login(t);
  const cells = () => t.pg.locator('#items .cell').count();
  const setRow = async (name) => { await t.tab('settings'); await openRow(t, name); };
  await setRow('Posters per row');
  check('posters per row: 6', /Posters per row\s*6/.test(await t.text('#items')));
  await t.tab('vod'); await t.pg.waitForSelector('#items .cell');
  check('6 per row shows 2 rows', await cells() === 12 && await t.ev(() => document.getElementById('items').className === 'grid c6'));
  await setRow('Posters per row'); await setRow('Text size');
  check('text size: Large', await t.ev(() => document.body.classList.contains('text1')));
  await t.tab('vod'); await t.pg.waitForSelector('#items .cell');
  check('5 per row shows 2 rows', await cells() === 10);
  await t.shot('pc-grid5-large');
  await setRow('Posters per row'); await setRow('Posters per row'); await t.tab('vod'); await t.pg.waitForSelector('#items .cell');
  check('3 per row shows 1 row', await cells() === 3);
  await setRow('Posters per row'); await setRow('Text size'); await setRow('Text size');
  await t.tab('vod'); await t.pg.waitForSelector('#items .cell');
  check('back to 7 per row in 3 rows, normal text', await cells() === 21 && await t.ev(() => document.getElementById('items').className === 'grid' && !/text[12]/.test(document.body.className)));
  await t.close();
  const t2 = await launch(t.dir); await t2.pg.waitForSelector('#items .row');
  check('choice survives a restart', await t2.ev(() => window.IPTV.settings.cols === 7 && window.IPTV.settings.text === 0));
  check('no console errors', t.errors.length === 0 && t2.errors.length === 0);
  await t2.close();
};

tests.series = async () => {
  const t = await launch(); await login(t);
  await t.keys('ArrowRight', 'ArrowRight'); await t.pg.waitForSelector('#items .cell');
  await t.keys('ArrowDown', 'ArrowRight'); await sleep(150);
  check('the selected series is described next to the list title, straight from the list', /2020.*8\.1.*Comedy[\s\S]*A show about tests/.test(await t.text('#itemsHead .hinfo')));
  check('no backdrop while browsing', !(await t.pg.isVisible('#backdrop')));
  await t.shot('series-grid-info');
  await t.keys('Enter');
  check('series description is on the page before the episodes arrive', await t.ev(() => !!window.IPTV.ui.sub.info && window.IPTV.ui.sub.info.plot === 'A show about tests.'));
  await t.pg.waitForSelector('#items .row');
  await t.pg.waitForSelector('#backImg.on');
  check('backdrop behind the episode list', await t.pg.isVisible('#backdrop') && /back300/.test(await t.ev(() => document.getElementById('backImg').src)));
  check('episode rows have a thumbnail and a duration', /ep9001/.test(await t.ev(() => document.querySelector('#items .row.ep img').src)) && (await t.text('#items .row >> nth=0')).includes('40m') && (await t.text('#items .row >> nth=1')).includes('1h 1m'));
  check('an episode without a thumbnail keeps the same row shape', await t.pg.locator('#items .row.ep').count() === 3 && await t.pg.locator('#items .row.ep .noimg').count() === 2);
  check('series page has a Trailer button, id taken from an address', (await t.text('#strip')).includes('Trailer') && await t.ev(() => window.IPTV.ui.sub.info.trailer === 'abcDEF_1234'));
  await t.pg.click('#strip [data-trailer]'); await sleep(150);
  check('clicking it asks for the trailer', await t.ev(() => window.IPTV.trailerShown === 'abcDEF_1234'));
  check('episodes listed', await t.pg.locator('#items .row').count() === 3);
  check('seasons in the left pane', (await t.text('#cats')).includes('Season 2'));
  check('series info strip', (await t.text('#strip')).includes('A show about tests'));
  await t.shot('series');
  await t.keys('ArrowDown'); await sleep(100);
  check('the selected episode\'s own description replaces the series one', (await t.text('#strip')).includes('The second episode'));
  check('thumbnail, duration and description stay out of saved data', await t.ev(() => { const A = window.IPTV, c = A.itemCopy(A.ui.sub.items[1]); return !c.th && !c.d && !c.p; }));
  await t.keys('ArrowUp'); await sleep(100);
  await t.keys('ArrowLeft', 'ArrowDown', 'ArrowDown'); check('season filter', await t.pg.locator('#items .row').count() === 1);
  await t.keys('ArrowUp', 'ArrowRight', 'Enter'); check('episode plays', await t.playing(0.3));
  check('episode title shows the series', (await t.text('#osdTitle')).includes('Test Show'));
  await t.keys('Escape'); await t.pg.waitForSelector('#strip.tall');
  await t.pg.click('#strip .sfav'); await sleep(150);
  check('series page has a favorite button', (await t.text('#strip .sfav')).includes('In favorites'));
  await t.pg.click('#strip .sfav'); await sleep(150);
  check('and it removes again', (await t.text('#strip .sfav')).includes('Add series'));
  await t.shot('series-fav');
  await t.ev(() => { const r = window.IPTV.user.recent; for (let i = 0; i < r.length; i++) delete r[i].sr; });   // as saved by the previous version
  await t.tab('fav'); await t.keys('ArrowDown', 'ArrowDown', 'ArrowRight', 'Enter'); await t.playing(0.3); await t.keys('f'); await sleep(600);
  check('F on an old recently-watched episode still favorites the series', (await t.text('#toast')).includes('Series added') && await t.pg.locator('#osdTitle .star').count() === 1);
  await t.keys('Escape'); await t.tab('series'); await t.pg.waitForSelector('#items .cell');
  check('back returns to the series grid', true);
  await t.close();
};

tests.m3u = async () => {
  const t = await launch();
  await t.pg.waitForSelector('#login:not(.hidden)');
  await t.pg.click('[data-f=type]');
  await t.pg.fill('#fUrl', 'http://' + SERVER + '/list.m3u'); await t.pg.click('[data-f=go]');
  await t.pg.waitForSelector('#items .row');
  check('M3U channels and groups', (await t.text('#items')).includes('List Channel 1') && (await t.text('#cats')).includes('Sports'));
  check('no EPG strip for playlists', !(await t.pg.isVisible('#strip')));
  await t.keys('ArrowDown', 'ArrowRight', 'Enter'); check('M3U channel plays', await t.playing());
  await t.keys('Escape'); await t.tab('vod'); await t.pg.waitForSelector('#items .cell');
  check('M3U movies', await t.pg.locator('#items .cell').count() === 3);
  await t.keys('ArrowDown', 'ArrowRight', 'Enter'); check('M3U movie plays directly', await t.playing(0.3));
  await t.keys('Escape'); await t.close();
  const t2 = await launch(); await t2.pg.waitForSelector('#login:not(.hidden)'); await t2.pg.click('[data-f=type]');
  const f = path.join(t2.dir, 'my.m3u'); fs.writeFileSync(f, '#EXTM3U\n#EXTINF:-1 group-title="G, one",File, Channel\nhttp://' + SERVER + '/live/user/p%40ss%2F1/1001.m3u8\n');
  await t2.pg.setInputFiles('#fFile', f); await sleep(300); await t2.pg.click('[data-f=go]');
  await t2.pg.waitForSelector('#items .row');
  check('M3U from a file (name with comma)', (await t2.text('#items')).includes('File, Channel'));
  await t2.close();
};

tests.mouse = async () => {
  const t = await launch(); await login(t);
  await t.pg.click('#items .row >> nth=2'); await t.pg.waitForSelector('#player:not(.hidden)');
  check('one click opens a channel', await t.playing());
  // waits rather than sleeps: the real mouse passing over the test window wakes the overlay
  check('overlay hides when idle', await t.pg.waitForFunction(() => document.getElementById('osd').classList.contains('hidden'), null, { timeout: 25000 }).then(() => true, () => false));
  await t.pg.mouse.move(300, 300); await t.pg.mouse.move(320, 320); await sleep(350);
  check('mouse move shows the overlay', await t.pg.isVisible('#osd'));
  await t.pg.click('[data-a=mute]'); check('mute button', await t.ev(() => document.getElementById('video').muted));
  const vb = await t.pg.locator('#vol').boundingBox();
  await t.pg.mouse.click(vb.x + vb.width * 0.5, vb.y + vb.height / 2);
  check('volume bar click', Math.abs(await t.ev(() => document.getElementById('video').volume) - 0.5) < 0.06 && !(await t.ev(() => document.getElementById('video').muted)));
  await t.pg.click('[data-a=aspect]'); check('picture mode button', await t.ev(() => document.getElementById('video').className) === 'a-fill');
  await t.pg.click('[data-a=next]'); await sleep(300); check('CH + button', (await t.text('#osdTitle')).includes('Channel 4'));
  await t.pg.click('[data-a=audio]'); await sleep(200); check('audio button with one track shows a notice', (await t.text('#toast')).includes('no other audio'));
  await t.pg.click('[data-a=full]'); await sleep(700);
  check('full screen button', await t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen()));
  await t.keys('Escape'); await sleep(700);
  check('Esc leaves full screen first, player stays', !(await t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen())) && await t.pg.isVisible('#player'));
  await t.keys('Escape'); await t.tab('vod'); await t.pg.waitForSelector('#items .cell');
  await t.pg.click('#items .cell >> nth=1'); await t.pg.waitForSelector('.detail'); await t.pg.click('.dbtn >> nth=0');
  await t.playing(0.3); await t.pg.mouse.move(400, 300); await sleep(350);
  const bb = await t.pg.locator('#barTrack').boundingBox();
  await t.pg.mouse.click(bb.x + bb.width * 0.5, bb.y + bb.height / 2); await sleep(500);
  const ct = await t.ev(() => document.getElementById('video').currentTime);
  check('seek bar click jumps to the middle', ct > 90 && ct < 110);
  await t.shot('player-movie');
  await t.close();
};

tests.tracks = async () => {
  mock.state.mode = 'multi';
  const t = await launch(); await login(t);
  await t.keys('ArrowDown', 'ArrowRight', 'Enter'); check('multi-track stream plays', await t.playing());
  await t.keys('a'); await t.pg.waitForSelector('#pmenu:not(.hidden)');
  const m = await t.text('#pmenu');
  check('audio menu lists both tracks', m.includes('English') && m.includes('Arabic'));
  await t.shot('audio-menu');
  await t.keys('ArrowDown', 'Enter'); await sleep(800);
  check('menu closes after choosing', !(await t.pg.isVisible('#pmenu')));
  await t.keys('a'); await t.pg.waitForSelector('#pmenu:not(.hidden)');
  check('second audio track is now the active one', (await t.text('#pmenu .row.sel')).includes('Arabic') && (await t.text('#pmenu .row.sel')).includes('\u2713'));
  await t.keys('Escape'); check('Esc closes the menu, not the player', await t.pg.isVisible('#player') && !(await t.pg.isVisible('#pmenu')));
  const before = await t.ev(() => document.getElementById('video').currentTime); await sleep(1500);
  check('still playing after the audio switch', await t.ev(() => document.getElementById('video').currentTime) > before);
  await t.keys('s'); await t.pg.waitForSelector('#pmenu:not(.hidden)');
  check('subtitle menu has Off and the track', (await t.text('#pmenu')).includes('Off') && (await t.text('#pmenu')).includes('English'));
  await t.keys('ArrowDown', 'Enter');
  const showing = () => t.ev(() => { const l = document.getElementById('video').textTracks; let n = 0; for (let i = 0; i < l.length; i++) if (l[i].mode === 'showing') n++; return n; });
  check('subtitles turn on', await t.pg.waitForFunction(() => { const l = document.getElementById('video').textTracks; for (let i = 0; i < l.length; i++) if (l[i].mode === 'showing') return true; return false; }, null, { timeout: 8000 }).then(() => true, () => false));
  await t.pg.mouse.move(300, 300); await t.pg.mouse.move(310, 310); await sleep(350);
  await t.pg.click('[data-a=subs]'); await t.pg.waitForSelector('#pmenu:not(.hidden)'); await t.pg.click('#pmenu .row >> nth=0'); await sleep(500);
  check('subtitles turn off from the mouse menu', await showing() === 0);
  await t.close();
};

tests.profiles = async () => {
  mock.state.mode = 'hls';
  let t = await launch(); await login(t);
  const tabs = () => t.text('#tabs');
  // settings rows can be below the visible window, so reach them with the keyboard
  const row = async (txt) => {
    if (await t.ev(() => window.IPTV.ui.zone === 'tabs')) await t.keys('ArrowDown');
    const [sel, idx] = await t.ev((x) => [window.IPTV.V.viewState().itemSel, window.IPTV.V.viewItems().map((r) => r.n).findIndex((n) => n.indexOf(x) >= 0)], txt);
    if (idx < 0) throw new Error('no row ' + txt);
    for (let i = 0; i < Math.abs(idx - sel); i++) await t.keys(idx > sel ? 'ArrowDown' : 'ArrowUp');
    await t.keys('Enter'); await sleep(150);
  };
  check('no kid icons and no profile button before a kid profile exists', await t.pg.locator('.kidb').count() === 0 && !(await t.pg.isVisible('#profBtn')));
  await t.tab('settings'); await row('Profiles'); await row('Add a kid profile');
  await t.pg.waitForSelector('#prompt:not(.hidden)'); await t.pg.keyboard.type('Lina'); await t.keys('Enter'); await sleep(200);
  check('kid profile created and opened', (await t.text('#itemsHead')).includes('Lina') && await t.ev(() => window.IPTV.kids().length) === 1);
  await row('Daily screen time'); await sleep(150);
  check('screen time limit set to 30 min', (await t.text('#items')).includes('30 min'));
  await t.shot('profile-edit');
  await t.keys('Escape'); await sleep(150);
  check('Back returns to the profile list', (await t.text('#items')).includes('Lina') && (await t.text('#items')).includes('Add a profile'));
  check('profile button appears', await t.pg.isVisible('#profBtn'));
  // choose what she sees: one channel, one movie category, one series
  await t.tab('live'); await t.keys('ArrowDown', 'ArrowRight', 'k'); await sleep(200);
  check('K adds a channel to the kid profile', await t.pg.locator('#items .kidb.on').count() === 1 && (await t.text('#toast')).includes('Lina'));
  await t.tab('vod'); await t.pg.waitForFunction(() => document.getElementById('itemsHead').textContent.indexOf('30') >= 0);
  await t.keys('ArrowDown', 'ArrowDown', 'k'); await sleep(200);
  check('K on a category allows the whole category', await t.pg.locator('#cats .kidb.on').count() === 1);
  await t.tab('series'); await t.pg.waitForSelector('#items .cell, #items .row'); await t.keys('ArrowDown', 'ArrowRight', 'k'); await sleep(200);
  check('K adds a series', await t.pg.locator('#items .kidb.on').count() === 1);
  await t.shot('kid-marks');
  // switch to her
  await t.pg.click('#profBtn'); await t.pg.waitForSelector('#profiles:not(.hidden)'); await t.shot('profiles');
  check('profile screen shows both', await t.pg.locator('#profCards .pcard').count() === 2);
  await t.keys('ArrowRight', 'Enter'); await t.pg.waitForSelector('#items.kidgrid .cell');
  await t.pg.waitForFunction(() => document.querySelectorAll('#items .cell').length > 2);
  const tb = await tabs();
  check('kid tabs only', tb.includes('My shows') && tb.includes('Continue watching') && !tb.includes('Settings') && !tb.includes('Search') && !tb.includes('Live'));
  const all = await t.ev(() => window.IPTV.V.viewItems().map((x) => x.t + ':' + x.n));
  check('kid sees the channel, the series and the category movies only', all.filter((x) => x.indexOf('live:') === 0).length === 1 && all.filter((x) => x.indexOf('series:') === 0).length === 1 && all.filter((x) => x.indexOf('vod:') === 0).length > 0 && all.filter((x) => x.indexOf('vod:') === 0).length < 30);
  check('no left pane, no favorite stars', !(await t.pg.isVisible('#left')) && await t.pg.locator('#items .favb').count() === 0);
  await t.shot('kid');
  await t.keys('ArrowDown'); await t.keys('f', 'h', '5'); await sleep(200);
  check('favorite, hide and number keys do nothing for a kid', await t.ev(() => window.IPTV.user.favs.length) === 0 && !(await t.pg.isVisible('#num')));
  await t.keys('Enter'); await t.pg.waitForSelector('#player:not(.hidden)');
  check('kid plays an item', await t.playing());
  await t.pg.mouse.move(300, 300); await t.pg.mouse.move(320, 320); await sleep(350);
  check('player has no Favorite / VLC buttons for a kid', await t.pg.locator('[data-a=fav]').count() === 0 && await t.pg.locator('[data-a=ext]').count() === 0);
  await t.keys('Escape'); await t.pg.waitForSelector('#main:not(.hidden)');
  await t.tab('kcont'); await sleep(200);
  check('Continue watching has what she watched', await t.pg.locator('#items .cell').count() === 1);
  // screen time
  await t.tab('kshows');
  check('hint shows time left', (await t.text('#hint')).includes('Time left today'));
  await t.ev(() => window.IPTV.tickUsage(1785));
  await t.keys('ArrowDown', 'Enter'); await t.pg.waitForSelector('#player:not(.hidden)'); await t.playing();
  check('playback stops when the time is used up', await t.pg.waitForSelector('#timeup:not(.hidden)', { timeout: 30000 }).then(() => true, () => false) && !(await t.pg.isVisible('#player')));
  await t.shot('timeup');
  await t.keys('Enter'); await t.pg.waitForSelector('#profiles:not(.hidden)'); await t.keys('Enter'); await t.pg.waitForSelector('#items .cell');
  await t.keys('ArrowDown', 'Enter'); await sleep(300);
  check('cannot start another video after the limit', await t.pg.isVisible('#timeup') && !(await t.pg.isVisible('#player')));
  await t.keys('Enter'); await t.keys('ArrowLeft', 'Enter'); await t.pg.waitForSelector('#items .row');
  check('back in the parent profile', (await tabs()).includes('Settings') && await t.ev(() => !window.IPTV.isKid()));
  await t.tab('settings'); await row('Profiles'); await row('Lina'); await row('Add 30 minutes'); await sleep(150);
  check('extra time is added', await t.ev(() => window.IPTV.timeLeft(window.IPTV.kids()[0])) > 1700);
  await row('Start the app in this profile'); await sleep(150);
  await t.close();
  t = await launch(t.dir); await t.pg.waitForSelector('#items.kidgrid .cell');
  check('app starts in the kid profile', (await tabs()).includes('My shows') && await t.ev(() => window.IPTV.isKid()));
  await t.keys('ArrowDown', 'Enter'); await t.pg.waitForSelector('#player:not(.hidden)');
  check('she can watch again after extra time', await t.playing());
  await t.keys('Escape'); await t.pg.waitForSelector('#main:not(.hidden)');
  await t.pg.click('#tabs .tab >> text=Switch profile'); await t.pg.waitForSelector('#profiles:not(.hidden)');
  await t.keys('ArrowLeft', 'Enter'); await t.pg.waitForSelector('#items .row');
  check('Switch profile tab leads back to the parent', await t.ev(() => !window.IPTV.isKid()));
  // unmark and delete
  await t.tab('live'); await t.keys('ArrowDown', 'ArrowRight', 'k'); await sleep(200);
  check('K again removes the channel', await t.pg.locator('#items .kidb.on').count() === 0);
  await t.tab('settings'); await row('Profiles'); await row('Lina'); await row('Delete this profile'); await sleep(200);
  check('profile deleted', await t.ev(() => window.IPTV.profiles.list.length) === 1 && !(await t.pg.isVisible('#profBtn')));
  check('no console errors', t.errors.length === 0);
  await t.close();
};

tests.downloads = async () => {
  mock.state.mode = 'hls'; mock.state.slow = 0; mock.state.ranges = []; mock.state.posters = true;
  const dld = fs.mkdtempSync(path.join(os.tmpdir(), 'iptv-dl-'));
  process.env.IPTV_DL_DIR = dld;
  const size = fs.statSync(path.join(__dirname, 'sample.webm')).size;
  const files = () => { const out = []; const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else out.push(f); } }; walk(dld); return out; };
  let t = await launch(); await login(t);
  const recs = () => t.ev(() => window.pcBridge.dl.list().then((s) => s));
  const waitDone = (n) => t.pg.waitForFunction((n) => window.pcBridge.dl.list().then((s) => s.items.filter((x) => x.state === 'done').length === n), n, { timeout: 30000 }).then(() => true, () => false);
  check('Downloads tab exists', (await t.text('#tabs')).includes('Downloads'));
  // a movie, from its page
  await t.tab('vod'); await t.pg.waitForFunction(() => document.getElementById('itemsHead').textContent.indexOf('30') >= 0);
  await t.keys('ArrowDown', 'ArrowRight', 'Enter'); await t.pg.waitForSelector('.detail');
  check('movie page has a Download button', (await t.text('#items')).includes('Download'));
  await t.keys('d');
  check('movie downloads', await waitDone(1) && files().length === 1 && /^Movie 1 \[d\w+\]\.webm$/.test(files()[0]) && fs.statSync(path.join(dld, files()[0])).size === size);
  await t.pg.waitForFunction(() => document.getElementById('items').textContent.indexOf('Downloaded') >= 0);
  check('the index does not hold the stream address', !/p@ss|p%40ss|\/movie\/|player_api/.test(fs.readFileSync(path.join(t.dir, 'downloads.json'), 'utf8').replace(/"path":"[^"]*"/g, '')));   // (a poster address may be there, a stream address never)
  mock.state.down = true;
  await t.keys('Enter'); await t.pg.waitForSelector('#player:not(.hidden)');
  check('plays the local copy with the server down', await t.playing(0.3) && (await t.ev(() => document.getElementById('video').currentSrc)).startsWith('iptv-file://'));
  await t.ev(() => { const v = document.getElementById('video'); v.currentTime = v.duration * 0.7; });
  check('seeking works in a local file', await t.pg.waitForFunction(() => { const v = document.getElementById('video'); return v.currentTime > v.duration * 0.7 && !v.seeking; }, null, { timeout: 10000 }).then(() => true, () => false));
  await t.keys('Escape'); await t.pg.waitForSelector('#main:not(.hidden)'); mock.state.down = false;
  // a whole series
  await t.tab('series'); await t.pg.waitForSelector('#items .cell'); await t.pg.click('#items .cell >> nth=0'); await t.pg.waitForSelector('#strip [data-dls]');
  await t.pg.click('#strip [data-dls]'); await sleep(200);
  check('Download all episodes queues three', (await t.text('#toast')).includes('3 episodes'));
  check('episodes download one after another', await waitDone(4) && files().length === 4);
  await t.pg.waitForFunction(() => document.querySelectorAll('#items .dlb.st-done').length === 3);
  await t.shot('dl-episodes');
  // slow download: paused while watching, pause / resume by hand
  mock.state.slow = Math.ceil(size / 400);
  await t.tab('vod'); await t.keys('ArrowDown', 'ArrowRight', 'ArrowRight', 'd');
  const active = () => t.pg.waitForFunction(() => window.pcBridge.dl.list().then((s) => s.items.some((x) => x.state === 'active' && x.got > 0)), null, { timeout: 15000 }).then(() => true, () => false);
  check('D on a poster starts a download', await active());
  await t.tab('live'); await t.pg.click('#items .row >> nth=2'); await t.playing();
  let s;
  check('downloads wait while a stream is playing', await t.pg.waitForFunction(() => window.pcBridge.dl.list().then((s) => s.hold && s.items[4].state === 'queued'), null, { timeout: 5000 }).then(() => true, () => false));
  await t.keys('Escape'); await t.pg.waitForSelector('#main:not(.hidden)');
  check('download continues after playback', await active());
  await t.tab('dl'); await t.pg.waitForFunction(() => document.querySelectorAll('#items .cell').length === 3);
  check('Downloads tab: one poster per movie and one for the series, newest first', (await t.text('#itemsHead')).includes('free space') && (await t.text('#items .cell >> nth=0')).includes('Movie 2') && (await t.text('#items .cell >> nth=1')).includes('Test Show') && (await t.text('#items .cell >> nth=2')).includes('Movie 1'));
  check('the series tile counts its episodes, the running download shows progress', /3 episodes/.test(await t.text('#items .cell >> nth=1 >> .dlst')) && /\u2193|Waiting/.test(await t.text('#items .cell >> nth=0 >> .dlst')));
  s = await recs();
  await t.pg.waitForFunction(() => { const i = document.querySelector('#items .cell:nth-child(3) img'); return i && i.naturalWidth > 0; }, null, { timeout: 8000 }).catch(() => {});
  check('posters are kept with the downloads', s.items.every((x) => x.poster === 1) && fs.readdirSync(path.join(t.dir, 'dl-posters')).length === 5 && (await t.ev(() => document.querySelector('#items .cell:nth-child(3) img').src)).startsWith('iptv-file://') && await t.ev(() => document.querySelector('#items .cell:nth-child(3) img').naturalWidth > 0));
  await t.shot('downloads');
  await t.pg.click('#cats .row >> text=In progress'); await sleep(200);
  check('In progress shows only the unfinished one', await t.pg.locator('#items .cell').count() === 1 && (await t.text('#items')).includes('Movie 2'));
  await t.pg.click('#cats .row >> text=Movies'); await sleep(200);
  check('Movies shows the two movies', await t.pg.locator('#items .cell').count() === 2 && !(await t.text('#items')).includes('Test Show'));
  await t.pg.click('#cats .row >> text=Series'); await sleep(200);
  check('Series shows the series', await t.pg.locator('#items .cell').count() === 1 && (await t.text('#items')).includes('Test Show'));
  await t.pg.click('#cats .row >> text=All downloads'); await sleep(200);
  await t.pg.click('#items .cell >> nth=0'); await t.pg.waitForSelector('#pick:not(.hidden)'); await t.keys('Enter'); await sleep(300);
  s = await recs(); const got = s.items[4].got;
  check('pause keeps the partial file', s.items[4].state === 'paused' && got > 0 && files().some((f) => /\.part$/.test(f)) && /Paused/.test(await t.text('#items .cell >> nth=0 >> .dlst')));
  mock.state.slow = 0; mock.state.ranges = [];
  await t.pg.click('#items .cell >> nth=0'); await t.pg.waitForSelector('#pick:not(.hidden)'); await t.keys('Enter');
  check('resume continues from where it stopped', await waitDone(5) && mock.state.ranges.some((r) => +r.split(':')[1] > 0) && !files().some((f) => /\.part$/.test(f)));
  check('resumed file is complete', files().filter((f) => /^Movie 2/.test(f)).length === 1 && fs.statSync(path.join(dld, files().filter((f) => /^Movie 2/.test(f))[0])).size === size);
  // the series: its episodes in order, the next downloaded one plays by itself
  await t.pg.click('#items .cell >> nth=1'); await t.pg.waitForFunction(() => document.querySelectorAll('#items .row').length === 3);
  check('the series opens to its episodes in order', (await t.text('#itemsHead')).includes('Test Show') && /S1 E1/.test(await t.text('#items .row >> nth=0')) && /S1 E3|S2 E1/.test(await t.text('#items .row >> nth=2')));
  await t.shot('dl-series');
  mock.state.down = true;
  await t.pg.click('#items .row >> nth=0'); await t.pg.waitForSelector('#player:not(.hidden)');
  check('an episode plays from the file', await t.playing(0.3) && (await t.ev(() => document.getElementById('video').currentSrc)).startsWith('iptv-file://'));
  // hovering the play bar shows the picture of that moment (downloaded videos only)
  await t.pg.mouse.move(400, 300); await sleep(300);
  const bb = await t.pg.locator('#barTrack').boundingBox();
  await t.pg.mouse.move(bb.x + bb.width * 0.6, bb.y + bb.height / 2); await sleep(200);
  check('hovering the play bar shows a preview picture', await t.pg.waitForFunction(() => { const p = document.getElementById('barPv'), v = document.getElementById('video'); return !p.classList.contains('hidden') && p.videoWidth > 0 && !p.seeking && Math.abs(p.currentTime - v.duration * 0.6) < 2 && p.getBoundingClientRect().width > 50; }, null, { timeout: 8000 }).then(() => true, () => false));
  check('the main video keeps playing where it was', await t.ev(() => { const v = document.getElementById('video'); return !v.paused && v.currentTime < v.duration * 0.3; }));
  await t.shot('seek-preview');
  await t.pg.mouse.move(bb.x + 2, bb.y + bb.height / 2); await sleep(300);
  check('at the edge the preview box stays inside the window', await t.ev(() => document.getElementById('barTip').getBoundingClientRect().left >= 0));
  await t.pg.mouse.move(400, 200);
  const first = await t.ev(() => window.IPTV.player.item.n);
  await t.ev(() => { const v = document.getElementById('video'); v.currentTime = v.duration - 0.3; });
  check('when it ends the next downloaded episode starts', await t.pg.waitForFunction((n) => { const p = window.IPTV.player; return p.active && p.item.n !== n && document.getElementById('video').currentSrc.indexOf('iptv-file://') === 0 && document.getElementById('video').currentTime < 3; }, first, { timeout: 15000 }).then(() => true, () => false) && await t.ev(() => window.IPTV.player.idx === 1 && window.IPTV.player.list.length === 3));
  await t.keys('Escape'); await t.pg.waitForSelector('#main:not(.hidden)'); mock.state.down = false;
  check('Back returns to the episodes', await t.pg.locator('#items .row').count() === 3);
  // delete one episode with the Delete key
  await t.keys('ArrowDown', 'ArrowDown', 'ArrowDown', 'Delete'); await t.pg.waitForSelector('#pick:not(.hidden)'); await t.keys('Enter');
  await t.pg.waitForFunction(() => document.querySelectorAll('#items .row').length === 2);
  check('Delete removes the download and its file', files().length === 4);
  await t.keys('Escape'); await t.pg.waitForFunction(() => document.querySelectorAll('#items .cell').length === 3);
  check('the series tile now counts two', /2 episodes/.test(await t.text('#items .cell >> nth=1 >> .dlst')));
  await t.pg.click('#items .cell >> nth=1'); await t.pg.waitForSelector('#items .row'); await t.keys('Escape'); await sleep(150);
  await t.keys('Delete'); await t.pg.waitForSelector('#pick:not(.hidden)');
  check('Delete on a series tile offers to delete all its episodes', /all its downloaded episodes \(2\)/.test(await t.text('#pick')));
  await t.keys('Escape'); await sleep(150);
  check('and Back keeps them', files().length === 4);
  // kid profile: only downloads of what she may watch
  await t.ev(() => { const A = window.IPTV; A.profiles.list.push({ id: 'pk', name: 'Kid', kid: true, limit: 0 }); A.saveProfiles(); A.loadKidMarks(); A.toggleKid({ cat: '50', type: 'vod' }); A.setProfile(A.profiles.list[1]); });
  await t.pg.waitForSelector('#items.kidgrid .cell'); await t.tab('dl'); await sleep(200);
  check('kid sees only allowed downloads', await t.pg.locator('#items .cell').count() === 1 && (await t.text('#items')).includes('Movie 1'));
  await t.keys('ArrowDown', 'Delete', 'd'); await sleep(200);
  check('kid cannot delete downloads', !(await t.pg.isVisible('#pick')) && files().length === 4);
  await t.close();
  // offline start, in a new session
  mock.state.down = true;
  t = await launch(t.dir); await t.pg.waitForSelector('#profiles:not(.hidden), [data-f=offline]:not(.hidden)');
  check('offline: the retry screen offers the downloads', await t.pg.isVisible('[data-f=offline]'));
  await t.shot('offline-login');
  await t.pg.click('[data-f=offline]'); await t.pg.waitForSelector('#profiles:not(.hidden)'); await t.keys('Enter'); await t.pg.waitForSelector('#items .cell');
  const tb = await t.text('#tabs');
  check('offline: only Downloads', tb.includes('Downloads') && !tb.includes('Live TV') && !tb.includes('Settings') && await t.pg.locator('#items .cell').count() === 4);
  check('offline: the posters still show', await t.pg.waitForFunction(() => { const i = document.querySelector('#items .cell:nth-child(4) img'); return i && i.naturalWidth > 0; }, null, { timeout: 8000 }).then(() => true, () => false));
  await t.shot('dl-offline');
  await t.pg.click('#items .cell >> nth=3'); await t.pg.waitForSelector('#player:not(.hidden)');
  check('offline: a download plays after a restart', await t.playing(0.3));
  await t.keys('Escape'); await t.pg.waitForSelector('#main:not(.hidden)');
  mock.state.down = false;
  await t.pg.click('#items .cell >> nth=0'); await t.pg.waitForFunction(() => document.getElementById('tabs').textContent.indexOf('Live TV') >= 0, null, { timeout: 15000 });
  check('Try to connect again goes back online', await t.ev(() => !window.IPTV.offline));
  check('no console errors', t.errors.length === 0);
  await t.close();
  mock.state.posters = false;
  delete process.env.IPTV_DL_DIR;
};

tests.keys = async () => {
  mock.state.mode = 'hls';
  const t = await launch(); await login(t);
  const tabId = () => t.ev(() => window.IPTV.TABS[window.IPTV.ui.tab].id);
  await t.ev(() => document.fonts.ready.then(() => 1));
  check('bundled fonts are loaded', await t.ev(() => document.fonts.check('16px Outfit') && document.fonts.check('16px Tajawal', 'قناة') && getComputedStyle(document.querySelector('#items .row')).fontFamily.indexOf('Outfit') === 0));
  check('tabs stay on one line', await t.ev(() => { const el = document.querySelectorAll('#tabs .tab'); const last = el[el.length - 1].getBoundingClientRect(); return el[0].offsetHeight < innerHeight * 0.075 && last.right <= document.getElementById('tabs').getBoundingClientRect().right + 1; }));
  await t.ev(() => { window.IPTV.settings.motion = false; window.IPTV.saveSettings(); });
  check('Animations: Off switches motion off', await t.ev(() => document.body.classList.contains('nomotion') && getComputedStyle(document.querySelector('.tab')).transitionDuration === '0s'));
  await t.ev(() => { window.IPTV.settings.motion = true; window.IPTV.saveSettings(); });
  await t.keys('F1'); check('F1 shows the key list', await t.pg.isVisible('#help') && (await t.text('#help')).includes('30 seconds'));
  await t.shot('help');
  await t.keys('ArrowRight'); check('any key closes it without doing anything else', !(await t.pg.isVisible('#help')) && await tabId() === 'live');
  await t.keys('Control+2'); await sleep(150); check('Ctrl+2 opens Movies', await tabId() === 'vod');
  await t.keys('/'); await sleep(150);
  check('/ opens Search with the box focused', await tabId() === 'search' && await t.ev(() => document.activeElement.id) === 'q');
  await t.pg.keyboard.type('a/b?'); check('/ and ? can still be typed in the search box', await t.pg.inputValue('#q') === 'a/b?' && !(await t.pg.isVisible('#help')));
  await t.keys('Control+f'); check('Ctrl+F selects the search text', await t.ev(() => document.activeElement.id === 'q' && window.getSelection().toString() === 'a/b?'));
  // movie
  await t.keys('Control+2'); await t.pg.waitForFunction(() => document.getElementById('itemsHead').textContent.indexOf('30') >= 0);
  await t.keys('ArrowDown', 'ArrowRight', 'Enter'); await t.pg.waitForSelector('.detail'); await t.keys('Enter'); await t.playing(0.3);
  const at = () => t.ev(() => { const v = document.getElementById('video'); return v.currentTime / v.duration; });
  const settle = () => t.pg.waitForFunction(() => !document.getElementById('video').seeking);
  await t.keys('5'); await settle(); const half = await at();
  check('5 jumps to the middle', half > 0.49 && half < 0.56);
  await t.keys(' '); check('Space pauses', await t.ev(() => document.getElementById('video').paused));
  const sec = () => t.ev(() => document.getElementById('video').currentTime);
  let a = await sec(); await t.keys('ArrowRight'); await settle(); let b = await sec();
  check('Right moves 30 seconds forward', Math.abs(b - a - 30) < 1.5);
  await t.keys('ArrowLeft'); await settle(); check('Left moves 30 seconds back', Math.abs(await sec() - a) < 1.5);
  await t.keys('Shift+ArrowRight'); await settle(); check('Shift+Right moves 10 seconds', Math.abs(await sec() - a - 10) < 1.5);
  await t.keys(' '); check('Space continues', await t.ev(() => !document.getElementById('video').paused));
  await t.keys('Home'); await settle(); check('Home starts again', await sec() < 3);
  // the control bar must fit a narrow window
  await t.app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.unmaximize(); w.setSize(700, 620); }); await sleep(500);
  await t.pg.mouse.move(200, 200); await t.pg.mouse.move(230, 230); await sleep(400);
  check('control bar is not cut off in a narrow window', await t.ev(() => { const b = document.querySelectorAll('#ctl [data-a]'), r = b[b.length - 1].getBoundingClientRect(); return r.right <= innerWidth && r.bottom <= innerHeight && r.width > 0; }));
  await t.shot('narrow-bar');
  await t.keys('Escape'); await t.pg.waitForSelector('#main:not(.hidden)');
  // live
  await t.keys('Control+1'); await sleep(200); await t.pg.click('#items .row >> nth=1'); await t.playing();
  await t.keys(' '); await sleep(200);
  check('Space holds a live channel', await t.ev(() => document.getElementById('video').paused) && (await t.text('#pmsg')).includes('Paused'));
  await sleep(1500); await t.keys(' ');
  check('Space again goes back to live', await t.pg.waitForFunction(() => { const v = document.getElementById('video'); return !v.paused && v.currentTime > 0.3 && document.getElementById('pmsg').textContent === ''; }, null, { timeout: 20000 }).then(() => true, () => false));
  await t.keys('Control+7'); await sleep(200);
  check('Ctrl+7 leaves the player for Settings', await t.pg.isVisible('#main') && await tabId() === 'settings');
  check('no console errors', t.errors.length === 0);
  await t.close();
};

tests.resume = async () => {
  mock.state.mode = 'hls';
  let t = await launch(); await login(t);
  const sec = () => t.ev(() => document.getElementById('video').currentTime);
  await t.tab('vod'); await t.pg.waitForFunction(() => document.getElementById('itemsHead').textContent.indexOf('30') >= 0);
  await t.keys('ArrowDown', 'ArrowRight', 'Enter'); await t.pg.waitForSelector('.detail'); await t.keys('Enter'); await t.playing(0.3);
  await t.ev(() => { document.getElementById('video').currentTime = 100; }); await t.pg.waitForFunction(() => !document.getElementById('video').seeking);
  await t.close();                               // closed while watching, no Back
  t = await launch(t.dir); await t.pg.waitForSelector('#player:not(.hidden)');
  check('closing mid-movie: the app reopens it', (await t.text('#osdTitle')).includes('Movie 1'));
  check('and continues where it stopped', await t.pg.waitForFunction(() => document.getElementById('video').currentTime >= 99, null, { timeout: 15000 }).then(() => true, () => false));
  await t.keys('ArrowRight'); await t.pg.waitForFunction(() => { const v = document.getElementById('video'); return !v.seeking && v.currentTime > 125; }); await t.keys(' ');
  await t.keys('Escape'); await t.pg.waitForSelector('#main:not(.hidden)');
  await t.close();                               // left with Back: nothing to reopen
  t = await launch(t.dir); await t.pg.waitForSelector('#items .row'); await sleep(500);
  check('after leaving with Back the app opens normally', !(await t.pg.isVisible('#player')));
  await t.tab('vod'); await t.keys('ArrowDown', 'ArrowRight', 'Enter'); await t.pg.waitForSelector('.detail');
  check('the movie page offers the last position', (await t.text('.dbtns')).includes('Resume from 2:1'));
  // an episode, with the setting off
  await t.tab('series'); await t.pg.waitForSelector('#items .cell'); await t.pg.click('#items .cell >> nth=0'); await t.pg.waitForSelector('#strip.tall');
  await t.pg.click('#items .row >> nth=1'); await t.playing(0.3);
  await t.ev(() => { document.getElementById('video').currentTime = 40; }); await t.pg.waitForFunction(() => !document.getElementById('video').seeking);
  await t.ev(() => { window.IPTV.settings.autoResume = false; window.IPTV.saveSettings(); });
  await t.close();
  t = await launch(t.dir); await t.pg.waitForSelector('#items .row'); await sleep(500);
  check('setting off: the app does not reopen the video', !(await t.pg.isVisible('#player')));
  await t.tab('series'); await t.pg.waitForSelector('#items .cell'); await t.pg.click('#items .cell >> nth=0'); await t.pg.waitForSelector('#strip.tall');
  check('the series opens on the episode last watched', (await t.text('#items .row.sel')).includes('Second'));
  await t.keys('Enter'); await t.pg.waitForSelector('#player:not(.hidden)');
  check('the episode continues from its position (40 s)', await t.pg.waitForFunction(() => document.getElementById('video').currentTime >= 39, null, { timeout: 15000 }).then(() => true, () => false));
  check('no console errors', t.errors.length === 0);
  // the process is killed (like a TV switched off at the power button): nothing gets a chance to save
  await t.ev(() => { window.IPTV.settings.autoResume = true; window.IPTV.saveSettings(); document.getElementById('video').currentTime = 120; });
  await sleep(9000);
  require('child_process').execSync('taskkill /PID ' + t.app.process().pid + ' /T /F', { stdio: 'ignore' }); await sleep(3000);
  t = await launch(t.dir); await t.pg.waitForSelector('#player:not(.hidden)');
  check('killed without warning: still continues near where it was', await t.pg.waitForFunction(() => document.getElementById('video').currentTime >= 119, null, { timeout: 15000 }).then(() => true, () => false) && (await t.text('#osdTitle')).includes('Second'));
  await t.close();
};

tests.buffer = async () => {
  mock.state.mode = 'hls'; mock.state.slow = 0;
  const t = await launch(); await login(t);
  await t.tab('vod'); await t.pg.waitForFunction(() => document.getElementById('itemsHead').textContent.indexOf('30') >= 0);
  await t.keys('ArrowDown', 'ArrowRight', 'Enter'); await t.pg.waitForSelector('.detail');
  mock.state.slow = 150;                         // the server sends about 3 KB/s; the video needs about 5
  await t.keys('Enter');
  check('starts on a slow server', await t.pg.waitForFunction(() => document.getElementById('video').currentTime > 0.3, null, { timeout: 60000 }).then(() => true, () => false));
  await t.keys('i'); await sleep(300);
  check('I shows stream info', await t.pg.isVisible('#pinfo') && (await t.text('#pinfo')).includes('Buffer') && (await t.text('#pinfo')).includes('Stalls'));
  check('a stall holds the picture to refill', await t.pg.waitForFunction(() => document.getElementById('video').playbackRate === 0 && /Buffering\.\.\. \d+%/.test(document.getElementById('pmsg').textContent), null, { timeout: 90000, polling: 100 }).then(() => true, () => false));
  const at = await t.ev(() => document.getElementById('video').currentTime);
  check('the picture is held, not paused', await t.ev(() => !document.getElementById('video').paused));
  await t.shot('buffering');
  mock.state.slow = 0;                           // the server recovers
  check('playback continues once the cushion is there', await t.pg.waitForFunction((a) => { const v = document.getElementById('video'); return v.playbackRate === 1 && v.currentTime > a + 1 && document.getElementById('pmsg').textContent === ''; }, at, { timeout: 30000, polling: 100 }).then(() => true, () => false));
  const stalls = await t.ev(() => window.IPTV.player.stalls); await sleep(1200);
  check('the stall is counted', stalls >= 1 && new RegExp('Stalls\\s+' + stalls).test(await t.text('#pinfo')));
  await t.ev(() => { const v = document.getElementById('video'); v.currentTime = v.duration * 0.6; }); await sleep(1500);
  check('a seek is not treated as a stall', await t.ev(() => window.IPTV.player.stalls) === stalls && await t.ev(() => document.getElementById('video').playbackRate) === 1);
  await t.keys('i'); check('I hides it again', !(await t.pg.isVisible('#pinfo')));
  await t.keys('Escape'); await t.pg.waitForSelector('#main:not(.hidden)');
  // live through hls.js with the tuned settings
  await t.tab('live'); await t.pg.click('#items .row >> nth=1');
  check('live still plays with the tuned engine', await t.playing(1));
  await t.keys('i'); await sleep(1200);
  check('info names the engine', (await t.text('#pinfo')).includes('HLS'));
  check('no console errors', t.errors.length === 0);
  await t.close();
};

tests.posters = async () => {
  mock.state.posters = true;
  const t = await launch(); await login(t);
  await t.keys('ArrowRight'); await t.pg.waitForSelector('#items .cell img');
  await sleep(900);
  check('posters of the window are shown', await t.ev(() => [].filter.call(document.querySelectorAll('#items .cell img'), (i) => i.complete && i.naturalWidth).length) === 21);
  check('the next rows are fetched ahead', await t.ev(() => window.IPTV.V.heldCount()) === 30 && mock.state.hits.img >= 30);
  const before = mock.state.hits.img;
  await t.keys('ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown'); await sleep(600);
  check('scrolling does not download posters again', mock.state.hits.img === before);
  check('scrolled posters are there at once', await t.ev(() => [].every.call(document.querySelectorAll('#items .cell img'), (i) => i.complete && i.naturalWidth)));
  check('no console errors', t.errors.length === 0);
  await t.close();
  mock.state.posters = false;
};

tests.tv = async () => {
  if (process.env.IPTV_EXE) { console.log('  (skipped for a packaged PC build)'); return; }
  // build the TV app into a scratch folder and run it in the same shell, driven by remote key codes
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'iptv-tv-'));
  require('child_process').execFileSync(process.execPath, [path.join(ROOT, 'build', 'make-tv.js'), out]);
  check('TV build has no PC-only files', !fs.existsSync(path.join(out, 'lib')) && !fs.existsSync(path.join(out, 'downloads.js')) && fs.existsSync(path.join(out, 'appinfo.json')));
  const t = await launch(null, { IPTV_APP_DIR: out });
  const rk = async (...codes) => { for (const c of codes) { await t.ev((k) => { const e = new Event('keydown', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'keyCode', { value: k }); (document.activeElement || document.body).dispatchEvent(e); }, c); await sleep(60); } };
  const R = { LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, OK: 13, BACK: 461, GREEN: 404, YELLOW: 405, BLUE: 406, PLAY: 415, PAUSE: 19, FF: 417, INFO: 457 };
  await t.pg.waitForSelector('#login:not(.hidden)');
  check('TV platform is loaded, no PC engines', await t.ev(() => window.IPTV.plat.name === 'tv' && !window.Hls && !window.mpegts));
  check('password is shown while typing with the remote', await t.ev(() => document.getElementById('fPass').type === 'text'));
  check('no file or offline choice on the TV', !(await t.pg.isVisible('[data-f=file]')) && !(await t.pg.isVisible('[data-f=offline]')));
  await login(t);
  check('fonts load from the app folder', await t.ev(() => document.fonts.check('16px Outfit')));
  check('no Downloads section', await t.ev(() => window.IPTV.TABS.every((x) => x.id !== 'dl')));
  await rk(R.DOWN, R.RIGHT);
  check('hints name the colour buttons', /Yellow/.test(await t.text('#hint')) && !/right-click/.test(await t.text('#hint')));
  await rk(R.DOWN, R.YELLOW); await sleep(200);
  check('Yellow adds a favorite', await t.pg.locator('#items .star').count() === 1);
  await rk(R.LEFT, R.DOWN, R.BLUE); await sleep(200);
  check('Blue hides a category', await t.ev(() => Object.keys(window.IPTV.user.hidden.live).length === 1));
  await rk(R.BACK); await sleep(150);
  check('Back goes to the top bar', await t.ev(() => window.IPTV.ui.zone === 'tabs'));
  await rk(R.BACK); await sleep(150);
  check('Back on the top bar warns before exit', /Back again to exit/.test(await t.text('#toast')));
  await sleep(2600);
  // the PIN pad with the TV remote: number keys, then arrows + OK, then Back
  await t.ev(() => window.IPTV.askPin('Test', { check: (p) => p === '4821' }, () => { window.__pin = 'ok'; }));
  await rk(52, 56, 50, 49); await sleep(300);
  check('PIN pad: the remote\'s number keys', await t.ev(() => window.__pin === 'ok') && !(await t.pg.isVisible('#pinpad')));
  await t.ev(() => window.IPTV.askPin('Test', { check: (p) => p === '5566', cancel: () => { window.__pin = 'cancel'; } }, () => { window.__pin = 'ok2'; }));
  await rk(R.OK, R.OK, R.RIGHT, R.OK, R.OK); await sleep(300);
  check('PIN pad: arrows and OK', await t.ev(() => window.__pin === 'ok2'));
  await t.ev(() => window.IPTV.askPin('Test', { cancel: () => { window.__pin = 'cancel'; } }, () => {}));
  await rk(R.BACK); await sleep(150);
  check('PIN pad: Back cancels', await t.ev(() => window.__pin === 'cancel') && !(await t.pg.isVisible('#pinpad')));
  // a movie with the TV's own player
  await t.tab('vod'); await t.pg.waitForFunction(() => document.getElementById('itemsHead').textContent.indexOf('30') >= 0);
  await rk(R.DOWN, R.RIGHT, R.OK); await t.pg.waitForSelector('.detail');
  await rk(R.OK);
  check('movie plays with the native player', await t.playing(1));
  check('no engine is used', await t.ev(() => !window.IPTV.player.engine));
  await rk(R.PAUSE); await sleep(300);
  check('Pause key pauses', await t.ev(() => document.getElementById('video').paused));
  await rk(R.PLAY); await sleep(300);
  check('Play key continues', await t.ev(() => !document.getElementById('video').paused));
  const before = await t.ev(() => document.getElementById('video').currentTime);
  await rk(R.FF); await sleep(800);
  check('Fast forward jumps ahead', await t.ev(() => document.getElementById('video').currentTime) > before + 60);
  await rk(R.INFO); await sleep(1200);
  check('INFO shows stream info', await t.pg.isVisible('#pinfo') && /Buffer/.test(await t.text('#pinfo')));
  check('player hint names remote keys', /Yellow/.test(await t.text('#osdHint')) && !/F1|VLC/.test(await t.text('#osdHint')));
  await t.shot('tv-player');
  await rk(R.BACK); await t.pg.waitForSelector('#main:not(.hidden)');
  check('position is remembered', await t.ev(() => Object.keys(window.IPTV.user.pos || {}).length === 1));
  await t.shot('tv-main');
  // TV-only settings: no Lock, posters per row, text size
  const cells = () => t.pg.locator('#items .cell').count();
  const setRow = async (name) => { await t.tab('settings'); await openRow(t, name); };
  check('no Lock button on the TV', !(await t.pg.isVisible('#lockBtn')));
  await t.tab('vod'); await t.pg.waitForSelector('#items .cell');
  check('5 posters per row in 2 rows by default', await cells() === 10 && await t.ev(() => document.getElementById('items').className === 'grid c5'));
  const selAt = () => t.ev(() => window.IPTV.V.viewState().itemSel);
  await t.keys('ArrowDown', 'ArrowRight'); let s0 = await selAt(); await t.keys('ArrowDown');
  check('Down moves one row of 5', await selAt() === s0 + 5);
  await t.shot('tv-grid5');
  await setRow('Posters per row');
  check('setting shows the new value', /Posters per row\s*4/.test(await t.text('#items')));
  await setRow('Text size');
  check('text size applies', await t.ev(() => document.body.classList.contains('text1')) && /Text size\s*Large/.test(await t.text('#items')));
  await t.shot('tv-settings-large');
  await t.tab('vod'); await t.pg.waitForSelector('#items .cell');
  check('4 posters per row in 2 rows', await cells() === 8);
  await t.shot('tv-grid4-large');
  await setRow('Posters per row'); await t.tab('vod'); await t.pg.waitForSelector('#items .cell');
  check('3 posters per row in 1 row', await cells() === 3);
  await t.keys('ArrowDown', 'ArrowRight'); s0 = await selAt(); await t.keys('ArrowDown'); await sleep(150);
  check('one row scrolls at a time with 3 per row', await cells() === 3 && await selAt() === s0 + 3 && await t.pg.locator('#items .cell.sel').count() === 1);
  await t.shot('tv-grid3-large');
  await setRow('Posters per row'); await setRow('Text size'); await t.tab('vod'); await t.pg.waitForSelector('#items .cell');
  check('6 posters per row in 2 rows', await cells() === 12 && await t.ev(() => document.body.classList.contains('text2')));
  await t.shot('tv-grid6-xl');
  check('choices are kept', await t.ev(() => { const st = JSON.parse(localStorage.getItem('iptv.settings')); return st.cols === 6 && st.text === 2; }));
  check('no console errors', t.errors.length === 0);
  await t.close();
  fs.rmSync(out, { recursive: true, force: true });
};

tests.lock = async () => {
  const t = await launch(); await login(t);
  check('Back button hidden at the top level', await t.ev(() => getComputedStyle(document.getElementById('backBtn')).visibility) === 'hidden');
  await t.pg.click('#cats .row >> nth=2'); await t.pg.click('#tabs .tab >> nth=2'); await t.pg.waitForSelector('#items .cell');
  await t.pg.click('#items .cell >> nth=0'); await t.pg.waitForSelector('#strip.tall');
  await t.pg.click('#backBtn'); await t.pg.waitForSelector('#items .cell');
  check('Back button leaves the episode list', true);
  await t.pg.click('#tabs .tab >> nth=0'); await t.pg.waitForSelector('#items .row');
  check('no Lock button in the top bar', !(await t.pg.isVisible('#lockBtn')));
  await t.keys('l'); await sleep(200);
  check('L does not lock any more', !(await t.pg.isVisible('#lock')) && !(await t.ev(() => window.IPTV.locked)));
  check('hints and key list do not mention Lock', !/lock/i.test(await t.text('#hint')) && await t.ev(() => !/lock/i.test(JSON.stringify(window.IPTV.plat.help))));
  await t.pg.click('#items .row >> nth=1'); check('plays', await t.playing(0.5));
  await t.pg.mouse.move(400, 300); await t.pg.mouse.move(410, 310); await sleep(350);
  check('no Lock button in the player bar', await t.ev(() => !document.querySelector('#ctl [data-a=lock]') && !!document.querySelector('#ctl [data-a=back]')));
  await t.pg.click('[data-a=back]'); await t.pg.waitForSelector('#main:not(.hidden)');
  check('player Back button returns to the list', true);
  check('no console errors', t.errors.length === 0);
  await t.close();
};

tests.window = async () => {
  const t = await launch(); await login(t);
  await t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1000, 600));
  await sleep(300); await t.close();
  const t2 = await launch(t.dir);
  const size = await t2.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getSize());
  check('window size is remembered', size[0] === 1000 && size[1] === 600);
  await t2.pg.waitForSelector('#main:not(.hidden), #player:not(.hidden)');
  await t2.keys('Tab', 'Tab');
  check('Tab does not move focus out of the app', await t2.ev(() => document.activeElement === document.body));
  await t2.close();
};

tests.remote = async () => {
  const PORT = 8791, base = 'http://127.0.0.1:' + PORT;
  const t = await launch(null, { IPTV_REMOTE_PORT: String(PORT) }); await login(t);
  const post = async (p, body, tok) => {
    const r = await fetch(base + p, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { 'X-Token': tok } : {}), body: JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  check('remote is off until switched on', await fetch(base + '/').then(() => false, () => true));
  await t.tab('settings'); await openRow(t, 'Phone remote');
  await t.pg.waitForSelector('#remoteBox .rcode');
  const code = (await t.text('#remoteBox .rcode')).replace(/[^0-9]/g, '');
  check('pairing box shows a QR code, the address and a 6-digit code', code.length === 6 && await t.pg.locator('#remoteBox .rqr img').count() === 1 && (await t.text('#remoteBox .raddr')).includes(':' + PORT));
  await t.shot('remote-pair');
  await t.keys('Escape'); await sleep(150);
  check('Back closes only the pairing box', !(await t.pg.isVisible('#remoteBox')) && await t.ev(() => window.IPTV.ui.zone === 'items' && window.IPTV.V.viewItems().some((r) => r.n.indexOf('Connect a phone') === 0)));

  const page = await fetch(base + '/');
  check('phone page is served with a strict CSP', page.status === 200 && (await page.text()).includes('Joudify Remote') && /script-src 'self'/.test(page.headers.get('content-security-policy') || ''));
  check('page script, style, icon and font are served', (await Promise.all(['/remote.js', '/remote.css', '/icon.png', '/manifest.json', '/fonts/outfit-latin.woff2'].map((p) => fetch(base + p).then((r) => r.status)))).every((x) => x === 200));
  check('other files are not served', (await Promise.all(['/main.js', '/app/config.js', '/fonts/..%2fconfig.js', '/remote.json'].map((p) => fetch(base + p).then((r) => r.status)))).every((x) => x === 404));
  check('a request with a foreign Host header is dropped', await new Promise((res) => {
    const rq = require('http').get({ host: '127.0.0.1', port: PORT, path: '/', headers: { Host: 'evil.example' } }, () => res(false));
    rq.on('error', () => res(true));
  }));
  check('commands need pairing', (await post('/api/rpc', { m: 'hello' })).status === 401 && (await post('/api/rpc', { m: 'hello' }, 'x'.repeat(32))).status === 401
    && (await fetch(base + '/api/events?t=nope')).status === 401);
  const ping = await (await fetch(base + '/api/ping?n=00112233445566778899aabbccddeeff')).json();
  check('the Android app can find the PC without a token', ping.joudify === 1 && /^[0-9a-f]{64}$/.test(ping.proof) && !JSON.stringify(ping).includes('p@ss'));
  check('a wrong code is refused', (await post('/api/pair', { code: code === '000000' ? '000001' : '000000' })).status === 403);
  const paired = await post('/api/pair', { code });
  const tok = paired.body.token || '';
  check('the right code pairs the phone', paired.status === 200 && tok.length === 32);
  check('a code works once', (await post('/api/pair', { code })).status === 403);
  check('and a paired phone can check it is the same PC', ping.proof === require('crypto').createHmac('sha256', tok).update('00112233445566778899aabbccddeeff').digest('hex')
    && (await (await fetch(base + '/api/ping?n=zz')).json()).proof === '');
  /* the Android app's own finder (plain Java), if the app was built here: npm run apk */
  const classes = path.join(ROOT, 'android', 'out', 'classes');
  if (fs.existsSync(path.join(classes, 'com', 'yusif', 'joudifyremote', 'Finder.class'))) {
    const finder = (...a) => require('child_process').spawnSync('java', ['-cp', classes, 'com.yusif.joudifyremote.Finder'].concat(a), { encoding: 'utf8' }).stdout.trim();
    check('Android finder: recognises its paired PC', finder('127.0.0.1', String(PORT), tok) === '127.0.0.1:' + PORT + ' proven');
    check('Android finder: another token is not trusted with the pairing', finder('127.0.0.1', String(PORT), 'f'.repeat(32)) === '127.0.0.1:' + PORT + ' unproven');
    check('Android finder: something that is not Joudify is ignored', finder('127.0.0.1', '8765') === 'not found' && finder('127.0.0.1', '9') === 'not found');
    const apk = await fetch(base + '/joudify-remote.apk');
    check('the built app is offered for download', apk.status === 200 && /android/.test(apk.headers.get('content-type')) && Buffer.from(await apk.arrayBuffer()).subarray(0, 2).toString() === 'PK'
      && (await fetch(base + '/joudify-remote.apk', { method: 'HEAD' })).status === 200);
  } else console.log('  (Android app not built here: finder checks skipped)');
  const rpc = async (m, p) => (await post('/api/rpc', { m, p }, tok)).body;

  const hello = await rpc('hello');
  check('hello lists the sections', hello.ok === 1 && hello.types.join() === 'live,vod,series,fav,recent');
  const cats = await rpc('cats', { type: 'live' });
  check('categories', cats.cats.length > 1 && cats.cats[0].id === '*');
  const live = await rpc('list', { type: 'live', cat: '*', offset: 0, limit: 10 });
  check('live list in pages', live.items.length === 10 && live.total > 10 && live.items[0].t === 'live');
  const found = await rpc('list', { type: 'live', q: 'channel 3' });
  check('search in a list', found.total > 0 && found.items.every((x) => /channel 3/i.test(x.n)));
  const vod = await rpc('list', { type: 'vod' });
  const all = JSON.stringify([hello, cats, live, vod]);
  check('nothing sent to the phone holds the login or a stream address', !all.includes('p@ss') && !all.includes('/live/') && !all.includes('/movie/') && !all.includes('m3u8') && !/"(url|u|x|c)":/.test(all) && !/"id":"?[0-9]/.test(JSON.stringify([live, vod])));

  check('play a channel from the phone', (await rpc('play', { sig: live.sig, idx: 2, k: live.items[2].k })).ok === 1 && await t.playing(0.3)
    && (await t.text('#osdTitle')).includes(live.items[2].n));
  const ev = await fetch(base + '/api/events?t=' + tok);
  const reader = ev.body.getReader(); let buf = '';
  for (let i = 0; i < 20 && !/data: .*"now"/.test(buf); i++) buf += Buffer.from((await reader.read()).value || []).toString();
  const st = JSON.parse((/data: (.*"now".*)/.exec(buf) || [0, '{}'])[1]);
  check('the phone is told what is playing', st.screen === 'player' && st.now && st.now.n === live.items[2].n && st.now.live === 1 && !JSON.stringify(st).includes('p@ss'));
  await sleep(300);
  check('connected phones are counted', await t.ev(() => new Promise((r) => window.pcBridge.remote.info().then((i) => r(i.phones)))) === 1);
  await reader.cancel();
  await rpc('ctl', { a: 'next' }); await sleep(300);
  check('next channel', (await t.text('#osdTitle')).includes(live.items[3].n));
  await t.playing(0.3);
  await rpc('ctl', { a: 'toggle' }); await sleep(300);
  check('pause', await t.ev(() => document.getElementById('video').paused || window.IPTV.player.livePaused));
  await rpc('ctl', { a: 'vol', v: 0.3 });
  check('volume', await t.ev(() => Math.abs(window.IPTV.settings.vol - 0.3) < 0.01));
  check('stop', (await rpc('ctl', { a: 'stop' })).ok === 1 && await t.ev(() => window.IPTV.ui.screen === 'main'));
  check('playback commands say when nothing is playing', !!(await rpc('ctl', { a: 'toggle' })).error);

  await t.tab('live');
  await rpc('key', { name: 'down' }); await sleep(150);
  check('arrow keys from the phone', await t.ev(() => window.IPTV.ui.zone !== 'tabs'));
  await rpc('key', { name: 'back' }); await sleep(150);
  check('back from the phone', await t.ev(() => window.IPTV.ui.zone === 'tabs'));
  check('unknown keys and requests are refused', !!(await rpc('key', { name: 'f5' })).error && !!(await rpc('eval', { code: '1' })).error);
  check('typing needs a text box on the PC', !!(await rpc('text', { value: 'x' })).error);
  await t.keys('ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'Enter'); await sleep(200);
  check('typing from the phone', (await rpc('text', { value: 'channel 1' })).ok === 1 && await t.pg.inputValue('#q') === 'channel 1');
  await sleep(900);
  check('and the PC searches', await t.pg.locator('#items .cell').count() > 0);

  const m = vod.items[0];
  check('movie from the start', (await rpc('play', { sig: vod.sig, idx: 0, k: m.k, fromStart: true })).ok === 1 && await t.playing(0.3));
  await rpc('ctl', { a: 'seek', v: 20 }); await sleep(500);
  check('seek from the phone', await t.ev(() => document.getElementById('video').currentTime > 15));
  await rpc('ctl', { a: 'stop' });
  const ser = await rpc('list', { type: 'series' });
  const epl = await rpc('episodes', { sig: ser.sig, idx: 0, k: ser.items[0].k });
  check('episodes of a series', epl.items.length > 0 && epl.seasons.length > 0 && epl.items[0].t === 'episode' && !JSON.stringify(epl).includes('p@ss'));
  check('a series itself cannot be played', !!(await rpc('play', { sig: ser.sig, idx: 0, k: ser.items[0].k })).error);
  check('favorite from the phone', (await rpc('fav', { sig: live.sig, idx: 0, k: live.items[0].k })).f === 1 && await t.ev(() => window.IPTV.user.favs.length === 1));
  check('a stale list is refused, not guessed', !!(await rpc('play', { sig: 'nope', idx: 0, k: live.items[0].k })).error);

  /* the real page, in a phone-sized window */
  await t.app.evaluate(({ BrowserWindow }, url) => { const w = new BrowserWindow({ width: 400, height: 820, webPreferences: { partition: 'phone' } }); w.loadURL(url); }, base + '/#t=' + tok);
  let ph = null;
  for (let i = 0; i < 40 && !ph; i++) { ph = t.app.windows().find((w) => w.url().indexOf(base) === 0); if (!ph) await sleep(150); }
  const pherr = []; ph.on('pageerror', (e) => pherr.push(e.message)); ph.on('console', (x) => { if (x.type() === 'error') pherr.push(x.text()); });
  await ph.waitForSelector('#nav button >> nth=1');
  check('phone page opens paired from the QR link and hides the token', await ph.isVisible('#pad') && !ph.url().includes(tok) && (await ph.innerText('#nav')).includes('Movies'));
  await ph.screenshot({ path: path.join(__dirname, 'out', 'phone-remote.png') });
  await ph.click('#nav button[data-view=live]'); await ph.waitForSelector('#items .row');
  check('phone lists channels with categories', await ph.locator('#items .row').count() >= 20 && await ph.locator('#cat option').count() > 1);
  await ph.screenshot({ path: path.join(__dirname, 'out', 'phone-live.png') });
  await ph.click('#items .row >> nth=5 >> .nm');
  await t.pg.waitForFunction(() => document.getElementById('osdTitle').textContent.indexOf('Channel 6') >= 0, null, { timeout: 8000 }).catch(() => {});
  check('tapping a channel plays it on the PC', await t.playing(0.3) && (await t.text('#osdTitle')).includes('Channel 6'));
  await ph.waitForSelector('#now:not(.hidden)');
  check('phone shows what is playing', (await ph.innerText('#nowTitle')).includes('Channel 6') && await ph.locator('#items .row.cur').count() === 1);
  await ph.click('#bNext'); await sleep(400);
  check('CH+ on the phone', (await t.text('#osdTitle')).includes('Channel 7'));
  await ph.click('#nowStop'); await ph.waitForSelector('#now.hidden', { state: 'attached' });
  await ph.click('#nav button[data-view=vod]'); await ph.waitForSelector('#items .cell');
  await ph.screenshot({ path: path.join(__dirname, 'out', 'phone-movies.png') });
  await ph.click('#items .cell >> nth=0'); await ph.waitForSelector('#sheet:not(.hidden)');
  await ph.click('#sheetBtns button >> nth=0');
  check('movie from the phone page', await t.playing(0.3));
  await ph.waitForSelector('#nowSeek:not(.hidden)');
  await ph.screenshot({ path: path.join(__dirname, 'out', 'phone-playing.png') });
  await ph.click('#bPlay'); await sleep(400);
  check('pause button on the phone', await t.ev(() => document.getElementById('video').paused));
  await ph.click('#nowStop'); await sleep(300);
  await ph.click('#nav button[data-view=series]'); await ph.waitForSelector('#items .cell');
  await ph.click('#items .cell >> nth=0'); await ph.waitForSelector('#epsList .row');
  check('series opens its episodes on the phone', await ph.locator('#epsList .row').count() > 0);
  await ph.click('#epsList .row >> nth=0');
  check('episode from the phone page', await t.playing(0.3));
  await ph.click('#epsBack'); await ph.click('#nowStop'); await sleep(300);
  await ph.click('#nav button[data-view=remote]');
  await t.tab('live');
  await ph.click('#pad .p-down'); await sleep(250);
  check('pad on the phone moves the PC', await t.ev(() => window.IPTV.ui.zone !== 'tabs'));
  check('no errors on the phone page', pherr.length === 0);
  if (pherr.length) console.log('  ' + pherr.join(' | '));

  await ph.click('#addBtn');
  check('Install explains how to add the page to the home screen', (await ph.innerText('#sheet')).includes('Home screen'));
  await ph.click('#sheetBtns button');
  check('no "PC not reachable" note while connected', !(await ph.isVisible('#offline')));

  /* disconnect all phones */
  await t.tab('settings'); await openRow(t, 'Disconnect all phones'); await t.keys('Enter'); await sleep(400);
  check('disconnect all phones makes the old pairing useless', (await post('/api/rpc', { m: 'hello' }, tok)).status === 401);
  await ph.waitForSelector('#pair:not(.hidden)', { timeout: 15000 }).catch(() => {});
  check('and the phone page asks for the code again', await ph.isVisible('#code'));
  await ph.screenshot({ path: path.join(__dirname, 'out', 'phone-pair.png') });
  check('no console errors', t.errors.length === 0);
  if (t.errors.length) console.log('  ' + t.errors.join(' | '));
  await t.close();
  /* as Windows starts it at sign-in: minimized, silent, and the phone can still reach it */
  const t2 = await launch(t.dir, { IPTV_REMOTE_PORT: String(PORT), IPTV_HIDDEN: '1' }); await t2.pg.waitForSelector('#main:not(.hidden)', { state: 'attached' }); await sleep(1200);
  const minimized = () => t2.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMinimized());
  check('remote is still on after a restart', await fetch(base + '/').then((r) => r.status === 200, () => false));
  check('a start with Windows is minimized and plays nothing', await minimized() && await t2.ev(() => window.IPTV.ui.screen === 'main' && !window.IPTV.player.active && !!window.IPTV.user.last));
  const tok2 = (await post('/api/pair', { code: await t2.ev(() => window.pcBridge.remote.info().then((i) => i.code)) })).body.token;
  const l2 = (await post('/api/rpc', { m: 'list', p: { type: 'live' } }, tok2)).body;
  check('lists work while minimized', l2.items.length > 0 && await minimized());
  await post('/api/rpc', { m: 'play', p: { sig: l2.sig, idx: 1, k: l2.items[1].k } }, tok2);
  check('playing from the phone brings the window up', await t2.playing(0.3) && !(await minimized()));
  await t2.keys('Escape');
  await t2.tab('settings'); await openRow(t2, 'Start Joudify with Windows'); await sleep(300);
  check('Start with Windows setting', await t2.ev(() => window.pcBridge.remote.info().then((i) => i.autostart === true)) && /with Windows[^\n]*\s*On/.test(await t2.ev(() => window.IPTV.V.viewItems().map((r) => r.n + ' ' + r.v).join('\n'))));
  await t2.tab('settings'); await openRow(t2, 'Phone remote'); await sleep(300);
  check('and switches off, with the start-up entry', await fetch(base + '/').then(() => false, () => true) && await t2.ev(() => window.pcBridge.remote.info().then((i) => i.autostart === false)));
  await t2.close();
};

/* Arabic, every screen: nothing left in English, nothing outside the window, the reading
   side is the right one. Screenshots rtl-*.png are for the eye. */
tests.rtl = async () => {
  mock.state.mode = 'hls'; mock.state.posters = true;
  const PORT = 8796;
  const t = await launch(null, { IPTV_REMOTE_PORT: String(PORT) });
  await t.pg.waitForSelector('#login:not(.hidden)');
  await t.pg.click('#fLang');
  await t.pg.waitForFunction(() => window.IPTV && window.IPTV.ui && window.IPTV.lang === 'ar' && !document.getElementById('login').classList.contains('hidden'));
  /* words that are data or names, not interface text */
  const DATA = /^(Joudify|HLS|MPEG|VLC|PIN|OK|Esc|Enter|Space|Del|PgUp|PgDn|Ctrl|Backspace|Tab|Home|End|Movie|Channel|Other|Test|Show|Action|Drama|Comedy|Plot|movie|Pilot|Second|Third|Ann|Bob|News|Sports|Kids|Music|Docs|Cat|Now|Next|show|about|tests|user|Sam|Lulu|http|localhost|English|Language|Xtream|M3U|Wi|Fi|Windows|YouTube|Android|iPhone|APK|Safari|QR|Me|Kid|GB|MB|min|the|and|Group|Playlist|Videos|Users|AppData|Local|Temp|iptv|Channels|Season|Episode|webm|mp4|Program|Programme|programme|Mock|mock|null|undefined|Category|Series|Live|of|Cy|My|IPTV|Shift|beIN|at|Late)$/;
  const audit = async (name, root) => {
    const r = await t.ev((root) => {
      const W = window.innerWidth, H = window.innerHeight, out = { latin: [], outside: [] };
      const vis = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity === 0) return false; } return true; };
      const w = document.createTreeWalker(document.querySelector(root) || document.body, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const p = n.parentElement; if (!p || p.tagName === 'SCRIPT' || !vis(p)) continue;
        const b = p.getBoundingClientRect(); if (!b.width || !b.height) continue;
        if (/[A-Za-z]:\\/.test(n.nodeValue)) continue;   // a folder path
        (n.nodeValue.match(/[A-Za-z]{2,}/g) || []).forEach((x) => out.latin.push(x));
        if (b.right < -1 || b.left > W + 1 || b.bottom > H + 2 || b.top < -2) out.outside.push((p.id || p.className || p.tagName) + ':' + n.nodeValue.trim().slice(0, 20));
      }
      return out;
    }, root || 'body');
    const left = [...new Set(r.latin.filter((x) => !DATA.test(x) && !/^\d/.test(x)))];
    await t.shot('rtl-' + name);
    check(name + ': no English left (' + left.join(' ') + ')', left.length === 0);
    check(name + ': nothing outside the window (' + r.outside.join(' | ') + ')', r.outside.length === 0);
  };
  const rightOf = (a, b) => t.ev(([a, b]) => { const x = document.querySelector(a), y = document.querySelector(b); return !!x && !!y && x.getBoundingClientRect().left > y.getBoundingClientRect().left; }, [a, b]);
  const textRight = (sel) => t.ev((sel) => { const e = document.querySelector(sel); if (!e) return false; const c = getComputedStyle(e); return c.direction === 'rtl' && (c.textAlign === 'right' || c.textAlign === 'start' || c.textAlign === 'center'); }, sel);

  await audit('login');
  await t.pg.click('#fType'); await sleep(200); await audit('login-m3u'); await t.pg.click('#fType'); await sleep(200);
  check('login: typed addresses stay left-to-right', await t.ev(() => getComputedStyle(document.getElementById('fServer')).direction === 'ltr'));
  await login(t);
  check('a language change on the sign-in screen does not send you to Settings', await t.ev(() => window.IPTV.TABS[window.IPTV.ui.tab].id === 'live'));
  await t.pg.waitForSelector('#items .row'); await t.keys('ArrowDown', 'ArrowLeft', 'ArrowDown'); await sleep(900);
  await audit('live');
  check('live: categories on the right, list on the left', await rightOf('#left', '#right'));
  check('live: logo on the right of the channel name', await rightOf('#items .row .noimg, #items .row img', '#items .row .nm'));
  check('live: brand on the right, tabs to its left', await rightOf('#brand', '#tabs .tab'));
  await t.tab('vod'); await t.pg.waitForSelector('#items .cell'); await t.keys('ArrowDown', 'ArrowLeft', 'ArrowLeft'); await sleep(1000);
  await audit('movies');
  check('movies: rating badge on the right corner, star on the left', await rightOf('#items .cell .rate', '#items .cell .favb'));
  await t.keys('Enter'); await t.pg.waitForSelector('.detail'); await sleep(600);
  await audit('movie-page');
  check('movie page: poster on the right', await rightOf('.dposter', '.dbody'));
  await t.keys('Enter'); await t.playing(0.3); await t.pg.mouse.move(400, 300); await sleep(500);
  await audit('player');
  check('player: the bar fills from the left', await t.ev(() => { const f = document.getElementById('barFill').getBoundingClientRect(), tr = document.getElementById('barTrack').getBoundingClientRect(); return Math.abs(f.left - tr.left) < 2; }));
  await t.keys('i'); await sleep(300); await audit('player-info'); await t.keys('i');
  await t.keys('a'); await sleep(300); await audit('player-menu'); await t.keys('Escape'); await sleep(200);
  if (await t.pg.isVisible('#player')) { await t.keys('Escape'); }
  await t.pg.waitForSelector('.detail'); await t.keys('Escape');
  await t.tab('series'); await t.pg.waitForSelector('#items .cell'); await t.keys('ArrowDown', 'ArrowLeft', 'Enter'); await t.pg.waitForSelector('#items .row.ep'); await sleep(400);
  await audit('episodes');
  check('episodes: thumbnail on the right of the name, length on the far left', await rightOf('#items .row.ep img', '#items .row.ep .nm') && await rightOf('#items .row.ep .nm', '#items .row.ep .edur'));
  await t.keys('Escape');
  await t.tab('fav'); await sleep(300); await audit('favorites');
  await t.tab('search'); await t.pg.fill('#q', 'Movie 1'); await sleep(700); await audit('search');
  check('search: the box is right-to-left', await t.ev(() => getComputedStyle(document.getElementById('q')).direction === 'rtl'));
  await t.tab('dl'); await sleep(300); await audit('downloads');
  await t.tab('settings'); await t.keys('ArrowDown'); await sleep(200); await audit('settings');
  check('settings: name on the right, value on the left', await rightOf('#items .row .nm', '#items .row .val'));
  await t.keys('End'); await sleep(200); await audit('settings-end');
  await t.keys('F1'); await sleep(300); await audit('help', '#help'); await t.keys('Escape');
  const rows = () => t.ev(() => window.IPTV.V.viewItems().map((r) => r.set));
  const go = async (set) => { const r = await rows(), i = r.indexOf(set), sel = await t.ev(() => window.IPTV.V.viewState().itemSel); for (let k = 0; k < Math.abs(i - sel); k++) await t.keys(i > sel ? 'ArrowDown' : 'ArrowUp'); await t.keys('Enter'); await sleep(300); };
  await go('remote'); await t.pg.waitForSelector('#remoteBox .rcode'); await audit('phone-box', '#remoteBox'); await t.keys('Escape'); await sleep(200);
  await go('accounts'); await audit('accounts'); await t.keys('Escape'); await sleep(200);
  await go('profiles'); await audit('profiles-list');
  await t.keys('Enter'); await sleep(300); await audit('profile-edit');
  const prow = await t.ev(() => window.IPTV.V.viewItems().map((r) => r.set));
  if (prow.indexOf('pName') >= 0) { for (let k = 0; k < prow.indexOf('pName'); k++) await t.keys('ArrowDown'); await t.keys('Enter'); await sleep(300); await audit('prompt', '#prompt'); await t.keys('Escape'); await sleep(200); }
  await t.keys('Escape'); await sleep(200); await t.keys('Escape'); await sleep(200);
  await go('lang'); await audit('pick', '#pick'); await t.keys('Escape'); await sleep(200);
  await t.ev(() => window.IPTV.askPin(window.IPTV.t('Parent PIN'), { forgot: function () {} }, () => {})); await sleep(200); await audit('pin', '#pinpad'); await t.keys('Escape'); await sleep(200);
  await t.ev(() => { const A = window.IPTV; A.profiles.list.push({ id: 'pk', name: 'Lulu', kid: true, limit: 30 }); A.saveProfiles(); A.showProfiles(); }); await sleep(300);
  await audit('who', '#profiles');
  check('who: first profile on the right', await rightOf('.pcard:nth-child(1)', '.pcard:nth-child(2)'));
  await t.keys('ArrowLeft', 'Enter'); await sleep(600);
  check('who: Left moves to the profile on the left', await t.ev(() => window.IPTV.profile.name === 'Lulu'));
  await audit('kid');
  await t.ev(() => window.IPTV.toast(window.IPTV.t('Download started: ') + 'Movie 1')); await sleep(200);
  check('toast sits on the left in Arabic', await t.ev(() => { const b = document.getElementById('toast').getBoundingClientRect(); return b.left < window.innerWidth / 2 && b.right < window.innerWidth * 0.75; }));
  await t.shot('rtl-toast');
  check('no page errors', t.errors.length === 0);
  mock.state.posters = false;
  await t.close();
};

/* Arabic: the language switch, right-to-left layout and mirrored arrow keys. */
tests.lang = async () => {
  mock.state.mode = 'hls';
  const PORT = 8794, base = 'http://127.0.0.1:' + PORT;
  const t = await launch(null, { IPTV_REMOTE_PORT: String(PORT) }); await login(t);
  await t.tab('settings'); await openRow(t, 'Phone remote'); await t.pg.waitForSelector('#remoteBox .rcode');
  const code = (await t.text('#remoteBox .rcode')).replace(/[^0-9]/g, ''); await t.keys('Escape');
  const tok = (await (await fetch(base + '/api/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })).json()).token;
  const AR = /[\u0600-\u06ff]/, tabId = () => t.ev(() => window.IPTV.TABS[window.IPTV.ui.tab].id);
  const latin = (sel) => t.ev((q) => (document.querySelector(q).innerText.match(/[A-Za-z]{3,}/g) || []).join(' '), sel);
  check('English by default in the tests', await t.ev(() => window.IPTV.lang === 'en' && document.body.className.indexOf('rtl') < 0));
  await t.tab('settings'); await openRow(t, 'Language'); await t.pg.waitForSelector('#pick:not(.hidden)');
  await t.keys('ArrowDown', 'Enter');
  await t.pg.waitForFunction(() => window.IPTV && window.IPTV.ui && window.IPTV.lang === 'ar' && window.IPTV.ui.screen === 'main');
  await sleep(400);
  check('after the switch the page is Arabic and right-to-left', await t.ev(() => document.body.getAttribute('dir') === 'rtl' && document.documentElement.lang === 'ar'));
  check('it comes back on Settings and nothing started playing', await tabId() === 'settings' && await t.ev(() => window.IPTV.ui.screen === 'main'));
  check('tabs are in Arabic', AR.test(await t.text('#tabs')) && (await latin('#tabs')) === '');
  check('first tab is on the right', await t.ev(() => { const e = document.querySelectorAll('#tabs .tab'); return e[0].getBoundingClientRect().left > e[1].getBoundingClientRect().left; }));
  await t.keys('ArrowDown'); await sleep(100);
  await t.shot('ar-settings');
  const left = await latin('#items');
  check('settings rows are in Arabic (leftover English: ' + left + ')', /^(Language English|English Language)?$/.test(left.replace(/\b(HLS|PIN|Joudify|VLC|Windows|Wi-Fi|Xtream|MPEG-TS)\b/g, '').replace(/\s+/g, ' ').trim()) || left === 'Language');
  await t.tab('vod'); await sleep(200);
  const before = await tabId();
  await t.keys('ArrowLeft'); await sleep(150);
  check('Left moves to the next section (it is on the left)', before === 'vod' && await tabId() === 'series');
  await t.keys('ArrowRight'); await sleep(150);
  check('Right moves back', await tabId() === 'vod');
  await t.pg.waitForSelector('#items .cell');
  await t.keys('ArrowDown', 'ArrowLeft'); await sleep(150);
  check('from the categories, Left enters the list (it is on the left)', await t.ev(() => window.IPTV.ui.zone === 'items'));
  check('categories pane is on the right of the list', await t.ev(() => document.getElementById('left').getBoundingClientRect().left > document.getElementById('right').getBoundingClientRect().left));
  await t.keys('ArrowLeft'); await sleep(100);
  check('in the grid, Left selects the next poster, which is on its left', await t.ev(() => { const A = window.IPTV, c = document.querySelectorAll('#items .cell'); return A.V.viewState().itemSel === 1 && c[1].getBoundingClientRect().left < c[0].getBoundingClientRect().left; }));
  await t.pg.waitForFunction(() => { const e = document.querySelector('#itemsHead .hinfo'); return e && e.textContent.length > 5; });
  await t.shot('ar-grid');
  await t.keys('Enter'); await t.pg.waitForSelector('.detail'); await sleep(500);
  check('movie page buttons are in Arabic', AR.test(await t.text('.dbtns')) && (await latin('.dbtns')) === '');
  await t.shot('ar-detail');
  check('the hint line is in Arabic', AR.test(await t.text('#hint')));
  await t.keys('Enter'); check('movie plays', await t.playing(0.3));
  await sleep(300); await t.pg.mouse.move(300, 300); await sleep(400);
  await t.shot('ar-player');
  { const bb = await t.pg.locator('#barTrack').boundingBox(); await t.pg.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await sleep(400);
    check('a stream gets the time only, no preview picture (it would need a second connection)', await t.ev(() => !document.getElementById('barTip').classList.contains('hidden') && document.getElementById('barPv').classList.contains('hidden') && !document.getElementById('barPv').getAttribute('src'))); await t.pg.mouse.move(300, 300);
    await t.ev(() => { window.IPTV.settings.pvStream = true; }); await t.pg.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await sleep(100); await t.pg.mouse.move(bb.x + bb.width / 2 + 3, bb.y + bb.height / 2);
    check('with the setting on, a streamed movie gets the picture too', await t.pg.waitForFunction(() => { const p = document.getElementById('barPv'); return !p.classList.contains('hidden') && p.videoWidth > 0; }, null, { timeout: 8000 }).then(() => true, () => false) && await t.ev(() => !document.getElementById('video').paused));
    await t.ev(() => { window.IPTV.settings.pvStream = false; }); await t.pg.mouse.move(300, 300); }
  const p0 = await t.ev(() => document.getElementById('video').currentTime);
  await t.keys('ArrowRight'); await sleep(600);
  check('in the player Right still seeks forward', await t.ev((p) => document.getElementById('video').currentTime > p, p0));
  await t.keys('Escape'); await t.pg.waitForSelector('.detail');
  await t.keys('Escape');
  await t.ev(() => window.IPTV.askPin('x', {}, () => {})); await sleep(100);
  check('PIN keypad keeps 1 2 3 from left to right', await t.ev(() => { const k = document.querySelectorAll('.pkey'); return k[0].textContent === '1' && k[0].getBoundingClientRect().left < k[2].getBoundingClientRect().left; }));
  await t.keys('ArrowRight', 'Enter'); await sleep(100);
  check('and its arrows are not mirrored', await t.ev(() => document.querySelectorAll('.pdot.on').length === 1));
  await t.shot('ar-pin');
  await t.keys('Escape');
  /* the phone page follows the app's language */
  const phone = await t.app.evaluate(async ({ BrowserWindow }, url) => {
    const w = new BrowserWindow({ width: 400, height: 820, show: true, webPreferences: { partition: 'phone-lang' } });
    await w.loadURL(url).catch(() => {}); return w.id;   // the page reloads itself once for the language
  }, base + '/#t=' + tok);
  const ph = (await t.app.windows()).find((w) => w.url().indexOf(base) === 0) || (await t.app.waitForEvent('window'));
  await ph.waitForFunction(() => document.documentElement.dir === 'rtl' && document.querySelectorAll('#nav button, #nav a, #nav > *').length > 1, null, { timeout: 15000 });
  check('phone page turns Arabic by itself', AR.test(await ph.innerText('#nav')) && AR.test(await ph.innerText('#typeForm')) && !/[A-Za-z]{3,}/.test(await ph.innerText('#nav')));
  check('phone arrows keep their sides', await ph.evaluate(() => document.querySelector('.p-left').getBoundingClientRect().left < document.querySelector('.p-right').getBoundingClientRect().left));
  await t.tab('vod'); await sleep(200);
  await ph.click('.p-left'); await sleep(400);
  check('the phone\'s Left arrow moves left on the mirrored screen', await tabId() === 'series');
  await ph.click('.p-right'); await sleep(300);
  await ph.screenshot({ path: path.join(__dirname, 'out', 'ar-phone.png') });
  await t.app.evaluate(({ BrowserWindow }, id) => BrowserWindow.fromId(id).destroy(), phone);
  check('no page errors in Arabic', t.errors.length === 0);
  await t.tab('settings'); await openRow(t, 'Language'); await t.pg.waitForSelector('#pick:not(.hidden)');
  await t.keys('ArrowUp', 'ArrowUp', 'Enter');
  await t.pg.waitForFunction(() => window.IPTV && window.IPTV.ui && window.IPTV.lang === 'en' && window.IPTV.ui.screen === 'main');
  check('and back to English', await t.ev(() => !document.body.getAttribute('dir')) && /Settings/.test(await t.text('#tabs')));
  await t.close();
};

/* Roles and PINs: own PIN, parent PIN, watch-only profiles, forgotten PIN, the phone. */
tests.pins = async () => {
  const PORT = 8793, base = 'http://127.0.0.1:' + PORT;
  let t = await launch(null, { IPTV_REMOTE_PORT: String(PORT) }); await login(t);
  const dir = t.dir;
  const pin = async (d) => { for (const c of d) await t.keys(c); await sleep(320); };
  const padTitle = () => t.text('#pinTitle'), padOpen = () => t.pg.isVisible('#pinpad');
  const rows = () => t.ev(() => window.IPTV.V.viewItems().map((r) => r.n + '=' + r.v));
  const who = async (i) => { await t.ev(() => window.IPTV.showProfiles()); await t.pg.click('.pcard >> nth=' + i); await sleep(250); };
  const prof = () => t.ev(() => window.IPTV.profile.name);
  const toProfiles = async () => { await t.tab('settings'); await sleep(200); await openRow(t, 'Profiles (roles'); await sleep(200); };
  const name = async (v) => { await t.pg.fill('#promptIn', v); await t.keys('Enter'); await sleep(250); };

  check('a profile from before roles existed keeps all its rights', await t.ev(() => { const A = window.IPTV, keep = A.profile; A.profile = { id: 'px', name: 'Old', kid: false }; const r = A.canManage() && !A.isMain(); A.profile = keep; return r; }));
  await t.tab('settings'); await openRow(t, 'Phone remote'); await t.pg.waitForSelector('#remoteBox .rcode');
  const code = (await t.text('#remoteBox .rcode')).replace(/[^0-9]/g, ''); await t.keys('Escape');
  const tok = (await (await fetch(base + '/api/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })).json()).token;
  const rpc = async (m, p) => (await fetch(base + '/api/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Token': tok }, body: JSON.stringify({ m, p }) })).json();
  const state = async () => { const ev = await fetch(base + '/api/events?t=' + tok); const rd = ev.body.getReader(); let buf = ''; for (let i = 0; i < 10 && !/data: .*\n/.test(buf); i++) buf += Buffer.from((await rd.read()).value || []).toString(); await rd.cancel(); return JSON.parse((/data: (.*)/.exec(buf) || [0, '{}'])[1]); };

  /* the main profile makes profiles and sets their role */
  await toProfiles(); 
  await openRow(t, 'Add a profile'); await name('Sam');
  let r = await rows();
  check('a new profile is Normal and watch-only until the main profile says otherwise', r.includes('Role=Normal') && r.some((x) => /^Can change settings.*=Off$/.test(x)));
  await t.keys('Escape'); await openRow(t, 'Add a kid profile'); await name('Lily');
  r = await rows();
  check('a kid profile has the Kid role and no settings switch', r.some((x) => /^Role=Kid/.test(x)) && !r.some((x) => /^Can change/.test(x)));
  await t.keys('Escape');
  check('the list shows the roles', (await rows()).join('|').includes('Me=Main') && (await rows()).some((x) => /^Sam=Normal, watch only/.test(x)) && (await rows()).some((x) => /^Lily=Kid/.test(x)));

  /* a PIN for my own profile */
  await openRow(t, 'Me'); await openRow(t, 'PIN for this profile');
  check('switching the PIN on opens the pad', await padOpen() && /New PIN for Me/.test(await padTitle()));
  await pin('1234');
  check('the new PIN is asked twice', /again/.test(await padTitle()));
  await pin('1235');
  check('a different second PIN is refused', (await t.text('#pinMsg')).includes('Not the same') && await padOpen());
  await pin('1234');
  r = await rows();
  check('PIN is on, kept hashed, and can be changed', !(await padOpen()) && r.some((x) => /^PIN for this profile.*=On$/.test(x)) && r.includes('Change the PIN=')
    && await t.ev(() => { const s = JSON.stringify(window.IPTV.profiles); return /"pin":\{"s":/.test(s) && !/"1234"/.test(s); }));
  await t.shot('pin-settings');
  await t.keys('Escape'); await openRow(t, 'Parent PIN'); await pin('5678'); await pin('5678');
  check('parent PIN switched on', (await rows()).some((x) => /^Parent PIN.*=On$/.test(x)));

  /* a watch-only profile */
  await who(1);
  check('Me to Sam needs no PIN', await prof() === 'Sam' && !(await padOpen()));
  await t.tab('settings'); await t.keys('ArrowDown');
  r = await rows();
  check('watch-only Settings: my profile, switch profile, language, nothing else', r.length === 4 && /^My profile/.test(r[0]) && /^Switch profile/.test(r[1]) && /managed by Me/.test(r[2]) && /^Language/.test(r[3]));
  await t.shot('settings-watch-only');
  await t.tab('live'); await t.keys('ArrowDown', 'ArrowDown', 'h'); await sleep(150);
  check('watch-only: cannot hide categories or choose what kids see', await t.ev(() => Object.keys(window.IPTV.user.hidden.live).length === 0 && !window.IPTV.canMarkKids()) && await t.pg.locator('.kidb').count() === 0);
  check('watch-only: the phone cannot switch accounts', /cannot change accounts/.test((await rpc('accounts')).error || '') && /cannot change accounts/.test((await rpc('account', { idx: 0, total: 1 })).error || ''));
  await t.tab('settings'); await openRow(t, 'My profile');
  r = await rows();
  check('My profile: name and PIN only', r.some((x) => /^Name=Sam/.test(x)) && r.some((x) => /^PIN for this profile.*=Off$/.test(x)) && !r.some((x) => /^Role|^Can change|^Delete|^Start the app/.test(x)) && r.some((x) => /^Me manages the profiles/.test(x)));
  await openRow(t, 'PIN for this profile'); await pin('1111'); await pin('1111');
  check('Sam sets a PIN for himself', await t.ev(() => !!window.IPTV.profile.pin));

  /* leaving the kid profile */
  await who(2);
  check('into the kid profile without a PIN', await prof() === 'Lily');
  await who(0);
  check('kid to Me asks for Me\'s own PIN', await padOpen() && /PIN for Me/.test(await padTitle()) && await prof() === 'Lily');
  await t.shot('pin-pad');
  await pin('0000');
  check('a wrong PIN is refused', await padOpen() && (await t.text('#pinMsg')).includes('Wrong PIN') && await prof() === 'Lily');
  await sleep(1300);   // the state goes out once a second
  const st = await state();
  if (st.pin !== 1) console.log('  state', JSON.stringify(st));
  check('the phone is told a PIN is wanted, never its digits', st.pin === 1 && !/"(1234|0000|0)"|buf/.test(JSON.stringify(st)));
  check('the phone cannot play past the PIN pad', /PIN/.test((await rpc('play', { sig: 'x', idx: 0, k: 'x' })).error || ''));
  for (const k of ['up', 'left', 'ok', 'right', 'ok', 'right', 'ok', 'down', 'left', 'left', 'ok']) { await rpc('key', { name: k }); await sleep(60); }
  await sleep(350);
  check('the PIN typed with the phone\'s arrows and OK lets Me in', await prof() === 'Me' && !(await padOpen()));
  await who(1);
  check('Sam\'s profile asks for Sam\'s PIN', await padOpen() && /PIN for Sam/.test(await padTitle()));
  await t.keys('Escape'); await sleep(150);
  check('Cancel leaves the pad, still Me', !(await padOpen()) && await prof() === 'Me' && await t.ev(() => window.IPTV.ui.screen === 'profiles'));
  await t.keys('Escape');
  await toProfiles(); await openRow(t, 'Sam'); await openRow(t, 'Remove this profile'); await t.keys('Enter'); await sleep(200);
  check('the main profile removes another profile\'s PIN', await t.ev(() => !window.IPTV.profiles.list[1].pin) && !(await rows()).some((x) => /^Remove this profile/.test(x)));
  await who(2); await who(1);
  check('kid to a profile without its own PIN asks for the parent PIN', await padOpen() && /Parent PIN/.test(await padTitle()));
  for (let i = 0; i < 5; i++) await pin('0000');
  check('five wrong PINs make a pause', (await t.text('#pinMsg')).includes('Wait'));
  await pin('5678');
  check('during the pause even the right PIN waits', await padOpen() && await prof() === 'Lily');
  await t.ev(() => { const n = Date.now; Date.now = () => n() + 31000; });
  await pin('5678');
  check('after the pause the parent PIN lets Sam in', await prof() === 'Sam' && !(await padOpen()));

  /* forgotten main PIN: the subscription password */
  await who(0); await t.pg.click('.pforgot'); await t.pg.waitForSelector('#prompt:not(.hidden)');
  check('the password box hides what is typed', await t.ev(() => document.getElementById('promptIn').type === 'password'));
  await name('nope');
  check('a wrong subscription password does not remove the PIN', await prof() === 'Sam' && await t.ev(() => !!window.IPTV.profiles.list[0].pin));
  await who(0); await t.pg.click('.pforgot'); await t.pg.waitForSelector('#prompt:not(.hidden)'); await name('p@ss/1');
  check('the right subscription password removes the main PIN and lets Me in', await prof() === 'Me' && await t.ev(() => !window.IPTV.profiles.list[0].pin));

  /* "can change settings" */
  await toProfiles(); await openRow(t, 'Sam'); await openRow(t, 'Can change settings');
  check('main switches "can change settings" on', (await rows()).some((x) => /^Can change settings.*=On$/.test(x)));
  await who(1);
  await t.tab('settings'); await t.keys('ArrowDown');
  r = await rows();
  check('Sam now has the settings, but not the other profiles', r.some((x) => /^Accounts and playlists/.test(x)) && r.some((x) => /^My profile/.test(x)) && !r.some((x) => /^Profiles \(roles/.test(x)) && await t.ev(() => window.IPTV.canMarkKids()));
  await t.close();

  /* a restart must not be a way around the parent PIN */
  t = await launch(dir, { IPTV_REMOTE_PORT: String(PORT) });
  await t.pg.waitForSelector('#profiles:not(.hidden)');
  await t.pg.click('.pcard >> nth=0'); await sleep(250);
  check('after a restart a non-kid profile still needs the parent PIN', await padOpen() && /Parent PIN/.test(await padTitle()));
  await t.keys('Escape'); await sleep(150);
  await t.pg.click('.pcard >> nth=2'); await sleep(300);
  check('and the kid profile opens freely', !(await padOpen()) && await prof() === 'Lily' && await t.ev(() => window.IPTV.ui.screen === 'main'));
  await t.close();
};

/* Switching between saved accounts from the phone. */
/* Profiles from the phone: list, switch, and the PIN stays on the device's own pad. */
tests.remoteprof = async () => {
  const PORT = 8795, base = 'http://127.0.0.1:' + PORT;
  const t = await launch(null, { IPTV_REMOTE_PORT: String(PORT) }); await login(t);
  await t.tab('settings'); await openRow(t, 'Phone remote'); await t.pg.waitForSelector('#remoteBox .rcode');
  const code = (await t.text('#remoteBox .rcode')).replace(/[^0-9]/g, ''); await t.keys('Escape');
  const tok = (await (await fetch(base + '/api/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })).json()).token;
  const rpc = async (m, p) => (await fetch(base + '/api/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Token': tok }, body: JSON.stringify({ m, p }) })).json();
  const prof = () => t.ev(() => window.IPTV.profile.name), padOpen = () => t.pg.isVisible('#pinpad');
  check('one profile: nothing to switch', (await rpc('profiles')).profiles.length === 1);
  await t.ev(() => { const A = window.IPTV; A.profiles.list.push({ id: 'p1', name: 'Sam', kid: false, manage: false }, { id: 'p2', name: 'Lulu', kid: true }); A.profiles.list[0].pin = A.pinMake('2468'); A.profiles.kidPin = A.pinMake('1357'); A.saveProfiles(); });
  let l = (await rpc('profiles')).profiles;
  check('the phone gets names, kid and lock marks, never a PIN', l.length === 3 && l[0].on === 1 && l[0].lock === 1 && l[1].n === 'Sam' && l[2].kid === 1 && !/2468|1357|"h"|"pin"/.test(JSON.stringify(l)));
  check('a stale list is refused', !!(await rpc('profile', { idx: 1, total: 2, n: 'Sam' })).error && !!(await rpc('profile', { idx: 1, total: 3, n: 'Other' })).error);
  let r = await rpc('profile', { idx: 1, total: 3, n: 'Sam' }); await sleep(300);
  check('switch to a profile without PIN', r.ok === 1 && !r.pin && await prof() === 'Sam' && await t.ev(() => window.IPTV.ui.screen === 'main'));
  check('a watch-only profile may still switch profile, but not account', !!(await rpc('accounts')).error);
  r = await rpc('profile', { idx: 0, total: 3, n: (await rpc('profiles')).profiles[0].n }); await sleep(300);
  check('a profile with a PIN: the pad opens on the PC, nothing switches yet', r.ok === 1 && r.pin === 1 && await padOpen() && await prof() === 'Sam');
  check('while the pad is open the phone cannot ask again', !!(await rpc('profile', { idx: 2, total: 3, n: 'Lulu' })).error);
  for (const d of '2468') await t.keys(d); await sleep(400);
  check('the right PIN on the PC finishes the switch', !(await padOpen()) && await prof() !== 'Sam');
  await t.tab('vod'); await t.pg.waitForSelector('#items .cell'); await t.keys('ArrowDown', 'ArrowRight', 'Enter'); await t.pg.waitForSelector('.detail'); await t.keys('Enter');
  check('movie plays', await t.playing(0.3));
  r = await rpc('profile', { idx: 2, total: 3, n: 'Lulu' }); await sleep(400);
  check('switching while a movie plays stops it and enters the kid profile', r.ok === 1 && await prof() === 'Lulu' && await t.ev(() => !window.IPTV.player.active && window.IPTV.ui.screen === 'main'));
  r = await rpc('profile', { idx: 1, total: 3, n: 'Sam' }); await sleep(300);
  check('leaving the kid profile from the phone asks the parent PIN on the PC', r.pin === 1 && await padOpen() && /Parent PIN/.test(await t.text('#pinTitle')) && await prof() === 'Lulu');
  for (const name of ['up', 'left', 'ok', 'right', 'right', 'ok', 'down', 'left', 'ok', 'down', 'left', 'ok']) await rpc('key', { name });   // 1 3 5 7 with the phone's arrows
  await sleep(500);
  check('the phone can type it with its arrows', !(await padOpen()) && await prof() === 'Sam');

  /* the real page */
  const phone = await t.app.evaluate(async ({ BrowserWindow }, url) => {
    const w = new BrowserWindow({ width: 400, height: 820, show: true, webPreferences: { partition: 'phone-prof' } });
    await w.loadURL(url).catch(() => {}); return w.id;
  }, base + '/#t=' + tok);
  const ph = (await t.app.windows()).find((w) => w.url().indexOf(base) === 0) || (await t.app.waitForEvent('window'));
  await ph.waitForSelector('#profBtn:not(.hidden)');
  check('phone page: Switch profile button names the active one', (await ph.innerText('#profBtn')).includes('now: Sam'));
  await ph.click('#profBtn'); await ph.waitForSelector('#sheet:not(.hidden)');
  check('the sheet lists the other profiles', await ph.locator('#sheetBtns button').count() === 3 && /Lulu · Kid/.test(await ph.innerText('#sheetBtns')) && /PIN/.test(await ph.innerText('#sheetBtns')) && !(await ph.innerText('#sheetBtns')).includes('Sam'));
  await ph.screenshot({ path: path.join(__dirname, 'out', 'phone-profiles.png') });
  await ph.click('#sheetBtns >> text=Lulu');
  await t.pg.waitForFunction(() => window.IPTV.profile.name === 'Lulu' && window.IPTV.ui.screen === 'main');
  await ph.waitForFunction(() => document.getElementById('profBtn').textContent.indexOf('now: Lulu') >= 0);
  check('tapping one switches the PC and the button follows', true);
  await t.ev(() => window.IPTV.showProfiles()); await sleep(1300);
  await ph.waitForFunction(() => document.getElementById('profBtn').textContent.indexOf('Choose a profile') >= 0);
  await ph.click('#profBtn'); await ph.waitForSelector('#sheet:not(.hidden)');
  check('on "Who is watching?" every profile is offered', await ph.locator('#sheetBtns button').count() === 4);
  await ph.click('#sheetBtns >> text=Lulu'); await sleep(400);
  check('and a kid profile is entered from there', await prof() === 'Lulu' && await t.ev(() => window.IPTV.ui.screen === 'main'));
  await t.app.evaluate(({ BrowserWindow }, id) => BrowserWindow.fromId(id).destroy(), phone);
  check('no page errors', t.errors.length === 0);
  await t.close();
};

tests.remoteacc = async () => {
  const PORT = 8792, base = 'http://127.0.0.1:' + PORT;
  const t = await launch(null, { IPTV_REMOTE_PORT: String(PORT) }); await login(t);
  await t.tab('settings'); await openRow(t, 'Accounts and playlists'); await t.pg.click('text=Add another account');
  await t.pg.waitForSelector('#login:not(.hidden)');
  await t.pg.fill('#fServer', SERVER); await t.pg.fill('#fUser', 'user2'); await t.pg.fill('#fPass', 'pass2'); await t.pg.click('[data-f=go]');
  await t.pg.waitForFunction(() => document.getElementById('items').textContent.indexOf('Other 1') >= 0);
  await t.tab('settings'); await openRow(t, 'Phone remote');
  await t.pg.waitForSelector('#remoteBox .rcode');
  const code = (await t.text('#remoteBox .rcode')).replace(/[^0-9]/g, '');
  await t.keys('Escape');
  const tok = (await (await fetch(base + '/api/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })).json()).token;
  const rpc = async (m, p) => (await fetch(base + '/api/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Token': tok }, body: JSON.stringify({ m, p }) })).json();
  const state = async () => { const ev = await fetch(base + '/api/events?t=' + tok); const rd = ev.body.getReader(); let buf = ''; for (let i = 0; i < 10 && !/data: .*\n/.test(buf); i++) buf += Buffer.from((await rd.read()).value || []).toString(); await rd.cancel(); return JSON.parse((/data: (.*)/.exec(buf) || [0, '{}'])[1]); };

  const accs = await rpc('accounts');
  check('the phone sees the accounts by number, the second one active', accs.accounts.length === 2 && accs.accounts[0].n === 'Account 1 (Xtream)' && accs.accounts[1].n === 'Account 2 (Xtream)' && accs.accounts[0].on === 0 && accs.accounts[1].on === 1);
  const s1 = await state();
  check('state tells how many accounts and which is active', s1.accs === 2 && s1.acc === 1);
  check('account names, usernames and the server never reach the phone', !/user|pass|127\.0\.0\.1|8765|"id"/.test(JSON.stringify([accs, s1])));
  check('a stale account list is refused', !!(await rpc('account', { idx: 0, total: 3 })).error && !!(await rpc('account', { idx: 5, total: 2 })).error);
  check('choosing the active account does nothing', (await rpc('account', { idx: 1, total: 2 })).same === 1);
  const live2 = await rpc('list', { type: 'live', limit: 5 });
  const other2 = await rpc('list', { type: 'live', q: 'other 1' });
  await rpc('play', { sig: live2.sig, idx: 0, k: live2.items[0].k }); await t.playing(0.3);
  const sw = await rpc('account', { idx: 0, total: 2 });
  await t.pg.waitForFunction(() => window.IPTV.ui.screen === 'main' && window.IPTV.accounts.indexOf(window.IPTV.account) === 0 && !!window.IPTV.data.live, null, { timeout: 15000 });
  check('switch account from the phone, even while something plays', sw.ok === 1 && sw.n === 'Account 1 (Xtream)' && await t.ev(() => !window.IPTV.player.active));
  const live1 = await rpc('list', { type: 'live', limit: 5 });
  await sleep(1300);   // the state goes out once a second
  check('the phone now gets the other account\'s channels', other2.total > 0 && (await rpc('list', { type: 'live', q: 'other 1' })).total === 0 && live1.items.length === 5 && live1.sig !== live2.sig && (await state()).acc === 0);
  check('a list from the other account is refused', !!(await rpc('play', { sig: live2.sig, idx: 0, k: live2.items[0].k })).error);

  /* the real page */
  const phone = await t.app.evaluate(async ({ BrowserWindow }, url) => {
    const w = new BrowserWindow({ width: 400, height: 820, show: true, webPreferences: { partition: 'phone-acc' } });
    await w.loadURL(url); return w.id;
  }, base + '/#t=' + tok);
  const ph = (await t.app.windows()).find((w) => w.url().indexOf(base) === 0) || (await t.app.waitForEvent('window'));
  await ph.waitForSelector('#accBtn:not(.hidden)');
  check('phone page: Switch account button names the active one', (await ph.innerText('#accBtn')).includes('now: Account 1'));
  await ph.click('#nav >> text=Live'); await ph.waitForFunction(() => document.querySelectorAll('#items .row').length > 0);
  const before = await ph.innerText('#items .row >> nth=0');
  await ph.click('#nav >> text=Remote'); await ph.click('#accBtn');
  await ph.waitForSelector('#sheet:not(.hidden)');
  check('the sheet offers only the other account', await ph.locator('#sheetBtns button').count() === 2 && (await ph.innerText('#sheetBtns')).includes('Account 2 (Xtream)') && !(await ph.innerText('#sheet')).includes('user'));
  await ph.screenshot({ path: path.join(__dirname, 'out', 'phone-accounts.png') });
  await ph.click('#sheetBtns >> text=Account 2');
  await t.pg.waitForFunction(() => window.IPTV.accounts.indexOf(window.IPTV.account) === 1 && window.IPTV.ui.screen === 'main' && !!window.IPTV.data.live, null, { timeout: 15000 });
  await ph.waitForFunction(() => document.getElementById('accBtn').textContent.indexOf('now: Account 2') >= 0);
  await ph.click('#nav >> text=Live'); await ph.waitForFunction((b) => { const r = document.querySelector('#items .row'); return r && r.innerText !== b; }, before);
  check('tapping it switches the PC and the phone lists follow', (await ph.innerText('#items')).includes('Other 1'));
  await t.app.evaluate(({ BrowserWindow }, id) => BrowserWindow.fromId(id).destroy(), phone);
  await t.close();
};

/* The TV's phone remote: the TV build in Electron, its JS service (tv/service) under Node with a
   stand-in for the TV's message bus (test/fake-webos, test/luna-shim.js), and a phone over HTTP. */
tests.tvremote = async () => {
  if (process.env.IPTV_EXE) { console.log('  (skipped for a packaged PC build)'); return; }
  const cp = require('child_process');
  const LUNA = 8796, PORT = 8797, base = 'http://127.0.0.1:' + PORT;
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'iptv-tvr-')), svc = out + '-service';
  cp.execFileSync(process.execPath, [path.join(ROOT, 'build', 'make-tv.js'), out]);
  check('TV build packs the service with the phone page', ['service.js', 'server.js', 'services.json', 'package.json', 'qrcode.js', 'page/index.html', 'page/remote.js', 'page/fonts/outfit-latin.woff2'].every((f) => fs.existsSync(path.join(svc, f)))
    && fs.existsSync(path.join(out, 'remote.js')));
  check('service code is plain enough for the TV (Node 8)', ['service.js', 'server.js'].every((f) => { try { require('acorn').parse(fs.readFileSync(path.join(svc, f), 'utf8'), { ecmaVersion: 2017 }); return true; } catch (e) { console.log('  ' + f + ': ' + e.message); return false; } }));
  fs.writeFileSync(path.join(out, 'luna-shim.js'), fs.readFileSync(path.join(__dirname, 'luna-shim.js'), 'utf8').split('LUNA_PORT').join(LUNA).split('REMOTE_PORT').join(PORT));
  fs.writeFileSync(path.join(out, 'index.html'), fs.readFileSync(path.join(out, 'index.html'), 'utf8').replace('<script src="platform.js">', '<script src="luna-shim.js"></script>\n<script src="platform.js">'));
  const service = cp.spawn(process.execPath, ['service.js'], { cwd: svc, env: Object.assign({}, process.env, { NODE_PATH: path.join(__dirname, 'fake-webos'), LUNA_PORT: String(LUNA) }) });
  let svcErr = '';
  service.stderr.on('data', (d) => { svcErr += d; });
  await new Promise((r) => service.stdout.once('data', r));
  const t = await launch(null, { IPTV_APP_DIR: out });
  try {
    const post = async (p, body, tok) => {
      const r = await fetch(base + p, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { 'X-Token': tok } : {}), body: JSON.stringify(body) });
      return { status: r.status, body: await r.json().catch(() => ({})) };
    };
    const luna = async (m, body, sender) => (await fetch('http://127.0.0.1:' + LUNA + '/' + m, { method: 'POST', headers: { 'X-Sender': sender }, body: JSON.stringify(body) })).json();
    await login(t);
    check('TV platform with the remote', await t.ev(() => window.IPTV.plat.name === 'tv' && window.IPTV.plat.hasRemote));
    check('TV remote is off until switched on', await fetch(base + '/').then(() => false, () => true));
    await t.tab('settings'); await openRow(t, 'Phone remote');
    await t.pg.waitForSelector('#remoteBox .rcode');
    const code = (await t.text('#remoteBox .rcode')).replace(/[^0-9]/g, '');
    const box = await t.text('#remoteBox');
    check('TV pairing box: QR code, address, 6-digit code, TV wording', code.length === 6 && await t.pg.locator('#remoteBox .rqr img').count() === 1 && (await t.text('#remoteBox .raddr')).includes(':' + PORT)
      && /same Wi-Fi as this TV/.test(box) && /while Joudify is open on the TV/.test(box) && !/Windows|PC/.test(box));
    await t.shot('tv-remote-pair');
    await t.ev(() => { const e = new Event('keydown', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'keyCode', { value: 461 }); document.body.dispatchEvent(e); }); await sleep(150);
    check('Back closes the pairing box', !(await t.pg.isVisible('#remoteBox')));
    check('no "start with Windows" row on the TV', await t.ev(() => window.IPTV.V.viewItems().every((r) => r.n.indexOf('Windows') < 0) && window.IPTV.V.viewItems().some((r) => r.n.indexOf('Connect a phone') === 0)));

    const page = await fetch(base + '/');
    check('TV serves the phone page with a strict CSP', page.status === 200 && (await page.text()).includes('Joudify Remote') && /script-src 'self'/.test(page.headers.get('content-security-policy') || ''));
    check('TV serves script, style, icon and font', (await Promise.all(['/remote.js', '/remote.css', '/icon.png', '/manifest.json', '/fonts/outfit-latin.woff2'].map((p) => fetch(base + p).then((r) => r.status)))).every((x) => x === 200));
    check('TV serves nothing else', (await Promise.all(['/service.js', '/server.js', '/fonts/..%2fservice.js', '/page/index.html'].map((p) => fetch(base + p).then((r) => r.status)))).every((x) => x === 404));
    check('TV drops a request with a foreign Host header', await new Promise((res) => {
      const rq = require('http').get({ host: '127.0.0.1', port: PORT, path: '/', headers: { Host: 'evil.example' } }, () => res(false));
      rq.on('error', () => res(true));
    }));
    check('TV commands need pairing', (await post('/api/rpc', { m: 'hello' })).status === 401 && (await fetch(base + '/api/events?t=nope')).status === 401);
    const N = '00112233445566778899aabbccddeeff';
    const ping = await (await fetch(base + '/api/ping?n=' + N)).json();
    check('TV answers the finder and says it is a TV', ping.joudify === 1 && ping.kind === 'tv' && /^[0-9a-f]{64}$/.test(ping.proof));
    check('TV refuses a wrong code', (await post('/api/pair', { code: code === '000000' ? '000001' : '000000' })).status === 403);
    const paired = await post('/api/pair', { code });
    const tok = paired.body.token || '';
    check('TV pairs with the right code, once', paired.status === 200 && tok.length === 32 && (await post('/api/pair', { code })).status === 403
      && ping.proof === require('crypto').createHmac('sha256', tok).update(N).digest('hex'));
    check('the TV app keeps the pairing in its own storage', await t.ev((x) => JSON.parse(localStorage.getItem('iptv.remote')).token === x, tok));
    const classes = path.join(ROOT, 'android', 'out', 'classes');
    if (fs.existsSync(path.join(classes, 'com', 'yusif', 'joudifyremote', 'Finder.class'))) {
      const finder = (...a) => cp.spawnSync('java', ['-cp', classes, 'com.yusif.joudifyremote.Finder'].concat(a), { encoding: 'utf8' }).stdout.trim();
      check('Android finder: knows the TV among several pairings', finder('127.0.0.1', String(PORT), 'a'.repeat(32), tok, 'b'.repeat(32)) === '127.0.0.1:' + PORT + ' proven tv');
      check('Android finder: a TV it is not paired with gets no token', finder('127.0.0.1', String(PORT), 'a'.repeat(32)) === '127.0.0.1:' + PORT + ' unproven tv');
    } else console.log('  (Android app not built here: finder checks skipped)');

    const rpc = async (m, p) => (await post('/api/rpc', { m, p }, tok)).body;
    const hello = await rpc('hello');
    check('TV hello: sections, device name, no volume', hello.ok === 1 && hello.types.join() === 'live,vod,series,fav,recent' && hello.device === 'TV' && hello.hasVolume === false);
    const live = await rpc('list', { type: 'live', cat: '*', offset: 0, limit: 10 });
    const vod = await rpc('list', { type: 'vod' });
    check('TV lists', live.items.length === 10 && live.total > 10 && vod.items.length > 0);
    const all = JSON.stringify([hello, live, vod]);
    check('nothing sent from the TV holds the login or a stream address', !all.includes('p@ss') && !all.includes('/live/') && !all.includes('/movie/') && !all.includes('m3u8') && !/"(url|u|x|c)":/.test(all) && !/"id":"?[0-9]/.test(JSON.stringify([live, vod])));
    check('play a channel on the TV from the phone', (await rpc('play', { sig: live.sig, idx: 2, k: live.items[2].k })).ok === 1 && await t.playing(0.3)
      && (await t.text('#osdTitle')).includes(live.items[2].n));
    const ev = await fetch(base + '/api/events?t=' + tok);
    const reader = ev.body.getReader(); let buf = '';
    for (let i = 0; i < 20 && !/data: .*"now"/.test(buf); i++) buf += Buffer.from((await reader.read()).value || []).toString();
    const st = JSON.parse((/data: (.*"now".*)/.exec(buf) || [0, '{}'])[1]);
    check('the phone is told what plays on the TV', st.screen === 'player' && st.now && st.now.n === live.items[2].n && st.vol == null && !JSON.stringify(st).includes('p@ss'));
    await sleep(400);
    check('the TV counts connected phones', await t.ev(() => new Promise((r) => window.IPTV.plat.remote.info().then((i) => r(i.phones)))) === 1);
    await reader.cancel();
    await rpc('ctl', { a: 'next' }); await sleep(300);
    check('next channel on the TV', (await t.text('#osdTitle')).includes(live.items[3].n));
    check('volume is refused politely on the TV', (await rpc('ctl', { a: 'volBy', v: 0.05 })).ok === 1 && await t.ev(() => window.IPTV.ui.screen === 'player'));
    check('stop on the TV', (await rpc('ctl', { a: 'stop' })).ok === 1 && await t.ev(() => window.IPTV.ui.screen === 'main'));
    await t.tab('live');
    await rpc('key', { name: 'down' }); await sleep(150);
    check('arrow keys reach the TV app', await t.ev(() => window.IPTV.ui.zone !== 'tabs'));
    await rpc('key', { name: 'back' }); await sleep(150);
    check('Back from the phone is the TV remote\'s Back', await t.ev(() => window.IPTV.ui.zone === 'tabs'));
    const tvAcc = await rpc('accounts');
    check('TV: accounts by number only', tvAcc.accounts.length === 1 && tvAcc.accounts[0].n === 'Account 1 (Xtream)' && tvAcc.accounts[0].on === 1 && !/user|127\.0/.test(JSON.stringify(tvAcc)));
    check('typing needs a text box on the TV', /on the TV first/.test((await rpc('text', { value: 'x' })).error || ''));

    /* the real page in a phone-sized window says TV */
    const phone = await t.app.evaluate(async ({ BrowserWindow }, url) => {
      const w = new BrowserWindow({ width: 400, height: 820, show: true, webPreferences: { partition: 'phone-tv' } });
      await w.loadURL(url); return w.id;
    }, base + '/#t=' + tok);
    const pp = (await t.app.windows()).find((w) => w.url().indexOf(base) === 0) || (await t.app.waitForEvent('window'));
    await pp.waitForSelector('#app:not(.hidden)');
    await pp.waitForFunction(() => document.querySelector('.dev').textContent === 'TV');
    await pp.waitForFunction(() => document.getElementById('status').className.indexOf('on') >= 0);
    check('phone page: connected to the TV, no volume row, no Switch outside the app', !(await pp.isVisible('#volRow')) && !(await pp.isVisible('#swBtn')) && (await pp.innerText('#offline')).includes('on the TV'));
    await pp.screenshot({ path: path.join(__dirname, 'out', 'phone-tv.png') });
    await t.app.evaluate(({ BrowserWindow }, id) => BrowserWindow.fromId(id).destroy(), phone);

    check('only the Joudify app may talk to the service', (await luna('reset', {}, 'com.other.app')).returnValue === false && (await luna('open', {}, 'com.other.app')).token === undefined
      && (await rpc('hello')).ok === 1);
    await t.tab('settings'); await openRow(t, 'Disconnect all phones'); await t.keys('Enter'); await sleep(500);
    check('disconnect all phones on the TV: the old pairing stops working', (await post('/api/rpc', { m: 'hello' }, tok)).status === 401
      && await t.ev((x) => { const c = JSON.parse(localStorage.getItem('iptv.remote')); return c.token.length === 32 && c.token !== x; }, tok));
    await openRow(t, 'Phone remote'); await sleep(500);
    check('switching the TV remote off closes the port', await fetch(base + '/').then(() => false, () => true) && await t.ev(() => !JSON.parse(localStorage.getItem('iptv.remote')).enabled));
    await openRow(t, 'Phone remote'); await t.pg.waitForSelector('#remoteBox .rcode');
    check('and on again', (await fetch(base + '/')).status === 200);
    await t.close(); await sleep(700);
    check('closing the TV app stops the remote', await fetch(base + '/').then(() => false, () => true));
    check('the service reported no errors', svcErr === '');
    if (svcErr) console.log(svcErr);
  } finally { service.kill(); try { await t.close(); } catch (e) {} }
};

tests.migrate = async () => {
  const t = await launch(); await t.pg.waitForSelector('#login:not(.hidden)');
  await t.ev((srv) => {     // what the previous version of the app left behind
    localStorage.setItem('iptv.account', JSON.stringify({ server: 'http://' + srv, username: 'user', password: 'p@ss/1' }));
    localStorage.setItem('iptv.favs', JSON.stringify([{ t: 'live', id: 1003, n: 'Channel 3', c: '4', i: '', x: '' }]));
    localStorage.setItem('iptv.settings', JSON.stringify({ autoLast: false, showHidden: false, fmt: 'ts' }));
  }, SERVER);
  await sleep(200); await t.close();
  const t2 = await launch(t.dir);
  await t2.pg.waitForSelector('#items .row', { timeout: 15000 });
  check('old saved login still works after the update', true);
  check('old favorites are kept', (await t2.text('#items')).includes('Channel 3') && await t2.pg.locator('#items .star').count() === 1);
  check('old settings are kept, new ones get defaults', await t2.ev(() => window.IPTV.settings.fmt === 'ts' && window.IPTV.settings.grid === true));
  check('plaintext password removed from localStorage', !(await t2.ev(() => JSON.stringify(localStorage))).includes('p@ss'));
  await t2.close();
};

(async () => {
  const srv = await mock.start(8765);
  const want = process.argv.slice(2);
  for (const name of Object.keys(tests)) {
    if (want.length && want.indexOf(name) < 0) continue;
    current = name; console.log(name);
    mock.state.mode = 'hls'; mock.state.delay = 0; mock.state.down = false; mock.state.hits = {}; mock.state.posters = false;
    try { await tests[name](); } catch (e) { console.log('  ERROR ' + e.message.split('\n')[0]); failed.push(name + ': ' + e.message.split('\n')[0]); }
  }
  srv.close();
  console.log(failed.length ? '\nFAILED:\n  ' + failed.join('\n  ') : '\nALL PASSED');
  process.exit(failed.length ? 1 : 0);
})();
