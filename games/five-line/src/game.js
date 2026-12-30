// 다섯 줄 오목의 규칙과 컴퓨터. 칸의 값: 0 빈칸, 1 사람(검정), -1 컴퓨터(흰색)
export const N = 15;
const AXES = [[1, 0], [0, 1], [1, 1], [1, -1]];
const inside = (x, y) => x >= 0 && x < N && y >= 0 && y < N;

export function newGame() {
  return { cells: Array(N * N).fill(0), turn: 1, over: false, winner: 0, line: [], last: -1, count: 0 };
}

// at을 지나는 다섯 이상의 줄 (칸 번호들). 없으면 빈 배열
export function lineAt(cells, at) {
  const side = cells[at], x0 = at % N, y0 = (at / N) | 0;
  if (!side) return [];
  for (const [dx, dy] of AXES) {
    const line = [at];
    for (const s of [1, -1]) {
      for (let x = x0 + dx * s, y = y0 + dy * s; inside(x, y) && cells[y * N + x] === side; x += dx * s, y += dy * s) line.push(y * N + x);
    }
    if (line.length >= 5) return line;
  }
  return [];
}

export function play(game, at) {
  if (game.over || game.cells[at] !== 0) return false;
  game.cells[at] = game.turn;
  game.last = at;
  game.count++;
  game.line = lineAt(game.cells, at);
  if (game.line.length) Object.assign(game, { over: true, winner: game.turn });
  else if (game.count === N * N) game.over = true;
  game.turn = -game.turn;
  return true;
}

// 모양의 등급. 한 수로 만드는 것 중 가장 센 것을 고른다
const FIVE = 100000, OPEN_FOUR = 10000, FOUR = 400, OPEN_THREE = 1000, THREE = 120, OPEN_TWO = 100, TWO = 10;

// at에 side가 두었다고 볼 때 한 축의 등급. at을 지나는 다섯 칸짜리 창 다섯 개를 본다
function shape(cells, at, side, dx, dy) {
  const x0 = at % N, y0 = (at / N) | 0;
  const v = []; // at을 가운데(4)로 하는 아홉 칸. 1 내 돌, 0 빈칸, -1 막힘
  for (let k = -4; k <= 4; k++) {
    const x = x0 + dx * k, y = y0 + dy * k;
    v.push(k === 0 ? 1 : !inside(x, y) ? -1 : cells[y * N + x] * side);
  }
  let run = 1;
  for (let i = 5; v[i] === 1; i++) run++;
  for (let i = 3; v[i] === 1; i--) run++;
  if (run >= 5) return FIVE;
  let most = 0;
  const wins = new Set(); // 여기에 한 번 더 두면 다섯이 되는 빈칸
  let open = 0;           // 양쪽이 열린 여섯 칸 안의 돌 수
  for (let i = 0; i <= 4; i++) {
    const w = v.slice(i, i + 5);
    if (w.includes(-1)) continue;
    const stones = w.filter((c) => c === 1).length;
    most = Math.max(most, stones);
    if (stones === 4) wins.add(i + w.indexOf(0));
    // _XXXX_ 꼴의 가운데 네 칸: 양 끝이 비어 있으면 한 수 더 두어 열린 넷이 된다
    if (w[0] === 0 && w[4] === 0 && (v[i - 1] === 0 || v[i + 5] === 0)) open = Math.max(open, stones);
    if (i < 4 && w[0] === 0 && v[i + 5] === 0) open = Math.max(open, w.slice(1).filter((c) => c === 1).length);
  }
  if (wins.size >= 2) return OPEN_FOUR;
  if (wins.size === 1) return FOUR;
  if (open >= 3) return OPEN_THREE;
  if (most >= 3) return THREE;
  if (open === 2) return OPEN_TWO;
  return most === 2 ? TWO : 1;
}

// at에 두는 가치. 넷과 셋이 겹치면 이기는 수이므로 크게 친다
export function threat(cells, at, side) {
  const s = AXES.map(([dx, dy]) => shape(cells, at, side, dx, dy));
  const sum = s.reduce((a, b) => a + b, 0);
  const fours = s.filter((v) => v === FOUR).length, threes = s.filter((v) => v === OPEN_THREE).length;
  if (sum >= FIVE) return FIVE;
  if (sum >= OPEN_FOUR || fours >= 2 || (fours && threes)) return OPEN_FOUR + sum % OPEN_FOUR;
  if (threes >= 2) return 5000 + sum % 1000;
  return sum;
}

// 놓인 돌에서 두 칸 안의 빈칸
export function candidates(cells) {
  const near = new Set();
  cells.forEach((v, i) => {
    if (!v) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const x = i % N + dx, y = ((i / N) | 0) + dy;
      if (inside(x, y) && !cells[y * N + x]) near.add(y * N + x);
    }
  });
  return [...near];
}

// at을 지나는 줄에서 side가 두면 다섯이 되는 빈칸들
function fives(cells, at, side) {
  const list = [];
  for (const [dx, dy] of AXES) for (let k = -4; k <= 4; k++) {
    const x = at % N + dx * k, y = ((at / N) | 0) + dy * k;
    if (inside(x, y) && !cells[y * N + x] && shape(cells, y * N + x, side, dx, dy) === FIVE) list.push(y * N + x);
  }
  return list;
}

// 넷을 거듭 만들어 이기는 첫 수. 상대는 매번 한 자리만 막을 수 있으므로 다섯이 될 자리가 둘이면 이긴다. 없으면 -1
// sure가 아니면 넷과 열린 셋이 겹친 자리도 이긴 것으로 친다. 대개 맞고 훨씬 멀리 본다
function forced(cells, side, depth, sure) {
  for (const at of candidates(cells)) {
    if (!sure && threat(cells, at, side) >= OPEN_FOUR) return at;
    if (!AXES.some(([dx, dy]) => [FOUR, OPEN_FOUR].includes(shape(cells, at, side, dx, dy)))) continue;
    const next = cells.slice();
    next[at] = side;
    const wins = fives(next, at, side);
    if (wins.length >= 2) return at;
    if (!wins.length || !depth) continue;
    next[wins[0]] = -side;
    if (lineAt(next, wins[0]).length) continue;
    if (fives(next, wins[0], -side).length) continue; // 막으면서 상대의 넷이 생긴다
    if (forced(next, side, depth - 1, sure) >= 0) return at;
  }
  return -1;
}

// side의 최선 수: 내 다섯 > 상대 다섯 막기 > 넷으로 이기기 > 상대의 이기는 수 막기 > 가장 가치 있는 자리
export function best(cells, side, random = Math.random) {
  if (cells.every((v) => !v)) return (N * N) >> 1;
  const list = candidates(cells).map((at) => ({ at, mine: threat(cells, at, side), yours: threat(cells, at, -side) }));
  if (!list.length) return cells.indexOf(0);
  const win = list.find((c) => c.mine >= FIVE) ?? list.find((c) => c.yours >= FIVE);
  if (win) return win.at;
  for (const [depth, sure] of [[0, true], [1, true], [2, true], [2, false]]) { // 짧고 확실한 길부터 찾아야 이기는 모양을 두고 맴돌지 않는다
    const attack = forced(cells, side, depth, sure);
    if (attack >= 0) return attack;
  }
  // 상대가 다음 수로 이기는 모양이면 그 자리들 가운데서, 아니면 모든 후보에서 고른다
  const danger = list.filter((c) => c.yours >= OPEN_FOUR);
  const score = (c) => c.mine * 1.1 + c.yours + random();
  let pick = null, top = -Infinity;
  for (const c of danger.length ? danger : list) {
    const v = score(c);
    if (v > top) { top = v; pick = c.at; }
  }
  return pick;
}
