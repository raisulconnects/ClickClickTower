// Sound effects are synthesised; music streams from /public/music (all CC0, see CREDITS.md).
const TRACKS = [
  { file: 'forget-me-not', name: 'Forget Me Not' },
  { file: 'cozy-puzzle', name: 'Cozy Puzzle' },
  { file: 'apple-cider', name: 'Apple Cider' },
  { file: 'morning-sky', name: 'Morning Sky', root: 392 },
];
const FADE = 3;
const MUSIC_LEVEL = 0.5;
// Pentatonic on F, which is in tune with every track that does not set its own root.
const SCALE = [0, 2, 4, 7, 9];
let root = 349.23;
/** i-th step of the scale that fits the current song (0 = low, 5 = an octave up). */
export const note = (i) => root * 2 ** (Math.floor(i / 5) + SCALE[i % 5] / 12);

export class GameAudio {
  constructor(settings) {
    this.settings = settings;
    this.index = 0;
    this.onTrack = () => {};
  }

  /** Must be called from a user gesture. Safe to call repeatedly. */
  unlock() {
    if (!this.ctx) this.prepare();
    if (!this.ctx || document.hidden) return;
    if (this.ctx.state !== 'running') this.ctx.resume();
    if (!this.started) {
      this.started = true;
      if (this.settings.music) this.playTrack(this.index);
    } else if (this.track?.el.paused) {
      // Touch browsers refuse playback on touch-down; this retries on touch-up.
      this.resumeTrack();
    }
  }

  /** Builds the audio graph. Slow (~0.4s), so it runs at load, not on the first click. */
  prepare() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = (this.ctx = new Ctx({ latencyHint: 'interactive' }));
    const limiter = ctx.createDynamicsCompressor();
    limiter.connect(ctx.destination);

    this.sfx = ctx.createGain();
    this.sfx.gain.value = this.settings.sound ? 1 : 0;
    this.sfx.connect(limiter);
    const reverb = ctx.createConvolver();
    const len = ctx.sampleRate * 1.8;
    const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = impulse.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    }
    reverb.buffer = impulse;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.22;
    this.wet.connect(reverb).connect(this.sfx);

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const n = this.noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;

    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 7000;
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = MUSIC_LEVEL;
    this.filter.connect(this.musicGain).connect(limiter);
  }

  playTrack(i) {
    if (!this.ctx) return;
    this.index = (i + TRACKS.length) % TRACKS.length;
    this.stopTrack();
    root = TRACKS[this.index].root ?? 349.23;
    const el = new Audio(`./music/${TRACKS[this.index].file}.mp3`);
    const gain = this.ctx.createGain();
    const t = this.ctx.currentTime;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(1, t + FADE);
    this.ctx.createMediaElementSource(el).connect(gain).connect(this.filter);
    const track = (this.track = { el, gain });
    const next = () => { if (this.track === track) this.playTrack(this.index + 1); };
    el.addEventListener('timeupdate', () => {
      if (el.duration && el.currentTime > el.duration - FADE) next();
    });
    el.addEventListener('ended', next);
    this.resumeTrack();
  }

  resumeTrack() {
    const { track } = this;
    track.el.play().then(() => {
      if (track.announced || this.track !== track) return;
      track.announced = true;
      this.onTrack(TRACKS[this.index].name);
    }).catch(() => {});
  }

  stopTrack() {
    if (!this.track) return;
    const { el, gain } = this.track;
    this.track = null;
    const t = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setTargetAtTime(0, t, FADE / 5);
    setTimeout(() => { el.pause(); gain.disconnect(); }, FADE * 1000);
  }

  nextTrack() {
    this.unlock();
    this.playTrack(this.index + 1);
  }

  setMusic(on) {
    this.settings.music = on;
    if (!this.ctx) return;
    if (on && !this.track) this.playTrack(this.index);
    if (!on) this.stopTrack();
  }

  setSound(on) {
    this.settings.sound = on;
    if (this.ctx) this.sfx.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.02);
  }

  setHidden(hidden) {
    if (!this.started) return;
    if (hidden) { this.ctx.suspend(); this.track?.el.pause(); }
    else { this.ctx.resume(); if (this.track) this.resumeTrack(); }
  }

  /** 'play' | 'fever' | 'over': opens or muffles the music. */
  mood(name) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const [freq, level] = { play: [7000, 1], fever: [20000, 1.45], over: [900, 0.8] }[name];
    this.filter.frequency.setTargetAtTime(freq, t, 0.35);
    this.musicGain.gain.setTargetAtTime(MUSIC_LEVEL * level, t, 0.35);
  }

  tone(freq, { at = 0, dur = 0.5, vol = 0.2, type = 'sine', slide = 1, wet = true } = {}) {
    const { ctx } = this;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide !== 1) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfx);
    if (wet) g.connect(this.wet);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  bell(freq, at = 0, vol = 0.2) {
    this.tone(freq, { at, dur: 1.1, vol });
    this.tone(freq * 2, { at, dur: 0.6, vol: vol * 0.35 });
    this.tone(freq * 4.02, { at, dur: 0.18, vol: vol * 0.22 });
  }

  thump(vol = 0.4) {
    this.tone(170, { dur: 0.16, vol, slide: 0.45, wet: false });
  }

  perfect(streak) {
    if (!this.ctx) return;
    this.thump(0.3);
    // Climb the scale, then keep dancing in the top octave.
    const i = streak <= 13 ? streak - 1 : 8 + ((streak - 13) * 2) % 5;
    this.bell(note(i), 0, 0.22);
    if (streak >= 3) this.bell(note(i + 2), 0.07, 0.09);
  }

  slice(amount) {
    if (!this.ctx) return;
    this.thump(0.42);
    const { ctx } = this;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    s.buffer = this.noise;
    f.type = 'bandpass';
    f.Q.value = 1.4;
    f.frequency.setValueAtTime(5200, t);
    f.frequency.exponentialRampToValueAtTime(1300, t + 0.16);
    g.gain.setValueAtTime(0.16 + 0.12 * amount, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    s.connect(f).connect(g).connect(this.sfx);
    s.start(t, Math.random() * 0.5, 0.2);
    this.tone(174.6, { dur: 0.28, vol: 0.16, type: 'triangle' });
  }

  fever() { if (this.ctx) for (let i = 0; i < 8; i++) this.bell(note(i + 3), i * 0.055, 0.11); }
  chapter() { if (this.ctx) [0, 2, 4, 5].forEach((n, i) => this.bell(note(n) / 2, i * 0.09, 0.11)); }
  record() { if (this.ctx) [5, 7, 8, 10].forEach((n, i) => this.bell(note(n), i * 0.1, 0.13)); }
  over() { if (this.ctx) [4, 2, 0].forEach((n, i) => this.bell(note(n) / 2, i * 0.15, 0.17)); }
  start() { if (this.ctx) [0, 3, 5].forEach((n, i) => this.bell(note(n), i * 0.05, 0.09)); }
}
