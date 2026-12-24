import { esc, getHorizonChapter, PILLAR_COLORS, runtime } from '../core/state.js';
import { t, formatDuration } from '../i18n/index.js';
import { ICONS } from '../components/icons.js';
import { mountHorizonCanvas } from '../components/horizon-canvas.js';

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

  el.innerHTML = `
    <div class="workspace-grid">
      <div class="workspace-col">
        <section class="card" style="display:flex; flex-direction:column; gap:14px;">
          <div>
            <div class="eyebrow">${esc(t('horizonTitle'))}</div>
            <h2 class="section-title" style="font-size:1.3rem; margin-top:4px;">${esc(t('horizonChapter', { num: ch.num, name: t(ch.key) }))}</h2>
            <p class="muted" style="margin:4px 0 0 0; font-size:0.88rem;">${esc(t(ch.descKey))}</p>
          </div>
          <div class="horizon-frame">
            <canvas id="horizon-canvas" aria-label="${esc(t('horizonTitle'))}"></canvas>
            <div class="horizon-overlay">
              <span class="horizon-badge">${esc(t('horizonChapter', { num: ch.num, name: t(ch.key) }))}</span>
              <span class="horizon-badge">${total} ${esc(t('done').toLowerCase())}</span>
            </div>
          </div>
          <div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${Math.round(ch.progress * 100)}%;"></div>
            </div>
            <div class="muted" style="font-size:0.8rem; margin-top:8px; font-weight:600;">
              ${esc(ch.nextAt ? t('horizonNextMilestone', { left, next: ch.num + 1 }) : t('horizonMaxMilestone'))}
            </div>
          </div>
        </section>
      </div>

      <div class="workspace-col">
        <section class="card" style="display:flex; flex-direction:column; gap:14px;">
          <div class="card-head" style="margin-bottom:0;">
            <div>
              <h3 class="section-title">${esc(t('pillarsTitle'))}</h3>
              <div class="muted" style="font-size:0.8rem; margin-top:2px;">${esc(t('horizonSub'))}</div>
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
                          ${esc(t('pillarProgressMeta', { mins: p.totalCompletedMins || 0, blocks: p.completedBlocks || 0 }))}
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

  el.querySelectorAll('[data-add-pillar]').forEach(btn => btn.addEventListener('click', () => cb.openPillarSheet(null)));
  el.querySelectorAll('[data-edit-pillar]').forEach(btn => btn.addEventListener('click', () => cb.openPillarSheet(btn.dataset.editPillar)));
  el.querySelectorAll('[data-schedule-pillar]').forEach(btn => btn.addEventListener('click', () => cb.schedulePillarToday(btn.dataset.schedulePillar)));

  mountHorizonCanvas(el.querySelector('#horizon-canvas'));
}
