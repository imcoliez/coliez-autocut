"""Videonun en iyi anlari (fragman, Shorts, kapak): yerel model konusmanin TAMAMINI okur, olay olay secer.

  python moments.py --input <istek.json> --out <sonuc.json> --llama <llama-server.exe> --model <gguf>
istek: {"game": "...", "lines": [{"s": sn, "e": sn, "t": "cumle", "loud": 0..1}], "covers": kac ana kapak yazisi, "bad": [kufurler]}
sonuc: {"items": [{"ilk", "son", "vurus": satir sirasi, "tur", "olay", "puan": 0..100, "yazi": [[satir1, satir2], ...]}]}

1. tur: dokum parca parca okunur, her parcadan kendi basina izlenebilen anlar cikar (nerede baslar, vurucu cumle, nerede biter).
2. tur: butun adaylar yan yana konur ve ayni olcekle puanlanir; boylece videonun gercekten en iyi yerleri one gecer.
Kapak yazilari da ayni oturumda yazilir: model bir kez acilir, Shorts ve kapak adimlari beklemez.
"""
import argparse
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from text_tools import ADDRESS_NOTE, each, fill, game_line, game_name  # noqa: E402

CHUNK_CHARS = 5200
OVERLAP = 6             # parca sinirindaki olay bolunmesin: son satirlar sonraki parcada da gorunur
PER_CHUNK = 5
JUDGE_BATCH = 14
JUDGE_CHARS = 420
MAX_SPAN = 75.0         # bir an en cok bu kadar surer (sn)
LOUD = 0.35             # satirin bu orani yuksekse 'bagiriyor' isareti
KINDS = ['komik', 'gerilim', 'aksiyon', 'saskinlik', 'basari', 'kayip']

FIND_PROMPT = """Sen Türk oyun YouTube kanallarının kurgucususun. {GAME}
Aşağıda bir videonun numaralı konuşma satırları var; "!" işaretli satırlarda ses yüksek (bağırma, gülme, patlama).
Bu parçadan, videoyu HİÇ izlememiş birinin bile durup izleyeceği en iyi anları seç: gerçekten komik bir olay ya da söz, beklenmedik terslik, büyük tepki, çatışmanın dönüm noktası, zor bir başarı, büyük kayıp.
SEÇME: selamlama, menü/ayar/teknik konuşma, düz yol alma, eşya taşıma, abone/beğeni isteme, ne olduğu anlaşılmayan bölük pörçük konuşma. {ADDRESS}
Her an için: "ilk" = olayın başladığı satır (izleyen durumu anlasın), "vurus" = en vurucu cümlenin satırı, "son" = tepkinin bittiği satır. Bir an 2-14 satır sürer. "olay" = kimin ne yaptığı, somut ve çekimli fiille, en çok 10 kelime ("Küçük bir mızrak atımızı durdurdu"; "komik bir an", "büyük bir tepki" gibi soyut yazma). "puan" = 1-10, cimri ol: 8 ve üstü yalnızca gerçekten çok iyi anlara.
En fazla {N} an seç; iyi an yoksa daha az seç, hatta boş bırak.

{LINES}"""

JUDGE_PROMPT = """Aşağıda bir {GAME} videosundan seçilmiş anlar var. Her birini, bu kanalı hiç bilmeyen birinin gözünden 1-10 puanla (cimri ol, hepsine aynı puanı verme):
"ilgi" = ilk saniyelerde durdurur mu, sonunu merak ettirir mi; "net" = öncesini bilmeden ne olduğu anlaşılıyor mu; "vurus" = komik/şaşırtıcı/heyecanlı bir doruk var mı.

{ITEMS}"""


EXPLAIN_BATCH = 4
EXPLAIN_PROMPT = """Aşağıda bir {GAME} videosundan seçilmiş, dikey kısa video (Shorts) olacak anlar var. Her biri için yaz:
"paylas" = izleyen bunu arkadaşına gönderir ya da yorumda tartışır mı, 1-10 (cimri ol);
"neden" = izleyen neden durup sonuna kadar izler: o anda olan somut şeye dayan, tek cümle, en çok 18 kelime ("komik bir an" gibi boş söz yazma);
"oneri" = kurgucuya bu klibi güçlendirecek tek somut öneri, en çok 14 kelime (nerede başlasın, hangi söz yazıyla vurgulansın, nerede bitsin).
Düzgün Türkçe yaz, konuşmada olmayan bir şey uydurma.

{ITEMS}"""


def progress(**kw):
    sys.stdout.write('PROGRESS ' + json.dumps(kw, ensure_ascii=False) + '\n')   # tek parca: ayni anda yazan isler satiri bolmesin
    sys.stdout.flush()


def line_text(i, ln):
    return '%d%s %s' % (i, '!' if ln.get('loud', 0) >= LOUD else '', ' '.join(str(ln['t']).split()))


def chunk_ranges(lines, size=CHUNK_CHARS, overlap=OVERLAP):
    """Satir araliklari [(a, b)): her biri ~size harf, ardisik parcalar overlap satir ortusur."""
    out, a, n = [], 0, 0
    for i, ln in enumerate(lines):
        n += len(ln['t']) + 6
        if n >= size and i + 1 < len(lines):
            out.append((a, i + 1))
            a = max(a + 1, i + 1 - overlap)
            n = sum(len(x['t']) + 6 for x in lines[a:i + 1])
    if a < len(lines):
        out.append((a, len(lines)))
    if len(out) > 1 and out[-1][1] - out[-1][0] <= overlap + 2:   # yalnizca ortusme kaldi: onceki parcaya kat
        last = out.pop()
        out[-1] = (out[-1][0], last[1])
    return out


def find_schema(a, b):
    num = {'type': 'integer', 'minimum': a, 'maximum': b - 1}
    return {'type': 'object', 'required': ['anlar'], 'properties': {'anlar': {'type': 'array', 'maxItems': PER_CHUNK, 'items': {
        'type': 'object', 'required': ['ilk', 'vurus', 'son', 'tur', 'olay', 'puan'], 'properties': {
            'ilk': num, 'vurus': num, 'son': num, 'tur': {'type': 'string', 'enum': KINDS},
            'olay': {'type': 'string', 'maxLength': 110}, 'puan': {'type': 'integer', 'minimum': 1, 'maximum': 10}}}}}}


def judge_schema(n):
    s = {'type': 'integer', 'minimum': 1, 'maximum': 10}
    one = {'type': 'object', 'required': ['ilgi', 'net', 'vurus'], 'properties': {'ilgi': s, 'net': s, 'vurus': s}}
    keys = [str(i + 1) for i in range(n)]
    return {'type': 'object', 'required': keys, 'properties': {k: one for k in keys}}


def tidy(found, lines, a, b):
    """Model ciktisini gecerli anlara cevir: sirali satirlar, sure siniri."""
    out = []
    for m in found if isinstance(found, list) else []:
        try:
            i, v, j = (min(b - 1, max(a, int(m[k]))) for k in ('ilk', 'vurus', 'son'))
            score = max(1, min(10, int(m.get('puan') or 1)))
        except (KeyError, TypeError, ValueError):
            continue
        i, j = min(i, v, j), max(i, v, j)
        while j > v and lines[j]['e'] - lines[i]['s'] > MAX_SPAN:
            j -= 1
        while i < v and lines[j]['e'] - lines[i]['s'] > MAX_SPAN:
            i += 1
        event = ' '.join(str(m.get('olay', '')).split())
        if event:
            out.append({'ilk': i, 'vurus': v, 'son': j, 'tur': m.get('tur') if m.get('tur') in KINDS else 'komik', 'olay': event,
                        'puan': score})
    return out


def merge(items):
    """Ayni ani iki kez secmis parcalardan (ortusme) yuksek puanli kalir."""
    out = []
    for m in sorted(items, key=lambda x: -x['puan']):
        if not any(abs(m['vurus'] - o['vurus']) <= 2 or (m['ilk'] <= o['vurus'] <= m['son'] and o['ilk'] <= m['vurus'] <= o['son']) for o in out):
            out.append(m)
    return out


def total(first, judge):
    """0..100. Ikinci turun ortak olcegi agir basar; anlasilmayan an yukari cikamaz."""
    if not judge:
        return first * 9
    score = 100 * (0.4 * judge['ilgi'] + 0.35 * judge['vurus'] + 0.15 * judge['net'] + 0.1 * first) / 10
    return round(min(score, 40 + judge['net'] * 9))


def judge_all(llm, game, items, lines):
    def one(k):
        part = items[k:k + JUDGE_BATCH]
        text = '\n\n'.join('%d) %s\n%s' % (n, m['olay'], ' / '.join(lines[x]['t'] for x in range(m['ilk'], m['son'] + 1))[:JUDGE_CHARS])
                           for n, m in enumerate(part, 1))
        try:
            got = json.loads(llm.chat(fill(JUDGE_PROMPT, {'GAME': game or 'oyun', 'ITEMS': text}), 0.1, 40 * len(part) + 60, judge_schema(len(part)), repeat=1.0))
        except ValueError:
            got = {}
        return [dict(m, puan=total(m['puan'], got.get(str(n))), notlar=got.get(str(n))) for n, m in enumerate(part, 1)]
    res = [m for r in each(llm, one, range(0, len(items), JUDGE_BATCH)) for m in r]
    return sorted(res, key=lambda m: -m['puan'])


def explain_schema(n):
    one = {'type': 'object', 'required': ['paylas', 'neden', 'oneri'], 'properties': {
        'paylas': {'type': 'integer', 'minimum': 1, 'maximum': 10}, 'neden': {'type': 'string', 'maxLength': 170}, 'oneri': {'type': 'string', 'maxLength': 140}}}
    keys = [str(i + 1) for i in range(n)]
    return {'type': 'object', 'required': keys, 'properties': {k: one for k in keys}}


def explain(llm, game, items, lines, n):
    """Shorts puan karti: en iyi n anin neden secildigi ve nasil guclenecegi. Yazilamazsa an aciklamasiz doner."""
    top = items[:n]
    if not top:
        return items
    progress(asama='anlar_neden')

    def one(k):
        part = top[k:k + EXPLAIN_BATCH]
        text = '\n\n'.join('%d) %s\n%s' % (i, m['olay'], ' / '.join(lines[x]['t'] for x in range(m['ilk'], m['son'] + 1))[:JUDGE_CHARS])
                           for i, m in enumerate(part, 1))
        try:
            got = json.loads(llm.chat(fill(EXPLAIN_PROMPT, {'GAME': game or 'oyun', 'ITEMS': text}), 0.3, 130 * len(part) + 60, explain_schema(len(part)), repeat=1.0))
        except (ValueError, OSError, RuntimeError):   # bulunan anlar aciklama yuzunden kaybolmaz
            got = {}
        out = []
        for i, m in enumerate(part, 1):
            g = got.get(str(i)) or {}
            out.append(dict(m, paylas=g.get('paylas'), neden=' '.join(str(g.get('neden') or '').split()), oneri=' '.join(str(g.get('oneri') or '').split())))
        return out
    return [m for r in each(llm, one, range(0, len(top), EXPLAIN_BATCH)) for m in r] + items[n:]


def find(llm, game, lines):
    parts = chunk_ranges(lines)

    def one(n):
        a, b = parts[n]
        progress(asama='anlar', sira=n + 1, toplam=len(parts))
        text = '\n'.join(line_text(i, lines[i]) for i in range(a, b))
        try:
            got = json.loads(llm.chat(fill(FIND_PROMPT, {'GAME': game_line(game), 'ADDRESS': ADDRESS_NOTE, 'N': PER_CHUNK, 'LINES': text}), 0.2, 700, find_schema(a, b), repeat=1.0))
        except ValueError:
            return []
        return tidy(got.get('anlar'), lines, a, b)
    items = [m for r in each(llm, one, range(len(parts))) for m in r]
    progress(asama='anlar_puan')
    return judge_all(llm, game, sorted(merge(items), key=lambda m: m['ilk']), lines)


def cover_texts(llm, game, items, lines, n, bad):
    """En iyi n anin kapak yazilari; yazilamazsa anlar yine doner (kapak adimi kendi yolunu dener)."""
    if n <= 0 or not items:
        return items
    import cover_text as ct
    progress(asama='kapak_yazisi')
    req = [{'id': str(k), 'olay': m['olay'],
            'text': ' '.join(lines[x]['t'] for x in range(m['ilk'], m['son'] + 1))} for k, m in enumerate(items[:n])]
    try:
        got = ct.write(llm, game, req, bad)
    except Exception as e:  # noqa: BLE001
        progress(asama='uyari', mesaj=str(e)[-200:])
        return items
    return [dict(m, yazi=got.get(str(k), [])) for k, m in enumerate(items)]


def main():
    ap = argparse.ArgumentParser()
    for k in ('input', 'out', 'llama', 'model'):
        ap.add_argument('--' + k, required=True)
    ap.add_argument('--gpu-layers', type=int, default=-1)
    a = ap.parse_args()
    t0 = time.time()
    with open(a.input, encoding='utf-8') as f:
        req = json.load(f)
    lines = [ln for ln in req.get('lines', []) if str(ln.get('t', '')).strip()]
    if not lines:
        raise RuntimeError('Konusma yok.')
    from llm import Llm
    progress(asama='model_yukleniyor')
    llm = Llm(a.llama, a.model, a.gpu_layers)
    try:
        game = game_name(req.get('game'))
        items = explain(llm, game, find(llm, game, lines), lines, int(req.get('neden') or 0))
        items = cover_texts(llm, game, items, lines, int(req.get('covers') or 0), req.get('bad') or [])
    finally:
        llm.close()
    with open(a.out, 'w', encoding='utf-8') as f:
        json.dump({'items': items, 'sure_sn': round(time.time() - t0, 1)}, f, ensure_ascii=False, indent=1)
    progress(asama='tamam', sure_sn=round(time.time() - t0, 1))


if __name__ == '__main__':
    try:
        main()
    except Exception as e:  # noqa: BLE001
        progress(asama='hata', mesaj=str(e)[-600:])
        sys.exit(1)
