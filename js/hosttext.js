// Premiere tarafindan (jsx) gelen hata metinleri orada ASCII yazilir (ExtendScript dosya kodlamasi yuzunden).
// Burada kullanicinin gordugu duzgun Turkce / Ingilizce cumleye cevrilir. {}: degisen parca (track adi vb.)
(function (root) {
  'use strict';
  const TABLE = [
    ['Aktif sequence yok.', 'Açık bir sequence yok. Önce videonun sequence\'ini aç.', 'No sequence is open. Open your video\'s sequence first.'],
    ['Timeline icinde konusma/ses kliplerini sec (ya da kaynak olarak bir A track sec).', 'Timeline\'da konuşmanın olduğu klipleri seç (ya da kaynak olarak bir ses track\'i seç).', 'Select the clips with speech on the timeline (or pick an audio track as the source).'],
    ['Ses track A{} yok.', 'A{} ses track\'i yok. Kaynak ayarından başka bir track seç.', 'Audio track A{} does not exist. Pick another track in the source setting.'],
    ['A{} track bos.', 'A{} ses track\'i boş. Videonu timeline\'a ekleyip tekrar dene.', 'Audio track A{} is empty. Add your video to the timeline and try again.'],
    ['Track yok.', 'Bu track yok.', 'This track does not exist.'],
    ['Aktif sequence degisti, islem durduruldu.', 'Açık sequence değişti, işlem durduruldu. Doğru sequence\'i açıp tekrar dene.', 'The active sequence changed, so the job was stopped. Open the right sequence and try again.'],
    ['Aktif sequence degisti.', 'Açık sequence değişti. Doğru sequence\'i açıp tekrar dene.', 'The active sequence changed. Open the right sequence and try again.'],
    ['Alt sequence olusturulamadi.', 'Alt sequence oluşturulamadı.', 'Could not create the subsequence.'],
    ['Altyazi katmani dosyasi bulunamadi.', 'Altyazı katmanı dosyası bulunamadı.', 'Subtitle layer file not found.'],
    ['Altyazi katmani icin bos video track\'i eklenemedi. Ustte bos bir video track\'i acip tekrar dene.', 'Altyazı katmanı için boş video track\'i eklenemedi. Üstte boş bir video track\'i açıp tekrar dene.', 'Could not add an empty video track for the subtitle layer. Add an empty video track on top and try again.'],
    ['Altyazi katmani projeye aktarilamadi.', 'Altyazı katmanı projeye aktarılamadı.', 'Could not import the subtitle layer into the project.'],
    ['Basta zaten fragman var; ikinci kez eklenmedi.', 'Başta zaten fragman var, ikinci kez eklenmedi.', 'There is already a teaser at the start, so another one was not added.'],
    ['Bos track bulunamadi.', 'Boş track bulunamadı. Timeline\'a boş bir track ekleyip tekrar dene.', 'No empty track found. Add an empty track to the timeline and try again.'],
    ['Bu surumde sequence.clone() yok.', 'Bu Premiere sürümü sequence kopyalamayı desteklemiyor.', 'This Premiere version cannot duplicate sequences.'],
    ['Dosya bulunamadi.', 'Dosya bulunamadı.', 'File not found.'],
    ['Dosya projeye aktarilamadi.', 'Dosya projeye aktarılamadı.', 'Could not import the file into the project.'],
    ['Fragman icin an yok.', 'Fragman için uygun an yok.', 'There is no suitable moment for the teaser.'],
    ['Fragman sequence\'i olusturulamadi.', 'Fragman sequence\'i oluşturulamadı.', 'Could not create the teaser sequence.'],
    ['Fragman timeline\'a eklenemedi.', 'Fragman timeline\'a eklenemedi.', 'Could not add the teaser to the timeline.'],
    ['Gecis bulunamadi: {}', 'Geçiş bulunamadı: {}', 'Transition not found: {}'],
    ['Kilitli track var ({}): kilidi acip tekrar dene.', 'Kilitli track var ({}): kilidi açıp tekrar dene.', 'A track is locked ({}): unlock it and try again.'],
    ['Klasor yok.', 'Klasör yok.', 'Folder not found.'],
    ['Klip timeline\'a yerlesmedi.', 'Klip timeline\'a yerleşmedi.', 'The clip could not be placed on the timeline.'],
    ['Kopya sequence olusturulamadi.', 'Kopya sequence oluşturulamadı. Timeline boş olabilir.', 'Could not create the copy. The timeline may be empty.'],
    ['Ordek sesi icin bos ses track\'i bulunamadi. Timeline\'a bos bir ses track\'i ekleyip tekrar dene.', 'Sansür sesi için boş ses track\'i bulunamadı. Timeline\'a boş bir ses track\'i ekleyip tekrar dene.', 'No empty audio track for the censor sound. Add an empty audio track to the timeline and try again.'],
    ['Premiere XML\'den sequence olusturmadi.', 'Premiere XML\'den sequence oluşturmadı.', 'Premiere did not create a sequence from the XML.'],
    ['SRT dosyasi bulunamadi.', 'SRT dosyası bulunamadı.', 'SRT file not found.'],
    ['XML dosyasi bulunamadi.', 'XML dosyası bulunamadı.', 'XML file not found.'],
    ['Ses gecisi (Constant Power) bulunamadi.', 'Ses geçişi (Constant Power) bulunamadı.', 'Audio transition (Constant Power) not found.'],
    ['V{} kilitli.', 'V{} kilitli. Kilidini açıp tekrar dene.', 'V{} is locked. Unlock it and try again.'],
    ['V{} yok.', 'V{} track\'i yok.', 'Track V{} does not exist.'],
    ['Video track kilitli.', 'Video track\'i kilitli. Kilidini açıp tekrar dene.', 'The video track is locked. Unlock it and try again.'],
    ['Video track yok.', 'Video track\'i yok.', 'The video track does not exist.'],
    ['Yedekten sonra asil sequence\'e donulemedi; islem durduruldu.', 'Yedekten sonra asıl sequence\'e dönülemedi, işlem durduruldu.', 'Could not return to the original sequence after the backup, so the job was stopped.']
  ];
  const rx = (s) => new RegExp('^' + s.split('{}').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+)') + '$');
  const RULES = TABLE.map((r) => ({ re: rx(r[0]), tr: r[1], en: r[2] }));

  // Tek cumle: bilinmeyen metin aynen doner
  function sentence(s, lang) {
    const bare = String(s).replace(/^(?:Error:\s*)+/, '');   // ExtendScript'te throw new Error(...) boyle gelir
    for (const r of RULES) {
      const m = r.re.exec(bare);
      if (m) return r[lang === 'tr' ? 'tr' : 'en'].split('{}').join(m[1] || '');
    }
    return s;
  }
  // jsx yaniti: "ERR|metin" ya da {"error":"metin"}; diger yanitlara dokunulmaz
  function reply(raw, lang) {
    if (typeof raw !== 'string') return raw;
    if (raw.slice(0, 4) === 'ERR|') return 'ERR|' + sentence(raw.slice(4), lang);
    if (raw.slice(0, 10) !== '{"error":"') return raw;
    try { return JSON.stringify({ error: sentence(JSON.parse(raw).error, lang) }); } catch (e) { return raw; }
  }
  const api = { sentence, reply, TABLE };
  root.ACHOST = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
