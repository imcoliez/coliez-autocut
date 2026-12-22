"""Tam anlatim: videonun tamamini kanal sahibinin agzindan hikayelestirir (yerel model, sinirsiz, ucretsiz).

  python story_full.py --transcript <dokum.json> --out <anlatim.json> --llama <llama-server> --model <gguf>
         [--game ..] [--title ..] [--cta az|normal|kapali] [--style uslup.txt] [--events olaylar.json]
         [--intro-end 0] [--creator "Coliez"]

Her anlatim blogu kendi zaman araligindaki olaylari anlatir (ekranda o an ne varsa o anlatilir).
Bloklar arasinda gosterilen anlarda anlatim susar; sonraki blok o ana kisa bir espriyle degınir.
Cikti: {"bloklar":[{tip, t0, t1, metin?, cumleler?}], "olaylar":[..], "denge":{..}, "sure_sn"}
"""
import argparse
import json
import os
import sys
try:
    sys.stdout.reconfigure(encoding='utf-8'); sys.stderr.reconfigure(encoding='utf-8')
except Exception:
    pass
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import story_plan as sp  # noqa: E402
import story_text as st  # noqa: E402
import story_write as sw  # noqa: E402

TRIES = 3
LEN_TOL = 0.4

BLOCK_PROMPT = """{PERSONA} {GAME} videosunu baştan sona hikaye gibi anlatıyorsun; şu an videonun {T0}-{T1} arası ekranda.
VİDEO: {TITLE}
{PREV}
{CALLBACK}
BU ARALIKTA EKRANDA OLANLAR (yalnızca bunları anlat, sırayla):
{EVENTS}

{CTA}
Yaklaşık {WORDS} kelime yaz (az olay varsa kısa tut, boşluğu doldurmak için cümle uydurma). "biz" dili, şimdiki zaman, arkadaşına anlatır gibi.
Günlük konuşma dili: kitap gibi değil, kanal sahibi nasıl konuşuyorsa öyle ("resmen", "bi de", "yani", "derken" gibi doğal sözler arada olabilir).
Cümleler birbirine bağlansın (ve, ama, derken, o sırada); hepsi kesik kesik kısa cümle olmasın, tek cümle en fazla 15 kelime.
{AVOID}
Arada olaya dayanan kısa bir espri ya da benzetme olabilir (her blokta zorunlu değil, abartma).
Selam verme, "merhaba" deme, "bu videoda" diye başlama; hikaye zaten sürüyor, kaldığın yerden devam et.
Olmayan kişi, yer, isim uydurma. Emoji, başlık, tırnak, parantez yok. Yazı dili kelimesi yok (adeta, nitekim, oldukça).
Kanal sahibinin gerçek konuşma tarzından örnekler:
{STYLE}

Yalnızca okunacak metni yaz."""

CTA_TEXT = {
    'abone': 'Bu blokta tek bir doğal cümleyle, sebebini de söyleyerek abone olmalarını iste (baydırmadan ama net).',
    'yorum': 'Bu blokta olaya bağlı tek bir soru sor ve cevabı yorumlara yazmalarını iste.',
    'begeni': 'Bu blokta tek bir doğal cümleyle beğeni iste, kanala desteğini söyle.',
}


def voice_of(creator):
    """Anlatici rolu: kanal bagliysa sahibinin adiyla, degilse isimsiz."""
    name = st.creator_name(creator)
    return ('Sen Türk oyun YouTube içerik üreticisi %s olarak anlatıyorsun.' % name) if name else 'Sen bir Türk oyun YouTube kanalının anlatıcısısın.'


def block_prompt(b, prev_text, a, style, cta, used=()):
    evs = '\n'.join('- %s (%s) %s' % (st.mmss(e['t']), e['tur'], e['olay']) for e in b['olaylar']) or '- (sakin anlar, yol, hazırlık)'
    prev = ('ÖNCEKİ ANLATIMIN SONU: ' + ' '.join(st.sentences(prev_text)[-2:])) if prev_text else 'Bu ilk blok: hikayeye giriş yap.'
    cb = ('Az önce izleyiciye şu an gösterildi: "%s". İlk cümlede o ana kısa, esprili bir gönderme yap, sonra devam et.'
          % b['onceki_an']) if b.get('onceki_an') else ''
    return st.fill(BLOCK_PROMPT, {
        'PERSONA': voice_of(getattr(a, 'creator', '')), 'GAME': a.game, 'T0': st.mmss(b['t0']), 'T1': st.mmss(b['t1']),
        'TITLE': a.title or '-', 'PREV': prev, 'CALLBACK': cb, 'EVENTS': evs,
        'CTA': CTA_TEXT.get(cta, 'Abone, beğeni ya da yorum İSTEME.'), 'WORDS': b['kelime'],
        'STYLE': style, 'AVOID': avoid_line(used)})


# Bos dolgu kaliplari: her blokta tekrar ediyordu (olay yokken model bunlarla dolduruyordu)
FILLER = ('fırtına öncesi', 'fırtınadan önceki', 'yolun tadını', 'gözümüzü dört', 'hazırlık aşaması', 'adım adım',
          'her şey kontrolümüz', 'sakin kalmak', 'etrafı kolaçan', 'yol bizi bekliyor', 'hazırız', 'macera devam')
REPEAT_NGRAM, REPEAT_MAX = 3, 1


def ngrams(text, n=REPEAT_NGRAM):
    ws = st.norm(text).split()
    return {' '.join(ws[i:i + n]) for i in range(len(ws) - n + 1)}


def avoid_line(used):
    """Onceki bloklarda gecen kaliplar: modele 'bunlari kullanma' diye verilir."""
    if not used:
        return 'Boş dolgu cümlesi kurma (ör. "fırtına öncesi sessizlik", "yolun tadını çıkarıyoruz", "hazırlık aşaması kritik").'
    return ('Önceki bölümlerde geçen ifadeleri TEKRARLAMA. Boş dolgu cümlesi kurma (ör. "fırtına öncesi sessizlik", '
            '"yolun tadını çıkarıyoruz", "gözümüzü dört açıyoruz", "hazırlık aşaması kritik").')


def check_block(text, b, source, allowed, cta, used=frozenset()):
    why = []
    low0 = st.norm(text)
    fill = [f for f in FILLER if st.norm(f) in low0]
    if fill:
        why.append('dolgu: ' + ', '.join(fill[:2]))
    rep = ngrams(text) & set(used)
    if len(rep) > REPEAT_MAX:
        why.append('tekrar: ' + ', '.join(sorted(rep)[:2]))
    n, want = len(text.split()), b['kelime']
    if abs(n - want) > max(6, want * LEN_TOL):
        why.append('uzunluk %d/%d' % (n, want))
    if st.EMOJI_RE.search(text) or any(c in text for c in '()[]"“”'):
        why.append('bicim')
    low = st.norm(text)
    if any(w in low for w in st.BOOKISH):
        why.append('yazi dili')
    if 'merhaba' in low or 'hoş geldiniz' in low:
        why.append('selam')
    bad = st.invented_names(text, source, allowed)
    if bad:
        why.append('uydurma isim: ' + ', '.join(bad[:3]))
    n_cta = sum(1 for s in st.sentences(text) if st.CTA_RE.search(s))
    if (cta and n_cta != 1) or (not cta and n_cta):
        why.append('cagri %d' % n_cta)
    if st.copied(st.sentences(text), source):
        why.append('dokumden kopya')
    return why


def write_block(llm, b, prev_text, a, style, cta, source, allowed, seed, used=frozenset()):
    prompt = block_prompt(b, prev_text, a, style, cta, used)
    best = None
    for k in range(TRIES):
        # tekrar cezasi 1.0: Turkcede ekler tekrarlandigi icin ceza kelimeleri bozuyordu ("yinein", "dağınıkgız")
        text = st.clean(llm.chat(prompt, 0.65, 400, seed=seed * 10 + k, repeat=1.0), getattr(a, 'creator', ''))
        why = check_block(text, b, source, allowed, cta, used)
        sc = len(why) * 1000 + abs(len(text.split()) - b['kelime'])
        if best is None or sc < best[0]:
            best = (sc, text, why)
        if not why:
            break
    return best[1], best[2]


def main():
    ap = argparse.ArgumentParser()
    for k in ('transcript', 'out', 'llama', 'model'):
        ap.add_argument('--' + k, required=True)
    ap.add_argument('--game', default='oyun')
    ap.add_argument('--title', default='')
    ap.add_argument('--cta', default='az', choices=['az', 'normal', 'kapali', 'devam'])
    ap.add_argument('--style', default='')
    ap.add_argument('--events', default='')
    ap.add_argument('--intro-end', type=float, default=0.0)
    ap.add_argument('--gpu-layers', type=int, default=-1)
    ap.add_argument('--creator', default='', help='bagli kanalin sahibinin adi; bos = isimsiz')
    a = ap.parse_args()
    a.creator = st.creator_name(a.creator)
    t_start = time.time()
    segs = json.load(open(a.transcript, encoding='utf-8'))['segs']
    duration = max(s.get('e', s['s']) for s in segs)
    lines = [(s['s'], s.get('e', s['s'])) for s in segs]
    source = ' '.join(s.get('t', '') for s in segs) + ' ' + a.game + ' ' + a.title
    allowed = sw.allowed_names(a.creator) + a.game.split() + a.title.split()
    style = sw.load_style(a.style)
    sw.progress(asama='model_yukleniyor')
    llm = sw.Llm(a.llama, a.model, a.gpu_layers)
    try:
        if a.events and os.path.exists(a.events):
            events = json.load(open(a.events, encoding='utf-8'))
        else:
            events = sw.extract_events(llm, st.timeline(segs), a.game, '', a.creator)
        blocks = sp.plan(events, duration, lines, a.intro_end)
        ctas = sp.cta_slots(blocks, a.cta)
        prev, used, todo = '', set(), [i for i, b in enumerate(blocks) if b['tip'] == 'anlatim']
        for n, i in enumerate(todo):
            sw.progress(asama='anlatim', sira=n + 1, toplam=len(todo))
            text, why = write_block(llm, blocks[i], prev, a, style, ctas.get(i), source, allowed, i, frozenset(used))
            used |= ngrams(text)
            sents = st.sentences(text)
            blocks[i].update(metin=text, denetim=why,
                             cumleler=[{'metin': s, 'cagri': bool(st.CTA_RE.search(s))} for s in sents])
            prev = text
    finally:
        llm.close()
    out = {'bloklar': blocks, 'olaylar': events, 'denge': sp.coverage(blocks, duration),
           'sure_sn': round(time.time() - t_start, 1)}
    json.dump(out, open(a.out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    sw.progress(asama='tamam', sure_sn=out['sure_sn'],
                uyari=[i for i, b in enumerate(blocks) if b.get('denetim')])


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        sw.progress(asama='hata', mesaj=str(e)[-600:])
        sys.exit(1)
