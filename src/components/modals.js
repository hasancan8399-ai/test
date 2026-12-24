import {
  esc,
  getTodayBlocks,
  nowMins,
  persist,
  PILLARS,
  PILLAR_COLORS,
  runtime,
  todayISO,
  uid,
  createEmptyState,
  hydrateState
} from '../core/state.js';
import { storage, downloadBackup } from '../core/storage.js';
import { audio } from '../core/audio.js';
import { askMorviaGuide, recalibrateRemainingDay, sliceIntoMicroSteps } from '../core/intelligence.js';
import { getLang, setLang, t, formatClock, formatDuration } from '../i18n/index.js';
import { ICONS } from './icons.js';

function pillarLabel(p) {
  if (p === 'vitality') return t('pillarVitality');
  if (p === 'growth') return t('pillarGrowth');
  if (p === 'life') return t('pillarLife');
  return t('pillarWork');
}

let toastTimer = null;
export function showToast(message, actionLabel, onAction, duration = 3600) {
  const host = document.getElementById('toast-host');
  if (!host) return;
  if (toastTimer) clearTimeout(toastTimer);
  host.innerHTML = `
    <div class="toast-pill" role="status" aria-live="polite">
      <span style="min-width:0; word-break:break-word;">${esc(message)}</span>
      ${actionLabel ? `<button type="button" id="toast-action-btn">${esc(actionLabel)}</button>` : ''}
    </div>
  `;
  if (actionLabel && onAction) {
    host.querySelector('#toast-action-btn')?.addEventListener('click', () => {
      onAction();
      host.innerHTML = '';
      if (toastTimer) clearTimeout(toastTimer);
    });
  }
  toastTimer = setTimeout(() => {
    host.innerHTML = '';
  }, duration);
}

let breathTimer = null;
export function closeSheet() {
  if (breathTimer) {
    clearInterval(breathTimer);
    breathTimer = null;
  }
  const backdrop = document.getElementById('sheet-backdrop');
  if (backdrop) {
    backdrop.classList.remove('open');
    backdrop.innerHTML = '';
  }
  audio.stopSoundscape();
  if (runtime.timer.intervalId) {
    clearInterval(runtime.timer.intervalId);
    runtime.timer.intervalId = null;
    runtime.timer.running = false;
  }
}

function openShell(html, ariaLabel = '') {
  const backdrop = document.getElementById('sheet-backdrop');
  if (!backdrop) return null;
  if (breathTimer) {
    clearInterval(breathTimer);
    breathTimer = null;
  }
  backdrop.innerHTML = `
    <div class="sheet-panel" role="dialog" aria-modal="true" aria-label="${esc(ariaLabel)}">
      <div class="sheet-handle"></div>
      ${html}
    </div>
  `;
  backdrop.classList.add('open');
  backdrop.onclick = (e) => {
    if (e.target === backdrop) closeSheet();
  };
  backdrop.querySelectorAll('[data-sheet-close]').forEach(btn => {
    btn.addEventListener('click', () => closeSheet());
  });
  return backdrop.querySelector('.sheet-panel');
}

function renderCustomTimePicker(prefix, selectedMins, hoursList) {
  const h = Math.floor(selectedMins / 60);
  const m = selectedMins % 60;
  const minsOpts = [0, 15, 30, 45];
  const nearestM = minsOpts.reduce((best, cur) => Math.abs(cur - m) < Math.abs(best - m) ? cur : best, 0);
  return `
    <div style="display:flex; flex-direction:column; gap:8px;">
      <div class="picker-grid" role="group">
        ${hoursList.map(hr => `
          <button type="button" class="picker-pill ${hr === h ? 'active' : ''}" data-${prefix}-hour="${hr}">${String(hr).padStart(2, '0')}</button>
        `).join('')}
      </div>
      <div class="picker-grid" role="group">
        ${minsOpts.map(mn => `
          <button type="button" class="picker-pill ${mn === nearestM ? 'active' : ''}" data-${prefix}-min="${mn}">:${String(mn).padStart(2, '0')}</button>
        `).join('')}
      </div>
    </div>
  `;
}

/* =====================================================================
   BLOCK COMPOSER / EDITOR SHEET
   ===================================================================== */
export function openBlockSheet(blockId, cb) {
  const existing = blockId ? runtime.state.blocks.find(b => b.id === blockId) : null;
  const draft = existing
    ? {
        title: existing.title,
        startMins: existing.startMins,
        durationMins: existing.durationMins,
        pillar: existing.pillar,
        pillarId: existing.pillarId || '',
        isAnchor: !!existing.isAnchor,
        microSteps: (existing.microSteps || []).map(x => ({ ...x }))
      }
    : {
        title: '',
        startMins: Math.min(22 * 60 + 30, Math.ceil(nowMins() / 15) * 15),
        durationMins: 30,
        pillar: 'work',
        pillarId: '',
        isAnchor: false,
        microSteps: []
      };

  const hours = Array.from({ length: 24 }, (_, i) => i); // 00..23
  const durations = [15, 25, 30, 45, 60, 90];

  const draw = () => {
    const panel = openShell(`
      <div class="sheet-head">
        <h2 class="sheet-title">${esc(existing ? t('blockEditTitle') : t('blockNewTitle'))}</h2>
        <button type="button" class="icon-btn" style="width:40px; height:40px;" data-sheet-close aria-label="${esc(t('close'))}">${ICONS.close(18)}</button>
      </div>
      <div style="display:flex; flex-direction:column; gap:16px;">
        <div>
          <label class="eyebrow" for="blk-title" style="display:block; margin-bottom:6px;">${esc(t('blockTitleLabel'))}</label>
          <input id="blk-title" class="input" type="text" maxlength="160" placeholder="${esc(t('blockTitlePlaceholder'))}" value="${esc(draft.title)}" />
        </div>

        <div>
          <div class="eyebrow" style="margin-bottom:6px;">${esc(t('blockStartLabel'))} · <span style="color:var(--accent-ink); font-variant-numeric:tabular-nums;">${esc(formatClock(draft.startMins))}</span></div>
          ${renderCustomTimePicker('blk', draft.startMins, hours)}
        </div>

        <div>
          <div class="eyebrow" style="margin-bottom:6px;">${esc(t('blockDurationLabel'))}</div>
          <div class="chip-row">
            ${durations.map(d => `<button type="button" class="chip chip-sm ${draft.durationMins === d ? 'active' : ''}" data-blk-dur="${d}">${esc(formatDuration(d))}</button>`).join('')}
          </div>
        </div>

        <div>
          <div class="eyebrow" style="margin-bottom:6px;">${esc(t('blockPillarLabel'))}</div>
          <div class="chip-row">
            ${PILLARS.map(p => `
              <button type="button" class="chip chip-sm ${draft.pillar === p ? 'active' : ''}" data-blk-pillar="${p}">
                <span class="pillar-dot" style="background:${PILLAR_COLORS[p]};"></span>
                ${esc(pillarLabel(p))}
              </button>
            `).join('')}
          </div>
        </div>

        ${runtime.state.pillars.length ? `
          <div>
            <div class="eyebrow" style="margin-bottom:6px;">${esc(t('blockNorthStarLabel'))}</div>
            <div class="chip-row">
              <button type="button" class="chip chip-sm ${!draft.pillarId ? 'active' : ''}" data-blk-ns="">${esc(t('blockNoLink'))}</button>
              ${runtime.state.pillars.map(ns => `
                <button type="button" class="chip chip-sm ${draft.pillarId === ns.id ? 'active' : ''}" data-blk-ns="${esc(ns.id)}">${esc(ns.title)}</button>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <div class="setting-group" style="margin:0;">
          <label class="setting-row" style="cursor:pointer;">
            <div>
              <div style="font-weight:700;">${esc(t('blockAnchorToggle'))}</div>
              <div class="muted" style="font-size:0.76rem; font-weight:500;">${esc(t('blockAnchorDesc'))}</div>
            </div>
            <input id="blk-anchor" class="switch" type="checkbox" ${draft.isAnchor ? 'checked' : ''} />
          </label>
        </div>

        <div>
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px;">
            <span class="eyebrow">${esc(t('blockMicroLabel'))}</span>
            <button type="button" class="btn btn-soft" style="min-height:32px; padding:0 10px; font-size:0.74rem;" data-blk-slice>${ICONS.bolt(13)} ${esc(t('blockSliceBtn'))}</button>
          </div>
          <div style="display:flex; flex-direction:column; gap:6px;">
            ${draft.microSteps.map((ms, idx) => `
              <div style="display:flex; gap:6px; align-items:center;">
                <input class="input" style="min-height:40px; font-size:0.86rem;" data-ms-idx="${idx}" value="${esc(ms.text)}" />
                <button type="button" class="icon-btn" style="width:38px; height:38px;" data-ms-del="${idx}" aria-label="${esc(t('delete'))}">${ICONS.trash(15)}</button>
              </div>
            `).join('')}
            <div style="display:flex; gap:6px;">
              <input id="ms-new-input" class="input" style="min-height:40px; font-size:0.86rem;" placeholder="${esc(t('blockMicroPlaceholder'))}" />
              <button type="button" class="btn btn-ghost" style="min-height:40px;" data-ms-add>${ICONS.plus(16)}</button>
            </div>
          </div>
        </div>

        <div style="display:flex; flex-direction:column; gap:8px;">
          <button type="button" class="btn btn-primary btn-lg btn-full" data-blk-save>${esc(t('save'))}</button>
          ${existing ? `
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
              <button type="button" class="btn btn-soft" data-blk-focus>${ICONS.focus(16)} ${esc(t('blockFocusBtn'))}</button>
              <button type="button" class="btn btn-danger-soft" data-blk-delete>${ICONS.trash(16)} ${esc(t('delete'))}</button>
            </div>
          ` : ''}
        </div>
      </div>
    `, existing ? t('blockEditTitle') : t('blockNewTitle'));
    if (!panel) return;

    const syncTitle = () => {
      const inp = panel.querySelector('#blk-title');
      if (inp) draft.title = inp.value;
    };

    panel.querySelector('#blk-title')?.addEventListener('input', (e) => { draft.title = e.target.value; });
    panel.querySelector('#blk-anchor')?.addEventListener('change', (e) => { draft.isAnchor = e.target.checked; });

    panel.querySelectorAll('[data-blk-hour]').forEach(btn => {
      btn.addEventListener('click', () => {
        syncTitle();
        draft.startMins = Number(btn.dataset.blkHour) * 60 + (draft.startMins % 60);
        draw();
      });
    });
    panel.querySelectorAll('[data-blk-min]').forEach(btn => {
      btn.addEventListener('click', () => {
        syncTitle();
        draft.startMins = Math.floor(draft.startMins / 60) * 60 + Number(btn.dataset.blkMin);
        draw();
      });
    });
    panel.querySelectorAll('[data-blk-dur]').forEach(btn => {
      btn.addEventListener('click', () => {
        syncTitle();
        draft.durationMins = Number(btn.dataset.blkDur);
        draw();
      });
    });
    panel.querySelectorAll('[data-blk-pillar]').forEach(btn => {
      btn.addEventListener('click', () => {
        syncTitle();
        draft.pillar = btn.dataset.blkPillar;
        draw();
      });
    });
    panel.querySelectorAll('[data-blk-ns]').forEach(btn => {
      btn.addEventListener('click', () => {
        syncTitle();
        draft.pillarId = btn.dataset.blkNs;
        draw();
      });
    });
    panel.querySelector('[data-blk-slice]')?.addEventListener('click', () => {
      syncTitle();
      const steps = sliceIntoMicroSteps(draft.title || 'Focus block', getLang());
      draft.microSteps = steps.map(text => ({ id: uid('ms'), text, done: false }));
      draw();
    });
    panel.querySelectorAll('[data-ms-idx]').forEach(inp => {
      inp.addEventListener('input', (e) => {
        const idx = Number(e.target.dataset.msIdx);
        if (draft.microSteps[idx]) draft.microSteps[idx].text = e.target.value;
      });
    });
    panel.querySelectorAll('[data-ms-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        syncTitle();
        draft.microSteps.splice(Number(btn.dataset.msDel), 1);
        draw();
      });
    });
    panel.querySelector('[data-ms-add]')?.addEventListener('click', () => {
      syncTitle();
      const inp = panel.querySelector('#ms-new-input');
      const v = inp?.value.trim();
      if (!v) return;
      draft.microSteps.push({ id: uid('ms'), text: v, done: false });
      draw();
    });

    panel.querySelector('[data-blk-save]')?.addEventListener('click', () => {
      syncTitle();
      const cleanTitle = draft.title.trim();
      if (!cleanTitle) {
        panel.querySelector('#blk-title')?.focus();
        return;
      }
      const micro = draft.microSteps.filter(x => x.text.trim());
      if (existing) {
        existing.title = cleanTitle.slice(0, 180);
        existing.startMins = draft.startMins;
        existing.durationMins = draft.durationMins;
        existing.pillar = draft.pillar;
        existing.pillarId = draft.pillarId;
        existing.isAnchor = draft.isAnchor;
        existing.microSteps = micro;
      } else {
        runtime.state.blocks.push({
          id: uid('blk'),
          title: cleanTitle.slice(0, 180),
          startMins: draft.startMins,
          durationMins: draft.durationMins,
          pillar: draft.pillar,
          pillarId: draft.pillarId,
          completed: false,
          completedAt: '',
          isAnchor: draft.isAnchor,
          deferredDate: '',
          microSteps: micro
        });
      }
      persist();
      audio.chime('tap');
      closeSheet();
      cb.onChange();
      if (!existing) showToast(t('blockAddedToast'));
    });

    panel.querySelector('[data-blk-focus]')?.addEventListener('click', () => {
      if (existing) openFocusSheet(existing.id, null, cb);
    });

    panel.querySelector('[data-blk-delete]')?.addEventListener('click', () => {
      if (!existing) return;
      const idx = runtime.state.blocks.findIndex(b => b.id === existing.id);
      if (idx === -1) return;
      const removed = runtime.state.blocks.splice(idx, 1)[0];
      persist();
      closeSheet();
      cb.onChange();
      showToast(t('blockDeletedToast'), t('undo'), () => {
        runtime.state.blocks.splice(idx, 0, removed);
        persist();
        cb.onChange();
        showToast(t('blockRestoredToast'));
      }, 5200);
    });
  };
  draw();
}

/* =====================================================================
   FOCUS SANCTUARY SHEET
   ===================================================================== */
export function openFocusSheet(blockId, overrideMins, cb) {
  const block = blockId ? runtime.state.blocks.find(b => b.id === blockId) : null;
  const presets = [2, 25, 50, 90];
  const initialMins = overrideMins || (block ? Math.min(90, Math.max(5, block.durationMins)) : 25);

  const tm = runtime.timer;
  if (tm.intervalId) clearInterval(tm.intervalId);
  tm.durationMins = initialMins;
  tm.totalMs = initialMins * 60000;
  tm.remainingMs = tm.totalMs;
  tm.running = !!overrideMins;
  tm.paused = false;
  tm.endAt = tm.running ? Date.now() + tm.remainingMs : 0;

  let activeScape = runtime.state.preferences.soundscape || 'off';
  const circumference = 2 * Math.PI * 102;

  const fmtMMSS = (ms) => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };

  const panel = openShell(`
    <div class="sheet-head">
      <div style="min-width:0;">
        <div class="eyebrow">${esc(t('focusTitle'))}</div>
        <h2 class="sheet-title" style="word-break:break-word;">${esc(block ? block.title : t('focusFreeSession'))}</h2>
      </div>
      <button type="button" class="icon-btn" style="width:40px; height:40px;" data-sheet-close aria-label="${esc(t('close'))}">${ICONS.close(18)}</button>
    </div>

    <div class="sanctuary-ring-wrap">
      <svg class="sanctuary-ring-svg" viewBox="0 0 228 228">
        <circle cx="114" cy="114" r="102" fill="none" stroke="var(--border-strong)" stroke-width="8" />
        <circle id="sanc-arc" cx="114" cy="114" r="102" fill="none" stroke="var(--accent)" stroke-width="8" stroke-linecap="round"
          stroke-dasharray="${circumference.toFixed(2)}" stroke-dashoffset="0" />
      </svg>
      <div style="text-align:center; z-index:1;">
        <div id="sanc-time" class="sanctuary-time">${fmtMMSS(tm.remainingMs)}</div>
        <div id="sanc-status" class="muted" style="font-size:0.8rem; font-weight:650; margin-top:6px;">
          ${esc(tm.running ? t('focusRunning') : t('focusReady'))}
        </div>
      </div>
    </div>

    <div style="display:flex; justify-content:center; gap:10px; margin-bottom:18px;">
      <button type="button" class="btn btn-primary btn-lg" id="sanc-toggle" style="min-width:140px;">
        ${tm.running ? ICONS.pause(18) : ICONS.play(18)} <span>${esc(tm.running ? t('pause') : t('start'))}</span>
      </button>
      <button type="button" class="btn btn-ghost btn-lg" id="sanc-reset">${esc(t('reset'))}</button>
    </div>

    <div style="margin-bottom:14px;">
      <div class="eyebrow" style="margin-bottom:6px;">${esc(t('focusPresetsLabel'))}</div>
      <div class="chip-row">
        ${presets.map(p => `<button type="button" class="chip chip-sm ${tm.durationMins === p ? 'active' : ''}" data-sanc-preset="${p}">${p}${esc(t('minUnit'))}</button>`).join('')}
      </div>
    </div>

    <div style="margin-bottom:16px;">
      <div class="eyebrow" style="margin-bottom:6px;">${esc(t('focusSoundLabel'))}</div>
      <div class="chip-row">
        ${[
          { id: 'off', label: t('soundOff') },
          { id: 'rain', label: t('soundRain') },
          { id: 'brown', label: t('soundBrown') },
          { id: 'drone', label: t('soundDrone') }
        ].map(sc => `<button type="button" class="chip chip-sm ${activeScape === sc.id ? 'active' : ''}" data-sanc-scape="${sc.id}">${esc(sc.label)}</button>`).join('')}
      </div>
    </div>

    <div style="display:flex; flex-direction:column; gap:8px;">
      ${block && !block.completed ? `<button type="button" class="btn btn-mint btn-lg btn-full" id="sanc-complete-blk">${ICONS.check(18)} ${esc(t('focusCompleteBtn'))}</button>` : ''}
      <button type="button" class="btn btn-ghost btn-full" id="sanc-finish-only">${esc(t('focusExitKeepBtn'))}</button>
    </div>
  `, t('focusTitle'));
  if (!panel) return;

  const arc = panel.querySelector('#sanc-arc');
  const timeEl = panel.querySelector('#sanc-time');
  const statusEl = panel.querySelector('#sanc-status');
  const toggleBtn = panel.querySelector('#sanc-toggle');

  const updateVisual = () => {
    const pct = tm.totalMs > 0 ? (tm.totalMs - tm.remainingMs) / tm.totalMs : 0;
    if (arc) arc.style.strokeDashoffset = (circumference * pct).toFixed(2);
    if (timeEl) timeEl.textContent = fmtMMSS(tm.remainingMs);
  };

  const logElapsed = () => {
    const elapsedMins = Math.max(0, Math.round((tm.totalMs - tm.remainingMs) / 60000));
    if (elapsedMins >= 1) {
      const iso = todayISO();
      const rec = runtime.state.history[iso] || { completed: 0, planned: 0, focusMins: 0, cyclesBroken: 0, mvdUsed: false };
      rec.focusMins = (rec.focusMins || 0) + elapsedMins;
      runtime.state.history[iso] = rec;
      runtime.state.metrics.totalFocusMins = (runtime.state.metrics.totalFocusMins || 0) + elapsedMins;
      persist();
      return elapsedMins;
    }
    return 0;
  };

  const startTick = () => {
    if (tm.intervalId) clearInterval(tm.intervalId);
    tm.intervalId = setInterval(() => {
      if (!tm.running) return;
      tm.remainingMs = Math.max(0, tm.endAt - Date.now());
      updateVisual();
      if (tm.remainingMs <= 0) {
        tm.running = false;
        clearInterval(tm.intervalId);
        tm.intervalId = null;
        audio.chime('complete');
        if (statusEl) statusEl.textContent = t('focusCompleteTitle');
        if (toggleBtn) toggleBtn.innerHTML = `${ICONS.play(18)} <span>${esc(t('start'))}</span>`;
        const logged = logElapsed();
        if (logged) showToast(t('focusLoggedToast', { mins: logged }));
      }
    }, 250);
  };

  if (tm.running) {
    audio.chime('ignite');
    if (activeScape !== 'off') audio.setSoundscape(activeScape);
    startTick();
  }
  updateVisual();

  toggleBtn?.addEventListener('click', () => {
    if (tm.running) {
      tm.running = false;
      tm.paused = true;
      tm.remainingMs = Math.max(0, tm.endAt - Date.now());
      if (tm.intervalId) { clearInterval(tm.intervalId); tm.intervalId = null; }
      audio.stopSoundscape();
      if (statusEl) statusEl.textContent = t('focusPaused');
      toggleBtn.innerHTML = `${ICONS.play(18)} <span>${esc(t('resume'))}</span>`;
    } else {
      if (tm.remainingMs <= 0) tm.remainingMs = tm.totalMs;
      tm.running = true;
      tm.paused = false;
      tm.endAt = Date.now() + tm.remainingMs;
      audio.chime('ignite');
      if (activeScape !== 'off') audio.setSoundscape(activeScape);
      if (statusEl) statusEl.textContent = t('focusRunning');
      toggleBtn.innerHTML = `${ICONS.pause(18)} <span>${esc(t('pause'))}</span>`;
      startTick();
    }
  });

  panel.querySelector('#sanc-reset')?.addEventListener('click', () => {
    tm.running = false;
    tm.paused = false;
    if (tm.intervalId) { clearInterval(tm.intervalId); tm.intervalId = null; }
    tm.remainingMs = tm.totalMs;
    if (statusEl) statusEl.textContent = t('focusReady');
    if (toggleBtn) toggleBtn.innerHTML = `${ICONS.play(18)} <span>${esc(t('start'))}</span>`;
    updateVisual();
  });

  panel.querySelectorAll('[data-sanc-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const m = Number(btn.dataset.sancPreset);
      tm.durationMins = m;
      tm.totalMs = m * 60000;
      tm.remainingMs = tm.totalMs;
      tm.running = false;
      if (tm.intervalId) { clearInterval(tm.intervalId); tm.intervalId = null; }
      if (statusEl) statusEl.textContent = t('focusReady');
      if (toggleBtn) toggleBtn.innerHTML = `${ICONS.play(18)} <span>${esc(t('start'))}</span>`;
      panel.querySelectorAll('[data-sanc-preset]').forEach(x => x.classList.toggle('active', x === btn));
      updateVisual();
    });
  });

  panel.querySelectorAll('[data-sanc-scape]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeScape = btn.dataset.sancScape;
      runtime.state.preferences.soundscape = activeScape;
      persist();
      panel.querySelectorAll('[data-sanc-scape]').forEach(x => x.classList.toggle('active', x === btn));
      if (tm.running) audio.setSoundscape(activeScape);
      else audio.stopSoundscape();
    });
  });

  panel.querySelector('#sanc-complete-blk')?.addEventListener('click', () => {
    const logged = logElapsed();
    closeSheet();
    if (block && !block.completed) cb.toggleBlock(block.id);
    if (logged) showToast(t('focusLoggedToast', { mins: logged }));
  });

  panel.querySelector('#sanc-finish-only')?.addEventListener('click', () => {
    const logged = logElapsed();
    closeSheet();
    cb.onChange();
    if (logged) showToast(t('focusLoggedToast', { mins: logged }));
  });
}

/* =====================================================================
   CYCLE-BREAKER RESCUE SHEET
   ===================================================================== */
export function openRescueSheet(cb) {
  const recordFriction = (type) => {
    runtime.state.frictionLog.push({ type, at: new Date().toISOString() });
    runtime.state.metrics.cyclesBroken = (runtime.state.metrics.cyclesBroken || 0) + 1;
    const iso = todayISO();
    const rec = runtime.state.history[iso] || { completed: 0, planned: 0, focusMins: 0, cyclesBroken: 0, mvdUsed: false };
    rec.cyclesBroken = (rec.cyclesBroken || 0) + 1;
    runtime.state.history[iso] = rec;
    persist();
  };

  const panel = openShell(`
    <div class="sheet-head">
      <div>
        <div class="eyebrow" style="color:var(--warm-ink);">${esc(t('rescueSheetTitle'))}</div>
        <h2 class="sheet-title">${esc(t('rescueTitle'))}</h2>
      </div>
      <button type="button" class="icon-btn" style="width:40px; height:40px;" data-sheet-close aria-label="${esc(t('close'))}">${ICONS.close(18)}</button>
    </div>
    <p class="muted" style="margin:0 0 14px 0; font-size:0.88rem;">${esc(t('rescueSheetSub'))}</p>
    <div class="rescue-grid">
      <button type="button" class="rescue-option" data-rescue="overwhelmed">
        <span style="width:42px; height:42px; border-radius:14px; background:var(--accent-soft); color:var(--accent-ink); display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;">${ICONS.layers(20)}</span>
        <div>
          <div style="font-weight:750; font-size:0.95rem;">${esc(t('rescueOverwhelmed'))}</div>
          <div class="muted" style="font-size:0.8rem; margin-top:2px;">${esc(t('rescueOverwhelmedDesc'))}</div>
        </div>
      </button>
      <button type="button" class="rescue-option" data-rescue="distracted">
        <span style="width:42px; height:42px; border-radius:14px; background:var(--warm-soft); color:var(--warm-ink); display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;">${ICONS.wind(20)}</span>
        <div>
          <div style="font-weight:750; font-size:0.95rem;">${esc(t('rescueDistracted'))}</div>
          <div class="muted" style="font-size:0.8rem; margin-top:2px;">${esc(t('rescueDistractedDesc'))}</div>
        </div>
      </button>
      <button type="button" class="rescue-option" data-rescue="lowEnergy">
        <span style="width:42px; height:42px; border-radius:14px; background:var(--mint-soft); color:var(--mint-ink); display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;">${ICONS.moon(20)}</span>
        <div>
          <div style="font-weight:750; font-size:0.95rem;">${esc(t('rescueLowEnergy'))}</div>
          <div class="muted" style="font-size:0.8rem; margin-top:2px;">${esc(t('rescueLowEnergyDesc'))}</div>
        </div>
      </button>
      <button type="button" class="rescue-option" data-rescue="behind">
        <span style="width:42px; height:42px; border-radius:14px; background:var(--rose-soft); color:var(--rose-ink); display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;">${ICONS.calendarArrow(20)}</span>
        <div>
          <div style="font-weight:750; font-size:0.95rem;">${esc(t('rescueBehind'))}</div>
          <div class="muted" style="font-size:0.8rem; margin-top:2px;">${esc(t('rescueBehindDesc'))}</div>
        </div>
      </button>
    </div>
  `, t('rescueSheetTitle'));
  if (!panel) return;

  panel.querySelector('[data-rescue="overwhelmed"]')?.addEventListener('click', () => {
    recordFriction('overwhelmed');
    const next = getTodayBlocks().find(b => !b.completed);
    if (next) {
      next.microSteps = sliceIntoMicroSteps(next.title, getLang()).map(text => ({ id: uid('ms'), text, done: false }));
      persist();
    }
    closeSheet();
    cb.switchTab('now');
    showToast(t('rescueSlicedToast'));
  });

  panel.querySelector('[data-rescue="distracted"]')?.addEventListener('click', () => {
    recordFriction('distracted');
    let secs = 30;
    const bp = openShell(`
      <div class="sheet-head">
        <h2 class="sheet-title">${esc(t('rescueBreathTitle'))}</h2>
        <button type="button" class="icon-btn" style="width:40px; height:40px;" data-sheet-close aria-label="${esc(t('close'))}">${ICONS.close(18)}</button>
      </div>
      <div style="text-align:center;">
        <div class="breath-orb"><span id="breath-sec">${secs}</span></div>
        <p class="muted" style="max-width:340px; margin:0 auto 18px auto; font-size:0.9rem;">${esc(t('rescueBreathCue'))}</p>
        <button type="button" class="btn btn-warm btn-lg btn-full" id="breath-start-btn">${ICONS.bolt(17)} ${esc(t('rescueBreathStart'))}</button>
      </div>
    `, t('rescueBreathTitle'));
    if (!bp) return;
    breathTimer = setInterval(() => {
      secs = Math.max(0, secs - 1);
      const num = bp.querySelector('#breath-sec');
      if (num) num.textContent = String(secs);
      if (secs <= 0 && breathTimer) {
        clearInterval(breathTimer);
        breathTimer = null;
      }
    }, 1000);
    bp.querySelector('#breath-start-btn')?.addEventListener('click', () => {
      const next = getTodayBlocks().find(b => !b.completed);
      openFocusSheet(next?.id || null, 2, cb);
    });
  });

  panel.querySelector('[data-rescue="lowEnergy"]')?.addEventListener('click', () => {
    recordFriction('lowEnergy');
    runtime.state.mvdDate = todayISO();
    const tmr = new Date();
    tmr.setDate(tmr.getDate() + 1);
    const tmrISO = todayISO(tmr);
    const openNonAnchor = getTodayBlocks().filter(b => !b.completed && !b.isAnchor);
    openNonAnchor.slice(1).forEach(b => { b.deferredDate = tmrISO; });
    persist();
    closeSheet();
    cb.switchTab('now');
    showToast(t('rescueMvdToast'));
  });

  panel.querySelector('[data-rescue="behind"]')?.addEventListener('click', () => {
    recordFriction('behind');
    const res = recalibrateRemainingDay();
    persist();
    closeSheet();
    cb.switchTab('day');
    showToast(res.deferred > 0 ? t('deferredNotice', { count: res.deferred }) : t('recalibratedToast'));
  });
}

/* =====================================================================
   PILLAR COMPOSER / EDITOR SHEET
   ===================================================================== */
export function openPillarSheet(pillarId, cb) {
  const existing = pillarId ? runtime.state.pillars.find(p => p.id === pillarId) : null;
  const draft = existing
    ? { title: existing.title, pillar: existing.pillar, targetWeeklyMins: existing.targetWeeklyMins || 180 }
    : { title: '', pillar: 'growth', targetWeeklyMins: 180 };

  const targets = [90, 150, 180, 240, 300, 420];
  const draw = () => {
    const panel = openShell(`
      <div class="sheet-head">
        <h2 class="sheet-title">${esc(existing ? t('pillarEditTitle') : t('pillarNewTitle'))}</h2>
        <button type="button" class="icon-btn" style="width:40px; height:40px;" data-sheet-close aria-label="${esc(t('close'))}">${ICONS.close(18)}</button>
      </div>
      <div style="display:flex; flex-direction:column; gap:16px;">
        <div>
          <label class="eyebrow" for="pil-title" style="display:block; margin-bottom:6px;">${esc(t('pillarNameLabel'))}</label>
          <input id="pil-title" class="input" type="text" maxlength="100" placeholder="${esc(t('pillarNamePlaceholder'))}" value="${esc(draft.title)}" />
        </div>
        <div>
          <div class="eyebrow" style="margin-bottom:6px;">${esc(t('blockPillarLabel'))}</div>
          <div class="chip-row">
            ${PILLARS.map(p => `
              <button type="button" class="chip chip-sm ${draft.pillar === p ? 'active' : ''}" data-pil-cat="${p}">
                <span class="pillar-dot" style="background:${PILLAR_COLORS[p]};"></span>
                ${esc(pillarLabel(p))}
              </button>
            `).join('')}
          </div>
        </div>
        <div>
          <div class="eyebrow" style="margin-bottom:6px;">${esc(t('pillarWeeklyLabel'))}</div>
          <div class="chip-row">
            ${targets.map(mins => `<button type="button" class="chip chip-sm ${draft.targetWeeklyMins === mins ? 'active' : ''}" data-pil-tgt="${mins}">${esc(formatDuration(mins))}</button>`).join('')}
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-lg btn-full" data-pil-save>${esc(t('save'))}</button>
        ${existing ? `<button type="button" class="btn btn-danger-soft btn-full" data-pil-del>${ICONS.trash(16)} ${esc(t('delete'))}</button>` : ''}
      </div>
    `, existing ? t('pillarEditTitle') : t('pillarNewTitle'));
    if (!panel) return;

    const sync = () => {
      const i = panel.querySelector('#pil-title');
      if (i) draft.title = i.value;
    };
    panel.querySelector('#pil-title')?.addEventListener('input', (e) => { draft.title = e.target.value; });
    panel.querySelectorAll('[data-pil-cat]').forEach(btn => btn.addEventListener('click', () => { sync(); draft.pillar = btn.dataset.pilCat; draw(); }));
    panel.querySelectorAll('[data-pil-tgt]').forEach(btn => btn.addEventListener('click', () => { sync(); draft.targetWeeklyMins = Number(btn.dataset.pilTgt); draw(); }));

    panel.querySelector('[data-pil-save]')?.addEventListener('click', () => {
      sync();
      const title = draft.title.trim();
      if (!title) { panel.querySelector('#pil-title')?.focus(); return; }
      if (existing) {
        existing.title = title;
        existing.pillar = draft.pillar;
        existing.targetWeeklyMins = draft.targetWeeklyMins;
      } else {
        runtime.state.pillars.push({
          id: uid('pil'),
          title,
          pillar: draft.pillar,
          targetWeeklyMins: draft.targetWeeklyMins,
          totalCompletedMins: 0,
          completedBlocks: 0
        });
      }
      persist();
      closeSheet();
      cb.onChange();
    });

    panel.querySelector('[data-pil-del]')?.addEventListener('click', () => {
      if (!existing) return;
      runtime.state.pillars = runtime.state.pillars.filter(p => p.id !== existing.id);
      persist();
      closeSheet();
      cb.onChange();
    });
  };
  draw();
}

/* =====================================================================
   MORVIA GUIDE SHEET (Offline Intelligence + Optional Cloud AI)
   ===================================================================== */
export function openGuideSheet(cb) {
  const s = runtime.state;
  const draw = () => {
    const msgs = s.guideMessages;
    const plan = runtime.guidePendingPlan;
    const panel = openShell(`
      <div class="sheet-head">
        <div>
          <div class="eyebrow" style="color:var(--accent-ink);">${esc(t('guideTitle'))}</div>
          <div class="muted" style="font-size:0.76rem;">${esc(t('guideSub'))}</div>
        </div>
        <button type="button" class="icon-btn" style="width:40px; height:40px;" data-sheet-close aria-label="${esc(t('close'))}">${ICONS.close(18)}</button>
      </div>

      <div class="guide-log" id="guide-log">
        ${msgs.length ? msgs.map(m => `
          <div class="guide-bubble ${m.role === 'user' ? 'user' : 'assistant'}">${esc(m.text).replace(/\n/g, '<br/>')}</div>
        `).join('') : `
          <div class="guide-bubble assistant">${esc(t('guideWelcome'))}</div>
        `}
        ${plan && plan.length ? `
          <div class="card card-tight" style="background:var(--accent-soft); border-color:var(--accent); display:flex; flex-direction:column; gap:8px;">
            <div style="font-size:0.82rem; font-weight:750;">${esc(t('guidePlanReady', { count: plan.length }))}</div>
            ${plan.map(b => `
              <div style="display:flex; justify-content:space-between; font-size:0.8rem; gap:8px;">
                <span style="min-width:0; word-break:break-word;">${esc(b.title)}</span>
                <span class="muted" style="flex-shrink:0; font-variant-numeric:tabular-nums;">${esc(formatClock(b.startMins))}</span>
              </div>
            `).join('')}
            <button type="button" class="btn btn-primary btn-full" id="guide-apply-plan">${ICONS.check(16)} ${esc(t('apply'))}</button>
          </div>
        ` : ''}
      </div>

      <div class="chip-row" style="margin:10px 0;">
        ${[
          t('guideChipPlan'),
          t('guideChipShrink'),
          t('guideChipReset'),
          t('guideChipPrioritize')
        ].map(chip => `<button type="button" class="chip chip-sm" data-guide-chip="${esc(chip)}">${esc(chip)}</button>`).join('')}
      </div>

      <form id="guide-form" style="display:flex; gap:8px; align-items:center;">
        <input id="guide-input" class="input" type="text" maxlength="240" placeholder="${esc(t('guidePlaceholder'))}" />
        <button type="submit" class="btn btn-primary" style="flex-shrink:0;" aria-label="${esc(t('send'))}">${ICONS.send(17)}</button>
      </form>
    `, t('guideTitle'));
    if (!panel) return;

    const logEl = panel.querySelector('#guide-log');
    if (logEl) logEl.scrollTop = logEl.scrollHeight;

    const sendPrompt = async (txt) => {
      const q = txt.trim();
      if (!q) return;
      s.guideMessages.push({ role: 'user', text: q });
      runtime.guidePendingPlan = null;
      draw();
      const res = await askMorviaGuide(q);
      s.guideMessages.push({ role: 'assistant', text: res.text });
      if (s.guideMessages.length > 30) s.guideMessages = s.guideMessages.slice(-30);
      runtime.guidePendingPlan = res.suggestedBlocks || null;
      persist();
      draw();
    };

    panel.querySelector('#guide-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = panel.querySelector('#guide-input');
      if (inp?.value.trim()) sendPrompt(inp.value);
    });
    panel.querySelectorAll('[data-guide-chip]').forEach(btn => {
      btn.addEventListener('click', () => sendPrompt(btn.dataset.guideChip));
    });
    panel.querySelector('#guide-apply-plan')?.addEventListener('click', () => {
      const planBlocks = runtime.guidePendingPlan;
      if (!planBlocks?.length) return;
      const existingTitles = new Set(getTodayBlocks().filter(x => !x.completed).map(x => x.title.toLowerCase().trim()));
      const fresh = planBlocks.filter(b => !existingTitles.has(b.title.toLowerCase().trim()));
      fresh.forEach(b => runtime.state.blocks.push(b));
      runtime.guidePendingPlan = null;
      persist();
      closeSheet();
      cb.switchTab('day');
      showToast(t('guideAppliedToast'));
    });
  };
  draw();
}

/* =====================================================================
   SETTINGS SHEET
   ===================================================================== */
export function openSettingsSheet(cb) {
  let confirmReset = false;
  const draw = () => {
    const s = runtime.state;
    const lang = getLang();
    const theme = s.preferences.theme;
    const wakeHours = [5, 6, 7, 8, 9, 10];
    const windHours = [20, 21, 22, 23];

    const panel = openShell(`
      <div class="sheet-head">
        <h2 class="sheet-title">${esc(t('settingsTitle'))}</h2>
        <button type="button" class="icon-btn" style="width:40px; height:40px;" data-sheet-close aria-label="${esc(t('close'))}">${ICONS.close(18)}</button>
      </div>

      <div class="setting-group">
        <div class="setting-row">
          <span>${esc(t('setLanguage'))}</span>
          <div class="segmented">
            <button type="button" class="seg-btn ${lang === 'en' ? 'active' : ''}" data-set-lang="en">EN</button>
            <button type="button" class="seg-btn ${lang === 'tr' ? 'active' : ''}" data-set-lang="tr">TR</button>
          </div>
        </div>
        <div class="setting-row" style="flex-wrap:wrap;">
          <span>${esc(t('setTheme'))}</span>
          <div class="segmented">
            <button type="button" class="seg-btn ${theme === 'dark' ? 'active' : ''}" data-set-theme="dark">${esc(t('themeDark'))}</button>
            <button type="button" class="seg-btn ${theme === 'light' ? 'active' : ''}" data-set-theme="light">${esc(t('themeLight'))}</button>
            <button type="button" class="seg-btn ${theme === 'oled' ? 'active' : ''}" data-set-theme="oled">${esc(t('themeOled'))}</button>
          </div>
        </div>
        <label class="setting-row" style="cursor:pointer;">
          <span>${esc(t('setSound'))}</span>
          <input id="set-sound" class="switch" type="checkbox" ${s.preferences.soundEnabled ? 'checked' : ''} />
        </label>
      </div>

      <div class="eyebrow" style="margin:12px 0 6px 2px;">${esc(t('setRhythmGroup'))}</div>
      <div class="setting-group" style="padding:12px 14px; display:flex; flex-direction:column; gap:12px;">
        <div>
          <label class="eyebrow" for="set-name" style="display:block; margin-bottom:5px;">${esc(t('setProfileName'))}</label>
          <input id="set-name" class="input" type="text" maxlength="40" value="${esc(s.profile.name)}" />
        </div>
        <div>
          <div class="eyebrow" style="margin-bottom:6px;">${esc(t('setWake'))} · ${esc(formatClock(s.profile.wakeMins))}</div>
          <div class="picker-grid">
            ${wakeHours.map(h => `<button type="button" class="picker-pill ${Math.floor(s.profile.wakeMins / 60) === h ? 'active' : ''}" data-set-wake="${h * 60 + 30}">${esc(formatClock(h * 60 + 30))}</button>`).join('')}
          </div>
        </div>
        <div>
          <div class="eyebrow" style="margin-bottom:6px;">${esc(t('setWindDown'))} · ${esc(formatClock(s.profile.windDownMins))}</div>
          <div class="picker-grid">
            ${windHours.map(h => `<button type="button" class="picker-pill ${Math.floor(s.profile.windDownMins / 60) === h ? 'active' : ''}" data-set-wind="${h * 60}">${esc(formatClock(h * 60))}</button>`).join('')}
          </div>
        </div>
      </div>

      <div class="eyebrow" style="margin:12px 0 6px 2px;">${esc(t('setAiGroup'))}</div>
      <div class="setting-group" style="padding:12px 14px; display:flex; flex-direction:column; gap:10px;">
        <div class="muted" style="font-size:0.78rem; line-height:1.45;">${esc(t('setAiNote'))}</div>
        <div class="segmented" style="width:100%; justify-content:space-between;">
          <button type="button" class="seg-btn ${s.aiConfig.provider === 'local' ? 'active' : ''}" style="flex:1;" data-ai-prov="local">${esc(t('setAiLocal'))}</button>
          <button type="button" class="seg-btn ${s.aiConfig.provider === 'gemini' ? 'active' : ''}" style="flex:1;" data-ai-prov="gemini">${esc(t('setAiGemini'))}</button>
          <button type="button" class="seg-btn ${s.aiConfig.provider === 'openai' ? 'active' : ''}" style="flex:1;" data-ai-prov="openai">${esc(t('setAiOpenAI'))}</button>
        </div>
        ${s.aiConfig.provider !== 'local' ? `
          <input id="ai-model" class="input" type="text" placeholder="${esc(t('setAiModel'))}" value="${esc(s.aiConfig.model)}" />
          ${s.aiConfig.provider === 'openai' ? `<input id="ai-endpoint" class="input" type="url" placeholder="${esc(t('setAiEndpoint'))}" value="${esc(s.aiConfig.endpoint)}" />` : ''}
          <input id="ai-key" class="input" type="password" placeholder="${esc(t('setAiKey'))}" value="${esc(s.aiConfig.apiKey)}" autocomplete="off" />
        ` : ''}
      </div>

      <div class="eyebrow" style="margin:12px 0 6px 2px;">${esc(t('setDataGroup'))}</div>
      <div style="display:flex; flex-direction:column; gap:8px;">
        <button type="button" class="btn btn-soft btn-full" id="set-load-sample">${ICONS.star(16)} ${esc(t('setLoadSample'))}</button>
        <div style="display:flex; flex-wrap:wrap; gap:8px;">
          <button type="button" class="btn btn-ghost" style="flex:1 1 160px; white-space:normal; line-height:1.25; padding:8px 12px; text-align:center;" id="set-export">${ICONS.download(16)} <span>${esc(t('setExport'))}</span></button>
          <label class="btn btn-ghost" style="flex:1 1 160px; white-space:normal; line-height:1.25; padding:8px 12px; text-align:center; cursor:pointer;">
            ${ICONS.upload(16)} <span>${esc(t('setImport'))}</span>
            <input id="set-import-file" type="file" accept="application/json" style="display:none;" />
          </label>
        </div>
        ${!confirmReset ? `
          <button type="button" class="btn btn-danger-soft btn-full" id="set-reset-init">${ICONS.trash(16)} ${esc(t('setReset'))}</button>
        ` : `
          <div class="card card-tight" style="background:var(--rose-soft); border-color:var(--rose); display:flex; flex-direction:column; gap:8px;">
            <div style="font-size:0.82rem; font-weight:650; color:var(--rose-ink);">${esc(t('setResetConfirm'))}</div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
              <button type="button" class="btn btn-ghost" id="set-reset-cancel">${esc(t('cancel'))}</button>
              <button type="button" class="btn" style="background:var(--rose); color:#fff;" id="set-reset-confirm">${esc(t('setResetBtn'))}</button>
            </div>
          </div>
        `}
      </div>
    `, t('settingsTitle'));
    if (!panel) return;

    panel.querySelectorAll('[data-set-lang]').forEach(btn => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.setLang;
        s.preferences.lang = next;
        setLang(next);
        persist();
        cb.onChange();
        draw();
      });
    });

    panel.querySelectorAll('[data-set-theme]').forEach(btn => {
      btn.addEventListener('click', () => {
        cb.setTheme(btn.dataset.setTheme);
        draw();
      });
    });

    panel.querySelector('#set-sound')?.addEventListener('change', (e) => {
      s.preferences.soundEnabled = e.target.checked;
      persist();
    });

    panel.querySelector('#set-name')?.addEventListener('input', (e) => {
      s.profile.name = e.target.value.slice(0, 40);
      persist();
      cb.onChange();
    });

    panel.querySelectorAll('[data-set-wake]').forEach(btn => {
      btn.addEventListener('click', () => {
        s.profile.wakeMins = Number(btn.dataset.setWake);
        persist();
        cb.onChange();
        draw();
      });
    });

    panel.querySelectorAll('[data-set-wind]').forEach(btn => {
      btn.addEventListener('click', () => {
        s.profile.windDownMins = Number(btn.dataset.setWind);
        persist();
        cb.onChange();
        draw();
      });
    });

    panel.querySelectorAll('[data-ai-prov]').forEach(btn => {
      btn.addEventListener('click', () => {
        s.aiConfig.provider = btn.dataset.aiProv;
        persist();
        draw();
      });
    });
    panel.querySelector('#ai-model')?.addEventListener('input', (e) => { s.aiConfig.model = e.target.value.trim(); persist(); });
    panel.querySelector('#ai-endpoint')?.addEventListener('input', (e) => { s.aiConfig.endpoint = e.target.value.trim(); persist(); });
    panel.querySelector('#ai-key')?.addEventListener('input', (e) => { s.aiConfig.apiKey = e.target.value.trim(); persist(); });

    panel.querySelector('#set-load-sample')?.addEventListener('click', () => {
      closeSheet();
      cb.loadSample();
    });

    panel.querySelector('#set-export')?.addEventListener('click', () => {
      downloadBackup(runtime.state);
      showToast(t('exportSuccess'));
    });

    panel.querySelector('#set-import-file')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        runtime.state = hydrateState(parsed);
        setLang(runtime.state.preferences.lang);
        cb.setTheme(runtime.state.preferences.theme);
        persist();
        closeSheet();
        cb.onChange();
        showToast(t('importSuccess'));
      } catch {
        showToast(t('importError'));
      }
    });

    panel.querySelector('#set-reset-init')?.addEventListener('click', () => { confirmReset = true; draw(); });
    panel.querySelector('#set-reset-cancel')?.addEventListener('click', () => { confirmReset = false; draw(); });
    panel.querySelector('#set-reset-confirm')?.addEventListener('click', () => {
      storage.clear();
      runtime.state = createEmptyState(getLang());
      runtime.onboardingStep = 0;
      runtime.onboardingDraft = { name: '', cycle: 'heavy', wakeMins: 450, windDownMins: 1350, goal: '', task: '' };
      closeSheet();
      cb.onChange();
      showToast(t('resetSuccess'));
    });
  };
  draw();
}
