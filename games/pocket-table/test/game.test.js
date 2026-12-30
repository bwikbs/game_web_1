import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, shoot, update, step, hit, aimLine, W, D, R, HEAD, CHANCES, MAX_SPEED, POCKETS } from '../src/game.js';
import { seeded } from '../../../common/random.js';

const ball = (x, y, vx = 0, vy = 0) => ({ x, y, vx, vy, in: false });
const energy = (balls) => balls.reduce((s, b) => s + b.vx ** 2 + b.vy ** 2, 0);
const power = (speed) => (speed - 60) / (MAX_SPEED - 60);
// 흰 공과 색 공 몇 개만 남긴 판. 첫 타는 이미 지난 것으로 본다
function table(cue, ...others) {
  const game = newGame(seeded(1));
  game.balls.forEach((b, i) => { if (i) b.in = true; });
  Object.assign(game.balls[0], cue);
  others.forEach((b, i) => { game.balls[i + 1] = b; });
  game.opening = false;
  return game;
}
const settle = (game, dt = 1 / 60) => { let t = 0; for (; game.moving && t < 20; t += dt) update(game, dt); assert.ok(!game.moving, '20초 안에 멈춘다'); return t; };

test('정면·비낀 충돌에서 운동량이 같고 에너지가 늘지 않는다', () => {
  for (let a = -1.4; a <= 1.4; a += 0.2) {
    const p = ball(50, 50, 200, 0), q = ball(50 + Math.cos(a) * 5.9, 50 + Math.sin(a) * 5.9, -30, 20), before = energy([p, q]);
    hit(p, q);
    assert.ok(Math.abs(p.vx + q.vx - 170) < 1e-9 && Math.abs(p.vy + q.vy - 20) < 1e-9);
    assert.ok(energy([p, q]) <= before + 1e-9);
    assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= R * 2 - 1e-9, '겹침이 풀린다');
  }
  const p = ball(50, 50, 100, 0), q = ball(55.9, 50);
  hit(p, q);
  assert.ok(q.vx > 90 && p.vx < 10 && p.vx >= 0);
});

test('멀어지거나 떨어져 있는 두 공에는 충격이 없다', () => {
  const p = ball(50, 50, -10, 0), q = ball(55, 50, 10, 0);
  hit(p, q);
  assert.deepEqual([p.vx, q.vx], [-10, 10]);
  assert.ok(q.x - p.x >= R * 2 - 1e-9);
  const far = ball(80, 50);
  hit(ball(50, 50, 100, 0), far);
  assert.equal(far.vx, 0);
});

test('최고 속력에서도 공을 통과하지 않는다', () => {
  for (let x = 90; x < 92; x += 0.25) {
    const game = table({ x: 50, y: 50 }, ball(x, 50));
    shoot(game, 0, 1);
    for (let i = 0; i < 60; i++) { step(game); assert.ok(game.balls[0].x < game.balls[1].x); }
    assert.ok(game.balls[1].x > x + 10);
  }
});

test('쿠션에서 되튀고 벽 밖으로 나가지 않는다', () => {
  const game = table({ x: 150, y: 50 }, ball(20, 20));
  shoot(game, 0, 0.5);
  let back = false;
  while (game.moving) { step(game); back ||= game.balls[0].vx < 0; assert.ok(game.balls[0].x <= W - R); }
  assert.ok(back && game.balls[0].x < W - R);
  for (let seed = 1; seed <= 5; seed++) {
    const g = newGame(seeded(seed));
    shoot(g, 0.03 * seed, 1);
    let last = Infinity;
    while (g.moving) {
      step(g);
      for (const b of g.balls) if (!b.in) assert.ok(b.x >= R && b.x <= W - R && b.y >= R && b.y <= D - R);
      const e = energy(g.balls);
      assert.ok(e <= last + 1e-6, '에너지가 늘지 않는다');
      last = e;
    }
  }
});

test('무작위 50타가 모두 20초 안에 끝난다', () => {
  const random = seeded(9);
  let game = newGame(random);
  for (let i = 0; i < 50; i++) {
    if (game.over) game = newGame(random);
    assert.ok(shoot(game, random() * Math.PI * 2, random()));
    assert.ok(!shoot(game, 0, 1), '구르는 동안 치지 못한다');
    settle(game);
    assert.ok(game.over || !game.balls[0].in);
  }
});

test('기회: 못 넣으면 줄고, 넣으면 그대로, 흰 공이 빠지면 줄지만 넣은 공은 센다', () => {
  const miss = table({ x: 50, y: 50 }, ball(150, 20));
  shoot(miss, Math.PI, 0);
  settle(miss);
  assert.deepEqual([miss.chances, miss.potted], [CHANCES - 1, 0]);

  const pot = table({ x: 60, y: 60 }, ball(20, 20), ball(150, 20)); // 구석으로 곧게
  shoot(pot, -Math.PI * 3 / 4, 0.3);
  settle(pot);
  assert.ok(pot.balls[1].in && !pot.turn.scratch);
  assert.deepEqual([pot.chances, pot.potted], [CHANCES, 1]);

  const both = table({ x: 14, y: 14 }, ball(185, 15, 100, -100), ball(150, 50)); // 색 공은 이미 다른 구석으로 구르고 있다
  shoot(both, -Math.PI * 3 / 4, 1);
  settle(both);
  assert.ok(both.turn.scratch);
  assert.deepEqual([both.chances, both.potted], [CHANCES - 1, 1]);
  assert.deepEqual([both.balls[0].x, both.balls[0].y, both.balls[0].in], [HEAD.x, HEAD.y, false]);

  for (let i = 0; i < CHANCES - 1; i++) { assert.ok(!miss.over); shoot(miss, i % 2 ? 0 : Math.PI, 0); settle(miss); }
  assert.ok(miss.over && miss.chances === 0 && !shoot(miss, 0, 1));
});

test('깨는 첫 타는 못 넣어도 그대로지만 흰 공이 빠지면 준다', () => {
  const game = newGame(seeded(1));
  shoot(game, Math.PI, 0);
  settle(game);
  assert.deepEqual([game.chances, game.potted], [CHANCES, 0]);
  shoot(game, Math.PI, 0);
  settle(game);
  assert.equal(game.chances, CHANCES - 1, '예외는 한 번뿐');

  const scratch = newGame(seeded(1));
  shoot(scratch, Math.atan2(-HEAD.y, -HEAD.x), 0.5);
  settle(scratch);
  assert.ok(scratch.turn.scratch);
  assert.equal(scratch.chances, CHANCES - 1);
});

test('흰 공의 자리가 막혔으면 비켜 놓는다', () => {
  const game = table({ x: 14, y: 14 }, ball(HEAD.x, HEAD.y), ball(HEAD.x + 5, HEAD.y));
  shoot(game, -Math.PI * 3 / 4, 0.3);
  settle(game);
  const [cue, ...others] = game.balls;
  assert.ok(game.turn.scratch && !cue.in);
  assert.ok(Math.hypot(cue.x - HEAD.x, cue.y - HEAD.y) < 20);
  for (const b of others) if (!b.in) assert.ok(Math.hypot(b.x - cue.x, b.y - cue.y) > R * 2);
});

test('다 넣으면 새로 깔리고 첫 타의 예외도 돌아온다', () => {
  const game = table({ x: 60, y: 60 }, ball(20, 20));
  shoot(game, -Math.PI * 3 / 4, 0.3);
  settle(game);
  assert.deepEqual([game.potted, game.racks, game.opening], [1, 2, true]);
  assert.equal(game.balls.length, 11);
  assert.ok(game.balls.every((b) => !b.in));
});

test('겨눔선이 닿는 자리와 실제 첫 충돌 자리가 1cm 안이다', () => {
  let hits = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const random = seeded(seed), game = table({ x: 40 + random() * 30, y: 30 + random() * 40 }, ball(110 + random() * 40, 30 + random() * 40));
    const target = game.balls[1], angle = Math.atan2(target.y - game.balls[0].y, target.x - game.balls[0].x) + (random() - 0.5) * 0.12;
    const end = aimLine(game, angle), { x, y } = target;
    shoot(game, angle, power(180));
    let at = null;
    while (game.moving && !at) { const { x: px, y: py } = game.balls[0]; step(game); if (target.vx || target.vy) at = [px, py]; else if (game.balls[0].vx < 0) break; }
    if (!at) continue;
    hits++;
    assert.equal(end.ball, 1);
    assert.ok(Math.hypot(at[0] - end.x, at[1] - end.y) < 1, `시드 ${seed}`);
    assert.ok(Math.abs(Math.atan2(target.vy, target.vx) - Math.atan2(end.ny, end.nx)) < 0.25);
    assert.ok(Math.abs(Math.hypot(x - end.x, y - end.y) - R * 2) < 1e-6);
  }
  assert.ok(hits > 20);
  const wall = table({ x: 50, y: 50 }, ball(150, 20)), end = aimLine(wall, Math.PI);
  assert.deepEqual([end.x, Math.round(end.y), end.ball], [R, 50, 0]);
});

test('겨눔선은 가는 길의 포켓에서 끝난다', () => {
  const game = table({ x: 60, y: 5 }, ball(150, 5)), end = aimLine(game, 0);
  assert.equal(end.ball, 0);
  assert.ok(Math.abs(Math.hypot(end.x - POCKETS[4][0], end.y - POCKETS[4][1]) - POCKETS[4][2]) < 1e-6);
  shoot(game, 0, 0.5);
  settle(game);
  assert.ok(game.turn.scratch && game.balls[1].x === 150, '실제로도 빠진다');
  const before = aimLine(table({ x: 60, y: 5 }, ball(80, 5)), 0);
  assert.equal(before.ball, 1, '포켓보다 앞에 있는 공에는 닿는다');
});

test('fps가 달라도 같은 자리에 멈춘다', () => {
  const ends = [20, 60, 144].map((fps) => { const game = newGame(seeded(3)); shoot(game, 0.02, 0.9); settle(game, 1 / fps); return game; });
  for (const g of ends) assert.deepEqual(g.balls, ends[0].balls);
  assert.equal(POCKETS.length, 6);
});
