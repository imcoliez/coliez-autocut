// Coliez Studio - BASLIK VE ACIKLAMA: son timeline'dan baslik onerileri, aciklama (kanalin sablonuyla),
// zaman damgali bolumler ve etiketler. Bolum zamanlari kesim + basa eklenenlerle birebir (son timeline okunur).
// Kanalin son basliklari internetten (RSS + yt-dlp) alinir; internet yoksa en son kaydedilen liste kullanilir.
(function () {
  'use strict';
  const A = window.ACF;
  if (!A || !document.getElementById('m_go')) return;
  const { $, T, log } = A;
  const fs = require('fs');
  const os = require('os');
  const path = require('path');

  const LA = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const CHANNEL_DIR = path.join(LA, 'ColiezAutoCut', 'kanal');
  const TITLES = path.join(CHANNEL_DIR, 'basliklar.json');
  const TPL_KEY = 'coliez_meta_tpl';
  const DEFAULT_TPL = [
    '{ACIKLAMA}', '-------------------------------------', 'BÖLÜMLER', '-------------------------------------', '{BOLUMLER}',
    '-------------------------------------', 'ETİKETLER', '-------------------------------------', '{ETIKETLER}'
  ].join('\n');

  const tplText = () => $('m_tpl').value.trim() || DEFAULT_TPL;
  try { $('m_tpl').value = localStorage.getItem(TPL_KEY) || DEFAULT_TPL; } catch (e) { $('m_tpl').value = DEFAULT_TPL; }
  $('m_tpl').onchange = () => { try { localStorage.setItem(TPL_KEY, $('m_tpl').value); } catch (e) { /* yok say */ } };
  $('m_tplreset').onclick = () => { $('m_tpl').value = DEFAULT_TPL; $('m_tpl').onchange(); };

  // Bu bilgisayarin ekran karti, ana karti, islemcisi ve RAM'i (yalnizca yerelde okunur, hicbir yere gonderilmez)
  const PC_PS = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ErrorActionPreference='SilentlyContinue';"
    + "$g=@(Get-CimInstance Win32_VideoController | Where-Object { $_.PNPDeviceID -like 'PCI*' } | Sort-Object AdapterRAM -Descending)[0].Name;"
    + '$b=Get-CimInstance Win32_BaseBoard; $c=@(Get-CimInstance Win32_Processor)[0].Name; $m=@(Get-CimInstance Win32_PhysicalMemory);'
    + "$t=@{20='DDR';21='DDR2';24='DDR3';26='DDR4';34='DDR5';35='LPDDR5'}[[int]$m[0].SMBIOSMemoryType]; $s=$m[0].ConfiguredClockSpeed; if(-not $s){$s=$m[0].Speed};"
    + "$r=[string][math]::Round((($m | Measure-Object Capacity -Sum).Sum)/1GB)+' GB'; if($s){$r+=' '+$s+' MHz'}; if($t){$r+=' '+$t};"
    + "@{gpu=[string]$g;board=([string]$b.Manufacturer+' '+[string]$b.Product);cpu=[string]$c;ram=$r} | ConvertTo-Json -Compress";
  const tidy = (s) => String(s || '').replace(/\((?:R|TM)\)/gi, '').replace(/Micro-Star International Co\.,? ?Ltd\.?/i, 'MSI').replace(/ASUSTeK COMPUTER INC\.?/i, 'ASUS')
    .replace(/Gigabyte Technology Co\.,? ?Ltd\.?/i, 'Gigabyte').replace(/\s+/g, ' ').trim();
  function readPc() {
    const exe = (process.env.SystemRoot || process.env.windir || 'C:\\Windows') + '\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
    return new Promise((ok, bad) => require('child_process').execFile(exe, ['-NoProfile', '-NonInteractive', '-Command', PC_PS],
      { windowsHide: true, encoding: 'utf8', timeout: 20000 }, (e, out) => {
        try {
          const d = JSON.parse(String(out || '').trim());
          ok({ gpu: tidy(d.gpu), board: tidy(d.board), cpu: tidy(d.cpu), ram: /^0 GB/.test(d.ram) ? '' : tidy(d.ram) });
        } catch (x) { bad(e || x); }
      }));
  }
  $('m_pc').onclick = async () => {
    const b = $('m_pc');
    b.disabled = true;
    try {
      $('m_tpl').value = window.ACSTUDIOCORE.withPcInfo(tplText(), await readPc());
      $('m_tpl').onchange();
    } catch (e) { log('⚠ ' + T('Bilgisayar bilgileri okunamadı') + ': ' + e.message); }
    b.disabled = false;
  };

  function copy(text, btn) {
    const ok = A.copyText(text);
    const old = btn.textContent;
    btn.textContent = ok ? T('Kopyalandı') : T('Panoya kopyalanamadı.');
    setTimeout(() => { btn.textContent = old; }, 1200);
  }

  function renderTitles(list) {
    const box = $('m_titles');
    box.innerHTML = '';
    list.forEach((t) => {
      const row = document.createElement('div');
      row.className = 'trow';
      const s = document.createElement('span');
      s.textContent = t;
      const b = document.createElement('button');
      b.className = 'sec';
      b.textContent = T('Kopyala');
      b.onclick = () => copy(t, b);
      row.appendChild(s);
      row.appendChild(b);
      box.appendChild(row);
    });
  }

  // Kanal basliklari: internet yoksa kayitli liste kalir, is durmaz. Donus { have, note }: note bos degilse kullaniciya gosterilir
  async function refreshTitles(st) {
    const ch = window.ACSTUDIOCORE ? window.ACSTUDIOCORE.normalizeChannel(($('v_channel') && $('v_channel').value) || '') : '';
    if (!ch) return { have: false, note: '' };   // kanal bagli degil: eski kanalin basliklari ornek alinmaz
    fs.mkdirSync(CHANNEL_DIR, { recursive: true });
    let fresh = false;
    try {
      const r = await st.run(st.P.mainPy(), [st.P.script('channel_info.py'), '--channel', ch, '--ytdlp', st.P.ytdlp(), '--titles', TITLES], null, null);
      const src = (r && r.kaynak) || '', warns = (r && Array.isArray(r.uyari)) ? r.uyari : [];
      if (warns.length) log('⚠ ' + T('Kanal başlıkları') + ': ' + warns.join(' | '));
      fresh = !!src && src !== 'kayitli';
    } catch (e) { log('⚠ ' + T('Kanal başlıkları') + ': ' + e.message); }
    const note = fresh ? '' : fs.existsSync(TITLES) ? T('Kanalın son başlıkları alınamadı, kayıtlı liste kullanılıyor.') : T('Kanalın son başlıkları alınamadı.');
    if (note) {
      log('⚠ ' + note);
      $('m_stat').className = 'jobstat err';
      $('m_stat').textContent = note;
    }
    return { have: fs.existsSync(TITLES), note };
  }
  const checkCancel = () => { if (A.isCancelled && A.isCancelled()) throw new Error(T('İptal edildi.')); };

  // f: sourceJob'un kaynak bilgisi. o: { game, cover, name } (name: Hepsini yap'in sequence adi)
  // Ayni anda tek is: 'Hepsini yap' yazarken 'Olustur'a basilirsa hata verilmez, suren is beklenip sonucu gosterilir
  let current = null;
  function make(f, o) {
    if (!current) {
      const done = () => { current = null; };
      current = build(f, o);
      current.then(done, done);
    }
    return current;
  }
  // Uretilen metinler ayri dosyalar: dogrudan acilip YouTube'a yapistirilir
  const FILES = { titles: 'Başlıklar.txt', desc: 'Açıklama.txt', chapters: 'Bölümler.txt', tags: 'Etiketler.txt' };
  const OLD_FILES = ['Başlık ve açıklama.txt', 'dokum.json', 'sablon.txt', 'yukleme.json'];
  const saveText = (dir, kind, text) => fs.writeFileSync(path.join(dir, T(FILES[kind])), '\ufeff' + String(text).replace(/\r?\n/g, '\r\n') + '\r\n', 'utf8');
  function saveAll(dir, meta) {
    saveText(dir, 'titles', meta.basliklar.join('\n'));
    saveText(dir, 'desc', meta.aciklama);
    saveText(dir, 'chapters', meta.bolum_metni);
    saveText(dir, 'tags', [meta.hashtagler.join(' '), '', meta.etiket_metni].join('\n'));
    OLD_FILES.forEach((n) => { try { fs.unlinkSync(path.join(dir, n)); } catch (e) { /* yok */ } });
  }
  async function build(f, o) {
    const st = window.ACSTUDIO;
    if (!st) throw new Error(T('Eklentinin bir parçası yüklenmedi. Paneli kapatıp aç.'));
    st.needLlm(); // model yoksa uzun dokum okumadan once dur
    o = o || {};
    let name = o.name || '';
    if (!name) { try { name = JSON.parse(String(await A.evalJSX('getSeqFormat()'))).name || ''; } catch (e) { /* asagida hata */ } }
    // adsiz 'Video' klasorune yazip baska videonun dosyalarini ezmesin
    if (!name) throw new Error(T('Sequence adı okunamadı. Videonun sequence\'ini açıp tekrar dene.'));
    const dir = A.videoDir(name, 'Açıklama', (f.clips || []).map((c) => c.media).find(Boolean));
    const tw = await A.timelineWords(f.clips, [], true, T('Açıklama için konuşma okunuyor'));
    if (!tw.words.length) throw new Error(T('Videoda konuşma bulunamadı.'));
    checkCancel();
    const lines = A.S.buildLines(tw.words, {});
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coliez-')); // ara dosyalar kullanicinin klasorune yazilmaz
    const tr = path.join(tmp, 'dokum.json'), out = path.join(tmp, 'yukleme.json'), tpl = path.join(tmp, 'sablon.txt');
    fs.writeFileSync(tr, JSON.stringify({ segs: lines.map((l) => ({ s: l.s, e: l.e, t: l.text })) }), 'utf8');
    fs.writeFileSync(tpl, tplText(), 'utf8');
    $('m_stat').className = 'jobstat';
    $('m_stat').textContent = T('Kanalın son başlıklarına bakılıyor');
    const titles = await refreshTitles(st), haveTitles = titles.have;
    checkCancel();
    const src = (f.clips || []).map((c) => c.media).find(Boolean);
    const game = o.game || (window.ACTHUMB && window.ACTHUMB.gameOf(src, name, tw.words)) || 'oyun';
    const args = [st.P.script('video_meta.py'), '--transcript', tr, '--out', out, '--llama', st.P.llama(), '--model', st.P.llm(),
      '--game', game, '--channel', st.creator(), '--template', tpl]; // kanal yoksa bos: ilk satir isimsiz
    if (haveTitles) args.push('--titles', TITLES);
    // kayit dosyasinin adi: 'Warband Native Bolum 1' gibi adlarda bolum numarasi ve seri buradan gelir
    if (src) args.push('--source', path.basename(src));
    const al = (window.ACLOGO && window.ACLOGO.shortNames(game)) || [];
    if (al.length) args.push('--aliases', al.join('|'));   // 'gta 5', 'warband': insanlarin arattigi kisa adlar (etiketler)
    if (+$('m_episode').value > 0) args.push('--episode', String(+$('m_episode').value));
    if (o.cover) args.push('--cover', o.cover);
    $('info').textContent = T('Başlık ve açıklama yazılıyor');
    await st.run(st.P.mainPy(), args, 'm_stat', null);
    checkCancel();
    const meta = JSON.parse(fs.readFileSync(out, 'utf8'));
    [tr, out, tpl].forEach((p) => { try { fs.unlinkSync(p); } catch (e) { /* sonraki temizlikte silinir */ } });
    try { fs.rmdirSync(tmp); } catch (e) { /* sonraki temizlikte silinir */ }
    saveAll(dir, meta);
    log(`✔ ${T('Başlık, açıklama, bölümler ve etiketler kaydedildi')}: ${dir}`);
    renderTitles(meta.basliklar);
    $('m_desc').value = meta.aciklama;
    $('m_tags').value = meta.etiket_metni;
    $('m_open').dataset.dir = dir;
    const ep = meta.bolum_no ? ` · ${T('bölüm')} ${meta.bolum_no.siradaki}` : '';
    if (meta.bolum_no && window.ACTHUMB) window.ACTHUMB.setEpisode(name, meta.bolum_no.siradaki);
    const warn = titles.note ? ` · ${titles.note}` : '';
    $('m_stat').className = 'jobstat ok';
    $('m_stat').textContent = `✔ ${meta.basliklar.length} ${T('başlık')}, ${meta.bolumler.length} ${T('bölüm')}${ep}${warn}`;
    return `${meta.basliklar.length} ${T('başlık')}, ${meta.bolumler.length} ${T('bölüm')}${ep}${warn}`;
  }

  $('m_go').onclick = () => A.sourceJob((f) => make(f, {}), 'm_stat', null, T('Başlık ve açıklama'));
  $('m_copy').onclick = () => copy($('m_desc').value, $('m_copy'));
  $('m_tagcopy').onclick = () => copy($('m_tags').value, $('m_tagcopy'));
  // kutuda elle yapilan duzeltme dosyaya da yazilir
  $('m_desc').onchange = () => {
    const d = $('m_open').dataset.dir;
    if (!d || !fs.existsSync(d)) return;
    try { saveText(d, 'desc', $('m_desc').value); } catch (e) { log('⚠ ' + e.message); }
  };
  $('m_open').onclick = () => {
    const d = $('m_open').dataset.dir;
    if (d && fs.existsSync(d)) require('child_process').spawn((process.env.SystemRoot || process.env.windir || 'C:\\Windows') + '\\explorer.exe', [d], { detached: true });
  };

  window.ACMETA = { make };
})();
