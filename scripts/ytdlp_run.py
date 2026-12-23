"""yt-dlp'yi calistirir. YouTube degisip sabit surum bozulursa resmi yeni surum ayri dosyaya iner ve denenir.

Sabit surum hicbir zaman silinmez: yeni surum calismazsa atilir, eskisiyle devam edilir. Internet yoksa ya da kanal
yoksa indirme denenmez. Eklentide "en son surum" indiren tek yer burasidir (docs/GELISTIRICI.md, bolum 4).
"""
import hashlib
import json
import os
import re
import subprocess
import threading
import time
import urllib.request

OFFICIAL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/'
NEW_NAME, MARK = 'yt-dlp-yeni.exe', 'yt-dlp-yeni.txt'
RETRY_SEC = 24 * 3600        # basarisiz deneme gunde en cok bir kez tekrarlanir
MAX_BYTES = 80 * 1024 * 1024
NET_RE = re.compile(r'getaddrinfo|urlopen error|timed out|Unable to download (?:API|webpage).*(?:resolve|connect)|Failed to resolve', re.I)
GONE_RE = re.compile(r'404|not exist|not found|unavailable', re.I)
_lock = threading.Lock()


class YtdlpError(RuntimeError):
    """Mesaj: yt-dlp'nin ham hata metni."""


def _call(exe, args, timeout):
    try:
        r = subprocess.run([exe] + args, capture_output=True, timeout=timeout, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    except subprocess.TimeoutExpired:
        raise YtdlpError('timed out') from None
    except OSError as e:
        raise YtdlpError('yt-dlp baslatilamadi: %s' % e) from None
    if r.returncode != 0:
        raise YtdlpError(r.stderr.decode('utf-8', 'replace'))
    try:
        return json.loads(r.stdout.decode('utf-8'))
    except ValueError:
        raise YtdlpError('yt-dlp cevabi okunamadi') from None


def _get(url, cap):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, timeout=60) as r:
        if not r.geturl().lower().startswith('https://'):
            raise OSError('guvensiz adres')
        data = r.read(cap + 1)
    if len(data) > cap:
        raise OSError('dosya cok buyuk')
    return data


def expected_sha(sums):
    m = re.search(r'^([0-9a-f]{64})\s+\*?yt-dlp\.exe\s*$', sums, re.M | re.I)
    return m.group(1).lower() if m else ''


def _tried_lately(folder):
    try:
        return time.time() - os.path.getmtime(os.path.join(folder, MARK)) < RETRY_SEC
    except OSError:
        return False


def _download(folder):
    """Resmi son surum, yayinci ozetiyle dogrulanir. Olmazsa OSError."""
    want = expected_sha(_get(OFFICIAL + 'SHA2-256SUMS', 1024 * 1024).decode('utf-8', 'replace'))
    data = _get(OFFICIAL + 'yt-dlp.exe', MAX_BYTES)
    if not want or hashlib.sha256(data).hexdigest() != want:
        raise OSError('yt-dlp ozeti uyusmuyor')
    new = os.path.join(folder, NEW_NAME)
    with open(new + '.tmp', 'wb') as f:
        f.write(data)
    os.replace(new + '.tmp', new)
    return new


def _renew(folder, args, timeout, before):
    """Yeni surumu indirip dener; calismazsa siler ve None doner. Ayni anda tek is parcacigi indirir."""
    new = os.path.join(folder, NEW_NAME)
    with _lock:
        if not before and os.path.exists(new):      # bu arada baska is parcacigi indirdi
            return _call(new, args, timeout)
        if _tried_lately(folder):
            return None
        try:
            with open(os.path.join(folder, MARK), 'w', encoding='ascii') as f:
                f.write(time.strftime('%Y-%m-%d'))
            _download(folder)
            return _call(new, args, timeout)
        except (OSError, YtdlpError):
            try:
                os.remove(new)
            except OSError:
                pass
            return None


def run(ytdlp, args, timeout=60):
    """yt-dlp ciktisi (JSON). Hata: YtdlpError."""
    folder = os.path.dirname(os.path.abspath(ytdlp))
    new = os.path.join(folder, NEW_NAME)
    before = os.path.exists(new)
    err = None
    for exe in ([new] if before else []) + [ytdlp]:
        try:
            return _call(exe, args, timeout)
        except YtdlpError as e:
            err = e
            if NET_RE.search(str(e)) or GONE_RE.search(str(e)):
                raise
    got = _renew(folder, args, timeout, before)
    if got is None:
        raise err
    return got
