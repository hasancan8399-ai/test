import { runtime, uid, nowMins, todayISO, getTodayBlocks } from './state.js';
import { getLang, formatClock } from '../i18n/index.js';

function cleanTopicSnippet(raw) {
  const cleaned = String(raw || '')
    .replace(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/g, ' ')
    .replace(/\b\d{1,2}\s*(am|pm)\b/gi, ' ')
    .replace(/#[a-zA-ZçğıöşüÇĞİÖŞÜ0-9_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.length > 42 ? `${cleaned.slice(0, 39).trim()}…` : cleaned;
}

/**
 * Bilingual Natural Language Block Parser (works 100% offline).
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
    if (/^(vit|health|saglik|sağlık|spor|walk|gym|canlilik|canlılık|enerji)/.test(tok)) pillar = 'vitality';
    else if (/^(grow|learn|study|read|ders|gelisim|gelişim|kitap|craft)/.test(tok)) pillar = 'growth';
    else if (/^(life|home|admin|yasam|yaşam|duzen|düzen|errand|ev)/.test(tok)) pillar = 'life';
    else pillar = 'work';
    text = text.replace(tag[0], ' ');
  } else {
    if (/(walk|run|gym|workout|stretch|yoga|water|lunch|meal|sleep|meditat|yürüyüş|spor|egzersiz|koşu|yemek|dinlen|uyku|su|esneme)/i.test(text)) pillar = 'vitality';
    else if (/(read|study|learn|course|practice|book|exam|kitap|oku|ders|sınav|öğren|ingilizce|pratik)/i.test(text)) pillar = 'growth';
    else if (/(email|inbox|bank|bill|tax|clean|tidy|grocer|shop|call|dentist|fatura|vergi|temiz|toparla|alışveriş|ev|randevu|e-posta|dişçi|ara\b)/i.test(text)) pillar = 'life';
  }

  const title = text.replace(/\s+/g, ' ').replace(/^[·,\-–:]+|[·,\-–:]+$/g, '').trim() || raw.trim();
  return { title, startMins, durationMins, pillar };
}

/**
 * Context-aware 2-minute micro-step slicer (14+ categories + dynamic topic interpolation).
 * Never emits a stale generic placeholder for real user tasks!
 */
export function sliceIntoMicroSteps(title, lang = getLang()) {
  const raw = String(title || '').trim();
  const q = raw.toLowerCase();
  const isTr = lang === 'tr';
  const topic = cleanTopicSnippet(raw) || (isTr ? 'bu iş' : 'this task');

  // 1. Presentations / Slides / Pitch / Deck
  if (/(slide|present|pitch|deck|keynote|powerpoint|sunum|slayt|sunuş)/.test(q)) {
    return isTr
      ? [
          `“${topic}” dosyasını aç; tasarıma hiç dokunmadan sadece kapak ve ilk 2 slaydın başlığını yaz`,
          'Her slayda tek bir ana fikir cümlesi düş (görsel seçimi sonraki adımda)',
          'İlk akışı 10 dakikalık sessiz zamanlayıcıyla tamamla'
        ]
      : [
          `Open a blank deck for “${topic}” and type only the cover title plus 2 slide headlines`,
          'Drop one rough bullet per slide — zero formatting or colors yet',
          'Run one calm 10-minute pass to shape the story flow'
        ];
  }

  // 2. Email / Reply / Message / Call
  if (/(email|mail|reply|respond|message|dm|text|call|phone|dentist|doctor|reach out|e-posta|mesaj|yanıtla|cevapla|ara\b|telefon|dişçi|doktor|randevu)/.test(q)) {
    return isTr
      ? [
          `“${topic}” için ilgili ekranı ya da numarayı aç ve taslağı başlat`,
          'Sadece tek cümleyle asıl amacını yaz (uzatmadan, kusursuzlaştırmadan)',
          'Derin bir nefes al ve gönder/ara düğmesine bas'
        ]
      : [
          `Open the thread or dialer for “${topic}” so it is right in front of you`,
          'Draft a blunt 2-line message with just the core ask',
          'Read it once, take one breath, and hit send or dial'
        ];
  }

  // 3. Writing / Docs / Reports / Proposals / Blog
  if (/(write|draft|report|essay|proposal|article|doc|brief|spec|blog|yaz|taslak|rapor|makale|teklif|metin|döküman)/.test(q)) {
    return isTr
      ? [
          `“${topic}” belgesini aç ve dikkati dağıtan diğer sekmeleri kapat`,
          'Kalite aramadan sadece 2 kaba giriş cümlesi yaz',
          '10 dakikalık odaklı bir yazım bloğu başlat'
        ]
      : [
          `Open the blank doc for “${topic}” and close unrelated tabs`,
          'Write two ugly, honest sentences without touching backspace',
          'Run a calm 10-minute drafting sprint'
        ];
  }

  // 4. Coding / Engineering / Bug / Deploy
  if (/(code|build|fix|bug|app|feature|deploy|refactor|test|api|script|repo|kod|uygulama|hata|geliştir|test|yayınla|sunucu)/.test(q)) {
    return isTr
      ? [
          `“${topic}” için tam ilgili dosyayı editörde aç ve gereksiz sekmeleri kapat`,
          'Tek bir küçük fonksiyon, hata senaryosu ya da test adımı yaz',
          'İlk 5 satırı kaydedip çıktıyı hemen çalıştır'
        ]
      : [
          `Open the exact file for “${topic}” in your editor`,
          'Isolate one tiny function, reproducing case, or TODO line',
          'Write the first 5 lines and run it right away'
        ];
  }

  // 5. Design / Figma / Video / Edit / Creative
  if (/(design|figma|mockup|wireframe|sketch|video|edit|record|photo|thumbnail|tasarla|tasarım|çizim|kurgu|video|kayıt|kapak|görsel)/.test(q)) {
    return isTr
      ? [
          `“${topic}” için çalışma alanını aç ve tek bir kaba çerçeve oluştur`,
          'Mükemmel detay aramadan sadece genel düzeni yerleştir',
          '10 dakika sonra ilk kaba çıktıyı kaydet'
        ]
      : [
          `Open the canvas or timeline for “${topic}” and place one rough frame`,
          'Block out only the big shapes — save polish for pass two',
          'Export or save the rough draft after 10 minutes'
        ];
  }

  // 6. Reading / Study / Exam / Course / Language
  if (/(read|study|learn|book|course|exam|lecture|chapter|lesson|quiz|kitap|oku|ders|sınav|çalış|öğren|kurs|bölüm|ingilizce)/.test(q)) {
    return isTr
      ? [
          `“${topic}” kaynağını aç ve telefonu elinin erişemeyeceği bir yere koy`,
          'Yalnızca 1 sayfa ya da 2 dakikalık bir bölümü yavaşça incele',
          'Kendi cümlelerinle tek satırlık bir özet not düş'
        ]
      : [
          `Open “${topic}” and place your phone out of arm’s reach`,
          'Cover just one single page or 2-minute clip without rushing',
          'Jot one plain-English takeaway sentence'
        ];
  }

  // 7. Finance / Bills / Taxes / Budget / Admin
  if (/(pay|bill|tax|invoice|bank|budget|expense|form|admin|fatura|ödeme|vergi|banka|bütçe|masraf|başvuru|evrak)/.test(q)) {
    return isTr
      ? [
          `“${topic}” için gereken ekranı, belgeyi ya da banka uygulamasını aç`,
          'İlk zorunlu alanı ya da tutarı kontrol edip tek satırı gir',
          'İşlem bitince onay ekranını kaydedip konuyu kapat'
        ]
      : [
          `Open the exact portal, invoice, or form for “${topic}”`,
          'Fill in just the very first required field or check the total',
          'Finish and screenshot the confirmation so your mind can let go'
        ];
  }

  // 8. Movement / Walk / Gym / Run / Stretch / Yoga
  if (/(walk|run|gym|workout|exercise|stretch|yoga|bike|swim|yürüyüş|spor|egzersiz|koşu|antrenman|esneme|bisiklet|yüzme)/.test(q)) {
    return isTr
      ? [
          `“${topic}” için ayakkabını/kıyafetini giy ve suyunu yanına al`,
          'Kendine sadece 5 dakikalık kolay bir başlangıç sözü ver',
          'Ritmin açılırsa temponu yavaşça yükselt'
        ]
      : [
          `Put on your shoes/gear for “${topic}” and grab water`,
          'Commit only to an easy 5-minute warm-up',
          'Let natural momentum decide if you go longer'
        ];
  }

  // 9. Home / Clean / Organize / Tidy / Laundry / Pack
  if (/(clean|organize|tidy|desk|room|laundry|dishes|pack|declutter|temiz|düzen|masa|oda|toparla|çamaşır|bulaşık|bavul|dolap)/.test(q)) {
    return isTr
      ? [
          `“${topic}” alanında gözünün önündeki ilk 3 nesneyi yerine kaldır`,
          'Yalnızca tek bir köşeye ya da yüzeye odaklan',
          '5 dakika dolduğunda istersen durma izni ver'
        ]
      : [
          `Clear just the first 3 visible items for “${topic}”`,
          'Pick one single corner or surface — ignore the rest',
          'Give yourself full permission to stop after 5 minutes'
        ];
  }

  // 10. Meetings / Prep / Agenda / Interview
  if (/(meeting|sync|agenda|interview|review|1:1|standup|toplantı|görüşme|mülakat|gündem|değerlendirme)/.test(q)) {
    return isTr
      ? [
          `“${topic}” için 3 maddelik kısa bir not aç`,
          'Paylaşmak istediğin en kritik tek soruyu en üste yaz',
          'Görüşme bağlantısını ve sesini 1 dakika erken kontrol et'
        ]
      : [
          `Open a tiny note for “${topic}” with 3 bullet slots`,
          'Write the single most important outcome or question first',
          'Check your link and audio 1 minute early'
        ];
  }

  // 11. Shopping / Groceries / Cooking / Errands
  if (/(buy|shop|grocer|cook|meal|order|errand|market|alışveriş|yemek|mutfak|sipariş|hazırla)/.test(q)) {
    return isTr
      ? [
          `“${topic}” için eksik ilk 3 malzemeyi/kalemi tek listeye yaz`,
          'En hızlı yolu seçip ilk adımı başlat',
          'İşi bitirince listeden üzerini çizip rahatla'
        ]
      : [
          `List just the first 3 items needed for “${topic}”`,
          'Pick the simplest path (grab, order, or start prep)',
          'Cross it off once started so it stops looping in your head'
        ];
  }

  // 12. Career / Resume / Portfolio / Job
  if (/(resume|cv|portfolio|job|linkedin|apply|özgeçmiş|portfolyo|iş başvurusu|kariyer)/.test(q)) {
    return isTr
      ? [
          `“${topic}” dosyasını aç ve sadece tek bir başlık ya da proje satırına odaklan`,
          'Son elde ettiğin tek bir somut sonucu 1 cümleyle güncelle',
          'Taslağı kaydet ve 10 dk sonra küçük bir nefes ver'
        ]
      : [
          `Open “${topic}” and zoom in on just one single section`,
          'Polish one concrete outcome bullet in plain language',
          'Save the file and celebrate one visible upgrade'
        ];
  }

  // 13. Music / Practice / Art / Craft
  if (/(practice|guitar|piano|draw|paint|sketch|music|pratik|gitar|piyano|resim|müzik)/.test(q)) {
    return isTr
      ? [
          `“${topic}” için ekipmanını elinin altına getir ve hazırla`,
          'Yalnızca 2 dakikalık kolay bir ısınma tekrarı yap',
          'Keyifli gelirse sevdiğin küçük bir bölüme geç'
        ]
      : [
          `Set out your instrument or tool for “${topic}” right where you can touch it`,
          'Do an effortless 2-minute warm-up with zero pressure',
          'Follow curiosity into one fun section'
        ];
  }

  // 14. Dynamic topic-aware fallback (never generic boilerplate!)
  return isTr
    ? [
        `“${topic}” için gereken ilk aracı aç ve bildirimleri sessize al`,
        `“${topic}” üzerinde mükemmellik aramadan sadece 2 dakikalık ilk hamleyi yap`,
        'İlk küçük eşiği geçince 10 dakikalık sakin devam bloğu başlat'
      ]
    : [
        `Open the first tool you need for “${topic}” and silence pings`,
        `Take one imperfect 2-minute starter move on “${topic}”`,
        'Once resistance drops, continue for one calm 10-minute pass'
      ];
}

/**
 * 10-Second Voice / Text Brain Dump Parser (100% offline, EN & TR).
 * Turns a messy stream of thoughts into an energy-matched, realistic, micro-stepped day plan.
 */
export function parseBrainDump(rawText, lang = getLang()) {
  const isTr = lang === 'tr';
  const input = String(rawText || '').replace(/[’‘]/g, "'").trim();
  if (!input) return { energy: 'steady', blocks: [], summaryText: '' };

  const lower = input.toLowerCase();
  let energy = 'steady';
  if (/(exhausted|tired|drained|burnt|burnout|overwhelmed|low energy|sleepy|rough day|yorgun|bitkin|tükendim|enerjim düşük|bunaldım|ağır|halim yok)/.test(lower)) {
    energy = 'low';
  } else if (/(energized|pumped|fresh|great energy|super focused|ready to crush|enerjim yüksek|enerjik|harika|dinç|odaklıyım)/.test(lower)) {
    energy = 'high';
  }

  const rawClauses = input
    .split(/(?:[,;\n•]+|\band then\b|\bthen\b|\balso\b|\bplus\b|\bve sonra\b|\bsonra\b|\bayrıca\b|\bve\b)/i)
    .map(c => c.trim())
    .filter(c => c.length >= 3);

  const energyOnlyPattern = /^(i'?m|i am|feeling|today i'?m|bugün|çok|kendimi)?\s*(so |very |really |çok |biraz )?(exhausted|tired|drained|overwhelmed|low energy|energized|energetic|great|good|yorgunum|yorgun|bitkinim|bitkin|tükendim|bunaldım|enerjim düşük|enerjim yüksek|enerjik|harika hissediyorum|dinçim)(\s+today|\s+bugün)?$/i;

  const wake = runtime.state.profile.wakeMins;
  const wind = runtime.state.profile.windDownMins;
  const effectiveWind = wind > wake ? wind : 22 * 60 + 30;

  const fixed = [];
  const flex = [];

  for (let clause of rawClauses) {
    // Strip leading filler words
    clause = clause
      .replace(/^(must|need to|have to|want to|gonna|should|remember to|i need to|i want to|i have to|bugün|şimdi|mutlaka|lazım|istiyorum|yapmalıyım)\s+/i, '')
      .replace(/^[·,\-–:]+|[·,\-–:]+$/g, '')
      .trim();
    if (!clause || energyOnlyPattern.test(clause)) continue;

    // Detect relative time hints
    let explicitTime = null;
    const tm = clause.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
    if (tm) {
      explicitTime = Number(tm[1]) * 60 + Number(tm[2]);
      clause = clause.replace(tm[0], ' ');
    } else {
      const pm = clause.match(/\b(?:at|saat)?\s*(\d{1,2})\s*(am|pm)\b/i);
      if (pm) {
        let hh = Number(pm[1]) % 12;
        if (pm[2].toLowerCase() === 'pm') hh += 12;
        explicitTime = hh * 60;
        clause = clause.replace(pm[0], ' ');
      } else if (/(before|öncesi)\s+([01]?\d|2[0-3])[:.]?([0-5]\d)?/i.test(clause)) {
        const bm = clause.match(/(?:before|öncesi)\s+([01]?\d|2[0-3])[:.]?([0-5]\d)?/i);
        if (bm) {
          const target = Number(bm[1]) * 60 + Number(bm[2] || 0);
          explicitTime = Math.max(wake, target - 45);
        }
      } else if (/(tonight|this evening|bu akşam|akşam)\b/i.test(clause)) {
        explicitTime = 19 * 60 + 30;
      } else if (/(afternoon|öğleden sonra)\b/i.test(clause)) {
        explicitTime = 14 * 60;
      } else if (/(lunch|noon|öğle|öğlen)\b/i.test(clause)) {
        explicitTime = 12 * 60 + 30;
      } else if (/(morning|sabah)\b/i.test(clause)) {
        explicitTime = Math.max(wake, 9 * 60);
      }
    }

    // Parse duration or match to energy
    let dur = energy === 'low' ? 25 : energy === 'high' ? 45 : 30;
    const dm = clause.match(/\b(\d+(?:[.,]\d+)?)\s*(h|hr|hrs|hour|hours|sa|saat)\b/i);
    if (dm) {
      dur = Math.round(parseFloat(dm[1].replace(',', '.')) * 60);
      clause = clause.replace(dm[0], ' ');
    } else {
      const mm = clause.match(/\b(\d{1,3})\s*(m|min|mins|minute|minutes|dk|dakika)\b/i);
      if (mm) {
        dur = Number(mm[1]);
        clause = clause.replace(mm[0], ' ');
      }
    }
    dur = Math.max(15, Math.min(90, dur));

    const parsed = parseNaturalInput(clause);
    const cleanedTitle = (parsed?.title || clause)
      .replace(/\b(at|saat|var|istiyorum|bitirmeliyim|want a|must finish|tonight|bu akşam|akşam|sabah|öğle)\b/gi, '')
      .replace(/\s+/g, ' ')
      .replace(/^[·,\-–:]+|[·,\-–:]+$/g, '')
      .trim();

    if (cleanedTitle.length < 2) continue;
    const prettyTitle = cleanedTitle.charAt(0).toUpperCase() + cleanedTitle.slice(1);
    const isAnchor = /(meeting|appointment|class|call|toplantı|randevu|ders|görüşme)/i.test(clause);

    const item = {
      id: uid('blk'),
      title: prettyTitle.slice(0, 140),
      startMins: explicitTime,
      durationMins: dur,
      pillar: parsed?.pillar || 'work',
      pillarId: '',
      completed: false,
      completedAt: '',
      isAnchor,
      deferredDate: '',
      microSteps: sliceIntoMicroSteps(prettyTitle, lang).map(text => ({ id: uid('ms'), text, done: false }))
    };

    if (explicitTime !== null) fixed.push(item);
    else flex.push(item);
  }

  // Place fixed blocks first, then slot flexible blocks cleanly without overlap
  const existingOpen = getTodayBlocks().filter(b => !b.completed);
  const occupied = existingOpen.map(b => [b.startMins, b.startMins + (b.durationMins || 30)]);
  const placed = [];

  const findSlot = (dur, preferredStart) => {
    let cand = preferredStart;
    while (cand + dur <= effectiveWind) {
      const clash = occupied.find(([a, b]) => cand < b + 10 && cand + dur + 10 > a);
      if (!clash) return cand;
      cand = Math.ceil((clash[1] + 10) / 5) * 5;
    }
    return Math.max(wake, Math.min(22 * 60 + 30, preferredStart));
  };

  for (const item of fixed.sort((a, b) => a.startMins - b.startMins)) {
    const start = Math.max(0, Math.min(23 * 60 + 30, item.startMins));
    const hasConflict = occupied.some(([a, b]) => start < b && start + item.durationMins > a);
    const finalStart = hasConflict ? findSlot(item.durationMins, start) : start;
    item.startMins = finalStart;
    occupied.push([finalStart, finalStart + item.durationMins]);
    placed.push(item);
  }

  let cursor = Math.max(wake, Math.min(effectiveWind - 45, Math.ceil(nowMins() / 15) * 15 + 10));

  for (const item of flex) {
    const slot = findSlot(item.durationMins, cursor);
    item.startMins = slot;
    occupied.push([slot, slot + item.durationMins]);
    placed.push(item);
    cursor = slot + item.durationMins + (energy === 'low' ? 15 : 10);
  }

  // If low energy & 2+ blocks, add a calm reset break automatically when room permits
  if (energy === 'low' && placed.length >= 2) {
    const firstEnd = placed[0].startMins + placed[0].durationMins;
    if (firstEnd + 25 <= effectiveWind) {
      const breakConflict = placed.some(b => firstEnd + 5 < b.startMins + b.durationMins && firstEnd + 20 > b.startMins);
      if (!breakConflict) {
        placed.push({
          id: uid('blk'),
          title: isTr ? 'Nefes molası, su ve kısa dinlenme' : 'Gentle reset break & water',
          startMins: firstEnd + 5,
          durationMins: 15,
          pillar: 'vitality',
          pillarId: '',
          completed: false,
          completedAt: '',
          isAnchor: false,
          deferredDate: '',
          microSteps: []
        });
      }
    }
  }

  placed.sort((a, b) => a.startMins - b.startMins);
  return { energy, blocks: placed };
}

/**
 * Time-aware realistic day designer.
 * Skips occupied time slots of existing incomplete blocks and avoids duplicates.
 */
export function designRealisticDay(lang = getLang()) {
  const s = runtime.state;
  const isTr = lang === 'tr';
  const start = Math.max(s.profile.wakeMins, Math.ceil(nowMins() / 15) * 15 + 5);
  const end = Math.max(start + 90, s.profile.windDownMins > s.profile.wakeMins ? s.profile.windDownMins : 22 * 60 + 30);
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
      title: isTr ? 'Öncelikli iş için derin odak' : 'Deep work on top priority',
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
    { title: isTr ? 'Odaklı okuma ve kısa notlar' : 'Focused reading or skill craft', durationMins: 30, pillar: 'growth', pillarId: s.pillars.find(x => x.pillar === 'growth')?.id || '' },
    { title: isTr ? 'Günü kapatıp yarının ilk adımını seç' : 'Evening close & tomorrow’s keystone', durationMins: 15, pillar: 'life', pillarId: '' }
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
    cursor = slot + tpl.durationMins + 15;
  }
  return blocks;
}

/**
 * Guilt-free remaining day recalibrator.
 */
export function recalibrateRemainingDay(refMins = nowMins()) {
  const s = runtime.state;
  const open = getTodayBlocks().filter(b => !b.completed);
  if (!open.length) return { reflowed: 0, deferred: 0 };

  let cursor = Math.max(s.profile.wakeMins, Math.ceil(refMins / 15) * 15 + 5);
  const end = s.profile.windDownMins > s.profile.wakeMins ? s.profile.windDownMins : 22 * 60 + 30;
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

  if (cfg.provider !== 'local' && cfg.apiKey) {
    try {
      const system = isTr
        ? `Sen Morvia Rehbersin. Sıcak, net, yargısız ve eylem odaklı Türkçe yanıt ver. Şu anki saat: ${formatClock(nowMins())}.`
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
        text: isTr ? 'Bulut bağlantısı şu an yanıt vermedi — yerel Morvia motorunu kullandım.' : 'Cloud AI did not respond — using Morvia’s offline engine.',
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

  const lower = q.toLowerCase();
  if (/(plan|schedule|day|planla|gün|program|tasarla)/.test(lower)) {
    const blocks = designRealisticDay(lang);
    if (!blocks.length) {
      return {
        text: isTr
          ? 'Bugünkü programın zaten dolu ve dengeli görünüyor. Dilersen “Yeniden Dengele” ile kalan blokları akışa göre sıralayabilirsin.'
          : 'Your remaining day already looks full and structured. Use Recalibrate anytime to reflow open blocks.',
        suggestedBlocks: null,
        cloudFallback: false
      };
    }
    return {
      text: isTr
        ? `Şu anki saatinden (${formatClock(nowMins())}) günü kapatma saatine kadar nefes payı bırakarak ${blocks.length} blokluk sakin bir plan çıkardım:`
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
        ? `“${target}” için başlama direncini indirelim. Şimdilik sadece ilk adıma odaklan:\n1. ${steps[0]}\n2. ${steps[1]}\n3. ${steps[2]}`
        : `Let’s lower the starting friction on “${target}”. Just take step one for 2 minutes:\n1. ${steps[0]}\n2. ${steps[1]}\n3. ${steps[2]}`,
      suggestedBlocks: null,
      cloudFallback: false
    };
  }

  if (/(reset|momentum|behind|tired|low|sıfırla|ivme|ritim|geride|yorgun|düşük)/.test(lower)) {
    return {
      text: isTr
        ? 'Bugün ağır geçtiyse hiç sorun değil — tek bir gün emeğini silmez. Kalan saatlere sığan tek bir kolay kazanım seçelim, fazlasını yarına bırakalım.'
        : 'A heavy stretch never erases your momentum. Pick one gentle win that fits right now and let tomorrow hold the rest.',
      suggestedBlocks: designRealisticDay(lang).slice(0, 3),
      cloudFallback: false
    };
  }

  const next = getTodayBlocks().find(b => !b.completed);
  return {
    text: next
      ? (isTr
          ? `Şu an en yüksek etkili adım: “${next.title}” (${formatClock(next.startMins)}, ${next.durationMins} dk). Sadece 2 dakikalık bir girişle ritmini açabilirsin.`
          : `Highest-leverage next move: “${next.title}” (${formatClock(next.startMins)}, ${next.durationMins}m). Start with just 2 minutes to unlock momentum.`)
      : (isTr
          ? 'Bugün alanın tertemiz. İstersen “Kalan günümü planla” yazarak sakin bir akış kurabilirim.'
          : 'Your day is wide open. Ask me to “Plan the rest of my day” to build a calm rhythm.'),
    suggestedBlocks: null,
    cloudFallback: false
  };
}
