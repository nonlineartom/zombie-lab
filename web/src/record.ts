// Records the picture (canvas only, so no panel, dot or text) with the sound, and beside it a JSON trace on the same clock.
//
// The file is written here, picture by picture, instead of by the browser's MediaRecorder. That one left the sound 50 to 90 ms behind,
// differently each time, spaced the pictures unevenly and lost some. The lag was made of these:
//   44 ms  Chrome's AAC encoder starts with 2112 samples of silence, and nothing in the file said so (QuickTime guesses it, most others do not)
//   20 ms  sound.ts plays every sound that long after its physics step, so that it can space the steps of one frame out
//    6 ms  its limiter looks ahead
//   the rest, different each time: picture and sound each started their own clock at their own first moment
export const COLUMNS = [
  't', 'sim_t', 'player_x', 'player_y', 'player_vx', 'player_vy', 'pelvis_x', 'pelvis_y', 'pelvis_z', 'head_z', 'distance',
  'pair_fx', 'pair_fy', 'pair_fz', 'pair_f_peak', 'contact_impulse_x', 'contact_impulse_y', 'contact_impulse_z', 'speed_asked', 'effort', 'up', 'touch',
] as const;
type Row = (number | number[])[];

export interface Capture { name: string; video: Blob; trace: string }

const FPS = 60;
/**
 * The sound of a physics step comes out of the sound track this long after the picture that shows it is drawn, ms: see above, plus some 220 samples
 * on the way through the audio graph. Steps, falls and the voice come 6.4 ms later still, by way of sound.ts's 3D panner; blows on the player do not.
 * This is half way between the two, 3 ms from either. Measured; tests/record.mjs checks both.
 */
const soundLate = (rate: number) => 30 + 220000 / rate; // 34.6 at 48 kHz
const PACKET = 1024, PRIMING = 2112; // samples in an AAC packet, and of silence the encoder starts with
const SKIP = 3, LEAD = SKIP * PACKET - PRIMING; // packets left out at the start, and samples that go in before the first picture's, so that packet 3 begins exactly with it: right in every editor, edit lists or not

/** A picture in the file: its place in 60ths of a second, when it was drawn (performance.now; NaN: the one before it, held), and the physics time it shows. */
type Picture = [place: number, now: number, sim: number];

interface Tape {
  readonly mime: string; readonly width: number; readonly height: number; readonly pictures: Picture[];
  /** What to know about this file, for its trace. */
  facts(): Record<string, unknown>;
  frame(now: number, sim: number): void;
  end(): Promise<Blob>;
}

// ---------- the browser's own recorder, for browsers that cannot do better ----------
const TYPES = ['video/mp4;codecs=avc1.640034,mp4a.40.2', 'video/mp4;codecs=avc1.640034,opus', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

class PlainTape implements Tape {
  readonly mime: string; readonly width: number; readonly height: number; readonly pictures: Picture[] = [];
  private media: MediaRecorder; private zero = NaN; private parts: Blob[] = []; private ended: Promise<void>;
  constructor(canvas: HTMLCanvasElement, sound: MediaStream | null, bits: number, broke: (why: string) => void) {
    const type = typeof MediaRecorder === 'undefined' ? undefined : TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    if (!type || !canvas.captureStream) throw new Error('this browser cannot record the picture');
    const stream = canvas.captureStream(FPS), own = stream.getVideoTracks();
    for (const t of sound?.getAudioTracks() ?? []) stream.addTrack(t);
    const media = this.media = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bits, audioBitsPerSecond: 256000 });
    this.mime = type; this.width = canvas.width; this.height = canvas.height;
    media.ondataavailable = (e) => { if (e.data.size) this.parts.push(e.data); };
    media.onerror = (e) => broke((e as ErrorEvent).message ?? 'encoder error');
    this.ended = new Promise((ok) => { media.onstop = () => { for (const t of own) t.stop(); ok(); }; }); // the sound track belongs to the sound engine and lives on
    media.start(1000);
  }
  facts() { return { written_by: 'the browser; its sound may trail the picture by up to 0.1 s' }; }
  frame(now: number, sim: number) { if (Number.isNaN(this.zero)) this.zero = now; this.pictures.push([((now - this.zero) / 1000) * FPS, now, sim]); }
  async end() { if (this.media.state !== 'inactive') this.media.stop(); await this.ended; return new Blob(this.parts, { type: this.mime }); }
}

// ---------- our own: H.264 and AAC from the browser's encoders, timed and packed here ----------
/** Chrome has this on window; the DOM typings do not. */
declare const MediaStreamTrackProcessor: { new (init: { track: MediaStreamTrack; maxBufferSize?: number }): { readable: ReadableStream<AudioData> } };

/** One kind of data in the file. */
interface Track { sizes: number[]; waiting: Uint8Array<ArrayBuffer>[]; chunks: { count: number; bytes: number }[] }
const track = (): Track => ({ sizes: [], waiting: [], chunks: [] });
const copy = (c: EncodedVideoChunk | EncodedAudioChunk) => { const b = new Uint8Array(c.byteLength); c.copyTo(b); return b; };

class FilmTape implements Tape {
  readonly mime = 'video/mp4;codecs=avc1.640034,mp4a.40.2'; readonly width: number; readonly height: number; readonly pictures: Picture[] = [];
  static possible = () => typeof VideoEncoder !== 'undefined' && typeof AudioEncoder !== 'undefined' && typeof MediaStreamTrackProcessor !== 'undefined'
    && typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/mp4;codecs=avc1.640034,mp4a.40.2'); // the encoders themselves only answer later

  private canvas: HTMLCanvasElement; private crop: DOMRectInit;
  private videoEncoder: VideoEncoder; private videoTrack = track(); private keys: number[] = []; private avcC: Uint8Array | null = null; private color: VideoColorSpaceInit = {};
  private born = Date.now(); private data: Blob[] = []; // what is encoded, a second at a time, where the browser may put it on disk
  private zero = NaN; private next = 0; private drawn = -1; private draws = 0; private slip = 0; private held: VideoFrame | null = null; private ending = false; private missed = 0;
  private clock: ReturnType<typeof setInterval>;

  private audioEncoder: AudioEncoder | null = null; private audioTrack = track(); private aac: Uint8Array | null = null;
  private source: MediaStreamTrack | null = null; private reader: ReadableStreamDefaultReader<AudioData> | null = null;
  private pcm: Float32Array[][] = []; private from = 0; private rate = 0; private stretch: Resampler | null = null; private moved = 0; private skip = SKIP; // samples a second from the sound card and in the file
  private heard = 0; private chunks = 0; private gaps = 0; private late = 0; // samples taken from the sound track, in how many chunks; silence put in; chunks in a row that came late
  private line = 0; private line0 = NaN; // when sample 0 of the sound track was played, on the performance.now clock: now, and as first settled
  private fed = 0; // samples given to the encoder

  constructor(canvas: HTMLCanvasElement, sound: MediaStream | null, bits: number, broke: (why: string) => void) {
    // H.264 wants even sides, and Chrome's encoder no more than 4096 x 2304
    const w = canvas.width & ~1, h = canvas.height & ~1, k = Math.min(1, 4096 / w, 2304 / h);
    this.canvas = canvas; this.crop = { x: 0, y: 0, width: w, height: h }; this.width = 2 * Math.round((w * k) / 2); this.height = 2 * Math.round((h * k) / 2);
    const error = (e: DOMException) => broke(e.message);
    this.videoEncoder = new VideoEncoder({ error, output: (c, m) => {
      const d = m?.decoderConfig; if (d?.description) { this.avcC ??= new Uint8Array(d.description as ArrayBuffer); this.color = d.colorSpace ?? {}; }
      if (c.type === 'key') this.keys.push(this.videoTrack.sizes.length + 1);
      this.pack(this.videoTrack, copy(c)); if (this.videoTrack.waiting.length >= FPS) this.seal();
    } });
    this.videoEncoder.configure({ codec: 'avc1.640034', width: this.width, height: this.height, bitrate: bits, framerate: FPS, latencyMode: 'quality', avc: { format: 'avc' } });
    const t = sound?.getAudioTracks()[0]; if (t) this.listenTo(t, error);
    this.clock = setInterval(() => this.hold(this.place(performance.now()) - FPS / 2), 250); // no pictures while the tab is hidden: the last one stands
  }
  private listenTo(t: MediaStreamTrack, error: (e: DOMException) => void) {
    this.audioEncoder = new AudioEncoder({ error, output: (c, m) => {
      if (m?.decoderConfig?.description) this.aac ??= new Uint8Array(m.decoderConfig.description as ArrayBuffer);
      if (this.skip > 0) this.skip--; else if (!this.ending || this.audioTrack.sizes.length < Math.ceil(this.samples() / PACKET)) this.pack(this.audioTrack, copy(c));
    } });
    this.source = t.clone(); // the track itself belongs to the sound engine and lives on
    this.reader = new MediaStreamTrackProcessor({ track: this.source, maxBufferSize: 1000 }).readable.getReader(); // 10 s, should the page be busy that long
    this.listen(this.reader).catch(error);
  }

  facts() { return { sound: this.audioTrack.sizes.length > 0, written_by: 'Zombie Lab', pictures: this.pictures.length, pictures_held: this.pictures.filter((p) => Number.isNaN(p[1])).length, pictures_missed: this.missed, sound_moved_ms: -+this.moved.toFixed(1), sound_gaps_ms: +this.gaps.toFixed(1), sound_stretched_ms: -+((this.slip * 1000) / FPS).toFixed(1) }; }

  // ---------- pictures ----------
  /**
   * Where a moment belongs in the film, in pictures. No screen runs at exactly 60 a second, and the sound card has a clock of its own,
   * so a film of exactly 60 would wander off and lose or repeat a picture now and then. The pictures lead instead: slip is how far the
   * film is from the sound by now, and the sound is stretched by that, a few millionths (59.94 Hz: a thousandth).
   */
  private place(now: number) { return ((now - this.zero - (Number.isNaN(this.line0) ? 0 : this.line - this.line0)) * FPS) / 1000 - this.slip; }

  /** Right after the picture is drawn, in the same task. Every 60th of a second gets one: a faster screen gives some up, after a slow frame the one before is held. */
  frame(now: number, sim: number) {
    if (this.ending) return;
    if (Number.isNaN(this.zero)) this.zero = now;
    const due = this.place(now), early = Math.min((due - this.drawn) / 2, 0.45); this.drawn = due; this.draws++;
    if (due < this.next - early) return; // of two draws, the one nearer to its place
    let fresh: VideoFrame; try { fresh = new VideoFrame(this.canvas, { timestamp: 0, visibleRect: this.crop }); } catch { return; } // the graphics context is gone: hold what we have
    this.hold(due - 0.6);
    this.slip += 0.01 * (due - this.next); this.held?.close(); this.held = fresh; this.put(now, sim);
  }
  private hold(until: number) { while (this.held && this.next < until) this.put(NaN, this.pictures.at(-1)?.[2] ?? 0); }
  private put(now: number, sim: number) {
    if (this.videoEncoder.state === 'configured' && this.videoEncoder.encodeQueueSize < 2 * FPS) {
      const v = new VideoFrame(this.held!, { timestamp: Math.round((this.next * 1e6) / FPS) });
      this.videoEncoder.encode(v, { keyFrame: this.pictures.length % FPS === 0 }); v.close(); this.pictures.push([this.next, now, sim]);
    } else this.missed++; // the encoder is two seconds behind: the picture before stays longer, and the file says so
    this.next++;
  }

  // ---------- sound ----------
  /** How many go with the pictures. */
  private samples() { return Math.round((this.next * this.rate) / FPS); }
  private async listen(from: ReadableStreamDefaultReader<AudioData>) { for (;;) { const { value, done } = await from.read(); if (done) return; try { this.hear(value); } finally { value.close(); } } }
  private hear(a: AudioData) {
    const n = a.numberOfFrames, per = 1000 / a.sampleRate, at = a.timestamp / 1000 - this.heard * per; // chunks come up to 4 ms early or late; their average is exact
    this.chunks++;
    this.from = a.sampleRate; this.rate = this.from === 44100 ? 44100 : 48000; // the rates Chrome's encoder knows
    if (Number.isNaN(this.line0)) this.line += (at - this.line) / this.chunks; else this.line += 0.002 * Math.max(Math.min(at - this.line, 25), -25);
    this.late = at - this.line > 15 ? this.late + 1 : 0;
    if (this.late >= 20 && !Number.isNaN(this.line0)) { // the sound card stopped for a moment: silence, or everything after it would come early
      const lost = Math.round((at - this.line) / per); this.give([new Float32Array(lost), new Float32Array(lost)]); this.heard += lost; this.gaps += lost * per; this.late = 0;
    }
    this.heard += n;
    const both = [0, 1].map((ch) => { const d = new Float32Array(n); a.copyTo(d, { planeIndex: Math.min(ch, a.numberOfChannels - 1), format: 'f32-planar' }); return d; });
    this.give(both);
    if (Number.isNaN(this.line0) && this.chunks >= 100 && !Number.isNaN(this.zero)) this.settle();
  }
  private give(both: Float32Array[]) { if (this.stretch) this.encode(this.stretch.push(both, (this.slip * this.from) / FPS)); else this.pcm.push(both); }
  /** After a second it is known where the sound of the first picture is, and it can all go in. */
  private settle() {
    // On a faster screen some draws are not in the film, and what they show first is seen in the next one that is: at 120 Hz half of all events, 8.3 ms late. The sound waits for the average
    const wait = this.draws > 30 ? (Math.max(1 - this.drawn / (this.draws - 1), 0) / 2) * (1000 / FPS) : 0; this.moved = soundLate(this.from) - wait;
    this.line0 = this.line; this.audioEncoder!.configure({ codec: 'mp4a.40.2', sampleRate: this.rate, numberOfChannels: 2, bitrate: 256000, bitrateMode: 'constant' });
    this.stretch = new Resampler(this.from, this.rate, ((this.zero + this.moved - this.line) * this.from) / 1000 - (LEAD * this.from) / this.rate);
    for (const both of this.pcm) this.give(both); this.pcm = [];
  }
  private encode(both: Float32Array[]) {
    const n = Math.min(both[0].length, this.ending ? LEAD + this.samples() - this.fed : Infinity); if (n <= 0 || this.audioEncoder!.state !== 'configured') return;
    const data = new Float32Array(2 * n); both.forEach((d, ch) => data.set(d.subarray(0, n), ch * n));
    const a = new AudioData({ format: 'f32-planar', sampleRate: this.rate, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((this.fed * 1e6) / this.rate), data });
    this.audioEncoder!.encode(a); a.close(); this.fed += n;
  }

  // ---------- the file ----------
  private pack(t: Track, bytes: Uint8Array<ArrayBuffer>) { t.sizes.push(bytes.length); t.waiting.push(bytes); }
  /** A second of pictures, then the sound that has come in meanwhile. */
  private seal() {
    const all = [this.videoTrack, this.audioTrack]; this.data.push(new Blob(all.flatMap((t) => t.waiting)));
    for (const t of all) { t.chunks.push({ count: t.waiting.length, bytes: t.waiting.reduce((a, b) => a + b.length, 0) }); t.waiting = []; }
  }

  async end() {
    const now = performance.now(); this.hold(this.place(now) - 0.6); this.ending = true; clearInterval(this.clock); this.held?.close(); this.held = null;
    if (this.audioEncoder) {
      if (!this.stretch && this.chunks && this.pictures.length) this.settle();
      while (this.stretch && this.fed < LEAD + this.samples() && performance.now() < now + 600) await new Promise((r) => setTimeout(r, 10)); // the last sounds are still on their way
      this.reader!.cancel().catch(() => {}); this.source!.stop();
      if (this.stretch) { this.encode([new Float32Array(this.rate), new Float32Array(this.rate)]); await this.audioEncoder.flush().catch(() => {}); } // whatever is still missing is silence
    }
    await this.videoEncoder.flush().catch(() => {}); for (const e of [this.videoEncoder, this.audioEncoder]) if (e && e.state !== 'closed') e.close();
    if (!this.avcC) throw new Error('no picture was drawn');
    if (this.pictures.length > this.videoTrack.sizes.length) { this.pictures.length = this.videoTrack.sizes.length; this.next = this.pictures.at(-1)![0] + 1; } // the encoder broke off
    this.seal();
    const bytes = this.data.reduce((a, b) => a + b.size, 0), big = bytes > 0xf0000000, head = ftyp(); // 4 GB is as far as the small tables reach
    const size = head.length + this.index(0, big).length + (big ? 16 : 8);
    return new Blob([head, this.index(size, big), big ? concat([u32(1), text('mdat'), u64(bytes + 16)]) : concat([u32(bytes + 8), text('mdat')]), ...this.data], { type: this.mime });
  }

  /** The tables in front of the data. at: where the data begins in the file. */
  private index(at: number, big: boolean) {
    const TIME = FPS * 1000, long = this.next * 1000, date = Math.floor(this.born / 1000) + 2082844800, unity = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
    const starts: number[][] = [[], []], tracks = [this.videoTrack, this.audioTrack]; let p = at;
    for (let i = 0; i < this.videoTrack.chunks.length; i++) tracks.forEach((t, k) => { if (t.chunks[i].count) starts[k].push(p); p += t.chunks[i].bytes; });
    const tables = (t: Track, k: number, what: Uint8Array, times: Uint8Array, more: Uint8Array[] = []) => box('stbl',
      box('stsd', u32(0, 1), what), box('stts', u32(0), times), ...more,
      box('stsc', u32(0, starts[k].length), ...t.chunks.filter((c) => c.count).map((c, i) => u32(i + 1, c.count, 1))),
      box('stsz', u32(0, 0, t.sizes.length), list(t.sizes)), big ? box('co64', u32(0, starts[k].length), ...starts[k].map(u64)) : box('stco', u32(0, starts[k].length), list(starts[k])),
      // A packet needs the one before it to sound right. With this and an edit list, QuickTime and Final Cut take the sound as it is; without either they suppose the encoder's silence is still there and cut 44 ms off
      ...(k ? [box('sgpd', u32(0x1000000), text('roll'), u32(2, 1), u16(0xffff)), box('sbgp', u32(0), text('roll'), u32(1, t.sizes.length, 1))] : []));
    const trak = (id: number, kind: string, name: string, scale: number, length: number, header: Uint8Array, table: Uint8Array) => box('trak',
      box('tkhd', u32(3, date, date, id, 0, long, 0, 0), u16(0, id - 1, id === 2 ? 0x100 : 0, 0), unity, u32(...(id === 1 ? [this.width << 16, this.height << 16] : [0, 0]))),
      box('edts', box('elst', u32(0, 1, long, 0, 0x10000))), // from the first sample on, see 'roll'
      box('mdia', box('mdhd', u32(0, date, date, scale, length), u16(0x55c4, 0)), box('hdlr', u32(0, 0), text(kind), u32(0, 0, 0), text(`${name}\0`)),
        box('minf', header, box('dinf', box('dref', u32(0, 1), box('url ', u32(1)))), table)));

    // each picture lasts until the next: 1/60 s, unless some were missed
    const places = this.pictures.map((q) => q[0]), runs: number[][] = [];
    places.forEach((q, i) => { const d = ((places[i + 1] ?? this.next) - q) * 1000; if (runs.at(-1)?.[1] === d) runs.at(-1)![0]++; else runs.push([1, d]); });
    const code = (v: string | null | undefined, of: Record<string, number>) => of[v ?? ''] ?? 2, c = this.color, tags = { bt709: 1, 'iec61966-2-1': 13, smpte170m: 6 };
    const picture = box('avc1', u32(0), u16(0, 1), u32(0, 0, 0, 0), u16(this.width, this.height), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 0xffff), box('avcC', this.avcC!),
      box('colr', text('nclx'), u16(code(c.primaries, tags), code(c.transfer, tags), code(c.matrix, tags)), new Uint8Array([c.fullRange ? 0x80 : 0])), box('pasp', u32(1, 1)));
    const parts = [trak(1, 'vide', 'Picture', TIME, long, box('vmhd', u32(1), u16(0, 0, 0, 0)), tables(this.videoTrack, 0, picture, u32(runs.length, ...runs.flat()), [box('stss', u32(0, this.keys.length), list(this.keys))]))];
    const n = this.audioTrack.sizes.length, samples = this.samples();
    if (n && this.aac) { // the last packet is cut short, so that the sound ends with the picture
      const last = Math.min(Math.max(samples - (n - 1) * PACKET, 1), PACKET), tag = (id: number, ...inside: Uint8Array[]) => { const b = concat(inside); return concat([new Uint8Array([id, 0x80, 0x80, 0x80, b.length]), b]); };
      const setup = tag(3, u16(0), new Uint8Array([0]), tag(4, new Uint8Array([0x40, 0x15, 0, 0, 0]), u32(320000, 256000), tag(5, this.aac)), tag(6, new Uint8Array([2])));
      const sound = box('mp4a', u32(0), u16(0, 1), u32(0, 0), u16(2, 16, 0, 0), u32(this.rate * 65536), box('esds', u32(0), setup));
      parts.push(trak(2, 'soun', 'Sound', this.rate, (n - 1) * PACKET + last, box('smhd', u32(0, 0)), tables(this.audioTrack, 1, sound, n > 1 ? u32(2, n - 1, PACKET, 1, last) : u32(1, 1, last))));
    }
    return box('moov', box('mvhd', u32(0, date, date, TIME, long, 0x10000), u16(0x100, 0), u32(0, 0), unity, u32(0, 0, 0, 0, 0, 0, 3)), ...parts);
  }
}

/** The sound at another pace and from any moment on, a chunk at a time: windowed sinc, 16 zero crossings to each side. */
class Resampler {
  private step: number; private from: number; private wide: number; private table: Float32Array;
  private have: Float32Array[]; private base: number; private out = 0; private shift = 0; // input samples kept, the number of the first of them, output samples made
  /** Output sample k is input sample from + k * step + shift. Before input sample 0 there is silence. */
  constructor(rate: number, to: number, from: number) {
    const cut = 0.95 * Math.min(1, to / rate), wide = this.wide = Math.ceil(16 / cut); this.step = rate / to; this.from = from; this.base = -wide; this.have = [new Float32Array(wide), new Float32Array(wide)];
    this.table = Float32Array.from({ length: 256 * wide + 2 }, (_, i) => { const d = i / 256, x = Math.PI * cut * d; return d < wide ? cut * (d ? Math.sin(x) / x : 1) * (0.5 + 0.5 * Math.cos((Math.PI * d) / wide)) : 0; });
  }
  /** shift may change slowly; it gets there over the chunk. */
  push(both: Float32Array[], shift: number) {
    this.have = this.have.map((old, ch) => { const all = new Float32Array(old.length + both[ch].length); all.set(old); all.set(both[ch], old.length); return all; });
    const [l, r] = this.have, { wide, table } = this, start = this.from + this.out * this.step - this.base, n = Math.max(Math.floor((l.length - 1 - wide - start - Math.max(shift, this.shift)) / this.step) + 1, 0), left = new Float32Array(n), right = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const at = start + i * this.step + this.shift + ((shift - this.shift) * (i + 1)) / n, last = Math.min(Math.floor(at + wide), l.length - 1); let a = 0, b = 0;
      for (let k = Math.max(Math.ceil(at - wide), 0); k <= last; k++) { const d = Math.abs(at - k) * 256, j = d | 0, w = table[j] + (table[j + 1] - table[j]) * (d - j); a += w * l[k]; b += w * r[k]; }
      left[i] = a; right[i] = b;
    }
    if (n) this.shift = shift; this.out += n;
    const done = Math.min(Math.max(Math.floor(this.from + this.out * this.step + this.shift) - wide - 8 - this.base, 0), l.length); this.have = this.have.map((d) => d.slice(done)); this.base += done;
    return [left, right];
  }
}

// MP4 is boxes in boxes: length, name, contents
const concat = (parts: Uint8Array[]) => { const all = new Uint8Array(parts.reduce((a, b) => a + b.length, 0)); let p = 0; for (const b of parts) { all.set(b, p); p += b.length; } return all; };
const list = (n: number[]) => { const b = new Uint8Array(4 * n.length), v = new DataView(b.buffer); n.forEach((x, i) => v.setUint32(4 * i, x)); return b; };
const u32 = (...n: number[]) => list(n);
const u16 = (...n: number[]) => { const b = new Uint8Array(2 * n.length), v = new DataView(b.buffer); n.forEach((x, i) => v.setUint16(2 * i, x)); return b; };
const u64 = (n: number) => u32(Math.floor(n / 2 ** 32), n % 2 ** 32);
const text = (s: string) => new TextEncoder().encode(s);
const box = (name: string, ...inside: Uint8Array[]) => { const b = concat(inside); return concat([u32(b.length + 8), text(name), b]); };
const ftyp = () => box('ftyp', text('isom'), u32(512), text('isomiso2avc1mp41'));

// ---------- the recorder the page talks to ----------
export class Recorder {
  on = false;
  last: Capture | null = null;
  private tape: Tape | null = null;
  private closing = false;
  private rows: Row[] = []; private events: Record<string, unknown>[] = []; // t is performance.now() until the file is closed
  private canvas: HTMLCanvasElement;
  private finish = () => {};
  constructor(canvas: HTMLCanvasElement) { this.canvas = canvas; }

  /** head: everything about the session that does not change from row to row. */
  start(name: string, sound: MediaStream | null, head: Record<string, unknown>, done: (c: Capture, seconds: number) => void, failed: (why: string) => void) {
    if (this.on) return;
    const { width, height } = this.canvas, bits = Math.round(Math.min(Math.max(width * height * FPS * 0.09, 12e6), 45e6)), started = new Date().toISOString();
    const broke = (why: string) => { if (this.tape !== tape) return; failed(`Recording stopped: ${why}`); this.stop(); }; // what there is of it is still saved
    let tape: Tape; try { tape = new (FilmTape.possible() ? FilmTape : PlainTape)(this.canvas, sound, bits, broke); } catch (e) { failed(`Recording did not start: ${(e as Error).message}`); return; }
    this.on = true; this.closing = false; this.tape = tape; this.rows = []; this.events = [];
    const seen = () => this.event(performance.now(), tape.pictures.at(-1)?.[2] ?? 0, document.hidden ? 'hidden' : 'shown'); // no frames come while it is hidden, so the page itself cannot tell
    document.addEventListener('visibilitychange', seen);
    const over = () => { document.removeEventListener('visibilitychange', seen); this.on = false; this.tape = null; };
    this.finish = () => tape.end().then((video) => {
      const p = tape.pictures, seconds = (p.at(-1)?.[0] ?? 0) / FPS + 1 / FPS, time = clockOf(p), file = `${name}.${tape.mime.includes('mp4') ? 'mp4' : 'webm'}`;
      const within = (t: number) => t >= 0 && t <= seconds;
      const trace = JSON.stringify({
        format: 'zombie-lab-trace', version: 1, started,
        clock: 't is seconds from the start of the video, as in the file. sim_t is physics time, which runs slower in slow motion and stops in a pause. frames has one row for each picture in the file, in order: when it is shown and the physics time it shows.',
        video: { file, mime: tape.mime, width: tape.width, height: tape.height, fps: FPS, bits_per_second: bits, sound: !!sound, ...tape.facts() }, ...head, seconds: +seconds.toFixed(3), columns: COLUMNS,
        rows: this.rows.map(([now, ...rest]) => [time(now as number), ...rest]).filter((r) => within(r[0] as number)),
        events: this.events.map((e) => ({ ...e, t: time(e.t as number) })).filter((e) => within(e.t)),
        frames: { columns: ['t', 'sim_t'], rows: p.map(([place, , sim]) => [+(place / FPS).toFixed(4), +sim.toFixed(4)]) },
      });
      over(); this.last = { name, video, trace }; done(this.last, seconds);
    }).catch((e: Error) => { over(); failed(`Nothing was recorded: ${e.message}`); });
  }
  stop() { if (this.on && !this.closing) { this.closing = true; this.finish(); } }

  /** One row per control interval. now: the moment (performance.now clock) this physics time was due. */
  row(now: number, values: Row) { if (this.on && !this.closing) this.rows.push([now, ...values.map((v) => (typeof v === 'number' ? +v.toFixed(4) : v.map((x) => +x.toFixed(2))))]); }
  event(now: number, sim: number, type: string, more: Record<string, unknown> = {}) { if (this.on && !this.closing) this.events.push({ t: now, sim_t: +sim.toFixed(4), type, ...more }); }
  /** Right after a picture was drawn, in the same task. */
  frame(now: number, sim: number) { if (this.on && !this.closing) this.tape!.frame(now, sim); }

  /**
   * Two downloads. Chrome lets a page save one file per key press or click and may drop the next one or stop to ask, so the
   * trace goes out with the next key or click; if none comes within 8 s it is tried anyway.
   */
  static save(c: Capture) {
    const put = (blob: Blob, name: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
    put(c.video, `${c.name}.${c.video.type.includes('mp4') ? 'mp4' : 'webm'}`);
    const kinds = ['keydown', 'pointerdown'] as const;
    const trace = (e?: Event) => {
      if (e && (!e.isTrusted || (e as KeyboardEvent).repeat)) return;
      for (const k of kinds) removeEventListener(k, trace, true);
      clearTimeout(late);
      put(new Blob([c.trace], { type: 'application/json' }), `${c.name}.json`);
    };
    const late = setTimeout(() => trace(), 8000);
    for (const k of kinds) addEventListener(k, trace, true);
  }
}

/** From the performance.now clock to the time in the file, by the pictures: exact where one was drawn, even in between. */
function clockOf(pictures: Picture[]) {
  const p = pictures.filter((q) => !Number.isNaN(q[1])); // the held ones were not drawn
  return (now: number) => {
    let a = 0, b = p.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (p[m][1] <= now) a = m; else b = m - 1; }
    const q = p[a], r = p[a + 1], pace = r && now > q[1] ? (r[0] - q[0]) / (r[1] - q[1]) : FPS / 1000;
    return +((q[0] + (now - q[1]) * pace) / FPS).toFixed(4);
  };
}
