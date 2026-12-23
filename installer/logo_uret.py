"""Uygulama logosunun butun kopyalarini tek kaynaktan (img/logo.svg) uretir. Kullanim: python installer/logo_uret.py  (Pillow + Edge ya da Chrome)

logo.png (1024), logo.ico icin kucuk boy cizimi logo_kucuk.png (yalnizca yuz: 32 px altinda ekran ve kol secilmez),
img/logo.png, res/logo.png ve kurulum ekraninda oynayan res/logo_anim.png (8 sutunda KARE adet kare, 4 saniyelik dongu)."""
import os
import re
import subprocess
import tempfile

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
KARE, BOY, SANIYE = 48, 144, 4.0
POSE = 1.35   # duran logonun ani: gozler onde, oynatma cizgisi yuzun solunda
FACE = '40 44 176 156'
BROWSERS = [os.path.join(os.environ.get(k, ''), p) for k in ('ProgramFiles(x86)', 'ProgramFiles') for p in (r'Microsoft\Edge\Application\msedge.exe', r'Google\Chrome\Application\chrome.exe')]


def at(svg, t, small=False):
    """SVG'nin t. saniyedeki donmus hali."""
    svg = re.sub(r'(\.[\w-]+)\{animation-delay:(-?[\d.]+)s\}', lambda m: '%s{animation-delay:%.3fs!important}' % (m.group(1), float(m.group(2)) - t), svg)
    svg = re.sub(r'(steps\(1\)) (-[\d.]+)s', lambda m: '%s %.3fs' % (m.group(1), float(m.group(2)) - t), svg)
    css = '*{animation-play-state:paused!important}.lg-cizgi,.lg-bas,.lg-goz,.lg-kapak,.lg-kol,.lg-t1,.lg-yayin,.lg-ses{animation-delay:%.3fs}' % -t
    if small:
        css += '.lg-ekran,.lg-kol,.lg-yayin,.lg-mik{display:none}'
        svg = svg.replace('viewBox="0 0 256 256"', 'viewBox="%s"' % FACE)
    return svg.replace('</style>', css + '</style>')


def shoot(cells, size, cols):
    """SVG'leri tek sayfada yan yana cizdirir (saydam zemin)."""
    exe = next(b for b in BROWSERS if os.path.isfile(b))
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
        for i, c in enumerate(cells):
            with open(os.path.join(d, '%d.svg' % i), 'w', encoding='utf-8') as f:
                f.write(c)
        page, out = os.path.join(d, 'p.html'), os.path.join(d, 'o.png')
        with open(page, 'w', encoding='utf-8') as f:
            f.write('<body style="margin:0;display:grid;align-content:start;grid-auto-rows:%dpx;grid-template-columns:repeat(%d,%dpx)">' % (size, cols, size) + ''.join('<img src="%d.svg" width=%d height=%d>' % (i, size, size) for i in range(len(cells))))
        rows = -(-len(cells) // cols)
        subprocess.run([exe, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000', '--virtual-time-budget=500', '--user-data-dir=' + os.path.join(d, 'u'),
                        '--screenshot=' + out, '--window-size=%d,%d' % (cols * size, rows * size + 200), 'file:///' + page.replace('\\', '/')], check=True, capture_output=True, timeout=60)
        return Image.open(out).convert('RGBA').crop((0, 0, cols * size, rows * size))


def main():
    with open(os.path.join(ROOT, 'img', 'logo.svg'), encoding='utf-8') as f:
        svg = f.read()
    big = shoot([at(svg, POSE)], 1024, 1)
    big.save(os.path.join(HERE, 'logo.png'), optimize=True)
    shoot([at(svg, POSE, True)], 512, 1).save(os.path.join(HERE, 'logo_kucuk.png'), optimize=True)
    for folder in (os.path.join(ROOT, 'img'), os.path.join(HERE, 'res')):
        big.resize((128, 128), Image.LANCZOS).save(os.path.join(folder, 'logo.png'), optimize=True)
    shoot([at(svg, i * SANIYE / KARE) for i in range(KARE)], BOY, 8).save(os.path.join(HERE, 'res', 'logo_anim.png'), optimize=True)


if __name__ == '__main__':
    main()
