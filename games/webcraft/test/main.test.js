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
Object.assign(window, { innerWidth: 800, innerHeight: 600, devicePixelRatio: 1 });
globalThis.location = { search: '', hostname: 'localhost' };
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

// 세이브를 넣고 페이지를 새로 연다
async function open(t, save) {
  const store = new Map([[KEY, JSON.stringify(save)]]);
  const els = {};
  document.getElementById = (id) => (els[id] ??= element());
  location.reload = t.mock.fn();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  await import(`../src/main.js?${t.name}`);
  t.after(() => window.dispatchEvent(new Event('pagehide'))); // 자동 저장 타이머를 끈다
  return {
    ...window.__game,
    store,
    // 한 프레임 뒤의 안내 문구: [플레이 화면, 메뉴]
    notices: () => (frame(), [els.online.textContent, els.notice.textContent]),
    reloads: () => location.reload.mock.callCount(),
    otherWorld: () => window.__game.net.ws.onmessage({ data: '{"type":"init","seed":7}' }),
    saved() {
      window.dispatchEvent(new Event('beforeunload'));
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
