/* Figurun gunluk hayati: calisir, ara sira cay molasi verir ya da gerinir, uzun sure dokunulmazsa uyur, fareyi gorunce uyanir.
   Panelde bir is surerken mola da uyku da yoktur. Karar (mode) ayri: tests/mascotlife.test.js */
/* global window, document, module */
(function (root) {
  'use strict';
  const SLEEP_MS = 180000, WARN_MS = 140000, BREAK_EVERY = 80000, TEA_MS = 10000, STRETCH_MS = 2400, JOY_MS = 15000, TICK_MS = 1000;
  // Molalar sirayla: cay, gerinme, keyif (cay + sigara), gerinme
  const BREAKS = ['molada', 'gerinme', 'keyif', 'gerinme'], LASTS = { molada: TEA_MS, gerinme: STRETCH_MS, keyif: JOY_MS };
  const kind = (count) => BREAKS[count % BREAKS.length];
  // idle: son dokunustan beri; since: son moladan beri (ms)
  function mode(idle, since, count, busy) {
    if (busy) return '';
    if (idle >= SLEEP_MS) return 'uykuda';
    return since >= BREAK_EVERY && !over(since, count) ? kind(count) : '';
  }
  const over = (since, count) => since >= BREAK_EVERY + LASTS[kind(count)];
  const api = { mode, over, kind, SLEEP_MS, BREAK_EVERY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root.document || !root.ACF) return;

  const { isBusy } = root.ACF, SAY = {
    molada: ['Çay almaya gidiyorum, sen de ister misin?', 'Bir çay molası, hemen dönüyorum!', 'Çay demlenmiş, kaçmaz bu!', 'İki yudum alıp geliyorum.', 'Çaysız kurgu olmaz!', 'Tavşan kanı, tam kıvamında!', 'Şekersiz içiyorum, formumu koruyorum.', 'Bu bardak senin izlenmelerine!'],
    gerinme: ['Oh, belim açıldı!', 'Biraz esneyeyim.', 'Sen de bir gerin, iyi gelir.', 'Kollar yukarı!', 'Bütün gün ekran başındayız be!', 'Omuzlarım tutulmuş.'],
    uyari: ['Bak uyuyacağım, gel artık!', 'Orada mısın? Gözlerim kapanıyor.', 'Bir şey yapmazsak uyurum ben.', 'Esniyorum, haberin olsun.', 'Beni unuttun galiba?', 'Alo? Ses, ses, deneme!', 'Son kez soruyorum, geliyor musun?', 'Yastığımı hazırladım, ona göre.'],
    uykuda: ['Ben biraz kestiriyorum.', 'İyi uykular bana.', 'Beş dakika, söz.', 'Gelince dürt beni.', 'Işığı kapatır mısın?'],
    woke: ['Uyumuyordum ki!', 'Geri döndün!', 'Gözlerimi dinlendiriyordum!', 'Rüyamda abone yağıyordu!', 'Nerede kalmıştık?', 'Günaydın, hazırım!', 'Özletme kendini bu kadar!', 'Horlamadım, değil mi?'],
    busy: ['İş bende, sen keyfine bak.', 'Harıl harıl çalışıyorum!', 'Az kaldı, elim hızlıdır.', 'Bu iş bitsin, çay benden.', 'Sen bir kahve al, ben hallederim.', 'Bunu izleyenler çok sevecek!', 'Ter bastı ama değecek!'],
    keyif: ['Keyif molası, dokunma bana!', 'Çay, manzara, bir de ben...', 'Beş dakika keyif, sonra kurguya devam.', 'Bu keyfi hak ettim!', 'Şöyle bir arkama yaslanayım.'],
    sohbet: ['Bugün nasılsın, keyifler yerinde mi?', 'Burada olman iyi oldu, sıkılıyordum.', 'Çok ciddi duruyorsun, bir gül bakayım!', 'Su içtin mi bugün?', 'Beni tutup sallayabilirsin, alışığım.', 'En sevdiğin oyun ne, anlatsana.', 'Şu imlecin de hiç yerinde durmuyor.', 'Kurgu sabır işi ama sende var o sabır.', 'Kayıt tuşuna basmayı unutma, bir kere olmuştu da...', 'Kulaklığım yakışmış mı?', 'Projeyi kaydettin mi? Ben söyleyeyim de.', 'Sessizlikleri kesmek en sevdiğim iş.',
      'Bugün çok yakışıklı kesimler yaptık.', 'Bana bir isim taktın mı içinden?', 'Zaman çizelgesi benim oyun parkım.', 'Aklına bir şey takılırsa bana yaz, buradayım.', 'Sıkıldıysan beni bir fırlat, eğleniriz.', 'Bir gün benim de kanalım olacak!', 'Şu an tam bir ekip gibiyiz.', 'İlk on saniye çok önemli, orayı güzel yapalım.', 'İzleyen yorum yazsın istiyorsan ona soru sor.', 'Uzun sessizlik izleyiciyi kaçırır, ben de keserim.', 'Kapağı telefonda küçücükken de okunuyor mu, bir bak.', 'Aynı gün, aynı saat... İzleyici alışır, gelir.', 'Başlık merak uyandırsın ama yalan söylemesin.', 'En güzel anı başa koy, gerisi gelir.', 'Yavaş yavaş büyür kanal, acele yok.', 'Bugün izleyen bir kişi bile çok kıymetli.', 'Arkana yaslan, sırtın ağrımasın.', 'Pencereyi aç biraz, hava girsin.', 'Yirmi dakikada bir uzağa bak, gözüne iyi gelir.', 'Bir şarkı mırıldanasım var ama telif yeriz.', 'Kolumdaki oyun kolu beni bırakmıyor.', 'Bir el daha atarız, sonra kurgu. Tamam mı?', 'Dün gece rüyamda sonsuz render gördüm, korkunçtu.', 'Ben hiç ara vermeden çalışırım. Çay hariç.', 'Bana bakma öyle, utanıyorum.', 'Ne kadar da hızlı tıklıyorsun!', 'Seninle çalışmak güzel.', 'Bir kahkaha atsana, videoya koyarız.', 'Kısa mola, uzun ömür.', 'Bence bu video güzel olacak.'],
    sekme_home: ['Hepsini yap düğmesine bas, gerisini bana bırak.', 'Buradan bütün işi tek tuşla hallederim.'],
    sekme_cut: ['Kesmeye hazırım, makasım keskin!', 'Fısıltına bile dokunmam, söz.'],
    sekme_subs: ['Her kelimeni dikkatle dinliyorum.', 'Yanlış duyduğum kelimeyi sözlüğe ekle, unutmam.'],
    sekme_shorts: ['Beğendiğin kapağa tıkla, tarzını öğreneyim.', 'Bir Shorts bazen bütün kanalı uçurur.'],
    sekme_pub: ['Açıklamayı ben yazarım, sen keyfine bak.', 'Bölüm eklersen izleyen aradığını bulur.'],
    sekme_chan: ['Sayılar güzel ama asıl önemlisi sensin.', 'En çok izlenen videona bak, bir ipucu var orada.'],
    sekme_tools: ['Burada işini kolaylaştıracak çok şey var.', 'Aletlerim tertemiz, hepsi hazır.'],
    sekme_set: ['Ayarları kurcalıyorsun, bana dokunma ama!', 'Sesimi kısacaksan söyle, alınmam.'],
    sabah: ['Günaydın! Bugün güzel bir video çıkaralım.', 'Kahvaltı ettin mi?', 'Erken kalkan çok izlenir!'],
    aksam: ['Akşam oldu, çayı koydun mu?', 'Bugün epey yorulduk ama güzeldi.', 'Akşam kurgusu en keyiflisi.'],
    gece: ['Saat geç oldu, gözlerini dinlendir biraz.', 'Gece kuşu musun sen de?', 'Herkes uyudu, bir biz kaldık.'],
  }, OFFERS = [
    ['Bu videoya başlık düşündün mü? Bana sor!', 'Bu videoya başlık öner'], ['Kapak yapalım mı? Tıkla, hazırlayayım.', '10 kapak yap'], ['Buradan güzel Shorts çıkar bence, bakalım mı?', '5 Shorts çıkar'],
    ['Kanalına bir göz atayım mı?', 'Kanalıma bakıp fikir ver'], ['Yeni video fikri lazımsa bana tıkla!', 'Yeni video fikri araştır'],
  ], TALK_EVERY = 45000, STIR_MS = 2500, FIRST_CHAT = 12000, CHAT_MIN = 14000, CHAT_MORE = 16000, OFFER_ODDS = 0.15, BIG_ODDS = 0.65, HOUR_ODDS = 0.12, TAB_ODDS = 0.25, QUIET_KEY = 'coliez_figur_sus';
  const now = () => root.performance.now();
  let nextChat = now() + FIRST_CHAT, stirred = 0, warned = false, spoke = now(), touched = now(), rested = now(), count = 0, was = '', logo = null, held = false;
  // Ust logo sayfaya acik cizim olarak konur: resim (img) olarak kalirsa cay ve uyku parcalari acilip kapanamaz
  function liveLogo() {
    const img = document.querySelector('h1 img.logo'), text = root.require('fs').readFileSync(root.ACF.extDir() + '/img/logo.svg', 'utf8');
    const svg = new root.DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
    if (svg.nodeName !== 'svg') return;
    svg.setAttribute('class', 'logo'); svg.setAttribute('aria-hidden', 'true');
    img.replaceWith(document.importNode(svg, true)); logo = true;
    const live = document.querySelector('h1 svg.logo');
    live.addEventListener('click', () => root.ACMASCOT.say(live, root.ACMASCOT.poked()));
  }
  try { liveLogo(); } catch (e) { root.ACF.log('ℹ logo: ' + e.message); }   // olmazsa resim olarak kalir
  const quiet = () => localStorage.getItem(QUIET_KEY) === '1';
  const hourly = (h) => (h >= 5 && h < 11 ? 'sabah' : h >= 18 && h < 23 ? 'aksam' : h >= 23 || h < 5 ? 'gece' : 'sohbet');
  // Tiklanmadan da arada laf atar; tekliflerin balonuna tiklaninca istek sohbet kutusuna yazilir, gondermek kisiye kalir
  function chatter() {
    nextChat = now() + CHAT_MIN + Math.random() * CHAT_MORE;
    if (Math.random() >= OFFER_ODDS || !root.ACBOT) {
      const x = Math.random(), tab = document.querySelector('.tab.on'), own = tab && 'sekme_' + tab.dataset.tab;
      return talk(x < HOUR_ODDS ? hourly(new Date().getHours()) : x < HOUR_ODDS + TAB_ODDS && SAY[own] && document.getElementById('bot').style.display === 'none' ? own : 'sohbet');
    }
    const line = root.ACMASCOT.pick(OFFERS.map((x) => x[0])), want = OFFERS.find((x) => x[0] === line)[1];
    talk('', line, () => { const box = document.getElementById('bot_text'); root.ACBOT.show(true); box.value = root.ACF.T(want); box.dispatchEvent(new Event('input')); box.focus(); });
  }
  // Laf bazen sohbetteki buyuk figurden, bazen ustteki logodan gelir (sohbet kapaliysa hep logodan)
  function talk(kind, line, go) {
    const M = root.ACMASCOT, shown = Array.from(document.querySelectorAll('svg.mk.play')).filter((x) => x.getBoundingClientRect().width > 40)[0], big = kind === 'woke' || Math.random() < BIG_ODDS ? shown : null, s = big || document.querySelector('h1 .logo');
    if (!M || !s || quiet()) return;
    spoke = now();
    if (kind === 'woke' && big) M.cheer(big, M.pick(SAY.woke)); else M.say(s, line || M.pick(SAY[kind]), go);
  }
  function show(next) {
    if (next === was) return;
    if (next) talk(next);
    const cls = (m) => (m === 'keyif' ? ['molada', 'keyifte'] : m ? [m] : []);
    document.body.classList.remove(...cls(was)); document.body.classList.add(...cls(next));
    was = next;
  }
  function tick() {
    const t = now(), busy = isBusy() || (root.ACBOT && root.ACBOT.running && root.ACBOT.running());
    if (busy) { touched = rested = t; if (t - spoke > TALK_EVERY) talk('busy'); }
    if (!warned && t - touched > WARN_MS && !was) { warned = true; talk('uyari'); }
    if (held) return;
    if (over(t - rested, count)) { rested = t; count++; }
    if (!busy && !was && t > nextChat && !document.querySelector('.mk-say,.mk.fly')) chatter();
    show(mode(t - touched, t - rested, count, busy));
  }
  function wake() { touched = rested = now(); held = warned = false; stirred = 0; show(''); }
  function touch(e) {
    if (was !== 'uykuda') { touched = now(); held = warned = false; return; }
    if (e.target && e.target.closest && e.target.closest('svg.mk.play')) return;   // uyurken tutulursa / durtulurse lafi js/mascotplay.js soyler
    if (e.type === 'mousemove') {   // fareyi gorunce hemen firlamaz: uyurken tutmaya vakit kalir
      if (!stirred) stirred = now();
      if (now() - stirred < STIR_MS) return;
    }
    wake(); talk('woke');
  }
  ['mousemove', 'mousedown', 'keydown', 'wheel'].forEach((k) => document.addEventListener(k, touch, { capture: true, passive: true }));
  setInterval(() => { if (!document.hidden) tick(); }, TICK_MS);
  const sw = document.getElementById('mk_talk');
  if (sw) { sw.checked = !quiet(); sw.addEventListener('change', () => localStorage.setItem(QUIET_KEY, sw.checked ? '0' : '1')); }
  root.ACLIFE = { quiet, wake, chatter, set(x) { held = true; show(x); }, hasLogo: () => !!logo };
})(typeof window !== 'undefined' ? window : globalThis);
