// Chat Coliez'in elleri: yazilan ya da soylenen istegi paneldeki dugme ve ayarlara cevirir.
//   parse(yazi): acik komutlar ("10 kapak yap", "dur") modele sorulmadan aninda anlasilir
//   collect(): paneldeki butun dugme ve ayarlar ekrandan okunur; yeni eklenen ozellik kendiliginden buraya girer
//   run(isler, bildir): sirayla yapar. Donus: her isin sonucu
(function (root) {
  'use strict';
  const LOW = { I: 'ı', İ: 'i' }, ASCII = { ı: 'i', ş: 's', ğ: 'g', ü: 'u', ö: 'o', ç: 'c', â: 'a', î: 'i', û: 'u' };
  const fold = (s) => String(s == null ? '' : s).replace(/[Iİ]/g, (c) => LOW[c]).toLowerCase().replace(/[ışğüöçâîû]/g, (c) => ASCII[c]).replace(/[^\p{L}\d]+/gu, ' ').trim();

  // Hazir isler. id'ler modele de verilir; n: en fazla adet, arg: deger ne demek
  const CORE = [
    { id: 'hepsini_yap', name: 'Hepsini yap', d: 'Ana sekmede işaretli bütün adımları sırayla yapar' },
    { id: 'kapak_yap', name: 'Kapak önerileri', d: 'uzun video için kapak önerileri çizer', arg: 'adet', n: 10 },
    { id: 'kapak_degistir', name: 'Kapağı değiştir', d: 'seçili kapağı değiştirir', arg: 'istek, kişinin sözleriyle' },
    { id: 'kapak_sec', name: 'Kapak seç', d: 'sırası verilen kapağı seçer', arg: 'sıra' },
    { id: 'kapak_kaydet', name: 'Kapakları kaydet', d: 'seçilen kapakları kaydeder' },
    { id: 'shorts_yap', name: 'Shorts', d: 'en iyi anlardan Shorts MP4 çıkarır', arg: 'adet', n: 15 },
    { id: 'shorts_bul', name: 'En iyi anlar', d: 'en iyi anları yalnızca listeler, video çıkarmaz', arg: 'adet', n: 15 },
    { id: 'kes', name: 'Sessizlikleri kes', d: 'sessiz yerleri bulup keser' },
    { id: 'altyazi', name: 'Altyazı', d: 'timeline\'a altyazı ekler' },
    { id: 'sansur', name: 'Küfür sansürü', d: 'küfürleri bulup sansürler' },
    { id: 'baslik', name: 'Açıklama ve etiketler', d: 'açıklama, bölümler ve etiketleri yazar' },
    { id: 'oyun_adi', name: 'Oyunun adı', d: 'bu videoda oynanan oyunun adını kaydeder (başlık, etiket ve kapakta kullanılır)', arg: 'oyunun tam adı' },
    { id: 'videomu_oku', name: 'Videonu okuma', d: 'timeline\'daki konuşmayı okur' },
    { id: 'kanal_bagla', name: 'Kanal bağlama', d: 'YouTube kanalını arar', arg: 'kanal adı ya da bağlantısı' },
    { id: 'kanal_gec', name: 'Kanala geç', d: 'bağlı kanallardan başka birine geçer', arg: 'kanal adı ya da "diğer"' },
    { id: 'metni_sese', name: 'Metni sese çevir', d: 'verilen yazıyı kadın ya da erkek sesiyle okuyup ses dosyası yapar', arg: 'okunacak yazının tamamı' },
    { id: 'sekme_ac', name: 'Sekme aç', d: 'bir sekmeyi açar', arg: 'sekme adı' },
    { id: 'zamana_git', name: 'Zamana git', d: 'Premiere imlecini verilen zamana götürür', arg: 'zaman, ör. 12:30' },
    { id: 'isaret_koy', name: 'İşaret koy', d: 'timeline\'a işaret (marker) koyar', arg: 'zaman ya da not, boşsa imlecin yeri' },
    { id: 'sequence_ac', name: 'Sequence aç', d: 'projedeki bir sequence\'i açar', arg: 'sequence adı' },
    { id: 'proje_kaydet', name: 'Projeyi kaydet', d: 'Premiere projesini kaydeder' },
    { id: 'duraklat', name: 'Duraklat', d: 'Hepsini yap sürerken duraklatır, duruyorsa sürdürür' },
    { id: 'durdur', name: 'Durdur', d: 'süren işi durdurur' }
  ];
  const coreOf = (id) => CORE.find((c) => c.id === id);

  // ---------- acik komutlar ----------
  const NUM = { bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10, 'on bes': 15, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10 };
  const STOP = /^(?:(?:tamam|aga|hadi|isi|lutfen)\s)*(?:dur|durdur|iptal(?: et)?|vazgec|birak|stop|cancel)(?:\s(?:aga|agam|artik|lutfen|isi|hepsini))*$/;
  const PAUSE = /^(?:duraklat|devam et|pause|resume)$/;
  const DO = /\b(?:yap|yapsana|yapar|baslat|baslasin|baslatsin|cikar|cikart|ciz|hazirla|uret|olustur|ver|bul|kes|sansurle|ekle|yaz|oku|make|create|start|find|add|write)(?:ir|ar|er|in|sin|sana|sene)?\b/;
  // Soru, olumsuz ya da ayrintili istek: anlami modele birakilir
  const ASK = /\b(?:nasil|neden|niye|nicin|ne|nerede|hangi|kac|mi|mu|musun|misin|yapma|yapmasin|baslatma|cikarma|kesme|ekleme|once|degil|ama|eger|how|why|what|which|dont|not)\b|\?/;
  const NOUN = [['hepsini_yap', /^(?:hepsini yap|her seyi yap|do everything)$/], ['shorts_bul', /\b(?:anlari|anlar|moments)\b/], ['shorts_yap', /\bshort(?:s|lar|lari|slar|slari|sleri)?\b/], ['kapak_yap', /\b(?:kapak(?:lar|lari)?|kapagi|covers?|thumbnails?)\b/],
    ['kes', /\bsessiz(?:lik|likleri|lik ler|yerleri)?\b|\bsilences?\b/], ['sansur', /\bkufur(?:leri|ler)?\b/], ['altyazi', /\baltyazi(?:yi|lari)?\b|\bsubtitles?\b/], ['baslik', /\b(?:baslik|aciklama|etiket)(?:yi|gi|ler|leri)?\b/], ['videomu_oku', /\bvideomu oku\b/]];
  const FILLER = /\b(?:aga|agam|hadi|bana|benim|bi|bir de|bide|lutfen|tane|adet|simdi|hemen|falan|onerisi|onerileri|yapim|yapimini|yapimlarini|icin|bu|videoya|videodan|video|videonun|yerleri|please|the|me|for|en iyi|guzel|yeni|olarak|ve|the)\b/g;
  function clause(raw) {
    const s = fold(raw);
    if (!s) return null;
    if (ASK.test(s) || /\?/.test(raw)) return undefined;
    const hit = NOUN.find((n) => n[1].test(s));
    if (!hit || !(DO.test(s) || hit[0] === 'hepsini_yap')) return undefined;
    let n = null, rest = s.replace(hit[1], ' ').replace(DO, ' ').replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
    const word = rest.match(/^(?:\d{1,2}|[a-z]+(?: bes)?)$/);
    if (word) { n = /^\d/.test(rest) ? +rest : NUM[rest] || null; if (n) rest = ''; }
    if (rest) return undefined;   // geriye anlasilmayan soz kaldi: model baksin
    return { id: hit[0], deger: n && coreOf(hit[0]).n ? String(n) : '' };
  }
  const TABS = /^(?:ana|kes|altyazi|shorts|kapak|yayin|kanal|araclar|ayarlar|settings|tools|channel|publish)$/;
  function direct(s) {
    const t = s.match(/^(?:bana )?(\S+)(?: \S+)? (?:sekme|sayfa|bolum)(?:si|sine|sini|sayfasini|yi|u|unu|une)?(?: ne)? (?:ac|git|gec|gecir|goster)$/) || s.match(/^open (?:the )?(\S+) tab$/);
    return t && TABS.test(t[1]) ? { id: 'sekme_ac', deger: t[1] } : null;
  }
  // "kanalimi bagla: Ben Coliez" / "Ben Coliez kanalini bagla"
  function link(text) {
    const m = /^(?:kanalım[ıi]?|kanalı)\s+bağla[\s:,]*(?:(?:adı|ismi)\s+)?(.*)$/i.exec(text.trim()) || /^(.+?)\s+kanalını\s+bağla\W*$/i.exec(text.trim());
    return m ? { id: 'kanal_bagla', deger: m[1].trim() } : null;
  }
  // "diğer kanala geç" / "Ben Coliez kanalına geç"
  function hop(text) {
    const m = /^(?:(.+?)\s+)?kanal(?:[ıi]m)?(?:[ıi]n?)?a\s+(?:geç|gec|dön|don)(?:iş yap|sene|elim)?\W*$/i.exec(text.trim()) || /^switch to (?:the )?(.+?)(?: channel)?\W*$/i.exec(text.trim());
    return m && (!m[1] || !TABS.test(fold(m[1]))) ? { id: 'kanal_gec', deger: (m[1] || '').replace(/^(?:aga|hadi|şimdi)\s+/i, '').trim() } : null;
  }
  // "12:30'a git, "projeyi kaydet": model beklenmez
  function premiere(text) {
    const s = fold(text), t = /^(?:imleci )?(\d{1,3}(?::[0-5]?\d){1,2})\s*['’]?\s*(?:y?[aeiıuü]|d[ae]|d[ae]n)?\s*(git|gotur|isaret koy|isaretle)$/.exec(String(text).trim().toLowerCase().replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ü/g, 'u'));
    if (t) return { id: /^isaret/.test(t[2]) ? 'isaret_koy' : 'zamana_git', deger: t[1] };
    return /^(?:projeyi|project[iy]i?|projemi) kaydet$|^save (?:the )?project$/.test(s) ? { id: 'proje_kaydet', deger: '' } : null;
  }
  // "oyunun adı yanlış", "oynadığım oyun çok sıkıcı", "the game is too dark" ad degil cumledir: ad diye kaydedilmez
  const NOT_NAME = /^(?:cok|yok|bos|eksik|yanlis|hatali|bilin|gorun|cikm|yaz[ıi]l|degis|neden|niye|hala|too|not|wrong|missing|empty)|(?:iyor|uyor|degil|yanlis|hatali|yok|yazilmis|olmus|wrong|missing)$/;
  function isName(lead, value) {
    if (/[:=]\s*$/.test(lead)) return true;
    const proper = /^[\p{Lu}\d]/u.test(value), says = /ad[ıi]|ismi|name/i.test(lead);
    return (proper || says) && !(proper ? /(?:iyor|uyor|degil|yanlis|hatali)$/ : NOT_NAME).test(fold(value));
  }
  // "oyunun adı Moon Sweepers" / "oynadığım oyun: Minecraft"
  function gameName(text) {
    const m = /^(?:bu\s+)?(?:videodaki\s+|videonun\s+)?(?:oyun(?:un)?\s+(?:ad[ıi]|ismi)|oynad[ıi][ğg][ıi]m[ıi]?z?\s+oyun(?:un\s+ad[ıi])?|(?:the\s+)?game(?:'s)?\s+(?:name\s+)?is|oyun(?=\s*:))[\s:=]+(.{2,60}?)[.!]*$/i.exec(text.trim());
    return m && !ASK.test(fold(m[1])) && isName(m[0].slice(0, m[0].lastIndexOf(m[1])), m[1]) ? { id: 'oyun_adi', deger: m[1].replace(/^(?:bu|şu)\s*:\s*/i, '').trim() } : null;
  }
  // Kapagin resmi / yazisiyla ilgili istek: sozler oldugu gibi istek kutusuna gider ("kapaga patlama ekle gece olsun")
  const WISH = /^(?:\S+ ){0,2}kapa(?:k|g)(?:a|ta|taki|in|i|gin)?\b.*\b(?:ekle|olsun|koy|yap|degistir|cevir|kaldir|sil)$/, SETTING = /\b(?:boyut\S*|buyu\S*|kucu\S*|logo\S*|numara\S*|font\S*|yazi tip\S*|satir\S*|stil\S*|tarz\S*|shorts\S*|kapaklar\S*|kaydet|sec)\b/;
  function wish(text, s) {
    const rest = s.replace(/^.*?kapa(?:k|g)\S*/, '').replace(FILLER, ' ').trim().split(/\s+/);
    return WISH.test(s) && !SETTING.test(s) && !ASK.test(s) && !/\btane\b/.test(s) && rest.length > 1 && !/^\d+$/.test(rest[0]) ? { id: 'kapak_degistir', deger: text.trim() } : null;
  }
  // "Shorts kapağı yap" anahtari: "shortslara kapak yapma", "shorts kapaklarını aç", "5 shorts çıkar kapaksız". Uzun videonun kapagiyla karismaz
  const COVER = 'kapa(?:k|g)(?:i|ini|lar|lari|larini)?', SC_OFF = 'yapma|yapmasin|yapilmasin|cizme|cikarma|uretme|ekleme|koyma|olmasin|istemiyorum|istemem|kapat|kapali olsun|kaldir|gerek yok', SC_ON = 'yap|ciz|ekle|koy|olsun|istiyorum|ac|acik olsun';
  const SC = new RegExp(`\\b${COVER}(?: (?:yapmayi|cizmeyi|yapma ozelligini|yapma ayarini|ozelligini|ayarini))? (?:(${SC_OFF})|(${SC_ON}))\\b`), BARE = /\b(?:kapaksiz|kapak olmadan)\b/;
  const SC_EN = /^(?:please )?(?:(turn off|disable|dont make|do not make|no)|turn on|enable) (?:the )?(?:shorts? (?:covers?|thumbnails?)|(?:covers?|thumbnails?) (?:for|on) (?:the |my )?shorts?)(?: please)?$/;
  // near: ayni mesajin onceki parcasinda Shorts gecti ("5 shorts çıkar, kapak yapma"). Donus: isler ya da null
  function shortsCover(raw, near) {
    const s = fold(String(raw).replace(/['’]/g, '')), en = SC_EN.exec(s), set = (off) => ({ id: 'vr_cover', deger: off ? 'kapat' : 'aç' });
    if (en) return [set(en[1])];
    const m = SC.exec(s), off = m ? !!m[1] : BARE.test(s);
    if (!m && !off || !(/\bshort/.test(s) || near && off)) return null;
    const left = s.replace(m ? m[0] : BARE, ' ').replace(/\s+/g, ' ').trim();
    if (!left.replace(/\bshort\S*/, ' ').replace(FILLER, ' ').replace(/\b(?:da|de|artik|olan|kendi)\b/g, ' ').trim()) return [set(off)];
    const job = off && clause(left);   // "5 shorts çıkar kapak yapma": hem ayar hem is
    return job && job.id === 'shorts_yap' ? [set(true), job] : null;
  }
  // Donus: [{id, deger}] ya da null (model karar versin)
  function parse(text) {
    const s = fold(text), read = root.ACTTSCORE && root.ACTTSCORE.command(text);
    if (read) return [{ id: 'metni_sese', deger: read.text, ses: read.voice, tarz: read.tarz }];
    if (!s || s.length > 160) return null;
    if (STOP.test(s)) return [{ id: 'durdur', deger: '' }];
    if (PAUSE.test(s)) return [{ id: 'duraklat', deger: '' }];
    if (/\?/.test(text)) return null;
    const one = direct(s) || hop(text) || link(text) || gameName(text) || premiere(text) || wish(text, s);
    if (one) return [one];
    let near = false;
    const got = String(text).split(/[,;.\n]+|\s+(?:ve|sonra|ardından|and|then)\s+/i).map((p) => { const c = shortsCover(p, near) || clause(p); near = near || /\bshort/.test(fold(p)); return c; }).filter((x) => x !== null);
    if (!got.length || !got.every(Boolean)) return null;
    const jobs = [].concat(...got), set = (j) => !coreOf(j.id);
    return jobs.filter(set).concat(jobs.filter((j) => !set(j)));   // ayar once: cikarilan Shorts'lara yetissin
  }

  // Model bazen ayar degisikliginin yanina istenmeyen buyuk isi de ekler ("sureyi 45 yap" -> Shorts cikarma): acikca istenmediyse atilir
  const START = /\b(?:baslat|cikar|ciz|uret|hazirla|olustur|yaz|kes|sansurle|bul|start|create|make|cut)/;
  function trim(jobs, query) {
    const big = (j) => coreOf(j.id) && NOUN.some((n) => n[0] === j.id);
    if (!query || jobs.every(big) || !jobs.some(big)) return jobs;
    const parts = String(query).split(/[,;.\n]+|\s+(?:ve|sonra|ardından|and|then)\s+/i);
    return jobs.filter((j) => !big(j) || parts.some((p) => { const c = clause(p), s = fold(p); return (c && c.id === j.id) || (shortsCover(p) || []).some((x) => x.id === j.id) || (NOUN.find((n) => n[0] === j.id)[1].test(s) && START.test(s)); }));
  }

  // ---------- paneldeki ayarlar ----------
  // all_shcover: Shorts sekmesindeki vr_cover'in ana sekmedeki esi, ayar bir kez sunulur
  const SKIP = /^(?:all_go|all_game|all_shcover|th_game|all_stop|all_pause|stop|m(?:stop|report|close)|bstop|viewall|censfilein|th_go|vr_auto|vr_find|oneclick|analyze|subonly|m_go|th_save|th_wishgo|vr_cwishgo|th_wish|vr_cwish|v_channel|ch2_find|ch2_change|th_n|vr_n|m_desc|m_tags|diagsave2|censfind|censapply)$/;
  // Ekranda yan yana duran, tek basina adi belli olmayan ayarlar
  const NAMES = { vr_cl1: 'Birinci satırın yazısı', vr_cl2: 'İkinci satırın yazısı', th_l1: 'Birinci satırın yazısı', th_l2: 'İkinci satırın yazısı', vr_csize: 'Kapak yazısının boyutu', th_size: 'Kapak yazısının boyutu', vr_clogosize: 'Oyun logosunun boyutu', vr_barcol: 'İlerleme çubuğunun rengi', vr_hooktxt: 'Üst başlık metni', vr_hookdur: 'Üst başlığın süresi', vr_hookcol: 'Üst başlığın rengi', vr_endpre: 'Hazır bitiş yazısı', vr_end: 'Bitiş yazısının metni', vr_endsec: 'Bitiş yazısının süresi', vr_endcol: 'Bitiş yazısının rengi', vr_endstyle: 'Bitiş yazısının görünümü', vr_endboxcol: 'Bitiş yazısının kutu rengi', th_owncol: 'Kapak yazısının kendi rengi', th_glowcol: 'Karakter ışığının rengi', th_mark: 'İşaretin şekli', th_mcol: 'İşaretin rengi', th_eppos: 'Bölüm numarasının köşesi', subcolor: 'Altyazı vurgu rengi', subsize: 'Altyazı boyutu', subpreset: 'Altyazı stili', vr_len: 'Shorts klip uzunluğu (süre)' };
  const area = (id, tab) => (/^th_/.test(id) ? 'Kapak' : /^vr_c(?!over|lean)/.test(id) ? 'Shorts kapağı' : /^vr_/.test(id) ? 'Shorts' : tab);
  // Geri alinamayan ya da ayar silen isler once sorulur
  const RISKY = /reset$|^(?:clearcache|extrollback|updateall|updnow|subinstall|zm_clear|rep_cut)$/;
  const stems = (s) => fold(s).split(' ').filter((w) => w.length > 2).map((w) => w.slice(0, 5));
  const line = (it) => `${it.id}: ${it.where ? it.where + ' > ' : ''}${it.name}${it.kind === 'button' ? '' : it.kind === 'check' ? ' (aç / kapat)' : it.options ? ` (${it.options.join(' / ')})` : it.kind === 'num' ? ` (sayı${it.min !== '' ? ` ${it.min}-${it.max}` : ''})` : it.kind === 'color' ? ' (renk adı)' : ' (yazı)'}`;
  // Istekle ilgili ayarlar: ortak kelime sayisina gore
  function related(query, items, max) {
    const q = [...new Set(stems(query))];
    return items.map((it, i) => {
      const own = stems(it.name), at = stems(it.where), all = at.concat(stems((it.options || []).join(' ')));
      return { it, i, p: q.reduce((n, w) => n + (own.some((x) => x.startsWith(w) || w.startsWith(x)) ? 3 : 0) + (at.some((x) => x.startsWith(w) || w.startsWith(x)) ? 2 : all.some((x) => x.startsWith(w) || w.startsWith(x)) ? 1 : 0), 0) };
    }).filter((x) => x.p > 0).sort((a, b) => b.p - a.p || a.i - b.i).slice(0, max || 24).map((x) => x.it);
  }
  const YES = /^(?:ac|acik|evet|on|true|1|isaretle|yes|enable)/, NO = /^(?:kapat|kapali|kaldir|hayir|off|false|0|no|disable)/;
  const COLORS = { beyaz: '#ffffff', siyah: '#000000', kirmizi: '#ff3b30', sari: '#ffd600', altin: '#ffc83d', turuncu: '#ff8a00', yesil: '#2ecc71', mavi: '#2f80ff', turkuaz: '#1fd1d1', lacivert: '#1b2f7a', mor: '#8e44ff', pembe: '#ff4fa3', gri: '#9aa3b2', kahverengi: '#8b5a2b',
    white: '#ffffff', black: '#000000', red: '#ff3b30', yellow: '#ffd600', gold: '#ffc83d', orange: '#ff8a00', green: '#2ecc71', blue: '#2f80ff', purple: '#8e44ff', pink: '#ff4fa3', gray: '#9aa3b2' };
  // Emir cumlesi mi ve paneldeki bir seyden mi soz ediyor: oyleyse "ne istiyor" diye ayrica sorulmaz (1-2 sn kazanc, daha isabetli)
  const LAST = /\b(?:yap|ac|kapat|al|getir|sec|degistir|cevir|ekle|sil|kaydet|bagla|koy|kaldir|cikar|ayarla|buyut|kucult|artir|arttir|azalt|dusur|yukselt|olsun|olmasin|gelsin|gitsin|baslat|durdur|uygula|temizle|isaretle|yerlestir|goster|bul|kes|sansurle|yapsana|acsana|kapatsana|(?:yap|ac|kapat|degistir|ekle|kaldir)(?:ar|er|ir|ur|abilir|ebilir) ?m[iu]s[iu]n)(?: (?:aga|agam|lutfen|bi|artik|hemen|simdi|bana|kapakta|videoda|shortsta))*$/;
  function wants(text, items) {
    const q = [...new Set(stems(text))], hit = (n) => stems(n).some((x) => q.some((w) => x.startsWith(w) || w.startsWith(x)));
    return LAST.test(fold(text)) && !/\b(?:nasil|neden|niye|nicin)\b/.test(fold(text)) && (items.some((it) => hit(it.name)) || NOUN.some((n) => n[1].test(fold(text))));
  }
  // Verilen deger bu ayara uyar mi: {ok, value, text}
  function fit(it, raw) {
    const v = fold(raw), num = parseFloat(String(raw).replace(',', '.').replace(/[^\d.-]/g, ''));
    if (it.kind === 'check') return NO.test(v) ? { ok: true, value: false, text: 'kapalı' } : YES.test(v) ? { ok: true, value: true, text: 'açık' } : { ok: false };
    if (it.options) {
      const f = it.options.map(fold), w = v.split(' ')[0];
      let k = f.indexOf(v);
      if (k < 0 && v) k = f.findIndex((x) => x.startsWith(v) || v.startsWith(x));
      if (k < 0 && !isNaN(num)) k = f.findIndex((x) => parseFloat(x) === num);
      if (k < 0 && w && isNaN(num)) k = f.findIndex((x) => x.split(' ').includes(w));
      return k < 0 ? { ok: false } : { ok: true, value: it.values[k], text: it.options[k] };
    }
    if (it.kind === 'color') {
      const hex = String(raw).match(/#[0-9a-f]{6}/i), name = v.split(' ').find((w) => COLORS[w]);
      return hex || name ? { ok: true, value: (hex ? hex[0] : COLORS[name]).toLowerCase(), text: String(raw).trim() } : { ok: false };
    }
    if (it.kind === 'num') {
      if (isNaN(num)) return { ok: false };
      const lo = it.min === '' ? -Infinity : +it.min, hi = it.max === '' ? Infinity : +it.max, x = Math.min(hi, Math.max(lo, num));
      return { ok: true, value: String(x), text: String(x) };
    }
    return { ok: !!String(raw).trim(), value: String(raw).trim(), text: String(raw).trim() };
  }

  const NOW = ['durdur', 'duraklat', 'sekme_ac'];   // surmekte olan isi beklemez
  const instant = (jobs) => !!jobs && jobs.length > 0 && jobs.every((j) => NOW.indexOf(j.id) >= 0);
  const api = { fold, SKIP, parse, instant, related, line, fit, trim, wants, CORE, coreOf, RISKY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window === 'undefined' || !window.ACF) return;

  // ================= ekran tarafi =================
  const A = window.ACF, $ = (id) => document.getElementById(id), T = (s) => A.T(s);
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const paneOf = (e) => e.closest('.tabpane'), tabOf = (e) => paneOf(e) && document.querySelector(`.tab[data-tab="${paneOf(e).dataset.pane}"]`);
  function labelOf(e) {
    if (e.tagName === 'BUTTON') return clean(e.textContent);
    const own = e.closest('label') || document.querySelector(`label[for="${e.id}"]`), row = e.parentElement;
    if (own) return clean((own.querySelector('b') || own).textContent);
    const near = e.previousElementSibling && e.previousElementSibling.tagName === 'LABEL' ? e.previousElementSibling : row && row.querySelector('label');
    return clean((near && near.textContent) || e.title || e.placeholder);
  }
  function collect() {
    const out = [];
    document.querySelectorAll('.tabpane input[id],.tabpane select[id],.tabpane button[id],.tabpane textarea[id]').forEach((e) => {
      if (SKIP.test(e.id) || e.type === 'file') return;
      const name = (NAMES[e.id] ? T(NAMES[e.id]) : labelOf(e)).slice(0, 60), tab = tabOf(e), group = e.closest('details'), sum = group && group.querySelector('summary');
      if (!name) return;
      const it = { id: e.id, name, where: [tab && area(e.id, clean(tab.textContent)), sum && !/→/.test(sum.textContent) && sum && clean(sum.textContent)].filter(Boolean).join(', ').slice(0, 60) };
      if (e.tagName === 'BUTTON') it.kind = 'button';
      else if (e.tagName === 'SELECT') { it.kind = 'pick'; it.options = [...e.options].map((o) => clean(o.textContent).slice(0, 34)); it.values = [...e.options].map((o) => o.value); }
      else if (e.type === 'checkbox') it.kind = 'check';
      else if (e.type === 'number' || e.type === 'range') Object.assign(it, { kind: 'num', min: e.min, max: e.max });
      else it.kind = e.type === 'color' ? 'color' : 'text';
      out.push(it);
    });
    return out;
  }
  const change = (e) => { e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
  const openTab = (e) => { const t = tabOf(e); if (t && !t.classList.contains('on')) t.click(); };
  // Adet bir kerelik: ayarin kendisi degismez, listede olmayan sayi da (7 gibi) olur
  async function withCount(id, n, max, job) {
    const s = $(id), old = s.value, want = n ? String(Math.max(1, Math.min(max, n))) : old;
    let extra = null;
    if (![...s.options].some((o) => o.value === want)) { extra = document.createElement('option'); extra.value = extra.textContent = want; s.appendChild(extra); }
    s.value = want;
    try { return await job(); } finally { s.value = old; if (extra) extra.remove(); }
  }
  const press = async (id) => {
    const b = $(id);
    openTab(b);
    if (b.disabled) throw new Error(T('Bu düğme şu an kullanılamıyor.'));
    return b.onclick ? b.onclick() : b.click();
  };
  const setText = (id, v) => { const e = $(id); openTab(e); e.value = v; change(e); };
  const DOERS = {
    hepsini_yap: () => press('all_go'),
    kapak_yap: (v) => withCount('th_n', parseInt(v, 10), 10, () => press('th_go')),
    kapak_degistir: (v) => { if (!v) throw new Error(T('Neyin değişeceğini yaz.')); if (!window.ACTHUMB.brief().covers.length) throw new Error(T('Önce kapak yap, sonra değiştirelim.')); setText('th_wish', v); return press('th_wishgo'); },
    kapak_sec: (v) => { const c = document.querySelectorAll('#th_list .thumb')[parseInt(v, 10) - 1]; if (!c) throw new Error(T('O sırada kapak yok.')); openTab(c); c.click(); },
    kapak_kaydet: () => press('th_save'),
    shorts_yap: (v) => withCount('vr_n', parseInt(v, 10), 15, () => press('vr_auto')),
    shorts_bul: (v) => withCount('vr_n', parseInt(v, 10), 15, () => press('vr_find')),
    kes: () => press('oneclick'),
    altyazi: () => press('subonly'),
    sansur: async () => { await press('censfind'); if (!$('censapply').disabled) await press('censapply'); },
    baslik: () => press('m_go'),
    oyun_adi: (v) => { if (!v) throw new Error(T('Oyunun adını yaz.')); return window.ACGAMEASK.say(v); },
    zamana_git: (v) => window.ACPRE.go(v),
    isaret_koy: (v) => window.ACPRE.mark(v),
    sequence_ac: (v) => window.ACPRE.open(v),
    proje_kaydet: () => window.ACPRE.save(),
    videomu_oku: () => window.ACBOT.read(),
    kanal_bagla: async (v) => { if (!v) throw new Error(T('Kanalın adını yaz.')); window.ACSTUDIO.addChannel(true); setText('v_channel', v); return press('ch2_find'); },
    kanal_gec: (v) => window.ACCHANBAR.byName(v),
    metni_sese: (v, j) => { openTab($('tts_go')); return window.ACTTS.say(v, j.ses, j.tarz); },
    sekme_ac: (v) => { const w = fold(v), t = [...document.querySelectorAll('.tab')].find((x) => { const n = fold(x.textContent); return n.includes(w) || w.includes(n.split(' ')[0]); }); if (!w || !t) throw new Error(T('Böyle bir sekme yok.')); t.click(); window.ACBOT.show(false); },
    duraklat: () => { if ($('all_pause').style.display === 'none') throw new Error(T('Duraklatılacak bir iş yok.')); return press('all_pause'); },
    durdur: () => { if (!A.isBusy() && !window.ACSTUDIO.isRunning()) throw new Error(T('Süren bir iş yok.')); ($('all_stop').offsetParent ? $('all_stop') : $('stop')).onclick(); }
  };
  const IDLE_CHECK = 400;
  const idle = async (gone) => { while (A.isBusy() && !gone()) await new Promise((r) => setTimeout(r, IDLE_CHECK)); };
  const nameOf = (j) => { const c = coreOf(j.id), it = c ? null : j.it, v = clean(j.deger); return c ? `${T(c.name)}${c.arg && v ? `: ${v}` : ''}` : it ? (it.kind === 'button' ? it.name : `${it.name}: ${v}`) : j.id; };
  // Modelden ya da parse'tan gelen isler: bilinmeyenler atilir, ad ve risk eklenir
  function prepare(jobs, query) {
    const items = collect();
    return trim(jobs || [], query).slice(0, 8).map((j) => ({ id: String(j.id || ''), deger: j.id === 'metni_sese' ? String(j.deger || '').trim() : clean(j.deger), ses: j.ses, tarz: j.tarz, it: items.find((x) => x.id === j.id) })).filter((j) => coreOf(j.id) || j.it)
      .map((j) => Object.assign(j, { name: nameOf(j), risky: RISKY.test(j.id) }));
  }
  const newLines = (from) => ($('log').innerText || '').slice(from).split('\n').map(clean).filter((x) => /^(?:✔|⚠)/.test(x));
  // Donus: {ok, text}
  async function runOne(j, gone) {
    const c = coreOf(j.id);
    if (c && NOW.indexOf(j.id) < 0 || j.it && j.it.kind === 'button') await idle(gone);
    if (gone()) return { ok: false, text: T('İptal edildi.') };
    if (!A.isBusy()) A.resetCancel();   // onceki isin Durdur'u bu isi 'iptal edildi' gostermesin
    const from = ($('log').innerText || '').length;
    try {
      if (c) await DOERS[j.id](j.deger, j);
      else if (j.it.kind === 'button') await press(j.id);
      else {
        const r = fit(j.it, j.deger), e = $(j.id);
        if (!r.ok) return { ok: false, text: T('Bu değer olmuyor.') + (j.it.options ? ` ${T('Seçenekler')}: ${j.it.options.join(', ')}` : '') };
        if (j.it.kind === 'check') e.checked = r.value; else e.value = r.value;
        change(e);
        return { ok: true, text: j.it.kind === 'check' ? T(r.text) : r.text };
      }
    } catch (e) { return { ok: false, text: e.message }; }
    const said = newLines(from), bad = said.filter((x) => /^⚠/.test(x)), good = said.filter((x) => /^✔/.test(x));
    const stopped = A.isCancelled() && j.id !== 'durdur';
    return { ok: !stopped && !(bad.length && !good.length), text: stopped ? T('İptal edildi.') : (good.length ? good : bad).slice(-1).join('').replace(/^[✔⚠]\s*/, '') };
  }
  window.ACBOTACTS = Object.assign(api, { collect, prepare, runOne });
})(typeof window !== 'undefined' ? window : globalThis);
