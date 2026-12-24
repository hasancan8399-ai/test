import { runtime } from './state.js';

/** Subtle Web Audio feedback & Focus Sanctuary soundscapes. */
export const audio = {
  ctx: null,
  activeNode: null,
  activeGain: null,
  currentScape: 'off',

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

  chime(kind = 'tap') {
    if (!runtime.state.preferences.soundEnabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;

    const note = (freq, start, dur, vol = 0.055, type = 'sine') => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(vol, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    };

    if (kind === 'ignite') {
      note(392, now, 0.22, 0.05);
      note(523.25, now + 0.08, 0.28, 0.055);
    } else if (kind === 'complete') {
      note(523.25, now, 0.2, 0.055, 'triangle');
      note(659.25, now + 0.08, 0.24, 0.055, 'triangle');
      note(783.99, now + 0.16, 0.34, 0.06, 'triangle');
    } else {
      note(600, now, 0.06, 0.03);
    }
  },

  setSoundscape(mode) {
    this.stopSoundscape();
    this.currentScape = mode;
    if (mode === 'off' || !runtime.state.preferences.soundEnabled) return;

    const ctx = this.ensure();
    if (!ctx) return;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(mode === 'drone' ? 0.035 : 0.06, ctx.currentTime + 0.8);
    gain.connect(ctx.destination);

    if (mode === 'drone') {
      const o1 = ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.value = 110;
      const o2 = ctx.createOscillator();
      o2.type = 'triangle';
      o2.frequency.value = 164.8;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 280;
      o1.connect(filter);
      o2.connect(filter);
      filter.connect(gain);
      o1.start();
      o2.start();
      this.activeNode = { stop: () => { try { o1.stop(); o2.stop(); } catch {} } };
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
      filter.frequency.value = mode === 'rain' ? 920 : 280;
      src.connect(filter);
      filter.connect(gain);
      src.start();
      this.activeNode = src;
    }
    this.activeGain = gain;
  },

  stopSoundscape() {
    if (this.activeNode) {
      try { this.activeNode.stop(); } catch {}
      this.activeNode = null;
      this.activeGain = null;
    }
  }
};
