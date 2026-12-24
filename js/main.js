(function () {
  const VERSION = '2.0.0';
  const cep = window.__adobe_cep__;
  const fs = require('fs');
  const os = require('os');
  const crypto = require('crypto');
  const path = require('path');
  const { spawn, execFileSync } = require('child_process');
  const { StringDecoder } = require('string_decoder');
  const D = window.ACDSP;
  const S = window.ACSPEECH;
  const I18N = window.ACI18N || { t: (x) => x, tx: (x) => x, apply() {}, lang: 'tr' };
  const T = I18N.t;
  I18N.apply(document);
  const { norm, sub, silenceCuts, fillerCuts, otsuThreshold, WIN } = D;
  const $ = (id) => document.getElementById(id);

  const SR = 16000;          // ffmpeg'den 16 kHz mono
  const EPS = 1e-6;
  // innerHTML'e giden her degisken metin (dosya/sequence adi, mesaj) bundan gecer
  const escHtml = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const PAGE = 3000;         // Premiere'den bir seferde okunacak klip sayisi
  const cache = new Map();     // anahtar -> Float32Array dB (10 ms basina)
  const flagCache = new Map(); // anahtar -> dolgu ozellikleri (perde, bant enerjileri, nazallik...)
  const statsCache = new Map();
  const decided = new Map();   // dolgu onay modunda: kesim baslangici -> true (onayli) / false (reddedildi)
  const localCache = new Map(); // bolgesel esikler
  const CACHE_VER = 4; // 4: gec baslayan / ortasi eksik ses kendi zamaninda okunur
  const FAST_AUTO = 250;       // bu kadar kesimden sonra otomatik yeni-sequence (XML) modu
  const mediaOf = new Map();   // anahtar -> {file, stream}
  const probeCache = new Map();
  const excluded = new Set();  // kullanicinin atladigi kesimler (baslangic zamani)
  let viewRange = null; // grafikte yakinlastirilan timeline araligi [t0, t1]
  const MAX_CUT_SHARE = 0.9; // bu orandan fazlasini kesecek plan uygulanmaz (sessiz / bos ses kaydi)
  let state = null, plan = null, resume = null, busy = false, cancel = false, currentProc = null, refreshTimer = null;
  const procs = new Set(); // calisan tum alt surecler (Shorts paralel kodlar): Durdur hepsini oldurur
  function killAll() {
    if (currentProc) { try { currentProc.kill(); } catch (e) { /* zaten bitti */ } }
    for (const p of procs) { try { p.kill(); } catch (e) { /* zaten bitti */ } }
    if (asr) asr.w.close();
  }

  const PRESETS = {
    sakin:     { mind: 0.8,  pad: 0.25, minsp: 0.1 },
    normal:    { mind: 0.5,  pad: 0.1,  minsp: 0.1 },
    hizli:     { mind: 0.3,  pad: 0.06, minsp: 0.1 },
    hareketli: { mind: 0.15, pad: 0.03, minsp: 0.08 },
    ozel:      { mind: 0.4,  pad: 0.08, minsp: 0.1 }
  };
  try { const o = JSON.parse(localStorage.getItem('coliezautocut_custom') || 'null'); if (o && o.mind) PRESETS.ozel = o; } catch (e) {}

  // ---------- ilerleme kutusu durumu ----------
  const M = { open: false, title: '', steps: [], step: 0, total: 0, done: 0, saved: 0, expected: 0, before: 0, startedAt: 0, ind: false,
    method: '', warn: [], rate: 0, remainMs: 0, estMs: 0, note: '', final: null, timer: null, cuts: 0, kinds: [0, 0, 0] };
  let LOGFILE = null;
  const LOG_MAX = 2000; // panelde tutulan en fazla satir (tamami log.txt'de)
  // Satirlar kuyruga alinir, kare basina (requestAnimationFrame) TEK seferde eklenip bir kez kaydirilir:
  // her satirda scrollHeight okumak tum paneli yeniden yerlestiriyordu (2000 satir ~2.2 sn, olculdu).
  let logQueue = [], logRaf = 0, lastToast = null;
  function flushLog() {
    logRaf = 0;
    const lines = logQueue; logQueue = [];
    if (!lines.length) return;
    const l = $('log');
    const frag = document.createDocumentFragment();
    for (const m of lines.slice(-LOG_MAX)) frag.appendChild(document.createTextNode(m + '\n'));
    l.appendChild(frag);
    const extra = l.childNodes.length - LOG_MAX;
    for (let i = 0; i < extra; i++) l.removeChild(l.firstChild);
    l.scrollTop = l.scrollHeight;
    const m = lastToast, tt = $('toast');
    tt.textContent = m.length > 170 ? m.slice(0, 170) + '…' : m; tt.className = /^⚠/.test(m) ? 'warn' : '';
  }
  function log(m) {
    m = I18N.tx(String(m));
    if (M.open && /^⚠/.test(m)) { M.warn.push(m); if (M.warn.length > 20) M.warn.shift(); }
    logQueue.push(m); lastToast = m;
    if (logQueue.length > LOG_MAX * 2) logQueue = logQueue.slice(-LOG_MAX);
    if (!logRaf) logRaf = (window.requestAnimationFrame || ((f) => setTimeout(f, 16)))(flushLog);
    if (LOGFILE) { try { fs.appendFile(LOGFILE, `[${new Date().toISOString().slice(11, 19)}] ${m}\n`, () => {}); } catch (e) {} }
  }
  // 'ResizeObserver loop' tarayicinin zararsiz bildirimi (panel boyutu degisince), hata degil
  window.addEventListener('error', (e) => { if (/ResizeObserver loop/.test((e && e.message) || '')) return; log('⚠ Beklenmeyen hata: ' + (e && e.message)); });
  window.addEventListener('unhandledrejection', (e) => { log('⚠ Beklenmeyen hata: ' + (e && e.reason && (e.reason.message || e.reason))); });
  // ExtendScript (ES3) dizgi icinde ham U+2028 / U+2029'u satir sonu sayar ve kod kirilir. JSON.stringify bunlari kacirmaz:
  // butun cagrilar buradan gectigi icin tek yerde \u2028 / \u2029 olarak kacirilir (bizim kodumuzda dizgi disinda gecmez).
  const jsxSafe = (code) => String(code).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const hostReply = (r) => (window.ACHOST ? window.ACHOST.reply(r, I18N.lang) : r);
  function evalJSX(code) { return new Promise((res) => cep.evalScript(jsxSafe(code), (r) => res(hostReply(r)))); }
  function evalJSXTimeout(code, ms) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('zaman aşımı (Premiere yanıt vermedi)')), window.__ACF_TIMEOUT || ms);
      cep.evalScript(jsxSafe(code), (r) => { clearTimeout(t); resolve(hostReply(r)); });
    });
  }
  // Uzun is surerken baska sequence acilmis olabilir (kullanici, yedek, alt sequence): islenen sequence kimligiyle
  // yeniden acilir ve dogrulanir. Acilamazsa hata: baska videoya ASLA dokunulmaz.
  const OPEN_TRIES = 5, OPEN_WAIT_MS = 400;
  async function ensureSeq(id) {
    if (!id) return;
    for (let i = 0; i < OPEN_TRIES; i++) {
      if (i) await sleep(OPEN_WAIT_MS);
      const r = String(await evalJSX(`openSeq(${JSON.stringify(id)})`));
      if (r === 'OK|1') log('ℹ ' + T('Başka bir sequence açılmıştı, işlenen sequence geri açıldı.'));
      if (r.indexOf('OK') === 0) return;
    }
    throw new Error(T('Başka bir sequence açılmış, işlenen sequence geri açılamadı: kalan adımlar yapılmadı.'));
  }
  let jobSeq = '';   // suren isin (sourceJob) klipleri hangi sequence'ten okundu
  const holdSeq = () => ensureSeq(jobSeq);
  function setProgress(x) { $('prog').style.width = Math.round(100 * x) + '%'; }
  function fmt(sec) {
    sec = Math.max(0, Math.round(sec));
    const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
    const p2 = (n) => (n < 10 ? '0' : '') + n;
    return h ? `${h}:${p2(m)}:${p2(s)}` : `${m}:${p2(s)}`;
  }
  function fmtT(sec) { // mm:ss.s
    const m = Math.floor(sec / 60), s = sec - m * 60;
    return `${m}:${(s < 10 ? '0' : '') + s.toFixed(1)}`;
  }
  const tick = () => new Promise((res) => setTimeout(res, 0));
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

  function fileUrlOf(p) { p = String(p).replace(/\\/g, '/'); return (p.startsWith('/') ? 'file://' : 'file:///') + encodeURI(p).replace(/#/g, '%23').replace(/\?/g, '%3F'); } // '#1' gibi klasor adlari adresi bolmesin

  function extDir() {
    let p = decodeURIComponent(cep.getSystemPath('extension')).replace(/^file:\/\//, '');
    if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1);
    return p;
  }
  // Kur.bat / "Bilesenleri guncelle" ile kurulan calisma ortami (en guncel ffmpeg + Python)
  function runtimeDir() {
    const la = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(la, 'ColiezAutoCut', 'runtime');
  }
  function runtimePtr(name) {
    try {
      const p = fs.readFileSync(path.join(runtimeDir(), name), 'utf8').replace(/^\uFEFF/, '').trim();
      return p && fs.existsSync(p) ? p : '';
    } catch (e) { return ''; }
  }
  // ---- otomatik geri donus: guncellenen surum gercek kullanimda sorun cikarirsa onceki surume don ----
  // kind: 'python' (faster-whisper ortami) | 'ffmpeg'. Onceki surum yalnizca o da calisiyorsa kalici yapilir.
  function readJson(file, def) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch (e) { return def; }
  }
  function runtimeVersionOf(kind, exe) {
    if (kind === 'ffmpeg') { const m = String(exe).match(/ffmpeg-([^\\/]+)[\\/]ffmpeg\.exe$/i); return m ? m[1] : ''; }
    try { return fs.readFileSync(path.join(path.dirname(path.dirname(exe)), 'fw_version.txt'), 'utf8').trim(); }
    catch (e) { return (readJson(path.join(runtimeDir(), 'status.json'), {}).faster_whisper || '').trim(); }
  }
  function commitRollback(kind) {
    const dir = runtimeDir();
    const cur = runtimePtr(kind + '.txt'), prev = runtimePtr(kind + '.prev.txt');
    if (!cur || !prev || cur === prev) return '';
    const bad = readJson(path.join(dir, 'bad.json'), {});
    const ver = runtimeVersionOf(kind, cur);
    if (ver && ver !== runtimeVersionOf(kind, prev)) bad[kind] = [...new Set([...(bad[kind] || []), ver])];
    try {
      fs.writeFileSync(path.join(dir, 'bad.json'), JSON.stringify(bad, null, 1));
      fs.writeFileSync(path.join(dir, kind + '.txt'), prev);
      fs.unlinkSync(path.join(dir, kind + '.prev.txt'));
    } catch (e) { return ''; }
    const name = kind === 'ffmpeg' ? 'ffmpeg' : 'faster-whisper';
    log(`⚠ ${name} ${ver} ${T('sürümü sorun çıkardı; otomatik olarak önceki sürüme dönüldü. Bu sürüm bir daha kurulmayacak, sonraki sürüm çıkınca güncelleme yine gelir.')}`);
    return prev;
  }
  function ffmpegPath() {
    const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
    const rt = runtimePtr('ffmpeg.txt');
    if (rt) return rt;
    const local = path.join(extDir(), 'bin', exe);
    if (fs.existsSync(local)) return local;
    if (process.platform === 'darwin') {
      for (const q of ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg']) if (fs.existsSync(q)) return q;
    }
    return 'ffmpeg';
  }
  // Bilinen klasorler (Masaustu, Belgeler) OneDrive'a ya da baska diske tasinmis olabilir: gercek yol Windows'tan
  // ilk gerektiginde bir kez kayit defterinden (reg query, ~30 ms; PowerShell paneli saniyelerce donduruyordu) alinir
  // ve oturum boyunca saklanir. Cozulemeyen %DEGISKEN% kalirsa bir kez PowerShell [Environment]::GetFolderPath (2 sn)
  // denenir. Hicbiri olmazsa ev klasorundeki varsayilan kullanilir; bu da oturum boyunca saklanir (tek uyari).
  const knownCache = {}, knownFailed = {};
  const SHELL_VALUE = { MyDocuments: 'Personal', Desktop: 'Desktop' };
  const KNOWN_REG_MS = 1500, KNOWN_PS_MS = 2000;
  const envVal = (k) => {
    const key = Object.keys(process.env).find((e) => e.toLowerCase() === k.toLowerCase());
    if (key && process.env[key]) return process.env[key];
    // OneDrive degiskeni bazi kurulumlarda yalnizca kisisel / is hesabi adiyla tanimli
    if (/^onedrive$/i.test(k)) return process.env.OneDriveConsumer || process.env.OneDriveCommercial || '';
    return '';
  };
  const expandEnv = (s) => String(s).replace(/%([^%]+)%/g, (m, k) => envVal(k) || m);
  function knownFolderReg(val) {
    // chcp 65001: "Masaüstü" gibi Turkce yollar OEM kod sayfasinda bozulmasin (test edildi)
    // verbatim: cmd /s /c "..." ic tirnaklari ters bolulu kacisla anlamiyor
    const out = String(execFileSync(((process.env.SystemRoot || process.env.windir || 'C:\\Windows') + '\\System32\\cmd.exe'), ['/d', '/s', '/c',
      `"chcp 65001>nul & reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders" /v ${val}"`],
    { windowsHide: true, encoding: 'utf8', timeout: KNOWN_REG_MS, windowsVerbatimArguments: true }) || '');
    const m = out.match(new RegExp('^\\s*' + val + '\\s+REG_(?:EXPAND_)?SZ\\s+(.+?)\\s*$', 'mi'));
    return m ? expandEnv(m[1]) : '';
  }
  function knownFolderPs(name) {
    const cmd = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Environment]::GetFolderPath('${name}')`;
    return String(execFileSync(((process.env.SystemRoot || process.env.windir || 'C:\\Windows') + '\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', cmd],
      { windowsHide: true, encoding: 'utf8', timeout: KNOWN_PS_MS }) || '').trim();
  }
  function knownFolder(name, fallback) {
    if (knownCache[name]) return knownCache[name];
    if (knownFailed[name]) return fallback;
    const val = SHELL_VALUE[name];
    if (process.platform !== 'win32' || !val) return fallback;
    let d = '', why = '';
    try { d = knownFolderReg(val); } catch (e) { why = e.message; d = ''; }
    if (!d || /%/.test(d)) {
      try { d = knownFolderPs(name); } catch (e) { why = why || e.message; d = ''; }
    }
    if (d && !/%/.test(d) && fs.existsSync(d)) { knownCache[name] = d; return d; }
    knownFailed[name] = true;
    try { log(`⚠ ${T('Windows klasör yolu okunamadı, varsayılan kullanılıyor')} (${name}): ${fallback}${why ? ' · ' + String(why).slice(0, 120) : ''}`); } catch (e) { /* panel henuz hazir degil */ }
    return fallback;
  }
  let outDirCache = null;
  function outDir() {
    // cok sik cagriliyor (onbellek, rapor, log): klasor bir kez olusturulur, silinirse yeniden
    if (outDirCache && fs.existsSync(outDirCache)) return outDirCache;
    let dir = path.join(knownFolder('MyDocuments', path.join(os.homedir(), 'Documents')), 'ColiezAutoCut');
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { dir = os.tmpdir(); }
    outDirCache = dir;
    return dir;
  }
  function stamp() {
    const d = new Date(), p2 = (n) => (n < 10 ? '0' : '') + n;
    return `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
  }

  // ---------- ayarlar ----------
  const SETTINGS_VER = 3;
  const FIELDS = ['src', 'testwin', 'auto', 'db', 'mind', 'pad', 'minsp', 'astream', 'backup', 'ripple',
    'method', 'localthr', 'usecache', 'fill', 'fillmode', 'breath', 'fillmin', 'fillsens', 'keephmm', 'fillreview', 'fillauto', 'fade', 'fadef', 'donesound', 'donevol',
    'subs', 'submodel', 'sublang', 'submax', 'submask', 'substyle', 'subcolor', 'subsize', 'subpreset', 'subpos', 'subedit', 'subai', 'protect', 'protpad',
    'cens', 'censinsult', 'censreview', 'censmute', 'censduck', 'censmark', 'censpad'];
  function saveSettings() {
    try {
      const o = {};
      FIELDS.forEach((id) => { const e = $(id); o[id] = e.type === 'checkbox' ? e.checked : e.value; });
      o._v = SETTINGS_VER;
      localStorage.setItem('coliezautocut', JSON.stringify(o));
    } catch (e) {}
  }
  function loadSettings() {
    try {
      const o = JSON.parse(localStorage.getItem('coliezautocut') || '{}');
      if (!(o._v >= 2)) delete o.submodel; // eski varsayilan 'small' -> yeni varsayilan
      // v3: Large v3 Turbo bu islemcilerde medium'dan hem daha dogru hem ~2 kat hizli; eski varsayilan medium tasinir
      if (!(o._v >= 3) && o.submodel === 'medium') delete o.submodel;
      FIELDS.forEach((id) => {
        if (!(id in o)) return;
        const e = $(id);
        if (e.type === 'checkbox') e.checked = !!o[id];
        else if (e.tagName === 'SELECT' && ![...e.options].some((x) => x.value === String(o[id]))) return; // kaldirilmis secenek
        else e.value = o[id];
      });
    } catch (e) {}
  }
  function num(id, def, min) { const v = parseFloat($(id).value); return Number.isFinite(v) ? Math.max(min, v) : def; }
  function readParams() {
    return {
      auto: $('auto').checked,
      thr: num('db', -40, -100),
      minSilence: num('mind', 0.5, 0.05),
      pad: num('pad', 0.1, 0),
      minSpeech: num('minsp', 0.1, 0),
      fill: $('fill').checked,
      fillMin: num('fillmin', 0.4, 0.2),
      fillSens: D.LEVELS[$('fillsens').value] ? $('fillsens').value : 'normal',
      keepHmm: $('keephmm').checked,
      fillReview: $('fillreview').checked,
      fillMode: $('fillmode').value === 'learn' ? 'learn' : 'fixed',
      breath: $('breath').checked,
      localThr: $('localthr').checked,
      protect: $('protect').checked,
      protPad: num('protpad', 0.12, 0)
    };
  }

  // ---------- surec / akis yardimcilari ----------
  function runProc(cmd, args, opts) {
    opts = opts || {};
    const keep = opts.keep || 4000;
    return new Promise((resolve, reject) => {
      let p, text = '';
      try { p = spawn(cmd, args, Object.assign({ windowsHide: true }, opts.spawn || {})); }
      catch (e) { return reject(e); }
      currentProc = p; procs.add(p);
      if (window.ACPOWER) window.ACPOWER.track(p);
      // opts.timeout (ms): sure dolunca surec oldurulur, sonuc {code: -1, timedOut: true}
      let timedOut = false;
      const timer = opts.timeout > 0 ? setTimeout(() => { timedOut = true; try { p.kill(); } catch (e) { /* zaten bitti */ } }, opts.timeout) : null;
      p.on('error', (e) => { if (timer) clearTimeout(timer); procs.delete(p); if (currentProc === p) currentProc = null; reject(e); });
      // parca sinirinda bolunen cok baytli karakterler (ç, ş, ✔) bozulmasin diye akis basina cozumleyici
      const onChunk = (dec) => (d) => {
        const t = dec.write(d);
        if (!t) return;
        text = (text + t).slice(-keep);
        if (opts.onText) opts.onText(t);
      };
      p.stdout.on('data', onChunk(new StringDecoder('utf8')));
      p.stderr.on('data', onChunk(new StringDecoder('utf8')));
      p.on('close', (code) => { if (timer) clearTimeout(timer); procs.delete(p); if (currentProc === p) currentProc = null; resolve(timedOut ? { code: -1, text, timedOut } : { code, text }); });
    });
  }

  // Okunabilir akisi geri basincla (pause/resume) isler; isleyici async olabilir
  function pump(readable, handler) {
    return new Promise((resolve, reject) => {
      let ended = false, running = false, finished = false;
      const queue = [];
      const finish = (err) => { if (finished) return; finished = true; err ? reject(err) : resolve(); };
      const drain = async () => {
        if (running) return;
        running = true;
        try {
          while (queue.length) await handler(queue.shift());
          if (ended) finish(); else readable.resume();
        } catch (e) { finish(e); }
        running = false;
      };
      readable.on('data', (c) => { queue.push(c); readable.pause(); drain(); });
      const onEnd = () => { ended = true; if (!running) { if (queue.length) drain(); else finish(); } };
      readable.on('end', onEnd);
      readable.on('close', onEnd);
      readable.on('error', (e) => finish(e));
    });
  }

  async function probeMedia(file) {
    if (probeCache.has(file)) return probeCache.get(file);
    let pr = { duration: 0, video: null, audio: [] };
    try {
      const r = await runProc(ffmpegPath(), ['-hide_banner', '-nostdin', '-i', file], { keep: 60000 });
      pr = D.parseProbe(r.text);
    } catch (e) {}
    probeCache.set(file, pr);
    return pr;
  }

  async function ffmpegVersion() {
    const r = await runProc(ffmpegPath(), ['-version']);
    return (r.text.split(/\r?\n/)[0] || '?');
  }

  // ffmpeg ciktisini 16 kHz mono Int16 bloklari olarak isleyicilere verir.
  // Bellekte tum sesi tutmaz; UI'yi donmasin diye araya nefes verir.
  async function streamAudio(file, stream, handlers, label, duration) {
    const args = ['-v', 'error', '-nostdin', ...D.audioArgs(file, stream, SR), '-f', 's16le', '-'];
    let p;
    try { p = spawn(ffmpegPath(), args, { windowsHide: true }); }
    catch (e) { throw new Error('ffmpeg başlatılamadı: ' + e.message); }
    currentProc = p;
    if (window.ACPOWER) window.ACPOWER.track(p);
    let errTxt = '';
    p.stderr.on('data', (d) => { errTxt = (errTxt + d.toString()).slice(-1500); });
    const closed = new Promise((res) => p.on('close', (code) => res(code)));
    const spawnFail = new Promise((_, rej) => p.on('error', () => rej(new Error('ffmpeg bulunamadı. Kur.bat dosyasını tekrar çalıştır.'))));
    let carry = null, samples = 0, t0 = Date.now(), lastUi = 0;
    try {
      await Promise.race([spawnFail, pump(p.stdout, async (chunk) => {
        if (cancel) { try { p.kill(); } catch (e) {} return; }
        const buf = carry ? Buffer.concat([carry, chunk]) : chunk;
        const usable = buf.length - (buf.length & 1);
        carry = usable < buf.length ? buf.slice(usable) : null;
        if (!usable) return;
        const a = new Int16Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + usable));
        for (const h of handlers) h(a);
        samples += a.length;
        const now = Date.now();
        if (now - lastUi > 500) {
          lastUi = now;
          const sec = samples / SR;
          $('info').textContent = duration > 0
            ? `${label} %${Math.min(99, Math.round((100 * sec) / duration))} (${fmt(sec)} / ${fmt(duration)})`
            : `${label} ${fmt(sec)}`;
        }
        if (now - t0 > 25) { await tick(); t0 = Date.now(); }
      })]);
    } finally { currentProc = null; }
    const code = await Promise.race([closed, spawnFail]);
    return { samples, err: errTxt, code };
  }

  // ---------- ogrenen dolgu modeli (kullanicinin onay/ret kararlarindan) ----------
  let modelCache = null;
  function loadLearn() { try { return JSON.parse(localStorage.getItem('coliezautocut_learn') || '[]'); } catch (e) { return []; } }
  function saveLearn(arr) { try { localStorage.setItem('coliezautocut_learn', JSON.stringify(arr)); } catch (e) {} modelCache = null; }
  function getModel() {
    if (!modelCache) { const smp = loadLearn(); modelCache = { m: D.trainFillerModel(smp), n: smp.length }; }
    return modelCache.m;
  }
  function learnStatus() {
    const smp = loadLearn(), pos = smp.filter((q) => q.y === 1).length;
    const active = !!getModel();
    return `${smp.length} karar (${pos} evet / ${smp.length - pos} hayır) — ${active ? 'öğrenilmiş model aktif' : 'varsayılan ağırlıklar (en az 30 karar gerekir)'}`;
  }
  function recordLearning() {
    if ($('fillmode').value !== 'learn' || !$('fillreview').checked || !decided.size || !plan) return;
    const rows = [];
    plan.allCuts.forEach((c, i) => {
      if (plan.kinds[i] === 1 && plan.feats[i]) rows.push({ x: plan.feats[i].map((v) => +v.toFixed(5)), y: isOn(i) ? 1 : 0 });
    });
    if (!rows.length) return;
    saveLearn(loadLearn().concat(rows).slice(-3000));
    log(`Öğrenme: ${rows.length} karar kaydedildi (${rows.filter((r) => r.y).length} evet). ${learnStatus()}`);
  }

  // ---------- disk onbellegi (uzun videoda tekrar analizi saniyelere indirir) ----------
  function cacheDir() {
    const d = path.join(outDir(), 'cache');
    try { fs.mkdirSync(d, { recursive: true }); } catch (e) {}
    return d;
  }
  function cacheFile(file, stream) {
    let st;
    try { st = fs.statSync(file); } catch (e) { return null; }
    const h = crypto.createHash('sha1').update(`${file}|${st.size}|${Math.round(st.mtimeMs)}|${stream}|v${CACHE_VER}`).digest('hex');
    return path.join(cacheDir(), h + '.acf');
  }
  function pruneCache(limit) {
    try {
      const dir = cacheDir();
      const files = fs.readdirSync(dir).filter((n) => /\.(acf|trj|tmp)$/.test(n)).map((n) => {
        const st = fs.statSync(path.join(dir, n));
        return { f: path.join(dir, n), size: st.size, t: st.mtimeMs };
      }).sort((a, b) => a.t - b.t);
      let total = files.reduce((a, x) => a + x.size, 0);
      for (const x of files) { if (total <= limit) break; try { fs.unlinkSync(x.f); total -= x.size; } catch (e) {} }
    } catch (e) {}
  }
  function saveCache(file, stream, key) {
    if (!$('usecache').checked) return;
    try {
      const f = cacheFile(file, stream), db = cache.get(key), F = flagCache.get(key);
      if (!f || !db) return;
      const parts = [Buffer.from(db.buffer, db.byteOffset, db.byteLength)];
      const head = { ver: CACHE_VER, nDb: db.length, nF: 0 };
      if (F && F.nasC) {
        head.nF = F.n; head.noise = F.noise; head.noiseDb = F.noiseDb;
        for (const a of [F.lag, F.v, F.B, F.nasC, F.fluxC]) parts.push(Buffer.from(a.buffer, a.byteOffset, a.byteLength));
      }
      const hb = Buffer.from(JSON.stringify(head)), len = Buffer.alloc(4);
      len.writeUInt32LE(hb.length, 0);
      try { fs.writeFileSync(f + '.tmp', Buffer.concat([len, hb, ...parts])); fs.renameSync(f + '.tmp', f); }
      catch (e) { try { fs.unlinkSync(f + '.tmp'); } catch (e2) { /* hic yazilamamis */ } throw e; }
      pruneCache(3 * 1024 * 1024 * 1024);
    } catch (e) { log('ℹ Önbellek yazılamadı: ' + e.message); }
  }
  function loadCache(file, stream, key) {
    if (!$('usecache').checked) return false;
    try {
      const f = cacheFile(file, stream);
      if (!f || !fs.existsSync(f)) return false;
      const buf = fs.readFileSync(f);
      const hl = buf.readUInt32LE(0), head = JSON.parse(buf.slice(4, 4 + hl).toString());
      if (head.ver !== CACHE_VER) return false;
      let off = 4 + hl;
      const take = (Ctor, count) => {
        const bytes = count * Ctor.BYTES_PER_ELEMENT;
        const ab = buf.buffer.slice(buf.byteOffset + off, buf.byteOffset + off + bytes);
        off += bytes;
        return new Ctor(ab);
      };
      const db = take(Float32Array, head.nDb);
      let F = null;
      if (head.nF > 0) {
        F = { n: head.nF, noise: head.noise, noiseDb: head.noiseDb };
        F.lag = take(Uint16Array, head.nF); F.v = take(Uint8Array, head.nF); F.B = take(Uint8Array, head.nF * 6);
        F.nasC = take(Int8Array, head.nF); F.fluxC = take(Uint8Array, head.nF);
      }
      cache.set(key, db);
      if (F) flagCache.set(key, F);
      try { fs.utimesSync(f, new Date(), new Date()); } catch (e) {}
      return true;
    } catch (e) { return false; }
  }
  function cacheSizeMB() {
    try { const dir = cacheDir(); return fs.readdirSync(dir).reduce((a, n) => a + fs.statSync(path.join(dir, n)).size, 0) / 1048576; } catch (e) { return 0; }
  }

  // Enerji (+ istenirse dolgu ozellikleri) tek gecista, akisli
  async function analyzeMedia(file, stream, key, wantFlags, label) {
    mediaOf.set(key, { file, stream });
    if (!cache.has(key) && loadCache(file, stream, key)) log(`Önbellekten yüklendi (analiz atlandı): ${path.basename(file)}`);
    const needDb = !cache.has(key);
    const needFlags = wantFlags && !flagCache.has(key);
    if (!needDb && !needFlags) return cache.get(key);
    const pr = await probeMedia(file);
    const meter = needDb ? D.makeEnergyMeter() : null;
    const fl = needFlags ? D.makeFeatureStreamer() : null;
    const handlers = [];
    if (meter) handlers.push((a) => meter.push(a));
    if (fl) handlers.push((a) => fl.push(a));
    const r = await streamAudio(file, stream, handlers, label, pr.duration);
    if (cancel) throw new Error('İptal edildi.');
    if (meter && meter.count() > 0) cache.set(key, meter.result());
    if (fl && r.samples > 0 && cache.has(key)) {
      const F = fl.result();
      $('info').textContent = 'Dolgu özellikleri hazırlanıyor...';
      await D.finalizeFeatures(F, cache.get(key), async () => { await tick(); });
      flagCache.set(key, F);
      for (const k of [...statsCache.keys()]) if (k.startsWith(key + '|')) statsCache.delete(k);
    }
    // Ses yarida kesildiyse (bozuk dosya, cikan disk) kisa olcum "tamami bu" diye saklanmaz
    if (r.samples > 0 && r.code !== 0) {
      cache.delete(key); flagCache.delete(key);
      throw new Error(`${T('Ses dosyanın sonuna kadar okunamadı')}: ${path.basename(file)} (${fmt(r.samples / SR)}). ${(r.err || '').trim().slice(-200)}`);
    }
    if (cache.has(key)) saveCache(file, stream, key);
    return cache.get(key) || new Float32Array(0);
  }

  // Ayni adla yeniden kaydedilen video: eski dosyanin olcumleri ve dokumu kullanilmaz
  const stampOf = new Map();
  function freshen(file) {
    let sig = '';
    try { const st = fs.statSync(file); sig = st.size + '|' + Math.round(st.mtimeMs); } catch (e) { return; }
    const old = stampOf.get(file);
    stampOf.set(file, sig);
    if (!old || old === sig) return;
    probeCache.delete(file);
    for (const m of [cache, flagCache, transcripts, statsCache, localCache, protCache, floorCache]) for (const k of [...m.keys()]) if (k.startsWith(file + '#')) m.delete(k);
  }

  function getFillStats(key, thr) {
    const k = key + '|' + thr.toFixed(1);
    if (!statsCache.has(k)) statsCache.set(k, D.featureStats(flagCache.get(key), cache.get(key), thr));
    return statsCache.get(k);
  }

  // ---------- otomatik esik ----------
  function autoThr(key) {
    const db = cache.get(key);
    const bins = new Array(91).fill(0);
    let total = 0;
    for (const c of state.clips) {
      if (c.key !== key) continue;
      const i0 = Math.max(0, Math.floor(c.inPoint / WIN));
      const i1 = Math.min(db.length, Math.ceil(c.outPoint / WIN));
      for (let i = i0; i < i1; i++) {
        const v = db[i];
        if (v <= -85) continue;
        bins[Math.min(90, Math.max(0, Math.round(v + 90)))]++; total++;
      }
    }
    return otsuThreshold(bins, total);
  }

  // Ses tabani (10. yuzdelik, dB): konusma korumasinin "gercekten sessiz mi" kontrolu icin
  const floorCache = new Map();
  function noiseFloor(key) {
    if (floorCache.has(key)) return floorCache.get(key);
    const db = cache.get(key), hist = new Array(101).fill(0);
    let n = 0;
    for (let i = 0; i < db.length; i++) { if (db[i] <= -99) continue; hist[Math.max(0, Math.min(100, Math.round(db[i] + 100)))]++; n++; }
    let acc = 0, f = -60;
    for (let b = 0; b <= 100; b++) { acc += hist[b]; if (acc >= n * 0.1) { f = b - 100; break; } }
    floorCache.set(key, f);
    return f;
  }

  // ---------- plan ----------
  // Sessizlik kesimleri ve dolgu adaylari AYRI tutulur: dolgular onay modunda tek tek secilir.
  function computePlan(p) {
    const thrMap = new Map();
    const getThr = (k) => {
      if (!thrMap.has(k)) thrMap.set(k, p.auto ? autoThr(k) : p.thr);
      return thrMap.get(k);
    };
    const ranges = [], keepsS = [], fills = [];
    let usedLocal = false, rescued = 0;
    const len = (l) => l.reduce((a, x) => a + (x[1] - x[0]), 0);
    for (const c of state.clips) {
      const db = cache.get(c.key), thr = getThr(c.key);
      let thrObj = thr;
      if (p.auto && p.localThr && db.length * WIN > 300) {
        const lk = c.key + '|' + thr.toFixed(1);
        if (!localCache.has(lk)) localCache.set(lk, D.localThresholds(db, thr, 60));
        thrObj = localCache.get(lk); usedLocal = true;
      }
      let cmS = silenceCuts(db, c.inPoint, c.outPoint, thrObj, p);
      // konusma korumasi: Whisper'in duydugu kelimeler (medya zamani) kesimden cikarilir
      const prot = p.protect ? protectFor(c.key, p) : null;
      const unprot = (list, minPiece) => (prot ? sub(norm(list), prot.words).filter(([s, e]) => e - s >= minPiece) : list);
      if (prot) {
        // kesime dusen kelime parcasi gercekten sesliyse korunur; ses tabanindaysa (Whisper zamani kaymis) kesilir
        const thrNum = typeof thr === 'number' ? thr : -40;
        const minPeak = Math.min(noiseFloor(c.key) + 6, thrNum - 6);
        const peak = (a, b) => {
          let mx = -100;
          for (let i = Math.max(0, Math.floor(a / WIN)), n = Math.min(db.length, Math.ceil(b / WIN)); i < n; i++) if (db[i] > mx) mx = db[i];
          return mx;
        };
        const whispers = D.quietSpeech(db, norm(cmS));
        const r = S.applyProtect(norm(cmS), norm(prot.all.concat(whispers)), peak, minPeak, Math.max(0.12, p.minSilence - 2 * p.pad));
        // fisilti kendi cevresindeki tabana gore bulundu: butun dosyanin tepe sinavina sokulmaz, dogrudan korunur
        cmS = sub(norm(r.cuts), norm(whispers.concat(prot.quiet))).filter(([s, e]) => e - s >= 0.12);
        rescued += r.rescued;
      }
      const ctS = norm(cmS).map(([s, e]) => [c.start + (s - c.inPoint), c.start + (e - c.inPoint)]);
      ranges.push([c.start, c.end]);
      for (const k of sub([[c.start, c.end]], ctS)) keepsS.push(k);
      const F = (p.fill || p.breath) ? flagCache.get(c.key) : null;
      if (F && F.nasC) {
        const stats = getFillStats(c.key, thr);
        const toTl = (x) => c.start + (x - c.inPoint);
        if (p.fill) {
          if (p.fillMode === 'learn') {
            const model = getModel();
            for (const cd of D.fillerCandidates(F, db, c.inPoint, c.outPoint, thr, stats, { fillMin: p.fillMin, keepHmm: p.keepHmm })) {
              const pr = D.fillerScore(model, cd.x);
              const s0 = cd.s + 0.05, e0 = cd.e - 0.05;
              if (pr >= 0.6 && e0 > s0) for (const [a, b] of unprot([[s0, e0]], 0.15)) fills.push({ s: toTl(a), e: toTl(b), conf: pr, kind: 1, x: cd.x });
            }
          } else {
            for (const x of D.fillerCuts(F, db, c.inPoint, c.outPoint, thr, stats,
              { fillMin: p.fillMin, fillLevel: p.fillSens, keepHmm: p.keepHmm })) for (const [a, b] of unprot([[x.s, x.e]], 0.15)) fills.push({ s: toTl(a), e: toTl(b), conf: x.conf, kind: 1, x: null });
          }
        }
        if (p.breath) {
          for (const x of D.breathCuts(F, db, c.inPoint, c.outPoint, thr, stats, {})) for (const [a, b] of unprot([[x.s, x.e]], 0.1)) fills.push({ s: toTl(a), e: toTl(b), conf: x.conf, kind: 2, x: null });
        }
      }
    }
    const nr = norm(ranges);
    const f = state.fps;
    const q = (list) => list
      .map(([s, e, c]) => [Math.ceil(s * f - EPS) / f, Math.floor(e * f + EPS) / f, c])
      .filter(([s, e]) => e - s >= 1.99 / f);
    const sil = q(sub(nr, norm(keepsS)));
    const silN = norm(sil.map(([s, e]) => [s, e]));
    fills.sort((x, y) => x.s - y.s);
    const extra = [];
    for (const cd of fills) {
      for (const part of q(sub([[cd.s, cd.e]], silN))) extra.push({ a: part[0], b: part[1], kind: cd.kind, conf: cd.conf, x: cd.x });
    }
    const entries = sil.map(([s, e]) => ({ a: s, b: e, kind: 0, conf: 1, x: null })).concat(extra);
    entries.sort((x, y) => x.a - y.a);
    const total = nr.reduce((a, [s, e]) => a + (e - s), 0);
    return {
      allCuts: entries.map((e) => [e.a, e.b]), kinds: entries.map((e) => e.kind), confs: entries.map((e) => e.conf),
      feats: entries.map((e) => e.x),
      cuts: [], saved: 0, total, thr: getThr(state.clips[0].key),
      fillCount: extra.filter((e) => e.kind === 1).length, breathCount: extra.filter((e) => e.kind === 2).length,
      fillT: extra.map((e) => [e.a, e.b]), local: usedLocal,
      protected: p.protect && state.clips.some((c) => transcripts.has(c.key)), rescued
    };
  }

  // Dahil edilen kesimler: sessizlikler (atlanmadiysa) + dolgular (onay modunda sadece onaylananlar)
  function isOn(i) {
    const k = plan.allCuts[i][0].toFixed(3);
    if (plan.kinds[i] === 2) return decided.get(k) === true; // nefes: her zaman acik onay ister
    if (plan.kinds[i] === 1 && $('fillreview').checked) {
      if (decided.has(k)) return decided.get(k);
      const ap = num('fillauto', 0, 0);
      return ap > 0 && plan.confs[i] * 100 >= ap; // yuksek guvenli dolgular otomatik onayli
    }
    return !excluded.has(k);
  }
  function applyExclusions() {
    plan.cuts = plan.allCuts.filter((_, i) => isOn(i));
    plan.saved = plan.cuts.reduce((s, [a, b]) => s + (b - a), 0);
  }

  // ---------- onizleme ----------
  function drawPreview(r) {
    const cv = $('prev'), g = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H);
    const c = state.clips[0], db = cache.get(c.key);
    let m0 = c.inPoint, m1 = c.outPoint;
    if (viewRange) { m0 = Math.max(c.inPoint, c.inPoint + (viewRange[0] - c.start)); m1 = Math.min(c.outPoint, c.inPoint + (viewRange[1] - c.start)); if (m1 - m0 < 1) { m0 = c.inPoint; m1 = c.outPoint; } }
    const i0 = Math.max(0, Math.floor(m0 / WIN));
    const i1 = Math.min(db.length, Math.ceil(m1 / WIN));
    const n = i1 - i0;
    if (n <= 0) return;
    const y = (v) => H - Math.max(0, Math.min(H, ((v + 80) / 80) * H));
    g.fillStyle = '#5b8def';
    for (let x = 0; x < W; x++) {
      const s = i0 + Math.floor((x * n) / W);
      const e = Math.max(s + 1, i0 + Math.floor(((x + 1) * n) / W));
      let m = -100;
      for (let i = s; i < e && i < i1; i++) if (db[i] > m) m = db[i];
      const top = y(m);
      g.fillRect(x, top, 1, H - top);
    }
    const shade = (list, color) => {
      g.fillStyle = color;
      for (const [s, e] of list) {
        const ms = c.inPoint + (s - c.start), me = c.inPoint + (e - c.start);
        if (me < m0 || ms > m1) continue;
        const x0 = ((ms / WIN - i0) / n) * W, x1 = ((me / WIN - i0) / n) * W;
        g.fillRect(Math.max(0, x0), 0, Math.max(1, Math.min(W, x1) - Math.max(0, x0)), H);
      }
    };
    shade(r.cuts, 'rgba(239,68,68,0.35)');      // sessizlik: kirmizi
    shade(r.fillT, 'rgba(249,115,22,0.55)');    // dolgu sesi: turuncu
    g.strokeStyle = '#facc15';
    g.beginPath(); g.moveTo(0, y(r.thr)); g.lineTo(W, y(r.thr)); g.stroke();
  }

  let focusOn = false; // is surerken Premiere'in kendini one atmasini engelleyen gozcu (js/focus.js)
  function setButtons() {
    if (window.ACFOCUS && !!busy !== focusOn) { focusOn = !!busy; if (focusOn) window.ACFOCUS.start(); else window.ACFOCUS.stop(); }
    const has = !!(plan && plan.cuts.length);
    $('apply').disabled = busy || !(resume || has);
    $('apply').textContent = resume ? `Devam et (${resume.remaining.length} kesim kaldı)` : '2) Kes';
    $('mark').disabled = busy || !(plan && plan.allCuts.length) || !!resume;
    $('xmlseq').disabled = busy || !has || !!resume;
    $('oneclick').disabled = busy;
    $('censfind').disabled = busy; $('subonly').disabled = busy;
    $('censapply').disabled = busy || !censorState || !!censorState.applied || !censorState.items.some((w) => w.on);
  }

  // ---------- asama gostergesi + sonuc kartlari ----------
  function setStage(n) {
    ['s1', 's2', 's3'].forEach((id, i) => { $(id).className = i + 1 < n ? 'done' : (i + 1 === n ? 'cur' : ''); });
  }
  function clearCards() {
    $('c_cuts').textContent = '–'; $('c_gain').textContent = '–'; $('c_gainp').textContent = 'kazanç'; $('c_new').textContent = '–'; $('c_thr').textContent = '–';
    $('pempty').style.display = 'flex';
  }
  function updateCards() {
    const pct = plan.total > 0 ? (100 * plan.saved) / plan.total : 0;
    $('c_cuts').textContent = String(plan.cuts.length);
    $('c_gain').textContent = fmt(plan.saved);
    $('c_gainp').textContent = `−%${pct.toFixed(0)} kazanç`;
    $('pempty').style.display = 'none';
    $('c_new').textContent = fmt(plan.total - plan.saved);
    $('c_thr').textContent = `${Math.round(plan.thr)} dB`;
  }
  function updateInfo() {
    updateCards();
    const pct = plan.total > 0 ? (100 * plan.saved) / plan.total : 0;
    const fOn = plan.allCuts.reduce((n, _, i) => n + (plan.kinds[i] === 1 && isOn(i) ? 1 : 0), 0);
    const extras = [];
    if (plan.fillCount) extras.push(`${plan.fillCount} dolgu bulundu${$('fillreview').checked ? `, ${fOn} onaylı` : ''}`);
    if (plan.breathCount) extras.push(`${plan.breathCount} nefes adayı`);
    const fillTxt = extras.length ? ` (${extras.join(', ')})` : '';
    const skipTxt = !$('fillreview').checked && plan.allCuts.length !== plan.cuts.length ? `, ${plan.allCuts.length - plan.cuts.length} atlandı` : '';
    const many = plan.cuts.length > 400 ? ' · çok kesim: "Yeni sequence (hızlı)" önerilir' : '';
    $('info').textContent = plan.cuts.length
      ? `${plan.cuts.length} kesim${fillTxt}${skipTxt} · ${fmt(plan.total)} → ${fmt(plan.total - plan.saved)} (-%${pct.toFixed(0)}) · eşik ${plan.thr.toFixed(0)} dB${plan.local ? ' (bölgesel)' : ''}` +
        (plan.protected ? ` · ${plan.rescued.toFixed(1)} sn konuşma korundu` : (readParams().protect ? ' · ⚠ konuşma koruması YOK' : '')) + many
      : 'Kesilecek bir şey yok. Ayarları değiştirmeyi dene.';
  }

  function renderCutList() {
    const box = $('cutlist');
    if (!$('cutdet').open) return;
    if (!plan) { box.innerHTML = ''; return; }
    const fi = [], bi = [], si = [];
    plan.allCuts.forEach((_, i) => (plan.kinds[i] === 1 ? fi : plan.kinds[i] === 2 ? bi : si).push(i));
    const row = (i, withPlay) => {
      const [a, b] = plan.allCuts[i];
      const on = isOn(i);
      const conf = plan.kinds[i] ? ` · %${Math.round(plan.confs[i] * 100)}` : '';
      return `<div class="cr${on ? '' : ' off'}"><input type="checkbox" data-i="${i}"${on ? ' checked' : ''}>${withPlay ? `<b class="pl" data-play="${i}" title="Ham sesi dinle">▶</b>` : ''}<b class="pl" data-res="${i}" title="Kesilmiş halini dinle">▷</b><span data-t="${a}">${fmtT(a)} · ${(b - a).toFixed(2)} sn${conf}</span></div>`;
    };
    const rows = [];
    const section = (title, list, withPlay, note) => {
      if (!list.length) return;
      rows.push(`<div class="hd">${title} (${list.length})${note || ''}</div>`);
      for (const i of list.slice(0, 300)) rows.push(row(i, withPlay));
      if (list.length > 300) rows.push(`<div class="cr off">… ${list.length - 300} tane daha</div>`);
    };
    section('Dolgu sesleri', fi, true, $('fillreview').checked ? ' — kesilecekleri işaretle' : '');
    section('Nefes sesleri', bi, true, ' — kesilecekleri işaretle');
    section('Sessizlikler', si, false, '');
    box.innerHTML = rows.join('');
  }

  function refresh() {
    if (!state || resume) return;
    plan = computePlan(readParams());
    applyExclusions();
    if ($('auto').checked) $('db').value = Math.round(plan.thr);
    updateUi();
    updateInfo();
    if (plan.fillCount && $('fillreview').checked && !$('cutdet').open) $('cutdet').open = true;
    renderCutList();
    drawPreview(plan);
    setButtons();
  }
  function scheduleRefresh(ms) {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => { if (state && !busy && !resume) refresh(); }, ms);
  }

  // ---------- klipleri al (sayfa sayfa) ----------
  let fetchErr = '';
  async function fetchClips(forceA1) {
    fetchErr = '';
    const src = forceA1 ? 'a1' : $('src').value;
    let mode = src === 'sel' ? 'sel' : 'trk';
    const ti = mode === 'sel' ? 0 : parseInt(src.slice(1), 10) - 1;
    if (mode === 'sel') { // hicbir klip secili degilse butun video (A1) dinlenir, is hata vermeden calisir
      const n = parseInt(String(await evalJSX('(function(){try{return userSelection(app.project.activeSequence).length;}catch(e){return -1;}})()')), 10);
      if (n === 0) { mode = 'trk'; log('ℹ ' + T('Seçili klip yok: tüm video (A1) kullanılıyor.')); }
    }
    let off = 0, total = Infinity, seqId = null, fps = 0, skipped = 0;
    const skip = { nested: 0, speed: 0, nomedia: 0 };
    const all = [];
    while (off < total) {
      const raw = await evalJSXTimeout(`getClipsPage("${mode}",${ti},${off},${PAGE})`, 300000);
      let info;
      try { info = JSON.parse(raw); } catch (e) { fetchErr = 'Premiere yanıtı okunamadı: ' + String(raw).slice(0, 200); log('⚠ ' + fetchErr); return null; }
      if (info.error) { fetchErr = info.error; log('⚠ ' + info.error); return null; }
      if (seqId && info.seqId !== seqId) { fetchErr = I18N.tx('Aktif sequence değişti, işlem durduruldu. Doğru sequence\'i açıp tekrar analiz et.'); log('⚠ ' + fetchErr); return null; }
      total = info.total; seqId = info.seqId; fps = info.fps; skipped += info.skipped;
      if (info.skip) for (const k of Object.keys(skip)) skip[k] += info.skip[k] || 0;
      for (const c of info.clips) all.push(c);
      off += PAGE;
      if (total > PAGE) { $('info').textContent = `Klipler okunuyor ${Math.min(off, total)}/${total}`; await tick(); }
    }
    const stream = Math.max(1, Math.round(num('astream', 1, 1)));
    const useAuto = stream === 1 && autoStreams.size > 0;
    // ayni klibin video+ses parcalari tek sayilsin
    const seen = new Set(), clips = [], stamped = new Set();
    for (const c of all) {
      const k = [c.media, c.start.toFixed(4), c.end.toFixed(4), c.inPoint.toFixed(4)].join('|');
      if (seen.has(k)) continue;
      seen.add(k);
      if (!stamped.has(c.media)) { stamped.add(c.media); freshen(c.media); }
      c.stream = (useAuto && autoStreams.get(c.media)) || stream;
      c.key = c.media + '#' + c.stream;
      clips.push(c);
    }
    // tasinmis / silinmis kaynak: ffmpeg'in anlasilmaz hatasi yerine hangi dosyanin eksik oldugu yazilir
    const lost = [...new Set(clips.map((c) => c.media))].filter((m) => !fs.existsSync(m));
    if (lost.length) {
      fetchErr = `${T('Kaynak dosya bulunamadı')}: ${lost.slice(0, 3).map((m) => path.basename(m)).join(', ')}. ${T('Dosya taşınmış ya da silinmiş; Premiere\'de klibe sağ tıklayıp medyayı yeniden bağla.')}`;
      log('⚠ ' + fetchErr);
      return null;
    }
    // secimdeki sessiz dosyalar (ses akisi olmayan video) dinlenemez; hepsi sessizse tum video kullanilir
    if (mode === 'sel' && clips.length) {
      const silent = new Set();
      for (const m of new Set(clips.map((c) => c.media))) {
        const pr = await probeMedia(m);
        if (!pr.audio.length && (pr.video || pr.duration > 0)) silent.add(m);
      }
      const heard = clips.filter((c) => !silent.has(c.media));
      if (!heard.length) { log('ℹ ' + T('Seçili kliplerde ses yok: tüm video (A1) kullanılıyor.')); return fetchClips(true); }
      if (heard.length < clips.length) { clips.length = 0; for (const c of heard) clips.push(c); }
    }
    const tw = num('testwin', 0, 0) * 60;
    if (tw > 0 && clips.length) {
      const t0 = Math.min(...clips.map((c) => c.start)), lim = t0 + tw;
      const cut = clips.filter((c) => c.start < lim).map((c) => (c.end > lim ? Object.assign({}, c, { end: lim, outPoint: c.inPoint + (lim - c.start) }) : c));
      log(`ℹ DENEME MODU: sadece ilk ${fmt(tw)} işleniyor (${cut.length}/${clips.length} klip). Ayarları denedikten sonra deneme süresini 0 yap.`);
      clips.length = 0; for (const c of cut) clips.push(c);
    }
    if (clips.length > 2000) log(`ℹ ${clips.length} parçalı klip bulundu. Büyük timeline: işlem birkaç dakika sürebilir, panel çalışmaya devam eder.`);
    let tracks = [];
    try { const tr = JSON.parse(await evalJSX(`getSourceTracks("${mode}",${ti})`)); if (tr.tracks) tracks = tr.tracks; } catch (e) {}
    return { info: { seqId, fps, skipped, skip, total }, clips, stream, tracks };
  }

  // Atlanan klip nedenleri (ic ice sequence, hizi degistirilmis, medyasiz, sessiz)
  function skipText(sk, silent) {
    const p = [];
    if (sk && sk.nested) p.push(`${sk.nested} ${T('iç içe sequence')}`);
    if (sk && sk.speed) p.push(`${sk.speed} ${T('hızı değiştirilmiş')}`);
    if (sk && sk.nomedia) p.push(`${sk.nomedia} ${T('medyasız (yazı, ayar katmanı)')}`);
    if (silent > 0) p.push(`${silent} ${T('sessiz (ses akışı yok)')}`);
    return p.join(', ') || T('medyasız veya hızı değiştirilmiş');
  }
  function noClipsMsg(info, nClips) {
    if (!info.total) return T('Timeline\'da klip yok.');
    return `${T('İşlenecek sesli klip yok')}: ${skipText(info.skip, nClips)}. ${T('İç içe sequence\'leri açıp (ya da hızı 100% yapıp) tekrar dene; ses akışı ayarını kontrol et.')}`;
  }

  // ---------- analiz ----------
  $('analyze').onclick = async () => {
    if (busy) return;
    busy = true; busyTitle = T('Analiz ediliyor'); cancel = false; plan = null; state = null; resume = null; viewRange = null; excluded.clear(); setStage(1); clearCards();
    setButtons(); $('info').textContent = ''; $('summary').textContent = ''; setProgress(0);
    $('stop').style.display = 'block';
    const anT0 = Date.now();
    try {
      const f = await fetchClips();
      if (!f) { lastOutcome = { type: 'fail', msg: fetchErr || T('Kaynak okunamadı, Kayıt sekmesine bak.') }; return; }
      const { info, clips } = f;
      // eski analizlerin belegini bosalt (uzun videolarda bellek)
      const keep = new Set(clips.map((c) => c.key));
      for (const k of [...cache.keys()]) if (!keep.has(k)) cache.delete(k);
      for (const k of [...flagCache.keys()]) if (!keep.has(k)) flagCache.delete(k);
      statsCache.clear(); decided.clear(); localCache.clear(); protCache.clear(); floorCache.clear();

      const wantFlags = $('fill').checked || $('breath').checked;
      // her dosya kendi ses akisiyla: "Hepsini yap" konusmanin oldugu akisi dosya basina secebilir
      const sources = [...new Map(clips.map((c) => [c.key, c])).values()];
      const ok = new Set();
      let idx = 0;
      for (const { media: m, stream, key } of sources) {
        ++idx;
        const pr = await probeMedia(m);
        if (pr.audio.length > 1 && idx === 1) log(`ℹ Bu dosyada ${pr.audio.length} ses akışı var, ${stream}. akış analiz ediliyor. Mikrofon başka akıştaysa "Ses akışı" ayarını değiştir.`);
        if (pr.duration > 6 * 3600) log(`ℹ Çok uzun medya (${fmt(pr.duration)}). Analiz birkaç dakika sürebilir${wantFlags ? ' (dolgu taraması ek süre ister)' : ''}; Durdur ile iptal edebilirsin.`);
        const label = `Ses okunuyor (${idx}/${sources.length})`;
        const arr = await analyzeMedia(m, stream, key, wantFlags, label);
        if (arr.length > 0) ok.add(key);
        else log(`⚠ Ses yok (akış ${stream}), atlandı: ` + path.basename(m));
      }
      const usable = clips.filter((c) => ok.has(c.key));
      if (info.skipped) log(`ℹ ${info.skipped} ${T('öğe atlandı')} (${skipText(info.skip, clips.length - usable.length)}).`);
      if (!usable.length) { const msg = noClipsMsg(info, clips.length); log('⚠ ' + msg); lastOutcome = { type: 'fail', msg }; return; }
      if ($('protect').checked) {
        // Kelime zamanli transkript + VAD konusma araliklari (tek calistirma). Sadece VAD, oyun sesli kayitlarda
        // kisik konusmayi kaciriyor (test edildi); kelime yutmamak icin ikisi birlikte kullanilir.
        const full = $('subs').checked || $('cens').checked; // sonra altyazi/sansur da ayni transkripti kullanir
        try { for (const g of mediaGroups(usable)) await getTranscript(g, T('Konuşma koruması'), full); }
        catch (e) {
          if (cancel) throw e;
          log('⚠ Konuşma koruması çalışmadı: ' + e.message + ' — koruma OLMADAN devam ediliyor, kesimleri kontrol et.');
        }
      }
      await ensureSeq(info.seqId);
      const endAt = parseFloat(await evalJSX('getSeqEnd()'));
      state = { seqId: info.seqId, fps: info.fps, clips: usable, endAt, tracks: f.tracks, analyzeMs: Date.now() - anT0 };
      log(`${usable.length} klip analiz edildi.`);
      busy = false;
      refresh();
      setStage(2);
    } catch (e) {
      log('⚠ ' + e.message);
      lastOutcome = { type: 'fail', msg: e.message };
    } finally {
      busy = false;
      $('stop').style.display = 'none';
      setButtons();
    }
  };

  // ---------- kesme (dayanikli: yeniden dene / atla / devam et) ----------
  // Premiere'in bolemedigi track yuzunden yapilmayan kesimler (senkron bozulmasin): atlananlara yazilir
  function dropSkipped(job, chunk, list) {
    for (const i of String(list || '').split(',').filter(Boolean)) {
      const c = chunk[+i];
      if (!c) continue;
      job.dropped.push(c); job.doneCount--; job.savedDone -= c[1] - c[0];
    }
  }
  const REOPEN_MAX = 5;
  async function runCutJob(job) {
    let chunkSize = job.chunkSize || 8, fails = 0;
    const total = job.allCuts.length, startDone = job.doneCount, t0 = Date.now();
    while (job.remaining.length && !cancel) {
      const n = Math.min(chunkSize, job.remaining.length);
      const chunk = job.remaining.slice(job.remaining.length - n);
      const ts = Date.now();
      job.t0 = job.t0 || ts;
      let r;
      try {
        r = String(await evalJSXTimeout('applyChunk(' + JSON.stringify({ seqId: job.seqId, fps: job.fps, cuts: chunk, ripple: job.ripple }) + ')', 300000));
      } catch (e) {
        // Premiere cevap vermedi: kac kesimin yapildigi bilinmiyor, ayni zamanlarla yeniden denemek konusma silebilir
        job.fatal = true;
        job.fatalMsg = T('Premiere cevap vermedi, kesim yarıda durduruldu. Ctrl+Z ile geri al ya da yedek sequence\'i aç, sonra yeniden analiz et.');
        log('⚠ ' + e.message + ' ' + job.fatalMsg);
        break;
      }
      const parts = r.split('|');
      if (parts[0] === 'OK') {
        job.remaining.length -= n;
        job.doneCount += n;
        job.savedDone += chunk.reduce((a, [s, e]) => a + (e - s), 0);
        dropSkipped(job, chunk, parts[6]);
        job.locked = Math.max(job.locked, parseInt(parts[2] || '0', 10) || 0);
        // Premiere "tamam" dedi ama hic klip silinmediyse kesim yerine dusmemis demektir (zaman kaymasi?)
        if ((parseInt(parts[1], 10) || 0) === 0 && !parts[6]) job.noop = (job.noop || 0) + n;
        job.razorFail = (job.razorFail || 0) + (parseInt(parts[3] || '0', 10) || 0);
        // 60 fps ustu: razor'un hangi kare tabaniyla dogru yere dustugu, yanlis yere dusen kesimler, son razor hatasi
        if (parts[4] && +parts[4] > 0) job.razorBase = +parts[4];
        job.razorMiss = (job.razorMiss || 0) + (parseInt(parts[5] || '0', 10) || 0);
        if (parts[7]) job.razorErr = parts.slice(7).join('|');
        fails = 0;
        job.reopened = 0;
        job.consecBad = [];
        const dt = Date.now() - ts;
        job.activeMs = (job.activeMs || 0) + dt;
        if (dt < 2500) chunkSize = Math.min(48, chunkSize + 4);
        else if (dt > 20000) chunkSize = Math.max(2, Math.floor(chunkSize / 2));
        job.chunkSize = chunkSize;
        setProgress(job.doneCount / total);
        const rate = (job.doneCount - startDone) / Math.max(1, (Date.now() - t0) / 1000);
        $('info').textContent = `Kesiliyor ${job.doneCount}/${total} · kalan ~${fmt(job.remaining.length / Math.max(rate, 0.01))}`;
        M.done = job.doneCount; M.saved = job.savedDone; M.rate = rate;
        M.liveRemain = (job.remaining.length / Math.max(rate, 0.01)) * 1000; M.liveAt = Date.now();
        renderModal();
      } else {
        const msg = parts[1] || r;
        if (/sequence (degisti|değişti|changed)/i.test(msg)) {
          // applyChunk hicbir seye dokunmadan dondu: dogru sequence geri acilip ayni kesimlerden surer
          const back = (job.reopened = (job.reopened || 0) + 1) <= REOPEN_MAX && await ensureSeq(job.seqId).then(() => true, () => false);
          if (back) continue;
          log('⚠ ' + msg); job.fatal = true; break;
        }
        // hatadan once biten kesimler listeden duser: saglari kaydi, bir daha uygulanirsa konusma silinir
        const did = Math.min(n, parseInt(parts[2], 10) || 0);
        if (did) {
          job.remaining.length -= did; job.doneCount += did; fails = 0;
          job.savedDone += chunk.slice(n - did).reduce((a, [s, e]) => a + (e - s), 0);
          dropSkipped(job, chunk, parts[3]);
        }
        fails++;
        log(`⚠ Kesim hatası: ${String(msg).slice(0, 140)}`);
        if (fails <= 2) { log(`  Yeniden deneniyor (${fails}/2)...`); await sleep(1500 * fails); continue; }
        if (did) continue;
        if (n > 1) { log('  Tek tek denenecek.'); chunkSize = 1; job.chunkSize = 1; fails = 0; continue; }
        const bad = chunk[0];
        job.dropped.push(bad);
        job.consecBad.push(bad);
        job.remaining.length -= 1;
        fails = 0;
        if (job.consecBad.length >= 4) {
          // art arda hata: Premiere'de sistematik bir sorun var, kesimleri geri koy ve dur
          for (const b of job.consecBad) job.dropped.splice(job.dropped.indexOf(b), 1);
          for (const b of job.consecBad.slice().reverse()) job.remaining.push(b);
          job.consecBad = [];
          job.stalled = true;
          log('⚠ Art arda 4 kesim başarısız oldu, durdum. Premiere\'de bir sorun olabilir (kilitli track? başka bir işlem?). Sorun çözülünce "Devam et".');
          break;
        }
        log(`⚠ Bu kesim atlandı (${fmtT(bad[0])}). Devam ediliyor.`);
      }
      await tick();
    }
  }

  // ---------- on kontrol (Hepsini yap ve hizli mod) ----------
  const COMPLEX_TEXT = () => ({
    upper: T('V2/A2 ve üstündeki klipler'), files: T('ayrı mikrofon / video dosyaları'), nomedia: T('ayar katmanı / yazı gibi medyasız klipler'),
    captions: T('altyazı track\'i'), speed: T('hızı değiştirilmiş klipler'), nested: T('iç içe sequence\'ler')
  });
  // Hizli modun dusurecegi icerik listesi; okunamazsa guvenli taraf: yerinde kesim
  async function complexReasons() {
    let r = null, raw = '';
    try { raw = String(await evalJSXTimeout('seqComplexity()', 120000)); r = JSON.parse(raw); }
    catch (e) { r = null; log(`⚠ ${T('Sequence içeriği kontrol edilemedi')}: ${(e && e.message) || raw.slice(0, 200)}`); }
    if (r && r.error) log(`⚠ ${T('Sequence içeriği kontrol edilemedi')}: ${r.error}`);
    if (!r || r.error || !r.reasons) return { list: [T('sequence içeriği okunamadı')], lockedClips: 0 };
    const tx = COMPLEX_TEXT();
    const list = Object.keys(tx).filter((k) => r.reasons[k] > 0).map((k) => `${tx[k]} (${r.reasons[k]})`);
    if (list.length && Array.isArray(r.names) && r.names.length) log(`ℹ ${T('Hızlı modu engelleyen dosyalar')}: ${r.names.join(', ')}`);
    return { list, lockedClips: r.lockedClips || 0 };
  }
  // A1'de olup bu analizde olmayan (secilmemis / deneme araligi disinda) klip var mi
  async function leavesOut(clips) {
    const id = (c) => `${c.media}|${(+c.start).toFixed(2)}|${(+c.end).toFixed(2)}`, have = new Set(clips.map(id));
    try {
      for (let off = 0, total = 1; off < total; off += PAGE) {
        const info = JSON.parse(await evalJSXTimeout(`getClipsPage("trk",0,${off},${PAGE})`, 300000));
        if (info.error || info.clips.some((c) => !have.has(id(c)))) return true;
        total = info.total;
      }
    } catch (e) { return true; }
    return false;
  }
  // Yedek sequence her calismada degil, sequence basina BIR kez alinir (Project paneli "Copy" ile dolmasin)
  const BK_KEY = 'coliezautocut_backups';
  async function backupOnce(seqId) {
    let done = [];
    try { done = JSON.parse(localStorage.getItem(BK_KEY) || '[]'); } catch (e) { done = []; }
    if (done.indexOf(seqId) >= 0) { log('ℹ ' + T('Bu sequence\'in yedeği daha önce alınmış, tekrar alınmadı.')); return 'OK|once'; }
    const r = String(await evalJSX('backupSequence(' + JSON.stringify(seqId) + ')'));
    if (r.indexOf('OK') === 0) { try { localStorage.setItem(BK_KEY, JSON.stringify(done.concat([seqId]).slice(-300))); } catch (e) { /* kayit olmasa da yedek alindi */ } }
    return r;
  }

  // ffmpeg'in ham PCM ciktisini bellekte toplar (kisa olcumler icin)
  // timeoutMs dolarsa surec oldurulur ve null doner (bozuk / agdaki dosyada panel takilmasin)
  const FFPCM_TIMEOUT = 60000;
  function ffPcm(args, timeoutMs) {
    return new Promise((resolve) => {
      let p;
      try { p = spawn(ffmpegPath(), args, { windowsHide: true }); } catch (e) { resolve(null); return; }
      procs.add(p);
      if (window.ACPOWER) window.ACPOWER.track(p);
      const bufs = [];
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; try { p.kill(); } catch (e) { /* zaten bitti */ } }, timeoutMs || FFPCM_TIMEOUT);
      p.stdout.on('data', (d) => bufs.push(d));
      p.stderr.on('data', () => {});
      p.on('error', () => { clearTimeout(timer); procs.delete(p); resolve(null); });
      p.on('close', (code) => { clearTimeout(timer); procs.delete(p); resolve(code === 0 && !timedOut ? Buffer.concat(bufs) : null); });
    });
  }
  // Konusma puani: konusmanin hece ritmi (2-8 Hz zarf modulasyonu) + duraklamalar (genis dinamik aralik).
  // Oyun sesi / muzik surekli oldugu icin dusuk puan alir. 8 kHz, 20 ms kareler.
  const SPEECH_FR = 160, SPEECH_BLOCK = 256;
  function speechScore(buf) {
    if (!buf || buf.length < SPEECH_FR * 2 * 50) return 0;
    const x = new Int16Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + (buf.length & ~1)));
    const n = Math.floor(x.length / SPEECH_FR), env = new Float64Array(n), db = [];
    for (let i = 0; i < n; i++) {
      let e = 0;
      for (let j = i * SPEECH_FR; j < (i + 1) * SPEECH_FR; j++) e += x[j] * x[j];
      e /= SPEECH_FR;
      env[i] = Math.sqrt(e);
      db.push(10 * Math.log10(e / 1073741824 + 1e-10));
    }
    db.sort((a, b) => a - b);
    const p10 = db[Math.floor(n * 0.1)], p90 = db[Math.floor(n * 0.9)];
    if (p90 < -50) return 0; // neredeyse sessiz akis
    let mod = 0, blocks = 0;
    for (let b = 0; b + SPEECH_BLOCK <= n; b += SPEECH_BLOCK) {
      let mean = 0;
      for (let i = 0; i < SPEECH_BLOCK; i++) mean += env[b + i];
      mean /= SPEECH_BLOCK;
      let band = 0, tot = 0;
      for (let k = 1; k < SPEECH_BLOCK / 2; k++) {
        let re = 0, im = 0;
        for (let i = 0; i < SPEECH_BLOCK; i++) { const v = env[b + i] - mean, a = (2 * Math.PI * k * i) / SPEECH_BLOCK; re += v * Math.cos(a); im -= v * Math.sin(a); }
        const pw = re * re + im * im, hz = (k * 50) / SPEECH_BLOCK;
        tot += pw;
        if (hz >= 2 && hz <= 8) band += pw;
      }
      if (tot > 0) { mod += band / tot; blocks++; }
    }
    return (blocks ? mod / blocks : 0) * Math.min(1, Math.max(0, (p90 - p10) / 20));
  }
  const SPEECH_WIN = 12, SPEECH_MAX_STREAMS = 6, SPEECH_MARGIN = 1.15;
  const SPEECH_FLOOR = 0.08; // butun akislar bunun altindaysa konusma bulunamadi demektir (otomatik secim yapilmaz)
  async function pickSpeechStream(file, pr) {
    const dur = pr.duration || 0, n = Math.min(SPEECH_MAX_STREAMS, pr.audio.length);
    const at = dur > SPEECH_WIN * 4 ? [0.25, 0.5, 0.75].map((r) => dur * r) : [0];
    const scores = [];
    let failed = 0;
    for (let i = 0; i < n; i++) {
      if (cancel) return { stream: 1, scores, failed, weak: true };
      const ins = [], lbl = [];
      at.forEach((t, k) => { ins.push('-ss', t.toFixed(2), '-t', String(SPEECH_WIN), '-i', file); lbl.push(`[${k}:a:${i}]`); });
      const fc = `${lbl.join('')}concat=n=${at.length}:v=0:a=1,highpass=f=250,lowpass=f=3800[a]`;
      const buf = await ffPcm(['-v', 'error', '-nostdin', ...ins, '-filter_complex', fc, '-map', '[a]', '-ac', '1', '-ar', '8000', '-f', 's16le', '-']);
      if (!buf) failed++;
      scores.push(speechScore(buf));
    }
    let best = 0;
    for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i;
    if (best > 0 && scores[best] < scores[0] * SPEECH_MARGIN) best = 0; // belirgin fark yoksa varsayilan kalir
    const weak = !scores.length || scores[best] < SPEECH_FLOOR;
    if (weak) best = 0; // konusma hicbir akista belirgin degil: varsayilan (1. akis)
    return { stream: best + 1, scores, failed, weak };
  }
  // Hepsini yap on kontrolunun dosya basina sectigi ses akislari (yalnizca "Ses akışı" ayari 1 iken kullanilir)
  const autoStreams = new Map();
  const setAutoStreams = (m) => { autoStreams.clear(); if (m) for (const [k, v] of m) autoStreams.set(k, v); };

  // Hepsini yap on kontrolu: klipler BIR kez okunur. Kullanilabilir klip yoksa tek ve acik mesaj. Birden cok ses akisli
  // dosyada "Ses akışı" ayari varsayilandaysa (1) konusmanin oldugu akis secilir (1. akis oyun sesi olabilir).
  async function preflight() {
    const f = await fetchClips();
    if (!f) return { ok: false, msg: fetchErr || T('Kaynak okunamadı, Kayıt sekmesine bak.') };
    if (!f.clips.length) return { ok: false, msg: noClipsMsg(f.info, 0) };
    const medias = [...new Set(f.clips.map((c) => c.media))], probes = new Map();
    for (const m of medias) probes.set(m, await probeMedia(m));
    const usable = f.clips.filter((c) => probes.get(c.media).audio.length > 0);
    if (f.info.skipped || usable.length < f.clips.length) log(`ℹ ${f.info.skipped + f.clips.length - usable.length} ${T('öğe atlandı')} (${skipText(f.info.skip, f.clips.length - usable.length)}).`);
    if (!usable.length) return { ok: false, msg: noClipsMsg(f.info, f.clips.length) };
    const streams = new Map();
    if (String($('astream').value).trim() === '1') {
      // her cok akisli dosya icin ayri (ayri kayitlarda konusma farkli akista olabilir)
      const multi = [...new Set(usable.map((c) => c.media))].filter((m) => probes.get(m).audio.length > 1);
      for (const m of multi) {
        if (cancel) break;
        $('info').textContent = T('Konuşmanın olduğu ses akışı aranıyor');
        const r = await pickSpeechStream(m, probes.get(m));
        log(`ℹ ${path.basename(m)}: ${probes.get(m).audio.length} ${T('ses akışı')} · ${T('konuşma puanları')} ${r.scores.map((x, i) => `${i + 1}=${x.toFixed(2)}`).join(' ')} → ${r.stream}. ${T('akış kullanılıyor')}${r.stream === 1 ? '' : ' ' + T('("Ses akışı" ayarı bu iş için değiştirildi)')}.`);
        if (r.failed) log(`⚠ ${path.basename(m)}: ${r.failed} ${T('ses akışı okunamadı, puanı 0 sayıldı.')}`);
        if (r.weak) log(`⚠ ${path.basename(m)}: ${T('Konuşmanın olduğu ses akışı otomatik bulunamadı, 1. akış kullanılıyor. Yanlışsa "Ses akışı" ayarını elle seç.')}`);
        if (r.stream > 1) streams.set(m, r.stream);
      }
    }
    setAutoStreams(streams);
    return { ok: true, clips: usable.length, media: usable[0].media, stream: streams.size ? Math.max(...streams.values()) : 0, streams };
  }

  // ---------- hizli mod: yeni sequence (XML) ----------
  // Kesilmis sequence'in adi: "<ad> (kesilmiş)" / "(cut)". Eski surumun "(Coliez)" eki de taninir; ek ust uste binmez (jsx/tools.jsx toolWorkInfo ile ayni)
  const CUT_TAG = '\\((?:Coliez|kesilmiş|cut)\\)';
  function cutName(name) {
    const base = String(name || '').replace(new RegExp(`(?:\\s*${CUT_TAG})+\\s*$`), '').trim() || 'Video';
    return `${base} (${I18N.lang === 'en' ? 'cut' : 'kesilmiş'})`;
  }
  // Premiere'de binlerce razor/ripple yerine tek bir iceri aktarma. Orijinal sequence'e dokunmaz.
  // Donus: {ok, name, seqId, end (beklenen uzunluk)} | {ok: false} (sequence olusmadi) | {ok: false, stop: mesaj} (olustu ya da
  // olusmus olabilir: orijinali yerinde kesmeye GECILMEZ)
  async function buildAndImportXml(clips, cuts, fps, seqId) {
    await ensureSeq(seqId);
    const fmtInfo = JSON.parse(await evalJSX('getSeqFormat()'));
    if (fmtInfo.error) { log('⚠ ' + fmtInfo.error); return { ok: false }; }
    const pieces = D.postCutPieces(clips, cuts, true);
    const medias = [...new Set(clips.map((c) => c.media))];
    const media = [];
    for (const m of medias) {
      const pr = await probeMedia(m);
      const channels = Math.min(16, pr.audio.reduce((a, s) => a + s.channels, 0));
      media.push({
        path: m, name: path.basename(m), duration: pr.duration, hasVideo: !!pr.video,
        channels, rate: (pr.audio[0] && pr.audio[0].rate) || 48000, pieces: pieces.filter((p) => p.media === m)
      });
    }
    const xml = D.buildXmeml({
      name: cutName(fmtInfo.name), fps, width: fmtInfo.w, height: fmtInfo.h,
      audioRate: fmtInfo.audioRate || 48000, media
    });
    const file = path.join(outDir(), `sequence_${stamp()}.xml`);
    fs.writeFileSync(file, xml, 'utf8');
    log(`XML yazıldı (${pieces.length} parça): ${file}`);
    log('Premiere XML\'i içeri alıyor, çok kesimde bu birkaç dakika sürebilir...');
    let r = '';
    try { r = String(await evalJSXTimeout('importXml(' + JSON.stringify({ path: file, name: cutName(fmtInfo.name) }) + ')', 1800000)); }
    catch (e) { log('⚠ ' + e.message); }
    const q = r.split('|'), name = q.slice(2).join('|');
    let opened = q[0] === 'OK';
    if (q[0] === 'NOACT') opened = await ensureSeq(q[1]).then(() => true, () => false);
    if (opened) {
      log(`✔ Yeni sequence oluşturuldu: "${name}". Orijinal sequence'e dokunulmadı. (Müzik / B-roll / efektler taşınmaz.)`);
      return { ok: true, name, seqId: q[1], end: pieces.reduce((a, p) => Math.max(a, p.tStart + p.mEnd - p.mStart), 0) };
    }
    if (q[0] !== 'ERR') {
      const stop = q[0] === 'NOACT' ? `${T('Kesilmiş sequence oluşturuldu ama açılamadı. Orijinal videona dokunulmadı. Project panelinden şu sequence\'i çift tıklayıp aç')}: ${name}`
        : T('Premiere kesilmiş sequence\'i oluştururken cevap vermedi. Orijinal videona dokunulmadı. Premiere\'i kontrol edip tekrar dene.');
      log('⚠ ' + stop);
      return { ok: false, stop };
    }
    log('⚠ Premiere XML\'i içeri alamadı: ' + (q[1] || r) + '\n  XML dosyasını File > Import ile elle içeri alabilirsin: ' + file);
    return { ok: false };
  }

  // Calisilan sequence gercekten kesilmis olan mi: uzunlugu kesimden sonra beklenenle tutmali (yanlis videoya islenmesin)
  const LEN_TOL_SEC = 3, LEN_TOL_SHARE = 0.01;
  async function checkCutLength(want) {
    const end = parseFloat(await evalJSX('getSeqEnd()'));
    if (!(want > 0) || !(end > 0) || Math.abs(end - want) <= Math.max(LEN_TOL_SEC, want * LEN_TOL_SHARE)) return;
    throw new Error(`${T('Açık sequence kesilmiş video değil: başka bir videoya dokunulmasın diye durduruldu.')} (${fmt(end)}, ${T('beklenen')} ${fmt(want)})`);
  }

  let LASTREPORT = null;
  function writeReport(job) {
    try {
      const rows = ['tur;baslangic_sn;bitis_sn;sure_sn;baslangic_zaman;guven_yuzde;durum'];
      let nS = 0, nF = 0, nB = 0, tS = 0, tF = 0, tB = 0;
      const droppedSet = new Set(job.dropped);
      job.allCuts.forEach((c, i) => {
        const [a, b] = c, k = job.kinds ? job.kinds[i] : 0, dropped = droppedSet.has(c);
        rows.push([['sessizlik', 'dolgu', 'nefes'][k] || 'sessizlik', a.toFixed(3), b.toFixed(3), (b - a).toFixed(3), fmtT(a), k ? Math.round(job.confs[i] * 100) : '', dropped ? 'atlandi' : 'uygulandi'].join(';'));
        if (!dropped) { if (k === 1) { nF++; tF += b - a; } else if (k === 2) { nB++; tB += b - a; } else { nS++; tS += b - a; } }
      });
      const file = path.join(outDir(), `rapor_${stamp()}.csv`);
      fs.writeFileSync(file, '\ufeff' + rows.join('\n') + '\n', 'utf8');
      const removed = tS + tF + tB, before = job.total || 0, after = Math.max(0, before - removed);
      const txt = `${fmt(before)} → ${fmt(after)} (-%${(100 * removed / Math.max(1, before)).toFixed(0)}) · ${nS} sessizlik (${fmt(tS)})` + (nF ? ` · ${nF} dolgu (${fmt(tF)})` : '') + (nB ? ` · ${nB} nefes (${fmt(tB)})` : '');
      $('summary').textContent = '✔ ' + txt;
      log('Özet: ' + txt);
      log('Rapor (CSV): ' + file);
      LASTREPORT = file;
      addHistory(before, after, nS + nF + nB);
      return { file, before, after, removed, nS, nF, nB, tS, tF, tB };
    } catch (e) { log('ℹ Rapor yazılamadı: ' + e.message); return null; }
  }

  // ---------- ilerleme kutusu (kesim sirasinda acilir) ----------
  const clockStr = (ms) => new Date(ms).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const mLine = (k, v, cls) => `<div class="ml${cls ? ' ' + cls : ''}"><span>${escHtml(k)}</span><b>${escHtml(v)}</b></div>`;
  function getSpeed() {
    try { const o = JSON.parse(localStorage.getItem('coliezautocut_speed') || 'null'); if (o && o.perCut > 0) return o.perCut; } catch (e) {}
    return 0.6; // sn/kesim varsayilan tahmin
  }
  function saveSpeed(perCut) {
    try { localStorage.setItem('coliezautocut_speed', JSON.stringify({ perCut: +(0.5 * getSpeed() + 0.5 * perCut).toFixed(3) })); } catch (e) {}
  }
  function loadHistory() { try { return JSON.parse(localStorage.getItem('coliezautocut_history') || '[]'); } catch (e) { return []; } }
  function addHistory(before, after, cuts) {
    try { localStorage.setItem('coliezautocut_history', JSON.stringify(loadHistory().concat([{ t: Date.now(), before, after, cuts }]).slice(-500))); } catch (e) {}
  }
  function historyTotal() {
    const h = loadHistory();
    return {
      n: h.length,
      saved: h.reduce((a, x) => a + Math.max(0, x.before - x.after), 0),
      effort: h.reduce((a, x) => a + (x.manual > 0 ? Math.max(0, x.manual - (x.auto || 0)) : 0), 0)
    };
  }
  function addHistoryEffort(manual, auto) {
    try {
      const h = loadHistory();
      if (!h.length) return;
      h[h.length - 1] = { ...h[h.length - 1], manual: Math.round(manual), auto: Math.round(auto) };
      localStorage.setItem('coliezautocut_history', JSON.stringify(h));
    } catch (e) {}
  }

  // Ayni isi bir editor Premiere'de elle yapsaydi ne kadar surerdi (tahmini, temkinli varsayimlar):
  // ham videoyu bir kez bastan sona dinleyip kesim yerlerini bulmak + her kesimde giris/cikis noktasini
  // ayarlayip ripple delete yapmak. Dolgu sesleri (eee/ııı) daha zor bulunur, daha uzun surer.
  const MANUAL_SEC = { listen: 1.0, silence: 6, filler: 10, breath: 8, fade: 3 };
  function effortOf(st, fades, analyzeMs, cutMs) {
    const cuts = st.nS + st.nF + st.nB;
    const manual = st.before * MANUAL_SEC.listen + st.nS * MANUAL_SEC.silence + st.nF * MANUAL_SEC.filler +
      st.nB * MANUAL_SEC.breath + (fades ? cuts * MANUAL_SEC.fade : 0);
    const auto = Math.max(1, ((analyzeMs || 0) + (cutMs || 0)) / 1000);
    return { manual, auto, analyze: (analyzeMs || 0) / 1000, cut: (cutMs || 0) / 1000, gain: Math.max(0, manual - auto), times: Math.max(1, Math.round(manual / auto)) };
  }

  function renderModal() {
    if (!M.open) return;
    const now = Date.now(), f = M.final;
    $('mtitle').textContent = M.title; $('mtitle').classList.toggle('surer', !f);
    $('mbarwrap').classList.toggle('ind', !!M.ind && !f);
    $('mbar').style.width = f ? (f.type === 'ok' ? '100%' : `${Math.round(100 * (M.total ? M.done / M.total : 0))}%`) : (M.ind ? '' : `${Math.round(100 * (M.total ? M.done / M.total : 0))}%`);
    const chips = '<div class="steps">' + M.steps.map((s, i) => {
      const done = (f && f.type === 'ok') || i < M.step;
      const cur = i === M.step && !done;
      const mark = done ? '✓' : cur ? (!f ? '●' : f.type === 'paused' ? '‖' : '⚠') : '○';
      return `<span class="st ${done ? 'done' : (cur && !f ? 'cur' : '')}">${mark} ${escHtml(s)}</span>`;
    }).join('') + '</div>';
    const h = [chips];
    const pct = (v) => `−%${(100 * v / Math.max(1, M.before)).toFixed(0)}`;
    if (!f) {
      const elapsed = now - M.startedAt;
      let remain = M.liveRemain >= 0 ? Math.max(0, M.liveRemain - (now - M.liveAt)) : Math.max(0, M.estMs - elapsed);
      h.push(mLine('Yöntem', M.method));
      if (!M.ind && M.total) h.push(mLine('Kesim', `${M.done} / ${M.total}`));
      h.push(mLine('Video süresi', `${fmt(M.before)} → ~${fmt(M.before - M.expected)}`));
      h.push(mLine('Kazanılacak süre', `${fmt(M.expected)} (${pct(M.expected)})`, 'big'));
      if (M.done > 0 && !M.ind) h.push(mLine('Şu ana kadar kazanılan', fmt(M.saved)));
      h.push(mLine('Geçen süre', fmt(elapsed / 1000)));
      h.push(mLine('Kalan süre (tahmini)', remain > 0 ? '~' + fmt(remain / 1000) : 'birkaç saniye'));
      h.push(mLine('Tahmini bitiş saati', clockStr(now + remain)));
      if (M.rate > 0 && !M.ind) h.push(mLine('Hız', `${M.rate.toFixed(1)} kesim/sn`));
      if (M.note) h.push(mLine('Durum', M.note));
    } else {
      const st = f.stats, el = f.elapsedMs || (f.endedAt - M.startedAt), hist = historyTotal();
      if (f.type === 'ok' && st) {
        h.push(mLine('Video süresi', `${fmt(st.before)} → ${fmt(st.after)}`));
        h.push(mLine('Kazanılan zaman', `${fmt(st.removed)} (${pct(st.removed)})`, 'big'));
        h.push(mLine('Kesim', `${st.nS + st.nF + st.nB} (${st.nS} sessizlik${st.nF ? ` · ${st.nF} dolgu` : ''}${st.nB ? ` · ${st.nB} nefes` : ''})`));
        h.push(mLine('İşlem süresi', fmt(el / 1000) + (f.perCut ? ` · ort. ${f.perCut.toFixed(2)} sn/kesim` : '')));
        h.push(mLine('Başlangıç → bitiş', `${clockStr(M.startedAt)} → ${clockStr(f.endedAt)}`));
        h.push(mLine('Yöntem', M.method));
        if (f.dropped) h.push(mLine('Atlanan kesim', String(f.dropped)));
        if (f.effort) {
          const e = f.effort;
          h.push('<div class="msep"></div>');
          h.push(mLine('Elle yapsaydın (tahmini)', '~' + fmt(e.manual)));
          h.push(mLine('Coliez Studio ile', fmt(e.auto) + (e.analyze >= 1 ? ` (${T('analiz')} ${fmt(e.analyze)} + ${T('kesme')} ${fmt(e.cut)})` : '')));
          h.push(mLine('Kazandığın emek', `~${fmt(e.gain)} · ${e.times}× ${T('daha hızlı')}`, 'big'));
          h.push(`<div class="mpath">${T('Tahmin: videoyu bir kez baştan sona dinleyip kesim yerlerini bulmak + kesim başına ~6 sn (dolgu ~10 sn) elle kesme.')}</div>`);
        }
        h.push(mLine('Toplam kazanç (tüm işlemler)', `${fmt(hist.saved)} · ${hist.n} işlem`));
        if (hist.effort > 0) h.push(mLine('Toplam kazanılan emek (tüm işlemler)', '~' + fmt(hist.effort)));
        if (st.file) h.push(`<div class="mpath">Rapor: ${escHtml(st.file)}</div>`);
      } else if (f.type === 'paused') {
        h.push(mLine('Kalan kesim', String(f.remaining)));
        h.push(mLine('Şu ana kadar kazanılan', fmt(M.saved)));
        h.push(mLine('Geçen süre', fmt(el / 1000)));
        h.push(`<div class="mpath">Panelde "Devam et" ile kaldığı yerden sürer, yeniden analiz gerekmez.</div>`);
      } else {
        h.push(`<div class="mwarn">${escHtml(f.msg || 'İşlem tamamlanamadı.')}</div>`);
      }
    }
    const warns = M.warn.filter((w) => !(f && f.msg && w.replace(/^⚠\s*/, '').startsWith(f.msg.slice(0, 25))));
    if (warns.length) h.push(`<div class="mwarn">${f && f.type === 'ok' ? 'Uyarılar (işlem yine de tamamlandı):\n' : ''}${escHtml(warns.slice(-3).join('\n'))}</div>`);
    $('mbody').innerHTML = h.join('');
  }

  function modalOpen(job, fast) {
    $('mlock').style.display = '';
    M.open = true; M.final = null; M.warn = []; M.note = ''; M.rate = 0; M.liveRemain = -1; M.liveAt = 0;
    M.title = T('Chat Coliez kesiyor');
    M.method = fast ? 'Yeni sequence (hızlı, XML)' : 'Premiere\'de yerinde kesme';
    M.steps = ['Hazırlık', fast ? 'Yeni sequence' : 'Kesim'];
    if (job.ripple && $('fade').checked) M.steps.push('Ses geçişleri');
    if ($('subs').checked) M.steps.push('Altyazı');
    if ($('cens').checked) M.steps.push('Sansür');
    M.steps.push('Rapor');
    M.step = 0; M.total = job.allCuts.length; M.done = job.doneCount; M.saved = job.savedDone;
    M.expected = job.allCuts.reduce((a, [x, y]) => a + (y - x), 0); M.before = job.total || 0;
    M.ind = !!fast; M.startedAt = Date.now();
    M.estMs = fast ? (45 + M.total * 0.05) * 1000 : (job.remaining.length * getSpeed() + ($('backup').checked && job.fresh ? 5 : 0)) * 1000;
    $('modal').className = 'modal show';
    $('mstop').style.display = 'block'; $('mclose').style.display = 'none'; $('mreport').style.display = 'none';
    clearInterval(M.timer); M.timer = setInterval(renderModal, 1000);
    renderModal();
  }
  function mStepTo(name) {
    const i = M.steps.indexOf(name);
    if (i < 0) return;
    M.step = i; M.ind = name !== 'Kesim'; renderModal();
  }
  function beep(ok, vol) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      // yumusak "dı-ling" (basari) / yumusak inen iki nota (hata, durdurma): sert bip yok
      const ctx = new AC(), t = ctx.currentTime, peak = 0.05 * (vol === undefined ? 1 : vol);
      (ok ? [[880, 0, 0.35], [1318.5, 0.13, 0.9]] : [[659.3, 0, 0.45], [493.9, 0.18, 0.7]]).forEach(([fq, d, len]) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = fq; o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + d + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d + len);
        o.start(t + d); o.stop(t + d + len + 0.02);
      });
      setTimeout(() => { try { ctx.close(); } catch (e) {} }, 1600);
    } catch (e) {}
  }
  // Bitis sesi: basari -> sounds/bitti.wav (yumusak "dı-ling"; calmazsa ayni sesi sentezler); hata/durdurma -> yumusak inen ton
  let doneAudio = null;
  const bell = window.ACBELL ? window.ACBELL.make((ok) => playDone(ok)) : null;
  let chain = false, bellToast = '';   // chain: tek tusla analiz + kesim surerken arada calmaz
  function playDone(ok, force) {
    if (bell && !force) bell.rang(Date.now());
    if (!force && !$('donesound').checked) return;
    const vol = Math.max(0, Math.min(1, num('donevol', 100, 0) / 100));
    if (vol <= 0) return;
    if (ok) {
      const f = path.join(extDir(), 'sounds', 'bitti.wav');
      if (typeof Audio !== 'undefined' && fs.existsSync(f)) {
        try {
          if (doneAudio) { try { doneAudio.pause(); } catch (e) {} }
          doneAudio = new Audio(fileUrlOf(f));
          doneAudio.volume = vol;
          const pr = doneAudio.play();
          if (pr && pr.catch) pr.catch(() => beep(true, vol));
          return;
        } catch (e) { /* bip'e dus */ }
      }
    }
    beep(ok, vol);
  }
  function modalFinish(f) {
    clearInterval(M.timer);
    f.endedAt = Date.now();
    M.final = f;
    $('mlock').style.display = 'none';
    M.title = f.type === 'ok' ? '✔ Tamamlandı' : f.type === 'paused' ? 'Duraklatıldı' : '⚠ İşlem tamamlanamadı';
    $('mstop').style.display = 'none'; $('mclose').style.display = 'block';
    $('mreport').style.display = f.type === 'ok' && f.stats && f.stats.file ? 'block' : 'none';
    renderModal();
    playDone(f.type === 'ok');
    if (f.type === 'ok' && f.stats && window.ACNUDGE) window.ACNUDGE.done('kesim');
    if (f.type === 'ok' && window.ACREMIND && !document.body.classList.contains('allrun')) window.ACREMIND.check();   // Shorts / kapak hatirlatmasi
  }
  $('mclose').onclick = () => { M.open = false; $('modal').className = 'modal'; };
  $('mstop').onclick = () => { cancel = true; M.note = 'Durduruluyor...'; killAll(); renderModal(); };
  $('mreport').onclick = async () => { await evalJSX('openFolder(' + JSON.stringify(outDir()) + ')'); };

  // kesimden sonraki adimlar: ses gecisi, altyazi (seqId: son halini tasiyan sequence)
  // Donus: yapilamayan adimlar ('fade' | 'tlsubs' | 'cens')
  async function postSteps(seqId, job, applied) {
    const missed = [];
    await ensureSeq(seqId);
    if (job.ripple && $('fade').checked) {
      const joints = [];
      let rem = 0;
      for (const [a, b] of applied) {
        const j = a - rem;
        if (!joints.length || j - joints[joints.length - 1] > 1e-6) joints.push(j);
        rem += b - a;
      }
      mStepTo('Ses geçişleri');
      log('Ses geçişleri ekleniyor...');
      const r2 = String(await evalJSXTimeout('addAudioFades(' + JSON.stringify({
        seqId, fps: job.fps, frames: Math.round(num('fadef', 4, 1)), joints
      }) + ')', 900000));
      const q = r2.split('|');
      if (q[0] === 'OK') log(`Geçiş: ${q[1]} eklendi, ${q[2]} atlandı, ${q[3]} başarısız.`);
      else { missed.push('fade'); log('⚠ ' + (q[1] || r2)); }
    }
    const wantSubs = $('subs').checked, wantCens = $('cens').checked;
    if (!wantSubs && !wantCens) return missed;
    let tw = null;
    mStepTo(wantSubs ? 'Altyazı' : 'Sansür');
    try { tw = await timelineWords(job.clips, applied, job.ripple, wantSubs ? T('Altyazı') : T('Sansür'), wantSubs); }
    catch (e) { log('⚠ Konuşma tanınamadı: ' + e.message); return missed.concat(wantSubs ? 'tlsubs' : [], wantCens ? 'cens' : []); }
    if (wantSubs) {
      try { await generateSubtitles(job.clips, applied, job.ripple, seqId, tw.words, job.fps, $('subedit').checked); } catch (e) { missed.push('tlsubs'); log('⚠ Altyazı: ' + e.message); }
    }
    if (wantCens) {
      mStepTo('Sansür');
      // hizli modda (yeni sequence) ses farkli track'lere dagilir: tum track'lerde ayni medyayi sustur
      const tracks = seqId === job.seqId ? job.tracks : [];
      try { if (!(await censorFlow(seqId, job.fps, job.clips, tracks, tw)) || (censorState && censorState.missed)) missed.push('cens'); }
      catch (e) { missed.push('cens'); log('⚠ Sansür: ' + e.message); }
    }
    return missed;
  }

  $('apply').onclick = async () => {
    if (busy) return;
    let job = resume;
    if (!job) {
      if (!state || !plan || !plan.cuts.length) return;
      // Guvenlik: videonun neredeyse tamami "sessizlik" cikiyorsa ses kaydi bos demektir; hicbir sey kesilmez
      const removed = plan.cuts.reduce((sum, c) => sum + (c[1] - c[0]), 0);
      if (plan.total > 0 && removed >= plan.total * MAX_CUT_SHARE) {
        const msg = T('Kesim yapılmadı: videonun neredeyse tamamı sessiz görünüyor. Kayıtta ses yok ya da çok kısık olabilir (OBS ses ayarlarını kontrol et).');
        log('⚠ ' + msg);
        $('info').textContent = '⚠ ' + msg;
        lastOutcome = { type: 'fail', msg };
        return;
      }
      recordLearning();
      job = {
        seqId: state.seqId, fps: state.fps, allCuts: plan.cuts.slice(), remaining: plan.cuts.slice(), dropped: [],
        clips: state.clips.slice(), tracks: state.tracks || [], ripple: $('ripple').checked, doneCount: 0, savedDone: 0, locked: 0,
        expectedEnd: state.endAt, fresh: true, chunkSize: 8, fatal: false, stalled: false, consecBad: [],
        total: plan.total, elapsedMs: 0, analyzeMs: state.analyzeMs || 0
      };
      const idx = new Map(plan.allCuts.map((c, i) => [c, i]));
      job.kinds = plan.cuts.map((c) => plan.kinds[idx.get(c)]);
      job.confs = plan.cuts.map((c) => plan.confs[idx.get(c)]);
    }
    busy = true; cancel = false; setStage(3);
    $('analyze').disabled = true; $('stop').style.display = 'block'; setProgress(0);
    resume = null; setButtons();
    try { await ensureSeq(job.seqId); } catch (e) {
      log('⚠ ' + e.message);
      lastOutcome = { type: 'fail', msg: e.message };
      if (!job.fresh) resume = job;   // sequence acilinca kaldigi yerden surer
      busy = false; $('analyze').disabled = false; $('stop').style.display = 'none'; setStage(2); setButtons();
      return;
    }
    const method = $('method').value;
    let wantFast = job.fresh && job.ripple && (method === 'fast' || (method === 'auto' && job.allCuts.length > FAST_AUTO));
    // hizli mod yalnizca analiz edilen medyayi tasir: sequence'te baska icerik varsa bu calisma icin yerinde kesilir
    let forced = null;
    if (wantFast) {
      forced = await complexReasons();
      if (await leavesOut(job.clips)) forced = { list: forced.list.concat(T('analiz edilmeyen klipler')), lockedClips: forced.lockedClips };
      if (forced && forced.list.length) {
        wantFast = false;
        log(`ℹ ${T('Hızlı mod (yeni sequence) şunları düşürürdü')}: ${forced.list.join(', ')}. ${T('Bu kesim Premiere\'de yerinde yapılıyor.')}`);
      }
    }
    if (forced && forced.list.length && forced.lockedClips > 0) {
      const msg = `${T('Kesim yapılmadı: hızlı mod bu sequence\'te kullanılamıyor ve kilitli track\'lerde klip var; yerinde kesim senkronu bozar.')} ${T('Track kilitlerini açıp tekrar dene.')}`;
      log('⚠ ' + msg);
      lastOutcome = { type: 'fail', msg };
      busy = false; $('analyze').disabled = false; $('stop').style.display = 'none'; resume = null; setStage(2); setButtons();
      return;
    }
    censorState = null; renderCensorList();   // kesimden onceki kufur listesinin zamanlari artik yanlis
    modalOpen(job, wantFast);
    let finished = false, outcome = { type: 'fail', msg: 'İşlem tamamlanamadı.' };
    try {
      mStepTo('Hazırlık');
      await ensureSeq(job.seqId);
      const endBefore = parseFloat(await evalJSX('getSeqEnd()'));
      // durunca uzunluk olculemediyse (baska sequence acikti) beklenen uzunluk hesaplanir: kare yuvarlamasi kadar pay
      const known = job.expectedEnd >= 0, guess = !known && job.cutFrom ? job.cutFrom.end - (job.ripple ? job.savedDone - job.cutFrom.saved : 0) : -1;
      const wantEnd = known ? job.expectedEnd : guess, slack = known ? 0.001 : 0.5 + job.doneCount / (job.fps || 25);
      if (wantEnd >= 0 && endBefore >= 0 && Math.abs(endBefore - wantEnd) > slack) {
        if (!job.fresh) resume = job;   // yanlis sequence acikti: dogrusu acilinca kaldigi yerden surer
        log('⚠ Timeline analizden / önceki işlemden sonra değişmiş. Tekrar analiz et.');
        outcome = { type: 'fail', msg: 'Timeline analizden / önceki işlemden sonra değişmiş. Panelde tekrar "Analiz et".' };
        return;
      }

      // yontem: cok kesimde yeni sequence (XML) en hizlisi
      if (wantFast) {
        if (method === 'auto') log(`ℹ ${job.allCuts.length} kesim: hızlı mod (yeni sequence) kullanılıyor. Yerinde kesmek için "Kesme yöntemi"ni değiştir.`);
        mStepTo('Yeni sequence');
        let r = { ok: false };
        try { r = await buildAndImportXml(job.clips, job.allCuts, job.fps, job.seqId); } catch (e) { log('⚠ Hızlı mod hatası: ' + e.message); }
        if (r.stop || (cancel && !r.ok)) { outcome = { type: 'fail', msg: r.stop || T('İptal edildi.') }; return; }
        if (r.ok) {
          job.fresh = false; job.remaining = []; job.doneCount = job.allCuts.length;
          job.savedDone = job.allCuts.reduce((a, [x, y]) => a + (y - x), 0);
          M.done = job.doneCount; M.saved = job.savedDone;
          finished = true;
          await ensureSeq(r.seqId);
          await checkCutLength(r.end);
          const missed = await postSteps(r.seqId, job, job.allCuts);
          mStepTo('Rapor');
          const stats = writeReport(job);
          log('✔ Bitti.');
          outcome = { type: 'ok', stats, dropped: 0, seqId: r.seqId, end: r.end, missed };
          return;
        }
        log('ℹ Hızlı mod olmadı, Premiere\'de yerinde kesmeye geçiliyor.');
        M.method = 'Premiere\'de yerinde kesme (hızlı mod olmadı)';
        M.steps[1] = 'Kesim'; M.ind = false;
      }

      if (job.fresh) {
        if ($('backup').checked) {
          log('Yedek sequence alınıyor...');
          M.note = 'Yedek sequence alınıyor'; renderModal();
          const r = await backupOnce(job.seqId);
          if (r.indexOf('OK') !== 0) {
            log('⚠ Yedek alınamadı: ' + r.replace(/^ERR\|/, '') + '\n  Yedeksiz devam etmek için kutuyu kaldır.');
            outcome = { type: 'fail', msg: 'Yedek sequence alınamadı: ' + r.replace(/^ERR\|/, '') + '\nYedeksiz devam etmek için "Kesmeden önce yedek al" kutusunu kaldır.' };
            return;
          }
        }
        await ensureSeq(job.seqId);   // yedek (kopya) acik kalmis olabilir
        job.fresh = false;
      }
      M.note = ''; mStepTo('Kesim');
      log(job.doneCount ? `Devam ediliyor (${job.remaining.length} kesim kaldı)...` : `Kesiliyor (${job.allCuts.length} kesim)...`);
      job.cutFrom = endBefore >= 0 ? { end: endBefore, saved: job.savedDone } : null;
      job.expectedEnd = -1;   // kesim surerken uzunluk degisir; sonunda yeniden olculur
      await runCutJob(job);
      if (!job.fatal) await ensureSeq(job.seqId);
      const endAfter = parseFloat(await evalJSX('getSeqEnd()'));
      job.expectedEnd = endAfter;
      log(`${job.doneCount}/${job.allCuts.length} kesim yapıldı, ~${job.savedDone.toFixed(1)} sn ${job.ripple ? 'kısaldı' : 'boşluk bırakıldı'}${job.dropped.length ? `, ${job.dropped.length} atlandı` : ''}.`);
      if (job.locked) log(`⚠ ${job.locked} kilitli track atlandı, senkron bozulmuş olabilir.`);
      if (job.noop) log(`⚠ ${job.noop} kesimde Premiere hiçbir klibi silmedi. Timeline'ı kontrol et; sorun sürerse "Kesme yöntemi"ni "Yeni sequence (hızlı)" yap.`);
      if (job.razorFail) log(`⚠ ${job.razorFail} ${T('kesim noktasında Premiere klibi bölmedi.')}`);
      if (job.razorBase && job.fps && Math.abs(job.razorBase - job.fps) > 0.01) log(`ℹ ${T('Razor kare tabanı')}: ${job.razorBase} (sequence ${(+job.fps).toFixed(2)} fps)`);
      if (job.razorMiss) log(`ℹ ${job.razorMiss} ${T('razor denemesi yanlış yere düştü ve reddedildi (klipte zararsız ek bölme kalabilir).')}`);
      if (job.razorErr && (job.razorFail || job.razorMiss)) log(`ℹ ${T('Son razor hatası')}: ${job.razorErr}`);
      // kesimlerin yarisi bile yerine dusmediyse "tamam" denmez (eskiden hicbir sey kesilmeden basari rapor ediliyordu)
      if (job.doneCount > 0 && (job.noop || 0) >= job.doneCount / 2 && !job.remaining.length) {
        const msg = `${T('Premiere kesimlerin çoğunu uygulamadı')} (${job.noop}/${job.doneCount}). ${T('Timeline\'ı kontrol et (kilitli track, iç içe sequence, alışılmadık kare hızı). Geri almak için Ctrl+Z ya da yedek sequence.')}`;
        log('⚠ ' + msg);
        outcome = { type: 'fail', msg };
        return;
      }
      let perCut = 0;
      if (job.activeMs && job.doneCount >= 20) {
        perCut = job.activeMs / job.doneCount / 1000;
        saveSpeed(perCut);
        log(`ℹ Ortalama ${perCut.toFixed(2)} sn/kesim (Premiere'de yerinde kesme).` + (perCut > 0.7 ? ` Bu hızda 1000 kesim ≈ ${fmt(perCut * 1000)}. Çok kesimde "Yeni sequence (hızlı)" yöntemi daha hızlıdır.` : ''));
      }
      if (endBefore >= 0 && endAfter >= 0 && job.savedDone > 0 && job.ripple && job.doneCount === job.allCuts.length && endBefore - endAfter < job.savedDone * 0.9 && !job.dropped.length) {
        log('⚠ Sequence beklenenden az kısaldı. Track\'lerde Sync Lock açık mı kontrol et.');
      }

      if (job.remaining.length && !job.fatal) {
        resume = job;
        log(`${job.remaining.length} kesim kaldı. "Devam et" ile sürdürebilirsin (yeniden analiz gerekmez).`);
        outcome = { type: 'paused', remaining: job.remaining.length };
        return;
      }
      if (job.fatal) { outcome = { type: 'fail', msg: job.fatalMsg || 'Aktif sequence değişti, işlem durduruldu. Doğru sequence\'i açıp tekrar analiz et.' }; return; }

      finished = true;
      const droppedSet = new Set(job.dropped);
      const missed = await postSteps(job.seqId, job, job.allCuts.filter((c) => !droppedSet.has(c)));
      mStepTo('Rapor');
      const stats = writeReport(job);
      log('✔ Bitti.');
      outcome = { type: 'ok', stats, dropped: job.dropped.length, perCut, seqId: job.seqId, end: endAfter, missed };
    } catch (e) {
      log('⚠ ' + e.message);
      outcome = { type: 'fail', msg: e.message };
      if (job.remaining && job.remaining.length && !finished && !job.fatal && !job.fresh) {
        resume = job;
        log(`${job.remaining.length} kesim kaldı. "Devam et" ile sürdürebilirsin.`);
        outcome = { type: 'paused', remaining: job.remaining.length };
      }
    } finally {
      busy = false;
      job.elapsedMs = (job.elapsedMs || 0) + (Date.now() - M.startedAt);
      outcome.elapsedMs = job.elapsedMs;
      if (outcome.type === 'ok' && outcome.stats) {
        outcome.effort = effortOf(outcome.stats, job.ripple && $('fade').checked, job.analyzeMs, job.elapsedMs);
        const e = outcome.effort;
        log(`${T('Elle yapsaydın')} ~${fmt(e.manual)} ${T('sürerdi; Coliez Studio ile')} ${fmt(e.auto)} ${T('sürdü')} → ~${fmt(e.gain)} ${T('kazandın')} (${e.times}× ${T('daha hızlı')}).`);
        addHistoryEffort(e.manual, e.auto);
      }
      lastOutcome = outcome;
      modalFinish(outcome);
      $('analyze').disabled = false; $('stop').style.display = 'none';
      if (!resume) { state = null; plan = null; excluded.clear(); decided.clear(); $('info').textContent = ''; renderCutList(); setStage(1); clearCards(); }
      else $('info').textContent = `${resume.remaining.length} kesim kaldı — "Devam et" ile sürdür.`;
      setButtons();
    }
  };

  $('xmlseq').onclick = async () => {
    if (busy || !state || !plan || !plan.cuts.length || resume) return;
    busy = true; busyTitle = T('Yeni sequence oluşturuluyor'); cancel = false; setButtons();
    try {
      log(`Yeni sequence hazırlanıyor (${plan.cuts.length} kesim)...`);
      await ensureSeq(state.seqId);
      // elle secildi: engellenmez ama yeni sequence'e tasinmayacak icerik acikca soylenir
      const cx = await complexReasons();
      if (cx.list.length) log(`⚠ ${T('Yeni sequence\'e taşınmayacak içerik')}: ${cx.list.join(', ')}.`);
      await buildAndImportXml(state.clips, plan.cuts, state.fps, state.seqId);
    } catch (e) { log('⚠ ' + e.message); }
    finally { busy = false; updateInfo(); setButtons(); }
  };

  // ---------- konusma tanima (faster-whisper; yedek: whisper.cpp) ----------
  // Medya basina TEK transkript (kelime zamanli). Konusma korumasi, altyazi ve sansur ayni sonucu kullanir.
  const TR_VER = 5; // 3: fisilti araliklari (quiet); 5: ses kendi zamaninda + dinlenemeyenler (unheard)
  const transcripts = new Map(); // anahtar -> {lo, hi, sig, segs, speech} (medya zamani)
  const protCache = new Map();
  let engine = null;
  function whisperDir() { return path.join(extDir(), 'whisper'); }
  function findFile(dir, names, depth) {
    if (depth < 0) return null;
    let list;
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return null; }
    for (const d of list) if (d.isFile() && names.includes(d.name)) return path.join(dir, d.name);
    for (const d of list) {
      if (d.isDirectory()) { const r = findFile(path.join(dir, d.name), names, depth - 1); if (r) return r; }
    }
    return null;
  }
  function whisperExe() {
    return findFile(whisperDir(), ['whisper-cli.exe', 'whisper-cli'], 3) || findFile(whisperDir(), ['main.exe'], 3);
  }
  function modelPath(m) { return path.join(whisperDir(), `ggml-${m}.bin`); }
  function setEngineStat(t) { $('enginestat').textContent = 'Motor: ' + t; }

  async function findPython() {
    const cands = [];
    const rt = runtimePtr('python.txt'), rtPrev = runtimePtr('python.prev.txt');
    if (rt) cands.push(rt);
    if (rtPrev) cands.push(rtPrev); // guncel surum hic acilmazsa onceki surume dusulur
    try { const saved = localStorage.getItem('coliezautocut_py'); if (saved && fs.existsSync(saved)) cands.push(saved); } catch (e) {}
    cands.push('python', 'py', 'python3');
    let firstRunnable = null; // faster-whisper'li aday yoksa en azindan calisan Python'u dondur
    for (const py of cands) {
      try {
        const r = await runProc(py, ['-I', '-c', 'import sys;print("PYOK",sys.executable)\ntry:\n import faster_whisper;print("FWOK")\nexcept Exception:\n pass']);
        const m = r.text.match(/PYOK\s+([^\r\n]+)/);
        if (r.code !== 0 || !m) continue;
        const found = { py: m[1].trim(), fw: /FWOK/.test(r.text) };
        if (found.fw) {
          if (py === rtPrev && rt) commitRollback('python');
          return found;
        }
        if (!firstRunnable) firstRunnable = found;
      } catch (e) { /* bu aday yok, siradakini dene */ }
    }
    return firstRunnable;
  }

  async function detectEngine(force) {
    if (engine && !force) return engine;
    engine = null;
    const pyi = await findPython();
    if (pyi && pyi.fw) {
      try { localStorage.setItem('coliezautocut_py', pyi.py); } catch (e) {}
      engine = { kind: 'fw', py: pyi.py };
      setEngineStat('faster-whisper ✓ (' + pyi.py + ')');
      return engine;
    }
    const exe = whisperExe();
    if (exe && (fs.existsSync(modelPath($('submodel').value)) || fs.existsSync(modelPath('medium')))) {
      engine = { kind: 'cpp', exe };
      setEngineStat('whisper.cpp ✓');
      return engine;
    }
    setEngineStat(pyi ? 'Python var, faster-whisper yok. "Motoru kontrol et / kur"a bas.' : 'bulunamadı. "Motoru kontrol et / kur"a bas.');
    return null;
  }

  // Altyazi/sansur icin secilen model (varsayilan large-v3-turbo: Turkcede en dogru ve medium'dan hizli).
  // Sadece konusma korumasi gerekiyorsa (altyazi/sansur kapali) hizli 'small' yeter.
  const PROTECT_MODEL = 'small';
  function trOpts(full) { return { model: full === false ? PROTECT_MODEL : $('submodel').value, lang: $('sublang').value }; }
  function trCacheFile(file, stream, sig) {
    let st;
    try { st = fs.statSync(file); } catch (e) { return null; }
    const h = crypto.createHash('sha1').update(`${file}|${st.size}|${Math.round(st.mtimeMs)}|${stream}|${sig}|tr${TR_VER}`).digest('hex');
    return path.join(cacheDir(), h + '.trj');
  }
  const shiftSeg = (sg, off) => ({
    s: sg.s + off, e: sg.e + off, t: sg.t,
    words: (sg.words || []).map((w) => ({ s: w.s + off, e: w.e + off, w: w.w, p: w.p }))
  });
  const shiftSpeech = (sp, off) => (sp || []).map(([a, b]) => [a + off, b + off]);
  const fwScript = () => path.join(extDir(), 'scripts', 'fw_transcribe.py');
  const samePath = (a, b) => path.resolve(String(a)).toLowerCase() === path.resolve(String(b)).toLowerCase();
  // faster-whisper betigini calistirir. Guncellenmis surum hata verirse onceki surumle bir kez daha dener;
  // onceki surum calisirsa geri donus kalici olur ve sorunlu surum bir daha kurulmaz.
  // Kullanici klasoru ASCII degilse kurulum runtime\hf_home.txt'ye ASCII bir model onbellegi yazar: modeller oraya iner
  function fwOpts(opts) {
    const hf = runtimePtr('hf_home.txt');
    if (!hf) return opts;
    const o = Object.assign({}, opts || {});
    const sp = Object.assign({}, o.spawn || {});
    sp.env = Object.assign({}, sp.env || process.env, { HF_HOME: hf, HF_HUB_CACHE: hf });
    o.spawn = sp;
    return o;
  }
  // fw_transcribe: PROGRESS {"asama":"uyari","mesaj":...} satirlari (ör. daha kucuk modele dusuldu) kayda yazilir
  function fwWarnings(onText) {
    let carry = '';
    const seen = new Set();
    return (t) => {
      const lines = (carry + t).split(/\r?\n/);
      carry = lines.pop();
      for (const ln of lines) {
        if (/^cihaz: cuda/.test(ln)) asrGpu = true;
        if (/^cihaz: dml/.test(ln)) asrCard = true;
        const m = ln.match(/^PROGRESS (\{.*\})\s*$/);
        if (!m) continue;
        try { const o = JSON.parse(m[1]); if (o.asama === 'uyari' && o.mesaj && !seen.has(o.mesaj)) { seen.add(o.mesaj); log('⚠ ' + o.mesaj); } } catch (e) { /* yarim satir */ }
      }
      if (onText) onText(t);
    };
  }
  // Konusma modeli isler arasinda kisa sure acik kalir (js/warm.js)
  // asrCard: ses kodlayici AMD/Intel kartta calisti (scripts/gpu_encoder.py); dokum bitince kart bellegi bosalir
  let asr = null, asrGpu = false, asrCard = false;
  const speechOnCard = () => fs.existsSync(path.join(runtimeDir(), 'speech', 'encoder_turbo_fp16.onnx.ok'));
  window.addEventListener('beforeunload', () => { if (asr) asr.w.close(); });
  const asrWorker = (py, sp) => window.ACWARM.makeWorker({
    StringDecoder, idleMs: window.ACWARM.IDLE_ASR_MS, kill: (p) => { try { p.kill(); } catch (e) { /* zaten bitti */ } },
    track: (p) => { if (window.ACPOWER) window.ACPOWER.track(p); },
    spawn: () => spawn(py, ['-I', '-X', 'utf8', fwScript(), 'serve'], Object.assign({ windowsHide: true }, sp || {}))
  });
  async function runFw(eng, args, opts, outFile) {
    opts = fwOpts(opts);
    opts.onText = fwWarnings(opts.onText);
    let r = null;
    // konusma modeli NVIDIA kartta calisiyorsa kart bellegi yalniz onun olsun: bosta bekleyen yazi modeli kapanir
    if ((asrGpu || (args[0] === 'full' && speechOnCard())) && window.ACSTUDIO) window.ACSTUDIO.cool();
    if (window.ACWARM && window.ACWARM.enoughRam(os.totalmem())) {
      if (!asr || asr.py !== eng.py) { if (asr) asr.w.close(); asr = { py: eng.py, w: asrWorker(eng.py, opts.spawn) }; }
      r = await asr.w.run(args, opts.onText);
    }
    // isci acilamadi ya da yarida kapandiysa ayri surecte bastan
    if (!cancel && !(r && fs.existsSync(outFile))) r = await runProc(eng.py, ['-I', '-X', 'utf8', fwScript(), ...args], opts);
    if (!r) r = { code: 1, text: '' };
    if (cancel || fs.existsSync(outFile)) return r;
    const cur = runtimePtr('python.txt'), prev = runtimePtr('python.prev.txt');
    if (!cur || !prev || !samePath(eng.py, cur)) return r;
    log('⚠ Konuşma tanıma hata verdi, önceki sürümle tekrar deneniyor...');
    const r2 = await runProc(prev, ['-I', '-X', 'utf8', fwScript(), ...args], opts);
    if (!cancel && fs.existsSync(outFile) && commitRollback('python')) {
      eng.py = prev;
      setEngineStat('faster-whisper ✓ (' + prev + ')');
    }
    return r2;
  }

  // Medyanin bir araligini 16 kHz mono wav'a cikarir
  async function extractWav(media, stream, lo, dur, wav) {
    const r = await runProc(ffmpegPath(), ['-y', '-v', 'error', ...D.audioArgs(media, stream, SR, lo, dur), '-c:a', 'pcm_s16le', wav]);
    if (cancel) throw new Error(T('İptal edildi.'));
    if (r.code !== 0 && /matches no streams|'0:a:\d+' for option 'map'/.test(r.text)) throw new Error(`${path.basename(media)}: ${T('bu dosyada dinlenecek ses yok.')}`);
    if (r.code !== 0 || !fs.existsSync(wav)) throw new Error(T('Ses çıkarılamadı: ') + r.text.slice(-200));
  }

  // Kelime zamanli transkript + VAD konusma araliklari (medya zamani)
  const WARM_AHEAD_SEC = 15;
  let llmNext = false, aiAhead = false; // dokumden sonra yazi modeli kullanilacak (aiAhead: Hepsini yap suresince)
  async function transcribeRange(eng, g, o, label) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coliez-'));
    const dur = g.hi - g.lo, t0 = Date.now();
    const show = (t) => { $('info').textContent = t; M.note = t; renderModal(); };
    const prog = (sec) => {
      const pc = Math.min(99, Math.round((100 * sec) / Math.max(1, dur)));
      const el = (Date.now() - t0) / 1000;
      const left = (el * (100 - pc)) / pc;
      if (pc > 3 && left < WARM_AHEAD_SEC && (llmNext || aiAhead) && !asrGpu && !asrCard && window.ACSTUDIO) window.ACSTUDIO.warm(); // yazi modeli simdiden acilir
      show(`${label}: ${T('konuşma tanınıyor')} %${pc}${pc > 3 ? ` · ${T('kalan')} ~${fmt((el * (100 - pc)) / pc)}` : ''}`);
    };
    try {
      const wav = path.join(tmp, 'a.wav');
      show(`${label}: ${T('ses hazırlanıyor...')}`);
      await extractWav(g.media, g.stream, g.lo, dur, wav);
      if (eng.kind === 'fw') {
        const out = path.join(tmp, 'o.json');
        show(`${label}: ${T('model yükleniyor')} (${o.model})...`);
        const r2 = await runFw(eng, ['full', wav, out, o.model, o.lang], {
          keep: 6000,
          onText: (t) => { const m = t.match(/P (\d+(?:\.\d+)?)/g); if (m) prog(parseFloat(m[m.length - 1].slice(2))); }
        }, out);
        if (cancel) throw new Error(T('İptal edildi.'));
        if (!fs.existsSync(out)) throw new Error(T('faster-whisper çalışmadı: ') + r2.text.slice(-400));
        if (asrCard && (llmNext || aiAhead) && window.ACSTUDIO) window.ACSTUDIO.warm(); // kart bosaldi: yazi modeli kesim surerken acilir
        const res = JSON.parse(fs.readFileSync(out, 'utf8'));
        return { speech: shiftSpeech(res.speech, g.lo), quiet: shiftSpeech(res.quiet, g.lo), unheard: shiftSpeech(res.unheard, g.lo), quietOk: res.quiet_ok !== false, segs: (res.segs || []).map((sg) => shiftSeg(sg, g.lo)), lang: res.lang || '' };
      }
      // whisper.cpp yedek motor: -ml 1 ile her SRT satiri bir kelime
      show(`${label}: ${T('model yükleniyor')} (${o.model})...`);
      const prefix = path.join(tmp, 's');
      const threads = Math.max(2, Math.min(8, Math.ceil(os.cpus().length / 2))); // fiziksel cekirdek: HT yavaslatiyor
      const r2 = await runProc(eng.exe, ['-m', fs.existsSync(modelPath(o.model)) ? modelPath(o.model) : modelPath('medium'), '-f', wav, '-l', o.lang, '-osrt', '-of', prefix,
        '-ml', '1', '-sow', '-pp', '-t', String(threads)], {
        spawn: { cwd: path.dirname(eng.exe) },
        onText: (t) => { const m = t.match(/progress\s*=\s*(\d+)%/g); if (m) prog((dur * parseInt(m[m.length - 1].match(/(\d+)%/)[1], 10)) / 100); }
      });
      if (cancel) throw new Error(T('İptal edildi.'));
      if (!fs.existsSync(prefix + '.srt')) throw new Error(T('whisper.cpp çalışmadı: ') + r2.text.slice(-300));
      const segs = [];
      let cur = null;
      for (const it of D.parseSrt(fs.readFileSync(prefix + '.srt', 'utf8'))) {
        const w = it.text.trim();
        if (!cur || it.s - cur.e > 0.6 || /[.!?]$/.test(cur.t)) { cur = { s: it.s, e: it.e, t: '', words: [] }; segs.push(cur); }
        cur.words.push({ s: it.s, e: it.e, w, p: 1 });
        cur.e = it.e; cur.t += (cur.t ? ' ' : '') + w;
      }
      return { speech: null, segs: segs.map((sg) => shiftSeg(sg, g.lo)) };
    } finally {
      try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
    }
  }

  // Medya araliginin transkripti: bellek -> disk onbellegi -> motor
  async function getTranscript(g, label, full) {
    const o = trOpts(full);
    const sig = `${o.model}|${o.lang}`;
    const covers = (x) => x && x.sig === sig && x.lo <= g.lo + 0.01 && x.hi >= g.hi - 0.01;
    const have = transcripts.get(g.key);
    if (covers(have)) return have;
    // korumada daha buyuk modelle alinmis transkript de is gorur
    if (full === false && have && have.lo <= g.lo + 0.01 && have.hi >= g.hi - 0.01) return have;
    const cf = $('usecache').checked ? trCacheFile(g.media, g.stream, sig) : null;
    if (cf && fs.existsSync(cf)) {
      try {
        const x = Object.assign(JSON.parse(fs.readFileSync(cf, 'utf8')), { sig });
        if (covers(x)) {
          transcripts.set(g.key, x); protCache.clear();
          log(`${T('Transkript önbellekten yüklendi')}: ${path.basename(g.media)}`);
          return x;
        }
      } catch (e) { /* bozuk onbellek: yeniden uret */ }
    }
    const eng = await detectEngine();
    if (!eng) throw new Error(T('Konuşma tanıma motoru yok. Altyazı sekmesinde "Motoru kontrol et / kur"a bas.'));
    const t0 = Date.now();
    log(`${label}: ${path.basename(g.media)} (${fmt(g.hi - g.lo)}) ${T('yazıya dökülüyor, model')}: ${o.model}...`);
    const r = await transcribeRange(eng, g, o, label);
    const x = { lo: g.lo, hi: g.hi, sig, segs: r.segs, speech: r.speech, quiet: r.quiet || [], unheard: r.unheard || [], lang: r.lang || '' };
    if (r.quietOk === false) log('⚠ ' + T('Fısıltı dinlemesi yapılamadı (bellek yetmemiş olabilir): çok kısık konuşma varsa kesimleri kontrol et.'));
    transcripts.set(g.key, x);
    protCache.clear();
    if (cf && r.quietOk !== false) {
      try { fs.writeFileSync(cf, JSON.stringify({ lo: g.lo, hi: g.hi, segs: r.segs, speech: r.speech, quiet: r.quiet || [], unheard: r.unheard || [], lang: r.lang || '' })); }
      catch (e) { log('ℹ ' + T('Transkript önbelleğe yazılamadı: ') + e.message); }
    }
    const nw = r.segs.reduce((a, sg) => a + (sg.words ? sg.words.length : 0), 0);
    log(`✔ ${nw} ${T('kelime tanındı')} (${fmt((Date.now() - t0) / 1000)}).`);
    return x;
  }
  // Dokumun denetlenmis hali: bir kez denetlenir, onbellege yazilir, butun adimlar ayni duzeltilmis metni kullanir
  async function checkedTranscript(g, label) {
    const C = window.ACSUBCHECK;
    llmNext = !!C && C.enabled();
    let tr;
    try { tr = await getTranscript(g, label); } finally { llmNext = false; }
    if (!C || !C.wants(tr, $('sublang').value)) return tr;
    const segs = await C.run(tr.segs, g.media, g.stream, label);
    if (!segs) return tr;
    const x = Object.assign({}, tr, { segs, chk: C.VERSION });
    transcripts.set(g.key, x);
    protCache.clear();
    const cf = $('usecache').checked ? trCacheFile(g.media, g.stream, tr.sig) : null;
    if (cf) {
      try { fs.writeFileSync(cf, JSON.stringify({ lo: x.lo, hi: x.hi, segs, speech: x.speech, quiet: x.quiet || [], unheard: x.unheard || [], lang: x.lang || '', chk: x.chk })); }
      catch (e) { log('ℹ ' + T('Transkript önbelleğe yazılamadı: ') + e.message); }
    }
    return x;
  }
  const speechOf = (key) => { const t = transcripts.get(key); return t ? t.speech : null; };
  // Son transkriptlerin tanidigi dil (altyazi yazim kurallari icin; "Dil: otomatik"te kullanilir)
  function detectedLang() {
    let l = '';
    for (const x of transcripts.values()) if (x && x.lang) l = x.lang;
    return l;
  }

  function mediaGroups(clips) {
    const groups = new Map();
    for (const c of clips) {
      const g = groups.get(c.key) || { key: c.key, media: c.media, stream: c.stream, lo: Infinity, hi: 0 };
      groups.set(c.key, Object.assign(g, { lo: Math.min(g.lo, c.inPoint), hi: Math.max(g.hi, c.outPoint) }));
    }
    return [...groups.values()];
  }

  // Konusma korumasi (medya zamani).
  //   all:   VAD konusma araliklari + Whisper kelimeleri -> sessizlik kesimlerinden cikarilir
  //   words: sadece kelimeler (dolgular haric) -> dolgu/nefes kesimlerinden cikarilir
  //          (VAD "eee"yi de konusma sayar; dolgu kesimine onu uygulamak dolgu kesimini oldururdu)
  function protectFor(key, p) {
    const tr = transcripts.get(key);
    if (!tr) return null;
    const k = `${key}|${p.protPad}|${p.fill ? 1 : 0}|${tr.sig}`;
    if (!protCache.has(k)) {
      const words = S.speechProtect(S.flattenWords(tr.segs, 0, $('sublang').value, tr.lang), p.protPad, p.fill);
      const vad = (tr.speech || []).concat(tr.unheard || []).map(([a, b]) => [a - p.protPad / 2, b + p.protPad / 2]);
      protCache.set(k, { all: norm(words.concat(vad)), words, quiet: (tr.quiet || []).map(([a, b]) => [a - p.protPad / 2, b + p.protPad / 2]) });
    }
    return protCache.get(k);
  }

  // Kesimden sonraki timeline'a tasinmis kelimeler (sirali). ms/me/media: orijinal medya konumu
  // check: dokum altyazi / yazi icin kullanilacaksa yerel yapay zeka yanlis duyulan kelimeleri duzeltir (yalniz sansurde gerekmez)
  async function timelineWords(clips, cuts, ripple, label, check = true) {
    const pieces = D.postCutPieces(clips, cuts, ripple);
    const words = [];
    let lang = '';
    for (const g of mediaGroups(clips)) {
      if (cancel) throw new Error(T('İptal edildi.'));
      const tr = check ? await checkedTranscript(g, label) : await getTranscript(g, label);
      const list = S.flattenWords(tr.segs, 0, $('sublang').value, tr.lang).map((w) => ({ ...w, media: g.media, stream: g.stream, key: g.key }));
      for (const w of D.mapSubtitles(list, pieces.filter((p) => p.key === g.key), 0.02)) words.push(w);
      if (tr.lang) lang = tr.lang;
    }
    return { words: words.sort((a, b) => a.s - b.s), pieces, lang };
  }

  // Aday kufurler kisa pencerede (±PAD sn) daha buyuk modelle yeniden dinlenir: uzun kayitta kayan
  // kelime zamani duzelir, VAD konusma parcasina oturtulur, sonra kesim sonrasi timeline'a tasinir.
  const REFINE_PAD = 3, REFINE_MODEL = 'medium';
  async function refineCurses(found, pieces, label) {
    const eng = await detectEngine();
    if (!eng || eng.kind !== 'fw' || !found.length) {
      if (found.length) log('ℹ ' + T('Hassas zamanlama için faster-whisper gerekir; ilk geçiş zamanları kullanılıyor.'));
      return found.map((w) => ({ ...w, confirmed: true }));
    }
    const cands = S.uniqueMoments(found);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coliez-r-'));
    try {
      // ust uste binen pencereler birlestirilir
      const wins = [];
      const sorted = cands.map((c, i) => ({ c, i })).sort((a, b) => (a.c.key < b.c.key ? -1 : a.c.key > b.c.key ? 1 : a.c.ms - b.c.ms));
      const of = new Array(cands.length);
      for (const { c, i } of sorted) {
        const lo = Math.max(0, c.ms - REFINE_PAD), hi = c.me + REFINE_PAD;
        const l = wins[wins.length - 1];
        if (l && l.key === c.key && lo <= l.hi && hi - l.lo <= 30) { l.hi = Math.max(l.hi, hi); of[i] = l; }
        else { const w = { key: c.key, media: c.media, stream: c.stream, lo, hi }; wins.push(w); of[i] = w; }
      }
      for (let i = 0; i < wins.length; i++) {
        const w = wins[i];
        $('info').textContent = `${label}: ${T('küfürler yeniden dinleniyor')} ${i + 1}/${wins.length}`;
        M.note = $('info').textContent; renderModal();
        w.wav = path.join(tmp, `w${i}.wav`);
        await extractWav(w.media, w.stream, w.lo, w.hi - w.lo, w.wav);
      }
      const list = path.join(tmp, 'list.json'), out = path.join(tmp, 'out.json');
      fs.writeFileSync(list, JSON.stringify(wins.map((w) => ({ wav: w.wav, lo: w.lo }))));
      const r = await runFw(eng, ['refine', list, out, REFINE_MODEL, $('sublang').value], {
        keep: 6000,
        onText: (t) => {
          const m = t.match(/P (\d+)/g);
          if (!m) return;
          $('info').textContent = `${label}: ${T('hassas zamanlama')} ${m[m.length - 1].slice(2)}/${wins.length}`;
          M.note = $('info').textContent; renderModal();
        }
      }, out);
      if (cancel) throw new Error(T('İptal edildi.'));
      if (!fs.existsSync(out)) {
        log('⚠ ' + T('Hassas zamanlama çalışmadı, ilk geçiş zamanları kullanılıyor: ') + r.text.slice(-200));
        return found.map((w) => ({ ...w, confirmed: true }));
      }
      const res = JSON.parse(fs.readFileSync(out, 'utf8')).windows || [];
      const byWin = new Map(wins.map((w, i) => [w, res[i] || { words: [] }]));
      const mediaCands = cands.map((c) => ({ ...c, s: c.ms, e: c.me }));
      const refined = S.matchRefined(mediaCands, cands.map((_, i) => byWin.get(of[i])), curseRules());
      const outList = [];
      for (const it of refined) {
        const sn = S.snapToSpeech(it, speechOf(it.key));
        const m = { ...it, s: sn.s, e: sn.e, ms: sn.s, me: sn.e, snapped: sn.snapped };
        outList.push(...D.mapSubtitles([m], pieces.filter((p) => p.key === it.key), 0.02)); // timeline'daki butun kopyalar
      }
      return outList.sort((a, b) => a.s - b.s);
    } finally {
      try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
    }
  }

  // Kisa medya pencerelerini buyuk modelle, kisa baglamla yeniden dinler (Shorts altyazisi icin isabetli kelime zamani).
  // wins: [{media, stream, lo, hi}] (medya zamani). Donus: her pencere icin [{s, e, w, p}] (medya zamani) ya da motor yoksa null
  // Son tam transkriptin modeli (Shorts ayni modelle bosuna yeniden dinlemesin)
  function transcriptModel() {
    let m = '';
    for (const x of transcripts.values()) if (x && x.sig) m = String(x.sig).split('|')[0];
    return m;
  }
  async function relisten(wins, label) {
    const eng = await detectEngine();
    if (!eng || eng.kind !== 'fw' || !wins.length) return null;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coliez-l-'));
    try {
      const items = [];
      for (let i = 0; i < wins.length; i++) {
        const w = wins[i], wav = path.join(tmp, `w${i}.wav`);
        $('info').textContent = `${label}: ${T('ses hazırlanıyor...')} ${i + 1}/${wins.length}`;
        await extractWav(w.media, w.stream, w.lo, w.hi - w.lo, wav);
        items.push({ wav, lo: w.lo, soft: w.soft || [] });
      }
      const list = path.join(tmp, 'list.json'), out = path.join(tmp, 'out.json');
      fs.writeFileSync(list, JSON.stringify(items));
      $('info').textContent = `${label}: ${T('altyazı dikkatlice yeniden dinleniyor')} (${$('submodel').value})...`;
      const r = await runFw(eng, ['refine', list, out, $('submodel').value, $('sublang').value], {
        keep: 6000,
        onText: (t) => {
          const m = t.match(/P (\d+)/g);
          if (m) $('info').textContent = `${label}: ${T('altyazı dikkatlice yeniden dinleniyor')} ${m[m.length - 1].slice(2)}/${wins.length}`;
        }
      }, out);
      if (cancel) throw new Error(T('İptal edildi.'));
      if (!fs.existsSync(out)) {
        log('⚠ ' + T('Altyazı yeniden dinlenemedi, ilk transkript kullanılıyor: ') + String(r.text).slice(-200));
        return null;
      }
      const js = JSON.parse(fs.readFileSync(out, 'utf8')), res = js.windows || [];
      const arr = wins.map((w, i) => Object.assign((res[i] && res[i].words) || [], { en: (res[i] && res[i].en) || [] }));
      arr.lang = js.lang || ''; // tanınan dil (altyazi yazim kurallari)
      return arr;
    } finally {
      try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
    }
  }

  // Yazilarin gercek sese uyumu. items: [{media, stream, lo, hi, texts}] -> [[puan, ...]] | null (olculemedi)
  const SCORE_JOBS = 4;
  async function scoreTexts(items, label) {
    if (!items.length) return [];
    const eng = await detectEngine();
    if (!eng || eng.kind !== 'fw') return null;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coliez-s-'));
    try {
      const wavs = items.map((_, i) => path.join(tmp, `s${i}.wav`));
      let next = 0;
      await Promise.all(Array.from({ length: Math.min(SCORE_JOBS, items.length) }, async () => {
        while (next < items.length) { const i = next++; await extractWav(items[i].media, items[i].stream, items[i].lo, items[i].hi - items[i].lo, wavs[i]); }
      }));
      const list = path.join(tmp, 'list.json'), out = path.join(tmp, 'out.json');
      fs.writeFileSync(list, JSON.stringify(items.map((x, i) => ({ wav: wavs[i], texts: x.texts }))));
      let n = 0;
      const show = () => { $('info').textContent = `${label}: ${T('düzeltmeler sesle karşılaştırılıyor')} ${n}/${items.length}`; };
      show();
      const lang = $('sublang').value === 'auto' ? 'tr' : $('sublang').value;
      const r = await runFw(eng, ['score', list, out, $('submodel').value, lang], {
        keep: 6000, onText: (t) => { n += (t.match(/P 1/g) || []).length; show(); }
      }, out);
      if (cancel) throw new Error(T('İptal edildi.'));
      if (!fs.existsSync(out)) throw new Error(String(r.text).slice(-200));
      return JSON.parse(fs.readFileSync(out, 'utf8')).scores || null;
    } finally {
      try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* gecici klasor */ }
    }
  }

  // ---------- altyazi ----------
  // Eski surumun varsayilan listesi kayitliysa (kullanici degistirmemis) yeni genis listeye gecilir
  const OLD_DEFAULT_SIG = 'sik,!sikke,!siklon,!siklam,skm,sktr,skrm,amk,amq,aq,mk,amın,amcık,amı,orospu,orosbu,oç,piç,yarak,yarağ,yarra,' +
    'dalyarak,dalyarrak,göt,!götür,taşak,taşşak,kahpe,kaltak,pezevenk,puşt,ibne,gavat,yavşak,sürtük,kancık,şıllık,fuck,motherfuck,' +
    'shit,bitch,asshole,dick,cunt';
  const ruleSig = (text) => S.parseRules(text).map((r) => (r.neg ? '!' : '') + (r.root || '')).join(',');
  function loadCurses() {
    try {
      const t = localStorage.getItem('coliezautocut_curses');
      if (t && ruleSig(t) !== OLD_DEFAULT_SIG) return t;
    } catch (e) {}
    return S.DEFAULT_LIST;
  }
  function loadInsults() {
    try { const t = localStorage.getItem('coliezautocut_insults'); if (t) return t; } catch (e) {}
    return S.INSULT_LIST;
  }
  // Kufurler her zaman; hakaretler sadece "Hakaretleri de sansurle" acikken
  const curseRules = () => S.parseRules(loadCurses() + ($('censinsult').checked ? '\n' + loadInsults() : ''));

  // Uydurma sozler (ozellikle dini) altyaziya girmez (js/subtrust.js); sansur ve kesim butun dokumu kullanmaya devam eder
  const trustedWords = (words) => (window.ACTRUST && S.resolveLang($('sublang').value, detectedLang()) === 'tr' ? window.ACTRUST.trusted(words, null) : words);
  // edit: kullanici satirlari eklemeden once duzenler (sadece 'Sadece altyazi uret'te)
  async function generateSubtitles(clips, cuts, ripple, seqId, wordsIn, fps, edit) {
    let words = wordsIn || (await timelineWords(clips, cuts, ripple, T('Altyazı'))).words;
    words = trustedWords(words);
    if (!words.length) { log('⚠ Konuşma bulunamadı, altyazı üretilmedi.'); return false; }
    if (edit && window.ACEDITWORDS) {
      const r = await window.ACEDITWORDS([{ words }], { okText: T("Timeline'a ekle") });
      if (!r) { log('ℹ ' + T('Altyazı eklenmedi (düzenleme iptal edildi).')); return T('İptal edildi.'); }
      words = r[0];
      if (!words.length) return false;
    }
    const flags = $('submask').checked ? S.findProfane(words, curseRules()) : null;
    const idx = new Map(words.map((w, i) => [w, i]));
    const lines = S.buildLines(words, { maxChars: Math.round(num('submax', 38, 10)), mask: flags ? (w) => flags[idx.get(w)] : null, lang: $('sublang').value, detected: detectedLang() });
    const st = stamp(), style = $('substyle').value;
    const items = D.tidySubtitles(lines);
    const file = path.join(outDir(), `altyazi_${st}.srt`);
    fs.writeFileSync(file, D.buildSrt(items), 'utf8');
    log(`${items.length} altyazı satırı üretildi: ${file}`);
    if (style === 'track' || style === 'both') {
      await ensureSeq(seqId);
      const r = String(await evalJSX('importSubtitles(' + JSON.stringify({ seqId, path: file, name: path.basename(file) }) + ')'));
      const q = r.split('|');
      if (q[0] !== 'OK') log('⚠ Projeye aktarılamadı: ' + (q[1] || r) + '\n  SRT dosyasını Project paneline elle sürükleyebilirsin.');
      else if (q[1] === 'track') {
        log('✔ Altyazı timeline\'a eklendi. Stil için Essential Graphics > Captions bölümüne bak.');
        // Hepsini yap ikinci calismada ayni sequence'e altyazi track'ini tekrar eklemesin
        try { const k = 'coliezautocut_capseqs', a = JSON.parse(localStorage.getItem(k) || '[]'); if (a.indexOf(seqId) < 0) localStorage.setItem(k, JSON.stringify(a.concat([seqId]).slice(-300))); } catch (e) { /* kayitsiz devam */ }
      }
      else log('Altyazı projeye aktarıldı. Project panelinden timeline\'a sürükle (otomatik ekleme bu sürümde çalışmadı).');
    }
    if (style !== 'track') {
      try { await styledSubtitles(lines, seqId, st, fps); } catch (e) { log('⚠ Vurgulu altyazı: ' + e.message); }
    }
    return true;
  }

  const OVERLAY_MAX_H = 1080;
  // Vurgulu / animasyonlu altyazi: ASS -> libass ile seffaf (alfa) MOV -> en ustteki video track'i
  async function styledSubtitles(lines, seqId, st, fpsIn, durIn) {
    await ensureSeq(seqId);
    const fmtInfo = JSON.parse(String(await evalJSX('getSeqFormat()')));
    if (fmtInfo.error) throw new Error(fmtInfo.error);
    const fps = fpsIn || (state && state.fps) || 30;
    const endAt = parseFloat(String(await evalJSX('getSeqEnd()')));
    const dur = durIn > 0 ? durIn : Math.max(1, (endAt > 0 ? endAt : lines[lines.length - 1].e) + 0.5);
    // 4K / cok uzun sequence'te katman en fazla 1080p cizilir (qtrle dosyasi devlesip saatler suruyordu); Premiere'de olceklenir
    const down = Math.min(1, OVERLAY_MAX_H / Math.max(1, fmtInfo.h));
    const W = Math.round((fmtInfo.w * down) / 2) * 2, H = Math.round((fmtInfo.h * down) / 2) * 2; // qtrle cift boyut ister
    const ass = path.join(outDir(), `altyazi_vurgulu_${st}.ass`);
    fs.writeFileSync(ass, S.buildAss(lines, { w: W, h: H, color: $('subcolor').value, size: parseFloat($('subsize').value) || 1, preset: $('subpreset').value, pos: $('subpos').value, lang: $('sublang').value, detected: detectedLang() }), 'utf8');
    const mov = path.join(outDir(), `altyazi_vurgulu_${st}.mov`);
    log(`${T('Vurgulu altyazı katmanı çiziliyor')} (${W}x${H}, ${fmt(dur)})...`);
    // ass filtresi Windows yolundaki ':' ve ters boluyle sorun cikarir: calisma klasoru ayarlanip goreli ad verilir
    const t0 = Date.now();
    const r = await runProc(ffmpegPath(), ['-y', '-v', 'error', '-progress', 'pipe:1', '-f', 'lavfi', '-i',
      `color=c=black@0:s=${W}x${H}:r=${fps}:d=${dur.toFixed(3)},format=argb`, '-vf', `ass=${path.basename(ass)}:alpha=1`,
      '-c:v', 'qtrle', '-pix_fmt', 'argb', mov], {
      spawn: { cwd: path.dirname(ass) },
      onText: (t) => {
        const m = t.match(/out_time_us=(\d+)/g);
        if (!m) return;
        const sec = parseInt(m[m.length - 1].split('=')[1], 10) / 1e6;
        $('info').textContent = `${T('Vurgulu altyazı')} %${Math.min(99, Math.round((100 * sec) / dur))}`;
        M.note = $('info').textContent; renderModal();
      }
    });
    if (cancel) throw new Error(T('İptal edildi.'));
    if (r.code !== 0 || !fs.existsSync(mov)) throw new Error(T('Katman çizilemedi: ') + r.text.slice(-300));
    await ensureSeq(seqId);
    const q = String(await evalJSX('placeOverlay(' + JSON.stringify({ seqId, path: mov, scale: down < 1 ? 100 / down : 0 }) + ')')).split('|');
    if (q[0] !== 'OK') throw new Error(q[1] || q[0]);
    log(`✔ ${T('Vurgulu altyazı katmanı eklendi')}: V${q[1]} (${fmt((Date.now() - t0) / 1000)}). ${T('Rengi/boyutu değiştirmek için Altyazı sekmesinden tekrar üret.')}`);
  }

  // ---------- kufur sansuru ----------
  let censorState = null; // {seqId, fps, items, tracks, media}
  function duckSource() {
    let p = '';
    try { p = localStorage.getItem('coliezautocut_duck') || ''; } catch (e) {}
    return p && fs.existsSync(p) ? p : path.join(extDir(), 'sounds', 'ordek.mp3');
  }
  // Ordek sesinin bas/son sessizligi kirpilir; uzun kufurler icin arka arkaya "vak vak" surumleri
  // (en uzun sansur araligini dolduracak kadar, en fazla 10 tekrar)
  async function duckVariants(maxLen) {
    const src = duckSource();
    if (!fs.existsSync(src)) { log('⚠ Ördek sesi dosyası yok: ' + src); return null; }
    const st = fs.statSync(src);
    const h = crypto.createHash('sha1').update(`${src}|${st.size}|${Math.round(st.mtimeMs)}|d1`).digest('hex').slice(0, 12);
    const dir = path.join(outDir(), 'sansur_sesleri');
    fs.mkdirSync(dir, { recursive: true });
    const one = path.join(dir, `ordek_${h}_1.wav`);
    if (!fs.existsSync(one)) {
      const trim = 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,afade=t=in:d=0.004';
      const r = await runProc(ffmpegPath(), ['-y', '-v', 'error', '-i', src, '-vn', '-af', trim, '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', one]);
      if (r.code !== 0 || !fs.existsSync(one)) { try { fs.unlinkSync(one); } catch (e) { /* olusmamis */ } log('⚠ Ördek sesi hazırlanamadı: ' + r.text.slice(-200)); return null; }
    }
    const d1 = (await probeMedia(one)).duration || 0.2;
    const out = [{ path: one, dur: d1 }];
    const need = Math.min(10, Math.max(1, Math.ceil(((maxLen || 0.5) + 0.05) / d1)));
    if (need > 1) {
      for (let n = 2; n <= need; n++) {
        const f = path.join(dir, `ordek_${h}_${n}.wav`);
        if (!fs.existsSync(f)) {
          const r = await runProc(ffmpegPath(), ['-y', '-v', 'error', '-stream_loop', String(n - 1), '-i', one, '-c:a', 'pcm_s16le', f]);
          if (r.code !== 0) { try { fs.unlinkSync(f); } catch (e) { /* olusmamis */ } } // yarida durdurulan dosya sonraki islerde kullanilmasin
        }
        if (fs.existsSync(f)) out.push({ path: f, dur: d1 * n });
      }
    }
    return out;
  }

  // Ilk gecisteki adaylar -> hassas zamanlama (yeniden dinleme + VAD). Dogrulanamayan aday,
  // ilk gecis olasiligi yuksekse yine secili gelir ama "kontrol et" diye isaretlenir.
  async function findCurses(tw, label) {
    const flags = S.findProfane(tw.words, curseRules());
    const cands = tw.words.filter((_, i) => flags[i]);
    if (!cands.length) return [];
    const items = await refineCurses(cands, tw.pieces, label);
    return items.map((w) => ({ ...w, on: w.confirmed || w.p >= 0.5, unsure: !w.confirmed }));
  }

  function renderCensorList() {
    const box = $('censlist');
    if (!censorState) { box.innerHTML = ''; $('censapply').disabled = true; return; }
    const it = censorState.items;
    const html = escHtml;
    box.innerHTML = it.map((w, i) => `<div class="cr${w.on ? '' : ' off'}"><input type="checkbox" data-ci="${i}"${w.on ? ' checked' : ''}>` +
      `<b class="pl" data-cplay="${i}" title="Orijinal sesi dinle">▶</b><span data-ct="${w.s}">${fmtT(w.s)} · ${html(w.text)}` +
      `${w.unsure ? ` <small>(${T('doğrulanamadı, dinle')})</small>` : w.p < 0.6 ? ` <small>(${T('emin değil')} %${Math.round(w.p * 100)})</small>` : ''}</span></div>`).join('');
    const on = it.filter((w) => w.on).length;
    $('censinfo').textContent = it.length ? `${it.length} küfür bulundu, ${on} tanesi sansürlenecek. ▶ ile dinle, yanlışsa işareti kaldır.` : 'Küfür bulunamadı.';
    $('censapply').disabled = busy || !on || !!censorState.applied;
  }

  async function applyCensor(st) {
    const items = st.items.filter((w) => w.on);
    if (!items.length) { log('ℹ Sansürlenecek küfür yok.'); return true; }
    const mute = $('censmute').checked, duck = $('censduck').checked, mark = $('censmark').checked;
    if (!mute && !duck && !mark) { log('⚠ Sansür sekmesinde hiçbir işlem seçili değil.'); return false; }
    const pad = num('censpad', 60, 0) / 1000;
    // yakin kelimeler tek aralik (ayni klipte ust uste anahtar kare olmasin)
    const raw = items.map((w) => ({ r: S.censorRange(w, pad), label: S.maskWord(w.text) + (w.unsure ? ' (?)' : '') })).sort((a, b) => a.r[0] - b.r[0]);
    const merged = [];
    for (const x of raw) {
      const l = merged[merged.length - 1];
      if (l && x.r[0] <= l.r[1] + 0.12) { l.r[1] = Math.max(l.r[1], x.r[1]); l.label += ' ' + x.label; }
      else merged.push({ r: [Math.max(0, x.r[0]), x.r[1]], label: x.label });
    }
    const ducks = duck ? await duckVariants(Math.max(...merged.map((x) => x.r[1] - x.r[0]))) : null;
    if (duck && !ducks) return false;
    log(`Sansür uygulanıyor: ${items.length} küfür (${merged.length} aralık)...`);
    let duckTrack = -1, nm = 0, nd = 0, nk = 0, nf = 0;
    const CH = 20;
    for (let o = 0; o < merged.length; o += CH) {
      if (cancel) { log('⚠ Sansür yarıda durduruldu.'); return false; }
      const part = merged.slice(o, o + CH);
      await ensureSeq(st.seqId);
      const r = String(await evalJSXTimeout('censorChunk(' + JSON.stringify({
        seqId: st.seqId, fps: st.fps, ranges: part.map((x) => x.r), labels: part.map((x) => x.label),
        tracks: st.tracks, media: st.media, fade: 0.012, mute, mark, ducks, duckTrack, duckRanges: duckTrack < 0 ? merged.map((x) => x.r) : []
      }) + ')', 300000));
      const q = r.split('|');
      if (q[0] !== 'OK') { log('⚠ Sansür hatası: ' + (q[1] || r)); return false; }
      nm += +q[1]; nd += +q[2]; nk += +q[3]; nf += +q[4]; duckTrack = parseInt(q[5], 10);
      $('info').textContent = `Sansür ${Math.min(o + CH, merged.length)}/${merged.length}`;
      M.note = $('info').textContent; renderModal();
      await tick();
    }
    st.applied = true;
    st.missed = nf;   // sesi kisilamayan aralik: "Hepsini yap" raporu sansuru tamam saymaz
    if (mute && !nm && nf) {
      // ordek konup kufur kisilmadiysa sonuc yanlis: basari gibi gosterme
      log(`⚠ Sansür yarım kaldı: ${nf} aralıkta küfrün sesi kısılamadı (konuşma klibi bulunamadı). Ördek sesleri A${duckTrack + 1} track'inde; o track'i silip sansürü tekrar dene.`);
      return false;
    }
    log(`✔ Sansür bitti: ${mute ? `${nm} aralıkta ses kısıldı, ` : ''}${duck ? `${nd} ördek sesi (A${duckTrack + 1}), ` : ''}${mark ? `${nk} marker` : ''}` +
      (nf ? ` · ⚠ ${nf} aralıkta ses klibi bulunamadı (kilitli track / farklı kaynak?)` : ''));
    log('ℹ Kontrol: Markers panelinde "Sansür" marker\'larını gez. Yanlış biri varsa ördek klibini sil, ses anahtar karelerini kaldır.');
    return true;
  }

  // Kesimden sonra (ya da elle) bulunan kufurler: onay modunda listeye, degilse dogrudan uygula
  async function censorFlow(seqId, fps, clips, tracks, tw) {
    const items = await findCurses(tw, T('Sansür'));
    const media = [...new Set(clips.map((c) => c.media))];
    await ensureSeq(seqId);
    censorState = { seqId, fps, items, tracks: tracks || [], media, applied: false, endAt: parseFloat(await evalJSX('getSeqEnd()')) };
    renderCensorList();
    if (!items.length) { log('ℹ Küfür bulunamadı, sansür gerekmedi.'); return true; }
    log(`${items.length} küfür bulundu: ${items.slice(0, 12).map((w) => `${fmtT(w.s)} ${S.maskWord(w.text)}`).join(', ')}${items.length > 12 ? ' …' : ''}`);
    const uns = items.filter((w) => w.unsure);
    if (uns.length) log(`⚠ ${uns.length} ${T('tanesi yeniden dinlemede doğrulanamadı')} (${uns.filter((w) => w.on).length} ${T('seçili')}). ${T('Marker adında (?) var, dinleyip kontrol et.')}`);
    if ($('censreview').checked) { log('ℹ Onay modu: Sansür sekmesinde listeyi kontrol edip "Seçilenleri sansürle"ye bas.'); return true; }
    return applyCensor(censorState);
  }

  $('censlist').addEventListener('change', (e) => {
    const t = e.target;
    if (!censorState || !t.dataset || t.dataset.ci === undefined) return;
    censorState.items[+t.dataset.ci].on = t.checked;
    renderCensorList();
  });
  $('censlist').addEventListener('click', async (e) => {
    const t = e.target;
    if (!censorState || !t.dataset) return;
    if (t.dataset.cplay !== undefined) {
      const w = censorState.items[+t.dataset.cplay];
      await playMedia(w.media, w.stream, Math.max(0, w.ms - 0.8), Math.min(6, w.me - w.ms + 1.6));
    } else if (t.dataset.ct !== undefined) {
      await evalJSX('goTo(' + JSON.stringify({ seqId: censorState.seqId, t: parseFloat(t.dataset.ct) }) + ')');
    }
  });

  async function playMedia(media, stream, t0, dur) {
    const file = path.join(os.tmpdir(), `coliez_dinle_${process.pid}.wav`);
    const r = await runProc(ffmpegPath(), ['-y', '-v', 'error', ...D.audioArgs(media, stream, 22050, t0, dur), '-c:a', 'pcm_s16le', file]);
    if (r.code !== 0) { log('⚠ Ses çıkarılamadı: ' + r.text.slice(-120)); return; }
    try {
      if (audioEl) audioEl.pause();
      audioEl = new Audio(fileUrlOf(file) + '?' + Date.now());
      await audioEl.play();
    } catch (e) { log('⚠ Ses çalınamadı: ' + e.message); }
  }

  // Kesmeden yapilan islerde (altyazi / sansur) ilerleme, isin baslatildigi sekmede de gorunsun:
  // Kes sekmesindeki durum satirinin kopyasi + gecen sure + Durdur. Bitince sonuc ve toplam sure kalir.
  const JOB_TICK_MS = 500;
  // Uzun islemlerde paneli kapatan "timeline'a dokunma" katmani. busy bayragini izler; kisa islerde gorunmez.
  const BUSY_SHOW_AFTER_MS = 700;
  let busyTitle = '', busySince = 0;
  function busyTick() {
    if (bell) {
      if (busy && !busySince) bellToast = lastToast;
      bell.tick(busy, Date.now(), chain || document.body.classList.contains('allrun'), lastToast !== bellToast && /^⚠/.test(lastToast));
    }
    const box = $('busy');
    if (!busy) { busySince = 0; busyTitle = ''; box.classList.remove('show'); return; }
    if (!busySince) busySince = Date.now();
    const ms = Date.now() - busySince;
    if ($('modal').classList.contains('show') || ms < BUSY_SHOW_AFTER_MS) { box.classList.remove('show'); return; }
    const p = parseFloat($('prog').style.width) || 0;
    // yalnizca degisen degerler yazilir (250 ms'de bir 5 ogeyi yeniden yazmak gereksiz yerlesim yapiyordu)
    const now = $('info').textContent.trim();
    setIf('btitle', 'textContent', window.ACWORK ? T(window.ACWORK.head(now, busyTitle)) : busyTitle || T('İşlem sürüyor'));
    setIf('bjob', 'textContent', busyTitle || '');
    setIf('bstep', 'textContent', now || T('Hazırlanıyor...'));
    const ind = p <= 0 || p >= 100;
    if (busyLast.ind !== ind) { busyLast.ind = ind; $('bwrap').classList.toggle('ind', ind); }
    const bw = p > 0 && p < 100 ? p + '%' : '';
    if (busyLast.bw !== bw) { busyLast.bw = bw; $('bbar').style.width = bw; }
    setIf('btime', 'textContent', `${T('Geçen süre')}: ${fmt(ms / 1000)}${ind ? '' : ' · %' + Math.round(p)}`);
    const sd = $('stop').style.display === 'block' ? 'block' : 'none';
    if (busyLast.sd !== sd) { busyLast.sd = sd; $('bstop').style.display = sd; }
    if (!box.classList.contains('show')) box.classList.add('show');
  }
  const busyLast = {};
  function setIf(id, prop, v) { const k = id + '.' + prop; if (busyLast[k] === v) return; busyLast[k] = v; $(id)[prop] = v; }
  setInterval(busyTick, 250);
  $('bstop').onclick = () => $('stop').onclick();
  function jobStatus(id) {
    const el = $(id), t0 = Date.now();
    let last = '';
    const elapsed = () => fmt((Date.now() - t0) / 1000);
    const stop = document.createElement('button');
    stop.className = 'sec tiny'; stop.textContent = T('Durdur'); stop.style.marginLeft = '6px';
    stop.onclick = () => $('stop').onclick();
    let shown = null;
    const draw = () => {
      const info = $('info').textContent.trim();
      if (info) last = info;
      const txt = `${last || T('Hazırlanıyor...')} · ${T('geçen')} ${elapsed()}`;
      if (txt === shown && el.lastChild === stop) return; // degismediyse yeniden kurma
      shown = txt;
      el.className = 'jobstat';
      el.textContent = txt;
      el.appendChild(stop);
    };
    draw();
    const timer = setInterval(draw, JOB_TICK_MS);
    return {
      end(ok, msg) {
        clearInterval(timer);
        if (bell) bell.result(ok);
        el.className = 'jobstat ' + (ok ? 'ok' : 'warn');
        el.textContent = `${ok ? '✔' : '⚠'} ${msg} · ${T('toplam süre')} ${elapsed()}`;
      }
    };
  }

  // Elle: secili kaynakta (kesmeden) altyazi / kufur bul. fn false donerse sonuc "bulunamadi" sayilir.
  // noFetch: kaynak klipleri okunmaz (fn(null)); Araclar sekmesindeki timeline islemleri icin
  async function sourceJob(fn, statId, okMsg, title, noFetch) {
    if (busy) return;
    busy = true; cancel = false; busyTitle = title || '';
    if (bell) { bellToast = lastToast; bell.begin(Date.now(), !statId); }   // durum satiri olmayan is sohbetin videoyu okumasidir: cevap beklenirken calmaz
    setButtons(); $('analyze').disabled = true; $('stop').style.display = 'block';
    const js = statId ? jobStatus(statId) : null;
    try {
      const f = noFetch ? null : await fetchClips();
      jobSeq = f ? f.info.seqId : '';
      if (!f && !noFetch) { if (js) js.end(false, fetchErr || T('Kaynak okunamadı, Kayıt sekmesine bak.')); return; }
      const r = await fn(f);
      if (js) js.end(r !== false, r === false ? T('Konuşma bulunamadı.') : (typeof r === 'string' ? r : okMsg || T('Bitti.')));
    } catch (e) {
      // kullanici durdurduysa surecin cikis hatasi (kod 1) degil, iptal yazilir
      const msg = cancel ? T('İptal edildi.') : e.message;
      log((cancel ? 'ℹ ' : '⚠ ') + msg);
      if (js) js.end(false, msg);
    } finally {
      busy = false; jobSeq = ''; $('analyze').disabled = false; $('stop').style.display = 'none';
      if (window.ACREMIND) window.ACREMIND.refresh();
      if (window.ACTOOLS_UI && window.ACTOOLS_UI.idle) window.ACTOOLS_UI.idle();   // Shorts onizlemeleri
      $('info').textContent = ''; setButtons(); renderCensorList();
    }
  }
  $('subonly').onclick = () => sourceJob((f) => generateSubtitles(f.clips, [], true, f.info.seqId, null, f.info.fps, $('subedit').checked), 'substat', T('Altyazı eklendi.'), T('Altyazı üretiliyor'));
  // Zaman damgali duz metin: YouTube basligi / aciklamasi / bolumleri yazdirmak icin (panoya + dosyaya)
  const ytTime = (sec) => {
    const t = Math.max(0, Math.floor(sec)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s2 = t % 60;
    const p2 = (n) => (n < 10 ? '0' : '') + n;
    return h ? `${h}:${p2(m)}:${p2(s2)}` : `${m}:${p2(s2)}`;
  };
  function copyText(text) {
    const t = document.createElement('textarea');
    t.value = text; document.body.appendChild(t); t.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(t);
    return ok;
  }
  $('subexport').onclick = () => sourceJob(async (f) => {
    const tw = await timelineWords(f.clips, [], true, T('Altyazı'));
    tw.words = trustedWords(tw.words);
    if (!tw.words.length) { log('⚠ Konuşma bulunamadı, altyazı üretilmedi.'); return false; }
    const lines = S.buildLines(tw.words, { maxChars: 110, maxDur: 15, gap: 1.2, lang: $('sublang').value, detected: tw.lang });
    const end = lines[lines.length - 1].e;
    const text = [`# ${T('Video altyazısı')} (${T('süre')} ${ytTime(end)}) — ${T('zamanlar kesilmiş videoya göredir')}`, '']
      .concat(lines.map((l) => `[${ytTime(l.s)}] ${l.text}`)).join('\r\n') + '\r\n';
    let seqName = '';
    await holdSeq();
    try { seqName = JSON.parse(String(await evalJSX('getSeqFormat()'))).name || ''; } catch (e) { /* adsiz devam */ }
    const dir = videoDir(seqName, 'Altyazı', (f.clips || []).map((c) => c.media).find(Boolean));
    const file = path.join(dir, `altyazi_metni_${stamp()}.txt`);
    fs.writeFileSync(file, text, 'utf8');
    const ok = copyText(text);
    log(`✔ ${T('Altyazı metni çıkarıldı')} (${lines.length} ${T('satır')}): ${file}` + (ok ? ` · ${T('panoya da kopyalandı, Claude\'a yapıştırabilirsin.')}` : ''));
    return `${T('Altyazı metni çıkarıldı')} (${lines.length} ${T('satır')})` + (ok ? ` · ${T('panoya kopyalandı')}` : '');
  }, 'substat', null, T('Altyazı metni çıkarılıyor'));
  // Disa aktarma klasoru: varsayilan Masaustu (OneDrive'a tasinmis olsa bile gercek Masaustu), istenirse secilen klasor
  // Gercek Masaustu yolu (OneDrive'a tasinmis olabilir) ilk kullanimda senkron bulunur: erken disa aktarmalar
  // eski 'ev klasoru\Desktop' yoluna gitmesin.
  function desktopDir() {
    const d = knownFolder('Desktop', path.join(os.homedir(), 'Desktop'));
    return fs.existsSync(d) ? d : outDir();
  }
  function exportDir() {
    let d = '';
    try { d = localStorage.getItem('coliezautocut_exportdir') || ''; } catch (e) {}
    return d && fs.existsSync(d) ? d : desktopDir();
  }
  // Butun ciktilar tek klasorde: <kayit yeri>\Coliez Studio\<video adi>\<Altyazi | Shorts | Kapak | Bolumler>
  // eski surumden kalan "Coliez AutoCut" klasoru varsa ciktilar bolunmesin diye ona devam edilir
  const outRoot = () => { const d = exportDir(), eski = path.join(d, 'Coliez AutoCut'), yeni = path.join(d, 'Coliez Studio'); return !fs.existsSync(yeni) && fs.existsSync(eski) ? eski : yeni; };
  // Windows'ta gecerli klasor adi: yasak karakter yok, sonda nokta / bosluk yok, ayrilmis adlar (CON, NUL, COM1...) "_" ile
  const RESERVED_NAME = /^(CON|PRN|AUX|NUL|COM\d|LPT\d)(\..*)?$/i;
  const safeName = (s, n) => {
    let v = String(s || '').replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n || 60).replace(/[. ]+$/, '');
    if (RESERVED_NAME.test(v)) v = '_' + v;
    return v;
  };
  // tam yol ~240 karakteri gecmesin (eski Windows / Premiere MAX_PATH): alt klasor + dosya adi icin pay birakilir
  const PATH_MAX = 240, PATH_TAIL = 80;
  function rootDir(sub) {
    const d = path.join(outRoot(), sub || '');
    fs.mkdirSync(d, { recursive: true });
    return d;
  }
  // Ayni videonun ciktilari tek klasorde: kesim/yedek/fragman sequence adlarina eklenen ekler atilir
  const NAME_TAIL = new RegExp(`(\\s*(${CUT_TAG}|Kopya|Copy|kopya|copy|\\d{0,2}\\s*-\\s*Fragman( \\d+)?))+\\s*$`);
  const baseVideoName = (name) => String(name || '').replace(NAME_TAIL, '').trim();
  // Ayni adli iki farkli kayit (ör. iki "Sequence 01") ciktilarini birbirinin uzerine yazmasin: video klasorunde kaynak
  // medyanin yolu (kaynak.json) tutulur; baska kaynaga aitse " (2)", " (3)"... kullanilir. source verilmezse bu oturumda
  // o ad icin son secilen klasor kullanilir.
  const SRC_MARK = 'kaynak.json';
  const normSrc = (p) => path.resolve(String(p)).toLowerCase();
  const pickedDirs = new Map();
  function videoBase(name, source) {
    const root = outRoot();
    const base = safeName(baseVideoName(name), Math.max(8, Math.min(60, PATH_MAX - PATH_TAIL - root.length))) || 'Video', key = root + '|' + base;
    if (!source) return pickedDirs.get(key) || path.join(root, base);
    const want = normSrc(source);
    for (let i = 1; i <= 50; i++) {
      const d = path.join(root, i === 1 ? base : `${base} (${i})`), mk = path.join(d, SRC_MARK);
      let have = '';
      if (fs.existsSync(mk)) {
        // okunamayan / bozuk isaret: klasor baskasinin olabilir, dolu sayilir
        try { have = String(JSON.parse(fs.readFileSync(mk, 'utf8')).kaynak || ''); } catch (e) { have = ''; }
        if (!have || normSrc(have) !== want) continue;
      } else {
        fs.mkdirSync(d, { recursive: true });
        try { fs.writeFileSync(mk, JSON.stringify({ kaynak: source }), 'utf8'); }
        catch (e) { log(`ℹ ${T('Klasör işareti yazılamadı')} (${mk}): ${e.message}`); }
      }
      pickedDirs.set(key, d);
      return d;
    }
    return path.join(root, base);
  }
  // Videonun var olan cikti klasoru (olusturmaz); yoksa ''
  function videoFound(name, source) {
    const root = outRoot(), base = safeName(baseVideoName(name), Math.max(8, Math.min(60, PATH_MAX - PATH_TAIL - root.length))) || 'Video';
    for (let i = 1; i <= 50; i++) {
      const d = path.join(root, i === 1 ? base : `${base} (${i})`);
      if (!fs.existsSync(d)) return '';
      try {
        const have = JSON.parse(fs.readFileSync(path.join(d, SRC_MARK), 'utf8')).kaynak;
        if (!source || normSrc(have) === normSrc(source)) return d;
      } catch (e) { /* isaretsiz klasor: baska videonun olabilir */ }
    }
    return '';
  }
  function videoDir(name, sub, source) {
    const d = path.join(videoBase(name, source), sub || '');
    fs.mkdirSync(d, { recursive: true });
    return d;
  }
  function showExportDir() {
    let custom = '';
    try { custom = localStorage.getItem('coliezautocut_exportdir') || ''; } catch (e) {}
    $('subexportdir').textContent = custom && fs.existsSync(custom) ? exportDir() : T('Masaüstü');
    $('subexportdir').title = exportDir();
  }
  $('subexportpick').onclick = () => {
    try {
      const r = window.cep.fs.showOpenDialogEx(false, true, T('Altyazının kaydedileceği klasörü seç'), exportDir());
      const p = r && r.data && r.data[0];
      if (!p) return;
      localStorage.setItem('coliezautocut_exportdir', p);
      showExportDir(); log(T('Altyazı kayıt yeri') + ': ' + p);
    } catch (e) { log('⚠ ' + e.message); }
  };
  $('subexportdesk').onclick = () => {
    try { localStorage.removeItem('coliezautocut_exportdir'); } catch (e) {}
    showExportDir(); log(T('Altyazı kayıt yeri') + ': ' + exportDir());
  };
  setTimeout(showExportDir, 0);

  $('censfind').onclick = () => sourceJob(async (f) => {
    const tw = await timelineWords(f.clips, [], true, T('Sansür'), false);
    const items = await findCurses(tw, T('Sansür'));
    await holdSeq();
    censorState = { seqId: f.info.seqId, fps: f.info.fps, items, tracks: f.tracks, media: [...new Set(f.clips.map((c) => c.media))], applied: false, endAt: parseFloat(await evalJSX('getSeqEnd()')) };
    log(items.length ? `${items.length} küfür bulundu. Listeyi kontrol et, sonra "Seçilenleri sansürle".` : 'Küfür bulunamadı.');
    return items.length ? `${items.length} ${T('küfür bulundu')}` : T('Küfür bulunamadı.');
  }, 'censstat', null, T('Küfürler aranıyor'));
  $('censapply').onclick = async () => {
    if (busy || !censorState) return;
    busy = true; cancel = false; busyTitle = T('Sansür uygulanıyor'); setButtons(); $('stop').style.display = 'block';
    const js = jobStatus('censstat');
    try {
      await ensureSeq(censorState.seqId);
      const endNow = parseFloat(await evalJSX('getSeqEnd()'));
      if (Math.abs(endNow - censorState.endAt) > 0.02) { censorState = null; throw new Error(T('Timeline küfürler bulunduktan sonra değişmiş: yanlış yer susmasın diye "Küfürleri bul"a yeniden bas.')); }
      const ok = await applyCensor(censorState);
      js.end(ok, ok ? T('Sansür uygulandı.') : T('Sansür tamamlanamadı, Kayıt sekmesine bak.'));
    } catch (e) { log('⚠ ' + e.message); js.end(false, e.message); }
    finally { busy = false; $('stop').style.display = 'none'; $('info').textContent = ''; setButtons(); renderCensorList(); }
  };

  let duckAudio = null;
  $('censplay').onclick = async () => {
    const v = await duckVariants();
    if (!v) return;
    try { if (duckAudio) duckAudio.pause(); duckAudio = new Audio(fileUrlOf(v[0].path) + '?' + Date.now()); await duckAudio.play(); }
    catch (e) { log('⚠ Ses çalınamadı: ' + e.message); }
  };
  $('censpick').onclick = () => {
    try {
      const r = window.cep.fs.showOpenDialogEx(false, false, 'Ördek / sansür sesi seç', path.dirname(duckSource()), ['mp3', 'wav', 'm4a', 'aac', 'ogg']);
      const p = r && r.data && r.data[0];
      if (!p) return;
      localStorage.setItem('coliezautocut_duck', p);
      showDuck(); log('Sansür sesi: ' + p);
    } catch (e) { log('⚠ Dosya seçilemedi: ' + e.message); }
  };
  function showDuck() { $('censfile').textContent = path.basename(duckSource()); }
  $('curses').value = loadCurses();
  $('cursesave').onclick = () => {
    try { localStorage.setItem('coliezautocut_curses', $('curses').value); } catch (e) {}
    log(`Küfür listesi kaydedildi (${S.parseRules($('curses').value).length} kural).`);
  };
  $('cursereset').onclick = () => {
    try { localStorage.removeItem('coliezautocut_curses'); } catch (e) {}
    $('curses').value = S.DEFAULT_LIST; log('Küfür listesi varsayılana döndü.');
  };
  $('insults').value = loadInsults();
  $('insultsave').onclick = () => {
    try { localStorage.setItem('coliezautocut_insults', $('insults').value); } catch (e) {}
    log(`Hakaret listesi kaydedildi (${S.parseRules($('insults').value).length} kural).`);
  };
  $('insultreset').onclick = () => {
    try { localStorage.removeItem('coliezautocut_insults'); } catch (e) {}
    $('insults').value = S.INSULT_LIST; log('Hakaret listesi varsayılana döndü.');
  };
  showDuck();

  // ---------- motor kurulum / kontrol ----------
  $('subinstall').onclick = async () => {
    if (busy) return;
    busy = true; setButtons();
    try {
      log('Konuşma tanıma motoru kontrol ediliyor...');
      if (await detectEngine(true)) { log('✔ ' + $('enginestat').textContent); return; }
      if (process.platform !== 'win32') { log('⚠ Otomatik kurulum şimdilik sadece Windows\'ta.'); return; }
      log('Eksik bileşenler kuruluyor (internet gerekir, ilk seferde birkaç dakika sürebilir)...');
      await runSetup('ensure');
      if (await detectEngine(true)) log('✔ ' + $('enginestat').textContent);
      else log('⚠ Motor kurulamadı. İnternet bağlantısını kontrol edip tekrar dene.');
    } catch (e) { log('⚠ ' + e.message); }
    finally { busy = false; setButtons(); }
  };

  // scripts/setup-runtime.ps1: uv + Python + faster-whisper + modeller + ffmpeg (kullanici klasorune, yonetici izni yok)
  // scripts/<name>.ps1'i calistirir, ciktisini satir satir Kayit'a yazar. EXT... satirlari panel icindir, gosterilmez.
  async function runPs(name, args) {
    const script = path.join(extDir(), 'scripts', name);
    let pending = ''; // yarim gelen satiri sonraki parcaya sakla (ceviri tam satir ister)
    const emit = (l) => { if (l.trim() && !/^(EXT[A-Z]+|LATEST)\b/.test(l.trim())) log(l.trimEnd()); };
    const r = await runProc(((process.env.SystemRoot || process.env.windir || 'C:\\Windows') + '\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, ...args, '-Lang', I18N.lang, '-Panel'], {
      keep: 20000,
      onText: (t) => {
        const parts = (pending + t).split(/\r?\n|\r/);
        pending = parts.pop();
        parts.forEach(emit);
      }
    });
    emit(pending);
    return r;
  }
  async function runSetup(mode) {
    const r = await runPs('setup-runtime.ps1', ['-Mode', mode]);
    engine = null;
    return r.code === 0;
  }
  function showExtRollback() {
    let prev = '';
    try { prev = fs.readFileSync(path.join(runtimeDir(), 'ext.prev.txt'), 'utf8').replace(/^﻿/, '').split('|')[0].trim(); } catch (e) {}
    $('extrollback').style.display = prev && prev !== VERSION ? '' : 'none';
    $('extrollback').textContent = `↶ ${T('Önceki sürüme dön')} (v${prev})`;
  }
  $('extrollback').onclick = async () => {
    if (busy) return;
    busy = true; setButtons();
    try {
      const r = await runPs('update-extension.ps1', ['-Rollback']);
      const m = r.text.match(/EXTROLLEDBACK\s+(\S+)/);
      if (m) { log(`✔ v${m[1]} ${T('sürümüne dönüldü, panel yeniden açılıyor...')}`); setTimeout(() => location.reload(), 1500); }
    } catch (e) { log('⚠ ' + e.message); }
    finally { busy = false; setButtons(); }
  };
  // ---------- guncelleme bildirimi: gunde bir kez arka planda yeni surum var mi bakar ----------
  const UPD_KEY = 'coliezautocut_updcheck';
  const UPD_EVERY = 20 * 3600 * 1000;
  function httpText(url, ms, hops) {
    hops = hops || 0;
    return new Promise((resolve, reject) => {
      const req = require('https').get(url, { headers: { 'User-Agent': 'ColiezAutoCut/' + VERSION }, timeout: ms || 15000 }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 5) {
          res.resume(); resolve(httpText(new URL(res.headers.location, url).toString(), ms, hops + 1)); return;
        }
        if (res.statusCode !== 200) { res.resume(); reject(new Error('HTTP ' + res.statusCode)); return; }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c) => { body += c; if (body.length > 2e6) req.destroy(new Error('too big')); });
        res.on('end', () => resolve(body));
      });
      req.on('timeout', () => req.destroy(new Error('timeout')));
      req.on('error', reject);
    });
  }
  const RELEASES = 'https://github.com/imcoliez/coliez-studio/releases/latest/download';
  const RELEASES_API = 'https://api.github.com/repos/imcoliez/coliez-studio/releases/latest';
  function verCmp(a, b) {
    const pa = String(a).split('.').map((x) => parseInt(x, 10) || 0), pb = String(b).split('.').map((x) => parseInt(x, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d; }
    return 0;
  }
  // { items: ['ad eski → yeni', ...], reached: GitHub'a ulasildi mi }
  async function findUpdates() {
    const bad = readJson(path.join(runtimeDir(), 'bad.json'), {});
    const items = [];
    let reached = false;
    try {
      // once GitHub API (her zaman guncel); saatlik sinir dolarsa son surumun version.json dosyasi
      let v = '';
      try { v = String(JSON.parse(await httpText(RELEASES_API)).tag_name || '').replace(/^v/, ''); } catch (e) { v = ''; }
      if (!/^\d+(\.\d+){1,3}$/.test(v)) v = String(JSON.parse(await httpText(RELEASES + '/version.json')).version || '');
      reached = /^\d+(\.\d+){1,3}$/.test(v);
      if (/^\d+(\.\d+){1,3}$/.test(v) && verCmp(v, VERSION) > 0 && !(bad.ext || []).includes(v)) items.push(`Coliez Studio ${VERSION} → ${v}`);
    } catch (e) { /* yayin yok / internet yok: sessizce gec */ }
    // Bilesenler (faster-whisper, ffmpeg...) bilerek sabit surumdedir: yayincinin yeni surumu "guncelleme" sayilmaz,
    // yoksa yillar sonra hic kapanmayan bir uyari olurdu. Yalnizca eklentinin kendi yeni surumune bakilir.
    return { items, reached };
  }
  function setUpdStat(text, cls) { const e = $('updstat'); e.textContent = text; e.className = 'stat' + (cls ? ' ' + cls : ''); }
  // Ayarlar > Guncelleme satiri: son kontrolun sonucu
  function showUpdStat(last) {
    if (!last || !last.t) { setUpdStat(''); return; }
    const when = new Date(last.t).toLocaleString(I18N.lang === 'tr' ? 'tr-TR' : 'en-US', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    if (last.items && last.items.length) setUpdStat(`${T('Güncelleme var')}: ${last.items.join(', ')}`, 'warn');
    else if (last.reached === false) setUpdStat(`v${VERSION} · ${T('Güncelleme sunucusuna ulaşılamadı.')} ${T('Eklenti çalışmaya devam eder.')} (${when})`);
    else setUpdStat(`✔ ${T('Her şey güncel')} · v${VERSION} · ${T('son kontrol')} ${when}`, 'ok');
  }
  // Kurulu parcalar (Python, faster-whisper, ffmpeg, modeller, yapay zekâ) eklentiyle ayni dugmeden denetlenir
  function checkParts(items) {
    const S = window.ACSTUDIO, parts = window.ACUPD.check({
      fs, path, rt: runtimeDir(), core: readJson(path.join(extDir(), 'scripts', 'ai', 'core.json'), {}), status: readJson(path.join(runtimeDir(), 'status.json'), {}),
      ai: { chat: !!(S && S.hasModel()), paint: !!(window.ACPAINT && window.ACPAINT.ready()), people: !!(window.ACPAINT && window.ACPAINT.seesPeople()), ytdlp: !!(S && S.P.ytdlp()), tts: !!(window.ACTTS && window.ACTTS.ready()) }
    });
    const box = $('updparts');
    box.textContent = '';
    for (const p of [{ ad: 'Coliez Studio', surum: VERSION, ok: !items.length }].concat(parts)) {
      const row = document.createElement('div'), name = document.createElement('span'), state = document.createElement('b');
      row.className = 'updrow'; name.textContent = T(p.ad);
      state.textContent = p.ok ? `✔ ${p.surum || T('hazır')}` : T(p.istege ? 'kurulu değil (isteğe bağlı)' : p.exe || !p.surum ? 'eksik' : 'güncellenecek');
      row.append(name, state); box.appendChild(row);
    }
    const setup = window.ACUPD.needsSetup(parts), exe = window.ACUPD.needsExe(parts);
    $('updateall').style.display = items.length || setup ? '' : 'none';
    return { setup, exe };
  }
  function showUpdates(items) {
    if (!items || !items.length) { $('updbar').style.display = 'none'; return; }
    $('updtext').textContent = `${T('Güncelleme var')}: ${items.join(', ')}`;
    $('updbar').style.display = '';
  }
  async function checkUpdates(force) {
    if (process.platform !== 'win32') return;
    const st = readJson(path.join(runtimeDir(), 'status.json'), {}); // Kur.bat hic calismamis olabilir
    let last = {};
    try { last = JSON.parse(localStorage.getItem(UPD_KEY) || '{}'); } catch (e) {}
    const stTime = Date.parse(st.date || '') || 0;
    if (!force && last.t && Math.abs(Date.now() - last.t) < UPD_EVERY && last.t > stTime) { showUpdates(last.items); showUpdStat(last); return last; }
    const { items, reached } = await findUpdates();
    last = { t: Date.now(), items, reached };
    try { localStorage.setItem(UPD_KEY, JSON.stringify(last)); } catch (e) {}
    showUpdates(items);
    showUpdStat(last);
    if (items.length) log(`${T('Güncelleme var')}: ${items.join(', ')} · ${T('Ayarlar > "Güncellemeleri denetle"')}`);
    return last;
  }
  // elle kontrol: ust kosedeki ⟳ ve Ayarlar > "Güncellemeleri denetle"
  let updChecking = false;
  async function manualUpdateCheck() {
    if (updChecking) return;
    if (process.platform !== 'win32') { setUpdStat("⚠ Otomatik güncelleme şimdilik sadece Windows'ta.", 'warn'); return; }
    updChecking = true;
    $('updcheck').classList.add('spin'); $('updcheck2').disabled = true;
    setUpdStat(T('Güncellemeler kontrol ediliyor...'));
    try {
      const r = await checkUpdates(true);
      const need = checkParts((r && r.items) || []);
      if (need.setup && !(r && r.items.length)) setUpdStat(T('Bazı parçalar eksik ya da eski. "Şimdi güncelle"ye bas.'), 'warn');
      else if (need.exe) setUpdStat(T('Yapay zekâ parçaları eksik. ColiezStudioKurulum.exe dosyasını çalıştır, yalnızca eksikler iner.'), 'warn');
      else if (r && !r.items.length) log(r.reached ? `✔ ${T('Her şey güncel')} (v${VERSION})` : `⚠ ${T('Güncelleme sunucusuna ulaşılamadı.')} ${T('İnternet bağlantını kontrol et.')}`);
    } catch (e) { setUpdStat('⚠ ' + e.message, 'warn'); }
    finally { updChecking = false; $('updcheck').classList.remove('spin'); $('updcheck2').disabled = false; }
  }
  $('updcheck').onclick = manualUpdateCheck;
  $('updcheck2').onclick = manualUpdateCheck;
  $('updnow').onclick = () => { $('updbar').style.display = 'none'; $('updateall').onclick(); };
  $('updlater').onclick = () => { $('updbar').style.display = 'none'; };
  setTimeout(() => { checkUpdates(false).catch(() => {}); }, 8000);
  // Panelden guncelleyen ya da Kur.bat ile kuran kisi: yapay zeka parcalarini yalnizca kurulum programi getirir
  setTimeout(() => {
    const missing = window.ACSTUDIO && window.ACPAINT && (!window.ACSTUDIO.hasModel() || !window.ACSTUDIO.P.ytdlp());
    if (missing) log(`ℹ ${T('Başlık, an seçimi ve kapak için gereken yapay zekâ parçaları eksik. ColiezStudioKurulum.exe dosyasını çalıştır, yalnızca eksikler iner:')} github.com/imcoliez/coliez-studio/releases/latest`);
  }, 3000);
  setInterval(() => { if (!busy) checkUpdates(false).catch(() => {}); }, 6 * 3600 * 1000);

  // Diskteki eklentinin surumu (manifest): calisan panelden farkliysa panel eski kodla acik demektir
  function diskVersion() {
    try {
      const m = fs.readFileSync(path.join(extDir(), 'CSXS', 'manifest.xml'), 'utf8').match(/ExtensionBundleVersion="([\d.]+)"/);
      return m ? m[1] : null;
    } catch (e) { return null; }
  }
  $('updateall').onclick = async () => {
    if (busy) return;
    if (process.platform !== 'win32') { log('⚠ Otomatik kurulum şimdilik sadece Windows\'ta.'); return; }
    busy = true; setButtons();
    try {
      log('Bileşenler en güncel sürüme getiriliyor (internet gerekir)...');
      // once eklentinin kendisi (yeni surum yeni kurulum betigini de getirebilir), sonra Python / ffmpeg
      const ext = await runPs('update-extension.ps1', []);
      const up = ext.text.match(/EXTUPDATED\s+(\S+)\s+(\S+)/);
      const ok = await runSetup('update');
      await detectEngine(true);
      log(ok ? '✔ Bileşenler güncel.' : '⚠ Bazı bileşenler güncellenemedi; çalışan sürümler korundu.');
      try { localStorage.removeItem(UPD_KEY); } catch (e) {}
      // dosyalar baska yoldan (Kur.bat, git, onceki guncelleme) yenilenmis ama panel eski kodla aciksa: yeniden ac
      const disk = diskVersion();
      if (!up && disk && disk !== VERSION) {
        log(`✔ Coliez Studio v${VERSION} → v${disk}. ${T('Panel yeni sürümle yeniden açılıyor...')}`);
        setTimeout(() => location.reload(), 2500);
        return;
      }
      if (up) {
        log(`✔ Coliez Studio v${up[1]} → v${up[2]}. ${T('Panel yeni sürümle yeniden açılıyor...')}`);
        setTimeout(() => location.reload(), 2500);
        return;
      }
      const last = await checkUpdates(true).catch(() => null);
      checkParts((last && last.items) || []);
    } catch (e) { log('⚠ ' + e.message); }
    finally { busy = false; setButtons(); }
  };

  $('subfolder').onclick = async () => {
    const d = whisperDir();
    try { fs.mkdirSync(d, { recursive: true }); } catch (e) {}
    const r = String(await evalJSX('openFolder(' + JSON.stringify(d) + ')'));
    if (r !== 'OK') log('ℹ Klasör açılamadı. Konum: ' + d);
  };

  // ---------- diger dugmeler ----------
  $('mark').onclick = async () => {
    if (busy || !state || !plan || !plan.allCuts.length) return;
    busy = true; busyTitle = T('Marker ekleniyor'); setButtons();
    try {
      // onizleme: tum adaylar (onay bekleyen dolgular dahil) isaretlenir
      const cuts = plan.allCuts.map(([a, b], i) => [a, b, plan.kinds[i]]);
      let ok = 0;
      for (let o = 0; o < cuts.length; o += 400) { // buyuk listelerde parca parca
        const r = String(await evalJSXTimeout('markSilences(' + JSON.stringify({ seqId: state.seqId, cuts: cuts.slice(o, o + 400) }) + ')', 300000));
        const parts = r.split('|');
        if (parts[0] !== 'OK') { log('⚠ ' + (parts[1] || r)); break; }
        ok += parseInt(parts[1], 10) || 0;
        $('info').textContent = `Marker ekleniyor ${Math.min(o + 400, cuts.length)}/${cuts.length}`;
        await tick();
      }
      log(`${ok} marker eklendi (kırmızı: sessizlik, turuncu: dolgu sesi). Silmek için Markers panelinde hepsini seçip sil.`);
    } catch (e) { log('⚠ ' + e.message); }
    finally { busy = false; updateInfo(); setButtons(); }
  };

  // "Hepsini yap" (js/allinone.js) kesimin sonucunu buradan okur
  let lastOutcome = null;
  async function runOneClick() {
    lastOutcome = null;
    await $('oneclick').onclick();
    return lastOutcome;
  }
  $('oneclick').onclick = async () => {
    if (busy || chain) return;
    chain = true;
    try { await oneClick(); } finally { chain = false; }
  };
  async function oneClick() {
    if (resume) {
      // yarim kalan kesim baska bir videonunsa ona dokunulmaz, acik olan video bastan analiz edilir
      let cur = '';
      try { cur = JSON.parse(String(await evalJSX('toolSeqInfo()'))).seqId || ''; } catch (e) { cur = ''; }
      if (!cur || cur === resume.seqId) { await $('apply').onclick(); return; }
      resume = null;
    }
    await $('analyze').onclick();
    if (state && plan && plan.cuts.length && !busy) await $('apply').onclick();
    else if (state && plan && !plan.cuts.length && !busy) {
      // sessizligi olmayan temiz video kesim hatasi degildir
      log('✔ ' + T('Kesilecek yer yok: videoda sessizlik bulunmadı.'));
      lastOutcome = { type: 'ok', none: true, msg: T('Kesilecek yer yok'), seqId: state.seqId };
    }
  }

  $('stop').onclick = () => {
    cancel = true;
    killAll();
    if (window.ACSTUDIO && window.ACSTUDIO.stop) window.ACSTUDIO.stop(); // yazi isi (python + llama-server)
  };

  // ---------- kesim listesi ----------
  let audioEl = null;
  function timelineToMedia(t) {
    for (const c of state.clips) if (t >= c.start - 1e-6 && t < c.end) return { c, m: c.inPoint + (t - c.start) };
    return null;
  }
  async function playCut(i) {
    if (!state) return;
    const [a, b] = plan.allCuts[i];
    const hit = timelineToMedia(a);
    if (!hit) return;
    const t0 = Math.max(0, hit.m - 0.7), dur = Math.min(6, (b - a) + 1.4);
    const file = path.join(os.tmpdir(), `coliez_onizleme_${process.pid}.wav`);
    const r = await runProc(ffmpegPath(), ['-y', '-v', 'error', ...D.audioArgs(hit.c.media, hit.c.stream, 22050, t0, dur), '-c:a', 'pcm_s16le', file]);
    if (r.code !== 0) { log('⚠ Ses çıkarılamadı: ' + r.text.slice(-120)); return; }
    try {
      if (audioEl) { audioEl.pause(); }
      audioEl = new Audio(fileUrlOf(file) + '?' + Date.now());
      await audioEl.play();
    } catch (e) { log('⚠ Ses çalınamadı: ' + e.message); }
  }

  async function playResult(i) {
    if (!state) return;
    const [a, b] = plan.allCuts[i];
    const ha = timelineToMedia(a - 0.002);
    if (!ha) return;
    const ma = ha.c.inPoint + (a - ha.c.start), mb = ha.c.inPoint + (b - ha.c.start);
    const CTX = 2.5, pre0 = Math.max(0, ma - CTX), post1 = Math.min(ha.c.outPoint, mb + CTX);
    const ai = '0:a:' + (ha.c.stream - 1);
    const fc = `[${ai}]asplit=2[s1][s2];[s1]atrim=start=${pre0.toFixed(3)}:end=${ma.toFixed(3)},asetpts=PTS-STARTPTS[x];` +
      `[s2]atrim=start=${mb.toFixed(3)}:end=${post1.toFixed(3)},asetpts=PTS-STARTPTS[y];[x][y]concat=n=2:v=0:a=1[o]`;
    const file = path.join(os.tmpdir(), `coliez_sonuc_${process.pid}.wav`);
    const r = await runProc(ffmpegPath(), ['-y', '-v', 'error', '-i', ha.c.media, '-filter_complex', fc, '-map', '[o]', '-ac', '1', '-ar', '22050', '-c:a', 'pcm_s16le', file]);
    if (r.code !== 0) { log('⚠ Önizleme üretilemedi: ' + r.text.slice(-150)); return; }
    try {
      if (audioEl) audioEl.pause();
      audioEl = new Audio(fileUrlOf(file) + '?' + Date.now());
      await audioEl.play();
    } catch (e) { log('⚠ Ses çalınamadı: ' + e.message); }
  }

  $('cutlist').addEventListener('change', (e) => {
    const t = e.target;
    if (!plan || resume || !t || !t.dataset || t.dataset.i === undefined) return;
    const i = parseInt(t.dataset.i, 10);
    const cut = plan.allCuts[i];
    if (!cut) return;
    const k = cut[0].toFixed(3);
    if (plan.kinds[i] === 2 || (plan.kinds[i] === 1 && $('fillreview').checked)) decided.set(k, t.checked);
    else if (t.checked) excluded.delete(k); else excluded.add(k);
    applyExclusions();
    updateInfo();
    drawPreview(plan);
    setButtons();
    if (t.parentNode && t.parentNode.classList) t.parentNode.classList.toggle('off', !t.checked);
  });
  $('cutlist').addEventListener('click', async (e) => {
    const t = e.target;
    if (!state || !plan || !t || !t.dataset) return;
    if (t.dataset.play !== undefined) { await playCut(parseInt(t.dataset.play, 10)); return; }
    if (t.dataset.res !== undefined) { await playResult(parseInt(t.dataset.res, 10)); return; }
    if (t.dataset.t !== undefined) {
      const tt = parseFloat(t.dataset.t);
      viewRange = [tt - 30, tt + 30]; drawPreview(plan); // grafik bu kesime yakinlasir
    }
    if (t.dataset.t !== undefined) await evalJSX('goTo(' + JSON.stringify({ seqId: state.seqId, t: parseFloat(t.dataset.t) }) + ')');
  });
  $('cutdet').addEventListener('toggle', renderCutList);
  function setAllFillers(on) {
    if (!plan) return;
    plan.allCuts.forEach((c, i) => { if (plan.kinds[i] === 1) decided.set(c[0].toFixed(3), on); });
    applyExclusions(); updateInfo(); renderCutList(); drawPreview(plan); setButtons();
  }
  $('breathall').onclick = () => {
    if (!plan) return;
    plan.allCuts.forEach((c, i) => { if (plan.kinds[i] === 2) decided.set(c[0].toFixed(3), true); });
    applyExclusions(); updateInfo(); renderCutList(); drawPreview(plan); setButtons();
  };
  $('learnreset').onclick = () => { saveLearn([]); updateUi(); log('Öğrenme sıfırlandı.'); if (state && !busy && !resume) scheduleRefresh(0); };
  $('viewall').onclick = () => { viewRange = null; if (state && plan) drawPreview(plan); };
  $('fillall').onclick = () => setAllFillers(true);
  $('fillnone').onclick = () => setAllFillers(false);

  $('openout').onclick = async () => {
    const r = String(await evalJSX('openFolder(' + JSON.stringify(outDir()) + ')'));
    if (r !== 'OK') log('ℹ Klasör açılamadı. Konum: ' + outDir());
  };
  $('clearcache').onclick = () => {
    try {
      const dir = cacheDir(); let n = 0, mb = 0;
      for (const f of fs.readdirSync(dir)) { try { mb += fs.statSync(path.join(dir, f)).size / 1048576; fs.unlinkSync(path.join(dir, f)); n++; } catch (e) {} }
      log(`Önbellek temizlendi (${n} dosya, ${mb.toFixed(0)} MB).`);
    } catch (e) { log('⚠ ' + e.message); }
  };

  // ---------- sistem testi / log ----------
  $('selftest').onclick = async () => {
    log(`— Sistem testi (Coliez Studio v${VERSION}) —`);
    log('Eklenti klasörü: ' + extDir());
    const ff = ffmpegPath();
    log('ffmpeg yolu: ' + ff + (ff === 'ffmpeg' ? ' (bin klasöründe yok, PATH aranacak)' : ''));
    try { log('ffmpeg: ' + (await ffmpegVersion())); }
    catch (e) { log('⚠ ffmpeg çalıştırılamadı: ' + e.message); }
    try {
      const st = JSON.parse(fs.readFileSync(path.join(runtimeDir(), 'status.json'), 'utf8').replace(/^﻿/, ''));
      const miss = (st.problems || []).filter((p) => p !== 'models');
      log(`${T('Kurulum (Kur.bat)')}: ${String(st.date || '').replace('T', ' ')} | faster-whisper ${st.faster_whisper || '-'}` +
        (miss.length ? ` | ⚠ ${T('eksik')}: ${miss.join(', ')}` : ' ✔'));
    } catch (e) { log('Kurulum (Kur.bat): hiç çalıştırılmamış, bileşenler bilgisayarda aranıyor.'); }
    log('Bellek: ' + Math.round(os.freemem() / 1048576) + ' MB boş / ' + Math.round(os.totalmem() / 1048576) + ' MB | analiz önbelleği: ' + cacheSizeMB().toFixed(0) + ' MB');
    log('Çıktı klasörü: ' + outDir() + (LOGFILE ? ' (log.txt burada)' : ''));
    const eng = await detectEngine(true);
    log('Konuşma tanıma: ' + (eng ? $('enginestat').textContent : 'motor yok') + ' | model: ' + $('submodel').value);
    log(String(await evalJSX('selfTest()')));
    log('— test bitti —');
  };
  // Arayuz dili: secim kaydedilir, panel yeniden yuklenir
  if ($('uilang')) {
    $('uilang').value = (window.ACI18N && window.ACI18N.pref()) || 'auto';
    $('uilang').onchange = () => { if (window.ACI18N) window.ACI18N.setPref($('uilang').value); setTimeout(() => location.reload(), 50); };
  }
  $('copylog').onclick = () => {
    const t = document.createElement('textarea');
    t.value = $('log').textContent;
    document.body.appendChild(t);
    t.select();
    try { document.execCommand('copy'); log('Log panoya kopyalandı.'); }
    catch (e) { log('⚠ Kopyalanamadı.'); }
    document.body.removeChild(t);
  };

  // ---------- arayuz ----------
  function updateUi() {
    $('dbval').textContent = $('db').value + ' dB' + ($('auto').checked ? ' (otomatik)' : '');
    $('donevolv').textContent = $('donevol').value;
    $('fillopts').classList.toggle('dim', !$('fill').checked);
    $('subopts').classList.toggle('dim', !$('subs').checked);
    $('fadeopts').classList.toggle('dim', !$('fade').checked);
    $('learnstat').textContent = $('fillmode').value === 'learn' ? learnStatus() : '';
    $('padhint').textContent = `kesimden sonra ≈ ${(2 * num('pad', 0.1, 0)).toFixed(2)} sn boşluk kalır`;
    document.querySelectorAll('.pre').forEach((b) => {
      const p = PRESETS[b.dataset.p];
      const same = Math.abs(parseFloat($('mind').value) - p.mind) < 1e-9 &&
                   Math.abs(parseFloat($('pad').value) - p.pad) < 1e-9 &&
                   Math.abs(parseFloat($('minsp').value) - p.minsp) < 1e-9;
      b.classList.toggle('on', same);
    });
  }

  document.querySelectorAll('.pre').forEach((b) => b.addEventListener('click', () => {
    const p = PRESETS[b.dataset.p];
    $('mind').value = p.mind; $('pad').value = p.pad; $('minsp').value = p.minsp;
    saveSettings(); updateUi();
    scheduleRefresh(0);
  }));

  $('savepre').onclick = () => {
    PRESETS.ozel = { mind: num('mind', 0.5, 0.05), pad: num('pad', 0.1, 0), minsp: num('minsp', 0.1, 0) };
    try { localStorage.setItem('coliezautocut_custom', JSON.stringify(PRESETS.ozel)); } catch (e) {}
    updateUi();
    log('Mevcut ayar "Özel" olarak kaydedildi.');
  };

  FIELDS.forEach((id) => $(id).addEventListener('input', async () => {
    if (id === 'db') $('auto').checked = false; // kaydirinca manuel moda gec
    saveSettings(); updateUi();
    if ((id === 'fill' || id === 'breath') && $(id).checked && state && !busy && !resume) {
      busy = true; cancel = false; setButtons(); $('stop').style.display = 'block';
      try {
        for (const k of new Set(state.clips.map((c) => c.key))) {
          const mo = mediaOf.get(k);
          if (mo) await analyzeMedia(mo.file, mo.stream, k, true, 'Dolgu sesleri taranıyor');
        }
      } catch (e) { log('⚠ ' + e.message); }
      finally { busy = false; $('stop').style.display = 'none'; }
      refresh();
      return;
    }
    scheduleRefresh(150);
  }));

  try {
    const lf = path.join(outDir(), 'log.txt');
    try { if (fs.statSync(lf).size > 2 * 1048576) fs.renameSync(lf, path.join(outDir(), 'log_eski.txt')); } catch (e) {}
    LOGFILE = lf;
  } catch (e) {}
  // ---------- sekmeler / tema / rozet ----------
  const TAB_MOVED = { cens: 'subs', log: 'set' }; // 1.17'de birlestirilen sekmeler
  function showTab(name) {
    name = TAB_MOVED[name] || name;
    if (!document.querySelector(`.tabpane[data-pane="${name}"]`)) name = 'home'; // eski surumden kalan (Dolgu) sekme
    document.body.dataset.tab = name;
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
    document.querySelectorAll('.tabpane').forEach((q) => q.classList.toggle('on', q.dataset.pane === name));
    try { localStorage.setItem('coliezautocut_tab', name); } catch (e) {}
  }
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
  $('toast').onclick = () => { showTab('set'); $('logpane').scrollIntoView(); };
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.go)));
  // Shorts sekmesi: Shorts / Kapak secici (tek seferde biri gorunur)
  function showSub(id) {
    document.querySelectorAll('#sh_seg button').forEach((b) => {
      const on = b.dataset.sub === id;
      b.classList.toggle('on', on);
      $(b.dataset.sub).classList.toggle('off', !on);
      if (on) $(b.dataset.sub).open = true;
    });
    try { localStorage.setItem('coliezautocut_shsub', id); } catch (e) {}
  }
  document.querySelectorAll('#sh_seg button').forEach((b) => b.addEventListener('click', () => showSub(b.dataset.sub)));
  showSub(localStorage.getItem('coliezautocut_shsub') === 'tl_th' ? 'tl_th' : 'tl_vir');
  $('testsound').onclick = () => playDone(true, true);

  // Renkler index.html'deki koyu mavi temadan gelir (marka rengi); Premiere'nin panel rengi kullanilmaz.
  (async () => {
    try {
      let v;
      try { v = await ffmpegVersion(); if (!/ffmpeg version/i.test(v)) throw new Error(v); }
      catch (e) {
        // guncel ffmpeg calismadiysa onceki surum calisiyor mu? calisiyorsa kalici olarak ona don
        const prev = runtimePtr('ffmpeg.prev.txt');
        if (!prev) throw e;
        const r = await runProc(prev, ['-version']);
        if (!/ffmpeg version/i.test(r.text) || !commitRollback('ffmpeg')) throw e;
        v = await ffmpegVersion();
      }
      $('badge_ff').textContent = 'ffmpeg ✓'; $('badge_ff').className = 'badge ok'; $('badge_ff').title = v;
    } catch (e) {
      $('badge_ff').textContent = 'ffmpeg yok'; $('badge_ff').className = 'badge bad'; $('badge_ff').title = 'Kur.bat dosyasını çalıştır';
    }
  })();

  // host.jsx her panel acilisinda diskten yeniden yuklenir: guncellemeden sonra Premiere'i kapatip acmak gerekmez
  evalJSX('$.evalFile(' + JSON.stringify(path.join(extDir(), 'jsx', 'host.jsx').replace(/\\/g, '/')) + ')');
  evalJSX('$.evalFile(' + JSON.stringify(path.join(extDir(), 'jsx', 'tools.jsx').replace(/\\/g, '/')) + ')');

  // Araclar sekmesi (js/tools.js) bu yardimcilari kullanir
  window.ACF = {
    $, T, log, fmt, ytTime, copyText, exportDir, outDir, stamp, num, tick, fileUrlOf, ffmpegPath, runProc, probeMedia,
    evalJSX, evalJSXTimeout, fetchClips, timelineWords, trustedWords, sourceJob, analyzeMedia, playMedia, curseRules, mediaGroups, setProgress,
    ensureSeq, holdSeq, checkCutLength, generateSubtitles, styledSubtitles, relisten, scoreTexts, transcriptModel, detectedLang, D, S, WIN,
    VERSION, detectEngine, extDir, runOneClick, playDone, desktopDir, videoDir, videoFound, rootDir, runPs, closeModal: () => $('mclose').onclick(),
    stopAudio: () => { if (audioEl) audioEl.pause(); }, clearWordCache: () => protCache.clear(),
    aiSoon: (on) => { aiAhead = !!on; if (window.ACSTUDIO && window.ACSTUDIO.hold) window.ACSTUDIO.hold(aiAhead); }, isBusy: () => busy, isCancelled: () => cancel, resetCancel: () => { cancel = false; }, baseVideoName, preflight, setAutoStreams, backupOnce, procs, killAll
  };

  loadSettings();
  updateUi();
  setButtons();
  // v1.5: yeni ana sayfa bir kere one cikar
  try {
    if (!localStorage.getItem('coliezautocut_ui2')) { localStorage.setItem('coliezautocut_ui2', '1'); showTab('home'); }
    else showTab(localStorage.getItem('coliezautocut_tab') || 'home');
  } catch (e) {}
  log(`Coliez Studio v${VERSION} hazır.`);
  // acilis basarili: boot.js'in "acilamadi" sayacini sifirla
  try {
    localStorage.removeItem('coliezautocut_boot');
    const rb = localStorage.getItem('coliezautocut_rolledback');
    if (rb) {
      localStorage.removeItem('coliezautocut_rolledback');
      log(`⚠ ${T('Son güncelleme açılmadı; otomatik olarak önceki sürüme dönüldü')} (v${rb}). ${T('O sürüm bir daha kurulmayacak.')}`);
    }
  } catch (e) {}
  showExtRollback();
  // Belgeler\ColiezAutoCut'ta biriken eski gecici altyazi dosyalari (7 gunden eski .ass / .srt) silinir.
  // .mov katmanlari silinmez: acik olmayan baska projeler onlari kullaniyor olabilir (cevrimdisi medya olmasin).
  const TEMP_MAX_AGE = 7 * 24 * 3600 * 1000;
  setTimeout(() => {
    try {
      const dir = outDir(), now = Date.now();
      let n = 0;
      for (const name of fs.readdirSync(dir)) {
        if (!/^altyazi_.*\.ass$/i.test(name)) continue; // .srt projede kullanilan dosya olabilir: silinmez
        const fp = path.join(dir, name);
        try { if (now - fs.statSync(fp).mtimeMs > TEMP_MAX_AGE) { fs.unlinkSync(fp); n++; } } catch (e) { /* kullanimdaysa kalir */ }
      }
      if (n) log(`ℹ ${n} ${T('eski geçici altyazı dosyası silindi.')}`);
    } catch (e) { /* klasor yoksa yapacak bir sey yok */ }
  }, 20000);
  if (window.__ACF_DEBUG) window.__acf = { M, renderModal, modalOpen, modalFinish, mStepTo, setStage, fmt }; // yalnizca gorsel testler icin
})();
