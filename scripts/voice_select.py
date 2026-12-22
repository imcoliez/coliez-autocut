"""Aday okumalar arasindan secim kurallari (saf Python, test edilebilir).

Bir okuma "iyi" sayilmak icin HEPSINI gecmeli:
  okunus hatasiz, son kelime tam, sonda kesilme yok, kelime icinde uzama/sikisma yok,
  hiz kullanicinin hizina ve hikayenin onceki cumlelerine yakin, bagirma/tiz kayma yok,
  cumle sonunda gereksiz yukselme yok, ASR guveni yuksek (aksan belirtisi dusuk).
Hicbir aday iyi degilse en dusuk puanli secilir ve rapora "kontrol_et" yazilir.
"""
import math
from statistics import median

F0_MAX_HZ = 175.0
F0_SPREAD_MAX_HZ = 70.0
RATE_DEV_MAX = 0.45       # log oran: hedef hiza uzaklik. Model dogal olarak ~%40 hizli okur ve kullanici bunu onayladi
                          # (onayli ornek 18 harf/sn, kendi videosu 13). Daha siki sinir onayli sesi bile eleyip bosuna 5 aday yaptiriyordu.
RATE_CONS_MAX = 0.18      # onceki cumlelerin hizina uzaklik
F0_CONS_MAX = 0.20        # onceki cumlelerin perdesine uzaklik (gercek kayitta p90 ~0.21)
CONF_MIN = 0.80
RISE_RATIO = 1.15
VOICE_CONS_MIN = 0.60     # ayni ses rengi: onceki cumlelere ECAPA benzerligi (gercek kayitta p10 ~0.59)
TONE_CONS_MAX_DB = 3.4    # bant dengesi farki (gercek kayitta p90 ~3.4)
# Esikler kisinin KENDI kayitlarindaki dogal cumleler arasi farktan hesaplanir (calibrate);
# yukaridakiler yedek. Sinir: gercek kaydin %90'i gecer, bundan sapan aday elenir.
CALIB_WINDOW = 6
PEAK_MAX_ST = 9.4         # cumle ici ani yukselme (yarim ton; gercek kayitta p90)
END_RISE_MAX_ST = 3.7     # cumle sonu yukselme (yarim ton; gercek kayitta p90)
FLAT_PEAK_ST = 5.0        # bunun ustu puanda cezalanir: daha duz (tek duze) okuma secilir
DEFAULT_F0_HZ = 150.0
# Anlatim tek duze olmali (kullanici: ton kaymasi ve gereksiz yukselme istenmiyor). Kisinin heyecanli
# oyun kayitlarindan olculen dogal sinirlar anlatim icin fazla genis: en fazla bunlar kullanilir.
NARR_F0_CONS_MAX = 0.07   # onceki cumlelerin perdesine uzaklik (~1.2 yarim ton)
NARR_ANCHOR_MAX = 0.09    # kisinin sakin kaydindaki perdesine uzaklik (~1.5 yarim ton)
NARR_PEAK_MAX_ST = 5.0    # cumle ici yukselme
NARR_END_MAX_ST = 2.0     # cumle sonu yukselme
SWALLOW_MAX_LETTERS = 4   # 'yutulan' kisa kelime: en fazla bu kadar harfli (ama, bir, bu, ben, ki...)
SWALLOW_SEC_PER_LETTER = 0.035   # harf basina bundan kisa surerse kelime yutulmus (ama 0.08 sn = 0.027)
SWALLOW_MIN_PROB = 0.65   # ASR bu kelimeden bu kadar emin degilse kelime belirsiz/yutuk


def swallowed(words):
    """words: [(harf_sayisi, sure_sn, asr_olasiligi)]. Cok kisa surede ya da belirsiz okunan kisa kelime sayisi.
    Uzun kelimelerde gercek sure farki 'uzama' kuraliyla yakalanir; kisa kelimeler (ama, bir, ben) hizli okumada yutulur."""
    return sum(1 for n, dur, prob in words
               if 2 <= n <= SWALLOW_MAX_LETTERS and (dur < SWALLOW_SEC_PER_LETTER * n or prob < SWALLOW_MIN_PROB))


def logdev(a, b):
    return abs(math.log(max(a, 1e-3) / max(b, 1e-3)))


def story_refs(story, target_rate):
    """Onceki secilen cumlelerin hiz ve perde ortancasi."""
    rates = [s['rate'] for s in story if s.get('rate')]
    f0s = [s['f0'] for s in story if s.get('f0') and s['f0'] < 900]
    return (median(rates) if rates else target_rate, median(f0s) if f0s else None)


def voice_consistency(m, story):
    """(benzerlik, ton_farki_dB): adayin hikayede secilmis cumlelere ses rengi olarak yakinligi."""
    embs = [s['emb'] for s in story if s.get('emb')]
    tones = [s['tone'] for s in story if s.get('tone')]
    esim, tdist = 1.0, 0.0
    if embs and m.get('emb'):
        c = [sum(col) / len(embs) for col in zip(*embs)]
        n = math.sqrt(sum(x * x for x in c)) or 1.0
        esim = sum(a * b for a, b in zip(m['emb'], c)) / n
    if tones and m.get('tone'):
        med = [median(col) for col in zip(*tones)]
        tdist = sum(abs(a - b) for a, b in zip(m['tone'], med)) / len(med)
    return esim, tdist


def calibrate(rows):
    """rows: kisinin gercek cumleleri [{emb, tone, f0}]. Dogal fark sinirlari (p10 / p90)."""
    es, td, fd = [], [], []
    for i in range(CALIB_WINDOW, len(rows)):
        story = rows[i - CALIB_WINDOW:i]
        a, b = voice_consistency(rows[i], story)
        es.append(a)
        td.append(b)
        fd.append(logdev(rows[i]['f0'], median(r['f0'] for r in story)))
    if len(es) < 10:
        return {}
    pk = [r['contour'][0] for r in rows if r.get('contour')]
    en = [r['contour'][1] for r in rows if r.get('contour')]
    q = lambda v, k: sorted(v)[min(len(v) - 1, int(len(v) * k))]
    lim = {'esim': round(q(es, 0.10), 3), 'tdist': round(q(td, 0.90), 3), 'fdev': round(q(fd, 0.90), 3)}
    if len(pk) >= 10:
        lim.update(peak=round(q(pk, 0.90), 2), end=round(q(en, 0.90), 2))
    return lim


def evaluate(m, story, target_rate, lim=None):
    """m: perr, tail_ok, cut, stretch, conf, rate, f0, f0_spread, rise, sim. Puan + iyi mi + nedenler."""
    lim = lim or {}
    ref_rate, ref_f0 = story_refs(story, target_rate)
    anchor = lim.get('f0_anchor')
    f0_ref = ref_f0 or anchor or min(m['f0'], DEFAULT_F0_HZ)
    adev = logdev(m['f0'], anchor) if anchor else 0.0
    rdev = logdev(m['rate'], target_rate)
    rcons = logdev(m['rate'], ref_rate)
    fdev = logdev(m['f0'], f0_ref)
    shout = m['f0'] > F0_MAX_HZ or m['f0_spread'] > F0_SPREAD_MAX_HZ
    stretch_ok = m['stretch'] <= (1 if m['conf'] >= 0.97 else 0)
    reasons = []
    if m['perr'] > 0:
        reasons.append('okunus')
    if not m['tail_ok']:
        reasons.append('son_kelime')
    if m['cut']:
        reasons.append('kesik')
    if not m.get('head_ok', True):
        reasons.append('ilk_kelime')
    if m.get('swallow', 0) > 0:
        reasons.append('yutma')
    if not stretch_ok:
        reasons.append('uzama')
    if rdev > RATE_DEV_MAX or rcons > RATE_CONS_MAX:
        reasons.append('hiz')
    if shout or fdev > min(lim.get('fdev', F0_CONS_MAX), NARR_F0_CONS_MAX) or adev > NARR_ANCHOR_MAX:
        reasons.append('ton')
    esim, tdist = voice_consistency(m, story)
    if esim < lim.get('esim', VOICE_CONS_MIN) or tdist > lim.get('tdist', TONE_CONS_MAX_DB):
        reasons.append('renk')
    peak, end = m.get('contour') or (0.0, 0.0)
    if (m['rise'] or peak > min(lim.get('peak', PEAK_MAX_ST), NARR_PEAK_MAX_ST)
            or end > min(lim.get('end', END_RISE_MAX_ST), NARR_END_MAX_ST)):
        reasons.append('yukselme')
    if m['conf'] < CONF_MIN:
        reasons.append('guven')
    score = (m['perr'] * 12 + rdev * 2 + rcons * 5 + fdev * 15 + adev * 10 + max(0.0, m['f0_spread'] - 50) * 0.03
             + (3 if shout else 0) + (2 if m['rise'] else 0) + max(0.0, peak - FLAT_PEAK_ST) * 0.6 + max(0.0, end) * 0.8 + m['stretch'] * 0.8
             + (0 if m['tail_ok'] else 3) + (0 if m.get('head_ok', True) else 3) + m.get('swallow', 0) * 1.5 + (2 if m['cut'] else 0) + (1 - m['conf']) * 3 - m['sim'] * 2.5 + (1 - esim) * 8 + tdist * 0.8)
    return score, not reasons, reasons


PITCH_REASONS = {'ton', 'yukselme', 'renk'}   # ASR'siz (yalnizca perde/ses rengiyle) kesinlesen red nedenleri


def passing_asr(target_rate, story):
    """ASR henuz calismadan perde/renk kontrolu icin kullanilan 'her sey tamam' yer tutucu degerler."""
    ref_rate, _ = story_refs(story, target_rate)
    return dict(perr=0.0, tail_ok=True, head_ok=True, swallow=0, stretch=0, conf=1.0, rate=ref_rate)


def pick(cands):
    """Iyi olanlar arasindan en dusuk puan; yoksa genel en dusuk puan."""
    return min(cands, key=lambda c: (not c['good'], c.get('rank', 0), c['score']))   # rank 1: ASR'siz, secilemez


def is_rise(f0_track):
    """Cumlenin son ucte biri ilk uctte ikisinden belirgin tiz mi."""
    n = len(f0_track)
    if n < 10:
        return False
    q = max(1, n // 3)
    return median(f0_track[-q:]) > RISE_RATIO * median(f0_track[:n - q])
