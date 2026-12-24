import { runtime, uid, nowMins, todayISO, getTodayBlocks } from './state.js';
import { getLang, formatClock } from '../i18n/index.js';

/**
 * Bilingual Natural Language Block Parser (works 100% offline).
 * Examples:
 *  - "15:30 Write proposal 45m #work"
 *  - "9:00 Morning walk 30dk #vitality"
 *  - "Akşam 20:00 1 saat kitap okuma #gelişim"
 */
export function parseNaturalInput(raw) {
  let text = String(raw || '').trim();
  if (!text) return null;

  let startMins = Math.min(22 * 60 + 30, Math.ceil(nowMins() / 15) * 15 + 10);
  let durationMins = 30;
  let pillar = 'work';

  // Extract time HH:MM
  const tm = text.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
  if (tm) {
    startMins = Number(tm[1]) * 60 + Number(tm[2]);
    text = text.replace(tm[0], ' ');
  } else {
    const pm = text.match(/\b(\d{1,2})\s*(am|pm)\b/i);
    if (pm) {
      let hh = Number(pm[1]) % 12;
      if (pm[2].toLowerCase() === 'pm') hh += 12;
      startMins = hh * 60;
      text = text.replace(pm[0], ' ');
    }
  }

  // Extract duration
  const dm = text.match(/\b(\d+(?:[.,]\d+)?)\s*(h|hr|hrs|hour|hours|sa|saat)\b/i);
  if (dm) {
    durationMins = Math.round(parseFloat(dm[1].replace(',', '.')) * 60);
    text = text.replace(dm[0], ' ');
  } else {
    const mm = text.match(/\b(\d{1,3})\s*(m|min|mins|minute|minutes|dk|dakika)\b/i);
    if (mm) {
      durationMins = Number(mm[1]);
      text = text.replace(mm[0], ' ');
    }
  }
  durationMins = Math.max(10, Math.min(180, durationMins));

  // Extract pillar hashtag
  const tag = text.match(/#([a-zA-ZçğıöşüÇĞİÖŞÜ0-9_-]+)/);
  if (tag) {
    const tok = tag[1].toLowerCase();
    if (/^(vit|health|saglik|sağlık|spor|walk|gym|canlilik|canlılık)/.test(tok)) pillar = 'vitality';
    else if (/^(grow|learn|study|read|ders|gelisim|gelişim|kitap|craft)/.test(tok)) pillar = 'growth';
    else if (/^(life|home|admin|yasam|yaşam|duzen|düzen|errand)/.test(tok)) pillar = 'life';
    else pillar = 'work';
    text = text.replace(tag[0], ' ');
  } else {
    if (/\b(walk|run|gym|workout|stretch|water|lunch|meal|sleep|meditat|yürüyüş|spor|egzersiz|koşu|yemek|dinlen|uyku|su)\b/i.test(text)) pillar = 'vitality';
    else if (/\b(read|study|learn|course|practice|book|kitap|okuma|ders|öğren|ingilizce|pratik)\b/i.test(text)) pillar = 'growth';
    else if (/\b(email|inbox|bank|bill|clean|grocer|shop|call|fatura|temiz|alışveriş|ev|randevu|e-posta)\b/i.test(text)) pillar = 'life';
  }

  const title = text.replace(/\s+/g, ' ').replace(/^[·,\-–]+|[·,\-–]+$/g, '').trim() || raw.trim();
  return { title, startMins, durationMins, pillar };
}

/**
 * Context-aware 2-minute micro-step slicer (EN & TR).
 */
export function sliceIntoMicroSteps(title, lang = getLang()) {
  const q = String(title || '').toLowerCase();
  const isTr = lang === 'tr';

  if (/(write|draft|report|essay|email|proposal|post|yaz|taslak|rapor|e-posta|teklif|metin)/.test(q)) {
    return isTr
      ? ['Belgeyi aç ve ekranı sadeleştir', 'Sadece 2 kaba cümle yaz (düzeltmeden)', '10 dakikalık sessiz odak başlat']
      : ['Open the blank document and clear extra tabs', 'Write two rough sentences without editing', 'Run a calm 10-minute focus pass'];
  }
  if (/(code|build|fix|bug|app|feature|deploy|kod|uygulama|hata|geliştir|tasarla)/.test(q)) {
    return isTr
      ? ['İlgili dosyayı ve editörü aç', 'Tek bir küçük adımı veya fonksiyonu tanımla', 'İlk 5 satırı yazıp testi çalıştır']
      : ['Open the exact file in your editor', 'Define one tiny function or test case', 'Write the first 5 lines and run it'];
  }
  if (/(walk|run|gym|workout|exercise|stretch|yürüyüş|spor|egzersiz|koşu|antrenman)/.test(q)) {
    return isTr
      ? ['Ayakkabını veya spor kıyafetini giy', 'Kapıdan dışarı çık (sadece 5 dk söz ver)', 'Temponu yavaşça artır']
      : ['Put on your shoes and grab water', 'Step outside for just 5 easy minutes', 'Let momentum carry the rest'];
  }
  if (/(read|study|learn|book|course|kitap|oku|ders|çalış|öğren)/.test(q)) {
    return isTr
      ? ['Kitabı veya notu aç, telefonu uzaklaştır', 'Yalnızca 1 sayfa veya 1 bölüm başlığı oku', 'Tek cümlelik bir özet not düş']
      : ['Open the book and place your phone away', 'Read just one single page slowly', 'Jot down one takeaway sentence'];
  }
  if (/(clean|organize|tidy|admin|bill|fatura|temiz|düzen|toparla)/.test(q)) {
    return isTr
      ? ['Göz önündeki 3 nesneyi yerine kaldır', 'Yalnızca tek bir köşeyi veya listeyi bitir', '5 dk dolduğunda durma izni ver']
      : ['Clear just the first 3 items in sight', 'Pick one single corner or inbox item', 'Give yourself permission to stop after 5 min'];
  }
  return isTr
    ? ['İlgili araçları hazırla ve bildirimleri sustur', 'Yalnızca en küçük fiziksel başlangıcı yap (2 dk)', 'Sadece bir sonraki adımı tamamla']
    : ['Set up the workspace and silence notifications', 'Take the smallest physical starter step (2 min)', 'Finish just the first clear checkpoint'];
}

/**
 * Time-aware realistic day designer.
 * Schedules from max(wake, now rounded up) to windDown with breathing buffers.
 */
export function designRealisticDay(lang = getLang()) {
  const s = runtime.state;
  const isTr = lang === 'tr';
  const start = Math.max(s.profile.wakeMins, Math.ceil(nowMins() / 15) * 15 + 5);
  const end = Math.max(start + 90, s.profile.windDownMins);
  const remaining = end - start;

  const templates = [];
  if (s.pillars.length > 0) {
    const p = s.pillars[0];
    templates.push({
      title: isTr ? `${p.title} — odak bloğu` : `${p.title} — deep block`,
      durationMins: 45,
      pillar: p.pillar,
      pillarId: p.id
    });
  } else {
    templates.push({
      title: isTr ? 'En önemli işe odaklan' : 'Deep work on top priority',
      durationMins: 45,
      pillar: 'work',
      pillarId: ''
    });
  }

  templates.push(
    { title: isTr ? 'Kısa mola, su ve esneme' : 'Reset break, water & light stretch', durationMins: 15, pillar: 'vitality', pillarId: '' },
    { title: isTr ? 'İkinci üretim ve ilerleme bloğu' : 'Second focused progress block', durationMins: 45, pillar: 'work', pillarId: s.pillars[0]?.id || '' },
    { title: isTr ? 'Mesajlar ve küçük düzen işleri' : 'Clear inbox & light admin', durationMins: 25, pillar: 'life', pillarId: '' },
    { title: isTr ? 'Tempolu yürüyüş veya hareket' : 'Brisk walk or movement', durationMins: 30, pillar: 'vitality', pillarId: s.pillars.find(x => x.pillar === 'vitality')?.id || '' },
    { title: isTr ? 'Odaklı okuma / gelişim' : 'Focused reading or skill craft', durationMins: 30, pillar: 'growth', pillarId: s.pillars.find(x => x.pillar === 'growth')?.id || '' },
    { title: isTr ? 'Günü kapat & yarının 3 adımını seç' : 'Evening close & tomorrow’s top 3', durationMins: 15, pillar: 'life', pillarId: '' }
  );

  const existingOpen = getTodayBlocks().filter(b => !b.completed);
  const existingTitles = new Set(existingOpen.map(b => b.title.toLowerCase().trim()));
  const occupied = existingOpen.map(b => [b.startMins, b.startMins + (b.durationMins || 30)]);

  const findFreeSlot = (fromMins, dur) => {
    let cand = fromMins;
    while (cand + dur <= end) {
      const clash = occupied.find(([a, b]) => cand < b + 10 && cand + dur + 10 > a);
      if (!clash) return cand;
      cand = Math.ceil((clash[1] + 10) / 5) * 5;
    }
    return -1;
  };

  const blocks = [];
  let cursor = start;
  for (const tpl of templates) {
    if (existingTitles.has(tpl.title.toLowerCase().trim())) continue;
    const slot = findFreeSlot(cursor, tpl.durationMins);
    if (slot === -1) break;
    if (remaining < 180 && blocks.length >= 4) break;
    blocks.push({
      id: uid('blk'),
      title: tpl.title,
      startMins: slot,
      durationMins: tpl.durationMins,
      pillar: tpl.pillar,
      pillarId: tpl.pillarId,
      completed: false,
      completedAt: '',
      isAnchor: false,
      deferredDate: '',
      microSteps: blocks.length === 0 ? sliceIntoMicroSteps(tpl.title, lang).map(text => ({ id: uid('ms'), text, done: false })) : []
    });
    occupied.push([slot, slot + tpl.durationMins]);
    cursor = slot + tpl.durationMins + 15; // realistic breathing buffer
  }
  return blocks;
}

/**
 * Guilt-free remaining day recalibrator: reflows open blocks from now; defers overflow to tomorrow.
 */
export function recalibrateRemainingDay() {
  const s = runtime.state;
  const open = getTodayBlocks().filter(b => !b.completed);
  if (!open.length) return { reflowed: 0, deferred: 0 };

  let cursor = Math.max(s.profile.wakeMins, Math.ceil(nowMins() / 15) * 15 + 5);
  const end = s.profile.windDownMins;
  const tmr = new Date();
  tmr.setDate(tmr.getDate() + 1);
  const tmrISO = todayISO(tmr);

  let reflowed = 0;
  let deferred = 0;
  for (const b of open) {
    if (cursor + b.durationMins <= end) {
      b.startMins = cursor;
      cursor += b.durationMins + 10;
      reflowed++;
    } else if (!b.isAnchor) {
      b.deferredDate = tmrISO;
      deferred++;
    } else {
      b.startMins = Math.max(s.profile.wakeMins, end - b.durationMins);
      reflowed++;
    }
  }
  return { reflowed, deferred };
}

/**
 * Offline-first conversational Guide with optional provider-agnostic Cloud AI adapter.
 */
export async function askMorviaGuide(prompt) {
  const lang = getLang();
  const isTr = lang === 'tr';
  const cfg = runtime.state.aiConfig;
  const q = String(prompt || '').trim();

  // Optional Cloud LLM call (never required; headers only, zero URL key leakage)
  if (cfg.provider !== 'local' && cfg.apiKey) {
    try {
      const system = isTr
        ? `Sen Morvia Rehbersin. Sakin, net, empatik ve eylem odaklı Türkçe yanıt ver. Şu anki saat: ${formatClock(nowMins())}.`
        : `You are Morvia Guide. Respond calmly, clearly, and actionably in English. Current time: ${formatClock(nowMins())}.`;

      if (cfg.provider === 'gemini') {
        const model = cfg.model || 'gemini-2.5-flash';
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.apiKey },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: `${system}\n\n${q}` }] }] })
        });
        if (res.ok) {
          const json = await res.json();
          const txt = json?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (txt) return { text: txt.trim(), suggestedBlocks: null, cloudFallback: false };
        }
      } else if (cfg.provider === 'openai' && cfg.endpoint) {
        const res = await fetch(cfg.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
          body: JSON.stringify({
            model: cfg.model || 'gpt-4o-mini',
            messages: [{ role: 'system', content: system }, { role: 'user', content: q }]
          })
        });
        if (res.ok) {
          const json = await res.json();
          const txt = json?.choices?.[0]?.message?.content;
          if (txt) return { text: txt.trim(), suggestedBlocks: null, cloudFallback: false };
        }
      }
      return {
        text: isTr ? 'Bulut bağlantısı şu an yanıt vermedi; yerel planlama motorunu kullandım.' : 'Cloud AI did not respond — using Morvia’s offline engine.',
        suggestedBlocks: designRealisticDay(lang),
        cloudFallback: true
      };
    } catch {
      return {
        text: isTr ? 'Çevrimdışı moda geçildi; kalan günün için gerçekçi bir plan hazırladım.' : 'Switched to offline engine; here is a realistic plan for your remaining day.',
        suggestedBlocks: designRealisticDay(lang),
        cloudFallback: true
      };
    }
  }

  // Built-in Offline Local Intelligence Engine
  const lower = q.toLowerCase();
  if (/(plan|schedule|day|planla|gün|program|tasarla)/.test(lower)) {
    const blocks = designRealisticDay(lang);
    if (!blocks.length) {
      return {
        text: isTr
          ? 'Bugünkü programın zaten dolu ve dengeli görünüyor. Dilersen “Günümü dengele” ile kalan blokları yeniden sıralayabilirsin.'
          : 'Your remaining day already looks full and structured. Use Recalibrate anytime to reflow open blocks.',
        suggestedBlocks: null,
        cloudFallback: false
      };
    }
    return {
      text: isTr
        ? `Şu anki saatinden (${formatClock(nowMins())}) dinlenme saatine kadar nefes payı bırakarak ${blocks.length} blokluk sakin bir plan çıkardım:`
        : `From right now (${formatClock(nowMins())}) to wind-down, here’s a calm ${blocks.length}-block plan with breathing room:`,
      suggestedBlocks: blocks,
      cloudFallback: false
    };
  }

  if (/(shrink|break|big|hard|stuck|procrast|küçült|böl|zor|ertele|takıl)/.test(lower)) {
    const open = getTodayBlocks().find(b => !b.completed);
    const target = open ? open.title : q;
    const steps = sliceIntoMicroSteps(target, lang);
    return {
      text: isTr
        ? `“${target}” için başlama sürtünmesini indirelim. Şimdilik yalnızca bu 3 küçük adımdan ilkini yap:\n1. ${steps[0]}\n2. ${steps[1]}\n3. ${steps[2]}`
        : `Let’s lower the starting friction on “${target}”. Just take step one for 2 minutes:\n1. ${steps[0]}\n2. ${steps[1]}\n3. ${steps[2]}`,
      suggestedBlocks: null,
      cloudFallback: false
    };
  }

  if (/(reset|momentum|behind|tired|low|sıfırla|ivme|geride|yorgun|düşük)/.test(lower)) {
    return {
      text: isTr
        ? 'Bugün zor geçtiyse sorun değil — tek bir gün ilerlemeni silmez. Kalan saatlere sığan tek bir kolay kazanım seç, fazlalıkları yarına bırakalım.'
        : 'A heavy stretch never erases your momentum. Pick one gentle win that fits right now and let tomorrow hold the rest.',
      suggestedBlocks: designRealisticDay(lang).slice(0, 3),
      cloudFallback: false
    };
  }

  const next = getTodayBlocks().find(b => !b.completed);
  return {
    text: next
      ? (isTr
          ? `Şu an en yüksek etkili adım: “${next.title}” (${formatClock(next.startMins)}, ${next.durationMins}dk). Sadece 2 dakikalık başlangıç yapıp ivmeni açabilirsin.`
          : `Highest-leverage next move: “${next.title}” (${formatClock(next.startMins)}, ${next.durationMins}m). Start with just 2 minutes to unlock momentum.`)
      : (isTr
          ? 'Bugün ekranın tertemiz. İstersen “Kalan günümü planla” diyerek yeni bir akış kurabilirim.'
          : 'Your day is wide open. Ask me to “Plan the rest of my day” to build a calm rhythm.'),
    suggestedBlocks: null,
    cloudFallback: false
  };
}
