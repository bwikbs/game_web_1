// 쌍둥이 방울의 규칙. 맨 윗줄(0)은 화면 밖이고, 거기 있는 방울은 터지지 않는다
export const COLS = 6, ROWS = 13, COLORS = 4;
const SPAWN = 2;                       // 나오는 세로줄
const LOCK = 0.45;                     // 바닥에 닿고 굳기까지
export const DROP = 0.14, POP = 0.38;  // 떨어지는 동작과 터지는 동작의 시간
const MAX_DT = 0.1, SOFT = 0.045;      // 빨리 내릴 때 한 칸의 시간
const AROUND = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // 둘째 방울의 자리: 위, 오른쪽, 아래, 왼쪽

export const level = (game) => 1 + Math.floor(game.popped / 25);
export const interval = (game) => Math.max(0.13, 0.75 - level(game) * 0.06);

export function newGame(random = Math.random) {
  const game = { random, cells: Array(COLS * ROWS).fill(0), piece: null, next: null, phase: 'play', wait: 0, chain: 0, popped: 0, score: 0, falls: [], pops: [], over: false };
  game.next = colors(game);
  spawn(game);
  return game;
}
const colors = (game) => [1 + Math.floor(game.random() * COLORS), 1 + Math.floor(game.random() * COLORS)];
function spawn(game) {
  game.piece = { x: SPAWN, y: 1, turn: 0, colors: game.next, lock: 0 };
  game.next = colors(game);
  Object.assign(game, { phase: 'play', wait: 0, chain: 0 });
  if (game.cells[COLS + SPAWN]) { game.over = true; game.piece = null; }
}

const empty = (game, x, y) => x >= 0 && x < COLS && y < ROWS && (y < 0 || !game.cells[y * COLS + x]);
// 두 방울의 자리: [x, y, 색]
export const spots = (p) => [[p.x, p.y, p.colors[0]], [p.x + AROUND[p.turn][0], p.y + AROUND[p.turn][1], p.colors[1]]];
const fits = (game, p) => spots(p).every(([x, y]) => empty(game, x, y));

function attempt(game, change) {
  if (game.phase !== 'play' || game.over) return false;
  const next = { ...game.piece, ...change };
  if (!fits(game, next)) return false;
  game.piece = next;
  return true;
}
export const shift = (game, dx) => attempt(game, { x: game.piece?.x + dx });
// 막히면 반대쪽으로 한 칸 비키고, 양옆이 모두 막힌 틈에서는 위아래를 바꾼다
export function rotate(game, dir) {
  if (game.phase !== 'play' || game.over) return false;
  const p = game.piece, turn = (p.turn + dir + 4) % 4, [dx, dy] = AROUND[turn];
  if (attempt(game, { turn }) || attempt(game, { turn, x: p.x - dx, y: p.y - dy })) return true;
  if (p.turn % 2) return false;
  const over = (p.turn + 2) % 4;
  return attempt(game, { turn: over, y: p.y + (p.turn ? 1 : -1) }) || attempt(game, { turn: over });
}
export function hardDrop(game) {
  if (game.phase !== 'play' || game.over) return false;
  while (attempt(game, { y: game.piece.y + 1 })) game.score++;
  settle(game);
  return true;
}

// 바로 떨어뜨렸을 때의 자리. 두 방울은 따로 떨어진다. [x, y, 색]
export function ghost(game) {
  if (!game.piece) return [];
  const taken = new Set();
  return spots(game.piece).sort((a, b) => b[1] - a[1]).map(([x, y, c]) => {
    while (empty(game, x, y + 1) && !taken.has((y + 1) * COLS + x)) y++;
    taken.add(y * COLS + x);
    return [x, y, c];
  });
}

function settle(game) {
  for (const [x, y, c] of spots(game.piece)) if (y >= 0) game.cells[y * COLS + x] = c;
  game.piece = null;
  fall(game);
}
// 뜬 방울을 모두 내린다. falls는 움직인 것들 { x, from, to }
function fall(game) {
  game.falls = [];
  for (let x = 0; x < COLS; x++) for (let y = ROWS - 1, to = y; y >= 0; y--) {
    const c = game.cells[y * COLS + x];
    if (!c) continue;
    if (y !== to) {
      game.cells[to * COLS + x] = c;
      game.cells[y * COLS + x] = 0;
      game.falls.push({ x, from: y, to });
    }
    to--;
  }
  Object.assign(game, { phase: 'drop', wait: DROP });
}
// 넷 이상 이어진 칸 번호들
export function groups(cells) {
  const seen = new Set(), found = [];
  for (let i = COLS; i < cells.length; i++) {
    if (!cells[i] || seen.has(i)) continue;
    const group = [i];
    seen.add(i);
    for (const at of group) {
      const x = at % COLS;
      for (const n of [at - COLS, at + COLS, ...(x ? [at - 1] : []), ...(x < COLS - 1 ? [at + 1] : [])]) {
        if (n >= COLS && n < cells.length && !seen.has(n) && cells[n] === cells[i]) { seen.add(n); group.push(n); }
      }
    }
    if (group.length >= 4) found.push(group);
  }
  return found;
}

function check(game) { // 다 떨어진 뒤
  game.pops = groups(game.cells).flat();
  if (!game.pops.length) return spawn(game);
  game.chain++;
  game.popped += game.pops.length;
  game.score += game.pops.length * 10 * 2 ** (game.chain - 1);
  return Object.assign(game, { phase: 'pop', wait: POP });
}

// soft: 빨리 내리기를 누르고 있는가
export function update(game, dt, soft) {
  if (game.over) return;
  dt = Math.min(dt, MAX_DT);
  if (game.phase !== 'play') {
    game.wait -= dt;
    if (game.wait > 0) return;
    if (game.phase === 'pop') {
      for (const i of game.pops) game.cells[i] = 0;
      game.pops = [];
      fall(game);
    } else check(game);
    return;
  }
  game.wait += dt;
  const each = soft ? Math.min(SOFT, interval(game)) : interval(game);
  while (game.wait >= each && attempt(game, { y: game.piece.y + 1 })) {
    game.wait -= each;
    if (soft) game.score++;
  }
  if (fits(game, { ...game.piece, y: game.piece.y + 1 })) { game.piece.lock = 0; return; }
  game.wait = 0;
  game.piece.lock += soft ? dt * 4 : dt;
  if (game.piece.lock >= LOCK) settle(game);
}
