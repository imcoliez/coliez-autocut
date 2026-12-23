"""Chat Coliez'e sesle yazma: varsayilan mikrofonu dinler, konusma bitince yaziya doker.

Ses yalnizca bellekte durur, dosyaya yazilmaz. Konusma modeli dinlerken yuklenir ki yazi hemen ciksin.
Olaylar: {"asama": "ses", "seviye": 0-100}, {"asama": "ses_metin", "metin": o ana kadarki soz}, {"asama": "ses_yaziliyor"} (sustu), {"asama": "tamam", "metin": "..."}; mikrofon yoksa {"asama": "hata", "mesaj": ...}
"""
import argparse
import ctypes
import json
import os
import sys
import threading
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

SR = 16000
CHUNK = 1600                 # 0.1 sn
BUFFERS = 8
MAX_SEC = 60
PAUSE = 0.45                 # bu kadar susunca o ana kadarki soz arkada yaziya dokulmeye baslar; konusma surerse atilir
LIVE_EVERY = 0.5             # konusma surerken yazinin yenilenme araligi (sn); yavas PC'de onceki okuma bitince
QUIET_END = 1.2              # konusma bittikten bu kadar sonra kendisi durur
NO_SPEECH = 8.0              # bu surede konusma yoksa durur
CHECK_EVERY = 0.25
LOOK_BACK = 12               # sn; konusma aranan son bolum
MIN_SEC = 0.3
WAVE_MAPPER = 0xFFFFFFFF     # Windows'ta secili varsayilan mikrofon
WHDR_DONE = 1
NO_MIC = 'Mikrofon açılamadı. Mikrofonun takılı olduğunu ve Windows Ayarlar > Gizlilik > Mikrofon izninin açık olduğunu kontrol et.'
MUTED = 'Mikrofondan hiç ses gelmiyor. Kapalı olabilir ya da Windows Ayarlar > Gizlilik > Mikrofon izni verilmemiş olabilir.'
NO_VOICE = 'Ses duyulmadı. Mikrofona biraz daha yakın konuşup yeniden dene.'


def say(**kw):
    sys.stdout.write('PROGRESS ' + json.dumps(kw, ensure_ascii=False) + '\n')
    sys.stdout.flush()


class Format(ctypes.Structure):
    _pack_ = 1
    _fields_ = [('tag', ctypes.c_uint16), ('channels', ctypes.c_uint16), ('rate', ctypes.c_uint32), ('bytes', ctypes.c_uint32), ('align', ctypes.c_uint16), ('bits', ctypes.c_uint16), ('extra', ctypes.c_uint16)]


class Header(ctypes.Structure):
    _fields_ = [('data', ctypes.c_void_p), ('size', ctypes.c_uint32), ('got', ctypes.c_uint32), ('user', ctypes.c_void_p), ('flags', ctypes.c_uint32), ('loops', ctypes.c_uint32), ('next', ctypes.c_void_p), ('reserved', ctypes.c_void_p)]


class Mic:
    """Windows'un kendi ses arayuzu (winmm): ek program ya da izin penceresi gerekmez."""

    def __init__(self):
        self.mm = ctypes.WinDLL('winmm')
        self.h = ctypes.c_void_p()
        for f in ('waveInPrepareHeader', 'waveInUnprepareHeader', 'waveInAddBuffer'):
            getattr(self.mm, f).argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_uint32]
        for f in ('waveInStart', 'waveInReset', 'waveInClose'):
            getattr(self.mm, f).argtypes = [ctypes.c_void_p]
        self.mm.waveInOpen.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_uint32]
        fmt = Format(1, 1, SR, SR * 2, 2, 16, 0)
        if self.mm.waveInOpen(ctypes.byref(self.h), WAVE_MAPPER, ctypes.byref(fmt), None, None, 0):
            raise OSError(NO_MIC)
        self.bufs = [ctypes.create_string_buffer(CHUNK * 2) for _ in range(BUFFERS)]
        self.hdrs = [Header(ctypes.addressof(b), CHUNK * 2) for b in self.bufs]
        for h in self.hdrs:
            self.mm.waveInPrepareHeader(self.h, ctypes.byref(h), ctypes.sizeof(h))
            self.mm.waveInAddBuffer(self.h, ctypes.byref(h), ctypes.sizeof(h))
        self.at = 0
        if self.mm.waveInStart(self.h):
            self.close()
            raise OSError(NO_MIC)

    def read(self):
        """Hazir olan parcalar (bytes); henuz yoksa bos."""
        out = b''
        while self.hdrs[self.at].flags & WHDR_DONE:
            h = self.hdrs[self.at]
            out += self.bufs[self.at].raw[:h.got]
            h.flags &= ~WHDR_DONE
            self.mm.waveInAddBuffer(self.h, ctypes.byref(h), ctypes.sizeof(h))
            self.at = (self.at + 1) % BUFFERS
        return out

    def close(self):
        self.mm.waveInReset(self.h)
        for h in self.hdrs:
            self.mm.waveInUnprepareHeader(self.h, ctypes.byref(h), ctypes.sizeof(h))
        self.mm.waveInClose(self.h)


def level(np, x):
    """Ekrandaki ses cubugu icin 0-100"""
    if not len(x):
        return 0
    db = 20 * np.log10(max(1e-5, float(np.sqrt(np.mean(x * x)))))
    return int(max(0, min(100, (db + 55) * 2.2)))


def ended(spans, total):
    """spans: [(bas, son)] sn. Konusma oldu ve QUIET_END kadardir sustuysa ya da hic konusulmadiysa True."""
    if spans:
        return total - spans[-1][1] >= QUIET_END
    return total >= NO_SPEECH


class Ahead:
    """Susma anindan baslayan on yazim. take(son) ayni konusma icin baslamis yazimi verir, yoksa None."""

    def __init__(self, write, show=None):
        self.write, self.show, self.mark, self.job, self.text = write, show, None, None, None

    def idle(self):
        return not (self.job and self.job.is_alive())

    def start(self, mark, audio):
        if self.mark is not None and abs(self.mark - mark) < 0.15 or self.job and self.job.is_alive():
            return
        self.mark, self.text = mark, None

        def work():
            self.text = self.write(audio)
            if self.text and self.show:
                self.show(self.text)      # konusma surerken yazi ekranda belirir
        self.job = threading.Thread(target=work, daemon=True)
        self.job.start()

    def take(self, mark):
        if self.job:
            self.job.join()
        return self.text if self.mark is not None and mark is not None and abs(self.mark - mark) < 0.15 else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--model', required=True)
    ap.add_argument('--lang', default='tr')
    ap.add_argument('--stop', required=True)
    a = ap.parse_args()
    import job_object
    job_object.watch_panel()
    try:
        mic = Mic()       # agir kutuphanelerden once: ilk kelime kacmasin
    except OSError:
        say(asama='hata', mesaj=NO_MIC)
        sys.exit(1)
    import numpy as np
    box = {}

    def load():
        try:
            import gpu_encoder
            card = gpu_encoder.ready(a.model)      # kart varsa her okuma ~0,5 sn: soz konusurken yazilir
            import fw_transcribe as F
            from faster_whisper.vad import VadOptions, get_speech_timestamps
            box['spans'] = lambda x: [(s['start'] / SR, s['end'] / SR) for s in get_speech_timestamps(x, VadOptions(min_silence_duration_ms=400))]
            model = F.open_model(a.model)
            if card and model.model.device == 'cpu':
                gpu_encoder.attach(model, card)
            box['model'] = model
            box['lang'] = F.lang_arg(a.lang)
        except BaseException as e:  # noqa: BLE001 - ana akista bildirilir
            box['error'] = e

    th = threading.Thread(target=load, daemon=True)
    th.start()
    raw, checked, heard, last, live = b'', 0.0, False, None, 0.0
    floats = lambda b: np.frombuffer(b, np.int16).astype(np.float32) / 32768

    def write(x):
        segs, _ = box['model'].transcribe(x, language=box['lang'], beam_size=2, without_timestamps=True, condition_on_previous_text=False, vad_filter=True)
        return ' '.join(s.text.strip() for s in segs).strip()
    ahead = Ahead(write, lambda t: say(asama='ses_metin', metin=t))
    try:
        while len(raw) < MAX_SEC * SR * 2 and not os.path.exists(a.stop) and 'error' not in box:
            got = mic.read()
            if not got:
                time.sleep(0.03)
                continue
            raw += got
            say(asama='ses', seviye=level(np, floats(got)))
            total = len(raw) / 2 / SR
            if 'spans' in box and total - checked >= CHECK_EVERY:
                checked = total
                skip = max(0.0, total - LOOK_BACK)
                spans = [(s + skip, e + skip) for s, e in box['spans'](floats(raw[int(skip * SR) * 2:]))]
                heard = heard or bool(spans)
                last = spans[-1][1] if spans else last
                if spans and 'lang' in box and total - last >= PAUSE:
                    ahead.start(last, floats(raw))
                elif spans and 'lang' in box and total - live >= LIVE_EVERY and ahead.idle():
                    live = total
                    ahead.start(total, floats(raw))
                if ended(spans, total) if spans or not heard else True:
                    break
    finally:
        mic.close()
    say(asama='ses_yaziliyor')
    th.join()
    if 'error' in box:
        raise box['error']
    if not any(raw):
        say(asama='hata', mesaj=MUTED)
        sys.exit(1)
    x = floats(raw)
    if len(x) < MIN_SEC * SR or not (heard or box['spans'](x)):
        say(asama='hata', mesaj=NO_VOICE)
        sys.exit(1)
    text = ahead.take(last)
    if text is None:
        text = write(x)
    if not text:
        say(asama='hata', mesaj=NO_VOICE)
        sys.exit(1)
    say(asama='tamam', metin=text)


if __name__ == '__main__':
    main()
