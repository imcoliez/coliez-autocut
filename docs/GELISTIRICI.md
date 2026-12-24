# Coliez Studio: geliştirici kılavuzu

Bu belge, projeyi yıllar sonra bile ayağa kaldırabilmek için yazıldı. Kullanıcı tarafı için [README](../README.md) var.

> Adlandırma: kullanıcıya görünen ad **Coliez Studio**. Eklenti kimliği (`com.coliez.autocut`), klasör adı (`ColiezAutoCut`) bilerek eski kaldı; GitHub deposu `imcoliez/coliez-studio` (eski `coliez-autocut` adresi buraya yönlenir); değiştirirsen mevcut kullanıcıların güncellemesi kopar.

## 1. Genel mimari

Coliez Studio bir Adobe **CEP** eklentisidir (Premiere Pro 2020 ve sonrası). Üç katman:

1. **Panel (HTML + JavaScript, Node açık).** `index.html` ve `js/*.js`. Arayüz, ayarlar, iş akışı ve alt süreç yönetimi burada. Node erişimi açık olduğu için ffmpeg, Python ve PowerShell'i panel doğrudan başlatır.
2. **Premiere köprüsü (ExtendScript).** `jsx/host.jsx` ve `jsx/tools.jsx`. Timeline'a dokunan her şey (kesme, marker, track, keyframe, import) burada. **Yalnızca ES3 yazılır** (let/const, arrow, template literal, `Array.prototype.map` yok). Panel her açılışta `$.evalFile` ile yeniden yükler.
3. **Yerel iş motorları (Python / PowerShell / harici programlar).** `scripts/*.py` ve `scripts/*.ps1`. Ağır işler (konuşma tanıma, altyazı denetimi, an seçimi, kapak yazısı, açıklama) burada; panel bunları alt süreç olarak başlatır ve stdout üzerinden ilerleme okur.

Veri akışı örneği (Hepsini yap): panel > `jsx/host.jsx` ile timeline'ı oku > ffmpeg ile ses çıkar > `fw_transcribe.py` ile kelime zamanlı döküm > `js/dsp.js` ile kesim planı > `host.jsx` ile kesimleri uygula > sıradaki adımlar (sansür, zoom, fragman, abone paneli, Shorts, kapak, meta).

### Alt süreç ilerleme protokolü

Python araçları ilerlemeyi satır satır `PROGRESS {json}` biçiminde yazar. `js/studio-core.js` parçalı gelen akışı tamamlanmış satırlara ayırır (saf mantık, node ile test edilir). PowerShell kurulum betikleri `ADIM n/m` ve `ILERLEME <biten bayt> <toplam bayt> <iş>` satırları yazar; kurulum sihirbazı bunları okuyup çubuğu çizer.

## 2. Depo yapısı

```
CSXS/manifest.xml        Eklenti bildirimi (sürüm burada, Premiere uyumluluk aralığı burada)
index.html               Panel arayüzü (sekmeler: Ana, Kes, Altyazı, Shorts · Kapak, Yayın, Kanal, Araçlar, Ayarlar)
js/icons.js              Çizgi simgeler (sekme, adım, kutu, araç başlığı); yeni araç eklersen adını buraya yaz
js/
  boot.js                Açılış koruması: küçük ve bağımsız kalmalı (panel bozulursa kendini toparlar)
  main.js                Ana panel mantığı, const VERSION
  tools.js, tools-core.js  Araçlar sekmesi (zoom, geçiş, karartma, kamera, tekrar) ve saf mantığı
  speech.js              Küfür listeleri, altyazı satırları, ASS üretimi
  dsp.js                 Ses analizi (eşik, dolgu, nefes)
  allinone.js            "Hepsini yap" akışı
  shortcover.js, thumb.js, logo-finder.js, covertext.js   Shorts kapağı, kapak yapıcı, logo bulma, kapak yazısı
  paint.js               Kapak çizen yapay zekânın panel tarafı: kareyi paint.py'ye verir, istek kutusu, geri alma
  coverstyle.js          Kapak tarzları ve seçilen kapaklardan tarz öğrenme (yalnızca bu bilgisayarda saklanır)
  scenetext.js, titlefx.js   Yazıyı ve logoyu sahnenin içine yerleştirme, yazı görünümleri
  viral.js               Fragman ve Shorts: an seçimi, dışa aktarma
  shortscore.js          Shorts puan kartı (alt puanlar, neden seçildi, öneri)
  remind.js              Kesimden sonra eksik Shorts / kapak hatırlatması (çıktı klasörüne bakar)
  moments.js             En iyi anları yerel modelle bulur (fragman, Shorts ve kapak aynı listeyi kullanır)
  subcheck.js            Altyazı denetimi: yanlış duyulan kelimeler (model önerir, ses doğrular)
  channels.js            Birden fazla kanal: kanala ait kayıtlar (KEYS) ayrı saklanır, geçiş panel açılırken yapılır; kanala ait yeni bir ayar eklersen KEYS'e yaz
  chanbar.js             Kanal listesi ve üstteki kanal resmi
  subtrust.js            Altyazıya girecek sözün son kapısı: söylenmeyen (özellikle dinî) söz yazılmaz, İngilizce İngilizce kalır
  studio.js, studio-core.js   Kanal bağlama, abone paneli ayarları, Python süreçleri
  calls.js, subpanel.js  Konuşmadaki abone / beğeni / yorum çağrılarını bulma ve panel animasyonu
  meta.js                Başlık, açıklama, bölümler, etiketler
  bot.js, bot-core.js    Chat Coliez: sohbet ekranı, sohbet listesi, mesaj biçimi, panel bilgisi
  botpremiere.js         Sohbetin Premiere'e bakan gözü: projenin o anki durumu (jsx botState, yalnızca okur) ve zamana git / işaret / kaydet
  bot-acts.js            Yazıyla ya da sesle verilen işler (yeni düğme eklersen komutunu buraya yaz)
  botnudge.js            Kendiliğinden yazılan mesajlar (iş bitince, günün ilk açılışında); model çalıştırmaz
  mascotplay.js, mascotlife.js   Figürün fiziği ve laf listeleri; molaları, uykusu, kendiliğinden konuşması
  ctxmenu.js             Panelin sağ tık menüsü
  hoverplay.js, subject.js   Shorts önizlemesi; kapakta karakterin yerini bulma
  power.js               Nazik / Tam güç modu (alt süreç önceliği ve çekirdek maskesi)
  hosttext.js            Premiere (jsx) hata metinlerinin düzgün Türkçe / İngilizcesi; jsx tarafına yeni ERR| eklersen buraya da ekle
  focus.js, diag.js      Odak ve tanılama / sistem testi
  i18n.js                TR/EN metinler (Türkçe metin eklersen EN karşılığını da ekle)
jsx/host.jsx, tools.jsx  ExtendScript (yalnızca ES3)
scripts/
  common.ps1             Ortak PowerShell yardımcıları (yollar, Say, indirme)
  install.ps1            Kur.bat ve kurulum sihirbazının çağırdığı ana kurulum
  setup-runtime.ps1      Python + faster-whisper + Whisper modelleri + ffmpeg kurulum / güncelleme
  setup-ai.ps1           Yapay zekâ ortamı: ekran kartı algılama, llama.cpp, Gemma, kapak çizen yapay zekâ, yt-dlp, VC++
  update-extension.ps1   Eklentinin kendini GitHub'dan güncellemesi (-Rollback ile geri dönüş)
  get-whisper.ps1        whisper.cpp yedek motoru
  fw_transcribe.py       faster-whisper (vad / full / refine / score)
  quiet.py               Fısıltı ve çok kısık konuşmayı bulur (yükseltip yeniden dinleyerek); jumpcut bu yerleri kesmez
  gpu_encoder.py         Ses kodlayıcıyı ekran kartında çalıştırır (ONNX Runtime + DirectML); olmazsa işlemci
  llm.py                 Yerel yazı modeli sunucusu (ekran kartı olmazsa işlemciye düşer)
  compact_json.py        Yazı modelinin girintisiz JSON yazmasını sağlayan dilbilgisi (daha az harf, daha hızlı)
  vram.py                Ekran kartında gerçekten boş olan belleği ölçer (modelin sığmayan kısmı işlemciye verilir)
  moments.py             En iyi anlar + kapak yazıları (tek model oturumu)
  sub_check.py           Altyazı denetimi önerileri
  text_tools.py          Türkçe metin yardımcıları
  cover_text.py          Kapak yazısı seçenekleri ve denetimi
  paint.py               Kapak resmini çizer (stable-diffusion.cpp + FLUX.2 klein 4B); kaynağı her zaman videonun karesidir
  tts.py                 Metni sese çevir: VoxCPM2 (llama-server /tts), cümleler paragraf içinde ~300 harflik parçalar hâlinde birlikte okunur (tek tek okununca ton zıplıyor), konuşma tanımayla dinlenir, yanlış okunan ya da tonu kayan parça yeniden okunur; panel tarafı js/tts.js
  trnorm/                Türkçe yazıyı okunuşuna çeviren kitaplık (Apache-2.0, değiştirilmedi)
  people.py              Karede insan var mı (YOLOX-S, işlemcide): eşya insan sanılmaz, boş sahneye insan çizilmez
  cover_wish.py          Panele yazılan kapak isteğini ayırır: görüntü, yazı, görünüm, yer
  channel_info.py        Kanal adı, resmi ve son başlıklar (anahtarsız)
  channel_stats.py       Kanal istatistikleri: kanal sayfası + RSS + yt-dlp (anahtarsız), panel tarafı js/chstats.js
  bot.py, bot_web.py     Chat Coliez'in cevabı ve izinli, anahtarsız kaynaklardan araştırma
  trends.py              oyun için aranan sözler ve tür: YouTube -> Dailymotion, Steam -> Wikidata -> Vikipedi; internetsiz son bilinen
  dictate.py             Mikrofondaki konuşmayı canlı yazıya döker
  video_meta.py          Başlık, açıklama, bölüm ve etiket üretimi
  ai/                    manifest.json (model / araç listesi), core.json, fw-lock.txt
img/logo.svg             Tek logo kaynağı; değiştirince python installer/logo_uret.py ve installer/ico_uret.py çalıştır (Edge ya da Chrome ister)
installer/               Kurulum sihirbazı (Kurulum.cs, build.ps1, app.manifest, logo.*, icons/)
tools/                   release.py, ai_backup.py, core_backup.py, offline_backup.py
tests/                   Node ve Python testleri
sounds/                  Bitiş sesi, ördek sesi, metni sese çevirmenin yapay sesleri (ses_kadin.wav, ses_erkek.wav tempolu; ses_*_hikaye.wav sakin anlatım)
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
| `Masaüstü\Coliez Studio\<video adı>\` | `Altyazı`, `Shorts`, `Kapak`, `Açıklama` çıktıları |

`runtime` içinde:

- `python\`, `uv\`, `env-*\`: Whisper için Python ortamı. `python.txt` etkin yolu, `python.prev.txt` bir öncekini tutar; `bad.json` sorunlu sürümleri, `status.json` durumu kaydeder.
- `ffmpeg-<sürüm>\` ve `ffmpeg.txt` (etkin yol, `*.prev.txt` geri dönüş).
- `llm\bin` (Vulkan) ve `llm\cpu`: llama.cpp sunucusu; `llm\models\`: Gemma GGUF dosyası; `llama.txt`, `llm_model.txt` yolları tutar.
- `paint\bin\` (`sd-cli.exe` ve dll'ler), `paint\models\` (`flux2-klein-4b-Q4_K_M.gguf`, `qwen3-4b-Q4_K_M.gguf`, `flux2-vae.safetensors`), `paint\work\` (çalışırken oluşur): kapak çizen yapay zekâ. `js/paint.js` ve `scripts/paint.py` tam bu yolları bekler; manifest'teki `dest` değerini değiştirirsen onları da değiştir.
- Yazı modeli ekran kartında önce sıkıştırılmış kısa süreli hafıza ile açılır (`llm.py` içindeki `KV_Q8`; 8 GB kartta ~1,7 kat hızlı), olmazsa düz ayarla, o da olmazsa CPU ile.
- Vulkan sürücüsü boş belleği öteki programları saymadan söyler; Premiere belleği doldurunca model taşar ve 3-7 kat yavaşlar. `vram.py` gerçek kullanımı Windows sayaçlarından okuyup `--fit-target` verir. Ölçülemezse ya da birden çok kart varsa llama.cpp'nin kendi ayarı kalır.
- Konuşma tanımanın ağır kısmı (kodlayıcı) 4 GB+ kartta `gpu_encoder.py` ile çalışır (yalnızca `full` kipi, `large-v3-turbo`). Kart ilk kullanımda ayrı süreçte denenir: sonuç `REFERENCE` ile karşılaştırılır, hız ölçülür; karar `runtime\speech_gpu.json`'a yazılır, sürücü değişince yeniden denenir. Modelin dosyası değişirse `REFERENCE` de yenilenmelidir.
- Modeller işler arasında kısa süre açık kalır (`js/warm.js`): yazı modeli `llm.py --serve` ile (betikler `COLIEZ_LLM_PORT` üzerinden bağlanır), konuşma modeli `fw_transcribe.py serve` ile. Açılamazsa her iş eskisi gibi kendi sürecinde çalışır. 14 GB'tan az RAM'de kapalıdır.
- Ekran kartında yazı modeli 3 parçayı aynı anda işler (`Llm.map`, `text_tools.each`); işlemcide sırayla. "Hepsini yap" boyunca model açık tutulur (`ACSTUDIO.hold`).
- Kesim koruması iki katlıdır: `quiet.py` kelime duyulan fısıltıları, `D.quietSpeech` kesim içinde uzun süren kısık sesi korur. Arka plan gürültüsünden daha kısık fısıltı ayırt edilemez.
- Yazı modelinin JSON cevabında satır atlamayı yasaklamak (`logit_bias`) yazmayı 2 kat kısaltır ama an seçiminin kalitesini düşürür (denendi): kullanma.
- `tools\`: yt-dlp (`ytdlp.txt`).
- `downloads\`, `cache\`: indirme ve geçici veri; `ai_status.json`: AI kurulum durumu.

## 4. Kurulum ve bileşen yedekleme düzeni

Kural: **hiçbir bileşen "en son sürüm"den indirilmez.** Hepsi `scripts/ai/manifest.json` içinde sürüm, boyut, SHA256 ve kaynak listesiyle sabitlenir.

- Her dosya için `urls` sıralıdır: **önce resmi yayıncı**, olmazsa bu deponun GitHub sürümündeki yedek (`mirror`, şu an `ai-1` etiketi). Sihirbaz sırayla dener, her indirmeyi SHA256 ile doğrular, büyük dosyalar `parts` kadar parçalıdır ve kaldığı yerden devam eder.
- Python'un kendisi, altyazı motorunun paketleri ve Whisper modelleri de yedektedir (`core.json` içindeki `python`, `fw_wheels`, `whisper_models.*.files`; `tools/offline_backup.py`). Yani resmi sitelerin hepsi kapansa da kurulum yalnızca bu depoyla yapılabilir. Depo da kapanırsa: `tools/yedek_klasoru.ps1 "E:\Coliez Studio Yedek"` her şeyi (yaklaşık 20 GB) harici diske indirir; o klasördeki `ColiezStudioKurulum.exe` internetsiz kurar.
- Panel, bileşenlerin internetteki yeni sürümlerine bakmaz; sürümler bilerek sabittir.
- Kurulumdan sonra GPU gerçekten denenir; çalışmazsa CPU sürümüne geçilir.
- Kapak çizen yapay zekâ (manifest'te `"group": "paint"`, yaklaşık 5 GB) isteğe bağlıdır ve en son adımda kurulur. Kart 4 GB'tan küçükse ya da denemede çalışmadıysa atlanır. Disk ya da internet yetmez, indirme olmazsa kurulum yine başarılı biter (çıkış 0). Sonuç `ai_status.json` içindeki `paint` alanındadır: `ok`, `card`, `gpu`, `space`, `net`, `failed`. `problems` listesine girmez; sihirbaz bitiş sayfasında bir cümleyle söyler. Kurulumu tekrar çalıştırmak yalnızca eksik dosyaları indirir.
- Metni sese çeviren model (`"group": "tts"`, yaklaşık 3,6 GB) da isteğe bağlıdır ve kapaktan sonra kurulur; kart gerekmez, sığmazsa işlemcide okur. Sonuç `ai_status.json` içindeki `tts` alanındadır: `ok`, `space`, `net`, `failed`. Sesler modelin kendi tasarladığı yapay seslerdir; kişi sesi klonlama yoktur ve eklenmez.
- Yeni bir indirme eklersen `installer/Kurulum.cs` içindeki `Purpose` listesine ne işe yaradığını Türkçe ve İngilizce yaz.
- Kural istisnası: `yt-dlp` YouTube değiştikçe bozulabilir; bozulursa `scripts/ytdlp_run.py` resmi son sürümü `SHA2-256SUMS` ile doğrulayıp ayrı dosyaya (`yt-dlp-yeni.exe`) indirir ve dener; çalışmazsa siler, sabit sürüm yerinde durur. Yeni sürüm günde en çok bir kez denenir. O da olmazsa kanal sayfası doğrudan okunur.

### Kurulum sihirbazı (`installer/`)

`Kurulum.cs`, Windows'un kendi .NET Framework derleyicisiyle (`csc.exe`) derlenir; ek bir araç gerekmez. Eklenti paketi (`dist\ColiezAutoCut.zip`) exe'nin içine gömülür. Yönetici izni istemez (`asInvoker`). Logo, simgeler ve bağlantı düğmeleri `installer/logo.*` ve `installer/icons/` içinden gömülür; `logo_uret.py` logoyu üretir. Renkler eklentiyle aynı sade koyu mavidir.

## 5. Testler

```powershell
node --test (Get-ChildItem tests\*.test.js).FullName
```

Python testleri `tests/test_*.py`: `python -X utf8 -I tests/test_moments.py` gibi tek tek çalıştırılır; model gerektirmez, hızlıdır.

Kurallar:

- Kesim asla kelime yutmamalı; sansür zamanı kaymamalı (ses keyframe'leri medya zamanında).
- Altyazıda `initial_prompt` ve `hotwords` kullanma (konuşma kaybettiriyor, test edildi).
- `js/dsp.js` hız değişikliğinde sonuç bire bir aynı kalmalı.
- PowerShell betikleri PowerShell 5.1 uyumlu ve **UTF-8 BOM'lu** olmalı.
- Bash heredoc'ta ters bölü bozulur: kod düzenlemelerini bir dosya düzenleme aracıyla ya da dosyaya yazılmış betikle yap.
- Türkçe metin eklersen `js/i18n.js` içine İngilizcesini de ekle.
- Model çıktısına güvenilmez: kapak yazısı, açıklama, an seçimi ve altyazı düzeltmeleri her zaman koddaki denetimlerden geçer. Altyazıda son sözü ses söyler (`fw_transcribe.py score`): sese uymayan düzeltme atılır, kelime zamanı hiç değişmez.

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

Model ve paket listesi değiştiğinde (yeni yazı modeli, yeni llama.cpp):

```powershell
python -I tools/ai_backup.py <runtime klasörü> <çıkış klasörü> [id ya da grup ...]
python -I tools/offline_backup.py <çalışma klasörü> <hugging face hub klasörü>
gh release upload ai-1 <çıkış klasörü>/* --clobber
```

`ai_backup.py` manifest'teki her dosyayı yedek adıyla (`dest` içindeki `/` yerine `__`) koyar ve 2 GB'tan büyükleri `parts` kadar parçaya böler; GitHub sürümlerinde tek dosya sınırı 2 GB'tır. Sona id ya da grup yazarsan yalnızca onları hazırlar (ör. `paint`). Manifest'i değiştirirsen `created` ve gerekirse `mirror` etiketini (ör. `ai-2`) güncelle. Eski `ai-N` sürümlerini silme: eski eklenti sürümleri onlara bakar.

## 7. Kendini güncelleme ve geri dönüş

`scripts/update-extension.ps1`: `version.json`'u okur, `ColiezAutoCut-update.zip`'i indirir, SHA256 ve açılış testinden geçirir, eski sürümü yedekler ve değiştirir. `-Rollback` yedeğe döner. `js/boot.js` panel açılamazsa otomatik geri dönüşü tetikler; gerçek kullanımda hata veren sürüm `bad.json`'a yazılır ve bir daha kurulmaz.

## 8. Uzun ömür ilkeleri

- Sabit sürüm + SHA256 + GitHub yedeği: kaynak siteler kapansa bile kurulum yapılabilmeli.
- Kurulumdan sonra internet gerekmemeli; çevrimiçi özelliklerin yanında "İnternete bağlıyken daha iyi çalışır" yazmalı ve her veri için en az iki anahtarsız kaynak ile son bilinen değer yedeği olmalı.
- Hiçbir özellik bir hesaba, API anahtarına ya da ücretli servise bağlı olmamalı.
- Yeni özellik eklerken: arka plan işi düşük öncelikli çalışmalı ve `js/power.js` modunu miras almalı (alt süreci panel başlatırsa mod otomatik uygulanır).
- Tek dış risk Adobe'nin panel altyapısıdır; CEP kaldırılırsa UXP'ye taşıma gerekir (`jsx/` mantığı korunur, köprü yeniden yazılır).
