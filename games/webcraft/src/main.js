import * as THREE from 'three';
import { World, DEFAULT_SEED } from './world.js';
import { Player } from './player.js';
import { BLOCK, BLOCK_DEFS, tileIconURL } from './blocks.js';
import { loadSave, writeSave, clearSave, claimSave, ownsSave } from './storage.js';
import { Sky } from './sky.js';
import { sfx } from './audio.js';
import { Net } from './net.js';

const REACH = 6;
const RADIUS = 5;

// ── 렌더러 / 씬 ──────────────────────────────────────────
const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const SKY = 0x8fc9ff;
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 50, RADIUS * 16 * 0.95);

const camera = new THREE.PerspectiveCamera(
  75, window.innerWidth / window.innerHeight, 0.1, 600
);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ── 월드 / 플레이어 ──────────────────────────────────────
// 여러 탭이 서로의 세이브를 덮어쓰지 않도록 마지막에 연 탭만 저장한다.
// 읽기 전에 맡아야 그 사이 다른 탭이 저장하지 않는다. 길이가 같아야 저장 공간이 꽉 차도 바꿔 쓸 수 있다
const tabId = Math.random().toFixed(16);
const prevOwner = claimSave(tabId);
const save = loadSave();
// 시드가 없는 기존 세이브는 기본 시드, 새 게임은 무작위 시드 (>>> 0은 noise.js와 같은 변환이라 지형이 그대로다)
const world = new World(scene,
  save ? (save.seed ?? DEFAULT_SEED) >>> 0 : Math.floor(Math.random() * 2 ** 32));
const player = new Player(camera, world);

const sky = new Sky(scene);

// 세이브 복원 또는 신규 스폰
if (typeof save?.time === 'number') sky.time = save.time;
if (save?.edits) world.loadEdits(save.edits);
if (save?.player) {
  const p = save.player;
  player.pos.set(p.x, p.y, p.z);
  player.yaw = p.yaw;
  player.pitch = p.pitch;
} else {
  player.spawn();
}
// 시작 지역은 동기 생성 (낙하 방지)
const scx = Math.floor(player.pos.x) >> 4, scz = Math.floor(player.pos.z) >> 4;
for (let dz = -1; dz <= 1; dz++)
  for (let dx = -1; dx <= 1; dx++)
    world.buildChunkMesh(scx + dx, scz + dz);

// ── 블록 하이라이트 ──────────────────────────────────────
const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)),
  new THREE.LineBasicMaterial({ color: 0x111111 })
);
highlight.visible = false;
scene.add(highlight);

// ── 핫바 ─────────────────────────────────────────────────
const HOTBAR = [
  BLOCK.GRASS, BLOCK.DIRT, BLOCK.STONE, BLOCK.PLANK, BLOCK.LOG,
  BLOCK.LEAVES, BLOCK.GLASS, BLOCK.BRICK, BLOCK.SAND,
];
let hotbarIdx = 0;
const hotbarEl = document.getElementById('hotbar');
HOTBAR.forEach((id, i) => {
  const slot = document.createElement('div');
  slot.className = 'slot';
  slot.innerHTML =
    `<img src="${tileIconURL(BLOCK_DEFS[id].tiles[2])}" alt="">` +
    `<span class="num">${i + 1}</span>`;
  slot.title = BLOCK_DEFS[id].name;
  hotbarEl.appendChild(slot);
});
const blockNameEl = document.getElementById('block-name');

function selectHotbar(i) {
  hotbarIdx = (i + HOTBAR.length) % HOTBAR.length;
  [...hotbarEl.children].forEach((el, j) =>
    el.classList.toggle('selected', j === hotbarIdx));
  blockNameEl.textContent = BLOCK_DEFS[HOTBAR[hotbarIdx]].name;
  blockNameEl.style.opacity = 1;
  clearTimeout(selectHotbar._t);
  selectHotbar._t = setTimeout(() => (blockNameEl.style.opacity = 0), 1200);
}
selectHotbar(save?.hotbar ?? 0);

document.addEventListener('keydown', (e) => {
  const n = parseInt(e.key);
  if (n >= 1 && n <= HOTBAR.length) selectHotbar(n - 1);
});
document.addEventListener('wheel', (e) => {
  if (player.enabled) selectHotbar(hotbarIdx + Math.sign(e.deltaY));
});

// ── 자동 저장 ────────────────────────────────────────────
const unsavedEl = document.getElementById('unsaved');
let editsCache = null;
let returned = null; // 앞 탭에 저장을 돌려줄 때의 세이브
// 떠나려다 멈췄거나 새로고침을 연달아 눌렀다: 돌려준 뒤 아무도 저장하지 않았으면 다시 맡는다
function reclaim() {
  if (returned && ownsSave(prevOwner) && JSON.stringify(loadSave()) === returned) claimSave(tabId);
}
function persist() {
  if (!document.hidden) reclaim();
  unsavedEl.hidden = ownsSave(tabId);
  if (!unsavedEl.hidden) return;
  if (world.editsChanged || !editsCache) {
    editsCache = world.exportEdits();
    world.editsChanged = false;
  }
  writeSave({
    seed: world.seed,
    edits: editsCache,
    pending: [...net.pending.keys()], // 서버가 아직 처리하지 않은 내 수정 좌표
    player: {
      x: player.pos.x, y: player.pos.y, z: player.pos.z,
      yaw: player.yaw, pitch: player.pitch,
    },
    hotbar: hotbarIdx,
    time: sky.time,
  });
}
let saveTimer = setInterval(persist, 5000);
function leave() {
  persist();
  // 시작하지 않아 바꾼 것이 없으면 앞 탭에 저장을 돌려준다. 새로고침한 페이지가 맡은 뒤에 돌려주지 않도록 pagehide보다 앞에서 한다
  if (prevOwner && !started && ownsSave(tabId)) {
    returned = JSON.stringify(loadSave());
    claimSave(prevOwner);
    clearInterval(saveTimer); // 페이지가 바뀌는 사이에 바로 되찾지 않게 5초를 새로 센다
    saveTimer = setInterval(persist, 5000);
  }
}
window.addEventListener('beforeunload', leave);
// 새 탭을 열면 이 탭이 숨으므로, 새 탭이 읽기 전에 저장한다. 돌아왔을 때는 저장을 넘겼는지 바로 확인한다
document.addEventListener('visibilitychange', persist);

function stopSaving() {
  clearInterval(saveTimer);
  window.removeEventListener('beforeunload', leave);
  document.removeEventListener('visibilitychange', persist);
}
// 뒤로 가기로 되살아난 페이지(bfcache)는 옛 상태로 세이브를 덮어쓰므로, 저장을 끄고 새로 읽는다
window.addEventListener('pagehide', () => {
  stopSaving();
  net.close();
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});

// ── 포인터락 / 오버레이 ─────────────────────────────────
const overlay = document.getElementById('overlay');
let started = false;
overlay.addEventListener('click', () => {
  sfx.unlock();
  renderer.domElement.requestPointerLock();
});
document.getElementById('new-game').addEventListener('click', (e) => {
  e.stopPropagation();
  const warning = ownsSave(tabId) ? '' : '다른 탭에서 연 월드가 삭제됩니다. ';
  if (confirm(warning + '저장된 월드를 삭제하고 새로 시작할까요?')) {
    stopSaving();
    claimSave(tabId); // 다른 탭이 지운 월드를 다시 저장하지 않게 한다
    clearSave();
    location.reload();
  }
});
document.addEventListener('pointerlockchange', () => {
  player.enabled = document.pointerLockElement === renderer.domElement;
  overlay.style.display = player.enabled ? 'none' : 'flex';
  if (player.enabled) {
    started = true;
    reclaim(); // 다음 자동 저장 전에 숨거나 닫혀도 지은 것이 저장되게 한다
  } else player.keys.clear();
});

// ── 블록 캐기 / 설치 ─────────────────────────────────────
function getTarget() {
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  return world.raycast(player.eyePos, dir, REACH);
}

document.addEventListener('mousedown', (e) => {
  if (!player.enabled) return;
  const hit = getTarget();
  if (!hit) return;
  if (e.button === 0) {
    world.setBlock(hit.x, hit.y, hit.z, BLOCK.AIR);
    net.sendBlock(hit.x, hit.y, hit.z, BLOCK.AIR);
    sfx.break();
  } else if (e.button === 2) {
    const bx = hit.x + hit.nx, by = hit.y + hit.ny, bz = hit.z + hit.nz;
    const cur = world.getBlock(bx, by, bz);
    if ((cur === BLOCK.AIR || cur === BLOCK.WATER) && !player.intersectsBlock(bx, by, bz)) {
      world.setBlock(bx, by, bz, HOTBAR[hotbarIdx]);
      net.sendBlock(bx, by, bz, HOTBAR[hotbarIdx]);
      sfx.place();
    }
  }
});
document.addEventListener('contextmenu', (e) => e.preventDefault());

// ── 멀티플레이 ───────────────────────────────────────────
const net = new Net(scene, world, player);
for (const k of save?.pending ?? []) net.pending.set(k, 1);
const noticeEl = document.getElementById('notice');
// 방금 만들어 아직 시작하지 않은 월드라면 서버의 시드로 다시 만들어 참가한다
net.onOtherWorld = (seed) => {
  if (!save && !started && ownsSave(tabId)) {
    writeSave({ seed });
    if (loadSave()?.seed === seed) { // 저장이 안 되면 새로고침이 반복된다
      stopSaving();
      location.reload();
      return;
    }
  }
  noticeEl.textContent = '서버의 월드가 달라 싱글 플레이 중입니다. 새 게임을 하면 참가하지만, 이 브라우저에 저장된 월드는 지워집니다.';
};
net.connect();

// ── HUD ──────────────────────────────────────────────────
const posEl = document.getElementById('pos');
const fpsEl = document.getElementById('fps');
const onlineEl = document.getElementById('online');
let frames = 0, fpsTimer = 0;

// ── 게임 루프 ────────────────────────────────────────────
window.__game = { world, player, camera, sky, sfx, net };

// 발소리/착지/입수 사운드 상태
const prevPos = player.pos.clone();
let prevInWater = player.inWater();
let prevOnGround = true;
let walkAcc = 0;

function updateSfx() {
  const dxz = Math.hypot(player.pos.x - prevPos.x, player.pos.z - prevPos.z);
  if (player.onGround) {
    walkAcc += dxz;
    if (walkAcc > 2.2) { walkAcc = 0; sfx.step(); }
    if (!prevOnGround) sfx.step(); // 착지
  } else if (prevOnGround && player.vel.y > 5) {
    sfx.jump();
  }
  const inW = player.inWater();
  if (inW && !prevInWater) sfx.splash();
  prevInWater = inW;
  prevOnGround = player.onGround;
  prevPos.copy(player.pos);
}

const timer = new THREE.Timer();
timer.connect(document); // 숨은 탭에서 돌아올 때 delta가 튀지 않게
function loop() {
  requestAnimationFrame(loop);
  timer.update();
  const delta = timer.getDelta();
  const dt = Math.min(delta, 0.05);
  // 월드가 확정되기 전, 시작 전, 싱글의 일시정지에서는 멈춘다 (멀티는 남에게 계속 보이므로 진행)
  const paused = !net.ready || (!player.enabled && !(started && net.connected));
  const simDt = paused ? 0 : dt;

  player.update(simDt); // 멈춰 있어도 카메라는 여기서 놓는다
  if (!paused) updateSfx();
  net.update(dt);
  world.update(player.pos.x, player.pos.z, RADIUS);

  const brightness = sky.update(simDt, camera);
  world.matSolid.color.setScalar(brightness);
  world.matTrans.color.setScalar(brightness);

  const hit = getTarget();
  if (hit) {
    highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    highlight.visible = true;
  } else {
    highlight.visible = false;
  }

  frames++;
  fpsTimer += delta;
  if (fpsTimer >= 0.5) {
    fpsEl.textContent = Math.round(frames / fpsTimer) + ' FPS';
    frames = 0; fpsTimer = 0;
  }
  posEl.textContent =
    `x ${player.pos.x.toFixed(1)}  y ${player.pos.y.toFixed(1)}  z ${player.pos.z.toFixed(1)}`;
  onlineEl.textContent = net.connected ? `👥 ${net.count}명 접속 중` : noticeEl.textContent;

  renderer.render(scene, camera);
}
loop();
