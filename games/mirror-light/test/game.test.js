import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/levels.js';
import { newGame, parse, shine, flip, undo, isMirror } from '../src/game.js';
import { openPage } from '../../../common/test/dom.js';

// 빛이 처음 만나는 거울의 방향을 그때그때 정해 보는 탐색. 뒤집은 거울이 가장 적은 답을 돌려준다
function solve({ n, row, cells, gems }) {
  const set = new Map();
  let best = null;
  const go = (x, y, dx, dy, lit) => {
    for (;;) {
      x += dx;
      y += dy;
      const i = y * n + x, c = cells[i];
      if (x < 0 || y < 0 || x >= n || y >= n || c === '#') break;
      lit = [...lit, i];
      if (c !== 'Z' && c !== 'N') continue;
      for (const m of set.has(i) ? [set.get(i)] : ['Z', 'N']) {
        const fresh = !set.has(i);
        set.set(i, m);
        if (m === 'Z') go(x, y, -dy, -dx, lit); else go(x, y, dy, dx, lit);
        if (fresh) set.delete(i);
      }
      return;
    }
    if (!gems.every((g) => lit.includes(g))) return;
    const flips = [...set].filter(([i, m]) => cells[i] !== m).map(([i]) => i);
    if (!best || flips.length < best.length) best = flips;
  };
  go(-1, row, 1, 0, []);
  return best;
}
const at = (text) => ({ ...newGame(0), ...parse(text) });

test('모든 단계의 모양이 바르고, 최소 뒤집기 수가 적어 둔 값과 같다', () => {
  assert.equal(LEVELS.length, 24);
  LEVELS.forEach((text, k) => {
    const game = newGame(k);
    assert.ok(text.split('/').every((r) => r.length === game.n + 1 && /^[> ][ZN#*.]+$/.test(r)), `${k + 1}단계`);
    assert.equal(text.split('>').length, 2);
    assert.ok(game.gems.length > 0);
  });
  assert.deepEqual(LEVELS.map((_, k) => solve(newGame(k)).length), [1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 6]);
});

test('거울의 네 방향: /는 오른쪽→위, N은 오른쪽→아래, 반대도 같다', () => {
  const path = (text) => shine(at(text)).points;
  assert.deepEqual(path(' ..N/>..Z/ ...').slice(-3), [[2, 1], [2, 0], [1.5 - 2, 0]]); // 오른→위→왼
  assert.deepEqual(path('>..N/ ..Z/ ...').slice(-3), [[2, 0], [2, 1], [-0.5, 1]]); // 오른→아래→왼
  assert.deepEqual(path(' .Z./>.Z./ ...').slice(-3), [[1, 1], [1, 0], [2.5, 0]]); // 위→오른
  assert.deepEqual(path('>.N./ .N./ ...').slice(-3), [[1, 0], [1, 1], [2.5, 1]]); // 아래→오른
  assert.deepEqual(path(' N.N/ .../>..Z').slice(-4), [[2, 2], [2, 0], [0, 0], [0, -0.5]]); // 왼→위
  assert.deepEqual(path(' Z.N/ .../>..Z').slice(-4), [[2, 2], [2, 0], [0, 0], [0, 2.5]]); // 왼→아래
});

test('바위는 막고 수정은 지나가며, 같은 칸을 두 번 지나도 끝난다', () => {
  const { points, lit } = shine(at('>.*#/ .../ ...'));
  assert.deepEqual(points, [[-1, 0], [1.5, 0]]);
  assert.deepEqual([...lit], [0, 1]);
  const cross = shine(at(' .Z.N/>.*.Z/ .N.Z/ ....')); // 수정이 있는 칸과 오른쪽 거울을 두 번 지난다
  assert.deepEqual(cross.points, [[-1, 1], [3, 1], [3, 0], [1, 0], [1, 2], [3, 2], [3, 1], [3.5, 1]]);
  assert.equal(cross.lit.size, 10);
});

test('뒤집기: 거울만, 되돌리면 처음과 같고, 다 비추면 끝난다', () => {
  const game = at('>.Z./ .*./ ...'), before = game.cells.join('');
  assert.equal(flip(game, 0), false);
  assert.ok(isMirror(game, 1) && flip(game, 1) && game.over);
  assert.equal(undo(game), false);
  assert.equal(flip(game, 1), false);
  const other = at('>.Z./ ..*/ ...');
  flip(other, 1);
  assert.ok(!other.over && undo(other));
  assert.equal(other.cells.join(''), at('>.Z./ ..*/ ...').cells.join(''));
  assert.notEqual(game.cells.join(''), before);
});

const folder = new URL('../', import.meta.url), KEY = 'mirror-light-best-v1';
test('화면: 단계를 깨면 저장하고 다음으로, 마지막 다음은 처음이다', async () => {
  for (const [saved, k, title, next] of [[null, 0, '1단계 완료', 2], ['23', 23, '모든 수정을 밝혔어요', 1]]) {
    const store = new Map(saved ? [[KEY, saved]] : []), page = await openPage(folder, { store }), { $ } = page;
    try {
      page.tap($('start'));
      const cells = $('board').querySelectorAll('.cell');
      assert.equal(cells.length, newGame(k).cells.length);
      for (const i of solve(newGame(k))) page.tap(cells[i]);
      page.press('Escape'); // 끝난 직후에 멈춰도
      page.run(2);
      page.press('Escape');
      assert.equal($('title').textContent, title);
      assert.equal(store.get(KEY), String(k + 1));
      page.run(1);
      page.tap($('start'));
      assert.match($('count').textContent, new RegExp(`^${next}단계/24 · 0번`));
    } finally {
      page.close();
    }
  }
});
