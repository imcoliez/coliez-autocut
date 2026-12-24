// Coliez Studio - Kanal · Yayin sekmesi: kanal baglama ve abone paneli; ayrica Python araclarini calistiran ortak yardimci.
const EXPLORER = (process.env.SystemRoot || process.env.windir || 'C:\\Windows') + '\\explorer.exe';
(function () {
  'use strict';
  const A = window.ACF, C = window.ACSTUDIOCORE;
  if (!A || !C || !document.getElementById('ch2_find')) return;
  const { $, T, log } = A;
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { spawn } = require('child_process');
  const { StringDecoder } = require('string_decoder');

  // ---------- yollar ----------
  const LA = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const RT = path.join(LA, 'ColiezAutoCut', 'runtime');
  const CH = window.ACCHANNELS, DATA = CH ? CH.dir() : path.join(LA, 'ColiezAutoCut', 'kanal');   // kanal resmi, arama sonuclari
  const PANELS = path.join(LA, 'ColiezAutoCut', 'panel'); // timeline'da kullanilan abone panelleri: silinmez
  const ptr = (name) => {
    try { const p = fs.readFileSync(path.join(RT, name), 'utf8').replace(/^\uFEFF/, '').trim(); return p && fs.existsSync(p) ? p : ''; }
    catch (e) { return ''; }
  };
  const first = (...ps) => ps.find((p) => p && fs.existsSync(p)) || '';
  const P = {
    mainPy: () => first(ptr('python.txt'), path.join(RT, 'python', 'python.exe')),
    paint: () => path.join(RT, 'paint'), // kapak resmi: program + modeller (js/paint.js)
    tts: () => path.join(RT, 'tts'), // metni sese cevirme modeli (js/tts.js)
    script: (n) => path.join(A.extDir(), 'scripts', n),
    ytdlp: () => first(ptr('ytdlp.txt'), path.join(RT, 'tools', 'yt-dlp.exe'), path.join(RT, 'tools', 'yt-dlp-yeni.exe')),
    llama: () => first(ptr('llama.txt'), path.join(RT, 'llm', 'bin', 'llama-server.exe')),
    llm: () => first(ptr('llm_model.txt'), path.join(RT, 'llm', 'models', 'gemma-4-12b-it-Q4_K_M.gguf'), path.join(RT, 'llm', 'models', 'gemma-4-12b-it-UD-IQ3_XXS.gguf'))
  };
  // Yerel yazi modeli (llama.cpp + gguf) gereken araclar: model yoksa uzun dokum okumadan once acik hata
  const LLM_SCRIPTS = ['video_meta.py', 'cover_text.py', 'moments.py', 'sub_check.py', 'cover_wish.py', 'bot.py'];
  const HEAVY = ['paint.py', 'tts.py']; // kapak resmi ve metni sese cevirme: yazi modeliyle ayni sirada, ondan once yazi modeli kapatilir (ikisi birden karta sigmaz)
  function needLlm() {
    if (!P.llama() || !P.llm()) throw new Error(T('Yazı modeli kurulu değil. Kurulumu çalıştır.'));
  }
  // Aciklamada gecen isim: bagli kanalin adi ('Ben Coliez!' -> 'Coliez'). Kanal bagli degilse bos.
  function creator() {
    const c = chInfo();
    if (!c) return '';
    return C.creatorName(c.ad) || C.creatorName($('s_name').value);
  }

  // Python ortami: kullanici klasoru ASCII degilse kurulumun yazdigi ASCII model onbellegi (hf_home.txt) kullanilir.
  function pyEnv() {
    const env = Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8', KMP_DUPLICATE_LIB_OK: 'TRUE', COLIEZ_PANEL_PID: String(process.pid) }); // panel aniden kapanirsa betikler de kapanir (scripts/job_object.py)
    const hf = ptr('hf_home.txt');
    if (hf) { env.HF_HOME = hf; env.HF_HUB_CACHE = hf; }
    delete env.HF_HUB_OFFLINE;
    return env;
  }

  // ---------- surec ----------
  // Iki ayri sira: yazi modeli isleri (ayni anda tek model) ve internetten bilgi okuma. Kanal bilgisi yazi isini engellemez,
  // ayni siradaki ikinci is hata vermez, birincisini bekler. Durdur: bekleyenler de iptal olur
  let proc = null, net = null, talk = null, stops = 0;
  const queues = { llm: Promise.resolve(), talk: Promise.resolve(), net: Promise.resolve(), mic: Promise.resolve() };   // mic: sesle yazma, kanal bilgisi gibi islerin bitmesini beklemez
  // onEvent: her ilerleme olayi (istege bagli)
  const cancelled = () => Object.assign(new Error(T('İptal edildi.')), { cancelled: true });   // cagiran bunu gorunce yeni is baslatmaz
  let painting = '', asked = 0;   // suren kapak ciziminin 'ara ver' dosyasi; model acilmadan sorulmus, sirada bekleyen sohbet sayisi
  let closing = false;   // panel yenilenirken baslatilan is sahipsiz kalir ve ekran kartini tutar
  function run(py, args, statId, barId, onEvent) {
    const name = path.basename(String(args[0] || '')), isPaint = HEAVY.includes(name) && args.includes('--work'), isLlm = LLM_SCRIPTS.indexOf(name) >= 0, isTalk = name === 'bot.py', at = stops;
    // Sohbet siradaki islerin bitmesini beklemez: model aciksa ayni modele sorar; kapak ciziliyorsa cizim birakilir, cevap yazilir, kalan kapaklar sonra surer
    if (isTalk && painting) { try { fs.writeFileSync(painting, ''); } catch (e) { /* cizim o anda bitti */ } }
    const q = isTalk && host && host.isOpen() ? 'talk' : isLlm || isPaint ? 'llm' : name === 'dictate.py' ? 'mic' : 'net';
    const late = isTalk && q === 'llm';
    if (late) asked++;
    const p = queues[q].then(async () => {
      if (late) asked--;
      if (at !== stops) throw cancelled();
      if (isPaint) {
        // acik modelle yazilan sohbet cevabi bitmeden model kapatilmaz: cevap kesilir, ikinci bir model karta sigmazdi
        for (let t = null; t !== queues.talk;) { t = queues.talk; await t; }
        if (at !== stops) throw cancelled();
        if (host && host.isOpen()) { host.close(); args = args.concat('--freed'); }
        const arg = (k) => String(args[args.indexOf(k) + 1]);
        painting = path.join(arg('--root'), arg('--work'), 'ara');
        if (asked) { try { fs.writeFileSync(painting, ''); } catch (e) { /* klasor yok: cizim zaten baslamaz */ } }   // cizimden once sorulan soru da butun kapaklari beklemez
        return start(py, args, statId, barId, false, '', onEvent, true).finally(() => { painting = ''; });
      }
      return isLlm ? withModel(py, args, statId, barId, at, onEvent, isTalk) : start(py, args, statId, barId, false, '', onEvent);
    });
    queues[q] = p.catch(() => {});
    return p;
  }
  // Yazi modeli isler arasinda acik kalir (js/warm.js); acilamazsa betik kendisi acar
  const host = window.ACWARM && window.ACWARM.enoughRam(require('os').totalmem()) ? window.ACWARM.makeHost({
    StringDecoder, idleMs: window.ACWARM.IDLE_LLM_MS, kill: (p) => killTree(p), track: (p) => { if (window.ACPOWER) window.ACPOWER.track(p); },
    spawn: () => spawn(P.mainPy(), ['-I', '-X', 'utf8', P.script('llm.py'), '--serve', P.llama(), P.llm()], { windowsHide: true, env: pyEnv() })
  }) : null;
  const hasModel = () => !!(P.mainPy() && P.llama() && P.llm());
  function warm() { if (!closing && !painting && host && hasModel() && !host.isOpen()) { host.ready(); host.touch(); } }
  // "Hepsini yap" surerken model adimlar arasinda kapanip yeniden yuklenmesin (her yukleme ~8 sn)
  let held = false;
  function hold(on) {
    if (!host || held === !!on) return;
    held = !!on;
    if (held) host.begin(); else host.end();
  }
  let noted = false;
  function tightNote(windowsHog) {
    if (noted) return;
    noted = true; // panel acikken bir kez
    if (windowsHog) {   // dwm.exe sizintisi: program kapatmak yetmez
      const t = T('Windows ekran kartının belleğini şişirmiş, o yüzden yavaşım. Projeni kaydedip bilgisayarı yeniden başlatırsan eski hızıma dönerim.');
      A.log('ℹ ' + t);
      if (window.ACBOT && window.ACBOT.note) window.ACBOT.note(t);
      return;
    }
    A.log('ℹ ' + T('Ekran kartının belleği dolu, yazı modeli yavaş çalışacak. Oyun ya da tarayıcı gibi açık programları kapatırsan hızlanır.'));
  }
  async function withModel(py, args, statId, barId, at, onEvent, isTalk) {
    if (!host || !hasModel()) return start(py, args, statId, barId, true, '', onEvent, false, isTalk);
    host.begin();
    try {
      if (statId) { $(statId).className = 'jobstat'; $(statId).textContent = T('Yazı modeli yükleniyor'); }
      const port = await host.ready();
      if (/:(dar|pencere)$/.test(port)) tightNote(/:pencere$/.test(port));
      if (at !== stops) throw cancelled();
      return await start(py, args, statId, barId, true, port, onEvent, false, isTalk);
    } finally { host.end(); }
  }
  function start(py, args, statId, barId, isLlm, port, onEvent, heavy, isTalk) {
    return new Promise((resolve, reject) => {
      if (closing) return reject(cancelled());
      if (!py) return reject(new Error(T('Python kurulu değil. Kurulumu çalıştır.')));
      if (isLlm) {
        try { needLlm(); } catch (e) { return reject(e); }
      }
      const me = spawn(py, ['-I', '-X', 'utf8'].concat(args), { windowsHide: true, env: Object.assign(pyEnv(), port ? { COLIEZ_LLM_PORT: port } : {}) });
      if (isTalk) talk = me; else if (isLlm || heavy) proc = me; else net = me;
      const free = () => { if (talk === me) talk = null; if (proc === me) proc = null; if (net === me) net = null; };
      const at = stops;
      if (window.ACPOWER) window.ACPOWER.track(me);
      let tail = '', last = null;
      // akis basina ayri cozumleyici ve satir tamponu: parca sinirinda bolunen harfler (ş, ğ) ve satirlar bozulmaz
      const reader = () => { const dec = new StringDecoder('utf8'); let buf = ''; return (d) => {
        const s = dec.write(d);
        tail = (tail + s).slice(-3000);
        const r = C.parseProgress(buf, s);
        buf = r.rest;
        r.events.forEach((ev) => {
          last = ev;
          if (onEvent) onEvent(ev);
          const t = C.describe(ev);
          if (t && statId) { $(statId).className = 'jobstat' + (t.error ? ' err' : ''); $(statId).textContent = T(t.text); }
          if (t && t.pct != null) { const pc = Math.max(0, Math.min(100, t.pct)); if (barId) $(barId).style.width = pc + '%'; else A.setProgress(pc / 100); }
        });
      }; };
      me.stdout.on('data', reader());
      me.stderr.on('data', reader());
      me.on('error', (e) => { free(); reject(e); });
      me.on('close', (code) => {
        free();
        if (code === 0) return resolve(last);
        if (at !== stops) return reject(cancelled());
        console.error(path.basename(String(args[0] || '')) + ': ' + C.errorText(tail, code)); // ham metin hata kaydina girer (js/diag.js)
        const msg = last && last.asama === 'hata' ? last.mesaj : C.errorText(tail, code);
        reject(new Error(C.isModelMissing(msg) || C.isModelMissing(tail) ? T('Konuşma modelleri inmemiş. Ayarlar > Motoru kontrol et.') : T(msg)));
      });
    });
  }
  // proc.kill() yalnizca python'u oldurur; llama-server gibi alt surecler de kapansin diye agacin tamami
  function killTree(p) {
    if (!p || !p.pid) return;
    try {
      const k = spawn(((process.env.SystemRoot || process.env.windir || 'C:\\Windows') + '\\System32\\taskkill.exe'), ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true });
      k.on('error', () => { try { p.kill(); } catch (e2) { /* zaten kapandi */ } });
    }
    catch (e) { try { p.kill(); } catch (e2) { /* zaten kapandi */ } }
  }
  window.addEventListener('beforeunload', () => { closing = true; killTree(proc); killTree(net); killTree(talk); if (host) host.close(); }); // panel yenilenirse / kapanirsa model ve suren is acik kalmasin
  function stop() { stops++; killTree(proc); killTree(net); if (host && !talk) host.close(); }   // suren sohbet cevabi isin Durdur'undan etkilenmez

  function fail(statId, e) {
    $(statId).className = 'jobstat err';
    $(statId).textContent = T('Olmadı') + ': ' + e.message;
    log('⚠ ' + e.message);
  }

  // ---------- Abone paneli (ad/resim kanaldan gelir, elle degistirilebilir) ----------
  const subSave = () => { try { localStorage.setItem('coliez_sub', JSON.stringify({ name: $('s_name').value, avatar: $('s_avatar').value, sound: $('s_sound').checked })); } catch (e) { /* yok say */ } };
  ['s_name', 's_avatar', 's_sound'].forEach((id) => { $(id).onchange = subSave; });
  const subSettings = () => ({ name: $('s_name').value.trim(), avatar: $('s_avatar').value, sound: $('s_sound').checked });
  // Ayni ayarlarla cizilen panel saklanir: ikinci kez aninda gelir. Donus {path, dur}
  // fmt: {w, h, fps, lift, follow ('Takip et' yazsin)} verilirse (Shorts) zaman cizelgesinin olcusu yerine o kullanilir. Donus.box: panelin bulundugu serit
  async function makePanel(kinds, fmt) {
    const sub = subSettings(), c = chInfo();
    if (!sub.name) throw new Error(T('Abone paneli için ad yok: kanalını bağla ya da adını yaz.'));
    let fm = fmt || {};
    if (!fmt) try { fm = JSON.parse(String(await A.evalJSX('getSeqFormat()'))); } catch (e) { /* varsayilan olcu */ }
    const avatarFile = sub.avatar && fs.existsSync(sub.avatar) ? sub.avatar : '';
    const o = { w: Math.round((fm.w || 1920) / 2) * 2, h: Math.round((fm.h || 1080) / 2) * 2, fps: fm.fps >= 47 ? 60 : 30, lift: fm.lift || 0, name: sub.name, sub: (c && c.ad === sub.name && /^@/.test(c.kulp || '') && c.kulp) || '',
      kinds, sound: sub.sound, labels: { like: T('Beğen'), sub: T(fm.follow ? 'Takip et' : 'Abone ol'), subbed: T(fm.follow ? 'Takip ediliyor' : 'Abone olundu'), comment: T('Yorum') } };
    const sig = JSON.stringify([PANEL_VER, o, avatarFile && [avatarFile, fs.statSync(avatarFile).mtimeMs]]);
    const dir = fmt ? path.join(PANELS, 'shorts') : PANELS; // Shorts panelleri timeline'a girmez: js/cleanup.js eskilerini siler
    const out = path.join(dir, 'abone_paneli_' + require('crypto').createHash('sha1').update(sig).digest('hex').slice(0, 12) + '.mov');
    const dur = window.ACSUBPANEL.plan(kinds).dur, sc = window.ACSUBPANEL.scene(Object.assign({ avatar: null }, o));
    const made = { path: out, dur, sound: o.sound, box: { y: sc.top, h: sc.height } };
    if (fs.existsSync(out)) return made;
    fs.mkdirSync(dir, { recursive: true });
    await window.ACSUBPANEL.render(Object.assign(o, { avatarFile, ffmpeg: A.ffmpegPath(), out, cancelled: A.isCancelled }));
    return made;
  }
  const PANEL_VER = 3;
  $('s_pick').onclick = () => {
    const r = window.cep.fs.showOpenDialogEx(false, false, T('Profil resmi seç'), DATA, ['jpg', 'jpeg', 'png', 'webp']);
    if (r && r.data && r.data[0]) { $('s_avatar').value = r.data[0]; subSave(); preview(); }
  };
  // Panelin icinde canli onizleme: dosya yazmadan ayni cizim
  let previewRun = 0;
  async function preview() {
    const cv = $('s_view'), sub = subSettings(), me = ++previewRun;
    if (!sub.name) return fail('s_stat', new Error(T('Ad boş olamaz.')));
    const im = await new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = sub.avatar ? A.fileUrlOf(sub.avatar) : ''; if (!sub.avatar) ok(null); });
    const c = chInfo(), sc = window.ACSUBPANEL.scene({ w: 1920, h: 1080, name: sub.name, sub: (c && c.ad === sub.name && c.kulp) || '', avatar: im, kinds: null,
      labels: { like: T('Beğen'), sub: T('Abone ol'), subbed: T('Abone olundu'), comment: T('Yorum') } });
    cv.width = 1920; cv.height = sc.height; cv.style.display = '';
    $('s_stat').textContent = '';
    const g = cv.getContext('2d'), t0 = performance.now();
    (function tick() {
      if (me !== previewRun) return;
      const t = (performance.now() - t0) / 1000;
      sc.draw(g, Math.min(t, sc.plan.out - 0.05)); // sonunda ekranda kalir
      if (t < sc.plan.out) requestAnimationFrame(tick);
    })();
  }
  $('s_make').onclick = preview;
  try {
    const s = JSON.parse(localStorage.getItem('coliez_sub') || '{}');
    if (s.name) $('s_name').value = s.name;
    if (s.avatar && fs.existsSync(s.avatar)) $('s_avatar').value = s.avatar;
    if (s.sound === false) $('s_sound').checked = false;
  } catch (e) { /* yok say */ }

  // Bagli kanal: kart bilgisi (coliez_channel_info) varsa kayitli adres
  const channelArg = () => (chInfo() ? C.normalizeChannel(localStorage.getItem('coliez_channel') || chInfo().kulp || '') : '');
  window.ACSTUDIO = { fmtSubs: (n) => fmtSubs(n), run, stop, warm, hold, chatting: (on) => { if (host) host.setIdle(on ? window.ACWARM.IDLE_CHAT_MS : 0); }, cool: () => { if (host && !proc && !talk) host.close(); }, isRunning: () => !!proc || !!net, channelDir: DATA, channelInfo: () => chInfo(), P, needLlm, hasModel, creator, subSettings, makePanel, channelArg,
    hasChannel: () => !!channelArg(), channelName: () => { const c = chInfo(); return c ? (c.ad || c.kulp || '') : ''; } };

  // ---------- Kanalim: ara, sec, bagla (yalnizca herkese acik bilgi) ----------
  const CHDIR = path.join(DATA, 'ara'), REFRESH_MS = 24 * 3600 * 1000;
  // 1150 -> "1.150", 12400 -> "12,4 B", 1200000 -> "1,2 Mn" (Ingilizcede 1,150 / 12.4K / 1.2M)
  const fmtSubs = (n) => {
    if (n == null) return '';
    const en = window.ACI18N && window.ACI18N.lang && (typeof window.ACI18N.lang === 'function' ? window.ACI18N.lang() : window.ACI18N.lang) === 'en';
    const short = (v, u) => { const x = v.toFixed(1).replace('.0', ''); return en ? x + u[1] : x.replace('.', ',') + ' ' + u[0]; };
    const t = n >= 1e6 ? short(n / 1e6, ['Mn', 'M']) : n >= 1e4 ? short(n / 1e3, ['B', 'K']) : String(n).replace(/\B(?=(\d{3})+$)/, en ? ',' : '.');
    return t + ' ' + T('abone');
  };
  const chInfo = () => { try { return JSON.parse(localStorage.getItem('coliez_channel_info') || 'null'); } catch (e) { return null; } };
  const hasPicture = (c) => !!(c && c.resim && fs.existsSync(c.resim));
  function card(c, el) {
    const img = el.querySelector('img');
    const has = hasPicture(c);
    // sondaki sayi: ayni adla yeniden inen resim onbellekten eski haliyle gelmesin
    if (has) img.src = A.fileUrlOf(c.resim) + '?' + fs.statSync(c.resim).mtimeMs; else img.removeAttribute('src');
    img.style.display = has ? '' : 'none';
    el.querySelector('b').textContent = c.ad || c.kulp || c.id;
    el.querySelector('small').textContent = [c.kulp, fmtSubs(c.abone)].filter(Boolean).join(' · ');
  }
  let adding = false;   // baska bir kanal eklenirken bagli kanalin karti acik kalir
  function addChannel(on) {
    adding = on !== false && !!chInfo();
    $('v_channel').value = ''; $('ch2_list').innerHTML = ''; $('ch2_stat').textContent = '';
    showChannel();
    if (adding) $('v_channel').focus();
  }
  function showChannel() {
    const c = chInfo();
    $('ch2_card').style.display = c ? 'flex' : 'none';
    $('ch2_form').style.display = c && !adding ? 'none' : '';
    $('ch2_change').textContent = T(adding ? 'Vazgeç' : 'Kanal ekle');
    $('ch2_box').style.display = CH && CH.list().length ? '' : 'none';
    if (window.ACCHANBAR) window.ACCHANBAR.draw();
    if (c) card(c, $('ch2_card'));
    $('ch2_last').textContent = c && c.son ? `${T('Son video')}: ${c.son}` : '';
  }
  // resim gecici arama klasorunden kanalin kalici klasorune: abone paneli de kullanir
  function keepPicture(c, dir) {
    if (!c.resim || !fs.existsSync(c.resim)) return c;
    const keep = path.join(dir, 'avatar.jpg');
    try { fs.mkdirSync(dir, { recursive: true }); if (path.resolve(c.resim) !== path.resolve(keep)) fs.copyFileSync(c.resim, keep); return Object.assign({}, c, { resim: keep }); } catch (e) { return Object.assign({}, c, { resim: '' }); }
  }
  // Ikinci, ucuncu kanal: kendi bos sohbeti ve sablonuyla kaydedilir, sonra ona gecilir. Zaten bagliysa yalnizca gecilir
  function bindMore(c, ch) {
    const old = CH.find(c);
    if (old && old.on) { addChannel(false); $('ch2_stat').textContent = T('Zaten bu kanaldasın.'); return; }
    window.ACCHANBAR.go(old ? old.id : CH.add(c, ch, (dir) => Object.assign({}, keepPicture(c, dir), { t: 0 })));
  }
  function bind(c) {
    const ch = c.kulp || ('https://www.youtube.com/channel/' + c.id);
    if (CH && chInfo()) { try { bindMore(c, ch); } catch (e) { fail('ch2_stat', e); } return; }
    c = keepPicture(c, DATA);
    $('v_channel').value = '';
    let changed = false;
    try {
      changed = localStorage.getItem('coliez_channel') !== ch;
      // baska kanal: internet kesilirse eski kanalin kayitli basliklari yenisine ornek olmasin (js/meta.js)
      if (changed) fs.unlinkSync(path.join(DATA, 'basliklar.json'));
    } catch (e) { /* dosya yok */ }
    try {
      localStorage.setItem('coliez_channel', ch);
      localStorage.setItem('coliez_channel_info', JSON.stringify(Object.assign({ t: Date.now() }, c)));
    } catch (e) { /* yok say */ }
    // abone paneli kanali gostermeli: kanal degisince eski kanalin adi / resmi kalmaz
    if (c.ad) $('s_name').value = c.ad;
    if (c.resim) $('s_avatar').value = c.resim; else if (changed) $('s_avatar').value = '';
    subSave();
    $('ch2_list').innerHTML = '';
    $('ch2_stat').className = 'jobstat'; $('ch2_stat').textContent = T('Kanal bağlandı');
    showChannel();
    if (window.ACSTATS) window.ACSTATS.refresh(true);
    if (c.son === undefined) refresh(true);
  }
  const fetchChannel = (ch, statId, dir) => run(P.mainPy(), [P.script('channel_info.py'), '--channel', ch, '--ytdlp', P.ytdlp(), '--out', dir || DATA], statId, null);
  // Ad, resim, abone sayisi ve son video gunde bir (resim dosyasi kayipsa hemen) sessizce yenilenir; internet yoksa kayitli bilgi kalir
  async function refresh(force) {
    const c = chInfo(), ch = channelArg();
    if (!c || !ch || !P.mainPy() || (!force && hasPicture(c) && Date.now() - (c.t || 0) < REFRESH_MS)) return;
    try {
      const r = await fetchChannel(ch, null);
      const now = chInfo();
      if (!r || !r.ad || channelArg() !== ch || !now) return;
      const keepName = $('s_name').value !== now.ad;   // kullanici panelde kendi adini yazdiysa dokunma
      const n = Object.assign({}, now, { id: r.id || now.id, ad: r.ad, kulp: r.kulp || now.kulp, abone: r.abone != null ? r.abone : now.abone, resim: r.resim || now.resim, son: r.son || now.son || '', t: Date.now() });
      localStorage.setItem('coliez_channel_info', JSON.stringify(n));
      if (!keepName) $('s_name').value = n.ad;
      if (!$('s_avatar').value && hasPicture(n)) $('s_avatar').value = n.resim; // panel resmi silinmisse kanalinki
      subSave();
      showChannel();
    } catch (e) { /* internet yok: kayitli bilgiyle devam */ }
  }
  $('ch2_find').onclick = async () => {
    const q = $('v_channel').value.trim();
    if (!q) return fail('ch2_stat', new Error(T('Kanal adını yaz.')));
    $('ch2_find').disabled = true;
    $('ch2_list').innerHTML = '';
    $('ch2_stat').className = 'jobstat'; $('ch2_stat').textContent = T('Kanal aranıyor');
    try {
      const direct = /^@|^https?:\/\//i.test(q) ? C.normalizeChannel(q) : '';
      if (direct) {
        const r = await fetchChannel(direct, 'ch2_stat', CHDIR);
        if (!r || !r.ad) throw new Error(T('Kanal bulunamadı. Kanal ya da video linkini yapıştır.'));
        bind({ id: r.id || '', ad: r.ad, kulp: r.kulp || (r.id ? '' : direct), abone: r.abone, resim: r.resim || '', son: r.son || '' });
      } else {
        const r = await run(P.mainPy(), [P.script('channel_info.py'), '--search', q, '--ytdlp', P.ytdlp(), '--out', CHDIR], 'ch2_stat', null);
        const list = (r && r.kanallar) || [];
        if (!list.length) throw new Error(T('Kanal bulunamadı. Kanal ya da video linkini yapıştır.'));
        list.forEach((c) => {
          const el = document.createElement('div');
          el.className = 'chcard';
          el.innerHTML = '<img alt=""><div><b></b><small></small></div>';
          card(c, el);
          el.tabIndex = 0;
          el.onclick = () => bind(c);
          el.onkeydown = (ev) => { if (ev.key === 'Enter') bind(c); };
          $('ch2_list').appendChild(el);
        });
        $('ch2_stat').textContent = T('Kendi kanalını seç');
      }
    } catch (e) { fail('ch2_stat', e); }
    $('ch2_find').disabled = false;
  };
  $('v_channel').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('ch2_find').click(); });
  $('ch2_change').onclick = () => addChannel(!adding);
  window.ACSTUDIO.addChannel = addChannel;

  try {
    const was = localStorage.getItem('coliez_channel') || '';
    // eski surumden kalan kanal: kart bilgisi yoksa adiyla goster
    if (was && !chInfo()) localStorage.setItem('coliez_channel_info', JSON.stringify({ id: '', ad: $('s_name').value || was, kulp: was, abone: null, resim: $('s_avatar').value || '' }));
  } catch (e) { /* yok say */ }
  showChannel();
  setTimeout(() => refresh(false), 8000);
})();
