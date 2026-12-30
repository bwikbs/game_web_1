import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, update, step, ROAD, GATE_AT, HALF, LAPS, START_TIME, BONUS } from '../src/game.js';

const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// 길을 따라가는 봇. top은 최고 속력, grip은 굽은 곳에서 쓰는 옆 가속도, way가 -1이면 거꾸로 간다
function drive(game, top, grip, way = 1) {
  const n = ROAD.length, look = ROAD[(game.near + way * Math.round(5 + game.speed * 0.28) + n) % n];
  const e = angle(Math.atan2(look.z - game.z, look.x - game.x) - game.heading);
  let limit = top;
  for (let k = 0; k < 50; k++) {
    const bend = Math.abs(ROAD[(game.near + way * k + n) % n].bend);
    if (bend > 1e-4) limit = Math.min(limit, Math.sqrt(grip / bend + 50 * Math.max(0, k * 2 - 4)));
  }
  step(game, { steer: Math.max(-1, Math.min(1, e * 4)), gas: game.speed < limit ? 1 : 0, brake: game.speed > limit + 2 ? 1 : 0 });
}
const still = { steer: 0, gas: 0, brake: 0 };

test('도로: 닫혀 있고 간격이 고르며, 급하게 꺾이거나 다른 구간과 붙지 않는다', () => {
  const n = ROAD.length;
  ROAD.forEach((r, i) => {
    const next = ROAD[(i + 1) % n];
    assert.ok(Math.abs(Math.hypot(next.x - r.x, next.z - r.z) - 2) < 0.02);
    assert.ok(Math.abs(Math.hypot(r.dx, r.dz) - 1) < 1e-9);
    assert.ok(1 / Math.abs(r.bend || 1e-9) > HALF * 2);
    for (let j = i + 40; j < n && i + n - j >= 40; j++) assert.ok(Math.hypot(ROAD[j].x - r.x, ROAD[j].z - r.z) > 30);
  });
  assert.equal(GATE_AT[0], 0);
});

test('잘 달리면 시간 안에 완주하고, 느리면 시간이 다 된다', () => {
  const fast = newGame(), slow = newGame();
  while (!fast.over) { drive(fast, 58, 22); assert.ok(Math.abs(fast.side) < HALF); }
  assert.ok(fast.won && fast.lap === LAPS + 1 && fast.time > 100 && fast.time < 130 && fast.left > 0, `${fast.time}`);
  while (!slow.over) drive(slow, 36, 10);
  assert.ok(!slow.won && slow.left === 0 && slow.lap === 2);
});

test('거꾸로 가면 바퀴와 시간이 늘지 않는다', () => {
  const game = newGame();
  drive(game, 40, 22); // 앞으로 조금
  game.heading += Math.PI;
  while (!game.over) drive(game, 40, 22, -1);
  assert.deepEqual([game.lap, game.gate], [0, 0]);
  assert.ok(Math.abs(game.time - START_TIME) < 0.02);
});

test('출발선을 앞뒤로 넘나들어도 한 번만 센다', () => {
  const game = newGame();
  for (let i = 0; i < 6; i++) {
    const { near } = game, at = ROAD[i % 2 ? ROAD.length - 4 : 3];
    Object.assign(game, { x: at.x, z: at.z });
    step(game, still);
    assert.notEqual(game.near, near);
  }
  assert.deepEqual([game.lap, game.gate], [1, 1]);
  assert.ok(game.left < START_TIME);
});

test('통과 지점마다 시간을 더하고, 마지막 바퀴를 마치면 이긴다', () => {
  const game = newGame();
  const events = [];
  let sum = 0;
  while (!game.over) {
    const { left } = game;
    drive(game, 58, 22);
    if (game.event) { events.push(game.event); sum += Math.round(game.left - left); }
    game.event = '';
  }
  assert.equal(events.length, LAPS * GATE_AT.length + 1);
  assert.equal(events.filter((e) => e === 'lap').length, LAPS + 1);
  assert.equal(sum, (events.length - 2) * BONUS); // 처음 출발과 완주에는 주지 않는다
});

test('멈춰 있으면 돌지 않고, 가만히 있으면 25초에 끝난다', () => {
  const game = newGame(), { heading, x, z } = game;
  while (!game.over) step(game, { steer: 1, gas: 0, brake: 0 });
  assert.deepEqual([game.heading, game.x, game.z, game.won], [heading, x, z, false]);
  assert.ok(Math.abs(game.time - START_TIME) < 0.02);
});

test('핸들을 오른쪽으로 꺾으면 오른쪽으로 간다', () => {
  const game = newGame();
  for (let i = 0; i < 120; i++) step(game, { steer: 1, gas: 1, brake: 0 });
  assert.ok(game.side > 0.5 && angle(game.heading) > 0);
});

test('길 밖에서는 느려진다', () => {
  const on = Object.assign(newGame(), { speed: 50 }), off = Object.assign(newGame(), { speed: 50 });
  off.x -= ROAD.at(-4).dz * 15;
  off.z += ROAD.at(-4).dx * 15;
  for (let i = 0; i < 60; i++) for (const game of [on, off]) step(game, { steer: 0, gas: 1, brake: 0 });
  assert.ok(off.side > HALF && off.speed < on.speed - 10);
});

test('길에서 멀리 벗어나면 도로 가운데로 돌아온다', () => {
  const game = Object.assign(newGame(), { speed: 40, heading: Math.PI / 2 });
  let far = 0;
  for (let i = 0; i < 120 * 20 && !(far > 40 && game.speed === 0); i++) { step(game, { steer: 0, gas: 1, brake: 0 }); far = Math.max(far, Math.abs(game.side)); }
  const r = ROAD[game.near];
  assert.ok(far > 40 && far <= 45);
  assert.deepEqual([game.speed, game.side, game.x, game.z], [0, 0, r.x, r.z]);
});

test('fps가 달라도 같은 자리에 있다', () => {
  const ends = [30, 60, 144].map((fps) => {
    const game = newGame(), input = { steer: 0.1, gas: 1, brake: 0 };
    for (let i = 0; i < fps * 3; i++) update(game, 1 / fps, input);
    while (game.time < 3.05 - 1e-9) step(game, input); // 남은 rest의 차이를 맞춘다
    return [game.x, game.z];
  });
  for (const e of ends) assert.deepEqual(e, ends[0]);
});
