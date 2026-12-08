// audio.js — every sound in Pocket League is synthesized with WebAudio:
// boot thumps, a two-tone whistle, a referee's full-time blast, and a crowd
// bed of filtered noise that murmurs during play and swells when a goal goes
// in. No audio files, nothing loaded.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.crowdGain = null;
    this.muted = false;
    this.crowdLevel = 0.12;
  }

  // Browsers unlock audio on a gesture; the match calls this on any input
  // and once when a demo starts (headless captures run with autoplay on).
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(this.ctx.destination);
    this.startCrowdBed();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.55, this.ctx.currentTime, 0.03);
    }
  }

  startCrowdBed() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      // Brownish noise: a crowd is low, soft and endless.
      const white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      data[i] = last * 2.6;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 640;
    this.crowdGain = ctx.createGain();
    this.crowdGain.gain.value = this.crowdLevel * 0.16;
    src.connect(filter).connect(this.crowdGain).connect(this.master);
    src.start();
  }

  // 0 = hush, 1 = pandemonium. The match eases this back down over time.
  setCrowd(level) {
    this.crowdLevel = level;
    if (this.crowdGain && this.ctx) {
      this.crowdGain.gain.setTargetAtTime(0.03 + level * 0.30, this.ctx.currentTime, 0.18);
    }
  }

  blip(freqA, freqB, dur, type, gain, when = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqA, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqB), t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  kick(power = 0.5) {
    // A boot through the ball: low sine drop with a noise click on top.
    this.blip(150 + power * 90, 48, 0.10 + power * 0.06, 'sine', 0.5 + power * 0.4);
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.03, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = 0.20 + power * 0.25;
    src.connect(g).connect(this.master);
    src.start(t);
  }

  pass() {
    this.blip(120, 60, 0.07, 'sine', 0.32);
  }

  bounce() {
    this.blip(220, 90, 0.05, 'triangle', 0.12);
  }

  whistle(blasts = 1, long = false) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    for (let i = 0; i < blasts; i++) {
      const start = ctx.currentTime + i * (long ? 0.45 : 0.28);
      const dur = long ? 0.42 : 0.16;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 2350;
      lfo.frequency.value = 42;
      lfoGain.gain.value = 160;
      lfo.connect(lfoGain).connect(osc.frequency);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.10, start + 0.02);
      g.gain.setValueAtTime(0.10, start + dur - 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(g).connect(this.master);
      osc.start(start);
      lfo.start(start);
      osc.stop(start + dur + 0.02);
      lfo.stop(start + dur + 0.02);
    }
  }

  goalCheer() {
    this.setCrowd(1);
    // A bright rising roar over the bed: a few detuned saws, quickly gone.
    this.blip(392, 392, 0.5, 'sawtooth', 0.05);
    this.blip(494, 494, 0.5, 'sawtooth', 0.045);
    this.blip(587, 587, 0.62, 'sawtooth', 0.04);
  }

  uiClick() {
    this.blip(660, 520, 0.06, 'triangle', 0.18);
  }
}
