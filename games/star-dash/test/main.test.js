import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// main.js를 Node에서 그대로 실행하기 위한 대역: 화면 요소와 WebGL 렌더러만 바꾼다
const three = import.meta.resolve('three');
registerHooks({
  resolve: (specifier, context, next) => specifier === 'three'
    ? { url: 'data:text/javascript,' + encodeURIComponent(
        `export * from '${three}'; export const WebGLRenderer = globalThis.FakeRenderer;`), shortCircuit: true }
    : next(specifier, context),
});
let page; // 지금 열려 있는 페이지
globalThis.FakeRenderer = class {
  constructor() { if (!page.webgl) throw new Error('no WebGL'); }
  domElement = page.canvas;
  setPixelRatio() {}
  setSize() {}
  render(scene, camera) { Object.assign(page, { scene, camera }); }
};
const KEY = 'star-dash-best-v1';
const element = () => Object.assign(new EventTarget(), {
  textContent: '', hidden: false, focus() { document.activeElement = this; }, setPointerCapture() {},
});

// 페이지를 새로 연다
let opened = 0;
async function open({ webgl = true, store = new Map() } = {}) {
  const els = {};
  const $ = (id) => (els[id] ??= element());
  let frame, now = 0;
  globalThis.window = Object.assign(new EventTarget(), {
    innerWidth: 800, innerHeight: 600, devicePixelRatio: 1, matchMedia: () => ({ matches: false }),
  });
  globalThis.document = Object.assign(new EventTarget(), { getElementById: $, body: { prepend() {} }, hidden: false });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)),
  } });
  globalThis.requestAnimationFrame = (f) => { frame = f; };
  page = {
    $, store, webgl, canvas: element(),
    fire: (target, type, props) => target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props)),
    key: (code, type = 'keydown') => page.fire(window, type, { code }),
    pointer: (type, clientX, pointerId = 1) => page.fire(page.canvas, type, { pointerId, clientX, clientY: 0, button: 0 }),
    click: (id) => page.fire($(id), 'click'),
    run(seconds) { for (let i = 0; i < seconds * 60; i++) frame(now += 1000 / 60); },
    x: () => { page.run(1 / 60); return page.camera.position.x; }, // 카메라는 배를 따라간다
    playing: () => $('overlay').hidden,
    score: () => Number($('hud').textContent.match(/\d+/)[0]),
    resources() {
      const all = new Set();
      page.scene.traverse((o) => { all.add(o); if (o.geometry) all.add(o.geometry).add(o.material); });
      return all.size;
    },
  };
  await import(`../src/main.js?${opened++}`);
  page.run(1 / 60);
  return page;
}

test('버튼으로 시작하고, 창 전환·숨김·이탈·키·버튼으로 멈추며 저절로 재개하지 않는다', async () => {
  const p = await open();
  assert.ok(!p.playing());
  assert.equal(document.activeElement, p.$('start'));
  for (const stop of [
    () => p.fire(window, 'blur'),
    () => p.fire(window, 'pagehide'),
    () => { document.hidden = true; p.fire(document, 'visibilitychange'); document.hidden = false; p.fire(document, 'visibilitychange'); },
    () => p.key('Escape'),
    () => p.key('KeyP'),
    () => p.click('pause'),
  ]) {
    p.click('start');
    p.run(0.1);
    assert.ok(p.playing());
    stop();
    assert.ok(!p.playing());
    assert.equal(document.activeElement, p.$('start'));
    const before = p.score();
    p.run(1);
    assert.equal(p.score(), before);
  }
  assert.equal(p.store.get(KEY), String(p.score()), '멈춘 채 나가도 기록이 남는다');
});

test('누르고 있던 키와 끌기는 창을 바꾸면 풀린다', async () => {
  const p = await open();
  p.click('start');
  p.key('ArrowRight');
  p.run(0.1);
  assert.ok(p.x() > 0.5);
  p.fire(window, 'blur');
  p.click('start');
  p.run(0.5);
  const x = p.x();
  assert.ok(x < 2, '계속 누른 것처럼 벽까지 가지 않는다');

  p.pointer('pointerdown', 400);
  p.pointer('pointermove', 100);
  p.fire(window, 'blur');
  p.click('start');
  p.run(0.2);
  assert.ok(Math.abs(p.x() - x) < 0.01);
});

test('끈 쪽으로 움직이고, 다른 손가락은 무시하며, 손을 떼면 멈춘다', async () => {
  const p = await open();
  p.click('start');
  p.pointer('pointerdown', 400);
  p.pointer('pointerdown', 400, 2);
  p.pointer('pointermove', 300);
  p.pointer('pointermove', 800, 2);
  p.run(0.1);
  assert.ok(p.x() < -0.3);
  p.pointer('lostpointercapture', 300);
  p.run(0.3);
  const x = p.x();
  p.run(0.3);
  assert.ok(Math.abs(p.x() - x) < 0.01);
});

test('부딪히면 기록을 남기고, 다시 시작하면 처음 상태가 되며, 자원이 늘지 않는다', async () => {
  const p = await open();
  const resources = p.resources();
  for (let game = 0; game < 3; game++) {
    p.click('start');
    assert.ok(p.playing());
    p.run(1 / 60);
    assert.equal(p.score(), 0);
    for (let i = 0; i < 300 && p.playing(); i++) p.run(1); // 가만히 있으면 언젠가 부딪힌다
    assert.equal(p.$('title').textContent, '부딪혔어요');
    assert.ok(Number(p.store.get(KEY)) >= p.score());
    p.key('KeyP'); // 끝난 판은 재개되지 않는다
    assert.ok(!p.playing());
  }
  assert.equal(p.resources(), resources);
});

test('이미 있는 최고 점수보다 낮으면 새 기록이라고 하지 않는다', async () => {
  for (const [saved, record] of [['99999999', false], ['1', true]]) {
    const p = await open({ store: new Map([[KEY, saved]]) });
    p.click('start');
    for (let i = 0; i < 300 && p.playing(); i++) p.run(1);
    assert.equal(p.$('message').textContent.startsWith('새 기록!'), record);
    assert.equal(p.store.get(KEY), record ? String(p.score()) : saved);
  }
});

test('방향키의 스크롤은 플레이 중에만 막고, 브라우저 단축키는 건드리지 않는다', async () => {
  const p = await open();
  assert.ok(p.key('ArrowDown')); // true면 기본 동작이 남아 있다
  p.click('start');
  assert.ok(!p.key('ArrowDown'));
  assert.ok(p.fire(window, 'keydown', { code: 'KeyS', ctrlKey: true }));
});

test('WebGL을 쓸 수 없으면 안내한다', async () => {
  await assert.rejects(open({ webgl: false }), /no WebGL/);
  assert.match(page.$('message').textContent, /WebGL을 쓸 수 없어/);
});
