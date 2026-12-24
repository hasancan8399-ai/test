import { audio } from './audio.js';

const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let opticsInitialized = false;

/**
 * iOS 27 Specular Liquid-Glass Optics:
 * Tracks pointer position across luminous cards using a single rAF-throttled listener.
 */
export function initLiquidGlassOptics() {
  if (opticsInitialized || typeof document === 'undefined' || reducedMotion) return;
  opticsInitialized = true;

  let pendingEvent = null;
  let rafScheduled = false;

  const update = () => {
    rafScheduled = false;
    if (!pendingEvent) return;
    const e = pendingEvent;
    pendingEvent = null;
    const card = e.target?.closest?.('.card, .spotlight-card, .ritual-tile');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const gx = (((e.clientX - rect.left) / rect.width) * 100).toFixed(1);
    const gy = (((e.clientY - rect.top) / rect.height) * 100).toFixed(1);
    card.style.setProperty('--glow-x', `${gx}%`);
    card.style.setProperty('--glow-y', `${gy}%`);
  };

  document.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    pendingEvent = e;
    if (!rafScheduled) {
      rafScheduled = true;
      requestAnimationFrame(update);
    }
  }, { passive: true });
}

/**
 * Spawns a restrained, GPU-composited harmonic light shockwave anchored to (x, y).
 * Zero cheesy confetti — pure optical depth.
 */
export function spawnKineticWave(clientX, clientY, tone = 'accent') {
  if (typeof document === 'undefined' || reducedMotion) return;
  const x = typeof clientX === 'number' && clientX > 0 ? clientX : window.innerWidth / 2;
  const y = typeof clientY === 'number' && clientY > 0 ? clientY : window.innerHeight / 2;
  const wave = document.createElement('div');
  wave.className = `kinetic-shockwave tone-${tone}`;
  wave.style.left = `${x}px`;
  wave.style.top = `${y}px`;
  document.body.appendChild(wave);
  wave.addEventListener('animationend', () => wave.remove(), { once: true });
  setTimeout(() => { if (wave.parentNode) wave.remove(); }, 1100);
}

/**
 * Kinetic Ignition Core ("Hold 1.2s to break inertia — or instant tap"):
 *  - Holding >=220ms ramps radial SVG ring + Zimmer sub-bass swell smoothly to 100% (1150ms)
 *  - Completing hold OR tapping quickly (<220ms) fires shockwave + harmonic chord + onFire()
 */
export function bindIgnitionCore(el, { onFire, onChargeState, holdMs = 1150 } = {}) {
  if (!el) return;
  const ring = el.querySelector('.ignition-ring-fg');
  const circ = ring ? 2 * Math.PI * 16 : 100.53;
  if (ring) {
    ring.style.strokeDasharray = circ.toFixed(2);
    ring.style.strokeDashoffset = circ.toFixed(2);
  }

  let downAt = 0;
  let rafId = null;
  let chargingAudio = false;
  let fired = false;
  let pointerId = null;
  let lastCoords = { x: 0, y: 0 };

  const resetVisual = () => {
    el.classList.remove('charging');
    el.style.setProperty('--charge', '0');
    if (ring) ring.style.strokeDashoffset = circ.toFixed(2);
    if (onChargeState) onChargeState(false, 0);
  };

  const cancel = () => {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    if (chargingAudio) {
      audio.releaseIgnitionCharge(false);
      chargingAudio = false;
    }
    downAt = 0;
    pointerId = null;
    resetVisual();
  };

  const fire = (mode) => {
    if (fired) return;
    fired = true;
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    const rect = el.getBoundingClientRect();
    const cx = lastCoords.x || (rect.left + rect.width / 2);
    const cy = lastCoords.y || (rect.top + rect.height / 2);

    if (chargingAudio) {
      audio.releaseIgnitionCharge(true);
      chargingAudio = false;
    } else {
      audio.milestone('ignite');
    }
    spawnKineticWave(cx, cy, 'warm');
    el.classList.add('ignited');
    resetVisual();
    setTimeout(() => {
      el.classList.remove('ignited');
      fired = false;
      onFire?.(mode);
    }, 90);
  };

  const tick = () => {
    if (!downAt || fired) return;
    const elapsed = performance.now() - downAt;
    if (elapsed >= 200 && !chargingAudio) {
      chargingAudio = true;
      audio.startIgnitionCharge();
    }
    const p = Math.min(1, elapsed / holdMs);
    el.classList.add('charging');
    el.style.setProperty('--charge', p.toFixed(3));
    if (ring) ring.style.strokeDashoffset = (circ * (1 - p)).toFixed(2);
    if (chargingAudio) audio.updateIgnitionCharge(p);
    if (onChargeState && elapsed >= 180) onChargeState(true, p);

    if (p >= 1) {
      downAt = 0;
      fire('hold');
      return;
    }
    rafId = requestAnimationFrame(tick);
  };

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    fired = false;
    downAt = performance.now();
    pointerId = e.pointerId;
    lastCoords = { x: e.clientX, y: e.clientY };
    try { el.setPointerCapture?.(e.pointerId); } catch {}
    rafId = requestAnimationFrame(tick);
  });

  el.addEventListener('pointerup', (e) => {
    if (!downAt || fired) return;
    const elapsed = performance.now() - downAt;
    lastCoords = { x: e.clientX, y: e.clientY };
    try { if (pointerId !== null) el.releasePointerCapture?.(pointerId); } catch {}
    downAt = 0;
    pointerId = null;
    if (elapsed < 260) {
      fire('tap');
    } else if (elapsed >= holdMs * 0.85) {
      fire('hold');
    } else {
      cancel();
    }
  });

  el.addEventListener('pointercancel', cancel);
  el.addEventListener('pointerleave', () => {
    if (downAt && !chargingAudio) cancel();
  });

  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fire('keyboard');
    }
  });
}
