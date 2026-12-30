// 그림 논리의 규칙. 칸의 값: 0 모름, 1 칠함, 2 X 표시
export const SIZES = [5, 10];
const DENSITY = 0.6; // 줄 풀이로 풀리는 비율: 5×5 88%, 10×10 83% (3,000판씩 잼)

export function clue(line) { // 이어 칠한 길이들. 빈 줄은 [0]
  const runs = [];
  let n = 0;
  for (const v of [...line, 0]) {
    if (v === 1) n++;
    else if (n) { runs.push(n); n = 0; }
  }
  return runs.length ? runs : [0];
}
export const row = (cells, size, y) => cells.slice(y * size, y * size + size);
export const column = (cells, size, x) => Array.from({ length: size }, (_, y) => cells[y * size + x]);
export const clues = (cells, size) => ({
  rows: Array.from({ length: size }, (_, i) => clue(row(cells, size, i))),
  columns: Array.from({ length: size }, (_, i) => clue(column(cells, size, i))),
});

// 한 줄에서 확실한 칸을 채운다. 가능한 배치가 없으면 null
export function solveLine(line, runs) {
  const n = line.length, may = Array.from({ length: n }, () => [false, false]); // [칠함, 비움]
  const memo = new Map();
  const list = runs[0] === 0 ? [] : runs;
  function place(at, k) { // at부터 k번째 묶음부터 놓을 수 있는가. 되는 배치의 칸을 모두 may에 적는다
    if (at >= n) return k === list.length;
    const id = at * 16 + k;
    if (memo.has(id)) return memo.get(id);
    let ok = false;
    if (line[at] !== 1 && place(at + 1, k)) { may[at][1] = true; ok = true; }
    const end = at + list[k];
    if (k < list.length && end <= n && line.slice(at, end).every((v) => v !== 2) && line[end] !== 1 && place(end + 1, k + 1)) {
      for (let i = at; i < end; i++) may[i][0] = true;
      if (end < n) may[end][1] = true;
      ok = true;
    }
    memo.set(id, ok);
    return ok;
  }
  return place(0, 0) ? may.map(([on, off]) => (on && off ? 0 : on ? 1 : 2)) : null;
}

// 줄 풀이만으로 끝까지 풀리면 답(1과 2), 아니면 null. 풀리면 답은 하나뿐이다
export function solve({ rows, columns }) {
  const size = rows.length, cells = Array(size * size).fill(0);
  for (let changed = true; changed;) {
    changed = false;
    for (let k = 0; k < size * 2; k++) {
      const at = (i) => (k < size ? k * size + i : i * size + k - size);
      const line = Array.from({ length: size }, (_, i) => cells[at(i)]);
      const next = solveLine(line, k < size ? rows[k] : columns[k - size]);
      if (!next) return null;
      next.forEach((v, i) => { if (v !== line[i]) { cells[at(i)] = v; changed = true; } });
    }
  }
  return cells.includes(0) ? null : cells;
}

export function makePuzzle(size, random = Math.random) {
  for (;;) { // 평균 1.2번이면 나온다
    const puzzle = clues(Array.from({ length: size * size }, () => (random() < DENSITY ? 1 : 0)), size);
    if (solve(puzzle)) return puzzle;
  }
}

// ── 한 판 ──
export function newGame(size, random = Math.random) {
  return { size, puzzle: makePuzzle(size, random), cells: Array(size * size).fill(0), time: 0, over: false };
}
export const rowDone = (game, y) => clue(row(game.cells, game.size, y)).join() === game.puzzle.rows[y].join();
export const columnDone = (game, x) => clue(column(game.cells, game.size, x)).join() === game.puzzle.columns[x].join();
// 칸을 value(0, 1, 2)로. 바뀌었으면 true. 저장해 둔 답이 아니라 단서와 맞으면 풀린 것이다
export function set(game, i, value) {
  if (game.over || game.cells[i] === value) return false;
  game.cells[i] = value;
  game.over = game.puzzle.rows.every((_, k) => rowDone(game, k)) && game.puzzle.columns.every((_, k) => columnDone(game, k));
  return true;
}
export function update(game, dt) { if (!game.over) game.time += dt; }
export const record = (game) => Math.max(1, Math.round(game.time * 10)); // 저장하는 값 (0.1초)
