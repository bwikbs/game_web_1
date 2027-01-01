// 물길 돌리기의 규칙. 관이 열린 쪽은 비트로 적는다: 1 위, 2 오른쪽, 4 아래, 8 왼쪽
export const SIZES = [5, 7, 9];

// 시계 방향으로 turns번 돌린 모양. 음수면 반대로
export const rotate = (mask, turns) => (mask << (turns & 3) | mask >> (4 - (turns & 3))) & 15;
export const links = (mask) => [0, 1, 2, 3].filter((d) => mask >> d & 1);
// d(0 위, 1 오른쪽, 2 아래, 3 왼쪽) 쪽 이웃 칸. 판 밖이면 -1
export function neighbor(size, i, d) {
  const x = i % size + [0, 1, 0, -1][d], y = Math.floor(i / size) + [-1, 0, 1, 0][d];
  return x < 0 || y < 0 || x >= size || y >= size ? -1 : y * size + x;
}

// 샘에서 뻗어 모든 칸을 잇는 나무. 네 쪽이 다 열린 관은 돌려도 같으므로 세 쪽까지만 잇는다
export function makeTree(size, random = Math.random) {
  for (let tries = 1; ; tries++) {
    const masks = Array(size * size).fill(0), spring = (size * size - 1) / 2, tips = [spring];
    let count = 1;
    while (tips.length) {
      const k = random() < 0.5 ? tips.length - 1 : Math.floor(random() * tips.length), at = tips[k]; // 길게 뻗기와 가지치기를 섞는다
      const free = links(masks[at]).length < 3 ? [0, 1, 2, 3].filter((d) => { const to = neighbor(size, at, d); return to >= 0 && to !== spring && !masks[to]; }) : [];
      if (!free.length) { tips.splice(k, 1); continue; }
      const d = free[Math.floor(random() * free.length)], to = neighbor(size, at, d);
      masks[at] |= 1 << d;
      masks[to] |= 1 << (d + 2) % 4;
      tips.push(to);
      count++;
    }
    if (count === masks.length) return { masks, spring, tries };
  }
}

// turns는 돌린 횟수를 계속 더한 값이라 화면이 거꾸로 되감기지 않는다
export function newGame(size, random = Math.random) {
  const { masks, spring } = makeTree(size, random);
  const game = { size, spring, shapes: masks, turns: null, time: 0, over: false };
  do game.turns = masks.map(() => Math.floor(random() * 4)); while (water(game).size === masks.length); // 처음부터 풀려 있으면 다시
  return game;
}
export const maskAt = (game, i) => rotate(game.shapes[i], game.turns[i]);

// 물이 닿은 칸 → 샘에서 떨어진 거리. 맞닿은 두 관이 서로 열려 있어야 흐른다
export function water(game) {
  const far = new Map([[game.spring, 0]]);
  for (const [i, steps] of far) for (const d of links(maskAt(game, i))) {
    const to = neighbor(game.size, i, d);
    if (to >= 0 && !far.has(to) && maskAt(game, to) >> (d + 2) % 4 & 1) far.set(to, steps + 1);
  }
  return far;
}

// 연결이 칸 수 - 1개뿐이라 모든 칸에 물이 닿으면 새는 곳도 없다
export function turn(game, i, by = 1) {
  if (game.over) return false;
  game.turns[i] += by;
  game.over = water(game).size === game.shapes.length;
  return true;
}
export function update(game, dt) { if (!game.over) game.time += dt; }
export const record = (game) => Math.max(1, Math.round(game.time * 10)); // 저장하는 값 (0.1초)
