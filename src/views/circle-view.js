import { esc, runtime } from '../core/state.js';
import { socialAdapter } from '../core/adapters/social-adapter.js';
import { getLang, t } from '../i18n/index.js';
import { ICONS } from '../components/icons.js';

export function renderCircleView(el, cb) {
  if (!el) return;
  const s = runtime.state;
  const lang = getLang();
  const soc = s.social;
  const userPts = socialAdapter.computeUserMomentumScore(s);
  const peers = socialAdapter.getLiveCoFocusPeers(s, lang);
  const board = socialAdapter.getLeaderboard(s, lang);
  const squad = socialAdapter.getSquadChallenge(s);
  const duel = socialAdapter.getDuelSnapshot(s);
  const duelUserPts = duel.userPts;
  const duelOppPts = duel.opponentPts;
  const duelUserPct = duel.userPct;
  const duelOppPct = duel.oppPct;

  const ringCirc = 2 * Math.PI * 19;

  el.innerHTML = `
    <div class="workspace-grid balanced">
      <div class="workspace-col">
        <section class="card" style="display:flex; flex-direction:column; gap:14px;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap;">
            <div>
              <div class="eyebrow">${esc(t('circlePassTitle'))}</div>
              <h2 class="section-title" style="font-size:1.24rem; margin-top:2px;">@${esc(soc.handle)} · <span class="muted" style="font-size:0.9rem;">${esc(soc.code)}</span></h2>
              <p class="muted" style="margin:3px 0 0 0; font-size:0.82rem;">${esc(t('circleSub'))}</p>
            </div>
            <div class="kpi-tile" style="padding:10px 14px; text-align:right;">
              <div class="kpi-label">${esc(t('circleScoreLabel'))}</div>
              <div class="kpi-val" style="font-size:1.4rem; color:var(--accent-ink);">${userPts}</div>
            </div>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
            <button type="button" class="btn btn-soft" data-copy-invite>${ICONS.link(16)} <span>${esc(t('circleInviteBtn'))}</span></button>
            <button type="button" class="btn btn-warm" data-copy-duel>${ICONS.trophy(16)} <span>${esc(t('circleDuelBtn'))}</span></button>
          </div>

          <form id="circle-add-form" style="display:flex; gap:8px;">
            <input id="circle-add-input" class="input" type="text" maxlength="36" placeholder="${esc(t('circleAddPlaceholder'))}" aria-label="${esc(t('circleAddPlaceholder'))}" />
            <button type="submit" class="btn btn-primary" style="flex-shrink:0;">${esc(t('circleAddBtn'))}</button>
          </form>
        </section>

        <section class="card" style="display:flex; flex-direction:column; gap:12px;">
          <div class="card-head" style="margin-bottom:0;">
            <div>
              <h3 class="section-title" style="font-size:1.02rem;">${esc(t('circleCoFocusTitle'))}</h3>
              <div class="muted" style="font-size:0.78rem;">${esc(t('circleCoFocusSub'))}</div>
            </div>
            <button type="button" class="btn btn-primary" style="min-height:38px; padding:0 12px; font-size:0.78rem;" data-join-cofocus>
              ${ICONS.focus(15)} ${esc(t('circleJoinFocus'))}
            </button>
          </div>

          <div style="display:flex; flex-direction:column; gap:8px;">
            ${peers.map(p => {
              const offset = ringCirc * (1 - p.progress);
              const statusText = p.status === 'focusing'
                ? t('circleStatusFocusing')
                : p.status === 'completed'
                  ? t('circleStatusDone')
                  : t('circleStatusReady');
              return `
                <div class="peer-row">
                  <div class="cofocus-avatar">
                    <svg width="44" height="44" viewBox="0 0 44 44">
                      <circle cx="22" cy="22" r="19" fill="none" stroke="var(--border-strong)" stroke-width="3" />
                      <circle cx="22" cy="22" r="19" fill="none" stroke="${p.accent}" stroke-width="3" stroke-linecap="round"
                        stroke-dasharray="${ringCirc.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" />
                    </svg>
                    <span class="cofocus-initials" style="background:${p.accent};">${esc(p.name.charAt(0).toUpperCase())}</span>
                  </div>
                  <div style="min-width:0; flex:1;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                      <span style="font-weight:740; font-size:0.9rem;">${esc(p.name)} <span class="muted" style="font-weight:500; font-size:0.76rem;">@${esc(p.handle)}</span></span>
                      <span class="pill ${p.status === 'focusing' ? 'mint' : p.status === 'completed' ? 'accent' : ''}" style="padding:2px 8px; font-size:0.64rem;">${esc(statusText)}</span>
                    </div>
                    <div class="muted" style="font-size:0.76rem; margin-top:2px;">${esc(p.topic)}</div>
                    <div class="nudge-row">
                      <button type="button" class="nudge-btn" data-nudge-id="${esc(p.id)}" data-nudge-kind="${esc(t('circleNudgeSpark'))}">⚡ ${esc(t('circleNudgeSpark'))}</button>
                      <button type="button" class="nudge-btn" data-nudge-id="${esc(p.id)}" data-nudge-kind="${esc(t('circleNudgeCheer'))}">👏 ${esc(t('circleNudgeCheer'))}</button>
                      <button type="button" class="nudge-btn" data-nudge-id="${esc(p.id)}" data-nudge-kind="${esc(t('circleNudgeGentle'))}">🌿 ${esc(t('circleNudgeGentle'))}</button>
                    </div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </section>
      </div>

      <div class="workspace-col">
        <section class="card" style="display:flex; flex-direction:column; gap:14px;">
          <div class="card-head" style="margin-bottom:0;">
            <div>
              <div class="eyebrow" style="color:var(--warm-ink);">${esc(t('circleDuelTitle'))}</div>
              <h3 class="section-title" style="font-size:1.05rem; margin-top:2px;">${esc(t('circleDuelYou'))} vs ${esc(duel.opponentName)}</h3>
            </div>
            <span class="pill ${duel.goalReached ? 'mint' : 'warm'}">
              ${esc(duel.goalReached ? t('circleDuelGoalReached', { pts: duel.targetPts }) : t('circleDuelTarget', { pts: duel.targetPts }))}
            </span>
          </div>

          <div class="duel-track-wrap">
            <div class="duel-bar-row">
              <div style="display:flex; justify-content:space-between; font-size:0.82rem; font-weight:750;">
                <span>${esc(t('circleDuelYou'))}</span>
                <span style="color:var(--accent-ink); font-variant-numeric:tabular-nums;">${duelUserPts} ${esc(t('ptsUnit'))}</span>
              </div>
              <div class="progress-track" style="height:10px;">
                <div class="progress-fill" style="width:${duelUserPct}%;"></div>
              </div>
            </div>
            <div class="duel-bar-row">
              <div style="display:flex; justify-content:space-between; font-size:0.82rem; font-weight:700;">
                <span>${esc(duel.opponentName)} (@${esc(duel.opponentHandle)})</span>
                <span class="muted" style="font-variant-numeric:tabular-nums;">${duelOppPts} ${esc(t('ptsUnit'))}</span>
              </div>
              <div class="progress-track" style="height:10px;">
                <div class="progress-fill" style="width:${duelOppPct}%; background:var(--warm);"></div>
              </div>
            </div>
          </div>

          <div class="chip-row">
            ${soc.friends.filter(f => f.id !== duel.opponentId).slice(0, 3).map(f => `
              <button type="button" class="chip chip-sm" data-duel-friend="${esc(f.id)}">${ICONS.trophy(13)} ${esc(f.name)}</button>
            `).join('')}
          </div>
        </section>

        <section class="card" style="display:flex; flex-direction:column; gap:10px;">
          <div class="card-head" style="margin-bottom:0;">
            <h3 class="section-title" style="font-size:1rem;">${esc(t('circleSquadTitle'))}</h3>
            <span class="pill mint">${squad.pct}%</span>
          </div>
          <div class="muted" style="font-size:0.82rem; font-variant-numeric:tabular-nums;">
            ${esc(t('circleSquadMeta', { done: squad.total, target: squad.target }))}
          </div>
          <div class="progress-track" style="height:9px;">
            <div class="progress-fill" style="width:${squad.pct}%;"></div>
          </div>
        </section>

        <section class="card" style="display:flex; flex-direction:column; gap:10px;">
          <div>
            <h3 class="section-title" style="font-size:1rem;">${esc(t('circleLeagueTitle'))}</h3>
            <div class="muted" style="font-size:0.76rem; margin-top:2px;">${esc(t('circleLeagueNote'))}</div>
          </div>
          <div style="display:flex; flex-direction:column; gap:6px;">
            ${board.map((row, idx) => `
              <div class="league-row ${row.isYou ? 'is-you' : ''}">
                <div style="display:flex; align-items:center; gap:10px; min-width:0;">
                  <span class="league-rank">${idx + 1}</span>
                  <span class="pillar-dot" style="width:10px; height:10px; background:${row.accent};"></span>
                  <span style="font-weight:${row.isYou ? '800' : '650'}; font-size:0.88rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(row.name)} <span class="muted" style="font-weight:500; font-size:0.74rem;">@${esc(row.handle)}</span></span>
                </div>
                <span style="font-weight:800; font-size:0.88rem; font-variant-numeric:tabular-nums;">${row.pts}</span>
              </div>
            `).join('')}
          </div>
        </section>
      </div>
    </div>
  `;

  el.querySelector('[data-copy-invite]')?.addEventListener('click', () => cb.copyShareLink('invite'));
  el.querySelector('[data-copy-duel]')?.addEventListener('click', () => cb.copyShareLink('duel'));
  el.querySelector('[data-join-cofocus]')?.addEventListener('click', () => cb.openFocus(null, 25));

  el.querySelector('#circle-add-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = el.querySelector('#circle-add-input');
    const val = inp?.value.trim();
    if (!val) return;
    cb.addCircleFriend(val);
    inp.value = '';
  });

  el.querySelectorAll('[data-nudge-id]').forEach(btn => {
    btn.addEventListener('click', () => cb.sendCircleNudge(btn.dataset.nudgeId, btn.dataset.nudgeKind));
  });

  el.querySelectorAll('[data-duel-friend]').forEach(btn => {
    btn.addEventListener('click', () => cb.startCircleDuel(btn.dataset.duelFriend));
  });
}
