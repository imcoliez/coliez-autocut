"""Sesimi ogren: Turkce ses modelini kullanicinin sesiyle ince ayarlar (LoRA).

  python voice_train.py --work <calisma_klasoru> --base <kizagan_model> --trainer <train_voxcpm_finetune.py>
                        [--steps 600] [--out <profil>/lora]

Girdi: voice_dataset.py ciktisi (train.jsonl, val.jsonl).
8 GB ekran kartina sigacak ayarlar: batch 1, gradyan biriktirme 4, LoRA r32.
Yarim kalirsa ayni komut kaldigi yerden surer (egitici 'latest' klasorunden devam eder).
Bitince dogrulama kaybi en dusuk adim secilir ve <out> klasorune kopyalanir.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
try:
    sys.stdout.reconfigure(encoding='utf-8'); sys.stderr.reconfigure(encoding='utf-8')
except Exception:
    pass

STEPS_PER_HOUR = 600       # veri saati basina adim (en az/en cok sinirli)
MIN_STEPS, MAX_STEPS = 400, 1500
SAVE_EVERY = 100


def default_steps(hours):
    return int(min(MAX_STEPS, max(MIN_STEPS, round(hours * STEPS_PER_HOUR / SAVE_EVERY) * SAVE_EVERY)))


def yaml_text(base, work, steps):
    q = lambda p: p.replace('\\', '/')  # noqa: E731
    return '\n'.join([
        'pretrained_path: ' + q(base),
        'train_manifest: ' + q(os.path.join(work, 'train.jsonl')),
        'val_manifest: ' + q(os.path.join(work, 'val.jsonl')),
        'sample_rate: 16000', 'out_sample_rate: 48000',
        'batch_size: 1', 'grad_accum_steps: 4', 'num_workers: 0',
        'num_iters: %d' % steps, 'max_steps: %d' % steps,
        'log_interval: 10', 'valid_interval: %d' % SAVE_EVERY, 'save_interval: %d' % SAVE_EVERY,
        'learning_rate: 0.0001', 'weight_decay: 0.01', 'warmup_steps: 30',
        'max_batch_tokens: 4096', 'max_grad_norm: 1.0',
        'save_path: ' + q(os.path.join(work, 'ckpt')), 'tensorboard: ""',
        'lambdas:', '  loss/diff: 1.0', '  loss/stop: 1.0',
        'lora:', '  enable_lm: true', '  enable_dit: true', '  enable_proj: false',
        '  r: 32', '  alpha: 32', '  dropout: 0.0', ''])


VAL_RE = re.compile(r'\[val\] step (\d+): loss/total: ([0-9.]+)')
TRAIN_RE = re.compile(r'\[train\] step (\d+):')


def parse_val(log_text):
    """Egitim gunlugunden {adim: dogrulama_kaybi}."""
    return {int(m.group(1)): float(m.group(2)) for m in VAL_RE.finditer(log_text)}


def best_step(vals, available):
    """Kaydi bulunan adimlar arasindan dogrulama kaybi en dusuk olan (0. adim haric)."""
    cand = [(v, s) for s, v in vals.items() if s in available and s > 0]
    if not cand:
        return max(available) if available else None
    return min(cand)[1]


def checkpoints(ckpt_dir):
    out = {}
    if os.path.isdir(ckpt_dir):
        for d in os.listdir(ckpt_dir):
            m = re.fullmatch(r'step_(\d+)', d)
            if m and os.path.exists(os.path.join(ckpt_dir, d, 'lora_weights.safetensors')):
                out[int(m.group(1))] = os.path.join(ckpt_dir, d)
    return out


def train(a):
    rep = json.load(open(os.path.join(a.work, 'veri_rapor.json'), encoding='utf-8'))
    steps = a.steps or default_steps(rep.get('saat', 1.0))
    cfg = os.path.join(a.work, 'egitim.yaml')
    open(cfg, 'w', encoding='utf-8').write(yaml_text(a.base, a.work, steps))
    env = dict(os.environ, HF_HUB_OFFLINE='1', MIOPEN_FIND_MODE='FAST', PYTHONIOENCODING='utf-8')
    log_path = os.path.join(a.work, 'egitim_log.txt')
    print('PROGRESS ' + json.dumps({'asama': 'egitim', 'adim': 0, 'toplam': steps}), flush=True)
    with open(log_path, 'a', encoding='utf-8') as log:
        p = subprocess.Popen([sys.executable, '-u', a.trainer, '--config_path', cfg], cwd=a.work, env=env,
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf-8',
                             errors='replace')
        for line in p.stdout:
            log.write(line)
            m = TRAIN_RE.search(line)
            if m:
                print('PROGRESS ' + json.dumps({'asama': 'egitim', 'adim': int(m.group(1)), 'toplam': steps}),
                      flush=True)
        if p.wait() != 0:
            raise SystemExit('Egitim hata verdi; ayrintilar: ' + log_path)
    vals = parse_val(open(log_path, encoding='utf-8', errors='replace').read())
    cks = checkpoints(os.path.join(a.work, 'ckpt'))
    s = best_step(vals, set(cks))
    if s is None:
        raise SystemExit('Kayitli egitim adimi bulunamadi.')
    if os.path.isdir(a.out):
        shutil.rmtree(a.out)
    shutil.copytree(cks[s], a.out)
    json.dump({'adim': s, 'dogrulama': vals.get(s), 'toplam_adim': steps, 'veri': rep},
              open(os.path.join(a.out, 'egitim_bilgi.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('PROGRESS ' + json.dumps({'asama': 'tamam', 'adim': s, 'dogrulama': vals.get(s)}), flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--work', required=True)
    ap.add_argument('--base', required=True)
    ap.add_argument('--trainer', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--steps', type=int, default=0)
    train(ap.parse_args())


if __name__ == '__main__':
    main()
