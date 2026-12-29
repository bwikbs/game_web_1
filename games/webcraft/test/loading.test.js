import './dom-stub.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const { World } = await import('../src/world.js');
const { BLOCK } = await import('../src/blocks.js');

const RADIUS = 5;
const WANTED = 89; // 반경 5 안의 청크 수

test('멀어진 청크 데이터는 해제되고, 돌아오면 수정 내역까지 복원된다', () => {
  const world = new World(new THREE.Scene());
  world.ensureData(0, 0);
  world.setBlock(1, 40, 2, BLOCK.BRICK);
  world.setBlock(3, 40, 2, BLOCK.GLASS, true);
  const before = world.chunks.get('0,0');
  for (let i = 0; i <= 40; i++) world.update(i * 16, 0, RADIUS);
  assert.ok(!world.hasData(0, 0));
  assert.ok(world.chunks.size < 260, `남은 청크 개`);

  while (!world.meshes.has('0,0')) world.update(0, 0, RADIUS);
  assert.equal(world.getBlock(1, 40, 2), BLOCK.BRICK);
  assert.equal(world.getBlock(3, 40, 2), BLOCK.GLASS);
  assert.deepEqual(world.chunks.get('0,0'), before);
});

test('시간 예산을 다 써도 발밑부터 프레임마다 한 단계씩 진행해 끝까지 로드한다', (t) => {
  let now = 0;
  t.mock.method(performance, 'now', () => (now += 1000)); // 잴 때마다 예산 초과
  const world = new World(new THREE.Scene());
  world.update(800, -800, RADIUS);
  assert.deepEqual([...world.chunks.keys()], ['50,-50']);
  for (let i = 0; world.meshes.size < WANTED; i++) {
    assert.ok(i < 400, '로드가 끝나지 않음');
    const before = world.chunks.size + world.meshes.size;
    world.update(800, -800, RADIUS);
    assert.equal(world.chunks.size + world.meshes.size, before + 1);
  }
  assert.equal([...world.meshes.keys()][0], '50,-50');
});

test('원격 수정이 밀려 있어도 내 모서리 수정은 이웃 청크까지 한 프레임에 갱신된다', () => {
  const world = new World(new THREE.Scene());
  while (world.meshes.size < WANTED) world.update(0, 0, RADIUS);
  for (let cx = -3; cx <= 3; cx++)
    for (let cz = -3; cz <= 3; cz++) world.setBlock(cx * 16 + 8, 40, cz * 16 + 8, BLOCK.DIRT, true);

  // 같은 프레임의 수정 두 번이 청크 8개를 건드린다
  const touched = ['0,0', '-1,0', '0,-1', '-1,-1', '1,1', '2,1', '1,2', '2,2'];
  const old = touched.map((k) => world.meshes.get(k));
  world.setBlock(0, 40, 0, BLOCK.BRICK);
  world.setBlock(31, 40, 31, BLOCK.BRICK);
  world.update(0, 0, RADIUS);
  touched.forEach((k, i) => assert.notEqual(world.meshes.get(k), old[i], k));

  // 밀린 원격 수정도 결국 모두 갱신된다
  for (let i = 0; i < 20; i++) world.update(0, 0, RADIUS);
  assert.equal(world.dirty.size, 0);
});
