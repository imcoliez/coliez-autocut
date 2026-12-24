# Coliez AutoCut - faster-whisper / Silero VAD yardimcisi.
#   vad    <wav> <out.json>                          -> {"speech": [[s, e], ...]}
#   full   <wav> <out.json> <model> <dil>             -> {"speech": [...], "segs": [...], "lang": "tr", "quiet": [[s, e], ...]}
#   refine <list.json> <out.json> <model> <dil>       -> {"windows": [{"lo", "words": [...]}, ...], "lang": "tr"}
# wav: 16 kHz mono PCM. stdout: "P <saniye>" ilerleme satirlari, en sonda "DONE".
# Not: initial_prompt BILEREK yok. Prompt'a yazilan kelimeler (ozellikle kufurler) Whisper'in
# sessizlikte o kelimeleri uydurmasina yol aciyor; test edildi.
import json
import os
import sys
try:
    sys.stdout.reconfigure(encoding='utf-8'); sys.stderr.reconfigure(encoding='utf-8')
except Exception:
    pass
import wave

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gpu_encoder  # noqa: E402
import quiet  # noqa: E402

SR = 16000
CARD = None  # gpu_encoder.ready: ses kodlayici ekran kartinda calisabiliyorsa dosyalari


def load_wav(path):
    with wave.open(path, "rb") as wf:
        pcm = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16)
    return pcm.astype(np.float32) / 32768.0


def speech_segments(audio):
    from faster_whisper.vad import VadOptions, get_speech_timestamps

    opts = VadOptions(threshold=0.35, min_silence_duration_ms=150, speech_pad_ms=60)
    return [[round(t["start"] / SR, 3), round(t["end"] / SR, 3)] for t in get_speech_timestamps(audio, opts)]


def hf_home():
    """Kurulum, kullanici klasoru ASCII degilse runtime\\hf_home.txt'ye ASCII bir model onbellegi yazar (yoksa None)."""
    la = os.environ.get("LOCALAPPDATA") or os.path.join(os.path.expanduser("~"), "AppData", "Local")
    try:
        with open(os.path.join(la, "ColiezAutoCut", "runtime", "hf_home.txt"), encoding="utf-8-sig") as fh:
            d = fh.read().strip()
        return d if d and os.path.isdir(d) else None
    except OSError:
        return None


HF_HOME_DIR = hf_home()
if HF_HOME_DIR:  # huggingface_hub (faster_whisper icinde) alinmadan once
    os.environ.setdefault("HF_HOME", HF_HOME_DIR)
    os.environ.setdefault("HF_HUB_CACHE", HF_HOME_DIR)


def _short_path(p):
    try:
        import ctypes

        buf = ctypes.create_unicode_buffer(1024)
        n = ctypes.windll.kernel32.GetShortPathNameW(p, buf, 1024)
        if 0 < n < 1024 and buf.value.isascii():
            return buf.value
    except Exception:
        pass
    return None


def _junction_bases():
    for env, sub in (("PUBLIC", "ColiezAutoCut"), ("ProgramData", "ColiezAutoCut"), ("SystemDrive", "ColiezAutoCut")):
        base = os.environ.get(env)
        if base:
            yield os.path.join(base + ("\\" if base.endswith(":") else ""), sub, "ascii")


def _ascii_junction(p):
    """8.3 adi kapali ya da ASCII degilse: ASCII bir yerde modele isaret eden dizin baglantisi (junction, yonetici gerekmez)."""
    import hashlib

    name = "m_" + hashlib.sha1(os.path.normcase(os.path.abspath(p)).encode("utf-8")).hexdigest()[:12]
    for base in _junction_bases():
        if not base.isascii():
            continue
        link = os.path.join(base, name)
        try:
            if os.path.isdir(link) and os.path.samefile(link, p):
                return link
            os.makedirs(base, exist_ok=True)
            if os.path.lexists(link):
                os.rmdir(link)  # eski/bozuk baglanti (junction rmdir ile hedefe dokunmadan silinir)
            import _winapi

            _winapi.CreateJunction(os.path.abspath(p), link)
            if os.path.isdir(link):
                return link
        except Exception as e:
            print("ascii baglanti olmadi:", base, e, file=sys.stderr, flush=True)
    return None


def ascii_path(p):
    # Kullanici adinda Turkce harf varsa (C:\Users\Çağrı\...) model yolunu ASCII yola cevir;
    # yerel model yukleyici (CTranslate2) ASCII disi yollarda acilmayabiliyor. Once kisa (8.3) ad, o da ASCII
    # degilse (8.3 kapali disklerde) ASCII bir klasorde junction. Hicbiri olmazsa sessizce gecmez, uyari yazar.
    if os.name != "nt" or p.isascii() or not os.path.exists(p):
        return p
    return _short_path(p) or _ascii_junction(p) or _warn_non_ascii(p)


NON_ASCII_MSG = ("Model klasörü yolu Türkçe karakter içeriyor ve kısaltılamadı, konuşma modeli açılamadı. "
                 "Kurulumu yeniden çalıştır (model önbelleği Türkçe karaktersiz bir klasöre alınır) ya da "
                 "Windows kullanıcı adında Türkçe karakter olmayan bir hesapla dene. Yol: %s")


def _warn_non_ascii(p):
    print("uyari: model yolu ASCII degil ve ASCII yola cevrilemedi:", p, file=sys.stderr, flush=True)
    return p


def progress(**kw):
    """Panelin okuyabilecegi durum satiri (stdout): PROGRESS {json}."""
    print("PROGRESS " + json.dumps(kw, ensure_ascii=False), flush=True)


def physical_cores():
    # CTranslate2 int8'de hyper-threading cekirdekleri yavaslatiyor: fiziksel cekirdek sayisi ~%10 daha hizli (test edildi)
    logical = os.cpu_count() or 4
    if os.name != "nt":
        return logical
    try:
        import ctypes

        k32 = ctypes.windll.kernel32
        need = ctypes.c_ulong(0)
        k32.GetLogicalProcessorInformation(None, ctypes.byref(need))
        buf = ctypes.create_string_buffer(need.value)
        if not k32.GetLogicalProcessorInformation(buf, ctypes.byref(need)):
            return logical
        size = 32 if ctypes.sizeof(ctypes.c_void_p) == 8 else 24  # SYSTEM_LOGICAL_PROCESSOR_INFORMATION
        off = ctypes.sizeof(ctypes.c_void_p)  # ProcessorMask'tan sonra Relationship
        cores = sum(
            1 for i in range(0, need.value - size + 1, size)
            if int.from_bytes(buf.raw[i + off:i + off + 4], "little") == 0  # RelationProcessorCore
        )
        return cores if 0 < cores <= logical else logical
    except Exception:
        return logical


def cuda_count():
    """NVIDIA (CUDA) kart sayisi; AMD/Intel/hata -> 0 (CPU)."""
    try:
        import ctranslate2

        return int(ctranslate2.get_cuda_device_count())
    except Exception:
        return 0


CUDA_PROBE_TIMEOUT = 60                          # sn: eksik cuDNN/cuBLAS'ta surec asili kalabiliyor
CUDA_COMPUTE_TYPES = ("float16", "int8_float16")  # sirayla denenir; ikisi de olmazsa CPU int8
CUDA_PROBE_FILE = "cuda_probe.json"               # runtime klasorunde, ctranslate2 surumune gore onbellek

# Deneme ayri bir python surecinde: cuDNN/cuBLAS eksikse surec cokup ya da asili kalabiliyor (yakalanamaz hata);
# ana surec bundan etkilenmesin. Kucuk bir sessizlik taninir: uretec tuketilmezse hata ortaya cikmaz.
CUDA_PROBE_CODE = (
    "import sys\n"
    "import numpy as np\n"
    "from faster_whisper import WhisperModel\n"
    "m = WhisperModel(sys.argv[1], device='cuda', compute_type=sys.argv[2])\n"
    "segs, _ = m.transcribe(np.zeros(8000, dtype=np.float32), language='en', beam_size=1,\n"
    "                       vad_filter=False, condition_on_previous_text=False)\n"
    "list(segs)\n"
    "print('CUDA_OK', flush=True)\n"
)


def _runtime_dir():
    la = os.environ.get("LOCALAPPDATA") or os.path.join(os.path.expanduser("~"), "AppData", "Local")
    return os.path.join(la, "ColiezAutoCut", "runtime")


def _ct2_version():
    try:
        import ctranslate2

        return str(getattr(ctranslate2, "__version__", "?"))
    except Exception:
        return "?"


def _read_probe_cache(version):
    try:
        with open(os.path.join(_runtime_dir(), CUDA_PROBE_FILE), encoding="utf-8") as fh:
            d = json.load(fh)
        if d.get("ct2") == version and "compute_type" in d:
            return d
    except (OSError, ValueError, AttributeError):
        pass
    return None


def _write_probe_cache(version, compute_type):
    path = os.path.join(_runtime_dir(), CUDA_PROBE_FILE)
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump({"ct2": version, "compute_type": compute_type}, fh)
        os.replace(tmp, path)
    except OSError as e:
        print("cuda deneme sonucu kaydedilemedi:", e, file=sys.stderr, flush=True)


def _probe_one(src, compute_type):
    import subprocess

    try:
        r = subprocess.run([sys.executable, "-I", "-X", "utf8", "-c", CUDA_PROBE_CODE, src, compute_type],
                           capture_output=True, text=True, encoding="utf-8", errors="replace",
                           timeout=CUDA_PROBE_TIMEOUT, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except subprocess.TimeoutExpired:
        print("ekran karti denemesi zaman asimina ugradi:", compute_type, file=sys.stderr, flush=True)
        return False
    except OSError as e:
        print("ekran karti denemesi baslatilamadi:", e, file=sys.stderr, flush=True)
        return False
    if r.returncode == 0 and "CUDA_OK" in (r.stdout or ""):
        return True
    tail = (r.stderr or "").strip().splitlines()[-1:] or ["kod %s" % r.returncode]
    print("ekran karti denemesi olmadi (%s): %s" % (compute_type, tail[0][-300:]), file=sys.stderr, flush=True)
    return False


def cuda_compute_type(src):
    """Kullanilacak CUDA hesap turu ('float16' / 'int8_float16') ya da None (CPU). Sonuc ctranslate2 surumune gore
    onbellege yazilir: her calismada deneme sureci acilmaz."""
    if cuda_count() <= 0:
        return None
    version = _ct2_version()
    cached = _read_probe_cache(version)
    if cached is not None:
        return cached["compute_type"] if cached["compute_type"] in CUDA_COMPUTE_TYPES else None
    found = next((ct for ct in CUDA_COMPUTE_TYPES if _probe_one(src, ct)), None)
    if os.path.isdir(src):  # model yerelde yoksa deneme kartla ilgili bir sey soylemez: kaydedilmez
        _write_probe_cache(version, found)
    return found


def load_model(src, threads, workers, extra):
    """NVIDIA varsa ayri surecte dogrulanan CUDA hesap turu (float16, sonra int8_float16), olmazsa CPU int8."""
    from faster_whisper import WhisperModel

    ct = cuda_compute_type(src)
    if ct:
        try:
            m = WhisperModel(src, device="cuda", compute_type=ct, num_workers=workers, **extra)
            print("cihaz: cuda (%s)" % ct, file=sys.stderr, flush=True)
            return m
        except Exception as e:
            print("ekran karti kullanilamadi, CPU ile devam:", e, file=sys.stderr, flush=True)
    return WhisperModel(src, device="cpu", compute_type="int8", cpu_threads=threads, num_workers=workers, **extra)


_MODEL = {}  # serve kipinde acik kalan son model: {(ad, isci): model}


def make_model(name, workers=1):
    if (name, workers) in _MODEL:
        return _MODEL[(name, workers)]
    _MODEL.clear()  # ayni anda tek model: RAM
    model = open_model(name, workers)
    if SERVING:
        _MODEL[(name, workers)] = model
    return model


SERVING = False


def on_gpu():
    return any(getattr(m.model, "device", "cpu") != "cpu" for m in _MODEL.values())


def open_model(name, workers=1):
    from faster_whisper import download_model

    threads = max(1, physical_cores() // workers) if workers > 1 else max(2, physical_cores())
    extra = {"download_root": HF_HOME_DIR} if HF_HOME_DIR else {}
    cache = {"cache_dir": HF_HOME_DIR} if HF_HOME_DIR else {}
    try:
        src = download_model(name, local_files_only=True, **cache)  # once yerel kopya: her calismada internete gitmesin
    except Exception:
        try:
            src = download_model(name, **cache)  # ilk kullanim: indir
        except Exception as e:
            print("model indirilemedi:", e, file=sys.stderr, flush=True)
            src = None
            # internet yoksa / indirme bozulduysa elde olan daha kucuk modelle devam et (altyazi hic cikmamasindan iyi)
            for alt in ("medium", "small"):
                if alt == name:
                    continue
                try:
                    src = download_model(alt, local_files_only=True, **cache)
                    print("yedek model kullaniliyor:", alt, file=sys.stderr, flush=True)
                    progress(asama="uyari", mesaj=MODEL_DOWNGRADE_MSG % (name, alt), model=alt, istenen=name)
                    name = alt
                    break
                except Exception:
                    pass
            if src is None:
                src = name
    local = src
    src = ascii_path(src)
    try:
        return load_model(src, threads, workers, extra)
    except Exception as e:
        if os.name == "nt" and os.path.isdir(local) and not str(src).isascii():
            # son care: anlasilmaz CTranslate2 hatasi yerine panelde gosterilecek acik mesaj (en son satir)
            print("model acilamadi:", e, file=sys.stderr, flush=True)
            print(NON_ASCII_MSG % local, file=sys.stderr, flush=True)
            sys.exit(2)
        raise


MODEL_DOWNGRADE_MSG = ("%s konuşma modeli indirilemedi (internet yok ya da indirme bozuk), elde olan daha küçük "
                       "%s modeliyle devam ediliyor; altyazı doğruluğu biraz düşebilir.")


def words_of(seg, off=0.0):
    return [
        {"s": round(w.start + off, 3), "e": round(w.end + off, 3), "w": w.word.strip(), "p": round(w.probability, 3)}
        for w in (seg.words or [])
        if w.word.strip()
    ]


# large-v3-turbo kelime sonlarini medium'dan ~0.15 sn erken bitiriyor (olculdu, cogu dogru ama son hece
# kisilabiliyor). Kesim kelime yutmasin diye kuyruk, sonraki kelimeye tasmadan biraz uzatilir.
TAIL_PAD = {"large-v3-turbo": 0.15, "turbo": 0.15}


def pad_tails(words, extra):
    if extra <= 0:
        return words
    for i, w in enumerate(words):
        nxt = words[i + 1]["s"] if i + 1 < len(words) else w["e"] + extra
        w["e"] = round(max(w["e"], min(w["e"] + extra, nxt)), 3)
    return words


def lang_arg(lang):
    return None if lang == "auto" else lang


PAR_MIN_SEC = 150   # bundan kisa seste bolmeye degmez
PAR_GAP = 1.0       # sadece en az bu kadar uzun sessizliklerin ortasindan bolunur (kelime bolunmez)


def split_points(speech, total, parts):
    # Sesi ~esit parcalara, hedefe en yakin uzun sessizligin ortasindan boler
    gaps = [(speech[i][1] + speech[i + 1][0]) / 2 for i in range(len(speech) - 1)
            if speech[i + 1][0] - speech[i][1] >= PAR_GAP]
    if speech:
        gaps = [g for g in gaps if g > 1.0 and g < total - 1.0]
    cuts = []
    for k in range(1, parts):
        target = total * k / parts
        best = min(gaps, key=lambda g: abs(g - target), default=None)
        if best is not None and (not cuts or best > cuts[-1] + 10):
            cuts.append(best)
    return [0.0] + cuts + [total]


def run_full(audio, model_name, lang, speech):
    # Pencereler zaten birbirinden bagimsiz (condition_on_previous_text=False): ses uzun sessizliklerden
    # bolunup parcalar paralel taninir. 6 cekirdekte 3 parca x 2 cekirdek ~%19 daha hizli (test edildi).
    from concurrent.futures import ThreadPoolExecutor
    import threading

    total = len(audio) / SR
    parts = 3 if total >= PAR_MIN_SEC and physical_cores() >= 4 else 1
    bounds = split_points(speech, total, parts) if parts > 1 else [0.0, total]
    parts = len(bounds) - 1
    model = make_model(model_name, parts)
    release = gpu_encoder.attach(model, CARD) if CARD and model_name in (gpu_encoder.MODEL, "turbo") and model.model.device == "cpu" else None
    done = [0.0] * parts
    langs = [None] * parts
    lock = threading.Lock()

    def one(k):
        lo, hi = bounds[k], bounds[k + 1]
        segments, info = model.transcribe(
            audio[int(lo * SR):int(hi * SR)],
            language=lang_arg(lang),
            beam_size=5,
            word_timestamps=True,
            condition_on_previous_text=False,  # uzun kayitta tekrar dongusunu onler
            vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 500, "speech_pad_ms": 300},
        )
        langs[k] = (getattr(info, "language", None), hi - lo)
        res = []
        for seg in segments:
            res.append({"s": round(seg.start + lo, 3), "e": round(seg.end + lo, 3), "t": seg.text.strip(),
                        "words": words_of(seg, lo)})
            with lock:
                done[k] = seg.end
                print(f"P {sum(done):.2f}", flush=True)  # islenen toplam saniye
        return res

    try:
        with ThreadPoolExecutor(max_workers=parts) as ex:
            results = list(ex.map(one, range(parts)))
        whispers = quiet_speech(model, audio, lang, speech, results)
    finally:
        if release:
            release()  # kart bellegi siradaki yazi modeline kalsin
    segs = sorted((s for r in results for s in r), key=lambda s: s["s"])
    pad_tails([w for s in segs for w in s["words"]], TAIL_PAD.get(model_name, 0))
    for s in segs:
        if s["words"]:
            s["e"] = max(s["e"], s["words"][-1]["e"])
    return segs, main_language(langs), whispers


def quiet_speech(model, audio, lang, speech, results):
    """Fisilti araliklari (kesimden korunur). Bu ek dinleme hata verirse asil dokum bozulmasin: None (panel uyarir, sonucu saklamaz)."""
    def words(x):
        segments, _ = model.transcribe(x, language=lang_arg(lang), beam_size=1, temperature=0.0, word_timestamps=True,
                                       condition_on_previous_text=False)
        return [(w.start, w.end, w.probability) for seg in segments for w in (seg.words or [])]
    known = [tuple(x) for x in speech] + [(w["s"], w["e"]) for r in results for seg in r for w in seg["words"]]
    try:
        return quiet.find(audio, known, words)
    except Exception as e:  # noqa: BLE001
        print("QUIET_ERR " + str(e)[-200:], flush=True)
        return None


def main_language(langs):
    """Parcalarin Whisper'in buldugu dilleri: en uzun sureyi kaplayan dil (bulunamadiysa None)."""
    total = {}
    for item in langs:
        if item and item[0]:
            total[item[0]] = total.get(item[0], 0.0) + item[1]
    return max(total, key=total.get) if total else None


EN_SURE, EN_READ, EN_PAD, EN_SLOW_MAX = 0.9, 0.7, 0.15, 6


def english(model, audio, lo, spans):
    """Emin olunmayan araliklar gercekten Ingilizce mi: once dil sese sorulur, sonra Ingilizce dinlenir; ikisi de netse
    yazilir. Olculdu: Ingilizce sozde dil 0.99+, Turkce sozde ya dil ya da okunan kelimeler esigin altinda kaliyor."""
    out = []
    for a, b in spans:
        x = audio[max(0, int((a - EN_PAD - lo) * SR)):int((b + EN_PAD - lo) * SR)]
        if len(x) < SR // 2 or dict(model.detect_language(x)[2]).get("en", 0) < EN_SURE:
            continue
        segs, _ = model.transcribe(x, language="en", beam_size=1, temperature=0.0, word_timestamps=True, condition_on_previous_text=False)
        ws = [w for s in segs for w in words_of(s, max(lo, a - EN_PAD))]
        if len(ws) >= 2 and sum(w["p"] for w in ws) / len(ws) >= EN_READ:
            out.append({"a": a, "b": b, "words": ws})
    return out


def run_refine(items, model_name, lang):
    # Her pencere ayri, kisa baglamla yeniden dinlenir: kelime zamani cok daha isabetli olur.
    # Pencereler birbirinden bagimsiz: 3'ten fazlaysa paralel taninir.
    from concurrent.futures import ThreadPoolExecutor
    import threading

    workers = 3 if len(items) >= 3 and physical_cores() >= 4 else 1
    model = make_model(model_name, workers)
    release = gpu_encoder.attach(model, CARD) if CARD and model_name in (gpu_encoder.MODEL, "turbo") and model.model.device == "cpu" else None
    fast = bool(release) or on_gpu()   # islemcide her soru saniyeler surer: sayisi sinirli
    lock = threading.Lock()
    count = [0]

    langs = []

    def one(it):
        audio = load_wav(it["wav"])
        segments, info = model.transcribe(
            audio, language=lang_arg(lang), beam_size=5, word_timestamps=True,
            condition_on_previous_text=False, vad_filter=False,
        )
        ws = pad_tails([w for seg in segments for w in words_of(seg, it["lo"])], TAIL_PAD.get(model_name, 0))
        spans = [s for s in it.get("soft") or [] if s[1] > s[0]] if lang in ("tr", "auto") and getattr(info, "language", "tr") == "tr" else []
        en = english(model, audio, it["lo"], spans if fast else spans[:max(1, EN_SLOW_MAX // len(items))])
        with lock:
            count[0] += 1
            langs.append((getattr(info, "language", None), len(audio) / SR))
            print(f"P {count[0]}", flush=True)
        return {"lo": it["lo"], "words": ws, "en": en}

    try:
        with ThreadPoolExecutor(max_workers=workers) as ex:
            windows = list(ex.map(one, items))  # sira korunur
    finally:
        if release:
            release()  # kart bellegi siradaki yazi modeline kalsin
    return windows, main_language(langs)


SCORE_MIN_FRAMES, SCORE_PAD, SCORE_MAX_FRAMES = 800, 200, 3000   # 100 kare = 1 sn


def run_score(items, model_name, lang):
    """Verilen yazilarin sese ne kadar uydugu: ses tanima modeline her yazi zorla okutulur, kelime parcalarinin
    olasilik toplami (log) doner. items: [{wav, texts: [yazi, ...]}] -> [[puan, ...]]; yuksek olan sese daha uygun.
    Kodlayiciya 30 sn yerine satirin boyu kadar pencere verilir: olculdu, 5 kat hizli ve ayni ayrimi yapiyor."""
    from concurrent.futures import ThreadPoolExecutor
    from faster_whisper.tokenizer import Tokenizer

    workers = 3 if len(items) >= 3 and physical_cores() >= 4 else 1
    model = make_model(model_name, workers)
    tok = Tokenizer(model.hf_tokenizer, model.model.is_multilingual, task="transcribe", language=lang)

    def one(it):
        feats = model.feature_extractor(load_wav(it["wav"]))
        n = min(feats.shape[-1], SCORE_MAX_FRAMES)
        want = min(SCORE_MAX_FRAMES, max(SCORE_MIN_FRAMES, n + SCORE_PAD))
        enc = model.encode(np.pad(feats[:, :n], ((0, 0), (0, want - n)), constant_values=float(feats.min())))
        row = []
        for text in it["texts"]:
            res = model.model.align(enc, tok.sot_sequence, [tok.encode(" " + text.strip())], n)[0]
            row.append(round(float(np.sum(np.log(np.maximum(res.text_token_probs, 1e-10)))), 3))
        print("P 1", flush=True)
        return row

    with ThreadPoolExecutor(max_workers=workers) as ex:
        return list(ex.map(one, items))


def serve():
    """Her satir bir is: ["full", wav, out, model, dil]. Is bitince "JOB_END <kod>". Model isler arasinda acik kalir.
    Ekran kartindaysa (NVIDIA) isten sonra kapanir: bellek yazi modeline lazim."""
    global SERVING, CARD
    SERVING = True
    CARD = gpu_encoder.ready(gpu_encoder.MODEL)
    import traceback

    for line in sys.stdin:
        if not line.strip():
            continue
        code = 0
        try:
            sys.argv = [sys.argv[0]] + [str(x) for x in json.loads(line)]
            main()
        except SystemExit as e:
            code = e.code if isinstance(e.code, int) else 1
        except Exception:
            traceback.print_exc()
            code = 1
        sys.stderr.flush()
        print("JOB_END %d" % code, flush=True)
        if code or on_gpu():
            return


def main():
    global CARD
    mode = sys.argv[1]
    if mode in ("full", "refine") and not SERVING:
        CARD = gpu_encoder.ready(sys.argv[4])
    if mode == "score":
        with open(sys.argv[2], encoding="utf-8") as fh:
            items = json.load(fh)
        with open(sys.argv[3], "w", encoding="utf-8") as fh:
            json.dump({"scores": run_score(items, sys.argv[4], sys.argv[5])}, fh)
        print("DONE", flush=True)
        return
    if mode == "refine":
        items = json.load(open(sys.argv[2], encoding="utf-8"))
        windows, lang = run_refine(items, sys.argv[4], sys.argv[5])
        result = {"windows": windows, "lang": lang}
    else:
        audio = load_wav(sys.argv[2])
        result = {"speech": speech_segments(audio)}
        print("V", flush=True)
        if mode == "full":
            # lang: Whisper'in buldugu dil ('tr', 'en'...); dil 'auto' secildiyse panel harf kurallarini buna gore uygular
            result["segs"], result["lang"], whispers = run_full(audio, sys.argv[4], sys.argv[5], result["speech"])
            result["quiet_ok"] = whispers is not None
            result["quiet"], result["unheard"] = whispers or ([], [])
    with open(sys.argv[3], "w", encoding="utf-8") as fh:
        json.dump(result, fh, ensure_ascii=False)
    print("DONE", flush=True)


if __name__ == "__main__":
    serve() if sys.argv[1:2] == ["serve"] else main()
