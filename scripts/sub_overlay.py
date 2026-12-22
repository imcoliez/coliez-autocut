"""Abone paneli: kanalin profil resmi + adiyla alttan kayan 'Begen / Abone ol / Yorum' animasyonu (seffaf video).

  python sub_overlay.py --avatar <resim> --name "Ben Coliez!" --out <panel.mov> --ffmpeg <ffmpeg>
         [--width 1920] [--height 1080] [--fps 30] [--subs "12,4 B abone"]

Zaman cizelgesi (sn): 0.0-0.45 alttan kayarak gelir | imlec sirayla Begen (1.0), Abone ol (1.9), Yorum (2.8)
butonlarina tiklar | 3.9-4.35 asagi kayarak gider. Cikti alfa kanalli QuickTime (qtrle): Premiere'de en ustteki
video track'ine konur, anlatimdaki cagri cumlesinin basladigi ana hizalanir.
Tasarim ozgun: YouTube logosu/varligi kullanilmaz, simgeler cizilir.
"""
import argparse
import os
import subprocess

DUR = 4.4
IN_END, OUT_START = 0.45, 3.9
CLICKS = (('like', 1.0), ('sub', 1.9), ('comment', 2.8))
CURSOR_MOVE = 0.45
BLUE = (62, 166, 255, 255)
PANEL = (24, 28, 38, 235)
FG = (240, 242, 246, 255)
MUTED = (150, 156, 168, 255)
RED = (225, 45, 45, 255)
SFX_SR = 48000
SFX_GAIN = 0.08          # kisik: anlatimi bastirmaz
WHOOSH_GAIN = 0.035
FONT_DIRS = (os.path.join(os.environ.get('WINDIR', r'C:\Windows'), 'Fonts'),)


def ease(x):
    x = min(1.0, max(0.0, x))
    return 1 - (1 - x) ** 3


def slide(t):
    """Panelin gorunurlugu 0..1 (0: ekran disinda altta, 1: yerinde)."""
    if t < IN_END:
        return ease(t / IN_END)
    if t >= OUT_START:
        return 1 - ease((t - OUT_START) / (DUR - OUT_START))
    return 1.0


def state(t):
    """O andaki buton durumlari: hangileri tiklandi."""
    return {name: t >= at for name, at in CLICKS}


def cursor_target(t, pos):
    """Imlecin konumu: bir sonraki tiklanacak butona dogru yumusak hareket. pos: {ad: (x, y)}."""
    prev = (pos['like'][0] + 260, pos['like'][1] + 90)
    for name, at in CLICKS:
        start = at - CURSOR_MOVE
        if t < start:
            return prev
        if t < at:
            k = ease((t - start) / CURSOR_MOVE)
            return (prev[0] + (pos[name][0] - prev[0]) * k, prev[1] + (pos[name][1] - prev[1]) * k)
        prev = pos[name]
    return prev


def click_sound(sr=SFX_SR):
    """Yumusak 'tik' (ozgun sentez): kisa, bogucu filtreli, sert degil."""
    import numpy as np
    n = int(0.045 * sr)
    t = np.arange(n) / sr
    body = np.sin(2 * np.pi * 1700 * t) * 0.6 + np.sin(2 * np.pi * 900 * t) * 0.4
    noise = np.random.default_rng(3).normal(0, 0.25, n)
    env = np.exp(-t * 140)
    return ((body + noise) * env).astype(np.float32)


def whoosh_sound(dur, sr=SFX_SR):
    """Panel gelirken/giderken hafif hava sesi."""
    import numpy as np
    n = int(dur * sr)
    x = np.random.default_rng(5).normal(0, 1, n)
    k = int(sr * 0.004)
    x = np.convolve(x, np.ones(k) / k, mode='same')      # yumusat (alcak gecis)
    env = np.sin(np.linspace(0, np.pi, n)) ** 2
    return (x * env / (np.abs(x).max() + 1e-9)).astype(np.float32)


def sound_track(sr=SFX_SR):
    """Tum panel sesi: gelis/gidis hafif hava sesi + her tiklamada yumusak tik."""
    import numpy as np
    y = np.zeros(int(DUR * sr), np.float32)
    def add(sig, at, gain):
        i = int(at * sr)
        j = min(len(y), i + len(sig))
        y[i:j] += sig[:j - i] * gain
    add(whoosh_sound(IN_END + 0.1), 0.0, WHOOSH_GAIN)
    add(whoosh_sound(DUR - OUT_START), OUT_START, WHOOSH_GAIN)
    for _, at in CLICKS:
        add(click_sound(sr), at, SFX_GAIN)
    return y


def font(size, bold=False):
    from PIL import ImageFont
    names = ('segoeuib.ttf', 'arialbd.ttf') if bold else ('segoeui.ttf', 'arial.ttf')
    for d in FONT_DIRS:
        for n in names:
            p = os.path.join(d, n)
            if os.path.exists(p):
                return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def round_avatar(path, size):
    from PIL import Image, ImageDraw
    img = Image.open(path).convert('RGBA')
    s = min(img.size)
    img = img.crop(((img.width - s) // 2, (img.height - s) // 2, (img.width + s) // 2, (img.height + s) // 2))
    img = img.resize((size, size), Image.LANCZOS)
    mask = Image.new('L', (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
    img.putalpha(mask.resize((size, size), Image.LANCZOS))
    return img


def thumb(d, x, y, s, fill):
    """Basit begeni simgesi (ozgun cizim)."""
    d.rounded_rectangle((x, y + s * 0.42, x + s * 0.22, y + s), radius=s * 0.05, fill=fill)
    d.polygon([(x + s * 0.28, y + s * 0.42), (x + s * 0.48, y), (x + s * 0.6, y + s * 0.06), (x + s * 0.56, y + s * 0.36),
               (x + s * 0.95, y + s * 0.36), (x + s, y + s * 0.48), (x + s * 0.86, y + s), (x + s * 0.28, y + s)], fill=fill)


def bubble(d, x, y, s, fill, width):
    d.rounded_rectangle((x, y, x + s, y + s * 0.78), radius=s * 0.22, outline=fill, width=width)
    d.polygon([(x + s * 0.22, y + s * 0.74), (x + s * 0.2, y + s), (x + s * 0.48, y + s * 0.74)], fill=fill)


def arrow(d, x, y, s):
    pts = [(0, 0), (0, 0.78), (0.21, 0.6), (0.36, 0.95), (0.48, 0.9), (0.33, 0.56), (0.6, 0.56)]
    d.polygon([(x + a * s, y + b * s) for a, b in pts], fill=(255, 255, 255, 255), outline=(0, 0, 0, 255))


class Panel:
    def __init__(self, a):
        self.W, self.H = a.width, a.height
        u = self.H / 1080.0
        self.u = u
        self.pw, self.ph = int(1080 * u), int(150 * u)
        self.px = (self.W - self.pw) // 2
        self.py = int(self.H - self.ph - 70 * u)
        self.av = round_avatar(a.avatar, int(96 * u)) if a.avatar and os.path.exists(a.avatar) else None
        self.name, self.subs = a.name, a.subs
        self.f_name, self.f_small, self.f_btn = font(int(34 * u), True), font(int(24 * u)), font(int(28 * u), True)
        cy = self.py + self.ph // 2
        widths = (('like', 178), ('sub', 236), ('comment', 178))
        gap, right = int(16 * u), self.px + self.pw - int(30 * u)
        x = right - sum(int(w * u) for _, w in widths) - gap * (len(widths) - 1)
        self.btn = {}
        for name, w in widths:
            self.btn[name] = (x, cy, int(w * u))
            x += int(w * u) + gap
        self.pos = {k: (x + w * 0.5, y + 8 * u) for k, (x, y, w) in self.btn.items()}

    def frame(self, t):
        from PIL import Image, ImageDraw
        img = Image.new('RGBA', (self.W, self.H), (0, 0, 0, 0))
        k = slide(t)
        if k <= 0:
            return img
        off = int((1 - k) * (self.ph + 120 * self.u))
        layer = Image.new('RGBA', (self.W, self.H), (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        u, py = self.u, self.py + off
        d.rounded_rectangle((self.px, py, self.px + self.pw, py + self.ph), radius=int(28 * u), fill=PANEL)
        if self.av:
            layer.alpha_composite(self.av, (self.px + int(26 * u), py + (self.ph - self.av.height) // 2))
        tx = self.px + int(140 * u)
        d.text((tx, py + int(36 * u) if self.subs else py + (self.ph - int(44 * u)) // 2), self.name, font=self.f_name, fill=FG)
        if self.subs:
            d.text((tx, py + int(82 * u)), self.subs, font=self.f_small, fill=MUTED)
        st = state(t)
        self.draw_buttons(d, st, off)
        img.alpha_composite(layer)
        if OUT_START > t > IN_END * 0.8:
            cx, cy = cursor_target(t, self.pos)
            arrow(ImageDraw.Draw(img), cx, cy + off, int(46 * u))
        return img

    def draw_buttons(self, d, st, off):
        u = self.u
        for name, (x, cy, w) in self.btn.items():
            h = int(64 * u)
            y = cy - h // 2 + off
            on = st[name]
            if name == 'sub':
                fill = (70, 74, 84, 255) if on else RED
                d.rounded_rectangle((x, y, x + w, y + h), radius=h // 2, fill=fill)
                label = 'Abone olundu' if on else 'Abone ol'
                tw = d.textlength(label, font=self.f_btn)
                d.text((x + (w - tw) / 2, y + h * 0.16), label, font=self.f_btn, fill=FG)
                continue
            d.rounded_rectangle((x, y, x + w, y + h), radius=h // 2, fill=(44, 48, 58, 255))
            col = BLUE if on else FG
            s = int(32 * u)
            if name == 'like':
                thumb(d, x + int(22 * u), y + (h - s) // 2, s, col)
                d.text((x + int(66 * u), y + h * 0.16), 'Beğen', font=self.f_btn, fill=col)
            else:
                bubble(d, x + int(22 * u), y + (h - s) // 2, s, col, max(2, int(4 * u)))
                d.text((x + int(66 * u), y + h * 0.16), 'Yorum', font=self.f_btn, fill=col)


def render(a):
    p = Panel(a)
    n = int(round(DUR * a.fps))
    cmd = [a.ffmpeg, '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '%dx%d' % (a.width, a.height),
           '-r', str(a.fps), '-i', '-']
    wav = a.out + '.ses.wav'
    if a.sound:
        import soundfile as sf
        sf.write(wav, sound_track(), SFX_SR, subtype='PCM_16')
        cmd += ['-i', wav, '-c:a', 'pcm_s16le']
    cmd += ['-c:v', 'qtrle', '-pix_fmt', 'argb', a.out]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    try:
        for i in range(n):
            proc.stdin.write(p.frame(i / a.fps).tobytes())
    finally:
        proc.stdin.close()
    code = proc.wait()
    if os.path.exists(wav):
        os.remove(wav)
    if code != 0:
        raise SystemExit('Abone paneli videosu yazilamadi.')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--avatar', default='')
    ap.add_argument('--name', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--ffmpeg', default='ffmpeg')
    ap.add_argument('--width', type=int, default=1920)
    ap.add_argument('--height', type=int, default=1080)
    ap.add_argument('--fps', type=int, default=30)
    ap.add_argument('--subs', default='')
    ap.add_argument('--no-sound', dest='sound', action='store_false', help='tik sesi olmadan')
    render(ap.parse_args())


if __name__ == '__main__':
    main()
