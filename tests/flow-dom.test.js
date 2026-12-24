'use strict';
// "Hepsini yap" benzetimi icin kucuk sahte sayfa: gercek index.html okunur (id, tur, varsayilan deger, secenekler, sinif, ust oge),
// panelin kullandigi kadar secici ve olay destegi vardir. Diger flow testleri bunu yukler.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const UNESC = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
const plain = (s) => String(s).replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (m) => UNESC[m]);

class Txt { constructor(t) { this.nodeType = 3; this.data = String(t); } get textContent() { return this.data; } set textContent(v) { this.data = String(v); } get nodeValue() { return this.data; } set nodeValue(v) { this.data = String(v); } }
class El {
  constructor(tag, doc) {
    Object.assign(this, { nodeType: 1, localName: tag, tagName: tag.toUpperCase(), attrs: {}, childNodes: [], parentNode: null, ownerDocument: doc, style: { setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; } }, on: {},
      dataset: {}, disabled: false, _cls: [], _val: '', checked: false, defaultChecked: false, defaultValue: '', scrollTop: 0, scrollHeight: 0, offsetWidth: 400, clientWidth: 400, title: '', width: 300, height: 150 });
    const me = this;
    this.classList = { add: (...c) => c.forEach((x) => { if (!me._cls.includes(x)) me._cls.push(x); }), remove: (...c) => { me._cls = me._cls.filter((x) => !c.includes(x)); }, contains: (c) => me._cls.includes(c),
      toggle(c, on) { const want = on === undefined ? !me._cls.includes(c) : !!on; if (want) this.add(c); else this.remove(c); return want; } };
  }
  get id() { return this.attrs.id || ''; } set id(v) { this.attrs.id = v; }
  get type() { return this.attrs.type || (this.localName === 'input' ? 'text' : ''); } set type(v) { this.attrs.type = v; }
  get className() { return this._cls.join(' '); } set className(v) { this._cls = String(v).split(/\s+/).filter(Boolean); }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get childElementCount() { return this.children.length; }
  get firstChild() { return this.childNodes[0] || null; } get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get firstElementChild() { return this.children[0] || null; }
  get nextElementSibling() { const l = this.parentNode ? this.parentNode.children : []; return l[l.indexOf(this) + 1] || null; }
  get options() { return this.querySelectorAll('option'); }
  get selectedIndex() { return this.options.findIndex((o) => o.value === this.value); }
  get selectedOptions() { return this.options.filter((o) => o.value === this.value); }
  get defaultSelected() { return 'selected' in this.attrs; }
  get value() {
    if (this.localName === 'option') return this.attrs.value !== undefined ? this.attrs.value : this.textContent;
    return this._val;
  }
  set value(v) {
    v = v === null || v === undefined ? '' : String(v);
    if (this.localName === 'select' && !this.options.some((o) => o.value === v)) v = '';
    if (this.type === 'range' && v !== '') v = String(Math.min(this.attrs.max === undefined ? 100 : +this.attrs.max, Math.max(+this.attrs.min || 0, +v)));
    this._val = v;
  }
  get min() { return this.attrs.min || ''; } set min(v) { this.attrs.min = String(v); } get max() { return this.attrs.max || ''; } set max(v) { this.attrs.max = String(v); }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(v) { this.childNodes.forEach((n) => { n.parentNode = null; }); this.childNodes = v === '' || v === null || v === undefined ? [] : [new Txt(v)]; if (this.onText) this.onText(String(v)); }
  get innerHTML() { return this.textContent; } set innerHTML(v) { this.textContent = ''; parse(String(v), this, this.ownerDocument); }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.root; }
  appendChild(n) { return this.insertBefore(n, null); }
  append(...l) { l.forEach((n) => this.appendChild(typeof n === 'object' ? n : new Txt(n))); }
  prepend(...l) { l.reverse().forEach((n) => this.insertBefore(typeof n === 'object' ? n : new Txt(n), this.firstChild)); }
  insertBefore(n, ref) {
    if (n.nodeType === 11) { n.childNodes.slice().forEach((x) => this.insertBefore(x, ref)); n.childNodes = []; return n; }
    if (n.parentNode) n.parentNode.removeChild(n);
    const i = ref ? this.childNodes.indexOf(ref) : -1;
    if (i < 0) this.childNodes.push(n); else this.childNodes.splice(i, 0, n);
    n.parentNode = this;
    return n;
  }
  removeChild(n) { this.childNodes = this.childNodes.filter((x) => x !== n); n.parentNode = null; return n; }
  replaceChildren(...l) { this.textContent = ''; this.append(...l); }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  after(n) { this.parentNode.insertBefore(n, this.nextElementSibling); }
  insertAdjacentHTML(at, h) { const box = new El('div', this.ownerDocument); parse(h, box, this.ownerDocument); box.childNodes.slice().forEach((n) => this.appendChild(n)); }
  setAttribute(k, v) { if (k === 'class') this.className = v; else if (k.startsWith('data-')) this.dataset[camel(k.slice(5))] = String(v); this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; } removeAttribute(k) { delete this.attrs[k]; if (k === 'src') delete this.src; }
  matches(sel) { return sel.split(',').some((s) => hits(this, chain(s))); }
  closest(sel) { for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (n.matches(sel)) return n; return null; }
  contains(n) { for (; n; n = n.parentNode) if (n === this) return true; return false; }
  querySelectorAll(sel) { const parts = sel.split(',').map(chain), out = []; walk(this, (n) => { if (parts.some((p) => hits(n, p))) out.push(n); }); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  addEventListener(n, f) { (this.on[n] = this.on[n] || []).push(f); } removeEventListener(n, f) { this.on[n] = (this.on[n] || []).filter((x) => x !== f); }
  dispatchEvent(e) {
    if (!e.target) e.target = this;
    if (typeof this['on' + e.type] === 'function') this['on' + e.type](e);
    (this.on[e.type] || []).slice().forEach((f) => f.call(this, e));
    if (e.bubbles && this.parentNode && this.parentNode.dispatchEvent) this.parentNode.dispatchEvent(e);
    return true;
  }
  click() { return this.dispatchEvent({ type: 'click', bubbles: true, preventDefault() {}, stopPropagation() {} }); }
  focus() { this.ownerDocument.activeElement = this; } blur() { this.ownerDocument.activeElement = this.ownerDocument.body; } select() {}
  scrollIntoView() {} load() {} play() { return Promise.resolve(); } pause() {} setPointerCapture() {} animate() { return { finished: Promise.resolve(), cancel() {} }; }
  getBoundingClientRect() { return { left: 0, top: 0, right: 400, bottom: 200, width: 400, height: 200 }; }
  getContext() { return this._ctx || (this._ctx = context(this)); }
  toDataURL() { return 'data:image/jpeg;base64,' + Buffer.from('kapak').toString('base64'); }
  toBlob(f) { setImmediate(() => f({ arrayBuffer: async () => new ArrayBuffer(8) })); }
}
const camel = (s) => s.replace(/-(\w)/g, (m, c) => c.toUpperCase());
const walk = (el, f) => el.children.forEach((c) => { f(c); walk(c, f); });
// Cizim yuzeyi: hangi resim cizildiyse pikselleri ona ozgu gurultudur (iki farkli an ayni kare sanilmaz)
function context(cv) {
  let seed = 7;
  const own = { canvas: cv, measureText: (t) => ({ width: String(t).length * 20, actualBoundingBoxAscent: 20, actualBoundingBoxDescent: 5 }), drawImage(im) { const s = String((im && im.src) || ''); for (let i = 0; i < s.length; i++) seed = (seed * 31 + s.charCodeAt(i)) >>> 0; },
    getImageData(x, y, w, h) { const n = Math.max(1, w | 0) * Math.max(1, h | 0) * 4, d = new Uint8ClampedArray(n); if (n < 400000) { let r = seed || 1; for (let i = 0; i < n; i++) { r = (r * 1103515245 + 12345) >>> 0; d[i] = i % 4 === 3 ? 255 : 60 + ((r >>> 16) % 140); } } return { data: d, width: w, height: h }; } };
  own.createImageData = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
  return new Proxy(own, { get: (o, k) => (k in o ? o[k] : () => ({ addColorStop() {} })), set: (o, k, v) => { o[k] = v; return true; } });
}
const CHAINS = new Map();
function chain(sel) {
  sel = sel.trim();
  if (!CHAINS.has(sel)) {
    CHAINS.set(sel, sel.replace(/\s*>\s*/g, ' ').split(/\s+/).map((p) => ({ tag: (p.match(/^[a-z][\w-]*/i) || [''])[0].toLowerCase(), id: (p.match(/#([\w-]+)/) || [])[1], cls: (p.replace(/\[[^\]]*\]/g, '').match(/\.([\w-]+)/g) || []).map((x) => x.slice(1)),
      at: [...p.matchAll(/\[([\w-]+)(?:([*^$]?)="?([^\]"]*)"?)?\]/g)].map((m) => [m[1], m[3], m[2]]), checked: /:checked/.test(p) })));
  }
  return CHAINS.get(sel);
}
function hits(el, ch) {
  const one = (n, p) => (!p.tag || n.localName === p.tag) && (!p.id || n.id === p.id) && p.cls.every((c) => n._cls.includes(c)) && (!p.checked || n.checked) &&
    p.at.every(([k, v, op]) => { const a = n.attrs[k]; return a !== undefined && (v === undefined || (op === '^' ? a.startsWith(v) : op === '$' ? a.endsWith(v) : op === '*' ? a.includes(v) : a === v)); });
  if (!one(el, ch[ch.length - 1])) return false;
  let n = el.parentNode;
  for (let i = ch.length - 2; i >= 0; i--) { while (n && n.nodeType === 1 && !one(n, ch[i])) n = n.parentNode; if (!n || n.nodeType !== 1) return false; n = n.parentNode; }
  return true;
}
function parse(html, into, doc) {
  const rx = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(script|style)\b[^>]*>[\s\S]*?<\/\1>|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?|\s*\/(?!>))*)\s*(\/?)>|[^<]+|</gi;
  let cur = into, m;
  while ((m = rx.exec(html))) {
    if (m[2]) { let n = cur; while (n && n !== into && n.localName !== m[2].toLowerCase()) n = n.parentNode; if (n && n !== into) cur = n.parentNode; continue; }
    if (!m[3]) { if (m[0][0] !== '<') cur.appendChild(new Txt(plain(m[0]))); continue; }
    const e = new El(m[3].toLowerCase(), doc);
    for (const a of (m[4] || '').matchAll(/([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) e.setAttribute(a[1].toLowerCase(), plain(a[2] !== undefined ? a[2] : a[3] !== undefined ? a[3] : a[4] || ''));
    (e.attrs.style || '').split(';').forEach((s) => { const i = s.indexOf(':'); if (i > 0) e.style[camel(s.slice(0, i).trim())] = s.slice(i + 1).trim(); });
    e.checked = e.defaultChecked = 'checked' in e.attrs; e.disabled = 'disabled' in e.attrs;
    cur.appendChild(e);
    if (!VOID.has(e.localName) && !m[5]) cur = e;
  }
  walk(into, (e) => {
    if (e.localName === 'input') { e.value = e.attrs.value !== undefined ? e.attrs.value : e.type === 'checkbox' ? 'on' : ''; e.defaultValue = e._val; }
    if (e.localName === 'textarea') e._val = e.defaultValue = e.textContent;
    if (e.localName === 'select') { const o = e.options.find((x) => x.defaultSelected) || e.options[0]; e._val = o ? o.value : ''; }
  });
}
const HTML = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
function makeDocument(html = HTML) {
  const doc = { nodeType: 9, on: {}, hidden: false, visibilityState: 'visible' };
  doc.root = new El('#root', doc);
  parse(html, doc.root, doc);
  const ids = new Map();
  walk(doc.root, (e) => { if (e.id && !ids.has(e.id)) ids.set(e.id, e); });
  Object.assign(doc, { documentElement: doc.root.querySelector('html') || doc.root, body: doc.root.querySelector('body') || doc.root, head: doc.root.querySelector('head') || doc.root, createElement: (t) => new El(t.toLowerCase(), doc), createElementNS: (n, t) => new El(t, doc), createTextNode: (t) => new Txt(t),
    createDocumentFragment: () => { const f = new El('#frag', doc); f.nodeType = 11; return f; }, getElementById: (id) => { const e = ids.get(id); if (e) return e; let got = null; walk(doc.root, (n) => { if (!got && n.id === id) got = n; }); return got; },
    querySelectorAll: (s) => doc.root.querySelectorAll(s), querySelector: (s) => doc.root.querySelector(s), addEventListener(n, f) { (doc.on[n] = doc.on[n] || []).push(f); }, removeEventListener() {}, dispatchEvent() {}, execCommand: () => true });
  doc.activeElement = doc.body;
  return doc;
}
module.exports = { makeDocument, El };

if (require.main === module) {
  test('the fake page reads the real index.html', () => {
    const d = makeDocument();
    for (const id of ['all_go', 'all_cut', 'src', 'method', 'vr_cover', 'th_n', 'gamebox', 'm_tpl']) assert.ok(d.getElementById(id), id);
    assert.ok(d.getElementById('all_cut').closest('.stepx'), 'the step row is found from its box');
    assert.ok(d.querySelectorAll('#all_box .stepx input:checked').length > 3);
    assert.ok(d.getElementById('src').options.some((o) => o.value === 'a1'));
  });
}
