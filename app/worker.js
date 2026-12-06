/* Downloads and parses the big channel lists off the UI thread. */
importScripts('parse.js');
self.onmessage = function (e) {
  var job = e.data;
  self.IPTV_PARSE.run(job, function (err, d) { self.postMessage({ id: job.id, err: err || null, d: d || null }); });
};
