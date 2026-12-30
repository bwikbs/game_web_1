import test from 'node:test';
import assert from 'node:assert/strict';
import { N, newGame, lineAt, play, threat, candidates, best } from '../src/game.js';
import { seeded } from '../../../common/random.js';
import { openPage } from '../../../common/test/dom.js';

const at = (x, y) => y * N + x;
// 그림을 (4, 4)부터 놓는다. X 사람, O 컴퓨터
const board = (...rows) => {
  const cells = Array(N * N).fill(0);
  rows.forEach((row, y) => [...row].forEach((c, x) => { cells[at(x + 4, y + 4)] = { X: 1, O: -1 }[c] ?? 0; }));
  return cells;
};
const spot = (x, y) => at(x + 4, y + 4);
const put = (...list) => { const cells = Array(N * N).fill(0); for (const i of list) cells[i] = 1; return cells; };

test('네 축에서 다섯이면 이기고 넷은 아니다', () => {
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    const line = [0, 1, 2, 3, 4].map((k) => at(5 + dx * k, 7 + dy * k));
    assert.deepEqual([...lineAt(put(...line), line[2])].sort((a, b) => a - b), [...line].sort((a, b) => a - b));
    assert.deepEqual(lineAt(put(...line.slice(1)), line[2]), []);
  }
});

test('여섯도 이기고, 가운데를 메워 다섯이 된다', () => {
  assert.equal(lineAt(put(1, 2, 3, 4, 5, 6), 3).length, 6);
  const game = { ...newGame(), cells: board('XX.XX') };
  assert.ok(play(game, spot(2, 0)));
  assert.deepEqual([game.over, game.winner, game.line.length], [true, 1, 5]);
  assert.equal(play(game, 0), false, '끝난 판에는 못 둔다');
});

test('줄 끝에서 다음 줄로 이어지지 않는다', () => {
  assert.deepEqual(lineAt(put(at(12, 3), at(13, 3), at(14, 3), at(0, 4), at(1, 4)), at(14, 3)), []);
  assert.ok(threat(put(at(12, 3), at(13, 3), at(0, 4), at(1, 4)), at(14, 3), 1) < 100000);
});

test('판이 차면 무승부', () => {
  const cells = Array.from({ length: N * N }, (_, i) => ((i % N + 2 * ((i / N) | 0)) % 4 < 2 ? 1 : -1));
  const side = cells[224];
  cells[224] = 0;
  const game = { ...newGame(), cells, count: 224, turn: side };
  assert.equal(best(cells, side), 224, '한 칸만 남으면 그 칸');
  assert.ok(play(game, 224));
  assert.deepEqual([game.over, game.winner, game.line], [true, 0, []]);
});

test('둔 자리에 다시 못 두고 차례가 바뀐다', () => {
  const game = newGame();
  assert.ok(play(game, 112));
  assert.equal(play(game, 112), false);
  assert.deepEqual([game.turn, game.count], [-1, 1]);
});

test('빈 판에서는 가운데', () => assert.equal(best(newGame().cells, 1), 112));

test('컴퓨터: 이기기 > 다섯 막기 > 열린 넷 만들기 > 열린 셋 막기', () => {
  const random = seeded(1);
  assert.ok([spot(0, 0), spot(5, 0)].includes(best(board('.OOOO.', '......', '.XXXX.'), -1, random)), '이기기');
  assert.equal(best(board('OXXXX.', '......', '.OOO..'), -1, random), spot(5, 0), '다섯 막기');
  assert.equal(best(board('XX.XX', '.....', 'OOO..'), -1, random), spot(2, 0), '띈 넷 막기');
  assert.ok([spot(0, 0), spot(4, 0)].includes(best(board('.OOO.', '.....', '.XXX.'), -1, random)), '열린 넷 만들기');
  assert.ok([spot(0, 0), spot(4, 0)].includes(best(board('.XXX.', '.....', '.OO..'), -1, random)), '열린 셋 막기');
  const split = board('.XX.X.', '......', '.OO...');
  split[best(split, -1, random)] = -1;
  assert.ok(candidates(split).every((i) => threat(split, i, 1) < 10000), '띈 셋을 막으면 상대의 이기는 수가 없다');
});

test('컴퓨터: 넷을 거듭 만들어 이긴다', () => {
  const cells = board('....X...', 'XOOO....', '....O...', '....O...', '.....OO.');
  for (let n = 0; ; n++) {
    assert.ok(n < 10, '끊기지 않고 이긴다');
    const move = best(cells, -1, seeded(n));
    cells[move] = -1;
    if (lineAt(cells, move).length) break;
    const block = candidates(cells).find((i) => threat(cells, i, -1) >= 100000);
    assert.ok(block !== undefined, '매번 넷이다');
    cells[block] = 1;
  }
});

test('컴퓨터가 무작위 상대를 이긴다', () => {
  const random = seeded(4);
  for (let n = 0; n < 5; n++) {
    const game = newGame();
    while (!game.over) {
      const free = [...game.cells.keys()].filter((i) => !game.cells[i]);
      assert.ok(play(game, game.turn === 1 ? free[Math.floor(random() * free.length)] : best(game.cells, -1, random)));
    }
    assert.equal(game.winner, -1);
  }
});

// ── 화면 ──
test('작은 칸은 두 번 눌러 두고, 키보드는 바로 둔다', async () => {
  const page = await openPage(new URL('../', import.meta.url));
  const { $ } = page, cells = $('board').children;
  const placed = () => cells.filter((c) => !c.firstElementChild.hidden && !c.firstElementChild.classList.contains('ghost')).length;
  for (const c of cells) c.getBoundingClientRect = () => ({ width: 23 });
  try {
    page.press('Enter');
    page.run(0.5);
    page.tap(cells[100]);
    page.tap(cells[101]);
    assert.equal(placed(), 0);
    assert.match($('hud').textContent, /한 번 더 누르면/);
    page.tap(cells[101]);
    assert.equal(placed(), 1);
    page.run(0.1);
    page.press('Escape');
    page.run(1);
    assert.equal(placed(), 1, '멈춘 동안 컴퓨터가 두지 않는다');
    page.press('Escape');
    page.run(1);
    assert.equal(placed(), 2);
    const free = cells.findIndex((c) => c.firstElementChild.hidden);
    cells[free].focus();
    page.press('Enter');
    assert.equal(placed(), 3);
  } finally { page.close(); }
});
