// 정원 지렁이의 규칙
export const N = 17;
export const DIRS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const START = 4, MAX_DT = 0.1;
export const interval = (length) => Math.max(0.075, 0.17 - (length - START) * 0.0016); // 한 칸 가는 시간(초)

export function newGame(random = Math.random) {
  const y = N >> 1;
  const game = { random, body: Array.from({ length: START }, (_, i) => y * N + 6 - i), dir: 'ArrowRight', queue: [], wait: 0, fruit: -1, over: false, won: false };
  plant(game);
  return game;
}
export const score = (game) => game.body.length - START;

function plant(game) { // 빈칸에만 놓는다. 빈칸이 없으면 이긴 것이다
  const used = new Set(game.body), empty = Array.from({ length: N * N }, (_, i) => i).filter((i) => !used.has(i));
  if (empty.length) game.fruit = empty[Math.floor(game.random() * empty.length)];
  else Object.assign(game, { fruit: -1, over: true, won: true });
}

const opposite = (a, b) => DIRS[a][0] === -DIRS[b][0] && DIRS[a][1] === -DIRS[b][1];
// 방향을 두 번까지 줄 세운다. 바로 앞 방향(줄의 끝, 없으면 실제로 간 방향)과 같거나 반대면 버린다
export function turn(game, dir) {
  const last = game.queue.at(-1) ?? game.dir;
  if (!DIRS[dir] || game.queue.length === 2 || dir === last || opposite(dir, last)) return false;
  game.queue.push(dir);
  return true;
}

// 한 칸 갔으면 true
export function update(game, dt) {
  if (game.over) return false;
  game.wait += Math.min(dt, MAX_DT);
  let moved = false;
  while (!game.over && game.wait >= interval(game.body.length)) {
    game.wait -= interval(game.body.length);
    step(game);
    moved = true;
  }
  return moved;
}
export function step(game) {
  game.dir = game.queue.shift() ?? game.dir;
  const [dx, dy] = DIRS[game.dir], head = game.body[0], x = head % N + dx, y = Math.floor(head / N) + dy, next = y * N + x;
  const eat = next === game.fruit;
  // 먹지 않으면 꼬리가 비키므로 꼬리 칸으로는 들어갈 수 있다
  const solid = eat ? game.body : game.body.slice(0, -1);
  if (x < 0 || x >= N || y < 0 || y >= N || solid.includes(next)) { game.over = true; return; }
  game.body.unshift(next);
  if (eat) plant(game);
  else game.body.pop();
}
