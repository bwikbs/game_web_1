import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, startBoard, generate, make, unmake, legal, facing, key, newGame, play, points, fromOf, toOf, PASS, CHO, HAN, SETUPS } from '../src/game.js';
import { think, rules } from '../src/ai.js';
import { search, MATE } from '../../../common/search.js';
import { openPage } from '../../../common/test/dom.js';

const at = (x, y) => y * 9 + x, move = (x1, y1, x2, y2) => at(x1, y1) | at(x2, y2) << 7;
const JOL = 1, SA = 2, SANG = 3, MA = 4, PO = 5, CHA = 6, GUNG = 7;
const board = (...list) => { const b = Array(90).fill(0); for (const [x, y, p] of list) b[at(x, y)] = p; return b; };
const KINGS = [[4, 8, GUNG], [3, 1, -GUNG]];
// (x, y)의 말이 갈 수 있는 칸들
const targets = (b, x, y) => legal(newState(b)).filter((m) => m !== PASS && fromOf(m) === at(x, y)).map((m) => `${toOf(m) % 9},${Math.floor(toOf(m) / 9)}`).sort().join(' ');
const go = (game, ...list) => { for (const m of list) assert.ok(play(game, m === PASS ? PASS : move(...m)), String(m)); return game; };

// Fairy-Stockfish tests/perft.sh의 janggi 값. 그쪽은 마주 본 뒤에는 피하거나 쉬는 수만 세고, 거듭 마주 보거나 거듭 쉰 자리에서는 수를 세지 않는다
function count(s, depth) {
  const last = s.past.at(-1);
  if (!depth) return 1;
  if ((last?.facing && facing(s)) || (last?.m === PASS && s.past.at(-2)?.m === PASS)) return 0;
  const faced = facing(s);
  let n = 0;
  for (const m of generate(s)) {
    if (!make(s, m)) continue;
    if (!faced || m === PASS || !facing(s)) n += count(s, depth - 1);
    unmake(s);
  }
  return n;
}
function fromFen(fen) {
  const [rows, side] = fen.split(' '), list = [];
  for (const c of rows.replaceAll('/', '')) {
    if (c >= '1' && c <= '9') list.push(...Array(Number(c)).fill(0));
    else list.push(' pabncrk'.indexOf(c.toLowerCase()) * (c < 'a' ? CHO : HAN));
  }
  return newState(list, side === 'w' ? CHO : HAN);
}
test('수의 개수가 Fairy-Stockfish와 같고, 되돌리면 자리의 키도 돌아온다', () => {
  for (const [fen, depth, want] of [
    ['rnba1abnr/4k4/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/4K4/RNBA1ABNR w', 4, 1065277],
    ['1n1kaabn1/cr2N4/5C1c1/p1pNp3p/9/9/P1PbP1P1P/3r1p3/4A4/R1BA1KB1R b', 4, 76763],
    ['1Pbcka3/3nNn1c1/N2CaC3/1pB6/9/9/5P3/9/4K4/9 w', 4, 151202],
  ]) {
    const s = fromFen(fen), before = key(s);
    assert.equal(count(s, depth), want, fen);
    assert.equal(key(s), before);
  }
});

test('상차림 네 가지: 서로 다르고 72점씩이며, 두는 사람이 볼 때의 왼쪽부터다', () => {
  const seen = new Set();
  for (const cho of Object.keys(SETUPS)) {
    const game = newGame({ cho, han: 'left' });
    seen.add(game.state.board.join());
    assert.equal(points(game, CHO), 72);
    assert.equal(points(game, HAN), 72);
  }
  assert.equal(seen.size, 4);
  const b = startBoard('left', 'left'); // 상마상마
  assert.deepEqual([1, 2, 6, 7].map((x) => b[at(x, 9)]), [SANG, MA, SANG, MA]);
  assert.deepEqual([7, 6, 2, 1].map((x) => b[at(x, 0)]), [-SANG, -MA, -SANG, -MA]);
});

test('궁성: 궁과 사는 선을 따라서만, 차와 포와 졸은 대각선도 탄다', () => {
  assert.equal(targets(board(...KINGS), 4, 8), '3,7 3,8 3,9 4,7 4,9 5,7 5,8 5,9');
  assert.equal(targets(board([4, 9, GUNG], [3, 1, -GUNG]), 4, 9), '3,9 4,8 5,9', '변의 가운데에는 대각선이 없다');
  assert.ok(targets(board(...KINGS, [5, 2, CHA]), 5, 2).includes('4,1 4,2'));
  assert.match(targets(board(...KINGS, [5, 2, CHA]), 5, 2), /3,0/);
  assert.equal(targets(board([4, 9, GUNG], [3, 1, -GUNG], [5, 7, PO], [4, 8, SA]), 5, 7), '3,9');
  assert.equal(targets(board(...KINGS, [5, 2, JOL]), 5, 2), '4,1 4,2 5,1 6,2');
});

test('포는 포를 넘지도 잡지도 못하고, 마와 상은 멱이 막힌다', () => {
  assert.equal(targets(board(...KINGS, [0, 5, PO], [0, 3, -PO], [3, 5, JOL], [6, 5, -PO]), 0, 5), '4,5 5,5');
  assert.equal(targets(board(...KINGS, [0, 5, MA], [0, 4, JOL]), 0, 5), '1,7 2,4 2,6');
  assert.equal(targets(board(...KINGS, [2, 5, SANG], [2, 4, JOL], [3, 6, -JOL]), 2, 5), '0,8 5,3 5,7', '첫 멱과 둘째 멱');
});

test('끝: 외통, 빅장, 둘 다 쉼, 반복, 되풀이 장군, 100수', () => {
  assert.deepEqual(newGame({ board: board([4, 9, GUNG], [3, 0, -GUNG], [3, 5, CHA], [4, 5, CHA], [8, 3, CHA]), side: HAN }).result, { winner: CHO, reason: '외통' });
  const face = () => go(newGame({ board: board([4, 8, GUNG], [4, 1, -GUNG], [4, 5, JOL], [0, 0, CHA], [8, 9, -CHA]) }), [4, 5, 3, 5]);
  assert.ok(face().facing);
  assert.equal(face().result, null, '피할 기회가 있다');
  assert.equal(go(face(), [8, 9, 8, 5]).result.reason, '빅장');
  assert.equal(go(face(), PASS).result.reason, '빅장');
  assert.equal(go(face(), [4, 1, 3, 1]).result, null);
  assert.equal(go(newGame(), PASS, PASS).result.reason, '둘 다 한 수 쉼');
  const loop = [[1, 9, 2, 7], [1, 0, 2, 2], [2, 7, 1, 9], [2, 2, 1, 0]];
  assert.equal(go(newGame(), ...loop).result, null);
  assert.equal(go(newGame(), ...loop, ...loop).result.reason, '같은 자리 3회 반복');
  const chase = [[3, 0, 4, 0], [3, 5, 4, 5], [4, 0, 3, 0], [4, 5, 3, 5]];
  const game = newGame({ board: board([4, 9, GUNG], [3, 0, -GUNG], [3, 5, CHA], [8, 9, JOL]), side: HAN });
  assert.ok(game.check);
  assert.ok(!game.moves.includes(PASS), '장군일 때는 쉴 수 없다');
  assert.deepEqual(go(game, ...chase, ...chase).result, { winner: HAN, reason: '장군을 되풀이해 반칙' });
  const quiet = newGame();
  quiet.state.quiet = 99;
  assert.match(go(quiet, [0, 6, 1, 6]).result.reason, /100수/);
});

test('컴퓨터: 외통을 찾고, 언제나 둘 수 있는 수를 둔다', () => {
  let clock = 0;
  const now = () => (clock += 1);
  const s = newState(board([4, 9, GUNG], [3, 0, -GUNG], [4, 5, CHA], [8, 3, CHA], [7, 5, CHA])), before = key(s);
  const found = search(rules, s, { ms: 1e9, depth: 3, now });
  assert.ok(found.score > MATE - 10);
  assert.equal(key(s), before);
  const game = newGame({ cho: 'left', han: 'outer' }), moves = [];
  for (let i = 0; i < 12; i++) {
    const { move: m } = think({ cho: 'left', han: 'outer', moves, level: 'easy' });
    assert.ok(play(game, m));
    moves.push(m);
  }
});

test('화면: 메뉴가 열린 동안 컴퓨터는 두지 않고, 이어서 하면 둔다. 작은 칸은 두 번 눌러야 두고, 누르고 있는 S는 한 번만 쉰다', async () => {
  const page = await openPage(new URL('../', import.meta.url));
  const { $, run, press, tap } = page;
  const cell = (name) => $('cells').children.find((c) => c.ariaLabel.startsWith(name));
  const moved = () => $('cells').querySelectorAll('.last').length;
  try {
    page.document.querySelector('input[value="han"]').checked = true;
    press('Enter');
    assert.ok($('cells').children[0].ariaLabel.startsWith('9열 10행'), '한이 아래로 온다');
    press('Escape');
    run(3);
    assert.equal(moved(), 0);
    press('Escape');
    assert.equal(moved(), 2);
    assert.match($('hud').textContent, /^한 차례/);

    press('Escape');
    page.document.querySelector('input[value="two"]').checked = true;
    tap($('restart'));
    for (const c of $('cells').children) c.getBoundingClientRect = () => ({ width: 24 });
    tap(cell('1열 7행'));
    tap(cell('1열 6행'));
    assert.equal(moved(), 0);
    assert.match($('hud').textContent, /한 번 더/);
    tap(cell('1열 6행'));
    assert.equal(moved(), 2);
    page.down('KeyS');
    page.down('KeyS', { repeat: true });
    page.up('KeyS');
    assert.match($('hud').textContent, /^초 차례 · 한 쉼/);
  } finally {
    page.close();
  }
});

test('화면: Worker를 만들지 못하거나 도중에 실패하거나 수 읽기가 오류를 내도 컴퓨터가 둔다', async () => {
  const define = Object.defineProperty, RealMap = globalThis.Map;
  for (const failure of ['생성자', '도중', '수 읽기']) {
    if (failure === '생성자') Object.defineProperty = (o, k, d) => define(o, k, k === 'Worker' ? { ...d, value: class { constructor() { throw new Error('막힘'); } } } : d);
    let page;
    try { page = await openPage(new URL('../', import.meta.url)); } finally { Object.defineProperty = define; }
    if (failure !== '생성자') globalThis.Worker.prototype.postMessage = function () { setTimeout(() => this.onerror?.({ type: 'error' })); };
    const { $, run, press } = page, moved = () => $('board').querySelectorAll('.last').length;
    try {
      page.document.querySelector('input[value="han"]').checked = true;
      press('Enter');
      run(0.1);
      assert.match($('hud').textContent, /생각 중/, failure);
      press('Escape');
      if (failure === '수 읽기') globalThis.Map = class { constructor() { throw new Error('수 읽기 오류'); } };
      run(2);
      assert.equal(moved(), 0, `${failure}: 메뉴가 열린 동안은 두지 않는다`);
      press('Escape');
      assert.equal(moved(), 2, failure);
      assert.doesNotMatch($('hud').textContent, /생각 중/, failure);
    } finally {
      globalThis.Map = RealMap;
      page.close();
    }
  }
});

test('컴퓨터는 첫 쉬기에 쉬기로 답하지 않고, 크게 불리할 때만 쉬어서 비긴다', () => {
  for (const cho of Object.keys(SETUPS)) for (const han of Object.keys(SETUPS)) assert.notEqual(think({ cho, han, moves: [PASS], level: 'easy' }).move, PASS, `${cho} ${han}`);
  const reply = (chas) => { // 초가 쉰 뒤 한이 쉬는가: 차 chas개를 한이 가졌을 때, 초가 가졌을 때
    const pair = (sign) => {
      const s = newState(board([4, 9, GUNG], [3, 0, -GUNG], ...[[0, 5], [8, 4]].slice(0, chas).map(([x, y]) => [x, y, CHA * sign])), CHO);
      make(s, PASS);
      return search(rules, s, { ms: 1e9, depth: 1, now: () => 0 }).move === PASS;
    };
    return [pair(-1), pair(1)];
  };
  assert.deepEqual(reply(2), [false, true], '앞서면 두고, 뒤지면 쉰다');
});

test('화면: 한 수 쉬기를 연달아 두 번 눌러도 한 번만 쉰다', async () => {
  const page = await openPage(new URL('../', import.meta.url));
  const { $, run, press, tap } = page;
  try {
    page.document.querySelector('input[value="two"]').checked = true;
    press('Enter');
    tap($('pass'));
    run(0.2);
    tap($('pass'));
    assert.match($('hud').textContent, /^한 차례 · 초 쉼/);
    run(0.3);
    tap($('pass'));
    assert.match($('hud').textContent, /^끝/);
  } finally {
    page.close();
  }
});
