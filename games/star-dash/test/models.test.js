import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3 } from 'three';
import { rockGeometries, createShip } from '../src/models.js';
import { nebulaTexture, rockTextures, panelTextures, reflectionTexture } from '../src/textures.js';
import { LANE, DEPTH } from '../src/game.js';

test('소행성은 네모난 판정 칸을 앞에서 거의 채우고 벗어나지 않는다', () => {
  for (const geometry of rockGeometries()) {
    const p = geometry.attributes.position, reach = Array(8).fill(0); // 45°마다 뻗은 길이
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), k = Math.atan2(y, x) / (Math.PI / 4);
      assert.ok(Math.max(Math.abs(x), Math.abs(y)) <= LANE / 2 && Math.abs(p.getZ(i)) <= 1.5);
      if (Math.abs(k - Math.round(k)) < 0.15) reach[(Math.round(k) + 8) % 8] = Math.max(reach[(Math.round(k) + 8) % 8], Math.hypot(x, y));
    }
    reach.forEach((r, k) => {
      if (k % 2) assert.ok(r / Math.SQRT2 >= 1.55, `모서리가 비어 보이지 않는 곳에 부딪힌다: ${r / Math.SQRT2}`);
      else assert.ok(r >= 1.7, `옆 소행성과의 틈이 지나갈 수 있어 보인다: ${r}`);
    });
  }
});

test('소행성의 꼭짓점마다 길이가 1인 법선이 있다: 없으면 빛을 받지 못한다', () => {
  for (const { attributes: { position, normal } } of rockGeometries()) {
    assert.equal(normal?.count, position.count);
    for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-3);
  }
});

test('배는 화면이 보장하는 폭(중심에서 1)을 넘지 않고, 분사가 near에 잘리지 않는다', () => {
  const box = new Box3().setFromObject(createShip(null, null).ship, true);
  assert.ok(box.max.x <= 1 && box.min.x >= -1 && box.max.y <= 0.7);
  assert.ok(box.max.z * 1.18 <= 3.5 && box.min.z >= -DEPTH);
});

test('하늘 가운데는 검다: 멀리서 안개에 잠겨 오는 소행성이 튀어 보이지 않는다', () => {
  const { data, width } = nebulaTexture(128).image;
  let sum = 0;
  for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4, light = data[i] + data[i + 1] + data[i + 2];
    if (Math.hypot(x / width * 2 - 1, y / width * 2 - 1) < 0.12) assert.equal(light, 0);
    sum += light;
  }
  assert.ok(sum > 0);
});

test('노멀맵의 법선은 길이가 1이다', () => {
  for (const { normalMap } of [rockTextures(128), panelTextures(128)]) {
    const { data } = normalMap.image;
    for (let i = 0; i < data.length; i += 4) {
      const length = Math.hypot(data[i] - 128, data[i + 1] - 128, data[i + 2] - 128) / 127;
      assert.ok(Math.abs(length - 1) < 0.02, `${length}`);
    }
  }
});

test('배에 비치는 하늘은 매끄럽다: 255를 넘은 값이 0으로 돌아가 색이 뒤집히지 않는다', () => {
  const { data, width } = reflectionTexture().image;
  for (let i = width * 4; i < data.length; i++) {
    assert.ok(Math.abs(data[i] - data[i - width * 4]) < 100, `${data[i - width * 4]} 다음이 ${data[i]}`);
  }
});
