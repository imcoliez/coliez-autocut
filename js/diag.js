// Coliez AutoCut - Hata kaydi: tek tikla masaustune rapor dosyasi (surum, sistem, motor, ayarlar, log, son hatalar).
// Kisisel bilgi yazilmaz: e-posta adresleri maskelenir, uzun metin ayarlari (sablon, sozluk, listeler) sadece uzunluk olarak gecer.
(function () {
  'use strict';
  const A = window.ACF;
  if (!A) return;
  const { $, T, log } = A;
  const fs = require('fs');
  const path = require('path');
  const os = require('os');

  const MAX_ERRORS = 60;
  const errors = window.__acErrors || [];
  const keep = (kind, msg) => {
    errors.push(`${new Date().toISOString()} [${kind}] ${String(msg).slice(0, 800)}`);
    if (errors.length > MAX_ERRORS) errors.shift();
  };
  if (!window.__acErrors) window.addEventListener('error', (e) => keep('error', `${e.message} @ ${e.filename || ''}:${e.lineno || ''}`));
  window.addEventListener('unhandledrejection', (e) => keep('promise', e.reason && (e.reason.stack || e.reason.message) || e.reason));
  const origErr = console.error.bind(console);
  console.error = (...a) => { keep('console', a.map(String).join(' ')); origErr(...a); };

  const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
  const LONG_KEYS = /dict|curses|insults|learn|history|logocands|cands|channel|coliez_sub|_tpl|coliez_bot/i;   // kanal ve sablon: kisiyi tanitir
  const WAIT_MS = 15000, PROC_MS = 20000;   // Premiere ya da bir arac takiliyken de rapor cikar
  const within = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('cevap vermedi')), WAIT_MS))]);
  function settingsDump() {
    const out = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      let v = localStorage.getItem(k) || '';
      if (LONG_KEYS.test(k)) v = `(${v.length} karakter)`;
      else {
        try {
          const o = JSON.parse(v);
          if (o && typeof o === 'object') for (const [kk, vv] of Object.entries(o)) if (typeof vv === 'string' && (vv.length > 120 || LONG_KEYS.test(kk))) o[kk] = `(${vv.length} karakter)`;
          v = JSON.stringify(o);
        } catch (e) { /* duz metin */ }
      }
      out.push(`${k} = ${String(v).replace(EMAIL, '<e-posta>').slice(0, 600)}`);
    }
    return out.sort().join('\n');
  }
  async function cmdLine(exe, args) {
    try { const r = await A.runProc(exe, args, { timeout: PROC_MS }); return String(r.text || '').split(/\r?\n/).filter(Boolean).slice(0, 3).join(' | '); } catch (e) { return 'çalışmadı: ' + e.message; }
  }
  // Windows kullanici adi hicbir yazimda kalmaz: C:\\Users\\Ad, C:/Users/Ad, ayarlardaki cift ters bolu, file:/// adresi, kisa ad (ELIFYI~1)
  const USER_DIR = /([a-z]:[\\/]+(?:Users|Kullan[ıi]c[ıi]lar)[\\/]+)[^\\/"'<>|:*?\r\n]+/gi;
  const maskHome = (s) => s.replace(new RegExp(os.homedir().split(/[\\/]+/).map((x) => x.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')).join('[\\\\/]+'), 'gi'), '%USERPROFILE%').replace(USER_DIR, '$1<kullanici>');
  async function build() {
    const rt = path.join(process.env.LOCALAPPDATA || os.homedir(), 'ColiezAutoCut', 'runtime');
    const read = (f) => { try { return fs.readFileSync(path.join(rt, f), 'utf8').trim(); } catch (e) { return '(yok)'; } };
    let pr = '?';
    try { pr = String(await within(A.evalJSX('app.version + " (" + app.build + ")"'))); } catch (e) { /* yok */ }
    let eng = null;
    try { eng = await within(A.detectEngine()); } catch (e) { /* yok */ }
    const py = eng && eng.py;
    const parts = [
      '# Coliez Studio hata kaydı',
      `Tarih: ${new Date().toString()}`,
      `Eklenti: v${A.VERSION || (document.querySelector('h1 small') || {}).textContent || '?'}`,
      `Premiere: ${pr}`,
      `Windows: ${os.release()} · ${os.arch()} · CPU: ${(os.cpus()[0] || {}).model || '?'} x${os.cpus().length} · RAM: ${Math.round(os.totalmem() / 1073741824)} GB (boş ${Math.round(os.freemem() / 1073741824)} GB)`,
      `Node: ${process.version}`,
      '',
      '## Konuşma motoru',
      `Motor: ${eng ? eng.kind : 'bulunamadı'} ${py || ''}`,
      py ? `faster-whisper: ${await cmdLine(py, ['-I', '-c', 'import faster_whisper,ctranslate2,onnxruntime;print(faster_whisper.__version__,ctranslate2.__version__,onnxruntime.__version__)'])}` : '',
      `ffmpeg: ${await cmdLine(A.ffmpegPath(), ['-hide_banner', '-version'])}`,
      `python.txt: ${read('python.txt')}`, `ffmpeg.txt: ${read('ffmpeg.txt')}`, `status.json: ${read('status.json')}`, `bad.json: ${read('bad.json')}`,
      '',
      '## Son hatalar', errors.length ? errors.join('\n') : '(yok)',
      '',
      '## Ayarlar', settingsDump(),
      '',
      '## Kayıt (log)', ($('log').textContent || '').slice(-60000)
    ];
    return maskHome(parts.join('\n').replace(EMAIL, '<e-posta>'));
  }
  async function save() {
    try {
      const text = await build();
      const d = new Date(), p2 = (n) => String(n).padStart(2, '0');
      const file = path.join(A.rootDir('Hata kayıtları'), `ColiezAutoCut hata kaydi ${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}-${p2(d.getMinutes())}.txt`);
      fs.writeFileSync(file, '﻿' + text.replace(/\r?\n/g, '\r\n'), 'utf8');
      log('✔ ' + T('Hata kaydı kaydedildi') + ': ' + file);
      A.evalJSX('openFolder(' + JSON.stringify(path.dirname(file)) + ')');
      return file;
    } catch (e) { log('⚠ ' + e.message); return null; }
  }
  for (const id of ['diagsave', 'diagsave2']) if ($(id)) $(id).onclick = save;
  window.ACDIAG = { build, save, errors };
})();
