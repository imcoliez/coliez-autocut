"""yt-dlp'yi calistirir. YouTube degisip sabit surum bozulursa resmi yeni surum ayri dosyaya iner ve denenir.

Sabit surum hicbir zaman silinmez: yeni surum calismazsa atilir, eskisiyle devam edilir. Internet yoksa ya da kanal
yoksa indirme denenmez. Eklentide "en son surum" indiren tek yer burasidir (docs/GELISTIRICI.md, bolum 4).
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import job_object  # noqa: E402

OFFICIAL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/'
NEW_NAME, MARK = 'yt-dlp-yeni.exe', 'yt-dlp-yeni.txt'
RETRY_SEC = 24 * 3600        # basarisiz deneme gunde en cok bir kez tekrarlanir
MAX_BYTES = 80 * 1024 * 1024
NET_RE = re.compile(r'getaddrinfo|urlopen error|timed out|proxy|Connection (?:reset|refused|aborted)|WinError 100\d\d|Unable to download (?:API|webpage).*(?:resolve|connect)|Failed to resolve', re.I)
GONE_RE = re.compile(r'404|not exist|not found|unavailable', re.I)
NO_START = 'yt-dlp baslatilamadi'
_lock = threading.Lock()


class YtdlpError(RuntimeError):
    """Mesaj: yt-dlp'nin ham hata metni."""


def _call(exe, args, timeout):
    try:
        p, job = job_object.start([exe] + args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                             creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    except OSError as e:
        raise YtdlpError('%s: %s' % (NO_START, e)) from None
    # yt-dlp.exe asil isi bir alt surecte yapar: yalnizca kendisi kapatilirsa sure dolsa da alt surec bitene kadar beklenirdi
    try:
        out, err = p.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        raise YtdlpError('timed out') from None
    finally:
        job_object.close_job(job)
        if p.poll() is None:
            p.kill()
    if p.returncode != 0:
        raise YtdlpError(err.decode('utf-8', 'replace'))
    try:
        return json.loads(out.decode('utf-8'))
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
    """Yeni surumu indirip dener; calismazsa eski haline doner ve None verir. Ayni anda tek is parcacigi indirir.

    Daha once inmis calisan surum hata yuzunden kaybolmaz: hata tek bir videoya ozel ya da internet kesik olabilir."""
    new = os.path.join(folder, NEW_NAME)
    keep, swapped = new + '.eski', False
    with _lock:
        if not before and os.path.exists(new):      # bu arada baska is parcacigi indirdi
            return _call(new, args, timeout)
        if _tried_lately(folder):
            return None
        try:
            with open(os.path.join(folder, MARK), 'w', encoding='ascii') as f:
                f.write(time.strftime('%Y-%m-%d'))
            if before:
                shutil.copyfile(new, keep)
            _download(folder)
            swapped = True
            got = _call(new, args, timeout)
        except (OSError, YtdlpError):
            got = None
        try:
            if got is None and before and swapped:
                os.replace(keep, new)
            for f in ([keep] if before else []) + ([new] if got is None and not before else []) + [new + '.tmp']:
                if os.path.exists(f):
                    os.remove(f)
        except OSError:
            pass
        return got


def home():
    """Kurulumun yt-dlp'yi koydugu yer."""
    la = os.environ.get('LOCALAPPDATA') or os.path.join(os.path.expanduser('~'), 'AppData', 'Local')
    return os.path.join(la, 'ColiezAutoCut', 'runtime', 'tools', 'yt-dlp.exe')


def run(ytdlp, args, timeout=60):
    """yt-dlp ciktisi (JSON). Hata: YtdlpError. ytdlp bos olabilir (antivirus sildiyse): kurulum klasorune yenisi iner."""
    ytdlp, args = ytdlp or home(), ['--ignore-config'] + args      # kisinin kendi yt-dlp ayarlari ciktiyi bozmasin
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
