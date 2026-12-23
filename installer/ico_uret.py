"""logo.png -> logo.ico. Kucuk boyutlar klasik (BMP) bicimde, yalnizca 256 px PNG: Windows'un standart duzeni.
Hepsi PNG olunca bazi programlar (ör. tarayicinin indirme listesi) simgeyi gosteremeyebiliyor.

    python installer/ico_uret.py      (Pillow gerekir)
"""
import io
import os
import struct

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SIZES = (16, 20, 24, 32, 40, 48, 64, 128, 256)


def bmp_entry(im):
    """32 bit DIB: baslik (yukseklik iki kat: renk + maske), alttan uste BGRA satirlar, 1 bitlik saydamlik maskesi."""
    n = im.width
    rgba = im.tobytes()
    rows, mask = [], []
    for y in range(n - 1, -1, -1):
        line = rgba[y * n * 4:(y + 1) * n * 4]
        rows.append(b''.join(bytes((line[i + 2], line[i + 1], line[i], line[i + 3])) for i in range(0, n * 4, 4)))
        bits = ''.join('1' if line[i + 3] == 0 else '0' for i in range(0, n * 4, 4))
        bits += '0' * (-n % 32)
        mask.append(int(bits, 2).to_bytes(len(bits) // 8, 'big'))
    body = b''.join(rows) + b''.join(mask)
    return struct.pack('<IiiHHIIiiII', 40, n, n * 2, 1, 32, 0, len(body), 0, 0, 0, 0) + body


def png_entry(im):
    b = io.BytesIO()
    im.save(b, 'PNG', optimize=True)
    return b.getvalue()


def main():
    logo, face = (Image.open(os.path.join(HERE, f)).convert('RGBA') for f in ('logo.png', 'logo_kucuk.png'))   # kucuk boyda yalnizca yuz
    data = []
    for n in SIZES:
        im = (logo if n > 32 else face).resize((n, n), Image.LANCZOS)
        data.append(png_entry(im) if n >= 256 else bmp_entry(im))
    off = 6 + 16 * len(SIZES)
    head = struct.pack('<HHH', 0, 1, len(SIZES))
    for n, d in zip(SIZES, data):
        head += struct.pack('<BBBBHHII', n % 256, n % 256, 0, 0, 1, 32, len(d), off)
        off += len(d)
    with open(os.path.join(HERE, 'logo.ico'), 'wb') as f:
        f.write(head + b''.join(data))


if __name__ == '__main__':
    main()
