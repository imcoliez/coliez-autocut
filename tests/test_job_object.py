"""Panel ya da python aniden kapaninca baslatilan programlar (sd-cli, llama-server, yt-dlp) geride kalmaz."""
import os
import subprocess
import sys
import tempfile
import time
import unittest

SCRIPTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts')
sys.path.insert(0, SCRIPTS)
import ytdlp_run as y  # noqa: E402

SLEEP = 'import time; time.sleep(40)'
# yt-dlp.exe gibi: kendisi bekler, asil isi ayni borulari tutan alt surec yapar; numarasini dosyaya yazar
NESTED = ('import subprocess, sys; p = subprocess.Popen([sys.executable, "-I", "-c", "%s"]); '
          'open(sys.argv[1], "w").write(str(p.pid)); p.wait()' % SLEEP)
# paint.py gibi: programi baslatir ve bekler
SCRIPT = ('import subprocess, sys; sys.path.insert(0, sys.argv[1]); import job_object; '
          'p = subprocess.Popen([sys.executable, "-I", "-c", sys.argv[2], sys.argv[3]]); job = job_object.kill_with_parent(p); p.wait()')


def alive(pid):
    out = subprocess.run(['tasklist', '/FI', 'PID eq %d' % pid, '/NH'], capture_output=True, stdin=subprocess.DEVNULL).stdout
    return str(pid).encode() in out


def pid_from(path):
    for _ in range(100):
        try:
            with open(path) as f:
                t = f.read()
            if t:
                return int(t)
        except OSError:
            pass
        time.sleep(0.1)
    raise AssertionError('alt surec baslamadi')


@unittest.skipUnless(os.name == 'nt', 'Windows')
class Job(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.pid = os.path.join(tmp.name, 'pid.txt')

    def gone(self, pid):
        for _ in range(50):
            if not alive(pid):
                return True
            time.sleep(0.1)
        subprocess.run(['taskkill', '/F', '/PID', str(pid)], capture_output=True)
        return False

    def script(self, **env):
        p = subprocess.Popen([sys.executable, '-I', '-c', SCRIPT, SCRIPTS, NESTED, self.pid], env=dict(os.environ, **env))
        self.addCleanup(p.wait)
        self.addCleanup(p.kill)
        return p

    def test_timeout_does_not_wait_for_the_inner_process(self):
        t = time.monotonic()
        with self.assertRaises(y.YtdlpError):
            y._call(sys.executable, ['-I', '-c', NESTED, self.pid], 3)
        self.assertLess(time.monotonic() - t, 10)
        self.assertTrue(self.gone(pid_from(self.pid)))

    def test_program_dies_with_a_killed_script(self):
        p = self.script()
        inner = pid_from(self.pid)
        p.kill()
        self.assertTrue(self.gone(inner))

    def test_script_and_program_die_with_the_panel(self):
        panel = subprocess.Popen([sys.executable, '-I', '-c', SLEEP])
        p = self.script(COLIEZ_PANEL_PID=str(panel.pid))
        inner = pid_from(self.pid)
        time.sleep(0.5)
        self.assertIsNone(p.poll())
        panel.kill()
        panel.wait()
        self.assertEqual(p.wait(10), 1)
        self.assertTrue(self.gone(inner))


if __name__ == '__main__':
    unittest.main()
