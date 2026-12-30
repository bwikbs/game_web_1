import test from 'node:test';
import assert from 'node:assert/strict';
import { START, fromFen, key, perft, legal, newGame, play, fromOf, toOf, promotionOf, squareName, KNIGHT } from '../src/game.js';
import { think, rules } from '../src/ai.js';
import { search, MATE } from '../../../common/search.js';
import { openPage } from '../../../common/test/dom.js';

const text = (m) => squareName(fromOf(m)) + squareName(toOf(m));
const find = (game, t, kind = 0) => game.moves.find((m) => text(m) === t && promotionOf(m) === kind);
function line(game, moves) {
  for (const t of moves.split(' ')) assert.ok(play(game, find(game, t)), t);
  return game;
}

// 값은 https://www.chessprogramming.org/Perft_Results
test('perft: 알려진 수의 개수와 같고, 되돌리면 자리의 키도 돌아온다', () => {
  for (const [fen, want] of [
    [START, [20, 400, 8902, 197281]],
    ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
    ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
    ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
    ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
  ]) {
    const s = fromFen(fen), before = key(s);
    assert.deepEqual(want.map((_, i) => perft(s, i + 1)), want, fen);
    assert.equal(key(s), before);
  }
});

test('캐슬링: 룩도 옮겨지고, 지나는 칸이 공격받으면 못 한다', () => {
  const game = newGame('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1');
  assert.ok(play(game, find(game, 'e1g1')));
  assert.deepEqual([game.state.board[61], game.state.board[62], game.state.board[63]], [4, 6, 0]);
  assert.ok(!newGame('4kr2/8/8/8/8/8/8/R3K2R w KQ - 0 1').moves.some((m) => text(m) === 'e1g1'));
  assert.ok(newGame('1r2k3/8/8/8/8/8/8/R3K2R w KQ - 0 1').moves.some((m) => text(m) === 'e1c1'), 'b1만 공격받는 것은 괜찮다');
});

test('앙파상은 바로 다음 수에만, 승격은 네 가지', () => {
  const game = line(newGame(), 'e2e4 a7a6 e4e5 d7d5');
  assert.ok(find(game, 'e5d6'));
  line(game, 'h2h3 h7h6');
  assert.ok(!find(game, 'e5d6'));
  const up = newGame('8/P6k/8/8/8/8/8/K7 w - - 0 1');
  assert.equal(up.moves.filter((m) => text(m) === 'a7a8').length, 4);
  assert.ok(play(up, find(up, 'a7a8', KNIGHT)));
  assert.equal(up.state.board[0], KNIGHT);
});

test('끝: 체크메이트, 스테일메이트, 기물 부족, 3회 반복, 50수', () => {
  assert.deepEqual(line(newGame(), 'f2f3 e7e5 g2g4 d8h4').result, { winner: -1, reason: '체크메이트' });
  assert.equal(newGame('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').result.reason, '스테일메이트');
  for (const fen of ['8/8/8/8/8/k7/8/K7 w - - 0 1', '8/8/8/8/8/k7/8/KN6 w - - 0 1', 'b1b5/8/8/8/8/k7/8/K6B w - - 0 1']) assert.equal(newGame(fen).result.reason, '기물 부족', fen);
  for (const fen of ['8/8/8/8/8/k7/8/KNn5 w - - 0 1', 'bb6/8/8/8/8/k7/8/K6R w - - 0 1', '8/p7/8/8/8/k7/8/K7 w - - 0 1']) assert.equal(newGame(fen).result, null, fen);
  assert.equal(line(newGame(), 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1').result, null);
  assert.equal(line(newGame(), 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8').result.reason, '같은 자리 3회 반복');
  assert.match(line(newGame('7k/8/8/8/8/8/8/KR6 w - - 99 80'), 'b1b2').result.reason, /50수/);
  assert.equal(line(newGame('k7/8/1K6/8/8/8/8/7R w - - 99 80'), 'h1h8').result.reason, '체크메이트', '외통이 먼저다');
});

test('컴퓨터: 외통을 찾고, 언제나 둘 수 있는 수를 두고, 받은 판을 어지럽히지 않는다', () => {
  let clock = 0;
  const now = () => (clock += 1);
  const s = fromFen('r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R w KQkq - 1 1'), before = key(s);
  const found = search(rules, s, { ms: 1e9, depth: 4, now });
  assert.equal(text(found.move), 'd5f6');
  assert.ok(found.score > MATE - 10);
  assert.equal(key(s), before);
  search(rules, s, { ms: 20, now }); // 도중에 끊겨도 되돌아온다
  assert.equal(key(s), before);
  const game = newGame(), moves = [];
  for (let i = 0; i < 12; i++) {
    const { move } = think({ moves, level: 'easy' });
    assert.ok(play(game, move));
    moves.push(move);
  }
  assert.equal(think({ moves: [], level: 'hard', ms: 30 }).nodes > 0, true);
  assert.ok(legal(game.state).length);
});

test('화면: 메뉴가 열린 동안 컴퓨터는 두지 않고, 이어서 하면 둔다. 작은 칸은 두 번 눌러야 둔다', async () => {
  const page = await openPage(new URL('../', import.meta.url));
  const { $, run, press, tap } = page;
  const cell = (name) => $('board').children.find((c) => c.ariaLabel.startsWith(name));
  const moved = () => $('board').querySelectorAll('.last').length;
  try {
    page.document.querySelector('input[value="black"]').checked = true;
    press('Enter');
    assert.ok($('board').children[0].ariaLabel.startsWith('h1'), '흑이 아래로 온다');
    press('Escape');
    run(3);
    assert.equal(moved(), 0);
    press('Escape');
    assert.equal(moved(), 2);
    assert.match($('hud').textContent, /^흑 차례/);

    press('Escape');
    page.document.querySelector('input[value="two"]').checked = true;
    tap($('restart'));
    for (const c of $('board').children) c.getBoundingClientRect = () => ({ width: 24 });
    tap(cell('e2'));
    tap(cell('e4'));
    assert.equal(moved(), 0);
    assert.match($('hud').textContent, /한 번 더/);
    tap(cell('e4'));
    assert.equal(moved(), 2);
    assert.equal($('hud').textContent, '흑 차례');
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
      page.document.querySelector('input[value="black"]').checked = true;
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
