import {
  esc,
  getTodayBlocks,
  getDeferredBlocks,
  getCapacityMetrics,
  nowMins,
  PILLARS,
  PILLAR_COLORS,
  runtime
} from '../core/state.js';
import { t, formatClock, formatDuration } from '../i18n/index.js';
import { ICONS } from '../components/icons.js';

function pillarLabel(p) {
  if (p === 'vitality') return t('pillarVitality');
  if (p === 'growth') return t('pillarGrowth');
  if (p === 'life') return t('pillarLife');
  return t('pillarWork');
}

export function renderDayView(el, cb) {
  if (!el) return;
  const allToday = getTodayBlocks();
  const deferred = getDeferredBlocks();
  const cap = getCapacityMetrics();
  const curMins = nowMins();
  const filter = runtime.dayFilter || 'all';
  const filtered = filter === 'all' ? allToday : allToday.filter(b => b.pillar === filter);

  const capPct = cap.availableMins > 0
    ? Math.min(100, Math.round((cap.plannedMins / cap.availableMins) * 100))
    : (cap.plannedMins > 0 ? 100 : 0);
  const capBadgeClass = cap.status === 'over' ? 'rose' : cap.status === 'tight' ? 'warm' : 'mint';
  const capLabel = cap.status === 'over' ? t('capacityOver') : cap.status === 'tight' ? t('capacityTight') : t('capacityHealthy');

  // Build Living Timeline with inter-row NOW divider
  let timelineHtml = '';
  if (!filtered.length) {
    timelineHtml = `
      <div class="empty-state">
        <div style="color:var(--accent-ink);">${ICONS.day(28)}</div>
        <div style="font-weight:760; font-size:1rem;">${esc(t('dayEmptyTitle'))}</div>
        <div class="muted" style="font-size:0.86rem; max-width:340px;">${esc(t('dayEmptySub'))}</div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; justify-content:center; margin-top:4px;">
          <button type="button" class="btn btn-primary" data-day-autodesign>${ICONS.guide(16)} ${esc(t('autoDesignBtn'))}</button>
          <button type="button" class="btn btn-ghost" data-day-new>${ICONS.plus(16)} ${esc(t('addBlockBtn'))}</button>
        </div>
      </div>
    `;
  } else {
    let insertedNow = false;
    const rows = [];
    for (const b of filtered) {
      if (!insertedNow && b.startMins > curMins) {
        insertedNow = true;
        rows.push(`
          <div class="now-divider" aria-label="${esc(t('nowLabel'))}">
            <span>${esc(t('nowLabel'))} · ${esc(formatClock(curMins))}</span>
            <span class="now-divider-line"></span>
          </div>
        `);
      }
      const isNow = !b.completed && b.startMins <= curMins && curMins < b.startMins + b.durationMins;
      const pColor = PILLAR_COLORS[b.pillar] || PILLAR_COLORS.work;
      rows.push(`
        <div class="block-card ${b.completed ? 'done' : ''} ${isNow ? 'active-now' : ''}" style="border-left-color:${pColor};">
          <button type="button" class="block-check" data-toggle-block="${esc(b.id)}" aria-label="${esc(t('markDone'))}">
            <span class="block-circle">${ICONS.check(13)}</span>
          </button>
          <button type="button" class="block-body" data-edit-block="${esc(b.id)}">
            <div class="block-meta">
              <span>${esc(formatClock(b.startMins))}</span>
              <span>·</span>
              <span>${esc(formatDuration(b.durationMins))}</span>
              <span class="pillar-dot" style="background:${pColor};"></span>
              <span>${esc(pillarLabel(b.pillar))}</span>
              ${b.isAnchor ? `<span class="pill accent" style="padding:2px 7px; font-size:0.65rem;">${ICONS.repeat(10)} ${esc(t('anchorBadge'))}</span>` : ''}
            </div>
            <div class="block-title">${esc(b.title)}</div>
          </button>
          <button type="button" class="icon-btn" style="width:40px; height:40px; border:none; background:transparent;" data-focus-block="${esc(b.id)}" aria-label="${esc(t('startFocus'))}">
            ${ICONS.focus(17)}
          </button>
        </div>
      `);
    }
    if (!insertedNow) {
      rows.push(`
        <div class="now-divider">
          <span>${esc(t('nowLabel'))} · ${esc(formatClock(curMins))}</span>
          <span class="now-divider-line"></span>
        </div>
      `);
    }
    timelineHtml = `<div class="timeline-list">${rows.join('')}</div>`;
  }

  const deferredHtml = deferred.length ? `
    <section class="card card-tight" style="display:flex; flex-direction:column; gap:10px;">
      <div class="eyebrow">${esc(t('tomorrowQueue', { count: deferred.length }))}</div>
      <div class="timeline-list">
        ${deferred.map(b => `
          <div class="card card-tight" style="padding:10px 12px; display:flex; align-items:center; justify-content:space-between; gap:10px; background:var(--surface-subtle);">
            <div style="min-width:0; flex:1;">
              <div style="font-weight:650; font-size:0.9rem; word-break:break-word;">${esc(b.title)}</div>
              <div class="muted" style="font-size:0.74rem;">${esc(formatDuration(b.durationMins))} · ${esc(pillarLabel(b.pillar))}</div>
            </div>
            <button type="button" class="btn btn-soft" style="min-height:36px; padding:0 12px; font-size:0.76rem;" data-move-today="${esc(b.id)}">
              ${esc(t('moveToday'))}
            </button>
          </div>
        `).join('')}
      </div>
    </section>
  ` : '';

  el.innerHTML = `
    <div class="workspace-grid">
      <div class="workspace-col">
        <section class="card card-tight" style="display:flex; flex-direction:column; gap:12px;">
          <form id="day-quick-form" style="display:flex; gap:8px; align-items:center;">
            <input id="day-quick-input" class="input" type="text" maxlength="160" placeholder="${esc(t('quickAddPlaceholder'))}" aria-label="${esc(t('quickAddPlaceholder'))}" />
            <button type="submit" class="btn btn-primary" style="flex-shrink:0;" aria-label="${esc(t('add'))}">${ICONS.plus(18)}</button>
          </form>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn btn-ghost" style="flex:1; min-width:100px;" data-day-new>${ICONS.plus(16)} ${esc(t('addBlockBtn'))}</button>
            <button type="button" class="btn btn-soft" style="flex:1; min-width:120px;" data-day-guide>${ICONS.guide(16)} ${esc(t('openGuide'))}</button>
          </div>
        </section>

        <div class="chip-row" role="tablist" aria-label="${esc(t('blockPillarLabel'))}">
          <button type="button" class="chip chip-sm ${filter === 'all' ? 'active' : ''}" data-day-filter="all">${esc(t('filterAll'))}</button>
          ${PILLARS.map(p => `
            <button type="button" class="chip chip-sm ${filter === p ? 'active' : ''}" data-day-filter="${p}">
              <span class="pillar-dot" style="background:${PILLAR_COLORS[p]};"></span>
              ${esc(pillarLabel(p))}
            </button>
          `).join('')}
        </div>

        ${timelineHtml}
      </div>

      <div class="workspace-col">
        <section class="card capacity-card">
          <div class="capacity-meta">
            <span>${esc(t('capacityTitle'))}</span>
            <span class="pill ${capBadgeClass}">${esc(capLabel)}</span>
          </div>
          <div class="muted" style="font-size:0.84rem; font-variant-numeric:tabular-nums;">
            ${esc(t('capacitySummary', { planned: formatDuration(cap.plannedMins), available: formatDuration(cap.availableMins) }))}
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${capPct}%; ${cap.status === 'over' ? 'background:var(--rose);' : cap.status === 'tight' ? 'background:var(--warm);' : ''}"></div>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:4px;">
            <button type="button" class="btn btn-soft" data-day-autodesign>${ICONS.guide(16)} ${esc(t('autoDesignBtn'))}</button>
            <button type="button" class="btn btn-ghost" data-day-recalibrate>${ICONS.calendarArrow(16)} ${esc(t('recalibrateBtn'))}</button>
          </div>
        </section>

        ${deferredHtml}
      </div>
    </div>
  `;

  el.querySelector('#day-quick-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = el.querySelector('#day-quick-input');
    const val = inp?.value.trim();
    if (!val) return;
    cb.quickAddNatural(val);
    inp.value = '';
  });

  el.querySelectorAll('[data-day-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      runtime.dayFilter = btn.dataset.dayFilter;
      renderDayView(el, cb);
    });
  });

  el.querySelectorAll('[data-day-new]').forEach(btn => btn.addEventListener('click', () => cb.openBlockSheet(null)));
  el.querySelector('[data-day-guide]')?.addEventListener('click', () => cb.openGuide());
  el.querySelectorAll('[data-day-autodesign]').forEach(btn => btn.addEventListener('click', () => cb.autoDesignDay()));
  el.querySelector('[data-day-recalibrate]')?.addEventListener('click', () => cb.recalibrateDay());
  el.querySelectorAll('[data-toggle-block]').forEach(btn => btn.addEventListener('click', () => cb.toggleBlock(btn.dataset.toggleBlock)));
  el.querySelectorAll('[data-edit-block]').forEach(btn => btn.addEventListener('click', () => cb.openBlockSheet(btn.dataset.editBlock)));
  el.querySelectorAll('[data-focus-block]').forEach(btn => btn.addEventListener('click', () => cb.openFocus(btn.dataset.focusBlock)));
  el.querySelectorAll('[data-move-today]').forEach(btn => btn.addEventListener('click', () => cb.moveDeferredToday(btn.dataset.moveToday)));
}
