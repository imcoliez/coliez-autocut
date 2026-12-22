"""Kanalin herkese acik adi ve profil resmi (anahtarsiz, girissiz): abone paneli icin.

  python channel_info.py --channel @kanal --ytdlp <yt-dlp.exe> --out <klasor>
Cikti (stdout, tek satir): PROGRESS {"asama":"tamam","ad":..., "resim": <yol ya da "">}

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
import subprocess
import sys
try:
    sys.stdout.reconfigure(encoding='utf-8'); sys.stderr.reconfigure(encoding='utf-8')
except Exception:
    pass
import urllib.parse
import urllib.request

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


def channel_url(ch):
    c = safe_channel(ch)
    if not c:
        raise RuntimeError('Gecersiz kanal: yalnizca @kulp ya da https YouTube linki kabul edilir.')
    return c if c.startswith('https://') else 'https://www.youtube.com/' + c


def pick_avatar(thumbs):
    """Kare profil resmi: 'avatar_uncropped' varsa o, yoksa en buyuk kare resim."""
    for t in thumbs or []:
        if t.get('id') == 'avatar_uncropped':
            return https_only(t.get('url'))
    sq = [t for t in thumbs or [] if t.get('width') and t.get('width') == t.get('height')]
    return https_only(max(sq, key=lambda t: t['width'])['url']) if sq else ''


def fetch(ch, ytdlp):
    r = subprocess.run([ytdlp, '--flat-playlist', '--playlist-items', '0', '-J', channel_url(ch)],
                       capture_output=True, timeout=TIMEOUT, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    if r.returncode != 0:
        raise RuntimeError('Kanal bulunamadi: ' + r.stderr.decode('utf-8', 'replace').strip()[-300:])
    d = json.loads(r.stdout.decode('utf-8'))
    return (d.get('channel') or d.get('uploader') or d.get('title') or '').strip(), pick_avatar(d.get('thumbnails'))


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
                    'kulp': e.get('uploader_id') or '', 'abone': e.get('channel_follower_count'), 'url': url})
    return out[:SEARCH_MAX]


def search(query, ytdlp, out):
    r = subprocess.run([ytdlp, '--flat-playlist', '-J', '--playlist-end', str(SEARCH_MAX),
                        SEARCH_URL + urllib.parse.quote(query.strip())],
                       capture_output=True, timeout=TIMEOUT, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    if r.returncode != 0:
        raise RuntimeError('Arama yapilamadi: ' + r.stderr.decode('utf-8', 'replace').strip()[-300:])
    found = parse_search(json.loads(r.stdout.decode('utf-8')))
    os.makedirs(out, exist_ok=True)
    for c in found:
        url, c['resim'] = c.pop('url'), ''
        if not url:
            continue
        img = os.path.join(out, c['id'] + '.jpg')
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = read_capped(resp)
            with open(img, 'wb') as fh:
                fh.write(data)
            c['resim'] = img
        except Exception:
            pass  # resimsiz kart da secilebilir
    return found


TITLES_MAX = 30
RSS_URL = 'https://www.youtube.com/feeds/videos.xml?channel_id='
ATOM = '{http://www.w3.org/2005/Atom}'


def titles_ytdlp(ch, ytdlp, lang='tr'):
    # lang: YouTube basliklari izleyicinin diline otomatik cevirir; kanalin kendi dili istenir
    r = subprocess.run([ytdlp, '--flat-playlist', '--playlist-items', '1-%d' % TITLES_MAX, '-J',
                        '--extractor-args', 'youtube:lang=' + lang, channel_url(ch).rstrip('/') + '/videos'],
                       capture_output=True, timeout=TIMEOUT * 2, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    if r.returncode != 0:
        raise RuntimeError(r.stderr.decode('utf-8', 'replace').strip()[-200:])
    d = json.loads(r.stdout.decode('utf-8'))
    return [e.get('title', '') for e in d.get('entries') or [] if e.get('title')], d.get('channel_id') or d.get('id') or ''


def channel_id_from_page(ch):
    req = urllib.request.Request(channel_url(ch), headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
        html = read_capped(resp).decode('utf-8', 'replace')
    m = re.search(r'"(?:externalId|channelId)":"(UC[\w-]{22})"', html)
    if not m:
        raise RuntimeError('kanal kimligi bulunamadi')
    return m.group(1)


def parse_rss(xml_text):
    root = ET.fromstring(xml_text)
    return [e.findtext(ATOM + 'title') for e in root.findall(ATOM + 'entry') if e.findtext(ATOM + 'title')]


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


def fetch_titles(ch, ytdlp, out, lang='tr'):
    """RSS (orijinal basliklar, en yeni 15) + yt-dlp (daha eski videolar); ikisi de olmazsa kayitli liste."""
    errors, rss, yt = [], [], []
    try:
        rss = titles_rss(ch)
    except Exception as e:  # noqa: BLE001 - diger kaynakla devam edilir
        errors.append('rss: ' + str(e)[-120:])
    try:
        yt = titles_ytdlp(ch, ytdlp, lang)[0]
    except Exception as e:  # noqa: BLE001
        errors.append('yt-dlp: ' + str(e)[-120:])
    titles = merge_titles(rss, yt)
    src = '+'.join(n for n, l in (('rss', rss), ('ytdlp', yt)) if l)
    if titles:
        json.dump(titles[:TITLES_MAX], open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    elif os.path.exists(out):
        titles, src = json.load(open(out, encoding='utf-8')), 'kayitli'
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
    name, url = fetch(a.channel, a.ytdlp)
    img = ''
    url = https_only(url)
    if url:
        img = os.path.join(a.out, 'avatar.jpg')
        req = urllib.request.Request(url, headers={'User-Agent': UA})
        with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
            data = read_capped(resp)
        with open(img, 'wb') as fh:
            fh.write(data)
    progress(asama='tamam', ad=name, resim=img)


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        progress(asama='hata', mesaj=str(e)[-400:])
        sys.exit(1)
