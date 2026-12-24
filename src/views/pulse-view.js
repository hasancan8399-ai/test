import { esc, getRollingMomentum, getSlumpAnalysis, runtime, todayISO } from '../core/state.js';
import { t, formatDuration, formatClock, formatWeekday } from '../i18n/index.js';
import { ICONS } from '../components/icons.js';
import { mountConstellationCanvas, playConstellationMelody } from '../components/constellation-canvas.js';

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
  const slump = getSlumpAnalysis();
  const todayKey = todayISO();
  const selDate = runtime.selectedMatrixDate || todayKey;
  const todayRec = s.history[todayKey] || { completed: 0, focusMins: 0, cyclesBroken: 0 };

  // Build 16-week (112 days) compounding matrix
  const today = new Date();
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
    ? t('matrixDayInfo', { date: selDate, done: selRec.completed || 0, mins: formatDuration(selRec.focusMins || 0) })
    : t('matrixDayEmpty', { date: selDate });

  // Peak flow window from live completed blocks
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

  // Live-reactive 3rd behavioral insight (FIXED — reacts immediately to completed blocks, focus mins, slump!)
  let thirdInsight = '';
  if ((todayRec.completed || 0) > 0 || (todayRec.focusMins || 0) > 0) {
    thirdInsight = t('insightTodayActive', {
      done: todayRec.completed || 0,
      mins: formatDuration(todayRec.focusMins || 0)
    });
  } else if (mom7.pct >= 70) {
    thirdInsight = t('insightTipStrong', { pct: mom7.pct });
  } else if (mom7.pct <= 30) {
    thirdInsight = t('insightTipLow');
  } else {
    thirdInsight = t('insightTipBalanced', { pct: mom7.pct });
  }

  const slumpNoteHtml = slump.hasData ? `
    <div class="card card-tight" style="background:var(--accent-soft); border-color:rgba(124,140,255,0.3); display:flex; gap:10px; align-items:flex-start;">
      <span style="color:var(--accent-ink); flex-shrink:0; margin-top:2px;">${ICONS.shield(18)}</span>
      <div style="font-size:0.86rem; font-weight:650;">
        ${esc(t('insightSlumpDetected', { day: formatWeekday(slump.slumpWeekdayIndex), rate: slump.slumpRate }))}
      </div>
    </div>
  ` : '';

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
              <div class="muted" style="font-size:0.74rem;">${s.metrics.totalCompleted || 0} ${esc((s.metrics.totalCompleted || 0) === 1 ? t('kpiCompletedSingle') : t('kpiCompletedPlural'))}</div>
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
          <div class="card-head" style="margin-bottom:0; flex-wrap:wrap;">
            <div style="min-width:0;">
              <h3 class="section-title" style="font-size:1.05rem;">${esc(t('constellationTitle'))}</h3>
              <div class="muted" style="font-size:0.78rem; margin-top:2px;">${esc(t('constellationSub'))}</div>
            </div>
            <button type="button" class="btn btn-soft" style="min-height:36px; padding:0 12px; font-size:0.76rem;" id="constellation-play-btn">
              ${ICONS.play(13)} <span>${esc(t('constellationPlayBtn'))}</span>
            </button>
          </div>
          <div class="constellation-frame">
            <canvas id="constellation-canvas" aria-label="${esc(t('constellationTitle'))}"></canvas>
          </div>
          <div id="constellation-readout" class="pill accent" style="align-self:flex-start; white-space:normal; font-size:0.74rem;">
            ${esc(t('constellationEmptyStar'))}
          </div>
        </section>

        <section class="card" style="display:flex; flex-direction:column; gap:12px;">
          <h3 class="section-title" style="font-size:1rem;">${esc(t('insightsTitle'))}</h3>
          <div class="card card-tight" style="background:var(--surface-subtle); display:flex; gap:10px; align-items:flex-start;">
            <span style="color:var(--mint-ink); flex-shrink:0; margin-top:2px;">${ICONS.focus(18)}</span>
            <div id="insight-peak-text" style="font-size:0.88rem; font-weight:600;">${esc(peakText)}</div>
          </div>
          <div class="card card-tight" style="background:var(--surface-subtle); display:flex; gap:10px; align-items:flex-start;">
            <span style="color:var(--warm-ink); flex-shrink:0; margin-top:2px;">${ICONS.rescue(18)}</span>
            <div style="font-size:0.88rem; font-weight:600;">${esc(topFrictionText)}</div>
          </div>
          <div class="spotlight-card" style="padding:14px 16px;">
            <div style="display:flex; gap:10px; align-items:flex-start;">
              <span style="color:var(--accent-ink); flex-shrink:0; margin-top:2px;">${ICONS.guide(18)}</span>
              <div id="insight-live-tip" style="font-size:0.88rem; font-weight:650; line-height:1.45;">${esc(thirdInsight)}</div>
            </div>
          </div>
          ${slumpNoteHtml}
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

  const starReadout = el.querySelector('#constellation-readout');
  const formatStar = (n) => n.isGhost
    ? t('constellationEmptyStar')
    : t('constellationStarInfo', { title: n.title, mins: formatDuration(n.mins), date: n.dateISO });

  const nodes = mountConstellationCanvas(el.querySelector('#constellation-canvas'), {
    onSelectStar: (n) => {
      if (starReadout) starReadout.textContent = formatStar(n);
    }
  });
  if (nodes?.length && starReadout) {
    starReadout.textContent = formatStar(nodes[Math.min(runtime.selectedStarIndex || 0, nodes.length - 1)]);
  }

  const playBtn = el.querySelector('#constellation-play-btn');
  playBtn?.addEventListener('click', () => {
    const label = playBtn.querySelector('span');
    if (label) label.textContent = t('constellationPlayingBtn');
    playConstellationMelody(
      (n) => { if (starReadout) starReadout.textContent = formatStar(n); },
      () => { if (label) label.textContent = t('constellationPlayBtn'); }
    );
  });

  el.querySelectorAll('[data-matrix-date]').forEach(cell => {
    cell.addEventListener('click', () => {
      const iso = cell.dataset.matrixDate;
      runtime.selectedMatrixDate = iso;
      const rec = s.history[iso];
      const readout = el.querySelector('#matrix-readout');
      if (readout) {
        readout.textContent = rec && (rec.completed > 0 || rec.focusMins > 0)
          ? t('matrixDayInfo', { date: iso, done: rec.completed || 0, mins: formatDuration(rec.focusMins || 0) })
          : t('matrixDayEmpty', { date: iso });
      }
    });
  });
}
