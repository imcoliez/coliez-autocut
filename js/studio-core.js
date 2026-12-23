// Coliez Studio - Ses ve Kanal sekmelerinin saf mantigi (Premiere/DOM bagimsiz, node ile test edilir).
(function (root) {
  'use strict';

  // Python araclari ilerlemeyi "PROGRESS {json}" satirlariyla bildirir.
  // Parcali gelen akis icin: tamamlanmis satirlari isler, yarim kalani geri dondurur.
  function parseProgress(buffer, chunk) {
    const text = buffer + chunk;
    const lines = text.split(/\r?\n/);
    const rest = lines.pop();
    const events = [];
    for (const ln of lines) {
      const i = ln.indexOf('PROGRESS ');
      if (i < 0) continue;
      try { events.push(JSON.parse(ln.slice(i + 9))); } catch (e) { /* bozuk satir: atla */ }
    }
    return { events, rest };
  }

  // Bir ilerleme olayini kullaniciya gosterilecek tek satir metne ve yuzdeye cevirir.
  function describe(ev) {
    switch (ev.asama) {
      case 'model_yukleniyor': return { text: 'Yazı modeli yükleniyor' };
      case 'olaylar': return { text: `Videodaki olaylar çıkarılıyor (${ev.sira}/${ev.toplam})` };
      case 'anlar': return { text: `Yapay zekâ en iyi anları arıyor (${ev.sira}/${ev.toplam})`, pct: ev.toplam ? (100 * (ev.sira - 1)) / ev.toplam : null };
      case 'altyazi_denetim': return { text: `Altyazı yapay zekâyla denetleniyor (${ev.sira}/${ev.toplam})`, pct: ev.toplam ? (100 * (ev.sira - 1)) / ev.toplam : null };
      case 'anlar_neden': return { text: 'Shorts anlarının neden seçildiği yazılıyor' };
      case 'kapak_yazisi': return { text: 'Kapak yazıları yazılıyor (yerel model)' };
      case 'kapak_resmi': return { text: `Kapaklar yapay zekâyla çiziliyor (${ev.sira}/${ev.toplam})`, pct: ev.toplam ? (100 * ev.sira) / ev.toplam : null };
      case 'anlar_puan': return { text: 'Anlar karşılaştırılıp puanlanıyor' };
      case 'tamam': return { text: 'Tamamlandı', pct: 100, done: true };
      case 'hata': return { text: ev.mesaj || 'Hata', error: true };
      default: return null;
    }
  }

  // Aciklama sablonuna bu bilgisayarin bilgilerini koyar: satirlar zaten varsa gunceller, yoksa ETIKETLER bolumunden once ekler.
  const PC_ROWS = [['gpu', 'EKRAN KARTI', /^\s*EKRAN\s*KARTI?\s*:.*$/im], ['board', 'ANA KART', /^\s*ANA\s*KART\s*:.*$/im],
    ['cpu', 'İŞLEMCİ', /^\s*[İI]ŞLEMC[İI]\s*:.*$/im], ['ram', 'RAM', /^\s*RAM\s*:.*$/im]];
  const TPL_LINE = '-------------------------------------';
  function withPcInfo(tpl, info) {
    let out = String(tpl || '').replace(/\r/g, '');
    const rows = PC_ROWS.filter(([k]) => info && info[k]);
    if (!rows.length) return out;
    const missing = rows.filter(([k, label, rx]) => {
      if (!rx.test(out)) return true;
      out = out.replace(rx, () => `${label}: ${info[k]}`);
      return false;
    });
    if (missing.length < rows.length || !missing.length) return out;
    const block = ['SİSTEM BİLGİLERİM', TPL_LINE, ...rows.map(([k, label]) => `${label}: ${info[k]}`), TPL_LINE];
    const lines = out.split('\n');
    const at = lines.findIndex((l) => /ET[İI]KET/i.test(l) && !/[{}]/.test(l));
    if (at < 0) return [out.replace(/\s+$/, ''), TPL_LINE, ...block.slice(0, -1)].join('\n');
    return [...lines.slice(0, at), ...block, ...lines.slice(at)].join('\n');
  }

  // Kanal girdisi: @ad, ad, /channel/ veya video linki kabul edilir.
  // Link yalnizca https ve YouTube alan adlariyla kabul edilir; ayristirilan parcalardan yeniden kurulur
  // (kullanici adi/parola, port, #parca atilir: "youtube.com.kotu.site" ya da "kotu.site/?youtube.com" gecmez).
  const YT_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'];
  function normalizeChannel(s) {
    const t = String(s || '').trim();
    if (!t) return '';
    if (/^[a-z][a-z0-9+.-]*:/i.test(t)) {
      let u;
      try { u = new URL(t); } catch (e) { return ''; }
      if (u.protocol !== 'https:' || u.username || u.password || u.port) return '';
      const host = u.hostname.toLowerCase();
      if (YT_HOSTS.indexOf(host) < 0) return '';
      return `https://${host}${u.pathname}${u.search}`;
    }
    if (/^@?[\w.\-\u00C0-\u024F\u0370-\u1FFF\u3040-\uFFDC]{3,}$/.test(t)) // @çağrı gibi kulpler de gecerli
      return t.startsWith('@') ? t : '@' + t;
    return '';
  }

  // Aciklamada gecen isim: kanal adi 'Ben Coliez!' -> 'Coliez'. @kulp ya da link isim sayilmaz (bos = isimsiz).
  // scripts/text_tools.py creator_name ile ayni: emoji, tirnak, ayraclar atilir; en fazla NAME_MAX harf (kelime sinirinda).
  const NAME_MAX = 24;
  const NAME_DROP = /[\u{1F000}-\u{1FAFF}\u2600-\u27BF\u2B00-\u2BFF\uFE0F\u200D\u20E3"“”„«»‘’`´()[\]{}<>]/gu;
  const NAME_EDGE = /^[\s!.,'-]+|[\s!.,'-]+$/g;
  function creatorName(raw) {
    let s = String(raw || '').replace(NAME_DROP, ' ').replace(/\s+/g, ' ').trim();
    if (!s || s.startsWith('@') || /https?:|www\./i.test(s)) return '';
    s = s.split(/\s*[|•·/!?]\s*/).find((p) => p.replace(NAME_EDGE, '')) || '';
    s = s.replace(NAME_EDGE, '').replace(/^(?:ben\s+)+(?=\p{L})/iu, '').replace(NAME_EDGE, '');
    if (s.toLowerCase() === 'ben') return ''; // yalnizca 'Ben!': isim yok
    if (s.length > NAME_MAX) {
      const head = s.slice(0, NAME_MAX + 1);
      const cut = head.includes(' ') ? head.slice(0, head.lastIndexOf(' ')) : s.slice(0, NAME_MAX);
      s = cut.slice(0, NAME_MAX).replace(NAME_EDGE, '');
    }
    return s;
  }

  // Hugging Face 'internetsiz' / 'onbellekte yok' hatalari: konusma/ses modelleri hic inmemis demektir
  const HF_MISSING = /LocalEntryNotFoundError|HF_HUB_OFFLINE|offline mode is enabled|outgoing traffic has been disabled|cannot find the requested files in the (local |disk )?cache|Cannot find an appropriate cached snapshot|couldn't connect to 'https:\/\/huggingface\.co'/i;
  const isModelMissing = (text) => HF_MISSING.test(String(text || ''));

  // Basarisiz surecin cikti kuyrugundan okunabilir hata: ilerleme cubuklari (tqdm, \r) ve PROGRESS satirlari atilir
  const NOISE = /^\s*(PROGRESS |\d+%\||[\d.]+\s*(it\/s|s\/it))|\|\s*\d+\/\d+\s*\[/;
  function errorText(tail, code) {
    const lines = String(tail || '').split(/[\r\n]+/).map((l) => l.trim()).filter((l) => l && !NOISE.test(l));
    if (lines.length) return lines.slice(-3).join(' ').slice(-600);
    return code == null ? 'İşlem yarıda kesildi.' : `İşlem yarıda kesildi (kod ${code}).`;
  }

  // Konusmadaki kanal cagrilari: 'abone olun', 'abone olmayi unutmayin', 'videoyu begenin', 'like atin', 'yorumlara yazin'.
  // Anlatilan sey ('bin abone olduk', 'abone sayisi', 'yorumlari okudum', 'bunu begendim') cagri degildir.
  // Ses tanimanin sik yazdigi bozuk bicimler ('abone olum', 'layk', 'beyenin', 'a bone') de taninir.
  const V = '[aeıiou]';
  const IMP = `(?:${V}n(?:${V}z)?)`;                                    // yazIN, yazINIZ
  const ASK = `(?:${IMP}|may[ıi]\\S*|mey[iı]\\S*|${V}p|${V}r?s[ae]n\\S*|[ae]bilir\\S*|[ae]l${V}m|s[ae]n[ae]|${V}rm[ıi]s${V}n\\S*|${V}verin\\S*)`;
  const verb = (stem) => new RegExp(`^(?:${stem})${ASK}?$`);
  const re = (s) => new RegExp(s);
  const SUB_DO = re(`^(?:ol(?:un|unuz|um|up|may[ıi]\\S*|maz?san\\S*|ursan\\S*|abilir\\S*|mad[ıi]ysan\\S*|mayan\\S*|sana|san[ıi]za|al[ıi]m|uverin\\S*|urmusun\\S*)?|kal[ıi]n)$`);
  const LIKE_NOUN = re('^(?:like|layk|laik|be[ğgy]eni)(?!yo|r|l[ae]d|l[ae]n)\\S*$'), PRESS = verb('at|b[ıi]rak|bas|ver|patlat|göm|çak|yap[ıi]?ş?t?[ıi]?r?|kond?ur');
  const LIKE_DO = re(`^be[ğgy]en(?:in|iniz|meyi\\S*|irsen\\S*|mediysen\\S*|ip|ebilir\\S*|sene|iverin\\S*)?$`);
  const LIKE_ALONE = re('^(?:be[ğgy]enmeyi|(?:like|layk|laik)(?:l?ay[ıi]n\\S*|l?amay[ıi]\\S*|lars?an\\S*))$');
  const COM_NOUN = re('^yorum(?:u|un|unu\\S*|lar\\S*|a|da|lar[ıi]n[ıi]\\S*)?$'), COM_DO = verb('yaz|belirt|at|yap|b[ıi]rak|söyle|payla[şs]|bekliyor\\S*|bulu[şs]al|d[öo]k|konu[şs]');
  // [tur, konu, eylem, ters sira da olur mu ('yazin yorumlara')]
  const CALLS = [
    ['sub', /^(abone|aboneli[ğgk]\S*|bone)$/, SUB_DO, true], ['sub', /^kanal\S*$/, /^(takip|destekle(yin|yiniz|meyi\S*|rsen\S*)|kat[ıi]l([ıi]n|may[ıi]\S*))$/, false],
    ['sub', /^(zil\S*|bildirim\S*|çan\S*)$/, /^(aç([ıi]n|may[ıi]\S*|[ıi]p|arsan\S*)?|bas([ıi]n|may[ıi]\S*|[ıi]p)?|t[ıi]kla(y[ıi]n|may[ıi]\S*)?)$/, false],
    ['like', LIKE_NOUN, PRESS, true], ['like', /^(video|kanal|bölüm|içeri[ğk])\S*$/, LIKE_DO, true], ['like', /^(be[ğgy]endiysen\S*|ho[şs]unuza)$/, LIKE_NOUN, false],
    ['comment', COM_NOUN, COM_DO, true], ['comment', /^(a[şs]a[ğg][ıi]ya|yorum\S*)$/, /^yaz([ıi]n\S*|may[ıi]\S*|arsan\S*)$/, false],
    ['like', /^like$/, /^(button|subscribe)$/, false], ['like', /^(hit|smash|drop|leave|give)$/, /^like$/, false],
    ['comment', /^(leave|drop|comment|comments)$/, /^(comment|comments|below|down)$/, false], ['sub', /^(hit|smash|please|and|to|consider)$/, /^(subscribe|subscribing)$/, false]
  ];
  const ALONE = [['like', LIKE_ALONE], ['sub', /^(subscribe)$/]];
  // Cagri olmadigi kesin: olmus bir sey anlatiliyor
  const TOLD = /^(oldu\S*|olan\S*|olmu[şs]\S*|say[ıi]s\S*|kazan\S*|geldi\S*|okudu\S*|okuyor\S*|yazm[ıi][şs]\S*|yazan\S*|atm[ıi][şs]\S*|gelmi[şs]\S*)$/;
  const CALL_WINDOW = 5;           // eylem, konudan sonraki bu kadar kelime icinde aranir
  const CALL_WORDS_SEC = 4;        // ve ondan en cok bu kadar sonra soylenir
  const NEAR_BARE = 2;             // 'begenin' tek basina ancak baska bir cagriya bu kadar kelime yakinsa sayilir

  const plainWord = (s) => String(s || '').toLocaleLowerCase('tr').replace(/[^a-zçğıöşüâîû]/g, '');
  // words: [{text, s, e}] -> [{s, kind: 'sub'|'like'|'comment'}] (zaman sirasiyla)
  function findCalls(words) {
    const ws = (words || []).map((x) => ({ s: x.s, t: plainWord(x.text) })).filter((x) => x.t);
    const hits = [];
    const add = (i, kind) => { if (!hits.some((h) => h.kind === kind && Math.abs(h.i - i) <= CALL_WINDOW)) hits.push({ i, s: ws[i].s, kind }); };
    ws.forEach((x, i) => {
      const next = ws.slice(i + 1, i + 1 + CALL_WINDOW).filter((y) => y.s - x.s <= CALL_WORDS_SEC);
      for (const [kind, noun, act, flip] of CALLS) {
        if (noun.test(x.t)) {
          const k = next.findIndex((y) => act.test(y.t)), told = next.findIndex((y) => TOLD.test(y.t));
          if (k >= 0 && (told < 0 || told > k)) { add(i, kind); continue; }
        }
        // 'yazin yorumlara', 'olun abone': emir kipi hemen onceki kelimede
        if (flip && next[0] && noun.test(next[0].t) && act.test(x.t) && /[ıiuü]n([ıiuü]z)?$/.test(x.t)) add(i, kind);
      }
      ALONE.forEach(([kind, r]) => { if (r.test(x.t)) add(i, kind); });
    });
    ws.forEach((x, i) => { if (/^be[ğgy]en(in|iniz|ip)$/.test(x.t) && hits.some((h) => h.kind !== 'like' && Math.abs(h.i - i) <= NEAR_BARE + 1)) add(i, 'like'); });
    return hits.sort((a, b) => a.s - b.s).map((h) => ({ s: h.s, kind: h.kind }));
  }

  // Art arda istenenler tek panelde birlesir: 'begenin, abone olun, yorumlara yazin' -> uc tiklamali tek panel;
  // her dugmeye, o istek soylendigi anda tiklanir
  const GROUP_SEC = 8;
  function groupCalls(calls) {
    return calls.reduce((out, c) => {
      const g = out[out.length - 1];
      if (!g || c.s - g.s > GROUP_SEC) return [...out, { s: c.s, items: [c] }];
      return [...out.slice(0, -1), { s: g.s, items: g.items.some((x) => x.kind === c.kind) ? g.items : [...g.items, c] }];
    }, []);
  }
  // Panelin konacagi anlar. o: {taken: [sn], end, plan(clicks)}. Var olan panelin ustune konmaz, videonun sonunu uzatmaz.
  // Donus [{at, clicks: [{kind, at}], dur}]; clicks panelin kendi saatiyle.
  const PANEL_LEAD = 0.45, PANEL_GAP = 12, CLICK_AFTER = 0.35;
  function panelSpots(groups, o) {
    return groups.reduce((out, g) => {
      const start = Math.max(0, g.s - PANEL_LEAD);
      const p = o.plan(g.items.map((x) => ({ kind: x.kind, at: Math.round((x.s - start + CLICK_AFTER) * 10) / 10 })));
      const at = +Math.max(0, Math.min(start, o.end - p.dur)).toFixed(3);
      if (o.end < p.dur || o.taken.concat(out.map((x) => x.at)).some((x) => Math.abs(x - at) < PANEL_GAP)) return out;
      return [...out, { at, clicks: p.clicks, dur: p.dur }];
    }, []);
  }

  // Shorts'ta panel her zaman cikar: konusmada cagri varsa tam o anda, yoksa ust baslik ile bitis yazisi arasinda.
  // o: {dur, after (basligin bittigi an), before (bitis yazisinin basladigi an), plan(clicks)}. Donus {at, clicks, dur} ya da null (klip cok kisa).
  const SHORT_AT = 0.4, SHORT_EDGE = 0.3, SHORT_KINDS = [['like', 'sub', 'comment'], ['sub']];
  function shortPanelSpot(words, o) {
    const said = panelSpots(groupCalls(findCalls(words)), { taken: [], end: o.before, plan: o.plan })[0];
    if (said) return said;
    for (const kinds of SHORT_KINDS) {
      const p = o.plan(kinds), last = o.before - SHORT_EDGE - p.dur;
      if (last < SHORT_EDGE) continue;
      return { at: +Math.min(last, Math.max(o.after + SHORT_EDGE, o.dur * SHORT_AT)).toFixed(3), clicks: p.clicks, dur: p.dur };
    }
    return null;
  }

  const api = { findCalls, groupCalls, panelSpots, shortPanelSpot, parseProgress, errorText, describe, normalizeChannel, creatorName, isModelMissing, withPcInfo };
  // CEP panelinde Node acik: 'module' de tanimli. Bu yuzden panele HER ZAMAN yazilir (else degil).
  root.ACSTUDIOCORE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
