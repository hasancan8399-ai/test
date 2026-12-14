import { store, saveState } from './state.js?v=16';
import { SoundEngine } from './audio.js?v=16';
import { computeMetrics } from './economy.js?v=16';
import { ICONS } from './icons.js?v=16';

const SKY_PALETTES = {
  dawn: ['#241e4e', '#84466d', '#eb8a61', '#ffd089'],
  sunrise: ['#1f3a70', '#c46468', '#f59f67', '#ffe29c'],
  day: ['#0b52ab', '#2e93e8', '#7ac7f5', '#bce6ff'],
  afternoon: ['#194a94', '#4697db', '#d5be9c', '#fbd18a'],
  sunset: ['#16184c', '#882a4a', '#e6643c', '#ffb668'],
  night: ['#030613', '#0a1233', '#152252', '#20316b'],
  cloudy: ['#242c3b', '#414c5f', '#667387', '#8693a6'],
  storm: ['#0b101b', '#172030', '#253143', '#364457'],
  frozen: ['#183144', '#3d6682', '#7ba7c2', '#c8e4f5']
};

const SKY_PALETTES_LIGHT = {
  dawn: ['#4a3c78', '#a5678e', '#f2a47e', '#ffe0a8'],
  sunrise: ['#3b63a8', '#d48286', '#f7b483', '#ffebb8'],
  day: ['#2574cc', '#57b0f5', '#9cd8fa', '#d8f1ff'],
  afternoon: ['#3871ba', '#6bb0e8', '#e5cfa9', '#fde0a6'],
  sunset: ['#363878', '#a84768', '#ee835d', '#ffc987'],
  night: ['#0b132b', '#16244f', '#22366e', '#324a8c'],
  cloudy: ['#5c687a', '#7c889c', '#9ea9ba', '#c0c9d6'],
  storm: ['#243042', '#37465c', '#4c5e75', '#65788f'],
  frozen: ['#3d6580', '#638fab', '#9cc2d9', '#dff1fa']
};

/** Tam ekran 60fps parçacık/konfeti motoru (#fxCanvas). */
export const FXEngine = {
  canvas: null,
  ctx: null,
  particles: [],
  rafId: null,

  init() {
    this.canvas = document.getElementById('fxCanvas');
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = window.innerWidth * dpr;
      this.canvas.height = window.innerHeight * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);
  },

  burst(cx = window.innerWidth / 2, cy = window.innerHeight / 2, count = 48, palette = ['#FFD60A', '#30D158', '#0A84FF', '#FF9F0A', '#BF5AF2', '#FF453A']) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!this.ctx) this.init();
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = 2.6 + Math.random() * 6.5;
      this.particles.push({
        x: cx, y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 2.6,
        size: 4 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.25,
        color: palette[i % palette.length],
        alpha: 1, life: 0, maxLife: 65 + Math.random() * 35
      });
    }
    if (!this.rafId) this.loop();
  },

  loop() {
    if (!this.ctx) return;
    this.ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life++;
      p.vy += 0.16;
      p.vx *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vRot;
      p.alpha = Math.max(0, 1 - p.life / p.maxLife);
      this.ctx.save();
      this.ctx.globalAlpha = p.alpha;
      this.ctx.translate(p.x, p.y);
      this.ctx.rotate(p.rot);
      this.ctx.fillStyle = p.color;
      this.ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
      this.ctx.restore();
      if (p.life >= p.maxLife) this.particles.splice(i, 1);
    }
    if (this.particles.length) {
      this.rafId = requestAnimationFrame(() => this.loop());
    } else {
      this.ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      this.rafId = null;
    }
  }
};

export function formatDurationHrs(hrsLeft) {
  const mins = Math.max(1, Math.round(hrsLeft * 60));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}s ${m}dk` : `${m}dk`;
}

/** Olgunlaşan Elma & Radyal İlerleme Halkası. */
export function renderApple(globalPct) {
  const ring = document.getElementById('appleRingProgress');
  const pctEl = document.getElementById('appleHeroPct');
  const stageEl = document.getElementById('appleStageLabel');
  const stop1 = document.getElementById('appleStop1');
  const stop2 = document.getElementById('appleStop2');
  const stop3 = document.getElementById('appleStop3');

  const pct = Math.max(0, Math.min(100, globalPct));
  const circ = 182.21; // 2 * PI * 29
  if (ring) ring.style.strokeDashoffset = String(circ * (1 - pct / 100));
  if (pctEl) pctEl.textContent = `%${pct}`;

  let c1 = '#a3e635'; let c2 = '#65a30d'; let c3 = '#3f6212';
  let ringColor = '#30D158';
  let label = 'Filizleniyor · Her %10’da tohum düşer';

  if (pct >= 100) {
    c1 = '#fffbeb'; c2 = '#ffd60a'; c3 = '#d97706';
    ringColor = '#FFD60A';
    label = 'Tam Olgun Altın Elma · Günün zirvesi!';
  } else if (pct >= 70) {
    c1 = '#ff8a80'; c2 = '#ff453a'; c3 = '#b91c1c';
    ringColor = '#FF9F0A';
    label = 'Kızarıyor · Zirveye çok yakınsın';
  } else if (pct >= 25) {
    c1 = '#fda4af'; c2 = '#f43f5e'; c3 = '#9f1239';
    ringColor = '#30D158';
    label = 'Olgunlaşıyor · Her %10’da yeni tohum';
  }

  if (stop1) stop1.setAttribute('stop-color', c1);
  if (stop2) stop2.setAttribute('stop-color', c2);
  if (stop3) stop3.setAttribute('stop-color', c3);
  if (ring) ring.style.stroke = ringColor;
  if (stageEl) stageEl.textContent = label;
}

/**
 * 60fps Canvas + Etkileşimli DOM Orman Motoru (Forest 2.0)
 */
export const ForestEngine = {
  canvas: null,
  ctx: null,
  w: 640,
  h: 242,
  dpr: 1,
  rafId: null,
  lastTime: 0,
  elapsed: 0,
  isInView: true,
  reducedMotion: false,
  timePhase: 'day',
  mood: 'good',
  windForce: 0.18,
  lightningAlpha: 0,
  nextLightningAt: 4,
  lightningBolt: null,
  stars: [],
  clouds: [],
  rain: [],
  snow: [],
  ambientParticles: [],
  birds: [],
  butterflies: [],
  smokePuffs: [],
  fxSparks: [],
  shootingStar: { active: false, x: 0, y: 0, vx: 0, vy: 0, nextAt: 6 },
  callbacks: { onStateChange: null, onToast: null, onDpFloat: null, onSwitchFocus: null },
  tooltipTimer: null,

  init(callbacks = {}) {
    this.callbacks = { ...this.callbacks, ...callbacks };
    this.canvas = document.getElementById('forestCanvas');
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');
    this.reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.seedEnvironment();
    this.resize();

    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => this.resize());
      ro.observe(this.canvas.parentElement);
    } else {
      window.addEventListener('resize', () => this.resize());
    }

    if (window.IntersectionObserver) {
      const io = new IntersectionObserver((entries) => {
        this.isInView = entries[0] ? entries[0].isIntersecting : true;
        if (this.isInView && !this.rafId) this.startLoop();
      }, { threshold: 0.05 });
      io.observe(this.canvas.parentElement);
    }

    this.startLoop();
  },

  startLoop() {
    if (this.rafId) return;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame((ts) => this.tick(ts));
  },

  resize() {
    if (!this.canvas) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = rect.width;
    this.h = rect.height;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.draw();
  },

  seedEnvironment() {
    this.stars = Array.from({ length: 46 }, () => ({
      rx: Math.random(), ry: 0.04 + Math.random() * 0.44,
      r: 0.7 + Math.random() * 1.4, phase: Math.random() * Math.PI * 2, spd: 1.4 + Math.random() * 2.2
    }));
    this.clouds = Array.from({ length: 5 }, (_, i) => ({
      rx: i * 0.24 + Math.random() * 0.08, ry: 0.1 + (i % 3) * 0.08,
      scale: 0.7 + (i % 3) * 0.28, spd: 0.008 + (i % 2) * 0.005
    }));
    this.rain = Array.from({ length: 78 }, () => ({
      rx: Math.random(), ry: Math.random(), len: 10 + Math.random() * 14, spd: 1.5 + Math.random() * 0.9
    }));
    this.snow = Array.from({ length: 56 }, () => ({
      rx: Math.random(), ry: Math.random(), r: 1.4 + Math.random() * 2.4,
      phase: Math.random() * Math.PI * 2, spd: 0.18 + Math.random() * 0.22
    }));
    this.ambientParticles = Array.from({ length: 18 }, () => ({
      rx: Math.random(), ry: 0.28 + Math.random() * 0.58,
      r: 1.1 + Math.random() * 1.8, phase: Math.random() * Math.PI * 2,
      vx: (Math.random() - 0.5) * 0.024, vy: (Math.random() - 0.5) * 0.016
    }));
    this.birds = Array.from({ length: 4 }, (_, i) => ({
      rx: i * 0.28, ry: 0.18 + (i % 2) * 0.1, spd: 0.04 + i * 0.008, wingPhase: i * 1.3
    }));
    this.butterflies = Array.from({ length: 3 }, (_, i) => ({
      rx: 0.2 + i * 0.28, ry: 0.68 + (i % 2) * 0.08, phase: i * 2.1,
      color: i === 0 ? '#FFD60A' : i === 1 ? '#FF6B9D' : '#5AC8FA'
    }));
  },

  computeEnvironment() {
    const s = store.state;
    const now = new Date();
    const timeFloat = now.getHours() + now.getMinutes() / 60;
    const startOfYear = new Date(now.getFullYear(), 0, 0);
    const dayOfYear = Math.floor((now - startOfYear) / 86400000);
    const sunrise = 6.5 - Math.cos(((dayOfYear + 10) / 365) * Math.PI * 2) * 1.2;
    const sunset = 18.2 - Math.cos(((dayOfYear + 10) / 365) * Math.PI * 2) * 1.8;

    let timePhase = 'day';
    if (timeFloat >= sunrise - 1.0 && timeFloat < sunrise) timePhase = 'dawn';
    else if (timeFloat >= sunrise && timeFloat < sunrise + 1.1) timePhase = 'sunrise';
    else if (timeFloat >= sunrise + 1.1 && timeFloat < sunset - 2.0) timePhase = 'day';
    else if (timeFloat >= sunset - 2.0 && timeFloat < sunset) timePhase = 'afternoon';
    else if (timeFloat >= sunset && timeFloat < sunset + 1.1) timePhase = 'sunset';
    else timePhase = 'night';

    const { globalPct } = computeMetrics();
    const hasFrozen = (s.forestEntities || []).some(e => !e.harvested && e.frozen);
    let mood = 'good';
    let message = 'Güneşli ve canlı bir gün ☀️';

    if (s.climateOverride && s.climateOverride !== 'auto') {
      const ov = s.climateOverride;
      if (ov === 'dawn') { timePhase = 'dawn'; message = '🌅 Şafak Vakti'; }
      else if (ov === 'day') { timePhase = 'day'; message = '☀️ Günlük Güneşlik Orman'; }
      else if (ov === 'cloudy') { mood = 'cloudy'; message = '☁️ Görevler bekliyor, hava kapandı'; }
      else if (ov === 'storm') { mood = 'storm'; message = '⛈️ Fırtına Koptu! Hemen 1 adım at'; }
      else if (ov === 'night') { timePhase = 'night'; message = '🌙 Yıldızlı Gece & Huzur'; }
      else if (ov === 'frozen') { mood = 'frozen'; message = '❄️ Buzul Çağı! Donmuş ağaçları temizle'; }
    } else {
      if (hasFrozen) {
        mood = 'frozen';
        message = '❄️ Seri bozuldu, orman buz tuttu! Donmuş ağaçları kes.';
      } else if (globalPct < 25 && timeFloat >= sunset) {
        mood = 'storm';
        message = '⛈️ Akşam oldu ve görevler bekliyor — fırtına çıktı!';
      } else if (globalPct === 0 && timeFloat >= sunrise + 2) {
        mood = 'cloudy';
        message = '☁️ Hava kapalı — ilk görevi yapınca güneş açacak';
      } else if (globalPct >= 80) {
        message = '✨ Muhteşem gün! Orman altın çağında';
      } else if (globalPct > 0) {
        message = `🌿 Orman büyüyor (%${globalPct} ilerleme)`;
      } else {
        message = '🌅 Yeni gün başladı, ilk tohumu bekliyoruz';
      }
    }

    this.timePhase = timePhase;
    this.mood = mood;

    const msgEl = document.getElementById('forest-msg');
    if (msgEl) msgEl.textContent = message;
  },

  updateEcosystem() {
    this.computeEnvironment();
    this.renderEntityHitboxes();
    this.renderCritterHitboxes();
    if (this.ctx && this.w > 0 && this.h > 0) this.draw();
  },

  spawnBurst(x, y, color = '#FFD60A', count = 18) {
    if (this.reducedMotion) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * 90;
      this.fxSparks.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 45,
        r: 2 + Math.random() * 3, color, life: 0, maxLife: 0.65 + Math.random() * 0.35
      });
    }
  },

  /** Elmadan toprağa düşen tohum animasyonu. */
  playSeedDropSequence(seedEntity, { forceFocusSwitch = false } = {}) {
    if (!seedEntity) return;
    if (forceFocusSwitch && store.currentTab !== 'focus' && this.callbacks.onSwitchFocus) {
      this.callbacks.onSwitchFocus();
    }
    if (store.currentTab !== 'focus') return;

    setTimeout(() => {
      const stage = document.getElementById('appleForestStage');
      if (stage) stage.scrollIntoView({ behavior: 'smooth', block: 'center' });

      setTimeout(() => {
        const appleBox = document.getElementById('appleHeroBox');
        const forest = document.getElementById('disciplineForest');
        if (!appleBox || !forest) return;
        const aRect = appleBox.getBoundingClientRect();
        const fRect = forest.getBoundingClientRect();
        if (!aRect.width || !fRect.width) return;

        appleBox.classList.add('pulse-pop');
        setTimeout(() => appleBox.classList.remove('pulse-pop'), 420);

        const startX = aRect.left + aRect.width / 2;
        const startY = aRect.bottom - 8;
        const landingPctX = seedEntity.x || 50;
        const endX = fRect.left + (fRect.width * landingPctX) / 100;
        const endY = fRect.bottom - 26;

        const seedEl = document.createElement('div');
        seedEl.style.cssText = `
          position:fixed; left:${startX}px; top:${startY}px; width:15px; height:19px;
          border-radius:50% 50% 50% 0; transform:translate(-50%,-50%) rotate(-45deg);
          background:radial-gradient(circle at 35% 35%, #fff8d6, #FFD60A 55%, #30D158);
          box-shadow:0 0 20px #FFD60A, 0 0 8px #30D158; z-index:4600; pointer-events:none;
        `;
        document.body.appendChild(seedEl);
        SoundEngine.play('seedDrop');

        const midX = (startX + endX) / 2 + (endX >= startX ? 18 : -18);
        const midY = (startY + endY) / 2 - 14;

        const anim = seedEl.animate([
          { left: `${startX}px`, top: `${startY}px`, transform: 'translate(-50%,-50%) rotate(-45deg) scale(1.15)', opacity: 1 },
          { left: `${midX}px`, top: `${midY}px`, transform: 'translate(-50%,-50%) rotate(140deg) scale(1.05)', opacity: 1, offset: 0.5 },
          { left: `${endX}px`, top: `${endY}px`, transform: 'translate(-50%,-50%) rotate(315deg) scale(1.25)', opacity: 1, offset: 0.88 },
          { left: `${endX}px`, top: `${endY + 4}px`, transform: 'translate(-50%,-50%) rotate(360deg) scale(0.25)', opacity: 0 }
        ], { duration: 980, easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' });

        anim.onfinish = () => {
          seedEl.remove();
          const cx = (this.w * landingPctX) / 100;
          const cy = this.h - 26;
          this.spawnBurst(cx, cy, '#84cc16', 16);
          this.spawnBurst(cx, cy, '#FFD60A', 10);
          this.renderEntityHitboxes();
        };
      }, 300);
    }, 60);
  },

  tick(ts) {
    const dt = Math.min(0.05, (ts - this.lastTime) / 1000);
    this.lastTime = ts;

    if (this.reducedMotion || !this.isInView || document.hidden || store.currentTab !== 'focus') {
      this.rafId = null;
      return;
    }

    this.elapsed += dt;
    if (this.ctx && this.w > 0 && this.h > 0) {
      this.updatePhysics(dt);
      this.draw();
    }
    this.rafId = requestAnimationFrame((nextTs) => this.tick(nextTs));
  },

  updatePhysics(dt) {
    const targetWind = this.mood === 'storm'
      ? 1.15 + Math.sin(this.elapsed * 2.1) * 0.45 + Math.sin(this.elapsed * 5.3) * 0.2
      : this.mood === 'cloudy'
        ? 0.42 + Math.sin(this.elapsed * 1.2) * 0.12
        : 0.18 + Math.sin(this.elapsed * 0.8) * 0.08;
    this.windForce += (targetWind - this.windForce) * Math.min(1, dt * 4);

    const cloudMult = this.mood === 'storm' ? 3.2 : 1;
    this.clouds.forEach(c => {
      c.rx += c.spd * cloudMult * dt;
      if (c.rx > 1.2) c.rx = -0.25;
    });

    if (this.mood === 'storm') {
      this.rain.forEach(r => {
        r.ry += r.spd * dt;
        r.rx -= 0.28 * dt;
        if (r.ry > 1) { r.ry = -0.05; r.rx = Math.random() * 1.15; }
        if (r.rx < -0.1) r.rx = 1.05;
      });
      if (this.elapsed >= this.nextLightningAt) {
        this.lightningAlpha = 0.85;
        this.nextLightningAt = this.elapsed + 3.2 + Math.random() * 4.5;
        this.lightningBolt = this.buildBolt(0.15 + Math.random() * 0.7);
      }
      this.lightningAlpha = Math.max(0, this.lightningAlpha - dt * 3.4);
    } else {
      this.lightningAlpha = 0;
    }

    if (this.mood === 'frozen') {
      this.snow.forEach(sn => {
        sn.ry += sn.spd * dt;
        sn.rx += Math.sin(this.elapsed * 1.6 + sn.phase) * 0.025 * dt;
        if (sn.ry > 1) { sn.ry = -0.03; sn.rx = Math.random(); }
      });
    }

    this.ambientParticles.forEach(p => {
      p.rx += (p.vx + (store.state.activeBiome === 'sakura' ? 0.025 : 0)) * dt;
      p.ry += (p.vy + (store.state.activeBiome === 'sakura' ? 0.035 : 0)) * dt;
      if (p.rx > 1.05) p.rx = -0.05;
      if (p.rx < -0.05) p.rx = 1.05;
      if (p.ry > 0.92) p.ry = 0.15;
      if (p.ry < 0.15) p.ry = 0.88;
    });

    this.birds.forEach(b => {
      b.rx += b.spd * dt;
      if (b.rx > 1.15) b.rx = -0.15;
    });

    if ((store.state.stats.days || 0) >= 7 && Math.random() < dt * 2.2) {
      this.smokePuffs.push({ x: this.w * 0.165, y: this.h - 90, r: 3, alpha: 0.55, life: 0 });
    }
    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const sm = this.smokePuffs[i];
      sm.life += dt;
      sm.y -= 16 * dt;
      sm.x += this.windForce * 14 * dt;
      sm.r += 3.5 * dt;
      sm.alpha = Math.max(0, 0.55 - sm.life * 0.22);
      if (sm.alpha <= 0) this.smokePuffs.splice(i, 1);
    }

    if (this.timePhase === 'night' && this.mood !== 'storm') {
      if (!this.shootingStar.active && this.elapsed >= this.shootingStar.nextAt) {
        this.shootingStar = {
          active: true,
          x: this.w * (0.65 + Math.random() * 0.3),
          y: this.h * 0.08,
          vx: -260,
          vy: 115,
          nextAt: this.elapsed + 7 + Math.random() * 5
        };
      } else if (this.shootingStar.active) {
        this.shootingStar.x += this.shootingStar.vx * dt;
        this.shootingStar.y += this.shootingStar.vy * dt;
        if (this.shootingStar.x < -80 || this.shootingStar.y > this.h * 0.55) {
          this.shootingStar.active = false;
        }
      }
    }

    for (let i = this.fxSparks.length - 1; i >= 0; i--) {
      const sp = this.fxSparks[i];
      sp.life += dt;
      sp.vy += 170 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      if (sp.life >= sp.maxLife) this.fxSparks.splice(i, 1);
    }
  },

  buildBolt(rx) {
    const pts = [{ x: rx * this.w, y: 0 }];
    let cx = rx * this.w;
    let cy = 0;
    const steps = 6;
    for (let i = 1; i <= steps; i++) {
      cx += (Math.random() - 0.5) * 34;
      cy = (this.h * 0.74 * i) / steps;
      pts.push({ x: cx, y: cy });
    }
    return pts;
  },

  draw() {
    const ctx = this.ctx;
    const w = this.w;
    const h = this.h;
    if (!ctx || !w || !h) return;
    ctx.clearRect(0, 0, w, h);

    const key = this.mood === 'storm' ? 'storm' : this.mood === 'frozen' ? 'frozen' : this.mood === 'cloudy' ? 'cloudy' : this.timePhase;
    const palSet = store.state.theme === 'light' ? SKY_PALETTES_LIGHT : SKY_PALETTES;
    const pal = palSet[key] || palSet.day;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, pal[0]);
    skyGrad.addColorStop(0.42, pal[1]);
    skyGrad.addColorStop(0.75, pal[2]);
    skyGrad.addColorStop(1, pal[3]);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    if (this.timePhase === 'night' && this.mood !== 'storm') {
      this.stars.forEach(st => {
        const alpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.elapsed * st.spd + st.phase));
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(st.rx * w, st.ry * h, st.r, 0, Math.PI * 2);
        ctx.fill();
      });
      if (this.shootingStar.active) {
        const s = this.shootingStar;
        const g = ctx.createLinearGradient(s.x, s.y, s.x + 64, s.y - 28);
        g.addColorStop(0, 'rgba(255,255,255,0.95)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.strokeStyle = g;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x + 64, s.y - 28);
        ctx.stroke();
      }
    }

    this.drawCelestial(ctx, w, h);
    this.drawClouds(ctx, w, h);
    this.drawLandscape(ctx, w, h);
    this.drawCivilization(ctx, w, h);
    this.drawGround(ctx, w, h);

    if (this.mood === 'good' && this.timePhase !== 'night') {
      this.drawBirds(ctx, w, h);
      this.drawButterflies(ctx, w, h);
    }

    this.drawEntities(ctx, w, h);
    this.drawCritters(ctx, w, h);
    this.drawAmbientParticles(ctx, w, h);
    this.drawWeather(ctx, w, h);

    this.fxSparks.forEach(sp => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - sp.life / sp.maxLife);
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  },

  drawCelestial(ctx, w, h) {
    const dim = (this.mood === 'storm' || this.mood === 'cloudy') ? 0.28 : 1;
    ctx.save();
    ctx.globalAlpha = dim;
    if (this.timePhase === 'night') {
      const mx = w * 0.78;
      const my = h * 0.2;
      const glow = ctx.createRadialGradient(mx, my, 4, mx, my, 44);
      glow.addColorStop(0, 'rgba(255, 253, 224, 0.45)');
      glow.addColorStop(1, 'rgba(255, 253, 224, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(mx, my, 44, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fffce0';
      ctx.beginPath();
      ctx.arc(mx, my, 17, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = this.mood === 'storm' ? '#243042' : store.state.theme === 'light' ? '#16244f' : '#0a1233';
      ctx.beginPath();
      ctx.arc(mx + 7, my - 4, 15, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const posMap = {
        dawn: [0.14, 0.48, '#ffd166', '#ff8c42'],
        sunrise: [0.22, 0.34, '#ffe184', '#ff9f43'],
        day: [0.50, 0.18, '#fff7c2', '#ffd43b'],
        afternoon: [0.74, 0.28, '#ffefb3', '#ffbe3b'],
        sunset: [0.84, 0.47, '#ffd59e', '#ff6b35']
      };
      const [rx, ry, cIn, cOut] = posMap[this.timePhase] || posMap.day;
      const sx = w * rx;
      const sy = h * ry;

      const halo = ctx.createRadialGradient(sx, sy, 6, sx, sy, 58);
      halo.addColorStop(0, cIn);
      halo.addColorStop(0.4, cOut + '55');
      halo.addColorStop(1, 'transparent');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sx, sy, 58, 0, Math.PI * 2);
      ctx.fill();

      const core = ctx.createRadialGradient(sx - 4, sy - 4, 2, sx, sy, 21);
      core.addColorStop(0, '#ffffff');
      core.addColorStop(0.55, cIn);
      core.addColorStop(1, cOut);
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(sx, sy, 21, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  },

  drawClouds(ctx, w, h) {
    ctx.save();
    const isDark = this.mood === 'storm' || this.mood === 'cloudy';
    ctx.fillStyle = this.mood === 'storm'
      ? 'rgba(32, 42, 58, 0.85)'
      : this.mood === 'cloudy'
        ? 'rgba(130, 145, 166, 0.72)'
        : this.timePhase === 'night'
          ? 'rgba(180, 200, 240, 0.16)'
          : 'rgba(255, 255, 255, 0.74)';

    this.clouds.forEach(c => {
      const x = c.rx * w;
      const y = c.ry * h;
      const s = c.scale * (isDark ? 1.25 : 1);
      ctx.beginPath();
      ctx.arc(x, y, 16 * s, 0, Math.PI * 2);
      ctx.arc(x + 17 * s, y - 6 * s, 20 * s, 0, Math.PI * 2);
      ctx.arc(x + 36 * s, y - 2 * s, 16 * s, 0, Math.PI * 2);
      ctx.arc(x + 18 * s, y + 6 * s, 15 * s, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  },

  drawLandscape(ctx, w, h) {
    const frozen = this.mood === 'frozen';
    const night = this.timePhase === 'night';
    const light = store.state.theme === 'light';

    // Distant atmospheric mountain ridge
    const m1 = ctx.createLinearGradient(0, h * 0.36, 0, h);
    m1.addColorStop(0, frozen ? '#6d94b0' : night ? '#1b2b4a' : light ? '#56789c' : '#355473');
    m1.addColorStop(1, frozen ? '#3a5d78' : night ? '#0e182e' : light ? '#344f6e' : '#1b2c3f');
    ctx.fillStyle = m1;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.82);
    ctx.lineTo(w * 0.12, h * 0.48);
    ctx.lineTo(w * 0.26, h * 0.72);
    ctx.lineTo(w * 0.42, h * 0.38);
    ctx.lineTo(w * 0.58, h * 0.70);
    ctx.lineTo(w * 0.75, h * 0.42);
    ctx.lineTo(w * 0.90, h * 0.68);
    ctx.lineTo(w, h * 0.52);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Soft atmospheric valley mist
    const mist = ctx.createLinearGradient(0, h * 0.56, 0, h * 0.85);
    mist.addColorStop(0, 'rgba(255,255,255,0)');
    mist.addColorStop(1, frozen ? 'rgba(220,242,255,0.26)' : 'rgba(255,255,255,0.10)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, h * 0.56, w, h * 0.3);

    // Midground rolling hills
    const m2 = ctx.createLinearGradient(0, h * 0.62, 0, h);
    m2.addColorStop(0, frozen ? '#9ac7e3' : store.state.activeBiome === 'sakura' ? '#587451' : '#325c49');
    m2.addColorStop(1, frozen ? '#5b8bab' : '#18362a');
    ctx.fillStyle = m2;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.82);
    ctx.quadraticCurveTo(w * 0.18, h * 0.64, w * 0.36, h * 0.79);
    ctx.quadraticCurveTo(w * 0.56, h * 0.72, w * 0.74, h * 0.77);
    ctx.quadraticCurveTo(w * 0.88, h * 0.74, w, h * 0.80);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
  },

  drawCivilization(ctx, w, h) {
    const days = store.state.stats.days || 0;
    const bosses = store.state.stats.bossesDefeated || 0;
    const frozen = this.mood === 'frozen';
    const lit = this.timePhase === 'night' || this.mood === 'storm';

    if (days >= 3) {
      const rx = w * 0.45;
      const g = ctx.createLinearGradient(rx - 20, h - 55, rx + 20, h);
      g.addColorStop(0, frozen ? '#bae6fd' : '#38bdf8');
      g.addColorStop(1, frozen ? '#7dd3fc' : '#0284c7');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(rx - 14, h - 52);
      ctx.quadraticCurveTo(rx + 12, h - 25, rx - 30, h);
      ctx.lineTo(rx + 22, h);
      ctx.quadraticCurveTo(rx + 46, h - 26, rx + 12, h - 52);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(rx - 28, h - 38);
      ctx.quadraticCurveTo(rx, h - 52, rx + 30, h - 38);
      ctx.lineTo(rx + 30, h - 31);
      ctx.quadraticCurveTo(rx, h - 43, rx - 28, h - 31);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    if (days >= 7) {
      const cx = w * 0.14;
      const cy = h - 72;
      this.smokePuffs.forEach(sm => {
        ctx.fillStyle = `rgba(226, 232, 240, ${sm.alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sm.x, sm.y, sm.r, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.fillStyle = '#64748b';
      ctx.fillRect(cx + 12, cy - 22, 6, 14);
      ctx.fillStyle = '#7c4a2d';
      ctx.fillRect(cx - 22, cy, 44, 28);
      ctx.fillStyle = frozen ? '#cbd5e1' : '#4a2b18';
      ctx.beginPath();
      ctx.moveTo(cx - 28, cy + 2);
      ctx.lineTo(cx, cy - 20);
      ctx.lineTo(cx + 28, cy + 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = lit ? '#ffd166' : '#93c5fd';
      ctx.fillRect(cx - 13, cy + 8, 10, 10);
      if (lit) {
        ctx.fillStyle = 'rgba(255, 209, 102, 0.24)';
        ctx.beginPath();
        ctx.arc(cx - 8, cy + 13, 14, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#3a1f10';
      ctx.fillRect(cx + 4, cy + 10, 9, 18);
    }

    if (days >= 14) {
      const lx = w * 0.69;
      const ly = h - 46;
      if (lit) {
        ctx.save();
        ctx.translate(lx, ly - 58);
        ctx.rotate(Math.sin(this.elapsed * 0.8) * 0.28);
        const beam = ctx.createLinearGradient(0, 0, 96, 0);
        beam.addColorStop(0, 'rgba(255, 235, 130, 0.55)');
        beam.addColorStop(1, 'rgba(255, 235, 130, 0)');
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(96, -24);
        ctx.lineTo(96, 24);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(lx - 11, ly);
      ctx.lineTo(lx - 6, ly - 52);
      ctx.lineTo(lx + 6, ly - 52);
      ctx.lineTo(lx + 11, ly);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(lx - 7, ly - 61, 14, 9);
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(lx - 10, ly - 61);
      ctx.lineTo(lx, ly - 73);
      ctx.lineTo(lx + 10, ly - 61);
      ctx.closePath();
      ctx.fill();
    }

    if (days >= 30) {
      const wx = w * 0.85;
      const wy = h - 44;
      ctx.fillStyle = '#d6c7b2';
      ctx.beginPath();
      ctx.moveTo(wx - 12, wy);
      ctx.lineTo(wx - 7, wy - 44);
      ctx.lineTo(wx + 7, wy - 44);
      ctx.lineTo(wx + 12, wy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#8b3a2b';
      ctx.beginPath();
      ctx.arc(wx, wy - 44, 8, Math.PI, 0);
      ctx.fill();

      ctx.save();
      ctx.translate(wx, wy - 44);
      ctx.rotate(frozen ? 0.3 : this.elapsed * (0.9 + this.windForce * 2.2));
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -24);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fillRect(1, -22, 5, 14);
      }
      ctx.restore();
    }

    if (bosses > 0) {
      const mx = w * 0.31;
      const my = h - 46;
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(mx - 12, my - 8, 24, 8);
      ctx.fillStyle = '#FFD60A';
      ctx.beginPath();
      ctx.moveTo(mx - 6, my - 8);
      ctx.lineTo(mx, my - 42);
      ctx.lineTo(mx + 6, my - 8);
      ctx.closePath();
      ctx.fill();
      const pulse = 5 + Math.sin(this.elapsed * 3) * 1.5;
      ctx.fillStyle = 'rgba(255, 248, 200, 0.9)';
      ctx.beginPath();
      ctx.arc(mx, my - 46, pulse * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  },

  drawGround(ctx, w, h) {
    const frozen = this.mood === 'frozen';
    const biome = store.state.activeBiome;
    const groundY = h - 44;
    const g = ctx.createLinearGradient(0, groundY, 0, h);
    if (frozen) {
      g.addColorStop(0, '#dff2fe');
      g.addColorStop(1, '#7dd3fc');
    } else if (biome === 'sakura') {
      g.addColorStop(0, '#729e4a');
      g.addColorStop(1, '#3f5f28');
    } else if (biome === 'crystal') {
      g.addColorStop(0, '#0f766e');
      g.addColorStop(1, '#11423e');
    } else {
      g.addColorStop(0, '#5a9436');
      g.addColorStop(1, '#294f18');
    }

    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, groundY + 4);
    ctx.quadraticCurveTo(w * 0.25, groundY - 6, w * 0.52, groundY + 3);
    ctx.quadraticCurveTo(w * 0.78, groundY + 10, w, groundY);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = frozen ? 'rgba(255,255,255,0.55)' : biome === 'crystal' ? 'rgba(94,234,212,0.5)' : 'rgba(132, 204, 22, 0.55)';
    ctx.lineWidth = 1.6;
    const count = Math.floor(w / 14);
    for (let i = 0; i < count; i++) {
      const gx = (i + 0.5) * (w / count);
      const sway = frozen ? 0 : Math.sin(this.elapsed * 2.4 + i * 0.7) * 3 + this.windForce * 8;
      ctx.beginPath();
      ctx.moveTo(gx, h - 18);
      ctx.quadraticCurveTo(gx + sway * 0.5, h - 25, gx + sway, h - 30 - (i % 3) * 3);
      ctx.stroke();
    }
  },

  drawBirds(ctx, w, h) {
    ctx.strokeStyle = this.timePhase === 'sunset' ? '#2c1635' : 'rgba(15, 23, 42, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    this.birds.forEach(b => {
      const x = b.rx * w;
      const y = b.ry * h + Math.sin(this.elapsed * 2 + b.wingPhase) * 5;
      const flap = Math.sin(this.elapsed * 7 + b.wingPhase) * 4;
      ctx.beginPath();
      ctx.moveTo(x - 6, y + flap);
      ctx.quadraticCurveTo(x - 3, y - 3, x, y);
      ctx.quadraticCurveTo(x + 3, y - 3, x + 6, y + flap);
      ctx.stroke();
    });
  },

  drawButterflies(ctx, w, h) {
    this.butterflies.forEach(bf => {
      const x = bf.rx * w + Math.sin(this.elapsed * 1.4 + bf.phase) * 18;
      const y = bf.ry * h + Math.cos(this.elapsed * 2.1 + bf.phase) * 9;
      const flap = 0.4 + Math.abs(Math.sin(this.elapsed * 9 + bf.phase)) * 0.6;
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = bf.color;
      ctx.beginPath();
      ctx.ellipse(-3 * flap, 0, 3.6 * flap, 2.5, -0.3, 0, Math.PI * 2);
      ctx.ellipse(3 * flap, 0, 3.6 * flap, 2.5, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  },

  drawEntities(ctx, w, h) {
    const now = Date.now();
    const biome = store.state.activeBiome;
    const forceFrozen = store.state.climateOverride === 'frozen';
    const entities = (store.state.forestEntities || []).filter(e => !e.harvested);

    entities.forEach((entity, idx) => {
      const x = (w * (entity.x || (18 + (entity.id % 64)))) / 100;
      const y = h - 24;
      const isFrozen = !!entity.frozen || forceFrozen;
      const ageHrs = (now - entity.dropTime) / 3600000;
      const sway = isFrozen ? 0 : Math.sin(this.elapsed * 2.2 + idx * 0.9) * 0.04 + this.windForce * 0.14;

      ctx.save();
      ctx.translate(x, y);

      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(0, 2, 16, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(sway);

      if (isFrozen) this.drawFrozenTree(ctx);
      else if (ageHrs >= 6) this.drawAdultTree(ctx, biome, (entity.id % 100) < 5, idx);
      else if (ageHrs >= 3) this.drawSapling(ctx, biome);
      else this.drawSeedling(ctx);

      ctx.restore();
    });
  },

  drawSeedling(ctx) {
    ctx.fillStyle = '#4a2e18';
    ctx.beginPath();
    ctx.ellipse(0, 0, 10, 4, 0, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = '#65a30d';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -1);
    ctx.quadraticCurveTo(2, -12, 0, -21);
    ctx.stroke();
    ctx.fillStyle = '#84cc16';
    ctx.beginPath();
    ctx.ellipse(-6, -18, 6.5, 3.3, -0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a3e635';
    ctx.beginPath();
    ctx.ellipse(6, -20, 6.5, 3.3, 0.45, 0, Math.PI * 2);
    ctx.fill();
  },

  drawSapling(ctx, biome) {
    ctx.fillStyle = '#6d4c41';
    ctx.beginPath();
    ctx.moveTo(-3.5, 0); ctx.lineTo(-2, -26); ctx.lineTo(2, -26); ctx.lineTo(3.5, 0);
    ctx.closePath();
    ctx.fill();
    const c1 = biome === 'sakura' ? '#f472b6' : biome === 'crystal' ? '#14b8a6' : '#16a34a';
    const c2 = biome === 'sakura' ? '#fbcfe8' : biome === 'crystal' ? '#5eead4' : '#4ade80';
    ctx.fillStyle = c1;
    ctx.beginPath();
    ctx.arc(0, -34, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c2;
    ctx.beginPath();
    ctx.arc(-9, -28, 9, 0, Math.PI * 2);
    ctx.arc(9, -28, 9, 0, Math.PI * 2);
    ctx.fill();
  },

  drawAdultTree(ctx, biome, isGolden, idx) {
    // Tapered organic trunk with slight root flare
    ctx.fillStyle = '#5d4037';
    ctx.beginPath();
    ctx.moveTo(-7, 0);
    ctx.quadraticCurveTo(-4, -18, -3.5, -37);
    ctx.lineTo(3.5, -37);
    ctx.quadraticCurveTo(4, -18, 7, 0);
    ctx.closePath();
    ctx.fill();

    if (isGolden) {
      const aura = ctx.createRadialGradient(0, -48, 8, 0, -48, 34);
      aura.addColorStop(0, 'rgba(255, 214, 10, 0.45)');
      aura.addColorStop(1, 'transparent');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, -48, 34, 0, Math.PI * 2);
      ctx.fill();

      const cg = ctx.createRadialGradient(-4, -54, 4, 0, -46, 24);
      cg.addColorStop(0, '#fffde7');
      cg.addColorStop(0.55, '#ffd60a');
      cg.addColorStop(1, '#d97706');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(0, -46, 22, 0, Math.PI * 2);
      ctx.fill();

      this.drawAppleFruit(ctx, -9, -46, true);
      this.drawAppleFruit(ctx, 9, -42, true);
      this.drawAppleFruit(ctx, 1, -56, true);
      return;
    }

    const cDeep = biome === 'sakura' ? '#db2777' : biome === 'crystal' ? '#0d9488' : '#15803d';
    const cMid = biome === 'sakura' ? '#f472b6' : biome === 'crystal' ? '#2dd4bf' : '#22c55e';
    const cLight = biome === 'sakura' ? '#fbcfe8' : biome === 'crystal' ? '#99f6e4' : '#4ade80';

    ctx.fillStyle = cDeep;
    ctx.beginPath();
    ctx.arc(0, -44, 21, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = cMid;
    ctx.beginPath();
    ctx.arc(-13, -38, 13, 0, Math.PI * 2);
    ctx.arc(13, -38, 13, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = cLight;
    ctx.beginPath();
    ctx.arc(0, -52, 13, 0, Math.PI * 2);
    ctx.fill();

    const pulse = 1 + Math.sin(this.elapsed * 3.5 + idx) * 0.08;
    this.drawAppleFruit(ctx, -10, -42, false, pulse);
    this.drawAppleFruit(ctx, 10, -39, false, pulse);
    this.drawAppleFruit(ctx, 0, -52, false, pulse);
  },

  drawAppleFruit(ctx, ax, ay, golden = false, scale = 1) {
    ctx.save();
    ctx.translate(ax, ay);
    ctx.scale(scale, scale);
    ctx.fillStyle = golden ? '#fff8c5' : '#ef4444';
    ctx.beginPath();
    ctx.arc(0, 0, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.beginPath();
    ctx.arc(-1.4, -1.4, 1.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  },

  drawFrozenTree(ctx) {
    ctx.fillStyle = '#64748b';
    ctx.fillRect(-4, -30, 8, 30);

    ctx.fillStyle = '#bae6fd';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -68);
    ctx.lineTo(-20, -26);
    ctx.lineTo(20, -26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(224, 242, 254, 0.85)';
    ctx.beginPath();
    ctx.moveTo(0, -58);
    ctx.lineTo(-14, -22);
    ctx.lineTo(14, -22);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#7dd3fc';
    ctx.beginPath();
    ctx.arc(-7, -34, 3.6, 0, Math.PI * 2);
    ctx.arc(7, -38, 3.6, 0, Math.PI * 2);
    ctx.fill();
  },

  drawCritters(ctx, w, h) {
    const days = store.state.stats.days || 0;
    const storm = this.mood === 'storm';
    const frozen = this.mood === 'frozen';

    this.drawSquirrel(ctx, w * 0.16, h - 18, storm, frozen);
    if (days >= 1) this.drawFox(ctx, w * 0.38, h - 17, storm, frozen);
    if (days >= 3) this.drawDeer(ctx, w * 0.62, h - 18, storm, frozen);
    if (this.timePhase === 'night') this.drawOwl(ctx, w * 0.82, h - 22, storm);
  },

  drawSquirrel(ctx, x, y, storm, frozen) {
    const hop = (storm || frozen) ? 0 : Math.abs(Math.sin(this.elapsed * 2.6)) * 2.4;
    ctx.save();
    ctx.translate(x, y - hop);
    if (storm) ctx.scale(0.86, 0.86);
    // Plush curved tail
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.moveTo(-2, -3);
    ctx.bezierCurveTo(-15, -6, -15, -21, -5, -18);
    ctx.bezierCurveTo(-9, -12, -8, -7, -2, -3);
    ctx.fill();
    // Body & chest highlight
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.ellipse(1, -6, 6, 7.2, 0.1, 0, Math.PI * 2);
    ctx.arc(4, -14, 4.6, 0, Math.PI * 2);
    ctx.fill();
    // Ear
    ctx.beginPath();
    ctx.moveTo(2, -17); ctx.lineTo(4, -22); ctx.lineTo(6.5, -17);
    ctx.fill();
    // Eye
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(6, -14.5, 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  },

  drawFox(ctx, x, y, storm, frozen) {
    const bob = (storm || frozen) ? 0 : Math.sin(this.elapsed * 2.1) * 1.1;
    ctx.save();
    ctx.translate(x, y + bob);
    if (storm) ctx.scale(0.86, 0.86);
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.ellipse(-11, -5, 9, 4, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(-18, -8, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.ellipse(0, -6, 9, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(8, -12, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(4, -15); ctx.lineTo(5.5, -22); ctx.lineTo(8.5, -16);
    ctx.moveTo(8.5, -16); ctx.lineTo(11, -22); ctx.lineTo(12, -15);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(10.5, -12, 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  },

  drawDeer(ctx, x, y, storm, frozen) {
    const breathe = (storm || frozen) ? 0 : Math.sin(this.elapsed * 1.8) * 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-6, 0); ctx.lineTo(-6, -10);
    ctx.moveTo(6, 0); ctx.lineTo(6, -10);
    ctx.stroke();

    ctx.fillStyle = '#92400e';
    ctx.beginPath();
    ctx.ellipse(0, -12 + breathe, 11, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(6, -23 + breathe, 4.5, 11);
    ctx.beginPath();
    ctx.arc(9.5, -24 + breathe, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e7d3b6';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(8, -28 + breathe); ctx.lineTo(5.5, -36 + breathe);
    ctx.moveTo(10.5, -28 + breathe); ctx.lineTo(14, -35 + breathe);
    ctx.stroke();
    ctx.restore();
  },

  drawOwl(ctx, x, y, storm) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = storm ? '#475569' : '#64748b';
    ctx.beginPath();
    ctx.ellipse(0, -9, 7, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(-2.4, -12, 2, 0, Math.PI * 2);
    ctx.arc(2.4, -12, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(-2.4, -12, 0.9, 0, Math.PI * 2);
    ctx.arc(2.4, -12, 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  },

  drawAmbientParticles(ctx, w, h) {
    if (this.mood === 'storm' || this.mood === 'frozen') return;
    const biome = store.state.activeBiome;
    const isNight = this.timePhase === 'night';
    this.ambientParticles.forEach(p => {
      const px = p.rx * w;
      const py = p.ry * h;
      const pulse = 0.25 + 0.55 * Math.abs(Math.sin(this.elapsed * 2.1 + p.phase));
      ctx.save();
      if (biome === 'sakura') {
        ctx.globalAlpha = pulse;
        ctx.fillStyle = '#fbcfe8';
        ctx.beginPath();
        ctx.ellipse(px, py, p.r * 1.4, p.r * 0.8, this.elapsed + p.phase, 0, Math.PI * 2);
        ctx.fill();
      } else if (biome === 'crystal') {
        ctx.globalAlpha = pulse;
        ctx.fillStyle = '#5eead4';
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fill();
      } else if (isNight) {
        ctx.globalAlpha = pulse;
        ctx.fillStyle = '#bef264';
        ctx.beginPath();
        ctx.arc(px, py, p.r * 1.15, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Subtle warm daylight sun-pollen motes (never yellow fireflies!)
        ctx.globalAlpha = pulse * 0.42;
        ctx.fillStyle = '#fff9e6';
        ctx.beginPath();
        ctx.arc(px, py, p.r * 0.78, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });
  },

  drawWeather(ctx, w, h) {
    if (this.mood === 'storm') {
      ctx.strokeStyle = 'rgba(195, 222, 255, 0.52)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      this.rain.forEach(r => {
        const x = r.rx * w;
        const y = r.ry * h;
        ctx.moveTo(x, y);
        ctx.lineTo(x - 4.5, y + r.len);
      });
      ctx.stroke();

      if (this.lightningAlpha > 0.02) {
        ctx.fillStyle = `rgba(235, 246, 255, ${(this.lightningAlpha * 0.55).toFixed(2)})`;
        ctx.fillRect(0, 0, w, h);
        if (this.lightningBolt && this.lightningAlpha > 0.35) {
          ctx.strokeStyle = `rgba(255, 255, 255, ${this.lightningAlpha.toFixed(2)})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          this.lightningBolt.forEach((pt, idx) => {
            if (idx === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          });
          ctx.stroke();
        }
      }
    } else if (this.mood === 'frozen') {
      ctx.fillStyle = 'rgba(240, 250, 255, 0.86)';
      this.snow.forEach(sn => {
        ctx.beginPath();
        ctx.arc(sn.rx * w, sn.ry * h, sn.r, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  },

  showPopover(html, xPct) {
    const tooltip = document.getElementById('forestTooltip');
    if (!tooltip || !tooltip.parentElement) return;
    tooltip.innerHTML = html;
    tooltip.classList.add('show');
    const hostW = tooltip.parentElement.clientWidth || 340;
    const tipW = Math.min(tooltip.offsetWidth || 220, hostW - 20);
    const targetCenter = (hostW * xPct) / 100;
    const leftPx = Math.max(10, Math.min(hostW - tipW - 10, targetCenter - tipW / 2));
    tooltip.style.left = `${leftPx}px`;
    if (this.tooltipTimer) clearTimeout(this.tooltipTimer);
    this.tooltipTimer = setTimeout(() => tooltip.classList.remove('show'), 2800);
  },

  hidePopover() {
    const tooltip = document.getElementById('forestTooltip');
    if (tooltip) tooltip.classList.remove('show');
  },

  renderEntityHitboxes() {
    const host = document.getElementById('forestEntitiesHost');
    if (!host) return;
    host.innerHTML = '';
    const now = Date.now();
    const forceFrozen = store.state.climateOverride === 'frozen';

    (store.state.forestEntities || []).forEach(entity => {
      if (entity.harvested) return;
      const isFrozen = !!entity.frozen || forceFrozen;
      const ageHrs = (now - entity.dropTime) / 3600000;
      const xPct = entity.x || (18 + (entity.id % 64));
      let stage = 'seedling';
      let isAdult = false;
      let isGolden = false;
      let popoverHtml = '';

      if (isFrozen) {
        stage = 'adult';
        popoverHtml = `❄️ <b>Donmuş Ağaç (0 DP)</b><br><span style="opacity:0.8;">Temizlemek için dokun ve kes</span>`;
      } else if (ageHrs >= 6) {
        stage = 'adult';
        isAdult = true;
        isGolden = (entity.id % 100) < 5;
        popoverHtml = isGolden
          ? `✨ <b>Altın Kristal Elma (+100 DP)</b><br><span style="opacity:0.8;">Hasat için elmaya dokun!</span>`
          : `🍎 <b>Olgun Elma (+10 DP)</b><br><span style="opacity:0.8;">Hasat için elmaya dokun!</span>`;
      } else if (ageHrs >= 3) {
        stage = 'sapling';
        const pct = Math.min(100, Math.round((ageHrs / 6) * 100));
        popoverHtml = `🌿 <b>Fidan</b> · Elmaya ${formatDurationHrs(6 - ageHrs)}<div class="tooltip-prog-track"><div class="tooltip-prog-fill" style="width:${pct}%"></div></div>`;
      } else {
        const pct = Math.min(100, Math.round((ageHrs / 6) * 100));
        popoverHtml = `🌱 <b>Tohum</b> · Fidana ${formatDurationHrs(3 - ageHrs)} · Elmaya ${formatDurationHrs(6 - ageHrs)}<div class="tooltip-prog-track"><div class="tooltip-prog-fill" style="width:${pct}%"></div></div>`;
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `forest-entity-hit stage-${stage}`;
      btn.style.left = `${xPct}%`;
      btn.setAttribute('aria-label', isFrozen ? 'Donmuş ağaç' : isAdult ? 'Elma hasat et' : 'Büyüyen tohum');

      if (isFrozen) {
        btn.innerHTML = `<span class="entity-badge frozen">❄️ Kes (0 DP)</span>`;
      } else if (isAdult) {
        btn.innerHTML = `<span class="entity-badge">${isGolden ? '✨ +100 DP' : '🍎 +10 DP'}</span>`;
      }

      btn.addEventListener('mouseenter', () => this.showPopover(popoverHtml, xPct));
      btn.addEventListener('mouseleave', () => this.hidePopover());
      btn.addEventListener('click', (ev) => {
        this.showPopover(popoverHtml, xPct);
        if (isFrozen) {
          this.chopFrozenTree(entity.id, ev.clientX, ev.clientY, xPct);
        } else if (isAdult) {
          this.harvestTree(entity.id, isGolden, ev.clientX, ev.clientY, xPct);
        } else {
          SoundEngine.play('tap');
        }
      });
      host.appendChild(btn);
    });
  },

  renderCritterHitboxes() {
    const host = document.getElementById('forestCrittersHost');
    if (!host) return;
    host.innerHTML = '';
    const days = store.state.stats.days || 0;
    const critters = [
      { left: 16, minStreak: 0, msg: this.mood === 'storm' ? 'Sincap fırtınadan saklanıyor! Bir adım at.' : 'Sincap: "Bir görev daha, güneş açsın!"' },
      { left: 38, minStreak: 1, msg: 'Tilki: "Gölge İkizini geçmeye çok yakınsın!"' },
      { left: 62, minStreak: 3, msg: 'Geyik: "Serin sayesinde orman medeniyeti büyüyor."' },
      { left: 82, minStreak: 0, nightOnly: true, msg: 'Baykuş: "Gece oldu, yarın için dinlen."' }
    ];

    critters.forEach(c => {
      if (c.nightOnly && this.timePhase !== 'night') return;
      if (days < c.minStreak) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'forest-critter-hit';
      btn.style.left = `${c.left}%`;
      btn.setAttribute('aria-label', c.msg);
      btn.innerHTML = `<span style="position:absolute;inset:0;opacity:0;">${ICONS.leaf(12)}</span>`;
      btn.addEventListener('click', () => {
        SoundEngine.play('tap');
        if (this.callbacks.onToast) this.callbacks.onToast(c.msg);
      });
      host.appendChild(btn);
    });
  },

  harvestTree(id, isGolden, x, y, xPct = 50) {
    const s = store.state;
    const ent = s.forestEntities.find(e => e.id === id);
    if (!ent || ent.harvested || ent.frozen) return;
    ent.harvested = true;
    const reward = isGolden ? 100 : 10;
    s.stats.coin += reward;
    s.stats.totalDpEarned += reward;
    SoundEngine.play('harvest');
    this.spawnBurst((this.w * xPct) / 100, this.h - 68, isGolden ? '#FFD60A' : '#ff5e57', 24);
    if (this.callbacks.onDpFloat) this.callbacks.onDpFloat(x || window.innerWidth / 2, y || 260, isGolden ? '✨ +100 DP!' : '+10 DP 🍎');
    if (isGolden) FXEngine.burst(x || window.innerWidth / 2, y || 260, 56);
    saveState();
    if (this.callbacks.onStateChange) this.callbacks.onStateChange({ allowDropAnimation: false });
    if (this.callbacks.onToast) {
      this.callbacks.onToast(isGolden ? '✨ Altın Elma hasat edildi! +100 DP!' : '🍎 Elma hasat edildi! +10 DP kazandın.');
    }
  },

  chopFrozenTree(id, x, y, xPct = 50) {
    const s = store.state;
    s.forestEntities = s.forestEntities.filter(e => e.id !== id);
    SoundEngine.play('shatter');
    this.spawnBurst((this.w * xPct) / 100, this.h - 54, '#7dd3fc', 24);
    if (this.callbacks.onDpFloat) this.callbacks.onDpFloat(x || window.innerWidth / 2, y || 260, '❄️ Temizlendi (0 DP)', '#7dd3fc');
    saveState();
    if (this.callbacks.onStateChange) this.callbacks.onStateChange({ allowDropAnimation: false });
    if (this.callbacks.onToast) this.callbacks.onToast('Donmuş ağaç temizlendi. Yeni tohumlar için yer açıldı!');
  }
};
