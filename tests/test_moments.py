"""python -X utf8 -I tests/test_moments.py"""
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import moments as m  # noqa: E402


def lines(n, dur=4.0, text='bu bir deneme cumlesi'):
    return [{'s': i * dur, 'e': i * dur + dur - 0.5, 't': '%s %d' % (text, i)} for i in range(n)]


def test_chunks_cover_every_line_and_overlap():
    ls = lines(400)
    parts = m.chunk_ranges(ls, size=1000, overlap=6)
    assert parts[0][0] == 0 and parts[-1][1] == 400
    for (a, b), (c, d) in zip(parts, parts[1:]):
        assert a < c <= b < d and b - c >= 0
    assert m.chunk_ranges([]) == [] and m.chunk_ranges(ls[:1]) == [(0, 1)]


def test_one_huge_line_does_not_loop():
    ls = [{'s': 0, 'e': 1, 't': 'a' * 9000}, {'s': 1, 'e': 2, 't': 'b' * 9000}, {'s': 2, 'e': 3, 't': 'c'}]
    parts = m.chunk_ranges(ls)
    assert parts[0][0] == 0 and parts[-1][1] == 3


def test_tidy_orders_clamps_and_limits_span():
    ls = lines(60)
    got = m.tidy([{'ilk': 9, 'vurus': 5, 'son': 7, 'tur': 'x', 'olay': ' a  b ', 'puan': 99}, {'ilk': 0, 'vurus': 30, 'son': 59, 'tur': 'komik', 'olay': 'uzun', 'puan': 5},
                  {'ilk': 'z'}, {'ilk': 1, 'vurus': 1, 'son': 2, 'olay': ''}], ls, 0, 60)
    assert len(got) == 2 and got[0]['ilk'] == 5 and got[0]['son'] == 9 and got[0]['puan'] == 10 and got[0]['olay'] == 'a b'
    assert ls[got[1]['son']]['e'] - ls[got[1]['ilk']]['s'] <= m.MAX_SPAN and got[1]['ilk'] <= 30 <= got[1]['son']
    assert m.tidy(None, ls, 0, 60) == []


def test_merge_keeps_better_duplicate():
    a = {'ilk': 1, 'vurus': 3, 'son': 5, 'puan': 6}
    assert m.merge([a, dict(a, vurus=4, puan=8), dict(a, ilk=20, vurus=22, son=24)])[0]['puan'] == 8
    assert len(m.merge([a, dict(a, vurus=4, puan=8), dict(a, ilk=20, vurus=22, son=24)])) == 2


def test_unclear_moment_cannot_lead():
    assert m.total(10, {'ilgi': 10, 'net': 1, 'vurus': 10}) < 50 < m.total(8, {'ilgi': 8, 'net': 8, 'vurus': 8})


def test_explain_fills_top_moments_only_and_survives_broken_answers():
    class Fake:
        def __init__(self, bad):
            self.bad = bad

        def chat(self, prompt, *a, **k):
            if self.bad:
                return '{yarim'
            n = len(a[2]['required'])
            return json.dumps({str(i + 1): {'paylas': 7, 'neden': ' bir  neden ', 'oneri': 'x'} for i in range(n)})
    items = [{'ilk': i, 'vurus': i, 'son': i, 'olay': 'o%d' % i} for i in range(8)]
    got = m.explain(Fake(False), 'oyun', items, lines(10), 6)
    assert [x['olay'] for x in got] == [x['olay'] for x in items]
    assert all(x['neden'] == 'bir neden' and x['paylas'] == 7 for x in got[:6]) and 'neden' not in got[6]
    assert [x['neden'] for x in m.explain(Fake(True), 'oyun', items, lines(10), 3)[:3]] == ['', '', '']
    assert m.explain(Fake(True), 'oyun', items, lines(10), 0) == items


def test_find_survives_broken_output():
    class Fake:
        def __init__(self):
            self.n = 0

        def chat(self, prompt, temp, tokens, schema=None, seed=0, repeat=1.0):
            self.n += 1
            assert '{LINES}' not in prompt and '{ITEMS}' not in prompt
            if 'anlar' in schema['properties']:
                return '{bozuk' if self.n == 1 else json.dumps({'anlar': [{'ilk': 100, 'vurus': 101, 'son': 102, 'tur': 'komik', 'olay': 'olay', 'puan': 7}]})
            return json.dumps({'1': {'ilgi': 8, 'net': 9, 'vurus': 8}})
    got = m.find(Fake(), '{LINES} oyunu'.replace('{LINES}', 'X'), lines(260))
    assert len(got) >= 1 and got[0]['puan'] > 70


def test_prompts_without_a_known_game():
    seen = []

    class Fake:
        def chat(self, prompt, *a, **k):
            seen.append(prompt)
            return '{}' if len(seen) > 1 else json.dumps({'anlar': [{'ilk': 0, 'vurus': 1, 'son': 2, 'tur': 'komik', 'olay': 'x', 'puan': 7}]})
    items = m.find(Fake(), '', lines(5))
    m.explain(Fake(), '', items, lines(5), 1)
    assert 'bilinmiyor' in seen[0] and 'bir oyun videosundan' in seen[1] and all('{' not in p for p in seen)
    assert m.tidy([{'ilk': 0, 'vurus': 1, 'son': 2, 'olay': 'x', 'puan': 'iyi'}], lines(5), 0, 5) == []


def test_titles_are_grounded_clean_and_short():
    speech = 'aya güneş vurmuyor mu ya burada kapsül duruyor'
    assert m.title_ok('aya güneş vurmuyor mu?', speech, '')
    assert not m.title_ok('ejderha köyü tamamen yaktı!', speech, '')     # konusmada yok
    assert not m.title_ok('kapsül burada ve!', speech, '')              # yarim
    assert not m.title_ok('burada 500 kapsül duruyor!', speech, '')     # uydurma sayi
    assert not m.title_ok('siktir kapsül burada duruyor!', speech + ' siktir', '')
    assert m.title_text('aya güneş vurmuyor mu? #shorts') == 'aya güneş vurmuyor mu?'


def test_broken_title_answer_keeps_every_moment():
    class Fake:
        def map(self, f, xs):
            return [f(x) for x in xs]

        def chat_words(self, *a, **k):
            return '{yarim', {}
    items = [{'ilk': 0, 'vurus': 0, 'son': 0, 'olay': 'o'}]
    assert m.titles(Fake(), '', items, lines(2), 1) == items


if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('moments: %d test gecti' % n)
