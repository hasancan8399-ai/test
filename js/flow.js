import { store, esc, todayISO, uid, saveState } from './state.js';
import { SoundEngine } from './audio.js';
import { getNeuroMultiplier, computeMetrics } from './economy.js';
import {
  showToast, spawnDpFloat, burstConfetti, showConfirm, sendNotification,
  openCategoryModal, openEditNoteModal, openVoiceCapsuleModal
} from './ui.js';

let renderCallback = null;
let tabSwitchCallback = null;

export function setFlowCallbacks({ onRender, onSwitchTab }) {
  renderCallback = onRender;
  tabSwitchCallback = onSwitchTab;
}

function triggerRender(opts = { allowDropAnimation: false }) {
  if (renderCallback) renderCallback(opts);
}

export function sortSchedule() {
  const s = store.state;
  s.schedule.sort((a, b) => (a.time || '24:00').localeCompare(b.time || '24:00'));
  s.userDefaultSchedule = JSON.parse(JSON.stringify(s.schedule.filter(t => !t.isBoss)));
}

/* DAY ROLLOVER + BOSS EVOLUTION + FROZEN TREES ON STREAK BREAK */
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
      showToast('🛡️ Seri Dondurucu Kalkanı ormanını donmaktan kurtardı!');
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

    const baseRoutine = (s.userDefaultSchedule || []).map(t => ({
      ...t,
      id: uid('tsk'),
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
  spawnDpFloat(x || window.innerWidth / 2, y || 240, `⚔️ -${dmg} HP`, '#FF453A');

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
    showToast('🏆 BOSS DEVİRİLDİ! +50 DP & Ormana Zafer Anıtı dikildi!');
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
          <div style="font-size:0.68rem;font-weight:900;color:#ff8fa3;letter-spacing:0.8px;">🐉 AKTİF ERTELEME BOSS'U</div>
          <div style="font-size:0.98rem;font-weight:800;margin-top:2px;">${esc(boss.desc)}</div>
        </div>
        <span style="font-size:0.84rem;font-weight:900;color:var(--gold);">${boss.bossHp} / 100 HP</span>
      </div>
      <div class="boss-hp-track"><div class="boss-hp-fill" style="width:${boss.bossHp}%;"></div></div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <span style="font-size:0.74rem;color:var(--text-muted);">Her 5-10 dk ilerlemede darbe vur! Ödül: +50 DP &amp; Anıt</span>
        <button class="btn btn-danger btn-sm" id="strikeBossBtn">⚔️ Darbe Vur (-25 HP)</button>
      </div>
    </div>
  `;
  document.getElementById('strikeBossBtn').addEventListener('click', (ev) => strikeBoss(boss.id, 25, ev.clientX, ev.clientY));
}

/* SCARCITY EMERGENCY MONITOR */
export function checkScarcityEmergency() {
  const s = store.state;
  const banner = document.getElementById('emergencyBanner');
  if (!banner) return;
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
    store.emergencyDeadline = null;
    return;
  }

  if (!store.emergencyDeadline) store.emergencyDeadline = Date.now() + 30 * 60000;
  const minsLeft = Math.max(0, Math.ceil((store.emergencyDeadline - Date.now()) / 60000));
  document.getElementById('emergencyText').textContent = `${missedCount} görev saatini geçti! ${minsLeft} dk içinde 1 mikro adım atmazsan 15 DP yanacak.`;
  banner.classList.add('visible');

  const iso = todayISO();
  if (s.lastEmergencyDate !== iso) {
    s.lastEmergencyDate = iso;
    saveState();
    sendNotification('🚨 LifeOS Acil Durum!', `${missedCount} görev aksadı! 30 dk içinde 1 adım atmazsan 15 DP yanacak.`);
  }

  if (minsLeft === 0 && s.emergencyPenaltyAppliedDate !== iso && s.stats.coin > 0) {
    s.emergencyPenaltyAppliedDate = iso;
    const loss = Math.min(15, s.stats.coin);
    s.stats.coin -= loss;
    saveState();
    showToast(`⚠️ Acil durum süresi doldu: ${loss} DP yandı!`);
  }
}

/* MICRO FOCUS */
export function renderMicroFocus() {
  const s = store.state;
  const titleEl = document.getElementById('microFocusTitle');
  const metaEl = document.getElementById('microFocusMeta');
  const btn = document.getElementById('microFocusActionBtn');
  const nextTask = s.schedule.find(t => !t.completed);
  if (!nextTask) {
    titleEl.textContent = s.schedule.length ? 'Bugünün tüm görevleri tamamlandı! 🎉' : 'İlk 5 dakikalık adımını ekle';
    metaEl.textContent = s.schedule.length ? 'Dopamin Mağazasından ödülünü alabilirsin.' : 'Akış sekmesinden veya Jarvis ile plan oluştur.';
    btn.textContent = s.schedule.length ? 'Mağaza' : 'Görev Ekle';
    btn.onclick = () => tabSwitchCallback && tabSwitchCallback(s.schedule.length ? 'store' : 'flow');
  } else {
    titleEl.textContent = `${nextTask.time || '--:--'} · ${nextTask.desc}`;
    const cat = s.customTypes.find(c => c.id === nextTask.type);
    metaEl.textContent = `${cat ? cat.label : 'Görev'} · Sadece 5 dakika başla, gerisi gelir.`;
    btn.textContent = 'Tamamla ✓';
    btn.onclick = (ev) => toggleTaskById(nextTask.id, ev);
  }
}

/* POMODORO & WATER */
export function populatePomoWheels() {
  const w = document.getElementById('pomoWork');
  const b = document.getElementById('pomoBreak');
  if (!w || !b || w.options.length) return;
  for (let i = 1; i <= 60; i++) {
    w.add(new Option(`${i} dk`, i));
    b.add(new Option(`${i} dk`, i));
  }
  w.value = store.state.pomoWorkMins || 25;
  b.value = store.state.pomoBreakMins || 5;
}

export function updatePomoUI() {
  const pt = store.pomoTimer;
  const mins = Math.max(0, Math.floor(pt.remainingMs / 60000));
  const secs = Math.max(0, Math.floor((pt.remainingMs % 60000) / 1000));
  document.getElementById('timerDisplay').textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const ring = document.getElementById('pomoRingProgress');
  const ratio = pt.totalMs > 0 ? pt.remainingMs / pt.totalMs : 1;
  ring.style.strokeDashoffset = String(326.73 * (1 - Math.max(0, Math.min(1, ratio))));
  ring.style.stroke = pt.isWork ? 'var(--pomodoro)' : 'var(--water-color)';

  const st = document.getElementById('timerStatus');
  if (!pt.running && !pt.paused) { st.textContent = 'BAŞLAMAYA HAZIR'; st.style.color = 'var(--text-muted)'; }
  else if (pt.paused) { st.textContent = 'DURAKLATILDI'; st.style.color = 'var(--gold)'; }
  else { st.textContent = pt.isWork ? 'DERİN ODAK' : 'MOLA ZAMANI'; st.style.color = pt.isWork ? 'var(--pomodoro)' : 'var(--water-color)'; }

  document.getElementById('pomoStartBtn').style.display = (!pt.running && !pt.paused) ? 'inline-flex' : 'none';
  document.getElementById('pomoPauseBtn').style.display = (pt.running || pt.paused) ? 'inline-flex' : 'none';
  document.getElementById('pomoPauseBtn').textContent = pt.paused ? 'Devam Et' : 'Duraklat';
  document.getElementById('pomoStopBtn').style.display = (pt.running || pt.paused) ? 'inline-flex' : 'none';
}

export function startPomodoro() {
  SoundEngine.ensure();
  SoundEngine.play('tap');
  const pt = store.pomoTimer;
  const mins = parseInt(document.getElementById('pomoWork').value, 10) || 25;
  store.state.pomoWorkMins = mins;
  saveState();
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
  const mins = parseInt(document.getElementById('pomoWork').value, 10) || 25;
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
      sendNotification('Pomodoro Bitti! 🍎', `+${dp} DP kazandın. Şimdi mola zamanı.`);
      showToast(`🍎 Odak tamamlandı! +${dp} DP`);

      const bM = parseInt(document.getElementById('pomoBreak').value, 10) || 5;
      s.pomoBreakMins = bM;
      pt.isWork = false;
      pt.totalMs = bM * 60000;
      pt.remainingMs = pt.totalMs;
      pt.endTime = Date.now() + pt.totalMs;
      triggerRender({ allowDropAnimation: true });
    } else {
      sendNotification('Mola Bitti!', 'Yeni tura hazırsın.');
      showToast('☕ Mola bitti!');
      stopPomodoro();
    }
  }
  updatePomoUI();
}

export function renderPomoAndWater() {
  const s = store.state;
  document.getElementById('pomoGoal').value = s.pomoGoal;
  document.getElementById('pomoStreakBadge').textContent = `🔥 ${s.stats.pomoStreak} Seri`;
  const grid = document.getElementById('pomoGrid20');
  grid.innerHTML = '';
  for (let i = 1; i <= s.pomoGoal; i++) {
    const btn = document.createElement('div');
    btn.className = `pomo-apple ${i <= s.pomoCount ? 'filled' : ''}`;
    btn.innerHTML = `<svg viewBox="0 0 24 24" width="28" height="28" stroke-width="1.8"><path class="apple-stem" d="M12 7V3 M12 4C14 4 15 5 15 7"/><path class="apple-body" d="M12 20.5C12 20.5 20 18 20 12C20 8.5 17 6 14 6C13 6 12 7 12 7C12 7 11 6 10 6C7 6 4 8.5 4 12C4 18 12 20.5 12 20.5Z"/></svg>`;
    btn.addEventListener('click', () => {
      SoundEngine.play('tap');
      const prev = s.pomoCount;
      s.pomoCount = s.pomoCount === i ? i - 1 : i;
      saveState();
      triggerRender({ allowDropAnimation: s.pomoCount > prev });
    });
    grid.appendChild(btn);
  }

  document.getElementById('waterGoal').value = s.waterGoal;
  const wHost = document.getElementById('waterContainer');
  wHost.innerHTML = '';
  for (let i = 1; i <= s.waterGoal; i++) {
    const cup = document.createElement('div');
    cup.className = `water-cup ${i <= s.water ? 'filled' : ''}`;
    cup.addEventListener('click', () => {
      SoundEngine.play('tap');
      const prev = s.water;
      s.water = s.water === i ? i - 1 : i;
      saveState();
      triggerRender({ allowDropAnimation: s.water > prev });
    });
    wHost.appendChild(cup);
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

/* FLOW & TASKS */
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

  const sel = document.getElementById('newType');
  if (sel) {
    const prev = sel.value;
    sel.innerHTML = s.customTypes.map(c => `<option value="${esc(c.id)}">${esc(c.label)}</option>`).join('');
    if (s.customTypes.some(c => c.id === prev)) sel.value = prev;
  }
}

export function renderFlowSection() {
  const s = store.state;
  renderCategoryFilterBar();
  const listDiv = document.getElementById('taskList');
  if (!listDiv) return;
  listDiv.innerHTML = '';
  const visible = s.schedule.filter(t => store.currentFilter === 'all' || t.type === store.currentFilter);

  if (!visible.length) {
    listDiv.innerHTML = `<div class="glass-card" style="text-align:center;color:var(--text-muted);">Bu görünümde görev yok. Yukarıdan hızlıca ekleyebilir veya Jarvis'ten tam gün planı isteyebilirsin.</div>`;
  } else {
    visible.forEach(task => {
      const cat = s.customTypes.find(c => c.id === task.type) || { id: 'diger', label: 'Diğer', color: '#0A84FF' };
      const row = document.createElement('div');
      row.className = `task ${task.completed ? 'status-done' : ''} ${task.locked ? 'locked' : ''} ${task.isBoss ? 'is-boss' : ''} ${task.expanded ? 'expanded' : ''}`;
      row.dataset.id = task.id;

      const handleHtml = task.locked
        ? `<span>🔒</span>`
        : `<span style="display:flex;flex-direction:column;gap:3px;opacity:0.45;"><i style="width:14px;height:1.6px;background:currentColor;display:block;"></i><i style="width:14px;height:1.6px;background:currentColor;display:block;"></i><i style="width:14px;height:1.6px;background:currentColor;display:block;"></i></span>`;

      const catOptions = s.customTypes.map(ct => `<option value="${esc(ct.id)}" ${ct.id === cat.id ? 'selected' : ''}>${esc(ct.label)}</option>`).join('');
      const subtasksHtml = (task.subtasks || []).map((st, sIdx) => `
        <div class="subtask-item ${st.completed ? 'done' : ''}">
          <input type="checkbox" data-sub-toggle="${sIdx}" ${st.completed ? 'checked' : ''}>
          <span style="flex:1;">${esc(st.desc)}</span>
          <button class="del-btn" data-sub-del="${sIdx}" style="font-size:1rem;">×</button>
        </div>
      `).join('');

      row.innerHTML = `
        <div style="display:flex;flex-direction:column;align-items:center;gap:4px;">
          <div class="drag-handle" title="Sürükle veya çift tıkla kilitle">${handleHtml}</div>
          <div class="chevron-btn" title="Alt Görevler"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="6 9 12 15 18 9"/></svg></div>
        </div>
        <input type="checkbox" class="ios-toggle" ${task.completed ? 'checked' : ''}>
        <div style="min-width:0;display:flex;flex-direction:column;gap:4px;">
          <div class="task-meta-row">
            <input type="time" class="task-time-in" value="${esc(task.time || '12:00')}" ${task.completed || task.locked ? 'disabled' : ''} style="background:transparent;border:none;color:var(--text-main);font-weight:700;font-size:0.84rem;width:68px;padding:0;">
            <select class="task-cat-sel" ${task.locked ? 'disabled' : ''} style="font-size:0.65rem;padding:2px 7px;border-radius:999px;background:${esc(cat.color)}29;color:${esc(cat.color)};border:1px solid ${esc(cat.color)}66;font-weight:800;outline:none;">${catOptions}</select>
            ${task.isBoss ? `<span style="font-size:0.64rem;font-weight:900;color:#ff8fa3;">🐉 BOSS (${task.bossHp} HP)</span>` : ''}
            <span class="delay-badge" style="display:none;"></span>
          </div>
          <div class="task-desc" ${task.completed || task.locked ? '' : 'contenteditable="true"'}>${esc(task.desc)}</div>
        </div>
        <div style="display:flex;align-items:center;gap:2px;">
          ${!task.completed ? `<button class="del-btn boss-btn" title="${task.isBoss ? 'Boss Darbesi Vur' : 'Boss Moduna Çevir'}" style="color:#ff9f0a;font-size:0.95rem;">${task.isBoss ? '⚔️' : '🐉'}</button>` : ''}
          <button class="del-btn del-task-btn" ${task.locked ? 'disabled' : ''} title="Sil">×</button>
        </div>
        <div class="subtask-container">
          ${subtasksHtml}
          <button class="btn btn-outline btn-sm add-sub-btn" style="width:fit-content;padding:4px 10px;font-size:0.74rem;">+ Alt Görev</button>
        </div>
      `;

      row.querySelector('.ios-toggle').addEventListener('change', (ev) => toggleTaskById(task.id, ev));
      row.querySelector('.del-task-btn').addEventListener('click', () => deleteTaskById(task.id));
      const bossBtn = row.querySelector('.boss-btn');
      if (bossBtn) {
        bossBtn.addEventListener('click', (ev) => {
          if (task.isBoss) strikeBoss(task.id, 25, ev.clientX, ev.clientY);
          else {
            task.isBoss = true;
            task.bossHp = 100;
            saveState();
            triggerRender({ allowDropAnimation: false });
            showToast('🐉 Bu görev artık bir ERTELEME BOSS\'U! 100 HP — devir ve +50 DP kap!');
          }
        });
      }
      row.querySelector('.chevron-btn').addEventListener('click', () => { task.expanded = !task.expanded; saveState(); renderFlowSection(); });
      row.querySelector('.drag-handle').addEventListener('dblclick', () => confirmToggleLockById(task.id));
      row.querySelector('.task-time-in').addEventListener('change', (e) => {
        task.time = e.target.value;
        task.originalTime = e.target.value;
        sortSchedule();
        saveState();
        triggerRender({ allowDropAnimation: false });
      });
      row.querySelector('.task-cat-sel').addEventListener('change', (e) => { task.type = e.target.value; saveState(); renderFlowSection(); });
      const descEl = row.querySelector('.task-desc');
      descEl.addEventListener('blur', () => {
        const v = descEl.textContent.trim();
        if (v) { task.desc = v; saveState(); renderMicroFocus(); }
      });
      row.querySelector('.add-sub-btn').addEventListener('click', () => {
        showConfirm({
          title: 'Alt Görev Ekle',
          bodyHtml: 'Bu görevi küçük bir adıma böl:',
          showInput: true,
          inputPlaceholder: 'Örn: İlk 10 dakikayı bitir',
          okText: 'Ekle',
          onOk: (val) => {
            if (!val) return;
            task.subtasks.push({ desc: val, completed: false });
            task.expanded = true;
            saveState();
            renderFlowSection();
          }
        });
      });
      row.querySelectorAll('[data-sub-toggle]').forEach(cb => {
        cb.addEventListener('change', (ev) => {
          const idx = Number(cb.dataset.subToggle);
          task.subtasks[idx].completed = !task.subtasks[idx].completed;
          if (task.isBoss && task.subtasks[idx].completed) strikeBoss(task.id, 25, ev.clientX, ev.clientY);
          else if (task.subtasks.every(s => s.completed) && !task.completed) toggleTaskById(task.id, ev);
          else { saveState(); renderFlowSection(); }
        });
      });
      row.querySelectorAll('[data-sub-del]').forEach(b => {
        b.addEventListener('click', () => { task.subtasks.splice(Number(b.dataset.subDel), 1); saveState(); renderFlowSection(); });
      });

      bindPointerDrag(row, task);
      listDiv.appendChild(row);
    });

    const cursor = document.createElement('div');
    cursor.id = 'time-cursor';
    cursor.innerHTML = '<div id="time-cursor-dot"></div>';
    listDiv.appendChild(cursor);
  }

  updateKronosTimeline();
  renderGlobalNotes();
}

function bindPointerDrag(row, task) {
  if (task.locked) return;
  const handle = row.querySelector('.drag-handle');
  handle.addEventListener('pointerdown', (e) => {
    if (e.button && e.button !== 0) return;
    e.preventDefault();
    row.classList.add('dragging');
    const list = document.getElementById('taskList');
    const onMove = (ev) => {
      const rows = [...list.querySelectorAll('.task:not(.dragging)')];
      const after = rows.find(r => ev.clientY < r.getBoundingClientRect().top + r.getBoundingClientRect().height / 2);
      if (after) list.insertBefore(row, after);
      else list.appendChild(row);
    };
    const onUp = () => {
      row.classList.remove('dragging');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      const ids = [...list.querySelectorAll('.task')].map(r => r.dataset.id);
      const map = new Map(store.state.schedule.map(t => [t.id, t]));
      const next = ids.map(id => map.get(id)).filter(Boolean);
      store.state.schedule.forEach(t => { if (!ids.includes(t.id)) next.push(t); });
      store.state.schedule = next;
      saveState();
      renderFlowSection();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });
}

export function updateKronosTimeline() {
  if (store.currentFilter !== 'all') {
    const c = document.getElementById('time-cursor');
    if (c) c.style.display = 'none';
    return;
  }
  const rows = document.querySelectorAll('#taskList .task');
  if (!rows.length || !store.state.schedule.length) return;
  const now = new Date();
  const curMins = now.getHours() * 60 + now.getMinutes();
  let activeIdx = -1;
  const times = store.state.schedule.map((t, idx) => {
    const [h, m] = (t.time || '12:00').split(':').map(Number);
    let mins = (h || 0) * 60 + (m || 0);
    if (mins === 0 && curMins > 1200) mins = 1440;
    if (mins <= curMins) activeIdx = idx;
    return mins;
  });

  store.state.schedule.forEach((t, idx) => {
    const row = rows[idx];
    if (!row) return;
    row.classList.remove('status-done', 'status-active', 'status-missed');
    const badge = row.querySelector('.delay-badge');
    if (t.completed) { row.classList.add('status-done'); if (badge) badge.style.display = 'none'; }
    else if (times[idx] < curMins && idx !== activeIdx) {
      row.classList.add('status-missed');
      const diff = curMins - times[idx];
      if (badge) { badge.textContent = diff >= 60 ? `+${Math.floor(diff / 60)}s ${diff % 60}dk` : `+${diff}dk`; badge.style.display = 'inline-block'; }
    } else if (idx === activeIdx) { row.classList.add('status-active'); if (badge) badge.style.display = 'none'; }
    else if (badge) badge.style.display = 'none';
  });

  let stress = 0;
  if (activeIdx !== -1 && !store.state.schedule[activeIdx].completed) {
    const diff = curMins - times[activeIdx];
    if (diff >= 30) stress = 2;
    else if (diff > 0) stress = 1;
  }

  const cursor = document.getElementById('time-cursor');
  const dot = document.getElementById('time-cursor-dot');
  if (!cursor || !dot || curMins < times[0]) { if (cursor) cursor.style.display = 'none'; return; }

  let yPos = 0;
  if (curMins >= times[times.length - 1]) {
    const last = rows[rows.length - 1];
    yPos = last.offsetTop + last.offsetHeight * Math.min(1, (curMins - times[times.length - 1]) / 60);
  } else {
    for (let i = 0; i < times.length - 1; i++) {
      if (curMins >= times[i] && curMins < times[i + 1]) {
        yPos = rows[i].offsetTop + (rows[i + 1].offsetTop - rows[i].offsetTop) * ((curMins - times[i]) / Math.max(1, times[i + 1] - times[i]));
        break;
      }
    }
  }
  const color = stress === 2 ? '#FF453A' : stress === 1 ? '#FF9F0A' : '#0A84FF';
  cursor.style.display = 'block';
  cursor.style.top = `${yPos}px`;
  cursor.style.background = `linear-gradient(to left, ${color} 0%, ${color}44 55%, transparent 100%)`;
  dot.style.background = color;
  dot.style.boxShadow = `0 0 10px ${color}`;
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
    showToast(`✅ Görev tamamlandı! +${dp} DP`);
  } else {
    SoundEngine.play('tap');
    const refund = task.dpAwarded || 0;
    if (refund > 0) {
      s.stats.coin = Math.max(0, s.stats.coin - refund);
      s.stats.totalDpEarned = Math.max(0, s.stats.totalDpEarned - refund);
      task.dpAwarded = 0;
      spawnDpFloat(cx, cy, `-${refund} DP`, '#FF453A');
      showToast(`↩️ Görev geri alındı (-${refund} DP iade edildi).`);
    }
  }
  saveState();
  triggerRender({ allowDropAnimation: task.completed });
}

export function deleteTaskById(id) {
  const s = store.state;
  const task = s.schedule.find(t => t.id === id);
  if (!task) return;
  showConfirm({
    title: 'Görevi Sil',
    bodyHtml: task.completed && task.dpAwarded
      ? `Bu tamamlanmış görevi silersen kazanılan <b>${task.dpAwarded} DP</b> ve tohum ilerlemesi geri alınacaktır. Emin misin?`
      : 'Bu görevi silmek istiyor musun?',
    okText: 'Sil',
    onOk: () => {
      if (task.completed && task.dpAwarded) {
        s.stats.coin = Math.max(0, s.stats.coin - task.dpAwarded);
        s.stats.totalDpEarned = Math.max(0, s.stats.totalDpEarned - task.dpAwarded);
      }
      s.schedule = s.schedule.filter(t => t.id !== id);
      s.userDefaultSchedule = JSON.parse(JSON.stringify(s.schedule.filter(t => !t.isBoss)));
      saveState();
      triggerRender({ allowDropAnimation: false });
      showToast('🗑️ Görev silindi ve puan dengesi güncellendi.');
    }
  });
}

function confirmToggleLockById(id) {
  const task = store.state.schedule.find(t => t.id === id);
  if (!task) return;
  showConfirm({
    title: task.locked ? 'Kilidi Aç?' : 'Görevi Kilitle?',
    bodyHtml: task.locked ? 'Görev tekrar düzenlenebilir olacak.' : 'Kilitli görevler kaydırma ve silmeden korunur.',
    onOk: () => { task.locked = !task.locked; saveState(); renderFlowSection(); }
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
  showToast(`⏱️ Görevler ${minsToAdd > 0 ? '+' : ''}${minsToAdd} dk kaydırıldı.`);
}

export function autoShiftDelays() {
  const first = store.state.schedule.find(t => !t.completed);
  if (!first) return showToast('🌊 Tüm görevlerin tamamlanmış!');
  const now = new Date();
  const [h, m] = (first.time || '12:00').split(':').map(Number);
  const delay = (now.getHours() * 60 + now.getMinutes()) - (h * 60 + m);
  if (delay <= 0) return showToast('🌊 Planın tam vaktinde ilerliyor!');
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
    title: '🧠 Akıllı Dağıtım',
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
      showToast(toMove.length ? `🧠 ${toMove.length} görev yarına aktarıldı.` : '🧠 Tüm görevler bugüne dengelendi.');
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
    host.innerHTML = '<div style="text-align:center;color:var(--text-muted);font-size:0.83rem;padding:10px;">Not veya gelecek randevu yok.</div>';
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
        <button class="btn btn-outline btn-sm edit-note-btn" style="flex:1;">✏️ Düzenle</button>
        <button class="btn btn-sm move-today-btn" style="flex:1;">📥 Bugüne Al</button>
        <button class="btn btn-danger btn-sm del-note-btn">×</button>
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
