import test from 'node:test';
import assert from 'node:assert/strict';
import { seeded } from '../../../common/random.js';
import { newGame, update, shift, rotate, hardDrop, ghost, groups, spots, COLS, ROWS } from '../src/game.js';

// 아래쪽 줄들을 글로 적는다. '.'은 빈칸
function board(...rows) {
  const cells = Array(COLS * ROWS).fill(0);
  rows.forEach((row, j) => [...row].forEach((c, x) => { if (c !== '.') cells[(ROWS - rows.length + j) * COLS + x] = Number(c); }));
  return cells;
}
const place = (cells, piece) => Object.assign(newGame(seeded(1)), { cells, piece: { x: 2, y: 5, turn: 0, colors: [1, 2], lock: 0, ...piece } });
// 지금 있는 방울부터 떨어뜨리고 다음 방울이 나올 때까지
function resolve(cells) {
  const game = Object.assign(newGame(seeded(1)), { cells, piece: null, phase: 'drop', wait: 0 });
  let chain = 0;
  for (let i = 0; i < 1000 && game.phase !== 'play'; i++) { update(game, 1 / 60, false); chain = Math.max(chain, game.chain); }
  return { game, chain };
}
const at = (game) => { const { x, y, turn } = game.piece; return [x, y, turn]; };

test('벽 옆에서 돌리면 한 칸 비킨다', () => {
  const right = place(board(), { x: COLS - 1 });
  assert.ok(rotate(right, 1));
  assert.deepEqual(at(right), [COLS - 2, 5, 1]);
  const left = place(board(), { x: 0 });
  assert.ok(rotate(left, -1));
  assert.deepEqual(at(left), [1, 5, 3]);
});

test('폭 1칸 틈에서는 위아래를 바꾼다', () => {
  const wall = Array(8).fill('11.111');
  const game = place(board(...wall), { y: 9 });
  assert.ok(rotate(game, 1));
  assert.deepEqual(at(game), [2, 8, 2]);
  assert.deepEqual(spots(game.piece).map((s) => s[1]), [8, 9], '차지하는 칸은 그대로다');
  assert.ok(rotate(game, 1));
  assert.deepEqual(at(game), [2, 9, 0]);
});

test('바닥에서 아래로 돌리면 한 칸 올라간다', () => {
  const game = place(board(), { y: ROWS - 1, turn: 1 });
  assert.ok(rotate(game, 1));
  assert.deepEqual(at(game), [2, ROWS - 2, 2]);
});

test('막히면 false이고 그대로다', () => {
  const cells = board('..3...', '......', '..3...'); // 위아래가 막힌 틈에 누워 있다
  const game = place(cells, { y: ROWS - 2, turn: 1 }), before = structuredClone(game.piece);
  assert.equal(rotate(game, 1), false);
  assert.deepEqual(game.piece, before);
  const edge = place(board(), { x: 0 });
  assert.equal(shift(edge, -1), false);
  assert.equal(edge.piece.x, 0);
});

test('높이가 다른 두 방울은 따로 떨어진다', () => {
  const game = place(board('..3...', '..4...'), { turn: 1 }); // 왼쪽 방울만 탑 위에 걸린다
  assert.deepEqual(ghost(game), [[2, ROWS - 3, 1], [3, ROWS - 1, 2]]);
  hardDrop(game);
  assert.equal(game.cells[(ROWS - 3) * COLS + 2], 1);
  assert.equal(game.cells[(ROWS - 1) * COLS + 3], 2);
  assert.deepEqual(game.falls, [{ x: 3, from: ROWS - 3, to: ROWS - 1 }]);
  assert.deepEqual(ghost(place(board(), {})), [[2, ROWS - 1, 1], [2, ROWS - 2, 2]], '세로로 서면 쌓인다');
});

test('ㄱ자와 ㄹ자는 터지고 대각선과 셋은 아니다', () => {
  assert.equal(groups(board('11....', '.1....', '.1....'))[0].length, 4);
  assert.equal(groups(board('11....', '.11...'))[0].length, 4);
  assert.deepEqual(groups(board('1.....', '.1....', '..1...', '...1..')), []);
  assert.deepEqual(groups(board('111...')), []);
  assert.deepEqual(groups(board('11....', '....11')), [], '줄 끝과 다음 줄은 이어지지 않는다');
  assert.deepEqual(groups(board('....11', '11....')), []);
});

test('두 묶음이 함께 터지면 한 연쇄다', () => {
  const { game, chain } = resolve(board('1....2', '1....2', '1....2', '1....2'));
  assert.equal(chain, 1);
  assert.equal(game.score, 80);
  assert.equal(game.popped, 8);
  assert.ok(game.cells.every((c) => !c));
});

test('다음 연쇄는 점수가 두 배다', () => {
  const { game, chain } = resolve(board('2.....', '1.....', '1.....', '1.....', '1222..'));
  assert.equal(chain, 2);
  assert.equal(game.score, 40 + 80);
  assert.equal(game.chain, 0, '새 방울이 나오면 처음부터 센다');
});

test('0번 줄의 방울은 터지지 않는다', () => {
  const column = [1, 1, 1, 1, 2, 3, 2, 3, 2, 3, 2, 3, 2]; // 넷이 이어졌지만 맨 위 하나는 화면 밖이다
  const { game, chain } = resolve(board(...column.map((c) => `${c}.....`)));
  assert.equal(chain, 0);
  assert.equal(game.cells[0], 1);
});

test('나올 자리가 막히면 끝난다', () => {
  const { game } = resolve(board(...Array.from({ length: 12 }, (_, i) => `..${2 + i % 2}...`)));
  assert.ok(game.over);
  assert.equal(game.piece, null);
  for (const act of [() => shift(game, 1), () => rotate(game, 1), () => hardDrop(game)]) assert.equal(act(), false);
  assert.deepEqual(ghost(game), []);
});

test('긴 dt를 넣어도 바닥을 뚫지 않고 곧 굳는다', () => {
  const game = newGame(seeded(3));
  for (let i = 0; i < 40 && game.phase === 'play'; i++) {
    update(game, 10, true);
    if (game.piece) for (const [, y] of spots(game.piece)) assert.ok(y < ROWS);
  }
  assert.equal(game.phase, 'drop');
  assert.equal(game.cells.filter(Boolean).length, 2);
});

test('무작위로 조작한 30판: 겹치거나 뜨지 않고 모두 끝난다', () => {
  for (let seed = 0; seed < 30; seed++) {
    const random = seeded(seed), game = newGame(random);
    let steps = 0;
    for (; !game.over && steps < 100000; steps++) {
      const r = random();
      if (r < 0.1) shift(game, 1);
      else if (r < 0.2) shift(game, -1);
      else if (r < 0.3) rotate(game, r < 0.25 ? 1 : -1);
      else if (r < 0.33) hardDrop(game);
      update(game, random() * 0.12, random() < 0.3);
      if (game.phase !== 'play' || game.over) continue;
      for (const [x, y] of spots(game.piece)) assert.ok(x >= 0 && x < COLS && y < ROWS && !(y >= 0 && game.cells[y * COLS + x]), '겹침');
      for (let i = 0; i < game.cells.length - COLS; i++) assert.ok(!game.cells[i] || game.cells[i + COLS], '뜬 방울');
      assert.deepEqual(groups(game.cells), []);
    }
    assert.ok(game.over, `시드 ${seed}`);
  }
});
