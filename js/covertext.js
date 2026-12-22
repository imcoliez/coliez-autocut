// Kapak yazisi (normal kapak + Shorts kapagi): her anin konusmasindan yerel modelle (scripts/cover_text.py)
// kisa, vurucu, olaya dayali yazi secenekleri. Model kurulu degilse ya da hata verirse null doner:
// cagiran eski yonteme (anin cumlesi) duser, kapak yine cikar.
(function () {
  'use strict';
  const A = window.ACF;
  if (!A) return;
  const fs = require('fs'), path = require('path');
  const T = (x) => (window.ACI18N && window.ACI18N.t ? window.ACI18N.t(x) : x);
  const CTX_PAD = 2;          // anin biraz oncesi/sonrasi da modele verilir (olay neden oldu)

  // vr: {words, flags:Set}; s,e: anin sinirlari (sn) -> o aralikta konusulanlar (kufurler cikarilmis)
  function momentText(vr, s, e) {
    return vr.words.filter((w) => w.e > s - CTX_PAD && w.s < e + CTX_PAD && !(vr.flags && vr.flags.has(w))).map((w) => w.text).join(' ');
  }
  function badWords(vr) {
    const out = new Set();
    if (vr.flags) for (const w of vr.flags) out.add(String(w.text || '').toLocaleLowerCase('tr').replace(/[^a-zçğıöşü]/g, ''));
    return [...out].filter((x) => x.length >= 3);
  }

  // moments: [{id, s, e, it}] -> Map(id -> [[l1, l2], ...]) | null. it: anin kendisi (olay, hazir yazilar)
  async function write(vr, moments, game) {
    const ready = new Map(moments.filter((m) => m.it && m.it.yazi && m.it.yazi.length).map((m) => [String(m.id), m.it.yazi]));
    // an seciminde yazisi denenmis ama begenilmemis olanlar (bos liste) ayni modele bir daha sorulmaz
    const rest = moments.filter((m) => !ready.has(String(m.id)) && !(ready.size && m.it && Array.isArray(m.it.yazi)));
    if (!rest.length) return ready.size ? ready : null;
    const made = await ask(vr, rest, game);
    for (const [k, v] of made || []) ready.set(k, v);
    return ready.size ? ready : null;
  }
  async function ask(vr, moments, game) {
    const st = window.ACSTUDIO;
    if (!st || !moments.length) return null;
    const llama = st.P.llama(), model = st.P.llm(), py = st.P.mainPy();
    if (!llama || !model || !py) return null;
    const dir = path.join(A.outDir(), 'kapak_yazi');
    fs.mkdirSync(dir, { recursive: true });
    const inp = path.join(dir, 'istek.json'), out = path.join(dir, 'yazi.json');
    try { fs.unlinkSync(out); } catch (e) { /* yok */ }
    fs.writeFileSync(inp, JSON.stringify({
      game: game || '', bad: badWords(vr),
      items: moments.map((m) => ({ id: String(m.id), text: momentText(vr, m.s, m.e), olay: (m.it && m.it.event) || '' }))
    }), 'utf8');
    try {
      $info(T('Kapak yazıları yazılıyor (yerel model)'));
      await st.run(py, [st.P.script('cover_text.py'), '--input', inp, '--out', out, '--llama', llama, '--model', model], null, null);
      const res = JSON.parse(fs.readFileSync(out, 'utf8'));
      const map = new Map();
      for (const it of res.items || []) if (it.options && it.options.length) map.set(String(it.id), it.options);
      return map.size ? map : null;
    } catch (e) {
      A.log('⚠ ' + T('Kapak yazısı modeli çalışmadı, anın cümlesi kullanılıyor: ') + e.message);
      return null;
    }
  }
  function $info(t) { const e = document.getElementById('info'); if (e) e.textContent = t; }

  window.ACCOVERTEXT = { write, momentText, badWords };
})();
