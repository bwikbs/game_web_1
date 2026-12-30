// 흑백 뒤집기의 규칙과 컴퓨터. 칸의 값: 0 빈칸, 1 사람(검정), -1 컴퓨터(흰색)
const N = 8;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export const DEPTHS = { easy: 1, hard: 4 };
// 구석은 크게, 구석 옆은 빼앗기기 쉬워 낮게 본다
const VALUE = [
  100, -25, 10, 5, 5, 10, -25, 100,
  -25, -45, 1, 1, 1, 1, -45, -25,
  10, 1, 3, 2, 2, 3, 1, 10,
  5, 1, 2, 1, 1, 2, 1, 5,
];
const value = (i) => VALUE[i < 32 ? i : 63 - i];

export function newGame() {
  const cells = Array(64).fill(0);
  cells[27] = cells[36] = -1;
  cells[28] = cells[35] = 1;
  return { cells, turn: 1, passed: false, over: false, last: -1, flipped: [] };
}

// at에 두면 뒤집힐 칸들. 둘 수 없으면 빈 배열
export function flips(cells, at, side) {
  if (cells[at]) return [];
  const all = [], x0 = at % N, y0 = (at / N) | 0;
  for (const [dx, dy] of DIRS) {
    const line = [];
    let x = x0 + dx, y = y0 + dy;
    while (x >= 0 && x < N && y >= 0 && y < N && cells[y * N + x] === -side) { line.push(y * N + x); x += dx; y += dy; }
    if (line.length && x >= 0 && x < N && y >= 0 && y < N && cells[y * N + x] === side) all.push(...line);
  }
  return all;
}
export function moves(cells, side) {
  const list = [];
  for (let i = 0; i < 64; i++) if (!cells[i] && flips(cells, i, side).length) list.push(i);
  return list;
}
export const count = (cells, side) => cells.filter((v) => v === side).length;

// 지금 차례(game.turn)가 at에 둔다. 둘 수 없으면 false. passed는 상대가 둘 곳이 없어 넘겼다는 뜻
export function play(game, at) {
  const flipped = game.over ? [] : flips(game.cells, at, game.turn);
  if (!flipped.length) return false;
  for (const i of [at, ...flipped]) game.cells[i] = game.turn;
  Object.assign(game, { last: at, flipped, passed: false, turn: -game.turn });
  if (!moves(game.cells, game.turn).length) {
    game.turn = -game.turn;
    if (moves(game.cells, game.turn).length) game.passed = true;
    else game.over = true;
  }
  return true;
}

function evaluate(cells, side) {
  let sum = 0, stones = 0;
  for (let i = 0; i < 64; i++) if (cells[i]) { sum += cells[i] * side * value(i); stones++; }
  if (stones > 52) return sum + 10 * (count(cells, side) - count(cells, -side));
  return sum + 6 * (moves(cells, side).length - moves(cells, -side).length);
}
function search(cells, side, depth, low, high, passed) {
  if (depth <= 0) return evaluate(cells, side);
  const list = moves(cells, side);
  if (!list.length) {
    if (passed) return 1000 * Math.sign(count(cells, side) - count(cells, -side)) + count(cells, side) - count(cells, -side);
    return -search(cells, -side, depth, -high, -low, true);
  }
  list.sort((a, b) => value(b) - value(a)); // 좋은 자리부터 봐야 많이 잘린다
  for (const at of list) {
    const next = cells.slice();
    for (const i of [at, ...flips(cells, at, side)]) next[i] = side;
    low = Math.max(low, -search(next, -side, depth - 1, -high, -low, false));
    if (low >= high) break;
  }
  return low;
}
// side의 최선 수. 값이 같으면 random으로 고른다. 둘 곳이 없으면 -1
export function best(cells, side, depth, random = Math.random) {
  let top = -Infinity, picks = [];
  for (const at of moves(cells, side)) {
    const next = cells.slice();
    for (const i of [at, ...flips(cells, at, side)]) next[i] = side;
    const v = -search(next, -side, depth - 1, -Infinity, 1 - top, false); // 지금까지의 최선보다 낮은 수는 일찍 그친다
    if (v > top) { top = v; picks = [at]; } else if (v === top) picks.push(at);
  }
  return picks.length ? picks[Math.floor(random() * picks.length)] : -1;
}
