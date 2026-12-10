# Coliez AutoCut - faster-whisper / Silero VAD yardimcisi.
#   vad    <wav> <out.json>                          -> {"speech": [[s, e], ...]}
#   full   <wav> <out.json> <model> <dil>             -> {"speech": [...], "segs": [...]}
#   refine <list.json> <out.json> <model> <dil>       -> {"windows": [{"lo", "words": [...]}, ...]}
# wav: 16 kHz mono PCM. stdout: "P <saniye>" ilerleme satirlari, en sonda "DONE".
# Not: initial_prompt BILEREK yok. Prompt'a yazilan kelimeler (ozellikle kufurler) Whisper'in
# sessizlikte o kelimeleri uydurmasina yol aciyor; test edildi.
import json
import os
import sys
import wave

import numpy as np

SR = 16000


def load_wav(path):
    with wave.open(path, "rb") as wf:
        pcm = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16)
    return pcm.astype(np.float32) / 32768.0


def speech_segments(audio):
    from faster_whisper.vad import VadOptions, get_speech_timestamps

    opts = VadOptions(threshold=0.35, min_silence_duration_ms=150, speech_pad_ms=60)
    return [[round(t["start"] / SR, 3), round(t["end"] / SR, 3)] for t in get_speech_timestamps(audio, opts)]


def ascii_path(p):
    # Kullanici adinda Turkce harf varsa (C:\Users\Çağrı\...) model yolunu kisa (8.3) ASCII yola cevir;
    # yerel model yukleyici ASCII disi yollarda sorun cikarabiliyor.
    if os.name != "nt" or p.isascii():
        return p
    try:
        import ctypes

        buf = ctypes.create_unicode_buffer(1024)
        n = ctypes.windll.kernel32.GetShortPathNameW(p, buf, 1024)
        if 0 < n < 1024 and buf.value.isascii():
            return buf.value
    except Exception:
        pass
    return p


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


def make_model(name, workers=1):
    from faster_whisper import WhisperModel, download_model

    threads = max(1, physical_cores() // workers) if workers > 1 else max(2, physical_cores())
    try:
        src = download_model(name, local_files_only=True)  # once yerel kopya: her calismada internete gitmesin
    except Exception:
        try:
            src = download_model(name)  # ilk kullanim: indir
        except Exception as e:
            print("model indirilemedi:", e, file=sys.stderr, flush=True)
            src = None
            # internet yoksa / indirme bozulduysa elde olan daha kucuk modelle devam et (altyazi hic cikmamasindan iyi)
            for alt in ("medium", "small"):
                if alt == name:
                    continue
                try:
                    src = download_model(alt, local_files_only=True)
                    print("yedek model kullaniliyor:", alt, file=sys.stderr, flush=True)
                    name = alt
                    break
                except Exception:
                    pass
            if src is None:
                src = name
    src = ascii_path(src)
    return WhisperModel(src, device="cpu", compute_type="int8", cpu_threads=threads, num_workers=workers)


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
    done = [0.0] * parts
    lock = threading.Lock()

    def one(k):
        lo, hi = bounds[k], bounds[k + 1]
        segments, _ = model.transcribe(
            audio[int(lo * SR):int(hi * SR)],
            language=lang_arg(lang),
            beam_size=5,
            word_timestamps=True,
            condition_on_previous_text=False,  # uzun kayitta tekrar dongusunu onler
            vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 500, "speech_pad_ms": 300},
        )
        res = []
        for seg in segments:
            res.append({"s": round(seg.start + lo, 3), "e": round(seg.end + lo, 3), "t": seg.text.strip(),
                        "words": words_of(seg, lo)})
            with lock:
                done[k] = seg.end
                print(f"P {sum(done):.2f}", flush=True)  # islenen toplam saniye
        return res

    with ThreadPoolExecutor(max_workers=parts) as ex:
        results = list(ex.map(one, range(parts)))
    segs = sorted((s for r in results for s in r), key=lambda s: s["s"])
    pad_tails([w for s in segs for w in s["words"]], TAIL_PAD.get(model_name, 0))
    for s in segs:
        if s["words"]:
            s["e"] = max(s["e"], s["words"][-1]["e"])
    return segs


def run_refine(items, model_name, lang):
    # Her pencere ayri, kisa baglamla yeniden dinlenir: kelime zamani cok daha isabetli olur.
    # Pencereler birbirinden bagimsiz: 3'ten fazlaysa paralel taninir.
    from concurrent.futures import ThreadPoolExecutor
    import threading

    workers = 3 if len(items) >= 3 and physical_cores() >= 4 else 1
    model = make_model(model_name, workers)
    lock = threading.Lock()
    count = [0]

    def one(it):
        audio = load_wav(it["wav"])
        segments, _ = model.transcribe(
            audio, language=lang_arg(lang), beam_size=5, word_timestamps=True,
            condition_on_previous_text=False, vad_filter=False,
        )
        ws = pad_tails([w for seg in segments for w in words_of(seg, it["lo"])], TAIL_PAD.get(model_name, 0))
        with lock:
            count[0] += 1
            print(f"P {count[0]}", flush=True)
        return {"lo": it["lo"], "words": ws}

    with ThreadPoolExecutor(max_workers=workers) as ex:
        return list(ex.map(one, items))  # sira korunur


def main():
    mode = sys.argv[1]
    if mode == "refine":
        items = json.load(open(sys.argv[2], encoding="utf-8"))
        result = {"windows": run_refine(items, sys.argv[4], sys.argv[5])}
    else:
        audio = load_wav(sys.argv[2])
        result = {"speech": speech_segments(audio)}
        print("V", flush=True)
        if mode == "full":
            result["segs"] = run_full(audio, sys.argv[4], sys.argv[5], result["speech"])
    with open(sys.argv[3], "w", encoding="utf-8") as fh:
        json.dump(result, fh, ensure_ascii=False)
    print("DONE", flush=True)


if __name__ == "__main__":
    main()
