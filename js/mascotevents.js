/* Chat Coliez'in kucuk olaylari: kedi klavyeye oturur, modem yumruklanir, kurye gelir... Her olay 2-3 adimli bir hikayedir.
   Burada yalnizca veri ve secim var (test: tests/mascotevents.test.js); oynatan js/mascotlife.js, cizimleri sayfaya koyan js/mascotplay.js.
   Gorunme: body'deki hal_<ad> sinifi cizimi, adim_<n> sinifi o adimin parcalarini acar. Cizim siniflari: a<n> o adimda gorunur;
   g<n> gelir, c<n> gider, w<n> sallanir, z<n> ziplar, p<n> patlayarak belirir (hareketler index.html'deki figur CSS'inde). */
/* global window, module */
(function (root) {
  'use strict';
  const HAND = (x, y) => `<circle cx="${x}" cy="${y}" r="3.6" fill="#5c8bf0"/>`;
  const DROPS = (cls, color) => `<g class="mk-a ${cls}" fill="${color}"><circle class="o-damla" cx="16" cy="4" r="1.4"/><circle class="o-damla b2" cx="26" cy="5" r="1.4"/><circle class="o-damla b3" cx="37" cy="4" r="1.4"/><circle class="o-damla b2" cx="48" cy="5" r="1.4"/></g>`;
  const CLOUD = (color) => `<path d="M14 3a5 5 0 0 1 1-9.800 8 8 0 0 1 14-3 7 7 0 0 1 12 2 6 6 0 0 1 8 10.800z" fill="${color}"/>`;
  const PROPS = {
    kedi: '<rect class="mk-a a1 a2 a3" x="14" y="57" width="36" height="5.500" rx="2" fill="#14213f" stroke="#dfe9ff" stroke-width="1.300"/><g class="mk-a a2" fill="#ffd23f"><rect class="mk-nota" x="18" y="50" width="4" height="4" rx="1"/><rect class="mk-nota b2" x="24" y="51" width="4" height="4" rx="1"/><rect class="mk-nota b3" x="30" y="50" width="4" height="4" rx="1"/></g><g class="mk-a a1 a2 a3"><g class="mk-o g1 w2 c3"><path d="M52 55q8 0 6-9" fill="none" stroke="#f0a04b" stroke-width="3" stroke-linecap="round"/><path d="M36 57q0-11 9-11t9 11z" fill="#f0a04b"/><path d="M34 37l1-6 4 3h5l4-3 1 6q1 9-7.500 9T34 37z" fill="#f7b566"/><path d="M38 38v1.500M45 38v1.500" stroke="#14213f" stroke-width="1.800" stroke-linecap="round"/><path d="M40.200 42l1.300 1 1.300-1M34 41l-3-.5M49 41l3-.5" fill="none" stroke="#14213f" stroke-width="1" stroke-linecap="round"/></g></g>',
    modem: '<rect x="42" y="50" width="22" height="9" rx="2.500" fill="#f4f7fd" stroke="#14213f" stroke-width="1.200"/><path d="M46 50l-2-9M60 50l2-9" stroke="#dfe9ff" stroke-width="2" stroke-linecap="round"/><g class="mk-a a1 a2" fill="#ff5a66"><circle class="mk-tus" cx="47" cy="54.500" r="1.500"/><circle class="mk-tus b2" cx="52" cy="54.500" r="1.500"/></g><g class="mk-a a3" fill="#3fbf83"><circle cx="47" cy="54.500" r="1.500"/><circle cx="52" cy="54.500" r="1.500"/><circle cx="57" cy="54.500" r="1.500"/></g><g class="mk-a a2"><g class="o-yumruk mk-o">' + HAND(52, 42) + '</g><path d="M42 45l-3-2M44 41l-2-3" stroke="#ffd23f" stroke-width="1.800" stroke-linecap="round"/></g><g class="mk-a a3" fill="none" stroke="#5fe0c0" stroke-width="1.700" stroke-linecap="round"><path class="mk-dalga" d="M49 38q4-4 8 0"/><path class="mk-dalga b2" d="M46 34q7-7 14 0"/></g>',
    kurye: '<g class="mk-a a1"><rect x="46" y="26" width="18" height="36" rx="1.500" fill="#8a5a33" stroke="#5e3b1f" stroke-width="1.300"/><circle cx="49.500" cy="45" r="1.300" fill="#ffd23f"/><g class="mk-dalga" stroke="#ffd23f" stroke-width="1.800" stroke-linecap="round"><path d="M42 33l-3-2M42 38h-4M42 43l-3 2"/></g></g><g class="mk-a a2"><rect x="46" y="26" width="18" height="36" rx="1.500" fill="#0f1d42" stroke="#8a5a33" stroke-width="1.500"/><g class="mk-o g2"><path d="M49 62V50q0-4 6-4t6 4v12z" fill="#e5483c"/><circle cx="55" cy="40" r="5.500" fill="#f2c9a0"/><path d="M48.500 39q0-8 6.500-8t6.500 8z" fill="#f4f7fd"/><path d="M53 41v1M57 41v1" stroke="#14213f" stroke-width="1.500" stroke-linecap="round"/><path d="M53 43.500q2 1.500 4 0" fill="none" stroke="#14213f" stroke-width="1"/></g></g><g class="mk-a a2 a3"><g class="mk-o g2 z3"><path d="M24 48h16l-1.500 13h-13z" fill="#e8c48b"/><path d="M28 48q0-5 4-5t4 5" fill="none" stroke="#b98a4e" stroke-width="1.600"/><path d="M28 55h8" stroke="#e5483c" stroke-width="2.200" stroke-linecap="round"/>' + HAND(23, 54) + HAND(41, 54) + '</g></g><g class="mk-a a3" fill="none" stroke="#f4f7fd" stroke-width="1.500" stroke-linecap="round"><path class="mk-buhar" d="M29 42q-2-2.500 0-5"/><path class="mk-buhar b2" d="M35 42q-2-2.500 0-5"/></g>',
    sinek: '<g class="mk-a a1 a2"><g class="o-ucus"><g fill="#14213f" stroke="#dfe9ff" stroke-width=".8"><ellipse cx="32" cy="8" rx="2.800" ry="2"/></g><g class="mk-tus" fill="#dfe9ff"><ellipse cx="30.500" cy="5" rx="1.500" ry="2.600"/><ellipse cx="34" cy="5" rx="1.500" ry="2.600"/></g></g></g><g class="mk-a a2"><g class="o-yumruk mk-o"><path d="M56 54L50 28" stroke="#b98a4e" stroke-width="2.200" stroke-linecap="round"/><rect x="42" y="14" width="13" height="15" rx="3" fill="#ff8f6b" stroke="#c0492b" stroke-width="1.200"/><path d="M45.500 15v13M49 15v13M43 20h11M43 24h11" stroke="#c0492b" stroke-width=".8"/>' + HAND(56, 54) + '</g></g><g class="mk-a a3"><g fill="#14213f" stroke="#dfe9ff" stroke-width=".8"><ellipse cx="32" cy="22" rx="3.200" ry="2.200"/></g><g class="mk-tus" fill="#dfe9ff"><ellipse cx="29" cy="19.500" rx="2.600" ry="1.400"/><ellipse cx="35" cy="19.500" rx="2.600" ry="1.400"/></g></g>',
    mikrofon: '<g class="mk-a a1 a2"><g class="mk-o w2"><rect x="28.800" y="43" width="6.400" height="13" rx="2" fill="#24407f" stroke="#dfe9ff" stroke-width="1"/><circle cx="32" cy="59" r="5" fill="#c6d2ea" stroke="#14213f" stroke-width="1"/><path d="M28 58h8M29 61h6" stroke="#8fa3cd" stroke-width="1"/>' + HAND(32, 50) + '</g></g><g class="mk-a a2" fill="none" stroke="#ffd23f" stroke-width="2" stroke-linecap="round"><path class="mk-nota" d="M54 14q0-3 3-3t3 3q0 2-3 3.500v1.500M57 22.500v.1"/><path class="mk-nota b2" d="M4 18q0-3 3-3t3 3q0 2-3 3.500v1.500M7 26.500v.1"/></g><g class="mk-a a3"><g class="mk-o p3"><rect x="28.800" y="50" width="6.400" height="13" rx="2" fill="#24407f" stroke="#dfe9ff" stroke-width="1"/><circle cx="32" cy="48.500" r="5" fill="#c6d2ea" stroke="#14213f" stroke-width="1"/><path d="M28 47.500h8M29 50.500h6" stroke="#8fa3cd" stroke-width="1"/>' + HAND(32, 56.5) + '</g><g fill="none" stroke="#5fe0c0" stroke-width="1.700" stroke-linecap="round"><path class="mk-dalga" d="M41 45q2.500 4 0 8"/><path class="mk-dalga b2" d="M23 45q-2.500 4 0 8"/></g></g>',
    sandalye: '<g class="mk-o w2" fill="none" stroke-linecap="round"><path d="M10 38v16q0 3 3 3h38q3 0 3-3V38" stroke="#24407f" stroke-width="5"/><path d="M10 38v16q0 3 3 3h38q3 0 3-3V38" stroke="#5f8ff5" stroke-width="1.400"/><path d="M32 58v3M24 63h16" stroke="#dfe9ff" stroke-width="2"/></g><g class="mk-a a2" stroke="#ffd23f" stroke-width="1.800" stroke-linecap="round"><g class="mk-dalga"><path d="M4 30l-3-3M4 24l-1-4M60 30l3-3M60 24l1-4"/></g></g><g class="mk-a a3" fill="#ffd23f"><circle class="mk-tus" cx="20" cy="8" r="1.700"/><circle class="mk-tus b2" cx="32" cy="4" r="1.700"/><circle class="mk-tus" cx="44" cy="8" r="1.700"/></g>',
    ayna: '<g><path d="M8 44v12" stroke="#b98a4e" stroke-width="3.400" stroke-linecap="round"/><ellipse cx="8" cy="33" rx="8.500" ry="11" fill="#b98a4e"/><ellipse cx="8" cy="33" rx="6.500" ry="9" fill="#bfe3ff"/><path d="M4 32l5-6M6 37l6-7" stroke="#fff" stroke-width="1.500" stroke-linecap="round"/>' + HAND(8, 52) + '</g><g class="mk-a a2"><g class="o-tarak"><path d="M24 9h16v4H24z" fill="#ff8f6b"/><path d="M26 13v3.500M29 13v3.500M32 13v3.500M35 13v3.500M38 13v3.500" stroke="#ff8f6b" stroke-width="1.500"/>' + HAND(42, 11) + '</g></g><g class="mk-a a3" fill="#ffd23f"><path class="mk-o mk-tus" d="M17 18l1.200 3 3 1.200-3 1.200-1.200 3-1.200-3-3-1.200 3-1.200z"/><path class="mk-o mk-tus b2" d="M54 12l1.200 3 3 1.200-3 1.200-1.200 3-1.200-3-3-1.200 3-1.200z"/></g>',
    cicek: '<path d="M43 52h17l-2.500 11h-12z" fill="#c0592b"/><path d="M42 50h19v4H42z" fill="#d9713f"/><g class="mk-a a1 a2"><g class="mk-o w1"><path d="M51.500 50q1-10 8-9" fill="none" stroke="#5a9a57" stroke-width="2.200" stroke-linecap="round"/><circle cx="60" cy="43" r="3" fill="#b77a9c"/></g></g><g class="mk-a a2"><g class="mk-o w2"><path d="M22 42h14v11H22z" fill="#4cc38a"/><path d="M36 49l9-13" stroke="#4cc38a" stroke-width="3" stroke-linecap="round"/><path d="M22 44q-6 0-6 4t6 3" fill="none" stroke="#2f8f63" stroke-width="2"/>' + HAND(17, 48) + '</g><g fill="#8fd3ff"><circle class="o-damla kisa" cx="47" cy="37" r="1.300"/><circle class="o-damla kisa b2" cx="50" cy="38" r="1.300"/></g></g><g class="mk-a a3"><g class="mk-o p3"><path d="M51.500 50V36M51.500 45q-6-1-6-5M51.500 43q6-1 6-5" fill="none" stroke="#3fbf83" stroke-width="2.200" stroke-linecap="round"/><g fill="#ff8fb8"><circle cx="51.500" cy="25" r="3.600"/><circle cx="46.500" cy="29" r="3.600"/><circle cx="56.500" cy="29" r="3.600"/><circle cx="48.500" cy="34" r="3.600"/><circle cx="54.500" cy="34" r="3.600"/></g><circle cx="51.500" cy="30" r="3.200" fill="#ffd23f"/></g></g>',
    kahve: '<g class="mk-o w2"><path d="M42 30h20v32H42z" fill="#39404f" stroke="#dfe9ff" stroke-width="1.200"/><path d="M45 44h14v14H45z" fill="#0f1522"/><path d="M49 44h6v3h-6z" fill="#aebfe2"/><circle cx="47" cy="36" r="1.600" fill="#ff5a66"/><circle class="mk-tus" cx="52" cy="36" r="1.600" fill="#ffd23f"/><circle cx="57" cy="36" r="1.600" fill="#3fbf83"/></g><path d="M48 52h8v4q0 2-2 2h-4q-2 0-2-2z" fill="#f4f7fd"/><g class="mk-a a2" fill="none" stroke="#dfe9ff" stroke-width="2" stroke-linecap="round"><path class="mk-buhar" d="M46 28q-3-3 0-7"/><path class="mk-buhar b2" d="M52 28q-3-3 0-7"/><path class="mk-buhar" d="M58 28q-3-3 0-7"/></g><g class="mk-a a3" fill="#fff"><g class="mk-o p3"><circle cx="46" cy="54" r="3.500"/><circle cx="52" cy="50" r="4.500"/><circle cx="58" cy="54" r="3.500"/><circle cx="43" cy="60" r="3"/><circle cx="60" cy="60" r="3"/></g><circle cx="28" cy="41" r="2.200"/><circle cx="36" cy="40" r="1.600"/></g>',
    fal: '<ellipse cx="32" cy="61" rx="13" ry="2.800" fill="#dfe9ff"/><g class="mk-a a1"><g class="mk-o w1"><path d="M24 60l2-11h12l2 11z" fill="#f4f7fd"/><path d="M26 54h12" stroke="#e5483c" stroke-width="1.500"/>' + HAND(23, 53) + '</g></g><g class="mk-a a2 a3"><path d="M23 47h18l-2 11h-14z" fill="#f4f7fd"/><ellipse cx="32" cy="47" rx="9" ry="2.600" fill="#5e3b1f"/><path d="M27 47q3-2 5 0t5-.5" fill="none" stroke="#c99a5b" stroke-width="1.100"/>' + HAND(22, 53) + HAND(42, 53) + '</g><g class="mk-a a2" fill="none" stroke="#dfe9ff" stroke-width="1.500" stroke-linecap="round"><path class="mk-buhar" d="M29 43q-2-2.500 0-5"/><path class="mk-buhar b2" d="M35 43q-2-2.500 0-5"/></g><g class="mk-a a3" fill="#ffd23f"><path class="mk-nota" d="M10 22l1.200 3 3 1.200-3 1.200-1.200 3-1.200-3-3-1.200 3-1.200z"/><path class="mk-nota b2" d="M54 18l1.200 3 3 1.200-3 1.200-1.200 3-1.200-3-3-1.200 3-1.200z"/><path class="mk-nota b3" d="M58 36l1 2.400 2.400 1-2.400 1-1 2.400-1-2.400-2.400-1 2.400-1z"/></g>',
    balon: '<g class="mk-a a1"><g class="mk-o o-sis"><ellipse cx="32" cy="51" rx="5" ry="5.500" fill="#ff5a66"/><path d="M30.500 48.500q-1.500 1.500-1 3" fill="none" stroke="#fff" stroke-width="1.200" stroke-linecap="round"/></g></g><g class="mk-a a2"><g class="mk-o o-sis"><ellipse cx="32" cy="53" rx="13" ry="12" fill="#ff5a66"/><path d="M24 48q-3 4-1 8" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/></g></g><g class="mk-a a3"><g class="mk-o p3"><path d="M32 42v-4M42 45l3-3M22 45l-3-3M45 54h5M19 54h-5M41 61l3 3M23 61l-3 3" stroke="#ffd23f" stroke-width="2.200" stroke-linecap="round"/><path d="M27 50l3 3-4 1zM38 49l-2 4 4 1zM31 58l2-3 2 4z" fill="#ff5a66"/></g></g>',
    yagmur: '<g class="mk-a a1 a2 a3"><g class="mk-o g1 c3">' + CLOUD('#8fa3cd') + '</g></g>' + DROPS('a1 a2', '#8fd3ff') + '<g class="mk-a a2 a3"><g class="mk-o p2 w3"><path d="M54 62V22" stroke="#b98a4e" stroke-width="2.200" stroke-linecap="round"/><path d="M2 24Q8 4 32 4t30 20q-5-4-10 0-5-4-10 0-5-4-10 0-5-4-10 0-5-4-10 0-5-4-10 0z" fill="#ff5a66"/><path d="M22 24Q24 8 32 4q8 4 10 20-5-4-10 0-5-4-10 0z" fill="#ffd23f"/>' + HAND(54, 50) + '</g></g>',
    kar: '<g class="mk-a a1 a2 a3"><g class="mk-o g1">' + CLOUD('#dfe9ff') + '</g></g>' + DROPS('a1 a2 a3', '#fff') + '<g class="mk-a a2 a3"><path d="M17 47q15 9 30 0l1 5q-16 9-32 0z" fill="#e5483c"/><path d="M38 52l6-1 1 11h-7z" fill="#c0392b"/><path d="M39 58h6" stroke="#ffd23f" stroke-width="1.600"/></g><g class="mk-a a3"><g class="mk-o p3"><circle cx="57" cy="56" r="7" fill="#fff"/><circle cx="57" cy="45" r="5" fill="#fff"/><path d="M53 40h8M54.500 40v-4h5v4z" fill="#14213f" stroke="#14213f" stroke-width="1.500"/><circle cx="55.300" cy="44" r=".8" fill="#14213f"/><circle cx="58.700" cy="44" r=".8" fill="#14213f"/><path d="M57 45.500l4 1-4 .8z" fill="#ff8f3c"/></g></g>',
    pijama: '<g class="mk-o w1"><path d="M17 20Q20 4 36 6q14 2 17 15-5-6-10-6-2 5-26 5z" fill="#7b61c9"/><path d="M16 20q15-7 30-3" fill="none" stroke="#f4f7fd" stroke-width="4" stroke-linecap="round"/><circle cx="53" cy="23" r="3.400" fill="#f4f7fd"/></g><g class="mk-a a2 a3"><g class="mk-o g2"><path d="M8 4a7 7 0 1 0 7 9A6.500 6.500 0 0 1 8 4z" fill="#ffd23f"/></g><circle class="mk-tus" cx="3" cy="24" r="1" fill="#fff"/><circle class="mk-tus b2" cx="60" cy="8" r="1.200" fill="#fff"/></g><g class="mk-a a3" fill="none" stroke="#dfe9ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path class="mk-nota" d="M56 34h5l-5 6h5"/><path class="mk-nota b2" d="M56 34h5l-5 6h5"/></g>',
    tatil: '<g class="mk-o p1"><path d="M17 28h13v5q0 5-5.500 5T18 33zM34 28h13l-1 5q-1 5-6.500 5T34 33z" fill="#0a1226" stroke="#ffd23f" stroke-width="1.300" stroke-linejoin="round"/><path d="M30 29.500h4M20 31l3-1.500M37 31l3-1.500" stroke="#dfe9ff" stroke-width="1.300" stroke-linecap="round"/></g><g class="mk-a a2 a3"><g class="mk-o g2"><path d="M44 44h12l-2 15h-8z" fill="#ffe27a" stroke="#f4f7fd" stroke-width="1.300"/><path d="M51 44l4-9" stroke="#ff5a66" stroke-width="1.800" stroke-linecap="round"/><circle cx="45" cy="44" r="4" fill="#ffd23f" stroke="#f4f7fd" stroke-width="1.200"/><path d="M47 49h3v3h-3zM51 52h3v3h-3z" fill="#fff" opacity=".8"/>' + HAND(44, 53) + '</g></g><g class="mk-a a3"><g class="mk-o p3"><circle cx="6" cy="8" r="5" fill="#ffd23f"/><path class="mk-tus" d="M6-1v-3M15 8h3M12.500 1.500l2-2M12.500 14.500l2 2M6 17v3" stroke="#ffd23f" stroke-width="1.800" stroke-linecap="round"/></g></g>',
    kutlama: '<g class="mk-o p1"><path d="M22 16L32-6l10 22q-10 4-20 0z" fill="#ff5a66"/><path d="M26 8q6 3 12 0M23.500 14q8.500 4 17 0" fill="none" stroke="#ffd23f" stroke-width="2"/><circle cx="32" cy="-6" r="3" fill="#ffd23f"/></g><g><rect class="o-konfeti" x="6" y="0" width="3" height="4" fill="#5fe0c0"/><rect class="o-konfeti b2" x="16" y="-4" width="3" height="4" fill="#ffd23f"/><rect class="o-konfeti b3" x="48" y="-3" width="3" height="4" fill="#ff8fb8"/><rect class="o-konfeti b2" x="56" y="1" width="3" height="4" fill="#9dbcff"/></g><g class="mk-a a2"><g class="mk-o o-alkis">' + HAND(27, 55) + '</g><g class="mk-o o-alkis ters">' + HAND(37, 55) + '</g></g>',
    teselli: '<g class="mk-a a1"><g class="mk-o g1"><path d="M46 16a4 4 0 0 1 0-8 5.500 5.500 0 0 1 10-2 4.500 4.500 0 0 1 4 10z" fill="#8fa3cd"/></g><path class="mk-ter" d="M53 18q2 3 0 4-2-1 0-4z" fill="#8fd3ff"/></g><g class="mk-a a2 a3"><g class="mk-o p2 w3"><path d="M32 62C20 54 22 46 27 46q3.500 0 5 3.500 1.500-3.500 5-3.500c5 0 7 8-5 16z" fill="#ff5a77"/><path d="M26.500 49.500q-1 1.500-.3 3.500" fill="none" stroke="#fff" stroke-width="1.400" stroke-linecap="round"/>' + HAND(21, 55) + HAND(43, 55) + '</g></g>',
  };
  // Adimlar sirayla oynar: face figurun yuzu (js/mascotplay.js FACES; bos: olagan), say o adimda soylenebilecekler
  const EVENTS = {
    kedi: [
      { face: 'saskin', say: ['Aa, kedi geldi! Kimin bu?', 'Pisi pisi! Yok, oraya değil!'] },
      { face: 'saskin', say: ['Klavyeye oturdu, yazıyı o yazıyor!', 'Kalk oradan, başlığa patisiyle bastı!'] },
      { face: 'mutlu', say: ['Hadi güzelim, kurgu bitince oynarız.', 'Gitti ama tüyünü hatıra bıraktı.'] },
    ],
    modem: [
      { face: 'saskin', say: ['İnternet mi gitti, bana mı öyle geldi?', 'Modem bana kötü kötü bakıyor.'] },
      { face: '', say: ['Bir tane vurayım, dedem böyle yapardı.', 'Kendine gel, modem! Pat, pat!'] },
      { face: 'mutlu', say: ['Işıklar yandı! Ben bu işin ustasıyım.', 'Oldu galiba. Kimse görmedi, değil mi?'] },
    ],
    kurye: [
      { face: 'saskin', say: ['Kapı çalıyor! Döner mi geldi yoksa?', 'Tak tak! Kokusu önden geldi bile.'] },
      { face: 'mutlu', say: ['Hoş geldin kurye kardeş, zahmet oldu!', 'Üstü kalsın! Üstü yoksa da kalsın.'] },
      { face: 'mutlu', say: ['Paket sıcacık! Sofrayı kuruyorum.', 'Sosu dökülmemiş, bu kurye altın değerinde.'] },
    ],
    sinek: [
      { face: 'saskin', say: ['Vızz... Kim vızıldıyor orada?', 'Bir sinek var, mikrofona da girer bu!'] },
      { face: '', say: ['Dur kaçma, konuşup anlaşalım!', 'Sola kaçtı, sağa kaçtı, çok hızlı bu!'] },
      { face: 'donmus', say: ['Kafama kondu, değil mi? Söyle, alınmam.', 'Tamam, sen kazandın. Kirayı bölüşürüz.'] },
    ],
    mikrofon: [
      { face: 'mutlu', say: ['Ses kontrol, bir, iki, bir, iki!', 'Sayın seyirciler, yayına hoş geldiniz!'] },
      { face: 'saskin', say: ['Niye kimse duymuyor? Ses gitmiyor!', 'Bozuk mu bu? Dün çalışıyordu.'] },
      { face: 'mutlu', say: ['Ters tutuyormuşum. Bunu keselim, olur mu?', 'Aa, tersmiş! Sen bir şey görmedin.'] },
    ],
    sandalye: [
      { face: '', say: ['Sandalyem bugün biraz kaygan.', 'Şöyle bir yayılayım, oh!'] },
      { face: 'saskin', say: ['Kayıyorum, tutun beni! Gidiyorum!', 'Eyvah, yer çekimi beni buldu!'] },
      { face: 'mutlu', say: ['Düşmedim, yere yakından baktım yalnızca.', 'Bu sahneyi ağır çekimde koyalım!'] },
    ],
    ayna: [
      { face: 'mutlu', say: ['Ayna ayna, söyle bana...', 'Yayına çıkmadan bir bakım şart.'] },
      { face: '', say: ['Saçımı sağa mı tarasam, sola mı?', 'Kulaklık saçı bozuyor, çok dertliyim.'] },
      { face: 'mutlu', say: ['Saçım yokmuş ama tarak yakıştı!', 'Kapak fotoğrafına hazırım!'] },
    ],
    cicek: [
      { face: 'saskin', say: ['Çiçeğim boynunu bükmüş, kıyamam.', 'Seni ihmal ettim, affet beni çiçeğim.'] },
      { face: '', say: ['İç bakalım, buz gibi su!', 'Yavaş yavaş, hıçkırık tutmasın.'] },
      { face: 'mutlu', say: ['Açtı! Kanal da böyle büyür işte.', 'Şuna bak, bana gülümsedi!'] },
    ],
    kahve: [
      { face: 'mutlu', say: ['Bugün kahve makinesini ben kullanacağım.', 'Çaya ihanet değil bu, küçük bir kaçamak.'] },
      { face: 'saskin', say: ['Niye titriyor bu? Kalkışa mı geçiyor?', 'Düğmelerin hepsine bastım, hata bende.'] },
      { face: 'mutlu', say: ['Bir damla kahve, üç bardak köpük!', 'Çay hiç böyle nazlanmazdı.'] },
    ],
    fal: [
      { face: '', say: ['Kapat fincanı, falına bakayım.', 'Neyse hâlin, çıksın falın!'] },
      { face: 'saskin', say: ['Burada bir yol var, ucu kurguya çıkıyor.', 'Bir kuş görüyorum, haber getiriyor.'] },
      { face: 'mutlu', say: ['Üç vakte kadar bir yorum gelecek!', 'Fal bu, sen yine de güzel kurgula.'] },
    ],
    balon: [
      { face: 'mutlu', say: ['Balon şişiriyorum, geri çekil!', 'Ciğerlerim bu iş için doğmuş.'] },
      { face: 'saskin', say: ['Biraz daha, biraz daha...', 'Büyüdü, büyüdü, dur mu desem?'] },
      { face: 'donmus', say: ['Pat! Ödüm koptu!', 'Patladı! Bunun sesini sakla, lazım olur.'] },
    ],
    yagmur: [
      { face: 'saskin', say: ['Bir bulut geldi, tam da tepeme!', 'Islanıyorum, panelin çatısı mı akıyor?'] },
      { face: 'mutlu', say: ['Şemsiyem hep yanımda, tedbirli çocuğum.', 'Aç şemsiyeyi, keyfini çıkar!'] },
      { face: 'mutlu', say: ['Bulut benimmiş, dışarısını bilmem.', 'Geçti gitti, bir de gökkuşağı olsaydı.'] },
    ],
    kar: [
      { face: 'mutlu', say: ['Aa, bana özel kar yağıyor!', 'Dilimi çıkarsam kar tanesi yakalar mıyım?'] },
      { face: '', say: ['Atkımı taktım, annem görse sevinirdi.', 'Ellerim dondu, klavye buz pistine döndü.'] },
      { face: 'mutlu', say: ['Kardan adam yaptım, adı Render.', 'Bu da bizim yeni kurgu yardımcımız!'] },
    ],
    pijama: [
      { face: '', say: ['Gece oldu, takkemi taktım.', 'Pijama saati geldi, resmiyeti bıraktım.'] },
      { face: '', say: ['Ay da çıkmış, bizi izliyor.', 'Koyun sayacaktım, klip saymaya başladım.'] },
      { face: 'mutlu', say: ['Hadi projeyi kaydet, yarın devam ederiz.', 'Uyku da kurguya dahildir, bilesin.'] },
    ],
    tatil: [
      { face: 'mutlu', say: ['Hafta sonu geldi, gözlüğümü taktım!', 'Bugün tatil havasındayım.'] },
      { face: 'mutlu', say: ['Şezlongu kurdum, sıra limonatada.', 'Limonatam geldi, buzu bol!'] },
      { face: '', say: ['Sen çalış, ben sana manzara olurum.', 'Kum yok ama hayal gücü bedava.'] },
    ],
    kutlama: [
      { face: 'mutlu', say: ['Bitti! Şapkamı takın, kutlama var!', 'İş tamam! Konfetiler benden!'] },
      { face: 'mutlu', say: ['Eline sağlık, ortak! Harika iş çıkardık.', 'Bu iş bir alkışı hak etti!'] },
    ],
    teselli: [
      { face: 'saskin', say: ['Olmadı mı? Üzülme, hallederiz.', 'Tüh, takıldık. Ama ben buradayım.'] },
      { face: '', say: ['Bir nefes al, sonra bir daha deneriz.', 'Ne yazdığına bir bakalım, belki kolaydır.'] },
      { face: 'mutlu', say: ['Takılırsan bana sor, birlikte çözeriz.', 'En iyi kurgular ikinci denemede çıkar.'] },
    ],
  };
  // Kullanicinin yaptiklarina tepkiler ve ek laflar (js/mascotlife.js kendi listelerine katar)
  const SAY = {
    sekmeler: ['Sekmeler başımı döndürdü, ne arıyoruz?', 'Bir o sekme, bir bu sekme... Kayboldun mu?', 'Aradığını bana söyle, birlikte bulalım.', 'Sekme sekme geziyoruz, bir yerde çay içelim.'],
    hizli: ['Tamam, tamam! Ben zil değilim!', 'Bu ne hız? Parmağına sağlık!', 'Dur, gıdıklanmaktan kod yazamıyorum!', 'Bir tık daha atarsan düğmeye dönüşeceğim!'],
    ozledi: ['Nerelerdeydin? Çayın buz gibi oldu!', 'Sonunda! Tozumu alacak kimse kalmamıştı.', 'Yokluğunda paneli ben bekledim.', 'Döndün ya, gerisi önemli değil!'],
    birak: ['Bunu sonra bitiririm, iş geldi!', 'Eğlence bitti, kolları sıvıyorum!', 'Bir dakika, hemen işin başına geçiyorum!'],
    sohbet: ['Kedi uğradı mı buraya? Klavye tüy içinde.', 'Şansım yaver giderse dönerin yanına turşu gelir.', 'Sandalyemle aramız biraz limoni.', 'Bir gün kendi çizgi filmim olacak.', 'Kliplerin sıraya girişini izlemek çok huzurlu.', 'Şimdi bir simit olsa, çayın yanına...'],
  };
  // Birbirine baglanan haller. 'telefon:<ilk soz>' o gorusmeyi acar; otekiler olay ya da js/mascotlife.js'deki halin adi
  const CHAINS = {
    siparis: ['telefon:Usta, kolay gelsin, dönerci mi orası?', 'kurye', 'doner', 'molada', 'keyif'],
    baglanti: ['modem', 'telefon:Alo, internet servisi mi? Hızım düştü.', 'oyun'],
    islak: ['yagmur', 'hapsir', 'molada'],
    kis: ['kar', 'hapsir', 'keyif'],
    patili: ['kedi', 'telefon:Alo, veteriner mi? Kedi klavyeyi sevdi.', 'molada'],
    bakim: ['telefon:Alo, berber mi? Saç kestireceğim.', 'ayna', 'mikrofon'],
    bahce: ['telefon:Alo, çiçekçi mi? Bir saksı lazım.', 'cicek', 'sinek'],
    kahvalti: ['kahve', 'fal', 'balon'],
    dusus: ['sinek', 'sandalye', 'telefon:Doktor Bey, müsait misiniz?'],
  };
  const CHAIN_ODDS = 0.4, RAGE_ODDS = 0.55;   // olaylarin yaridan cogu sinirli kurgu derdi
  // Yalnizca zamani gelince: takke gece, gunes gozlugu hafta sonu. Kutlama ve teselli isin sonucuna baglidir, kendiliginden gelmez
  const REPLY = ['kutlama', 'teselli'];
  const fits = (name, date) => (name === 'pijama' ? date.getHours() < 5 : name === 'tatil' ? [0, 6].includes(date.getDay()) : !REPLY.includes(name));
  // Siradaki olay ya da zincir. recent: son oynananlar (en yenisi sonda); listenin yarisi donmeden ayni olay gelmez
  function choose(recent, date, rnd, rnd2) {
    const pool = rnd < CHAIN_ODDS ? Object.keys(CHAINS) : Object.keys(EVENTS).filter((n) => fits(n, date));
    const rage = pool.filter((n) => RAGE && (RAGE.EVENTS[n] || RAGE.CHAINS[n])), calm = pool.filter((n) => !rage.includes(n)), turn = (rnd * 1e4) % 1 < RAGE_ODDS && rage.length ? rage : calm;
    const old = recent.slice(-Math.floor(Object.keys(EVENTS).length / 2)), fresh = turn.filter((n) => !old.includes(n)), other = pool.filter((n) => !old.includes(n));
    const list = fresh.length ? fresh : other.length ? other : pool, name = list[Math.min(list.length - 1, Math.floor(rnd2 * list.length))];
    const queue = CHAINS[name] || [name];
    return { queue, recent: recent.concat(name, queue.filter((q) => EVENTS[q] && q !== name)).slice(-Object.keys(EVENTS).length) };
  }
  // Sinirli kurgu dertleri ayri dosyada: js/mascotrage.js
  const RAGE = root.ACMASCOTRAGE || (typeof require === 'function' && typeof module !== 'undefined' && module.exports ? require('./mascotrage.js') : null);
  // Cay ve sigara tiryakiligi: js/mascottea.js
  const TEA = root.ACMASCOTTEA || (typeof require === 'function' && typeof module !== 'undefined' && module.exports ? require('./mascottea.js') : null);
  [RAGE, TEA].filter(Boolean).forEach((X) => {
    Object.assign(PROPS, X.PROPS); Object.assign(EVENTS, X.EVENTS); Object.assign(CHAINS, X.CHAINS);
    Object.keys(X.SAY).forEach((k) => { SAY[k] = (SAY[k] || []).concat(X.SAY[k]); });
    if (root.ACI18N) Object.assign(root.ACI18N.EN, X.EN);
  });
  // Art arda yapilan hareket mi (sekme degistirme, figure tiklama)? times: anlar (ms)
  const burst = (times, now, count, ms) => times.filter((t) => now - t < ms).length >= count;

  const api = { PROPS, EVENTS, CHAINS, SAY, fits, choose, burst };
  root.ACMASCOTEVENTS = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
