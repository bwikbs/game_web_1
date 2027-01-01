import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESSES, around, fewest, makeLights, newGame, press, remaining, update, record } from '../src/game.js';
import { seeded } from '../../../common/random.js';
import { openPage } from '../../../common/test/dom.js';

const bits = (v) => { let n = 0; for (; v; v &= v - 1) n++; return n; };
const masks = (size) => Array.from({ length: size * size }, (_, i) => around(size, i).reduce((m, k) => m | 1 << k, 0));

// 소거로 구한 답 하나. 없으면 null (4×4, 5×5)
function answer(size, lit) {
  const rows = [];
  masks(size).forEach((v, i) => {
    let by = 1 << i;
    for (const [pivot, b] of rows) if (v & (pivot & -pivot)) { v ^= pivot; by ^= b; }
    if (v) rows.push([v, by]);
  });
  let left = lit.reduce((m, on, i) => m | on << i, 0), by = 0;
  for (const [pivot, b] of rows) if (left & (pivot & -pivot)) { left ^= pivot; by ^= b; }
  return left ? null : lit.flatMap((_, i) => (by >> i & 1 ? [i] : []));
}

test('함께 바뀌는 칸: 구석 3, 가장자리 4, 가운데 5. 줄 끝에서 넘어가지 않는다', () => {
  assert.deepEqual(around(4, 0), [0, 1, 4]);
  assert.deepEqual(around(4, 3).sort((a, b) => a - b), [2, 3, 7]);
  assert.deepEqual(around(4, 4).sort((a, b) => a - b), [0, 4, 5, 8]);
  assert.deepEqual(around(4, 5).sort((a, b) => a - b), [1, 4, 5, 6, 9]);
  assert.deepEqual(around(4, 15).sort((a, b) => a - b), [11, 14, 15]);
});

test('4×4: 모든 누름 65,536가지로 구한 최소 횟수와 같고, 끌 수 없는 판은 Infinity', () => {
  const press4 = masks(4), least = new Map();
  const lights = new Int32Array(1 << 16);
  for (let set = 0; set < 1 << 16; set++) {
    if (set) { const low = set & -set; lights[set] = lights[set ^ low] ^ press4[31 - Math.clz32(low)]; }
    least.set(lights[set], Math.min(least.get(lights[set]) ?? 99, bits(set)));
  }
  const random = seeded(1);
  let dead = 0;
  for (let k = 0; k < 500; k++) {
    const m = Math.floor(random() * (1 << 16)), lit = Array.from({ length: 16 }, (_, i) => Boolean(m >> i & 1)), want = least.get(m) ?? Infinity;
    assert.equal(fewest(4, lit), want);
    if (want === Infinity) dead++;
  }
  assert.ok(dead > 0);
  for (let seed = 1; seed <= 200; seed++) {
    const { lit } = makeLights(4, seeded(seed));
    assert.equal(least.get(lit.reduce((m, on, i) => m | on << i, 0)), PRESSES[4]);
  }
});

test('모든 크기에서 정한 횟수가 최소인 판이 곧 나온다', () => {
  for (const size of [4, 5, 6]) for (let seed = 1; seed <= 200; seed++) {
    const { lit, tries } = makeLights(size, seeded(seed));
    assert.equal(lit.length, size * size);
    assert.ok(tries <= 20);
    assert.equal(fewest(size, lit), PRESSES[size]);
    if (size < 6) assert.ok(answer(size, lit), '다른 방법으로도 풀린다');
  }
});

test('누르기: 두 번이면 제자리, 다 끄면 끝나고 더 바뀌지 않는다', () => {
  const game = newGame(5, seeded(6)), first = game.lit.slice(), list = answer(5, game.lit);
  press(game, 7);
  assert.equal(game.lit.filter((v, i) => v !== first[i]).length, 5);
  press(game, 7);
  assert.deepEqual(game.lit, first);
  update(game, 1);
  for (const i of list) press(game, i);
  assert.ok(game.over && remaining(game) === 0);
  assert.equal(game.presses, list.length + 2);
  assert.equal(press(game, 0), false);
  update(game, 1);
  assert.equal(record(game), 10);
});

test('화면: 누르기와 키보드로 모두 끄면 끝나고 저장된다', async () => {
  const random = Math.random, store = new Map();
  Math.random = seeded(4);
  const page = await openPage(new URL('../', import.meta.url), { store });
  try {
    const { $, run, tap, press } = page, board = $('board'), cells = () => board.querySelectorAll('.cell');
    tap($('start'));
    const lit = () => cells().map((c) => c.classList.contains('lit')), first = lit();
    press('ArrowRight');
    press('Space');
    assert.deepEqual(lit().flatMap((v, i) => (v !== first[i] ? [i] : [])), [0, 1, 2, 5]);
    press('Enter');
    assert.deepEqual(lit(), first);
    for (const i of answer(4, lit())) tap(cells()[i]);
    assert.ok(board.classList.contains('won'));
    assert.ok(Number(store.get('lantern-night-4-best-v1')) > 0);
    press('Escape');
    press('Escape');
    run(2);
    assert.equal($('title').textContent, '밤이 고요해졌어요');
    tap($('start'));
    assert.ok(!board.classList.contains('won'));
  } finally {
    Math.random = random;
    page.close();
  }
});
