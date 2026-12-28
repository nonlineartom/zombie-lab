// Are recordings fit to cut with? Real ones, made with the V key in headless Chrome and saved to disk, then taken apart with ffmpeg.
//   node tests/record.mjs [URL] [case ...]     default: the page on port 4173 and every case but long; needs ffmpeg and a served build
// A turn of the view and a knock in the same frame are a clapperboard: in the file they have to lie together, within 10 ms. The knocks
// take turns between the two ways through sound.ts: straight to the mixer, as blows on the player go, and through the 3D panner, as steps, falls and the voice do, 6.4 ms slower. Apple's own decoder (QuickTime, Final Cut) reads the sound too: it has ideas of its own about
// where the sound of an MP4 starts. All cases take five minutes, long another three and a half; KEEP=1 leaves the files.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { open as quiet, sleep as wait } from './live/chrome.mjs';
const sleep = (ms) => wait(Math.max(ms, 0));

const args = process.argv.slice(2), url = args[0]?.startsWith('http') ? args.shift() : 'http://localhost:4173/', box = mkdtempSync(join(process.env.LIVE_TMP ?? tmpdir(), 'zl-rec-'));
// Chrome on the real sound card, for the case that needs it: chrome.mjs without its --mute-audio. The page is muted there, so nothing is heard.
const card = await import(`data:text/javascript,${encodeURIComponent(readFileSync(new URL('./live/chrome.mjs', import.meta.url), 'utf8').replace("'--mute-audio', ", ''))}`);
const run = (c, a) => { const r = spawnSync(c, a, { maxBuffer: 1 << 30 }); if (r.status !== 0) throw new Error(`${c}: ${r.error ?? r.stderr}`); return r.stdout; };
const sorted = (x) => [...x].sort((a, b) => a - b), mid = (x) => sorted(x)[x.length >> 1], ms = (x) => (1000 * x).toFixed(1);

// ---------- in the page ----------
const BOARD = `(()=>{const s=__lab.sound,c=s.ctx,f=s.frame.bind(s),way=(n,g)=>{const x=c.createGain();x.gain.value=g;x.connect(n);return x},to=[way(s.bus,1),way(s.floorPan,2.5)];window.__marks=[];window.__clap=null;
  s.frame=(...a)=>{const v=window.__clap;if(v){window.__clap=null;s.when=c.currentTime+0.02;s.thump(to[window.__marks.length%2],900,.8,.05);window.__marks.push(__lab.state().simTime)}f(...a)};
  s.drags.forEach((d)=>d.gain.disconnect());s.floor.disconnect();s.mouth.disconnect();s.own.disconnect()})()`; // the zombie keeps quiet
/** One recording. claps: [from, to] in seconds after V. Returns what the page knew and what the file holds. */
async function take({ seconds, claps = [[0.3, seconds - 0.2]], query = '', during = async () => {}, speakers = false, cold = false, ...options }) {
  const dir = mkdtempSync(join(box, 'take-')), t = await (speakers ? card.open : quiet)(`${url}?zombie=farmer&auto&save&look=clean&hints=0${query}`, { downloads: dir, ...options });
  const tap = async (code, key, vk) => { for (const type of ['keyDown', 'keyUp']) await t.send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: vk }); };
  try {
    await t.until('window.__lab && __lab.state().ready', 60000); const ready = async () => { await t.until('__lab.sound.ready', 3000); await t.ev(BOARD); };
    if (!cold) { await tap('KeyH', 'h', 72); await ready(); }
    const t0 = performance.now(), at = () => (performance.now() - t0) / 1000; await tap('KeyV', 'v', 86); if (cold) await ready(); let k = 0; const busy = during(t, at);
    for (const [from, to] of claps) for (await sleep(1000 * (from - at())); at() < to; k++) { await t.ev(`(()=>{__lab.setYaw(${k % 2 ? 0 : 1.57});__lab.setPitch(${k % 2 ? -0.1 : -0.9});window.__clap=1})()`); await sleep(550 + ((k * 37) % 200)); }
    await busy; await sleep(1000 * (seconds - at())); const wall = at(); if (await t.ev('__lab.state().recording')) await tap('KeyV', 'v', 86); await t.until('!__lab.state().recording', 20000); await sleep(500); await tap('KeyW', 'w', 87); // the trace saves with the next key
    let files = []; for (let i = 0; i < 200 && !(files.length === 2 && files.every((f) => /\.(mp4|webm|json)$/.test(f))); i++) { await sleep(100); files = readdirSync(dir).filter((f) => f.startsWith('zombie-lab')); }
    const s = await t.ev('__lab.state()'), marks = await t.ev('window.__marks');
    return { dir, files, wall, marks, live: [s.frameMsP50, s.frameMsP95], logs: t.logs, ...inspect(join(dir, files.find((f) => /mp4|webm/.test(f)))), trace: JSON.parse(readFileSync(join(dir, files.find((f) => /json$/.test(f))), 'utf8')) };
  } finally { await Promise.race([t.close(), sleep(3000)]); }
}

// ---------- in the file ----------
const knocks = (pcm, rate, from) => { const on = []; let last = -9; for (let i = 0; i < pcm.length; i++) if (Math.abs(pcm[i]) > 0.02) { const t = from + i / rate; if (t - last > 0.25) on.push(t); last = t; } return on; };
function inspect(file) {
  const info = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', file])).streams, v = info.find((s) => s.codec_type === 'video'), a = info.find((s) => s.codec_type === 'audio');
  const pts = (s) => run('ffprobe', ['-v', 'error', '-select_streams', s, '-show_entries', 'packet=pts_time,duration_time', '-of', 'csv=p=0', file]).toString().trim().split('\n').map((l) => l.split(',').map(Number)).sort((x, y) => x[0] - y[0]);
  const at = pts('v'), W = 32, H = 18, N = W * H, pix = run('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:v', '-vf', `scale=${W}:${H}:flags=area,format=gray`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-']);
  const light = [], change = []; // of every picture: mean brightness, and how much it differs from the one before
  for (let i = 0; i < pix.length / N; i++) { let sum = 0, d = 0; for (let j = i * N; j < (i + 1) * N; j++) { sum += pix[j]; if (i) d += Math.abs(pix[j] - pix[j - N]); } light.push(sum / N); change.push(d / N); }
  const steps = at.slice(1).map((x, i) => x[0] - at[i][0]), out = { file, size: `${v.width}x${v.height}`, at: at.map((x) => x[0]), steps, light, change, end: at.at(-1)[0] + at.at(-1)[1], bytes: readFileSync(file).length };
  if (a) {
    const pcm = (args) => { const b = run('ffmpeg', args); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3))); }, f32 = ['-ac', '1', '-f', 'f32le', '-'];
    const heard = pcm(['-v', 'error', '-i', file, '-map', '0:a', ...f32]), tail = pts('a').at(-1); Object.assign(out, { rate: +a.sample_rate, soundEnd: tail[0] + tail[1], heard: knocks(heard, +a.sample_rate, +a.start_time), loud: heard.reduce((m, x) => Math.max(m, Math.abs(x)), 0) });
    if (process.platform === 'darwin' && /mp4$/.test(file)) { run('afconvert', [file, '-f', 'WAVE', '-d', 'LEI16', `${file}.wav`]); out.apple = knocks(pcm(['-v', 'error', '-i', `${file}.wav`, ...f32]), +a.sample_rate, 0); rmSync(`${file}.wav`); }
  }
  return out;
}

// ---------- the verdict ----------
// between: the screen's pictures do not fall on 60ths of a second, so a turn may have to wait for the next one that does
let failures = 0; const lags = {};
function judge(name, r, { still = 0, plain = false, between = false, broken = false } = {}) {
  const wrong = [], must = (ok, why) => { if (!ok) wrong.push(why); }, T = r.trace, F = T.frames.rows, near = (list, t) => list.reduce((a, x) => (Math.abs(x - t) < Math.abs(a - t) ? x : a), Infinity);
  // each clap's picture is looked up in the trace, by the physics time the page was at in that very frame; the turn has to be in that picture
  const shown = r.marks.map((m) => F.findIndex((f) => m - f[1] < 0.0052)), lag = shown.map((i) => near(r.heard ?? [], r.at[i]) - r.at[i]).filter((x) => Math.abs(x) < 0.2), apple = shown.map((i) => near(r.apple ?? [], r.at[i]) - r.at[i]).filter((x) => Math.abs(x) < 0.2);
  {
    (lags[name] ??= []).push(...lag); must(lag.length > 0 && lag.length === r.marks.length, `${r.marks.length} claps, ${lag.length} knocks found`); must(lag.every((x) => Math.abs(x) < (between ? 0.015 : 0.01)), `sound is up to ${ms(sorted(lag.map(Math.abs)).at(-1))} ms off`);
    const turned = (i) => r.change[i] > 4 && r.change[i] > 3 * Math.max(r.change[i - 1], r.change[i + 1]), astray = shown.filter((i) => !(turned(i) || (between && turned(i + 1)))).length; must(!astray, `${astray} turns are not in the picture the trace names`);
    if (r.apple) must(apple.length === lag.length && Math.abs(mid(apple) - mid(lag)) < 0.002, `Apple hears it ${ms(mid(apple))} ms off`);
  }
  const uneven = r.steps.filter((s) => Math.abs(s - 1 / 60) > 2e-5).length, held = F.filter((f, i) => i && f[1] === F[i - 1][1]).length;
  must(!uneven, `${uneven} uneven steps`); must(r.at[0] === 0, `starts at ${r.at[0]}`); must(F.length === r.at.length && r.light.length === r.at.length, `${r.at.length} pictures, ${r.light.length} decoded, ${F.length} in the trace`);
  must(F.every((f, i) => Math.abs(f[0] - r.at[i]) < 2e-4), 'trace times are not the times in the file'); must(held <= still + 0.02 * F.length, `${held} pictures held`); must(!T.video.pictures_missed, `${T.video.pictures_missed} missed`);
  must(broken || Math.abs(r.end - r.wall) < 0.1, `lasts ${r.end.toFixed(3)} s, V to V ${r.wall.toFixed(3)} s`); must(Math.abs(T.seconds - r.end) < 0.002, `trace says ${T.seconds} s`); if (r.soundEnd && !broken) must(Math.abs(r.soundEnd - r.end) < 0.002, `sound ends at ${r.soundEnd}`);
  must(r.light[0] > 8 && Math.abs(r.light[0] - r.light[1]) < 5, `first pictures ${r.light.slice(0, 3).map((x) => x.toFixed(0))} bright`);
  must(r.file.endsWith(`/${T.video.file}`) && r.files.every((f) => f.replace(/\.\w+$/, '') === T.video.file.replace(/\.\w+$/, '')), `files ${r.files}, trace names ${T.video.file}`); must(!r.logs.length, r.logs.join('; '));
  // physics rows against pictures: at the same t, the same physics time, to a step
  let worst = 0; for (const row of T.rows) { const i = Math.max(Math.min(Math.floor(row[0] * 60 + 1e-3), F.length - 2), 0), x = row[0] * 60 - i, a = F[i][1], b = F[i + 1][1]; if (b - a > 0.012 && b - a < 0.021) worst = Math.max(worst, Math.abs(row[1] - (a + (b - a) * x))); } must(worst < 0.007, `trace rows up to ${ms(worst)} ms from the pictures`);
  if (plain) wrong.length = 0; failures += wrong.length ? 1 : 0;
  const s = sorted(lag), ways = lag.length > 3 && lag.length === r.marks.length ? `; straight ${ms(mid(lag.filter((_, i) => i % 2 === 0)))}, panned ${ms(mid(lag.filter((_, i) => i % 2)))}` : ''; console.log(`${wrong.length ? 'FAIL' : 'ok  '} ${name}: ${s.length ? `sound ${ms(mid(s))} ms after the picture (${ms(s[0])} to ${ms(s.at(-1))}, ${s.length} claps${ways}${apple.length ? `; Apple ${ms(mid(apple))}` : ''}), ` : ''}${r.end.toFixed(3)} s, ${r.at.length} pictures, ${held} held, ${uneven} uneven, ${r.size}, ${(r.bytes / 1e6).toFixed(1)} MB, live frame p95 ${r.live[1].toFixed(1)} ms${wrong.length ? `\n       ${wrong.join('\n       ')}` : ''}`);
  return r;
}

const CASES = {
  async sync() { for (let i = 0; i < 3; i++) judge('sync', await take({ seconds: 10 })); },
  async card() { for (let i = 0; i < 3; i++) judge('muted page, real sound card', await take({ seconds: 10, query: '&sound=0', speakers: true })); },
  async second() { for (let i = 0; i < 3; i++) judge('one second', await take({ seconds: 1, claps: [[0.35, 0.6]] })); },
  async cold() { // building the sounds stops the page for a tenth of a second or two
     for (let i = 0; i < 3; i++) judge('V is the first key, so the sound starts late', await take({ seconds: 4, claps: [[1, 3.8]], cold: true }), { still: 15 });
  },
  async half() { judge('half a minute', await take({ seconds: 30 })); },
  async long() { judge('three minutes', await take({ seconds: 180, claps: [[0.5, 8], [88, 95], [172, 179]] })); },
  async hidden() {
    const r = judge('tab hidden for 3 s', await take({ seconds: 11, claps: [[0.3, 3], [8, 10.5]], during: async (t, at) => {
      await sleep(1000 * (4 - at())); await t.send('Emulation.setFocusEmulationEnabled', { enabled: false }); const { targetId } = await t.send('Target.createTarget', { url: 'about:blank' });
      await sleep(1000 * (7 - at())); await t.send('Target.closeTarget', { targetId }); await t.send('Page.bringToFront');
    } }), { still: 200 }), e = r.trace.events.filter((x) => /hidden|shown/.test(x.type)); console.log(`       ${e.map((x) => `${x.type} at ${x.t} s, physics ${x.sim_t}`).join('; ') || 'NOT HIDDEN'}`); if (e.length !== 2) failures++;
  },
  async swap() {
    const r = judge('another zombie half way', await take({ seconds: 10, claps: [[0.3, 4], [6.5, 9.7]], during: async (t, at) => { await sleep(1000 * (4.8 - at())); await t.ev("__lab.chooseZombie('legless')"); } }), { still: 60 });
    const e = r.trace.events.find((x) => x.type === 'body'); console.log(`       ${e ? `trace: ${e.body} from ${e.t} s` : 'NOT IN THE TRACE'}`); if (e?.body !== 'legless') failures++;
  },
  async gap() { // the sound card stops for half a second, as when headphones are plugged in: what comes after has to be in its place
    const r = judge('sound stops for 0.5 s', await take({ seconds: 11, claps: [[0.3, 4], [6, 10.5]], during: async (t, at) => { await sleep(1000 * (4.8 - at())); await t.ev('(()=>{const c=__lab.sound.ctx;c.suspend();setTimeout(()=>c.resume(),500)})()'); } }));
    console.log(`       silence put in: ${r.trace.video.sound_gaps_ms} ms`);
  },
  async sizes() { for (const [w, h, dpr] of [[1001, 701, 1], [1728, 1117, 2], [2560, 1440, 2]]) judge(`window ${w} x ${h} at ${dpr}`, await take({ seconds: 6, w, h, dpr })); },
  async rates() { for (const rate of [44100, 96000, 24000]) judge(`sound card at ${rate} Hz`, await take({ seconds: 6, before: `{const A=AudioContext;window.AudioContext=function(o){return new A({...o,sampleRate:${rate}})}}` })); },
  async screens() { // a timer in place of the screen: twice as fast, a television's 59.94, and slower. It may fire early, but never twice for one tick
    for (const hz of [120, 59.94, 50]) judge(`screen at ${hz} Hz`, await take({ seconds: 20, before: `{const T=1000/${hz};let p=0;window.requestAnimationFrame=(f)=>{const n=performance.now(),t=p=Math.max((Math.floor((n+0.5)/T)+1)*T,p+T);return setTimeout(()=>f(t),t-n)}}` }), { between: hz !== 59.94, still: hz < 55 ? 220 : 0 });
  },
  async broken() { // the encoder gives up after two seconds: what there is has to be saved
    const r = judge('encoder breaks', await take({ seconds: 6, claps: [[0.3, 1.8]], before: '{const V=VideoEncoder;let n=0;window.VideoEncoder=class extends V{constructor(o){super(o);this.o=o}encode(...a){super.encode(...a);if(++n===120)setTimeout(()=>{if(this.state==="closed")return;this.close();this.o.error(new DOMException("test"))},50)}}}' }), { broken: true });
    if (r.at.length < 100 || r.at.length > 130) failures++;
  },
  async plain() { judge('browser without its own encoders (old recorder, sound may trail)', await take({ seconds: 6, before: 'delete window.VideoEncoder' }), { plain: true }); },
};
try { for (const c of args.length ? args : Object.keys(CASES).filter((k) => k !== 'long')) await CASES[c](); } finally { if (process.env.KEEP) console.log(`files in ${box}`); else rmSync(box, { recursive: true, force: true }); }
for (const [name, x] of Object.entries(lags)) if (x.length > 15) console.log(`${name}: ${x.length} claps, median ${ms(mid(x))}, mean ${ms(x.reduce((a, b) => a + b, 0) / x.length)}, ${ms(sorted(x)[0])} to ${ms(sorted(x).at(-1))} ms`);
console.log(failures ? `${failures} failed` : 'all good'); process.exit(failures ? 1 : 0);
