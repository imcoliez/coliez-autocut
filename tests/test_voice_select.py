"""python -I tests/test_voice_select.py"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import voice_select as vs  # noqa: E402

BASE = dict(perr=0.0, tail_ok=True, cut=False, stretch=0, conf=0.99, rate=15.0, f0=140.0, f0_spread=40.0,
            rise=False, sim=0.75)


def m(**kw):
    return {**BASE, **kw}


def test_clean_reading_is_good():
    _, good, why = vs.evaluate(m(), [], 15.0)
    assert good and why == []


def test_each_fault_rejects():
    faults = {'okunus': dict(perr=0.02), 'son_kelime': dict(tail_ok=False), 'kesik': dict(cut=True),
              'uzama': dict(stretch=1, conf=0.9), 'hiz': dict(rate=19.0), 'ton': dict(f0=200.0),
              'yukselme': dict(rise=True), 'guven': dict(conf=0.7)}
    for name, kw in faults.items():
        _, good, why = vs.evaluate(m(**kw), [], 15.0)
        assert not good and name in why, (name, why)


def test_story_consistency():
    story = [dict(rate=15.0, f0=130.0)] * 3
    _, good, why = vs.evaluate(m(f0=160.0), story, 15.0)   # onceki cumlelerden tiz
    assert not good and 'ton' in why
    _, good, why = vs.evaluate(m(rate=18.5), story, 15.0)  # onceki cumlelerden belirgin hizli
    assert not good and 'hiz' in why


def test_pick_prefers_good():
    cands = [dict(good=False, score=-5.0), dict(good=True, score=1.0), dict(good=True, score=0.5)]
    assert vs.pick(cands)['score'] == 0.5
    assert vs.pick([dict(good=False, score=3.0), dict(good=False, score=1.0)])['score'] == 1.0


def test_is_rise():
    assert vs.is_rise([120.0] * 20 + [160.0] * 10)
    assert not vs.is_rise([130.0] * 30)
    assert not vs.is_rise([130.0] * 5)


def test_voice_color_consistency():
    prev = [{'emb': [1.0, 0.0], 'tone': [-10, -5, -3], 'rate': 15, 'f0': 140}]
    same = {'emb': [0.99, 0.14], 'tone': [-10, -5, -3]}
    other = {'emb': [0.5, 0.87], 'tone': [-14, -5, -3]}
    assert vs.voice_consistency(same, prev)[0] > 0.95
    e, t = vs.voice_consistency(other, prev)
    assert e < 0.8 and abs(t - 4 / 3) < 1e-6
    assert vs.voice_consistency(same, []) == (1.0, 0.0)


def test_calibrate_from_real_rows():
    import random
    rnd = random.Random(2)
    rows = []
    for _ in range(40):
        e = [1.0 + rnd.uniform(-0.6, 0.6) for _ in range(8)]
        n = sum(x * x for x in e) ** 0.5
        rows.append(dict(emb=[x / n for x in e], tone=[rnd.uniform(-3, 3) for _ in range(7)], f0=150 * (1 + rnd.uniform(-0.1, 0.1))))
    lim = vs.calibrate(rows)
    assert 0 < lim['esim'] < 1 and lim['tdist'] > 0 and lim['fdev'] > 0
    assert vs.calibrate(rows[:8]) == {}
    m = dict(perr=0, tail_ok=True, cut=False, stretch=0, conf=0.99, rate=15.0, f0=150.0, f0_spread=40.0, rise=0,
             sim=0.8, emb=rows[0]['emb'], tone=rows[0]['tone'])
    _, good, why = vs.evaluate(m, rows[1:7], 15.0, {'esim': 0.999, 'tdist': 99, 'fdev': 9})
    assert 'renk' in why


def test_sudden_rise_rejected_and_flat_preferred():
    base = dict(perr=0, tail_ok=True, cut=False, stretch=0, conf=0.99, rate=15.0, f0=150.0, f0_spread=40.0, rise=0, sim=0.8)
    _, good, why = vs.evaluate(dict(base, contour=(11.0, 0.0)), [], 15.0)
    assert 'yukselme' in why
    _, good, why = vs.evaluate(dict(base, contour=(2.0, 5.0)), [], 15.0)
    assert 'yukselme' in why
    a, ga, _ = vs.evaluate(dict(base, contour=(3.0, -1.0)), [], 15.0)
    b, gb, _ = vs.evaluate(dict(base, contour=(4.8, 1.8)), [], 15.0)
    assert ga and gb and a < b
    # anlatim tek duze: heyecanli kayittan olculen genis sinir olsa bile 8 yarim ton yukselme elenir
    _, good, why = vs.evaluate(dict(base, contour=(8.0, 2.0)), [], 15.0, {'peak': 9.0, 'end': 4.6})
    assert 'yukselme' in why


def test_pitch_anchored_to_calm_voice():
    base = dict(perr=0, tail_ok=True, cut=False, stretch=0, conf=0.99, rate=15.0, f0_spread=30.0, rise=0, sim=0.8,
                contour=(2.0, 0.0))
    lim = {'fdev': 0.233, 'f0_anchor': 137.0}
    _, good, why = vs.evaluate(dict(base, f0=140.0), [], 15.0, lim)
    assert good, why
    _, good, why = vs.evaluate(dict(base, f0=166.0), [], 15.0, lim)
    assert 'ton' in why
    story = [dict(rate=15.0, f0=140.0)]
    _, good, why = vs.evaluate(dict(base, f0=152.0), story, 15.0, lim)
    assert 'ton' in why


if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('voice_select: %d test gecti' % n)


def test_short_swallowed_word_rejects():
    # 'ama' 0.08 sn (3 harf) yutulmus; ayni kelime 0.2 sn normal
    assert vs.swallowed([(3, 0.08, 0.97)]) == 1
    assert vs.swallowed([(3, 0.20, 0.97)]) == 0
    assert vs.swallowed([(4, 0.16, 0.57)]) == 1          # belirsiz (dusuk olasilik)
    assert vs.swallowed([(10, 0.20, 0.99)]) == 0         # uzun kelime bu kurala girmez
    _, good, why = vs.evaluate(m(swallow=1), [], 15.0)
    assert not good and 'yutma' in why


def test_missing_first_word_rejects():
    _, good, why = vs.evaluate(m(head_ok=False), [], 15.0)
    assert not good and 'ilk_kelime' in why
    _, good, _ = vs.evaluate(m(head_ok=True, swallow=0), [], 15.0)
    assert good


def test_pitch_prescreen_stub_passes_asr_checks():
    story = [dict(rate=14.0, f0=140.0)] * 3
    stub = vs.passing_asr(15.0, story)
    _, good, why = vs.evaluate(m(**stub), story, 15.0)
    assert good or not (set(why) - {'hiz'})
    assert vs.PITCH_REASONS == {'ton', 'yukselme', 'renk'}
    _, _, why = vs.evaluate(m(**dict(stub, f0=200.0)), story, 15.0)
    assert set(why) & vs.PITCH_REASONS
