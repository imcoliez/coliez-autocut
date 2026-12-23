// Chat Coliez: selam, hal hatir ve tesekkur gibi kisa sozlere yapay zekayi beklemeden, hemen verilen cevaplar.
(function (root) {
  'use strict';
  const SETS = [
    { tr: /^(?:(?:selam(?:lar)?|merhaba(?:lar)?|slm|mrb|sa|selamün ?aleyküm|hey|alo|aga|kanka|reis|naber|nbr|ne ?haber|n'?aber|nasılsın|napıyo(?:n|sun|rsun)|ne yapıyorsun|iyi misin|keyifler nasıl|nasıl gidiyor)\s*)+$/, en: /^(?:(?:hi|hello|hey|yo|sup|what'?s up|how are you|how is it going|dude|bro|there)\s*)+$/,
      say: [
        ['Selam! Sinirim tepemde: bir çubuk yüzde doksan dokuzda durdu, bana bakıyor. Sende ne var ne yok?', 'Hey! I am boiling: a bar stopped at ninety-nine percent and it is staring at me. How about you?'],
        ['Selam! Bugün üç klip yerinden kaydı, üçüne de bağırdım, şimdi iyiyim. Sen nasılsın?', 'Hey! Three clips moved today, I yelled at all three, now I am fine. How are you?'],
        ['Oo, geldin sonunda! Çayım soğudu ama ben hâlâ sıcağım. Ne yapıyoruz bugün?', 'Oh, finally! My tea got cold but I am still hot. What are we doing today?'],
        ['Selam! Keyfim yerinde, yalnız biri yine kaydetmeden kapatmış projeyi, ona kızıyorum. Sen değilsin, değil mi?', 'Hey! I am good, but someone closed a project without saving again and I am mad. It was not you, right?'],
        ['Buradayım! Kulaklık takılı, çay hazır, sinirler gergin. Anlat bakalım, ne haber?', 'I am here! Headphones on, tea ready, nerves tense. Tell me, what is up?'],
      ] },
    { tr: /^(?:günaydın|iyi sabahlar)(?: (?:aga|kanka|reis|coliez))?$/, en: /^good morning$/,
      say: [['Günaydın! Çayı koymadan bana iş verme, sabah sabah parlarım. Nasıl uyudun?', 'Good morning! No work before tea, I snap easily in the morning. Did you sleep well?'], ['Günaydın! Gece rüyamda render bitti, uyandım, bitmemiş. Hadi başlayalım!', 'Good morning! I dreamed the render was done, then I woke up. It was not. Let us start!']] },
    { tr: /^iyi (?:geceler|uykular)(?: (?:aga|kanka|reis|coliez))?$/, en: /^good night$/,
      say: [['İyi geceler! Projeyi kaydettin, değil mi? Kaydetmediysen dön, Ctrl+S, sonra uyu!', 'Good night! You saved the project, right? If not, go back, Ctrl+S, then sleep!'], ['İyi geceler! Ben burada klipleri beklerim, kıpırdayana kızarım.', 'Good night! I will guard the clips and yell at any that move.']] },
    { tr: /^(?:(?:çok )?(?:teşekkür(?:ler| ederim)?|sağ ?ol(?:asın)?|eyvallah|eline sağlık|adamsın)(?: (?:aga|kanka|reis|coliez|çok))?\s*)+$/, en: /^(?:thanks?|thank you|thanks a lot|cheers)(?: (?:a lot|so much|man|bro))?$/,
      say: [['Ne demek! Ben söylenirim ama işi de yaparım.', 'Any time! I complain, but I get it done.'], ['Rica ederim! Bir çay borcun olsun, unutmam.', 'You are welcome! You owe me a tea, and I do not forget.'], ['Eyvallah! Şimdi git projeyi kaydet, sinirlendirme beni.', 'Cheers! Now go save the project before I get angry.']] },
  ];
  // Kucuk model fikra anlatamiyor: hazir, kisa ve temiz sakalar
  SETS.push({ tr: /^(?:(?:canım (?:çok )?sıkıldı|çok sıkıldım|sıkıldım|bana|bi|bir|biraz|hadi|haydi|aga|kanka|şöyle)\s+)*(?:komik (?:bi |bir )?(?:şey|şeyler|laf)(?: (?:söyle|anlat|de))?|güldür (?:beni)?|beni güldür|(?:fıkra|espri|şaka)(?: (?:yap|anlat|patlat|söyle))?)(?: (?:aga|kanka|bana|hadi|ya))*$/, en: /^(?:tell me (?:a joke|something funny)|make me laugh|joke)$/,
    say: [
      ['Kurgucu doktora gitmiş: "Doktor bey, her şeyi iki kere görüyorum." Doktor: "Ctrl+Z\u0027ye bastın mı?"', 'An editor sees a doctor: "I see everything twice." The doctor says: "Did you try Ctrl+Z?"'],
      ['Müşteri "Küçük bir değişiklik var" demiş. Kurgucu o günden beri kayıp.', 'The client said "just one small change". The editor has been missing ever since.'],
      ['Bilgisayara "Hadi dinlen biraz" dedim. Güncellemeye başladı. İki saattir dinleniyor, ben sinir krizindeyim!', 'I told the computer to rest a little. It started an update. It has been resting for two hours and I am losing it!'],
      ['Dosyanın adı "son". Yanındaki "son2". Onun yanındaki "gerçekten son". Bu bir proje değil, bir aile dramı.', 'The file is called "final". Next to it "final2". Next to that "really final". That is not a project, it is a family drama.'],
      ['Render yüzde doksan dokuzda. Ben yetmiş yaşında olacağım, o hâlâ doksan dokuzda olacak.', 'The render is at ninety-nine percent. I will turn seventy and it will still be at ninety-nine.'],
      ['Klibe "Sessiz ol, seni kesiyorum" dedim. Zaten sessizdi, o yüzden kestim.', 'I told a clip "be quiet or I will cut you". It was already quiet. That is why I cut it.'],
      ['Oyunda ölünce lag, öldürünce yetenek. Bilim bunu hâlâ açıklayamıyor.', 'When you die it is lag, when you win it is skill. Science still cannot explain it.'],
      ['Mikrofonu açmadan bir saat anlatmış adam. Tarihin en uzun sessiz filmi, ödül bekliyoruz.', 'Someone talked for an hour with the microphone off. The longest silent film ever, we are waiting for the award.'],
      ['Beş dakika oynayıp yatacağım demişti. O beş dakika şu an ilkokula gidiyor.', 'He said five more minutes and then bed. Those five minutes are in primary school now.'],
      ['Klavyeye çay döküldü. Şimdi C tuşuna basınca "çay" yazıyor, gayet memnunum.', 'Tea spilled on the keyboard. Now the T key types "tea" and I am quite happy with it.'],
    ] });
  SETS.push({ tr: /^(?:(?:aga|kanka|reis|hadi|haydi|gel|bana|bi|bir|sana)\s+)*(?:çay (?:iç(?:er|ek|elim|iyor)\S*(?: m[iuı]s[iuı]n| mi)?|var mı|koy(?:dum|ayım mı|alım mı)?|molası)|sigara (?:iç(?:er|iyor)\S*(?: m[iuı]s[iuı]n)?|var mı|molası)|sigara yak(?:alım mı|sana)?)(?: (?:aga|kanka|reis))?$/, en: /^(?:want (?:some )?tea|tea break|do you smoke|smoke break)$/,
    say: [
      ['Sorulur mu? Ben çayla çalışıyorum, elektrik bahane! Demli olsun.', 'Do you even ask? I run on tea, electricity is an excuse! Make it strong.'],
      ['Bardak zaten elimde, sigara ağzımda. Sen kendine koy, bana dokunma!', 'Glass in my hand, smoke in my mouth. Pour one for yourself and leave mine alone!'],
      ['Bugün on dört bardak içtim, on beşincisi geliyor. Sigarayı sen içme, ben çizgiyim, bana bir şey olmaz!', 'Fourteen glasses today, the fifteenth is coming. Do not smoke though, I am a drawing, nothing happens to me!'],
    ] });
  let last = '';
  // Donus: cevap ya da '' (yapay zeka cevaplar). rnd: 0..1
  function reply(q, lang, rnd) {
    const s = String(q || '').toLocaleLowerCase('tr').replace(/[?!.,;:)(…]+/g, ' ').replace(/\s+/g, ' ').trim(), e = String(q || '').toLowerCase().replace(/[?!.,]+/g, ' ').replace(/\s+/g, ' ').trim();
    for (const set of SETS) {
      const en = set.en.test(e) && (lang === 'en' || !set.tr.test(s));
      if (!en && !set.tr.test(s)) continue;
      const all = set.say.map((x) => x[en ? 1 : 0]), list = all.filter((x) => x !== last);
      last = list[Math.min(list.length - 1, Math.floor((rnd === undefined ? Math.random() : rnd) * list.length))];
      return last;
    }
    return '';
  }
  const api = { reply, SETS };
  root.ACQUICK = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
