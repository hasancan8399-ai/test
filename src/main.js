import {
  buildSampleState,
  checkDayRollover,
  esc,
  getRollingMomentum,
  getTodayBlocks,
  nowMins,
  persist,
  runtime,
  uid
} from './core/state.js';
import { designRealisticDay, parseNaturalInput, recalibrateRemainingDay, sliceIntoMicroSteps } from './core/intelligence.js';
import { audio } from './core/audio.js';
import { getLang, setLang, t, formatClock } from './i18n/index.js';
import { ICONS } from './components/icons.js';
import { redrawHorizonOnce, stopHorizonCanvas } from './components/horizon-canvas.js';
import { renderOnboarding } from './components/onboarding.js';
import { renderNowView } from './views/now-view.js';
import { renderDayView } from './views/day-view.js';
import { renderHorizonView } from './views/horizon-view.js';
import { renderPulseView } from './views/pulse-view.js';
import {
  closeSheet,
  openBlockSheet,
  openFocusSheet,
  openGuideSheet,
  openPillarSheet,
  openRescueSheet,
  openSettingsSheet,
  showToast
} from './components/modals.js';

function applyTheme(theme) {
  const valid = ['dark', 'light', 'oled'].includes(theme) ? theme : 'dark';
  document.documentElement.setAttribute('data-theme', valid);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', valid === 'light' ? '#F4F5F9' : valid === 'oled' ? '#000000' : '#080B14');
  }
  runtime.state.preferences.theme = valid;
  persist();
  redrawHorizonOnce();
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return t('greetMorning');
  if (h < 17) return t('greetAfternoon');
  if (h < 22) return t('greetEvening');
  return t('greetNight');
}

function formatTodayDate() {
  const locale = getLang() === 'tr' ? 'tr-TR' : 'en-US';
  return new Intl.DateTimeFormat(locale, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date());
}

const callbacks = {
  onChange: () => renderAll(),
  switchTab: (tab) => {
    if (!['now', 'day', 'horizon', 'pulse'].includes(tab)) return;
    runtime.activeTab = tab;
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },
  setTheme: (theme) => {
    applyTheme(theme);
    renderChrome();
  },
  loadSample: () => {
    const curTheme = runtime.state.preferences.theme;
    const curLang = getLang();
    runtime.state = buildSampleState(curLang);
    runtime.state.preferences.theme = curTheme;
    setLang(curLang);
    persist();
    runtime.activeTab = 'now';
    renderAll();
    showToast(t('obSampleLoaded'));
  },
  toggleBlock: (blockId) => {
    const b = runtime.state.blocks.find(x => x.id === blockId);
    if (!b) return;
    b.completed = !b.completed;
    b.completedAt = b.completed ? new Date().toISOString() : '';

    if (b.completed) {
      runtime.state.metrics.totalCompleted = (runtime.state.metrics.totalCompleted || 0) + 1;
      if (b.pillarId) {
        const pil = runtime.state.pillars.find(p => p.id === b.pillarId);
        if (pil) {
          pil.completedBlocks = (pil.completedBlocks || 0) + 1;
          pil.totalCompletedMins = (pil.totalCompletedMins || 0) + (b.durationMins || 30);
        }
      }
      audio.chime('complete');
      const openLeft = getTodayBlocks().filter(x => !x.completed).length;
      showToast(openLeft === 0 ? t('allDoneToast') : t('blockCompletedToast'));
    } else {
      runtime.state.metrics.totalCompleted = Math.max(0, (runtime.state.metrics.totalCompleted || 0) - 1);
      if (b.pillarId) {
        const pil = runtime.state.pillars.find(p => p.id === b.pillarId);
        if (pil) {
          pil.completedBlocks = Math.max(0, (pil.completedBlocks || 0) - 1);
          pil.totalCompletedMins = Math.max(0, (pil.totalCompletedMins || 0) - (b.durationMins || 30));
        }
      }
      audio.chime('tap');
    }
    persist();
    renderAll();
  },
  toggleMicro: (blockId, microId) => {
    const b = runtime.state.blocks.find(x => x.id === blockId);
    const ms = b?.microSteps?.find(x => x.id === microId);
    if (!ms) return;
    ms.done = !ms.done;
    audio.chime('tap');
    persist();
    renderAll();
  },
  quickAddNatural: (raw) => {
    const parsed = parseNaturalInput(raw);
    if (!parsed) return;
    runtime.state.blocks.push({
      id: uid('blk'),
      title: parsed.title.slice(0, 180),
      startMins: parsed.startMins,
      durationMins: parsed.durationMins,
      pillar: parsed.pillar,
      pillarId: '',
      completed: false,
      completedAt: '',
      isAnchor: false,
      deferredDate: '',
      microSteps: []
    });
    persist();
    audio.chime('tap');
    renderAll();
    showToast(`${parsed.title} · ${formatClock(parsed.startMins)}`);
  },
  autoDesignDay: () => {
    const plan = designRealisticDay(getLang());
    if (!plan.length) {
      showToast(t('recalibratedToast'));
      return;
    }
    plan.forEach(b => runtime.state.blocks.push(b));
    persist();
    audio.chime('ignite');
    runtime.activeTab = 'day';
    renderAll();
    showToast(t('designedToast', { count: plan.length }));
  },
  recalibrateDay: () => {
    const res = recalibrateRemainingDay();
    persist();
    renderAll();
    showToast(res.deferred > 0 ? t('deferredNotice', { count: res.deferred }) : t('recalibratedToast'));
  },
  moveDeferredToday: (blockId) => {
    const b = runtime.state.blocks.find(x => x.id === blockId);
    if (!b) return;
    b.deferredDate = '';
    b.startMins = Math.min(22 * 60 + 30, Math.ceil(nowMins() / 15) * 15 + 10);
    persist();
    audio.chime('tap');
    renderAll();
    showToast(t('blockAddedToast'));
  },
  schedulePillarToday: (pillarId) => {
    const p = runtime.state.pillars.find(x => x.id === pillarId);
    if (!p) return;
    const title = `${p.title}`;
    runtime.state.blocks.push({
      id: uid('blk'),
      title,
      startMins: Math.min(22 * 60 + 30, Math.ceil(nowMins() / 15) * 15 + 15),
      durationMins: 30,
      pillar: p.pillar,
      pillarId: p.id,
      completed: false,
      completedAt: '',
      isAnchor: false,
      deferredDate: '',
      microSteps: sliceIntoMicroSteps(title, getLang()).map(text => ({ id: uid('ms'), text, done: false }))
    });
    persist();
    audio.chime('tap');
    runtime.activeTab = 'day';
    renderAll();
    showToast(t('pillarScheduledToast', { title }));
  },
  openBlockSheet: (id) => openBlockSheet(id, callbacks),
  openFocus: (id, mins = null) => openFocusSheet(id, mins, callbacks),
  openRescue: () => openRescueSheet(callbacks),
  openGuide: () => openGuideSheet(callbacks),
  openPillarSheet: (id) => openPillarSheet(id, callbacks),
  openSettings: () => openSettingsSheet(callbacks)
};

function renderChrome() {
  const s = runtime.state;
  const lang = getLang();
  const mom7 = getRollingMomentum(7);
  const name = s.profile.name?.trim();

  // Desktop left rail
  const rail = document.getElementById('desktop-rail');
  if (rail) {
    rail.setAttribute('aria-label', t('brandName'));
    const navItems = [
      { id: 'now', label: t('navNow'), icon: ICONS.now(19) },
      { id: 'day', label: t('navDay'), icon: ICONS.day(19) },
      { id: 'horizon', label: t('navHorizon'), icon: ICONS.horizon(19) },
      { id: 'pulse', label: t('navPulse'), icon: ICONS.pulse(19) }
    ];
    rail.innerHTML = `
      <div class="rail-brand">
        ${ICONS.brand(30)}
        <div>
          <div class="rail-brand-name">${esc(t('brandName'))}</div>
          <div class="rail-brand-tag">${esc(t('brandTag'))}</div>
        </div>
      </div>
      <nav class="rail-nav" aria-label="${esc(t('brandName'))}">
        ${navItems.map(item => `
          <button type="button" class="nav-item ${runtime.activeTab === item.id ? 'active' : ''}" data-tab="${item.id}">
            ${item.icon}<span>${esc(item.label)}</span>
          </button>
        `).join('')}
      </nav>
      <div class="rail-momentum">
        <div class="rail-momentum-top">
          <span>${esc(t('momentum7'))}</span>
          <span>${mom7.active}/${mom7.total}</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${mom7.pct}%;"></div>
        </div>
      </div>
      <div class="rail-actions">
        <button type="button" class="btn btn-primary btn-full" data-rail-guide>${ICONS.guide(17)} ${esc(t('openGuide'))}</button>
        <button type="button" class="btn btn-ghost btn-full" data-rail-rescue>${ICONS.rescue(17)} ${esc(t('openRescue'))}</button>
      </div>
      <div class="rail-footer">
        <div class="segmented">
          <button type="button" class="seg-btn ${lang === 'en' ? 'active' : ''}" data-rail-lang="en">EN</button>
          <button type="button" class="seg-btn ${lang === 'tr' ? 'active' : ''}" data-rail-lang="tr">TR</button>
        </div>
        <button type="button" class="icon-btn" style="width:40px; height:40px;" data-rail-settings aria-label="${esc(t('openSettings'))}">
          ${ICONS.settings(18)}
        </button>
      </div>
    `;
    rail.querySelectorAll('[data-tab]').forEach(btn => btn.addEventListener('click', () => callbacks.switchTab(btn.dataset.tab)));
    rail.querySelector('[data-rail-guide]')?.addEventListener('click', () => callbacks.openGuide());
    rail.querySelector('[data-rail-rescue]')?.addEventListener('click', () => callbacks.openRescue());
    rail.querySelector('[data-rail-settings]')?.addEventListener('click', () => callbacks.openSettings());
    rail.querySelectorAll('[data-rail-lang]').forEach(btn => btn.addEventListener('click', () => {
      runtime.state.preferences.lang = btn.dataset.railLang;
      setLang(btn.dataset.railLang);
      persist();
      renderAll();
    }));
  }

  // Top bar
  const topBar = document.getElementById('top-bar');
  if (topBar) {
    const tabTitle = runtime.activeTab === 'day'
      ? t('navDay')
      : runtime.activeTab === 'horizon'
        ? t('navHorizon')
        : runtime.activeTab === 'pulse'
          ? t('navPulse')
          : (name ? `${getGreeting()}, ${name}` : getGreeting());

    topBar.innerHTML = `
      <div class="brand-mark-row">
        <span style="display:inline-flex; flex-shrink:0;" aria-hidden="true">${ICONS.brand(28)}</span>
        <div class="top-bar-title-group">
          <h1 class="top-greeting">${esc(tabTitle)}</h1>
          <div class="top-meta">
            <span>${esc(formatTodayDate())}</span>
            <span>·</span>
            <span>${esc(formatClock(nowMins()))}</span>
            <span>·</span>
            <span style="color:var(--mint-ink);">${mom7.active}/${mom7.total}</span>
          </div>
        </div>
      </div>
      <div class="top-actions">
        <button type="button" class="icon-btn accent" data-top-guide aria-label="${esc(t('openGuide'))}">${ICONS.guide(19)}</button>
        <button type="button" class="icon-btn" data-top-settings aria-label="${esc(t('openSettings'))}">${ICONS.settings(19)}</button>
      </div>
    `;
    topBar.querySelector('[data-top-guide]')?.addEventListener('click', () => callbacks.openGuide());
    topBar.querySelector('[data-top-settings]')?.addEventListener('click', () => callbacks.openSettings());
  }

  // Mobile bottom navigation
  const bottomNav = document.getElementById('bottom-nav');
  if (bottomNav) {
    bottomNav.setAttribute('aria-label', t('brandName'));
    const tabs = [
      { id: 'now', label: t('navNow'), icon: ICONS.now(20) },
      { id: 'day', label: t('navDay'), icon: ICONS.day(20) },
      { id: 'horizon', label: t('navHorizon'), icon: ICONS.horizon(20) },
      { id: 'pulse', label: t('navPulse'), icon: ICONS.pulse(20) }
    ];
    bottomNav.innerHTML = tabs.map(tb => `
      <button type="button" class="nav-item ${runtime.activeTab === tb.id ? 'active' : ''}" data-tab="${tb.id}">
        ${tb.icon}<span>${esc(tb.label)}</span>
      </button>
    `).join('');
    bottomNav.querySelectorAll('[data-tab]').forEach(btn => btn.addEventListener('click', () => callbacks.switchTab(btn.dataset.tab)));
  }
}

function renderAll() {
  const obHost = document.getElementById('onboarding-host');
  const frame = document.getElementById('app-frame');
  const bottomNav = document.getElementById('bottom-nav');

  if (!runtime.state.preferences.onboardingCompleted) {
    stopHorizonCanvas();
    if (frame) frame.classList.add('hidden');
    if (bottomNav) bottomNav.classList.add('hidden');
    renderOnboarding(obHost, {
      setTheme: applyTheme,
      loadSample: callbacks.loadSample,
      onComplete: () => {
        audio.chime('ignite');
        renderAll();
      }
    });
    return;
  }

  if (obHost) {
    obHost.classList.add('hidden');
    obHost.innerHTML = '';
    document.body.classList.remove('onboarding-active');
  }
  if (frame) frame.classList.remove('hidden');
  if (bottomNav) bottomNav.classList.remove('hidden');

  renderChrome();

  const views = {
    now: document.getElementById('view-now'),
    day: document.getElementById('view-day'),
    horizon: document.getElementById('view-horizon'),
    pulse: document.getElementById('view-pulse')
  };
  views.now?.setAttribute('aria-label', t('navNow'));
  views.day?.setAttribute('aria-label', t('navDay'));
  views.horizon?.setAttribute('aria-label', t('navHorizon'));
  views.pulse?.setAttribute('aria-label', t('navPulse'));

  Object.entries(views).forEach(([k, node]) => {
    if (node) node.classList.toggle('active', k === runtime.activeTab);
  });

  if (runtime.activeTab === 'horizon') {
    renderHorizonView(views.horizon, callbacks);
  } else {
    stopHorizonCanvas();
  }
  if (runtime.activeTab === 'now') renderNowView(views.now, callbacks);
  if (runtime.activeTab === 'day') renderDayView(views.day, callbacks);
  if (runtime.activeTab === 'pulse') renderPulseView(views.pulse);
}

// Escape closes open sheet
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeSheet();
});

// Register Service Worker safely
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Bootstrap
checkDayRollover();
applyTheme(runtime.state.preferences.theme);
renderAll();

// Periodic live clock & NOW divider refresh every 60s
setInterval(() => {
  checkDayRollover();
  if (runtime.state.preferences.onboardingCompleted && !document.hidden) {
    renderChrome();
    if (runtime.activeTab === 'day') renderDayView(document.getElementById('view-day'), callbacks);
  }
}, 60000);
