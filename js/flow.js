import { store, esc, todayISO, uid, saveState } from './state.js?v=16';
import { SoundEngine } from './audio.js?v=16';
import { getNeuroMultiplier, computeMetrics } from './economy.js?v=16';
import { ICONS } from './icons.js?v=16';
import {
  showToast, spawnDpFloat, burstConfetti, showConfirm, sendNotification,
  openCategoryModal, openEditNoteModal, openVoiceCapsuleModal
} from './ui.js?v=16';

let renderCallback = null;
let tabSwitchCallback = null;

export function setFlowCallbacks({ onRender, onSwitchTab }) {
  renderCallback = onRender;
  tabSwitchCallback = onSwitchTab;
}

function triggerRender(opts = { allowDropAnimation: false }) {
  if (renderCallback) renderCallback(opts);
}

/** Sadece "Rutin" işaretli görevleri ertesi güne şablon olarak saklar (tek seferlik ve Jarvis planları kopyalanmaz). */
export function sortSchedule() {
  const s = store.state;
  s.schedule.sort((a, b) => (a.time || '24:00').localeCompare(b.time || '24:00'));
  s.userDefaultSchedule = JSON.parse(JSON.stringify(s.schedule.filter(t => t.isRoutine && !t.isBoss)));
}

/* DAY ROLLOVER + BOSS EVOLUTION + FROZEN TREES */
export function checkDayRollover() {
  const s = store.state;
  const iso = todayISO();
  if (s.lastFinishedDate && s.lastFinishedDate !== iso) {
    const m = computeMetrics();
    let streakBroken = false;
    if (m.globalPct >= 20) {
      s.stats.days += 1;
    } else if (s.stats.freeze > 0) {
      s.stats.freeze -= 1;
      showToast('Seri Dondurucu Kalkanı ormanını donmaktan kurtardı!');
    } else {
      if (s.stats.days > 0 || s.forestEntities.some(e => !e.harvested)) streakBroken = true;
      s.stats.days = 0;
    }

    s.history.unshift({
      date: s.lastFinishedDate,
      weight: s.inputs.w || '-',
      calIn: s.inputs.in || '-',
      calOut: s.inputs.out || '-',
      pomo: s.pomoCount,
      water: s.water,
      pct: m.globalPct
    });
    if (s.history.length > 120) s.history.pop();

    const unfinished = s.schedule.filter(t => !t.completed).map(t => {
      const carried = (t.daysCarried || 0) + 1;
      return {
        ...t,
        daysCarried: carried,
        isBoss: t.isBoss || carried >= 2,
        bossHp: t.isBoss ? t.bossHp : 100
      };
    });

    const baseRoutine = (s.userDefaultSchedule || []).filter(t => t.isRoutine !== false).map(t => ({
      ...t,
      id: uid('tsk'),
      isRoutine: true,
      completed: false,
      dpAwarded: 0,
      daysCarried: 0,
      isBoss: false,
      bossHp: 100,
      subtasks: (t.subtasks || []).map(st => ({ ...st, completed: false }))
    }));

    const bosses = unfinished.filter(u => u.isBoss);
    s.schedule = [...bosses, ...baseRoutine.filter(b => !bosses.some(x => x.desc === b.desc))];

    if (streakBroken) {
      s.forestEntities.forEach(e => { if (!e.harvested) e.frozen = true; });
    } else {
      s.forestEntities = s.forestEntities.filter(e => !e.harvested);
    }

    s.pomoCount = 0;
    s.water = 0;
    s.inputs.in = '';
    s.inputs.out = '';
    s.lastSeedPct = 0;
    s.dismissedNudgeDate = '';
    s.lastFinishedDate = iso;
    saveState();
  }
}

export function promoteDueNotes() {
  const s = store.state;
  const iso = todayISO();
  const due = s.globalNotes.filter(n => n.date && n.date <= iso);
  if (!due.length) return;
  due.forEach(n => {
    s.schedule.push({
      id: uid('tsk'),
      time: n.time || '12:00',
      desc: n.desc,
      type: n.type || 'diger',
      locked: false,
      isRoutine: false,
      completed: false,
      dpAwarded: 0,
      daysCarried: 0,
      isBoss: false,
      bossHp: 100,
      originalTime: n.time || '12:00',
      subtasks: [],
      expanded: false
    });
  });
  s.globalNotes = s.globalNotes.filter(n => !n.date || n.date > iso);
  sortSchedule();
  saveState();
}

/* SHADOW TWIN */
export function renderShadowTwin(globalPct) {
  const s = store.state;
  const pastPcts = Object.entries(s.dailyLogMap || {})
    .filter(([d]) => d !== todayISO())
    .map(([, v]) => v.pct || 0);
  const bestPct = pastPcts.length ? Math.max(...pastPcts, 40) : 60;
  const now = new Date();
  const [wh, wm] = (s.userProfile.wake || '07:30').split(':').map(Number);
  const [sh, sm] = (s.userProfile.sleep || '23:30').split(':').map(Number);
  const curM = now.getHours() * 60 + now.getMinutes();
  const startM = wh * 60 + wm;
  let endM = sh * 60 + sm;
  if (endM <= startM) endM += 1440;
  const dayFraction = Math.max(0, Math.min(1, (curM - startM) / Math.max(60, endM - startM)));
  const twinNow = Math.round(bestPct * dayFraction);

  document.getElementById('twinRefLabel').textContent = pastPcts.length ? `(Rekor: %${bestPct})` : '(Hedef Eğri)';
  document.getElementById('twinScoreText').textContent = `Sen %${globalPct} · İkiz %${twinNow}`;
  document.getElementById('twinFillMe').style.width = `${globalPct}%`;
  document.getElementById('twinGhostDot').style.left = `${twinNow}%`;
}

/* BOSS FIGHT */
export function strikeBoss(taskId, dmg, x, y) {
  const s = store.state;
  const boss = s.schedule.find(t => t.id === taskId);
  if (!boss || boss.completed) return;
  boss.bossHp = Math.max(0, (boss.bossHp ?? 100) - dmg);
  SoundEngine.play('hit');
  document.body.classList.add('screen-shake');
  setTimeout(() => document.body.classList.remove('screen-shake'), 380);
  spawnDpFloat(x || window.innerWidth / 2, y || 240, `-${dmg} HP`, '#FF453A');

  if (boss.bossHp <= 0) {
    boss.completed = true;
    boss.dpAwarded = 50;
    s.stats.coin += 50;
    s.stats.totalDpEarned += 50;
    s.stats.bossesDefeated = (s.stats.bossesDefeated || 0) + 1;
    SoundEngine.play('purchase');
    burstConfetti(x, y);
    saveState();
    triggerRender({ allowDropAnimation: true });
    showToast('Boss devrildi! +50 DP ve Ormana Zafer Anıtı dikildi.');
    if (!s.hasVoiceCapsule) {
      setTimeout(() => openVoiceCapsuleModal('Az önce büyük bir Boss devirdin! Bu zafer enerjini 15 saniyelik ses kaydıyla geleceğe sakla:'), 900);
    }
  } else {
    saveState();
    triggerRender({ allowDropAnimation: false });
  }
}

export function renderFocusBoss() {
  const host = document.getElementById('focusBossHost');
  const boss = store.state.schedule.find(t => t.isBoss && !t.completed);
  if (!boss) { host.innerHTML = ''; return; }
  host.innerHTML = `
    <div class="boss-card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <div>
          <div style="font-size:0.68rem;font-weight:900;color:#ff8fa3;letter-spacing:0.8px;">AKTİF ERTELEME BOSS'U</div>
          <div style="font-size:0.98rem;font-weight:800;margin-top:2px;">${esc(boss.desc)}</div>
        </div>
        <span style="font-size:0.84rem;font-weight:900;color:var(--gold);">${boss.bossHp} / 100 HP</span>
      </div>
      <div class="boss-hp-track"><div class="boss-hp-fill" style="width:${boss.bossHp}%;"></div></div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <span style="font-size:0.74rem;color:var(--text-muted);">Her 5-10 dk ilerlemede darbe vur! Ödül: +50 DP &amp; Anıt</span>
        <button class="btn btn-danger btn-sm" id="strikeBossBtn">${ICONS.sword(15)} Darbe Vur (-25 HP)</button>
      </div>
    </div>
  `;
  document.getElementById('strikeBossBtn').addEventListener('click', (ev) => strikeBoss(boss.id, 25, ev.clientX, ev.clientY));
}

/* GENTLE DISMISSIBLE NUDGE (ZERO DP PENALTY, BUGÜN ONLY) */
export function checkScarcityEmergency() {
  const s = store.state;
  const banner = document.getElementById('emergencyBanner');
  if (!banner) return;
  const iso = todayISO();
  if (s.dismissedNudgeDate === iso) {
    banner.classList.remove('visible');
    return;
  }

  const now = new Date();
  const curMins = now.getHours() * 60 + now.getMinutes();
  const missedCount = s.schedule.filter(t => {
    if (t.completed || !t.time) return false;
    const [h, m] = t.time.split(':').map(Number);
    return (h * 60 + m) + 30 < curMins;
  }).length;
  const { globalPct } = computeMetrics();
  const isUrgent = (now.getHours() >= 14 && globalPct === 0 && s.schedule.length > 0) || missedCount >= 2;

  if (!isUrgent) {
    banner.classList.remove('visible');
    return;
  }

  document.getElementById('emergencyText').textContent = missedCount >= 2
    ? `${missedCount} görev saatini geçti. Kalan saatlere göre yeniden dengeleyelim mi?`
    : 'Günün ilk adımı için kısa bir 5 dakikalık başlangıç harika olur.';

  const capsuleBtn = document.getElementById('nudgeCapsuleBtn');
  if (capsuleBtn) capsuleBtn.style.display = s.hasVoiceCapsule ? 'inline-flex' : 'none';

  banner.classList.add('visible');

  if (s.lastEmergencyDate !== iso) {
    s.lastEmergencyDate = iso;
    saveState();
    sendNotification('LifeOS Günün Planı', 'Geciken görevlerin var; kalan saatlere göre tek dokunuşla dengeleyebilirsin.');
  }
}

/* SMART CURRENT STEP SELECTOR */
export function pickCurrentFocusTask() {
  const open = store.state.schedule.filter(t => !t.completed);
  if (!open.length) return null;
  const now = new Date();
  const curMins = now.getHours() * 60 + now.getMinutes();

  const withMins = open.map(t => {
    const [h, m] = (t.time || '12:00').split(':').map(Number);
    return { t, mins: (h || 0) * 60 + (m || 0) };
  });

  // 1. Currently active time slot (started within last 90 mins)
  const active = [...withMins].reverse().find(x => x.mins <= curMins && (curMins - x.mins) <= 90);
  if (active) return active.t;

  // 2. Next upcoming task
  const upcoming = withMins.find(x => x.mins >= curMins);
  if (upcoming) return upcoming.t;

  // 3. Otherwise most recent open task
  return withMins[withMins.length - 1].t;
}

export function renderMicroFocus() {
  const s = store.state;
  const titleEl = document.getElementById('microFocusTitle');
  const metaEl = document.getElementById('microFocusMeta');
  const doneBtn = document.getElementById('microFocusActionBtn');
  const focusBtn = document.getElementById('microFocusFocusBtn');
  const curTask = pickCurrentFocusTask();

  if (!curTask) {
    titleEl.textContent = s.schedule.length ? 'Bugünün tüm görevleri tamamlandı!' : 'İlk adımını ekle';
    metaEl.textContent = s.schedule.length ? 'Ödüller sekmesinden kendine izin açabilirsin.' : 'Plan sekmesinden veya Jarvis ile gününü kur.';
    doneBtn.innerHTML = `${ICONS.plus(15)} Planla`;
    doneBtn.onclick = () => tabSwitchCallback && tabSwitchCallback('plan');
    if (focusBtn) focusBtn.style.display = 'none';
  } else {
    titleEl.textContent = `${curTask.time || '--:--'} · ${curTask.desc}`;
    const cat = s.customTypes.find(c => c.id === curTask.type);
    metaEl.textContent = `${cat ? cat.label : 'Görev'} · Sadece 5 dakika başla`;
    doneBtn.innerHTML = `${ICONS.check(15)} Tamamla`;
    doneBtn.onclick = (ev) => toggleTaskById(curTask.id, ev);
    if (focusBtn) {
      focusBtn.style.display = 'inline-flex';
      focusBtn.onclick = () => openFocusModeModal(curTask.id);
    }
  }
}

/* FULL-SCREEN FOCUS MODE SHEET + COMPACT BUGÜN VITALS */
export function openFocusModeModal(taskId = null) {
  store.activeFocusTaskId = taskId || pickCurrentFocusTask()?.id || null;
  updateFocusTaskBanner();
  updatePomoUI();
  document.getElementById('focusModeModal').classList.add('open');
}

function updateFocusTaskBanner() {
  const banner = document.getElementById('focusLinkedTask');
  if (!banner) return;
  const task = store.state.schedule.find(t => t.id === store.activeFocusTaskId && !t.completed) || pickCurrentFocusTask();
  if (task) {
    store.activeFocusTaskId = task.id;
    banner.textContent = `Odaklanılan Görev: ${task.time} · ${task.desc}`;
  } else {
    banner.textContent = 'Serbest Derin Odak Oturumu';
  }
}

export function applyFocusPreset(workMins, breakMins) {
  const pt = store.pomoTimer;
  if (pt.running || pt.paused) return showToast('Aktif sayacı önce durdur.');
  store.state.pomoWorkMins = workMins;
  store.state.pomoBreakMins = breakMins;
  pt.isWork = true;
  pt.totalMs = workMins * 60000;
  pt.remainingMs = pt.totalMs;
  saveState();
  updatePomoUI();
}

export function updatePomoUI() {
  const pt = store.pomoTimer;
  const mins = Math.max(0, Math.floor(pt.remainingMs / 60000));
  const secs = Math.max(0, Math.floor((pt.remainingMs % 60000) / 1000));
  const txt = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const disp = document.getElementById('timerDisplay');
  if (disp) disp.textContent = txt;

  const ring = document.getElementById('pomoRingProgress');
  if (ring) {
    const circ = 615.75; // 2 * PI * 98
    const ratio = pt.totalMs > 0 ? pt.remainingMs / pt.totalMs : 1;
    ring.style.strokeDashoffset = String(circ * (1 - Math.max(0, Math.min(1, ratio))));
    ring.style.stroke = pt.isWork ? 'var(--pomodoro)' : 'var(--water-color)';
  }

  const st = document.getElementById('timerStatus');
  if (st) {
    if (!pt.running && !pt.paused) { st.textContent = 'BAŞLAMAYA HAZIR'; st.style.color = 'var(--text-muted)'; }
    else if (pt.paused) { st.textContent = 'DURAKLATILDI'; st.style.color = 'var(--gold-ink)'; }
    else { st.textContent = pt.isWork ? 'DERİN ODAK' : 'MOLA ZAMANI'; st.style.color = pt.isWork ? 'var(--pomodoro)' : 'var(--water-color)'; }
  }

  document.getElementById('pomoStartBtn').style.display = (!pt.running && !pt.paused) ? 'inline-flex' : 'none';
  document.getElementById('pomoPauseBtn').style.display = (pt.running || pt.paused) ? 'inline-flex' : 'none';
  document.getElementById('pomoPauseBtn').textContent = pt.paused ? 'Devam Et' : 'Duraklat';
  document.getElementById('pomoStopBtn').style.display = (pt.running || pt.paused) ? 'inline-flex' : 'none';

  // Highlight active preset pill
  const wm = store.state.pomoWorkMins || 25;
  const bm = store.state.pomoBreakMins || 5;
  document.querySelectorAll('.preset-pill').forEach(btn => {
    const pw = Number(btn.dataset.work);
    const pb = Number(btn.dataset.break);
    const isCustom = btn.dataset.preset === 'custom';
    const matchesStd = (wm === 25 && bm === 5) || (wm === 50 && bm === 10) || (wm === 90 && bm === 15);
    btn.classList.toggle('active', isCustom ? !matchesStd : (pw === wm && pb === bm));
  });

  // Update compact vital button text on Bugün
  const vitalSub = document.getElementById('vitalFocusSub');
  if (vitalSub) {
    vitalSub.textContent = (pt.running || pt.paused) ? `${txt} · ${pt.isWork ? 'Odak' : 'Mola'}` : `${wm} dk hazır`;
  }
}

export function startPomodoro() {
  SoundEngine.ensure();
  SoundEngine.play('tap');
  const pt = store.pomoTimer;
  const mins = store.state.pomoWorkMins || 25;
  pt.isWork = true;
  pt.totalMs = mins * 60000;
  pt.remainingMs = pt.totalMs;
  pt.endTime = Date.now() + pt.totalMs;
  pt.running = true;
  pt.paused = false;
  if (pt.intervalId) clearInterval(pt.intervalId);
  pt.intervalId = setInterval(tickPomodoro, 500);
  updatePomoUI();
}

export function togglePausePomodoro() {
  SoundEngine.play('tap');
  const pt = store.pomoTimer;
  if (pt.paused) {
    pt.paused = false;
    pt.running = true;
    pt.endTime = Date.now() + pt.remainingMs;
    pt.intervalId = setInterval(tickPomodoro, 500);
  } else {
    pt.paused = true;
    pt.running = false;
    clearInterval(pt.intervalId);
    pt.remainingMs = Math.max(0, pt.endTime - Date.now());
  }
  updatePomoUI();
}

export function stopPomodoro() {
  const pt = store.pomoTimer;
  if (pt.intervalId) clearInterval(pt.intervalId);
  pt.running = false;
  pt.paused = false;
  pt.isWork = true;
  const mins = store.state.pomoWorkMins || 25;
  pt.totalMs = mins * 60000;
  pt.remainingMs = pt.totalMs;
  updatePomoUI();
}

export function tickPomodoro() {
  const pt = store.pomoTimer;
  const s = store.state;
  if (!pt.running) return;
  pt.remainingMs = Math.max(0, pt.endTime - Date.now());
  if (pt.remainingMs <= 0) {
    SoundEngine.play('alarm');
    if (pt.isWork) {
      s.pomoCount = Math.min(s.pomoGoal, s.pomoCount + 1);
      s.stats.pomoStreak += 1;
      const dp = Math.round(10 * getNeuroMultiplier().mult);
      s.stats.coin += dp;
      s.stats.totalDpEarned += dp;
      saveState();
      sendNotification('Pomodoro Bitti!', `+${dp} DP kazandın. Şimdi mola zamanı.`);
      showToast(`Odak tamamlandı! +${dp} DP`);

      const bM = s.pomoBreakMins || 5;
      pt.isWork = false;
      pt.totalMs = bM * 60000;
      pt.remainingMs = pt.totalMs;
      pt.endTime = Date.now() + pt.totalMs;
      triggerRender({ allowDropAnimation: true });
    } else {
      sendNotification('Mola Bitti!', 'Yeni odak turuna hazırsın.');
      showToast('Mola bitti!');
      stopPomodoro();
    }
  }
  updatePomoUI();
}

export function renderPomoAndWater() {
  const s = store.state;
  const vWater = document.getElementById('vitalWaterVal');
  if (vWater) vWater.textContent = `${s.water} / ${s.waterGoal}`;
  const vFocus = document.getElementById('vitalFocusVal');
  if (vFocus) vFocus.textContent = `${s.pomoCount} / ${s.pomoGoal}`;

  const streakBadge = document.getElementById('pomoStreakBadge');
  if (streakBadge) streakBadge.textContent = `🔥 ${s.stats.pomoStreak} Seri`;

  const goalLbl = document.getElementById('pomoGoalDisplay');
  if (goalLbl) goalLbl.textContent = String(s.pomoGoal);

  const grid = document.getElementById('pomoGrid20');
  if (grid) {
    grid.innerHTML = '';
    for (let i = 1; i <= s.pomoGoal; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pomo-apple ${i <= s.pomoCount ? 'filled' : ''}`;
      btn.setAttribute('aria-label', `${i}. odak oturumu`);
      btn.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" stroke-width="1.8"><path class="apple-stem" d="M12 7V3 M12 4C14 4 15 5 15 7"/><path class="apple-body" d="M12 20.5C12 20.5 20 18 20 12C20 8.5 17 6 14 6C13 6 12 7 12 7C12 7 11 6 10 6C7 6 4 8.5 4 12C4 18 12 20.5 12 20.5Z"/></svg>`;
      btn.addEventListener('click', () => {
        SoundEngine.play('tap');
        const prev = s.pomoCount;
        s.pomoCount = s.pomoCount === i ? i - 1 : i;
        saveState();
        triggerRender({ allowDropAnimation: s.pomoCount > prev });
      });
      grid.appendChild(btn);
    }
  }
}

/* NLP QUICK ADD */
export function parseNaturalLanguageTask(raw) {
  let text = raw.trim();
  if (!text) return null;
  let dateStr = '';
  if (/\byarın\b/i.test(text)) {
    const tmr = new Date();
    tmr.setDate(tmr.getDate() + 1);
    dateStr = todayISO(tmr);
    text = text.replace(/\byarın\b/i, '').trim();
  } else if (/\bbugün\b/i.test(text)) {
    text = text.replace(/\bbugün\b/i, '').trim();
  }

  let timeStr = '';
  const tm = text.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
  if (tm) {
    timeStr = `${String(tm[1]).padStart(2, '0')}:${tm[2]}`;
    text = text.replace(tm[0], '').replace(/['’]?(da|de|ta|te)\b/i, '').trim();
  }

  let typeId = 'diger';
  const tagM = text.match(/#([a-zA-ZçğıöşüÇĞİÖŞÜ0-9_-]+)/);
  if (tagM) {
    const tok = tagM[1].toLowerCase();
    const f = store.state.customTypes.find(c => c.id.toLowerCase() === tok || c.label.toLowerCase().includes(tok));
    if (f) typeId = f.id;
    text = text.replace(tagM[0], '').trim();
  } else {
    if (/\b(spor|yürüyüş|koşu|su|diyet|yumurta)\b/i.test(text)) typeId = 'saglik';
    else if (/\b(müşteri|reklam|montaj|video|capcut|meta|file)\b/i.test(text)) typeId = 'is';
    else if (/\b(namaz|dua|kuran)\b/i.test(text)) typeId = 'namaz';
    else if (/\b(ders|ingilizce|kitap|kod|çalış)\b/i.test(text)) typeId = 'ders';
  }

  return {
    desc: text || raw.trim(),
    time: timeStr || `${String(new Date().getHours()).padStart(2, '0')}:${String((Math.ceil(new Date().getMinutes() / 5) * 5) % 60).padStart(2, '0')}`,
    date: dateStr,
    type: typeId
  };
}

/* FLOW & CLEAN 3-ZONE TASK ROWS + BOTTOM SHEET EDITOR */
export function renderCategoryFilterBar() {
  const s = store.state;
  const bar = document.getElementById('categoryFilterBar');
  if (!bar) return;
  bar.innerHTML = '';

  const allBtn = document.createElement('button');
  allBtn.className = `filter-pill ${store.currentFilter === 'all' ? 'active' : ''}`;
  allBtn.textContent = 'Tümü';
  if (store.currentFilter === 'all') allBtn.style.background = 'var(--accent)';
  allBtn.addEventListener('click', () => { store.currentFilter = 'all'; renderFlowSection(); });
  bar.appendChild(allBtn);

  s.customTypes.forEach(cat => {
    const p = document.createElement('button');
    p.className = `filter-pill ${store.currentFilter === cat.id ? 'active' : ''}`;
    p.textContent = cat.label;
    if (store.currentFilter === cat.id) p.style.background = cat.color;
    else p.style.borderColor = `${cat.color}55`;
    p.addEventListener('click', () => { store.currentFilter = cat.id; renderFlowSection(); });
    p.addEventListener('dblclick', () => openCategoryModal(cat.id));
    let t;
    p.addEventListener('touchstart', () => { t = setTimeout(() => openCategoryModal(cat.id), 700); }, { passive: true });
    p.addEventListener('touchend', () => clearTimeout(t));
    bar.appendChild(p);
  });
}

export function renderFlowSection() {
  const s = store.state;
  renderCategoryFilterBar();
  const listDiv = document.getElementById('taskList');
  if (!listDiv) return;
  listDiv.innerHTML = '';
  const visible = s.schedule.filter(t => store.currentFilter === 'all' || t.type === store.currentFilter);

  if (!visible.length) {
    listDiv.innerHTML = `<div class="glass-card" style="text-align:center;color:var(--text-muted);">Bu görünümde görev yok. Yukarıdan hızlıca ekleyebilir veya Jarvis'ten plan isteyebilirsin.</div>`;
  } else {
    const now = new Date();
    const curMins = now.getHours() * 60 + now.getMinutes();
    const timeLabel = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    let dividerInserted = false;

    const taskMinutes = visible.map(t => {
      const [h, m] = (t.time || '12:00').split(':').map(Number);
      return (h || 0) * 60 + (m || 0);
    });

    visible.forEach((task, idx) => {
      if (store.currentFilter === 'all' && !dividerInserted && taskMinutes[idx] >= curMins && idx > 0) {
        const divEl = document.createElement('div');
        divEl.className = 'time-divider';
        divEl.innerHTML = `<span>Şimdi · ${timeLabel}</span><div class="time-divider-line"></div>`;
        listDiv.appendChild(divEl);
        dividerInserted = true;
      }

      const cat = s.customTypes.find(c => c.id === task.type) || { id: 'diger', label: 'Diğer', color: '#0A84FF' };
      const mins = taskMinutes[idx];
      const isActive = !task.completed && mins <= curMins && (idx === visible.length - 1 || taskMinutes[idx + 1] > curMins);
      const isMissed = !task.completed && mins < curMins && !isActive;
      const delayDiff = isMissed ? (curMins - mins) : 0;

      const wrap = document.createElement('div');
      wrap.className = 'task-swipe-wrap';

      const delBack = document.createElement('button');
      delBack.type = 'button';
      delBack.className = 'task-swipe-delete';
      delBack.innerHTML = `${ICONS.trash(16)} Sil`;
      delBack.addEventListener('click', () => deleteTaskById(task.id));

      const row = document.createElement('div');
      row.className = `task ${task.completed ? 'status-done' : isMissed ? 'status-missed' : isActive ? 'status-active' : ''} ${task.locked ? 'locked' : ''} ${task.isBoss ? 'is-boss' : ''}`;
      row.dataset.id = task.id;

      const subTotal = (task.subtasks || []).length;
      const subDone = (task.subtasks || []).filter(st => st.completed).length;

      row.innerHTML = `
        <button type="button" class="task-check-btn" aria-label="Görevi tamamla">
          <span class="task-check-circle">${ICONS.check(14)}</span>
        </button>
        <button type="button" class="task-body-btn">
          <div class="task-meta-row">
            <span class="task-time-chip">${esc(task.time || '12:00')}</span>
            <span class="task-cat-badge" style="background:${esc(cat.color)}24;color:${esc(cat.color)};border:1px solid ${esc(cat.color)}55;">${esc(cat.label)}</span>
            ${task.isRoutine ? `<span class="task-flag-badge" title="Her gün tekrarlanır">${ICONS.repeat(12)} Rutin</span>` : ''}
            ${task.locked ? `<span class="task-flag-badge" title="Kilitli">${ICONS.lock(12)}</span>` : ''}
            ${task.isBoss ? `<span class="task-flag-badge" style="color:#ff8fa3;">🐉 ${task.bossHp} HP</span>` : ''}
            ${delayDiff > 0 ? `<span class="delay-badge">+${delayDiff >= 60 ? `${Math.floor(delayDiff / 60)}s ${delayDiff % 60}dk` : `${delayDiff}dk`}</span>` : ''}
          </div>
          <div class="task-desc">${esc(task.desc)}</div>
          ${subTotal > 0 ? `<div class="task-sub-hint">${subDone}/${subTotal} alt adım</div>` : ''}
        </button>
        <button type="button" class="task-action-btn ${task.isBoss && !task.completed ? 'boss' : ''}" aria-label="${task.isBoss ? 'Boss darbesi vur' : 'Görevi düzenle'}">
          ${task.isBoss && !task.completed ? ICONS.sword(18) : ICONS.more(18)}
        </button>
      `;

      row.querySelector('.task-check-btn').addEventListener('click', (ev) => toggleTaskById(task.id, ev));
      row.querySelector('.task-body-btn').addEventListener('click', () => {
        if (wrap.classList.contains('swiped')) { wrap.classList.remove('swiped'); return; }
        openTaskSheet(task.id);
      });
      row.querySelector('.task-action-btn').addEventListener('click', (ev) => {
        if (task.isBoss && !task.completed) strikeBoss(task.id, 25, ev.clientX, ev.clientY);
        else openTaskSheet(task.id);
      });

      // Swipe-left to reveal Sil
      let sx = 0;
      let sy = 0;
      row.addEventListener('touchstart', (e) => {
        sx = e.touches[0].clientX;
        sy = e.touches[0].clientY;
      }, { passive: true });
      row.addEventListener('touchend', (e) => {
        if (task.locked) return;
        const dx = e.changedTouches[0].clientX - sx;
        const dy = Math.abs(e.changedTouches[0].clientY - sy);
        if (dx < -50 && dy < 35) {
          document.querySelectorAll('.task-swipe-wrap.swiped').forEach(w => { if (w !== wrap) w.classList.remove('swiped'); });
          wrap.classList.add('swiped');
        } else if (dx > 35 && wrap.classList.contains('swiped')) {
          wrap.classList.remove('swiped');
        }
      }, { passive: true });

      wrap.appendChild(delBack);
      wrap.appendChild(row);
      listDiv.appendChild(wrap);
    });
  }

  renderGlobalNotes();
}

export function openTaskSheet(taskId = null) {
  const s = store.state;
  store.editingTaskId = taskId;
  const task = taskId ? s.schedule.find(t => t.id === taskId) : null;
  const isNew = !task;

  document.getElementById('taskSheetTitle').textContent = isNew ? 'Yeni Görev / Randevu' : 'Görevi Düzenle';
  document.getElementById('ts-desc').value = task ? task.desc : '';
  document.getElementById('ts-time').value = task ? (task.time || '12:00') : `${String(new Date().getHours()).padStart(2, '0')}:${String((Math.ceil(new Date().getMinutes() / 5) * 5) % 60).padStart(2, '0')}`;
  document.getElementById('ts-date').value = '';
  document.getElementById('ts-date-row').style.display = isNew ? 'grid' : 'none';
  document.getElementById('ts-routine').checked = task ? !!task.isRoutine : false;
  document.getElementById('ts-locked').checked = task ? !!task.locked : false;
  document.getElementById('ts-boss').checked = task ? !!task.isBoss : false;

  const catSel = document.getElementById('ts-type');
  catSel.innerHTML = s.customTypes.map(c => `<option value="${esc(c.id)}">${esc(c.label)}</option>`).join('');
  catSel.value = task ? (task.type || 'diger') : 'diger';

  const subSection = document.getElementById('ts-subtasks-section');
  const focusBtn = document.getElementById('ts-focus-btn');
  const delBtn = document.getElementById('ts-delete-btn');

  if (isNew) {
    subSection.style.display = 'none';
    focusBtn.style.display = 'none';
    delBtn.style.display = 'none';
  } else {
    subSection.style.display = 'block';
    focusBtn.style.display = task.completed ? 'none' : 'inline-flex';
    delBtn.style.display = task.locked ? 'none' : 'inline-flex';
    renderTaskSheetSubtasks(task);
  }

  document.getElementById('taskSheetModal').classList.add('open');
}

function renderTaskSheetSubtasks(task) {
  const host = document.getElementById('ts-subtasks-list');
  if (!host) return;
  host.innerHTML = '';
  (task.subtasks || []).forEach((st, idx) => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--border);';
    row.innerHTML = `
      <input type="checkbox" ${st.completed ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--success);">
      <span style="flex:1;font-size:0.86rem;${st.completed ? 'text-decoration:line-through;opacity:0.6;' : ''}">${esc(st.desc)}</span>
      <button type="button" style="border:none;background:transparent;color:var(--danger-ink);font-size:1.1rem;cursor:pointer;width:32px;height:32px;">×</button>
    `;
    row.querySelector('input').addEventListener('change', (ev) => {
      st.completed = !st.completed;
      if (task.isBoss && st.completed) strikeBoss(task.id, 25, ev.clientX, ev.clientY);
      saveState();
      renderTaskSheetSubtasks(task);
      renderFlowSection();
    });
    row.querySelector('button').addEventListener('click', () => {
      task.subtasks.splice(idx, 1);
      saveState();
      renderTaskSheetSubtasks(task);
      renderFlowSection();
    });
    host.appendChild(row);
  });
}

export function toggleTaskById(id, ev = null) {
  const s = store.state;
  const task = s.schedule.find(t => t.id === id);
  if (!task) return;
  task.completed = !task.completed;
  const cx = ev?.clientX || window.innerWidth / 2;
  const cy = ev?.clientY || 220;

  if (task.completed) {
    SoundEngine.play('complete');
    const neuro = getNeuroMultiplier();
    s.recentTaskCompletions.push(Date.now());
    const dp = task.isBoss ? 50 : Math.max(2, Math.round(5 * neuro.mult));
    task.dpAwarded = dp;
    s.stats.coin += dp;
    s.stats.totalDpEarned += dp;
    if (task.isBoss) {
      task.bossHp = 0;
      s.stats.bossesDefeated = (s.stats.bossesDefeated || 0) + 1;
      burstConfetti(cx, cy);
    }
    spawnDpFloat(cx, cy, `+${dp} DP`);

    const now = new Date();
    const [h, m] = (task.time || '12:00').split(':').map(Number);
    const delay = (now.getHours() * 60 + now.getMinutes()) - (h * 60 + m);
    if (delay > 5) {
      s.delayLogs.push({ hour: h, delayMins: delay, date: todayISO() });
      if (s.delayLogs.length > 200) s.delayLogs.shift();
    }
    showToast(`Görev tamamlandı! +${dp} DP`);
  } else {
    SoundEngine.play('tap');
    const refund = task.dpAwarded || 0;
    if (refund > 0) {
      s.stats.coin = Math.max(0, s.stats.coin - refund);
      s.stats.totalDpEarned = Math.max(0, s.stats.totalDpEarned - refund);
      task.dpAwarded = 0;
      spawnDpFloat(cx, cy, `-${refund} DP`, '#FF453A');
      showToast(`Görev geri alındı (-${refund} DP iade).`);
    }
  }
  saveState();
  triggerRender({ allowDropAnimation: task.completed });
}

export function deleteTaskById(id) {
  const s = store.state;
  const idx = s.schedule.findIndex(t => t.id === id);
  if (idx === -1) return;
  const task = s.schedule[idx];
  if (task.locked) return showToast('Kilitli görev silinemez.');

  store.lastDeletedTask = { task: JSON.parse(JSON.stringify(task)), index: idx };

  if (task.completed && task.dpAwarded) {
    s.stats.coin = Math.max(0, s.stats.coin - task.dpAwarded);
    s.stats.totalDpEarned = Math.max(0, s.stats.totalDpEarned - task.dpAwarded);
  }
  s.schedule.splice(idx, 1);
  sortSchedule();
  saveState();
  triggerRender({ allowDropAnimation: false });

  showToast('Görev silindi', {
    actionLabel: 'Geri Al',
    duration: 5000,
    onAction: () => {
      if (!store.lastDeletedTask) return;
      const { task: restored, index } = store.lastDeletedTask;
      store.lastDeletedTask = null;
      if (restored.completed && restored.dpAwarded) {
        s.stats.coin += restored.dpAwarded;
        s.stats.totalDpEarned += restored.dpAwarded;
      }
      s.schedule.splice(Math.min(index, s.schedule.length), 0, restored);
      sortSchedule();
      saveState();
      triggerRender({ allowDropAnimation: false });
      showToast('Görev geri yüklendi.');
    }
  });
}

export function shiftRoutine(minsToAdd) {
  const fmt = m => `${String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((m % 60) + 60) % 60).padStart(2, '0')}`;
  store.state.schedule.forEach(t => {
    if (!t.locked && t.time) {
      const [h, m] = t.time.split(':').map(Number);
      t.time = fmt(h * 60 + m + minsToAdd);
    }
  });
  sortSchedule();
  saveState();
  renderFlowSection();
  showToast(`Görevler ${minsToAdd > 0 ? '+' : ''}${minsToAdd} dk kaydırıldı.`);
}

export function autoShiftDelays() {
  const first = store.state.schedule.find(t => !t.completed);
  if (!first) return showToast('Tüm görevlerin tamamlanmış!');
  const now = new Date();
  const [h, m] = (first.time || '12:00').split(':').map(Number);
  const delay = (now.getHours() * 60 + now.getMinutes()) - (h * 60 + m);
  if (delay <= 0) return showToast('Planın tam vaktinde ilerliyor!');
  showConfirm({
    title: 'Gecikmeyi Dengele',
    bodyHtml: `İlk bekleyen görevin <b>${delay} dakika</b> gecikmiş. Kalan görevleri ${delay} dk ileri alalım mı?`,
    onOk: () => shiftRoutine(delay)
  });
}

export function smartDistributeTasks() {
  const s = store.state;
  const inc = s.schedule.filter(t => !t.completed && !t.locked);
  if (!inc.length) return showToast('Dağıtılacak açık görev yok.');
  const now = new Date();
  const cursorMins = now.getHours() * 60 + Math.ceil(now.getMinutes() / 5) * 5 + 5;
  const [sh, sm] = (s.userProfile.sleep || '23:30').split(':').map(Number);
  let sleepMins = sh * 60 + sm;
  if (sleepMins <= cursorMins) sleepMins += 1440;
  const slots = Math.max(0, Math.floor((sleepMins - cursorMins) / 35));
  const over = Math.max(0, inc.length - slots);

  showConfirm({
    title: 'Akıllı Dağıtım',
    bodyHtml: `Uyku saatine (${esc(s.userProfile.sleep)}) kadar <b>${slots}</b> rahat slot var. ${over > 0 ? `Sığmayan <b>${over}</b> görev yarına aktarılacak.` : 'Hepsi bugüne sığıyor!'} Onaylıyor musun?`,
    okText: 'Dağıt',
    onOk: () => {
      const tmr = new Date();
      tmr.setDate(tmr.getDate() + 1);
      const tmrIso = todayISO(tmr);
      const fmt = m => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      const toMove = [];
      inc.forEach((t, idx) => {
        if (idx < slots) t.time = fmt(cursorMins + idx * 35);
        else {
          toMove.push(t.id);
          s.globalNotes.push({ id: uid('note'), desc: t.desc, type: t.type, date: tmrIso, time: t.originalTime || '10:00' });
        }
      });
      if (toMove.length) s.schedule = s.schedule.filter(t => !toMove.includes(t.id));
      sortSchedule();
      saveState();
      triggerRender({ allowDropAnimation: false });
      showToast(toMove.length ? `${toMove.length} görev yarına aktarıldı.` : 'Tüm görevler bugüne dengelendi.');
    }
  });
}

export function renderGlobalNotes() {
  const s = store.state;
  const host = document.getElementById('globalNotesList');
  if (!host) return;
  host.innerHTML = '';
  const notes = s.globalNotes.filter(n => store.currentFilter === 'all' || n.type === store.currentFilter);
  if (!notes.length) {
    host.innerHTML = '<div style="text-align:center;color:var(--text-muted);font-size:0.83rem;padding:10px;">Gelecek randevu veya not yok.</div>';
    return;
  }
  notes.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  notes.forEach(note => {
    const cat = s.customTypes.find(c => c.id === note.type) || { label: 'Diğer', color: '#0A84FF' };
    const card = document.createElement('div');
    card.className = 'note-card';
    card.style.borderLeftColor = cat.color;
    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;font-size:0.74rem;color:var(--text-muted);font-weight:700;">
        <span>${esc(note.date || 'Tarihsiz')} ${note.time ? '· ' + esc(note.time) : ''}</span>
        <span style="color:${esc(cat.color)};">${esc(cat.label)}</span>
      </div>
      <div style="font-size:0.9rem;font-weight:600;margin:6px 0 10px 0;">${esc(note.desc)}</div>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-outline btn-sm edit-note-btn" style="flex:1;">Düzenle</button>
        <button class="btn btn-sm move-today-btn" style="flex:1;">Bugüne Al</button>
        <button class="btn btn-danger btn-sm del-note-btn" aria-label="Notu sil">×</button>
      </div>
    `;
    card.querySelector('.edit-note-btn').addEventListener('click', () => openEditNoteModal(note.id));
    card.querySelector('.move-today-btn').addEventListener('click', () => {
      s.globalNotes = s.globalNotes.filter(n => n.id !== note.id);
      s.schedule.push({
        id: uid('tsk'),
        time: note.time || '12:00',
        desc: note.desc,
        type: note.type || 'diger',
        locked: false,
        isRoutine: false,
        completed: false,
        dpAwarded: 0,
        daysCarried: 0,
        isBoss: false,
        bossHp: 100,
        originalTime: note.time || '12:00',
        subtasks: [],
        expanded: false
      });
      sortSchedule();
      saveState();
      triggerRender({ allowDropAnimation: false });
    });
    card.querySelector('.del-note-btn').addEventListener('click', () => {
      s.globalNotes = s.globalNotes.filter(n => n.id !== note.id);
      saveState();
      renderGlobalNotes();
    });
    host.appendChild(card);
  });
}
