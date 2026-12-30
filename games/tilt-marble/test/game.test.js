import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, parse, update, step, BALL, WALL, HOLE, LIVES } from '../src/game.js';
import { BOARDS } from '../src/boards.js';

const clamp = (v) => Math.max(-1, Math.min(1, v));
const gap = (board, x, y) => Math.min(...board.walls.map(([x1, y1, x2, y2]) => Math.hypot(x - Math.max(x1, Math.min(x2, x)), y - Math.max(y1, Math.min(y2, y)))));
const pit = (board, x, y) => Math.min(...board.holes.map(([a, b]) => Math.hypot(x - a, y - b)));
// 벽과 구멍이 없는 넓은 판에 필요한 것만 놓는다
function field({ walls = [], holes = [], x = 0, y = 0, vx = 0, vy = 0 }) {
  return Object.assign(newGame(), { board: { w: 100, h: 100, walls, holes, start: [0, 0], goal: [90, 90] }, x, y, vx, vy });
}

// 0.05 격자의 너비 우선 탐색. 벽과 구멍에서 여유를 둔 길
function route(board) {
  const n = 20, W = board.w * n + 1, at = ([x, y]) => Math.round(y * n) * W + Math.round(x * n), from = new Map([[at(board.start), -1]]), queue = [at(board.start)];
  for (const i of queue) {
    if (i === at(board.goal)) {
      const path = [];
      for (let k = i; k >= 0; k = from.get(k)) path.unshift([(k % W) / n, Math.floor(k / W) / n]);
      return path;
    }
    for (const next of [i - 1, i + 1, i - W, i + W]) {
      const x = (next % W) / n, y = Math.floor(next / W) / n;
      if (from.has(next) || gap(board, x, y) < BALL + WALL + 0.02 || pit(board, x, y) < HOLE + 0.06) continue;
      from.set(next, i);
      queue.push(next);
    }
  }
  return null;
}

test('판의 모양: 줄 길이가 같고 출발·도착이 하나씩이며 둘레가 닫혀 있다', () => {
  assert.equal(BOARDS.length, 5);
  for (const rows of BOARDS) {
    assert.ok(rows.every((r) => r.length === rows[0].length && /^[-+| SGO1-4]+$/.test(r)));
    for (const c of 'SG') assert.equal(rows.join('').split(c).length, 2);
    for (const edge of [rows[0], rows.at(-1)]) assert.match(edge, /^\+(-\+)+$/);
    rows.forEach((r, j) => assert.equal(r[0] + r.at(-1), j % 2 ? '||' : '++'));
  }
});

test('다섯 판 모두 길이 있고, 그 길을 따라가면 구슬을 잃지 않고 마친다', () => {
  const game = newGame();
  for (let level = 0; level < BOARDS.length; level++) {
    const path = route(game.board);
    assert.ok(path, `${level + 1}번째 판에 길이 없다`);
    for (let i = 0, n = 0; game.level === level && !game.over; n++) {
      assert.ok(n < 240 * 90, `${level + 1}번째 판이 끝나지 않는다`);
      while (i < path.length - 1 && Math.hypot(path[i][0] - game.x, path[i][1] - game.y) < 0.18) i++;
      const [tx, ty] = path[i];
      step(game, { x: clamp((tx - game.x) * 5 - game.vx * 1.6), y: clamp((ty - game.y) * 5 - game.vy * 1.6) });
      assert.equal(game.lives, LIVES, `${level + 1}번째 판에서 빠졌다`);
    }
  }
  assert.ok(game.won && game.over);
  assert.ok(game.time > 60 && game.time < 200, `${game.time}`);
});

test('어느 쪽으로 끝까지 기울여도 벽을 뚫지 않는다', () => {
  for (let level = 0; level < BOARDS.length; level++) for (let k = 0; k < 16; k++) {
    const board = { ...parse(BOARDS[level]), holes: [], goal: [-9, -9] }, game = Object.assign(newGame(), { board }), a = k * Math.PI / 8;
    [game.x, game.y] = board.start;
    for (let i = 0; i < 240 * 4; i++) {
      const turn = i < 480 ? a : a + 2;
      step(game, { x: clamp(Math.cos(turn) * 2), y: clamp(Math.sin(turn) * 2) });
      assert.ok(gap(board, game.x, game.y) > WALL + BALL * 0.5 && game.x > 0 && game.x < board.w && game.y > 0 && game.y < board.h);
    }
  }
});

test('최고 속력으로 벽과 벽 끝에 부딪혀도 지나가지 못한다', () => {
  const flat = field({ walls: [[1, -5, 1, 5]], vx: 12.7 });
  const end = field({ walls: [[1, 0, 1, 5]], vx: 12.7 }); // 벽 끝을 정면으로
  for (let i = 0; i < 240; i++) for (const game of [flat, end]) {
    step(game, { x: 1, y: 0 });
    assert.ok(game.x < 1 - WALL);
  }
});

test('벽을 타고 미끄러질 때 벽을 따라가는 속도는 그대로다', () => {
  const free = field({ vy: 3 }), wall = field({ walls: [[BALL + WALL, -50, BALL + WALL, 50]], vy: 3 });
  for (let i = 0; i < 240; i++) { step(free, { x: 0, y: 0 }); step(wall, { x: 1, y: 0 }); }
  assert.ok(Math.abs(free.vy - wall.vy) < 1e-9 && Math.abs(wall.vx) < 0.1);
});

test('구멍 가장자리에 걸치면 안 빠지고 중심이 들어가면 빠진다', () => {
  const beside = field({ holes: [[HOLE + 0.01, 0]] }), inside = field({ holes: [[5, 5]], x: 5 + HOLE - 0.01, y: 5 });
  step(beside, { x: 0, y: 0 });
  step(inside, { x: 0, y: 0 });
  assert.deepEqual([beside.event, beside.lives], ['', LIVES]);
  assert.deepEqual([inside.event, inside.lives, inside.x, inside.y, inside.vx], ['fall', LIVES - 1, 0, 0, 0]);
});

test('구슬 다섯을 잃으면 끝나고 더 진행하지 않는다', () => {
  const game = field({ holes: [[0, 0]] });
  for (let i = 0; i < 30; i++) update(game, 1 / 60, { x: 0, y: 0 });
  assert.deepEqual([game.lives, game.over, game.won], [0, true, false]);
  const { time } = game;
  update(game, 1, { x: 1, y: 1 });
  assert.equal(game.time, time);
});

test('도착하면 다음 판의 출발점에서 다시 구른다', () => {
  const game = newGame();
  [game.x, game.y] = game.board.goal;
  update(game, 1 / 200, { x: 0, y: 0 });
  assert.deepEqual([game.level, game.event, game.x, game.y], [1, 'goal', ...parse(BOARDS[1]).start]);
});

test('fps가 달라도 같은 자리에 있다', () => {
  const ends = [30, 60, 144].map((fps) => {
    const game = newGame();
    for (let i = 0; i < fps; i++) update(game, 1 / fps, { x: 0.4, y: 0.7 });
    while (game.time < 1.05 - 1e-9) step(game, { x: 0.4, y: 0.7 }); // 남은 rest의 차이를 맞춘다
    return [game.x, game.y];
  });
  for (const e of ends) assert.deepEqual(e, ends[0]);
});
