import {
  runtime,
  createEmptyState,
  hydrateState,
  getCapacityMetrics,
  getGreetingKey,
  getDriftingBlock,
  getSlumpAnalysis,
  getFutureTrajectory,
  getCircadianPhase,
  getCircadianAlignment,
  alignBlocksToPeakEnergy,
  buildConstellationNodes,
  checkDayRollover,
  applyFreshStartReset,
  todayISO,
  uid
} from '../src/core/state.js';
import { storageAdapter, STORAGE_KEY_V2, LEGACY_KEY_V1 } from '../src/core/adapters/storage-adapter.js';
import { socialAdapter } from '../src/core/adapters/social-adapter.js';
import { sliceIntoMicroSteps, parseBrainDump } from '../src/core/intelligence.js';
import { audio } from '../src/core/audio.js';
import { setLang, formatClock, formatDuration, t } from '../src/i18n/index.js';
import { generateFutureCardPNG } from '../src/components/horizon-canvas.js';

const results = [];
function assert(name, cond, detail = '') {
  results.push({ name, pass: !!cond, detail: String(detail) });
}

function resetTestState(wakeMins = 450, windDownMins = 1350) {
  runtime.state = createEmptyState('en');
  runtime.state.profile.wakeMins = wakeMins;
  runtime.state.profile.windDownMins = windDownMins;
  runtime.clockOverrideMins = null;
  runtime.snoozedDrift = {};
}

// 1. Dynamic Remaining Capacity Math (FIX #1)
resetTestState(450, 1350); // 07:30 -> 22:30 = 900m (15h)
let cap = getCapacityMetrics(450);
assert('Capacity: 0m scheduled at 07:30 => 900m (15h) free', cap.plannedMins === 0 && cap.freeMins === 900 && cap.status === 'healthy', JSON.stringify(cap));

runtime.state.blocks.push({ id: uid('b'), title: 'Task A', startMins: 540, durationMins: 25, pillar: 'work', completed: false, deferredDate: '' });
cap = getCapacityMetrics(450);
assert('Capacity: 25m scheduled => 875m (14h 35m) free', cap.plannedMins === 25 && cap.freeMins === 875, JSON.stringify(cap));

runtime.state.blocks.push({ id: uid('b'), title: 'Task B', startMins: 600, durationMins: 40, pillar: 'work', completed: false, deferredDate: '' });
cap = getCapacityMetrics(450);
assert('Capacity: 65m scheduled => 835m (13h 55m) free', cap.plannedMins === 65 && cap.freeMins === 835, JSON.stringify(cap));

runtime.state.blocks.push({ id: uid('b'), title: 'Task C', startMins: 720, durationMins: 205, pillar: 'work', completed: false, deferredDate: '' });
cap = getCapacityMetrics(450);
assert('Capacity: 270m (4h 30m) scheduled => 630m (10h 30m) free', cap.plannedMins === 270 && cap.freeMins === 630, JSON.stringify(cap));

cap = getCapacityMetrics(14 * 60 + 30); // 14:30 -> 22:30 = 480m window, 270m planned => 210m free
assert('Capacity at 14:30 => 480m window, 210m free', cap.windowMins === 480 && cap.freeMins === 210, JSON.stringify(cap));

cap = getCapacityMetrics(22 * 60 + 45); // 22:45 past wind-down => 0m window, overbooked
assert('Capacity at 22:45 past wind-down => over status & 0m free', cap.windowMins === 0 && cap.freeMins === 0 && cap.status === 'over', JSON.stringify(cap));

// 2. Time-of-Day Greeting & Anti-Drift Simulation (01:15, 09:00, 14:30, 22:45, 23:15)
assert('Greeting at 01:15 => greetNight', getGreetingKey(75) === 'greetNight', getGreetingKey(75));
assert('Greeting at 09:00 => greetMorning', getGreetingKey(540) === 'greetMorning', getGreetingKey(540));
assert('Greeting at 14:30 => greetAfternoon', getGreetingKey(870) === 'greetAfternoon', getGreetingKey(870));
assert('Greeting at 22:45 => greetEvening', getGreetingKey(1365) === 'greetEvening', getGreetingKey(1365));
assert('Greeting at 23:15 => greetNight', getGreetingKey(1395) === 'greetNight', getGreetingKey(1395));

resetTestState(450, 1350);
runtime.state.blocks.push({ id: 'drift_1', title: 'Write spec', startMins: 9 * 60, durationMins: 30, pillar: 'work', completed: false, deferredDate: '' });
assert('Anti-Drift: does NOT trigger at +5m (09:05)', getDriftingBlock(9 * 60 + 5) === null);
const driftHit = getDriftingBlock(9 * 60 + 15);
assert('Anti-Drift: DOES trigger at +15m (09:15)', driftHit && driftHit.block.id === 'drift_1' && driftHit.overdueMins === 15, JSON.stringify(driftHit));

// 3. Half-Hour Settings Sync (22:30 = 1350 mins) & Persistence Round-Trip
resetTestState(450, 1350);
assert('Settings 22:30 formats cleanly as 22:30', formatClock(runtime.state.profile.windDownMins) === '22:30');
storageAdapter.write(runtime.state);
const readBack = hydrateState(storageAdapter.read());
assert('Settings 22:30 persists through storage round-trip', readBack.profile.windDownMins === 1350 && formatClock(readBack.profile.windDownMins) === '22:30');

// 4. Schema v1 -> v2 Migration
storageAdapter.clear();
localStorage.setItem(LEGACY_KEY_V1, JSON.stringify({
  version: 1,
  profile: { name: 'LegacyUser', wakeMins: 480, windDownMins: 1350 },
  preferences: { lang: 'tr', theme: 'light', onboardingCompleted: true },
  blocks: [{ id: 'old_1', title: 'Migrated block', startMins: 600, durationMins: 30, pillar: 'work', completed: false }],
  pillars: [],
  history: {},
  metrics: { totalFocusMins: 120, totalCompleted: 5, cyclesBroken: 1 }
}));
const migrated = storageAdapter.read();
assert('v1 -> v2 migration upgrades version to 2', migrated && migrated.version === 2);
assert('v1 -> v2 migration preserves name, blocks & metrics', migrated.profile.name === 'LegacyUser' && migrated.blocks[0].title === 'Migrated block' && migrated.metrics.totalFocusMins === 120);
assert('v1 -> v2 migration wrote morvia_state_v2', !!localStorage.getItem(STORAGE_KEY_V2));

// 5. Dynamic Context-Aware Micro-Slicer (FIX #4)
const slideEn = sliceIntoMicroSteps('Prepare presentation slides', 'en')[0];
const slideTr = sliceIntoMicroSteps('Sunum slaytlarını hazırla', 'tr')[0];
const callEn = sliceIntoMicroSteps('Call the dentist', 'en')[0];
assert('Micro-Slicer EN presentation mentions deck/slide & topic', /deck|slide/i.test(slideEn) && slideEn.includes('Prepare presentation slides'), slideEn);
assert('Micro-Slicer TR presentation mentions sunum/slayt & topic', /slayt|sunum/i.test(slideTr) && slideTr.includes('Sunum slaytlarını hazırla'), slideTr);
assert('Micro-Slicer call dentist differs from presentation', callEn !== slideEn && /dialer|thread|call/i.test(callEn), callEn);

// 6. Deep-Link Invite & Duel URL Parsing
const parsedInvite = socialAdapter.parseIncomingDeepLink('?invite=kerem&name=Kerem&code=MV-KR78');
const parsedDuel = socialAdapter.parseIncomingDeepLink('?duel=elena&name=Elena&pts=95');
assert('Deep-link parses ?invite cleanly', parsedInvite && parsedInvite.kind === 'invite' && parsedInvite.handle === 'kerem' && parsedInvite.code === 'MV-KR78');
assert('Deep-link parses ?duel cleanly', parsedDuel && parsedDuel.kind === 'duel' && parsedDuel.handle === 'elena' && parsedDuel.pts === 95);
resetTestState();
const accepted = socialAdapter.acceptInviteOrDuel(runtime.state, parsedDuel);
assert('Accepting duel updates activeDuel opponent', accepted && runtime.state.social.activeDuel.opponentHandle === 'elena' && runtime.state.social.activeDuel.opponentPts === 95);

// 7. Comeback Grace & Slump Shield
resetTestState();
const oldDate = new Date(); oldDate.setDate(oldDate.getDate() - 4);
runtime.state.lastActiveDate = todayISO(oldDate);
runtime.state.blocks.push({ id: 'stale_1', title: 'Stale task', startMins: 600, durationMins: 30, pillar: 'work', completed: false, isAnchor: false, deferredDate: '' });
checkDayRollover(todayISO());
assert('Comeback Grace activates after 4 inactive days', runtime.state.comebackGrace.active === true && runtime.state.comebackGrace.daysAway === 4);
const archived = applyFreshStartReset();
assert('Fresh Start Reset archives stale blocks & clears banner', archived === 1 && runtime.state.comebackGrace.active === false);

// Slump Shield detection
resetTestState();
const ref = new Date();
for (let i = 1; i <= 35; i++) {
  const d = new Date(ref); d.setDate(ref.getDate() - i);
  if (d.getDay() !== 3) runtime.state.history[todayISO(d)] = { completed: 3, planned: 3, focusMins: 60 };
}
const slump = getSlumpAnalysis(ref);
assert('Slump Shield identifies Wednesday (3) drop-off', slump.hasData && slump.slumpWeekdayIndex === 3, JSON.stringify(slump));

// 8. Voice / Text Brain Dump Parser (EN & TR)
resetTestState(450, 1350);
const dumpEn = parseBrainDump("I'm exhausted today, meeting at 3pm, must finish the pitch deck, want a walk tonight", 'en');
assert('Brain Dump EN detects low energy', dumpEn.energy === 'low', dumpEn.energy);
assert('Brain Dump EN parses fixed 15:00 meeting', dumpEn.blocks.some(b => b.startMins === 15 * 60 && /meeting/i.test(b.title)), JSON.stringify(dumpEn.blocks.map(b => [b.title, b.startMins])));
assert('Brain Dump EN excludes pure energy status as fake task', !dumpEn.blocks.some(b => /exhausted/i.test(b.title)));
assert('Brain Dump EN includes pitch deck with micro-steps', dumpEn.blocks.some(b => /pitch deck/i.test(b.title) && b.microSteps.length >= 2));

const dumpTr = parseBrainDump('Bugün çok yorgunum, saat 15:00 toplantı var, sunumu bitirmeliyim, akşam yürüyüş istiyorum', 'tr');
assert('Brain Dump TR detects low energy & 15:00 toplantı', dumpTr.energy === 'low' && dumpTr.blocks.some(b => b.startMins === 15 * 60), JSON.stringify(dumpTr.blocks.map(b => [b.title, b.startMins])));

// Curly apostrophe & conflict avoidance checks
const dumpCurly = parseBrainDump('I’m exhausted today, meeting at 3pm, must finish the pitch deck, want a walk tonight', 'en');
assert('Brain Dump handles curly apostrophe (I’m exhausted)', !dumpCurly.blocks.some(b => /exhausted/i.test(b.title)), JSON.stringify(dumpCurly.blocks.map(b => b.title)));

resetTestState(450, 1350);
runtime.state.blocks.push({ id: 'occ_1', title: 'Existing 15:00', startMins: 15 * 60, durationMins: 45, pillar: 'work', completed: false, deferredDate: '' });
const dumpConflict = parseBrainDump('meeting at 3pm', 'en');
assert('Brain Dump avoids overlapping existing 15:00 block', dumpConflict.blocks.length === 1 && dumpConflict.blocks[0].startMins >= 15 * 60 + 45, JSON.stringify(dumpConflict.blocks.map(b => b.startMins)));

// 9. Evening Shutdown & Tomorrow Keystone Rollover
resetTestState(450, 1350);
const tmr = new Date(); tmr.setDate(tmr.getDate() + 1);
const tmrISO = todayISO(tmr);
runtime.state.tomorrowKeystone = { title: 'Ship v2 launch notes', pillar: 'work', durationMins: 25, forDate: tmrISO, microSteps: [{ id: 'ms1', text: 'Open doc', done: false }] };
runtime.state.lastActiveDate = todayISO();
checkDayRollover(tmrISO);
assert('Tomorrow Keystone promotes into today Spotlight block on rollover', runtime.state.blocks.some(b => b.title === 'Ship v2 launch notes') && runtime.state.tomorrowKeystone === null);

// 10. Future Fork Trajectory & Shareable PNG Export
const traj = getFutureTrajectory(90);
assert('Future Fork computes positive morvia vs drift delta', traj.morviaHours > traj.driftHours && traj.daysPulledCloserTotal > 0, JSON.stringify(traj));
const pngUrl = generateFutureCardPNG();
assert('Future Card PNG exports valid base64 PNG (>5KB)', typeof pngUrl === 'string' && pngUrl.startsWith('data:image/png;base64,') && pngUrl.length > 5000, `len=${pngUrl.length}`);

// 11. Dynamic <title> & Metadata Localization (FIX #6)
setLang('tr');
assert('setLang(tr) updates document.title & html lang', document.documentElement.lang === 'tr' && document.title.includes('Gürültüyü sustur'), document.title);
assert('formatDuration TR uses native dk/sa without double unit', formatDuration(150) === '2sa 30dk' && t('pillarTargetWeekly', { mins: formatDuration(180) }) === 'Haftalık hedef: 3sa');
setLang('en');
assert('setLang(en) updates document.title & html lang', document.documentElement.lang === 'en' && document.title.includes('Silence the noise'), document.title);

// 12. 2027 Moonshot — Zimmer Audio Safety (cinematic / tactile / silent)
let audioThrew = false;
try {
  for (const mode of ['cinematic', 'tactile', 'silent']) {
    runtime.state.preferences.soundMode = mode;
    runtime.state.preferences.soundEnabled = mode !== 'silent';
    audio.tap();
    audio.toggle(true);
    audio.detent(0.5);
    audio.microStep(0);
    audio.microStep(2);
    audio.playStarNote(1, 'vitality');
    audio.tabSwitch(2);
    audio.startIgnitionCharge();
    audio.updateIgnitionCharge(0.6);
    audio.releaseIgnitionCharge(false);
    audio.milestone('complete');
    audio.milestone('seal');
  }
} catch {
  audioThrew = true;
}
assert('Audio engine executes all methods safely across 3 modes', !audioThrew);

// 13. Constellation of Proof node generator (empty ghost + populated real stars)
resetTestState();
const ghostStars = buildConstellationNodes('en');
assert('Constellation empty state emits 3 ghost potential stars', ghostStars.length === 3 && ghostStars.every(s => s.isGhost && s.x >= 0 && s.x <= 1 && s.y >= 0 && s.y <= 1));
runtime.state.blocks.push({ id: uid('b'), title: 'Ship core', startMins: 600, durationMins: 30, pillar: 'work', completed: true, completedAt: new Date().toISOString() });
runtime.state.blocks.push({ id: uid('b'), title: 'Morning walk', startMins: 480, durationMins: 25, pillar: 'vitality', completed: true, completedAt: new Date().toISOString() });
const realStars = buildConstellationNodes('en');
assert('Constellation populated emits real bounded star nodes with positive freqHz', realStars.length >= 2 && realStars.every(s => !s.isGhost && s.freqHz > 100 && s.x >= 0.05 && s.x <= 0.95 && s.y >= 0.15 && s.y <= 0.85));

// 14. Circadian Energy Wave & Alignment Optimizer
resetTestState(450, 1350); // wake 07:30, wind 22:30
assert('Circadian at 09:00 is peak', getCircadianPhase(9 * 60).id === 'peak');
assert('Circadian at 13:30 is dip', getCircadianPhase(13 * 60 + 30).id === 'dip');
assert('Circadian at 16:30 is secondWind', getCircadianPhase(16 * 60 + 30).id === 'secondWind');
assert('Circadian at 01:30 is calm', getCircadianPhase(90).id === 'calm');
runtime.state.blocks.push({ id: 'dp_1', title: 'Heavy strategy', startMins: 13 * 60 + 30, durationMins: 45, pillar: 'work', completed: false, isAnchor: false, deferredDate: '' });
const preAlign = getCircadianAlignment(8 * 60);
assert('Circadian detects misaligned deep block in dip window', preAlign.alignmentPct === 0 && preAlign.canOptimize === true, JSON.stringify(preAlign));
const movedCount = alignBlocksToPeakEnergy(8 * 60);
const postAlign = getCircadianAlignment(8 * 60);
assert('alignBlocksToPeakEnergy moves deep block into peak window', movedCount === 1 && postAlign.alignmentPct === 100, JSON.stringify({ movedCount, postAlign }));

// 15. Continuous Future Fork monotonicity (+15d < +45d < +90d)
const f15 = getFutureTrajectory(15);
const f45 = getFutureTrajectory(45);
const f90 = getFutureTrajectory(90);
assert('Future Fork hours increase monotonically (15d < 45d < 90d)', f15.morviaHours < f45.morviaHours && f45.morviaHours < f90.morviaHours, JSON.stringify([f15.morviaHours, f45.morviaHours, f90.morviaHours]));

// Clean localStorage after tests
storageAdapter.clear();

// Render results
const passed = results.filter(r => r.pass).length;
const failed = results.length - passed;
const statusEl = document.getElementById('test-status');
statusEl.textContent = failed === 0 ? `ALL_PASS (${passed}/${results.length})` : `FAIL (${failed} failed)`;
statusEl.className = failed === 0 ? 'pass' : 'fail';
document.getElementById('test-summary').textContent = `${passed} passed · ${failed} failed · ${results.length} total assertions`;
document.getElementById('test-results').innerHTML = results.map(r =>
  `<li class="${r.pass ? 'pass' : 'fail'}">${r.pass ? '✓' : '✗'} ${r.name}${r.detail && !r.pass ? ` — ${r.detail}` : ''}</li>`
).join('');
