import json
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import cover_wish as cw  # noqa: E402

EMPTY = {'resim': '', 'yazi': None, 'fx': '', 'yer': -1}


def tidy(wish='', text='', **fields):
    return cw.tidy(json.dumps(fields, ensure_ascii=False), wish, text)


class FakeLlm:
    def __init__(self, reply):
        self.reply = reply

    def chat(self, prompt, temp, max_tokens, schema=None, seed=0, repeat=1.05):
        self.prompt, self.schema = prompt, schema
        return self.reply


class CoverWishTest(unittest.TestCase):
    def test_broken_answers_change_nothing(self):
        for raw in (None, '', 'olmaz', '{"resim":"Add ra', '[]', '"x"', '5', 'null', '{}'):
            self.assertEqual(cw.tidy(raw), EMPTY, raw)
        self.assertEqual(tidy(resim=['a'], yazi=5, yazi_rengi=['kan'], yazi_yeri=['ust']), EMPTY)
        self.assertEqual(tidy(resim=None, yazi=None, yazi_rengi='mor', yazi_yeri='orta'), EMPTY)

    def test_a_full_answer(self):
        self.assertEqual(tidy(resim=' Add  rain. ', yazi='polisten kaçtık', yazi_rengi='kan', yazi_yeri='sag_alt'),
                         {'resim': 'Add rain.', 'yazi': ['POLİSTEN', 'KAÇTIK'], 'fx': 'kan', 'yer': 6})

    def test_turkish_capitals(self):
        self.assertEqual(tidy(yazi='ışığı söndürdük')['yazi'], ['IŞIĞI', 'SÖNDÜRDÜK'])
        self.assertEqual(tidy(yazi='kardeşimi kurtardım')['yazi'], ['KARDEŞİMİ', 'KURTARDIM'])
        self.assertEqual(tidy(yazi='İHANET')['yazi'], ['İHANET', ''])

    def test_swear_and_empty_words_are_dropped(self):
        for w in ('siktir git', '...', "'", '😂', '  ', 'yok', 'Boş'):
            self.assertIsNone(tidy(yazi=w)['yazi'], w)
        self.assertEqual(tidy(wish='yazı yok olsun', yazi='yok')['yazi'], ['YOK', ''])

    def test_repeating_the_old_words_is_not_a_change(self):
        self.assertIsNone(tidy(text='KARDEŞİNİ KURTARDIK', yazi='kardeşini kurtardık')['yazi'])

    def test_words_need_an_explicit_request(self):
        self.assertIsNone(tidy(yeni_soz='yok', yazi='yağmur yağsın')['yazi'])
        self.assertEqual(tidy(yeni_soz='var', yazi='yağmur yağdı')['yazi'], ['YAĞMUR', 'YAĞDI'])

    def test_quotes_are_stripped_and_long_words_end_at_a_space(self):
        self.assertEqual(tidy(yazi="'köprüden atladık'")['yazi'], ['KÖPRÜDEN', 'ATLADIK'])
        long = 'bugün polisten kaçarken arabayı uçurumdan denize attık ama kurtulduk'
        got = ' '.join(tidy(yazi=long)['yazi'])
        self.assertLessEqual(len(got), cw.TEXT_MAX)
        self.assertTrue(cw.upper_tr(long).startswith(got + ' '))

    def test_letters_are_never_painted(self):
        for s in ('Make the titles bigger.', 'Write POLIS on the wall.', 'Enlarge the logo.', 'Add a sign that says HELLO.', 'Change the TEXT to red.', 'Use a new font.'):
            self.assertEqual(tidy(resim=s)['resim'], '', s)
            self.assertEqual(tidy(resim=s + ' Add rain.')['resim'], 'Add rain.', s)
        self.assertEqual(tidy(resim='Make the text red and add thick smoke.')['resim'], 'Add thick smoke.')
        self.assertEqual(tidy(resim='Make it night, add fire, and move the text to the left.')['resim'], 'Make it night, add fire.')

    def test_ordinary_sentences_stay(self):
        for s in ('Put a sword and a shield in his hand.', 'Make it night and add rain.', 'Add a neon sign.', 'Remove the men in the background.'):
            self.assertEqual(tidy(resim=s)['resim'], s)
        self.assertLessEqual(len(tidy(resim='Add a big fire. ' * 60)['resim']), cw.EN_MAX)

    def test_colours_and_places(self):
        for fx in cw.FX:
            self.assertEqual(tidy(yazi_rengi=fx)['fx'], fx)
        self.assertEqual([tidy(yazi_yeri=k)['yer'] for k in cw.SPOTS], list(range(7)))

    def test_understand_passes_wish_and_text_safely(self):
        llm = FakeLlm('{"resim":"","yazi":"kardeşini kurtardık","yazi_rengi":"kan","yazi_yeri":"yok"}')
        got = cw.understand(llm, 'yazıyı "kırmızı" {yap}' + 'a' * 900, 'KARDEŞİNİ KURTARDIK')
        self.assertEqual(got, dict(EMPTY, fx='kan'))
        self.assertIn("'kırmızı' {yap}", llm.prompt)
        self.assertNotIn('a' * (cw.WISH_MAX + 1), llm.prompt)
        self.assertEqual(llm.schema, cw.SCHEMA)


if __name__ == '__main__':
    unittest.main()
