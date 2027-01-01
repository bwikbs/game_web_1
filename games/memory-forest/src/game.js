// 숲속 짝 찾기의 규칙
export const SIZES = [16, 24, 36];
export const ANIMALS = [ // 서로 닮은 것(개와 늑대, 쥐와 햄스터)은 함께 넣지 않는다
  ['🦊', '여우'], ['🐻', '곰'], ['🐰', '토끼'], ['🦉', '부엉이'], ['🐸', '개구리'], ['🦌', '사슴'],
  ['🐢', '거북'], ['🐞', '무당벌레'], ['🦋', '나비'], ['🐝', '꿀벌'], ['🐌', '달팽이'], ['🐍', '뱀'],
  ['🦆', '오리'], ['🦔', '고슴도치'], ['🐼', '판다'], ['🐯', '호랑이'], ['🦇', '박쥐'], ['🐗', '멧돼지'],
];

function shuffle(list, random) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// cards: 카드마다 ANIMALS의 번호. open: 뒤집어 놓은 카드(짝이 맞으면 곧바로 found로 간다)
export function newGame(count, random = Math.random) {
  const kinds = shuffle(ANIMALS.map((_, i) => i), random).slice(0, count / 2);
  return { cards: shuffle([...kinds, ...kinds], random), open: [], found: new Set(), tries: 0, over: false };
}

// 다른 두 장이 열려 있으면 먼저 덮고 연다. 이미 보이는 카드는 누를 수 없다
export function flip(game, i) {
  if (game.over || game.found.has(i) || game.open.includes(i)) return false;
  if (game.open.length === 2) cover(game);
  game.open.push(i);
  if (game.open.length < 2) return true;
  game.tries++;
  if (game.cards[game.open[0]] === game.cards[i]) {
    for (const k of game.open) game.found.add(k);
    game.open = [];
    game.over = game.found.size === game.cards.length;
  }
  return true;
}
export function cover(game) { game.open = []; }
