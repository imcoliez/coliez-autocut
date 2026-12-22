"""python -I tests/test_sub_overlay.py"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import sub_overlay as so  # noqa: E402


def test_slide_in_hold_out():
    assert so.slide(0) == 0 and so.slide(2.0) == 1.0
    assert 0 < so.slide(so.IN_END / 2) < 1
    assert so.slide(so.DUR) == 0


def test_clicks_in_order():
    assert so.state(0.5) == {'like': False, 'sub': False, 'comment': False}
    assert so.state(2.0) == {'like': True, 'sub': True, 'comment': False}
    assert all(so.state(3.5).values())


def test_cursor_reaches_buttons():
    pos = {'like': (100, 100), 'sub': (300, 100), 'comment': (500, 100)}
    for name, at in so.CLICKS:
        x, y = so.cursor_target(at, pos)
        assert (round(x), round(y)) == pos[name]


def test_sound_is_quiet_and_timed():
    import numpy as np
    y = so.sound_track()
    assert len(y) == int(so.DUR * so.SFX_SR)
    assert np.abs(y).max() < 0.2                      # anlatimi bastirmaz
    at = int(so.CLICKS[0][1] * so.SFX_SR)
    assert np.abs(y[at:at + 500]).max() > np.abs(y[at - 3000:at - 2500]).max()


if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('sub_overlay: %d test gecti' % n)
