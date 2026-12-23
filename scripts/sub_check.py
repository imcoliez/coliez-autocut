"""Altyazi denetimi: yerel yazi modeli dokumu bastan okur, yanlis duyulan / yanlis yazilan kelimeleri bulur.

Model metni yeniden YAZMAZ, yalnizca "su kelime -> su kelime" onerir. Her oneri burada denetlenir:
  - yalnizca supheli isaretlenen yer (gerekirse yanindaki kelimeyle), en fazla SPAN_MAX kelime
  - yeni yazi sesce yakin olmali (harf farki siniri); motorun emin oldugu kelimede sinir daha dar
  - kufur degismez, kufur eklenmez (sansur zamanlari ve kelimeleri korunur); sayilar degismez
  - son soz seste: panel her oneriyi gercek ses kaydiyla karsilastirir (fw_transcribe.py score), sese uymayan atilir
Yalnizca motorun emin olamadigi satirlara bakilir (geri kalani baglam olarak okunur): hizli ve az riskli.
Kelime zamanlari hic degismez; kelime silinmez.
istek: {"game", "names": [...], "bad": [kufurler], "segs": [{"words": [{"w", "p"}]}]}
sonuc (oneriler; ayni yere birden cok olabilir): {"fixes": [{"seg", "k", "n", "to", "from"}], "sure_sn"}   seg/k: ilk kelimenin yeri, n: birlesen kelime sayisi
"""
import argparse
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cover_text as ct  # noqa: E402
import text_tools as tt  # noqa: E402

CHUNK_WORDS = 160
DOUBT_P = 0.88               # bunun altindaki kelime supheli
SPAN_MAX = 3
DIFF_MAX = 0.45              # harf farki / uzunluk
DIFF_SURE = 0.26             # motorun emin oldugu kelimede
SURE_P = 0.9
MAX_TOKENS = 200
MAX_FIXES = 8
EDGE = re.compile(r"^[^\w*]+|[^\w*]+$")

PROMPT = """Sen Türkçe altyazı düzeltmenisin. Aşağıda bir oyun videosunun otomatik ses tanımayla çıkarılmış altyazısı var. Oyun: {GAME}.{NAMES}
Ses tanımanın emin olamadığı yerler numaralı köşeli parantezde: [12:kelime]. Görevin yalnızca bunların içinden YANLIŞ DUYULMUŞ olanları bulmak: anlamsız ya da cümleye uymayan kelimenin yerine, sesçe çok benzeyen ve cümleye oturan doğru kelimeyi yaz.

Kurallar:
- Konuşma günlük ağızla: "geliyo", "yapıcaz", "napıyon", "bi", "abi", "lan" HATA DEĞİLDİR. Devrik ya da yarım cümle de hata değildir.
- Cümlede garip duran her kelime için aklına gelen en olası doğru kelimeyi yaz: her önerini ses kaydıyla biz karşılaştıracağız, sese uymayanı atacağız. Anlamı yerinde olanları YAZMA. Eş anlamlı yazma, cümleyi güzelleştirme, kelime ekleme. Küfürlere ve sayılara dokunma.
- Yeni kelime eskisiyle neredeyse aynı duyulmalı ("zırı" -> "zırhı", "cidami" -> "ciddi mi", "tü gördüm" -> "tükürdüm").
- Yanlış, yandaki kelimeyle birlikteyse ikisinin yerine geçecek doğru yazıyı yaz.

{LINES}

Cevap: yalnızca JSON; her düzeltme "numara=doğru yazı" biçiminde, ör. {"d":["12=kılıç","40=ciddi mi"]} (eski kelimeyi yazma). Yanlış yoksa {"d":[]}."""


def progress(**kw):
    sys.stdout.write('PROGRESS ' + json.dumps(kw, ensure_ascii=False) + '\n')   # tek parca: ayni anda yazan isler satiri bolmesin
    sys.stdout.flush()


def bare(w):
    return ct.lower_tr(EDGE.sub('', str(w)))


def chunks(segs):
    """[[satir sirasi, ...]]: konusma satirlari CHUNK_WORDS kelimelik parcalara."""
    out, cur, n = [], [], 0
    for i, s in enumerate(segs):
        k = len(s.get('words') or [])
        if not k:
            continue
        if cur and n + k > CHUNK_WORDS:
            out.append(cur)
            cur, n = [], 0
        cur.append(i)
        n += k
    return out + ([cur] if cur else [])


def doubtful(w):
    return float(w.get('p', 1) or 0) < DOUBT_P


def spans(words):
    """Supheli kelimelerin yerleri [(k, n)]: art arda gelenler (en fazla SPAN_MAX - 1) tek yer sayilir."""
    out = []
    for k, w in enumerate(words):
        if not doubtful(w):
            continue
        if out and out[-1][0] + out[-1][1] == k and out[-1][1] < SPAN_MAX - 1:
            out[-1] = (out[-1][0], out[-1][1] + 1)
        else:
            out.append((k, 1))
    return out


def line(words, marks):
    """Satir metni; supheli yerler [numara:kelime]. marks: {k: (numara, n)}"""
    out, k = [], 0
    while k < len(words):
        no, n = marks.get(k, (0, 1))
        t = ' '.join(str(w['w']).strip() for w in words[k:k + n])
        out.append('[%d:%s]' % (no, t) if no else t)
        k += n
    return ' '.join(out)


SCHEMA = {'type': 'object', 'required': ['d'], 'properties': {'d': {'type': 'array', 'maxItems': MAX_FIXES, 'items': {'type': 'string', 'maxLength': 40}}}}


def diff(words, k, n, new):
    """Harf farki orani: ses kontrolunun payi buna gore (kucuk yazim farkina daha cok guvenilir).
    Yalnizca kelime sonu degisiyorsa ('savasti' / 'savasta') ikisi de dogru Turkcedir: 1.0 = en dar pay."""
    a, b = ''.join(bare(w['w']) for w in words[k:k + n]), bare(new).replace(' ', '')
    if len(a) == len(b) and a[:-2] == b[:-2]:
        return 1.0
    return round(tt.lev(a, b) / max(len(a), len(b), 1), 3)


def widen(words, k, n, new):
    """Yanlis yandaki kelimeye de tasmis olabilir ('[tü] gördüm' -> 'tükürdüm'): yeni yaziya sesce en yakin genislik."""
    def far(a, m):
        old = ''.join(bare(w['w']) for w in words[a:a + m])
        return tt.lev(old, bare(new).replace(' ', '')) / max(len(old), 1)
    opts = [(k, n)] + [(a, m) for a, m in ((k, n + 1), (k - 1, n + 1)) if a >= 0 and a + m <= len(words) and m <= SPAN_MAX]
    return min(opts, key=lambda x: far(*x))


def accept(words, k, n, new, bad=()):
    """Oneri guvenli mi. Donus: yazilacak metin (eski noktalama ve bas harf korunur) ya da None."""
    old = [str(w['w']).strip() for w in words[k:k + n]]
    new = EDGE.sub('', re.sub(r'\s+', ' ', str(new)))
    a, b = ' '.join(bare(w) for w in old), ct.lower_tr(new)
    if not new or a == b or len(new.split()) > SPAN_MAX or re.search(r'[\d*]', a + b):
        return None
    if set(b.split()) < set(a.split()):
        return None  # kelime silinmez
    if ct.has_swear(a, bad) or ct.has_swear(b, bad):
        return None
    fa, fb = a.replace(' ', ''), b.replace(' ', '')
    if fa.startswith(fb) or (fb.startswith(fa) and len(fb) - len(fa) == 1 and fb[-1] == 'r'):
        return None  # yalnizca son harf dusuyor / r ekleniyor: gunluk agiz (geliyo / geliyor), hata degil
    sure = min(float(w.get('p', 0) or 0) for w in words[k:k + n]) >= SURE_P
    if fa != fb and tt.lev(fa, fb) / max(len(fa), len(fb)) > (DIFF_SURE if sure else DIFF_MAX):
        return None
    if old[0][:1].isupper() and new[:1].islower():
        new = ct.upper_tr(new[0]) + new[1:]
    head = re.match(r'^[^\w*]*', old[0]).group(0)
    tail = re.search(r'[^\w*]*$', old[-1]).group(0)
    return head + new + tail


SURE_MIN = -2.5   # llm.chat_words: gercek kelimeler olcumde neredeyse hep -2'nin ustunde


def known_words(segs, game, names):
    """Uydurma sayilamayacak kelimeler: oyun ve kisi adlari, dokumde net duyulmus kelimeler."""
    low = lambda s: re.findall(r'[^\W\d_]+', tt.lower_tr(s))
    heard = [x for s in segs for w in s['words'] if w.get('p', 0) >= DOUBT_P for x in low(w['w'])]
    return set(heard + low(' '.join([game or ''] + list(names or []))))


def made_up(text, sure, known):
    """Model bu kelimeyi yazarken bocaladiysa buyuk ihtimalle boyle bir kelime yok."""
    return any(w not in known and sure.get(w, 0) < SURE_MIN for w in re.findall(r'[^\W\d_]+', tt.lower_tr(text)))


def check(llm, game, segs, names=(), bad=()):
    who = (' Videoda geçebilecek özel adlar: %s.' % ', '.join(n for n in names if n)) if any(names) else ''
    parts, known = chunks(segs), known_words(segs, game, names)

    def one(c):
        ids, out = parts[c], []
        progress(asama='altyazi_denetim', sira=c + 1, toplam=len(parts))
        where, rows = {}, []
        for i in ids:
            marks = {}
            for k, n in spans(segs[i]['words']):
                where[len(where) + 1] = (i, k, n)
                marks[k] = (len(where), n)
            rows.append(line(segs[i]['words'], marks))
        if not where:
            return out
        raw, sure = llm.chat_words(tt.fill(PROMPT, {'GAME': game, 'NAMES': who, 'LINES': '\n'.join(rows)}), 0.0, MAX_TOKENS, SCHEMA, repeat=1.0)
        seen = set()
        for no, new in re.findall(r'"\s*(\d+)\s*=\s*([^"]+?)\s*"', raw or ''):   # yarida kesilen cevapta da tamamlananlar alinir
            if int(no) not in where:
                continue
            new = new.split('=')[-1]      # model bazen 'eski=yeni' yaziyor
            i, k, n = where[int(no)]
            words = segs[i]['words']
            k, n = widen(words, k, n, new)
            to = accept(words, k, n, new, bad)
            if to and (i, k, to) not in seen and not made_up(to, sure, known):
                seen.add((i, k, to))
                out.append({'seg': i, 'k': k, 'n': n, 'to': to, 'fark': diff(words, k, n, to), 'from': ' '.join(str(w['w']).strip() for w in words[k:k + n])})
        return out
    return [f for r in tt.each(llm, one, range(len(parts))) for f in r]


def main():
    ap = argparse.ArgumentParser()
    for k in ('input', 'out', 'llama', 'model'):
        ap.add_argument('--' + k, required=True)
    ap.add_argument('--gpu-layers', type=int, default=-1)
    a = ap.parse_args()
    t0 = time.time()
    with open(a.input, encoding='utf-8') as f:
        req = json.load(f)
    from llm import Llm
    progress(asama='model_yukleniyor')
    llm = Llm(a.llama, a.model, a.gpu_layers)
    try:
        fixes = check(llm, req.get('game') or 'oyun', req['segs'], req.get('names') or [], req.get('bad') or [])
    finally:
        llm.close()
    with open(a.out, 'w', encoding='utf-8') as f:
        json.dump({'fixes': fixes, 'sure_sn': round(time.time() - t0, 1)}, f, ensure_ascii=False)
    progress(asama='bitti')


if __name__ == '__main__':
    main()
