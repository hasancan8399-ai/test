import { runtime } from './state.js';
import { haptics } from './adapters/notification-adapter.js';

/**
 * MORVIA 2027 — Hans Zimmer–Caliber Procedural Acoustic Engine.
 * Zero external MP3 dependencies. Pure Web Audio API synthesis:
 *  - Master DynamicsCompressor + procedurally generated stereo cathedral ConvolverNode
 *  - 3 acoustic modes: 'cinematic' (full swells + reverb), 'tactile' (dry micro-ticks), 'silent'
 *  - Ascending pentatonic micro-step ladder, D-Lydian Constellation melody notes,
 *    continuous Ignition Charge sub-bass swell, and smooth 0.7s crossfading soundscapes.
 */

const PENTATONIC = [293.66, 369.99, 440.0, 554.37, 659.25, 739.99]; // D4 F#4 A4 C#5 E5 F#5
const LYDIAN = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99]; // D4..F#5
const TAB_HARMONICS = [146.83, 164.81, 185.0, 220.0, 246.94];

function getMode() {
  const m = runtime.state?.preferences?.soundMode;
  if (m === 'silent' || m === 'tactile' || m === 'cinematic') return m;
  return runtime.state?.preferences?.soundEnabled === false ? 'silent' : 'cinematic';
}

export const audio = {
  ctx: null,
  master: null,
  reverb: null,
  reverbSend: null,
  activeNode: null,
  activeGain: null,
  currentScape: 'off',
  lastDetentAt: 0,
  chargeNodes: null,

  ensure() {
    try {
      if (typeof window === 'undefined') return null;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        const ctx = new AC();
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -18;
        comp.knee.value = 18;
        comp.ratio.value = 3;
        comp.attack.value = 0.008;
        comp.release.value = 0.22;

        const master = ctx.createGain();
        master.gain.value = 0.85;
        master.connect(comp);
        comp.connect(ctx.destination);

        // Procedural stereo cathedral impulse response (1.6s decaying shaped noise)
        const reverb = ctx.createConvolver();
        const irLen = Math.floor(ctx.sampleRate * 1.6);
        const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const data = ir.getChannelData(ch);
          let lp = 0;
          for (let i = 0; i < irLen; i++) {
            const env = Math.pow(1 - i / irLen, 2.8);
            const raw = (Math.random() * 2 - 1) * env;
            lp = lp * 0.72 + raw * 0.28;
            data[i] = lp * 0.65;
          }
        }
        reverb.buffer = ir;

        const reverbSend = ctx.createGain();
        reverbSend.gain.value = 0.42;
        reverbSend.connect(reverb);
        reverb.connect(master);

        this.ctx = ctx;
        this.master = master;
        this.reverb = reverb;
        this.reverbSend = reverbSend;
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  },

  _tone({ freq, endFreq = null, start = 0, dur = 0.2, vol = 0.04, type = 'sine', attack = 0.015, wet = 0, lpFreq = 4000 }) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    try {
      const t0 = ctx.currentTime + start;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
      }

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(lpFreq, t0);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);

      if (wet > 0 && this.reverbSend) {
        const send = ctx.createGain();
        send.gain.value = wet;
        gain.connect(send);
        send.connect(this.reverbSend);
      }

      osc.start(t0);
      osc.stop(t0 + dur + 0.04);
    } catch {}
  },

  /** Warm felt-titanium micro-tap (zero harsh 8-bit beep). */
  tap() {
    haptics.impact('light');
    if (getMode() === 'silent') return;
    if (!this.ensure()) return;
    this._tone({ freq: 380, endFreq: 150, dur: 0.032, vol: 0.024, attack: 0.003, lpFreq: 980 });
  },

  toggle(on = true) {
    haptics.impact('light');
    if (getMode() === 'silent') return;
    if (!this.ensure()) return;
    this._tone({ freq: on ? 293.66 : 440, dur: 0.09, vol: 0.024, attack: 0.008, wet: 0.1 });
    this._tone({ freq: on ? 440 : 293.66, start: 0.045, dur: 0.13, vol: 0.026, attack: 0.01, wet: 0.12 });
  },

  /** Crystalline glass detent throttled for slider scrubbing. */
  detent(norm = 0.5) {
    if (getMode() === 'silent') return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.lastDetentAt < 38) return;
    this.lastDetentAt = now;
    if (!this.ensure()) return;
    const clamped = Math.max(0, Math.min(1, Number(norm) || 0.5));
    const freq = 480 + clamped * 520;
    this._tone({ freq, endFreq: freq * 0.92, dur: 0.022, vol: 0.016, attack: 0.002, lpFreq: 2400 });
  },

  /** Ascending pentatonic harmonic pitch progression for micro-step checks. */
  microStep(stepIndex = 0) {
    haptics.impact('light');
    const mode = getMode();
    if (mode === 'silent') return;
    if (!this.ensure()) return;
    const freq = PENTATONIC[Math.abs(Math.round(stepIndex)) % PENTATONIC.length];
    const wet = mode === 'cinematic' ? 0.38 : 0.06;
    this._tone({ freq, dur: 0.32, vol: 0.036, type: 'triangle', attack: 0.008, wet, lpFreq: 2200 });
    this._tone({ freq: freq * 2, dur: 0.24, vol: 0.016, type: 'sine', attack: 0.01, wet: wet * 1.1 });
  },

  /** Celestial D-Lydian bell note for Constellation of Proof star replay. */
  playStarNote(idx = 0, pillar = 'work') {
    haptics.impact('light');
    const mode = getMode();
    if (mode === 'silent') return;
    if (!this.ensure()) return;
    const base = LYDIAN[Math.abs(Math.round(idx)) % LYDIAN.length];
    const mult = pillar === 'growth' ? 1.5 : pillar === 'vitality' ? 1.25 : 1;
    const freq = base * (mult > 1.3 ? 1 : 1);
    const wet = mode === 'cinematic' ? 0.65 : 0.1;
    this._tone({ freq, dur: 0.72, vol: 0.038, type: 'sine', attack: 0.016, wet, lpFreq: 2800 });
    this._tone({ freq: freq * 2, dur: 0.48, vol: 0.016, type: 'triangle', attack: 0.02, wet, lpFreq: 2400 });
    if (mode === 'cinematic' && pillar === 'vitality') {
      this._tone({ freq: freq * 0.5, dur: 0.85, vol: 0.02, type: 'sine', attack: 0.04, wet: 0.5 });
    }
  },

  /** Whisper-quiet harmonic touch when switching views (cinematic mode only). */
  tabSwitch(idx = 0) {
    if (getMode() !== 'cinematic') return;
    if (!this.ensure()) return;
    const freq = TAB_HARMONICS[Math.abs(Math.round(idx)) % TAB_HARMONICS.length];
    this._tone({ freq, dur: 0.14, vol: 0.014, attack: 0.014, wet: 0.28, lpFreq: 1100 });
  },

  sheetOpen() {
    if (getMode() !== 'cinematic') return;
    if (!this.ensure()) return;
    this._tone({ freq: 146.83, endFreq: 220, dur: 0.12, vol: 0.018, attack: 0.018, wet: 0.24, lpFreq: 700 });
  },

  sheetClose() {
    if (getMode() !== 'cinematic') return;
    if (!this.ensure()) return;
    this._tone({ freq: 196, endFreq: 110, dur: 0.1, vol: 0.016, attack: 0.012, wet: 0.18, lpFreq: 540 });
  },

  /** Continuous Hans Zimmer sub-bass charge swell while holding the Ignition Core. */
  startIgnitionCharge() {
    if (getMode() === 'silent') return;
    if (!this.ensure()) return;
    this.releaseIgnitionCharge(false);
    try {
      const ctx = this.ctx;
      const now = ctx.currentTime;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(73.42, now); // D2 sub
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(110.0, now); // A2 fifth

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(140, now);
      filter.Q.value = 1.6;

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.042, now + 0.14);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      if (this.reverbSend) {
        const s = ctx.createGain();
        s.gain.value = 0.35;
        gain.connect(s);
        s.connect(this.reverbSend);
      }
      osc1.start(now);
      osc2.start(now);
      this.chargeNodes = { osc1, osc2, filter, gain };
    } catch {}
  },

  updateIgnitionCharge(progress = 0) {
    if (!this.chargeNodes || !this.ctx) return;
    try {
      const p = Math.max(0, Math.min(1, progress));
      const now = this.ctx.currentTime;
      this.chargeNodes.osc1.frequency.setTargetAtTime(73.42 * (1 + p * 0.5), now, 0.04);
      this.chargeNodes.osc2.frequency.setTargetAtTime(110.0 * (1 + p * 1.0), now, 0.04);
      this.chargeNodes.filter.frequency.setTargetAtTime(140 + p * 1360, now, 0.05);
      this.chargeNodes.gain.gain.setTargetAtTime(0.032 + p * 0.046, now, 0.05);
    } catch {}
  },

  releaseIgnitionCharge(fired = false) {
    if (!this.chargeNodes || !this.ctx) return;
    const { osc1, osc2, gain } = this.chargeNodes;
    this.chargeNodes = null;
    try {
      const now = this.ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      osc1.stop(now + 0.11);
      osc2.stop(now + 0.11);
    } catch {}
    if (fired) {
      this.milestone('ignite');
    }
  },

  /** Cinema-grade Zimmer milestone swells & tactile chords. */
  milestone(kind = 'tap') {
    if (kind === 'complete' || kind === 'seal' || kind === 'pullForward') {
      haptics.notification('success');
    } else if (kind === 'ignite' || kind === 'nudge' || kind === 'breakCycle') {
      haptics.impact('medium');
    } else {
      this.tap();
      return;
    }

    const mode = getMode();
    if (mode === 'silent') return;
    if (!this.ensure()) return;

    if (mode === 'tactile') {
      this._tone({ freq: kind === 'complete' ? 587.33 : 440, dur: 0.14, vol: 0.03, type: 'triangle', attack: 0.008, wet: 0.08 });
      return;
    }

    if (kind === 'ignite') {
      // Rising Zimmer fifth: D2 sub + warm D3/A3/F#4 swell + shimmer
      this._tone({ freq: 73.42, dur: 0.95, vol: 0.075, type: 'sine', attack: 0.04, wet: 0.3 });
      this._tone({ freq: 146.83, dur: 0.85, vol: 0.042, type: 'sawtooth', attack: 0.06, wet: 0.5, lpFreq: 860 });
      this._tone({ freq: 220.0, start: 0.05, dur: 0.82, vol: 0.038, type: 'triangle', attack: 0.07, wet: 0.55, lpFreq: 1200 });
      this._tone({ freq: 369.99, start: 0.11, dur: 0.9, vol: 0.028, type: 'sine', attack: 0.08, wet: 0.7 });
    } else if (kind === 'complete' || kind === 'pullForward') {
      // Full Zimmer Horizon Bloom: sub + analog chord + crystalline overtone
      this._tone({ freq: 73.42, dur: 1.35, vol: 0.082, type: 'sine', attack: 0.05, wet: 0.32 });
      this._tone({ freq: 146.83, dur: 1.2, vol: 0.04, type: 'sawtooth', attack: 0.08, wet: 0.6, lpFreq: 1100 });
      this._tone({ freq: 220.0, start: 0.04, dur: 1.15, vol: 0.034, type: 'triangle', attack: 0.09, wet: 0.62, lpFreq: 1350 });
      this._tone({ freq: 329.63, start: 0.10, dur: 1.1, vol: 0.026, type: 'sine', attack: 0.1, wet: 0.72 });
      this._tone({ freq: 369.99, start: 0.14, dur: 1.18, vol: 0.03, type: 'sine', attack: 0.11, wet: 0.76 });
      this._tone({ freq: 880.0, start: 0.22, dur: 0.95, vol: 0.015, type: 'sine', attack: 0.04, wet: 0.85 });
    } else if (kind === 'seal') {
      // Calm nocturnal evening cadence: G3/D4/F#4 -> D3/A3/D4
      this._tone({ freq: 196.0, dur: 0.7, vol: 0.036, type: 'sine', attack: 0.06, wet: 0.6 });
      this._tone({ freq: 293.66, start: 0.08, dur: 0.82, vol: 0.032, type: 'triangle', attack: 0.08, wet: 0.65, lpFreq: 1100 });
      this._tone({ freq: 369.99, start: 0.16, dur: 0.92, vol: 0.024, type: 'sine', attack: 0.1, wet: 0.72 });
      this._tone({ freq: 146.83, start: 0.36, dur: 1.25, vol: 0.048, type: 'sine', attack: 0.14, wet: 0.5 });
    } else if (kind === 'nudge' || kind === 'breakCycle') {
      this._tone({ freq: 220.0, dur: 0.26, vol: 0.03, type: 'sine', attack: 0.015, wet: 0.48 });
      this._tone({ freq: 329.63, start: 0.06, dur: 0.34, vol: 0.028, type: 'triangle', attack: 0.015, wet: 0.52, lpFreq: 1800 });
      this._tone({ freq: 440.0, start: 0.12, dur: 0.44, vol: 0.024, type: 'sine', attack: 0.02, wet: 0.62 });
    }
  },

  /** Backwards-compatible alias so every existing call upgrades immediately. */
  chime(kind = 'tap') {
    this.milestone(kind);
  },

  /** Smooth 0.7s crossfading ambient soundscapes (no abrupt pops or clicks). */
  setSoundscape(mode) {
    this.stopSoundscape();
    this.currentScape = mode;
    if (mode === 'off' || getMode() === 'silent') return;

    const ctx = this.ensure();
    if (!ctx || !this.master) return;

    try {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(mode === 'drone' ? 0.036 : 0.056, ctx.currentTime + 0.75);
      gain.connect(this.master);

      if (mode === 'drone') {
        const o1 = ctx.createOscillator();
        o1.type = 'sine';
        o1.frequency.value = 73.42; // D2
        const o2 = ctx.createOscillator();
        o2.type = 'triangle';
        o2.frequency.value = 110.0; // A2
        const o3 = ctx.createOscillator();
        o3.type = 'sine';
        o3.frequency.value = 164.81; // E3
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 260;

        // Gentle breathing LFO
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.value = 0.09;
        lfoGain.gain.value = 95;
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);

        o1.connect(filter);
        o2.connect(filter);
        o3.connect(filter);
        filter.connect(gain);
        o1.start(); o2.start(); o3.start(); lfo.start();
        this.activeNode = { stop: () => { try { o1.stop(); o2.stop(); o3.stop(); lfo.stop(); } catch {} } };
      } else {
        const len = ctx.sampleRate * 2;
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          last = (last + (mode === 'rain' ? 0.06 : 0.02) * w) / (mode === 'rain' ? 1.06 : 1.02);
          data[i] = last * (mode === 'rain' ? 1.8 : 2.6);
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = mode === 'rain' ? 'bandpass' : 'lowpass';
        filter.frequency.value = mode === 'rain' ? 880 : 250;
        src.connect(filter);
        filter.connect(gain);
        src.start();
        this.activeNode = src;
      }
      this.activeGain = gain;
    } catch {}
  },

  stopSoundscape() {
    if (this.activeNode) {
      const node = this.activeNode;
      const g = this.activeGain;
      this.activeNode = null;
      this.activeGain = null;
      try {
        if (g && this.ctx) {
          const now = this.ctx.currentTime;
          g.gain.cancelScheduledValues(now);
          g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now);
          g.gain.linearRampToValueAtTime(0.0001, now + 0.18);
          setTimeout(() => { try { node.stop(); } catch {} }, 220);
        } else {
          node.stop();
        }
      } catch {}
    }
  }
};
