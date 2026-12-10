import {
  store, PREMIUM_BGS, DEFAULT_MODEL, DB_KEY, todayISO, uid,
  createDefaultState, hydrateState, saveState
} from './state.js';
import { SoundEngine } from './audio.js';
import {
  computeMetrics, updateStockIndex, reconcileSeedsWithProgress, adjustedPrice
} from './economy.js';
import { FXEngine, ForestEngine, renderApple } from './forest.js';
import {
  setUIRenderCallback, showToast, spawnDpFloat, showConfirm, applyTheme,
  renderAnalytics, renderStore, celebratePurchase, openVoiceCapsuleModal, toggleRecordCapsule,
  playVoiceCapsule, openSettingsModal, openCategoryModal, exportJSON, exportICS
} from './ui.js';
import {
  setFlowCallbacks, checkDayRollover, promoteDueNotes, sortSchedule,
  renderShadowTwin, renderFocusBoss, checkScarcityEmergency, renderMicroFocus,
  populatePomoWheels, updatePomoUI, startPomodoro, togglePausePomodoro,
  stopPomodoro, tickPomodoro, renderPomoAndWater, parseNaturalLanguageTask,
  renderFlowSection, updateKronosTimeline, shiftRoutine, autoShiftDelays,
  smartDistributeTasks
} from './flow.js';
import {
  setJarvisRenderCallback, renderChatLog, askGemini, startCalibrationWizard, normalizeModelId
} from './jarvis.js';

export function switchTab(tab) {
  store.currentTab = tab;
  document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));
  document.getElementById(`view-${tab}`)?.classList.add('active');
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  SoundEngine.play('tap');
  if (tab === 'focus') {
    ForestEngine.resize();
    ForestEngine.updateEcosystem();
  }
  if (tab === 'flow') updateKronosTimeline();
  if (tab === 'analytics') renderAnalytics();
  if (tab === 'store') renderStore();
}

export function renderAll({ allowDropAnimation = false } = {}) {
  const s = store.state;
  applyTheme();
  populatePomoWheels();
  promoteDueNotes();

  const m = computeMetrics();
  s.dailyLogMap[todayISO()] = {
    pct: m.globalPct,
    water: s.water,
    pomo: s.pomoCount,
    tasksDone: m.doneTasks,
    tasksTotal: m.totalTasks
  };
  updateStockIndex(m.globalPct);

  reconcileSeedsWithProgress(m.globalPct, {
    allowDropAnimation,
    onSeedSpawned: (spawned, shouldAnimate) => {
      showToast('🌱 %10 barajı aşıldı! Elmadan düşen çekirdek ormana ekildi.');
      if (shouldAnimate && spawned.length) {
        ForestEngine.playSeedDropSequence(spawned[spawned.length - 1]);
      }
    },
    onSeedRolledBack: () => {
      showToast('↩️ Geri alma algılandı: Son düşen tohum geri çekildi.');
    }
  });

  saveState();

  document.getElementById('bar-tasks').style.width = `${m.taskPct}%`;
  document.getElementById('pct-tasks').textContent = `%${m.taskPct}`;
  document.getElementById('bar-water').style.width = `${m.waterPct}%`;
  document.getElementById('pct-water').textContent = `%${m.waterPct}`;
  document.getElementById('bar-pomo').style.width = `${m.pomoPct}%`;
  document.getElementById('pct-pomo').textContent = `%${m.pomoPct}`;

  renderMicroFocus();
  renderShadowTwin(m.globalPct);
  renderFocusBoss();
  renderApple(m.globalPct);
  ForestEngine.updateEcosystem();
  renderPomoAndWater();
  renderFlowSection();
  renderChatLog();
  renderAnalytics();
  renderStore();
  updatePomoUI();
  checkScarcityEmergency();
}

function updateClockAndAdaptiveMode() {
  const now = new Date();
  document.getElementById('dateDisplay').textContent = now.toLocaleDateString('tr-TR', {
    weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit'
  });
  const h = now.getHours();
  const b = document.getElementById('adaptiveModeBadge');
  if (h >= 5 && h < 11) b.textContent = '☀️ Sabah Başlangıcı';
  else if (h >= 11 && h < 18) b.textContent = '⚡ Derin Odak';
  else if (h >= 18 && h < 22) b.textContent = '🌆 Akşam Toparlama';
  else b.textContent = '🌙 Gece & Dinlenme';
  checkDayRollover();
  checkScarcityEmergency();
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

function initEvents() {
  const s = () => store.state;

  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.getElementById('voiceCapsuleBtn').addEventListener('click', () => openVoiceCapsuleModal());
  document.getElementById('closeVoiceCapsuleBtn').addEventListener('click', () => document.getElementById('voiceCapsuleModal').classList.remove('open'));
  document.getElementById('recordCapsuleBtn').addEventListener('click', toggleRecordCapsule);
  document.getElementById('playCapsuleBtn').addEventListener('click', playVoiceCapsule);
  document.getElementById('closePurchaseModalBtn').addEventListener('click', () => document.getElementById('purchaseModal').classList.remove('open'));
  document.getElementById('emergencyActBtn').addEventListener('click', () => {
    switchTab('flow');
    if (s().hasVoiceCapsule) playVoiceCapsule();
  });

  document.getElementById('soundToggleBtn').addEventListener('click', () => {
    s().soundEnabled = !s().soundEnabled;
    saveState();
    applyTheme();
    showToast(s().soundEnabled ? '🔊 Ses efektleri açık.' : '🔇 Ses efektleri kapalı.');
  });

  document.getElementById('themeBtn').addEventListener('click', () => {
    s().theme = s().theme === 'light' ? 'dark' : 'light';
    saveState();
    applyTheme();
  });

  document.getElementById('bgBtn').addEventListener('click', () => {
    s().theme = 'dark';
    const un = PREMIUM_BGS.filter(b => s().unlockedItems.includes(b.id));
    s().bgIndex = (s().bgIndex + 1) % Math.max(1, un.length);
    saveState();
    applyTheme();
    showToast(`🎨 Arka plan: ${un[s().bgIndex]?.name || 'Kozmik'}`);
  });

  document.getElementById('settingsBtn').addEventListener('click', openSettingsModal);
  document.getElementById('closeSettingsBtn').addEventListener('click', () => document.getElementById('settingsModal').classList.remove('open'));
  document.getElementById('saveSettingsBtn').addEventListener('click', () => {
    const p = s().userProfile;
    p.name = document.getElementById('set-name').value.trim() || 'Dostum';
    p.age = document.getElementById('set-age').value;
    p.height = document.getElementById('set-height').value;
    p.weight = document.getElementById('set-weight').value;
    p.wake = document.getElementById('set-wake').value || '07:30';
    p.sleep = document.getElementById('set-sleep').value || '23:30';
    p.work = document.getElementById('set-work').value.trim();
    p.peak = document.getElementById('set-peak').value.trim();
    p.triggers = document.getElementById('set-triggers').value.trim();
    p.diet = document.getElementById('set-diet').value.trim();
    p.goal = document.getElementById('set-goal').value.trim();
    p.tone = document.getElementById('set-tone').value;
    s().climateOverride = document.getElementById('set-climate').value;
    s().geminiKey = document.getElementById('set-apikey').value.trim();
    s().geminiModel = normalizeModelId(document.getElementById('set-model').value || DEFAULT_MODEL);
    saveState();
    document.getElementById('settingsModal').classList.remove('open');
    renderAll({ allowDropAnimation: false });
    showToast('✅ Profil & sistem ayarları kaydedildi.');
  });

  document.getElementById('enableNotifBtn').addEventListener('click', () => {
    if (!('Notification' in window)) return showToast('Tarayıcı bildirimleri desteklemiyor.');
    Notification.requestPermission().then(p => showToast(p === 'granted' ? '🔔 Acil durum bildirimleri aktif!' : 'İzin verilmedi.'));
  });

  document.getElementById('exportJsonBtn').addEventListener('click', exportJSON);
  document.getElementById('importJsonBtn').addEventListener('click', () => document.getElementById('importJsonFile').click());
  document.getElementById('importJsonFile').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        store.state = hydrateState(JSON.parse(r.result));
        saveState();
        document.getElementById('settingsModal').classList.remove('open');
        renderAll({ allowDropAnimation: false });
        showToast('📥 Yedek yüklendi!');
      } catch {
        showToast('❌ Geçersiz JSON dosyası.');
      }
    };
    r.readAsText(f);
  });

  document.getElementById('resetSystemBtn').addEventListener('click', () => {
    showConfirm({
      title: 'Tüm Sistemi Sıfırla?',
      bodyHtml: 'Tüm görevler, seri ve DP verilerin silinecek. Önce JSON yedeği indirmen önerilir.',
      okText: 'Evet, Sıfırla',
      onOk: () => {
        try { localStorage.removeItem(DB_KEY); } catch (e) {}
        store.state = createDefaultState();
        saveState();
        document.getElementById('settingsModal').classList.remove('open');
        renderAll({ allowDropAnimation: false });
        showToast('Sistem sıfırlandı.');
      }
    });
  });

  document.getElementById('ambientToggleBtn').addEventListener('click', () => {
    const on = SoundEngine.toggleAmbient();
    document.getElementById('ambientToggleBtn').textContent = on ? '🌿 Ortam: Açık' : '🌿 Ortam: Kapalı';
  });

  document.getElementById('pomoStartBtn').addEventListener('click', startPomodoro);
  document.getElementById('pomoPauseBtn').addEventListener('click', togglePausePomodoro);
  document.getElementById('pomoStopBtn').addEventListener('click', stopPomodoro);
  document.getElementById('pomoWork').addEventListener('change', () => {
    if (!store.pomoTimer.running && !store.pomoTimer.paused) stopPomodoro();
  });
  document.getElementById('pomoGoal').addEventListener('change', (e) => {
    s().pomoGoal = Math.max(1, Math.min(30, Number(e.target.value) || 12));
    saveState();
    renderAll({ allowDropAnimation: false });
  });
  document.getElementById('waterGoal').addEventListener('change', (e) => {
    s().waterGoal = Math.max(1, Math.min(20, Number(e.target.value) || 8));
    saveState();
    renderAll({ allowDropAnimation: false });
  });

  const handleNlpAdd = () => {
    const inp = document.getElementById('nlpQuickInput');
    const parsed = parseNaturalLanguageTask(inp.value);
    if (!parsed) return;
    if (parsed.date && parsed.date > todayISO()) {
      s().globalNotes.push({ id: uid('note'), desc: parsed.desc, type: parsed.type, date: parsed.date, time: parsed.time });
      showToast(`📅 Gelecek nota eklendi (${parsed.date} ${parsed.time})`);
    } else {
      s().schedule.push({
        id: uid('tsk'), time: parsed.time, desc: parsed.desc, type: parsed.type,
        locked: false, completed: false, dpAwarded: 0, daysCarried: 0, isBoss: false,
        bossHp: 100, originalTime: parsed.time, subtasks: [], expanded: false
      });
      sortSchedule();
      showToast(`⚡ Eklendi: ${parsed.time} · ${parsed.desc}`);
    }
    inp.value = '';
    saveState();
    renderAll({ allowDropAnimation: false });
  };
  document.getElementById('nlpQuickBtn').addEventListener('click', handleNlpAdd);
  document.getElementById('nlpQuickInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') handleNlpAdd(); });

  document.getElementById('saveTaskBtn').addEventListener('click', () => {
    const desc = document.getElementById('newDesc').value.trim();
    if (!desc) return showToast('Görev açıklaması yaz.');
    const dateVal = document.getElementById('newDate').value;
    const timeVal = document.getElementById('newTime').value || '12:00';
    const typeVal = document.getElementById('newType').value || 'diger';
    if (dateVal && dateVal > todayISO()) {
      s().globalNotes.push({ id: uid('note'), desc, type: typeVal, date: dateVal, time: timeVal });
      showToast('📝 Gelecek notlara eklendi.');
    } else {
      s().schedule.push({
        id: uid('tsk'), time: timeVal, desc, type: typeVal,
        locked: false, completed: false, dpAwarded: 0, daysCarried: 0, isBoss: false,
        bossHp: 100, originalTime: timeVal, subtasks: [], expanded: false
      });
      sortSchedule();
      showToast('✅ Bugünün akışına eklendi.');
    }
    document.getElementById('newDesc').value = '';
    saveState();
    renderAll({ allowDropAnimation: false });
  });

  document.getElementById('autoShiftBtn').addEventListener('click', autoShiftDelays);
  document.getElementById('smartDistributeBtn').addEventListener('click', smartDistributeTasks);
  document.getElementById('shiftMinusBtn').addEventListener('click', () => shiftRoutine(-30));
  document.getElementById('shiftPlusBtn').addEventListener('click', () => shiftRoutine(30));

  document.getElementById('addCategoryBtn').addEventListener('click', () => openCategoryModal(null));
  document.getElementById('closeCatModalBtn').addEventListener('click', () => document.getElementById('categoryModal').classList.remove('open'));
  document.getElementById('saveCatBtn').addEventListener('click', () => {
    const label = document.getElementById('cat-name').value.trim();
    const color = document.getElementById('cat-color').value;
    if (!label) return showToast('Kategori adı boş olamaz.');
    if (store.editingCatId) {
      const c = s().customTypes.find(x => x.id === store.editingCatId);
      if (c) { c.label = label; c.color = color; }
    } else {
      s().customTypes.push({ id: uid('cat'), label, color });
    }
    saveState();
    document.getElementById('categoryModal').classList.remove('open');
    renderFlowSection();
  });

  document.getElementById('deleteCatBtn').addEventListener('click', () => {
    if (!store.editingCatId || store.editingCatId === 'diger') return;
    s().customTypes = s().customTypes.filter(c => c.id !== store.editingCatId);
    s().schedule.forEach(t => { if (t.type === store.editingCatId) t.type = 'diger'; });
    s().globalNotes.forEach(n => { if (n.type === store.editingCatId) n.type = 'diger'; });
    store.currentFilter = 'all';
    saveState();
    document.getElementById('categoryModal').classList.remove('open');
    renderFlowSection();
  });

  document.getElementById('closeEditNoteBtn').addEventListener('click', () => document.getElementById('editNoteModal').classList.remove('open'));
  document.getElementById('saveEditNoteBtn').addEventListener('click', () => {
    const n = s().globalNotes.find(x => x.id === store.editingNoteId);
    if (n) {
      n.desc = document.getElementById('edit-n-desc').value.trim() || n.desc;
      n.date = document.getElementById('edit-n-date').value;
      n.time = document.getElementById('edit-n-time').value;
      n.type = document.getElementById('edit-n-type').value;
      saveState();
    }
    document.getElementById('editNoteModal').classList.remove('open');
    renderFlowSection();
  });

  document.querySelectorAll('.ai-chip[data-prompt]').forEach(chip => {
    chip.addEventListener('click', () => askGemini(chip.dataset.prompt));
  });
  document.getElementById('startCalibrationBtn').addEventListener('click', startCalibrationWizard);
  document.getElementById('chipCalibrate').addEventListener('click', startCalibrationWizard);
  document.getElementById('askGeminiBtn').addEventListener('click', () => askGemini());
  document.getElementById('clearChatBtn').addEventListener('click', () => {
    s().chatHistory = [];
    s().chatDisplay = [{ role: 'ai', text: 'Sohbet temizlendi. Yeni komutunu bekliyorum!' }];
    store.pendingApproval = null;
    store.calibrationStep = -1;
    saveState();
    renderChatLog();
  });

  document.getElementById('aiImgBtn').addEventListener('click', () => document.getElementById('aiImageInput').click());
  document.getElementById('aiImageInput').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      const pv = document.getElementById('aiImagePreview');
      pv.src = r.result;
      pv.style.display = 'block';
      store.attachedImage = { mimeType: f.type, data: r.result.split(',')[1] };
    };
    r.readAsDataURL(f);
  });

  document.getElementById('micBtn').addEventListener('click', () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return showToast('Tarayıcı ses tanımayı desteklemiyor.');
    const btn = document.getElementById('micBtn');
    if (store.isRecording && store.micRec) {
      store.micRec.stop();
      store.isRecording = false;
      btn.classList.remove('active-glow');
      return;
    }
    store.micRec = new SR();
    store.micRec.lang = 'tr-TR';
    store.micRec.interimResults = true;
    store.micRec.onstart = () => { store.isRecording = true; btn.classList.add('active-glow'); showToast('🎙️ Dinliyorum...'); };
    store.micRec.onresult = (ev) => {
      let t = '';
      for (let i = 0; i < ev.results.length; i++) t += ev.results[i][0].transcript;
      document.getElementById('aiPrompt').value = t;
    };
    store.micRec.onend = () => { store.isRecording = false; btn.classList.remove('active-glow'); };
    store.micRec.start();
  });

  ['in-weight', 'in-cal-in', 'in-cal-out'].forEach(id => {
    document.getElementById(id).addEventListener('change', () => {
      s().inputs.w = document.getElementById('in-weight').value;
      s().inputs.in = document.getElementById('in-cal-in').value;
      s().inputs.out = document.getElementById('in-cal-out').value;
      saveState();
      showToast('📊 Fiziksel veri güncellendi.');
    });
  });
  document.getElementById('exportIcsBtn').addEventListener('click', exportICS);

  document.getElementById('buyFreezeCard').addEventListener('click', () => {
    const price = adjustedPrice(100);
    if (s().stats.coin < price) return showToast(`❌ ${price} DP gerekiyor.`);
    showConfirm({
      title: 'Seri Dondurucu Al',
      bodyHtml: `<b>${price} DP</b> karşılığında 1 adet Seri Dondurucu Kalkanı almak istiyor musun?`,
      onOk: () => {
        s().stats.coin -= price;
        s().stats.totalDpSpent += price;
        s().stats.freeze += 1;
        saveState();
        renderStore();
        celebratePurchase('🛡️', 'Seri Dondurucu Kalkanı', `${price} DP ile envanterine eklendi!`);
      }
    });
  });

  document.getElementById('addCustomRewardBtn').addEventListener('click', () => document.getElementById('rewardModal').classList.add('open'));
  document.getElementById('closeRewardModalBtn').addEventListener('click', () => document.getElementById('rewardModal').classList.remove('open'));
  document.getElementById('saveRewardBtn').addEventListener('click', () => {
    const name = document.getElementById('rw-name').value.trim();
    const icon = document.getElementById('rw-icon').value.trim() || '🎁';
    const price = Math.max(5, Number(document.getElementById('rw-price').value) || 30);
    if (!name) return showToast('Ödül adı yaz.');
    s().customRewards.push({ id: uid('rw'), name, icon, price, builtIn: false });
    document.getElementById('rw-name').value = '';
    document.getElementById('rewardModal').classList.remove('open');
    saveState();
    renderStore();
    showToast('🎁 Yeni ödül mağazaya eklendi.');
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      if (store.pomoTimer.running) tickPomodoro();
      updateClockAndAdaptiveMode();
      updateKronosTimeline();
    }
  });
}

function bootstrap() {
  setUIRenderCallback(renderAll);
  setFlowCallbacks({ onRender: renderAll, onSwitchTab: switchTab });
  setJarvisRenderCallback(renderAll);

  FXEngine.init();
  ForestEngine.init({
    onStateChange: renderAll,
    onToast: showToast,
    onDpFloat: spawnDpFloat,
    onSwitchFocus: () => switchTab('focus')
  });

  registerServiceWorker();
  initEvents();
  checkDayRollover();
  updateClockAndAdaptiveMode();
  renderAll({ allowDropAnimation: false });

  setInterval(updateClockAndAdaptiveMode, 15000);
  setInterval(() => {
    ForestEngine.updateEcosystem();
    updateKronosTimeline();
  }, 60000);
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
