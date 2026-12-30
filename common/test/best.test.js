import test from 'node:test';
import assert from 'node:assert/strict';
import { readBest, saveBest } from '../best.js';

const KEY = 'x-best-v1';
function storage(value) {
  const store = new Map(value === undefined ? [] : [[KEY, value]]);
  const api = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => api });
  return { store, api };
}

test('더 좋은 기록만 저장하고, 다른 탭의 기록을 덮어쓰지 않는다', () => {
  const { store } = storage();
  assert.equal(readBest(KEY), 0);
  assert.equal(saveBest(KEY, 100), 100);
  store.set(KEY, '500');
  assert.equal(saveBest(KEY, 300), 500);
  assert.equal(store.get(KEY), '500');
});

test('작을수록 좋은 기록: 0은 기록 없음이지 가장 좋은 기록이 아니다', () => {
  const { store } = storage();
  assert.equal(saveBest(KEY, 90, true), 90);
  assert.equal(saveBest(KEY, 120, true), 90);
  assert.equal(saveBest(KEY, 0, true), 90);
  assert.equal(saveBest(KEY, 80, true), 80);
  assert.equal(store.get(KEY), '80');
});

test('깨진 값은 기록 없음으로 본다. 정수가 아닌 값은 저장하지 않는다', () => {
  for (const bad of ['abc', '', 'NaN', 'Infinity', '1e300', '-5', '1.5', '{}']) {
    storage(bad);
    assert.equal(readBest(KEY), 0, bad);
    assert.equal(saveBest(KEY, 10, true), 10);
  }
  const { store } = storage();
  for (const bad of [0, -1, 1.5, NaN, Infinity]) assert.equal(saveBest(KEY, bad), 0);
  assert.equal(store.size, 0);
});

test('저장소가 막히거나 가득 차도 던지지 않는다', () => {
  const { api } = storage('50');
  api.setItem = () => { throw new Error('QuotaExceededError'); };
  assert.equal(saveBest(KEY, 70), 70);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
  assert.equal(readBest(KEY), 0);
  assert.equal(saveBest(KEY, 70), 70);
});
