"""Hikaye yazdirma icin saf (modelsiz) yardimcilar: zaman cizelgesi, parcalama, denetim.

Model ne yazarsa yazsin, okunmadan once buradaki denetimden gecer:
  - uzunluk hedefe yakin mi, selam cumlesi var mi
  - emoji / madde / sahne notu / yazi dili kelimesi yok mu
  - videoda gecmeyen ozel isim uydurulmus mu (oyun adi ve kanal adi haric)
  - abone/begeni/yorum cagrisi istenen sayida mi (baydirmadan ama belli)
"""
import re

WORDS_PER_SEC = 2.4
LEN_TOL = 0.30
WINDOW_SEC = 15.0
CHUNK_CHARS = 4500   # kucuk parca: model videonun sonunu da atlamadan olay cikarir
NEUTRAL_GREETING = 'Merhabalar, hoş geldiniz.'   # kanal bagli degilse: isimsiz selam
BOOKISH = ('adeta', 'zirvesine', 'nitekim', 'oldukça', 'böylelikle', 'dolayısıyla', 'beceriksizlik',
           'akabinde', 'binaenaleyh', 'mamafih')
CTA_RE = re.compile(r'\b(abone|beğen|begen|yorum|bildirim|zil)', re.I)
EMOJI_RE = re.compile('[\U0001F000-\U0001FAFF\u2600-\u27BF]')
SENT_RE = re.compile(r'(?<=[.!?])\s+')
CLOSING_RE = re.compile(r'(bakal[ıi]m|ba[şs]layal[ıi]m|izleyelim|ge[çc]elim|haz[ıi]rsan[ıi]z|hadi)', re.I)
COPY_OVERLAP = 0.8
CTA_COUNT = {'kapali': (0, 0), 'az': (1, 1), 'normal': (1, 2)}


NAME_MAX = 24
# emoji/simge, tirnak, parantez/koseli/suslu ayraclar: selam cumlesi aynen gececegi icin denetimi bozmasinlar
NAME_DROP_RE = re.compile('[\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\uFE0F\u200D\u20E3'
                          '"“”„«»‘’`´()\\[\\]{}<>]')
NAME_SEP_RE = re.compile(r'\s*[|•·/!?]\s*')     # 'Coliez | Oyun Kanali', 'Ben Coliez! resmi' -> 'Coliez'
BEN_RE = re.compile(r'^(?:ben\s+)+(?=[^\W\d_])', re.I)  # 'Ben Coliez' -> 'Coliez'; 'Ben 10' oldugu gibi


def creator_name(raw):
    """Kanal adindan anlatimda gececek isim: 'Ben Coliez!' -> 'Coliez'. Bos ya da yoksa ''.
    Emoji, tirnak ve ayraclar atilir; en fazla NAME_MAX harf (kelime sinirinda). @kulp ya da link isim sayilmaz."""
    s = NAME_DROP_RE.sub(' ', str(raw or ''))
    s = re.sub(r'\s+', ' ', s).strip()
    if not s or s.startswith('@') or re.search(r'https?:|www\.', s, re.I):
        return ''
    s = next((p for p in NAME_SEP_RE.split(s) if p.strip(" !.,'-")), '')
    s = BEN_RE.sub('', s.strip(" !.,'-")).strip(" !.,'-")
    if s.lower() == 'ben':  # yalnizca 'Ben!': isim yok
        return ''
    if len(s) > NAME_MAX:
        cut = s[:NAME_MAX + 1].rsplit(' ', 1)[0] if ' ' in s[:NAME_MAX + 1] else s[:NAME_MAX]
        s = cut[:NAME_MAX].strip(" !.,'-")
    return s


PLACEHOLDER_RE = re.compile(r'\{([A-Z][A-Z0-9_]*)\}')


def fill(template, values):
    """Istem sablonunu TEK GECISTE doldurur: degerin icindeki '{GAME}' gibi yazilar yeniden degistirilmez.
    values'ta olmayan yer tutucular oldugu gibi kalir."""
    return PLACEHOLDER_RE.sub(lambda m: str(values[m.group(1)]) if m.group(1) in values else m.group(0), template)


def name_count(text, name):
    """Metinde ismin kac kez gectigi: buyuk/kucuk harf duyarsiz, tam kelime ('Ali' 'Ali'nin' sayilir, 'Alim' sayilmaz)."""
    if not name:
        return 0
    rx = re.compile(r"(?<![\wÇĞİÖŞÜçğıöşü])%s(?:'[\wçğıöşü]+)?(?![\wÇĞİÖŞÜçğıöşü])" % re.escape(norm(name)))
    return len(rx.findall(norm(text)))


def greeting(creator=''):
    """Selam cumlesi: isim varsa 'Merhabalar ben X, hoş geldiniz.', yoksa isimsiz."""
    name = creator_name(creator)
    return 'Merhabalar ben %s, hoş geldiniz.' % name if name else NEUTRAL_GREETING


def mmss(t):
    t = int(t)
    return '%d:%02d:%02d' % (t // 3600, t // 60 % 60, t % 60) if t >= 3600 else '%d:%02d' % (t // 60, t % 60)


def parse_mmss(s):
    p = [int(x) for x in s.strip().split(':')]
    v = 0
    for x in p:
        v = v * 60 + x
    return v


def timeline(segs, window=WINDOW_SEC):
    """Kelime zamanli transkripti '[m:ss] metin' satirlarina indirger (model icin kisa ve zamanli)."""
    out, cur, start = [], [], None
    for s in segs:
        t = (s.get('t') or s.get('text') or '').strip()
        if not t:
            continue
        if start is None:
            start = s['s']
        if s['s'] - start >= window and cur:
            out.append((start, ' '.join(cur)))
            cur, start = [], s['s']
        cur.append(t)
    if cur:
        out.append((start, ' '.join(cur)))
    return ['[%s] %s' % (mmss(a), b) for a, b in out]


def chunks(lines, limit=CHUNK_CHARS):
    """Satirlari model baglamina sigacak parcalara boler (satir bolunmez)."""
    out, cur, n = [], [], 0
    for ln in lines:
        if cur and n + len(ln) > limit:
            out.append(cur)
            cur, n = [], 0
        cur.append(ln)
        n += len(ln) + 1
    if cur:
        out.append(cur)
    return out


def sentences(text):
    return [s.strip() for s in SENT_RE.split(text.strip()) if s.strip()]


def proper_nouns(text):
    """Cumle basi olmayan buyuk harfli kelimeler (ozel isim adaylari)."""
    names = set()
    for s in sentences(text):
        ws = re.findall(r"[\wÇĞİÖŞÜçğıöşü']+", s)
        for w in ws[1:]:
            base = w.split("'")[0]
            if base[:1].isupper() and not base.isupper() and len(base) > 2:
                names.add(base)
    return names


def norm(s):
    return s.replace('İ', 'i').replace('I', 'ı').lower()


def invented_names(text, source, allowed=()):
    src = norm(source)
    ok = {norm(a) for a in allowed}
    bad = []
    for n in sorted(proper_nouns(text)):
        k = norm(n)
        if k in ok or k[:max(4, len(k) - 3)] in src:
            continue
        bad.append(n)
    return bad


def _toks(s):
    return [w for w in re.findall(r"[\wçğıöşü]+", norm(s)) if len(w) > 2]


def copied(sents, source, skip=''):
    """Dokumden aynen alinmis (anlatim degil, konusma) cumleler. skip: denetlenmeyecek kalip (selam)."""
    src = set(_toks(source))
    bad = []
    for x in sents:
        t = _toks(x)
        if len(t) >= 5 and not (skip and skip in x) and sum(w in src for w in t) / len(t) >= COPY_OVERLAP:
            # uzun ardisik ortak parca: 5 kelime art arda dokumde geciyor mu
            nsrc = ' ' + ' '.join(_toks(source)) + ' '
            if any(' ' + ' '.join(t[i:i + 5]) + ' ' in nsrc for i in range(len(t) - 4)):
                bad.append(x)
    return bad


def check(text, seconds, source, allowed=(), cta='az', creator=''):
    """(ok, nedenler). Metin okunmadan once bu denetimden gecmeli. creator: selamdaki isim (bos = isimsiz selam)."""
    why = []
    name = creator_name(creator)
    greet = greeting(name)
    words = len(text.split())
    target = seconds * WORDS_PER_SEC
    if abs(words - target) > target * LEN_TOL:
        why.append('uzunluk %d/%d' % (words, target))
    if greet not in text:
        why.append('selam yok')
    elif name and name_count(text.replace(greet, ' ', 1), name) > 0:  # selamdaki disinda isim gecmesin
        why.append('isim tekrari')
    if EMOJI_RE.search(text) or re.search(r'^\s*[-*#\d]+[.)]?\s', text, re.M) or re.search(r'[()\[\]"“”]', text):
        why.append('bicim')
    low = norm(text)
    if any(b in low for b in BOOKISH):
        why.append('yazi dili')
    bad = invented_names(text, source, allowed)
    if bad:
        why.append('uydurma isim: ' + ', '.join(bad[:4]))
    ss = sentences(text)
    gi = next((i for i, x in enumerate(ss) if greet in x), -1)
    if gi == 0 or gi > 4:
        why.append('selam yeri')
    if ss and not CLOSING_RE.search(ss[-1]):
        why.append('kapanis')
    if copied(ss, source, greet):
        why.append('dokumden kopya')
    lo, hi = CTA_COUNT.get(cta, (1, 1))
    n = sum(1 for s in sentences(text) if CTA_RE.search(s))
    if not lo <= n <= hi:
        why.append('cagri %d' % n)
    return not why, why


def score(text, seconds, why):
    """Kucuk daha iyi: once denetim hatasi sayisi, sonra hedef uzunluga uzaklik."""
    return len(why) * 1000 + abs(len(text.split()) - seconds * WORDS_PER_SEC)


def clean(text, creator=''):
    text = re.sub(r'<think>.*?</think>', '', text, flags=re.S)
    text = re.sub(r'\s+', ' ', text.replace('*', '')).strip()
    name = creator_name(creator)
    lead = ('Ben %s!?|' % re.escape(name)) if name else ''
    text = re.sub(r'^(%sMerhaba!?)\s+(?=\S)' % lead, '', text.strip('"“” '))
    return text


def cta_flags(text):
    """Her cumle icin abone paneli tetiklensin mi (cagri cumlesi)."""
    return [bool(CTA_RE.search(s)) for s in sentences(text)]


KIND_WEIGHT = {'komik': 3, 'dramatik': 3, 'aksiyon': 2, 'normal': 1}


def key_events(events, n=10):
    """Girise girecek olaylar: videonun tamamina yayilmis, komik/dramatik agirlikli, zaman sirali."""
    if len(events) <= n:
        return list(events)
    end = max(e['t'] for e in events) + 1
    bins = [[] for _ in range(n)]
    for e in events:
        bins[min(n - 1, int(e['t'] * n / end))].append(e)
    picked = [max(b, key=lambda e: KIND_WEIGHT.get(e['tur'], 1)) for b in bins if b]
    rest = sorted((e for e in events if e not in picked), key=lambda e: -KIND_WEIGHT.get(e['tur'], 1))
    picked += rest[:n - len(picked)]
    return sorted(picked, key=lambda e: e['t'])
