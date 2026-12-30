import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, nextFoe, fire, update, landing, aim, damage, cannon, height, W, H, R, REACH, BLAST, ANGLE, POWER } from '../src/game.js';
import { seeded } from '../../../common/random.js';
import { openPage } from '../../../common/test/dom.js';

const flat = () => { // 평평한 땅, 바람 없음
  const game = newGame(seeded(1));
  game.ground.fill(320);
  return Object.assign(game, { x: [80, 560], wind: 0 });
};
const settle = (game, dt = 1 / 60) => { for (let i = 0; (game.shell || game.blast) && i < 30 / dt; i++) update(game, dt); assert.ok(!game.shell && !game.blast); };
// 맞히는 값. 없으면 가장 가까이 떨어지는 값
function solve(game, who) {
  const c = cannon(game, 1 - who);
  let best = { d: Infinity };
  for (let angle = 25; angle <= ANGLE.max; angle += 2.5) for (let power = 30; power <= POWER.max; power++) {
    const p = landing(game, who, angle, power), d = p ? Math.hypot(p.x - c.x, p.y - c.y) : Infinity;
    if (d < best.d) best = { d, angle, power };
    if (d <= R + 3) return best; // 대포에 맞는 거리
  }
  return best;
}

test('땅 30개에서 양쪽 모두 맞힐 값이 있다', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const game = newGame(seeded(seed));
    for (const who of [0, 1]) assert.ok(solve(game, who).d <= R + 3 + 0.5, `땅 ${seed}, 쪽 ${who}`);
  }
});

test('최고 속력의 포탄도 폭 2px 능선을 통과하지 않는다', () => {
  for (let at = 300; at < 310; at++) {
    const game = flat();
    game.ground[at] = game.ground[at + 1] = 0;
    const p = landing(game, 0, 20, POWER.max);
    assert.ok(Math.abs(p.x - at) < 3, `${at} ${p.x}`);
  }
});

test('쏜 직후에는 자기 대포에 맞지 않지만, 가까이 터지면 다친다', () => {
  const game = flat();
  assert.ok(fire(game, 85, 20));
  assert.ok(!fire(game, 45, 50), '나는 동안 다시 쏘지 못한다');
  for (let i = 0; i < 12; i++) update(game, 1 / 60);
  assert.ok(game.shell, '아직 난다');
  settle(game);
  assert.ok(game.hp[0] < 100);
  assert.equal(game.hp[1], 100);
  assert.equal(game.turn, 1);
});

test('피해는 멀수록 줄고 REACH 밖은 0이다', () => {
  assert.equal(damage(0), 55);
  assert.equal(damage(R), 55);
  for (let d = R; d < REACH; d++) assert.ok(damage(d + 1) <= damage(d));
  assert.ok(damage(30) > 0 && damage(30) < 55);
  assert.equal(damage(REACH), 0);
  assert.equal(damage(500), 0);
});

test('파인 땅으로 대포가 내려앉고 바닥보다 깊어지지 않는다', () => {
  const game = flat(), before = cannon(game, 1).y, { angle, power } = solve(game, 0);
  fire(game, angle, power);
  settle(game);
  assert.ok(cannon(game, 1).y > before && game.hp[1] < 100);
  for (let i = 0; i < 40; i++) {
    game.hp = [100, 100];
    game.turn = 0;
    game.wind = 0;
    const a = solve(game, 0);
    fire(game, a.angle, a.power);
    settle(game);
  }
  assert.ok(game.ground.every((y) => y >= 0 && y <= H - 12));
  assert.ok(cannon(game, 1).y <= H - 12 - R && height(game, 560) > 320 + BLAST / 2);
});

test('옆으로 나간 포탄도 차례를 넘긴다', () => {
  const game = flat();
  assert.equal(landing(game, 0, 45, 100), null);
  fire(game, 45, 100);
  settle(game);
  assert.deepEqual([game.turn, ...game.hp], [1, 100, 100]);
  assert.ok(game.wind >= -1 && game.wind <= 1);
});

test('함께 쓰러지면 진 것이다. 상대만 쓰러지면 이기고 체력을 100까지만 되찾는다', () => {
  const near = () => Object.assign(flat(), { x: [80, 100], hp: [1, 1] });
  const both = near();
  fire(both, 85, 20);
  settle(both);
  assert.deepEqual([both.hp, both.over, both.won, both.wins], [[0, 0], true, false, 0]);
  assert.ok(!fire(both, 45, 50));

  for (const [left, after] of [[50, 80], [90, 100]]) {
    const game = Object.assign(flat(), { hp: [left, 1] }), a = solve(game, 0);
    fire(game, a.angle, a.power);
    settle(game);
    assert.deepEqual([game.over, game.won, game.wins], [false, true, 1]);
    assert.ok(!fire(game, 45, 50));
    nextFoe(game);
    assert.deepEqual([game.hp, game.won, game.turn, game.wins], [[after, 100], false, 0, 1]);
  }
});

test('landing과 실제로 터진 자리가 같다. fps가 달라도 같다', () => {
  for (let seed = 1; seed <= 10; seed++) for (const fps of [20, 60, 144]) {
    const game = newGame(seeded(seed)), p = landing(game, 0, 55, 60);
    assert.ok(p);
    fire(game, 55, 60);
    for (let i = 0; !game.blast && i < 2000; i++) update(game, 1 / fps);
    assert.deepEqual([game.blast.x, game.blast.y], [p.x, p.y]);
  }
});

test('컴퓨터의 겨냥은 범위 안이고, 이긴 수가 늘면 정확해진다', () => {
  const miss = (wins) => {
    let sum = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const game = Object.assign(newGame(seeded(seed)), { wins, turn: 1 }), { angle, power } = aim(game), c = cannon(game, 0);
      assert.ok(angle >= ANGLE.min && angle <= ANGLE.max && power >= POWER.min && power <= POWER.max);
      const p = landing(game, 1, angle, power);
      sum += p ? Math.min(200, Math.hypot(p.x - c.x, p.y - c.y)) : 200;
    }
    return sum;
  };
  assert.ok(miss(10) < miss(0));
});

test('화면: 끌어 쏘아 이기면 다음 상대로 이어지고, 지면 새 판이 된다', async () => {
  const random = Math.random;
  Math.random = () => 0.5; // 언제나 같은 땅, 바람 없음, 오차 없는 상대
  const page = await openPage(new URL('../', import.meta.url));
  try {
    const { $ } = page, twin = newGame(() => 0.5); // 화면 속 판과 똑같이 흐르는 판
    const pull = (angle, power) => { // 쏠 곳의 반대쪽으로 끈다. 캔버스는 400×400으로 보인다
      const a = angle * Math.PI / 180, l = power * 1.6, x = -Math.cos(a) * l * 400 / W, y = Math.sin(a) * l * 400 / H;
      page.drag($('board'), [[200, 200], [200 + x, 200 + y]]);
    };
    page.press('Enter');
    page.run(0.1);
    page.drag($('board'), [[200, 200], [203, 203]]);
    page.run(0.1);
    assert.match($('hud').textContent, /각도 50° · 세기 60/, '조금 끌다 놓으면 취소');
    while (!twin.won) {
      const a = solve(twin, 0);
      fire(twin, a.angle, a.power);
      settle(twin);
      pull(a.angle, a.power);
      page.run(6);
      if (twin.won) break;
      const foe = aim(twin);
      fire(twin, foe.angle, foe.power);
      settle(twin);
      page.run(4);
    }
    assert.ok(page.menuOpen());
    assert.equal($('title').textContent, '1번째 상대를 이겼어요');
    assert.equal(page.store.get('hill-cannon-best-v1'), '1');
    page.press('Enter');
    page.run(0.1);
    assert.ok(!page.menuOpen());
    assert.match($('hud').textContent, /이긴 상대 1 · 최고 1/);

    page.down('ArrowDown');
    page.run(3);
    page.up('ArrowDown');
    assert.match($('hud').textContent, /세기 20/);
    for (let i = 0; i < 20 && !page.menuOpen(); i++) { page.press('Space'); page.run(9); } // 코앞에만 쏜다
    assert.equal($('title').textContent, '대포가 부서졌어요');
    page.press('Enter');
    page.run(0.1);
    assert.match($('hud').textContent, /이긴 상대 0 · 최고 1/);
  } finally {
    page.close();
    Math.random = random;
  }
});
