// 테스트가 쓰는 발판 탐색과 봇. 규칙의 update()를 그대로 돌려 길을 찾는다
import { newGame, update, jump, shoot, solid, CELL, HERO, FOE, R, TOP } from '../src/game.js';
import { seeded } from '../../../common/random.js';

export const STEP = 1 / 120;
const mid = (col) => (col + 0.5) * CELL;
const key = (row, col) => row * 16 + col;

// 적이 방해하지 않는 판. 갇힌 적 하나를 남겨 단계가 끝나지 않게 한다
export function empty(map) {
  const game = newGame(seeded(1));
  Object.assign(game, { map, enemies: [{ kind: 'sock', x: 0, y: 0, held: true }] });
  return game;
}
// 입력 묶음: 처음 방향, 그 길이(스텝), 나머지 방향, 점프 여부
const MOVES = [];
for (const a of [-1, 1]) for (const t of [24, 200]) MOVES.push({ a, t, b: 0, up: false });
for (const t of [10, 24, 40, 56, 72, 200]) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) if (a !== b && (t < 200 || !b)) MOVES.push({ a, t, b, up: true });

// 선 자리 (줄, 칸)마다 갈 수 있는 자리와 그 입력. seen은 지나간 몸의 자리다
export function explore(map) {
  const game = empty(map), { hero } = game, nodes = new Map(), seen = [];
  for (let row = 0; row < 14; row++) for (let col = 0; col < 16; col++) if (solid(map, row, mid(col))) nodes.set(key(row, col), { row, col, x: mid(col), y: row * CELL, to: [] });
  for (const node of nodes.values()) {
    const found = new Map();
    for (const move of MOVES) {
      Object.assign(hero, { x: node.x, y: node.y, vy: 0, ground: true, edge: 0.08, safe: 1e9 });
      if (move.up) jump(game);
      let i = 0;
      for (; i < 400; i++) {
        update(game, STEP, i < move.t ? move.a : move.b);
        if (i % 6 === 0) seen.push([hero.x, hero.y]);
        if (hero.ground && (move.up || i >= 23)) break;
      }
      const at = key(hero.y / CELL, Math.floor(hero.x / CELL));
      if (!hero.ground || !nodes.has(at) || nodes.get(at) === node) continue; // 발끝만 걸친 자리는 쓰지 않는다
      const cost = i + Math.abs(hero.x - nodes.get(at).x) / 1.25;
      if (!(found.get(at)?.cost <= cost)) found.set(at, { at, move, cost });
    }
    node.to = [...found.values()];
  }
  return { nodes, seen };
}
// 한 자리에서 모든 자리로 가는 가장 빠른 길
function routes(graph, from) {
  const best = new Map([[from, { cost: 0, first: null }]]), open = new Set([from]);
  while (open.size) {
    let at = null;
    for (const k of open) if (at === null || best.get(k).cost < best.get(at).cost) at = k;
    open.delete(at);
    const here = best.get(at);
    for (const edge of graph.nodes.get(at).to) {
      const cost = here.cost + edge.cost;
      if (best.get(edge.at)?.cost <= cost) continue;
      best.set(edge.at, { cost, first: here.first ?? edge });
      open.add(edge.at);
    }
  }
  return best;
}
export const reach = (graph, from) => new Set(routes(graph, from).keys());

// 지금 단계를 놀아 본다. brave면 다치지 않는다. 걸린 시간과 넘겼는지를 돌려준다
export function play(game, graph, { brave = false, check = () => {} } = {}) {
  const { hero } = game, memo = (graph.routes ??= new Map());
  let plan = null, time = 0;
  const go = (from) => { if (!memo.has(from)) memo.set(from, routes(graph, from)); return memo.get(from); };
  while (!game.pause && !game.over && time < 180) {
    if (brave) hero.safe = 1e9;
    let run = 0;
    const loose = game.enemies.filter((e) => !e.held);
    const shot = loose.find((e) => { // 지금 쏘면 맞을 적
      const dx = e.x - hero.x;
      return Math.abs(e.y - FOE.tall / 2 - hero.y + HERO.tall / 2) < 17 && Math.abs(dx) < 130 && (Math.sign(dx) === hero.face || hero.ground || !plan);
    });
    const near = brave ? null : loose.find((e) => Math.abs(e.x - hero.x) < 48 && Math.abs(e.y - hero.y) < 40);
    if (shot && !hero.cool) { run = Math.sign(shot.x - hero.x) || hero.face; shoot(game); if (hero.ground) plan = null; }
    else if (plan) {
      run = plan.i < plan.move.t ? plan.move.a : plan.move.b;
      if (!plan.i && plan.move.up) jump(game);
      plan.i++;
      if (plan.i > 1 && hero.ground && (plan.move.up ? plan.i > 2 : plan.i >= 24)) plan = null;
    }
    if (!plan && !run && hero.ground) {
      const here = key(hero.y / CELL, Math.floor(hero.x / CELL));
      if (!graph.nodes.has(here)) run = solid(game.map, hero.y / CELL, hero.x - HERO.half) ? -1 : 1; // 발끝만 걸쳤다
      else if (near && hero.cool) run = Math.sign(hero.x - near.x) || 1; // 쏠 수 없으면 물러난다
      else {
        const node = graph.nodes.get(here);
        if (Math.abs(hero.x - node.x) > 0.7) run = Math.sign(node.x - hero.x);
        else {
          const goal = choose(game, graph, go(here));
          if (goal?.first) { plan = { move: goal.first.move, i: 0 }; continue; }
          if (goal) jump(game); // 바로 위에 있다
        }
      }
    }
    update(game, STEP, run);
    time += STEP;
    check(game);
  }
  return { time, won: game.pause > 0 || game.won };
}
// 갇힌 적이 있으면 거품에 닿을 자리, 없으면 적을 쏠 자리. 가까운 곳부터
function choose(game, graph, ways) {
  let best = null, low = Infinity;
  const held = game.bubbles.filter((b) => b.enemy);
  for (const [at, way] of ways) {
    const node = graph.nodes.get(at);
    let cost = Infinity;
    if (held.length) for (const b of held) {
      const wait = way.cost / 120, y = Math.max(TOP, b.y - 45 * wait);
      if (Math.abs(node.x - b.x) < 20 && y < node.y && y + R > node.y - HERO.tall - 98) cost = way.cost;
    } else for (const e of game.enemies) {
      const d = Math.abs(node.x - e.x), y = e.y - FOE.tall / 2;
      if (d > 45 && d < 115 && y < node.y && y > node.y - 110) cost = Math.min(cost, way.cost + Math.abs(d - 80));
    }
    if (cost < low) { low = cost; best = way; }
  }
  return best;
}
