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
WISH_MAX, TEXT_MAX, EN_MAX = 300, 40, 380

PROMPT = """Bir YouTube oyun videosunun kapağı var. Kapaktaki yazı şu an: "{text}". Kullanıcı kapakta bir değişiklik istiyor; hızlı ve hatalı yazmış olabilir, ne demek istediğini anla.

İstek: "{wish}"

Şu alanları doldur:
- "resim": istek kapağın GÖRÜNTÜSÜNÜ değiştiriyorsa (ışık, hava, gece, patlama, arka plan, eklenen ya da çıkarılan şey) bunu kısa, açık ve düz İNGİLİZCE bir komut olarak yaz, ör. "Add a big orange explosion far in the background and make it night." Yalnızca istenen şeyi yaz, başka şey ekleme. Görüntüyle ilgili istek yoksa boş bırak.
- "yazi": istek kapakta yazan SÖZÜ değiştiriyorsa yeni sözü doğru Türkçeyle yaz (yazım hatasını düzelt). Yoksa boş bırak. Yazıyla ilgili hiçbir şeyi "resim" alanına yazma.
- "yazi_rengi": istek yazının rengini ya da malzemesini değiştiriyorsa en yakınını seç: altin (sarı), celik (gri), ates (turuncu), kan (kırmızı), buz (mavi), klasik (beyaz), neon (pembe, mor), zehir (yeşil). Yoksa "yok".
- "yazi_yeri": istek yazının yerini değiştiriyorsa seç: ust, sol, sag, sol_ust, sag_ust, sol_alt, sag_alt. Yoksa "yok".

Sadece JSON döndür."""

SCHEMA = {
    'type': 'object',
    'properties': {
        'resim': {'type': 'string', 'maxLength': EN_MAX},
        'yazi': {'type': 'string', 'maxLength': TEXT_MAX},
        'yazi_rengi': {'type': 'string', 'enum': ['yok', *FX]},
        'yazi_yeri': {'type': 'string', 'enum': ['yok', *SPOTS]},
    },
    'required': ['resim', 'yazi', 'yazi_rengi', 'yazi_yeri'],
}
# Resme harf cizdiren istek gecmez: yaziyi panel cizer
LETTERS = re.compile(r'\b(?:text|letters?|words?|title|caption|font|logo|writing|subtitle)\b', re.I)


def tidy(raw, wish=''):
    """Model cevabini denetler. Anlasilmayan alan bos kalir."""
    try:
        d = json.loads(raw)
    except (TypeError, ValueError):
        d = {}
    d = d if isinstance(d, dict) else {}
    en = re.sub(r'\s+', ' ', str(d.get('resim') or '')).strip()
    en = ' '.join(s for s in re.split(r'(?<=[.!?])\s+', en) if not LETTERS.search(s))[:EN_MAX]
    words = re.sub(r'\s+', ' ', KEEP_RE.sub(' ', str(d.get('yazi') or ''))).strip()[:TEXT_MAX]
    lines = None
    if words and not has_swear(words):
        got = [upper_tr(x) for x in split_lines(words) if x]
        lines = (got + ['', ''])[:2] if got else None
    fx = d.get('yazi_rengi')
    return {'resim': en, 'yazi': lines, 'fx': fx if fx in FX else '', 'yer': SPOTS.get(d.get('yazi_yeri'), -1)}


def understand(llm, wish, text):
    prompt = PROMPT.format(wish=wish.replace('"', "'")[:WISH_MAX], text=text.replace('"', "'"))
    return tidy(llm.chat(prompt, 0.1, 300, schema=SCHEMA))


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
