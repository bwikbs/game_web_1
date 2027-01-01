import test from 'node:test';
import assert from 'node:assert/strict';
import { SIZES, rotate, links, neighbor, makeTree, newGame, maskAt, water, turn, update, record } from '../src/game.js';
import { seeded } from '../../../common/random.js';
import { openPage } from '../../../common/test/dom.js';

test('돌리기: 위 → 오른쪽 → 아래 → 왼쪽. 거꾸로도, 네 번도 맞다', () => {
  assert.deepEqual([0, 1, 2, 3, 4, -1, -5].map((k) => rotate(1, k)), [1, 2, 4, 8, 1, 8, 8]);
  assert.equal(rotate(5, 1), 10);
  assert.equal(rotate(5, 2), 5, '곧은 관은 두 모양뿐이다');
  assert.equal(rotate(7, 1), 14);
});

test('이웃: 줄 끝에서 반대편으로 넘어가지 않는다', () => {
  assert.deepEqual([0, 1, 2, 3].map((d) => neighbor(5, 0, d)), [-1, 1, 5, -1]);
  assert.deepEqual([0, 1, 2, 3].map((d) => neighbor(5, 9, d)), [4, -1, 14, 8]);
  assert.deepEqual([0, 1, 2, 3].map((d) => neighbor(5, 24, d)), [19, -1, -1, 23]);
});

for (const size of SIZES) {
  test(`${size}×${size}: 나무가 모든 칸을 잇고, 섞은 판은 아직 안 풀렸고, 답대로 돌리면 끝난다`, () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { masks, spring, tries } = makeTree(size, seeded(seed)), game = newGame(size, seeded(seed));
      assert.ok(tries <= 5);
      assert.equal(spring, (size * size - 1) / 2);
      // 이어진 쌍을 묶어 가며 센다: 고리가 없고 하나로 이어진다
      const group = masks.map((_, i) => i), root = (i) => (group[i] === i ? i : root(group[i]));
      let joints = 0;
      masks.forEach((mask, i) => {
        assert.ok(links(mask).length >= 1 && links(mask).length <= 3);
        for (const d of links(mask)) {
          const to = neighbor(size, i, d);
          assert.ok(to >= 0 && links(masks[to]).includes((d + 2) % 4), '맞은편도 열려 있다');
          if (to < i) continue;
          assert.notEqual(root(i), root(to), '고리가 없다');
          group[root(i)] = root(to);
          joints++;
        }
      });
      assert.equal(joints, masks.length - 1);

      assert.ok(!game.over && water(game).size < masks.length);
      masks.forEach((mask, i) => { while (!game.over && maskAt(game, i) !== mask) turn(game, i); });
      assert.ok(game.over);
    }
  });
}

test('한쪽만 열려 있으면 물이 건너가지 않는다', () => {
  const game = { size: 3, spring: 4, shapes: [1, 1, 1, 1, 2, 2, 1, 1, 1], turns: Array(9).fill(0), time: 0, over: false };
  assert.deepEqual([...water(game)], [[4, 0]]);
  turn(game, 5, -2); // 오른쪽 → 왼쪽
  assert.deepEqual([...water(game)], [[4, 0], [5, 1]]);
});

test('누적 회전은 되감기지 않고, 끝난 뒤에는 돌지도 시간이 흐르지도 않는다', () => {
  const game = newGame(5, seeded(8)), { masks } = makeTree(5, seeded(8)), from = game.turns[0];
  for (let k = 0; k < 8; k++) turn(game, 0);
  assert.equal(game.turns[0], from + 8);
  update(game, 1);
  masks.forEach((mask, i) => { while (!game.over && maskAt(game, i) !== mask) turn(game, i, -1); });
  update(game, 1);
  assert.equal(record(game), 10);
  const turns = game.turns.slice();
  assert.equal(turn(game, 3), false);
  assert.deepEqual(game.turns, turns);
});

test('화면: 누르기, Enter, X로 돌려 모두 이으면 끝나고 저장된다', async () => {
  const random = Math.random, store = new Map();
  Math.random = seeded(4);
  const page = await openPage(new URL('../', import.meta.url), { store });
  try {
    const { $, run, tap, press } = page, board = $('board'), cells = () => board.querySelectorAll('.cell');
    Math.random = seeded(31);
    const { masks } = makeTree(5, seeded(31)), game = newGame(5, seeded(31));
    tap($('start'));
    const angle = (i) => Number(cells()[i].children[0].style.transform.match(/-?\d+/)[0]);
    assert.deepEqual(cells().map((_, i) => angle(i)), game.turns.map((t) => t * 90));

    const from = angle(12);
    press('Enter');
    press('Space');
    press('KeyX');
    press('KeyX');
    press('KeyX');
    assert.equal(angle(12), from - 90, '가운데 샘에서 시작하고 X는 반대로 돈다');
    for (let k = 0; k < 5; k++) press('Enter');
    assert.equal(angle(12), from + 360, '한 바퀴를 돌아도 되감지 않는다');

    masks.forEach((mask, i) => { for (; !game.over && maskAt(game, i) !== mask; turn(game, i)) tap(cells()[i]); });
    assert.ok(board.classList.contains('won'));
    assert.equal(cells().filter((c) => c.classList.contains('wet')).length, 25);
    assert.ok(Number(store.get('turn-pipes-5-best-v1')) > 0);
    press('Escape');
    press('Escape');
    run(2);
    assert.equal($('title').textContent, '꽃이 모두 피었어요');
  } finally {
    Math.random = random;
    page.close();
  }
});
