import {
  activateShieldDay,
  alignBlocksToPeakEnergy,
  applyFreshStartReset,
  buildSampleState,
  checkDayRollover,
  esc,
  getGreetingKey,
  getRollingMomentum,
  getTodayBlocks,
  nowMins,
  persist,
  runtime,
  uid
} from './core/state.js';
import { designRealisticDay, parseNaturalInput, recalibrateRemainingDay, sliceIntoMicroSteps } from './core/intelligence.js';
import { socialAdapter } from './core/adapters/social-adapter.js';
import { audio } from './core/audio.js';
import { initLiquidGlassOptics, spawnKineticWave } from './core/kinetics.js';
import { getLang, setLang, syncDocumentMeta, t, formatClock } from './i18n/index.js';
import { ICONS } from './components/icons.js';
import { redrawHorizonOnce, stopHorizonCanvas, triggerHorizonPulse } from './components/horizon-canvas.js';
import { stopConstellationCanvas } from './components/constellation-canvas.js';
import { renderOnboarding } from './components/onboarding.js';
import { renderNowView } from './views/now-view.js';
import { renderDayView } from './views/day-view.js';
import { renderHorizonView } from './views/horizon-view.js';
import { renderCircleView } from './views/circle-view.js';
import { renderPulseView } from './views/pulse-view.js';
import {
  closeSheet,
  openBlockSheet,
  openBrainDumpSheet,
  openCommandPalette,
  openFocusSheet,
  openFutureCardSheet,
  openGuideSheet,
  openPillarSheet,
  openRescueSheet,
  openSettingsSheet,
  openShutdownSheet,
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
  return t(getGreetingKey(nowMins()));
}

function formatTodayDate() {
  const locale = getLang() === 'tr' ? 'tr-TR' : 'en-US';
  return new Intl.DateTimeFormat(locale, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date());
}

const callbacks = {
  onChange: () => renderAll(),
  switchTab: (tab) => {
    const order = ['now', 'day', 'horizon', 'circle', 'pulse'];
    const idx = order.indexOf(tab);
    if (idx === -1) return;
    if (runtime.activeTab !== tab) audio.tabSwitch(idx);
    runtime.activeTab = tab;
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },
  setTheme: (theme) => {
    applyTheme(theme);
    renderChrome();
  },
  cycleTheme: () => {
    const order = ['dark', 'light', 'oled'];
    const cur = order.indexOf(runtime.state.preferences.theme);
    applyTheme(order[(cur + 1) % order.length]);
    renderAll();
  },
  toggleLang: () => {
    const next = getLang() === 'en' ? 'tr' : 'en';
    runtime.state.preferences.lang = next;
    setLang(next);
    persist();
    renderAll();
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
  toggleBlock: (blockId, evt = null) => {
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
      audio.milestone('complete');
      spawnKineticWave(evt?.clientX, evt?.clientY, 'mint');
      triggerHorizonPulse();
      const openLeft = getTodayBlocks().filter(x => !x.completed).length;
      showToast(openLeft === 0 ? t('allDoneToast') : t('pulledCloserToast', { days: 2 }));
    } else {
      runtime.state.metrics.totalCompleted = Math.max(0, (runtime.state.metrics.totalCompleted || 0) - 1);
      if (b.pillarId) {
        const pil = runtime.state.pillars.find(p => p.id === b.pillarId);
        if (pil) {
          pil.completedBlocks = Math.max(0, (pil.completedBlocks || 0) - 1);
          pil.totalCompletedMins = Math.max(0, (pil.totalCompletedMins || 0) - (b.durationMins || 30));
        }
      }
      audio.tap();
    }
    persist();
    renderAll();
  },
  toggleMicro: (blockId, microId, stepIdx = 0) => {
    const b = runtime.state.blocks.find(x => x.id === blockId);
    const ms = b?.microSteps?.find(x => x.id === microId);
    if (!ms) return;
    ms.done = !ms.done;
    if (ms.done) audio.microStep(stepIdx);
    else audio.toggle(false);
    persist();
    renderAll();
  },
  alignDayToPeak: () => {
    const moved = alignBlocksToPeakEnergy();
    audio.milestone('nudge');
    renderAll();
    showToast(t('circAlignedToast', { count: Math.max(1, moved) }));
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
      microSteps: sliceIntoMicroSteps(parsed.title, getLang()).map(text => ({ id: uid('ms'), text, done: false }))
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
  shiftBlockForward: (blockId, deltaMins = 30) => {
    const b = runtime.state.blocks.find(x => x.id === blockId);
    if (!b) return;
    b.startMins = Math.min(23 * 60 + 30, Math.max(nowMins() + deltaMins, b.startMins + deltaMins));
    persist();
    audio.chime('tap');
    renderAll();
    showToast(t('antiDriftShiftedToast'));
  },
  snoozeDrift: (blockId) => {
    runtime.snoozedDrift[blockId] = Date.now() + 30 * 60000;
    renderAll();
  },
  freshStartReset: () => {
    const archived = applyFreshStartReset();
    audio.chime('seal');
    renderAll();
    showToast(t('comebackDoneToast', { count: archived }));
  },
  activateShield: () => {
    const moved = activateShieldDay();
    audio.chime('seal');
    renderAll();
    showToast(t('slumpToast', { count: moved }));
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
  acceptPendingInvite: () => {
    const pending = runtime.state.social?.pendingInvite;
    if (!pending) return;
    const f = socialAdapter.acceptInviteOrDuel(runtime.state, pending);
    persist();
    audio.chime('pullForward');
    runtime.activeTab = 'circle';
    renderAll();
    if (f) showToast(t('inviteAcceptedToast', { name: f.name }));
  },
  dismissPendingInvite: () => {
    if (runtime.state.social) runtime.state.social.pendingInvite = null;
    persist();
    renderAll();
  },
  copyShareLink: async (kind) => {
    const url = kind === 'duel'
      ? socialAdapter.createDuelUrl(window.location.href, runtime.state)
      : socialAdapter.createInviteUrl(window.location.href, runtime.state);
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
    } catch {}
    audio.chime('nudge');
    showToast(t('circleLinkCopied'));
  },
  addCircleFriend: (raw) => {
    const f = socialAdapter.addFriendByInput(runtime.state, raw);
    if (!f) return;
    persist();
    audio.chime('nudge');
    renderAll();
    showToast(t('circleAddedToast', { name: f.name }));
  },
  sendCircleNudge: (friendId, kind) => {
    const f = socialAdapter.sendNudge(runtime.state, friendId);
    if (!f) return;
    persist();
    audio.chime('nudge');
    showToast(t('circleNudgedToast', { name: f.name, kind }));
  },
  startCircleDuel: (friendId) => {
    const duel = socialAdapter.startDuel(runtime.state, friendId);
    if (!duel) return;
    persist();
    audio.chime('ignite');
    renderAll();
    showToast(t('circleDuelStartedToast', { name: duel.opponentName }));
  },
  openBlockSheet: (id) => openBlockSheet(id, callbacks),
  openFocus: (id, mins = null) => openFocusSheet(id, mins, callbacks),
  openRescue: () => openRescueSheet(callbacks),
  openGuide: () => openGuideSheet(callbacks),
  openPillarSheet: (id) => openPillarSheet(id, callbacks),
  openSettings: () => openSettingsSheet(callbacks),
  openBrainDump: () => openBrainDumpSheet(callbacks),
  openShutdown: () => openShutdownSheet(callbacks),
  openFutureCard: () => openFutureCardSheet(),
  openCommandPalette: () => openCommandPalette(callbacks)
};

function renderChrome() {
  const s = runtime.state;
  const lang = getLang();
  const mom7 = getRollingMomentum(7);
  const name = s.profile.name?.trim();

  const navItems = [
    { id: 'now', label: t('navNow'), icon: ICONS.now(19) },
    { id: 'day', label: t('navDay'), icon: ICONS.day(19) },
    { id: 'horizon', label: t('navHorizon'), icon: ICONS.horizon(19) },
    { id: 'circle', label: t('navCircle'), icon: ICONS.circle(19) },
    { id: 'pulse', label: t('navPulse'), icon: ICONS.pulse(19) }
  ];

  // Desktop left rail
  const rail = document.getElementById('desktop-rail');
  if (rail) {
    rail.setAttribute('aria-label', t('brandName'));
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
        <button type="button" class="rail-cmdk" data-rail-cmdk>
          <span style="display:inline-flex; align-items:center; gap:6px;">${ICONS.command(14)} ${esc(t('openCmdK'))}</span>
          <kbd>Ctrl K</kbd>
        </button>
      </div>
      <div class="rail-footer">
        <div class="segmented">
          <button type="button" class="seg-btn ${lang === 'en' ? 'active' : ''}" data-rail-lang="en">EN</button>
          <button type="button" class="seg-btn ${lang === 'tr' ? 'active' : ''}" data-rail-lang="tr">TR</button>
        </div>
        <div style="display:flex; gap:6px;">
          <button type="button" class="icon-btn" style="width:40px; height:40px;" data-rail-sound aria-label="${esc(t('soundModeLabel'))}: ${esc(s.preferences.soundMode === 'silent' ? t('soundSilent') : s.preferences.soundMode === 'tactile' ? t('soundTactile') : t('soundCinematic'))}" title="${esc(t('soundModeLabel'))}: ${esc(s.preferences.soundMode === 'silent' ? t('soundSilent') : s.preferences.soundMode === 'tactile' ? t('soundTactile') : t('soundCinematic'))}">
            ${s.preferences.soundMode === 'silent' ? ICONS.mute(17) : ICONS.volume(17)}
          </button>
          <button type="button" class="icon-btn" style="width:40px; height:40px;" data-rail-settings aria-label="${esc(t('openSettings'))}">
            ${ICONS.settings(18)}
          </button>
        </div>
      </div>
    `;
    rail.querySelectorAll('[data-tab]').forEach(btn => btn.addEventListener('click', () => callbacks.switchTab(btn.dataset.tab)));
    rail.querySelector('[data-rail-guide]')?.addEventListener('click', () => callbacks.openGuide());
    rail.querySelector('[data-rail-rescue]')?.addEventListener('click', () => callbacks.openRescue());
    rail.querySelector('[data-rail-cmdk]')?.addEventListener('click', () => callbacks.openCommandPalette());
    rail.querySelector('[data-rail-sound]')?.addEventListener('click', () => {
      const order = ['cinematic', 'tactile', 'silent'];
      const cur = order.indexOf(runtime.state.preferences.soundMode || 'cinematic');
      const next = order[(cur + 1) % order.length];
      runtime.state.preferences.soundMode = next;
      runtime.state.preferences.soundEnabled = next !== 'silent';
      persist();
      if (next !== 'silent') audio.toggle(true);
      renderChrome();
    });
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
        : runtime.activeTab === 'circle'
          ? t('navCircle')
          : runtime.activeTab === 'pulse'
            ? t('navPulse')
            : (name ? `${getGreeting()}, ${name}` : getGreeting());

    topBar.innerHTML = `
      <div class="brand-mark-row">
        <span class="top-brand-badge" aria-hidden="true">${ICONS.brand(28)}</span>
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

  // Mobile 5-tab bottom navigation
  const bottomNav = document.getElementById('bottom-nav');
  if (bottomNav) {
    bottomNav.setAttribute('aria-label', t('brandName'));
    bottomNav.innerHTML = navItems.map(tb => `
      <button type="button" class="nav-item ${runtime.activeTab === tb.id ? 'active' : ''}" data-tab="${tb.id}">
        ${tb.icon}<span>${esc(tb.label)}</span>
      </button>
    `).join('');
    bottomNav.querySelectorAll('[data-tab]').forEach(btn => btn.addEventListener('click', () => callbacks.switchTab(btn.dataset.tab)));
  }
}

let lastActiveTab = runtime.activeTab;

function renderAll() {
  syncDocumentMeta();
  const routeChanged = runtime.activeTab !== lastActiveTab;
  const prevScrollY = window.scrollY;
  lastActiveTab = runtime.activeTab;

  const obHost = document.getElementById('onboarding-host');
  const frame = document.getElementById('app-frame');
  const bottomNav = document.getElementById('bottom-nav');

  if (!runtime.state.preferences.onboardingCompleted) {
    stopHorizonCanvas();
    stopConstellationCanvas();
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
    circle: document.getElementById('view-circle'),
    pulse: document.getElementById('view-pulse')
  };
  views.now?.setAttribute('aria-label', t('navNow'));
  views.day?.setAttribute('aria-label', t('navDay'));
  views.horizon?.setAttribute('aria-label', t('navHorizon'));
  views.circle?.setAttribute('aria-label', t('navCircle'));
  views.pulse?.setAttribute('aria-label', t('navPulse'));

  Object.entries(views).forEach(([k, node]) => {
    if (!node) return;
    const isTarget = k === runtime.activeTab;
    node.classList.toggle('active', isTarget);
    if (!isTarget) {
      node.classList.remove('route-transition');
    } else if (routeChanged) {
      node.classList.remove('route-transition');
      void node.offsetWidth;
      node.classList.add('route-transition');
      node.addEventListener('animationend', () => node.classList.remove('route-transition'), { once: true });
    }
  });

  if (runtime.activeTab === 'horizon') {
    renderHorizonView(views.horizon, callbacks);
  } else {
    stopHorizonCanvas();
  }
  if (runtime.activeTab === 'pulse') {
    renderPulseView(views.pulse);
  } else {
    stopConstellationCanvas();
  }
  if (runtime.activeTab === 'now') renderNowView(views.now, callbacks);
  if (runtime.activeTab === 'day') renderDayView(views.day, callbacks);
  if (runtime.activeTab === 'circle') renderCircleView(views.circle, callbacks);

  if (!routeChanged && prevScrollY > 0) {
    window.scrollTo({ top: prevScrollY, behavior: 'instant' });
  }
}

// Universal capture-phase Escape dismissal (works even inside focused Cmd+K / textarea inputs)
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const bd = document.getElementById('sheet-backdrop');
    if (bd?.classList.contains('open')) {
      e.preventDefault();
      e.stopPropagation();
      closeSheet();
    }
  }
}, true);

// Global keyboard shortcuts (Power-user Desktop polish)
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (runtime.state.preferences.onboardingCompleted) callbacks.openCommandPalette();
    return;
  }
  const tag = (e.target?.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || !runtime.state.preferences.onboardingCompleted) return;
  if (document.body.classList.contains('sheet-open') || e.metaKey || e.ctrlKey || e.altKey) return;

  const k = e.key.toLowerCase();
  if (k === 'n') callbacks.openBlockSheet(null);
  else if (k === 'f') callbacks.openFocus(null);
  else if (k === 'r') callbacks.openRescue();
  else if (k === 'b') callbacks.openBrainDump();
  else if (k === 'e') callbacks.openShutdown();
  else if (k === 'g') callbacks.openGuide();
});

// Parse incoming viral invite / duel deep-links safely on startup
const incomingLink = socialAdapter.parseIncomingDeepLink(window.location.search);
if (incomingLink) {
  if (runtime.state.social) runtime.state.social.pendingInvite = incomingLink;
  persist();
  try {
    const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
    window.history.replaceState({}, '', cleanUrl);
  } catch {}
}

// Register Service Worker safely
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Bootstrap
checkDayRollover();
initLiquidGlassOptics();
applyTheme(runtime.state.preferences.theme);
renderAll();

// Periodic live clock, NOW divider, and Anti-Drift refresh every 60s
setInterval(() => {
  checkDayRollover();
  if (runtime.state.preferences.onboardingCompleted && !document.hidden) {
    renderChrome();
    if (runtime.activeTab === 'day') renderDayView(document.getElementById('view-day'), callbacks);
    if (runtime.activeTab === 'now') renderNowView(document.getElementById('view-now'), callbacks);
  }
}, 60000);
