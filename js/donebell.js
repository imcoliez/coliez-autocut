// Her is bitince calan ses: kesim, altyazi, sansur, Shorts, kapak, aciklama... Panelin "mesgul" bayragini izler,
// boylece yeni eklenen is de kendiliginden ses calar. Zincirleme islerde (analiz + kesim, "Hepsini yap") yalnizca en sonda bir kez.
(function (root) {
  const REST_MS = 600;   // bu kadar bosta kalinca is gercekten bitti sayilir (ust uste adimlar arasinda calmaz)
  function make(play) {
    let start = 0, end = 0, rang = 0, ok = null, mute = false;
    const clear = () => { start = end = 0; ok = null; mute = false; };
    return {
      // held: daha buyuk bir isin parcasi suruyor. bad: durum satiri olmayan isin son sozu uyari mi
      tick(busy, now, held, bad) {
        if (busy) { if (!start) start = now; end = 0; return; }
        if (!start) return;
        if (!end) end = now;
        if (held || now - end < REST_MS) return;
        const silent = mute || rang >= start, good = ok === null ? !bad : ok;
        clear();
        if (!silent) play(good);
      },
      begin(now, quiet) { if (!start) start = now; end = 0; ok = null; mute = !!quiet; },
      result(good) { ok = !!good; },
      rang(now) { rang = now; }   // is kendi sesini caldi (kesim penceresi, Hepsini yap): ikinci kez calinmaz
    };
  }
  const api = { make, REST_MS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ACBELL = api;
})(typeof window !== 'undefined' ? window : globalThis);
