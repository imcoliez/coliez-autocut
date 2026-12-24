'use strict';
// "Hepsini yap" uctan uca: gercek panel kodu sahte Premiere'de calisir (flow-kit.test.js). Kullanicinin onemsedigi kurallar:
// kesimden sonra her adim yalnizca kesilmis videoya dokunur, zamanlar kaymaz, hicbir sey iki kez yapilmaz, durdurma temiz kalir.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const { panel, STEP, TALK } = require('./flow-kit.test.js');
const SAY = { 10: 'ya siktir git buradan hemen şimdi çabuk', 20: 'kanala abone olmayı unutmayın lütfen teşekkürler arkadaşlar', 30: 'Zümrütler burada parlıyor işte bakın arkadaşlar şimdi' };
const NOCOVER = { all_thumb: false, all_shcover: false };   // kapak cizimi yavas: yalnizca gereken testte acik
const wordAt = (seg, i, n) => 0.8 + seg * STEP + (i + 0.5) * TALK / n;   // kayittaki an (sn)
const bare = (json) => { const p = JSON.parse(json); delete p.n; return JSON.stringify(p); };
const cutSeq = (k) => k.W.seqs.find((q) => /\(kesilmiş\)$/.test(q.name));
const onlyOk = (k) => assert.deepStrictEqual(k.report().filter((r) => !r.ok), [], k.log().slice(-1500));
const same = (k, qs) => qs.forEach((q) => assert.strictEqual(k.W.photo(q), k.before.get(q), `${q.name} değişmiş`));
const srtTime = (k, word) => { const f = k.files('Coliez Studio').find((x) => /\.srt$/.test(x)), b = fs.readFileSync(path.join(k.out, f), 'utf8').split(/\r?\n\r?\n/).find((x) => x.includes(word)); const m = b.match(/(\d+):(\d+):(\d+),(\d+) --> (\d+):(\d+):(\d+),(\d+)/).slice(1).map(Number), s = (i) => m[i] * 3600 + m[i + 1] * 60 + m[i + 2] + m[i + 3] / 1000; return [s(0), s(4)]; };

// Butun etkiler bu sequence'te, dogru yerde ve bir kez
function checkVideo(k, q) {
  const W = k.W, media = k.mains[0], at = (seg, i, n) => W.whereIs({ audioTracks: [q.audioTracks[0]] }, media, wordAt(seg, i, n)), clips = q.all().flatMap((t) => t.clips);
  assert.deepStrictEqual(W.problems, []);
  // sansur: kufrun oldugu an kisik, ustunde ordek sesi
  const bad = at(10, 1, 7);
  assert.ok(bad, 'küfrün geçtiği yer videoda');
  const lvl = bad.clip.comps[0][1][1];
  assert.ok(lvl.keys && lvl.getValueAtTime({ seconds: wordAt(10, 1, 7) }) < 0.01, 'küfür kısılmış');
  assert.ok(lvl.getValueAtTime({ seconds: wordAt(10, 5, 7) }) > 0.1, 'cümlenin gerisi duyuluyor');
  const ducks = clips.filter((c) => /^ordek/.test(c.name));
  assert.strictEqual(ducks.length, 1, 'tek ördek sesi');
  assert.ok(ducks[0].s < bad.t && ducks[0].e > bad.t, `ördek ${ducks[0].s} küfür ${bad.t}`);
  // abone paneli: konusmada istendigi anda
  const ask = at(20, 1, 7), subs = clips.filter((c) => /^abone_paneli/.test(c.name) && c.track.kind === 'v');
  assert.strictEqual(subs.length, 1, 'tek abone paneli');
  assert.ok(Math.abs(subs[0].s - ask.t) < 2.5, `panel ${subs[0].s} çağrı ${ask.t}`);
  // tam altyazi dosyasi fragmandan sonraki zamani yazar
  const z = at(30, 0, 7), [a, b] = srtTime(k, 'Zümrütler');
  assert.ok(a - 0.3 < z.t && b + 0.3 > z.t, `altyazı ${a}-${b} ses ${z.t}`);
  // fragman bir kez ve en basta
  const tz = q.videoTracks[0].clips.filter((c) => c.item.seq);
  assert.ok(tz.length >= 2 && tz[0].s === 0 && tz[tz.length - 1].e < 40, 'fragman başta ' + JSON.stringify(q.videoTracks[0].clips.slice(0, 6).map((c) => [c.name, c.s, c.e])));
  // zoom: ses patlamasinin oldugu anda (4. ve 13. cumle...), kesilmis videonun kendi kliplerinde
  const zooms = q.videoTracks[0].clips.filter((c) => !c.item.seq).flatMap((c) => (c.comps[1][1][1].keys || []).filter((v) => v[1] > 100.5).map((v) => v[0]));
  const booms = Array.from({ length: 6 }, (_, n) => 0.8 + (4 + 9 * n) * STEP + 2);
  assert.ok(zooms.length > 0, 'zoom var');
  zooms.forEach((m) => assert.ok(booms.some((b) => m > b - 0.4 && m < b + 2), `zoom yeri ${m}`));
  assert.strictEqual(k.runs.some((r) => r.args.some((x) => /başka video/.test(String(x)))), false, 'başka videonun dosyası hiç okunmadı');
}

test('new sequence method: everything lands on the cut video, originals untouched, names clean', async (t) => {
  const k = await panel(t, { channel: 'Deniz', say: SAY });
  await k.run();
  onlyOk(k); assert.match(k.sum(), /Hepsi bitti/);
  checkVideo(k, cutSeq(k)); same(k, [k.main, ...k.others]);
  k.files('Coliez Studio').forEach((f) => assert.doesNotMatch(f.replace(/^Coliez Studio/, ''), /coliez|kesilmiş/i, 'dosya adında yapımcı adı ya da kesim eki yok'));
  assert.strictEqual(k.active(), cutSeq(k), 'iş bitince kesilmiş video açık');
  // oyun bilinmiyor: hicbir yere ad yazilmaz; baska kanalin videosunda Coliez gecmez
  const texts = k.files('Coliez Studio').filter((f) => /Açıklama.*\.txt$/.test(f)).map((f) => fs.readFileSync(path.join(k.out, f), 'utf8')).join('\n');
  assert.ok(texts.length > 20); assert.doesNotMatch(texts, /coliez/i);
  const meta = k.runs.find((r) => r.kind === 'video_meta.py').args;
  assert.strictEqual(meta[meta.indexOf('--game') + 1], ''); assert.strictEqual(meta[meta.indexOf('--channel') + 1], 'Deniz');
  assert.deepStrictEqual(k.runs.filter((r) => r.kind === 'panel').map((r) => r.args[1]).filter((n) => n !== 'Deniz'), []);
  assert.strictEqual(k.$('th_game') ? k.$('th_game').value : '', '');
  // ikinci kez basilinca kesilmis videoda hicbir sey tekrarlanmaz
  const now = k.W.seqs.map((q) => k.W.photo(q));
  await k.run();
  assert.deepStrictEqual(k.W.seqs.map((q) => k.W.photo(q)), now, 'tekrar basmak videoyu değiştirmez');
  assert.ok(k.report().some((r) => !r.ok), 'neden durduğu yazar');
});

test('in-place method: the backup is the untouched original, other sequences stay as they were', async (t) => {
  const k = await panel(t, { channel: 'Deniz', say: SAY, set: Object.assign({ method: 'qe' }, NOCOVER) });
  await k.run();
  onlyOk(k); checkVideo(k, k.main); same(k, k.others);
  const copies = k.W.seqs.filter((q) => !k.before.has(q) && !/Fragman/.test(q.name));
  assert.strictEqual(copies.length, 1, 'tek yedek');
  assert.strictEqual(bare(k.W.photo(copies[0])), bare(k.before.get(k.main)));
  assert.ok(k.main.len() < 260);
});

test('the user opens another sequence again and again while it works: nothing lands on it', async (t) => {
  for (const method of ['fast', 'qe']) {
    const k = await panel(t, { channel: 'Deniz', say: SAY, set: Object.assign({ method }, NOCOVER) });
    let n = 0;
    k.W.onCall = () => { if (++n % 3 === 0) k.W.active = k.others[n % 2]; };
    await k.run(); k.W.onCall = null;
    same(k, k.others.concat(method === 'fast' ? [k.main] : []));
    assert.deepStrictEqual(k.W.problems, [], method);
  }
});

test('Shorts cover switch off: no cover work at all for Shorts; game typed by the user is used', async (t) => {
  const k = await panel(t, { channel: 'Deniz', game: 'Supermarket Simulator', say: SAY, set: { all_shcover: false, all_thumb: false } });
  await k.run();
  onlyOk(k);
  assert.strictEqual(k.files('Coliez Studio').filter((f) => /\.mp4$/.test(f)).length, 3);
  assert.deepStrictEqual(k.files('Coliez Studio').filter((f) => /kapak/i.test(f)), []);
  assert.strictEqual(k.runs.some((r) => r.kind === 'cover_text.py' || /paint/.test(r.kind)), false);
});

test('no channel connected: "coliez" is written nowhere', async (t) => {
  const k = await panel(t, { say: SAY });
  await k.run();
  const texts = k.files('Coliez Studio').filter((f) => /\.(txt|srt)$/.test(f)).map((f) => fs.readFileSync(path.join(k.out, f), 'utf8').replace(/[^\n"]*[\\/]Coliez Studio[\\/][^\n"]*/g, '')).join('\n');
  assert.doesNotMatch(texts, /coliez/i);
  assert.deepStrictEqual(k.runs.filter((r) => r.kind === 'panel').map((r) => r.args[1]).filter((n) => /coliez/i.test(n)), []);
});

test('a short video, a silent video and two recordings side by side', async (t) => {
  const short = await panel(t, { channel: 'Deniz', dur: 45, set: NOCOVER });
  await short.run();
  same(short, [short.main, ...short.others]); assert.deepStrictEqual(short.W.problems, []);
  assert.strictEqual(cutSeq(short).videoTracks[0].clips.some((c) => c.item.seq), false, 'kısa videoya fragman konmaz');
  const mute = await panel(t, { channel: 'Deniz', silent: true, set: Object.assign({ method: 'qe' }, NOCOVER) });
  await mute.run();
  same(mute, [mute.main, ...mute.others]); assert.doesNotMatch(mute.sum(), /✔ Hepsi bitti/);
  const two = await panel(t, { channel: 'Deniz', dur: 180, media: ['bir.mp4', 'iki.mp4'], set: NOCOVER });
  await two.run(); onlyOk(two);
  same(two, [two.main, ...two.others]); assert.deepStrictEqual(two.W.problems, []);
  assert.deepStrictEqual([...new Set(cutSeq(two).audioTracks[0].clips.filter((c) => !c.item.seq).map((c) => c.name))], ['bir.mp4', 'iki.mp4']);
});
