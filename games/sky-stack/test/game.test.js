import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, update, drop, score, speedAt, SIZE, REACH } from '../src/game.js';
import { seeded } from '../../../common/random.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);
// 아래층에서 off만큼 어긋난 자리에 멈춘다
function dropAt(game, off) {
  const { axis } = game.moving;
  game.moving[axis] = game.layers.at(-1)[axis] + off;
  return drop(game);
}

test('잘리면 겹친 구간이 남고 조각은 넘친 쪽에 생긴다', () => {
  for (const off of [0.8, -0.8]) {
    const game = newGame(), { kind, piece } = dropAt(game, off), top = game.layers.at(-1), side = Math.sign(off);
    assert.equal(kind, 'cut');
    near(top.x, (Math.max(-1.5, off - 1.5) + Math.min(1.5, off + 1.5)) / 2);
    near(top.w, SIZE - 0.8);
    near(top.d, SIZE);
    near(piece.w, 0.8);
    near(piece.x, side * (1.5 + 0.4));
    near(piece.x - side * piece.w / 2, top.x + side * top.w / 2); // 맞닿아 있다
    assert.deepEqual([game.moving.w, game.moving.d, game.moving.x], [top.w, top.d, top.x], '다음 판은 남은 크기다');
  }
});

test('0.1 안이면 꼭 맞은 것이고 아래층과 같은 자리에 놓인다', () => {
  const game = newGame();
  assert.deepEqual(dropAt(game, 0.09), { kind: 'perfect', piece: null });
  assert.deepEqual(game.layers[1], game.layers[0]);
  assert.equal(dropAt(game, 0.11).kind, 'cut');
});

test('세 번 연속부터 넓어지고 처음 크기를 넘지 않는다. 잘리면 다시 센다', () => {
  const game = newGame();
  dropAt(game, 0.5);
  dropAt(game, 0.5);
  dropAt(game, 0);
  dropAt(game, 0);
  near(game.layers.at(-1).w, 2.5);
  dropAt(game, 0);
  near(game.layers.at(-1).w, 2.7);
  near(game.layers.at(-1).d, 2.7);
  for (let i = 0; i < 5; i++) dropAt(game, 0);
  assert.deepEqual([game.layers.at(-1).w, game.layers.at(-1).d], [SIZE, SIZE]);
  dropAt(game, 1);
  assert.equal(game.streak, 0);
});

test('겹치지 않으면 끝나고 더 놓을 수 없다', () => {
  const game = newGame(), { kind, piece } = dropAt(game, SIZE);
  assert.equal(kind, 'miss');
  assert.deepEqual(piece, { x: SIZE, z: 0, w: SIZE, d: SIZE });
  assert.ok(game.over);
  assert.equal(score(game), 0);
  assert.equal(drop(game), null);
  const before = structuredClone(game);
  update(game, 0.1);
  assert.deepEqual(game, before);
});

test('축이 번갈아 바뀌고 범위 안에서 되돌아온다', () => {
  const game = newGame();
  for (const axis of ['x', 'z', 'x', 'z']) {
    assert.equal(game.moving.axis, axis);
    assert.equal(game.moving[axis], -REACH);
    dropAt(game, 0);
  }
  for (const dt of [1 / 144, 1 / 20, 10]) {
    const { moving } = newGame(), turns = new Set(), g = { ...newGame(), moving };
    for (let i = 0; i < 2000; i++) {
      update(g, dt);
      assert.ok(Math.abs(moving.x) <= REACH);
      turns.add(moving.dir);
    }
    assert.equal(turns.size, 2);
  }
  assert.ok(speedAt(500) === 7.5 && speedAt(0) === 3);
});

test('무작위 300판: 크기가 0보다 크고, 조각과 남은 판을 더하면 원래 크기다', () => {
  const random = seeded(1);
  for (let n = 0; n < 300; n++) {
    const game = newGame();
    while (!game.over && score(game) < 200) {
      const { w, d, axis } = game.moving, { kind, piece } = dropAt(game, (random() - 0.5) * (random() < 0.7 ? 0.2 : 1.5)), top = game.layers.at(-1);
      assert.ok(top.w > 0 && top.d > 0 && top.w <= SIZE && top.d <= SIZE);
      if (kind === 'cut') near(axis === 'x' ? piece.w + top.w : piece.d + top.d, axis === 'x' ? w : d);
    }
  }
});
