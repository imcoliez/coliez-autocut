# Coliez AutoCut

**Adobe Premiere Pro için otomatik kurgu asistanı.** Videodaki sessizlikleri ve "eee / ııı" dolgu seslerini keser, kelime kelime vurgulu Türkçe altyazı çıkarır, küfürleri ördek sesiyle sansürler. Hepsi tek panelden, Premiere'nin içinde, senin bilgisayarında.

[![Son sürüm](https://img.shields.io/github/v/release/imcoliez/coliez-autocut?label=son%20s%C3%BCr%C3%BCm)](https://github.com/imcoliez/coliez-autocut/releases/latest)
![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6)
![Premiere Pro](https://img.shields.io/badge/Premiere%20Pro-2020%2B-9999FF)
![Ücretsiz](https://img.shields.io/badge/fiyat-%C3%BCcretsiz-22c55e)
[![Lisans: MIT](https://img.shields.io/badge/lisans-MIT-blue)](LICENSE)

**[⬇ İndir: ColiezAutoCut.zip (son sürüm)](https://github.com/imcoliez/coliez-autocut/releases/latest/download/ColiezAutoCut.zip)** · [English below](#english)

<p align="center">
  <img src="docs/media/altyazi.gif" width="640" alt="Coliez AutoCut'ın ürettiği, kelime kelime renk vurgulu Türkçe altyazı">
  <br><sub>Coliez AutoCut'ın ürettiği vurgulu altyazı: konuşulan kelime sarı yanar. (Gerçek çıktı, düzenlenmedi.)</sub>
</p>

<p align="center">
  <b>🎬 <a href="https://github.com/imcoliez/coliez-autocut/raw/main/docs/media/demo.mp4">Önce / sonra demo videosunu izle</a></b> (sesli, 1 dk · 11 MB, tıklayınca iner)<br>
  <sub>Aynı 1 dakikalık oyun kaydı: önce ham hali, sonra tek tuşla kesilmiş, küfrü ördekle sansürlenmiş ve altyazısı eklenmiş hali. "Önce" bölümünde ham ses olduğu için küfür duyulur.</sub>
</p>

### Kısaca
| | Elle | Coliez AutoCut ile |
|---|---|---|
| 1 dakikalık demo videoda 10 sessizliği kesmek | ~2 dakika | **14 saniye** (9× daha hızlı) |
| Altyazı yazıp zamanlamak | dakikalarca | otomatik, kelime kelime |
| Küfrü bulup sesi kısmak + efekt koymak | videoyu tekrar dinle | otomatik, kelimeye oturur |

<sub>Rakamlar yukarıdaki demo videonun gerçek sonuç penceresinden alındı. Uzun videolarda kazanç çok daha büyük olur.</sub>

---

## İçindekiler
- [Neden lazım?](#neden-lazım)
- [Nasıl çalışır?](#nasıl-çalışır)
- [Neler yapar?](#neler-yapar)
- [Gereksinimler ve uyumlu Premiere sürümleri](#gereksinimler-ve-uyumlu-premiere-sürümleri)
- [Kurulum](#kurulum)
- [Nasıl kullanılır?](#nasıl-kullanılır)
- [Güncelleme ve geri dönüş](#güncelleme-ve-geri-dönüş)
- [Neden güvenilir ve temiz?](#neden-güvenilir-ve-temiz)
- [Kaldırma](#kaldırma)
- [Sık sorulan sorular](#sık-sorulan-sorular)
- [Sorun giderme](#sorun-giderme)

---

## Neden lazım?

Konuşmalı bir videoyu (oyun videosu, vlog, ders, podcast) kurgulamanın en sıkıcı kısmı hep aynıdır:

- Videoyu baştan sona **dinlemek**,
- her sessizliği, "eee"yi, nefesi tek tek bulup **kesmek**,
- sonra **altyazıyı** elle yazıp zamanlamak,
- küfürleri bulup **sansürlemek**.

20 dakikalık bir video için bu iş kolayca **1–2 saat** sürer. Coliez AutoCut bunu birkaç dakikaya indirir. Sen sadece sonucu kontrol edersin.

Neden başka araç yerine bu?
- **Türkçe için yapıldı.** Konuşma tanıma Türkçeye ayarlı, küfür listesi Türkçe argoyu tanır, arayüz Türkçe.
- **Kelime yutmaz.** Çoğu otomatik kesici sadece ses seviyesine bakar ve kısık söylenen kelimeleri keser. Bu eklenti önce konuşmayı kelime kelime dinler; duyulan hiçbir kelimeye dokunmaz.
- **Premiere'nin içinde çalışır.** Dosya dışa aktarıp başka programa yüklemek yok. Kesimler doğrudan timeline'ına uygulanır, istersen geri alırsın (Ctrl+Z).
- **İnternete yüklemez, abonelik yok.** Her şey senin bilgisayarında çalışır. Ücretsizdir.
- **Ne yaptığını gösterir.** Kesmeden önce listeyi görürsün, istediğini dinleyip çıkarabilirsin. İşlem sonunda "elle yapsaydın ne kadar sürerdi" hesabını gösterir.

Kimler için?

| Kim | Ne işine yarar |
|---|---|
| 🎮 Oyun videosu çekenler | Uzun oynanışlardaki ölü anları ve sessizlikleri atar, küfürleri sansürler, YouTube'un "küfürlü içerik" sınırlamasına takılmanı zorlaştırır. |
| 📺 Yayıncılar | Saatlik yayın kayıtlarını izlenebilir videolara indirir. Altyazı metnini çıkarıp bölümleri (timestamp) yazdırırsın. |
| 🎙 Podcast / röportaj | "Sakin" tempo doğal duraklamaları bırakır, sadece uzun boşlukları alır. |
| 🎓 Ders / anlatım videosu | "eee"leri temizler, altyazı ile sessiz izleyenlere de ulaşır. |
| 📱 Shorts / Reels / TikTok | "Hareketli" tempo sert jump-cut yapar, vurgulu altyazı dikey videolarda dikkat çeker. |

## Nasıl çalışır?

<p align="center"><img src="docs/media/nasil-calisir.svg" width="820" alt="Dinle, planla, kes, bitir: Coliez AutoCut'ın 4 adımı"></p>

Sıradan otomatik kesiciler sadece "ses şu seviyenin altındaysa kes" der. Bu yüzden kısık söylenen kelimeleri, cümle sonlarını yutarlar. Coliez AutoCut önce konuşmayı yapay zekâ ile kelime kelime dinler, sonra **duyulan hiçbir kelimeye dokunmayan** kesimleri seçer:

<p align="center"><img src="docs/media/kelime-koruma.svg" width="820" alt="Sıradan kesici kısık kelimeyi keser; Coliez AutoCut kelimeyi korur, sadece boşlukları keser"></p>

Konuşma tanıma için açık kaynaklı [faster-whisper](https://github.com/SYSTRAN/faster-whisper) (OpenAI Whisper modelinin hızlı sürümü) kullanılır, ses analizi ve altyazı çizimi için [ffmpeg](https://ffmpeg.org). İkisi de senin bilgisayarında çalışır. Analiz sonucu önbelleğe alınır: aynı klibi tekrar analiz etmek saniyeler sürer, altyazı ve sansür de aynı sonucu kullanır.

## Neler yapar?

| Özellik | Açıklama |
|---|---|
| ✂️ **Sessizlik kesimi** | Konuşmadığın yerleri bulur ve keser. 4 hazır tempo: Sakin (podcast), Normal, Hızlı (YouTube), Hareketli (Shorts). |
| 🛡 **Konuşma koruması** | Konuşmayı yapay zekâ ile kelime kelime dinler. Duyulan hiçbir kelime kesilmez, kısık sesle söylenenler de. |
| 🤐 **Dolgu sesi kesimi** | Uzun "eee", "ııı" seslerini bulur. "Hmm"e dokunmaz. İstersen nefes seslerini de listeler. Kesmeden önce sen onaylarsın. |
| 💬 **Türkçe altyazı** | Konuşmayı yazıya döker (faster-whisper, *medium* model). Beyaz, sabit, okunaklı yazı; konuşulan kelime renkli vurgulanır, satırlar yumuşak animasyonla gelir. İstersen düzenlenebilir Premiere altyazı track'i olarak da ekler. |
| 📋 **Altyazıyı dışa aktar** | Zaman damgalı metni Masaüstüne (ya da seçtiğin klasöre) kaydeder ve panoya kopyalar. Başlık, açıklama, bölümler yazdırmak için hazır. |
| 🦆 **Küfür sansürü** | Türkçe ve İngilizce geniş küfür listesi. Küfrün olduğu yerde ses kısılır, ördek sesi gelir. Zamanlama kelimeye oturur, kaymaz. Hakaretler (salak, aptal...) isteğe bağlı. Listeler düzenlenebilir, ördek sesini değiştirebilirsin. |
| ⏱️ **Kazanılan zaman** | Kesim sonunda "elle yapsaydın ne kadar sürerdi, ne kadar zaman kazandın" hesabını ve toplamını gösterir. |
| 🌐 **Türkçe / İngilizce** | Arayüz Premiere'nin diline göre kendiliğinden Türkçe ya da İngilizce olur. |
| 🔄 **Kendini günceller** | Yeni sürüm çıkınca panelde haber verir, tek tuşla güncellenir. Sorun çıkarsa kendiliğinden eski sürüme döner. |

## Gereksinimler ve uyumlu Premiere sürümleri

| | |
|---|---|
| **İşletim sistemi** | Windows 10 veya 11 (64-bit) |
| **Premiere Pro** | **2020 (sürüm 14.0) ve sonrası**: 2020, 2021, 2022, 2023, 2024, 2025 ve yenileri |
| **Test edilen** | Premiere Pro 2025 (25.6), Windows 11 |
| **Bellek** | En az 8 GB RAM (16 GB önerilir) |
| **Disk** | ~3 GB boş alan (konuşma modelleri ~2 GB) |
| **Ekran kartı** | Gerekmez. Konuşma tanıma işlemcide çalışır. |
| **İnternet** | Sadece ilk kurulumda ve güncellemelerde. Sonrasında tamamen çevrimdışı çalışır. |

> - Premiere Pro 2019 (13.x) ve öncesi desteklenmiyor: eklentinin ihtiyaç duyduğu panel altyapısı (CEP 9) 2020 ile geldi.
> - Premiere Elements ve Premiere Rush desteklenmiyor (bu programlar eklenti kabul etmez).
> - macOS şimdilik desteklenmiyor (kurulum betikleri Windows'a özel).
> - Adobe, panel altyapısını ileride yenisine (UXP) taşıyacağını duyurdu. Premiere eski panelleri desteklemeyi bırakırsa eklenti de ona göre güncellenecek.

## Kurulum

1. **[ColiezAutoCut.zip](https://github.com/imcoliez/coliez-autocut/releases/latest/download/ColiezAutoCut.zip)** dosyasını indir.
2. Zip'e sağ tıkla → **Tümünü ayıkla**.
3. Çıkan **ColiezAutoCut** klasöründeki **Kur.bat** dosyasına çift tıkla.
4. Bitince Premiere Pro'yu aç (açıksa kapatıp yeniden aç): **Pencere › Uzantılar › Coliez AutoCut**

Kur.bat şunları kendisi yapar, senin bir şey indirmene gerek yoktur:
- Eklentiyi Premiere'nin eklenti klasörüne kopyalar.
- O günün **en güncel** Python, faster-whisper ve ffmpeg sürümlerini indirip kurar. En yeni sürüm uyumsuzsa bir öncekini dener.
- Konuşma modellerini (small + medium) indirir.

İlk kurulum internet hızına göre 5–20 dakika sürer. Kur.bat'ı sonradan tekrar çalıştırmak hem onarım hem güncelleme yapar. Yönetici izni istemez.

> **Windows "Bilgisayarınız korundu" derse:** internetten indirilen ve dijital imzası olmayan her `.bat` dosyasında bu uyarı çıkar. **Ek bilgi › Yine de çalıştır** diyebilirsin. Ne yaptığını görmek istersen aşağıdaki [güvenlik](#neden-güvenilir-ve-temiz) bölümüne ve [`scripts/`](scripts) klasörüne bak.

## Nasıl kullanılır?

Panel 6 sekmeden oluşur: **Kes, Dolgu, Altyazı, Sansür, Ayarlar, Kayıt**. Sık kullanılan seçenekler hep görünür, ayrıntılar **⚙ İnce ayar** bölümlerinde katlı durur. Alttaki büyük düğmeler her sekmede görünür.

### Hızlı başlangıç (tek tuş)

<img src="docs/media/panel-kes.png" width="300" align="right" alt="Kes sekmesi: analiz sonrası ses grafiği ve kesim listesi">

1. Premiere'de videonu timeline'a koy, kesmek istediğin klipleri **seç** ya da panelde **"A1 track'i (tamamı)"** seç.
2. **Tempo** seç:

   | Tempo | En kısa kesilen boşluk | Ne için |
   |---|---|---|
   | Sakin | 0,8 sn | Podcast, röportaj, ders |
   | Normal | 0,5 sn | Çoğu video |
   | Hızlı | 0,3 sn | Vlog, YouTube |
   | Hareketli | 0,15 sn | Shorts, Reels, TikTok |
   | Özel | senin ayarın | "İnce ayar"dan kaydettiğin değerler |

3. **⚡ Tek tuş: analiz et + kes**'e bas.
4. Bitince kaç kesim yapıldığını, videonun ne kadar kısaldığını ve kazandığın zamanı görürsün.

Uzun bir videoda önce denemek istersen **Deneme** kutusuna `2` yaz: sadece ilk 2 dakikayı işler.

**Ekrandaki ses grafiği:** mavi ses, kırmızı kesilecek yer, turuncu dolgu ("eee"), sarı çizgi eşik. Grafiğe tıklayıp yakınlaştırabilirsin. Üstteki kartlar kesim sayısını, kazanılan süreyi, yeni süreyi ve kullanılan eşiği gösterir.

<br clear="right">

### Adım adım (kontrol sende)
1. **1) Analiz et**: hiçbir şey kesilmez, sadece hesaplanır.
2. **Kesim listesi**'ni aç: zamana tıklayınca Premiere o noktaya gider. ▶ ham sesi, ✂ kesilmiş halini çalar. Tiki kaldırdığın kesim yapılmaz.
3. İstersen **İşaretle (kesme)** ile önce timeline'a marker koy, kendi gözünle bak.
4. **2) Kes**: kesimler uygulanır. Kesmeden önce sequence'in yedeği otomatik alınır.

> İpucu: binlerce kesimli uzun videolarda **Yeni sequence (hızlı)** çok daha hızlıdır ve orijinal sequence'e hiç dokunmaz.

### İşlem sonu: ne kazandın?

<img src="docs/media/panel-sonuc.png" width="300" align="right" alt="Sonuç penceresi: süre, kesim sayısı ve elle yapılsa ne kadar sürerdi">

Her işlemin sonunda bir özet çıkar:
- videonun eski ve yeni süresi, kaç kesim yapıldığı;
- işlemin ne kadar sürdüğü;
- **elle yapsaydın tahminen ne kadar sürerdi** ve ne kadar zaman kazandığın;
- tüm işlemlerin toplamı.

Tahmin şöyle hesaplanır: videoyu bir kez baştan sona dinlemek, artı kesim başına ~6 saniye (dolgu için ~10 saniye) elle kesme. Her işlemin ayrıntılı raporu `Belgeler\ColiezAutoCut` klasörüne CSV olarak yazılır.

<br clear="right">

### Dolgu sesleri ("eee / ııı")
**Dolgu** sekmesinde "Dolgu seslerini bul ve kes"i aç. Analizden sonra bulunan dolgular listede onayını bekler; dinleyip onayladıkların kesilir.
- "Hmm" gibi kapalı ağız seslerine varsayılan olarak dokunulmaz.
- **Hassasiyet**: Sıkı (en güvenli), Normal, Geniş.
- **Öğrenen** yöntem senin onay/ret kararlarından öğrenir; zamanla senin sesine alışır.
- Nefes sesleri ayrıca aday olarak listelenebilir (her zaman onayla kesilir).

### Altyazı

<img src="docs/media/panel-altyazi.png" width="300" align="right" alt="Altyazı sekmesi: altyazı üretme, dışa aktarma ve görünüm ayarları">

- "Kesimden sonra altyazı da üret"i açarsan kesimle birlikte altyazı da gelir. Zamanlar kesilmiş videoya göre hesaplanır.
- Sadece altyazı istiyorsan **Sadece altyazı üret**'e bas (video kesilmez).
- **Altyazı stili**:
  - *Animasyonlu, renk vurgulu*: en üst video track'ine şeffaf bir katman olarak eklenir (yukarıdaki GIF'teki gibi).
  - *Premiere altyazı track'i*: Premiere'nin kendi altyazısı olarak eklenir, metni elle düzeltebilirsin.
  - *İkisi de*.
- **🎨 Görünüm**: vurgu rengi, yazı boyutu, satır uzunluğu, küfürleri yıldızlama (`s*****`).
- Model: *Small* (hızlı), *Medium* (önerilen), *Large v3 Turbo* (en doğru, ilk seçimde ~1,6 GB indirir).
- Her seferinde bir `.srt` dosyası da yazılır; YouTube'a ayrıca yükleyebilirsin.

<br clear="right">

### Altyazıyı dışa aktar (başlık / açıklama yazdırmak için)
**📋 Altyazıyı dışarı çıkar**'a bas. Önce altyazı üretmen gerekmez, gerekirse kendisi dinler. Metin Masaüstüne (ya da **📁 Seç** ile seçtiğin klasöre) `altyazi_<sequence>_<tarih>.txt` olarak kaydedilir ve panoya kopyalanır. Örnek:

```
# Video altyazısı (süre 0:50) — zamanlar kesilmiş videoya göredir

[0:00] Bombanın düşmedi ama. Olum orası var ya çok iyi konum lan.
[0:05] Polisler NPC'ler hiç vuramıyor seni.
[0:10] Seni anca helikopter falan gelirse. Ama yayaları vurma ihtimali sıfır.
```

Bunu bir yapay zekâ sohbetine yapıştırıp video başlığı, açıklaması, zaman damgalı bölümleri ve etiketleri yazdırabilirsin.

### Küfür sansürü

<img src="docs/media/panel-sansur.png" width="300" align="right" alt="Sansür sekmesi: bulunan küfür listesi (ekran görüntüsünde kelime yıldızlandı)">

- "Kesimden sonra küfürleri otomatik sansürle" açıksa her kesimden sonra küfürler bulunur:
  - orijinal ses **sadece o kelime boyunca** kısılır (ses anahtar karesiyle; video kesilmez);
  - boş bir ses track'ine ördek sesi konur;
  - timeline'a sarı **"Sansür"** marker'ı eklenir, sonradan kontrol edebilirsin.
- Elle yapmak için: **🔍 Küfürleri bul** → listeyi ▶ ile dinle → yanlış olanın tikini kaldır → **🦆 Seçilenleri sansürle**.
- Emin olunamayan kelimeler yeniden dinlenir; hâlâ emin değilse listede **(?)** ile işaretlenir.
- **Hakaretler** (salak, aptal, gerizekalı...) ayrı bir listede durur, istersen açarsın.
- Küfür ve hakaret listeleri düzenlenebilir. Ördek sesini **Değiştir** ile kendi sesinle değiştirebilirsin.

<br clear="right">

### Ayarlar

<img src="docs/media/panel-ayarlar.png" width="300" align="right" alt="Ayarlar sekmesi: güncelleme, dil, bitiş sesi">

- **Güncelleme**: güncellemeleri kontrol et, tek tuşla güncelle, gerekirse önceki sürüme dön.
- **Dil**: Otomatik (Premiere'nin dili), Türkçe ya da English.
- **Bitiş sesi**: işlem bitince kısa ve yumuşak bir ses çalar, sesini ayarlayabilirsin.
- **⚙ Gelişmiş analiz**: OBS gibi çok kanallı kayıtlarda mikrofonun ses kanalı, bölgesel eşik (uzun kayıtta gürültü değişirse), analiz önbelleği.
- **Sistem testi**: her şeyin kurulu ve çalışır olduğunu kontrol eder.

<br clear="right">

## Güncelleme ve geri dönüş

- Panel günde bir kez yeni sürüm var mı diye bakar. Varsa üstte **"🔄 Güncelleme var"** şeridi çıkar, **Şimdi güncelle**'ye basman yeter. Premiere'yi kapatman gerekmez.
- Ne zaman istersen kontrol edebilirsin: panelin sağ üst köşesindeki **⟳** düğmesi ya da **Ayarlar › Güncellemeleri kontrol et**.
- Eklenti, Python/faster-whisper ve ffmpeg birlikte güncellenir. Kur.bat'ı tekrar çalıştırmak da aynı işi yapar.

**Bir güncelleme sorun çıkarırsa:**
- Yeni sürüm kurulmadan önce test edilir; testi geçemezse kurulmaz, çalışan sürüm korunur.
- Bir önceki sürüm her zaman yedekte durur.
- Yeni sürüm gerçek kullanımda hata verirse eklenti **kendiliğinden önceki sürüme döner** ve o sürümü bir daha kurmaz.
- Panel güncellemeden sonra açılamazsa da otomatik geri döner.
- Elle geri dönmek için: **Ayarlar › Önceki sürüme dön**.

## Neden güvenilir ve temiz?

Bir programa güvenmek için "virüs yok" demek yetmez; ne yaptığını görebilmen gerekir. Bu yüzden:

### 1. Kodun tamamı açık
Çalışan kodun tamamı bu sayfada, düz metin olarak okunabilir: HTML, JavaScript, PowerShell, Python. Derlenmiş `.exe`, gizlenmiş ya da şifrelenmiş kod yoktur. Paketteki tek program dosyası `bin\ffmpeg.exe`'dir ve o da ffmpeg'in resmi derlemesidir (aşağıda).

Proje [MIT lisansı](LICENSE) ile yayımlanır: kodu okuyabilir, değiştirebilir, kendi işinde kullanabilirsin.

### 2. Verilerin bilgisayarından çıkmaz
- Konuşma tanıma tamamen **senin bilgisayarında** çalışır. Videon, sesin, altyazıların hiçbir sunucuya gönderilmez.
- Hesap, giriş, reklam, kullanım takibi (telemetri), "anonim istatistik" yoktur.
- Eklenti internete yalnızca **dosya indirmek** ve **yeni sürüm var mı diye bakmak** için çıkar. Bu isteklerde senden hiçbir bilgi gönderilmez.

### 3. Sadece resmi kaynaklardan indirir

| Adres | Ne için |
|---|---|
| `github.com/imcoliez/coliez-autocut` | Eklentinin kendi güncellemeleri |
| `github.com/astral-sh` | Python kurulum aracı (uv) ve Python'un kendisi |
| `pypi.org` | faster-whisper ve bağımlılıkları (Python'un resmi paket deposu) |
| `huggingface.co` (yedek: `hf-mirror.com`) | Konuşma tanıma modelleri (Systran/faster-whisper) |
| `gyan.dev` (yedek: GitHub'daki GyanD ve BtbN derlemeleri) | ffmpeg'in resmi Windows derlemeleri |

Hepsi HTTPS üzerindendir. Bunların dışında hiçbir adrese bağlanmaz.

### 4. Sistemine dokunmaz
- **Yönetici izni istemez.** Her şey senin kullanıcı klasörüne kurulur:
  - Eklenti: `%APPDATA%\Adobe\CEP\extensions\ColiezAutoCut`
  - Python, ffmpeg vb.: `%LOCALAPPDATA%\ColiezAutoCut`
  - Modeller: `%USERPROFILE%\.cache\huggingface`
  - Kurulum kaydı: `Belgeler\ColiezAutoCut\kurulum_log.txt`
- Kayıt defterinde yalnızca `HKEY_CURRENT_USER\Software\Adobe\CSXS.*` altında `PlayerDebugMode = 1` ayarlanır. Bu, Adobe'nin kendi belgelediği, imzasız eklentilerin yüklenmesine izin veren ayardır. Başka hiçbir yere yazılmaz.
- Başlangıçta çalışan program, arka plan servisi, zamanlanmış görev **eklemez**. Eklenti yalnızca sen Premiere'de paneli açınca çalışır.
- Sistem dosyalarına, başka programlara, tarayıcına dokunmaz. Yanında başka yazılım (toolbar, "hızlandırıcı" vb.) kurmaz.
- Kaldırmak, birkaç klasörü silmekten ibarettir; geride bir şey kalmaz ([Kaldırma](#kaldırma)).

### 5. İndirdiğin dosyayı doğrulayabilirsin
- Her sürümle birlikte bir `SHA256SUMS.txt` yayımlanır. İndirdiğin zip'in değiştirilmediğini PowerShell'de şöyle kontrol edebilirsin:

  ```powershell
  Get-FileHash .\ColiezAutoCut.zip -Algorithm SHA256
  ```

  Çıkan değer `SHA256SUMS.txt` içindekiyle aynı olmalıdır.
- İstersen zip'i [VirusTotal](https://www.virustotal.com)'e yükleyip 70'ten fazla antivirüs ile kendin de taratabilirsin.
- Sürüm paketleri bu depodaki koddan [`tools/release.py`](tools/release.py) ile üretilir; içindekiyle depodaki dosyalar birebir aynıdır.

> **Antivirüs uyarısı görürsen:** bazı antivirüsler imzasız `.bat` / PowerShell betiklerini, özellikle internetten dosya indirenleri, "bilinmeyen" ya da "şüpheli" diye işaretleyebilir. Bu, betiğin zararlı olduğu anlamına gelmez, sadece dijital imzası (ücretli kod imzalama sertifikası) olmadığını gösterir. Şüphen olursa yukarıdaki doğrulamayı yap ya da [`scripts/`](scripts) klasöründeki betikleri oku: adımlar Türkçe açıklamalarla yazılı.

## Kaldırma

1. Premiere'yi kapat.
2. Şu klasörleri sil:
   - `%APPDATA%\Adobe\CEP\extensions\ColiezAutoCut`
   - `%LOCALAPPDATA%\ColiezAutoCut`
   - İstersen modeller: `%USERPROFILE%\.cache\huggingface\hub\models--Systran--faster-whisper-*`
   - İstersen kayıtlar ve raporlar: `Belgeler\ColiezAutoCut`

(Klasör yolunu Dosya Gezgini'nin adres çubuğuna yapıştırıp Enter'a basarak açabilirsin.)

## Sık sorulan sorular

**Ücretli mi?**
Hayır, tamamen ücretsiz. Abonelik, deneme süresi, filigran yok.

**İnternet olmadan çalışır mı?**
Kurulumdan sonra evet. İnternet yalnızca kurulum ve güncelleme için gerekir.

**Videomu bozar mı?**
Hayır. Kaynak video dosyalarına hiç dokunulmaz, sadece timeline'daki klipler kesilir. Kesmeden önce sequence'in yedeği alınır ve her işlem Ctrl+Z ile geri alınabilir. "Yeni sequence (hızlı)" yöntemi orijinal sequence'e hiç dokunmaz.

**Bilgisayarımı yavaşlatır mı?**
Sadece analiz sırasında işlemciyi kullanır (konuşma tanıma). Panel kapalıyken hiçbir şey çalışmaz.

**İngilizce videolarda çalışır mı?**
Evet. Altyazı sekmesinde dili *English* ya da *Otomatik* seç. Küfür listesinde İngilizce küfürler de var.

**Hangi kayıtlarla çalışır?**
Premiere'nin açabildiği her video/ses. OBS gibi çok kanallı kayıtlarda mikrofonun kaçıncı ses kanalında olduğunu **Ayarlar › Gelişmiş analiz › Ses akışı**'ndan seçebilirsin.

**10 yıl sonra kurarsam çalışır mı?**
Kur.bat her seferinde o günün en güncel bileşenlerini indirir ve uyumsuz olanı otomatik eler, bu yüzden uzun süre çalışacak şekilde yapıldı. Tek sınır Adobe tarafında: Premiere eski panel altyapısını (CEP) tamamen kaldırırsa eklentinin de yeni altyapıya taşınması gerekir.

## Sorun giderme

| Sorun | Çözüm |
|---|---|
| Premiere'de **Uzantılar** menüsünde görünmüyor | Kur.bat'ı tekrar çalıştır, sonra Premiere'yi tamamen kapatıp aç. |
| Sağ üstte "ffmpeg yok" yazıyor | Kur.bat'ı tekrar çalıştır ya da **Ayarlar › Güncelle**. |
| "Motor yok" / altyazı çalışmıyor | **Altyazı › 🧠 Konuşma tanıma motoru › Motoru kontrol et / kur** ya da Kur.bat. |
| Kesim çok fazla / çok az | Başka bir **Tempo** dene ya da **⚙ İnce ayar**'dan eşiği değiştir (yüksek = daha çok keser). |
| Ses kanalı yanlış (oyun sesi analiz ediliyor) | **Ayarlar › Gelişmiş analiz › Ses akışı**'nı mikrofonun kanalına ayarla. |
| Bir şeyin neden olmadığını görmek | **Ayarlar › Sistem testi**, ardından **Kayıt** sekmesi. Kurulum kaydı: `Belgeler\ColiezAutoCut\kurulum_log.txt` |

Sorun devam ederse [Issues](https://github.com/imcoliez/coliez-autocut/issues) sayfasından bildirebilirsin. **Kayıt** sekmesindeki "Logu kopyala" çıktısını eklemen çok yardımcı olur.

## Lisans ve teşekkürler

- Coliez AutoCut [MIT lisansı](LICENSE) ile yayımlanır.
- Konuşma tanıma: [faster-whisper](https://github.com/SYSTRAN/faster-whisper) (MIT) ve OpenAI [Whisper](https://github.com/openai/whisper) modelleri (MIT).
- Ses/video işleme: [FFmpeg](https://ffmpeg.org) (GPL/LGPL; Windows derlemeleri [gyan.dev](https://www.gyan.dev/ffmpeg/builds/)).
- Python kurulumu: [uv](https://github.com/astral-sh/uv) (MIT / Apache-2.0).
- Coliez AutoCut, Adobe ile bağlantılı değildir. Adobe ve Premiere Pro, Adobe Inc.'in ticari markalarıdır.

---

## English

**Coliez AutoCut** is a free, MIT-licensed Adobe Premiere Pro extension that removes silences and filler sounds ("um / uh") **without cutting into words**, creates word-highlighted subtitles, and bleeps profanity with a duck sound. Everything runs locally inside Premiere.

🎬 **[Watch the before / after demo](https://github.com/imcoliez/coliez-autocut/raw/main/docs/media/demo.mp4)** (with sound, 1 min, 11 MB download). It shows a raw 1-minute gameplay clip, then the same clip after one click: silences cut, profanity bleeped, highlighted subtitles added. Cutting the 10 silences took 14 seconds instead of about 2 minutes by hand.

### Why?
Editing talking-head videos by hand means listening to everything, cutting every pause and filler, then typing and timing subtitles. For a 20-minute video that's easily 1–2 hours. AutoCut does it in minutes and you just review the result.
- **Never cuts words.** It first transcribes speech word by word with faster-whisper and never cuts a recognized word, even quietly spoken ones.
- **Works inside Premiere.** Cuts go straight to your timeline and can be undone (Ctrl+Z).
- **Local and free.** No upload, no account, no subscription.
- Turkish-first, English supported (UI follows Premiere's language).

### Requirements
Windows 10/11 64-bit · **Premiere Pro 2020 (14.0) or later** (tested on 2025 / 25.6) · 8 GB RAM · ~3 GB disk · no GPU needed. Not supported: Premiere Pro 2019 and earlier, Premiere Elements / Rush, macOS.

### Install
Download [`ColiezAutoCut.zip`](https://github.com/imcoliez/coliez-autocut/releases/latest/download/ColiezAutoCut.zip), extract it, run `Kur.bat`, then open *Window › Extensions › Coliez AutoCut*. Setup downloads the latest Python, faster-whisper, speech models and ffmpeg itself. No admin rights are needed.

### How to use
Select clips (or pick a whole audio track), choose a pace (Calm / Normal / Fast / Punchy) and press **⚡ One click: analyze + cut**. For full control, press **1) Analyze**, review or listen to each cut in the cut list, then **2) Cut**. Subtitles, filler removal and censoring each have their own tab. **📋 Export subtitles** saves a timestamped transcript to your Desktop for writing titles and descriptions.

### Updates
The panel checks once a day; you can also press **⟳** (top right) or *Settings › Check for updates*. Updates install with one click and a failing update is rolled back automatically.

### Why it's safe and clean
- **All code is open**, plain-text HTML/JS/PowerShell/Python. No compiled or obfuscated code. The only binary is the official ffmpeg build.
- **Nothing leaves your PC.** Speech recognition is local. No telemetry, no account, no ads.
- **Official sources only:** GitHub, PyPI, Hugging Face, gyan.dev, all over HTTPS.
- **No admin rights, no system changes.** Everything goes into your user folders. The only registry change is Adobe's documented `PlayerDebugMode` key under `HKCU`. No startup entries, services, scheduled tasks or bundled software.
- **Verifiable:** each release ships `SHA256SUMS.txt` (`Get-FileHash .\ColiezAutoCut.zip`), and you can scan the zip on VirusTotal yourself.
- **Clean uninstall:** delete `%APPDATA%\Adobe\CEP\extensions\ColiezAutoCut` and `%LOCALAPPDATA%\ColiezAutoCut`.
