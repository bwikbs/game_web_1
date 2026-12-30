// 지뢰 꽃밭의 규칙
export const LEVELS = { small: { w: 9, h: 9, mines: 10 }, big: { w: 16, h: 16, mines: 40 } };

export function newGame(level, random = Math.random) {
  const { w, h, mines } = LEVELS[level];
  return {
    random, level, w, h, mines, placed: false, time: 0, over: false, won: false, hit: -1,
    cells: Array.from({ length: w * h }, () => ({ mine: false, around: 0, open: false, flag: false })),
  };
}

export function neighbors(game, i) {
  const { w, h } = game, x = i % w, y = (i - x) / w, list = [];
  for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) {
    for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) if (a !== x || b !== y) list.push(b * w + a);
  }
  return list;
}

// 첫 칸과 그 둘레에는 지뢰를 놓지 않는다
function place(game, first) {
  const safe = new Set([first, ...neighbors(game, first)]);
  const spots = game.cells.map((_, i) => i).filter((i) => !safe.has(i));
  for (let k = 0; k < game.mines; k++) {
    const j = k + Math.floor(game.random() * (spots.length - k));
    [spots[k], spots[j]] = [spots[j], spots[k]];
    game.cells[spots[k]].mine = true;
  }
  game.cells.forEach((c, i) => { c.around = neighbors(game, i).filter((n) => game.cells[n].mine).length; });
  game.placed = true;
}

// 연 칸이 있으면 true. 깃발 칸은 열리지 않는다
export function open(game, i) {
  const cell = game.cells[i];
  if (game.over || cell.open || cell.flag) return false;
  if (!game.placed) place(game, i);
  cell.open = true;
  if (cell.mine) {
    Object.assign(game, { over: true, hit: i });
    return true;
  }
  const queue = [i];
  while (queue.length) {
    const at = queue.pop();
    if (game.cells[at].around) continue;
    for (const n of neighbors(game, at)) {
      const c = game.cells[n];
      if (c.open || c.flag) continue;
      c.open = true;
      queue.push(n);
    }
  }
  if (game.cells.every((c) => c.open !== c.mine)) game.over = game.won = true;
  return true;
}

export function toggleFlag(game, i) {
  const cell = game.cells[i];
  if (game.over || cell.open) return false;
  cell.flag = !cell.flag;
  return true;
}
export const flagsLeft = (game) => game.mines - game.cells.filter((c) => c.flag).length;

// 첫 칸을 연 뒤부터 시간이 흐른다
export function update(game, dt) { if (game.placed && !game.over) game.time += dt; }
export const record = (game) => Math.max(1, Math.round(game.time * 10)); // 저장하는 값 (0.1초)
