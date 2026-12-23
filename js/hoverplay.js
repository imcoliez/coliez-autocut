// Shorts anlarinin onizlemesi: satirdaki kucuk dikey resmin ustune fare gelince an sessizce oynar (YouTube ana sayfasi gibi),
// tiklaninca buyuk oynaticida sesli acilir. Kaynak dosya her bicimde olabilir (mkv, hevc): panelin oynatabilecegi kucuk bir kopya hazirlanir.
(function () {
  'use strict';
  const A = window.ACF;
  if (!A) return;
  const fs = require('fs'), path = require('path'), crypto = require('crypto'), { T } = A;
  const W = 270, H = 480, FPS = 24, MAX_SEC = 60, MAX_PIECES = 40, HOVER_MS = 180, KEEP = 40;
  const jobs = new Map();   // anahtar -> Promise(dosya)
  let chain = Promise.resolve();

  const dirOf = () => { const d = path.join(A.outDir(), 'onizleme'); fs.mkdirSync(d, { recursive: true }); return d; };
  // En eski kopyalar silinir: klasor buyumez
  function prune(dir) {
    try {
      const all = fs.readdirSync(dir).filter((f) => /\.mp4$/.test(f)).map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t);
      for (const x of all.slice(KEEP)) fs.unlinkSync(path.join(dir, x.f));
    } catch (e) { /* kullanimda: sonra silinir */ }
  }
  function trim(pieces) {
    const out = [];
    let left = MAX_SEC;
    for (const p of pieces.slice(0, MAX_PIECES)) { if (left <= 0.1) break; const d = Math.min(p.d, left); out.push(Object.assign({}, p, { d })); left -= d; }
    return out;
  }
  // o: {video: parcalar, audio: parcalar, focus: 0..1} -> kucuk mp4
  async function build(o, file) {
    const v = trim(o.video), a = trim(o.audio), args = [], fc = [];
    if (!v.length) throw new Error(T('Bu aralıkta klip yok.'));
    v.concat(a).forEach((p) => args.push('-ss', p.m0.toFixed(3), '-t', p.d.toFixed(3), '-i', p.media));
    v.forEach((p, i) => fc.push(`[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}:(iw-ow)*${(+o.focus || 0).toFixed(3)}:(ih-oh)/2,setsar=1,fps=${FPS},format=yuv420p,setpts=PTS-STARTPTS[v${i}]`));
    fc.push(v.map((p, i) => `[v${i}]`).join('') + `concat=n=${v.length}:v=1:a=0[v]`);
    a.forEach((p, i) => fc.push(`[${v.length + i}:${p.stream > 1 ? `a:${p.stream - 1}` : 'a:0'}]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=PTS-STARTPTS[a${i}]`));
    if (a.length) fc.push(a.map((p, i) => `[a${i}]`).join('') + `concat=n=${a.length}:v=0:a=1[a]`);
    const tmp = file.replace(/\.mp4$/, '.tmp');
    const r = await A.runProc(A.ffmpegPath(), ['-y', '-v', 'error', ...args, '-filter_complex', fc.join(';'), '-map', '[v]', ...(a.length ? ['-map', '[a]', '-c:a', 'aac', '-b:a', '96k'] : []),
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28', '-g', '24', '-movflags', '+faststart', '-f', 'mp4', tmp]);
    if (r.code !== 0 || !fs.existsSync(tmp)) { try { fs.unlinkSync(tmp); } catch (e) { /* yok */ } throw new Error(String(r.text).slice(-200)); }
    fs.renameSync(tmp, file);
    return file;
  }
  // Ayni an bir kez hazirlanir; hazirlama isleri sirayla yurur (bilgisayar bogulmaz)
  function fileOf(o) {
    const key = crypto.createHash('md5').update(JSON.stringify([o.video, o.audio, o.focus])).digest('hex').slice(0, 20), file = path.join(dirOf(), key + '.mp4');
    if (jobs.has(key)) return jobs.get(key);
    const p = fs.existsSync(file) ? Promise.resolve(file) : chain.then(() => build(o, file));
    chain = p.catch(() => { /* siradaki is beklemesin */ });
    jobs.set(key, p);
    p.then(() => prune(dirOf()), () => jobs.delete(key));
    return p;
  }

  // it icin onizleme kutusu. src() -> {file} (cikmis Shorts) | {video, audio, focus}; onOpen(dosya): buyuk oynatici
  function box(src, onOpen) {
    const b = document.createElement('div'), v = document.createElement('video'), s = document.createElement('span');
    b.className = 'hov'; b.title = T('Fareyi üstünde tut: önizle · Tıkla: büyük ve sesli aç');
    v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'metadata';
    s.textContent = '▶';
    b.append(v, s);
    let over = false, timer = null, ready = null;
    const get = () => {
      if (ready) return ready;
      const o = src();
      b.classList.add('wait');
      ready = (o.file ? Promise.resolve(o.file) : fileOf(o)).then((f) => { if (!v.src) v.src = A.fileUrlOf(f) + '#t=0.1'; return f; });
      ready.then(() => b.classList.remove('wait'), (e) => { ready = null; b.classList.remove('wait'); b.classList.add('bad'); b.title = T('Önizleme hazırlanamadı') + ': ' + e.message; });
      return ready;
    };
    b.onmouseenter = () => { over = true; timer = setTimeout(() => get().then(() => { if (over) { v.currentTime = 0; v.play().catch(() => { /* gorunmuyor */ }); b.classList.add('play'); } }, () => { /* baslikta yazar */ }), HOVER_MS); };
    b.onmouseleave = () => { over = false; clearTimeout(timer); v.pause(); b.classList.remove('play'); };
    b.onclick = () => get().then(onOpen, () => { /* baslikta yazar */ });
    b.load = () => get().catch(() => { /* baslikta yazar */ });
    return b;
  }
  window.ACHOVER = { box };
})();
