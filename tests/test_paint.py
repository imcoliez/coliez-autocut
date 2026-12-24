import contextlib
import io
import json
import os
import re
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import paint  # noqa: E402

PNG_END = b'\x00\x00\x00\x00IEND\xaeB`\x82'
PNG = b'\x89PNG\r\n\x1a\n' + b'x' * 40 + PNG_END


def item(i=0, **kw):
    return dict({'ref': f'r{i}.jpg', 'look': 'film', 'seed': i + 1, 'out': f'o{i}.png', 'mask': f'm{i}.png'}, **kw)


def job(n=1, **kw):
    return dict({'game': '', 'w': 1024, 'h': 576, 'items': [item(i) for i in range(n)]}, **kw)


def strings(dgl):
    """Betikteki tirnakli metinler; tirnak disinda kalan kod"""
    pat = r'"(?:[^"\\]|\\.)*"'
    return [json.loads(s) for s in re.findall(pat, dgl)], re.sub(pat, '""', dgl)


def quiet(fn, *a):
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        res = fn(*a)
    return res, [json.loads(x[9:]) for x in out.getvalue().splitlines() if x.startswith('PROGRESS ')]


class CheckTest(unittest.TestCase):
    def test_scene_without_people_never_mentions_a_character(self):
        for look in paint.LOOKS:
            p = paint.prompt(look, True)
            self.assertNotRegex(p, r'character|anatomy|Every person')
            self.assertIn('Nobody and nothing is added', p)
        self.assertIn('Every person keeps', paint.prompt('aksiyon'))

    def test_rejects_empty_and_unsafe_names(self):
        for bad in ({}, {'items': []}, {'items': None}):
            with self.assertRaises(ValueError):
                paint.check(bad)
        for key in ('ref', 'out', 'mask', 'place'):
            for name in ('../x.png', 'a/b.png', 'a\\b.png', 'C:x.png', 'a b.png', 'ş.png', 'x";y'):
                with self.assertRaises(ValueError, msg=f'{key}={name}'):
                    paint.check(job(items=[item(**{key: name})]))
        for key in ('ref', 'out'):
            with self.assertRaises(ValueError):
                paint.check(job(items=[item(**{key: ''})]))

    def test_mask_is_optional_and_seed_is_a_number(self):
        got = paint.check(job(items=[item(mask=None, seed=None), item(1, mask='', seed='7')]))
        self.assertEqual([i['seed'] for i in got['items']], [1, 7])
        with self.assertRaises(ValueError):
            paint.check(job(items=[item(seed='abc')]))

    def test_size_is_bounded_and_a_multiple_of_16(self):
        for w, h in ((1024, 576), (720, 1280), (0, None), (99999, -5), (1000, 333)):
            got = paint.check(job(w=w, h=h))
            for k in ('w', 'h'):
                self.assertEqual(got[k] % 16, 0)
                self.assertTrue(192 <= got[k] <= 1536)
        got = paint.check(job(w=720, h=1280))
        self.assertEqual((got['w'], got['h']), (720, 1280))


class PromptTest(unittest.TestCase):
    def test_works_without_a_game_and_with_unknown_look(self):
        self.assertIn('Turn this video game screenshot', paint.prompt('film'))
        self.assertIn(paint.LOOKS['film'], paint.prompt('film'))
        self.assertIn(paint.LOOKS['kahraman'], paint.prompt('olmayan'))
        self.assertNotIn('{', paint.prompt('gece'))

    def test_game_name_never_reaches_the_picture(self):
        """Ad, modeli bildigi oyuna goturuyordu: ay videosuna orta cag adamlari cizildi."""
        code = paint.script(paint.check(job(game='Mount & Blade: Warband')), 'work/k1')
        self.assertNotIn('Warband', code)

    def test_empty_scene_keeps_its_own_light(self):
        p = paint.prompt('film', True)
        self.assertIn(paint.SCENE_LIGHT, p)
        self.assertNotIn('golden', p)

    def test_waits_for_the_text_model_to_leave_the_card(self):
        used = iter([7000, 7000, 2500, 2500])
        with mock.patch.object(paint.vram, 'devices', lambda x: [(8192, 8000)]), mock.patch.object(paint.vram, 'used_mib', lambda: next(used)), mock.patch.object(paint.time, 'sleep', lambda s: None):
            self.assertGreater(paint.budget('llama', True), 4)

    def test_wish(self):
        for empty in (None, '', '   ', '\n\t', '{}"[]'):
            self.assertIsNone(paint.wish_prompt(empty))
        self.assertIn('Edit this picture: Add smoke. Everything', paint.wish_prompt(' Add\n smoke '))
        self.assertIn('Make it night! Everything', paint.wish_prompt('Make it night!'))
        self.assertLessEqual(len(paint.wish_prompt('a' * 5000)), len(paint.WISH) + paint.WISH_MAX + 1)
        self.assertNotRegex(paint.wish_prompt('a {wish} "b" \\ $x `y` [z]'), r'[{}"\\$`\[\]]')

    def test_ref_size(self):
        self.assertEqual(paint.ref_size(1024, 576), (640, 352))
        self.assertEqual(paint.ref_size(720, 1280), (352, 640))
        self.assertEqual(paint.ref_size(1024, 576, 512), (512, 288))
        self.assertEqual(paint.ref_size(10000, 10), (640, 16))


class ScriptTest(unittest.TestCase):
    def test_same_recipe_is_read_once(self):
        j = paint.check(job(4))
        j['items'][2]['look'] = 'gece'
        texts, code = strings(paint.script(j, 'work/k1'))
        self.assertEqual(sum(t.startswith('Turn this') for t in texts), 2)
        self.assertEqual(re.findall(r'\[refs\[(\d)\]\], conds\[(\d)\]', code), [('0', '0'), ('1', '0'), ('2', '1'), ('3', '0')])

    def test_without_mask_no_mask_is_painted(self):
        dgl = paint.script(paint.check(job(items=[item(), item(1, mask='')])), 'work/k1')
        self.assertIn('work/k1/m0.png', dgl)
        self.assertNotIn('m1 =', dgl)

    def test_wish_and_game_cannot_leave_their_string(self):
        evil = 'x"}\n] } fn main() { image::save("C:/a", p0) } \\" ${a} {b} \\'
        plain = strings(paint.script(paint.check(job(items=[item(wish='Add smoke'), item(1)])), 'work/k1'))
        texts, code = strings(paint.script(paint.check(job(game=evil, items=[item(wish=evil), item(1)])), 'work/k1'))
        self.assertEqual(code, plain[1])
        self.assertEqual(len(texts), len(plain[0]))
        for t in texts:
            self.assertNotRegex(t, r'[{}"\\\n$]')

    def test_whole_place_is_a_second_picture(self):
        texts, code = strings(paint.script(paint.check(job(items=[item(), item(1, place='s1.jpg')])), 'work/k1'))
        self.assertIn('[refs[0]], conds[0]', code)
        self.assertIn('[refs[1], places[0]], conds[1]', code)
        self.assertIn('work/k1/s1.jpg', texts)
        self.assertEqual(sum(paint.PLACE in t for t in texts), 1)
        self.assertNotIn('places', paint.script(paint.check(job()), 'work/k1'))

    def test_find_uses_its_own_recipe_and_no_mask(self):
        dgl = paint.script(paint.check(job(w=384, h=224, items=[item(find=True, mask='')])), 'work/k1')
        self.assertIn(paint.FIND, strings(dgl)[0])
        self.assertNotIn('green =', dgl)

    def test_wish_wins_over_look(self):
        texts, _ = strings(paint.script(paint.check(job(items=[item(wish='Add a dragon')])), 'work/k1'))
        self.assertTrue(any(t.startswith('Edit this picture: Add a dragon.') for t in texts))
        self.assertFalse(any(t.startswith('Turn this') for t in texts))


class FakeProc:
    """sd-cli yerine: betikteki resimlerden `limit` tanesini yazar ve kapanir"""
    calls = []
    limits = []
    write_mask = True

    def __init__(self, cmd, cwd=None, **kw):
        type(self).calls.append(cmd)
        with open(os.path.join(cwd, cmd[cmd.index('--script') + 1]), encoding='utf-8') as f:
            outs = re.findall(r'image::save\("([^"]+)"', f.read())
        n = self.limits.pop(0)
        for name in [o for o in outs if '/o' in o][:n] + ([o for o in outs if '/m' in o][:n] if self.write_mask else []):
            with open(os.path.join(cwd, name), 'wb') as f:
                f.write(PNG)
        self.stdout = io.BytesIO(b'out of memory\n')

    def poll(self):
        return 0

    def wait(self, timeout=None):
        return 0

    def kill(self):
        pass


class RunTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = tmp.name
        os.makedirs(os.path.join(self.root, 'work', 'k1'))
        FakeProc.calls, FakeProc.limits, FakeProc.write_mask = [], [], True

    def install(self):
        for f in [paint.EXE, *paint.MODELS.values()]:
            p = os.path.join(self.root, f)
            os.makedirs(os.path.dirname(p), exist_ok=True)
            open(p, 'wb').close()

    def go(self, n, limits):
        self.install()
        FakeProc.limits = list(limits)
        with mock.patch.object(paint.job_object, 'start', lambda *a, **k: (FakeProc(*a, **k), None)), mock.patch.object(paint, 'budget', return_value=6.0):
            return quiet(paint.run, self.root, 'work/k1', paint.check(job(n)), '')

    def memory(self):
        return [float(c[c.index('--max-vram') + 1]) for c in FakeProc.calls]

    def main(self, data, work='work/k1'):
        inp = os.path.join(self.root, 'is.json')
        with open(inp, 'w', encoding='utf-8') as f:
            f.write(data if isinstance(data, str) else json.dumps(data))
        return quiet(paint.main, ['--root', self.root, '--work', work, '--input', inp])

    def test_finished_needs_the_last_png_block(self):
        p = os.path.join(self.root, 'a.png')
        self.assertFalse(paint.finished(p))
        for data, want in ((b'', False), (b'abc', False), (PNG[:-6], False), (PNG, True)):
            with open(p, 'wb') as f:
                f.write(data)
            self.assertEqual(paint.finished(p), want)

    def test_all_in_one_go(self):
        n, ev = self.go(3, [3])
        self.assertEqual((n, len(FakeProc.calls)), (3, 1))
        self.assertEqual([(e['sira'], e.get('dosya')) for e in ev], [(0, None), (1, 'o0.png'), (2, 'o1.png'), (3, 'o2.png')])

    def test_partial_success_continues_with_less_memory(self):
        n, ev = self.go(5, [2, 0, 3])
        self.assertEqual(n, 5)
        self.assertEqual(self.memory(), [6.0, 3.6, 2.2])
        self.assertEqual([e['dosya'] for e in ev[1:]], [f'o{i}.png' for i in range(5)])
        self.assertEqual([e['sira'] for e in ev], list(range(6)))
        self.assertTrue(all(e['toplam'] == 5 for e in ev))

    def test_gives_back_what_was_painted(self):
        self.assertEqual(self.go(4, [1, 0, 0])[0], 1)

    def test_a_picture_without_its_mask_is_still_used(self):
        FakeProc.write_mask = False
        n, ev = self.go(2, [2, 2, 2])
        self.assertEqual(n, 2)
        self.assertEqual([(e['dosya'], e['maske']) for e in ev[1:]], [('o0.png', ''), ('o1.png', '')])

    def test_wrong_types_are_reported(self):
        for bad in ([1], {'items': [1]}, {'items': 5}, {'items': [item(ref=5, out='..')]}, {'items': [item(out='a.png\n')]}):
            with self.assertRaises(ValueError):
                paint.check(bad)

    def test_nothing_painted_is_an_error(self):
        with self.assertRaises(RuntimeError):
            self.go(2, [0, 0, 0])
        self.assertEqual(len(FakeProc.calls), 3)

    def test_a_stuck_program_is_killed(self):
        self.install()
        killed = []

        class Stuck(FakeProc):
            def poll(self):
                return None

            def wait(self, timeout=None):
                if timeout is not None:
                    raise paint.subprocess.TimeoutExpired('sd', timeout)

            def kill(self):
                killed.append(1)
        FakeProc.limits = [1]
        with mock.patch.object(paint.job_object, 'start', lambda *a, **k: (Stuck(*a, **k), None)), mock.patch.object(paint, 'NEXT_WAIT', 0.05), mock.patch.object(paint, 'FIRST_WAIT', 0.05):
            (done, tail), _ = quiet(paint.paint, self.root, 'work/k1', paint.check(job(2)), 3.0, 2, 0)
        self.assertEqual((done, killed), (1, [1]))
        self.assertIn('zaman asimi', tail)

    def test_missing_program_is_reported(self):
        with self.assertRaises(RuntimeError):
            quiet(paint.run, self.root, 'work/k1', paint.check(job()), '')
        code, ev = self.main(job())
        self.assertEqual((code, ev[-1]['asama']), (1, 'hata'))
        self.assertIn('kurulu değil', ev[-1]['mesaj'])

    def test_main_rejects_bad_input_without_crashing(self):
        for data in ('{bozuk', {'items': []}, job(items=[item(out='../x.png')])):
            code, ev = self.main(data)
            self.assertEqual((code, ev[-1]['asama']), (1, 'hata'))
        for work in ('../x', 'work/../..', '/x', 'C:/x', 'work//x', ''):
            code, ev = self.main(job(), work)
            self.assertEqual((code, ev[-1]['mesaj']), (1, 'geçersiz klasör'), work)

    def test_main_success(self):
        self.install()
        FakeProc.limits = [2]
        with mock.patch.object(paint.job_object, 'start', lambda *a, **k: (FakeProc(*a, **k), None)):
            code, ev = self.main(job(2))
        self.assertEqual((code, ev[-1]), (0, {'asama': 'tamam', 'cizilen': 2}))


if __name__ == '__main__':
    unittest.main()
