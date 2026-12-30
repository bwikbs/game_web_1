import * as THREE from 'three';
import { newGame, update, score, follow, clamp, viewFov, cellX, cellY, LANE, DEPTH, ROWS, CAMERA_Z, SPEED_MIN, SPEED_MAX, speed } from './game.js';
import { readBest, saveBest } from './best.js';
import { rockTextures, nebulaTexture, planetTexture, glowTexture, reflectionTexture, PLANET_EDGE } from './textures.js';
import { rockGeometries, createShip } from './models.js';
import { createEffects } from './effects.js';
import { isMuted, toggleMute, startSound, stopSound, flySound, starSound, crashSound } from './audio.js';

const $ = (id) => document.getElementById(id);
const hud = $('hud'), overlay = $('overlay'), startButton = $('start'), pauseButton = $('pause'), muteButton = $('mute');

// 무거운 준비는 "불러오는 중…"이 그려진 다음에 시작한다. 숨은 탭에는 프레임이 오지 않으므로 1초까지만 기다린다
await new Promise((done) => {
  requestAnimationFrame(() => setTimeout(done));
  setTimeout(done, 1000);
});

// ── 렌더러 / 씬 ──────────────────────────────────────────
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (e) {
  $('message').textContent = '이 브라우저에서는 WebGL을 쓸 수 없어 게임을 실행할 수 없습니다.';
  throw e; // 아래를 실행하지 않는다
}
renderer.toneMapping = THREE.ACESFilmicToneMapping; // 강한 햇빛이 하얗게 뭉개지지 않게
const canvas = renderer.domElement;
document.body.prepend(canvas);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
scene.fog = new THREE.Fog(0x000000, 45, 150); // 새 줄이 나타나는 거리(166)보다 가깝게 끝난다
// 충돌 판정이 끝나는 z = DEPTH에서 소행성 앞면이 near에 닿는다. draw가 그때 줄을 숨겨 잘린 속이 보이지 않는다
const camera = new THREE.PerspectiveCamera(60, 1, 8.5, 600);
// 해는 화면 밖 왼쪽 위 뒤편. 앞쪽 하늘에 두면 보이는 면이 모두 그늘이 된다
const sun = new THREE.DirectionalLight(0xfff1e0, 6);
sun.position.set(-7, 5, 5);
scene.add(sun, new THREE.HemisphereLight(0x8fa8d8, 0x2a2430, 0.55));

function add(parent, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

// ── 배 ───────────────────────────────────────────────────
const glow = glowTexture(64), envMap = reflectionTexture();
const { ship, flame } = createShip(glow, envMap);
scene.add(ship);
const effects = createEffects(ship, glow);
scene.add(effects.explosion, effects.twinkle);

// 다음 줄에서 배가 지나갈 자리를 보여 주는 조준 고리 (거리감이 없으면 어느 칸인지 알기 어렵다)
const aim = add(scene, new THREE.TorusGeometry(0.8, 0.06, 6, 40), new THREE.MeshBasicMaterial({ color: 0x7dffb0, fog: false, toneMapped: false }));

// ── 장애물 줄: 한 번만 만들고 위치와 표시 여부만 바꾼다 ──
const rocks = rockGeometries();
const rockMaterial = new THREE.MeshLambertMaterial({ ...rockTextures(256), color: 0xc2b9ae, vertexColors: true });
const frame = new THREE.EdgesGeometry(new THREE.PlaneGeometry(LANE * 3, LANE * 3));
const frameMaterial = new THREE.LineBasicMaterial({ color: 0x34528f, toneMapped: false });
const starShape = new THREE.Shape(Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 ? 0.55 : 1.2, a = i * Math.PI / 5;
  return new THREE.Vector2(Math.sin(a) * r, Math.cos(a) * r);
}));
const starGeometry = new THREE.ExtrudeGeometry(starShape, { depth: 0.2, bevelThickness: 0.12, bevelSize: 0.12, bevelOffset: -0.12, bevelSegments: 2 }).center();
const starMaterial = new THREE.MeshStandardMaterial({ color: 0xffc040, emissive: 0xc87c00, envMap, envMapIntensity: 3, metalness: 0.9, roughness: 0.3 });
const starGlow = new THREE.SpriteMaterial({ map: glow, color: 0x9a6414, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });

const rows = Array.from({ length: ROWS }, (_, n) => {
  const group = new THREE.Group();
  group.add(new THREE.LineSegments(frame, frameMaterial));
  const blocks = Array.from({ length: 9 }, (_, i) => {
    const mesh = add(group, rocks[(i + n) % 4], rockMaterial, cellX(i), cellY(i));
    // 90° 단위로만 돌린다. 그 밖의 각도면 모서리가 이웃 칸으로 나간다
    mesh.rotation.set(Math.PI * ((i + n) >> 2 & 1), 0, Math.PI / 2 * ((i * 3 + n) % 4));
    return mesh;
  });
  const star = add(group, starGeometry, starMaterial);
  star.add(new THREE.Sprite(starGlow));
  star.children[0].scale.setScalar(3.6);
  scene.add(group);
  return { group, blocks, star };
});

// ── 배경: 성운, 별, 행성 (카메라가 늘 -z를 보므로 앞쪽에 판으로 세운다) ──
const SKY = 550;
const sky = add(scene, new THREE.PlaneGeometry(1600, 1300), new THREE.MeshBasicMaterial({ map: nebulaTexture(256), fog: false, toneMapped: false, depthWrite: false, dithering: true }), 0, 0, -SKY);
sky.renderOrder = -1;
const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
// [개수, 크기(px)]
const starfield = [[3000, 2.5], [60, 11]].map(([count, size]) => {
  const points = [], colors = [], color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    points.push((Math.random() - 0.5) * 1600, (Math.random() - 0.5) * 1300, -SKY);
    const heat = Math.random(); // 붉은 별, 흰 별, 푸른 별
    color.setHSL(heat < 0.35 ? 0.07 : 0.6, heat < 0.35 ? 0.7 : 0.8 * heat, 0.8).multiplyScalar(0.12 + 0.88 * Math.random() ** 5);
    colors.push(color.r, color.g, color.b);
  }
  const geometry = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    .setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const stars = new THREE.Points(geometry, new THREE.PointsMaterial({ ...additive, size, map: glow, sizeAttenuation: false, vertexColors: true, fog: false, toneMapped: false }));
  stars.renderOrder = -2;
  return stars;
});
scene.add(...starfield);
const planet = add(scene, new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({
  map: planetTexture(512), fog: false, toneMapped: false, transparent: true, depthWrite: false,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, // 알파 0인 대기는 더해진다
}), -235, 205, -SKY);
planet.scale.setScalar(170 * PLANET_EDGE);
planet.renderOrder = -1;

// ── 이어 붙여 되풀이하는 먼지 두 묶음. 앞뒤로 긴 선이라 가까울수록 늘어져 보인다 ──
const DUST = 160;
const dustGeometry = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 130 }, () => {
  const a = Math.random() * Math.PI * 2, r = 9 + Math.random() * 40; // 이동 범위 밖에만 둔다
  const p = new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, -Math.random() * DUST);
  return [p, p.clone().setZ(p.z + 1.6)];
}).flat());
const dustMaterial = new THREE.LineBasicMaterial({ ...additive, color: 0x7f92ad });
const dust = [0, 1].map(() => new THREE.LineSegments(dustGeometry, dustMaterial));
scene.add(...dust);

const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
let quality = 1; // 느린 기기에서 내려간다
let unitsPerPixel; // 끈 픽셀을 배가 움직일 거리로
function resize() {
  const { innerWidth: w, innerHeight: h } = window;
  if (!w || !h) return; // 0으로 나누면 끌기 목표가 NaN이 된다
  camera.aspect = w / h;
  camera.fov = viewFov(camera.aspect);
  camera.updateProjectionMatrix();
  for (const o of [sky, ...starfield]) o.scale.x = Math.max(1, camera.aspect * 9 / 16); // 16:9보다 넓으면 하늘도 넓힌다
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2, Math.sqrt(2.5e6 / (w * h))) * quality); // 4K에서도 250만 픽셀까지만
  renderer.setSize(w, h);
  unitsPerPixel = 1.5 * 2 * CAMERA_Z * Math.tan(camera.fov * Math.PI / 360) / h; // 1.5: 짧게 끌어도 끝까지 가게
}
window.addEventListener('resize', resize);
resize();
renderer.compile(scene, camera); // 숨어 있는 효과의 셰이더도 미리 만들어 부딪히는 순간 멈칫하지 않게

const pace = () => (speed(game) - SPEED_MIN) / (SPEED_MAX - SPEED_MIN); // 처음 속도 0, 최고 속도 1

function draw() {
  const still = calm.matches;
  ship.position.set(game.x, game.y, 0);
  ship.rotation.set(still ? 0 : game.vy * 0.015, 0, still ? 0 : -game.vx * 0.025);
  const fast = pace();
  flame.scale.z = still ? 1 : (0.75 + 0.3 * fast) * (1 + 0.12 * Math.sin(game.time * 47)); // 빨라질수록 길어진다
  // 배보다 조금 덜 따라가야 움직임이 느껴지고, 위에서 봐야 배가 앞을 가리지 않는다
  camera.position.set(game.x * 0.7, game.y * 0.7 + 2.5, CAMERA_Z);
  const boom = game.over && !still ? sinceCrash : -1;
  // 더 빠르거나 세면 바위 무늬가 1초에 3번 넘게 깜박이는 곳이 많아진다 (광과민)
  const shake = boom < 0 ? 0 : 0.2 * Math.max(0, 1 - boom / 0.5) ** 2;
  camera.position.x += shake * Math.sin(boom * 25);
  camera.position.y += shake * Math.sin(boom * 20 + 1);
  ship.visible = boom < 0;
  effects.explode(boom);
  effects.explosion.position.copy(ship.position);
  effects.explosion.rotation.copy(ship.rotation);
  effects.sparkle(still ? Infinity : sinceStar);
  effects.twinkle.position.copy(ship.position);
  game.rows.forEach((row, i) => {
    const { group, blocks, star } = rows[i];
    group.position.z = row.z;
    group.visible = row.z < DEPTH;
    blocks.forEach((mesh, cell) => { mesh.visible = row.blocks.includes(cell); });
    star.visible = row.star >= 0;
    star.position.set(cellX(row.star), cellY(row.star), 0);
    star.rotation.y = still ? 0 : Math.sin(game.time * 3) * 0.9; // 한 바퀴 돌면 옆으로 섰을 때 막대처럼 보인다
  });
  const next = Math.max(...game.rows.map((row) => row.z).filter((z) => z < -DEPTH));
  aim.position.set(game.x, game.y, next + 1.7);
  dustMaterial.opacity = 0.45 + 0.55 * fast;
  dust.forEach((points, i) => { points.position.z = (still ? 0 : game.distance % DUST) - DUST * i; });
  hud.textContent = `점수 ${score(game)} · 별 ${game.stars} · 최고 ${Math.max(best, score(game))}${isMuted() ? ' · 소리 끔' : ''}`;
  renderer.render(scene, camera);
}

// ── 진행 ─────────────────────────────────────────────────
let game = newGame();
let best = readBest();
let record = best; // 이 판을 시작할 때의 최고 점수. 일시정지에서 best가 올라도 그대로다
let playing = false;
let sinceCrash = Infinity, sinceStar = Infinity; // 효과가 시작된 뒤 흐른 시간(초)
let unseen = false; // 부딪힌 뒤 메뉴가 아직 나타나지 않았다
const keys = new Set();
let drag = null; // { id, px, py, x, y }: 손가락과, 배가 따라갈 자리

function openMenu(title, message, label, late = false) {
  playing = false;
  keys.clear(); // 창을 바꾸면 keyup이 오지 않는다
  drag = null;
  unseen = late;
  overlay.className = late ? 'late' : '';
  overlay.hidden = false;
  pauseButton.hidden = true;
  $('title').textContent = title;
  $('message').textContent = message;
  startButton.textContent = label;
  startButton.hidden = false;
  startButton.focus(); // Enter와 Space로 바로 시작
}

function start() {
  if (game.over) {
    game = newGame();
    sinceStar = Infinity;
  }
  best = Math.max(best, readBest()); // 다른 탭의 기록
  if (game.time === 0) record = best;
  playing = true;
  startSound();
  overlay.hidden = true;
  pauseButton.hidden = false;
}

function keepBest() {
  best = saveBest(Math.max(best, score(game))); // 앞서 저장에 실패한 기록도 다시 시도한다
}

function pause() {
  stopSound(); // 부딪힌 뒤의 폭발 소리도 창을 떠나면 멈춘다
  if (!playing) return;
  keepBest(); // 멈춘 채 목록으로 나가도 기록이 남는다
  openMenu('일시정지', `점수 ${score(game)}`, '계속하기');
}

startButton.addEventListener('click', start);
// 부딪히기 전이나 직후(0.3초)에 시작된 누름은 배를 몰던 손이므로 무시한다.
// 그 뒤 메뉴가 나타나기 전에는 어디를 눌러도 다시 시작한다. 보이지 않는 목록 링크로 나가지 않게 먼저 가로챈다
const REFLEX = 0.3;
let press = {}; // 마지막 누름이 시작된 때
window.addEventListener('pointerdown', () => { press = { reflex: playing || sinceCrash < REFLEX, unseen }; }, true);
overlay.addEventListener('click', (e) => {
  if (!game.over) return;
  const pointer = e.detail > 0; // 키보드로 누른 버튼은 0
  const ignore = pointer && (press.reflex || sinceCrash < REFLEX);
  if (!ignore && !unseen && !(pointer && press.unseen)) return;
  e.preventDefault();
  e.stopPropagation();
  if (ignore) startButton.focus(); // 빈 곳을 누르면 초점이 풀려 Enter가 듣지 않는다
  else start();
}, true);
overlay.addEventListener('animationstart', () => { unseen = false; });

function showMute() { muteButton.textContent = isMuted() ? '소리: 꺼짐' : '소리: 켜짐'; }
muteButton.addEventListener('click', () => { toggleMute(); showMute(); });
showMute();
muteButton.hidden = false;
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
  if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault(); // 부딪힐 때 누르고 있던 키로 다시 시작되지 않게
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (e.repeat) return;
    if (playing) pause();
    else if (game.time > 0 && !game.over) start();
  } else if (e.code === 'KeyM' && !e.repeat) {
    toggleMute();
    showMute();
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

// 60프레임의 중앙값이 22ms를 넘으면 해상도를 두 번까지 낮춘다. 그래도 빨라지지 않으면
// 30Hz 화면처럼 해상도 탓이 아니므로 되돌린다. 오르내리지 않게 판단은 거기서 끝낸다
let samples = [], slowest = 0, settled = false;
function watchSpeed(dt) {
  if (settled || samples.push(dt) < 60) return;
  const typical = samples.sort((a, b) => a - b)[30]; // 평균과 달리 가끔 멈칫한 프레임에 휘둘리지 않는다
  samples = [];
  if (quality < 0.6) {
    settled = true;
    if (typical > slowest * 0.9) {
      quality = 1;
      resize();
    }
  } else if (typical > 0.022) {
    slowest = Math.max(slowest, typical);
    quality *= 0.75;
    resize();
  }
}

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000; // 긴 dt는 update가 자른다
  last = now;
  if (playing) {
    watchSpeed(dt);
    const { stars } = game;
    update(game, dt, readInput());
    sinceStar += dt;
    if (game.stars > stars) {
      sinceStar = 0;
      starSound();
    }
    flySound(pace(), Math.min(1, Math.hypot(game.vx, game.vy) / 20));
    if (game.over) {
      sinceCrash = 0;
      crashSound();
      keepBest();
      openMenu('부딪혔어요', `${score(game) > record && score(game) === best ? '새 기록! ' : ''}점수 ${score(game)} · 별 ${game.stars}개 · 최고 ${best}`, '다시 시작', !calm.matches);
    }
  } else if (game.over) {
    const before = sinceCrash;
    sinceCrash += Math.min(dt, 0.1);
    sinceStar += dt;
    if (before < 2 && sinceCrash >= 2) stopSound(); // 폭발이 다 울렸다
  }
  draw();
}
openMenu('스타 대시', '소행성을 피해 빈칸으로 날며 별을 모으세요.', '시작');
requestAnimationFrame(loop);
