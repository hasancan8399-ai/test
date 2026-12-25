import { storage } from './storage.js';
import { setLang } from '../i18n/index.js';
import { createStarterSocialState, hydrateSocialState } from './adapters/social-adapter.js';

export const PILLARS = ['work', 'vitality', 'growth', 'life'];
export const PILLAR_COLORS = {
  work: 'var(--pillar-work)',
  vitality: 'var(--pillar-vitality)',
  growth: 'var(--pillar-growth)',
  life: 'var(--pillar-life)'
};

export function todayISO(d = new Date()) {
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().split('T')[0];
}

export function isoDaysBetween(fromISO, toISO) {
  if (!fromISO || !toISO) return 0;
  const a = new Date(`${fromISO}T00:00:00`);
  const b = new Date(`${toISO}T00:00:00`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

export function realNowMins() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

export function nowMins(override) {
  if (typeof override === 'number' && Number.isFinite(override)) {
    return ((Math.round(override) % 1440) + 1440) % 1440;
  }
  if (typeof runtime !== 'undefined' && typeof runtime.clockOverrideMins === 'number') {
    return ((Math.round(runtime.clockOverrideMins) % 1440) + 1440) % 1440;
  }
  return realNowMins();
}

export function getGreetingKey(refMins = nowMins()) {
  const m = ((Math.round(refMins) % 1440) + 1440) % 1440;
  if (m >= 300 && m < 720) return 'greetMorning';      // 05:00 - 11:59
  if (m >= 720 && m < 1080) return 'greetAfternoon';   // 12:00 - 17:59
  if (m >= 1080 && m < 1380) return 'greetEvening';    // 18:00 - 22:59
  return 'greetNight';                                 // 23:00 - 04:59
}

export function uid(prefix = 'mv') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function createEmptyState(lang = 'en') {
  return {
    version: 2,
    lastActiveDate: todayISO(),
    profile: {
      name: '',
      wakeMins: 7 * 60 + 30,
      windDownMins: 22 * 60 + 30,
      primaryCycle: 'heavy'
    },
    preferences: {
      lang: lang === 'tr' ? 'tr' : 'en',
      theme: 'dark',
      soundEnabled: true,
      soundMode: 'cinematic',
      soundscape: 'off',
      onboardingCompleted: false
    },
    pillars: [],
    blocks: [],
    history: {},
    frictionLog: [],
    mvdDate: '',
    lastShutdownDate: '',
    tomorrowKeystone: null,
    comebackGrace: {
      active: false,
      daysAway: 0,
      detectedOn: ''
    },
    archivedCount: 0,
    guideMessages: [],
    social: createStarterSocialState(''),
    aiConfig: {
      provider: 'local',
      model: 'gemini-4-hydrogen',
      endpoint: '',
      apiKey: '',
      status: 'untested',
      statusDetail: ''
    },
    metrics: {
      totalFocusMins: 0,
      totalCompleted: 0,
      cyclesBroken: 0
    }
  };
}

export function hydrateState(raw) {
  const def = createEmptyState(raw?.preferences?.lang || 'en');
  if (!raw || typeof raw !== 'object') return def;

  const profile = { ...def.profile, ...(raw.profile || {}) };
  profile.wakeMins = Math.max(4 * 60, Math.min(12 * 60, Number(profile.wakeMins) || 450));
  profile.windDownMins = Math.max(18 * 60, Math.min(23 * 60 + 30, Number(profile.windDownMins) || 1350));

  const preferences = { ...def.preferences, ...(raw.preferences || {}) };
  if (!['cinematic', 'tactile', 'silent'].includes(preferences.soundMode)) {
    preferences.soundMode = preferences.soundEnabled === false ? 'silent' : 'cinematic';
  }
  preferences.soundEnabled = preferences.soundMode !== 'silent';

  const aiConfig = { ...def.aiConfig, ...(raw.aiConfig || {}) };
  if (!aiConfig.model || aiConfig.model === 'gemini-2.5-flash') {
    aiConfig.model = 'gemini-4-hydrogen';
  }

  const s = {
    ...def,
    ...raw,
    version: 2,
    profile,
    preferences,
    aiConfig,
    metrics: { ...def.metrics, ...(raw.metrics || {}) },
    comebackGrace: { ...def.comebackGrace, ...(raw.comebackGrace || {}) },
    archivedCount: Math.max(0, Number(raw.archivedCount) || 0),
    lastShutdownDate: String(raw.lastShutdownDate || ''),
    tomorrowKeystone: raw.tomorrowKeystone && typeof raw.tomorrowKeystone === 'object' && raw.tomorrowKeystone.title
      ? {
          title: String(raw.tomorrowKeystone.title).slice(0, 180),
          pillar: PILLARS.includes(raw.tomorrowKeystone.pillar) ? raw.tomorrowKeystone.pillar : 'work',
          pillarId: String(raw.tomorrowKeystone.pillarId || ''),
          durationMins: Math.max(5, Math.min(180, Number(raw.tomorrowKeystone.durationMins) || 25)),
          forDate: String(raw.tomorrowKeystone.forDate || ''),
          microSteps: Array.isArray(raw.tomorrowKeystone.microSteps) ? raw.tomorrowKeystone.microSteps : []
        }
      : null,
    social: hydrateSocialState(raw.social, profile.name),
    pillars: Array.isArray(raw.pillars) ? raw.pillars.map(p => ({
      id: p.id || uid('pil'),
      title: String(p.title || '').slice(0, 120),
      pillar: PILLARS.includes(p.pillar) ? p.pillar : 'growth',
      targetWeeklyMins: Math.max(30, Number(p.targetWeeklyMins) || 180),
      totalCompletedMins: Math.max(0, Number(p.totalCompletedMins) || 0),
      completedBlocks: Math.max(0, Number(p.completedBlocks) || 0)
    })) : [],
    blocks: Array.isArray(raw.blocks) ? raw.blocks.map(b => ({
      id: b.id || uid('blk'),
      title: String(b.title || '').slice(0, 180),
      startMins: Math.max(0, Math.min(1439, Number(b.startMins) || 540)),
      durationMins: Math.max(5, Math.min(240, Number(b.durationMins) || 30)),
      pillar: PILLARS.includes(b.pillar) ? b.pillar : 'work',
      pillarId: b.pillarId || '',
      completed: !!b.completed,
      completedAt: b.completedAt || '',
      isAnchor: !!b.isAnchor,
      deferredDate: b.deferredDate || '',
      microSteps: Array.isArray(b.microSteps) ? b.microSteps.map(ms => ({
        id: ms.id || uid('ms'),
        text: String(ms.text || ''),
        done: !!ms.done
      })) : []
    })) : [],
    history: raw.history && typeof raw.history === 'object' ? raw.history : {},
    frictionLog: Array.isArray(raw.frictionLog) ? raw.frictionLog.slice(-120) : [],
    guideMessages: Array.isArray(raw.guideMessages) ? raw.guideMessages.slice(-40) : []
  };
  return s;
}

/** Optional rich localized Sample Day for instant exploration. */
export function buildSampleState(lang = 'en') {
  const isTr = lang === 'tr';
  const s = createEmptyState(lang);
  s.preferences.onboardingCompleted = true;
  s.profile.name = isTr ? 'Deniz' : 'Maya';
  s.profile.primaryCycle = 'heavy';
  s.social = createStarterSocialState(s.profile.name);

  const p1 = {
    id: uid('pil'),
    title: isTr ? 'Kişisel projeyi yayına almak' : 'Launch personal studio',
    pillar: 'work',
    targetWeeklyMins: 300,
    totalCompletedMins: 420,
    completedBlocks: 9
  };
  const p2 = {
    id: uid('pil'),
    title: isTr ? 'Haftada 4 gün canlı hareket' : 'Consistent strength & walks',
    pillar: 'vitality',
    targetWeeklyMins: 180,
    totalCompletedMins: 240,
    completedBlocks: 7
  };
  const p3 = {
    id: uid('pil'),
    title: isTr ? 'Derin okuma ve tasarım pratiği' : 'Deep reading & craft study',
    pillar: 'growth',
    targetWeeklyMins: 150,
    totalCompletedMins: 195,
    completedBlocks: 6
  };
  s.pillars = [p1, p2, p3];

  const cur = Math.max(8 * 60, Math.min(18 * 60, Math.floor(realNowMins() / 30) * 30));
  const clamp = (m) => Math.max(6 * 60, Math.min(22 * 60, m));

  s.blocks = [
    {
      id: uid('blk'), title: isTr ? 'Gün ışığı, su ve sakin başlangıç' : 'Morning light, water & calm start',
      startMins: clamp(cur - 150), durationMins: 20, pillar: 'vitality', pillarId: p2.id,
      completed: true, completedAt: new Date(Date.now() - 120 * 60000).toISOString(), isAnchor: true, deferredDate: '', microSteps: []
    },
    {
      id: uid('blk'), title: isTr ? 'Ana proje mimarisi taslağı' : 'Outline flagship project architecture',
      startMins: clamp(cur - 60), durationMins: 45, pillar: 'work', pillarId: p1.id,
      completed: true, completedAt: new Date(Date.now() - 35 * 60000).toISOString(), isAnchor: false, deferredDate: '', microSteps: []
    },
    {
      id: uid('blk'), title: isTr ? 'Açılış sayfası metnini sadeleştir ve yayına hazırla' : 'Draft landing page story & simplify hero copy',
      startMins: clamp(cur + 5), durationMins: 45, pillar: 'work', pillarId: p1.id,
      completed: false, completedAt: '', isAnchor: false, deferredDate: '',
      microSteps: isTr ? [
        { id: uid('ms'), text: 'Taslağı aç ve yalnızca giriş başlığına odaklan', done: false },
        { id: uid('ms'), text: 'Düzeltmeden sadece 2 cümlelik ham metin yaz', done: false },
        { id: uid('ms'), text: '10 dakikalık sessiz odak oturumu başlat', done: false }
      ] : [
        { id: uid('ms'), text: 'Open the draft and scroll only to the headline', done: false },
        { id: uid('ms'), text: 'Write one rough 2-sentence version without editing', done: false },
        { id: uid('ms'), text: 'Start a calm 10-minute focus block', done: false }
      ]
    },
    {
      id: uid('blk'), title: isTr ? 'Tempolu açık hava yürüyüşü' : 'Brisk outdoor reset walk',
      startMins: clamp(cur + 75), durationMins: 30, pillar: 'vitality', pillarId: p2.id,
      completed: false, completedAt: '', isAnchor: true, deferredDate: '', microSteps: []
    },
    {
      id: uid('blk'), title: isTr ? 'Odaklı okuma ve kısa notlar' : 'Focused reading & synthesis notes',
      startMins: clamp(cur + 135), durationMins: 30, pillar: 'growth', pillarId: p3.id,
      completed: false, completedAt: '', isAnchor: false, deferredDate: '', microSteps: []
    },
    {
      id: uid('blk'), title: isTr ? 'Günü kapatıp yarının ilk adımını kilitle' : 'Close loops & lock tomorrow’s keystone',
      startMins: clamp(cur + 195), durationMins: 15, pillar: 'life', pillarId: '',
      completed: false, completedAt: '', isAnchor: true, deferredDate: '', microSteps: []
    }
  ];

  // Seed realistic rolling history with a visible mid-week slump pattern (Wednesdays = day 3)
  const today = new Date();
  for (let i = 1; i <= 42; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const iso = todayISO(d);
    const isSlump = d.getDay() === 3;
    const active = isSlump ? (i % 4 === 0) : (i % 5 !== 0);
    if (active) {
      const done = isSlump ? 1 : (2 + (i % 4));
      s.history[iso] = {
        completed: done,
        planned: done + (i % 2),
        focusMins: isSlump ? 15 : (30 + (i % 4) * 25),
        cyclesBroken: i % 4 === 0 ? 1 : 0,
        mvdUsed: isSlump
      };
    }
  }
  s.history[todayISO()] = { completed: 2, planned: 6, focusMins: 65, cyclesBroken: 1, mvdUsed: false };
  s.frictionLog = [
    { type: 'overwhelmed', at: new Date(Date.now() - 86400000 * 2).toISOString() },
    { type: 'distracted', at: new Date(Date.now() - 86400000 * 4).toISOString() },
    { type: 'overwhelmed', at: new Date(Date.now() - 86400000 * 6).toISOString() },
    { type: 'lowEnergy', at: new Date(Date.now() - 86400000 * 9).toISOString() }
  ];
  s.metrics = { totalFocusMins: 915, totalCompleted: 22, cyclesBroken: 5 };
  return s;
}

export const runtime = {
  state: hydrateState(storage.read()),
  activeTab: 'now',
  dayFilter: 'all',
  horizonDays: 90,
  lastPullForwardDelta: 0,
  constellationPlaying: false,
  selectedStarIndex: 0,
  clockOverrideMins: null,
  snoozedDrift: {},
  editingBlockId: null,
  editingPillarId: null,
  focusBlockId: null,
  selectedMatrixDate: todayISO(),
  guidePendingPlan: null,
  lastDeletedBlock: null,
  onboardingStep: 0,
  onboardingDraft: { name: '', cycle: 'heavy', wakeMins: 450, windDownMins: 1350, goal: '', task: '' },
  timer: {
    running: false,
    paused: false,
    durationMins: 25,
    remainingMs: 25 * 60000,
    totalMs: 25 * 60000,
    endAt: 0,
    intervalId: null
  }
};

setLang(runtime.state.preferences.lang);

export function persist() {
  syncTodayLedger();
  storage.write(runtime.state);
}

export function checkDayRollover(today = todayISO()) {
  const s = runtime.state;
  if (!s.lastActiveDate || s.lastActiveDate === today) return;

  const daysGap = isoDaysBetween(s.lastActiveDate, today);

  // Promote deferred blocks whose date arrived
  s.blocks.forEach(b => {
    if (b.deferredDate && b.deferredDate <= today) b.deferredDate = '';
  });

  // Keep anchors cleanly reset; carry unfinished non-anchor softly to deferred queue
  const freshBlocks = [];
  let unfinishedCount = 0;
  for (const b of s.blocks) {
    if (b.isAnchor) {
      freshBlocks.push({ ...b, id: uid('blk'), completed: false, completedAt: '', deferredDate: '' });
    } else if (!b.completed) {
      unfinishedCount++;
      freshBlocks.push({ ...b, deferredDate: today });
    }
  }
  s.blocks = freshBlocks;

  // Promote locked Tomorrow Keystone into today's Spotlight block
  if (s.tomorrowKeystone && s.tomorrowKeystone.title && (!s.tomorrowKeystone.forDate || s.tomorrowKeystone.forDate <= today)) {
    const k = s.tomorrowKeystone;
    s.blocks.unshift({
      id: uid('blk'),
      title: k.title,
      startMins: Math.max(s.profile.wakeMins, Math.min(22 * 60, Math.ceil(nowMins() / 15) * 15 + 10)),
      durationMins: k.durationMins || 25,
      pillar: k.pillar || 'work',
      pillarId: k.pillarId || '',
      completed: false,
      completedAt: '',
      isAnchor: false,
      deferredDate: '',
      microSteps: Array.isArray(k.microSteps) ? k.microSteps.map(ms => ({ ...ms, id: uid('ms'), done: false })) : []
    });
    s.tomorrowKeystone = null;
  }

  // Trigger Comeback Grace if returning after 2+ inactive days
  if (daysGap >= 2 && (unfinishedCount > 0 || s.metrics.totalCompleted > 0)) {
    s.comebackGrace = { active: true, daysAway: daysGap, detectedOn: today };
  }

  s.mvdDate = '';
  s.lastActiveDate = today;
  persist();
}

export function applyFreshStartReset() {
  const s = runtime.state;
  const keep = [];
  let archived = 0;
  for (const b of s.blocks) {
    if (b.isAnchor) {
      keep.push({ ...b, completed: false, deferredDate: '' });
    } else if (!b.completed) {
      archived++;
    } else {
      keep.push(b);
    }
  }
  s.blocks = keep;
  s.archivedCount = (s.archivedCount || 0) + archived;
  s.comebackGrace = { active: false, daysAway: 0, detectedOn: '' };
  s.metrics.cyclesBroken = (s.metrics.cyclesBroken || 0) + 1;
  const iso = todayISO();
  const prev = s.history[iso] || { completed: 0, planned: 0, focusMins: 0, cyclesBroken: 0, mvdUsed: false };
  s.history[iso] = { ...prev, cyclesBroken: (prev.cyclesBroken || 0) + 1 };
  persist();
  return archived;
}

export function getTodayBlocks() {
  return runtime.state.blocks
    .filter(b => !b.deferredDate)
    .sort((a, b) => a.startMins - b.startMins);
}

export function getDeferredBlocks() {
  return runtime.state.blocks
    .filter(b => !!b.deferredDate)
    .sort((a, b) => a.startMins - b.startMins);
}

export function syncTodayLedger() {
  const s = runtime.state;
  const iso = todayISO();
  const today = getTodayBlocks();
  const completed = today.filter(b => b.completed).length;
  const prev = s.history[iso] || { completed: 0, planned: 0, focusMins: 0, cyclesBroken: 0, mvdUsed: false };
  s.history[iso] = {
    ...prev,
    completed,
    planned: today.length,
    mvdUsed: s.mvdDate === iso
  };
}

/**
 * Dynamic Remaining Capacity Math (FIXED):
 * Subtracts scheduled open block durations from the active wake-to-wind-down window.
 */
export function getCapacityMetrics(refMins = nowMins()) {
  const s = runtime.state;
  const wake = s.profile.wakeMins;
  const wind = s.profile.windDownMins;
  const effectiveWind = wind > wake ? wind : 22 * 60 + 30;
  const m = ((Math.round(refMins) % 1440) + 1440) % 1440;

  let windowStart = wake;
  if (m < wake) windowStart = wake;
  else if (m < effectiveWind) windowStart = m;
  else windowStart = effectiveWind;

  const windowMins = Math.max(0, effectiveWind - windowStart);
  const open = getTodayBlocks().filter(b => !b.completed);
  const plannedMins = open.reduce((sum, b) => sum + (Number(b.durationMins) || 30), 0);
  const freeMins = Math.max(0, windowMins - plannedMins);
  const overMins = Math.max(0, plannedMins - windowMins);
  const loadRatio = windowMins > 0 ? plannedMins / windowMins : (plannedMins > 0 ? 1.2 : 0);

  let status = 'healthy';
  if (plannedMins > windowMins || (windowMins === 0 && plannedMins > 0)) status = 'over';
  else if (loadRatio >= 0.78) status = 'tight';

  const pct = windowMins > 0 ? Math.min(100, Math.round(loadRatio * 100)) : (plannedMins > 0 ? 100 : 0);
  return { plannedMins, windowMins, freeMins, overMins, availableMins: freeMins, pct, status };
}

/**
 * Proactive Anti-Drift detector: surfaces calm help if an open block passed start time by >= 12m.
 */
export function getDriftingBlock(refMins = nowMins()) {
  if (runtime.timer?.running) return null;
  const m = ((Math.round(refMins) % 1440) + 1440) % 1440;
  const open = getTodayBlocks().filter(b => !b.completed);
  const nowTs = Date.now();
  for (const b of open) {
    const overdueMins = m - b.startMins;
    if (overdueMins >= 12 && overdueMins <= 300) {
      const snoozedUntil = runtime.snoozedDrift[b.id] || 0;
      if (nowTs >= snoozedUntil) {
        return { block: b, overdueMins };
      }
    }
  }
  return null;
}

/**
 * Personal Slump Shield analyzer: finds weakest weekday across rolling history.
 */
export function getSlumpAnalysis(refDate = new Date()) {
  const s = runtime.state;
  const totals = Array(7).fill(0);
  const actives = Array(7).fill(0);
  let totalActiveDays = 0;

  for (let i = 1; i <= 42; i++) {
    const d = new Date(refDate);
    d.setDate(refDate.getDate() - i);
    const wd = d.getDay();
    totals[wd]++;
    const rec = s.history[todayISO(d)];
    if (rec && (rec.completed > 0 || rec.focusMins >= 10)) {
      actives[wd]++;
      totalActiveDays++;
    }
  }

  if (totalActiveDays < 4) {
    return { hasData: false, slumpWeekdayIndex: -1, slumpRate: 0, todayIsSlumpDay: false, shieldActiveToday: s.mvdDate === todayISO(refDate) };
  }

  let worstDay = -1;
  let worstRate = 2;
  for (let wd = 0; wd < 7; wd++) {
    if (totals[wd] === 0) continue;
    const rate = actives[wd] / totals[wd];
    if (rate < worstRate) {
      worstRate = rate;
      worstDay = wd;
    }
  }

  return {
    hasData: worstDay >= 0 && worstRate < 0.72,
    slumpWeekdayIndex: worstDay,
    slumpRate: Math.round(worstRate * 100),
    todayIsSlumpDay: worstDay === refDate.getDay() && worstRate < 0.72,
    shieldActiveToday: s.mvdDate === todayISO(refDate)
  };
}

export function activateShieldDay() {
  const s = runtime.state;
  const iso = todayISO();
  s.mvdDate = iso;
  const tmr = new Date();
  tmr.setDate(tmr.getDate() + 1);
  const tmrISO = todayISO(tmr);
  const openNonAnchor = getTodayBlocks().filter(b => !b.completed && !b.isAnchor);
  let deferred = 0;
  openNonAnchor.slice(1).forEach(b => { b.deferredDate = tmrISO; deferred++; });
  s.metrics.cyclesBroken = (s.metrics.cyclesBroken || 0) + 1;
  persist();
  return deferred;
}

export function getRollingMomentum(days = 7) {
  const s = runtime.state;
  const today = new Date();
  let active = 0;
  for (let i = 0; i < days; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const rec = s.history[todayISO(d)];
    if (rec && (rec.completed > 0 || rec.focusMins >= 10)) active++;
  }
  return { active, total: days, pct: Math.round((active / days) * 100) };
}

export function getHorizonChapter() {
  const total = runtime.state.metrics.totalCompleted || 0;
  if (total >= 60) return { num: 5, key: 'chapter5', descKey: 'chapter5Desc', nextAt: null, progress: 1 };
  if (total >= 35) return { num: 4, key: 'chapter4', descKey: 'chapter4Desc', nextAt: 60, progress: (total - 35) / 25 };
  if (total >= 18) return { num: 3, key: 'chapter3', descKey: 'chapter3Desc', nextAt: 35, progress: (total - 18) / 17 };
  if (total >= 6) return { num: 2, key: 'chapter2', descKey: 'chapter2Desc', nextAt: 18, progress: (total - 6) / 12 };
  return { num: 1, key: 'chapter1', descKey: 'chapter1Desc', nextAt: 6, progress: total / 6 };
}

/**
 * Future Fork Trajectory Calculator: compares "The Old Loop" vs "The Morvia Path".
 */
export function getFutureTrajectory(horizonDays = 90) {
  const s = runtime.state;
  const mom7 = getRollingMomentum(7).pct / 100;
  const mom14 = getRollingMomentum(14).pct / 100;
  const todayRec = s.history[todayISO()] || { completed: 0, focusMins: 0 };
  const liveBoost = Math.min(0.25, (todayRec.completed || 0) * 0.06 + (todayRec.focusMins || 0) / 300);

  const morviaPace = Math.max(0.28, Math.min(1.0, (mom7 * 0.55 + mom14 * 0.45) + liveBoost));
  const driftPace = Math.max(0.08, Math.min(0.32, morviaPace * 0.28));

  const primary = s.pillars[0] || null;
  const weeklyTarget = primary ? (primary.targetWeeklyMins || 180) : 180;
  const dailyProjectedMorvia = Math.round((weeklyTarget / 7) * (0.65 + morviaPace * 0.75));
  const dailyProjectedDrift = Math.round((weeklyTarget / 7) * driftPace);

  const morviaHours = Math.round(((dailyProjectedMorvia * horizonDays) / 60) * 10) / 10;
  const driftHours = Math.round(((dailyProjectedDrift * horizonDays) / 60) * 10) / 10;

  const targetMins = weeklyTarget * 13;
  const invested = primary ? (primary.totalCompletedMins || 0) : (s.metrics.totalFocusMins || 0);
  const remainingMins = Math.max(60, targetMins - invested);

  const morviaDaysToGoal = Math.max(7, Math.min(365, Math.round(remainingMins / Math.max(10, dailyProjectedMorvia))));
  const baselineDaysToGoal = Math.max(morviaDaysToGoal + 14, Math.min(540, Math.round(remainingMins / Math.max(6, dailyProjectedDrift))));
  const daysPulledCloserTotal = Math.max(0, baselineDaysToGoal - morviaDaysToGoal);
  const daysPulledCloserToday = Math.max(0, Math.round((todayRec.completed || 0) * 2 + (todayRec.focusMins || 0) / 25));

  const arrival = new Date();
  arrival.setDate(arrival.getDate() + morviaDaysToGoal);

  return {
    horizonDays,
    morviaPace,
    driftPace,
    morviaHours,
    driftHours,
    deltaHours: Math.max(0, Math.round((morviaHours - driftHours) * 10) / 10),
    morviaDaysToGoal,
    daysPulledCloserTotal,
    daysPulledCloserToday,
    arrivalISO: todayISO(arrival),
    primaryTitle: primary ? primary.title : ''
  };
}

export function pickNextActionBlock(refMins = nowMins()) {
  const open = getTodayBlocks().filter(b => !b.completed);
  if (!open.length) return null;
  const cur = ((Math.round(refMins) % 1440) + 1440) % 1440;
  const active = [...open].reverse().find(b => b.startMins <= cur && cur - b.startMins <= 120);
  if (active) return active;
  const upcoming = open.find(b => b.startMins >= cur);
  if (upcoming) return upcoming;
  return open[0];
}

/**
 * Circadian Energy Wave — maps any minute of the day relative to the user's wake/wind-down window.
 */
export function getCircadianPhase(refMins = nowMins()) {
  const s = runtime.state;
  const wake = s.profile.wakeMins;
  const wind = s.profile.windDownMins > wake ? s.profile.windDownMins : 22 * 60 + 30;
  const m = ((Math.round(refMins) % 1440) + 1440) % 1440;
  if (m < wake || m >= wind) return { id: 'calm', labelKey: 'circCalm', score: 0.45 };
  const elapsed = m - wake;
  if (elapsed < 240) return { id: 'peak', labelKey: 'circPeak', score: 1.0 };
  if (elapsed < 450) return { id: 'dip', labelKey: 'circDip', score: 0.58 };
  if (m < wind - 120) return { id: 'secondWind', labelKey: 'circSecondWind', score: 0.86 };
  return { id: 'wind', labelKey: 'circWind', score: 0.50 };
}

export function getCircadianAlignment(refMins = nowMins()) {
  const open = getTodayBlocks().filter(b => !b.completed);
  const deep = open.filter(b => b.pillar === 'work' || b.pillar === 'growth');
  const phase = getCircadianPhase(refMins);
  if (!deep.length) return { alignmentPct: 100, phase, canOptimize: false };

  let aligned = 0;
  for (const b of deep) {
    const bp = getCircadianPhase(b.startMins);
    if (bp.id === 'peak' || bp.id === 'secondWind') aligned++;
  }
  const alignmentPct = Math.round((aligned / deep.length) * 100);
  const movable = deep.filter(b => !b.isAnchor && !['peak', 'secondWind'].includes(getCircadianPhase(b.startMins).id));
  return { alignmentPct, phase, canOptimize: movable.length > 0 };
}

export function alignBlocksToPeakEnergy(refMins = nowMins()) {
  const s = runtime.state;
  const wake = s.profile.wakeMins;
  const wind = s.profile.windDownMins > wake ? s.profile.windDownMins : 22 * 60 + 30;
  const open = getTodayBlocks().filter(b => !b.completed);
  const anchors = open.filter(b => b.isAnchor);
  const deepToMove = open.filter(b => !b.isAnchor && (b.pillar === 'work' || b.pillar === 'growth'));
  if (!deepToMove.length) return 0;

  const occupied = anchors.map(b => [b.startMins, b.startMins + (b.durationMins || 30)]);
  const startBase = Math.max(wake, Math.min(wind - 60, Math.ceil(refMins / 15) * 15 + 10));

  const findPeakSlot = (dur) => {
    for (let cand = startBase; cand + dur <= wind - 120; cand += 15) {
      const p = getCircadianPhase(cand);
      if (p.id !== 'peak' && p.id !== 'secondWind') continue;
      const clash = occupied.find(([a, b]) => cand < b + 10 && cand + dur + 10 > a);
      if (!clash) return cand;
    }
    return -1;
  };

  let moved = 0;
  for (const b of deepToMove) {
    const slot = findPeakSlot(b.durationMins || 30);
    if (slot !== -1) {
      if (b.startMins !== slot) moved++;
      b.startMins = slot;
      occupied.push([slot, slot + (b.durationMins || 30)]);
    } else {
      occupied.push([b.startMins, b.startMins + (b.durationMins || 30)]);
    }
  }
  persist();
  return moved;
}

const STAR_FREQS = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99];

/**
 * Builds interactive star nodes for the Constellation of Proof canvas.
 */
export function buildConstellationNodes(lang = 'en') {
  const s = runtime.state;
  const items = [];

  for (const b of s.blocks) {
    if (b.completed) {
      items.push({
        title: b.title,
        pillar: b.pillar || 'work',
        mins: b.durationMins || 25,
        dateISO: b.completedAt ? b.completedAt.split('T')[0] : todayISO(),
        isGhost: false
      });
    }
  }

  // Pull up to 14 recent active days from history so the constellation feels rich
  const histDates = Object.keys(s.history || {})
    .filter(k => (s.history[k]?.completed || 0) > 0 || (s.history[k]?.focusMins || 0) >= 10)
    .sort()
    .slice(-14);

  const pillarsCycle = ['work', 'vitality', 'growth', 'life'];
  histDates.forEach((iso, idx) => {
    const rec = s.history[iso];
    if (items.length >= 18) return;
    items.push({
      title: lang === 'tr' ? `${rec.completed || 1} tamamlanan adım` : `${rec.completed || 1} completed action(s)`,
      pillar: pillarsCycle[idx % pillarsCycle.length],
      mins: Math.max(15, rec.focusMins || 25),
      dateISO: iso,
      isGhost: false
    });
  });

  if (!items.length) {
    return [0, 1, 2].map(i => ({
      index: i,
      title: '',
      pillar: 'work',
      mins: 0,
      dateISO: todayISO(),
      x: 0.25 + i * 0.25,
      y: i === 1 ? 0.36 : 0.62,
      freqHz: STAR_FREQS[i],
      isGhost: true
    }));
  }

  const n = items.length;
  return items.map((it, i) => {
    const x = n === 1 ? 0.5 : 0.08 + (i / (n - 1)) * 0.84;
    const wave = Math.sin(i * 1.45 + 0.6) * 0.22 + Math.cos(i * 0.72) * 0.08;
    const y = Math.max(0.2, Math.min(0.76, 0.48 + wave));
    return {
      index: i,
      ...it,
      x,
      y,
      freqHz: STAR_FREQS[i % STAR_FREQS.length]
    };
  });
}
