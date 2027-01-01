// 색실 잇기의 규칙. 실은 지나는 칸 번호의 배열이고 첫 칸은 늘 단추다
export const COLORS = { 5: 4, 6: 5, 7: 6 }; // 판의 크기: 색의 수

const range = (n) => Array.from({ length: n }, (_, i) => i);
export function beside(size, a, b) {
  const dx = Math.abs(a % size - b % size), dy = Math.abs(Math.floor(a / size) - Math.floor(b / size));
  return dx + dy === 1;
}

// 모든 칸을 지나는 길 하나를 섞은 뒤 색 수만큼 자른다. 조각들이 곧 답이므로 늘 풀린다
export function makePaths(size, random = Math.random) {
  const n = size * size, near = range(n).map((a) => range(n).filter((b) => beside(size, a, b)));
  for (;;) {
    let path = range(n).map((i) => { // 좌우로 오가는 길
      const y = Math.floor(i / size);
      return y % 2 ? y * size + size - 1 - i % size : i;
    });
    for (let k = 0; k < n * 20; k++) { // 끝을 이웃 칸에 잇고, 거기서 뒤쪽을 뒤집으면 다시 한 길이 된다
      if (random() < 0.5) path.reverse();
      const end = near[path[n - 1]], at = path.indexOf(end[Math.floor(random() * end.length)]);
      path = [...path.slice(0, at + 1), ...path.slice(at + 1).reverse()];
    }
    for (let tries = 0; tries < 50; tries++) {
      const cuts = new Set([n]);
      while (cuts.size < COLORS[size]) cuts.add(1 + Math.floor(random() * (n - 1)));
      let from = 0;
      const parts = [...cuts].sort((a, b) => a - b).map((to) => path.slice(from, from = to));
      if (parts.every((p) => p.length > 2 && !beside(size, p[0], p.at(-1)))) return parts;
    }
  }
}

export function newGame(size, random = Math.random) {
  const pairs = makePaths(size, random).map((p) => [p[0], p.at(-1)]);
  return { size, pairs, threads: pairs.map(() => []), held: null, time: 0, over: false };
}
export const dotAt = (game, i) => game.pairs.findIndex((pair) => pair.includes(i));
export const threadAt = (game, i) => game.threads.findIndex((path) => path.includes(i));
export const joined = (game, c) => game.pairs[c].every((i) => game.threads[c].includes(i));
export const blanks = (game) => game.size ** 2 - new Set([...game.pairs, ...game.threads].flat()).size;

// 단추나 실을 잡는다. 움직이기 전에는 아무것도 바뀌지 않는다
export function grab(game, i) {
  const dot = dotAt(game, i), color = dot >= 0 ? dot : threadAt(game, i);
  if (game.over || color < 0) return false;
  game.held = { color, before: game.threads, path: null, from: i };
  return true;
}
export const head = (game) => game.held.path?.at(-1) ?? game.held.from;

// 잡은 실의 끝을 이웃 칸 to로 옮긴다. 옮겼으면 true
export function extend(game, to) {
  const { held, size } = game;
  if (!held || game.over || !beside(size, head(game), to)) return false;
  let path = held.path;
  if (!path) { // 처음 움직일 때 잡은 자리 뒤를 자른다
    const old = held.before[held.color], k = old.indexOf(held.from), dot = dotAt(game, held.from) >= 0;
    path = k > 0 && dot && old[k - 1] !== to ? [held.from] : k >= 0 ? old.slice(0, k + 1) : [held.from]; // 이은 실의 끝 단추에서 딴 데로 끌면 그 단추에서 새로 시작한다
  }
  const back = path.indexOf(to), dot = dotAt(game, to);
  if (back >= 0) path = path.slice(0, back + 1); // 자기 실 위로 되돌아가면 줄어든다
  else if ((dot >= 0 && dot !== held.color) || (path.length > 1 && dotAt(game, path.at(-1)) >= 0)) return false; // 남의 단추, 이미 이은 실
  else path = [...path, to];
  held.path = path;
  // 지나간 남의 실은 거기서 끊고, 비켜나면 잡기 전 모습으로 돌아온다
  game.threads = held.before.map((other, c) => {
    if (c === held.color) return path;
    const cut = other.findIndex((i) => path.includes(i));
    return cut < 0 ? other : other.slice(0, cut);
  });
  game.over = !blanks(game) && game.pairs.every((_, c) => joined(game, c));
  return true;
}
// 끌어서 to로 간다. 모서리를 스쳐 대각선 칸에 닿으면 사이의 빈칸을 거친다
export function follow(game, to) {
  if (!game.held || to === head(game)) return false;
  if (extend(game, to)) return true;
  const { size } = game, at = head(game), dx = to % size - at % size, dy = Math.floor(to / size) - Math.floor(at / size);
  if (Math.abs(dx) !== 1 || Math.abs(dy) !== 1) return false;
  const free = (i) => dotAt(game, i) < 0 && threadAt(game, i) < 0;
  const via = [at + dx, at + dy * size].sort((a, b) => free(b) - free(a)).find((i) => extend(game, i));
  return via !== undefined && (extend(game, to) || true);
}
export function release(game) { game.held = null; }
export function cancel(game) { // 잡기 전으로
  if (game.held && !game.over) game.threads = game.held.before;
  game.held = null;
}

// 칸 on에 있던 손가락이 a에서 b로(칸 단위) 가며 옮겨 간 칸들
// 가로세로 따로, 지금 칸의 가운데에서 0.6칸 넘게 벗어나야 옮긴다. 경계를 따라 끌어도 오락가락하거나 멈추지 않는다
// 판 밖은 가장 가까운 칸으로 본다
export function trail(size, a, b, on) {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) * 10)), list = [];
  const shift = (v, at) => (Math.abs(v - at - 0.5) > 0.6 ? Math.min(Math.max(Math.floor(v), 0), size - 1) : at);
  for (let k = 1; k <= steps; k++) {
    const to = shift(a.y + (b.y - a.y) * k / steps, Math.floor(on / size)) * size + shift(a.x + (b.x - a.x) * k / steps, on % size);
    if (to !== on) list.push(on = to);
  }
  return list;
}

export function update(game, dt) { if (!game.over) game.time += dt; }
export const record = (game) => Math.max(1, Math.round(game.time * 10)); // 저장하는 값 (0.1초)
