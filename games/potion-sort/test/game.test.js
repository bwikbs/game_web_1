import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/levels.js';
import { CAP, newGame, tap, undo, room, sealed, stuck, topRun } from '../src/game.js';
import { openPage } from '../../../common/test/dom.js';

// 실제 규칙으로 두어 보는 깊이 우선 탐색. 부은 자리 [a, b]들을 돌려준다
function solve(level) {
  const game = newGame(level), seen = new Set(), path = [], all = game.tubes.map((_, i) => i);
  const go = () => {
    if (game.over) return true;
    const id = game.tubes.map((t) => t.join('')).sort().join();
    if (seen.has(id)) return false;
    seen.add(id);
    for (const a of all) for (const b of all) {
      if (!room(game, a, b) || (!game.tubes[b].length && topRun(game.tubes[a]) === game.tubes[a].length)) continue;
      tap(game, a);
      assert.equal(tap(game, b), 'pour');
      path.push([a, b]);
      if (go()) return true;
      path.pop();
      undo(game);
    }
    return false;
  };
  return go() ? path : null;
}
const at = (...tubes) => ({ ...newGame(0), tubes: tubes.map((t) => [...t]) });

test('모든 단계: 색마다 네 칸이고 완성된 병이 없으며 풀린다', () => {
  assert.equal(LEVELS.length, 24);
  LEVELS.forEach((text, k) => {
    const { tubes } = newGame(k), all = tubes.flat();
    assert.match(text, /^([A-H]{4} )+[A-H]{4}$/);
    for (const c of new Set(all)) assert.equal(all.filter((v) => v === c).length, CAP);
    assert.equal(new Set(all).size, tubes.length - 2);
    assert.ok(!tubes.some(sealed));
    assert.ok(solve(k), `${k + 1}단계`);
  });
});

test('맨 위의 같은 색을 자리가 있는 만큼만 붓고, 되돌리면 처음과 같다', () => {
  const game = at('ABBB', 'CAB', 'A', '');
  assert.equal(tap(game, 0), 'pick');
  assert.equal(tap(game, 1), 'pour');
  assert.deepEqual(game.tubes.map((t) => t.join('')), ['ABB', 'CABB', 'A', '']);
  tap(game, 0);
  assert.equal(tap(game, 3), 'pour');
  tap(game, 0);
  assert.equal(tap(game, 2), 'pour');
  assert.deepEqual(game.tubes.map((t) => t.join('')), ['', 'CABB', 'AA', 'BB']);
  while (undo(game));
  assert.deepEqual(game.tubes.map((t) => t.join('')), ['ABBB', 'CAB', 'A', '']);
});

test('고르기: 같은 병은 취소, 부을 수 없는 병은 그 병으로, 빈 병과 완성한 병은 고를 수 없다', () => {
  const game = at('AB', 'BA', 'CCCC', '');
  assert.equal(tap(game, 3), '');
  assert.equal(tap(game, 2), '');
  assert.equal(tap(game, 0), 'pick');
  assert.equal(tap(game, 1), 'pick');
  assert.equal(game.picked, 1);
  assert.equal(tap(game, 2), '');
  assert.equal(game.picked, 1);
  assert.equal(tap(game, 1), 'drop');
  assert.deepEqual([game.picked, game.history.length], [-1, 0]);
});

test('막힘: 부을 곳이 없을 때만. 한 색뿐인 병을 빈 병에 옮기는 것은 세지 않는다', () => {
  assert.equal(stuck(at('BABA', 'ABAB', 'CCB')), false);
  assert.equal(stuck(at('BABA', 'ABAC', 'CCBB')), true);
  assert.equal(stuck(at('ABAB', 'BABA', '')), false);
  assert.equal(stuck(at('AA', 'BB', '')), true);
});

test('마지막 병이 차면 끝나고 더 바뀌지 않는다', () => {
  const game = at('AAA', 'A', '');
  tap(game, 1);
  tap(game, 0);
  assert.ok(game.over);
  assert.equal(tap(game, 0), '');
  assert.equal(undo(game), false);
});

const folder = new URL('../', import.meta.url), KEY = 'potion-sort-best-v1';
const pour = (page) => ([a, b]) => { for (const i of [a, b]) page.tap(page.$('board').children[i]); };
test('화면: 단계를 깨면 저장하고 다음으로, 끝난 직후에 멈춰도 이어진다', async () => {
  const store = new Map(), page = await openPage(folder, { store }), { $ } = page;
  try {
    page.tap($('start'));
    solve(0).forEach(pour(page));
    page.press('Escape');
    page.run(2);
    page.press('Escape');
    assert.equal($('title').textContent, '1단계 완료');
    assert.equal(store.get(KEY), '1');
    page.run(1);
    page.tap($('start'));
    assert.match($('count').textContent, /^2단계\/24 · 0번/);
    page.press('Escape');
    assert.deepEqual([...$('level').children].map((o) => o.disabled).slice(0, 4), [false, false, true, true], '깬 단계의 다음까지 고른다');
    $('level').value = '1';
    page.tap($('restart'));
    assert.match($('count').textContent, /^1단계/);
  } finally {
    page.close();
  }
});
test('화면: 마지막 단계 다음은 처음이고, 깨진 저장 값은 기록 없음이다', async () => {
  for (const [saved, first] of [['24', '24'], ['99999', '24'], ['abc', '1'], ['-3', '1']]) {
    const page = await openPage(folder, { store: new Map([[KEY, saved]]) }), { $ } = page;
    try {
      assert.equal($('level').value, first);
      page.tap($('start'));
      if (first === '1') continue;
      solve(23).forEach(pour(page));
      page.run(2);
      assert.equal($('start').textContent, '처음부터');
      page.tap($('start'));
      assert.match($('count').textContent, /^1단계/);
    } finally {
      page.close();
    }
  }
});
test('화면: 저장이 막혀도 앞 단계를 다시 깼을 때 열린 단계가 줄지 않는다', async () => {
  const store = { get: () => undefined, set() { throw new Error('저장소 막힘'); } };
  const page = await openPage(folder, { store }), { $ } = page;
  try {
    for (const k of [0, 1, 0]) {
      $('level').value = String(k + 1);
      page.tap($('start'));
      solve(k).forEach(pour(page));
      page.run(2);
      assert.equal($('title').textContent, `${k + 1}단계 완료`);
    }
    assert.deepEqual($('level').children.slice(0, 4).map((o) => o.disabled), [false, false, false, true]);
  } finally {
    page.close();
  }
});
