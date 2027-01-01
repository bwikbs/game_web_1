// 한붓 별자리의 규칙. 별은 n×n 격자의 번호, 선은 { a, b, one }이고 one이면 a에서 b로만 간다
import { LEVELS } from './levels.js';

const NAMES = 'abcdefghijklmnop';

export function newGame(level) {
  const [n, text] = LEVELS[level];
  const lines = text.split(' ').map((t) => ({ a: NAMES.indexOf(t[0]), b: NAMES.indexOf(t.at(-1)), one: t.length === 3 }));
  const stars = [...new Set(lines.flatMap((l) => [l.a, l.b]))].sort((a, b) => a - b);
  return { level, n, lines, stars, trail: [], drawn: [], over: false }; // trail 지나온 별, drawn 그은 선의 번호
}

export const here = (game) => game.trail.at(-1) ?? -1;

// 지금 별에서 star로 그을 수 있는 선의 번호. 없으면 -1
export function lineTo(game, star) {
  const at = here(game);
  return game.lines.findIndex((l, k) => !game.drawn.includes(k) && ((l.a === at && l.b === star) || (!l.one && l.b === at && l.a === star)));
}

// 'start' 시작할 별을 골랐다, 'line' 선을 그었다, '' 갈 수 없다
export function visit(game, star) {
  if (game.over || star === here(game)) return '';
  const line = lineTo(game, star);
  if (line >= 0) {
    game.drawn.push(line);
    game.trail.push(star);
    game.over = game.drawn.length === game.lines.length;
    return 'line';
  }
  if (game.drawn.length) return '';
  game.trail = [star]; // 아직 긋지 않았으면 시작할 별을 바꿀 수 있다
  return 'start';
}

// 시작 별만 남았으면 그것도 지운다
export function undo(game) {
  if (game.over || !game.trail.length) return false;
  game.trail.pop();
  game.drawn.pop();
  return true;
}

export const waysOut = (game) => game.stars.filter((s) => lineTo(game, s) >= 0).length;
export const stuck = (game) => !game.over && game.trail.length > 0 && !waysOut(game);
