"""Coliez Studio ses motoru: kullanicinin kendi sesini videosundan ogrenir ve metni o sesle okur.

Kullanim (runtime\\gpu-env python ile):
  learn <audio.wav> <transcript.json> <profile_dir>
  say   <profile_dir> <lines.json> <out_dir>

lines.json: ["cumle 1", "cumle 2", ...]  -> out_dir/line_000.wav ... + result.json
Her sey yerelde calisir; internet gerekmez (modeller kurulumda indirilir).
"""
import json
import math
import os
import random
import re
import sys
import time

import numpy as np
import soundfile as sf

SR = 24000
WIN_MIN, WIN_MAX = 6.0, 11.0      # referans aday pencere suresi (sn)
GAP_MAX = 0.45                    # pencere icinde izin verilen sessizlik
N_WINDOWS = 30                    # ayrilacak aday sayisi
SPREAD = 10.0                     # adaylar arasi en az mesafe (sn)
N_CAND = 4                        # cumle basina uretilen aday
EQ_LIMIT_DB = 6.0                 # ton esleme en fazla +-6 dB
PEAK = 10 ** (-1.0 / 20)          # -1 dBFS tavan


def log(*a):
    print(*a, flush=True)


def device():
    try:
        import torch
        if torch.cuda.is_available():
            return 'cuda'
    except Exception:
        pass
    return 'cpu'


def load_mono(path, sr=SR):
    import torch
    import torchaudio
    x, s = sf.read(path, dtype='float32', always_2d=True)
    x = x.mean(1)
    if s != sr:
        x = torchaudio.functional.resample(torch.from_numpy(x), s, sr).numpy()
    return x


def rms_db(x):
    return 20 * math.log10(float(np.sqrt(np.mean(x ** 2))) + 1e-9)


# ---------------------------------------------------------------- ogrenme
def candidate_windows(segs):
    words = [w for s in segs for w in s.get('words', [])]
    out = []
    i = 0
    while i < len(words):
        a = words[i]['s']
        j = i
        ps = []
        while j < len(words) and words[j]['e'] - a <= WIN_MAX:
            if j > i and words[j]['s'] - words[j - 1]['e'] > GAP_MAX:
                break
            ps.append(words[j].get('p', 1.0))
            j += 1
        b = words[j - 1]['e'] if j > i else a
        if b - a >= WIN_MIN and min(ps) >= 0.5:
            text = ' '.join(w['w'].strip() for w in words[i:j]).strip()
            out.append(dict(a=a, b=b, p=float(np.mean(ps)), pmin=float(min(ps)),
                            wps=(j - i) / (b - a), text=text))
        i += 1
    out.sort(key=lambda c: -c['p'])
    picked = []
    for c in out:
        if all(abs(c['a'] - q['a']) > SPREAD for q in picked):
            picked.append(c)
        if len(picked) >= N_WINDOWS:
            break
    return sorted(picked, key=lambda c: c['a'])


def sep_models_dir(tmp):
    """Ayirma modelleri kurulumla runtime/models/sep'e gelir (internetsiz calisir); yoksa gecici klasore indirilir."""
    env = os.environ.get('CS_SEP_MODELS')
    if env:
        return env
    rt = os.path.join(os.environ.get('LOCALAPPDATA', ''), 'ColiezAutoCut', 'runtime', 'models', 'sep')
    return rt if os.path.exists(os.path.join(rt, 'htdemucs_ft.yaml')) else os.path.join(tmp, 'm')


def separate(clips, tmp):
    """Pencereleri tek dosyada birlestirip oyun sesinden ayirir (Demucs)."""
    from audio_separator.separator import Separator
    gap = np.zeros(int(0.5 * SR), np.float32)
    offs, buf, t = [], [], 0
    for c in clips:
        offs.append((t, len(c)))
        buf += [c, gap]
        t += len(c) + len(gap)
    src = os.path.join(tmp, 'pencereler.wav')
    sf.write(src, np.concatenate(buf), SR)
    sep = Separator(output_dir=tmp, model_file_dir=sep_models_dir(tmp),
                    log_level=40)
    sep.load_model('htdemucs_ft.yaml')
    outs = sep.separate(src)

    def stem(name):
        for o in outs:
            if '(%s)' % name in os.path.basename(o):
                f = o if os.path.isabs(o) and os.path.exists(o) else os.path.join(tmp, os.path.basename(o))
                return load_mono(f)
        return None
    voc = stem('Vocals')
    rest = [stem(n) for n in ('Drums', 'Bass', 'Other')]
    rest = [r for r in rest if r is not None]
    other = np.sum(rest, axis=0) if rest else np.zeros_like(voc)
    for o in outs:   # ara dosyalari temizle
        f = o if os.path.isabs(o) else os.path.join(tmp, os.path.basename(o))
        if os.path.exists(f):
            os.remove(f)
    os.remove(src)
    return [voc[o:o + n] for o, n in offs], [other[o:o + n] for o, n in offs]


def speaker_encoder(cache):
    from speechbrain.inference.speaker import EncoderClassifier
    from speechbrain.utils.fetching import LocalStrategy
    return EncoderClassifier.from_hparams(source='speechbrain/spkrec-ecapa-voxceleb', savedir=cache,
                                          run_opts={'device': 'cpu'}, local_strategy=LocalStrategy.COPY)


def embed(enc, x):
    import torch
    import torchaudio
    t = torchaudio.functional.resample(torch.from_numpy(x).unsqueeze(0), SR, 16000)
    e = enc.encode_batch(t).squeeze()
    return (e / e.norm()).numpy()


def ltas(x, n=2048):
    """Uzun sureli ortalama spektrum (ton/mikrofon rengi)."""
    hop = n // 2
    if len(x) < n:
        x = np.pad(x, (0, n - len(x)))
    frames = np.lib.stride_tricks.sliding_window_view(x, n)[::hop] * np.hanning(n)
    mag = np.abs(np.fft.rfft(frames, axis=1))
    loud = rms_db_frames(frames)
    keep = loud > np.percentile(loud, 40)           # sessiz kareleri at
    return np.mean(mag[keep] ** 2, axis=0) if keep.any() else np.mean(mag ** 2, axis=0)


def rms_db_frames(frames):
    return 20 * np.log10(np.sqrt(np.mean(frames ** 2, axis=1)) + 1e-9)


def learn(audio, tr_path, prof):
    os.makedirs(prof, exist_ok=True)
    tmp = os.path.join(prof, 'tmp')
    os.makedirs(tmp, exist_ok=True)
    t0 = time.time()
    x = load_mono(audio)
    segs = json.load(open(tr_path, encoding='utf-8'))['segs']
    wins = candidate_windows(segs)
    if len(wins) < 3:
        raise SystemExit('HATA: videoda sesini ogrenecek kadar net konusma bulunamadi')
    log('aday pencere: %d' % len(wins))
    clips = [x[int(w['a'] * SR):int((w['b'] + 0.12) * SR)] for w in wins]
    voc, oth = separate(clips, tmp)
    log('ayirma bitti %.0f sn' % (time.time() - t0))
    enc = speaker_encoder(os.path.join(prof, 'ecapa'))
    E = np.stack([embed(enc, v) for v in voc])
    cen = np.median(E, 0)
    cen /= np.linalg.norm(cen)
    sims = E @ cen
    for w, v, o, s in zip(wins, voc, oth, sims):
        w['clean_db'] = rms_db(v) - rms_db(o)                # sesin oyun sesine ustunlugu
        w['sim'] = float(s)
        w['loud_db'] = rms_db(v)
    med = float(np.median(sims))
    good = [i for i, w in enumerate(wins) if w['sim'] >= med - 0.08]   # baska konusanlari ele
    # heyecan: konusma hizi + ses yuksekligi (kullanicinin kendi ortalamasina gore)
    lw = np.array([wins[i]['loud_db'] for i in good])
    ww = np.array([wins[i]['wps'] for i in good])
    for k, i in enumerate(good):
        w = wins[i]
        w['energy'] = float((lw[k] - lw.mean()) / (lw.std() + 1e-6) + (ww[k] - ww.mean()) / (ww.std() + 1e-6))
        w['score'] = w['p'] * 4 + min(w['clean_db'], 25) / 10 + w['sim'] * 3 + 0.25 * w['energy']
    good.sort(key=lambda i: -wins[i]['score'])
    refs = []
    for r, i in enumerate(good[:5]):
        w = wins[i]
        # oyun sesi zaten cok azsa orijinal (daha dogal), degilse ayrilmis ses
        use = clips[i] if w['clean_db'] > 22 else voc[i]
        p = os.path.join(prof, 'ref%d.wav' % r)
        sf.write(p, use, SR)
        refs.append(dict(wav=os.path.basename(p), text=w['text'], start=w['a'], score=w['score'],
                         clean_db=w['clean_db'], sim=w['sim'], energy=w['energy']))
    allv = np.concatenate([voc[i] for i in good])
    import pyloudnorm as pyln
    lufs = float(pyln.Meter(SR).integrated_loudness(allv))
    np.save(os.path.join(prof, 'ltas.npy'), ltas(allv))
    np.save(os.path.join(prof, 'centroid.npy'), cen)
    json.dump(dict(version=1, refs=refs, lufs=lufs, n_windows=len(wins), n_good=len(good),
                   learned_from=os.path.basename(audio), seconds=time.time() - t0),
              open(os.path.join(prof, 'profile.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    log('PROFIL HAZIR: %d referans, %.1f LUFS, %.0f sn' % (len(refs), lufs, time.time() - t0))


# ---------------------------------------------------------------- okuma
TR_LOWER = str.maketrans('Iİ', 'ıi')


def norm_words(s):
    return re.sub(r"[^a-zçğıöşü0-9 ]", ' ', s.translate(TR_LOWER).lower()).split()


def wer(ref, hyp):
    a, b = norm_words(ref), norm_words(hyp)
    d = list(range(len(b) + 1))
    for i in range(1, len(a) + 1):
        prev, d[0] = d[0], i
        for j in range(1, len(b) + 1):
            cur = min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] != b[j - 1]))
            prev, d[j] = d[j], cur
    return d[len(b)] / max(1, len(a))


PHON = str.maketrans({'c': 'k', 'g': 'k', 'q': 'k', 'ç': 'c', 'ş': 's', 'z': 's', 'ğ': '', 'ı': 'i', 'y': 'i',
                      'w': 'v', 'x': 'ks', 'ö': 'o', 'ü': 'u', 'j': 'c', 'h': ''})


def phon_err(ref, hyp):
    """Okunusa gore hata orani: yazim farklarini (isim, bitisik/ayri, k/g/c, s/z) saymaz."""
    a = ''.join(norm_words(ref)).translate(PHON)
    b = ''.join(norm_words(hyp)).translate(PHON)
    a = re.sub(r'(.)\1+', r'\1', a)
    b = re.sub(r'(.)\1+', r'\1', b)
    d = list(range(len(b) + 1))
    for i in range(1, len(a) + 1):
        prev, d[0] = d[0], i
        for j in range(1, len(b) + 1):
            cur = min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] != b[j - 1]))
            prev, d[j] = d[j], cur
    return d[len(b)] / max(1, len(a))


def match_tone(y, target_ltas):
    """Uretilen sesin tonunu kullanicinin gercek kaydina esitler (yumusak EQ)."""
    n = 2048
    src = ltas(y, n)
    g = np.sqrt((target_ltas + 1e-12) / (src + 1e-12))
    # 1/3 oktav civari yumusatma
    k = np.arange(len(g))
    sm = np.empty_like(g)
    for i in range(len(g)):
        w = max(2, int(i * 0.12))
        sm[i] = np.exp(np.mean(np.log(g[max(0, i - w):i + w + 1])))
    lim = 10 ** (EQ_LIMIT_DB / 20)
    sm = np.clip(sm, 1 / lim, lim)
    sm[:3] = 1.0
    hop = n // 4
    win = np.hanning(n)
    pad = np.pad(y, (n, n))
    out = np.zeros_like(pad)
    norm = np.zeros_like(pad)
    for s in range(0, len(pad) - n, hop):
        f = np.fft.rfft(pad[s:s + n] * win) * sm
        out[s:s + n] += np.fft.irfft(f, n) * win
        norm[s:s + n] += win ** 2
    out = out / np.maximum(norm, 1e-6)
    return out[n:n + len(y)].astype(np.float32)


def finish(y, lufs, target_ltas):
    import pyloudnorm as pyln
    y = match_tone(y, target_ltas)
    m = pyln.Meter(SR)
    cur = m.integrated_loudness(y)
    if np.isfinite(cur):
        y = pyln.normalize.loudness(y, cur, lufs)
    pk = np.max(np.abs(y)) + 1e-9
    if pk > PEAK:
        y = y * (PEAK / pk)
    return y.astype(np.float32)


def make_asr(dev):
    """Okunus denetimi icin Whisper: GPU varsa transformers (hizli), yoksa faster-whisper (CPU)."""
    import torch
    if dev == 'cuda':
        from transformers import WhisperForConditionalGeneration, WhisperProcessor
        name = 'openai/whisper-large-v3-turbo'
        proc = WhisperProcessor.from_pretrained(name)
        mdl = WhisperForConditionalGeneration.from_pretrained(name, torch_dtype=torch.float16).to('cuda').eval()

        def run(y16):
            feat = proc(y16, sampling_rate=16000, return_tensors='pt').input_features.to('cuda', torch.float16)
            with torch.no_grad():
                g = mdl.generate(feat, language='tr', task='transcribe', num_beams=1,
                                 output_scores=True, return_dict_in_generate=True)
            txt = proc.batch_decode(g.sequences, skip_special_tokens=True)[0]
            sc = mdl.compute_transition_scores(g.sequences, g.scores, normalize_logits=True)
            p = torch.exp(sc[0]).float().cpu().numpy()
            p = p[p > 0]
            return txt, list(p) if len(p) else [0.0]
        return run
    from faster_whisper import WhisperModel
    m = WhisperModel('large-v3-turbo', device='cpu', compute_type='int8')

    def run_cpu(y16):
        segs = list(m.transcribe(y16, language='tr', beam_size=5, word_timestamps=True)[0])
        return ' '.join(s.text for s in segs), [w.probability for s in segs for w in (s.words or [])] or [0.0]
    return run_cpu


def say(prof, lines_path, out):
    import torch
    import torchaudio
    from omnivoice import OmniVoice
    os.makedirs(out, exist_ok=True)
    P = json.load(open(os.path.join(prof, 'profile.json'), encoding='utf-8'))
    pick = int(os.environ.get('CS_REF', '0'))
    ref = P['refs'][min(pick, len(P['refs']) - 1)]
    cen = np.load(os.path.join(prof, 'centroid.npy'))
    tl = np.load(os.path.join(prof, 'ltas.npy'))
    lines = json.load(open(lines_path, encoding='utf-8'))
    dev = device()
    t0 = time.time()
    m = OmniVoice.from_pretrained('k2-fsa/OmniVoice', device_map=dev + (':0' if dev == 'cuda' else ''),
                                  dtype=torch.float16 if dev == 'cuda' else torch.float32, use_kernels=False)
    prompt = m.create_voice_clone_prompt(ref_audio=os.path.join(prof, ref['wav']), ref_text=ref['text'])
    enc = speaker_encoder(os.path.join(prof, 'ecapa'))
    asr = make_asr(dev)
    log('modeller hazir %.0f sn (%s)' % (time.time() - t0, dev))
    res = []
    for k, text in enumerate(lines):
        best = None
        tries = 0
        seen = {}
        while tries < N_CAND * 2:
            for _ in range(N_CAND):
                seed = random.randrange(1 << 30)
                torch.manual_seed(seed)
                tg = time.time()
                y = m.generate(text=text, language='tr', voice_clone_prompt=prompt)[0].astype(np.float32)
                tg = time.time() - tg
                tries += 1
                y16 = torchaudio.functional.resample(torch.from_numpy(y), SR, 16000).numpy()
                ta = time.time()
                hyp, probs = asr(y16)
                ta = time.time() - ta
                if dev == 'cuda':
                    torch.cuda.empty_cache()
                c = dict(seed=seed, wer=wer(text, hyp), perr=phon_err(text, hyp), pmin=float(min(probs)) if probs else 0.0,
                         sim=float(embed(enc, y) @ cen), cps=len(text) / max(0.1, len(y) / SR), hyp=hyp.strip())
                c['ok'] = c['perr'] <= 0.05 and c['pmin'] >= 0.35 and 6 <= c['cps'] <= 24
                c['score'] = -12 * c['perr'] + 0.6 * c['pmin'] + 2 * c['sim'] + (1 if c['ok'] else 0)
                log('  aday %d: uretim %.1f sn, denetim %.1f sn, okunus %.3f, hata %.2f, min %.2f, benz %.3f, hiz %.1f | %s' % (
                    tries, tg, ta, c['perr'], c['wer'], c['pmin'], c['sim'], c['cps'], c['hyp']))
                if best is None or c['score'] > best[0]['score']:
                    best = (c, y)
                key = ' '.join(norm_words(c['hyp']))
                seen[key] = seen.get(key, 0) + 1
            # ayni okunus 3+ kez geldiyse sistematik (denetim yanilgisi ya da model boyle okuyor): tekrar deneme
            if best[0]['ok'] or max(seen.values()) >= 3:
                break
        c, y = best
        y = finish(y, P['lufs'], tl)
        f = 'line_%03d.wav' % k
        sf.write(os.path.join(out, f), y, SR)
        c.update(file=f, text=text, seconds=float(len(y) / SR), tries=tries)
        res.append(c)
        log('%d/%d %s okunus=%.3f benzerlik=%.3f deneme=%d' % (k + 1, len(lines), 'OK' if c['ok'] else 'ZAYIF', c['perr'], c['sim'], tries))
    json.dump(dict(ref=ref, lines=res, seconds=time.time() - t0),
              open(os.path.join(out, 'result.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    log('BITTI %.0f sn' % (time.time() - t0))


if __name__ == '__main__':
    os.environ.setdefault('USE_HUB_KERNELS', '0')
    cmd = sys.argv[1]
    if cmd == 'learn':
        learn(*sys.argv[2:5])
    elif cmd == 'say':
        say(*sys.argv[2:5])
    else:
        raise SystemExit('bilinmeyen komut: ' + cmd)
