"""Coliez AutoCut sürüm paketleri.

    python -I tools/release.py            -> dist/ altına 3 dosya üretir:
        ColiezAutoCut.zip          tam kurulum (Kur.bat + yedek ffmpeg), yeni bilgisayarlar için
        ColiezAutoCut-update.zip   panelin / Kur.bat'ın kendini güncellerken indirdiği küçük paket
        version.json               panelin "güncelleme var mı" diye baktığı dosya

Sonra: gh release create v<sürüm> dist/* --title ... --notes ...
Sürüm numarası CSXS/manifest.xml'den okunur; main.js ve index.html ile aynı olmalı.
"""
import hashlib
import json
import os
import re
import sys
import zipfile
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "dist")
SKIP_DIRS = {".git", "tests", "tools", "dist", "docs", "whisper", "__pycache__"}
SKIP_FILES = {".debug", ".gitignore", "CLAUDE.md", "README.md"}


def read(rel):
    with open(os.path.join(ROOT, rel), encoding="utf-8-sig") as f:
        return f.read()


def version():
    v = re.search(r'ExtensionBundleVersion="([\d.]+)"', read("CSXS/manifest.xml")).group(1)
    js = re.search(r"const VERSION = '([\d.]+)'", read("js/main.js")).group(1)
    html = re.search(r"<small>v([\d.]+)</small>", read("index.html")).group(1)
    if not (v == js == html):
        sys.exit(f"Sürüm uyuşmuyor: manifest {v}, main.js {js}, index.html {html}")
    return v


def files(skip_extra=()):
    for base, dirs, names in os.walk(ROOT):
        rel_base = os.path.relpath(base, ROOT)
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS and os.path.join(rel_base, d).replace("\\", "/").lstrip("./") not in skip_extra]
        for n in names:
            if n in SKIP_FILES or n.endswith((".zip", ".pyc")):
                continue
            rel = os.path.normpath(os.path.join(rel_base, n)).replace("\\", "/")
            if rel in skip_extra:
                continue
            yield rel


def make_zip(path, rels, extra_keep=False):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for rel in rels:
            z.write(os.path.join(ROOT, rel), "ColiezAutoCut/" + rel)
        if extra_keep:
            z.writestr("ColiezAutoCut/whisper/.keep", "")
    return os.path.getsize(path)


def main():
    v = version()
    os.makedirs(DIST, exist_ok=True)
    for n in os.listdir(DIST):
        os.remove(os.path.join(DIST, n))
    full = list(files())
    if "bin/ffmpeg.exe" not in full:
        print("Uyarı: bin/ffmpeg.exe yok; tam pakette yedek ffmpeg olmayacak (Kur.bat yine de indirir).")
    upd = [r for r in full if not r.startswith("bin/") and r != "Kur.bat"]
    a = make_zip(os.path.join(DIST, "ColiezAutoCut.zip"), full, extra_keep=True)
    b = make_zip(os.path.join(DIST, "ColiezAutoCut-update.zip"), upd)
    info = {"version": v, "date": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
    with open(os.path.join(DIST, "version.json"), "w", encoding="utf-8") as f:
        json.dump(info, f)
    # herkes indirdigi dosyanin degistirilmedigini dogrulayabilsin diye SHA256 ozetleri
    sums = []
    for n in ("ColiezAutoCut.zip", "ColiezAutoCut-update.zip"):
        with open(os.path.join(DIST, n), "rb") as f:
            sums.append(f"{hashlib.sha256(f.read()).hexdigest().upper()}  {n}")
    with open(os.path.join(DIST, "SHA256SUMS.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(sums) + "\n")
    print(f"v{v}: ColiezAutoCut.zip {a / 1e6:.1f} MB ({len(full)} dosya), update {b / 1e3:.0f} KB ({len(upd)} dosya)")
    print("\n".join(sums))


if __name__ == "__main__":
    main()
