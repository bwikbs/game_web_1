import test from 'node:test';
import assert from 'node:assert/strict';
import { N, newGame, move, canMove } from '../src/game.js';
import { seeded } from '../../../common/random.js';
import { openPage } from '../../../common/test/dom.js';

const DIRS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
const LEFT = [0, 1, 2, 3], UP = [0, 4, 8, 12];
// spots의 칸에 values를 놓은 판. 0은 빈칸
function put(values, spots = values.map((_, i) => i)) {
  const game = newGame(seeded(1));
  game.tiles = values.flatMap((value, k) => (value ? [{ id: 100 + k, value, at: spots[k] }] : []));
  return game;
}
// 새로 나온 타일을 뺀 줄
const line = (game, spots) => spots.map((at) => game.tiles.find((t) => t.at === at && !t.fresh)?.value ?? 0);

test('밀면 끝부터 한 번씩만 합쳐진다', () => {
  for (const [values, dir, spots, want, score] of [
    [[2, 2, 2, 2], 'ArrowLeft', LEFT, [4, 4, 0, 0], 8],
    [[4, 2, 2, 0], 'ArrowLeft', LEFT, [4, 4, 0, 0], 4],
    [[2, 2, 2, 0], 'ArrowLeft', LEFT, [4, 2, 0, 0], 4],
    [[2, 2, 2, 0], 'ArrowRight', LEFT, [0, 0, 2, 4], 4],
    [[2, 0, 2, 2], 'ArrowUp', UP, [4, 2, 0, 0], 4],
    [[2, 2, 0, 2], 'ArrowDown', UP, [0, 0, 2, 4], 4],
  ]) {
    const game = put(values, spots);
    assert.ok(move(game, dir));
    assert.deepEqual(line(game, spots), want, `${values} ${dir}`);
    assert.equal(game.score, score);
    assert.equal(game.tiles.filter((t) => t.fresh).length, 1);
    for (const t of game.merged) assert.ok(game.tiles.some((k) => k.grown && k.at === t.at));
  }
});

test('움직이지 않으면 아무것도 바뀌지 않는다', () => {
  const game = put([2, 4, 2, 0]), look = () => game.tiles.map(({ id, value, at }) => [id, value, at]), before = look();
  assert.equal(move(game, 'ArrowLeft'), false);
  assert.equal(move(game, 'ArrowUp'), false);
  assert.deepEqual(look(), before);
  assert.equal(game.score, 0);
});

test('꽉 차도 짝이 있으면 이어지고, 없으면 끝난다', () => {
  const full = Array.from({ length: 16 }, (_, i) => ((i + (i >> 2)) % 2 ? 2 : 4));
  assert.equal(canMove(put(full).tiles), false);
  for (const [a, b] of [[14, 15], [11, 15]]) {
    const pair = [...full];
    pair[a] = pair[b] = 64;
    assert.equal(canMove(put(pair).tiles), true);
  }
  const wrap = [...full];
  wrap[3] = wrap[4] = 64;
  assert.equal(canMove(put(wrap).tiles), false, '줄 끝과 다음 줄 처음은 짝이 아니다');

  // 마지막 빈칸이 메워지며 끝난다
  const game = put([0, 8, 16, 32, 64, 128, 256, 512, 8, 16, 32, 64, 128, 256, 512, 1024]);
  assert.ok(move(game, 'ArrowLeft'));
  assert.ok(game.over);
  assert.equal(move(game, 'ArrowRight'), false);
});

test('2048을 만들면 이기고 계속할 수 있다', () => {
  const game = put([1024, 1024, 0, 0]);
  assert.ok(move(game, 'ArrowLeft'));
  assert.ok(game.won && !game.over);
  assert.ok(move(game, 'ArrowRight'));
});

test('무작위 200판: 타일이 겹치지 않고, 새 타일은 하나뿐이고, 언젠가 끝난다', () => {
  for (let seed = 0; seed < 200; seed++) {
    const random = seeded(seed), game = newGame(random);
    for (let turn = 0; !game.over; turn++) {
      assert.ok(turn < 20000);
      const before = game.score;
      if (!move(game, DIRS[Math.floor(random() * 4)])) continue;
      assert.equal(new Set(game.tiles.map((t) => t.at)).size, game.tiles.length);
      assert.ok(game.tiles.every((t) => t.at >= 0 && t.at < N * N));
      assert.equal(game.tiles.filter((t) => t.fresh).length, 1);
      assert.equal(game.score - before, game.tiles.filter((t) => t.grown).reduce((sum, t) => sum + t.value, 0));
    }
    assert.equal(game.tiles.length, 16);
  }
});

test('화면: 빠르게 이어 밀어도 남는 요소는 타일 수와 같다', async () => {
  const page = await openPage(new URL('../', import.meta.url));
  try {
    const { $, run, tap, press } = page;
    tap($('start'));
    for (let i = 0; i < 40; i++) press(DIRS[i % 4]);
    const tiles = () => $('board').querySelectorAll('.tile');
    run(0.2);
    assert.equal($('board').querySelectorAll('.gone').length, 0);
    assert.ok(tiles().every((el) => el.children.length === 1));
    const places = tiles().map((el) => el.style.transform);
    assert.equal(new Set(places).size, places.length);
    press('Escape');
    tap($('restart'));
    assert.equal(tiles().length, 2);
    assert.equal($('board').querySelectorAll('.hole').length, 16);
  } finally {
    page.close();
  }
});
