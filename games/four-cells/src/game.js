// 네 칸 카드의 규칙. 카드는 0~51의 수다
export const SUITS = ['♠', '♥', '♣', '♦'];
export const suit = (card) => Math.floor(card / 13);
export const rank = (card) => card % 13 + 1;          // 1(A) ~ 13(K)
export const isRed = (card) => suit(card) % 2 === 1;
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function newGame(random = Math.random) {
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return {
    columns: Array.from({ length: 8 }, (_, i) => deck.filter((_, k) => k % 8 === i)),
    free: [null, null, null, null],
    home: [0, 0, 0, 0],                               // 무늬별로 올린 장수
    moves: 0, history: [], over: false,
  };
}

// 위아래로 이어지는가: 내림차순이고 색이 번갈아
const follows = (upper, lower) => rank(upper) === rank(lower) + 1 && isRed(upper) !== isRed(lower);

// from: { pile: 'column', i, at } | { pile: 'free', i }. at은 그 줄에서 집는 첫 카드의 자리. 집을 수 없으면 null
export function picked(game, from) {
  if (from.pile === 'free') return game.free[from.i] === null ? null : [game.free[from.i]];
  const cards = game.columns[from.i].slice(from.at);
  return cards.length && cards.every((c, k) => !k || follows(cards[k - 1], c)) ? cards : null;
}

// 한 번에 옮길 수 있는 장수. 도착지가 빈 줄이면 그 줄은 세지 않는다
export function limit(game, toEmpty) {
  const free = game.free.filter((c) => c === null).length, empty = game.columns.filter((c) => !c.length).length - (toEmpty ? 1 : 0);
  return (free + 1) * 2 ** empty;
}

// to: { pile: 'column' | 'free' | 'home', i }. home은 i와 상관없이 제 무늬로 간다
export function canMove(game, from, to) {
  const cards = picked(game, from);
  if (!cards || game.over) return false;
  if (to.pile === 'home') return cards.length === 1 && game.home[suit(cards[0])] === rank(cards[0]) - 1;
  if (to.pile === 'free') return cards.length === 1 && from.pile !== 'free' && game.free[to.i] === null;
  if (from.pile === 'column' && from.i === to.i) return false;
  const target = game.columns[to.i], empty = !target.length;
  if (empty && from.pile === 'column' && from.at === 0) return false; // 줄을 통째로 빈 줄로 옮기는 헛수
  return cards.length <= limit(game, empty) && (empty || follows(target.at(-1), cards[0]));
}

export function move(game, from, to) {
  if (!canMove(game, from, to)) return false;
  const cards = picked(game, from);
  game.history.push({ columns: game.columns.map((c) => c.slice()), free: game.free.slice(), home: game.home.slice() });
  if (from.pile === 'free') game.free[from.i] = null;
  else game.columns[from.i].length = from.at;
  if (to.pile === 'home') game.home[suit(cards[0])]++;
  else if (to.pile === 'free') game.free[to.i] = cards[0];
  else game.columns[to.i].push(...cards);
  game.moves++;
  game.over = game.home.every((n) => n === 13);
  return true;
}

// 되돌리기도 한 수로 세지 않고, 옮긴 수를 함께 되돌린다
export function undo(game) {
  if (!game.history.length || game.over) return false;
  Object.assign(game, game.history.pop());
  game.moves--;
  return true;
}

// 할 수 있는 이동이 하나도 없는가
export function stuck(game) {
  const froms = [...game.free.keys()].map((i) => ({ pile: 'free', i }));
  game.columns.forEach((c, i) => { for (let at = c.length - 1; at >= 0 && picked(game, { pile: 'column', i, at }); at--) froms.push({ pile: 'column', i, at }); });
  const tos = [{ pile: 'home', i: 0 }, ...[...game.free.keys()].map((i) => ({ pile: 'free', i })), ...[...game.columns.keys()].map((i) => ({ pile: 'column', i }))];
  return !game.over && !froms.some((f) => tos.some((t) => canMove(game, f, t)));
}
