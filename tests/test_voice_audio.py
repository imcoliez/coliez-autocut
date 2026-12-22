"""python -I tests/test_voice_audio.py  (yalnizca numpy)"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import voice_audio as va  # noqa: E402

SR = 16000


def tone(sec, amp=0.3, f=200.0):
    t = np.arange(int(sec * SR)) / SR
    return (amp * np.sin(2 * np.pi * f * t)).astype(np.float32)


def silence(sec):
    return np.zeros(int(sec * SR), np.float32)


def test_trim_keeps_tail_pad():
    y = np.concatenate([silence(0.5), tone(1.0), silence(1.0)])
    out, cut = va.trim(y, SR)
    assert not cut
    # 1 sn konusma + bas ve son paylari
    assert abs(len(out) / SR - (1.0 + va.HEAD_PAD_SEC + va.TAIL_PAD_SEC)) < 0.03


def test_trim_detects_cut():
    y = np.concatenate([silence(0.3), tone(1.0)])  # ses sonuna kadar suruyor
    _, cut = va.trim(y, SR)
    assert cut


def test_squeeze_long_inner_pause():
    y = np.concatenate([tone(0.5), silence(0.8), tone(0.5)])
    out = va.squeeze_pauses(y, SR)
    assert abs(len(out) / SR - (1.0 + va.PAUSE_KEEP_SEC)) < 0.03


def test_squeeze_keeps_short_pause():
    y = np.concatenate([tone(0.5), silence(0.15), tone(0.5)])
    out = va.squeeze_pauses(y, SR)
    assert len(out) == len(y)


def test_join_gaps():
    a, b = tone(0.5), tone(0.5)
    out = va.join([a, b], ['Bir.', 'Iki.'], SR)
    gap = len(out) / SR - 1.0
    assert va.GAP_SENTENCE_SEC - 0.04 < gap < va.GAP_SENTENCE_SEC + 0.04
    out2 = va.join([a, b], ['Bir,', 'Iki.'], SR)
    assert len(out2) < len(out)


def test_leading_hum_shortened():
    hum = tone(0.20, amp=0.03, f=180.0)          # kisik, boguk uguldama
    speech = tone(0.8, amp=0.3, f=1200.0)
    y = np.concatenate([silence(0.1), hum, speech])
    out = va.trim_leading_hum(y, SR)
    removed = (len(y) - len(out)) / SR
    assert 0.12 < removed < 0.17, removed


def test_short_m_kept():
    y = np.concatenate([silence(0.1), tone(0.06, amp=0.03, f=180.0), tone(0.8, amp=0.3, f=1200.0)])
    assert len(va.trim_leading_hum(y, SR)) == len(y)


def test_match_tone_moves_toward_target():
    rng = np.random.default_rng(1)
    y = rng.normal(0, 0.1, SR * 2).astype(np.float32)
    tgt = va.band_profile(y, SR)
    tgt[0] += 2.0                      # hedef: daha kalin (bas fazla)
    out = va.match_tone(y, SR, tgt)
    before, after = va.band_profile(y, SR)[0], va.band_profile(out, SR)[0]
    assert after - before > 1.0
    assert np.abs(out).max() <= np.abs(y).max() + 1e-6


def test_match_tone_noop_without_target():
    y = tone(0.5)
    assert np.array_equal(va.match_tone(y, SR, None), y)


def test_limit_peak():
    assert np.abs(va.limit_peak(np.array([2.0, -1.0]))).max() <= 0.95 + 1e-9


def test_offsets_match_join():
    sr = 1000
    lines = [np.ones(500, np.float32), np.ones(300, np.float32), np.ones(200, np.float32)]
    texts = ['Bir.', 'Iki,', 'Uc.']
    off = va.offsets(lines, texts, sr)
    full = va.join(lines, texts, sr)
    assert off[0] == 0.0 and abs(off[-1] + 0.2 - len(full) / sr) < 1e-6
    assert off[1] > 0.5


if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('voice_audio: %d test gecti' % n)


def test_head_cut_detects_abrupt_start():
    t = np.arange(SR) / SR
    tone = (0.3 * np.sin(2 * np.pi * 200 * t)).astype(np.float32)
    assert va.head_cut(tone, SR)                                   # ilk anda yuksek ses = kesik baslangic
    soft = tone.copy()
    soft[:int(0.1 * SR)] *= 0.001                                  # onunde sessizlik var
    assert not va.head_cut(soft, SR)
