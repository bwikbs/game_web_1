import './dom-stub.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const { World, CHUNK } = await import('../src/world.js');
const { Player } = await import('../src/player.js');
const { Net } = await import('../src/net.js');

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
  net.ws.onerror();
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
  net.ws.onerror();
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
