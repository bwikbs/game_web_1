import './dom-stub.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const { World, CHUNK } = await import('../src/world.js');
const { Player } = await import('../src/player.js');
const { Net } = await import('../src/net.js');
const { BLOCK } = await import('../src/blocks.js');

const GROUND = 20; // 평지 윗면 높이
const BURIED = 15.001;

globalThis.location = { search: '', hostname: 'localhost' };

// 땅속에 저장된 플레이어로 접속을 시작한 상태
function connect(t, WebSocket = class {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.WebSocket = WebSocket;
  const scene = new THREE.Scene();
  const world = new World(scene);
  world.ensureData(0, 0);
  world.chunks.get(world.key(0, 0)).fill(0).fill(3, 0, GROUND * CHUNK * CHUNK);
  const player = new Player(new THREE.PerspectiveCamera(), world);
  player.pos.set(8.5, BURIED, 8.5);
  const net = new Net(scene, world, player);
  net.connect();
  return { world, player, net };
}

const init = (edits) => ({ data: JSON.stringify({ type: 'init', id: 1, edits, players: [] }) });
const onGround = (player) => Math.abs(player.pos.y - GROUND) < 0.01;

test('남이 판 굴 안의 플레이어는 init을 받은 뒤에도 제자리에 있다', (t) => {
  const { player, net } = connect(t);
  assert.equal(net.ready, false);
  assert.equal(player.pos.y, BURIED); // init 전에는 옮기지 않는다

  net.ws.onmessage(init({ '8,15,8': 0, '8,16,8': 0 }));
  assert.equal(net.ready, true);
  assert.equal(player.pos.y, BURIED);

  // 플레이 중 연결이 끊겨도 옮기지 않는다
  net.ws.onclose();
  t.mock.timers.tick(3000);
  assert.equal(player.pos.y, BURIED);
});

test('init을 받아도 박혀 있으면 지면으로 올린다', (t) => {
  const { player, net } = connect(t);
  net.ws.onmessage(init({}));
  assert.ok(onGround(player));
});

test('서버가 없으면 박힌 플레이어를 지면으로 올린다', (t) => {
  const { player, net } = connect(t);
  net.ws.onclose();
  assert.ok(net.ready && onGround(player));
});

test('서버가 응답하지 않아도 기다림이 끝나면 지면으로 올린다', (t) => {
  const { player, net } = connect(t);
  t.mock.timers.tick(3000);
  assert.ok(net.ready && onGround(player));
});

test('WebSocket을 만들 수 없어도 박힌 플레이어를 지면으로 올린다', (t) => {
  const { player, net } = connect(t, class { constructor() { throw new Error(); } });
  assert.ok(net.ready && onGround(player));
});

// ── 블록 동기화 ──────────────────────────────────────────

// 보낸 메시지를 모아 두는 소켓. 서버의 응답은 테스트가 원하는 순서로 넣는다
class FakeSocket {
  static all = [];
  static get last() { return FakeSocket.all.at(-1); }
  readyState = 1;
  sent = [];
  constructor(url) { this.url = url; FakeSocket.all.push(this); }
  close() { this.onclose(); }
  send(s) { this.sent.push(JSON.parse(s)); }
  receive(msg) { this.onmessage({ data: JSON.stringify(msg) }); }
}

function client() {
  globalThis.WebSocket = FakeSocket;
  const scene = new THREE.Scene();
  const world = new World(scene);
  world.ensureData(0, 0);
  const player = new Player(new THREE.PerspectiveCamera(), world);
  player.pos.y = 63;
  const net = new Net(scene, world, player);
  net.connect();
  return { world, player, net };
}

const welcome = (edits = {}, id = 1) => FakeSocket.last.receive({ type: 'init', id, edits, players: [] });

function place({ world, net }, x, y, z, b) {
  world.setBlock(x, y, z, b);
  net.sendBlock(x, y, z, b);
}

test('같은 좌표를 동시에 고쳐도 서버가 처리한 순서로 수렴한다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const c = client();
  welcome();
  const ws = FakeSocket.last;
  const at = { type: 'block', x: 1, y: 40, z: 1 };

  // 남(2)의 수정 다음에 내 수정이 처리된 경우 → 내 것이 남는다
  place(c, 1, 40, 1, BLOCK.BRICK);
  ws.receive({ ...at, id: 2, b: BLOCK.DIRT });
  ws.receive({ ...at, id: 1, b: BLOCK.BRICK });
  assert.equal(c.world.getBlock(1, 40, 1), BLOCK.BRICK);
  assert.deepEqual(c.world.exportEdits(), { '0,0': { '1,40,1': BLOCK.BRICK } });

  // 내 수정 다음에 남의 수정이 처리된 경우 → 남의 것이 남는다
  ws.receive({ ...at, id: 2, b: BLOCK.DIRT });
  assert.equal(c.world.getBlock(1, 40, 1), BLOCK.DIRT);
});

test('빠르게 놓고 캐도 늦은 응답 때문에 블록이 되살아나지 않는다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const c = client();
  welcome();
  const at = { type: 'block', id: 1, x: 1, y: 40, z: 1 };
  place(c, 1, 40, 1, BLOCK.BRICK);
  place(c, 1, 40, 1, BLOCK.AIR);
  FakeSocket.last.receive({ ...at, b: BLOCK.BRICK });
  assert.equal(c.world.getBlock(1, 40, 1), BLOCK.AIR);
  FakeSocket.last.receive({ ...at, b: BLOCK.AIR });
  assert.equal(c.net.pending.size, 0);
});

test('처음 접속하면 서버에 없는 내 수정만 올리고, 같은 좌표는 서버를 따른다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const c = client();
  place(c, -1, 40, 33, BLOCK.BRICK);
  place(c, 2, 40, 2, BLOCK.BRICK);
  place(c, 3, 40, 3, BLOCK.BRICK);
  welcome({ '2,40,2': BLOCK.DIRT, '3,40,3': BLOCK.BRICK });
  assert.deepEqual(FakeSocket.last.sent, [{ type: 'blocks', edits: { '-1,40,33': BLOCK.BRICK } }]);
  assert.equal(c.world.getBlock(2, 40, 2), BLOCK.DIRT);
  assert.deepEqual(c.world.exportEdits(),
    { '-1,2': { '15,40,1': BLOCK.BRICK }, '0,0': { '3,40,3': BLOCK.BRICK } });
});

test('응답 전에 끊긴 수정과 끊긴 동안의 수정은 재접속할 때 다시 보내 유지한다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const c = client();
  welcome({ '1,40,1': BLOCK.DIRT, '2,40,2': BLOCK.DIRT, '5,40,5': BLOCK.DIRT });
  place(c, 1, 40, 1, BLOCK.BRICK); // 응답을 받지 못함
  FakeSocket.last.onclose();
  place(c, 2, 40, 2, BLOCK.PLANK);
  place(c, 2, 40, 2, BLOCK.BRICK);
  c.player.pos.y = 15.5; // 플레이 중의 위치는 재접속이 건드리지 않는다
  t.mock.timers.tick(1000);
  welcome({ '1,40,1': BLOCK.DIRT, '2,40,2': BLOCK.DIRT, '5,40,5': BLOCK.SAND }, 7);

  const ws = FakeSocket.last;
  const at = { type: 'block', b: BLOCK.BRICK };
  assert.deepEqual(ws.sent, [{ ...at, x: 1, y: 40, z: 1 }, { ...at, x: 2, y: 40, z: 2 }]);
  assert.deepEqual(c.world.exportEdits(), { '0,0': { '1,40,1': BLOCK.BRICK, '2,40,2': BLOCK.BRICK } });
  assert.equal(c.world.getBlock(5, 40, 5), BLOCK.SAND);
  assert.equal(c.player.pos.y, 15.5);

  // 응답 하나면 대기가 풀리고, 그 뒤의 남의 수정은 적용된다
  ws.receive({ ...at, id: 7, x: 2, y: 40, z: 2 });
  ws.receive({ ...at, id: 8, x: 2, y: 40, z: 2, b: BLOCK.GLASS });
  assert.equal(c.world.getBlock(2, 40, 2), BLOCK.GLASS);
});

test('접속된 적이 없으면 재시도하지 않고, 있으면 간격을 늘려 다시 접속한다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  client();
  let count = FakeSocket.all.length;
  FakeSocket.last.onclose();
  t.mock.timers.tick(100000);
  assert.equal(FakeSocket.all.length, count);

  const c = client();
  welcome({ '5,40,5': BLOCK.DIRT });
  count = FakeSocket.all.length;
  FakeSocket.last.onclose();
  assert.ok(!c.net.connected && c.net.ready);
  t.mock.timers.tick(1000);
  assert.equal(FakeSocket.all.length, count + 1);
  FakeSocket.last.onclose();
  t.mock.timers.tick(1999);
  assert.equal(FakeSocket.all.length, count + 1);
  t.mock.timers.tick(1);
  assert.equal(FakeSocket.all.length, count + 2);

  // 서버가 재시작되어 사라진 원격 수정은 지형으로 되돌린다
  const terrain = new World(new THREE.Scene());
  terrain.ensureData(0, 0);
  welcome();
  assert.equal(c.world.getBlock(5, 40, 5), terrain.getBlock(5, 40, 5));
  assert.equal(c.net.connected, true);
});

test('페이지를 떠나면 예약된 재접속을 취소하고 다시 접속하지 않는다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const c = client();
  welcome();
  const count = FakeSocket.all.length;
  FakeSocket.last.onclose(); // 재접속이 예약된 상태
  c.net.close();
  t.mock.timers.tick(100000);
  assert.equal(FakeSocket.all.length, count);

  const d = client();
  welcome();
  d.net.close(); // 접속 중인 상태
  t.mock.timers.tick(100000);
  assert.equal(FakeSocket.all.length, count + 1);
});

test('https 페이지에서는 wss로 접속한다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => delete location.protocol);
  location.protocol = 'https:';
  client();
  assert.equal(FakeSocket.last.url, 'wss://localhost:8081?seed=20260712');
  location.protocol = 'http:';
  client();
  assert.equal(FakeSocket.last.url, 'ws://localhost:8081?seed=20260712');
});

test('시드가 다른 서버와는 수정을 주고받지 않고, 싱글로 확정한 뒤 재시도하지 않는다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const c = client();
  const ws = FakeSocket.last, count = FakeSocket.all.length;
  ws.close = () => (ws.closed = true); // 브라우저처럼 닫힘은 나중에 알린다
  let other = null;
  c.net.onOtherWorld = (seed) => (other = seed);
  place(c, 1, 40, 1, BLOCK.BRICK);
  assert.equal(c.net.ready, false);
  ws.receive({ type: 'init', id: 1, seed: 7, edits: { '2,40,2': BLOCK.DIRT }, players: [] });
  assert.equal(c.net.ready, true); // 닫힐 때까지 기다리지 않는다
  ws.onclose();
  t.mock.timers.tick(100000);

  assert.equal(other, 7);
  assert.ok(ws.closed && c.net.otherWorld && !c.net.connected);
  assert.deepEqual(ws.sent, []);
  assert.equal(c.world.netEdits.size, 0);
  assert.equal(FakeSocket.all.length, count);
});
