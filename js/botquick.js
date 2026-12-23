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
