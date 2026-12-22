"""Seslendirme icin metin hazirlama (Turkce).

Saf Python: model/torch gerektirmez, testleri hizlidir.
- Sayilari yaziya cevirir ("100 saat" -> "yuz saat", "2. bolum" -> "ikinci bolum")
- Okunus sozlugu uygular (yazilis -> okunus, kullanici duzenler)
- Uzun metni okunabilir cumlelere boler
- Okunus karsilastirmasi icin fonetik bicim ve duzenleme uzakligi
"""
import os
import re

TR_LOWER = str.maketrans({'I': 'ı', 'İ': 'i'})
# Okunusa gore karsilastirma: yazim farklarini (k/g/c, s/z, y) saymaz
PHON = str.maketrans({'c': 'k', 'g': 'k', 'q': 'k', 'ç': 'c', 'ş': 's', 'z': 's', 'ğ': '', 'ı': 'i', 'y': 'i',
                      'w': 'v', 'x': 'ks', 'ö': 'o', 'ü': 'u', 'j': 'c', 'h': ''})

DEFAULT_LEX = {}   # herkes icin gecerli okunuslar (kisiye ozel olanlar profilin 'lexicon'unda)
# Kanal sahibinin adina ozel okunus: yalnizca bagli kanalin sahibi bu adsa uygulanir. Ad panelden
# COLIEZ_CREATOR ortam degiskeniyle gelir (bagli kanalin adi, 'Ben Coliez!' -> 'Coliez').
CREATOR_LEX = {'coliez': {'Coliez': 'Koliyez'}}

ONES = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz']
TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan']
BIG = [(10 ** 12, 'trilyon'), (10 ** 9, 'milyar'), (10 ** 6, 'milyon'), (1000, 'bin')]
# Sira sayisi ekleri: son kelimenin son unlusune gore
ORD_SUFFIX = {'bir': 'birinci', 'iki': 'ikinci', 'üç': 'üçüncü', 'dört': 'dördüncü', 'beş': 'beşinci',
              'altı': 'altıncı', 'yedi': 'yedinci', 'sekiz': 'sekizinci', 'dokuz': 'dokuzuncu', 'on': 'onuncu',
              'yirmi': 'yirminci', 'otuz': 'otuzuncu', 'kırk': 'kırkıncı', 'elli': 'ellinci',
              'altmış': 'altmışıncı', 'yetmiş': 'yetmişinci', 'seksen': 'sekseninci', 'doksan': 'doksanıncı',
              'yüz': 'yüzüncü', 'bin': 'bininci', 'milyon': 'milyonuncu', 'milyar': 'milyarıncı', 'sıfır': 'sıfırıncı'}
MAX_NUMBER = 10 ** 15


def lower_tr(s):
    return s.translate(TR_LOWER).lower()


def _under_thousand(n):
    h, r = divmod(n, 100)
    t, o = divmod(r, 10)
    out = []
    if h:
        out.append('yüz' if h == 1 else ONES[h] + ' yüz')
    if t:
        out.append(TENS[t])
    if o:
        out.append(ONES[o])
    return ' '.join(out)


def number_words(n):
    """Tam sayiyi Turkce okunusa cevirir (0 <= n < 10^15)."""
    if n < 0 or n >= MAX_NUMBER:
        raise ValueError('sayi aralik disi: %r' % n)
    if n == 0:
        return 'sıfır'
    out = []
    for val, name in BIG:
        q, n = divmod(n, val)
        if q:
            out.append(name if (q == 1 and val == 1000) else _under_thousand(q) + ' ' + name)
    if n:
        out.append(_under_thousand(n))
    return ' '.join(out)


def ordinal_words(n):
    words = number_words(n).split()
    words[-1] = ORD_SUFFIX[words[-1]]
    return ' '.join(words)


def _num_repl(m):
    raw, dot, space, nxt = m.group(1), m.group(2) or '', m.group(3) or '', m.group(4) or ''
    digits = raw.replace('.', '')
    if len(digits) > 15:
        return m.group(0)
    n = int(digits)
    # "2. bolum" sira sayisidir; "Puan 10. Sonra" ise cumle sonu (buyuk harf gelir)
    if dot and nxt and (nxt[0].islower() or (len(nxt) > 1 and nxt.isupper())):
        return ordinal_words(n) + space + nxt
    return number_words(n) + dot + space + nxt


def expand_numbers(text):
    """Metindeki sayilari yaziya cevirir. "1.500" binlik ayraclidir; "3,5" -> "uc virgul bes"."""
    text = re.sub(r'(\d+),(\d+)', lambda m: number_words(int(m.group(1))) + ' virgül ' +
                  number_words(int(m.group(2))), text)
    text = re.sub(r'%\s*(\d+)', lambda m: 'yüzde ' + number_words(int(m.group(1))), text)
    text = re.sub(r"(\d{1,3}(?:\.\d{3})+|\d+)(\.)?(\s+)?(\w+)?", _num_repl, text)
    return text


def apply_lexicon(text, lex):
    """Okunus sozlugu: kelime siniriyla, buyuk/kucuk harfe duyarsiz; ekler korunur (Coliez'in)."""
    for written, spoken in lex.items():
        text = re.sub(r'(?<!\w)%s(?=\W|$)' % re.escape(written), spoken, text, flags=re.IGNORECASE)
    return text


# Gunluk konusma agzi: 'geliyor' degil 'geliyo' (kullanici boyle konusur; kitabi okuma yapay durur).
YOR_RE = re.compile(r'(?<=[ıiuüIİUÜ]yo)r(um|uz|sunuz|sun|lar|du[mkn]?|dunuz|muş|ken)?\b', re.IGNORECASE)
YOR_SPOKEN = {'um': 'm', 'uz': 'z', 'sun': 'n', 'sunuz': 'nuz'}


def colloquial(text):
    """geliyor->geliyo, geliyorum->geliyom, geliyoruz->geliyoz, geliyorsun->geliyon, geliyordu->geliyodu."""
    def rep(m):
        suf = m.group(1) or ''
        return YOR_SPOKEN.get(suf.lower(), suf)
    return YOR_RE.sub(rep, text)


# Gelecek zaman gunluk agizda kisalir: yapacagiz -> yapicaz, gidecegim -> gidicem. Yalnizca KARSILASTIRMADA
# kullanilir (yazi oldugu gibi okunur); ASR kitabi yazsa da agiz okunusu dogru sayilir.
FUT_SPOKEN = [('yacağız', 'ycaz'), ('yeceğiz', 'ycez'), ('yacağım', 'ycam'), ('yeceğim', 'ycem'),
              ('acağız', 'ıcaz'), ('eceğiz', 'icez'), ('acağım', 'ıcam'), ('eceğim', 'icem')]


def spoken_form(text):
    t = colloquial(lower_tr(text))
    for a, b in FUT_SPOKEN:
        t = t.replace(a, b)
    return t


def standard_forms(word):
    """Agizdaki bir kelimenin yazidaki olasi halleri (kisinin videolarinda aramak icin): yapicaz -> yapacagiz."""
    w = lower_tr(word)
    out = [w]
    for a, b in FUT_SPOKEN:
        if w.endswith(b):
            out.append(w[:-len(b)] + a)
    m = re.match(r'^(.*[ıiuü]yo)(m|z|n|nuz)?$', w)
    if m:
        out.append(m.group(1) + 'r' + {'m': 'um', 'z': 'uz', 'n': 'sun', 'nuz': 'sunuz'}.get(m.group(2) or '', ''))
    return list(dict.fromkeys(out))


def creator_lex(creator=None):
    """Kanal sahibinin adinin okunusu ({} = yok). creator verilmezse COLIEZ_CREATOR ortam degiskeni."""
    name = os.environ.get('COLIEZ_CREATOR', '') if creator is None else str(creator or '')
    name = re.sub(r'^ben\s+', '', re.sub(r'\s+', ' ', name).strip(), flags=re.IGNORECASE).strip(' !.,')
    return dict(CREATOR_LEX.get(lower_tr(name), {}))


def prepare(text, lex=None, spoken=True, creator=None):
    """Bir cumleyi seslendirmeye hazirlar. creator: bagli kanalin sahibi (None = COLIEZ_CREATOR)."""
    t = re.sub(r'\s+', ' ', text).strip()
    t = apply_lexicon(t, {**DEFAULT_LEX, **creator_lex(creator), **(lex or {})})
    t = expand_numbers(t)
    if spoken:
        t = colloquial(t)
    t = t.replace('"', '').replace('“', '').replace('”', '')
    if t and t[-1] not in '.!?':
        t += '.'
    return t


def split_sentences(text, max_chars=180):
    """Uzun metni cumlelere boler; cok uzun cumleyi virgulden ikiye ayirir."""
    text = re.sub(r'\s+', ' ', text).strip()
    if not text:
        return []
    parts = re.split(r'(?<=[.!?…])\s+(?=[A-ZÇĞİÖŞÜ0-9"“])', text)
    out = []
    for p in parts:
        p = p.strip()
        while len(p) > max_chars:
            cut = p.rfind(',', 0, max_chars)
            if cut < max_chars // 3:
                cut = p.rfind(' ', 0, max_chars)
            if cut <= 0:
                break
            out.append(p[:cut].strip(' ,') + ',')
            p = p[cut + 1:].strip()
        if p:
            out.append(p)
    return out


def norm_words(s):
    return re.sub(r"[^a-zçğıöşü0-9 ]", ' ', lower_tr(s)).split()


def phon(s):
    return re.sub(r'(.)\1+', r'\1', ''.join(norm_words(s)).translate(PHON))


def lev(a, b):
    d = list(range(len(b) + 1))
    for i in range(1, len(a) + 1):
        prev, d[0] = d[0], i
        for j in range(1, len(b) + 1):
            cur = min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] != b[j - 1]))
            prev, d[j] = d[j], cur
    return d[len(b)]


def phon_err(ref, hyp):
    a, b = phon(spoken_form(ref)), phon(spoken_form(hyp))   # ASR 'geliyor'/'yapacagiz' yazsa da agiz okunusu dogru sayilir
    return lev(a, b) / max(1, len(a))


def wrong_words(ref, hyp):
    """Yanlis okunan kelimeler: ASR ciktisinda okunusu yakin karsiligi olmayan yazi kelimeleri."""
    heard = [phon(spoken_form(w)) for w in norm_words(hyp)]
    bad = []
    for w in norm_words(ref):
        k = phon(spoken_form(w))
        if len(k) >= 3 and not any(lev(k, h) <= len(k) // 4 for h in heard):
            bad.append(w)
    return bad


def letter_count(s):
    return len(''.join(norm_words(s)))
