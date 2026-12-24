"""Konusma tanimanin en agir parcasini (ses kodlayici) ekran kartinda calistirir: ONNX Runtime + DirectML (AMD, Intel, NVIDIA).

CTranslate2 yalnizca NVIDIA/CUDA bilir. Burada large-v3-turbo'nun kodlayicisi kartta, kelimeleri yazan kismi eskisi gibi
islemcide calisir. Olcum (RX 7600 / Ryzen 5600): parca basina 4,9 -> 0,25 sn, 2,5 dk ses 41 -> 15 sn; sonuc asil modele
islemcideki sikistirilmis (int8) halinden daha yakin (sapma 0,05 / 0,34).

Kart ilk kullanimda ayri surecte denenir: hem dogru sonuc hem hiz aranir, karar runtime klasorune yazilir. Is sirasinda kart
hata verir, bozuk sonuc uretir ya da yavaslarsa kalan ses islemcide surer. Dosyalar yoksa hicbir sey degismez.
"""
import json
import os
import subprocess
import sys
import threading
import time

MODEL = 'large-v3-turbo'
ONNX = 'encoder_turbo_fp16.onnx'
PROBE_FILE = 'speech_gpu.json'
PROBE_TIMEOUT = 120
RETRY_SEC = 24 * 3600   # 'olmadi' karari kalici degil: deneme aninda oyun acik ya da kart bellegi dolu olabilir
SLOW_SEC = 1.2          # denemede parca basina bundan yavas kart (tumlesik) islemciden iyi degil
STALL_SEC = 4.0         # is sirasinda art arda STALL_MAX parca bu kadar surerse kart bellegi dolu demektir
STALL_MAX = 3
SAME_MIN = 0.98         # deneme sonucunun asil modelle benzerligi (kosinus)
MELS, FRAMES = 128, 3000


def folder():
    la = os.environ.get('LOCALAPPDATA') or os.path.join(os.path.expanduser('~'), 'AppData', 'Local')
    return os.path.join(la, 'ColiezAutoCut', 'runtime')


def files(rt=None):
    """(paket klasoru, model) ya da None: ikisi de kurulum tarafindan dogrulanmis olmali."""
    base = os.path.join(rt or folder(), 'speech')
    pkg, onnx = os.path.join(base, 'pkg'), os.path.join(base, ONNX)
    if os.path.isfile(os.path.join(pkg, '.kurulum-tamam')) and os.path.isfile(onnx) and os.path.isfile(onnx + '.ok'):
        return pkg, onnx
    return None


def use_package(pkg):
    """onnxruntime'in DirectML'li surumu, ortamdakinin yerine (ayni surecte ikisi birden olmaz)."""
    if 'onnxruntime' in sys.modules:
        return hasattr(sys.modules['onnxruntime'], '__file__') and sys.modules['onnxruntime'].__file__.startswith(pkg)
    sys.path.insert(0, pkg)
    try:
        import onnxruntime  # noqa: F401
        return True
    except Exception:  # noqa: BLE001 - baska python surumu / eksik DLL: ortamdaki surum kullanilir
        sys.path.remove(pkg)
        for name in [n for n in sys.modules if n == 'onnxruntime' or n.startswith('onnxruntime.')]:
            del sys.modules[name]
        return False


def session(onnx):
    import onnxruntime as ort

    o = ort.SessionOptions()
    o.enable_mem_pattern = False    # DirectML sarti
    o.log_severity_level = 3
    s = ort.InferenceSession(onnx, o, providers=[('DmlExecutionProvider', {'performance_preference': 'high_performance'}), 'CPUExecutionProvider'])
    if 'DmlExecutionProvider' not in s.get_providers():
        raise RuntimeError('DirectML yok')
    return s


def encode(s, features):
    import numpy as np

    f = np.ascontiguousarray(features if features.ndim == 3 else features[None], dtype=np.float32)
    return s.run(None, {s.get_inputs()[0].name: f})[0]


# ---------------------------------------------------------------- deneme
def probe_input():
    import numpy as np

    m, t = np.meshgrid(np.arange(MELS), np.arange(FRAMES), indexing='ij')
    return (0.6 * np.sin(t / 7.0 + m / 9.0) * np.cos(t / 131.0) - m / MELS * 0.5).astype(np.float32)


def sample(y):
    return y[0, 50::140, 7::160].ravel()


def similarity(a, b):
    import numpy as np

    a, b = np.asarray(a, dtype=np.float64), np.asarray(b, dtype=np.float64)
    n = np.linalg.norm(a) * np.linalg.norm(b)
    v = float(a @ b / n) if n else 0.0
    return v if v == v else 0.0


def probe_main(pkg, onnx):
    if not use_package(pkg):
        return 1
    s, x, best = session(onnx), probe_input(), 1e9
    for _ in range(3):
        t = time.time()
        y = encode(s, x)
        best = min(best, time.time() - t)
    same = similarity(sample(y), REFERENCE)
    print('GPU_ENC %.3f %.4f' % (best, same), flush=True)
    return 0 if same >= SAME_MIN and best <= SLOW_SEC else 1


def stamp(onnx):
    """Kart / surucu / model degisince yeniden denensin."""
    drv = ''
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r'SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}') as k:
            for i in range(16):
                try:
                    with winreg.OpenKey(k, '%04d' % i) as d:
                        drv += '%s %s|' % (winreg.QueryValueEx(d, 'DriverDesc')[0], winreg.QueryValueEx(d, 'DriverVersion')[0])
                except OSError:
                    pass
    except (ImportError, OSError):
        pass
    return '%s%d|%d.%d' % (drv, os.path.getsize(onnx), sys.version_info[0], sys.version_info[1])


def works(pkg, onnx):
    path, st = os.path.join(folder(), PROBE_FILE), stamp(onnx)
    try:
        with open(path, encoding='utf-8') as f:
            d = json.load(f)
        if d.get('stamp') == st and (d.get('ok') or abs(time.time() - float(d.get('at') or 0)) < RETRY_SEC):
            return bool(d.get('ok'))
    except (OSError, ValueError, TypeError, AttributeError):
        pass
    try:
        r = subprocess.run([sys.executable, '-I', '-X', 'utf8', os.path.abspath(__file__), '--probe', pkg, onnx], capture_output=True, text=True,
                           encoding='utf-8', errors='replace', timeout=PROBE_TIMEOUT, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        ok, note = r.returncode == 0 and 'GPU_ENC' in r.stdout, (r.stdout.strip() or r.stderr.strip()[-200:])
    except (OSError, subprocess.SubprocessError) as e:
        ok, note = False, str(e)[-200:]
    print('ekran karti konusma denemesi:', 'oldu' if ok else 'olmadi', note, file=sys.stderr, flush=True)
    try:
        with open(path + '.tmp', 'w', encoding='utf-8') as f:
            json.dump({'stamp': st, 'ok': ok, 'note': note, 'at': int(time.time())}, f, ensure_ascii=False)
        os.replace(path + '.tmp', path)
    except OSError:
        pass
    return ok


# ---------------------------------------------------------------- kullanim
class Encoder:
    """model.encode'un yerine gecer; kart sorun cikarirsa asil encode'a doner."""

    def __init__(self, model, sess, convert):
        self.cpu, self.sess, self.convert = model.encode, sess, convert
        self.lock, self.slow = threading.Lock(), 0

    def __call__(self, features):
        y = self.on_card(features)
        return self.cpu(features) if y is None else self.convert(y)

    def on_card(self, features):
        import numpy as np

        with self.lock:             # DirectML oturumu ayni anda tek istek alir
            if self.sess is None:
                return None
            t = time.time()
            try:
                y = encode(self.sess, features)
                if not np.isfinite(y).all():
                    raise RuntimeError('bozuk sonuc')
            except Exception as e:  # noqa: BLE001 - surucu sifirlandi / bellek bitti
                self.stop(str(e)[-200:])
                return None
            self.slow = self.slow + 1 if time.time() - t > STALL_SEC else 0
            if self.slow >= STALL_MAX:
                self.stop('kart cok yavas')
            return y

    def stop(self, why):
        print('ekran karti birakildi, islemciyle devam:', why, file=sys.stderr, flush=True)
        self.sess = None


def ready(name):
    """Bu is kartta yapilabilir mi. faster_whisper yuklenmeden ONCE cagrilir (onnxruntime surumu ona gore secilir)."""
    f = files() if sys.platform == 'win32' and name in (MODEL, 'turbo') else None
    return f if f and works(*f) and use_package(f[0]) else None


def attach(model, found):
    """Kodlayiciyi karta alir. Donus: birakma islevi (kart bellegi bosalir)."""
    import ctranslate2
    import numpy as np

    try:
        enc = Encoder(model, session(found[1]), lambda y: ctranslate2.StorageView.from_array(np.ascontiguousarray(y)))
    except Exception as e:  # noqa: BLE001
        print('ekran karti acilamadi, islemciyle devam:', e, file=sys.stderr, flush=True)
        return lambda: None
    model.encode = enc
    print('cihaz: dml', file=sys.stderr, flush=True)

    def release():
        import gc

        model.encode, enc.sess = enc.cpu, None
        gc.collect()
    return release


# probe_input icin asil (float32) modelin sonucu
REFERENCE = (
    0.390, 0.096, -0.010, -0.107, -0.167, 0.385, 0.151, 0.237, 0.148, -0.036, -0.274, 0.180, -0.051, -0.391, 0.481, 0.307, 0.364,
    0.179, 0.274, -0.086, -0.196, 0.050, -0.201, 0.055, 0.307, -0.322, 0.163, -0.285, -0.358, -0.212, 0.139, -0.011, 0.000, 0.270,
    -0.733, -0.031, 0.079, 0.341, 0.166, -0.212, 0.567, -0.030, -0.228, -0.179, -0.185, -0.291, -0.400, 0.034, 0.187, 0.430, -0.437,
    -0.156, 0.241, 0.261, 0.083, 0.174, 0.262, 0.216, 0.102, 0.050, -0.470, -0.455, 0.513, 0.092, 0.507, -0.047, -0.297, 0.177, 0.097,
    0.255, -0.034, 0.325, -0.082, 0.303, -0.354, -0.361, 0.215, 0.085, 0.094, 0.088, 0.166, -0.063, -0.221, -0.007, 0.483, 0.201,
    -0.165, 0.145)

if __name__ == '__main__' and sys.argv[1:2] == ['--probe']:
    sys.exit(probe_main(*sys.argv[2:4]))
