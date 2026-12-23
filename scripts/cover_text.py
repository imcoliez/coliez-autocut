"""Kapak yazisi (normal kapak + Shorts kapagi): her an icin o anda gercekten olani anlatan kisa, vurucu yazi secenekleri.

Yerel model (llama.cpp + Gemma/Qwen) yazar; bu dosya secenekleri denetler ve siralar:
  - model kucuk harfle yazar (buyuk harfle yazdirinca kucuk model heceleri bozuyor); buyutme ve satira bolme burada
  - en fazla 2 satir, satir basina LINE_MAX harf, emoji/kufur yok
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
from text_tools import ADDRESS_NOTE, address_as_person, each, game_line, game_name, lower_tr  # noqa: E402

LINE_MAX = 16
WORDS_MAX = 5
OPTIONS = 3
BATCH = 8
TEXT_CHARS = 700
TEMP = 0.6
MAX_TOKENS = 1400

CLICHES = ('BUNU GÖRMEN LAZIM', 'İNANAMADIM', 'OLAY ÇIKTI', 'BU NASIL OLDU', 'KİMSE BEKLEMİYORDU', 'EFSANE AN',
           'ŞOKE OLDUM', 'İZLEMEDEN GEÇME', 'SONUNA KADAR İZLE', 'ÇOK KOMİK', 'KOMİK ANLAR', 'EN İYİ AN')
SWEAR_ROOTS = ('amk', 'amına', 'amina', 'orospu', 'oç', 'piç', 'sik', 'siktir', 'yarrak', 'göt', 'got', 'ibne',
               'pezevenk', 'kahpe', 'amcık', 'sürtük', 'gavat')
EMOJI_RE = re.compile('[\U0001F000-\U0001FAFF\u2600-\u27BF]')
KEEP_RE = re.compile(r"[^0-9A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛû!?'.%+\- ]")

PROMPT = """Sen Türk oyun YouTube kanallarına kapak yazısı yazan bir editörsün. {game}
Aşağıda videodan birkaç an var; bazılarında olay hazır verilmiş. Her an için önce o anda ne olduğunu tek cümleyle yaz ("olay"), sonra kapağa basılacak {n} farklı kısa yazı yaz ("yazilar").

Kurallar:
- Döküm otomatik ses tanımadan geliyor, içinde yanlış duyulmuş anlamsız kelimeler var: onları ASLA kullanma, yalnızca açıkça anlaşılan olayı kullan.
- Yazı o anda gerçekten olanı anlatsın; dökümde olmayan isim, yer, olay uydurma. {address}
- Her yazı 2-4 kelimelik, kendi başına anlamlı, doğru yazılmış bir Türkçe ifade olsun. Çoğunda çekimli bir fiil bulunsun (kaçtık, kaldı, geldi, bastık). Yan yana dizilmiş ilgisiz kelimeler yazma; iki çekimli fiili bağlaçsız yan yana koyma; kelimenin eki fiile uysun ("kapıyı açtık", "kapıya açtık" değil).
- Konuşmadan cümle KOPYALAMA ("gel buraya", "yakın durun" olmaz); dışarıdan bakan biri gibi olayı anlat.
- Somut ol: kim, ne ya da kaç sorusunun cevabı yazıda olsun (mızrak, at, 9 asker, köy, patron). Yazıyı tek başına okuyan biri "ne olmuş ki?" diye tıklamak istesin.
- Hepsi küçük harfle, noktasız. En fazla {chars} harf.
- İyi örnekler: "polisten kaçtık", "tek can kaldı", "bankayı soyduk", "hain içimizden çıktı", "ordu bizi kovalıyor", "mızrak atı durdurdu", "9 kişi 90 kişiye karşı", "takımı sattı".
- Kötü örnekler: "atın takılması tehlike", "can yok imkansız", "yürü savaşı yol", "taşa seçtik", "itti kızdı" (anlamsız, eki yanlış ya da kopuk), "arazi çok zor", "gel buraya", "çok kötü öldük" (sıradan, bir şey anlatmıyor), "bunu görmen lazım", "efsane an" (kalıp).
- Küfür, argo, hakaret, emoji yok.
- Yazılar birbirinden farklı olsun: biri olay, biri sonuç, biri merak uyandıran.

Anlar:
{items}

Sadece JSON döndür."""

JUDGE_PROMPT = """Sen titiz bir Türkçe öğretmeni ve YouTube kapak editörüsün. {game}
Aşağıda her an için olay ve kapak yazısı adayları var. Her adaya 1-10 puan ver:
- 9-10: her kelimesi doğru yazılmış gerçek Türkçe kelime, cümle düzgün, olayı hemen anlatıyor, merak ettiriyor.
- 6-8: doğru Türkçe, olayı somut anlatıyor.
- 5: doğru ama sıradan; hangi olay olduğu anlaşılmıyor ("arazi çok zor", "gel buraya").
- 1-4: yazım hatası ya da uydurma kelime var, kelimeler birbirine bağlanmıyor, ek fiile uymuyor, iki fiil kopuk duruyor, anlamsız ya da olayla ilgisiz.
Emin olmadığın kelime varsa 4'ün üstüne çıkma.

{items}

Sadece JSON döndür: her adayın numarası ve puanı, ör. {{"1": 7, "2": 3}}."""

SURE_MIN = -2.5  # kelimenin ortasindaki en zayif jeton; gercek kelimeler olcumde neredeyse hep -2'nin ustunde
JUDGE_MIN = 6
ROUNDS = 2       # yalnizca iyi yazisi cikmayan anlar ikinci kez yazilir

SCHEMA = {
    'type': 'object',
    'properties': {
        'anlar': {
            'type': 'array',
            'items': {
                'type': 'object',
                'properties': {
                    'id': {'type': 'string'},
                    'olay': {'type': 'string'},
                    'yazilar': {'type': 'array', 'items': {'type': 'string'}},
                },
                'required': ['id', 'olay', 'yazilar'],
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


def split_lines(phrase):
    """Tek ifadeyi iki dengeli satira boler; satirlar art arda okununca cumle bozulmaz ('polisten kactik' -> 2 satir)."""
    ws = str(phrase or '').split()
    if len(ws) < 2:
        return [' '.join(ws), '']
    cuts = [(' '.join(ws[:i]), ' '.join(ws[i:])) for i in range(1, len(ws))]
    return list(min(cuts, key=lambda c: (max(len(c[0]), len(c[1])), -len(c[0]))))


def _words(s):
    return [w for w in re.split(r"[^0-9A-Za-zÇĞİÖŞÜçğıöşü]+", s.lower()) if w]


def stems(text):
    """Kaba Turkce kok: kelimenin ilk 4 harfi (ekleri esitlemek icin)."""
    return {w[:4] for w in _words(text.replace('İ', 'i').replace('I', 'ı')) if len(w) >= 3}


# Cekimli kufurler; benzer yazilan temiz sozler ('sikke', 'sıçrama', 'götür', 'boks', 'amino') disarida kalir
SWEAR_FORMS = re.compile(r'(?:am[ıi]n[ıia]\w*|s[ıi]çt\w*|sıç(?:ar|ay|ıy|ıp|ma[zky])\w*|sik(?:t|er|ey|iş|ik|im|ip)\w*'
                         r'|bok(?:u|a|un|una|unu|tan|lu)?|götü?(?:n|ne|nü|m|me|mü|nden|ten|lek|veren)?)$')


def has_swear(text, bad=()):
    ws = _words(text.replace('İ', 'i').replace('I', 'ı'))
    if any(SWEAR_FORMS.match(w) for w in ws):
        return True
    roots = tuple(r.lower() for r in SWEAR_ROOTS) + tuple(b.lower() for b in bad if b and len(b) >= 3)
    return any(w == r or (len(r) >= 4 and w.startswith(r)) for w in ws for r in roots)


def is_cliche(text):
    t = upper_tr(text)
    return any(c in t for c in CLICHES)


# Eylem bildiren yalin gecmis zaman ('koydu', 'sinirlendi'). -i hali almis adlara ('atı', 'haydutu', 'kurdu') benzeyenler sayilmaz
PLAIN_PAST = re.compile(r'\w{2,}(?:[yşçkpf][dt]|nd|ld)[ıiuü]$')
ANY_PAST = re.compile(r'\w{2,}[dt][ıiuü](?:k|m|n|lar|ler)?$')
NOT_VERB = {'kendi', 'efendi', 'hindi', 'bandı', 'cildi', 'şimdi', 'artık', 'kedi', 'hadi'}


def broken_verbs(text):
    """Baglacsiz yan yana iki cekimli fiil: 'engel koydu sinirlendi'."""
    ws = _words(lower_tr(text))
    return any(PLAIN_PAST.match(a) and ANY_PAST.match(b) and a not in NOT_VERB and b not in NOT_VERB for a, b in zip(ws, ws[1:]))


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
    if is_cliche(full) or has_swear(full, bad) or broken_verbs(full):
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
    """Model ciktisi -> {id: {'olay': ..., 'opts': [[l1, l2], ...]}}; bozuk JSON'da bos sozluk."""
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
        if isinstance(a, dict):
            res[str(a.get('id', ''))] = {'olay': str(a.get('olay', '')),
                                         'opts': [split_lines(y) for y in a.get('yazilar', []) if isinstance(y, str)]}
    return res


def judge_block(ids, cands, events):
    rows, n = [], 0
    for i in ids:
        if cands.get(i):
            rows.append('Olay: %s' % events.get(i, ''))
            for o in cands[i]:
                n += 1
                rows.append('   %d) %s' % (n, lower_tr(' '.join(x for x in o if x))))
    return '\n'.join(rows)


def judge_keys(ids, cands):
    """Her adaya bastan sona tek numara: [(id, sira)]. Numara ani ve sirayi ayri ayri yazdirinca model ikisini
    karistiriyor, puan yanlis yaziya gidiyordu."""
    return [(i, k) for i in ids for k in range(len(cands.get(i) or []))]


def judge_schema(keys):
    """Cevap {"1": puan, "2": puan ...}: her aday zorunlu, atlanamaz."""
    names = [str(n) for n in range(1, len(keys) + 1)]
    return {'type': 'object', 'properties': {n: {'type': 'integer', 'minimum': 1, 'maximum': 10} for n in names}, 'required': names}


def write_schema(ids):
    s = json.loads(json.dumps(SCHEMA))
    s['properties']['anlar'].update(minItems=len(ids), maxItems=len(ids))
    s['properties']['anlar']['items']['properties']['id'] = {'type': 'string', 'enum': list(ids)}
    return s


def unrepeat(res):
    """Ayni yazi iki kapakta birinci olmasin: baska secenegi olan an onu one alir. res: {id: [secenek]} (sirali)."""
    used, out = set(), {}
    for k, opts in res.items():
        fresh = [o for o in opts if tuple(o) not in used]
        out[k] = fresh + [o for o in opts if tuple(o) in used]
        if out[k]:
            used.add(tuple(out[k][0]))
    return out


def parse_scores(raw, keys):
    """Editor puanlari -> {(id, sira): puan}; bozuksa bos."""
    try:
        data = json.loads(raw)
    except ValueError:
        return {}
    out = {}
    for n, key in enumerate(keys, 1):
        v = data.get(str(n)) if isinstance(data, dict) else None
        if isinstance(v, int):
            out[key] = v
    return out


def scored(opts, scores, i):
    """[(puan, secenek)]: editorun puanlamadigi secenek 0 sayilir."""
    return [(scores.get((i, k), 0), o) for k, o in enumerate(opts)]


def choose(pool, n=OPTIONS):
    """Puana gore sirala, JUDGE_MIN altini at; hepsi dusukse en iyisi yine kalir (kapak yazisiz kalmasin)."""
    best = sorted(pool, key=lambda x: -x[0])
    return [o for v, o in best if v >= JUDGE_MIN][:n] or [o for _, o in best[:1]]


def items_block(items):
    out = []
    for it in items:
        head = ''.join('%s: %s. ' % (k, ' '.join(str(it[f]).split()).strip(' .')) for k, f in (('Olay', 'olay'),) if it.get(f))
        out.append('[%s] %s%s%s' % (it['id'], head, 'Konuşma: ' if head else '', ' '.join(str(it.get('text', '')).split())[:TEXT_CHARS]))
    return '\n'.join(out)


def source_of(it, game):
    return ' '.join(str(it.get(k, '')) for k in ('text', 'olay')) + ' ' + game


def drop_unsure(got, sure):
    """Modelin yazarken bocaladigi (buyuk ihtimalle uydurdugu) kelimeyi iceren secenekleri atar."""
    ok = lambda o: all(sure.get(w, 0) >= SURE_MIN for w in re.findall(r'[^\W\d_]+', lower_tr(' '.join(o))))
    return {k: dict(v, opts=[o for o in v['opts'] if ok(o)]) for k, v in got.items()}


def usable(opts, it, game, bad):
    """Bir anin puanlanacak secenekleri: hitap sozunu kisi sanan atilir; olaya dayanan varsa dayanaksizlar da atilir."""
    src = source_of(it, game)
    opts = [o for o in opts if not address_as_person(' '.join(o), it.get('text', ''))]
    ranked = rank(opts, src, bad, n=OPTIONS + 1)
    return [o for o in ranked if grounded(o, src)] or ranked


def write(llm, game, items, bad, seed=0):
    """Yaz + ayri turda puanla. Iyi yazisi cikmayan anlar baska tohumla yeniden yazilir (en fazla ROUNDS tur)."""
    game = game_name(game)
    pools = {it['id']: [] for it in items}
    for rnd in range(ROUNDS):
        todo = [it for it in items if not any(v >= JUDGE_MIN for v, _ in pools[it['id']])]

        def one(i, todo=todo, rnd=rnd):
            part = todo[i:i + BATCH]
            prompt = PROMPT.format(game=game_line(game), address=ADDRESS_NOTE, n=OPTIONS + 1, chars=LINE_MAX * 2 - 4, items=items_block(part))
            raw, sure = llm.chat_words(prompt, TEMP, MAX_TOKENS, write_schema([it['id'] for it in part]), seed=seed + i + rnd * 97, repeat=1.0)
            got = drop_unsure(parse(raw), sure)
            events = {k: v['olay'] for k, v in got.items()}
            cands = {it['id']: usable(got.get(it['id'], {}).get('opts', []), it, game, bad) for it in part}
            if not any(cands.values()):
                return
            judge = JUDGE_PROMPT.format(game=game_line(game), items=judge_block([it['id'] for it in part], cands, events))
            keys = judge_keys([it['id'] for it in part], cands)
            scores = parse_scores(llm.chat(judge, 0.1, MAX_TOKENS, judge_schema(keys), seed=seed, repeat=1.0), keys)
            for k, opts in cands.items():
                pools[k] += scored(opts, scores, k)   # her an tek parcada: ayni anda yazilmaz
        each(llm, one, range(0, len(todo), BATCH))
    return unrepeat({k: choose(v) for k, v in pools.items()})


def progress(**kw):
    sys.stdout.write('PROGRESS ' + json.dumps(kw, ensure_ascii=False) + '\n')   # tek parca: ayni anda yazan isler satiri bolmesin
    sys.stdout.flush()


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
    items = [dict(it, id=str(it['id'])) for it in req.get('items', [])]
    if not items:
        raise RuntimeError('Kapak yazisi icin an yok.')
    from llm import Llm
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
