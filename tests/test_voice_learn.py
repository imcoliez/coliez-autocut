"""python -I tests/test_voice_learn.py"""
import json
import os
import sys
import tempfile
from types import SimpleNamespace

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import voice_learn as vl  # noqa: E402


def test_videos_url():
    assert vl.videos_url('@imcoliez') == 'https://www.youtube.com/@imcoliez/videos'
    assert vl.videos_url('imcoliez') == 'https://www.youtube.com/@imcoliez/videos'
    assert vl.videos_url('https://www.youtube.com/@imcoliez/') == 'https://www.youtube.com/@imcoliez/videos'
    assert vl.videos_url('https://www.youtube.com/channel/UCx/videos') == 'https://www.youtube.com/channel/UCx/videos'
    assert vl.videos_url('https://youtu.be/abc') == 'https://youtu.be/abc'


def test_pick_videos_skips_short_and_stops_at_target():
    entries = [('s1', 50), ('a', 1500), ('b', 0), ('c', 2000), ('d', 1800)]
    assert vl.pick_videos(entries, target=3000) == ['a', 'c']
    assert vl.pick_videos(entries, target=10 ** 9, limit=2) == ['a', 'c']
    assert vl.pick_videos([('s', 30)]) == []


BASE = ['--work', 'w', '--profile', 'p', '--py-main', 'a', '--py-gpu', 'b', '--ffmpeg', 'f', '--base', 'm',
        '--trainer', 't', '--ecapa', 'e']


def expect_exit(argv):
    try:
        vl.parse_args(argv)
    except SystemExit:
        return
    raise AssertionError('argparse hata vermeliydi: %r' % argv)


def test_parse_args_requires_exactly_one_source():
    a = vl.parse_args(BASE + ['--files', '["x.mp4"]'])
    assert a.files == '["x.mp4"]' and a.channel is None and a.ytdlp == ''
    a = vl.parse_args(BASE + ['--channel', '@imcoliez', '--ytdlp', 'yt.exe'])
    assert a.channel == '@imcoliez' and a.files is None
    expect_exit(BASE)                                                        # hicbiri yok
    expect_exit(BASE + ['--channel', '@x', '--ytdlp', 'y', '--files', '[]'])  # ikisi birden
    expect_exit(BASE + ['--channel', '@x'])                                  # kanal yt-dlp ister


def make_files(d, names):
    out = []
    for n in names:
        p = os.path.join(d, n)
        with open(p, 'wb') as fh:
            fh.write(b'\0' * 16)
        out.append(p)
    return out


def test_parse_files_unicode_dedupe_and_errors():
    with tempfile.TemporaryDirectory() as d:
        sub = os.path.join(d, 'Kayıtlarım Şık')
        os.makedirs(sub)
        mp4, wav = make_files(sub, ['Oyun Çekimi ğüşiöç.mp4', 'ses kaydı.WAV'])
        got = vl.parse_files(json.dumps([mp4, wav, mp4, '  '],
                                        ensure_ascii=False))
        assert got == [os.path.abspath(mp4), os.path.abspath(wav)]
        lst = os.path.join(d, 'liste.json')                                  # yol listesi dosyadan da okunur
        with open(lst, 'w', encoding='utf-8-sig') as fh:
            json.dump([wav], fh, ensure_ascii=False)
        assert vl.parse_files(lst) == [os.path.abspath(wav)]
        txt, = make_files(sub, ['not.txt'])
        for bad, word in (('[]', 'seçilmedi'), ('{"a":1}', 'JSON'), ('bozuk', 'JSON'),
                          (json.dumps([os.path.join(sub, 'yok.mp4')]), 'bulunamadı'),
                          (json.dumps([txt]), 'değil')):
            try:
                vl.parse_files(bad)
            except RuntimeError as e:
                assert word in str(e), (bad, str(e))
            else:
                raise AssertionError('hata bekleniyordu: ' + bad)


def test_file_id_ascii_and_stable():
    with tempfile.TemporaryDirectory() as d:
        a, b = make_files(d, ['çğış.mkv', 'b.mkv'])
        ia = vl.file_id(a)
        assert ia == vl.file_id(a) and ia != vl.file_id(b)
        assert ia.startswith('yerel_') and ia.isascii() and len(ia) == 16


def test_parse_probe():
    text = ("Input #0, mov,mp4, from 'x.mp4':\n  Duration: 01:02:03.50, start: 0.0, bitrate: 6000 kb/s\n"
            "  Stream #0:0[0x1](und): Video: h264\n  Stream #0:1[0x2](und): Audio: aac (LC), 48000 Hz, stereo\n")
    assert vl.parse_probe(text) == (3723.5, True)
    assert vl.parse_probe('  Duration: 00:00:10.00,\n  Stream #0:0: Video: h264') == (10.0, False)
    assert vl.parse_probe('Invalid data found') == (0.0, False)


def test_extract_cmds_mono_same_rates_no_video():
    w, n = vl.extract_cmds('ffmpeg', 'C:/Kayıt/ç.mp4', 'o.wav', 'o16.wav')
    for cmd, rate, out in ((w, '24000', 'o.wav'), (n, '16000', 'o16.wav')):
        assert cmd[cmd.index('-i') + 1] == 'C:/Kayıt/ç.mp4' and '-vn' in cmd
        assert cmd[cmd.index('-ac') + 1] == '1' and cmd[cmd.index('-ar') + 1] == rate and cmd[-1] == out


def test_too_short_message_names_minutes():
    m = vl.too_short_message(7 * 60, True)
    assert '~7 dakika' in m and '%d dakika' % (vl.MIN_CLEAN_SEC // 60) in m and 'kayıt' in m
    assert 'Kendi kayıtlarımdan öğren' in vl.too_short_message(0, False)


def learner(work, files):
    return vl.Learn(SimpleNamespace(work=work, files=files, channel=None, ffmpeg='ffmpeg'))


def test_local_files_prepare_and_reset_on_new_source():
    with tempfile.TemporaryDirectory() as d:
        work = os.path.join(d, 'çalışma')
        f1, f2 = make_files(d, ['bir.mp4', 'iki ş.m4a'])
        probes = {f1: (1200.0, True), f2: (30.0, False)}
        old_probe = vl.probe
        vl.probe = lambda ff, p: probes[p]
        try:
            L = learner(work, [f1, f2])
            assert L.steps == vl.FILE_STEPS and 'indir' not in L.steps and 'liste' not in L.steps
            stale = os.path.join(work, 'tr', 'eski_kanal.json')
            open(stale, 'w').close()
            L.step_dosya()                                                   # f2 sessiz: atlanir
            vid = vl.file_id(f1)
            assert L.state['videolar'] == [vid] and L.source(vid) == f1
            assert not os.path.exists(stale)                                 # baska kaynagin dokumu veriye karismaz
            L.mark('dosya')
            assert learner(work, [f1, f2]).done('dosya')                    # ayni kayitlar: kaldigi yerden
            assert not learner(work, [f1]).done('dosya')                    # farkli liste: bastan
            probes[f1] = (300.0, True)
            try:
                learner(work, [f1]).step_dosya()
            except RuntimeError as e:
                assert '~5 dakika' in str(e) and 'en az 20' in str(e)
            else:
                raise AssertionError('kisa kayit hata vermeliydi')
        finally:
            vl.probe = old_probe


def test_channel_and_video_id_validation():
    assert vl.safe_channel('https://evil.site/?youtube.com') == ''
    assert vl.valid_vid('dQw4w9WgXcQ') and vl.valid_vid('yerel_0123456789')
    assert not vl.valid_vid('../../x*') and not vl.valid_vid('abc') and not vl.valid_vid('*' * 11)
    try:
        vl.videos_url('https://evil.site/x')
        assert False
    except RuntimeError:
        pass


if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('voice_learn: %d test gecti' % n)
