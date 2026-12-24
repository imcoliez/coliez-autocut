import contextlib
import io
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import tts  # noqa: E402

TONE = (0.3 * np.sin(np.arange(48000) * 2 * np.pi * 200 / 48000)).astype(np.float32)


class Text(unittest.TestCase):
    def test_numbers_and_signs_become_words(self):
        s = tts.spoken('Selam (yani merhaba), %20 indirim ve 1.250 abone!')
        self.assertNotRegex(s, r'[\d()%]')
        self.assertIn('yüzde yirmi', s)
        self.assertIn('bin iki yüz elli', s)

    def test_leading_bracket_is_never_a_voice_description(self):
        self.assertFalse(tts.spoken('(gülerek) Nasılsın?').startswith('('))

    def test_links_and_symbols_only(self):
        self.assertEqual(tts.spoken('https://a.b/c ... !!!'), '')

    def test_misses(self):
        self.assertEqual(tts.misses('Hiçbir şey olmadı.', 'hiç bir şey olmadı'), 0)
        self.assertEqual(tts.misses('Kale düştü.', 'Kale düştü. Altyazı M.K.'), 0)
        self.assertGreater(tts.misses('Çok hasar aldık.', 'Çok asar aldık.'), 0)
        self.assertEqual(tts.misses(tts.spoken('Bugün GTA 5 oynuyoruz.'), 'Bugün GTA V oynuyoruz.'), 0)
        self.assertGreater(tts.misses('Çok hasar aldık.', ''), 0)

    def test_odd_length(self):
        t = 'Bugün düşmanlara çok büyük hasar verdik.'
        self.assertTrue(tts.odd_length(t, 0.6))
        self.assertTrue(tts.odd_length(t, 15))
        self.assertFalse(tts.odd_length(t, 2.6))


class Sound(unittest.TestCase):
    def test_tidy_trims_and_levels(self):
        x = np.concatenate([np.zeros(48000, np.float32), TONE, np.zeros(48000, np.float32)])
        a, b = tts.tidy(x), tts.tidy(x * 0.1)
        self.assertLess(len(a), 48000 * 1.2)
        self.assertLessEqual(float(np.abs(a).max()), tts.PEAK + 1e-3)
        self.assertAlmostEqual(float(np.abs(a).max()), float(np.abs(b).max()), places=2)
        self.assertEqual(len(tts.tidy(np.zeros(48000, np.float32))), 0)

    def test_loud_model_output_is_not_clipped(self):
        self.assertLessEqual(float(np.abs(tts.tidy(TONE * 5)).max()), tts.PEAK + 1e-3)

    def test_join(self):
        with tempfile.TemporaryDirectory() as d:
            for i in range(2):
                tts.write_wav(os.path.join(d, 'c%d.wav' % i), TONE)
            out = os.path.join(d, 'tam.wav')
            sec = tts.join([{'f': 'c0.wav', 'bosluk': 0.5}, {'f': 'c1.wav', 'bosluk': 0.5}], out, d)
            self.assertAlmostEqual(sec, 2.5, places=2)
            self.assertEqual(tts.read_wav(out)[1], 48000)
            with self.assertRaises(ValueError):
                tts.join([{'f': '../c0.wav'}], out, d)


class Run(unittest.TestCase):
    def go(self, marks, pause_at=None, done=()):
        seeds, d = [], tempfile.mkdtemp()
        for i in done:
            tts.write_wav(os.path.join(d, 'c%d.wav' % i), TONE)

        class Fake:
            def __enter__(self):
                return self

            def __exit__(self, *_):
                pass

            def say(self, text, voice, seed):
                seeds.append(seed)
                if pause_at == len(seeds):
                    open(os.path.join(d, 'ara'), 'w').close()
                return np.tile(TONE, 2)

            def misses(self, text, x):
                return marks.pop(0) if marks else 0
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            best = tts.run([{'i': i, 's': 'Bugün kaleyi aldık hep.', 'tohum': 1, 'okundu': i in done} for i in range(2)], 'v', d, Fake, Fake)
        return best, seeds, [json.loads(x[9:]) for x in out.getvalue().splitlines()], d

    def test_bad_sentence_is_read_again_with_other_seeds(self):
        best, seeds, ev, d = self.go([2, 0, 1, 0])
        self.assertEqual(best, {0: 0, 1: 0})
        self.assertEqual(seeds, [1, 1, 1001, 2001])
        self.assertTrue(os.path.exists(os.path.join(d, 'c0.wav')))
        self.assertEqual([e['fark'] for e in ev if e['asama'] == 'dinlendi'], [2, 0, 1, 0])

    def test_worse_reading_never_replaces_a_better_one(self):
        self.assertEqual(self.go([1, 0, 3, 2])[0][0], 1)

    def test_unheard_sentence_is_kept(self):
        best, seeds, _, _ = self.go([-1, -1])
        self.assertEqual((best, len(seeds)), ({0: -1, 1: -1}, 2))

    def test_pause_for_chat_then_only_the_rest_is_read(self):
        best, _, ev, _ = self.go([0, 0], pause_at=1)
        self.assertEqual((best, [e['i'] for e in ev]), ({}, [0]))
        best, seeds, _, _ = self.go([0, 0], done=(0,))
        self.assertEqual((best, len(seeds)), ({0: 0, 1: 0}, 1))


class LongVowels(unittest.TestCase):
    def test_long_a_words_are_stretched_with_their_suffixes(self):
        self.assertEqual(tts.stretch('Arıza var. Normal bir arızadan farklı, arızalı.'), 'Aarıza var. Normal bir aarızadan farklı, aarızalı.')
        self.assertEqual(tts.stretch('Hazır mısın? Bazı hatıralar lazım, razıyım; ailesi yani tarihi sahilde.'), 'Haazır mısın? Baazı haatıralar laazım, raazıyım; aailesi yaani taarihi saahilde.')

    def test_other_words_stay(self):
        for s in ('ışık kapı kırmızı sanıyordum', 'hala hazine kadar sabah yanık yanımda valiz', 'baz tanıdık katılmak kanıt yanı başında', 'pazarı yazı kazı tarım arı'):
            self.assertEqual(tts.stretch(s), s)


class Tone(unittest.TestCase):
    def wave(self, hz, sec=3):
        t = np.arange(tts.RATE * sec) / tts.RATE
        return sum(np.sin(2 * np.pi * hz * k * t) / k for k in (1, 2, 3)).astype(np.float32) * 0.2

    def test_tone_is_the_pitch(self):
        self.assertAlmostEqual(tts.tone(self.wave(200)), 12, delta=0.5)
        self.assertIsNone(tts.tone(self.wave(200, 1)))
        self.assertIsNone(tts.tone(np.zeros(tts.RATE * 3, np.float32)))

    def test_shouting_is_noticed_and_softened(self):
        calm, high = self.wave(150), self.wave(260, 1)
        self.assertEqual(tts.shout(np.concatenate([calm, calm])), 0)
        self.assertGreater(tts.shout(np.concatenate([calm, high, calm])), 8)
        x = tts.calm(np.concatenate([calm, calm[:tts.RATE] * 2.5, calm]))
        mid, side = x[int(3.4 * tts.RATE):int(3.6 * tts.RATE)], x[tts.RATE:int(1.2 * tts.RATE)]
        self.assertLess(np.sqrt((mid ** 2).mean()) / np.sqrt((side ** 2).mean()), 1.6)
        np.testing.assert_allclose(side, calm[tts.RATE:int(1.2 * tts.RATE)], rtol=1e-3)

    def test_exclamation_marks_do_not_make_the_voice_shout(self):
        self.assertEqual(tts.spoken('Emindi! Ne!? Hadi!!! Dur.'), 'Emindi. Ne? Hadi. Dur.')

    def test_a_drifted_part_is_read_again_and_the_closest_kept(self):
        d, said, me = tempfile.mkdtemp(), [], self

        class Fake:
            def __enter__(self):
                return self

            def __exit__(self, *_):
                pass

            def say(self, text, voice, seed):
                said.append((text, seed))
                return me.wave(260 if text == 'b' and seed < 2000 else 200)

            def misses(self, text, x):
                return 0
        with contextlib.redirect_stdout(io.StringIO()), mock.patch.object(tts, 'odd_length', return_value=False):
            tts.run([{'i': i, 's': s, 'tohum': 1, 'okundu': False} for i, s in enumerate('abcd')], 'v', d, Fake, Fake)
        self.assertEqual([s for s in said if s[1] > 1], [('b', 1001), ('b', 2001)])
        self.assertAlmostEqual(tts.tone(tts.read_wav(os.path.join(d, 'c1.wav'))[0]), 12, delta=0.5)


class Voices(unittest.TestCase):
    def test_both_voices_ship_with_the_panel(self):
        base = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'sounds')
        for v in tts.VOICES:
            x, rate = tts.read_wav(os.path.join(base, 'ses_%s.wav' % v))
            self.assertEqual(rate, 16000)
            self.assertGreater(len(x) / rate, 4)

    def test_only_the_two_ready_voices_are_accepted(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, 'is.json')
            with open(p, 'w', encoding='utf-8') as f:
                json.dump({'ses': '../baskasi', 'cumleler': []}, f)
            with self.assertRaises(RuntimeError), mock.patch.object(tts, 'Reader'):
                tts.main(['--root', d, '--work', 'work/x', '--input', p, '--llama', 'x'])


if __name__ == '__main__':
    unittest.main()
