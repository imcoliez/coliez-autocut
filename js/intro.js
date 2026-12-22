// Coliez Studio - "Hepsini yap" giris hikayesi:
//   1) videonun konusmasindan hikaye yazilir (yerel model)  2) kullanicinin klon sesiyle okunur
//   3) hikaye suresince komik anlar basa konur (fragman)    4) anlatim basa yerlesir, altindaki oyun sesi kisilir
//   5) cagri cumlesi okundugu anda abone paneli alttan cikar.
// Siralama onemli: hikaye fragman eklenmeden ONCE yazilir (yoksa basa eklenen anlar dokume iki kez girer).
(function () {
  'use strict';
  const A = window.ACF, U = window.ACTOOLS_UI;
  if (!A || !U) return;
  const { $, T, log } = A;
  const fs = require('fs');
  const path = require('path');

  const DUCK_DB = -14;          // anlatim altinda oyun sesi (hafif kisik, tamamen gitmez)
  const PANEL_LEAD = 0.2;       // panel, cagri cumlesinden hemen once kaymaya baslar
  const NARR_START = 0.4;       // anlatim, siyahtan acilistan hemen sonra baslar
  const NARR_TAIL = 1;          // fragman anlatimdan bu kadar uzun
  const TEASER_MIN_VIDEO = 180; // viral.js addTeaser ile ayni: daha kisa videoya fragman eklenmez
  const TEASER_MAX = 75, TEASER_SHARE = 0.15; // giris fragmani en fazla 75 sn ve videonun %15'i
  const STORY_LENS = [30, 40, 50, 60]; // story_write.py --seconds secenekleri

  // Klasoru sessizce siler (basarisiz / iptal edilen isin gecici dosyalari)
  function rmDir(d) {
    try { if (fs.rmSync) fs.rmSync(d, { recursive: true, force: true }); else fs.rmdirSync(d, { recursive: true }); } catch (e) { /* kilitliyse kalir */ }
  }

  const S = () => window.ACSTUDIO;

  async function jsx(fn, plan, ms) {
    const r = String(await A.evalJSXTimeout(fn + '(' + JSON.stringify(plan) + ')', ms || 120000));
    if (r.indexOf('OK') !== 0) throw new Error(r.split('|').slice(1).join('|') || r);
    return r.split('|').slice(1);
  }

  async function writeStory(f, o, dir) {
    const st = S();
    st.needLlm(); // model yoksa uzun dokum okumadan once dur
    const tw = await A.timelineWords(f.clips, [], true, T('Hikâye için konuşma okunuyor'));
    if (!tw.words.length) throw new Error(T('Videoda konuşma bulunamadı.'));
    const lines = A.S.buildLines(tw.words, {});
    const tr = path.join(dir, 'dokum.json'), out = path.join(dir, 'hikaye.json');
    fs.writeFileSync(tr, JSON.stringify({ segs: lines.map((l) => ({ s: l.s, e: l.e, t: l.text })) }), 'utf8');
    const args = [st.P.script('story_write.py'), '--transcript', tr, '--out', out, '--llama', st.P.llama(), '--model', st.P.llm(),
      '--seconds', String(o.seconds), '--cta', o.cta, '--game', ($('h_game').value || '').trim() || 'oyun', '--title', ($('h_title').value || '').trim()];
    const who = st.creator();
    if (who) args.push('--creator', who);
    const style = path.join(st.PROFILE, 'uslup.txt');
    if (fs.existsSync(style)) args.push('--style', style);
    $('info').textContent = T('Giriş hikâyesi yazılıyor');
    await st.run(st.P.mainPy(), args, null, null);
    return JSON.parse(fs.readFileSync(out, 'utf8'));
  }

  async function readStory(story, dir) {
    const st = S();
    const texts = story.cumleler.map((c) => c.metin);
    fs.writeFileSync(path.join(dir, 'metin.json'), JSON.stringify(texts), 'utf8');
    $('info').textContent = T('Hikâye senin sesinle okunuyor');
    const ff = A.ffmpegPath();
    await st.run(st.P.gpuPy(), [st.P.script('voice_say.py'), '--profile', st.PROFILE, '--lines', path.join(dir, 'metin.json'), '--out', dir].concat(ff ? ['--ffmpeg', ff] : []), null, null);
    const rep = JSON.parse(fs.readFileSync(path.join(dir, 'rapor.json'), 'utf8'));
    return { wav: path.join(dir, 'seslendirme.wav'), rep };
  }

  async function makePanel(dir) {
    const st = S(), sub = st.subSettings();
    if (!sub.name) throw new Error(T('Abone paneli için ad yok (Ses · Hikâye > Abone paneli).'));
    const out = path.join(dir, 'abone_paneli.mov');
    const args = [st.P.script('sub_overlay.py'), '--name', sub.name, '--out', out, '--ffmpeg', A.ffmpegPath()];
    if (sub.avatar && fs.existsSync(sub.avatar)) args.push('--avatar', sub.avatar);
    if (!sub.sound) args.push('--no-sound');
    await st.run(st.P.gpuPy(), args, null, null);
    return out;
  }

  const checkCancel = () => { if (A.isCancelled && A.isCancelled()) throw new Error(T('İptal edildi.')); };

  async function addIntro(f, o) {
    window.ACINTRO.last = null;
    window.ACINTRO.skipped = false;
    window.ACINTRO.teaserAdded = false; // onceki calismadan kalan deger yedek fragmani engellemesin
    const st = S();
    if (!st) throw new Error(T('Ses bileşenleri yüklenmedi.'));
    if (!st.hasProfile()) throw new Error(T('Önce "Sesimi öğren" ile sesini öğret.'));
    // pahali hikaye + seslendirme ISINDEN ONCE: kisa videoya fragman konmaz, anlatim fragmana sigmali
    const si = JSON.parse(String(await A.evalJSX('toolSeqInfo()')));
    if (si.error) throw new Error(si.error);
    if (si.end > 0 && si.end < TEASER_MIN_VIDEO) {
      const msg = T('Video 3 dakikadan kısa: giriş hikâyesi ve fragman eklenmedi.');
      log('ℹ ' + msg);
      window.ACINTRO.skipped = true;
      return msg;
    }
    const cap = Math.min(TEASER_MAX, Math.max(10, si.end * TEASER_SHARE)) - NARR_START - NARR_TAIL;
    let seconds = +o.seconds || 40;
    if (seconds > cap) {
      const fit = STORY_LENS.filter((x) => x <= cap).pop();
      if (!fit) {
        const msg = T('Video giriş hikâyesi için kısa (fragman en az 30 sn anlatım taşımalı), hikâye eklenmedi.');
        log('ℹ ' + msg);
        window.ACINTRO.skipped = true;
        return msg;
      }
      log(`ℹ ${T('Giriş hikâyesi fragmana sığsın diye kısaltıldı')}: ${seconds} → ${fit} ${T('sn')}`);
      seconds = fit;
    }
    o = Object.assign({}, o, { seconds });
    const dir = path.join(st.VOICE, 'giris', A.stamp());
    fs.mkdirSync(dir, { recursive: true });

    let story, voice, narr, tz;
    try {
      story = await writeStory(f, o, dir);
      checkCancel();
      voice = await readStory(story, dir);
      checkCancel();
      const pr = await A.probeMedia(voice.wav);
      narr = (pr && pr.duration) || o.seconds;

      // anlatim suresince (biraz payla) komik anlar basa
      tz = await U.addTeaser(f, { len: Math.ceil(narr + NARR_START + NARR_TAIL), maxLen: TEASER_MAX, maxShare: TEASER_SHARE, subs: false, flash: o.flash, detail: true });
      if (!tz || typeof tz !== 'object') throw new Error(T('Başa konacak an bulunamadı.'));
    } catch (e) {
      rmDir(dir); // timeline'a henuz bir sey konmadi: gecici hikaye / ses dosyalari silinir
      throw e;
    }
    window.ACINTRO.teaserAdded = true; // sonraki adim bozulsa da fragman timeline'da: Hepsini yap ikinci kez eklemesin
    if (narr > tz.dur - NARR_START) log(`ℹ ${T('Anlatım fragmandan uzun')} (${narr.toFixed(1)} / ${tz.dur.toFixed(1)} ${T('sn')})`);
    // hikayenin olaylari (fragman eklenmeden onceki zamanlar) fragman suresi kadar kaydirilip saklanir: tam anlatim ve
    // baslik/aciklama olaylari modelden ikinci kez cikarmaz
    let events = '';
    try {
      const evs = (story.olaylar || []).filter((e) => e && typeof e.t === 'number').map((e) => Object.assign({}, e, { t: +(e.t + tz.dur).toFixed(2) }));
      if (evs.length) { events = path.join(dir, 'olaylar.json'); fs.writeFileSync(events, JSON.stringify(evs), 'utf8'); }
    } catch (e) { events = ''; }
    checkCancel();

    await jsx('toolPlace', { seqId: tz.seqId, path: voice.wav, kind: 'audio', dur: narr, at: NARR_START });
    const duck = await jsx('toolDuck', { seqId: tz.seqId, a: 0, b: tz.dur, db: DUCK_DB, skip: voice.wav });

    let panels = 0, panelFail = false, mov = '';
    const ctas = voice.rep.filter((r, i) => story.cumleler[i] && story.cumleler[i].cagri && r.basla != null);
    if (o.panel && ctas.length) {
      try {
        mov = await makePanel(dir);
        for (const r of ctas) {
          await jsx('toolPlace', { seqId: tz.seqId, path: mov, kind: 'video', dur: 4.4, at: Math.max(0, NARR_START + r.basla - PANEL_LEAD) });
          panels++;
        }
      } catch (e) { panelFail = true; log('⚠ ' + T('Abone paneli') + ': ' + e.message); }
    }
    const bad = voice.rep.filter((r) => r.kontrol_et).length;
    // tam anlatim kisarken giris anlatimi ve paneli atlasin
    window.ACINTRO.last = { dur: tz.dur, seqId: tz.seqId, wav: voice.wav, panel: mov, events };
    log(`✔ ${T('Giriş hikâyesi eklendi')}: ${narr.toFixed(1)} ${T('sn')} · ${tz.picks.length} ${T('an')} · ${dir}`);
    const duckTxt = duck[0] === '0' ? T('oyun sesi kısılamadı') : `${T('oyun sesi kısıldı')} (${duck[0]})`;
    if (duck[0] === '0') log('⚠ ' + T('oyun sesi kısılamadı'));
    return `${narr.toFixed(0)} ${T('sn')} ${T('anlatım')} · ${tz.picks.length} ${T('an')} · ${duckTxt}`
      + (panels ? ` · ${panels} ${T('abone paneli')}` : '') + (panelFail ? ' · ' + T('abone paneli eklenemedi') : '')
      + (bad ? ` · ${bad} ${T('cümleyi dinleyip kontrol et')}` : '');
  }

  window.ACINTRO = { addIntro, makePanel };
})();
