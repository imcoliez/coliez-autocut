# Coliez AutoCut

Adobe Premiere Pro eklentisi: sessizlikleri ve "eee / ııı" dolgu seslerini otomatik keser, Türkçe altyazı çıkarır, küfürleri ördek sesiyle sansürler.

## Kurulum (Windows)

1. [Son sürümün sayfasından](https://github.com/imcoliez/coliez-autocut/releases/latest) **ColiezAutoCut.zip** dosyasını indir.
2. Zip'i bir klasöre çıkar, içindeki **Kur.bat** dosyasına çift tıkla.
3. Premiere Pro'yu aç: **Pencere > Uzantılar > Coliez AutoCut**

Kur.bat gereken her şeyi (Python, faster-whisper, konuşma modelleri, ffmpeg) o günün en güncel sürümüyle kendisi indirir. Yönetici izni gerekmez.

## Güncelleme

Panel günde bir kez yeni sürüm var mı diye bakar. Varsa üstte **"Güncelleme var"** yazısı çıkar, **Şimdi güncelle**'ye basman yeterli. Yeni sürüm sorun çıkarırsa eklenti kendiliğinden önceki sürüme döner.

## Özellikler

- Sessizlik ve dolgu sesi kesimi; konuşma koruması sayesinde kelime yutmaz
- Kelime kelime vurgulu, animasyonlu Türkçe altyazı (faster-whisper)
- Küfür sansürü (ördek sesi); hakaret listesi isteğe bağlı
- Altyazıyı zaman damgalı metin olarak dışa aktarma
- Kesim sonunda "elle yapsaydın ne kadar sürerdi" hesabı
- Türkçe / İngilizce arayüz (Premiere'nin diline göre)

---

**English:** Premiere Pro extension that removes silences and filler sounds, creates word-highlighted subtitles, and bleeps profanity. Download `ColiezAutoCut.zip` from the [latest release](https://github.com/imcoliez/coliez-autocut/releases/latest), run `Kur.bat`, then open *Window > Extensions > Coliez AutoCut* in Premiere Pro.
