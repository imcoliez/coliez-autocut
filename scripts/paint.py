"""Kapak resmi: videonun karesinden yola cikip yerel resim yapay zekasiyla (FLUX.2 klein 4B, stable-diffusion.cpp) kapak cizer.

Oyunu ezberden degil verilen kareden cizer: oyun adi bos ya da hic duyulmamis olsa da calisir.
Butun yollar --root (runtime/paint) klasorune gore ve ASCII'dir; kullanici adinda Turkce harf olan bilgisayarda da sorun cikmaz.

Girdi (--input, --root/work altinda): {"w": 1024, "h": 576, "items": [{"ref": "r0.jpg", "look": "kahraman", "seed": 1, "out": "o0.png", "mask": "m0.png"}]}
Cikti: her resim bitince work altina yazilir ve PROGRESS {"asama":"kapak_resmi","sira","toplam","dosya"} basilir.
Hicbir resim cizilemezse cikis kodu 1; bir kismi cizildiyse 0 (panel eksiklerde videodaki kareyi kullanir).
"""
import argparse
import json
import os
import re
import subprocess
import sys
import threading
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vram  # noqa: E402
import job_object  # noqa: E402

MODELS = {'dit': 'models/flux2-klein-4b-Q4_K_M.gguf', 'text': 'models/qwen3-4b-Q4_K_M.gguf', 'vae': 'models/flux2-vae.safetensors'}
EXE = 'bin/sd-cli.exe'
REF_LONG = 640        # kaynak karenin uzun kenari (olcum, RX 7600: 1024x576 + 768 -> 48 sn, 896x512 + 640 -> 19 sn, ayrinti ayni; 512'de ayrinti kayboluyor)
STEPS = 4             # model 4 adima gore damitilmis
MASK_STEPS = 4        # 2 adimda karakterin kafasi / kolu eksik cikiyor (denendi)
MIN_GB, MAX_GB, DEF_GB = 1.5, 10.0, 3.0
FIRST_WAIT, NEXT_WAIT = 300, 180   # sn: ilk resim (modeller yuklenir) / sonraki resimler; asilirsa takildi say
FREE_WAIT, FREE_WANT = 4.0, 4600   # sn, MiB: yazi modelinin kapanmasi icin beklenen sure / bu kadar yer varsa beklenmez
SAFE = re.compile(r'(?!\.+$)[\w.-]+', re.ASCII)   # fullmatch ile: '.', '..' ve satir sonu gecmez

# Durus, yon ve kamera korunur: gormedigi yeri uydurunca kafa ters, kol bacak bozuk cikiyordu. Karaktere yakinlasmayi panel kareyi kirparak yapar (js/subject.js).
# Oyuncunun karakteri oyundakiyle ayni kalmali. Bu yuzden tek tek esya adi (zirh, silah, kask, sakal...) ya da 'kar' gibi bir ad YAZILMAZ:
# yazilan sey resimde yokken bile ekleniyor (denendi: 'helmet' yazinca herkese kask takti). Oyunun cizimine uy denmez: plastik oyuncak gibi oluyor.
KEEP = ('as if a real camera had filmed the same moment. Keep the same camera angle and framing. '
        'Every person keeps exactly the same pose, position and direction as in the screenshot, with exactly the same head, hair, clothes and equipment in the same shapes and colors. '
        '{who}'
        'No other person is added. '
        'Everything a person holds or carries is copied from the screenshot; nothing else is added to the hands, body or head. '
        'Same place, same ground, same surroundings and same weather as in the picture. {light} '
        'Natural human anatomy, every person has one head, two arms and two legs in natural positions. Natural skin, real fabric, extremely detailed realistic textures. '
        'The whole picture is bright, colorful and easy to read at small size. '
        'Remove every menu, button, speech bubble, health bar, minimap, icon, cursor, colored outline and all text. '
        'Leave out any pasted photo or webcam picture. No text, no letters, no logo, no watermark.')
# Yalnizca panel karede arkadan gorunen kel bir bas bulduysa (js/subject.js bareHead). Herkese yazilinca sacli ve yuzu donuk olanlar da kel ve arkasi donuk cikti.
BALD = ('The main character is seen from behind and is still seen from behind, with only the back of the head visible and the head not turned. '
        'The head is completely bald with bare skin, no hair is added. ')
# Karede kimse yoksa (manzara, harita, arac): insan sozu gecince model adam uyduruyor, o yuzden ayri tarif
EMPTY = ('as if a real camera had filmed the same place. Keep the same camera angle and framing. Nobody and nothing is added: no new person, no new object. '
         'Every figure, creature, vehicle, machine and object that is already in the picture stays the same, in the same shape, color, size and position. '
         'Same place, same ground, same buildings, same surroundings and same weather as in the picture. {light} '
         'Extremely detailed realistic textures. The whole picture is bright, colorful and easy to read at small size. '
         'Remove every menu, button, speech bubble, health bar, minimap, icon, cursor, colored outline and all text. '
         'Leave out any pasted photo or webcam picture. No text, no letters, no logo, no watermark.')
# YouTube cogunlukla karanlik temada gezilir: aydinlik ve canli kapak one cikar. Yalnizca 'gece' koyudur.
LOOKS = {
    'aksiyon': 'Action moment: the background behind the main character is softly blurred by fast motion, small golden sparks fly through the air, '
               'the main character is brightly lit, bright vivid colors.',
    'kahraman': 'Very bright and vivid: strong clean light on the main character, warm glowing rim light, bright colorful softly blurred background, saturated cheerful film colors.',
    'destan': 'Bright epic mood: powerful golden backlight flooding the picture with light, light rays, many small glowing orange sparks flying through the air, light smoke, '
              'main character brightly lit, vivid colors.',
    'gece': 'Night scene that is still easy to see: bright moonlight, light fog, strong warm light glowing on the main character, high contrast.',
    'temiz': 'Bright clean even light, crisp details, fresh vivid natural colors, airy feeling.',
    'film': 'Bright golden hour, warm low sun behind the scene, glowing haze, shallow depth of field, main character well lit, rich warm colors.',
    'soguk': 'Bright crisp blockbuster colors: clear blue tones in the background, warm orange highlights on the main character, main character brightly lit.',
    'yakin': 'Bright portrait light on the main character, colorful strongly blurred background, glowing light edge around the character, vivid colors.',
}
# Kimse yokken tarz isigi (altin gunes, sis, kivilcim) yeri degistiriyor: ayda gun batimi ve cimen cikti. Yerin kendi isigi kalir, yalnizca canlanir
SCENE_LIGHT = ('Keep the same light sources, the same sky and the same time of day as in the picture, only brighter, cleaner and more vivid, with rich contrast. '
               'If the sky is black, it stays black; if this is a room, it stays the same room.')
# Kullanicinin panelde yazdigi istek (scripts/cover_wish.py Ingilizceye cevirir): elde olan kapak resmi degistirilir
WISH = ('Edit this picture: {wish} Everything that is not mentioned stays exactly the same: the same camera angle, the same people with exactly the same pose, position, '
        'direction, clothes and face, the same place. Natural human anatomy, every person has one head, two arms and two legs in natural positions. '
        'The result looks like one real photorealistic film frame with matching light and shadows, clear and bright enough to read at small size. '
        'No text, no letters, no logo, no watermark.')
WISH_MAX = 400
# Karakteri ayirma: ayni model, kucuk boyda yesil perde (yazi karakterin arkasina girebilsin)
MASK = ('Keep every person in the foreground exactly as they are, at the same position and size, with their head, hair, hands and the things they hold, '
        'and replace everything else in the picture with one flat, solid, pure bright green color like a green screen. '
        'Buildings, ground, sky, plants, objects and tiny people far away also become green. '
        'If there is no person, keep only the main vehicle or animal. No shadows, no ground.')
MASK_LONG = 512
# Karaktere yakinlasinca cevre gorunmez olur ve uydurulur (karli yer orman oldu): butun kare ikinci resim olarak verilir
PLACE = ' The second picture shows the whole place where this moment happens. The place in the new picture is that same place, with the same ground, weather and season.'
PLACE_LONG = 512
# Cizmeden once: videodaki karede oyuncunun karakteri nerede? (kucuk ve hizli; sonucu js/subject.js okur)
FIND = ('Keep only the people whose head and body are visible, exactly as they are, at the same position and size, with their hair, hands and the things they hold, '
        'and replace everything else in the picture with one flat, solid, pure bright green color like a green screen. '
        'Buildings, ground, sky, plants, vehicles, objects, screen icons and tiny people far away also become green. '
        'Machines, containers, tools and weapons at the edge of the picture that no visible person holds also become green. '
        'If there is no person in the picture, the whole picture becomes flat green.')


def progress(**kw):
    sys.stdout.write('PROGRESS ' + json.dumps(kw, ensure_ascii=False) + '\n')
    sys.stdout.flush()


def prompt(look, empty=False, bald=False):
    # Oyun adi YAZILMAZ: model adi bildigi oyuna cevirip karede olmayan insan ve yer uyduruyor (ayda orta cag adamlari)
    light = SCENE_LIGHT if empty else LOOKS.get(look) or LOOKS['kahraman']
    return ('Turn this video game screenshot into a photorealistic frame of a big-budget film, '
            + (EMPTY if empty else KEEP).format(light=light, who=BALD if bald else ''))


def wish_prompt(text):
    """Istek komut metnine girer: kontrol isaretleri atilir, uzunluk sinirlanir; bos istek None."""
    t = re.sub(r'\s+', ' ', re.sub(r'[^\w \'&:;.,!%()+/-]', ' ', str(text or ''))).strip()[:WISH_MAX]
    return WISH.format(wish=t if t[-1] in '.!' else t + '.') if t else None


def ref_size(w, h, long=REF_LONG):
    """Kaynak karenin kullanilacak olcusu: uzun kenar `long`, iki kenar da 16'nin kati."""
    k = long / max(w, h)
    return max(16, round(w * k / 16) * 16), max(16, round(h * k / 16) * 16)


def script(job, work):
    """Butun resimleri tek seferde cizen DGL betigi: modeller bir kez yuklenir, ayni tarif bir kez okunur."""
    w, h = job['w'], job['h']
    rw, rh = ref_size(w, h, min(REF_LONG, max(w, h)))
    lit = json.dumps
    prompts = []
    for it in job['items']:
        it['prompt'] = FIND if it.get('find') else wish_prompt(it.get('wish')) or prompt(it.get('look'), bool(it.get('empty')), bool(it.get('bald'))) + (PLACE if it.get('place') else '')
        if it['prompt'] not in prompts:
            prompts.append(it['prompt'])
    jobs = ',\n        '.join(f'{{ref = {lit(work + "/" + it["ref"])}, seed = {int(it["seed"])}}}' for it in job['items'])
    texts = ',\n        '.join(lit(p) for p in prompts)
    wide = [it for it in job['items'] if it.get('place')]
    places = ',\n        '.join(f'{{ref = {lit(work + "/" + it["place"])}, seed = 1}}' for it in wide)
    pw, ph = ref_size(w, h, PLACE_LONG)
    # job.ref'in olcusu ayri: kirpilan kare buyuk, butun sahne kucuk okunur
    var_wide = f'    wide = [\n        {places}\n    ]\n' if wide else ''
    load_wide = f'    places = map(wide, process = reference, vae = vae, w = {pw}, h = {ph})\n' if wide else ''
    seen = lambda i, it: f'refs[{i}]' + (f', places[{wide.index(it)}]' if it.get('place') else '')
    mw, mh = ref_size(w, h, MASK_LONG)
    green = f'    green = encode_prompt(text, {lit(MASK)}, width = {mw}, height = {mh})\n' if any(it.get('mask') for it in job['items']) else ''
    body = ''.join(
        f'    l{i} = paint({int(it["seed"])}, model, vae, [{seen(i, it)}], conds[{prompts.index(it["prompt"])}], {w}, {h}, {STEPS})\n'
        f'    p{i} = vae_decode(vae, l{i})\n    image::save({lit(work + "/" + it["out"])}, p{i})\n'
        + (f'    m{i} = paint({int(it["seed"])}, model, vae, [shrink(p{i}, vae)], green, {mw}, {mh}, {MASK_STEPS})\n'
           f'    image::save({lit(work + "/" + it["mask"])}, vae_decode(vae, m{i}))\n' if it.get('mask') else '')
        for i, it in enumerate(job['items']))
    return f'''# version: 0.0.0
var {{
    jobs = [
        {jobs}
    ]
    texts = [
        {texts}
    ]
{var_wide}}}
fn reference(job, vae, w, h) {{
    pixels = image::to_f32(image::load(job.ref), channels = 3)
    small = tensor::interpolate(pixels, size = [w, h], mode = "bilinear")
    return vae_to_dit_latents(vae, vae_encode(vae, small, rng = make_rng("cuda", seed = job.seed)))
}}
fn shrink(picture, vae) {{
    small = tensor::interpolate(image::to_f32(picture, channels = 3), size = [{mw}, {mh}], mode = "bilinear")
    return vae_to_dit_latents(vae, vae_encode(vae, small, rng = make_rng("cuda", seed = 1)))
}}
fn condition(words, text) {{ return encode_prompt(text, words, width = {w}, height = {h}) }}
fn paint(seed, model, vae, refs, cond, w, h, steps) {{
    base = tensor::zeros(latent_shape(vae, width = w, height = h))
    predict = predictor(model, cond, ref_latents = refs, ref_index_mode = "increase")
    sigmas = make_sigmas(predict, latent = base, steps = steps, scheduler = "flux2")
    rng = make_rng("cuda", seed = seed)
    start = add_noise(predict, base, tensor::randn_like(base, rng = rng), sigma = sigmas[0])
    latent = sample(start, sigmas, predict = predict, method = "euler", rng = rng)
    return dit_to_vae_latents(vae, latent)
}}
fn main() {{
    vae = load_vae({lit(MODELS['vae'])}, family = "flux2_klein", params_backend = "cpu")
    text = load_text_encoder({lit(MODELS['text'])}, family = "flux2_klein", params_backend = "cpu")
    refs = map(jobs, process = reference, vae = vae, w = {rw}, h = {rh})
{load_wide}    conds = map(texts, process = condition, text = text)
{green}    model = load_dit({lit(MODELS['dit'])}, family = "flux2_klein", params_backend = "cpu")
{body}}}
'''


def stage(job):
    """Panelde gosterilecek adim: karakter araniyor mu, kapak mi ciziliyor"""
    return 'karakter' if job['items'][0].get('find') else 'kapak_resmi'


def budget(llama, freed=False):
    """Kartta gercekten bos olan yere gore kullanilacak bellek (GB)."""
    dev, used = vram.devices(llama) if llama else [], vram.used_mib()
    if len(dev) != 1 or used is None:
        return DEF_GB
    # yazi modeli az once kapandiysa yeri birkac saniyede bosalir; dolu sanilirsa butun kapaklar cok yavas cizilir
    until = time.monotonic() + (FREE_WAIT if freed else 0)
    while dev[0][0] - used - vram.MARGIN < FREE_WANT and time.monotonic() < until:
        time.sleep(0.4)
        used = min(used, vram.used_mib() or used)
    return round(max(MIN_GB, min(MAX_GB, (dev[0][0] - used - vram.MARGIN) / 1024)), 1)


def finished(path):
    """PNG tamamen yazildi mi (son blok IEND)"""
    try:
        with open(path, 'rb') as f:
            f.seek(-12, os.SEEK_END)
            return f.read()[4:8] == b'IEND'
    except OSError:
        return False


def paint(root, work, job, gb, total, before):
    """Bir deneme. Donus: (cizilen adet, son satirlar)"""
    name = f'{work}/kapak.dgl'
    with open(os.path.join(root, name), 'w', encoding='utf-8', newline='\n') as f:
        f.write(script(job, work))
    # suruculerin paylasilan belleğe tasirdigi hesap alani her adimi 5-20 kat yavaslatiyordu (RX 7600)
    env = dict(os.environ, GGML_VK_DISABLE_HOST_VISIBLE_VIDMEM='1')
    p = subprocess.Popen([os.path.join(root, EXE), '-M', 'dgl', '--script', name, '--max-vram', str(gb)], cwd=root, env=env,
                         stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                         creationflags=0x08000000 if sys.platform == 'win32' else 0)
    job_object.kill_with_parent(p)   # panel aniden kapanirsa ekran karti bosalsin
    tail = []

    def read():
        for line in iter(p.stdout.readline, b''):
            tail.append(line.decode('utf-8', 'replace').strip()[-300:])
            del tail[:-40]
    t = threading.Thread(target=read, daemon=True)
    t.start()
    done, last = 0, time.monotonic()
    outs = [os.path.join(root, work, it.get('mask') or it['out']) for it in job['items']]
    while True:
        ended = p.poll() is not None
        while done < len(outs) and finished(outs[done]):
            done, last = done + 1, time.monotonic()
            progress(asama=stage(job), sira=before + done, toplam=total, dosya=job['items'][done - 1]['out'], maske=job['items'][done - 1].get('mask', ''))
        if ended or done == len(outs):
            break
        if os.path.exists(os.path.join(root, work, 'ara')):   # sohbete yer aciliyor: kalanlari panel sonra yeniden ister
            tail.append('ara')
            break
        if time.monotonic() - last > (NEXT_WAIT if done else FIRST_WAIT):
            tail.append('zaman asimi')
            break
        time.sleep(0.2)
    try:
        p.wait(10 if done == len(outs) else 0.1)
    except subprocess.TimeoutExpired:
        p.kill()
        p.wait()
    t.join(2)
    return done, tail


def check(job):
    """Girdi panelden gelir ama yine de denetlenir: adlar klasorden cikamaz, olcu 16'nin kati."""
    items = job.get('items') if isinstance(job, dict) else None
    if not isinstance(items, list) or not items or not all(isinstance(it, dict) for it in items):
        raise ValueError('çizilecek kapak yok')
    for it in items:
        if not all(SAFE.fullmatch(str(it.get(k) or '')) for k in ('ref', 'out')) or not all(SAFE.fullmatch(str(it.get(k) or 'yok')) for k in ('mask', 'place')):
            raise ValueError('geçersiz dosya adı')
        it['seed'] = int(it.get('seed') or 1)
    for k in ('w', 'h'):
        job[k] = max(192, min(1536, round(int(job.get(k) or 0) / 16) * 16))
    return job


def run(root, work, job, llama, freed=False):
    missing = [f for f in [EXE, *MODELS.values()] if not os.path.exists(os.path.join(root, f))]
    if missing:
        raise RuntimeError('Kapak yapay zekâsı kurulu değil.')
    total, done, tail = len(job['items']), 0, []
    progress(asama=stage(job), sira=0, toplam=total)
    gb = budget(llama, freed)
    for _ in range(3):   # bellek yetmezse kalan resimler daha az bellekle yeniden denenir
        got, tail = paint(root, work, dict(job, items=job['items'][done:]), gb, total, done)
        done += got
        if done == total:
            break
        if os.path.exists(os.path.join(root, work, 'ara')):
            progress(asama='ara', cizilen=done)
            return done
        if gb <= MIN_GB:
            break
        gb = round(max(MIN_GB, gb * 0.6), 1)
    # resim saglam ama karakterin kalibi cizilemedi (bellek): kapak yine kullanilir, yalnizca yazi onde kalir
    while done < total and finished(os.path.join(root, work, job['items'][done]['out'])):
        done += 1
        progress(asama=stage(job), sira=done, toplam=total, dosya=job['items'][done - 1]['out'], maske='')
    if not done:
        sys.stderr.write('\n'.join(tail[-8:]) + '\n')
        raise RuntimeError('Kapak resmi çizilemedi.')
    return done


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', required=True)
    ap.add_argument('--work', required=True, help='--root altinda, or. work/abc')
    ap.add_argument('--input', required=True)
    ap.add_argument('--llama', default='')
    ap.add_argument('--freed', action='store_true', help='yazi modeli az once kapatildi: bellegin bosalmasi beklenir')
    a = ap.parse_args(argv)
    try:
        if not all(SAFE.fullmatch(p) for p in a.work.split('/')):
            raise ValueError('geçersiz klasör')
        with open(a.input, encoding='utf-8') as f:
            job = check(json.load(f))
        n = run(os.path.abspath(a.root), a.work, job, a.llama, a.freed)
        progress(asama='tamam', cizilen=n)
        return 0
    except (OSError, ValueError, RuntimeError) as e:
        progress(asama='hata', mesaj=str(e))
        return 1


if __name__ == '__main__':
    sys.exit(main())
