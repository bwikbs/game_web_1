import './dom-stub.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

// main.js를 Node에서 그대로 실행하기 위한 대역: 화면 요소와 WebGL 렌더러만 바꾼다
const element = () => Object.assign(new EventTarget(), {
  textContent: '', style: {}, classList: { toggle() {} }, children: [],
  appendChild(el) { this.children.push(el); },
  getContext: () => ({ createImageData: () => ({ data: [] }), putImageData() {}, drawImage() {} }),
  toDataURL: () => '',
});
document.createElement = element;
let frame; // 다음 프레임에 부를 게임 루프
globalThis.requestAnimationFrame = (loop) => (frame = loop);
globalThis.WebSocket = class {
  readyState = 1;
  sent = [];
  send(s) { this.sent.push(JSON.parse(s)); }
  close() {}
};
globalThis.FakeRenderer = class {
  domElement = (document.pointerLockElement = element()); // 가장 최근에 연 페이지가 포인터를 잠근 것으로 본다
  setPixelRatio() {}
  setSize() {}
  render() {}
};
const three = import.meta.resolve('three');
registerHooks({
  resolve: (specifier, context, next) => specifier === 'three' && context.parentURL?.includes('/main.js')
    ? { url: 'data:text/javascript,' + encodeURIComponent(
        `export * from '${three}'; export const WebGLRenderer = globalThis.FakeRenderer;`), shortCircuit: true }
    : next(specifier, context),
});

const KEY = 'webcraft-save-v1';
const NOTICE = /새 게임.*저장된 월드는 지워집니다/;
const PLAYER = { x: 8.5, y: 60, z: 8.5, yaw: 0, pitch: 0 };

// 세이브를 넣고 페이지를 새로 연다. 같은 store로 여러 번 열면 한 브라우저의 여러 탭이 된다
let opened = 0;
async function open(t, save, store = new Map([[KEY, JSON.stringify(save)]])) {
  const els = {};
  const page = {
    window: Object.assign(new EventTarget(), { innerWidth: 800, innerHeight: 600, devicePixelRatio: 1 }),
    document: Object.assign(new EventTarget(),
      { createElement: element, getElementById: (id) => (els[id] ??= element()) }),
    location: { search: '', hostname: 'localhost', reload: t.mock.fn() },
  };
  Object.assign(globalThis, page);
  globalThis.localStorage = {
    getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k),
  };
  await import(`../src/main.js?${opened++}`);
  const loop = frame, game = window.__game;
  const fire = (target, type) => { // 전역이 가리키는 탭을 바꾼 뒤 이벤트를 보낸다
    Object.assign(globalThis, page);
    target.dispatchEvent(new Event(type));
  };
  t.after(() => fire(page.window, 'pagehide')); // 자동 저장 타이머를 끈다
  return {
    ...game,
    store,
    // 한 프레임 뒤의 안내 문구: [플레이 화면, 메뉴]
    notices: () => (loop(), [els.online.textContent, els.notice.textContent]),
    unsaved: () => els.unsaved.hidden === false, // 저장 중지 안내가 보이는지
    reloads: () => page.location.reload.mock.callCount(),
    otherWorld: (seed = 7) => {
      Object.assign(globalThis, page);
      game.net.ws.onmessage({ data: JSON.stringify({ type: 'init', seed }) });
    },
    start: () => fire(page.document, 'pointerlockchange'),
    visibility: () => fire(page.document, 'visibilitychange'), // 탭이 숨거나 다시 보인다
    newGame: () => fire(els['new-game'], 'click'),
    leave: () => fire(page.window, 'beforeunload'),
    close: () => { fire(page.window, 'beforeunload'); fire(page.window, 'pagehide'); },
    saved() {
      fire(page.window, 'beforeunload');
      return JSON.parse(store.get(KEY));
    },
  };
}

test('처리되지 않은 내 수정은 세이브로 이어져 새로고침한 뒤 서버에 다시 보낸다', async (t) => {
  const edits = { '0,0': { '1,40,1': 9 } };
  const { net, world, saved } = await open(t, { edits, pending: ['1,40,1'], player: PLAYER });
  assert.deepEqual(saved().pending, ['1,40,1']); // 접속하지 못한 채 다시 새로고침해도 남는다

  net.ws.onmessage({ data: JSON.stringify({ type: 'init', id: 1, edits: { '1,40,1': 2 }, players: [] }) });
  assert.deepEqual(net.ws.sent, [{ type: 'block', x: 1, y: 40, z: 1, b: 9 }]);
  assert.equal(world.getBlock(1, 40, 1), 9);
  assert.deepEqual(saved().edits, edits);

  net.ws.onmessage({ data: JSON.stringify({ type: 'block', id: 1, x: 1, y: 40, z: 1, b: 9 }) });
  assert.deepEqual(saved().pending, []);
});

test('pending이 없는 기존 세이브도 그대로 읽는다', async (t) => {
  const edits = { '0,0': { '1,40,1': 9 } };
  const { net, world, saved } = await open(t, { edits, player: PLAYER, hotbar: 3, time: 0.4 });
  assert.equal(net.pending.size, 0);
  assert.equal(world.getBlock(1, 40, 1), 9);
  assert.deepEqual(saved(), { seed: 20260712, edits, pending: [], player: PLAYER, hotbar: 3, time: 0.4 });
});

test('세이브의 시드로 월드를 열고 그대로 저장한다', async (t) => {
  // JSON에서 NaN은 null이 된다. 숫자는 noise.js와 같은 방식으로 32비트로 맞춰 지형을 유지한다
  for (const [seed, expected] of [[7, 7], [0, 0], [NaN, 20260712], ['7', 7], [-5, 2 ** 32 - 5], [7.5, 7]]) {
    await t.test(`시드 ${JSON.stringify(seed)}`, async (t) => {
      const { world, saved } = await open(t, { seed, edits: {}, player: PLAYER });
      assert.equal(world.seed, expected);
      assert.equal(saved().seed, expected);
    });
  }
});

test('세이브가 없으면 무작위 시드로 만들고 저장한다', async (t) => {
  t.mock.method(Math, 'random', () => 0.5);
  const { world, saved } = await open(t);
  assert.equal(world.seed, 2 ** 31);
  assert.equal(saved().seed, 2 ** 31);
});

test('시작하지 않은 새 월드는 서버의 시드만 저장하고 새로고침해 참가한다', async (t) => {
  const { otherWorld, notices, reloads, saved } = await open(t);
  otherWorld();
  assert.equal(reloads(), 1);
  assert.deepEqual(notices(), ['', '']); // 새로고침되기 전에 안내가 잠깐 보이지 않는다
  assert.deepEqual(saved(), { seed: 7 }); // 새로고침할 때 옛 월드로 덮어쓰지 않는다
});

test('저장된 월드는 서버의 시드가 달라도 바꾸지 않는다', async (t) => {
  const edits = { '0,0': { '1,40,1': 9 } };
  const { otherWorld, reloads, saved } = await open(t, { edits, pending: ['1,40,1'], player: PLAYER });
  otherWorld();
  assert.equal(reloads(), 0);
  const s = saved();
  assert.deepEqual([s.seed, s.edits, s.pending], [20260712, edits, ['1,40,1']]);
});

test('이미 시작한 새 월드는 서버의 시드가 달라도 새로고침하지 않는다', async (t) => {
  const { otherWorld, notices, reloads, world, saved } = await open(t);
  document.dispatchEvent(new Event('pointerlockchange'));
  otherWorld();
  assert.equal(reloads(), 0);
  assert.match(notices()[1], NOTICE);
  assert.equal(saved().seed, world.seed);
});

test('저장할 수 없으면 새로고침을 반복하지 않는다', async (t) => {
  const { otherWorld, notices, reloads, store } = await open(t);
  store.set = () => { throw new Error('저장 공간 없음'); };
  otherWorld();
  assert.equal(reloads(), 0);
  assert.match(notices()[1], NOTICE);
});

test('서버의 시드가 다르면 메뉴와 플레이 화면 모두에서 새 게임이 저장을 지운다고 안내한다', async (t) => {
  const { otherWorld, notices } = await open(t, { edits: {}, player: PLAYER });
  assert.deepEqual(notices(), ['', '']);
  otherWorld();
  const [hud, menu] = notices();
  assert.match(menu, NOTICE);
  assert.equal(hud, menu);
  // 요소 대역은 없는 id도 만들어 주므로 실제 메뉴 안에 있는지 따로 본다
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const overlay = html.split('<div id="overlay">')[1].split('\n  </div>')[0];
  assert.match(overlay, /<p id="notice" role="status"><\/p>/);
});

test('접속 중에는 인원을 보이고, 재접속한 서버의 시드가 다르면 안내로 바뀐다', async (t) => {
  const { net, otherWorld, notices } = await open(t, { edits: {}, player: PLAYER });
  net.ws.onmessage({ data: '{"type":"init","id":1,"edits":{},"players":[{"id":2}]}' });
  assert.deepEqual(notices(), ['👥 2명 접속 중', '']);
  net.ws.onclose();
  net.connect();
  otherWorld();
  const [hud, menu] = notices();
  assert.match(menu, NOTICE);
  assert.equal(hud, menu);
});

const TWO_TABS = { seed: 7, edits: {}, player: PLAYER };

test('나중에 연 탭만 저장하고, 앞 탭은 저장을 멈췄다고 안내한다', async (t) => {
  const a = await open(t, TWO_TABS);
  a.world.setBlock(1, 40, 1, 9);
  a.visibility(); // 새 탭을 열면 앞 탭이 숨는다
  const b = await open(t, null, a.store);
  assert.equal(b.world.getBlock(1, 40, 1), 9);
  b.start();

  a.world.setBlock(2, 40, 2, 9);
  b.world.setBlock(3, 40, 3, 9);
  const edits = { '0,0': { '1,40,1': 9, '3,40,3': 9 } };
  assert.deepEqual(b.saved().edits, edits);
  assert.deepEqual(a.saved().edits, edits); // 앞 탭이 나중에 닫혀도 덮어쓰지 않는다
  assert.ok(a.unsaved() && !b.unsaved());

  // 나중 탭이 저장 없이 죽어도, 앞 탭을 새로고침하면 다시 저장한다
  const a2 = await open(t, null, a.store);
  a2.world.setBlock(4, 40, 4, 9);
  assert.deepEqual(a2.saved().edits, { '0,0': { '1,40,1': 9, '3,40,3': 9, '4,40,4': 9 } });
  assert.ok(!a2.unsaved());
});

test('새 게임으로 지운 월드는 숨은 탭도 다른 탭도 되살리지 않는다', async (t) => {
  const a = await open(t, TWO_TABS);
  const b = await open(t, null, a.store);
  b.start();
  const asked = globalThis.confirm = t.mock.fn(() => false);
  a.newGame();
  assert.match(asked.mock.calls[0].arguments[0], /다른 탭/); // 저장을 맡지 않은 탭에서는 따로 알린다
  assert.equal(b.saved().seed, 7); // 취소하면 나중 탭이 계속 저장한다
  b.newGame();
  assert.doesNotMatch(asked.mock.calls[1].arguments[0], /다른 탭/);

  asked.mock.mockImplementation(() => true);
  a.newGame();
  assert.equal(a.reloads(), 1);
  a.visibility(); // 새로고침으로 페이지를 떠날 때도 온다
  b.visibility();
  assert.equal(a.store.has(KEY), false);
  assert.ok(b.unsaved());
});

test('저장을 맡지 않은 탭은 서버의 월드에 참가하려고 세이브를 덮어쓰지 않는다', async (t) => {
  const a = await open(t);
  const b = await open(t, null, a.store);
  b.start();
  b.world.setBlock(1, 40, 1, 9);
  const save = b.saved();
  a.otherWorld();
  assert.equal(a.reloads(), 0);
  assert.deepEqual(JSON.parse(a.store.get(KEY)), save);
});

test('저장소를 쓸 수 없어도 잘못된 안내나 오류 없이 새 게임을 할 수 있다', async (t) => {
  const { newGame, reloads, unsaved, visibility } = await open(t);
  Object.defineProperty(globalThis, 'localStorage',
    { configurable: true, get() { throw new Error('차단됨'); } });
  t.after(() => Object.defineProperty(globalThis, 'localStorage', { value: null, writable: true, configurable: true }));
  visibility();
  assert.ok(!unsaved());
  globalThis.confirm = () => true;
  newGame();
  assert.equal(reloads(), 1);
});

test('저장 공간이 꽉 차 id를 기록하지 못하면 저장을 막지 않는다', async (t) => {
  const store = new Map();
  store.set = () => { throw new Error('저장 공간 없음'); };
  const { unsaved, visibility } = await open(t, null, store);
  visibility();
  assert.ok(!unsaved());
});

test('나중 탭이 시작하지 않고 닫히면 바로 앞 탭이 다시 저장한다', async (t) => {
  const a = await open(t, TWO_TABS);
  a.start();
  const b = await open(t, null, a.store);
  a.world.setBlock(1, 40, 1, 9);
  a.visibility();
  assert.ok(a.unsaved());
  b.close();
  a.visibility();
  assert.ok(!a.unsaved());
  assert.deepEqual(JSON.parse(a.store.get(KEY)).edits, { '0,0': { '1,40,1': 9 } });

  // 세 번째 탭이 닫혀도 두 번째가 저장을 맡고 있으면 첫 탭은 이어받지 않는다
  const c = await open(t, null, a.store);
  c.start();
  c.world.setBlock(2, 40, 2, 9);
  const d = await open(t, null, a.store);
  d.close();
  a.visibility();
  assert.ok(a.unsaved());
  c.close(); // 시작한 탭은 돌려주지 않는다
  a.visibility();
  assert.deepEqual(JSON.parse(a.store.get(KEY)).edits, { '0,0': { '1,40,1': 9, '2,40,2': 9 } });

  const e = await open(t, null, a.store);
  const f = await open(t, null, a.store);
  e.close(); // 저장을 맡고 있지 않은 탭은 돌려줄 것도 없다
  f.visibility();
  assert.ok(!f.unsaved());
});

test('새 게임으로 새로고침하거나 서버의 월드에 참가할 때는 앞 탭에 돌려주지 않는다', async (t) => {
  globalThis.confirm = () => true;
  const a = await open(t, TWO_TABS);
  const b = await open(t, null, a.store);
  b.newGame();
  b.close();
  a.visibility();
  assert.equal(a.store.has(KEY), false);

  const c = await open(t, null, a.store); // 저장이 없는 새 월드
  c.otherWorld();
  c.close();
  a.visibility();
  assert.deepEqual(JSON.parse(a.store.get(KEY)), { seed: 7 });
});

test('저장 중지 안내는 접속 인원과 다른 월드 안내를 가리지 않고, 저장을 돌려받으면 혼자 사라진다', async (t) => {
  const a = await open(t, TWO_TABS);
  a.net.ws.onmessage({ data: '{"type":"init","id":1,"seed":7,"edits":{},"players":[]}' });
  const b = await open(t, null, a.store);
  a.visibility();
  assert.ok(a.unsaved());
  assert.deepEqual(a.notices(), ['👥 1명 접속 중', '']);

  a.net.ws.onclose();
  a.otherWorld(8);
  assert.ok(a.unsaved());
  assert.match(a.notices()[0], NOTICE);
  b.close();
  a.visibility();
  assert.ok(!a.unsaved());
  assert.match(a.notices()[1], NOTICE);

  // 메뉴나 HUD 안에 두면 한쪽 화면에서 가려진다
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /\n  <div id="unsaved" role="alert" hidden>/);
});

test('세이브를 읽기 전에 저장을 먼저 맡는다', async (t) => {
  const store = new Map([[KEY, JSON.stringify(TWO_TABS)]]);
  let claimed; // 세이브를 처음 읽을 때 저장을 맡았는지
  store.get = (k) => {
    if (k === KEY) claimed ??= store.has('webcraft-save-owner');
    return Map.prototype.get.call(store, k);
  };
  await open(t, null, store);
  assert.equal(claimed, true);
});

test('탭이 하나면 새로고침을 연달아 누르거나 떠나려다 취소해도 계속 저장한다', async (t) => {
  let a = await open(t, TWO_TABS);
  for (let i = 0; i < 3; i++) {
    a.leave();
    a.leave(); // 새 페이지가 열리기 전에 다시 눌렀다
    assert.ok(!a.unsaved());
    a.visibility(); // 취소하고 계속한다
    assert.ok(!a.unsaved());
    a.close();
    a = await open(t, null, a.store);
  }
  a.leave();
  a.start();
  a.world.setBlock(1, 40, 1, 9);
  assert.deepEqual(a.saved().edits, { '0,0': { '1,40,1': 9 } });
});

test('떠나려다 취소해도 그 사이 앞 탭이 저장했으면 덮어쓰지 않는다', async (t) => {
  const a = await open(t, TWO_TABS);
  a.start();
  const b = await open(t, null, a.store);
  a.world.setBlock(1, 40, 1, 9);
  b.leave();
  a.visibility();
  b.visibility();
  assert.ok(b.unsaved() && !a.unsaved());
  assert.deepEqual(a.saved().edits, { '0,0': { '1,40,1': 9 } });

  const c = await open(t, null, a.store);
  c.leave();
  const d = await open(t, null, a.store); // 돌려준 뒤 새 탭이 맡았으면, 아직 저장하지 않았어도 빼앗지 않는다
  c.visibility();
  d.visibility();
  assert.ok(c.unsaved() && !d.unsaved());
});

test('떠나는 탭은 앞 탭에 돌려준 저장을 자동 저장 때나 숨을 때 바로 되찾지 않는다', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const a = await open(t, TWO_TABS);
  a.close(); // 자동 저장이 겹치지 않게 앞 탭의 id만 남긴다
  const owner = a.store.get('webcraft-save-owner');
  const b = await open(t, null, a.store);
  t.mock.timers.tick(4000);
  b.leave();
  t.mock.timers.tick(4000);
  document.hidden = true;
  b.visibility();
  assert.equal(a.store.get('webcraft-save-owner'), owner);
  document.hidden = false;
  t.mock.timers.tick(1000); // 떠나지 않고 남았으면 다시 맡는다
  assert.notEqual(a.store.get('webcraft-save-owner'), owner);
  assert.ok(!b.unsaved());
});

test('떠나려다 취소하고 바로 시작해 지은 것은 탭을 숨긴 채 닫거나 강제 종료해도 저장된다', async (t) => {
  const edits = { '0,0': { '1,40,1': 9 } };
  for (const end of ['닫기', '강제 종료']) {
    await t.test(end, async (t) => {
      const old = await open(t, TWO_TABS);
      old.close(); // 이미 사라진 탭의 id만 남는다
      const a = await open(t, null, old.store);
      a.leave();
      a.start();
      a.world.setBlock(1, 40, 1, 9);
      document.hidden = true;
      a.visibility();
      if (end === '닫기') a.close();
      assert.deepEqual(JSON.parse(a.store.get(KEY)).edits, edits);
    });
  }
});

test('떠나려다 취소하고 시작해도, 다른 탭이 저장했거나 저장을 맡았으면 빼앗지 않는다', async (t) => {
  const a = await open(t, TWO_TABS);
  a.start();
  const b = await open(t, null, a.store);
  a.world.setBlock(1, 40, 1, 9);
  b.leave();
  a.visibility(); // 앞 탭이 이어받아 저장했다
  b.start();
  a.visibility();
  assert.ok(!a.unsaved());

  const c = await open(t, null, a.store);
  c.leave();
  const d = await open(t, null, a.store); // 새 탭이 맡고 아직 저장하지 않았다
  c.start();
  d.visibility();
  assert.ok(!d.unsaved());
  assert.deepEqual(JSON.parse(a.store.get(KEY)).edits, { '0,0': { '1,40,1': 9 } });
});
