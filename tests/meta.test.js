// js/meta.js: bolum numarasi ve kanal basliklari baska videoya / baska kanala gecmez
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');

function panel() {
  const la = fs.mkdtempSync(path.join(os.tmpdir(), 'meta-test-')), els = {}, store = {}, seen = [];
  const el = (id) => (els[id] = els[id] || { value: '', dataset: {}, on: {}, addEventListener(k, f) { this.on[k] = f; } });
  const keep = { window: global.window, document: global.document, localStorage: global.localStorage, la: process.env.LOCALAPPDATA };
  process.env.LOCALAPPDATA = la;
  const st = { ch: '@biri', needLlm() {}, creator: () => 'Biri', channelArg: () => st.ch, channelInfo: () => st.info || null, during: null,
    P: { mainPy: () => 'py', script: (x) => x, llama: () => 'l', llm: () => 'm', ytdlp: () => 'y' },
    async run(py, args) {
      const at = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : '');
      if (args[0] === 'channel_info.py') { fs.writeFileSync(at('--titles'), JSON.stringify([st.ch])); if (st.during) st.during(); return { kaynak: 'rss' }; }
      seen.push({ episode: at('--episode'), titles: at('--titles'), channel: at('--channel'), handle: at('--handle'), searches: at('--searches'), tmp: path.dirname(at('--out')) });
      if (st.fail) throw new Error('iptal');
      fs.writeFileSync(at('--out'), JSON.stringify({ basliklar: [], aciklama: 'a', bolum_metni: '', hashtagler: [], etiket_metni: '', bolumler: [] }));
      return {};
    } };
  global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  global.document = { getElementById: el };
  global.window = { ACSTUDIO: st, ACSTUDIOCORE: require('../js/studio-core.js'),
    ACF: { $: el, T: (x) => x, log() {}, copyText: () => true, videoDir: () => la, baseVideoName: (n) => n.replace(' (Coliez)', ''), S: { buildLines: () => [{ s: 0, e: 1, text: 'x' }] },
      timelineWords: async () => ({ words: [{ text: 'x', s: 0, e: 1 }] }) } };
  delete require.cache[require.resolve('../js/meta.js')];
  require('../js/meta.js');
  return { el, st, seen, meta: global.window.ACMETA, make: (name) => global.window.ACMETA.make({ clips: [] }, { name }),
    done() { Object.assign(global, { window: keep.window, document: keep.document, localStorage: keep.localStorage }); process.env.LOCALAPPDATA = keep.la; fs.rmSync(la, { recursive: true, force: true }); } };
}

test('episode number typed for one video is not carried over to the next', async () => {
  const p = panel();
  try {
    p.el('m_episode').value = '7';
    await p.make('A'); await p.make('A (Coliez)');
    await p.make('B');
    assert.equal(p.el('m_episode').value, '0');
    p.el('m_episode').value = '7'; p.el('m_episode').on.change();   // B icin bilerek yeniden yazildi
    await p.make('B');
    assert.deepEqual(p.seen.map((x) => x.episode), ['7', '7', '', '7']);
  } finally { p.done(); }
});

test('titles of a disconnected or replaced channel are never used', async () => {
  const p = panel();
  try {
    assert.ok(await p.meta.titles());
    p.st.ch = '@baska';
    assert.deepEqual(JSON.parse(fs.readFileSync(await p.meta.titles(), 'utf8')), ['@baska']);   // 10 dakikalik bekleme yeni kanala uygulanmaz
    p.st.ch = '';
    assert.equal(await p.meta.titles(), '');
    await p.make('A');
    p.st.ch = '@biri'; p.st.during = () => { p.st.ch = '@yeni'; };   // liste inerken kanal degisti
    await p.make('A');
    assert.deepEqual(p.seen.map((x) => x.titles), ['', '']);
  } finally { p.done(); }
});

test('handle of the linked channel is passed, none without a channel', async () => {
  const p = panel();
  try {
    p.st.ch = 'UC123'; p.st.info = { ad: 'Biri', kulp: '@birikulp' }; await p.make('A');
    p.st.info = null; p.st.ch = '@biri'; await p.make('A');
    p.st.ch = ''; await p.make('A');
    assert.deepEqual(p.seen.map((x) => x.handle), ['@birikulp', '@biri', '']);
    assert.match(p.seen[0].searches, /aramalar\.json$/);
  } finally { p.done(); }
});

test('cancelled or failed job leaves no transcript in the temp folder', async () => {
  const p = panel();
  try {
    p.st.fail = true;
    await assert.rejects(p.make('A'));
    assert.equal(fs.existsSync(p.seen[0].tmp), false);
  } finally { p.done(); }
});
