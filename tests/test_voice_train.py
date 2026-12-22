"""python -I tests/test_voice_train.py"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import voice_train as vtr  # noqa: E402

LOG = """[train] step 0: loss/diff: 0.9
[val] step 0: loss/total: 1.045253, loss/diff: 0.82
[val] step 100: loss/total: 0.815049, loss/diff: 0.77
[val] step 200: loss/total: 0.778257, loss/diff: 0.76
[val] step 300: loss/total: 0.779488, loss/diff: 0.75
"""


def test_parse_val():
    v = vtr.parse_val(LOG)
    assert v == {0: 1.045253, 100: 0.815049, 200: 0.778257, 300: 0.779488}


def test_best_step():
    v = vtr.parse_val(LOG)
    assert vtr.best_step(v, {0, 100, 200, 300}) == 200
    assert vtr.best_step(v, {100, 300}) == 300
    assert vtr.best_step({}, {100, 400}) == 400
    assert vtr.best_step({}, set()) is None


def test_default_steps():
    assert vtr.default_steps(0.2) == vtr.MIN_STEPS
    assert vtr.default_steps(1.0) == 600
    assert vtr.default_steps(10) == vtr.MAX_STEPS


def test_yaml_paths_forward_slash():
    y = vtr.yaml_text('C:\\m\\kizagan', 'C:\\w', 500)
    assert 'pretrained_path: C:/m/kizagan' in y and 'max_steps: 500' in y and '\\' not in y


if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('voice_train: %d test gecti' % n)
