"""Ses ortami paketlerinin (Python tekerlekleri) GitHub yedegini hazirlar.

    python -I tools/wheel_backup.py <tekerlek klasoru> <cikis klasoru>

scripts/ai/locks/*.txt'deki her paket==surum icin klasordeki .whl dosyasini bulur, SHA256'sini alir,
yedek adiyla (asset: '+' yerine '_') cikis klasorune koyar; 1.9 GB'tan buyukleri .partN olarak boler.
scripts/ai/wheels.json yazilir: kurulum resmi kaynak olmazsa buradan indirip internetsiz kurar.
Sonra: gh release upload ai-1 <cikis klasoru>/* --clobber
"""
import glob
import hashlib
import json
import os
import re
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MIRROR = 'https://github.com/imcoliez/coliez-autocut/releases/download/ai-1/'
PART_MAX = 1900 << 20
CHUNK = 8 << 20


def norm(name):
    return re.sub(r'[-_.]+', '_', name).lower()


def wheel_key(fn):
    parts = os.path.basename(fn).split('-')
    return norm(parts[0]), parts[1].lower()


def lock_pins(path):
    pins = []
    for line in open(path, encoding='utf-8'):
        m = re.match(r'^([A-Za-z0-9_.\-]+)(?:\[[^\]]*\])?==([^\s;]+)', line.strip())
        if m:
            pins.append((norm(m.group(1)), m.group(2).lower()))
    return pins


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as fh:
        for b in iter(lambda: fh.read(CHUNK), b''):
            h.update(b)
    return h.hexdigest()


def split(src, out, asset, parts):
    per = -(-os.path.getsize(src) // parts)
    with open(src, 'rb') as fh:
        for i in range(1, parts + 1):
            left = per
            with open(os.path.join(out, '%s.part%d' % (asset, i)), 'wb') as o:
                while left > 0:
                    b = fh.read(min(CHUNK, left))
                    if not b:
                        break
                    o.write(b)
                    left -= len(b)


def main(whdir, out):
    os.makedirs(out, exist_ok=True)
    wheels = {wheel_key(f): f for f in glob.glob(os.path.join(whdir, '*.whl'))}
    locks, need = {}, {}
    for lp in sorted(glob.glob(os.path.join(ROOT, 'scripts', 'ai', 'locks', '*.txt'))):
        names = []
        for pin in lock_pins(lp):
            f = wheels.get(pin)
            if not f:
                sys.exit('tekerlek yok: %s==%s (%s)' % (pin[0], pin[1], os.path.basename(lp)))
            names.append(os.path.basename(f))
            need[os.path.basename(f)] = f
        locks[os.path.splitext(os.path.basename(lp))[0]] = names
    files = []
    for name in sorted(need):
        src = need[name]
        size = os.path.getsize(src)
        asset = name.replace('+', '_')
        parts = -(-size // PART_MAX) if size > PART_MAX else 0
        files.append({'file': name, 'asset': asset, 'size': size, 'sha256': sha256(src), 'parts': parts})
        if parts:
            split(src, out, asset, parts)
        else:
            shutil.copyfile(src, os.path.join(out, asset))
        print('ok', name, flush=True)
    doc = {'mirror': MIRROR, 'files': files, 'locks': locks}
    json.dump(doc, open(os.path.join(ROOT, 'scripts', 'ai', 'wheels.json'), 'w', encoding='utf-8'), indent=1)
    print('toplam %.1f GB, %d dosya' % (sum(f['size'] for f in files) / 2 ** 30, len(files)))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
