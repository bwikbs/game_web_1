// 구르는 돌기둥의 규칙. 자리는 { x, y, p }: p 0 서 있음, 1 가로로 누움, 2 세로로 누움. (x, y)는 차지한 칸 가운데 왼쪽 위
import { LEVELS } from './levels.js';

export const DIRS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function parse(text) {
  const rows = text.split('/'), w = rows[0].length, start = rows.join('').indexOf('S');
  return { rows, w, h: rows.length, pos: { x: start % w, y: Math.floor(start / w), p: 0 } };
}
export const newGame = (level) => ({ level, ...parse(LEVELS[level]), history: [], over: false });

export const tile = (game, x, y) => game.rows[y]?.[x] ?? '.';
export const size = (p) => [p === 1 ? 2 : 1, p === 2 ? 2 : 1]; // 바닥에 닿은 너비와 깊이
export const covers = ({ x, y, p }) => (p ? [[x, y], [x + (p === 1), y + (p === 2)]] : [[x, y]]);

// 한 번 굴린 자리
export function rolled({ x, y, p }, dir) {
  const [dx, dy] = DIRS[dir], [w, h] = size(p);
  const q = p === 0 ? (dx ? 1 : 2) : p === (dx ? 1 : 2) ? 0 : p; // 누운 방향으로 굴리면 서고, 옆으로 굴리면 그대로 눕는다
  const [a, b] = size(q);
  return { x: x + (dx > 0 ? w : dx < 0 ? -a : 0), y: y + (dy > 0 ? h : dy < 0 ? -b : 0), p: q };
}

// what: 'roll' 굴렀다, 'win' 구멍에 섰다, 'fall' 바닥 밖, 'crack' 금 간 바닥에 섰다. 뒤의 둘은 자리와 횟수가 바뀌지 않는다
export function roll(game, dir) {
  if (game.over) return null;
  const from = game.pos, to = rolled(from, dir), floor = covers(to).map(([x, y]) => tile(game, x, y));
  if (floor.includes('.')) return { what: 'fall', from, to };
  if (to.p === 0 && floor[0] === 'x') return { what: 'crack', from, to };
  game.history.push(from);
  game.pos = to;
  game.over = to.p === 0 && floor[0] === 'O';
  return { what: game.over ? 'win' : 'roll', from, to };
}
export function undo(game) {
  if (game.over || !game.history.length) return false;
  game.pos = game.history.pop();
  return true;
}
