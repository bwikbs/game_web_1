import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from '../../../common/test/dom.js';

test('첫 손가락을 떼기 전에 다른 손가락으로 눌러도 발사된다', async () => {
  const page = await openPage(new URL('../', import.meta.url));
  try {
    const board = page.$('board'), ammo = () => Number(page.$('hud').textContent.match(/탄 (\d+)/)[1]);
    page.press('Enter');
    page.run(0.05);
    const full = ammo();
    page.point(board, 'pointerdown', 100, 100, 1);
    page.point(board, 'pointerdown', 300, 100, 2);
    page.run(0.05);
    assert.equal(ammo(), full - 2);
    page.fire(board, 'pointerdown', { pointerId: 3, clientX: 200, clientY: 100, button: 2 });
    page.press('Escape');
    page.fire(board, 'pointerdown', { pointerId: 4, clientX: 200, clientY: 100 });
    page.run(0.05);
    assert.equal(ammo(), full - 2, '오른쪽 버튼과 멈춘 동안의 누름은 쏘지 않는다');
  } finally {
    page.close();
  }
});
