import {
  esc,
  getTodayBlocks,
  getRollingMomentum,
  getCapacityMetrics,
  pickNextActionBlock,
  PILLAR_COLORS,
  runtime,
  todayISO
} from '../core/state.js';
import { t, formatClock, formatDuration } from '../i18n/index.js';
import { ICONS } from '../components/icons.js';

function pillarLabel(p) {
  if (p === 'vitality') return t('pillarVitality');
  if (p === 'growth') return t('pillarGrowth');
  if (p === 'life') return t('pillarLife');
  return t('pillarWork');
}

export function renderNowView(el, cb) {
  if (!el) return;
  const blocks = getTodayBlocks();
  const doneCount = blocks.filter(b => b.completed).length;
  const pct = blocks.length ? Math.round((doneCount / blocks.length) * 100) : 0;
  const mom7 = getRollingMomentum(7);
  const cap = getCapacityMetrics();
  const next = pickNextActionBlock();
  const mvdActive = runtime.state.mvdDate === todayISO();

  const upNext = blocks.filter(b => !b.completed && (!next || b.id !== next.id)).slice(0, 3);

  const capBadgeClass = cap.status === 'over' ? 'rose' : cap.status === 'tight' ? 'warm' : 'mint';
  const capLabel = cap.status === 'over' ? t('capacityOver') : cap.status === 'tight' ? t('capacityTight') : t('capacityHealthy');

  let spotlightHtml = '';
  if (next) {
    const pColor = PILLAR_COLORS[next.pillar] || PILLAR_COLORS.work;
    const microHtml = next.microSteps?.length
      ? `
        <div class="spotlight-micro">
          ${next.microSteps.map(ms => `
            <button type="button" class="micro-row ${ms.done ? 'done' : ''}" data-toggle-micro="${esc(next.id)}" data-micro-id="${esc(ms.id)}">
              <span class="micro-check">${ICONS.check(12)}</span>
              <span style="min-width:0; word-break:break-word;">${esc(ms.text)}</span>
            </button>
          `).join('')}
        </div>
      `
      : '';

    spotlightHtml = `
      <section class="spotlight-card" aria-label="${esc(t('spotlightEyebrow'))}">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
          <span class="eyebrow" style="color:var(--accent-ink);">${esc(t('spotlightEyebrow'))}</span>
          <span class="pill" style="gap:6px;">
            <span class="pillar-dot" style="background:${pColor};"></span>
            ${esc(pillarLabel(next.pillar))}
          </span>
        </div>
        <h2 class="spotlight-title">${esc(next.title)}</h2>
        <div class="spotlight-meta">
          <span>${esc(formatClock(next.startMins))}</span>
          <span>·</span>
          <span>${esc(formatDuration(next.durationMins))}</span>
          ${next.isAnchor ? `<span class="pill accent">${ICONS.repeat(11)} ${esc(t('anchorBadge'))}</span>` : ''}
        </div>
        ${microHtml}
        <div class="spotlight-actions">
          <button type="button" class="btn btn-warm btn-lg" data-now-ignite="${esc(next.id)}">
            ${ICONS.bolt(17)} ${esc(t('ignite2m'))}
          </button>
          <button type="button" class="btn btn-primary btn-lg" data-now-focus="${esc(next.id)}">
            ${ICONS.focus(17)} ${esc(t('startFocus'))}
          </button>
        </div>
        <button type="button" class="btn btn-ghost btn-full" style="margin-top:8px;" data-now-complete="${esc(next.id)}">
          ${ICONS.check(17)} ${esc(t('markDone'))}
        </button>
      </section>
    `;
  } else {
    spotlightHtml = `
      <section class="spotlight-card" style="text-align:center; padding:30px 20px;">
        <div class="eyebrow" style="color:var(--accent-ink);">${esc(t('spotlightEyebrow'))}</div>
        <h2 class="spotlight-title" style="margin-top:8px;">${esc(t('spotlightEmptyTitle'))}</h2>
        <p class="muted" style="margin:6px auto 18px auto; max-width:360px; font-size:0.9rem;">
          ${esc(blocks.length && doneCount === blocks.length ? t('allDoneToast') : t('spotlightEmptySub'))}
        </p>
        <div style="display:flex; flex-wrap:wrap; gap:10px; justify-content:center;">
          <button type="button" class="btn btn-primary" data-now-design>${ICONS.guide(17)} ${esc(t('spotlightDesignBtn'))}</button>
          <button type="button" class="btn btn-ghost" data-now-add>${ICONS.plus(17)} ${esc(t('spotlightAddBtn'))}</button>
        </div>
      </section>
    `;
  }

  el.innerHTML = `
    <div class="workspace-grid">
      <div class="workspace-col">
        ${spotlightHtml}

        <button type="button" class="rescue-card" data-open-rescue>
          <div style="display:flex; align-items:center; gap:12px; min-width:0;">
            <span style="width:42px; height:42px; border-radius:14px; background:var(--warm-soft); color:var(--warm-ink); display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;">
              ${ICONS.rescue(20)}
            </span>
            <div style="min-width:0;">
              <div style="font-weight:760; font-size:0.96rem;">${esc(t('rescueTitle'))}</div>
              <div class="muted" style="font-size:0.8rem; margin-top:2px;">${esc(t('rescueSub'))}</div>
            </div>
          </div>
          <span style="color:var(--warm-ink); flex-shrink:0;">${ICONS.arrowRight(18)}</span>
        </button>
      </div>

      <div class="workspace-col">
        <section class="card card-tight" style="display:flex; flex-direction:column; gap:14px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
            <div>
              <div class="eyebrow">${esc(t('todayProgress'))}</div>
              <div style="font-weight:760; font-size:1rem; margin-top:2px; font-variant-numeric:tabular-nums;">
                ${esc(t('blocksDone', { done: doneCount, total: blocks.length }))}
              </div>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              ${mvdActive ? `<span class="pill warm">${esc(t('mvdActiveBadge'))}</span>` : ''}
              <span class="pill ${capBadgeClass}">${esc(capLabel)}</span>
            </div>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${pct}%;"></div>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; padding-top:4px; border-top:1px solid var(--border);">
            <div>
              <div class="eyebrow">${esc(t('momentum7'))}</div>
              <div style="font-weight:800; font-size:1.15rem; margin-top:2px; font-variant-numeric:tabular-nums;">
                ${mom7.active}/${mom7.total} <span class="muted" style="font-size:0.8rem; font-weight:600;">(${mom7.pct}%)</span>
              </div>
            </div>
            <div>
              <div class="eyebrow">${esc(t('capacityTitle'))}</div>
              <div style="font-weight:700; font-size:0.86rem; margin-top:4px; font-variant-numeric:tabular-nums;">
                ${esc(t('capacitySummary', { planned: formatDuration(cap.plannedMins), available: formatDuration(cap.availableMins) }))}
              </div>
            </div>
          </div>
        </section>

        <section class="card card-tight">
          <div class="card-head">
            <h3 class="section-title" style="font-size:1rem;">${esc(t('upNextTitle'))}</h3>
            <button type="button" class="btn btn-ghost" style="min-height:36px; padding:0 12px; font-size:0.78rem;" data-goto-day>
              ${esc(t('seeFullDay'))} ${ICONS.arrowRight(14)}
            </button>
          </div>
          ${upNext.length ? `
            <div class="timeline-list">
              ${upNext.map(b => `
                <div class="block-card" style="border-left-color:${PILLAR_COLORS[b.pillar] || PILLAR_COLORS.work};">
                  <button type="button" class="block-check" data-toggle-block="${esc(b.id)}" aria-label="${esc(t('markDone'))}">
                    <span class="block-circle">${ICONS.check(13)}</span>
                  </button>
                  <button type="button" class="block-body" data-edit-block="${esc(b.id)}">
                    <div class="block-meta">
                      <span>${esc(formatClock(b.startMins))}</span>
                      <span>·</span>
                      <span>${esc(formatDuration(b.durationMins))}</span>
                    </div>
                    <div class="block-title">${esc(b.title)}</div>
                  </button>
                  <button type="button" class="icon-btn" style="width:40px; height:40px; border:none; background:transparent;" data-now-focus="${esc(b.id)}" aria-label="${esc(t('startFocus'))}">
                    ${ICONS.focus(17)}
                  </button>
                </div>
              `).join('')}
            </div>
          ` : `
            <div class="muted" style="font-size:0.86rem; padding:8px 0;">
              ${esc(blocks.length === 0 ? t('dayEmptySub') : (doneCount === blocks.length ? t('allDoneToast') : t('upNextOnlyOne')))}
            </div>
          `}
        </section>
      </div>
    </div>
  `;

  el.querySelectorAll('[data-toggle-micro]').forEach(btn => {
    btn.addEventListener('click', () => cb.toggleMicro(btn.dataset.toggleMicro, btn.dataset.microId));
  });
  el.querySelector('[data-now-ignite]')?.addEventListener('click', (e) => {
    cb.openFocus(e.currentTarget.dataset.nowIgnite, 2);
  });
  el.querySelectorAll('[data-now-focus]').forEach(btn => {
    btn.addEventListener('click', () => cb.openFocus(btn.dataset.nowFocus));
  });
  el.querySelector('[data-now-complete]')?.addEventListener('click', (e) => {
    cb.toggleBlock(e.currentTarget.dataset.nowComplete);
  });
  el.querySelector('[data-now-design]')?.addEventListener('click', () => cb.autoDesignDay());
  el.querySelector('[data-now-add]')?.addEventListener('click', () => cb.openBlockSheet(null));
  el.querySelector('[data-open-rescue]')?.addEventListener('click', () => cb.openRescue());
  el.querySelector('[data-goto-day]')?.addEventListener('click', () => cb.switchTab('day'));
  el.querySelectorAll('[data-toggle-block]').forEach(btn => {
    btn.addEventListener('click', () => cb.toggleBlock(btn.dataset.toggleBlock));
  });
  el.querySelectorAll('[data-edit-block]').forEach(btn => {
    btn.addEventListener('click', () => cb.openBlockSheet(btn.dataset.editBlock));
  });
}
