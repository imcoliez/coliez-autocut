"""Sesimi ogren: kanal kayitlarindan egitim verisi.

  python voice_dataset.py --work <calisma_klasoru>

<work>/tr/*.json (fw_transcribe ciktisi) + <work>/wav/*.wav (24 kHz mono) okunur.
Yalnizca kanal sahibinin net, sakin konustugu 3-14 sn cumleler secilir:
  - ASR guveni dusuk cumleler atilir (yanlis yazi = yanlis ogrenme)
  - kenarlari sessiz olmayan (kelime kesilmis) parcalar atilir
  - ana konusmaci kanal genelindeki en baskin ses; baska kisiler (arkadaslar) elenir
  - kisinin KENDI perde dagilimina gore bagirdigi/heyecanla tizlestigi yerler elenir
    (sabit Hz esigi yok: kadin/erkek/cocuk her seste calisir)
Cikti: <work>/clips/*.wav, train.jsonl, val.jsonl ({"audio","text"} VoxCPM bicimi), centroid.npy, veri_rapor.json
"""
import argparse
import glob
import json
import os
import sys
try:
    sys.stdout.reconfigure(encoding='utf-8'); sys.stderr.reconfigure(encoding='utf-8')
except Exception:
    pass

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import voice_text as vt  # noqa: E402  (okunusla ayni: sayilar yaziya)

SR = 24000
MIN_S, MAX_S = 3.0, 14.0
SPLIT_GAP = 0.75
PAD = 0.12
MIN_WORD_P, MEAN_WORD_P = 0.40, 0.75   # gunluk agiz (geliyo) ASR guvenini dusurur; cok siki olunca veri azaliyordu
EDGE_SEC, EDGE_RATIO = 0.05, 0.9
SPEAKER_MIN_SIM = 0.55
CALM_F0_PCT, CALM_SPREAD_PCT = 90, 85   # ust %10 perde (bagirma) + perdesi en cok oynayan %15 (ani yukselme) atilir; veri yine bol kalir
CENTROID_ROUNDS, CENTROID_KEEP = 3, 0.6
VAL_MAX = 60


def utterances(segs):
    """Kelime zamanlarindan cumle parcalari: uzun sessizlik ya da noktalama (>=3 sn) boler."""
    words = [w for s in segs for w in s.get('words', []) if w['w'].strip()]
    out, cur = [], []
    for w in words:
        if cur and (w['s'] - cur[-1]['e'] > SPLIT_GAP or w['e'] - cur[0]['s'] > MAX_S):
            out.append(cur)
            cur = []
        cur.append(w)
        if w['w'].strip()[-1] in '.?!' and w['e'] - cur[0]['s'] >= MIN_S:
            out.append(cur)
            cur = []
    if cur:
        out.append(cur)
    return out


def text_ok(u):
    ps = [w.get('p', 0.0) for w in u]
    return bool(ps) and min(ps) >= MIN_WORD_P and float(np.mean(ps)) >= MEAN_WORD_P


def edges_quiet(y, sr):
    edge = int(EDGE_SEC * sr)
    if len(y) < 4 * edge:
        return False
    body = np.sqrt(np.mean(y ** 2)) + 1e-9
    return max(np.sqrt(np.mean(y[:edge] ** 2)), np.sqrt(np.mean(y[-edge:] ** 2))) <= body * EDGE_RATIO


def main_speaker_centroid(embs):
    """Kanal genelinde en baskin ses: ortalamaya en yakin %60 ile tekrar tekrar ortalama."""
    e = np.asarray(embs, dtype=np.float64)
    e = e / (np.linalg.norm(e, axis=1, keepdims=True) + 1e-9)
    c = e.mean(0)
    for _ in range(CENTROID_ROUNDS):
        sims = e @ (c / (np.linalg.norm(c) + 1e-9))
        keep = sims >= np.quantile(sims, 1 - CENTROID_KEEP)
        c = e[keep].mean(0)
    return c / (np.linalg.norm(c) + 1e-9)


def calm_mask(f0, spread):
    """Kisinin kendi perde dagilimina gore sakin parcalar (ust ceyrek = bagirma/heyecan atilir)."""
    f0, spread = np.asarray(f0, float), np.asarray(spread, float)
    if len(f0) < 8:
        return np.ones(len(f0), bool)
    return (f0 <= np.percentile(f0, CALM_F0_PCT)) & (spread <= np.percentile(spread, CALM_SPREAD_PCT))


def pitch_stats(y16):
    import torch
    import torchaudio
    p = torchaudio.functional.detect_pitch_frequency(torch.from_numpy(y16), 16000).numpy()
    p = p[(p > 60) & (p < 500)]
    if len(p) < 10:
        return 999.0, 999.0
    return float(np.median(p)), float(np.percentile(p, 90) - np.percentile(p, 10))


def build(work, ecapa_dir, log=print):
    import soundfile as sf
    import torch
    import torchaudio
    from speechbrain.inference.speaker import EncoderClassifier
    from speechbrain.utils.fetching import LocalStrategy
    enc = EncoderClassifier.from_hparams('speechbrain/spkrec-ecapa-voxceleb', savedir=ecapa_dir,
                                         local_strategy=LocalStrategy.COPY, run_opts={'device': 'cpu'})
    stats = dict(aday=0, kisa_uzun=0, belirsiz=0, kesik_kenar=0, baska_ses=0, heyecanli=0)
    cands = []
    for tj in sorted(glob.glob(os.path.join(work, 'tr', '*.json'))):
        vid = os.path.splitext(os.path.basename(tj))[0]
        wav = os.path.join(work, 'wav', vid + '.wav')
        if not os.path.exists(wav):
            continue
        audio, sr = sf.read(wav, dtype='float32')
        for k, u in enumerate(utterances(json.load(open(tj, encoding='utf-8'))['segs'])):
            stats['aday'] += 1
            a, b = max(0.0, u[0]['s'] - PAD), u[-1]['e'] + PAD
            if not MIN_S <= b - a <= MAX_S + 0.5:
                stats['kisa_uzun'] += 1
                continue
            if not text_ok(u):
                stats['belirsiz'] += 1
                continue
            y = audio[int(a * sr):int(b * sr)]
            if not edges_quiet(y, sr):
                stats['kesik_kenar'] += 1
                continue
            y16 = torchaudio.functional.resample(torch.from_numpy(y), sr, 16000).numpy()
            emb = enc.encode_batch(torch.from_numpy(y16)[None]).squeeze().numpy()
            f0, sp = pitch_stats(y16)
            cands.append(dict(id='%s_%04d' % (vid, k), video=vid, a=a, b=b, emb=emb, f0=f0, spread=sp,
                              text=' '.join(w['w'].strip() for w in u)))
        log('ayiklandi %s (%d aday)' % (vid, len(cands)))
    if not cands:
        raise SystemExit('Kullanilabilir konusma bulunamadi.')
    cen = main_speaker_centroid([c['emb'] for c in cands])
    np.save(os.path.join(work, 'centroid.npy'), cen.astype(np.float32))
    mine = []
    for c in cands:
        c['sim'] = float(np.dot(c['emb'], cen) / (np.linalg.norm(c['emb']) + 1e-9))
        if c['sim'] < SPEAKER_MIN_SIM:
            stats['baska_ses'] += 1
        else:
            mine.append(c)
    keep = calm_mask([c['f0'] for c in mine], [c['spread'] for c in mine])
    stats['heyecanli'] = int((~keep).sum())
    rows = [c for c, k in zip(mine, keep) if k]
    write_outputs(work, rows, stats, log)
    return stats


def write_outputs(work, rows, stats, log):
    import soundfile as sf
    os.makedirs(os.path.join(work, 'clips'), exist_ok=True)
    vids = sorted({r['video'] for r in rows})
    val_vid = vids[-1] if len(vids) > 3 else None
    n_val, total = 0, 0.0
    cache = {}   # bellek dostu: videonun sesi yalnizca yazarken bir kez okunur
    with open(os.path.join(work, 'train.jsonl'), 'w', encoding='utf-8') as ft, \
            open(os.path.join(work, 'val.jsonl'), 'w', encoding='utf-8') as fv:
        for r in sorted(rows, key=lambda x: x['video']):
            if r['video'] not in cache:
                cache.clear()
                cache[r['video']] = sf.read(os.path.join(work, 'wav', r['video'] + '.wav'), dtype='float32')
            audio, sr = cache[r['video']]
            y = audio[int(r['a'] * sr):int(r['b'] * sr)]
            path = os.path.join(work, 'clips', r['id'] + '.wav')
            sf.write(path, y, sr)
            total += len(y) / sr
            is_val = r['video'] == val_vid and n_val < VAL_MAX
            n_val += is_val
            (fv if is_val else ft).write(json.dumps({'audio': path, 'text': vt.prepare(r['text'], {})}, ensure_ascii=False) + '\n')
    stats.update(parca=len(rows), saat=round(total / 3600, 2), dogrulama=n_val)
    json.dump(stats, open(os.path.join(work, 'veri_rapor.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    log('veri hazir: %d parca, %.2f saat' % (len(rows), total / 3600))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--work', required=True)
    ap.add_argument('--ecapa', required=True, help='konusmaci modeli klasoru')
    a = ap.parse_args()
    print(json.dumps(build(a.work, a.ecapa), ensure_ascii=False))


if __name__ == '__main__':
    main()
