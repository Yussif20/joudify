/* Fails if any app file uses syntax newer than ES5 (the TV build needs ES5). */
const acorn = require('acorn'), fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'app');
let bad = 0;
for (const f of fs.readdirSync(dir)) {
  if (!/\.js$/.test(f) || f === 'config.js') continue;
  try { acorn.parse(fs.readFileSync(path.join(dir, f), 'utf8'), { ecmaVersion: 5 }); }
  catch (e) { bad++; console.log('NOT ES5  app/' + f + ': ' + e.message); }
}
console.log(bad ? bad + ' file(s) failed' : 'ES5 check passed');
process.exit(bad ? 1 : 0);
