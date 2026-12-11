/* Phone remote for the TV: the JS service that ships inside the TV app (Node 8 on webOS 6).
   The TV app cannot listen on the network itself, so this small service does (server.js) and
   passes each phone request to the app over the TV's own message bus (luna):

     app -> open {subscribe, token, port}   start the server; the answers on this one call are
                                            {info, token} whenever something changed, and
                                            {call: {id, m, p}} for every request from a phone
     app -> reply {id, r}                   the app's answer to a call
     app -> state {json}                    what is on screen, for the phones
     app -> reset {}                        forget every paired phone (new token)
     app -> close {}                        stop the server

   The server lives only while the app holds the `open` call: when the app is closed, the
   remote is off. Only the Joudify app itself may call this service. */
'use strict';
const path = require('path');
const Service = require('webos-service');
const APP = 'com.yusif.myiptv';
const service = new Service(APP + '.service');

let qr = null;
try { qr = require('./qrcode.js'); } catch (e) {}

let sub = null, activity = null, calls = {}, callId = 0;

const server = require('./server.js').create({
  pageDir: path.join(__dirname, 'page'),
  qr: qr,
  onCall: (m, p, cb) => {
    if (!sub) return cb({ error: 'Joudify is not open' });
    const id = ++callId;
    calls[id] = cb;
    setTimeout(() => { delete calls[id]; }, 25000);
    push({ call: { id: id, m: String(m || ''), p: p } });
  },
  onChange: () => push(both())
});

function both() { return { info: server.info(), token: server.token() }; }
function push(o) { if (sub) { try { sub.respond(o); } catch (e) {} } }
function mine(msg) {
  if (String(msg.sender || '').indexOf(APP) === 0) return true;
  msg.respond({ returnValue: false, errorText: 'Not allowed' });
  return false;
}
function hold(on) {
  if (on && !activity) { activity = {}; service.activityManager.create('joudify-remote', (a) => { activity = a; }); }
  if (!on && activity) { const a = activity; activity = null; try { service.activityManager.complete(a, () => {}); } catch (e) {} }
}
function stop() { server.stop(); sub = null; calls = {}; hold(false); }

service.register('open', (msg) => {
  if (!mine(msg)) return;
  const p = msg.payload || {};
  if (msg.isSubscription) sub = msg;
  hold(true);
  server.start({ token: p.token, port: p.port }, () => msg.respond(both()));
}, (msg) => {
  /* the app went away (closed, or the TV killed it): nothing to control any more */
  if (sub && (msg === sub || msg.uniqueToken === sub.uniqueToken)) stop();
});
service.register('reply', (msg) => {
  if (!mine(msg)) return;
  const p = msg.payload || {}, cb = calls[p.id];
  if (cb) { delete calls[p.id]; cb(p.r); }
  msg.respond({ returnValue: true });
});
service.register('state', (msg) => {
  if (!mine(msg)) return;
  server.state((msg.payload || {}).json);
  msg.respond({ returnValue: true });
});
service.register('reset', (msg) => {
  if (!mine(msg)) return;
  server.reset();
  msg.respond(both());
});
service.register('close', (msg) => {
  if (!mine(msg)) return;
  stop();
  msg.respond(both());
});
