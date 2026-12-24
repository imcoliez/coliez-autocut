"""Coliez AutoCut sürüm paketleri.

    python -I tools/release.py            -> dist/ altına 3 dosya üretir:
        ColiezAutoCut.zip          tam kurulum (Kur.bat + yedek ffmpeg), yeni bilgisayarlar için
        ColiezAutoCut-update.zip   panelin / Kur.bat'ın kendini güncellerken indirdiği küçük paket
        version.json               panelin "güncelleme var mı" diye baktığı dosya

Paketlemeden once butun testler calisir (tests/*.test.js ve tests/test_*.py); biri bile kalirsa ya da node bulunamazsa
dist/ klasorune dokunulmadan durulur. Atlama secenegi bilerek yoktur. Node: NODE ortam degiskeni ya da PATH.

Guncelleme imzasi: version.json, update zip'inin SHA256'si + surum + tarih iceren imzali bir JSON tasir
(RSA-3072, gizli anahtar deponun disinda: tools/sign_key.py). Anahtar yoksa paket uretilmez.
Panel/Kur.bat imzayi, ozeti ve surumu dogrulamadan hicbir guncellemeyi kurmaz.

Sonra: powershell -File installer/build.ps1 (exe'yi derler ve SHA256SUMS.txt'yi exe ile yeniden yazar:
release.py --sums), ardindan gh release create v<sürüm> dist/* --title ... --notes-file dist/RELEASE_NOTES_SHA256.md
Sürüm numarası CSXS/manifest.xml'den okunur; main.js ve index.html ile aynı olmalı.
"""
import base64
import glob
import hashlib
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "dist")
SKIP_DIRS = {".git", "tests", "tools", "dist", "docs", "whisper", "__pycache__", "installer", "ses-denemesi"}
# ses-denemesi: kisisel ses ornekleri, herkese acik pakete asla girmez.
SKIP_FILES = {".debug", ".gitignore", "CLAUDE.md", "README.md", "README.en.md"}
SKIP_DIRS |= {".coliez-signing"}
# gizli anahtar dosyalari pakete asla girmez (yanlislikla depoya konmus olsalar bile)
SECRET_PATTERNS = ("update_key", ".pem", ".key", ".pfx")


def is_secret(name):
    low = name.lower()
    return low.startswith("update_key") or low.endswith(SECRET_PATTERNS[1:])


def load_signer():
    # python -I betik klasorunu sys.path'e eklemez: sign_key.py'yi yoluyla yukle
    spec = importlib.util.spec_from_file_location("sign_key", os.path.join(ROOT, "tools", "sign_key.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(8 << 20), b""):
            h.update(b)
    return h.hexdigest()


def write_sums():
    """dist/ icindeki her yayin dosyasinin SHA256'si (exe dahil) + surum notlarina eklenecek metin."""
    names = sorted(n for n in os.listdir(DIST) if n.endswith((".zip", ".exe", ".json")))
    lines = ["%s  %s" % (sha256_file(os.path.join(DIST, n)).upper(), n) for n in names]
    with open(os.path.join(DIST, "SHA256SUMS.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines) + "\n")
    notes = ["## SHA256", "", "İndirdiğin dosyanın değiştirilmediğini doğrulamak için (PowerShell):",
             "`Get-FileHash .\\ColiezStudioKurulum.exe -Algorithm SHA256`", "", "```"] + lines + ["```", ""]
    with open(os.path.join(DIST, "RELEASE_NOTES_SHA256.md"), "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(notes))
    print("\n".join(lines))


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


TEST_TIMEOUT = 600
JS_TIMEOUT_MS = 180000   # takilan js testini node kendisi durdurur ve adini yazar
TEST_PARALLEL = 3


def find_node():
    env = os.environ.get("NODE")
    if env:
        return env if os.path.isfile(env) else shutil.which(env)
    return shutil.which("node")


def run_test(cmd):
    """(gecti mi, cikti). Klavye kapali; suresi dolan ya da baslamayan test kalmis sayilir."""
    # cikti dosyaya: boru olsaydi testten geride kalan bir alt surec sure dolsa da bekletirdi
    with tempfile.TemporaryFile() as out:
        try:
            p = subprocess.Popen(cmd, cwd=ROOT, stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT)
        except OSError as e:
            return False, str(e)
        try:
            ok, note = p.wait(TEST_TIMEOUT) == 0, ""
        except subprocess.TimeoutExpired:
            if os.name == "nt":
                subprocess.run(["taskkill", "/PID", str(p.pid), "/T", "/F"], capture_output=True, check=False)
            p.kill()
            p.wait()
            ok, note = False, "\nsure doldu (%d sn)" % TEST_TIMEOUT
        out.seek(0)
        return ok, out.read().decode("utf-8", "replace") + note


def failed_tests():
    """Kalan testlerin adlari; hepsi gectiyse bos liste."""
    node = find_node()
    if not node:
        sys.exit("node bulunamadi: testler calistirilamadi, paket uretilmedi. node'u PATH'e ekle ya da NODE degiskenine yolunu yaz.")
    js = sorted(glob.glob(os.path.join(glob.escape(ROOT), "tests", "*.test.js")))
    py = sorted(glob.glob(os.path.join(glob.escape(ROOT), "tests", "test_*.py")))
    if not js or not py:
        sys.exit("tests/ klasorunde test bulunamadi: paket uretilmedi.")
    bad = []
    ok, out = run_test([node, "--test", "--test-reporter=tap", "--test-timeout=%d" % JS_TIMEOUT_MS] + js)
    if not ok:
        names = re.findall(r"^\s*not ok \d+ - (.+?)\s*$", out, re.M)
        bad += ["js: " + n for n in names] or ["js: node --test: " + out.strip()[-500:]]
    with ThreadPoolExecutor(TEST_PARALLEL) as pool:
        for path, (ok, out) in zip(py, pool.map(lambda p: run_test([sys.executable, "-X", "utf8", "-I", p]), py)):
            if not ok:
                bad.append("%s: %s" % (os.path.basename(path), (out.strip().splitlines() or ["(cikti yok)"])[-1]))
    return bad


def require_tests():
    print("Testler calisiyor...", flush=True)
    bad = failed_tests()
    if bad:
        sys.exit("PAKET URETILMEDI, kalan testler (%d):\n  %s" % (len(bad), "\n  ".join(bad)))
    print("Butun testler gecti.", flush=True)


def files(skip_extra=()):
    for base, dirs, names in os.walk(ROOT):
        rel_base = os.path.relpath(base, ROOT)
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS and os.path.join(rel_base, d).replace("\\", "/").lstrip("./") not in skip_extra]
        for n in names:
            if n in SKIP_FILES or n.endswith((".zip", ".pyc")) or is_secret(n):
                continue
            rel = os.path.normpath(os.path.join(rel_base, n)).replace("\\", "/")
            if rel in skip_extra:
                continue
            yield rel


def make_zip(path, rels, extra_keep=False, extra=None):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for rel in rels:
            z.write(os.path.join(ROOT, rel), "ColiezAutoCut/" + rel)
        if extra_keep:
            z.writestr("ColiezAutoCut/whisper/.keep", "")
        for name, data in (extra or {}).items():
            z.writestr("ColiezAutoCut/" + name, data)
    return os.path.getsize(path)


def embedded_keys(rel):
    return set(re.findall(r"<RSAKeyValue><Modulus>[A-Za-z0-9+/=]+</Modulus><Exponent>[A-Za-z0-9+/=]+</Exponent></RSAKeyValue>", read(rel)))


def check_key(signer, key):
    """Gizli anahtar depo icinde olamaz; ortak kismi guncelleyicide ve kurulumda gomulu anahtarlardan biri olmali."""
    kp = os.path.realpath(signer.key_path())
    root = os.path.realpath(ROOT)
    if os.path.commonpath([kp.lower(), root.lower()]) == root.lower():
        sys.exit("Imza anahtari depo klasorunun icinde (%s): disari (~/.coliez-signing) tasi." % kp)
    pub = signer.public_xml(key)
    for rel in ("scripts/common.ps1", "installer/Kurulum.cs"):
        keys = embedded_keys(rel)
        if len(keys) < 2:
            sys.exit("%s icinde iki ortak anahtar (asil + yedek) bulunamadi." % rel)
        if pub not in keys:
            sys.exit("Imza anahtari %s icindeki ortak anahtarlarla eslesmiyor: bu paketi kimse kuramaz." % rel)


def main():
    if "--sums" in sys.argv:
        write_sums()
        return
    v = version()
    require_tests()
    signer = load_signer()
    try:
        key = signer.load_private()
    except FileNotFoundError as e:
        sys.exit("Imza anahtari yok (%s): once python -I tools/sign_key.py (ya da yedekteki anahtari geri koy)." % e)
    check_key(signer, key)
    os.makedirs(DIST, exist_ok=True)
    for n in os.listdir(DIST):
        os.remove(os.path.join(DIST, n))
    full = list(files())
    if "bin/ffmpeg.exe" not in full:
        print("Uyarı: bin/ffmpeg.exe yok; tam pakette yedek ffmpeg olmayacak (Kur.bat yine de indirir).")
    upd = [r for r in full if not r.startswith("bin/") and r != "Kur.bat"]
    # Kur.bat yolu: install.ps1 kopyalamadan once paketteki her dosyayi bu imzali listeyle dogrular
    listed = {rel: sha256_file(os.path.join(ROOT, rel)) for rel in full}
    listed["whisper/.keep"] = hashlib.sha256(b"").hexdigest()
    pkg = json.dumps({"app": "ColiezAutoCut", "kind": "package", "version": v, "files": listed},
                     sort_keys=True, separators=(",", ":")).encode("utf-8")
    pkg_sig = json.dumps({"payload": base64.b64encode(pkg).decode(),
                          "sig": base64.b64encode(signer.sign(pkg, key)).decode()})
    a = make_zip(os.path.join(DIST, "ColiezAutoCut.zip"), full, extra_keep=True, extra={"package.sig.json": pkg_sig})
    b = make_zip(os.path.join(DIST, "ColiezAutoCut-update.zip"), upd)
    date = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    hashes = {n: sha256_file(os.path.join(DIST, n)) for n in ("ColiezAutoCut.zip", "ColiezAutoCut-update.zip")}
    # imzalanan icerik: uygulama, surum, tarih ve paketlerin SHA256'si (bayt bayt bu metin imzalanir)
    payload = json.dumps({"app": "ColiezAutoCut", "version": v, "date": date, "files": hashes},
                         sort_keys=True, separators=(",", ":")).encode("utf-8")
    sig = signer.sign(payload, key)
    info = {"version": v, "date": date,
            "payload": base64.b64encode(payload).decode(), "sig": base64.b64encode(sig).decode()}
    with open(os.path.join(DIST, "version.json"), "w", encoding="utf-8") as f:
        json.dump(info, f)
    print(f"v{v}: ColiezAutoCut.zip {a / 1e6:.1f} MB ({len(full)} dosya), update {b / 1e3:.0f} KB ({len(upd)} dosya), imzali")
    # herkes indirdigi dosyanin degistirilmedigini dogrulayabilsin diye SHA256 ozetleri (exe build.ps1'den sonra eklenir)
    write_sums()


if __name__ == "__main__":
    main()
