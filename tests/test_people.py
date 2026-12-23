"""scripts/people.py: kisi tanimanin hesap kismi (model gerekmez)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import people  # noqa: E402

try:
    import numpy as np
except ImportError:
    np = None


class PickTest(unittest.TestCase):
    def test_unsure_and_overlapping_people_are_dropped(self):
        boxes = [(0, 0, 100, 200), (5, 5, 100, 200), (300, 0, 400, 100), (500, 0, 600, 100)]
        got = people.pick(boxes, [0.9, 0.8, 0.5, 0.1], 640, 360)
        self.assertEqual([g['p'] for g in got], [0.9, 0.5])

    def test_box_is_cut_to_the_picture(self):
        got = people.pick([(-20, -20, 700, 500)], [0.9], 640, 360)
        self.assertEqual((got[0]['x'], got[0]['y'], got[0]['w'], got[0]['h']), (0, 0, 1, 1))
        self.assertEqual(people.pick([(0, 400, 100, 500)], [0.9], 640, 360), [])   # alttaki bos serit

    @unittest.skipIf(np is None, 'numpy yok')
    def test_only_the_person_class_counts(self):
        raw = np.zeros((1, 8400, 85), np.float32)
        raw[0, 0, 4] = raw[0, 1, 4] = 1
        raw[0, 0, 5] = 0.9                       # insan
        raw[0, 1, 5], raw[0, 1, 7] = 0.6, 0.8    # araba, insandan olasi
        _, p = people.decode(raw)
        self.assertAlmostEqual(float(p[0]), 0.9, 5)
        self.assertEqual(float(p[1]), 0)


if __name__ == '__main__':
    unittest.main()
