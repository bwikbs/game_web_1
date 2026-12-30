import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { drag } from '../../../common/input.js';
import { createStage, addMesh, fitDistance, noise, paint, wood } from '../../../common/stage3d.js';
import { newGame, shoot, update, aimLine, POCKETS, CHANCES } from './game.js';

const KEY = 'pocket-table-best-v1';
const FOV = 35, BALL = 0.3, SINK = 0.25, STRIKE = 0.12;
const $ = (id) => document.getElementById(id);
const deg = Math.PI / 180;
// 규칙의 (x, y) cm를 화면의 (x, z)로. 1단위 = 10cm
const X = (x) => x / 10 - 10, Z = (y) => y / 10 - 5;

const { scene, canvas, render } = createStage({
  fov: FOV, background: 0x15110f, sun: [2, 14, 3], area: 13,
  view(camera, aspect) {
    const room = window.innerHeight / Math.max(120, window.innerHeight - 130); // 위의 글과 아래의 버튼이 당구대를 가리지 않게
    if (aspect < 1) { // 세로 화면은 당구대를 세운다
      const d = fitDistance(FOV, aspect, 14.6, 23.5 * room);
      camera.position.set(-d * 0.3, d * 0.96, 0);
    } else {
      const d = fitDistance(FOV, aspect, 25.5, 13.5 * room);
      camera.position.set(0, d * 0.92, d * 0.42);
    }
    camera.lookAt(0, 0, 0);
  },
});

// ── 당구대 ──
{
  const grain = noise(256, 64, 3);
  const cloth = {
    map: paint(256, (x, y) => [31, 122, 85].map((v) => v * (0.88 + 0.24 * grain[y * 256 + x])), { repeat: [4, 2] }),
    bumpMap: paint(256, (x, y) => Array(3).fill(255 * grain[y * 256 + x]), { color: false, repeat: [4, 2] }),
    bumpScale: 0.4, roughness: 0.95,
  };
  const felt = new THREE.MeshStandardMaterial(cloth);
  addMesh(scene, new THREE.PlaneGeometry(20, 10).rotateX(-Math.PI / 2), felt).castShadow = false;
  const dark = new THREE.MeshStandardMaterial({ color: 0x1c1310, roughness: 0.8 });
  addMesh(scene, new THREE.BoxGeometry(21.6, 2, 11.6), dark, 0, -1.01, 0);

  // 쿠션 여섯 토막. 안쪽 면이 정확히 ±10, ±5이고 포켓 자리에서 끊긴다
  const corner = POCKETS[0][2] / 10, side = POCKETS[4][2] / 10, thick = 0.5;
  const long = new RoundedBoxGeometry(10 - corner - side, 0.35, thick, 3, 0.08);
  const short = new RoundedBoxGeometry(thick, 0.35, 10 - corner * 2, 3, 0.08);
  for (const z of [-1, 1]) for (const x of [-1, 1]) addMesh(scene, long, felt, x * (side + 10 - corner) / 2, 0.175, z * (5 + thick / 2));
  for (const x of [-1, 1]) addMesh(scene, short, felt, x * (10 + thick / 2), 0.175, 0);

  // 바깥 틀. 나뭇결이 길이를 따라가도록 모두 z로 길게 만들어 돌린다
  const frame = new THREE.MeshPhysicalMaterial({ ...wood([150, 92, 52], [70, 36, 18], { size: 256, repeat: [0.25, 2] }), roughness: 0.4, clearcoat: 0.5 });
  const rail = (length) => new RoundedBoxGeometry(0.9, 0.7, length, 4, 0.12);
  const longRail = rail(22.8), shortRail = rail(11);
  for (const s of [-1, 1]) {
    addMesh(scene, longRail, frame, 0, 0.07, s * 5.95).rotation.y = Math.PI / 2;
    addMesh(scene, shortRail, frame, s * 10.95, 0.07, 0);
  }
  const marks = [];
  for (const s of [-1, 1]) {
    for (const x of [-7.5, -5, -2.5, 2.5, 5, 7.5]) marks.push([x, s * 5.95]);
    for (const z of [-2.5, 0, 2.5]) marks.push([s * 10.95, z]);
  }
  const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.08, 16).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf5efe0, roughness: 0.3 }), marks.length);
  marks.forEach(([x, z], i) => dots.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0.425, z)));
  scene.add(dots);

  const hole = new THREE.MeshBasicMaterial({ color: 0x050505 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x55504a, metalness: 0.9, roughness: 0.35 });
  for (const [x, y, r] of POCKETS) {
    addMesh(scene, new THREE.CircleGeometry(r / 10, 40).rotateX(-Math.PI / 2), hole, X(x), 0.005, Z(y));
    addMesh(scene, new THREE.TorusGeometry(r / 10, 0.04, 8, 48).rotateX(Math.PI / 2), metal, X(x), 0.015, Z(y));
  }

  const floor = new THREE.MeshStandardMaterial({ ...wood([74, 50, 36], [38, 24, 18], { planks: 8, repeat: [6, 6], seed: 5 }), roughness: 0.7 });
  addMesh(scene, new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2), floor, 0, -2.6, 0).castShadow = false;
}

// ── 공 ──
const COLORS = ['#f2c230', '#2456c8', '#d3322b', '#6a3aa8', '#ef7d22', '#1f8a4c', '#8c2a2a', '#222222', '#e8b400', '#1e66d0'];
function skin(i) { // 1~7은 통색, 8~10은 가운데 흰 띠. 번호는 적도를 따라 넷
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = 512;
  c.height = 256;
  g.fillStyle = COLORS[i - 1];
  g.fillRect(0, 0, 512, 256);
  g.fillStyle = '#f8f4e8';
  if (i >= 8) g.fillRect(0, 84, 512, 88);
  g.font = 'bold 44px "Segoe UI", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 3;
  g.strokeStyle = COLORS[i - 1];
  for (const x of [64, 192, 320, 448]) {
    g.fillStyle = '#f8f4e8';
    g.beginPath(); g.arc(x, 128, 34, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#111';
    g.fillText(String(i), x, 131);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const sphere = new THREE.SphereGeometry(BALL, 32, 20).rotateY(-Math.PI / 4); // 번호 하나가 +z를 본다
const meshes = Array.from({ length: COLORS.length + 1 }, (_, i) => addMesh(scene, sphere,
  new THREE.MeshPhysicalMaterial({ roughness: 0.12, clearcoat: 1, ...(i ? { map: skin(i) } : { color: 0xf6f2e6 }) }), 0, BALL, 0));
const sink = meshes.map(() => 0); // 빠진 뒤 흐른 시간
const axis = new THREE.Vector3();

function place(i) { // 새로 놓인 공. 번호가 위를 본다
  const b = game.balls[i], mesh = meshes[i];
  mesh.position.set(X(b.x), BALL, Z(b.y));
  mesh.rotation.set(-Math.PI / 2, 0, 0);
  mesh.visible = true;
  sink[i] = 0;
}
function roll(dt) {
  game.balls.forEach((b, i) => {
    const mesh = meshes[i], x = X(b.x), z = Z(b.y);
    if (b.in) {
      sink[i] = Math.min(SINK, sink[i] + dt);
      const [px, py] = POCKETS.reduce((a, p) => (Math.hypot(p[0] - b.x, p[1] - b.y) < Math.hypot(a[0] - b.x, a[1] - b.y) ? p : a));
      const t = sink[i] / SINK;
      mesh.position.set(x + (X(px) - x) * t, BALL - BALL * 2.2 * t, z + (Z(py) - z) * t);
      mesh.visible = t < 1;
      return;
    }
    const dx = x - mesh.position.x, dz = z - mesh.position.z, far = Math.hypot(dx, dz);
    if (sink[i]) { place(i); return; }
    if (!far) return;
    if (far < 1) mesh.rotateOnWorldAxis(axis.set(dz / far, 0, -dx / far), far / BALL); // 멀리 옮겨 놓인 공은 구르지 않는다
    mesh.position.set(x, BALL, z);
  });
}

// ── 겨눔 ──
const guide = new THREE.Group();
scene.add(guide);
function dashed(color) { // 길이 1인 선을 늘여 쓴다. 점선의 간격은 material.scale이 맞춘다
  const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)]);
  const line = new THREE.Line(geometry, new THREE.LineDashedMaterial({ color, dashSize: 0.22, gapSize: 0.14 }));
  line.computeLineDistances();
  guide.add(line);
  return (x, z, angle, length) => {
    line.position.set(x, BALL, z);
    line.rotation.y = -angle;
    line.scale.x = line.material.scale = Math.max(0.001, length);
  };
}
const path = dashed(0xffffff), push = dashed(0xffd76a);
const ring = new THREE.Mesh(new THREE.RingGeometry(0.23, 0.3, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
guide.add(ring);
const cue = new THREE.Group(), stick = new THREE.Group(); // stick의 원점이 큐대 끝, -x가 손잡이 쪽
{
  const maple = new THREE.MeshPhysicalMaterial({ ...wood([232, 200, 148], [196, 152, 98], { size: 128, repeat: [1, 1], seed: 9 }), roughness: 0.35, clearcoat: 0.6 });
  const black = new THREE.MeshPhysicalMaterial({ color: 0x18181c, roughness: 0.3, clearcoat: 0.8 });
  const chalk = new THREE.MeshStandardMaterial({ color: 0x3f7fc4, roughness: 0.9 });
  const part = (front, back, length, at, material) => addMesh(stick, new THREE.CylinderGeometry(front, back, length, 20).rotateZ(-Math.PI / 2), material, -at - length / 2, 0, 0);
  part(0.05, 0.05, 0.1, 0, chalk);
  part(0.05, 0.095, 8.5, 0.1, maple);
  part(0.095, 0.13, 4.5, 8.6, black);
  cue.add(stick);
  cue.position.y = BALL;
  stick.rotation.z = -0.16; // 틀에 걸리지 않게 뒤를 든다
  guide.add(cue);
}

let game = newGame();
let best = readBest(KEY), record = best; // record: 이 판을 시작할 때의 최고 기록
let angle = 0, power = 0.5;
let strike = 0;              // 큐대가 공에 닿기까지 남은 시간. 0이면 겨누는 중
let ended = 0;

const ready = () => !game.moving && !game.over && !strike;
function nudge(code, degrees, amount) {
  if (code === 'ArrowLeft') angle -= degrees * deg;
  if (code === 'ArrowRight') angle += degrees * deg;
  if (code === 'ArrowDown') power = Math.max(0, power - amount);
  if (code === 'ArrowUp') power = Math.min(1, power + amount);
}
const fine = () => menu.keys.has('ShiftLeft') || menu.keys.has('ShiftRight');

const menu = createMenu({
  start() {
    game = newGame();
    record = best = readBest(KEY);
    angle = strike = ended = 0;
    power = 0.5;
    game.balls.forEach((_, i) => place(i));
  },
  pause() {
    best = saveBest(KEY, game.potted);
    return `넣은 공 ${game.potted} · 남은 기회 ${game.chances}`;
  },
  key(code, repeat) {
    if (!ready() || repeat) return;
    if (code === 'Space') strike = STRIKE;
    else nudge(code, fine() ? 0.1 : 0.5, 0.02); // 톡 누르면 조금만
  },
});
game.balls.forEach((_, i) => place(i));

let from = null; // 끌기 시작할 때의 각도
drag(canvas, menu, {
  down() { from = ready() ? angle : null; },
  move(p, start) { if (from !== null && ready()) angle = from + (p.x - start.x) * 0.25 * deg; },
  up() { from = null; },
  cancel() { from = null; },
});

function aim() {
  guide.visible = !game.moving && !game.over;
  if (!guide.visible) return;
  const b = game.balls[0], end = aimLine(game, angle), x = X(b.x), z = Z(b.y);
  path(x, z, angle, Math.hypot(end.x - b.x, end.y - b.y) / 10);
  ring.position.set(X(end.x), 0.02, Z(end.y));
  const target = game.balls[end.ball];
  push(X(target.x), Z(target.y), Math.atan2(end.ny, end.nx), end.ball ? 1.6 : 0);
  cue.position.x = x;
  cue.position.z = z;
  cue.rotation.y = -angle;
  const back = 0.15 + 1.6 * power;
  stick.position.x = -BALL - (strike ? back * strike / STRIKE : back);
}

function draw(dt) {
  roll(dt);
  aim();
  render();
  const lost = game.turn?.scratch && !game.moving ? ' · 흰 공이 빠졌어요' : '', left = Math.max(0, game.chances);
  $('hud').textContent = `넣은 공 ${game.potted} · 기회 ${'●'.repeat(left)}${'○'.repeat(CHANCES - left)} · 최고 ${Math.max(best, game.potted)}${lost}`;
  $('power').textContent = `${Math.round(power * 100)}%`;
}

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000, shortDt = Math.min(dt, 0.05); // 긴 dt는 update가 자른다
  last = now;
  if (menu.playing) {
    if (strike) {
      strike = Math.max(0, strike - shortDt);
      if (!strike) shoot(game, angle, power);
    } else if (ready()) for (const code of menu.keys) nudge(code, (fine() ? 5 : 45) * shortDt, 0.6 * shortDt);
    const moving = game.moving;
    update(game, dt);
    if (moving && !game.moving) best = saveBest(KEY, game.potted);
    if (game.over && (ended += shortDt) > 0.9) {
      menu.end('기회를 다 썼어요', `${game.potted > record ? '새 기록! ' : ''}넣은 공 ${game.potted} · 최고 ${best}`);
    }
  }
  draw(menu.playing ? shortDt : 0);
}
requestAnimationFrame(loop);
