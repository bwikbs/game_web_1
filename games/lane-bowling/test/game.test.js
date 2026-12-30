import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, roll, update, step, score, standing, marks, MAX_ROLL, END_Z } from '../src/game.js';
import { seeded } from '../../../common/random.js';

const zeros = (n) => Array(n).fill(0);
const THROW = { x: 0, aim: 0, power: 0.7, spin: 0 };
// 한 번 던져 끝까지 굴린다. 쓰러뜨린 수를 돌려준다
function bowl(game, options) {
  assert.ok(roll(game, { ...THROW, ...options }));
  while (game.rolling) step(game);
  return game.rolls.at(-1);
}

test('채점: 끝까지 친 판', () => {
  const total = (rolls) => { const s = score(rolls); assert.ok(s.over && s.frames.length === 10); return s.total; };
  assert.equal(total(Array(12).fill(10)), 300);
  assert.equal(total([...Array(10).fill([9, 1]).flat(), 9]), 190);
  assert.equal(total(zeros(20)), 0);
  assert.equal(total([4, 6, 5, 2, ...zeros(16)]), 22);
  assert.equal(total([0, 10, 3, 0, ...zeros(16)]), 16); // 0 뒤의 10은 스페어
  assert.equal(total([10, 3, 4, ...zeros(16)]), 24);
});

test('채점: 10프레임의 추가 투구', () => {
  const last = (...rolls) => score([...zeros(18), ...rolls]);
  for (const [rolls, sum] of [[[10, 10, 10], 30], [[10, 4, 6], 20], [[4, 6, 10], 20], [[4, 3], 7]]) {
    assert.deepEqual([last(...rolls).total, last(...rolls).over], [sum, true]);
    assert.equal(last(...rolls.slice(0, -1)).over, false);
  }
});

test('채점: 정해지지 않은 프레임은 null이고 합계는 정해진 데까지다', () => {
  const totals = (rolls) => score(rolls).frames.map((f) => f.total);
  assert.deepEqual(totals([3, 4, 10]), [7, null]);
  assert.deepEqual(totals([10, 10, 3]), [23, null, null]);
  assert.deepEqual(totals([5, 5]), [null]);
  assert.deepEqual(totals([5]), [null]);
  assert.equal(score([3, 4, 10, 5]).total, 7);
  assert.deepEqual(score([]), { frames: [], total: 0, over: false });
});

test('standing: 다음 투구 앞에 서 있는 핀', () => {
  for (const [rolls, pins] of [[[], 10], [[0], 10], [[3], 7], [[3, 7], 10], [[0, 10], 10], [[10], 10], [[3, 4], 10], [[10, 6], 4]]) assert.equal(standing(rolls), pins, `${rolls}`);
  for (const [rolls, pins] of [[[10], 10], [[10, 10], 10], [[10, 4], 6], [[10, 0], 10], [[4, 6], 10], [[4], 6], [[0], 10], [[0, 10], 10]]) assert.equal(standing([...zeros(18), ...rolls]), pins, `10프레임 ${rolls}`);
});

test('marks: 투구를 기호로', () => {
  for (const [rolls, text] of [[[10], 'X'], [[4, 6], '4/'], [[0, 10], '–/'], [[4, 3], '43'], [[0, 0], '––'], [[10, 10, 10], 'XXX'], [[10, 4, 6], 'X4/'], [[4, 6, 10], '4/X'], [[10, 0, 10], 'X–/'], [[10, 10, 3], 'XX3'], [[], '']]) assert.equal(marks(rolls).join(''), text);
});

test('도랑에 빠지면 0이고 핀은 그대로다. 핀이 멎기를 기다리지 않고 끝난다', () => {
  const game = newGame(seeded(1)), before = structuredClone(game.pins);
  roll(game, { ...THROW, x: 0.42, aim: 1 });
  while (game.rolling) {
    step(game);
    assert.deepEqual(game.rolling ? game.pins : before, before);
  }
  assert.ok(game.ball.gutter && game.ball.z < END_Z + 0.1);
  assert.deepEqual(game.rolls, [0]);
  assert.ok(game.pins.every((p) => !p.down));
});

test('무작위 60투구: 제때 끝나고 0~남은 핀 수이며, 쓰러진 때와 방향이 맞다', () => {
  const random = seeded(5);
  let game = newGame(random);
  for (let i = 0; i < 60; i++) {
    if (game.over) game = newGame(random);
    const left = standing(game.rolls);
    assert.equal(game.pins.filter((p) => !p.gone).length, left);
    roll(game, { x: (random() - 0.5) * 0.84, aim: random() - 0.5, power: random(), spin: random() * 2 - 1 });
    let pins = game.pins;
    while (game.rolling) {
      step(game);
      assert.ok(game.time <= MAX_ROLL + 0.01);
      for (const p of pins) {
        assert.ok([p.x, p.z, p.vx, p.vz, p.dir].every(Number.isFinite));
        if (p.down && !p.gone) assert.ok(p.at >= 0 && p.at <= game.time && Math.abs(p.dir) <= Math.PI);
      }
    }
    const n = game.rolls.at(-1);
    assert.ok(Number.isInteger(n) && n >= 0 && n <= left, `${n}/${left}`);
  }
});

test('핀은 공이 미는 쪽으로 쓰러진다', () => {
  const game = newGame(seeded(3)), [head] = game.pins;
  roll(game, THROW);
  while (!head.down) step(game);
  assert.ok(Math.sin(head.dir) > 0.8 && Math.abs(head.at - game.time) < 1e-9);
});

test('비껴 맞히면 정면보다 스트라이크가 많다', () => {
  const strikes = (x) => Array.from({ length: 40 }, (_, seed) => bowl(newGame(seeded(seed)), { x })).filter((n) => n === 10).length;
  const middle = strikes(0), pocket = strikes(0.08);
  assert.ok(pocket > middle + 5, `${pocket} ${middle}`);
});

test('두 번째 투구에서 앞서 쓰러진 핀은 다시 세지 않는다', () => {
  let seen = 0;
  for (let seed = 0; seed < 20; seed++) {
    const game = newGame(seeded(seed)), first = bowl(game, { x: 0.2 });
    if (first === 10) continue;
    seen++;
    assert.equal(game.pins.filter((p) => !p.gone).length, 10 - first);
    const second = bowl(game, { x: 0.2 }); // 같은 자리는 거의 비어 있다
    assert.ok(second <= 10 - first);
    assert.ok(game.pins.every((p) => !p.down), '프레임이 끝나면 새로 놓는다');
  }
  assert.ok(seen > 5);
});

test('굴러가는 동안과 끝난 뒤에는 던질 수 없다', () => {
  const game = newGame(seeded(2));
  roll(game, THROW);
  assert.equal(roll(game, THROW), false);
  while (game.rolling) update(game, 1 / 60);
  while (!game.over) bowl(game, { x: 0.1 });
  assert.equal(roll(game, THROW), false);
  assert.equal(score(game.rolls).frames.length, 10);
});

test('fps가 달라도 같은 결과다', () => {
  const ends = [30, 60, 144].map((fps) => {
    const game = newGame(seeded(4));
    roll(game, { ...THROW, x: 0.1, spin: -0.5 });
    while (game.rolling) update(game, 1 / fps);
    return [game.rolls[0], game.ball.x, game.ball.z];
  });
  for (const e of ends) assert.deepEqual(e, ends[0]);
});
