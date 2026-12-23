"""AI bilesenlerinin GitHub yedegini hazirlar: scripts/ai/manifest.json'daki her dosyayi yedek adiyla
(dest'teki / yerine __) bir klasore koyar; 2 GB'tan buyukleri manifest'teki 'parts' kadar parcaya boler.

    python -I tools/ai_backup.py <runtime klasoru> <cikis klasoru> [id ya da grup ...]
id / grup verilirse yalnizca onlar hazirlanir (or. paint: kapak cizen yapay zeka).
Sonra: gh release upload ai-1 <cikis klasoru>/* --clobber
"""
import hashlib
import json
import os
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHUNK = 8 << 20
LIMIT = 2 << 30   # GitHub surumlerinde tek dosya siniri


def main(rt, out, only=()):
    man = json.load(open(os.path.join(ROOT, 'scripts', 'ai', 'manifest.json'), encoding='utf-8'))
    files = [f for f in man['files'] if not only or f['id'] in only or f['group'] in only]
    if not files:
        sys.exit('manifest icinde yok: ' + ', '.join(only))
    for f in files:
        if -(-f['size'] // (f.get('parts') or 1)) >= LIMIT:
            sys.exit("parca 2 GB sinirini asiyor, 'parts' artirilmali: " + f['id'])
    os.makedirs(out, exist_ok=True)
    for f in files:
        src = os.path.join(rt, f['dest'])
        name = next(u for u in f['urls'] if u.startswith(man['mirror'])).rsplit('/', 1)[1]
        h = hashlib.sha256()
        with open(src, 'rb') as fh:
            for b in iter(lambda: fh.read(CHUNK), b''):
                h.update(b)
        if h.hexdigest() != f['sha256']:
            sys.exit('SHA256 uyusmuyor: ' + src)
        if not f.get('parts'):
            shutil.copyfile(src, os.path.join(out, name))
            print('ok', name, flush=True)
            continue
        size = os.path.getsize(src)
        per = -(-size // f['parts'])
        with open(src, 'rb') as fh:
            for i in range(1, f['parts'] + 1):
                left = per
                with open(os.path.join(out, '%s.part%d' % (name, i)), 'wb') as o:
                    while left > 0:
                        b = fh.read(min(CHUNK, left))
                        if not b:
                            break
                        o.write(b)
                        left -= len(b)
                print('ok', name, 'part', i, flush=True)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], sys.argv[3:])
