import test from 'node:test';
import assert from 'node:assert/strict';
import { DEPTHS, newGame, flips, moves, count, play, best } from '../src/game.js';
import { seeded } from '../../../common/random.js';
import { openPage } from '../../../common/test/dom.js';

// X 사람, O 컴퓨터. 모자란 줄은 빈칸
const board = (...rows) => Array.from({ length: 64 }, (_, i) => ({ X: 1, O: -1 }[rows[i >> 3]?.[i % 8]] ?? 0));
const sorted = (list) => [...list].sort((a, b) => a - b);

test('처음 둘 수 있는 곳은 네 곳', () => {
  assert.deepEqual(moves(newGame().cells, 1), [19, 26, 37, 44]);
});

test('여덟 방향을 모두 뒤집는다', () => {
  const cells = board('X..X..X.', '.O.O.O..', '..OOO...', 'XOO.OOOX', '..OOO...', '.O.O.O..', 'X..O..X.', '...X....');
  const game = { ...newGame(), cells };
  assert.equal(flips(cells, 27, 1).length, count(cells, -1));
  assert.ok(play(game, 27));
  assert.equal(count(game.cells, -1), 0);
  assert.ok(game.over, '흰 돌이 없으면 꽉 차기 전에도 끝난다');
});

test('가장자리에 닿은 줄은 뒤집지 않는다', () => {
  assert.deepEqual(flips(board('.....XOO', 'X.......'), 4, 1), []);
  assert.deepEqual(flips(board('....XOO.', 'X.......'), 7, 1), [6, 5]);
  assert.deepEqual(flips(board('.....OO.', '.....X..'), 4, 1), [], '줄 끝에서 다음 줄로 이어지지 않는다');
  assert.deepEqual(flips(board('.....OOO', 'X.......'), 4, 1), []);
});

test('새로 뒤집힌 돌이 만드는 줄은 뒤집지 않는다', () => {
  // 0에 두면 1이 뒤집힌다. 1과 25 사이의 9, 17은 그대로다
  const game = { ...newGame(), cells: board('.OX.....', '.O......', '.O......', '.X......') };
  assert.ok(play(game, 0));
  assert.deepEqual(game.flipped, [1]);
  assert.equal(game.cells[9], -1);
  assert.equal(game.cells[17], -1);
});

test('둘 수 없는 곳은 거절하고 판이 그대로다', () => {
  const game = newGame(), before = structuredClone(game);
  for (const at of [0, 27, 18]) assert.equal(play(game, at), false);
  assert.deepEqual(game, before);
});

test('한쪽만 둘 곳이 없으면 넘기고, 둘 다 없으면 끝난다', () => {
  const game = { ...newGame(), cells: board('......OX', '........', '......OX') };
  assert.ok(play(game, 5));
  assert.deepEqual([game.passed, game.turn, game.over], [true, 1, false], '흰 돌은 둘 곳이 없다');
  assert.ok(play(game, 21));
  assert.deepEqual([game.passed, game.over], [false, true]);
  assert.equal(play(game, 40), false);
});

test('best는 둘 수 있는 곳을 고르고, 구석을 얻고, 둘 곳이 없으면 -1', () => {
  const random = seeded(3);
  for (const depth of Object.values(DEPTHS)) {
    assert.ok(moves(newGame().cells, 1).includes(best(newGame().cells, 1, depth, random)));
    assert.equal(best(board('.XO.....', '........', '...XO...', '..XXX...', '..OX....'), -1, depth, random), 0);
    assert.equal(best(board('XX'), -1, depth, random), -1);
  }
});

test('무작위 대국 50판이 64수 안에 끝나고 돌 수가 맞다', () => {
  const random = seeded(1);
  for (let n = 0; n < 50; n++) {
    const game = newGame();
    let turns = 0;
    while (!game.over) {
      const list = moves(game.cells, game.turn);
      assert.ok(play(game, list[Math.floor(random() * list.length)]));
      assert.ok(++turns <= 64);
      assert.equal(count(game.cells, 1) + count(game.cells, -1), 4 + turns);
    }
    assert.deepEqual([...moves(game.cells, 1), ...moves(game.cells, -1)], []);
  }
});

test('어려움이 무작위 상대를 이긴다', () => {
  const random = seeded(5);
  for (let n = 0; n < 4; n++) {
    const game = newGame();
    while (!game.over) {
      const list = moves(game.cells, game.turn);
      play(game, game.turn === 1 ? list[Math.floor(random() * list.length)] : best(game.cells, -1, DEPTHS.hard, random));
    }
    assert.ok(count(game.cells, -1) > count(game.cells, 1));
  }
});

// ── 화면 ──
const stones = (page) => page.$('board').querySelectorAll('.stone').filter((s) => !s.hidden).length;
test('메뉴를 연 동안 컴퓨터가 두지 않고, 이어 하면 한 번만 둔다', async () => {
  const page = await openPage(new URL('../', import.meta.url));
  try {
    page.press('Enter');
    page.run(0.5);
    page.tap(page.$('board').children[19]);
    assert.equal(stones(page), 5);
    page.run(0.1);
    page.press('Escape');
    page.run(2);
    assert.equal(stones(page), 5);
    page.press('Escape');
    page.press('Escape');
    page.press('Escape');
    page.run(2);
    assert.equal(stones(page), 6);
  } finally { page.close(); }
});

test('이기면 연승이 오르고, 두던 판을 버리면 0이 된다', async () => {
  const page = await openPage(new URL('../', import.meta.url));
  const { $ } = page;
  const streak = () => Number($('hud').textContent.match(/(\d+)연승/)[1]);
  const random = seeded(2);
  let expected = 0, won = 0;
  try {
    page.press('Enter');
    for (let n = 0; n < 40 && !won; n++) {
      while (!page.menuOpen()) {
        const at = $('board').children.findIndex((b) => b.classList.contains('can'));
        // 화면의 돌로 판을 읽어 사람 쪽도 규칙의 best로 둔다
        if (at >= 0) {
          const cells = $('board').children.map((b) => (b.firstElementChild.hidden ? 0 : b.firstElementChild.classList.contains('white') ? -1 : 1));
          page.tap($('board').children[best(cells, 1, 3, random)]);
        }
        page.run(0.5, 20);
      }
      const title = $('title').textContent;
      if (title === '이겼어요') { expected++; won++; }
      if (title === '졌어요') expected = 0;
      assert.equal(streak(), expected);
      page.run(0.6);
      page.tap($('start'));
      assert.equal(streak(), expected, '끝난 판 뒤의 새 판은 연승을 지킨다');
    }
    assert.ok(won, '한 번은 이긴다');
    assert.equal(page.store.get('flip-stones-easy-best-v1'), '1');
    page.tap($('board').children[19]);
    page.tap($('pause'));
    page.tap($('restart'));
    assert.equal(streak(), 0);
  } finally { page.close(); }
});
