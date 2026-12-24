import { storage } from './storage.js';
import { setLang } from '../i18n/index.js';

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

export function nowMins() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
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
    version: 1,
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
      soundscape: 'off',
      onboardingCompleted: false
    },
    pillars: [],
    blocks: [],
    history: {},
    frictionLog: [],
    mvdDate: '',
    guideMessages: [],
    aiConfig: {
      provider: 'local',
      model: 'gemini-2.5-flash',
      endpoint: '',
      apiKey: ''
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

  const s = {
    ...def,
    ...raw,
    version: 1,
    profile: { ...def.profile, ...(raw.profile || {}) },
    preferences: { ...def.preferences, ...(raw.preferences || {}) },
    aiConfig: { ...def.aiConfig, ...(raw.aiConfig || {}) },
    metrics: { ...def.metrics, ...(raw.metrics || {}) },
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

  const p1 = {
    id: uid('pil'),
    title: isTr ? 'Kişisel projeyi yayına al' : 'Launch personal studio',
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

  const cur = Math.max(8 * 60, Math.min(18 * 60, Math.floor(nowMins() / 30) * 30));
  const clamp = (m) => Math.max(6 * 60, Math.min(22 * 60 + 30, m));

  s.blocks = [
    {
      id: uid('blk'), title: isTr ? 'Gün ışığı, su ve sakin başlangıç' : 'Morning light, water & calm start',
      startMins: clamp(cur - 150), durationMins: 20, pillar: 'vitality', pillarId: p2.id,
      completed: true, completedAt: new Date(Date.now() - 120 * 60000).toISOString(), isAnchor: true, deferredDate: '', microSteps: []
    },
    {
      id: uid('blk'), title: isTr ? 'Öncelikli proje mimarisi taslağı' : 'Outline flagship project architecture',
      startMins: clamp(cur - 60), durationMins: 45, pillar: 'work', pillarId: p1.id,
      completed: true, completedAt: new Date(Date.now() - 35 * 60000).toISOString(), isAnchor: false, deferredDate: '', microSteps: []
    },
    {
      id: uid('blk'), title: isTr ? 'Açılış sayfası metnini sadeleştir ve yayına hazırla' : 'Draft landing page story & simplify hero copy',
      startMins: clamp(cur + 5), durationMins: 45, pillar: 'work', pillarId: p1.id,
      completed: false, completedAt: '', isAnchor: false, deferredDate: '',
      microSteps: isTr ? [
        { id: uid('ms'), text: 'Dosyayı aç ve yalnızca başlık bölümüne odaklan', done: false },
        { id: uid('ms'), text: 'En fazla 2 cümlelik tek bir taslak yaz', done: false },
        { id: uid('ms'), text: '10 dakikalık sessiz zamanlayıcı başlat', done: false }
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
      id: uid('blk'), title: isTr ? 'Odaklı okuma & not çıkarma' : 'Focused reading & synthesis notes',
      startMins: clamp(cur + 135), durationMins: 30, pillar: 'growth', pillarId: p3.id,
      completed: false, completedAt: '', isAnchor: false, deferredDate: '', microSteps: []
    },
    {
      id: uid('blk'), title: isTr ? 'Yarının 3 önceliğini netleştir' : 'Close loops & choose tomorrow’s top 3',
      startMins: clamp(cur + 195), durationMins: 15, pillar: 'life', pillarId: '',
      completed: false, completedAt: '', isAnchor: true, deferredDate: '', microSteps: []
    }
  ];

  // Seed realistic rolling 30-day momentum history
  const today = new Date();
  for (let i = 1; i <= 42; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const iso = todayISO(d);
    const active = (i % 5 !== 0) && (i % 7 !== 3);
    if (active) {
      const done = 2 + (i % 4);
      s.history[iso] = {
        completed: done,
        planned: done + (i % 2),
        focusMins: 30 + (i % 4) * 25,
        cyclesBroken: i % 4 === 0 ? 1 : 0,
        mvdUsed: i % 9 === 0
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

export function checkDayRollover() {
  const s = runtime.state;
  const iso = todayISO();
  if (!s.lastActiveDate || s.lastActiveDate === iso) return;

  // Promote deferred blocks whose date arrived
  s.blocks.forEach(b => {
    if (b.deferredDate && b.deferredDate <= iso) b.deferredDate = '';
  });

  // Keep only anchor rituals for the fresh day (reset completion), carry over unfinished non-anchor softly to deferred queue
  const freshBlocks = [];
  for (const b of s.blocks) {
    if (b.isAnchor) {
      freshBlocks.push({ ...b, id: uid('blk'), completed: false, completedAt: '', deferredDate: '' });
    } else if (!b.completed && !b.deferredDate) {
      freshBlocks.push({ ...b, deferredDate: iso });
    }
  }
  s.blocks = freshBlocks;
  s.mvdDate = '';
  s.lastActiveDate = iso;
  persist();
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

export function getCapacityMetrics() {
  const s = runtime.state;
  const open = getTodayBlocks().filter(b => !b.completed);
  const plannedMins = open.reduce((sum, b) => sum + (b.durationMins || 30), 0);
  const start = Math.max(s.profile.wakeMins, nowMins());
  let availableMins = s.profile.windDownMins - start;
  if (availableMins < 0) availableMins = 0;

  let status = 'healthy';
  if (plannedMins > availableMins && availableMins > 0) status = 'over';
  else if (availableMins === 0 && plannedMins > 0) status = 'over';
  else if (availableMins > 0 && plannedMins / availableMins > 0.78) status = 'tight';
  return { plannedMins, availableMins, status };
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

export function pickNextActionBlock() {
  const open = getTodayBlocks().filter(b => !b.completed);
  if (!open.length) return null;
  const cur = nowMins();
  const active = [...open].reverse().find(b => b.startMins <= cur && cur - b.startMins <= 90);
  if (active) return active;
  const upcoming = open.find(b => b.startMins >= cur);
  if (upcoming) return upcoming;
  return open[0];
}
