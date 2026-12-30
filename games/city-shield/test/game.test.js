import test from 'node:test';
import assert from 'node:assert/strict';
import { seeded } from '../../../common/random.js';
import { newGame, update, step, fire, radius, waveOf, W, GROUND, CITY_X, BLAST, GROW, FADE } from '../src/game.js';

const STEP = 1 / 120;
const meteor = (x, y, vy = 0) => ({ at: 0, x0: x, x, y, vx: 0, vy });
const blast = (x, y, size = BLAST, age = GROW) => ({ x, y, size, age });
// 떨어질 유성이 없는 물결. 멀리 멈춰 있는 유성 하나가 물결이 끝나는 것을 막는다
const quiet = (state) => Object.assign(newGame(seeded(1)), { queue: [] }, state);
const FAR = () => meteor(5, 5);

test('요격탄은 느린 dt에서도 정확히 목표에서 터진다', () => {
  for (const dt of [1 / 144, 1 / 60, 0.1, 3]) {
    const game = quiet({ meteors: [FAR()] });
    assert.ok(fire(game, 401, 123));
    for (let i = 0; i < 1000 && !game.blasts.length; i++) update(game, dt);
    assert.deepEqual([game.blasts[0].x, game.blasts[0].y], [401, 123]);
    assert.equal(game.shots.length, 0);
  }
});

test('유성 하나가 여러 폭발에 닿아도 25점 한 번이다', () => {
  const game = quiet({ meteors: [meteor(200, 200), FAR()], blasts: [blast(200, 200), blast(210, 200), blast(200, 210)] });
  step(game);
  assert.equal(game.score, 25);
  assert.equal(game.meteors.length, 1);
  step(game);
  assert.equal(game.score, 25);
});

test('터진 유성의 폭발이 옆 유성을 터뜨린다', () => {
  const game = quiet({ meteors: [meteor(200, 200), meteor(224, 200), FAR()], blasts: [blast(196, 200, 6)] });
  step(game);
  assert.equal(game.score, 25, '처음 폭발은 옆 유성에 닿지 않는다');
  for (let i = 0; i < 120; i++) step(game);
  assert.equal(game.score, 50);
});

test('같은 스텝이면 요격이 착탄보다 먼저다', () => {
  const falling = () => [meteor(CITY_X[0], GROUND - 0.1, 100), FAR()];
  const saved = quiet({ meteors: falling(), blasts: [blast(CITY_X[0], GROUND)] });
  step(saved);
  assert.equal(saved.score, 25);
  assert.ok(saved.cities[0]);
  const lost = quiet({ meteors: falling() });
  step(lost);
  assert.equal(lost.score, 0);
  assert.deepEqual(lost.cities, [false, true, true, true, true, true]);
  assert.ok(lost.blasts[0].harmless);
});

test('땅에 떨어진 폭발은 유성을 막지 않는다', () => {
  const game = quiet({ meteors: [meteor(100, 540), FAR()], blasts: [{ ...blast(100, 540), harmless: true }] });
  step(game);
  assert.equal(game.score, 0);
  assert.equal(game.meteors.length, 2);
});

test('탄이 없고 무너진 도시를 노려도 물결이 끝나고 보너스를 준다', () => {
  const game = quiet({ ammo: 0, cities: [true, false, true, false, false, false], queue: [meteor(CITY_X[1], 500, 100)] });
  assert.equal(fire(game, 100, 100), false);
  for (let i = 0; i < 1000 && !game.pause; i++) step(game);
  assert.deepEqual(game.bonus, { cities: 200, ammo: 0 });
  assert.equal(game.score, 200);
  game.ammo = 3;
  assert.equal(fire(game, 100, 100), false, '물결 사이에는 쏘지 못한다');
  for (let i = 0; i < 260 && game.wave === 1; i++) step(game);
  assert.equal(game.wave, 2);
  assert.equal(game.ammo, waveOf(2).ammo);
  assert.equal(game.queue.length + game.meteors.length, waveOf(2).count);
  assert.equal(game.bonus, null);
});

test('남은 탄은 5점씩이다', () => {
  const game = quiet({ ammo: 7 });
  step(game);
  assert.deepEqual(game.bonus, { cities: 600, ammo: 35 });
  assert.equal(game.score, 635);
});

test('도시가 모두 무너지면 끝난다', () => {
  const game = quiet({ cities: [false, false, false, false, false, true], meteors: [meteor(CITY_X[5] + 10, GROUND - 0.1, 100), FAR()] });
  update(game, 0.1);
  assert.ok(game.over);
  assert.equal(fire(game, 100, 100), false);
});

test('쏘지 않으면 언제나 끝난다', () => {
  for (let seed = 0; seed < 20; seed++) {
    const game = newGame(seeded(seed));
    for (let i = 0; i < 600 * 60 && !game.over; i++) update(game, 1 / 60);
    assert.ok(game.over, `시드 ${seed}`);
  }
});

test('화면 밖과 땅 아래를 겨누면 안쪽으로 당긴다', () => {
  const game = quiet({ meteors: [FAR()] });
  fire(game, W + 50, GROUND + 30);
  fire(game, -5, -5);
  assert.deepEqual(game.shots.map((s) => s.to), [{ x: W, y: GROUND - 40 }, { x: 0, y: 0 }]);
});

test('폭발은 커졌다가 0으로 줄어든다', () => {
  assert.equal(radius(blast(0, 0, BLAST, 0)), 0);
  assert.equal(radius(blast(0, 0)), BLAST);
  assert.equal(radius(blast(0, 0, BLAST, GROW + FADE + 1)), 0);
});

test('fps가 달라도 같은 스텝 수면 결과가 같다', () => {
  const total = 1200; // 10초
  const [a, ...others] = [20, 60, 144].map((fps) => {
    const game = newGame(seeded(9));
    for (const x of CITY_X) fire(game, x, 300);
    let steps = 0;
    for (let i = 0; i < fps * 10 - 1; i++) {
      const before = game.rest;
      update(game, 1 / fps);
      steps += Math.round((before + 1 / fps - game.rest) / STEP);
    }
    assert.ok(steps > total - 20 && steps <= total);
    for (; steps < total; steps++) step(game);
    const { random, rest, ...state } = game;
    return state;
  });
  for (const b of others) assert.deepEqual(b, a);
});
