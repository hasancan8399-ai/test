import { getHorizonChapter, getRollingMomentum, runtime } from '../core/state.js';

let rafId = null;
let activeCanvas = null;
let observer = null;
let visible = true;
const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const STARS = Array.from({ length: 42 }, (_, i) => ({
  x: ((i * 73) % 100) / 100,
  y: ((i * 41) % 58) / 100,
  r: 0.6 + ((i * 19) % 14) / 10,
  phase: i * 0.9
}));

function getPalette(theme, chapter) {
  if (theme === 'light') {
    return {
      skyTop: chapter >= 4 ? '#4F6EF7' : '#6A88F2',
      skyMid: chapter >= 3 ? '#B4C8FF' : '#C9D8FF',
      skyBot: chapter >= 2 ? '#FFEBD2' : '#EEF2FF',
      sunCore: '#FFF8E1',
      sunGlow: 'rgba(255, 200, 112, 0.55)',
      ridgeBack: '#8CA3D9',
      ridgeMid: '#6882C2',
      ridgeFore: '#425B9A',
      beacon: '#FFFFFF',
      pathGlow: 'rgba(255, 240, 196, 0.78)',
      starAlpha: 0.14
    };
  }
  if (theme === 'oled') {
    return {
      skyTop: '#000000',
      skyMid: '#0A1026',
      skyBot: '#19224A',
      sunCore: '#FFE8B6',
      sunGlow: 'rgba(124, 140, 255, 0.45)',
      ridgeBack: '#151E3E',
      ridgeMid: '#0E152E',
      ridgeFore: '#070B1A',
      beacon: '#EBF0FF',
      pathGlow: 'rgba(78, 217, 172, 0.68)',
      starAlpha: 0.72
    };
  }
  return {
    skyTop: '#0B1024',
    skyMid: chapter >= 3 ? '#1A2454' : '#151D42',
    skyBot: chapter >= 4 ? '#34417A' : '#263164',
    sunCore: '#FFE7B5',
    sunGlow: chapter >= 3 ? 'rgba(245, 184, 110, 0.52)' : 'rgba(124, 140, 255, 0.48)',
    ridgeBack: '#1F2A56',
    ridgeMid: '#151E40',
    ridgeFore: '#0C1228',
    beacon: '#F5F7FF',
    pathGlow: 'rgba(78, 217, 172, 0.72)',
    starAlpha: 0.62
  };
}

function drawRidge(ctx, w, h, baseY, amp, seed, color, drift) {
  ctx.beginPath();
  ctx.moveTo(0, h);
  const steps = 44;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = t * w;
    const n =
      Math.sin(t * 4.5 + seed + drift) * amp +
      Math.sin(t * 9.2 + seed * 1.7) * (amp * 0.42) +
      Math.cos(t * 2.3 + seed * 0.6) * (amp * 0.55);
    const valley = Math.pow(Math.abs(t - 0.5) * 2, 1.45) * (amp * 0.9);
    ctx.lineTo(x, baseY + n - valley);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function renderFrame(canvas, timeMs) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const tw = Math.round(rect.width * dpr);
  const th = Math.round(rect.height * dpr);
  if (canvas.width !== tw || canvas.height !== th) {
    canvas.width = tw;
    canvas.height = th;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.scale(dpr, dpr);

  const w = rect.width;
  const h = rect.height;
  const t = timeMs / 1000;
  const chapter = getHorizonChapter().num;
  const momentum = getRollingMomentum(7).pct / 100;
  const theme = runtime.state.preferences.theme || 'dark';
  const pal = getPalette(theme, chapter);

  // Sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, pal.skyTop);
  sky.addColorStop(0.62, pal.skyMid);
  sky.addColorStop(1, pal.skyBot);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Subtle stars
  for (const s of STARS) {
    const twinkle = 0.55 + 0.45 * Math.sin(t * 1.4 + s.phase);
    ctx.fillStyle = `rgba(255,255,255,${(pal.starAlpha * twinkle).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rising horizon orb (height lifts smoothly with Chapter & Momentum)
  const orbX = w * 0.5;
  const orbBaseY = h * (0.64 - (chapter - 1) * 0.055 - momentum * 0.08);
  const orbY = orbBaseY + (reducedMotion ? 0 : Math.sin(t * 0.7) * 3);
  const orbR = 16 + chapter * 3.2;
  const glowR = orbR * (4.2 + momentum * 1.4);

  const halo = ctx.createRadialGradient(orbX, orbY, orbR * 0.2, orbX, orbY, glowR);
  halo.addColorStop(0, pal.sunCore);
  halo.addColorStop(0.28, pal.sunGlow);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(orbX, orbY, glowR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = pal.sunCore;
  ctx.beginPath();
  ctx.arc(orbX, orbY, orbR, 0, Math.PI * 2);
  ctx.fill();

  // Layered valley ridges
  const drift = reducedMotion ? 0 : Math.sin(t * 0.16) * 0.08;
  drawRidge(ctx, w, h, h * 0.69, 14, 1.1, pal.ridgeBack, drift * 0.5);
  drawRidge(ctx, w, h, h * 0.77, 16, 2.7, pal.ridgeMid, -drift);
  drawRidge(ctx, w, h, h * 0.87, 11, 4.3, pal.ridgeFore, drift * 1.3);

  // Luminous Winding Path leading toward the Horizon beacon
  ctx.save();
  const pathGrad = ctx.createLinearGradient(orbX, h * 0.68, orbX, h);
  pathGrad.addColorStop(0, pal.pathGlow);
  pathGrad.addColorStop(1, 'rgba(124, 140, 255, 0.14)');
  ctx.strokeStyle = pathGrad;
  ctx.lineWidth = 2.2 + chapter * 0.55;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(orbX, h * 0.70);
  ctx.bezierCurveTo(orbX - w * 0.07, h * 0.80, orbX + w * 0.10, h * 0.88, orbX - w * 0.04, h);
  ctx.stroke();

  // Milestone beacons along the path based on chapter
  for (let i = 0; i < chapter; i++) {
    const f = 0.2 + i * 0.16;
    const bx = orbX + Math.sin(f * Math.PI * 2) * (w * 0.032);
    const by = h * (0.72 + f * 0.22);
    const pulse = reducedMotion ? 1 : 0.75 + 0.25 * Math.sin(t * 2 + i);
    ctx.fillStyle = pal.beacon;
    ctx.globalAlpha = 0.65 * pulse;
    ctx.beginPath();
    ctx.arc(bx, by, 2.2 + i * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Gentle floating spores / embers indicating alive momentum
  const moteCount = 6 + Math.round(momentum * 10);
  for (let i = 0; i < moteCount; i++) {
    const speed = 0.05 + (i % 4) * 0.02;
    const mx = ((i * 59 + t * 8 * (i % 2 ? 1 : -1)) % w + w) % w;
    const my = h - (((t * speed * 140) + i * 47) % (h * 0.65));
    const alpha = Math.sin((my / h) * Math.PI) * (0.28 + momentum * 0.35);
    ctx.fillStyle = `rgba(255, 244, 210, ${Math.max(0, alpha).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(mx, my, 1.1 + (i % 3) * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function stopHorizonCanvas() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (observer) {
    observer.disconnect();
    observer = null;
  }
  activeCanvas = null;
}

export function mountHorizonCanvas(canvas) {
  stopHorizonCanvas();
  if (!canvas) return;
  activeCanvas = canvas;
  visible = true;

  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver((entries) => {
      visible = entries.some(e => e.isIntersecting);
    }, { threshold: 0.05 });
    observer.observe(canvas);
  }

  renderFrame(canvas, performance.now());
  if (reducedMotion) return;

  const tick = (now) => {
    if (!activeCanvas) return;
    if (visible && !document.hidden) {
      renderFrame(activeCanvas, now);
    }
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
}

export function redrawHorizonOnce() {
  if (activeCanvas) renderFrame(activeCanvas, performance.now());
}
