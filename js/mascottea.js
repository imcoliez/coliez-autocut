// Chat Coliez'in tiryakiligi: cay ve sigara krizleri, is masasinda biriken bardak ve izmaritler. Yapisi js/mascotrage.js ile ayni.
/* global window, module */
(function (root) {
  'use strict';
  const HAND = (x, y) => `<circle cx="${x}" cy="${y}" r="3.6" fill="#5c8bf0"/>`;
  const POT = '<path d="M40 44h16l2 16H38z" fill="#c9d4ea" stroke="#14213f" stroke-width="1.200"/><path d="M42 36h12l1 8H41z" fill="#e8eefb" stroke="#14213f" stroke-width="1.200"/><path d="M41 39l-5-3M58 48h4v7h-4" fill="none" stroke="#14213f" stroke-width="1.800" stroke-linecap="round"/><circle cx="48" cy="34.500" r="1.600" fill="#14213f"/>';
  const CIG = '<path d="M20 47h13" stroke="#f4f7fd" stroke-width="2.800" stroke-linecap="round"/><path d="M31 47h3" stroke="#e0a25a" stroke-width="2.800" stroke-linecap="round"/>';
  const STEAM = (x, y) => `<g fill="none" stroke="#dfe9ff" stroke-width="1.500" stroke-linecap="round"><path class="mk-buhar" d="M${x} ${y}q-3-3 0-6"/><path class="mk-buhar b2" d="M${x + 5} ${y}q-3-3 0-6"/></g>`;
  const PROPS = {
    caykrizi: '<g class="mk-a a1"><g class="mk-o w1">' + POT + HAND(36, 54) + '</g></g><g class="mk-a a2"><g class="mk-o w2" transform="rotate(150 48 48)">' + POT + '</g><path class="mk-tus" d="M8 16v6M8 25v.2M58 14v6M58 23v.2" stroke="#ff5a66" stroke-width="2.600" stroke-linecap="round"/></g><g class="mk-a a3"><g class="mk-o g3">' + POT + STEAM(44, 31) + '</g></g>',
    cakmak: '<g class="mk-a a1 a2">' + CIG + '</g><g class="mk-a a1">' + HAND(46, 54) + HAND(20, 55) + '</g><g class="mk-a a2"><g class="mk-o w2"><rect x="13" y="50" width="7" height="11" rx="1.500" fill="#e5483c" stroke="#14213f" stroke-width="1"/><path class="mk-tus" d="M16 47l-2-3M17 47v-4M18 47l2-3" stroke="#ffd23f" stroke-width="1.500" stroke-linecap="round"/>' + HAND(22, 57) + '</g></g><g class="mk-a a3">' + CIG + '<circle class="mk-kor" cx="19.500" cy="47" r="1.900" fill="#ff7a3c"/>' + STEAM(14, 42) + '</g>',
  };
  const TALES = {
    caykrizi: [
      ['saskin', ['Demlik boş! Demlik niye boş?', 'The teapot is empty! Why is it empty?'], ['Son çayım on dakika önceydi, titriyorum!', 'My last tea was ten minutes ago, I am shaking!']],
      ['kizgin', ['Çay yoksa kurgu da yok, bu kadar basit!', 'No tea, no editing, simple as that!'], ['Bir damla çıksın! Bir damla be!', 'Just one drop! One drop!'], ['Kim içti son bardağı? Ben mi? Olamaz!', 'Who drank the last glass? Me? No way!']],
      ['mutlu', ['Taze demlendi! Hayat geri geldi!', 'Freshly brewed! Life is back!'], ['Oh, kan değerlerim çaya döndü!', 'Ah, my blood is tea again!']],
    ],
    cakmak: [
      ['saskin', ['Çakmak nerede? Demin buradaydı!', 'Where is the lighter? It was right here!'], ['Sigara var, ateş yok. Trajedi bu!', 'I have the smoke but no fire. Tragic!']],
      ['kizgin', ['Yan be! Yan! Kaçıncı çakışım bu?', 'Light up! Come on! How many tries is this?'], ['Çakmağımı kim aldıysa montajdan silerim!', 'Whoever took my lighter gets cut out!']],
      ['', ['Oh, yandı. Şimdi konuşabiliriz.', 'Ah, lit. Now we can talk.'], ['Bir nefes, bir yudum, bir kesim. Düzen bu.', 'A puff, a sip, a cut. That is the system.']],
    ],
  };
  const TALK = {
    molada: [['Bu kaçıncı bardak? Saymayı bıraktım.', 'Which glass is this? I stopped counting.'], ['Çay bitmeden kalkmam, kimse beklemesin!', 'I do not move until the tea is gone!'], ['Damarımda çay dolaşıyor, tahlille sabit!', 'Tea runs in my veins, tests confirm it!'], ['Bardak ince belli olacak, taviz yok!', 'It must be a proper tea glass, no compromise!']],
    keyif: [['Çay, sigara, timeline. Üçlü tamam!', 'Tea, smoke, timeline. The trio is complete!'], ['Bırakacağım bunu. Yarın. Belki öbür gün.', 'I will quit this. Tomorrow. Maybe the day after.'], ['Sen içme sakın, ben zaten çizgiyim!', 'Do not you smoke, I am just a drawing!'], ['Dumanı üflüyorum, ilham geliyor!', 'I blow the smoke, inspiration arrives!']],
    sohbet: [['Çay koydun mu? Koymadıysan konuşmayalım.', 'Did you make tea? If not, we are not talking.'], ['Bugün on dört bardak oldu, daha yeni başladık!', 'Fourteen glasses today, just getting started!'], ['Son sigaram dedim, o üç paket önceydi.', 'I said last one, that was three packs ago.'], ['Çaysız kaldım, elim ayağım titriyor!', 'Out of tea, my hands are shaking!'], ['Maaşımı çay olarak yatırsınlar, razıyım.', 'Pay my salary in tea, I accept.']],
    is: [['Bir yudum çay, on kesim. Hesap bu!', 'One sip, ten cuts. That is the maths!'], ['Sigara ağzımda, iş elimde, karışma!', 'Smoke in my mouth, work in my hands!'], ['Çayı tazele, tempom düşüyor!', 'Refill my tea, I am slowing down!'], ['Masada yer kalmadı, bardaklar kazandı!', 'No room on the desk, the glasses won!'], ['Kül tablası dolmuş, iş de dolu dolu!', 'The ashtray is full, and so is my day!']],
    yorgun: [['Beni bu saatte yalnız çay ayakta tutar!', 'Only tea keeps me standing right now!']],
    bitti: [['Bitti! Üstüne bir çay, bir de sigara!', 'Done! Now a tea and a smoke on top!']],
  };
  const CHAINS = { tiryaki: ['caykrizi', 'molada', 'cakmak', 'keyif'], ocak: ['caykrizi', 'telefon:Abi, çaycı mı? Demlik boşaldı.', 'keyif'] };
  const MAX_GLASS = 5, MAX_BUTT = 6;
  // Is masasi: biten bardaklar solda dizilir, izmaritler sagdaki kul tablasinda birikir
  function desk(teas, butts) {
    const glass = (x, full) => `<g transform="translate(${x} 0)"><path d="M0 14h11l-2 8 2 9H0l2-9z" fill="${full ? '#b23a26' : '#dfe9ff'}" fill-opacity="${full ? 1 : 0.22}" stroke="#dfe9ff" stroke-width="1.200" stroke-linejoin="round"/><path d="M-2 32.500h15" stroke="#aebfe2" stroke-width="1.800" stroke-linecap="round"/></g>`;
    let s = '';
    for (let i = 0; i < Math.min(MAX_GLASS, teas); i++) s += glass(12 + i * 17, false);
    s += '<path d="M214 24h52l-6 10h-40z" fill="#5b6b8f" stroke="#dfe9ff" stroke-width="1.200" stroke-linejoin="round"/>';
    for (let i = 0; i < Math.min(MAX_BUTT, butts); i++) s += `<path d="M${221 + i * 7} 25l${i % 2 ? 3 : -3}-8" stroke="#f4f7fd" stroke-width="2.600" stroke-linecap="round"/>`;
    return s + '<path d="M2 36h276" stroke="#2b3b63" stroke-width="2.600" stroke-linecap="round"/>';
  }
  const EVENTS = {}, SAY = {}, EN = {};
  const tr = (list) => list.map(([a, b]) => { EN[a] = b; return a; });
  for (const n of Object.keys(TALES)) EVENTS[n] = TALES[n].map(([face, ...say]) => ({ face, say: tr(say) }));
  for (const n of Object.keys(TALK)) SAY[n] = tr(TALK[n]);
  Object.assign(EN, { 'bardak çay': 'glasses of tea', 'sigara': 'cigarettes', 'Bu işte': 'This job' });

  const api = { PROPS, EVENTS, SAY, CHAINS, EN, desk };
  root.ACMASCOTTEA = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
