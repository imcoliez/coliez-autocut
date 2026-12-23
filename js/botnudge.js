/* Chat Coliez'in kendiliginden yazdigi mesajlar: bir is bitince sonucu ve siradaki adimi, gunun ilk acilisinda kanaldan haberi yazar.
   Yapay zeka calistirmaz (aninda ve internetsiz); Ayarlar'daki "arada kendiliginden konussun" kapaliysa susar. */
/* global window, document, module */
(function (root) {
  'use strict';
  const DAY = 86400, AVG_OF = 10, GOOD = 1.2, WEAK = 0.6, GAP_DAYS = 5, FIRST_MS = 25000;
  const DO = { baslik: 'Bu videoya başlık öner', kapak: '10 kapak yap', shorts: '5 Shorts çıkar', fikir: 'Yeni video fikri araştır', kanal: 'Kanalıma bakıp fikir ver' };
  const DONE = {
    kesim: { t: ['Kesim bitti, eline sağlık! Sırada ne var?', 'Kesimi tamamladım. Hazır elim değmişken gerisini de yapayım mı?', 'Boşlukları attım, video toparlandı. Devam edelim mi?'], o: ['baslik', 'kapak', 'shorts'] },
    hepsi: { t: ['Hepsi bitti! Bir göz at, beğenmediğin yer olursa bana yaz, düzeltelim.', 'Bütün adımları tamamladım. Videoya bir başlık da bulalım mı?'], o: ['baslik', 'kapak'] },
    kapak: { t: ['Kapakların hazır! Beğendiğine tıkla; değiştirmek istediğin bir şey varsa buraya yazman yeter.', 'Kapakları çizdim. Hangisini seçersen sonrakileri de o tarzda yaparım.'], o: ['baslik', 'shorts'] },
    shorts: { t: ['Shorts\'ların hazır! Üstüne gelince oynuyor, bir bak istersen.', 'Shorts\'ları çıkardım. Uzun videonun kapağını da yapalım mı?'], o: ['kapak', 'baslik'] },
  };
  const NEWS = {
    good: 'Güzel haber! "{V}" ortalamanın üstünde gidiyor: {N} izlenme, son videolarının ortalaması {A}. Bu tarzdan bir tane daha çekelim mi?',
    weak: '"{V}" şimdilik {N} izlenmede, son videolarının ortalaması {A}. İstersen kanalına bakıp neyi değiştirebileceğimizi konuşalım.',
    gap: 'Son uzun videonun üstünden {D} gün geçmiş. Sıradaki için birlikte fikir bakalım mı?',
    hello: 'Hoş geldin! Son videon "{V}" {N} izlenmeye ulaşmış. Bugün ne yapıyoruz?',
  };
  // Kanalin kayitli sayilarindan gunun haberi. now: saniye
  function news(stats, now) {
    const long = (stats && stats.uzun) || [], last = long[0];
    if (!last || !last.t || last.izlenme == null) return null;
    const old = long.slice(1, AVG_OF + 1).filter((v) => v.izlenme != null), avg = old.length ? Math.round(old.reduce((n, v) => n + v.izlenme, 0) / old.length) : 0;
    const days = Math.floor((now - last.t) / DAY), fill = { V: last.baslik, N: last.izlenme, A: avg, D: days };
    if (days >= GAP_DAYS) return { key: 'gap', fill, offers: ['fikir', 'kanal'] };
    if (avg && last.izlenme >= avg * GOOD) return { key: 'good', fill, offers: ['fikir', 'kanal'] };
    if (avg && days >= 2 && last.izlenme < avg * WEAK) return { key: 'weak', fill, offers: ['kanal', 'fikir'] };
    return { key: 'hello', fill, offers: ['fikir', 'kanal'] };
  }
  const put = (text, fill) => text.replace(/\{([VNAD])\}/g, (m, k) => String(fill[k]));
  const api = { news, put, NEWS, DONE, DO };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root.document || !root.ACF || !root.ACBOT) return;

  const A = root.ACF, T = A.T, DAY_KEY = 'coliez_figur_gun';
  const quiet = () => !!root.ACLIFE && root.ACLIFE.quiet();
  const write = (text, offers) => root.ACBOT.note(text, offers.map((k) => T(DO[k])));
  function done(kind) {
    const d = DONE[kind];
    if (!d || quiet() || root.ACBOT.running()) return;   // is sohbetten baslatildiysa sonucu orada zaten yazar
    if (kind !== 'hepsi' && document.body.classList.contains('allrun')) return;
    write(T(root.ACMASCOT ? root.ACMASCOT.pick(d.t) : d.t[0]), d.o);
  }
  function morning(force) {
    const today = new Date().toDateString();
    if (!force && (quiet() || A.isBusy() || root.ACBOT.running() || localStorage.getItem(DAY_KEY) === today)) return;
    let stats = null;
    try { stats = JSON.parse(root.require('fs').readFileSync(root.require('path').join(root.ACSTUDIO.channelDir, 'istatistik.json'), 'utf8')); } catch (e) { return; }   // kanal bagli degil
    const n = news(stats, Date.now() / 1000);
    if (!n) return;
    localStorage.setItem(DAY_KEY, today);
    write(put(T(NEWS[n.key]), n.fill), n.offers);
  }
  setTimeout(morning, FIRST_MS);
  root.ACNUDGE = { done, morning };
})(typeof window !== 'undefined' ? window : globalThis);
