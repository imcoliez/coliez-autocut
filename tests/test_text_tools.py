"""PYTHONIOENCODING=utf-8 python -I tests/test_text_tools.py"""
import os
import sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import text_tools as st  # noqa: E402


def test_mmss():
    assert st.mmss(75) == '1:15' and st.mmss(3725) == '1:02:05'
    assert st.parse_mmss('1:15') == 75 and st.parse_mmss('1:02:05') == 3725


def test_timeline_windows():
    segs = [{'s': 0, 't': 'a'}, {'s': 5, 't': 'b'}, {'s': 16, 't': 'c'}, {'s': 40, 't': ' '}]
    assert st.timeline(segs) == ['[0:00] a b', '[0:16] c']


def test_chunks_keep_lines():
    lines = ['x' * 40] * 10
    ch = st.chunks(lines, limit=100)
    assert sum(len(c) for c in ch) == 10 and all(len(c) <= 3 for c in ch)


def test_key_events_spread_whole_video():
    ev = [{'t': t, 'tur': 'normal', 'olay': str(t)} for t in range(0, 1200, 30)]
    ev[-1]['tur'] = 'komik'
    k = st.key_events(ev, n=6)
    assert len(k) == 6 and k[-1]['t'] == 1170 and k[0]['t'] < 200
    assert [e['t'] for e in k] == sorted(e['t'] for e in k)


def test_creator_name_sanitizes_channel_names():
    assert st.creator_name('Coliez \U0001F3AE\U0001F525') == 'Coliez'
    assert st.creator_name('"Coliez" (Oyun)') == 'Coliez Oyun'
    assert st.creator_name('[TR] Coliez {resmi}') == 'TR Coliez resmi'
    assert st.creator_name('Coliez | Oyun Kanalı') == 'Coliez'
    assert st.creator_name('Ben 10 Oyunda') == 'Ben 10 Oyunda'   # 'Ben' ardindan rakam: isim parcasi
    assert st.creator_name('Ben Ben Coliez') == 'Coliez'
    assert st.creator_name('@imcoliez') == '' and st.creator_name('https://youtube.com/@x') == ''
    assert st.creator_name('kanal www.site.com') == ''
    long = st.creator_name('Çok Uzun Bir Kanal Adı Burada Devam Ediyor')
    assert long == 'Çok Uzun Bir Kanal Adı' and len(long) <= st.NAME_MAX
    assert len(st.creator_name('A' * 40)) == st.NAME_MAX
    for raw in ('Ben Coliez! \U0001F3AE', '"Ali" | x', 'Ben 10', 'Çok Uzun Bir Kanal Adı Burada Devam Ediyor'):
        once = st.creator_name(raw)
        assert st.creator_name(once) == once, raw   # ayni isim tekrar temizlenince degismez


def test_fill_is_single_pass():
    assert st.fill('{A} ve {B}', {'A': '{B}', 'B': 'x'}) == '{B} ve x'
    assert st.fill('{T0}-{T1} {YOK}', {'T0': 1, 'T1': '2'}) == '1-2 {YOK}'
def test_unknown_game_is_empty_and_said_so():
    assert st.game_name(' Oyun ') == '' and st.game_name(None) == '' and st.game_name(' Elden  Ring') == 'Elden Ring'
    assert st.game_line('GTA 5') == 'Oyun: GTA 5.' and 'bilinmiyor' in st.game_line('')


def test_address_words_are_people_only_when_declined():
    talk = 'of kral ne güzel, gel dayım, yapma kardeşim, anne babam'
    for bad in ("KRAL'DAN GELEN MESAJI ALDIK", 'Anne Babam Çığlığı', 'Dayının kapısı', 'lan dedik'):
        assert st.address_as_person(bad, talk), bad
    assert not st.address_as_person('KRALA BİAT ETTİK', 'kralın yanına gidelim')
    assert not st.address_as_person('Lanet babacan ustalık lansman', talk)


if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('text_tools: %d test gecti' % n)
