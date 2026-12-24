"""Metni sese cevir: hazir bir kadin ve bir erkek sesi, Turkce, internetsiz (VoxCPM2, Apache-2.0; llama.cpp ile).

Sesler yapaydir: modelin kendi tasarladigi seslerdir (sounds/ses_*.wav), gercek bir kisiye ait degildir. Ses klonlama yoktur.
Her cumle ayri okunur, konusma tanima ile dinlenip metinle karsilastirilir; tutmayan cumle baska tohumla yeniden okunur.

Girdi (--input): {"ses": "kadin"|"erkek", "cumleler": [{"i": 0, "t": "...", "tohum": 1}]}   Cikti: --root/--work/c<i>.wav
  okunan her cumle: PROGRESS {"asama":"cumle","i","sn","sira","toplam"}; denetlenince {"asama":"dinlendi","i","sn","fark",...}   fark: dinleyince tutmayan kelime sayisi (-1: dinlenemedi)
  'ara' dosyasi belirirse (sohbete cevap) kalanlar birakilir: PROGRESS {"asama":"ara"}; okunup denetlenmemisler sonra "okundu": true ile gelir
Birlestirme: --join <liste.json> <cikis.wav>   liste: [{"f": "c0.wav", "bosluk": 0.35}]
"""
import argparse
import base64
import gc
import json
import os
import re
import subprocess
import sys
import time
import urllib.request
import wave

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import llm  # noqa: E402
import trnorm  # noqa: E402
import vram  # noqa: E402
from job_object import start  # noqa: E402

try:
    sys.stdout.reconfigure(encoding='utf-8'); sys.stderr.reconfigure(encoding='utf-8')
except Exception:  # noqa: BLE001
    pass

MODEL, MMPROJ = 'voxcpm2-q8.gguf', 'voxcpm2-ses.gguf'
VOICES = ('kadin', 'erkek', 'kadin_hikaye', 'erkek_hikaye')   # duz: tempolu, _hikaye: masal anlatir gibi sakin
# Tempo ornek sesten gelir. Cumlenin basina '(hizli oku)' gibi tarif YAZILMAZ: 'acaba'yi 'akaba' okutuyor (denendi). Ses sonradan da hizlandirilmaz, bogukluk yapiyor.
RATE = 48000
NEED = 4300                  # MiB: kartta bu kadar yer yoksa islemcide okunur (rahat calismak icin ~6,2 GB ister; azinda suren bellege tasar, yine islemciden hizlidir)
ROOMY = 6700                 # MiB: bundan az bos yer varsa dil modeli islemcide, yalnizca ses kismi kartta (hiz ayni, kartta 1,1 GB az; kart tasinca 3 kat yavasliyordu)
LISTEN_ROOM = 1900           # MiB: dinleme modeli de karta sigar
FREE_WAIT = 6.0              # sn: yazi modelinin kapanip yerini bosaltmasi
OPEN_SEC, OPEN_CPU_SEC = 180, 420
ASK_SEC, ASK_CPU_SEC = 180, 1500
EXTRA = 2                    # tutmayan cumle bu kadar kez daha okunur
CHAR_MIN, CHAR_MAX = 6.0, 27.0   # sn'de harf: bunun disindaki okuma yarim kalmis ya da uzamistir
SHOUT, SHOUT_FRAMES = 6.5, 20  # yarim ses, 20 ms'lik kare: tonu bu kadar suren bir sure boyunca firlayan parca (bagirma) yeniden okunur
CALM_DB, CALM_RATIO, CALM_SEC = 2.0, 0.75, 0.25   # orta yukseklikten bu kadar (dB) sonrasi yumusakca bastirilir
TONE_OFF, TONE_SEC = 3.0, 2.0  # yarim ses: tonu otekilerden bu kadar kayan parca yeniden okunur (yapay duyulan yerler bunlardi)
LEVEL, PEAK = 0.1, 0.84      # butun cumleler ayni ses yuksekliginde (RMS), tepe siniri
QUIET_DB = -46.0             # bastaki / sondaki sessizlik siniri (en gur yere gore)
PAD_SEC, FADE_SEC = 0.06, 0.012
GAP_MAX = 5.0
HALLU = ('altyazı m k', 'abone ol', 'izlediğiniz için teşekkürler', 'izlediğiniz için teşekkür ederim')   # sessizlikte uydurulan sozler
NAME = re.compile(r'[\w.-]+', re.ASCII)


def progress(**kw):
    sys.stdout.write('PROGRESS ' + json.dumps(kw, ensure_ascii=False) + '\n')
    sys.stdout.flush()


# ---------- metin ----------
EMOJI = re.compile('[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F\u200D]')
LINK = re.compile(r'https?://\S+|www\.\S+')


def spoken(text):
    """Yazidan okunusa: sayi, tarih, para, kisaltma soze doner. Bastaki parantez modele 'ses tarifi' gibi gelir: virgule cevrilir."""
    t = EMOJI.sub(' ', LINK.sub(' ', str(text)))
    t = trnorm.normalize(t)
    t = re.sub(r'\s*[()\[\]{}<>]+\s*', ', ', t)
    t = re.sub(r'[*_#|~^`"“”«»]+', ' ', t)
    t = re.sub(r'[.!]*![.!]*', '.', re.sub(r'[.!?]*(?:!\?|\?!)[.!?]*', '?', t))      # unlem gorunce model bagiriyor
    t = re.sub(r'\s+([,.;:!?…])', r'\1', re.sub(r'\s+', ' ', t))
    t = re.sub(r',(?:\s*,)+', ',', t)
    t = re.sub(r',\s*([.!?…])', r'\1', t).strip(' ,;:-')
    if not re.search(r'\w', t):
        return ''
    return t if t[-1] in '.!?…' else t + '.'


# Ilk a'si uzun okunan sozcukler: model kisa okuyup sozcugu bozuyordu ("arıza"). Yalnizca modele giden yazida uzatilir, denetim asil yaziyla yapilir.
# Ek alabilirler. Iki okunuslu yazilislar (hala, adet, vakıf, alem) bilerek yok.
LONG_A = re.compile(r'\b(?:%s)' % '|'.join('%s(?=%s)' % (''.join('[%s%s]' % (c, c.upper()) for c in w[:w.index('a') + 1]), w[w.index('a') + 1:]) for w in (
    'arıza akıbet aşık aile aniden badem bazı cahil cazip cazibe daima facia galip hazır hatıra kanun katil lazım layık mavi nadir razı '
    'sade sadık sahil sahip sakin şahit şair tamir tane tarih taze vali(?!z) yani\\b zalim').split()))      # re.I yok: 'ı' ile 'i'yi bir sayiyor (katılmak / katil)


def stretch(text):
    return LONG_A.sub(lambda m: m.group() + 'a', text)


def words_of(text):
    return trnorm.normalize_for_eval(text).split()


def distance(want, got):
    """Tutmayan kelime sayisi. Bitisik / ayri yazim ('hic bir' - 'hicbir') hata sayilmaz."""
    if ''.join(want) == ''.join(got):
        return 0
    row = list(range(len(got) + 1))
    for i, a in enumerate(want, 1):
        prev, row[0] = row[0], i
        for j, b in enumerate(got, 1):
            prev, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, prev + (a != b))
    return row[-1]


ROMAN = {'II': '2', 'III': '3', 'IV': '4', 'V': '5', 'VI': '6', 'VII': '7', 'VIII': '8', 'IX': '9'}   # 'GTA 5' okunur, 'GTA V' diye yazilir


def misses(text, heard):
    heard = re.sub(r'\b(?:%s)\b' % '|'.join(sorted(ROMAN, key=len, reverse=True)), lambda m: ROMAN[m.group()], heard)
    want, got = words_of(text), words_of(heard)
    line, asked = ' '.join(got), ' '.join(want)
    for h in HALLU:
        if line.endswith(' ' + h) and not asked.endswith(h):
            got = line[:-len(h)].split()
            break
    return distance(want, got)


# ---------- ses ----------
def read_wav(data):
    """wav -> float32 tek kanal, hiz"""
    with wave.open(data, 'rb') as w:
        if w.getsampwidth() != 2:
            raise ValueError('16 bit degil')
        x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768.0
        return (x.reshape(-1, w.getnchannels()).mean(1) if w.getnchannels() > 1 else x), w.getframerate()


def write_wav(path, x):
    tmp = path + '.tmp'
    with wave.open(tmp, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes())
    os.replace(tmp, path)


def calm(x, rate=RATE):
    """Birden yukselen yerleri yumusakca kisar (bagirma): kisik yerlere, tona ve hiza dokunmaz"""
    hop = rate // 100
    n = len(x) // hop
    wide = max(1, int(CALM_SEC * 100))
    if n <= wide:
        return x
    power = (x[:n * hop].reshape(n, hop) ** 2).mean(1)
    box = np.ones(wide) / wide
    lev = 10 * np.log10(np.convolve(np.pad(power, wide // 2, 'edge'), box, 'valid')[:n] + 1e-12)
    loud = lev[lev > lev.max() - 20]
    over = np.maximum(0.0, lev - float(np.median(loud)) - CALM_DB) * CALM_RATIO
    if not over.any():
        return x
    over = np.convolve(np.pad(over, wide // 2, 'edge'), box, 'valid')[:n]
    gain = np.interp(np.arange(len(x)), (np.arange(n) + 0.5) * hop, 10 ** (-over / 20))
    return (x * gain).astype(np.float32)


def tidy(x, rate=RATE):
    """Bastaki ve sondaki sessizligi atar, cumleler arasinda ses yuksekligini esitler. Ses hizi ve tonu degismez."""
    hop = rate // 100
    n = len(x) // hop
    if not n:
        return np.zeros(0, np.float32)
    lev = np.sqrt((x[:n * hop].reshape(n, hop) ** 2).mean(1))
    top = float(lev.max())
    if top < 1e-4:
        return np.zeros(0, np.float32)
    on = np.nonzero(lev > top * 10 ** (QUIET_DB / 20))[0]
    pad = int(PAD_SEC * rate)
    x = x[max(0, on[0] * hop - pad):min(len(x), (on[-1] + 1) * hop + pad)].copy()
    x = calm(x, rate)
    speech = lev[lev > top * 0.1]
    gain = LEVEL / float(np.sqrt((speech ** 2).mean()))
    x *= min(gain, PEAK / float(np.abs(x).max()))
    f = min(int(FADE_SEC * rate), len(x) // 2)
    if f:
        ramp = np.linspace(0, 1, f, dtype=np.float32)
        x[:f] *= ramp
        x[-f:] *= ramp[::-1]
    return x


def odd_length(text, sec):
    """Okuma yarim mi kaldi / uzadi mi"""
    n = len(re.sub(r'\W', '', text))
    return sec < n / CHAR_MAX or sec > n / CHAR_MIN + 1.5


def pitches(x):
    """20 ms'lik karelerde ses yuksekligi (100 Hz'e gore yarim ses); yalnizca net duyulan kareler"""
    y = x[:len(x) // 4 * 4].reshape(-1, 4).mean(1)      # 12 kHz
    win, lo, hi, got = 600, 34, 171, []
    for i in range(0, len(y) - win, 240):
        s = y[i:i + win] - y[i:i + win].mean()
        if float((s ** 2).mean()) < 1e-3:
            continue
        r = np.correlate(s, s, 'full')[win - 1:]
        k = lo + int(np.argmax(r[lo:hi]))
        if r[k] > 0.55 * r[0]:
            got.append(12 * np.log2(12000 / k / 100))
    return np.array(got)


def tone(x):
    """Sesin orta yuksekligi; kisa ya da sessizse None"""
    got = pitches(x)
    return float(np.median(got)) if len(x) >= TONE_SEC * RATE and len(got) > 20 else None


def shout(x, usual=None):
    """Tonun bir sure firladigi yer varsa ne kadar firladigi, yoksa 0"""
    got = pitches(x)
    if len(got) < 2 * SHOUT_FRAMES:
        return 0.0
    runs = np.median(np.lib.stride_tricks.sliding_window_view(got, SHOUT_FRAMES), axis=1)
    up = float(runs.max()) - (float(np.median(got)) if usual is None else usual)
    return up if up > SHOUT else 0.0


def usual_tone(work):
    """Isteki butun parcalarin orta tonu; uc parcadan azsa bilinmez"""
    got = [tone(read_wav(os.path.join(work, f))[0]) for f in os.listdir(work) if re.fullmatch(r'c\d+\.wav', f)]
    got = [t for t in got if t is not None]
    return float(np.median(got)) if len(got) > 2 else None


def join(items, out, base):
    parts = []
    for it in items:
        if not NAME.fullmatch(it['f']):
            raise ValueError('dosya adi')
        x, rate = read_wav(os.path.join(base, it['f']))
        if rate != RATE:
            raise ValueError('ses hizi')
        parts += [x, np.zeros(int(RATE * max(0.0, min(GAP_MAX, float(it.get('bosluk') or 0)))), np.float32)]
    if not parts:
        raise ValueError('cumle yok')
    whole = np.concatenate(parts[:-1])
    write_wav(out, whole)
    return len(whole) / RATE


# ---------- okuyucu ----------
class Reader:
    """llama-server + VoxCPM2. Ekran kartinda acilamaz ya da okurken cokerse islemcide surer."""

    def __init__(self, exe, root):
        self.exe, self.root, self.proc, self.cpu, self.free = exe, root, None, False, 0
        if not self._room():
            self._open(True)
            return
        try:
            self._open(False)
        except RuntimeError:
            self._open(True)

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()

    def _room(self):
        dev = vram.devices(self.exe)
        if not dev:
            return False
        if len(dev) > 1:       # hangi kartin sayaci oldugu bilinemez: surucunun dedigine bakilir
            self.free = max(d[1] for d in dev)
            return max(d[0] for d in dev) >= NEED
        until = time.monotonic() + FREE_WAIT
        while True:
            used = vram.used_mib()
            if used is None:
                self.free = dev[0][1]
                return self.free >= NEED
            self.free = dev[0][0] - used
            if dev[0][0] - used >= NEED:
                return True
            if time.monotonic() > until:
                return False
            time.sleep(0.4)

    def _open(self, cpu):
        self.close()
        self.cpu, self.port = cpu, llm.free_port()
        exe = llm.cpu_server(self.exe) if cpu else self.exe
        cmd = [exe, '-m', os.path.join(self.root, MODEL), '-mm', os.path.join(self.root, MMPROJ), '--host', '127.0.0.1', '--port', str(self.port),
               '-c', '2048', '-b', '256', '-ub', '128', '-np', '1', '--no-webui', '-ngl', '0' if cpu or self.free < ROOMY else '99'] + (['--no-mmproj-offload'] if cpu else [])
        self.proc, self._job = start(cmd, env=dict(os.environ, GGML_VK_DISABLE_HOST_VISIBLE_VIDMEM='1'), stdout=subprocess.DEVNULL,
                                     stderr=subprocess.DEVNULL, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        end = time.monotonic() + (OPEN_CPU_SEC if cpu else OPEN_SEC)
        while time.monotonic() < end and self.proc.poll() is None:
            try:
                with llm.LOCAL.open('http://127.0.0.1:%d/health' % self.port, timeout=3) as r:
                    if r.status == 200:
                        return
            except Exception:  # noqa: BLE001 - model yukleniyor
                time.sleep(0.2)
        self.close()
        raise RuntimeError('Ses modeli açılamadı.')

    def say(self, text, voice, seed):
        body = json.dumps({'input': text, 'speaker_ref_b64': voice, 'seed': seed, 'response_format': 'pcm'}).encode('utf-8')
        while True:
            req = urllib.request.Request('http://127.0.0.1:%d/tts' % self.port, body, {'Content-Type': 'application/json'})
            try:
                with llm.LOCAL.open(req, timeout=ASK_CPU_SEC if self.cpu else ASK_SEC) as r:
                    kind, raw = r.headers.get('Content-Type') or '', r.read()
                if 'rate=%d' % RATE not in kind or 'float' not in kind:
                    raise ValueError('ses bicimi: ' + kind)
                return np.nan_to_num(np.frombuffer(raw[:len(raw) // 4 * 4], np.float32))
            except (OSError, llm.http.client.HTTPException, ValueError) as e:
                if self.cpu:
                    raise RuntimeError('Ses modeli cevap vermedi: %s' % e) from e
                progress(asama='ses_islemci')
                self._open(True)

    def close(self):
        if self.proc is not None and self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(10)
            except subprocess.TimeoutExpired:
                self.proc.kill()


class Listener:
    """Okunani dinleyip yaziya doker. Acilamazsa okuma yine surer, yalnizca denetlenmez (-1)."""

    def __init__(self, exe):
        self.model = self.release = None
        try:
            import fw_transcribe as fw
            import gpu_encoder
            self.model = fw.open_model(gpu_encoder.MODEL)
            dev, used = vram.devices(exe), vram.used_mib()
            card = len(dev) == 1 and used is not None and dev[0][0] - used >= LISTEN_ROOM
            found = gpu_encoder.ready(gpu_encoder.MODEL) if card else None
            if found and self.model.model.device == 'cpu':
                self.release = gpu_encoder.attach(self.model, found)
        except (Exception, SystemExit) as e:  # noqa: BLE001
            print('dinleme modeli acilamadi:', e, file=sys.stderr, flush=True)

    def __enter__(self):
        return self

    def __exit__(self, *_):
        if callable(self.release):
            self.release()        # kart okuyucuya kalsin
        self.model = self.release = None
        gc.collect()

    def misses(self, text, x):
        if self.model is None:
            return -1
        try:
            k = RATE // 16000
            y = x[:len(x) // k * k].reshape(-1, k).mean(1)      # 48 -> 16 kHz
            segs, _ = self.model.transcribe(y, language='tr', beam_size=5, condition_on_previous_text=False)
            return misses(text, ' '.join(s.text for s in segs))
        except Exception as e:  # noqa: BLE001
            print('dinlenemedi:', e, file=sys.stderr, flush=True)
            return -1


def run(items, voice, work, reader, listener):
    """Once hepsi okunur, okuyucu kapanir, sonra dinlenir (ikisi birden karta sigmaz; kartta dinlemek islemciden ~8 kat hizli).
    Yanlis okunan ya da tonu kayan parcalar baska tohumlarla birkac kez okunur, en iyisi kalir."""
    total, best, drift, usual = len(items), {}, {}, None
    file = lambda i: os.path.join(work, 'c%d.wav' % i)  # noqa: E731
    paused = lambda: os.path.exists(os.path.join(work, 'ara'))  # noqa: E731

    def read(it, seed):
        x = tidy(mouth.say(stretch(it['s']), voice, seed))
        return x if len(x) else np.zeros(RATE // 2, np.float32)

    def judge(it, x):
        m = ear.misses(it['s'], x)
        return max(m, 1) if m == 0 and odd_length(it['s'], len(x) / RATE) else m

    def off(x):
        t = None if usual is None else tone(x)
        return (0.0 if t is None or abs(t - usual) <= TONE_OFF else abs(t - usual)) + shout(x, usual)

    def told(it, x):
        progress(asama='dinlendi', i=it['i'], sn=round(len(x) / RATE, 2), fark=best[it['i']], sira=len(best), toplam=total)

    fresh = [it for it in items if not (it['okundu'] and os.path.exists(file(it['i'])))]
    if fresh:
        with reader() as mouth:
            for n, it in enumerate(fresh, total - len(fresh) + 1):
                if paused():
                    return best
                x = read(it, it['tohum'])
                write_wav(file(it['i']), x)
                progress(asama='cumle', i=it['i'], sn=round(len(x) / RATE, 2), sira=n, toplam=total)
    if paused():
        return best
    with listener() as ear:
        for it in items:
            if paused():
                return best
            x = read_wav(file(it['i']))[0]
            best[it['i']] = judge(it, x)
            told(it, x)
    usual = usual_tone(work)
    drift = {it['i']: off(read_wav(file(it['i']))[0]) for it in items}
    bad = [it for it in items if best[it['i']] > 0 or (drift[it['i']] and best[it['i']] == 0)]
    if not bad:
        return best
    progress(asama='ses_duzelt', kalan=len(bad))
    again = []
    with reader() as mouth:
        for it in bad:
            if paused():
                return best
            again.append((it, [read(it, it['tohum'] + 1000 * k) for k in range(1, EXTRA + 1)]))
    with listener() as ear:
        for it, tries in again:
            for x in tries:
                m, o = judge(it, x), off(x)
                if m >= 0 and (m, o) < (best[it['i']], drift[it['i']]):
                    best[it['i']], drift[it['i']] = m, o
                    write_wav(file(it['i']), x)
                    told(it, x)
                if m == 0 and not o:
                    break
    return best


def main(argv=None):
    a = argparse.ArgumentParser()
    a.add_argument('--root'); a.add_argument('--work'); a.add_argument('--input'); a.add_argument('--llama')
    a.add_argument('--freed', action='store_true'); a.add_argument('--join', nargs=2)
    o = a.parse_args(argv)
    if o.join:
        with open(o.join[0], encoding='utf-8') as f:
            items = json.load(f)
        progress(asama='birlesti', sn=round(join(items, o.join[1], os.path.dirname(os.path.abspath(o.join[0]))), 2))
        return 0
    with open(o.input, encoding='utf-8') as f:
        job = json.load(f)
    name = job.get('ses')
    if name not in VOICES:
        raise RuntimeError('Ses bulunamadı.')
    with open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'sounds', 'ses_%s.wav' % name), 'rb') as f:
        voice = base64.b64encode(f.read()).decode('ascii')
    items = [{'i': int(c['i']), 's': spoken(c['t']), 'tohum': int(c.get('tohum') or 1), 'okundu': bool(c.get('okundu'))} for c in job['cumleler']]
    items = [it for it in items if it['s']]
    if not items:
        raise RuntimeError('Okunacak yazı yok.')
    progress(asama='ses_yukleniyor')
    work = os.path.join(o.root, *o.work.split('/'))
    run(items, voice, work, lambda: Reader(o.llama, o.root), lambda: Listener(o.llama))
    if os.path.exists(os.path.join(work, 'ara')):
        progress(asama='ara')
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception as e:  # noqa: BLE001
        progress(asama='hata', mesaj=str(e))
        sys.exit(1)
