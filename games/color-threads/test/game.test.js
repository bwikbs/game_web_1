import test from 'node:test';
import assert from 'node:assert/strict';
import { COLORS, makePaths, newGame, grab, extend, follow, release, cancel, head, joined, blanks, trail, update, record } from '../src/game.js';
import { seeded } from '../../../common/random.js';
import { openPage } from '../../../common/test/dom.js';

const near = (size, a, b) => Math.abs(a % size - b % size) + Math.abs(Math.floor(a / size) - Math.floor(b / size)) === 1;
function board(size, pairs) { return { size, pairs, threads: pairs.map(() => []), held: null, time: 0, over: false }; }
function walk(game, [from, ...rest]) {
  assert.ok(grab(game, from));
  const moved = rest.map((to) => extend(game, to));
  release(game);
  return moved;
}

test('만든 답이 모든 칸을 한 번씩 지나고, 그대로 이으면 끝난다', () => {
  for (const size of [5, 6, 7]) for (let seed = 1; seed <= 200; seed++) {
    const paths = makePaths(size, seeded(seed)), game = newGame(size, seeded(seed));
    assert.equal(paths.length, COLORS[size]);
    assert.equal(new Set(paths.flat()).size, size * size);
    assert.equal(paths.flat().length, size * size);
    for (const p of paths) {
      assert.ok(p.length > 2 && !near(size, p[0], p.at(-1)));
      assert.ok(p.every((c, i) => !i || near(size, c, p[i - 1])));
      assert.ok(!game.over);
      walk(game, p);
    }
    assert.ok(game.over && blanks(game) === 0);
  }
});

//  0  1  2  3  4      가: 0 → 4,  나: 10 → 14
//  5  6  7  8  9
// 10 11 12 13 14
const plain = () => board(5, [[0, 4], [10, 14]]);

test('되돌아가면 줄고, 남의 단추와 대각선과 이미 이은 실은 막힌다', () => {
  const game = plain();
  assert.deepEqual(walk(game, [0, 1, 2, 1]), [true, true, true]);
  assert.deepEqual(game.threads[0], [0, 1]);
  assert.deepEqual(walk(game, [1, 7, 6, 5, 10]), [false, true, true, false]);
  assert.deepEqual(game.threads[0], [0, 1, 6, 5]);
  assert.deepEqual(walk(game, [1, 2, 3, 4, 9]), [true, true, true, false]);
  assert.ok(joined(game, 0) && !game.over, '빈칸이 남으면 끝이 아니다');
  assert.equal(blanks(game), 18);
  walk(game, [10, 11, 12, 13, 14]);
  assert.ok(joined(game, 1) && !game.over, '모두 이어도 빈칸이 남으면 끝이 아니다');
  assert.deepEqual(walk(game, [0, 1]), [true]);
  assert.deepEqual(game.threads[0], [0, 1], '처음 단추에서 끌면 새로 잇는다');
});

test('줄 끝에서 다음 줄로 이어지지 않는다', () => {
  const game = plain();
  grab(game, 4);
  assert.equal(extend(game, 5), false);
});

test('이은 실의 끝 단추: 되돌아가면 줄고, 딴 데로 끌면 그 단추에서 새로 시작한다', () => {
  const game = plain();
  walk(game, [0, 1, 2, 3, 4]);
  walk(game, [4, 3]);
  assert.deepEqual(game.threads[0], [0, 1, 2, 3]);
  walk(game, [3, 4]);
  walk(game, [4, 9]);
  assert.deepEqual(game.threads[0], [4, 9]);
});

test('누르기만 하면 아무것도 바뀌지 않는다', () => {
  const game = plain();
  walk(game, [0, 1, 2, 3, 4]);
  const before = structuredClone(game.threads);
  for (const i of [0, 2, 4]) { assert.ok(grab(game, i)); release(game); }
  assert.deepEqual(game.threads, before);
  assert.equal(grab(game, 20), false, '빈칸');
});

test('지나간 남의 실은 끊기고, 비켜나면 돌아오고, 취소하면 모두 돌아온다', () => {
  const game = plain();
  walk(game, [10, 11, 12, 13, 14]);
  grab(game, 0);
  for (const i of [1, 2, 7, 12]) extend(game, i);
  assert.deepEqual(game.threads[1], [10, 11]);
  extend(game, 7);
  assert.deepEqual(game.threads[1], [10, 11, 12, 13, 14]);
  extend(game, 12);
  cancel(game);
  assert.deepEqual(game.threads, [[], [10, 11, 12, 13, 14]]);
});

test('빠르게 끌어도 사이의 칸을 지나고, 모서리를 스치면 빈 쪽으로 돈다', () => {
  assert.deepEqual(trail(5, { x: 0.5, y: 0.5 }, { x: 4.5, y: 0.5 }, 0), [1, 2, 3, 4]);
  assert.deepEqual(trail(5, { x: 0.5, y: 0.5 }, { x: 2.5, y: 2.5 }, 0), [6, 12], '대각선');
  assert.deepEqual(trail(5, { x: 4.5, y: 0.5 }, { x: 9, y: 0.5 }, 4), [], '판 밖');
  assert.deepEqual(trail(5, { x: 0.5, y: 0.5 }, { x: 1.05, y: 0.5 }, 0), [], '가장자리만 스침');
  const game = plain();
  walk(game, [10, 11, 6, 5]);
  grab(game, 0);
  assert.ok(follow(game, 1));
  assert.ok(follow(game, 7));
  assert.deepEqual(game.threads[0], [0, 1, 2, 7]);
  assert.deepEqual(game.threads[1], [10, 11, 6, 5]);
  assert.equal(follow(game, 19), false, '멀리 떨어진 칸');
});

// 손가락으로 점들을 지나 끈다. main.js의 move와 같은 순서
function slide(game, points) {
  let on = Math.floor(points[0].y) * game.size + Math.floor(points[0].x);
  assert.ok(grab(game, on));
  points.slice(1).forEach((b, k) => { for (const i of trail(game.size, points[k], b, on)) { on = i; follow(game, i); } });
  return game.threads[game.held.color];
}
const at = (...list) => list.map(([x, y]) => ({ x, y }));

test('두 줄의 경계를 따라 휘어 끌어도 멈추거나 옆 줄로 새지 않는다', () => {
  assert.deepEqual(slide(plain(), at([0.5, 0.5], [1.5, 0.95], [2.5, 1.05], [3.5, 0.95], [4.5, 0.5])), [0, 1, 2, 3, 4]);
});

test('어느 칸에서 어느 칸으로 곧게 끌어도 실이 목표에 닿는다. 정확한 대각선도', () => {
  for (const size of [5, 7]) for (let a = 0; a < size * size; a++) for (let b = 0; b < size * size; b++) {
    if (a === b) continue;
    const game = board(size, [[a, -1]]), [from, to] = [a, b].map((i) => [i % size + 0.5, Math.floor(i / size) + 0.5]);
    const path = slide(game, at(from, to));
    assert.equal(path.at(-1), b, `${size}: ${a} → ${b}`);
    assert.ok(path.every((c, i) => !i || near(size, c, path[i - 1])));
  }
});

test('판 밖으로 나가도 가장자리를 따라 이어진다', () => {
  assert.deepEqual(slide(plain(), at([0.5, 0.5], [1.5, -0.3], [3.5, -0.3], [3.5, 0.5])), [0, 1, 2, 3]);
  const game = board(5, [[3, -1]]);
  assert.deepEqual(slide(game, at([3.5, 0.5], [5.5, 0.5], [5.5, 2.5], [4.5, 2.5])), [3, 4, 9, 14], '옆으로 나갔다 아래에서 들어옴');
});

test('남의 단추에 막힌 뒤 되돌아오거나 돌아가면 다시 이어진다', () => {
  const back = board(5, [[0, 4], [2, 14]]);
  assert.deepEqual(slide(back, at([0.5, 0.5], [3.5, 0.5])), [0, 1], '막힘');
  release(back);
  assert.deepEqual(slide(board(5, [[0, 4], [2, 14]]), at([0.5, 0.5], [2.5, 0.5], [1.5, 0.5], [1.5, 2.5])), [0, 1, 6, 11]);
  assert.deepEqual(slide(board(5, [[0, 4], [2, 14]]), at([0.5, 0.5], [2.5, 0.5], [2.5, 2.5])), [0, 1, 6, 7, 12]);
});

test('끝난 뒤에는 시간도 실도 바뀌지 않는다', () => {
  const paths = makePaths(5, seeded(2)), game = newGame(5, seeded(2));
  update(game, 2.5);
  for (const p of paths) walk(game, p);
  update(game, 5);
  assert.equal(record(game), 25);
  assert.equal(grab(game, paths[0][0]), false);
});

test('화면: 끌기와 키보드로 모두 이으면 끝나고 저장된다', async () => {
  const random = Math.random, store = new Map();
  Math.random = seeded(4);
  const page = await openPage(new URL('../', import.meta.url), { store });
  try {
    const { $, run, tap, press, point } = page, board = $('board'), spot = (i) => [(i % 5 + 0.5) * 80, (Math.floor(i / 5) + 0.5) * 80];
    Math.random = seeded(21);
    const paths = makePaths(5, seeded(21));
    tap($('start'));
    const points = () => board.querySelectorAll('.thread').map((t) => t.getAttribute('points'));
    const [a, b, ...rest] = paths;

    page.drag(board, [spot(a[0]), [spot(a[0])[0] + 30, spot(a[0])[1]]]);
    assert.equal(points()[0], '', '반 칸 안의 떨림');
    const [[x, y], [tx, ty]] = a.map(spot), dx = (tx - x) / 80, dy = (ty - y) / 80;
    page.drag(board, [[x + dx * 36, y + dy * 36], [x + dx * 60, y + dy * 60]]);
    assert.equal(points()[0], '', '칸 끝을 눌러 옆 칸으로 조금 밀린 것');
    const [p, q] = [spot(a[1]), spot(a[2])];
    page.drag(board, [spot(a[0]), p, q, ...[0.48, 0.55].map((f) => [q[0] + (p[0] - q[0]) * f, q[1] + (p[1] - q[1]) * f])]);
    assert.equal(points()[0].split(' ').length, 3, '경계를 살짝 되넘은 것');
    page.drag(board, a.map(spot));
    assert.equal(points()[0].split(' ').length, a.length);
    const whole = points();

    // 끄는 중에 다른 손가락이 닿아도, 메뉴가 열리면 끌던 것은 버린다
    point(board, 'pointerdown', ...spot(b[0]));
    point(board, 'pointerdown', ...spot(a[0]), 2);
    point(board, 'pointermove', ...spot(b[1]));
    assert.notDeepEqual(points(), whole);
    press('Escape');
    assert.ok(board.classList.contains('veiled'));
    press('Escape');
    assert.deepEqual(points(), whole);
    point(board, 'pointermove', ...spot(b[2]));
    assert.deepEqual(points(), whole);
    board.releasePointerCapture(2);
    board.releasePointerCapture(1);

    // 키보드: 커서를 b의 단추로 옮겨 잡고 잇기
    const arrow = { '-1': 'ArrowLeft', 1: 'ArrowRight', '-5': 'ArrowUp', 5: 'ArrowDown' };
    let at = b[0];
    page.drag(board, [spot(at), spot(at)]);
    press('Enter');
    for (const to of b.slice(1)) { press(arrow[to - at]); at = to; }
    press('Space');
    assert.equal(points()[1].split(' ').length, b.length);

    for (const p of rest) page.drag(board, p.map(spot));
    assert.ok(board.classList.contains('won'));
    assert.ok(Number(store.get('color-threads-5-best-v1')) > 0);
    run(2);
    assert.equal($('title').textContent, '모두 이었어요');
  } finally {
    Math.random = random;
    page.close();
  }
});
