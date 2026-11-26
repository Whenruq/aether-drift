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
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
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
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(normalize(vP).y * 0.5 + 0.5, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, 0.8)), 1.0); }',
  });
  scene.add(new THREE.Mesh(geo, mat));
}

scene.add(new THREE.HemisphereLight(0xcfd8ff, 0x5a3a2e, 0.9));
const sun = new THREE.DirectionalLight(0xffb37a, 1.6);
sun.position.set(-40, 30, -60);
scene.add(sun);

function flat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0.05, ...opts });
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
    }, undefined, () => resolve(fallback()));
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

// --- Game state -------------------------------------------------------------
const state = {
  running: false, score: 0, crystals: 0, shields: 3,
  timeLeft: RUN_SECONDS, dashCooldown: 0, invulnerable: 0,
  best: Number(localStorage.getItem('aether-drift-best') || 0),
};
const skiff = new THREE.Group();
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
function updateHud() {
  $('score').textContent = state.score;
  $('crystals').textContent = `${state.crystals} / ${CRYSTAL_TOTAL}`;
  $('time').textContent = Math.max(0, Math.ceil(state.timeLeft));
  $('shields').textContent = '◆'.repeat(Math.max(0, state.shields)) + '◇'.repeat(3 - Math.max(0, state.shields));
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
  velocity.set(0, 0, 0);
  crystalMeshes.forEach((c) => { c.visible = true; c.userData.taken = false; });
  $('msg').classList.add('hidden');
  updateHud();
}
$('startBtn').addEventListener('click', startRun);

// --- Main loop --------------------------------------------------------------
const velocity = new THREE.Vector3();
const clock = new THREE.Clock();
const tmpV = new THREE.Vector3();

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

  if (state.running) {
    state.timeLeft -= dt;
    state.dashCooldown = Math.max(0, state.dashCooldown - dt);
    state.invulnerable = Math.max(0, state.invulnerable - dt);

    const fwd = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joyVec.y;
    const turn = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0) - joyVec.x;
    skiff.rotation.y += turn * dt * 1.7;
    skiff.rotation.z = THREE.MathUtils.lerp(skiff.rotation.z, -turn * 0.45, dt * 6);

    const dashing = (keys.Space || touchDash) && state.dashCooldown === 0;
    const speed = dashing ? 26 : 13;
    if (dashing) state.dashCooldown = 1.6;
    tmpV.set(Math.sin(skiff.rotation.y), 0, Math.cos(skiff.rotation.y)).multiplyScalar(fwd * speed);
    velocity.lerp(tmpV, dt * 3.5);
    skiff.position.addScaledVector(velocity, dt);
    skiff.position.y = 2.2 + Math.sin(t * 1.8) * 0.18;
    skiff.position.x = THREE.MathUtils.clamp(skiff.position.x, -42, 42);
    skiff.position.z = THREE.MathUtils.clamp(skiff.position.z, -196, 12);

    // Crystal pickup
    crystalMeshes.forEach((c) => {
      if (!c.userData.taken && c.position.distanceTo(skiff.position) < 2.2) {
        c.userData.taken = true; c.visible = false;
        state.crystals++; state.score += 100; updateHud();
      }
    });
    // Sentry hit
    if (state.invulnerable === 0) {
      for (const s of sentries) {
        if (s.position.distanceTo(skiff.position) < 2.0) {
          state.shields--; state.invulnerable = 1.5;
          velocity.add(tmpV.copy(skiff.position).sub(s.position).setY(0).normalize().multiplyScalar(16));
          updateHud();
          if (state.shields <= 0) { endRun(false); break; }
        }
      }
    }
    // Finish gate
    if (state.running && skiff.position.distanceTo(GATE_POS) < 4.2) {
      endRun(state.crystals >= GATE_NEED);
    } else if (state.running && state.timeLeft <= 0) {
      endRun(false);
    }
    if (state.running) updateHud();
  }

  // Chase camera (also idles on the title screen)
  tmpV.set(0, 5.5, 10).applyAxisAngle(new THREE.Vector3(0, 1, 0), skiff.rotation.y).add(skiff.position);
  camera.position.lerp(tmpV, dt * 3);
  camera.lookAt(skiff.position.x, skiff.position.y + 1.2, skiff.position.z);

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

buildAssets().then(() => { updateHud(); animate(); });
