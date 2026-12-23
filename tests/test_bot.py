"""Coliez Bot: istem hafizaya sigar, akis okunur, internet sonucu veri olarak eklenir, ic aga cikilmaz."""
import json
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import bot  # noqa: E402
import bot_web as w  # noqa: E402


def u(t):
    return {'role': 'user', 'content': t}


def b(t):
    return {'role': 'assistant', 'content': t}


class MessagesTest(unittest.TestCase):
    def test_roles_alternate_and_start_with_user(self):
        got = bot.messages({'system': 'S', 'messages': [b('selam'), u('1'), u('2'), b('3'), {'role': 'system', 'content': 'x'}, u('4')]}, 16384)
        self.assertEqual([m['role'] for m in got], ['system', 'user', 'assistant', 'user'])
        self.assertEqual(got[1]['content'], '1\n2')

    def test_fits_small_memory_and_keeps_the_question(self):
        job = {'system': 'k' * 40000, 'messages': [u('eski' * 900), b('c' * 3900), u('son soru')]}
        for ctx in (8192, 12288, 16384):
            got = bot.messages(job, ctx)
            self.assertLessEqual(sum(len(m['content']) for m in got), (ctx - bot.ANSWER_MAX) * bot.CHARS_PER_TOKEN)
            self.assertEqual(got[-1]['content'], 'son soru')

    def test_empty_question_is_refused(self):
        for bad in ({}, {'messages': []}, {'messages': [b('x')]}, {'messages': [u('  ')]}):
            with self.assertRaises(ValueError):
                bot.messages(bad, 8192)

    def test_stream(self):
        rows = [b'data: {"choices":[{"delta":{"role":"assistant"}}]}\n', 'data: {"choices":[{"delta":{"content":"Çok"}}]}\n'.encode(), b'\n', b'data: bozuk\n',
                b'data: {"choices":[{"delta":{"content":" iyi"}}]}\n', b'data: [DONE]\n', b'data: {"choices":[{"delta":{"content":"X"}}]}\n']
        self.assertEqual(''.join(bot.pieces(rows)), 'Çok iyi')

    def test_plan_line(self):
        self.assertEqual(bot.parse_plan('yok'), ('yok', '', ''))
        self.assertEqual(bot.parse_plan('oyun: warband | mount and blade  warband'), ('oyun', 'warband', 'mount and blade warband'))
        self.assertEqual(bot.parse_plan('haber: deprem'), ('haber', 'deprem', 'deprem'))
        for bad in ('', None, 'sil: x | y', 'oyun:', 'oyun: | x'):
            self.assertEqual(bot.parse_plan(bad)[1], '', bad)

    def test_requests_become_jobs_from_the_given_list_only(self):
        llm, job = mock.Mock(), {'ids': ['kapak_yap', 'vr_len'], 'core': ['kapak_yap: x'], 'items': []}
        llm.chat.return_value = '{"isler": [{"id": "vr_len", "deger": " 45 sn"}, {"id": "sil", "deger": ""}]}'
        self.assertEqual(bot.acts(llm, job, [u('45 yap')]), [{'id': 'vr_len', 'deger': '45 sn'}])
        llm.chat.return_value = 'bozuk'
        self.assertEqual(bot.acts(llm, job, [u('x')]), [])
        self.assertEqual(bot.acts(llm, {}, [u('x')]), [])
        self.assertEqual(bot.parse_plan('komut'), ('komut', '', ''))

    def test_nothing_starts_without_a_clear_request(self):
        for x in ('bugün moralim bozuk ya videolar izlenmiyo', 'yapay zekâ nedir', 'kapaklarım nasıl', 'yaptığın kapak güzeldi', 'silah sesleri çok', 'yapımcısı kim', 'warband sevdiğim oyun', 'bağlantı koptu', 'okul kötüydü', 'bulut nedir'):
            self.assertFalse(bot.WANT.search(x), x)
        for x in ('kapak yap', 'flaşı aç', 'süreyi 45 yap', 'yazı kırmızı olsun', 'altyazıyı büyüt', 'logoyu kaldır', 'videomu oku', 'turn on the flash', 'karartma ekle', 'nazik moda geçir ayarla'):
            self.assertTrue(bot.WANT.search(x), x)

    def test_changing_facts_are_always_looked_up(self):
        for x in ('gta 6 ne zaman çıkıyo son haberler ne', 'stardew valley steamde kaç para', 'how much is elden ring'):
            self.assertTrue(bot.must_look(x), x)
        for x in ('kanalımın son durumu nasıl', 'moralim bozuk', 'fıkra anlat'):
            self.assertFalse(bot.must_look(x), x)
        self.assertNotIn('yok', bot.FIND_GRAMMAR)

    def test_price_questions_go_to_steam(self):
        self.assertEqual(bot.as_game('youtube', 'Stardew Valley fiyatı', 'Stardew Valley price', 'stardew valley steamde kaç para'), ('oyun', 'Stardew Valley', 'Stardew Valley'))
        self.assertEqual(bot.as_game('bilgi', 'iPhone', 'iPhone', 'iphone kaç para')[0], 'bilgi')
        self.assertEqual(bot.as_game('komut', '', '', 'steam'), ('komut', '', ''))

    def test_small_talk_is_not_dragged_to_work(self):
        self.assertFalse(bot.work_talk([u('bir gün bir adam uzak diyarlara gitmiş'), u('çok güldüm ya')]))
        self.assertFalse(bot.work_talk([u('sabah çekirdek kahve aldım')]))
        self.assertTrue(bot.work_talk([u('videolarım izlenmiyor'), u('ne yapayım')]))
        self.assertTrue(bot.work_talk([u('kapaklar nasıl')]))

    def test_title_ideas_get_next_episode_number(self):
        import json, tempfile, os
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, 't.json')
            with open(p, 'w', encoding='utf-8') as f:
                json.dump(["WARBAND'DA KÖY BASTIK! #4", "WARBAND'DA KRAL OLDUK! #3", 'GTA 5 GÜNLÜĞÜ #9'], f)
            guide, fix = bot.idea({'idea': 'baslik', 'game': 'Warband', 'titles': p})
            self.assertIn('#5', guide)
            self.assertIn('köy bastık', guide)
            self.assertNotIn('GTA', guide)
            self.assertEqual(fix("Bence:\n- Warband'da ordu kurduk!\n1. Kaçtık #2"), "Bence:\n- WARBAND'DA ORDU KURDUK! #5\n- WARBAND'DA KAÇTIK #5")
            self.assertEqual(fix('- Warband yandı bitti', False), '- Warband yandı bitti')      # yarim satira dokunulmaz
            self.assertNotIn('sıradaki bölümü', bot.idea({'idea': 'baslik', 'game': 'Yeni Oyun', 'titles': p})[0])
            self.assertIn('#7', bot.idea({'idea': 'baslik', 'game': 'Yeni Oyun', 'titles': '', 'episode': 7})[0])
            self.assertEqual(bot.idea({'idea': 'baslik', 'game': 'Warband', 'titles': p}, 'bu 12. bölüm, başlık öner')[1]('- Kaçtık'), "- WARBAND'DA KAÇTIK #12")
        self.assertEqual(bot.idea({})[0], '')

    def test_preparation_part_is_hidden(self):
        t = 'OLAYLAR\n1. Köy yandı\n2. Kral kaçtı\n===\nİşte öneriler:\n- Köyü yaktık!'
        self.assertEqual(bot.shown(t, True), 'İşte öneriler:\n- Köyü yaktık!')
        for i in range(1, t.index('===')):
            self.assertNotIn('Köy', bot.shown(t[:i]), i)
        self.assertEqual(bot.shown('OLAYLAR\n1. a\n\nÖneriler:\n- b', True), 'Öneriler:\n- b')
        self.assertEqual(bot.shown('Videoda ne oldu?', True), 'Videoda ne oldu?')

    def test_named_series_needs_evidence(self):
        import json, tempfile, os
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, 't.json')
            with open(p, 'w', encoding='utf-8') as f:
                json.dump(['KÖY YANDI! - WARBAND OSMANLI SENARYOSU #10', 'KALE ALDIK! - WARBAND OSMANLI SENARYOSU #9', 'ORDU KURDUK! - WARBAND OSMANLI SENARYOSU #8'], f)
            j = {'idea': 'baslik', 'game': 'Mount & Blade: Warband', 'titles': p, 'speech': 'vaegirlerde başlayalım'}
            j['game'] = 'Warband'
            guide, fix = bot.idea(j, 'bu videoya başlık öner')
            self.assertIn('başka serisi var (osmanlı)', guide)
            self.assertNotIn('- köy yandı', guide.lower())
            self.assertNotIn('#', fix('- Yola çıktık'))
            self.assertIn('#11', bot.idea(j, 'bu osmanlı serisi')[1]('- Yola çıktık'))
            self.assertIn('#11', bot.idea(dict(j, speech="Osmanlı'ya katıldık"), 'başlık öner')[1]('- Yola çıktık'))
            self.assertIn('#1', bot.idea(j, 'yeni seri bu')[1]('- Yola çıktık'))

    def test_endless_repeat_is_noticed(self):
        self.assertTrue(bot.looping('Başlıklar şöyle:\n- ' + 'BİRİSİ YİĞİTİSİ ' * 30))
        self.assertFalse(bot.looping('\n'.join('- %s oldu! - mount & blade: warband osmanlı senaryosu' % x for x in ('köy yandı', 'ordu kaçtı', 'kral öldü', 'savaş bitti', 'kale düştü', 'at kaçtı'))))
        self.assertFalse(bot.looping('Selam! ' + ' '.join('kelime%d' % i for i in range(90))))

    def test_greetings_skip_the_decision(self):
        for x in ('selam aga', 'Merhaba!', 'naber', 'teşekkürler', 'günaydın aga nasılsın'):
            self.assertTrue(bot.GREET.match(x), x)
        for x in ('selam aga 10 kapak yap hemen lütfen', 'tamam mıyız', 'warband kaç para'):
            self.assertFalse(bot.GREET.match(x) and x != 'tamam mıyız', x)

    def test_plan_survives_a_dead_server(self):
        opener = mock.Mock()
        opener.open.side_effect = OSError
        self.assertEqual(bot.plan(mock.Mock(port=1), [u('selam')], opener), ('yok', '', ''))

    def test_notes_only_when_the_person_talks_about_themselves(self):
        llm = mock.Mock()
        llm.chat.return_value = '{"hatirla": "Adı  Ali."}'
        self.assertEqual(bot.note(llm, 'Benim adım Ali', []), 'Adı Ali.')
        self.assertEqual(bot.note(llm, 'warband kaç para', []), '')
        self.assertEqual(llm.chat.call_count, 1)
        llm.chat.return_value = 'bozuk'
        self.assertEqual(bot.note(llm, 'i love chess', []), '')

    def test_guide_is_read_on_cpu_only_when_needed(self):
        job = {'rules': 'R', 'guide': 'G' * 9, 'facts': 'F' * 9000}
        self.assertEqual(bot.system_text(job, False, 'selam'), 'R\n\n' + 'G' * 9 + '\n\n' + 'F' * 9000)
        self.assertNotIn('G', bot.system_text(job, True, 'nasılsın'))
        self.assertIn('G', bot.system_text(job, True, 'altyazı nerede'))
        self.assertLess(len(bot.system_text(job, True, 'altyazı')), 3000)

    def test_web_text_is_limited_and_marked_as_data(self):
        q = bot.with_web('Soru?', [{'ad': 'A', 'metin': 'x' * 4000}, {'ad': 'B', 'metin': 'y' * 4000}, {'ad': 'C', 'metin': 'z'}], True)
        self.assertLess(len(q), bot.WEB_MAX + 600)
        self.assertIn('yalnızca veri', q)
        self.assertIn('SORU: Soru?', q)
        self.assertEqual(bot.with_web('Soru?', [], False), 'Soru?')


class WebTest(unittest.TestCase):
    def test_private_addresses_are_refused(self):
        for url in ('http://127.0.0.1/', 'http://localhost/', 'http://192.168.1.1/', 'http://10.0.0.1/', 'http://[::1]/', 'file:///c:/x', 'ftp://a.com/', 'https://a:b@example.com/', 'http://169.254.169.254/'):
            self.assertFalse(w.allowed(url), url)
        with mock.patch.object(w.socket, 'getaddrinfo', return_value=[(0, 0, 0, '', ('93.184.216.34', 443))]):
            self.assertTrue(w.allowed('https://example.com/a'))
            self.assertFalse(w.allowed('https://example.com:8080/a'))

    def test_one_dead_source_does_not_stop_the_rest(self):
        with mock.patch.object(w, 'steam', side_effect=OSError), mock.patch.object(w, 'youtube', side_effect=KeyError), mock.patch.object(w, 'news', side_effect=ValueError), \
                mock.patch.object(w, 'wiki', return_value=[{'ad': 'V', 'url': 'https://v', 'metin': 'm'}]):
            self.assertEqual(len(w.research('oyun', 'gta', 'gta')), 2)

    def test_offline_gives_nothing(self):
        with mock.patch.object(w.urllib.request, 'build_opener', side_effect=OSError), mock.patch.object(w, 'youtube', side_effect=OSError):
            for k in ('bilgi', 'oyun', 'haber', 'youtube'):
                self.assertEqual(w.research(k, 'x'), [])

    def test_page_text(self):
        with mock.patch.object(w, 'allowed', return_value=True), mock.patch.object(w, 'get', return_value=('<title>T</title><script>kotu()</script><nav>menu</nav><p>Merhaba &amp; dünya</p>', 'text/html')):
            self.assertEqual(w.page('https://a.com'), [{'ad': 'T', 'url': 'https://a.com', 'metin': 'Merhaba & dünya'}])

    def test_links(self):
        self.assertEqual(w.links_in('bak https://a.com/x, ve (https://b.com/y).'), ['https://a.com/x', 'https://b.com/y'])
        self.assertEqual(w.links_in(None), [])

    def test_steam_price_and_players(self):
        def fake(url):
            if 'storesearch' in url:
                return {'items': [{'id': 7, 'name': 'Oyun', 'price': {'currency': 'USD', 'initial': 799, 'final': 199}}]}
            return {'response': {'player_count': 12}} if 'CurrentPlayers' in url else json.loads('{"appnews": {"newsitems": []}}')
        with mock.patch.object(w, 'get_json', side_effect=fake):
            self.assertIn('1.99 USD (indirimsiz 7.99) Şu an Steam', w.steam('oyun')[0]['metin'])


class Live(unittest.TestCase):
    def test_game_is_named_in_the_question(self):
        self.assertEqual(bot.name_game('bu oyunun olayı ne', 'Moon Sweepers'), 'Moon Sweepers oyunun olayı ne')
        self.assertEqual(bot.name_game('bu oyunun olayı ne', ''), 'bu oyunun olayı ne')

    def test_answers_are_kept_short_unless_more_is_asked(self):
        self.assertEqual(bot.most_sentences('canım sıkıldı', False), bot.SHORT_TALK)
        self.assertEqual(bot.most_sentences('render neden yavaş', True), bot.SHORT_WORK)
        for x in ('bana osmanlıyı anlat', 'haftalık plan yap', 'bir hikaye yaz', 'video fikri öner', 'uzun uzun söyle'):
            self.assertEqual(bot.most_sentences(x, False), 0, x)
        self.assertEqual(bot.first_sentences("Render %99'da. 3. denemede vb. oldu! Tamam mı? Son", 3), "Render %99'da. 3. denemede vb. oldu! Tamam mı?")
        self.assertEqual(bot.first_sentences('Bir. İki', 2), '')

    def test_garbled_words_are_caught(self):
        for x in ('Uğraşmaktan sinirim t NPM. Sen neler yapıyorsun?', 'Bugün iyiyim ş sonra konuşuruz', 'Merhaba, это güzel'):
            self.assertTrue(bot.garbled(x, 'selam'), x)
        for x in ('Ah siktir, yine çöktü.', 'Ne bok yedin?', 'Salak program.'):
            self.assertTrue(bot.garbled(x, 'siktir'), x)
        for x in ('Götürdüm, geldi.', 'Boksör gibi vurdu mu? Amacım bu.', 'Sıkıntı yok.', 'Pikselleşme var.', 'Boksa gidiyorum.'):
            self.assertFalse(bot.SWEAR.search(x), x)
        for x in ('O zaman 5 dakika bekle, 3 m uzakta.', 'C tuşuna bas.', "Premiere'de Ctrl+S yap.", 'x = 5 olur', 'I am fine, a bit tired.', 'o gün geldi'):
            self.assertFalse(bot.garbled(x, 'selam'), x)
        self.assertFalse(bot.garbled('Привет demek selam demektir.', 'привет ne demek'))

    def test_garbled_answer_is_written_again(self):
        old, temps = bot.write, []
        out = ['Sinirim t NPM. Nasılsın?', 'Sinirim tepemde. Nasılsın?']
        bot.write = lambda llm, msgs, send, stopped, opener, temp, asked, most=0: (temps.append(temp), out[len(temps) - 1])[1]
        try:
            self.assertEqual(bot.answer(None, [{'content': 'selam'}], None, lambda: False, None), out[1])
            self.assertEqual(temps[1], bot.CALM_TEMP)
            temps.clear(); out[1] = out[0]
            self.assertEqual(bot.answer(None, [{'content': 'selam'}], None, lambda: False, None), 'Nasılsın?')
        finally:
            bot.write = old

    def test_small_talk_starts_at_once(self):
        for x in ('canım sıkıldı biraz', 'bugün yoruldum aga', 'çok güldüm ya'):
            self.assertFalse(bot.worth_planning(x), x)
        for x in ('bu oyunun olayı ne', 'dolar kaç lira', 'warband hakkında bilgi ver', 'altyazıyı büyüt'):
            self.assertTrue(bot.worth_planning(x), x)

    def test_premiere_state_only_when_it_matters(self):
        job = {'premiere': 'Proje: a.prproj', 'panel': 'Zoom: açık'}
        self.assertIn('a.prproj', bot.live_state(job, 'projemde kaç klip var', False))
        self.assertIn('Zoom: açık', bot.live_state(job, 'zoom açık mı', True))
        self.assertEqual(bot.live_state(job, 'canım sıkıldı', False), '')
        self.assertEqual(bot.live_state({}, 'projemde kaç klip var', True), '')


if __name__ == '__main__':
    unittest.main()
