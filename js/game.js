// Aether Drift — Sky-Isle Salvage
// Three.js demo for the Meshy Z-Axis Awards (Gaming track).
// Meshy 6 Lite GLBs (untextured) are loaded from ../models/ when present;
// every asset has a procedural fallback so the demo never breaks.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const RUN_SECONDS = 180;
const CRYSTAL_TOTAL = 12;
const GATE_NEED = 8;

const PALETTE = {
  skyTop: 0x2b1a5e, skyBottom: 0xff9a5c, fog: 0x6b4a8f,
  islandTop: 0x3f9e6e, islandRock: 0x8a6f5a, wood: 0x9a6a3f,
  sail: 0xffe3b3, crystal: 0x54f2ff, sentry: 0x2e2a3a, sentryEye: 0xff7b2e,
  pine: 0x1f7a5c, stone: 0x9b93a8, gate: 0xffd27a,
};

const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(PALETTE.fog, 60, 220);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 600);

// Dusk gradient sky dome
{
  const geo = new THREE.SphereGeometry(400, 16, 12);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(PALETTE.skyTop) }, bottom: { value: new THREE.Color(PALETTE.skyBottom) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(normalize(vP).y * 0.5 + 0.5, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, 0.8)), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  });
  scene.add(new THREE.Mesh(geo, mat));
}

scene.add(new THREE.HemisphereLight(0xcfd8ff, 0x5a3a2e, 0.9));
const sun = new THREE.DirectionalLight(0xffb37a, 2.2);
const SUN_OFFSET = new THREE.Vector3(-28, 34, -20);
sun.position.copy(SUN_OFFSET);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 120;
sun.shadow.camera.left = -32; sun.shadow.camera.right = 32;
sun.shadow.camera.top = 32; sun.shadow.camera.bottom = -32;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.05;
scene.add(sun);
scene.add(sun.target);
// Cool fill from the opposite side (no shadows) to lift shadowed faces.
const fill = new THREE.DirectionalLight(0x7a8cff, 0.35);
fill.position.set(30, 18, 40);
scene.add(fill);

function flat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0.05, ...opts });
}

function shadowify(obj, cast = true, receive = false) {
  obj.traverse((n) => { if (n.isMesh) { n.castShadow = cast; n.receiveShadow = receive; } });
  return obj;
}

// --- Procedural fallback builders (used until Meshy GLBs are dropped in) ---
function fallbackSkiff() {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.6, 6), flat(PALETTE.wood));
  hull.rotation.x = Math.PI / 2; hull.rotation.z = Math.PI; hull.scale.set(1, 0.55, 1);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6), flat(0x6e4a2a));
  mast.position.y = 1.0;
  const sail = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.7, 3), flat(PALETTE.sail));
  sail.position.set(0, 1.15, -0.15); sail.scale.set(0.12, 1, 1);
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6),
    flat(0xffc46b, { emissive: 0xff9a3c, emissiveIntensity: 1.6 }));
  lantern.position.set(0, 0.45, 1.1);
  g.add(hull, mast, sail, lantern);
  return g;
}
function fallbackCrystal() {
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.55),
    flat(PALETTE.crystal, { emissive: 0x18c8e8, emissiveIntensity: 1.4 }));
  m.scale.y = 1.7;
  return m;
}
function fallbackSentry() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 0), flat(PALETTE.sentry, { metalness: 0.5, roughness: 0.4 }));
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8),
    flat(PALETTE.sentryEye, { emissive: 0xff5a00, emissiveIntensity: 2.0 }));
  eye.position.set(0, 0.1, 0.68);
  g.add(body, eye);
  return g;
}
function fallbackPine() {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.9, 6), flat(0x6e4a2a));
  trunk.position.y = 0.45;
  g.add(trunk);
  [1.5, 1.05, 0.6].forEach((r, i) => {
    const c = new THREE.Mesh(new THREE.ConeGeometry(r * 0.55, 1.1, 7), flat(PALETTE.pine));
    c.position.y = 1.1 + i * 0.62;
    g.add(c);
  });
  return g;
}
function fallbackPillar() {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 2.4, 7), flat(PALETTE.stone));
  m.position.y = 1.2; m.rotation.z = 0.08;
  return m;
}
function fallbackGate() {
  const m = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.4, 8, 18),
    flat(PALETTE.stone, { emissive: 0xffb84d, emissiveIntensity: 0.35 }));
  return m;
}

// Try to load a Meshy GLB; fall back silently to procedural geometry.
// Meshy exports are normalised to ~2 units with the origin at the centre,
// while the fallbacks are sized/anchored for the world layout — so each GLB
// is re-centred and scaled to its fallback's target size on load. Ground
// assets (pine, pillar) are lifted so their base sits at y=0; flying assets
// stay centred. For the skiff, the long horizontal axis is aligned with Z
// (the movement axis); bow direction (+Z vs -Z) still needs a visual check.
const loader = new GLTFLoader();
function loadModel(url, fallback, tint, { target = 2, ground = false, alignLongAxisZ = false, matOpts = {} } = {}) {
  return new Promise((resolve) => {
    loader.load(url, (gltf) => {
      const obj = gltf.scene;
      obj.traverse((n) => {
        if (n.isMesh) {
          n.material = flat(tint ?? 0xffffff, matOpts);
          n.geometry.computeVertexNormals();
          n.castShadow = true;
        }
      });
      const box = new THREE.Box3().setFromObject(obj);
      const size = box.getSize(new THREE.Vector3());
      const centre = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const s = target / maxDim;
      obj.scale.setScalar(s);
      obj.position.set(-centre.x * s, ground ? -box.min.y * s : -centre.y * s, -centre.z * s);
      const wrap = new THREE.Group();
      wrap.add(obj);
      if (alignLongAxisZ && size.x > size.z) wrap.rotation.y = Math.PI / 2;
      resolve(wrap);
    }, undefined, () => resolve(shadowify(fallback())));
  });
}

// --- World layout -----------------------------------------------------------
const ISLANDS = [
  { x: 0, z: 0, r: 9 }, { x: -14, z: -26, r: 7 }, { x: 12, z: -48, r: 8 },
  { x: -6, z: -74, r: 7 }, { x: 16, z: -100, r: 9 }, { x: 0, z: -128, r: 8 },
  { x: -18, z: -152, r: 7 }, { x: 4, z: -178, r: 10 },
];
const GATE_POS = new THREE.Vector3(4, 4, -188);

function buildIsland({ x, z, r }) {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.82, 1.4, 9), flat(PALETTE.islandTop));
  top.position.y = -0.7;
  const rock = new THREE.Mesh(new THREE.ConeGeometry(r * 0.8, r * 1.5, 8), flat(PALETTE.islandRock));
  rock.rotation.x = Math.PI; rock.position.y = -1.4 - r * 0.7;
  g.add(top, rock);
  shadowify(g, true, true);
  g.position.set(x, 0, z);
  scene.add(g);
  return g;
}
ISLANDS.forEach(buildIsland);

// Particle motes drifting in the dusk air
{
  const n = 260, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 120;
    pos[i * 3 + 1] = Math.random() * 18 - 2;
    pos[i * 3 + 2] = -Math.random() * 200 + 10;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffe0b3, size: 0.35, transparent: true, opacity: 0.8 })));
}

// --- Feedback: pooled particle bursts + trauma shake + edge flash -----------
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const MAX_PARTICLES = 240;
const pGeo = new THREE.BufferGeometry();
const pPos = new Float32Array(MAX_PARTICLES * 3);
const pCol = new Float32Array(MAX_PARTICLES * 3);
const pVel = new Float32Array(MAX_PARTICLES * 3);
const pBaseCol = new Float32Array(MAX_PARTICLES * 3);
const pLife = new Float32Array(MAX_PARTICLES); // remaining life, 0 = dead
const pMaxLife = new Float32Array(MAX_PARTICLES);
for (let i = 0; i < MAX_PARTICLES; i++) pPos[i * 3 + 1] = -999;
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
const burstPoints = new THREE.Points(pGeo, new THREE.PointsMaterial({
  size: 0.32, vertexColors: true, transparent: true, depthWrite: false,
  blending: THREE.AdditiveBlending, sizeAttenuation: true,
}));
burstPoints.frustumCulled = false;
scene.add(burstPoints);
let pCursor = 0;
const _c = new THREE.Color();
function spawnBurst(pos, colorHex, count, speed, life) {
  _c.setHex(colorHex);
  for (let n = 0; n < count; n++) {
    const i = pCursor; pCursor = (pCursor + 1) % MAX_PARTICLES;
    pPos[i * 3] = pos.x; pPos[i * 3 + 1] = pos.y; pPos[i * 3 + 2] = pos.z;
    const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
    const sp = speed * (0.35 + Math.random() * 0.85);
    pVel[i * 3] = Math.sin(ph) * Math.cos(th) * sp;
    pVel[i * 3 + 1] = Math.cos(ph) * sp * 0.7 + speed * 0.25;
    pVel[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * sp;
    pLife[i] = pMaxLife[i] = life * (0.6 + Math.random() * 0.7);
    pBaseCol[i * 3] = _c.r; pBaseCol[i * 3 + 1] = _c.g; pBaseCol[i * 3 + 2] = _c.b;
  }
}
function updateBursts(dt) {
  for (let i = 0; i < MAX_PARTICLES; i++) {
    if (pLife[i] <= 0) continue;
    pLife[i] -= dt;
    if (pLife[i] <= 0) { pPos[i * 3 + 1] = -999; pCol[i * 3] = pCol[i * 3 + 1] = pCol[i * 3 + 2] = 0; continue; }
    pVel[i * 3 + 1] -= 2.2 * dt; // gentle gravity
    pPos[i * 3] += pVel[i * 3] * dt; pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt; pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
    const f = pLife[i] / pMaxLife[i]; // additive blending: fading to black = fading out
    pCol[i * 3] = pBaseCol[i * 3] * f; pCol[i * 3 + 1] = pBaseCol[i * 3 + 1] * f; pCol[i * 3 + 2] = pBaseCol[i * 3 + 2] * f;
  }
  pGeo.attributes.position.needsUpdate = true;
  pGeo.attributes.color.needsUpdate = true;
}

// Trauma-based camera shake (game-feel): shake = trauma^2, summed sines,
// decays in real time; written as an additive camera offset in the loop.
let trauma = 0;
function addTrauma(amount) { if (!REDUCED_MOTION) trauma = Math.min(1, trauma + amount); }

// Red/gold edge flash overlay (single fade, no strobing)
const FLASH_RED = 'radial-gradient(ellipse at center, rgba(255,30,10,0) 52%, rgba(255,30,10,0.55) 100%)';
const FLASH_GOLD = 'radial-gradient(ellipse at center, rgba(255,200,80,0) 50%, rgba(255,200,80,0.5) 100%)';
const flashEl = document.getElementById('hitflash');
let flash = 0;
function edgeFlash(css, strength) {
  if (REDUCED_MOTION || !flashEl) return;
  flashEl.style.background = css;
  flash = strength;
}

// --- Game state -------------------------------------------------------------
const state = {
  running: false, score: 0, crystals: 0, shields: 3,
  timeLeft: RUN_SECONDS, dashCooldown: 0, invulnerable: 0,
  best: Number(localStorage.getItem('aether-drift-best') || 0),
};
const skiff = new THREE.Group();
skiff.rotation.order = 'YXZ'; // yaw, then pitch, then roll (banking around local forward)
skiff.position.set(0, 2.2, 4);
scene.add(skiff);

const crystalMeshes = [];
const sentries = [];
let gateMesh = null;

const CRYSTAL_SPOTS = [
  [-10, -20], [8, -34], [14, -46], [-4, -60], [-8, -72], [18, -92],
  [10, -108], [-2, -122], [2, -140], [-16, -150], [8, -166], [4, -180],
];
const SENTRY_LOOPS = [
  { cx: 2, cz: -38, r: 10, speed: 0.5 }, { cx: 6, cz: -86, r: 12, speed: 0.42 },
  { cx: -4, cz: -136, r: 10, speed: 0.55 }, { cx: 4, cz: -168, r: 9, speed: 0.48 },
];

async function buildAssets() {
  const [skiffModel, crystalProto, sentryProto, pineProto, pillarProto, gateModel] = await Promise.all([
    loadModel('models/skiff.glb', fallbackSkiff, PALETTE.wood, { target: 2.6, alignLongAxisZ: true }),
    loadModel('models/crystal.glb', fallbackCrystal, PALETTE.crystal, { target: 1.9, matOpts: { emissive: 0x18c8e8, emissiveIntensity: 1.4 } }),
    loadModel('models/sentry.glb', fallbackSentry, PALETTE.sentry, { target: 1.6, matOpts: { metalness: 0.5, roughness: 0.4 } }),
    loadModel('models/pine.glb', fallbackPine, PALETTE.pine, { target: 2.9, ground: true }),
    loadModel('models/pillar.glb', fallbackPillar, PALETTE.stone, { target: 2.4, ground: true }),
    loadModel('models/gate.glb', fallbackGate, PALETTE.stone, { target: 7.2, matOpts: { emissive: 0xffb84d, emissiveIntensity: 0.35 } }),
  ]);
  skiff.add(skiffModel);
  CRYSTAL_SPOTS.forEach(([x, z], i) => {
    const c = crystalProto.clone();
    c.position.set(x, 2.4 + (i % 3) * 0.5, z);
    c.userData.taken = false;
    scene.add(c); crystalMeshes.push(c);
  });
  SENTRY_LOOPS.forEach((loop) => {
    const s = sentryProto.clone();
    s.userData = { ...loop, phase: Math.random() * Math.PI * 2 };
    scene.add(s); sentries.push(s);
  });
  ISLANDS.forEach(({ x, z, r }, i) => {
    for (let k = 0; k < 3; k++) {
      const p = pineProto.clone();
      const a = (i * 3 + k) * 2.1;
      p.position.set(x + Math.cos(a) * r * 0.55, 0, z + Math.sin(a) * r * 0.55);
      p.scale.setScalar(0.8 + ((i + k) % 3) * 0.25);
      scene.add(p);
    }
    if (i % 2 === 0) {
      const pil = pillarProto.clone();
      pil.position.set(x - r * 0.4, 0, z + r * 0.3);
      scene.add(pil);
    }
  });
  gateMesh = gateModel;
  gateMesh.position.copy(GATE_POS);
  scene.add(gateMesh);
}

// --- Input ------------------------------------------------------------------
const keys = {};
window.addEventListener('keydown', (e) => { keys[e.code] = true; if (e.code === 'Space') e.preventDefault(); });
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; joyVec.x = 0; joyVec.y = 0; touchDash = false; });

const joyVec = { x: 0, y: 0 };
let touchDash = false;
if ('ontouchstart' in window) {
  document.body.classList.add('touch');
  const joy = document.getElementById('joy'), knob = document.getElementById('joyKnob');
  const setKnob = (dx, dy) => { knob.style.left = `${31 + dx * 30}px`; knob.style.top = `${31 + dy * 30}px`; };
  joy.addEventListener('touchmove', (e) => {
    const r = joy.getBoundingClientRect(), t = e.touches[0];
    let dx = (t.clientX - r.left - 55) / 40, dy = (t.clientY - r.top - 55) / 40;
    const len = Math.hypot(dx, dy); if (len > 1) { dx /= len; dy /= len; }
    joyVec.x = dx; joyVec.y = dy; setKnob(dx, dy); e.preventDefault();
  }, { passive: false });
  joy.addEventListener('touchend', () => { joyVec.x = 0; joyVec.y = 0; setKnob(0, 0); });
  const db = document.getElementById('dashBtn');
  db.addEventListener('touchstart', (e) => { touchDash = true; e.preventDefault(); }, { passive: false });
  db.addEventListener('touchend', () => { touchDash = false; });
}

// --- HUD / flow -------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const hudCache = { score: -1, crystals: -1, time: -1, shields: -1 };
function updateHud() {
  // Only touch the DOM when a displayed value actually changed.
  if (hudCache.score !== state.score) { hudCache.score = state.score; $('score').textContent = state.score; }
  if (hudCache.crystals !== state.crystals) { hudCache.crystals = state.crystals; $('crystals').textContent = `${state.crystals} / ${CRYSTAL_TOTAL}`; }
  const tLeft = Math.max(0, Math.ceil(state.timeLeft));
  if (hudCache.time !== tLeft) { hudCache.time = tLeft; $('time').textContent = tLeft; }
  if (hudCache.shields !== state.shields) {
    hudCache.shields = state.shields;
    $('shields').textContent = '◆'.repeat(Math.max(0, state.shields)) + '◇'.repeat(3 - Math.max(0, state.shields));
  }
}
function pulseHud(id) {
  if (REDUCED_MOTION) return;
  const el = $(id); if (!el) return;
  el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse');
}
function endRun(won) {
  state.running = false;
  if (won) state.score += Math.ceil(state.timeLeft) * 10;
  state.best = Math.max(state.best, state.score);
  localStorage.setItem('aether-drift-best', String(state.best));
  const msg = $('msg');
  msg.innerHTML = `<h1>${won ? 'RUN COMPLETE' : 'RUN OVER'}</h1>
    <p>Score <b>${state.score}</b> · Crystals ${state.crystals}/${CRYSTAL_TOTAL} · Best ${state.best}</p>
    <button id="againBtn">Play again</button>`;
  msg.classList.remove('hidden');
  $('againBtn').addEventListener('click', startRun);
}
function startRun() {
  state.running = true; state.score = 0; state.crystals = 0; state.shields = 3;
  state.timeLeft = RUN_SECONDS; state.dashCooldown = 0; state.invulnerable = 0;
  skiff.position.set(0, 2.2, 4); skiff.rotation.set(0, Math.PI, 0);
  velocity.set(0, 0, 0); turnSmooth = 0;
  trauma = 0; flash = 0; if (flashEl) flashEl.style.opacity = '0';
  snapCamera(); // hard-cut the follow so a restart never slingshots the camera
  crystalMeshes.forEach((c) => { c.visible = true; c.userData.taken = false; });
  $('msg').classList.add('hidden');
  updateHud();
}
$('startBtn').addEventListener('click', startRun);

// --- Main loop --------------------------------------------------------------
const velocity = new THREE.Vector3();
const clock = new THREE.Clock();
const tmpV = new THREE.Vector3();
let turnSmooth = 0;

// Chase-camera scratch state (allocated once, reused every frame)
const UP = new THREE.Vector3(0, 1, 0);
const focusPoint = new THREE.Vector3();
const camDesired = new THREE.Vector3();
const lookTarget = new THREE.Vector3(0, 3.4, 4);
const shakeOffset = new THREE.Vector3();
let shakeT = 0;
function snapCamera() {
  focusPoint.copy(skiff.position);
  camDesired.set(0, 5.5, 10).applyAxisAngle(UP, skiff.rotation.y).add(focusPoint);
  camera.position.copy(camDesired);
  lookTarget.set(focusPoint.x, focusPoint.y + 1.2, focusPoint.z);
  camera.lookAt(lookTarget);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  // Sentry patrols always animate (title screen backdrop too)
  sentries.forEach((s) => {
    const { cx, cz, r, speed, phase } = s.userData;
    const a = t * speed + phase;
    s.position.set(cx + Math.cos(a) * r, 2.6 + Math.sin(t * 1.3 + phase) * 0.4, cz + Math.sin(a) * r);
    s.rotation.y = -a;
  });
  crystalMeshes.forEach((c, i) => { c.rotation.y += dt * 1.6; c.position.y += Math.sin(t * 2 + i) * dt * 0.35; });
  if (gateMesh) gateMesh.rotation.z += dt * 0.25;
  updateBursts(dt);
  if (flash > 0 && flashEl) { flash = Math.max(0, flash - dt * 1.8); flashEl.style.opacity = flash.toFixed(3); }

  if (state.running) {
    state.timeLeft -= dt;
    state.dashCooldown = Math.max(0, state.dashCooldown - dt);
    state.invulnerable = Math.max(0, state.invulnerable - dt);

    const fwd = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joyVec.y;
    const turn = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0) - joyVec.x;
    // Smooth the steering input, then bank into the turn. Exponential damping
    // (1 - exp(-rate*dt)) gives the same feel at any frame rate.
    turnSmooth += (turn - turnSmooth) * (1 - Math.exp(-8 * dt));
    skiff.rotation.y += turnSmooth * dt * 1.7;
    skiff.rotation.z += (-turnSmooth * 0.45 - skiff.rotation.z) * (1 - Math.exp(-6 * dt));

    const dashing = (keys.Space || touchDash) && state.dashCooldown === 0;
    const speed = dashing ? 26 : 13;
    if (dashing) state.dashCooldown = 1.6;
    tmpV.set(Math.sin(skiff.rotation.y), 0, Math.cos(skiff.rotation.y)).multiplyScalar(fwd * speed);
    velocity.lerp(tmpV, 1 - Math.exp(-4 * dt));
    skiff.position.addScaledVector(velocity, dt);
    skiff.position.y = 2.2 + Math.sin(t * 1.8) * 0.18;
    skiff.position.x = THREE.MathUtils.clamp(skiff.position.x, -42, 42);
    skiff.position.z = THREE.MathUtils.clamp(skiff.position.z, -196, 12);

    // Crystal pickup
    crystalMeshes.forEach((c) => {
      if (!c.userData.taken && c.position.distanceTo(skiff.position) < 2.2) {
        c.userData.taken = true; c.visible = false;
        state.crystals++; state.score += 100; updateHud();
        spawnBurst(c.position, PALETTE.crystal, 10, 3.2, 0.5); // small tier: sparkle + HUD pulse
        pulseHud('crystals');
      }
    });
    // Sentry hit
    if (state.invulnerable === 0) {
      for (const s of sentries) {
        if (s.position.distanceTo(skiff.position) < 2.0) {
          state.shields--; state.invulnerable = 1.5;
          velocity.add(tmpV.copy(skiff.position).sub(s.position).setY(0).normalize().multiplyScalar(16));
          updateHud();
          addTrauma(0.45); edgeFlash(FLASH_RED, 0.85); // medium tier: shake + red edge flash
          spawnBurst(skiff.position, PALETTE.sentryEye, 8, 3.5, 0.45);
          pulseHud('shields');
          if (state.shields <= 0) { endRun(false); break; }
        }
      }
    }
    // Finish gate
    if (state.running && skiff.position.distanceTo(GATE_POS) < 4.2) {
      spawnBurst(GATE_POS, PALETTE.gate, 42, 6.5, 0.9); // large tier: gold burst + flash
      addTrauma(0.22); edgeFlash(FLASH_GOLD, 0.8);
      endRun(state.crystals >= GATE_NEED);
    } else if (state.running && state.timeLeft <= 0) {
      endRun(false);
    }
    if (state.running) updateHud();
  }

  // Chase camera (also idles on the title screen). Runs after the player has
  // moved this frame. Exponential damping keeps the feel identical at any
  // frame rate; the focus leads the skiff by a clamped slice of its velocity.
  focusPoint.copy(skiff.position).addScaledVector(velocity, 0.4);
  tmpV.copy(focusPoint).sub(skiff.position);
  if (tmpV.lengthSq() > 36) tmpV.setLength(6);
  focusPoint.copy(skiff.position).add(tmpV);
  camDesired.set(0, 5.5, 10).applyAxisAngle(UP, skiff.rotation.y).add(focusPoint);
  camera.position.lerp(camDesired, 1 - Math.exp(-4.5 * dt));
  lookTarget.lerp(tmpV.copy(focusPoint).setY(focusPoint.y + 1.2), 1 - Math.exp(-7 * dt));
  camera.lookAt(lookTarget);

  // Trauma shake rides on top of the follow as a temporary offset (visual
  // only): added for the render, removed again so the follow state stays clean.
  shakeOffset.set(0, 0, 0);
  if (trauma > 0) {
    trauma = Math.max(0, trauma - dt * 1.4);
    const sh = trauma * trauma;
    shakeT += dt * 30;
    shakeOffset.set(Math.sin(shakeT * 1.7) * 0.55 * sh, Math.sin(shakeT * 2.3) * 0.4 * sh, 0);
    camera.rotateZ(Math.sin(shakeT * 1.1) * 0.06 * sh);
  }
  camera.position.add(shakeOffset);

  // Keep the shadow frustum centred on the action instead of the whole level.
  sun.position.copy(skiff.position).add(SUN_OFFSET);
  sun.target.position.copy(skiff.position);
  sun.target.updateMatrixWorld();

  renderer.render(scene, camera);
  camera.position.sub(shakeOffset);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
});

snapCamera();
buildAssets().then(() => { updateHud(); animate(); });
