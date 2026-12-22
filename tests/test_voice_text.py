"""python -I tests/test_voice_text.py  (bagimliliksiz)"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import voice_text as vt  # noqa: E402


def test_number_words():
    cases = {0: 'sıfır', 1: 'bir', 10: 'on', 11: 'on bir', 100: 'yüz', 101: 'yüz bir', 250: 'iki yüz elli',
             1000: 'bin', 1001: 'bin bir', 1500: 'bin beş yüz', 2024: 'iki bin yirmi dört',
             100000: 'yüz bin', 1000000: 'bir milyon', 3250000: 'üç milyon iki yüz elli bin'}
    for n, w in cases.items():
        assert vt.number_words(n) == w, (n, vt.number_words(n))


def test_ordinals():
    assert vt.ordinal_words(1) == 'birinci'
    assert vt.ordinal_words(2) == 'ikinci'
    assert vt.ordinal_words(24) == 'yirmi dördüncü'
    assert vt.ordinal_words(100) == 'yüzüncü'
    assert vt.ordinal_words(50) == 'ellinci'


def test_expand_numbers():
    assert vt.expand_numbers('100 saat') == 'yüz saat'
    assert vt.expand_numbers('2. bölüm') == 'ikinci bölüm'
    assert vt.expand_numbers('1.500 altın') == 'bin beş yüz altın'
    assert vt.expand_numbers('3,5 saniye') == 'üç virgül beş saniye'
    assert vt.expand_numbers('%50 indirim') == 'yüzde elli indirim'
    assert vt.expand_numbers('Puan 10. Sonra') == 'Puan on. Sonra'


def test_lexicon_keeps_suffix():
    assert vt.apply_lexicon("Ben Coliez'in kanalı", {'Coliez': 'Koliyez'}) == "Ben Koliyez'in kanalı"
    assert vt.apply_lexicon('coliez geldi', {'Coliez': 'Koliyez'}) == 'Koliyez geldi'
    assert vt.apply_lexicon('Coliezz', {'Coliez': 'Koliyez'}) == 'Coliezz'


def test_prepare():
    assert vt.prepare('Merhabalar ben Coliez, hoş geldiniz', creator='Ben Coliez!') == 'Merhabalar ben Koliyez, hoş geldiniz.'
    # okunus yalnizca kanal sahibi Coliez ise: baska kanalda ya da kanal yokken ad oldugu gibi kalir
    assert vt.prepare('Merhabalar ben Coliez, hoş geldiniz', creator='Ahmet') == 'Merhabalar ben Coliez, hoş geldiniz.'
    assert vt.prepare('Merhabalar ben Coliez, hoş geldiniz', creator='') == 'Merhabalar ben Coliez, hoş geldiniz.'
    old = os.environ.get('COLIEZ_CREATOR')
    os.environ['COLIEZ_CREATOR'] = 'Coliez'
    try:
        assert vt.prepare('Ben Coliez') == 'Ben Koliyez.'
    finally:
        if old is None:
            os.environ.pop('COLIEZ_CREATOR', None)
        else:
            os.environ['COLIEZ_CREATOR'] = old
    assert vt.prepare('  1. SAAT   oldu!') == 'birinci SAAT oldu!'


def test_split_sentences():
    s = vt.split_sentences('Bugün başladık. Sonra maden kazdık! Ne oldu? Bilmiyorum.')
    assert s == ['Bugün başladık.', 'Sonra maden kazdık!', 'Ne oldu?', 'Bilmiyorum.']
    long = 'kelime ' * 60
    parts = vt.split_sentences(long.strip() + '.', max_chars=100)
    assert all(len(p) <= 100 for p in parts) and len(parts) > 1


def test_phon_err():
    assert vt.phon_err('Merhabalar ben Koliyez.', 'Merhabalar ben Koliyes') == 0
    assert vt.phon_err('normalde', 'normalde') == 0
    assert vt.phon_err('Rakibi attan düşürüp', 'Rakibi hattan düşürüp') == 0  # h okunusta sayilmaz
    assert vt.phon_err('Kendi ordumu', 'Bende ordumu') > 0


def test_colloquial_yor():
    c = vt.colloquial
    assert c('Geliyor gidiyor.') == 'Geliyo gidiyo.'
    assert c('yapıyoruz, geliyorum, biliyorsun, gidiyorlar, uçuyordu') == 'yapıyoz, geliyom, biliyon, gidiyolar, uçuyodu'
    assert c('yorgun oyuncu koyun') == 'yorgun oyuncu koyun'
    assert vt.prepare('Gidiyoruz') == 'Gidiyoz.'
    assert vt.prepare('Gidiyoruz', spoken=False) == 'Gidiyoruz.'
    assert vt.phon_err('Geliyoruz.', 'Geliyoz') == 0


if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('voice_text: %d test gecti' % n)
