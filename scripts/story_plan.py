"""Tam anlatim plani (saf, modelsiz): videonun tamami icin anlatim / an dongusu.

Kurallar (kullanicinin istegi):
  - Oyun sesi hep arkada (kisik). Anlatim sirasinda kullanicinin oyun ici sesi KAPALI.
  - Anlatim durunca gosterilen anlarda (komik/dramatik) oyun ici sesi ACIK, an oldugu gibi izletilir.
  - Sonra anlatim geri gelir, o ana kisa bir espriyle degınir ve devam eder.
  - Denge: anlar hikayeyi bastirmaz; anlatim omurga. Anlatim, ekranda o sirada olan olayi anlatir (senkron).
Cikti bloklari: {"tip": "anlatim"|"an", "t0", "t1", ...}
"""

WORDS_PER_SEC = 2.4
MOMENT_PRE, MOMENT_POST = 2.0, 7.0      # anin olay saniyesinden once/sonra izletilen kisim
MOMENT_GAP = 75.0                       # iki an arasi en az
MOMENTS_PER_MIN = 0.55                  # dakikada ~1 an (denge: anlatim baskin)
MIN_SPAN = 8.0                          # bundan kisa aralik anlatilmaz (sessiz gecilir)
NARR_FILL = 0.62                        # anlatim, araligin bu kadarini doldurur (nefes payi)
MAX_BLOCK_WORDS = 70
SPLIT_SEC = 70.0                        # uzun araliklar bu boyda parcalanir: anlatim videoya yayilir
KIND_RANK = {'komik': 3, 'dramatik': 2, 'aksiyon': 1, 'normal': 0}


def pick_moments(events, duration, intro_end=0.0):
    """Gosterilecek anlar: komik/dramatik oncelikli, birbirinden uzak, videoya yayilmis."""
    want = max(1, int(duration / 60.0 * MOMENTS_PER_MIN))
    cands = sorted((e for e in events if e['tur'] in ('komik', 'dramatik', 'aksiyon') and e['t'] > intro_end + 5),
                   key=lambda e: (-KIND_RANK[e['tur']], e['t']))
    chosen = []
    for e in cands:
        if len(chosen) >= want:
            break
        if all(abs(e['t'] - c['t']) >= MOMENT_GAP for c in chosen):
            chosen.append(e)
    return sorted(chosen, key=lambda e: e['t'])


def snap(t, lines, side):
    """Ani konusma satiri sinirina oturt (cumle ortasindan kesilmesin). lines: [(s, e)]."""
    best = t
    for s, e in lines:
        if side == 'start' and s <= t <= e:
            return s
        if side == 'end' and s <= t <= e:
            return e
    return best


def plan(events, duration, lines=(), intro_end=0.0):
    """Anlatim ve an bloklari, zaman sirali ve ortusmesiz."""
    moments = pick_moments(events, duration, intro_end)
    blocks, cur = [], intro_end
    for m in moments:
        a = max(cur, snap(m['t'] - MOMENT_PRE, lines, 'start'))
        b = min(duration, snap(m['t'] + MOMENT_POST, lines, 'end'))
        if b - a < 3:
            continue
        if a - cur >= MIN_SPAN:
            blocks.extend(narrations(cur, a, events))
        blocks.append({'tip': 'an', 't0': round(a, 2), 't1': round(b, 2), 'olay': m['olay'], 'tur': m['tur']})
        cur = b
    if duration - cur >= MIN_SPAN:
        blocks.extend(narrations(cur, duration, events))
    mark_callbacks(blocks)
    return drop_empty(blocks)


def drop_empty(blocks):
    """Ne olayi ne de onceki ana gondermesi olan anlatim blogu anlatilmaz: o kisimda kaydin kendi sesi duyulur
    (yoksa model 'sakin sakin ilerliyoruz' gibi bos dolgu yaziyordu). Ilk blok her zaman kalir (hikaye girisi)."""
    first = next((i for i, b in enumerate(blocks) if b['tip'] == 'anlatim'), -1)
    return [b for i, b in enumerate(blocks) if b['tip'] != 'anlatim' or i == first or b['olaylar'] or b.get('onceki_an')]


def narrations(a, b, events):
    """Uzun araligi ~SPLIT_SEC parcalara boler; her parca kendi olaylarini kendi aninda anlatir.
    Parcalar arasinda anlatim susar, kaydin kendi sesi (oyun + konusma) duyulur."""
    n = max(1, int(round((b - a) / SPLIT_SEC)))
    step = (b - a) / n
    return [narration(a + i * step, a + (i + 1) * step, events) for i in range(n)]


QUIET_WORDS, WORDS_PER_EVENT = 14, 18   # olay az olan aralik kisa anlatilir (dolgu cumle olmaz), kaydin kendi sesi duyulur


def narration(a, b, events):
    inside = [e for e in events if a <= e['t'] < b]
    room = (b - a) * WORDS_PER_SEC * NARR_FILL
    words = max(6, int(min(MAX_BLOCK_WORDS, room, QUIET_WORDS + WORDS_PER_EVENT * len(inside))))
    return {'tip': 'anlatim', 't0': round(a, 2), 't1': round(b, 2), 'kelime': words, 'olaylar': inside,
            'konusma_sn': round(words / WORDS_PER_SEC, 1)}


def mark_callbacks(blocks):
    """Bir andan hemen sonraki anlatim o ana espriyle degınsin."""
    for i, bl in enumerate(blocks):
        if bl['tip'] == 'anlatim' and i > 0 and blocks[i - 1]['tip'] == 'an':
            bl['onceki_an'] = blocks[i - 1]['olay']


def cta_slots(blocks, mode='az'):
    """Cagri yerleri (anlatim blok indeksleri): baydirmadan ama belli.
    az: basta abone + ortada konuya bagli yorum sorusu | normal: + sonda begeni | kapali: yok.
    devam: giris hikayesi zaten abone istedi; basta cagri yok, ortada yorum, uzun videoda 2/3'te begeni, sonda abone."""
    idx = [i for i, b in enumerate(blocks) if b['tip'] == 'anlatim']
    if mode == 'kapali' or not idx:
        return {}
    if mode == 'devam':
        slots = {}
        if len(idx) >= 3:
            slots[idx[len(idx) // 2]] = 'yorum'
        if len(idx) >= 6:
            slots[idx[len(idx) * 2 // 3 + 1]] = 'begeni'
        if len(idx) >= 2:
            slots[idx[-1]] = 'abone'
        return slots
    slots = {idx[0]: 'abone'}
    if len(idx) >= 3:
        slots[idx[len(idx) // 2]] = 'yorum'
    if mode == 'normal' and len(idx) >= 2:
        slots[idx[-1]] = 'begeni'
    return slots


def coverage(blocks, duration):
    """Anlatim/an orani: dengeyi denetlemek icin (anlatim baskin olmali)."""
    narr = sum(b.get('konusma_sn', b['t1'] - b['t0']) for b in blocks if b['tip'] == 'anlatim')
    mom = sum(b['t1'] - b['t0'] for b in blocks if b['tip'] == 'an')
    return {'anlatim': narr / duration if duration else 0, 'an': mom / duration if duration else 0}
