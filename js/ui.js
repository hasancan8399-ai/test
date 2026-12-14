import {
  store, PREMIUM_BGS, BIOMES, DEFAULT_MODEL, VoiceVault, esc, todayISO, saveState
} from './state.js?v=16';
import { SoundEngine } from './audio.js?v=16';
import { getMarketPriceFactor, adjustedPrice } from './economy.js?v=16';
import { FXEngine, ForestEngine } from './forest.js?v=16';
import { ICONS } from './icons.js?v=16';

let renderCallback = null;
export function setUIRenderCallback(fn) {
  renderCallback = fn;
}

function triggerRender(opts = { allowDropAnimation: false }) {
  if (renderCallback) renderCallback(opts);
}

/** Tekli Dynamic Island hap bildirimi (isteğe bağlı Geri Al / İzle butonuyla). */
export function showToast(msg, { actionLabel = null, onAction = null, duration = 3400 } = {}) {
  const stack = document.getElementById('toastStack');
  if (!stack) return;
  if (store.toastTimer) clearTimeout(store.toastTimer);
  stack.innerHTML = '';

  const pill = document.createElement('div');
  pill.className = 'toast-pill';
  const span = document.createElement('span');
  span.textContent = msg;
  pill.appendChild(span);

  if (actionLabel && typeof onAction === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action-btn';
    btn.textContent = actionLabel;
    btn.addEventListener('click', () => {
      if (store.toastTimer) clearTimeout(store.toastTimer);
      stack.innerHTML = '';
      onAction();
    });
    pill.appendChild(btn);
  }

  stack.appendChild(pill);
  store.toastTimer = setTimeout(() => {
    pill.style.opacity = '0';
    pill.style.transition = 'opacity 0.22s ease';
    setTimeout(() => {
      if (pill.parentElement === stack) stack.innerHTML = '';
    }, 230);
  }, duration);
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

/** Bottom sheet backdrop-click & swipe-down close controller. */
export function initBottomSheets() {
  document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.remove('open');
    });
    const grabber = backdrop.querySelector('.sheet-grabber');
    if (grabber) {
      let startY = 0;
      grabber.addEventListener('touchstart', (e) => {
        startY = e.touches[0].clientY;
      }, { passive: true });
      grabber.addEventListener('touchend', (e) => {
        if (e.changedTouches[0].clientY - startY > 45) backdrop.classList.remove('open');
      }, { passive: true });
    }
  });
}

export function applyTheme() {
  const s = store.state;
  const body = document.body;
  const meta = document.getElementById('themeColorMeta');
  if (s.theme === 'light') {
    body.classList.add('light-mode');
    if (meta) meta.setAttribute('content', '#F2F4F9');
    body.style.backgroundImage = 'var(--bg-gradient)';
  } else {
    body.classList.remove('light-mode');
    if (meta) meta.setAttribute('content', '#05060b');
    const un = PREMIUM_BGS.filter(b => s.unlockedItems.includes(b.id));
    body.style.backgroundImage = (un[s.bgIndex % Math.max(1, un.length)] || PREMIUM_BGS[0]).css;
  }

  const h = new Date().getHours();
  const greet = h >= 5 && h < 11 ? 'Günaydın' : h >= 11 && h < 18 ? 'İyi günler' : h >= 18 && h < 22 ? 'İyi akşamlar' : 'İyi geceler';
  const namePart = s.userProfile.name ? `, ${s.userProfile.name}` : '';
  const titleEl = document.getElementById('mainTitle');
  if (titleEl) titleEl.textContent = `${greet}${namePart}`;

  const dpPill = document.getElementById('headerDpPill');
  if (dpPill) dpPill.textContent = `${s.stats.coin} DP`;
  const streakPill = document.getElementById('headerStreakPill');
  if (streakPill) streakPill.textContent = `🔥 ${s.stats.days} gün`;

  const sideDp = document.getElementById('sidebarDp');
  if (sideDp) sideDp.textContent = `${s.stats.coin} DP`;
  const sideStreak = document.getElementById('sidebarStreak');
  if (sideStreak) sideStreak.textContent = `🔥 ${s.stats.days} gün`;

  const themeToggle = document.getElementById('set-theme-toggle');
  if (themeToggle) themeToggle.checked = s.theme === 'light';
  const soundToggle = document.getElementById('set-sound-toggle');
  if (soundToggle) soundToggle.checked = !!s.soundEnabled;

  if (ForestEngine.ctx) ForestEngine.draw();
}

/* ANALYTICS: STOCK CHART + ROLLING 24-WEEK FULL-WIDTH HEATMAP */
export function renderStockChart() {
  const s = store.state;
  const svg = document.getElementById('stockChartSvg');
  if (!svg) return;
  const hist = s.stockHistory.length >= 2
    ? s.stockHistory
    : [{ date: 'Başlangıç', open: 100, close: 100, high: 102, low: 98 }, s.stockHistory[0]];
  const cur = hist[hist.length - 1];
  const mkt = getMarketPriceFactor();

  const owner = s.userProfile.name ? s.userProfile.name.toUpperCase() : 'DİSİPLİN';
  document.getElementById('stockTickerLabel').textContent = `LIFEOS · ${owner} ENDEKSİ`;
  document.getElementById('stockPriceVal').innerHTML = `${cur.close.toFixed(2)} <span style="font-size:0.8rem;color:var(--text-muted);">PTS</span>`;
  const deltaEl = document.getElementById('stockDeltaBadge');
  deltaEl.className = `stock-delta ${mkt.isBull ? 'bull' : 'bear'}`;
  deltaEl.textContent = `${mkt.pctChange >= 0 ? '+' : ''}${mkt.pctChange.toFixed(1)}% ${mkt.isBull ? 'Boğa' : 'Ayı'}`;

  const impactEl = document.getElementById('marketImpactBadge');
  impactEl.textContent = `Mağaza: ${mkt.label}`;
  impactEl.style.color = mkt.color;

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
  const monthsRow = document.getElementById('heatmapMonths');
  if (grid) {
    grid.innerHTML = '';
    const today = new Date();
    const todayStr = todayISO(today);
    // Align end to upcoming Sunday so 24 columns x 7 rows = 168 days fit symmetrically
    const dayOfWeek = (today.getDay() + 6) % 7; // Mon=0..Sun=6
    const endD = new Date(today);
    endD.setDate(today.getDate() + (6 - dayOfWeek));
    const startD = new Date(endD);
    startD.setDate(endD.getDate() - 167);

    const tooltip = document.getElementById('heatmapTooltip');
    document.getElementById('heatmapStartLabel').textContent = `${todayISO(startD)} → ${todayStr}`;

    if (monthsRow) {
      const mLabels = [];
      for (let w = 0; w < 24; w += 4) {
        const md = new Date(startD);
        md.setDate(startD.getDate() + w * 7);
        mLabels.push(md.toLocaleDateString('tr-TR', { month: 'short' }));
      }
      monthsRow.innerHTML = mLabels.map(l => `<span>${esc(l)}</span>`).join('');
    }

    for (let i = 0; i < 168; i++) {
      const d = new Date(startD);
      d.setDate(startD.getDate() + i);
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
          : `${iso} · %${pct}${rec ? ` (Odak ${rec.pomo} · Su ${rec.water})` : ''}`;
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
    const calInNum = Number(s.inputs.in) || 0;
    const calOutNum = Number(s.inputs.out) || 0;
    if (calInNum > 0 || calOutNum > 0) {
      insights.push(`🔥 <b>Bugünkü Kalori Dengesi:</b> Alınan ${calInNum} kcal · Yakılan ${calOutNum} kcal · Net <b>${calInNum - calOutNum} kcal</b>.`);
    }
    insights.push(`💎 <b>Ödül Özeti:</b> Toplam <b>${s.stats.totalDpEarned} DP</b> kazanıldı, <b>${s.stats.totalDpSpent} DP</b> harcandı · Devrilen Boss: <b>${s.stats.bossesDefeated || 0}</b>.`);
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
      tbl.innerHTML = `<thead><tr><th>Tarih</th><th>Skor</th><th>Kg</th><th>Kalori</th><th>Odak</th></tr></thead><tbody>` +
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
  if (s.stats.coin < price) return showToast(`Yetersiz bakiye: ${price} DP gerekiyor.`);
  showConfirm({
    title: 'Ödül Satın Al',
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

  const mkt = getMarketPriceFactor();
  const nb = document.getElementById('marketStoreBadge');
  if (nb) {
    nb.textContent = mkt.label;
    nb.style.color = mkt.color;
  }

  document.getElementById('freezePriceLabel').textContent = `${adjustedPrice(100)} DP`;

  const cHost = document.getElementById('activeCouponsHost');
  const todayCoupons = (s.activeCoupons || []).filter(c => c.date === todayISO());
  if (todayCoupons.length) {
    cHost.innerHTML = `<div class="section-label"><span>🎟️ BUGÜNKÜ AKTİF KUPONLARIN</span></div><div class="glass-card" style="display:flex;flex-direction:column;gap:8px;">` +
      todayCoupons.map(c => `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:12px;background:rgba(255,214,10,0.1);border:1px dashed rgba(255,214,10,0.45);font-size:0.84rem;font-weight:700;"><span>${esc(c.icon)} ${esc(c.name)}</span><span style="color:var(--gold-ink);font-family:monospace;">${esc(c.code)}</span></div>`).join('') +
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
      ${!rw.builtIn ? `<button type="button" class="del-btn" aria-label="Ödülü sil" style="position:absolute;top:6px;right:6px;width:30px;height:30px;border:none;background:transparent;color:var(--danger-ink);font-size:1.1rem;cursor:pointer;">×</button>` : ''}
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

  // Always add a dashed "+ Yeni Ödül" card so 2-column grid stays balanced
  const addCard = document.createElement('button');
  addCard.type = 'button';
  addCard.className = 'store-item dashed';
  addCard.innerHTML = `${ICONS.plus(22)}<span style="font-size:0.82rem;font-weight:700;">Özel Ödül Ekle</span>`;
  addCard.addEventListener('click', () => document.getElementById('rewardModal').classList.add('open'));
  rGrid.appendChild(addCard);

  const uGrid = document.getElementById('unlockablesGrid');
  uGrid.innerHTML = '';
  const allUn = [
    ...BIOMES.map(b => ({ ...b, kind: 'biome' })),
    ...PREMIUM_BGS.filter(b => b.cost > 0).map(b => ({ id: b.id, name: b.name, swatch: b.swatch, cost: b.cost, kind: 'bg' }))
  ];
  allUn.forEach(item => {
    const unlocked = s.unlockedItems.includes(item.id);
    const activeBiome = item.kind === 'biome' && s.activeBiome === item.id;
    const unBgs = PREMIUM_BGS.filter(b => s.unlockedItems.includes(b.id));
    const activeBgObj = unBgs[s.bgIndex % Math.max(1, unBgs.length)];
    const activeBg = item.kind === 'bg' && s.theme === 'dark' && activeBgObj?.id === item.id;
    const isActive = activeBiome || activeBg;

    const card = document.createElement('div');
    card.className = 'store-item';
    if (isActive) card.style.borderColor = 'var(--success)';

    const visual = item.kind === 'bg'
      ? `<div class="theme-swatch" style="background:${item.swatch};"></div>`
      : `<div class="theme-swatch" style="background:${item.swatch};display:flex;align-items:center;justify-content:center;font-size:1.25rem;">${esc(item.icon)}</div>`;

    card.innerHTML = `
      ${visual}
      <div style="font-weight:700;font-size:0.82rem;">${esc(item.name)}</div>
      <div class="store-price ${unlocked ? 'unlocked' : ''}">${isActive ? 'Aktif ✓' : unlocked ? 'Açıldı · Kullan' : `${item.cost} DP`}</div>
    `;
    card.addEventListener('click', () => {
      if (unlocked) {
        if (item.kind === 'biome') {
          s.activeBiome = item.id;
          saveState();
          ForestEngine.updateEcosystem();
          renderStore();
          showToast(`${item.name} biyomu aktif!`);
        } else {
          const idx = PREMIUM_BGS.filter(b => s.unlockedItems.includes(b.id)).findIndex(b => b.id === item.id);
          if (idx !== -1) {
            s.theme = 'dark';
            s.bgIndex = idx;
            saveState();
            applyTheme();
            renderStore();
            showToast(`${item.name} teması uygulandı!`);
          }
        }
        return;
      }
      if (s.stats.coin < item.cost) return showToast(`Yetersiz bakiye (${item.cost} DP gerekli).`);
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
          celebratePurchase(item.icon || '✨', item.name, `${item.cost} DP ile kalıcı olarak açıldı!`);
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
      btn.textContent = 'Yeniden Kaydet (15sn)';
      st.textContent = '✅ Zaman kapsülü kaydedildi!';
      document.getElementById('playCapsuleBtn').style.display = 'inline-flex';
      showToast('Sesli zaman kapsülün güvenle saklandı!');
    };
    store.mediaRecorder.start();
    btn.textContent = 'Kaydı Bitir';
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
    showToast('Kendi sesin çalıyor...');
  } catch (e) {
    showToast('Ses kapsülü okunamadı.');
  }
}

/* GROUPED SETTINGS & ONBOARDING */
export function openSettingsModal() {
  const s = store.state;
  const p = s.userProfile;
  document.getElementById('set-theme-toggle').checked = s.theme === 'light';
  document.getElementById('set-sound-toggle').checked = !!s.soundEnabled;

  const bgSel = document.getElementById('set-bg-select');
  if (bgSel) {
    const unlockedBgs = PREMIUM_BGS.filter(b => s.unlockedItems.includes(b.id));
    bgSel.innerHTML = unlockedBgs.map((b, i) => `<option value="${i}">${esc(b.name)}</option>`).join('');
    bgSel.value = String(s.bgIndex % Math.max(1, unlockedBgs.length));
  }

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

export function maybeOpenOnboarding() {
  if (store.state.onboardingDone) return;
  store.onboardingStep = 0;
  renderOnboardingStep();
  document.getElementById('onboardingModal')?.classList.add('open');
}

export function renderOnboardingStep() {
  const host = document.getElementById('onboardingBody');
  const stepLbl = document.getElementById('onboardingStepLabel');
  const nextBtn = document.getElementById('onboardingNextBtn');
  const skipBtn = document.getElementById('onboardingSkipBtn');
  if (!host) return;
  const p = store.state.userProfile;
  const step = store.onboardingStep;
  stepLbl.textContent = `Adım ${step + 1} / 4`;

  if (step === 0) {
    host.innerHTML = `
      <h4 style="margin:0 0 6px 0;">Sana nasıl hitap edelim?</h4>
      <p style="font-size:0.84rem;color:var(--text-muted);margin:0 0 12px 0;">LifeOS gününü senin ritmine göre kurar. İsmini ve ana hedefini yazabilirsin.</p>
      <input type="text" id="ob-name" class="glass-input" style="width:100%;margin-bottom:10px;" placeholder="İsmin (Örn: Deniz)" value="${esc(p.name)}">
      <input type="text" id="ob-goal" class="glass-input" style="width:100%;" placeholder="Ana hedefin (Örn: İstikrarlı odak)" value="${esc(p.goal)}">
    `;
    nextBtn.textContent = 'Devam Et';
    skipBtn.style.display = 'inline-flex';
  } else if (step === 1) {
    host.innerHTML = `
      <h4 style="margin:0 0 6px 0;">Günlük ritmin nasıl?</h4>
      <p style="font-size:0.84rem;color:var(--text-muted);margin:0 0 12px 0;">Gölgelerin ve günlük planın bu saat aralığına göre hesaplanır.</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <label style="font-size:0.8rem;font-weight:700;">Uyanma<input type="time" id="ob-wake" class="glass-input" style="width:100%;margin-top:4px;" value="${esc(p.wake || '07:30')}"></label>
        <label style="font-size:0.8rem;font-weight:700;">Uyuma<input type="time" id="ob-sleep" class="glass-input" style="width:100%;margin-top:4px;" value="${esc(p.sleep || '23:30')}"></label>
      </div>
    `;
    nextBtn.textContent = 'Devam Et';
  } else if (step === 2) {
    host.innerHTML = `
      <h4 style="margin:0 0 6px 0;">İsteğe bağlı: Jarvis API Anahtarı</h4>
      <p style="font-size:0.84rem;color:var(--text-muted);margin:0 0 12px 0;">Gemini API anahtarı eklersen Jarvis senin için akıllı günlük planlar oluşturur. İstersen boş bırakıp daha sonra Ayarlar'dan ekleyebilirsin.</p>
      <input type="password" id="ob-apikey" class="glass-input" style="width:100%;" placeholder="AIzaSy... (İsteğe bağlı)" value="${esc(store.state.geminiKey)}">
    `;
    nextBtn.textContent = 'Devam Et';
  } else {
    host.innerHTML = `
      <h4 style="margin:0 0 6px 0;">Her şey hazır! 🌱</h4>
      <p style="font-size:0.85rem;color:var(--text-muted);margin:0;">Görevlerini tamamla, elmanı olgunlaştır ve ormanına tohumlar ek. Her adımın puan ve ödül getirsin.</p>
    `;
    nextBtn.textContent = 'Başlayalım';
    skipBtn.style.display = 'none';
  }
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
  showToast('JSON yedeği indirildi.');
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
  showToast('Takvim (.ics) indirildi.');
}
