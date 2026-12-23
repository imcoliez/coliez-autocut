// "Hangi oyunu oynadin?": oyun kesin bulunamadiginda uzun is baslamadan BIR KEZ sorar. Cevap gelmezse ad yazilmadan devam edilir.
(function () {
  'use strict';
  const A = window.ACF, TH = window.ACTHUMB;
  if (!A || !TH || !document.getElementById('gamebox')) return;
  const { $, T, log } = A, WAIT_SEC = 60;
  let timer = null, finish = null;

  function open(tip) {
    if (finish) finish(null);   // eski soru acik kaldiysa cevapsiz kapanir, onu bekleyen is asili kalmaz
    return new Promise((res) => {
      let left = WAIT_SEC;
      const go = $('ga_ok'), skip = $('ga_skip'), box = $('ga_name'), label = () => { skip.textContent = `${T('Adsız devam et')}${timer ? ` (${left})` : ''}`; };
      const hold = () => { clearInterval(timer); timer = null; label(); };   // yazmaya basladi: sure durur
      finish = (v) => { clearInterval(timer); timer = null; finish = null; $('gamebox').classList.remove('show'); res(v); };
      box.value = tip || '';
      timer = setInterval(() => { left--; if (left <= 0) finish(null); else label(); }, 1000);
      label();
      box.oninput = hold;
      box.onkeydown = (e) => { if (e.key === 'Enter') go.onclick(); };
      go.onclick = () => finish && finish(box.value.trim());
      skip.onclick = () => finish && finish('');
      $('gamebox').classList.add('show');
      box.focus(); box.select();
    });
  }
  // Donus: bu videonun oyunu ya da ''. Cevapsiz kalan soru kaydedilmez, sonraki calismada yine sorulur
  async function need(media, name) {
    const game = TH.gameOf(media, name);
    if (game || TH.askedGame(media, name)) return game;
    const got = await open(TH.hintGame(media, name));
    if (got !== null) TH.setGame(media, name, got);
    $('all_game').value = got || '';
    if (!got) log('ℹ ' + T('Oyunun adı bilinmiyor: başlık, etiket ve kapağa oyun adı yazılmayacak. İstersen Kapak sekmesindeki Oyun kutusuna yaz.'));
    return got || '';
  }
  // Ana sekmedeki "Oyun" kutusu: acik videonun oyununu is baslamadan gosterir, elle degistirilebilir
  let cur = { media: '', name: '' }, last = 0, reading = false;
  const GAP_MS = 3000;
  function paint(game) {
    const box = $('all_game');
    if (document.activeElement !== box) box.value = game;
    $('all_gamenote').textContent = !cur.name ? T('Videonun sequence\'i açılınca bulunur') : game ? T(TH.askedGame(cur.media, cur.name) ? 'Senin yazdığın ad' : 'Videodan bulundu, yanlışsa değiştir') : TH.askedGame(cur.media, cur.name) ? T('Oyun adı hiçbir yere yazılmayacak.') : T('Oyunu bulamadım. Yaz ya da boş bırak, başlarken bir kez sorarım.');
  }
  async function refresh() {
    if (reading || A.isBusy() || Date.now() - last < GAP_MS) return;
    reading = true; last = Date.now();
    try {
      const name = JSON.parse(String(await A.evalJSX('getSeqFormat()'))).name || '';
      let media = '';
      for (let t = 0; t < 4 && name && !media; t++) media = ((JSON.parse(String(await A.evalJSX(`toolTrackClips("a",${t})`))).clips || []).find((c) => c.media) || {}).media || '';
      cur = { media, name };
      if (!A.isBusy()) paint(TH.gameOf(media, name));
    } catch (e) { cur = { media: '', name: '' }; paint(''); } finally { reading = false; }   // acik sequence yok
  }
  $('all_game').onchange = () => { if (!cur.media && !cur.name) return; TH.setGame(cur.media, cur.name, $('all_game').value); paint($('all_game').value.trim()); };
  window.addEventListener('focus', refresh);
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => { last = 0; refresh(); }));
  setTimeout(refresh, GAP_MS);
  // Sohbetten: "oyunun adi Minecraft"
  async function say(v) {
    last = 0; reading = false; await refresh();
    if (!cur.media && !cur.name) throw new Error(T('Önce videonun sequence\'ini aç.'));   // ad baska videoya yazilmasin
    TH.setGame(cur.media, cur.name, v); $('all_game').value = v; paint(v);
  }
  window.ACGAMEASK = { refresh, say, need, close: () => finish && finish(null) };
})();
