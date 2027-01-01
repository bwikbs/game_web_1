import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, layout, solve, makePuzzle, newGame, put, clashes, update, record } from '../src/game.js';
import { seeded } from '../../../common/random.js';
import { openPage } from '../../../common/test/dom.js';

// 규칙을 좌표로 직접 견주는 찍기 풀이. 답을 둘까지 센다
function answers(w, h, cells, limit = 2) {
  const n = w * h;
  let at = -1, list = null;
  for (let c = 0; c < n * n; c++) {
    if (cells[c]) continue;
    const x = c % n, y = Math.floor(c / n), can = [];
    for (let v = 1; v <= n; v++) {
      const seen = cells.some((k, i) => k === v && (i % n === x || Math.floor(i / n) === y
        || (Math.floor(i % n / w) === Math.floor(x / w) && Math.floor(i / n / h) === Math.floor(y / h))));
      if (!seen) can.push(v);
    }
    if (!list || can.length < list.length) [at, list] = [c, can];
  }
  if (!list) return 1;
  let found = 0;
  for (const v of list) {
    cells[at] = v;
    found += answers(w, h, cells, limit - found);
    if (found >= limit) break;
  }
  cells[at] = 0;
  return found;
}

test('6×6의 방은 가로 3칸, 세로 2칸이고, 칸마다 겹침을 볼 이웃의 수가 맞다', () => {
  const six = layout(3, 2), nine = layout(3, 3);
  assert.deepEqual(six.units[2], [0, 1, 2, 6, 7, 8]);
  assert.deepEqual(six.units[5], [3, 4, 5, 9, 10, 11]);
  assert.equal(six.units.length, 18);
  assert.ok(six.peers.every((p) => p.length === 12));
  assert.ok(nine.peers.every((p) => p.length === 20));
});

for (const level of Object.keys(LEVELS)) {
  test(`${level}: 정한 수만 남고 답이 하나뿐이며 찍지 않고 풀린다`, () => {
    const { w, h, left, hidden } = LEVELS[level], map = layout(w, h);
    for (let seed = 1; seed <= 200; seed++) {
      const { clues, tries } = makePuzzle(level, seeded(seed));
      assert.equal(clues.filter(Boolean).length, left);
      assert.ok(tries <= 10);
      assert.ok(solve(map, clues, hidden));
      assert.equal(Boolean(solve(map, clues, false)), !hidden, '보통은 쉬운 풀이만으로는 막힌다');
      if (seed <= 40) assert.equal(answers(w, h, clues.slice()), 1);
    }
  });
}

test('넣기와 지우기: 처음 숫자는 바뀌지 않고, 겹침은 지금 판의 숫자끼리만 본다', () => {
  const game = newGame('six', seeded(3)), given = game.clues.findIndex(Boolean), blank = game.clues.indexOf(0);
  assert.equal(put(game, given, 0), false);
  assert.equal(put(game, blank, 7), false, '6×6에는 7이 없다');
  const same = game.peers[blank].find((p) => game.clues[p]);
  assert.ok(put(game, blank, game.clues[same]));
  assert.deepEqual(clashes(game).has(blank) && clashes(game).has(same), true);
  assert.equal(put(game, blank, game.clues[same]), false, '같은 숫자');
  assert.ok(put(game, blank, 0));
  assert.equal(clashes(game).size, 0);
  assert.equal(put(game, blank, 0), false);
});

test('다 채워도 겹치면 끝나지 않고, 고치면 끝난다. 끝난 뒤에는 바뀌지 않는다', () => {
  const game = newGame('easy', seeded(5)), answer = solve(game, game.clues, false), blanks = game.clues.flatMap((v, i) => (v ? [] : [i]));
  for (const i of blanks) put(game, i, i === blanks[0] ? answer[i] % 9 + 1 : answer[i]);
  assert.ok(!game.over && !game.cells.includes(0));
  update(game, 1.25);
  put(game, blanks[0], answer[blanks[0]]);
  assert.ok(game.over);
  update(game, 9);
  assert.equal(record(game), 13);
  assert.equal(put(game, blanks[0], 0), false);
});

test('화면: 숫자 버튼과 키로 채우면 끝나고 저장된다', async () => {
  const random = Math.random, store = new Map([['nine-rooms-six-best-v1', '깨진 값']]);
  Math.random = seeded(9);
  const page = await openPage(new URL('../', import.meta.url), { store });
  try {
    const { $, run, tap, press } = page, board = $('board'), cells = () => board.querySelectorAll('.cell'), look = () => cells().map((c) => Number(c.textContent));
    const digit = (v) => $('pad').querySelector(`[data-key="Digit${v}"]`);
    tap($('start'));
    run(0.1);
    assert.match($('hud').textContent, /최고 –$/);
    assert.ok(digit(7).hidden && !digit(6).hidden && !$('erase').hidden);
    const answer = solve(layout(3, 2), look(), false), blanks = look().flatMap((v, i) => (v ? [] : [i]));
    const [first, second, ...rest] = blanks;

    tap(cells()[first]);
    tap(digit(answer[first] % 6 + 1));
    assert.equal(page.document.activeElement, cells()[first], '숫자 버튼을 눌러도 초점은 칸에 있다');
    press('Backspace');
    assert.equal(look()[first], 0);
    press(`Numpad${answer[first]}`);
    press('Digit7');
    assert.equal(look()[first], answer[first]);

    press('Escape');
    assert.ok(board.classList.contains('veiled'));
    const before = $('message').textContent;
    run(5);
    press('Escape');
    assert.ok(!board.classList.contains('veiled'));
    press('KeyP');
    assert.equal($('message').textContent, before, '멈춘 동안 시간이 흐르지 않는다');
    press('KeyP');

    for (const i of rest) { tap(cells()[i]); tap(digit(answer[i])); }
    assert.ok(!board.classList.contains('won'));
    tap(cells()[second]);
    press(`Digit${answer[second]}`);
    assert.ok(board.classList.contains('won'));
    assert.ok(Number(store.get('nine-rooms-six-best-v1')) > 0);
    press('Escape'); // 끝난 직후 메뉴를 열어도
    press('Escape');
    run(2);
    assert.equal($('title').textContent, '모든 방을 채웠어요');
    tap($('start'));
    assert.ok(!board.classList.contains('won'));
  } finally {
    Math.random = random;
    page.close();
  }
});
