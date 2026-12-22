"""PYTHONIOENCODING=utf-8 python -I tests/test_story_text.py"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import story_text as st  # noqa: E402

G = st.greeting('Coliez')
SRC = 'izmire gidiyoruz turnuvaya giriyoruz emir cebbar kaçtı aptal ordusu'


def good(n_words=72, cta=True, greet=G):
    base = ('Aptal ordusu diye bağırdığım an tansiyonum fırladı ya. Normalde asker toplarız ama biz '
            'önce her şeyi satıyoruz. ' + greet + ' ')
    if cta:
        base += 'Bu maceraya hazırsanız abone olmayı unutmayın. '
    filler = 'İzmir yolunda turnuvaya giriyoruz. '
    while len((base + filler).split()) < n_words - 6:
        base += filler
    return base + 'Bakalım bu iş nereye varacak, başlayalım.'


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


def test_check_accepts_good():
    ok, why = st.check(good(), 30, SRC, allowed=('Coliez',), creator='Coliez')
    assert ok, why


def test_check_catches_problems():
    t = good().replace(G, '')
    assert 'selam yok' in st.check(t, 30, SRC, ('Coliez',), creator='Coliez')[1]
    assert any('uydurma' in w for w in st.check(good() + ' Sonra Napolyon geliyor.', 30, SRC, ('Coliez',), creator='Coliez')[1])
    assert any('cagri' in w for w in st.check(good(cta=False), 30, SRC, ('Coliez',), creator='Coliez')[1])
    assert st.check(good(cta=False), 30, SRC, ('Coliez',), cta='kapali', creator='Coliez')[0]
    assert 'yazi dili' in st.check(good() + ' Adeta savaş.', 30, SRC, ('Coliez',), creator='Coliez')[1]
    assert any(w.startswith('uzunluk') for w in st.check(good(), 60, SRC, ('Coliez',), creator='Coliez')[1])


def test_cta_flags_and_clean():
    assert st.cta_flags('Bir. Abone olun. Üç.') == [False, True, False]
    assert st.clean('<think>x</think> "Selam **dünya**"') == 'Selam dünya'
    assert st.clean('Ben Coliez! Bak olay bu.', 'Coliez') == 'Bak olay bu.'
    assert st.clean('Ben Coliez! Bak olay bu.') == 'Ben Coliez! Bak olay bu.'
    assert 'isim tekrari' in st.check('Coliez burada. ' + good(), 30, SRC, ('Coliez',), creator='Coliez')[1]


def test_key_events_spread_whole_video():
    ev = [{'t': t, 'tur': 'normal', 'olay': str(t)} for t in range(0, 1200, 30)]
    ev[-1]['tur'] = 'komik'
    k = st.key_events(ev, n=6)
    assert len(k) == 6 and k[-1]['t'] == 1170 and k[0]['t'] < 200
    assert [e['t'] for e in k] == sorted(e['t'] for e in k)


def test_structure_checks():
    t = G + ' ' + good().replace(G + ' ', '')
    assert 'selam yeri' in st.check(t, 30, SRC, ('Coliez',), creator='Coliez')[1]
    t2 = good().replace('Bakalım bu iş nereye varacak, başlayalım.', 'Araba çok güzeldi.')
    assert 'kapanis' in st.check(t2, 30, SRC, ('Coliez',), creator='Coliez')[1]
    src = SRC + ' daha da yavaşlatabilir miyim bunu çok merak ediyorum'
    t3 = good().replace('Bakalım', 'Daha da yavaşlatabilir miyim bunu çok merak ediyorum. Bakalım')
    assert 'dokumden kopya' in st.check(t3, 30, src, ('Coliez',), creator='Coliez')[1]


def test_creator_name_and_greeting():
    assert st.creator_name('Ben Coliez!') == 'Coliez' and st.creator_name('  ben  Coliez ! ') == 'Coliez'
    assert st.creator_name('Ahmet Oyunda') == 'Ahmet Oyunda' and st.creator_name(None) == '' and st.creator_name('Ben !') == ''
    assert st.greeting('Ben Coliez!') == 'Merhabalar ben Coliez, hoş geldiniz.'
    assert st.greeting('') == st.NEUTRAL_GREETING == 'Merhabalar, hoş geldiniz.'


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


def test_check_passes_with_emoji_channel_name():
    raw = 'Ben Coliez! \U0001F3AE "resmi"'
    t = good(greet=st.greeting(raw))
    ok, why = st.check(t, 30, SRC, (st.creator_name(raw),) + tuple(st.creator_name(raw).split()), creator=raw)
    assert ok, why


def test_name_echo_word_boundary():
    g = st.greeting('Can')
    assert st.name_count('Canavar geliyor, Can geldi.', 'Can') == 1
    assert st.name_count("Can'ın arabası, CAN koşuyor.", 'Can') == 2
    assert st.name_count('Canavar canlandı.', 'Can') == 0
    base = good(greet=g).replace('İzmir yolunda', 'Canavar yolunda', 1)
    assert 'isim tekrari' not in st.check(base, 30, SRC + ' canavar', ('Can',), creator='Can')[1]
    echo = good(greet=g).replace('İzmir yolunda', "Can'ın yolunda", 1)
    assert 'isim tekrari' in st.check(echo, 30, SRC, ('Can',), creator='Can')[1]


def test_fill_is_single_pass():
    assert st.fill('{A} ve {B}', {'A': '{B}', 'B': 'x'}) == '{B} ve x'
    assert st.fill('{T0}-{T1} {YOK}', {'T0': 1, 'T1': '2'}) == '1-2 {YOK}'


def test_check_neutral_greeting_without_channel():
    t = good(greet=st.NEUTRAL_GREETING)
    ok, why = st.check(t, 30, SRC)
    assert ok, why
    # isim verilmediyse isimli selam beklenmez, isimsiz selam yoksa hata
    assert 'selam yok' in st.check(good(), 30, SRC, ('Coliez',))[1]
    assert 'selam yok' in st.check(t, 30, SRC, creator='Ahmet')[1]


if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('story_text: %d test gecti' % n)
