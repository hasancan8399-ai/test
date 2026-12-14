import { store, todayISO, saveState } from './state.js?v=16';

/** Nöro-ekonomi hızlı tik koruma çarpanı (arka planda çalışır). */
export function getNeuroMultiplier() {
  const s = store.state;
  const cutoff = Date.now() - 10 * 60000;
  s.recentTaskCompletions = (s.recentTaskCompletions || []).filter(ts => ts > cutoff);
  const c = s.recentTaskCompletions.length;
  if (c >= 6) return { mult: 0.4 };
  if (c >= 4) return { mult: 0.7 };
  return { mult: 1.0 };
}

/** Ağırlıklı günlük ilerleme metrikleri (%60 Görev · %25 Odak · %15 Su). */
export function computeMetrics() {
  const s = store.state;
  const totalTasks = s.schedule.length;
  const doneTasks = s.schedule.filter(t => t.completed).length;
  const taskPct = totalTasks === 0 ? 0 : Math.round((doneTasks / totalTasks) * 100);
  const waterPct = Math.min(100, Math.round((s.water / Math.max(1, s.waterGoal)) * 100));
  const pomoPct = Math.min(100, Math.round((s.pomoCount / Math.max(1, s.pomoGoal)) * 100));
  const globalPct = totalTasks > 0
    ? Math.round(taskPct * 0.60 + pomoPct * 0.25 + waterPct * 0.15)
    : Math.round(pomoPct * 0.60 + waterPct * 0.40);
  return { totalTasks, doneTasks, taskPct, waterPct, pomoPct, globalPct };
}

/** Kişisel Hayat Borsası günlük OHLC endeks güncellemesi. */
export function updateStockIndex(globalPct) {
  const s = store.state;
  const iso = todayISO();
  const last = s.stockHistory[s.stockHistory.length - 1];
  const isSameDay = last && last.date === iso;
  const baseOpen = last ? (isSameDay ? last.open : last.close) : 100;
  const deltaPts = (globalPct - 35) * 0.16 + s.stats.days * 0.25;
  const closeVal = Math.max(40, Number((baseOpen + deltaPts).toFixed(2)));
  const prevHigh = isSameDay ? last.high : Math.max(baseOpen, closeVal) + 1.1;
  const prevLow = isSameDay ? last.low : Math.min(baseOpen, closeVal) - 0.8;

  const entry = {
    date: iso,
    open: baseOpen,
    close: closeVal,
    high: Number(Math.max(prevHigh, baseOpen, closeVal).toFixed(2)),
    low: Number(Math.min(prevLow, baseOpen, closeVal).toFixed(2))
  };

  if (isSameDay) s.stockHistory[s.stockHistory.length - 1] = entry;
  else s.stockHistory.push(entry);
  if (s.stockHistory.length > 30) s.stockHistory.shift();
}

export function getMarketPriceFactor() {
  const hist = store.state.stockHistory;
  const cur = hist[hist.length - 1];
  if (!cur) {
    return { factor: 1.0, pctChange: 0, isBull: true, state: 'neutral', color: 'var(--text-muted)', label: 'Dengeli Piyasa' };
  }
  const pctChange = cur.open ? ((cur.close - cur.open) / cur.open) * 100 : 0;
  if (pctChange >= 2) {
    return { factor: 0.85, pctChange, isBull: true, state: 'bull', color: 'var(--success-ink)', label: 'Boğa (-%15 İndirim)' };
  }
  if (pctChange <= -2) {
    return { factor: 1.2, pctChange, isBull: false, state: 'bear', color: 'var(--danger-ink)', label: 'Ayı (+%20 Pahalı)' };
  }
  return { factor: 1.0, pctChange, isBull: pctChange >= 0, state: 'neutral', color: 'var(--text-muted)', label: 'Dengeli Piyasa' };
}

export function adjustedPrice(basePrice) {
  return Math.max(5, Math.round(basePrice * getMarketPriceFactor().factor));
}

/** Çakışmasız yatay orman konumu seçer (%16 - %84 arası). */
export function pickFreeForestSlotX() {
  const active = (store.state.forestEntities || []).filter(e => !e.harvested);
  const candidateSlots = [18, 28, 38, 48, 58, 68, 78, 23, 33, 43, 53, 63, 73, 83];
  const free = candidateSlots.filter(slot => active.every(e => Math.abs((e.x || 50) - slot) >= 7));
  if (free.length) return free[Math.floor(Math.random() * free.length)];
  return 18 + Math.floor(Math.random() * 64);
}

/**
 * %10 barajlarına göre tohum ekler veya geri alma durumunda son hasat edilmemiş tohumu geri çeker.
 */
export function reconcileSeedsWithProgress(globalPct, { allowDropAnimation = false, onSeedSpawned = null, onSeedRolledBack = null } = {}) {
  const s = store.state;
  const curBucket = Math.floor(globalPct / 10);
  const prevBucket = Math.floor((s.lastSeedPct || 0) / 10);

  if (curBucket > prevBucket && globalPct > 0) {
    const toAdd = curBucket - prevBucket;
    s.lastSeedPct = curBucket * 10;
    const spawned = [];
    for (let i = 0; i < toAdd; i++) {
      const landingX = pickFreeForestSlotX();
      const newSeed = {
        id: Date.now() + Math.floor(Math.random() * 9999) + i,
        dropTime: Date.now(),
        harvested: false,
        frozen: false,
        x: landingX
      };
      s.forestEntities.push(newSeed);
      spawned.push(newSeed);
    }
    saveState();
    if (onSeedSpawned) onSeedSpawned(spawned, allowDropAnimation);
  } else if (curBucket < prevBucket) {
    const toRemove = prevBucket - curBucket;
    let removed = 0;
    for (let i = s.forestEntities.length - 1; i >= 0 && removed < toRemove; i--) {
      if (!s.forestEntities[i].harvested && !s.forestEntities[i].frozen) {
        s.forestEntities.splice(i, 1);
        removed++;
      }
    }
    s.lastSeedPct = curBucket * 10;
    saveState();
    if (removed > 0 && onSeedRolledBack) onSeedRolledBack(removed);
  }
}
