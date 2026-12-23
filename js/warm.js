// Acik bekleyen yardimcilar: yazi modeli (llama-server) ve konusma modeli her is icin bastan yuklenmez.
//   llm: scripts/llm.py --serve. Port, yazi betiklerine COLIEZ_LLM_PORT ile verilir; betik baglanamazsa kendi sunucusunu acar.
//   asr: scripts/fw_transcribe.py serve. Isler stdin'den satir satir verilir; calismazsa cagiran eski yoldan (ayri surec) devam eder.
// Is bitince kisa sure bekler, yeni is gelmezse kapanir ki ekran karti bellegi ve RAM bosalsin. Panel kapaninca stdin kapanir, onlar da kapanir.
(function () {
  'use strict';
  const IDLE_LLM_MS = 45000, IDLE_CHAT_MS = 300000, IDLE_ASR_MS = 60000;
  // Iki model birden acik kalabilsin: az RAM'li bilgisayarda (8 GB) her is eskisi gibi tek basina acilip kapanir
  const MIN_RAM = 14e9;
  const enoughRam = (total) => total >= MIN_RAM;
  const LINE_END = /\r?\n/;

  // Satir satir okuyucu (akis basina ayri)
  function lineReader(StringDecoder, onLine) {
    const dec = new StringDecoder('utf8');
    let buf = '';
    return (d) => {
      const lines = (buf + dec.write(d)).split(LINE_END);
      buf = lines.pop();
      lines.forEach(onLine);
    };
  }

  // o: {spawn(), StringDecoder, idleMs, kill(proc), track(proc)}
  // Yazi modeli sunucusu: ready() -> Promise<'port' | ''>
  function makeHost(o) {
    let cur = null, timer = null, hold = 0, idle = o.idleMs;
    const arm = () => { clearTimeout(timer); if (cur && !hold) timer = setTimeout(close, idle); };
    function close() { clearTimeout(timer); const c = cur; cur = null; if (c) { c.done(''); o.kill(c.p); } }
    function ready() {
      clearTimeout(timer);
      if (cur) return cur.port;
      const me = {};
      me.port = new Promise((res) => { me.done = res; });
      try { me.p = o.spawn(); } catch (e) { return Promise.resolve(''); }
      cur = me;
      const gone = () => { me.done(''); if (cur === me) { cur = null; clearTimeout(timer); } };
      me.p.stdout.on('data', lineReader(o.StringDecoder, (l) => { const m = /^PORT (\d+(?::cpu|:dar|:pencere)?)$/.exec(l.trim()); if (m) me.done(m[1]); }));
      me.p.stderr.on('data', () => {});
      if (me.p.stdin) me.p.stdin.on('error', () => {});
      me.p.on('error', gone);
      me.p.on('close', gone);
      if (o.track) o.track(me.p);
      return me.port;
    }
    // begin/end: is surerken kapanmaz
    return { ready, close, begin() { hold++; clearTimeout(timer); }, end() { hold = Math.max(0, hold - 1); arm(); }, touch: arm, setIdle(ms) { idle = ms || o.idleMs; if (cur && !hold) arm(); }, isOpen: () => !!cur };
  }

  // Konusma modeli iscisi: run(args, onText) -> Promise<{code, text} | null>. null: isci yok / cöktü, eski yol kullanilsin
  function makeWorker(o) {
    let cur = null, timer = null;
    function close() { clearTimeout(timer); const c = cur; cur = null; if (c) o.kill(c.p); }
    function open() {
      const me = { job: null };
      me.p = o.spawn();
      const out = (t) => { const j = me.job; if (!j) return; j.text = (j.text + t).slice(-6000); if (j.onText) j.onText(t); };
      const finish = (r) => { const j = me.job; me.job = null; if (j) j.res(r ? { code: r.code, text: j.text } : null); };
      me.p.stdout.on('data', lineReader(o.StringDecoder, (l) => {
        const m = /^JOB_END (\d+)$/.exec(l.trim());
        if (!m) return out(l + '\n');
        finish({ code: +m[1] });
        if (cur === me) { clearTimeout(timer); timer = setTimeout(close, o.idleMs); }
      }));
      me.p.stderr.on('data', lineReader(o.StringDecoder, (l) => out(l + '\n')));
      if (me.p.stdin) me.p.stdin.on('error', () => {});
      const gone = () => { if (cur === me) { cur = null; clearTimeout(timer); } finish(null); };
      me.p.on('error', gone);
      me.p.on('close', gone);
      if (o.track) o.track(me.p);
      return me;
    }
    function run(args, onText) {
      if (cur && cur.job) return Promise.resolve(null); // mesgul: ayri surecte
      clearTimeout(timer);
      try { if (!cur) cur = open(); } catch (e) { cur = null; return Promise.resolve(null); }
      const me = cur;
      return new Promise((res) => {
        me.job = { res, onText, text: '' };
        try { me.p.stdin.write(JSON.stringify(args) + '\n'); } catch (e) { me.job = null; close(); res(null); }
      });
    }
    return { run, close, isOpen: () => !!cur, isBusy: () => !!(cur && cur.job) };
  }

  const api = { makeHost, makeWorker, lineReader, enoughRam, IDLE_LLM_MS, IDLE_CHAT_MS, IDLE_ASR_MS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.ACWARM = api;
})();
