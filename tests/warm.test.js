// node --test tests/warm.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const { StringDecoder } = require('string_decoder');
const W = require('../js/warm.js');

function fake() {
  const p = new EventEmitter();
  p.stdout = new EventEmitter(); p.stderr = new EventEmitter(); p.stdin = new EventEmitter();
  p.sent = []; p.stdin.write = (s) => p.sent.push(s);
  p.out = (s) => p.stdout.emit('data', Buffer.from(s));
  return p;
}
function kit(make, idleMs) {
  const made = [], killed = [];
  const x = make({ StringDecoder, idleMs: idleMs || 1e6, spawn: () => { const p = fake(); made.push(p); return p; }, kill: (p) => { killed.push(p); p.emit('close', 1); } });
  return { x, made, killed };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('host: one server serves several jobs, reopens after a crash', async () => {
  const { x, made } = kit(W.makeHost);
  const a = x.ready(), b = x.ready();
  made[0].out('PROGRESS {"asama":"model"}\nPORT 51'); made[0].out('23\n');
  assert.equal(await a, '5123'); assert.equal(await b, '5123');
  assert.equal(made.length, 1);
  made[0].emit('close', 1);
  const c = x.ready();
  made[1].out('PORT 6000:cpu\r\n');
  assert.equal(await c, '6000:cpu');
  made[1].emit('close', 0);
  const d = x.ready();
  made[2].out('PORT 6001:dar\n');
  assert.equal(await d, '6001:dar');
  x.close();
});

test('host: a server that cannot start gives an empty port, idle server closes only between jobs', async () => {
  const { x, made, killed } = kit(W.makeHost, 20);
  const a = x.ready(); made[0].emit('close', 1);
  assert.equal(await a, '');
  x.begin(); x.ready(); made[1].out('PORT 7000\n');
  await wait(50); assert.equal(killed.length, 0);
  x.end(); await wait(50);
  assert.equal(killed.length, 1); assert.equal(x.isOpen(), false);
});

test('worker: jobs run one after another in the same process with their own output', async () => {
  const { x, made } = kit(W.makeWorker);
  const seen = [];
  const a = x.run(['full', 'ş.wav'], (t) => seen.push(t));
  assert.deepEqual(JSON.parse(made[0].sent[0]), ['full', 'ş.wav']);
  assert.equal(await x.run(['score']), null); // mesgul
  made[0].out('P 1.5\nDONE\nJOB_END 0\n');
  assert.deepEqual(await a, { code: 0, text: 'P 1.5\nDONE\n' });
  assert.deepEqual(seen, ['P 1.5\n', 'DONE\n']);
  const b = x.run(['score']); made[0].out('JOB_END 1\n');
  assert.deepEqual(await b, { code: 1, text: '' });
  assert.equal(made.length, 1);
  x.close();
});

test('worker: crash or stop gives null so the caller uses a separate process', async () => {
  const { x, made } = kit(W.makeWorker);
  const a = x.run(['full']); made[0].emit('close', 3221225477);
  assert.equal(await a, null);
  const b = x.run(['full']); x.close();
  assert.equal(await b, null);
});
