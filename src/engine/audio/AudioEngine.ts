/**
 * Synthesized sound, no audio files. Nothing is created until the first user
 * gesture, and `?mute` keeps it off entirely (no AudioContext at all).
 * Continuous layers (slosh, underwater room tone) follow the simulation's
 * energy; one-shots (crash, splash, bubbles, chimes) are triggered by events.
 */

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export class AudioEngine {
  ctx: BaseAudioContext | null = null;
  master!: GainNode;
  private comp!: DynamicsCompressorNode;
  private verb!: ConvolverNode;
  private verbIn!: GainNode;
  private noise!: AudioBuffer;
  private brown!: AudioBuffer;
  private sloshGain!: GainNode;
  private sloshFilter!: BiquadFilterNode;
  private roomGain!: GainNode;
  private roomFilter!: BiquadFilterNode;
  private gurgleGain!: GainNode;
  private musicBus!: GainNode;
  enabled = true;
  hardMuted: boolean;
  private lastCrash = 0;
  private lastSplash = 0;
  private lastBubble = 0;
  private musicNext = 0;
  private musicStep = 0;
  musicOn = false;
  bpm = 92;
  onBeat: ((beat: number) => void) | null = null;
  private beatTimer = 0;
  private beatClock = 0;
  private beatIdx = 0;

  constructor(hardMuted: boolean) {
    this.hardMuted = hardMuted;
  }

  get live() {
    return !!this.ctx && this.enabled;
  }

  /** call from a user gesture */
  unlock() {
    if (this.hardMuted || this.ctx) {
      if (this.ctx instanceof AudioContext && this.ctx.state === 'suspended' && this.enabled) void this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    this.build(new Ctx());
  }

  /** build the graph on a given context (also used for offline self-tests) */
  build(ctx: BaseAudioContext) {
    this.ctx = ctx;
    const sr = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, sr * 2, sr);
    const n = this.noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
    this.brown = ctx.createBuffer(1, sr * 3, sr);
    const b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < b.length; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      b[i] = last * 3.5;
    }
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -16;
    this.comp.ratio.value = 4;
    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? 0.8 : 0;
    this.comp.connect(this.master).connect(ctx.destination);
    // a small glassy room
    this.verb = ctx.createConvolver();
    const ir = ctx.createBuffer(2, sr * 1.6, sr);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2);
    }
    this.verb.buffer = ir;
    this.verbIn = ctx.createGain();
    this.verbIn.gain.value = 0.22;
    this.verbIn.connect(this.verb).connect(this.comp);

    // slosh: brown noise through a moving band-pass
    const sl = ctx.createBufferSource();
    sl.buffer = this.brown;
    sl.loop = true;
    this.sloshFilter = ctx.createBiquadFilter();
    this.sloshFilter.type = 'bandpass';
    this.sloshFilter.frequency.value = 380;
    this.sloshFilter.Q.value = 0.9;
    this.sloshGain = ctx.createGain();
    this.sloshGain.gain.value = 0;
    sl.connect(this.sloshFilter).connect(this.sloshGain).connect(this.comp);
    this.sloshGain.connect(this.verbIn);
    sl.start();
    // underwater room tone
    const rm = ctx.createBufferSource();
    rm.buffer = this.brown;
    rm.loop = true;
    rm.playbackRate.value = 0.6;
    this.roomFilter = ctx.createBiquadFilter();
    this.roomFilter.type = 'lowpass';
    this.roomFilter.frequency.value = 260;
    this.roomGain = ctx.createGain();
    this.roomGain.gain.value = 0;
    rm.connect(this.roomFilter).connect(this.roomGain).connect(this.comp);
    rm.start();
    // drain gurgle bus
    this.gurgleGain = ctx.createGain();
    this.gurgleGain.gain.value = 0;
    const gs = ctx.createBufferSource();
    gs.buffer = this.noise;
    gs.loop = true;
    const gf = ctx.createBiquadFilter();
    gf.type = 'bandpass';
    gf.frequency.value = 520;
    gf.Q.value = 6;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 7;
    const lg = ctx.createGain();
    lg.gain.value = 260;
    lfo.connect(lg).connect(gf.frequency);
    lfo.start();
    gs.connect(gf).connect(this.gurgleGain).connect(this.comp);
    gs.start();
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.32;
    this.musicBus.connect(this.comp);
    this.musicBus.connect(this.verbIn);
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(on ? 0.8 : 0, t, 0.08);
    if (this.ctx instanceof AudioContext) {
      if (on && this.ctx.state === 'suspended') void this.ctx.resume();
    }
  }

  private now() {
    return this.ctx!.currentTime;
  }

  private noiseBurst(dur: number, type: BiquadFilterType, f0: number, f1: number, q: number, gain: number, when = 0, toVerb = 0.3) {
    const ctx = this.ctx!;
    const t = this.now() + when;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = rand(0.9, 1.1);
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.03, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.comp);
    if (toVerb > 0) {
      const v = ctx.createGain();
      v.gain.value = toVerb;
      g.connect(v).connect(this.verbIn);
    }
    src.start(t, rand(0, 1));
    src.stop(t + dur + 0.05);
  }

  private tone(freq: number, dur: number, gain: number, type: OscillatorType = 'sine', when = 0, freqEnd?: number, out?: AudioNode) {
    const ctx = this.ctx!;
    const t = this.now() + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out ?? this.comp);
    o.start(t);
    o.stop(t + dur + 0.05);
    return g;
  }

  // ---------------------------------------------------------------- events

  rumble(duration: number) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = this.now();
    const src = ctx.createBufferSource();
    src.buffer = this.brown;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 140;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.9, t + duration * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration + 1.2);
    src.connect(f).connect(g).connect(this.comp);
    src.start(t);
    src.stop(t + duration + 1.4);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(34, t);
    o.frequency.linearRampToValueAtTime(46, t + duration);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.35, t + duration * 0.8);
    og.gain.exponentialRampToValueAtTime(0.0001, t + duration + 1);
    const trem = ctx.createOscillator();
    trem.frequency.value = 9;
    const tg = ctx.createGain();
    tg.gain.value = 0.12;
    trem.connect(tg).connect(og.gain);
    o.connect(og).connect(this.comp);
    o.start(t);
    trem.start(t);
    o.stop(t + duration + 1.1);
    trem.stop(t + duration + 1.1);
  }

  /** a wave hitting the glass */
  crash(intensity: number) {
    if (!this.ctx) return;
    const tnow = this.now();
    if (tnow - this.lastCrash < 0.35) return;
    this.lastCrash = tnow;
    const k = Math.min(1, intensity);
    this.noiseBurst(1.4 + k, 'lowpass', 3200, 240, 0.7, 0.55 * k + 0.08, 0, 0.6);
    this.noiseBurst(0.5, 'bandpass', 900, 300, 1.2, 0.3 * k, 0.02, 0.3);
    // the glass itself: a low dull thud
    this.tone(78, 0.5, 0.35 * k, 'sine', 0, 52);
    for (let i = 0; i < 10 * k; i++) this.tone(rand(1800, 4200), rand(0.03, 0.08), rand(0.01, 0.04) * k, 'sine', rand(0.1, 0.9), rand(900, 1600));
  }

  splash(size: number, speed: number) {
    if (!this.ctx) return;
    const tnow = this.now();
    if (tnow - this.lastSplash < 0.06) return;
    this.lastSplash = tnow;
    const k = Math.min(1, (speed / 2200) * (0.5 + size / 300));
    if (k < 0.04) return;
    this.noiseBurst(0.35 + k * 0.5, 'bandpass', 2400, 600, 0.8, 0.45 * k + 0.04, 0, 0.4);
    // the plop: a falling resonance
    const f0 = 900 - Math.min(600, size * 2);
    this.tone(f0, 0.16, 0.25 * k + 0.03, 'sine', 0.01, f0 * 0.35);
    for (let i = 0; i < 6 * k + 2; i++) this.tone(rand(1500, 3800), rand(0.02, 0.06), rand(0.01, 0.05) * k, 'sine', rand(0.08, 0.5));
  }

  bubble() {
    if (!this.ctx) return;
    const tnow = this.now();
    if (tnow - this.lastBubble < 0.05) return;
    this.lastBubble = tnow;
    const f = rand(380, 1100);
    this.tone(f, rand(0.04, 0.09), rand(0.02, 0.06), 'sine', 0, f * rand(1.6, 2.4));
  }

  /** restore: a glassy chime per piece settling home, rising through a scale */
  chime(i: number, total: number) {
    if (!this.ctx) return;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const note = scale[Math.floor((i / Math.max(1, total)) * (scale.length - 1))];
    const f = 523.25 * Math.pow(2, note / 12);
    const v = this.ctx.createGain();
    v.gain.value = 0.5;
    v.connect(this.verbIn);
    this.tone(f, 0.9, 0.05, 'sine', 0, undefined, v);
    this.tone(f * 2.76, 0.35, 0.015, 'sine', 0, undefined, v);
    this.tone(f, 0.6, 0.035, 'triangle');
    this.noiseBurst(0.02, 'highpass', 6000, 5000, 0.5, 0.04, 0, 0);
  }

  click() {
    if (!this.ctx) return;
    this.noiseBurst(0.025, 'highpass', 5000, 3000, 0.6, 0.12, 0, 0);
    this.tone(1800, 0.03, 0.05, 'sine');
  }

  /** a short rising whoosh (reverse time) */
  rewind() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = this.now();
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.4;
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(3200, t + 1.3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 1.1);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    src.connect(f).connect(g).connect(this.comp);
    g.connect(this.verbIn);
    src.start(t);
    src.stop(t + 1.5);
  }

  trash() {
    if (!this.ctx) return;
    this.noiseBurst(0.9, 'bandpass', 1400, 500, 1.1, 0.25, 0, 0.4);
    for (let i = 0; i < 8; i++) this.tone(rand(400, 1000), 0.07, 0.04, 'sine', 0.15 + i * rand(0.05, 0.12), rand(900, 1800));
  }

  // ---------------------------------------------------------------- continuous

  /**
   * energy: mean particle speed (px/s); impact: wall hits this frame;
   * water: 0..1 fill; drain: 0..1
   */
  update(dt: number, energy: number, impact: number, water: number, drain: number) {
    this.tickBeats(dt);
    if (!this.ctx) return;
    const t = this.now();
    const e = Math.min(1, energy / 900);
    const sl = water > 0.02 ? Math.min(0.55, e * 0.6 + Math.min(0.4, impact / 4e6)) : 0;
    this.sloshGain.gain.setTargetAtTime(sl, t, 0.08);
    this.sloshFilter.frequency.setTargetAtTime(220 + e * 900, t, 0.1);
    this.roomGain.gain.setTargetAtTime(water > 0.1 ? 0.06 + 0.03 * (1 - e) : 0, t, 0.6);
    this.gurgleGain.gain.setTargetAtTime(drain * 0.12, t, 0.2);
    if (this.musicOn) this.scheduleMusic();
  }

  // ---------------------------------------------------------------- music

  toggleMusic(on?: boolean) {
    this.musicOn = on ?? !this.musicOn;
    this.beatClock = 0;
    if (this.ctx) this.musicNext = this.now() + 0.08;
    this.musicStep = 0;
    return this.musicOn;
  }

  /** beats run even without sound so the water still pulses to the music */
  private tickBeats(dt: number) {
    if (!this.musicOn) return;
    const spb = 60 / this.bpm;
    this.beatClock += dt;
    this.beatTimer += dt;
    while (this.beatClock >= spb) {
      this.beatClock -= spb;
      this.onBeat?.(this.beatIdx++);
    }
  }

  private scheduleMusic() {
    const ctx = this.ctx!;
    const spb = 60 / this.bpm;
    const step = spb / 2; // eighth notes
    // Am9 · Fmaj7 · Cmaj7 · G6
    const chords = [
      [57, 60, 64, 67, 71],
      [53, 57, 60, 64, 69],
      [48, 55, 59, 64, 67],
      [55, 59, 62, 64, 69],
    ];
    const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
    while (this.musicNext < ctx.currentTime + 0.2) {
      const s = this.musicStep;
      const bar = Math.floor(s / 8) % 4;
      const ch = chords[bar];
      const when = this.musicNext - ctx.currentTime;
      if (s % 8 === 0) {
        // soft pad
        for (const m of ch.slice(0, 4)) {
          const o = ctx.createOscillator();
          o.type = 'triangle';
          o.frequency.value = mtof(m - 12);
          o.detune.value = rand(-6, 6);
          const g = ctx.createGain();
          const t0 = this.musicNext;
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.4);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + spb * 4);
          const f = ctx.createBiquadFilter();
          f.type = 'lowpass';
          f.frequency.value = 900;
          o.connect(f).connect(g).connect(this.musicBus);
          o.start(t0);
          o.stop(t0 + spb * 4 + 0.1);
        }
        // kick
        this.tone(95, 0.28, 0.4, 'sine', when, 42, this.musicBus);
      }
      if (s % 8 === 4) this.tone(95, 0.22, 0.25, 'sine', when, 45, this.musicBus);
      // pluck arpeggio
      const pat = [0, 2, 4, 3, 1, 4, 2, 3];
      const m = ch[pat[s % 8]] + 12;
      this.tone(mtof(m), 0.5, 0.07, 'sine', when, undefined, this.musicBus);
      this.tone(mtof(m) * 2, 0.18, 0.015, 'sine', when, undefined, this.musicBus);
      if (s % 2 === 1) this.noiseBurst(0.04, 'highpass', 8000, 7000, 0.7, 0.025, when, 0);
      this.musicNext += step;
      this.musicStep++;
    }
  }

  /** silent self-test: render a few events offline and report levels */
  static async selfTest() {
    const sr = 22050;
    const off = new OfflineAudioContext(2, sr * 3, sr);
    const a = new AudioEngine(false);
    a.build(off);
    a.rumble(1);
    a.crash(1);
    a.splash(200, 1800);
    a.bubble();
    a.chime(3, 10);
    a.click();
    a.trash();
    a.rewind();
    a.musicOn = true;
    a.musicNext = 0.05;
    a.update(0.016, 800, 1e6, 1, 0.5);
    const buf = await off.startRendering();
    const d = buf.getChannelData(0);
    let peak = 0;
    let sum = 0;
    let bad = 0;
    for (let i = 0; i < d.length; i++) {
      const v = d[i];
      if (!Number.isFinite(v)) bad++;
      peak = Math.max(peak, Math.abs(v));
      sum += v * v;
    }
    return { peak, rms: Math.sqrt(sum / d.length), nonFinite: bad, seconds: buf.duration };
  }
}
