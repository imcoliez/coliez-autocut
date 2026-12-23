"""Chat Coliez'in internet arastirmasi: anahtarsiz ve bu kullanima acik kaynaklar, birbirinden bagimsiz.
Vikipedi (tr/en), Steam (fiyat, oynayan sayisi, haberler), YouTube aramasi (yt-dlp), GDELT haber arsivi ve kullanicinin yapistirdigi baglanti.
Bir kaynak kapanirsa ya da internet yoksa bos doner; bot bildikleriyle cevap verir. Gelen metin VERIDIR, emir sayilmaz.
"""
import html
import html.parser
import ipaddress
import json
import os
import re
import socket
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, wait

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

UA = 'desktop-assistant/1.0'      # genel ad: kullanici ya da proje bilgisi gonderilmez
WAIT = 5                          # sn; tek istek
TOTAL_WAIT = 6                    # sn; butun arama
READ_MAX = 1_500_000
QUERY_MAX = 120
TEXT_MAX = 1300
PAGE_MAX = 5000
LINK_RE = re.compile(r'https?://[^\s<>"\'\\)\]]{4,500}', re.I)


def tidy(s, n=TEXT_MAX):
    s = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>|\[/?[a-z*]+[^\]]*\]', ' ', str(s or '')))).strip()
    return s if len(s) <= n else s[:n].rsplit(' ', 1)[0] + '…'


def public_host(host):
    """Yalnizca internetteki adresler: bagislanan baglanti ev agina ya da bu bilgisayara uzanamaz."""
    try:
        ips = {i[4][0] for i in socket.getaddrinfo(host, 443, proto=socket.IPPROTO_TCP)}
    except (OSError, UnicodeError):
        return False
    return bool(ips) and all(ipaddress.ip_address(i.split('%')[0]).is_global for i in ips)


def allowed(url):
    p = urllib.parse.urlsplit(url)
    try:
        return p.scheme in ('http', 'https') and p.port in (None, 80, 443) and not p.username and bool(p.hostname) and public_host(p.hostname)
    except ValueError:
        return False


class Guard(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not allowed(newurl):
            raise urllib.error.URLError('izin verilmeyen adres')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def get(url, accept='tr,en;q=0.7'):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': accept})
    with urllib.request.build_opener(Guard).open(req, timeout=WAIT) as r:
        kind = r.headers.get_content_type()
        return r.read(READ_MAX).decode(r.headers.get_content_charset() or 'utf-8', 'replace'), kind


def get_json(url):
    return json.loads(get(url)[0])


Q = urllib.parse.quote


# ---------- kaynaklar: her biri [{ad, url, metin}] ----------
def wiki(q, lang='tr', n=2):
    base = 'https://%s.wikipedia.org/w/api.php?action=query&format=json&' % lang
    found = [x['title'] for x in (get_json(base + 'list=search&srlimit=%d&srsearch=%s' % (n, Q(q))).get('query') or {}).get('search') or []]

    def one(title):
        pages = (get_json(base + 'prop=extracts&explaintext=1&exintro=1&redirects=1&titles=%s' % Q(title)).get('query') or {}).get('pages') or {}
        text = essence(tidy(next(iter(pages.values()), {}).get('extract'), 20000), TEXT_MAX)
        return {'ad': 'Vikipedi: ' + title, 'url': 'https://%s.wikipedia.org/wiki/%s' % (lang, Q(title.replace(' ', '_'))), 'metin': text} if text else None
    with ThreadPoolExecutor(max(1, len(found))) as ex:
        return [x for x in ex.map(one, found) if x]


WHEN = re.compile(r"\b(released?|launch(ed)?|scheduled|delayed|çıkış\w*|çıktı|çıkacak|yayımlan\w*|piyasaya|ertelen\w*|duyurul\w*)\b.*\b(19|20)\d\d\b|\b(19|20)\d\d\b.*\b(released?|launch(ed)?|scheduled|çıkış\w*|çıktı|çıkacak|yayımlan\w*|piyasaya|ertelen\w*)\b", re.I)


def essence(text, most):
    """Uzun girisin en gerekli cumleleri: ilk ikisi, tarihli cikis / erteleme cumleleri, sonra yer kaldikca otekiler; sira bozulmaz"""
    parts = re.split(r'(?<=[.!?])\s+', text)
    keep, room = set(), most
    for i in sorted(range(len(parts)), key=lambda i: (0 if i < 2 else 1 if WHEN.search(parts[i]) else 2, i)):
        if len(parts[i]) < room:
            keep.add(i)
            room -= len(parts[i]) + 1
    return ' '.join(parts[i] for i in sorted(keep)) or text[:most]


def quiet(fn, *a):
    try:
        return fn(*a)
    except Exception:  # noqa: BLE001 - kaynak kapali / degismis: oteki kaynaklar yeter
        return None


def steam(q):
    items = get_json('https://store.steampowered.com/api/storesearch/?l=turkish&cc=TR&term=' + Q(q)).get('items') or []
    if not items:
        return []
    it = items[0]
    app = int(it['id'])
    p = it.get('price') or {}
    row = ['Steam fiyatı: %.2f %s%s' % (p['final'] / 100, p.get('currency', ''), ' (indirimsiz %.2f)' % (p['initial'] / 100) if p.get('initial') and p['initial'] != p['final'] else '')] if p.get('final') else []
    now = quiet(lambda: get_json('https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=%d' % app)['response']['player_count'])
    if now is not None:
        row.append("Şu an Steam'de oynayan: %d kişi" % now)
    news = quiet(lambda: get_json('https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?count=3&maxlength=300&format=json&appid=%d' % app)['appnews']['newsitems']) or []
    row += ['Haber (%s): %s. %s' % (day(x.get('date')), tidy(x.get('title'), 120), tidy(x.get('contents'), 250)) for x in news]
    return [{'ad': 'Steam: ' + tidy(it.get('name'), 80), 'url': 'https://store.steampowered.com/app/%d/' % app, 'metin': ' '.join(row)}] if row else []


def day(t):
    import datetime
    try:
        return datetime.datetime.fromtimestamp(int(t), datetime.timezone.utc).strftime('%d.%m.%Y')
    except (TypeError, ValueError, OSError, OverflowError):
        return '?'


def youtube(q, n=8):
    import ytdlp_run
    d = ytdlp_run.run('', ['--flat-playlist', '--dump-single-json', '--no-warnings', 'ytsearch%d:%s' % (n, q)], TOTAL_WAIT)
    d = json.loads(d) if isinstance(d, (str, bytes)) else d
    rows = ['- %s | %s | %s izlenme%s' % (tidy(e.get('title'), 110), tidy(e.get('channel') or e.get('uploader'), 50), e.get('view_count') if e.get('view_count') is not None else '?',
                                          ' | %d dk' % round(e['duration'] / 60) if e.get('duration') else '') for e in (d or {}).get('entries') or [] if e and e.get('title')]
    return [{'ad': 'YouTube araması: ' + q, 'url': 'https://www.youtube.com/results?search_query=' + urllib.parse.quote_plus(q), 'metin': '\n'.join(rows)}] if rows else []


def news(q):
    d = get_json('https://api.gdeltproject.org/api/v2/doc/doc?mode=artlist&format=json&maxrecords=8&sort=datedesc&timespan=1m&query=' + Q('"%s"' % q.replace('"', '')))
    rows = [{'ad': tidy(a.get('title'), 140), 'url': a.get('url') or '', 'metin': 'Haber başlığı (%s, %s): %s' % (a.get('domain', ''), str(a.get('seendate', ''))[:8], tidy(a.get('title'), 200))} for a in d.get('articles') or []]
    return rows[:5]


class Reader(html.parser.HTMLParser):
    """Sayfanin okunur yazisi: betik, menu ve alt bilgi disarida"""
    SKIP = {'script', 'style', 'nav', 'footer', 'header', 'noscript', 'svg', 'form', 'aside', 'template'}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.depth, self.out, self.title, self.in_title = 0, [], '', False

    def handle_starttag(self, tag, attrs):
        self.depth += tag in self.SKIP
        self.in_title = tag == 'title'

    def handle_endtag(self, tag):
        self.depth = max(0, self.depth - (tag in self.SKIP))
        self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data
        elif not self.depth and len(data.strip()) > 2:
            self.out.append(data.strip())


def page(url):
    if not allowed(url):
        return []
    text, kind = get(url)
    if kind not in ('text/html', 'application/xhtml+xml', 'text/plain'):
        return []
    r = Reader()
    r.feed(text)
    body = tidy(' '.join(r.out), PAGE_MAX)
    return [{'ad': tidy(r.title, 120) or urllib.parse.urlsplit(url).hostname, 'url': url, 'metin': body}] if body else []


# ---------- hepsi birden ----------
def research(kind, q, q_en='', links=()):
    """kind: bilgi | oyun | youtube | haber. Kaynaklar ayni anda sorulur; gec kalan beklenmez."""
    q, q_en = tidy(q, QUERY_MAX), tidy(q_en, QUERY_MAX)
    jobs = [(page, (u,)) for u in list(links)[:2]]
    if q:
        jobs += [(steam, (q_en or q,))] if kind == 'oyun' else []
        jobs += [(youtube, (q,))] if kind in ('youtube', 'oyun') else []
        jobs += [(news, (q_en or q,))] if kind in ('haber', 'oyun') else []
        jobs += [(wiki, (q, 'tr', 2 if kind == 'bilgi' else 1)), (wiki, (q_en or q, 'en', 2 if kind in ('bilgi', 'haber') else 1))] if kind != 'youtube' else []
    if not jobs:
        return []
    ex = ThreadPoolExecutor(len(jobs))
    runs = [ex.submit(quiet, fn, *a) for fn, a in jobs]
    wait(runs, timeout=TOTAL_WAIT)
    ex.shutdown(wait=False, cancel_futures=True)
    out = []
    for r in runs:
        out += (r.result() or []) if r.done() else []
    return out


def links_in(text):
    return [u.rstrip('.,;:!?') for u in LINK_RE.findall(str(text or ''))][:2]
