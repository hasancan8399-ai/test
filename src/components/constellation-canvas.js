import { buildConstellationNodes, runtime } from '../core/state.js';
import { audio } from '../core/audio.js';
import { getLang } from '../i18n/index.js';

let rafId = null;
let activeCanvas = null;
let activeNodes = [];
let scanProgress = -1;
let melodyPlaying = false;
let playedSet = new Set();
const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const BG_STARS = Array.from({ length: 48 }, (_, i) => ({
  x: ((i * 67 + 13) % 100) / 100,
  y: ((i * 43 + 7) % 100) / 100,
  r: 0.45 + ((i * 17) % 10) / 10,
  p: i * 1.13
}));

const PILLAR_HEX = {
  work: '#7C8CFF',
  vitality: '#4ED9AC',
  growth: '#F5B86E',
  life: '#C08CFF'
};

function getPalette(theme) {
  if (theme === 'light') {
    return {
      top: '#EEF2FF',
      bot: '#DFE8FF',
      nebula: 'rgba(74, 91, 240, 0.14)',
      line: 'rgba(58, 72, 168, 0.28)',
      bgStar: 'rgba(58, 72, 168, 0.24)',
      scan: 'rgba(15, 138, 102, 0.65)',
      ghost: 'rgba(15, 23, 42, 0.28)',
      label: '#0F172A'
    };
  }
  if (theme === 'oled') {
    return {
      top: '#000000',
      bot: '#070B18',
      nebula: 'rgba(124, 140, 255, 0.18)',
      line: 'rgba(180, 198, 255, 0.26)',
      bgStar: 'rgba(255, 255, 255, 0.42)',
      scan: 'rgba(78, 217, 172, 0.8)',
      ghost: 'rgba(255, 255, 255, 0.28)',
      label: '#F5F7FF'
    };
  }
  return {
    top: '#080D1F',
    bot: '#131C3E',
    nebula: 'rgba(124, 140, 255, 0.20)',
    line: 'rgba(190, 206, 255, 0.30)',
    bgStar: 'rgba(255, 255, 255, 0.45)',
    scan: 'rgba(78, 217, 172, 0.82)',
    ghost: 'rgba(255, 255, 255, 0.30)',
    label: '#F5F7FF'
  };
}

function drawFrame(canvas, nowMs) {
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
  const t = nowMs / 1000;
  const theme = runtime.state.preferences.theme || 'dark';
  const pal = getPalette(theme);

  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, pal.top);
  bg.addColorStop(1, pal.bot);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle breathing nebula glow
  const neb = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, w * 0.55);
  neb.addColorStop(0, pal.nebula);
  neb.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = neb;
  ctx.fillRect(0, 0, w, h);

  // Deep field background dust stars
  for (const s of BG_STARS) {
    const a = 0.45 + 0.55 * Math.sin(t * 1.1 + s.p);
    ctx.fillStyle = pal.bgStar;
    ctx.globalAlpha = a * 0.65;
    ctx.beginPath();
    ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Constellation filaments connecting stars
  if (activeNodes.length >= 2) {
    ctx.save();
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 1.4;
    ctx.setLineDash(activeNodes[0].isGhost ? [4, 6] : []);
    ctx.beginPath();
    activeNodes.forEach((n, i) => {
      const nx = n.x * w;
      const ny = n.y * h;
      if (i === 0) ctx.moveTo(nx, ny);
      else {
        const prev = activeNodes[i - 1];
        const cx = (prev.x * w + nx) / 2;
        const cy = (prev.y * h + ny) / 2 + (i % 2 ? -8 : 8);
        ctx.quadraticCurveTo(cx, cy, nx, ny);
      }
    });
    ctx.stroke();
    ctx.restore();
  }

  // Luminous melody scanner beam during "Play my week"
  if (melodyPlaying && scanProgress >= 0 && scanProgress <= 1.05) {
    const sx = scanProgress * w;
    const beam = ctx.createLinearGradient(sx - 28, 0, sx + 12, 0);
    beam.addColorStop(0, 'rgba(0,0,0,0)');
    beam.addColorStop(0.75, pal.scan);
    beam.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = beam;
    ctx.fillRect(sx - 28, 0, 40, h);
  }

  // Star nodes
  const selIdx = runtime.selectedStarIndex || 0;
  activeNodes.forEach((n) => {
    const x = n.x * w;
    const y = n.y * h;
    const color = n.isGhost ? pal.ghost : (PILLAR_HEX[n.pillar] || PILLAR_HEX.work);
    const isSel = n.index === selIdx;
    const isLit = melodyPlaying && Math.abs(scanProgress - n.x) < 0.08;
    const breathe = reducedMotion ? 1 : (0.88 + 0.12 * Math.sin(t * 2.1 + n.index * 0.9));

    if (!n.isGhost) {
      const haloR = (isSel || isLit ? 26 : 15) * breathe;
      const halo = ctx.createRadialGradient(x, y, 1, x, y, haloR);
      halo.addColorStop(0, color);
      halo.addColorStop(0.45, color + '55');
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, haloR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Core star dot
    ctx.fillStyle = n.isGhost ? pal.ghost : '#FFFFFF';
    ctx.beginPath();
    ctx.arc(x, y, isSel ? 5.2 : isLit ? 6.0 : n.isGhost ? 3.2 : 3.6, 0, Math.PI * 2);
    ctx.fill();

    // Crisp selection ring
    if (isSel) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(x, y, 11.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  });

  ctx.restore();
}

export function stopConstellationCanvas() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  melodyPlaying = false;
  scanProgress = -1;
  activeCanvas = null;
}

export function mountConstellationCanvas(canvas, { onSelectStar } = {}) {
  stopConstellationCanvas();
  if (!canvas) return [];
  activeCanvas = canvas;
  activeNodes = buildConstellationNodes(getLang());
  if (runtime.selectedStarIndex >= activeNodes.length) {
    runtime.selectedStarIndex = Math.max(0, activeNodes.length - 1);
  }

  canvas.onclick = (e) => {
    const rect = canvas.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    let best = null;
    let bestDist = 0.14;
    for (const n of activeNodes) {
      const d = Math.hypot(n.x - px, n.y - py);
      if (d < bestDist) {
        bestDist = d;
        best = n;
      }
    }
    if (best) {
      runtime.selectedStarIndex = best.index;
      audio.playStarNote(best.index, best.pillar);
      onSelectStar?.(best);
      drawFrame(canvas, performance.now());
    }
  };

  drawFrame(canvas, performance.now());
  if (!reducedMotion) {
    const tick = (now) => {
      if (!activeCanvas) return;
      if (!document.hidden) drawFrame(activeCanvas, now);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }
  return activeNodes;
}

export function playConstellationMelody(onNote, onDone) {
  if (!activeCanvas || !activeNodes.length || melodyPlaying) return;
  melodyPlaying = true;
  playedSet = new Set();
  const start = performance.now();
  const durMs = 2600;

  const step = (now) => {
    if (!melodyPlaying || !activeCanvas) {
      melodyPlaying = false;
      onDone?.();
      return;
    }
    scanProgress = (now - start) / durMs;
    for (const n of activeNodes) {
      if (!playedSet.has(n.index) && scanProgress >= n.x) {
        playedSet.add(n.index);
        runtime.selectedStarIndex = n.index;
        audio.playStarNote(n.index, n.pillar);
        onNote?.(n);
      }
    }
    if (scanProgress >= 1.05) {
      melodyPlaying = false;
      scanProgress = -1;
      onDone?.();
      return;
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
