"""Fisilti / cok kisik konusma: sesi yukseltilip konusma modeline ikinci kez dinletilir.

Silero VAD ve Whisper normal seviyede fisiltinin cogunu duymuyor (olcum: 24 fisiltidan 3'u), kesim de onu sessizlik
saniyordu. Burada yalnizca konusma bulunmayan ama ses tabaninin ustunde kalan parcalar yukseltilip dinlenir (23/24).
Sonuc yalnizca kesim korumasinda kullanilir; altyaziya yazilmaz (yukseltilmis gurultude uydurma kelime cikabilir).
"""
import numpy as np

SR = 16000
HOP = 160                # 10 ms
ABOVE_DB = 5             # ses tabaninin bu kadar ustu "bir sey var" sayilir
MIN_SEC = 0.4
JOIN_SEC = 0.2           # heceler arasi bosluk
BLOCK = 1000             # taban her 10 sn'de bir, cevresindeki ~70 sn'den olculur
PAD_SEC = 0.2
GAP_SEC = 0.6
TARGET_RMS = 0.08
MAX_GAIN = 100.0
MAX_TOTAL_SEC = 420      # en az bu kadar, uzun kayitta sesin MAX_SHARE'i kadar yeniden dinlenir; once en kisik parcalar
MAX_SHARE = 0.12
MIN_PROB = 0.2


def levels(audio):
    n = len(audio) // HOP
    x = audio[:n * HOP].reshape(-1, HOP)
    return 20 * np.log10(np.maximum(1e-5, np.sqrt((x ** 2).mean(1))))


def minus(regions, taken):
    """regions - taken (ikisi de sirali [s, e] listesi)"""
    out = []
    for s, e in regions:
        for a, b in taken:
            if b <= s:
                continue
            if a >= e:
                break
            if a > s:
                out.append((s, a))
            s = max(s, b)
        if e > s:
            out.append((s, e))
    return out


def candidates(audio, known):
    """Konusma bulunmayan ama sessiz de olmayan parcalar [(s, e, seviye)]. known: bulunan konusma / kelime araliklari."""
    db = levels(audio)
    n = len(db)
    if n < 100:
        return []
    smooth = np.convolve(db, np.ones(5) / 5, "same")
    floor = np.empty(n)
    for i in range(0, n, BLOCK):
        near = db[max(0, i - 3 * BLOCK):i + 4 * BLOCK]
        near = near[near > -99]                       # dijital sessizlik tabani asagi cekmesin
        floor[i:i + BLOCK] = np.percentile(near, 10) if len(near) else -60
    edges = np.flatnonzero(np.diff(np.r_[0, (smooth > floor + ABOVE_DB).astype(int), 0])).reshape(-1, 2)
    hot = []
    for a, b in edges:
        if hot and a - hot[-1][1] <= JOIN_SEC * 100:
            hot[-1][1] = b
        else:
            hot.append([a, b])
    free = minus([(a / 100, b / 100) for a, b in hot], sorted(known))
    return [(s, e, float(np.median(db[int(s * 100):max(int(s * 100) + 1, int(e * 100))]))) for s, e in free if e - s >= MIN_SEC]


def louder(x):
    rms = float(np.sqrt((x ** 2).mean())) if len(x) else 0.0
    return x * min(MAX_GAIN, TARGET_RMS / max(1e-6, rms))


def join(audio, regions):
    """Parcalar yukseltilip aralarinda sessizlikle tek sese dizilir: (ses, [(bas, son, s, e)])"""
    buf, where, pos = [], [], 0
    for s, e in regions:
        c = louder(audio[int(max(0.0, s - PAD_SEC) * SR):int((e + PAD_SEC) * SR)])
        buf += [c, np.zeros(int(GAP_SEC * SR), np.float32)]
        where.append((pos / SR, (pos + len(c)) / SR, s, e))
        pos += len(c) + int(GAP_SEC * SR)
    return (np.concatenate(buf).astype(np.float32) if buf else np.zeros(0, np.float32)), where


def pick(where, words):
    """Icinde kelime duyulan parcalar. words: [(s, e, olasilik)]"""
    def heard(a, b):
        return any(p >= MIN_PROB and min(e, b) - max(s, a) > 0.5 * max(0.05, e - s) for s, e, p in words)
    return [[round(s, 3), round(e, 3)] for a, b, s, e in where if heard(a, b)]


def find(audio, known, transcribe):
    """transcribe(ses) -> [(s, e, olasilik)]. Donus: (kisik konusma araliklari, sira gelmeyip dinlenemeyenler)."""
    found, rest, total = [], [], 0.0
    limit = max(MAX_TOTAL_SEC, MAX_SHARE * len(audio) / SR)
    for s, e, _ in sorted(candidates(audio, known), key=lambda c: c[2]):
        if total + e - s <= limit:
            found.append((s, e))
            total += e - s
        else:
            rest.append([round(s, 3), round(e, 3)])
    if not found:
        return [], sorted(rest)
    joined, where = join(audio, sorted(found))
    return pick(where, transcribe(joined)), sorted(rest)
