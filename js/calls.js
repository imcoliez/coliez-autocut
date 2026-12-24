// Coliez Studio - videoda "abone olun / begenin / yorumlara yazin" dedigin her yerde abone paneli alttan cikar.
// Hepsini yap'in bir adimi, Kanal · Yayin sekmesinde de tek dugme. Kesimden sonraki son timeline'a bakar.
(function () {
  'use strict';
  const A = window.ACF;
  if (!A) return;
  const { $, T, log } = A;

  // Timeline'daki abone panellerinin [basi, sonu] (sn): yeni panel onlarin ustune binmesin, aralarina sigsin (ES3)
  const SPANS = '(function(){var q=app.project.activeSequence,o=[],t,i,c;for(t=0;t<q.videoTracks.numTracks;t++){c=q.videoTracks[t].clips;for(i=0;i<c.numItems;i++)if(String(c[i].name).indexOf("abone_paneli")===0)o.push("["+c[i].start.seconds+","+c[i].end.seconds+"]");}return "["+o.join(",")+"]";})()';
  async function takenSpans(starts) {
    try {
      const list = JSON.parse(String(await A.evalJSX(SPANS)));
      if (list.length === starts.length) return list.map(([s, e]) => ({ s, e }));
    } catch (e) { log('ℹ ' + e.message); }
    return starts;   // okunamadi: yalnizca baslangiclar bilinir, cevresi bos birakilir
  }

  async function addCallPanels(f) {
    const st = window.ACSTUDIO, C = window.ACSTUDIOCORE;
    if (!st || !C || !window.ACSUBPANEL) throw new Error(T('Eklentinin bir parçası yüklenmedi. Paneli kapatıp aç.'));
    const tw = await A.timelineWords(f.clips, [], true, T('Abone çağrıları aranıyor'));
    await A.holdSeq();   // dinleme surerken baska sequence acildiysa paneller ona konmasin
    const info = JSON.parse(String(await A.evalJSX('toolPanelTimes()')));
    if (info.error) throw new Error(info.error);
    const found = C.findCalls(tw.words);
    if (!found.length) return T('Konuşmada çağrı bulunamadı.');
    const missed = [];
    const spots = C.panelSpots(C.groupCalls(found), { taken: await takenSpans(info.at), end: info.end, plan: window.ACSUBPANEL.plan, onMiss: (c) => missed.push(c) });
    if (missed.length) log(`ℹ ${T('Panele yer kalmayan çağrılar')}: ${missed.map((c) => A.fmt(c.s)).join(', ')}`);
    if (!spots.length) return T(missed.length ? 'Çağrı bulundu ama panele yer kalmadı.' : 'Çağrıların hepsinde panel zaten var.');
    // kanal bagli degilse is hata sayilmaz: ne yapilacagi soylenir
    if (!st.subSettings().name) return T('Çağrı bulundu ama kanal adı yok: Kanal sekmesinden kanalını bağla.');
    for (const s of spots) {
      if (A.isCancelled()) throw new Error(T('İptal edildi.'));
      $('info').textContent = T('Abone paneli hazırlanıyor');
      const p = await st.makePanel(s.clicks);
      await A.holdSeq();
      const r = String(await A.evalJSXTimeout('toolPlace(' + JSON.stringify({ seqId: info.seqId, path: p.path, kind: 'video', dur: p.dur, at: s.at }) + ')', 120000));
      if (r.indexOf('OK') !== 0) throw new Error(r.split('|').slice(1).join('|') || r);
    }
    log(`✔ ${T('Konuşmadaki çağrılara abone paneli eklendi')}: ${spots.map((s) => A.fmt(s.at)).join(', ')}`);
    return `${spots.length} ${T('abone paneli')}`;
  }

  const btn = $('s_calls');
  if (btn) btn.onclick = () => A.sourceJob((f) => addCallPanels(f), 's_stat', null, T('Abone paneli'));
  window.ACCALLS = { addCallPanels };
})();
