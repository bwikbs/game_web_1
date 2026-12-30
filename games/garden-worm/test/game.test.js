import test from 'node:test';
import assert from 'node:assert/strict';
import { seeded } from '../../../common/random.js';
import { newGame, update, step, turn, score, interval, N } from '../src/game.js';

const cell = (x, y) => y * N + x;
const make = (state = {}) => Object.assign(newGame(seeded(1)), { fruit: 0 }, state); // 열매는 구석에 치워 둔다

test('한 칸 안에 위·왼쪽을 눌러도 두 칸에 걸쳐 꺾는다', () => {
  const game = make(), [x, y] = [6, N >> 1];
  assert.equal(game.body[0], cell(x, y));
  assert.ok(turn(game, 'ArrowUp'));
  assert.ok(turn(game, 'ArrowLeft'));
  step(game);
  assert.equal(game.body[0], cell(x, y - 1));
  step(game);
  assert.equal(game.body[0], cell(x - 1, y - 1));
  assert.ok(!game.over);
});

test('반대와 같은 방향은 거르고 두 개까지만 줄 세운다', () => {
  const game = make();
  assert.equal(turn(game, 'ArrowLeft'), false);
  assert.equal(turn(game, 'ArrowRight'), false);
  assert.equal(turn(game, 'Space'), false);
  assert.ok(turn(game, 'ArrowUp'));
  assert.equal(turn(game, 'ArrowDown'), false, '줄의 끝과 견준다');
  assert.ok(turn(game, 'ArrowRight'));
  assert.equal(turn(game, 'ArrowUp'), false);
  assert.deepEqual(game.queue, ['ArrowUp', 'ArrowRight']);
});

test('꼬리가 비우는 칸으로는 들어가고, 먹는 순간에는 막힌다', () => {
  const body = [cell(5, 5), cell(5, 6), cell(6, 6), cell(6, 5)]; // 머리의 오른쪽이 꼬리
  const game = make({ body: [...body], dir: 'ArrowRight' });
  step(game);
  assert.ok(!game.over);
  assert.deepEqual(game.body, [cell(6, 5), cell(5, 5), cell(5, 6), cell(6, 6)]);
  const eating = make({ body: [...body], dir: 'ArrowRight', fruit: cell(6, 5) });
  step(eating);
  assert.ok(eating.over);
});

test('열매는 빈칸에만 놓이고 먹으면 길어진다', () => {
  for (let seed = 0; seed < 200; seed++) {
    const game = newGame(seeded(seed));
    assert.ok(game.fruit >= 0 && game.fruit < N * N && !game.body.includes(game.fruit));
    game.fruit = game.body[0] + 1;
    step(game);
    assert.equal(score(game), 1);
    assert.ok(game.fruit >= 0 && !game.body.includes(game.fruit));
  }
});

test('마지막 빈칸을 채우면 이긴다', () => {
  const path = Array.from({ length: N * N }, (_, i) => { const y = Math.floor(i / N), x = i % N; return cell(y % 2 ? N - 1 - x : x, y); });
  const game = make({ body: path.slice(0, -1).reverse(), dir: 'ArrowRight', fruit: path.at(-1) });
  assert.ok(update(Object.assign(game, { wait: 0.07 }), 0.1));
  assert.ok(game.over && game.won);
  assert.equal(game.body.length, N * N);
  assert.equal(game.fruit, -1);
  assert.equal(update(game, 0.1), false);
});

test('벽과 몸에 부딪히면 끝나고 몸은 그대로다', () => {
  for (const [dir, head] of [['ArrowUp', cell(3, 0)], ['ArrowDown', cell(3, N - 1)], ['ArrowLeft', cell(0, 3)], ['ArrowRight', cell(N - 1, 3)]]) {
    const game = make({ body: [head], dir });
    step(game);
    assert.ok(game.over && !game.won, dir);
    assert.deepEqual(game.body, [head]);
  }
  const body = [cell(5, 5), cell(5, 6), cell(6, 6), cell(6, 5), cell(6, 4)], game = make({ body, dir: 'ArrowRight' });
  step(game);
  assert.ok(game.over && !game.won);
});

test('긴 dt에도 interval만큼만 간다', () => {
  const game = make();
  let cells = 0;
  for (let i = 0; i < 8; i++) { const from = game.body[0]; update(game, 5); cells += game.body[0] - from; }
  assert.equal(cells, Math.floor(0.8 / interval(4)), '한 번에 0.1초까지만 센다');
  assert.ok(interval(5) < interval(4));
  assert.equal(interval(N * N), 0.075);
});
