/* Figurun gunluk hayati: calisir, ara sira cay molasi verir ya da gerinir, uzun sure dokunulmazsa uyur, fareyi gorunce uyanir.
   Panelde bir is surerken mola da uyku da yoktur. Karar (mode) ayri: tests/mascotlife.test.js */
/* global window, document, module */
(function (root) {
  'use strict';
  const SLEEP_MS = 360000, WARN_MS = 320000, BREAK_EVERY = 11000, TEA_MS = 10000, STRETCH_MS = 2400, JOY_MS = 15000, TICK_MS = 1000;
  // Haller sirayla gelir (keyif: cay + sigara); aralarinda hep bir telefon ve bir olay (js/mascotevents.js) vardir
  const BREAKS = [].concat(...['molada', 'oyun', 'keyif', 'gerinme', 'molada', 'doner', 'keyif', 'muzik', 'molada', 'hapsir', 'keyif', 'dans'].map((b) => [b, 'telefon', 'olay']));
  const LASTS = { molada: TEA_MS, gerinme: STRETCH_MS, keyif: JOY_MS, oyun: 14000, doner: 13000, muzik: 12000, telefon: 90000, olay: 90000, hapsir: 3200, dans: 8000 };
  const kind = (count) => BREAKS[count % BREAKS.length];
  // idle: son dokunustan beri; since: son moladan beri (ms)
  function mode(idle, since, count, busy) {
    if (busy) return '';
    if (idle >= SLEEP_MS) return 'uykuda';
    return since >= BREAK_EVERY && !over(since, count) ? kind(count) : '';
  }
  const over = (since, count) => since >= BREAK_EVERY + LASTS[kind(count)];
  // Siradaki gorusme: son konusulanlar (recent, en yenisi sonda) listenin ucte ikisi donene kadar yeniden gelmez
  const memory = (total) => Math.floor(total * 2 / 3);
  function nextCall(recent, total, rnd) {
    const old = recent.slice(-memory(total)), fresh = Array.from({ length: total }, (x, i) => i).filter((i) => !old.includes(i));
    const i = fresh[Math.min(fresh.length - 1, Math.floor(rnd * fresh.length))];
    return { i, recent: old.concat(i).slice(-memory(total)) };
  }
  // Bir sozden sonrakine kadar gecen sure: once balon okunur, sonra karsi taraf konusur (soru sorulduysa biraz daha uzun)
  const PAUSE = 700, PAUSE_ASKED = 1300;
  const wait = (shown, line) => shown + (/\?$/.test(line) ? PAUSE_ASKED : PAUSE);
  const api = { BREAKS, LASTS, mode, over, kind, nextCall, wait, SLEEP_MS, BREAK_EVERY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root.document || !root.ACF) return;

  const EV = root.ACMASCOTEVENTS, { isBusy } = root.ACF, SAY = {
    molada: ['Çay almaya gidiyorum, sen de ister misin?', 'Bir çay molası, hemen dönüyorum!', 'Çay demlenmiş, kaçmaz bu!', 'İki yudum alıp geliyorum.', 'Çaysız kurgu olmaz!', 'Tavşan kanı, tam kıvamında!', 'Şekersiz içiyorum, formumu koruyorum.', 'Bu bardak senin izlenmelerine!'],
    gerinme: ['Oh, belim açıldı!', 'Biraz esneyeyim.', 'Sen de bir gerin, iyi gelir.', 'Kollar yukarı!', 'Bütün gün ekran başındayız be!', 'Omuzlarım tutulmuş.'],
    uyari: ['Bak uyuyacağım, gel artık!', 'Orada mısın? Gözlerim kapanıyor.', 'Bir şey yapmazsak uyurum ben.', 'Esniyorum, haberin olsun.', 'Beni unuttun galiba?', 'Alo? Ses, ses, deneme!', 'Son kez soruyorum, geliyor musun?', 'Yastığımı hazırladım, ona göre.'],
    uykuda: ['Ben biraz kestiriyorum.', 'İyi uykular bana.', 'Beş dakika, söz.', 'Gelince dürt beni.', 'Işığı kapatır mısın?'],
    woke: ['Uyumuyordum ki!', 'Geri döndün!', 'Gözlerimi dinlendiriyordum!', 'Rüyamda abone yağıyordu!', 'Nerede kalmıştık?', 'Günaydın, hazırım!', 'Özletme kendini bu kadar!', 'Horlamadım, değil mi?'],
    is: ['İş bende, sen keyfine bak.', 'Harıl harıl çalışıyorum!', 'Az kaldı, elim hızlıdır.', 'Bu iş bitsin, çay benden.', 'Sen bir kahve al, ben hallederim.', 'Bunu izleyenler çok sevecek!', 'Ter bastı ama değecek!', 'Klavyem ısındı resmen!', 'Parmaklarım uçuyor!', 'Hiç dokunma, tam gaz gidiyorum.'],
    yorgun: ['Yoruldum ama bırakmam!', 'Of, bu iş uzunmuş!', 'Bir çay olsa da içsek...', 'Terledim, bir havlu yok mu?', 'Kolum yoruldu, ötekiyle yazıyorum.', 'Mesaiye kaldık desene.', 'Bitince uzun bir uyku çekeceğim.'],
    azkaldi: ['Az kaldı, bitiriyorum!', 'Son düzlükteyim!', 'Şunu da yapayım, tamamdır!', 'Bitti bitecek, sabret!', 'Ha gayret, son birkaç adım!'],
    kapat: ['Kapatıyorum, iş geldi!', 'Sonra ararım seni, işim çıktı!', 'Usta, dürümü beklet, işe dönüyorum!'],
    bitti: ['Bitti! Oh be!', 'Tamamdır, eserime bak!', 'İş tamam, çay benden!', 'Alnımın teriyle bitirdim!'],
    keyif: ['Keyif molası, dokunma bana!', 'Çay, manzara, bir de ben...', 'Beş dakika keyif, sonra kurguya devam.', 'Bu keyfi hak ettim!', 'Şöyle bir arkama yaslanayım.'],
    sohbet: ['Bugün nasılsın, keyifler yerinde mi?', 'Burada olman iyi oldu, sıkılıyordum.', 'Çok ciddi duruyorsun, bir gül bakayım!', 'Su içtin mi bugün?', 'Beni tutup sallayabilirsin, alışığım.', 'En sevdiğin oyun ne, anlatsana.', 'Şu imlecin de hiç yerinde durmuyor.', 'Kurgu sabır işi ama sende var o sabır.', 'Kayıt tuşuna basmayı unutma, bir kere olmuştu da...', 'Kulaklığım yakışmış mı?', 'Projeyi kaydettin mi? Ben söyleyeyim de.', 'Sessizlikleri kesmek en sevdiğim iş.',
      'Bugün çok yakışıklı kesimler yaptık.', 'Bana bir isim taktın mı içinden?', 'Zaman çizelgesi benim oyun parkım.', 'Aklına bir şey takılırsa bana yaz, buradayım.', 'Sıkıldıysan beni bir fırlat, eğleniriz.', 'Bir gün benim de kanalım olacak!', 'Şu an tam bir ekip gibiyiz.', 'İlk on saniye çok önemli, orayı güzel yapalım.', 'İzleyen yorum yazsın istiyorsan ona soru sor.', 'Uzun sessizlik izleyiciyi kaçırır, ben de keserim.', 'Kapağı telefonda küçücükken de okunuyor mu, bir bak.', 'Aynı gün, aynı saat... İzleyici alışır, gelir.', 'Başlık merak uyandırsın ama yalan söylemesin.', 'En güzel anı başa koy, gerisi gelir.', 'Yavaş yavaş büyür kanal, acele yok.', 'Bugün izleyen bir kişi bile çok kıymetli.', 'Arkana yaslan, sırtın ağrımasın.', 'Pencereyi aç biraz, hava girsin.', 'Yirmi dakikada bir uzağa bak, gözüne iyi gelir.', 'Bir şarkı mırıldanasım var ama telif yeriz.', 'Kolumdaki oyun kolu beni bırakmıyor.', 'Bir el daha atarız, sonra kurgu. Tamam mı?', 'Dün gece rüyamda sonsuz render gördüm, korkunçtu.', 'Ben hiç ara vermeden çalışırım. Çay hariç.', 'Bana bakma öyle, utanıyorum.', 'Ne kadar da hızlı tıklıyorsun!', 'Seninle çalışmak güzel.', 'Bir kahkaha atsana, videoya koyarız.', 'Kısa mola, uzun ömür.', 'Bence bu video güzel olacak.',
      'Aklım dönerde kaldı, ne yalan söyleyeyim.', 'Telefonum hiç susmuyor, ünlü oldum galiba.', 'Bir ara annemi aramam lazım, kızmıştır.', 'Dönerci beni sesimden tanıyor artık.', 'Soslu parmakla klavyeye dokunma sakın!', 'Komşu yine matkap mı çalıştırıyor?', 'Kargom hâlâ gelmedi, sinirliyim.', 'Ayran mı, çay mı? Zor soru.', 'Şu köşede bir saksı olsa ne güzel olurdu.', 'Bugün kaç kere geri al dedik?', 'Bir kesim daha yapsak rahatlarım.', 'Fare imlecinle göz göze geldik az önce.', 'Bana maaş yerine çay veriyorlar.', 'Dün bir klip kaybettim, koltuğun altından çıktı.', 'Kulaklığımın teki döner kokuyor.', 'Ben küçükken bir pikseldim.', 'Bu panelin kirası da arttı.', 'Sen konuş, ben dinlerim, kulaklığım açık.'],
    oyun: ['Bir el atıp geliyorum!', 'Solda biri var, solda!', 'Aldım onu!', 'Lag vardı, sayılmaz!', 'Son bir el, söz!', 'Kazandık be!', 'Can basın bana!',
      'Arkamı kolla, geliyorum!', 'Kolun pili bitti, yemin ederim!', 'Bu bölümü geçen yok zaten!'],
    doner: ['Döner geldi, beş dakika yokum!', 'Bol soslu, acılı, oh!', 'Bir ısırık ister misin?', 'Ağzım dolu, sonra konuşalım.', 'Turşusu da tam yerinde!', 'Aç karnına kurgu olmaz.',
      'Usta sosu hiç esirgememiş!', 'Yarısını sana ayırdım... Şaka, bitti!', 'Bu dürüme ödül verilir!', 'Lavaşın kenarı en güzel yeri.'],
    muzik: ['Bu şarkı çok iyi!', 'Sesi biraz açıyorum.', 'Ritmi yakaladım!', 'Kafam kendi kendine sallanıyor.'],
    hapsir: ['Ha... ha... hapşu!', 'Hapşu! Çok yaşa demek yok mu?', 'Hapşu! Toz almışsın buraları.'],
    dans: ['Dans zamanı!', 'Bak bu hareketi yeni öğrendim!', 'Sen de kalk, iki sallan!', 'Abone gelsin, halay çekelim!'],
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
  ], TALK_EVERY = 8000, WORK_TALK = 5500, WORK_ODDS = 0.6, TIRED_MS = 90000, NEARLY = 0.8, STIR_MS = 2500, FIRST_CHAT = 6000, CHAT_MIN = 4000, CHAT_MORE = 4000, OFFER_ODDS = 0.15, HOUR_ODDS = 0.12, TAB_ODDS = 0.25, QUIET_KEY = 'coliez_figur_sus', CALLS_KEY = 'coliez_figur_aramalar', EVENTS_KEY = 'coliez_figur_olaylar', MUTE_MS = 2500, STEP_MS = 3600, AWAY_MS = 900000, TABS = 5, TABS_MS = 6000, TABS_REST = 60000;
  // Telefon gorusmeleri: yalnizca onun soyledikleri duyulur, aradaki bosluklarda karsi taraf konusur
  const CALLS = [
    ['Alo, bilgisayarcı mı? Kasa inliyor.', 'Ne sesi mi? Kalkışa geçen uçak sesi!', 'Toz mu almışım? Ömrümde bir kere!', 'İçinden tüy mü çıkar? Kedinindir o!', 'Ne demek yenisini al? Kurgu yarın bitecek!', 'Tamam, bağırmıyorum. Sesim böyle benim!'],
    ['Buyurun, videonun son hâli hazır.', 'Küçük bir şey mi? Söyleyin.', 'Hepsi mi? Hepsi küçük bir şey mi?', 'Müzik neşeli ama hüzünlü mü olsun?', 'Dün beğendiğiniz yer bu, dün!', 'Tabii efendim. Tabii. Derin nefes aldım.'],
    ['Alo, telif birimi mi? Bir itirazım var.', 'Hangi şarkı mı? Kapı gıcırtısı o!', 'Evet, bizim kapı. Beste bana ait!', 'Sahibi Norveçli mi? Kapının mı?', 'O zaman gelsin, menteşeyi de yağlasın!', 'Bekliyorum. Müziğinizi de beğenmedim!'],
    ['Usta, kolay gelsin, dönerci mi orası?', 'Bir buçuk dürüm, eti bol olsun.', 'Yok yok, acılı olsun!', 'Ne demek ekmek bitti?', 'Tamam, lavaşa sar, ona da razıyım.', 'Yanına ayran da koy, köpüklü olsun!'],
    ['Alo usta, ben yine o soslu müşteri.', 'Geçen sefer sos azdı, içim yandı.', 'Ekstra sos beş lira mı? Usta, insaf!', 'Ben o dürümü canlı yayında övdüm.', 'Hah, şöyle! Sen adamsın usta.', 'İki dakikaya kapıdayım!'],
    ['Alo, siparişim nerede kaldı usta?', 'Yolda mı? Bir saattir yolda!', 'Kurye hangi yoldan geliyor, Ankara mı?', 'Kapının önünde mi? Zil çalmadı ki.', 'Ha, kulaklık takılıydı bende...', 'Kusura bakma usta, döner soğumadan kapatıyorum!'],
    ['Usta, toplu sipariş vereceğim.', 'Kaç kişi miyiz? Bir kişiyim.', 'Beş dürüm. Evet, hepsi bana.', 'Yargılama usta, uzun video kurguluyoruz.', 'Turşuyu da kolinin içine at.', 'Sağ ol usta, bereketli olsun!'],
    ['Alo, pideci mi? Bir döner alacaktım.', 'Döner yok mu? E, tabelada resmi var!', 'Sadece resim için mi koydunuz yani?', 'Ben de kapağa olmayan şey koymam usta.', 'Peki, bir kaşarlı pide yap o zaman.', 'Tabelayı da bir ara düzeltelim!'],
    ['Efendim anneciğim?', 'Yedim anne, yedim. Döner yedim.', 'Sebze sayılır, içinde marul vardı.', 'Yok, terliksiz gezmiyorum.', 'Anne, benim ayağım yok ki!', 'Tamam, hırkamı da giyerim. Öptüm!'],
    ['Anne, şu an çalışıyorum ama.', 'Ne işi mi? Video kurguluyoruz ya.', 'Hayır, bilgisayarı ben bozmadım!', 'Yazıcı mı? Kapatıp açtın mı?', 'Bak, düzeldi işte. Rica ederim!', 'Teyzeme de selam söyle, kapatıyorum!'],
    ['Buyurun, hangi kargo?', 'Evde yok diye not mu bıraktınız?', 'Ben bu panelden hiç çıkmam ki!', 'Şubeye mi geleyim? Nasıl geleyim?', 'Sağ üstten dönünce ilk düğmeyim ben.', 'Tamam, komşuya bırakmayın, bekliyorum!'],
    ['Alo, kargom üç gündür dağıtımda.', 'Nereye dağıttınız, parça parça mı?', 'İçinde ne mi var? Bir çay bardağı.', 'Şu an ses geliyor mu kutudan?', 'Şıngır şıngır mı? Eyvah...', 'Neyse, kaşığı sağlamdır. Getirin!'],
    ['Alo? Oyuna mı? Hemen şimdi mi?', 'Bir işim var, beş dakikaya geliyorum.', 'Hayır, geçen sefer ben kaybettirmedim!', 'Kolum takıldı, o yüzden düştüm.', 'Tamam, kaleci ben olurum.', 'Lobiyi kur, çayı alıp geliyorum!'],
    ['Kanka, sesin robot gibi geliyor.', 'Ha, robot olan ben miyim?', 'Olur mu, ben safkan maskotum!', 'Akşam turnuva mı var? Ödül ne?', 'Bir tepsi baklava mı? Yaz beni!', 'Antrenmana başladım bile, görüşürüz!'],
    ['Buyurun, Mehmet Bey mi? Yok burada.', 'Yanlış numara abi, burası kurgu paneli.', 'Kombi mi? Ben kombi tamir edemem.', 'Peki, kapatıp açmayı denediniz mi?', 'Çalıştı mı? Yok canım, ne demek!', 'Ücret istemem, bir dua yeter!'],
    ['Alo? Düğün salonu değil burası.', 'Dört yüz kişilik yerimiz yok, teyze.', 'En fazla üç video kanalı sığar.', 'Halay mı? Halayı severim tabii.', 'Davetiyeyi gönder o zaman, gelirim!', 'Hayırlı olsun, gelini öpün benden!'],
    ['Merhaba komşu, buyur.', 'Matkap mı? Yok, o benim klavyem.', 'Bu saatte mi? Video yetişecek ama...', 'Tamam, tuşlara yavaş basarım.', 'Aşure mi yaptın? Hemen geliyorum!', 'Kaşığım hazır, kapıyı aç!'],
    ['Komşu, wifi şifresi mi soruyorsun?', 'Kendi internetin nerede kaldı?', 'Bitti mi? İnternet biter mi hiç?', 'Şifre uzun, kalem kâğıt al.', 'Büyük harfle döner, küçük harfle ayran.', 'Şaka yaptım, bir tabak kısıra anlaşırız!'],
    ['Alo? Banka robotu mu? Merhaba meslektaş!', 'Bire basıyorum. Bastım.', 'Yine mi ana menü?', 'Müşteri temsilcisi. Tem-sil-ci!', 'Hayır, kredi istemiyorum, çay istiyorum.', 'Ben kapatıyorum, sen müziğe devam et!'],
    ['Tebrikler, hediye mi kazandım?', 'Çekilişe katılmadım ki ben.', 'Kart numaram mı? Oyun kartım var, olur mu?', 'Şifremi annem bile bilmiyor, sana mı diyeyim?', 'Alo? Aa, kapattı.', 'Dolandırıcıya bak, bana sökmez!'],
    ['Alo, internet servisi mi? Hızım düştü.', 'Modemi kapatıp açtım, evet.', 'Üç kere açtım, ışığı bana göz kırpıyor.', 'Kabloya mı bakayım? Hangi kabloya?', 'Ha, fiş takılı değilmiş...', 'Bu konuşma kaydedilmesin, olur mu?'],
    ['Yeni paket mi? Dinliyorum.', 'Yüz kat hızlı ama iki kat pahalı mı?', 'Taahhüt kaç ay? Yirmi dört mü?', 'Ben yirmi dört dakika plan yapamıyorum.', 'Yanında döner veriyor musunuz peki?', 'O zaman ben mevcut paketimle mutluyum!'],
    ['Alo, berber mi? Saç kestireceğim.', 'Kesim işini ben de yapıyorum gerçi.', 'Yanlardan biraz sessizlik alalım.', 'Kulaklık çıkmıyor, çevresinden kes.', 'Saçım yok mu? Kim söyledi onu?', 'Tamam, yalnızca çay içmeye gelirim!'],
    ['Doktor Bey, müsait misiniz?', 'Çok çalışınca başım dönüyor.', 'Evet, biri beni tutup sallıyor.', 'Günde kaç çay mı? Saymadım, on üç.', 'Azaltmak mı? On ikiye inerim.', 'Tamam, dinleniyorum. Bir render boyunca!'],
    ['Taksi durağı mı? Bir araba lazım.', 'Nereden mi? Kesim sekmesinden.', 'Shorts sekmesine kadar gideceğim.', 'Kısa mesafe mi? Adı üstünde, Shorts!', 'Taksimetreyi açma, tanıdığız.', 'Boş ver, tek tıkla giderim ben!'],
    ['Alo, emlakçı mı? Ev bakıyordum.', 'Şu an üst köşede oturuyorum.', 'Manzara güzel ama biraz dar.', 'Depozito iki izlenme olur mu?', 'Bodrum kat mı? Ben ışık severim.', 'Neyse, ev sahibim iyi, kalayım burada!'],
    ['Abi, çaycı mı? Demlik boşaldı.', 'İki açık, bir demli getir.', 'Kimlere mi? Hepsi bana, sırayla.', 'Şeker koyma, ben zaten tatlıyım.', 'Hesabı patrona yaz, ekrana bakıyor o.', 'Bardakları akşama toplarsın!'],
    ['Usta, araba ne oldu, hazır mı?', 'Ne demek motoru söktük?', 'Ben sadece cam suyu koyun demiştim!', 'Üç vida mı arttı? Nereden arttı?', 'Usta, onlar bir yerin vidası!', 'Ben yürürüm, spor olur!'],
    ['Pizzacı mı? Pardon, elim kaydı.', 'Ben dönerciyi arayacaktım.', 'Yok, küsme, pizzan da güzeldir.', 'Dönerli pizza mı? Ciddi misin?', 'Usta, sen tarihe geçeceksin!', 'Büyük boy yolla, kenarı da sucuklu!'],
    ['Alo, spor salonu mu? Üyeliğim vardı.', 'Evet, ocakta bir kere gelmiştim.', 'Koşu bandına çay koyunca döküldü.', 'Parmak kası çalışıyor musunuz?', 'Klavyede günde on bin adım atıyorum.', 'Tamam, pazartesi başlıyorum. Kesin!'],
    ['Kuzen! Ne haber, hayırdır?', 'Bana da mı bir video yapsana diyorsun?', 'Düğün videosu altı saat mi?', 'Halayı kesemem, dayın bozulur.', 'Takı törenini hızlandırırız.', 'Bir tepsi böreğe anlaştık, yolla!'],
    ['Alo, radyo mu? İstek parçam vardı.', 'Render bitene kadar sürecek bir şey.', 'En uzunu on dakika mı? Yetmez.', 'Bütün editörlere armağan ediyorum.', 'Yayında mıyım? Anne, radyodayım!', 'Hepinize sessizliksiz günler!'],
    ['Alo, hava durumu mu? Yarın nasıl?', 'Parçalı bulutlu mu, yüzde kaç?', 'İzlenme yağar mı peki?', 'Sağanak hâlinde mi? Şemsiye almam!', 'Shorts tarafı da güneşli diyorsun.', 'Harika, kovayı dışarı koyuyorum!'],
    ['Alo, kütüphane mi? Kitabı geciktirdim.', 'Ne kadar mı? İki sene olmuş.', 'Kitabın adı Zamanı Yönetmek.', 'Gülmeyin, daha giriş bölümündeyim.', 'Ceza çayla ödeniyor mu?', 'Anlaştık, bir demlik getiriyorum!'],
    ['Müşteri hizmetleri mi? Fırın bozuldu.', 'Belirtisi mi? Döner dönmüyor.', 'Garanti belgesi mi? Üstünde sos var.', 'Okunuyor canım, biraz kokuyor yalnızca.', 'Usta ne zaman gelir? Sekizle sekiz arası mı?', 'Olsun, sofrayı kuruyorum, bekleriz!'],
    ['Oğlum, uzaylı mısın, sinyal çok uzaktan.', 'Ha, asansördesin, tamam.', 'Kaçıncı katta kaldın?', 'Panik yok, kırmızı düğmeye bas.', 'Kapı açıldı mı? Zaten açık mıymış?', 'Hadi çık da gel, çay soğuyor!'],
    ['Alo, veteriner mi? Kedi klavyeyi sevdi.', 'Hangi tuş mu? En çok boşluğu seviyor.', 'Mama verdim, monitörün önünde yedi.', 'Fare mi? Benim faremi kovalıyor zaten!', 'Tamam, ona ayrı bir klavye alırım.'],
    ['Alo, çiçekçi mi? Bir saksı lazım.', 'Güneş mi? Ekran ışığı olur mu?', 'Haftada bir su, anladım.', 'Konuşmak iyi mi gelir? O iş bende!', 'En çok konuşan çiçeği yollayın!'],
    ['Dedeciğim, nasılsın?', 'Telefonu ters tutuyorsun dede.', 'Hah, şimdi alnını görüyorum.', 'Videonu izledin mi? Hangi düğme mi?', 'Kırmızıya bas dede. Yok, kapatma!', 'Kapattı. Olsun, canı sağ olsun.'],
    ['Halacığım, düğün ne zamandı?', 'Yarın mı? Takım elbisem yok ki!', 'Kulaklıkla gelsem ayıp olur mu?', 'Pasta kaç katlı? Üç mü? Geliyorum.', 'Halayın başını bana ayırın!'],
    ['Alo, terzi mi? Pantolon diktirecektim.', 'Boyum mu? Altmış dört piksel.', 'Paça kısa olsun, bacağım da kısa.', 'Ütü istemez, ben zaten düzüm.', 'Tamam, provaya zıplayarak gelirim!'],
    ['Alo, fırıncı amca, simit kaldı mı?', 'Son bir tane mi? Onu bana sakla!', 'Susamı bol mu? Kalbim hızlandı.', 'Kim aldı? Daha demin vardı!', 'Neyse, poğaçaya da varım.'],
    ['Alo, otobüs firması mı? Bir bilet lütfen.', 'Cam kenarı olsun, manzara severim.', 'Nereye mi? Kapak sekmesine.', 'Bagajım yok, bir bardak çayım var.', 'İkram kek mi? O zaman iki bilet!'],
    ['Alo, anket mi? Kısa sürecekse olur.', 'Mesleğim mi? Maskot ve çay uzmanı.', 'Günde kaç saat ekrana bakıyorum? Yirmi dört.', 'Memnuniyet mi? Ona on veririm.', 'Son soru yedi parça mı? Hat kesiliyor!'],
    ['Alo, müzik kursu mu? Bağlama çalacağım.', 'Tecrübem mi? Masaya vurarak ritim tutarım.', 'Kollarım kısa ama hevesim uzun.', 'İlk ders bedava mı? Hemen yazın!', 'Komşulara haber vereyim bari.'],
    ['Alo, kayıp eşya bürosu mu?', 'Bir ses efekti kaybettim, boing diye.', 'En son zaman çizelgesinde gördüm.', 'Buldunuz mu? Bir daha çalar mısınız?', 'Evet, bu o! Geliyorum almaya!'],
    ['Oo, eski dostum bilgisayar kasası!', 'Fanın yine mi ses yapıyor?', 'Toz mu yuttun? Geçmiş olsun.', 'Pencere aç, biraz serinle.', 'Render gününde görüşürüz, güçlü ol!'],
    ['Alo, sigortacı mı? Çayımı sigortalatacağım.', 'Risk mi? Biri beni sürekli fırlatıyor.', 'Geçen hafta üç bardak döküldü.', 'Kaşık kasko dışında mı? Olmaz öyle!', 'Peki, demliği de ekleyin, anlaştık.'],
  ], ACT_EVERY = 5000, CHATTY = ['oyun', 'doner', 'muzik', 'dans'];
  Object.keys(EV.SAY).forEach((k) => { SAY[k] = (SAY[k] || []).concat(EV.SAY[k]); });
  let call = null;   // suren gorusme: {lines, next (siradaki sozun ani)}
  let run = null;    // suren hikaye: {queue: siradaki haller, act: olayin kalan adimlari, step, next}. Bitmeden baska hale gecilmez
  const now = () => root.performance.now();
  const recentOf = (key) => { try { const v = JSON.parse(localStorage.getItem(key)); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  const remember = (key, list) => { try { localStorage.setItem(key, JSON.stringify(list)); } catch (e) { /* yer yok: yalnizca tekrar edebilir */ } };
  // first: belli bir gorusme isteniyorsa ilk sozu (zincirler)
  function dial(first) {
    const past = recentOf(CALLS_KEY), i = first ? CALLS.findIndex((x) => x[0] === first) : -1;
    const c = i < 0 ? nextCall(past, CALLS.length, Math.random()) : { i, recent: past.filter((x) => x !== i).concat(i) };
    remember(CALLS_KEY, c.recent);
    call = { lines: CALLS[c.i].slice(), next: 0 };
    speak();
  }
  // Siradaki sozu soyler. Donus: gorusme bitti mi (son sozun balonu da kapandiktan sonra)
  function speak() {
    if (now() < call.next) return false;
    const line = call.lines.shift();
    if (line === undefined) { call = null; return true; }
    call.next = now() + wait(talk('', line) || MUTE_MS, line);
    return false;
  }
  const STEPS = ['adim_1', 'adim_2', 'adim_3'];
  function step() {   // olayin siradaki adimi: cizim, yuz ve laf birlikte degisir
    const a = run.act.shift();
    document.body.classList.remove(...STEPS); document.body.classList.add(STEPS[run.step++]);
    root.ACMASCOT.face(a.face);
    const line = root.ACMASCOT.pick(a.say);
    run.next = now() + Math.max(STEP_MS, wait(talk('', line), line));
  }
  // Hikayeyi baslatir: queue'daki haller sirayla oynar ('telefon:<ilk soz>', olay adi ya da olagan hal)
  function begin(queue) { run = { queue: queue.slice(), act: [], step: 0, next: 0 }; advance(); }
  function advance() {
    const item = run.queue.shift(), name = item.split(':')[0];
    run.step = 0; run.act = EV.EVENTS[name] ? EV.EVENTS[name].slice() : [];
    show(name, name === 'telefon' ? item.slice(name.length + 1) : '');
    if (run.act.length) step(); else run.next = now() + (LASTS[name] || 0);
  }
  // Donus: hikaye surmekte mi
  function playing() {
    if (call) { if (!speak()) return true; }
    else {
      if (now() < run.next) return true;
      if (run.act.length) { step(); return true; }
    }
    if (run.queue.length) { advance(); return true; }
    run = null; show('');
    return false;
  }
  let tabs = [], tabsSaid = -TABS_REST, errors = [];
  function tabbed() {   // sekmeler arasinda hizla gezilirse sorar
    const t = now();
    tabs = tabs.concat(t).slice(-TABS);
    if (run || was || t - tabsSaid < TABS_REST || !EV.burst(tabs, t, TABS, TABS_MS)) return;
    tabsSaid = t; tabs = []; talk('sekmeler');
  }
  // Ekranda duran hata yazilari: is bitince yenisi varsa teselli eder
  const shownErrors = () => Array.from(document.querySelectorAll('.jobstat.err,#modal.show .mwarn')).filter((x) => x.id || !/^✔/.test(document.getElementById('mtitle').textContent)).map((x) => x.textContent);
  let began = 0, nextChat = now() + FIRST_CHAT, stirred = 0, warned = false, spoke = now(), touched = now(), rested = now(), count = 0, was = '', logo = null, held = false;
  count = Math.floor(Math.random() * BREAKS.length);   // her acilista baska halden baslar
  // Ust logo sayfaya acik cizim olarak konur: resim (img) olarak kalirsa cay ve uyku parcalari acilip kapanamaz
  const LOGO_FIT = 'translate(27 22) scale(3.16)';   // 64'luk figur cizimini logodaki figurun ustune oturtur
  function liveLogo() {
    const img = document.querySelector('h1 img.logo'), text = root.require('fs').readFileSync(root.ACF.extDir() + '/img/logo.svg', 'utf8');
    const svg = new root.DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
    if (svg.nodeName !== 'svg') return;
    svg.setAttribute('class', 'logo'); svg.setAttribute('aria-hidden', 'true');
    img.replaceWith(document.importNode(svg, true)); logo = true;
    const live = document.querySelector('h1 svg.logo'), hold = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    hold.setAttribute('class', 'lg-esya'); hold.setAttribute('transform', LOGO_FIT); hold.innerHTML = root.ACMASCOT.props(['oyun', 'is']);   // sabit cizimler; kolu logonun kendisinde var
    live.querySelector('.lg-oyna').appendChild(hold);
    live.addEventListener('click', () => root.ACMASCOT.say(live, root.ACMASCOT.poked(live)));
  }
  try { liveLogo(); } catch (e) { root.ACF.log('ℹ logo: ' + e.message); }   // olmazsa resim olarak kalir
  if (root.ACMASCOT) ['mmaskot', 'bmaskot'].forEach((id) => { const seat = document.getElementById(id); if (seat) seat.appendChild(root.ACMASCOT.make(112)); });   // is pencerelerinde calisirken gorunur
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
  // Ekranda buyuk figur varsa hep o konusur, yoksa ustteki kucuk figur
  // Donus: balonun ekranda kalacagi sure (ms; sessizse 0).
  function talk(kind, line, go) {
    const M = root.ACMASCOT, open = document.getElementById('bot').style.display !== 'none', all = Array.from(document.querySelectorAll('svg.mk.play')).filter((x) => { const r = x.getBoundingClientRect(); return r.width > 40 && !x.closest('#bot') === !open && r.bottom > 0 && r.top < root.innerHeight && x.style.visibility !== 'hidden'; }), big = all.find((x) => x.closest('#busy,#modal')) || all[0] || null, s = big || (open ? document.querySelector('.bothead svg.mk') : root.ACF.isBusy() ? null : document.querySelector('h1 .logo'));   // is surerken ustteki logo susar, is penceresindeki konusur;   // sohbet logoyu orter: laf onun basligindaki figurden gelir
    if (!M || !s || quiet()) return 0;
    spoke = now();
    return kind === 'woke' && big ? M.cheer(big, line || M.pick(SAY.woke)) : M.say(s, line || M.pick(SAY[kind]), go);
  }
  function show(next, first) {
    if (next === was && !run) return;
    const cut = !!call && call.lines.length > 0, left = !!EV.EVENTS[was] && next === 'is';   // is geldi: gorusme veda ederek, olay yarim birakilarak biter
    call = null;
    const cls = (m) => (m === 'keyif' ? ['molada', 'keyifte'] : !m ? [] : ['molada', 'gerinme', 'uykuda'].includes(m) ? [m] : ['hal', 'hal_' + m].concat(EV.EVENTS[m] ? 'olay' : []));
    if (EV.EVENTS[was]) { document.body.classList.remove(...STEPS); root.ACMASCOT.face(''); }
    document.body.classList.remove(...cls(was)); document.body.classList.add(...cls(next));
    was = next; root.ACMASCOT.dress(next);
    if (next === 'telefon' && root.ACMASCOT) dial(first); else if (cut) talk('kapat'); else if (left) talk('birak'); else if (next && !EV.EVENTS[next]) talk(next);
  }
  // Is masasi: calisirken arada cayini icer, sigarasi agzindadir; bosalan bardaklar ve izmaritler masada birikir
  const SIP_EVERY = 20000, SIP_MS = 6000, SMOKE_EVERY = 45000, $id = (id) => document.getElementById(id);
  let drawn = '';
  function smoker(t) {
    const past = t - began, teas = Math.floor(past / SIP_EVERY), butts = Math.floor(past / SMOKE_EVERY), key = teas + '/' + butts, T = root.ACF.T;
    document.body.classList.toggle('yudum', past > SIP_EVERY - SIP_MS && (past + SIP_MS) % SIP_EVERY < SIP_MS);
    if (root.ACWORK) root.ACMASCOT.dress('is', root.ACWORK.kind($id('info').textContent, $id('bjob').textContent));
    if (key === drawn || !root.ACMASCOTTEA) return;
    drawn = key;
    document.querySelectorAll('.bmasa').forEach((x) => { x.innerHTML = root.ACMASCOTTEA.desk(teas, butts); });   // yalnizca sabit cizimler
    $id('btiryaki').textContent = teas ? `${T('Bu işte')}: ${teas} ${T('bardak çay')}, ${butts} ${T('sigara')}` : '';
  }
  // Is penceresinde susmaz: cogu laf o an yaptigi isle ilgilidir
  function workTalk(t) {
    const own = root.ACWORK ? root.ACWORK.lines(document.getElementById('info').textContent, document.getElementById('bjob').textContent) : [];
    if (own.length && Math.random() < WORK_ODDS) return talk('', root.ACMASCOT.pick(own));
    talk(done() > NEARLY ? 'azkaldi' : t - began > TIRED_MS && Math.random() < 0.6 ? 'yorgun' : 'is');
  }
  // Suren isin ne kadari bitti (0-1); ilerleme cubugu yoksa 0
  const done = () => { const b = document.getElementById('mbar'); return b && b.offsetParent ? (parseFloat(b.style.width) || 0) / 100 : 0; };
  function tick() {
    const t = now(), busy = isBusy() || (root.ACBOT && root.ACBOT.running && root.ACBOT.running());
    const job = isBusy();
    if (busy) touched = rested = t;
    if (job && !began) { began = t; errors = shownErrors(); }
    if (job && was === 'is') smoker(t);
    if (job && was === 'is' && t - spoke > WORK_TALK) workTalk(t);
    if (!job && began) {   // is bitti: basariysa kutlar, hata verdiyse teselli eder, durdurulduysa karismaz
      const long = t - began > TALK_EVERY, stopped = root.ACF.isCancelled && root.ACF.isCancelled(), bad = !stopped && shownErrors().some((x) => !errors.includes(x));
      began = 0; drawn = ''; document.body.classList.remove('yudum');
      if (was === 'is') show('');
      if (!quiet() && !busy && (bad || (long && !stopped))) { begin([bad ? 'teselli' : 'kutlama']); return; }
    }
    if (!warned && t - touched > WARN_MS && !was) { warned = true; talk('uyari'); }
    if (CHATTY.includes(was) && t - spoke > ACT_EVERY) talk(was);
    if (run && (busy || quiet())) { show(job ? 'is' : ''); run = null; rested = t; }   // is geldi ya da susturuldu
    if (run) {
      if (playing()) return;
      rested = t; count++; nextChat = Math.max(nextChat, t + CHAT_MIN); held = false;
      return;
    }
    if (held) return;
    if (over(t - rested, count)) { rested = t; count++; }
    const next = job ? 'is' : mode(t - touched, t - rested, count, busy);
    if (!busy && !was && !next && t > nextChat && !document.querySelector('.mk-say,.mk.fly')) chatter();
    if (next !== 'telefon' && next !== 'olay') return show(next);
    if (quiet()) { count++; return; }   // susturulmusken hikaye oynamaz, siradaki sessiz hale gecilir
    if (next === 'telefon') return begin(['telefon']);
    const c = EV.choose(recentOf(EVENTS_KEY), new Date(), Math.random(), Math.random());
    remember(EVENTS_KEY, c.recent); begin(c.queue);
  }
  function wake() { touched = rested = now(); held = warned = false; stirred = 0; if (!run) show(''); }
  function touch(e) {
    if (e.type === 'mousedown' && e.target && e.target.closest && e.target.closest('.tab')) tabbed();
    if (was !== 'uykuda') { touched = now(); held = warned = false; return; }
    if (e.target && e.target.closest && e.target.closest('svg.mk.play')) return;   // uyurken tutulursa / durtulurse lafi js/mascotplay.js soyler
    if (e.type === 'mousemove') {   // fareyi gorunce hemen firlamaz: uyurken tutmaya vakit kalir
      if (!stirred) stirred = now();
      if (now() - stirred < STIR_MS) return;
    }
    const away = now() - touched > AWAY_MS;
    wake(); talk('woke', away ? root.ACMASCOT.pick(SAY.ozledi) : '');
  }
  ['mousemove', 'mousedown', 'keydown', 'wheel'].forEach((k) => document.addEventListener(k, touch, { capture: true, passive: true }));
  setInterval(() => { if (!document.hidden) tick(); }, TICK_MS);
  const sw = document.getElementById('mk_talk');
  if (sw) { sw.checked = !quiet(); sw.addEventListener('change', () => localStorage.setItem(QUIET_KEY, sw.checked ? '0' : '1')); }
  root.ACLIFE = { quiet, wake, chatter, begin, set(x) { held = true; show(x); }, hasLogo: () => !!logo };
})(typeof window !== 'undefined' ? window : globalThis);
