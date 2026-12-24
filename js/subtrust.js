// Altyaziya girecek sozun son kapisi: kisinin SOYLEMEDIGI soz yazilmaz. Ses tanima anlamadigi yerde sozcuk uydurur
// ('can' yerine 'cami', nefes yerine 'Allah'). Olculdu (gercek kayit): uydurulan sozun guveni dusuktur ve ikinci dinleyiste
// ayni yerde cikmaz; gercekten soylenen soz dusuk guvenli de olsa iki dinleyiste de cikar.
(function (root) {
  'use strict';
  const SURE = 0.6, NEAR_KEEP = 0.4, NEAR = 0.5, SAME = 0.75, SAME_LEN = 5, AGREE = 0.12, TIME = 1.0;   // iki dinleyisli
  const ALONE = 0.1, SILENT = 0.35;                       // tek dinleyis; ikinci dinleyis o yeri tumden atlamis
  const SACRED_LOW = 0.45, SACRED_TOP = 0.6, SACRED_ALONE = 0.75;
  // Dini sozler: yanlis yazilirsa kisinin basini agritir, o yuzden daha siki kanit istenir
  const SACRED = /^(v?allah|valla|billah|tallah|eyvallah|in[sş]allah|ma[sş]allah|bismillah|elhamd|estağfur|tövbe|yarab|rabb[iı]|resul|peygamber|hazreti|kur['’]?an(ı|da|dan|a|ın)?$|cami(?!a)|mescit|ezan|namaz|imam|cuma(ya|da)?$|secde|abdest|oruç|ramazan|kabe|haram$|helal|günah|cennet|cehennem|şeytan|melek(ler)?$|hristiyan|kilise|papaz|haç$|isa$|musa$|muhammed|tanrı|ayet|sure(si)?$|mübarek|kafir|gavur|müslüman)/;
  const low = (t) => String(t || '').toLocaleLowerCase('tr').replace(/â/g, 'a').replace(/î/g, 'i').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  const sacred = (t) => String(t || '').split(/\s+/).some((w) => SACRED.test(low(w)));
  // Karsilastirma anahtari: uzatma ('yaaa'), agiz ('geliyor' / 'geliyo', 'bir' / 'bi') farki sayilmaz
  function key(t) {
    const s = low(t).replace(/['’]/g, '').replace(/(.)\1+/gu, '$1').replace(/yor(?=$|u|s|l)/g, 'yo');
    return s === 'bir' ? 'bi' : s;
  }
  function like(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row = next;
    }
    return 1 - row[b.length] / Math.max(1, a.length, b.length);
  }
  const conf = (w) => (w.p === undefined ? 1 : w.p);
  // w: {text, p, ms, me}. second: [{w, p, s, e}] (medya zamani) | null (ikinci dinleyis yok)
  function believable(w, second) {
    const p = conf(w), holy = sacred(w.text);
    if (w.sure || w.fixed) return true;                                    // kisinin sozlugu, sesten dogrulanmis Ingilizce
    if (!second) return p >= (holy ? SACRED_ALONE : ALONE);
    const k = key(w.text), close = second.filter((x) => Math.abs(x.s - w.ms) < TIME);
    if (!k) return true;                                                   // yalnizca noktalama
    const same = close.filter((x) => { const o = key(x.w); return o === k || (Math.min(o.length, k.length) >= SAME_LEN && like(o, k) >= SAME); });
    const q = same.length ? Math.max(...same.map(conf)) : 0;
    if (holy) return same.some((x) => sacred(x.w)) && Math.min(p, q) >= SACRED_LOW && Math.max(p, q) >= SACRED_TOP;
    if (p >= SURE || (q && Math.max(p, q) >= AGREE)) return true;
    if (!close.length) return p >= SILENT;
    return p >= NEAR_KEEP && close.some((x) => like(key(x.w), k) >= NEAR);
  }
  // Kesmeyle baslayan parca ("N" + "'apın", "4" + "'ün") onceki sozun devamidir: ikisi birlikte kalir ya da gider
  function trusted(words, second) {
    const ok = words.map((w) => believable(w, second)), tail = words.map((w, i) => i > 0 && /^['’]/.test(String(w.text)));
    for (let i = words.length - 1; i > 0; i--) if (tail[i] && ok[i] && !sacred(words[i - 1].text)) ok[i - 1] = true;
    for (let i = 1; i < words.length; i++) if (tail[i]) ok[i] = ok[i - 1];
    return words.filter((w, i) => ok[i]);
  }

  // ---------- Ingilizce soz ----------
  // Emin olunmayan ardisik sozler: bunlarin dili sese sorulur (scripts/fw_transcribe.py english)
  const RUN_GAP = 0.4, RUN_MIN = 0.7, RUN_WORDS = 2;
  function softRuns(words) {
    const out = [];
    let cur = [];
    const close = () => { if (cur.length >= RUN_WORDS && cur[cur.length - 1].me - cur[0].ms >= RUN_MIN) out.push([cur[0].ms, cur[cur.length - 1].me]); cur = []; };
    for (const w of words) {
      if (conf(w) >= SURE || w.fixed) { close(); continue; }
      if (cur.length && w.ms - cur[cur.length - 1].me > RUN_GAP) close();
      cur.push(w);
    }
    close();
    return out;
  }
  // en: [{a, b, words: [{w, s, e, p}]}] -> o araliktaki sozlerin yerine Ingilizcesi (ayni sure icinde). bad: kufur mu (sansur degismez)
  function putEnglish(words, en, bad) {
    return (en || []).reduce((list, r) => {
      const at = list.map((w, i) => ((w.ms + w.me) / 2 >= r.a - 0.05 && (w.ms + w.me) / 2 <= r.b + 0.05 ? i : -1)).filter((i) => i >= 0);
      if (!at.length || !r.words.length) return list;
      const i0 = at[0], old = list.slice(i0, at[at.length - 1] + 1), a = old[0], z = old[old.length - 1], n = r.words.length;
      if (bad(old.map((w) => w.text).join(' ')) || old.some((w) => w.fixed)) return list;
      const on = (x, y, k) => x + ((y - x) * k) / n;
      const neu = r.words.map((w, k) => Object.assign({}, a, { text: w.w, p: w.p, sure: true, s: on(a.s, z.e, k), e: on(a.s, z.e, k + 1), ms: on(a.ms, z.me, k), me: on(a.ms, z.me, k + 1) }));
      return list.slice(0, i0).concat(neu, list.slice(i0 + old.length));
    }, words);
  }
  // Turkce okunusuyla yazilmis Ingilizce sozler (Turkcede boyle kelime yok): dogru yazilisi
  const SPOKEN = { nays: 'nice', gud: 'good', geym: 'game', hedşot: 'headshot', hetşot: 'headshot', headşot: 'headshot', letsgo: "let's go", ledsgo: "let's go", sori: 'sorry', tenkyu: 'thank you', tenkyuu: 'thank you', senkyu: 'thank you',
    pliz: 'please', helo: 'hello', gayz: 'guys', gays: 'guys', bradır: 'brother', brader: 'brother', apgreyd: 'upgrade', upgreyd: 'upgrade', apgreyt: 'upgrade', seyv: 'save', loding: 'loading', leving: 'leaving', mayngıraft: 'Minecraft', maynkraft: 'Minecraft', stim: 'Steam', diskort: 'Discord', insitagram: 'Instagram' };
  // Turkcesi yanlis yazilan sozler ve bitisik yazilan soru eki ("görürmüsün")
  const TURKISH = { santranç: 'satranç', yanlız: 'yalnız', herkez: 'herkes', şöför: 'şoför', süpriz: 'sürpriz', orjinal: 'orijinal', birşey: 'bir şey', hiçbirşey: 'hiçbir şey', herşey: 'her şey', herşeyi: 'her şeyi', birşeyler: 'bir şeyler', olurmu: 'olur mu' };
  const ASK = /^(\p{L}*(?:[ıiuüae]r|yor|m[ıiuü]ş))(m[ıiuü]s[ıiuü]n(?:[ıiuü]z)?)$|^(\p{L}*yor|var|yok|değil)(m[ıiuü])$/iu;
  function turkish(word) {
    const m = String(word).match(/^([^\p{L}]*)(\p{L}+)([^\p{L}]*)$/u);
    if (!m) return String(word);
    const to = TURKISH[m[2].toLocaleLowerCase('tr')], q = m[2].match(ASK);
    if (to) return m[1] + (/^\p{Lu}/u.test(m[2]) ? to[0].toLocaleUpperCase('tr') + to.slice(1) : to) + m[3];
    return q ? m[1] + (q[1] || q[3]) + ' ' + (q[2] || q[4]) + m[3] : String(word);
  }
  function spelled(word) {
    const t = turkish(word);
    if (t !== String(word)) return t;
    const m = String(word).match(/^([^\p{L}]*)([\p{L}]+)(['’]?)(\p{L}*)([^\p{L}]*)$/u), to = m && SPOKEN[m[2].toLocaleLowerCase('tr')];
    if (!to) return String(word);
    const up = /^\p{Lu}/u.test(m[2]) ? to[0].toUpperCase() + to.slice(1) : to;
    return m[1] + up + (m[4] ? "'" + m[4] : '') + m[5];
  }

  const api = { trusted, believable, sacred, key, softRuns, putEnglish, spelled };
  root.ACTRUST = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
