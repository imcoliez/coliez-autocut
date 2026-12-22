// Coliez Studio - "Hepsini yap" ses kapisi: Giris hikayesi isaretli ama ses henuz ogrenilmemisse
// once sorar (kanaldan / kendi kayitlarindan ogren, hikayesiz devam, iptal), sesi ogrenir, sonra editi kendisi surdurur.
// Profil varsa ya da hikaye isaretli degilse Hepsini yap eskisi gibi dogrudan baslar.
(function () {
  'use strict';
  const A = window.ACF, C = window.ACSTUDIOCORE, ALL = window.ACALL;
  if (!A || !C || !ALL || !document.getElementById('all_go')) return;
  const { $, T, log } = A;
  const studio = () => window.ACSTUDIO;
  const POLL_MS = 800;

  // ---------- gorunum (mevcut .modal/.card/.mt/.hint/.mbtns siniflari) ----------
  const css = document.createElement('style');
  css.textContent = '#vg .mbtns{flex-wrap:wrap}#vg .mbtns button{flex:1 1 45%}#vg .vgerr{margin:0 0 8px;padding:8px 10px;border-left:2px solid var(--warn);background:var(--warn-tint);color:var(--fg-2);font-size:var(--t-s);line-height:1.5;word-break:break-word}#vg_phase{font-weight:600}';
  document.head.appendChild(css);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const box = el('div', 'modal'); box.id = 'vg';
  const card = el('div', 'card');
  const title = el('div', 'mt'), body = el('div'), btns = el('div', 'mbtns');
  card.append(title, body, btns);
  box.appendChild(card);
  document.body.appendChild(box);
  const phase = el('div', 'now'); phase.id = 'vg_phase'; phase.style.display = 'none';
  $('all_now').parentNode.insertBefore(phase, $('all_now'));
  const setPhase = (t) => { phase.textContent = t || ''; phase.style.display = t ? '' : 'none'; };

  // Secenekli pencere: basilan dugmenin anahtariyla cozulur. buttons: [[anahtar, yazi, 'go'|'sec'], ...]
  function ask(head, lines, buttons, err) {
    title.textContent = head;
    body.textContent = '';
    if (err) body.appendChild(el('div', 'vgerr', err));
    lines.forEach((l) => body.appendChild(el('p', 'hint', l)));
    btns.textContent = '';
    return new Promise((resolve) => {
      buttons.forEach(([key, text, kind]) => {
        const b = el('button', kind || 'sec', text);
        b.onclick = () => { box.className = 'modal'; resolve(key); };
        btns.appendChild(b);
      });
      box.className = 'modal show';
    });
  }
  const NOSTORY = ['nostory', T('Hikayesiz devam et'), 'sec'];
  const CANCEL = ['cancel', T('İptal'), 'sec'];
  const FILES = ['files', T('Kendi kayıtlarımdan öğren'), 'sec'];
  function askStart(state) {
    const lines = [];
    const btn = [];
    if (state === 'learn') {
      const name = studio().channelName();
      lines.push(T('Kanalındaki videolardan sesini öğrenip editi kendim sürdürürüm.') + (name ? ' (' + name + ')' : ''));
      btn.push(['channel', T('Kanalımdan öğren'), 'go']);
    } else {
      lines.push(T('Kanalın bağlı değil. Kanalını bağlarsan videolarından sesini öğrenirim. Kanalında video yoksa bilgisayarındaki kendi kayıtlarından da öğrenebilirim.'));
      btn.push(['connect', T('Kanalımı bağla'), 'go']);
    }
    lines.push(T('İlk sefer uzun sürer (birkaç saat olabilir); bu sırada bilgisayarı kullanabilirsin. Ses bir kez öğrenilir, sonraki videolarda beklemezsin.'));
    return ask(T('Hikaye için önce sesini öğrenmem lazım.'), lines, btn.concat([FILES, NOSTORY, CANCEL]));
  }
  const askFailed = (msg) => ask(T('Sesin öğrenilemedi'),
    [T('Net konuşmanın az olması en sık sebep: kendi sesinin net duyulduğu daha uzun kayıtlar seçebilir ya da hikayesiz devam edebilirsin.')],
    [NOSTORY, FILES, CANCEL], msg);

  // ---------- calisma durumu ----------
  let active = false, stopped = false, wake = null, mirror = null;
  const onStop = () => { stopped = true; if (studio()) studio().stop(); if (wake) wake(); };
  function busyUi(on) {
    $('all_box').classList.toggle('run', on);
    $('all_go').disabled = on;
    $('all_stop').style.display = on ? 'block' : 'none';
    if (on) $('all_stop').onclick = onStop;
    if (!on) { setPhase(''); $('all_now').textContent = ''; }
  }
  // panelin genel Durdur dugmeleri de ogrenmeyi ve akisi durdurur
  ['stop', 'bstop'].forEach((id) => { const b = document.getElementById(id); if (b) b.addEventListener('click', () => { if (active) onStop(); }); });

  // Kanal bagla: Kanal · Yayin sekmesine gecer, kanal baglaninca (ya da Durdur'a kadar) bekler
  function showTab(name) { const t = document.querySelector('.tab[data-tab="' + name + '"]'); if (t) t.click(); }
  function waitChannel() {
    setPhase(T('Kanalını bağla: Kanal · Yayın sekmesinde kanalını bul ve seç. Bağlanınca sesini öğrenmeye başlarım.'));
    showTab('pub');
    const inp = document.getElementById('v_channel');
    if (inp) inp.focus();
    return new Promise((resolve) => {
      const t = setInterval(() => {
        if (!stopped && !studio().hasChannel()) return;
        clearInterval(t); wake = null;
        if (!stopped) showTab('home');
        resolve(!stopped);
      }, POLL_MS);
      wake = () => { clearInterval(t); wake = null; resolve(false); };
    });
  }

  // Ogrenme saatler surebilir: kullanici bu arada baska sequence acarsa edit yine baslangictaki sequence'te yapilir
  async function activeSeq() {
    try { const r = JSON.parse(String(await A.evalJSX('toolWorkInfo()'))); return r.error ? null : r; } catch (e) { return null; }
  }
  async function backToSeq(seq) {
    const now = await activeSeq();
    if (!seq || !now || now.seqId === seq.seqId) return;
    const r = await A.evalJSX('(function(){try{app.project.openSequence(' + JSON.stringify(seq.seqId) + ');return "OK";}catch(e){return "ERR";}})()');
    if (r !== 'OK') return;
    log('ℹ ' + T('Edit için baştaki sequence yeniden açıldı') + ': ' + seq.name);
  }

  async function learnOnce(kind) {
    setPhase('1/2 ' + T('Sesin öğreniliyor (ilk sefer uzun sürer, bilgisayarı kullanabilirsin)'));
    $('all_now').textContent = T('Hazırlanıyor');
    const ls = document.getElementById('v_learn_stat');
    if (ls) { ls.className = 'jobstat'; ls.textContent = ''; } // eski hata yazisi yansimasin
    mirror = setInterval(() => { const s = document.getElementById('v_learn_stat'); if (s && s.textContent) $('all_now').textContent = s.textContent; }, 1000);
    try { return kind === 'files' ? await studio().learnFiles() : await studio().learnChannel(); }
    finally { clearInterval(mirror); mirror = null; }
  }

  // Sonuc: 'story' (ses ogrenildi, hikayeli edit), 'nostory', 'cancel'
  async function flow(state) {
    let choice = await askStart(state);
    for (;;) {
      if (choice === 'cancel' || choice === 'nostory') return choice;
      busyUi(true);
      if (choice === 'connect') {
        if (!(await waitChannel())) return 'cancel';
        choice = 'channel';
      }
      const seq = await activeSeq();
      if (stopped) return 'cancel'; // bekleme bitince basilan Durdur: saatlik egitim hic baslamasin
      let res;
      try { res = await learnOnce(choice); } catch (e) {
        if (stopped) { log('ℹ ' + T('Ses öğrenme durduruldu.')); return 'cancel'; }
        log('⚠ ' + e.message);
        busyUi(false);
        choice = await askFailed(e.message);
        continue;
      }
      if (stopped) return 'cancel';
      busyUi(false);
      if (res === null) { choice = await askStart(C.voiceGate({ storyOn: true, hasProfile: false, hasChannel: studio().hasChannel() })); continue; }
      await backToSeq(seq);
      return 'story';
    }
  }

  async function start() {
    if (active || A.isBusy()) return;
    const st = studio();
    const state = st && st.learnChannel ? C.voiceGate({ storyOn: $('all_story').checked, hasProfile: st.hasProfile(), hasChannel: st.hasChannel() }) : 'go';
    if (state === 'go') return ALL.runAll();
    active = true; stopped = false;
    let res = 'cancel';
    try { res = await flow(state); } finally { busyUi(false); active = false; }
    if (res === 'cancel') return undefined;
    if (res === 'nostory') {
      $('all_story').checked = false;
      $('all_story').dispatchEvent(new Event('change'));
      return ALL.runAll();
    }
    if (A.isBusy()) { // ogrenme saatler surer: bu arada baska is baslatildiysa runAll sessizce donmesin
      log('ℹ ' + T("Ses öğrenildi; başka bir iş sürdüğü için edit başlamadı. Bitince Hepsini yap'a tekrar bas."));
      return undefined;
    }
    setPhase('2/2 ' + T('Edit'));
    try { await ALL.runAll(); } finally { setPhase(''); }
    return undefined;
  }
  $('all_go').onclick = () => start();
})();
