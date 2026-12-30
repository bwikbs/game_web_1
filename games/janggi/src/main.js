import { createMenu } from '../../../common/menu.js';
import { think } from './ai.js';
import { newGame, play, points, fromOf, toOf, PASS, GUNG, CHO, HAN, SETUPS, SETUP_NAMES } from './game.js';

const $ = (id) => document.getElementById(id);
const chosen = (name) => document.querySelector(`input[name="${name}"]:checked`).value;
const sideName = (side) => (side === CHO ? '초' : '한');
// 한자와, 한자 글꼴이 없어도 알아볼 한글
const HANJA = { [CHO]: ' 卒士象馬包車楚', [HAN]: ' 兵士象馬包車漢' }, HANGUL = { [CHO]: ' 졸사상마포차초', [HAN]: ' 병사상마포차한' };
const GAPS = ['', '17%', '17%', '9%', '9%', '9%', '9%', '2%']; // 말의 크기
const DELAY = 350; // 컴퓨터가 너무 빨리 두면 무엇을 두었는지 보이지 않는다

let game = newGame();
let human = 0;      // 사람이 맡은 쪽. 0이면 둘이서
let level = 'easy', flipped = false;
let setups = { cho: 'inner', han: 'inner' };
let picked = -1, cursor = 76;
let aimed = -1;     // 칸이 작을 때 한 번 누른 칸. 다시 눌러야 둔다
let moves = [];     // 둔 수 전부. 컴퓨터에게 보낸다
let round = 0;      // 판이나 차례가 바뀌면 늦게 온 답을 버린다
let restedAt = -Infinity; // 마지막으로 쉰 때 (ms)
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

for (const id of ['cho', 'han']) {
  $(id).append(...Object.keys(SETUPS).map((key) => {
    const option = document.createElement('option');
    option.value = key;
    option.textContent = `${SETUP_NAMES[key]} (${SETUPS[key]})`;
    return option;
  }));
  $(id).value = 'inner';
}

// ── 판: 버튼 90개를 한 번만 만든다 ──
const cells = Array.from({ length: 90 }, (_, i) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.addEventListener('click', (e) => press(i, e.detail === 0)); // detail 0은 키보드
  return button;
});
function layout() { // 한을 맡으면 판을 돌려 놓는다
  $('cells').replaceChildren(...(flipped ? [...cells].reverse() : cells));
}

function draw() {
  const { state, last, check, facing, result } = game;
  const targets = new Set(picked < 0 ? [] : game.moves.filter((m) => m !== PASS && fromOf(m) === picked).map(toOf));
  cells.forEach((button, i) => {
    const piece = state.board[i], kind = Math.abs(piece), side = Math.sign(piece);
    button.className = ['cell', last && last !== PASS && (fromOf(last) === i || toOf(last) === i) ? 'last' : '',
      check && kind === GUNG && side === state.side ? 'check' : '', i === picked ? 'picked' : '', i === aimed ? 'aimed' : '', targets.has(i) ? 'can' : '', piece ? 'full' : ''].filter(Boolean).join(' ');
    button.tabIndex = i === cursor ? 0 : -1;
    button.ariaLabel = `${i % 9 + 1}열 ${Math.floor(i / 9) + 1}행 ${piece ? sideName(side) + ' ' + (kind === GUNG ? '궁' : HANGUL[side][kind]) : '빈칸'}${i === picked ? ' 집음' : ''}${targets.has(i) ? ' 갈 수 있음' : ''}`;
    if (!piece) { button.replaceChildren(); return; }
    const span = document.createElement('span'), hanja = document.createElement('b'), hangul = document.createElement('i');
    hangul.className = side === CHO ? 'cho' : 'han';
    span.className = `piece ${hangul.className}`;
    span.style.setProperty('--gap', GAPS[kind]);
    hanja.textContent = HANJA[side][kind];
    hangul.textContent = HANGUL[side][kind];
    span.append(hanja);
    button.replaceChildren(span, hangul);
  });
  $('pass').disabled = !myTurn() || !game.moves.includes(PASS);
  const turn = result ? '끝' : `${sideName(state.side)} 차례${check ? ' · 장군!' : ''}${facing ? ' · 빅장: 피하지 않으면 무승부' : ''}${last === PASS ? ` · ${sideName(-state.side)} 쉼` : ''}${aimed >= 0 ? ' · 한 번 더 누르면 둡니다' : ''}${human && state.side !== human ? ' · 컴퓨터가 생각 중' : ''}`;
  $('hud').textContent = `${turn} · 초 ${points(game, CHO)}점 한 ${points(game, HAN)}점`;
}

// ── 두기 ──
function myTurn() { return !game.result && (!human || game.state.side === human); }
function press(i, sure) {
  cursor = i;
  if (!menu.playing || !myTurn()) return;
  const m = game.moves.find((m) => m !== PASS && fromOf(m) === picked && toOf(m) === i);
  if (m && !sure && i !== aimed && cells[i].getBoundingClientRect().width < 32) {
    aimed = i;
    draw();
    return;
  }
  if (m) { put(m); return; }
  aimed = -1;
  picked = i !== picked && game.moves.some((m) => m !== PASS && fromOf(m) === i) ? i : -1;
  draw();
}
function put(m) {
  if (!play(game, m)) return;
  moves.push(m);
  if (m === PASS) restedAt = performance.now();
  picked = aimed = -1;
  round++;
  if (myTurn() && m !== PASS) cursor = toOf(m);
  draw();
  cells[cursor].focus();
  if (game.result) setTimeout(finish, 900, round); // 마지막 자리를 볼 시간
  else if (!myTurn()) ask();
}
function rest() { // 연달아 누른 것이 상대의 쉬기가 되어 판이 끝나지 않게
  if (menu.playing && myTurn() && performance.now() - restedAt > 400) put(PASS);
}
function ask() {
  if (worker) worker.postMessage({ id: round, moves, level, ...setups });
  else setTimeout(askHere, DELAY, round); // '생각 중'이 먼저 보이게
}
function askHere(id) {
  if (id !== round) return;
  let move = game.moves[0]; // 수 읽기마저 실패하면 아무 수나 두어 판을 잇는다
  try { move = think({ moves, level, ...setups }).move; } catch { /* 위의 수를 둔다 */ }
  answer(id, move);
}
function finish(id) {
  if (id !== round) return;
  const { winner, reason } = game.result;
  const title = !winner ? '무승부' : !human ? `${sideName(winner)} 승리` : winner === human ? '이겼어요' : '졌어요';
  if (menu.playing) menu.end(title, `${reason} · ${moves.length}수`);
}
$('pass').addEventListener('click', rest);

const STEP = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -9, ArrowDown: 9 };
const menu = createMenu({
  auto: false,
  start() {
    const mode = chosen('mode');
    human = { cho: CHO, han: HAN, two: 0 }[mode];
    level = chosen('level');
    flipped = mode === 'han';
    setups = { cho: $('cho').value, han: $('han').value };
    game = newGame(setups);
    moves = [];
    picked = aimed = -1;
    cursor = flipped ? 13 : 76; // 제 궁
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
  key(code, repeat) {
    if (code === 'KeyS') { if (!repeat) rest(); return; } // 둘이서 둘 때 누르고 있으면 양쪽이 다 쉬어 판이 끝난다
    if (!STEP[code]) return;
    const step = STEP[code], at = flipped ? 89 - cursor : cursor, x = at % 9;
    if ((step === -1 && !x) || (step === 1 && x === 8) || at + step < 0 || at + step > 89) return;
    cursor = flipped ? 89 - (at + step) : at + step;
    draw();
    cells[cursor].focus();
  },
});
layout();
draw();
