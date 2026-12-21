// What a Joudify update signature covers (shared by update-main.js and build/update-sign.js):
// the version, the installer's file name and its SHA-256, one per line.
exports.signed = (m) => Buffer.from(`joudify-update\n${m.version}\n${m.file}\n${m.sha256}\n`, 'utf8');
