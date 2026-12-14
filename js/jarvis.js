import { store, DEFAULT_MODEL, FALLBACK_MODELS, esc, todayISO, uid, saveState } from './state.js?v=16';
import { SoundEngine } from './audio.js?v=16';
import { showToast, openSettingsModal, applyTheme } from './ui.js?v=16';
import { sortSchedule, shiftRoutine, toggleTaskById, startPomodoro } from './flow.js?v=16';

let renderCallback = null;
export function setJarvisRenderCallback(fn) {
  renderCallback = fn;
}

function triggerRender(opts = { allowDropAnimation: false }) {
  if (renderCallback) renderCallback(opts);
}

const CALIBRATION_QUESTIONS = [
  {
    key: 'wakeSleep',
    title: '1/6 · Günlük Saatlerin',
    question: 'Genelde kaçta uyanıp kaçta uyuyorsun? (Örn: "07:30 - 23:30")',
    chips: ['07:00 - 23:00', '07:30 - 23:30', '08:30 - 00:30', '06:30 - 22:30']
  },
  {
    key: 'work',
    title: '2/6 · İş & Ana Uğraş',
    question: 'Günlük ana işin veya odak alanın nedir?',
    chips: ['İşletme & Reklam', 'Yazılım & Tasarım', 'Öğrenci / Sınav', 'Serbest Çalışma']
  },
  {
    key: 'peak',
    title: '3/6 · Zirve Enerji Saati',
    question: 'Zihnin günün hangi saatlerinde en keskin oluyor?',
    chips: ['08:00 - 12:00', '09:00 - 13:00', '14:00 - 18:00', '20:00 - 00:00']
  },
  {
    key: 'triggers',
    title: '4/6 · Erteleme Tetikleyicileri',
    question: 'Seni en çok ne ertelemeye itiyor?',
    chips: ['Telefon & Sosyal Medya', 'Büyük ve belirsiz işler', 'Yorgunluk & Düzensiz uyku', 'Mükemmeliyetçilik']
  },
  {
    key: 'diet',
    title: '5/6 · Beden & Rutin',
    question: 'Beslenme, spor veya günlük sağlık alışkanlıkların neler?',
    chips: ['Yürüyüş + Yüksek Protein', 'Salon antrenmanı + 3L su', 'Ev egzersizi + Hafif beslenme', 'Yeni başlıyorum']
  },
  {
    key: 'goal',
    title: '6/6 · Ana Hedef & Koçluk Dili',
    question: 'Bu dönemdeki 1 numaralı hedefin nedir?',
    chips: ['İstikrarlı Disiplin', 'Kilo & Form Hedefi', 'İş Büyütme & Gelir', 'Odak ve Zihin Berraklığı']
  }
];

function sanitizeVisibleReply(text) {
  const clean = String(text ?? '')
    .replace(/```(?:json)?[\s\S]*?```/gi, '')
    .replace(/\{\s*"reply"\s*:[\s\S]*?\}/g, '')
    .replace(/\[\s*\{\s*"action"[\s\S]*?\]/g, '')
    .replace(/\b(ADD_TASKS|UPDATE_TASK|DELETE_TASK|CLEAR_ALL_TASKS|REPLACE_OPEN_TASKS|TOGGLE_TASK_COMPLETE|SHIFT_TASKS|ADD_WATER|SET_WATER_GOAL|ADD_POMO|START_POMO|ADD_GLOBAL_NOTE|SET_INPUTS|UPDATE_PROFILE|ADD_CATEGORY|add_task|delete_task|update_task)\b/g, '')
    .trim();
  return clean || 'İşlemin hazır, aşağıdaki onay kartından kontrol edebilirsin.';
}

export function parseJarvisEnvelope(rawText) {
  const txt = String(rawText || '').trim();
  try {
    const obj = JSON.parse(txt);
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      return {
        reply: sanitizeVisibleReply(obj.reply || 'Tamamdır.'),
        waterSuggestion: !!obj.waterSuggestion,
        actions: Array.isArray(obj.actions) ? obj.actions : []
      };
    }
  } catch (e) {}

  const fenced = txt.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    try {
      const parsed = JSON.parse(fenced[1].trim());
      const clean = sanitizeVisibleReply(txt.replace(fenced[0], '').trim());
      if (Array.isArray(parsed)) return { reply: clean || 'İşlemin hazır.', waterSuggestion: false, actions: parsed };
      if (parsed && parsed.reply) return { reply: sanitizeVisibleReply(parsed.reply), waterSuggestion: !!parsed.waterSuggestion, actions: Array.isArray(parsed.actions) ? parsed.actions : [] };
    } catch (e) {}
  }

  return {
    reply: sanitizeVisibleReply(txt),
    waterSuggestion: false,
    actions: []
  };
}

export function describeActionTurkish(a) {
  switch (a.action) {
    case 'ADD_TASKS': {
      const count = (a.tasks || []).length;
      if (count >= 6) return `📅 <b>${count} görevlik gün planı eklensin mi?</b>`;
      if (count === 1) {
        const t = a.tasks[0];
        return `📌 <b>Yeni görev eklensin mi?</b> (${esc(t.time || '12:00')} · ${esc(t.desc || 'Görev')})`;
      }
      const list = (a.tasks || []).slice(0, 3).map(t => `${t.time || ''} ${t.desc}`).join(', ');
      const more = count > 3 ? ` ve ${count - 3} görev daha` : '';
      return `📌 <b>${count} yeni görev eklensin mi?</b> <span style="opacity:0.8">(${esc(list)}${more})</span>`;
    }
    case 'UPDATE_TASK':
      return `✏️ Saat <b>${esc(a.oldTime || '')}</b> görevi güncellensin mi?`;
    case 'DELETE_TASK':
      return `🗑️ <b>${esc(a.time || a.desc || 'Seçili')}</b> görevi silinsin mi?`;
    case 'CLEAR_ALL_TASKS':
      return `🧹 Bugünün tüm görev listesi temizlensin mi?`;
    case 'REPLACE_OPEN_TASKS':
      return `🔄 Tamamlanmamış açık görevler yeni planla değiştirilsin mi? <span style="opacity:0.75">(Tamamladıkların korunur)</span>`;
    case 'TOGGLE_TASK_COMPLETE':
      return `✅ <b>${esc(a.time || a.desc || 'Seçili')}</b> görevi tamamlandı işaretlensin mi?`;
    case 'SHIFT_TASKS':
      return `⏱️ Kilitli olmayan görevler <b>${Number(a.mins) > 0 ? '+' : ''}${esc(a.mins)} dakika</b> kaydırılsın mı?`;
    case 'ADD_WATER':
      return `💧 Su sayacına <b>${esc(a.amount || 1)} bardak</b> eklensin mi?`;
    case 'SET_WATER_GOAL':
      return `🎯 Günlük su hedefin <b>${esc(a.amount)} bardak</b> yapılsın mı?`;
    case 'ADD_POMO':
      return `🍎 Odak sayacına <b>${esc(a.amount || 1)} oturum</b> eklensin mi?`;
    case 'START_POMO':
      return `🍅 Odak sayacı şimdi başlatılsın mı?`;
    case 'ADD_GLOBAL_NOTE':
      return `📝 <b>"${esc(a.desc)}"</b> gelecek randevulara eklensin mi?`;
    case 'SET_INPUTS':
      return `📊 Sağlık verilerin (kilo/kalori) güncellensin mi?`;
    case 'UPDATE_PROFILE':
      return `👤 Profil bilgilerin güncellensin mi? (${esc(a.value || '')})`;
    case 'ADD_CATEGORY':
      return `🎨 <b>"${esc(a.label)}"</b> adında yeni kategori eklensin mi?`;
    default:
      return `⚙️ Önerilen düzenleme uygulansın mı?`;
  }
}

function findTargetTask(a) {
  const sched = store.state.schedule;
  if (a.id) {
    const byId = sched.find(x => x.id === a.id);
    if (byId) return byId;
  }
  const timeKey = a.oldTime || a.time;
  if (timeKey) {
    const byTime = sched.find(x => x.time === timeKey);
    if (byTime) return byTime;
  }
  if (a.desc) {
    const q = a.desc.toLowerCase();
    return sched.find(x => x.desc.toLowerCase().includes(q));
  }
  return null;
}

export function executeAIActions(actions) {
  const s = store.state;
  let anyCompleted = false;

  actions.forEach(a => {
    switch (a.action) {
      case 'CLEAR_ALL_TASKS': {
        let refunded = 0;
        s.schedule.forEach(t => {
          if (t.completed && t.dpAwarded) refunded += t.dpAwarded;
        });
        if (refunded > 0) {
          s.stats.coin = Math.max(0, s.stats.coin - refunded);
          s.stats.totalDpEarned = Math.max(0, s.stats.totalDpEarned - refunded);
        }
        s.schedule = [];
        break;
      }
      case 'REPLACE_OPEN_TASKS': {
        s.schedule = s.schedule.filter(t => t.completed || t.locked);
        break;
      }
      case 'ADD_TASKS':
        (a.tasks || []).forEach(t => {
          s.schedule.push({
            id: uid('tsk'),
            time: t.time || '12:00',
            desc: t.desc || 'Görev',
            type: s.customTypes.some(c => c.id === t.type) ? t.type : 'diger',
            locked: false,
            isRoutine: !!t.isRoutine,
            completed: false,
            dpAwarded: 0,
            daysCarried: 0,
            isBoss: false,
            bossHp: 100,
            originalTime: t.time || '12:00',
            subtasks: [],
            expanded: false
          });
        });
        sortSchedule();
        break;
      case 'UPDATE_TASK': {
        const t = findTargetTask(a);
        if (t) {
          if (a.newTime) t.time = a.newTime;
          if (a.newDesc) t.desc = a.newDesc;
          if (a.newType && s.customTypes.some(c => c.id === a.newType)) t.type = a.newType;
          if (typeof a.completed === 'boolean' && a.completed !== t.completed) {
            toggleTaskById(t.id);
            if (a.completed) anyCompleted = true;
          }
          sortSchedule();
        }
        break;
      }
      case 'DELETE_TASK': {
        const t = findTargetTask(a);
        if (t) {
          if (t.completed && t.dpAwarded) {
            s.stats.coin = Math.max(0, s.stats.coin - t.dpAwarded);
            s.stats.totalDpEarned = Math.max(0, s.stats.totalDpEarned - t.dpAwarded);
          }
          s.schedule = s.schedule.filter(x => x.id !== t.id);
          sortSchedule();
        }
        break;
      }
      case 'TOGGLE_TASK_COMPLETE': {
        const t = findTargetTask(a);
        if (t) {
          const willComplete = !t.completed;
          toggleTaskById(t.id);
          if (willComplete) anyCompleted = true;
        }
        break;
      }
      case 'SHIFT_TASKS':
        shiftRoutine(Number(a.mins) || 0);
        break;
      case 'ADD_WATER':
        s.water = Math.min(s.waterGoal, s.water + (Number(a.amount) || 1));
        break;
      case 'SET_WATER_GOAL':
        s.waterGoal = Math.max(1, Number(a.amount) || 8);
        break;
      case 'ADD_POMO':
        s.pomoCount = Math.min(s.pomoGoal, s.pomoCount + (Number(a.amount) || 1));
        break;
      case 'START_POMO':
        startPomodoro();
        break;
      case 'ADD_GLOBAL_NOTE':
        s.globalNotes.push({
          id: uid('note'),
          desc: a.desc || '',
          type: s.customTypes.some(c => c.id === a.type) ? a.type : 'diger',
          date: a.date || '',
          time: a.time || ''
        });
        break;
      case 'SET_INPUTS':
        if (a.weight) s.inputs.w = a.weight;
        if (a.calIn) s.inputs.in = a.calIn;
        if (a.calOut) s.inputs.out = a.calOut;
        break;
      case 'UPDATE_PROFILE':
        if (a.key) s.userProfile[a.key] = a.value;
        break;
      case 'ADD_CATEGORY':
        if (a.label) {
          s.customTypes.push({ id: a.catId || uid('cat'), label: a.label, color: a.color || '#0A84FF' });
        }
        break;
    }
  });

  saveState();
  triggerRender({ allowDropAnimation: anyCompleted });
  showToast('Jarvis işlemleri uygulandı.');
}

/** Şu andan uyku saatine kadar gerçekçi, anında gecikmeyen yerel gün planı üretir. */
export function generateLocalFullDayPlan() {
  const p = store.state.userProfile;
  const parseM = (str, fallback) => {
    const [h, m] = (str || fallback).split(':').map(Number);
    return (Number.isFinite(h) ? h : 7) * 60 + (Number.isFinite(m) ? m : 30);
  };
  const fmt = mins => `${String(Math.floor(((mins % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((mins % 60) + 60) % 60).padStart(2, '0')}`;

  const now = new Date();
  const nowM = now.getHours() * 60 + Math.ceil(now.getMinutes() / 10) * 10;
  const wakeM = parseM(p.wake, '07:30');
  let sleepM = parseM(p.sleep, '23:30');
  if (sleepM <= wakeM) sleepM += 1440;

  const startM = Math.max(wakeM, Math.min(sleepM - 90, nowM));
  const remaining = Math.max(90, sleepM - startM);
  const workLabel = p.work ? `${p.work} — ` : '';
  const dietLabel = p.diet ? ` (${p.diet})` : '';

  const allBlocks = [
    { desc: 'Büyük 1 bardak su & kısa zihin netleştirme', type: 'saglik' },
    { desc: `${workLabel}1. Derin Odak Bloğu (En kritik iş)`, type: 'is' },
    { desc: 'Kısa esneme, su molası & göz dinlendirme', type: 'saglik' },
    { desc: `${workLabel}2. Derin Odak Bloğu (Üretim / İlerleme)`, type: 'is' },
    { desc: `Beslenme molası${dietLabel} & telefonsuz dinlenme`, type: 'saglik' },
    { desc: 'İletişim, mesajlar & operasyonel işler', type: 'is' },
    { desc: 'Gelişim / okuma / yeni beceri çalışması', type: 'ders' },
    { desc: 'Tempolu yürüyüş veya fiziksel antrenman', type: 'saglik' },
    { desc: 'Akşam yemeği & gün içi su hedefini tamamlama', type: 'saglik' },
    { desc: 'Gün sonu değerlendirmesi & yarının 3 önceliği', type: 'diger' },
    { desc: 'Ekranları kapat, ışıkları kıs & uyku hazırlığı', type: 'saglik' }
  ];

  // Pick realistic number of blocks based on remaining time (~1 block per 45-60 mins)
  const targetCount = Math.max(5, Math.min(allBlocks.length, Math.round(remaining / 50)));
  const selected = allBlocks.slice(allBlocks.length - targetCount);
  const step = Math.max(15, Math.floor(remaining / Math.max(1, selected.length)));

  const tasks = selected.map((blk, i) => ({
    time: fmt(startM + Math.round((i * step) / 5) * 5),
    desc: blk.desc,
    type: blk.type
  }));

  return [
    { action: 'REPLACE_OPEN_TASKS' },
    { action: 'ADD_TASKS', tasks }
  ];
}

export function renderChatLog() {
  const s = store.state;
  const log = document.getElementById('aiChatLog');
  if (!log) return;
  if (!s.chatDisplay.length && !store.pendingApproval && store.calibrationStep < 0) return;

  log.innerHTML = '';
  s.chatDisplay.forEach(m => {
    const bubble = document.createElement('div');
    bubble.className = `chat-bubble ${m.role === 'user' ? 'user' : 'ai'}`;
    bubble.innerHTML = esc(m.text).replace(/\n/g, '<br>');

    if (m.waterSuggestion) {
      const wBtn = document.createElement('button');
      wBtn.type = 'button';
      wBtn.className = 'btn btn-primary btn-sm';
      wBtn.style.marginTop = '8px';
      wBtn.textContent = m.waterLogged ? 'Su Eklendi ✓' : 'Su İçtim (+1 Bardak)';
      wBtn.disabled = !!m.waterLogged;
      wBtn.addEventListener('click', () => {
        s.water = Math.min(s.waterGoal, s.water + 1);
        m.waterLogged = true;
        SoundEngine.play('tap');
        saveState();
        triggerRender({ allowDropAnimation: true });
      });
      bubble.appendChild(document.createElement('br'));
      bubble.appendChild(wBtn);
    }

    if (m.fallbackReason) {
      bubble.appendChild(buildFallbackCard(m.fallbackReason));
    }

    log.appendChild(bubble);
  });

  if (store.pendingApproval) {
    log.appendChild(buildApprovalCard(store.pendingApproval));
  }

  if (store.calibrationStep >= 0 && store.calibrationStep < CALIBRATION_QUESTIONS.length) {
    log.appendChild(buildCalibrationCard(store.calibrationStep));
  }

  log.scrollTop = log.scrollHeight;
}

function buildApprovalCard(actions) {
  const card = document.createElement('div');
  card.className = 'jarvis-approval-card';

  const addAction = actions.find(a => a.action === 'ADD_TASKS' && Array.isArray(a.tasks));
  const previewHtml = addAction && addAction.tasks.length
    ? `<div class="jarvis-task-preview">${addAction.tasks.map(t => `<div>• <b>${esc(t.time || '12:00')}</b> ${esc(t.desc)}</div>`).join('')}</div>`
    : '';

  card.innerHTML = `
    <div style="font-size:0.74rem;font-weight:900;letter-spacing:0.6px;color:var(--accent);">JARVIS ONAY KARTI</div>
    <div class="jarvis-action-list">
      ${actions.map(a => `<div class="jarvis-action-item">${describeActionTurkish(a)}</div>`).join('')}
    </div>
    ${previewHtml}
    <div style="display:flex;gap:8px;margin-top:10px;">
      <button type="button" class="btn btn-outline btn-full btn-sm" id="jarvisDeclineBtn">Vazgeç</button>
      <button type="button" class="btn btn-success btn-full btn-sm" id="jarvisApproveBtn">Onayla ve Uygula</button>
    </div>
  `;

  card.querySelector('#jarvisDeclineBtn').addEventListener('click', () => {
    store.pendingApproval = null;
    store.state.chatDisplay.push({ role: 'ai', text: 'Anlaşıldı, hiçbir değişiklik yapılmadı.' });
    saveState();
    renderChatLog();
  });

  card.querySelector('#jarvisApproveBtn').addEventListener('click', () => {
    const toRun = store.pendingApproval;
    store.pendingApproval = null;
    executeAIActions(toRun);
    store.state.chatDisplay.push({ role: 'ai', text: 'Onayladığın işlemler başarıyla uygulandı!' });
    saveState();
    renderChatLog();
  });

  return card;
}

function buildFallbackCard(reason) {
  const wrap = document.createElement('div');
  wrap.className = 'jarvis-fallback-card';
  wrap.style.marginTop = '10px';
  const curModel = store.state.geminiModel || DEFAULT_MODEL;
  const alts = FALLBACK_MODELS.filter(m => m !== curModel);

  wrap.innerHTML = `
    <div style="font-size:0.74rem;font-weight:900;color:var(--pomodoro);margin-bottom:4px;">AKILLI YEDEK ÇÖZÜM</div>
    <div style="font-size:0.8rem;color:var(--text-muted);margin-bottom:8px;">${esc(reason)}</div>
    <div style="display:flex;flex-wrap:wrap;gap:6px;">
      ${alts.slice(0, 2).map(m => `<button type="button" class="btn btn-outline btn-sm alt-model-btn" data-model="${esc(m)}">${esc(m)}</button>`).join('')}
      <button type="button" class="btn btn-primary btn-sm local-plan-btn">Kalan Günü Planla</button>
      <button type="button" class="btn btn-outline btn-sm open-key-btn">Ayarları Aç</button>
    </div>
  `;

  wrap.querySelectorAll('.alt-model-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      store.state.geminiModel = btn.dataset.model;
      saveState();
      applyTheme();
      showToast(`Ana model ${btn.dataset.model} olarak güncellendi.`);
    });
  });

  wrap.querySelector('.open-key-btn').addEventListener('click', () => openSettingsModal());

  wrap.querySelector('.local-plan-btn').addEventListener('click', () => {
    store.pendingApproval = generateLocalFullDayPlan();
    store.state.chatDisplay.push({
      role: 'ai',
      text: `Şu anki saatten uyku saatine (${store.state.userProfile.sleep}) kadar gerçekçi bir plan hazırladım. Onaylıyor musun?`
    });
    saveState();
    renderChatLog();
  });

  return wrap;
}

function buildCalibrationCard(stepIdx) {
  const q = CALIBRATION_QUESTIONS[stepIdx];
  const card = document.createElement('div');
  card.className = 'jarvis-calibration-card';

  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
      <span style="font-size:0.74rem;font-weight:900;color:var(--purple);">PROFİL KALİBRASYONU · ${esc(q.title)}</span>
      <button type="button" class="btn btn-outline btn-sm" id="calCancelBtn" style="min-height:34px;padding:4px 10px;font-size:0.74rem;">Kapat</button>
    </div>
    <div style="font-size:0.88rem;font-weight:700;margin-bottom:8px;">${esc(q.question)}</div>
    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">
      ${q.chips.map(c => `<button type="button" class="ai-chip cal-chip" data-val="${esc(c)}">${esc(c)}</button>`).join('')}
    </div>
    <div style="display:flex;gap:6px;">
      <input type="text" class="glass-input" id="calCustomInput" placeholder="Kendi cevabını yaz..." style="flex:1;padding:8px 10px;font-size:0.84rem;">
      <button type="button" class="btn btn-primary btn-sm" id="calNextBtn">Kaydet</button>
    </div>
  `;

  const submitAnswer = (val) => {
    const v = String(val || '').trim();
    if (!v) return;
    const p = store.state.userProfile;
    if (q.key === 'wakeSleep') {
      const m = v.match(/(\d{2}:\d{2})\s*[-–]\s*(\d{2}:\d{2})/);
      if (m) { p.wake = m[1]; p.sleep = m[2]; }
      else p.wake = v;
    } else {
      p[q.key] = v;
    }
    saveState();
    store.calibrationStep++;
    if (store.calibrationStep >= CALIBRATION_QUESTIONS.length) {
      store.calibrationStep = -1;
      store.state.chatDisplay.push({
        role: 'ai',
        text: `Harika! Artık seni çok daha iyi tanıyorum (${p.work || 'işin'}, ${p.peak || 'zirve saatlerin'}, ${p.goal || 'hedefin'}). Şu andan itibaren gününü planlamamı ister misin?`
      });
      store.pendingApproval = generateLocalFullDayPlan();
      saveState();
      triggerRender({ allowDropAnimation: false });
      showToast('Profil kalibrasyonu tamamlandı!');
    } else {
      renderChatLog();
    }
  };

  card.querySelectorAll('.cal-chip').forEach(ch => ch.addEventListener('click', () => submitAnswer(ch.dataset.val)));
  card.querySelector('#calNextBtn').addEventListener('click', () => submitAnswer(card.querySelector('#calCustomInput').value));
  card.querySelector('#calCustomInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitAnswer(e.target.value);
  });
  card.querySelector('#calCancelBtn').addEventListener('click', () => {
    store.calibrationStep = -1;
    renderChatLog();
  });

  return card;
}

export function startCalibrationWizard() {
  store.calibrationStep = 0;
  store.pendingApproval = null;
  if (!store.state.chatDisplay.length) {
    store.state.chatDisplay.push({
      role: 'ai',
      text: 'Seni yakından tanıyıp nokta atışı planlar yapabilmem için 6 kısa soru hazırladım:'
    });
  }
  renderChatLog();
}

export function normalizeModelId(raw) {
  let clean = String(raw || DEFAULT_MODEL).trim().toLowerCase().replace(/\s+/g, '-');
  if (!clean) return DEFAULT_MODEL;
  if (!clean.startsWith('gemini-') && !clean.startsWith('models/')) {
    clean = `gemini-${clean}`;
  }
  return clean.replace(/^models\//, '');
}

async function callGeminiWithFallback(requestBody) {
  const s = store.state;
  const primary = normalizeModelId(s.geminiModel || DEFAULT_MODEL);
  const models = [primary, ...FALLBACK_MODELS.filter(m => m !== primary)];
  let lastError = null;

  for (let i = 0; i < models.length; i++) {
    const modelId = models[i];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': s.geminiKey.trim()
        },
        body: JSON.stringify(requestBody)
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const msg = errJson?.error?.message || `HTTP ${res.status}`;
        const isRetryable = res.status === 503 || res.status === 429 || res.status === 404 ||
          (res.status === 400 && /model|not found|invalid|unsupported/i.test(msg)) ||
          /high demand|overload|unavailable|not found|quota/i.test(msg);
        if (isRetryable && i < models.length - 1) {
          showToast(`${modelId} yanıt vermedi, ${models[i + 1]} deneniyor...`);
          continue;
        }
        throw new Error(msg);
      }
      const json = await res.json();
      return { json, usedModel: modelId };
    } catch (e) {
      lastError = e;
      if (i < models.length - 1 && /high demand|overload|503|429|404|quota|model|not found/i.test(e.message)) continue;
      throw e;
    }
  }
  throw lastError || new Error('Modeller şu anda yanıt vermiyor.');
}

export async function askGemini(overridePrompt = null) {
  const s = store.state;
  const inputEl = document.getElementById('aiPrompt');
  const promptText = (overridePrompt !== null ? overridePrompt : inputEl.value).trim();
  if (!promptText && !store.attachedImage) return;

  if (overridePrompt === null) inputEl.value = '';

  if (!s.geminiKey) {
    s.chatDisplay.push({ role: 'user', text: promptText || '📷 Fotoğraf analizi' });
    s.chatDisplay.push({
      role: 'ai',
      text: 'Gemini API anahtarı henüz girilmemiş. Ayarlardan anahtarını ekleyebilir veya kalan günün için akıllı plan oluşturabilirsin:',
      fallbackReason: 'API anahtarı bulunamadı.'
    });
    saveState();
    renderChatLog();
    return;
  }

  s.chatDisplay.push({ role: 'user', text: promptText || '📷 Fotoğraf analizi' });
  s.chatDisplay.push({ role: 'ai', text: 'Jarvis düşünüyor... 🧠' });
  renderChatLog();

  const now = new Date();
  const nowHHMM = now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const completedTasks = s.schedule.filter(t => t.completed);
  const pendingTasks = s.schedule.filter(t => !t.completed);
  const prevStep = completedTasks.length ? completedTasks[completedTasks.length - 1].desc : 'Henüz tamamlanan adım yok';
  const nextStep = pendingTasks.length ? `${pendingTasks[0].time} - ${pendingTasks[0].desc}` : 'Planlanmış sonraki adım yok';

  const sysPrompt = `Sen 'Jarvis' adında zeki, stratejik ve kullanıcıyı derinden tanıyan Türkçe kişisel yaşam asistanısın.
PROFİL: ${JSON.stringify(s.userProfile)}
TARİH/SAAT: ${todayISO()} ${nowHHMM}
DURUM: Su ${s.water}/${s.waterGoal}, Odak ${s.pomoCount}/${s.pomoGoal}, DP ${s.stats.coin}, Seri ${s.stats.days} gün.
ÖNCEKİ ADIM: ${prevStep}
SIRADAKİ BEKLEYEN ADIM: ${nextStep}
MEVCUT PROGRAM: ${JSON.stringify(s.schedule.map(t => ({ time: t.time, desc: t.desc, type: t.type, completed: t.completed })))}

KESİN KURALLAR:
1. SADECE şu JSON formatında yanıt dön (başka hiçbir metin veya markdown kod bloğu ekleme):
{"reply":"Kullanıcıya Türkçe samimi yanıtın (ASLA JSON kodu veya teknik isim içermez)","waterSuggestion":false,"actions":[]}
2. ŞU ANDAN İTİBAREN PLANLAMA: Kullanıcı "günümü planla", "kalan günümü planla" veya benzeri bir şey istediğinde:
   - Eğer saat uyanma saatini (${s.userProfile.wake}) geçmişse ve kullanıcı özel olarak "sabahtan" veya "yarın" demediyse, ASLA geçmiş saatlere (ör. ${nowHHMM} öncesine) görev ekleme! Planı ŞU ANKİ SAATTEN (${nowHHMM} sonrası) uyuma saatine (${s.userProfile.sleep}) kadar gerçekçi bloklarla kur (kalan saate göre 6–14 görev) ve önce REPLACE_OPEN_TASKS koyarak tamamlanmış görevleri koru!
   - Eğer sabah başındaysa uyanmadan uykuya en az 12-15 görevlik plan kur.
3. SU KURALI: Kullanıcı açıkça "su içtim" veya "su ekle" demedikçe ASLA actions içine ADD_WATER koyma! Sadece su içmesini hatırlatmak istersen "waterSuggestion": true yap.
4. KULLANILABİLİR ACTIONS:
- {"action":"REPLACE_OPEN_TASKS"}
- {"action":"ADD_TASKS","tasks":[{"time":"14:30","desc":"...","type":"is|saglik|ders|namaz|diger"}]}
- {"action":"UPDATE_TASK","oldTime":"09:00","newTime":"09:30","newDesc":"...","newType":"is","completed":true}
- {"action":"DELETE_TASK","time":"09:00"}
- {"action":"CLEAR_ALL_TASKS"}
- {"action":"TOGGLE_TASK_COMPLETE","time":"09:00"}
- {"action":"SHIFT_TASKS","mins":30}
- {"action":"ADD_WATER","amount":1}
- {"action":"SET_WATER_GOAL","amount":8}
- {"action":"ADD_POMO","amount":1}
- {"action":"START_POMO"}
- {"action":"ADD_GLOBAL_NOTE","desc":"...","type":"diger","date":"YYYY-MM-DD","time":"14:00"}
- {"action":"SET_INPUTS","weight":"95","calIn":"1900","calOut":"400"}
- {"action":"UPDATE_PROFILE","key":"...","value":"..."}
- {"action":"ADD_CATEGORY","catId":"cat_x","label":"...","color":"#0A84FF"}`;

  const parts = [{ text: `${sysPrompt}\n\nKullanıcı Mesajı: ${promptText}` }];
  if (store.attachedImage) parts.push({ inlineData: store.attachedImage });

  const requestBody = {
    contents: [...s.chatHistory.slice(-10), { role: 'user', parts }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.7 }
  };

  try {
    const { json } = await callGeminiWithFallback(requestBody);
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || '{"reply":"Yanıt alınamadı.","waterSuggestion":false,"actions":[]}';
    const parsed = parseJarvisEnvelope(rawText);

    const mentionedWater = /\bsu\b/i.test(promptText);
    const safeActions = parsed.actions.filter(a => !(a.action === 'ADD_WATER' && !mentionedWater));

    s.chatHistory.push({ role: 'user', parts: [{ text: promptText }] });
    s.chatHistory.push({ role: 'model', parts: [{ text: parsed.reply }] });
    if (s.chatHistory.length > 20) s.chatHistory = s.chatHistory.slice(-20);

    s.chatDisplay[s.chatDisplay.length - 1] = {
      role: 'ai',
      text: parsed.reply,
      waterSuggestion: parsed.waterSuggestion || (s.water < Math.ceil(s.waterGoal * 0.5) && /su|yorgun|odak/i.test(promptText))
    };

    store.attachedImage = null;
    document.getElementById('aiImagePreview').style.display = 'none';
    document.getElementById('aiImageInput').value = '';

    if (safeActions.length) {
      store.pendingApproval = safeActions;
    }

    saveState();
    renderChatLog();
  } catch (err) {
    s.chatDisplay[s.chatDisplay.length - 1] = {
      role: 'ai',
      text: 'Şu anda AI sunucularında yoğunluk veya bağlantı sorunu var. İstersen alternatif modele geçebilir ya da yerel planlayıcıyı kullanabilirsin.',
      fallbackReason: err.message
    };
    saveState();
    renderChatLog();
  }
}
