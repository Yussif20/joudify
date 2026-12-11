/* Test stand-in for the TV's `webos-service` module, so tv/service/service.js can run on a PC:
   `node service.js` with NODE_PATH = test/fake-webos and LUNA_PORT set. The TV's message bus (luna)
   becomes plain HTTP: POST /<method> with the JSON payload as the body and the caller's app id
   in X-Sender. A call with "subscribe": true stays open and gets one JSON line per answer;
   closing it runs the method's cancel handler. test/luna-shim.js is the page's side of it. */
const http = require('http');
let seq = 0;
module.exports = function Service(name) {
  const methods = {};
  this.register = (m, handler, cancel) => { methods[m] = { handler, cancel }; };
  this.activityManager = { create: (n, cb) => cb && cb({ name: n }), complete: (a, cb) => cb && cb() };
  http.createServer((req, res) => {
    const m = methods[req.url.replace(/^\//, '')];
    const head = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST', 'Cache-Control': 'no-store' };
    if (req.method === 'OPTIONS') { res.writeHead(204, head); return res.end(); }
    if (req.method !== 'POST' || !m) { res.writeHead(404, head); return res.end('{"returnValue":false,"errorText":"Unknown method"}'); }
    const parts = [];
    req.on('data', (c) => parts.push(c));
    req.on('end', () => {
      let payload = {};
      try { payload = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); } catch (e) {}
      const sub = !!payload.subscribe;
      const msg = {
        payload: payload, sender: String(req.headers['x-sender'] || ''), isSubscription: sub, uniqueToken: 'T' + (++seq),
        respond: (o) => { try { if (sub) res.write(JSON.stringify(o) + '\n'); else res.end(JSON.stringify(o)); } catch (e) {} }
      };
      res.writeHead(200, Object.assign({ 'Content-Type': sub ? 'application/x-ndjson' : 'application/json' }, head));
      if (sub) { res.write('\n'); res.on('close', () => { if (m.cancel) m.cancel(msg); }); }
      m.handler(msg);
    });
  }).listen(+process.env.LUNA_PORT, '127.0.0.1', () => console.log(name + ' ready'));
};
