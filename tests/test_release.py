"""python -X utf8 -I tests/test_release.py : test kalirsa surum paketi uretilmez (gercek paket / anahtar kullanilmaz)"""
import contextlib
import importlib.util
import io
import os
import sys
import tempfile
import time
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('release', os.path.join(HERE, '..', 'tools', 'release.py'))
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)
NODE = R.find_node()


class Gate(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix='sürüm denemesi ')
        self.addCleanup(tmp.cleanup)
        self.root = tmp.name
        self.write('dist/eski.zip', 'eski')
        self.signer = mock.Mock(side_effect=RuntimeError('anahtara gelindi'))
        for name, value in (('ROOT', self.root), ('DIST', os.path.join(self.root, 'dist')), ('version', lambda: '1.0'), ('load_signer', self.signer)):
            p = mock.patch.object(R, name, value)
            p.start()
            self.addCleanup(p.stop)

    def write(self, rel, text):
        p = os.path.join(self.root, rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, 'w', encoding='utf-8') as f:
            f.write(text)

    def suite(self, js=True, py=True):
        self.write('tests/a.test.js', "require('node:test')('js deneme', () => { if (%s) throw new Error('x'); });" % ('false' if js else 'true'))
        self.write('tests/test_iyi.py', 'import sys\nassert sys.stdin.read() == ""\n')
        self.write('tests/test_b.py', 'assert %s, "bozuk"\n' % py)

    def stopped(self):
        """Durma mesaji; dist/ ve imza anahtarina dokunulmamis olmali."""
        with mock.patch.object(sys, 'argv', ['release.py']), contextlib.redirect_stdout(io.StringIO()), self.assertRaises(SystemExit) as e:
            R.main()
        self.assertEqual(os.listdir(os.path.join(self.root, 'dist')), ['eski.zip'])
        self.signer.assert_not_called()
        return str(e.exception)

    @unittest.skipUnless(NODE, 'node yok')
    def test_failing_tests_stop_the_package_and_are_named(self):
        self.suite(js=False, py=False)
        msg = self.stopped()
        self.assertIn('js deneme', msg)
        self.assertIn('test_b.py', msg)
        self.assertNotIn('test_iyi.py', msg)

    @unittest.skipUnless(NODE, 'node yok')
    def test_one_failing_side_is_enough(self):
        self.suite(js=False)
        self.assertIn('js deneme', self.stopped())
        self.suite(py=False)
        self.assertIn('test_b.py', self.stopped())

    @unittest.skipUnless(NODE, 'node yok')
    def test_packaging_continues_only_when_everything_passes(self):
        self.suite()
        with mock.patch.object(sys, 'argv', ['release.py']), contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(RuntimeError, 'anahtara gelindi'):
            R.main()

    @unittest.skipUnless(NODE, 'node yok')
    def test_hanging_tests_are_stopped_and_named(self):
        self.suite()
        self.write('tests/test_b.py', "import subprocess, sys, time\nsubprocess.Popen([sys.executable, '-c', 'import time; time.sleep(20)'])\ntime.sleep(20)\n")
        self.write('tests/a.test.js', "require('node:test')('js takildi', () => new Promise(() => setInterval(() => {}, 1000)));")
        with mock.patch.object(R, 'TEST_TIMEOUT', 6), mock.patch.object(R, 'JS_TIMEOUT_MS', 1500):
            t = time.time()
            msg = self.stopped()
        self.assertLess(time.time() - t, 15)
        self.assertIn('js takildi', msg)
        self.assertIn('test_b.py: sure doldu', msg)

    def test_missing_node_or_missing_tests_stop_too(self):
        self.suite()
        with mock.patch.object(R, 'find_node', return_value=None):
            self.assertIn('node bulunamadi', self.stopped())
        with mock.patch.dict(os.environ, NODE=os.path.join(self.root, 'yok.exe')):
            self.assertIn('node bulunamadi', self.stopped())
        for f in os.listdir(os.path.join(self.root, 'tests')):
            os.remove(os.path.join(self.root, 'tests', f))
        with mock.patch.object(R, 'find_node', return_value=sys.executable):
            self.assertIn('test bulunamadi', self.stopped())


if __name__ == '__main__':
    unittest.main()
