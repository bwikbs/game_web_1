import './dom-stub.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const { World, CHUNK } = await import('../src/world.js');
const { Player } = await import('../src/player.js');
const { BLOCK } = await import('../src/blocks.js');

const GROUND = 20; // 평지 윗면 높이

// y < GROUND 가 모두 돌인 평지 위의 플레이어
function flat() {
  const world = new World(new THREE.Scene());
  for (let cx = -1; cx <= 1; cx++)
    for (let cz = -1; cz <= 1; cz++) {
      world.ensureData(cx, cz);
      world.chunks.get(world.key(cx, cz)).fill(0).fill(3, 0, GROUND * CHUNK * CHUNK);
    }
  return { world, player: new Player(new THREE.PerspectiveCamera(), world) };
}

test('어떤 프레임률과 높이에서 떨어져도 땅에 박히지 않는다', () => {
  const { player } = flat();
  for (const fps of [60, 30, 20])
    for (let h = 1; h < 44; h += 0.37) {
      player.pos.set(8.5, GROUND + h, 8.5);
      player.vel.set(0, 0, 0);
      for (let i = 0; i < fps * 4; i++) player.update(1 / fps);
      assert.ok(player.onGround && Math.abs(player.pos.y - GROUND) < 0.01,
        `fps ${fps}, 높이 ${h}: y=${player.pos.y}`);
    }
});

test('서 있는 동안에는 프레임이 아무리 짧아도 onGround가 유지된다 (착지음 반복 방지)', () => {
  const { world, player } = flat();
  for (const water of [false, true]) {
    if (water) world.setBlock(8, GROUND, 8, BLOCK.WATER);
    for (const fps of [20, 60, 77, 144, 165, 240, 360, Infinity]) { // Infinity: dt 0 (일시정지, 겹친 프레임)
      player.pos.set(8.5, GROUND + 0.5, 8.5);
      player.vel.set(0, 0, 0);
      for (let i = 0; i < 200; i++) player.update(1 / 60);
      for (let i = 0; i < 100; i++) {
        player.update(1 / fps);
        assert.ok(player.onGround, `물 ${water}, fps ${fps}, 프레임 ${i}`);
      }
    }
  }
});

test('점프하거나 발밑이 사라지면 바로 onGround가 꺼진다', () => {
  const { world, player } = flat();
  const stand = () => {
    player.pos.set(8.5, GROUND + 0.001, 8.5);
    player.vel.set(0, 0, 0);
    player.update(1 / 360);
    assert.ok(player.onGround);
  };
  player.enabled = true;
  stand();
  player.keys.add('Space');
  player.update(1 / 360);
  assert.ok(player.vel.y > 8 && !player.onGround);
  player.keys.clear();
  stand();
  world.setBlock(8, GROUND - 1, 8, BLOCK.AIR);
  player.update(1 / 360);
  assert.ok(!player.onGround);
  // 바닥에서 조금이라도 떠 있으면 미리 착지하지 않는다
  player.pos.set(9.5, GROUND + 0.01, 8.5);
  player.vel.set(0, 0, 0);
  player.update(0);
  assert.ok(!player.onGround);
});

test('unstick은 박힌 플레이어만 지면으로 올린다', () => {
  const { player } = flat();
  player.pos.set(8.5, GROUND - 2.999, 8.5);
  player.unstick();
  assert.ok(Math.abs(player.pos.y - GROUND) < 0.01);

  player.pos.set(8.5, GROUND + 5.3, 8.5); // 공중의 정상 위치는 그대로
  player.unstick();
  assert.equal(player.pos.y, GROUND + 5.3);
});

test('dt가 0이면 공중에서도 움직이지 않는다 (일시정지)', () => {
  const { player } = flat();
  player.pos.set(8.5, GROUND + 5, 8.5);
  player.vel.set(1, -3, 1);
  player.update(0);
  assert.deepEqual(player.pos.toArray(), [8.5, GROUND + 5, 8.5]);
  assert.deepEqual(player.vel.toArray(), [1, -3, 1]);
  assert.equal(player.camera.position.x, 8.5);
});

test('창이 포커스를 잃으면 눌린 키를 놓는다', () => {
  const { player } = flat();
  document.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyW' }));
  assert.ok(player.keys.has('KeyW'));
  window.dispatchEvent(new Event('blur'));
  assert.equal(player.keys.size, 0);
});
