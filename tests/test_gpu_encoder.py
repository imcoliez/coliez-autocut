"""python -I tests/test_gpu_encoder.py (ekran karti ve model gerektirmez)"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import gpu_encoder as G  # noqa: E402

try:
    import numpy as np
except ImportError:
    np = None

# dosyalar eksik ya da dogrulanmamissa kart hic kullanilmaz
with tempfile.TemporaryDirectory() as rt:
    assert G.files(rt) is None
    os.makedirs(os.path.join(rt, 'speech', 'pkg'))
    open(os.path.join(rt, 'speech', 'pkg', '.kurulum-tamam'), 'w').close()
    onnx = os.path.join(rt, 'speech', G.ONNX)
    open(onnx, 'w').close()
    assert G.files(rt) is None
    open(onnx + '.ok', 'w').close()
    assert G.files(rt) == (os.path.join(rt, 'speech', 'pkg'), onnx)
assert G.ready('small') is None
assert len(G.REFERENCE) == 88

# olumsuz karar kalici degil: ayni gun tekrar denenmez, sonra denenir; olumlu karar kalir
with tempfile.TemporaryDirectory() as rt:
    tries, answer = [], {'code': 1}

    class Done:
        stdout, stderr = 'GPU_ENC 9.0 0.9', ''
        returncode = property(lambda self: answer['code'])
    G.folder, G.stamp = lambda: rt, lambda onnx: 'kart'
    real_run, G.subprocess.run = G.subprocess.run, lambda *a, **k: tries.append(1) or Done()
    now = G.time.time()
    clock = {'t': now}
    real_time, G.time.time = G.time.time, lambda: clock['t']
    try:
        assert not G.works('p', 'o') and not G.works('p', 'o') and len(tries) == 1
        clock['t'], answer['code'] = now + G.RETRY_SEC + 5, 0
        assert G.works('p', 'o') and len(tries) == 2
        clock['t'] += 9 * G.RETRY_SEC
        assert G.works('p', 'o') and len(tries) == 2
    finally:
        G.subprocess.run, G.time.time = real_run, real_time

if np is not None:
    assert G.similarity(G.REFERENCE, G.REFERENCE) > 0.999
    assert G.similarity([float('nan')] * 88, G.REFERENCE) == 0.0
    assert G.sample(np.zeros((1, 1500, 1280))).size == len(G.REFERENCE)

    class Model:
        def encode(self, f):
            return 'islemci'

    x, real = np.zeros((G.MELS, G.FRAMES), np.float32), G.encode
    mode = {'v': 'iyi'}

    def fake(s, f):
        if mode['v'] == 'hata':
            raise RuntimeError('surucu sifirlandi')
        return np.full((1, 2, 2), np.nan if mode['v'] == 'bozuk' else 1.0)
    G.encode = fake
    for bad in ('hata', 'bozuk'):
        mode['v'] = 'iyi'
        e = G.Encoder(Model(), object(), lambda y: 'kart')
        assert e(x) == 'kart'
        mode['v'] = bad
        assert e(x) == 'islemci'
        mode['v'] = 'iyi'
        assert e(x) == 'islemci'      # bir kez birakilan karta ayni iste donulmez
    # bellek dolup yavaslarsa STALL_MAX parcadan sonra islemci
    G.STALL_SEC = -1
    e = G.Encoder(Model(), object(), lambda y: 'kart')
    assert [e(x) for _ in range(G.STALL_MAX + 1)] == ['kart'] * G.STALL_MAX + ['islemci']
    G.encode = real
print('test_gpu_encoder: OK')
