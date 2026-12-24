// Baslik simgelerinin hepsinin cizimi var (olmayan ad bos kutu birakiyordu)
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
test('every icon that is used has a drawing', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', 'js', 'icons.js'), 'utf8'), at = s.indexOf('const AT');
  assert.ok(at > 0);
  const drawn = new Set(Array.from(s.slice(0, at).matchAll(/^ {4}(\w+): 'M/gm), (m) => m[1]));
  const used = Array.from(s.slice(at, s.indexOf('function icon')).matchAll(/\w+: '(\w+)'/g), (m) => m[1]);
  assert.ok(used.length > 10);
  assert.deepEqual(used.filter((n) => !drawn.has(n)), []);
});
