import {
  esc,
  getTodayBlocks,
  getDeferredBlocks,
  getCapacityMetrics,
  getCircadianAlignment,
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
  const circ = getCircadianAlignment();
  const curMins = nowMins();
  const filter = runtime.dayFilter || 'all';
  const filtered = filter === 'all' ? allToday : allToday.filter(b => b.pillar === filter);
  const keystone = runtime.state.tomorrowKeystone;

  const capBadgeClass = cap.status === 'over' ? 'rose' : cap.status === 'tight' ? 'warm' : 'mint';
  const capLabel = cap.status === 'over' ? t('capacityOver') : cap.status === 'tight' ? t('capacityTight') : t('capacityHealthy');
  const capText = cap.overMins > 0
    ? t('capacityOverSummary', { planned: formatDuration(cap.plannedMins), over: formatDuration(cap.overMins) })
    : t('capacitySummary', { planned: formatDuration(cap.plannedMins), free: formatDuration(cap.freeMins) });

  let timelineHtml = '';
  if (!filtered.length) {
    timelineHtml = `
      <div class="empty-state">
        <div style="color:var(--accent-ink);">${ICONS.day(28)}</div>
        <div style="font-weight:760; font-size:1rem;">${esc(t('dayEmptyTitle'))}</div>
        <div class="muted" style="font-size:0.86rem; max-width:340px;">${esc(t('dayEmptySub'))}</div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; justify-content:center; margin-top:4px;">
          <button type="button" class="btn btn-primary" data-day-autodesign>${ICONS.guide(16)} ${esc(t('autoDesignBtn'))}</button>
          <button type="button" class="btn btn-soft" data-day-dump>${ICONS.mic(16)} ${esc(t('ritualDumpBtn'))}</button>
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
      const overdueMins = !b.completed && (curMins - b.startMins >= 12) ? (curMins - b.startMins) : 0;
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
              ${overdueMins > 0 ? `<span class="pill warm" style="padding:2px 7px; font-size:0.65rem;">${esc(t('overdueBadge', { mins: overdueMins }))}</span>` : ''}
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

  const keystoneHtml = keystone ? `
    <section class="card card-tight" style="border-color:rgba(245, 184, 110, 0.36); background:linear-gradient(135deg, var(--warm-soft), var(--surface));">
      <div class="eyebrow" style="color:var(--warm-ink);">${esc(t('tomorrowKeystoneBadge'))}</div>
      <div style="font-weight:750; font-size:0.95rem; margin-top:4px; word-break:break-word;">${esc(keystone.title)}</div>
      <div class="muted" style="font-size:0.78rem; margin-top:2px;">${esc(keystone.microSteps?.[0]?.text || '')}</div>
    </section>
  ` : '';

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
            <button type="button" class="icon-btn accent" data-day-dump aria-label="${esc(t('ritualDumpBtn'))}" title="${esc(t('ritualDumpBtn'))}">${ICONS.mic(18)}</button>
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
          <div id="day-capacity-text" class="muted" style="font-size:0.86rem; font-weight:650; font-variant-numeric:tabular-nums;">
            ${esc(capText)}
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${cap.pct}%; ${cap.status === 'over' ? 'background:var(--rose);' : cap.status === 'tight' ? 'background:var(--warm);' : ''}"></div>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:4px;">
            <button type="button" class="btn btn-soft" data-day-autodesign>${ICONS.guide(16)} ${esc(t('autoDesignBtn'))}</button>
            <button type="button" class="btn btn-ghost" data-day-recalibrate>${ICONS.calendarArrow(16)} ${esc(t('recalibrateBtn'))}</button>
          </div>
          <div class="circadian-strip">
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <span class="pill accent" style="padding:3px 9px;">${esc(t(circ.phase.labelKey))}</span>
              <span class="muted" style="font-size:0.75rem; font-weight:700; font-variant-numeric:tabular-nums;">${esc(t('circAlignBadge', { pct: circ.alignmentPct }))}</span>
            </div>
            ${circ.canOptimize ? `
              <button type="button" class="btn btn-ghost" style="min-height:32px; padding:0 10px; font-size:0.72rem;" data-align-peak>
                ${ICONS.bolt(13)} ${esc(t('circAlignBtn'))}
              </button>
            ` : ''}
          </div>
        </section>

        ${keystoneHtml}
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
  el.querySelectorAll('[data-day-dump]').forEach(btn => btn.addEventListener('click', () => cb.openBrainDump()));
  el.querySelector('[data-day-guide]')?.addEventListener('click', () => cb.openGuide());
  el.querySelectorAll('[data-day-autodesign]').forEach(btn => btn.addEventListener('click', () => cb.autoDesignDay()));
  el.querySelector('[data-day-recalibrate]')?.addEventListener('click', () => cb.recalibrateDay());
  el.querySelector('[data-align-peak]')?.addEventListener('click', () => cb.alignDayToPeak());
  el.querySelectorAll('[data-toggle-block]').forEach(btn => btn.addEventListener('click', (e) => cb.toggleBlock(btn.dataset.toggleBlock, e)));
  el.querySelectorAll('[data-edit-block]').forEach(btn => btn.addEventListener('click', () => cb.openBlockSheet(btn.dataset.editBlock)));
  el.querySelectorAll('[data-focus-block]').forEach(btn => btn.addEventListener('click', () => cb.openFocus(btn.dataset.focusBlock)));
  el.querySelectorAll('[data-move-today]').forEach(btn => btn.addEventListener('click', () => cb.moveDeferredToday(btn.dataset.moveToday)));
}
