"""Giris hikayesi yazdirma: tamamen yerel (llama.cpp + Qwen3/Gemma), internet gerekmez.

  python story_write.py --transcript <fw_transcribe.json> --out <hikaye.json> --llama <llama-server.exe>
         --model <gguf> [--seconds 40] [--game "GTA 5"] [--title "..."] [--episode 3] [--cta az|normal|kapali]
         [--style <kullanicinin_cumleleri.txt>] [--info <oyun_ozeti.txt>] [--creator "Coliez"]
  --creator: bagli kanalin sahibinin adi (selamda gecer). Bos = isimsiz selam ("Merhabalar, hoş geldiniz.").

Iki asama:
  1 olaylar : transkript zamanli satirlara indirgenir, parca parca modelden olay listesi (JSON) alinir.
              Her olay videodaki saniyesiyle gelir -> anlatim o anla senkron okunur.
  2 giris   : olaylardan kanca + iddia + selam + ozet + espri + (istenirse) tek dogal cagri + kapanis.
              Birden fazla aday yazilir, story_text.check denetiminden gecen en iyisi secilir.
Cikti: {"metin", "cumleler":[{"metin","cagri"}], "olaylar":[{"t","olay","tur"}], "sure_sn", "deneme"}
Ilerleme: "PROGRESS {json}".
"""
import argparse
import json
import os
import re
import socket
import subprocess
import sys
try:
    sys.stdout.reconfigure(encoding='utf-8'); sys.stderr.reconfigure(encoding='utf-8')
except Exception:
    pass
import time
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import story_text as st  # noqa: E402

CANDIDATES = 3
MAX_ROUNDS = 3
CTX = 12288
CTX_CPU = 8192               # CPU'da kucuk baglam: RAM ve hiz icin
SERVER_WAIT_SEC = 300        # ekran kartinda modelin acilmasi icin duvar saati siniri
SERVER_WAIT_CPU_SEC = 900    # CPU'da buyuk model RAM'e yavas yuklenir
FROZEN_GAP_SEC = 10          # tek turda bundan uzun gecen sure: surec (nazik mod) dondurulmus, sayilmaz
WAIT_HARD_FACTOR = 3         # donma sayilmasa da acilis toplamda limitin 3 katini gecemez
REQ_TIMEOUT = 900
REQ_RETRIES = 3

EVENT_SCHEMA = {
    'type': 'object',
    'properties': {'olaylar': {'type': 'array', 'items': {
        'type': 'object',
        'properties': {'t': {'type': 'string'}, 'olay': {'type': 'string'},
                       'tur': {'type': 'string', 'enum': ['komik', 'dramatik', 'aksiyon', 'normal']}},
        'required': ['t', 'olay', 'tur']}}},
    'required': ['olaylar']}

EVENT_PROMPT = """Aşağıda bir Türk oyun YouTube videosunun zaman damgalı konuşma dökümünün bir parçası var.{WHO}
OYUN: {GAME}
{INFO}
Bu parçada GERÇEKTEN olan oyun olaylarını çıkar: ne yapıldı, ne oldu, kime ne oldu. Maç tabanlı oyunlarda (PUBG gibi) iniş, eşya toplama, çatışma, daire, final gibi maç akışını yakala.
Kurallar: yalnızca dökümde geçenleri yaz, uydurma. Her olay tek kısa cümle, "biz" dili, şimdiki zaman. Zaman damgasını dökümdeki satırdan al (m:ss).
tur: komik (gülünç an, saçma hata, espri), dramatik (kayıp, ihanet, gerilim), aksiyon (çatışma, kaçış), normal.
En fazla {N} olay.

DÖKÜM:
{TEXT}"""

INTRO_PROMPT = """{PERSONA} Videonun en başında kanal sahibinin kendi sesiyle okunacak bir GİRİŞ HİKAYESİ yazacaksın. Amaç izleyicinin videoyu kapatmaması.

OYUN: {GAME}{EPISODE}
VİDEO BAŞLIĞI: {TITLE} (videonun asıl olayı budur; kanca ve kapanış buna bağlansın)
UZUNLUK: yaklaşık {WORDS} kelime (okununca {SECONDS} saniye). Daha uzun yazma.

YAPI:
1. Kanca (1-2 cümle): en dramatik ya da en komik andan, olayın ortasından başla. Sonucu söyleme.
2. İddia (1-2 cümle): "Normalde ... ama biz ..." ya da "Her şey güzel gidiyordu, ta ki ..." karşıtlığı.
3. Selam, aynen şu cümle: "{GREETING}"
4. Özet: olayları sırayla, hızlı, "biz" dili ve şimdiki zaman. Arada olayı günlük hayattan bir benzetmeye bağlayan kısa bir espri (esnaf pazarlığı, okul, mahalle, trafik, futbol gibi); espri hep videodaki gerçek bir olaya dayansın.
{CTA_RULE}
5. Kapanış (tek cümle): merakta bırak, videoya geç.

KONUŞMA DİLİ: kitap gibi değil, arkadaşına anlatır gibi. Kısa cümleler (en fazla 12 kelime). Aşağıdaki gerçek cümlelerin rahatlığında yaz (yani, bak, ya, falan serbest). Yazı dili kelimesi yok: adeta, nitekim, oldukça, böylelikle, dolayısıyla.
KANAL SAHİBİNİN GERÇEK CÜMLELERİ:
{STYLE}

YASAKLAR: emoji, başlık, madde, tırnak, parantez, sahne notu, küfür yok. Olaylarda olmayan kişi, yer, isim uydurma. Sayıları rakamla yazabilirsin. İzleyiciye "sen" diye değil "siz" ya da "arkadaşlar" diye hitap et.

OLAYLAR (videodan çıkarıldı, zamanlarıyla):
{EVENTS}

Yalnızca okunacak metni yaz."""

REVISE_PROMPT = """Aşağıda bir oyun videosunun olayları ve o video için yazılmış bir giriş taslağı var. Taslağı bir YouTube editörü gibi düzelt:
- Anlamsız, yarım ya da olaylarla ilgisi olmayan cümleleri çıkar ya da olaylara göre düzelt.
- Olaylarda olmayan bir şey kalmasın. Sıra mantıklı olsun: kanca, karşıtlık, selam, olaylar, kapanış.
- "{GREETING}" cümlesi aynen kalsın. {NAME_RULE}
- Çağrı cümlesi (abone/beğeni/yorum) varsa tek ve doğal kalsın, yoksa ekleme.
- Konuşma dili ve kısa cümleler kalsın, uzunluk yaklaşık {WORDS} kelime.
- Son cümle merakta bıraksın ve videoya geçsin.

OLAYLAR:
{EVENTS}

TASLAK:
{DRAFT}

Yalnızca düzeltilmiş metni yaz."""

CTA_RULES = {
    'kapali': 'Abone, beğeni ya da yorum İSTEME.',
    'az': ('Selamdan sonra uygun bir yerde TEK bir doğal çağrı cümlesi ekle: abone olmayı ya da beğeniyi kısa ve '
           'sebepli iste, ya da konuya bağlı bir soru sorup yorumlara yazmalarını iste. Baydırmasın ama net duyulsun. '
           'Başka çağrı cümlesi olmasın.'),
    'normal': ('Bir ya da iki doğal çağrı cümlesi ekle (biri abone/beğeni, biri konuya bağlı yorum sorusu olabilir); '
               'art arda koyma, baydırmasın ama net duyulsun.'),
}


def persona(creator):
    """Modelin rolu: kanal bagliysa sahibinin adiyla, degilse isimsiz."""
    name = st.creator_name(creator)
    if name:
        return 'Sen Türk oyun YouTube içerik üreticisi %s için çalışan bir senaristsin.' % name
    return 'Sen bir Türk oyun YouTube kanalının senaristisin.'


def name_rule(creator):
    name = st.creator_name(creator)
    return ('Selam dışında başka yerde Ben %s deme, ismini tekrar yazma.' % name) if name else 'Başka yerde selam verme, kendine isim uydurma.'


def allowed_names(creator):
    """Denetimde uydurma sayilmayacak isimler: kanal sahibinin adi ve okunus sozlugundeki karsiligi."""
    name = st.creator_name(creator)
    if not name:
        return []
    out = [name] + name.split()
    try:
        import voice_text  # noqa: PLC0415 - kanal sahibinin okunusu metne gecerse uydurma sayilmasin
        out += list(voice_text.creator_lex(name).values())
    except Exception:  # noqa: BLE001 - sozluk yoksa yalnizca ad
        pass
    return out


def cpu_server(exe):
    """CPU yedegi: kurulumun yazdigi llama_cpu.txt (CPU derlemesi) varsa o, yoksa ayni exe -ngl 0 ile."""
    la = os.environ.get('LOCALAPPDATA') or os.path.join(os.path.expanduser('~'), 'AppData', 'Local')
    try:
        with open(os.path.join(la, 'ColiezAutoCut', 'runtime', 'llama_cpu.txt'), encoding='utf-8-sig') as f:
            p = f.read().strip()
        if p and os.path.isfile(p):
            return p
    except OSError:
        pass
    return exe


def free_port():
    s = socket.socket()
    s.bind(('127.0.0.1', 0))
    p = s.getsockname()[1]
    s.close()
    return p


def kill_with_parent(proc):
    """Windows: llama-server'i bir Job Object'e baglar; python olurse (Durdur, cokme) o da kapanir.
    Olmazsa (Windows degil, ctypes hatasi) sessizce devam edilir: close() yine kapatir. Donus: job tutamaci ya da None."""
    if os.name != 'nt':
        return None
    try:
        import ctypes
        from ctypes import wintypes
        k32 = ctypes.WinDLL('kernel32', use_last_error=True)

        class LimitInfo(ctypes.Structure):
            _fields_ = [('PerProcessUserTimeLimit', ctypes.c_int64), ('PerJobUserTimeLimit', ctypes.c_int64),
                        ('LimitFlags', wintypes.DWORD), ('MinimumWorkingSetSize', ctypes.c_size_t),
                        ('MaximumWorkingSetSize', ctypes.c_size_t), ('ActiveProcessLimit', wintypes.DWORD),
                        ('Affinity', ctypes.c_size_t), ('PriorityClass', wintypes.DWORD),
                        ('SchedulingClass', wintypes.DWORD)]

        class IoCounters(ctypes.Structure):
            _fields_ = [(n, ctypes.c_uint64) for n in ('ReadOperationCount', 'WriteOperationCount', 'OtherOperationCount',
                                                       'ReadTransferCount', 'WriteTransferCount', 'OtherTransferCount')]

        class ExtLimitInfo(ctypes.Structure):
            _fields_ = [('BasicLimitInformation', LimitInfo), ('IoInfo', IoCounters),
                        ('ProcessMemoryLimit', ctypes.c_size_t), ('JobMemoryLimit', ctypes.c_size_t),
                        ('PeakProcessMemoryUsed', ctypes.c_size_t), ('PeakJobMemoryUsed', ctypes.c_size_t)]

        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000
        JOB_OBJECT_EXTENDED_LIMIT_INFORMATION = 9
        k32.CreateJobObjectW.restype = wintypes.HANDLE
        k32.CreateJobObjectW.argtypes = [ctypes.c_void_p, wintypes.LPCWSTR]
        k32.SetInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
        k32.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
        job = k32.CreateJobObjectW(None, None)
        if not job:
            return None
        info = ExtLimitInfo()
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        if not k32.SetInformationJobObject(job, JOB_OBJECT_EXTENDED_LIMIT_INFORMATION, ctypes.byref(info),
                                           ctypes.sizeof(info)) or                 not k32.AssignProcessToJobObject(job, wintypes.HANDLE(int(proc._handle))):
            k32.CloseHandle(wintypes.HANDLE(job))
            return None
        return job  # tutamac surec boyunca acik kalir; python kapaninca isletim sistemi kapatir, job oldurur
    except Exception:  # noqa: BLE001 - koruma yoksa da calisir
        return None


class Llm:
    """llama-server'i baslatir; ekran kartinda (Vulkan) acilmazsa bir kez CPU ile yeniden dener."""

    def __init__(self, exe, model, gpu_layers=-1):
        self.proc = None
        self.exe, self.model = exe, model
        self.cpu = gpu_layers == 0
        try:
            self._start(exe, model, gpu_layers)
        except Exception as first:  # noqa: BLE001 - surucu/bellek sorunu: CPU yedegi
            if self.cpu:
                raise
            try:
                self._to_cpu()
            except Exception as second:  # noqa: BLE001
                raise RuntimeError('%s CPU ile de olmadi: %s' % (first, second)) from second

    def _to_cpu(self):
        """Ekran kartindaki sunucuyu birakip CPU derlemesiyle yeniden acar."""
        self.close()
        self.cpu = True
        progress(asama='model_yukleniyor', cpu=True)
        self._start(cpu_server(self.exe), self.model, 0)

    def _start(self, exe, model, gpu_layers):
        self.port = free_port()
        env = dict(os.environ, GGML_VK_DISABLE_HOST_VISIBLE_VIDMEM='1')
        ctx = CTX_CPU if self.cpu else CTX
        cmd = [exe, '-m', model, '--port', str(self.port), '--host', '127.0.0.1', '-c', str(ctx), '-np', '1', '--no-webui']
        if gpu_layers >= 0:  # verilmezse llama.cpp ekran kartinin bos bellegine gore katmanlari kendisi sigdirir
            cmd += ['-ngl', str(gpu_layers)]
        flags = getattr(subprocess, 'CREATE_NO_WINDOW', 0)
        self.proc = subprocess.Popen(cmd, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                     creationflags=flags)
        self._job = kill_with_parent(self.proc)
        try:
            self._wait(SERVER_WAIT_CPU_SEC if self.cpu else SERVER_WAIT_SEC)
        except BaseException:
            self.close()  # acilamadiysa sunucu arkada asili kalmasin
            raise

    def _wait(self, limit):
        # duvar saati siniri; ama nazik modda surecler oyun sirasinda dondurulursa (tek turda FROZEN_GAP_SEC'ten uzun
        # bosluk) o sure sayilmaz, yoksa oyundan donunce bosuna zaman asimi olurdu
        # mutlak ust sinir: donma sayilmasa bile toplam duvar saati WAIT_HARD_FACTOR x limit'i gecemez
        waited, last = 0.0, time.monotonic()
        hard_end = last + limit * WAIT_HARD_FACTOR
        while waited < limit and time.monotonic() < hard_end:
            if self.proc.poll() is not None:
                raise RuntimeError('Yazi modeli baslatilamadi.')
            try:
                with urllib.request.urlopen('http://127.0.0.1:%d/health' % self.port, timeout=3) as r:
                    if r.status == 200:
                        return
            except Exception:  # noqa: BLE001 - model yuklenirken 503 / baglanti reddi
                time.sleep(1)
            now = time.monotonic()
            step, last = now - last, now
            waited += step if step < FROZEN_GAP_SEC else 1.0
        raise RuntimeError('Yazi modeli zamaninda acilmadi.')

    def chat(self, prompt, temp, max_tokens, schema=None, seed=0, repeat=1.05):
        body = {'messages': [{'role': 'user', 'content': prompt}], 'temperature': temp, 'top_p': 0.92,
                'repeat_penalty': repeat, 'max_tokens': max_tokens, 'seed': seed,
                'chat_template_kwargs': {'enable_thinking': False}}
        if schema:
            body['response_format'] = {'type': 'json_schema', 'json_schema': {'name': 'x', 'schema': schema}}
        data = json.dumps(body).encode('utf-8')
        fell_back = False
        attempt = 0
        while True:
            req = urllib.request.Request('http://127.0.0.1:%d/v1/chat/completions' % self.port, data,
                                         {'Content-Type': 'application/json'})
            try:
                with urllib.request.urlopen(req, timeout=REQ_TIMEOUT) as r:
                    return json.load(r)['choices'][0]['message']['content']
            except (TimeoutError, OSError):
                if self.proc.poll() is not None:
                    # sunucu yazarken oldu (ekran karti bellegi/surucu): bir kez CPU'da yeniden acip ayni istegi dene
                    if self.cpu or fell_back:
                        raise
                    fell_back = True
                    self._to_cpu()
                    continue
                # nazik mod surecleri uzun sure dondurduysa istek zaman asimina dusebilir: yeniden dene
                attempt += 1
                if attempt >= REQ_RETRIES:
                    raise

    def close(self):
        if self.proc is not None and self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(10)
            except subprocess.TimeoutExpired:
                self.proc.kill()


def progress(**kw):
    print('PROGRESS ' + json.dumps(kw, ensure_ascii=False), flush=True)


EVENT_OBJ = re.compile(r'\{[^{}]*?"t"\s*:\s*"([^"]+)"[^{}]*?"olay"\s*:\s*"((?:[^"\\]|\\.)*)"[^{}]*?"tur"\s*:\s*"(\w+)"[^{}]*\}')


def parse_events(raw):
    """Model ciktisindan olaylar; cikti yarida kesilse bile tamamlanmis olaylar kurtarilir."""
    try:
        return json.loads(raw).get('olaylar', [])
    except ValueError:
        return [{'t': t, 'olay': o.replace('\\"', '"'), 'tur': k} for t, o, k in EVENT_OBJ.findall(raw)]


def extract_events(llm, lines, game, info, creator=''):
    parts = st.chunks(lines)
    name = st.creator_name(creator)
    who = (' Videoyu çeken kişi %s.' % name) if name else ''
    events = []
    per = 8
    for i, part in enumerate(parts):
        progress(asama='olaylar', sira=i + 1, toplam=len(parts))
        p = st.fill(EVENT_PROMPT, {'WHO': who, 'GAME': game, 'INFO': info, 'N': per, 'TEXT': '\n'.join(part)})
        for e in parse_events(llm.chat(p, 0.2, 2600, schema=EVENT_SCHEMA)):
            try:
                events.append({'t': st.parse_mmss(e['t']), 'olay': st.clean(e['olay'], creator), 'tur': e['tur']})
            except (ValueError, KeyError):
                continue
    events.sort(key=lambda e: e['t'])
    return events


def write_intro(llm, events, a, style, source):
    ev_txt = '\n'.join('- %s (%s) %s' % (st.mmss(e['t']), e['tur'], e['olay']) for e in st.key_events(events))
    episode = ', %d. bölüm' % a.episode if a.episode else ''
    creator = getattr(a, 'creator', '')
    greet = st.greeting(creator)
    words = round(a.seconds * st.WORDS_PER_SEC)
    prompt = st.fill(INTRO_PROMPT, {'PERSONA': persona(creator), 'GREETING': greet, 'GAME': a.game, 'EPISODE': episode,
                                    'TITLE': a.title or '-', 'WORDS': words, 'SECONDS': a.seconds,
                                    'CTA_RULE': CTA_RULES[a.cta], 'STYLE': style, 'EVENTS': ev_txt})
    allowed = allowed_names(creator) + a.game.split() + (a.title.split() if a.title else [])
    revise_vals = {'GREETING': greet, 'NAME_RULE': name_rule(creator), 'WORDS': words, 'EVENTS': ev_txt}
    best, tries = None, 0
    for rnd in range(MAX_ROUNDS):
        for k in range(CANDIDATES):
            tries += 1
            progress(asama='yaziliyor', deneme=tries)
            draft = st.clean(llm.chat(prompt, 0.8, 700, seed=rnd * 10 + k), creator)
            fixed = st.clean(llm.chat(st.fill(REVISE_PROMPT, dict(revise_vals, DRAFT=draft)), 0.3, 700, seed=k),
                             creator)
            for text in (fixed, draft):  # editor duzeltmesi oncelikli
                ok, why = st.check(text, a.seconds, source, allowed, a.cta, creator)
                sc = st.score(text, a.seconds, why)
                if best is None or sc < best[0]:
                    best = (sc, text, why)
                if ok:
                    return text, [], tries
    return best[1], best[2], tries


def load_style(path, limit=14):
    if not path or not os.path.exists(path):
        return ''
    lines = [x.strip() for x in open(path, encoding='utf-8') if 5 <= len(x.split()) <= 14]
    return '\n'.join(lines[:limit])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--transcript', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--llama', required=True)
    ap.add_argument('--model', required=True)
    ap.add_argument('--seconds', type=int, default=40, choices=[30, 40, 50, 60])
    ap.add_argument('--game', default='oyun')
    ap.add_argument('--title', default='')
    ap.add_argument('--episode', type=int, default=0)
    ap.add_argument('--cta', default='az', choices=list(CTA_RULES))
    ap.add_argument('--style', default='')
    ap.add_argument('--info', default='')
    ap.add_argument('--gpu-layers', type=int, default=-1)
    ap.add_argument('--creator', default='', help='bagli kanalin sahibinin adi; bos = isimsiz selam')
    a = ap.parse_args()
    a.creator = st.creator_name(a.creator)
    t0 = time.time()
    segs = json.load(open(a.transcript, encoding='utf-8'))['segs']
    lines = st.timeline(segs)
    source = ' '.join(s.get('t', '') for s in segs) + ' ' + a.game + ' ' + a.title
    info = ('OYUN BİLGİSİ: ' + open(a.info, encoding='utf-8').read()[:1500]) if a.info and os.path.exists(a.info) else ''
    progress(asama='model_yukleniyor')
    llm = Llm(a.llama, a.model, a.gpu_layers)
    try:
        events = extract_events(llm, lines, a.game, info, a.creator)
        if not events:
            raise RuntimeError('Videoda anlatilacak olay bulunamadi.')
        text, why, tries = write_intro(llm, events, a, load_style(a.style), source)
    finally:
        llm.close()
    sents = st.sentences(text)
    out = {'metin': text, 'cumleler': [{'metin': s, 'cagri': c} for s, c in zip(sents, st.cta_flags(text))],
           'olaylar': events, 'denetim': why, 'deneme': tries, 'sure_sn': round(time.time() - t0, 1)}
    json.dump(out, open(a.out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    progress(asama='tamam', sure_sn=out['sure_sn'], uyari=why)


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        progress(asama='hata', mesaj=str(e)[-600:])
        sys.exit(1)
