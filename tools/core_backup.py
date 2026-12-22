"""Temel bilesenlerin (uv, ffmpeg, whisper.cpp, ggml modelleri) GitHub yedegini hazirlar.

    python -I tools/core_backup.py <cikis klasoru>

scripts/ai/core.json'daki her dosyayi resmi adresinden indirir, SHA256'sini dogrular ve yedek adiyla
(core.json > mirror) cikis klasorune koyar. Sonra: gh release upload ai-1 <cikis klasoru>/* --clobber
"""
import hashlib
import json
import os
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHUNK = 8 << 20


def fetch(url, dest, sha):
    if not url.startswith("https://"):
        raise ValueError("yalnizca https: " + url)
    h = hashlib.sha256()
    tmp = dest + ".part"
    req = urllib.request.Request(url, headers={"User-Agent": "ColiezAutoCut-Backup"})
    with urllib.request.urlopen(req, timeout=60) as r, open(tmp, "wb") as f:
        for b in iter(lambda: r.read(CHUNK), b""):
            h.update(b)
            f.write(b)
    if h.hexdigest() != sha:
        os.remove(tmp)
        raise ValueError("SHA256 uyusmuyor: " + url)
    os.replace(tmp, dest)


def main(out):
    core = json.load(open(os.path.join(ROOT, "scripts", "ai", "core.json"), encoding="utf-8"))
    os.makedirs(out, exist_ok=True)
    for key, f in core.items():
        if not isinstance(f, dict) or "sha256" not in f:
            continue
        name = next(u for u in f["urls"] if u.startswith(core["mirror"])).rsplit("/", 1)[1]
        dest = os.path.join(out, name)
        if os.path.exists(dest) and os.path.getsize(dest) == f["size"]:
            print("var:", name)
            continue
        src = next(u for u in f["urls"] if not u.startswith(core["mirror"]))
        print("indiriliyor:", key, src)
        fetch(src, dest, f["sha256"])
    print("Sonra: gh release upload ai-1 \"%s\"/* --clobber" % out)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
