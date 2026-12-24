"""Kanalin herkese acik adi ve profil resmi (anahtarsiz, girissiz): abone paneli icin.

  python channel_info.py --channel @kanal --ytdlp <yt-dlp.exe> --out <klasor>
Cikti (stdout, tek satir): PROGRESS {"asama":"tamam","ad":..., "id", "kulp", "abone", "resim": <yol ya da "">, "son": son video}

  python channel_info.py --channel @kanal --ytdlp <yt-dlp.exe> --titles <basliklar.json>
Son video basliklari (baslik kalibi + bolum numarasi icin). Iki anahtarsiz kaynak: yt-dlp kanal listesi, yoksa
YouTube RSS; ikisi de calismazsa dosyada kayitli son liste kullanilir (internetsiz de devam eder).

  python channel_info.py --search "kanal adi" --ytdlp <yt-dlp.exe> --out <klasor>
Kanal arama (kanal baglama ekrani): PROGRESS {"asama":"tamam","kanallar":[{id,ad,kulp,abone,resim}]}
"""
import re
import xml.etree.ElementTree as ET
import argparse
import json
import os
import sys
try:
    sys.stdout.reconfigure(encoding='utf-8'); sys.stderr.reconfigure(encoding='utf-8')
except Exception:
    pass
import html as htmllib
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ytdlp_run  # noqa: E402

TIMEOUT = 60
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
READ_MAX = 5 * 1024 * 1024   # resim / kanal sayfasi en fazla bu kadar okunur
RSS_MAX = 2 * 1024 * 1024
CID_RE = re.compile(r'UC[\w-]{22}', re.ASCII)

YT_HOSTS = ('youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be')
HANDLE_RE = re.compile(r'@?[\w.\-]{3,}')


def safe_channel(ch):
    """js/studio-core.js normalizeChannel ile ayni: link yalnizca https + YouTube alan adi, parcalardan yeniden kurulur
    (kullanici/parola, port, #parca atilir); kulp '@ad' olarak doner. Gecersizse ''."""
    t = (ch or '').strip()
    if not t:
        return ''
    if re.match(r'[a-z][a-z0-9+.-]*:', t, re.I):
        try:
            u = urllib.parse.urlsplit(t)
            port = u.port
        except ValueError:
            return ''
        host = (u.hostname or '').lower()
        if u.scheme.lower() != 'https' or u.username or u.password or port or host not in YT_HOSTS:
            return ''
        return 'https://' + host + u.path + ('?' + u.query if u.query else '')
    if HANDLE_RE.fullmatch(t):
        return t if t.startswith('@') else '@' + t
    return ''


def read_capped(resp, cap=READ_MAX):
    data = resp.read(cap + 1)
    if len(data) > cap:
        raise RuntimeError('yanit cok buyuk (%d MB siniri)' % (cap // (1024 * 1024)))
    return data


def https_only(url):
    return url if isinstance(url, str) and url.lower().startswith('https://') else ''


def progress(**kw):
    print('PROGRESS ' + json.dumps(kw, ensure_ascii=False), flush=True)


TAB_RE = re.compile(r'/(?:featured|videos|shorts|streams|live|playlists|community|posts|about)$', re.I)


def channel_url(ch, tab=''):
    """Kanalin adresi; tab ('videos', 'about') verilirse o sekme. Turkce harfli kulp (@çağrı) adreste %C3.. olarak gider,
    yapistirilan linkteki '?si=...' ve sekme adi atilir (yoksa '/videos' yanlis yere ekleniyordu)."""
    c = safe_channel(ch)
    if not c:
        raise RuntimeError('Gecersiz kanal: yalnizca @kulp ya da https YouTube linki kabul edilir.')
    u = urllib.parse.urlsplit(c if c.startswith('https://') else 'https://www.youtube.com/' + c)
    path, query = urllib.parse.quote(u.path, safe="/%@:~!$&'()*+,;="), urllib.parse.quote(u.query, safe="/%@:~!$&'()*+,;=?")
    if tab:
        path, query = TAB_RE.sub('', path.rstrip('/')) + '/' + tab, ''
    return 'https://' + u.netloc + path + ('?' + query if query else '')


def pick_avatar(thumbs):
    """Kare profil resmi: 'avatar_uncropped' varsa o, yoksa en buyuk kare resim."""
    for t in thumbs or []:
        if t.get('id') == 'avatar_uncropped':
            return https_only(t.get('url'))
    sq = [t for t in thumbs or [] if t.get('width') and t.get('width') == t.get('height')]
    return https_only(max(sq, key=lambda t: t['width'])['url']) if sq else ''


def ytdlp_json(ytdlp, args, timeout=TIMEOUT):
    try:
        return ytdlp_run.run(ytdlp, ['--flat-playlist', '-J'] + args, timeout)
    except ytdlp_run.YtdlpError as e:
        sys.stderr.write('yt-dlp: %s\n' % str(e).strip()[-600:])   # ham metin yalnizca hata kaydina girer
        raise RuntimeError(friendly(str(e))) from None


NET_RE = ytdlp_run.NET_RE
CERT_RE = re.compile(r'CERTIFICATE_VERIFY|certificate verify|\[SSL', re.I)


def friendly(err):
    """yt-dlp / internet hatasindan kullaniciya gosterilecek kisa mesaj (ham Ingilizce metin gosterilmez)."""
    if ytdlp_run.NO_START in err:
        return 'YouTube bilgisini okuyan araç başlatılamadı. Antivirüs engellemiş olabilir; kurulumu yeniden çalıştır.'
    if CERT_RE.search(err):
        return 'YouTube ile güvenli bağlantı kurulamadı. Bilgisayarın tarih ve saatini, antivirüsün web korumasını kontrol et.'
    if NET_RE.search(err):
        return 'İnternete bağlanılamadı. Bağlantını kontrol edip tekrar dene.'
    if re.search(r'404|not exist|not found|unavailable', err, re.I):
        return 'Kanal bulunamadı. Adını ya da linkini kontrol et.'
    return 'YouTube şu an yanıt vermiyor. Biraz sonra tekrar dene.'


def handle_of(d):
    h = urllib.parse.unquote(str(d.get('uploader_id') or ''))
    return h if h.startswith('@') else ''


def info_of(d):
    """Kanal ya da video ciktisindan kanal bilgisi (video linki de yapistirilabilir)."""
    cid = d.get('channel_id') or ''
    return {'id': cid if CID_RE.fullmatch(cid) else '', 'ad': (d.get('channel') or d.get('uploader') or d.get('title') or '').strip(),
            'kulp': handle_of(d), 'abone': d.get('channel_follower_count'),
            'url': pick_avatar(d.get('thumbnails')) if d.get('_type') == 'playlist' else ''}


def parse_page(text, ch):
    """yt-dlp hic calismazsa kanal sayfasinin kendisi: ad, resim, kimlik. Kimlik yoksa None."""
    def meta(name):
        m = re.search(r'<meta property="og:%s" content="([^"]*)"' % name, text)
        return htmllib.unescape(m.group(1)).strip() if m else ''
    m = re.search(r'"(?:externalId|channelId)":"(UC[\w-]{22})"', text)
    if not m or not meta('title'):
        return None
    c = safe_channel(ch)
    return {'id': m.group(1), 'ad': meta('title'), 'kulp': c if c.startswith('@') else '', 'abone': None, 'url': https_only(meta('image'))}


def fetch(ch, ytdlp):
    try:
        return fetch_ytdlp(ch, ytdlp)
    except RuntimeError as e:
        try:
            c = parse_page(page_text(ch), ch)
        except Exception:  # noqa: BLE001 - asil hata gosterilir
            c = None
        if not c:
            raise e
        return c


def fetch_ytdlp(ch, ytdlp):
    d = ytdlp_json(ytdlp, ['--playlist-items', '0', channel_url(ch)])
    c = info_of(d)
    if d.get('_type') != 'playlist' and c['id']:   # video linki: kanalin kendisi okunur (resim, abone sayisi)
        c = info_of(ytdlp_json(ytdlp, ['--playlist-items', '0', 'https://www.youtube.com/channel/' + c['id']]))
    if c['abone'] is None and c['id']:   # kanal sayfasi abone sayisini vermiyorsa arama sonucundan
        try:
            q = SEARCH_URL + urllib.parse.quote(c['kulp'] or c['ad'])
            same = [x for x in parse_search(ytdlp_json(ytdlp, ['--playlist-end', str(SEARCH_MAX), q])) if x['id'] == c['id']]
            c = dict(c, abone=same[0]['abone'] if same else None, kulp=c['kulp'] or (same[0]['kulp'] if same else ''))
        except RuntimeError:
            pass
    return c


def last_title(cid):
    """Kanalin son uzun videosu (kartta gosterilir); okunamazsa bos."""
    try:
        return (merge_titles(titles_rss('', cid)) or [''])[0] if cid else ''
    except Exception:  # noqa: BLE001 - yalnizca bilgi amacli
        return ''


SEARCH_MAX = 8
# YouTube arama sonuclarini yalnizca kanallara suzen parametre
SEARCH_URL = 'https://www.youtube.com/results?sp=EgIQAg%253D%253D&search_query='


def parse_search(d):
    """yt-dlp arama ciktisindan kanal kartlari."""
    out = []
    for e in (d or {}).get('entries') or []:
        cid = e.get('channel_id') or e.get('id') or ''
        if not CID_RE.fullmatch(cid):
            continue
        thumbs = e.get('thumbnails') or []
        url = thumbs[-1].get('url', '') if thumbs else ''
        if url.startswith('//'):
            url = 'https:' + url
        url = https_only(url)
        out.append({'id': cid, 'ad': (e.get('channel') or e.get('title') or '').strip(),
                    'kulp': handle_of(e), 'abone': e.get('channel_follower_count'), 'url': url})
    return out[:SEARCH_MAX]


def ascii_handle(q):
    return re.sub(r'[^\w.\-]', '', q.strip().lstrip('@').lower().translate(str.maketrans('çğıöşü', 'cgiosu')))


def search(query, ytdlp, out):
    err = None
    try:
        found = parse_search(ytdlp_json(ytdlp, ['--playlist-end', str(SEARCH_MAX), SEARCH_URL + urllib.parse.quote(query.strip())]))
    except RuntimeError as e:
        found, err = [], e
    if not found:   # ikinci yol: yazilan ad dogrudan kanal adresi olabilir (@ad)
        handle = safe_channel('@' + ascii_handle(query))
        try:
            c = fetch(handle, ytdlp) if handle else None
        except RuntimeError:
            c = None
        if c and c['id']:
            found = [c]
        elif err:
            raise err
    os.makedirs(out, exist_ok=True)
    # resimler ayni anda iner: 8 sonuc tek tek beklenmez
    with ThreadPoolExecutor(max_workers=8) as ex:
        imgs = list(ex.map(lambda c: save_image(c['url'], os.path.join(out, c['id'] + '.jpg')), found))
    return [dict({k: v for k, v in c.items() if k != 'url'}, resim=img) for c, img in zip(found, imgs)]


def save_image(url, img):
    """Resmi indirir; olmazsa '' (resimsiz kart da secilebilir)."""
    if not https_only(url):
        return ''
    try:
        req = urllib.request.Request(url, headers={'User-Agent': UA})
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = read_capped(resp)
        with open(img, 'wb') as fh:
            fh.write(data)
        return img
    except Exception:  # noqa: BLE001
        return ''


TITLES_MAX = 30
RSS_URL = 'https://www.youtube.com/feeds/videos.xml?channel_id='
ATOM = '{http://www.w3.org/2005/Atom}'


def titles_ytdlp(ch, ytdlp, lang='tr'):
    # lang: YouTube basliklari izleyicinin diline otomatik cevirir; kanalin kendi dili istenir
    d = ytdlp_json(ytdlp, ['--playlist-items', '1-%d' % TITLES_MAX, '--extractor-args', 'youtube:lang=' + lang,
                           channel_url(ch, 'videos')], TIMEOUT * 2)
    return [e.get('title', '') for e in d.get('entries') or [] if e.get('title')], d.get('channel_id') or d.get('id') or ''


def page_text(ch):
    req = urllib.request.Request(channel_url(ch), headers={'User-Agent': UA, 'Cookie': 'SOCS=CAI'})   # onay sayfasi yerine kanal gelsin
    with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
        return read_capped(resp).decode('utf-8', 'replace')


def channel_id_from_page(ch):
    html = page_text(ch)
    m = re.search(r'"(?:externalId|channelId)":"(UC[\w-]{22})"', html)
    if not m:
        raise RuntimeError('kanal kimligi bulunamadi')
    return m.group(1)


def parse_rss(xml_text):
    root = ET.fromstring(xml_text)
    # '#shorts' yazilmamis Shorts de linkinden taninir: uzun video baslik kalibini bozmasin
    links = lambda e: ' '.join(x.get('href') or '' for x in e.findall(ATOM + 'link'))  # noqa: E731
    return [e.findtext(ATOM + 'title') for e in root.findall(ATOM + 'entry') if e.findtext(ATOM + 'title') and '/shorts/' not in links(e)]


def titles_rss(ch, cid=''):
    cid = cid or channel_id_from_page(ch)
    if not CID_RE.fullmatch(cid or ''):
        raise RuntimeError('gecersiz kanal kimligi')
    req = urllib.request.Request(RSS_URL + cid, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
        return parse_rss(read_capped(resp, RSS_MAX).decode('utf-8', 'replace'))


SHORTS_RE = re.compile(r'#shorts?\b', re.I)


def merge_titles(*lists):
    """Siralari koruyarak birlestir; Shorts ve tekrarlar atilir (Shorts uzun video kalibini bozar)."""
    out, seen = [], set()
    for lst in lists:
        for t in lst or []:
            k = re.sub(r'\s+', ' ', t).strip().lower()
            if k and k not in seen and not SHORTS_RE.search(t):
                seen.add(k)
                out.append(t.strip())
    return out


def saved_titles(path):
    """Kayitli basliklar; dosya yoksa ya da bozuksa bos liste."""
    try:
        with open(path, encoding='utf-8') as f:
            d = json.load(f)
        return [t for t in d if isinstance(t, str)] if isinstance(d, list) else []
    except (OSError, ValueError):
        return []


def fetch_titles(ch, ytdlp, out, lang='tr'):
    """RSS (orijinal basliklar, en yeni 15) + yt-dlp (daha eski videolar); ikisi de olmazsa kayitli liste."""
    errors, rss, yt = [], [], []
    try:
        rss = titles_rss(ch)
    except Exception as e:  # noqa: BLE001 - diger kaynakla devam edilir
        errors.append('rss: ' + friendly(str(e)))
    try:
        yt = titles_ytdlp(ch, ytdlp, lang)[0]
    except Exception as e:  # noqa: BLE001
        errors.append('yt-dlp: ' + (str(e) if isinstance(e, RuntimeError) else friendly(str(e))))
    titles = merge_titles(rss, yt)
    src = '+'.join(n for n, l in (('rss', rss), ('ytdlp', yt)) if l)
    if titles:
        with open(out + '.part', 'w', encoding='utf-8') as f:   # yarida kesilirse eski liste bozulmaz
            json.dump(titles[:TITLES_MAX], f, ensure_ascii=False, indent=0)
        os.replace(out + '.part', out)
    elif saved_titles(out):
        titles, src = saved_titles(out), 'kayitli'
    return titles, src, errors


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--channel', default='')
    ap.add_argument('--search', default='')
    ap.add_argument('--ytdlp', required=True)
    ap.add_argument('--out', default='')
    ap.add_argument('--titles', default='')
    ap.add_argument('--lang', default='tr')
    a = ap.parse_args()
    if a.search:
        if not a.out:
            ap.error('--search icin --out gerekli')
        progress(asama='tamam', kanallar=search(a.search, a.ytdlp, a.out))
        return
    if not a.channel:
        ap.error('--channel ya da --search gerekli')
    if a.titles:
        titles, src, errors = fetch_titles(a.channel, a.ytdlp, a.titles, a.lang)
        progress(asama='tamam', adet=len(titles), kaynak=src, uyari=errors)
        return
    if not a.out:
        ap.error('--out ya da --titles gerekli')
    os.makedirs(a.out, exist_ok=True)
    c = fetch(a.channel, a.ytdlp)
    img = save_image(c['url'], os.path.join(a.out, 'avatar.jpg'))
    progress(asama='tamam', id=c['id'], ad=c['ad'], kulp=c['kulp'], abone=c['abone'], resim=img, son=last_title(c['id']))


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        progress(asama='hata', mesaj=str(e)[-400:])
        sys.exit(1)
