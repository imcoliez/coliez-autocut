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


def test_chapters_are_many_and_spread():
    events = [{'t': 20 * i, 'olay': 'o%d' % i, 'tur': 'komik' if i < 20 else 'normal'} for i in range(1, 180)]
    ch = vm.pick_chapters(events, 3600)
    assert len(ch) >= 30
    assert max(b['t'] - a['t'] for a, b in zip(ch, ch[1:])) <= 240
    assert all(b['t'] - a['t'] >= vm.MIN_CHAPTER_GAP for a, b in zip(ch, ch[1:]))


def test_titles_are_uppercased_by_code_when_the_channel_shouts():
    assert vm.shouts(["GTA 5'TE PAVYON BASTIK! (dünyanın en hızlı motoru)", 'WARBAND #2'])
    assert not vm.shouts(['Minecraft Survival Bölüm 3']) and not vm.shouts([])
    assert vm.shout("Minecraft'ta ışık içinde kaldık! (çok iyi)", 'Minecraft') == "MINECRAFT'TA IŞIK İÇİNDE KALDIK! (çok iyi)"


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
    assert m['ilk_satir'].startswith("PUBG'de maç attık.\n\n") and '' not in m['etiketler']


def test_build_enforces_rules():
    a = SimpleNamespace(channel='Coliez', game='PUBG')
    raw = json.dumps({'basliklar': ["PUBG'DE TEK KALDIM!", "PUBG'DE TEK KALDIM!", 'ESKİ BAŞLIK'],
                      'aciklama': 'Bugün çok efsane bir maç attık.',
                      'bolumler': [{'zaman': '0:00', 'ad': 'Başlangıç'}, {'zaman': '3:00', 'ad': 'PUBG final çatışması'}],
                      'etiketler': ['#PUBG', 'battle royale'], 'hashtagler': ['#pubg', 'battle royale']})
    chosen = [{'t': 0, 'olay': 'Giriş'}, {'t': 180, 'olay': 'final'}]
    m = vm.build(raw, chosen, a, {'kalip': '#{n}', 'siradaki': 41}, ['ESKİ BAŞLIK #41'])
    assert m['basliklar'] == ['TEK KALDIM! | PUBG #41']
    assert m['ilk_satir'].startswith("Ben Coliez! PUBG'de")
    assert m['bolumler'][0]['ad'] == 'Giriş' and m['bolumler'][1]['ad'] == 'Final çatışması'
    assert 'pubg' in m['etiketler'] and 'coliez' in m['etiketler']
    assert m['hashtagler'] == ['#pubg']  # videoda gecmeyen 'battle royale' yazilmaz
    assert vm.make_hashtags(['mount and blade warband', 'warband türkçe', 'warband bölüm 1', 'warband haydut kampı', 'coliez'],
                            'Mount & Blade: Warband', ['Warband']) == ['#mountandbladewarband', '#warband', '#haydutkampı']



def test_fixed_series_title_and_word_cut():
    titles = ['PUBG HİÇ KOMİK OLMAYAN ANLAR #2', "GTA 5'TE TANK #4", 'BAŞKA - Warband #10', 'PUBG HİÇ KOMİK OLMAYAN ANLAR #1']
    ep = vm.episode_info(titles, 'PUBG')
    assert vm.series_title(titles, ep, 'PUBG') == 'PUBG HİÇ KOMİK OLMAYAN ANLAR #3'
    two = ["PUBG'DE A #1", "PUBG'DE B #2"]
    assert vm.series_title(two, vm.episode_info(two, 'PUBG'), 'PUBG') == ''
    assert vm.clean_line('Arabanın kendi kendine gittiğini fark ediyoruz', 40) == 'Arabanın kendi kendine gittiğini fark'
    assert vm.to_sec('1:02:03') == 3723 and vm.to_sec('x') is None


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


def test_spell_check_fixes_only_small_mistakes():
    import json
    raw = json.dumps({'basliklar': ['Haydutları temizledik!'], 'aciklama': 'x', 'hashtagler': [],
                      'bolumler': [{'zaman': '0:00', 'ad': 'Giriş'}, {'zaman': '4:11', 'ad': 'Haydut Saldısı'}, {'zaman': '5:00', 'ad': 'Son Çatışma'}],
                      'etiketler': ['turkçe']}, ensure_ascii=False)

    class Llm:
        def __init__(self, out):
            self.out = out

        def chat(self, *a, **k):
            return self.out

    ok = json.dumps({'satirlar': [{'no': 3, 'metin': 'Haydut Saldırısı'}, {'no': 4, 'metin': 'Büyük Final'}, {'no': 5, 'metin': 'türkçe'}, {'no': 99, 'metin': 'x'}]})
    d = json.loads(vm.spell_check(Llm(ok), raw))
    assert [c['ad'] for c in d['bolumler']] == ['Giriş', 'Haydut Saldırısı', 'Son Çatışma'] and d['etiketler'] == ['türkçe']
    assert vm.spell_check(Llm('bozuk'), raw) == raw and vm.spell_check(Llm(ok), 'bozuk') == 'bozuk'


def test_stray_marks_and_tag_line():
    assert vm.clean_line('MOUNT & BLADE: WAR_BAND **DA**', 100) == 'MOUNT & BLADE: WARBAND DA'
    line = vm.tag_line(['oyun etiketi %d' % i for i in range(100)])
    assert line.startswith('oyun etiketi 0, ') and len(line) <= vm.TAGS_MAX_CHARS and '\n' not in line


def test_tags_only_name_things_that_happen():
    text = 'haydutlar saldırdı kaleye ok attık'
    tags = vm.make_tags(['pvp', 'haydut saldırısı', 'ok', 'orta çağ rpg', 'mount & blade: warband kale'], 'Mount & Blade: Warband',
                        ['warband'], text, 'Ben Coliez!', {'siradaki': 3})
    assert tags[:2] == ['mount and blade warband', 'warband'] and tags[-1] == 'coliez'
    assert 'warband haydut saldırısı' in tags and 'warband kale' in tags and 'warband ok' in tags and 'warband bölüm 3' in tags
    assert not [t for t in tags if 'pvp' in t or 'rpg' in t] and len(tags) == len(set(tags))
    assert vm.make_tags(['patlama'], 'PUBG', [], 'patladı', '')[0] == 'pubg'


def test_description_ends_with_a_question_and_calls():
    t = vm.call_text('Sen olsan o köprüden geçer miydin?', 'a')
    assert t.startswith('Sen olsan o köprüden geçer miydin? ') and 'abone' in t.lower() and 'beğen' in t.lower() and 'orum' in t
    assert vm.call_text('', 'a').startswith('Videodaki en iyi an') and vm.call_text('bozuk cümle', 'a').startswith('Videodaki')
    assert len({vm.call_text('', 'video %d' % i) for i in range(40)}) > 5


def test_game_name_goes_where_the_channel_puts_it():
    war = 'Mount & Blade: Warband'
    mine = ["GTA 5'TE TANK ÇALDIK!", 'KÖYÜ YAKTIK! - Mount & Blade: Warband Osmanlı Senaryosu #10', 'ZAM GELDİ! | SUPERMARKET SIMULATOR #8', 'YANDIK! - Hellmart']

    def title(event, game, titles, series=None, alias=(), ep=None):
        return vm.full_title(event, game, vm.name_place(titles, game, alias, series), vm.shouts(titles), ep)
    assert title('Mount & Blade: Atı çaldık!', war, mine, []) == 'ATI ÇALDIK! - Mount & Blade: Warband'      # eksik ad atilir, tam ad yazilir; baska seri adi gelmez
    assert title('Atı çaldık!', war, mine, mine, ep={'kalip': '#{n}', 'siradaki': 11}) == 'ATI ÇALDIK! - Mount & Blade: Warband Osmanlı Senaryosu #11'
    assert title('Bankayı soyduk!', 'Grand Theft Auto V', mine, alias=['gta 5']) == "GTA 5'TE BANKAYI SOYDUK!"
    assert title('Kaçtık!', 'Elden Ring', mine) == 'KAÇTIK! - Elden Ring'
    front = ["Minecraft'ta köy bulduk", "Valorant'ta tek kaldım", "Rust'ta evimiz yandı"]
    assert title('ejderhayı kestik', 'Skyrim', front) == "Skyrim'de Ejderhayı kestik"
    assert title('kaçtık', 'Rust', ['Skyrim: ejderha', 'Fallout: sığınak', 'Portal: son oda']) == 'Rust: Kaçtık'
    assert title('kaçtık', 'Rust', ['Skyrim | ejderha', 'Skyrim | büyücü', 'Rust | ev']) == 'Rust | Kaçtık'
    assert title('kaçtık', 'Rust', []) == 'Kaçtık | Rust'
    assert title('x ' * 90, 'Rust', [], ep={'kalip': '#{n}', 'siradaki': 3}).endswith('| Rust #3')
    assert vm.only_event('Dikkat: tuzak var!', war) == 'Dikkat: tuzak var!'


def test_rank_titles():
    g = 'Mount & Blade: Warband'
    tl = ["MOUNT & BLADE: WARBAND'DA SAVAŞ ALANI PUSU! #1", "MOUNT & BLADE: WARBAND'DA PUSU KURDUK! (kaçış) #1",
          "MOUNT & BLADE: WARBAND'DA PUSU KURDUK! (karşılama) #1", "MOUNT & BLADE: WARBAND'DA ATLILARI DURDURDUK! #1"]
    assert vm.rank_titles(tl, g) == [tl[1], tl[3], tl[0], tl[2]], vm.rank_titles(tl, g)


def test_garbled_game_name_is_caught():
    g = 'Mount & Blade: Warband'
    assert vm.garbled_game('Ok attık! - Mount & Blade: Warblade: Warband #11', g)
    assert not vm.garbled_game("MOUNT & BLADE: WARBAND'DA ok attık", g)
    assert not vm.garbled_game("Warband'da ok attık", g)
    assert not vm.garbled_game("GTA 5'te kaçtık", 'GTA 5')


def test_title_case_restores_game_name_and_capitals():
    f = vm.title_case
    assert f('mount & blade warband (haydut kampını temizledik!)', 'Mount & Blade Warband') == 'Mount & Blade Warband (Haydut kampını temizledik!)'
    assert f('istanbul turu', 'GTA 5') == 'İstanbul turu'
    assert f("Minecraft'ta ev yaptık", 'Minecraft') == "Minecraft'ta ev yaptık"


if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('video_meta: %d test gecti' % n)
