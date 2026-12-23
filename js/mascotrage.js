/* Chat Coliez'in sinirlendigi kurgu dertleri: %99'da duran render, cokme, kaydedilmeyen proje, kayan ses... Yapisi js/mascotevents.js ile ayni,
   oradaki listelere katilir. Ofkesi hep ise ve makineyedir: kufur yok, kisiye hakaret yok. */
/* global window, module */
(function (root) {
  'use strict';
  const HAND = (x, y) => `<circle cx="${x}" cy="${y}" r="3.6" fill="#5c8bf0"/>`;
  const FIST = (x, y) => `<g class="o-yumruk mk-o">${HAND(x, y)}</g>`;
  const TXT = (x, y, size, color, text) => `<text x="${x}" y="${y}" font-size="${size}" font-weight="700" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" fill="${color}">${text}</text>`;
  const BANG = (x, y) => `<path class="mk-tus" d="M${x} ${y}v6M${x} ${y + 9}v.2" stroke="#ff5a66" stroke-width="2.600" stroke-linecap="round"/>`;
  const PAPER = (x, y, w, h, text) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.500" fill="#f4f7fd" stroke="#14213f" stroke-width="1"/>` + TXT(x + w / 2, y + h - 2, 5.5, '#c0392b', text);
  const PROPS = {
    render: '<rect x="10" y="50" width="44" height="11" rx="3" fill="#0f1522" stroke="#dfe9ff" stroke-width="1.300"/><rect x="12" y="52" width="39" height="7" rx="1.500" fill="#3d6fdf"/><g class="mk-a a1 a2">' + TXT(32, 58, 7, '#fff', '%99') + '</g><g class="mk-a a2">' + FIST(18, 44) + FIST(46, 44) + BANG(58, 18) + '</g><g class="mk-a a3"><g class="mk-o p3">' + TXT(32, 58, 7, '#ffd23f', '%98') + '</g></g>',
    cokme: '<g class="mk-o w1"><rect x="11" y="42" width="42" height="21" rx="2.500" fill="#dfe5f2" stroke="#14213f" stroke-width="1.300"/><path d="M11 47h42" stroke="#8fa3cd" stroke-width="1.200"/><circle cx="49" cy="44.600" r="1.200" fill="#ff5a66"/></g><g class="mk-a a1"><circle class="mk-spin" cx="32" cy="55" r="4" fill="none" stroke="#3d6fdf" stroke-width="2" stroke-dasharray="16 9"/></g><g class="mk-a a2"><path d="M24 43l6 7-5 4 8 9M40 47l-4 5 6 5" fill="none" stroke="#14213f" stroke-width="1.600" stroke-linecap="round"/>' + FIST(20, 40) + FIST(44, 40) + '</g><g class="mk-a a3"><g class="mk-o p3"><path d="M27 51l10 9M37 51l-10 9" stroke="#e5483c" stroke-width="3" stroke-linecap="round"/></g></g>',
    kayit: '<g><rect x="22" y="47" width="20" height="16" rx="3" fill="#8fa3cd"/><rect x="24" y="47" width="16" height="13" rx="2.500" fill="#f4f7fd"/>' + TXT(32, 57, 10, '#14213f', 'S') + '</g><g class="mk-a a1">' + BANG(8, 16) + BANG(56, 16) + '</g><g class="mk-a a2">' + FIST(32, 44) + '<path class="mk-dalga" d="M18 50l-4-2M18 56h-4M46 50l4-2M46 56h4" stroke="#ffd23f" stroke-width="1.800" stroke-linecap="round"/></g><g class="mk-a a3"><g class="mk-o p3"><circle cx="50" cy="48" r="7" fill="#3fbf83"/><path d="M46.500 48l2.500 2.600 4.500-5" fill="none" stroke="#fff" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/></g></g>',
    senkron: '<rect x="10" y="44" width="34" height="8" rx="2" fill="#3d6fdf"/><path d="M15 44v8M22 44v8M29 44v8M36 44v8" stroke="#14213f" stroke-width="1"/><g class="mk-a a1 a2"><g class="mk-o w1"><rect x="22" y="54" width="34" height="8" rx="2" fill="#2f8f63"/><path d="M26 58v-2M30 58v3M34 58v-3M38 58v2M42 58v-3M46 58v3M50 58v-2" stroke="#dfffe9" stroke-width="1.600" stroke-linecap="round"/></g></g><g class="mk-a a2">' + FIST(56, 52) + BANG(6, 20) + '</g><g class="mk-a a3"><g class="mk-o p3"><rect x="10" y="54" width="34" height="8" rx="2" fill="#2f8f63"/><path d="M14 58v-2M18 58v3M22 58v-3M26 58v2M30 58v-3M34 58v3M38 58v-2" stroke="#dfffe9" stroke-width="1.600" stroke-linecap="round"/></g></g>',
    surum: '<g class="mk-a a1 a2 a3"><g class="mk-o w3">' + PAPER(16, 53, 32, 9, 'son') + '</g></g><g class="mk-a a2 a3"><g class="mk-o g2 w3">' + PAPER(13, 44, 32, 9, 'son son') + '</g></g><g class="mk-a a3"><g class="mk-o g3 w3">' + PAPER(19, 35, 34, 9, 'EN SON') + '</g></g><g class="mk-a a2">' + HAND(50, 52) + '</g><g class="mk-a a3">' + BANG(6, 14) + BANG(58, 14) + '</g>',
    medya: '<rect x="12" y="42" width="40" height="21" rx="2.500" fill="#b3261e" stroke="#14213f" stroke-width="1.300"/><g class="mk-a a1 a2">' + TXT(32, 57.5, 13, '#fff', '?') + '</g><g class="mk-a a2"><g class="mk-o w2"><circle cx="46" cy="46" r="7" fill="#bfe3ff" fill-opacity=".45" stroke="#dfe9ff" stroke-width="2"/><path d="M51 51l6 6" stroke="#b98a4e" stroke-width="3" stroke-linecap="round"/>' + HAND(57, 58) + '</g></g><g class="mk-a a3"><g class="mk-o p3"><path d="M20 46h9l3 3h13v12H20z" fill="#ffd23f" stroke="#14213f" stroke-width="1.200" stroke-linejoin="round"/></g></g>',
    dolu: '<path d="M18 46v12c0 6 28 6 28 0V46" fill="#5b6b8f" stroke="#14213f" stroke-width="1.200"/><ellipse cx="32" cy="46" rx="14" ry="4.500" fill="#aebfe2" stroke="#14213f" stroke-width="1.200"/><rect x="22" y="53" width="20" height="4.500" rx="1.500" fill="#ff5a66"/><g class="mk-a a1">' + BANG(54, 34) + '</g><g class="mk-a a2"><g class="mk-o z2">' + PAPER(24, 34, 16, 9, '4K') + '</g>' + FIST(20, 38) + '</g><g class="mk-a a3"><g class="mk-o g3"><path d="M48 48h13l-1.500 14h-10z" fill="#8fa3cd" stroke="#14213f" stroke-width="1.200"/><path d="M46.500 47h16M52 44.500h5" stroke="#dfe9ff" stroke-width="1.800" stroke-linecap="round"/></g></g>',
    klavye: '<g class="mk-a a1"><rect x="12" y="53" width="40" height="9" rx="2" fill="#14213f" stroke="#dfe9ff" stroke-width="1.300"/><path d="M16 56h32M18 59h28" stroke="#dfe9ff" stroke-width="1.300" stroke-dasharray="2 1.800"/>' + FIST(20, 48) + FIST(44, 48) + '</g><g class="mk-a a2"><g class="mk-o w2"><rect x="10" y="2" width="44" height="9" rx="2" fill="#14213f" stroke="#dfe9ff" stroke-width="1.300"/><path d="M14 5h36M16 8h32" stroke="#dfe9ff" stroke-width="1.300" stroke-dasharray="2 1.800"/>' + HAND(13, 13) + HAND(51, 13) + '</g></g><g class="mk-a a3"><g fill="#dfe9ff"><rect class="o-konfeti" x="8" y="6" width="4" height="4" rx="1"/><rect class="o-konfeti b2" x="20" y="0" width="4" height="4" rx="1"/><rect class="o-konfeti b3" x="42" y="0" width="4" height="4" rx="1"/><rect class="o-konfeti b2" x="54" y="6" width="4" height="4" rx="1"/></g><path d="M12 60l16 2 3-7-15-3zM35 57l3 6 15-4-4-6z" fill="#14213f" stroke="#dfe9ff" stroke-width="1.200" stroke-linejoin="round"/></g>',
    ates: '<g class="mk-o w2"><rect x="44" y="34" width="18" height="29" rx="2.500" fill="#14213f" stroke="#dfe9ff" stroke-width="1.300"/><circle cx="53" cy="53" r="6" fill="#0a1226" stroke="#5f8ff5" stroke-width="1.200"/><path class="mk-spin" d="M53 53v-5M53 53l4.500 2.500M53 53l-4.500 2.500" stroke="#dfe9ff" stroke-width="2" stroke-linecap="round"/><circle class="mk-tus" cx="48" cy="39" r="1.200" fill="#ff5a66"/></g><g class="mk-a a1 a2" fill="none" stroke="#dfe9ff" stroke-width="1.800" stroke-linecap="round"><path class="mk-buhar" d="M49 31q-3-3 0-7"/><path class="mk-buhar b2" d="M57 31q-3-3 0-7"/></g><g class="mk-a a2"><path class="mk-o mk-tus" d="M47 34q-2-7 3-11 0 4 3 5 1-5 5-7 0 5 2 8t-1 5z" fill="#ff8f3c"/><path d="M51 34q-1-4 2-6 1 2 3 3t0 3z" fill="#ffd23f"/></g><g class="mk-a a3"><g class="mk-o w3"><path d="M8 22l16-7M8 22v14l8 5V24z" fill="#ffd23f" stroke="#b98a4e" stroke-width="1.300" stroke-linejoin="round"/>' + HAND(9, 38) + '</g></g>',
    revize: '<g class="mk-a a1 a2 a3"><rect x="20" y="44" width="24" height="18" rx="1.500" fill="#f4f7fd" stroke="#14213f" stroke-width="1"/><path d="M24 49h16M24 53h12M24 57h15" stroke="#8fa3cd" stroke-width="1.600" stroke-linecap="round"/></g><g class="mk-a a2"><g class="mk-o g2"><path d="M20 60h24v10l-4-2-4 2-4-2-4 2-4-2-4 2z" fill="#f4f7fd" stroke="#14213f" stroke-width="1"/><path d="M24 64h16" stroke="#e5483c" stroke-width="1.600" stroke-linecap="round"/></g>' + BANG(54, 22) + BANG(10, 22) + '</g><g class="mk-a a3">' + FIST(20, 44) + FIST(44, 44) + '<path d="M32 44l-3 6 5 4-3 8" fill="none" stroke="#14213f" stroke-width="1.800"/></g>',
    telif: '<g class="mk-o w1"><path d="M26 60V44l16-4v16" fill="none" stroke="#5fe0c0" stroke-width="3"/><circle cx="22.500" cy="60" r="4" fill="#5fe0c0"/><circle cx="38.500" cy="56" r="4" fill="#5fe0c0"/></g><g class="mk-a a1 a2"><g class="mk-o p1"><circle cx="52" cy="46" r="8" fill="#ffd23f" stroke="#14213f" stroke-width="1.300"/>' + TXT(52, 50, 11, '#14213f', 'C') + '</g></g><g class="mk-a a2">' + FIST(52, 38) + '</g><g class="mk-a a3"><g class="mk-o p3"><circle cx="31" cy="52" r="12" fill="none" stroke="#e5483c" stroke-width="3"/><path d="M23 60l16-16" stroke="#e5483c" stroke-width="3" stroke-linecap="round"/></g></g>',
    delirme: '<g class="mk-a a1">' + BANG(6, 16) + BANG(58, 16) + BANG(32, -4) + '</g><g class="mk-a a2"><g fill="none" stroke="#ff5a66" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"><path class="mk-tus" d="M4 20l6 4-6 4 6 4M60 20l-6 4 6 4-6 4"/><path class="mk-tus b2" d="M14 2l3 5M32-4v6M50 2l-3 5"/></g>' + FIST(12, 46) + FIST(52, 46) + '</g><g class="mk-a a3"><g fill="#ffd23f"><circle class="mk-nota" cx="18" cy="6" r="1.800"/><circle class="mk-nota b2" cx="32" cy="2" r="1.800"/><circle class="mk-nota b3" cx="46" cy="6" r="1.800"/></g><g class="mk-o p3"><path d="M44 48h10v7q0 4-4 4h-2q-4 0-4-4z" fill="#f4f7fd"/><path d="M54 50h2a2.500 2.500 0 0 1 0 5h-2" fill="none" stroke="#f4f7fd" stroke-width="1.600"/><path d="M45 50h8" stroke="#c0592b" stroke-width="2"/></g></g>',
    bukare: '<g class="mk-o"><rect x="8" y="48" width="48" height="12" rx="2" fill="#14213f" stroke="#dfe9ff" stroke-width="1.200"/><path d="M16 48v12M24 48v12M40 48v12M48 48v12" stroke="#5f8ff5" stroke-width="1.200"/></g><g class="mk-a a1 a2"><rect class="mk-tus" x="24" y="48" width="16" height="12" fill="#ff5a66"/></g><g class="mk-a a2"><g class="mk-o w2"><circle cx="32" cy="52" r="9" fill="#bfe3ff" fill-opacity=".4" stroke="#dfe9ff" stroke-width="2"/><path d="M38 59l6 6" stroke="#b98a4e" stroke-width="3" stroke-linecap="round"/></g></g><g class="mk-a a3"><g class="mk-o p3"><path d="M20 42l24 22M44 42L20 64" stroke="#e5483c" stroke-width="3.500" stroke-linecap="round"/></g></g>',
  };
  // [Turkce, Ingilizce]: ingilizceleri js/i18n.js'e buradan eklenir
  const K = 'kizgin';
  const TALES = {
    render: [
      [K, ['Yüzde doksan dokuzda durdu! Yine mi?', 'Stuck at ninety-nine percent! Again?'], ['Bir saattir yüzde doksan dokuz, bir saat!', 'Ninety-nine percent for an hour, an hour!'], ['Şu çubuk benimle alay ediyor!', 'This bar is making fun of me!']],
      [K, ['Yürüsene be! Son yüzde bir kaldı!', 'Move it! There is one percent left!'], ['Vurunca hızlanır mı? Deneyeceğim!', 'Does hitting speed it up? Let me try!'], ['Sabrım bu çubuktan önce bitti!', 'My patience ran out before this bar!']],
      ['donmus', ['Geri gitti! Yüzde doksan sekiz oldu!', 'It went back! Now it is ninety-eight!'], ['Ben artık render değil, çile çekiyorum.', 'This is not rendering, this is suffering.']],
    ],
    cokme: [
      ['saskin', ['Yanıt vermiyor mu? Kim yanıt vermiyor?', 'Not responding? Who is not responding?'], ['Ekran beyazladı! Beyazlamasın o ekran!', 'The screen went white! It must not!']],
      [K, ['Tam da en güzel kesimde! Tam orada!', 'Right at the best cut! Right there!'], ['Çökecek başka zaman mı bulamadın?', 'Could you not crash some other time?'], ['Bana cevap ver! Bana bak, kaçma!', 'Answer me! Look at me, do not run!']],
      [K, ['Kapandı. Gitti yarım saatlik emek!', 'Closed. Half an hour of work, gone!'], ['Otomatik kayıt, bugün tek dostum sensin.', 'Autosave, you are my only friend today.']],
    ],
    kayit: [
      [K, ['Projeyi kaydettin mi? Doğruyu söyle!', 'Did you save the project? Be honest!'], ['En son ne zaman kaydettik? Hatırlayan?', 'When did we last save? Anyone?']],
      [K, ['Ctrl S! Ctrl S! Ctrl S! Bir daha!', 'Ctrl S! Ctrl S! Ctrl S! Once more!'], ['On kere basarım, kimse karışamaz!', 'I press it ten times, nobody stops me!'], ['Bu tuş aşınacak ama proje yaşayacak!', 'This key will wear out, the project lives!']],
      ['mutlu', ['Kaydedildi. Oh, tansiyonum düştü.', 'Saved. Oh, my blood pressure is down.'], ['Tamam, sakinim. Beş dakikaya yine basarım.', 'Fine, calm. I press again in five.']],
    ],
    senkron: [
      [K, ['Ses kaymış! Dudak başka, laf başka!', 'Audio drifted! Lips here, words there!'], ['Üç kare kaymış, ben bunu duyarım!', 'Three frames off, I can hear that!']],
      [K, ['Gel buraya, gel! Kaçma benden ses!', 'Come here! Stop running, audio!'], ['Bir kare sola! Bir kare! İki değil!', 'One frame left! One! Not two!'], ['Kim kilitlemeden taşıdı bu klibi?', 'Who moved this clip without locking it?']],
      ['mutlu', ['Oturdu! Dokunanın elini gıdıklarım!', 'Aligned! Touch it and I tickle you!'], ['Tam oturdu. Kimse nefes almasın!', 'Perfect fit. Nobody breathe!']],
    ],
    surum: [
      ['', ['Son hâli bu. Adını da son koydum.', 'This is the final. I named it final.'], ['Bu dosyanın adı neden son? Şüpheliyim.', 'Why is this one called final? Suspicious.']],
      [K, ['Son son mu? Sonun sonu mu olur?', 'Final final? Can a final have a final?'], ['Hani öteki sondu? Kim uydurdu bunu?', 'Was the other not final? Who did this?']],
      [K, ['En son, gerçekten son! Hangisi doğru?', 'Really really final! Which one is it?'], ['On dört tane son var, hiçbiri son değil!', 'Fourteen finals and none of them final!']],
    ],
    medya: [
      [K, ['Medya çevrimdışı mı? Kim taşıdı onu?', 'Media offline? Who moved the file?'], ['Kıpkırmızı ekran! İçim de öyle oldu!', 'A red screen! That is how I feel too!']],
      [K, ['Dosya burada duruyordu, burada!', 'The file was right here, here!'], ['Klasörü mü değiştirdin? İtiraf et!', 'Did you rename the folder? Confess!']],
      ['mutlu', ['Buldum! İndirilenlerde keyif yapıyormuş!', 'Found it! Relaxing in Downloads!'], ['Masaüstündeymiş. Bir daha taşıma şunu!', 'On the desktop. Do not move it again!']],
    ],
    dolu: [
      [K, ['Disk dolu mu? Daha dün boşaltmıştık!', 'Disk full? We emptied it yesterday!'], ['Yer kalmamış! Ben nerede duracağım?', 'No space left! Where do I stand?']],
      [K, ['Gir şuraya gir! Yarım giga ya, sıkış!', 'Get in there! Half a gig, squeeze!'], ['Bir dakikalık video kaç giga olmuş öyle?', 'How many gigs is a one minute video?']],
      ['', ['Eski kayıtlar, sizinle konuşmamız lazım.', 'Old recordings, we need to talk.'], ['Üç yıllık deneme kaydı mı saklıyoruz?', 'Do we keep a three year old test clip?']],
    ],
    klavye: [
      [K, ['Bu kısayol dün çalışıyordu! Dün!', 'This shortcut worked yesterday! Yesterday!'], ['Bas dedim, basmadı! Bas dedim!', 'I said press! It did not! Press!']],
      [K, ['Atarım! Yemin ederim atarım bunu!', 'I will throw it! I swear I will!'], ['Tutmayın beni! Tutun ama az tutun!', 'Let me go! Hold me, but just a bit!'], ['Yeter! Kurguyu bırakıp çiftçi oluyorum!', 'Enough! I quit editing, I will farm!']],
      ['saskin', ['Kırıldı... Neyse, C tuşu sağlam.', 'It broke... Well, the C key is fine.'], ['Bir anlık öfkeydi. Yapıştırıcı var mı?', 'A moment of rage. Any glue around?']],
    ],
    ates: [
      ['saskin', ['Fan mı bu, uçak mı kalkıyor?', 'Is that a fan or a plane taking off?'], ['Kasa ısındı, üstünde yumurta pişer!', 'The case is hot, you could fry an egg!']],
      [K, ['İki efekt koyduk diye yanılır mı be?', 'You burn up over just two effects?'], ['Dayan! Render bitmeden sönmek yok!', 'Hold on! No dying before the render!']],
      [K, ['Serinle artık! Kolum koptu yelpazeden!', 'Cool down! My arm is falling off!'], ['Bir açılan sekmeleri kapatsan diyorum!', 'How about closing a few browser tabs!']],
    ],
    revize: [
      ['', ['Küçük bir değişiklik mi? Peki, dinliyorum.', 'A small change? Fine, I am listening.'], ['Yalnızca bir şey mi değişecek? Emin miyiz?', 'Only one thing changes? Are we sure?']],
      [K, ['Bu liste neden uzuyor? Dur, uzama!', 'Why is this list growing? Stop it!'], ['Daha enerjik ama daha sakin mi olsun?', 'More energetic but calmer? Really?'], ['Logo büyüsün mü? Yine mi büyüsün?', 'Make the logo bigger? Bigger again?']],
      [K, ['İlk hâli mi daha güzeldi? İlk hâli mi!', 'The first one was better? The first!'], ['Yirminci sürümden birinciye döndük!', 'From version twenty back to one!']],
    ],
    delirme: [
      [K, ['Bir şey diyeceğim ama sinirlenmeyeceğim!', 'I will say one thing and stay calm!'], ['Gözüm seğiriyor. Bu iyi bir işaret değil!', 'My eye is twitching. Not a good sign!'], ['Sakinim. Sakinim. Sakin değilim!', 'I am calm. I am calm. I am not calm!']],
      [K, ['Aaaa! Deliriyorum! Deliriyorum be!', 'Aaaah! I am losing it! Losing it!'], ['Klipler konuşuyor! Bana gülüyorlar!', 'The clips are talking! Laughing at me!'], ['Kes! Yapıştır! Kes! Yapıştır! Yeter!', 'Cut! Paste! Cut! Paste! Enough!']],
      ['mutlu', ['Tamam, geçti. Çay içiyorum. Ne oldu ki?', 'Okay, it passed. Tea time. What happened?'], ['Ben mi bağırdım? Yok canım, komşudur.', 'Did I shout? No, that was the neighbor.']],
    ],
    bukare: [
      [K, ['Bir kare fazla! Tek bir kare!', 'One extra frame! A single frame!'], ['Şu kare bana yanlış baktı!', 'That frame looked at me funny!']],
      [K, ['Kırk kere izledim, o kare orada duruyor!', 'I watched it forty times, it is still there!'], ['Kimse fark etmez deme! Ben ettim!', 'Do not say nobody notices! I did!']],
      [K, ['Gitti o kare! Bana karşı gelen biter!', 'That frame is gone! Nobody defies me!'], ['Sildim. Yanlış kareyi sildim. Aaaa!', 'Deleted. The wrong one. Aaaah!']],
    ],
    telif: [
      [K, ['Telif mi yedik? Üç saniye çaldı o!', 'A copyright claim? It played 3 seconds!'], ['Sarı işaret! Sevmem ben o sarıyı!', 'The yellow sign! I hate that yellow!']],
      [K, ['Kuş sesine telif mi olur be kardeşim?', 'A copyright claim on birdsong? Come on!'], ['Ben mırıldandım, onu da mı buldunuz?', 'I hummed it, and you found that too?']],
      ['', ['Tamam, çalmıyoruz. Islık da mı yasak?', 'Fine, no music. Is whistling banned too?'], ['Bundan sonra fon müziği benim, la la la!', 'From now on I am the music, la la la!']],
    ],
  };
  const TALK = {
    sohbet: [['Bir şey söyleyecektim... Unuttum! Sinir oldum!', 'I was going to say something... Forgot! Argh!'], ['Sana bir sır vereyim mi? Vermiyorum!', 'Want to hear a secret? I will not tell!'], ['Arkandaki kim? Şaka şaka, dön kurguya!', 'Who is behind you? Kidding, back to editing!'], ['Klipleri saydım. Biri eksik. Ya da fazla.', 'I counted the clips. One is missing. Or extra.'],
      ['O düğmeye basma! Hangisi mi? Boş ver.', 'Do not press that button! Which one? Never mind.'], ['Ben susunca da merak ediyorsun, itiraf et!', 'You worry when I go quiet, admit it!'], ['Susayım mı? Susmam! Bu panel benim de evim!', 'Shall I hush? No! I live here too!'], ['Bir saniye izle beni. İzledin mi? Tamam.', 'Watch me for a second. Did you? Good.'],
      ['Üç, iki, bir... Hiçbir şey olmadı, sakin ol!', 'Three, two, one... Nothing happened, relax!'], ['Kayıttayız! Değiliz! Bak nasıl toparlandın!', 'We are recording! We are not! Look at you!'], ['Şarkı mı söylesem? Söylüyorum! Vazgeçtim!', 'Shall I sing? I will! Changed my mind!'], ['Yine mi aynı klip? Ezberledim artık onu!', 'That clip again? I know it by heart now!'],
      ['Yazı tipini kaçıncı kez değiştiriyoruz?', 'How many times are we changing this font?'], ['Kes dedim mi, kesilecek! Dedim mi? Dedim!', 'If I say cut, it gets cut! Did I? I did!'], ['Bana değil, zaman çizelgesine bak!', 'Look at the timeline, not at me!'], ['Tırnaklarım olsaydı yerdim şu an!', 'If I had nails I would bite them now!'],
      ['O sahneyi atma! At! Yok, atma! Karar ver!', 'Keep that scene! Cut it! No, keep it! Decide!'], ['Gözünü kırptın! Tam o anda kaçırdın!', 'You blinked! You missed it right then!'], ['İki dakika uslu dur diyorlar. Duramam!', 'They say behave for two minutes. I cannot!'], ['Bıyık altından gülüyorsun, gördüm!', 'You are smirking, I saw it!'], ['Sinirli değilim! Sesim böyle benim!', 'I am not angry! This is my voice!'], ['Bu geçişi kim koydu? Yıldız mı dönüyor?', 'Who added this transition? A spinning star?'], ['Her yere zoom atan sen misin? Belli oldu!', 'Are you the one zooming everywhere? I knew!'], ['Ses patlıyor! Kulağım kulaklıkta benim!', 'The audio clips! I wear headphones here!'],
      ['O sessizliği kesmezsen ben keserim, bilesin!', 'Cut that silence or I will, mark my words!'], ['Yine mi yanlış ekranı kaydettin?', 'Did you record the wrong screen again?'], ['Mikrofon açık mıydı? Açık de bana!', 'Was the mic on? Tell me it was on!'], ['Bir klibi kesiyorum, on klip kayıyor!', 'I cut one clip and ten clips move!'],
      ['Şu imleci sallama, zaten gerginim!', 'Stop waving that cursor, I am tense!'], ['Yarın yaparız mı? Yarın diye bir şey yok!', 'Do it tomorrow? There is no tomorrow!'], ['Kim kapattı mıknatısı? Klipler boşlukta!', 'Who turned snapping off? Clips everywhere!'], ['Kırk katman mı? Pasta mı yapıyoruz burada?', 'Forty layers? Are we baking a cake here?'],
      ['Geri al, geri al, geri al! Çok geri aldın!', 'Undo, undo, undo! That was too far!'], ['Bir kareye taktım kafayı, uyuyamam artık!', 'One frame bugs me, I cannot sleep now!']],
    hizli: [['Yeter be! Düğme miyim ben?', 'Enough! Am I a button?'], ['Bir daha dürt de göreyim seni!', 'Poke me once more, I dare you!'], ['Sinirim tepemde, dokunma bana!', 'I am boiling, do not touch me!'], ['Dürtme dedim! Dürttün! Dürtme!', 'I said no poking! You poked! Stop!']],
    sekmeler: [['Dur bir sekmede! Kafam karıştı be!', 'Stay on one tab! You confuse me!'], ['Zıp zıp zıp! Zemin mi sıcak orada?', 'Hop hop hop! Is the floor hot there?']],
    ozledi: [['Neredeydin? Render bekledi, ben bekledim!', 'Where were you? The render waited, I waited!'], ['Haber ver giderken! İnsan merak ediyor!', 'Tell me when you leave! I worry here!']],
    birak: [['Tam sinirlenmiştim, iş çıktı!', 'I was just getting angry, work came up!']],
    is: [['Karışma, sinirliyken daha hızlıyım!', 'Leave me, I am faster when angry!'], ['Bu klipler benden korksun bugün!', 'Clips should be afraid of me today!'], ['Hadi be! Hadi! Bas gaza işlemci!', 'Come on! Come on! Faster, processor!']],
    yorgun: [['Bitmiyor! Bu iş niye bitmiyor?', 'It never ends! Why does it never end?'], ['Sinirden terliyorum, yorgunluktan değil!', 'I sweat from anger, not tiredness!']],
  };
  const CHAINS = {
    ofke: ['render', 'cokme', 'klavye', 'molada'],
    kayip: ['medya', 'dolu', 'telefon:Alo, bilgisayarcı mı? Kasa inliyor.', 'keyif'],
    musteri: ['telefon:Buyurun, videonun son hâli hazır.', 'revize', 'surum', 'keyif'],
    hesap: ['telif', 'telefon:Alo, telif birimi mi? Bir itirazım var.', 'molada'],
    cinnet: ['bukare', 'senkron', 'delirme', 'molada'],
    yangin: ['ates', 'kayit', 'doner'],
  };
  const EVENTS = {}, SAY = {}, EN = {};
  const tr = (list) => list.map(([a, b]) => { EN[a] = b; return a; });
  for (const n of Object.keys(TALES)) EVENTS[n] = TALES[n].map(([face, ...say]) => ({ face, say: tr(say) }));
  for (const n of Object.keys(TALK)) SAY[n] = tr(TALK[n]);

  const api = { PROPS, EVENTS, SAY, CHAINS, EN };
  root.ACMASCOTRAGE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
