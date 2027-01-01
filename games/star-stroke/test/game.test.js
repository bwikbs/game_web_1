import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/levels.js';
import { newGame, visit, undo, here, lineTo, stuck } from '../src/game.js';
import { seeded } from '../../../common/random.js';
import { openPage } from '../../../common/test/dom.js';

// 지나는 별들의 차례. 막힌 (별, 그은 선들)을 외워 두고 다시 보지 않는다
function solve({ lines, stars }) {
  const full = (1 << lines.length) - 1, dead = new Set();
  const go = (at, mask) => {
    if (mask === full) return [at];
    const id = mask * 16 + at;
    if (dead.has(id)) return null;
    for (let k = 0; k < lines.length; k++) {
      if (mask >> k & 1) continue;
      const { a, b, one } = lines[k], to = a === at ? b : b === at && !one ? a : -1;
      const rest = to < 0 ? null : go(to, mask | 1 << k);
      if (rest) return [at, ...rest];
    }
    dead.add(id);
    return null;
  };
  for (const s of stars) { const path = go(s, 0); if (path) return path; }
  return null;
}
function at(n, text) { // 시험용 판
  LEVELS.push([n, text]);
  try { return newGame(LEVELS.length - 1); } finally { LEVELS.pop(); }
}

test('모든 단계: 이웃한 별만 잇고, 겹치거나 엇갈리는 선이 없고, 한붓에 그려진다', () => {
  assert.equal(LEVELS.length, 24);
  LEVELS.forEach(([n], k) => {
    const game = newGame(k), seen = new Set(), middles = new Set();
    for (const { a, b } of game.lines) {
      const dx = Math.abs(a % n - b % n), dy = Math.abs(Math.floor(a / n) - Math.floor(b / n));
      assert.ok(a !== b && dx <= 1 && dy <= 1 && Math.max(a, b) < n * n, `${k + 1}단계 ${a}-${b}`);
      seen.add(`${Math.min(a, b)},${Math.max(a, b)}`);
      middles.add(`${a % n + b % n},${Math.floor(a / n) + Math.floor(b / n)}`);
    }
    assert.equal(seen.size, game.lines.length);
    assert.equal(middles.size, game.lines.length, '엇갈리는 대각선은 가운데가 같다');
    assert.equal(game.lines.some((l) => l.one), k >= 15);
    const path = solve(game);
    assert.ok(path, `${k + 1}단계`);
    path.forEach((s, i) => assert.equal(visit(game, s), i ? 'line' : 'start'));
    assert.ok(game.over);
  });
});

test('지난 선, 없는 선, 화살표 반대로는 가지 못한다', () => {
  const game = at(3, 'a>b bc be');
  assert.equal(visit(game, 1), 'start');
  assert.equal(lineTo(game, 0), -1);
  assert.equal(visit(game, 0), 'start', '긋기 전에는 시작 별이 바뀐다');
  assert.equal(visit(game, 1), 'line');
  assert.equal(visit(game, 0), '');
  assert.equal(visit(game, 2), 'line');
  assert.equal(here(game), 2);
  assert.equal(visit(game, 4), '');
  assert.equal(visit(game, 1), '', '지난 선');
  assert.ok(stuck(game) && !game.over);
});

test('되돌리기: 선을 하나씩, 마지막에는 시작 별까지. 다 그리면 바뀌지 않는다', () => {
  const game = at(3, 'ab bc');
  for (const s of [0, 1]) visit(game, s);
  assert.ok(undo(game) && undo(game));
  assert.equal(undo(game), false);
  assert.deepEqual([game.trail, game.drawn], [[], []]);
  for (const s of [0, 1, 2]) visit(game, s);
  assert.ok(game.over);
  assert.equal(undo(game), false);
  assert.equal(visit(game, 1), '');
});

const folder = new URL('../', import.meta.url), KEY = 'star-stroke-best-v1';
const spot = (n, s) => [(s % n + 0.5) / n * 400, (Math.floor(s / n) + 0.5) / n * 400];
test('화면: 한 번에 끌어 그리면 저장하고 다음 단계로 간다', async () => {
  const store = new Map(), page = await openPage(folder, { store }), { $ } = page;
  try {
    page.tap($('start'));
    page.drag($('board'), solve(newGame(0)).map((s) => spot(3, s)));
    page.run(2);
    assert.equal($('title').textContent, '1단계 완료');
    assert.equal(store.get(KEY), '1');
    page.tap($('start'));
    assert.match($('count').textContent, /^2단계\/24/);
    for (const s of solve(newGame(1))) page.tap($('board'), ...spot(3, s)); // 차례로 눌러도 된다
    page.press('Escape');
    page.run(2);
    page.press('Escape');
    assert.equal($('title').textContent, '2단계 완료');
  } finally {
    page.close();
  }
});
test('화면: 별 근처를 스치면 잇지 않고, 둘째 손가락은 끌기를 망치지 않는다', async () => {
  const page = await openPage(folder), { $ } = page; // 1단계: be bf eh ei fi hi
  try {
    page.tap($('start'));
    const board = $('board'), [x, y] = spot(3, 4), left = () => Number($('count').textContent.match(/남은 선 (\d+)/)[1]);
    page.point(board, 'pointerdown', x, y, 1);
    page.point(board, 'pointermove', x + 10, y + 5, 1);
    assert.equal(left(), 6, '손떨림');
    page.point(board, 'pointermove', x + 400 / 3 * 0.6, y + 400 / 3 * 0.6, 1);
    assert.equal(left(), 6, '별 사이');
    page.point(board, 'pointerdown', ...spot(3, 1), 2);
    page.point(board, 'pointerup', ...spot(3, 1), 2);
    assert.equal(left(), 6);
    page.point(board, 'pointermove', ...spot(3, 8), 1);
    assert.equal(left(), 5);
    page.press('Escape');
    page.press('Escape');
    page.point(board, 'pointermove', ...spot(3, 7), 1);
    assert.equal(left(), 5, '멈췄다 이으면 다시 대야 한다');
    page.press('KeyZ');
    assert.equal(left(), 6);
    page.press('KeyZ');
    page.drag(board, [spot(3, 1), spot(3, 7)]); // 빠르게 끌어 가운데 별을 건너뛰어도
    assert.equal(left(), 4);
  } finally {
    page.close();
  }
});
test('화면: 방향키와 누르기만으로 그려서 깬다', async () => {
  const store = new Map(), page = await openPage(folder, { store }), { $, document } = page;
  try {
    page.tap($('start'));
    const game = newGame(0), spin = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'], random = seeded(5);
    const focused = () => game.stars[$('board').children.indexOf(document.activeElement) - 1]; // 맨 앞은 svg
    for (const s of solve(game)) {
      for (let i = 0; i < 500 && focused() !== s; i++) page.press(spin[Math.floor(random() * 4)]);
      assert.equal(focused(), s);
      page.press('Enter');
    }
    assert.equal(store.get(KEY), '1');
  } finally {
    page.close();
  }
});
test('화면: 손가락이 치우치고 모퉁이를 둥글게 돌아도 지나간 별이 이어진다', async () => {
  const store = new Map(), page = await openPage(folder, { store }), { $ } = page, random = seeded(11);
  try {
    for (let k = 0; k < 10; k++) {
      page.tap($('start'));
      const game = newGame(k), cell = 400 / game.n, angle = random() * Math.PI * 2;
      const path = solve(game).map((s) => spot(game.n, s).map((v, i) => v + 0.18 * cell * (i ? Math.sin(angle) : Math.cos(angle))));
      const round = path.slice(1).flatMap((b, i) => [0.25, 0.75].map((t) => path[i].map((v, j) => v + (b[j] - v) * t)));
      page.drag($('board'), [path[0], ...round, path.at(-1)]);
      assert.equal(store.get(KEY), String(k + 1), `${k + 1}단계`);
      page.run(2);
    }
  } finally {
    page.close();
  }
});
