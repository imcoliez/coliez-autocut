"""Kapak istegi: kullanicinin panele duzensiz Turkceyle yazdigi istegi anlar ("arkada patlama olsun gece yap yaziyi kirmizi yap").

Yerel yazi modeli istegi parcalara ayirir; resmi scripts/paint.py degistirir, yaziyi her zaman panel gercek yazi tipiyle cizer.
Cikti JSON: {"resim": "Ingilizce tarif ya da bos", "yazi": ["SATIR 1", "SATIR 2"] | null, "fx": "" | altin..., "yer": -1 | 0..6}
"""
import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cover_text import KEEP_RE, has_swear, split_lines, upper_tr  # noqa: E402

FX = ('altin', 'celik', 'ates', 'kan', 'buz', 'klasik', 'neon', 'zehir')
SPOTS = {'ust': 0, 'sol': 1, 'sag': 2, 'sol_ust': 3, 'sag_ust': 4, 'sol_alt': 5, 'sag_alt': 6}
WISH_MAX, TEXT_MAX, EN_MAX = 300, 60, 380

PROMPT = """Bir YouTube oyun videosunun kapağı var. Kapaktaki yazı şu an: "{text}". Kullanıcı kapakta bir değişiklik istiyor; hızlı ve hatalı yazmış olabilir, ne demek istediğini anla.

İstek: "{wish}"

Şu alanları doldur:
- "resim": istek kapağın GÖRÜNTÜSÜNÜ değiştiriyorsa (ışık, hava, gece, patlama, arka plan, eklenen ya da çıkarılan şey) bunu kısa, açık ve düz İNGİLİZCE bir komut olarak yaz, ör. "Add a big orange explosion far in the background and make it night." Yalnızca istenen şeyi yaz, başka şey ekleme. Görüntüyle ilgili istek yoksa boş bırak. Kapaktaki yazı ve oyun logosu görüntü sayılmaz, onları burada hiç anma.
- "yeni_soz": kullanıcı kapakta BAŞKA BİR SÖZ yazmasını istiyor ve o sözü söylüyorsa "var", yoksa "yok". Yalnızca görüntüyü ya da yazının rengini, yerini, boyunu değiştiren istekte "yok".
- "yazi": "yeni_soz" "var" ise kapakta yazacak yeni sözün tamamı, doğru Türkçeyle (yazım hatasını ve eksik Türkçe harfleri düzelt, sözcükleri değiştirme). "yok" ise boş bırak.
- "yazi_rengi": istek YAZININ rengini ya da malzemesini değiştiriyorsa en yakınını seç (gökyüzünün, ışığın ya da bir eşyanın rengi yazı rengi değildir): altin (sarı), celik (gri, gümüş), ates (turuncu), kan (kırmızı), buz (mavi), klasik (beyaz), neon (pembe, mor), zehir (yeşil). Yoksa "yok".
- "yazi_yeri": istek YAZININ yerini değiştiriyorsa seç (logonun ya da bir eşyanın yeri yazı yeri değildir): ust, sol, sag, sol_ust, sag_ust, sol_alt, sag_alt. Yoksa "yok".

Sadece JSON döndür."""

SCHEMA = {
    'type': 'object',
    'properties': {
        'resim': {'type': 'string', 'maxLength': EN_MAX},
        'yeni_soz': {'type': 'string', 'enum': ['yok', 'var']},
        'yazi': {'type': 'string', 'maxLength': TEXT_MAX},
        'yazi_rengi': {'type': 'string', 'enum': ['yok', *FX]},
        'yazi_yeri': {'type': 'string', 'enum': ['yok', *SPOTS]},
    },
    'required': ['resim', 'yeni_soz', 'yazi', 'yazi_rengi', 'yazi_yeri'],
}
# Resme harf cizdiren istek gecmez: yaziyi panel cizer
LETTERS = re.compile(r'\b(?:texts?|letters?|lettering|words?|titles?|captions?|subtitles?|fonts?|typography|logos?|slogans?|inscriptions?|writ(?:e|es|ing|ings|ten)|say(?:s|ing)|reads|yaz[ıi]\w*)\b', re.I)
VERBS = 'add|apply|blur|brighten|change|color|colour|cover|create|darken|delete|erase|fill|give|have|increase|keep|let|light|lower|make|move|place|put|raise|reduce|remove|replace|set|show|surround|turn|write'
CLAUSE = re.compile(r'(?:\s*[,;]\s*(?:and\s+|then\s+)*|\s+(?:and|then)\s+)(?=(?:%s)\b)' % VERBS, re.I)
NOTHING = ('YOK', 'BOŞ', 'AYNI')


def no_letters(en):
    """Harf cizdiren emirleri atar, ayni cumledeki oteki emirler kalir ("make the text red and add smoke" -> "Add smoke.")."""
    out = []
    for s in re.split(r'(?<=[.!?])\s+', en):
        if LETTERS.search(s):
            s = ', '.join(c for c in CLAUSE.split(s) if not LETTERS.search(c)).strip(' ,')
            s = s[:1].upper() + s[1:] + ('' if not s or s[-1] in '.!?' else '.')
        if s:
            out.append(s)
    return ' '.join(out)


def cut(s, n):
    """En cok n harf; kelime ortasindan bolunmez."""
    return s if len(s) <= n else s[:n + 1].rsplit(' ', 1)[0][:n]


def new_words(value, wish, text):
    """Kapagin yeni yazisi (buyuk harf) ya da ''. Modelin "yok" demesi ve eski yaziyi tekrarlamasi degisiklik sayilmaz."""
    words = re.sub(r'\s+', ' ', KEEP_RE.sub(' ', value)).strip(" '-")
    up = upper_tr(cut(words, TEXT_MAX))
    if not re.search(r'\w', up) or has_swear(words) or up == upper_tr(re.sub(r'\s+', ' ', text)).strip():
        return ''
    return '' if up in NOTHING and up not in upper_tr(wish).split() else up


def tidy(raw, wish='', text=''):
    """Model cevabini denetler. Anlasilmayan alan bos kalir."""
    try:
        d = json.loads(raw)
    except (TypeError, ValueError):
        d = {}
    d = {k: v for k, v in d.items() if isinstance(v, str)} if isinstance(d, dict) else {}
    en = cut(no_letters(re.sub(r'\s+', ' ', d.get('resim', '')).strip()), EN_MAX)
    words = '' if d.get('yeni_soz') == 'yok' else new_words(d.get('yazi', ''), wish, text)
    fx = d.get('yazi_rengi')
    return {'resim': en, 'yazi': split_lines(words) if words else None, 'fx': fx if fx in FX else '', 'yer': SPOTS.get(d.get('yazi_yeri'), -1)}


def understand(llm, wish, text):
    prompt = PROMPT.format(wish=wish.replace('"', "'")[:WISH_MAX], text=text.replace('"', "'"))
    return tidy(llm.chat(prompt, 0.1, 300, schema=SCHEMA), wish, text)


def main():
    from llm import Llm, progress
    ap = argparse.ArgumentParser()
    for k in ('--input', '--out', '--llama', '--model'):
        ap.add_argument(k, required=True)
    a = ap.parse_args()
    with open(a.input, encoding='utf-8') as f:
        job = json.load(f)
    wish = re.sub(r'\s+', ' ', str(job.get('wish') or '')).strip()
    if not wish:
        progress(asama='hata', mesaj='İstek boş.')
        sys.exit(1)
    progress(asama='model_yukleniyor')
    llm = Llm(a.llama, a.model)
    try:
        res = understand(llm, wish, str(job.get('text') or ''))
    finally:
        llm.close()
    with open(a.out, 'w', encoding='utf-8') as f:
        json.dump(res, f, ensure_ascii=False)
    progress(asama='tamam')


if __name__ == '__main__':
    main()
