// 웹크래프트 멀티플레이 서버 (블록/위치 동기화 릴레이)
// 실행: npm run server  →  클라이언트가 ws://<호스트>:8081 로 자동 접속
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT) || 8081; // PORT는 테스트에서만 사용
const WORLD_HEIGHT = 64;   // src/world.js HEIGHT와 동일
const MAX_BLOCK_ID = 12;   // src/blocks.js BLOCK 최대값과 동일
const DEFAULT_SEED = 20260712; // src/world.js DEFAULT_SEED와 동일
const MAX_EDITS = 200000;  // 세션 edits 상한 (무한 성장 방지)
const MAX_PAYLOAD = 8 * 1024 * 1024; // 메시지 크기 상한 (수정 20만 개 업로드가 약 3MB)
const wss = new WebSocketServer({ port: PORT, maxPayload: MAX_PAYLOAD });

let nextId = 1;
const clients = new Map(); // id -> { ws, state }
const edits = new Map();   // "x,y,z" -> 블록 id (세션 동안의 월드 수정 내역)
let worldSeed = DEFAULT_SEED; // 이 월드의 지형 시드. 비어 있을 때 접속한 사람의 것을 따른다

// 32비트 정수를 벗어난 좌표는 클라이언트의 비트 연산에서 다른 좌표로 접힌다
const validBlock = (x, y, z, b) => [x, y, z, b].every((n) => n === (n | 0)) &&
  y >= 0 && y < WORLD_HEIGHT && b >= 0 && b <= MAX_BLOCK_ID;

function broadcast(msg, exceptId = null) {
  const s = JSON.stringify(msg);
  for (const [pid, c] of clients) {
    if (pid !== exceptId && c.ws.readyState === 1) c.ws.send(s);
  }
}

wss.on('connection', (ws, req) => {
  const id = nextId++;
  // 리스너가 없으면 잘못된 프레임 하나로 서버가 종료된다 (정리는 뒤따르는 close에서)
  ws.on('error', (e) => console.warn(`[!] 플레이어 ${id} 연결 오류: ${e.message}`));

  // >>> 0: 너무 큰 값이 Infinity가 되면 JSON에서 null로 바뀌므로 32비트로 맞춘다
  const seed = Number(req.url.match(/[?&]seed=(\d+)/)?.[1] ?? DEFAULT_SEED) >>> 0;
  if (clients.size === 0 && edits.size === 0) worldSeed = seed;
  if (seed !== worldSeed) {
    // 지형이 다르면 수정이 섞이지 않게 시드만 알려 주고 끊는다
    ws.send(JSON.stringify({ type: 'init', seed: worldSeed }));
    ws.close();
    return;
  }

  clients.set(id, { ws, state: null });
  console.log(`[+] 플레이어 ${id} 접속 (현재 ${clients.size}명)`);

  ws.send(JSON.stringify({
    type: 'init',
    id,
    seed: worldSeed,
    edits: Object.fromEntries(edits),
    players: [...clients]
      .filter(([pid]) => pid !== id)
      .map(([pid, c]) => ({ id: pid, ...(c.state || {}) })),
  }));
  broadcast({ type: 'join', id }, id);

  ws.on('message', (buf) => {
    let msg;
    try { msg = JSON.parse(buf); } catch { return; }
    if (msg?.type === 'pos') {
      if (![msg.x, msg.y, msg.z, msg.yaw].every(Number.isFinite)) return;
      const c = clients.get(id);
      if (c) c.state = { x: msg.x, y: msg.y, z: msg.z, yaw: msg.yaw };
      broadcast({ type: 'pos', id, x: msg.x, y: msg.y, z: msg.z, yaw: msg.yaw }, id);
    } else if (msg?.type === 'block') {
      const { x, y, z, b } = msg;
      if (!validBlock(x, y, z, b)) return;
      const k = `${x},${y},${z}`;
      const out = { type: 'block', id, x, y, z, b };
      if (edits.size >= MAX_EDITS && !edits.has(k)) {
        ws.send(JSON.stringify(out)); // 기록은 못 해도 보낸 사람의 응답 대기는 풀어 준다
        return;
      }
      edits.set(k, b);
      broadcast(out); // 보낸 사람에게도 돌려준다 (서버가 처리한 순서를 알 수 있게)
    } else if (msg?.type === 'blocks') {
      // 접속 전에 고친 내역: 서버에 없는 좌표만 받는다
      const added = {};
      for (const [key, b] of Object.entries(msg.edits || {})) {
        const [x, y, z] = key.split(',').map(Number);
        const k = `${x},${y},${z}`;
        if (!validBlock(x, y, z, b) || edits.has(k)) continue;
        if (edits.size >= MAX_EDITS) break;
        edits.set(k, b);
        added[k] = b;
      }
      broadcast({ type: 'blocks', edits: added }, id);
    }
  });

  ws.on('close', () => {
    clients.delete(id);
    console.log(`[-] 플레이어 ${id} 퇴장 (현재 ${clients.size}명)`);
    broadcast({ type: 'leave', id });
  });
});

console.log(`웹크래프트 멀티플레이 서버 시작: ws://0.0.0.0:${PORT}`);
