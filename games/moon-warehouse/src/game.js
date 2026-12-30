// 달빛 창고의 규칙. 글자: # 벽, . 목표, $ 상자, * 목표 위 상자, @ 사람, + 목표 위 사람
import { LEVELS } from './levels.js';

export const DIRS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function parse(rows) {
  const w = rows[0].length, all = [...rows.join('')], find = (chars) => all.flatMap((c, i) => (chars.includes(c) ? [i] : []));
  return { w, h: rows.length, walls: new Set(find('#')), goals: new Set(find('.*+')), boxes: find('$*'), man: find('@+')[0] };
}
export function newGame(level) {
  return { level, ...parse(LEVELS[level]), face: 'ArrowDown', steps: 0, history: [], over: false };
}

// 움직였으면 true. boxes의 순서는 바뀌지 않아 화면이 같은 상자를 미끄러뜨릴 수 있다
export function move(game, dir) {
  if (game.over) return false;
  const [dx, dy] = DIRS[dir], by = dy * game.w + dx, to = game.man + by, box = game.boxes.indexOf(to);
  game.face = dir;
  if (game.walls.has(to)) return false;
  if (box >= 0 && (game.walls.has(to + by) || game.boxes.includes(to + by))) return false;
  game.history.push({ man: game.man, boxes: game.boxes.slice() });
  if (box >= 0) game.boxes[box] = to + by;
  game.man = to;
  game.steps++;
  game.over = game.boxes.every((b) => game.goals.has(b));
  return true;
}
export function undo(game) {
  if (!game.history.length || game.over) return false;
  Object.assign(game, game.history.pop());
  game.steps--;
  return true;
}
