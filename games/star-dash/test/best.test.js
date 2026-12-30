import test from 'node:test';
import assert from 'node:assert/strict';
import { readBest, saveBest } from '../src/best.js';

const KEY = 'star-dash-best-v1';
function storage(value) {
  const store = new Map(value === undefined ? [] : [[KEY, value]]);
  const api = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => api });
  return { store, api };
}

test('더 큰 점수만 저장하고, 다른 탭의 기록을 덮어쓰지 않는다', () => {
  const { store } = storage();
  assert.equal(readBest(), 0);
  assert.equal(saveBest(100), 100);
  store.set(KEY, '500'); // 다른 탭
  assert.equal(saveBest(300), 500);
  assert.equal(store.get(KEY), '500');
  assert.equal(saveBest(501), 501);
  assert.equal(store.get(KEY), '501');
});

test('깨진 값은 기록 없음으로 보고 다음 점수로 고친다', () => {
  for (const bad of ['abc', '', 'NaN', 'Infinity', '1e300', '-5', '1.5', '{}']) {
    const { store } = storage(bad);
    assert.equal(readBest(), 0, bad);
    assert.equal(saveBest(10), 10);
    assert.equal(store.get(KEY), '10');
  }
});

test('저장소가 막히거나 가득 차도 점수를 돌려준다', () => {
  const { api } = storage('50');
  api.setItem = () => { throw new Error('QuotaExceededError'); };
  assert.equal(saveBest(70), 70);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
  assert.equal(readBest(), 0);
  assert.equal(saveBest(70), 70);
});
