import { esc, runtime, uid, persist, nowMins } from '../core/state.js';
import { sliceIntoMicroSteps } from '../core/intelligence.js';
import { getLang, setLang, t, formatClock } from '../i18n/index.js';
import { ICONS } from './icons.js';
import { bindIgnitionCore } from '../core/kinetics.js';

// Half-hour precise slots for Wake (05:30..10:00) and Wind-down (20:00..23:30)
const WAKE_SLOTS = [330, 360, 390, 420, 450, 480, 510, 540, 570, 600];
const WIND_SLOTS = [1200, 1230, 1260, 1290, 1320, 1350, 1380, 1410];

function renderTimeRow(group, currentMins, slots) {
  const gridClass = group === 'wake' ? 'time-grid-5' : 'time-grid-4';
  return `
    <div class="${gridClass}" role="group">
      ${slots.map(mins => `
        <button type="button" class="picker-pill ${currentMins === mins ? 'active' : ''}" data-ob-time="${group}" data-mins="${mins}">
          ${formatClock(mins)}
        </button>
      `).join('')}
    </div>
  `;
}

export function renderOnboarding(host, callbacks) {
  if (!host) return;
  const s = runtime.state;
  if (s.preferences.onboardingCompleted) {
    host.classList.add('hidden');
    host.innerHTML = '';
    document.body.classList.remove('onboarding-active');
    return;
  }

  document.body.classList.add('onboarding-active');
  host.classList.remove('hidden');

  const step = runtime.onboardingStep;
  const draft = runtime.onboardingDraft;
  const lang = getLang();
  const theme = s.preferences.theme;
  const pending = s.social?.pendingInvite;

  const inviteHtml = pending ? `
    <div class="invite-banner">
      <div style="min-width:0; flex:1;">
        <div class="eyebrow" style="color:var(--accent-ink);">${esc(pending.kind === 'duel' ? t('inviteIncomingDuelTitle') : t('inviteIncomingTitle'))}</div>
        <div style="font-size:0.86rem; font-weight:650; margin-top:2px;">
          ${esc(pending.kind === 'duel'
            ? t('inviteIncomingDuelDesc', { name: pending.name, handle: pending.handle, pts: pending.pts })
            : t('inviteIncomingDesc', { name: pending.name, handle: pending.handle }))}
        </div>
      </div>
    </div>
  ` : '';

  const cycles = [
    { id: 'heavy', title: t('obCycleHeavy'), desc: t('obCycleHeavyDesc') },
    { id: 'scroll', title: t('obCycleScroll'), desc: t('obCycleScrollDesc') },
    { id: 'overload', title: t('obCycleOverload'), desc: t('obCycleOverloadDesc') },
    { id: 'broken', title: t('obCycleBroken'), desc: t('obCycleBrokenDesc') }
  ];

  const goalPresets = [
    t('obGoalPreset1'),
    t('obGoalPreset2'),
    t('obGoalPreset3'),
    t('obGoalPreset4')
  ];

  let bodyHtml = '';
  if (step === 0) {
    bodyHtml = `
      ${inviteHtml}
      <div>
        <div class="eyebrow">${esc(t('obStepLabel', { step: 1 }))}</div>
        <h1 class="onboarding-headline" style="margin-top:6px;">${esc(t('ob1Title'))}</h1>
        <p class="muted" style="margin:8px 0 0 0; font-size:0.95rem;">${esc(t('ob1Sub'))}</p>
      </div>
      <div class="rescue-grid">
        ${cycles.map(c => `
          <button type="button" class="rescue-option" data-ob-cycle="${c.id}" style="${draft.cycle === c.id ? 'border-color:var(--accent); background:var(--accent-soft);' : ''}">
            <div style="flex:1; min-width:0;">
              <div style="font-weight:750; font-size:0.95rem;">${esc(c.title)}</div>
              <div class="muted" style="font-size:0.82rem; margin-top:2px;">${esc(c.desc)}</div>
            </div>
            <span style="width:22px; height:22px; display:inline-flex; align-items:center; justify-content:center; border-radius:50%; flex-shrink:0; ${draft.cycle === c.id ? 'background:var(--accent); color:#fff;' : 'border:1.5px solid var(--border-strong);'}">${draft.cycle === c.id ? ICONS.check(13) : ''}</span>
          </button>
        `).join('')}
      </div>
      <div>
        <label class="eyebrow" for="ob-name-input" style="display:block; margin-bottom:6px;">${esc(t('obNameLabel'))}</label>
        <input id="ob-name-input" class="input" type="text" maxlength="40" placeholder="${esc(t('obNamePlaceholder'))}" value="${esc(draft.name)}" autocomplete="given-name" />
      </div>
      <button type="button" class="btn btn-primary btn-lg btn-full" data-ob-next>${esc(t('continue'))} ${ICONS.arrowRight(17)}</button>
    `;
  } else if (step === 1) {
    bodyHtml = `
      <div>
        <div class="eyebrow">${esc(t('obStepLabel', { step: 2 }))}</div>
        <h1 class="onboarding-headline" style="margin-top:6px;">${esc(t('ob2Title'))}</h1>
        <p class="muted" style="margin:8px 0 0 0; font-size:0.95rem;">${esc(t('ob2Sub'))}</p>
      </div>
      <div class="card card-tight" style="display:flex; flex-direction:column; gap:14px;">
        <div>
          <div class="eyebrow" style="margin-bottom:8px;">${esc(t('obWakeLabel'))} · <span style="color:var(--accent-ink);">${formatClock(draft.wakeMins)}</span></div>
          ${renderTimeRow('wake', draft.wakeMins, WAKE_SLOTS)}
        </div>
        <div>
          <div class="eyebrow" style="margin-bottom:8px;">${esc(t('obWindDownLabel'))} · <span style="color:var(--accent-ink);">${formatClock(draft.windDownMins)}</span></div>
          ${renderTimeRow('windDown', draft.windDownMins, WIND_SLOTS)}
        </div>
      </div>
      <div>
        <label class="eyebrow" for="ob-goal-input" style="display:block; margin-bottom:6px;">${esc(t('obGoalLabel'))}</label>
        <input id="ob-goal-input" class="input" type="text" maxlength="100" placeholder="${esc(t('obGoalPlaceholder'))}" value="${esc(draft.goal)}" />
        <div class="chip-row" style="margin-top:10px;">
          ${goalPresets.map(g => `<button type="button" class="chip chip-sm ${draft.goal === g ? 'active' : ''}" data-ob-goal="${esc(g)}">${esc(g)}</button>`).join('')}
        </div>
      </div>
      <div style="display:grid; grid-template-columns:1fr 2fr; gap:10px;">
        <button type="button" class="btn btn-ghost btn-lg" data-ob-back>${esc(t('back'))}</button>
        <button type="button" class="btn btn-primary btn-lg" data-ob-next>${esc(t('continue'))} ${ICONS.arrowRight(17)}</button>
      </div>
    `;
  } else {
    const previewTitle = draft.task.trim() || (lang === 'tr' ? 'Sunum slaytlarını hazırla' : 'Prepare presentation slides');
    const previewStep = sliceIntoMicroSteps(previewTitle, lang)[0];
    bodyHtml = `
      <div>
        <div class="eyebrow">${esc(t('obStepLabel', { step: 3 }))}</div>
        <h1 class="onboarding-headline" style="margin-top:6px;">${esc(t('ob3Title'))}</h1>
        <p class="muted" style="margin:8px 0 0 0; font-size:0.95rem;">${esc(t('ob3Sub'))}</p>
      </div>
      <div>
        <input id="ob-task-input" class="input" type="text" maxlength="140" placeholder="${esc(t('obTaskPlaceholder'))}" value="${esc(draft.task)}" />
      </div>
      <div class="spotlight-card" style="padding:18px;">
        <div class="eyebrow">${esc(t('obPreviewMicro'))}</div>
        <div id="ob-micro-preview" style="font-size:1.02rem; font-weight:720; margin-top:6px; line-height:1.45;">${esc(previewStep)}</div>
      </div>
      <div style="display:grid; grid-template-columns:1fr 2fr; gap:10px;">
        <button type="button" class="btn btn-ghost btn-lg" data-ob-back>${esc(t('back'))}</button>
        <button type="button" class="ignition-core" id="ob-ignition-finish" data-ob-finish>
          <span class="ignition-ring-wrap" aria-hidden="true">
            <svg class="ignition-ring-svg" viewBox="0 0 36 36">
              <circle class="ignition-ring-bg" cx="18" cy="18" r="16" fill="none" stroke-width="2.5" />
              <circle class="ignition-ring-fg" cx="18" cy="18" r="16" fill="none" stroke-width="2.5" stroke-linecap="round" />
            </svg>
            ${ICONS.bolt(16)}
          </span>
          <span id="ob-finish-label">${esc(t('obFinish'))}</span>
        </button>
      </div>
      <div class="ignition-hint" style="margin-top:-10px;">${esc(t('igniteCoreHold'))}</div>
      <button type="button" class="btn btn-ghost btn-full" data-ob-sample>${esc(t('sampleExplore'))}</button>
    `;
  }

  host.innerHTML = `
    <div class="onboarding-shell" style="background-color:var(--bg); background-image:var(--bg-mesh);">
      <div class="onboarding-inner">
        <div class="onboarding-top">
          <div style="display:flex; align-items:center; gap:9px;">
            ${ICONS.brand(28)}
            <span style="font-weight:820; font-size:1.08rem; letter-spacing:-0.02em;">${esc(t('brandName'))}</span>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <div class="segmented" role="group" aria-label="${esc(t('setLanguage'))}">
              <button type="button" class="seg-btn ${lang === 'en' ? 'active' : ''}" data-ob-lang="en">EN</button>
              <button type="button" class="seg-btn ${lang === 'tr' ? 'active' : ''}" data-ob-lang="tr">TR</button>
            </div>
            <button type="button" class="icon-btn" data-ob-theme aria-label="${esc(t('setTheme'))}">
              ${theme === 'light' ? ICONS.moon(17) : ICONS.sun(17)}
            </button>
          </div>
        </div>
        <div style="display:flex; align-items:center; justify-content:space-between; gap:12px;">
          <div class="step-dots">
            <span class="step-dot ${step === 0 ? 'active' : ''}"></span>
            <span class="step-dot ${step === 1 ? 'active' : ''}"></span>
            <span class="step-dot ${step === 2 ? 'active' : ''}"></span>
          </div>
          ${step < 2 ? `<button type="button" class="btn btn-ghost" style="min-height:36px; padding:0 12px; font-size:0.78rem;" data-ob-sample>${esc(t('sampleExplore'))}</button>` : ''}
        </div>
        ${bodyHtml}
      </div>
    </div>
  `;

  host.querySelectorAll('[data-ob-lang]').forEach(btn => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.obLang;
      runtime.state.preferences.lang = next;
      setLang(next);
      persist();
      renderOnboarding(host, callbacks);
    });
  });

  host.querySelector('[data-ob-theme]')?.addEventListener('click', () => {
    const next = runtime.state.preferences.theme === 'light' ? 'dark' : 'light';
    callbacks.setTheme(next);
    renderOnboarding(host, callbacks);
  });

  host.querySelectorAll('[data-ob-cycle]').forEach(btn => {
    btn.addEventListener('click', () => {
      const nameInput = host.querySelector('#ob-name-input');
      if (nameInput) draft.name = nameInput.value;
      draft.cycle = btn.dataset.obCycle;
      renderOnboarding(host, callbacks);
    });
  });

  host.querySelector('#ob-name-input')?.addEventListener('input', (e) => {
    draft.name = e.target.value;
  });

  host.querySelectorAll('[data-ob-time]').forEach(btn => {
    btn.addEventListener('click', () => {
      const grp = btn.dataset.obTime;
      const mins = Number(btn.dataset.mins);
      if (grp === 'wake') draft.wakeMins = mins;
      else draft.windDownMins = mins;
      renderOnboarding(host, callbacks);
    });
  });

  host.querySelector('#ob-goal-input')?.addEventListener('input', (e) => {
    draft.goal = e.target.value;
  });

  host.querySelectorAll('[data-ob-goal]').forEach(btn => {
    btn.addEventListener('click', () => {
      draft.goal = btn.dataset.obGoal;
      renderOnboarding(host, callbacks);
    });
  });

  host.querySelector('#ob-task-input')?.addEventListener('input', (e) => {
    draft.task = e.target.value;
    const prev = host.querySelector('#ob-micro-preview');
    if (prev) {
      const title = draft.task.trim() || (getLang() === 'tr' ? 'Sunum slaytlarını hazırla' : 'Prepare presentation slides');
      prev.textContent = sliceIntoMicroSteps(title, getLang())[0];
    }
  });

  host.querySelector('[data-ob-next]')?.addEventListener('click', () => {
    runtime.onboardingStep = Math.min(2, step + 1);
    renderOnboarding(host, callbacks);
  });

  host.querySelector('[data-ob-back]')?.addEventListener('click', () => {
    runtime.onboardingStep = Math.max(0, step - 1);
    renderOnboarding(host, callbacks);
  });

  host.querySelectorAll('[data-ob-sample]').forEach(btn => {
    btn.addEventListener('click', () => callbacks.loadSample());
  });

  const finishBtn = host.querySelector('#ob-ignition-finish');
  if (finishBtn) {
    const finishLabel = host.querySelector('#ob-finish-label');
    bindIgnitionCore(finishBtn, {
      onChargeState: (charging) => {
        if (finishLabel) finishLabel.textContent = charging ? t('igniteCoreCharging') : t('obFinish');
      },
      onFire: () => {
        const curLang = getLang();
        s.profile.name = draft.name.trim().slice(0, 40);
        s.profile.primaryCycle = draft.cycle || 'heavy';
        s.profile.wakeMins = draft.wakeMins;
        s.profile.windDownMins = draft.windDownMins;
        s.preferences.onboardingCompleted = true;

        let linkedPillarId = '';
        if (draft.goal.trim()) {
          const pil = {
            id: uid('pil'),
            title: draft.goal.trim().slice(0, 120),
            pillar: 'growth',
            targetWeeklyMins: 180,
            totalCompletedMins: 0,
            completedBlocks: 0
          };
          s.pillars.push(pil);
          linkedPillarId = pil.id;
        }

        if (draft.task.trim()) {
          const title = draft.task.trim().slice(0, 180);
          const start = Math.max(s.profile.wakeMins, Math.min(22 * 60, Math.ceil(nowMins() / 15) * 15 + 5));
          s.blocks.push({
            id: uid('blk'),
            title,
            startMins: start,
            durationMins: 25,
            pillar: 'work',
            pillarId: linkedPillarId,
            completed: false,
            completedAt: '',
            isAnchor: false,
            deferredDate: '',
            microSteps: sliceIntoMicroSteps(title, curLang).map(text => ({ id: uid('ms'), text, done: false }))
          });
        }

        persist();
        callbacks.onComplete();
      }
    });
  }
}
