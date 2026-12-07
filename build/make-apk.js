/* Builds the Android app (android/) into remote/joudify-remote.apk:  npm run apk
   No Gradle: aapt2 + javac + d8 + zipalign + apksigner from the Android SDK, in that order.
   Needs: the Android SDK (ANDROID_HOME, or %LOCALAPPDATA%\Android\Sdk) with a platform and
   build-tools, and a JDK for javac (JAVA_HOME, PATH or the usual install folders).
   The signing key is made once in android/sign/ (git-ignored). Keep that folder: an APK signed
   with another key cannot update the installed app (the phone must uninstall it first). */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'android');
const OUT = path.join(SRC, 'out');
const APK = path.join(ROOT, 'remote', 'joudify-remote.apk');
const WIN = process.platform === 'win32';
const pkg = require(path.join(ROOT, 'package.json'));

function fail(msg) { console.error('\n' + msg); process.exit(1); }
function newest(dir) {
  if (!fs.existsSync(dir)) return null;
  const v = fs.readdirSync(dir).filter((n) => fs.statSync(path.join(dir, n)).isDirectory())
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return v.length ? path.join(dir, v[v.length - 1]) : null;
}
function run(cmd, args, opts) {
  const bat = /\.(bat|cmd)$/i.test(cmd);
  const r = bat ? spawnSync('cmd.exe', ['/d', '/s', '/c', '"' + [cmd].concat(args).map((a) => '"' + a + '"').join(' ') + '"'], Object.assign({ encoding: 'utf8', windowsVerbatimArguments: true }, opts))
    : spawnSync(cmd, args, Object.assign({ encoding: 'utf8' }, opts));
  if (r.status !== 0) fail(path.basename(cmd) + ' failed:\n' + (r.stdout || '') + (r.stderr || '') + (r.error ? r.error.message : ''));
  return r.stdout || '';
}
function walk(dir, ext, out) {
  out = out || [];
  fs.readdirSync(dir).forEach((n) => {
    const p = path.join(dir, n);
    if (fs.statSync(p).isDirectory()) walk(p, ext, out); else if (p.endsWith(ext)) out.push(p);
  });
  return out;
}
function findJavac() {
  const exe = WIN ? 'javac.exe' : 'javac', places = [];
  if (process.env.JAVA_HOME) places.push(path.join(process.env.JAVA_HOME, 'bin', exe));
  (process.env.PATH || '').split(path.delimiter).forEach((d) => places.push(path.join(d, exe)));
  ['Eclipse Adoptium', 'Java', 'Microsoft', 'Android\\Android Studio'].forEach((d) => {
    const base = path.join(process.env.ProgramFiles || 'C:\\Program Files', d);
    if (!fs.existsSync(base)) return;
    places.push(path.join(base, 'jbr', 'bin', exe));
    fs.readdirSync(base).forEach((n) => places.push(path.join(base, n, 'bin', exe)));
  });
  return places.find((p) => fs.existsSync(p));
}

const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
const tools = newest(path.join(sdk, 'build-tools'));
const platform = newest(path.join(sdk, 'platforms'));
if (!tools || !platform) fail('Android SDK not found (looked in ' + sdk + '). Set ANDROID_HOME.');
const androidJar = path.join(platform, 'android.jar');
const javac = findJavac();
if (!javac) fail('No Java compiler (javac). Install a JDK, for example:\n  winget install EclipseAdoptium.Temurin.21.JDK\nthen open a new terminal and run  npm run apk  again.');
const javaBin = path.dirname(javac);
const env = Object.assign({}, process.env, { JAVA_HOME: path.dirname(javaBin), PATH: javaBin + path.delimiter + process.env.PATH });
const tool = (n) => path.join(tools, n + (WIN ? (n === 'd8' || n === 'apksigner' ? '.bat' : '.exe') : ''));

fs.rmSync(OUT, { recursive: true, force: true });
['gen', 'classes', 'dex', 'res'].forEach((d) => fs.mkdirSync(path.join(OUT, d), { recursive: true }));

/* resources: the ones in android/res plus the launcher icon from the PC app */
fs.cpSync(path.join(SRC, 'res'), path.join(OUT, 'res'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'res', 'mipmap-xxhdpi'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'app', 'icon.png'), path.join(OUT, 'res', 'mipmap-xxhdpi', 'ic_launcher.png'));

const versionCode = pkg.version.split('.').reduce((n, x) => n * 100 + (parseInt(x, 10) || 0), 0) * 1000 + Math.floor(Date.now() / 86400000) % 1000;
run(tool('aapt2'), ['compile', '--dir', path.join(OUT, 'res'), '-o', path.join(OUT, 'res.zip')]);
run(tool('aapt2'), ['link', '-o', path.join(OUT, 'base.apk'), '-I', androidJar, '--manifest', path.join(SRC, 'AndroidManifest.xml'),
  '--java', path.join(OUT, 'gen'), '--min-sdk-version', '23', '--target-sdk-version', '34',
  '--version-code', String(versionCode), '--version-name', pkg.version, path.join(OUT, 'res.zip')]);

run(javac, ['-source', '8', '-target', '8', '-Xlint:-options', '-encoding', 'UTF-8', '-bootclasspath', androidJar, '-d', path.join(OUT, 'classes')]
  .concat(walk(path.join(SRC, 'src'), '.java'), walk(path.join(OUT, 'gen'), '.java')), { env });
run(tool('d8'), ['--release', '--min-api', '23', '--lib', androidJar, '--output', path.join(OUT, 'dex')].concat(walk(path.join(OUT, 'classes'), '.class')), { env });

/* put classes.dex into the package, align, sign */
fs.copyFileSync(path.join(OUT, 'dex', 'classes.dex'), path.join(OUT, 'classes.dex'));
run(tool('aapt'), ['add', 'base.apk', 'classes.dex'], { cwd: OUT });
run(tool('zipalign'), ['-f', '-p', '4', path.join(OUT, 'base.apk'), path.join(OUT, 'aligned.apk')]);

const signDir = path.join(SRC, 'sign'), ks = path.join(signDir, 'joudify.jks'), passFile = path.join(signDir, 'pass.txt');
if (!fs.existsSync(ks)) {
  fs.mkdirSync(signDir, { recursive: true });
  fs.writeFileSync(passFile, crypto.randomBytes(18).toString('base64url'));
  run(path.join(javaBin, WIN ? 'keytool.exe' : 'keytool'), ['-genkeypair', '-keystore', ks, '-storepass:file', passFile, '-alias', 'joudify',
    '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=Joudify Remote'], { env });
  console.log('New signing key made in android/sign/ (keep this folder).');
}
run(tool('apksigner'), ['sign', '--ks', ks, '--ks-pass', 'file:' + passFile, '--ks-key-alias', 'joudify', '--out', APK, path.join(OUT, 'aligned.apk')], { env });
run(tool('apksigner'), ['verify', APK], { env });
if (fs.existsSync(APK + '.idsig')) fs.rmSync(APK + '.idsig');

console.log('Android app written to ' + APK + ' (' + Math.round(fs.statSync(APK).size / 1024) + ' KB, version ' + pkg.version + ')');
