import {
  esc,
  getTodayBlocks,
  getRollingMomentum,
  getCapacityMetrics,
  getDriftingBlock,
  getSlumpAnalysis,
  pickNextActionBlock,
  nowMins,
  PILLAR_COLORS,
  runtime,
  todayISO
} from '../core/state.js';
import { t, formatClock, formatDuration, formatWeekday } from '../i18n/index.js';
import { ICONS } from '../components/icons.js';
import { bindIgnitionCore } from '../core/kinetics.js';

function pillarLabel(p) {
  if (p === 'vitality') return t('pillarVitality');
  if (p === 'growth') return t('pillarGrowth');
  if (p === 'life') return t('pillarLife');
  return t('pillarWork');
}

export function renderNowView(el, cb) {
  if (!el) return;
  const s = runtime.state;
  const blocks = getTodayBlocks();
  const doneCount = blocks.filter(b => b.completed).length;
  const pct = blocks.length ? Math.round((doneCount / blocks.length) * 100) : 0;
  const mom7 = getRollingMomentum(7);
  const cap = getCapacityMetrics();
  const next = pickNextActionBlock();
  const mvdActive = s.mvdDate === todayISO();
  const drift = getDriftingBlock();
  const slump = getSlumpAnalysis();
  const shutdownDone = s.lastShutdownDate === todayISO();
  const isEvening = nowMins() >= 18 * 60;
  const pendingInvite = s.social?.pendingInvite;

  const upNext = blocks.filter(b => !b.completed && (!next || b.id !== next.id)).slice(0, 3);

  const capBadgeClass = cap.status === 'over' ? 'rose' : cap.status === 'tight' ? 'warm' : 'mint';
  const capLabel = cap.status === 'over' ? t('capacityOver') : cap.status === 'tight' ? t('capacityTight') : t('capacityHealthy');
  const capText = cap.overMins > 0
    ? t('capacityOverSummary', { planned: formatDuration(cap.plannedMins), over: formatDuration(cap.overMins) })
    : t('capacitySummary', { planned: formatDuration(cap.plannedMins), free: formatDuration(cap.freeMins) });

  const inviteHtml = pendingInvite ? `
    <div class="invite-banner">
      <div style="min-width:0; flex:1;">
        <div class="eyebrow" style="color:var(--accent-ink);">${esc(pendingInvite.kind === 'duel' ? t('inviteIncomingDuelTitle') : t('inviteIncomingTitle'))}</div>
        <div style="font-size:0.86rem; font-weight:650; margin-top:2px;">
          ${esc(pendingInvite.kind === 'duel'
            ? t('inviteIncomingDuelDesc', { name: pendingInvite.name, handle: pendingInvite.handle, pts: pendingInvite.pts })
            : t('inviteIncomingDesc', { name: pendingInvite.name, handle: pendingInvite.handle }))}
        </div>
      </div>
      <div style="display:flex; gap:8px;">
        <button type="button" class="btn btn-primary" style="min-height:38px;" data-accept-invite>${esc(t('inviteAcceptBtn'))}</button>
        <button type="button" class="btn btn-ghost" style="min-height:38px;" data-dismiss-invite>${esc(t('inviteDismissBtn'))}</button>
      </div>
    </div>
  ` : '';

  const comebackHtml = s.comebackGrace?.active ? `
    <section class="comeback-banner" aria-label="${esc(t('comebackEyebrow'))}">
      <div>
        <div class="eyebrow" style="color:var(--mint-ink);">${esc(t('comebackEyebrow'))}</div>
        <div style="font-weight:780; font-size:1.05rem; margin-top:2px;">${esc(t('comebackTitle', { days: s.comebackGrace.daysAway || 2 }))}</div>
        <div class="muted" style="font-size:0.84rem; margin-top:4px;">${esc(t('comebackSub'))}</div>
      </div>
      <button type="button" class="btn btn-mint btn-full" data-fresh-reset>${ICONS.shield(17)} ${esc(t('comebackBtn'))}</button>
    </section>
  ` : '';

  const antiDriftHtml = drift ? `
    <section class="antidrift-bar" aria-label="${esc(t('antiDriftEyebrow'))}">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
        <div style="min-width:0;">
          <div class="eyebrow" style="color:var(--warm-ink);">${esc(t('antiDriftEyebrow'))}</div>
          <div style="font-weight:750; font-size:0.94rem; margin-top:2px; word-break:break-word;">
            ${esc(t('antiDriftTitle', { title: drift.block.title, mins: drift.overdueMins }))}
          </div>
          <div class="muted" style="font-size:0.8rem; margin-top:2px;">${esc(t('antiDriftSub'))}</div>
        </div>
        <button type="button" class="icon-btn" style="width:36px; height:36px; border:none; background:transparent;" data-drift-dismiss="${esc(drift.block.id)}" aria-label="${esc(t('antiDriftDismiss'))}">
          ${ICONS.close(16)}
        </button>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button type="button" class="btn btn-warm" style="min-height:38px; padding:0 12px; font-size:0.78rem;" data-drift-shrink="${esc(drift.block.id)}">${ICONS.bolt(14)} ${esc(t('antiDriftShrink'))}</button>
        <button type="button" class="btn btn-soft" style="min-height:38px; padding:0 12px; font-size:0.78rem;" data-drift-shift="${esc(drift.block.id)}">${esc(t('antiDriftShift'))}</button>
        <button type="button" class="btn btn-ghost" style="min-height:38px; padding:0 12px; font-size:0.78rem;" data-drift-rebalance>${esc(t('antiDriftRebalance'))}</button>
      </div>
    </section>
  ` : '';

  const slumpHtml = (slump.todayIsSlumpDay && !slump.shieldActiveToday) ? `
    <section class="slump-shield-card">
      <div style="min-width:0; flex:1;">
        <div class="eyebrow" style="color:var(--accent-ink);">${esc(t('slumpEyebrow'))}</div>
        <div style="font-weight:740; font-size:0.9rem; margin-top:2px;">${esc(t('slumpTitle', { day: formatWeekday(slump.slumpWeekdayIndex) }))}</div>
        <div class="muted" style="font-size:0.78rem; margin-top:2px;">${esc(t('slumpSub'))}</div>
      </div>
      <button type="button" class="btn btn-soft" style="min-height:38px;" data-activate-shield>${ICONS.shield(16)} ${esc(t('slumpActivate'))}</button>
    </section>
  ` : '';

  let spotlightHtml = '';
  if (next) {
    const pColor = PILLAR_COLORS[next.pillar] || PILLAR_COLORS.work;
    const microHtml = next.microSteps?.length
      ? `
        <div class="spotlight-micro">
          ${next.microSteps.map((ms, msIdx) => `
            <button type="button" class="micro-row ${ms.done ? 'done' : ''}" data-toggle-micro="${esc(next.id)}" data-micro-id="${esc(ms.id)}" data-micro-idx="${msIdx}">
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
          <button type="button" class="ignition-core" id="now-ignition-core" data-block-id="${esc(next.id)}">
            <span class="ignition-ring-wrap" aria-hidden="true">
              <svg class="ignition-ring-svg" viewBox="0 0 36 36">
                <circle class="ignition-ring-bg" cx="18" cy="18" r="16" fill="none" stroke-width="2.5" />
                <circle class="ignition-ring-fg" cx="18" cy="18" r="16" fill="none" stroke-width="2.5" stroke-linecap="round" />
              </svg>
              ${ICONS.bolt(16)}
            </span>
            <span id="now-ignition-label">${esc(t('ignite2m'))}</span>
          </button>
          <button type="button" class="btn btn-primary btn-lg" data-now-focus="${esc(next.id)}">
            ${ICONS.focus(17)} ${esc(t('startFocus'))}
          </button>
        </div>
        <div class="ignition-hint" id="now-ignition-hint">${esc(t('igniteCoreHold'))}</div>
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
          <button type="button" class="btn btn-ghost" data-now-dump>${ICONS.mic(17)} ${esc(t('ritualDumpBtn'))}</button>
        </div>
      </section>
    `;
  }

  el.innerHTML = `
    <div class="workspace-grid">
      <div class="workspace-col">
        ${inviteHtml}
        ${comebackHtml}
        ${antiDriftHtml}
        ${slumpHtml}
        ${spotlightHtml}

        <div class="rituals-grid">
          <button type="button" class="ritual-tile" data-now-dump>
            <span class="ritual-icon">${ICONS.mic(18)}</span>
            <div style="min-width:0;">
              <div style="font-weight:740; font-size:0.84rem; line-height:1.2;">${esc(t('ritualDumpBtn'))}</div>
              <div class="muted" style="font-size:0.7rem; margin-top:2px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(t('ritualDumpSub'))}</div>
            </div>
          </button>
          <button type="button" class="ritual-tile ${shutdownDone ? 'sealed' : (isEvening ? 'highlight' : '')}" data-now-shutdown>
            <span class="ritual-icon" style="${shutdownDone ? 'background:var(--mint-soft); color:var(--mint-ink);' : 'background:var(--warm-soft); color:var(--warm-ink);'}">
              ${shutdownDone ? ICONS.check(17) : ICONS.sunset(18)}
            </span>
            <div style="min-width:0;">
              <div style="font-weight:740; font-size:0.84rem; line-height:1.2;">${esc(t('ritualShutdownBtn'))}</div>
              <div class="muted" style="font-size:0.7rem; margin-top:2px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                ${esc(shutdownDone ? t('ritualShutdownDone') : t('ritualShutdownSub'))}
              </div>
            </div>
          </button>
        </div>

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
              <div style="font-weight:800; font-size:1.12rem; margin-top:2px; font-variant-numeric:tabular-nums;">
                ${mom7.active}/${mom7.total} <span class="muted" style="font-size:0.78rem; font-weight:600;">(${mom7.pct}%)</span>
              </div>
            </div>
            <div>
              <div class="eyebrow">${esc(t('capacityTitle'))}</div>
              <div id="now-capacity-text" style="font-weight:700; font-size:0.84rem; margin-top:4px; font-variant-numeric:tabular-nums;">
                ${esc(capText)}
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

  el.querySelector('[data-accept-invite]')?.addEventListener('click', () => cb.acceptPendingInvite());
  el.querySelector('[data-dismiss-invite]')?.addEventListener('click', () => cb.dismissPendingInvite());
  el.querySelector('[data-fresh-reset]')?.addEventListener('click', () => cb.freshStartReset());
  el.querySelector('[data-activate-shield]')?.addEventListener('click', () => cb.activateShield());

  el.querySelector('[data-drift-dismiss]')?.addEventListener('click', (e) => cb.snoozeDrift(e.currentTarget.dataset.driftDismiss));
  el.querySelector('[data-drift-shrink]')?.addEventListener('click', (e) => cb.openFocus(e.currentTarget.dataset.driftShrink, 2));
  el.querySelector('[data-drift-shift]')?.addEventListener('click', (e) => cb.shiftBlockForward(e.currentTarget.dataset.driftShift, 30));
  el.querySelector('[data-drift-rebalance]')?.addEventListener('click', () => cb.recalibrateDay());

  el.querySelectorAll('[data-toggle-micro]').forEach(btn => {
    btn.addEventListener('click', () => cb.toggleMicro(btn.dataset.toggleMicro, btn.dataset.microId, Number(btn.dataset.microIdx || 0)));
  });
  const igBtn = el.querySelector('#now-ignition-core');
  if (igBtn) {
    const labelEl = el.querySelector('#now-ignition-label');
    const hintEl = el.querySelector('#now-ignition-hint');
    bindIgnitionCore(igBtn, {
      onChargeState: (charging) => {
        if (labelEl) labelEl.textContent = charging ? t('igniteCoreCharging') : t('ignite2m');
        if (hintEl) hintEl.textContent = charging ? t('igniteCoreCharging') : t('igniteCoreHold');
      },
      onFire: () => cb.openFocus(igBtn.dataset.blockId, 2)
    });
  }
  el.querySelectorAll('[data-now-focus]').forEach(btn => btn.addEventListener('click', () => cb.openFocus(btn.dataset.nowFocus)));
  el.querySelector('[data-now-complete]')?.addEventListener('click', (e) => cb.toggleBlock(e.currentTarget.dataset.nowComplete, e));
  el.querySelector('[data-now-design]')?.addEventListener('click', () => cb.autoDesignDay());
  el.querySelectorAll('[data-now-dump]').forEach(btn => btn.addEventListener('click', () => cb.openBrainDump()));
  el.querySelector('[data-now-shutdown]')?.addEventListener('click', () => cb.openShutdown());
  el.querySelector('[data-open-rescue]')?.addEventListener('click', () => cb.openRescue());
  el.querySelector('[data-goto-day]')?.addEventListener('click', () => cb.switchTab('day'));
  el.querySelectorAll('[data-toggle-block]').forEach(btn => btn.addEventListener('click', () => cb.toggleBlock(btn.dataset.toggleBlock)));
  el.querySelectorAll('[data-edit-block]').forEach(btn => btn.addEventListener('click', () => cb.openBlockSheet(btn.dataset.editBlock)));
}
