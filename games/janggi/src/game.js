// 장기의 규칙. 칸은 y * 9 + x (0이 한의 왼쪽 끝, 89가 초의 오른쪽 끝). 말은 초가 +, 한이 -인 수다
import { seeded } from '../../../common/random.js';

export const JOL = 1, SA = 2, SANG = 3, MA = 4, PO = 5, CHA = 6, GUNG = 7;
export const CHO = 1, HAN = -1;
export const POINTS = [0, 2, 3, 3, 5, 7, 13, 0]; // 점수판에 쓰는 말의 점수
export const PASS = 1 << 14;                    // 한 수 쉬기
export const fromOf = (m) => m & 127, toOf = (m) => (m >> 7) & 127;

// 상차림: 두는 사람이 볼 때 왼쪽부터 마·상의 자리 (왼쪽 둘, 오른쪽 둘)
export const SETUPS = { inner: '마상상마', outer: '상마마상', left: '상마상마', right: '마상마상' };
export const SETUP_NAMES = { inner: '안상차림', outer: '바깥상차림', left: '왼상차림', right: '오른상차림' };

const inside = (x, y) => x >= 0 && x < 9 && y >= 0 && y < 10;
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]], SLANT = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const table = (f) => Array.from({ length: 90 }, (_, i) => f(i % 9, Math.floor(i / 9), i));
const palaceOf = (x, y) => (x < 3 || x > 5 ? 0 : y > 6 ? CHO : y < 3 ? HAN : 0);
const isPoint = (x, y) => palaceOf(x, y) && (x + (y > 6 ? y - 7 : y) + 1) % 2 === 0; // 대각선이 지나는 다섯 점
// 궁성 안의 대각선으로 이어진 칸들. 모서리에서는 [가운데, 맞은편 모서리], 가운데에서는 [모서리] 네 줄
const DIAGONALS = table((x, y) => (!isPoint(x, y) ? [] : SLANT.map(([dx, dy]) => {
  const line = [];
  for (let a = x + dx, b = y + dy; inside(a, b) && palaceOf(a, b) === palaceOf(x, y); a += dx, b += dy) line.push(b * 9 + a);
  return line;
}).filter((l) => l.length)));
const LINES = table((x, y, i) => [...ORTHO.map(([dx, dy]) => {
  const line = [];
  for (let a = x + dx, b = y + dy; inside(a, b); a += dx, b += dy) line.push(b * 9 + a);
  return line;
}).filter((l) => l.length), ...DIAGONALS[i]]);
const COURT = table((x, y, i) => (!palaceOf(x, y) ? [] : [...ORTHO.filter(([dx, dy]) => palaceOf(x + dx, y + dy) === palaceOf(x, y)).map(([dx, dy]) => i + dy * 9 + dx), ...DIAGONALS[i].map((l) => l[0])])); // 궁과 사가 갈 칸
const JOLS = Object.fromEntries([CHO, HAN].map((side) => [side, table((x, y, i) => [
  ...[[1, 0], [-1, 0], [0, -side]].filter(([dx, dy]) => inside(x + dx, y + dy)).map(([dx, dy]) => i + dy * 9 + dx),
  ...DIAGONALS[i].map((l) => l[0]).filter((j) => (Math.floor(j / 9) - y) * -side > 0 && palaceOf(x, y) === -side),
])]));
// [닿는 칸, 멱...]. 상은 곧게 한 칸, 비스듬히 두 칸
const leaps = (far) => table((x, y) => ORTHO.flatMap(([dx, dy]) => [1, -1].flatMap((t) => {
  const sx = dx || t, sy = dy || t, at = (k) => [x + dx + sx * k, y + dy + sy * k], end = at(far);
  return inside(...end) ? [[end, ...Array.from({ length: far }, (_, k) => at(k))].map(([a, b]) => b * 9 + a)] : [];
})));
const MAS = leaps(1), SANGS = leaps(2);
// 거꾸로: 이 칸을 노리는 마·상의 [자리, 멱...]
const reverse = (moves) => { const r = table(() => []); moves.forEach((list, from) => list.forEach(([to, ...legs]) => r[to].push([from, ...legs]))); return r; };
const FROM_MA = reverse(MAS), FROM_SANG = reverse(SANGS);
const FROM_JOL = Object.fromEntries([CHO, HAN].map((side) => { const r = table(() => []); JOLS[side].forEach((list, from) => list.forEach((to) => r[to].push(from))); return [side, r]; }));

const random = seeded(20261231), bits = () => [Math.floor(random() * 2 ** 26), Math.floor(random() * 2 ** 26)];
const PIECE_KEYS = Array.from({ length: 15 * 90 }, bits), SIDE_KEY = bits();
const NAMES = ' 졸사상마포차궁';

// board: 90칸. quiet: 잡은 것 없이 지난 수
export function newState(board, side = CHO) {
  const s = { board: Array(90).fill(0), side, kings: { 1: -1, [-1]: -1 }, quiet: 0, a: 0, b: 0, past: [] };
  board.forEach((p, i) => { if (p) put(s, i, p); });
  return s;
}
export function startBoard(cho, han) {
  const board = Array(90).fill(0);
  for (const [side, setup] of [[CHO, cho], [HAN, han]]) {
    const row = (y) => (side === CHO ? 9 - y : y) * 9, x = (i) => (side === CHO ? i : 8 - i); // 제 쪽에서 본 왼쪽
    const [a, b, c, d] = SETUPS[setup];
    ['차', a, b, '사', '', '사', c, d, '차'].forEach((n, i) => { if (n) board[row(0) + x(i)] = side * NAMES.indexOf(n); });
    board[row(1) + 4] = side * GUNG;
    board[row(2) + 1] = board[row(2) + 7] = side * PO;
    for (const i of [0, 2, 4, 6, 8]) board[row(3) + i] = side * JOL;
  }
  return board;
}
function put(s, i, piece) {
  const old = s.board[i];
  if (old) { const k = PIECE_KEYS[(old + 7) * 90 + i]; s.a ^= k[0]; s.b ^= k[1]; }
  if (piece) { const k = PIECE_KEYS[(piece + 7) * 90 + i]; s.a ^= k[0]; s.b ^= k[1]; }
  s.board[i] = piece;
  if (piece === GUNG || piece === -GUNG) s.kings[Math.sign(piece)] = i;
}
export const key = (s) => (s.side === CHO ? s.a * 2 ** 26 + s.b : (s.a ^ SIDE_KEY[0]) * 2 ** 26 + (s.b ^ SIDE_KEY[1]));

export function attacked(s, i, by) {
  const { board } = s;
  for (const line of LINES[i]) {
    let screen = 0; // 포가 넘을 말
    for (const j of line) {
      const p = board[j];
      if (!p) continue;
      if (screen) { if (p === PO * by) return true; break; }
      if (p === CHA * by) return true;
      if (Math.abs(p) === PO) break; // 포는 포를 넘지 못한다
      screen = p;
    }
  }
  for (const j of FROM_JOL[by][i]) if (board[j] === JOL * by) return true;
  for (const [j, a] of FROM_MA[i]) if (board[j] === MA * by && !board[a]) return true;
  for (const [j, a, b] of FROM_SANG[i]) if (board[j] === SANG * by && !board[a] && !board[b]) return true;
  return false;
}
export const checked = (s) => attacked(s, s.kings[s.side], -s.side);
// 빅장: 두 궁이 같은 줄에서 사이에 아무것도 없이 마주 봄
export function facing(s) {
  const a = s.kings[1], b = s.kings[-1];
  if (a % 9 !== b % 9) return false;
  for (let i = Math.min(a, b) + 9; i < Math.max(a, b); i += 9) if (s.board[i]) return false;
  return true;
}

export function generate(s, captures = false) {
  const { board, side } = s, list = [];
  const add = (from, to) => { if (captures ? board[to] * side < 0 : board[to] * side <= 0) list.push(from | to << 7); };
  for (let i = 0; i < 90; i++) {
    const piece = board[i] * side;
    if (piece <= 0) continue;
    if (piece === JOL) for (const to of JOLS[side][i]) add(i, to);
    else if (piece === SA || piece === GUNG) for (const to of COURT[i]) add(i, to);
    else if (piece === MA) { for (const [to, a] of MAS[i]) if (!board[a]) add(i, to); }
    else if (piece === SANG) { for (const [to, a, b] of SANGS[i]) if (!board[a] && !board[b]) add(i, to); }
    else if (piece === CHA) { for (const line of LINES[i]) for (const to of line) { add(i, to); if (board[to]) break; } }
    else for (const line of LINES[i]) {
      let over = false;
      for (const to of line) {
        const p = board[to];
        if (Math.abs(p) === PO) break; // 포를 넘지도 잡지도 못한다
        if (!over) over = p !== 0;
        else { add(i, to); if (p) break; }
      }
    }
  }
  if (!captures && !checked(s)) list.push(PASS); // 장군일 때는 쉴 수 없다
  return list;
}

export function make(s, m) {
  const { side } = s, before = { m, taken: 0, quiet: s.quiet, key: key(s), facing: facing(s), checked: checked(s) };
  s.past.push(before);
  if (m !== PASS) {
    const from = fromOf(m), to = toOf(m);
    before.taken = s.board[to];
    put(s, to, s.board[from]);
    put(s, from, 0);
  }
  s.quiet = before.taken ? 0 : s.quiet + 1;
  s.side = -side;
  if (!attacked(s, s.kings[side], -side)) return true;
  unmake(s);
  return false;
}
export function unmake(s) {
  const { m, taken, quiet } = s.past.pop();
  if (m !== PASS) {
    put(s, fromOf(m), s.board[toOf(m)]);
    put(s, toOf(m), taken);
  }
  s.side = -s.side;
  s.quiet = quiet;
}
export function legal(s) {
  return generate(s).filter((m) => { if (!make(s, m)) return false; unmake(s); return true; });
}
// 마주 본 채로 상대까지 한 수를 두었는데 아직 마주 보고 있다
export const bikjang = (s) => Boolean(s.past.at(-1)?.facing) && facing(s);

// 지금 자리가 times번째 나왔으면 { loser }: 그사이 자기 수마다 장군을 부른 쪽, 없으면 0. 아니면 null
export function repetition(s, times) {
  const now = key(s), { past } = s;
  let n = 1, first = -1;
  for (let i = past.length - 2; i >= 0 && past.length - i <= s.quiet; i -= 2) if (past[i].key === now && ++n === times) { first = i; break; }
  if (first < 0) return null;
  // past[i].checked는 그 자리에서 둘 차례인 쪽이 장군을 받고 있었는가. first+1부터 지금까지의 자리를 본다
  const states = [...past.slice(first + 1).map((p) => p.checked), checked(s)];
  const mine = states.filter((_, k) => k % 2 === 1), yours = states.filter((_, k) => k % 2 === 0); // 홀수 번째 뒤에는 지금 둘 쪽의 차례
  if (mine.every(Boolean) && !yours.every(Boolean)) return { loser: -s.side };
  if (yours.every(Boolean) && !mine.every(Boolean)) return { loser: s.side };
  return { loser: 0 };
}
export const QUIET = 100;

// ── 한 판 ──
export function newGame({ cho = 'inner', han = 'inner', board, side } = {}) {
  const game = { state: newState(board ?? startBoard(cho, han), side), moves: [], last: 0, check: false, facing: false, result: null };
  judge(game);
  return game;
}
function judge(game) {
  const s = game.state, again = repetition(s, 3);
  game.moves = legal(s);
  game.check = checked(s);
  game.facing = facing(s);
  if (!game.moves.length) game.result = { winner: -s.side, reason: '외통' };
  else if (bikjang(s)) game.result = { winner: 0, reason: '빅장' };
  else if (again?.loser) game.result = { winner: -again.loser, reason: '장군을 되풀이해 반칙' };
  else if (again) game.result = { winner: 0, reason: '같은 자리 3회 반복' };
  else if (s.past.at(-1)?.m === PASS && s.past.at(-2)?.m === PASS) game.result = { winner: 0, reason: '둘 다 한 수 쉼' };
  else if (s.quiet >= QUIET) game.result = { winner: 0, reason: '100수 동안 잡은 말이 없음' };
}
export function play(game, m) {
  if (game.result || !game.moves.includes(m)) return false;
  make(game.state, m);
  game.last = m;
  judge(game);
  return true;
}
export const points = (game, side) => game.state.board.reduce((n, p) => n + (p * side > 0 ? POINTS[Math.abs(p)] : 0), 0);
