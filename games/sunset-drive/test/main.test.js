import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from '../../../common/test/dom.js';

const folder = new URL('../', import.meta.url);

test('손가락을 바꿔 대면 새 손가락이 핸들을 잡고, 멈추면 놓는다', async () => {
  const page = await openPage(folder), { run, press, point, $ } = page;
  try {
    const canvas = $('game').querySelector('canvas');
    // 0.5초 동안 카메라가 돈 각. 오른쪽이 +
    const turned = () => {
      const angle = () => { const e = page.camera.matrixWorld.elements; return Math.atan2(-e[10], -e[8]); };
      const before = angle();
      run(0.5);
      const d = angle() - before;
      return Math.atan2(Math.sin(d), Math.cos(d));
    };
    const restart = () => { press('Escape'); page.tap($('restart')); }; // 길에서 멀어지면 도로로 되돌려지므로 새 판에서 본다
    press('Enter');
    point(canvas, 'pointerdown', 200, 200, 1);
    run(1); // 누르면 저절로 달린다
    point(canvas, 'pointerdown', 100, 200, 2);
    point(canvas, 'pointermove', 190, 200, 2);
    assert.ok(turned() > 0.2, '두 번째 손가락을 따른다');
    point(canvas, 'pointermove', 20, 200, 1);
    point(canvas, 'pointerup', 20, 200, 1);
    point(canvas, 'lostpointercapture', 20, 200, 1);
    assert.ok(turned() > 0.2, '먼저 댄 손가락이 움직이거나 떨어져도 그대로다');
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      restart();
      point(canvas, 'pointerdown', 100, 200, 3);
      point(canvas, 'pointermove', 190, 200, 3);
      run(0.3);
      point(canvas, type, 190, 200, 3);
      run(1);
      assert.ok(Math.abs(turned()) < 0.02, `${type}에서 놓는다`);
    }
    restart();
    point(canvas, 'pointerdown', 100, 200, 4);
    point(canvas, 'pointermove', 190, 200, 4);
    press('Escape');
    press('KeyP');
    point(canvas, 'pointermove', 200, 200, 4);
    run(1);
    assert.ok(Math.abs(turned()) < 0.02, '멈췄다 이으면 다시 대야 한다');
  } finally {
    page.close();
  }
});
