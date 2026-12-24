// Coliez AutoCut - "Hepsini yap": tek tusla kesim, sansur, zoom, tam altyazi dosyasi, Shorts ve kapak.
// Her adim mevcut araclari kullanir; adim basarisiz olursa digerleri yine calisir, sonunda tek rapor verilir.
(function () {
  'use strict';
  const A = window.ACF, U = window.ACTOOLS_UI;
  if (!A || !U) return;
  const { $, T, log, fmt, ytTime, S, D } = A;
  const fs = require('fs');
  const path = require('path');

  const PREF_KEY = 'coliezautocut_all';
  const PREF_IDS = ['all_cut', 'all_cens', 'all_tlsubs', 'all_srt', 'all_zoom', 'all_zoomamt', 'all_zoomfreq', 'all_teaser', 'all_teaserlen', 'all_teasersub', 'all_teaserflash', 'all_fade', 'all_shorts', 'all_thumb', 'all_meta',
    'all_review', 'all_submask', 'all_calls'];
  U.bindPrefs(PREF_KEY, PREF_IDS, () => showOpts());
  U.showVal('all_zoomamt', (v) => v + '%');
  function showOpts() {
    $('all_zoomopts').style.display = $('all_zoom').checked ? '' : 'none';
    $('all_teaseropts').style.display = $('all_teaser').checked ? '' : 'none';
    $('all_shortsopts').style.display = $('all_shorts').checked ? '' : 'none';
    const n = PREF_IDS.filter((id) => /^all_(cut|cens|tlsubs|srt|zoom|teaser|calls|fade|shorts|thumb|meta)$/.test(id) && $(id).checked).length;
    $('all_go').disabled = !n;
    $('all_go').textContent = n ? `${T('Hepsini yap')} (${n} ${T('adım')})` : T('Adım seç');
  }
  showOpts();
  // Shorts kapagi anahtari iki yerde durur (Ana ve Shorts sekmesi); kaydi Shorts ayarlarindadir (vr_cover)
  const sameCover = () => { $('all_shcover').checked = $('vr_cover').checked; };
  $('all_shcover').addEventListener('change', () => { $('vr_cover').checked = $('all_shcover').checked; $('vr_cover').dispatchEvent(new Event('change', { bubbles: true })); });
  $('vr_cover').addEventListener('change', sameCover);
  $('vr_setreset').addEventListener('click', () => setTimeout(sameCover, 0));
  sameCover();

  const srcOf = (f) => ((f && f.clips) || []).map((c) => c.media).find(Boolean) || '';
  const CAP_KEY = 'coliezautocut_capseqs'; // altyazi track'i eklenen sequence'ler (main.js yazar)
  const hasCaptionRecord = (seqId) => { try { return JSON.parse(localStorage.getItem(CAP_KEY) || '[]').indexOf(seqId) >= 0; } catch (e) { return false; } };
  const safeName = (s) => String(s || 'video').replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'video';
  const BUSY_WAIT = 300;
  const FULL_SUB = { maxChars: 42, maxDur: 5, gap: 0.7 };

  // Ayarlari is suresince degistirip sonra geri koyar
  function override(map) {
    const old = {};
    for (const [id, v] of Object.entries(map)) {
      const e = $(id);
      old[id] = e.type === 'checkbox' ? e.checked : e.value;
      if (e.type === 'checkbox') e.checked = v; else e.value = v;
    }
    return () => { for (const [id, v] of Object.entries(old)) { const e = $(id); if (e.type === 'checkbox') e.checked = v; else e.value = v; } };
  }

  // Adim listesinde canli durum (yalnizca gorunum): 'now' calisiyor, 'ok' bitti, 'bad' sorunlu
  const STEP_KEYS = [['Kesim', 'cut'], ['Küfürler aranıyor', 'cens'], ['Sansür', 'cens'], ['Altyazı (timeline)', 'tlsubs'], ['Zoom', 'zoom'], ['Başa fragman', 'teaser'], ['Abone paneli', 'calls'],
    ['Karartma', 'fade'], ['Tam altyazı', 'srt'], ['Shorts', 'shorts'], ['Kapak', 'thumb'], ['Başlık ve açıklama', 'meta']];
  const keyOf = (name) => (STEP_KEYS.find((x) => T(x[0]) === name) || [])[1];
  function mark(key, state) {
    const i = key && $('all_' + key), row = i && i.closest('.stepx');
    if (!row) return;
    ['now', 'ok', 'bad'].forEach((s) => row.classList.toggle('st-' + s, s === state));
    if (state === 'now') row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    showProgress();
  }
  function showProgress() {
    const all = document.querySelectorAll('#all_box .stepx input:checked').length, done = document.querySelectorAll('#all_box .st-ok,#all_box .st-bad').length;
    $('all_bar').style.transform = `scaleX(${all ? Math.min(1, done / all) : 0})`;
    $('all_count').textContent = `${done} / ${all}`;
  }
  function clearMarks() { STEP_KEYS.forEach((x) => mark(x[1], '')); }

  let mainSeq = '';   // "Hepsini yap"in isledigi sequence (hizli kesimden sonra yeni olusan)
  // Tek adim: kaynak isi (sourceJob) olarak calisir; sonucu ve hatasi rapora yazilir
  async function step(rep, name, fn, noFetch) {
    const t0 = Date.now();
    let res, err = null;
    $('all_now').textContent = name;
    mark(keyOf(name), 'now');
    if (noFetch) {
      // panelin kendi dugmesini cagiran adim: o dugme kendi isini (sourceJob) acar, ic ice acilmasin
      // panel mesgulse dugme hicbir sey yapmadan doner, eski "tamam" yazisi sonuc sanilmasin
      try { if (A.isBusy()) throw new Error(T('Kaynak okunamadı ya da başka bir iş sürüyordu.')); res = await fn(null); } catch (e) { err = e; log('⚠ ' + e.message); }
    } else {
      let called = false;
      await A.sourceJob(async (f) => {
        called = true;
        try {
          if (mainSeq && f && f.info && f.info.seqId !== mainSeq) throw new Error(T('Başka bir sequence açılmış, işlenen sequence geri açılamadı: kalan adımlar yapılmadı.'));
          res = await fn(f); return res;
        } catch (e) { err = A.isCancelled() ? new Error(T('İptal edildi.')) : e; throw err; }
      }, 'all_stat', null, name);
      // sourceJob mesgulken ya da kaynak okunamayinca fn'i hic cagirmadan doner: adim basarili sayilmasin
      if (!called && !err) { err = new Error(T('Kaynak okunamadı ya da başka bir iş sürüyordu.')); log('⚠ ' + err.message); }
    }
    const ok = !err && res !== false;
    rep.push({ name, ok, msg: err ? err.message : typeof res === 'string' ? res : ok ? T('Bitti.') : T('Konuşma bulunamadı.'), ms: Date.now() - t0 });
    renderReport(rep);
    mark(keyOf(name), ok ? 'ok' : 'bad');
    return ok ? res : null;
  }

  function renderReport(rep, done) {
    const box = $('all_report');
    box.textContent = '';
    for (const r of rep) {
      const row = U.el('div', 'arow ' + (r.ok ? 'ok' : 'bad'));
      row.appendChild(U.el('span', 'ai', r.ok ? '✔' : '⚠'));
      const tx = U.el('span', 'at');
      tx.appendChild(U.el('b', '', r.name));
      tx.appendChild(document.createTextNode(' · ' + r.msg));
      row.appendChild(tx);
      row.appendChild(U.el('span', 'am', fmt(r.ms / 1000)));
      box.appendChild(row);
    }
    if (done) box.appendChild(U.el('div', 'asum', done));
  }

  async function seqName() {
    try { return JSON.parse(String(await A.evalJSX('getSeqFormat()'))).name || ''; } catch (e) { return ''; }
  }
  async function workInfo() {
    try {
      const r = JSON.parse(String(await A.evalJSX('toolWorkInfo()')));
      if (r.error) throw new Error(r.error);
      return r;
    } catch (e) { throw new Error(T('Aktif sequence okunamadı') + ': ' + e.message); }
  }
  // Kesimle birlikte yapilan sansur / altyazi hata verirse yalnizca Kayit'a yazilir: rapor icin sonuc buradan anlasilir
  async function missedAfterCut(want, failed) {
    const out = [], see = T('Kayıt sekmesine bak.');
    // censinfo bos: kufur aranamadi; dugme acik: bulundu ama uygulanamadi
    if (want.cens && (failed.indexOf('cens') >= 0 || !$('censinfo').textContent || !$('censapply').disabled)) out.push({ key: 'cens', name: T('Sansür'), msg: `${T('Sansür yapılamadı.')} ${see}` });
    if (want.tlsubs) {
      const w = await workInfo();
      if (failed.indexOf('tlsubs') >= 0 || (!w.subs && !w.captions && !hasCaptionRecord(w.seqId))) out.push({ key: 'tlsubs', name: T('Altyazı (timeline)'), msg: `${T('Timeline\'a altyazı eklenmedi.')} ${see}` });
    }
    return out;
  }
  let running = false; // duraklatilmisken panel mesgul gorunmez: ikinci kez baslatilmasin
  async function runAll() {
    if (A.isBusy() || running) return;
    running = true;
    if (window.ACFOCUS) window.ACFOCUS.start();
    const want = {};
    for (const k of ['cut', 'cens', 'tlsubs', 'srt', 'zoom', 'teaser', 'calls', 'fade', 'shorts', 'thumb', 'meta']) want[k] = $('all_' + k).checked;
    const review = $('all_review').checked;
    const rep = [], t0 = Date.now();
    pausedMs = 0;
    A.resetCancel();   // onceki isin Durdur'u bu calismayi durdurmasin
    renderReport(rep);
    clearMarks();
    $('all_box').classList.add('run');
    document.body.classList.add('allrun');
    $('all_stop').style.display = 'block';
    let stopped = false;
    const mask = $('all_submask').checked;
    const restore = override({ subs: want.tlsubs, cens: want.cens, subedit: review, censreview: false, fillreview: false, submask: mask, vr_mask: mask });
    let restoreSrc = null, restoreBk = null, restoreStream = null;
    let srtFile = null, metaP = null;
    const stopCheck = () => { if (A.isCancelled() || stopped) { stopped = true; throw new Error(T('İptal edildi.')); } };
    // Duraklat: calisan adim bitince (Shorts'ta iki Shorts arasinda) bekler; Devam et ile surer, beklenen sure toplam sureye sayilmaz
    pauseReq = false;
    const pausePoint = async () => {
      if (!pauseReq || stopped) return;
      const p0 = Date.now(), now = $('all_now').textContent;
      $('all_now').textContent = T('Duraklatıldı. Devam etmek için "Devam et"e bas.');
      $('all_pause').textContent = T('Devam et');
      $('all_pause').disabled = false;
      log('ℹ ' + T('Hepsini yap duraklatıldı.'));
      await new Promise((res) => { resumeFn = res; });
      resumeFn = null; pauseReq = false;
      $('all_pause').textContent = T('Duraklat');
      $('all_now').textContent = now;
      if (!stopped) log('ℹ ' + T('Hepsini yap devam ediyor.'));
      pausedMs += Date.now() - p0;
    };
    mainSeq = '';
    const gate = async () => {
      stopCheck();
      if (pauseReq) {
        await pausePoint();
        // duraklatilmisken kullanicinin baslattigi is beklenir; onu durdurmasi bu calismayi durdurmaz
        if (A.isBusy()) $('all_now').textContent = T('Süren işin bitmesi bekleniyor');
        while (A.isBusy() && !stopped) await new Promise((res) => setTimeout(res, BUSY_WAIT));
        if (!stopped) A.resetCancel();
      }
      stopCheck();
      await A.ensureSeq(mainSeq);   // is surerken (ya da duraklatilmisken) baska sequence acildiysa sonraki adimlar baska videoya islenmesin
    };
    pauseHook = pausePoint;
    $('all_stop').onclick = () => { stopped = true; if (window.ACGAMEASK) window.ACGAMEASK.close(); $('stop').onclick(); if (resumeFn) resumeFn(); };
    $('all_pause').style.display = 'block';
    $('all_pause').textContent = T('Duraklat');
    try {
      // 0) daha once islenmis sequence'e ikinci kez kesim/sansur/fragman yapilmaz (ust uste binip bozuyordu)
      const done = await workInfo();
      mainSeq = done.seqId;
      const again = [];
      if (done.cut && want.cut) again.push(T('kesim'));
      if (done.censor && (want.cens || want.cut)) again.push(T('sansür'));
      if (done.teaser && want.teaser) again.push(T('fragman'));
      if (again.length) {
        throw new Error(`${T('Bu sequence zaten işlenmiş')} (${again.join(', ')}). ${T('Aynı işi ikinci kez yapmak üst üste biner: orijinal sequence\'i açıp tekrar bas ya da bu adımların işaretini kaldır.')}`);
      }
      // timeline altyazisi zaten varsa (vurgulu katman ya da altyazi track'i) ikinci kez eklenmez
      if (want.tlsubs && (done.subs || done.captions > 0 || hasCaptionRecord(done.seqId))) {
        want.tlsubs = false;
        $('subs').checked = false;
        const msg = T('Timeline\'da altyazı zaten var, tekrar eklenmedi.');
        log('ℹ ' + msg);
        rep.push({ name: T('Altyazı (timeline)'), ok: true, msg, ms: 0 });
        renderReport(rep);
      }
      // 1) kesim (+ sansur, istenirse timeline'a altyazi): mevcut "tek tus" akisi
      // kaynak "secili klipler" ama hicbir sey secili degilse: Hepsini yap tum videoyu (A1) dinler
      if ($('src').value === 'sel') {
        let nSel = 0;
        try { nSel = parseInt(String(await A.evalJSX('(function(){try{return userSelection(app.project.activeSequence).length;}catch(e){return 0;}})()')), 10) || 0; } catch (e) {}
        if (!nSel) { restoreSrc = override({ src: 'a1' }); log('ℹ ' + T('Seçili klip yok: Hepsini yap tüm videoyu (A1) kullanıyor.')); }
      }
      // on kontrol: klipler bir kez okunur; kullanilabilir klip yoksa hicbir adim baslamadan tek acik mesajla durur.
      // Cok ses akisli kayitta konusmanin oldugu akis secilir (varsayilan 1. akis oyun sesi olabilir).
      $('all_now').textContent = T('Ön kontrol');
      const pf = await A.preflight();
      if (!pf.ok) throw new Error(pf.msg);
      // secilen akislar dosya basina uygulanir (fetchClips); tek akisli dosyalar 1. akista kalir
      if (pf.streams && pf.streams.size) restoreStream = () => A.setAutoStreams(null);
      stopCheck();
      // oyunun adi uzun is baslamadan belli olsun: kesin bulunamazsa bir kez sorulur, asla baska videonun adi kullanilmaz
      if (window.ACGAMEASK && ['shorts', 'thumb', 'meta', 'teaser'].some((k) => want[k])) { $('all_now').textContent = T('Oyunun adı'); await window.ACGAMEASK.need(pf.media, await seqName()); }
      await gate();   // soru beklerken baska sequence acilmis olabilir
      A.aiSoon(['srt', 'tlsubs', 'shorts', 'thumb', 'meta', 'teaser'].some((k) => want[k]));
      let cutRan = false;   // kesilecek yer yoksa kesimin icindeki sansur / altyazi da calismaz: asagida ayri yapilir
      if (want.cut) {
        $('all_now').textContent = T('Sessizlikler kesiliyor');
        const t1 = Date.now(), parts = ['cut'].concat(want.cens ? 'cens' : [], want.tlsubs ? 'tlsubs' : []);
        parts.forEach((k) => mark(k, 'now'));
        $('censinfo').textContent = '';
        const out = await A.runOneClick();
        A.closeModal();
        let ok = !!out && out.type === 'ok', wrongSeq = null;
        cutRan = ok && !out.none;
        if (cutRan) {
          // hizli kesim yeni sequence acar: bundan sonra acik olan degil, kesimin bildirdigi sequence islenir
          mainSeq = out.seqId || '';
          try { if (!mainSeq) throw new Error(T('Açık sequence kesilmiş video değil: başka bir videoya dokunulmasın diye durduruldu.')); await A.ensureSeq(mainSeq); await A.checkCutLength(out.end); } catch (e) { wrongSeq = e; ok = false; }
        }
        const miss = cutRan && ok ? await missedAfterCut(want, out.missed || []) : [], none = !out || out.none || !!wrongSeq;
        const did = (k) => want[k] && !none && !miss.some((m) => m.key === k);
        parts.forEach((k) => mark(k, none && k !== 'cut' ? '' : ok && !miss.some((m) => m.key === k) ? 'ok' : 'bad'));
        const msg = wrongSeq ? wrongSeq.message : !out ? T('Kesilecek yer bulunamadı ya da kaynak okunamadı (Kayıt sekmesine bak).')
          : out.type === 'ok' && out.none ? out.msg
          : out.type === 'ok' ? (out.stats ? `${fmt(out.stats.before)} → ${fmt(out.stats.after)} · ${out.stats.nS + out.stats.nF + out.stats.nB} ${T('kesim')}` : T('Kesim yapıldı.'))
            : out.type === 'paused' ? T('Duraklatıldı') : out.msg;
        rep.push({ name: T('Kesim') + (did('cens') ? ' + ' + T('sansür') : '') + (did('tlsubs') ? ' + ' + T('altyazı') : ''), ok, msg, ms: Date.now() - t1 });
        miss.forEach((m) => rep.push({ name: m.name, ok: false, msg: m.msg, ms: 0 }));
        renderReport(rep);
        stopCheck();
        if (!ok) throw new Error(T('Kesim tamamlanamadı, diğer adımlar yapılmadı.'));
        await gate();
        // kesimden sonra secim kalmaz: sonraki adimlar A1'in tamamini dinler
        if (!restoreSrc && $('src').value === 'sel') restoreSrc = override({ src: 'a1' });
      }
      if (!cutRan && $('backup').checked && (want.cens || want.zoom || want.teaser || want.calls || want.fade)) {
        // kesim yoksa timeline'i degistiren adimlardan once TEK yedek (her adim ayri yedek alip aktif sequence'i karistirmasin)
        const info = await workInfo();
        const r = await A.backupOnce(info.seqId);
        if (r.indexOf('OK') !== 0) throw new Error(T('Yedek sequence alınamadı') + ': ' + r.replace(/^ERR\|/, ''));
        if (r !== 'OK|once') log('ℹ ' + T('Sequence yedeği alındı (Project panelinde "Copy").'));
      }
      // yedek bir kez alindi (ya da kesim yeni sequence'te): adimlar ayrica yedek almaz
      restoreBk = override({ backup: false });
      if (!cutRan && (want.cens || want.tlsubs)) {
        if (want.cens) {
          await step(rep, T('Küfürler aranıyor'), async () => { await $('censfind').onclick(); return $('censstat').className.indexOf('ok') >= 0 ? $('censstat').textContent.replace(/^✔\s*/, '').split(' · ')[0] : false; }, true);
          await gate();
          if (!$('censapply').disabled) await step(rep, T('Sansür'), async () => { await $('censapply').onclick(); return $('censstat').className.indexOf('ok') >= 0 ? T('Sansür uygulandı.') : false; }, true);
          await gate();
        }
        if (want.tlsubs) {
          await step(rep, T('Altyazı (timeline)'), async () => { await $('subonly').onclick(); return $('substat').className.indexOf('ok') >= 0 ? T('Altyazı eklendi.') : false; }, true);
          await gate();
        }
      }

      // 2) ses patlamasi zoom'u (abartisiz)
      if (want.zoom) {
        await step(rep, T('Zoom'), async (f) => {
          const r = await U.punchZoom(f, { track: 0, zoom: +$('all_zoomamt').value, fx: 0.5, fy: 0.5, freq: +$('all_zoomfreq').value, backup: false });
          return `${r.n} ${T('zoom eklendi')}`;
        });
        await gate();
      }

      // 2a) basa fragman: farkli yerlerden birkac komik an (~20 sn, altyazili) videonun en basina (karartmadan once: siyahtan acilis fragmana uygulanir)
      const addTeaser = async () => {
        await step(rep, T('Başa fragman'), async (f) => U.addTeaser(f, { len: +$('all_teaserlen').value, subs: $('all_teasersub').checked, flash: $('all_teaserflash').checked }));
        await gate();
      };
      // en iyi anlar ve kapak yazilari tek model oturumunda hazirlanir; Shorts ve kapak adimlari hazirini kullanir
      const thN = +$('th_n').value;
      if (window.ACMOMENTS) window.ACMOMENTS.wantCovers(Math.max(want.shorts && $('vr_cover').checked ? +$('vr_n').value : 0, want.thumb ? thN : 0) && Math.max(+$('vr_n').value, thN) + 2);
      if (window.ACMOMENTS) window.ACMOMENTS.wantWhys(want.shorts ? +$('vr_n').value : 0);
      if (want.teaser) await addTeaser();

      // 2a2) konusmada 'abone olun / begenin / yorumlara yazin' denen yerlere abone paneli
      if (want.calls && window.ACCALLS) {
        await step(rep, T('Abone paneli'), async (f) => window.ACCALLS.addCallPanels(f));
        await gate();
      }

      // 2b) videonun basinda ve sonunda karartma (Araclar > Basta ve sonda karartma ayarlariyla)
      if (want.fade) {
        await step(rep, T('Karartma'), async () => {
          await $('ed_go').onclick();
          if ($('ed_stat').className.indexOf('ok') < 0) throw new Error($('ed_stat').textContent.replace(/^⚠\s*/, '').split(' · toplam')[0]);
          return $('ed_stat').textContent.replace(/^✔\s*/, '').split(' · toplam')[0];
        }, true);
        await gate();
      }

      // 3) tam altyazi: masaustune SRT + zaman damgali metin
      if (want.srt) {
        const raw = await seqName();
        const name = safeName(A.baseVideoName(raw));
        await step(rep, T('Tam altyazı'), async (f) => {
          // adsiz ortak 'Video' klasorune yazip baska videonun altyazisini ezmesin (meta.js ile ayni koruma)
          if (!raw) throw new Error(T('Sequence adı okunamadı. Videonun sequence\'ini açıp tekrar dene.'));
          const tw = await A.timelineWords(f.clips, [], true, T('Altyazı'));
          let words = A.trustedWords ? A.trustedWords(tw.words) : tw.words;
          if (!words.length) return false;
          if (review && window.ACEDITWORDS) {
            const r = await window.ACEDITWORDS([{ words }], { okText: T('Kaydet') });
            if (r) words = r[0];
          }
          const flags = $('submask').checked ? S.findProfane(words, A.curseRules()) : null;
          const idx = new Map(words.map((w, i) => [w, i]));
          const lines = S.buildLines(words, Object.assign({ mask: flags ? (w) => flags[idx.get(w)] : null, lang: $('sublang').value, detected: tw.lang }, FULL_SUB));
          const dir = A.videoDir(raw, 'Altyazı', srcOf(f)), base = `${name || 'video'} altyazi`;
          fs.writeFileSync(path.join(dir, base + '.srt'), D.buildSrt(D.tidySubtitles(lines)), 'utf8');
          const txt = S.buildLines(words, { mask: flags ? (w) => flags[idx.get(w)] : null, maxChars: 110, maxDur: 15, gap: 1.2, lang: $('sublang').value, detected: tw.lang }).map((l) => `[${ytTime(l.s)}] ${l.text}`).join('\r\n') + '\r\n';
          fs.writeFileSync(path.join(dir, base + '.txt'), txt, 'utf8');
          srtFile = path.join(dir, base + '.srt');
          log(`✔ ${T('Tam altyazı kaydedildi')}: ${srtFile}`);
          return `${lines.length} ${T('satır')} · ${base}.srt`;
        });
        await gate();
      }

      // 4) Shorts
      if (want.shorts) {
        const vname = await seqName();   // Shorts cikarken baska sequence acilabilir: metin bu videonun adiyla yazilir
        await step(rep, 'Shorts', async (f) => {
          const items = await U.findVr(f);
          if (!items) return false;
          // Baslik ve aciklama Shorts kodlanirken yazilir (biri yapay zeka, digeri video kodlayici): sirada beklenmez
          const ready = () => {
            if (!want.meta || !window.ACMETA || metaP || /[\\/]cpu[\\/]/i.test(window.ACSTUDIO.P.llama())) return;
            const m0 = Date.now();
            mark('meta', 'now');
            metaP = Promise.resolve().then(() => window.ACMETA.make(f, { name: vname })).then((msg) => ({ msg, ms: Date.now() - m0 }), (e) => ({ err: e, ms: Date.now() - m0 }));
          };
          return U.exportList(items.filter((x) => x.on !== false), review, { between: () => pauseHook && pauseHook(), ready });
        });
        await gate();
      }

      // 5) kapak onerileri
      if (want.thumb) {
        await step(rep, T('Kapak'), async () => {
          await $('th_go').onclick();
          if ($('th_stat').className.indexOf('ok') < 0) throw new Error($('th_stat').textContent.replace(/^⚠\s*/, ''));
          return $('th_stat').textContent.replace(/^✔\s*/, '').split(' · ')[0];
        }, true);
        await gate();
      }

      // 6) baslik ve aciklama: son timeline'dan (bolum zamanlari tum eklemelerle birebir)
      if (metaP) {
        $('all_now').textContent = T('Başlık ve açıklama');
        const m = await metaP;
        stopCheck();
        if (m.err) log('⚠ ' + m.err.message);
        rep.push({ name: T('Başlık ve açıklama'), ok: !m.err, msg: m.err ? m.err.message : m.msg, ms: m.ms });
        renderReport(rep);
        mark('meta', m.err ? 'bad' : 'ok');
      } else if (want.meta && window.ACMETA) {
        const mname = await seqName();
        await step(rep, T('Başlık ve açıklama'), async (f) => window.ACMETA.make(f, { name: mname }));
        await gate();
      }

    } catch (e) {
      if (!rep.length || rep[rep.length - 1].msg !== e.message) rep.push({ name: T('Durdu'), ok: false, msg: e.message, ms: 0 });
    } finally {
      mainSeq = '';
      if (metaP) await metaP;   // arkada yazilan baslik / aciklama bitmeden (Durdur'da kapanmadan) yeni calisma baslamasin
      running = false;
      A.aiSoon(false);
      if (window.ACFOCUS) window.ACFOCUS.stop();
      restore();
      if (restoreSrc) restoreSrc();
      if (restoreStream) restoreStream();
      if (restoreBk) restoreBk();
      $('all_box').classList.remove('run');
      document.body.classList.remove('allrun');
      clearMarks();
      $('all_stop').style.display = 'none';
      $('all_pause').style.display = 'none';
      pauseReq = false; resumeFn = null; pauseHook = null;
      if (window.ACMOMENTS) { window.ACMOMENTS.wantCovers(0); window.ACMOMENTS.wantWhys(0); }
      $('all_now').textContent = '';
      const bad = rep.filter((r) => !r.ok).length;
      renderReport(rep, `${bad ? '⚠ ' + bad + ' ' + T('adımda sorun var') : '✔ ' + T('Hepsi bitti')} · ${T('toplam süre')} ${fmt((Date.now() - t0 - pausedMs) / 1000)}` + (srtFile ? ` · ${srtFile}` : ''));
      log(`${bad ? '⚠' : '✔'} ${T('Hepsini yap')}: ${rep.length - bad}/${rep.length} ${T('adım tamam')} (${fmt((Date.now() - t0 - pausedMs) / 1000)})`);
      if (window.ACCLEAN) window.ACCLEAN.run(); // edit bitti: eklentinin gecici dosyalari silinir
      if (window.ACREMIND && !stopped && rep.some((r) => r.ok)) window.ACREMIND.check();   // Shorts ya da kapak yapilmadiysa render oncesi hatirlat
      if (A.playDone) A.playDone(!bad);
      if (window.ACNUDGE && !stopped && !bad) window.ACNUDGE.done('hepsi');
    }
  }

  // duraklatma durumu (runAll disinda da dugme icin)
  let pauseReq = false, resumeFn = null, pauseHook = null, pausedMs = 0;
  $('all_pause').onclick = () => {
    if (resumeFn) { resumeFn(); return; }
    pauseReq = !pauseReq;
    $('all_pause').textContent = pauseReq ? T('Bu adım bitince duraklar (iptal için bas)') : T('Duraklat');
  };
  $('all_go').onclick = () => runAll();
  window.ACALL = { runAll };
})();
