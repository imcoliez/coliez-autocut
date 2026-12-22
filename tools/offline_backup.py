"""Kurulumun disariya hic muhtac kalmamasi icin kalan parcalarin GitHub yedegini hazirlar.

    python -I tools/offline_backup.py <calisma klasoru> <hugging face hub klasoru>

- Python'un kendisi (uv'nin indirdigi python-build-standalone arsivleri): core.json > python
- faster-whisper paketleri (scripts/ai/fw-lock.txt, <calisma klasoru>/fw icindeki .whl dosyalari): core.json > fw_wheels
- Whisper konusma modelleri (hub klasorundeki sabit surumler): core.json > whisper_models.*.files
Her dosyanin SHA256'si core.json'a yazilir, yedek adiyla <calisma klasoru>/up'a konur.
Sonra: gh release upload ai-1 <calisma klasoru>/up/*
"""
import hashlib
import json
import os
import re
import shutil
import sys
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CORE = os.path.join(ROOT, 'scripts', 'ai', 'core.json')
LOCK = os.path.join(ROOT, 'scripts', 'ai', 'fw-lock.txt')
CHUNK = 8 << 20
PY_BASE = 'https://github.com/astral-sh/python-build-standalone/releases/download/'
PYTHONS = {'3.14': '20261201/cpython-3.14.10+20261201-x86_64-pc-windows-msvc-install_only_stripped.tar.gz',
           '3.12': '20261201/cpython-3.12.16+20261201-x86_64-pc-windows-msvc-install_only_stripped.tar.gz'}


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as fh:
        for b in iter(lambda: fh.read(CHUNK), b''):
            h.update(b)
    return h.hexdigest()


def put(src, up, asset):
    dst = os.path.join(up, asset)
    if not (os.path.exists(dst) and os.path.getsize(dst) == os.path.getsize(src)):
        try:
            if os.path.exists(dst):
                os.remove(dst)
            os.link(src, dst)
        except OSError:
            shutil.copyfile(src, dst)
    return {'asset': asset, 'size': os.path.getsize(src), 'sha256': sha256(src)}


def pythons(work, up):
    out = {}
    for ver, rel in PYTHONS.items():
        date, name = rel.split('/')
        url = PY_BASE + date + '/' + urllib.parse.quote(name)
        f = os.path.join(work, 'py', name)
        if not os.path.exists(f):
            urllib.request.urlretrieve(url, f + '.part')
            os.replace(f + '.part', f)
        out[ver] = {'path': rel, 'url': url, **put(f, up, 'core__' + name.replace('+', '_'))}
    return out


def fw_wheels(work, up):
    lock = open(LOCK, encoding='utf-8').read()
    hashes = set(re.findall(r'sha256:([0-9a-f]{64})', lock))
    out = []
    for name in sorted(os.listdir(os.path.join(work, 'fw'))):
        d = {'file': name, **put(os.path.join(work, 'fw', name), up, 'fw__' + name.replace('+', '_'))}
        if d['sha256'] not in hashes:
            sys.exit('kilitte olmayan paket: ' + name)
        out.append(d)
    return out


def models(core, hub, up):
    for name, m in core['whisper_models'].items():
        d = os.path.join(hub, 'models--' + m['repo'].replace('/', '--'), 'snapshots', m['rev'])
        m['files'] = [{'file': f, **put(os.path.realpath(os.path.join(d, f)), up, 'fwm__%s__%s' % (name, f))}
                      for f in sorted(os.listdir(d))]
        got = next(x for x in m['files'] if x['file'] == 'model.bin')
        if (got['sha256'], got['size']) != (m['sha256'], m['size']):
            sys.exit('model.bin sabit ozetle ayni degil: ' + name)


def main(work, hub):
    up = os.path.join(work, 'up')
    for d in ('py', 'fw', 'up'):
        os.makedirs(os.path.join(work, d), exist_ok=True)
    core = json.load(open(CORE, encoding='utf-8'))
    core['python'] = pythons(work, up)
    core['fw_wheels'] = {'python': '3.14', 'files': fw_wheels(work, up)}
    models(core, hub, up)
    with open(CORE, 'w', encoding='utf-8', newline='\n') as fh:
        json.dump(core, fh, ensure_ascii=False, indent=1)
    print('%d dosya, %.2f GB' % (len(os.listdir(up)), sum(os.path.getsize(os.path.join(up, f)) for f in os.listdir(up)) / 2 ** 30))


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
