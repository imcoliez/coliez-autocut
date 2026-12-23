import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import channel_stats as cs  # noqa: E402

CID = 'UC' + 'a' * 22
ENTRY = ('<entry><yt:videoId>%s</yt:videoId><title>%s</title><link rel="alternate" href="https://www.youtube.com/%s"/>'
         '<published>%s</published><media:group><media:community><media:starRating count="4"/><media:statistics views="%d"/>'
         '</media:community></media:group></entry>')
FEED = ('<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015" '
        'xmlns:media="http://search.yahoo.com/mrss/">'
        + ENTRY % ('s1', 'Kısa', 'shorts/s1', '2026-12-21T15:00:20+00:00', 663)
        + ENTRY % ('v1', 'UZUN BAŞLIK', 'watch?v=v1', '2026-12-20T15:00:10+00:00', 80) + '</feed>')
PAGE = ('"externalId":"%s" "subscriberCountText":"1.15K subscribers" "viewCountText":"125,805 views" "videoCountText":"257 videos" '
        '"joinedDateText":{"content":"Joined Feb 17, 2025"}' % CID)
LONGS = [{'id': 'v1', 'baslik': 'LONG', 't': 1, 'izlenme': 75, 'begeni': None, 'sure': 60},
         {'id': 'v0', 'baslik': 'ESKİ', 't': 2, 'izlenme': 10, 'begeni': None, 'sure': 50}]


class ChannelStatsTest(unittest.TestCase):
    def test_counts(self):
        self.assertEqual([cs.count_of(x) for x in ('125,805 views', '1.15K subscribers', '2M', '1 video', 'No videos', None)],
                         [125805, 1150, 2000000, 1, None, None])

    def test_about_page(self):
        self.assertEqual(cs.parse_about(PAGE), {'id': CID, 'abone': 1150, 'izlenme': 125805, 'video': 257, 'katilim': '2025-02-17'})
        self.assertIsNone(cs.parse_about('<html>')['abone'])

    def test_merge_keeps_original_title_and_splits_shorts(self):
        longs, shorts = cs.merge(cs.parse_feed(FEED), LONGS)
        self.assertEqual([x['id'] for x in longs], ['v1', 'v0'])
        self.assertEqual((longs[0]['baslik'], longs[0]['izlenme'], longs[0]['begeni'], longs[0]['sure']), ('UZUN BAŞLIK', 80, 4, 60))
        self.assertEqual([x['id'] for x in shorts], ['s1'])

    def test_counts_come_from_the_english_list(self):
        tr = [{'id': 'v1', 'baslik': 'TÜRKÇE', 't': 1, 'izlenme': 1200000000, 'begeni': None, 'sure': 60}]
        got = cs.with_titles(LONGS, tr)
        self.assertEqual([(x['baslik'], x['izlenme']) for x in got], [('TÜRKÇE', 75), ('ESKİ', 10)])
        self.assertIsNone(cs.with_titles([], tr)[0]['izlenme'])

    def test_history_has_one_row_a_day(self):
        h = cs.add_history([{'g': '2026-12-21', 'abone': 1, 'izlenme': 2}], '2026-12-22', 5, 6)
        self.assertEqual(cs.add_history(h, '2026-12-22', 7, 8), [h[0], {'g': '2026-12-22', 'abone': 7, 'izlenme': 8}])

    def test_offline_keeps_the_saved_file_and_one_source_is_enough(self):
        boom = mock.Mock(side_effect=OSError('internet yok'))
        with tempfile.TemporaryDirectory() as d, mock.patch.object(cs.ci, 'save_image', return_value=''):
            path = os.path.join(d, 'istatistik.json')
            with mock.patch.object(cs, 'about', return_value=cs.parse_about(PAGE)), mock.patch.object(cs, 'long_list', return_value=LONGS), \
                    mock.patch.object(cs, 'feed', return_value=cs.parse_feed(FEED)):
                self.assertEqual(cs.collect('@a', 'y', d, 'tr'), [])
            with open(path, encoding='utf-8') as fh:
                first = fh.read()
            with mock.patch.object(cs, 'about', boom), mock.patch.object(cs, 'long_list', boom):
                self.assertRaises(RuntimeError, cs.collect, '@a', 'y', d, 'tr')
            with open(path, encoding='utf-8') as fh:
                self.assertEqual(fh.read(), first)
            with mock.patch.object(cs, 'about', return_value=cs.parse_about(PAGE)), mock.patch.object(cs, 'long_list', boom), \
                    mock.patch.object(cs, 'feed', boom):
                self.assertEqual(len(cs.collect('@a', 'y', d, 'tr')), 3)
            with open(path, encoding='utf-8') as fh:
                self.assertEqual(json.load(fh)['uzun'][0]['id'], 'v1')

    def test_growth_history_survives_when_the_channel_page_cannot_be_read(self):
        boom = mock.Mock(side_effect=OSError('timed out'))
        lists = {'channel_id': CID, 'entries': [{'id': 'v1', 'title': 'A', 'timestamp': 1, 'view_count': 5, 'duration': 6}]}
        with tempfile.TemporaryDirectory() as d, mock.patch.object(cs.ci, 'save_image', return_value=''), \
                mock.patch.object(cs, 'about', boom), mock.patch.object(cs, 'feed', boom), mock.patch.object(cs.ci, 'ytdlp_json', return_value=lists):
            path = os.path.join(d, 'istatistik.json')
            past = [{'g': '2026-12-01', 'abone': 9, 'izlenme': 8}]
            with open(path, 'w', encoding='utf-8') as fh:
                json.dump({'id': CID, 'abone': 9, 'gecmis': past}, fh)
            errors = cs.collect('@abc', 'y', d, 'tr')
            with open(path, encoding='utf-8') as fh:
                got = json.load(fh)
        self.assertEqual((got['id'], got['abone'], got['gecmis']), (CID, 9, past))
        self.assertNotIn('timed out', ' '.join(errors))


if __name__ == '__main__':
    unittest.main()
