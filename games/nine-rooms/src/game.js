// 아홉 방 숫자의 규칙. 방은 가로 w칸, 세로 h칸이고 숫자는 1부터 w*h까지다. 0은 빈칸
// left: 처음에 남기는 숫자의 수, hidden: 들어갈 자리가 하나뿐인 숫자까지 찾아야 풀린다
export const LEVELS = {
  six: { w: 3, h: 2, left: 14, hidden: false },
  easy: { w: 3, h: 3, left: 38, hidden: false },
  normal: { w: 3, h: 3, left: 28, hidden: true },
};

const range = (n) => Array.from({ length: n }, (_, i) => i);
function shuffle(list, random) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// 숫자가 한 번씩만 들어가는 묶음(가로줄, 세로줄, 방)과, 칸마다 같은 묶음에 든 다른 칸들
export function layout(w, h) {
  const n = w * h, units = [];
  for (const k of range(n)) {
    const x = k % h * w, y = Math.floor(k / h) * h; // 방은 가로로 h개, 세로로 w개 놓인다
    units.push(range(n).map((i) => k * n + i), range(n).map((i) => i * n + k), range(n).map((i) => (y + Math.floor(i / w)) * n + x + i % w));
  }
  const peers = range(n * n).map((c) => [...new Set(units.filter((u) => u.includes(c)).flat())].filter((p) => p !== c));
  return { n, units, peers };
}

const single = (mask) => (mask & (mask - 1)) === 0;
// 칸에 넣을 수 있는 숫자들. 숫자 v는 비트 v-1
function options({ n, peers }, cells, c) {
  let mask = (1 << n) - 1;
  for (const p of peers[c]) if (cells[p]) mask &= ~(1 << (cells[p] - 1));
  return mask;
}

// 확실한 칸만 채워 끝까지 풀리면 답, 아니면 null. 찍지 않으므로 풀리면 답은 하나뿐이다
export function solve(map, clues, hidden) {
  const { n, units } = map, cells = clues.slice();
  for (let more = true; more;) {
    more = false;
    cells.forEach((v, c) => {
      if (v) return;
      const mask = options(map, cells, c);
      if (mask && single(mask)) { cells[c] = 32 - Math.clz32(mask); more = true; }
    });
    if (more || !hidden) continue;
    for (const unit of units) for (let v = 1; v <= n; v++) {
      if (unit.some((c) => cells[c] === v)) continue;
      const spots = unit.filter((c) => !cells[c] && options(map, cells, c) >> (v - 1) & 1);
      if (spots.length === 1) { cells[spots[0]] = v; more = true; }
    }
  }
  return cells.includes(0) ? null : cells;
}

// 빈 판을 규칙에 맞게 무작위로 채운다. 넣을 숫자가 가장 적은 칸부터
function fill(map, cells, random) {
  let at = -1, list = null;
  for (let c = 0; c < cells.length; c++) {
    if (cells[c]) continue;
    const mask = options(map, cells, c), can = range(map.n).filter((v) => mask >> v & 1);
    if (!list || can.length < list.length) [at, list] = [c, can];
  }
  if (!list) return true;
  for (const v of shuffle(list, random)) {
    cells[at] = v + 1;
    if (fill(map, cells, random)) return true;
  }
  cells[at] = 0;
  return false;
}

export function makePuzzle(level, random = Math.random) {
  const { w, h, left, hidden } = LEVELS[level], map = layout(w, h);
  for (let tries = 1; ; tries++) {
    const cells = Array(map.n ** 2).fill(0);
    fill(map, cells, random);
    let count = cells.length;
    for (const c of shuffle(range(cells.length), random)) { // 풀리는 동안만 비운다
      if (count === left) break;
      const v = cells[c];
      cells[c] = 0;
      if (solve(map, cells, hidden)) count--;
      else cells[c] = v;
    }
    if (count === left && !(hidden && solve(map, cells, false))) return { clues: cells, tries };
  }
}

// ── 한 판 ──
export function newGame(level, random = Math.random) {
  const { w, h } = LEVELS[level], { clues } = makePuzzle(level, random);
  return { level, w, h, ...layout(w, h), clues, cells: clues.slice(), time: 0, over: false };
}
// 같은 묶음에 같은 숫자가 또 있는 칸들. 답과 견주지 않는다
export function clashes(game) {
  return new Set(range(game.cells.length).filter((c) => game.cells[c] && game.peers[c].some((p) => game.cells[p] === game.cells[c])));
}
// 숫자를 넣거나(0이면 지우기) 바꾼다. 바뀌었으면 true
export function put(game, c, v) {
  if (game.over || game.clues[c] || v > game.n || game.cells[c] === v) return false;
  game.cells[c] = v;
  game.over = !game.cells.includes(0) && !clashes(game).size;
  return true;
}
export function update(game, dt) { if (!game.over) game.time += dt; }
export const record = (game) => Math.max(1, Math.round(game.time * 10)); // 저장하는 값 (0.1초)
