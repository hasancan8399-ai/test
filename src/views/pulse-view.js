import { esc, getRollingMomentum, runtime, todayISO } from '../core/state.js';
import { t, formatDuration, formatClock } from '../i18n/index.js';
import { ICONS } from '../components/icons.js';

function frictionLabel(type) {
  if (type === 'distracted') return t('rescueDistracted');
  if (type === 'lowEnergy') return t('rescueLowEnergy');
  if (type === 'behind') return t('rescueBehind');
  return t('rescueOverwhelmed');
}

export function renderPulseView(el) {
  if (!el) return;
  const s = runtime.state;
  const mom7 = getRollingMomentum(7);
  const mom30 = getRollingMomentum(30);
  const selDate = runtime.selectedMatrixDate || todayISO();

  // Build 16-week (112 days) compounding matrix
  const today = new Date();
  const todayKey = todayISO(today);
  const cells = [];
  for (let i = 111; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const iso = todayISO(d);
    const rec = s.history[iso];
    const score = rec ? (rec.completed || 0) + Math.floor((rec.focusMins || 0) / 30) : 0;
    const lvl = score >= 5 ? 'l4' : score >= 3 ? 'l3' : score >= 2 ? 'l2' : score >= 1 ? 'l1' : '';
    const isToday = iso === todayKey;
    cells.push(`<button type="button" class="matrix-cell ${lvl} ${isToday ? 'today' : ''}" data-matrix-date="${iso}" aria-label="${esc(iso)}"></button>`);
  }

  const selRec = s.history[selDate];
  const selText = selRec && (selRec.completed > 0 || selRec.focusMins > 0)
    ? t('matrixDayInfo', { date: selDate, done: selRec.completed || 0, mins: selRec.focusMins || 0 })
    : t('matrixDayEmpty', { date: selDate });

  // Peak flow window from completed blocks
  const hourBuckets = {};
  for (const b of s.blocks) {
    if (b.completed && b.completedAt) {
      const hr = new Date(b.completedAt).getHours();
      hourBuckets[hr] = (hourBuckets[hr] || 0) + 1;
    }
  }
  const peakEntry = Object.entries(hourBuckets).sort((a, b) => b[1] - a[1])[0];
  const peakText = peakEntry
    ? t('insightPeak', { hour: formatClock(Number(peakEntry[0]) * 60) })
    : t('insightPeakEmpty');

  // Friction breakdown
  const counts = {};
  for (const f of s.frictionLog) {
    counts[f.type] = (counts[f.type] || 0) + 1;
  }
  const frictionEntries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const maxFriction = frictionEntries[0]?.[1] || 1;
  const topFrictionText = frictionEntries.length
    ? t('insightFrictionTop', { type: frictionLabel(frictionEntries[0][0]), count: frictionEntries[0][1] })
    : t('insightFrictionEmpty');

  const tipKey = mom7.pct >= 70 ? 'insightTipStrong' : mom7.pct <= 30 ? 'insightTipLow' : 'insightTipBalanced';

  el.innerHTML = `
    <div class="workspace-grid balanced">
      <div class="workspace-col">
        <section class="card" style="display:flex; flex-direction:column; gap:14px;">
          <div>
            <div class="eyebrow">${esc(t('pulseTitle'))}</div>
            <p class="muted" style="margin:4px 0 0 0; font-size:0.86rem;">${esc(t('pulseSub'))}</p>
          </div>
          <div class="kpi-grid">
            <div class="kpi-tile">
              <div class="kpi-label">${esc(t('momentum7'))}</div>
              <div class="kpi-val">${mom7.pct}%</div>
              <div class="muted" style="font-size:0.74rem;">${esc(t('momentumDays', { done: mom7.active, total: mom7.total }))}</div>
            </div>
            <div class="kpi-tile">
              <div class="kpi-label">${esc(t('momentum30'))}</div>
              <div class="kpi-val">${mom30.pct}%</div>
              <div class="muted" style="font-size:0.74rem;">${esc(t('momentumDays', { done: mom30.active, total: mom30.total }))}</div>
            </div>
            <div class="kpi-tile">
              <div class="kpi-label">${esc(t('kpiFocusTotal'))}</div>
              <div class="kpi-val">${esc(formatDuration(s.metrics.totalFocusMins || 0))}</div>
            </div>
            <div class="kpi-tile">
              <div class="kpi-label">${esc(t('kpiCyclesBroken'))}</div>
              <div class="kpi-val">${s.metrics.cyclesBroken || 0}</div>
              <div class="muted" style="font-size:0.74rem;">${s.metrics.totalCompleted || 0} ${esc(t('kpiCompletedTotal').toLowerCase())}</div>
            </div>
          </div>
        </section>

        <section class="card" style="display:flex; flex-direction:column; gap:12px;">
          <div class="card-head" style="margin-bottom:0;">
            <h3 class="section-title" style="font-size:1rem;">${esc(t('matrixTitle'))}</h3>
            <span class="muted" style="font-size:0.74rem;">${esc(t('matrixHint'))}</span>
          </div>
          <div class="matrix-grid" role="group" aria-label="${esc(t('matrixTitle'))}">
            ${cells.join('')}
          </div>
          <div id="matrix-readout" class="pill accent" style="align-self:flex-start; white-space:normal; font-variant-numeric:tabular-nums;">
            ${esc(selText)}
          </div>
        </section>
      </div>

      <div class="workspace-col">
        <section class="card" style="display:flex; flex-direction:column; gap:12px;">
          <h3 class="section-title" style="font-size:1rem;">${esc(t('insightsTitle'))}</h3>
          <div class="card card-tight" style="background:var(--surface-subtle); display:flex; gap:10px; align-items:flex-start;">
            <span style="color:var(--mint-ink); flex-shrink:0; margin-top:2px;">${ICONS.focus(18)}</span>
            <div style="font-size:0.88rem; font-weight:600;">${esc(peakText)}</div>
          </div>
          <div class="card card-tight" style="background:var(--surface-subtle); display:flex; gap:10px; align-items:flex-start;">
            <span style="color:var(--warm-ink); flex-shrink:0; margin-top:2px;">${ICONS.rescue(18)}</span>
            <div style="font-size:0.88rem; font-weight:600;">${esc(topFrictionText)}</div>
          </div>
          <div class="spotlight-card" style="padding:14px 16px;">
            <div style="display:flex; gap:10px; align-items:flex-start;">
              <span style="color:var(--accent-ink); flex-shrink:0; margin-top:2px;">${ICONS.guide(18)}</span>
              <div style="font-size:0.88rem; font-weight:600; line-height:1.45;">${esc(t(tipKey))}</div>
            </div>
          </div>
        </section>

        <section class="card" style="display:flex; flex-direction:column; gap:10px;">
          <h3 class="section-title" style="font-size:1rem;">${esc(t('frictionChartTitle'))}</h3>
          ${frictionEntries.length ? frictionEntries.map(([type, count]) => `
            <div class="friction-bar-row">
              <div style="display:flex; justify-content:space-between; font-size:0.82rem; font-weight:650;">
                <span>${esc(frictionLabel(type))}</span>
                <span class="muted" style="font-variant-numeric:tabular-nums;">${count}×</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${Math.round((count / maxFriction) * 100)}%; background:var(--warm);"></div>
              </div>
            </div>
          `).join('') : `
            <div class="muted" style="font-size:0.85rem;">${esc(t('insightFrictionEmpty'))}</div>
          `}
        </section>
      </div>
    </div>
  `;

  el.querySelectorAll('[data-matrix-date]').forEach(cell => {
    cell.addEventListener('click', () => {
      const iso = cell.dataset.matrixDate;
      runtime.selectedMatrixDate = iso;
      const rec = s.history[iso];
      const readout = el.querySelector('#matrix-readout');
      if (readout) {
        readout.textContent = rec && (rec.completed > 0 || rec.focusMins > 0)
          ? t('matrixDayInfo', { date: iso, done: rec.completed || 0, mins: rec.focusMins || 0 })
          : t('matrixDayEmpty', { date: iso });
      }
    });
  });
}
