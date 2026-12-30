import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, shoot, update, nextHole, preview, step, total, HOLES, BALL, LIMIT, W, H } from '../src/game.js';
import { openPage } from '../../../common/test/dom.js';

const ANSWERS = [[276, 55], [286, 55], [288, 80], [106, 65], [218, 85], [136, 25], [234, 25], [280, 70], [78, 10]];
const rad = (d) => d * Math.PI / 180;
const fly = (game, dt = 1 / 60) => { for (let i = 0; game.flying && i < 20 / dt; i++) update(game, dt); assert.ok(!game.flying); };

test('아홉 홀 모두 한 번에 들어가는 길이 있고, 마치면 총합이 남는다', () => {
  const game = newGame();
  ANSWERS.forEach(([angle, power], i) => {
    assert.equal(game.hole, i);
    assert.ok(shoot(game, rad(angle), power));
    fly(game);
    assert.equal(game.event, 'cup', `${i + 1}번 홀`);
    assert.ok(!shoot(game, 0, 50), '들어간 뒤에는 치지 못한다');
    nextHole(game);
  });
  assert.ok(game.over && !shoot(game, 0, 50));
  assert.deepEqual(game.scores, Array(9).fill(1));
  assert.equal(total(game), 9);
  nextHole(game);
  assert.equal(game.scores.length, 9);
});

test('예상 경로가 실제 경로와 같다', () => {
  HOLES.forEach((_, hole) => {
    const game = Object.assign(newGame(), { hole });
    game.ball = { x: HOLES[hole].tee[0], y: HOLES[hole].tee[1], vx: 0, vy: 0 };
    const points = preview(game, 1, 60, 1.1);
    shoot(game, 1, 60);
    for (const [x, y] of points) {
      for (let i = 0; i < 6; i++) step(game.ball, HOLES[hole]);
      assert.deepEqual([game.ball.x, game.ball.y], [x, y]);
    }
    assert.ok(points.length);
  });
});

test('행성에 내려 멈추고, 그 자리에서 다시 친다', () => {
  const game = newGame(), [x, y, r] = HOLES[0].planets[0];
  shoot(game, Math.atan2(y - game.ball.y, x - game.ball.x), 30);
  assert.ok(!shoot(game, 0, 50), '나는 동안에는 치지 못한다');
  assert.equal(game.strokes, 1);
  fly(game);
  assert.equal(game.event, 'rest');
  assert.ok(Math.abs(Math.hypot(game.ball.x - x, game.ball.y - y) - r - BALL) < 1e-6);
  assert.ok(shoot(game, 0, 50));
  assert.equal(game.strokes, 2);
});

test('밖으로 나가면 벌타를 더하고 제자리로 돌아온다', () => {
  const game = newGame(), { x, y } = game.ball;
  shoot(game, Math.PI / 2, 100);
  fly(game);
  assert.equal(game.event, 'out');
  assert.equal(game.strokes, 2);
  assert.deepEqual(game.ball, { x, y, vx: 0, vy: 0 });
});

test('12초를 넘게 돌면 밖으로 나간 것으로 본다', () => {
  HOLES.push({ par: 1, tee: [0, 300], cup: [5000, 5000], planets: [] }); // 중력이 거의 없는 홀
  try {
    const game = Object.assign(newGame(), { hole: 9 });
    game.ball = { x: 0, y: 300, vx: 0, vy: 0 };
    shoot(game, 0, 5);
    update(game, 0.1);
    for (let i = 0; i < 11.8 * 60; i++) update(game, 1 / 60);
    assert.ok(game.flying && game.ball.x > 0 && game.ball.x < 480);
    for (let i = 0; i < 0.3 * 60; i++) update(game, 1 / 60);
    assert.ok(!game.flying);
    assert.equal(game.event, 'out');
    assert.equal(game.ball.x, 0);
  } finally { HOLES.pop(); }
});

test('8타에서 홀이 끝난다. 벌타로 넘겨도 8타다', () => {
  const game = newGame();
  for (const strokes of [2, 4, 6, 8]) { shoot(game, Math.PI / 2, 100); fly(game); assert.equal(game.strokes, strokes); }
  assert.equal(game.event, 'limit');
  assert.ok(!shoot(game, 0, 50));
  nextHole(game);
  assert.deepEqual([game.hole, game.strokes, game.event, ...game.scores], [1, 0, '', LIMIT]);

  game.strokes = 7;
  shoot(game, Math.PI / 2, 100);
  fly(game);
  assert.deepEqual([game.strokes, game.event], [8, 'limit']);
});

test('fps가 달라도 같은 자리에 멈춘다', () => {
  const ends = [20, 60, 144].map((fps) => {
    const game = newGame(), [x, y] = HOLES[0].planets[0];
    shoot(game, Math.atan2(y - game.ball.y, x - game.ball.x) + 0.05, 40);
    fly(game, 1 / fps);
    return game;
  });
  for (const g of ends) assert.deepEqual([g.event, g.ball], [ends[0].event, ends[0].ball]);
});

test('화면: 끌어서 아홉 홀을 마치면 기록이 남고, 다시 시작하면 1번 홀이다', async () => {
  const page = await openPage(new URL('../', import.meta.url));
  try {
    const { $ } = page;
    page.press('Enter');
    page.run(0.1);
    page.drag($('board'), [[200, 200], [204, 204]]);
    page.run(0.1);
    assert.match($('hud').textContent, /· 0타 · 총 0타 · 최고 -/, '조금 끌다 놓으면 취소');
    for (const [angle, power] of ANSWERS) { // 보낼 곳의 반대쪽으로 끈다. 캔버스는 400×400으로 보인다
      const l = power * 2.2, x = -Math.cos(rad(angle)) * l * 400 / W, y = -Math.sin(rad(angle)) * l * 400 / H;
      page.drag($('board'), [[200, 200], [200 + x, 200 + y]]);
      page.run(14);
    }
    assert.equal($('title').textContent, '9홀 완주');
    assert.match($('message').textContent, /새 기록! 총 9타 \(기준 27타\) · 최고 9타/);
    assert.equal(page.store.get('planet-golf-best-v1'), '9');
    page.press('Enter');
    page.run(0.1);
    assert.match($('hud').textContent, /^1번 홀 \(기준 2타\) · 0타 · 총 0타 · 최고 9타/);
  } finally { page.close(); }
});
