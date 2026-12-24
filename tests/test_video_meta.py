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
    assert len(ch) >= 50        # yaklasik 45 saniyede bir
    assert max(b['t'] - a['t'] for a, b in zip(ch, ch[1:])) <= 120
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
                      'etiketler': ['#PUBG', 'battle royale'], 'hashtagler': ['#pubg', 'battle royale']})
    chosen = [{'t': 0, 'olay': 'Giriş'}, {'t': 180, 'olay': 'final', 'ad': 'PUBG final çatışması'}]
    m = vm.build(raw, chosen, a, {'kalip': '#{n}', 'siradaki': 41}, ['ESKİ BAŞLIK #41'])
    assert m['basliklar'] == ['TEK KALDIM! | PUBG #41']
    assert m['ilk_satir'].startswith("Ben Coliez! PUBG'de")
    assert m['bolumler'][0]['ad'] == 'Giriş' and m['bolumler'][1]['ad'] == 'Final çatışması'
    assert 'pubg' in m['etiketler'] and 'coliez' in m['etiketler']
    assert m['hashtagler'] == ['#pubg', '#coliez', '#pubgtürkçe', '#türkçeoyun'] and not [t for t in m['etiketler'] if 'battle' in t]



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
    raw = json.dumps({'basliklar': ['Haydutları temizledik!'], 'aciklama': 'x', 'etiketler': ['turkçe']}, ensure_ascii=False)
    chosen = [{'t': 0, 'olay': 'Giriş'}, {'t': 251, 'olay': 'a', 'ad': 'Haydut Saldısı'}, {'t': 300, 'olay': 'b', 'ad': 'Son Çatışma'}]

    class Llm:
        def __init__(self, out):
            self.out = out

        def chat(self, *a, **k):
            return self.out

    ok = json.dumps({'satirlar': [{'no': 2, 'metin': 'Haydut Saldırısı'}, {'no': 3, 'metin': 'Büyük Final'}, {'no': 4, 'metin': 'türkçe'}, {'no': 99, 'metin': 'x'}]})
    out = vm.spell_check(Llm(ok), raw, chosen)
    assert [c.get('ad') for c in vm.checked_names(out, chosen)] == [None, 'Haydut Saldırısı', 'Son Çatışma'] and json.loads(out)['etiketler'] == ['türkçe']
    assert vm.spell_check(Llm('bozuk'), raw) == raw and vm.spell_check(Llm(ok), 'bozuk') == 'bozuk'


def test_stray_marks_and_tag_line():
    assert vm.clean_line('MOUNT & BLADE: WAR_BAND **DA**', 100) == 'MOUNT & BLADE: WARBAND DA'
    assert vm.tag_cost(['a b', 'c']) == 8      # YouTube bosluklu etiketi tirnakla sayar
    line = vm.tag_line(['oyun etiketi %d' % i for i in range(100)])
    assert line.startswith('oyun etiketi 0, ') and len(line) <= vm.TAGS_MAX_CHARS and '\n' not in line


def test_tags_only_name_things_that_happen():
    text = 'haydutlar saldırdı kaleye ok attık'
    tags = vm.make_tags(['pvp', 'haydut saldırısı', 'ok', 'kapasite kontrolü', 'orta çağ rpg', 'mount & blade: warband kale'], 'Mount & Blade: Warband',
                        ['warband'], text, 'Ben Coliez!', {'siradaki': 3})
    assert tags[:2] == ['warband', 'mount and blade warband'] and tags[-1] == 'coliez'
    assert 'warband haydut saldırısı' in tags and 'warband kale' in tags and 'warband ok' in tags and 'warband bölüm 3' in tags
    assert not [t for t in tags if 'pvp' in t or 'rpg' in t] and len(tags) == len(set(tags))
    assert tags[2:5] == ['warband türkçe', 'warband oynanış', 'warband türkçe oynanış']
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


TALK = 'merhaba arkadaşlar bugün Samet ile ayı temizledik diş fırçası aldım tozları kapsüle koyup fırlattık kral temizletti bize'
OLD = ["GTA 5'TE TANK ÇALDIK! #4", 'KÖYÜ YAKTIK! - Mount & Blade: Warband Osmanlı Senaryosu #10', 'ZAM GELDİ! | SUPERMARKET SIMULATOR #8']


def unknown(raw, channel='Ali', chosen=None, titles=OLD, speech=TALK):
    a = SimpleNamespace(channel=channel, game=vm.text_tools.game_name('oyun'), aliases='warband')
    titles, ep = vm.next_episode(titles, a.game, '2026-12-23 20-23-13.mkv', 0, speech)
    return vm.build(json.dumps(raw), chosen or [{'t': 0, 'olay': 'Giriş'}], a, ep, titles, speech, OLD, speech), ep


def test_unknown_game_leaves_no_trace():
    m, ep = unknown({'basliklar': ['Tozları fırlattık!', 'Ayı temizledik, tozları kapsüle koyup fırlattık - Warband', "GTA 5'te diş fırçası aldık!"],
                     'aciklama': "Ben Ali! Bu videoda Samet ile ayı temizledik. Mount & Blade: Warband'da toz fırlattık. Tozları kapsüle koyduk.",
                     'soru': '', 'bolumler': [], 'etiketler': ['toz kapsülü', 'diş fırçası', 'temizlik']})
    assert ep is None and m['basliklar'] == ['TOZLARI FIRLATTIK!'], m['basliklar']
    assert m['ilk_satir'].split('\n')[0] == 'Ben Ali! Bu videoda Samet ile ayı temizledik. Tozları kapsüle koyduk.', m['ilk_satir']
    everything = ' '.join(m['etiketler'] + m['hashtagler'])
    assert 'warband' not in everything and 'gta' not in everything and m['etiketler'][0] == 'toz kapsülü'
    assert m['hashtagler'] == ['#ali', '#türkçeoyun', '#oyunvideoları', '#gameplay'] and all(t == t.strip() for t in m['etiketler'])
    assert vm.first_line_start('', '') == 'Bu videoda'


def test_doubtful_text_is_dropped_not_invented():
    chosen = [{'t': 0, 'olay': 'Giriş'}, {'t': 60, 'olay': 'Tozları fırlatıyoruz', 'ad': 'Kral Mesajı'}, {'t': 120, 'olay': 'Kapsülü alıyoruz', 'ad': 'Kapsül Alma'},
              {'t': 180, 'olay': 'x' * 60, 'ad': 'Ejderha Savaşı'}]
    m, _ = unknown({'basliklar': ["Kral'dan gelen mesajı aldık!", 'Uzaylı ordusunu yendik!', 'Siktir et dedik!'],
                    'aciklama': 'Uzaylı ordusuyla savaşıyoruz. Kral bize görev veriyor.', 'soru': 'Kral haklı mıydı?',
                    'etiketler': ['kral']}, channel='', chosen=chosen)
    assert [(c['t'], c['ad']) for c in m['bolumler']] == [(0, 'Giriş'), (60, 'Tozları fırlatıyoruz'), (120, 'Kapsülü alıyoruz')], m['bolumler']
    assert m['basliklar'][0] == 'TOZLARI FIRLATIYORUZ' and not any('KRAL' in t or 'UZAY' in t for t in m['basliklar']), m['basliklar']
    assert m['ilk_satir'].startswith('Bu videoda tozları fırlatıyoruz. Kapsülü alıyoruz.') and 'Kral' not in m['ilk_satir'], m['ilk_satir']
    assert not [t for t in m['etiketler'] if 'kral' in t] and m['hashtagler'] == ['#türkçeoyun', '#oyunvideoları', '#gameplay']


def test_model_sees_only_events_of_old_titles():
    assert vm.event_titles(OLD) == ['TANK ÇALDIK!', 'KÖYÜ YAKTIK!', 'ZAM GELDİ!']


def test_other_part_of_a_series_is_another_game():
    titles = ["GTA 4'TE KAÇTIK #7", "GTA 5'TE KAÇTIK #2", "GTA'DA KAÇTIK #1", 'Trust me #9']
    assert vm.same_game(titles, 'GTA 5') == titles[1:3] and vm.same_game(titles, 'Rust') == []
    assert vm.episode_info(titles, 'GTA 5')['siradaki'] == 3


def test_unknown_game_description_does_not_repeat_its_opening():
    class Guard:
        speech = ''

        def sentence(self, text):
            return True

    text = "Ben Coliez! Bu videoda. " + ' '.join('Kapıyı %d kez açtık.' % i for i in range(9))
    out = vm.describe(text, 'Ben Coliez! Bu videoda', '', [], Guard())
    assert out.lower().count('bu videoda') == 1 and out.count('açtık') == vm.DESC_SENTENCES and len(out) <= vm.DESC_MAX
    assert vm.lower_start('Diş aldık.', 'bir Diş, sonra diş') == 'diş aldık.' and vm.lower_start('Samet geldi.', 'sonra Samet') == 'Samet geldi.'


def meta_of(raw, channel='Ben Coliez!', game='Moon Sweepers', talk=TALK, chosen=None, **k):
    a = SimpleNamespace(channel=channel, game=game, aliases='')
    return vm.build(json.dumps(raw), chosen or [{'t': 0, 'olay': 'Giriş'}], a, None, [], talk, [], talk, **k)


def test_description_is_short_and_whole():
    long = ' '.join('Samet ile ayı temizledik ve tozları kapsüle koyup %d kez fırlattık.' % i for i in range(20))
    text = meta_of({'aciklama': long, 'soru': 'Sen olsan tozları fırlatır mıydın?'})['ilk_satir']
    para, calls = text.split('\n\n')
    assert len(para) <= 350 and para.endswith('.'), para
    assert para.startswith("Ben Coliez! Moon Sweepers'te ") and len(calls.split('\n')) == 2 and len(calls) <= 200, calls
    # sigmayan ilk cumle yarida kesilmez, sigan cumle kullanilir
    para = meta_of({'aciklama': 'Ayı temizledik ' * 40 + '. Tozları fırlattık.'})['ilk_satir'].split('\n\n')[0]
    assert para == "Ben Coliez! Moon Sweepers'te tozları fırlattık.", para


def test_tags_are_searches_not_silly_phrases():
    talk = ' '.join(['kapsül doldu süpürge aldık robot çalışıyor bant taktık'] * 60) + ' fedorakçı falaka'
    raw = ['kapsül', 'süpürge', 'süpürge robot', 'robot süpürge', 'süpürge alma', 'kapsül satışı', 'rakip oyuncu', 'fedorakçı', 'falaka', 'bant takıyoruz', 'ejderha', 'kapsüller',
           'çok uzun saçma sapan bir cümle']
    tags = vm.make_tags(raw, 'Moon Sweepers', [], talk, 'Ben Coliez!', None, True)
    assert tags[:4] == ['moon sweepers', 'moon sweepers türkçe', 'moon sweepers oynanış', 'moon sweepers türkçe oynanış'], tags
    assert [t for t in tags if 'süpürge' in t] == ['moon sweepers süpürge', 'moon sweepers süpürge robot']      # sozcuk sirasi degisik ikizi yok
    assert not [t for t in tags if any(x in t for x in ('fedorakçı', 'falaka', 'takıyoruz', 'ejderha', 'alma', 'satış', 'oyuncu', 'kapsüller', 'saçma'))], tags
    assert 'moon sweepers komik anlar' in tags and tags[-1] == 'coliez' and 'moon sweepers bölüm' not in ' '.join(tags)
    kinds = vm.make_tags([], 'Moon Sweepers', [], 'ayı temizledik süpürge aldık', 'Ali', kinds=['temizlik oyunu', 'uzay oyunu', 'ay temizleme oyunu', 'temizledik'])
    assert [t for t in kinds if t.endswith('oyunu')] == ['temizlik oyunu', 'ay temizleme oyunu'], kinds    # konusmada gecmeyen 'uzay' yazilmaz
    many = vm.make_tags(['nesne%s kutu%s' % (c, c) for c in 'abcdefghijklmnop'], 'Mount & Blade: Warband', [],
                        ' '.join('nesne%s kutu%s' % (c, c) for c in 'abcdefghijklmnop'), 'Ali')
    assert len(many) <= vm.TAGS_MAX and vm.tag_cost(many) <= vm.TAGS_MAX_CHARS and many[-1] == 'ali'


def test_channel_hashtag_is_the_linked_channel_never_another():
    assert meta_of({}, 'Ben Coliez!')['hashtagler'] == ['#moonsweepers', '#coliez', '#moonsweeperstürkçe', '#türkçeoyun']
    other = meta_of({}, 'Mehmet Oynuyor')
    assert '#mehmetoynuyor' in other['hashtagler'] and 'coliez' not in json.dumps(other, ensure_ascii=False).lower()
    none = meta_of({}, '')
    assert none['hashtagler'] == ['#moonsweepers', '#moonsweeperstürkçe', '#türkçeoyun', '#oyunvideoları'] and 'coliez' not in json.dumps(none).lower()
    assert '#ışıkoyunda' in vm.make_hashtags('2048', [], 'IŞIK Oyunda') and '#2048' not in vm.make_hashtags('2048', [], '')
    assert vm.make_hashtags('It Takes Two', [], 'Игры')[:2] == ['#ittakestwo', '#игры']
    assert vm.make_hashtags('Grand Theft Auto V', ['gta 5', 'gta v', 'gta5'], 'Ali') == ['#gta5', '#ali', '#grandtheftautov', '#türkçeoyun']


def test_chapter_names_are_moments_not_reports():
    chosen = [{'t': 0, 'olay': 'Giriş'}, {'t': 60, 'olay': 'Tozları fırlatıyoruz', 'ad': 'Tozları Fırlatıyoruz'}, {'t': 120, 'olay': 'Kapsülü alıp uzun uzun bakıyoruz ve sonra yerine koyuyoruz', 'ad': 'Kapsül Kontrolü'},
              {'t': 180, 'olay': 'Tozu fırlattık', 'ad': 'Tozu Fırlattık'}, {'t': 240, 'olay': 'Samet diş fırçası aldı', 'ad': 'Samet Diş Fırçası Aldı'}]
    assert [c['ad'] for c in meta_of({}, chosen=chosen)['bolumler']] == ['Giriş', 'Tozları Fırlatıyoruz', 'Samet Diş Fırçası Aldı']
    ev = [{'t': i * 10, 'olay': 'x', 'ad': 'x', 'tur': 'orta'} for i in range(60)] + [{'t': 305, 'olay': 'B', 'ad': 'B', 'tur': 'büyük'}]
    ch = vm.pick_chapters(ev, 600)
    assert len(ch) <= 13 and 'B' in [c['olay'] for c in ch]


def test_moments_come_from_the_talk_and_survive_a_cut_answer():
    talk = [{'s': i * 10, 'e': i * 10 + 9, 't': 'tozları fırlattık'} for i in range(30)]

    class Llm:
        def chat(self, prompt, temp, n, schema, **k):
            times = schema['properties']['anlar']['items']['properties']['t']['enum']
            assert '[0:00] tozları' in prompt and times[0] == '0:00'
            return '{"anlar": [{"t": "0:40", "olay": "Tozları fırlattık", "ad": "Tozlar Uçtu", "tur": "büyük"},\n{"t": "1:00", "olay": "ya'
    assert vm.find_moments(Llm(), talk, '', '') == [{'t': 40, 'olay': 'Tozları fırlattık', 'ad': 'Tozlar Uçtu', 'tur': 'büyük'}]
    import compact_json
    assert compact_json.grammar(vm.moment_schema(['[0:00] a'], 3)) and compact_json.grammar(vm.META_SCHEMA) and compact_json.grammar(vm.SPELL_SCHEMA)
    assert vm.clean_speech('>> [kahkaha] geldim [ __ ] ya') == 'geldim ya'


def test_dull_events_do_not_become_chapters():
    ev = [{'t': i, 'olay': o, 'tur': 'normal'} for i, o in enumerate(['Kaleyi aldık', 'Köyü yaktık', 'Atı sattık', 'Krala gittik', 'Savaşı kazandık',
                                                                       'Haritayı inceliyoruz.', 'Düşman topa (veya cana) vuruyor', 'Kapasiteyi kontrol ediyoruz.'])]
    assert vm.strong_events(ev) == ev[:5] and vm.strong_events(ev[3:]) == ev[3:]


def test_doubled_opening_is_removed():
    text = "Ben Coliez! Moon Sweepers'te Moon Sweepers'te. Tozları fırlattık."
    assert meta_of({'aciklama': text})['ilk_satir'].startswith("Ben Coliez! Moon Sweepers'te tozları fırlattık.\n")


def test_known_short_name_and_online_are_used():
    gta, al = 'Grand Theft Auto V', ['gta 5', 'gta v', 'gta5']
    assert vm.first_line_start('Ali', vm.shown_name(gta, al, 'bugün GTA 5 online oynuyoruz')) == "Ben Ali! GTA 5 Online'da"
    assert vm.shown_name(gta, al, 'online') == 'GTA 5' and vm.shown_name('Mount & Blade: Warband', ['warband']) == 'Mount & Blade: Warband'
    assert vm.shown_name('Minecraft', ['mc']) == 'Minecraft' and vm.shown_name('', [], 'online') == ''
    tags = vm.make_tags([], gta, al, 'gta 5 online oynuyoruz', 'Ali', funny=True)
    assert {'gta 5', 'gta 5 online', 'gta 5 türkçe', 'gta 5 online türkçe', 'gta 5 komik anlar'} <= set(tags), tags
    assert 'gta 5 online' not in vm.make_tags([], gta, al, 'gta 5 oynuyoruz', 'Ali')


def test_channel_name_and_handle_are_always_in_tags_and_hashtags():
    own = lambda ch, h: (vm.make_tags([], 'Oyun X', [], '', ch, handle=h), vm.make_hashtags('Oyun X', [], ch, handle=h))  # noqa: E731
    tags, hashes = own('Ben Coliez!', '@imcoliez')
    assert tags[-2:] == ['coliez', 'imcoliez'] and {'#coliez', '#imcoliez'} <= set(hashes)
    tags, hashes = own('Mehmet Oynuyor', '@MehmetTV')
    assert tags[-2:] == ['mehmet oynuyor', 'mehmettv'] and {'#mehmetoynuyor', '#mehmettv'} <= set(hashes) and 'coliez' not in ' '.join(tags + hashes)
    tags, hashes = own('Mehmet Oynuyor', '@mehmetoynuyor')
    assert sum('mehmet' in t for t in tags) == 1 and hashes.count('#mehmetoynuyor') == 1
    tags, hashes = own('', '')
    assert not [t for t in tags if t != 'türkçe oyun videoları' and not t.startswith('oyun x')] and '#' not in hashes
    long = 'Cok Uzun Oyun Adi ' * 5
    words = ' '.join('nesne%s kutu%s' % (c, c) for c in 'abcdefghijklmnop')
    tags = vm.make_tags(['nesne%s kutu%s' % (c, c) for c in 'abcdefghijklmnop'], long, ['cok uzun oyun', 'uzun oyun adi', 'cuo oyunu'], words, 'Ben Coliez!', {'siradaki': 3}, True, handle='@imcoliez')
    assert tags[-2:] == ['coliez', 'imcoliez'] and vm.tag_cost(tags) <= vm.TAGS_MAX_CHARS and len(tags) <= vm.TAGS_MAX and vm.tag_line(tags).endswith(', coliez, imcoliez')
    wide = ['gta 5 online', 'gta 5 türkçe', 'gta 5 komik anlar']
    hashes = vm.make_hashtags('Grand Theft Auto V', ['gta 5'], 'Ben Coliez!', wide, '@imcoliez')
    assert hashes == ['#gta5', '#gta5online', '#coliez', '#imcoliez', '#gta5türkçe', '#komikanlar', '#grandtheftautov'] and len(hashes) <= vm.HASHTAGS_MAX


def test_slang_for_a_person_is_not_written():
    assert vm.no_slang('Lavuk kaçtı, lavuğun peşinden lavuktan kaçtık, lavuğu vurduk') == 'Adam kaçtı, adamın peşinden adamdan kaçtık, adamı vurduk'
    assert vm.no_slang("Samet ile E'yi avlıyoruz ama E ışınlandı, E'nin peşindeyiz") == 'Samet ile adamı avlıyoruz ama adam ışınlandı, adamın peşindeyiz'
    assert vm.no_slang('E tuşu, GTA E5, Emre') == 'E tuşu, GTA E5, Emre'


def test_search_words_of_others_only_if_spoken_here():
    seen = {'sozler': ['gameplay', 'tank', 'soygun', 'türkçe'], 'turler': ['araba oyunu', 'yarış oyunu']}
    tags = vm.make_tags([], 'Oyun X', [], 'tank geldi tank patladı', 'Ali', seen=seen)
    assert 'oyun x tank' in tags and 'araba oyunu' in tags and tags[1:3] == ['oyun x türkçe', 'oyun x gameplay'], tags
    assert not [t for t in tags if 'soygun' in t or 'yarış' in t]
    assert vm.start_trends('', 'x', [])() is None and vm.start_trends('Oyun', '', [])() is None


def test_bare_links_become_clickable():
    text = ('İnstagram: instagram.com/ad\nDiscord: https://discord.gg/a?u=x.com/b\nDonate: donate.bynogame.com/ad\nwww.youtube.com/@ad twitch.tv/ad, discord.gg/abc\n'
            'reklam: ad.soyad@gmail.com\nANA KART: a520m-a pro (ms-7c96) 1.5 v2.0.0 3/4 olur.Sonra ve/veya')
    out = vm.link_up(text)
    assert out.split('\n')[0] == 'İnstagram: https://instagram.com/ad' and 'Discord: https://discord.gg/a?u=x.com/b\n' in out
    assert 'https://donate.bynogame.com/ad\nhttps://www.youtube.com/@ad https://twitch.tv/ad, https://discord.gg/abc' in out, out
    assert out.split('\n')[4:] == text.split('\n')[4:] and vm.link_up(out) == out


def test_no_empty_chapter_heading_in_the_description():
    out = vm.fill_template(vm.DEFAULT_TEMPLATE, 'A', '', '#x')
    assert 'BÖLÜM' not in out and out.startswith('A\n---') and '#x' in out and 'ETİKETLER' in out
    mine = 'Ben Coliez! -\n---\nBÖLÜMLER\n---\n-\n---\nSİSTEM\nRAM: 32 GB\n---\nETİKETLER\n---\n-'
    out = vm.fill_template(mine, 'Ben Coliez! A.', '', '#x')
    assert 'BÖLÜM' not in out and 'RAM: 32 GB' in out and out.endswith('#x')


def test_editor_pass_removes_meaningless_lines():
    raw = {'basliklar': ['Ayı temizledik'], 'aciklama': 'Ayı temizledik. Dünyar basır yoluna gittik.', 'soru': 'Sen?', 'etiketler': ['kapsül']}

    class Llm:
        def __init__(self, sil):
            self.sil = sil

        def chat(self, *a, **k):
            return json.dumps({'satirlar': [], 'sil': self.sil})
    chosen = [{'t': 0, 'olay': 'Giriş'}, {'t': 60, 'olay': 'a', 'ad': 'Tozları Attık'}, {'t': 90, 'olay': 'b', 'ad': 'Fedorakçı'}]
    out = vm.spell_check(Llm([3, 7]), json.dumps(raw), chosen)
    d = json.loads(out)
    assert d['aciklama'] == 'Ayı temizledik.' and [c['t'] for c in vm.checked_names(out, chosen)] == [0, 60] and vm.checked_names('bozuk', chosen) == chosen and d['etiketler'] == ['kapsül']
    assert json.loads(vm.spell_check(Llm([1, 2, 3, 4, 5, 6, 7]), json.dumps(raw), chosen))['aciklama'] == raw['aciklama']      # cogunu silmek isteyen cevap sayilmaz


def test_garbled_words_never_reach_the_description():
    raw = json.dumps({'basliklar': ['Tankı patlattık', 'Avlantıyoruz'], 'aciklama': 'Önce karakoldan tankı aldık. Çok tünlü olaylar oldu. Sonunda köprüden atlayıp kaçtık.', 'etiketler': ['tank'], 'turler': [], 'soru': ''}, ensure_ascii=False)
    got, good = vm.drop_shaky(raw, {'tünlü': -4.0, 'avlantıyoruz': -3.1, 'kaçtık': -0.2, 'tankı': -5.0}, {'tankı', 'aldık'})
    d = json.loads(got)
    assert d['aciklama'] == 'Önce karakoldan tankı aldık. Sonunda köprüden atlayıp kaçtık.' and d['basliklar'] == ['Tankı patlattık'] and not good


def test_best_draft_is_concrete_and_does_not_repeat_itself():
    j = lambda t: (json.dumps({'basliklar': ['Tankı patlattık'], 'aciklama': t}, ensure_ascii=False), True)  # noqa: E731
    dull = j('Pusu kurup aksiyon dolu bir maceraya atılıyoruz. Pusu kurup pusu kuruyoruz. Sonra pusu kuruyoruz.')
    real = j('Arkadaşımla tankı çalıyoruz. Polisler gelince köprüden atlıyoruz. Sonunda motoru vuruyoruz.')
    events = 'Tankı çaldık. Polisler geldi, köprüden atladık. Motoru vurduk. Pusu kurduk.'
    assert max([dull, real], key=lambda x: vm.draft_score(x, set(), events)) is real
    assert vm.draft_score(('bozuk', False), set(), '') < vm.draft_score(dull, set(), events)


def test_shouted_channel_titles_are_shown_to_the_model_in_normal_letters():
    assert vm.calm('IŞINLANAN ADAMI VURMAK!') == 'Işınlanan adamı vurmak!' and vm.calm('Samet geldi (yine)') == 'Samet geldi (yine)'


def test_no_echo_in_a_sentence_and_no_capital_inside_a_word():
    assert vm.echoes('Barışı reddedince pusu kurup RPG ile pusu kuruyorum.') and not vm.echoes("Samet kaçıyor, ben Samet'i vuruyorum.")
    assert not vm.near('Tundra Adlarını Kovalıyor', 'Tundra Adlarını KovalıYor') and vm.near('Haydut Saldısı', 'Haydut Saldırısı')


if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('video_meta: %d test gecti' % n)
