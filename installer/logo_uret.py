"""Uygulama logosu: Chat Coliez figurunun yuzu (mavi, kulaklikli; figurun kendisi index.html'deki #maskot). Kullanim: python logo_uret.py [KLASOR]
logo.png uretir; ardindan ico_uret.py calistirilir, res\\ ve img\\ kopyalari kucultulur."""
import os
import sys

from PIL import Image, ImageDraw, ImageFilter

S, K = 1024, 4
NAVY, NAVY_UP = (10, 18, 38), (24, 44, 92)
BLUE, BLUE_UP, SHADE = (61, 111, 223), (92, 145, 255), (47, 91, 192)
BAND, PAD, PAD_LOW, WHITE = (157, 188, 255), (223, 233, 255), (178, 200, 246), (255, 255, 255)


def px(v):
    return int(round(v * K))


def curve(p, steps=80):
    """Kubik egri parcalari -> nokta listesi. p: [bas, (c1, c2, son), ...]"""
    out, a = [], p[0]
    for b, c, d in p[1:]:
        for i in range(steps):
            t = i / steps
            u = 1 - t
            out.append(tuple(u**3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t**3 * d[k] for k in (0, 1)))
        a = d
    return out + [a]


def fade(top, bottom, y0, y1):
    """Yukaridan asagi renk gecisi (S*K kare)."""
    col = Image.new('RGB', (1, S))
    for y in range(S):
        t = min(1, max(0, (y - y0) / (y1 - y0)))
        col.putpixel((0, y), tuple(round(a + (b - a) * t) for a, b in zip(top, bottom)))
    return col.resize((S * K, S * K), Image.BILINEAR)


def mask(draw):
    m = Image.new('L', (S * K, S * K), 0)
    draw(ImageDraw.Draw(m))
    return m


def head(cx, cy, r):
    """Figurun govdesi: ustu yuvarlak, alti hafif koseli."""
    q = lambda x, y: (cx + x * r, cy + y * r)
    return curve([q(0, -1), (q(.68, -1), q(1, -.6), q(1, 0)), (q(1, .62), q(.68, 1), q(0, 1)), (q(-.68, 1), q(-1, .62), q(-1, 0)), (q(-1, -.6), q(-.68, -1), q(0, -1))])


def logo():
    im = Image.new('RGBA', (S * K, S * K), (0, 0, 0, 0))
    box = [px(32), px(32), px(992), px(992)]
    tile = mask(lambda d: d.rounded_rectangle(box, px(224), fill=255))
    im.paste(fade(NAVY_UP, NAVY, 40, 900), (0, 0), tile)
    ImageDraw.Draw(im).rounded_rectangle(box, px(224), outline=(52, 92, 186), width=px(12))
    cx, cy, r = 512, 566, 306
    poly = [(x * K, y * K) for x, y in head(cx, cy, r)]
    # kulaklik bandi
    band = mask(lambda d: d.arc([px(cx - 346), px(146), px(cx + 346), px(146 + 760)], 180, 360, fill=255, width=px(66)))
    im.paste(Image.new('RGB', im.size, BAND), (0, 0), band)
    # yumusak golge + yuz
    m = mask(lambda d: d.polygon(poly, fill=255))
    soft = m.resize((S, S)).filter(ImageFilter.GaussianBlur(20)).resize(m.size).point(lambda v: v * 90 // 255)
    im.paste(Image.new('RGB', im.size, (4, 8, 20)), (0, px(20)), Image.composite(soft, Image.new('L', m.size, 0), tile))
    im.paste(fade(BLUE_UP, BLUE, 270, 640), (0, 0), m)
    d = ImageDraw.Draw(im)
    # kulakliklar
    for x in (cx - 334, cx + 334):
        pad = mask(lambda q: q.rounded_rectangle([px(x - 68), px(436), px(x + 68), px(712)], px(66), fill=255))
        im.paste(fade(PAD, PAD_LOW, 470, 700), (0, 0), pad)
    # gozler
    for x in (cx - 108, cx + 108):
        d.rounded_rectangle([px(x - 45), px(436), px(x + 45), px(596)], px(43), fill=WHITE)
    for x, y in curve([(420, 688), ((468, 752), (556, 752), (604, 688))]):
        d.ellipse([px(x - 21), px(y - 21), px(x + 21), px(y + 21)], fill=WHITE)
    return im.resize((S, S), Image.LANCZOS)


if __name__ == '__main__':
    logo().save(os.path.join((sys.argv[1:] or [os.path.dirname(os.path.abspath(__file__))])[0], 'logo.png'))
