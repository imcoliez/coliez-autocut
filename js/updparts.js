// Coliez Studio - "Güncellemeleri denetle": kurulu parcalarin sabit surumlerle karsilastirilmasi (internet gerekmez).
// Yayincilarin yeni surumlerine bilerek bakilmaz: denenmis ve SHA256'li surumler core.json'dadir, eklentiyle birlikte guncellenir.
(function () {
  'use strict';
  // o: { fs, path, rt (runtime klasoru), core (core.json), status (status.json), ai: { chat, paint, people, ytdlp, tts } }
  // Donus: [{ ad, surum, ok, exe }]; exe: true ise panel degil kurulum programi tamamlar
  function check(o) {
    const { fs, path, rt } = o, core = o.core || {}, st = o.status || {};
    const text = (f) => { try { return fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '').trim(); } catch (e) { return ''; } };
    const exe = (name) => { const p = text(path.join(rt, name)), full = p && (path.isAbsolute(p) ? p : path.join(rt, p)); return full && fs.existsSync(full) ? full : ''; };
    const py = exe('python.txt'), env = py && path.dirname(path.dirname(py));
    const pyVer = env ? (text(path.join(env, 'pyvenv.cfg')).match(/^version(?:_info)?\s*=\s*([\d.]+)/m) || [])[1] || '' : '';
    const fwPin = (core.faster_whisper || {}).version || '', fw = py ? text(path.join(env, 'fw_version.txt')) || st.faster_whisper || '' : '';
    const ff = exe('ffmpeg.txt'), ffPin = (core.ffmpeg || {}).version || '', ffVer = ((ff || '').match(/ffmpeg-(\d[\d.]*)[\\/]/) || [])[1] || '';
    return [
      { ad: 'Python', surum: pyVer, ok: !!py },
      { ad: 'Konuşma tanıma (faster-whisper)', surum: fw, ok: !!py && (!fwPin || fw === fwPin) },
      { ad: 'ffmpeg', surum: ffVer, ok: !!ff && (!ffPin || !ffVer || ffVer === ffPin) },
      { ad: 'Konuşma modelleri', surum: '', ok: st.models === true },
      { ad: 'Yazı yapay zekâsı (sohbet, başlık, anlar)', surum: '', ok: !!o.ai.chat, exe: true },
      { ad: 'Kapak çizen yapay zekâ', surum: '', ok: !!o.ai.paint, exe: true, istege: true },
    ].concat(o.ai.paint ? [{ ad: 'Kapakta insan tanıma', surum: '', ok: !!o.ai.people, exe: true }] : [], [   // eski kurulumda yok: onsuz kapaktaki karakter taninmaz
      { ad: 'Metni sese çevirme', surum: '', ok: !!o.ai.tts, exe: true, istege: true },
      { ad: 'Kanal aracı (yt-dlp)', surum: '', ok: !!o.ai.ytdlp, exe: true },
    ]);
  }
  // Panelin kendisinin tamamlayabilecegi eksik var mi
  const needsSetup = (parts) => parts.some((p) => !p.ok && !p.exe);
  const needsExe = (parts) => parts.some((p) => !p.ok && p.exe && !p.istege);

  const api = { check, needsSetup, needsExe };
  if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') module.exports = api;
  else window.ACUPD = api;
})();
