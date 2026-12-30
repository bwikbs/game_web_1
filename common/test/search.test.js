import test from 'node:test';
import assert from 'node:assert/strict';
import { search } from '../search.js';

test('첫 수를 얻기 전에 시간이 다 돼도 둘 수를 돌려주고, 판을 되돌려 놓는다', () => {
  // 수가 하나뿐이고 잡는 수가 2000번 이어진다
  const s = { left: 2000 };
  const rules = {
    generate: () => (s.left ? [1] : []), make: () => { s.left--; return true; }, unmake: () => { s.left++; },
    evaluate: () => (s.left % 2 ? 0 : -1), order: () => 1000, checked: () => false, verdict: () => null, key: () => s.left,
  };
  let clock = 0;
  const { move, nodes } = search(rules, s, { ms: 0, now: () => clock++ });
  assert.ok(nodes >= 1024, '시계를 볼 만큼 읽었다');
  assert.equal(move, 1);
  assert.equal(s.left, 2000);
});
