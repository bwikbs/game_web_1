import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/levels.js';
import { DIRS, newGame, parse, rolled, roll, undo, covers, tile } from '../src/game.js';
import { openPage } from '../../../common/test/dom.js';

// 두 칸을 좌표로 직접 따지는 너비 우선 탐색. 기둥 = 차지한 칸 둘(서 있으면 같은 칸). ignore면 금 간 바닥도 보통 바닥으로 본다
function solve(rows, ignore = false) {
  const find = (c) => rows.flatMap((r, y) => (r.includes(c) ? [[r.indexOf(c), y]] : []))[0], [sx, sy] = find('S'), goal = find('O').join();
  const at = ([x, y]) => rows[y]?.[x] ?? '.', queue = [{ a: [sx, sy], b: [sx, sy], path: [] }], seen = new Set();
  for (const { a, b, path } of queue) {
    const up = a.join() === b.join();
    if (up && a.join() === goal) return path;
    for (const [dir, [dx, dy]] of Object.entries(DIRS)) {
      const go = ([x, y], n) => [x + dx * n, y + dy * n], along = !up && (b[0] - a[0]) * dx + (b[1] - a[1]) * dy; // 1 앞쪽이 b, -1 앞쪽이 a
      const next = up ? [go(a, 1), go(a, 2)] : along ? [go(along > 0 ? b : a, 1), go(along > 0 ? b : a, 1)] : [go(a, 1), go(b, 1)];
      next.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
      const stands = next[0].join() === next[1].join(), id = next.join('|');
      if (next.some((c) => at(c) === '.') || (stands && !ignore && at(next[0]) === 'x') || seen.has(id)) continue;
      seen.add(id);
      queue.push({ a: next[0], b: next[1], path: [...path, dir] });
    }
  }
  return null;
}
const at = (text) => ({ ...newGame(0), ...parse(text) });

test('모든 단계의 모양이 바르고, 최소 굴림 수가 적어 둔 값과 같다', () => {
  assert.equal(LEVELS.length, 24);
  LEVELS.forEach((text, k) => {
    const { rows, w, h } = newGame(k);
    assert.ok(rows.every((r) => r.length === w && /^[SO#x.]+$/.test(r)) && w * h <= 54, `${k + 1}단계`);
    assert.equal(text.split('S').length, 2);
    assert.equal(text.split('O').length, 2);
    assert.equal(text.includes('x'), k >= 16);
  });
  assert.deepEqual(LEVELS.map((t) => solve(t.split('/')).length), [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 18, 20, 21, 22, 23, 24, 26, 28]);
});

test('금 간 바닥이 답에 영향을 준다. 무시하면 더 짧은 길이 있다', () => {
  for (const t of LEVELS.slice(16)) assert.ok(solve(t.split('/'), true).length < solve(t.split('/')).length);
});

test('찾은 길을 규칙으로 굴리면 마지막에만 끝난다', () => {
  LEVELS.forEach((t, k) => {
    const game = newGame(k), path = solve(t.split('/'));
    path.forEach((dir, i) => assert.equal(roll(game, dir).what, i === path.length - 1 ? 'win' : 'roll', `${k + 1}단계`));
    assert.ok(game.over);
    assert.equal(roll(game, 'ArrowLeft'), null);
    assert.equal(undo(game), false);
  });
});

test('세 자세에서 네 방향: 차지하는 칸이 맞고, 반대로 굴리면 돌아온다', () => {
  const opposite = { ArrowLeft: 'ArrowRight', ArrowRight: 'ArrowLeft', ArrowUp: 'ArrowDown', ArrowDown: 'ArrowUp' };
  const want = {
    0: { ArrowLeft: [3, 5, 1], ArrowRight: [6, 5, 1], ArrowUp: [5, 3, 2], ArrowDown: [5, 6, 2] },
    1: { ArrowLeft: [4, 5, 0], ArrowRight: [7, 5, 0], ArrowUp: [5, 4, 1], ArrowDown: [5, 6, 1] },
    2: { ArrowLeft: [4, 5, 2], ArrowRight: [6, 5, 2], ArrowUp: [5, 4, 0], ArrowDown: [5, 7, 0] },
  };
  for (const p of [0, 1, 2]) for (const dir of Object.keys(DIRS)) {
    const from = { x: 5, y: 5, p }, to = rolled(from, dir);
    assert.deepEqual(Object.values(to), want[p][dir]);
    assert.deepEqual(rolled(to, opposite[dir]), from);
    assert.equal(covers(to).length, to.p ? 2 : 1);
  }
});

test('떨어지거나 무너지면 자리와 횟수가 그대로다. 금 간 바닥과 구멍은 누워서 지난다', () => {
  const game = at('S###O#/#.x...'); // 아래로 굴리면 반이 바닥 밖
  assert.equal(roll(game, 'ArrowDown').what, 'fall');
  assert.equal(roll(game, 'ArrowLeft').what, 'fall');
  assert.deepEqual([game.pos, game.history.length], [{ x: 0, y: 0, p: 0 }, 0]);
  assert.equal(roll(game, 'ArrowRight').what, 'roll');
  assert.equal(roll(game, 'ArrowRight').what, 'roll');
  assert.equal(roll(game, 'ArrowRight').what, 'roll', '구멍 위에 누웠다');
  assert.ok(!game.over && undo(game));
  assert.deepEqual(game.pos, { x: 3, y: 0, p: 0 });
  const weak = at('S##x#O/######');
  for (const dir of ['ArrowRight', 'ArrowDown', 'ArrowRight']) roll(weak, dir);
  assert.deepEqual(weak.pos, { x: 3, y: 1, p: 0 });
  assert.equal(roll(weak, 'ArrowUp').what, 'fall');
  const stand = at('S##x/####');
  roll(stand, 'ArrowRight');
  assert.equal(roll(stand, 'ArrowRight').what, 'crack');
  assert.deepEqual(stand.pos, { x: 1, y: 0, p: 1 });
  const lie = at('Sxx#/####');
  assert.equal(roll(lie, 'ArrowRight').what, 'roll');
  assert.equal(tile(lie, -1, 0), '.');
});

const folder = new URL('../', import.meta.url), KEY = 'rolling-pillar-best-v1';
const pose = (page) => { const o = page.scene.getObjectByName('pillar'); return [...o.position.toArray(), ...o.quaternion.toArray()]; };
const far = (a, b) => Math.hypot(...[0, 1, 2].map((i) => a[i] - b[i])) + 1 - Math.abs(a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6]);

function crackPath() { // 17단계에서 금 간 바닥에 세우는 가장 짧은 길
  const queue = [[]], seen = new Set();
  for (const path of queue) for (const dir of Object.keys(DIRS)) {
    const game = newGame(16);
    for (const d of path) roll(game, d);
    const { what } = roll(game, dir), id = Object.values(game.pos).join();
    if (what === 'crack') return [...path, dir];
    if (what === 'roll' && !seen.has(id)) { seen.add(id); queue.push([...path, dir]); }
  }
}

// 가짜 렌더러는 처음 연 화면의 장면만 알려 주므로 한 화면에서 모두 본다
test('화면: 기둥이 끊기지 않고 구르고, 규칙의 자리에 멈춘다', async () => {
  const store = new Map(), page = await openPage(folder, { store }), { $ } = page;
  try {
    page.tap($('start'));
    page.run(0.1);
    const game = newGame(0), path = solve(LEVELS[0].split('/'));
    for (const dir of path.slice(0, -1)) {
      page.press(dir);
      roll(game, dir);
      let before = pose(page), moved = 0;
      for (let i = 0; i < 300; i++) { page.run(0.001, 1000); const now = pose(page); assert.ok(far(now, before) < 0.05, `${dir}에서 튄다`); moved += far(now, before); before = now; }
      assert.ok(moved > 1);
      const { x, y, p } = game.pos;
      assert.deepEqual(before.slice(0, 3), [x + (p === 1 ? 1 : 0.5), p ? 0.5 : 1, y + (p === 2 ? 1 : 0.5)]);
    }
    page.press(path.at(-1));
    page.press('Escape'); // 내려앉는 중에 멈춰도
    page.run(3);
    assert.equal($('title').textContent, '메뉴');
    page.press('Escape');
    page.run(2);
    assert.equal($('title').textContent, '1단계 완료');
    assert.equal(store.get(KEY), '1');
    page.tap($('start'));
    assert.match($('count').textContent, /^2단계\/24 · 0번/);

    // 17단계: 구르는 중의 새 입력은 버리지 않고, 떨어지는 중에 다시 해도 자리가 남지 않는다
    page.press('Escape');
    $('level').value = '17';
    page.tap($('restart'));
    page.run(0.1);
    const count = () => Number($('count').textContent.match(/(\d+)번/)[1]), home = pose(page), route = solve(LEVELS[16].split('/'));
    for (const dir of route.slice(0, 3)) page.press(dir); // 틈 없이 세 번
    assert.equal(count(), 3);
    for (let i = 0; i < 3; i++) page.press('KeyZ');
    page.run(0.05);
    assert.deepEqual(pose(page), home);
    const bad = Object.keys(DIRS).find((d) => roll(newGame(16), d).what === 'fall');
    page.press(bad);
    page.run(0.5);
    assert.ok(pose(page)[1] < 0, '떨어지는 중');
    page.press('KeyR');
    page.run(0.05);
    assert.deepEqual(pose(page), home);
    page.press(bad);
    page.run(2);
    assert.deepEqual([pose(page), count()], [home, 0], '저절로 전 자리로');
    page.down(route[0]);
    for (let i = 0; i < 5; i++) page.down(route[0], { repeat: true });
    assert.equal(count(), 1, '누르고 있으면 구르기가 끝난 뒤에 이어진다');
    page.up(route[0]);

    // 금 간 바닥에 세우면 그 칸이 내려갔다가 돌아온다
    page.press('KeyR');
    const weak = page.scene.getObjectByName('weak'), heights = () => Array.from({ length: weak.count }, (_, i) => weak.instanceMatrix.array[i * 16 + 13]);
    const steps = crackPath();
    for (const dir of steps) page.press(dir);
    page.run(0.5);
    assert.ok(Math.min(...heights()) < -0.3);
    page.run(2);
    assert.deepEqual(heights(), Array(weak.count).fill(-0.25));
    assert.equal(count(), steps.length - 1);

    // 구멍에 내려앉는 중에 메뉴에서 다시 시작해도 처음 자리다
    page.press('Escape');
    $('level').value = '1';
    page.tap($('restart'));
    page.run(0.05);
    const first = pose(page);
    for (const dir of path) page.press(dir);
    page.run(0.6);
    page.press('Escape');
    page.tap($('restart'));
    page.run(0.05);
    assert.deepEqual(pose(page), first);
  } finally {
    page.close();
  }
});
