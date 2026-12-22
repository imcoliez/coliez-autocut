import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'tools'))
import wheel_backup as wb  # noqa: E402


class WheelBackupTest(unittest.TestCase):
    def test_wheel_key_keeps_local_version(self):
        self.assertEqual(wb.wheel_key('torch-2.12.0+rocm7.14.1-cp312-cp312-win_amd64.whl'), ('torch', '2.12.0+rocm7.14.1'))
        self.assertEqual(wb.wheel_key('audio_separator-0.49.1-py3-none-any.whl'), ('audio_separator', '0.49.1'))

    def test_lock_pins_reads_extras_and_markers(self):
        with tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False, encoding='utf-8') as f:
            f.write('torch[device-gfx1102]==2.12.0+rocm7.14.1\nAudio-Separator==0.49.1 ; sys_platform == "win32"\n# yorum\n')
        try:
            self.assertEqual(wb.lock_pins(f.name), [('torch', '2.12.0+rocm7.14.1'), ('audio_separator', '0.49.1')])
        finally:
            os.unlink(f.name)

    def test_split_rejoins_identically(self):
        with tempfile.TemporaryDirectory() as d:
            src = os.path.join(d, 'a.whl')
            data = os.urandom(100003)
            open(src, 'wb').write(data)
            wb.split(src, d, 'a.whl', 3)
            joined = b''.join(open(os.path.join(d, 'a.whl.part%d' % i), 'rb').read() for i in (1, 2, 3))
            self.assertEqual(joined, data)


if __name__ == '__main__':
    unittest.main()
