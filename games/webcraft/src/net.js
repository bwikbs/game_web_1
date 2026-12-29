import * as THREE from 'three';
import { CHUNK, DEFAULT_SEED } from './world.js';

const SEND_INTERVAL = 0.1; // 위치 전송 10Hz
const INIT_TIMEOUT = 3000; // 응답 없는 서버를 기다리는 상한 (ms)
const RETRY_MIN = 1000, RETRY_MAX = 30000; // 재접속 간격 (ms), 실패할 때마다 두 배

// 원격 플레이어 아바타 (몸통 + 머리)
function makeAvatar(id) {
  const hue = (id * 137) % 360;
  const bodyColor = new THREE.Color(`hsl(${hue}, 60%, 45%)`);
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.6, 1.15, 0.35),
    new THREE.MeshBasicMaterial({ color: bodyColor })
  );
  body.position.y = 0.575;
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.5, 0.5),
    new THREE.MeshBasicMaterial({ color: 0xd9a878 })
  );
  head.position.y = 1.45;
  group.add(body, head);
  group.userData.target = new THREE.Vector3();
  return group;
}

export class Net {
  constructor(scene, world, player) {
    this.scene = scene;
    this.world = world;
    this.player = player;
    this.ws = null;
    this.connected = false;
    this.ready = false; // 원격 수정까지 반영돼 월드가 확정됐는지
    this.avatars = new Map(); // id -> Group
    this.sendTimer = 0;
    this.id = null;
    this.pending = new Map(); // "x,y,z" -> 서버가 아직 처리하지 않은 내 수정 개수 (끊긴 동안의 수정 포함)
    this.retryDelay = 0;      // 0이면 접속된 적이 없어 재시도하지 않음
    this.otherWorld = false;  // 서버 월드의 시드가 달라 접속하지 않음
    this.onOtherWorld = () => {}; // (서버 시드)를 받는 콜백
  }

  // 남이 판 굴은 init으로만 오므로, 박혔는지는 월드가 확정된 뒤에 판단한다
  settle() {
    if (this.ready) return;
    this.ready = true;
    this.player.unstick();
  }

  connect() {
    let url = new URLSearchParams(location.search).get('ws')
      || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname}:8081`;
    url += `${url.includes('?') ? '&' : '?'}seed=${this.world.seed}`;
    let ws;
    try {
      ws = new WebSocket(url);
    } catch {
      this.settle();
      return;
    }
    setTimeout(() => this.settle(), INIT_TIMEOUT);
    ws.onclose = () => {
      if (this.connected) console.info('멀티플레이 연결 종료 → 싱글 플레이');
      this.connected = false;
      for (const a of this.avatars.values()) this.scene.remove(a);
      this.avatars.clear();
      this.settle();
      if (this.retryDelay) {
        this.retryTimer = setTimeout(() => this.connect(), this.retryDelay);
        this.retryDelay = Math.min(this.retryDelay * 2, RETRY_MAX);
      }
    };
    ws.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      this.handle(msg);
    };
    this.ws = ws;
  }

  // 페이지를 떠날 때: bfcache에서 되살아난 옛 페이지가 옛 수정을 다시 보내지 않게 한다
  close() {
    this.retryDelay = 0;
    clearTimeout(this.retryTimer);
    this.ws?.close();
  }

  handle(msg) {
    switch (msg.type) {
      case 'init': {
        const seed = msg.seed ?? DEFAULT_SEED; // 시드를 모르는 옛 서버는 기본 시드 월드
        if (seed !== this.world.seed) {
          this.otherWorld = true;
          this.close();
          this.settle(); // 닫힘을 기다리지 않고 싱글로 확정
          this.onOtherWorld(seed);
          break;
        }
        const edits = msg.edits || {};
        this.id = msg.id;
        this.connected = true;
        this.retryDelay = RETRY_MIN;
        console.info('멀티플레이 접속:', this.ws.url);
        // 서버가 기준: 지난 접속에서 받은 원격 수정은 버리고 새로 받는다
        this.world.clearNetEdits();
        this.applyEdits(edits);
        this.uploadEdits(edits);
        this.settle();
        for (const p of msg.players || []) this.upsertAvatar(p.id, p);
        break;
      }
      case 'join':
        this.upsertAvatar(msg.id, null);
        break;
      case 'pos':
        this.upsertAvatar(msg.id, msg);
        break;
      case 'block':
        if (msg.id === this.id) this.ack(`${msg.x},${msg.y},${msg.z}`);
        else this.applyEdits({ [`${msg.x},${msg.y},${msg.z}`]: msg.b });
        break;
      case 'blocks':
        this.applyEdits(msg.edits);
        break;
      case 'leave': {
        const a = this.avatars.get(msg.id);
        if (a) { this.scene.remove(a); this.avatars.delete(msg.id); }
        break;
      }
    }
  }

  // 원격 수정 적용. 처리를 기다리는 내 수정은 서버에 나중에 도착하므로 그 좌표는 무시
  applyEdits(edits) {
    for (const [k, b] of Object.entries(edits)) {
      if (this.pending.has(k)) continue;
      const [x, y, z] = k.split(',').map(Number);
      this.world.setBlock(x, y, z, b, true);
    }
  }

  // 처리되지 않은 내 수정은 다시 보내고, 나머지는 서버에 없는 좌표만 올린다
  uploadEdits(serverEdits) {
    const unsent = new Set(this.pending.keys());
    this.pending.clear();
    const mine = {};
    for (const [ck, m] of this.world.edits) {
      const [cx, cz] = ck.split(',').map(Number);
      for (const [lk, b] of m) {
        const [lx, y, lz] = lk.split(',').map(Number);
        const x = cx * CHUNK + lx, z = cz * CHUNK + lz;
        const k = `${x},${y},${z}`;
        if (unsent.has(k)) this.sendBlock(x, y, z, b);
        else if (!(k in serverEdits)) mine[k] = b;
      }
    }
    if (Object.keys(mine).length > 0) this.ws.send(JSON.stringify({ type: 'blocks', edits: mine }));
  }

  // 서버가 내 수정을 처리했다
  ack(k) {
    const n = this.pending.get(k) - 1;
    if (n > 0) this.pending.set(k, n);
    else this.pending.delete(k);
  }

  upsertAvatar(id, state) {
    let a = this.avatars.get(id);
    if (!a) {
      a = makeAvatar(id);
      this.avatars.set(id, a);
      this.scene.add(a);
      if (state?.x === undefined) a.visible = false; // 첫 pos 수신 전까지 숨김
    }
    if (state?.x !== undefined) {
      a.userData.target.set(state.x, state.y, state.z);
      if (!a.visible) {
        a.visible = true;
        a.position.copy(a.userData.target);
      }
      if (state.yaw !== undefined) a.rotation.y = state.yaw;
    }
  }

  sendBlock(x, y, z, b) {
    if (!this.retryDelay) return; // 첫 접속 전의 수정은 init 때 서버에 없는 좌표만 올린다
    const k = `${x},${y},${z}`;
    this.pending.set(k, (this.pending.get(k) || 0) + 1); // 끊긴 동안이면 다음 init 때 보낸다
    if (this.connected && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify({ type: 'block', x, y, z, b }));
    }
  }

  update(dt) {
    // 아바타 위치 보간
    for (const a of this.avatars.values()) {
      a.position.lerp(a.userData.target, Math.min(1, 12 * dt));
    }
    // 내 위치 전송
    this.sendTimer += dt;
    if (this.connected && this.ws.readyState === 1 && this.sendTimer >= SEND_INTERVAL) {
      this.sendTimer = 0;
      const p = this.player;
      this.ws.send(JSON.stringify({
        type: 'pos',
        x: +p.pos.x.toFixed(2), y: +p.pos.y.toFixed(2), z: +p.pos.z.toFixed(2),
        yaw: +p.yaw.toFixed(2),
      }));
    }
  }

  get count() {
    return this.connected ? this.avatars.size + 1 : 1;
  }
}
