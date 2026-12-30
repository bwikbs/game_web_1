import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { Box3 } from 'three';
import { DEPTH, LANE, cellX, cellY } from '../src/game.js';

// main.js를 Node에서 그대로 실행하기 위한 대역: 화면 요소와 WebGL 렌더러만 바꾸고, 진행 중인 판을 엿본다
const three = import.meta.resolve('three');
const rules = import.meta.resolve('../src/game.js');
const fakes = {
  three: `export * from '${three}'; export const WebGLRenderer = globalThis.FakeRenderer;`,
  './game.js': `export * from '${rules}'; import { newGame as make } from '${rules}'; export const newGame = () => (globalThis.lastGame = make());`,
};
registerHooks({
  resolve: (specifier, context, next) => fakes[specifier]
    ? { url: 'data:text/javascript,' + encodeURIComponent(fakes[specifier]), shortCircuit: true }
    : next(specifier, context),
});
let page; // 지금 열려 있는 페이지
globalThis.FakeRenderer = class {
  constructor() { if (!page.webgl) throw new Error('no WebGL'); }
  domElement = page.canvas;
  setPixelRatio(ratio) { page.pixelRatio = ratio; }
  setSize() {}
  render(scene, camera) { Object.assign(page, { scene, camera }); }
};
const KEY = 'star-dash-best-v1';
const element = () => Object.assign(new EventTarget(), {
  textContent: '', hidden: false, focus() { document.activeElement = this; }, setPointerCapture() {},
});

// 페이지를 새로 연다
let opened = 0;
async function open({ webgl = true, store = new Map(), size } = {}) {
  const els = {};
  const $ = (id) => (els[id] ??= element());
  let frame, now = 0;
  globalThis.window = Object.assign(new EventTarget(), {
    innerWidth: 800, innerHeight: 600, devicePixelRatio: 1, matchMedia: () => ({ matches: false }), ...size,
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
    pointer: (type, clientX, pointerId = 1, clientY = 0) => page.fire(page.canvas, type, { pointerId, clientX, clientY, button: 0 }),
    click: (id) => page.fire($(id), 'click'),
    run(seconds, fps = 60) { for (let i = 0; i < seconds * fps; i++) frame(now += 1000 / fps); },
    x: () => { page.run(1 / 60); return page.camera.position.x; }, // 카메라는 배를 따라간다
    get game() { return globalThis.lastGame; },
    crash(score) { // 이 점수로 바로 부딪힌다
      Object.assign(page.game, { distance: score, stars: 0, x: 0, y: 0 });
      Object.assign(page.game.rows[0], { z: -1, blocks: [4], star: -1 });
      page.run(1 / 60);
      assert.ok(page.game.over);
      assert.equal(page.score(), score);
    },
    playing: () => $('overlay').hidden,
    score: () => Number($('hud').textContent.match(/\d+/)[0]),
    resources() {
      const all = new Set();
      page.scene.traverse((o) => {
        all.add(o);
        if (o.geometry) all.add(o.geometry);
        if (o.material) for (const v of [o.material, ...Object.values(o.material)]) if (v?.isMaterial || v?.isTexture) all.add(v);
      });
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

test('방향키와 WASD가 제 방향으로 움직이고, 떼면 멈춘다', async () => {
  const p = await open();
  p.click('start');
  for (const [codes, x, y] of [
    [['ArrowLeft', 'KeyA'], -1, 0], [['ArrowRight', 'KeyD'], 1, 0], [['ArrowUp', 'KeyW'], 0, 1], [['ArrowDown', 'KeyS'], 0, -1],
  ]) for (const code of codes) {
    Object.assign(p.game, { x: 0, y: 0, vx: 0, vy: 0 });
    for (const row of p.game.rows) row.blocks = [];
    p.key(code);
    p.run(0.1);
    assert.deepEqual([Math.sign(p.game.x), Math.sign(p.game.y)], [x, y], code);
    p.key(code, 'keyup');
    p.run(0.5);
    const { x: stopX, y: stopY } = p.game;
    p.run(0.1);
    assert.ok(Math.hypot(p.game.x - stopX, p.game.y - stopY) < 0.01, code);
    assert.ok(Math.hypot(stopX, stopY) < 3, '벽에 닿아 멈춘 것이 아니다');
  }
});

test('위로 끌면 위로, 오른쪽으로 끌면 오른쪽으로 간다', async () => {
  for (const [dx, dy] of [[100, 0], [-100, 0], [0, 100], [0, -100]]) {
    const p = await open();
    p.click('start');
    p.pointer('pointerdown', 400, 1, 300);
    p.pointer('pointermove', 400 + dx, 1, 300 + dy);
    p.run(0.2);
    assert.deepEqual([Math.sign(p.game.x), Math.sign(p.game.y)], [Math.sign(dx), -Math.sign(dy) || 0]);
  }
});

test('P와 Esc는 다시 누르면 재개하고, 누르고 있는 반복은 무시한다', async () => {
  const p = await open();
  p.click('start');
  p.run(0.1);
  for (const code of ['KeyP', 'Escape']) {
    p.key(code);
    p.fire(window, 'keydown', { code, repeat: true });
    assert.ok(!p.playing());
    p.key(code);
    assert.ok(p.playing());
  }
});

test('화면의 소행성과 별은 판과 같고, 줄은 판정이 끝날 때까지만 잘리지 않은 채 보인다', async () => {
  const p = await open();
  const groups = p.scene.children.filter((o) => o.isGroup && o.children.length === 11); // 테두리, 블록 9, 별
  assert.equal(groups.length, p.game.rows.length);
  // 돌려 놓은 뒤의 크기. 자기 칸을 벗어나면 빈칸을 막아 보인다
  p.scene.updateMatrixWorld();
  const sizes = groups.map((group) => group.children.slice(1, 10).map((mesh) => {
    const box = new Box3().setFromObject(mesh, true), { x, y } = mesh.position;
    assert.ok(Math.max(box.max.x - x, x - box.min.x, box.max.y - y, y - box.min.y) <= LANE / 2, '이웃 칸으로 나갔다');
    return box.max.z - group.position.z;
  }));
  const at = (list) => list.map(({ x, y }) => `${x},${y}`).sort();
  const cell = (i) => ({ x: cellX(i), y: cellY(i) });
  const check = () => p.game.rows.forEach((row, i) => {
    const [, ...meshes] = groups[i].children;
    const star = meshes.pop();
    assert.equal(groups[i].position.z, row.z);
    assert.deepEqual(at(meshes.filter((o) => o.visible).map((o) => o.position)), at(row.blocks.map(cell)));
    assert.equal(star.visible, row.star >= 0);
    if (star.visible) assert.deepEqual(at([star.position]), at([cell(row.star)]));
    if (row.z < DEPTH) assert.ok(groups[i].visible, `판정이 남은 줄이 숨었다: ${row.z}`);
    if (groups[i].visible) {
      const front = row.z + Math.max(...sizes[i]);
      assert.ok(front <= p.camera.position.z - p.camera.near, `앞면이 잘렸다: ${row.z}`);
    }
  });
  p.click('start');
  p.game.rows[0].star = 4;
  for (let i = 0; i < 600; i++) {
    for (const row of p.game.rows) row.blocks = row.blocks.filter((c) => c !== 4); // 가운데는 늘 비운다
    p.run(1 / 60);
    check();
  }
  assert.ok(p.playing() && p.game.stars > 0);
  Object.assign(p.game.rows[0], { z: 1.5, blocks: [4] }); // 판정이 끝나기 직전에 부딪힌다
  p.run(0.1);
  assert.ok(p.game.over);
  check();
});

test('화면의 최고 점수는 지금 점수보다 낮지 않다', async () => {
  const p = await open({ store: new Map([[KEY, '5']]) });
  const best = () => Number(p.$('hud').textContent.match(/최고 (\d+)/)[1]);
  assert.equal(best(), 5);
  p.click('start');
  p.run(1);
  assert.ok(p.score() > 5);
  assert.equal(best(), p.score());
});

test('판을 시작할 때의 기록을 넘어야 새 기록이고, 도중에 일시정지해도 같다', async () => {
  const p = await open({ store: new Map([[KEY, '100']]) });
  const isRecord = () => p.$('message').textContent.startsWith('새 기록!');
  for (const [score, record] of [[99, false], [100, false], [101, true], [101, false]]) {
    p.click('start');
    p.crash(score);
    assert.equal(isRecord(), record, `${score}`);
  }
  p.click('start');
  p.run(0.1);
  p.game.distance = 150;
  p.key('KeyP');
  assert.equal(p.store.get(KEY), '150');
  p.key('KeyP');
  p.crash(150);
  assert.ok(isRecord(), '일시정지 때 저장한 이번 판의 점수와 견주지 않는다');

  p.click('start');
  p.store.set(KEY, '500'); // 도중에 다른 탭이 더 큰 기록을 남겼다
  p.crash(200);
  assert.ok(!isRecord());
});

test('끄는 중에 창 크기가 0이 되어도 배의 자리가 깨지지 않는다', async () => {
  for (const size of [{ innerHeight: 0 }, { innerWidth: 0 }, { innerWidth: 0, innerHeight: 0 }]) {
    const p = await open();
    p.click('start');
    p.pointer('pointerdown', 400);
    const { fov, aspect } = p.camera;
    Object.assign(window, size);
    p.fire(window, 'resize');
    p.pointer('pointermove', 420);
    p.run(0.1);
    assert.ok(p.game.x > 0 && p.game.y === 0);
    assert.deepEqual([p.camera.fov, p.camera.aspect], [fov, aspect]);
  }
});

test('큰 화면은 픽셀 수를 묶고, 느린 프레임이 이어지면 해상도를 두 번까지만 낮추며, 소용없으면 되돌린다', async () => {
  const big = await open({ size: { innerWidth: 3840, innerHeight: 2160, devicePixelRatio: 2 } });
  assert.ok(3840 * 2160 * big.pixelRatio ** 2 <= 2.5e6 + 1);

  // 60프레임씩 날고 화질을 돌려준다
  const fly = (p, fps) => {
    for (let i = 0; i < 60; i++) {
      for (const row of p.game.rows) row.blocks = [];
      p.run(1 / fps, fps);
    }
    assert.ok(p.playing());
    return p.pixelRatio / 2;
  };
  const start = async () => {
    const p = await open({ size: { devicePixelRatio: 2 } });
    p.click('start');
    return p;
  };
  for (const [name, ...steps] of [
    ['빠르면 그대로', [60, 1], [60, 1]],
    ['두 번 낮춰 빨라지면 다시 올리지도 더 낮추지도 않는다', [30, 0.75], [30, 0.5625], [60, 0.5625], [60, 0.5625], [20, 0.5625]],
    ['한 번으로 충분하면 거기서 멈춘다', [30, 0.75], [60, 0.75], [60, 0.75]],
    ['첫 번째만 도움이 돼도 남긴다', [20, 0.75], [30, 0.5625], [30, 0.5625]],
    ['30Hz 화면은 되돌리고 그만둔다', [30, 0.75], [30, 0.5625], [30, 1], [30, 1]],
    ['아주 느리면 낮춘 채 둔다', [5, 0.75], [5, 0.5625], [5, 0.5625]],
  ]) {
    const p = await start();
    steps.forEach(([fps, quality], i) => assert.equal(fly(p, fps), quality, `${name}: ${i + 1}번째`));
  }

  const p = await start();
  p.run(3, 1); // 처음 그리거나 멈칫한 긴 프레임 세 번
  p.run(57 / 60);
  assert.equal(p.pixelRatio, 2);
});

test('WebGL을 쓸 수 없으면 안내한다', async () => {
  await assert.rejects(open({ webgl: false }), /no WebGL/);
  assert.match(page.$('message').textContent, /WebGL을 쓸 수 없어/);
});
