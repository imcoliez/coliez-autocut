<p align="center">
  <a href="https://github.com/imcoliez/coliez-studio/releases/latest"><img src="docs/img/banner.png" alt="Coliez Studio: Premiere Pro için ücretsiz eklenti"></a>
</p>

<p align="center">
  <b>Türkçe</b> · <a href="README.en.md">English</a><br>
  <sub>Yazılar tuhaf görünüyorsa tarayıcının otomatik çevirisini kapat; bu sayfa zaten Türkçe.</sub>
</p>

<h3 align="center">Ham kaydı Premiere Pro'dan çıkmadan YouTube'a hazırla.</h3>

<p align="center">
  Kesim, altyazı, sansür, YouTube Shorts, kapak ve kendi sesinle anlatım tek panelde.<br>
  Ücretsiz. Hesap yok, abonelik yok, API anahtarı yok. Videon bilgisayarından çıkmaz.
</p>

<p align="center">
  <a href="https://github.com/imcoliez/coliez-studio/releases/latest/download/ColiezStudioKurulum.exe"><img src="https://img.shields.io/badge/Coliez%20Studio-Windows%20i%C3%A7in%20indir-2F6BE6?style=for-the-badge" alt="Coliez Studio'yu Windows için indir" height="44"></a>
</p>

<p align="center">
  <a href="https://github.com/imcoliez/coliez-studio/releases/latest"><img src="https://img.shields.io/github/v/release/imcoliez/coliez-studio?label=s%C3%BCr%C3%BCm&color=2F6BE6" alt="Son sürüm"></a>
  <img src="https://img.shields.io/badge/Premiere%20Pro-2020%20ve%20sonras%C4%B1-1B2A4A" alt="Premiere Pro 2020 ve sonrası">
  <img src="https://img.shields.io/badge/Windows-10%20%7C%2011-1B2A4A" alt="Windows 10 ve 11">
  <a href="LICENSE"><img src="https://img.shields.io/badge/lisans-MIT-1B2A4A" alt="MIT lisansı"></a>
</p>

<p align="center">
  <a href="https://donate.bynogame.com/imcoliez"><img src="installer/icons/bynogame.png" height="20" align="absmiddle" alt=""> <b>ByNoGame</b></a> &nbsp;&nbsp;
  <a href="https://www.youtube.com/@imcoliez"><img src="installer/icons/youtube.png" height="20" align="absmiddle" alt=""> <b>YouTube</b></a> &nbsp;&nbsp;
  <a href="https://discord.gg/eXbFM9CPW8"><img src="installer/icons/discord.png" height="20" align="absmiddle" alt=""> <b>Discord</b></a> &nbsp;&nbsp;
  <a href="https://instagram.com/imcoliez"><img src="installer/icons/instagram.png" height="20" align="absmiddle" alt=""> <b>Instagram</b></a>
</p>

---

## Tek tuş: Hepsini yap

<img src="docs/img/panel-home.png" width="300" align="right" alt="Coliez Studio paneli, Ana sekme">

Videonu timeline'a koy, istediğin adımları aç, **Hepsini yap**'a bas. Coliez Studio sırayla:

1. Sessizlikleri ve boş anları keser.
2. Küfürleri bulur, üstüne ördek sesi koyar.
3. Ses patlamalarına kısa zoom, başa ve sona karartma ekler.
4. En komik anlardan başa bir fragman yapar.
5. İstersen o fragmanın üstüne senin sesinle giriş hikâyesi okur.
6. Altyazıyı dosya olarak çıkarır.
7. Dikey YouTube Shorts videolarını hazırlar.
8. Kapak, başlık, açıklama, bölüm ve etiket önerir.

Her adım ayrı ayrı da çalışır. İşlem sürerken duraklatabilir ya da durdurabilirsin. Kesmeden önce sequence yedeği alınır, kaynak dosyalarına hiç dokunulmaz.

**Örnek:** 20 dakikalık bir oyun kaydında 204 kesim 40 saniyede yapıldı ve video 16 dakika 26 saniyeye indi. Konuşma önceden yazıya dökülmüştü; ilk seferde bu adım RX 7600 ile yaklaşık 4 dakika sürüyor.

<br clear="both">

## Çıktı örnekleri

Aşağıdakiler Coliez Studio'nun bir Warband kaydından kendi ürettiği çıktılar. Yazılar, kareler ve logo elle düzeltilmedi.

<p align="center">
  <img src="docs/img/ornek-ciktilar.jpg" alt="Kendiliğinden hazırlanan iki YouTube kapağı, bir Shorts kapağı ve altyazılı Shorts karesi">
</p>

## Neler yapar

<table>
<tr>
<td width="50%" valign="top">

### Kesim
Önce konuşmayı kelime kelime dinler, sonra keser. Kısık söylenen kelimeler ve cümle sonları korunur. "Eee / ııı" dolgularını istersen o da ayıklar.

</td>
<td width="50%" valign="top">

### Altyazı
Kelime zamanlı Türkçe ve İngilizce altyazı. Yedi stil, SRT çıktısı ve hatalarını bir kez öğrettiğin düzeltme sözlüğü.

</td>
</tr>
<tr>
<td valign="top">

### YouTube Shorts
En heyecanlı anları puanlayıp bulur, 9:16 altyazılı MP4 olarak çıkarır. Her birine düzenlenebilir kapak yapar.

</td>
<td valign="top">

### Kapak
Videodan net kareyi seçer, oyunun logosunu bulur, o anı anlatan kısa yazıyı koyar. Yazı, kare, renk ve düzen değiştirilebilir.

</td>
</tr>
<tr>
<td valign="top">

### Kendi sesin
Ses modelini kendi kayıtlarınla eğitir. Giriş hikâyesini, bütün videoyu ya da yazdığın herhangi bir metni senin sesinle okur.

</td>
<td valign="top">

### Yayın bilgileri
Kanalının başlık düzenini ve bölüm numarasını öğrenir. Başlık, açıklama, zaman damgalı bölüm ve etiketleri hazırlar.

</td>
</tr>
</table>

<p align="center">
  <img src="docs/img/panel-cut.png" width="24%" alt="Kes sekmesi">
  <img src="docs/img/panel-shorts.png" width="24%" alt="Shorts ve Kapak sekmesi">
  <img src="docs/img/panel-voice.png" width="24%" alt="Ses ve Hikâye sekmesi">
  <img src="docs/img/panel-pub.png" width="24%" alt="Kanal ve Yayın sekmesi">
</p>

<details>
<summary><b>Bütün özellikler, ayrıntılı</b></summary>

#### Kesim ve dolgu sesleri
**Kes** sekmesinde kaynağı ve tempoyu seç, **Analiz** et, listeyi dinleyerek **İncele**, sonra **Kes**. Tempolar: Sakin (podcast), Normal, Hızlı (YouTube), Hareketli (Shorts), Özel. Dolgu sesleri varsayılan olarak onayını bekler. Binlerce kesimli videolarda "Yeni sequence (hızlı)" yöntemi orijinale hiç dokunmaz.

#### Küfür sansürü
Türkçe ve İngilizce küfürleri kelime zamanıyla bulur, sesi yalnızca o kelime boyunca kısar ve üstüne ördek sesi koyar. Listeler düzenlenebilir, ördek yerine kendi sesini koyabilirsin. Altyazıda küfürler istersen yıldızlanır.

#### Altyazı
Stiller: Klasik, Oyun, TikTok, Tek kelime, Kutulu, Neon, Sade. Animasyonlu katman, Premiere altyazı track'i ya da SRT dosyası olarak çıkar. "Eklemeden önce altyazıyı kontrol edeyim" açıksa emin olunamayan kelimeler sarı gösterilir.

#### Zoom, geçiş ve karartma
Silah, çarpışma ve bağırma anlarına kısa zoom ekler; gücü ve sıklığı ayarlanır. Karartma yalnızca videonun en başında ve en sonunda olur.

#### Başa fragman
Videonun farklı yerlerinden birkaç komik anı 15-25 saniyede art arda gösterir. Altyazılıdır, istersen beyaz flaşla biter.

#### Sesimi öğren
Bağlı kanalının uzun videolarından ya da bilgisayarındaki kayıtlardan yalnızca senin net cümlelerini ayıklar ve yerel ses modelini bunlarla eğitir. Başka konuşanlar ve oyun sesi ayrılır. İlk eğitim ekran kartına göre birkaç saat sürer, yarım kalırsa kaldığı yerden devam eder.

#### Giriş hikâyesi ve tam anlatım
30-60 saniyelik giriş hikâyesi yazar ve komik anların üstüne okur. **Tam anlatım** seçilirse bütün videoyu anlatır: anlatım sürerken oyun sesi kısılır, komik anlarda anlatım susar ve an olduğu gibi izlenir. Metni seslendirmeden önce düzenleyebilir, tek bir cümleyi yeniden okutabilirsin.

#### Metni sese çevir
Yazdığın metni senin sesinle okur. Beğenmediğin cümleyi tek başına yeniden okutur, sonucu dosya olarak kaydeder ya da timeline'a ekler.

#### Abone paneli
Anlatım "abone ol" dediği anda videonun altından Beğen / Abone ol / Yorum paneli kayarak çıkar. Ad ve profil resmi bağladığın kanaldan gelir.

#### Kapak ve YouTube Shorts kapağı
Kapak yazısını yerel dil modeli o ana göre yazar. Bölünmüş karşılaştırma düzeni, yazı tipi, kenar, gölge, çerçeve ve logo ayarlanır. Shorts kapaklarında yazıyı sürükleyerek yerleştirirsin.

#### Kanalını bağla
Kanal adını yaz, listeden seç ya da linkini yapıştır. Giriş gerekmez, yalnızca herkese açık bilgi okunur.

#### Nazik / Tam güç
**Nazik** modda uzun işler düşük öncelikle çalışır, bilgisayarın rahat kalır. **Tam güç** işi en hızlı bitirir. Çalışan iş sırasında da değiştirebilirsin.

#### Diğer araçlar
Tekrar çekilen cümleleri bulma, sequence'i 9:16 / 4:5 / 1:1'e çevirme, konuşana göre kamera seçme, kesimlere geçiş ekleme, kendi efekt kütüphanen, kazanılan zaman raporu.

#### Çıktılar
Her videonun dosyaları tek klasörde toplanır: `Masaüstü\Coliez Studio\<video adı>\` içinde `Altyazı`, `Shorts`, `Kapak`, `Bölümler`.

</details>

## Kurulum

1. **[ColiezStudioKurulum.exe](https://github.com/imcoliez/coliez-studio/releases/latest/download/ColiezStudioKurulum.exe)** dosyasını indir ve aç.
2. **Kur**'a bas. Ekran kartını tanır, gereken her şeyi indirir ve çalıştığını dener.
3. Premiere Pro'yu aç: **Pencere > Uzantılar > Coliez Studio**.

<p align="center">
  <img src="docs/img/kurulum_1_giris.png" width="49%" alt="Kurulum: karşılama ekranı">
  <img src="docs/img/kurulum_2_ilerleme.png" width="49%" alt="Kurulum: her indirmenin ne işe yaradığını gösteren ilerleme ekranı">
</p>

Python, ffmpeg ya da model indirmekle uğraşmazsın. İnternet koparsa indirme kaldığı yerden sürer. Bir şey eksik kalırsa kurulumu tekrar çalıştırman yeterli.

> **Windows "Bilgisayarınızı korudu" derse** *Ek bilgi > Yine de çalıştır*'ı seç. Ücretli geliştirici sertifikası kullanmadığım için bu uyarı çıkıyor. Dosyanın değişmediğini sürüm sayfasındaki `SHA256SUMS.txt` ile doğrulayabilirsin:
>
> ```powershell
> Get-FileHash .\ColiezStudioKurulum.exe -Algorithm SHA256
> ```

### Sistem gereksinimleri

| | |
|---|---|
| **İşletim sistemi** | Windows 10 veya 11 (64 bit) |
| **Premiere Pro** | 2020 (14.0) ve sonrası. 2025 sürümünde test edildi |
| **Bellek** | Kesim ve altyazı için 8 GB, ses ve hikâye için 16 GB |
| **Ekran kartı** | AMD (ROCm) ve NVIDIA (CUDA) kartlar işi hızlandırır. Kart yoksa işlemciyle çalışır, ses özellikleri belirgin şekilde yavaşlar |
| **Disk ve indirme** | Karta göre değişir. RX 7600'de 12,8 GB indirme, yaklaşık 26 GB boş alan. Kurulum, kesin rakamı baştan gösterir |

macOS, Premiere Elements ve Premiere Rush desteklenmiyor.

## Gizlilik ve güvenlik

- **Videon, sesin ve yazıların hiçbir yere gönderilmez.** Konuşma tanıma, dil modeli ve ses modeli bilgisayarında çalışır. Kullanım takibi yoktur.
- **İnternet yalnızca** kurulum, güncelleme kontrolü, herkese açık kanal bilgisi ve oyunun logosu ile özeti için kullanılır. Kurulumdan sonra internetsiz de çalışır.
- **Güncellemeler imzalıdır.** İmzası tutmayan ya da eski bir sürüm kurulmaz.
- **İndirilen dosyalar SHA256 ile doğrulanır** ve sürümleri sabittir. Her şey bu deponun kendi yedeğinden iner; yedeğe ulaşılamazsa resmi kaynak denenir.
- **Kod açıktır.** Gizlenmiş ya da şifrelenmiş bölüm yoktur.

## Sık sorulanlar

<details>
<summary><b>Gerçekten ücretsiz mi?</b></summary>
<br>
Evet. Deneme süresi, filigran ya da ücretli özellik yok.
</details>

<details>
<summary><b>Videomu bozar mı?</b></summary>
<br>
Kaynak dosyalarına dokunmaz, yalnızca timeline üzerindeki klipleri keser. Kesmeden önce sequence yedeğini alır.
</details>

<details>
<summary><b>Ses benim sesime ne kadar benzer?</b></summary>
<br>
Hazır bir ses kullanmaz, senin kayıtlarınla eğitilir. Kayıtların ne kadar temiz ve uzunsa sonuç sesine o kadar yaklaşır. Beğenmediğin cümleyi tek başına yeniden okutabilirsin. Lütfen yalnızca kendi sesinle ya da izin aldığın seslerle kullan.
</details>

<details>
<summary><b>Ekran kartım zayıf ya da yok, çalışır mı?</b></summary>
<br>
Çalışır. Ses öğrenme ve tam anlatım işlemciyle çok uzun sürer; diğer özellikler kullanılabilir hızda kalır.
</details>

<details>
<summary><b>İngilizce videolarda çalışır mı?</b></summary>
<br>
Altyazı ve sansür İngilizceyi destekler, arayüz de İngilizce olabilir. Hikâye ve seslendirme Türkçe için hazırlandı.
</details>

<details>
<summary><b>Yıllar sonra da kurulur mu?</b></summary>
<br>
Buna göre tasarlandı: bütün parçaların sürümü sabit ve yedeği bu depoda. Bizim elimizde olmayan tek şey, Adobe'nin bu tür panellerin altyapısını (CEP) kaldırmasıdır.
</details>

## Sorun giderme

<details>
<summary><b>Sık karşılaşılan sorunlar ve çözümleri</b></summary>

| Sorun | Çözüm |
|---|---|
| Uzantılar menüsünde görünmüyor | Kurulumu tekrar çalıştır, Premiere'i tamamen kapatıp aç |
| Premiere'i yeni sürüme yükselttikten sonra kayboldu | Kurulumu bir kez daha çalıştır, yeni sürüme izin verir |
| "ffmpeg yok" ya da "Motor yok" yazıyor | Kurulumu tekrar çalıştır, eksikleri tamamlar |
| Çok fazla ya da çok az kesiyor | Başka bir **Tempo** seç ya da **İnce ayar**'dan eşiği değiştir |
| Mikrofon yerine oyun sesi analiz ediliyor | **Ayarlar > Gelişmiş analiz > Ses akışı**'nı mikrofon kanalına ayarla |
| Kanal bulunamıyor | Kanalın `@ad` adresini ya da linkini yapıştır |
| Bilgisayar yavaşlıyor | Sağ üstten **Nazik** modunu seç |
| Güncellemeden sonra sorun çıktı | **Ayarlar > Önceki sürüme dön** |

</details>

Çözülmediyse [Issues](https://github.com/imcoliez/coliez-studio/issues) sayfasına ya da [Discord](https://discord.gg/eXbFM9CPW8)'a yaz. Paneldeki **Logu kopyala** çıktısını ve `Belgeler\ColiezAutoCut\kurulum_log.txt` dosyasını eklersen daha hızlı çözülür.

<details>
<summary><b>Güncelleme ve kaldırma</b></summary>

**Güncelleme:** Yeni sürüm varsa panelin üstünde "Güncelleme var" yazar, **Şimdi güncelle** yeterlidir. Önceki sürüm yedekte durur.

**Kaldırma:** Premiere'i kapat, şu iki klasörü sil:

- `%APPDATA%\Adobe\CEP\extensions\ColiezAutoCut`
- `%LOCALAPPDATA%\ColiezAutoCut` (modeller ve öğrenilen sesin burada)

Çıktıların `Masaüstü\Coliez Studio` klasöründe kalır.

</details>

## Neden yaptım

Ben Coliez, YouTube'da oyun videoları çekiyorum. Her videoda saatlerim aynı işlere gidiyordu: sessizlik kes, altyazı yaz, küfür kapat, kapak hazırla. Coliez Studio'yu önce kendim için yaptım, sonra herkes kullansın diye ücretsiz açtım.

İşine yararsa [ByNoGame](https://donate.bynogame.com/imcoliez) üzerinden destek olabilir ya da [kanala](https://www.youtube.com/@imcoliez) abone olabilirsin. Hiçbir özellik buna bağlı değil.

## Geliştiriciler ve lisans

Mimari, klasör yapısı ve sürüm çıkarma adımları [geliştirici kılavuzunda](docs/GELISTIRICI.md). Coliez Studio [MIT lisanslıdır](LICENSE). Eski adı Coliez AutoCut'tı; güncellemeler kopmasın diye bilgisayardaki klasör adları aynı kaldı.

<details>
<summary><b>Kullanılan açık kaynak projeler</b></summary>

| Bileşen | Ne için | Lisans |
|---|---|---|
| [faster-whisper](https://github.com/SYSTRAN/faster-whisper), [Whisper](https://github.com/openai/whisper) | Konuşma tanıma | MIT |
| [FFmpeg](https://ffmpeg.org) | Ses ve video işleme | GPL / LGPL |
| [llama.cpp](https://github.com/ggml-org/llama.cpp) | Yerel dil modelini çalıştırma | MIT |
| [Gemma 4 12B](https://huggingface.co/unsloth/gemma-4-12b-it-GGUF) | Hikâye, kapak yazısı, başlık | Apache-2.0 |
| [Kızagan TTS](https://huggingface.co/AlicanKiraz0/Kizagan-TTS-v1.0), [VoxCPM2](https://github.com/OpenBMB/VoxCPM) | Seslendirme | Apache-2.0 |
| [SpeechBrain](https://github.com/speechbrain/speechbrain) ECAPA | Konuşanları ayırt etme | Apache-2.0 |
| [Demucs](https://github.com/facebookresearch/demucs), audio-separator | Sesi oyundan ayırma | MIT |
| [PyTorch](https://pytorch.org) | Modelleri çalıştırma | BSD-3-Clause |
| [yt-dlp](https://github.com/yt-dlp/yt-dlp) | Kanal sesi ve bilgisi | Unlicense |
| [Node.js](https://nodejs.org), [uv](https://github.com/astral-sh/uv), Python | Çalışma ortamı | MIT / Apache-2.0 / PSF |

</details>

<sub>Coliez Studio'nun Adobe ile bir bağlantısı yoktur. Adobe ve Premiere Pro, Adobe Inc.'in ticari markalarıdır.</sub>
