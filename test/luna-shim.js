/* Test only: gives the TV build a `PalmServiceBridge` when it runs in Electron, talking to
   test/fake-webos (see there). The test copies this into the scratch TV app and loads it
   before platform.js; LUNA_PORT and REMOTE_PORT are filled in by the test. */
(function () {
  var LUNA = 'http://127.0.0.1:LUNA_PORT/';
  try { if (!localStorage.getItem('iptv.remote')) localStorage.setItem('iptv.remote', '{"enabled":false,"port":REMOTE_PORT}'); } catch (e) {}
  function Bridge() { this.onservicecallback = null; this.x = null; }
  Bridge.prototype.call = function (url, json) {
    var self = this, x = new XMLHttpRequest(), seen = 0, sub = /"subscribe":true/.test(json);
    function lines(all) {
      var t = x.responseText, end = all ? t.length : t.lastIndexOf('\n') + 1, part = t.slice(seen, end).split('\n'), i;
      seen = end;
      for (i = 0; i < part.length; i++) if (part[i] && self.onservicecallback) self.onservicecallback(part[i]);
    }
    this.x = x;
    x.open('POST', LUNA + url.replace(/^luna:\/\/[^\/]+\//, ''));
    x.setRequestHeader('X-Sender', window.LUNA_SENDER || 'com.yusif.myiptv');
    if (sub) x.onprogress = function () { lines(false); };
    x.onload = function () { lines(true); };
    x.onerror = function () { if (self.onservicecallback) self.onservicecallback('{"returnValue":false,"errorText":"service is down"}'); };
    x.send(json);
  };
  Bridge.prototype.cancel = function () { if (this.x) { this.x.onerror = null; this.x.abort(); } };
  window.PalmServiceBridge = Bridge;
})();
