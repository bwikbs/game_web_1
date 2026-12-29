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

// 접속해서 받은 메시지를 순서대로 돌려주는 클라이언트
async function join(query = '') {
  const ws = new WebSocket(ADDR + query);
  const queue = [], waiting = [];
  ws.on('message', (d) => {
    const msg = JSON.parse(d);
    if (waiting.length) waiting.shift()(msg);
    else queue.push(msg);
  });
  const next = () => queue.length ? queue.shift() : new Promise((r) => waiting.push(r));
  return { ws, send: (m) => ws.send(JSON.stringify(m)), next, init: await next() };
}

test('블록 수정은 보낸 사람에게도 돌아가고, 업로드는 없는 좌표만 받는다', async (t) => {
  await startServer(t);
  const a = await join();
  const b = await join();
  assert.equal((await a.next()).type, 'join');

  a.send({ type: 'block', x: 1, y: 2, z: 3, b: 4 });
  const echo = { type: 'block', id: a.init.id, x: 1, y: 2, z: 3, b: 4 };
  assert.deepEqual(await a.next(), echo);
  assert.deepEqual(await b.next(), echo);

  b.send({ type: 'blocks', edits: { '1,2,3': 9, '-5,6,7': 0, '0,64,0': 1, '0,1,0': 13, x: 1,
    '2147483648,1,0': 1, '0,1,-2147483649': 1, '0.5,1,0': 1 } });
  assert.deepEqual(await a.next(), { type: 'blocks', edits: { '-5,6,7': 0 } });

  const c = await join();
  assert.deepEqual(c.init.edits, { '1,2,3': 4, '-5,6,7': 0 });
  for (const p of [a, b, c]) p.ws.close();
});

test('너무 큰 메시지를 보낸 접속만 끊고 서버와 다른 접속은 유지한다', async (t) => {
  const server = await startServer(t);
  const a = await join();
  const b = await join();
  assert.equal((await a.next()).type, 'join');

  b.ws.on('error', () => {}); // 서버가 먼저 끊어 쓰기가 실패할 수 있다
  b.ws.send('x'.repeat(8 * 1024 * 1024 + 1));
  assert.deepEqual(await a.next(), { type: 'leave', id: b.init.id });

  a.send({ type: 'block', x: 1, y: 2, z: 3, b: 4 });
  assert.equal((await a.next()).type, 'block');
  assert.equal(server.exitCode, null);

  // 상한까지 채운 업로드는 받는다
  const edits = {};
  for (let i = 0; i < 199999; i++) edits[(i - 100000) + ',63,-100000'] = 12;
  a.send({ type: 'blocks', edits });
  a.send({ type: 'block', x: 1, y: 2, z: 3, b: 5 });
  assert.equal((await a.next()).b, 5);
  const c = await join();
  assert.equal(Object.keys(c.init.edits).length, 200000);
  a.ws.close();
  c.ws.close();
});

test('빈 서버는 첫 접속자의 시드를 따르고, 시드가 다르면 수정 없이 끊는다', async (t) => {
  await startServer(t);
  const a = await join('/?seed=7');
  assert.equal(a.init.seed, 7);
  const early = await join('/?seed=8'); // 수정이 없어도 접속자가 있으면 시드 유지
  assert.deepEqual(early.init, { type: 'init', seed: 7 });
  a.send({ type: 'block', x: 1, y: 2, z: 3, b: 4 });
  await a.next();

  const b = await join(); // 시드를 보내지 않는 옛 클라이언트 = 기본 시드
  assert.deepEqual(b.init, { type: 'init', seed: 7 });
  await once(b.ws, 'close');

  a.ws.close();
  await once(a.ws, 'close');
  const c = await join('/?seed=8'); // 수정이 남아 있으면 아무도 없어도 시드 유지
  assert.deepEqual(c.init, { type: 'init', seed: 7 });
  const d = await join('/?seed=7');
  assert.deepEqual(d.init.edits, { '1,2,3': 4 });
  d.ws.close();
});

test('아주 큰 시드로 접속해도 서버의 시드는 32비트 정수다', async (t) => {
  await startServer(t);
  const a = await join('/?seed=' + '9'.repeat(400));
  assert.equal(a.init.seed, a.init.seed >>> 0);
  a.ws.close();
});
