import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/levels.js';
import { N, newGame, parse, span, slide, undo, carAt } from '../src/game.js';
import { seeded } from '../../../common/random.js';
import { openPage } from '../../../common/test/dom.js';

// 너비 우선 탐색. [[차, 자리], …]. 칸을 비트로 두어 규칙 코드와 다르게 센다
function solve({ cars }) {
  const masks = cars.map((c) => Array.from({ length: N - c.len + 1 }, (_, p) => {
    let m = 0n;
    for (let k = 0; k < c.len; k++) m |= 1n << BigInt(c.v ? (p + k) * N + c.line : c.line * N + p + k);
    return m;
  }));
  const queue = [{ s: cars.map((c) => c.at), back: null }], seen = new Set([queue[0].s.join()]);
  for (const node of queue) {
    const { s } = node;
    if (s[0] === N - cars[0].len) {
      const path = [];
      for (let n = node; n.back; n = n.back) path.unshift(n.move);
      return path;
    }
    const all = s.reduce((m, p, k) => m | masks[k][p], 0n);
    s.forEach((p, k) => {
      const others = all ^ masks[k][p];
      for (const d of [-1, 1]) for (let q = p + d; masks[k][q] !== undefined && !(others & masks[k][q]); q += d) {
        const next = s.with(k, q), id = next.join();
        if (!seen.has(id)) { seen.add(id); queue.push({ s: next, back: node, move: [k, q] }); }
      }
    });
  }
  return null;
}
const at = (text) => ({ ...newGame(0), cars: parse(text) });

test('모든 단계의 모양이 바르고, 최소 이동 수가 적어 둔 값과 같다', () => {
  assert.equal(new Set(LEVELS).size, 24);
  LEVELS.forEach((text, k) => {
    assert.match(text, /^([A-Z.]{6}\/){5}[A-Z.]{6}$/, `${k + 1}단계`);
    const { cars } = newGame(k), count = cars.reduce((n, c) => n + c.len, 0);
    assert.equal(count, text.replaceAll(/[./]/g, '').length, '차는 모두 곧고 이어져 있다');
    assert.ok(cars.every((c) => c.len === 2 || c.len === 3));
    assert.deepEqual([cars[0].id, cars[0].v, cars[0].line, cars[0].len], ['X', false, 2, 2]);
    assert.ok(!cars.some((c, i) => i && !c.v && c.line === 2), '내 줄에 다른 가로 차가 없다');
  });
  assert.deepEqual(LEVELS.map((_, k) => solve(newGame(k)).length), [4, 5, 5, 6, 7, 7, 8, 9, 9, 10, 11, 11, 12, 13, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]);
});

test('막힌 차를 뚫지 못하고 판 밖으로 나가지 못한다', () => {
  const game = at('....../.A..../XX..B./....B./.CCC../......');
  assert.deepEqual(span(game, 0), [0, 2]);
  assert.equal(slide(game, 0, 3), false);
  assert.equal(slide(game, 0, 4), false);
  assert.equal(slide(game, 0, 0), false, '제자리');
  assert.equal(slide(game, 0, -1), false);
  assert.equal(game.history.length, 0);
  assert.equal(carAt(game, 16), game.cars.findIndex((c) => c.id === 'B'));
});

test('같은 차를 이어 밀면 한 번, 제자리로 돌아오면 없던 일, 되돌리면 잡기 전 자리', () => {
  const game = at('....../....../XX..B./....B./....../AA....');
  const b = game.cars.findIndex((c) => c.id === 'B');
  slide(game, 0, 1);
  slide(game, 0, 2);
  assert.equal(game.history.length, 1);
  slide(game, b, 3);
  assert.equal(game.history.length, 2);
  slide(game, b, 2);
  assert.equal(game.history.length, 1);
  assert.ok(undo(game));
  assert.equal(game.cars[0].at, 0);
  assert.equal(undo(game), false);
  slide(game, b, 4);
  slide(game, 0, 4);
  assert.ok(game.over);
  assert.equal(undo(game), false);
  assert.equal(slide(game, 0, 0), false);
});

const folder = new URL('../', import.meta.url), KEY = 'packed-lot-best-v1';
const px = (cells) => cells / N * 400;
function pull(page, game, [k, to]) { // 차의 첫 칸 가운데를 잡아 끈다
  const c = game.cars[k], grab = (p) => (c.v ? [px(c.line + 0.5), px(p + 0.5)] : [px(p + 0.5), px(c.line + 0.5)]);
  page.drag(page.$('board'), [grab(c.at), grab(to)]);
  slide(game, k, to);
}
test('화면: 끌어서 깨면 저장하고 다음 단계로 간다', async () => {
  const store = new Map(), page = await openPage(folder, { store }), { $ } = page;
  try {
    page.tap($('start'));
    const game = newGame(0);
    for (const move of solve(game)) pull(page, game, move);
    page.press('Escape');
    page.run(2);
    page.press('Escape');
    assert.equal($('title').textContent, '1단계 완료');
    assert.equal($('message').textContent, '4번 만에 나왔어요');
    assert.equal(store.get(KEY), '1');
    page.run(1);
    page.tap($('start'));
    assert.match($('count').textContent, /^2단계\/24 · 0번/);
  } finally {
    page.close();
  }
});
test('화면: 반 칸 미만은 제자리, 막힌 데서 멈춤, 취소와 메뉴는 잡기 전 자리로', async () => {
  const page = await openPage(folder), { $ } = page;
  try {
    page.tap($('start'));
    const board = $('board'), game = newGame(0), k = game.cars.findIndex((c, i) => i && span(game, i)[1] > c.at && !c.v), c = game.cars[k], [, high] = span(game, k);
    const car = board.children[k], y = px(c.line + 0.5), x = px(c.at + 0.5), left = () => parseFloat(car.style.left) / 100 * N, home = () => Math.abs(left() - c.at) < 1e-9 && $('count').textContent.endsWith(' 0번');
    page.drag(board, [[x, y], [x + px(0.4), y]]);
    assert.ok(home());
    page.point(board, 'pointerdown', x, y);
    page.point(board, 'pointermove', x + 2000, y);
    assert.ok(Math.abs(left() - high) < 1e-9, '막힌 데까지만');
    page.point(board, 'pointerdown', x, y, 2); // 둘째 손가락
    page.point(board, 'pointerup', x, y, 2);
    assert.ok(Math.abs(left() - high) < 1e-9);
    page.point(board, 'lostpointercapture', x, y);
    assert.ok(home(), '취소');
    page.point(board, 'pointerdown', x, y);
    page.point(board, 'pointermove', x + px(1), y);
    page.press('Escape');
    assert.ok(home(), '메뉴');
    page.press('Escape');
    page.point(board, 'pointerup', x + px(1), y);
    assert.ok(home());
  } finally {
    page.close();
  }
});
test('화면: 키보드로 모든 차를 고르고, 잡아서 민다', async () => {
  const page = await openPage(folder), { $, document } = page;
  try {
    page.tap($('start'));
    const cars = $('board').children, seen = new Set([0]), game = newGame(0);
    assert.equal(document.activeElement, cars[0]);
    page.press('Enter');
    assert.equal(cars[0].ariaPressed, 'true');
    page.press('ArrowRight');
    assert.match($('note').textContent, span(game, 0)[1] > game.cars[0].at ? /밀기/ : /더 밀 수 없어요/);
    page.press('Enter');
    assert.equal(cars[0].ariaPressed, 'false');
    const k = game.cars.findIndex((_, i) => i && span(game, i)[0] < span(game, i)[1]), { v } = game.cars[k];
    cars[k].click();
    for (let i = 0; i < N; i++) page.press(v ? 'ArrowUp' : 'ArrowLeft');
    assert.equal($('note').textContent, '더 밀 수 없어요');
    page.press(v ? 'ArrowDown' : 'ArrowRight');
    assert.equal($('note').textContent, `${v ? '위아래로' : '왼쪽·오른쪽으로'} 밀기`, '다시 움직이면 막힘 안내가 남지 않는다');
    cars[k].click();
    assert.equal(cars[k].ariaPressed, 'false');
    const random = seeded(3), arrows = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
    for (let i = 0; i < 400; i++) {
      page.press(arrows[Math.floor(random() * 4)]);
      seen.add(cars.indexOf(document.activeElement));
    }
    assert.equal(seen.size, cars.length);
  } finally {
    page.close();
  }
});
