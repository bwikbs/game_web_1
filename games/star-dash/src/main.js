import * as THREE from 'three';
import { newGame, update, score, follow, clamp, viewFov, cellX, cellY, LANE, DEPTH, ROWS, CAMERA_Z } from './game.js';
import { readBest, saveBest } from './best.js';

const $ = (id) => document.getElementById(id);
const hud = $('hud'), overlay = $('overlay'), startButton = $('start'), pauseButton = $('pause');

// ── 렌더러 / 씬 ──────────────────────────────────────────
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (e) {
  $('message').textContent = '이 브라우저에서는 WebGL을 쓸 수 없어 게임을 실행할 수 없습니다.';
  throw e; // 아래를 실행하지 않는다
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
const canvas = renderer.domElement;
document.body.prepend(canvas);

const SPACE = 0x101a3a;
const scene = new THREE.Scene();
scene.background = new THREE.Color(SPACE);
scene.fog = new THREE.Fog(SPACE, 60, 150); // 새 줄이 나타나는 거리(166)보다 가깝게 끝난다
// 충돌 판정이 끝나는 z = DEPTH에서 블록 앞면이 near에 닿는다. draw가 그때 줄을 숨겨 잘린 속이 보이지 않는다
const camera = new THREE.PerspectiveCamera(60, 1, 8.5, 600);
const sun = new THREE.DirectionalLight(0xffffff, 2.5);
sun.position.set(-3, 5, 6);
scene.add(sun, new THREE.HemisphereLight(0x9fc4ff, 0x40305a, 1.5));

const flat = (color, extra) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
function add(parent, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

// ── 배 ───────────────────────────────────────────────────
const ship = new THREE.Group();
scene.add(ship);
add(ship, new THREE.ConeGeometry(0.4, 2, 6).rotateX(-Math.PI / 2), flat(0xf2f5ff));
add(ship, new THREE.BoxGeometry(1.8, 0.1, 0.7), flat(0x4fc3ff), 0, 0, 0.5);
add(ship, new THREE.BoxGeometry(0.1, 0.5, 0.5), flat(0x4fc3ff), 0, 0.35, 0.7);
add(ship, new THREE.ConeGeometry(0.22, 0.8, 6).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffa040 }), 0, 0, 1.4);

// 다음 줄에서 배가 지나갈 자리를 보여 주는 조준 고리 (거리감이 없으면 어느 칸인지 알기 어렵다)
const aim = add(scene, new THREE.TorusGeometry(0.8, 0.08, 4, 16), new THREE.MeshBasicMaterial({ color: 0x7dffb0, fog: false }));

// ── 장애물 줄: 한 번만 만들고 위치와 표시 여부만 바꾼다 ──
const block = new THREE.BoxGeometry(3.6, 3.6, 3);
const blockMaterial = flat(0xd9486e);
const edges = new THREE.EdgesGeometry(block);
const edgeMaterial = new THREE.LineBasicMaterial({ color: 0xffc2d0 });
const frame = new THREE.EdgesGeometry(new THREE.PlaneGeometry(LANE * 3, LANE * 3));
const frameMaterial = new THREE.LineBasicMaterial({ color: 0x5d7fd6 });
const starShape = new THREE.Shape(Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 ? 0.55 : 1.2, a = i * Math.PI / 5;
  return new THREE.Vector2(Math.sin(a) * r, Math.cos(a) * r);
}));
const starGeometry = new THREE.ExtrudeGeometry(starShape, { depth: 0.4, bevelEnabled: false }).center();
const starMaterial = flat(0xffd84a, { emissive: 0x6b4a00 });

const rows = Array.from({ length: ROWS }, () => {
  const group = new THREE.Group();
  group.add(new THREE.LineSegments(frame, frameMaterial));
  const blocks = Array.from({ length: 9 }, (_, i) => {
    const mesh = add(group, block, blockMaterial, cellX(i), cellY(i));
    mesh.add(new THREE.LineSegments(edges, edgeMaterial));
    return mesh;
  });
  scene.add(group);
  return { group, blocks, star: add(group, starGeometry, starMaterial) };
});

// ── 배경: 행성과, 이어 붙여 되풀이하는 먼지 두 묶음 ──────
add(scene, new THREE.IcosahedronGeometry(45, 1), flat(0x6a5acd, { fog: false }), -70, 75, -450);
const DUST = 160;
const dustGeometry = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 250 }, () => {
  const a = Math.random() * Math.PI * 2, r = 12 + Math.random() * 45; // 이동 범위 밖에만 둔다
  return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, -Math.random() * DUST);
}));
const dustMaterial = new THREE.PointsMaterial({
  color: 0xbfd4ff, size: 0.35,
  transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, // 안개색이 된 먼지가 행성 위에 어두운 점으로 남지 않게
});
const dust = [0, 1].map(() => new THREE.Points(dustGeometry, dustMaterial));
scene.add(...dust);

const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
let unitsPerPixel; // 끈 픽셀을 배가 움직일 거리로
function resize() {
  const { innerWidth: w, innerHeight: h } = window;
  if (!w || !h) return; // 0으로 나누면 끌기 목표가 NaN이 된다
  camera.aspect = w / h;
  camera.fov = viewFov(camera.aspect);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  unitsPerPixel = 1.5 * 2 * CAMERA_Z * Math.tan(camera.fov * Math.PI / 360) / h; // 1.5: 짧게 끌어도 끝까지 가게
}
window.addEventListener('resize', resize);
resize();

function draw() {
  const still = calm.matches;
  ship.position.set(game.x, game.y, 0);
  ship.rotation.set(still ? 0 : game.vy * 0.015, 0, still ? 0 : -game.vx * 0.025);
  // 배보다 조금 덜 따라가야 움직임이 느껴지고, 위에서 봐야 배가 앞을 가리지 않는다
  camera.position.set(game.x * 0.7, game.y * 0.7 + 2.5, CAMERA_Z);
  game.rows.forEach((row, i) => {
    const { group, blocks, star } = rows[i];
    group.position.z = row.z;
    group.visible = row.z < DEPTH;
    blocks.forEach((mesh, cell) => { mesh.visible = row.blocks.includes(cell); });
    star.visible = row.star >= 0;
    star.position.set(cellX(row.star), cellY(row.star), 0);
    star.rotation.y = still ? 0 : game.time * 3;
  });
  const next = Math.max(...game.rows.map((row) => row.z).filter((z) => z < -DEPTH));
  aim.position.set(game.x, game.y, next + 1.7);
  dust.forEach((points, i) => { points.position.z = (still ? 0 : game.distance % DUST) - DUST * i; });
  hud.textContent = `점수 ${score(game)} · 별 ${game.stars} · 최고 ${Math.max(best, score(game))}`;
  renderer.render(scene, camera);
}

// ── 진행 ─────────────────────────────────────────────────
let game = newGame();
let best = readBest();
let record = best; // 이 판을 시작할 때의 최고 점수. 일시정지에서 best가 올라도 그대로다
let playing = false;
const keys = new Set();
let drag = null; // { id, px, py, x, y }: 손가락과, 배가 따라갈 자리

function openMenu(title, message, label) {
  playing = false;
  keys.clear(); // 창을 바꾸면 keyup이 오지 않는다
  drag = null;
  overlay.hidden = false;
  pauseButton.hidden = true;
  $('title').textContent = title;
  $('message').textContent = message;
  startButton.textContent = label;
  startButton.hidden = false;
  startButton.focus(); // Enter와 Space로 바로 시작
}

function start() {
  if (game.over) game = newGame();
  best = Math.max(best, readBest()); // 다른 탭의 기록
  if (game.time === 0) record = best;
  playing = true;
  overlay.hidden = true;
  pauseButton.hidden = false;
}

function keepBest() {
  best = saveBest(Math.max(best, score(game))); // 앞서 저장에 실패한 기록도 다시 시도한다
}

function pause() {
  if (!playing) return;
  keepBest(); // 멈춘 채 목록으로 나가도 기록이 남는다
  openMenu('일시정지', `점수 ${score(game)}`, '계속하기');
}

startButton.addEventListener('click', start);
pauseButton.addEventListener('click', pause);
window.addEventListener('blur', pause);
window.addEventListener('pagehide', pause); // 뒤로 가기로 복원돼도 멈춘 상태다
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

// ── 입력 ─────────────────────────────────────────────────
const KEYS = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1],
  KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, 1], KeyS: [0, -1],
};
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; // 브라우저 단축키
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (e.repeat) return;
    if (playing) pause();
    else if (game.time > 0 && !game.over) start();
  } else if (playing && KEYS[e.code]) {
    e.preventDefault();
    keys.add(e.code);
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

canvas.addEventListener('pointerdown', (e) => {
  if (!playing || drag || e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, px: e.clientX, py: e.clientY, x: game.x, y: game.y };
});
canvas.addEventListener('pointermove', (e) => {
  if (drag?.id !== e.pointerId) return;
  drag.x = clamp(drag.x + (e.clientX - drag.px) * unitsPerPixel, LANE);
  drag.y = clamp(drag.y - (e.clientY - drag.py) * unitsPerPixel, LANE);
  drag.px = e.clientX;
  drag.py = e.clientY;
});
// 손을 떼거나 취소되면 언제나 온다
canvas.addEventListener('lostpointercapture', (e) => { if (drag?.id === e.pointerId) drag = null; });

function readInput() {
  let x = 0, y = 0;
  for (const code of keys) { x += KEYS[code][0]; y += KEYS[code][1]; }
  if (keys.size || !drag) return { x: clamp(x, 1), y: clamp(y, 1) };
  return { x: follow(drag.x, game.x), y: follow(drag.y, game.y) };
}

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000; // 긴 dt는 update가 자른다
  last = now;
  if (playing) {
    update(game, dt, readInput());
    if (game.over) {
      keepBest();
      openMenu('부딪혔어요', `${score(game) > record && score(game) === best ? '새 기록! ' : ''}점수 ${score(game)} · 별 ${game.stars}개 · 최고 ${best}`, '다시 시작');
    }
  }
  draw();
}
openMenu('스타 대시', '블록을 피해 빈칸으로 날며 별을 모으세요.', '시작');
requestAnimationFrame(loop);
