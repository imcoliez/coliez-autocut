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
    if (!ch) return { have: fs.existsSync(TITLES), note: '' };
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

  // f: sourceJob'un kaynak bilgisi. o: { game, events, cover, name } (name: Hepsini yap'in sequence adi)
  async function make(f, o) {
    const st = window.ACSTUDIO;
    if (!st) throw new Error(T('Ses bileşenleri yüklenmedi.'));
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
    const tr = path.join(dir, 'dokum.json'), out = path.join(dir, 'yukleme.json'), tpl = path.join(dir, 'sablon.txt');
    fs.writeFileSync(tr, JSON.stringify({ segs: lines.map((l) => ({ s: l.s, e: l.e, t: l.text })) }), 'utf8');
    fs.writeFileSync(tpl, tplText(), 'utf8');
    $('m_stat').className = 'jobstat';
    $('m_stat').textContent = T('Kanalın son başlıklarına bakılıyor');
    const titles = await refreshTitles(st), haveTitles = titles.have;
    checkCancel();
    const game = o.game || ($('h_game') && $('h_game').value.trim()) || ($('th_game') && $('th_game').value.trim()) || 'oyun';
    const args = [st.P.script('video_meta.py'), '--transcript', tr, '--out', out, '--llama', st.P.llama(), '--model', st.P.llm(),
      '--game', game, '--channel', st.creator(), '--template', tpl]; // kanal yoksa bos: ilk satir isimsiz
    if (haveTitles) args.push('--titles', TITLES);
    // kayit dosyasinin adi: 'Warband Native Bolum 1' gibi adlarda bolum numarasi ve seri buradan gelir
    const src = (f.clips || []).map((c) => c.media).find(Boolean);
    if (src) args.push('--source', path.basename(src));
    if (+$('m_episode').value > 0) args.push('--episode', String(+$('m_episode').value));
    if (o.events && fs.existsSync(o.events)) args.push('--events', o.events);
    if (o.cover) args.push('--cover', o.cover);
    $('info').textContent = T('Başlık ve açıklama yazılıyor');
    await st.run(st.P.mainPy(), args, 'm_stat', null);
    checkCancel();
    const meta = JSON.parse(fs.readFileSync(out, 'utf8'));
    const txt = [T('BAŞLIK ÖNERİLERİ'), ...meta.basliklar, '', T('AÇIKLAMA'), meta.aciklama, ''].join('\n');
    fs.writeFileSync(path.join(dir, 'Başlık ve açıklama.txt'), '\ufeff' + txt, 'utf8');
    renderTitles(meta.basliklar);
    $('m_desc').value = meta.aciklama;
    $('m_open').dataset.dir = dir;
    const ep = meta.bolum_no ? ` · ${T('bölüm')} ${meta.bolum_no.siradaki}` : '';
    const warn = titles.note ? ` · ${titles.note}` : '';
    $('m_stat').className = 'jobstat ok';
    $('m_stat').textContent = `✔ ${meta.basliklar.length} ${T('başlık')}, ${meta.bolumler.length} ${T('bölüm')}${ep}${warn}`;
    return `${meta.basliklar.length} ${T('başlık')}, ${meta.bolumler.length} ${T('bölüm')}${ep}${warn}`;
  }

  $('m_go').onclick = () => A.sourceJob((f) => make(f, {}), 'm_stat', null, T('Başlık ve açıklama'));
  $('m_copy').onclick = () => copy($('m_desc').value, $('m_copy'));
  $('m_open').onclick = () => {
    const d = $('m_open').dataset.dir;
    if (d && fs.existsSync(d)) require('child_process').spawn((process.env.SystemRoot || process.env.windir || 'C:\\Windows') + '\\explorer.exe', [d], { detached: true });
  };

  window.ACMETA = { make };
})();
