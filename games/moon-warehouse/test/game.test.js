import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/levels.js';
import { parse, newGame, move, undo } from '../src/game.js';
import { openPage } from '../../../common/test/dom.js';

// 최소 밀기 수. 상태 = 상자들 + 사람이 닿는 구역
function solve({ w, walls, goals, boxes, man }) {
  const dirs = [1, -1, w, -w];
  const area = (at, list) => {
    const seen = new Set([at]);
    for (const c of seen) for (const d of dirs) if (!walls.has(c + d) && !list.includes(c + d)) seen.add(c + d);
    return seen;
  };
  const seen = new Set(), start = { list: [...boxes].sort((a, b) => a - b), man };
  for (let level = [start], pushes = 0; level.length; pushes++) {
    const next = [];
    for (const { list, man: at } of level) {
      if (list.every((b) => goals.has(b))) return pushes;
      const reach = area(at, list);
      for (const b of list) for (const d of dirs) {
        if (!reach.has(b - d) || walls.has(b + d) || list.includes(b + d)) continue;
        const moved = list.map((v) => (v === b ? b + d : v)).sort((x, y) => x - y);
        const id = moved.join() + '|' + Math.min(...area(b, moved));
        if (!seen.has(id)) { seen.add(id); next.push({ list: moved, man: b }); }
      }
    }
    level = next;
  }
  return -1;
}

const at = (rows) => ({ ...newGame(0), ...parse(rows) });

test('모든 단계의 모양이 바르다', () => {
  assert.equal(LEVELS.length, 12);
  LEVELS.forEach((rows, k) => {
    const all = rows.join('');
    assert.ok(rows.every((r) => r.length === rows[0].length), `${k + 1}단계 줄 길이`);
    assert.match(all, /^[#.$*@+ ]+$/);
    assert.match(rows[0] + rows.at(-1) + rows.map((r) => r[0] + r.at(-1)).join(''), /^#+$/, `${k + 1}단계 가장자리`);
    const game = parse(rows);
    assert.equal(game.boxes.length, game.goals.size);
    assert.ok(game.boxes.length > 0);
    assert.equal((all.match(/[@+]/g) ?? []).length, 1);
  });
});

test('모든 단계가 풀리고 최소 밀기 수가 적어 둔 값과 같다', () => {
  assert.deepEqual(LEVELS.map((rows) => solve(parse(rows))), [8, 10, 16, 22, 17, 23, 28, 29, 32, 27, 33, 34]);
});

test('벽, 상자 둘, 상자 뒤 벽 앞에서는 움직이지 않는다', () => {
  const game = at(['#######', '#@$$ .#', '#$   .#', '#######']);
  const { man, boxes } = game;
  for (const dir of ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown']) {
    assert.equal(move(game, dir), false, dir);
    assert.equal(game.face, dir);
  }
  assert.deepEqual([game.man, game.boxes, game.steps, game.history.length], [man, boxes, 0, 0]);
});

test('되돌리면 사람, 상자, 걸음이 모두 돌아온다', () => {
  const game = at(['#######', '#@ $ .#', '#######']);
  assert.equal(undo(game), false);
  move(game, 'ArrowRight');
  move(game, 'ArrowRight');
  assert.deepEqual([game.man, game.boxes, game.steps], [10, [11], 2]);
  assert.ok(undo(game));
  assert.deepEqual([game.man, game.boxes, game.steps], [9, [10], 1]);
  assert.ok(undo(game));
  assert.deepEqual([game.man, game.boxes, game.steps, game.history.length], [8, [10], 0, 0]);
});

test('다 놓으면 끝나고 더 움직이지 않는다', () => {
  const game = at(['######', '# @$.#', '######']);
  assert.ok(move(game, 'ArrowRight'));
  assert.ok(game.over);
  assert.equal(move(game, 'ArrowLeft'), false);
  assert.equal(undo(game), false);
  assert.equal(game.steps, 1);
});

// 걸음까지 세는 너비 우선 탐색. 1단계를 실제 키로 풀기 위한 것
function walk(rows) {
  const queue = [{ game: { ...newGame(0), ...parse(rows) }, path: [] }], seen = new Set();
  for (const { game, path } of queue) {
    for (const dir of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
      const next = { ...game, boxes: game.boxes.slice(), history: [] };
      if (!move(next, dir)) continue;
      if (next.over) return [...path, dir];
      const id = `${next.man}|${next.boxes}`;
      if (!seen.has(id)) { seen.add(id); queue.push({ game: next, path: [...path, dir] }); }
    }
  }
}

test('화면: 단계를 깨면 저장하고 다음 단계로, 마지막 다음은 처음으로 간다', async () => {
  const folder = new URL('../', import.meta.url), store = new Map();
  let page = await openPage(folder, { store });
  try {
    page.tap(page.$('start'));
    walk(LEVELS[0]).forEach(page.press);
    page.press('Escape'); // 끝난 직후에 멈춰도
    page.run(1);
    page.press('Escape'); // 이어 하면 끝 메뉴가 나온다
    assert.equal(page.$('title').textContent, '1단계 완료');
    assert.equal(store.get('moon-warehouse-best-v1'), '1');
    page.run(1);
    page.tap(page.$('start'));
    assert.match(page.$('hud').textContent, /^2단계 \/ 12 · 0걸음/);
  } finally {
    page.close();
  }
  store.set('moon-warehouse-best-v1', '12');
  page = await openPage(folder, { store });
  try {
    page.tap(page.$('start'));
    assert.match(page.$('hud').textContent, /^12단계/);
    walk(LEVELS[11]).forEach(page.press);
    page.run(1);
    assert.equal(page.$('start').textContent, '처음부터');
    page.tap(page.$('start'));
    assert.match(page.$('hud').textContent, /^1단계/);
  } finally {
    page.close();
  }
});
