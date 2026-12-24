// Metni sese cevir: hazir kadin / erkek sesi (scripts/tts.py). Yazi cumlelere bolunur, her cumle ayri okunur ve listede duzeltilebilir.
(function (root) {
  'use strict';
  const MAX_CHARS = 20000, LONG = 230, SHORT = 14, CHUNK = 300, GAP = 0.32, GAP_PARA = 0.75, STORY = 1.5;   // STORY: hikaye tarzinda sessizlikler bu kat uzun
  // Nokta cumle bitirmez: "Dr. Ali", "vb. seyler", "3. Bölüm", "A. Kaya"
  const ABBR = /(?:^|[\s("'])(?:dr|prof|doç|av|sn|vb|vs|vd|örn|bkz|yy|no|tel|cad|sok|mah|st|mr|mrs|\p{L}|\d{1,2})\.$/iu;
  // Uzun cumle nefes yerinden (virgul, noktali virgul, sonra bosluk) bolunur
  function cutLong(s) {
    if (s.length <= LONG) return [s];
    const near = (re) => { let at = -1; for (const m of s.slice(0, LONG).matchAll(re)) if (m.index > LONG * 0.35) at = m.index + m[0].length; return at; };
    let at = near(/[;:]\s/g);
    if (at < 0) at = near(/,\s/g);
    if (at < 0) at = near(/\s/g);
    if (at < 0) at = LONG;
    return [s.slice(0, at).trim()].concat(cutLong(s.slice(at).trim()));
  }
  // Ayni paragrafin cumleleri birlikte okunur: tek tek okununca ton her cumlede bastan baslayip ziplar, yapay duyulur
  const gather = (list) => list.reduce((l, s) => { const last = l[l.length - 1]; if (last && last.length + s.length < CHUNK) l[l.length - 1] = last + ' ' + s; else l.push(s); return l; }, []);
  // yazi -> [{t, gap}]; gap: cumleden sonraki sessizlik (sn)
  function split(text, story) {
    const out = [];
    for (const para of String(text || '').slice(0, MAX_CHARS).split(/\n+/)) {
      const own = [];
      let cur = '';
      for (const w of para.trim().split(/\s+/)) {
        cur += (cur ? ' ' : '') + w;
        if (/[.!?…]["'”’)]*$/.test(w) && !ABBR.test(cur)) { own.push(cur); cur = ''; }
      }
      if (cur) own.push(cur);
      const joined = own.reduce((l, s) => { const last = l[l.length - 1]; if (last && (last.length < SHORT || s.length < SHORT) && last.length + s.length < LONG) l[l.length - 1] = last + ' ' + s; else l.push(s); return l; }, []);
      const list = gather([].concat(...joined.map(cutLong))).filter((s) => /[\p{L}\d]/u.test(s));
      list.forEach((t, i) => out.push({ t, gap: (i === list.length - 1 ? GAP_PARA : GAP) * (story ? STORY : 1) }));
    }
    return out;
  }
  // Dosya adi: yazinin ilk birkac sozu
  const nameFor = (text) => (String(text).replace(/[^\p{L}\d\s]+/gu, ' ').trim().split(/\s+/).slice(0, 6).join(' ').slice(0, 48).trim() || 'Seslendirme');
  // "bunu kadın sesiyle oku: ..." -> {voice, text}
  function command(text) {
    let tarz = null;
    const told = String(text).trim().replace(/^([^:\n]*?)\s*(hik[aâ]ye|masal|tempolu|hızlı)(?:\s+(?:gibi|tarzında|tarzıyla|modunda|anlatır gibi|bir şekilde|şekilde))?(?=\s)/iu, (a, on, k) => { tarz = /^(?:hik|mas)/i.test(k) ? '_hikaye' : ''; return on; }).trim();
    const m = /^(?:(?:aga|hadi|şunu|bunu|metni|yazıyı|şu metni|bu metni|şu yazıyı|bu yazıyı)\s+)*(?:(kadın|erkek)\s+ses(?:iyle|i ile|ine|e)\s+)?(?:sese\s+(?:çevir|dönüştür)|seslendir|oku)(?:sene|ir misin)?(?:\s*[:\n]\s*([\s\S]*))?$/i.exec(told);
    if (!m) return null;
    const body = (m[2] || '').trim();
    return body || m[1] || /ses/i.test(m[0]) ? { voice: m[1] ? (/^k/i.test(m[1]) ? 'kadin' : 'erkek') : '', text: body, tarz } : null;
  }
  const api = { split, nameFor, command, MAX_CHARS };
  root.ACTTSCORE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  const A = root.ACF, doc = root.document;
  if (!A || !doc || !doc.getElementById('tts_go')) return;
  const fs = require('fs'), path = require('path'), { $, T, log } = A, C = () => root.ACSTUDIOCORE, st = () => root.ACSTUDIO;
  const KEY = 'coliezautocut_tts', FILES = ['voxcpm2-q8.gguf', 'voxcpm2-ses.gguf'];
  const base = () => st().P.tts();
  const ready = () => !!st() && FILES.every((f) => fs.existsSync(path.join(base(), f)));
  let cur = null;   // {dir, id, voice, name, list: [{t, gap, seed, sec, miss, v}], whole}
  let audio = null;

  // ---------- secilen ses ve yazi hatirlanir ----------
  const voice = () => ($('tts_seg').querySelector('.on') || {}).dataset.voice || 'kadin';
  const style = () => ($('tts_style').querySelector('.on') || {}).dataset.style || '';
  const pickStyle = (v) => $('tts_style').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.style === v));
  const sound = () => voice() + style();
  const pickVoice = (v) => $('tts_seg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.voice === v));
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ text: $('tts_text').value, voice: voice(), style: style() })); } catch (e) { /* yer yok */ } };
  try { const o = JSON.parse(localStorage.getItem(KEY)) || {}; $('tts_text').value = String(o.text || ''); if (o.voice === 'erkek') pickVoice('erkek'); if (o.style) pickStyle(o.style); } catch (e) { /* ilk acilis */ }
  const count = () => { const n = split($('tts_text').value).length; $('tts_n').textContent = n ? `${n} ${T('parça okunacak')}` : ''; };
  $('tts_text').addEventListener('input', () => { save(); count(); });
  $('tts_seg').querySelectorAll('button').forEach((b) => { b.onclick = () => { pickVoice(b.dataset.voice); save(); }; });
  $('tts_style').querySelectorAll('button').forEach((b) => { b.onclick = () => { pickStyle(b.dataset.style); save(); }; });

  // ---------- dinleme ----------
  function stopPlay() { if (audio) { audio.pause(); audio = null; } }
  function play(file, v) {
    const same = audio && audio.srcPath === file;
    stopPlay();
    if (same) return;
    audio = new Audio(A.fileUrlOf(file) + '?' + (v || 0));
    audio.srcPath = file;
    const me = audio;
    me.onended = () => { if (audio === me) audio = null; };
    me.play().catch((e) => log('⚠ ' + T('Çalınamadı') + ': ' + e.message));
  }
  $('tts_try').onclick = () => play(path.join(A.extDir(), 'sounds', `ses_${sound()}.wav`));

  // ---------- okutma ----------
  const file = (i) => path.join(cur.dir, `c${i}.wav`);
  // todo: okunacak cumlelerin siralari. Sohbete cevap icin ara verilirse kalanlar sonra surer
  async function read(todo) {
    const me = cur, left = new Set(todo), ara = path.join(me.dir, 'ara');
    while (left.size) {
      const mark = () => left.size + ':' + [...left].filter((i) => me.list[i].read).length, before = mark();
      let paused = false;
      try { fs.unlinkSync(ara); } catch (e) { /* yok */ }
      const input = path.join(me.dir, 'is.json');
      fs.writeFileSync(input, JSON.stringify({ ses: me.voice, cumleler: [...left].map((i) => ({ i, t: me.list[i].t, tohum: me.list[i].seed, okundu: !!me.list[i].read })) }), 'utf8');
      await st().run(st().P.mainPy(), [st().P.script('tts.py'), '--root', base(), '--work', 'work/' + me.id, '--input', input, '--llama', st().P.llama()], null, null, (ev) => {
        const say = C().describe(ev);
        if (say) $('info').textContent = T(say.text);   // durum satiri (gecen sure + Durdur) bunu gosterir
        if (ev.asama === 'ara') paused = true;
        if ((ev.asama !== 'cumle' && ev.asama !== 'dinlendi') || !me.list[ev.i]) return;
        if (ev.asama === 'dinlendi') left.delete(ev.i);
        Object.assign(me.list[ev.i], { sec: ev.sn, miss: ev.fark || 0, read: ev.asama === 'cumle', v: Date.now() });
        me.whole = '';
        if (cur === me) row(ev.i);
      });
      if (A.isCancelled()) throw Object.assign(new Error(T('İptal edildi.')), { cancelled: true });
      if (!paused || before === mark()) break;
    }
  }
  // Okunan cumleleri tek dosya yapar (degisiklik yoksa eldekini verir)
  async function whole() {
    if (cur.whole && fs.existsSync(cur.whole)) return cur.whole;
    const list = cur.list.map((s, i) => ({ f: `c${i}.wav`, bosluk: s.gap, sec: s.sec })).filter((s) => s.sec > 0);
    if (!list.length) throw new Error(T('Önce yazıyı sese çevir.'));
    const plan = path.join(cur.dir, 'liste.json'), out = path.join(cur.dir, `tam${Date.now().toString(36)}.wav`);
    fs.writeFileSync(plan, JSON.stringify(list), 'utf8');
    await st().run(st().P.mainPy(), [st().P.script('tts.py'), '--join', plan, out], null, null);
    if (cur.whole) try { fs.unlinkSync(cur.whole); } catch (e) { /* caliniyor olabilir */ }
    cur.whole = out;
    return out;
  }
  const total = () => cur.list.reduce((n, s) => n + (s.sec ? s.sec + s.gap : 0), 0);
  function needModel() { if (!ready()) throw new Error(T('Ses modeli kurulu değil. Kurulumu çalıştır, gerisi kendiliğinden iner.')); }
  const doubt = () => cur.list.filter((s) => s.miss > 0).length;
  const summary = () => `${T('Ses hazır')}: ${A.ytTime(total())}` + (doubt() ? ` · ${doubt()} ${T('parçayı dinleyip kontrol et (sarı olanlar)')}` : '');

  $('tts_go').onclick = () => A.sourceJob(async () => {
    needModel();
    const text = $('tts_text').value.trim(), list = split(text, !!style());
    if (!list.length) throw new Error(T('Önce okunacak yazıyı yaz.'));
    if (text.length > MAX_CHARS) log('ℹ ' + T('Yazı çok uzun: ilk 20.000 harf okunur, kalanını ayrı çevir.'));
    stopPlay();
    const id = 's' + Date.now().toString(36), dir = path.join(base(), 'work', id);
    fs.mkdirSync(dir, { recursive: true });
    cur = { id, dir, voice: sound(), name: nameFor(text), list: list.map((s) => Object.assign({ seed: 1, sec: 0, miss: 0, v: 0 }, s)), whole: '' };
    draw();
    await read(cur.list.map((s, i) => i));
    if (!cur.list.some((s) => s.sec)) throw new Error(T('Yazı okunamadı. Bir kez daha dene.'));
    log('✔ ' + summary());
    return summary();
  }, 'tts_stat', null, T('Metin sese çevriliyor'), true);

  const again = (i) => A.sourceJob(async () => {
    needModel();
    stopPlay();
    Object.assign(cur.list[i], { seed: cur.list[i].seed + 7, read: false });
    await read([i]);
    return summary();
  }, 'tts_stat', null, T('Parça yeniden okunuyor'), true);

  const act = (fn, title) => A.sourceJob(async () => { if (!cur) throw new Error(T('Önce yazıyı sese çevir.')); return fn(); }, 'tts_stat', null, title, true);
  // Timeline'daki dosyanin ustune yazilmaz: her kayit ayri ad alir
  async function store() {
    const from = await whole(), dir = A.rootDir(T('Seslendirme')), out = path.join(dir, `${cur.name}_${A.stamp()}.wav`);
    fs.copyFileSync(from, out);
    return out;
  }
  $('tts_all').onclick = () => act(async () => { const f = await whole(); play(f, cur.id); return summary(); }, T('Ses hazırlanıyor'));
  $('tts_save').onclick = () => act(async () => { const f = await store(); log(`✔ ${T('Ses kaydedildi')}: ${f}`); return `${T('Ses kaydedildi')}: ${path.basename(f)}`; }, T('Ses kaydediliyor'));
  $('tts_put').onclick = () => act(async () => {
    const info = JSON.parse(String(await A.evalJSX('toolSeqInfo()')));
    if (info.error) throw new Error(T(info.error));
    const f = await store(), r = String(await A.evalJSXTimeout('toolPlace(' + JSON.stringify({ seqId: info.seqId, path: f, kind: 'audio', dur: total() }) + ')', 600000)).split('|');
    if (r[0] !== 'OK') throw new Error(T(r.slice(1).join('|')));
    log(`✔ ${T('Ses timeline\'a eklendi')}: ${r[1]}`);
    return `${T('Ses timeline\'a eklendi')}: ${r[1]}`;
  }, T('Ekleniyor'));

  // ---------- cumle listesi ----------
  function row(i) {
    const s = cur.list[i], box = $('tts_list'), old = box.children[i], r = doc.createElement('div');
    r.className = 'trow' + (s.miss > 0 ? ' doubt' : '');
    const b = (text, title, fn, off) => { const e = doc.createElement('button'); e.textContent = text; e.title = title; e.disabled = !!off; e.onclick = fn; return e; };
    const inp = doc.createElement('textarea');
    inp.rows = 2; inp.value = s.t; inp.title = s.miss > 0 ? T('Tam anlaşılmadı: dinle, gerekirse sözcüğü okunduğu gibi yaz') : s.t;
    inp.oninput = () => { s.t = inp.value; };
    r.appendChild(b(T('Dinle'), T('Parçayı dinle'), () => play(file(i), s.v), !s.sec));
    r.appendChild(inp);
    r.appendChild(b(T('Yeniden oku'), T('Değiştirdiğin ya da beğenmediğin parçayı yeniden okutur'), () => again(i), !s.sec));
    if (old) box.replaceChild(r, old); else box.appendChild(r);
  }
  function draw() {
    $('tts_list').textContent = '';
    cur.list.forEach((s, i) => row(i));
    $('tts_acts').style.display = 'flex';
  }
  count();
  root.ACTTS = {
    ready,
    // sohbetten: yazi verilmisse hemen okunur, yoksa arac acilir
    say(text, v, tarz) {
      if (v) pickVoice(v);
      if (tarz != null) pickStyle(tarz);
      $('tl_tts').open = true;
      if (!text) { $('tts_text').focus(); if (!$('tts_text').value.trim()) return null; } else { $('tts_text').value = text; count(); }
      save();
      return $('tts_go').onclick();
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
