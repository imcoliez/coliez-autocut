// Coliez Studio - TAM ANLATIM: videonun tamami kullanicinin klon sesiyle hikaye gibi anlatilir.
//   1) konusmadan anlatim / an plani ve her blogun metni (scripts/story_full.py, yerel model)
//   2) butun cumleler klon sesle okunur (voice_say.py, her cumle ayri dosya)
//   3) her cumle kendi blogunun zamanina konur (anlatilan an o sirada ekranda: senkron)
//   4) anlatim surerken oyun sesi hafif kisilir; gosterilen anlarda ses oldugu gibi kalir
//   5) cagri cumlesi okundugu anda abone paneli alttan cikar
(function () {
  'use strict';
  const A = window.ACF;
  if (!A) return;
  const { $, T, log } = A;
  const fs = require('fs');
  const path = require('path');

  const DUCK_DB = -14;
  const PANEL_LEAD = 0.2, PANEL_DUR = 4.4;

  async function jsx(fn, plan, ms) {
    const r = String(await A.evalJSXTimeout(fn + '(' + JSON.stringify(plan) + ')', ms || 120000));
    if (r.indexOf('OK') !== 0) throw new Error(r.split('|').slice(1).join('|') || r);
    return r.split('|').slice(1);
  }

  async function writeFull(f, o, dir) {
    const st = window.ACSTUDIO;
    st.needLlm(); // model yoksa uzun dokum okumadan once dur
    const tw = await A.timelineWords(f.clips, [], true, T('Anlatım için konuşma okunuyor'));
    if (!tw.words.length) throw new Error(T('Videoda konuşma bulunamadı.'));
    const lines = A.S.buildLines(tw.words, {});
    const tr = path.join(dir, 'dokum.json'), out = path.join(dir, 'anlatim.json');
    fs.writeFileSync(tr, JSON.stringify({ segs: lines.map((l) => ({ s: l.s, e: l.e, t: l.text })) }), 'utf8');
    const args = [st.P.script('story_full.py'), '--transcript', tr, '--out', out, '--llama', st.P.llama(), '--model', st.P.llm(),
      '--cta', o.cta || 'az', '--game', o.game || 'oyun', '--title', o.title || '', '--intro-end', String(o.introEnd || 0)];
    const who = st.creator();
    if (who) args.push('--creator', who);
    const style = path.join(st.PROFILE, 'uslup.txt');
    if (fs.existsSync(style)) args.push('--style', style);
    // giris hikayesinin cikardigi olaylar (zamanlari bu timeline'a gore): model olaylari ikinci kez cikarmaz
    if (o.events && fs.existsSync(o.events)) args.push('--events', o.events);
    $('info').textContent = T('Tam anlatım yazılıyor (uzun videoda birkaç dakika)');
    await st.run(st.P.mainPy(), args, null, null);
    return JSON.parse(fs.readFileSync(out, 'utf8'));
  }

  async function readFull(story, dir) {
    const st = window.ACSTUDIO;
    const texts = [];
    for (const b of story.bloklar) if (b.tip === 'anlatim') for (const c of b.cumleler || []) texts.push(c.metin);
    if (!texts.length) throw new Error(T('Anlatım metni boş çıktı.'));
    fs.writeFileSync(path.join(dir, 'metin.json'), JSON.stringify(texts), 'utf8');
    $('info').textContent = `${T('Anlatım senin sesinle okunuyor')} (${texts.length} ${T('cümle')})`;
    const ff = A.ffmpegPath();
    await st.run(st.P.gpuPy(), [st.P.script('voice_say.py'), '--profile', st.PROFILE, '--lines', path.join(dir, 'metin.json'), '--out', dir].concat(ff ? ['--ffmpeg', ff] : []), null, null);
    return JSON.parse(fs.readFileSync(path.join(dir, 'rapor.json'), 'utf8'));
  }

  const checkCancel = () => { if (A.isCancelled && A.isCancelled()) throw new Error(T('İptal edildi.')); };
  function rmDir(d) {
    try { if (fs.rmSync) fs.rmSync(d, { recursive: true, force: true }); else fs.rmdirSync(d, { recursive: true }); } catch (e) { /* kilitliyse kalir */ }
  }
  // Iptal / hata: o ana kadar konan anlatim kliplerini ve projedeki alt klasorunu siler (sequence temiz kalir), sonra
  // gecici klasoru. Klipler silinemezse dosyalar kalir (Premiere'de cevrimdisi medya olmasin).
  async function undoPlaced(seqId, dir, bin) {
    try {
      const r = String(await A.evalJSXTimeout('toolRemovePlaced(' + JSON.stringify({ seqId, dir, bin }) + ')', 300000));
      if (r.indexOf('OK') !== 0) throw new Error(r.split('|').slice(1).join('|') || r);
      log(`ℹ ${T('Yarım kalan anlatım timeline\'dan geri alındı')} (${r.split('|')[1]} ${T('klip')}).`);
      return true;
    } catch (e) {
      log(`⚠ ${T('Yarım kalan anlatım klipleri silinemedi, Ctrl+Z ile geri al')}: ${e.message}`);
      return false;
    }
  }

  // o: {cta, game, title, panel, introEnd}
  async function addFull(f, o) {
    const st = window.ACSTUDIO, C = window.ACSTUDIOCORE;
    if (!st || !C) throw new Error(T('Ses bileşenleri yüklenmedi.'));
    if (!st.hasProfile()) throw new Error(T('Önce "Sesimi öğren" ile sesini öğret.'));
    const info = JSON.parse(String(await A.evalJSX('toolSeqInfo()')));
    if (info.error) throw new Error(info.error);
    const stamp = A.stamp(), dir = path.join(st.VOICE, 'anlatim', stamp), bin = 'Anlatim ' + stamp;
    fs.mkdirSync(dir, { recursive: true });

    let story, rep, plan, duck, placed = 0;
    try {
      story = await writeFull(f, o, dir);
      window.ACFULL.last = { events: path.join(dir, 'anlatim.json') };
      checkCancel();
      rep = await readFull(story, dir);
      checkCancel();
      plan = C.placeFull(story.bloklar, rep.map((r) => ({ wav: r.wav, sure: r.sure })));
      if (!plan.place.length) throw new Error(T('Anlatım timeline\'a yerleştirilemedi.'));

      $('info').textContent = T('Anlatım timeline\'a yerleştiriliyor');
      for (let i = 0; i < plan.place.length; i++) {
        const p = plan.place[i];
        checkCancel();
        placed++; // hata verse de klip konmus olabilir: geri alma listesine sayilir
        await jsx('toolPlace', { seqId: info.seqId, path: p.wav, kind: 'audio', dur: p.dur, at: p.at, bin });
        if (i % 10 === 0) { A.setProgress(i / plan.place.length); await A.tick(); }
      }
      checkCancel();
      // giris anlatimi ve abone paneli de kisilmasin (eskiden yol icinde 'anlatim' geciyor diye atlaniyordu)
      const last = (window.ACINTRO && window.ACINTRO.last) || {};
      const skip = plan.place.map((p) => p.wav).concat([last.wav, last.panel].filter(Boolean));
      duck = await jsx('toolDuckRanges', { seqId: info.seqId, ranges: plan.ranges, db: DUCK_DB, fade: 0.3, skip }, 600000);
    } catch (e) {
      // Durdur / hata: yarim anlatim timeline'da kalmaz, gecici dosyalar silinir
      const clean = !placed || await undoPlaced(info.seqId, dir, bin);
      if (clean) rmDir(dir);
      window.ACFULL.last = null;
      throw e;
    }
    // oyun sesi kisildi: buradan sonrasi (abone paneli) kucuk ve kendi hatasini yakalar, iptal edilmez

    let panels = 0, panelFail = false;
    if (o.panel && plan.ctas.length && window.ACINTRO && window.ACINTRO.makePanel) {
      try {
        const mov = await window.ACINTRO.makePanel(dir);
        for (const t of plan.ctas) { await jsx('toolPlace', { seqId: info.seqId, path: mov, kind: 'video', dur: PANEL_DUR, at: Math.max(0, t - PANEL_LEAD), bin }); panels++; }
      } catch (e) { panelFail = true; log('⚠ ' + T('Abone paneli') + ': ' + e.message); }
    }
    const said = plan.place.reduce((s, p) => s + p.dur, 0);
    const bad = rep.filter((r) => r.kontrol_et).length;
    if (plan.dropped.length) log(`ℹ ${plan.dropped.length} ${T('cümle sığmadığı için atlandı (gösterilen anın üstüne binmesin diye)')}`);
    log(`✔ ${T('Tam anlatım eklendi')}: ${plan.place.length} ${T('cümle')}, ${Math.round(said)} ${T('sn')} · ${dir}`);
    const duckErr = +(duck[1] || 0);
    if (duck[0] === '0') log('⚠ ' + T('oyun sesi kısılamadı'));
    if (duckErr) log(`⚠ ${duckErr} ${T('klipte oyun sesi kısılamadı')}`);
    const duckTxt = duck[0] === '0' ? T('oyun sesi kısılamadı') : `${T('oyun sesi kısıldı')} (${duck[0]})` + (duckErr ? ` · ${duckErr} ${T('klipte oyun sesi kısılamadı')}` : '');
    return `${plan.place.length} ${T('cümle')} · ${Math.round(said / 60)} ${T('dk anlatım')} · ${duckTxt}`
      + (panels ? ` · ${panels} ${T('abone paneli')}` : '') + (panelFail ? ' · ' + T('abone paneli eklenemedi') : '')
      + (bad ? ` · ${bad} ${T('cümleyi dinleyip kontrol et')}` : '');
  }

  window.ACFULL = { addFull };
})();
