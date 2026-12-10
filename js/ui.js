import {
  store, PREMIUM_BGS, BIOMES, DEFAULT_MODEL, VoiceVault, esc, todayISO, saveState
} from './state.js';
import { SoundEngine } from './audio.js';
import { getNeuroMultiplier, getMarketPriceFactor, adjustedPrice } from './economy.js';
import { FXEngine, ForestEngine } from './forest.js';

let renderCallback = null;
export function setUIRenderCallback(fn) {
  renderCallback = fn;
}

function triggerRender(opts = { allowDropAnimation: false }) {
  if (renderCallback) renderCallback(opts);
}

export function showToast(msg) {
  const stack = document.getElementById('toastStack');
  if (!stack) return;
  while (stack.children.length >= 2) {
    stack.firstElementChild.remove();
  }
  const el = document.createElement('div');
  el.className = 'toast-item';
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s';
    setTimeout(() => el.remove(), 260);
  }, 3400);
}

export function spawnDpFloat(x, y, text, color = '#FFD60A') {
  const el = document.createElement('div');
  el.className = 'dp-float';
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.color = color;
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1150);
}

export function burstConfetti(cx = window.innerWidth / 2, cy = window.innerHeight / 2) {
  FXEngine.burst(cx, cy, 52);
}

export function showConfirm({ title, bodyHtml, okText = 'Onayla', showInput = false, inputPlaceholder = '', onOk }) {
  const modal = document.getElementById('confirmModal');
  const inputEl = document.getElementById('confirmPromptInput');
  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmBody').innerHTML = bodyHtml;
  document.getElementById('confirmOkBtn').textContent = okText;
  inputEl.style.display = showInput ? 'block' : 'none';
  inputEl.value = '';
  inputEl.placeholder = inputPlaceholder;
  modal.classList.add('open');
  if (showInput) setTimeout(() => inputEl.focus(), 50);

  const close = () => modal.classList.remove('open');
  document.getElementById('confirmCancelBtn').onclick = close;
  document.getElementById('confirmOkBtn').onclick = () => {
    const val = inputEl.value.trim();
    close();
    if (onOk) onOk(val);
  };
}

export function sendNotification(title, body) {
  if ('Notification' in window && Notification.permission === 'granted') {
    try { new Notification(title, { body }); } catch (e) {}
  }
}

export function applyTheme() {
  const s = store.state;
  const body = document.body;
  const meta = document.getElementById('themeColorMeta');
  if (s.theme === 'light') {
    body.classList.add('light-mode');
    if (meta) meta.setAttribute('content', '#F2F3F8');
    document.getElementById('themeBtn').textContent = '🌙';
    body.style.backgroundImage = 'var(--bg-gradient)';
  } else {
    body.classList.remove('light-mode');
    if (meta) meta.setAttribute('content', '#05060b');
    document.getElementById('themeBtn').textContent = '☀️';
    const un = PREMIUM_BGS.filter(b => s.unlockedItems.includes(b.id));
    body.style.backgroundImage = (un[s.bgIndex % Math.max(1, un.length)] || PREMIUM_BGS[0]).css;
  }
  document.getElementById('soundToggleBtn').textContent = s.soundEnabled ? '🔊' : '🔇';
  document.getElementById('mainTitle').textContent = s.userProfile.name
    ? `LIFE CENTER AI · ${s.userProfile.name.toUpperCase()}`
    : 'LIFE CENTER AI';
  document.getElementById('activeModelLabel').textContent = s.geminiModel || DEFAULT_MODEL;
}

/* ANALYTICS: STOCK CHART + HEATMAP */
export function renderStockChart() {
  const s = store.state;
  const svg = document.getElementById('stockChartSvg');
  if (!svg) return;
  const hist = s.stockHistory.length >= 2
    ? s.stockHistory
    : [{ date: 'Başlangıç', open: 100, close: 100, high: 102, low: 98 }, s.stockHistory[0]];
  const cur = hist[hist.length - 1];
  const mkt = getMarketPriceFactor();

  document.getElementById('stockTickerLabel').textContent = `LIFEOS · ${(s.userProfile.name || 'HASANCAN').toUpperCase()} ENDEKSİ`;
  document.getElementById('stockPriceVal').innerHTML = `${cur.close.toFixed(2)} <span style="font-size:0.8rem;color:var(--text-muted);">PTS</span>`;
  const deltaEl = document.getElementById('stockDeltaBadge');
  deltaEl.className = `stock-delta ${mkt.isBull ? 'bull' : 'bear'}`;
  deltaEl.textContent = `${mkt.pctChange >= 0 ? '+' : ''}${mkt.pctChange.toFixed(1)}% ${mkt.isBull ? 'Boğa' : 'Ayı'}`;
  document.getElementById('marketImpactBadge').textContent = `Mağaza: ${mkt.label}`;

  const minV = Math.min(...hist.map(h => h.low)) - 3;
  const maxV = Math.max(...hist.map(h => h.high)) + 3;
  const span = Math.max(1, maxV - minV);
  const y = v => 136 - ((v - minV) / span) * 120;
  const stepX = 560 / Math.max(1, hist.length - 1);

  let pts = '';
  let candles = '';
  hist.forEach((h, i) => {
    const cx = 20 + i * stepX;
    pts += `${cx},${y(h.close)} `;
    const up = h.close >= h.open;
    const col = up ? '#30D158' : '#FF453A';
    const topY = y(Math.max(h.open, h.close));
    const botY = y(Math.min(h.open, h.close));
    candles += `<line x1="${cx}" y1="${y(h.high)}" x2="${cx}" y2="${y(h.low)}" stroke="${col}" stroke-width="2" opacity="0.8"/>`;
    candles += `<rect x="${cx - 5}" y="${topY}" width="10" height="${Math.max(4, botY - topY)}" rx="2" fill="${col}"/>`;
  });

  svg.innerHTML = `
    <defs>
      <linearGradient id="areaCol" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${mkt.isBull ? '#30D158' : '#FF453A'}" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="${mkt.isBull ? '#30D158' : '#FF453A'}" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <polygon points="20,140 ${pts} ${20 + (hist.length - 1) * stepX},140" fill="url(#areaCol)"/>
    <polyline points="${pts}" fill="none" stroke="${mkt.isBull ? '#30D158' : '#FF453A'}" stroke-width="2.2"/>
    ${candles}
  `;
}

export function renderAnalytics() {
  const s = store.state;
  renderStockChart();

  const grid = document.getElementById('heatmapGrid');
  if (grid) {
    grid.innerHTML = '';
    const today = new Date();
    const todayStr = todayISO(today);
    const startD = new Date(s.firstUseDate + 'T00:00:00');
    const endD = new Date(today.getFullYear(), 11, 31);
    const tooltip = document.getElementById('heatmapTooltip');
    document.getElementById('heatmapStartLabel').textContent = `${s.firstUseDate} → ${today.getFullYear()}-12-31`;

    for (let d = new Date(startD); d <= endD; d.setDate(d.getDate() + 1)) {
      const iso = todayISO(d);
      const isFuture = iso > todayStr;
      const rec = s.dailyLogMap[iso];
      const pct = rec ? rec.pct : 0;
      const cell = document.createElement('div');
      let cls = 'hm-cell';
      if (isFuture) cls += ' hm-future';
      else if (pct >= 80) cls += ' hm-l4';
      else if (pct >= 55) cls += ' hm-l3';
      else if (pct >= 30) cls += ' hm-l2';
      else if (pct > 0) cls += ' hm-l1';
      if (iso === todayStr) cls += ' hm-today';
      cell.className = cls;
      cell.addEventListener('click', () => {
        tooltip.textContent = isFuture
          ? `${iso} · Gelecek gün`
          : `${iso} · %${pct}${rec ? ` (🍎${rec.pomo} 💧${rec.water})` : ''}`;
      });
      grid.appendChild(cell);
    }
  }

  const corrBox = document.getElementById('correlationBox');
  if (corrBox) {
    const logs = Object.values(s.dailyLogMap || {}).filter(x => x.pct > 0);
    const insights = [];
    if (logs.length >= 3) {
      const highW = logs.filter(l => l.water >= Math.ceil(s.waterGoal * 0.7));
      const lowW = logs.filter(l => l.water < Math.ceil(s.waterGoal * 0.7));
      if (highW.length && lowW.length) {
        const aH = Math.round(highW.reduce((a, b) => a + b.pct, 0) / highW.length);
        const aL = Math.round(lowW.reduce((a, b) => a + b.pct, 0) / lowW.length);
        insights.push(`💧 <b>Su–Disiplin Korelasyonu:</b> Yeterli su içtiğin günlerde ortalama skorun <b>%${aH}</b>, az içtiğin günlerde <b>%${aL}</b>.`);
      }
    }
    if (s.delayLogs.length) {
      const byH = {};
      s.delayLogs.forEach(d => { byH[d.hour] = (byH[d.hour] || 0) + 1; });
      const worst = Object.entries(byH).sort((a, b) => b[1] - a[1])[0];
      insights.push(`⏱️ <b>Erteleme Penceresi:</b> En sık gecikme <b>${String(worst[0]).padStart(2, '0')}:00</b> civarında (${worst[1]} kez).`);
    }
    insights.push(`💎 <b>Dopamin Ekonomisi:</b> Toplam <b>${s.stats.totalDpEarned} DP</b> kazanıldı, <b>${s.stats.totalDpSpent} DP</b> harcandı · Devrilen Boss: <b>${s.stats.bossesDefeated || 0}</b>.`);
    corrBox.innerHTML = insights.map(i => `<div class="insight-item">${i}</div>`).join('');
  }

  const last = s.history[0];
  document.getElementById('prev-weight').textContent = last ? `Dün: ${last.weight}` : 'Dün: -';
  document.getElementById('prev-cal-in').textContent = last ? `Dün: ${last.calIn}` : 'Dün: -';
  document.getElementById('prev-cal-out').textContent = last ? `Dün: ${last.calOut}` : 'Dün: -';
  document.getElementById('in-weight').value = s.inputs.w || '';
  document.getElementById('in-cal-in').value = s.inputs.in || '';
  document.getElementById('in-cal-out').value = s.inputs.out || '';

  const tbl = document.getElementById('historyTable');
  if (tbl) {
    if (!s.history.length) {
      tbl.innerHTML = '<tr><td style="color:var(--text-muted);text-align:center;">Henüz geçmiş gün kaydı yok.</td></tr>';
    } else {
      tbl.innerHTML = `<thead><tr><th>Tarih</th><th>Skor</th><th>Kg</th><th>Kalori</th><th>🍎</th></tr></thead><tbody>` +
        s.history.slice(0, 20).map(h => `<tr><td>${esc(h.date)}</td><td>%${esc(h.pct ?? '-')}</td><td>${esc(h.weight)}</td><td>${esc(h.calIn)}/${esc(h.calOut)}</td><td>${esc(h.pomo)}</td></tr>`).join('') +
        `</tbody>`;
    }
  }
}

/* STORE & PURCHASE CELEBRATION */
export function celebratePurchase(icon, title, subtitle) {
  SoundEngine.play('purchase');
  burstConfetti(window.innerWidth / 2, window.innerHeight * 0.42);
  setTimeout(() => burstConfetti(window.innerWidth * 0.3, window.innerHeight * 0.35), 220);
  setTimeout(() => burstConfetti(window.innerWidth * 0.7, window.innerHeight * 0.35), 340);

  const code = 'LIFE-' + Math.random().toString(36).slice(2, 7).toUpperCase();
  document.getElementById('ticketIcon').textContent = icon;
  document.getElementById('ticketTitle').textContent = title;
  document.getElementById('ticketSub').textContent = subtitle;
  document.getElementById('ticketCode').textContent = `KUPON NO: ${code}`;
  document.getElementById('purchaseModal').classList.add('open');
  return code;
}

export function buyReward(rw, price) {
  const s = store.state;
  if (s.stats.coin < price) return showToast(`❌ Yetersiz bakiye! ${price} DP gerekiyor.`);
  showConfirm({
    title: 'Dopamin Ödülü Satın Al',
    bodyHtml: `<b>${esc(rw.name)}</b> iznini <b>${price} DP</b> karşılığında açmak istiyor musun?`,
    okText: 'Satın Al & Aç',
    onOk: () => {
      s.stats.coin -= price;
      s.stats.totalDpSpent += price;
      s.storeSpendLog.push({ name: rw.name, price, date: todayISO() });
      const code = celebratePurchase(rw.icon || '🎁', rw.name, `${price} DP harcandı · Suçluluk duymadan tadını çıkar!`);
      s.activeCoupons.push({ name: rw.name, icon: rw.icon || '🎁', code, date: todayISO() });
      saveState();
      triggerRender({ allowDropAnimation: false });
    }
  });
}

export function renderStore() {
  const s = store.state;
  document.getElementById('stat-coin').textContent = s.stats.coin;
  document.getElementById('stat-days').textContent = s.stats.days;
  document.getElementById('stat-pomo-streak').textContent = s.stats.pomoStreak;
  document.getElementById('stat-freeze').textContent = s.stats.freeze;

  const neuro = getNeuroMultiplier();
  const mkt = getMarketPriceFactor();
  const nb = document.getElementById('neuroMultiplierBadge');
  nb.textContent = `${neuro.label} · ${mkt.label}`;
  nb.style.color = neuro.color;

  document.getElementById('freezePriceLabel').textContent = `${adjustedPrice(100)} DP`;

  const cHost = document.getElementById('activeCouponsHost');
  const todayCoupons = (s.activeCoupons || []).filter(c => c.date === todayISO());
  if (todayCoupons.length) {
    cHost.innerHTML = `<div class="section-label"><span>🎟️ BUGÜNKÜ AKTİF İZİN KUPONLARIN</span></div><div class="glass-card" style="display:flex;flex-direction:column;gap:8px;">` +
      todayCoupons.map(c => `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:12px;background:rgba(255,214,10,0.1);border:1px dashed rgba(255,214,10,0.45);font-size:0.84rem;font-weight:700;"><span>${esc(c.icon)} ${esc(c.name)}</span><span style="color:var(--gold);font-family:monospace;">${esc(c.code)}</span></div>`).join('') +
      `</div>`;
  } else {
    cHost.innerHTML = '';
  }

  const rGrid = document.getElementById('storeRewardsGrid');
  rGrid.innerHTML = '';
  s.customRewards.forEach(rw => {
    const dynPrice = adjustedPrice(rw.price);
    const card = document.createElement('div');
    card.className = 'store-item';
    card.innerHTML = `
      ${!rw.builtIn ? `<button class="del-btn" style="position:absolute;top:4px;right:4px;font-size:1rem;">×</button>` : ''}
      <div style="font-size:1.55rem;">${esc(rw.icon || '🎁')}</div>
      <div style="font-weight:700;font-size:0.84rem;">${esc(rw.name)}</div>
      <div class="store-price">${dynPrice} DP ${dynPrice !== rw.price ? `<span style="text-decoration:line-through;opacity:0.55;font-size:0.68rem;">${rw.price}</span>` : ''}</div>
    `;
    if (!rw.builtIn) {
      card.querySelector('.del-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        s.customRewards = s.customRewards.filter(x => x.id !== rw.id);
        saveState();
        renderStore();
      });
    }
    card.addEventListener('click', () => buyReward(rw, dynPrice));
    rGrid.appendChild(card);
  });

  const uGrid = document.getElementById('unlockablesGrid');
  uGrid.innerHTML = '';
  const allUn = [
    ...BIOMES.map(b => ({ ...b, kind: 'biome' })),
    ...PREMIUM_BGS.filter(b => b.cost > 0).map(b => ({ id: b.id, name: b.name, icon: '🎨', cost: b.cost, kind: 'bg' }))
  ];
  allUn.forEach(item => {
    const unlocked = s.unlockedItems.includes(item.id);
    const active = item.kind === 'biome' && s.activeBiome === item.id;
    const card = document.createElement('div');
    card.className = 'store-item';
    if (active) card.style.borderColor = 'var(--success)';
    card.innerHTML = `
      <div style="font-size:1.4rem;">${esc(item.icon)}</div>
      <div style="font-weight:700;font-size:0.82rem;">${esc(item.name)}</div>
      <div class="store-price" style="${unlocked ? 'color:var(--success);' : ''}">${active ? 'Aktif ✓' : unlocked ? 'Açıldı · Kullan' : `${item.cost} DP`}</div>
    `;
    card.addEventListener('click', () => {
      if (unlocked) {
        if (item.kind === 'biome') {
          s.activeBiome = item.id;
          saveState();
          ForestEngine.updateEcosystem();
          renderStore();
          showToast(`🌿 ${item.name} aktif!`);
        } else {
          const idx = PREMIUM_BGS.filter(b => s.unlockedItems.includes(b.id)).findIndex(b => b.id === item.id);
          if (idx !== -1) {
            s.theme = 'dark';
            s.bgIndex = idx;
            saveState();
            applyTheme();
            showToast(`🎨 ${item.name} uygulandı!`);
          }
        }
        return;
      }
      if (s.stats.coin < item.cost) return showToast(`❌ Yetersiz bakiye (${item.cost} DP gerekli).`);
      showConfirm({
        title: 'Kilit Aç',
        bodyHtml: `<b>${esc(item.name)}</b> kilidini <b>${item.cost} DP</b> ile açmak istiyor musun?`,
        onOk: () => {
          s.stats.coin -= item.cost;
          s.stats.totalDpSpent += item.cost;
          s.unlockedItems.push(item.id);
          if (item.kind === 'biome') s.activeBiome = item.id;
          saveState();
          triggerRender({ allowDropAnimation: false });
          celebratePurchase(item.icon, item.name, `${item.cost} DP ile kalıcı olarak açıldı!`);
        }
      });
    });
    uGrid.appendChild(card);
  });
}

/* VOICE TIME CAPSULE */
export function openVoiceCapsuleModal(customPrompt = null) {
  const s = store.state;
  if (customPrompt) document.getElementById('capsulePromptBox').textContent = `"${customPrompt}"`;
  document.getElementById('playCapsuleBtn').style.display = s.hasVoiceCapsule ? 'inline-flex' : 'none';
  document.getElementById('capsuleStatus').textContent = s.hasVoiceCapsule ? '✅ Kayıtlı ses kapsülün hazır.' : 'Henüz ses kapsülü kaydedilmedi.';
  document.getElementById('voiceCapsuleModal').classList.add('open');
}

export async function toggleRecordCapsule() {
  const btn = document.getElementById('recordCapsuleBtn');
  const st = document.getElementById('capsuleStatus');
  if (store.mediaRecorder && store.mediaRecorder.state === 'recording') {
    store.mediaRecorder.stop();
    return;
  }
  if (!navigator.mediaDevices || !window.MediaRecorder) {
    return showToast('Tarayıcı ses kaydını desteklemiyor.');
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    store.mediaRecorder = new MediaRecorder(stream);
    store.mediaRecorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
    store.mediaRecorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(chunks, { type: 'audio/webm' });
      await VoiceVault.saveBlob(blob);
      store.state.hasVoiceCapsule = true;
      saveState();
      btn.textContent = '⏺️ Yeniden Kaydet (15sn)';
      st.textContent = '✅ Zaman kapsülü kaydedildi!';
      document.getElementById('playCapsuleBtn').style.display = 'inline-flex';
      showToast('🎙️ Sesli zaman kapsülün güvenle saklandı!');
    };
    store.mediaRecorder.start();
    btn.textContent = '⏹️ Kaydı Bitir';
    st.textContent = '🔴 Kaydediliyor... (Maks 15 sn)';
    setTimeout(() => {
      if (store.mediaRecorder && store.mediaRecorder.state === 'recording') store.mediaRecorder.stop();
    }, 15000);
  } catch (e) {
    showToast('Mikrofon izni verilmedi.');
  }
}

export async function playVoiceCapsule() {
  try {
    const blob = await VoiceVault.loadBlob();
    if (!blob) return showToast('Kayıtlı ses kapsülü bulunamadı.');
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.play().catch(() => showToast('Ses oynatılamadı.'));
    showToast('🔊 Kendi sesin çalıyor...');
  } catch (e) {
    showToast('Ses kapsülü okunamadı.');
  }
}

/* MODALS & EXPORTS */
export function openSettingsModal() {
  const s = store.state;
  const p = s.userProfile;
  document.getElementById('set-name').value = p.name || '';
  document.getElementById('set-age').value = p.age || '';
  document.getElementById('set-height').value = p.height || '';
  document.getElementById('set-weight').value = p.weight || '';
  document.getElementById('set-wake').value = p.wake || '07:30';
  document.getElementById('set-sleep').value = p.sleep || '23:30';
  document.getElementById('set-work').value = p.work || '';
  document.getElementById('set-peak').value = p.peak || '';
  document.getElementById('set-triggers').value = p.triggers || '';
  document.getElementById('set-diet').value = p.diet || '';
  document.getElementById('set-goal').value = p.goal || '';
  document.getElementById('set-tone').value = p.tone || 'strategic';
  document.getElementById('set-climate').value = s.climateOverride || 'auto';
  document.getElementById('set-apikey').value = s.geminiKey || '';
  document.getElementById('set-model').value = s.geminiModel || DEFAULT_MODEL;
  document.getElementById('settingsModal').classList.add('open');
}

export function openCategoryModal(catId = null) {
  store.editingCatId = catId;
  const modal = document.getElementById('categoryModal');
  const delBtn = document.getElementById('deleteCatBtn');
  if (catId) {
    const c = store.state.customTypes.find(x => x.id === catId);
    document.getElementById('catModalTitle').textContent = 'Kategoriyi Düzenle';
    document.getElementById('cat-name').value = c ? c.label : '';
    document.getElementById('cat-color').value = c ? c.color : '#0A84FF';
    delBtn.style.display = catId === 'diger' ? 'none' : 'inline-flex';
  } else {
    document.getElementById('catModalTitle').textContent = 'Yeni Kategori';
    document.getElementById('cat-name').value = '';
    document.getElementById('cat-color').value = '#0A84FF';
    delBtn.style.display = 'none';
  }
  modal.classList.add('open');
}

export function openEditNoteModal(noteId) {
  const n = store.state.globalNotes.find(x => x.id === noteId);
  if (!n) return;
  store.editingNoteId = noteId;
  document.getElementById('edit-n-desc').value = n.desc;
  document.getElementById('edit-n-date').value = n.date || '';
  document.getElementById('edit-n-time').value = n.time || '';
  document.getElementById('edit-n-type').innerHTML = store.state.customTypes
    .map(c => `<option value="${esc(c.id)}" ${c.id === n.type ? 'selected' : ''}>${esc(c.label)}</option>`)
    .join('');
  document.getElementById('editNoteModal').classList.add('open');
}

export function exportJSON() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(store.state, null, 2)], { type: 'application/json' }));
  a.download = `lifeos-yedek-${todayISO()}.json`;
  a.click();
  showToast('💾 JSON yedeği indirildi.');
}

export function exportICS() {
  const iso = todayISO().replace(/-/g, '');
  let ics = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//LifeCenterAI//TR\r\n';
  store.state.schedule.forEach(t => {
    const [h, m] = (t.time || '12:00').split(':').map(Number);
    const start = `${iso}T${String(h).padStart(2, '0')}${String(m).padStart(2, '0')}00`;
    const em = h * 60 + m + 30;
    const end = `${iso}T${String(Math.floor(em / 60) % 24).padStart(2, '0')}${String(em % 60).padStart(2, '0')}00`;
    ics += `BEGIN:VEVENT\r\nUID:${t.id}@lifeos\r\nDTSTART:${start}\r\nDTEND:${end}\r\nSUMMARY:${t.desc.replace(/\n/g, ' ')}\r\nEND:VEVENT\r\n`;
  });
  ics += 'END:VCALENDAR';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = `lifeos-program-${todayISO()}.ics`;
  a.click();
  showToast('📆 Takvim (.ics) indirildi.');
}
