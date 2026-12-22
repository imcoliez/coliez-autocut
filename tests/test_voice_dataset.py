"""python -I tests/test_voice_dataset.py  (numpy yeterli)"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import voice_dataset as vd  # noqa: E402


def w(word, s, e, p=0.95):
    return {'w': word, 's': s, 'e': e, 'p': p}


def test_utterances_split_on_gap_and_punct():
    segs = [{'words': [w('Bir', 0.0, 0.5), w('iki', 0.5, 1.0), w('uc.', 1.0, 3.2),
                       w('dort', 3.3, 3.8), w('bes', 5.0, 5.5)]}]
    u = vd.utterances(segs)
    assert [len(x) for x in u] == [3, 1, 1]


def test_text_ok():
    assert vd.text_ok([w('a', 0, 1, 0.9), w('b', 1, 2, 0.95)])
    assert not vd.text_ok([w('a', 0, 1, 0.9), w('b', 1, 2, 0.3)])
    assert not vd.text_ok([w('a', 0, 1, 0.7), w('b', 1, 2, 0.7)])


def test_edges_quiet():
    sr = 16000
    t = np.arange(sr) / sr
    body = 0.3 * np.sin(2 * np.pi * 200 * t)
    quiet = np.concatenate([np.zeros(1600), body, np.zeros(1600)]).astype(np.float32)
    assert vd.edges_quiet(quiet, sr)
    assert not vd.edges_quiet(body.astype(np.float32), sr)


def test_main_speaker_centroid_ignores_minority():
    rng = np.random.default_rng(0)
    me = rng.normal(0, 0.05, (70, 8)) + np.eye(8)[0]
    friend = rng.normal(0, 0.05, (30, 8)) + np.eye(8)[1]
    c = vd.main_speaker_centroid(np.vstack([me, friend]))
    assert c[0] > 0.95 and abs(c[1]) < 0.2


def test_calm_mask_relative_to_person():
    f0 = [120] * 45 + [190] * 5       # kendi normaline gore tiz kisimlar (ust %10) bagirma
    spread = [40] * 45 + [100] * 5
    m = vd.calm_mask(f0, spread)
    assert m[:45].all() and not m[45:].any()
    # kadin sesi: tum degerler yuksek ama yine yalnizca ust kisim atilir
    m2 = vd.calm_mask([220] * 45 + [300] * 5, spread)
    assert m2[:45].all() and not m2[45:].any()


if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('voice_dataset: %d test gecti' % n)
