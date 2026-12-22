"""Yukleme bilgileri: baslik onerileri, aciklama (kanalin kendi sablonuyla), zaman damgali bolumler, etiketler.

Hepsini yap'in EN SONUNDA, son timeline'in konusmasindan uretilir: bolum zamanlari kesim + basa eklenenlerle birebir.
Yerel model (llama.cpp) yazar; bu dosya kurallari uygular ve denetler:
  - bolumler YouTube kurallarina uyar: ilki 0:00, en az 3, aralari en az MIN_CHAPTER_GAP sn; basina oyun adi eklenmez
  - baslik kanalin kalibina uyar (son basliklardan ogrenilir), seri numarasi varsa siradaki numara konur
  - aciklamanin ilk satiri "Ben <Kanal>! <Oyun>'da/'te ..." diye baslar (kanal bagli degilse "<Oyun>'da/'te ..."),
    suslu degil duz anlatir
  - emoji yok, kufur yok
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
import story_text  # noqa: E402 - saf yardimcilar (kanal adi -> isim)

MIN_CHAPTER_GAP = 60.0      # iki bolum arasi (YouTube en az 10 sn ister; kisa bolum izleyiciye ise yaramaz)
CHAPTER_EVERY = 210.0       # yaklasik her 3.5 dakikada bir bolum
MIN_CHAPTERS, MAX_CHAPTERS = 3, 20
CHAPTER_MAX_CHARS = 40
TITLE_MAX = 100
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
    g = [x for x in low_tr(game).split() if len(x) >= 2]
    return [t for t in titles if g and all(x in low_tr(t) for x in g)]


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


def clean_line(s, limit):
    """Bosluk/emoji temizligi; sinira sigmazsa kelimenin ortasindan degil, son tam kelimeden keser."""
    s = EMOJI_RE.sub('', str(s or ''))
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
    cands = sorted(events, key=lambda e: (-rank.get(e.get('tur'), 1), e['t']))
    chosen = [{'t': 0.0, 'olay': 'Giriş'}]
    for e in cands:
        if len(chosen) >= want:
            break
        if e['t'] < MIN_CHAPTER_GAP or e['t'] > duration - 15:
            continue
        if all(abs(e['t'] - c['t']) >= MIN_CHAPTER_GAP for c in chosen):
            chosen.append({'t': max(0.0, e['t'] - 3.0), 'olay': e['olay']})
    return sorted(chosen, key=lambda c: c['t'])


def valid_chapters(ch, duration):
    """YouTube kurallari: ilki 0:00, en az 3 bolum, artan sira, aralari en az 10 sn."""
    if len(ch) < MIN_CHAPTERS or ch[0]['t'] != 0:
        return False
    return all(b['t'] - a['t'] >= 10 for a, b in zip(ch, ch[1:])) and ch[-1]['t'] < duration


def chapter_text(ch):
    return '\n'.join('%s %s' % (mmss(c['t']), c['ad']) for c in ch)


def tag_text(hashtags, tags):
    out, n = [], 0
    for t in tags:
        if n + len(t) + 2 > TAGS_MAX_CHARS:
            break
        out.append(t)
        n += len(t) + 2
    return (' '.join(hashtags) + '\n' + ', '.join(out)).strip()


def fill_template(tpl, first_line, chapters, tags_block, title=''):
    """Sablonu doldur. {ACIKLAMA} {BOLUMLER} {ETIKETLER} {BASLIK} yer tutuculari; kullanicinin eski '-' tarzi
    sablonunda ilk '-' satiri aciklama, BOLUMLER basligindan sonraki ilk '-' bolumler, ETIKET basligindan sonraki '-' etiketler."""
    tpl = tpl or DEFAULT_TEMPLATE
    if '{' in tpl:
        # tek geciste: baslik/aciklama icinde '{BOLUMLER}' gibi yazi gecse de yeniden degistirilmez
        return story_text.fill(tpl, {'ACIKLAMA': first_line, 'BOLUMLER': chapters, 'ETIKETLER': tags_block,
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
META_PROMPT = """Sen Türk oyun YouTube kanalı{CHANNEL} için yükleme bilgileri yazan editörsün. Oyun: {GAME}.
Videoda olanlar (zaman: olay):
{EVENTS}

Kanalın son video başlıkları (kalıbı buradan öğren: büyük harf kullanımı, oyun adının yeri, parantez, ünlem):
{TITLES}

{COVER}Şunları yaz:
1) "basliklar": {N} farklı başlık. Kanalın kalıbına birebir uy. Videonun EN ilginç olayından yola çık, olmayan şey vaat etme. En fazla 90 karakter.{EPISODE}
2) "aciklama": tek-iki cümle. "{FIRST}" diye başla ve videoda olanı süssüz, düz anlat (abartı, "efsane", "inanılmaz" yok).
3) "bolumler": aşağıdaki HER zaman için (zamanı aynen yaz) kısa bölüm adı: 2-4 kelime, en fazla 30 harf, isim gibi düz başlık (ör. "Araba Patlıyor", "Son Çatışma"), cümle değil, başında oyun adı OLMASIN, ilk bölüm "Giriş":
{CHAPTERS}
4) "etiketler": 12-18 arama etiketi (küçük harf, oyun adı, olaylar, tür; kanal adı da olsun).
5) "hashtagler": 3 hashtag (# ile, boşluksuz).
Emoji, küfür, argo YOK. Sadece JSON döndür."""

META_SCHEMA = {
    'type': 'object',
    'properties': {
        'basliklar': {'type': 'array', 'items': {'type': 'string'}},
        'aciklama': {'type': 'string'},
        'bolumler': {'type': 'array', 'items': {'type': 'object', 'properties': {'zaman': {'type': 'string'}, 'ad': {'type': 'string'}},
                                                 'required': ['zaman', 'ad']}},
        'etiketler': {'type': 'array', 'items': {'type': 'string'}},
        'hashtagler': {'type': 'array', 'items': {'type': 'string'}},
    },
    'required': ['basliklar', 'aciklama', 'bolumler', 'etiketler', 'hashtagler'],
}


def first_line_start(channel, game):
    """'Ben Coliez! GTA 5'te' ; kanal bagli degilse yalnizca 'GTA 5'te'. Kanal adi 'Ben Coliez!' de gelse cift olmaz."""
    name = story_text.creator_name(channel)
    place = locative(game or 'oyun')
    return 'Ben %s! %s' % (name, place) if name else place


def build(raw, chosen, a, ep, titles):
    """Model ciktisini kurallara gore toparla."""
    try:
        d = json.loads(raw)
    except ValueError:
        d = {}
    start = first_line_start(a.channel, a.game)
    desc = clean_line(d.get('aciklama', ''), 400)
    if not desc.startswith(start):
        rest = re.sub(r'^Ben [^!]*!\s*', '', desc).strip()
        if rest.startswith(start):  # isimsiz baslangic: model zaten "GTA 5'te ..." diye baslamis
            rest = rest[len(start):].strip()
        desc = start + ' ' + rest
    raw_ch = [x for x in d.get('bolumler', []) if isinstance(x, dict)]
    by_time = {to_sec(x.get('zaman')): clean_line(x.get('ad', ''), CHAPTER_MAX_CHARS) for x in raw_ch}
    names = [by_time.get(int(c['t'])) or (clean_line(raw_ch[i].get('ad', ''), CHAPTER_MAX_CHARS) if i < len(raw_ch) else '')
             for i, c in enumerate(chosen)]
    game_low = low_tr(a.game)
    chapters = []
    for i, c in enumerate(chosen):
        nm = names[i] if i < len(names) and names[i] else clean_line(c['olay'], CHAPTER_MAX_CHARS)
        if game_low and low_tr(nm).startswith(game_low):
            nm = nm[len(a.game):].strip(' :-') or nm
        chapters.append({'t': round(c['t'], 1), 'ad': 'Giriş' if i == 0 else nm[:1].upper() + nm[1:]})
    tl = []
    for t in d.get('basliklar', []):
        t = clean_line(apply_episode(clean_line(t, TITLE_MAX), ep), TITLE_MAX)
        if t and t not in tl and t not in titles:
            tl.append(t)
    tags = []
    for t in list(d.get('etiketler', [])) + [low_tr(a.game), low_tr(story_text.creator_name(a.channel))]:
        t = clean_line(low_tr(t).lstrip('#'), 60)
        if t and t not in tags:
            tags.append(t)
    hashtags = []
    for h in d.get('hashtagler', []) + ['#' + re.sub(r'\s+', '', a.game)]:
        h = '#' + re.sub(r'[^0-9A-Za-zÇĞİÖŞÜçğıöşü]', '', str(h))
        if len(h) > 2 and h.lower() not in [x.lower() for x in hashtags]:
            hashtags.append(h)
    fixed = series_title(titles, ep, a.game)
    if fixed:
        tl = [fixed] + [t for t in tl if t != fixed]
    return {'basliklar': tl[:TITLE_OPTIONS], 'ilk_satir': desc, 'bolumler': chapters, 'etiketler': tags,
            'hashtagler': hashtags[:3]}


def progress(**kw):
    print('PROGRESS ' + json.dumps(kw, ensure_ascii=False), flush=True)


def main():
    import story_text as st
    import story_write as sw
    ap = argparse.ArgumentParser()
    for k in ('transcript', 'out', 'llama', 'model'):
        ap.add_argument('--' + k, required=True)
    ap.add_argument('--game', default='oyun')
    ap.add_argument('--channel', default='')
    ap.add_argument('--titles', default='')
    ap.add_argument('--template', default='')
    ap.add_argument('--cover', default='')
    ap.add_argument('--source', default='', help='kayit dosyasinin adi (bolum numarasi ve seri ipucu)')
    ap.add_argument('--episode', type=int, default=0, help='elle bolum numarasi (0 = otomatik)')
    ap.add_argument('--events', default='', help='hikayenin cikardigi olaylar (yeniden cikarmamak icin)')
    ap.add_argument('--gpu-layers', type=int, default=-1)
    a = ap.parse_args()
    t0 = time.time()
    segs = json.load(open(a.transcript, encoding='utf-8'))['segs']
    duration = max(s.get('e', s['s']) for s in segs)
    titles = json.load(open(a.titles, encoding='utf-8')) if a.titles and os.path.exists(a.titles) else []
    tpl = open(a.template, encoding='utf-8').read() if a.template and os.path.exists(a.template) else DEFAULT_TEMPLATE
    hint = source_hint(a.source, a.game) if a.source else {'n': None, 'words': []}
    all_ep = episode_info(titles, a.game)
    # seri ayiklama yalnizca dosya adinda bolum numarasi varsa ('Warband Native Bolum 1'): o zaman ad gercek bir seri adidir;
    # numarasiz adlarda ('montaj son.mp4') sozcukler anlamsiz olabilir, baslik gecmisi korunur
    if hint['n']:
        titles = series_titles(titles, a.game, hint['words'])
    ep = episode_info(titles, a.game)
    if hint['n'] and a.episode <= 0:
        # dosya adindaki numara kanal tahmininden guvenilir (ör. yeni serinin 1. bolumu)
        ep = dict(ep or all_ep or {'kalip': '#{n}'}, siradaki=hint['n'])
    if a.episode > 0:
        ep = dict(ep or {'kalip': '#{n}'}, siradaki=a.episode)
    progress(asama='model_yukleniyor')
    llm = sw.Llm(a.llama, a.model, a.gpu_layers)
    try:
        if a.events and os.path.exists(a.events):
            events = json.load(open(a.events, encoding='utf-8'))
            events = events.get('olaylar', events) if isinstance(events, dict) else events
        else:
            events = sw.extract_events(llm, st.timeline(segs), a.game, '', story_text.creator_name(a.channel))
        chosen = pick_chapters(events, duration)
        evs = '\n'.join('%s: %s' % (mmss(e['t']), e['olay']) for e in events[:60]) or '-'
        name = story_text.creator_name(a.channel)
        prompt = story_text.fill(META_PROMPT, {
            'CHANNEL': (' "%s"' % name) if name else '', 'GAME': a.game, 'EVENTS': evs,
            'TITLES': '\n'.join(titles[:15]) or '(yok: sade ve net yaz)',
            'COVER': ('Kapak yazısı: "%s" (başlık bununla aynı olaydan olsun).\n' % a.cover) if a.cover else '',
            'N': TITLE_OPTIONS + 2, 'FIRST': first_line_start(a.channel, a.game),
            'EPISODE': (' Seri numarası "%s" biçiminde olacak, sayı %d.' % (ep['kalip'], ep['siradaki'])) if ep else '',
            'CHAPTERS': '\n'.join('%s (%s)' % (mmss(c['t']), c['olay']) for c in chosen)})
        progress(asama='yaziliyor')
        meta = build(llm.chat(prompt, TEMP, 1400, META_SCHEMA, repeat=1.0), chosen, a, ep, titles)
    finally:
        llm.close()
    if not valid_chapters(meta['bolumler'], duration):
        meta['bolumler'] = []
    tags_block = tag_text(meta['hashtagler'], meta['etiketler'])
    meta['aciklama'] = fill_template(tpl, meta['ilk_satir'], chapter_text(meta['bolumler']), tags_block,
                                     meta['basliklar'][0] if meta['basliklar'] else '')
    meta.update(bolum_no=ep, sure_sn=round(time.time() - t0, 1), olaylar=events)
    json.dump(meta, open(a.out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    progress(asama='tamam', sure_sn=meta['sure_sn'])


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        progress(asama='hata', mesaj=str(e)[-600:])
        sys.exit(1)
