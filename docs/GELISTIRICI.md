# Coliez Studio: geliştirici kılavuzu

Bu belge, projeyi yıllar sonra bile ayağa kaldırabilmek için yazıldı. Kullanıcı tarafı için [README](../README.md) var.

> Adlandırma: kullanıcıya görünen ad **Coliez Studio**. Eklenti kimliği (`com.coliez.autocut`), klasör adı (`ColiezAutoCut`) bilerek eski kaldı; GitHub deposu `imcoliez/coliez-studio` (eski `coliez-autocut` adresi buraya yönlenir); değiştirirsen mevcut kullanıcıların güncellemesi kopar.

## 1. Genel mimari

Coliez Studio bir Adobe **CEP** eklentisidir (Premiere Pro 2020 ve sonrası). Üç katman:

1. **Panel (HTML + JavaScript, Node açık).** `index.html` ve `js/*.js`. Arayüz, ayarlar, iş akışı ve alt süreç yönetimi burada. Node erişimi açık olduğu için ffmpeg, Python ve PowerShell'i panel doğrudan başlatır.
2. **Premiere köprüsü (ExtendScript).** `jsx/host.jsx` ve `jsx/tools.jsx`. Timeline'a dokunan her şey (kesme, marker, track, keyframe, import) burada. **Yalnızca ES3 yazılır** (let/const, arrow, template literal, `Array.prototype.map` yok). Panel her açılışta `$.evalFile` ile yeniden yükler.
3. **Yerel iş motorları (Python / PowerShell / harici programlar).** `scripts/*.py` ve `scripts/*.ps1`. Ağır işler (konuşma tanıma, ses öğrenme, hikâye yazma, seslendirme, kapak yazısı, açıklama) burada; panel bunları alt süreç olarak başlatır ve stdout üzerinden ilerleme okur.

Veri akışı örneği (Hepsini yap): panel > `jsx/host.jsx` ile timeline'ı oku > ffmpeg ile ses çıkar > `fw_transcribe.py` ile kelime zamanlı döküm > `js/dsp.js` ile kesim planı > `host.jsx` ile kesimleri uygula > sıradaki adımlar (sansür, zoom, hikâye, Shorts, kapak, meta).

### Alt süreç ilerleme protokolü

Python araçları ilerlemeyi satır satır `PROGRESS {json}` biçiminde yazar. `js/studio-core.js` parçalı gelen akışı tamamlanmış satırlara ayırır (saf mantık, node ile test edilir). PowerShell kurulum betikleri `ADIM n/m` ve `ILERLEME <biten bayt> <toplam bayt> <iş>` satırları yazar; kurulum sihirbazı bunları okuyup çubuğu çizer.

## 2. Depo yapısı

```
CSXS/manifest.xml        Eklenti bildirimi (sürüm burada, Premiere uyumluluk aralığı burada)
index.html               Panel arayüzü (sekmeler: Ana, Kes, Altyazı, Shorts · Kapak, Ses · Hikâye, Kanal · Yayın, Araçlar, Ayarlar)
js/
  boot.js                Açılış koruması: küçük ve bağımsız kalmalı (panel bozulursa kendini toparlar)
  main.js                Ana panel mantığı, const VERSION
  tools.js, tools-core.js  Araçlar sekmesi (zoom, geçiş, karartma, kamera, tekrar) ve saf mantığı
  speech.js              Küfür listeleri, altyazı satırları, ASS üretimi
  dsp.js                 Ses analizi (eşik, dolgu, nefes)
  allinone.js            "Hepsini yap" akışı
  shortcover.js, thumb.js, logo-finder.js, covertext.js   Shorts kapağı, kapak yapıcı, logo bulma, kapak yazısı
  viral.js               Viral an bulma ve Shorts
  studio.js, studio-core.js   Ses · Hikâye sekmesi (Sesimi öğren, hikâye, metni sese çevir)
  intro.js, fullstory.js Giriş hikâyesi ve tam anlatım akışları
  meta.js                Başlık, açıklama, bölümler, etiketler, kanal bağlama, abone paneli
  power.js               Nazik / Tam güç modu (alt süreç önceliği ve çekirdek maskesi)
  focus.js, diag.js      Odak ve tanılama / sistem testi
  i18n.js                TR/EN metinler (Türkçe metin eklersen EN karşılığını da ekle)
jsx/host.jsx, tools.jsx  ExtendScript (yalnızca ES3)
scripts/
  common.ps1             Ortak PowerShell yardımcıları (yollar, Say, indirme)
  install.ps1            Kur.bat ve kurulum sihirbazının çağırdığı ana kurulum
  setup-runtime.ps1      Python + faster-whisper + Whisper modelleri + ffmpeg kurulum / güncelleme
  setup-ai.ps1           Ses/AI ortamı: ekran kartı algılama, PyTorch, llama.cpp, modeller, node, yt-dlp
  update-extension.ps1   Eklentinin kendini GitHub'dan güncellemesi (-Rollback ile geri dönüş)
  get-whisper.ps1        whisper.cpp yedek motoru
  fw_transcribe.py       faster-whisper (vad / full / refine)
  voice_learn.py         Sesimi öğren: kanaldan modele tek komut (yarım kalırsa devam eder)
  voice_dataset.py       Eğitim verisi: yalnızca sahibinin net ve sakin 3-14 sn cümleleri
  voice_train.py         LoRA ince ayar
  voice_engine.py        Ses motoru (öğrenme + seslendirme çekirdeği)
  voice_say.py           Profille seslendirme (cümle başına dosya, çoklu aday)
  voice_select.py        Aday okumalar arasından seçim kuralları (saf Python)
  voice_text.py          Seslendirme için Türkçe metin hazırlama (sayılar, okunuş sözlüğü)
  voice_audio.py         Seslendirme çıktısı ses işleme
  voice_words.py         Kelime okunuş örneği (kullanıcının kendi videosundan)
  story_write.py, story_text.py   Giriş hikâyesi yazma ve denetimi
  story_full.py, story_plan.py    Tam anlatım ve anlatım / an planı
  cover_text.py          Kapak yazısı seçenekleri ve denetimi
  channel_info.py        Kanal adı, resmi ve son başlıklar (anahtarsız)
  video_meta.py          Başlık, açıklama, bölüm ve etiket üretimi
  sub_overlay.py         Abone paneli animasyonu (şeffaf video)
  ai/                    manifest.json (model / araç listesi), requirements.txt, locks/, wheels.json, voxcpm-train/
installer/               Kurulum sihirbazı (Kurulum.cs, build.ps1, app.manifest, logo.*, icons/)
tools/                   release.py, ai_backup.py, wheel_backup.py, core_backup.py, offline_backup.py
tests/                   Node ve Python testleri
sounds/                  Bitiş sesi, ördek sesi
bin/ffmpeg.exe           Yedek ffmpeg (tam pakette gelir)
dist/                    Sürüm çıktıları (git'e girmez)
docs/                    Bu kılavuz ve medya
```

Bu klasör hem **canlı kurulum** (Premiere buradan yükler) hem de git deposudur. Çalışma ağacında yaptığın değişiklik, panel yeniden açılınca anında geçerli olur.

## 3. Çalışma ortamı düzeni (kullanıcının bilgisayarı)

| Yol | İçerik |
|---|---|
| `%APPDATA%\Adobe\CEP\extensions\ColiezAutoCut` | Eklenti dosyaları |
| `%LOCALAPPDATA%\ColiezAutoCut\runtime` | Çalışma ortamı (aşağıda) |
| `%USERPROFILE%\.cache\huggingface` | Whisper modelleri |
| `Belgeler\ColiezAutoCut` | Kurulum logu (`kurulum_log.txt`), işlem raporları (CSV) |
| `Masaüstü\Coliez AutoCut\<video adı>\` | `Altyazı`, `Shorts`, `Kapak`, `Bölümler` çıktıları |

`runtime` içinde:

- `python\`, `uv\`, `env-*\`: Whisper için Python ortamı. `python.txt` etkin yolu, `python.prev.txt` bir öncekini tutar; `bad.json` sorunlu sürümleri, `status.json` durumu kaydeder.
- `ffmpeg-<sürüm>\` ve `ffmpeg.txt` (etkin yol, `*.prev.txt` geri dönüş).
- `ai-env\`: ses klonu, ses ayırma ve konuşmacı tanıma için Python 3.12 ortamı (sabit sürümlü paketler). `voice_python.txt` ilgili yolu gösterir.
- `llm\bin` (Vulkan) ve `llm\cpu`: llama.cpp sunucusu; `llm\models\`: Gemma GGUF dosyası; `llama.txt`, `llm_model.txt` yolları tutar.
- `models\`: Kızagan TTS (VoxCPM2), ECAPA, Demucs ağırlıkları.
- `node\`, `tools\`: taşınabilir Node.js ve yt-dlp (`ytdlp.txt`, `node.txt`).
- `voxcpm-train\`: LoRA eğitim betikleri. Kullanıcının ses profili ve eğitim çalışma klasörleri de runtime altındadır.
- `downloads\`, `cache\`: indirme ve geçici veri; `ai_status.json`: AI kurulum durumu.

## 4. Kurulum ve bileşen yedekleme düzeni

Kural: **hiçbir bileşen "en son sürüm"den indirilmez.** Hepsi `scripts/ai/manifest.json` içinde sürüm, boyut, SHA256 ve kaynak listesiyle sabitlenir.

- Her dosya için `urls` sıralıdır: **önce bu deponun GitHub sürümündeki yedek** (`mirror`, şu an `ai-1` etiketi), olmazsa resmi yayıncı. Sihirbaz sırayla dener, her indirmeyi SHA256 ile doğrular, büyük dosyalar `parts` kadar parçalıdır ve kaldığı yerden devam eder.
- `torch` bölümü kart türüne göre PyTorch tekerleklerini seçer (`rocm` / `cuda` / `cpu`). ROCm için `setup-ai.ps1` içindeki `$AmdMap` tablosu kartın adını gfx mimarisine eşler; yeni kart çıkarsa buraya satır eklenir, `scripts/ai/locks/rocm-gfxXXXX.txt` kilit dosyası da gerekir.
- Python paketleri `scripts/ai/locks/*.txt` ve `requirements.txt` ile sabittir; tekerlek dosyalarının yedeği `wheels.json` ile tutulur (`tools/wheel_backup.py`).
- Python'un kendisi, altyazı motorunun paketleri ve Whisper modelleri de yedektedir (`core.json` içindeki `python`, `fw_wheels`, `whisper_models.*.files`; `tools/offline_backup.py`). Yani kurulum yalnızca bu depoya ihtiyaç duyar.
- Panel, bileşenlerin internetteki yeni sürümlerine bakmaz; sürümler bilerek sabittir.
- Kurulumdan sonra GPU gerçekten denenir; çalışmazsa CPU sürümüne geçilir.
- Kural istisnası: `yt-dlp` YouTube değiştikçe bozulabilir; bozulursa kendi yeni sürümünü indirip dener, olmazsa eskiye döner.

### Kurulum sihirbazı (`installer/`)

`Kurulum.cs`, Windows'un kendi .NET Framework derleyicisiyle (`csc.exe`) derlenir; ek bir araç gerekmez. Eklenti paketi (`dist\ColiezAutoCut.zip`) exe'nin içine gömülür. Yönetici izni istemez (`asInvoker`). Logo, simgeler ve bağlantı düğmeleri `installer/logo.*` ve `installer/icons/` içinden gömülür; `logo_uret.py` logoyu üretir. Renkler eklentiyle aynı sade koyu mavidir.

## 5. Testler

Dosyaları **tek tek** ver:

```powershell
node --test tests/i18n.test.js
node --test tests/speech.test.js
node --test tests/dsp.test.js
node --test tests/tools.test.js
node --test tests/logo.test.js
node --test tests/shortcover.test.js
node --test tests/studio.test.js
```

Python testleri `tests/test_*.py` (kanal bilgisi, kapak yazısı, hikâye, ses, meta, sub_overlay, wheel_backup). Çalıştırırken `python -I -m unittest` ya da `pytest` kullanılabilir; saf mantık dosyaları model ve torch gerektirmez, hızlıdır.

Kurallar:

- Kesim asla kelime yutmamalı; sansür zamanı kaymamalı (ses keyframe'leri medya zamanında).
- Altyazıda `initial_prompt` ve `hotwords` kullanma (konuşma kaybettiriyor, test edildi).
- `js/dsp.js` hız değişikliğinde sonuç bire bir aynı kalmalı.
- PowerShell betikleri PowerShell 5.1 uyumlu ve **UTF-8 BOM'lu** olmalı.
- Bash heredoc'ta ters bölü bozulur: kod düzenlemelerini bir dosya düzenleme aracıyla ya da dosyaya yazılmış betikle yap.
- Türkçe metin eklersen `js/i18n.js` içine İngilizcesini de ekle.
- Kapak yazısı, hikâye ve meta çıktıları modele güvenmez: `*_text.py`, `voice_select.py` ve `video_meta.py` denetimleri her çıktıdan sonra çalışır.

## 6. Yeni sürüm çıkarma

1. Sürümü **3 yerde** artır: `CSXS/manifest.xml` (`ExtensionBundleVersion` ve `Extension Version`), `js/main.js` (`const VERSION`), `index.html` (`<small>vX</small>`). `tools/release.py` üçü uyuşmazsa durur. Kurulum sihirbazının `AssemblyVersion` değerini de güncelle (`installer/Kurulum.cs`).
2. Testleri çalıştır (bölüm 5), commit (`feat:` / `fix:` vb. conventional commits) ve `git push`. Commit kimliği olarak GitHub'ın noreply adresi kullanılır; gerçek e-posta yazılmaz.
3. Paketleri üret:

   ```powershell
   python -I tools/release.py
   ```

   `dist/` altında `ColiezAutoCut.zip` (tam kurulum), `ColiezAutoCut-update.zip` (panelin kendini güncellerken indirdiği küçük paket), `version.json` ve `SHA256SUMS.txt` oluşur.
4. Kurulum sihirbazını derle (zip'e ihtiyaç duyar):

   ```powershell
   powershell -ExecutionPolicy Bypass -File installer/build.ps1
   ```

   Çıktı: `dist\ColiezStudioKurulum.exe`. `SHA256SUMS.txt` içine bu exe'nin özetini de eklemeyi unutma.
5. GitHub sürümünü oluştur:

   ```powershell
   gh release create vX.Y.Z dist/ColiezStudioKurulum.exe dist/ColiezAutoCut.zip dist/ColiezAutoCut-update.zip dist/version.json dist/SHA256SUMS.txt --title "Coliez Studio X.Y.Z" --notes "..."
   ```

   Panel, kullanıcıya "Güncelleme var" demek için `version.json`'a bakar.

### AI yedek sürümü (`ai-N` etiketi)

Model ve paket listesi değiştiğinde (yeni model, yeni PyTorch, yeni kart desteği):

```powershell
python -I tools/ai_backup.py <runtime klasörü> <çıkış klasörü>
python -I tools/wheel_backup.py <tekerlek klasörü> <çıkış klasörü>
python -I tools/offline_backup.py <çalışma klasörü> <hugging face hub klasörü>
gh release upload ai-1 <çıkış klasörü>/* --clobber
```

`ai_backup.py` manifest'teki her dosyayı yedek adıyla (`dest` içindeki `/` yerine `__`) koyar ve 2 GB'tan büyükleri `parts` kadar parçaya böler; GitHub sürümlerinde tek dosya sınırı 2 GB'tır. Manifest'i değiştirirsen `created` ve gerekirse `mirror` etiketini (ör. `ai-2`) güncelle. Eski `ai-N` sürümlerini silme: eski eklenti sürümleri onlara bakar.

## 7. Kendini güncelleme ve geri dönüş

`scripts/update-extension.ps1`: `version.json`'u okur, `ColiezAutoCut-update.zip`'i indirir, SHA256 ve açılış testinden geçirir, eski sürümü yedekler ve değiştirir. `-Rollback` yedeğe döner. `js/boot.js` panel açılamazsa otomatik geri dönüşü tetikler; gerçek kullanımda hata veren sürüm `bad.json`'a yazılır ve bir daha kurulmaz.

## 8. Uzun ömür ilkeleri

- Sabit sürüm + SHA256 + GitHub yedeği: kaynak siteler kapansa bile kurulum yapılabilmeli.
- Kurulumdan sonra internet gerekmemeli; çevrimiçi özelliklerin yanında "İnternete bağlıyken daha iyi çalışır" yazmalı ve her veri için en az iki anahtarsız kaynak ile son bilinen değer yedeği olmalı.
- Hiçbir özellik bir hesaba, API anahtarına ya da ücretli servise bağlı olmamalı.
- Yeni özellik eklerken: arka plan işi düşük öncelikli çalışmalı ve `js/power.js` modunu miras almalı (alt süreci panel başlatırsa mod otomatik uygulanır).
- Tek dış risk Adobe'nin panel altyapısıdır; CEP kaldırılırsa UXP'ye taşıma gerekir (`jsx/` mantığı korunur, köprü yeniden yazılır).
