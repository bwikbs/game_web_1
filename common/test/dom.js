// 화면 코드를 Node에서 돌리기 위한 작은 가짜 DOM. 레이아웃은 없고(모든 요소가 400×400), 잘못된 값은 던진다.
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

const VOID = new Set(['meta', 'link', 'br', 'input', 'img', 'hr']);

// 태그, #id, .class, [속성], [속성="값"], :checked와 그 묶음, 쉼표, 공백(자손)만 안다. 모르는 것은 던진다
function matches(el, selector) {
  return selector.split(',').some((part) => {
    const chain = part.trim().split(/\s+(?![^[]*\])/);
    if (!compound(el, chain.pop())) return false;
    for (let up = el.parentNode; chain.length; up = up.parentNode) {
      if (!up?.tagName) return false;
      if (compound(up, chain.at(-1))) chain.pop();
    }
    return true;
  });
}
function compound(el, text) {
  const rest = text.replace(/^[a-z][\w-]*|#[\w-]+|\.[\w-]+|\[[\w-]+(?:="?[^"\]]*"?)?\]|:checked|:disabled/g, (token) => {
    if (token[0] === '#') return el.id === token.slice(1) ? '' : '!';
    if (token[0] === '.') return el.classList.contains(token.slice(1)) ? '' : '!';
    if (token[0] === ':') return el[token.slice(1)] ? '' : '!';
    if (token[0] === '[') {
      const [, name, value] = token.match(/^\[([\w-]+)(?:="?([^"\]]*)"?)?\]$/);
      const has = el.getAttribute(name);
      return has !== null && (value === undefined || has === value) ? '' : '!';
    }
    return el.tagName === token.toUpperCase() ? '' : '!';
  });
  if (rest.replaceAll('!', '')) throw new Error(`가짜 DOM이 모르는 선택자: ${text}`);
  return !rest;
}

class Node {
  parentNode = null;
  listeners = [];
  addEventListener(type, fn, options) {
    const { capture = false, once = false } = typeof options === 'object' ? options : { capture: options };
    this.listeners.push({ type, fn, capture, once });
  }
  removeEventListener(type, fn) { this.listeners = this.listeners.filter((l) => l.type !== type || l.fn !== fn); }
}

export class Element extends Node {
  constructor(tag, document) {
    super();
    this.tagName = tag.toUpperCase();
    this.ownerDocument = document;
    this.attributes = {};
    this.childNodes = [];
    this.width = 300;
    this.height = 150;
    const attrs = this.attributes, self = this;
    this.dataset = new Proxy({}, {
      get: (_, k) => attrs[`data-${String(k).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}`],
      set: (_, k, v) => { self.setAttribute(`data-${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}`, v); return true; },
    });
    this.style = { setProperty(k, v) { check(k, v); this[k] = String(v); }, removeProperty(k) { delete this[k]; } };
    this.style = new Proxy(this.style, { set(o, k, v) { check(k, v); o[k] = v; return true; } });
    const list = () => (attrs.class ?? '').split(/\s+/).filter(Boolean);
    this.classList = {
      contains: (c) => list().includes(c),
      add: (...cs) => { attrs.class = [...new Set([...list(), ...cs])].join(' '); },
      remove: (...cs) => { attrs.class = list().filter((c) => !cs.includes(c)).join(' '); },
      toggle(c, on = !this.contains(c)) { this[on ? 'add' : 'remove'](c); return on; },
    };
  }
  get id() { return this.attributes.id ?? ''; } set id(v) { this.attributes.id = v; }
  get className() { return this.attributes.class ?? ''; } set className(v) { this.attributes.class = v; }
  getAttribute(k) { return this.attributes[k] ?? null; }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  removeAttribute(k) { delete this.attributes[k]; }
  hasAttribute(k) { return k in this.attributes; }
  toggleAttribute(k, on = !this.hasAttribute(k)) { if (on) this.setAttribute(k, ''); else this.removeAttribute(k); }
  get children() { return this.childNodes.filter((n) => n.tagName); }
  get firstElementChild() { return this.children[0] ?? null; }
  get textContent() { return this.childNodes.map((n) => (n.tagName ? n.textContent : n)).join(''); }
  set textContent(v) {
    if (/NaN|undefined|\[object/.test(v)) throw new Error(`이상한 글: ${v}`);
    this.replaceChildren(String(v ?? ''));
  }
  append(...nodes) { for (const n of nodes) { n.remove?.(); this.childNodes.push(n?.tagName ? n : String(n)); if (n?.tagName) n.parentNode = this; } }
  appendChild(n) { this.append(n); return n; }
  prepend(...nodes) { const old = this.childNodes; this.childNodes = []; this.append(...nodes); this.childNodes.push(...old); }
  replaceChildren(...nodes) { for (const c of this.children) c.parentNode = null; this.childNodes = []; this.append(...nodes); }
  remove() { if (this.parentNode) { this.parentNode.childNodes = this.parentNode.childNodes.filter((n) => n !== this); this.parentNode = null; } }
  contains(n) { for (; n; n = n.parentNode) if (n === this) return true; return false; }
  matches(s) { return matches(this, s); }
  closest(s) { for (let n = this; n?.tagName; n = n.parentNode) if (matches(n, s)) return n; return null; }
  querySelectorAll(s) { return this.children.flatMap((c) => [...(matches(c, s) ? [c] : []), ...c.querySelectorAll(s)]); }
  querySelector(s) { return this.querySelectorAll(s)[0] ?? null; }
  focus() { if (!this.closest('[hidden]') && !this.closest('[inert]') && !this.disabled) this.ownerDocument.activeElement = this; }
  blur() { this.ownerDocument.activeElement = this.ownerDocument.body; }
  click() { fire(this, 'click', { detail: 0 }); }
  getBoundingClientRect() { return { left: 0, top: 0, x: 0, y: 0, width: 400, height: 400, right: 400, bottom: 400 }; }
  get clientWidth() { return 400; } get clientHeight() { return 400; }
  setPointerCapture(id) { this.captured = id; }
  hasPointerCapture(id) { return this.captured === id; }
  releasePointerCapture(id) { if (this.captured === id) { this.captured = undefined; fire(this, 'lostpointercapture', { pointerId: id }); } }
  scrollIntoView() {}
  getContext(kind) { if (kind !== '2d') throw new Error(kind); return (this.context ??= context2d(this)); }
}
for (const name of ['hidden', 'inert', 'disabled', 'checked']) {
  Object.defineProperty(Element.prototype, name, {
    get() { return name in this.attributes; },
    set(v) {
      if (name === 'checked' && v && this.name) for (const r of this.closest('body')?.querySelectorAll(`input[name="${this.name}"]`) ?? []) delete r.attributes.checked;
      this.toggleAttribute(name, Boolean(v));
    },
  });
}
for (const name of ['value', 'name', 'type', 'title', 'tabIndex', 'ariaLabel', 'ariaPressed', 'ariaDisabled', 'role']) {
  const attribute = name === 'tabIndex' ? 'tabindex' : name.replace(/^aria(.)/, (_, c) => 'aria-' + c.toLowerCase());
  Object.defineProperty(Element.prototype, name, { get() { return this.getAttribute(attribute); }, set(v) { this.setAttribute(attribute, v); } });
}

function check(name, value) {
  if (/NaN|undefined|Infinity/.test(String(value))) throw new Error(`이상한 값: ${name} = ${value}`);
}

// 숫자가 아닌 좌표와 음수 반지름을 잡는 2D 문맥. 실제 캔버스는 NaN을 조용히 무시해 빈 화면이 된다
const METHODS = new Set(('arc arcTo beginPath bezierCurveTo clearRect clip closePath drawImage ellipse fill fillRect fillText lineTo moveTo quadraticCurveTo '
  + 'rect resetTransform restore rotate roundRect save scale setLineDash setTransform stroke strokeRect strokeText transform translate putImageData').split(' '));
const PROPS = new Set(('fillStyle strokeStyle lineWidth lineCap lineJoin globalAlpha globalCompositeOperation font textAlign textBaseline shadowColor shadowBlur '
  + 'shadowOffsetX shadowOffsetY lineDashOffset filter imageSmoothingEnabled miterLimit').split(' '));
function context2d(canvas) {
  const finite = (name, args) => { for (const a of args.flat()) if (a === undefined || (typeof a === 'number' && !Number.isFinite(a))) throw new Error(`ctx.${name}(${args})`); };
  const gradient = (name) => (...args) => { finite(name, args); return { addColorStop(at, color) { if (!(at >= 0 && at <= 1)) throw new Error('addColorStop'); check('color', color); } }; };
  let depth = 0;
  const base = {
    canvas,
    createLinearGradient: gradient('createLinearGradient'), createRadialGradient: gradient('createRadialGradient'), createConicGradient: gradient('createConicGradient'),
    createPattern: () => ({}), measureText: (t) => ({ width: String(t).length * 8 }),
    getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
  };
  return new Proxy(base, {
    get(o, k) {
      if (k in o || typeof k === 'symbol' || PROPS.has(k)) return o[k];
      if (!METHODS.has(k)) throw new Error(`ctx에 없는 이름: ${k}`);
      return (...args) => {
        finite(k, args);
        if (k === 'save') depth++;
        if (k === 'restore' && --depth < 0) throw new Error('save 없는 restore');
        if ((k === 'arc' && args[2] < 0) || (k === 'ellipse' && (args[2] < 0 || args[3] < 0))) throw new Error(`음수 반지름: ${args}`);
        if (k === 'fillText' || k === 'strokeText') check(k, args[0]);
      };
    },
    set(o, k, v) {
      if (!PROPS.has(k)) throw new Error(`ctx에 없는 이름: ${String(k)}`);
      check(k, v);
      o[k] = v;
      return true;
    },
  });
}

// 진짜처럼 window → … → 대상 → … → window 순서로 전한다
export function fire(target, type, props = {}) {
  let stopped = false;
  const event = {
    type, target, defaultPrevented: false, cancelable: true, detail: 0, button: 0, repeat: false, ...props,
    preventDefault() { this.defaultPrevented = true; }, stopPropagation() { stopped = true; }, stopImmediatePropagation() { stopped = true; },
  };
  const path = [];
  for (let n = target; n; n = n.parentNode) path.push(n);
  if (['blur', 'pagehide', 'resize', 'lostpointercapture'].includes(type)) path.length = 1;
  const run = (node, capture) => {
    event.currentTarget = node;
    for (const l of [...node.listeners]) {
      if (l.type !== type || (node !== target && Boolean(l.capture) !== capture) || (node === target && !capture)) continue;
      if (l.once) node.removeEventListener(type, l.fn);
      l.fn.call(node, event);
    }
  };
  for (const node of [...path].reverse()) { if (stopped) return event; run(node, true); }
  for (const node of path.slice(1)) { if (stopped) return event; run(node, false); }
  return event;
}

function parse(html, document) {
  const root = new Element('html', document);
  let at = root;
  for (const [whole, comment, close, tag, attrs, text] of html.matchAll(/(<!--[\s\S]*?-->|<!DOCTYPE[^>]*>)|<\/([\w-]+)>|<([\w-]+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/g)) {
    if (comment) continue;
    if (close) { if (at.tagName !== close.toUpperCase()) throw new Error(`닫는 태그가 어긋남: </${close}> (열린 것: ${at.tagName})`); at = at.parentNode; }
    else if (tag) {
      if (tag === 'html') continue;
      const el = new Element(tag, document);
      for (const [, k, v] of attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) el.setAttribute(k, v ?? '');
      at.append(el);
      if (!VOID.has(tag) && !whole.endsWith('/>')) at = el;
    } else if (text.trim()) at.append(text);
    if (!at) at = root;
  }
  return root;
}

const three = import.meta.resolve('three');
let hooked = false;
function hook() {
  if (hooked) return;
  hooked = true;
  const fake = 'data:text/javascript,' + encodeURIComponent(`export * from '${three}';
    export const WebGLRenderer = globalThis.FakeRenderer; export const PMREMGenerator = globalThis.FakePMREM;`);
  registerHooks({ resolve: (specifier, context, next) => specifier === 'three' && !context.parentURL?.startsWith('data:') ? { url: fake, shortCircuit: true } : next(specifier, context) });
}

let opened = 0;
// folder: 게임 폴더의 URL (끝에 /). 페이지를 새로 열어 조작할 손잡이를 돌려준다
export async function openPage(folder, { store = new Map(), size = {}, calm = false } = {}) {
  hook();
  const document = Object.assign(new Node(), { hidden: false });
  const window = Object.assign(new Node(), { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, matchMedia: () => ({ matches: calm, addEventListener() {} }), ...size });
  document.documentElement = parse(readFileSync(new URL('index.html', folder), 'utf8'), document);
  document.documentElement.parentNode = document;
  document.parentNode = window;
  document.body = document.documentElement.querySelector('body');
  document.activeElement = document.body;
  document.getElementById = (id) => document.documentElement.querySelector('#' + id);
  document.querySelector = (s) => document.documentElement.querySelector(s);
  document.querySelectorAll = (s) => document.documentElement.querySelectorAll(s);
  document.createElement = (tag) => new Element(tag, document);
  document.createElementNS = (_, tag) => new Element(tag, document);

  let now = 1000, timers = [], frames = [], nextId = 1;
  const page = { document, window, store, scene: null, fire, $: (id) => document.getElementById(id) };
  window.addEventListener('error', () => {});
  const define = (name, value) => Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  define('window', window);
  define('document', document);
  define('localStorage', { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) });
  define('matchMedia', window.matchMedia);
  define('performance', { now: () => now });
  define('requestAnimationFrame', (fn) => { frames.push(fn); return nextId++; });
  define('FakePMREM', class { fromScene() { return { texture: null }; } dispose() {} });
  define('FakeRenderer', class {
    domElement = document.createElement('canvas');
    shadowMap = {};
    capabilities = { getMaxAnisotropy: () => 8 };
    setPixelRatio(r) { if (!(r > 0)) throw new Error('setPixelRatio'); }
    setSize(w, h) { if (!(w > 0 && h > 0)) throw new Error('setSize'); }
    compile() {}
    render(scene, camera) {
      Object.assign(page, { scene, camera });
      scene.updateMatrixWorld();
      camera.updateMatrixWorld();
      const bad = (m) => m.elements.some((v) => !Number.isFinite(v));
      if (bad(camera.matrixWorld) || bad(camera.projectionMatrix)) throw new Error('카메라에 숫자가 아닌 값');
      scene.traverse((o) => {
        if (bad(o.matrixWorld)) throw new Error(`${o.type} ${o.name}에 숫자가 아닌 값`);
        if (o.isMesh && !o.geometry.attributes.position) throw new Error('빈 geometry');
      });
    }
  });
  // Worker: 모듈을 미리 불러 두고, 답은 setTimeout으로 이 화면의 시계에 맞춰 준다. 일하는 동안 시계가 빨리 가서 시간 상한에 곧 닿는다
  const loading = [];
  define('Worker', class {
    constructor(url) {
      this.ready = loading.reduce((before, p) => before.then(() => p), Promise.resolve()).then(async () => {
        const self = {};
        define('self', self);
        await import(`${url}?page=${opened}`);
        this.self = self;
      });
      loading.push(this.ready);
    }
    postMessage(data) {
      setTimeout(() => {
        const clock = performance.now;
        let t = now;
        performance.now = () => (t += 200);
        define('self', this.self);
        this.self.postMessage = (answer) => setTimeout(() => this.onmessage?.({ data: structuredClone(answer) }));
        try { this.self.onmessage({ data: structuredClone(data) }); } finally { performance.now = clock; }
      });
    }
    terminate() {}
  });
  const real = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout };
  const fakeTimers = {
    setTimeout: (fn, ms = 0, ...args) => { const id = nextId++; timers.push({ id, at: now + ms, fn: () => fn(...args) }); return id; },
    clearTimeout: (id) => { timers = timers.filter((t) => t.id !== id); },
  };
  define('setTimeout', fakeTimers.setTimeout);
  define('clearTimeout', fakeTimers.clearTimeout);
  page.close = () => { define('setTimeout', real.setTimeout); define('clearTimeout', real.clearTimeout); };

  // 화면을 seconds초 진행한다. setTimeout도 이 시계를 따른다
  page.run = (seconds, fps = 60) => {
    for (let i = 0; i < Math.max(1, Math.round(seconds * fps)); i++) {
      now += 1000 / fps;
      const due = timers.filter((t) => t.at <= now).sort((a, b) => a.at - b.at);
      timers = timers.filter((t) => t.at > now);
      for (const t of due) t.fn();
      const batch = frames;
      frames = [];
      for (const f of batch) f(now);
    }
  };
  // 진짜 브라우저처럼 초점이 있는 버튼은 Enter의 keydown, Space의 keyup에서 click이 된다
  page.down = (code, props) => {
    const target = document.activeElement;
    const key = { Space: ' ', Enter: 'Enter' }[code] ?? code.replace(/^Key|^Digit/, '');
    const e = fire(target, 'keydown', { code, key, ...props });
    if (e.defaultPrevented || target.tagName !== 'BUTTON') return;
    if (code === 'Enter') target.click();
    if (code === 'Space') page.armed = target;
  };
  page.up = (code) => {
    fire(document.activeElement, 'keyup', { code });
    if (code === 'Space' && page.armed === document.activeElement) page.armed.click();
    if (code === 'Space') page.armed = null;
  };
  page.press = (code) => { page.down(code); page.up(code); };
  const usable = (el) => !el.closest('[inert]') && !el.closest('[hidden]');
  page.point = (el, type, x = 200, y = 200, pointerId = 1) => usable(el) && fire(el, type, { pointerId, clientX: x, clientY: y, isPrimary: true, pointerType: 'touch' });
  page.tap = (el, x = 200, y = 200) => { // 누르고 떼고 click
    if (!usable(el) || el.disabled) return;
    page.point(el, 'pointerdown', x, y);
    page.point(el, 'pointerup', x, y);
    el.releasePointerCapture(1);
    if (usable(el) && !el.disabled) fire(el, 'click', { detail: 1, clientX: x, clientY: y });
  };
  page.drag = (el, points) => {
    page.point(el, 'pointerdown', ...points[0]);
    for (const p of points.slice(1)) page.point(el, 'pointermove', ...p);
    page.point(el, 'pointerup', ...points.at(-1));
    el.releasePointerCapture(1);
  };
  page.menuOpen = () => !page.$('overlay').hidden;
  await import(new URL(`src/main.js?page=${opened++}`, folder));
  await Promise.all(loading);
  return page;
}
