import { getFutureTrajectory, getHorizonChapter, getRollingMomentum, runtime } from '../core/state.js';
import { t } from '../i18n/index.js';

let rafId = null;
let activeCanvas = null;
let observer = null;
let visible = true;
let pulseBoost = 0;
const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const STARS = Array.from({ length: 38 }, (_, i) => ({
  x: ((i * 73) % 100) / 100,
  y: ((i * 41) % 58) / 100,
  r: 0.6 + ((i * 19) % 14) / 10,
  phase: i * 0.9
}));

function getPalette(theme, chapter) {
  if (theme === 'light') {
    return {
      skyTop: chapter >= 4 ? '#3F60EA' : '#5E7DF0',
      skyMid: '#C2D3FF',
      skyBot: '#F7EFE4',
      sunCore: '#FFF8E1',
      sunGlow: 'rgba(255, 198, 108, 0.45)',
      ridgeBack: 'rgba(98, 126, 196, 0.16)',
      ridgeFore: 'rgba(66, 91, 154, 0.18)',
      morviaLine: '#0F8A66',
      morviaLine2: '#3B4FE8',
      morviaFill: 'rgba(15, 138, 102, 0.14)',
      driftLine: 'rgba(154, 88, 10, 0.62)',
      labelBg: 'rgba(255, 255, 255, 0.94)',
      labelInk: '#0F172A',
      axisInk: '#1E293B',
      gridLine: 'rgba(15, 23, 42, 0.11)',
      starAlpha: 0.10
    };
  }
  if (theme === 'oled') {
    return {
      skyTop: '#000000',
      skyMid: '#070C1E',
      skyBot: '#131A38',
      sunCore: '#FFE8B6',
      sunGlow: 'rgba(124, 140, 255, 0.35)',
      ridgeBack: 'rgba(24, 34, 68, 0.52)',
      ridgeFore: 'rgba(10, 14, 30, 0.72)',
      morviaLine: '#4ED9AC',
      morviaLine2: '#7C8CFF',
      morviaFill: 'rgba(78, 217, 172, 0.16)',
      driftLine: 'rgba(245, 184, 110, 0.52)',
      labelBg: 'rgba(8, 11, 20, 0.84)',
      labelInk: '#F5F7FF',
      axisInk: 'rgba(220, 228, 255, 0.58)',
      gridLine: 'rgba(255, 255, 255, 0.08)',
      starAlpha: 0.65
    };
  }
  return {
    skyTop: '#0A0F22',
    skyMid: '#151E46',
    skyBot: '#243060',
    sunCore: '#FFE7B5',
    sunGlow: 'rgba(124, 140, 255, 0.38)',
    ridgeBack: 'rgba(34, 46, 94, 0.45)',
    ridgeFore: 'rgba(14, 20, 44, 0.68)',
    morviaLine: '#4ED9AC',
    morviaLine2: '#7C8CFF',
    morviaFill: 'rgba(78, 217, 172, 0.16)',
    driftLine: 'rgba(245, 184, 110, 0.58)',
    labelBg: 'rgba(10, 14, 28, 0.82)',
    labelInk: '#F5F7FF',
    axisInk: 'rgba(220, 228, 255, 0.62)',
    gridLine: 'rgba(255, 255, 255, 0.09)',
    starAlpha: 0.55
  };
}

function drawPill(ctx, text, x, y, bg, ink, align = 'left') {
  ctx.save();
  ctx.font = '700 11px -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif';
  const padX = 8;
  const tw = ctx.measureText(text).width;
  const bw = tw + padX * 2;
  const bh = 21;
  const bx = align === 'right' ? x - bw : align === 'center' ? x - bw / 2 : x;
  const by = y - bh / 2;

  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 10.5);
  ctx.fill();

  ctx.fillStyle = ink;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, bx + padX, y + 0.5);
  ctx.restore();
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
  const tm = timeMs / 1000;
  const chapter = getHorizonChapter().num;
  const horizonDays = runtime.horizonDays || 90;
  const traj = getFutureTrajectory(horizonDays);
  const theme = runtime.state.preferences.theme || 'dark';
  const pal = getPalette(theme, chapter);

  // Decay celebration pulse smoothly
  if (pulseBoost > 0.005) pulseBoost *= 0.94;
  else pulseBoost = 0;

  // Sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, pal.skyTop);
  sky.addColorStop(0.65, pal.skyMid);
  sky.addColorStop(1, pal.skyBot);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Twinkling stars
  for (const s of STARS) {
    const twinkle = 0.5 + 0.5 * Math.sin(tm * 1.4 + s.phase);
    ctx.fillStyle = `rgba(255,255,255,${(pal.starAlpha * twinkle).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft distant ridges for atmospheric depth
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let i = 0; i <= 24; i++) {
    const f = i / 24;
    ctx.lineTo(f * w, h * 0.72 + Math.sin(f * 5.2 + 0.8) * 14 + Math.cos(f * 2.4) * 8);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fillStyle = pal.ridgeBack;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let i = 0; i <= 24; i++) {
    const f = i / 24;
    ctx.lineTo(f * w, h * 0.86 + Math.sin(f * 4.1 + 2.2) * 9);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fillStyle = pal.ridgeFore;
  ctx.fill();

  // Plot geometry (Future Fork)
  const padL = 22;
  const padR = 24;
  const padT = 34;
  const padB = 34;
  const plotW = Math.max(100, w - padL - padR);
  const plotH = Math.max(80, h - padT - padB);
  const baseY = padT + plotH * 0.90;

  // Vertical milestone guide lines matched exactly to the continuous slider value
  const ticks = [0, Math.round(horizonDays / 3), Math.round((horizonDays * 2) / 3), horizonDays];
  ctx.font = '600 10px -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ticks.forEach((d, idx) => {
    const x = padL + (idx / (ticks.length - 1)) * plotW;
    ctx.strokeStyle = pal.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, padT - 4);
    ctx.lineTo(x, baseY + 6);
    ctx.stroke();

    ctx.fillStyle = pal.axisInk;
    ctx.fillText(d === 0 ? t('nowLabel') : `+${d}${t('dayShortUnit')}`, x, baseY + 11);
  });

  // Parametric curves
  const scaleFactor = horizonDays / 90;
  const morviaY = (u) => baseY - Math.pow(u, 1.38) * plotH * (0.56 + traj.morviaPace * 0.30) * (0.62 + scaleFactor * 0.38);
  const driftY = (u) => baseY - Math.pow(u, 0.85) * plotH * (0.14 + traj.driftPace * 0.16) * (0.65 + scaleFactor * 0.35);

  // Shaded opportunity gap between The Morvia Path and The Old Loop
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    const x = padL + u * plotW;
    if (i === 0) ctx.moveTo(x, morviaY(u));
    else ctx.lineTo(x, morviaY(u));
  }
  for (let i = 40; i >= 0; i--) {
    const u = i / 40;
    ctx.lineTo(padL + u * plotW, driftY(u));
  }
  ctx.closePath();
  ctx.fillStyle = pal.morviaFill;
  ctx.fill();

  // Lower dashed curve — "The Old Loop"
  ctx.save();
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = pal.driftLine;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    const x = padL + u * plotW;
    const y = driftY(u);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();

  // Upper luminous curve — "The Morvia Path"
  const lineGrad = ctx.createLinearGradient(padL, baseY, padL + plotW, morviaY(1));
  lineGrad.addColorStop(0, pal.morviaLine2);
  lineGrad.addColorStop(1, pal.morviaLine);
  ctx.save();
  ctx.strokeStyle = lineGrad;
  ctx.lineWidth = 3.6 + pulseBoost * 2.2;
  ctx.lineCap = 'round';
  ctx.shadowColor = pal.morviaLine;
  ctx.shadowBlur = 12 + pulseBoost * 18;
  ctx.beginPath();
  for (let i = 0; i <= 44; i++) {
    const u = i / 44;
    const x = padL + u * plotW;
    const y = morviaY(u);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();

  // Milestone nodes on Morvia Path
  ticks.forEach((d, idx) => {
    if (idx === 0) return;
    const u = idx / (ticks.length - 1);
    const nx = padL + u * plotW;
    const ny = morviaY(u);
    ctx.fillStyle = pal.sunCore;
    ctx.beginPath();
    ctx.arc(nx, ny, idx === ticks.length - 1 ? 5.2 + pulseBoost * 3 : 3.2, 0, Math.PI * 2);
    ctx.fill();
  });

  // Animated traveler glow at end of Morvia Path
  const endX = padL + plotW;
  const endY = morviaY(1);
  const pulse = reducedMotion ? 1 : (0.85 + 0.15 * Math.sin(tm * 2.8));
  const halo = ctx.createRadialGradient(endX, endY, 2, endX, endY, 26 * pulse + pulseBoost * 20);
  halo.addColorStop(0, pal.sunCore);
  halo.addColorStop(0.35, pal.sunGlow);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(endX, endY, 26 * pulse + pulseBoost * 20, 0, Math.PI * 2);
  ctx.fill();

  // Trajectory callout pills
  drawPill(ctx, t('forkMorviaPath'), endX - 6, Math.max(20, endY - 22), pal.labelBg, pal.labelInk, 'right');
  drawPill(ctx, t('forkOldLoop'), endX - 6, Math.min(baseY - 12, driftY(1) + 18), pal.labelBg, pal.labelInk, 'right');

  // Floating ambient spores
  for (let i = 0; i < 8; i++) {
    const mx = padL + (((i * 71 + tm * 12) % plotW) + plotW) % plotW;
    const u = Math.max(0, Math.min(1, (mx - padL) / plotW));
    const my = morviaY(u) - 8 - Math.abs(Math.sin(tm * 1.1 + i)) * 24;
    ctx.fillStyle = `rgba(255, 245, 214, ${(0.22 + (i % 3) * 0.12).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(mx, my, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function triggerHorizonPulse() {
  pulseBoost = 1.0;
  if (activeCanvas) renderFrame(activeCanvas, performance.now());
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

/**
 * Generates a crisp 1080×1920 Shareable Future Card PNG data URL (offline, untainted).
 */
export function generateFutureCardPNG() {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const s = runtime.state;
  const ch = getHorizonChapter();
  const mom7 = getRollingMomentum(7);
  const traj = getFutureTrajectory(90);

  // Rich night-aurora gradient background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#070A16');
  bg.addColorStop(0.5, '#121A3D');
  bg.addColorStop(1, '#091224');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Soft radial light halos
  const g1 = ctx.createRadialGradient(W * 0.8, H * 0.18, 20, W * 0.8, H * 0.18, 560);
  g1.addColorStop(0, 'rgba(124, 140, 255, 0.34)');
  g1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  const g2 = ctx.createRadialGradient(W * 0.25, H * 0.72, 20, W * 0.25, H * 0.72, 540);
  g2.addColorStop(0, 'rgba(78, 217, 172, 0.24)');
  g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);

  // Brand emblem + header
  const logoGrad = ctx.createLinearGradient(96, 130, 186, 220);
  logoGrad.addColorStop(0, '#6C7EFF');
  logoGrad.addColorStop(1, '#4ED9AC');
  ctx.fillStyle = logoGrad;
  ctx.beginPath();
  ctx.roundRect(96, 130, 90, 90, 24);
  ctx.fill();

  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(120, 194);
  ctx.lineTo(134, 166);
  ctx.lineTo(148, 184);
  ctx.lineTo(166, 154);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 54px -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif';
  ctx.fillText(t('brandName'), 214, 186);
  ctx.fillStyle = '#A5B1FF';
  ctx.font = '600 28px -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif';
  ctx.fillText(`@${s.social?.handle || 'explorer'}`, 214, 222);

  // Kicker + Headline
  ctx.fillStyle = '#6FE6C0';
  ctx.font = '800 26px -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif';
  ctx.fillText(t('futureCardKicker'), 96, 360);

  ctx.fillStyle = '#F5F7FF';
  ctx.font = '800 72px -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif';
  ctx.fillText(t('horizonChapter', { num: ch.num, name: t(ch.key) }), 96, 448);

  const goalLine = (traj.primaryTitle || t('brandTag')).slice(0, 38);
  ctx.fillStyle = '#B4BDD6';
  ctx.font = '500 38px -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif';
  ctx.fillText(goalLine, 96, 514);

  // Large Future Fork visual panel
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(96, 600, W - 192, 560, 42);
  ctx.fill();
  ctx.stroke();

  const px = 156;
  const pyBase = 1040;
  const pw = W - 312;
  const ph = 340;
  const mY = (u) => pyBase - Math.pow(u, 1.38) * ph * (0.62 + traj.morviaPace * 0.34);
  const dY = (u) => pyBase - Math.pow(u, 0.85) * ph * 0.22;

  ctx.save();
  ctx.setLineDash([14, 14]);
  ctx.strokeStyle = 'rgba(245, 184, 110, 0.65)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    if (i === 0) ctx.moveTo(px + u * pw, dY(u));
    else ctx.lineTo(px + u * pw, dY(u));
  }
  ctx.stroke();
  ctx.restore();

  const mg = ctx.createLinearGradient(px, pyBase, px + pw, mY(1));
  mg.addColorStop(0, '#7C8CFF');
  mg.addColorStop(1, '#4ED9AC');
  ctx.strokeStyle = mg;
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    if (i === 0) ctx.moveTo(px + u * pw, mY(u));
    else ctx.lineTo(px + u * pw, mY(u));
  }
  ctx.stroke();

  ctx.fillStyle = '#FFF8E1';
  ctx.beginPath();
  ctx.arc(px + pw, mY(1), 16, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#6FE6C0';
  ctx.font = '700 30px -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif';
  ctx.fillText(t('forkMorviaPath'), px, 668);
  ctx.fillStyle = '#F8CE95';
  ctx.fillText(t('forkOldLoop'), px + 340, 668);

  // Big KPI cards
  const stats = [
    { label: t('momentum7'), value: `${mom7.pct}%` },
    { label: t('forkHorizonLabel'), value: `${traj.morviaHours}${t('hourUnit')}` }
  ];
  stats.forEach((st, idx) => {
    const sx = 96 + idx * 456;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.roundRect(sx, 1220, 432, 220, 32);
    ctx.fill();
    ctx.fillStyle = '#8490B0';
    ctx.font = '700 28px -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif';
    ctx.fillText(st.label, sx + 38, 1286);
    ctx.fillStyle = '#F5F7FF';
    ctx.font = '800 84px -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif';
    ctx.fillText(st.value, sx + 38, 1388);
  });

  // Pull-forward highlight pill
  ctx.fillStyle = 'rgba(78, 217, 172, 0.16)';
  ctx.strokeStyle = 'rgba(78, 217, 172, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(96, 1500, W - 192, 120, 60);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#6FE6C0';
  ctx.font = '800 38px -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(t('forkPulledTotal', { days: traj.daysPulledCloserTotal }), W / 2, 1574);

  // Footer
  ctx.fillStyle = '#8490B0';
  ctx.font = '600 30px -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif';
  ctx.fillText(t('futureCardFooter'), W / 2, 1790);

  return canvas.toDataURL('image/png');
}

let lastFutureBlobUrl = null;

/**
 * Non-blocking async Future Card generator: yields frame 1 so the modal opens instantly.
 */
export function generateFutureCardAsync() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      try {
        if (lastFutureBlobUrl) {
          URL.revokeObjectURL(lastFutureBlobUrl);
          lastFutureBlobUrl = null;
        }
        const dataUrl = generateFutureCardPNG();
        resolve({ url: dataUrl, isDataUrl: true });
      } catch {
        resolve({ url: '', isDataUrl: false });
      }
    });
  });
}
