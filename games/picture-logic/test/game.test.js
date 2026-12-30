import test from 'node:test';
import assert from 'node:assert/strict';
import { SIZES, clue, clues, solveLine, solve, makePuzzle, newGame, rowDone, columnDone, set, update, record } from '../src/game.js';
import { seeded } from '../../../common/random.js';
import { openPage } from '../../../common/test/dom.js';

test('단서: 빈 줄, 찬 줄, 띄운 줄. X는 비운 칸과 같다', () => {
  assert.deepEqual(clue([0, 0, 2, 0, 0]), [0]);
  assert.deepEqual(clue([1, 1, 1, 1, 1]), [5]);
  assert.deepEqual(clue([1, 1, 0, 1, 2]), [2, 1]);
  assert.deepEqual(clue([1, 2, 1, 0, 1]), [1, 1, 1]);
});

test('줄 풀이가 전수 조사와 같고, 모순이면 null이다', () => {
  const random = seeded(11), all = Array.from({ length: 256 }, (_, bits) => Array.from({ length: 8 }, (_, i) => (bits >> i) & 1 || 2));
  const brute = (line, runs) => {
    const fit = all.filter((a) => clue(a).join() === runs.join() && line.every((v, i) => !v || v === a[i]));
    return fit.length ? line.map((_, i) => (fit.every((a) => a[i] === fit[0][i]) ? fit[0][i] : 0)) : null;
  };
  let nulls = 0;
  for (let k = 0; k < 500; k++) {
    const answer = all[Math.floor(random() * 256)];
    const line = answer.map((v) => (random() < 0.4 ? v : 0));
    if (k % 3 === 0) line[Math.floor(random() * 8)] = 1 + Math.floor(random() * 2); // 때로 모순이 된다
    const want = brute(line, clue(answer));
    if (!want) nulls++;
    assert.deepEqual(solveLine(line, clue(answer)), want);
  }
  assert.ok(nulls > 0);
  assert.equal(solveLine([1, 0, 0], [0]), null);
  assert.equal(solveLine([2, 0, 0, 0, 0], [3, 1]), null);
});

test('만든 판은 언제나 줄 풀이로 풀리고 답이 단서와 맞는다', () => {
  for (const size of SIZES) {
    for (let seed = 0; seed < 50; seed++) {
      const puzzle = makePuzzle(size, seeded(seed)), answer = solve(puzzle);
      assert.ok(answer);
      assert.deepEqual(clues(answer, size), puzzle);
    }
  }
  assert.equal(solve({ rows: [[1], [1]], columns: [[1], [1]] }), null, '답이 둘이면 풀리지 않은 것으로 본다');
});

test('답을 채우면 끝나고, X 표시는 상관없고, 그 뒤로 바뀌지 않는다', () => {
  for (const size of SIZES) for (const marks of [false, true]) {
    const game = newGame(size, seeded(5)), answer = solve(game.puzzle);
    update(game, 1.5);
    if (marks) answer.forEach((v, i) => { if (v === 2) assert.ok(set(game, i, 2)); });
    const paint = answer.flatMap((v, i) => (v === 1 ? [i] : []));
    paint.forEach((i, k) => {
      assert.equal(game.over, false, `${k}`);
      assert.ok(set(game, i, 1));
      assert.equal(set(game, i, 1), false);
    });
    assert.ok(game.over);
    assert.ok(game.puzzle.rows.every((_, k) => rowDone(game, k) && columnDone(game, k)));
    assert.equal(set(game, 0, 0), false);
    update(game, 9);
    assert.equal(record(game), 15);
  }
});

test('저장된 답이 아니라 단서와 맞으면 끝난다', () => {
  for (const paint of [[0, 3], [1, 2]]) { // 답이 둘인 2×2
    const game = { size: 2, puzzle: { rows: [[1], [1]], columns: [[1], [1]] }, cells: [0, 0, 0, 0], time: 0, over: false };
    for (const i of paint) set(game, i, 1);
    assert.ok(game.over);
  }
});

test('화면: 누르기, 끌기, X, 키보드로 칠하고 다 풀면 끝난다', async () => {
  const store = new Map(), page = await openPage(new URL('../', import.meta.url), { store });
  try {
    const { $, run, tap, press, drag } = page, board = $('board');
    const unit = 400 / 7.2, spot = (x, y) => [(2.2 + x + 0.5) * unit, (2.2 + y + 0.5) * unit]; // 가짜 화면의 판은 400×400
    const cells = () => board.querySelectorAll('.cell');
    const look = () => cells().map((c) => (c.classList.contains('on') ? 1 : c.textContent === '✕' ? 2 : 0));
    const puzzle = () => {
      const lines = board.querySelectorAll('.clue').map((c) => c.children.map((n) => Number(n.textContent)));
      return { columns: lines.slice(0, 5), rows: lines.slice(5) };
    };
    // 두 줄을 끌어도 끝나지 않을 판이 나올 때까지 새로 시작한다
    tap($('start'));
    while (puzzle().rows[4][0] < 1) { press('Escape'); tap($('restart')); }

    drag(board, [[10, 10], spot(2, 2)]);
    assert.deepEqual(look(), Array(25).fill(0), '단서에서 시작한 끌기는 칠하지 않는다');
    tap($('tool'));
    drag(board, [spot(2, 0), spot(2, 0)]);
    tap($('tool'));
    drag(board, [spot(0, 0), spot(4, 0)]);
    assert.deepEqual(look().slice(0, 10), [1, 1, 2, 1, 1, 0, 0, 0, 0, 0], '사이의 칸도 칠하고 X는 건너뛴다');
    drag(board, [spot(4, 0), spot(0, 0)]);
    assert.deepEqual(look().slice(0, 5), [0, 0, 2, 0, 0], '칠한 칸에서 시작하면 칠한 것만 지운다');
    drag(board, [spot(2, 0), spot(2, 0)]);
    assert.equal(look()[2], 1, 'X를 누르면 칠한다');
    drag(board, [spot(2, 0), spot(2, 0)]);

    const edge = spot(0.45, 0); // 칸의 오른쪽 끝
    drag(board, [edge, spot(0.9, 0)]);
    assert.deepEqual(look().slice(0, 2), [1, 0], '반 칸 안의 떨림은 옆 칸을 칠하지 않는다');
    drag(board, [edge, spot(0.9, 0)]);
    drag(board, [edge, spot(1, 0)]);
    assert.deepEqual(look().slice(0, 2), [1, 1]);
    drag(board, [edge, spot(1, 0)]);
    assert.deepEqual(look().slice(0, 2), [0, 0]);

    tap(cells()[0], ...spot(0, 0));
    assert.equal(look()[0], 1, '뒤따르는 click이 다시 지우지 않는다');
    tap(cells()[0], ...spot(0, 0));
    press('KeyX');
    assert.equal(look()[0], 2);
    press('KeyX');
    press('Space');
    assert.equal(look()[0], 1);
    press('Enter');
    assert.equal(look()[0], 0);

    solve(puzzle()).forEach((v, i) => { if (v === 1) tap(cells()[i], ...spot(i % 5, Math.floor(i / 5))); });
    assert.ok(board.classList.contains('won'));
    assert.ok(Number(store.get('picture-logic-5-best-v1')) > 0);
    run(1.5);
    assert.equal($('title').textContent, '완성했어요');
    run(1);
    tap($('start'));
    assert.ok(!board.classList.contains('won'));
    assert.deepEqual(look(), Array(25).fill(0));
  } finally {
    page.close();
  }
});
