import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from './dom.js';

const folder = new URL('./page/', import.meta.url);
async function open(auto) {
  globalThis.auto = auto;
  const page = await openPage(folder);
  const { menu, log } = globalThis.probe;
  const take = () => log.splice(0);
  return Object.assign(page, { menu, log, take, begin() { page.press('Enter'); take(); } });
}
const wrap = (name, fn) => test(name, async () => { const p = await open(); try { await fn(p); } finally { p.close(); } });

wrap('시작 버튼에 초점이 있고, 시작하면 판이 풀리고 메뉴가 닫힌다', (p) => {
  assert.equal(p.document.activeElement, p.$('start'));
  assert.ok(p.$('game').inert && p.$('pause').hidden);
  p.press('Space');
  assert.deepEqual(p.take(), ['start']);
  assert.ok(p.menu.playing && !p.$('game').inert && !p.$('pause').hidden && !p.menuOpen());
});

wrap('창 전환·이탈·숨김·키·버튼으로 멈추고 저절로 재개하지 않는다', (p) => {
  p.begin();
  for (const stop of [
    () => p.fire(p.window, 'blur'),
    () => p.fire(p.window, 'pagehide'),
    () => { p.document.hidden = true; p.fire(p.document, 'visibilitychange'); p.document.hidden = false; p.fire(p.document, 'visibilitychange'); },
    () => p.press('Escape'),
    () => p.press('KeyP'),
    () => p.tap(p.$('pause')),
  ]) {
    stop();
    assert.deepEqual(p.take(), ['pause']);
    assert.ok(!p.menu.playing && p.$('game').inert && !p.$('restart').hidden);
    assert.equal(p.$('message').textContent, '점수 3');
    assert.equal(p.$('title').textContent, '일시정지');
    assert.equal(p.document.activeElement, p.$('start'));
    p.press('Enter');
    assert.deepEqual(p.take(), ['resume']);
  }
  p.press('Escape');
  p.press('Escape');
  assert.deepEqual(p.take(), ['pause', 'resume'], 'Esc로 돌아온다');
  p.press('Escape');
  p.tap(p.$('restart'));
  assert.deepEqual(p.take(), ['pause', 'start'], '새 판');
});

test('auto가 false면 창을 떠나도 멈추지 않는다', async () => {
  const p = await open(false);
  p.begin();
  p.fire(p.window, 'blur');
  p.fire(p.window, 'pagehide');
  assert.ok(p.menu.playing);
  p.close();
});

wrap('누르고 있던 키는 멈추면 풀린다. 브라우저 단축키와 메뉴 중의 키는 게임에 오지 않는다', (p) => {
  p.down('KeyA');
  assert.equal(p.menu.keys.size, 0);
  p.begin();
  p.down('ArrowLeft');
  p.down('ArrowLeft', { repeat: true });
  assert.deepEqual(p.take(), ['ArrowLeft', 'ArrowLeft*']);
  assert.ok(p.menu.keys.has('ArrowLeft'));
  p.down('KeyR', { ctrlKey: true });
  assert.deepEqual(p.take(), []);
  p.fire(p.window, 'blur');
  p.press('Enter');
  assert.equal(p.menu.keys.size, 0);
});

wrap('Meta를 떼면 누르고 있던 키를 모두 푼다 (macOS는 그동안 뗀 키의 keyup을 주지 않는다)', (p) => {
  p.begin();
  p.down('ArrowLeft');
  p.fire(p.document.body, 'keyup', { code: 'MetaLeft', key: 'Meta' });
  assert.equal(p.menu.keys.size, 0);
});

wrap('진행 중의 방향키·Space만 스크롤을 막는다', (p) => {
  const sent = (code) => p.fire(p.document.body, 'keydown', { code }).defaultPrevented;
  assert.ok(!sent('ArrowDown'));
  p.begin();
  assert.ok(sent('ArrowDown') && sent('Space') && !sent('Tab') && !sent('KeyA'));
});

wrap('끝난 직후의 누름과, 끝나기 전부터 누르던 키·손가락은 다시 시작하지 않는다', (p) => {
  p.begin();
  p.down('Space');
  p.menu.end('끝', '점수 5');
  p.down('Space', { repeat: true });
  p.up('Space');
  assert.deepEqual(p.take(), ['Space']);
  p.run(0.1);
  p.press('Enter');
  p.tap(p.$('start'));
  assert.deepEqual(p.take(), []);
  p.run(1);
  assert.equal(p.document.activeElement, p.$('start'));
  assert.ok(p.$('restart').hidden);
  p.press('Enter');
  assert.deepEqual(p.take(), ['start']);

  p.fire(p.$('board'), 'pointerdown', { pointerId: 1 }); // 판에서 누른 손가락을
  p.menu.end('끝', '점수 5');
  p.run(1);
  p.fire(p.$('start'), 'click', { detail: 1 }); // 메뉴 위에서 뗐다
  assert.ok(p.menuOpen());
  p.tap(p.$('start'));
  assert.ok(!p.menuOpen());
});

wrap('초점이 있는 버튼의 Enter·Space는 버튼만 누른다', (p) => {
  p.begin();
  let clicks = 0;
  p.$('own').addEventListener('click', () => clicks++);
  p.$('own').focus();
  p.press('Space');
  p.press('Enter');
  p.down('Enter', { repeat: true });
  assert.equal(clicks, 2);
  assert.deepEqual(p.take(), []);
  p.press('KeyZ');
  assert.deepEqual(p.take(), ['KeyZ'], '다른 키는 게임에 온다');
});

wrap('data-key 버튼은 그 키를 누르고 있는 것과 같다', (p) => {
  p.begin();
  const button = p.document.querySelector('[data-key]');
  p.point(button, 'pointerdown');
  assert.ok(p.menu.keys.has('KeyZ'));
  button.releasePointerCapture(1);
  assert.equal(p.menu.keys.size, 0);
  p.tap(button);
  assert.deepEqual(p.take(), ['KeyZ', 'KeyZ'], 'click으로 또 눌리지 않는다');
  button.focus();
  p.press('Enter');
  assert.deepEqual(p.take(), ['KeyZ']);
  assert.equal(p.menu.keys.size, 0);
});

wrap('끌기: 좌표를 판의 크기로 바꾸고, 한 손가락만 따르고, 멈추면 버린다', (p) => {
  const board = p.$('board'), only = () => p.take().filter((s) => !s.startsWith('swipe'));
  p.point(board, 'pointerdown', 200, 200);
  assert.deepEqual(only(), [], '메뉴 중에는 듣지 않는다');
  p.begin();
  p.drag(board, [[200, 200], [400, 100]]);
  assert.deepEqual(only(), ['down 50,100', 'move 100,50', 'up 100,50 from 50,100']);
  p.point(board, 'pointerdown', 0, 0, 1);
  p.point(board, 'pointerdown', 40, 0, 2);
  p.point(board, 'pointermove', 80, 0, 2);
  assert.deepEqual(only(), ['down 0,0']);
  p.press('Escape');
  p.press('Escape');
  p.take();
  p.point(board, 'pointermove', 80, 0, 1);
  p.point(board, 'pointerup', 80, 0, 1);
  assert.deepEqual(only(), ['cancel']);
  p.point(board, 'pointerdown', 0, 0, 3);
  board.releasePointerCapture(3);
  assert.deepEqual(only(), ['down 0,0', 'cancel'], '취소는 놓기가 아니다');
});

wrap('밀기: 문턱을 넘을 때마다 더 많이 움직인 쪽으로 돈다', (p) => {
  p.begin();
  const stage = p.$('stage');
  p.drag(stage, [[100, 100], [110, 100], [130, 105], [132, 60], [100, 60]]);
  assert.deepEqual(p.take(), ['swipe ArrowRight', 'swipe ArrowUp', 'swipe ArrowLeft']);
});
