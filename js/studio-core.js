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
      case 'ses_yukleniyor': return { text: 'Ses modeli yükleniyor' };
      case 'cumle': return { text: `Cümleler okunuyor (${ev.sira}/${ev.toplam})`, pct: ev.toplam ? (100 * ev.sira) / ev.toplam : null };
      case 'dinlendi': return { text: `Okunanlar dinlenip denetleniyor (${ev.sira}/${ev.toplam})`, pct: ev.toplam ? (100 * ev.sira) / ev.toplam : null };
      case 'ses_duzelt': return { text: `Tam anlaşılmayan cümleler yeniden okunuyor (${ev.kalan})` };
      case 'ses_islemci': return { text: 'Ekran kartının belleği yetmedi, işlemcide sürüyor (daha yavaş)' };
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

  // Elle yazilan bolum numarasi yazildigi videonundur. was: son kullanildigi video {key, no}; ayni sayi baska videoda 0 (otomatik) olur.
  const episodeFor = (was, key, no) => (no > 0 && !(was && was.key !== key && was.no === no) ? Math.floor(no) : 0);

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

  // Konusmadaki kanal istekleri: 'abone olun', 'abone olmayi unutmayin', 'videoyu begenin', 'like atin', 'yorumlara yazin'...
  // Anlatilan sey ('bin abone olduk', 'yorumlari okudum', 'bunu begendim') ve istenmeyen ('abone olmayin') istek degildir.
  // Ses tanimanin sik yazdigi bozuk bicimler ('abone olum', 'habone', 'a bone', 'layk', 'beyenin') de taninir.
  const X = (s) => new RegExp('^(?:' + s + ')$');
  // Fiil koklerine gelen istek ekleri: -in, -iniz, -meyi, -ip, -sana, -irsen, -abilirsin, -alim, -iverin, -iyoruz...
  const E1 = '[ıiuü]', ASK = `${E1}n(?:${E1}z)?|m[ae]y[ıi]|m[ae]n[ıi]z?[ıi]|${E1}p|[aeıiuü]?rs[ae]n\\S*|s[ae]n[ae]|s[ae]n[ıi]z[ae]|s${E1}n(?:l[ae]r)?|y?[ae]bilirs\\S*|[ae]l${E1}m|${E1}?ver(?:in|iniz|sene)?|${E1}yoruz|${E1}yorsun\\S*|[aeıiuü]?rm[ıiuü]s[ıiuü]n\\S*|m[ae]d[ıi]ysan\\S*|m[ae]diysen\\S*`;
  const acts = (stems) => ({ bare: X(stems), full: X(`(?:${stems})y?(?:${ASK})`), maybe: X(`(?:${stems})(?:[aeıiuü]r|y?[ae]bilir)`), past: X(`(?:${stems})(?:m[ae])?[dt]${E1}n(?:${E1}z)?`), inf: X(`(?:${stems})m[ae]k`), ban: X(`(?:${stems})m[ae]y[ıi]n(?:[ıi]z)?`) });
  const ABONE = '(?:h?abon[ea]|[oau]bone|abune)', LAYK = '(?:l[iı]ke|layk|laik|leyk)', BEGEN = 'be[ğgy]en', YORUM = 'yorum';
  const WANT = X('unutma(?:y[ıi]n(?:[ıi]z)?|yal[ıi]m|s[ıi]n(?:lar)?)?|bekl(?:iyor(?:um|uz)|erim|eriz)|istiyor(?:um|uz)|ister(?:im|iz)|rica|l[üu]tfen|al(?:ay[ıi]m|al[ıi]m|[ıi]r[ıi]m)|esirgemeyin|ihmal|eksik|gelsin|ya[ğg]s[ıi]n');
  // [tur, konu, eylem]: eylem konudan sonraki CALL_WINDOW kelimede (ya da hemen oncesinde: 'yazin yorumlara') aranir
  const CALLS = [
    ['sub', X(`${ABONE}(?:y[ei])?|bone|abonelik|aboneli[ğg]\\S*`), acts('ol|kal|bas|t[ıi]kla|yap|at')], ['sub', X(`${ABONE}`), { full: X('ol(?:um|unuz|ursa|muyorsan\\S*)|de[ğg]ilsen\\S*|edin|et') }],
    ['sub', X('kanal\\S*'), acts('kat[ıi]l|destekle')], ['sub', X('zil(?:e|i|in\\S*)?|çan(?:a|[ıi])?|bildirim\\S*'), { ...acts('aç|bas|t[ıi]kla|dokun|aktifle[şs]tir'), bare: null }],
    ['sub', X('takip'), { ...acts('ed|et'), bare: null }], ['sub', X('takip(?:te)'), acts('kal|ol')], ['sub', X('takibe'), acts('al')], ['sub', X('destek'), acts('ol|ver')],
    ['like', X(`${LAYK}(?:[ıi]|lar\\S*|[ıi]n\\S*|un\\S*|u)?|be[ğgy]eni(?:y[ıi]|ler\\S*|n[iı]z\\S*|ni)?`), acts('at|b[ıi]rak|bas|t[ıi]kla|ver|patlat|göm|çak|yap[ıi][şs]t[ıi]r|kondur|yap|dokun|gönder')],
    ['comment', X(`${YORUM}(?:u|un|unu\\S*|a|da|lar|lara|larda|lar[ıi]|lar[ıi]n[ıi]\\S*|lar[ıi]m[ıi]z\\S*)?`), acts('yaz|belirt|at|yap|b[ıi]rak|söyle|payla[şs]|bulu[şs]|görü[şs]|dök|konu[şs]|tart[ıi][şs]|sor|anlat|ekle|cevapla|doldur|ya[ğg]d[ıi]r|gönder')],
    ['comment', X('a[şs]a[ğg][ıi](?:ya|da)|dü[şs]ünce(?:n|ler|leriniz|lerini)\\S*|fik(?:ir|r)\\S*'), { ...acts('yaz|belirt|payla[şs]'), bare: null }]
  ];
  const TAKE = X('bulu[şs]uruz|görü[şs]ür[üu]z|bekl(?:iyor(?:um|uz)|erim|eriz)|al(?:ay[ıi]m|al[ıi]m|[ıi]r[ıi]m)');
  const BARE = [['sub', X(ABONE)], ['like', X(`${LAYK}|be[ğgy]eni|${BEGEN}(?:in|iniz|ip)?`)], ['comment', X(YORUM)], ['sub', X('takip')], ['sub', X('zil[ei]')]];
  const nounOf = (t) => { const c = CALLS.find((x) => x[1].test(t)); return c && c[0]; };
  const LIKE_IT = X(`${BEGEN}(?:in|iniz|meyi|elim|sene|seniz\\S*|ebilirs\\S*|iver\\S*|sin(?:ler)?)|${LAYK}l?[ae](?:y[ıi]n\\S*|may[ıi]|rsan\\S*|yal[ıi]m)?|be[ğgy]enm[ae]y[ıi]`), LIKE_IT_OBJ = X(`${BEGEN}(?:ip|irsen\\S*|iyoruz|iyorsun\\S*)?`);
  const MINE = X('(?:video|kanal|bölüm|içeri[ğgk]|shorts|yay[ıi]n)\\S*');
  // Olmus ya da baskasindan anlatilan sey
  const TOLD = X('oldu\\S*|olan\\S*|olmu[şs]\\S*|say[ıi]s\\S*|say[ıi]m\\S*|kazan\\S*|geldi\\S*|gelmi[şs]\\S*|geliyor|okudu\\S*|okuyor\\S*|okuyay[ıi]m|yazm[ıi][şs]\\S*|yazan\\S*|yazd[ıi]|atm[ıi][şs]\\S*|atan\\S*|yapan\\S*|yapm[ıi][şs]\\S*');
  const PAST = /(?:[dt][ıiuü](?:k|m|n|lar|ler)?|m[ıiuü][şs](?:t[ıiuü])?|(?:lar|ler))$/, NOT_VERB = X('şimdi|hadi|haydi|yani|gibi|bari|belki|kendi|hepsi|sevgili|arkada[şs]lar|gençler|beyler|dostlar|insanlar|be[ğg]endi\\S*|ad[ıi]');
  const REGRET = X('unutmu[şs]\\S*|unuttu\\S*|unutan\\S*|dü[şs]ün\\S*|sevm\\S*|sevi[yl]\\S*|istem\\S*|b[ıi]rakt\\S*|demiyor\\S*|gerekm\\S*|zorunda\\S*'), SAID = X('dedi|demi[şs]\\S*|diyen|diyordu|diyorlar|diyor|diyo|dediler');
  const FILL = X('ve|ile|da|de|bir|hem|bi|ya|bol|lütfen|kanala|kanal[ıi]m[ıi]za|videoya|videoyu|art[ıi]|veya|sonra|bide|birde|birer|1');
  const NUMBER = X('\\d+|iki|üç|dört|be[şs]|on|yirmi|otuz|k[ıi]rk|elli|yüz|bin|milyon');
  const CALL_WINDOW = 5;           // eylem, konudan sonraki bu kadar kelime icinde aranir
  const CALL_WORDS_SEC = 4;        // ve ondan en cok bu kadar sonra soylenir
  const NEAR_BARE = 2;             // 'abone' tek basina ancak baska bir istege bu kadar kelime yakinsa sayilir
  const SAME_SEC = 1.2;            // ayni istek bu kadar kisa arada tekrarlanirsa ('begenin, like atin') tek tiklama yeter

  // Bolunmus ('a bone', 'be genin') ve yapismis ('aboneolun') kelimeler onarilir; bosluklu metin kelimelere ayrilir
  const SPLIT = X(`${ABONE}|${BEGEN}(?:in|meyi)|layk|yorum(?:lara|larda)|bildirim(?:i|leri)`), STUCK = new RegExp(`^(${ABONE}|${LAYK})(ol\\S*|at\\S+)$`);
  const plainWord = (s) => String(s || '').normalize('NFC').toLocaleLowerCase('tr').replace(/[^a-zçğıöşü0-9âîû]/g, '').replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u');
  function callTokens(words) {
    const flat = (words || []).reduce((out, w) => {
      const ps = String(w.text || '').split(/[\s,.;:!?…/&+\-–—]+/).map(plainWord).filter(Boolean).reduce((a, t) => a.concat((t.match(STUCK) || [t, t]).slice(1)), []);
      const len = Math.max(0, (w.e || w.s) - w.s);
      ps.forEach((t, i) => out.push({ t, s: w.s + (len * i) / ps.length }));
      return out;
    }, []);
    const out = [];
    for (let i = 0; i < flat.length; i++) {
      const b = flat[i + 1];
      if (b && b.s - flat[i].s < 1 && !nounOf(b.t) && SPLIT.test(flat[i].t + b.t) || (b && /^h?a$/.test(flat[i].t) && b.t === 'bone')) { out.push({ t: flat[i].t + b.t, s: flat[i].s }); i++; } else out.push(flat[i]);
    }
    return out;
  }
  // words: [{text, s, e}] -> [{s, kind: 'sub'|'like'|'comment'}] (zaman sirasiyla); s: istegin asil kelimesinin soylendigi an
  function findCalls(words) {
    const ws = callTokens(words), at = (i) => (ws[i] ? ws[i].t : ''), hits = [];
    const add = (kind, key, to) => { if (!hits.some((h) => h.kind === kind && h.key === key)) hits.push({ kind, key, from: Math.min(key, to === undefined ? key : to), to: Math.max(key, to === undefined ? key : to) }); };
    // Eylemden sonrasi istegi bozuyor mu: 'olmayi unutmusum', 'olun dedi', 'olmaniza gerek yok', 'olup gitmis'
    const spoiled = (k) => {
      if (SAID.test(at(k + 1)) || [1, 2, 3].some((d) => REGRET.test(at(k + d)) || (at(k + d) === 'gerek' && at(k + d + 1) === 'yok'))) return true;
      if (at(k + 1) === 'diye') return ![2, 3, 4].some((d) => /(?:yorum|yom|cem|ce[ğg]im|ca[ğg][ıi]m)$/.test(at(k + d)));
      if (!/[ıiuü]p$/.test(at(k))) return false;
      for (let j = k + 1; j <= k + CALL_WINDOW + 1 && at(j); j++) { if (CALLS.some((c) => c[2].full.test(at(j)))) return false; if (PAST.test(at(j)) && !NOT_VERB.test(at(j))) return true; }
      return false;
    };
    const asks = (a, k, near) => {
      const t = at(k), n = at(k + 1);
      if (a.ban && a.ban.test(t)) return /^unutma/.test(n);
      if (a.full.test(t)) return true;
      if (a.bare && a.bare.test(t)) return near && !/^m[ıiuü]/.test(n);
      if (a.maybe && a.maybe.test(t)) return /^m[ıiuü]s[ıiuü]n/.test(n);
      if (a.past && a.past.test(t)) return /^m[ıiuü]$/.test(n);
      return !!a.inf && a.inf.test(t) && (/^(?:unutma|ist(?:er|iyor)s|t[ıi]kla)/.test(n) || (n === 'ister' && /^mis/.test(at(k + 2))) || (n === 'için' && /^(?:t[ıi]kla|bas)/.test(at(k + 2))));
    };
    ws.forEach((x, i) => {
      for (const [kind, noun, act] of CALLS) {
        if (!noun.test(x.t)) continue;
        const own = /^takip$/.test(x.t);
        for (let k = i + 1; k <= i + CALL_WINDOW && ws[k] && ws[k].s - x.s <= CALL_WORDS_SEC; k++) {
          const mid = ws.slice(i + 1, k).map((y) => y.t);
          if (TOLD.test(at(k)) && !/^m[ıiuü]$/.test(at(k + 1))) break;
          const want = WANT.test(at(k)) && !/^(?:kanal|takip$|destek|a[şs]a|zil|çan)/.test(x.t) && mid.every((t) => nounOf(t) || FILL.test(t));
          const take = kind === 'comment' && /^yorum(?:lar|a)/.test(x.t) && TAKE.test(at(k));
          if (!want && !take && !asks(act, k, mid.length <= 1 && mid.every((t) => nounOf(t) || FILL.test(t)))) continue;
          if (mid.some((t) => nounOf(t) && nounOf(t) !== kind && !MINE.test(t)) && !mid.every((t) => nounOf(t) || FILL.test(t))) break;
          if (kind === 'comment' && /yorsun/.test(at(k))) break;   // 'yorum yapiyorsunuz, sag olun'
          if (spoiled(k) || (kind === 'sub' && /^ol/.test(at(k)) && NUMBER.test(at(i - 1)))) break;
          // oyunda da soylenir: 'beni takip et', 'zile basin'
          if (own && (/^ed|^et/.test(at(k))) && !/^etmey/.test(at(k)) && !ws.slice(Math.max(0, i - 4), i).some((y) => MINE.test(y.t) || /^(?:insta|tiktok|twitch|youtube|sayfa|hesab)/.test(y.t)) && /(?:[ıiuü])$/.test(at(i - 1)) && !NOT_VERB.test(at(i - 1))) { x.near = true; break; }
          if (/^zil/.test(x.t) && /^(?:kap[ıi]|okul)/.test(at(i - 1))) break;
          if (/^destek$/.test(x.t) && !ws.slice(Math.max(0, i - 4), i).some((y) => MINE.test(y.t))) break;
          add(kind, i, k); break;
        }
        // 'yazin yorumlara', 'olun abone': emir kipi hemen onceki kelimede, kendi konusu yoksa
        if (i && /^(?:sub|like|comment)$/.test(kind) && act.full.test(at(i - 1)) && /[ıiuü]n(?:[ıiuü]z)?$/.test(at(i - 1)) && !(act.ban && act.ban.test(at(i - 1))) && !nounOf(at(i - 2)) && !/^a[şs]a|^kanal|^dü|^fik|^zil$/.test(x.t)) add(kind, i, i - 1);
      }
      // begenmek: konu video/kanal olabilir ya da hic soylenmez; baska bir seyi begenmek ('bu kilici begenin') istek degil
      const mine = ws.slice(Math.max(0, i - CALL_WINDOW), i).some((y) => MINE.test(y.t)), p = at(i - 1);
      const other = /[ıiuü]$/.test(p) && !NOT_VERB.test(p) && !MINE.test(p) && !nounOf(p) && !/m[ae]y[ıi]$/.test(p);
      if (LIKE_IT.test(x.t) && (mine || !other) && !spoiled(i) && !(p === 'ister')) add('like', i);
      else if (LIKE_IT_OBJ.test(x.t) && mine && !other && !spoiled(i)) add('like', i);
      else if (mine && X(`${BEGEN}ir`).test(x.t) && /^mis/.test(at(i + 1))) add('like', i);
      else if (X(`${BEGEN}mediysen\\S*`).test(x.t) && ws.slice(Math.max(0, i - 3), i).some((y) => /^(?:h[ae]l[ae]n?|henüz)$/.test(y.t))) add('like', i);
      else if (/^be[ğgy]endiysen/.test(x.t) && nounOf(at(i + 1)) === 'like') add('like', i + 1);
      english(ws, i, add);
    });
    // Baska bir istegin hemen yanindaki yalin kelime: 'like, abone, yorum', 'begenin abone'
    for (let grew = true; grew;) {
      grew = false;
      ws.forEach((x, i) => {
        const b = BARE.find((y) => y[1].test(x.t));
        if (!b || hits.some((h) => h.key === i || (h.kind === b[0] && i >= h.from && i <= h.to)) || TOLD.test(at(i + 1)) || REGRET.test(at(i + 1)) || /^(?:rekor|ya[ğg]mur|sistem|kas)/.test(at(i + 1))) return;
        if (/^(?:takip|zil)/.test(x.t) && !/^(?:ed|et|bas|aç)/.test(at(i + 1))) return;
        const close = (h) => { const lo = i < h.from ? i : h.to, hi = i < h.from ? h.from : i, mid = ws.slice(lo + 1, hi).map((y) => y.t); return hi >= lo && ws[hi].s - ws[lo].s <= CALL_WORDS_SEC && mid.filter((t) => !FILL.test(t) && !nounOf(t)).length < NEAR_BARE - 1 && mid.length <= CALL_WINDOW; };
        if (hits.some((h) => h.kind !== b[0] && close(h))) { add(b[0], i); grew = true; }
      });
    }
    return hits.sort((a, b) => a.key - b.key).map((h) => ({ s: ws[h.key].s, kind: h.kind }))
      .reduce((out, h) => (out.some((o) => o.kind === h.kind && h.s - o.s < SAME_SEC) ? out : [...out, h]), []);
  }
  const EN_WHO = X('i|we|you|they|people|who|he|she|id|would|dont|didnt|not|never|looks?|feels?|its|really|always|just|something|was|is|are');
  function english(ws, i, add) {
    const en = (y) => y.t.replace(/ı/g, 'i'), at = (k) => (ws[k] ? en(ws[k]) : ''), t = at(i), back = ws.slice(Math.max(0, i - 4), i).map(en), next = ws.slice(i + 1, i + 5).map(en);   // Turkce kucultme 'I' harfini 'ı' yapar
    const push = back.some((y) => X('hit|smash|drop|leave|give|press|click|tap|write|put').test(y)), free = !EN_WHO.test(at(i - 1)) && !(at(i - 1) === 'and' && at(i - 3) !== 'you' && EN_WHO.test(at(i - 3)));
    if (t === 'subscribe' && free) add('sub', i);
    else if (t === 'subscribing' && back.includes('consider')) add('sub', i);
    else if (t === 'subscribed' && back.includes('sure')) add('sub', i);
    else if (X('bell|notifications?').test(t) && back.some((y) => X('hit|ring|smash|turn|click|tap|press').test(y))) add('sub', i);
    else if (t === 'follow' && free && (next[0] === 'for' || (X('me|us|my|the').test(next[0]) && X('on|channel|for|page').test(next[1])))) add('sub', i);
    else if (t === 'like' && (push || (free && (X('button|subscribe|comment|share').test(next[0]) || (X('and|or').test(next[0]) && X('subscribe|comment|share|follow').test(next[1])) || (X('the|this|my').test(next[0]) && X('video|stream|content|channel').test(next[1])))))) add('like', i);
    else if (X('thumbs?').test(t) && next[0] === 'up' && back.some((y) => X('give|leave|hit|drop').test(y))) add('like', i);
    else if (t === 'comment' && (push || (free && (X('below|down').test(next[0]) || (next[0] === 'and' && next[1] === 'subscribe') || (at(i - 1) === 'and' && back.some((y) => X('like|subscribe').test(y))))))) add('comment', i);
    else if (t === 'comments' && at(i - 1) === 'the' && at(i - 2) === 'in' && ws.slice(Math.max(0, i - 7), i).map(en).some((y) => X('know|tell|write|see|say|share|put|leave').test(y)) && !ws.slice(Math.max(0, i - 7), i).map(en).some((y) => X('i|we').test(y))) add('comment', i);
  }

  // Yakin istekler tek panelde birlesir, panel son istege kadar kalir; tekrarlanan istek de ayni dugmeye yeniden tiklatir.
  // Aradaki sure uzunsa panel gidip yeniden gelir. MUST_JOIN: iki panelin arka arkaya sigmayacagi kadar yakin istekler.
  const JOIN_SEC = 6, JOIN_MAX = 20, MUST_JOIN = 3;
  function groupCalls(calls) {
    return calls.reduce((out, c) => {
      const g = out[out.length - 1], gap = g ? c.s - g.items[g.items.length - 1].s : Infinity;
      if (gap > JOIN_SEC || (gap > MUST_JOIN && c.s - g.s > JOIN_MAX)) return [...out, { s: c.s, items: [c] }];
      return [...out.slice(0, -1), { s: g.s, items: [...g.items, c] }];
    }, []);
  }
  // Panelin konacagi anlar. o: {taken: [sn ya da {s, e}], end, plan(clicks), onMiss(istek)}.
  // Paneller birbirinin ustune binmez, videonun sonu uzamaz. Yer darsa panel daha kisa kalir ama tiklama soylendigi andadir.
  // Donus [{at, clicks: [{kind, at, hold}], dur}]; clicks panelin kendi saatiyle.
  const FIRST_CLICK = 0.95, CLICK_AFTER = 0.35, CLICK_STEP = 0.5, HOLD = 0.95, HOLD_MIN = 0.3, SLIDE_OUT = 0.45, PANEL_GAP = 0.2, TAKEN_SEC = 12;
  const round3 = (x) => +x.toFixed(3);
  function fitPanel(items, lo, hi, o) {
    const last = hi - HOLD_MIN - SLIDE_OUT, n = items.length;
    let t = items.reduce((a, x) => [...a, Math.max(x.s + CLICK_AFTER, a.length ? a[a.length - 1] + CLICK_STEP : lo + FIRST_CLICK)], []);
    if (t[n - 1] > last) t = t.map((x, i) => Math.min(x, last - (n - 1 - i) * CLICK_STEP));
    const at = round3(t[0] - FIRST_CLICK);
    if (at < lo - 0.002) return null;
    const hold = round3(Math.max(HOLD_MIN, Math.min(HOLD, hi - SLIDE_OUT - t[n - 1])));
    const p = o.plan(items.map((x, i) => ({ kind: x.kind, at: round3(t[i] - at), ...(i === n - 1 && hold < HOLD ? { hold: Math.max(HOLD_MIN, round3(hold - 0.002)) } : {}) })));
    return { at: Math.max(0, at), clicks: p.clicks, dur: p.dur };
  }
  function panelSpots(groups, o) {
    const spans = o.taken.map((x) => (typeof x === 'number' ? { s: x, e: x + TAKEN_SEC } : x)), miss = o.onMiss || (() => {});
    return groups.reduce((out, g) => {
      const open = g.items.filter((c) => !spans.some((x) => c.s > x.s - 0.7 && c.s < x.e + 0.1));   // orada zaten panel var
      // araya eski bir panel giriyorsa istekler onun iki yanina ayrilir
      const parts = open.reduce((ps, c) => { const k = spans.filter((x) => x.s < c.s).length, l = ps[ps.length - 1]; return l && l.k === k ? [...ps.slice(0, -1), { k, items: [...l.items, c] }] : [...ps, { k, items: [c] }]; }, []);
      return parts.reduce((acc, { items }) => {
        const busy = spans.concat(acc.map((x) => ({ s: x.at, e: x.at + x.dur }))), s = items[0].s;
        const lo = busy.filter((x) => x.s < s).reduce((m, x) => Math.max(m, x.e + PANEL_GAP), 0), hi = busy.filter((x) => x.s >= s).reduce((m, x) => Math.min(m, x.s - PANEL_GAP), o.end);
        // son saniyelerde sigmayan istekler dusunce kalanlar yine cevaplanir
        for (let n = items.length; n > 0; n--) { const p = items[n - 1].s < hi && fitPanel(items.slice(0, n), lo, hi, o); if (p) { items.slice(n).forEach(miss); return [...acc, p]; } }
        items.forEach(miss);
        return acc;
      }, out);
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

  const api = { findCalls, groupCalls, panelSpots, shortPanelSpot, parseProgress, errorText, describe, normalizeChannel, creatorName, isModelMissing, withPcInfo, episodeFor };
  // CEP panelinde Node acik: 'module' de tanimli. Bu yuzden panele HER ZAMAN yazilir (else degil).
  root.ACSTUDIOCORE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
