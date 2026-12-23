"""Yukleme bilgileri: baslik onerileri, aciklama (kanalin kendi sablonuyla), zaman damgali bolumler, etiketler.

Hepsini yap'in EN SONUNDA, son timeline'in konusmasindan uretilir: bolum zamanlari kesim + basa eklenenlerle birebir.
Yerel model (llama.cpp) yazar; bu dosya kurallari uygular ve denetler:
  - bolumler YouTube kurallarina uyar: ilki 0:00, en az 3, aralari en az MIN_CHAPTER_GAP sn; basina oyun adi eklenmez
  - baslik kanalin kalibina uyar (son basliklardan ogrenilir), seri numarasi varsa siradaki numara konur
  - aciklamanin ilk satiri "Ben <Kanal>! <Oyun>'da/'te ..." diye baslar (kanal bagli degilse "<Oyun>'da/'te ..."),
    suslu degil duz anlatir
    oyunun adi kesin bilinmiyorsa (--game bos) "Bu videoda ..." yazilir; baslik, etiket ve bolumlere hic oyun adi girmez
  - emoji yok, kufur yok; hitap sozu ('kral', 'baba') kisi sayilmaz, konusmada dayanagi olmayan cumle ve bolum atilir
Girdi: --transcript (segs), --titles (son basliklar JSON listesi, istege bagli), --template (sablon metni, istege bagli)
Cikti JSON: {basliklar, aciklama, ilk_satir, bolumler:[{t, ad}], etiketler, hashtagler, bolum_no, sure_sn}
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
from channel_info import saved_titles  # noqa: E402
import text_tools  # noqa: E402 - saf yardimcilar (kanal adi -> isim)
from cover_text import has_swear  # noqa: E402

MIN_CHAPTER_GAP = 25.0      # iki bolum arasi (YouTube en az 10 sn ister; kisa bolum izleyiciye ise yaramaz)
CHAPTER_EVERY = 60.0        # yaklasik dakikada bir bolum (kullanici: 'daha fazla bolum')
MIN_CHAPTERS, MAX_CHAPTERS = 3, 60
CHAPTER_MAX_CHARS = 40
TITLE_MAX = 100
DESC_MAX = 900
DESC_SENTENCES = 5
QUESTION_MAX = 120
TITLE_OPTIONS = 5
TAGS_MAX_CHARS = 480        # YouTube etiket kutusu siniri 500
TEMP = 0.7

DEFAULT_TEMPLATE = """{ACIKLAMA}
-------------------------------------
BÖLÜMLER
-------------------------------------
{BOLUMLER}
-------------------------------------
ETİKETLER
-------------------------------------
{ETIKETLER}"""

EMOJI_RE = re.compile('[\U0001F000-\U0001FAFF\u2600-\u27BF]')
EP_PATTERNS = [
    (re.compile(r'#\s?(\d{1,4})\b'), '#{n}'),
    (re.compile(r'\b(\d{1,4})\s*\.\s*b[öo]l[üu]m\b', re.I), '{n}. Bölüm'),
    (re.compile(r'\bb[öo]l[üu]m\s*(\d{1,4})\b', re.I), 'Bölüm {n}'),
    (re.compile(r'\bep(?:isode)?\.?\s*(\d{1,4})\b', re.I), 'EP {n}'),
    (re.compile(r'\bpart\s*(\d{1,4})\b', re.I), 'Part {n}'),
]
DIGIT_WORDS = {'0': 'sıfır', '1': 'bir', '2': 'iki', '3': 'üç', '4': 'dört', '5': 'beş', '6': 'altı', '7': 'yedi',
               '8': 'sekiz', '9': 'dokuz'}
HARD = set('fstkçşhp')
BACK = set('aıou')
LETTER_SOUNDS = {'a': 'a', 'b': 'be', 'c': 'ce', 'd': 'de', 'e': 'e', 'f': 'fe', 'g': 'ge', 'h': 'he', 'i': 'i', 'j': 'je',
                 'k': 'ke', 'l': 'le', 'm': 'me', 'n': 'ne', 'o': 'o', 'p': 'pe', 'r': 're', 's': 'se', 't': 'te',
                 'u': 'u', 'v': 've', 'y': 'ye', 'z': 'ze', 'q': 'kü', 'w': 've', 'x': 'iks'}


def low_tr(s):
    return str(s or '').replace('İ', 'i').replace('I', 'ı').lower()


def upper_tr(s):
    return str(s or '').replace('i', 'İ').replace('ı', 'I').upper()


def spoken_tail(name):
    """Ekin uyumu icin adin okunusunun sonu: 'GTA 5' -> 'beş', 'PUBG' -> 'ce' (harf harf okunur), 'Minecraft' -> 'minecraft'."""
    w = re.split(r'\s+', str(name or '').strip())[-1] if str(name or '').strip() else ''
    if not w:
        return ''
    if w[-1].isdigit():
        return DIGIT_WORDS[w[-1]]
    letters = re.sub(r'[^A-Za-zÇĞİÖŞÜçğıöşü]', '', w)
    if len(letters) >= 2 and letters.isupper() and not re.search(r'[AEIİOÖUÜ]{1}[^AEIİOÖUÜ]*[AEIİOÖUÜ]', letters):
        return LETTER_SOUNDS.get(low_tr(letters[-1]), low_tr(letters[-1]))  # kisaltma: harf harf
    return low_tr(letters)


def locative(name):
    """Bulunma eki: GTA 5'te, PUBG'de, Minecraft'ta, Project Zomboid'de."""
    tail = spoken_tail(name)
    if not tail:
        return str(name or '')
    vow = [c for c in tail if c in 'aeıioöuü']
    back = bool(vow) and vow[-1] in BACK
    hard = tail[-1] in HARD
    return "%s'%s%s" % (str(name).strip(), 't' if hard else 'd', 'a' if back else 'e')


def mmss(t):
    t = int(max(0, t))
    h, m, s = t // 3600, t % 3600 // 60, t % 60
    return '%d:%02d:%02d' % (h, m, s) if h else '%d:%02d' % (m, s)


def same_game(titles, game):
    """Bu oyunun basliklari. Serinin baska oyunu ('GTA 5' icin 'GTA 4') ayni oyun sayilmaz: numarasi karismasin."""
    ws = low_tr(game).split()
    g = [re.compile(r'(?<!\w)' + re.escape(x)) for x in ws if len(x) >= 2]
    other = [re.compile(r'(?<!\w)%s\s*(?!%s(?!\d))\d' % (re.escape(a), b)) for a, b in zip(ws, ws[1:]) if b.isdigit() and not a.isdigit()]
    return [t for t in titles if g and all(rx.search(low_tr(t)) for rx in g) and not any(rx.search(low_tr(t)) for rx in other)]


def episode_info(titles, game):
    """Son basliklardan seri numarasi kalibi ve siradaki numara (yalnizca ayni oyunun videolari)."""
    same = same_game(titles, game)
    for rx, fmt in EP_PATTERNS:
        nums = [int(m.group(1)) for t in same for m in [rx.search(t)] if m]
        if nums:
            return {'kalip': fmt, 'son': max(nums), 'siradaki': max(nums) + 1, 'ornek': next(t for t in same if rx.search(t))}
    return None


SOURCE_NOISE = {'bolum', 'bölüm', 'ep', 'episode', 'part', 'final', 'son', 'kayit', 'kayıt', 'video', 'mp4', 'mov', 'mkv',
                'obs', 'replay', 'raw', 'gameplay', 'sequence', 'dizi', 'export', 'render', 'montaj', 'edit', 'kayıt', 'record'}


def source_hint(name, game):
    """Kayit dosyasinin adindan bolum numarasi ve seri sozcukleri (ör. 'Warband Native Bolum 1' -> 1, ['native'])."""
    base = re.sub(r'\.[A-Za-z0-9]{2,4}$', '', os.path.basename(name or ''))
    base = re.sub(r'[_\-.]+', ' ', base)
    n = None
    for rx, _ in EP_PATTERNS:
        m = rx.search(base)
        if m:
            n = int(m.group(1))
            base = rx.sub(' ', base, count=1)
            break
    gw = {x for x in re.split(r'[^0-9a-zçğıöşü]+', low_tr(game)) if x}
    gw.add(re.sub(r'[^0-9a-zçğıöşü]+', '', low_tr(game)))  # 'GTA 5' -> 'gta5' de oyun adi sayilir
    words = [w for w in re.split(r'[^0-9a-zçğıöşü]+', low_tr(base))
             if len(w) >= 3 and not w.isdigit() and w not in gw and w not in SOURCE_NOISE]
    return {'n': n, 'words': words}


def series_titles(titles, game, words):
    """Dosya adinda seri sozcugu varsa ayni oyunun BASKA serilerinin basliklarini ayikla (yanlis seri adi/numarasi olmasin)."""
    if not words:
        return titles
    same = set(same_game(titles, game))
    return [t for t in titles if t not in same or all(w in low_tr(t) for w in words)]


def strip_episode(title):
    for rx, _ in EP_PATTERNS:
        title = rx.sub('', title)
    return re.sub(r'\s+', ' ', title).strip(' -|')


def series_title(titles, ep, game):
    """Seri hep ayni basligi kullaniyorsa (ör. 'PUBG HİÇ KOMİK OLMAYAN ANLAR #2', '#1') o baslik + siradaki numara."""
    if not ep:
        return ''
    rx = next(r for r, f in EP_PATTERNS if f == ep['kalip'])
    same = [t for t in same_game(titles, game) if rx.search(t)]
    bases = {low_tr(strip_episode(t)) for t in same}
    if len(same) >= 2 and len(bases) == 1:
        return apply_episode(same[0], ep)
    return ''


def apply_episode(title, ep):
    """Basliga seri numarasini koy (varsa eski numarayi degistir, yoksa sona ekle)."""
    if not ep:
        return title
    tag = ep['kalip'].replace('{n}', str(ep['siradaki']))
    for rx, _ in EP_PATTERNS:
        if rx.search(title):
            return rx.sub(lambda m: tag if '{n}' in ep['kalip'] else m.group(0), title, count=1)
    return (title.rstrip() + ' ' + tag).strip()


SERIES_NOUNS = {'senaryo', 'senaryosu', 'seri', 'serisi', 'hikaye', 'hikâye', 'mod', 'modu', 'oynanış', 'türkçe', 'gameplay', 'series', 'scenario', 'bölüm', 'canlı', 'yayın', 'survival', 'hayatta', 'kalma', 'simulator', 'kariyer', 'career', 'online', 'oyun', 've', 'the', 'ile', 'bir'}


def named_series(titles, game):
    """{baslik: serinin ayirt edici sozcukleri}: ayni oyunun numarali basliklarinda tekrar eden iki sozcukluk ad ('osmanlı senaryosu')
    ya da cogunda gecen tek sozcuk. Olay sozcukleri tek basligin icinde kaldigi icin seri adi sayilmaz."""
    gw = {x for x in re.split(r'[^0-9a-zçğıöşü]+', low_tr(game)) if x}
    words = {t: [w for w in re.split(r'[^0-9a-zçğıöşü]+', low_tr(strip_episode(t))) if len(w) > 1 and w not in gw]
             for t in same_game(titles, game) if any(rx.search(t) for rx, _ in EP_PATTERNS)}
    pairs, single = {}, {}
    for ws in words.values():
        for p in set(zip(ws, ws[1:])):
            pairs[p] = pairs.get(p, 0) + 1
        for w in set(ws):
            single[w] = single.get(w, 0) + 1
    out = {}
    for t, ws in words.items():
        name = {w for p in zip(ws, ws[1:]) if pairs[p] >= 2 for w in p} | {w for w in ws if len(words) >= 3 and single[w] >= 0.6 * len(words)}
        # 'OLAY! | Warband Viking Conquest #3': oyun adiyla ayni parcada duran ek sozcukler de seri adidir
        parts = re.split(r'\s+[-–—|]\s+', strip_episode(t))
        if len(parts) > 1:
            name |= {w for p in parts if same_game([p], game) for w in re.split(r'[^0-9a-zçğıöşü]+', low_tr(p)) if w not in gw}
        name = {w for w in name if w not in SERIES_NOUNS and len(w) >= 4}
        # basligin tamami seri adiysa ('PUBG HİÇ KOMİK OLMAYAN ANLAR #2') ayirt edilecek baska bir sey yok: numara surer
        if name and [w for w in ws if w not in name and w not in SERIES_NOUNS and len(w) >= 4]:
            out[t] = name
    return out


def same_series(titles, game, evidence):
    """(baslikler, atilan seri adi): adi olan bir serinin basliklari, ad bu videoda (konusma, dosya adi, kisinin sozu) hic gecmiyorsa atilir."""
    said = low_tr(evidence)
    drop = {t: n for t, n in named_series(titles, game).items() if not any(w[:max(5, len(w) - 3)] in said for w in n)}
    return [t for t in titles if t not in drop], drop


def next_episode(titles, game, source='', episode=0, evidence=None):
    """(ayni serinin basliklari, bolum bilgisi ya da None). Elle yazilan sayi > dosya adindaki > kanaldan tahmin."""
    if evidence is not None:
        titles, _ = same_series(titles, game, '%s %s' % (evidence, source))
    hint = source_hint(source, game) if source else {'n': None, 'words': []}
    all_ep = episode_info(titles, game)
    # seri ayiklama yalnizca dosya adinda bolum numarasi varsa ('Warband Native Bolum 1'): o zaman ad gercek bir seri adidir;
    # numarasiz adlarda ('montaj son.mp4') sozcukler anlamsiz olabilir, baslik gecmisi korunur
    if hint['n']:
        titles = series_titles(titles, game, hint['words'])
    ep = episode_info(titles, game)
    if hint['n'] and episode <= 0:
        # dosya adindaki numara kanal tahmininden guvenilir (ör. yeni serinin 1. bolumu)
        ep = dict(ep or all_ep or {'kalip': '#{n}'}, siradaki=hint['n'])
    if episode > 0:
        ep = dict(ep or {'kalip': '#{n}'}, siradaki=episode)
    return titles, ep


GAME_SEP = re.compile(r'\s+([-–—|])\s+')
FRONT_IN = re.compile(r"^[^:|!?]{2,40}?['’][dt][ae]n?\b", re.I)     # "GTA 5'TE ...", "Minecraft'ta ..."
FRONT_COLON = re.compile(r'^[^:|!?]{2,40}:\s')                     # "Minecraft: ..."
FRONT_DASH = re.compile(r'^[^:|!?]{2,40}?\s([-–—|])\s')            # "Minecraft | ...": yalnizca ayni ad birden cok baslikta basta ise


def habit(titles):
    """Kanal oyun adini genelde basa mi yaziyor: 'ek' (GTA 5'TE), ':' (Minecraft: ...), '|' gibi bir ayirac ya da '' (sona)."""
    starts = [low_tr(re.split(r'\s[-–—|]\s', t)[0]) for t in titles]
    kinds = []
    for t, s in zip(titles, starts):
        dash = FRONT_DASH.match(t)
        kinds.append('ek' if FRONT_IN.match(t) else dash.group(1) if dash and starts.count(s) > 1 else '' if GAME_SEP.search(t) else ':' if FRONT_COLON.match(t) else None)
    known = [k for k in kinds if k is not None]
    front = [k for k in known if k]
    return max(front, key=front.count) if len(front) * 2 > len(known) else ''


def name_place(titles, game, aliases=(), series=None):
    """Oyun adi basliga nasil yazilir -> (bas, son). Kanalin o oyundaki son basligi izlenir ("GTA 5'TE OLAY", "OLAY! - Mount & Blade: Warband
    Osmanlı Senaryosu"); oyun kanalda yoksa once olay, sonra oyunun TAM adi. series: bu videonun serisine ait basliklar (seri adi yalnizca oradan)."""
    game = str(game or '').strip()
    if not game:
        return '', ''
    seps = [m for t in titles for m in GAME_SEP.findall(t)[-1:]]
    sep = ' %s ' % (max(seps, key=seps.count) if seps else '|')
    for name in [game] + [x for x in aliases if x.strip()]:
        at = re.compile(re.escape(low_tr(name)) + r'(?!\w)')
        for t in titles:
            low = low_tr(t)
            m = at.search(low)
            if not m or len(low) != len(t):
                continue
            if not low[:m.start()].strip(' -|'):
                return t[m.start():m.end()] + re.match(r"(?:['’]\w+)?(?:\s?:|\s[-–—|](?=\s))?", t[m.end():]).group(0).rstrip(), ''
            own = GAME_SEP.findall(t[:m.start()] + 'x')
            tail = strip_episode(t[m.start():]) if t in (titles if series is None else series) else t[m.start():m.end()]
            return '', (' %s ' % own[-1] if own else sep) + tail
    # kanalda ilk kez cekilen oyun: kanalin genel aliskanligi
    way = habit(titles)
    if way:
        name = locative(game)
        return (name[:len(game)] + upper_tr(name[len(game):]) if way == 'ek' and shouts(titles) else name if way == 'ek' else game + (':' if way == ':' else ' ' + way)), ''
    return '', sep + game


def only_event(title, game):
    """Modelin yine de yazdigi oyun adini (tam ya da eksik: 'Mount & Blade: ...') basligin basindan ve sonundan atar."""
    words = set(re.findall(r'\w+', low_tr(game)))
    mine = lambda s: bool(re.findall(r'\w+', s)) and all(w in words for w in re.findall(r'\w+', low_tr(re.sub(r"['’]\w+", '', s))))  # noqa: E731
    full = re.compile(r"^\W*" + re.escape(low_tr(game)) + r"(?:['’]\w+)?\s*[:|–—-]?\s*") if game else None
    m = full.match(low_tr(title)) if full else None
    if m and len(low_tr(title)) == len(title) and title[m.end():].strip():
        title = title[m.end():]
    head = re.match(r'^([^:|]{2,60}?)\s*(?::|\s[-–—|])\s*(?=\S)', title)
    while head and mine(head.group(1)):
        title = title[head.end():]
        head = re.match(r'^([^:|]{2,60}?)\s*(?::|\s[-–—|])\s*(?=\S)', title)
    parts = GAME_SEP.split(title)
    while len(parts) > 2 and mine(parts[-1]):
        parts = parts[:-2]
        title = title[:len(title.rstrip())]
    out = parts[0] + ''.join(' %s %s' % (parts[i], parts[i + 1]) for i in range(1, len(parts) - 1, 2))
    return out.strip()


def full_title(event, game, place, big, ep=None):
    """Olay cumlesi + oyunun tam adi + bolum numarasi. Sigmazsa olay kisalir, oyun adi ve numara hic kesilmez."""
    head, tail = place
    event = only_event(strip_episode(event) if ep else event, game)
    event = shout(event, game) if big else title_case(event, game)
    room = TITLE_MAX - len(head) - len(tail) - (12 if ep else 1)
    return apply_episode((head + ' ' if head else '') + clean_line(event, max(20, room)) + tail, ep)


def shouts(titles):
    """Kanal basliklarini buyuk harfle mi yaziyor (parantez ici sayilmaz)?"""
    main = [re.sub(r'\([^)]*\)', '', t) for t in titles]
    big = [t for t in main if sum(c.isupper() for c in t) > 0.7 * max(1, sum(c.isalpha() for c in t))]
    return bool(main) and len(big) * 2 >= len(main)


def garbled_game(title, game):
    """Model uzun oyun adini bozabiliyor ("Mount & Blade: Warblade: Warband"): adin kelimelerinin cogu var ama ad tam gecmiyor."""
    def words(s):
        return re.findall(r'\w+', low_tr(s))
    want, have = words(game), words(title)
    if len(want) < 3 or ' '.join(want) in ' '.join(have):
        return False
    return sum(w in have for w in want) * 3 >= len(want) * 2


def title_case(title, game):
    """Model oyun adini ve basi kucuk harfle yazabiliyor: ad kendi yazimina doner, baslik ve parantez ici buyuk harfle baslar."""
    if game:
        title = re.sub(re.escape(game), lambda m: game, title, flags=re.I)
    first = lambda m: m.group(1) + upper_tr(m.group(2))  # noqa: E731
    return re.sub(r'(\()([^\W\d_])', first, re.sub(r'^(\W*)([^\W\d_])', first, title))


def shout(title, game):
    """Basligi buyut; parantez ici ve oyun adinin ozgun harfleri korunur (Warband -> WARBAND, Minecraft -> MINECRAFT)."""
    parts = re.split(r'(\([^)]*\))', title)
    out = []
    for p in parts:
        if p.startswith('('):
            out.append(p)
            continue
        chunks = re.split('(%s)' % re.escape(game), p, flags=re.I) if game else [p]
        out.append(''.join(c.upper() if game and c.lower() == game.lower() else upper_tr(c) for c in chunks))
    return ''.join(out)


def clean_line(s, limit):
    """Bosluk/emoji temizligi; sinira sigmazsa kelimenin ortasindan degil, son tam kelimeden keser."""
    s = re.sub(r'[*_`]', '', EMOJI_RE.sub('', str(s or '')))  # model bazen "WAR_BAND" / **kalin** yazar
    s = re.sub(r'\s+', ' ', s).strip().strip('"“”\'')
    if len(s) <= limit:
        return s
    cut = s[:limit + 1].rsplit(' ', 1)[0]
    return (cut if len(cut) >= limit // 2 else s[:limit]).rstrip(' ,.;:-')


def to_sec(z):
    try:
        parts = [int(x) for x in str(z).strip().split(':')]
    except ValueError:
        return None
    sec = 0
    for x in parts:
        sec = sec * 60 + x
    return sec


def pick_chapters(events, duration):
    """Olaylardan bolum zamanlari: komik/dramatik oncelikli, aralari en az MIN_CHAPTER_GAP, ilki 0:00 (Giris)."""
    want = int(max(MIN_CHAPTERS, min(MAX_CHAPTERS, duration / CHAPTER_EVERY)))
    rank = {'komik': 3, 'dramatik': 3, 'aksiyon': 2, 'normal': 1}
    # once her zaman dilimine en ilginc olay (bolumler videoya yayilsin, bir yere yigilmasin), sonra kalanlar
    slot, seen = duration / want, {}
    order = sorted(events, key=lambda e: (-rank.get(e.get('tur'), 1), e['t']))
    for e in order:
        seen.setdefault(int(e['t'] / slot), e)
    first = [e for e in order if seen.get(int(e['t'] / slot)) is e]
    cands = first + [e for e in order if seen.get(int(e['t'] / slot)) is not e]
    chosen = [{'t': 0.0, 'olay': 'Giriş'}]
    for e in cands:
        if len(chosen) >= want:
            break
        if e['t'] < MIN_CHAPTER_GAP or e['t'] > duration - 15:
            continue
        at = max(0.0, e['t'] - 3.0)
        if all(abs(at - c['t']) >= MIN_CHAPTER_GAP for c in chosen):
            chosen.append({'t': at, 'olay': e['olay']})
    return sorted(chosen, key=lambda c: c['t'])


def valid_chapters(ch, duration):
    """YouTube kurallari: ilki 0:00, en az 3 bolum, artan sira, aralari en az 10 sn."""
    if len(ch) < MIN_CHAPTERS or ch[0]['t'] != 0:
        return False
    return all(b['t'] - a['t'] >= 10 for a, b in zip(ch, ch[1:])) and ch[-1]['t'] < duration


def chapter_text(ch):
    return '\n'.join('%s %s' % (mmss(c['t']), c['ad']) for c in ch)


# Videoda gecmese de dogru olan arama sozcukleri
TAG_COMMON = {'türkçe', 'oynanış', 'gameplay', 'komik', 'anlar', 'oyun', 'video', 'bölüm', 'seri', 'serisi', 'oynuyoruz', 've', 'ile', 'en'}


def plain(s):
    """Etiket yazimi: kucuk harf, noktalama yok, '&' -> 'and' ('Mount & Blade: Warband' -> 'mount and blade warband')."""
    s = low_tr(clean_line(s, 60)).replace('&', ' and ').replace("'", ' ').replace('’', ' ')
    return ' '.join(re.sub(r'[^0-9a-zçğıöşüâîû ]+', ' ', s).split())


SHORT_ENDING = re.compile(r'(?:l[ae]r)?[ıiuü]?m?[ıiuü]?z?(?:n?[ıiuü]n?|[yn]?[ae]|n?[dt][ae]n?)?$')


def seen_in(word, evidence):
    """Sozcuk videoda geciyor mu (Turkce ekler icin kok karsilastirilir: 'haydutlar' ~ 'haydut')?"""
    if len(word) == 3:      # 'toz' ~ 'tozları' ama 'kar' ile 'karakter' degil
        return word in evidence or any(e.startswith(word) and SHORT_ENDING.match(e[3:]) for e in evidence)
    root = word[:max(4, len(word) - 3)] if len(word) > 4 else word
    return word in evidence or (len(word) >= 4 and any(e.startswith(root) or (len(e) >= 4 and word.startswith(e)) for e in evidence))


def make_tags(raw, game, aliases, evidence_text, channel, ep=None):
    """Etiketler: once oyunun aranan adlari, sonra yalnizca videoda GERCEKTEN gecen seyler (model 'pvp' gibi uyduruyor), kanal."""
    full, names = plain(game), []
    for n in ([plain(x) for x in aliases] + [full]) if full else []:   # oyun bilinmiyorsa hicbir ad yazilmaz
        if len(n) >= 3 and n not in names:
            names.append(n)
    names = ([full] if full else []) + [n for n in names if n != full][:3]
    short = min((n for n in names if len(n) >= 4), key=len, default=full)
    out = list(names)
    if short:
        out += ['%s türkçe' % short, '%s oynanış' % short, '%s gameplay' % short]
    if ep and short:
        out.append('%s bölüm %d' % (short, ep['siradaki']))
    evidence = set(plain_words(evidence_text))
    game_words = {w for n in names for w in n.split()}
    for t in raw:
        words = [w for w in plain(t).split() if w not in game_words]
        real = [w for w in words if w not in TAG_COMMON]
        if real and len(words) <= 5 and all(seen_in(w, evidence) or w.isdigit() for w in real):
            out.append(' '.join([short] + words) if short and len(words) < 3 else ' '.join(words))
    out.append(plain(text_tools.creator_name(channel)))
    return [t for i, t in enumerate(out) if t and t not in out[:i]]


def make_hashtags(tags, game, aliases):
    """En cok 3 hashtag: oyunun adi, kisa adi, videodaki olay. Yalnizca dogrulanmis etiketlerden (model '#haydutfighting' gibi uyduruyor)."""
    full = plain(game)
    names = [n for n in [full] + [plain(x) for x in aliases] if len(n) >= 3] if full else []
    game_words = {w for n in names for w in n.split()}
    events = [[w for w in t.split() if w not in game_words] for t in tags]
    events = [w for w in events if len(w) == 2 and not any(x in TAG_COMMON or x.isdigit() for x in w)]
    out = [full.replace(' ', ''), min(names, key=len, default='').replace(' ', '')] + [''.join(w) for w in events]
    return ['#' + h for i, h in enumerate(out) if h and h not in out[:i]][:3]


def plain_words(text):
    return re.findall(r'[0-9a-zçğıöşüâîû]+', low_tr(text))


def tag_line(tags):
    """YouTube etiket kutusuna yapistirilacak virgullu satir (sinira sigdigi kadar)."""
    out, n = [], 0
    for t in tags:
        if n + len(t) + 2 > TAGS_MAX_CHARS:
            break
        out.append(t)
        n += len(t) + 2
    return ', '.join(out)


def tag_text(hashtags, tags):
    return (' '.join(hashtags) + '\n' + tag_line(tags)).strip()


def fill_template(tpl, first_line, chapters, tags_block, title=''):
    """Sablonu doldur. {ACIKLAMA} {BOLUMLER} {ETIKETLER} {BASLIK} yer tutuculari; kullanicinin eski '-' tarzi
    sablonunda ilk '-' satiri aciklama, BOLUMLER basligindan sonraki ilk '-' bolumler, ETIKET basligindan sonraki '-' etiketler."""
    tpl = tpl or DEFAULT_TEMPLATE
    if '{' in tpl:
        # tek geciste: baslik/aciklama icinde '{BOLUMLER}' gibi yazi gecse de yeniden degistirilmez
        return text_tools.fill(tpl, {'ACIKLAMA': first_line, 'BOLUMLER': chapters, 'ETIKETLER': tags_block,
                                     'BASLIK': title})
    lines, out, section = tpl.split('\n'), [], 'ilk'
    for ln in lines:
        u = upper_tr(ln)
        if 'BÖLÜM' in u or 'BOLUM' in u:
            section = 'bolum'
        elif 'ETİKET' in u or 'ETIKET' in u:
            section = 'etiket'
        if ln.strip() == '-' or ln.rstrip().endswith(' -'):
            fill = {'ilk': first_line, 'bolum': chapters, 'etiket': tags_block}.get(section)
            if fill is not None:
                if ln.strip() == '-':
                    out.append(fill)
                elif section == 'ilk':
                    out.append(first_line if first_line.startswith(ln.rstrip()[:-2].strip()) else ln.rstrip()[:-1] + first_line)
                else:
                    out.append(ln.rstrip()[:-1] + fill)
                if section == 'ilk':
                    section = 'gecti'
                continue
        out.append(ln)
    return '\n'.join(out)


# ---------- model ----------
META_PROMPT = """Sen Türk oyun YouTube kanalı{CHANNEL} için yükleme bilgileri yazan editörsün. {GAME}
Videoda olanlar (zaman: olay):
{EVENTS}

Kanalın son video başlıkları (anlatım tarzını buradan öğren: ünlem, parantez):
{TITLES}

{COVER}Şunları yaz:
1) "basliklar": {N} farklı başlık. Yalnızca OLAYI yaz: oyunun adını, seri adını ve bölüm numarasını YAZMA (onları biz ekleriz). Kanalın tarzına uy (parantez, ünlem) ama NORMAL yazımla yaz, tamamı büyük harf YAZMA (büyütmeyi biz yapacağız). Gerçek, doğru yazılmış Türkçe kelimeler kullan; çekimli bir fiille biten net bir olay anlat ("köyü yağmaladık", "polisten kaçtık"). "karakter", "oyuncu" deme (biz ya da kişinin adı), "gördük", "izledik" ile bitirme. Videonun EN ilginç olayından yola çık, olmayan şey vaat etme. En fazla 55 karakter.
2) "aciklama": 4-5 KISA cümle (her biri en fazla 14 kelime). Her şeyi sıralama, videonun en önemli 5 olayını seç; her cümlede tek olay olsun, tuş adı yazma. "{FIRST}" diye başla; videoda olanları baştan sona sırasıyla, süssüz ve düz anlat, yalnızca yukarıdaki olaylarda YAZANI söyle: neden, amaç, alet ve ayrıntı ekleme, emin olmadığın olayı atla (abartı, "efsane", "inanılmaz", "bu videoda bulabilirsiniz" yok; beğeni/abone isteme, onu biz ekleriz).
3) "bolumler": aşağıdaki HER zaman için (zamanı aynen yaz) kısa bölüm adı: 2-4 kelime, en fazla 30 harf, bir arkadaşına söyler gibi, tek başına okununca anlaşılan düz başlık (iyi: "Araba Patlıyor", "Son Çatışma", "Taşları Satıyoruz"; kötü: "Görünüm", "Dizilim", "Satış Alışım", "Açı Fırlatma"), tuş adı yok, "analizi", "işlemi", "kontrolü", "planı" gibi rapor sözü ve oyun adı OLMASIN, yazıldığı satırdaki olayı anlatsın, ilk bölüm "Giriş":
{CHAPTERS}
4) "etiketler": 18 arama etiketi. Bu videoyu arayan birinin YouTube'a yazacağı 1-3 kelimelik aramalar; yalnızca yukarıdaki olaylarda GEÇEN kişi, yer, eşya ve olaylardan ("haydut kampı", "kale kuşatması"). Videoda olmayan şey, genel tür adı ("rpg", "pvp") ve oyun adı YAZMA (oyun adını biz ekleriz).
5) "soru": izleyiciye yorumlarda cevaplaması için videodaki en dikkat çekici olayla ilgili TEK kısa soru; "sen" diye seslen, soru işaretiyle bitir (ör. "Sen olsan o kaleye tek başına girer miydin?").
{ADDRESS}
Emoji, küfür, argo YOK. Sadece JSON döndür."""

META_SCHEMA = {
    'type': 'object',
    'properties': {
        'basliklar': {'type': 'array', 'items': {'type': 'string'}},
        'aciklama': {'type': 'string'},
        'soru': {'type': 'string'},
        'bolumler': {'type': 'array', 'items': {'type': 'object', 'properties': {'zaman': {'type': 'string'}, 'ad': {'type': 'string'}},
                                                 'required': ['zaman', 'ad']}},
        'etiketler': {'type': 'array', 'items': {'type': 'string'}},
    },
    'required': ['basliklar', 'aciklama', 'soru', 'bolumler', 'etiketler'],
}


def meta_schema(chosen):
    """Bolumler tam istenen zamanlarda ve sayida: model birini atlayinca adlar baska zamana kaymasin."""
    s = json.loads(json.dumps(META_SCHEMA))
    ch = s['properties']['bolumler']
    ch.update(minItems=len(chosen), maxItems=len(chosen))
    ch['items']['properties']['zaman'] = {'type': 'string', 'enum': [mmss(c['t']) for c in chosen]}
    return s


SPELL_PROMPT = """Aşağıdaki satırlarda yalnızca YAZIM hatalarını düzelt: eksik ya da yanlış harf ("Haydut Saldısı" -> "Haydut Saldırısı"), eksik Türkçe harf ("turkçe" -> "türkçe"), bozuk ek ("Kafa Ok Atışı" -> "Kafaya Ok Atışı"). Kelime değiştirme, anlamı ve büyük/küçük harfi koru; yalnızca DÜZELTTİĞİN satırları döndür, doğru satırları yazma (hepsi doğruysa liste boş). İngilizce kelimelere ve oyun adlarına dokunma.
{LINES}
JSON döndür: {"satirlar":[{"no":1,"metin":"..."}]}"""

SPELL_SCHEMA = {'type': 'object', 'required': ['satirlar'], 'properties': {'satirlar': {'type': 'array', 'items': {
    'type': 'object', 'required': ['no', 'metin'], 'properties': {'no': {'type': 'integer'}, 'metin': {'type': 'string'}}}}}}


def near(a, b):
    """Duzeltme gercekten kucuk bir yazim duzeltmesi mi (ayni kelime sayisi, her kelimede en fazla 3 harf, bas harf ayni)."""
    from text_tools import lev
    x, y = a.split(), b.split()
    fold = lambda w: low_tr(w).translate(str.maketrans('çğıöşü', 'cgiosu'))  # noqa: E731
    return bool(x) and len(x) == len(y) and all(fold(p)[:1] == fold(q)[:1] and lev(low_tr(p), low_tr(q)) <= 3 for p, q in zip(x, y))


def spell_check(llm, raw):
    """Model ciktisindaki baslik, bolum ve etiketlerde yazim denetimi. Cevap bozuksa ya da cok degismisse eski hali kalir."""
    try:
        d = json.loads(raw)
        cells = [(d['basliklar'], i) for i in range(len(d['basliklar']))] + [(c, 'ad') for c in d['bolumler']] \
            + [(d['etiketler'], i) for i in range(len(d['etiketler']))] + [(d, 'soru')] * bool(d.get('soru'))
        lines = '\n'.join('%d) %s' % (n, box[k]) for n, (box, k) in enumerate(cells, 1))
        got = json.loads(llm.chat(text_tools.fill(SPELL_PROMPT, {'LINES': lines}), 0.0, 1800, SPELL_SCHEMA, repeat=1.0))
        for r in got['satirlar']:
            n, new = int(r['no']) - 1, str(r['metin']).strip()
            if 0 <= n < len(cells) and near(str(cells[n][0][cells[n][1]]), new):
                cells[n][0][cells[n][1]] = new
    except (ValueError, KeyError, TypeError, AttributeError):
        return raw
    return json.dumps(d, ensure_ascii=False)


def first_line_start(channel, game):
    """'Ben Coliez! GTA 5'te' ; kanal bagli degilse yalnizca 'GTA 5'te'. Kanal adi 'Ben Coliez!' de gelse cift olmaz.
    Oyun bilinmiyorsa 'Bu videoda'."""
    name = text_tools.creator_name(channel)
    place = locative(game) if game else 'Bu videoda'
    return 'Ben %s! %s' % (name, place) if name else place


VERB_END = re.compile(r'(?:[dt][ıiuü](?:k|m|n|lar|ler)?|yor(?:uz|um|lar)?|m[ıiuü]ş(?:[ıiuü]z)?|[ae]ca[kğ](?:[ıi]z)?|[ae]ce[kğ](?:[ıi]z)?|[ıiuüae]r(?:[ıiuü]z)?|m[ae]z)$')


WEAK_END = re.compile(r'(?:gördük|izledik|inceledik|gözlemledik|fark ettik)$')     # olayi degil seyretmeyi anlatir

ASK_COMMENT = ('Yorumlara yaz.', 'Cevabını yorumlarda bekliyorum.', 'Yorumlarda buluşalım.')
ASK_LIKE = ('Videoyu beğendiysen beğenmeyi unutma, kanala çok destek oluyor.', 'Bir beğeni bırakırsan video daha çok kişiye ulaşır.',
            'Hoşuna gittiyse beğenini esirgeme, devamı için bana güç veriyor.')
ASK_SUB = ('Yeni videoları kaçırmamak için abone olup bildirimleri açabilirsin.', 'Devamı gelecek, abone olursan kaçırmazsın.',
           'Henüz abone değilsen abone ol, sıradaki videoda görüşelim.')


def call_text(question, seed):
    """Aciklamanin sonundaki yorum / begeni / abone istegi: her videoda farkli cumle, soru videodan gelir."""
    n = sum(ord(c) * (i + 1) for i, c in enumerate(seed))
    pick = lambda opts, k: opts[(n // k) % len(opts)]  # noqa: E731
    q = clean_line(question, QUESTION_MAX)
    first = (q + ' ' + pick(ASK_COMMENT, 1)) if q.endswith('?') else 'Videodaki en iyi an sence hangisiydi? ' + pick(ASK_COMMENT, 1)
    return first + '\n' + pick(ASK_LIKE, 3) + ' ' + pick(ASK_SUB, 9)


def title_core(t, game=''):
    """Basligin olay kismi: parantez, bolum numarasi ve oyun adi olmadan."""
    s = re.sub(r'\([^)]*\)|#\s?\d+|[!?.]', ' ', low_tr(t))
    s = re.sub(re.escape(low_tr(game)) + r"['’]?\w*", ' ', s) if game else s
    return ' '.join(s.split())


def rank_titles(tl, game=''):
    """Tam cumle olan (cekimli fiille biten) ve ayni olayi tekrar etmeyen basliklar one gelir."""
    seen, good, rest = set(), [], []
    for t in tl:
        core = title_core(t, game)
        ok = core not in seen and bool(VERB_END.search(core)) and not WEAK_END.search(core)
        seen.add(core)
        (good if ok else rest).append(t)
    return good + rest


SENTENCE_END = re.compile(r'(?<=[.!?])\s+')
DESC_SUPPORT = 0.34         # cumledeki anlamli sozcuklerin en az bu kadari videoda gecmeli
LABEL_SUPPORT = 0.5         # baslik ve bolum adi


def support(text, words):
    """Metindeki anlamli sozcuklerin videoda gecen orani (0..1). words: plain_words kumesi; bossa denetlenemez (1)."""
    ws = [w for w in plain_words(text) if len(w) > 2 and not w.isdigit()]
    return sum(seen_in(w, words) for w in ws) / len(ws) if ws and words else 1.0


def event_titles(titles):
    """Basliklarin yalnizca olay kismi: modele tarz ornegi olur, baska oyunun adi ve seri numarasi ona hic gosterilmez."""
    front, out = habit(titles) in ('-', '–', '—', '|'), []
    for t in map(strip_episode, titles):
        m, parts = FRONT_IN.match(t) or FRONT_COLON.match(t), GAME_SEP.split(t)
        t = t[m.end():] if m else parts[-1 if front else 0] if len(parts) > 2 else t
        if t.strip() and t.strip() not in out:
            out.append(t.strip())
    return out


def other_games(titles):
    """Kanalin basliklarindaki oyun adlari ("GTA 5'TE ...", "... - Warband", "Minecraft: ..."). Oyun bilinmezken model bunlari kopyalayabilir."""
    front, out = habit(titles) in ('-', '–', '—', '|'), set()
    for t in map(strip_episode, titles):
        parts, m = GAME_SEP.split(t), FRONT_IN.match(t)
        name = re.sub(r"['’]\w+$", '', m.group(0)) if m else parts[0 if front else -1] if len(parts) > 2 else t.split(':')[0] if FRONT_COLON.match(t) else ''
        if name.strip():
            out.add(low_tr(name).strip())
    return out


class Guard:
    """Model metninin denetimi: kufur, kisi sanilan hitap sozu, videoda dayanagi olmayan ya da uydurma adli metin gecemez."""

    def __init__(self, game, titles, speech, evidence):
        self.game, self.speech = game, speech
        self.said, self.words = set(plain_words(speech)), set(plain_words(evidence))
        # baska oyunlarin adlarindaki sozcukler; konusmada gercekten gecen sozcuk yasak degildir
        self.names = set() if game else {w.replace('ı', 'i') for n in other_games(titles) for w in plain_words(n)
                                         if len(w) >= 3 and w not in SERIES_NOUNS and not seen_in(w, self.said)}

    def clean(self, text):
        return not has_swear(text) and not (self.speech and text_tools.address_as_person(text, self.speech))

    def invented(self, text, caps=False):
        """Oyun bilinmezken: kanalin baska oyunu ya da konusmada hic gecmeyen ozel ad (kesme isaretli; caps: cumle icinde buyuk harfli de)."""
        if self.game:
            return False
        if any(w.replace('ı', 'i') in self.names for w in plain_words(text)):
            return True
        proper = re.findall(r"([^\W\d_]+)['’]", text) + (re.findall(r"(?<=[^\W\d_] |, )([A-ZÇĞİÖŞÜ][^\W\d_]+)", text) if caps else [])
        return bool(self.said) and any(not any(e.startswith(low_tr(w)[:max(3, len(w) - 2)]) for e in self.said) for w in proper)

    def label(self, text, own=''):
        """Baslik / bolum adi; own: bolumun kendi olayi."""
        return bool(text) and self.clean(text) and support(text, self.words | set(plain_words(own))) >= LABEL_SUPPORT

    def sentence(self, text):
        return self.clean(text) and not self.invented(text, caps=True) and support(text, self.said) >= DESC_SUPPORT


def lower_start(text, speech):
    """'Bu videoda' ardina eklenen cumlenin bas harfi kucuk olur; konusmada cumle icinde de buyuk yazilan ozel ad kalir."""
    w = re.match(r'[^\W\d_]+', text)
    if not w or (len(w.group()) > 1 and w.group().isupper()):
        return text
    word = w.group()    # kucuk harfle de soylenmisse ozel ad degildir (konusma dokumu bazi sozcukleri rastgele buyutuyor)
    if re.search(r'[a-zçğıöşü,] %s\b' % re.escape(word), speech) and not re.search(r'\b%s\b' % re.escape(low_tr(word)), speech):
        return text
    return low_tr(text[0]) + text[1:]


def describe(text, start, game, chosen, guard):
    """Aciklama paragrafi: dayanagi olmayan cumleler atilir; hic cumle kalmazsa videodaki olaylardan kurulur."""
    text = re.sub(r'\s+', ' ', re.sub(r'[*_`]', '', EMOJI_RE.sub('', str(text or '')))).strip().strip('"“”')
    text = re.sub(r'^Ben [^!.?]{1,40}!\s*', '', text)
    text = re.sub(r"^%s(?:['’]\w+)?\s+" % re.escape(game), '', text, flags=re.I) if game and text.startswith(locative(game)) else text
    text = re.sub(r'^(?:bu videoda[,.]?\s+)+', '', text, flags=re.I)
    keep = [s for s in SENTENCE_END.split(text) if len(s.split()) > 1 and low_tr(s).rstrip('.') != 'bu videoda' and guard.sentence(s)]
    keep = keep or [s.rstrip('.!? ') + '.' for s in (c['olay'] for c in chosen[1:]) if guard.clean(s) and not guard.invented(s)][:4]
    keep = keep or ['yaşadıklarımız.']
    out = start + ' ' + clean_line(lower_start(keep[0], guard.speech), DESC_MAX - len(start) - 1)
    for n, s in enumerate(keep[1:], 1):      # sinira sigmayan son cumle yarim yazilmaz
        if len(out) + len(s) + 1 > DESC_MAX or n >= DESC_SENTENCES:
            break
        out += ' ' + s
    return out


def name_chapters(raw_ch, chosen, game, guard):
    """Bolum adlari. Ad kendi zamanindan alinir; uygun degilse olayin kendisi (kisaysa), o da olmazsa bolum hic yazilmaz."""
    by_time = {to_sec(x.get('zaman')): x.get('ad', '') for x in raw_ch}
    times = {int(c['t']) for c in chosen}
    in_order = len(raw_ch) == len(chosen) and not times & (set(by_time) - {0})   # zamanlar hic tutmuyorsa sira esas alinir
    out, used = [], set()
    for i, c in enumerate(chosen):
        got = by_time.get(int(c['t'])) or (raw_ch[i].get('ad', '') if in_order else '')
        options = ['Giriş'] if i == 0 else [clean_line(got, CHAPTER_MAX_CHARS)] + [c['olay'].rstrip('.')] * (len(c['olay']) <= CHAPTER_MAX_CHARS)
        for nm in options:
            if game and low_tr(nm).startswith(low_tr(game)):
                nm = nm[len(game):].strip(' :-') or nm
            if i and (low_tr(nm) in used or guard.invented(nm) or not guard.label(nm, c['olay'])):
                continue
            used.add(low_tr(nm))
            out.append({'t': round(c['t'], 1), 'ad': upper_tr(nm[:1]) + nm[1:]})
            break
    return out


def build(raw, chosen, a, ep, titles, evidence='', every=None, speech=''):
    """Model ciktisini kurallara gore toparla. evidence: konusma + olaylar; speech: yalnizca konusma."""
    try:
        d = json.loads(raw)
    except ValueError:
        d = {}
    d = d if isinstance(d, dict) else {}
    guard = Guard(a.game, every or titles, speech, evidence)
    desc = describe(d.get('aciklama', ''), first_line_start(a.channel, a.game), a.game, chosen, guard)
    ask = str(d.get('soru') or '')
    desc += '\n\n' + call_text(ask if guard.clean(ask) and not guard.invented(ask) else '', desc)
    chapters = name_chapters([x for x in d.get('bolumler') or [] if isinstance(x, dict)], chosen, a.game, guard)
    tl = []
    big = shouts(titles)
    raw = [str(t) for t in d.get('basliklar') or []]
    aliases = [x for x in str(getattr(a, 'aliases', '') or '').split('|') if x.strip()]
    past = {low_tr(only_event(strip_episode(t), a.game)).strip(' !?.') for t in titles}
    place = name_place(every or titles, a.game, aliases, titles)
    raw = [only_event(clean_line(t, TITLE_MAX), a.game) for t in [t for t in raw if not garbled_game(t, a.game)] or raw]
    raw = [t for t in raw if guard.label(t) and not guard.invented(t)]
    raw = raw or [c['olay'].rstrip('.') for c in chosen[1:] if guard.clean(c['olay']) and not guard.invented(c['olay'])]
    for t in rank_titles(raw, a.game):
        if low_tr(t).strip(' !?.') in past:
            continue
        t = full_title(t, a.game, place, big, ep)
        if t and t not in tl and t not in titles:
            tl.append(t)
    tags = make_tags([t for t in map(str, d.get('etiketler') or []) if guard.clean(t)], a.game, aliases, evidence, a.channel, ep)
    fixed = series_title(titles, ep, a.game)
    if fixed:
        tl = [fixed] + [t for t in tl if t != fixed]
    return {'basliklar': tl[:TITLE_OPTIONS], 'ilk_satir': desc, 'bolumler': chapters, 'etiketler': tags,
            'hashtagler': make_hashtags(tags, a.game, aliases)}


def progress(**kw):
    print('PROGRESS ' + json.dumps(kw, ensure_ascii=False), flush=True)


def main():
    import text_tools as st
    import llm as sw
    ap = argparse.ArgumentParser()
    for k in ('transcript', 'out', 'llama', 'model'):
        ap.add_argument('--' + k, required=True)
    ap.add_argument('--game', default='', help='kesin bilinmiyorsa bos')
    ap.add_argument('--channel', default='')
    ap.add_argument('--aliases', default='', help='oyunun kisa adlari, | ile ayrilmis')
    ap.add_argument('--titles', default='')
    ap.add_argument('--template', default='')
    ap.add_argument('--cover', default='')
    ap.add_argument('--source', default='', help='kayit dosyasinin adi (bolum numarasi ve seri ipucu)')
    ap.add_argument('--episode', type=int, default=0, help='elle bolum numarasi (0 = otomatik)')
    ap.add_argument('--gpu-layers', type=int, default=-1)
    a = ap.parse_args()
    a.game = text_tools.game_name(a.game)
    t0 = time.time()
    segs = json.load(open(a.transcript, encoding='utf-8'))['segs']
    duration = max(s.get('e', s['s']) for s in segs)
    titles = saved_titles(a.titles) if a.titles else []
    tpl = open(a.template, encoding='utf-8').read() if a.template and os.path.exists(a.template) else DEFAULT_TEMPLATE
    every, speech = titles, ' '.join(s['t'] for s in segs)
    titles, ep = next_episode(titles, a.game, a.source, a.episode, speech)
    progress(asama='model_yukleniyor')
    llm = sw.Llm(a.llama, a.model, a.gpu_layers)
    try:
        events = sw.extract_events(llm, st.timeline(segs), a.game, '', text_tools.creator_name(a.channel))
        chosen = pick_chapters(events, duration)
        evs = '\n'.join('%s: %s' % (mmss(e['t']), e['olay']) for e in text_tools.key_events(events, 60)) or '-'
        name = text_tools.creator_name(a.channel)
        prompt = text_tools.fill(META_PROMPT, {
            'CHANNEL': (' "%s"' % name) if name else '', 'GAME': text_tools.game_line(a.game), 'ADDRESS': text_tools.ADDRESS_NOTE, 'EVENTS': evs,
            'TITLES': '\n'.join(event_titles(titles)[:15]) or '(yok: sade ve net yaz)',
            'COVER': ('Kapak yazısı: "%s" (başlık bununla aynı olaydan olsun).\n' % a.cover) if a.cover else '',
            'N': TITLE_OPTIONS + 3, 'FIRST': first_line_start(a.channel, a.game),
            'CHAPTERS': '\n'.join('%s (%s)' % (mmss(c['t']), c['olay']) for c in chosen)})
        progress(asama='yaziliyor')
        raw = llm.chat(prompt, TEMP, 1900 + 40 * len(chosen), meta_schema(chosen), repeat=1.0)
        progress(asama='son_okuma')
        evidence = ' '.join([speech] + [e['olay'] for e in events])
        meta = build(spell_check(llm, raw), chosen, a, ep, titles, evidence, every, speech)
    finally:
        llm.close()
    if not valid_chapters(meta['bolumler'], duration):
        meta['bolumler'] = []
    tags_block = tag_text(meta['hashtagler'], meta['etiketler'])
    meta['aciklama'] = fill_template(tpl, meta['ilk_satir'], chapter_text(meta['bolumler']), tags_block,
                                     meta['basliklar'][0] if meta['basliklar'] else '')
    meta.update(bolum_metni=chapter_text(meta['bolumler']), etiket_metni=tag_line(meta['etiketler']), bolum_no=ep, sure_sn=round(time.time() - t0, 1), olaylar=events)
    json.dump(meta, open(a.out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    progress(asama='tamam', sure_sn=meta['sure_sn'])


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        progress(asama='hata', mesaj=str(e)[-600:])
        sys.exit(1)
