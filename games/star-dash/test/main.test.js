import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { Box3 } from 'three';
import { DEPTH, LANE, CAMERA_Z, cellX, cellY } from '../src/game.js';

// main.js를 Node에서 그대로 실행하기 위한 대역: 화면 요소와 WebGL 렌더러만 바꾸고, 진행 중인 판을 엿본다
const three = import.meta.resolve('three');
const rules = import.meta.resolve('../src/game.js');
const fakes = {
  three: `export * from '${three}'; export const WebGLRenderer = globalThis.FakeRenderer;`,
  './game.js': `export * from '${rules}'; import { newGame as make } from '${rules}'; export const newGame = () => (globalThis.lastGame = make());`,
};
registerHooks({
  resolve: (specifier, context, next) => specifier === './audio.js'
    ? next(specifier + new URL(context.parentURL).search, context) // 페이지마다 새로 읽는다
    : fakes[specifier]
    ? { url: 'data:text/javascript,' + encodeURIComponent(fakes[specifier]), shortCircuit: true }
    : next(specifier, context),
});
let page; // 지금 열려 있는 페이지
globalThis.FakeRenderer = class {
  constructor() {
    page.paintedFirst = page.painted;
    if (!page.webgl) throw new Error('no WebGL');
  }
  domElement = page.canvas;
  setPixelRatio(ratio) { page.pixelRatio = ratio; }
  setSize() {}
  compile() {}
  render(scene, camera) { Object.assign(page, { scene, camera }); }
};
const KEY = 'star-dash-best-v1', MUTE = 'star-dash-muted-v1';
class FakeAudioContext {
  constructor() { page.audio = this; }
  state = 'suspended';
  currentTime = 0;
  sampleRate = 10;
  nodes = 0;
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  createBuffer() { return { getChannelData: () => new Float32Array(20) }; }
  node = () => {
    this.nodes++;
    const param = () => ({
      value: 0, target: 0, peak: 0, cancelScheduledValues() {},
      setValueAtTime(v) { this.target = v; this.peak = Math.max(this.peak, v); },
      setTargetAtTime(v) { this.setValueAtTime(v); },
    });
    return { gain: param(), frequency: param(), connect(to) { this.to = to; return to; }, start() {} };
  };
  voices = []; // 소리마다의 음량
  createGain() {
    const node = this.node();
    if (this.master) this.voices.push(node.gain);
    this.master ??= node;
    return node;
  }
  createBiquadFilter = this.node;
  createOscillator = this.node;
  createBufferSource = this.node;
  createWaveShaper = this.node;
}
const element = () => Object.assign(new EventTarget(), {
  textContent: '', hidden: false, focus() { document.activeElement = this; }, setPointerCapture() {},
});

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

// 페이지를 새로 연다
let opened = 0;
async function open({ webgl = true, store = new Map(), size, calm = false, hidden = false, audio, firstFrame = 0 } = {}) {
  globalThis.AudioContext = audio; // 없으면 소리를 못 내는 환경
  const els = {};
  const $ = (id) => (els[id] ??= Object.assign(element(), { hidden: new RegExp(`id="${id}"[^>]* hidden`).test(html) }));
  let frame, now = 0;
  globalThis.window = Object.assign(new EventTarget(), {
    innerWidth: 800, innerHeight: 600, devicePixelRatio: 1, matchMedia: () => ({ matches: calm }), ...size,
  });
  globalThis.document = Object.assign(new EventTarget(), { getElementById: $, body: { prepend() {} }, hidden });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)),
  } });
  // 첫 프레임은 저절로 오고(숨은 탭에는 오지 않는다), 그 뒤로는 run이 부른다
  globalThis.requestAnimationFrame = (f) => {
    if (!frame && !hidden) {
      setTimeout(async () => {
        f(0);
        for (let i = 0; i < 9; i++) await null; // 화면은 콜백과 그 뒤의 마이크로태스크까지 끝나야 그려진다
        page.painted = true;
      }, firstFrame);
    }
    frame = f;
  };
  page = {
    painted: false,
    $, store, webgl, canvas: element(),
    fire: (target, type, props) => target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props)),
    key: (code, type = 'keydown', props) => page.fire(window, type, { code, ...props }),
    pointer: (type, clientX, pointerId = 1, clientY = 0) => page.fire(page.canvas, type, { pointerId, clientX, clientY, button: 0 }),
    // 메뉴 안의 버튼은 실제처럼 overlay의 가로채기가 먼저 듣고, 거기서 전파를 막으면 버튼에 오지 않는다. detail 0은 키보드
    click(id, detail = 0) {
      let stopped = false;
      const props = { detail, stopPropagation() { stopped = true; } };
      if (['start', 'mute'].includes(id)) page.fire($('overlay'), 'click', props);
      return !stopped && page.fire($(id), 'click', props);
    },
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
    shipVisible: () => page.scene.children.find((o) => o.isGroup).visible, // 배가 맨 먼저 놓인다
    twinkling: () => page.scene.children.some((o) => o.isPoints && o.material.sizeAttenuation && o.visible),
    collect() { // 바로 별을 모은다
      Object.assign(page.game, { x: 0, y: 0 });
      Object.assign(page.game.rows[0], { z: 0, blocks: [], star: 4 });
      const { stars } = page.game;
      page.run(1 / 60);
      assert.equal(page.game.stars, stars + 1);
    },
    // 화면에 보이는 폭발의 불꽃
    exploding: () => page.scene.children.some((o) => o.isGroup && o.visible && o.children.some((c) => c.isSprite)),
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
    ['아주 느려도 낮추고, 빨라졌으면 남긴다', [4, 0.75], [6, 0.5625], [8, 0.5625]],
  ]) {
    const p = await start();
    steps.forEach(([fps, quality], i) => assert.equal(fly(p, fps), quality, `${name}: ${i + 1}번째`));
  }

  // 60프레임에서 느린(1초) 프레임이 이어지는 자리. 셋 중 하나가 멈칫해도 화면이 느린 것은 아니고, 셋 중 둘이면 느린 것이다
  for (const [from, to, ratio] of [[0, 20, 2], [20, 40, 2], [20, 60, 1.5]]) {
    const p = await start();
    for (let i = 0; i < 60; i++) i >= from && i < to ? p.run(1, 1) : p.run(1 / 60);
    assert.ok(p.playing());
    assert.equal(p.pixelRatio, ratio, `${from}~${to}`);
  }
});

test('메뉴와 일시정지에서는 속도를 재지 않는다', async () => {
  const p = await open({ size: { devicePixelRatio: 2 } });
  p.run(4, 20); // 80프레임: 재고 있다면 한 번 낮아진다
  assert.equal(p.pixelRatio, 2);
  p.click('start');
  p.run(0.1);
  p.key('KeyP');
  p.run(4, 20);
  assert.equal(p.pixelRatio, 2);
});

test('창 크기를 바꾸면 화면 비율과 픽셀 수가 따라간다', async () => {
  const p = await open({ size: { devicePixelRatio: 2 } });
  Object.assign(window, { innerWidth: 3840, innerHeight: 2160 });
  p.fire(window, 'resize');
  assert.equal(p.camera.aspect, 16 / 9);
  assert.ok(Math.abs(3840 * 2160 * p.pixelRatio ** 2 - 2.5e6) < 1);
});

test('넓은 화면에서도 하늘이 끝까지 덮고, 16:9와 그보다 좁은 화면은 그대로다', async () => {
  const p = await open();
  const sky = p.scene.children.filter((o) => o.material?.sizeAttenuation === false || o.geometry?.parameters?.width === 1600);
  assert.equal(sky.length, 3); // 성운, 별 두 묶음
  for (const [w, h] of [[390, 844], [800, 600], [1920, 1080], [2560, 1080], [3440, 1440], [3840, 1080], [5120, 1440]]) {
    Object.assign(window, { innerWidth: w, innerHeight: h });
    p.fire(window, 'resize');
    // 배가 옆 끝에 있을 때 화면 끝이 닿는 자리
    const reach = (CAMERA_Z - sky[0].position.z) * Math.tan(p.camera.fov * Math.PI / 360) * p.camera.aspect + LANE * 0.7;
    for (const { scale } of sky) {
      assert.ok(800 * scale.x >= reach, `${w}x${h}: ${800 * scale.x} < ${reach}`);
      if (w / h <= 16 / 9) assert.equal(scale.x, 1);
    }
  }
});

test('동작 줄이기를 켜면 배의 기울기, 분사, 별, 먼지가 멈춘다', async () => {
  for (const calm of [true, false]) {
    const p = await open({ calm });
    const groups = p.scene.children.filter((o) => o.isGroup), ship = groups[0], row = groups.find((o) => o.children.length === 11);
    const moving = [
      () => ship.rotation.x, () => ship.rotation.z, () => ship.children.at(-1).scale.z,
      () => row.children.at(-1).rotation.y, () => p.scene.children.findLast((o) => o.isLineSegments).position.z,
    ];
    const before = moving.map((get) => get());
    p.click('start');
    p.key('ArrowRight');
    p.key('ArrowUp');
    p.run(0.1);
    assert.ok(p.game.x > 0 && p.game.y > 0);
    moving.forEach((get, i) => assert.equal(get() === before[i], calm, `${i}`));
  }
});

test('무거운 준비는 첫 화면이 그려진 뒤에 하고, 프레임이 오지 않는 숨은 탭에서도 멈추지 않는다', { timeout: 5000 }, async () => {
  assert.ok((await open()).paintedFirst);
  assert.ok((await open({ firstFrame: 500 })).paintedFirst, '느린 기기의 늦은 첫 프레임도 기다린다');
  const p = await open({ hidden: true });
  assert.equal(p.$('start').textContent, '시작');
  p.click('start');
  assert.ok(p.playing());
});

test('WebGL을 쓸 수 없으면 안내한다', async () => {
  await assert.rejects(open({ webgl: false }), /no WebGL/);
  assert.match(page.$('message').textContent, /WebGL을 쓸 수 없어/);
});

test('부딪히면 배 대신 폭발이 보이고, 메뉴가 나타나기 전에 눌러도 새 판이 처음 모습으로 시작된다', async () => {
  const p = await open();
  const resources = p.resources();
  for (const restart of [
    () => p.click('start'), // Enter와 Space는 초점이 있는 버튼의 클릭이 된다
    () => { // 보이지 않는 링크 자리를 눌러도 목록으로 나가지 않는다
      assert.ok(!p.fire(p.$('overlay'), 'click'));
    },
  ]) {
    p.click('start');
    p.run(0.1);
    assert.ok(!p.exploding() && p.shipVisible());
    p.crash(100);
    assert.equal(p.$('overlay').className, 'late');
    assert.equal(document.activeElement, p.$('start'));
    p.run(0.2);
    assert.ok(p.exploding() && !p.shipVisible());
    assert.ok(p.camera.position.x !== p.game.x * 0.7, '흔들린다');
    p.run(0.4);
    assert.equal(p.camera.position.x, p.game.x * 0.7, '흔들림은 0.5초면 멎는다');
    restart();
    assert.ok(p.playing());
    p.run(1 / 60);
    assert.ok(!p.exploding() && p.shipVisible());
    assert.equal(p.camera.position.x, p.game.x * 0.7);
    p.key('KeyP');
    assert.equal(p.$('overlay').className, '', '일시정지 메뉴는 늦추지 않는다');
    p.click('start');
  }
  p.crash(100);
  p.click('mute'); // 보이지 않는 버튼은 눌리지 않고 새 판만 시작된다
  assert.ok(p.playing());
  assert.match(p.$('mute').textContent, /켜짐/);
  p.crash(100);
  p.fire(p.$('overlay'), 'animationstart'); // 메뉴가 나타났다
  assert.ok(p.fire(p.$('overlay'), 'click'));
  assert.ok(!p.playing(), '메뉴가 보이면 버튼만 듣는다');
  assert.equal(p.resources(), resources);
});

test('부딪힐 때 누르고 있던 Enter와 Space의 반복은 버튼을 누르지 않는다', async () => {
  const p = await open();
  for (const [code, key] of [['Enter', 'Enter'], ['NumpadEnter', 'Enter'], ['Space', ' ']]) {
    assert.ok(!p.key(code, 'keydown', { key, repeat: true }));
    assert.ok(p.key(code, 'keydown', { key, repeat: false }));
  }
});

test('부딪히기 전이나 직후 0.3초에 시작된 누름으로는 다시 시작되지 않고, 새로 누르면 시작된다', async () => {
  for (const calm of [false, true]) for (const id of ['overlay', 'start']) {
    const p = await open({ calm });
    const down = () => p.fire(window, 'pointerdown');
    const up = (detail = 1) => p.click(id, detail);
    const crash = () => { p.run(0.1); p.crash(100); };
    p.click('start');
    p.run(0.1);
    down();
    crash();
    p.run(0.5);
    document.activeElement = null;
    up(); // 끌던 손을 이제야 뗐다
    assert.ok(!p.playing(), '충돌 전에 시작된 누름');
    assert.equal(document.activeElement, p.$('start'));
    down();
    up();
    assert.ok(p.playing() || (calm && id === 'overlay'), '새로 누름');

    p.click('start');
    crash();
    p.run(0.1);
    down();
    up();
    assert.ok(!p.playing(), '충돌 직후의 탭');
    down();
    p.run(0.3);
    up();
    assert.ok(!p.playing(), '충돌 직후에 누르고 늦게 뗌');
    p.click('start');
    crash();
    if (!calm) {
      up(0);
      assert.ok(p.playing(), '키보드는 바로 듣는다');
      crash();
      p.run(0.6);
      down();
      p.fire(p.$('overlay'), 'animationstart');
      up();
      assert.ok(p.playing(), '메뉴가 보이기 전에 누르고 보인 뒤에 떼도 링크로 가지 않는다');
    }
  }
});

test('동작 줄이기에서는 폭발과 흔들림이 없고 메뉴가 바로 나타난다', async () => {
  const p = await open({ calm: true });
  p.click('start');
  p.run(0.1);
  p.crash(100);
  assert.equal(p.$('overlay').className, '');
  p.run(0.1);
  assert.ok(!p.exploding() && p.shipVisible());
  assert.equal(p.camera.position.x, p.game.x * 0.7);
});

test('충돌의 흔들림은 바위 무늬가 깜박이지 않게 약하고 느리다', async () => {
  const p = await open();
  p.click('start');
  p.run(0.1);
  p.crash(100);
  const path = [];
  for (let i = 0; i < 30; i++) {
    path.push([p.camera.position.x - p.game.x * 0.7, p.camera.position.y - p.game.y * 0.7 - 2.5]);
    p.run(1 / 60);
  }
  for (const axis of [0, 1]) {
    const at = path.map((offset) => offset[axis]);
    const reach = Math.max(...at.map(Math.abs));
    assert.ok(reach > 0.05 && reach <= 0.2, `세기 ${reach}`);
    const turns = at.filter((v, i) => i > 0 && i < 29 && (v - at[i - 1]) * (at[i + 1] - v) < 0).length;
    assert.ok(turns <= 5, `방향을 ${turns}번 바꾼다`);
  }
});

test('별을 모으면 잠깐 반짝이고, 동작 줄이기에서는 반짝이지 않는다', async () => {
  for (const calm of [false, true]) {
    const p = await open({ calm });
    p.click('start');
    p.run(0.1);
    assert.ok(!p.twinkling());
    p.collect();
    assert.equal(p.twinkling(), !calm);
    p.run(0.5);
    assert.ok(!p.twinkling());
  }
});

test('나는 동안 엔진과 바람, 별을 모으면 별, 부딪히면 폭발 소리가 나고 엔진과 바람은 그친다', async () => {
  const p = await open({ audio: FakeAudioContext });
  // 앞서 부른 뒤로 한 번이라도 커진 소리들
  const heard = () => p.audio.voices.filter((gain) => { const { peak } = gain; gain.peak = 0; return peak > 0; });
  p.click('start');
  p.run(0.1);
  const flying = heard();
  assert.equal(flying.length, 2);
  p.collect();
  const star = heard().filter((gain) => !flying.includes(gain));
  assert.equal(star.length, 1);
  p.crash(100);
  const blast = heard().filter((gain) => !flying.includes(gain));
  assert.equal(blast.length, 2);
  assert.ok(!blast.includes(star[0]));
  for (const gain of flying) assert.equal(gain.target, 0);
  p.run(0.5);
  assert.deepEqual(heard(), [], '메뉴에서는 새 소리가 나지 않는다');
});

test('소리는 시작할 때 켜지고, 멈추거나 창을 떠나거나 폭발이 끝나면 꺼지며, 되풀이해도 노드가 늘지 않는다', async () => {
  const p = await open({ audio: FakeAudioContext });
  assert.equal(p.audio, undefined, '누르기 전에는 만들지 않는다');
  p.click('start');
  const { nodes } = p.audio, audio = p.audio;
  assert.ok(Math.max(...audio.master.to.curve) <= 0.95, '모든 소리가 클리핑을 막는 노드를 지난다');
  const leave = [
    () => p.fire(window, 'blur'),
    () => p.fire(window, 'pagehide'),
    () => { document.hidden = true; p.fire(document, 'visibilitychange'); document.hidden = false; },
  ];
  for (const stop of [...leave, () => p.key('Escape'), () => p.click('pause')]) {
    assert.equal(audio.state, 'running');
    stop();
    assert.equal(audio.state, 'suspended');
    p.run(0.5);
    assert.equal(audio.state, 'suspended');
    p.click('start');
  }
  for (const stop of [...leave, () => p.run(2.1)]) {
    p.run(0.1);
    p.crash(100);
    p.run(0.1);
    assert.equal(audio.state, 'running', '폭발은 메뉴 뒤에서 울린다');
    stop();
    assert.equal(audio.state, 'suspended');
    p.click('start');
  }
  assert.equal(p.audio, audio);
  assert.equal(audio.nodes, nodes);
});

test('소리 끄기는 저장되고, 저장소가 막혀도 바뀐다', async () => {
  const store = new Map();
  const p = await open({ audio: FakeAudioContext, store });
  const volume = () => p.audio.master.gain.target;
  assert.ok(!p.$('mute').hidden);
  p.click('start');
  p.run(0.1);
  assert.ok(volume() > 0);
  assert.doesNotMatch(p.$('hud').textContent, /소리/);
  p.key('KeyM');
  p.key('KeyM', 'keydown', { repeat: true });
  p.run(0.1);
  assert.ok(p.playing());
  assert.match(p.$('hud').textContent, / · 소리 끔$/);
  assert.equal(volume(), 0);
  assert.match(p.$('mute').textContent, /꺼짐/);
  assert.deepEqual([...store], [[MUTE, '1']]);

  const again = await open({ audio: FakeAudioContext, store });
  assert.match(again.$('mute').textContent, /꺼짐/);
  again.click('start');
  assert.equal(again.audio.master.gain.target, 0);
  again.store.set = () => { throw new Error('저장소가 가득 찼다'); };
  again.click('mute');
  assert.ok(again.audio.master.gain.target > 0);
  assert.match(again.$('mute').textContent, /켜짐/);
});

// 처음에는 되다가 별이나 충돌 소리를 낼 때부터 예외가 난다
class BrokenAudioContext extends FakeAudioContext {
  constructor() {
    super();
    Object.defineProperty(this, 'currentTime', { get() { if (page.game.time > 0) throw new Error('막힘'); return 0; } });
  }
  suspend() { throw new Error('막힘'); }
}
test('소리를 만들 수 없어도 끝까지 할 수 있다', async () => {
  for (const audio of [undefined, class { constructor() { throw new Error('막힘'); } }, class extends FakeAudioContext { resume() { return Promise.reject(new Error('막힘')); } }, BrokenAudioContext]) {
    const p = await open({ audio });
    p.click('start');
    p.run(0.1);
    p.collect();
    p.key('KeyM');
    p.key('KeyP');
    p.key('KeyP');
    p.crash(50);
    p.run(3);
    p.click('start');
    assert.ok(p.playing());
  }
});
