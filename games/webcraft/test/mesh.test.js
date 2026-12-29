import './dom-stub.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const { World } = await import('../src/world.js');
const { BLOCK } = await import('../src/blocks.js');

const colors = (world, k) => [...world.meshes.get(k).solid.geometry.attributes.color.array];

test('메시의 AO는 이웃 청크의 로드 순서와 무관하다', () => {
  for (const [cx, cz] of [[0, 0], [3, 0], [-4, 2], [6, -5]]) {
    const alone = new World(new THREE.Scene());
    alone.buildChunkMesh(cx, cz);
    const full = new World(new THREE.Scene());
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) full.ensureData(cx + dx, cz + dz);
    full.buildChunkMesh(cx, cz);
    assert.deepEqual(colors(alone, `${cx},${cz}`), colors(full, `${cx},${cz}`));
  }
});

test('수정하면 1칸 안에서 맞닿은 청크만 다시 메싱한다', () => {
  const world = new World(new THREE.Scene());
  world.ensureData(0, 0);
  world.setBlock(0, 40, 15, BLOCK.BRICK); // 모서리
  assert.deepEqual([...world.dirty].sort(), ['-1,0', '-1,1', '0,0', '0,1']);
  world.dirty.clear();
  world.setBlock(8, 40, 8, BLOCK.BRICK); // 안쪽
  assert.deepEqual([...world.dirty], ['0,0']);
});
