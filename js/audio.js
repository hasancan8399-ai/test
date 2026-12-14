import { store } from './state.js?v=16';

/** Web Audio API ses efektleri ve dinamik ortam sesi motoru. */
export const SoundEngine = {
  ctx: null,
  ambientNodes: null,
  ambientOn: false,

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  },

  play(type) {
    if (!store.state.soundEnabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;

    const tone = (freq, start, dur, wave = 'sine', vol = 0.08, endFreq = null) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = wave;
      o.frequency.setValueAtTime(freq, start);
      if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, start + dur);
      g.gain.setValueAtTime(vol, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + dur);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(start);
      o.stop(start + dur + 0.01);
    };

    if (type === 'tap') {
      tone(620, now, 0.05, 'sine', 0.05, 340);
    } else if (type === 'complete') {
      tone(523.25, now, 0.14, 'triangle', 0.09);
      tone(659.25, now + 0.08, 0.16, 'triangle', 0.09);
      tone(783.99, now + 0.16, 0.24, 'triangle', 0.1);
    } else if (type === 'seedDrop') {
      tone(784, now, 0.14, 'sine', 0.08, 420);
      tone(523.25, now + 0.48, 0.18, 'triangle', 0.08, 880);
    } else if (type === 'harvest') {
      tone(587, now, 0.22, 'sine', 0.1, 1174);
      tone(880, now + 0.09, 0.26, 'triangle', 0.09, 1320);
    } else if (type === 'purchase') {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, now + i * 0.07, 0.32, 'triangle', 0.1));
    } else if (type === 'hit') {
      tone(170, now, 0.14, 'sawtooth', 0.12, 55);
    } else if (type === 'shatter') {
      [1400, 980, 720].forEach((f, i) => tone(f, now + i * 0.04, 0.1, 'square', 0.05, 220));
    } else if (type === 'alarm') {
      [0, 0.22, 0.44].forEach((off, i) => tone(740 + i * 110, now + off, 0.2, 'sine', 0.13));
    }
  },

  toggleAmbient() {
    const ctx = this.ensure();
    if (!ctx) return false;
    if (this.ambientOn) {
      try { this.ambientNodes?.noise.stop(); } catch (e) {}
      this.ambientNodes = null;
      this.ambientOn = false;
      return false;
    }

    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const out = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      out[i] = (last + 0.02 * w) / 1.02;
      last = out[i];
      out[i] *= 2.3;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = store.state.climateOverride === 'storm' ? 680 : 390;

    const gain = ctx.createGain();
    gain.gain.value = 0.055;

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();

    this.ambientNodes = { noise, filter, gain };
    this.ambientOn = true;
    return true;
  }
};
