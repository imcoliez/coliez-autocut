// Coliez Studio - Ses ve Hikaye sekmesi: Sesimi ogren, Metni sese cevir, Giris hikayesi yazdir.
const EXPLORER = (process.env.SystemRoot || process.env.windir || 'C:\\Windows') + '\\explorer.exe';
// Agir isler Python araclarinda (scripts/voice_*.py, story_*.py); burada yalnizca baslatma, ilerleme ve sonuc.
(function () {
  'use strict';
  const A = window.ACF, C = window.ACSTUDIOCORE;
  if (!A || !C || !document.getElementById('v_learn')) return;
  const { $, T, log } = A;
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { spawn } = require('child_process');

  // ---------- yollar ----------
  const LA = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const RT = path.join(LA, 'ColiezAutoCut', 'runtime');
  const VOICE = path.join(LA, 'ColiezAutoCut', 'voice');
  const PROFILE = path.join(VOICE, 'profil');
  const ptr = (name) => {
    try { const p = fs.readFileSync(path.join(RT, name), 'utf8').replace(/^\uFEFF/, '').trim(); return p && fs.existsSync(p) ? p : ''; }
    catch (e) { return ''; }
  };
  const first = (...ps) => ps.find((p) => p && fs.existsSync(p)) || '';
  const P = {
    gpuPy: () => first(ptr('voice_python.txt'), path.join(RT, 'ai-env', 'Scripts', 'python.exe'), path.join(RT, 'rocm-env', 'Scripts', 'python.exe'), path.join(RT, 'cuda-env', 'Scripts', 'python.exe')),
    mainPy: () => first(ptr('python.txt'), path.join(RT, 'python', 'python.exe')),
    script: (n) => path.join(A.extDir(), 'scripts', n),
    base: () => path.join(RT, 'models', 'kizagan-tts-v1.0'),
    trainer: () => path.join(RT, 'voxcpm-train', 'train_voxcpm_finetune.py'),
    ytdlp: () => first(ptr('ytdlp.txt'), path.join(RT, 'tts-env', 'Scripts', 'yt-dlp.exe')),
    ecapa: () => path.join(RT, 'models', 'ecapa'),
    node: () => first(ptr('node.txt'), path.join(RT, 'node', 'node.exe')),
    llama: () => first(ptr('llama.txt'), path.join(RT, 'llm', 'bin', 'llama-server.exe'), path.join(RT, 'llm', 'test_b12400', 'llama-server.exe')),
    llm: () => first(ptr('llm_model.txt'), path.join(RT, 'llm', 'models', 'gemma-4-12b-it-Q4_K_M.gguf'), path.join(RT, 'llm', 'models', 'Qwen3-8B-Q4_K_M.gguf'))
  };
  const hasProfile = () => fs.existsSync(path.join(PROFILE, 'profile.json'));
  // Yerel yazi modeli (llama.cpp + gguf) gereken araclar: model yoksa uzun dokum okumadan once acik hata
  const LLM_SCRIPTS = ['story_write.py', 'story_full.py', 'video_meta.py'];
  function needLlm() {
    if (!P.llama() || !P.llm()) throw new Error(T('Hikaye modeli kurulu değil. Kurulumu çalıştır.'));
  }
  // Hikayede gecen isim: bagli kanalin adi ('Ben Coliez!' -> 'Coliez'). Kanal bagli degilse bos: isimsiz selam.
  function creator() {
    const c = chInfo();
    if (!c) return '';
    return C.creatorName(c.ad) || C.creatorName($('s_name').value);
  }

  // Python ortami: kullanici klasoru ASCII degilse kurulumun yazdigi ASCII model onbellegi (hf_home.txt) kullanilir.
  // HF_HUB_OFFLINE burada KONMAZ: onbellekte baska bir model olmasi, gereken modelin de indigi anlamina gelmez
  // (konunca eksik model indirilemiyordu). Araclar once yerel kopyayi dener (local_files_only=True), yoksa indirir;
  // kurulumdan sonra internet gerektirmeyen araclar (voice_say, voice_train) bayragi kendileri koyar.
  function pyEnv() {
    const env = Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8', MIOPEN_FIND_MODE: 'FAST', KMP_DUPLICATE_LIB_OK: 'TRUE' });
    const hf = ptr('hf_home.txt');
    if (hf) { env.HF_HOME = hf; env.HF_HUB_CACHE = hf; }
    delete env.HF_HUB_OFFLINE;
    // kanal sahibinin adinin okunusu (voice_text.creator_lex) yalnizca bagli kanalin sahibi icin uygulanir
    env.COLIEZ_CREATOR = creator();
    return env;
  }

  // ---------- surec ----------
  let proc = null;
  function run(py, args, statId, barId) {
    return new Promise((resolve, reject) => {
      if (proc) return reject(new Error(T('Başka bir ses/hikaye işi sürüyor.')));
      if (!py) return reject(new Error(T('Ses bileşenleri kurulu değil. Kurulumu çalıştır.')));
      if (LLM_SCRIPTS.indexOf(path.basename(String(args[0] || ''))) >= 0) {
        try { needLlm(); } catch (e) { return reject(e); }
      }
      proc = spawn(py, ['-I', '-X', 'utf8'].concat(args), { windowsHide: true, env: pyEnv() });
      const me = proc;
      if (window.ACPOWER) window.ACPOWER.track(proc);
      let buf = '', tail = '', last = null;
      const onData = (d) => {
        const s = d.toString('utf8');
        tail = (tail + s).slice(-3000);
        const r = C.parseProgress(buf, s);
        buf = r.rest;
        r.events.forEach((ev) => {
          last = ev;
          const t = C.describe(ev);
          if (t && statId) { $(statId).className = 'jobstat' + (t.error ? ' err' : ''); $(statId).textContent = T(t.text); }
          if (t && barId && t.pct != null) $(barId).style.width = Math.max(0, Math.min(100, t.pct)) + '%';
        });
      };
      proc.stdout.on('data', onData);
      proc.stderr.on('data', onData);
      proc.on('error', (e) => { if (proc === me) proc = null; reject(e); });
      proc.on('close', (code) => {
        if (proc === me) proc = null;
        if (code === 0) return resolve(last);
        const msg = last && last.asama === 'hata' ? last.mesaj : C.errorText(tail, code);
        reject(new Error(C.isModelMissing(msg) || C.isModelMissing(tail) ? T('Konuşma modelleri inmemiş. Ayarlar > Motoru kontrol et.') : msg));
      });
    });
  }
  // proc.kill() yalnizca python'u oldurur; llama-server gibi alt surecler de kapansin diye agacin tamami
  function killTree(p) {
    if (!p || !p.pid) return;
    try {
      const k = spawn(((process.env.SystemRoot || process.env.windir || 'C:\\Windows') + '\\System32\\taskkill.exe'), ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true });
      k.on('error', () => { try { p.kill(); } catch (e2) { /* zaten kapandi */ } });
    }
    catch (e) { try { p.kill(); } catch (e2) { /* zaten kapandi */ } }
  }
  function stop() { if (proc) killTree(proc); }

  function fail(statId, e) {
    $(statId).className = 'jobstat err';
    $(statId).textContent = T('Olmadı') + ': ' + e.message;
    log('⚠ ' + e.message);
  }

  // ---------- Sesimi ogren ----------
  function showProfile() {
    let info = T('Henüz ses öğrenilmedi.');
    if (hasProfile()) {
      const p = JSON.parse(fs.readFileSync(path.join(PROFILE, 'profile.json'), 'utf8'));
      info = T('Ses hazır') + (p.channel ? ' · ' + p.channel : p.yerel_kayit ? ' · ' + T('kendi kayıtların') : '');
    }
    $('v_prof').textContent = info;
  }
  // Kanal ve yerel kayit ayni ogrenme akisini kullanir; yalnizca kaynak argumanlari farkli.
  const LEARN_BTNS = ['v_learn', 'v_learn_files'];
  const setLearnBusy = (busy) => LEARN_BTNS.forEach((id) => { const b = document.getElementById(id); if (b) b.disabled = busy; });
  // Hata/durdurmada reddeder (Hepsini yap ses kapisi js/voicegate.js bekler); dugmeler learn() ile hatayi panele yazar.
  async function learnStrict(sourceArgs) {
    fs.mkdirSync(path.join(VOICE, 'calisma'), { recursive: true });
    setLearnBusy(true);
    try {
      await run(P.gpuPy(), [P.script('voice_learn.py')].concat(sourceArgs, ['--work', path.join(VOICE, 'calisma'),
        '--profile', PROFILE, '--py-main', P.mainPy(), '--py-gpu', P.gpuPy(), '--ffmpeg', A.ffmpegPath(),
        '--ytdlp', P.ytdlp(), '--base', P.base(), '--trainer', P.trainer(), '--ecapa', P.ecapa()]).concat(P.node() ? ['--node', P.node()] : []), 'v_learn_stat', 'v_learn_bar');
      if (!hasProfile()) throw new Error(T('Ses öğrenme bitti ama ses profili oluşmadı.'));
      log('✔ ' + T('Sesin öğrenildi. Artık metinler ve hikayeler senin sesinle okunur.'));
    } finally {
      setLearnBusy(false);
      showProfile();
    }
  }
  async function learn(sourceArgs) {
    try { await learnStrict(sourceArgs); } catch (e) { fail('v_learn_stat', e); }
  }
  // Bagli kanal: kart bilgisi (coliez_channel_info) varsa kanal kutusundaki/kayitli adres
  function channelArg() {
    if (!chInfo()) return '';
    let saved = '';
    try { saved = localStorage.getItem('coliez_channel') || ''; } catch (e) { /* yok say */ }
    return C.normalizeChannel($('v_channel').value || saved);
  }
  function learnChannel() {
    const ch = channelArg();
    if (!ch) return Promise.reject(new Error(T('Kanal bağlı değil.')));
    try { localStorage.setItem('coliez_channel', ch); } catch (e) { /* yok say */ }
    return learnStrict(['--channel', ch]);
  }
  $('v_learn').onclick = () => {
    const ch = C.normalizeChannel($('v_channel').value);
    if (!ch) return fail('v_learn_stat', new Error(T('Önce Kanalım bölümünden kanalını bağla ya da "Kendi kayıtlarımdan öğren" ile bilgisayarındaki kendi kayıtlarını seç.')));
    try { localStorage.setItem('coliez_channel', ch); } catch (e) { /* yok say */ }
    return learn(['--channel', ch]);
  };
  // Kanalinda video olmayanlar icin: bilgisayardaki kendi kayitlari (OBS, oyun videosu, ses kaydi)
  const LEARN_EXTS = ['mp4', 'mkv', 'mov', 'avi', 'flv', 'ts', 'm4a', 'mp3', 'wav', 'flac', 'ogg', 'webm'];
  function pickLearnFiles() {
    let start = os.homedir();
    try { start = localStorage.getItem('coliez_learn_dir') || path.join(os.homedir(), 'Videos'); } catch (e) { /* yok say */ }
    if (!fs.existsSync(start)) start = os.homedir();
    const r = window.cep.fs.showOpenDialogEx(true, false, T('Sesini öğrenmek için kendi kayıtlarını seç'), start, LEARN_EXTS);
    const files = (r && r.data || []).filter(Boolean);
    if (files.length) { try { localStorage.setItem('coliez_learn_dir', path.dirname(files[0])); } catch (e) { /* yok say */ } }
    return files;
  }
  // Dosya secilmezse null ile cozulur (vazgecti); ogrenme hatasinda reddeder
  async function learnFiles() {
    const files = pickLearnFiles();
    if (!files.length) return null;
    await learnStrict(['--files', JSON.stringify(files)]);
    return true;
  }
  const learnFilesBtn = document.getElementById('v_learn_files');
  if (learnFilesBtn) {
    learnFilesBtn.onclick = () => {
      const files = pickLearnFiles();
      return files.length ? learn(['--files', JSON.stringify(files)]) : undefined;
    };
  }

  // ---------- Metni sese cevir ----------
  let ttsDir = '', ttsLines = [];
  function newTtsDir() {
    const d = path.join(A.rootDir('Seslendirme'), A.stamp());
    fs.mkdirSync(d, { recursive: true });
    return d;
  }
  function renderLines(report) {
    const box = $('v_lines');
    box.innerHTML = '';
    report.forEach((r, i) => {
      const row = document.createElement('div');
      row.className = 'vline' + (r.kontrol_et ? ' warn' : '');
      const txt = document.createElement('span');
      txt.textContent = (i + 1) + '. ' + r.original;
      const play = document.createElement('button');
      play.textContent = T('Dinle');
      play.onclick = () => new Audio(A.fileUrlOf(r.wav)).play();
      const redo = document.createElement('button');
      redo.textContent = T('Yeniden oku');
      redo.onclick = () => readScript([i]);
      row.append(txt, play, redo);
      box.appendChild(row);
    });
  }
  async function readScript(only) {
    if (!hasProfile()) return fail('v_read_stat', new Error(T('Önce "Sesimi öğren" ile sesini öğret.')));
    if (!only) {
      ttsLines = C.splitScript($('v_text').value);
      if (!ttsLines.length) return fail('v_read_stat', new Error(T('Okunacak metin yok.')));
      ttsDir = newTtsDir();
      fs.writeFileSync(path.join(ttsDir, 'metin.json'), JSON.stringify(ttsLines.map((l) => l.text)), 'utf8');
    }
    const args = [P.script('voice_say.py'), '--profile', PROFILE, '--lines', path.join(ttsDir, 'metin.json'), '--out', ttsDir].concat(A.ffmpegPath() ? ['--ffmpeg', A.ffmpegPath()] : []);
    if (only) args.push('--only', only.join(','));
    $('v_read').disabled = true;
    try {
      await run(P.gpuPy(), args, 'v_read_stat', 'v_read_bar');
      const rep = JSON.parse(fs.readFileSync(path.join(ttsDir, 'rapor.json'), 'utf8'));
      renderLines(rep);
      const bad = rep.filter((r) => r.kontrol_et).length;
      $('v_read_stat').textContent = bad ? `${T('Hazır')} · ${bad} ${T('cümleyi dinleyip kontrol et')}` : T('Hazır');
    } catch (e) { fail('v_read_stat', e); }
    $('v_read').disabled = false;
  }
  $('v_read').onclick = () => readScript(null);
  $('v_stop').onclick = stop;
  $('v_open').onclick = () => { if (ttsDir) require('child_process').spawn(EXPLORER, [ttsDir], { detached: true }); };
  $('v_place').onclick = async () => {
    const f = ttsDir && path.join(ttsDir, 'seslendirme.wav');
    if (!f || !fs.existsSync(f)) return fail('v_read_stat', new Error(T('Önce metni okut.')));
    try {
      const info = JSON.parse(String(await A.evalJSX('toolSeqInfo()')));
      if (info.error) throw new Error(info.error);
      const pr = await A.probeMedia(f);
      const r = String(await A.evalJSXTimeout('toolPlace(' + JSON.stringify({ seqId: info.seqId, path: f, kind: 'audio', dur: pr && pr.duration || 10 }) + ')', 120000));
      if (r.indexOf('OK') !== 0) throw new Error(r.split('|').slice(1).join('|'));
      $('v_read_stat').textContent = T('Timeline\'a eklendi') + ' (' + r.split('|')[1] + ')';
    } catch (e) { fail('v_read_stat', e); }
  };

  // ---------- Giris hikayesi ----------
  $('h_write').onclick = async () => {
    $('h_write').disabled = true;
    try {
      needLlm();
      const f = await A.fetchClips();
      const tw = await A.timelineWords(f.clips, [], true, T('Hikaye için konuşma okunuyor'));
      if (!tw.words.length) throw new Error(T('Videoda konuşma bulunamadı.'));
      const lines = A.S.buildLines(tw.words, {});
      const dir = path.join(VOICE, 'hikaye');
      fs.mkdirSync(dir, { recursive: true });
      const tr = path.join(dir, 'dokum.json'), out = path.join(dir, 'hikaye.json');
      fs.writeFileSync(tr, JSON.stringify({ segs: lines.map((l) => ({ s: l.s, e: l.e, t: l.text })) }), 'utf8');
      const args = [P.script('story_write.py'), '--transcript', tr, '--out', out, '--llama', P.llama(), '--model', P.llm(),
        '--seconds', $('h_sec').value, '--cta', $('h_cta').value, '--game', $('h_game').value.trim() || 'oyun',
        '--title', $('h_title').value.trim()];
      if (creator()) args.push('--creator', creator());
      const style = path.join(PROFILE, 'uslup.txt');
      if (fs.existsSync(style)) args.push('--style', style);
      await run(P.mainPy(), args, 'h_stat', 'h_bar');
      const res = JSON.parse(fs.readFileSync(out, 'utf8'));
      $('h_text').value = res.metin;
      $('h_stat').textContent = T('Hikaye hazır') + ` (${Math.round(res.sure_sn)} ${T('sn')}). ` + T('İstersen düzenle, sonra seslendir.');
    } catch (e) { fail('h_stat', e); }
    $('h_write').disabled = false;
  };
  $('h_read').onclick = () => {
    if (!$('h_text').value.trim()) return fail('h_stat', new Error(T('Önce hikaye yazdır ya da metni yaz.')));
    $('v_text').value = $('h_text').value;
    readScript(null);
  };

  // ---------- Abone paneli (ad/resim kanaldan gelir, elle degistirilebilir) ----------
  const SUB = path.join(VOICE, 'abone');
  const subSave = () => { try { localStorage.setItem('coliez_sub', JSON.stringify({ name: $('s_name').value, avatar: $('s_avatar').value, sound: $('s_sound').checked })); } catch (e) { /* yok say */ } };
  ['s_name', 's_avatar', 's_sound'].forEach((id) => { $(id).onchange = subSave; });
  $('s_fetch').onclick = async () => {
    const ch = C.normalizeChannel($('v_channel').value);
    if (!ch) return fail('s_stat', new Error(T('Önce Kanalım bölümünden kanalını bağla.')));
    try {
      $('s_stat').className = 'jobstat'; $('s_stat').textContent = T('Kanal bilgisi alınıyor');
      const r = await run(P.mainPy(), [P.script('channel_info.py'), '--channel', ch, '--ytdlp', P.ytdlp(), '--out', SUB], 's_stat', null);
      if (r && r.ad) $('s_name').value = r.ad;
      if (r && r.resim) $('s_avatar').value = r.resim;
      subSave();
      $('s_stat').textContent = T('Kanal bilgisi alındı');
    } catch (e) { fail('s_stat', e); }
  };
  $('s_pick').onclick = () => {
    const r = window.cep.fs.showOpenDialogEx(false, false, T('Profil resmi seç'), SUB, ['jpg', 'jpeg', 'png', 'webp']);
    if (r && r.data && r.data[0]) { $('s_avatar').value = r.data[0]; subSave(); }
  };
  $('s_make').onclick = async () => {
    if (!$('s_name').value.trim()) return fail('s_stat', new Error(T('Ad boş olamaz.')));
    try {
      fs.mkdirSync(SUB, { recursive: true });
      const out = path.join(SUB, 'abone_paneli.mov');
      const args = [P.script('sub_overlay.py'), '--name', $('s_name').value.trim(), '--out', out, '--ffmpeg', A.ffmpegPath()];
      if ($('s_avatar').value && fs.existsSync($('s_avatar').value)) args.push('--avatar', $('s_avatar').value);
      if (!$('s_sound').checked) args.push('--no-sound');
      $('s_stat').className = 'jobstat'; $('s_stat').textContent = T('Panel hazırlanıyor');
      await run(P.gpuPy(), args, null, null);
      $('s_stat').textContent = T('Panel hazır');
      require('child_process').spawn(EXPLORER, ['/select,', out], { detached: true });
    } catch (e) { fail('s_stat', e); }
  };
  try {
    const s = JSON.parse(localStorage.getItem('coliez_sub') || '{}');
    if (s.name) $('s_name').value = s.name;
    if (s.avatar) $('s_avatar').value = s.avatar;
    if (s.sound === false) $('s_sound').checked = false;
  } catch (e) { /* yok say */ }

  // "Hepsini yap" giris hikayesi (js/intro.js) bu yardimcilari kullanir
  // Hepsini yap ses kapisi (js/voicegate.js): learnChannel/learnFiles ogrenme bitince cozulur, hata ya da Durdur'da reddeder
  window.ACSTUDIO = { run, stop, P, PROFILE, VOICE, hasProfile, needLlm, creator, learnChannel, learnFiles,
    hasChannel: () => !!channelArg(), channelName: () => { const c = chInfo(); return c ? (c.ad || c.kulp || '') : ''; }, subSettings: () => ({ name: $('s_name').value.trim(), avatar: $('s_avatar').value, sound: $('s_sound').checked }) };

  // ---------- Kanalim: ara, sec, bagla (yalnizca herkese acik bilgi) ----------
  const CHDIR = path.join(VOICE, 'kanal_ara');
  const fmtSubs = (n) => (n == null ? '' : (n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + ' Mn' : n >= 1e3 ? (n / 1e3).toFixed(1).replace('.0', '') + ' B' : String(n)) + ' ' + T('abone'));
  const chInfo = () => { try { return JSON.parse(localStorage.getItem('coliez_channel_info') || 'null'); } catch (e) { return null; } };
  function card(c, el) {
    const img = el.querySelector('img');
    img.src = c.resim && fs.existsSync(c.resim) ? 'file:///' + c.resim.replace(/\\/g, '/') : '';
    el.querySelector('b').textContent = c.ad || c.kulp || c.id;
    el.querySelector('small').textContent = [c.kulp, fmtSubs(c.abone)].filter(Boolean).join(' · ');
  }
  function showChannel() {
    const c = chInfo();
    $('ch2_card').style.display = c ? 'flex' : 'none';
    $('ch2_form').style.display = c ? 'none' : '';
    if (c) card(c, $('ch2_card'));
  }
  function bind(c) {
    // resim gecici arama klasorunden kalici yere: abone paneli de kullanir
    if (c.resim && fs.existsSync(c.resim)) {
      fs.mkdirSync(SUB, { recursive: true });
      const keep = path.join(SUB, 'avatar.jpg');
      try { fs.copyFileSync(c.resim, keep); c = Object.assign({}, c, { resim: keep }); } catch (e) { /* resimsiz devam */ }
    }
    const ch = c.kulp || ('https://www.youtube.com/channel/' + c.id);
    $('v_channel').value = ch;
    try {
      localStorage.setItem('coliez_channel', ch);
      localStorage.setItem('coliez_channel_info', JSON.stringify(c));
    } catch (e) { /* yok say */ }
    if (!$('s_name').value.trim() && c.ad) $('s_name').value = c.ad;
    if (!$('s_avatar').value && c.resim) $('s_avatar').value = c.resim;
    subSave();
    $('ch2_list').innerHTML = '';
    $('ch2_stat').textContent = T('Kanal bağlandı');
    showChannel();
  }
  $('ch2_find').onclick = async () => {
    const q = $('v_channel').value.trim();
    if (!q) return fail('ch2_stat', new Error(T('Kanal adını yaz.')));
    $('ch2_find').disabled = true;
    $('ch2_list').innerHTML = '';
    $('ch2_stat').className = 'jobstat'; $('ch2_stat').textContent = T('Kanal aranıyor');
    try {
      const direct = /^@|^https?:\/\//i.test(q) ? C.normalizeChannel(q) : '';
      if (direct) {
        const r = await run(P.mainPy(), [P.script('channel_info.py'), '--channel', direct, '--ytdlp', P.ytdlp(), '--out', SUB], 'ch2_stat', null);
        bind({ id: '', ad: (r && r.ad) || direct, kulp: direct, abone: null, resim: (r && r.resim) || '' });
      } else {
        const r = await run(P.mainPy(), [P.script('channel_info.py'), '--search', q, '--ytdlp', P.ytdlp(), '--out', CHDIR], 'ch2_stat', null);
        const list = (r && r.kanallar) || [];
        if (!list.length) throw new Error(T('Kanal bulunamadı. Kanal ya da video linkini yapıştır.'));
        list.forEach((c) => {
          const el = document.createElement('div');
          el.className = 'chcard';
          el.innerHTML = '<img alt=""><div><b></b><small></small></div>';
          card(c, el);
          el.onclick = () => bind(c);
          $('ch2_list').appendChild(el);
        });
        $('ch2_stat').textContent = T('Kendi kanalını seç');
      }
    } catch (e) { fail('ch2_stat', e); }
    $('ch2_find').disabled = false;
  };
  $('v_channel').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('ch2_find').click(); });
  $('ch2_change').onclick = () => {
    try { localStorage.removeItem('coliez_channel_info'); } catch (e) { /* yok say */ }
    $('ch2_card').style.display = 'none'; $('ch2_form').style.display = ''; $('v_channel').focus();
  };

  try {
    $('v_channel').value = localStorage.getItem('coliez_channel') || '';
    // eski surumden kalan kanal: kart bilgisi yoksa adiyla goster
    if ($('v_channel').value && !chInfo()) localStorage.setItem('coliez_channel_info', JSON.stringify({ id: '', ad: $('s_name').value || $('v_channel').value, kulp: $('v_channel').value, abone: null, resim: $('s_avatar').value || '' }));
  } catch (e) { /* yok say */ }
  showChannel();
  showProfile();
})();
