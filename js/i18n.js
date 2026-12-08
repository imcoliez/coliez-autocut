// Coliez AutoCut - arayuz dili (TR / EN).
// Dil: Ayarlar'daki secim; "Otomatik" ise Premiere'in arayuz dili (tr_* -> Turkce, digerleri -> Ingilizce).
// Kaynak metinler Turkce yazilir; Ingilizcede sabit metinler sozlukten, degiskenli mesajlar kaliplardan cevrilir.
// Panel DOM'u bir MutationObserver ile izlenir, boylece main.js'deki her yazim otomatik cevrilir.
(function (root) {
  const PREF_KEY = 'coliezautocut_lang';

  function hostLocale() {
    try { return JSON.parse(root.__adobe_cep__.getHostEnvironment()).appUILocale || ''; } catch (e) { return ''; }
  }
  function pref() { try { return root.localStorage.getItem(PREF_KEY) || 'auto'; } catch (e) { return 'auto'; } }
  function pickLang(p, locale) {
    if (p === 'tr' || p === 'en') return p;
    return /^tr/i.test(locale || '') ? 'tr' : 'en';
  }

  // ---- sabit metinler (tam eslesme, bosluklar kirpilarak) ----
  const EN = {
    // ust kisim / sekmeler
    '1 · Analiz': '1 · Analyze', '2 · İncele': '2 · Review', '3 · Kes': '3 · Cut',
    'Kes': 'Cut', 'Dolgu': 'Fillers', 'Altyazı': 'Subtitles', 'Sansür': 'Censor', 'Ayarlar': 'Settings', 'Kayıt': 'Log',
    // kes sekmesi
    'Neyi analiz edeyim?': 'What should I analyze?', 'Seçili klipler': 'Selected clips',
    "A1 track'i (tamamı)": 'Track A1 (whole)', "A2 track'i (tamamı)": 'Track A2 (whole)', "A3 track'i (tamamı)": 'Track A3 (whole)', "A4 track'i (tamamı)": 'Track A4 (whole)',
    'Deneme': 'Trial', '(ilk N dk, 0 = hepsi)': '(first N min, 0 = all)', 'Tempo': 'Pace',
    'Sakin': 'Calm', 'Normal': 'Normal', 'Hızlı': 'Fast', 'Hareketli': 'Punchy', 'Özel': 'Custom',
    'Doğal duraklar kalır. Podcast, röportaj, ders': 'Natural pauses stay. Podcasts, interviews, lessons',
    'Dengeli. Çoğu video için': 'Balanced. For most videos', 'Sıkı kesim. Vlog, YouTube': 'Tight cuts. Vlogs, YouTube',
    'Çok sert jump-cut. Shorts, Reels, TikTok': 'Very hard jump cuts. Shorts, Reels, TikTok', 'Kendi kaydettiğin ayar': 'Your saved setting',
    'Mevcut ayarı "Özel"e kaydet': 'Save current settings as "Custom"',
    'Otomatik eşik': 'Automatic threshold', '(kaydırırsan manuel olur)': '(moving the slider makes it manual)',
    'Eşik:': 'Threshold:', 'yüksek = daha çok keser': 'higher = cuts more',
    'Min. sessizlik (sn)': 'Min. silence (s)', 'Kenar payı (sn)': 'Edge padding (s)',
    'Kesme yöntemi': 'Cut method', 'Otomatik': 'Automatic', "Premiere'de kes (yerinde)": 'Cut in Premiere (in place)', 'Yeni sequence (hızlı)': 'New sequence (fast)',
    'Boşlukları kapat': 'Close gaps', '(ripple)': '(ripple)', 'Kesmeden önce sequence yedeği al': 'Back up the sequence before cutting',
    '🛡 Konuşma koruması': '🛡 Speech protection',
    'Analizde konuşmayı Whisper ile kelime kelime dinler. Duyulan hiçbir kelime kesilmez (kısık sesle söylenenler de). Analiz birkaç dakika uzar; sonuç önbelleğe alınır, altyazı ve sansür de aynı sonucu kullanır.':
      'During analysis, speech is transcribed word by word with Whisper. No heard word is ever cut (quiet ones included). Analysis takes a few minutes longer; the result is cached and reused by subtitles and censoring.',
    'Kelimeleri asla kesme': 'Never cut words', 'Kelime çevresi pay (sn)': 'Padding around words (s)', 'Kelime çevresi pay (ms)': 'Padding around words (ms)',
    'kesim': 'cuts', 'kazanç': 'saved', 'yeni süre': 'new length', 'eşik': 'threshold',
    'Analizden sonra ses grafiği burada görünür': 'The audio graph appears here after analysis',
    'kırmızı: kesilecek · turuncu: dolgu · sarı çizgi: eşik': 'red: will be cut · orange: filler · yellow line: threshold',
    'Kesim listesi': 'Cut list',
    'zaman: git + grafiği yakınlaştır · ▶ ham sesi dinle · ✂ kesilmiş halini dinle · tik: kes / kesme':
      'time: jump + zoom graph · ▶ play raw audio · ✂ play cut version · tick: cut / keep',
    'Dolguları seç': 'Select fillers', 'Hiçbiri': 'None', 'Nefesleri seç': 'Select breaths', 'Grafiği sıfırla': 'Reset graph',
    "Kesmeden timeline'a marker koyar": 'Adds markers to the timeline without cutting', 'İşaretle (kesme)': 'Mark (no cut)',
    "Binlerce kesim için çok daha hızlı. Orijinal sequence'e dokunmaz.": "Much faster for thousands of cuts. Doesn't touch the original sequence.",
    // dolgu
    'Eee / ııı dolgu sesleri': 'Filler sounds (uh / um)',
    'Uzun, perdesi sabit "eee / ııı" seslerini bulur. "Hmm"e dokunmaz. Varsayılan: kesmeden önce sen onaylarsın.':
      'Finds long, steady-pitch "uhh / umm" sounds. Leaves "hmm" alone. By default you approve them before cutting.',
    'Dolgu seslerini bul ve kes': 'Find and cut filler sounds', 'Bulma yöntemi': 'Detection method',
    'Sabit (güvenli)': 'Fixed (safe)', 'Öğrenen (kararlarımdan)': 'Learning (from my decisions)', 'Öğrenmeyi sıfırla': 'Reset learning',
    '"Hmm" gibi kapalı ağız seslerine dokunma': 'Leave closed-mouth sounds like "hmm" alone',
    'Dolguları kesmeden önce ben onaylayayım': 'Let me approve fillers before cutting',
    'Otomatik onay': 'Auto-approve', '(güven ≥ %, 0 = kapalı)': '(confidence ≥ %, 0 = off)', 'En az uzunluk (sn)': 'Min. length (s)',
    'Hassasiyet': 'Sensitivity', 'Sıkı (en güvenli)': 'Strict (safest)', 'Geniş (konuşmayı yiyebilir)': 'Wide (may eat speech)',
    'Nefes ve geçişler': 'Breaths and transitions', 'Nefes seslerini aday olarak listele': 'List breath sounds as candidates',
    '(her zaman onayla)': '(always approve)', 'Kesim noktalarına ses geçişi (crossfade)': 'Audio crossfade at cut points',
    'Geçiş süresi (kare)': 'Transition length (frames)',
    // altyazi
    'Otomatik altyazı': 'Automatic subtitles',
    "Konuşmayı kelime zamanlarıyla yazıya döker, kesimden sonraki zamanlara göre SRT üretir ve timeline'a altyazı track'i olarak ekler.":
      'Transcribes speech with word timings, builds an SRT matching the post-cut timeline and adds it to the timeline as a caption track.',
    'Kesimden sonra altyazı da üret': 'Also create subtitles after cutting', 'Satır uzunluğu (karakter)': 'Line length (characters)',
    'Altyazıda küfürleri yıldızla': 'Mask profanity in subtitles', '(s*****)': '(s*****)',
    'Sadece altyazı üret (seçili kaynak, kesmeden)': 'Subtitles only (selected source, no cutting)',
    'Konuşma tanıma motoru': 'Speech recognition engine', 'Model': 'Model', 'Dil': 'Language',
    'Small (hızlı, hata yapabilir)': 'Small (fast, may make mistakes)', 'Medium (doğru, önerilen)': 'Medium (accurate, recommended)',
    'Large v3 Turbo (en doğru · ilk seçimde ~1.6 GB indirir)': 'Large v3 Turbo (most accurate · downloads ~1.6 GB on first use)',
    'Türkçe': 'Turkish', 'English': 'English', 'Motor: kontrol edilmedi': 'Engine: not checked',
    'Motoru kontrol et / kur': 'Check / install engine', 'whisper.cpp klasörünü aç (yedek motor)': 'Open whisper.cpp folder (fallback engine)',
    // sansur
    '🦆 Küfür sansürü (ördek sesi)': '🦆 Profanity censor (duck sound)',
    'Küfürleri kelime zamanıyla bulur. Orijinal sesi sadece o kelime boyunca kısar (anahtar kare, kesmez) ve boş bir ses track\'ine ördek sesi koyar. Timeline\'a sarı "Sansür" marker\'ı ekler.':
      'Finds profanity with word timing. Mutes the original audio only for that word (keyframes, no cutting) and puts a duck sound on an empty audio track. Adds a yellow "Sansur" marker to the timeline.',
    'Kesimden sonra küfürleri otomatik sansürle': 'Automatically censor profanity after cutting',
    'Uygulamadan önce listeyi ben onaylayayım': 'Let me approve the list before applying',
    'Küfür boyunca orijinal sesi kıs': 'Mute the original audio during the word', 'Ördek sesi ekle': 'Add duck sound',
    "Timeline'a marker koy (kontrol için)": 'Add timeline markers (for checking)', 'Ördek sesi': 'Duck sound',
    '▶ Dinle': '▶ Play', 'Değiştir': 'Change', 'Bul ve sansürle (şu anki timeline)': 'Find and censor (current timeline)',
    'Kaynak: Kes sekmesindeki "Neyi analiz edeyim?" seçimi. Önce bul, listeyi dinleyip kontrol et, sonra uygula.':
      'Source: the "What should I analyze?" choice on the Cut tab. Find first, listen to and check the list, then apply.',
    '🔍 Küfürleri bul': '🔍 Find profanity', '🦆 Seçilenleri sansürle': '🦆 Censor selected',
    'Küfür listesi (düzenlenebilir)': 'Profanity list (editable)', 'Kaydet': 'Save', 'Varsayılana dön': 'Reset to default',
    'Orijinal sesi dinle': 'Play original audio',
    // ayarlar
    'Analiz': 'Analysis', 'Minimum konuşma süresi (sn)': 'Minimum speech length (s)', 'daha kısa sesler gürültü sayılır': 'shorter sounds count as noise',
    'Ses akışı': 'Audio stream', '(OBS gibi çok kanallı kayıtlarda mikrofon kaçıncı?)': '(which stream is the mic in multi-track recordings like OBS?)',
    'Bölgesel eşik': 'Regional threshold', '(uzun kayıtta gürültü değişirse)': '(if noise changes in long recordings)',
    'Analiz önbelleği': 'Analysis cache', '(tekrar analiz saniyeler sürer)': '(re-analysis takes seconds)', 'Önbelleği temizle': 'Clear cache',
    'Bitiş sesi': 'Completion sound', 'İşlem bitince ses çal': 'Play a sound when done', 'Ses seviyesi:': 'Volume:', '▶ Sesi dene': '▶ Test sound',
    'Araçlar': 'Tools', 'Sistem testi': 'System test', 'Rapor / çıktı klasörü': 'Report / output folder',
    'Dil / Language': 'Language / Dil', 'Otomatik (Premiere dili)': 'Automatic (Premiere language)',
    'Logu kopyala': 'Copy log', 'Kayıt sekmesini aç': 'Open the Log tab',
    '⚡ Tek tuş: analiz et + kes': '⚡ One click: analyze + cut', '1) Analiz et': '1) Analyze', '2) Kes': '2) Cut',
    'Durdur': 'Stop', 'Raporu aç': 'Open report', 'Kapat': 'Close',
    'Ham sesi dinle': 'Play raw audio', 'Kesilmiş halini dinle': 'Play cut version',
    // modal
    'Kesim sürdürülüyor': 'Resuming cuts', 'Kesim yapılıyor': 'Cutting', 'Yeni sequence (hızlı, XML)': 'New sequence (fast, XML)',
    'Hazırlık': 'Preparing', 'Kesim': 'Cutting', 'Yeni sequence': 'New sequence', 'Ses geçişleri': 'Audio transitions',
    '✔ Tamamlandı': '✔ Done', '⏸ Duraklatıldı': '⏸ Paused', '⚠ İşlem tamamlanamadı': '⚠ Could not finish', 'İşlem tamamlanamadı.': 'Could not finish.',
    'Premiere\'de yerinde kesme (hızlı mod olmadı)': 'Cutting in place in Premiere (fast mode failed)', 'Yedek sequence alınıyor': 'Backing up the sequence',
    'Yöntem': 'Method', 'Video süresi': 'Video length', 'Kazanılacak süre': 'Time to save', 'Şu ana kadar kazanılan': 'Saved so far',
    'Geçen süre': 'Elapsed', 'Kalan süre (tahmini)': 'Remaining (estimate)', 'birkaç saniye': 'a few seconds', 'Tahmini bitiş saati': 'Estimated finish',
    'Hız': 'Speed', 'Kazanılan zaman': 'Time saved', 'İşlem süresi': 'Processing time', 'Başlangıç → bitiş': 'Start → end',
    'Toplam kazanç (tüm işlemler)': 'Total saved (all runs)', 'Dolgu sesleri taranıyor': 'Scanning for filler sounds',
    'Uyarılar (işlem yine de tamamlandı):': 'Warnings (the job still finished):',
    'Panelde "Devam et" ile kaldığı yerden sürer, yeniden analiz gerekmez.': 'Use "Resume" in the panel to continue where it stopped; no re-analysis needed.',
    // kucuk parcalar (T() ile cagrilanlar)
    'İptal edildi.': 'Cancelled.', 'konuşma tanınıyor': 'recognizing speech', 'kalan': 'left', 'ses hazırlanıyor...': 'preparing audio...',
    'model yükleniyor': 'loading model', 'Transkript önbellekten yüklendi': 'Transcript loaded from cache', 'yazıya dökülüyor, model': 'transcribing, model',
    'kelime tanındı': 'words recognized', 'Transkript önbelleğe yazılamadı: ': 'Could not write transcript cache: ',
    'Ses çıkarılamadı: ': 'Could not extract audio: ', 'faster-whisper çalışmadı: ': 'faster-whisper failed: ', 'whisper.cpp çalışmadı: ': 'whisper.cpp failed: ',
    'Konuşma tanıma motoru yok. Altyazı sekmesinde "Motoru kontrol et / kur"a bas.': 'No speech engine. Press "Check / install engine" on the Subtitles tab.',
    'Hassas zamanlama için faster-whisper gerekir; ilk geçiş zamanları kullanılıyor.': 'Precise timing needs faster-whisper; using first-pass timings.',
    'küfürler yeniden dinleniyor': 're-listening to profanity', 'hassas zamanlama': 'precise timing',
    'Hassas zamanlama çalışmadı, ilk geçiş zamanları kullanılıyor: ': 'Precise timing failed, using first-pass timings: ',
    'doğrulanamadı, dinle': 'not confirmed, listen', 'emin değil': 'unsure',
    'tanesi yeniden dinlemede doğrulanamadı': 'could not be confirmed on re-listen', 'seçili': 'selected',
    'Marker adında (?) var, dinleyip kontrol et.': 'Their marker name has (?); listen and check.',
    'Konuşma koruması': 'Speech protection', 'Devam et': 'Resume',
    'Hakaret listesi (düzenlenebilir)': 'Insult list (editable)', 'Hakaretleri de sansürle': 'Also censor insults',
    '(salak, aptal, gerizekalı, şerefsiz...)': '(idiot, stupid, moron... in Turkish)',
    '📋 Altyazıyı dışarı çıkar (başlık / açıklama yazdırmak için)': '📋 Export subtitles (to get a title / description written)',
    'Video altyazısı': 'Video subtitles', 'süre': 'length', 'zamanlar kesilmiş videoya göredir': 'times match the cut video',
    'İşlem sürüyor': 'Working', 'Analiz ediliyor': 'Analyzing', 'Altyazı üretiliyor': 'Generating subtitles',
    'Altyazı metni çıkarılıyor': 'Exporting subtitle text', 'Küfürler aranıyor': 'Searching for profanity', 'Sansür uygulanıyor': 'Applying censoring',
    'Yeni sequence oluşturuluyor': 'Creating a new sequence', 'Marker ekleniyor': 'Adding markers',
    "Bitene kadar Premiere'de timeline'a ve sequence'e dokunma. Araya giren düzenleme kesimleri kaydırabilir.": "Don't touch the timeline or the sequence in Premiere until this finishes. Edits made meanwhile can shift the cuts.",
    "Bitene kadar Premiere'de timeline'a ve sequence'e dokunma. Araya giren düzenleme sonucu bozabilir.": "Don't touch the timeline or the sequence in Premiere until this finishes. Edits made meanwhile can break the result.",
    // Araclar / kapak / altyazi stilleri (v1.1.0)
    "Eklemeden önce metni düzenleyeyim": "Let me edit the text before adding",
    "SRT dosyasından altyazı ekle": "Add subtitles from an SRT file",
    "Oyun (Impact, büyük harf)": "Gaming (Impact, uppercase)",
    "Tek kelime (büyük, ortada)": "One word (big, centered)",
    "Kutulu (okunaklı)": "Boxed (readable)",
    "Stile göre": "By style",
    "Üst": "Top",
    "Katman türü": "Layer type",
    "Konuşmayı kullanan araçlar Kes sekmesindeki kaynağı (A1 / seçili klipler) dinler. Transkript önbellekteyse anında çalışır.": "Tools that use speech listen to the source chosen on the Cut tab (A1 / selected clips). With a cached transcript they run instantly.",
    "Heyecanın, kahkahanın, küfrün, yüksek sesin ve hızlı konuşmanın yoğun olduğu anları puanlar; her birini dikey (9:16), altyazısı gömülü MP4 olarak çıkarır.": "Scores the moments full of hype, laughter, swearing, loud audio and fast talk, and exports each as a vertical (9:16) MP4 with burned-in captions.",
    "Klip uzunluğu": "Clip length",
    "20 sn": "20 s",
    "30 sn": "30 s",
    "45 sn": "45 s",
    "60 sn": "60 s",
    "Kaç tane": "How many",
    "Altyazısız": "No subtitles",
    "🔥 Viral Shorts çıkar (MP4)": "🔥 Export viral Shorts (MP4)",
    "Sadece anları bul (önce bakayım)": "Only find the moments (let me look first)",
    "Seçilenleri MP4 çıkar": "Export selected as MP4",
    "Klasörü aç": "Open folder",
    "📑 YouTube bölümleri": "📑 YouTube chapters",
    "Konunun değiştiği yerleri bulup zaman damgalı bölüm listesi çıkarır. Başlıkları düzenleyebilirsin.": "Finds where the topic changes and builds a timestamped chapter list. You can edit the titles.",
    "Bölüm sayısı": "Number of chapters",
    "Az (uzun bölümler)": "Few (long chapters)",
    "Çok (kısa bölümler)": "Many (short chapters)",
    "Bölümleri bul": "Find chapters",
    "🔁 Tekrar çekilen cümleler": "🔁 Retaken sentences",
    "Aynı cümleyi iki kez söylediğin ya da yarım bırakıp baştan aldığın yerleri bulur. Son denemen kalır, öncekiler kesilir.": "Finds places where you said the same sentence twice or restarted it. Your last take stays, earlier ones are cut.",
    "Tekrarları bul": "Find retakes",
    "Seçilenleri kes": "Cut selected",
    "Konuşan kafa videolarına hareket katar. Sequence'in tamamına (In/Out varsa o araya) uygulanır.": "Adds motion to talking-head videos. Applies to the whole sequence (or the In/Out range if set).",
    "Kesimlerde (atlamalı)": "At cuts (jump)",
    "Vurgularda (yumuşak)": "On emphasis (smooth)",
    "Sıklık": "Frequency",
    "Çok": "Many",
    "Odak noktası": "Focus point",
    "Orta üst (yüz)": "Upper middle (face)",
    "Sağ": "Right",
    "Zoomları temizle": "Clear zooms",
    "Seçili video track'indeki tüm ölçek anahtar karelerini siler": "Removes all scale keyframes on the chosen video track",
    "📱 Shorts / Reels'e çevir": "📱 Convert to Shorts / Reels",
    "Sequence'in dikey bir kopyasını oluşturur. Orijinale dokunmaz.": "Creates a vertical copy of the sequence. The original is not touched.",
    "Sadece In/Out arası": "Only the In/Out range",
    "Dikey kopya oluştur": "Create vertical copy",
    "🎥 Konuşana göre kamera": "🎥 Camera follows the speaker",
    "Podcast / çok kameralı çekim: her konuşmacının mikrofonu ayrı ses track'inde, kamerası ayrı video track'inde olmalı. Kim konuşuyorsa onun kamerası açık kalır.": "Podcast / multicam: each speaker's mic must be on its own audio track and camera on its own video track. Whoever speaks gets the camera.",
    "Geniş açı": "Wide shot",
    "En kısa plan (sn)": "Shortest shot (s)",
    "En uzun plan (sn, 0 = sınırsız)": "Longest shot (s, 0 = no limit)",
    "Kameraları değiştir": "Switch cameras",
    "🎞 Kesimlere video geçişi": "🎞 Video transitions at cuts",
    "Geçiş": "Transition",
    "Çapraz geçiş": "Cross dissolve",
    "Siyaha geçiş": "Dip to black",
    "Beyaza geçiş": "Dip to white",
    "Film geçişi": "Film dissolve",
    "Süre (kare)": "Duration (frames)",
    "Geçişleri ekle": "Add transitions",
    "🔊 Efekt kütüphanem": "🔊 My effects library",
    "Kendi ses efekti / video / görsel klasörünü bağla. Dinle, tek tıkla oynatma kafasına koy.": "Link your own sound effect / video / image folder. Listen, then drop it at the playhead with one click.",
    "Klasör:": "Folder:",
    "seçilmedi": "not chosen",
    "Görseller": "Images",
    "Altyazıyı düzenle": "Edit subtitles",
    "Yazım hatalarını düzelt, gereksiz satırı boşalt (boş satır eklenmez). Zamanlar korunur.": "Fix typos, clear unwanted lines (empty lines are skipped). Timing is kept.",
    "İptal": "Cancel",
    "Sequence yedeği alındı (Project panelinde \"Copy\").": "Sequence backed up (\"Copy\" in the Project panel).",
    "Oynatma kafasını buraya götür": "Move the playhead here",
    "Bu bölümü sil (öncekiyle birleşir)": "Delete this chapter (merges with the previous one)",
    "Bölümler": "Chapters",
    "Video bölüm için çok kısa (YouTube en az 3 bölüm ve her biri 10 sn ister).": "The video is too short for chapters (YouTube needs at least 3 chapters of 10 s each).",
    "bölüm bulundu": "chapters found",
    "başlıkları düzenleyebilirsin": "you can edit the titles",
    "Bölümler bulunuyor": "Finding chapters",
    "Bölümler panoya kopyalandı, açıklamaya yapıştırabilirsin.": "Chapters copied to the clipboard, paste them into the description.",
    "Panoya kopyalanamadı.": "Could not copy to the clipboard.",
    "Bölümler kaydedildi": "Chapters saved",
    "Yarım": "Restart",
    "Tekrar bulunamadı.": "No retakes found.",
    "Tekrarlar aranıyor": "Searching for retakes",
    "Seçili tekrar yok.": "No retake selected.",
    "kısaldı": "shorter",
    "Vurgulu an bulunamadı.": "No emphasized moment found.",
    "atlandı (klip sınırı)": "skipped (clip edge)",
    "In/Out ayarlı değil.": "In/Out is not set.",
    "Dikey sequence oluşturuldu": "Vertical sequence created",
    "klip yeniden çerçevelendi": "clips reframed",
    "Yazı/grafik katmanlarını kontrol et.": "Check text/graphics layers.",
    "Dikey kopya oluşturuluyor": "Creating vertical copy",
    "Bu anı dikey MP4 olarak çıkar": "Export this moment as a vertical MP4",
    "Bu andan Premiere'de dikey sequence oluştur": "Create a vertical sequence in Premiere from this moment",
    "Shorts oluşturuluyor": "Creating Shorts",
    "Video bu klip uzunluğu için çok kısa.": "The video is too short for this clip length.",
    "Bu aralıkta klip yok.": "No clip in this range.",
    "sıra": "queue",
    "MP4 çıkarılamadı: ": "Could not export MP4: ",
    "dikey Shorts çıkarıldı": "vertical Shorts exported",
    "Shorts MP4 hazır": "Shorts MP4s ready",
    "klasörü aç ile bak": "see them with Open folder",
    "Önce anları bul.": "Find the moments first.",
    "Seçili an yok.": "No moment selected.",
    "Shorts çıkarılıyor": "Exporting Shorts",
    "Viral anlar aranıyor": "Searching for viral moments",
    "Viral Shorts çıkarılıyor": "Exporting viral Shorts",
    "Konuşmacı": "Speaker",
    "En az 2 konuşmacı (mikrofon + kamera) seç.": "Choose at least 2 speakers (mic + camera).",
    "Her konuşmacının ve geniş açının kamerası farklı track olmalı.": "Each speaker and the wide shot must use a different camera track.",
    "Konuşmacı değişimi bulunamadı (mikrofonlar ayrı track'te mi?).": "No speaker changes found (are the mics on separate tracks?).",
    "Kamera geçişleri": "Camera switches",
    "Kapalı parçalar devre dışı bırakıldı; geri almak için klibi seçip Shift+E.": "Inactive parts were disabled; select a clip and press Shift+E to re-enable.",
    "Kameralar ayarlanıyor": "Switching cameras",
    "geçiş eklendi": "transitions added",
    "Geçişler ekleniyor": "Adding transitions",
    "Oynatma kafasına koy": "Put at the playhead",
    "gösteriliyor, aramayı daralt": "shown, narrow the search",
    "Çalınamadı": "Could not play",
    "Efekt klasörünü seç": "Choose the effects folder",
    "SRT dosyası seç": "Choose an SRT file",
    "SRT dosyasında altyazı bulunamadı.": "No subtitles found in the SRT file.",
    "satır eklendi": "lines added",
    "SRT altyazısı ekleniyor": "Adding SRT subtitles",
    "Altyazı eklenmedi (düzenleme iptal edildi).": "Subtitles not added (editing cancelled).",
    "🖼 Kapak yapıcı (1280x720)": "🖼 Thumbnail maker (1280x720)",
    "Altyazıyı okuyup videonun en heyecanlı 5 anından kare alır, oyunun logosunu internetten bulur, kapak yazısını kendisi yazar ve 5 farklı kapak önerir.": "Reads the subtitles, grabs frames from the 5 most exciting moments, finds the game logo online, writes the thumbnail text itself and suggests 5 thumbnails.",
    "(boşsa kendisi bulur)": "(found automatically if empty)",
    "ör. Minecraft": "e.g. Minecraft",
    "aranmadı": "not searched",
    "Logo seç": "Choose logo",
    "Sarı çerçeve": "Yellow frame",
    "🖼 5 kapak önerisi yap": "🖼 Make 5 thumbnail suggestions",
    "Beğendiğin kapağa tıkla; yazıyı değiştir, düzeni çevir, kaydet.": "Click the thumbnail you like; change the text, switch the layout, save.",
    "1. satır (beyaz)": "Line 1 (white)",
    "2. satır (sarı)": "Line 2 (yellow)",
    "Düzeni değiştir": "Change layout",
    "Kare alınamadı: ": "Could not grab the frame: ",
    "Görsel açılamadı: ": "Could not open image: ",
    "Öneri": "Suggestion",
    "bulunamadı (Logo seç ile ekle)": "not found (add it with Choose logo)",
    "internete bağlanılamadı": "could not connect to the internet",
    "Oyun logosu aranıyor...": "Searching for the game logo...",
    "bulundu": "found",
    "Logo indirilemedi": "Couldn't download the logo",
    "Kapak kaydedildi": "Thumbnail saved",
    "Logo boyutu": "Logo size",
    "Yazıyı ya da logoyu kapağın üstünde sürükleyerek yerini değiştir.": "Drag the text or the logo on the thumbnail to move it.",
    "Konumu sıfırla": "Reset position",
    "Yazı ve logoyu düzenin yerine geri koy": "Put the text and logo back where the layout places them",
    "Logonun kapaktaki büyüklüğü (%)": "Size of the logo on the thumbnail (%)",
    "Tekrar": "Retake",
    "Tekrarlar": "Retakes",
    "tekrar bulundu": "retakes found",
    "kontrol et, sonra kes": "check them, then cut",
    "marker eklendi": "markers added",
    "tekrar kesildi": "retakes cut",
    "Tekrarlar kesiliyor": "Cutting retakes",
    "klibe zoom eklendi": "clips zoomed",
    "Zoom ekleniyor": "Adding zooms",
    "Zoom": "Zoom",
    "zoom eklendi": "zooms added",
    "klipte zoom temizlendi": "clips cleared of zoom",
    "Zoom temizleniyor": "Clearing zooms",
    "Sol": "Left",
    "Orta": "Center",
    "Dikey": "Vertical",
    "Seq": "Seq",
    "yatay": "horizontal",
    "Viral anlar": "Viral moments",
    "Ses seviyesi": "Loudness",
    "an bulundu": "moments found",
    "en iyisi": "best",
    "Mikrofon yok": "No mic",
    "Mikrofon": "Mic",
    "Kamera": "Camera",
    "track'inde ses yok.": "track has no audio.",
    "plan": "plan",
    "eklenemedi": "couldn't be added",
    "Dinle": "Listen",
    "Ekle": "Add",
    "dosya": "files",
    "ilk": "first",
    "Ekleniyor": "Adding",
    "Kare alınıyor": "Grabbing frame",
    "kapak önerisi hazır": "thumbnail suggestions ready",
    "beğendiğine tıkla, yazıyı düzenle": "click the one you like, edit the text",
    "Kapaklar hazırlanıyor": "Preparing thumbnails",
    "Önce oyunun adını yaz.": "Type the game name first.",
    "Logo seç (şeffaf PNG)": "Choose logo (transparent PNG)",
    // Araclar / kapak / altyazi stilleri (v1.1.0)
    "bölüm markerı eklendi": "chapter markers added",
    "kilitli track atlandı": "locked tracks skipped",
    "V track'inde kesim yok: önce sessizlikleri kes, atlamalı zoom kesimler arasında çalışır.": "No cuts on the V track: cut the silences first, jump zoom works between cuts.",
    "Bu track'te bitişik kesim yok.": "No adjacent cuts on this track.",
    'Küfür bulunamadı.': 'No profanity found.',
    'geçen': 'elapsed', 'toplam süre': 'took', 'Hazırlanıyor...': 'Preparing...', 'Bitti.': 'Done.', 'küfür bulundu': 'profanities found',
    'Kaynak okunamadı, Kayıt sekmesine bak.': 'Could not read the source, see the Log tab.', 'Konuşma bulunamadı.': 'No speech found.',
    'Altyazı eklendi.': 'Subtitles added.', 'panoya kopyalandı': 'copied to the clipboard', 'Sansür uygulandı.': 'Censoring applied.',
    'Sansür tamamlanamadı, Kayıt sekmesine bak.': 'Censoring did not finish, see the Log tab.',
    'Altyazı metni çıkarıldı': 'Subtitle text exported', 'satır': 'lines', "panoya da kopyalandı, Claude'a yapıştırabilirsin.": 'also copied to the clipboard, you can paste it to Claude.',
    'Kayıt yeri:': 'Save to:', 'Masaüstü': 'Desktop', '📁 Seç': '📁 Choose',
    'Altyazının kaydedileceği klasörü seç': 'Choose the folder to save subtitles to', 'Altyazı kayıt yeri': 'Subtitle save folder',
    '🔄 Güncelle (eklenti + Python, faster-whisper, ffmpeg)': '🔄 Update (extension + Python, faster-whisper, ffmpeg)',
    '↶ Önceki sürüme dön': '↶ Go back to the previous version', 'Önceki sürüme dön': 'Go back to the previous version',
    'sürümüne dönüldü, panel yeniden açılıyor...': 'restored, reopening the panel...',
    'Panel yeni sürümle yeniden açılıyor...': 'Reopening the panel with the new version...',
    'Son güncelleme açılmadı; otomatik olarak önceki sürüme dönüldü': 'The last update did not open; switched back to the previous version automatically',
    'O sürüm bir daha kurulmayacak.': 'That version will not be installed again.',
    'Eksik bileşenler kuruluyor (internet gerekir, ilk seferde birkaç dakika sürebilir)...': 'Installing missing components (needs internet, the first time can take a few minutes)...',
    '⚠ Motor kurulamadı. İnternet bağlantısını kontrol edip tekrar dene.': '⚠ The engine could not be installed. Check the internet connection and try again.',
    'Bileşenler en güncel sürüme getiriliyor (internet gerekir)...': 'Updating components to the latest versions (needs internet)...',
    '✔ Bileşenler güncel.': '✔ Components are up to date.',
    '⚠ Bazı bileşenler güncellenemedi; çalışan sürümler korundu.': '⚠ Some components could not be updated; the working versions were kept.',
    'Kurulum (Kur.bat)': 'Setup (Kur.bat)', 'eksik': 'missing',
    'Kurulum (Kur.bat): hiç çalıştırılmamış, bileşenler bilgisayarda aranıyor.': 'Setup (Kur.bat): never run, looking for components on this PC.',
    'Şimdi güncelle': 'Update now', 'Sonra': 'Later', 'Güncelleme var': 'Update available',
    'Güncellemeleri kontrol et': 'Check for updates', '🔍 Güncellemeleri kontrol et': '🔍 Check for updates', 'Güncelleme': 'Updates',
    'Güncellemeler kontrol ediliyor...': 'Checking for updates...', 'Her şey güncel': 'Everything is up to date', 'son kontrol': 'last checked',
    'Güncelleme sunucusuna ulaşılamadı.': 'Could not reach the update server.', 'İnternet bağlantını kontrol et.': 'Check your internet connection.',
    '⚙ İnce ayar': '⚙ Fine-tuning', '🛡 Kelimeleri asla kesme': '🛡 Never cut words', '(önerilir)': '(recommended)',
    '🎨 Görünüm': '🎨 Appearance', '🧠 Konuşma tanıma motoru': '🧠 Speech recognition engine', '⚙ Gelişmiş analiz': '⚙ Advanced analysis',
    'Sesi dene': 'Try the sound',
    'Ayarlar > "Güncelle" ya da Kur.bat': 'Settings > "Update" or Kur.bat',
    '⚠ Konuşma tanıma hata verdi, önceki sürümle tekrar deneniyor...': '⚠ Speech recognition failed, retrying with the previous version...',
    'sürümü sorun çıkardı; otomatik olarak önceki sürüme dönüldü. Bu sürüm bir daha kurulmayacak, sonraki sürüm çıkınca güncelleme yine gelir.': 'caused problems; switched back to the previous version automatically. This version will not be installed again; the next release will be offered as usual.',
    'Elle yapsaydın (tahmini)': 'By hand (estimate)', 'Coliez AutoCut ile': 'With Coliez AutoCut',
    'Kazandığın emek': 'Work time saved', 'Toplam kazanılan emek (tüm işlemler)': 'Total work time saved (all jobs)',
    'analiz': 'analysis', 'kesme': 'cutting', 'daha hızlı': 'faster', 'Elle yapsaydın': 'By hand it would have taken',
    'sürerdi; Coliez AutoCut ile': '; with Coliez AutoCut it took', 'sürdü': '', 'kazandın': 'saved',
    'Tahmin: videoyu bir kez baştan sona dinleyip kesim yerlerini bulmak + kesim başına ~6 sn (dolgu ~10 sn) elle kesme.': 'Estimate: listening through the video once to find the cuts + ~6 s per cut (~10 s per filler) cutting by hand.',
    'Altyazı stili': 'Subtitle style', 'Animasyonlu, renk vurgulu': 'Animated, color highlighted',
    "Premiere altyazı track'i (düzenlenebilir)": 'Premiere caption track (editable)', 'İkisi de': 'Both',
    "Vurgulu stil en üst video track'ine şeffaf katman olarak eklenir. SRT dosyası her zaman çıktı klasörüne de yazılır.":
      'The highlighted style is added as a transparent layer on the top video track. An SRT file is always written to the output folder too.',
    'Vurgu rengi': 'Highlight color', 'Yazı boyutu': 'Text size', 'Küçük': 'Small', 'Büyük': 'Large',
    'Vurgulu altyazı katmanı çiziliyor': 'Rendering the highlighted subtitle layer', 'Vurgulu altyazı': 'Highlighted subtitles',
    'Katman çizilemedi: ': 'Could not render the layer: ', 'Vurgulu altyazı katmanı eklendi': 'Highlighted subtitle layer added',
    'Rengi/boyutu değiştirmek için Altyazı sekmesinden tekrar üret.': 'To change color/size, generate again from the Subtitles tab.'
  };

  // ---- degiskenli mesajlar: {} = degisken parca. Sirayla, metnin icinde aranip degistirilir ----
  const RULES = [
    ['Coliez AutoCut v{} hazır.', 'Coliez AutoCut v{} ready.'],
    ['⚡ Önbellekten yüklendi (analiz atlandı): {}', '⚡ Loaded from cache (analysis skipped): {}'],
    ['ℹ DENEME MODU: sadece ilk {} işleniyor ({}/{} klip). Ayarları denedikten sonra deneme süresini 0 yap.', 'ℹ TRIAL MODE: only the first {} is processed ({}/{} clips). Set the trial length to 0 once you are happy with the settings.'],
    ['ℹ {} parçalı klip bulundu. Büyük timeline: işlem birkaç dakika sürebilir, panel çalışmaya devam eder.', 'ℹ {} clip pieces found. Large timeline: this may take a few minutes; the panel keeps working.'],
    ['ℹ Bu dosyada {} ses akışı var, {}. akış analiz ediliyor. Mikrofon başka akıştaysa "Ses akışı" ayarını değiştir.', 'ℹ This file has {} audio streams; analyzing stream {}. If the mic is on another stream, change the "Audio stream" setting.'],
    ['ℹ Çok uzun medya ({}). Analiz birkaç dakika sürebilir (dolgu taraması ek süre ister); Durdur ile iptal edebilirsin.', 'ℹ Very long media ({}). Analysis may take a few minutes (filler scan adds time); you can cancel with Stop.'],
    ['ℹ Çok uzun medya ({}). Analiz birkaç dakika sürebilir; Durdur ile iptal edebilirsin.', 'ℹ Very long media ({}). Analysis may take a few minutes; you can cancel with Stop.'],
    ['⚠ Ses yok (akış {}), atlandı: {}', '⚠ No audio (stream {}), skipped: {}'],
    ['ℹ {} öğe atlandı (medyasız veya hızı değiştirilmiş).', 'ℹ {} items skipped (no media or speed changed).'],
    ['⚠ Konuşma koruması çalışmadı: {} — koruma OLMADAN devam ediliyor, kesimleri kontrol et.', '⚠ Speech protection failed: {} — continuing WITHOUT protection, check the cuts.'],
    ['{} klip analiz edildi.', '{} clips analyzed.'],
    ['Dolgu özellikleri hazırlanıyor...', 'Preparing filler features...'],
    ['Ses okunuyor ({}/{})', 'Reading audio ({}/{})'],
    ['{} karar ({} evet / {} hayır) — öğrenilmiş model aktif', '{} decisions ({} yes / {} no) — learned model active'],
    ['{} karar ({} evet / {} hayır) — varsayılan ağırlıklar (en az 30 karar gerekir)', '{} decisions ({} yes / {} no) — default weights (needs at least 30 decisions)'],
    ['Öğrenme: {} karar kaydedildi ({} evet). ', 'Learning: {} decisions saved ({} yes). '],
    ['ℹ Önbellek yazılamadı: {}', 'ℹ Could not write cache: {}'],
    ['Devam et ({} kesim kaldı)', 'Resume ({} cuts left)'],
    ['{} dolgu bulundu, {} onaylı', '{} fillers found, {} approved'],
    ['{} dolgu bulundu', '{} fillers found'],
    ['{} nefes adayı', '{} breath candidates'],
    ['{} atlandı', '{} skipped'],
    [' · çok kesim: "Yeni sequence (hızlı)" önerilir', ' · many cuts: "New sequence (fast)" recommended'],
    ['{} kesim', '{} cuts'],
    [' · eşik {} dB (bölgesel)', ' · threshold {} dB (regional)'],
    [' · eşik {} dB', ' · threshold {} dB'],
    ['🛡 {} sn konuşma korundu', '🛡 {} s of speech protected'],
    ['⚠ konuşma koruması YOK', '⚠ NO speech protection'],
    ['Kesilecek bir şey yok. Ayarları değiştirmeyi dene.', 'Nothing to cut. Try changing the settings.'],
    [' — kesilecekleri işaretle', ' — tick what to cut'],
    ['−%{} kazanç', '−{}% saved'],
    ['⚠ Premiere yanıtı okunamadı: {}', '⚠ Could not read the Premiere response: {}'],
    ['⚠ Kesim hatası: {}', '⚠ Cut error: {}'],
    ['⚠ Art arda 4 kesim başarısız oldu, durdum. Premiere\'de bir sorun olabilir (kilitli track? başka bir işlem?). Sorun çözülünce "Devam et".', '⚠ 4 cuts failed in a row, stopped. Something may be wrong in Premiere (locked track? another operation?). Once fixed, press "Resume".'],
    ['⚠ Bu kesim atlandı ({}). Devam ediliyor.', '⚠ This cut was skipped ({}). Continuing.'],
    ['XML yazıldı ({} parça): {}', 'XML written ({} pieces): {}'],
    ['Premiere XML\'i içeri alıyor, çok kesimde bu birkaç dakika sürebilir...', 'Premiere is importing the XML; with many cuts this can take a few minutes...'],
    ['✔ Yeni sequence oluşturuldu: "{}". Orijinal sequence\'e dokunulmadı. (Müzik / B-roll / efektler taşınmaz.)', '✔ New sequence created: "{}". The original sequence was not touched. (Music / B-roll / effects are not carried over.)'],
    ['⚠ Premiere XML\'i içeri alamadı: {}', '⚠ Premiere could not import the XML: {}'],
    ['XML dosyasını File > Import ile elle içeri alabilirsin: {}', 'You can import the XML file manually via File > Import: {}'],
    ['Özet: {} → {} (-%{}) · {} sessizlik ({})', 'Summary: {} → {} (-{}%) · {} silences ({})'],
    ['Özet: {}', 'Summary: {}'],
    ['ℹ Rapor yazılamadı: {}', 'ℹ Could not write the report: {}'],
    ['Rapor (CSV): {}', 'Report (CSV): {}'],
    ['{} · {} işlem', '{} · {} runs'],
    ['Ses geçişleri ekleniyor...', 'Adding audio transitions...'],
    ['Geçiş: {} eklendi, {} atlandı, {} başarısız.', 'Transitions: {} added, {} skipped, {} failed.'],
    ['⚠ Konuşma tanınamadı: {}', '⚠ Speech recognition failed: {}'],
    ['⚠ Altyazı: {}', '⚠ Subtitles: {}'],
    ['⚠ Sansür: {}', '⚠ Censor: {}'],
    ['⚠ Timeline analizden / önceki işlemden sonra değişmiş. Tekrar analiz et.', '⚠ The timeline changed after analysis / the previous run. Analyze again.'],
    ['Timeline analizden / önceki işlemden sonra değişmiş. Panelde tekrar "Analiz et".', 'The timeline changed after analysis / the previous run. Press "Analyze" again in the panel.'],
    ['ℹ {} kesim: hızlı mod (yeni sequence) kullanılıyor. Yerinde kesmek için "Kesme yöntemi"ni değiştir.', 'ℹ {} cuts: using fast mode (new sequence). Change "Cut method" to cut in place.'],
    ['⚠ Hızlı mod hatası: {}', '⚠ Fast mode error: {}'],
    ['ℹ Hızlı mod olmadı, Premiere\'de yerinde kesmeye geçiliyor.', 'ℹ Fast mode failed, switching to cutting in place in Premiere.'],
    ['Yedek sequence alınıyor...', 'Backing up the sequence...'],
    ['⚠ Yedek alınamadı: {}', '⚠ Backup failed: {}'],
    ['Yedeksiz devam etmek için kutuyu kaldır.', 'Untick the box to continue without a backup.'],
    ['Yedek sequence alınamadı: {}', 'Could not back up the sequence: {}'],
    ['Yedeksiz devam etmek için "Kesmeden önce yedek al" kutusunu kaldır.', 'Untick "Back up the sequence before cutting" to continue without a backup.'],
    ['Devam ediliyor ({} kesim kaldı)...', 'Resuming ({} cuts left)...'],
    ['Kesiliyor ({} kesim)...', 'Cutting ({} cuts)...'],
    ['{}/{} kesim yapıldı, ~{} sn kısaldı, {} atlandı.', '{}/{} cuts done, ~{} s shorter, {} skipped.'],
    ['{}/{} kesim yapıldı, ~{} sn kısaldı.', '{}/{} cuts done, ~{} s shorter.'],
    ['{}/{} kesim yapıldı, ~{} sn boşluk bırakıldı, {} atlandı.', '{}/{} cuts done, ~{} s left as gaps, {} skipped.'],
    ['{}/{} kesim yapıldı, ~{} sn boşluk bırakıldı.', '{}/{} cuts done, ~{} s left as gaps.'],
    ['⚠ {} kilitli track atlandı, senkron bozulmuş olabilir.', '⚠ {} locked tracks skipped; sync may be off.'],
    ['⚠ {} kesimde Premiere hiçbir klibi silmedi. Timeline\'ı kontrol et; sorun sürerse "Kesme yöntemi"ni "Yeni sequence (hızlı)" yap.', '⚠ Premiere removed no clips for {} cuts. Check the timeline; if it keeps happening, set "Cut method" to "New sequence (fast)".'],
    [' Bu hızda 1000 kesim ≈ {}. Çok kesimde "Yeni sequence (hızlı)" yöntemi daha hızlıdır.', ' At this speed 1000 cuts ≈ {}. For many cuts the "New sequence (fast)" method is faster.'],
    ['⚠ Sequence beklenenden az kısaldı. Track\'lerde Sync Lock açık mı kontrol et.', '⚠ The sequence got shorter by less than expected. Check that Sync Lock is on for the tracks.'],
    ['⏸ {} kesim kaldı. "Devam et" ile sürdürebilirsin (yeniden analiz gerekmez).', '⏸ {} cuts left. Press "Resume" to continue (no re-analysis needed).'],
    ['⏸ {} kesim kaldı. "Devam et" ile sürdürebilirsin.', '⏸ {} cuts left. Press "Resume" to continue.'],
    ['⏸ {} kesim kaldı — "Devam et" ile sürdür.', '⏸ {} cuts left — press "Resume" to continue.'],
    ['Aktif sequence değişti, işlem durduruldu. Doğru sequence\'i açıp tekrar analiz et.', 'The active sequence changed, the job was stopped. Open the right sequence and analyze again.'],
    ['Yeni sequence hazırlanıyor ({} kesim)...', 'Preparing new sequence ({} cuts)...'],
    ['Python var, faster-whisper yok. "Motoru kontrol et / kur"a bas.', 'Python found, faster-whisper missing. Press "Check / install engine".'],
    ['bulunamadı. "Motoru kontrol et / kur"a bas.', 'not found. Press "Check / install engine".'],
    ['Motor: {}', 'Engine: {}'],
    ['⚠ Konuşma bulunamadı, altyazı üretilmedi.', '⚠ No speech found, no subtitles created.'],
    ['{} altyazı satırı üretildi: {}', '{} subtitle lines created: {}'],
    ['⚠ Projeye aktarılamadı: {}', '⚠ Could not import into the project: {}'],
    ['SRT dosyasını Project paneline elle sürükleyebilirsin.', 'You can drag the SRT file into the Project panel manually.'],
    ['✔ Altyazı timeline\'a eklendi. Stil için Essential Graphics > Captions bölümüne bak.', '✔ Subtitles added to the timeline. For styling see Essential Graphics > Captions.'],
    ['Altyazı projeye aktarıldı. Project panelinden timeline\'a sürükle (otomatik ekleme bu sürümde çalışmadı).', 'Subtitles imported into the project. Drag them from the Project panel to the timeline (automatic placement did not work in this version).'],
    ['⚠ Ördek sesi dosyası yok: {}', '⚠ Duck sound file missing: {}'],
    ['⚠ Ördek sesi hazırlanamadı: {}', '⚠ Could not prepare the duck sound: {}'],
    ['{} küfür bulundu, {} tanesi sansürlenecek. ▶ ile dinle, yanlışsa işareti kaldır.', '{} profanities found, {} will be censored. Listen with ▶, untick wrong ones.'],
    ['ℹ Sansürlenecek küfür yok.', 'ℹ Nothing to censor.'],
    ['⚠ Sansür sekmesinde hiçbir işlem seçili değil.', '⚠ No action is selected on the Censor tab.'],
    ['Sansür uygulanıyor: {} küfür ({} aralık)...', 'Applying censor: {} words ({} ranges)...'],
    ['⚠ Sansür yarıda durduruldu.', '⚠ Censoring was stopped midway.'],
    ['⚠ Sansür hatası: {}', '⚠ Censor error: {}'],
    ['Sansür {}/{}', 'Censor {}/{}'],
    ['✔ Sansür bitti: ', '✔ Censor done: '],
    ['{} aralıkta ses kısıldı, ', 'audio muted in {} ranges, '],
    ['{} ördek sesi (A{}), ', '{} duck sounds (A{}), '],
    ['{} marker', '{} markers'],
    [' · ⚠ {} aralıkta ses klibi bulunamadı (kilitli track / farklı kaynak?)', ' · ⚠ no audio clip found for {} ranges (locked track / different source?)'],
    ['ℹ Kontrol: Markers panelinde "Sansür" marker\'larını gez. Yanlış biri varsa ördek klibini sil, ses anahtar karelerini kaldır.', 'ℹ Check: step through the "Sansur" markers in the Markers panel. If one is wrong, delete its duck clip and remove the volume keyframes.'],
    ['ℹ Küfür bulunamadı, sansür gerekmedi.', 'ℹ No profanity found, nothing to censor.'],
    ['{} küfür bulundu: {}', '{} profanities found: {}'],
    ['ℹ Onay modu: Sansür sekmesinde listeyi kontrol edip "Seçilenleri sansürle"ye bas.', 'ℹ Review mode: check the list on the Censor tab, then press "Censor selected".'],
    ['{} küfür bulundu. Listeyi kontrol et, sonra "Seçilenleri sansürle".', '{} profanities found. Check the list, then press "Censor selected".'],
    ['Küfür bulunamadı.', 'No profanity found.'],
    ['⚠ Ses çıkarılamadı: {}', '⚠ Could not extract audio: {}'],
    ['⚠ Ses çalınamadı: {}', '⚠ Could not play audio: {}'],
    ['Ördek / sansür sesi seç', 'Choose duck / censor sound'],
    ['Sansür sesi: {}', 'Censor sound: {}'],
    ['⚠ Dosya seçilemedi: {}', '⚠ Could not choose the file: {}'],
    ['Küfür listesi kaydedildi ({} kural).', 'Profanity list saved ({} rules).'],
    ['Küfür listesi varsayılana döndü.', 'Profanity list reset to default.'],
    ['Hakaret listesi kaydedildi ({} kural).', 'Insult list saved ({} rules).'],
    ['Hakaret listesi varsayılana döndü.', 'Insult list reset to default.'],
    ['Konuşma tanıma motoru kontrol ediliyor...', 'Checking the speech engine...'],
    ['faster-whisper kuruluyor (pip, internet gerekir, birkaç dakika sürebilir)...', 'Installing faster-whisper (pip, needs internet, may take a few minutes)...'],
    ['⚠ pip kurulumu olmadı. Yedek motor (whisper.cpp) deneniyor...', '⚠ pip install failed. Trying the fallback engine (whisper.cpp)...'],
    ['⚠ Otomatik kurulum şimdilik sadece Windows\'ta.', '⚠ Automatic install is Windows-only for now.'],
    ['⚠ Motor kurulamadı. Python 3 kurup (python.org) bu butona tekrar bas: faster-whisper otomatik kurulur.', '⚠ Engine could not be installed. Install Python 3 (python.org) and press this button again: faster-whisper installs automatically.'],
    ['ℹ Klasör açılamadı. Konum: {}', 'ℹ Could not open the folder. Location: {}'],
    ['{} marker eklendi (kırmızı: sessizlik, turuncu: dolgu sesi). Silmek için Markers panelinde hepsini seçip sil.', '{} markers added (red: silence, orange: filler). To remove them, select all in the Markers panel and delete.'],
    ['⚠ Önizleme üretilemedi: {}', '⚠ Could not build the preview: {}'],
    ['Öğrenme sıfırlandı.', 'Learning reset.'],
    ['Önbellek temizlendi ({} dosya, {} MB).', 'Cache cleared ({} files, {} MB).'],
    ['Eklenti klasörü: {}', 'Extension folder: {}'],
    [' (bin klasöründe yok, PATH aranacak)', ' (not in the bin folder, searching PATH)'],
    ['⚠ ffmpeg çalıştırılamadı: {}', '⚠ Could not run ffmpeg: {}'],
    ['{} MB boş / {} MB | analiz önbelleği: {}', '{} MB free / {} MB | analysis cache: {}'],
    ['Çıktı klasörü: {}', 'Output folder: {}'],
    ['Konuşma tanıma: {} | model: {}', 'Speech recognition: {} | model: {}'],
    ['motor yok', 'no engine'],
    ['Log panoya kopyalandı.', 'Log copied to clipboard.'],
    ['⚠ Kopyalanamadı.', '⚠ Could not copy.'],
    ['kesimden sonra ≈ {} sn boşluk kalır', '≈ {} s of space remains after each cut'],
    ['Mevcut ayar "Özel" olarak kaydedildi.', 'Current settings saved as "Custom".'],
    ['ffmpeg bulunamadı. Kur.bat dosyasını tekrar çalıştır.', 'ffmpeg not found. Run Kur.bat again.'],
    ['ffmpeg başlatılamadı: {}', 'Could not start ffmpeg: {}'],
    ['Kur.bat dosyasını çalıştır', 'run Kur.bat'],
    ['zaman aşımı (Premiere yanıt vermedi)', 'timeout (Premiere did not respond)'],
    ['⚠ Beklenmeyen hata: {}', '⚠ Unexpected error: {}'],
    ['{}: konuşma tanınıyor %{}', '{}: recognizing speech {}%'],
    ['✔ Bitti.', '✔ Done.'],
    // host.jsx hata mesajlari
    ['Aktif sequence degisti, islem durduruldu.', 'The active sequence changed, the job was stopped.'],
    ['Aktif sequence degisti.', 'The active sequence changed.'],
    ['Bu surumde sequence.clone() yok.', 'sequence.clone() is not available in this version.'],
    ['Klasor yok.', 'Folder not found.'],
    ['Ordek sesi icin bos ses track\'i bulunamadi. Timeline\'a bos bir ses track\'i ekleyip tekrar dene.', 'No empty audio track for the duck sound. Add an empty audio track to the timeline and try again.'],
    ['Premiere XML\'den sequence olusturmadi.', 'Premiere did not create a sequence from the XML.'],
    ['SRT dosyasi bulunamadi.', 'SRT file not found.'],
    ['Ses gecisi (Constant Power) bulunamadi.', 'Audio transition (Constant Power) not found.'],
    ['XML dosyasi bulunamadi.', 'XML file not found.'],
    ['Altyazi katmani dosyasi bulunamadi.', 'Subtitle layer file not found.'],
    ['Altyazi katmani projeye aktarilamadi.', 'Could not import the subtitle layer into the project.'],
    ["Altyazi katmani icin bos video track'i eklenemedi. Ustte bos bir video track'i acip tekrar dene.", 'Could not add an empty video track for the subtitle layer. Add an empty video track on top and try again.'],
    ['⚠ Vurgulu altyazı: {}', '⚠ Highlighted subtitles: {}'],
    // tek kelimelik parcalar en sonda (baska kaliplarin icinde kalanlar)
    ['Konuşma koruması: ', 'Speech protection: '], ['Altyazı: ', 'Subtitles: '], ['Sansür: ', 'Censor: '],
    ['dolgu', 'filler'], ['sessizlik', 'silence'], ['nefes', 'breath']
  ];

  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // en ozel (en uzun sabit metinli) kalip once: "{} kesim" gibi kisa kaliplar uzun mesajlari bolmesin
  const literalLen = (tr) => tr.replace(/\{\}/g, '').length;
  const COMPILED = RULES.slice().sort((a, b) => literalLen(b[0]) - literalLen(a[0])).map(([tr, en]) => {
    const parts = tr.split('{}');
    let src = '';
    parts.forEach((p, i) => {
      src += esc(p);
      if (i >= parts.length - 1) return;
      // basta: tek parca (sayi vb.; oncesindeki metin aynen kalir), sonda: satir sonuna kadar, ortada: en kisa
      if (i === 0 && p === '') src += '(\\S+)';
      else if (i === parts.length - 2 && parts[parts.length - 1] === '') src += '([^\\n]*)';
      else src += '(.+?)';
    });
    const enParts = en.split('{}');
    return {
      re: new RegExp(src, 'g'),
      fn: (...m) => enParts.reduce((acc, p, i) => acc + p + (i < enParts.length - 1 ? (m[i + 1] === undefined ? '' : m[i + 1]) : ''), '')
    };
  });

  let lang = pickLang(pref(), hostLocale());

  // Tek bir metni cevirir (Turkce modda aynen dondurur)
  function t(s) {
    if (lang === 'tr' || typeof s !== 'string' || !s) return s;
    if (Object.prototype.hasOwnProperty.call(EN, s)) return EN[s]; // sonda bosluklu anahtarlar ("Hata: ")
    const k = s.trim();
    if (Object.prototype.hasOwnProperty.call(EN, k)) return s.replace(k, EN[k]);
    return s;
  }
  // Serbest mesaj (log, bilgi satiri): once tam eslesme, sonra kaliplar
  function tx(s) {
    if (lang === 'tr' || typeof s !== 'string' || !s) return s;
    const k = s.trim();
    if (Object.prototype.hasOwnProperty.call(EN, k)) return s.replace(k, EN[k]);
    if (!/[çğıöşüÇĞİÖŞÜ]|\b(ve|sn|kesim|klip|yok|var|degisti|bulunamadi|dosyasi|marker eklendi)\b/.test(s)) return s;
    let out = s;
    for (const r of COMPILED) { r.re.lastIndex = 0; out = out.replace(r.re, r.fn); }
    return out;
  }

  // DOM: metin dugumleri + title/placeholder; sonra degisiklikleri izle
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA']);
  function translateNode(node) {
    if (lang === 'tr') return;
    if (node.nodeType === 3) {
      const p = node.parentNode;
      if (!p || SKIP.has(p.nodeName) || p.id === 'log') return;
      const v = node.nodeValue, nv = tx(v);
      if (nv !== v) node.nodeValue = nv;
      return;
    }
    if (node.nodeType !== 1 || SKIP.has(node.nodeName) || node.id === 'log') return;
    for (const a of ['title', 'placeholder']) {
      const v = node.getAttribute && node.getAttribute(a);
      if (v) { const nv = tx(v); if (nv !== v) node.setAttribute(a, nv); }
    }
    for (let c = node.firstChild; c; c = c.nextSibling) translateNode(c);
  }
  function apply(doc) {
    if (lang === 'tr') return;
    const d = doc || root.document;
    d.documentElement.lang = 'en';
    translateNode(d.body);
    const mo = new root.MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'characterData') translateNode(m.target);
        else if (m.type === 'attributes') translateNode(m.target);
        else m.addedNodes.forEach(translateNode);
      }
    });
    mo.observe(d.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['title', 'placeholder'] });
  }

  const api = { t, tx, apply, get lang() { return lang; }, pref, setPref(v) { try { root.localStorage.setItem(PREF_KEY, v); } catch (e) {} }, pickLang, RULES, EN };
  root.ACI18N = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
