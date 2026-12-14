export const DB_KEY = 'life_center_ai_v13_ultimate';
export const PREV_KEYS = ['life_center_ai_v12_ultimate', 'life_center_ai_v10_ultimate'];
export const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
export const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];

export const PREMIUM_BGS = [
  { id: 'bg_cosmic', name: 'Kozmik Siyah', cost: 0, swatch: 'linear-gradient(135deg, #1a1f3d, #05060b)', css: 'radial-gradient(circle at 50% -18%, #1a1f3d 0%, #05060b 78%)' },
  { id: 'bg_oled', name: 'OLED Zifiri', cost: 0, swatch: 'linear-gradient(135deg, #11131a, #000000)', css: 'linear-gradient(#000000, #000000)' },
  { id: 'bg_aurora', name: 'Aurora Mor', cost: 60, swatch: 'linear-gradient(135deg, #6d28d9, #1a0038)', css: 'radial-gradient(circle at 12% 0%, #3a006e 0%, transparent 52%), radial-gradient(circle at 88% 100%, #1a0038 0%, #05060b 100%)' },
  { id: 'bg_ocean', name: 'Gece Okyanusu', cost: 60, swatch: 'linear-gradient(135deg, #0284c7, #001833)', css: 'radial-gradient(circle at 82% 0%, #00356b 0%, transparent 52%), radial-gradient(circle at 18% 100%, #001833 0%, #05060b 100%)' },
  { id: 'bg_mars', name: 'Mars Kızılı', cost: 80, swatch: 'linear-gradient(135deg, #c2410c, #240800)', css: 'radial-gradient(circle at 50% 0%, #611d00 0%, transparent 52%), radial-gradient(circle at 50% 100%, #240800 0%, #05060b 100%)' },
  { id: 'bg_emerald', name: 'Zümrüt Ormanı', cost: 80, swatch: 'linear-gradient(135deg, #059669, #001f0d)', css: 'radial-gradient(circle at 0% 50%, #004720 0%, transparent 52%), radial-gradient(circle at 100% 50%, #001f0d 0%, #05060b 100%)' }
];

export const BIOMES = [
  { id: 'classic', name: 'Klasik Orman', icon: '🌲', swatch: 'linear-gradient(135deg, #22c55e, #15803d)', cost: 0 },
  { id: 'sakura', name: 'Kiraz Çiçeği', icon: '🌸', swatch: 'linear-gradient(135deg, #f472b6, #db2777)', cost: 120 },
  { id: 'crystal', name: 'Kristal Biyom', icon: '💎', swatch: 'linear-gradient(135deg, #2dd4bf, #0d9488)', cost: 200 }
];

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function todayISO(d = new Date()) {
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().split('T')[0];
}

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/* INDEXEDDB VOICE CAPSULE STORAGE */
export const VoiceVault = {
  open() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error('IndexedDB desteklenmiyor'));
      const req = indexedDB.open('lifeos_voice_vault', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('clips');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  },
  async saveBlob(blob) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const tx = db.transaction('clips', 'readwrite');
      tx.objectStore('clips').put(blob, 'latest_capsule');
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  },
  async loadBlob() {
    const db = await this.open();
    return new Promise((res, rej) => {
      const tx = db.transaction('clips', 'readonly');
      const req = tx.objectStore('clips').get('latest_capsule');
      req.onsuccess = () => res(req.result || null);
      req.onerror = () => rej(req.error);
    });
  }
};

export function createDefaultState() {
  const today = todayISO();
  return {
    version: 15,
    onboardingDone: false,
    firstUseDate: today,
    userProfile: {
      name: '', age: '', height: '', weight: '',
      wake: '07:30', sleep: '23:30', work: '', peak: '09:00 - 13:00',
      triggers: '', diet: '', goal: 'İstikrarlı Disiplin',
      tone: 'strategic'
    },
    climateOverride: 'auto',
    theme: 'dark',
    bgIndex: 0,
    activeBiome: 'classic',
    unlockedItems: ['bg_cosmic', 'bg_oled', 'classic'],
    soundEnabled: true,
    geminiKey: '',
    geminiModel: DEFAULT_MODEL,
    lastFinishedDate: today,
    lastEmergencyDate: '',
    emergencyPenaltyAppliedDate: '',
    dismissedNudgeDate: '',
    hasVoiceCapsule: false,
    schedule: [],
    userDefaultSchedule: [],
    pomoCount: 0,
    pomoGoal: 4,
    pomoWorkMins: 25,
    pomoBreakMins: 5,
    water: 0,
    waterGoal: 8,
    inputs: { w: '', in: '', out: '' },
    stats: {
      pomoStreak: 0, days: 0, coin: 0, freeze: 0,
      totalDpEarned: 0, totalDpSpent: 0, bossesDefeated: 0
    },
    stockHistory: [
      { date: today, open: 100, close: 100, high: 102, low: 99 }
    ],
    lastSeedPct: 0,
    forestEntities: [],
    history: [],
    dailyLogMap: {},
    delayLogs: [],
    storeSpendLog: [],
    activeCoupons: [],
    recentTaskCompletions: [],
    globalNotes: [],
    chatHistory: [],
    chatDisplay: [],
    customTypes: [
      { id: 'diger', label: 'Diğer', color: '#0A84FF' },
      { id: 'is', label: 'İş', color: '#BF5AF2' },
      { id: 'saglik', label: 'Sağlık', color: '#FF9F0A' },
      { id: 'ders', label: 'Gelişim', color: '#30D158' },
      { id: 'namaz', label: 'Maneviyat', color: '#FF453A' }
    ],
    customRewards: [
      { id: 'rw_social', name: '30dk Sosyal Medya', icon: '📱', price: 20, builtIn: true },
      { id: 'rw_game', name: '1 Saat Oyun', icon: '🎮', price: 40, builtIn: true },
      { id: 'rw_tv', name: '1 Bölüm Dizi/Film', icon: '🎬', price: 50, builtIn: true }
    ]
  };
}

export function hydrateState(parsed, isExistingInstall = true) {
  const def = createDefaultState();
  const s = { ...def, ...(parsed || {}) };
  s.userProfile = { ...def.userProfile, ...(parsed?.userProfile || {}) };
  s.stats = { ...def.stats, ...(parsed?.stats || {}) };
  s.inputs = { ...def.inputs, ...(parsed?.inputs || {}) };
  s.onboardingDone = parsed?.onboardingDone !== undefined ? !!parsed.onboardingDone : isExistingInstall;

  if (!s.firstUseDate) s.firstUseDate = todayISO();
  if (!Array.isArray(s.schedule)) s.schedule = [];
  s.schedule = s.schedule.map(t => ({
    id: t.id || uid('tsk'),
    time: t.time || '12:00',
    desc: t.desc || '',
    type: t.type || t.tag || 'diger',
    locked: !!t.locked,
    isRoutine: !!t.isRoutine,
    completed: !!t.completed,
    dpAwarded: Number(t.dpAwarded) || 0,
    daysCarried: Number(t.daysCarried) || 0,
    isBoss: !!t.isBoss,
    bossHp: t.bossHp !== undefined ? Number(t.bossHp) : 100,
    originalTime: t.originalTime || t.time || '12:00',
    subtasks: Array.isArray(t.subtasks) ? t.subtasks : [],
    expanded: !!t.expanded
  }));

  if (!Array.isArray(s.customTypes) || !s.customTypes.length) s.customTypes = def.customTypes;
  if (!Array.isArray(s.customRewards) || !s.customRewards.length) s.customRewards = def.customRewards;
  if (!Array.isArray(s.unlockedItems)) s.unlockedItems = def.unlockedItems;
  if (!Array.isArray(s.stockHistory) || !s.stockHistory.length) s.stockHistory = def.stockHistory;
  if (!Array.isArray(s.activeCoupons)) s.activeCoupons = [];
  if (!Array.isArray(s.forestEntities)) s.forestEntities = [];
  if (!Array.isArray(s.globalNotes)) s.globalNotes = [];
  if (!Array.isArray(s.chatHistory)) s.chatHistory = [];
  if (!Array.isArray(s.chatDisplay)) s.chatDisplay = [];

  // Clean up any stuck "thinking" bubble from interrupted reloads and cap history
  s.chatDisplay = s.chatDisplay
    .filter(m => m && m.text !== 'Jarvis düşünüyor... 🧠')
    .slice(-40);
  s.chatHistory = s.chatHistory.slice(-20);

  if (!s.geminiModel) s.geminiModel = DEFAULT_MODEL;
  return s;
}

export function loadState() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) return hydrateState(JSON.parse(raw), true);
    for (const key of PREV_KEYS) {
      const oldRaw = localStorage.getItem(key);
      if (oldRaw) {
        const migrated = hydrateState(JSON.parse(oldRaw), true);
        localStorage.setItem(DB_KEY, JSON.stringify(migrated));
        return migrated;
      }
    }
  } catch (e) {}
  return createDefaultState();
}

export const store = {
  state: loadState(),
  currentTab: 'focus',
  currentFilter: 'all',
  editingCatId: null,
  editingNoteId: null,
  editingTaskId: null,
  activeFocusTaskId: null,
  attachedImage: null,
  micRec: null,
  isRecording: false,
  mediaRecorder: null,
  pendingApproval: null,
  calibrationStep: -1,
  onboardingStep: 0,
  lastDeletedTask: null,
  toastTimer: null,
  pomoTimer: {
    running: false,
    paused: false,
    isWork: true,
    endTime: 0,
    remainingMs: 25 * 60000,
    totalMs: 25 * 60000,
    intervalId: null
  }
};

export function saveState(s = store.state) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(s));
  } catch (e) {}
}
