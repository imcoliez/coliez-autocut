"""Coliez Studio guncelleme imzasi (RSA-3072, PKCS#1 v1.5, SHA-256). Ek kutuphane gerektirmez.

    python -I tools/sign_key.py            -> anahtar yoksa uretir, ortak anahtari (XML) yazdirir
    python -I tools/sign_key.py --public   -> yalnizca ortak anahtari yazdirir

Gizli anahtar DEPONUN DISINDA durur: %USERPROFILE%\\.coliez-signing\\update_key.xml
(COLIEZ_SIGNING_KEY ortam degiskeniyle baska yer verilebilir). Asla commit edilmez; yedegini
cevrimdisi bir yerde (USB bellek vb.) sakla. Kaybolursa eski kurulumlar yeni surumleri kabul etmez.

Ortak anahtar (Modulus + Exponent) scripts/update-extension.ps1 ve installer/Kurulum.cs icine gomulur;
.NET'in RSACryptoServiceProvider.FromXmlString bicimidir (PowerShell 5.1 ve C# ile dogrulanir).
"""
import base64
import hashlib
import os
import re
import secrets
import subprocess
import sys

BITS = 3072
E = 65537
# SHA-256 DigestInfo oneki (RFC 8017, 9.2 notu)
SHA256_PREFIX = bytes.fromhex("3031300d060960864801650304020105000420")
SMALL_PRIMES = [p for p in range(3, 2000, 2) if all(p % q for q in range(3, int(p ** 0.5) + 1, 2))]


def key_path():
    p = os.environ.get("COLIEZ_SIGNING_KEY")
    if p:
        return p
    return os.path.join(os.path.expanduser("~"), ".coliez-signing", "update_key.xml")


def _probable_prime(n, rounds=64):
    for p in SMALL_PRIMES:
        if n % p == 0:
            return n == p
    d, s = n - 1, 0
    while d % 2 == 0:
        d //= 2
        s += 1
    for _ in range(rounds):
        a = secrets.randbelow(n - 3) + 2
        x = pow(a, d, n)
        if x in (1, n - 1):
            continue
        for _ in range(s - 1):
            x = pow(x, 2, n)
            if x == n - 1:
                break
        else:
            return False
    return True


def _prime(bits):
    while True:
        c = secrets.randbits(bits) | (3 << (bits - 2)) | 1   # en ust iki bit 1: carpim tam BITS uzunlukta olsun
        if (c - 1) % E and _probable_prime(c):
            return c


def _b(n, size=None):
    size = size or (n.bit_length() + 7) // 8
    return n.to_bytes(size, "big")


def _b64(n, size=None):
    return base64.b64encode(_b(n, size)).decode()


def generate():
    while True:
        p, q = _prime(BITS // 2), _prime(BITS // 2)
        if p == q:
            continue
        n = p * q
        if n.bit_length() != BITS:
            continue
        phi = (p - 1) * (q - 1)
        d = pow(E, -1, phi)
        if p < q:
            p, q = q, p
        half = BITS // 16
        return ("<RSAKeyValue><Modulus>%s</Modulus><Exponent>%s</Exponent><P>%s</P><Q>%s</Q><DP>%s</DP><DQ>%s</DQ>"
                "<InverseQ>%s</InverseQ><D>%s</D></RSAKeyValue>") % (
            _b64(n), _b64(E), _b64(p, half), _b64(q, half), _b64(d % (p - 1), half), _b64(d % (q - 1), half),
            _b64(pow(q, -1, p), half), _b64(d, BITS // 8))


def _field(xml, name):
    m = re.search("<%s>([^<]+)</%s>" % (name, name), xml)
    if not m:
        raise ValueError("anahtarda %s yok" % name)
    return int.from_bytes(base64.b64decode(m.group(1)), "big")


def load_private(path=None):
    path = path or key_path()
    if not os.path.exists(path):
        raise FileNotFoundError(path)
    with open(path, encoding="utf-8") as f:
        xml = f.read()
    return {k: _field(xml, k) for k in ("Modulus", "Exponent", "D", "P", "Q", "DP", "DQ", "InverseQ")}


def public_xml(key):
    return "<RSAKeyValue><Modulus>%s</Modulus><Exponent>%s</Exponent></RSAKeyValue>" % (
        _b64(key["Modulus"]), _b64(key["Exponent"]))


def _em(data, k):
    t = SHA256_PREFIX + hashlib.sha256(data).digest()
    return b"\x00\x01" + b"\xff" * (k - len(t) - 3) + b"\x00" + t


def sign(data, key):
    n = key["Modulus"]
    k = (n.bit_length() + 7) // 8
    m = int.from_bytes(_em(data, k), "big")
    # CRT ile imza, sonra ortak anahtarla kendini dogrula (hatali imza asla yayinlanmasin)
    s1 = pow(m, key["DP"], key["P"])
    s2 = pow(m, key["DQ"], key["Q"])
    h = (key["InverseQ"] * (s1 - s2)) % key["P"]
    s = s2 + h * key["Q"]
    if pow(s, key["Exponent"], n) != m:
        raise RuntimeError("imza dogrulanamadi")
    return _b(s, k)


def verify(data, sig, key):
    n = key["Modulus"]
    k = (n.bit_length() + 7) // 8
    if len(sig) != k:
        return False
    return pow(int.from_bytes(sig, "big"), key["Exponent"], n) == int.from_bytes(_em(data, k), "big")


def _protect(path):
    # yalnizca bu kullanici okuyabilsin (Windows)
    if os.name != "nt":
        os.chmod(path, 0o600)
        return
    sysdir = os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "System32")
    out = subprocess.run([os.path.join(sysdir, "whoami.exe"), "/user", "/fo", "csv", "/nh"],
                         capture_output=True, text=True, check=False).stdout
    m = re.search(r'"(S-1-[0-9-]+)"', out)
    if not m:
        raise RuntimeError("kullanici SID'i bulunamadi; anahtar dosyasinin izinlerini elle kisitla: " + path)
    r = subprocess.run([os.path.join(sysdir, "icacls.exe"), path, "/inheritance:r", "/grant:r", "*" + m.group(1) + ":F"],
                       capture_output=True, text=True, check=False)
    if r.returncode != 0:
        raise RuntimeError("anahtar dosyasinin izinleri kisitlanamadi: " + r.stdout + r.stderr)


def main():
    path = key_path()
    if "--public" not in sys.argv and not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        xml = generate()
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(xml)
        _protect(path)
        print("Yeni gizli anahtar: " + path + "  (YEDEKLE, asla paylasma/commit etme)")
    key = load_private(path)
    probe = b"coliez-self-test"
    if not verify(probe, sign(probe, key), key):
        sys.exit("anahtar bozuk")
    print(public_xml(key))


if __name__ == "__main__":
    main()
