import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/game.js';

// 시드로 같은 배치를 되풀이하는 난수 (mulberry32)
const seeded = (s) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const STILL = { x: 0, y: 0 };
const CELLS = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const FAST = 1000; // 최고 속도에 이른 뒤의 시각
const near = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

// 블록과 별이 없는 판
function empty(time = 0) {
  const game = G.newGame(seeded(1));
  game.time = time;
  for (const row of game.rows) Object.assign(row, { blocks: [], star: -1 });
  return game;
}

// 줄마다 고른 칸으로 가는 봇. 앞줄을 지난 뒤 delay초가 지나야 움직인다
function fly(game, seconds, pick, delay = 0) {
  const end = game.time + seconds;
  let row, since, goal = STILL;
  while (!game.over && game.time < end) {
    const next = game.rows.filter((r) => r.z < G.DEPTH).sort((a, b) => b.z - a.z)[0];
    if (next !== row) { row = next; since = game.time; }
    if (since !== null && game.time >= since + delay) {
      const cell = pick(row, game);
      goal = { x: G.cellX(cell), y: G.cellY(cell) };
      since = null;
    }
    G.update(game, 1 / 60, { x: G.follow(goal.x, game.x), y: G.follow(goal.y, game.y) });
  }
}

test('20~360fps에서 같은 입력이면 같은 자리와 점수가 된다', () => {
  const run = (fps) => {
    const game = empty(99); // 최고 속도에 이르는 순간을 지난다
    for (const row of game.rows) row.z = -1e5;
    Object.assign(game.rows[0], { star: 5, z: -20 });
    for (let i = 0; i < fps * 3; i++) {
      const beat = Math.floor(i * 2 / fps); // 0.5초마다 입력을 바꾼다
      G.update(game, 1 / fps, { x: [1, -1, 0.3][beat % 3], y: [0, 1, -1, 0][beat % 4] });
    }
    return game;
  };
  const base = run(60);
  assert.equal(base.stars, 1);
  for (const fps of [20, 30, 144, 360]) {
    const game = run(fps);
    for (const key of ['x', 'y', 'vx', 'vy', 'time', 'distance']) near(game[key], base[key]);
    assert.equal(G.score(game), G.score(base));
  }
});

test('어떤 프레임률에서도 최고 속도로 블록을 통과하지 않는다', () => {
  for (const fps of [20, 30, 60, 144, 360]) {
    for (let offset = 0; offset < 3; offset += 0.1) {
      const game = empty(FAST);
      Object.assign(game.rows[0], { blocks: [4], z: -10 - offset });
      for (let i = 0; i < fps; i++) G.update(game, 1 / fps, STILL);
      assert.ok(game.over);
      assert.ok(game.rows[0].z < -G.DEPTH + 0.5, '닿자마자 끝난다');
    }
  }
});

test('긴 dt는 0.05초로 잘리고, 0초이거나 끝난 뒤에는 아무것도 바뀌지 않는다', () => {
  const a = empty(), b = empty();
  G.update(a, 30, { x: 1, y: 0 });
  G.update(b, 0.05, { x: 1, y: 0 });
  assert.deepEqual({ ...a, random: 0 }, { ...b, random: 0 });
  for (const [over, dt] of [[false, 0], [true, 0.05]]) {
    a.over = over;
    const before = structuredClone({ ...a, random: 0 });
    G.update(a, dt, { x: 1, y: 1 });
    assert.deepEqual({ ...a, random: 0 }, before);
  }
});

test('빈칸은 안전하고, 블록 사이의 틈에는 숨을 수 없다', () => {
  const pass = (blocks, x, y) => {
    const game = empty(FAST);
    Object.assign(game.rows[0], { blocks, z: -5 });
    Object.assign(game, { x, y });
    for (let i = 0; i < 20; i++) G.update(game, 1 / 60, STILL);
    return !game.over;
  };
  assert.ok(pass(CELLS.filter((i) => i !== 4), 0, 0));
  assert.ok(pass(CELLS.filter((i) => i !== 4), 1.8, -1.8), '조금 치우쳐도 지나간다');
  for (const x of [-2, 2]) for (const y of [-2, 2]) assert.ok(!pass([0, 2, 4, 6, 8], x, y));
});

test('별은 한 번만 세고, 블록과 함께 닿으면 세지 않는다', () => {
  const game = empty();
  Object.assign(game.rows[0], { star: 4, z: -3 });
  for (let i = 0; i < 60; i++) G.update(game, 1 / 60, STILL);
  assert.equal(game.stars, 1);
  assert.equal(G.score(game), Math.floor(game.distance) + 50);

  const crash = empty();
  Object.assign(crash.rows[0], { star: 4, blocks: [5], z: -3 });
  crash.x = 2; // 별과 블록에 모두 닿는 자리
  for (let i = 0; i < 60; i++) G.update(crash, 1 / 60, STILL);
  assert.ok(crash.over);
  assert.equal(crash.stars, 0);
});

test('줄마다 별이 있는 빈칸이 있고, 블록은 2~3개에서 7개로 늘며, 물체 수는 그대로다', () => {
  const game = G.newGame(seeded(3));
  const rows = [...game.rows];
  const check = (min, max) => {
    for (const { blocks, star } of game.rows) {
      assert.equal(new Set([...blocks, star]).size, blocks.length + 1);
      assert.ok(blocks.length >= min && blocks.length <= max && star >= 0 && star < 9);
    }
  };
  check(2, 3);
  for (let i = 0; i < 60 * 150; i++) {
    G.update(game, 1 / 60, STILL);
    game.over = false;
  }
  for (const row of game.rows) row.star = Math.max(row.star, CELLS.find((i) => !row.blocks.includes(i)));
  check(7, 7);
  assert.deepEqual(game.rows, rows);
  assert.equal(game.rows.length, G.ROWS);
  const z = game.rows.map((r) => r.z).sort((a, b) => a - b);
  for (let i = 1; i < z.length; i++) near(z[i] - z[i - 1], G.GAP);
});

test('별은 아홉 칸에 고르게 놓인다', () => {
  const count = CELLS.map(() => 0);
  for (let seed = 0; seed < 2000; seed++) for (const row of G.newGame(seeded(seed)).rows) count[row.star]++;
  for (const n of count) assert.ok(n > 750 && n < 1030, `${count}`); // 평균 889
});

test('속도는 줄지 않고 상한에서 멈춘다', () => {
  let prev = 0;
  for (let time = 0; time < 300; time++) {
    const v = G.speed({ time });
    assert.ok(v >= prev && v <= G.SPEED_MAX);
    prev = v;
  }
  assert.equal(G.speed({ time: 0 }), G.SPEED_MIN);
  assert.equal(prev, G.SPEED_MAX);
});

test('배는 이동 범위를 벗어나지 않고, 벽에서 바로 되돌아온다', () => {
  const game = empty();
  const steer = (x, frames) => { for (let i = 0; i < frames; i++) { G.update(game, 1 / 60, { x, y: x }); game.over = false; } };
  steer(1, 60);
  assert.deepEqual([game.x, game.y], [G.LANE, G.LANE]);
  steer(-1, 10);
  assert.ok(game.x < 2.5);
});

test('최고 속도에서 맞은편 구석만 비어도 0.25초 늦게 움직여 살아남는다', () => {
  for (const [from, to] of [[0, 8], [2, 6]]) {
    const game = empty(FAST);
    let turn = 0;
    fly(game, 60, (row) => {
      const open = turn++ % 2 ? to : from;
      row.blocks = CELLS.filter((i) => i !== open);
      return open;
    }, 0.25);
    assert.ok(!game.over);
  }
});

test('여러 시드에서 별만 따라가는 봇이 최고 속도를 지나 3분을 버틴다', () => {
  for (let seed = 0; seed < 40; seed++) {
    const game = G.newGame(seeded(seed));
    fly(game, 180, (row) => row.star);
    assert.ok(!game.over, `시드 ${seed}`);
    assert.ok(game.stars > 150);
  }
});

test('좌우 이동 범위가 가로와 세로 화면에 모두 보인다', () => {
  for (const [w, h] of [[1920, 1080], [640, 360], [400, 700], [390, 844]]) {
    const half = G.CAMERA_Z * Math.tan(G.viewFov(w / h) * Math.PI / 360) * w / h;
    assert.ok(half >= 5 - 1e-9);
  }
  assert.equal(G.viewFov(16 / 9), 60);
});
