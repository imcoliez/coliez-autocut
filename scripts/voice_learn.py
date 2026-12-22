"""Sesimi ogren: kanal linkinden (ya da kendi yerel kayitlarindan) kullanicinin kendi ses profiline kadar her sey, tek komut.

  python voice_learn.py (--channel <kanal_linki> | --files <json yol listesi>) --work <klasor> --profile <ses_profili>
         --py-main <python> --py-gpu <python> --ffmpeg <ffmpeg> --ytdlp <yt-dlp> --base <model> --trainer <egitici>

Adimlar (her biri bitince learn_state.json'a yazilir; yarim kalirsa kaldigi yerden surer):
  1 liste   : kanalin uzun videolari (en yeniden eskiye), hedef ses suresine kadar
  2 indir   : yalnizca ses (yt-dlp, node JS cozucu ile hizli)
  (--files ile 1-2 yerine tek adim: 'dosya' = secilen kayitlarin kontrolu; ses 3. adimda dogrudan dosyadan cikarilir)
  3 yazi    : faster-whisper ile kelime zamanli yaziya dokme
  4 veri    : voice_dataset (ana konusmaci, net + sakin cumleler)
  5 egitim  : voice_train (LoRA, en iyi adim)
  6 profil  : profile.json (referans sesler, merkez, LoRA)
Ilerleme: stdout'a "PROGRESS {json}".
"""
import argparse
import glob
import hashlib
import json
import os
import re
import subprocess
import sys
import urllib.parse
try:
    sys.stdout.reconfigure(encoding='utf-8'); sys.stderr.reconfigure(encoding='utf-8')
except Exception:
    pass

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

MIN_VIDEO_SEC = 600          # 10 dk alti (Shorts, kisa klipler) alinmaz
TARGET_AUDIO_SEC = 4 * 3600  # ham ses hedefi: ~4 saat (temiz veri ~1.5-2.5 saat cikar)
MAX_VIDEOS = 20
REF_CLIPS = 3
HERE = os.path.dirname(os.path.abspath(__file__))
STEPS = ['liste', 'indir', 'yazi', 'veri', 'egitim', 'profil']
FILE_STEPS = ['dosya', 'yazi', 'veri', 'egitim', 'profil']   # yerel kayitlar: indirme yok, sonrasi ortak
MEDIA_EXTS = ('mp4', 'mkv', 'mov', 'avi', 'flv', 'ts', 'm4a', 'mp3', 'wav', 'flac', 'ogg', 'webm')
# Net konusma esikleri (kanal ve yerel kayit ayni): bunun altinda ses ogrenilemez; ONERILEN iyi sonuc icin.
MIN_CLEAN_SEC = 15 * 60
GOOD_CLEAN_SEC = 60 * 60
MIN_FILES_SEC = 20 * 60       # yerel kayitlarin toplami: 15 dk net konusma cikabilmesi icin en az 20 dk kayit
# Videoda YouTube'un otomatik dublaj ses kanallari (ornek: Ingilizce yapay ses) olabilir: her zaman kisinin KENDI
# sesi olan orijinal Turkce kanal indirilir (dublajla egitim sesi bozar). Yoksa herhangi bir Turkce kanal, en son varsayilan.
AUDIO_FORMAT = 'ba[language^=tr][format_note*=original]/ba[format_note*=original]/ba[language^=tr]/ba'


def progress(**kw):
    print('PROGRESS ' + json.dumps(kw, ensure_ascii=False), flush=True)


def run(cmd, **kw):
    r = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8', errors='replace', **kw)
    if r.returncode != 0:
        raise RuntimeError('%s\n%s' % (' '.join(map(str, cmd[:3])), (r.stderr or r.stdout)[-1500:]))
    return r.stdout


YT_HOSTS = ('youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be')
HANDLE_RE = re.compile(r'@?[\w.\-]{3,}')
# YouTube video kimligi (glob / dosya yolu / silmede kullanilmadan once dogrulanir); yerel kayit kimligi file_id()
YT_ID_RE = re.compile(r'[\w-]{11}', re.ASCII)
LOCAL_ID_RE = re.compile(r'yerel_[0-9a-f]{10}')


def valid_vid(vid):
    return bool(YT_ID_RE.fullmatch(vid or '') or LOCAL_ID_RE.fullmatch(vid or ''))


def safe_channel(ch):
    """js/studio-core.js normalizeChannel ile ayni: link yalnizca https + YouTube alan adi, parcalardan yeniden kurulur."""
    t = (ch or '').strip()
    if not t:
        return ''
    if re.match(r'[a-z][a-z0-9+.-]*:', t, re.I):
        try:
            u = urllib.parse.urlsplit(t)
            port = u.port
        except ValueError:
            return ''
        host = (u.hostname or '').lower()
        if u.scheme.lower() != 'https' or u.username or u.password or port or host not in YT_HOSTS:
            return ''
        return 'https://' + host + u.path + ('?' + u.query if u.query else '')
    if HANDLE_RE.fullmatch(t):
        return t if t.startswith('@') else '@' + t
    return ''


def videos_url(channel):
    c = safe_channel(channel).rstrip('/')
    if not c:
        raise RuntimeError('Geçersiz kanal: yalnızca @kulp ya da https YouTube linki kabul edilir.')
    if 'watch?v=' in c or 'youtu.be/' in c:
        return c
    if not c.startswith('https://'):
        c = 'https://www.youtube.com/' + c
    return c if c.endswith('/videos') else c + '/videos'


def pick_videos(entries, target=TARGET_AUDIO_SEC, limit=MAX_VIDEOS, min_sec=MIN_VIDEO_SEC):
    """entries: [(id, sure)] en yeniden eskiye. Uzun videolari hedef sureye kadar secer."""
    out, total = [], 0
    for vid, dur in entries:
        if dur and dur >= min_sec:
            out.append(vid)
            total += dur
            if total >= target or len(out) >= limit:
                break
    return out


def minutes(sec):
    return int(round(sec / 60.0))


def too_short_message(clean_sec, local):
    """Net konusma yetmediginde kullaniciya ne kadar gerektigini soyleyen hata."""
    where = 'Seçtiğin kayıtlarda' if local else 'Kanalın videolarında'
    more = ('Daha uzun ya da daha fazla kayıt seç (sadece senin konuştuğun, müziksiz kayıtlar en iyisi).' if local
            else 'Kanalında daha fazla uzun video olunca tekrar dene ya da "Kendi kayıtlarımdan öğren" ile bilgisayarındaki kayıtlarını seç.')
    return ('%s yalnızca ~%d dakika net konuşman bulundu. Sesini öğrenmek için en az %d dakika net konuşma gerekli, '
            'iyi sonuç için ~%d dakika ve üzeri. %s' % (where, minutes(clean_sec), minutes(MIN_CLEAN_SEC),
                                                        minutes(GOOD_CLEAN_SEC), more))


def parse_files(value):
    """--files: JSON yol listesi (ya da o listeyi iceren .json dosyasinin yolu). Temiz, tekrarsiz mutlak yollar doner."""
    text = value.strip()
    if not text.startswith('[') and os.path.isfile(text):
        with open(text, encoding='utf-8-sig') as fh:
            text = fh.read()
    try:
        items = json.loads(text)
    except ValueError:
        raise RuntimeError('Kayıt listesi okunamadı (--files bir JSON yol listesi olmalı).')
    if not isinstance(items, list) or not all(isinstance(x, str) for x in items):
        raise RuntimeError('Kayıt listesi okunamadı (--files bir JSON yol listesi olmalı).')
    out, seen, missing, bad = [], set(), [], []
    for raw in items:
        p = raw.strip()
        if not p:
            continue
        p = os.path.abspath(p)
        key = os.path.normcase(p)
        if key in seen:
            continue
        seen.add(key)
        if not os.path.isfile(p):
            missing.append(p)
        elif os.path.splitext(p)[1].lower().lstrip('.') not in MEDIA_EXTS:
            bad.append(p)
        else:
            out.append(p)
    if missing:
        raise RuntimeError('Şu kayıtlar bulunamadı: ' + ', '.join(os.path.basename(x) for x in missing))
    if bad:
        raise RuntimeError('Şu dosyalar video/ses kaydı değil: ' + ', '.join(os.path.basename(x) for x in bad)
                           + ' (desteklenen: ' + ', '.join(MEDIA_EXTS) + ')')
    if not out:
        raise RuntimeError('Hiç kayıt seçilmedi.')
    return out


def file_id(path):
    """Yerel kayit icin kisa ASCII kimlik (Turkce/Unicode adlar klasor/kimlik sorunu cikarmasin).
    Yol + boyut + degisme zamani: ayni dosya tekrar secilirse yazi dokumu yeniden kullanilir."""
    st = os.stat(path)
    key = '%s|%d|%d' % (os.path.normcase(os.path.abspath(path)), st.st_size, int(st.st_mtime))
    return 'yerel_' + hashlib.sha1(key.encode('utf-8')).hexdigest()[:10]


_DUR = re.compile(r'Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)')


def parse_probe(text):
    """ffmpeg -i ciktisindan (sure_sn, ses_var_mi)."""
    m = _DUR.search(text or '')
    dur = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)) if m else 0.0
    return dur, bool(re.search(r'Stream #\S+.*?: Audio:', text or ''))


def probe(ffmpeg, path):
    # cikis dosyasi yok: ffmpeg bilgiyi stderr'e yazip 1 ile doner (beklenen)
    r = subprocess.run([ffmpeg, '-hide_banner', '-i', path], capture_output=True, text=True, encoding='utf-8',
                       errors='replace')
    return parse_probe(r.stderr)


def extract_cmds(ffmpeg, src, wav, w16):
    """Kanal ve yerel kayit icin ortak: mono 24 kHz (egitim) + mono 16 kHz (yazi) ses; video akisi atlanir."""
    base = [ffmpeg, '-y', '-loglevel', 'error', '-i', src, '-vn', '-ac', '1']
    return [base + ['-ar', '24000', wav], base + ['-ar', '16000', w16]]


class Learn:
    def __init__(self, a):
        self.a = a
        self.local = bool(getattr(a, 'files', None))
        self.steps = FILE_STEPS if self.local else STEPS
        self.state_path = os.path.join(a.work, 'learn_state.json')
        self.state = json.load(open(self.state_path, encoding='utf-8')) if os.path.exists(self.state_path) else {}
        for d in ('raw', 'wav', 'tr'):
            os.makedirs(os.path.join(a.work, d), exist_ok=True)
        self.check_source()

    def source_key(self):
        if self.local:
            return 'dosya:' + ','.join(sorted(file_id(p) for p in self.a.files))
        return 'kanal:' + self.a.channel

    def check_source(self):
        """Kaynak (kanal / kayit listesi) degistiyse bastan baslanir; eski kaynagin dokumleri veriye karismaz."""
        key = self.source_key()
        old = self.state.get('kaynak')
        if old is None and not self.local and 'biten' in self.state:
            old = key   # eski surumden kalan kanal calismasi: kaldigi yerden surer
        if old == key:
            return
        self.state = {'kaynak': key}
        self.save()

    def prune(self, keep):
        """Veri adimi tr/ + wav/ icindeki her seyi okur: bu kaynaga ait olmayanlar silinir."""
        keep = set(v for v in keep if valid_vid(v))
        for d, ext in (('tr', '.json'), ('wav', '.wav')):
            for f in glob.glob(os.path.join(self.a.work, d, '*' + ext)):
                vid = os.path.basename(f)[:-len(ext)]
                if vid.endswith('.16k'):
                    vid = vid[:-4]
                if vid not in keep:
                    os.remove(f)

    def source(self, vid):
        if self.local:
            return self.state.get('dosyalar', {}).get(vid)
        if not valid_vid(vid):
            return None
        return (glob.glob(os.path.join(self.a.work, 'raw', vid + '.*')) or [None])[0]

    def save(self):
        json.dump(self.state, open(self.state_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

    def done(self, step):
        return step in self.state.get('biten', [])

    def mark(self, step):
        self.state.setdefault('biten', []).append(step)
        self.save()

    def yt(self, *args):
        # kurulumun getirdigi tasinabilir node (yoksa sistemdeki node)
        js = 'node:' + self.a.node if getattr(self.a, 'node', '') and os.path.exists(self.a.node) else 'node'
        return run([self.a.ytdlp, '--js-runtimes', js, '--no-warnings', *args])

    def step_liste(self):
        out = self.yt('--flat-playlist', '--print', '%(id)s\t%(duration)s', videos_url(self.a.channel))
        entries = []
        for line in out.splitlines():
            vid, _, dur = line.partition('\t')
            vid = vid.strip()
            if not YT_ID_RE.fullmatch(vid):
                continue  # beklenmeyen cikti: dosya yolu / glob / silmede kullanilmaz
            entries.append((vid, float(dur) if dur.replace('.', '', 1).isdigit() else 0))
        vids = pick_videos(entries)
        if not vids:
            raise RuntimeError('Kanalda 10 dakikadan uzun video bulunamadi.')
        self.state['videolar'] = vids
        self.prune(vids)

    def step_dosya(self):
        """Yerel kayitlar: sure ve ses akisi kontrolu, kanal yoluyla ayni hedef sure / adet siniri."""
        entries, paths, silent = [], {}, []
        for i, p in enumerate(self.a.files):
            progress(asama='dosya', sira=i + 1, toplam=len(self.a.files))
            dur, has_audio = probe(self.a.ffmpeg, p)
            if not has_audio or dur <= 0:
                silent.append(os.path.basename(p))
                continue
            vid = file_id(p)
            paths[vid] = p
            entries.append((vid, dur))
        if silent and not entries:
            raise RuntimeError('Seçtiğin kayıtlarda ses bulunamadı: ' + ', '.join(silent))
        vids = pick_videos(entries, min_sec=1)
        total = sum(d for v, d in entries if v in vids)
        if total < MIN_FILES_SEC:
            raise RuntimeError('Seçtiğin kayıtların toplamı ~%d dakika; en az %d dakikalık kayıt gerekli (içinden en az %d '
                               'dakika net konuşman çıkmalı, iyi sonuç için 1-2 saatlik kayıt seç).'
                               % (minutes(total), minutes(MIN_FILES_SEC), minutes(MIN_CLEAN_SEC)))
        if silent:
            print('sessiz kayitlar atlandi: ' + ', '.join(silent), flush=True)
        self.state['videolar'] = vids
        self.state['dosyalar'] = {v: paths[v] for v in vids}
        self.prune(vids)

    def step_indir(self):
        vids = self.state['videolar']
        for i, vid in enumerate(vids):
            progress(asama='indir', sira=i + 1, toplam=len(vids))
            if not valid_vid(vid):
                continue
            if glob.glob(os.path.join(self.a.work, 'raw', vid + '.*')):
                continue
            out = os.path.join(self.a.work, 'raw', '%(id)s.%(ext)s')
            try:
                self.yt('-f', AUDIO_FORMAT, '-o', out, '--', vid)
            except RuntimeError:
                self.yt('-f', AUDIO_FORMAT, '--extractor-args', 'youtube:player_client=default,web_safari', '-o', out, '--', vid)

    def step_yazi(self):
        vids = self.state['videolar']
        for i, vid in enumerate(vids):
            progress(asama='yazi', sira=i + 1, toplam=len(vids))
            if not valid_vid(vid):
                continue
            tr = os.path.join(self.a.work, 'tr', vid + '.json')
            if os.path.exists(tr):
                continue
            src = self.source(vid)
            if not src or not os.path.exists(src):
                continue
            wav = os.path.join(self.a.work, 'wav', vid + '.wav')
            w16 = os.path.join(self.a.work, 'wav', vid + '.16k.wav')
            for cmd in extract_cmds(self.a.ffmpeg, src, wav, w16):
                run(cmd)
            try:
                run([self.a.py_main, '-I', os.path.join(HERE, 'fw_transcribe.py'), 'full', w16, tr + '.tmp',
                     'large-v3-turbo', 'tr'])
                os.replace(tr + '.tmp', tr)
            finally:
                if os.path.exists(w16):
                    os.remove(w16)

    def step_veri(self):
        progress(asama='veri')
        try:
            run([self.a.py_gpu, '-I', os.path.join(HERE, 'voice_dataset.py'), '--work', self.a.work,
                 '--ecapa', self.a.ecapa])
        except RuntimeError as e:
            if 'Kullanilabilir konusma bulunamadi' in str(e):
                raise RuntimeError(too_short_message(0, self.local))
            raise
        rep = os.path.join(self.a.work, 'veri_rapor.json')
        clean = json.load(open(rep, encoding='utf-8')).get('saat', 0) * 3600 if os.path.exists(rep) else 0
        if clean < MIN_CLEAN_SEC:
            raise RuntimeError(too_short_message(clean, self.local))

    def step_egitim(self):
        cmd = [self.a.py_gpu, '-I', os.path.join(HERE, 'voice_train.py'), '--work', self.a.work, '--base',
               self.a.base, '--trainer', self.a.trainer, '--out', os.path.join(self.a.profile, 'lora')]
        p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf-8',
                             errors='replace')
        tail = []
        for line in p.stdout:
            if line.startswith('PROGRESS'):
                print(line.rstrip(), flush=True)
            tail = (tail + [line])[-30:]
        if p.wait() != 0:
            raise RuntimeError('Egitim basarisiz:\n' + ''.join(tail))

    def step_profil(self):
        import shutil
        prof, work = self.a.profile, self.a.work
        os.makedirs(prof, exist_ok=True)
        shutil.copy2(os.path.join(work, 'centroid.npy'), os.path.join(prof, 'centroid.npy'))
        rows = [json.loads(x) for x in open(os.path.join(work, 'train.jsonl'), encoding='utf-8')]
        refs = build_reference(rows, prof, self.a.ffmpeg)
        refs['tone'] = real_tone(rows)
        refs['esik'] = real_limits(rows, self.a.ecapa)
        f0 = calm_pitch(rows)
        if f0:
            refs['f0_sakin'] = f0
        write_style(work, os.path.join(prof, 'uslup.txt'))
        old = {}
        pj = os.path.join(prof, 'profile.json')
        if os.path.exists(pj):
            old = json.load(open(pj, encoding='utf-8'))
        old.update(base_model=self.a.base, lora='lora', centroid='centroid.npy', ecapa_cache=self.a.ecapa,
                   channel=self.a.channel or '', yerel_kayit=len(self.state.get('videolar', [])) if self.local else 0,
                   kaynak=os.path.abspath(work), **refs)
        old.setdefault('lexicon', {})
        old.setdefault('name_sounds', {})
        old.setdefault('target_rate', 15.0)
        json.dump(old, open(pj, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

    def go(self):
        for i, step in enumerate(self.steps):
            if self.done(step):
                continue
            progress(asama='adim', adim=step, sira=i + 1, toplam=len(self.steps))
            getattr(self, 'step_' + step)()
            self.mark(step)
        progress(asama='tamam')


TONE_CLIPS = 200
CALM_PITCH_Q = 0.25   # kisinin kendi cumlelerinin alt ceyregi: sakin anlatim perdesi (oyun heyecani haric)


def calm_pitch(rows):
    """Anlatimin sabitlenecegi perde (Hz): kisinin gercek cumlelerinin perde ortancalarinin alt ceyregi."""
    import numpy as np
    import soundfile as sf
    import torch
    import torchaudio
    fs = []
    for r in rows[:TONE_CLIPS]:
        try:
            x, sr = sf.read(r['audio'], dtype='float32')
        except Exception:
            continue
        if x.ndim > 1:
            x = x.mean(1)
        y = torchaudio.functional.resample(torch.from_numpy(x), sr, 16000)
        f = torchaudio.functional.detect_pitch_frequency(y, 16000).numpy()
        f = f[(f > 70) & (f < 400)]
        if len(f) > 5:
            fs.append(float(np.median(f)))
    if len(fs) < 10:
        return None
    fs.sort()
    return round(fs[int(len(fs) * CALM_PITCH_Q)], 1)
STYLE_LINES = 40


def write_style(work, out):
    """Hikaye yazari icin kisinin kendi konusma usulu: videolarindan net, orta uzunlukta gercek cumleler."""
    import random
    lines = []
    for f in sorted(glob.glob(os.path.join(work, 'tr', '*.json'))):
        for s in json.load(open(f, encoding='utf-8')).get('segs', []):
            ws = s.get('words') or []
            if 5 <= len(ws) <= 14 and min(w.get('p', 0) for w in ws) > 0.7:
                lines.append(s['t'].strip())
    random.Random(7).shuffle(lines)
    with open(out, 'w', encoding='utf-8') as fh:
        fh.write('\n'.join(lines[:STYLE_LINES]))


def real_tone(rows):
    """Kisinin gercek kayitlarinin ortalama tini profili (klon buna yaklastirilir)."""
    import soundfile as sf
    import voice_audio as va
    profs = []
    for r in rows[:TONE_CLIPS]:
        y, sr = sf.read(r['audio'], dtype='float32')
        profs.append(va.band_profile(y if y.ndim == 1 else y.mean(1), sr))
    return va.mean_profile(profs) if profs else None


LIMIT_CLIPS = 60


def real_limits(rows, ecapa):
    """Kisinin kendi cumleleri arasindaki dogal ses rengi / ton / perde farki -> secim esikleri."""
    import random
    import numpy as np
    import soundfile as sf
    import torch
    import torchaudio
    import voice_audio as va
    import voice_select as vs
    from speechbrain.inference.speaker import EncoderClassifier
    enc = EncoderClassifier.from_hparams(source=ecapa, savedir=ecapa, run_opts={'device': 'cpu'})
    pick = list(rows)
    random.Random(1).shuffle(pick)
    out = []
    for r in pick[:LIMIT_CLIPS]:
        y, sr = sf.read(r['audio'], dtype='float32')
        y = y if y.ndim == 1 else y.mean(1)
        y16 = torchaudio.functional.resample(torch.from_numpy(y), sr, 16000)
        e = enc.encode_batch(y16[None]).squeeze().numpy()
        f0 = torchaudio.functional.detect_pitch_frequency(y16, 16000).numpy()
        f0 = f0[(f0 > 70) & (f0 < 400)]
        if len(f0) > 5:
            out.append(dict(emb=list(map(float, e / np.linalg.norm(e))), tone=va.band_profile(y, sr), f0=float(np.median(f0)),
                            contour=va.contour(y16.numpy())))
    return vs.calibrate(out)


def build_reference(rows, prof, ffmpeg):
    """En dengeli 3 temiz cumle -> ref.wav (ses rengi); en uzun sakin cumle -> sakin.wav (anlatim tonu)."""
    import numpy as np
    import soundfile as sf
    rows = sorted(rows, key=lambda r: -len(r['text']))[:max(REF_CLIPS * 10, 30)]
    pick = rows[:REF_CLIPS]
    ys, sr = [], 24000
    for r in pick:
        y, sr = sf.read(r['audio'], dtype='float32')
        ys += [y, np.zeros(int(0.4 * sr), np.float32)]
    sf.write(os.path.join(prof, 'ref.wav'), np.concatenate(ys[:-1]), sr)
    calm = pick[0]
    y, sr = sf.read(calm['audio'], dtype='float32')
    sf.write(os.path.join(prof, 'sakin.wav'), y, sr)
    text = calm['text'].strip()
    return dict(ref_wav='ref.wav', calm_wav='sakin.wav', calm_text=text if text[-1:] in '.!?' else text + '.')


def parse_args(argv=None):
    """--channel ya da --files (tam olarak biri). --files ile yt-dlp gerekmez."""
    ap = argparse.ArgumentParser()
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument('--channel')
    src.add_argument('--files', help='JSON yol listesi: ["C:/Kayitlar/oyun.mp4", ...]')
    for k in ('work', 'profile', 'py-main', 'py-gpu', 'ffmpeg', 'base', 'trainer', 'ecapa'):
        ap.add_argument('--' + k, required=True)
    ap.add_argument('--ytdlp', default='')
    ap.add_argument('--node', default='')
    a = ap.parse_args(argv)
    if a.channel is not None and not a.channel.strip():
        ap.error('--channel bos olamaz')
    if a.channel and not a.ytdlp:
        ap.error('--channel ile --ytdlp gerekli')
    return a


def main():
    a = parse_args()
    try:
        if a.files is not None:
            a.files = parse_files(a.files)
        Learn(a).go()
    except Exception as e:  # panel kullaniciya anlasilir hata gosterir
        progress(asama='hata', mesaj=str(e)[-800:])
        sys.exit(1)


if __name__ == '__main__':
    main()
