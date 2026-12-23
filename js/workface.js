// Is penceresi: suren isi Chat Coliez yapiyormus gibi gosterir (baslik + o ise ozel laflar).
(function (root) {
  'use strict';
  // [anahtar, islem adimindan / basligindan taniyan kalip (TR ve EN), baslik, laflar]; ilk uyan gecerli
  const WORK = [
    ['yukle', /yükleniyor|model hazır|loading|warming/i, ['Chat Coliez hazırlanıyor', 'Chat Coliez is getting ready'], [
      ['Bir saniye, beynimi takıyorum!', 'One second, plugging my brain in!'], ['Kollarımı sıvadım, geliyorum!', 'Sleeves rolled up, here I come!'], ['Isınma turu bu, birazdan uçarız.', 'Warm-up lap, we will fly soon.']]],
    ['ciz', /kapak|çizil|çizim|\bkare|\blogo|cover|draw|paint|frame/i, ['Chat Coliez kapak çiziyor', 'Chat Coliez is drawing covers'], [
      ['Fırçamı aldım, kimse kıpırdamasın!', 'Brush in hand, nobody move!'], ['Bu kapağa ben bile tıklarım!', 'Even I would click this cover!'], ['Işık biraz daha sola... Tamam, oldu!', 'Light a bit to the left... There, done!'], ['Sanatçıya karışılmaz, uzak dur!', 'Never disturb an artist, stand back!'], ['Parmağıma boya bulaştı, yok bir şey.', 'Paint on my finger, never mind.'], ['Her kapağa ayrı sahne, tekrar bana yakışmaz!', 'A new scene for every cover, I never repeat!']]],
    ['dinle', /dinle|yazıya|transkript|konuşma|fısıltı|ses(?:\s|i|ler)|analiz|listen|transcri|speech|whisper|audio|analy/i, ['Chat Coliez dinliyor', 'Chat Coliez is listening'], [
      ['Şşşt! Seni dinliyorum!', 'Shhh! I am listening to you!'], ['Burada ne dedin sen? Geri sarıyorum!', 'What did you say here? Rewinding!'], ['Fısıldasan da duyarım, kulaklık bende!', 'I hear whispers too, I have the headphones!'], ['Orada güldün, not aldım.', 'You laughed there, noted.'], ['Kim öksürdü? Kendini belli etsin!', 'Who coughed? Show yourself!']]],
    ['yaz', /yazıl|başlık|açıklama|etiket|denetle|metin|writ|title|description|tags|proofread|text/i, ['Chat Coliez yazıyor', 'Chat Coliez is writing'], [
      ['Yazıyorum, omzumun üstünden bakma!', 'I am writing, stop reading over my shoulder!'], ['Bu cümleyi üç kere sildim, dördüncü iyi!', 'Deleted this sentence three times, the fourth is good!'], ['İlham geldi, kapıyı açın!', 'Inspiration is here, open the door!'], ['Virgül mü, nokta mı? Bu iş beni bitirecek!', 'Comma or period? This will finish me!'], ['Okuyunca gözün dolacak, söyleyeyim.', 'You will get teary reading this, fair warning.'], ['Başlığı buldum galiba! Yok, daha iyisi var!', 'Got the title! No, there is a better one!']]],
    ['kes', /kes(?:im|iliyor|iyor|me)|sessizlik|\bcut|silence/i, ['Chat Coliez kesiyor', 'Chat Coliez is cutting'], [
      ['Makas bende, sessizlikler düşünsün!', 'I have the scissors, silences beware!'], ['Bu boşluk kime ait? Kestim gitti!', 'Whose gap is this? Snip, gone!'], ['Timeline\u0027a dokunma, parmağın kesilir!', 'Hands off the timeline, mind your fingers!'], ['Kelimelerin güvende, boşluklar değil!', 'Your words are safe, the gaps are not!']]],
    ['ara', /aran|aranıyor|bulun|seçil|okun|search|find|pick|read/i, ['Chat Coliez arıyor', 'Chat Coliez is searching'], [
      ['Büyüteci aldım, iz sürüyorum!', 'Magnifier in hand, on the trail!'], ['En komik yeri bulmadan dönmem!', 'I will not return without the funniest part!'], ['Soğuk... Soğuk... Sıcak! Buldum galiba!', 'Cold... Cold... Hot! I think I got it!']]],
    ['ekle', /eklen|yerleştir|dışa|çıkar|hazırlan|import|export|adding|placing|prepar/i, ['Chat Coliez yapıyor', 'Chat Coliez is on it'], [
      ['Taşıyorum, yol verin!', 'Carrying stuff, make way!'], ['Yerine tam oturdu, bak bu iş böyle yapılır!', 'Fits perfectly, that is how it is done!'], ['Paketliyorum, kurdele ister misin?', 'Wrapping it up, want a ribbon?']]],
  ];
  const REST = ['calis', null, ['Chat Coliez çalışıyor', 'Chat Coliez is working'], []];
  // Adim (o an yapilan) isin adindan once gelir
  const find = (step, title) => WORK.find((w) => w[1].test(step || '')) || WORK.find((w) => w[1].test(title || '')) || REST;
  const head = (step, title) => find(step, title)[2][0];
  const kind = (step, title) => find(step, title)[0];
  const lines = (step, title) => find(step, title)[3].map((x) => x[0]);
  const EN = {};
  WORK.concat([REST]).forEach((w) => { EN[w[2][0]] = w[2][1]; w[3].forEach((x) => { EN[x[0]] = x[1]; }); });
  if (root.ACI18N) Object.assign(root.ACI18N.EN, EN);
  const api = { head, kind, lines, EN, WORK };
  root.ACWORK = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
