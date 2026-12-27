// Web Audio synth: wind, engine, doppler whooshes, SFX and a tiny music sequencer
export class AudioSys {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.volume = 0.8;
    this.muted = false;
    this.musicOn = false;
    this._nextNote = 0;
    this._step = 0;
    this._tempo = 138;
  }

  init() {
    if (this.ready) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch (e) {
      return;
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    // 2s white noise buffer
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // wind
    this.windSrc = ctx.createBufferSource();
    this.windSrc.buffer = this.noiseBuf;
    this.windSrc.loop = true;
    this.windF = ctx.createBiquadFilter();
    this.windF.type = 'bandpass';
    this.windF.frequency.value = 500;
    this.windF.Q.value = 0.6;
    this.windG = ctx.createGain();
    this.windG.gain.value = 0;
    this.windSrc.connect(this.windF);
    this.windF.connect(this.windG);
    this.windG.connect(this.master);
    this.windSrc.start();

    // boost noise layer
    this.boostSrc = ctx.createBufferSource();
    this.boostSrc.buffer = this.noiseBuf;
    this.boostSrc.loop = true;
    this.boostF = ctx.createBiquadFilter();
    this.boostF.type = 'highpass';
    this.boostF.frequency.value = 1200;
    this.boostG = ctx.createGain();
    this.boostG.gain.value = 0;
    this.boostSrc.connect(this.boostF);
    this.boostF.connect(this.boostG);
    this.boostG.connect(this.master);
    this.boostSrc.start();

    // engine hum
    this.engG = ctx.createGain();
    this.engG.gain.value = 0;
    this.engF = ctx.createBiquadFilter();
    this.engF.type = 'lowpass';
    this.engF.frequency.value = 380;
    this.eng1 = ctx.createOscillator();
    this.eng1.type = 'sawtooth';
    this.eng1.frequency.value = 55;
    this.eng2 = ctx.createOscillator();
    this.eng2.type = 'square';
    this.eng2.frequency.value = 82;
    const e2g = ctx.createGain();
    e2g.gain.value = 0.35;
    this.eng1.connect(this.engF);
    this.eng2.connect(e2g);
    e2g.connect(this.engF);
    this.engF.connect(this.engG);
    this.engG.connect(this.master);
    this.eng1.start();
    this.eng2.start();

    // music bus
    this.musicG = ctx.createGain();
    this.musicG.gain.value = 0.0;
    this.musicG.connect(this.master);

    this.ready = true;
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        this.ctx.resume();
      } catch (e) {}
    }
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.ready) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
  }
  setMuted(b) {
    this.muted = !!b;
    if (this.ready) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
  }

  // speedFactor 0..1.3, boosting bool, active bool
  setEngine(speedFactor, boosting, active) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const sf = Math.max(0, Math.min(1.4, speedFactor));
    this.windG.gain.setTargetAtTime(active ? 0.08 + sf * 0.3 : 0, t, 0.12);
    this.windF.frequency.setTargetAtTime(300 + sf * 1500, t, 0.15);
    this.engG.gain.setTargetAtTime(active ? 0.05 + sf * 0.09 : 0, t, 0.15);
    const base = 46 + sf * 150;
    this.eng1.frequency.setTargetAtTime(base, t, 0.1);
    this.eng2.frequency.setTargetAtTime(base * 1.502, t, 0.1);
    this.engF.frequency.setTargetAtTime(300 + sf * 900, t, 0.15);
    this.boostG.gain.setTargetAtTime(active && boosting ? 0.22 : 0, t, 0.08);
  }

  startMusic() {
    if (!this.ready) return;
    this.musicOn = true;
    this._nextNote = this.ctx.currentTime + 0.08;
    this._step = 0;
    this.musicG.gain.setTargetAtTime(0.38, this.ctx.currentTime, 0.2);
  }
  stopMusic() {
    if (!this.ready) return;
    this.musicOn = false;
    this.musicG.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.15);
  }
  setTempo(bpm) {
    this._tempo = bpm;
  }

  // call every frame: schedule notes slightly ahead
  musicTick() {
    if (!this.ready || !this.musicOn) return;
    const ctx = this.ctx;
    const stepDur = 60 / this._tempo / 4; // 16th
    if (this._nextNote < ctx.currentTime - 0.2) this._nextNote = ctx.currentTime + 0.05;
    while (this._nextNote < ctx.currentTime + 0.18) {
      this._playStep(this._step, this._nextNote, stepDur);
      this._step++;
      this._nextNote += stepDur;
    }
  }

  _playStep(step, t, sd) {
    const ctx = this.ctx;
    const s16 = step % 16;
    const bar = Math.floor(step / 16) % 4;
    // chord roots (Am F C G) frequencies
    const roots = [55, 43.65, 65.41, 49.0];
    const root = roots[bar];
    // kick on beats 0, 8 (+ syncopation 6)
    if (s16 === 0 || s16 === 8 || s16 === 6 || s16 === 11) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(44, t + 0.11);
      g.gain.setValueAtTime(0.9, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      o.connect(g);
      g.connect(this.musicG);
      o.start(t);
      o.stop(t + 0.18);
    }
    // hat on every 16th (accent on offbeats)
    {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.playbackRate.value = 1.5;
      const f = ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = 7000;
      const g = ctx.createGain();
      const acc = s16 % 4 === 2 ? 0.16 : 0.07;
      g.gain.setValueAtTime(acc, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      src.connect(f);
      f.connect(g);
      g.connect(this.musicG);
      src.start(t, (step * 0.37) % 1.5, 0.05);
    }
    // bass on 8ths
    if (s16 % 2 === 0) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 420;
      o.type = 'sawtooth';
      const mult = s16 === 6 || s16 === 14 ? 2 : 1;
      o.frequency.value = root * mult;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.36, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + sd * 1.7);
      o.connect(f);
      f.connect(g);
      g.connect(this.musicG);
      o.start(t);
      o.stop(t + sd * 1.8);
    }
    // arp lead
    {
      const notes = [0, 3, 7, 12, 7, 3, 10, 12];
      const semi = notes[(step + bar * 2) % notes.length];
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'square';
      o.frequency.value = root * 4 * Math.pow(2, semi / 12);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 2600;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.075, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0008, t + sd * 1.1);
      o.connect(f);
      f.connect(g);
      g.connect(this.musicG);
      o.start(t);
      o.stop(t + sd * 1.2);
    }
  }

  _tone(type, f0, f1, dur, gain, delay = 0) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  _noise(filterType, f0, f1, q, dur, gain, delay = 0) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t, Math.random() * 1.2, dur + 0.08);
  }

  sfx(kind) {
    if (!this.ready) return;
    switch (kind) {
      case 'coin':
        this._tone('square', 1320, 1320, 0.06, 0.1);
        this._tone('square', 1760, 1760, 0.14, 0.1, 0.055);
        break;
      case 'power':
        this._tone('triangle', 520, 520, 0.09, 0.16);
        this._tone('triangle', 660, 660, 0.09, 0.16, 0.07);
        this._tone('triangle', 880, 880, 0.2, 0.16, 0.14);
        break;
      case 'boost':
        this._tone('sawtooth', 180, 900, 0.45, 0.16);
        this._noise('highpass', 600, 3500, 0.8, 0.5, 0.2);
        break;
      case 'jump':
        this._tone('sine', 280, 720, 0.2, 0.18);
        break;
      case 'slide':
        this._noise('bandpass', 1600, 420, 1.2, 0.28, 0.16);
        break;
      case 'swish':
        this._noise('bandpass', 900, 1800, 1.5, 0.09, 0.07);
        break;
      case 'near':
        this._noise('bandpass', 2400, 500, 1.8, 0.22, 0.22);
        this._tone('sine', 1560, 2100, 0.12, 0.08, 0.02);
        break;
      case 'smash':
        this._noise('lowpass', 3000, 300, 0.6, 0.32, 0.34);
        this._tone('sawtooth', 420, 70, 0.26, 0.2);
        break;
      case 'hit':
        this._noise('lowpass', 2500, 160, 0.5, 0.55, 0.45);
        this._tone('sawtooth', 240, 42, 0.5, 0.3);
        break;
      case 'stage':
        this._tone('triangle', 523, 523, 0.14, 0.15);
        this._tone('triangle', 659, 659, 0.14, 0.15, 0.1);
        this._tone('triangle', 784, 784, 0.14, 0.15, 0.2);
        this._tone('triangle', 1046, 1046, 0.34, 0.16, 0.3);
        break;
      case 'click':
        this._tone('sine', 880, 660, 0.07, 0.12);
        break;
      case 'over':
        this._tone('sawtooth', 330, 82, 0.7, 0.16);
        break;
      default:
        break;
    }
  }
}
