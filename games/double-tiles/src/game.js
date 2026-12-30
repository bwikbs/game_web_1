// 두 배 타일의 규칙. 타일마다 id가 있어 화면이 같은 타일을 미끄러뜨릴 수 있다
export const N = 4, GOAL = 2048;

export function newGame(random = Math.random) {
  const game = { random, nextId: 1, score: 0, won: false, over: false, tiles: [], merged: [] };
  add(game);
  add(game);
  return game;
}
function add(game) {
  const used = new Set(game.tiles.map((t) => t.at)), empty = Array.from({ length: N * N }, (_, i) => i).filter((i) => !used.has(i));
  const at = empty[Math.floor(game.random() * empty.length)];
  game.tiles.push({ id: game.nextId++, value: game.random() < 0.9 ? 2 : 4, at, fresh: true });
}

// 미는 쪽 끝부터 센 칸 번호들의 네 줄
const LINES = Object.fromEntries(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].map((dir) => [dir, Array.from({ length: N }, (_, k) => Array.from({ length: N }, (_, i) => {
  const j = dir === 'ArrowRight' || dir === 'ArrowDown' ? N - 1 - i : i;
  return dir === 'ArrowLeft' || dir === 'ArrowRight' ? k * N + j : j * N + k;
}))]));

// 움직였으면 true. merged는 이번에 합쳐져 사라진 타일들(합쳐진 자리 at까지 미끄러진 뒤 지운다)
export function move(game, dir) {
  if (game.over) return false;
  const at = new Map(game.tiles.map((t) => [t.at, t]));
  const kept = [], merged = [];
  let moved = false;
  for (const line of LINES[dir]) {
    let k = 0, last = null; // last: 바로 앞에 놓은, 아직 합쳐지지 않은 타일
    for (const from of line) {
      const tile = at.get(from);
      if (!tile) continue;
      tile.fresh = tile.grown = false;
      if (last && last.value === tile.value) {
        last.value *= 2;
        last.grown = true;
        game.score += last.value;
        tile.at = last.at;
        merged.push(tile);
        last = null; // 한 번에 한 번만 합쳐진다
        moved = true;
      } else {
        tile.at = line[k++];
        moved ||= tile.at !== from;
        kept.push(tile);
        last = tile;
      }
    }
  }
  if (!moved) return false;
  game.tiles = kept;
  game.merged = merged;
  if (kept.some((t) => t.value >= GOAL)) game.won = true;
  add(game);
  game.over = !canMove(game.tiles);
  return true;
}

export function canMove(tiles) {
  if (tiles.length < N * N) return true;
  const v = [];
  for (const t of tiles) v[t.at] = t.value;
  return v.some((a, i) => (i % N < N - 1 && a === v[i + 1]) || (i < N * (N - 1) && a === v[i + N]));
}
