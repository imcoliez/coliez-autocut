"""python -I tests/test_story_write.py"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import story_write as sw  # noqa: E402
import story_full as sf  # noqa: E402


def test_parse_events_full_and_truncated():
    full = '{"olaylar":[{"t":"1:00","olay":"x","tur":"komik"}]}'
    assert sw.parse_events(full) == [{'t': '1:00', 'olay': 'x', 'tur': 'komik'}]
    cut = '{"olaylar": [{"t": "0:04", "olay": "Park \\"ettim\\".", "tur": "normal"}, {"t": "0:23", "olay": "Dev'
    assert sw.parse_events(cut) == [{'t': '0:04', 'olay': 'Park "ettim".', 'tur': 'normal'}]


def test_cta_rules_cover_choices():
    assert set(sw.CTA_RULES) == {'kapali', 'az', 'normal'}


def test_full_block_checks():
    b = {'kelime': 20, 'olaylar': []}
    src = 'kumarhaneye gidiyoruz şampanya patlatıyoruz polis geliyor samet'
    ok = 'Kumarhaneye giriyoruz ve ortalık karışıyor. Şampanyayı patlatıyoruz, polis kapıda bitiyor. Samet ise hâlâ gülüyor, biz kaçıyoruz.'
    assert sf.check_block(ok, b, src, ['Coliez'], None) == []
    assert 'selam' in sf.check_block('Merhaba arkadaşlar. ' + ok, b, src, ['Coliez'], None)
    assert any(w.startswith('cagri') for w in sf.check_block(ok, b, src, ['Coliez'], 'abone'))
    assert sf.check_block(ok + ' Abone olun, kanalı çok destekliyor.', {'kelime': 25, 'olaylar': []}, src, ['Coliez'], 'abone') == []


def test_full_prompt_has_callback_and_events():
    class A:
        game, title = 'GTA 5', 'X'
    b = {'t0': 60, 't1': 130, 'kelime': 40, 'olaylar': [{'t': 70, 'tur': 'komik', 'olay': 'Araba uçuyor.'}],
         'onceki_an': 'Samet düşüyor.'}
    p = sf.block_prompt(b, 'Önceki cümle. Son cümle.', A, '', None)
    assert 'Araba uçuyor.' in p and 'Samet düşüyor.' in p and 'Son cümle.' in p and '1:00-2:10' in p
    assert 'Coliez' not in p  # kanal bagli degil: isim yok
    A.creator = 'Coliez'
    assert 'Coliez' in sf.block_prompt(b, '', A, '', None)


def test_intro_prompts_follow_creator():
    assert 'Coliez' in sw.persona('Ben Coliez!') and 'Coliez' not in sw.persona('')
    assert 'Ben Coliez' in sw.name_rule('Coliez') and 'Ben ' not in sw.name_rule('')
    assert sw.allowed_names('') == [] and {'Coliez', 'Koliyez'} <= set(sw.allowed_names('Ben Coliez!'))
    for tpl in (sw.INTRO_PROMPT, sw.REVISE_PROMPT, sw.EVENT_PROMPT, sf.BLOCK_PROMPT):
        assert 'Coliez' not in tpl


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
    orig_start, orig_open = sw.Llm._start, sw.urllib.request.urlopen
    starts, ports = [], []

    def fake_start(self, exe, model, ngl):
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
    sw.Llm._start, sw.urllib.request.urlopen = fake_start, fake_open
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
        sw.Llm._start, sw.urllib.request.urlopen = orig_start, orig_open


def test_wait_has_absolute_cap():
    orig_open, orig_sleep, orig_mono = sw.urllib.request.urlopen, sw.time.sleep, sw.time.monotonic
    clock = [0.0]

    def frozen_open(*a, **k):
        clock[0] += 20.0  # her tur 'donmus' gibi uzun: bosluk kurali saymaz, yalnizca mutlak sinir durdurur
        raise OSError('bekle')
    sw.urllib.request.urlopen, sw.time.sleep, sw.time.monotonic = frozen_open, lambda s: None, lambda: clock[0]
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
        sw.urllib.request.urlopen, sw.time.sleep, sw.time.monotonic = orig_open, orig_sleep, orig_mono


def test_prompts_do_not_resubstitute_values():
    class A:
        game, title, creator = '{TITLE} oyunu', '{GAME} başlık', ''
    b = {'t0': 0, 't1': 10, 'kelime': 20, 'olaylar': [{'t': 1, 'tur': 'komik', 'olay': '{EVENTS} yazdı'}]}
    p = sf.block_prompt(b, '', A, '', None)
    assert '{TITLE} oyunu' in p and '{GAME} başlık' in p and '{EVENTS} yazdı' in p


def test_full_block_rejects_filler_and_repeats():
    b = {'kelime': 12, 'olaylar': []}
    why = sf.check_block('Bu sessizlik aslında fırtına öncesi sessizlik gibi duruyor ve biz devam ediyoruz şimdi.', b, 'x', [], None)
    assert any(w.startswith('dolgu') for w in why)
    used = sf.ngrams('arabayı kuma saplayıp kaldık resmen ve çıkamadık bir türlü')
    why = sf.check_block('Arabayı kuma saplayıp kaldık resmen ve yine çıkamadık abi bu sefer.', b, 'x', [], None, used)
    assert any(w.startswith('tekrar') for w in why)
    assert not any(w.startswith(('dolgu', 'tekrar')) for w in sf.check_block('Samet kiti basamadan düştü, biz de son anda arabaya atladık.', b, 'x', [], None, used))

if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('story_write: %d test gecti' % n)
