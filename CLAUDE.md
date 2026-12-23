# Coliez Studio — geliştirme notları (Claude için)

Adobe Premiere Pro CEP eklentisi. Bu klasör hem **canlı kurulum** (Premiere buradan yükler) hem de **git deposu**: https://github.com/imcoliez/coliez-studio (herkese açık).
Kullanıcı Türkçe ve samimi konuşur ("aga"); işlerin baştan sona yapılmasını ister.

## Yapı
- `index.html` + `js/main.js` (panel, Node açık) · `js/speech.js` (küfür listeleri, altyazı satırları, ASS) · `js/dsp.js` · `js/i18n.js` (TR/EN; Türkçe metin eklersen EN karşılığını da ekle) · `js/boot.js` (açılış koruması, küçük ve bağımsız kalmalı)
- `jsx/host.jsx` — ExtendScript (yalnızca ES3!). Panel her açılışta `$.evalFile` ile yeniden yükler.
- `scripts/fw_transcribe.py` — faster-whisper (vad / full / refine / score); `scripts/quiet.py` fısıltıyı bulur (jumpcut kesmez)
- Yerel yapay zekâ (llama.cpp + Gemma): `scripts/llm.py` (sunucu), `moments.py` (anlar), `cover_text.py` (kapak yazısı), `sub_check.py` (altyazı denetimi), `video_meta.py` (başlık/açıklama); kapak resmi: `paint.py` (FLUX.2 klein, stable-diffusion.cpp), `cover_wish.py` (düz Türkçe istek), `js/paint.js`, `js/scenetext.js` (sahneye gömülü yazı), `js/coverstyle.js` (tarz öğrenme); panel tarafı `js/moments.js`, `js/covertext.js`, `js/subcheck.js`, `js/meta.js`. Ayrıntı: `docs/GELISTIRICI.md`
- `scripts/common.ps1`, `setup-runtime.ps1` (Python/faster-whisper/model/ffmpeg kurulum+güncelleme), `update-extension.ps1` (eklentinin kendini GitHub'dan güncellemesi / `-Rollback`), `install.ps1` (Kur.bat bunu çalıştırır). PowerShell 5.1 uyumlu ve UTF-8 **BOM'lu** olmalı.
- Çalışma ortamı: `%LOCALAPPDATA%\ColiezAutoCut\runtime` (python.txt / ffmpeg.txt etkin yollar, *.prev.txt geri dönüş, bad.json sorunlu sürümler, status.json).

## Kurallar
- Kesim asla kelime yutmamalı; sansür zamanı kaymamalı (ses keyframe'leri medya zamanında).
- Altyazıda `initial_prompt` / `hotwords` kullanma (konuşma kaybettiriyor, test edildi).
- Bash heredoc'ta ters bölü bozuluyor: kod düzenlemelerini Edit/Write aracıyla ya da dosyaya yazılmış python betiğiyle yap.
- Testler: `node --test tests/*.test.js` ve her `tests/test_*.py` için `python -X utf8 -I tests/test_X.py`.
- DSP'de hız değişikliği yaparsan sonucu bire bir aynı tutmaya çalış (processFeat'teki tamsayı toplamları sırası değişse de aynıdır; FFT'nin sırası değişirse değerler kayar).

## Yeni sürüm çıkarma (kullanıcıların paneline "Güncelleme var" düşer)
1. Sürümü 3 yerde artır: `CSXS/manifest.xml` (ExtensionBundleVersion + Extension Version), `js/main.js` (`const VERSION`), `index.html` (`<small>vX</small>`).
2. Testleri çalıştır, commit (conventional: `feat:` / `fix:`), `git push`.
3. `python -I tools/release.py` → `dist/` (ColiezAutoCut.zip, ColiezAutoCut-update.zip, version.json; imzalar), ardından `powershell -File installer/build.ps1` → ColiezStudioKurulum.exe ve SHA256SUMS.txt.
4. `gh release create vX.Y.Z dist/ColiezAutoCut.zip dist/ColiezAutoCut-update.zip dist/version.json dist/SHA256SUMS.txt dist/ColiezStudioKurulum.exe --title "Coliez Studio X.Y.Z" --notes "..."`
Commit kimliği: `imcoliez <347347034+imcoliez@users.noreply.github.com>` (gerçek e-posta asla).
