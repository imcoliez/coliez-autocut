// Coliez Studio - Ses ve Hikaye sekmesinin saf mantigi (Premiere/DOM bagimsiz, node ile test edilir).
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

  const LEARN_STEPS = { liste: 'Kanal videoları bulunuyor', dosya: 'Kayıtların kontrol ediliyor', indir: 'Sesler indiriliyor', yazi: 'Yazıya dökülüyor',
    veri: 'Senin net cümlelerin ayıklanıyor', egitim: 'Ses modeli eğitiliyor', profil: 'Ses profili kuruluyor' };

  // Bir ilerleme olayini kullaniciya gosterilecek tek satir metne ve yuzdeye cevirir.
  function describe(ev) {
    switch (ev.asama) {
      case 'adim': return { text: LEARN_STEPS[ev.adim] || ev.adim, pct: ((ev.sira - 1) / ev.toplam) * 100 };
      case 'indir': return { text: `Sesler indiriliyor (${ev.sira}/${ev.toplam})` };
      case 'dosya': return { text: `Kayıtların kontrol ediliyor (${ev.sira}/${ev.toplam})` };
      case 'yazi': return { text: `Yazıya dökülüyor (${ev.sira}/${ev.toplam})` };
      case 'egitim': return { text: `Ses modeli eğitiliyor (${ev.adim}/${ev.toplam})`, sub: ev.toplam ? ev.adim / ev.toplam : 0 };
      case 'yukleniyor': return { text: 'Ses modeli yükleniyor' };
      case 'okunuyor': return { text: `Okunuyor: ${ev.satir + 1}/${ev.toplam}`, pct: (ev.satir / ev.toplam) * 100 };
      case 'aday': return { text: `Cümle ${ev.satir + 1}: ${ev.aday + 1}. deneme` };
      case 'bitti_satir': return { text: `Cümle ${ev.satir + 1} hazır`, pct: ((ev.satir + 1) / ev.toplam) * 100 };
      case 'model_yukleniyor': return { text: 'Yazı modeli yükleniyor' };
      case 'olaylar': return { text: `Videodaki olaylar çıkarılıyor (${ev.sira}/${ev.toplam})` };
      case 'yaziliyor': return { text: `Hikaye yazılıyor (${ev.deneme}. taslak)` };
      case 'tamam': return { text: 'Tamamlandı', pct: 100, done: true };
      case 'hata': return { text: ev.mesaj || 'Hata', error: true };
      default: return null;
    }
  }

  // Metni sese cevir: paragraf/cumle bazli satirlar. Bos satirlar paragraf ayiraci (uzun durak).
  const MAX_LINE = 180;
  function splitScript(text) {
    const out = [];
    String(text || '').replace(/\r/g, '').split(/\n\s*\n/).forEach((para, pi) => {
      const flat = para.replace(/\s+/g, ' ').trim();
      if (!flat) return;
      const sents = flat.match(/[^.!?…]+[.!?…]+["')\]]*|[^.!?…]+$/g) || [flat];
      let cur = '';
      sents.map((s) => s.trim()).filter(Boolean).forEach((s) => {
        if (cur && (cur + ' ' + s).length > MAX_LINE) { out.push({ text: cur, para: pi }); cur = s; }
        else cur = cur ? cur + ' ' + s : s;
        if (/[.!?…]["')\]]*$/.test(cur) && cur.length >= 40) { out.push({ text: cur, para: pi }); cur = ''; }
      });
      if (cur) out.push({ text: cur, para: pi });
    });
    return out;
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
    if (/^@?[\w.\-]{3,}$/.test(t)) return t.startsWith('@') ? t : '@' + t;
    return '';
  }

  // Hikayede gecen isim: kanal adi 'Ben Coliez!' -> 'Coliez'. @kulp ya da link isim sayilmaz (bos = isimsiz selam).
  // scripts/story_text.py creator_name ile ayni: emoji, tirnak, ayraclar atilir; en fazla NAME_MAX harf (kelime sinirinda).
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

  // Tam anlatim yerlesimi: her anlatim blogunun cumleleri kendi zamaninda arka arkaya okunur.
  // blocks: story_full ciktisi bloklari ({tip, t0, t1, cumleler}); lines: voice_say raporu (her cumle icin {wav, sure}),
  // cumle sirasi bloklardaki cumlelerin sirasiyla ayni. Bir blok sigmazsa bir sonraki blogun (gosterilen an) basina
  // kadar tasabilir, o anin ustune binen cumle atilir (an oldugu gibi izletilsin). Donus: {place, ranges, ctas, dropped}
  const FULL_LEAD = 0.3, FULL_GAP = 0.25, FULL_EDGE = 0.2;
  function placeFull(blocks, lines) {
    const place = [], ranges = [], ctas = [], dropped = [];
    let k = 0;
    blocks.forEach((b, bi) => {
      if (b.tip !== 'anlatim') return;
      const next = blocks.slice(bi + 1).find((x) => x.tip === 'an');
      const limit = next ? next.t0 - FULL_EDGE : Infinity;
      let t = b.t0 + FULL_LEAD, start = null, end = null;
      for (const c of b.cumleler || []) {
        const ln = lines[k++];
        if (!ln || !ln.wav || !(ln.sure > 0)) continue;
        if (t + ln.sure > limit) { dropped.push(c.metin); continue; }
        place.push({ wav: ln.wav, at: +t.toFixed(3), dur: ln.sure });
        if (c.cagri) ctas.push(+t.toFixed(3));
        if (start === null) start = t;
        end = t + ln.sure;
        t = end + FULL_GAP;
      }
      if (start !== null) ranges.push([+start.toFixed(3), +end.toFixed(3)]);
    });
    return { place, ranges, ctas, dropped };
  }

  // Basarisiz surecin cikti kuyrugundan okunabilir hata: ilerleme cubuklari (tqdm, \r) ve PROGRESS satirlari atilir
  const NOISE = /^\s*(PROGRESS |\d+%\||[\d.]+\s*(it\/s|s\/it))|\|\s*\d+\/\d+\s*\[/;
  function errorText(tail, code) {
    const lines = String(tail || '').split(/[\r\n]+/).map((l) => l.trim()).filter((l) => l && !NOISE.test(l));
    if (lines.length) return lines.slice(-3).join(' ').slice(-600);
    return code == null ? 'İşlem yarıda kesildi.' : `İşlem yarıda kesildi (kod ${code}).`;
  }

  // "Hepsini yap" oncesi ses kapisi: hikaye isaretli ama ses profili yoksa once ses ogrenilir.
  // 'go' = dogrudan basla, 'learn' = kanal bagli (kanaldan ogrenmeyi oner), 'connect' = kanal yok (bagla ya da kendi kayitlarindan)
  function voiceGate(s) {
    const o = s || {};
    if (!o.storyOn || o.hasProfile) return 'go';
    return o.hasChannel ? 'learn' : 'connect';
  }

  const api = { parseProgress, errorText, describe, splitScript, normalizeChannel, creatorName, isModelMissing, placeFull, voiceGate, LEARN_STEPS, MAX_LINE };
  // CEP panelinde Node acik: 'module' de tanimli. Bu yuzden panele HER ZAMAN yazilir (else degil).
  root.ACSTUDIOCORE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
