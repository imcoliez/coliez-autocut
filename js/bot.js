// Chat Coliez'in ekrani: her sekmenin ustune acilan sohbet. Cevabi scripts/bot.py yazar, istenen isleri js/bot-acts.js yapar,
// ses scripts/dictate.py ile yaziya dokulur. Sohbetler ve "hakkinda bildiklerim" yalnizca bu bilgisayarda (localStorage) durur.
(function () {
  'use strict';
  const A = window.ACF, B = window.ACBOTCORE, X = window.ACBOTACTS, st = window.ACSTUDIO, U = window.ACTOOLS_UI || {};
  if (!A || !B || !X || !st || !document.getElementById('bot')) return;
  const { $, T, log } = A, fs = require('fs'), path = require('path');
  const CHATS = 'coliez_bot_sohbetler', ME = 'coliez_bot_kisi', SHUT = 'coliez_bot_daralt', FOLD = 'coliez_bot_kenar', ME_MAX = 20, CHATS_MAX = 40, COPIED_MS = 1200, WAVE_MIN = 0.1, LIVE_MS = 300;
  const load = (k) => { try { const v = JSON.parse(localStorage.getItem(k)); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  // chats: [{id, title, grup, at, msgs: [{role, content, acts, src, links}]}], en yeni basta. Bos sohbet kaydedilmez
  let chats = load(CHATS).filter((c) => c && c.id && Array.isArray(c.msgs)), me = load(ME), chat = null;
  let running = null, read = null, warming = null, listening = null, seed = Math.floor(Date.now() / 1000);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (cls, text, fn, title) => { const b = el('button', cls, text); if (title) b.title = title; b.onclick = fn; return b; };
  function store() {
    if (chat.msgs.length) chats = [chat].concat(chats.filter((c) => c.id !== chat.id)).slice(0, CHATS_MAX);
    while (!save(CHATS, chats) && chats.length > 1) chats = chats.slice(0, -1);   // yer dolduysa en eski sohbet gider
  }
  function add(c, m) {
    c.msgs = B.keep(c.msgs.concat(m)); c.at = Date.now();
    if (!c.title && m.role === 'user') c.title = B.title(m.content);
    if (c === chat) store(); else save(CHATS, chats);
    drawChats();
  }

  // ---------- modele verilen bilgiler ----------
  function light(img) {
    if (!img) return null;
    const c = document.createElement('canvas'); c.width = 32; c.height = 18;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, 32, 18);
    const d = g.getImageData(0, 0, 32, 18).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) n += 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
    return Math.round(n / (d.length / 4) / 2.55);
  }
  const attempt = (f, d) => { try { return f(); } catch (e) { return d; } };   // bir bolumun bilgisi alinamazsa otekilerle cevap verilir
  function info() {
    const c = st.channelInfo(), vr = U.getVr && U.getVr(), cov = attempt(() => window.ACTHUMB.brief(), null), src = read || (vr ? { name: vr.name, words: vr.words, end: vr.end, pieces: vr.f && vr.f.clips && vr.f.clips.length, media: vr.f && vr.f.clips && vr.f.clips[0] && vr.f.clips[0].media } : cov && cov.video) || null;
    const words = src && src.words, last = words && words.length ? words[words.length - 1].end : 0;
    const errs = ($('log').innerText || '').split('\n').filter((x) => /⚠/.test(x));
    const tab = document.querySelector('.tab.on');
    return {
      tab: tab && tab.textContent, busy: A.isBusy(), me, today: new Date().toLocaleDateString('tr-TR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }),
      channel: c && { name: c.ad, handle: c.kulp, subs: c.abone }, stats: attempt(() => window.ACSTATS.brief(), null),
      video: src && { name: src.name, end: src.end, game: attempt(() => window.ACTHUMB.gameOf(src.media || '', src.name, src.words), ''), pieces: src.pieces, pace: last > 30 ? Math.round(words.length / (last / 60)) : null }, words,
      moments: vr && vr.items ? vr.items.map((m) => ({ s: m.s, e: m.e, score: m.vs && m.vs.score != null ? m.vs.score : m.score, title: m.event || m.title || m.yazi || '', why: m.why || '', on: m.on })) : [],
      covers: cov ? cov.covers.map((d) => Object.assign({}, d, { img: undefined, light: attempt(() => light(d.img), null) })) : [],
      report: $('all_report').innerText, log: errs
    };
  }

  // ---------- cizim ----------
  const NS = 'http://www.w3.org/2000/svg';
  function icon(id, px, cls) {   // index.html'deki cizimler (#maskot, #i-...)
    const s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use');
    s.setAttribute('width', px); s.setAttribute('height', px); s.setAttribute('class', cls || ''); u.setAttribute('href', '#' + id); s.appendChild(u);
    return s;
  }
  const mascot = (px) => icon('maskot', px, 'mk');
  const friend = (px) => (window.ACMASCOT ? window.ACMASCOT.make(px) : mascot(px));   // tutulup sallanabilen figur
  const list = $('bot_list');
  document.querySelector('.botbar').addEventListener('click', (e) => { if (!e.target.closest('button,textarea')) $('bot_text').focus(); });
  const NEAR = 60, TITLES_MS = 12000;
  let stick = true;   // kisi yukari kaydirdiysa cevap yazilirken liste asagi cekilmez
  const atEnd = (force) => { if (force || stick) list.scrollTop = list.scrollHeight; };
  list.addEventListener('scroll', () => { stick = list.scrollHeight - list.scrollTop - list.clientHeight < NEAR; });
  // Fare tekerlegi sohbette kalir: arkadaki panel kaymaz; imlec bos bir yerdeyse mesajlar kayar
  $('bot').addEventListener('wheel', (e) => {
    if (e.ctrlKey || !e.deltaY) return;
    let x = e.target;
    while (x && x !== $('bot') && !(x.scrollHeight > x.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(x).overflowY))) x = x.parentElement;
    if (x && x !== $('bot') && (e.deltaY < 0 ? x.scrollTop > 0 : x.scrollTop + x.clientHeight < x.scrollHeight - 1)) return;
    e.preventDefault();
    if (x === $('bot')) list.scrollTop += e.deltaY;
  }, { passive: false });
  const state = (t) => { $('bot_state').textContent = T(t || 'Sormaya hazır'); };
  const TAB_NAMES = { cut: 'Kes', subs: 'Altyazı', shorts: 'Shorts · Kapak', pub: 'Yayın', chan: 'Kanal', tools: 'Araçlar', set: 'Ayarlar', home: 'Ana' };
  // Oneri satirlari ("- ..."): tiklaninca kopyalanir
  function pickLines(box, m) {
    const p = box.querySelector('p'); p.textContent = '';
    B.plain(m.content).split('\n').forEach((ln) => {
      const t = /^- (.+)/.exec(ln);
      if (!t) { if (ln.trim()) p.appendChild(el('span', 'botline', ln)); return; }
      const b = btn('botpick', '', () => { if (A.copyText(t[1]) !== false) { b.classList.add('ok'); setTimeout(() => b.classList.remove('ok'), COPIED_MS); } }, T('Kopyala'));
      b.append(el('span', '', t[1]), icon('i-copy', 14)); p.appendChild(b);
    });
  }
  // Yapay zekanin yazisi: paragraf, madde ve kalin sozcukler (her parca duz metin olarak basilir, HTML calismaz)
  function paintText(p, text) {
    p.textContent = '';
    B.rich(text).forEach((l) => {
      const r = el('span', 'botln ' + l.t);
      if (l.t !== 'p') r.appendChild(el('i', '', l.t === 'no' ? l.no + '.' : ''));
      const t = el('span'); l.parts.forEach((x) => t.appendChild(el(x.b ? 'b' : 'span', '', x.s)));
      r.appendChild(t); p.appendChild(r);
    });
  }
  function extras(box, m) {
    if (m.idea === 'baslik') pickLines(box, m);
    if (m.links) {   // yalnizca kisi kaynak isteyince
      const s = el('div', 'botsrc');
      m.links.forEach((x) => s.appendChild(btn('botlink', x.ad, () => window.ACLINK.source(x.url), x.url)));
      box.appendChild(s);
    }
    const go = m.acts || m.links ? [] : B.tabsIn(m.content);
    if (go.length) {
      const r = el('div', 'mini');
      go.forEach((k) => r.appendChild(btn('sec', `${T(TAB_NAMES[k])} ${T('sekmesini aç')}`, () => { document.querySelector(`.tab[data-tab="${k}"]`).click(); show(false); })));
      box.appendChild(r);
    }
    if (m.cut) box.appendChild(el('small', 'botcut', T('Burada durdurdun.')));
    if (m.offers) {   // kendiliginden yazdigi mesajin onerileri
      const r = el('div', 'mini');
      m.offers.forEach((o) => r.appendChild(btn('sec', o, () => { if (!running) ask(o); })));
      box.appendChild(r);
    }
    if (!m.acts && m.content) {
      const c = btn('botcopy', '', () => { if (A.copyText(B.plain(m.content)) !== false) { c.classList.add('ok'); setTimeout(() => c.classList.remove('ok'), COPIED_MS); } }, T('Kopyala'));
      c.appendChild(icon('i-copy', 14)); box.appendChild(c);
    }
  }
  // Is karti: yapilacak her is bir satir; surerken canli durumu yazar
  const MARK = { ok: 'i-ok', bad: 'i-bad' };
  function drawActs(box, m) {
    let c = box.querySelector('.botacts');
    if (!c) { c = el('div', 'botacts'); box.appendChild(c); }
    c.textContent = '';
    m.acts.forEach((j) => {
      const r = el('div', `botact ${j.st || ''}`), i = el('i'), t = el('div');
      if (MARK[j.st]) i.appendChild(icon(MARK[j.st], 9));
      t.append(el('b', '', j.name), el('small', '', j.text || (j.st === 'now' ? T('Başlıyor') : j.st ? '' : T('Sırada'))));
      r.append(i, t);
      if (j.st === 'now' && j.long) r.appendChild(btn('sec', T('Durdur'), () => { const b = $('all_stop').offsetParent ? $('all_stop') : $('stop'); b.onclick(); }));
      c.appendChild(r);
    });
    return c;
  }
  // Kullanicinin yuzu: bagli kanalin resmi (yoksa bir sey konmaz)
  function face() {
    const c = st.channelInfo();
    if (!c || !c.resim || !fs.existsSync(c.resim)) return null;
    const i = el('img', 'botface'); i.alt = ''; i.title = c.ad || ''; i.onerror = () => i.remove(); i.src = A.fileUrlOf(c.resim) + '?' + (c.t || '');
    return i;
  }
  function bubble(m) {
    const mine = m.role === 'user', row = el('div', 'botmsg ' + (mine ? 'me' : 'it')), box = el('div'), p = el('p', '', mine ? m.content : '');
    if (!mine) paintText(p, m.content);
    row.dataset.text = B.plain(m.content);
    if (mine) { row.appendChild(box); const f = face(); if (f) row.appendChild(f); } else row.append(mascot(26), box);
    box.appendChild(p);
    if (m.acts) drawActs(box, m);
    if (!mine) extras(box, m);
    list.appendChild(row);
    return { row, box, p };
  }
  const DO = [['10 kapak yap', 'i-pic'], ['5 Shorts çıkar', 'i-phone'], ['Sessizlikleri kes', 'i-cut'], ['Videomu oku', 'i-read']];
  const TALK = [['Bu videoya başlık öner', 'i-title'], ['Bu videoya kapak öner', 'i-pic'], ['Kanalıma bakıp fikir ver', 'i-chart'], ['Yeni video fikri araştır', 'i-search']];
  function hello() {
    const h = el('div', 'bothello'), c = st.channelInfo(), g = B.greet(new Date().getHours(), c && c.ad, seed);
    const group = (name, qs) => { const s = el('div', 'botasks'); s.appendChild(el('small', '', T(name))); qs.forEach(([q, pic]) => { const b = btn('', '', () => ask(T(q))), i = el('i'); i.appendChild(icon(pic, 17)); b.append(i, el('span', '', T(q))); s.appendChild(b); }); return s; };
    h.append(friend(76), el('b', '', T(g.text).replace('{AD}', g.name)), el('p', '', T(g.sub)));
    const two = el('div', 'bottwo'); two.append(group('Hızlı işler', DO), group('Fikir al', TALK)); h.appendChild(two);
    list.appendChild(h);
  }
  function draw() {
    list.textContent = '';
    if (chat.msgs.length) chat.msgs.forEach(bubble); else hello();
    atEnd(true); drawChats();
  }
  // ---------- kenardaki sohbet listesi: gruplar (kisinin kendi actigi), sonra gune gore; her baslik daraltilabilir ----------
  let shut = load(SHUT), menuFor = '', typing = '';   // daraltilan basliklar; menusu acik sohbet; yazi kutusu acik is ('ad' | 'grup')
  const saveChats = () => { save(CHATS, chats); drawChats(); };
  // Cevap yazan betik hala aciksa 'dur' isareti ve soru dosyasi silinmez; betik kapaninca temizlenir
  const wipeFiles = () => { if (talks || listening) { wipeLater = true; return; } wipeLater = false; if (window.ACCLEAN) window.ACCLEAN.chats(); };
  function removeChat(c) { if (running && c === chat) running.stop(); wipeFiles(); chats = chats.filter((x) => x.id !== c.id); save(CHATS, chats); if (chat.id === c.id) newChat(); else drawChats(); }
  // Tek tikla silinir; yanlis basilirsa birkac saniye geri alinabilir
  const UNDO_MS = 8000;
  let undoTimer = 0;
  function undoable(text, back) {
    const u = $('bot_undo'), hide = () => { clearTimeout(undoTimer); u.style.display = 'none'; };
    u.textContent = ''; clearTimeout(undoTimer);
    u.append(el('span', '', T(text)), btn('', T('Geri al'), () => { hide(); back(); }));
    u.style.display = 'flex'; undoTimer = setTimeout(hide, UNDO_MS);
  }
  function removeAll() {
    if (!chats.length) return;
    if (running) running.stop();   // once durur: yarim cevap silinen sohbeti geri getirmesin
    const old = chats;
    wipeFiles();
    chats = []; save(CHATS, chats); newChat();
    undoable('Bütün sohbetler silindi', () => { chats = chats.concat(old).slice(0, CHATS_MAX); saveChats(); });
  }
  function clearChat(c) {
    if (running && c === chat) running.stop();
    const old = c.msgs;
    if (!old.length) return;
    c.msgs = []; menuFor = '';
    if (c === chat) draw();
    saveChats();
    undoable('Sohbet temizlendi', () => { c.msgs = B.keep(old.concat(c.msgs)); if (c === chat) draw(); saveChats(); });
  }
  function field(value, hint, done) {   // satir ici yazi kutusu: Enter kaydeder, Esc vazgecer
    const i = el('input', 'botfield'); i.type = 'text'; i.maxLength = 40; i.value = value; i.placeholder = T(hint);
    let over = false;
    const end = (ok) => { if (over) return; over = true; menuFor = typing = ''; const v = i.value.trim(); if (ok && v) done(v); saveChats(); };
    i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') end(true); else if (e.key === 'Escape') end(false); };
    i.onblur = () => end(true);
    setTimeout(() => { if (i.isConnected) { i.focus(); i.select(); } }, 0);
    return i;
  }
  function chatMenu(c) {
    const m = el('div', 'botmenu');
    if (typing === 'ad') { m.appendChild(field(c.title || '', 'Sohbetin adı', (v) => { c.title = v; })); return m; }
    if (typing === 'grup') { m.appendChild(field('', 'Grubun adı', (v) => { c.grup = v; })); return m; }
    chatItems(c).forEach((x) => m.appendChild(btn(x.del ? 'del' : '', x.t, x.f)));
    return m;
  }
  // Uc nokta ve sag tik ayni secenekleri gosterir
  function chatItems(c) {
    const type = (k) => () => { menuFor = c.id; typing = k; drawChats(); }, item = (t, f, del) => ({ t, f, del, raw: true });
    return [item(T('Adını değiştir'), type('ad'))]
      .concat(B.groups(chats).filter((g) => g !== c.grup).map((g) => item(`${T('Şuraya taşı')}: ${g}`, () => { c.grup = g; menuFor = ''; saveChats(); })))
      .concat(item(T('Yeni gruba koy'), type('grup')), c.grup ? item(T('Gruptan çıkar'), () => { delete c.grup; menuFor = ''; saveChats(); }) : [], item(T('Sohbeti temizle'), () => clearChat(c)), item(T('Sohbeti sil'), () => { menuFor = ''; removeChat(c); }, true));
  }
  function rightClick(target) {
    const row = target.closest('.botchat'), c = row && chats.find((x) => x.id === row.dataset.id), pick = target.closest('.botpick'), msg = target.closest('.botmsg');
    if (c) return [{ t: 'Sohbeti aç', f: () => openChat(c) }].concat(chatItems(c));
    return [pick && { t: 'Bu başlığı kopyala', f: () => A.copyText(pick.textContent) }, msg && msg.textContent.trim() && { t: 'Mesajı kopyala', f: () => A.copyText(msg.dataset.text || msg.querySelector('p').textContent) },
      target.closest('#bot') && chat.msgs.length && { t: 'Bu sohbeti temizle', f: () => clearChat(chat) }, target.closest('#bot') && chats.length && { t: 'Bütün sohbetleri sil', del: true, f: removeAll }];
  }
  function drawChats() {
    const box = $('bot_chats');
    box.textContent = '';
    $('bot_wipe').disabled = !chats.length;
    if (!chats.length) box.appendChild(el('div', 'hint', T('Sohbetlerin burada birikir.')));
    B.sections(chats, Date.now()).forEach((sec) => {
      const closed = shut.includes(sec.key), h = btn('bothead2' + (closed ? ' shut' : ''), '', () => { shut = closed ? shut.filter((k) => k !== sec.key) : shut.concat(sec.key); save(SHUT, shut); drawChats(); }, T(closed ? 'Aç' : 'Daralt'));
      h.append(icon('i-down', 11), el('span', '', sec.group ? sec.name : T(sec.name)), el('em', '', sec.chats.length));
      box.appendChild(h);
      if (closed) return;
      sec.chats.forEach((c) => {
        const open = menuFor === c.id, r = el('div', 'botchat' + (chat && c.id === chat.id ? ' on' : '') + (open ? ' open' : ''));
        r.dataset.id = c.id;
        const dots = btn('iconbtn', '', () => { menuFor = open ? '' : c.id; typing = ''; drawChats(); }, T('Seçenekler'));
        dots.appendChild(icon('i-dots', 14));
        r.append(btn('', c.title || T('Sohbet'), () => openChat(c), c.title), dots);
        box.appendChild(r);
        if (open) box.appendChild(chatMenu(c));
      });
    });
  }
  // Dar panelde liste ustte acilir, genis panelde kenarda durur; dugme ikisini de acip kapatir
  const wide = () => window.matchMedia('(min-width:700px)').matches;
  const side = (on) => $('bot').classList.toggle('side', on);
  const fold = (on) => { $('bot').classList.toggle('nar', on); save(FOLD, on ? [1] : []); };
  $('bot').classList.toggle('nar', load(FOLD).length > 0);
  function openChat(c) { menuFor = typing = ''; if (running) running.stop(); chat = c; draw(); side(false); }
  function newChat() { if (running) running.stop(); seed++; chat = { id: Date.now().toString(36), title: '', at: Date.now(), msgs: [] }; draw(); side(false); $('bot_text').focus(); }
  function drawMe() {
    const box = $('bot_me');
    box.textContent = '';
    if (!me.length) box.appendChild(el('div', 'hint', T('Henüz bir şey yok. Kendinden bahsettikçe burada birikir; istediğini silebilirsin.')));
    me.forEach((x, i) => { const r = el('div', 'botme'); r.append(el('span', '', x), btn('iconbtn', '×', () => { me = me.filter((_, k) => k !== i); save(ME, me); drawMe(); }, T('Sil'))); box.appendChild(r); });
  }
  function show(on) {
    $('bot').style.display = on ? 'flex' : 'none'; document.documentElement.classList.toggle('sohbet', on);   // arkadaki sayfa kaymaz
    $('bot_open').classList.toggle('on', on);
    st.chatting(on);   // sohbet acikken model iki mesaj arasinda kapanmaz
    if (!on) { if (listening) listening.stop(); return; }
    peek(null);
    if (!chat) newChat(); else if (running || list.querySelector('.botact.now')) atEnd(true); else draw();   // suren cevap / is karti yerinde kalir
    drawMe();
    if (!A.isBusy() && !st.isRunning()) prepare();
    $('bot_text').focus();
  }

  // Sohbet kapaliyken gelen cevap: sag altta kucuk figur ve cevabin ozeti; tiklayinca o sohbet acilir
  const hidden = () => $('bot').style.display === 'none';
  function peek(text, c) {
    const box = $('bot_peek');
    box.classList.toggle('on', !!text);
    if (!text) return;
    box.textContent = '';
    const b = btn('', '', () => { if (c && c !== chat && !running) chat = c; show(true); }, T('Sohbeti aç')), t = el('span');
    t.append(el('b', '', 'Chat Coliez'), el('span', '', B.brief(B.plain(text))));
    b.append(mascot(34), t);
    box.append(b, btn('iconbtn', '×', () => peek(null), T('Kapat')));
  }

  // Sormadan yazilan mesaj (js/botnudge.js): acik sohbete eklenir, sohbet bossa yeni sohbet olur; pencere kapaliysa altta gorunur
  function note(text, offers) {
    const m = { role: 'assistant', content: text, offers };
    if (!chat) newChat();
    if (!chat.msgs.length) { chat.title = T('Chat Coliez yazdı'); list.textContent = ''; }
    add(chat, m); bubble(m); atEnd();
    if (hidden()) peek(text, chat);
  }

  // ---------- soru - cevap ----------
  function setRunning(r) {
    running = r;
    $('bot').classList.toggle('think', !!r);
    $('bot_send').title = T(r ? 'Durdur' : 'Gönder');
    if (!r) state();
  }
  const dirOf = () => path.join(A.outDir(), 'bot');
  let talks = 0, wipeLater = false;   // acik bot.py sayisi
  const talkTo = (inp, onEvent) => { talks++; return st.run(st.P.mainPy(), [st.P.script('bot.py'), '--input', inp, '--llama', st.P.llama(), '--model', st.P.llm()], null, null, onEvent).finally(() => { talks--; if (wipeLater) wipeFiles(); }); };
  const write = (file, o) => { fs.mkdirSync(dirOf(), { recursive: true }); fs.writeFileSync(file, JSON.stringify(o), 'utf8'); };
  // Sohbet acilir acilmaz model yuklenir ve rehberi okur: ilk soru beklemesin
  function prepare() {
    if (warming || !st.hasModel()) return;
    const inp = path.join(dirOf(), 'hazir.json');
    try { write(inp, Object.assign(B.parts(info()), { warm: true })); } catch (e) { return; }
    warming = talkTo(inp).catch(() => {}).then(() => { warming = null; });
  }
  async function ask(text) {
    if (!chat) show(true);   // pencere hic acilmadan soruldu
    const q = String(text || '').trim().slice(0, 3000), c = chat;
    const before = c.msgs.filter((m) => m.role === 'assistant').pop();
    const idea = B.asksIdea(q) || B.refines(q, before && before.idea), now = idea ? null : X.parse(q);
    if (!q || (running && !X.instant(now))) return;   // "dur" cevap beklerken de calisir
    if (!c.msgs.length) list.textContent = '';
    add(c, { role: 'user', content: q });
    bubble({ role: 'user', content: q }); atEnd(true);
    if (now) return act(c, now, q);
    if (B.asksSource(q)) {
      const links = B.sourcesOf(c.msgs), m = { role: 'assistant', content: T(links.length ? 'Şuralara baktım:' : 'Bunun için internete bakmadım, bildiklerimden cevapladım.') };
      if (links.length) m.links = links;
      add(c, m); bubble(m); atEnd(true);
      return;
    }   // acik komut: model beklenmez
    const hi = idea ? '' : window.ACQUICK.reply(q, window.ACI18N ? window.ACI18N.lang : 'tr');
    if (hi) { const m = { role: 'assistant', content: hi }; add(c, m); bubble(m); atEnd(true); return; }   // selam, tesekkur: hemen
    let left = false;   // Premiere'e bakilirken de "cevap yaziliyor" sayilir: ikinci mesaj ikinci cevabi baslatmaz, sohbet degisirse vazgecilir
    if (!idea) setRunning({ stop: () => { left = true; const m = { role: 'assistant', content: T('Durduruldu.') }; add(c, m); if (c === chat) { bubble(m); atEnd(true); } setRunning(null); } });
    const live = idea ? null : await window.ACPRE.state().catch(() => null), said = !left && live && window.ACPRE.answer(q, live);
    if (left) return;
    if (!idea) setRunning(null);
    if (said) { const m = { role: 'assistant', content: said }; add(c, m); bubble(m); atEnd(true); return; }   // proje sorusu: Premiere'den okunan bilgi yeter
    if (!st.hasModel()) { const m = { role: 'assistant', content: T('Yazı modeli kurulu değil. Kurulumu çalıştır.') }; add(c, m); bubble(m); atEnd(true); return; }
    const { row, box, p } = bubble({ role: 'assistant', content: '' }), id = Date.now().toString(36), inp = path.join(dirOf(), `soru_${id}.json`), stop = path.join(dirOf(), `dur_${id}`);
    let part = '', done = false, fact = '', jobs = null;
    const pen = window.ACTYPE.make((t) => { paintText(p, t); atEnd(); });
    const say = (t) => { pen.stop(); p.textContent = t; row.classList.add('wait'); atEnd(); };
    say(T('Düşünüyorum')); state('Düşünüyor');
    setRunning({ stop: () => { try { fs.writeFileSync(stop, ''); } catch (e) { /* cevap kendi biter */ } if (!done) finish({ cut: true }); } });
    const finish = (end) => {   // cevap bitince hemen gosterilir; kisi notu arkadan gelir
      done = true;
      const m = { role: 'assistant', content: B.clean((end && end.metin) || part) || T('Durduruldu.'), src: (end && end.kaynak) || [] };
      if (idea) m.idea = idea;
      if (end && end.cut && part) m.cut = true;
      row.classList.remove('wait'); row.dataset.text = B.plain(m.content);
      if (part) pen.end(m.content, () => { extras(box, m); atEnd(); }); else { pen.stop(); paintText(p, m.content); extras(box, m); atEnd(); }
      add(c, m); setRunning(null);
      if (hidden()) peek(m.content, c);
    };
    try {
      if (idea && !A.isBusy()) { say(T('Önce videonu okuyorum')); state('Okuyor'); await readVideo(); }   // her seferinde: arada baska sequence acilmis olabilir (okunan video onbellekten hemen gelir)
      let more = {};
      if (idea && !done) {
        say(T('Kanalının başlıklarına bakıyorum'));
        const v = info(), named = (v.video && v.video.game) || attempt(() => window.ACTHUMB.gameOf('', v.video.name, v.words), '') || '', titles = await Promise.race([window.ACMETA.titles().catch(() => ''), new Promise((r) => setTimeout(r, TITLES_MS, ''))]);
        more = { idea, titles, spoken: !!(v.words || []).length, speech: (v.words || []).map((w) => w.text || w.w || '').join(' ').slice(0, 120000), game: named, aliases: (window.ACLOGO && named && window.ACLOGO.shortNames(named)) || [], source: A.baseVideoName((v.video && v.video.name) || ''), episode: (v.video && v.video.name && window.ACMETA.ownEpisode(v.video.name)) || 0 };
      }
      if (done) return;
      const items = idea ? [] : X.related(q, X.collect());
      const now0 = info(), look = live ? window.ACPRE.text(live) : '', known = X.related(q, X.collect(), 10).filter((x) => x.kind !== 'button').map((x) => { const e = $(x.id); return `${x.where ? x.where + ' > ' : ''}${x.name}: ${e.type === 'checkbox' ? (e.checked ? 'açık' : 'kapalı') : x.options ? (e.options[e.selectedIndex] || {}).textContent || '' : e.value}`; }).join('\n');
      write(inp, Object.assign(B.parts(now0), { premiere: look, panel: known, playing: (now0.video && now0.video.game) || '', messages: B.recent(c.msgs), me, stop, net: navigator.onLine !== false, want: !idea && X.wants(q, items), core: X.CORE.map((x) => `${x.id}: ${x.d}${x.arg ? ` (değer: ${x.arg})` : ''}`), items: items.map(X.line), ids: X.CORE.concat(items).map((x) => x.id) }, more));
      const end = await talkTo(inp, (ev) => {
        if (ev.asama === 'bot_not') fact = String(ev.metin || '').trim();
        if (done) return;
        if (ev.asama === 'bot_ariyor') { say(`${T('İnternette araştırıyorum')}: ${ev.metin}`); state('Araştırıyor'); }
        else if (ev.asama === 'bot_komut') { jobs = ev.isler || []; done = true; row.remove(); setRunning(null); }
        else if (ev.asama === 'tamam') finish(ev);
        else if (ev.asama === 'bot') { part = B.clean(ev.metin); if (!part) return; if (row.classList.contains('wait')) { row.classList.remove('wait'); p.textContent = ''; } pen.to(part); state('Yazıyor'); }
      });
      if (jobs) return act(c, jobs, q);
      if (!done) finish(end);
      if (fact && !me.some((x) => x.toLowerCase() === fact.toLowerCase())) { me = me.concat(fact).slice(-ME_MAX); save(ME, me); drawMe(); }
    } catch (e) {
      if (!done) { pen.stop(); row.classList.remove('wait'); p.textContent = part || (e.cancelled ? T('Durduruldu.') : `${T('Olmadı')}: ${e.message}`); setRunning(null); if (!e.cancelled) log('⚠ Chat Coliez: ' + e.message); }
    } finally {
      for (const f of [inp, stop]) { try { fs.unlinkSync(f); } catch (e) { /* yok */ } }
      atEnd();
    }
  }

  // ---------- isleri yapma ----------
  async function act(c, jobs, q) {
    const list0 = X.prepare(jobs, q), risky = list0.filter((j) => j.risky);
    if (!list0.length) { const m = { role: 'assistant', content: T('Bunu panelde bulamadım. Biraz daha açık yazar mısın?') }; add(c, m); if (c === chat) { bubble(m); atEnd(true); } return; }
    const m = { role: 'assistant', content: T(risky.length ? 'Bunun geri dönüşü yok, yapayım mı?' : 'Hemen yapıyorum.'), acts: list0.map((j) => ({ name: j.name, st: '', text: '', long: !!X.coreOf(j.id) })) };
    const { box, p } = bubble(m); atEnd(true);
    if (risky.length) {
      const yes = await new Promise((res) => { const r = el('div', 'mini'); r.append(btn('', T('Evet, yap'), () => { r.remove(); res(true); }), btn('sec', T('Vazgeç'), () => { r.remove(); res(false); })); box.appendChild(r); atEnd(true); });
      if (!yes) { m.acts.forEach((x) => { x.st = 'bad'; x.text = T('Vazgeçildi'); }); m.content = p.textContent = T('Tamam, dokunmadım.'); drawActs(box, m); add(c, m); return; }
      p.textContent = T('Hemen yapıyorum.');
    }
    let gone = false;
    for (let i = 0; i < list0.length; i++) {
      const a = m.acts[i];
      Object.assign(a, { st: 'now', text: A.isBusy() ? T('Süren iş bitince başlayacak') : '' });
      drawActs(box, m); atEnd();
      const live = setInterval(() => { const t = String($('info').textContent || '').trim(), s = box.querySelector('.botact.now small'); if (t && s) s.textContent = a.text = t; }, LIVE_MS);
      const r = await X.runOne(list0[i], () => gone);
      clearInterval(live);
      if (r.text === T('İptal edildi.')) gone = true;   // Durdur: siradakiler de baslamaz
      Object.assign(a, { st: r.ok ? 'ok' : 'bad', text: (r.ok && a.name.includes(': ') && !a.long ? '' : r.text) || (r.ok ? T('Bitti.') : T('Olmadı')) });
      drawActs(box, m); atEnd();
    }
    const good = m.acts.filter((a) => a.st === 'ok').length;
    m.content = p.textContent = T(good === m.acts.length ? 'Tamamdır, hallettim.' : good ? 'Bir kısmı oldu, kalanına bak.' : m.acts.every((a) => a.text === T('İptal edildi.')) ? 'Tamam, durdurdum.' : 'Bu sefer olmadı, sebebi aşağıda.');
    add(c, m);
    if (c === chat && !box.isConnected && !running) draw();   // is surerken sohbetten cikilip donuldu: kart yeniden cizilir
    if (hidden()) peek(`${m.content} ${m.acts.map((a) => (a.text && a.st === 'bad' ? `${a.name}: ${a.text}` : a.name)).join(', ')}`, c);
  }

  // ---------- sesle yazma ----------
  async function listen() {
    if (listening) return listening.stop();
    if (running) return;
    const stop = path.join(dirOf(), `ses_${Date.now().toString(36)}`), wrap = $('bot'), bar = $('bot_wave');
    let end = null;
    fs.mkdirSync(dirOf(), { recursive: true });
    listening = { stop: () => { try { fs.writeFileSync(stop, ''); } catch (e) { /* kendi biter */ } } };
    const bars = Array.from(bar.querySelectorAll('i')), wave = bars.map(() => 0), paintWave = () => bars.forEach((b, i) => { b.style.transform = `scaleY(${Math.max(WAVE_MIN, wave[i])})`; });
    let live = null;   // soylenenler konusurken sohbette, kisinin kendi balonunda belirir
    paintWave();
    wrap.classList.add('listen', 'wake'); state('Mikrofon açılıyor');
    try {
      end = await st.run(st.P.mainPy(), [st.P.script('dictate.py'), '--model', $('submodel').value, '--lang', $('sublang').value, '--stop', stop], null, null, (ev) => {
        if (ev.asama === 'ses') {   // en yeni ses sagda; dalga konustukca sola akar
          if (wrap.classList.contains('wake')) { wrap.classList.remove('wake'); state('Dinliyorum'); }
          wave.shift(); wave.push(ev.seviye / 100); paintWave();
          $('bot_mic').style.boxShadow = `0 0 0 ${Math.round(ev.seviye / 12)}px rgba(184,64,75,.35)`;
        }
        else if (ev.asama === 'ses_metin') {
          if (!live) { if (!chat.msgs.length) list.textContent = ''; live = bubble({ role: 'user', content: '' }); live.row.classList.add('live'); }
          live.p.textContent = ev.metin; atEnd(true);
        }
        else if (ev.asama === 'ses_yaziliyor') wrap.classList.add('hear');   // dalga durmaz: sozun sonu yazilirken de dinliyor gibi akar
      });
    } catch (e) { const m = { role: 'assistant', content: e.message }; if (!chat.msgs.length) list.textContent = ''; bubble(m); atEnd(true); }
    wrap.classList.remove('listen', 'hear', 'wake'); $('bot_mic').style.boxShadow = ''; listening = null; state();
    try { fs.unlinkSync(stop); } catch (e) { /* yok */ }
    if (live) live.row.remove();
    const said = end && String(end.metin || '').trim();
    if (said && wrap.style.display !== 'none') ask(said);
    else if (live && !chat.msgs.length) draw();
  }

  const submit = () => { const t = $('bot_text').value; if (running && !X.instant(X.parse(t))) return running.stop(); $('bot_text').value = ''; grow(); ask(t); };
  const grow = () => { const x = $('bot_text'); x.style.height = '36px'; x.style.height = Math.min(140, x.scrollHeight) + 'px'; $('bot').classList.toggle('typed', !!x.value.trim()); };
  $('bot_text').oninput = grow;
  $('bot_open').onclick = () => show($('bot').style.display === 'none');
  document.querySelectorAll('.chatopen').forEach((b) => { b.onclick = () => show(true); });   // is surerken de konusulur
  $('bot_close').onclick = () => show(false);
  document.querySelector('.bothead .mk').replaceWith(friend(30));
  $('bot_new').onclick = newChat;
  $('bot_wipe').onclick = removeAll;
  $('bot_menu').onclick = () => (wide() ? fold(!$('bot').classList.contains('nar')) : side(!$('bot').classList.contains('side')));
  $('bot_dim').onclick = () => side(false);
  $('bot_mic').onclick = listen;
  $('bot_send').onclick = submit;
  $('bot_text').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!running || X.instant(X.parse($('bot_text').value))) submit(); } else if (e.key === 'Escape') show(false); };
  // Timeline'daki konusma: daha once yaziya dokulduyse hemen, yoksa bir kez dinlenir
  const readVideo = () => A.sourceJob(async (f) => {
    const r = await A.timelineWords(f.clips, [], false, T('Videon okunuyor'), false), end = parseFloat(String(await A.evalJSX('getSeqEnd()'))) || 0;
    read = { name: (f.info && f.info.name) || '', words: r.words, end, pieces: f.clips.length, media: (f.clips[0] && f.clips[0].media) || '' };
    log('✔ ' + T('Videonu okudum. Şimdi hakkında ne istersen sorabilirsin.'));
    return true;
  }, null, null, T('Videon okunuyor'));
  window.ACBOT = { rightClick, note, running: () => !!running, show, ask, info, listen, read: readVideo };
})();
