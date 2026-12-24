"""python -X utf8 -I tests/test_sub_check.py"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import sub_check as sc  # noqa: E402


def ws(text, p=0.5):
    return [{'w': w, 'p': p} for w in text.split()]


def test_spans_and_line():
    w = ws('bir') + ws('kırgız', 0.95) + ws('tü gördüm bak')
    assert sc.spans(w) == [(0, 1), (2, 2), (4, 1)]
    assert sc.line(w, {0: (1, 1), 2: (2, 2)}) == '[1:bir] kırgız [2:tü gördüm] bak'


def test_widen():
    w = ws('daha', 0.9) + ws('tü') + ws('gördüm.', 0.8)
    assert sc.widen(w, 1, 1, 'tükürdüm') == (1, 2)
    assert sc.widen(w, 1, 1, 'tüm') == (1, 1)


def test_accept_keeps_punctuation_and_case():
    assert sc.accept(ws('cidami, de'), 0, 1, 'ciddi mi') == 'ciddi mi,'
    assert sc.accept(ws('Cidami de'), 0, 1, 'ciddi mi') == 'Ciddi mi'


def test_accept_refuses_unrelated_swear_and_numbers():
    assert sc.accept(ws('masa var'), 0, 1, 'helikopter') is None
    assert sc.accept(ws('siktir git'), 0, 1, 'sittir') is None
    assert sc.accept(ws('kaşar'), 0, 1, 'kasar', ['kaşar']) is None
    assert sc.accept(ws('25 kişi'), 0, 1, '26') is None


def test_sure_word_needs_closer_match():
    assert sc.accept(ws('kalem', 0.99), 0, 1, 'kalın') is None
    assert sc.accept(ws('kalem', 0.4), 0, 1, 'kalın') == 'kalın'


class Fake:
    def __init__(self, *out):
        self.out = list(out)

    def chat(self, *a, **k):
        return self.out.pop(0)

    def chat_words(self, *a, **k):
        return self.chat(*a, **k), {}


def test_only_marked_words_are_changed():
    segs = [{'words': ws('cidami') + ws('de atıyor bunlar', 0.95)}, {'words': ws('her şey tamam', 0.99)}]
    got = sc.check(Fake('{"d":["1=ciddi mi","7=taman","1=ciddi mi"]}'), 'oyun', segs)
    assert [(f['k'], f['n'], f['to']) for f in got] == [(0, 1, 'ciddi mi')], got


def test_ending_only_change_is_strict():
    assert sc.diff(ws('savaştı.'), 0, 1, 'savaşta.') == 1.0
    assert sc.diff(ws('zırı'), 0, 1, 'zırhı') == 0.2


def test_made_up_word_is_refused():
    assert sc.made_up('tünükledik', {'tünükledik': -5.0}, set())
    assert not sc.made_up('Calradia', {'calradia': -5.0}, {'calradia'})
    assert not sc.made_up('haydut', {'haydut': -0.3}, set())


def test_accept_never_drops_a_word():
    assert sc.accept(ws('al araya'), 0, 2, 'araya') is None


def test_broken_answer_changes_nothing():
    assert sc.check(Fake('bozuk'), 'oyun', [{'words': ws('bir iki')}]) == []


def test_foreign_letters_and_invented_tails_are_refused():
    assert sc.accept(ws('aldanmış\uc2a4\ud0c0hran'), 0, 1, 'aldanmış\uc2a4\ud0c0') is None
    assert sc.accept(ws('kapı'), 0, 1, 'k\u0430pı') is None                       # Kiril a
    assert sc.accept(ws('aldanmış'), 0, 1, 'aldanmışıran') is None
    assert sc.accept(ws('gel'), 0, 1, 'geldi') == 'geldi'


def test_word_heard_with_foreign_letters_cannot_be_invented():
    segs = [{'words': ws('aldanmıs\uc2a4\ud0c0') + ws('aldanmış', 0.99)}]
    assert sc.check(Fake('{"d":["1=aldanmaz"]}'), '', segs) == []
    assert [f['to'] for f in sc.check(Fake('{"d":["1=aldanmış"]}'), '', segs)] == ['aldanmış']


def test_impossible_turkish_is_made_up():
    assert sc.made_up('brtk', {}, set()) and sc.made_up('gelllir', {}, set())
    assert not sc.made_up('ciddi mi Türkçe saat', {}, set())


def test_unknown_game_prompt():
    seen = []

    class F(Fake):
        def chat(self, prompt, *a, **k):
            seen.append(prompt)
            return '{"d":[]}'
    sc.check(F(), 'oyun', [{'words': ws('bir')}])
    assert 'bilinmiyor' in seen[0] and 'Oyun: ' not in seen[0]


def test_everyday_speech_is_not_corrected():
    import text_tools as tt
    for a, b in (('sokuyodum', 'sokuyordum'), ('geliyon', 'geliyorsun'), ('bir şey', 'bi şey'), ('napıyon', 'ne yapıyorsun')):
        assert tt.street(a) == tt.street(b), a


def test_pick_hides_which_hearing_is_first_and_survives_rubbish():
    import json
    import sub_check as sc

    class Fake:
        def __init__(self, ans):
            self.ans = ans

        def map(self, f, xs):
            return [f(x) for x in xs]

        def chat(self, *a, **k):
            return self.ans
    ch = [{'a': 'x', 'b': 'y'}, {'a': 'x', 'b': 'y'}, {'a': 'x', 'b': 'y'}]
    assert sc.pick(Fake(json.dumps({'1': 'A', '2': 'A', '3': '?'})), '', [], ch) == ['b', 'a', '']
    assert sc.pick(Fake('{yarim'), '', [], ch) == ['', '', '']
    assert sc.pick(Fake('{}'), '', [], []) == []


if __name__ == '__main__':
    t = [v for k, v in list(globals().items()) if k.startswith('test_')]
    for f in t:
        f()
    print('sub_check: %d test gecti' % len(t))
