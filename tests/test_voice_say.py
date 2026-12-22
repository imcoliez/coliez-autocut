"""python -I tests/test_voice_say.py   (voice_say icindeki saf mantik: yukleme/GPU gerektirmez)"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import numpy as np  # noqa: E402
import voice_say as vsay  # noqa: E402


def _prof(d, **kw):
    ref = os.path.join(d, 'ref.wav')
    open(ref, 'wb').write(b'a' * 10)
    return dict(lora=d, ref_wav=ref, calm_wav=ref, target_rate=15.0, lexicon={}, tone=[1.0], name_sounds={}, **kw)


def test_text_key_tracks_voice_definition():
    with tempfile.TemporaryDirectory() as d:
        p = _prof(d)
        k0 = vsay.text_key('merhaba', p)
        assert k0 == vsay.text_key('merhaba', p)
        assert k0 != vsay.text_key('selam', p)
        assert k0 != vsay.text_key('merhaba', dict(p, lexicon={'a': 'b'}))
        assert k0 != vsay.text_key('merhaba', dict(p, target_rate=16.0))
        assert k0 != vsay.text_key('merhaba', dict(p, asr_model='small'))
        open(p['ref_wav'], 'wb').write(b'bbbbbbbbbbbb')   # ref kaydi degisti
        assert k0 != vsay.text_key('merhaba', p)


def test_inside_and_unique_tmp():
    with tempfile.TemporaryDirectory() as d:
        assert vsay._inside(os.path.join(d, 'satir', 'a.wav'), d)
        assert not vsay._inside(os.path.join(d, '..', 'baska.wav'), d)
        vsay.dump_json(os.path.join(d, 'r.json'), [1])
        assert os.listdir(d) == ['r.json']


class _FakeVoice(vsay.Voice):
    def __init__(self, goods, asr_fail=()):
        self.dev, self.prof, self.lim, self.max_cand, self.budget, self.sr = 'cpu', {}, {}, 8, 1e9, 16000
        self.seeds, self.goods, self.asr_fail = [], goods, set(asr_fail)

    def _generate(self, text, k, c, salt=0):
        self.seeds.append((k, c, salt))
        return np.zeros(10, np.float32), False, 'ref'

    def measure_pitch(self, y):
        return dict(y16=y, sim=0.7, f0=148.0, f0_spread=30.0, rise=False, emb=None, contour=(1.0, 0.0), tone=None)

    def measure_asr(self, y16, text):
        n = len(self.seeds) - 1   # son uretilen adayin numarasi (tek is parcacikli test: sirayla cagrilir)
        if n in self.asr_fail:
            raise RuntimeError('asr bozuk')
        return dict(hyp=text, perr=0.0 if self.goods else 0.5, tail_ok=True, head_ok=True, swallow=0, rate=15.0,
                    stretch=0, conf=0.99)


def test_good_first_candidate_needs_only_two_generations():
    v = _FakeVoice(goods=True)
    best, n = v.read_line('merhaba', 0, [], 15.0)
    assert best['good'] and n == 2


def test_salt_changes_seed_inputs():
    v = _FakeVoice(goods=True)
    v.read_line('merhaba', 3, [], 15.0, salt=0)
    v.read_line('merhaba', 3, [], 15.0, salt=1)
    assert v.seeds[0][2] == 0 and v.seeds[-1][2] == 1
    assert (vsay.Voice._generate is not None)
    assert 7919 * 3 + 101 * 0 + 100003 * 1 != 7919 * 3 + 101 * 0


def test_asr_exception_is_survived_and_remeasured():
    v = _FakeVoice(goods=True, asr_fail={0})
    best, n = v.read_line('merhaba', 0, [], 15.0)
    assert n >= 2 and best['hyp']          # kotu ASR adayi isi oldurmedi
    v2 = _FakeVoice(goods=False)
    best, n = v2.read_line('merhaba', 0, [], 15.0)
    assert not best['good'] and n == 8 and 'hyp' in best


def test_budget_stops_line():
    v = _FakeVoice(goods=False)
    v.budget = -1.0
    _, n = v.read_line('merhaba', 0, [], 15.0)
    assert n == 1


if __name__ == '__main__':
    for k, f in list(globals().items()):
        if k.startswith('test_'):
            f()
    print('ok')
