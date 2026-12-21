/* Updating Joudify itself, app side (PC only: the TV build drops this file). The main process
   (update-main.js) checks GitHub, downloads, verifies the signature and runs the installer;
   this file only shows the two Settings rows and asks before installing. */
(function () {
  'use strict';
  var T = window.IPTV.t;
  var A = window.IPTV, P = A.plat, ui = A.ui, V = A.V;
  if (!P.update) return;
  var U = P.update, info = { current: '', auto: true, state: 'idle', version: '', notes: '', done: 0, total: 0, error: '', canUpdate: false };
  var told = '', lastState = '', lastPct = -1;

  function pct() { return info.total ? Math.min(100, Math.floor(info.done * 100 / info.total)) : 0; }

  function status() {
    if (!info.canUpdate) return T('Updates work in the installed app');
    switch (info.state) {
      case 'checking': return T('Checking...');
      case 'latest': return T('Up to date');
      case 'available': return info.error ? T(info.error) : info.version + T(' is ready: install');
      case 'downloading': return T('Downloading ') + pct() + '%';
      case 'installing': return T('Installing, Joudify will open again...');
      case 'error': return T(info.error);
      default: return T('Check for updates');
    }
  }

  function setInfo(i) {
    var p;
    info = i || info;
    if (info.state === 'available' && info.version !== told && !info.error) {
      told = info.version;
      A.toast(T('Joudify ') + info.version + T(' is available: Settings to install it'));
    }
    /* a redraw between mouse-down and mouse-up loses the click: redraw on a new state, and
       while downloading only every 5 % */
    p = Math.floor(pct() / 5);
    if (info.state === lastState && (info.state !== 'downloading' || p === lastPct)) return;
    lastState = info.state; lastPct = p;
    if (ui.screen === 'main' && V.curTab() === 'settings' && !ui.sub) { V.rebuild('settings', false); A.touch(); V.render(); }
  }
  U.onInfo(setInfo);
  U.info().then(setInfo);

  A.updateSettings = function (rows) {
    if (info.canUpdate) rows.push({ set: 'updAuto', n: T('Look for new versions of Joudify by itself'), v: info.auto ? T('On') : T('Off') });
    rows.push({ set: 'updNow', n: T('Joudify version ') + info.current, v: status() });
  };
  A.updateSetting = function (row) {
    if (row.set === 'updAuto') { U.setAuto(!info.auto).then(function (i) { lastState = ''; setInfo(i); }); return true; }
    if (row.set !== 'updNow') return false;
    if (!info.canUpdate || info.state === 'checking' || info.state === 'downloading' || info.state === 'installing') return true;
    if (info.state === 'available') {
      A.pick(T('Install Joudify ') + info.version + '?' + (info.notes ? '  ·  ' + info.notes.slice(0, 200) : ''),
        [T('Install now (Joudify closes and opens again)'), T('Later')], function (n) {
          if (n === 0) U.install().then(function (i) { lastState = ''; setInfo(i); });
        });
      return true;
    }
    U.check().then(function (i) {
      lastState = ''; setInfo(i);
      if (i.state === 'latest') A.toast(T('Joudify is up to date'));
    });
    return true;
  };
})();
