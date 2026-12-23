import json
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import cover_text as ct  # noqa: E402


class FakeLlm:
    def __init__(self, replies):
        self.replies = list(replies)
        self.calls = 0

    def chat(self, prompt, temp, max_tokens, schema=None, seed=0, repeat=1.05):
        self.calls += 1
        return self.replies.pop(0) if self.replies else '{}'

    def chat_words(self, *a, **k):
        return self.chat(*a, **k), {}


class CoverTextTest(unittest.TestCase):
    def test_tidy_uppercases_turkish_and_strips_emoji(self):
        self.assertEqual(ct.tidy('  polisten kaçtık! \U0001F602 '), 'POLİSTEN KAÇTIK!')
        self.assertEqual(ct.tidy('ışık'), 'IŞIK')

    def test_check_rejects_cliche_swear_and_long(self):
        self.assertIsNone(ct.check(['bunu görmen lazım', '']))
        self.assertIsNone(ct.check(['siktir git', '']))
        self.assertIsNone(ct.check(['bu çok uzun bir kapak yazısı oldu', '']))
        self.assertIsNone(ct.check(['hain', 'çıktı'], bad=['hain']))
        self.assertEqual(ct.check(['', 'son daire']), ['SON DAİRE', ''])
        self.assertEqual(ct.check(['bankayı soyduk', '5 yıldız']), ['BANKAYI SOYDUK', '5 YILDIZ'])

    def test_rank_prefers_grounded_and_dedupes(self):
        src = 'polis peşimizde arabayla kaçıyoruz köprüden atladık'
        opts = [['UZAYLI GELDİ', ''], ['POLİSTEN KAÇTIK', ''], ['polisten kaçtık', ''], ['KÖPRÜDEN', 'ATLADIK']]
        got = ct.rank(opts, src)
        self.assertEqual(got[0], ['POLİSTEN KAÇTIK', ''])
        self.assertEqual(len(got), 3)
        self.assertEqual(got[-1], ['UZAYLI GELDİ', ''])

    def test_parse_handles_wrapped_and_broken_json(self):
        raw = 'tamam: {"anlar":[{"id":"1","olay":"x","yazilar":["ordu dağıldı"]}]} bitti'
        self.assertEqual(ct.parse(raw), {'1': {'olay': 'x', 'opts': [['ordu', 'dağıldı']]}})
        self.assertEqual(ct.parse('bozuk'), {})

    def test_split_lines_balances_and_keeps_order(self):
        self.assertEqual(ct.split_lines('polisten kaçtık'), ['polisten', 'kaçtık'])
        self.assertEqual(ct.split_lines('son dairede tek başıma'), ['son dairede', 'tek başıma'])
        self.assertEqual(ct.split_lines('kaçtık'), ['kaçtık', ''])

    def test_write_retries_only_items_without_a_good_text(self):
        def reply(i, *ys):
            return json.dumps({'anlar': [{'id': i, 'olay': 'o', 'yazilar': list(ys)}]})
        judge = lambda v: json.dumps({'1': v})
        llm = FakeLlm([reply('1', 'can yok imkansız'), judge(2), reply('1', 'tek can kaldı'), judge(9)])
        with mock.patch.object(ct, 'ROUNDS', 2):
            res = ct.write(llm, 'PUBG', [{'id': '1', 'text': 'tek can kaldı kaçıyoruz'}], [])
        self.assertEqual(llm.calls, 4)
        self.assertEqual(res['1'], [['TEK CAN', 'KALDI']])


class UnsureWordTest(unittest.TestCase):
    def test_made_up_word_is_dropped(self):
        import llm as lm
        tok = lambda s, p: {'token': s, 'bytes': list(s.encode('utf-8')), 'logprob': p}
        sure = lm.word_confidence([tok(' TÜ', -4.0), tok('NÜ', -5.0), tok('KLEDİK', -0.1), tok(' AD', -3.0), tok('AMI', -0.2)])
        self.assertEqual(sure, {'tünükledik': -5.0, 'adamı': -0.2})
        got = {'1': {'olay': 'x', 'opts': [['ADAMI', 'TÜNÜKLEDİK'], ['ADAMI', '']]}}
        self.assertEqual(ct.drop_unsure(got, sure)['1']['opts'], [['ADAMI', '']])


class JudgeTest(unittest.TestCase):
    def test_choose_drops_low_and_sorts_but_never_empty(self):
        self.assertEqual(ct.choose([(2, 'a'), (8, 'b'), (9, 'c')]), ['c', 'b'])
        self.assertEqual(ct.choose([(2, 'a'), (3, 'b')]), ['b'])
        self.assertEqual(ct.choose([]), [])

    def test_parse_scores_ignores_bad_rows(self):
        self.assertEqual(ct.parse_scores('{"1": 7, "2": "iyi"}', [('1', 0), ('1', 1)]), {('1', 0): 7})
        self.assertEqual(ct.parse_scores('x', [('1', 0)]), {})


def test_every_option_is_scored_and_covers_do_not_repeat():
    keys = ct.judge_keys(['0', '1'], {'0': [['A', 'B'], ['C', 'D']], '1': [['E', '']]})
    assert keys == [('0', 0), ('0', 1), ('1', 0)] and ct.judge_schema(keys)['required'] == ['1', '2', '3']
    assert ct.parse_scores('{"1": 7, "3": 9}', keys) == {('0', 0): 7, ('1', 0): 9} and ct.parse_scores('x', keys) == {}
    r = ct.unrepeat({'0': [['GEL', 'BURAYA']], '1': [['GEL', 'BURAYA'], ['AT', 'DURDU']], '2': [['GEL', 'BURAYA']]})
    assert r['1'][0] == ['AT', 'DURDU'] and r['2'] == [['GEL', 'BURAYA']]


def test_broken_and_invented_texts_are_refused():
    for bad in ('engel koydu sinirlendi', 'amını okuyayım', 'sıçtık resmen'):
        assert ct.check(ct.split_lines(bad)) is None, bad
    for good in ('mızrak atı durdurdu', 'haydutu vurduk', 'kurdu vurduk', 'şimdi yandık', 'kapıyı açtı', 'eve götürdük', 'boks yaptık', 'sikke bulduk'):
        assert ct.check(ct.split_lines(good)), good
    it = {'id': '1', 'text': 'kral temizletti bize ayı', 'olay': 'Kral mesaj yolladı'}
    assert ct.usable([['KRAL', 'KIZDI'], ['AYI', 'TEMİZLEDİK'], ['ORDU', 'DAĞILDI']], it, '', []) == [['AYI', 'TEMİZLEDİK']]


def test_prompt_without_a_known_game():
    seen = []

    class Fake(FakeLlm):
        def chat(self, prompt, *a, **k):
            seen.append(prompt)
            return super().chat(prompt, 0, 0)
    raw = json.dumps({'anlar': [{'id': '1', 'olay': 'o', 'yazilar': ['tek can kaldı']}]})
    ct.write(Fake([raw, '{"1": 9}']), 'oyun', [{'id': '1', 'text': 'tek can kaldı'}], [])
    assert len(seen) == 2 and all('bilinmiyor' in p and 'Oyun: ' not in p for p in seen)


if __name__ == '__main__':
    for name, fn in sorted(globals().items()):      # sinif disindaki testler
        if name.startswith('test_') and callable(fn):
            fn()
    unittest.main()
