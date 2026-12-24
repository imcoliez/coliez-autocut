// Kapak resmi cizdirme: kareyi scripts/paint.py'ye verir, biten resmi ve karakterin kalibini tek tek geri getirir.
// Kurulu degilse ya da hata verirse hicbir sey bozulmaz: kapak videodaki kareyle kalir.
(function () {
  'use strict';
  const A = window.ACF, CS = window.ACCOVERSTYLE, SC = window.ACSCENETEXT;
  if (!A || !CS || !SC) return;
  const fs = require('fs'), path = require('path');
  const { T, log } = A, SJ = window.ACSUBJECT;
  const STUDIO = () => window.ACSTUDIO;   // bu dosyadan sonra yuklenir
  const FILES = ['bin/sd-cli.exe', 'models/flux2-klein-4b-Q4_K_M.gguf', 'models/qwen3-4b-Q4_K_M.gguf', 'models/flux2-vae.safetensors'];
  const WIDE = [896, 512], TALL = [576, 1024], REF_LONG = 896, FLAT = 7;
  const TALL_SPOT = [1, 2, 2, 1, 1, 3, 3];   // istekteki yer (ust, sol, sag, sol ust, sag ust, sol alt, sag alt) -> Shorts yerleri
  const root = () => STUDIO().P.paint();
  const ready = () => !!STUDIO() && FILES.every((f) => fs.existsSync(path.join(root(), f)));
  const stopped = () => !!(A.isCancelled && A.isCancelled() && A.isBusy());   // bitmis eski isin 'durdur'u yeni isi durdurmaz
  const seedOf = () => 1 + Math.floor(Math.random() * 1e6);

  const loadImg = (file) => new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im); im.onerror = () => rej(new Error(T('Görsel açılamadı: ') + path.basename(file)));
    im.src = A.fileUrlOf(file) + '?' + Date.now();
  });
  // Dosya silinince de kalsin diye tuvale alinir
  async function keep(file) {
    const im = await loadImg(file), c = document.createElement('canvas');
    c.width = im.naturalWidth; c.height = im.naturalHeight;
    c.getContext('2d').drawImage(im, 0, 0);
    return c;
  }
  // Tek renk / bos resim (surucu hatasi) kapaga konmaz
  function isFlat(img) {
    const c = document.createElement('canvas'), n = 32;
    c.width = c.height = n;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data;
    let s = 0, q = 0;
    for (let i = 0; i < d.length; i += 4) { const y = (d[i] + d[i + 1] + d[i + 2]) / 3; s += y; q += y * y; }
    s /= n * n;
    return Math.sqrt(Math.max(0, q / (n * n) - s * s)) < FLAT;
  }
  const writeJpg = (c, file) => { const u = c.toDataURL('image/jpeg', 0.95); fs.writeFileSync(file, Buffer.from(u.slice(u.indexOf(',') + 1), 'base64')); };
  // Karakter bulunduysa ona yakinlasir; yoksa karenin ortasindan kirpar: oyunun kenarlardaki gostergeleri disarida kalir
  const found = new WeakMap();   // kare -> {part, colors}: ayni kare yeniden cizilince karakter bir daha aranmaz
  const SCENE_ZOOM = 1.42;       // karaktersiz sahne: alttaki alet simgeleri, ustteki pusula kirpilir (oyunlarin gostergeleri kenardadir)
  function writeRef(img, file, size, zoom, look) {
    const k = REF_LONG / Math.max(...size), W = Math.round(size[0] * k), H = Math.round(size[1] * k), c = document.createElement('canvas');
    c.width = W; c.height = H;
    const near = look && zoom < SCENE_ZOOM ? SCENE_ZOOM : zoom, fit = Math.min(img.width / W, img.height / H) / near, sw = W * fit, sh = H * fit;
    const g = c.getContext('2d'), own = look && found.get(img), box = own ? SJ.crop(own.part, img.width, img.height, W / H, look) : null;
    g.imageSmoothingQuality = 'high';
    if (box) g.drawImage(img, box.x, box.y, box.w, box.h, 0, 0, W, H);
    else g.drawImage(img, (img.width - sw) / 2, (img.height - sh) * 0.42, sw, sh, 0, 0, W, H);
    writeJpg(c, file);
    return !!box;
  }
  const wipe = (dir) => { try { for (const f of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, f)); fs.rmdirSync(dir); } catch (e) { /* sonraki temizlikte */ } };

  // ---------- karede gercekten insan var mi ----------
  const seesPeople = () => { try { return fs.existsSync(path.join(root(), 'models', 'yolox_s.onnx')); } catch (e) { return false; } };
  // files -> her dosya icin [{x,y,w,h,p}] ya da null (bakilamadi: insan var denmez)
  async function people(files) {
    const none = files.map(() => null), model = path.join(root(), 'models', 'yolox_s.onnx');
    if (!files.length || !fs.existsSync(model)) return none;
    const inp = path.join(path.dirname(files[0]), `kisi_${path.basename(files[0], path.extname(files[0]))}.json`);
    try {
      fs.writeFileSync(inp, JSON.stringify({ files }), 'utf8');
      const r = await A.runProc(STUDIO().P.mainPy(), ['-X', 'utf8', '-I', STUDIO().P.script('people.py'), '--input', inp, '--model', model], { timeout: 60000 + files.length * 3000, keep: 4000 + files.length * 1500 });
      for (const ln of r.text.split(/\r?\n/)) if (ln.startsWith('KISI {')) { const v = JSON.parse(ln.slice(5)); if (v.i in none) none[v.i] = v.people; }
    } catch (e) { /* bakilamadi: sahne oldugu gibi cizilir */ }
    return none;
  }

  // ---------- karakteri bulma ----------
  const FIND_LONG = 384, GRID = 96, BODY = 160;
  // frames: [{img, face}]; sonuc found'a yazilir. Bulunamazsa sahne oldugu gibi kullanilir
  async function locate(frames, statId) {
    const all = frames.filter((f, i) => !found.has(f.img) && frames.findIndex((x) => x.img === f.img) === i);
    if (!all.length || !ready()) return;
    const look = path.join(root(), 'work', 'ara' + Date.now().toString(36)), who = new Map();
    active.add(path.basename(look));
    try {
      fs.mkdirSync(look, { recursive: true });
      const files = all.map((f, i) => { const k = path.join(look, `k${i}.jpg`); writeRef(f.img, k, [f.img.width, f.img.height], 1); return k; });
      (await people(files)).forEach((p, i) => who.set(all[i].img, SJ.bigPeople(p)));
    } catch (e) { log('⚠ ' + e.message); } finally { active.delete(path.basename(look)); wipe(look); }   // bakilamadi: sahne oldugu gibi cizilir
    if (stopped()) throw Object.assign(new Error(T('İptal edildi.')), { cancelled: true });   // yarim kalan arama 'kimse yok' sayilmaz, cizime gecilmez
    // insan olmayan kare: yalnizca sahne. Kalip cizdirilmez (hem uydurma olmaz hem zaman kazanilir)
    all.forEach((f) => { if (!(who.get(f.img) || []).length) found.set(f.img, { part: null, bald: false, empty: true, colors: null }); });
    let list = all.filter((f) => (who.get(f.img) || []).length);
    if (!list.length) return;
    const tall = list[0].img.height > list[0].img.width, size = tall ? [224, FIND_LONG] : [FIND_LONG, 224];
    const search = () => session(size, 'karakter', T('Karakterin aranıyor'), { statId }, (dir) => list.map((f, i) => {
      writeRef(f.img, path.join(dir, `r${i}.jpg`), size, 1);
      return { ref: `r${i}.jpg`, find: true, seed: 3, out: `o${i}.png` };
    }), async (dir, i) => {
      const img = list[i].img, gw = tall ? Math.round(GRID * 0.56) : GRID, gh = tall ? GRID : Math.round(GRID * 0.56), read = (im) => { const c = document.createElement('canvas'); c.width = gw; c.height = gh; const g = c.getContext('2d'); g.drawImage(im, 0, 0, gw, gh); return g.getImageData(0, 0, gw, gh).data; };
      const m = read(await keep(path.join(dir, `o${i}.png`))), raw = new Float32Array(gw * gh);
      for (let k = 0; k < raw.length; k++) raw[k] = m[k * 4 + 1] - Math.max(m[k * 4], m[k * 4 + 2]) > 60 ? 0 : 1;
      const real = who.get(img), face = list[i].face, at = face && { x: face.x + face.w / 2, y: face.y + face.h / 2 };
      const part = SJ.main(SJ.onlyPeople(raw, gw, gh, real), gw, gh, at) || SJ.main(SJ.boxGrid(gw, gh, real[0]), gw, gh, at), on = new Uint8Array(gw * gh);
      if (part) for (const k of part.cells) on[k] = 1;
      // kiyafet: bas (ust ucte bir) sayilmaz; arkadan sac, onden yuz gorunur ve ayni kisi farkli cikar
      const neck = part ? (part.box.y0 + (part.box.y1 - part.box.y0) * 0.33) * gh : 0;
      let bald = false;
      if (part && !face) {
        const b = part.box, bw = (b.x1 - b.x0) * img.width, bh = (b.y1 - b.y0) * img.height, H = BODY, W = Math.max(8, Math.round(H * bw / bh)), c = document.createElement('canvas');
        c.width = W; c.height = H;
        const g = c.getContext('2d');
        g.drawImage(img, b.x0 * img.width, b.y0 * img.height, bw, bh, 0, 0, W, H);
        bald = SJ.bareHead(g.getImageData(0, 0, W, H).data, W, H, (x, y) => on[Math.min(gh - 1, Math.floor((b.y0 + (b.y1 - b.y0) * y / H) * gh)) * gw + Math.min(gw - 1, Math.floor((b.x0 + (b.x1 - b.x0) * x / W) * gw))]);
      }
      found.set(img, { part, bald, empty: !part, colors: part ? SJ.colors(read(img), (k) => (k >= neck * gw ? on[k] : 0)) : null });
    });
    do {   // sohbete cevap icin ara verildiyse kalan karelerde aramaya devam edilir
      paused = false;
      await search();
      list = list.filter((f) => !found.has(f.img));
    } while (paused && list.length);
  }

  // items: [{img, look, wish, seed, zoom}]; o: {game, tall, statId, barId, onDone(i, resim, karakterResmi)}. Donus: cizilen adet
  // Cizilemeyen kapak bir kez daha, baska bir tohumla denenir (yapay zeka hic calismadiysa denenmez)
  async function paint(items, o) {
    if (!items.length || !ready()) return 0;
    const plain = items.filter((it) => !it.wish && it.look);
    if (plain.length) await locate(plain, o.statId);
    let tried = 0;   // yapay zekanin verdigi resim (begenilmeyip atilanlar dahil)
    const done = new Set(), pass = async (idx, fresh) => { tried += await paintOnce(idx.map((i) => (fresh ? Object.assign({}, items[i], { seed: seedOf() }) : items[i])),
      Object.assign({}, o, { onDone: (k, pic, mask) => { done.add(idx[k]); o.onDone(idx[k], pic, mask); } })); };
    const rest = () => items.map((x, i) => i).filter((i) => !done.has(i));
    paused = false;
    await pass(rest(), false);
    while (paused && rest().length) { paused = false; await pass(rest(), false); }   // sohbete cevap icin ara verildi, kaldigi yerden surer
    if (rest().length && tried) do { paused = false; await pass(rest(), true); } while (paused && rest().length);
    if (done.size && done.size < items.length) log('ℹ ' + T('Bazı kapaklar çizilemedi, onlarda videodaki kare kullanıldı.'));
    return done.size;
  }
  let paused = false;
  const active = new Set();   // suren cizimlerin klasorleri: ayni anda baslayan ikinci is onlari silmez
  // Bir cizim isi: klasor acilir, girdi yazilir, biten her resim onReady(dir, i) ile hemen kullanilir, klasor silinir
  async function session(size, stage, label, o, make, onReady) {
    const base = root(), work = path.join(base, 'work'), id = 'k' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), dir = path.join(work, id), waits = [];
    active.add(id);
    try {
      fs.mkdirSync(dir, { recursive: true });
      for (const d of fs.readdirSync(work)) if (!active.has(d)) wipe(path.join(work, d)); // yarida kesilen isten kalanlar
      const input = path.join(dir, 'is.json');
      fs.writeFileSync(input, JSON.stringify({ game: o.game || '', w: size[0], h: size[1], items: make(dir) }), 'utf8');
      await STUDIO().run(STUDIO().P.mainPy(), [STUDIO().P.script('paint.py'), '--root', base, '--work', 'work/' + id, '--input', input, '--llama', STUDIO().P.llama()], o.statId || null, o.barId || null,
        (ev) => {
          if (ev.asama === 'ara') paused = true;
          if (ev.asama !== stage) return;
          const e = document.getElementById('info');
          if (e) e.textContent = `${label} ${ev.sira}/${ev.toplam}`;
          if (ev.sira > 0) waits.push(onReady(dir, ev.sira - 1).catch((x) => log('⚠ ' + x.message)));
        });
    } catch (e) {
      if (e.cancelled || stopped()) throw e;
      log('⚠ ' + T('Kapak yapay zekâsı çalışmadı, videodaki kareler kullanılıyor: ') + e.message);
    } finally { await Promise.all(waits); active.delete(id); wipe(dir); }   // yarida kalsa da biten son resim kaybolmaz
  }
  const nobody = (it) => !it.wish && !!found.get(it.img) && found.get(it.img).empty;
  async function paintOnce(items, o) {
    const size = o.tall ? TALL : WIDE;
    let got = 0;
    await session(size, 'kapak_resmi', T('Kapaklar yapay zekâyla çiziliyor'), o, (dir) => items.map((it, i) => {
const near = writeRef(it.img, path.join(dir, `r${i}.jpg`), size, it.zoom || (it.wish ? 1 : CS.zoomOf(it.look)), it.wish ? '' : it.look);
      if (near) writeRef(it.img, path.join(dir, `s${i}.jpg`), size, 1);   // karaktere yakinlasinca cevreyi de gosterir
      return { ref: `r${i}.jpg`, place: near ? `s${i}.jpg` : '', look: it.look, wish: it.wish || '', empty: !!found.get(it.img) && found.get(it.img).empty, bald: !!found.get(it.img) && !!found.get(it.img).bald, seed: it.seed || seedOf(), out: `o${i}.png`, mask: nobody(it) ? '' : `m${i}.png` };
    }), async (dir, i) => {
      got++;
      const pic = await keep(path.join(dir, `o${i}.png`));
      if (isFlat(pic)) return;
      // kimsenin olmadigi sahneye yapay zeka adam eklediyse o resim atilir: baska tohumla yeniden cizilir, yine olmazsa videodaki kare kalir
      if (nobody(items[i]) && SJ.bigPeople((await people([path.join(dir, `o${i}.png`)]))[0]).length) return;
      let mask = null;
      try { mask = await keep(path.join(dir, `m${i}.png`)); } catch (e) { /* karaktersiz: yazi onde kalir */ }
      o.onDone(i, pic, mask);
    });
    return got;
  }

  // Duz Turkce istek -> {resim, yazi, fx, yer}. Yazi modeli yoksa istek oldugu gibi resme gider
  async function understand(wish, text) {
    const plain = { resim: wish, yazi: null, fx: '', yer: -1 };
    if (!STUDIO().P.llama() || !STUDIO().P.llm()) return plain;
    const dir = path.join(A.outDir(), 'kapak_yazi'), id = Date.now().toString(36), inp = path.join(dir, `dilek_${id}.json`), out = path.join(dir, `dilek_${id}_sonuc.json`);
    fs.mkdirSync(dir, { recursive: true });
    try { fs.unlinkSync(out); } catch (e) { /* yok */ }
    fs.writeFileSync(inp, JSON.stringify({ wish, text }), 'utf8');
    await STUDIO().run(STUDIO().P.mainPy(), [STUDIO().P.script('cover_wish.py'), '--input', inp, '--out', out, '--llama', STUDIO().P.llama(), '--model', STUDIO().P.llm()], null, null);
    return Object.assign(plain, JSON.parse(fs.readFileSync(out, 'utf8')));
  }

  // ---------- secili kapagin duzenleme satirlari (uzun video ve Shorts ayni kodu kullanir) ----------
  // p: kimliklerin basi; h: {cur() -> kapak, redraw(kapak), save(kapak), game(), tall, video(), stat}
  const PICKS = 'coliez_coverstyle';
  const picks = () => CS.parse(localStorage.getItem(PICKS));
  const editors = [];
  function learn(video, d, game) {
    localStorage.setItem(PICKS, JSON.stringify(CS.record(picks(), video, { look: d.look, fx: d.fx, game, spot: d.wide ? d.spot : undefined })));
    paintSummary(game);
  }
  function paintSummary(game) {
    const e = document.getElementById('th_taste'), s = CS.summary(picks(), game);
    if (e) e.textContent = s ? `${T('Öğrendiği tarzın')}: ${T(CS.nameOf(CS.LOOKS, s.look))} + ${T(CS.nameOf(CS.FXS, s.fx))} (${s.n} ${T('seçim')})` : T('Henüz tarzını öğrenmedi: beğendiğin kapağa tıkla.');
  }
  const fill = (sel, list) => { sel.textContent = ''; for (const [v, t] of list) { const o = document.createElement('option'); o.value = v; o.textContent = T(t); sel.appendChild(o); } };
  let drawing = false;   // iki duzenleyici (uzun video, Shorts) ayni anda cizdirmez
  function editor(p, h) {
    const $ = (n) => document.getElementById(p + n), look = $('look'), fx = $('fx'), wish = $('wish');
    if (!look) return { sync() {}, grab: () => '', part() {} };
    fill(look, [[CS.RAW, 'Videodaki kare']].concat(CS.LOOKS)); fill(fx, CS.FXS);
    const all = [look, fx, wish, $('wishgo'), $('redraw'), $('undo')];
    let busy = false;
    const parts = window.ACCOVERPARTS.ui($('parts'), h, CS.FXS);
    const stat = (t, cls) => { const e = $('aistat'); e.className = 'jobstat' + (cls ? ' ' + cls : ''); e.textContent = t; };
    const sync = () => {
      const d = h.cur();
      if (!d) return;
      look.value = d.pic ? d.look : CS.RAW; fx.value = d.fx;
      all.forEach((e) => { e.disabled = busy; });
      parts.show();
      if (!busy) { $('undo').disabled = !(d.past && d.past.length); $('redraw').disabled = !ready(); }
    };
    const push = (d) => { d.past = (d.past || []).concat({ pic: d.pic, mask: d.mask, look: d.look }).slice(-6); };
    // tek kapagi cizdirir; wish verilirse elde olan resmi degistirir
    async function one(d, o) {
      if (A.isBusy() || drawing) return stat(T('Önce çalışan iş bitsin.'), 'err');
      if (!ready()) return stat(T('Kapak yapay zekâsı kurulu değil. Kurulumu çalıştır.'), 'err');
      busy = drawing = true; sync(); stat(T('Çiziliyor, yaklaşık yarım dakika sürer.'));
      try {
        const frame = d.frame, src = o.wish && d.pic ? d.pic : frame, n = await paint([{ img: src, look: o.look || d.look, wish: o.wish, zoom: o.wish && !d.pic ? CS.zoomOf(d.look) : undefined }], { game: h.game(), tall: h.tall,
          onDone: (i, pic, mask) => { if (d.frame !== frame) return; push(d); Object.assign(d, { pic, mask, look: o.look || d.look, subject: undefined, grade: null }); h.redraw(d); h.save(d); } });
        stat(n ? '✔ ' + T('Kapak yenilendi') : T('Çizilemedi, kapak olduğu gibi kaldı.'), n ? 'ok' : 'err');
        if (A.playDone) A.playDone(!!n);
        return n;
      } catch (e) { stat(e.message, 'err'); if (A.playDone) A.playDone(false); } finally { busy = drawing = false; sync(); }
    }
    fx.onchange = () => { const d = h.cur(); if (!d) return; d.fx = fx.value; h.redraw(d); h.save(d); learn(h.video(), d, h.game()); };
    look.onchange = async () => {
      const d = h.cur(), v = look.value;
      if (!d) return;
      if (v === CS.RAW) { if (d.pic) push(d); Object.assign(d, { pic: null, mask: null, subject: undefined, grade: null }); h.redraw(d); h.save(d); sync(); return; }
      const video = h.video(), game = h.game();   // cizim surerken baska video acilabilir
      if (await one(d, { look: v })) learn(video, d, game); else sync();
    };
    $('redraw').onclick = () => { const d = h.cur(); if (d) one(d, { look: d.look }); };
    $('undo').onclick = () => {
      const d = h.cur(), last = d && d.past && d.past[d.past.length - 1];
      if (!last) return;
      d.past = d.past.slice(0, -1);
      Object.assign(d, last, { subject: undefined, grade: null }); h.redraw(d); h.save(d); sync();
    };
    $('wishgo').onclick = async () => {
      const d = h.cur(), w = wish.value.trim();
      if (!d || busy) return;
      if (!w) return stat(T('Önce ne istediğini yaz.'), 'err');
      if (A.isBusy()) return stat(T('Önce çalışan iş bitsin.'), 'err');
      busy = true; sync(); stat(T('İsteğin okunuyor'));
      let r;
      try { r = await understand(w, d.text.filter(Boolean).join(' ')); } catch (e) { stat(e.message, 'err'); return; } finally { busy = false; sync(); }
      if (r.yazi) { d.text = r.yazi.slice(0, 2); if (h.cur() === d) h.texts(d); }
      if (r.fx && CS.okFx(r.fx)) d.fx = r.fx;
      if (r.yer >= 0) { d.spot = h.tall ? TALL_SPOT[r.yer] : r.yer; d.tOff = { x: 0, y: 0 }; window.ACCOVERPARTS.unmove(d); }
      h.redraw(d); h.save(d); sync();
      if (r.resim) await one(d, { wish: r.resim }); else stat(r.yazi || r.fx || r.yer >= 0 ? '✔ ' + T('Kapak yenilendi') : T('Ne istediğini anlayamadım, başka türlü yazar mısın?'), r.yazi || r.fx || r.yer >= 0 ? 'ok' : 'err');
    };
    wish.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('wishgo').onclick(); } };
    const me = { sync, grab: parts.grab, part: parts.pick };
    editors.push(me);
    return me;
  }
  const reset = document.getElementById('th_tastereset');
  if (reset) reset.onclick = () => { localStorage.removeItem(PICKS); paintSummary(); };
  paintSummary();

  // Karakterin kalibi bir kez hesaplanir (yakinlastirma degisirse yeniden)
  function subjectFor(d, W, H, zoom) {
    if (!d.pic || !d.mask) return null;
    const key = [W, H, zoom || 1].join();
    if (d.subject === undefined || d.subjectKey !== key) { d.subject = SC.subjectOf(d.mask, W, H, zoom); d.subjectKey = key; }
    return d.subject;
  }

  // ---------- onden gorunen yuzler (Windows'un kendi bulucusu; yoksa bos doner) ----------
  const FACE_WAIT = 60000;
  async function faces(files) {
    const none = files.map(() => []);
    if (process.platform !== 'win32' || !files.length) return none;
    const dir = path.join(A.outDir(), 'kapak_yazi'), list = path.join(dir, `yuz_${Date.now().toString(36)}.txt`);
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(list, files.map((f) => path.win32.normalize(f)).join('\r\n'), 'utf8');
      const exe = path.join(process.env.SystemRoot || process.env.windir || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const r = await A.runProc(exe, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', STUDIO().P.script('faces.ps1'), '-List', list], { timeout: FACE_WAIT, keep: 400 * files.length + 4000 });
      for (const ln of r.text.split(/\r?\n/)) {
        if (!/^\{"i":\d+/.test(ln)) continue;
        const v = JSON.parse(ln);
        if (none[v.i]) none[v.i] = v.faces.map(([x, y, w, h]) => ({ x, y, w, h }));
      }
    } catch (e) { /* yuz bilgisi olmadan devam */ } finally { try { fs.unlinkSync(list); } catch (e) { /* yok */ } }
    return none;
  }
  // Isik cizgisi: 'auto' tarza gore, 'on' hepsinde, 'off' hic
  const glowOf = (d) => {
    const v = (id, x) => { const e = document.getElementById(id); return e && e.value ? e.value : x; }, mode = v('th_glow', 'auto');
    return mode === 'off' || (mode === 'auto' && !CS.GLOWS.includes(d.look)) ? null : { color: v('th_glowcol', '#ffb52e'), k: (+v('th_glowk', 100) || 100) / 100 };
  };
  const located = (img) => found.get(img) || null;

  window.ACPAINT = { ready, seesPeople, paint, locate, located, faces, glowOf, understand, editor, learn, picks, subjectFor, keep };
})();
