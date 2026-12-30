import test from 'node:test';
import assert from 'node:assert/strict';
import { fitDistance, noise, paint, wood } from '../stage3d.js';

test('fitDistance: 가로든 세로든 물체가 다 들어온다', () => {
  for (const aspect of [0.4, 1, 2.2]) {
    const d = fitDistance(40, aspect, 10, 6), half = d * Math.tan(20 * Math.PI / 180);
    assert.ok(half * 2 >= 6 - 1e-9 && half * 2 * aspect >= 10 - 1e-9);
  }
});

test('noise와 텍스처: 0~1이고 가장자리가 이어진다', () => {
  for (const stretch of [1, 8]) {
    const n = 64, f = noise(n, 8, 3, 5, stretch);
    let inside = 0, edge = 0;
    for (let i = 0; i < n; i++) {
      inside = Math.max(inside, Math.abs(f[i * n + 31] - f[i * n + 32]), Math.abs(f[31 * n + i] - f[32 * n + i]));
      edge = Math.max(edge, Math.abs(f[i * n] - f[i * n + n - 1]), Math.abs(f[i] - f[(n - 1) * n + i]));
    }
    assert.ok(f.every((v) => v >= 0 && v <= 1));
    assert.ok(edge < inside * 2 + 0.05, `${edge} ${inside}`);
  }
  assert.deepEqual([...paint(1, () => [300, -5, 7]).image.data], [255, 0, 7, 255]);
  const { map, bumpMap } = wood([200, 150, 90], [90, 50, 20], { size: 64, planks: 4 });
  assert.ok(map.isTexture && bumpMap.isTexture);
});
