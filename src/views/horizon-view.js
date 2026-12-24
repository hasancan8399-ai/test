import { esc, getFutureTrajectory, getHorizonChapter, PILLAR_COLORS, runtime } from '../core/state.js';
import { t, formatDuration } from '../i18n/index.js';
import { ICONS } from '../components/icons.js';
import { mountHorizonCanvas, redrawHorizonOnce } from '../components/horizon-canvas.js';
import { audio } from '../core/audio.js';

function pillarLabel(p) {
  if (p === 'vitality') return t('pillarVitality');
  if (p === 'growth') return t('pillarGrowth');
  if (p === 'life') return t('pillarLife');
  return t('pillarWork');
}

export function renderHorizonView(el, cb) {
  if (!el) return;
  const ch = getHorizonChapter();
  const total = runtime.state.metrics.totalCompleted || 0;
  const left = ch.nextAt ? Math.max(0, ch.nextAt - total) : 0;
  const pillars = runtime.state.pillars;
  const hDays = runtime.horizonDays || 90;
  const traj = getFutureTrajectory(hDays);

  el.innerHTML = `
    <div class="workspace-grid">
      <div class="workspace-col">
        <section class="card" style="display:flex; flex-direction:column; gap:14px;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap;">
            <div>
              <div class="eyebrow">${esc(t('horizonTitle'))}</div>
              <h2 class="section-title" style="font-size:1.3rem; margin-top:4px;">${esc(t('horizonChapter', { num: ch.num, name: t(ch.key) }))}</h2>
              <p class="muted" style="margin:4px 0 0 0; font-size:0.86rem;">${esc(t('horizonSub'))}</p>
            </div>
            <div class="segmented" role="group" aria-label="${esc(t('forkHorizonLabel'))}">
              ${[30, 60, 90].map(d => `<button type="button" class="seg-btn ${hDays === d ? 'active' : ''}" data-horizon-days="${d}">+${d}${esc(t('dayShortUnit'))}</button>`).join('')}
            </div>
          </div>

          <div class="horizon-frame">
            <canvas id="horizon-canvas" aria-label="${esc(t('horizonTitle'))}"></canvas>
          </div>

          <div class="future-slider-wrap">
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.74rem; font-weight:700;" class="muted">
              <span>${esc(t('forkHorizonLabel'))}</span>
              <span id="fork-days-readout" style="color:var(--accent-ink); font-variant-numeric:tabular-nums;">+${hDays}${esc(t('dayShortUnit'))}</span>
            </div>
            <input id="future-slider" class="future-slider" type="range" min="7" max="90" step="1" value="${hDays}" aria-label="${esc(t('forkHorizonLabel'))}" />
          </div>

          <div class="fork-legend">
            <div style="display:flex; gap:10px; flex-wrap:wrap;">
              <span class="pill mint" id="fork-morvia-pill">${esc(t('forkMorviaPath'))}: ${esc(t('forkProjectedHrs', { hrs: traj.morviaHours }))}</span>
              <span class="pill warm" id="fork-drift-pill">${esc(t('forkOldLoop'))}: ${esc(t('forkProjectedHrs', { hrs: traj.driftHours }))}</span>
            </div>
            <span class="pill accent" id="fork-delta-pill">${esc(t('forkDeltaBadge', { hrs: traj.deltaHours }))}</span>
          </div>

          <div class="fork-stats-row">
            <div class="fork-stat-box">
              <div class="eyebrow">${esc(t('forkArrivalLabel', { date: traj.arrivalISO }))}</div>
              <div style="font-weight:800; font-size:1rem; margin-top:4px; color:var(--mint-ink);">
                ${esc(t('forkPulledTotal', { days: traj.daysPulledCloserTotal }))}
              </div>
            </div>
            <div class="fork-stat-box">
              <div class="eyebrow">${esc(t('chapter' + ch.num))}</div>
              <div style="font-weight:750; font-size:0.88rem; margin-top:4px;">
                ${esc(traj.daysPulledCloserToday > 0 ? t('forkPulledToday', { days: traj.daysPulledCloserToday }) : (ch.nextAt ? t('horizonNextMilestone', { left, next: ch.num + 1 }) : t('horizonMaxMilestone')))}
              </div>
            </div>
          </div>

          <div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${Math.round(ch.progress * 100)}%;"></div>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-top:10px; flex-wrap:wrap;">
              <span class="muted" style="font-size:0.78rem; font-weight:600;">
                ${esc(ch.nextAt ? t('horizonNextMilestone', { left, next: ch.num + 1 }) : t('horizonMaxMilestone'))}
              </span>
              <button type="button" class="btn btn-primary" data-share-future>
                ${ICONS.share(16)} ${esc(t('forkShareBtn'))}
              </button>
            </div>
          </div>
        </section>
      </div>

      <div class="workspace-col">
        <section class="card" style="display:flex; flex-direction:column; gap:14px;">
          <div class="card-head" style="margin-bottom:0;">
            <div>
              <h3 class="section-title">${esc(t('pillarsTitle'))}</h3>
              <div class="muted" style="font-size:0.8rem; margin-top:2px;">${esc(t('chapter' + ch.num + 'Desc'))}</div>
            </div>
            <button type="button" class="btn btn-soft" data-add-pillar>${ICONS.plus(16)} ${esc(t('pillarsAddBtn'))}</button>
          </div>

          ${pillars.length ? `
            <div style="display:flex; flex-direction:column; gap:10px;">
              ${pillars.map(p => {
                const color = PILLAR_COLORS[p.pillar] || PILLAR_COLORS.growth;
                const wkTarget = Math.max(30, p.targetWeeklyMins || 180);
                const barPct = Math.min(100, Math.round(((p.totalCompletedMins || 0) % wkTarget) / wkTarget * 100) || (p.totalCompletedMins > 0 ? 100 : 0));
                return `
                  <div class="card card-tight" style="background:var(--surface-subtle); border-left:3.5px solid ${color}; display:flex; flex-direction:column; gap:10px;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px;">
                      <div style="min-width:0; flex:1;">
                        <div class="pill" style="padding:2px 8px; font-size:0.68rem; margin-bottom:6px;">
                          <span class="pillar-dot" style="background:${color};"></span>
                          ${esc(pillarLabel(p.pillar))}
                        </div>
                        <div style="font-weight:750; font-size:1rem; word-break:break-word;">${esc(p.title)}</div>
                        <div class="muted" style="font-size:0.78rem; margin-top:3px; font-variant-numeric:tabular-nums;">
                          ${esc(t('pillarProgressMeta', { mins: formatDuration(p.totalCompletedMins || 0), blocks: p.completedBlocks || 0 }))}
                        </div>
                      </div>
                      <button type="button" class="icon-btn" style="width:40px; height:40px;" data-edit-pillar="${esc(p.id)}" aria-label="${esc(t('edit'))}">
                        ${ICONS.edit(16)}
                      </button>
                    </div>
                    <div>
                      <div style="display:flex; justify-content:space-between; font-size:0.74rem; margin-bottom:5px;" class="muted">
                        <span>${esc(t('pillarTargetWeekly', { mins: formatDuration(wkTarget) }))}</span>
                        <span>${barPct}%</span>
                      </div>
                      <div class="progress-track">
                        <div class="progress-fill" style="width:${barPct}%; background:${color};"></div>
                      </div>
                    </div>
                    <button type="button" class="btn btn-ghost btn-full" data-schedule-pillar="${esc(p.id)}">
                      ${ICONS.plus(16)} ${esc(t('pillarScheduleToday'))}
                    </button>
                  </div>
                `;
              }).join('')}
            </div>
          ` : `
            <div class="empty-state">
              <div style="color:var(--accent-ink);">${ICONS.compass(28)}</div>
              <div class="muted" style="font-size:0.86rem; max-width:300px;">${esc(t('pillarsEmpty'))}</div>
              <button type="button" class="btn btn-primary" data-add-pillar>${ICONS.plus(16)} ${esc(t('pillarsAddBtn'))}</button>
            </div>
          `}
        </section>
      </div>
    </div>
  `;

  const syncLiveScrub = (days) => {
    runtime.horizonDays = days;
    const tr = getFutureTrajectory(days);
    const rd = el.querySelector('#fork-days-readout');
    const mp = el.querySelector('#fork-morvia-pill');
    const dp = el.querySelector('#fork-drift-pill');
    const dlp = el.querySelector('#fork-delta-pill');
    if (rd) rd.textContent = `+${days}${t('dayShortUnit')}`;
    if (mp) mp.textContent = `${t('forkMorviaPath')}: ${t('forkProjectedHrs', { hrs: tr.morviaHours })}`;
    if (dp) dp.textContent = `${t('forkOldLoop')}: ${t('forkProjectedHrs', { hrs: tr.driftHours })}`;
    if (dlp) dlp.textContent = t('forkDeltaBadge', { hrs: tr.deltaHours });
    el.querySelectorAll('[data-horizon-days]').forEach(x => x.classList.toggle('active', Number(x.dataset.horizonDays) === days));
    redrawHorizonOnce();
  };

  el.querySelector('#future-slider')?.addEventListener('input', (e) => {
    const days = Number(e.target.value);
    audio.detent((days - 7) / 83);
    syncLiveScrub(days);
  });

  el.querySelectorAll('[data-horizon-days]').forEach(btn => {
    btn.addEventListener('click', () => {
      const days = Number(btn.dataset.horizonDays);
      audio.detent((days - 7) / 83);
      const sl = el.querySelector('#future-slider');
      if (sl) sl.value = String(days);
      syncLiveScrub(days);
    });
  });
  el.querySelector('[data-share-future]')?.addEventListener('click', () => cb.openFutureCard());
  el.querySelectorAll('[data-add-pillar]').forEach(btn => btn.addEventListener('click', () => cb.openPillarSheet(null)));
  el.querySelectorAll('[data-edit-pillar]').forEach(btn => btn.addEventListener('click', () => cb.openPillarSheet(btn.dataset.editPillar)));
  el.querySelectorAll('[data-schedule-pillar]').forEach(btn => btn.addEventListener('click', () => cb.schedulePillarToday(btn.dataset.schedulePillar)));

  mountHorizonCanvas(el.querySelector('#horizon-canvas'));
}
