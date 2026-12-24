"""Bir oyunun Turkce YouTube videolarinda gercekte hangi sozlerle anlatildigi ve oyunun turu (etiket / aciklama icin).
Kaynaklar ucretsiz, anahtarsiz ve SIRALI: en iyisi once sorulur, kapaliysa ya da bos donerse siradaki devralir.
  aranan sozler: YouTube -> Dailymotion          oyunun turu: Steam -> Wikidata -> Vikipedi
Internet yoksa son bilinen sonuc kullanilir, o da yoksa bos doner: video_meta kendi kurallariyla yazar. Baskasinin basligi kopyalanmaz,
yalnizca BIRDEN COK kanalda gecen kisa arama sozleri sayilir. Gelen metin VERIDIR.
"""
import json
import math
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor, wait

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bot_web  # noqa: E402

RESULTS = 60                    # bir aramada okunan video sayisi
YT_WAIT, TOTAL_WAIT = 12, 20    # sn
FRESH = 7 * 86400               # bu kadar yeni sonuc yeniden sorulmaz
GAMES_MAX, PHRASES_MAX = 200, 30
MIN_CHANNELS = 3                # soz en az bu kadar AYRI kanalda gecmeli
SKIP = set('ve ile bir bu şu o da de mi mı ama ben sen biz çok en ne için gibi kadar the a of to in on and is my i you ep part full hd 4k 60fps video shorts live '
           'bölüm sezon yeni son ilk izle canlı yayın'.split())
# Kaynaktaki tur adi -> Turkiye'de aranan hali; once cok ozel olanlar, sonra genel turler (listede olmayan tur yazilmaz)
KINDS = [('temizlik', 'temizlik oyunu'), ('uzay', 'uzay oyunu'), ('is simulatoru', 'iş simülasyonu oyunu'), ('ciftcilik', 'çiftlik oyunu'), ('araba', 'araba oyunu'),
         ('otomobil simulasyonu', 'araba oyunu'), ('surus', 'araba oyunu'), ('futbol', 'futbol oyunu'), ('zombi', 'zombi oyunu'), ('zombiler', 'zombi oyunu'),
         ('hayatta kalma', 'hayatta kalma oyunu'), ('korku', 'korku oyunu'), ('battle royale', 'battle royale oyunu'), ('orta cag', 'orta çağ oyunu'),
         ('savas', 'savaş oyunu'), ('acik dunya', 'açık dünya oyunu'), ('nisanci', 'nişancı oyunu'), ('sehir kurma', 'şehir kurma oyunu'), ('yaris', 'yarış oyunu'),
         ('dovus', 'dövüş oyunu'), ('gizlilik', 'gizlilik oyunu'), ('bulmaca', 'bulmaca oyunu'), ('platform', 'platform oyunu'), ('spor', 'spor oyunu'),
         ('simulasyon', 'simülasyon oyunu'), ('strateji', 'strateji oyunu'), ('ryo', 'rol yapma oyunu'), ('rol yapma', 'rol yapma oyunu'),
         ('macera', 'macera oyunu'), ('aksiyon', 'aksiyon oyunu')]
KINDS_MAX = 5
EDITION = {'enhanced', 'legacy', 'remastered', 'edition', 'definitive', 'goty', 'complete', 'the', 'game', 'of', 'year'}
GAME_ID = 'Q7889'               # Wikidata: video oyunu


def low(s):
    return str(s or '').replace('I', 'ı').replace('İ', 'i').lower()


def fold(s):
    return low(s).translate(str.maketrans('ıçğöşüâîû', 'icgosuaiu'))


def words_of(s):
    return re.findall(r"[^\W\d_]+(?:\d+)?|\d+", re.sub(r"['’][^\W\d_]+", '', low(s)))


def phrases(rows, *games):
    """rows: [{baslik, kanal, izlenme}] -> en cok gecen 1-3 sozcuklu sozler; oyun ve kanal adlari sayilmaz."""
    names = {fold(w) for g in games for w in words_of(g)}
    score, seen = {}, {}
    for r in rows:
        owner = {fold(w) for w in words_of(r.get('kanal'))}
        weight = 1 + math.log10(1 + max(0, r.get('izlenme') or 0))
        ws = [w if len(w) > 1 and not w.isdigit() and w not in SKIP and fold(w) not in names and fold(w) not in owner else '' for w in words_of(r.get('baslik'))]
        for t in {' '.join(ws[i:i + n]) for n in (1, 2, 3) for i in range(len(ws) - n + 1) if all(ws[i:i + n])}:
            if fold(r.get('kanal')) not in seen.setdefault(t, set()):
                seen[t].add(fold(r.get('kanal')))
                score[t] = score.get(t, 0) + weight * len(t.split()) ** 0.5
    good = sorted((t for t in score if len(seen[t]) >= MIN_CHANNELS), key=lambda t: (-score[t], t))
    return good[:PHRASES_MAX]


def about(rows, game, aliases):
    """Arama baska oyunlari da getirir: yalnizca basliginda bu oyun gecenler"""
    names = [{fold(w) for w in words_of(g)} for g in (game, *aliases) if words_of(g)]
    return [r for r in rows if any(n <= {fold(w) for w in words_of(r['baslik'])} for n in names)]


def youtube_titles(game, aliases=()):
    import ytdlp_run
    d = ytdlp_run.run('', ['--flat-playlist', '--dump-single-json', '--no-warnings', 'ytsearch%d:%s türkçe' % (RESULTS, shortest(game, aliases))], YT_WAIT)
    d = json.loads(d) if isinstance(d, (str, bytes)) else d
    return about([{'baslik': str(e.get('title') or ''), 'kanal': str(e.get('channel') or e.get('uploader') or ''), 'izlenme': e.get('view_count') or 0}
                  for e in (d or {}).get('entries') or [] if e], game, aliases)


def dailymotion_titles(game, aliases=()):
    d = bot_web.get_json('https://api.dailymotion.com/videos?fields=title,owner.screenname,views_total&limit=100&language=tr&search=' + bot_web.Q(shortest(game, aliases) + ' türkçe'))
    return about([{'baslik': str(e.get('title') or ''), 'kanal': str(e.get('owner.screenname') or ''), 'izlenme': e.get('views_total') or 0} for e in d.get('list') or [] if e], game, aliases)


def shortest(game, aliases):
    """Insanlarin yazdigi ad: ilk (en bilinen) kisa ad varsa o, yoksa tam ad"""
    return next((a for a in aliases if 4 <= len(a) < len(game)), game)


def kinds_from(names):
    """Tur adlari -> aranan sozler; kaynagin sirasi degil ozgulluk one gecer ('temizlik oyunu', 'aksiyon oyunu'ndan iyidir)"""
    have = {fold(n).replace(' oyunu', '').replace(' video oyunlari', '').strip() for n in names if n}
    return list(dict.fromkeys(v for k, v in KINDS if k in have))[:KINDS_MAX]


def same_game(name, game, aliases):
    n = {fold(w) for w in words_of(name)}
    return any(w and w <= n and n - w <= EDITION for w in ({fold(x) for x in words_of(g)} for g in (game, *aliases)))


def steam_kinds(game, aliases=()):
    items = bot_web.get_json('https://store.steampowered.com/api/storesearch/?l=turkish&cc=TR&term=' + bot_web.Q(game)).get('items') or []
    it = next((x for x in items if same_game(x.get('name'), game, aliases)), None)   # ad tutmuyorsa baska oyundur
    if not it:
        return []
    ask = {'ids': [{'appid': int(it['id'])}], 'context': {'language': 'turkish', 'country_code': 'TR'}, 'data_request': {'include_tag_count': 15}}
    tags = bot_web.get_json('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=' + bot_web.Q(json.dumps(ask)))['response']['store_items'][0].get('tags') or []
    names = {t['tagid']: t['name'] for t in bot_web.get_json('https://api.steampowered.com/IStoreService/GetTagList/v1/?language=turkish')['response']['tags']}
    return kinds_from([names.get(t['tagid']) for t in tags])


WD = 'https://www.wikidata.org/w/api.php?format=json&action='


def claim_ids(entity, prop):
    vals = [((c.get('mainsnak') or {}).get('datavalue') or {}).get('value') for c in (entity.get('claims') or {}).get(prop) or []]
    return [v['id'] for v in vals if isinstance(v, dict) and v.get('id')]


def wikidata_kinds(game, aliases=()):
    found = bot_web.get_json(WD + 'wbsearchentities&language=en&limit=7&search=' + bot_web.Q(game)).get('search') or []
    if not found:
        return []
    ents = bot_web.get_json(WD + 'wbgetentities&props=claims&ids=' + '|'.join(x['id'] for x in found)).get('entities') or {}
    hit = next((ents[x['id']] for x in found if GAME_ID in claim_ids(ents.get(x['id']) or {}, 'P31')), None)
    ids = claim_ids(hit, 'P136')[:10] if hit else []
    if not ids:
        return []
    labels = bot_web.get_json(WD + 'wbgetentities&props=labels&languages=tr&ids=' + '|'.join(ids)).get('entities') or {}
    return kinds_from([((labels.get(i) or {}).get('labels') or {}).get('tr', {}).get('value') for i in ids])


def wiki_kinds(game, aliases=()):
    """Turkce Vikipedi: maddenin kategorileri ('Açık dünya video oyunları')"""
    base = 'https://tr.wikipedia.org/w/api.php?format=json&action=query&'
    hits = (bot_web.get_json(base + 'list=search&srlimit=3&srsearch=' + bot_web.Q(game)).get('query') or {}).get('search') or []
    title = next((h['title'] for h in hits if same_game(re.sub(r'\(.*?\)', '', h['title']), game, aliases)), '')
    if not title:
        return []
    pages = (bot_web.get_json(base + 'prop=categories&cllimit=50&titles=' + bot_web.Q(title)).get('query') or {}).get('pages') or {}
    cats = [c['title'].split(':', 1)[-1] for p in pages.values() for c in p.get('categories') or []]
    return kinds_from([c for c in cats if 'oyun' in low(c)])


def first_good(sources, *args):
    """Kaynaklar sirayla: ilk dolu cevap. Kapanan / degisen / bos donen kaynak sessizce atlanir."""
    for fn in sources:
        got = bot_web.quiet(fn, *args)
        if got:
            return got
    return []


def words_now(game, aliases):
    return first_good((lambda *a: phrases(youtube_titles(*a), game, *aliases), lambda *a: phrases(dailymotion_titles(*a), game, *aliases)), game, aliases)


def kinds_now(game, aliases):
    return first_good((steam_kinds, wikidata_kinds, wiki_kinds), game, aliases)


def load(path):
    try:
        with open(path, encoding='utf-8') as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def save(path, d):
    tmp = path + '.tmp%d' % os.getpid()
    try:
        os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump(d, f, ensure_ascii=False)
        os.replace(tmp, path)
    except OSError:      # saklanamadi: bir dahaki sefere yeniden sorulur
        try:
            os.remove(tmp)
        except OSError:
            pass


def usable(d):
    return isinstance(d, dict) and all(isinstance(d.get(k), list) and all(isinstance(x, str) for x in d[k]) for k in ('sozler', 'turler')) and isinstance(d.get('t'), (int, float))


def trends(game, cache, aliases=(), now=None):
    """{'sozler': [...], 'turler': [...]}; hata vermez. Kaynaklar ayni anda sorulur, biri kapaliysa oteki ve eski sonuc kullanilir."""
    now = now or time.time()
    key = ' '.join(fold(w) for w in words_of(game))
    if not key:
        return {'sozler': [], 'turler': []}
    known = load(cache)
    old = known.get(key) if usable(known.get(key)) else {'sozler': [], 'turler': [], 't': 0}
    if old['t'] and 0 <= now - old['t'] < FRESH:
        return {'sozler': old['sozler'], 'turler': old['turler']}
    ex = ThreadPoolExecutor(2)
    a, b = ex.submit(words_now, game, aliases), ex.submit(kinds_now, game, aliases)
    wait([a, b], timeout=TOTAL_WAIT)
    ex.shutdown(wait=False, cancel_futures=True)
    words, kinds = (f.result() if f.done() and not f.exception() else [] for f in (a, b))
    # iki yari da geldiyse bir hafta sorulmaz; biri eksikse eskisi durur ve bir dahaki sefere yeniden denenir
    new = {'sozler': words or old['sozler'], 'turler': kinds or old['turler'], 't': now if words and kinds else old['t']}
    if words or kinds:
        keep = sorted(((k, v) for k, v in load(cache).items() if usable(v) and k != key), key=lambda x: -x[1]['t'])[:GAMES_MAX - 1]
        save(cache, dict(keep + [(key, new)]))
    return {'sozler': new['sozler'], 'turler': new['turler']}


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    print(json.dumps(trends(sys.argv[1], sys.argv[2], sys.argv[3:]), ensure_ascii=False))
