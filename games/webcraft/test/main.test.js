import './dom-stub.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// main.js를 Node에서 그대로 실행하기 위한 대역: 화면 요소와 WebGL 렌더러만 바꾼다
const element = () => Object.assign(new EventTarget(), {
  style: {}, classList: { toggle() {} }, children: [],
  appendChild(el) { this.children.push(el); },
  getContext: () => ({ createImageData: () => ({ data: [] }), putImageData() {}, drawImage() {} }),
  toDataURL: () => '',
});
Object.assign(document, { createElement: element, getElementById: element });
Object.assign(window, { innerWidth: 800, innerHeight: 600, devicePixelRatio: 1 });
globalThis.location = { search: '', hostname: 'localhost' };
globalThis.requestAnimationFrame = () => {};
globalThis.WebSocket = class {
  readyState = 1;
  sent = [];
  send(s) { this.sent.push(JSON.parse(s)); }
  close() {}
};
globalThis.FakeRenderer = class {
  domElement = element();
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
const PLAYER = { x: 8.5, y: 60, z: 8.5, yaw: 0, pitch: 0 };

// 세이브를 넣고 페이지를 새로 연다
async function open(t, save) {
  const store = new Map([[KEY, JSON.stringify(save)]]);
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  await import(`../src/main.js?${t.name}`);
  t.after(() => window.dispatchEvent(new Event('pagehide'))); // 자동 저장 타이머를 끈다
  return {
    ...window.__game,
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
  assert.deepEqual(saved(), { edits, pending: [], player: PLAYER, hotbar: 3, time: 0.4 });
});
