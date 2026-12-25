/**
 * SocialAdapter — Morvia Circle (invites, 1v1 duels, league, live co-focus & nudges).
 * Ships with an alive offline-first starter circle and is architected to plug directly
 * into Supabase / Firebase realtime channels with zero UI rewrite.
 */

function sanitizeToken(raw, maxLen = 40) {
  return String(raw || '').replace(/[<>"'`\\]/g, '').trim().slice(0, maxLen);
}

function makeCode(seed = '') {
  const clean = seed.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4) || 'MV';
  const num = Math.floor(1000 + Math.random() * 8999);
  return `MV-${clean.slice(0, 2)}${String(num).slice(0, 2)}`;
}

export function createStarterSocialState(profileName = '') {
  const cleanHandle = (profileName || 'explorer')
    .toLowerCase()
    .replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's')
    .replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 14) || 'explorer';

  const friends = [
    {
      id: 'fr_elena',
      name: 'Elena',
      handle: 'elena',
      code: 'MV-EL42',
      accent: '#7C8CFF',
      base7dPts: 145,
      focusTopicEn: 'Product roadmap draft',
      focusTopicTr: 'Ürün yol haritası taslağı',
      focusDurMins: 50,
      status: 'focusing',
      nudgeCount: 0
    },
    {
      id: 'fr_kerem',
      name: 'Kerem',
      handle: 'kerem',
      code: 'MV-KR78',
      accent: '#4ED9AC',
      base7dPts: 120,
      focusTopicEn: 'Deep coding sprint',
      focusTopicTr: 'Odaklı kodlama bloğu',
      focusDurMins: 45,
      status: 'focusing',
      nudgeCount: 0
    },
    {
      id: 'fr_sora',
      name: 'Sora',
      handle: 'sora',
      code: 'MV-SR19',
      accent: '#F5B86E',
      base7dPts: 105,
      focusTopicEn: 'Design system study',
      focusTopicTr: 'Tasarım sistemi çalışması',
      focusDurMins: 30,
      status: 'ready',
      nudgeCount: 0
    },
    {
      id: 'fr_liam',
      name: 'Liam',
      handle: 'liam',
      code: 'MV-LM63',
      accent: '#C08CFF',
      base7dPts: 88,
      focusTopicEn: 'Evening run prep',
      focusTopicTr: 'Akşam koşusu hazırlığı',
      focusDurMins: 25,
      status: 'completed',
      nudgeCount: 0
    }
  ];

  const today = new Date();
  const iso = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().split('T')[0];

  return {
    handle: cleanHandle,
    code: makeCode(cleanHandle),
    friends,
    activeDuel: {
      opponentId: 'fr_elena',
      opponentName: 'Elena',
      opponentHandle: 'elena',
      startDate: iso,
      targetPts: 180,
      opponentPts: 108,
      userBonusPts: 0
    },
    squadTarget: 20,
    nudgesSent: 0,
    coFocusMins: 0,
    pendingInvite: null
  };
}

export function hydrateSocialState(raw, fallbackName = '') {
  const def = createStarterSocialState(fallbackName);
  if (!raw || typeof raw !== 'object') return def;
  const friends = Array.isArray(raw.friends) && raw.friends.length
    ? raw.friends.map(f => ({
        id: sanitizeToken(f.id || `fr_${Date.now()}`, 32),
        name: sanitizeToken(f.name || 'Friend', 32),
        handle: sanitizeToken(f.handle || 'friend', 20).toLowerCase(),
        code: sanitizeToken(f.code || 'MV-0000', 12),
        accent: /^#[0-9a-fA-F]{6}$/.test(f.accent || '') ? f.accent : '#7C8CFF',
        base7dPts: Math.max(0, Number(f.base7dPts) || 60),
        focusTopicEn: sanitizeToken(f.focusTopicEn || 'Focused block', 60),
        focusTopicTr: sanitizeToken(f.focusTopicTr || 'Odak bloğu', 60),
        focusDurMins: Math.max(5, Number(f.focusDurMins) || 25),
        status: ['focusing', 'ready', 'completed'].includes(f.status) ? f.status : 'ready',
        nudgeCount: Math.max(0, Number(f.nudgeCount) || 0)
      }))
    : def.friends;

  return {
    handle: sanitizeToken(raw.handle || def.handle, 20).toLowerCase() || def.handle,
    code: sanitizeToken(raw.code || def.code, 12) || def.code,
    friends,
    activeDuel: raw.activeDuel && typeof raw.activeDuel === 'object' ? {
      opponentId: sanitizeToken(raw.activeDuel.opponentId || friends[0].id, 32),
      opponentName: sanitizeToken(raw.activeDuel.opponentName || friends[0].name, 32),
      opponentHandle: sanitizeToken(raw.activeDuel.opponentHandle || friends[0].handle, 20),
      startDate: sanitizeToken(raw.activeDuel.startDate || def.activeDuel.startDate, 12),
      targetPts: Math.max(60, Number(raw.activeDuel.targetPts) || 180),
      opponentPts: Math.max(0, Number(raw.activeDuel.opponentPts) || 85),
      userBonusPts: Math.max(0, Number(raw.activeDuel.userBonusPts) || 0)
    } : def.activeDuel,
    squadTarget: Math.max(5, Number(raw.squadTarget) || 20),
    nudgesSent: Math.max(0, Number(raw.nudgesSent) || 0),
    coFocusMins: Math.max(0, Number(raw.coFocusMins) || 0),
    pendingInvite: raw.pendingInvite && typeof raw.pendingInvite === 'object' ? raw.pendingInvite : null
  };
}

/**
 * Effort-based 7-day rolling Momentum Score (fair & anti-spam):
 * - +15 pts per completed block (capped at 6 blocks/day)
 * - +10 pts per friction cycle broken
 * - +1 pt per 2 focus minutes (capped at 90 pts/day)
 */
export function computeUserMomentumScore(state) {
  const history = state?.history || {};
  const today = new Date();
  let total = 0;
  for (let i = 0; i < 7; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const iso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().split('T')[0];
    const rec = history[iso];
    if (!rec) continue;
    const blockPts = Math.min(6, Number(rec.completed) || 0) * 15;
    const cyclePts = Math.min(3, Number(rec.cyclesBroken) || 0) * 10;
    const focusPts = Math.min(45, Math.floor((Number(rec.focusMins) || 0) / 2));
    total += Math.min(90, blockPts + cyclePts + focusPts);
  }
  total += Number(state?.social?.userBonusPts || 0) + Number(state?.social?.activeDuel?.userBonusPts || 0);
  return Math.max(0, Math.round(total));
}

function getCleanBaseUrl(href) {
  try {
    const u = new URL(href || (typeof window !== 'undefined' ? window.location.href : 'https://hasancan8399-ai.github.io/test/'));
    u.search = '';
    u.hash = '';
    return u.toString();
  } catch {
    return 'https://hasancan8399-ai.github.io/test/';
  }
}

/**
 * Deterministic single-source-of-truth 7-day peer momentum score.
 * Guarantees 1v1 Duel and Weekly Momentum League ALWAYS show identical numbers.
 */
export function computePeerMomentumScore(friend) {
  return Math.max(0, Math.round(Number(friend?.base7dPts) || 0));
}

export function getDuelSnapshot(state) {
  const userPts = computeUserMomentumScore(state);
  const duel = state?.social?.activeDuel || {};
  const friends = state?.social?.friends || [];
  const opp = friends.find(f => f.id === duel.opponentId) || friends[0] || null;
  const opponentPts = opp ? computePeerMomentumScore(opp) : Math.max(0, Math.round(Number(duel.opponentPts) || 0));
  const targetPts = Math.max(60, Math.round(Number(duel.targetPts) || 180));
  const userPct = Math.min(100, Math.round((userPts / targetPts) * 100));
  const oppPct = Math.min(100, Math.round((opponentPts / targetPts) * 100));
  return {
    opponentId: opp ? opp.id : (duel.opponentId || ''),
    opponentName: opp ? opp.name : (duel.opponentName || 'Friend'),
    opponentHandle: opp ? opp.handle : (duel.opponentHandle || 'friend'),
    userPts,
    opponentPts,
    targetPts,
    userPct,
    oppPct,
    goalReached: userPts >= targetPts
  };
}

export const socialAdapter = {
  createInviteUrl(baseHref, state) {
    const base = getCleanBaseUrl(baseHref);
    const handle = state?.social?.handle || 'explorer';
    const name = state?.profile?.name || handle;
    const code = state?.social?.code || 'MV-0001';
    const qs = new URLSearchParams({ invite: handle, name, code });
    return `${base}?${qs.toString()}`;
  },

  createDuelUrl(baseHref, state) {
    const base = getCleanBaseUrl(baseHref);
    const handle = state?.social?.handle || 'explorer';
    const name = state?.profile?.name || handle;
    const pts = computeUserMomentumScore(state);
    const qs = new URLSearchParams({ duel: handle, name, pts: String(pts) });
    return `${base}?${qs.toString()}`;
  },

  parseIncomingDeepLink(searchStr = '') {
    if (!searchStr || !searchStr.includes('=')) return null;
    try {
      const params = new URLSearchParams(searchStr.startsWith('?') ? searchStr : `?${searchStr}`);
      const inviteHandle = sanitizeToken(params.get('invite'), 20).toLowerCase();
      const duelHandle = sanitizeToken(params.get('duel'), 20).toLowerCase();
      if (duelHandle) {
        const name = sanitizeToken(params.get('name') || duelHandle, 28);
        const pts = Math.max(0, Math.min(630, Number(params.get('pts')) || 80));
        return { kind: 'duel', handle: duelHandle, name, pts, code: sanitizeToken(params.get('code') || makeCode(duelHandle), 12) };
      }
      if (inviteHandle) {
        const name = sanitizeToken(params.get('name') || inviteHandle, 28);
        const code = sanitizeToken(params.get('code') || makeCode(inviteHandle), 12);
        return { kind: 'invite', handle: inviteHandle, name, pts: 75, code };
      }
      return null;
    } catch {
      return null;
    }
  },

  acceptInviteOrDuel(state, payload) {
    if (!state?.social || !payload?.handle) return null;
    const h = sanitizeToken(payload.handle, 20).toLowerCase();
    let friend = state.social.friends.find(f => f.handle.toLowerCase() === h);
    if (!friend) {
      const palette = ['#7C8CFF', '#4ED9AC', '#F5B86E', '#C08CFF', '#F27C8D'];
      friend = {
        id: `fr_${h}_${Date.now().toString(36).slice(-4)}`,
        name: sanitizeToken(payload.name || h, 28),
        handle: h,
        code: sanitizeToken(payload.code || makeCode(h), 12),
        accent: palette[state.social.friends.length % palette.length],
        base7dPts: Math.max(40, Number(payload.pts) || 85),
        focusTopicEn: 'Daily momentum sprint',
        focusTopicTr: 'Günlük ivme bloğu',
        focusDurMins: 30,
        status: 'ready',
        nudgeCount: 0
      };
      state.social.friends.unshift(friend);
    }
    if (payload.kind === 'duel') {
      const today = new Date();
      const iso = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().split('T')[0];
      state.social.activeDuel = {
        opponentId: friend.id,
        opponentName: friend.name,
        opponentHandle: friend.handle,
        startDate: iso,
        targetPts: Math.max(120, (Number(payload.pts) || 90) + 60),
        opponentPts: Math.max(0, Number(payload.pts) || 85),
        userBonusPts: 0
      };
    }
    state.social.pendingInvite = null;
    return friend;
  },

  addFriendByInput(state, rawInput) {
    const clean = sanitizeToken(rawInput, 36).replace(/^@/, '');
    if (!clean) return null;
    const isCode = /^MV-[A-Z0-9]{2,6}$/i.test(clean);
    const handle = isCode ? clean.toLowerCase().replace(/[^a-z0-9]/g, '') : clean.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);
    if (!handle) return null;
    const existing = state.social.friends.find(f => f.handle === handle || f.code.toLowerCase() === clean.toLowerCase());
    if (existing) return existing;

    const palette = ['#7C8CFF', '#4ED9AC', '#F5B86E', '#C08CFF', '#F27C8D'];
    const friend = {
      id: `fr_${handle}_${Date.now().toString(36).slice(-3)}`,
      name: isCode ? `Member ${clean.slice(-2).toUpperCase()}` : (clean.charAt(0).toUpperCase() + clean.slice(1)),
      handle,
      code: isCode ? clean.toUpperCase() : makeCode(handle),
      accent: palette[state.social.friends.length % palette.length],
      base7dPts: 64 + ((handle.charCodeAt(0) * 7) % 60),
      focusTopicEn: 'Deep work sprint',
      focusTopicTr: 'Derin odak bloğu',
      focusDurMins: 25,
      status: 'focusing',
      nudgeCount: 0
    };
    state.social.friends.unshift(friend);
    return friend;
  },

  sendNudge(state, friendId) {
    const f = state?.social?.friends?.find(x => x.id === friendId);
    if (!f) return null;
    f.nudgeCount = (f.nudgeCount || 0) + 1;
    state.social.nudgesSent = (state.social.nudgesSent || 0) + 1;
    return f;
  },

  startDuel(state, friendId) {
    const f = state?.social?.friends?.find(x => x.id === friendId);
    if (!f) return null;
    const today = new Date();
    const iso = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().split('T')[0];
    const oppPts = computePeerMomentumScore(f);
    state.social.activeDuel = {
      opponentId: f.id,
      opponentName: f.name,
      opponentHandle: f.handle,
      startDate: iso,
      targetPts: Math.max(150, oppPts + 35),
      opponentPts: oppPts,
      userBonusPts: 0
    };
    return state.social.activeDuel;
  },

  getLiveCoFocusPeers(state, lang = 'en') {
    const minsNow = new Date().getHours() * 60 + new Date().getMinutes();
    return (state?.social?.friends || []).map((f, idx) => {
      const cycle = ((minsNow + idx * 11) % f.focusDurMins) / f.focusDurMins;
      const progress = f.status === 'completed' ? 1 : f.status === 'focusing' ? Math.max(0.18, Math.min(0.94, cycle)) : 0.08;
      return {
        ...f,
        topic: lang === 'tr' ? f.focusTopicTr : f.focusTopicEn,
        progress
      };
    });
  },

  getLeaderboard(state, lang = 'en') {
    const userPts = computeUserMomentumScore(state);
    const userRow = {
      id: '__you__',
      name: state?.profile?.name?.trim() || (lang === 'tr' ? 'Sen' : 'You'),
      handle: state?.social?.handle || 'you',
      accent: '#7C8CFF',
      pts: userPts,
      isYou: true
    };
    const rows = (state?.social?.friends || []).map((f) => ({
      id: f.id,
      name: f.name,
      handle: f.handle,
      accent: f.accent,
      pts: computePeerMomentumScore(f),
      isYou: false
    }));
    return [userRow, ...rows].sort((a, b) => b.pts - a.pts);
  },

  getSquadChallenge(state) {
    const hist = state?.history || {};
    const today = new Date();
    let userBlocks = 0;
    for (let i = 0; i < 7; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const iso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().split('T')[0];
      userBlocks += Number(hist[iso]?.completed) || 0;
    }
    const peerBlocks = Math.max(6, (state?.social?.friends?.length || 4) * 3);
    const target = Math.max(18, (state?.social?.squadTarget || 20) + 6);
    const total = Math.min(target, userBlocks + peerBlocks);
    return { userBlocks, peerBlocks, total, target, pct: Math.round((total / target) * 100) };
  },

  computeUserMomentumScore,
  computePeerMomentumScore,
  getDuelSnapshot
};
