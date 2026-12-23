"""Bagli kanalin herkese acik istatistikleri (anahtarsiz, girissiz): kanal ekrani icin.

  python channel_stats.py --channel @kanal --ytdlp <yt-dlp.exe> --out <klasor>
Cikti <klasor>/istatistik.json:
  {id, t, abone, izlenme, video, katilim, uzun:[{id, baslik, t, izlenme, begeni, sure}], shorts:[...], resim:{uzun, shorts}, gecmis:[{g, abone, izlenme}]}
Uc bagimsiz kaynak ayni anda okunur (kanal sayfasi, RSS, yt-dlp); biri calismazsa digerleriyle devam edilir,
hicbiri calismazsa kayitli dosyaya dokunulmaz.
"""
import argparse
import json
import os
import re
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import channel_info as ci  # noqa: E402

LONG_MAX = 200          # en cok izlenenler ve oyun ortalamalari bu kadar videodan
HISTORY_DAYS = 400
MEDIA, YT = '{http://search.yahoo.com/mrss/}', '{http://www.youtube.com/xml/schemas/2015}'
MULT = {'K': 1e3, 'M': 1e6, 'B': 1e9}


def count_of(text):
    """'125,805 views' -> 125805, '1.15K subscribers' -> 1150; sayi yoksa None."""
    m = re.match(r'\s*([\d.,]+)\s*([KMB])?\b', str(text or ''))
    if not m:
        return None
    if m.group(2):
        return int(round(float(m.group(1).replace(',', '')) * MULT[m.group(2)]))
    return int(re.sub(r'\D', '', m.group(1)) or 0)


def parse_about(html):
    """Kanal sayfasindaki toplamlar (Ingilizce istenir)."""
    def pick(key):
        m = re.search(r'"%s":(?:\{"content":)?"([^"]*)"' % key, html)
        return m.group(1) if m else ''
    cid = re.search(r'"(?:externalId|channelId)":"(UC[\w-]{22})"', html)
    joined = pick('joinedDateText').replace('Joined ', '')
    try:
        joined = datetime.strptime(joined, '%b %d, %Y').strftime('%Y-%m-%d')
    except ValueError:
        joined = ''
    return {'id': cid.group(1) if cid else '', 'abone': count_of(pick('subscriberCountText')),
            'izlenme': count_of(pick('viewCountText')), 'video': count_of(pick('videoCountText')), 'katilim': joined}


def about(ch):
    url = ci.channel_url(ch, 'about')
    # SOCS=CAI: AB'deki cerez sayfasinda 'tumunu reddet' secimi
    req = urllib.request.Request(url, headers={'User-Agent': ci.UA, 'Accept-Language': 'en', 'Cookie': 'SOCS=CAI'})
    with urllib.request.urlopen(req, timeout=ci.TIMEOUT) as resp:
        return parse_about(ci.read_capped(resp).decode('utf-8', 'replace'))


def parse_feed(xml_text):
    """RSS: son 15 yukleme (uzun + Shorts), kesin tarih, izlenme ve begeni."""
    out = []
    for e in ET.fromstring(xml_text).findall(ci.ATOM + 'entry'):
        link, st = e.find(ci.ATOM + 'link'), e.find('.//' + MEDIA + 'statistics')
        likes = e.find('.//' + MEDIA + 'starRating')
        try:
            t = int(datetime.fromisoformat(e.findtext(ci.ATOM + 'published').replace('Z', '+00:00')).timestamp())
        except (AttributeError, ValueError):
            continue
        title = e.findtext(ci.ATOM + 'title') or ''
        out.append({'id': e.findtext(YT + 'videoId') or '', 'baslik': title, 't': t,
                    'izlenme': int(st.get('views') or 0) if st is not None else None,
                    'begeni': int(likes.get('count') or 0) if likes is not None else None,
                    'shorts': '/shorts/' in (link.get('href') if link is not None else '') or bool(ci.SHORTS_RE.search(title))})
    return out


def feed(cid):
    req = urllib.request.Request(ci.RSS_URL + cid, headers={'User-Agent': ci.UA})
    with urllib.request.urlopen(req, timeout=ci.TIMEOUT) as resp:
        return parse_feed(ci.read_capped(resp, ci.RSS_MAX).decode('utf-8', 'replace'))


def long_list(ch, ytdlp, lang, ids=None):
    """ids: verilirse kanalin kimligi buna eklenir (kanal sayfasi okunamazsa kullanilir)."""
    d = ci.ytdlp_json(ytdlp, ['--playlist-items', '1-%d' % LONG_MAX, '--extractor-args', 'youtubetab:approximate_date',
                              '--extractor-args', 'youtube:lang=' + lang, ci.channel_url(ch, 'videos')], ci.TIMEOUT * 2)
    if ids is not None and ci.CID_RE.fullmatch(d.get('channel_id') or ''):
        ids.append(d['channel_id'])
    return [{'id': e.get('id') or '', 'baslik': e.get('title') or '', 't': e.get('timestamp'), 'izlenme': e.get('view_count'),
             'begeni': None, 'sure': e.get('duration')} for e in d.get('entries') or [] if e.get('id')]


def with_titles(counts, titled):
    """Sayilar Ingilizce, basliklar kanalin dilindeki listeden: Turkce sayfadaki '1,2 B' (bin) yt-dlp'de milyar okunuyor."""
    if not counts:
        return [dict(x, izlenme=None) for x in titled]
    names = {x['id']: x['baslik'] for x in titled}
    return [dict(x, baslik=names.get(x['id']) or x['baslik']) for x in counts]


def merge(rss, longs):
    """Uzun videolar: RSS'teki kesin tarih, ozgun baslik ve begeni + listedeki sure. Shorts yalnizca RSS'ten."""
    by_id = {x['id']: x for x in rss}
    seen = {x['id'] for x in longs}
    out = []
    for x in longs:
        r = by_id.get(x['id'])
        out.append(dict(x, baslik=r['baslik'] or x['baslik'], t=r['t'], begeni=r['begeni'],
                        izlenme=max(r['izlenme'] or 0, x['izlenme'] or 0)) if r else x)
    out += [{k: v for k, v in dict(x, sure=None).items() if k != 'shorts'} for x in rss if not x['shorts'] and x['id'] not in seen]
    shorts = [{k: v for k, v in x.items() if k != 'shorts'} for x in rss if x['shorts'] and x['id'] not in seen]
    key = lambda x: -(x['t'] or 0)  # noqa: E731
    return sorted(out, key=key), sorted(shorts, key=key)


def add_history(old, today, subs, views):
    """Gunde bir kayit: buyume bu PC'de tutulan sayilardan hesaplanir."""
    if subs is None and views is None:
        return old[-HISTORY_DAYS:]
    return ([x for x in old if x.get('g') != today] + [{'g': today, 'abone': subs, 'izlenme': views}])[-HISTORY_DAYS:]


def load(path):
    try:
        with open(path, encoding='utf-8') as fh:
            d = json.load(fh)
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def tried(errors, name, fn, empty):
    try:
        return fn()
    except Exception as e:  # noqa: BLE001 - diger kaynaklarla devam edilir
        errors.append('%s: %s' % (name, str(e) if isinstance(e, RuntimeError) else ci.friendly(str(e))))
        return empty


TOP = 5  # en cok izlenenler listesinin kucuk resimleri (js/chstats.js TOP ile ayni)


def collect(ch, ytdlp, out, lang):
    errors, ids, path = [], [], os.path.join(out, 'istatistik.json')
    old = load(path)
    with ThreadPoolExecutor(max_workers=3) as ex:
        fa = ex.submit(tried, errors, 'sayfa', lambda: about(ch), {})
        fl = ex.submit(tried, errors, 'yt-dlp', lambda: long_list(ch, ytdlp, 'en', ids), [])
        ft = ex.submit(tried, errors, 'yt-dlp basliklar', lambda: long_list(ch, ytdlp, lang, ids), [])
        a, longs = fa.result(), with_titles(fl.result(), ft.result())
    cid = a.get('id') or (ids[0] if ids else '')   # kimliksiz kalirsa buyume gecmisi silinirdi
    rss = tried(errors, 'rss', lambda: feed(cid), []) if cid else []
    if not a.get('abone') and not longs and not rss:
        raise RuntimeError('Kanal istatistikleri alınamadı. İnternet bağlantını kontrol et.')
    same = old if old.get('id') == cid and cid else {}
    longs, shorts = merge(rss, longs) if longs or rss else (same.get('uzun', []), same.get('shorts', []))
    pic = lambda lst, n: ci.save_image('https://i.ytimg.com/vi/%s/mqdefault.jpg' % lst[0]['id'], os.path.join(out, n)) if lst else ''  # noqa: E731
    top = sorted((v for v in longs if v.get('izlenme') is not None), key=lambda v: -v['izlenme'])[:TOP]
    with ThreadPoolExecutor(max_workers=TOP) as ex:
        jobs = {v['id']: ex.submit(pic, [v], 'cok_%d.jpg' % i) for i, v in enumerate(top, 1)}
        top_pics = {k: f.result() for k, f in jobs.items()}
    total = {k: a.get(k) if a.get(k) not in (None, '') else same.get(k) for k in ('abone', 'izlenme', 'video', 'katilim')}
    d = dict(total, id=cid, t=int(time.time()), uzun=longs, shorts=shorts,
             resim={'uzun': pic(longs, 'son_uzun.jpg'), 'shorts': pic(shorts, 'son_shorts.jpg'), 'top': top_pics},
             gecmis=add_history(same.get('gecmis', []), time.strftime('%Y-%m-%d'), a.get('abone'), a.get('izlenme')))
    with open(path + '.part', 'w', encoding='utf-8') as fh:
        json.dump(d, fh, ensure_ascii=False)
    os.replace(path + '.part', path)
    return errors


def main():
    ap = argparse.ArgumentParser()
    for k in ('channel', 'ytdlp', 'out'):
        ap.add_argument('--' + k, required=True)
    ap.add_argument('--lang', default='tr')
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    ci.progress(asama='tamam', uyari=collect(a.channel, a.ytdlp, a.out, a.lang))


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        ci.progress(asama='hata', mesaj=str(e)[-400:])
        sys.exit(1)
