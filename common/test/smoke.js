// 게임 하나를 가짜 화면에서 실제로 돌려 본다: 메뉴, 모든 키, 버튼, 끌기, 멈춤. 규칙이 아니라 화면 코드의 오류를 잡는다.
import assert from 'node:assert/strict';
import { openPage } from './dom.js';
import { seeded } from '../random.js';

const CODES = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Enter', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyZ', 'KeyX', 'KeyR', 'KeyF', 'Digit1', 'Digit3', 'Digit5', 'ShiftLeft'];

export async function smoke(folder, options) {
  const page = await openPage(folder, options);
  const { $, run, press } = page;
  try {
    assert.ok(page.menuOpen(), '메뉴가 열린 채 시작한다');
    assert.ok(!$('start').disabled, '시작할 수 있다');
    assert.equal(page.document.activeElement, $('start'));
    run(0.2);
    press('Enter');
    assert.ok(!page.menuOpen(), 'Enter로 시작한다');
    run(0.5);

    const begin = () => { if (page.menuOpen()) { run(0.6); page.tap($('start')); assert.ok(!page.menuOpen(), '메뉴에서 이어진다'); } };
    press('Escape');
    assert.ok(page.menuOpen() && $('restart').hidden === false, 'Esc로 멈춘다');
    assert.ok($('message').textContent, '멈춘 메뉴에 글이 있다');
    run(0.2);
    press('KeyP');
    assert.ok(!page.menuOpen(), 'P로 이어 한다');

    const random = seeded(7), pick = (list) => list[Math.floor(random() * list.length)];
    for (const code of CODES) { begin(); page.down(code); run(0.15); page.up(code); run(0.1); }
    for (let i = 0; i < 400; i++) {
      begin();
      const kind = random();
      if (kind < 0.5) { const code = pick(CODES); page.down(code); run(random() * 0.4); page.up(code); }
      else if (kind < 0.75) {
        const buttons = $('game').querySelectorAll('button').filter((b) => b.id !== 'pause' && !b.closest('[hidden]'));
        if (buttons.length) page.tap(pick(buttons));
      } else {
        const surface = $('game').querySelector('canvas') ?? $('stage'), spot = () => [random() * 400, random() * 400];
        page.drag(surface, [spot(), spot(), spot()]);
      }
      run(random() < 0.05 ? 3 : 0.1, pick([20, 60, 144]));
    }
    begin();
    page.tap($('pause'));
    assert.ok(page.menuOpen(), '버튼으로 멈춘다');
    page.tap($('restart'));
    assert.ok(!page.menuOpen(), '새 판을 시작한다');
    run(0.2);
    page.fire(page.window, 'resize');
    page.window.innerWidth = 390;
    page.window.innerHeight = 844;
    page.fire(page.window, 'resize');
    run(0.2);
  } finally {
    page.close();
  }
}
