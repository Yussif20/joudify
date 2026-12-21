/* Assembles the LG webOS TV app from this repo:  npm run tv  [-- <app folder> [<service folder>]]
   Shared files come from app/, the TV-only ones from tv/. The default output is the
   sibling folder ..\lg-iptv\app. An existing config.js there (optional auto-login,
   may hold a real login) is never read or replaced.
   The phone remote's JS service (tv/service + the phone page of remote/) goes next to it, into
   ..\lg-iptv\service; package the two together:  ares-package app service */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'app');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, '..', 'lg-iptv', 'app'));
const SVC = path.resolve(process.argv[3] || (path.basename(OUT) === 'app' ? path.join(OUT, '..', 'service') : OUT + '-service'));

const SHARED = ['lang.js', 'core.js', 'parse.js', 'worker.js', 'sources.js', 'views.js', 'player.js', 'input.js',
  'profiles.js', 'remote.js', 'boot.js', 'style.css'];
const DROP_TAGS = ['lib/hls.min.js', 'lib/mpegts.js', 'downloads.js', 'update.js'];

function copy(from, to) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); }

fs.mkdirSync(OUT, { recursive: true });

/* remove what an older build left, except config.js */
fs.readdirSync(OUT).forEach((f) => {
  if (f === 'config.js') return;
  fs.rmSync(path.join(OUT, f), { recursive: true, force: true });
});

SHARED.forEach((f) => copy(path.join(SRC, f), path.join(OUT, f)));
fs.readdirSync(path.join(SRC, 'fonts')).forEach((f) => copy(path.join(SRC, 'fonts', f), path.join(OUT, 'fonts', f)));
copy(path.join(ROOT, 'tv', 'platform.js'), path.join(OUT, 'platform.js'));
copy(path.join(ROOT, 'tv', 'appinfo.json'), path.join(OUT, 'appinfo.json'));

let html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
DROP_TAGS.forEach((t) => {
  const tag = '<script src="' + t + '"></script>';
  if (!html.includes(tag)) throw new Error('index.html: script tag not found: ' + t);
  html = html.replace(new RegExp('[ \\t]*' + tag.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&') + '\\r?\\n'), '');
});
html = html.split('src="icon.png"').join('src="largeIcon.png"');   /* icon.png is only 80 px on the TV */
/* webOS loads the app from file://, where old Chromium does not count the app's own files as 'self' */
const csp = html.match(/content="(default-src[^"]*)"/);
if (!csp) throw new Error('index.html: CSP not found');
html = html.replace(csp[1], csp[1].split("'self'").join("'self' file:").replace(' iptv-file:', ''));
fs.writeFileSync(path.join(OUT, 'index.html'), html);

if (!fs.existsSync(path.join(OUT, 'config.js'))) {
  fs.writeFileSync(path.join(OUT, 'config.js'),
    '/* Optional auto-login for your own TV. Never share or commit this file once filled in. */\nwindow.IPTV_CONFIG = {};\n');
}

/* launcher icons: 80x80 and 130x130 (ffmpeg if there is one, else the big icon as it is) */
function icon(size, name) {
  const to = path.join(OUT, name);
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(ROOT, 'build', 'icon.png'),
    '-vf', 'scale=' + size + ':' + size + ':flags=lanczos', to]);
  if (r.status !== 0 || !fs.existsSync(to)) copy(path.join(ROOT, 'build', 'icon.png'), to);
}
icon(80, 'icon.png');
icon(130, 'largeIcon.png');

/* the phone remote's service: its own code, the phone page it serves, the QR code maker */
fs.rmSync(SVC, { recursive: true, force: true });
['service.js', 'server.js', 'package.json', 'services.json'].forEach((f) => copy(path.join(ROOT, 'tv', 'service', f), path.join(SVC, f)));
['index.html', 'remote.js', 'remote.css', 'manifest.json'].forEach((f) => copy(path.join(ROOT, 'remote', f), path.join(SVC, 'page', f)));
copy(path.join(SRC, 'icon.png'), path.join(SVC, 'page', 'icon.png'));
fs.readdirSync(path.join(SRC, 'fonts')).filter((f) => /\.woff2$/.test(f)).forEach((f) => copy(path.join(SRC, 'fonts', f), path.join(SVC, 'page', 'fonts', f)));
const apk = path.join(ROOT, 'remote', 'joudify-remote.apk');          /* the Android app, if it was built (npm run apk) */
if (fs.existsSync(apk)) copy(apk, path.join(SVC, 'page', 'joudify-remote.apk'));
copy(path.join(ROOT, 'node_modules', 'qrcode-generator', 'dist', 'qrcode.js'), path.join(SVC, 'qrcode.js'));

console.log('TV app written to ' + OUT + '\nTV service written to ' + SVC);
