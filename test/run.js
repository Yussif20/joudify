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

async function launch(dir) {
  dir = dir || fs.mkdtempSync(path.join(os.tmpdir(), 'iptv-test-'));
  const app = await _electron.launch({ args: [ROOT], env: Object.assign({}, process.env, { IPTV_TEST: '1', IPTV_USER_DATA: dir }) });
  const pg = await app.firstWindow();
  pg.on('pageerror', (e) => { console.log('  PAGEERROR ' + e.message); failed.push(current + ': page error ' + e.message); });
  const keys = async (...ks) => { for (const k of ks) { await pg.keyboard.press(k); await sleep(40); } };
  const playing = (min) => pg.waitForFunction((m) => document.getElementById('video').currentTime > m, min || 0.5, { timeout: 20000 }).then(() => true, () => false);
  return { app, pg, dir, keys, playing, text: (sel) => pg.innerText(sel), close: () => app.close() };
}
async function login(t, user, pass) {
  await t.pg.waitForSelector('#login:not(.hidden)');
  await t.pg.fill('#fServer', SERVER); await t.pg.fill('#fUser', user || 'user'); await t.pg.fill('#fPass', pass || 'p@ss/1');
  await t.pg.click('.field.btn');
  await t.pg.waitForSelector('#items .row');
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
  await t.keys('ArrowDown', 'ArrowRight', 'Enter');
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
  check('typing h/f in search does not trigger shortcuts', await t.pg.inputValue('#q') === 'channel 1' && await t.pg.locator('#items .row').count() > 0);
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

(async () => {
  const srv = await mock.start(8765);
  const want = process.argv.slice(2);
  for (const name of Object.keys(tests)) {
    if (want.length && want.indexOf(name) < 0) continue;
    current = name; console.log(name);
    mock.state.mode = 'hls'; mock.state.delay = 0; mock.state.down = false; mock.state.hits = {};
    try { await tests[name](); } catch (e) { console.log('  ERROR ' + e.message.split('\n')[0]); failed.push(name + ': ' + e.message.split('\n')[0]); }
  }
  srv.close();
  console.log(failed.length ? '\nFAILED:\n  ' + failed.join('\n  ') : '\nALL PASSED');
  process.exit(failed.length ? 1 : 0);
})();
