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


def make_model(name):
    from faster_whisper import WhisperModel, download_model

    threads = max(2, physical_cores())
    try:
        src = download_model(name, local_files_only=True)  # once yerel kopya: her calismada internete gitmesin
    except Exception:
        try:
            src = download_model(name)  # ilk kullanim: indir
        except Exception as e:
            print("model indirilemedi:", e, file=sys.stderr, flush=True)
            src = name
    src = ascii_path(src)
    return WhisperModel(src, device="cpu", compute_type="int8", cpu_threads=threads)


def words_of(seg, off=0.0):
    return [
        {"s": round(w.start + off, 3), "e": round(w.end + off, 3), "w": w.word.strip(), "p": round(w.probability, 3)}
        for w in (seg.words or [])
        if w.word.strip()
    ]


def lang_arg(lang):
    return None if lang == "auto" else lang


def run_full(audio, model_name, lang):
    model = make_model(model_name)
    segments, _ = model.transcribe(
        audio,
        language=lang_arg(lang),
        beam_size=5,
        word_timestamps=True,
        condition_on_previous_text=False,  # uzun kayitta tekrar dongusunu onler
        vad_filter=True,
        vad_parameters={"min_silence_duration_ms": 500, "speech_pad_ms": 300},
    )
    out = []
    for seg in segments:
        out.append({"s": round(seg.start, 3), "e": round(seg.end, 3), "t": seg.text.strip(), "words": words_of(seg)})
        print(f"P {seg.end:.2f}", flush=True)
    return out


def run_refine(items, model_name, lang):
    # Her pencere ayri, kisa baglamla yeniden dinlenir: kelime zamani cok daha isabetli olur
    model = make_model(model_name)
    res = []
    for i, it in enumerate(items):
        audio = load_wav(it["wav"])
        segments, _ = model.transcribe(
            audio, language=lang_arg(lang), beam_size=5, word_timestamps=True,
            condition_on_previous_text=False, vad_filter=False,
        )
        ws = [w for seg in segments for w in words_of(seg, it["lo"])]
        res.append({"lo": it["lo"], "words": ws})
        print(f"P {i + 1}", flush=True)
    return res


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
            result["segs"] = run_full(audio, sys.argv[4], sys.argv[5])
    with open(sys.argv[3], "w", encoding="utf-8") as fh:
        json.dump(result, fh, ensure_ascii=False)
    print("DONE", flush=True)


if __name__ == "__main__":
    main()
