import os, sys
from PIL import Image, ImageDraw, ImageFont
OUT = sys.argv[1]; S = 1024; K = 4
NAVY, BLUE, LIGHT, WHITE = (11, 22, 48), (37, 99, 235), (96, 165, 250), (240, 245, 255)
def P(v): return int(v * K)
def canvas(circle=True):
    im = Image.new('RGBA', (S*K, S*K), (0,0,0,0)); d = ImageDraw.Draw(im)
    if circle: d.ellipse([P(40),P(40),P(984),P(984)], fill=NAVY, outline=BLUE, width=P(22))
    else: d.rounded_rectangle([P(40),P(40),P(984),P(984)], P(225), fill=NAVY, outline=BLUE, width=P(22))
    return im, d
def bars(d, x0, hs, gap=56, w=32, hi=()):
    for i, h in enumerate(hs):
        x = x0 + i*gap
        d.rounded_rectangle([P(x), P(512-h/2), P(x+w), P(512+h/2)], P(w/2), fill=WHITE if i in hi else LIGHT)
def C(d, R=330, w=88, a=(42, 318)):
    d.arc([P(512-R),P(512-R),P(512+R),P(512+R)], a[0], a[1], fill=BLUE, width=P(w))
def save(im, n): im.resize((S,S), Image.LANCZOS).save(os.path.join(OUT, n))

# A: dairede C, icinde ses dalgasi (dalga C'nin agzindan disari tasar gibi)
im, d = canvas(); C(d)
bars(d, 330, [90, 170, 280, 200, 330, 230, 140, 220, 120], gap=52, w=30, hi=(4,))
save(im, 'birlesik_a.png')

# B: dairede C, ortada dalga, dalganin ortasinda oynat ucgeni
im, d = canvas(); C(d)
bars(d, 320, [80, 150, 230, 0, 0, 0, 230, 150, 80], gap=48, w=28)
d.polygon([(P(468),P(430)),(P(468),P(594)),(P(598),P(512))], fill=WHITE)
save(im, 'birlesik_b.png')

# C: C harfinin kendisi dalgadan; ortada oynat ucgeni
im, d = canvas()
import math
R = 330
for i, ang in enumerate(range(50, 320, 18)):
    a = math.radians(ang); h = [70, 110, 150, 120, 170, 130, 90, 140, 100, 160, 120, 80, 130, 100, 70, 110][i % 16]
    cx, cy = 512 + R*math.cos(a), 512 - R*math.sin(a) * -1
    ux, uy = math.cos(a), math.sin(a)
    d.line([(P(cx - ux*h/2), P(cy - uy*h/2*-1*-1)), (P(cx + ux*h/2), P(cy + uy*h/2))], fill=LIGHT, width=P(30))
d.polygon([(P(450),P(400)),(P(450),P(624)),(P(640),P(512))], fill=WHITE)
save(im, 'birlesik_c.png')

names = ['birlesik_a.png', 'birlesik_b.png', 'birlesik_c.png']
sheet = Image.new('RGB', (3*340+40, 420), (18,24,38)); sd = ImageDraw.Draw(sheet)
lf = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 30)
for i, n in enumerate(names):
    lg = Image.open(os.path.join(OUT, n)).resize((280,280), Image.LANCZOS)
    sheet.paste(lg, (40 + i*340, 30), lg)
    sm = Image.open(os.path.join(OUT, n)).resize((32,32), Image.LANCZOS)
    sheet.paste(sm, (40 + i*340, 340), sm)
    sd.text((40 + i*340 + 140, 356), 'ABC'[i], font=lf, fill=(220,230,250), anchor='mm')
sheet.save(os.path.join(OUT, 'birlesik.png'))
