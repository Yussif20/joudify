/* electron-builder does not always write the icon into the .exe on Windows,
   so set it explicitly before the installer is built. */
const path = require('path');
exports.default = async function (ctx) {
  if (ctx.electronPlatformName !== 'win32') return;
  const { rcedit } = require('rcedit');
  const exe = path.join(ctx.appOutDir, ctx.packager.appInfo.productFilename + '.exe');
  await rcedit(exe, { icon: path.join(ctx.outDir, '.icon-ico', 'icon.ico') });
  console.log('  • icon written into ' + path.basename(exe));
};
