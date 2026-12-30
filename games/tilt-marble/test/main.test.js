import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from '../../../common/test/dom.js';

const folder = new URL('../', import.meta.url);

test('손가락을 바꿔 대면 새 손가락이 판을 기울이고, 멈추면 놓는다', async () => {
  const page = await openPage(folder), { run, press, point, $ } = page;
  try {
    const canvas = $('game').querySelector('canvas');
    const tilt = () => { run(0.6); const { rotation } = page.scene.children.find((o) => o.isGroup); return [-rotation.z, rotation.x]; }; // [오른쪽, 아래쪽]
    press('Enter');
    point(canvas, 'pointerdown', 200, 200, 1);
    point(canvas, 'pointerdown', 100, 200, 2);
    point(canvas, 'pointermove', 100, 110, 2); // 위로. 벽에 막혀 빠지지 않는다
    assert.ok(tilt()[1] < -0.15, '두 번째 손가락을 따른다');
    point(canvas, 'pointermove', 200, 300, 1);
    point(canvas, 'pointerup', 200, 300, 1);
    point(canvas, 'lostpointercapture', 200, 300, 1);
    assert.ok(tilt()[1] < -0.15, '먼저 댄 손가락이 움직이거나 떨어져도 그대로다');
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      point(canvas, 'pointerdown', 200, 200, 3);
      point(canvas, 'pointermove', 110, 200, 3);
      assert.ok(tilt()[0] < -0.15);
      point(canvas, type, 110, 200, 3);
      assert.ok(Math.abs(tilt()[0]) < 0.01, `${type}에서 놓는다`);
    }
    point(canvas, 'pointerdown', 200, 200, 4);
    point(canvas, 'pointermove', 110, 200, 4);
    press('Escape');
    press('KeyP');
    point(canvas, 'pointermove', 100, 200, 4);
    assert.ok(Math.abs(tilt()[0]) < 0.01, '멈췄다 이으면 다시 대야 한다');
  } finally {
    page.close();
  }
});
