import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import quiet as q  # noqa: E402

RNG = np.random.default_rng(3)


def sound(sec, db):
    return (RNG.standard_normal(int(sec * q.SR)) * 10 ** (db / 20)).astype(np.float32)


def scene():
    a = sound(30, -75)
    a[10 * q.SR:int(11.5 * q.SR)] += sound(1.5, -55)      # fisilti
    a[int(20.0 * q.SR):int(20.1 * q.SR)] += sound(0.1, -50)   # tikirti
    a[25 * q.SR:27 * q.SR] += sound(2, -25)               # bilinen konusma
    return a


def test_only_long_unknown_sound_is_a_candidate():
    c = q.candidates(scene(), [(24.9, 27.1)])
    assert len(c) == 1 and abs(c[0][0] - 10) < 0.1 and abs(c[0][1] - 11.5) < 0.1


def test_heard_word_protects_the_original_time_and_is_made_loud():
    seen = []

    def hear(x):
        seen.append(float(np.sqrt((x ** 2).mean())))
        return [(0.4, 1.2, 0.9)]
    r, _ = q.find(scene(), [(24.9, 27.1)], hear)
    assert len(r) == 1 and abs(r[0][0] - 10) < 0.1 and seen[0] > 0.04


def test_nothing_heard_or_unsure_word_protects_nothing():
    assert q.find(scene(), [(24.9, 27.1)], lambda x: []) == ([], [])
    assert q.find(scene(), [(24.9, 27.1)], lambda x: [(0.4, 1.2, 0.05)]) == ([], [])


def test_silent_and_short_audio_do_not_break():
    assert q.find(np.zeros(q.SR * 5, np.float32), [], lambda x: 1 / 0) == ([], [])
    assert q.find(np.zeros(10, np.float32), [], lambda x: 1 / 0) == ([], [])


def test_what_could_not_be_listened_to_is_reported():
    old = q.MAX_TOTAL_SEC, q.MAX_SHARE
    q.MAX_TOTAL_SEC, q.MAX_SHARE = 0.1, 0
    try:
        heard, rest = q.find(scene(), [(24.9, 27.1)], lambda x: 1 / 0)
    finally:
        q.MAX_TOTAL_SEC, q.MAX_SHARE = old
    assert heard == [] and rest


def test_minus():
    assert q.minus([(0, 10)], [(2, 3), (5, 12)]) == [(0, 2), (3, 5)]


if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('quiet: %d test gecti' % n)
