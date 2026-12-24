"""yt-dlp bozulunca yenisine gecis: sabit surum korunur, bosuna indirilmez."""
import hashlib
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import ytdlp_run as y  # noqa: E402
import channel_info as ci  # noqa: E402


class Run(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old = os.path.join(self.tmp.name, 'yt-dlp.exe')
        self.new = os.path.join(self.tmp.name, y.NEW_NAME)
        open(self.old, 'w').close()
        self.addCleanup(self.tmp.cleanup)

    def go(self, answers, files=None):
        """answers: {'yt-dlp.exe': sonuc ya da hata metni}; files: indirilen icerikler. Donus: (sonuc / hata, indirme sayisi)"""
        gets = []

        def call(exe, args, timeout):
            a = answers[os.path.basename(exe)]
            if isinstance(a, str):
                raise y.YtdlpError(a)
            return a

        def get(url, cap):
            gets.append(url)
            if files is None:
                raise OSError('internet yok')
            return files[url.rsplit('/', 1)[1]]
        with mock.patch.object(y, '_call', call), mock.patch.object(y, '_get', get):
            try:
                return y.run(self.old, []), len(gets)
            except y.YtdlpError as e:
                return str(e), len(gets)

    def official(self, sha=None):
        body = b'MZ yeni'
        return {'yt-dlp.exe': body, 'SHA2-256SUMS': ('%s  yt-dlp.exe\n' % (sha or hashlib.sha256(body).hexdigest())).encode()}

    def test_working_version_is_used_without_download(self):
        self.assertEqual(self.go({'yt-dlp.exe': {'a': 1}}), ({'a': 1}, 0))

    def test_broken_version_is_replaced_and_kept_for_next_time(self):
        ans = {'yt-dlp.exe': 'ERROR: Unable to extract', y.NEW_NAME: {'a': 2}}
        self.assertEqual(self.go(ans, self.official()), ({'a': 2}, 2))
        self.assertTrue(os.path.exists(self.old))
        self.assertEqual(self.go(ans), ({'a': 2}, 0))

    def test_no_download_when_offline_or_channel_missing(self):
        for t in ('urlopen error getaddrinfo failed', 'HTTP Error 404: Not Found'):
            self.assertEqual(self.go({'yt-dlp.exe': t}, self.official()), (t, 0))

    def test_new_version_that_fails_or_has_a_wrong_checksum_is_thrown_away(self):
        ans = {'yt-dlp.exe': 'eski hata', y.NEW_NAME: 'yeni hata'}
        self.assertEqual(self.go(ans, self.official())[0], 'eski hata')
        self.assertFalse(os.path.exists(self.new))
        self.assertEqual(self.go(ans, self.official())[1], 0)   # ayni gun yeniden denenmez
        os.remove(os.path.join(self.tmp.name, y.MARK))
        self.assertEqual(self.go({'yt-dlp.exe': 'eski hata', y.NEW_NAME: {'a': 1}}, self.official('0' * 64))[0], 'eski hata')
        self.assertFalse(os.path.exists(self.new))

    def test_earlier_download_survives_a_failed_renewal(self):
        def put():
            with open(self.new, 'wb') as f:
                f.write(b'calisan')
            if os.path.exists(os.path.join(self.tmp.name, y.MARK)):
                os.remove(os.path.join(self.tmp.name, y.MARK))
        ans = {'yt-dlp.exe': 'eski hata', y.NEW_NAME: 'Private video'}
        for files in (None, self.official()):       # internet kesildi / yeni surum de ayni videoyu acamadi
            put()
            self.go(ans, files)
            with open(self.new, 'rb') as f:
                self.assertEqual(f.read(), b'calisan')
            self.assertEqual(sorted(os.listdir(self.tmp.name)), sorted(['yt-dlp.exe', y.NEW_NAME, y.MARK]))

    def test_personal_ytdlp_config_is_ignored(self):
        with mock.patch.object(y, '_call', return_value={}) as c:
            y.run(self.old, ['-J'])
        self.assertEqual(c.call_args[0][1], ['--ignore-config', '-J'])

    def test_channel_page_is_read_when_ytdlp_is_dead(self):
        html = ('<meta property="og:title" content="Kanal &amp; Ben"><meta property="og:image" content="https://yt3.example/a=s900">'
                '"externalId":"UC%s"' % ('a' * 22))
        c = ci.parse_page(html, '@kanal')
        self.assertEqual((c['id'], c['ad'], c['url'], c['kulp']), ('UC' + 'a' * 22, 'Kanal & Ben', 'https://yt3.example/a=s900', '@kanal'))
        self.assertIsNone(ci.parse_page('<html>', '@kanal'))

    def test_missing_program_is_downloaded_into_the_install_folder(self):
        with mock.patch.dict(os.environ, LOCALAPPDATA=self.tmp.name):
            tools = os.path.dirname(y.home())
            os.makedirs(tools)
            files = self.official()
            real, seen = y._call, []

            def call(exe, args, timeout):
                seen.append(exe)
                return {'a': 1} if os.path.exists(exe) else real(exe, args, timeout)
            with mock.patch.object(y, '_call', call), mock.patch.object(y, '_get', lambda url, cap: files[url.rsplit('/', 1)[1]]):
                self.assertEqual(y.run('', []), {'a': 1})
            self.assertEqual(seen, [y.home(), os.path.join(tools, y.NEW_NAME)])


if __name__ == '__main__':
    unittest.main()
