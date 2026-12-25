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
import { askMorviaGuide, GEMINI_MODELS, parseBrainDump, recalibrateRemainingDay, sliceIntoMicroSteps, testCloudConnection } from '../core/intelligence.js';
import { getLang, setLang, t, formatClock, formatDuration } from '../i18n/index.js';
import { ICONS } from './icons.js';
import { generateFutureCardAsync } from './horizon-canvas.js';

const WAKE_SLOTS = [330, 360, 390, 420, 450, 480, 510, 540, 570, 600]; // 05:30 .. 10:00 every 30m
const WIND_SLOTS = [1200, 1230, 1260, 1290, 1320, 1350, 1380, 1410]; // 20:00 .. 23:30 every 30m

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
let activeRecognition = null;
let priorFocusEl = null;

export function closeSheet() {
  if (breathTimer) {
    clearInterval(breathTimer);
    breathTimer = null;
  }
  if (activeRecognition) {
    try { activeRecognition.stop(); } catch {}
    activeRecognition = null;
  }
  const backdrop = document.getElementById('sheet-backdrop');
  if (backdrop && backdrop.classList.contains('open')) {
    audio.sheetClose();
    backdrop.classList.remove('open', 'no-anim');
    backdrop.innerHTML = '';
  }
  document.body.classList.remove('sheet-open');
  audio.stopSoundscape();
  if (runtime.timer.intervalId) {
    clearInterval(runtime.timer.intervalId);
    runtime.timer.intervalId = null;
    runtime.timer.running = false;
  }
  if (priorFocusEl && typeof priorFocusEl.focus === 'function' && document.contains(priorFocusEl)) {
    try { priorFocusEl.focus({ preventScroll: true }); } catch {}
    priorFocusEl = null;
  }
}

/**
 * ZERO-FLICKER Sheet Shell (FIXED #7B):
 * If a sheet is already open, preserves scroll position and swaps inner content
 * WITHOUT re-triggering backdrop/panel entrance animations!
 */
function openShell(html, ariaLabel = '') {
  const backdrop = document.getElementById('sheet-backdrop');
  if (!backdrop) return null;
  if (breathTimer) {
    clearInterval(breathTimer);
    breathTimer = null;
  }

  const alreadyOpen = backdrop.classList.contains('open');
  const existingPanel = alreadyOpen ? backdrop.querySelector('.sheet-panel') : null;

  if (existingPanel) {
    const prevScroll = existingPanel.scrollTop;
    existingPanel.classList.add('no-anim');
    existingPanel.setAttribute('aria-label', ariaLabel);
    existingPanel.innerHTML = `<div class="sheet-handle"></div>${html}`;
    existingPanel.scrollTop = prevScroll;
    existingPanel.querySelectorAll('[data-sheet-close]').forEach(btn => {
      btn.addEventListener('click', () => closeSheet());
    });
    return existingPanel;
  }

  if (!alreadyOpen) {
    priorFocusEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  backdrop.classList.remove('no-anim');
  backdrop.innerHTML = `
    <div class="sheet-panel" role="dialog" aria-modal="true" aria-label="${esc(ariaLabel)}">
      <div class="sheet-handle"></div>
      ${html}
    </div>
  `;
  backdrop.classList.add('open');
  document.body.classList.add('sheet-open');
  audio.sheetOpen();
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
      <div class="time-grid-6" role="group">
        ${hoursList.map(hr => `
          <button type="button" class="picker-pill ${hr === h ? 'active' : ''}" data-${prefix}-hour="${hr}">${String(hr).padStart(2, '0')}</button>
        `).join('')}
      </div>
      <div class="time-grid-4" role="group">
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

  const hours = Array.from({ length: 24 }, (_, i) => i);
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
    panel.querySelectorAll('[data-blk-hour]').forEach(btn => btn.addEventListener('click', () => { syncTitle(); draft.startMins = Number(btn.dataset.blkHour) * 60 + (draft.startMins % 60); draw(); }));
    panel.querySelectorAll('[data-blk-min]').forEach(btn => btn.addEventListener('click', () => { syncTitle(); draft.startMins = Math.floor(draft.startMins / 60) * 60 + Number(btn.dataset.blkMin); draw(); }));
    panel.querySelectorAll('[data-blk-dur]').forEach(btn => btn.addEventListener('click', () => { syncTitle(); draft.durationMins = Number(btn.dataset.blkDur); draw(); }));
    panel.querySelectorAll('[data-blk-pillar]').forEach(btn => btn.addEventListener('click', () => { syncTitle(); draft.pillar = btn.dataset.blkPillar; draw(); }));
    panel.querySelectorAll('[data-blk-ns]').forEach(btn => btn.addEventListener('click', () => { syncTitle(); draft.pillarId = btn.dataset.blkNs; draw(); }));
    panel.querySelector('[data-blk-slice]')?.addEventListener('click', () => {
      syncTitle();
      draft.microSteps = sliceIntoMicroSteps(draft.title || 'Focus block', getLang()).map(text => ({ id: uid('ms'), text, done: false }));
      draw();
    });
    panel.querySelectorAll('[data-ms-idx]').forEach(inp => inp.addEventListener('input', (e) => {
      const idx = Number(e.target.dataset.msIdx);
      if (draft.microSteps[idx]) draft.microSteps[idx].text = e.target.value;
    }));
    panel.querySelectorAll('[data-ms-del]').forEach(btn => btn.addEventListener('click', () => { syncTitle(); draft.microSteps.splice(Number(btn.dataset.msDel), 1); draw(); }));
    panel.querySelector('[data-ms-add]')?.addEventListener('click', () => {
      syncTitle();
      const v = panel.querySelector('#ms-new-input')?.value.trim();
      if (!v) return;
      draft.microSteps.push({ id: uid('ms'), text: v, done: false });
      draw();
    });

    panel.querySelector('[data-blk-save]')?.addEventListener('click', () => {
      syncTitle();
      const cleanTitle = draft.title.trim();
      if (!cleanTitle) { panel.querySelector('#blk-title')?.focus(); return; }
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
   10-SECOND VOICE / TEXT BRAIN DUMP SHEET
   ===================================================================== */
export function openBrainDumpSheet(cb) {
  let rawText = '';
  let preview = null;
  let recording = false;

  const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

  const draw = () => {
    const energyLabel = preview
      ? (preview.energy === 'low' ? t('dumpEnergyLow') : preview.energy === 'high' ? t('dumpEnergyHigh') : t('dumpEnergySteady'))
      : '';
    const energyClass = preview?.energy === 'low' ? 'warm' : preview?.energy === 'high' ? 'mint' : 'accent';

    const panel = openShell(`
      <div class="sheet-head">
        <div>
          <div class="eyebrow" style="color:var(--accent-ink);">${esc(t('ritualDumpBtn'))}</div>
          <h2 class="sheet-title">${esc(t('dumpTitle'))}</h2>
        </div>
        <button type="button" class="icon-btn" style="width:40px; height:40px;" data-sheet-close aria-label="${esc(t('close'))}">${ICONS.close(18)}</button>
      </div>
      <p class="muted" style="margin:0 0 12px 0; font-size:0.86rem;">${esc(t('dumpSub'))}</p>

      <div style="display:flex; align-items:center; gap:10px; margin-bottom:10px; flex-wrap:wrap;">
        <button type="button" class="mic-btn ${recording ? 'recording' : ''}" id="dump-mic-btn">
          ${ICONS.mic(17)} <span>${esc(recording ? t('dumpMicStop') : t('dumpMicStart'))}</span>
        </button>
        ${!SR ? `<span class="muted" style="font-size:0.74rem;">${esc(t('dumpMicUnsupported'))}</span>` : ''}
      </div>

      <textarea id="dump-textarea" class="input" maxlength="500" placeholder="${esc(t('dumpPlaceholder'))}">${esc(rawText)}</textarea>

      <div style="margin:10px 0;">
        <div class="eyebrow" style="margin-bottom:6px;">${esc(t('dumpSamplesLabel'))}</div>
        <div class="chip-row">
          ${[t('dumpSample1'), t('dumpSample2'), t('dumpSample3')].map((smp, idx) => `
            <button type="button" class="chip chip-sm" data-dump-sample="${idx}" style="white-space:normal; text-align:left; line-height:1.3; padding:6px 10px;">
              ${esc(smp.length > 46 ? `${smp.slice(0, 43)}…` : smp)}
            </button>
          `).join('')}
        </div>
      </div>

      <button type="button" class="btn btn-primary btn-full" id="dump-build-btn">${ICONS.guide(17)} ${esc(t('dumpBuildBtn'))}</button>

      ${preview && preview.blocks.length ? `
        <div class="card card-tight" style="margin-top:14px; background:var(--accent-soft); border-color:var(--accent); display:flex; flex-direction:column; gap:8px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
            <span class="pill ${energyClass}">${esc(energyLabel)}</span>
            <span class="muted" style="font-size:0.76rem; font-weight:700;">${preview.blocks.length}</span>
          </div>
          ${preview.blocks.map(b => `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:6px 8px; border-radius:10px; background:var(--surface);">
              <span style="font-size:0.84rem; font-weight:650; min-width:0; word-break:break-word;">${esc(b.title)}</span>
              <span class="muted" style="font-size:0.76rem; font-variant-numeric:tabular-nums; flex-shrink:0;">${esc(formatClock(b.startMins))} · ${esc(formatDuration(b.durationMins))}</span>
            </div>
          `).join('')}
          <button type="button" class="btn btn-mint btn-lg btn-full" id="dump-apply-btn">
            ${ICONS.check(17)} ${esc(t('dumpApplyBtn', { count: preview.blocks.length }))}
          </button>
        </div>
      ` : ''}
    `, t('dumpTitle'));
    if (!panel) return;

    const samples = [t('dumpSample1'), t('dumpSample2'), t('dumpSample3')];
    const ta = panel.querySelector('#dump-textarea');
    ta?.addEventListener('input', (e) => { rawText = e.target.value; });

    panel.querySelectorAll('[data-dump-sample]').forEach(btn => {
      btn.addEventListener('click', () => {
        rawText = samples[Number(btn.dataset.dumpSample)];
        preview = parseBrainDump(rawText, getLang());
        draw();
      });
    });

    panel.querySelector('#dump-mic-btn')?.addEventListener('click', () => {
      if (!SR) { ta?.focus(); return; }
      if (recording && activeRecognition) {
        try { activeRecognition.stop(); } catch {}
        recording = false;
        draw();
        return;
      }
      try {
        const rec = new SR();
        rec.lang = getLang() === 'tr' ? 'tr-TR' : 'en-US';
        rec.interimResults = false;
        rec.onresult = (evt) => {
          const spoken = evt.results?.[0]?.[0]?.transcript || '';
          rawText = rawText ? `${rawText}, ${spoken}` : spoken;
          preview = parseBrainDump(rawText, getLang());
          recording = false;
          draw();
        };
        rec.onerror = () => { recording = false; draw(); };
        rec.onend = () => { recording = false; activeRecognition = null; };
        activeRecognition = rec;
        recording = true;
        rec.start();
        draw();
      } catch {
        recording = false;
        draw();
      }
    });

    panel.querySelector('#dump-build-btn')?.addEventListener('click', () => {
      if (ta) rawText = ta.value;
      if (!rawText.trim()) { showToast(t('dumpEmptyError')); ta?.focus(); return; }
      preview = parseBrainDump(rawText, getLang());
      draw();
    });

    panel.querySelector('#dump-apply-btn')?.addEventListener('click', () => {
      if (!preview?.blocks?.length) return;
      preview.blocks.forEach(b => runtime.state.blocks.push(b));
      persist();
      audio.chime('ignite');
      const count = preview.blocks.length;
      closeSheet();
      cb.switchTab('day');
      showToast(t('dumpAppliedToast', { count }));
    });
  };
  draw();
}

/* =====================================================================
   45-SECOND EVENING SHUTDOWN & TOMORROW KEYSTONE RITUAL
   ===================================================================== */
export function openShutdownSheet(cb) {
  let step = 0;
  const openBlocks = getTodayBlocks().filter(b => !b.completed);
  const doneBlocks = getTodayBlocks().filter(b => b.completed);
  const rolloverSet = new Set(openBlocks.map(b => b.id));
  const todayRec = runtime.state.history[todayISO()] || { focusMins: 0, cyclesBroken: 0 };
  let keystoneTitle = runtime.state.tomorrowKeystone?.title || openBlocks[0]?.title || '';

  const draw = () => {
    let body = '';
    if (step === 0) {
      body = `
        <div class="eyebrow" style="color:var(--mint-ink);">${esc(t('shutdownStepLabel', { step: 1 }))}</div>
        <h3 style="margin:4px 0 6px 0; font-size:1.25rem; font-weight:780;">${esc(t('shutdown1Title'))}</h3>
        <p class="muted" style="margin:0 0 14px 0; font-size:0.88rem;">${esc(t('shutdown1Sub'))}</p>
        <div class="pill mint" style="margin-bottom:12px;">
          ${esc(t('shutdown1Stats', { done: doneBlocks.length, mins: formatDuration(todayRec.focusMins || 0), cycles: todayRec.cyclesBroken || 0 }))}
        </div>
        ${doneBlocks.length ? `
          <div style="display:flex; flex-direction:column; gap:6px; margin-bottom:16px;">
            ${doneBlocks.slice(0, 6).map(b => `
              <div class="card card-tight" style="padding:10px 12px; display:flex; align-items:center; gap:10px; background:var(--mint-soft); border-color:transparent;">
                <span style="color:var(--mint-ink);">${ICONS.check(16)}</span>
                <span style="font-size:0.88rem; font-weight:650;">${esc(b.title)}</span>
              </div>
            `).join('')}
          </div>
        ` : `
          <div class="card card-tight" style="margin-bottom:16px; background:var(--surface-subtle);">
            <div class="muted" style="font-size:0.88rem;">${esc(t('shutdown1Zero'))}</div>
          </div>
        `}
        <button type="button" class="btn btn-primary btn-lg btn-full" id="sd-next">${esc(t('continue'))} ${ICONS.arrowRight(17)}</button>
      `;
    } else if (step === 1) {
      body = `
        <div class="eyebrow" style="color:var(--warm-ink);">${esc(t('shutdownStepLabel', { step: 2 }))}</div>
        <h3 style="margin:4px 0 6px 0; font-size:1.25rem; font-weight:780;">${esc(t('shutdown2Title'))}</h3>
        <p class="muted" style="margin:0 0 14px 0; font-size:0.88rem;">${esc(t('shutdown2Sub'))}</p>
        ${openBlocks.length ? `
          <div style="display:flex; flex-direction:column; gap:8px; margin-bottom:16px;">
            ${openBlocks.map(b => {
              const checked = rolloverSet.has(b.id);
              return `
                <button type="button" class="micro-row" data-sd-roll="${esc(b.id)}" style="${checked ? 'border-color:var(--accent); background:var(--accent-soft);' : ''}">
                  <span class="micro-check" style="${checked ? 'background:var(--accent); border-color:var(--accent); color:#fff;' : ''}">${checked ? ICONS.check(12) : ''}</span>
                  <span style="flex:1; min-width:0; word-break:break-word;">${esc(b.title)}</span>
                </button>
              `;
            }).join('')}
          </div>
        ` : `
          <div class="card card-tight" style="margin-bottom:16px; background:var(--mint-soft); border-color:transparent;">
            <div style="font-weight:650; font-size:0.9rem; color:var(--mint-ink);">${esc(t('shutdown2None'))}</div>
          </div>
        `}
        <div style="display:grid; grid-template-columns:1fr 2fr; gap:8px;">
          <button type="button" class="btn btn-ghost btn-lg" id="sd-back">${esc(t('back'))}</button>
          <button type="button" class="btn btn-primary btn-lg" id="sd-next">${esc(t('continue'))} ${ICONS.arrowRight(17)}</button>
        </div>
      `;
    } else {
      const previewStep = sliceIntoMicroSteps(keystoneTitle || (getLang() === 'tr' ? 'Sunum slaytlarını hazırla' : 'Prepare presentation slides'), getLang())[0];
      body = `
        <div class="eyebrow" style="color:var(--accent-ink);">${esc(t('shutdownStepLabel', { step: 3 }))}</div>
        <h3 style="margin:4px 0 6px 0; font-size:1.25rem; font-weight:780;">${esc(t('shutdown3Title'))}</h3>
        <p class="muted" style="margin:0 0 12px 0; font-size:0.88rem;">${esc(t('shutdown3Sub'))}</p>
        <input id="sd-keystone" class="input" type="text" maxlength="140" placeholder="${esc(t('shutdownKeystonePlaceholder'))}" value="${esc(keystoneTitle)}" />
        <div class="spotlight-card" style="padding:14px; margin:12px 0 16px 0;">
          <div class="eyebrow">${esc(t('obPreviewMicro'))}</div>
          <div id="sd-key-preview" style="font-weight:720; font-size:0.94rem; margin-top:4px;">${esc(previewStep)}</div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 2fr; gap:8px;">
          <button type="button" class="btn btn-ghost btn-lg" id="sd-back">${esc(t('back'))}</button>
          <button type="button" class="btn btn-mint btn-lg" id="sd-seal">${ICONS.check(17)} ${esc(t('shutdownSealBtn'))}</button>
        </div>
      `;
    }

    const panel = openShell(`
      <div class="sheet-head">
        <div style="display:flex; align-items:center; gap:8px;">
          <span style="color:var(--warm-ink);">${ICONS.sunset(20)}</span>
          <h2 class="sheet-title">${esc(t('shutdownTitle'))}</h2>
        </div>
        <button type="button" class="icon-btn" style="width:40px; height:40px;" data-sheet-close aria-label="${esc(t('close'))}">${ICONS.close(18)}</button>
      </div>
      <div class="shutdown-card-steps">
        <span class="shutdown-seg ${step === 0 ? 'active' : 'done'}"></span>
        <span class="shutdown-seg ${step === 1 ? 'active' : (step > 1 ? 'done' : '')}"></span>
        <span class="shutdown-seg ${step === 2 ? 'active' : ''}"></span>
      </div>
      ${body}
    `, t('shutdownTitle'));
    if (!panel) return;

    panel.querySelector('#sd-next')?.addEventListener('click', () => { step = Math.min(2, step + 1); draw(); });
    panel.querySelector('#sd-back')?.addEventListener('click', () => { step = Math.max(0, step - 1); draw(); });
    panel.querySelectorAll('[data-sd-roll]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.sdRoll;
        if (rolloverSet.has(id)) rolloverSet.delete(id);
        else rolloverSet.add(id);
        draw();
      });
    });
    panel.querySelector('#sd-keystone')?.addEventListener('input', (e) => {
      keystoneTitle = e.target.value;
      const pv = panel.querySelector('#sd-key-preview');
      if (pv) pv.textContent = sliceIntoMicroSteps(keystoneTitle || 'Focus', getLang())[0];
    });
    panel.querySelector('#sd-seal')?.addEventListener('click', () => {
      const tmr = new Date();
      tmr.setDate(tmr.getDate() + 1);
      const tmrISO = todayISO(tmr);
      rolloverSet.forEach(id => {
        const b = runtime.state.blocks.find(x => x.id === id);
        if (b && !b.completed && !b.isAnchor) b.deferredDate = tmrISO;
      });
      const cleanKey = keystoneTitle.trim();
      if (cleanKey) {
        runtime.state.tomorrowKeystone = {
          title: cleanKey,
          pillar: 'work',
          pillarId: runtime.state.pillars[0]?.id || '',
          durationMins: 25,
          forDate: tmrISO,
          microSteps: sliceIntoMicroSteps(cleanKey, getLang()).map(text => ({ id: uid('ms'), text, done: false }))
        };
      }
      runtime.state.lastShutdownDate = todayISO();
      persist();
      audio.chime('seal');
      closeSheet();
      cb.onChange();
      showToast(t('shutdownSealedToast'));
    });
  };
  draw();
}

/* =====================================================================
   SHAREABLE FUTURE CARD PNG SHEET — Instant Frame-1 Zero-Jank Async Render
   ===================================================================== */
export function openFutureCardSheet() {
  let resolvedUrl = '';
  const panel = openShell(`
    <div class="sheet-head">
      <div>
        <div class="eyebrow" style="color:var(--mint-ink);">${esc(t('futureCardKicker'))}</div>
        <h2 class="sheet-title">${esc(t('futureCardTitle'))}</h2>
      </div>
      <button type="button" class="icon-btn" style="width:40px; height:40px;" data-sheet-close aria-label="${esc(t('close'))}">${ICONS.close(18)}</button>
    </div>
    <p class="muted" style="margin:0 0 14px 0; font-size:0.84rem;">${esc(t('futureCardSub'))}</p>
    <div id="future-card-slot">
      <div class="future-card-skeleton">${esc(t('futureCardRendering'))}</div>
    </div>
    <div style="display:flex; gap:8px; margin-top:16px;">
      <button type="button" class="btn btn-primary btn-lg" style="flex:1;" id="fc-download" disabled>${ICONS.download(17)} ${esc(t('download'))}</button>
      ${typeof navigator !== 'undefined' && navigator.share ? `<button type="button" class="btn btn-soft btn-lg" id="fc-share" disabled>${ICONS.share(17)} ${esc(t('share'))}</button>` : ''}
    </div>
  `, t('futureCardTitle'));
  if (!panel) return;

  const dlBtn = panel.querySelector('#fc-download');
  const shBtn = panel.querySelector('#fc-share');
  const slot = panel.querySelector('#future-card-slot');

  generateFutureCardAsync().then(({ url }) => {
    if (!url || !document.body.contains(panel)) return;
    resolvedUrl = url;
    if (slot) {
      slot.innerHTML = `<img id="future-card-img" class="future-card-preview" src="${url}" alt="${esc(t('futureCardTitle'))}" />`;
    }
    if (dlBtn) dlBtn.disabled = false;
    if (shBtn) shBtn.disabled = false;
  });

  dlBtn?.addEventListener('click', () => {
    if (!resolvedUrl) return;
    const a = document.createElement('a');
    a.href = resolvedUrl;
    a.download = `morvia-future-${todayISO()}.png`;
    a.click();
    showToast(t('futureCardSavedToast'));
  });

  shBtn?.addEventListener('click', async () => {
    if (!resolvedUrl) return;
    try {
      const res = await fetch(resolvedUrl);
      const blob = await res.blob();
      const file = new File([blob], `morvia-future-${todayISO()}.png`, { type: 'image/png' });
      await navigator.share({ title: t('brandName'), text: t('brandTag'), files: [file] });
    } catch {}
  });
}

/* =====================================================================
   COMMAND PALETTE (Cmd/Ctrl+K)
   ===================================================================== */
export function openCommandPalette(cb) {
  let query = '';
  const actions = [
    { id: 'new', label: t('cmdNewBlock'), shortcut: 'N', run: () => cb.openBlockSheet(null) },
    { id: 'dump', label: t('cmdBrainDump'), shortcut: 'B', run: () => cb.openBrainDump() },
    { id: 'focus', label: t('cmdFocus'), shortcut: 'F', run: () => cb.openFocus(null) },
    { id: 'rescue', label: t('cmdRescue'), shortcut: 'R', run: () => cb.openRescue() },
    { id: 'shutdown', label: t('cmdShutdown'), shortcut: 'E', run: () => cb.openShutdown() },
    { id: 'guide', label: t('cmdGuide'), shortcut: 'G', run: () => cb.openGuide() },
    { id: 'card', label: t('cmdFutureCard'), shortcut: '', run: () => openFutureCardSheet() },
    { id: 'now', label: t('cmdGoNow'), shortcut: '1', run: () => cb.switchTab('now') },
    { id: 'day', label: t('cmdGoDay'), shortcut: '2', run: () => cb.switchTab('day') },
    { id: 'horizon', label: t('cmdGoHorizon'), shortcut: '3', run: () => cb.switchTab('horizon') },
    { id: 'circle', label: t('cmdGoCircle'), shortcut: '4', run: () => cb.switchTab('circle') },
    { id: 'pulse', label: t('cmdGoPulse'), shortcut: '5', run: () => cb.switchTab('pulse') },
    { id: 'lang', label: t('cmdToggleLang'), shortcut: '', run: () => cb.toggleLang() },
    { id: 'theme', label: t('cmdToggleTheme'), shortcut: '', run: () => cb.cycleTheme() }
  ];

  const panel = openShell(`
    <div class="sheet-head" style="margin-bottom:10px;">
      <div style="display:flex; align-items:center; gap:8px;">
        ${ICONS.command(18)}
        <h2 class="sheet-title">${esc(t('cmdTitle'))}</h2>
      </div>
      <button type="button" class="icon-btn" style="width:38px; height:38px;" data-sheet-close aria-label="${esc(t('close'))}">${ICONS.close(17)}</button>
    </div>
    <input id="cmdk-input" class="input" type="text" placeholder="${esc(t('cmdPlaceholder'))}" autocomplete="off" />
    <div class="cmdk-list" id="cmdk-list"></div>
  `, t('cmdTitle'));
  if (!panel) return;

  const listEl = panel.querySelector('#cmdk-list');
  const inp = panel.querySelector('#cmdk-input');

  const renderList = () => {
    const q = query.trim().toLowerCase();
    const matched = q ? actions.filter(a => a.label.toLowerCase().includes(q)) : actions;
    if (!matched.length) {
      listEl.innerHTML = `<div class="muted" style="padding:14px; text-align:center; font-size:0.86rem;">${esc(t('cmdEmpty'))}</div>`;
      return;
    }
    listEl.innerHTML = matched.map(a => `
      <button type="button" class="cmdk-item" data-cmd-id="${a.id}">
        <span>${esc(a.label)}</span>
        ${a.shortcut ? `<span class="cmdk-shortcut">${a.shortcut}</span>` : ''}
      </button>
    `).join('');
    listEl.querySelectorAll('[data-cmd-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const hit = actions.find(x => x.id === btn.dataset.cmdId);
        closeSheet();
        hit?.run();
      });
    });
  };

  inp?.addEventListener('input', (e) => { query = e.target.value; renderList(); });
  inp?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      listEl.querySelector('.cmdk-item')?.click();
    }
  });
  renderList();
  setTimeout(() => inp?.focus(), 40);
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
        <span style="width:42px; height:42px; border-radius:14px; background:var(--mint-soft); color:var(--mint-ink); display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;">${ICONS.shield(20)}</span>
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
   PILLAR (90-DAY GOAL) COMPOSER / EDITOR SHEET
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

    const sync = () => { const i = panel.querySelector('#pil-title'); if (i) draft.title = i.value; };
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
   MORVIA GUIDE SHEET (Offline Intelligence + Optional Cloud AI) — ZERO FLICKER
   ===================================================================== */
export function openGuideSheet(cb) {
  const s = runtime.state;
  const draw = () => {
    const msgs = s.guideMessages;
    const plan = runtime.guidePendingPlan;
    const hasCloudKey = s.aiConfig.provider !== 'local' && !!s.aiConfig.apiKey?.trim();
    const provName = s.aiConfig.provider === 'gemini' ? 'Gemini' : 'OpenAI';
    const modName = s.aiConfig.model || 'gemini-4-hydrogen';
    const guideSubHtml = hasCloudKey
      ? `<span class="pill ${s.aiConfig.status === 'connected' ? 'mint' : 'accent'}" style="padding:2px 8px; font-size:0.68rem; margin-top:3px;">${esc(t(s.aiConfig.status === 'connected' ? 'guideSubConnected' : 'guideSubConfigured', { provider: provName, model: modName }))}</span>`
      : `<div class="muted" style="font-size:0.76rem;">${esc(t('guideSub'))}</div>`;

    const panel = openShell(`
      <div class="sheet-head">
        <div style="min-width:0;">
          <div class="eyebrow" style="color:var(--accent-ink);">${esc(t('guideTitle'))}</div>
          <div id="guide-dynamic-sub">${guideSubHtml}</div>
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
          <div class="card card-tight guide-plan-card" style="background:var(--accent-soft); border-color:var(--accent); display:flex; flex-direction:column; gap:8px;">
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

      <form id="guide-form" style="display:flex; gap:8px; align-items:flex-end;">
        <textarea id="guide-input" class="input" rows="1" maxlength="320" style="min-height:46px; max-height:110px; resize:none; line-height:1.35;" placeholder="${esc(t('guidePlaceholder'))}"></textarea>
        <button type="submit" class="btn btn-primary" style="flex-shrink:0; min-height:46px;" aria-label="${esc(t('send'))}">${ICONS.send(17)}</button>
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

    const inpEl = panel.querySelector('#guide-input');
    inpEl?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        if (inpEl.value.trim()) sendPrompt(inpEl.value);
      }
    });

    panel.querySelector('#guide-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (inpEl?.value.trim()) sendPrompt(inpEl.value);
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
   SETTINGS SHEET — EXACT HALF-HOUR SYNC (FIX #2)
   ===================================================================== */
export function openSettingsSheet(cb) {
  let confirmReset = false;
  const draw = () => {
    const s = runtime.state;
    const lang = getLang();
    const theme = s.preferences.theme;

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
        <div class="setting-row" style="flex-wrap:wrap;">
          <span>${esc(t('soundModeLabel'))}</span>
          <div class="segmented" role="group" aria-label="${esc(t('soundModeLabel'))}">
            <button type="button" class="seg-btn ${(s.preferences.soundMode || 'cinematic') === 'cinematic' ? 'active' : ''}" data-set-soundmode="cinematic">${esc(t('soundCinematic'))}</button>
            <button type="button" class="seg-btn ${s.preferences.soundMode === 'tactile' ? 'active' : ''}" data-set-soundmode="tactile">${esc(t('soundTactile'))}</button>
            <button type="button" class="seg-btn ${s.preferences.soundMode === 'silent' ? 'active' : ''}" data-set-soundmode="silent">${esc(t('soundSilent'))}</button>
          </div>
        </div>
      </div>

      <div class="eyebrow" style="margin:12px 0 6px 2px;">${esc(t('setRhythmGroup'))}</div>
      <div class="setting-group" style="padding:12px 14px; display:flex; flex-direction:column; gap:12px;">
        <div>
          <label class="eyebrow" for="set-name" style="display:block; margin-bottom:5px;">${esc(t('setProfileName'))}</label>
          <input id="set-name" class="input" type="text" maxlength="40" value="${esc(s.profile.name)}" />
        </div>
        <div>
          <div class="eyebrow" style="margin-bottom:6px;">${esc(t('setWake'))} · <span id="set-wake-label" style="color:var(--accent-ink);">${esc(formatClock(s.profile.wakeMins))}</span></div>
          <div class="time-grid-5" role="group">
            ${WAKE_SLOTS.map(mins => `<button type="button" class="picker-pill ${s.profile.wakeMins === mins ? 'active' : ''}" data-set-wake="${mins}">${esc(formatClock(mins))}</button>`).join('')}
          </div>
        </div>
        <div>
          <div class="eyebrow" style="margin-bottom:6px;">${esc(t('setWindDown'))} · <span id="set-wind-label" style="color:var(--accent-ink);">${esc(formatClock(s.profile.windDownMins))}</span></div>
          <div class="time-grid-4" role="group">
            ${WIND_SLOTS.map(mins => `<button type="button" class="picker-pill ${s.profile.windDownMins === mins ? 'active' : ''}" data-set-wind="${mins}">${esc(formatClock(mins))}</button>`).join('')}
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
          ${s.aiConfig.provider === 'gemini' ? `
            <div>
              <div class="eyebrow" style="margin-bottom:6px;">${esc(t('aiModelSelectLabel'))}</div>
              <div class="ai-model-grid">
                ${GEMINI_MODELS.map(m => `
                  <button type="button" class="ai-model-chip ${s.aiConfig.model === m.id ? 'active' : ''}" data-ai-model-chip="${esc(m.id)}">
                    <span class="ai-model-id">${esc(m.id)}</span>
                    <span class="ai-model-tier">${esc(t(m.badgeKey))}</span>
                  </button>
                `).join('')}
              </div>
            </div>
          ` : ''}
          <input id="ai-model" class="input" type="text" placeholder="${esc(t('aiCustomModelPlaceholder'))}" value="${esc(s.aiConfig.model)}" />
          ${s.aiConfig.provider === 'openai' ? `<input id="ai-endpoint" class="input" type="url" placeholder="${esc(t('setAiEndpoint'))}" value="${esc(s.aiConfig.endpoint)}" />` : ''}
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <input id="ai-key" class="input" style="flex:1 1 180px;" type="password" placeholder="${esc(t('setAiKey'))}" value="${esc(s.aiConfig.apiKey)}" autocomplete="off" />
            <button type="button" class="btn btn-soft" style="flex-shrink:0;" id="ai-test-btn">${esc(t('aiTestBtn'))}</button>
          </div>
          <div id="ai-test-status" class="ai-status-badge ${s.aiConfig.status === 'connected' ? 'ok' : s.aiConfig.status === 'error' ? 'err' : 'hidden'}">${esc(s.aiConfig.statusDetail || '')}</div>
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

    panel.querySelectorAll('[data-set-soundmode]').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.setSoundmode;
        s.preferences.soundMode = mode;
        s.preferences.soundEnabled = mode !== 'silent';
        persist();
        if (mode !== 'silent') audio.toggle(true);
        cb.onChange();
        draw();
      });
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
    panel.querySelectorAll('[data-ai-model-chip]').forEach(btn => {
      btn.addEventListener('click', () => {
        s.aiConfig.model = btn.dataset.aiModelChip;
        s.aiConfig.status = 'untested';
        s.aiConfig.statusDetail = '';
        persist();
        draw();
      });
    });
    panel.querySelector('#ai-model')?.addEventListener('input', (e) => {
      s.aiConfig.model = e.target.value.trim();
      s.aiConfig.status = 'untested';
      s.aiConfig.statusDetail = '';
      persist();
    });
    panel.querySelector('#ai-endpoint')?.addEventListener('input', (e) => { s.aiConfig.endpoint = e.target.value.trim(); persist(); });
    panel.querySelector('#ai-key')?.addEventListener('input', (e) => {
      s.aiConfig.apiKey = e.target.value.trim();
      s.aiConfig.status = 'untested';
      s.aiConfig.statusDetail = '';
      persist();
    });
    panel.querySelector('#ai-test-btn')?.addEventListener('click', async () => {
      const btn = panel.querySelector('#ai-test-btn');
      const badge = panel.querySelector('#ai-test-status');
      if (btn) { btn.disabled = true; btn.textContent = t('aiTestingBtn'); }
      const res = await testCloudConnection(s.aiConfig, getLang());
      s.aiConfig.status = res.ok ? 'connected' : 'error';
      s.aiConfig.statusDetail = res.message;
      persist();
      if (btn) { btn.disabled = false; btn.textContent = t('aiTestBtn'); }
      if (badge) {
        badge.className = `ai-status-badge ${res.ok ? 'ok' : 'err'}`;
        badge.textContent = res.message;
      }
    });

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
