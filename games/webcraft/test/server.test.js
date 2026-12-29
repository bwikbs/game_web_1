import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { WebSocket } from 'ws';

const PORT = 18081;
const ADDR = `ws://localhost:${PORT}`;

// 서버를 별도 프로세스로 띄우고 테스트가 끝나면 종료
async function startServer(t) {
  const server = spawn(process.execPath, ['games/webcraft/server.js'], {
    env: { ...process.env, PORT },
  });
  t.after(() => server.kill());
  await once(server.stdout, 'data'); // 시작 로그
  return server;
}

test('잘못된 메시지와 프레임을 받아도 서버가 종료되지 않는다', async (t) => {
  const server = await startServer(t);

  const a = new WebSocket(ADDR);
  await once(a, 'open');
  for (const s of ['null', '1', '"x"', '[]', '{', '{}']) a.send(s);

  const b = new WebSocket(ADDR);
  b.on('error', () => {});
  await once(b, 'open');
  b._socket.write(Buffer.from([0xff, 0xff, 0xff, 0xff])); // 규격에 어긋난 프레임
  await once(b, 'close');

  const c = new WebSocket(ADDR);
  const [data] = await once(c, 'message');
  assert.equal(JSON.parse(data).type, 'init');
  assert.equal(server.exitCode, null);
  a.close();
  c.close();
});
