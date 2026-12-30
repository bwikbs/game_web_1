import test from 'node:test';
import assert from 'node:assert/strict';
import { seeded } from '../../../common/random.js';
import { newGame, update, step, launch, speedAt, W, H, BALL, PADDLE, LIVES, COLS, BW, BH, LEVELS } from '../src/game.js';

const STEP = 1 / 240, STILL = { x: 0 };
const brick = (x, y, hits = 1) => ({ x, y, hits, full: hits, row: 0 });
const FAR = () => brick(10, 70, 1000); // 단계가 끝나지 않게 두는 벽돌
// 공을 (x, y)에서 각도 a(위쪽이 0)로 v만큼 쏜다
function shot({ x, y, a = 0, v = 640, bricks = [FAR()] }) {
  const game = newGame();
  return Object.assign(game, { bricks, held: false, ball: { x, y, vx: v * Math.sin(a), vy: -v * Math.cos(a) } });
}
const gap = (ball, b) => Math.hypot(ball.x - Math.max(b.x, Math.min(b.x + BW, ball.x)), ball.y - Math.max(b.y, Math.min(b.y + BH, ball.y)));
const speed = ({ ball }) => Math.hypot(ball.vx, ball.vy);

test('최고 속력으로 쏘아도 벽돌과 벽을 뚫지 않는다', () => {
  for (let i = 0; i < 120; i++) {
    const a = i / 120 * Math.PI * 2 + 0.01, target = brick(217, 300, 1000);
    const game = shot({ x: 240 + Math.sin(a) * 90, y: 311 - Math.cos(a) * 90, a: a + Math.PI, bricks: [target] });
    game.hits = 1000; // 언제나 최고 속력
    for (let n = 0; n < 480 && !game.held; n++) {
      step(game, STILL);
      assert.ok(gap(game.ball, target) >= BALL - 1e-9, `각도 ${a}`);
      assert.ok(game.ball.x >= BALL && game.ball.x <= W - BALL && game.ball.y >= BALL);
    }
    assert.ok(target.hits < 1000, '맞기는 했다');
  }
});

test('최고 속력으로 받침대의 어디에 떨어져도 튕긴다', () => {
  for (let x = W / 2 - PADDLE.w / 2; x <= W / 2 + PADDLE.w / 2; x += 1) {
    const game = shot({ x, y: 500, a: Math.PI });
    for (let n = 0; n < 60; n++) step(game, STILL);
    assert.ok(game.ball.vy < 0 && game.ball.y < PADDLE.y, `${x}`);
    assert.ok(Math.abs(game.ball.vy) >= speed(game) / 2 - 1e-6, '눕지 않는다');
  }
});

test('두 벽돌 사이에 맞아도 한 번만 뒤집힌다', () => {
  const pair = [brick(194, 200, 2), brick(240, 200, 2)];
  const game = shot({ x: 240, y: 240, bricks: pair });
  while (!game.event) step(game, STILL);
  assert.ok(game.ball.vy > 0 && game.ball.vx === 0);
  assert.deepEqual(pair.map((b) => b.hits), [1, 1]);
  assert.equal(game.hits, 1);
  for (let n = 0; n < 5; n++) step(game, STILL);
  assert.ok(game.ball.vy > 0, '다시 뒤집히지 않는다');
});

test('벽돌에 맞은 뒤의 속력은 speedAt과 같다', () => {
  const game = shot({ x: 240, y: 260, a: 0.3, v: speedAt(0, 0), bricks: [brick(217, 200, 2), FAR()] });
  while (!game.event) step(game, STILL);
  assert.ok(Math.abs(speed(game) - speedAt(0, 1)) < 1e-6);
  assert.equal(speedAt(4, 1000), 640);
});

test('받침대의 가운데는 곧게, 양 끝은 60°로 튄다', () => {
  for (const [side, angle] of [[0, 0], [-1, -Math.PI / 3], [1, Math.PI / 3]]) {
    const game = shot({ x: W / 2 + side * PADDLE.w / 2, y: 560, a: Math.PI });
    while (!game.event) step(game, STILL);
    assert.equal(game.event, 'paddle');
    assert.ok(Math.abs(Math.atan2(game.ball.vx, -game.ball.vy) - angle) < 1e-6);
    assert.ok(Math.abs(speed(game) - 640) < 1e-6);
  }
});

test('위로 가는 공은 받침대를 지나간다', () => {
  const game = shot({ x: W / 2, y: PADDLE.y + 20 });
  for (let n = 0; n < 30; n++) step(game, STILL);
  assert.equal(game.event, '');
  assert.ok(game.ball.y < PADDLE.y - BALL && game.ball.vx === 0);
});

test('두 번 맞는 벽돌', () => {
  const hard = brick(217, 200, 2), game = shot({ x: 240, y: 240, bricks: [hard, FAR()] });
  while (hard.hits === 2) step(game, STILL);
  assert.ok(game.bricks.includes(hard));
  Object.assign(game.ball, { x: 240, y: 240, vx: 0, vy: -400 });
  while (hard.hits === 1) step(game, STILL);
  assert.ok(!game.bricks.includes(hard));
  assert.equal(game.score, 20);
});

test('단계 다섯의 모양', () => {
  assert.equal(LEVELS.length, 5);
  for (const row of LEVELS.flat()) { assert.equal(row.length, COLS); assert.match(row, /^[.12]+$/); }
});

test('받침대는 벽 안에서 움직이고 붙은 공을 데리고 다닌다', () => {
  const game = newGame();
  for (let i = 0; i < 60; i++) update(game, 1 / 60, { to: 9999 });
  assert.equal(game.paddle, W - PADDLE.w / 2);
  assert.equal(game.ball.x, game.paddle);
  for (let i = 0; i < 60; i++) update(game, 1 / 60, { x: -1 });
  assert.equal(game.paddle, PADDLE.w / 2);
});

test('공을 셋 놓치면 끝난다', () => {
  const game = newGame();
  for (let life = LIVES; life > 0; life--) {
    assert.equal(game.lives, life);
    assert.ok(game.held && !game.over);
    launch(game);
    Object.assign(game.ball, { x: 20, y: H, vx: 0, vy: 400 });
    do update(game, 1 / 60, STILL); while (!game.event);
    assert.equal(game.event, 'lost');
  }
  assert.ok(game.over && !game.won);
  launch(game);
  assert.equal(game.held, false, '끝난 뒤에는 쏘지 못한다');
});

test('마지막 단계를 깨면 이기고 남은 공만큼 보너스를 받는다', () => {
  const game = shot({ x: 240, y: 240, bricks: [brick(217, 200)] });
  Object.assign(game, { level: LEVELS.length - 1, lives: 2 });
  while (!game.event) step(game, STILL);
  assert.ok(game.over && game.won);
  assert.equal(game.score, 50 + 2 * 500);
});

test('봇이 1단계를 깬다', () => {
  const random = seeded(5), game = newGame();
  let off = 0, seconds = 0;
  for (; game.level === 0 && !game.over && seconds < 400; seconds += 1 / 60) {
    launch(game);
    update(game, 1 / 60, { to: game.ball.x + off });
    if (game.event === 'paddle') off = (random() - 0.5) * PADDLE.w * 0.9;
    if (!game.held) assert.ok(Math.abs(game.ball.vy) >= speed(game) / 2 - 1e-6);
  }
  assert.equal(game.level, 1);
  assert.equal(game.lives, LIVES);
  assert.ok(game.held, '새 단계는 공이 붙은 채 시작한다');
  assert.equal(game.score, 400);
});

test('fps가 달라도 같은 스텝 수면 같은 자리다', () => {
  const total = 720; // 3초
  const [a, ...others] = [20, 60, 144].map((fps) => {
    const game = newGame();
    launch(game);
    let steps = 0;
    for (let i = 0; i < fps * 3 - 1; i++) {
      const before = game.rest;
      update(game, 1 / fps, STILL);
      steps += Math.round((before + 1 / fps - game.rest) / STEP);
    }
    assert.ok(steps > total - 20 && steps <= total);
    for (; steps < total; steps++) step(game, STILL);
    return { ball: game.ball, score: game.score, bricks: game.bricks };
  });
  assert.ok(a.score > 0);
  for (const b of others) assert.deepEqual(b, a);
});
