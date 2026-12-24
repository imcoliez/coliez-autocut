"""python -I tests/test_llm.py"""
import json
import os
import sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import llm as sw  # noqa: E402


def test_parse_events_full_and_truncated():
    full = '{"olaylar":[{"t":"1:00","olay":"x","tur":"komik"}]}'
    assert sw.parse_events(full) == [{'t': '1:00', 'olay': 'x', 'tur': 'komik'}]
    cut = '{"olaylar": [{"t": "0:04", "olay": "Park \\"ettim\\".", "tur": "normal"}, {"t": "0:23", "olay": "Dev'
    assert sw.parse_events(cut) == [{'t': '0:04', 'olay': 'Park "ettim".', 'tur': 'normal'}]


def test_event_schema_only_allows_real_stamps():
    s = sw.event_schema(['[0:15] merhaba', '1:02:30 vurdum', 'damgasiz'])
    assert s['properties']['olaylar']['items']['properties']['t']['enum'] == ['0:15', '1:02:30']
    assert sw.event_schema(['damgasiz']) is sw.EVENT_SCHEMA and 'enum' not in sw.EVENT_SCHEMA['properties']['olaylar']['items']['properties']['t']
    import text_tools as st
    assert st.timeline([{'s': 75, 't': 'selam'}])[0] and sw.STAMP.match(st.timeline([{'s': 75, 't': 'selam'}])[0])


def test_cpu_server_pointer():
    import tempfile
    old = os.environ.get('LOCALAPPDATA')
    with tempfile.TemporaryDirectory() as d:
        os.environ['LOCALAPPDATA'] = d
        try:
            assert sw.cpu_server('gpu.exe') == 'gpu.exe'  # isaretci yok: ayni exe (-ngl 0)
            rt = os.path.join(d, 'ColiezAutoCut', 'runtime')
            os.makedirs(rt)
            exe = os.path.join(rt, 'llama-cpu.exe')
            open(exe, 'w').close()
            with open(os.path.join(rt, 'llama_cpu.txt'), 'w', encoding='utf-8-sig') as f:
                f.write(exe + '\n')
            assert sw.cpu_server('gpu.exe') == exe
        finally:
            if old is None:
                os.environ.pop('LOCALAPPDATA', None)
            else:
                os.environ['LOCALAPPDATA'] = old


def test_llm_falls_back_to_cpu_once():
    calls = []
    orig = sw.Llm._start

    def fake(self, exe, model, ngl):
        calls.append((exe, ngl, self.cpu))
        if not self.cpu:
            raise RuntimeError('Yazi modeli baslatilamadi.')
    sw.Llm._start = fake
    try:
        sw.Llm('gpu.exe', 'm.gguf', -1)
        assert calls == [('gpu.exe', -1, False), (sw.cpu_server('gpu.exe'), 0, True)]
        calls.clear()
        sw.Llm._start = lambda self, e, m, n: (calls.append(n), (_ for _ in ()).throw(RuntimeError('x')))
        try:
            sw.Llm('gpu.exe', 'm.gguf', 0)
            assert False
        except RuntimeError:
            assert calls == [0]  # zaten CPU: ikinci deneme yok
    finally:
        sw.Llm._start = orig


class _Proc:
    def __init__(self, dead):
        self.dead = dead

    def poll(self):
        return 1 if self.dead else None


def test_llm_chat_falls_back_to_cpu_when_server_dies():
    orig_start, orig_open = sw.Llm._start, sw.LOCAL.open
    starts, ports = [], []

    def fake_start(self, exe, model, ngl, extra=()):
        starts.append((exe, ngl, self.cpu))
        self.port = 1000 + len(starts)
        self.proc = _Proc(False)

    class Resp:
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def read(self, *a):
            return b'{"choices":[{"message":{"content":"tamam"}}]}'

    def fake_open(req, timeout=None):
        ports.append(req.full_url)
        if len(ports) == 1:
            llm.proc = _Proc(True)  # ekran kartindaki sunucu istek sirasinda oldu
            raise ConnectionResetError('reset')
        return Resp()
    sw.Llm._start, sw.LOCAL.open = fake_start, fake_open
    try:
        llm = sw.Llm('gpu.exe', 'm.gguf', -1)
        assert llm.chat('x', 0.1, 10) == 'tamam'
        assert [s[1] for s in starts] == [-1, 0] and llm.cpu
        assert ':1001/' in ports[0] and ':1002/' in ports[1]  # yeni (CPU) sunucuya tekrar gonderildi
        # zaten CPU'daysa ve sunucu olduyse yeniden baslatma yok: hata
        starts.clear()
        ports.clear()
        cpu = sw.Llm('gpu.exe', 'm.gguf', 0)
        llm = cpu
        try:
            cpu.chat('x', 0.1, 10)
            assert False
        except OSError:
            assert len(starts) == 1
    finally:
        sw.Llm._start, sw.LOCAL.open = orig_start, orig_open


def test_gpu_start_tries_compressed_memory_first_then_plain_then_cpu():
    orig, calls = sw.Llm._start, []

    def fake_start(self, exe, model, ngl, extra=()):
        calls.append((ngl, tuple(extra)))
        if ngl != 0:
            raise RuntimeError('acilmadi')
    sw.Llm._start = fake_start
    try:
        assert sw.Llm('gpu.exe', 'm.gguf', -1).cpu
        assert calls == [(-1, tuple(sw.KV_Q8)), (-1, ()), (0, ())]
    finally:
        sw.Llm._start = orig


def test_wait_has_absolute_cap():
    orig_open, orig_sleep, orig_mono = sw.LOCAL.open, sw.time.sleep, sw.time.monotonic
    clock = [0.0]

    def frozen_open(*a, **k):
        clock[0] += 20.0  # her tur 'donmus' gibi uzun: bosluk kurali saymaz, yalnizca mutlak sinir durdurur
        raise OSError('bekle')
    sw.LOCAL.open, sw.time.sleep, sw.time.monotonic = frozen_open, lambda s: None, lambda: clock[0]
    try:
        llm = sw.Llm.__new__(sw.Llm)
        llm.proc, llm.port = _Proc(False), 1
        try:
            llm._wait(30)
            assert False
        except RuntimeError as e:
            assert 'zamaninda' in str(e)
        assert clock[0] <= 30 * sw.WAIT_HARD_FACTOR + 20
    finally:
        sw.LOCAL.open, sw.time.sleep, sw.time.monotonic = orig_open, orig_sleep, orig_mono


def test_slots_follow_the_free_room_on_the_card():
    seen = []

    class Proc(_Proc):
        def __init__(self, cmd, **kw):
            super().__init__(False)
            seen.append(cmd)
    keep = sw.vram.plan, sw.start, sw.Llm._wait
    sw.start, sw.Llm._wait = lambda cmd, **kw: (Proc(cmd, **kw), None), lambda self, limit: None
    try:
        for room, slots in ((None, 3), (6000, 3), (3400, 1)):
            sw.vram.plan = lambda exe, r=room: ([], r)
            llm = sw.Llm('gpu.exe', 'm.gguf')
            cmd = seen[-1]
            assert cmd[cmd.index('-np') + 1] == str(slots + 1) and llm.slots() == slots
            assert llm.map(lambda x: x * 2, [1, 2, 3, 4]) == [2, 4, 6, 8]
    finally:
        sw.vram.plan, sw.start, sw.Llm._wait = keep


def test_serve_ends_when_the_model_server_dies():
    """Model sunucusu cokunce --serve sureci de biter: panel olu kapiyi kullanmaya devam etmez."""
    import subprocess, sys
    code = ("import sys, subprocess; sys.path.insert(0, %r); import llm\n"
            "class F:\n"
            "    port, cpu, tight = 5, False, False\n"
            "    def __init__(self, *a): self.proc = subprocess.Popen([sys.executable, '-c', 'pass'], stdin=subprocess.DEVNULL)\n"
            "    def close(self): pass\n"
            "llm.Llm = F; llm.serve(['x', 'y'])") % os.path.dirname(os.path.abspath(sw.__file__))
    p = subprocess.Popen([sys.executable, '-I', '-c', code], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    try:
        assert p.stdout.readline().strip() == b'PORT 5'
        assert p.wait(20) == 1
    finally:
        p.kill()


def test_unknown_game_and_address_events():
    seen = []

    class Fake:
        def chat(self, prompt, *a, **k):
            seen.append(prompt)
            return json.dumps({'olaylar': [{'t': '0:10', 'olay': "Kral'dan mesaj alıyoruz", 'tur': 'normal'}, {'t': '0:10', 'olay': None, 'tur': 'normal'},
                                           {'t': '0:10', 'olay': 'Kapıyı açıyoruz', 'tur': 'normal'}]})
    got = sw.extract_events(Fake(), ['[0:10] kral temizletti bize, kapıyı aç'], 'oyun', '', '')
    assert [e['olay'] for e in got] == ['Kapıyı açıyoruz']
    assert 'bilinmiyor' in seen[0] and 'OYUN' not in seen[0] and '{' not in seen[0]


if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('llm: %d test gecti' % n)

# ortak sunucu: port yoksa, bozuksa ya da kapaliysa betik kendi sunucusunu acar
import os  # noqa: E402
import llm as _llm  # noqa: E402
_o = object.__new__(_llm.Llm)
for _p in ('', 'abc', '%d' % _llm.free_port()):
    os.environ['COLIEZ_LLM_PORT'] = _p
    assert _o._attach() is False
os.environ.pop('COLIEZ_LLM_PORT')
print('test_llm ortak sunucu: OK')
