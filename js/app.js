import {
  store, DEFAULT_MODEL, DB_KEY, todayISO, uid,
  createDefaultState, hydrateState, saveState
} from './state.js?v=16';
import { SoundEngine } from './audio.js?v=16';
import {
  computeMetrics, updateStockIndex, reconcileSeedsWithProgress, adjustedPrice
} from './economy.js?v=16';
import { FXEngine, ForestEngine, renderApple } from './forest.js?v=16';
import {
  setUIRenderCallback, showToast, spawnDpFloat, showConfirm, applyTheme,
  initBottomSheets, renderAnalytics, renderStore, celebratePurchase,
  openVoiceCapsuleModal, toggleRecordCapsule, playVoiceCapsule,
  openSettingsModal, maybeOpenOnboarding, renderOnboardingStep,
  openCategoryModal, exportJSON, exportICS
} from './ui.js?v=16';
import {
  setFlowCallbacks, checkDayRollover, promoteDueNotes, sortSchedule,
  renderShadowTwin, renderFocusBoss, checkScarcityEmergency, renderMicroFocus,
  openFocusModeModal, applyFocusPreset, updatePomoUI, startPomodoro,
  togglePausePomodoro, stopPomodoro, tickPomodoro, renderPomoAndWater,
  parseNaturalLanguageTask, renderFlowSection, openTaskSheet, shiftRoutine,
  autoShiftDelays, smartDistributeTasks
} from './flow.js?v=16';
import {
  setJarvisRenderCallback, renderChatLog, askGemini, startCalibrationWizard, normalizeModelId
} from './jarvis.js?v=16';

export function switchTab(tab) {
  store.currentTab = tab;
  document.body.classList.toggle('tab-ai-active', tab === 'ai');
  document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));
  document.getElementById(`view-${tab}`)?.classList.add('active');
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  SoundEngine.play('tap');

  if (tab === 'focus') {
    ForestEngine.resize();
    ForestEngine.updateEcosystem();
    ForestEngine.startLoop();
  }
  if (tab === 'plan') renderFlowSection();
  if (tab === 'analytics') renderAnalytics();
  if (tab === 'store') renderStore();
  if (tab === 'ai') renderChatLog();
}

export function renderAll({ allowDropAnimation = false } = {}) {
  const s = store.state;
  applyTheme();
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
      const latestSeed = spawned[spawned.length - 1];
      if (store.currentTab === 'focus') {
        showToast('Elmadan düşen çekirdek ormana ekildi!');
        if (shouldAnimate && latestSeed) ForestEngine.playSeedDropSequence(latestSeed);
      } else {
        showToast('Ormana yeni tohum düştü!', {
          actionLabel: 'İzle',
          duration: 4500,
          onAction: () => ForestEngine.playSeedDropSequence(latestSeed, { forceFocusSwitch: true })
        });
      }
    },
    onSeedRolledBack: () => {
      showToast('Son düşen tohum geri çekildi.');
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
  updatePomoUI();
  checkScarcityEmergency();

  // Tab-aware heavy rendering (render active tab + Plan/Chat when needed)
  renderFlowSection();
  if (store.currentTab === 'analytics') renderAnalytics();
  if (store.currentTab === 'store') renderStore();
  if (store.currentTab === 'ai') renderChatLog();
}

function updateClockAndAdaptiveMode() {
  const now = new Date();
  document.getElementById('dateDisplay').textContent = now.toLocaleDateString('tr-TR', {
    weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit'
  });
  checkDayRollover();
  checkScarcityEmergency();
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js?v=16').then(reg => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          showToast('Yeni sürüm hazır!', {
            actionLabel: 'Yenile',
            duration: 6000,
            onAction: () => window.location.reload()
          });
        }
      });
    });
  }).catch(() => {});
}

function initEvents() {
  const s = () => store.state;

  // Navigation (both mobile bottom nav & desktop sidebar)
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.getElementById('headerDpPill').addEventListener('click', () => switchTab('store'));
  document.getElementById('openFocusModeBtn').addEventListener('click', () => openFocusModeModal());
  document.getElementById('sidebarFocusBtn').addEventListener('click', () => openFocusModeModal());
  document.getElementById('vitalFocusOpenBtn').addEventListener('click', () => openFocusModeModal());
  document.getElementById('closeFocusModeBtn').addEventListener('click', () => document.getElementById('focusModeModal').classList.remove('open'));

  // Water quick controls on Bugün
  document.getElementById('waterMinusBtn').addEventListener('click', () => {
    if (s().water <= 0) return;
    SoundEngine.play('tap');
    s().water -= 1;
    saveState();
    renderAll({ allowDropAnimation: false });
  });
  document.getElementById('waterPlusBtn').addEventListener('click', () => {
    SoundEngine.play('tap');
    s().water = Math.min(s().waterGoal, s().water + 1);
    saveState();
    renderAll({ allowDropAnimation: true });
  });

  // Gentle nudge controls
  document.getElementById('emergencyActBtn').addEventListener('click', () => {
    smartDistributeTasks();
  });
  document.getElementById('nudgeCapsuleBtn').addEventListener('click', () => playVoiceCapsule());
  document.getElementById('dismissNudgeBtn').addEventListener('click', () => {
    s().dismissedNudgeDate = todayISO();
    saveState();
    document.getElementById('emergencyBanner').classList.remove('visible');
  });

  // Voice capsule & Purchase modals
  document.getElementById('openCapsuleFromSettingsBtn').addEventListener('click', () => {
    document.getElementById('settingsModal').classList.remove('open');
    openVoiceCapsuleModal();
  });
  document.getElementById('closeVoiceCapsuleBtn').addEventListener('click', () => document.getElementById('voiceCapsuleModal').classList.remove('open'));
  document.getElementById('recordCapsuleBtn').addEventListener('click', toggleRecordCapsule);
  document.getElementById('playCapsuleBtn').addEventListener('click', playVoiceCapsule);
  document.getElementById('closePurchaseModalBtn').addEventListener('click', () => document.getElementById('purchaseModal').classList.remove('open'));

  // Settings Sheet
  document.getElementById('settingsBtn').addEventListener('click', openSettingsModal);
  document.getElementById('closeSettingsBtn').addEventListener('click', () => document.getElementById('settingsModal').classList.remove('open'));

  document.getElementById('set-theme-toggle').addEventListener('change', (e) => {
    s().theme = e.target.checked ? 'light' : 'dark';
    saveState();
    applyTheme();
  });
  document.getElementById('set-sound-toggle').addEventListener('change', (e) => {
    s().soundEnabled = e.target.checked;
    saveState();
    applyTheme();
  });
  document.getElementById('set-bg-select').addEventListener('change', (e) => {
    s().theme = 'dark';
    s().bgIndex = Number(e.target.value) || 0;
    saveState();
    applyTheme();
  });

  document.getElementById('saveSettingsBtn').addEventListener('click', () => {
    const p = s().userProfile;
    p.name = document.getElementById('set-name').value.trim();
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
    showToast('Profil ve ayarlar kaydedildi.');
  });

  document.getElementById('enableNotifBtn').addEventListener('click', () => {
    if (!('Notification' in window)) return showToast('Tarayıcı bildirimleri desteklemiyor.');
    Notification.requestPermission().then(p => showToast(p === 'granted' ? 'Bildirimler aktif!' : 'İzin verilmedi.'));
  });

  document.getElementById('exportJsonBtn').addEventListener('click', exportJSON);
  document.getElementById('importJsonBtn').addEventListener('click', () => document.getElementById('importJsonFile').click());
  document.getElementById('importJsonFile').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        store.state = hydrateState(JSON.parse(r.result), true);
        saveState();
        document.getElementById('settingsModal').classList.remove('open');
        renderAll({ allowDropAnimation: false });
        showToast('Yedek yüklendi!');
      } catch {
        showToast('Geçersiz JSON dosyası.');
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
        store.state.onboardingDone = true;
        saveState();
        document.getElementById('settingsModal').classList.remove('open');
        renderAll({ allowDropAnimation: false });
        showToast('Sistem sıfırlandı.');
      }
    });
  });

  // Forest Ambient Audio
  document.getElementById('ambientToggleBtn').addEventListener('click', () => {
    const on = SoundEngine.toggleAmbient();
    document.getElementById('ambientToggleBtn').textContent = on ? 'Ortam: Açık' : 'Ortam: Kapalı';
  });

  // Focus Mode Presets & Controls
  document.querySelectorAll('.preset-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      const customBox = document.getElementById('customFocusInputs');
      if (btn.dataset.preset === 'custom') {
        customBox.style.display = 'grid';
        document.querySelectorAll('.preset-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        return;
      }
      customBox.style.display = 'none';
      applyFocusPreset(Number(btn.dataset.work), Number(btn.dataset.break));
    });
  });
  document.getElementById('customFocusWork').addEventListener('change', (e) => {
    const w = Math.max(1, Math.min(180, Number(e.target.value) || 25));
    const b = Math.max(1, Math.min(60, Number(document.getElementById('customFocusBreak').value) || 5));
    applyFocusPreset(w, b);
  });
  document.getElementById('customFocusBreak').addEventListener('change', (e) => {
    const w = Math.max(1, Math.min(180, Number(document.getElementById('customFocusWork').value) || 25));
    const b = Math.max(1, Math.min(60, Number(e.target.value) || 5));
    applyFocusPreset(w, b);
  });

  document.getElementById('pomoStartBtn').addEventListener('click', startPomodoro);
  document.getElementById('pomoPauseBtn').addEventListener('click', togglePausePomodoro);
  document.getElementById('pomoStopBtn').addEventListener('click', stopPomodoro);
  document.getElementById('pomoGoalMinusBtn').addEventListener('click', () => {
    s().pomoGoal = Math.max(1, s().pomoGoal - 1);
    saveState();
    renderAll({ allowDropAnimation: false });
  });
  document.getElementById('pomoGoalPlusBtn').addEventListener('click', () => {
    s().pomoGoal = Math.min(16, s().pomoGoal + 1);
    saveState();
    renderAll({ allowDropAnimation: false });
  });

  // Plan Tab — Smart NLP Add & Task Sheet
  const handleNlpAdd = () => {
    const inp = document.getElementById('nlpQuickInput');
    const parsed = parseNaturalLanguageTask(inp.value);
    if (!parsed) return;
    if (parsed.date && parsed.date > todayISO()) {
      s().globalNotes.push({ id: uid('note'), desc: parsed.desc, type: parsed.type, date: parsed.date, time: parsed.time });
      showToast(`Gelecek randevuya eklendi (${parsed.date} ${parsed.time})`);
    } else {
      s().schedule.push({
        id: uid('tsk'), time: parsed.time, desc: parsed.desc, type: parsed.type,
        locked: false, isRoutine: false, completed: false, dpAwarded: 0, daysCarried: 0,
        isBoss: false, bossHp: 100, originalTime: parsed.time, subtasks: [], expanded: false
      });
      sortSchedule();
      showToast(`Eklendi: ${parsed.time} · ${parsed.desc}`);
    }
    inp.value = '';
    saveState();
    renderAll({ allowDropAnimation: false });
  };
  document.getElementById('nlpQuickBtn').addEventListener('click', handleNlpAdd);
  document.getElementById('nlpQuickInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') handleNlpAdd(); });
  document.getElementById('openNewTaskSheetBtn').addEventListener('click', () => openTaskSheet(null));

  // Task Sheet Events
  document.getElementById('closeTaskSheetBtn').addEventListener('click', () => document.getElementById('taskSheetModal').classList.remove('open'));
  document.getElementById('ts-sub-add-btn').addEventListener('click', () => {
    const inp = document.getElementById('ts-sub-input');
    const val = inp.value.trim();
    if (!val || !store.editingTaskId) return;
    const t = s().schedule.find(x => x.id === store.editingTaskId);
    if (!t) return;
    t.subtasks.push({ desc: val, completed: false });
    inp.value = '';
    saveState();
    openTaskSheet(t.id);
    renderFlowSection();
  });
  document.getElementById('ts-save-btn').addEventListener('click', () => {
    const desc = document.getElementById('ts-desc').value.trim();
    if (!desc) return showToast('Görev açıklaması yaz.');
    const timeVal = document.getElementById('ts-time').value || '12:00';
    const typeVal = document.getElementById('ts-type').value || 'diger';
    const dateVal = document.getElementById('ts-date').value;
    const isRoutine = document.getElementById('ts-routine').checked;
    const locked = document.getElementById('ts-locked').checked;
    const isBoss = document.getElementById('ts-boss').checked;

    if (!store.editingTaskId) {
      if (dateVal && dateVal > todayISO()) {
        s().globalNotes.push({ id: uid('note'), desc, type: typeVal, date: dateVal, time: timeVal });
        showToast('Gelecek randevulara eklendi.');
      } else {
        s().schedule.push({
          id: uid('tsk'), time: timeVal, desc, type: typeVal,
          locked, isRoutine, completed: false, dpAwarded: 0, daysCarried: 0,
          isBoss, bossHp: 100, originalTime: timeVal, subtasks: [], expanded: false
        });
        sortSchedule();
        showToast('Planına eklendi.');
      }
    } else {
      const t = s().schedule.find(x => x.id === store.editingTaskId);
      if (t) {
        t.desc = desc;
        t.time = timeVal;
        t.type = typeVal;
        t.isRoutine = isRoutine;
        t.locked = locked;
        if (isBoss && !t.isBoss) { t.isBoss = true; t.bossHp = 100; }
        else if (!isBoss) t.isBoss = false;
        sortSchedule();
      }
      showToast('Görev güncellendi.');
    }
    saveState();
    document.getElementById('taskSheetModal').classList.remove('open');
    renderAll({ allowDropAnimation: false });
  });
  document.getElementById('ts-focus-btn').addEventListener('click', () => {
    const id = store.editingTaskId;
    document.getElementById('taskSheetModal').classList.remove('open');
    openFocusModeModal(id);
  });
  document.getElementById('ts-delete-btn').addEventListener('click', () => {
    const id = store.editingTaskId;
    document.getElementById('taskSheetModal').classList.remove('open');
    if (id) import('./flow.js?v=16').then(m => m.deleteTaskById(id));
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

  // Jarvis
  document.querySelectorAll('.ai-chip[data-prompt]').forEach(chip => {
    chip.addEventListener('click', () => askGemini(chip.dataset.prompt));
  });
  document.getElementById('startCalibrationBtn').addEventListener('click', startCalibrationWizard);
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
    store.micRec.onstart = () => { store.isRecording = true; btn.classList.add('active-glow'); showToast('Dinliyorum...'); };
    store.micRec.onresult = (ev) => {
      let t = '';
      for (let i = 0; i < ev.results.length; i++) t += ev.results[i][0].transcript;
      document.getElementById('aiPrompt').value = t;
    };
    store.micRec.onend = () => { store.isRecording = false; btn.classList.remove('active-glow'); };
    store.micRec.start();
  });

  // Analytics & Store
  ['in-weight', 'in-cal-in', 'in-cal-out'].forEach(id => {
    document.getElementById(id).addEventListener('change', () => {
      s().inputs.w = document.getElementById('in-weight').value;
      s().inputs.in = document.getElementById('in-cal-in').value;
      s().inputs.out = document.getElementById('in-cal-out').value;
      saveState();
      renderAnalytics();
      showToast('Sağlık kaydı güncellendi.');
    });
  });
  document.getElementById('exportIcsBtn').addEventListener('click', exportICS);

  document.getElementById('buyFreezeCard').addEventListener('click', () => {
    const price = adjustedPrice(100);
    if (s().stats.coin < price) return showToast(`${price} DP gerekiyor.`);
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
    showToast('Yeni ödül mağazaya eklendi.');
  });

  // Onboarding
  document.getElementById('onboardingSkipBtn').addEventListener('click', () => {
    s().onboardingDone = true;
    saveState();
    document.getElementById('onboardingModal').classList.remove('open');
  });
  document.getElementById('onboardingNextBtn').addEventListener('click', () => {
    if (store.onboardingStep === 0) {
      s().userProfile.name = document.getElementById('ob-name')?.value.trim() || s().userProfile.name;
      s().userProfile.goal = document.getElementById('ob-goal')?.value.trim() || s().userProfile.goal;
    } else if (store.onboardingStep === 1) {
      s().userProfile.wake = document.getElementById('ob-wake')?.value || '07:30';
      s().userProfile.sleep = document.getElementById('ob-sleep')?.value || '23:30';
    } else if (store.onboardingStep === 2) {
      const k = document.getElementById('ob-apikey')?.value.trim();
      if (k) s().geminiKey = k;
    } else {
      s().onboardingDone = true;
      saveState();
      document.getElementById('onboardingModal').classList.remove('open');
      renderAll({ allowDropAnimation: false });
      return;
    }
    store.onboardingStep++;
    saveState();
    renderOnboardingStep();
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      if (store.pomoTimer.running) tickPomodoro();
      updateClockAndAdaptiveMode();
      ForestEngine.startLoop();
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

  initBottomSheets();
  registerServiceWorker();
  initEvents();
  checkDayRollover();
  updateClockAndAdaptiveMode();
  renderAll({ allowDropAnimation: false });
  maybeOpenOnboarding();

  setInterval(updateClockAndAdaptiveMode, 15000);
  setInterval(() => {
    ForestEngine.updateEcosystem();
    if (store.currentTab === 'plan') renderFlowSection();
  }, 60000);
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
