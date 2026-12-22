"""Kelime okunus ornegi: kullanicinin kendi videolarinda o kelimeyi soyledigi en temiz yeri bulur.

  python voice_words.py --tr <transkript_klasoru> --wav <wav_klasoru> --word normalde --out <profil>/okunus

Panelde "Bu kelime yapay okunuyor" denince calisir: bulunan kayit ses profiline eklenir ve o kelimeyi
iceren cumleler artik kullanicinin gercek okunusu ornek alinarak okunur.
Secim: ASR guveni yuksek, kelime cumlenin basina yakin, cumle 1.5-6 sn, kenarlarda baska konusma yok.
"""
import argparse
import glob
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import voice_text as vt  # noqa: E402

MIN_PROB = 0.8
MIN_SEG, MAX_SEG = 1.5, 6.0
PAD = 0.08


def candidates(tr_dir, word):
    key = vt.phon(word)
    for f in glob.glob(os.path.join(tr_dir, '*.json')):
        vid = os.path.splitext(os.path.basename(f))[0]
        d = json.load(open(f, encoding='utf-8'))
        for s in d.get('segs', []):
            words = s.get('words') or []
            dur = s['e'] - s['s']
            if not (MIN_SEG <= dur <= MAX_SEG) or not words:
                continue
            for idx, w in enumerate(words):
                if vt.phon(w['w']) == key and w.get('p', 0) >= MIN_PROB:
                    mean_p = sum(x.get('p', 0) for x in words) / len(words)
                    # basa yakin + guvenli + butun cumle net
                    score = w['p'] + mean_p - 0.05 * idx
                    yield score, vid, s
                    break


def best(tr_dir, word):
    found = sorted(candidates(tr_dir, word), key=lambda x: -x[0])
    return found[0] if found else None


def cut(ffmpeg, wav, start, end, out):
    d = end - start
    subprocess.run([ffmpeg, '-y', '-loglevel', 'error', '-i', wav, '-ss', '%.3f' % start, '-to', '%.3f' % end,
                    '-af', 'afade=t=in:d=0.03,afade=t=out:st=%.3f:d=0.06' % max(0.0, d - 0.06),
                    '-ar', '24000', '-ac', '1', out], check=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--tr', required=True)
    ap.add_argument('--wav', required=True)
    ap.add_argument('--word', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--ffmpeg', default='ffmpeg')
    a = ap.parse_args()
    b = best(a.tr, a.word)
    if not b:
        print(json.dumps({'ok': False, 'neden': 'Videolarinda bu kelime net gecmiyor.'}, ensure_ascii=False))
        return
    _, vid, s = b
    os.makedirs(a.out, exist_ok=True)
    name = vt.phon(a.word) + '.wav'
    cut(a.ffmpeg, os.path.join(a.wav, vid + '.wav'), max(0.0, s['s'] - PAD), s['e'] + PAD, os.path.join(a.out, name))
    text = s['t'].strip()
    if text and text[-1] not in '.!?':
        text += '.'
    print(json.dumps({'ok': True, 'kelime': a.word, 'ses': name, 'metin': text, 'video': vid,
                      'bas': s['s'], 'son': s['e']}, ensure_ascii=False))


if __name__ == '__main__':
    main()
