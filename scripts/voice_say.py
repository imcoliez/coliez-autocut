"""Kullanicinin kendi sesiyle seslendirme.

  python voice_say.py --profile <ses_profili> --lines <satirlar.json> --out <klasor> [--only 2,5]

satirlar.json: ["cumle", ...]  ya da  [{"text": "...", "start": 12.3}, ...]
Cikti: <out>/satir/line_###.wav, <out>/rapor.json, <out>/seslendirme.wav
Ilerleme: stdout'a "PROGRESS {json}" satirlari (panel okur).

Her cumle birden fazla kez okunur, voice_select kurallariyla elenir; hicbiri gecmezse
MAX_CAND'a kadar denenir, yine olmazsa en iyisi kullanilir ve rapora kontrol_et yazilir.
Yarim kalan is kaldigi yerden surer (ayni metin ve ayni profil icin hazir satirlar atlanir).
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import sys
try:
    sys.stdout.reconfigure(encoding='utf-8'); sys.stderr.reconfigure(encoding='utf-8')
except Exception:
    pass
import time
from collections import OrderedDict

os.environ.setdefault('KMP_DUPLICATE_LIB_OK', 'TRUE')   # torch + ctranslate2 OpenMP cakismasi
os.environ.setdefault('HF_HUB_OFFLINE', '1')            # kurulumdan sonra internet gerekmez
os.environ.setdefault('MIOPEN_FIND_MODE', 'FAST')       # AMD: uzun cekirdek aramasini atla



def _hf_home():
    """Profil/model yolu ASCII degilse kurulum runtime\\hf_home.txt'ye ASCII bir model onbellegi yazar."""
    p = os.path.join(os.environ.get('LOCALAPPDATA', ''), 'ColiezAutoCut', 'runtime', 'hf_home.txt')
    try:
        d = open(p, encoding='utf-8-sig').read().strip()
        return d if d and os.path.isdir(d) else None
    except OSError:
        return None


HF_HOME_DIR = _hf_home()
if HF_HOME_DIR:
    os.environ['HF_HUB_CACHE'] = HF_HOME_DIR   # huggingface_hub icice alinmadan once

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402
import voice_audio as va  # noqa: E402
import voice_select as vs  # noqa: E402
import voice_text as vt  # noqa: E402
import voice_words as vw  # noqa: E402

# Model varsayilani 8192 adimlik onbellek ayirir (~iki dil modeli icin GB'larca bellek). Biz cumle cumle okuyoruz:
# 2048 adim (ornek ses + cumle) yeter ve model 8 GB kartta Premiere acikken de tamamen ekran kartina sigar.
# Sigmazsa bellek sistem RAM'ine tasar ve okuma kat kat yavaslar.
CACHE_STEPS = 2048
FALLBACK_ASR = 2   # hicbir aday gecmezse en fazla bu kadar ASR'siz aday yedek olarak tam olculur
MIN_CAND = 2
MAX_CAND_GPU, MAX_CAND_CPU = 8, 4          # adaylar ekran kartinda ucuz (on eleme + onbellek); islemcide cok yavas
LINE_BUDGET_GPU, LINE_BUDGET_CPU = 240.0, 600.0   # bir satir icin en fazla sure (sn); asilirsa eldekilerle devam
PCACHE_MAX = 16    # ornek ses onbellegi (ref/sakin/isim) en fazla bu kadar kayit
PIPELINE_VERSION = 3   # okuma/secim kurallari degisince artar: eski satirlar yeniden okunur
ASR_MIN_FREE_GB = 2.5  # bundan az bos ekran karti belleginde ASR islemcide (int8) calisir
CFG, STEPS = 2.0, 10   # 10 adim: 16'ya gore ~2.5 kat hizli (olculdu), VoxCPM varsayilani da 10
LINE_LUFS, FINAL_LUFS = -20.0, -16.0
ASR_SR = 16000
ASR_THREADS = max(2, (os.cpu_count() or 4) // 2)
STRETCH_HI, STRETCH_LO = 2.1, 0.45


def progress(**kw):
    print('PROGRESS ' + json.dumps(kw, ensure_ascii=False), flush=True)


def dump_json(path, obj, **kw):
    """Atomik yazim: yarim kalan yazim (cokme, iptal) profile.json / rapor.json'u bozmasin."""
    tmp = '%s.%d.tmp' % (path, os.getpid())
    with open(tmp, 'w', encoding='utf-8') as fh:
        json.dump(obj, fh, ensure_ascii=False, **kw)
    os.replace(tmp, path)


def load_profile(d):
    p = json.load(open(os.path.join(d, 'profile.json'), encoding='utf-8'))
    for k in ('base_model', 'lora', 'ref_wav', 'calm_wav', 'centroid'):
        if p.get(k) and not os.path.isabs(p[k]):
            p[k] = os.path.join(d, p[k])
    for v in p.get('name_sounds', {}).values():
        if not os.path.isabs(v['ses']):
            v['ses'] = os.path.join(d, v['ses'])
    return p


def _limit_cache():
    """VoxCPM ayarindaki max_length'i CACHE_STEPS ile sinirlar (yalnizca bu surecte, model dosyasina dokunmaz)."""
    from voxcpm.model import voxcpm2 as m
    cfg_cls = m.VoxCPMConfig
    if getattr(cfg_cls, '_cs_limited', False):
        return
    orig = cfg_cls.model_validate_json.__func__

    def patched(cls, data, *a, **kw):
        c = orig(cls, data, *a, **kw)
        if getattr(c, 'max_length', 0) > CACHE_STEPS:
            c.max_length = CACHE_STEPS
        return c
    cfg_cls.model_validate_json = classmethod(patched)
    cfg_cls._cs_limited = True


class WordBank:
    """Kelime okunus ornekleri, OTOMATIK: agiz kelimesi (yapicaz, geliyo) ya da yanlis okunan kelime icin
    kisinin kendi videolarinda o kelimeyi soyledigi en temiz yer bulunur ve profile eklenir (bir kez; sonra hazir)."""

    def __init__(self, prof_dir, prof, ffmpeg):
        src = prof.get('kaynak') or os.path.join(os.path.dirname(os.path.abspath(prof_dir)), 'calisma')
        self.tr, self.wav = os.path.join(src, 'tr'), os.path.join(src, 'wav')
        self.ok = (os.path.isdir(self.tr) and os.path.isdir(self.wav) and bool(ffmpeg)
                   and bool(os.listdir(self.tr)))  # bos klasorde her kelime 'yok' sanilip kalici kaydedilmesin
        self.dir, self.prof, self.ffmpeg = prof_dir, prof, ffmpeg
        self.pj = os.path.join(prof_dir, 'profile.json')

    def ensure(self, words):
        """Eksik kelimeler icin ornek arar; yeni ornek eklendiyse True."""
        if not self.ok:
            return False
        sounds = self.prof.setdefault('name_sounds', {})
        miss = self.prof.setdefault('okunus_yok', [])
        added = changed = False
        for w in words:
            w = vt.lower_tr(w)
            if w in sounds or w in miss:
                continue
            hit = None
            for form in vt.standard_forms(w):
                hit = vw.best(self.tr, form)
                if hit:
                    break
            if not hit:
                miss.append(w)  # yalnizca dokumlerde gercekten bulunmayan kelime kalici olarak 'okunus yok' sayilir
                changed = True
                continue
            _, vid, seg = hit
            out = os.path.join(self.dir, 'okunus')
            os.makedirs(out, exist_ok=True)
            name = vt.phon(w) + '.wav'
            try:
                vw.cut(self.ffmpeg, os.path.join(self.wav, vid + '.wav'), max(0.0, seg['s'] - vw.PAD), seg['e'] + vw.PAD,
                       os.path.join(out, name))
            except Exception as e:  # noqa: BLE001 - kesim hatasi gecici olabilir: kelime 'okunus yok'a yazilmaz
                progress(asama='uyari', mesaj='kelime ornegi kesilemedi: %s (%s)' % (w, str(e)[-120:]))
                continue
            text = seg['t'].strip()
            if text and text[-1] not in '.!?':
                text += '.'
            sounds[w] = {'ses': os.path.join(out, name), 'metin': text}
            added = changed = True
            progress(asama='kelime_ornegi', kelime=w)
        if changed:
            self._save()
        return added

    def _save(self):
        d = json.load(open(self.pj, encoding='utf-8'))
        d['okunus_yok'] = self.prof.get('okunus_yok', [])
        d['name_sounds'] = {w: {'ses': os.path.relpath(v['ses'], self.dir), 'metin': v['metin']}
                            for w, v in self.prof.get('name_sounds', {}).items()}
        dump_json(self.pj, d, indent=1)


def dialect_words(text):
    """Yazidan farkli okunan agiz kelimeleri: bunlar kisinin kendi okunusu ornek alinarak okunur."""
    return [w for w in vt.norm_words(text) if len(vt.standard_forms(w)) > 1]


def default_ffmpeg():
    p = os.path.join(os.environ.get('LOCALAPPDATA', ''), 'ColiezAutoCut', 'runtime', 'ffmpeg.txt')
    try:
        f = open(p, encoding='utf-8-sig').read().strip()
        return f if os.path.exists(f) else 'ffmpeg'
    except OSError:
        return 'ffmpeg'


def read_lines(path):
    raw = json.load(open(path, encoding='utf-8'))
    return [x if isinstance(x, dict) else {'text': x} for x in raw]


class Voice:
    """Modeller bir kez yuklenir; ayni surecte cok cumle okunur."""

    def __init__(self, prof):
        import torch
        from voxcpm import VoxCPM
        from voxcpm.model.voxcpm2 import LoRAConfig
        self.torch = torch
        self.prof = prof
        self.dev = 'cuda' if torch.cuda.is_available() else 'cpu'
        kw = {}
        if prof.get('lora'):
            info = json.load(open(os.path.join(prof['lora'], 'lora_config.json'), encoding='utf-8'))
            kw = dict(lora_config=LoRAConfig(**info['lora_config']), lora_weights_path=prof['lora'])
        _limit_cache()
        self.tts = VoxCPM.from_pretrained(prof['base_model'], device=self.dev, load_denoiser=False,
                                          optimize=False, **kw)
        self.sr = self.tts.tts_model.sample_rate
        self.asr_dev = 'cpu'
        self.asr = self._asr()
        self.enc = self._speaker_encoder()
        anchor = float(prof['f0_sakin']) if prof.get('f0_sakin') else self._wav_f0(prof.get('calm_wav') or prof.get('ref_wav'))
        self.lim = dict(prof.get('esik') or {}, f0_anchor=anchor)
        # 'sakin' ornek kaydi yalnizca perdesi kisinin sakin perdesine yakinsa kullanilir (degilse sesi tizlestirir)
        cf = self._wav_f0(prof.get('calm_wav'))
        self.use_calm = bool(cf and anchor and vs.logdev(cf, anchor) <= vs.NARR_ANCHOR_MAX)
        self.cen = np.load(prof['centroid']) if prof.get('centroid') else None
        self._pcache = OrderedDict()
        self.max_cand = MAX_CAND_GPU if self.dev == 'cuda' else MAX_CAND_CPU
        self.budget = LINE_BUDGET_GPU if self.dev == 'cuda' else LINE_BUDGET_CPU
        if self.asr_dev == 'cpu':   # ASR islemciyi kullanirken torch (uretim/olcum) kalan cekirdeklerle calissin
            torch.set_num_threads(max(1, (os.cpu_count() or 4) - ASR_THREADS))

    def _asr(self):
        """GPU yalnizca ctranslate2 CUDA gorurse (NVIDIA) ve kucuk bir deneme okumasi gercekten calisirsa kullanilir;
        eksik cublas/cudnn, AMD (ROCm), bellek yetmemesi gibi her hatada islemcide int8'e dusulur."""
        from faster_whisper import WhisperModel
        name = self.prof.get('asr_model', 'large-v3-turbo')
        extra = {'download_root': HF_HOME_DIR} if HF_HOME_DIR else {}
        m = None
        try:
            import ctranslate2
            if ctranslate2.get_cuda_device_count() > 0 and self._free_vram_gb() >= ASR_MIN_FREE_GB:
                m = WhisperModel(name, device='cuda', compute_type='float16', **extra)
                list(m.transcribe(np.zeros(8000, np.float32), language='tr', beam_size=1)[0])  # 0.5 sn sessizlik
                self.asr_dev = 'cuda'
                return m
        except Exception:  # noqa: BLE001 - her GPU hatasi islemciye dusurur
            m = None
            import gc
            gc.collect()   # yarim kalan GPU modeli bellegi birakmali
        return WhisperModel(name, device='cpu', compute_type='int8', cpu_threads=ASR_THREADS, **extra)

    def _free_vram_gb(self):
        try:
            return self.torch.cuda.mem_get_info()[0] / 2 ** 30   # torch CUDA'yi gormuyorsa (NVIDIA disi) kontrol atlanir
        except Exception:  # noqa: BLE001
            return 99.0

    def _speaker_encoder(self):
        from speechbrain.inference.speaker import EncoderClassifier
        from speechbrain.utils.fetching import LocalStrategy
        src = self.prof.get('ecapa', 'speechbrain/spkrec-ecapa-voxceleb')
        return EncoderClassifier.from_hparams(src, savedir=self.prof.get('ecapa_cache', src),
                                              local_strategy=LocalStrategy.COPY, run_opts={'device': 'cpu'})

    def _gen_kwargs(self, text, c):
        kw = dict(reference_wav_path=self.prof['ref_wav'])
        low = vt.lower_tr(text)
        name = next((v for w, v in self.prof.get('name_sounds', {}).items() if vt.lower_tr(w) in low), None)
        if name and c % 2 == 0:  # isim/ozel kelime: kullanicinin kendi kaydindaki okunusu ornek alinir
            kw.update(prompt_wav_path=name['ses'], prompt_text=name['metin'])
            return kw, 'isim'
        if not name and self.use_calm and self.prof.get('calm_wav') and c % 2 == 1:
            kw.update(prompt_wav_path=self.prof['calm_wav'], prompt_text=self.prof['calm_text'])
            return kw, 'sakin'
        return kw, 'ref'

    @staticmethod
    def _build_cache(m, kw):
        """Ornek ses kodlamasi: ses VAE'si ekran kartinda gecici ~3.5 GB ek bellek ister (8 GB kartta Premiere ile
        birlikte tasip bellek sistem RAM'ine sayfalanir, kodlama 10-50 sn surer). Kisa bir kayit icin islemcide
        kodlamak cok daha hizli ve bellek tasirmaz. Olmazsa normal yola doner."""
        args = dict(prompt_text=kw.get('prompt_text'), prompt_wav_path=kw.get('prompt_wav_path'),
                    reference_wav_path=kw.get('reference_wav_path'))
        dev = m.device
        if str(dev).startswith('cpu'):
            return m.build_prompt_cache(**args)
        try:
            m.audio_vae.to('cpu')
            m.device = 'cpu'
            return m.build_prompt_cache(**args)
        except Exception:  # noqa: BLE001
            m.device = dev
            m.audio_vae.to(dev)
            return m.build_prompt_cache(**args)
        finally:
            m.device = dev
            m.audio_vae.to(dev)

    def _synth(self, text, kw, seed):
        """Tek okuma. Ornek ses (ref/sakin/isim) kodlamasi GPU'da ~10-25 sn surer ve her aday icin ayni: bir kez
        kodlanip saklanir. Tohum acikca verilir (VoxCPM yoksa her cagrida rastgele tohum cekiyordu)."""
        m = self.tts.tts_model
        if not (hasattr(m, 'build_prompt_cache') and hasattr(m, '_generate_with_prompt_cache')):
            return np.asarray(self.tts.generate(text=text, cfg_value=CFG, inference_timesteps=STEPS, retry_badcase=True,
                                                seed=seed, **kw), dtype=np.float32)
        from voxcpm.model.utils import next_and_close
        key = (kw.get('reference_wav_path'), kw.get('prompt_wav_path'), kw.get('prompt_text'))
        if key not in self._pcache:
            self._pcache[key] = self._build_cache(m, kw)
            while len(self._pcache) > PCACHE_MAX:
                self._pcache.popitem(last=False)
        self._pcache.move_to_end(key)
        wav, _, _ = next_and_close(m._generate_with_prompt_cache(
            target_text=re.sub(r'\s+', ' ', text.replace('\n', ' ')), prompt_cache=self._pcache[key], min_len=2,
            max_len=4096, inference_timesteps=STEPS, cfg_value=CFG, retry_badcase=True, retry_badcase_max_times=3,
            retry_badcase_ratio_threshold=6.0, streaming=False, seed=seed))
        return np.asarray(wav.squeeze(0).cpu().numpy(), dtype=np.float32)

    @staticmethod
    def _wav_f0(path):
        """Bir kaydin ortanca perdesi (Hz)."""
        import soundfile as sf
        import torch
        import torchaudio
        if not path or not os.path.exists(path):
            return None
        x, sr = sf.read(path, dtype='float32')
        if x.ndim > 1:
            x = x.mean(1)
        y16 = torchaudio.functional.resample(torch.from_numpy(x), sr, ASR_SR)
        f0 = torchaudio.functional.detect_pitch_frequency(y16, ASR_SR).numpy()
        f0 = f0[(f0 > 70) & (f0 < 400)]
        return float(np.median(f0)) if len(f0) > 5 else None

    def measure_pitch(self, y):
        """Ucuz olcumler (ASR gerekmez, ~0.3 sn): perde, yukselme, ses rengi, konusmaci benzerligi."""
        import torch
        import torchaudio
        y16 = torchaudio.functional.resample(torch.from_numpy(y), self.sr, ASR_SR).numpy()
        f0 = torchaudio.functional.detect_pitch_frequency(torch.from_numpy(y16), ASR_SR).numpy()
        f0 = f0[(f0 > 70) & (f0 < 400)]
        sim, emb = 0.0, None
        if self.cen is not None:
            e = self.enc.encode_batch(torch.from_numpy(y16)[None]).squeeze().numpy()
            sim = float(np.dot(e, self.cen) / (np.linalg.norm(e) * np.linalg.norm(self.cen)))
            emb = [float(x) for x in e / (np.linalg.norm(e) + 1e-9)]
        return dict(y16=y16, sim=sim, f0=float(np.median(f0)) if len(f0) > 5 else 999.0,
                    f0_spread=float(np.percentile(f0, 90) - np.percentile(f0, 10)) if len(f0) > 5 else 999.0,
                    rise=vs.is_rise(list(f0)), emb=emb, contour=va.contour(y16), tone=va.band_profile(y, self.sr))

    def measure_asr(self, y16, text):
        """Okunus kontrolu (ASR, islemcide ~8 sn): okunus hatasi, son kelime, hiz, uzama, guven."""
        segs, _ = self.asr.transcribe(y16, language='tr', beam_size=1, word_timestamps=True,
                                      condition_on_previous_text=False, vad_filter=False)
        words = [w for s in segs for w in (s.words or [])]
        hyp = ' '.join(w.word.strip() for w in words)
        tw = vt.norm_words(text)
        sp = lambda w: vt.phon(vt.spoken_form(w))  # noqa: E731 - 'geliyor'/'geliyo' ayni okunus
        last = sp(tw[-1]) if tw else ''
        tail_ok = bool(words) and vt.lev(last, sp(words[-1].word)) <= max(1, len(last) // 4)
        first = sp(tw[0]) if tw else ''   # ilk kelime de son kelime gibi tam okunmali (basi yutulmasin)
        head_ok = bool(words) and vt.lev(first, sp(words[0].word)) <= max(1, len(first) // 4)
        swallow = vs.swallowed([(len(vt.phon(w.word)), w.end - w.start, w.probability) for w in words])
        if words:
            rate = vt.letter_count(text) / max(0.3, words[-1].end - words[0].start)
            per = [(w.end - w.start) / max(1, len(vt.phon(w.word))) for w in words if len(vt.phon(w.word)) >= 2]
            med = float(np.median(per)) if per else 0.0
            stretch = sum(1 for p in per if med and (p > STRETCH_HI * med or p < STRETCH_LO * med))
            conf = float(np.mean([w.probability for w in words]))
        else:
            rate, stretch, conf = 0.0, 9, 0.0
        return dict(hyp=hyp, perr=vt.phon_err(text, vt.expand_numbers(hyp)), tail_ok=tail_ok, head_ok=head_ok,
                    swallow=swallow, rate=rate, stretch=stretch, conf=conf)

    def measure(self, y, text):
        m = self.measure_pitch(y)
        y16 = m.pop('y16')
        m.update(self.measure_asr(y16, text))
        return m

    def _generate(self, text, k, c, salt=0):
        seed = 7919 * k + 101 * c + 100003 * salt   # salt: --only / okunus yeniden okumasi ayni sesi vermesin
        self.torch.manual_seed(seed)
        kw, mode = self._gen_kwargs(text, c)
        raw = self._synth(text, kw, seed)
        y, cut = va.trim(raw, self.sr)
        cut = cut or va.head_cut(y, self.sr)   # sonu ya da basi yarida kesik
        y = va.squeeze_pauses(va.trim_leading_hum(y, self.sr), self.sr)
        return va.match_tone(y, self.sr, self.prof.get('tone')), cut, mode  # kisinin gercek tinisi (kalinlik)

    def read_line(self, text, k, story, target_rate, on_cand=None, salt=0):
        """Adaylar once ucuz perde/renk olcumuyle denenir: perde kaymasi ('ton', 'yukselme', 'renk') olan aday
        zaten elenecegi icin ASR'a (en pahali adim, islemcide ~8 sn) sokulmaz. Gecenlerin ASR'i ayri is parcaciginda
        calisir ve sonraki adayin uretimiyle (ekran karti) ust uste biner. Hicbiri gecmezse atlananlar da tam
        olculur, boylece sonuc (en iyi aday, nedenler, kontrol_et) eskisiyle ayni olur."""
        from concurrent.futures import ThreadPoolExecutor
        cands, done = [], [0]
        t_line = time.time()

        def finalize(upto, block=True):
            while done[0] < upto:
                x = cands[done[0]]
                fut = x.get('fut')
                if fut is not None and not block and not fut.done():
                    return
                x.pop('fut', None)
                if fut is not None:
                    try:
                        x.update(fut.result())
                        x['asr'] = True
                        x['score'], x['good'], x['why'] = vs.evaluate(x, story, target_rate, self.lim)
                    except Exception as e:  # noqa: BLE001 - tek ASR hatasi isi oldurmesin; ana is parcaciginda yeniden olculur
                        x['asr'] = False
                        progress(asama='uyari', mesaj='ASR hatasi (aday yeniden olculecek): %s' % str(e)[-120:])
                if on_cand:
                    on_cand(done[0], x)
                done[0] += 1

        def enough():
            good = [x['good'] for x in cands[:done[0]]]
            return (len(cands) >= MIN_CAND and any(good)) or (done[0] >= 1 and good[0] and self.prof.get('fast'))

        with ThreadPoolExecutor(max_workers=1) as pool:
            for c in range(self.max_cand):
                if c and time.time() - t_line > self.budget:   # satir butcesi doldu: eldekilerle devam
                    progress(asama='uyari', mesaj='satir suresi doldu, %d adayla devam' % len(cands))
                    break
                t0 = time.time()
                y, cut, mode = self._generate(text, k, c, salt)
                m = self.measure_pitch(y)
                y16 = m.pop('y16')
                m['cut'] = cut
                pre = vs.evaluate(dict(m, **vs.passing_asr(target_rate, story)), story, target_rate, self.lim)
                skip = bool(set(pre[2]) & vs.PITCH_REASONS)
                x = dict(y=y, y16=y16, score=pre[0], good=False, why=pre[2], mode=mode, asr=False, rank=0,
                         sec=round(time.time() - t0, 1), **m)
                if not skip:   # ASR sonucu gelene kadar 'iyi' sayilmaz
                    x['fut'] = pool.submit(self.measure_asr, y16, text)
                cands.append(x)
                finalize(c)                  # onceki adaylarin ASR'i bu adayin uretimiyle ust uste bindi
                finalize(c + 1, block=False)  # ASR'siz elenen ya da ASR'i hazir olan bu aday da hemen sayilir
                if self.dev == 'cuda':
                    self.torch.cuda.empty_cache()
                if enough():
                    break
            finalize(len(cands))
        if not any(x['good'] for x in cands):
            # hicbiri gecmedi: en iyi yedek icin ASR'siz atlananlardan yalnizca perde puani en iyi FALLBACK_ASR tanesi
            # tam olculur (hepsini olcmek her biri ~8 sn); olculmeyenler secilemez (rank=1).
            pending = sorted((x for x in cands if not x['asr']), key=lambda x: x['score'])
            for i, x in enumerate(pending):
                x['rank'] = 1
                if i >= FALLBACK_ASR:
                    continue
                try:
                    x.update(self.measure_asr(x['y16'], text))
                except Exception as e:  # noqa: BLE001
                    progress(asama='uyari', mesaj='ASR olculemedi: %s' % str(e)[-120:])
                    continue
                x['asr'] = True
                x['rank'] = 0
                x['score'], x['good'], x['why'] = vs.evaluate(x, story, target_rate, self.lim)
        for x in cands:
            x.pop('y16', None)
            x.setdefault('hyp', '')
        return vs.pick(cands), len(cands)


def _file_sig(path):
    """Dosya (ya da klasordeki dosyalar) icin boyut+degisiklik zamani: ses/LoRA degisince eski satirlar gecersiz olur."""
    try:
        if os.path.isdir(path):
            return [(n, _file_sig(os.path.join(path, n))) for n in sorted(os.listdir(path))]
        st = os.stat(path)
        return [st.st_size, st.st_mtime_ns]
    except (OSError, TypeError):
        return None


def text_key(text, prof):
    """Satirin kimligi: metin + sesi belirleyen her sey (ornek kayitlar, LoRA, sozluk, ton, isim okunuslari, hiz hedefi,
    ASR modeli, kural surumu). Biri degisirse eski satir yeniden kullanilmaz."""
    h = hashlib.sha1()
    parts = [text, prof.get('lora', ''), prof.get('ref_wav', ''), PIPELINE_VERSION, STEPS, CFG,
             prof.get('target_rate'), prof.get('asr_model'), prof.get('lexicon'), prof.get('tone'),
             {w: [v.get('metin'), _file_sig(v.get('ses'))] for w, v in (prof.get('name_sounds') or {}).items()},
             [_file_sig(prof.get(k)) for k in ('ref_wav', 'calm_wav', 'lora')]]
    h.update(json.dumps(parts, ensure_ascii=False, sort_keys=True, default=str).encode('utf-8'))
    return h.hexdigest()[:16]


def _inside(path, root):
    """rapor.json'daki yol cikti klasorunun icinde mi (bozuk/elle degistirilmis rapor baska dosya kopyalatmasin)."""
    try:
        a, b = os.path.abspath(path), os.path.abspath(root)
        return os.path.commonpath([a, b]) == b
    except ValueError:
        return False


def _nonascii(p):
    return bool(p) and any(ord(ch) > 127 for ch in str(p))


def check_paths(prof):
    """ctranslate2 (ASR) Windows'ta ASCII olmayan model yolundan okuyamaz: acik hata ver."""
    cache = HF_HOME_DIR or os.environ.get('HF_HUB_CACHE') or os.path.join(
        os.environ.get('HF_HOME') or os.path.join(os.path.expanduser('~'), '.cache', 'huggingface'), 'hub')
    bad = [p for p in (cache, prof.get('base_model'), prof.get('ecapa_cache')) if _nonascii(p)]
    if bad and not HF_HOME_DIR:
        progress(asama='hata', mesaj='Model yolu ASCII olmayan karakter iceriyor (%s). runtime\\hf_home.txt ile ASCII bir '
                                     'model klasoru gosterin.' % bad[0])
        sys.exit(2)


def loud(y, sr, lufs):
    import pyloudnorm as pyln
    try:
        return pyln.normalize.loudness(y, pyln.Meter(sr).integrated_loudness(y), lufs).astype(np.float32)
    except Exception:
        return y


def run(args):
    import soundfile as sf
    prof = load_profile(args.profile)
    lex = prof.get('lexicon', {})
    items = read_lines(args.lines)
    texts = [vt.prepare(x['text'], lex) for x in items]
    only = {int(i) for i in args.only.split(',')} if args.only else None
    os.makedirs(os.path.join(args.out, 'satir'), exist_ok=True)
    rp = os.path.join(args.out, 'rapor.json')
    # onceki okumalar: dosyalari once ayri klasore kopyalanir; ayni metin iki satirda gecse ya da satirlar yer
    # degistirse de bir satirin sesi digerinin ustune yazilmaz (eskiden os.replace ile tasiniyordu)
    stage = os.path.join(args.out, 'satir', 'eski')
    old = {}
    if os.path.exists(rp):
        os.makedirs(stage, exist_ok=True)
        for i, r in enumerate(json.load(open(rp, encoding='utf-8'))):
            src = r.get('wav', '')
            if r.get('key') in old or not src or not os.path.exists(src) or not _inside(src, args.out):
                continue
            keep = os.path.join(stage, 'eski_%03d.wav' % i)
            shutil.copyfile(src, keep)
            old[r.get('key')] = dict(r, wav=keep)
    target = float(prof.get('target_rate', 15.0))
    check_paths(prof)
    progress(asama='yukleniyor', toplam=len(texts))
    voice = Voice(prof)
    bank = WordBank(args.profile, prof, args.ffmpeg or default_ffmpeg())
    report, story, lines = [], [], []
    for k, text in enumerate(texts):
        key = text_key(text, prof)
        wav = os.path.join(args.out, 'satir', 'line_%03d.wav' % k)
        prev = old.get(key)
        if prev and os.path.exists(prev.get('wav', '')) and (only is None or k not in only):
            shutil.copyfile(prev['wav'], wav)
            prev = dict(prev, wav=wav, original=items[k]['text'], start=items[k].get('start'))
            report.append(prev)
            if prev.get('good'):
                story.append(prev)
            lines.append(sf.read(wav, dtype='float32')[0])
            progress(asama='hazir', satir=k, toplam=len(texts))
            continue
        progress(asama='okunuyor', satir=k, toplam=len(texts), metin=text)
        bank.ensure(dialect_words(text))
        cb = lambda c, x: progress(asama='aday', satir=k, aday=c, iyi=x['good'], neden=x['why'])  # noqa: E731
        salt = int(prev.get('salt', 0)) + 1 if prev else 0   # --only ile yeniden okuma ayni adaylari uretmesin
        best, n = voice.read_line(text, k, story, target, on_cand=cb, salt=salt)
        # yanlis okunan kelime: kisinin kendi kaydi bulunup ornek alinir, cumle bir kez daha okunur
        if 'okunus' in best['why'] and bank.ensure(vt.wrong_words(text, best['hyp'])[:2]):
            salt += 1
            again, n2 = voice.read_line(text, k, story, target, on_cand=cb, salt=salt)
            n += n2
            best = vs.pick([best, again])
        y = va.fade(np.clip(loud(best['y'], voice.sr, LINE_LUFS), -0.98, 0.98), voice.sr)
        sf.write(wav, y, voice.sr)
        rec = {kk: v for kk, v in best.items() if kk != 'y'}
        rec.update(key=key, text=text, original=items[k]['text'], wav=wav, aday=n, salt=salt,
                   kontrol_et=not best['good'], start=items[k].get('start'))
        report.append(rec)
        if best['good']:   # kontrol_et satiri perde/hiz/renk referansi olmaz (tek kotu satir sonrakileri de eletiyordu)
            story.append(rec)
        lines.append(y)
        dump_json(rp, report, indent=1, default=float)
        progress(asama='bitti_satir', satir=k, toplam=len(texts), iyi=best['good'])
    full = va.limit_peak(loud(va.join(lines, texts, voice.sr), voice.sr, FINAL_LUFS))
    sf.write(os.path.join(args.out, 'seslendirme.wav'), full.astype(np.float32), voice.sr)
    for r, t0, y in zip(report, va.offsets(lines, texts, voice.sr), lines):
        r['basla'] = t0
        r['sure'] = round(len(y) / float(voice.sr), 3)  # tam anlatimda her cumle kendi zamanina konur
    dump_json(rp, report, indent=1, default=float)
    shutil.rmtree(stage, ignore_errors=True)
    progress(asama='tamam', toplam=len(texts), kontrol=[r for r in range(len(report)) if report[r]['kontrol_et']])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--profile', required=True)
    ap.add_argument('--lines', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--only', default='', help='yeniden okunacak satirlar: 2,5')
    ap.add_argument('--ffmpeg', default='')
    run(ap.parse_args())


if __name__ == '__main__':
    main()
