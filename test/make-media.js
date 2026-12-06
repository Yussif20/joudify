/* Generates the sample videos the tests need (git-ignored). Needs ffmpeg on PATH.
   Run: npm run media */
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const T = __dirname, H = path.join(T, 'hls');
const ff = (args, cwd) => execFileSync('ffmpeg', ['-v', 'error', '-y'].concat(args), { cwd: cwd, stdio: 'inherit' });
fs.mkdirSync(H, { recursive: true });

ff(['-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=10', '-t', '200', '-an', '-c:v', 'libvpx', '-b:v', '40k', 'sample.webm'], T);
ff(['-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=10', '-t', '30', '-an', '-c:v', 'libx264', '-profile:v', 'baseline',
  '-pix_fmt', 'yuv420p', '-g', '20', '-hls_time', '2', '-hls_list_size', '0', '-f', 'hls', 'index.m3u8'], H);
const segs = fs.readdirSync(H).filter((f) => /^index\d+\.ts$/.test(f)).sort((a, b) => parseInt(a.slice(5), 10) - parseInt(b.slice(5), 10));
fs.writeFileSync(path.join(T, 'sample.ts'), Buffer.concat(segs.map((f) => fs.readFileSync(path.join(H, f)))));

/* a stream with two audio tracks and one subtitle track */
for (const [name, freq] of [['a1', 440], ['a2', 880]]) {
  ff(['-f', 'lavfi', '-i', 'sine=frequency=' + freq + ':sample_rate=44100', '-t', '30', '-c:a', 'aac', '-b:a', '48k',
    '-hls_time', '2', '-hls_list_size', '0', '-hls_segment_filename', name + '_%d.ts', '-f', 'hls', name + '.m3u8'], H);
}
fs.writeFileSync(path.join(H, 's1.vtt'), 'WEBVTT\n\n00:00:00.000 --> 00:00:30.000\nTest subtitle line\n');
fs.writeFileSync(path.join(H, 's1.m3u8'), '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:30\n#EXT-X-MEDIA-SEQUENCE:0\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXTINF:30.0,\ns1.vtt\n#EXT-X-ENDLIST\n');
fs.writeFileSync(path.join(H, 'master.m3u8'), [
  '#EXTM3U',
  '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="English",LANGUAGE="en",DEFAULT=YES,AUTOSELECT=YES,URI="a1.m3u8"',
  '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="Arabic",LANGUAGE="ar",DEFAULT=NO,AUTOSELECT=YES,URI="a2.m3u8"',
  '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="sub",NAME="English",LANGUAGE="en",DEFAULT=NO,AUTOSELECT=NO,FORCED=NO,URI="s1.m3u8"',
  '#EXT-X-STREAM-INF:BANDWIDTH=200000,CODECS="avc1.42c00d,mp4a.40.2",AUDIO="aud",SUBTITLES="sub"',
  'index.m3u8', ''
].join('\n'));
console.log('sample media ready in test/');
