// 주사위 장부의 규칙
const sum = (dice) => dice.reduce((a, b) => a + b, 0);
const counts = (dice) => [1, 2, 3, 4, 5, 6].map((n) => dice.filter((d) => d === n).length);
const run = (dice, n) => { // 이어진 n개가 있는가
  const has = new Set(dice);
  return [1, 2, 3].some((from) => Array.from({ length: n }, (_, i) => from + i).every((v) => has.has(v)));
};
const face = (n) => ({ name: `${n}의 합`, help: `${n}만 모두 더함`, score: (dice) => sum(dice.filter((d) => d === n)) });
export const BOXES = [
  ...[1, 2, 3, 4, 5, 6].map(face),
  { name: '초이스', help: '다섯 개의 합', score: sum },
  { name: '포카드', help: '같은 눈 4개 이상이면 다섯 개의 합', score: (d) => (Math.max(...counts(d)) >= 4 ? sum(d) : 0) },
  { name: '풀하우스', help: '정확히 3개 + 2개면 다섯 개의 합', score: (d) => (counts(d).includes(3) && counts(d).includes(2) ? sum(d) : 0) },
  { name: '작은 줄', help: '이어진 눈 4개면 15점', score: (d) => (run(d, 4) ? 15 : 0) },
  { name: '큰 줄', help: '이어진 눈 5개면 30점', score: (d) => (run(d, 5) ? 30 : 0) },
  { name: '다섯 쌍둥이', help: '다섯 개가 모두 같으면 50점', score: (d) => (Math.max(...counts(d)) === 5 ? 50 : 0) },
];
export const ROLLS = 3, BONUS_AT = 63, BONUS = 35;

export function newGame(random = Math.random) {
  return { random, dice: [1, 2, 3, 4, 5], held: Array(5).fill(false), rolls: 0, boxes: Array(12).fill(null), over: false };
}
export function roll(game) { // 남기지 않은 것만 굴린다
  if (game.over || game.rolls === ROLLS || game.held.every(Boolean)) return false;
  game.dice = game.dice.map((d, i) => (game.held[i] ? d : 1 + Math.floor(game.random() * 6)));
  game.rolls++;
  return true;
}
export function toggleHold(game, i) { // 첫 굴림 전과 마지막 굴림 뒤에는 고를 것이 없다
  if (game.over || !game.rolls || game.rolls === ROLLS) return false;
  game.held[i] = !game.held[i];
  return true;
}
export function write(game, i) {
  if (game.over || !game.rolls || game.boxes[i] !== null) return false;
  game.boxes[i] = BOXES[i].score(game.dice);
  game.held.fill(false);
  game.rolls = 0;
  game.over = game.boxes.every((v) => v !== null);
  return true;
}
export const upper = (game) => sum(game.boxes.slice(0, 6));      // null은 0으로 더해진다
export const bonus = (game) => (upper(game) >= BONUS_AT ? BONUS : 0);
export const total = (game) => sum(game.boxes) + bonus(game);
