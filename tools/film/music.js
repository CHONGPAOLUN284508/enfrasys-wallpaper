/*
 * Original score for the promo film, rendered offline with Web Audio (no
 * device is opened: an OfflineAudioContext renders straight to a buffer).
 * 120 BPM, D minor (Dm9 - Bbmaj9 - Fadd9 - C), 2 s bars:
 *   bar 0      card       pad swell, riser
 *   bars 1-3   the dock   light groove: soft kick, shaker, water-drop pluck
 *   bar 4      card       break, roll and riser
 *   bars 5-8   the window the drop: four on the floor, claps, bass, stabs
 *   bar 9      card       break
 *   bars 10-12 grab       groove
 *   bar 13     card       break, riser
 *   bars 14-16 the panel  groove with sparkle
 *   bars 17-18 end card   final chord and its tail
 * Sound effects (whoosh, slosh, splashes, drops) sit on the film's event log.
 *   window.renderPromoMusic(events, seconds) -> Promise<{ wav: base64 }>
 */
(() => {
  const SR = 48000;
  const BEAT = 0.5;
  const BAR = 2;
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const rnd = (() => {
    let s = 7;
    return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  })();
  const R = (a, b) => a + (b - a) * rnd();

  // chords: [bass root, pad voicing, pluck notes]
  const CH = {
    Dm: [38, [50, 57, 60, 64, 69], [62, 65, 69, 72, 76]],
    Bb: [34, [46, 53, 57, 60, 62], [58, 62, 65, 69, 74]],
    F: [41, [53, 57, 60, 64, 67], [60, 65, 69, 72, 79]],
    C: [36, [48, 55, 60, 62, 67], [60, 64, 67, 72, 74]],
  };
  const PLAN = ['Dm', 'Dm', 'Bb', 'F', 'C', 'Dm', 'Bb', 'F', 'C', 'Dm', 'Dm', 'Bb', 'F', 'C', 'Dm', 'Bb', 'F', 'Dm', 'Dm'];
  const GROOVE = new Set([5, 6, 7, 8, 10, 11, 12, 14, 15, 16]); // full drums
  const LIGHT = new Set([1, 2, 3]); // soft drums
  const BREAK = new Set([0, 4, 9, 13]);

  window.renderPromoMusic = async (events, seconds) => {
    const ctx = new OfflineAudioContext(2, Math.ceil(seconds * SR), SR);
    const noiseBuf = (() => {
      const b = ctx.createBuffer(2, SR * 3, SR);
      for (let c = 0; c < 2; c++) {
        const d = b.getChannelData(c);
        for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
      }
      return b;
    })();
    const noise = (t, dur, rate = 1) => {
      const s = ctx.createBufferSource();
      s.buffer = noiseBuf;
      s.loop = true;
      s.playbackRate.value = rate;
      s.start(t, R(0, 2));
      s.stop(t + dur + 0.05);
      return s;
    };
    const gain = (v = 1) => {
      const g = ctx.createGain();
      g.gain.value = v;
      return g;
    };
    const filt = (type, f, q = 0.7) => {
      const n = ctx.createBiquadFilter();
      n.type = type;
      n.frequency.value = f;
      n.Q.value = q;
      return n;
    };
    const pan = (p) => {
      const n = ctx.createStereoPanner();
      n.pan.value = p;
      return n;
    };

    // ---- buses: music (ducked by the kick), drums, fx; reverb and delay sends
    const master = gain(0.9);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 2.5;
    comp.attack.value = 0.01;
    comp.release.value = 0.2;
    const warm = filt('lowpass', 15000, 0.5);
    master.connect(comp).connect(warm).connect(ctx.destination);
    const duck = gain(1); // pad and bass breathe with the kick
    duck.connect(master);
    const drums = gain(0.9);
    drums.connect(master);
    const fx = gain(0.85);
    fx.connect(master);
    // reverb: a decaying, decorrelated noise tail, darkened
    const verb = ctx.createConvolver();
    {
      const len = SR * 2.6;
      const ir = ctx.createBuffer(2, len, SR);
      for (let c = 0; c < 2; c++) {
        const d = ir.getChannelData(c);
        let lp = 0;
        for (let i = 0; i < len; i++) {
          lp += ((rnd() * 2 - 1) - lp) * 0.32;
          d[i] = lp * Math.pow(1 - i / len, 2.6) * (i < SR * 0.012 ? i / (SR * 0.012) : 1);
        }
      }
      verb.buffer = ir;
    }
    const verbIn = gain(1);
    verbIn.connect(filt('highpass', 220)).connect(verb).connect(gain(0.55)).connect(master);
    // a dotted-eighth delay for the plucks
    const dly = ctx.createDelay(1);
    dly.delayTime.value = 0.375;
    const fb = gain(0.32);
    const dlyIn = gain(1);
    const dlyTone = filt('lowpass', 3200);
    dlyIn.connect(dly).connect(dlyTone).connect(fb).connect(dly);
    dlyTone.connect(pan(0.35)).connect(gain(0.5)).connect(master);
    dlyTone.connect(verbIn);

    // ---- instruments
    const kick = (t, v = 1) => {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(155, t);
      o.frequency.exponentialRampToValueAtTime(46, t + 0.1);
      const g = gain(0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.95 * v, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      o.connect(g).connect(drums);
      o.start(t);
      o.stop(t + 0.5);
      const c = noise(t, 0.02);
      const cg = gain(0);
      cg.gain.setValueAtTime(0.25 * v, t);
      cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
      c.connect(filt('highpass', 2500)).connect(cg).connect(drums);
      // the music bus ducks under it
      duck.gain.setValueAtTime(1, t);
      duck.gain.linearRampToValueAtTime(0.42 + 0.58 * (1 - v), t + 0.012);
      duck.gain.setTargetAtTime(1, t + 0.04, 0.09);
    };
    const clap = (t, v = 1) => {
      const g = gain(0);
      for (const [o, a] of [[0, 0.7], [0.011, 0.55], [0.022, 1]]) {
        g.gain.setValueAtTime(a * 0.5 * v, t + o);
        g.gain.exponentialRampToValueAtTime(0.03 * v, t + o + 0.009);
      }
      g.gain.setValueAtTime(0.5 * v, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      noise(t, 0.3).connect(filt('bandpass', 1450, 0.9)).connect(g);
      g.connect(pan(0.05)).connect(drums);
      g.connect(gain(0.35)).connect(verbIn);
    };
    const hat = (t, v = 1, open = false, p = 0.2) => {
      const g = gain(0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16 * v, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (open ? 0.2 : 0.045));
      noise(t, open ? 0.25 : 0.06).connect(filt('highpass', open ? 6500 : 7800)).connect(filt('lowpass', 13000)).connect(g).connect(pan(p)).connect(drums);
    };
    const shaker = (t, v = 1) => {
      const g = gain(0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.08 * v, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      noise(t, 0.09).connect(filt('bandpass', 5800, 1.2)).connect(g).connect(pan(-0.25)).connect(drums);
    };
    // pad: detuned saws, slow attack, darkened, wide
    const pad = (t, dur, notes, cutoff, v = 1, cutEnd = cutoff) => {
      const f = filt('lowpass', cutoff, 0.6);
      f.frequency.setValueAtTime(cutoff, t);
      f.frequency.linearRampToValueAtTime(cutEnd, t + dur);
      const g = gain(0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.05 * v, t + 0.35);
      g.gain.setValueAtTime(0.05 * v, t + dur - 0.05);
      g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.6);
      f.connect(g);
      g.connect(duck);
      g.connect(gain(0.5)).connect(verbIn);
      notes.forEach((m, i) => {
        for (const d of [-9, 0, 8]) {
          const o = ctx.createOscillator();
          o.type = 'sawtooth';
          o.frequency.value = mtof(m);
          o.detune.value = d + R(-2, 2);
          o.connect(pan(((i % 2) * 2 - 1) * 0.45 + d * 0.02)).connect(f);
          o.start(t);
          o.stop(t + dur + 0.7);
        }
      });
    };
    // sub bass
    const bass = (t, dur, m, v = 1) => {
      const o = ctx.createOscillator();
      o.frequency.value = mtof(m);
      const o2 = ctx.createOscillator();
      o2.type = 'triangle';
      o2.frequency.value = mtof(m + 12);
      const g = gain(0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.42 * v, t + 0.012);
      g.gain.setTargetAtTime(0.3 * v, t + 0.05, 0.15);
      g.gain.setValueAtTime(0.3 * v, t + dur - 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      o2.connect(gain(0.18)).connect(g);
      g.connect(filt('lowpass', 900)).connect(duck);
      o.start(t);
      o2.start(t);
      o.stop(t + dur + 0.02);
      o2.stop(t + dur + 0.02);
    };
    // the water-drop pluck: FM, the pitch bending up a touch like a drop
    const pluck = (t, m, v = 1, p = 0) => {
      const f0 = mtof(m);
      const car = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const mg = gain(0);
      car.frequency.setValueAtTime(f0 * 0.985, t);
      car.frequency.exponentialRampToValueAtTime(f0, t + 0.03);
      mod.frequency.value = f0 * 2;
      mg.gain.setValueAtTime(f0 * 1.6, t);
      mg.gain.exponentialRampToValueAtTime(f0 * 0.05, t + 0.25);
      mod.connect(mg).connect(car.frequency);
      const g = gain(0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.11 * v, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      const out = pan(p);
      car.connect(g).connect(filt('lowpass', 5200)).connect(out);
      out.connect(master);
      out.connect(gain(0.45)).connect(dlyIn);
      out.connect(gain(0.3)).connect(verbIn);
      car.start(t);
      mod.start(t);
      car.stop(t + 0.6);
      mod.stop(t + 0.6);
    };
    const stab = (t, notes, v = 1) => {
      const f = filt('lowpass', 2600, 0.8);
      f.frequency.setValueAtTime(3400, t);
      f.frequency.exponentialRampToValueAtTime(900, t + 0.22);
      const g = gain(0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.045 * v, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      f.connect(g);
      g.connect(duck);
      g.connect(gain(0.6)).connect(verbIn);
      notes.forEach((m, i) => {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = mtof(m + 12);
        o.detune.value = R(-6, 6);
        o.connect(pan(i % 2 ? 0.3 : -0.3)).connect(f);
        o.start(t);
        o.stop(t + 0.35);
      });
    };
    const riser = (t, dur, v = 1) => {
      const f = filt('bandpass', 400, 1.4);
      f.frequency.setValueAtTime(350, t);
      f.frequency.exponentialRampToValueAtTime(7000, t + dur);
      const g = gain(0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16 * v, t + dur);
      g.gain.setValueAtTime(0.0001, t + dur + 0.01);
      noise(t, dur).connect(f).connect(g);
      g.connect(fx);
      g.connect(gain(0.5)).connect(verbIn);
    };
    const impact = (t, v = 1) => {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(70, t);
      o.frequency.exponentialRampToValueAtTime(32, t + 0.9);
      const g = gain(0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.55 * v, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
      o.connect(g).connect(fx);
      o.start(t);
      o.stop(t + 1.5);
      const n = noise(t, 1.2);
      const ng = gain(0);
      ng.gain.setValueAtTime(0.18 * v, t);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      const nf = filt('lowpass', 3000);
      nf.frequency.setValueAtTime(3500, t);
      nf.frequency.exponentialRampToValueAtTime(300, t + 0.8);
      n.connect(nf).connect(ng);
      ng.connect(fx);
      ng.connect(gain(0.9)).connect(verbIn);
    };
    // sound effects, water themed and quiet: felt more than heard
    const whoosh = (t, dur, v = 1, p = 0) => {
      const f = filt('bandpass', 500, 0.9);
      f.frequency.setValueAtTime(300, t);
      f.frequency.exponentialRampToValueAtTime(1600, t + dur * 0.6);
      f.frequency.exponentialRampToValueAtTime(500, t + dur);
      const g = gain(0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09 * v, t + dur * 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      noise(t, dur).connect(f).connect(g).connect(pan(p)).connect(fx);
    };
    const drop = (t, v = 1, f0 = R(700, 1300)) => {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f0 * R(1.4, 1.8), t + 0.07);
      const g = gain(0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05 * v, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      o.connect(g).connect(pan(R(-0.5, 0.5))).connect(fx);
      g.connect(gain(0.5)).connect(verbIn);
      o.start(t);
      o.stop(t + 0.16);
    };
    const splash = (t, v = 1) => {
      const f = filt('lowpass', 4200, 0.7);
      f.frequency.setValueAtTime(4200, t);
      f.frequency.exponentialRampToValueAtTime(450, t + 0.7);
      const g = gain(0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.2 * v, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
      noise(t, 0.9, 0.8).connect(filt('highpass', 180)).connect(f).connect(g);
      g.connect(fx);
      g.connect(gain(0.6)).connect(verbIn);
      for (let i = 0; i < 6; i++) drop(t + R(0.08, 0.6), v * R(0.5, 1));
    };
    const slosh = (t, dur, hz, v = 1) => {
      const f = filt('lowpass', 900, 0.6);
      const g = gain(0);
      g.gain.setValueAtTime(0.0001, t);
      const steps = Math.ceil(dur * 60);
      for (let i = 0; i <= steps; i++) {
        const tt = t + (i / steps) * dur;
        const env = Math.min(1, (i / steps) * 5) * Math.min(1, (1 - i / steps) * 4);
        g.gain.linearRampToValueAtTime((0.02 + 0.1 * Math.abs(Math.sin(Math.PI * hz * (tt - t)))) * env * v, tt);
      }
      g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.2);
      noise(t, dur + 0.3, 0.6).connect(filt('highpass', 120)).connect(f).connect(g).connect(fx);
    };
    const tick = (t, v = 1) => {
      const o = ctx.createOscillator();
      o.frequency.value = 2400;
      const g = gain(0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.035 * v, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
      o.connect(g).connect(fx);
      o.start(t);
      o.stop(t + 0.04);
    };
    const pour = (t, dur, v = 1) => {
      const g = gain(0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.07 * v, t + 0.25);
      g.gain.setValueAtTime(0.07 * v, t + dur - 0.3);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      noise(t, dur, 0.9).connect(filt('bandpass', 1800, 0.8)).connect(filt('lowpass', 3500)).connect(g).connect(fx);
      for (let x = t + 0.1; x < t + dur; x += R(0.06, 0.16)) drop(x, 0.6, R(500, 1100));
    };

    // ---- arrangement
    for (let b = 0; b < PLAN.length; b++) {
      const t0 = b * BAR;
      if (t0 >= seconds) break;
      const [root, voicing, arp] = CH[PLAN[b]];
      const end = b >= 17;
      // pad: dark in the breaks, opening up in the groove
      if (b === 17) pad(t0, 3.6, voicing.map((m) => m + 12).concat([voicing[0]]), 1800, 1.15, 600);
      // (in the breaks the pad carries the card, opening toward the next section)
      else if (b < 17) pad(t0, BAR, voicing, GROOVE.has(b) ? 2400 : LIGHT.has(b) ? 1100 : 800, BREAK.has(b) ? 1.6 : LIGHT.has(b) ? 0.7 : 1, GROOVE.has(b) ? 2600 : BREAK.has(b) ? 2400 : 1500);
      // bass
      if (GROOVE.has(b)) {
        for (let i = 0; i < 8; i++) bass(t0 + i * 0.25, 0.22, root + (i % 4 === 3 ? 12 : 0), i % 2 ? 0.7 : 1);
      } else if (LIGHT.has(b)) {
        // the light groove leaves room for the drop
        bass(t0, BAR - 0.05, root, 0.5);
      } else if (b === 17) {
        bass(t0, 3.2, root, 0.85);
      }
      // drums
      if (GROOVE.has(b)) {
        for (let i = 0; i < 4; i++) kick(t0 + i * BEAT, 1);
        clap(t0 + BEAT, 1);
        clap(t0 + 3 * BEAT, 1);
        for (let i = 0; i < 16; i++) hat(t0 + i * 0.125, i % 4 === 2 ? 1 : i % 2 ? 0.45 : 0.7, false, i % 2 ? 0.25 : -0.1);
        for (let i = 0; i < 4; i++) hat(t0 + i * BEAT + 0.25, 0.55, true, 0.15);
      } else if (LIGHT.has(b)) {
        kick(t0, 0.7);
        kick(t0 + 2 * BEAT, 0.6);
        for (let i = 0; i < 16; i++) shaker(t0 + i * 0.125, i % 4 === 2 ? 1 : 0.55);
        if (b === 3) clap(t0 + 3 * BEAT, 0.6);
      }
      // the pluck: arpeggio in eighths, a little sparser in the light part
      if (GROOVE.has(b) || LIGHT.has(b)) {
        const pat = [0, 2, 4, 1, 3, 2, 4, 3];
        for (let i = 0; i < 8; i++) {
          if (LIGHT.has(b) && i % 2 === 1 && b === 1) continue;
          pluck(t0 + i * 0.25, arp[pat[i]] + (b >= 14 && i === 6 ? 12 : 0), LIGHT.has(b) ? 0.8 : 1, i % 2 ? 0.25 : -0.2);
        }
      }
      if (GROOVE.has(b)) {
        // chord stabs on the off-beats of beats 2 and 4
        stab(t0 + 0.75, voicing.slice(1), 0.8);
        stab(t0 + 1.75, voicing.slice(1), 0.8);
      }
      // breaks: the motif alone, then a riser into the next section
      if (BREAK.has(b) && b > 0) {
        [0, 3, 2, 4].forEach((k, i) => pluck(t0 + i * 0.5, arp[k] + 12, 0.7, i % 2 ? 0.3 : -0.3));
      }
      if (BREAK.has(b)) riser(t0 + (b === 0 ? 0.6 : 0.5), b === 0 ? 1.4 : 1.5, b === 4 ? 1.2 : 0.9);
      if (b === 4) for (let i = 0; i < 12; i++) clap(t0 + 1.0 + i * (1 / 12), 0.15 + 0.5 * (i / 12));
      if (end && b === 17) {
        impact(t0, 1);
        stab(t0, voicing, 1.4);
        [2, 4, 3, 1].forEach((k, i) => pluck(t0 + 0.5 + i * 0.5, arp[k] + 12, 0.55 - i * 0.1, i % 2 ? 0.3 : -0.3));
      }
    }
    // the hits that open sections
    impact(10, 1);
    impact(20, 0.6);
    impact(28, 0.6);
    // ---- sound effects from the film's event log
    for (const ev of events) {
      const t = ev.t;
      if (ev.ev === 'click') tick(t, 1);
      else if (ev.ev === 'dragStart') whoosh(t, 0.9, 0.9, -0.2);
      else if (ev.ev === 'shake') slosh(t, 1.45, 2.6 * 2, 1);
      else if (ev.ev === 'splash') splash(t, Math.min(1.2, 0.35 + (ev.speed || 800) / 2200));
      else if (ev.ev === 'throw' || ev.ev === 'flick') whoosh(t - 0.18, 0.45, 0.8, 0.2);
      else if (ev.ev === 'wave') {
        tick(t, 0.8);
        whoosh(t + 0.05, 1.3, 1.1, -0.3);
      } else if (ev.ev === 'bubbles') {
        tick(t, 0.8);
        for (let i = 0; i < 14; i++) drop(t + 0.2 + i * R(0.06, 0.14), 0.7, R(900, 1700));
      } else if (ev.ev === 'pour') pour(t, 1.6, 1);
      else if (ev.ev === 'grab' || ev.ev === 'panelDrag') tick(t, 0.6);
    }

    const buf = await ctx.startRendering();
    // 16-bit WAV
    const L = buf.getChannelData(0);
    const Rr = buf.getChannelData(1);
    const n = L.length;
    const ab = new ArrayBuffer(44 + n * 4);
    const dv = new DataView(ab);
    const str = (o, s) => [...s].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
    str(0, 'RIFF');
    dv.setUint32(4, 36 + n * 4, true);
    str(8, 'WAVE');
    str(12, 'fmt ');
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true);
    dv.setUint16(22, 2, true);
    dv.setUint32(24, SR, true);
    dv.setUint32(28, SR * 4, true);
    dv.setUint16(32, 4, true);
    dv.setUint16(34, 16, true);
    str(36, 'data');
    dv.setUint32(40, n * 4, true);
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(Rr[i]));
    const k = peak > 0.98 ? 0.98 / peak : 1;
    for (let i = 0; i < n; i++) {
      dv.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i] * k)) * 32767, true);
      dv.setInt16(46 + i * 4, Math.max(-1, Math.min(1, Rr[i] * k)) * 32767, true);
    }
    let bin = '';
    const bytes = new Uint8Array(ab);
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { wav: btoa(bin), peak };
  };
})();
