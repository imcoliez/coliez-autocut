import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import trends as T  # noqa: E402

ROWS = [{'baslik': "GTA 5'TE KOMİK ANLAR! Türkçe", 'kanal': 'Ali Oynar', 'izlenme': 1000}, {'baslik': 'GTA 5 Komik Anlar #3', 'kanal': 'Veli', 'izlenme': 50000},
        {'baslik': 'GTA 5 türkçe komik anlar', 'kanal': 'Can TV', 'izlenme': 0}, {'baslik': 'GTA 5 Veli ile soygun', 'kanal': 'Veli', 'izlenme': None}]


class Trends(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.cache = os.path.join(self.dir.name, 'yeni', 'aramalar.json')

    def tearDown(self):
        self.dir.cleanup()

    def test_only_phrases_used_by_several_channels(self):
        got = T.phrases(ROWS, 'GTA 5')
        self.assertEqual(got[0], 'komik anlar')
        self.assertNotIn('soygun', got)
        self.assertFalse([p for p in got if 'gta' in p or 'veli' in p or 'can' in p.split() or '5' in p])

    def test_offline_uses_last_known_then_empty(self):
        with mock.patch.object(T, 'youtube_titles', return_value=ROWS), mock.patch.object(T, 'steam_kinds', return_value=['aksiyon oyunu']):
            first = T.trends('GTA 5', self.cache, now=1000)
        with mock.patch.object(T, 'youtube_titles', side_effect=OSError), mock.patch.object(T.bot_web, 'get_json', side_effect=OSError):
            self.assertEqual(T.trends('gta 5', self.cache, now=1000 + 20 * T.FRESH), first)
            self.assertEqual(T.trends('Bilinmeyen', self.cache, now=1000), {'sozler': [], 'turler': []})
        self.assertIn('komik anlar', first['sozler'])

    def test_fresh_answer_is_not_asked_again_and_broken_cache_is_ignored(self):
        os.makedirs(os.path.dirname(self.cache))
        with open(self.cache, 'w', encoding='utf-8') as f:
            json.dump({'gta 5': {'sozler': 'bozuk'}}, f)
        with mock.patch.object(T, 'youtube_titles', return_value=ROWS) as y, mock.patch.object(T, 'steam_kinds', return_value=['uzay oyunu']):
            T.trends('GTA 5', self.cache, now=5000)
            T.trends('GTA 5', self.cache, now=5100)
            self.assertEqual(y.call_count, 1)

    def test_no_game_asks_nothing(self):
        with mock.patch.object(T, 'youtube_titles') as y:
            self.assertEqual(T.trends('', self.cache), {'sozler': [], 'turler': []})
            y.assert_not_called()

    def test_kind_only_from_the_same_game(self):
        with mock.patch.object(T.bot_web, 'get_json', return_value={'items': [{'id': 1, 'name': 'Moon Sweepers Demo Pack'}]}):
            self.assertEqual(T.steam_kinds('Moon Sweepers'), [])

    def test_next_source_takes_over_when_the_best_is_closed(self):
        with mock.patch.object(T, 'youtube_titles', side_effect=OSError), mock.patch.object(T, 'dailymotion_titles', return_value=ROWS), \
                mock.patch.object(T, 'steam_kinds', side_effect=KeyError), mock.patch.object(T, 'wikidata_kinds', return_value=[]), \
                mock.patch.object(T, 'wiki_kinds', return_value=['macera oyunu']):
            got = T.trends('GTA 5', self.cache)
        self.assertEqual((got['sozler'][0], got['turler']), ('komik anlar', ['macera oyunu']))

    def test_best_source_answers_alone(self):
        with mock.patch.object(T, 'youtube_titles', return_value=ROWS), mock.patch.object(T, 'dailymotion_titles') as d, \
                mock.patch.object(T, 'steam_kinds', return_value=['uzay oyunu']), mock.patch.object(T, 'wikidata_kinds') as w:
            T.trends('GTA 5', self.cache)
        d.assert_not_called()
        w.assert_not_called()

    def test_specific_kinds_first_and_unknown_ones_left_out(self):
        self.assertEqual(T.kinds_from(['Aksiyon', 'Cinsel İçerik', 'Temizlik', 'Açık Dünya video oyunları', None]), ['temizlik oyunu', 'açık dünya oyunu', 'aksiyon oyunu'])

    def test_other_games_with_a_similar_name_do_not_count(self):
        self.assertTrue(T.same_game('Grand Theft Auto V Enhanced', 'Grand Theft Auto V', []))
        self.assertFalse(T.same_game('Minecraft Dungeons II', 'Minecraft', []))


if __name__ == '__main__':
    unittest.main()
