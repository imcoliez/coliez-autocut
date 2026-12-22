"""Kapak yazisi (normal kapak + Shorts kapagi): her an icin o anda gercekten olani anlatan kisa, vurucu yazi secenekleri.

Yerel model (llama.cpp + Gemma/Qwen) yazar; bu dosya secenekleri denetler ve siralar:
  - en fazla 2 satir, satir basina LINE_MAX harf, buyuk harf, emoji/kufur yok
  - kalip ve bos cumleler ("BUNU GORMEN LAZIM", "EFSANE AN") elenir
  - anin dokumune ya da oyun adina dayanan secenek one alinir (uydurma olmasin)
Girdi JSON: {"game": "...", "bad": ["kufur", ...], "items": [{"id": "1", "text": "anin konusmasi"}, ...]}
Cikti JSON: {"items": [{"id": "1", "options": [["SATIR 1", "SATIR 2"], ...]}], "sure_sn": ...}
"""
import argparse
import json
import os
import re
import sys
try:
    sys.stdout.reconfigure(encoding='utf-8'); sys.stderr.reconfigure(encoding='utf-8')
except Exception:
    pass
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

LINE_MAX = 16
WORDS_MAX = 5
OPTIONS = 3
BATCH = 6
TEXT_CHARS = 700
TEMP = 0.75
MAX_TOKENS = 900

CLICHES = ('BUNU GÖRMEN LAZIM', 'İNANAMADIM', 'OLAY ÇIKTI', 'BU NASIL OLDU', 'KİMSE BEKLEMİYORDU', 'EFSANE AN',
           'ŞOKE OLDUM', 'İZLEMEDEN GEÇME', 'SONUNA KADAR İZLE', 'ÇOK KOMİK', 'KOMİK ANLAR', 'EN İYİ AN')
SWEAR_ROOTS = ('amk', 'amına', 'amina', 'orospu', 'oç', 'piç', 'sik', 'siktir', 'yarrak', 'göt', 'got', 'ibne',
               'pezevenk', 'kahpe', 'amcık', 'sürtük', 'gavat')
EMOJI_RE = re.compile('[\U0001F000-\U0001FAFF\u2600-\u27BF]')
KEEP_RE = re.compile(r"[^0-9A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛû!?'.%+\- ]")

PROMPT = """Sen Türk oyun YouTube kanallarına kapak (thumbnail) yazısı yazan bir editörsün. Oyun: {game}.
Aşağıda videodan birkaç anın konuşma dökümü var. Her an için kapağa basılacak {n} farklı yazı seçeneği yaz.

Kurallar:
- Döküm otomatik ses tanımadan geliyor, yanlış duyulmuş anlamsız kelimeler olabilir: onları ASLA kapağa koyma, sadece anlaşılan olayı kullan.
- Yazı o anda GERÇEKTEN olan olayı anlatsın; dökümde olmayan isim, yer, olay uydurma.
- Düzgün, anlamlı bir Türkçe ifade olsun: okuyan herkes ne olduğunu hemen anlasın. Kelime yığını yazma.
- Çok kısa ve vurucu: toplam 1-4 kelime. İki satıra bölünebilir: "l1" ana yazı, "l2" vurgu (tek kelime ya da kısa ek, boş olabilir).
- Her satır en fazla {line} harf. Türkçe, büyük harf.
- Büyük oyun kanallarının kapakları gibi: olayın kendisi, sonucu ya da yarattığı duygu ("POLİSTEN KAÇTIK", "1 CAN KALDI", "BANKAYI SOYDUK" / "5 YILDIZ", "HAİN ÇIKTI", "SON DAİRE" / "TEK BAŞIMA", "TAKIMI SATTI", "2 KİŞİ KALDIK", "BU NE ŞANS").
- Her videoya uyacak düz ifade yazma ("CAN DOLU", "ALANA BAK", "SAAT KAÇ"): o ana özgü olsun.
- Kalıp ve boş cümle YASAK: "BUNU GÖRMEN LAZIM", "İNANAMADIM", "EFSANE AN", "ŞOKE OLDUM", "OLAY ÇIKTI".
- Küfür, argo, hakaret, emoji YOK. Konuşmadaki küfürleri yazıya taşıma.
- Üç seçenek birbirinden farklı olsun (biri olay, biri sonuç, biri merak uyandıran).

Anlar:
{items}

Sadece JSON döndür."""

JUDGE_PROMPT = """Sen büyük bir Türk oyun YouTube kanalının kapak editörüsün. Oyun: {game}.
Aşağıda her an için konuşma dökümü ve kapak yazısı adayları var. Her adaya 1-10 puan ver:
- 9-10: anlamlı, düzgün Türkçe, olayı hemen anlatıyor, tıklatır (ör. "POLİSTEN KAÇTIK", "SON DAİRE / TEK BAŞIMA", "JOHN WICK MODU").
- 5-8: idare eder.
- 1-4: anlamsız, kelime yığını, yanlış duyulmuş kelime, yazım hatası, dökümle ilgisiz, ya da her videoya uyan sıradan ifade ("CAN DOLU", "ALANA BAK").
Sert ol: ortalama bir kapak yazısı 6 alır. Okuyan biri "ne olmuş?" diye merak edip tıklamıyorsa 7'nin altında puan ver.

{items}

Sadece JSON döndür: her aday için id, sira (0'dan başlar) ve puan."""

JUDGE_SCHEMA = {
    'type': 'object',
    'properties': {'puanlar': {'type': 'array', 'items': {'type': 'object', 'properties': {
        'id': {'type': 'string'}, 'sira': {'type': 'integer'}, 'puan': {'type': 'integer'}}, 'required': ['id', 'sira', 'puan']}}},
    'required': ['puanlar'],
}
JUDGE_MIN = 7

SCHEMA = {
    'type': 'object',
    'properties': {
        'anlar': {
            'type': 'array',
            'items': {
                'type': 'object',
                'properties': {
                    'id': {'type': 'string'},
                    'secenekler': {
                        'type': 'array',
                        'items': {'type': 'object', 'properties': {'l1': {'type': 'string'}, 'l2': {'type': 'string'}},
                                  'required': ['l1', 'l2']},
                    },
                },
                'required': ['id', 'secenekler'],
            },
        }
    },
    'required': ['anlar'],
}


def upper_tr(s):
    return str(s or '').replace('i', 'İ').replace('ı', 'I').upper()


def tidy(line):
    """Satiri temizle: emoji/garip isaret at, bosluklari topla, buyuk harf yap."""
    s = EMOJI_RE.sub('', str(line or ''))
    s = KEEP_RE.sub(' ', s)
    s = re.sub(r'\s+', ' ', s).strip(" .-'")
    return upper_tr(s)


def _words(s):
    return [w for w in re.split(r"[^0-9A-Za-zÇĞİÖŞÜçğıöşü]+", s.lower()) if w]


def stems(text):
    """Kaba Turkce kok: kelimenin ilk 4 harfi (ekleri esitlemek icin)."""
    return {w[:4] for w in _words(text.replace('İ', 'i').replace('I', 'ı')) if len(w) >= 3}


def has_swear(text, bad=()):
    ws = _words(text.replace('İ', 'i').replace('I', 'ı'))
    roots = tuple(r.lower() for r in SWEAR_ROOTS) + tuple(b.lower() for b in bad if b and len(b) >= 3)
    return any(w == r or (len(r) >= 4 and w.startswith(r)) for w in ws for r in roots)


def is_cliche(text):
    t = upper_tr(text)
    return any(c in t for c in CLICHES)


def check(option, bad=()):
    """Secenek gecerliyse temizlenmis [l1, l2], degilse None."""
    l1, l2 = tidy(option[0] if option else ''), tidy(option[1] if len(option) > 1 else '')
    if not l1 and l2:
        l1, l2 = l2, ''
    if not l1 or l1 == l2:
        return None
    full = (l1 + ' ' + l2).strip()
    if len(l1) > LINE_MAX or len(l2) > LINE_MAX or len(full.split()) > WORDS_MAX:
        return None
    if is_cliche(full) or has_swear(full, bad):
        return None
    return [l1, l2]


def grounded(option, source):
    """Secenekteki anlamli kelimelerden biri dokumde / oyun adinda geciyor mu."""
    src = stems(source)
    return any(s in src for s in stems(' '.join(option)) if not s.isdigit())


def rank(options, source, bad=(), n=OPTIONS):
    """Gecerli secenekleri tekillestirip sirala: dayanakli olan, sonra kisa olan once."""
    seen, out = set(), []
    for o in options:
        c = check(o, bad)
        if not c:
            continue
        key = ' '.join(c).strip()
        if key in seen:
            continue
        seen.add(key)
        out.append(c)
    out.sort(key=lambda c: (not grounded(c, source), len(' '.join(c))))
    return out[:n]


def parse(raw):
    """Model ciktisi -> {id: [[l1, l2], ...]}; bozuk JSON'da bos sozluk."""
    try:
        data = json.loads(raw)
    except ValueError:
        m = re.search(r'\{.*\}', raw or '', re.S)
        if not m:
            return {}
        try:
            data = json.loads(m.group(0))
        except ValueError:
            return {}
    res = {}
    for a in data.get('anlar', []) if isinstance(data, dict) else []:
        opts = [[s.get('l1', ''), s.get('l2', '')] for s in a.get('secenekler', []) if isinstance(s, dict)]
        res[str(a.get('id', ''))] = opts
    return res


def judge_block(items, cands):
    rows = []
    for it in items:
        opts = cands.get(it['id'], [])
        if not opts:
            continue
        rows.append('[%s] Döküm: %s' % (it['id'], ' '.join(str(it.get('text', '')).split())[:TEXT_CHARS]))
        rows += ['   %d) %s' % (k, ' / '.join(x for x in o if x)) for k, o in enumerate(opts)]
    return '\n'.join(rows)


def parse_scores(raw):
    """Editor puanlari -> {(id, sira): puan}; bozuksa bos."""
    try:
        data = json.loads(raw)
    except ValueError:
        return {}
    out = {}
    for p in data.get('puanlar', []) if isinstance(data, dict) else []:
        try:
            out[(str(p['id']), int(p['sira']))] = int(p['puan'])
        except (KeyError, TypeError, ValueError):
            continue
    return out


def apply_scores(cands, scores, n=OPTIONS):
    """Dusuk puanli secenekleri at, kalanlari puana gore sirala. Puan yoksa eski sira kalir;
    hepsi dusukse en iyisi yine kalir (kapak yazisiz kalmasin)."""
    out = {}
    for i, opts in cands.items():
        sc = [(scores.get((i, k)), k, o) for k, o in enumerate(opts)]
        if not any(v is not None for v, _, _ in sc):
            out[i] = opts[:n]
            continue
        sc.sort(key=lambda x: (-(x[0] if x[0] is not None else 0), x[1]))
        keep = [o for v, _, o in sc if v is not None and v >= JUDGE_MIN]
        out[i] = (keep or [sc[0][2]])[:n]
    return out


def items_block(items):
    return '\n'.join('[%s] %s' % (it['id'], ' '.join(str(it.get('text', '')).split())[:TEXT_CHARS]) for it in items)


def write(llm, game, items, bad, seed=0):
    out = {}
    for i in range(0, len(items), BATCH):
        part = items[i:i + BATCH]
        prompt = PROMPT.format(game=game or 'oyun', n=OPTIONS + 1, line=LINE_MAX, items=items_block(part))
        got = {}
        for attempt in range(2):
            got = parse(llm.chat(prompt, TEMP, MAX_TOKENS, SCHEMA, seed=seed + i + attempt * 97))
            if all(rank(got.get(it['id'], []), it.get('text', '') + ' ' + game, bad) for it in part):
                break
        cands = {it['id']: rank(got.get(it['id'], []), it.get('text', '') + ' ' + game, bad, n=OPTIONS + 1) for it in part}
        try:
            raw = llm.chat(JUDGE_PROMPT.format(game=game or 'oyun', items=judge_block(part, cands)), 0.2, MAX_TOKENS, JUDGE_SCHEMA, seed=seed)
            cands = apply_scores(cands, parse_scores(raw))
        except Exception:
            cands = {i: o[:OPTIONS] for i, o in cands.items()}
        out.update(cands)
    return out


def progress(**kw):
    print('PROGRESS ' + json.dumps(kw, ensure_ascii=False), flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--input', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--llama', required=True)
    ap.add_argument('--model', required=True)
    ap.add_argument('--gpu-layers', type=int, default=-1)
    a = ap.parse_args()
    t0 = time.time()
    req = json.load(open(a.input, encoding='utf-8'))
    items = [{'id': str(it['id']), 'text': it.get('text', '')} for it in req.get('items', [])]
    if not items:
        raise RuntimeError('Kapak yazisi icin an yok.')
    from story_write import Llm
    progress(asama='model_yukleniyor')
    llm = Llm(a.llama, a.model, a.gpu_layers)
    try:
        progress(asama='yaziliyor', n=len(items))
        res = write(llm, req.get('game', ''), items, req.get('bad', []))
    finally:
        llm.close()
    out = {'items': [{'id': it['id'], 'options': res.get(it['id'], [])} for it in items], 'sure_sn': round(time.time() - t0, 1)}
    json.dump(out, open(a.out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    progress(asama='tamam', sure_sn=out['sure_sn'])


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        progress(asama='hata', mesaj=str(e)[-600:])
        sys.exit(1)
