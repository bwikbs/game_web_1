// menu.test.js가 여는 가장 작은 게임. 일어난 일을 globalThis.probe에 남긴다
import { createMenu } from '../../../menu.js';
import { drag, swipe } from '../../../input.js';

const log = [];
const menu = createMenu({
  start: () => log.push('start'),
  pause: () => { log.push('pause'); return '점수 3'; },
  resume: () => log.push('resume'),
  key: (code, repeat) => log.push(repeat ? `${code}*` : code),
  auto: globalThis.auto ?? true,
});
const board = document.getElementById('board');
drag(board, menu, {
  down: (p) => log.push(`down ${p.x},${p.y}`), move: (p) => log.push(`move ${p.x},${p.y}`),
  up: (p, from) => log.push(`up ${p.x},${p.y} from ${from.x},${from.y}`), cancel: () => log.push('cancel'),
}, [100, 200]);
swipe(document.getElementById('stage'), menu, (code) => log.push(`swipe ${code}`));
globalThis.probe = { menu, log };
