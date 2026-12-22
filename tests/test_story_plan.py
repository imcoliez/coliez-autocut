"""python -I tests/test_story_plan.py"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import story_plan as sp  # noqa: E402


def ev(t, tur='normal'):
    return {'t': t, 'tur': tur, 'olay': 'olay %d' % t}


EVENTS = [ev(t) for t in range(0, 1200, 20)] + [ev(130, 'komik'), ev(160, 'komik'), ev(500, 'dramatik'),
                                                 ev(900, 'komik'), ev(1150, 'aksiyon')]
EVENTS.sort(key=lambda e: e['t'])


def test_moments_spaced_and_prioritized():
    m = sp.pick_moments(EVENTS, 1200)
    ts = [x['t'] for x in m]
    assert all(b - a >= sp.MOMENT_GAP for a, b in zip(ts, ts[1:]))
    assert 130 in ts and 160 not in ts and 500 in ts and 900 in ts


def test_plan_is_ordered_non_overlapping_and_balanced():
    bl = sp.plan(EVENTS, 1200)
    assert bl[0]['tip'] == 'anlatim'
    for a, b in zip(bl, bl[1:]):
        assert a['t1'] <= b['t0'] + 1e-6
    cov = sp.coverage(bl, 1200)
    assert cov['anlatim'] > cov['an'] * 3          # anlatim omurga, anlar bastirmaz
    after = [b for i, b in enumerate(bl) if i and bl[i - 1]['tip'] == 'an' and b['tip'] == 'anlatim']
    assert after and all('onceki_an' in b for b in after)


def test_narration_events_inside_their_span():
    for b in sp.plan(EVENTS, 1200):
        if b['tip'] == 'anlatim':
            assert all(b['t0'] <= e['t'] < b['t1'] for e in b['olaylar'])
            assert 6 <= b['kelime'] <= sp.MAX_BLOCK_WORDS


def test_snap_to_sentence_bounds():
    lines = [(10.0, 14.0), (14.5, 20.0)]
    assert sp.snap(12.0, lines, 'start') == 10.0
    assert sp.snap(16.0, lines, 'end') == 20.0
    assert sp.snap(30.0, lines, 'end') == 30.0


def test_cta_slots():
    bl = sp.plan(EVENTS, 1200)
    s = sp.cta_slots(bl, 'az')
    assert list(s.values()).count('abone') == 1 and 'yorum' in s.values()
    assert sp.cta_slots(bl, 'kapali') == {}
    assert 'begeni' in sp.cta_slots(bl, 'normal').values()
    many = [{'tip': 'anlatim'} for _ in range(9)]
    d = sp.cta_slots(many, 'devam')
    assert 0 not in d and d[8] == 'abone' and d[4] == 'yorum' and 'begeni' in d.values()
    assert len(set(d)) == len(d)



def test_drop_empty_keeps_first_events_and_callbacks():
    bl = [{'tip': 'anlatim', 'olaylar': []}, {'tip': 'anlatim', 'olaylar': []}, {'tip': 'an', 'olay': 'x'},
          {'tip': 'anlatim', 'olaylar': [], 'onceki_an': 'x'}, {'tip': 'anlatim', 'olaylar': [{'t': 1}]}, {'tip': 'anlatim', 'olaylar': []}]
    got = sp.drop_empty(bl)
    assert [b['tip'] for b in got] == ['anlatim', 'an', 'anlatim', 'anlatim']

if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('story_plan: %d test gecti' % n)
