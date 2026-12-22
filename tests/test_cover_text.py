import json
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import cover_text as ct  # noqa: E402


class FakeLlm:
    def __init__(self, replies):
        self.replies = list(replies)
        self.calls = 0

    def chat(self, prompt, temp, max_tokens, schema=None, seed=0):
        self.calls += 1
        return self.replies.pop(0) if self.replies else '{}'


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
        raw = 'tamam: {"anlar":[{"id":"1","secenekler":[{"l1":"A","l2":"B"}]}]} bitti'
        self.assertEqual(ct.parse(raw), {'1': [['A', 'B']]})
        self.assertEqual(ct.parse('bozuk'), {})

    def test_write_retries_when_an_item_has_no_valid_option(self):
        bad = json.dumps({'anlar': [{'id': '1', 'secenekler': [{'l1': 'EFSANE AN', 'l2': ''}]}]})
        good = json.dumps({'anlar': [{'id': '1', 'secenekler': [{'l1': 'TEK CAN KALDI', 'l2': ''}]}]})
        llm = FakeLlm([bad, good, "{}"])
        res = ct.write(llm, 'PUBG', [{'id': '1', 'text': 'tek can kaldı kaçıyoruz'}], [])
        self.assertEqual(llm.calls, 3)
        self.assertEqual(res['1'], [['TEK CAN KALDI', '']])


class JudgeTest(unittest.TestCase):
    def test_apply_scores_drops_low_and_sorts(self):
        cands = {'1': [['HAS TANE', 'SABİT'], ['ALANA GİRDİK', ''], ['JOHN WICK', 'MODU']]}
        scores = {('1', 0): 2, ('1', 1): 8, ('1', 2): 9}
        self.assertEqual(ct.apply_scores(cands, scores), {'1': [['JOHN WICK', 'MODU'], ['ALANA GİRDİK', '']]})

    def test_apply_scores_keeps_best_when_all_low_and_order_when_unscored(self):
        cands = {'1': [['A', ''], ['B', '']], '2': [['C', ''], ['D', '']]}
        got = ct.apply_scores(cands, {('1', 0): 2, ('1', 1): 3})
        self.assertEqual(got['1'], [['B', '']])
        self.assertEqual(got['2'], [['C', ''], ['D', '']])

    def test_parse_scores_ignores_bad_rows(self):
        raw = json.dumps({'puanlar': [{'id': '1', 'sira': 0, 'puan': 7}, {'id': '1'}]})
        self.assertEqual(ct.parse_scores(raw), {('1', 0): 7})
        self.assertEqual(ct.parse_scores('x'), {})


if __name__ == '__main__':
    unittest.main()
