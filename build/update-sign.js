// Signing for Joudify's self-update (see update-main.js).
//
//   node build/update-sign.js key
//       makes the signing key at %USERPROFILE%\.joudify\update.key if there is none,
//       and prints the public key to paste into PUBLIC_KEY in update-main.js.
//   node build/update-sign.js manifest <installer.exe> <version> <notes-file|-> <out latest.json>
//       writes latest.json for that installer, signed with the key.
//
// Keep a backup of update.key somewhere safe: without that exact key installed copies refuse
// every update and need one installer run by hand.

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { signed } = require('../update-format');

const KEY = process.env.JOUDIFY_UPDATE_KEY || path.join(os.homedir(), '.joudify', 'update.key');

function key() {
  if (!fs.existsSync(KEY)) {
    const { privateKey } = crypto.generateKeyPairSync('ed25519');
    fs.mkdirSync(path.dirname(KEY), { recursive: true });
    fs.writeFileSync(KEY, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
    console.error('New signing key: ' + KEY + '  (back it up)');
  }
  return crypto.createPrivateKey(fs.readFileSync(KEY));
}

const [cmd, exe, version, notesFile, out] = process.argv.slice(2);
if (cmd === 'key') {
  process.stdout.write(crypto.createPublicKey(key()).export({ type: 'spki', format: 'pem' }));
} else if (cmd === 'manifest' && out) {
  const k = key();
  const data = fs.readFileSync(exe);
  const m = {
    version,
    notes: notesFile && notesFile !== '-' && fs.existsSync(notesFile) ? fs.readFileSync(notesFile, 'utf8').trim() : '',
    pub_date: new Date().toISOString(),
    file: path.basename(exe),
    size: data.length,
    sha256: crypto.createHash('sha256').update(data).digest('hex')
  };
  m.sig = crypto.sign(null, signed(m), k).toString('base64');
  fs.writeFileSync(out, JSON.stringify(m, null, 2) + '\n');
  console.log('Wrote ' + out + ' for ' + m.file + ' ' + version);
} else {
  console.error('usage: node build/update-sign.js key | manifest <installer.exe> <version> <notes-file|-> <out.json>');
  process.exit(1);
}
