import json
import os
import sys
from types import SimpleNamespace

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import video_meta as vm  # noqa: E402


def test_locative_follows_turkish_harmony():
    assert vm.locative('GTA 5') == "GTA 5'te"
    assert vm.locative('PUBG') == "PUBG'de"
    assert vm.locative('Minecraft') == "Minecraft'ta"
    assert vm.locative('Project Zomboid') == "Project Zomboid'de"
    assert vm.locative('Warband') == "Warband'da"
    assert vm.locative('CS2') == "CS2'de"


def test_episode_number_from_same_game_titles():
    titles = ["GTA 5'TE PAVYON BASTIK! #9", "PUBG'DE TEK KALDIM #40", "GTA 5'TE POLİSTEN KAÇTIK #10"]
    ep = vm.episode_info(titles, 'GTA 5')
    assert ep['siradaki'] == 11 and ep['kalip'] == '#{n}'
    assert vm.apply_episode("GTA 5'TE BANKA SOYDUK", ep) == "GTA 5'TE BANKA SOYDUK #11"
    assert vm.apply_episode("GTA 5'TE BANKA SOYDUK #3", ep) == "GTA 5'TE BANKA SOYDUK #11"
    assert vm.episode_info(['Minecraft Survival Bölüm 3', 'Minecraft Survival Bölüm 4'], 'Minecraft')['siradaki'] == 5
    assert vm.episode_info(titles, 'Warband') is None


def test_chapters_follow_youtube_rules():
    events = [{'t': 5, 'olay': 'erken', 'tur': 'komik'}, {'t': 200, 'olay': 'A', 'tur': 'komik'},
              {'t': 230, 'olay': 'B', 'tur': 'aksiyon'}, {'t': 600, 'olay': 'C', 'tur': 'dramatik'}, {'t': 900, 'olay': 'D', 'tur': 'normal'}]
    ch = vm.pick_chapters(events, 1000)
    assert ch[0]['t'] == 0 and ch[0]['olay'] == 'Giriş'
    assert all(b['t'] - a['t'] >= vm.MIN_CHAPTER_GAP for a, b in zip(ch, ch[1:]))
    named = [{'t': c['t'], 'ad': c['olay']} for c in ch]
    assert vm.valid_chapters(named, 1000)
    assert not vm.valid_chapters(named[:2], 1000)


def test_fill_template_placeholders_and_dash_style():
    out = vm.fill_template(vm.DEFAULT_TEMPLATE, "Ben Coliez! PUBG'de maç attık.", '0:00 Giriş', '#pubg\npubg')
    assert out.startswith("Ben Coliez! PUBG'de") and '0:00 Giriş' in out and '#pubg' in out
    dash = 'Ben Coliez! -\n---\nBÖLÜMLER\n---\n-\n---\nSİSTEM\nRAM: 32 GB\n---\nETİKETLER\n---\n-'
    out = vm.fill_template(dash, "Ben Coliez! PUBG'de maç attık.", '0:00 Giriş\n3:10 Final', '#pubg\npubg, savaş')
    lines = out.split('\n')
    assert lines[0] == "Ben Coliez! PUBG'de maç attık."
    assert '0:00 Giriş' in lines and 'RAM: 32 GB' in lines and lines[-1] == 'pubg, savaş'


def test_fill_template_single_pass():
    out = vm.fill_template('{BASLIK}\n{BOLUMLER}', '-', '0:00 Giriş', '', title='{BOLUMLER} dedik')
    assert out == '{BOLUMLER} dedik\n0:00 Giriş'


def test_first_line_uses_channel_or_nothing():
    assert vm.first_line_start('Coliez', 'GTA 5') == "Ben Coliez! GTA 5'te"
    assert vm.first_line_start('Ben Coliez!', 'GTA 5') == "Ben Coliez! GTA 5'te"
    assert vm.first_line_start('', 'GTA 5') == "GTA 5'te"
    a = SimpleNamespace(channel='', game='PUBG')
    raw = json.dumps({'basliklar': [], 'aciklama': "PUBG'de maç attık.", 'bolumler': [], 'etiketler': [], 'hashtagler': []})
    m = vm.build(raw, [{'t': 0, 'olay': 'Giriş'}], a, None, [])
    assert m['ilk_satir'] == "PUBG'de maç attık." and '' not in m['etiketler']


def test_build_enforces_rules():
    a = SimpleNamespace(channel='Coliez', game='PUBG')
    raw = json.dumps({'basliklar': ["PUBG'DE TEK KALDIM!", "PUBG'DE TEK KALDIM!", 'ESKİ BAŞLIK'],
                      'aciklama': 'Bugün çok efsane bir maç attık.',
                      'bolumler': [{'zaman': '0:00', 'ad': 'Başlangıç'}, {'zaman': '3:00', 'ad': 'PUBG final çatışması'}],
                      'etiketler': ['#PUBG', 'battle royale'], 'hashtagler': ['#pubg', 'battle royale']})
    chosen = [{'t': 0, 'olay': 'Giriş'}, {'t': 180, 'olay': 'final'}]
    m = vm.build(raw, chosen, a, {'kalip': '#{n}', 'siradaki': 41}, ['ESKİ BAŞLIK #41'])
    assert m['basliklar'] == ["PUBG'DE TEK KALDIM! #41"]
    assert m['ilk_satir'].startswith("Ben Coliez! PUBG'de")
    assert m['bolumler'][0]['ad'] == 'Giriş' and m['bolumler'][1]['ad'] == 'Final çatışması'
    assert 'pubg' in m['etiketler'] and 'coliez' in m['etiketler']
    assert m['hashtagler'][0] == '#pubg' and '#battleroyale' in m['hashtagler']



def test_fixed_series_title_and_word_cut():
    titles = ['PUBG HİÇ KOMİK OLMAYAN ANLAR #2', "GTA 5'TE TANK #4", 'BAŞKA - Warband #10', 'PUBG HİÇ KOMİK OLMAYAN ANLAR #1']
    ep = vm.episode_info(titles, 'PUBG')
    assert vm.series_title(titles, ep, 'PUBG') == 'PUBG HİÇ KOMİK OLMAYAN ANLAR #3'
    two = ["PUBG'DE A #1", "PUBG'DE B #2"]
    assert vm.series_title(two, vm.episode_info(two, 'PUBG'), 'PUBG') == ''
    assert vm.clean_line('Arabanın kendi kendine gittiğini fark ediyoruz', 40) == 'Arabanın kendi kendine gittiğini fark'
    assert vm.to_sec('1:02:03') == 3723 and vm.to_sec('x') is None

if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('video_meta: %d test gecti' % n)



def test_source_hint_episode_and_series_from_filename():
    h = vm.source_hint('Warband Native Bolum 1.mp4', 'Mount & Blade: Warband')
    assert h['n'] == 1
    assert h['words'] == ['native']


def test_series_titles_drops_other_series_of_same_game():
    titles = ['SAVAŞ! - Mount & Blade: Warband Osmanlı Senaryosu #10', "GTA 5'TE PAVYON BASTIK! #4"]
    assert vm.series_titles(titles, 'Mount & Blade: Warband', ['native']) == ["GTA 5'TE PAVYON BASTIK! #4"]


def test_source_hint_without_number_keeps_titles():
    assert vm.source_hint('kayit.mp4', 'GTA 5') == {'n': None, 'words': []}


def test_series_titles_keeps_history_for_meaningless_filename():
    titles = ["GTA 5'TE PAVYON BASTIK! #4", "GTA 5'TE POLİS KOVALADI! #3"]
    h = vm.source_hint('OBS gameplay GTA5 raw.mp4', 'GTA 5')
    assert h['words'] == []
