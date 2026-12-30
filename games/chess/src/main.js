import { createMenu } from '../../../common/menu.js';
import { think } from './ai.js';
import { newGame, play, fromOf, toOf, promotionOf, squareName, QUEEN, KNIGHT, ROOK, BISHOP, KING, WHITE, BLACK } from './game.js';

const $ = (id) => document.getElementById(id);
const chosen = (name) => document.querySelector(`input[name="${name}"]:checked`).value;
const NAMES = ['', '폰', '나이트', '비숍', '룩', '퀸', '킹'], GLYPHS = ' ♟♞♝♜♛♚', LETTERS = ' PNBRQK';
const sideName = (side) => (side === WHITE ? '백' : '흑');
const DELAY = 350; // 컴퓨터가 너무 빨리 두면 무엇을 두었는지 보이지 않는다

let game = newGame();
let human = 0;      // 사람이 맡은 쪽. 0이면 둘이서
let level = 'easy', flipped = false;
let picked = -1, cursor = 60;
let aimed = -1;     // 칸이 작을 때 한 번 누른 칸. 다시 눌러야 둔다
let choice = null;  // 승격할 말을 고르는 중인 수들
let moves = [];     // 둔 수 전부. 컴퓨터에게 보낸다
let round = 0;      // 판이나 차례가 바뀌면 늦게 온 답을 버린다
let held = [-1, 0]; // 메뉴가 열린 사이에 온 답 [round, 수]. 이어서 할 때 둔다

let worker = null; // 쓸 수 없으면 null이고, 화면 스레드에서 수를 읽는다
try {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => setTimeout(answer, DELAY, data.id, data.move);
  worker.onerror = () => { // 파일을 받지 못했거나 수를 읽다가 오류가 났다
    worker = null;
    if (!game.result && !myTurn()) ask();
  };
} catch { /* Worker를 만들 수 없는 브라우저 */ }
function answer(id, move) {
  if (id !== round) return;
  if (menu.playing) put(move);
  else held = [id, move];
}

// ── 판: 버튼 64개를 한 번만 만든다 ──
const cells = Array.from({ length: 64 }, (_, i) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.addEventListener('click', (e) => press(i, e.detail === 0)); // detail 0은 키보드
  return button;
});
function layout() { // 흑을 맡으면 판을 돌려 놓는다
  $('board').replaceChildren(...(flipped ? [...cells].reverse() : cells));
}

function draw() {
  const { state, last, check, result } = game;
  const targets = new Set(picked < 0 ? [] : game.moves.filter((m) => fromOf(m) === picked).map(toOf));
  cells.forEach((button, i) => {
    const piece = state.board[i], kind = Math.abs(piece), side = Math.sign(piece);
    button.className = ['cell', (i + (i >> 3)) % 2 ? 'dark' : '', last && (fromOf(last) === i || toOf(last) === i) ? 'last' : '',
      check && kind === KING && side === state.side ? 'check' : '', i === picked ? 'picked' : '', i === aimed ? 'aimed' : '', targets.has(i) ? 'can' : '', piece ? 'full' : ''].filter(Boolean).join(' ');
    button.tabIndex = i === cursor ? 0 : -1;
    button.ariaLabel = `${squareName(i)} ${piece ? sideName(side) + ' ' + NAMES[kind] : '빈칸'}${i === picked ? ' 집음' : ''}${targets.has(i) ? ' 갈 수 있음' : ''}`;
    if (!piece) { button.replaceChildren(); return; }
    const span = document.createElement('span'), letter = document.createElement('i');
    span.className = `piece ${side === WHITE ? 'white' : 'black'}`;
    letter.textContent = LETTERS[kind];
    span.append(GLYPHS[kind] + '\uFE0E', letter); // FE0E: 그림 문자가 아니라 글자로
    button.replaceChildren(span);
  });
  $('promotion').hidden = !choice;
  $('hud').textContent = result ? '끝' : `${sideName(state.side)} 차례${check ? ' · 체크!' : ''}${aimed >= 0 ? ' · 한 번 더 누르면 둡니다' : ''}${human && state.side !== human ? ' · 컴퓨터가 생각 중' : ''}`;
}

// ── 두기 ──
const myTurn = () => !game.result && (!human || game.state.side === human);
function press(i, sure) {
  cursor = i;
  if (!menu.playing || !myTurn()) return;
  choice = null;
  const list = game.moves.filter((m) => fromOf(m) === picked && toOf(m) === i);
  if (list.length && !sure && i !== aimed && cells[i].getBoundingClientRect().width < 32) {
    aimed = i;
    draw();
    return;
  }
  aimed = -1;
  if (list.length === 1) { put(list[0]); return; }
  if (list.length > 1) choose(list);
  else picked = i !== picked && game.moves.some((m) => fromOf(m) === i) ? i : -1;
  draw();
}
function choose(list) {
  choice = list;
  $('promotion').replaceChildren(...[QUEEN, ROOK, BISHOP, KNIGHT].map((kind) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = NAMES[kind];
    button.addEventListener('click', () => put(list.find((m) => promotionOf(m) === kind)));
    return button;
  }));
  $('promotion').hidden = false;
  $('promotion').firstElementChild.focus();
}
function put(m) {
  if (!play(game, m)) return;
  moves.push(m);
  picked = aimed = -1;
  choice = null;
  round++;
  if (myTurn()) cursor = toOf(m);
  draw();
  cells[cursor].focus();
  if (game.result) setTimeout(finish, 900, round); // 마지막 자리를 볼 시간
  else if (!myTurn()) ask();
}
function ask() {
  if (worker) worker.postMessage({ id: round, moves, level });
  else setTimeout(askHere, DELAY, round); // '생각 중'이 먼저 보이게
}
function askHere(id) {
  if (id !== round) return;
  let move = game.moves[0]; // 수 읽기마저 실패하면 아무 수나 두어 판을 잇는다
  try { move = think({ moves, level }).move; } catch { /* 위의 수를 둔다 */ }
  answer(id, move);
}
function finish(id) {
  if (id !== round) return;
  const { winner, reason } = game.result;
  const title = !winner ? '무승부' : !human ? `${sideName(winner)} 승리` : winner === human ? '이겼어요' : '졌어요';
  if (menu.playing) menu.end(title, `${reason} · ${moves.length}수`);
}

const STEP = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 };
const menu = createMenu({
  auto: false,
  start() {
    const mode = chosen('mode');
    human = { white: WHITE, black: BLACK, two: 0 }[mode];
    level = chosen('level');
    flipped = mode === 'black';
    game = newGame();
    moves = [];
    picked = aimed = -1;
    choice = null;
    cursor = flipped ? 4 : 60; // 제 왕
    round++;
    layout();
    draw();
    cells[cursor].focus();
    if (!myTurn()) ask();
  },
  pause: () => `${sideName(game.state.side)} 차례 · ${moves.length}수`,
  resume() {
    cells[cursor].focus();
    if (game.result) finish(round);
    else answer(...held);
  },
  key(code) {
    if (!STEP[code]) return;
    const step = STEP[code], at = flipped ? 63 - cursor : cursor, x = at % 8;
    if ((step === -1 && !x) || (step === 1 && x === 7) || at + step < 0 || at + step > 63) return;
    cursor = flipped ? 63 - (at + step) : at + step;
    draw();
    cells[cursor].focus();
  },
});
layout();
draw();
