import './dom-stub.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as THREE from 'three';

const { World } = await import('../src/world.js');
const { BLOCK } = await import('../src/blocks.js');
const { loadSave, writeSave } = await import('../src/storage.js');

const newWorld = () => new World(new THREE.Scene());

test('기본 시드의 지형은 바뀌지 않는다 (기존 세이브는 수정 좌표만 저장한다)', () => {
  const world = newWorld();
  const hash = createHash('sha1');
  for (const [cx, cz] of [[0, 0], [-3, 5], [7, -9], [40, 40]]) hash.update(world.genChunkData(cx, cz));
  assert.equal(hash.digest('hex'), '2e9882e2a855c908262edc0989ed6666285f7bcf');
});

test('시드가 다르면 지형이 다르다', () => {
  const other = new World(new THREE.Scene(), 1);
  assert.notDeepEqual(other.genChunkData(3, 3), newWorld().genChunkData(3, 3));
});

test('기존 형식의 세이브를 그대로 읽고 그대로 저장한다', () => {
  const raw = '{"edits":{"0,0":{"1,40,2":8},"-1,2":{"15,30,0":0}},' +
    '"player":{"x":8.5,"y":35.001,"z":8.5,"yaw":0.5,"pitch":-0.2},"hotbar":3,"time":0.4}';
  const store = new Map([['webcraft-save-v1', raw]]);
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };

  const save = loadSave();
  const world = newWorld();
  world.loadEdits(save.edits);
  world.ensureData(0, 0);
  world.ensureData(-1, 2);
  assert.equal(world.getBlock(1, 40, 2), 8);
  assert.equal(world.getBlock(-1, 30, 32), BLOCK.AIR);

  writeSave({ ...save, edits: world.exportEdits() });
  assert.deepEqual([...store], [['webcraft-save-v1', raw]]);
});

test('서버가 되돌려 준 내 수정은 세이브에 남는다', () => {
  const world = newWorld();
  world.setBlock(1, 40, 2, BLOCK.BRICK);
  world.setBlock(1, 40, 2, BLOCK.BRICK, true);
  assert.deepEqual(world.exportEdits(), { '0,0': { '1,40,2': BLOCK.BRICK } });
});

test('남이 내 블록을 바꾸면 세이브를 갱신해야 한다', () => {
  const world = newWorld();
  world.setBlock(1, 40, 2, BLOCK.BRICK);
  world.editsChanged = false;
  world.setBlock(5, 40, 5, BLOCK.DIRT, true); // 나와 무관한 수정
  assert.equal(world.editsChanged, false);
  world.setBlock(1, 40, 2, BLOCK.AIR, true);
  assert.equal(world.editsChanged, true);
  assert.deepEqual(world.exportEdits(), { '0,0': {} });
});
