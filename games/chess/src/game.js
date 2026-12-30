// 체스의 규칙. 칸은 0(a8)~63(h1), 말은 흰색이 +, 검은색이 -인 수다
import { seeded } from '../../../common/random.js';

export const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
export const WHITE = 1, BLACK = -1;
export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const LETTERS = ' pnbrqk';
export const squareName = (i) => 'abcdefgh'[i & 7] + (8 - (i >> 3));

// 수 = 떠난 칸 | 닿은 칸 << 6 | 승격한 말 << 12. 0(a8에서 a8로)은 수가 아니다
export const fromOf = (m) => m & 63, toOf = (m) => (m >> 6) & 63, promotionOf = (m) => m >> 12;

// 칸마다 갈 수 있는 칸을 미리 센다
const walk = (steps, far) => Array.from({ length: 64 }, (_, i) => steps.map(([dx, dy]) => {
  const list = [];
  for (let x = (i & 7) + dx, y = (i >> 3) + dy; x >= 0 && x < 8 && y >= 0 && y < 8; x += dx, y += dy) {
    list.push(y * 8 + x);
    if (!far) break;
  }
  return list;
}).filter((l) => l.length));
const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]], SLANT = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ROOKS = walk(STRAIGHT, true), BISHOPS = walk(SLANT, true), QUEENS = walk([...STRAIGHT, ...SLANT], true);
const KINGS = walk([...STRAIGHT, ...SLANT], false).map((l) => l.flat());
const KNIGHTS = walk([[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]], false).map((l) => l.flat());
const HITS = { [WHITE]: walk([[-1, -1], [1, -1]], false).map((l) => l.flat()), [BLACK]: walk([[-1, 1], [1, 1]], false).map((l) => l.flat()) }; // 폰이 잡는 칸

// 자리를 가리키는 수 (26비트 둘)
const random = seeded(20261231), bits = () => [Math.floor(random() * 2 ** 26), Math.floor(random() * 2 ** 26)];
const PIECE_KEYS = Array.from({ length: 13 * 64 }, bits), CASTLE_KEYS = Array.from({ length: 16 }, bits), EP_KEYS = Array.from({ length: 65 }, bits), SIDE_KEY = bits();

// castle: 1 흰 킹 쪽, 2 흰 퀸 쪽, 4 검은 킹 쪽, 8 검은 퀸 쪽. ep: 방금 두 칸 간 폰이 지나친 칸 (잡을 폰이 옆에 있을 때만, 없으면 -1)
export function fromFen(fen) {
  const [rows, side, castle, ep, half = '0'] = fen.split(' ');
  const s = { board: Array(64).fill(0), side: side === 'w' ? WHITE : BLACK, castle: 0, ep: -1, half: Number(half), kings: { 1: -1, [-1]: -1 }, a: 0, b: 0, past: [] };
  let i = 0;
  for (const c of rows.replaceAll('/', '')) {
    if (c >= '1' && c <= '8') i += Number(c);
    else put(s, i++, LETTERS.indexOf(c.toLowerCase()) * (c < 'a' ? WHITE : BLACK));
  }
  for (const c of castle) s.castle |= { K: 1, Q: 2, k: 4, q: 8, '-': 0 }[c];
  if (ep !== '-') s.ep = 'abcdefgh'.indexOf(ep[0]) + (8 - Number(ep[1])) * 8;
  return s;
}
function put(s, i, piece) {
  const old = s.board[i];
  if (old) { const k = PIECE_KEYS[(old + 6) * 64 + i]; s.a ^= k[0]; s.b ^= k[1]; }
  if (piece) { const k = PIECE_KEYS[(piece + 6) * 64 + i]; s.a ^= k[0]; s.b ^= k[1]; }
  s.board[i] = piece;
  if (piece === KING || piece === -KING) s.kings[Math.sign(piece)] = i;
}
export function key(s) {
  const c = CASTLE_KEYS[s.castle], e = EP_KEYS[s.ep + 1], t = s.side === WHITE ? [0, 0] : SIDE_KEY;
  return (s.a ^ c[0] ^ e[0] ^ t[0]) * 2 ** 26 + (s.b ^ c[1] ^ e[1] ^ t[1]);
}

// by가 i를 노리는가
export function attacked(s, i, by) {
  const { board } = s;
  for (const j of HITS[-by][i]) if (board[j] === PAWN * by) return true;
  for (const j of KNIGHTS[i]) if (board[j] === KNIGHT * by) return true;
  for (const j of KINGS[i]) if (board[j] === KING * by) return true;
  for (const [lines, piece] of [[ROOKS[i], ROOK * by], [BISHOPS[i], BISHOP * by]]) for (const line of lines) for (const j of line) {
    if (!board[j]) continue;
    if (board[j] === piece || board[j] === QUEEN * by) return true;
    break;
  }
  return false;
}
export const checked = (s) => attacked(s, s.kings[s.side], -s.side);

// 제 왕이 잡히는지는 보지 않은 수들 (make가 거른다)
export function generate(s, captures = false) {
  const { board, side } = s, list = [];
  const add = (from, to) => list.push(from | to << 6);
  for (let i = 0; i < 64; i++) {
    const piece = board[i] * side;
    if (piece <= 0) continue;
    if (piece === PAWN) {
      const last = side === WHITE ? 0 : 7, step = -8 * side, one = i + step;
      const push = (to) => { if (to >> 3 === last) for (const p of [QUEEN, KNIGHT, ROOK, BISHOP]) list.push(i | to << 6 | p << 12); else add(i, to); };
      for (const to of HITS[side][i]) if (board[to] * side < 0 || (to === s.ep && !board[to])) push(to);
      if (!board[one] && (!captures || one >> 3 === last)) {
        push(one);
        if (!captures && i >> 3 === (side === WHITE ? 6 : 1) && !board[one + step]) add(i, one + step);
      }
    } else if (piece === KNIGHT || piece === KING) {
      for (const to of piece === KING ? KINGS[i] : KNIGHTS[i]) if (captures ? board[to] * side < 0 : board[to] * side <= 0) add(i, to);
    } else {
      for (const line of piece === ROOK ? ROOKS[i] : piece === BISHOP ? BISHOPS[i] : QUEENS[i]) for (const to of line) {
        if (board[to]) { if (board[to] * side < 0) add(i, to); break; }
        if (!captures) add(i, to);
      }
    }
  }
  if (!captures) { // 캐슬링: 사이가 비고, 왕이 있는 칸·지나는 칸이 공격받지 않아야 한다 (닿는 칸은 make가 본다)
    const home = side === WHITE ? 60 : 4, rights = side === WHITE ? s.castle : s.castle >> 2;
    if (rights & 3 && !attacked(s, home, -side)) {
      if (rights & 1 && !board[home + 1] && !board[home + 2] && !attacked(s, home + 1, -side)) add(home, home + 2);
      if (rights & 2 && !board[home - 1] && !board[home - 2] && !board[home - 3] && !attacked(s, home - 1, -side)) add(home, home - 2);
    }
  }
  return list;
}

const LOSES = { 60: 3, 63: 1, 56: 2, 4: 12, 7: 4, 0: 8 }; // 이 칸에서 떠나거나 이 칸이 잡히면 잃는 캐슬링
export function make(s, m) {
  const { board, side } = s, from = fromOf(m), to = toOf(m), piece = board[from], promotion = promotionOf(m);
  const pawn = piece === PAWN * side, ep = pawn && to === s.ep && !board[to], at = ep ? to + 8 * side : to;
  s.past.push({ m, piece, taken: board[at], at, castle: s.castle, ep: s.ep, half: s.half, key: key(s) });
  s.half = pawn || board[at] ? 0 : s.half + 1;
  if (ep) put(s, at, 0);
  put(s, from, 0);
  put(s, to, promotion ? promotion * side : piece);
  if (piece === KING * side && Math.abs(to - from) === 2) { // 룩도 옮긴다
    const right = to > from;
    put(s, right ? to + 1 : to - 2, 0);
    put(s, right ? to - 1 : to + 1, ROOK * side);
  }
  s.castle &= ~((LOSES[from] ?? 0) | (LOSES[to] ?? 0));
  s.ep = -1;
  if (pawn && Math.abs(to - from) === 16) {
    const mid = (from + to) / 2;
    if (HITS[side][mid].some((j) => board[j] === -PAWN * side)) s.ep = mid; // 잡을 폰이 있을 때만 적어야 같은 자리를 알아본다
  }
  s.side = -side;
  if (!attacked(s, s.kings[side], -side)) return true;
  unmake(s);
  return false;
}
export function unmake(s) {
  const { m, piece, taken, at, castle, ep, half } = s.past.pop(), from = fromOf(m), to = toOf(m), side = -s.side;
  if (piece === KING * side && Math.abs(to - from) === 2) {
    const right = to > from;
    put(s, right ? to - 1 : to + 1, 0);
    put(s, right ? to + 1 : to - 2, ROOK * side);
  }
  put(s, to, 0);
  put(s, at, taken);
  put(s, from, piece);
  Object.assign(s, { side, castle, ep, half });
}

// 정말 둘 수 있는 수들
export function legal(s) {
  return generate(s).filter((m) => { if (!make(s, m)) return false; unmake(s); return true; });
}
export function perft(s, depth) {
  if (!depth) return 1;
  let n = 0;
  for (const m of generate(s)) if (make(s, m)) { n += perft(s, depth - 1); unmake(s); }
  return n;
}

// 어느 쪽도 외통을 만들 수 없는 기물: 왕만, 왕+나이트 하나, 왕+같은 색 칸의 비숍들
export function lacking(board) {
  const rest = board.flatMap((p, i) => (p && Math.abs(p) !== KING ? [[Math.abs(p), (i + (i >> 3)) % 2]] : []));
  if (rest.some(([p]) => p !== KNIGHT && p !== BISHOP)) return false;
  return rest.length < 2 || rest.every(([p, color]) => p === BISHOP && color === rest[0][1]);
}
// 같은 자리(둘 차례·캐슬링·앙파상까지)가 지금을 넣어 몇 번 나왔는가
export function repeats(s) {
  const now = key(s);
  let n = 1;
  for (let i = s.past.length - 2; i >= 0 && s.past.length - i <= s.half; i -= 2) if (s.past[i].key === now) n++;
  return n;
}

// ── 한 판 ──
export function newGame(fen = START) {
  const game = { state: fromFen(fen), moves: [], last: 0, check: false, result: null };
  judge(game);
  return game;
}
// result: { winner: 1 | -1 | 0, reason }. 외통이 다른 무승부보다 먼저다
function judge(game) {
  const s = game.state;
  game.moves = legal(s);
  game.check = checked(s);
  if (!game.moves.length) game.result = game.check ? { winner: -s.side, reason: '체크메이트' } : { winner: 0, reason: '스테일메이트' };
  else if (lacking(s.board)) game.result = { winner: 0, reason: '기물 부족' };
  else if (repeats(s) >= 3) game.result = { winner: 0, reason: '같은 자리 3회 반복' };
  else if (s.half >= 100) game.result = { winner: 0, reason: '50수 동안 잡기와 폰의 움직임이 없음' };
}
export function play(game, m) {
  if (game.result || !game.moves.includes(m)) return false;
  make(game.state, m);
  game.last = m;
  judge(game);
  return true;
}
