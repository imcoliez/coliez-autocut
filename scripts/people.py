"""Karede gercekten insan var mi: YOLOX-S (Apache-2.0) ile islemcide, internetsiz. Kapak cizimi buna sorar (js/paint.js).

Resim cizen yapay zekaya sorulunca eldeki kovayi adam saniyor ya da olmayan adam uyduruyordu; tanima isi bu yuzden ayridir.
Girdi (--input): {"files": ["...jpg"]}   Cikti: her kare icin KISI {"i": 0, "people": [{x, y, w, h, p}]} (0..1, emin olunandan baslar)
"""
import argparse
import json
import sys

SIZE = 640
SURE = 0.35          # bu emniyetin altindaki kisi sayilmaz
OVERLAP = 0.5
PERSON = 0           # COCO sinifi


def load(path):
    """640x640 BGR, oran korunur, bos yer 114 (modelin egitildigi bicim). PyAV faster-whisper ile kurulu gelir."""
    import av
    import numpy as np
    with av.open(path) as c:
        frame = next(c.decode(video=0))
    k = min(SIZE / frame.width, SIZE / frame.height)
    w, h = max(2, round(frame.width * k)), max(2, round(frame.height * k))
    small = frame.reformat(width=w, height=h, format='bgr24').to_ndarray()
    out = np.full((SIZE, SIZE, 3), 114, np.float32)
    out[:h, :w] = small
    return out.transpose(2, 0, 1)[None], w, h


def decode(raw):
    """Ham cikti (1, 8400, 85) -> (kutular x0 y0 x1 y1, kisi emniyeti). Kisi, o kutuda en olasi sinif degilse 0 sayilir."""
    import numpy as np
    raw = raw[0]
    grid, step = [], []
    for s in (8, 16, 32):
        n = SIZE // s
        y, x = np.meshgrid(np.arange(n), np.arange(n), indexing='ij')
        grid.append(np.stack((x, y), 2).reshape(-1, 2))
        step.append(np.full((n * n, 1), s))
    grid, step = np.concatenate(grid), np.concatenate(step)
    mid, size = (raw[:, :2] + grid) * step, np.exp(raw[:, 2:4]) * step
    cls = raw[:, 5:]
    p = raw[:, 4] * cls[:, PERSON] * (cls.argmax(1) == PERSON)
    return np.concatenate((mid - size / 2, mid + size / 2), 1), p


def pick(boxes, p, w, h):
    """Emin olunan, ust uste binmeyen kisiler; olculer 0..1"""
    out = []
    for k in sorted((i for i in range(len(p)) if p[i] >= SURE), key=lambda i: -p[i]):
        x0, y0, x1, y1 = max(0.0, float(boxes[k][0])), max(0.0, float(boxes[k][1])), min(float(w), float(boxes[k][2])), min(float(h), float(boxes[k][3]))
        if x1 <= x0 or y1 <= y0:
            continue
        b = (x0, y0, x1, y1)
        if all(_iou(b, o) < OVERLAP for o, _ in out):
            out.append((b, float(p[k])))
    return [{'x': round(b[0] / w, 4), 'y': round(b[1] / h, 4), 'w': round((b[2] - b[0]) / w, 4), 'h': round((b[3] - b[1]) / h, 4), 'p': round(q, 3)} for b, q in out[:12]]


def _iou(a, b):
    i = max(0.0, min(a[2], b[2]) - max(a[0], b[0])) * max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    area = lambda r: (r[2] - r[0]) * (r[3] - r[1])
    return i / (area(a) + area(b) - i)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--input', required=True)
    ap.add_argument('--model', required=True)
    a = ap.parse_args(argv)
    import onnxruntime as ort
    with open(a.input, encoding='utf-8') as f:
        files = json.load(f)['files']
    s = ort.InferenceSession(a.model, providers=['CPUExecutionProvider'])
    name = s.get_inputs()[0].name
    for i, path in enumerate(files):
        try:
            img, w, h = load(path)
            people = pick(*decode(s.run(None, {name: img})[0]), w, h)
        except Exception as e:  # noqa: BLE001 - bozuk tek kare otekileri durdurmaz; sonucu yazilmayan kare "bilinmiyor" sayilir
            sys.stderr.write('%s: %s\n' % (i, e))
            continue
        print('KISI ' + json.dumps({'i': i, 'people': people}), flush=True)
    return 0


if __name__ == '__main__':
    sys.exit(main())
