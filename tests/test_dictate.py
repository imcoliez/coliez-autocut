"""Sesle yazma: ne zaman durulacagi, on yazimin dogru konusmaya ait olmasi."""
import os
import sys
import threading
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import dictate as D  # noqa: E402


class DictateTest(unittest.TestCase):
    def test_stops_after_speech_or_long_silence(self):
        self.assertFalse(D.ended([], 3))
        self.assertTrue(D.ended([], D.NO_SPEECH))
        self.assertFalse(D.ended([(1, 4)], 4.5))
        self.assertTrue(D.ended([(1, 4)], 4 + D.QUIET_END))
        self.assertFalse(D.ended([(1, 4), (6, 9)], 9.2))

    def test_early_text_is_used_only_for_the_same_ending(self):
        a = D.Ahead(lambda x: x + '!')
        self.assertIsNone(a.take(1.0))
        a.start(2.0, 'merhaba')
        self.assertEqual(a.take(2.05), 'merhaba!')
        self.assertIsNone(a.take(5.0))      # konusma surmus: bastan yazilir
        a.start(5.0, 'merhaba dunya')
        self.assertEqual(a.take(5.0), 'merhaba dunya!')

    def test_one_early_text_at_a_time(self):
        gate, seen = threading.Event(), []
        a = D.Ahead(lambda x: (seen.append(x), gate.wait(5))[0] or x)
        a.start(1.0, 'a')
        a.start(3.0, 'b')
        gate.set()
        self.assertIsNone(a.take(3.0))
        self.assertEqual(seen, ['a'])


if __name__ == '__main__':
    unittest.main()
