"""Seslendirme ciktisi icin ses isleme (yalnizca numpy).

Sesi yapay olarak hizlandirmaz/yavaslatmaz (boguk, sarhos gibi yapiyor); yalnizca:
- bastaki/sondaki sessizligi keser, son kelimeyi kesmemek icin pay birakir
- model sesi bitmeden durdu mu (kesilme) olcer
- kelime/cumle icindeki fazla uzun sessizligi kisaltir (tempo)
- yumusak acilis/kapanis, dogal duraklarla birlestirme
"""
import numpy as np

FRAME_SEC = 0.01
TRIM_DB = 42.0           # en yuksek kareden bu kadar dusuk = sessizlik (kenarlar)
TAIL_PAD_SEC = 0.25      # son kelimeden sonra birakilan pay
HEAD_PAD_SEC = 0.06      # ilk sessizligi kesmeden once biraz pay: kisa cumlenin ilk sesi (m, b, k) yenmesin
HEAD_CUT_DB = 28.0       # ilk 30 ms bundan yuksekse cumle basi kesilmis (ilk kelimenin basi yenmis)
CUT_DB = 22.0            # son 50 ms bundan yuksekse model sesi yarida kesmistir
PAUSE_DB = 38.0
PAUSE_MAX_SEC = 0.20     # bundan uzun ic sessizlik kisaltilir
PAUSE_KEEP_SEC = 0.12
GAP_SENTENCE_SEC = 0.30  # cumleler arasi
GAP_COMMA_SEC = 0.18     # virgulle biten satirdan sonra


def frame_db(y, sr):
    fr = max(1, int(FRAME_SEC * sr))
    n = len(y) // fr
    if n == 0:
        return np.zeros(0), fr
    e = np.sqrt(np.mean(y[:n * fr].reshape(n, fr) ** 2, axis=1))
    return 20 * np.log10(e + 1e-9), fr


def trim(y, sr):
    """(kirpilmis_ses, kesik_mi) doner."""
    e, fr = frame_db(y, sr)
    if len(e) < 3:
        return y.copy(), False
    act = np.where(e > e.max() - TRIM_DB)[0]
    if len(act) == 0:
        return y.copy(), False
    cut = bool(e[-5:].mean() > e.max() - CUT_DB)
    s = max(0, act[0] * fr - int(HEAD_PAD_SEC * sr))
    t = min(len(y), (act[-1] + 1) * fr + int(TAIL_PAD_SEC * sr))
    return y[s:t].copy(), cut


def head_cut(y, sr):
    """Kirpilmis sesin ilk 30 ms'i hala yuksek sesliyse model ilk kelimeyi yarisindan baslatmistir."""
    e, _ = frame_db(y, sr)
    return bool(len(e) >= 6 and e[:3].mean() > e.max() - HEAD_CUT_DB)


HUM_DB = 14.0          # konusma tepesinden bu kadar kisik
HUM_CENTROID_HZ = 750  # ve bu kadar boguk (mmm / ii gibi dolgu sesi)
HUM_MAX_SEC = 0.10     # bundan uzun baslangic uguldamasi dolgu sayilir
HUM_KEEP_SEC = 0.05    # dogal bir "m" basi kadar birakilir


def _centroid(seg, sr):
    if len(seg) < 8:
        return 0.0
    x = np.abs(np.fft.rfft(seg * np.hanning(len(seg))))
    f = np.fft.rfftfreq(len(seg), 1.0 / sr)
    return float((x * f).sum() / (x.sum() + 1e-9))


def trim_leading_hum(y, sr):
    """Cumle basindaki uzamis 'mmm/ii' dolgu sesini kisaltir (orn. 'Mmmerhabalar')."""
    e, fr = frame_db(y, sr)
    if len(e) < 10:
        return y.copy()
    peak = e.max()
    on = np.where(e > peak - TRIM_DB)[0]
    if len(on) == 0:
        return y.copy()
    i = j = int(on[0])
    while j < len(e) and e[j] < peak - HUM_DB and _centroid(y[j * fr:(j + 1) * fr], sr) < HUM_CENTROID_HZ:
        j += 1
    if (j - i) * FRAME_SEC <= HUM_MAX_SEC:
        return y.copy()
    cut_to = (j - int(HUM_KEEP_SEC / FRAME_SEC)) * fr
    head = y[:i * fr].copy()
    rest = y[cut_to:].copy()
    xf = min(len(rest), int(0.01 * sr))
    if xf:
        rest[:xf] *= np.linspace(0.0, 1.0, xf)
    return np.concatenate([head, rest])


def squeeze_pauses(y, sr, max_sec=PAUSE_MAX_SEC, keep_sec=PAUSE_KEEP_SEC):
    """Ic sessizlikleri keep_sec'e indirir; konusmanin kendisine dokunmaz."""
    e, fr = frame_db(y, sr)
    n = len(e)
    if n < 10:
        return y.copy()
    sil = e < e.max() - PAUSE_DB
    keep = int(round(keep_sec / FRAME_SEC))
    xf = max(1, int(0.008 * sr))
    out, pos, i = [], 0, 0
    while i < n:
        if not sil[i]:
            i += 1
            continue
        j = i
        while j < n and sil[j]:
            j += 1
        if i > 0 and j < n and (j - i) * FRAME_SEC > max_sec:
            a, b = (i + keep // 2) * fr, (j - (keep - keep // 2)) * fr
            seg = y[pos:a].copy()
            if len(seg) > xf:
                seg[-xf:] *= np.linspace(1.0, 0.0, xf)
            out.append(seg)
            pos = b
        i = j
    out.append(y[pos:].copy())
    res = np.concatenate(out)
    return res


def fade(y, sr, fin=0.02, fout=0.04):
    y = y.copy()
    a, b = min(len(y), int(fin * sr)), min(len(y), int(fout * sr))
    if a:
        y[:a] *= np.linspace(0, 1, a) ** 2
    if b:
        y[-b:] *= np.linspace(1, 0, b) ** 2
    return y


def gap_after(text, rng_seed=0):
    end = text.strip()[-1:] if text.strip() else '.'
    base = GAP_SENTENCE_SEC if end in '.!?…' else GAP_COMMA_SEC
    return base + float(np.random.default_rng(rng_seed).uniform(-0.03, 0.03))


def join(lines, texts, sr):
    """Satirlari dogal duraklarla birlestirir."""
    parts = []
    for k, (y, t) in enumerate(zip(lines, texts)):
        parts.append(y.astype(np.float32))
        if k < len(lines) - 1:
            parts.append(np.zeros(int(gap_after(t, k) * sr), np.float32))
    return np.concatenate(parts) if parts else np.zeros(0, np.float32)


def offsets(lines, texts, sr):
    """join() ile birlestirilen sesde her satirin basladigi saniye (cagri cumlesine panel senkronu icin)."""
    out, n = [], 0
    for k, (y, tx) in enumerate(zip(lines, texts)):
        out.append(round(n / sr, 3))
        n += len(y) + (int(gap_after(tx, k) * sr) if k < len(lines) - 1 else 0)   # join ile ayni ornek sayisi
    return out


def limit_peak(y, peak=0.95):
    m = float(np.abs(y).max()) if len(y) else 0.0
    return y * (peak / m) if m > peak else y


# --- Ton eslestirme: klonun tinisini kisinin gercek kayitlarina benzetir (or. "sesim biraz daha kalin") ---
TONE_BANDS = ((60, 150), (150, 300), (300, 600), (600, 1200), (1200, 2500), (2500, 5000), (5000, 10000))
TONE_MAX_DB = 2.5   # hafif: boguk/yapay bir EQ olmasin


def band_profile(y, sr):
    """Her banttaki enerji payi (dB). Uzunluktan ve ses seviyesinden bagimsiz."""
    n = 1 << int(np.ceil(np.log2(max(len(y), 2048))))
    p = np.abs(np.fft.rfft(y, n)) ** 2
    f = np.fft.rfftfreq(n, 1.0 / sr)
    tot = p[(f >= TONE_BANDS[0][0]) & (f < TONE_BANDS[-1][1])].sum() + 1e-12
    return [float(10 * np.log10(p[(f >= a) & (f < b)].sum() / tot + 1e-12)) for a, b in TONE_BANDS]


def mean_profile(profiles):
    return [float(np.mean(col)) for col in zip(*profiles)]


def match_tone(y, sr, target, max_db=TONE_MAX_DB):
    """Satirin bant dengesini hedef profile yaklastirir; kazanc bantlar arasi yumusak (log-frekans) gecer."""
    if not target:
        return y.copy()
    cur = band_profile(y, sr)
    gains = np.clip(np.array(target) - np.array(cur), -max_db, max_db)
    gains[:2] = np.maximum(gains[:2], 0.0)   # bas/gogus tinisi asla inceltilmez (kalinlik korunur)
    centers = np.array([np.sqrt(a * b) for a, b in TONE_BANDS])
    spec = np.fft.rfft(y)
    f = np.fft.rfftfreq(len(y), 1.0 / sr)
    g_db = np.interp(np.log(np.maximum(f, 1.0)), np.log(centers), gains)
    out = np.fft.irfft(spec * 10 ** (g_db / 20.0), len(y))
    peak_in = np.abs(y).max() + 1e-9
    return (out * min(1.0, peak_in / (np.abs(out).max() + 1e-9))).astype(y.dtype)


CONTOUR_SR, CONTOUR_HOP, CONTOUR_SMOOTH = 16000, 160, 15   # 10 ms adim, ~150 ms yumusatma


def contour(y16):
    """Perde egrisi (pyin, dogru): (tepe, son_yukselme) yarim ton cinsinden, cumlenin kendi ortancasina gore.
    tepe: cumle icinde ani yukselen en yuksek nokta; son_yukselme: son ucte birin ilk uctte ikiye farki."""
    import librosa
    f0, vf, _ = librosa.pyin(y16, fmin=70, fmax=400, sr=CONTOUR_SR, frame_length=1024, hop_length=CONTOUR_HOP)
    if vf.sum() <= 30:
        return 0.0, 0.0
    st = 12 * np.log2(f0[vf] / np.median(f0[vf]))
    sm = np.convolve(st, np.ones(CONTOUR_SMOOTH) / CONTOUR_SMOOTH, mode='valid')
    q = len(st) // 3
    return float(sm.max()), float(np.median(st[-q:]) - np.median(st[:-q]))
