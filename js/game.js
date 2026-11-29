// Aether Drift — Sky-Isle Salvage
// Three.js demo for the Meshy Z-Axis Awards (Gaming track).
// Meshy 6 Lite GLBs (untextured) are loaded from ../models/ when present;
// every asset has a procedural fallback so the demo never breaks.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const CRYSTAL_TOTAL = 12;        // crystal meshes per run
const GOLDEN_COUNT = 2;          // of those, golden ones
const GOLDEN_VALUE = 3;          // count/score value of a golden crystal
const CRYSTAL_VALUE_TOTAL = (CRYSTAL_TOTAL - GOLDEN_COUNT) + GOLDEN_COUNT * GOLDEN_VALUE; // 16
const GATE_NEED = 8;             // crystal value needed at the gate for a win
const COMBO_WINDOW = 6;          // seconds to chain the next pickup
const COMBO_MULTS = [1, 2, 3, 5]; // multiplier by chain length (1, 2, 3, 4+)
const MODES = {
  calm:    { label: 'Calm',    time: 200, sentrySpeed: 0.55, sentryCount: 3, rivalSpeed: 0.7,  paralyze: 1.5, catRange: 28 },
  storm:   { label: 'Storm',   time: 180, sentrySpeed: 1.0,  sentryCount: 4, rivalSpeed: 1.0,  paralyze: 2.0, catRange: 35 },
  tempest: { label: 'Tempest', time: 150, sentrySpeed: 1.35, sentryCount: 5, rivalSpeed: 1.15, paralyze: 2.5, catRange: 35 },
};
// Sentry hit: knockback impulse + paralyze (Yusron's request). The impulse is
// an exponentially damped velocity (physics-tuning: impulse + damping, never
// a teleport) tuned so the total travel is ~KNOCKBACK_DIST world units over
// ~KNOCKBACK_TIME seconds: dist = v0/k * (1 - exp(-k*T)) with k = KNOCK_DAMP.
const KNOCKBACK_DIST = 5, KNOCKBACK_TIME = 0.35, KNOCK_DAMP = 6;
const KNOCK_V0 = KNOCKBACK_DIST * KNOCK_DAMP / (1 - Math.exp(-KNOCK_DAMP * KNOCKBACK_TIME));
const IFRAMES_AFTER = 1.5; // post-paralyze invulnerability so sentries can't chain-stun

// Cat launchers (kucing pelontar): island cats lob glowing yarn balls at
// nearby racers; a hit applies the exact same zap bundle as a sentry hit.
const CAT_COUNT = 4;            // cats per course (islands 1..7, never spawn)
const CAT_RANGE = 35;           // only fire at racers within this distance
const CAT_TELEGRAPH = 0.4;      // aim flash before launch (dodgeable warning)
const CAT_FIRE_MIN = 4, CAT_FIRE_MAX = 7; // seconds between shots (scaled by difficulty)
const YARN_GRAVITY = 18, YARN_SPEED = 26, YARN_HIT_R = 1.9, YARN_POOL = 8;

// Game modes: race (classic vs rivals), timetrial (solo vs the clock),
// survival (shields are lives, score = time + crystals, no gate finish).
const GAME_MODES = {
  race: { label: 'Race' },
  timetrial: { label: 'Time Trial' },
  survival: { label: 'Survival' },
};
let gameMode = 'race';

// Mid-run events cycle every ~30s (Crystal Rush -> Storm Gust -> Sentry Surge).
const EVENT_CYCLE = ['rush', 'gust', 'surge'];
const EVENT_DEFS = {
  rush: { name: 'CRYSTAL RUSH', dur: 15, css: '#ffd24a' },
  gust: { name: 'STORM GUST', dur: 6, css: '#7ae0ff' },
  surge: { name: 'SENTRY SURGE', dur: 15, css: '#ff9ac0' },
};
const EVENT_INTERVAL = 30;

const PALETTE = {
  skyTop: 0x6fb7ff, skyBottom: 0xffd9a8, fog: 0xd8c2f0,
  islandTop: 0x63d67f, islandRock: 0xc79b74, wood: 0xb07a45,
  sail: 0xfff3d6, crystal: 0x6ff3ff, sentry: 0x4a4460, sentryEye: 0xff8b3d,
  pine: 0x35b573, stone: 0xbfb6cc, gate: 0xffd98a,
};

// --- Persistence: one versioned JSON doc, defensive load (save-systems) -----
// localStorage can throw in private mode / quota-full; every access is wrapped
// and the game simply plays on without saving if storage is unavailable.
const SAVE_KEY = 'aether-drift-save-v1';
function defaultSave() {
  return { version: 1, best: { calm: [], storm: [], tempest: [], daily: [], timetrial: [], survival: [] }, achievements: [], dailyBest: { date: '', score: 0 }, skin: 0, bestTime: null, runCount: 0 };
}
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && typeof d === 'object' && d.version === 1 && d.best && typeof d.best === 'object') {
        const s = defaultSave();
        for (const k of Object.keys(s.best)) {
          if (Array.isArray(d.best[k])) s.best[k] = d.best[k].filter((e) => e && typeof e.score === 'number').slice(0, 5);
        }
        if (Array.isArray(d.achievements)) s.achievements = d.achievements.filter((a) => typeof a === 'string');
        if (d.dailyBest && typeof d.dailyBest.score === 'number') s.dailyBest = { date: String(d.dailyBest.date || ''), score: d.dailyBest.score };
        if (Number.isInteger(d.skin)) s.skin = Math.min(5, Math.max(0, d.skin));
        if (typeof d.bestTime === 'number' && d.bestTime > 0) s.bestTime = d.bestTime;
        if (Number.isInteger(d.runCount) && d.runCount >= 0) s.runCount = d.runCount;
        return s;
      }
    }
    // Migrate the pre-save-system single best score into the Storm board.
    const legacy = Number(localStorage.getItem('aether-drift-best') || 0);
    const s = defaultSave();
    if (legacy > 0) s.best.storm.push({ score: legacy, crystals: 0, date: '' });
    return s;
  } catch { return defaultSave(); }
}
const save = loadSave();
function persistSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* storage unavailable: play on */ } }
function recordScore(boardKey, entry) {
  const list = save.best[boardKey] || (save.best[boardKey] = []);
  const prevBest = list.length ? list[0].score : 0;
  list.push(entry);
  list.sort((a, b) => b.score - a.score);
  save.best[boardKey] = list.slice(0, 5);
  persistSave();
  return entry.score > prevBest;
}
function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.3;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const modeFog = new THREE.Fog(PALETTE.fog, 70, 260);
scene.fog = modeFog;

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 600);

// --- Galaxy sky: fbm nebula dome + twinkling starfield ---------------------
// Bright daytime-dusk take on the reference image: soft sky-blue base,
// pastel lavender/pink nebula clouds, cyan wisps, and a warm gold sun glow
// around a bright core. The core sits toward -Z (down the course) a few
// degrees above the horizon so it shows on the title screen, whose camera
// looks down -Z; a tilted galactic band sweeps through it.
const CORE_DIR = new THREE.Vector3(0.18, 0.07, -1).normalize();
const BAND_NORMAL = new THREE.Vector3(-0.45, 0.85, 0.28).normalize();
BAND_NORMAL.sub(CORE_DIR.clone().multiplyScalar(BAND_NORMAL.dot(CORE_DIR))).normalize();

const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: {
    coreDir: { value: CORE_DIR },
    bandNormal: { value: BAND_NORMAL },
    colBase: { value: new THREE.Color(0x8ec9f0) },
    colViolet: { value: new THREE.Color(0xb18cff) },
    colPurple: { value: new THREE.Color(0xd98cff) },
    colMagenta: { value: new THREE.Color(0xff9ad5) },
    colBlue: { value: new THREE.Color(0x7fd4ff) },
    colGold: { value: new THREE.Color(0xffc46b) },
    colCore: { value: new THREE.Color(0xfff6d8) },
    colHorizon: { value: new THREE.Color(PALETTE.fog) },
    colZenith: { value: new THREE.Color(0x4a90e8) },
  },
  vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
uniform vec3 coreDir;
uniform vec3 bandNormal;
uniform vec3 colBase;
uniform vec3 colViolet;
uniform vec3 colPurple;
uniform vec3 colMagenta;
uniform vec3 colBlue;
uniform vec3 colGold;
uniform vec3 colCore;
uniform vec3 colHorizon;
uniform vec3 colZenith;
varying vec3 vP;

float hash(vec3 p){
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x){
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i + vec3(0.0, 0.0, 0.0)), hash(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
float fbm(vec3 p){
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++){
    v += a * noise(p);
    p = p * 2.03 + vec3(1.7, 9.2, 4.1);
    a *= 0.5;
  }
  return v;
}
float fbm3(vec3 p){
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++){
    v += a * noise(p);
    p = p * 2.11 + vec3(4.3, 2.9, 7.7);
    a *= 0.5;
  }
  return v;
}
void main(){
  vec3 dir = normalize(vP);
  float bd = dot(dir, bandNormal);
  float band = exp(-bd * bd * 5.0);
  float coreDot = max(dot(dir, coreDir), 0.0);

  float n1 = fbm(dir * 2.0 + vec3(3.1, 7.7, 1.3));
  float n2 = fbm3(dir * 3.4 + vec3(11.3, 5.1, 8.9));

  float neb = smoothstep(0.40, 0.85, n1 + band * 0.14);

  vec3 nebCol = mix(colViolet, colPurple, smoothstep(0.25, 0.70, n2));
  nebCol = mix(nebCol, colMagenta, smoothstep(0.55, 0.92, n1 * 0.55 + n2 * 0.55));
  float wisp = smoothstep(0.48, 0.70, n2) * (1.0 - smoothstep(0.70, 0.95, n2));
  nebCol = mix(nebCol, colBlue, wisp * 0.85);

  // Vertical gradient: horizon glow -> base -> deeper zenith.
  vec3 col = mix(colBase, colZenith, smoothstep(-0.05, 0.7, dir.y) * 0.75);
  col += nebCol * neb * (0.50 + 0.70 * band);
  col += colBlue * band * 0.10 * (0.35 + 0.65 * n1);

  float halo = pow(coreDot, 3.0);
  float core = pow(coreDot, 28.0);
  float cluster = pow(coreDot, 7.0) * (0.55 + 0.45 * noise(dir * 36.0));
  col += colGold * halo * 0.60 * (0.30 + 0.70 * neb);
  col += colGold * core * 1.70;
  col += colCore * cluster * 0.95;

  float hor = pow(1.0 - abs(dir.y), 5.0);
  col = mix(col, colHorizon, hor * 0.55);
  col *= 0.88 + 0.12 * smoothstep(-0.6, 0.15, dir.y);

  gl_FragColor = vec4(col * 1.08, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
});
scene.add(new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), skyMat));

// Starfield: one Points draw, canvas soft-dot sprite, per-star colour/size/
// phase. Density and brightness bias toward the galactic band and core
// (rejection sampling); ~1.5% of stars are larger "sparkle" stars. The
// points follow the camera every frame, so they sit at infinity and are
// never clipped by the far plane. Twinkle is per-star in the vertex shader.
function makeStarTexture() {
  const s = 64;
  const cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.25)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  // Subtle 4-point sparkle cross (only really visible on the big stars).
  ctx.globalCompositeOperation = 'lighter';
  for (const rot of [0, Math.PI / 2]) {
    ctx.save();
    ctx.translate(s / 2, s / 2);
    ctx.rotate(rot);
    const lg = ctx.createLinearGradient(-s / 2, 0, s / 2, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.5, 'rgba(255,255,255,0.55)');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(-s / 2, -1.5, s, 3);
    ctx.restore();
  }
  return new THREE.CanvasTexture(cv);
}
const STAR_COUNT = 2200;
const starGeo = new THREE.BufferGeometry();
{
  const pos = new Float32Array(STAR_COUNT * 3);
  const col = new Float32Array(STAR_COUNT * 3);
  const size = new Float32Array(STAR_COUNT);
  const phase = new Float32Array(STAR_COUNT);
  const d = new THREE.Vector3();
  let placed = 0;
  let guard = 0;
  while (placed < STAR_COUNT && guard++ < STAR_COUNT * 60) {
    d.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
    const len = d.length();
    if (len < 0.25 || len > 1) continue;
    d.divideScalar(len);
    const bd = d.dot(BAND_NORMAL);
    const bandF = Math.exp(-bd * bd * 5);
    if (Math.random() > 0.45 + 0.55 * bandF) continue; // denser along the band
    const coreF = Math.pow(Math.max(d.dot(CORE_DIR), 0), 8);
    const sparkle = Math.random() < 0.015;
    let bright = (0.55 + 0.45 * bandF) * (0.8 + 0.6 * coreF) * (0.65 + Math.random() * 0.45) * 0.5; // faint sparkles in the bright sky
    if (sparkle) bright *= 1.35;
    const r = Math.random();
    let cr = 1, cg = 1, cb = 1;
    if (r < 0.2) { cr = 0.72; cg = 0.84; cb = 1.0; }       // blue-white
    else if (r < 0.3) { cr = 1.0; cg = 0.84; cb = 0.58; }  // warm gold
    pos[placed * 3] = d.x * 380; pos[placed * 3 + 1] = d.y * 380; pos[placed * 3 + 2] = d.z * 380;
    col[placed * 3] = cr * bright; col[placed * 3 + 1] = cg * bright; col[placed * 3 + 2] = cb * bright;
    size[placed] = sparkle ? 4.2 + Math.random() * 2.2 : 1.3 + Math.pow(Math.random(), 2.2) * 1.8;
    phase[placed] = Math.random();
    placed++;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  starGeo.setDrawRange(0, placed);
}
const starMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: {
    uTex: { value: makeStarTexture() },
    uTime: { value: 0 },
    uScale: { value: renderer.getPixelRatio() },
    uTwinkle: { value: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1 },
  },
  vertexShader: `
attribute vec3 aColor;
attribute float aSize;
attribute float aPhase;
uniform float uTime;
uniform float uScale;
uniform float uTwinkle;
varying vec3 vColor;
varying float vAlpha;
void main(){
  vColor = aColor;
  float sp = 0.6 + fract(aPhase * 7.31) * 1.8;
  vAlpha = 1.0 - uTwinkle * 0.35 * (0.5 + 0.5 * sin(uTime * sp + aPhase * 6.2831));
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale;
  gl_Position = projectionMatrix * mv;
}`,
  fragmentShader: `
uniform sampler2D uTex;
varying vec3 vColor;
varying float vAlpha;
void main(){
  vec4 tex = texture2D(uTex, gl_PointCoord);
  gl_FragColor = vec4(vColor * vAlpha, 1.0) * tex;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
});
const starfield = new THREE.Points(starGeo, starMat);
starfield.frustumCulled = false;
starfield.renderOrder = -1;
scene.add(starfield);

scene.add(new THREE.HemisphereLight(0xcfe8ff, 0xffe0b8, 1.25));
const sun = new THREE.DirectionalLight(0xffdca8, 2.6);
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
const fill = new THREE.DirectionalLight(0xa8c8ff, 0.5);
fill.position.set(30, 18, 40);
scene.add(fill);
// Rim/back light: soft cool light from behind-top so the player skiff pops
// against the bright sky. Follows the skiff every frame (see animate()).
const rimLight = new THREE.DirectionalLight(0xbfe0ff, 0.9);
scene.add(rimLight);
scene.add(rimLight.target);

function flat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0.05, envMapIntensity: 0.35, ...opts });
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
  hull.name = 'hull';
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6), flat(0x6e4a2a));
  mast.position.y = 1.0;
  mast.name = 'hull';
  const sail = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.7, 3), flat(PALETTE.sail));
  sail.position.set(0, 1.15, -0.15); sail.scale.set(0.12, 1, 1);
  sail.name = 'sail';
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6),
    flat(0xffc46b, { emissive: 0xff9a3c, emissiveIntensity: 1.6 }));
  lantern.position.set(0, 0.45, 1.1);
  lantern.name = 'lantern';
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
    flat(PALETTE.stone, { emissive: 0xffb84d, emissiveIntensity: 1.0 }));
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
// A course layout is plain data (islands, crystal spots, sentry loops,
// power-up spots, gate). The default course is hand-placed; the Daily Run
// generates one from a date seed so it is identical all day (procedural-gen:
// own the RNG, generate data separate from rendering, keep it valid by
// construction — a monotone corridor the skiff can always fly).
const ISLANDS = [
  { x: 0, z: 0, r: 9 }, { x: -14, z: -26, r: 7 }, { x: 12, z: -48, r: 8 },
  { x: -6, z: -74, r: 7 }, { x: 16, z: -100, r: 9 }, { x: 0, z: -128, r: 8 },
  { x: -18, z: -152, r: 7 }, { x: 4, z: -178, r: 10 },
];
const GATE_POS = new THREE.Vector3(4, 4, -188);

// Seeded RNG (mulberry32): same seed -> same course, on every device.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// Islands are rebuilt per course (16 small geometries); materials are shared
// and only geometry is disposed, so restarts don't leak GPU memory.
const islandGroup = new THREE.Group();
scene.add(islandGroup);
const islandTopMat = flat(PALETTE.islandTop);
const islandRockMat = flat(PALETTE.islandRock);
// Island biomes: per-island colour variants, assigned deterministically
// from the layout seed so a course always looks the same.
const BIOMES = [
  { top: 0x63d67f, rock: 0xc79b74 }, // meadow green
  { top: 0xf2d492, rock: 0xd9a05b }, // sand
  { top: 0xb18cff, rock: 0x7a5fb0 }, // violet crystal
  { top: 0xf4f7ff, rock: 0xaebfe0 }, // pastel snow
];
const biomeMats = BIOMES.map((b) => ({ top: flat(b.top), rock: flat(b.rock) }));
function buildIslands(islands, seed = 1) {
  const brng = mulberry32(seed);
  while (islandGroup.children.length) {
    const g = islandGroup.children.pop();
    g.traverse((n) => { if (n.isMesh) n.geometry.dispose(); });
    islandGroup.remove(g);
  }
  islands.forEach(({ x, z, r }, idx) => {
    const biome = biomeMats[idx === 0 ? 0 : Math.floor(brng() * BIOMES.length)];
    const g = new THREE.Group();
    const top = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.82, 1.4, 9), biome.top);
    top.position.y = -0.7;
    const rock = new THREE.Mesh(new THREE.ConeGeometry(r * 0.8, r * 1.5, 8), biome.rock);
    rock.rotation.x = Math.PI; rock.position.y = -1.4 - r * 0.7;
    g.add(top, rock);
    shadowify(g, true, true);
    g.position.set(x, 0, z);
    islandGroup.add(g);
  });
}
buildIslands(ISLANDS); // title-screen backdrop before assets finish loading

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
  scene.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffe0b3, size: 0.35, map: makeStarTexture(), transparent: true, opacity: 0.8, alphaTest: 0.01, depthWrite: false })));
}

// --- Living sky: drifting clouds, passing balloons, falling sparkles -------
// Cheap pooled meshes only (no new assets). Clouds drift sideways and wrap;
// balloons cross high above the course; the mote field below gently falls.
const clouds = [];
let cloudMatShared = null;
{
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, roughness: 1, flatShading: true });
  cloudMatShared = cloudMat;
  for (let i = 0; i < 10; i++) {
    const g = new THREE.Group();
    const puffs = 2 + (i % 3);
    for (let k = 0; k < puffs; k++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(2.2 + ((i + k) % 3), 7, 5), cloudMat);
      m.position.set(k * 2.6 - puffs, (k % 2) * 0.5, 0);
      m.scale.y = 0.45;
      g.add(m);
    }
    g.position.set((Math.random() - 0.5) * 160, 16 + Math.random() * 14, -Math.random() * 220 + 20);
    g.userData.speed = 0.7 + Math.random() * 0.9;
    scene.add(g); clouds.push(g);
  }
}
const balloons = [];
{
  const cols = [0xff8fab, 0x7ae0ff, 0xffd24a];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    const env = new THREE.Mesh(new THREE.SphereGeometry(1.6, 10, 8), flat(cols[i], { emissive: cols[i], emissiveIntensity: 0.3 }));
    env.scale.y = 1.15;
    const basket = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.6), flat(0x8a5a33));
    basket.position.y = -2.1;
    g.add(env, basket);
    g.position.set(-90 - i * 60, 22 + i * 4, -40 - i * 55);
    g.userData.speed = 2.2 + i * 0.5;
    scene.add(g); balloons.push(g);
  }
}
// Cloud sea far below island altitude: layered translucent planes with a
// procedural soft-blob canvas texture, drifting slowly via texture offset.
// Gives the course real depth when looking down past the islands.
const cloudSea = new THREE.Group();
{
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 46; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, r = 22 + Math.random() * 46;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  const seaTex = new THREE.CanvasTexture(cv);
  seaTex.wrapS = seaTex.wrapT = THREE.RepeatWrapping;
  seaTex.repeat.set(5, 5);
  const layers = [
    { y: -18, size: 520, opacity: 0.55, speed: 0.004 },
    { y: -25, size: 620, opacity: 0.40, speed: 0.0025 },
    { y: -33, size: 720, opacity: 0.28, speed: 0.0015 },
  ];
  for (const L of layers) {
    const tex = seaTex.clone();
    tex.needsUpdate = true;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(L.size, L.size),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: L.opacity, depthWrite: false, fog: false })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, L.y, -90);
    m.userData.speed = L.speed;
    m.userData.baseOpacity = L.opacity;
    cloudSea.add(m);
  }
  scene.add(cloudSea);
}
function updateLivingSky(dt, t) {
  for (const m of cloudSea.children) {
    if (m.material.map) { m.material.map.offset.x += m.userData.speed * dt; m.material.map.offset.y += m.userData.speed * 0.4 * dt; }
  }
  for (const c of clouds) {
    c.position.x += c.userData.speed * dt;
    if (c.position.x > 100) c.position.x = -100;
  }
  for (const b of balloons) {
    b.position.x += b.userData.speed * dt;
    b.position.y += Math.sin(t * 0.7 + b.userData.speed * 10) * dt * 0.4;
    if (b.position.x > 110) b.position.x = -110;
  }
}
// Day -> dusk sky shift across a run (progress 0..1). Lerps the sky dome
// uniforms, fog and sun so long runs visibly warm up toward evening.
const SKY_DAY = { base: new THREE.Color(0x8ec9f0), horizon: new THREE.Color(PALETTE.fog), sun: new THREE.Color(0xffdca8), zenith: new THREE.Color(0x4a90e8) };
const SKY_DUSK = { base: new THREE.Color(0x7a6fd0), horizon: new THREE.Color(0xffb38a), sun: new THREE.Color(0xff9a5c), zenith: new THREE.Color(0x3b3f8f) };
function updateSkyShift(progress) {
  // Calm stays bright daytime: cap the dusk shift so easy mode never dims.
  const shiftMax = (fogByMode[visMode] && fogByMode[visMode].skyShiftMax != null) ? fogByMode[visMode].skyShiftMax : 1;
  const k = THREE.MathUtils.clamp(progress, 0, shiftMax);
  skyMat.uniforms.colBase.value.copy(SKY_DAY.base).lerp(SKY_DUSK.base, k);
  skyMat.uniforms.colHorizon.value.copy(SKY_DAY.horizon).lerp(SKY_DUSK.horizon, k);
  skyMat.uniforms.colZenith.value.copy(SKY_DAY.zenith).lerp(SKY_DUSK.zenith, k);
  modeFog.color.copy(SKY_DAY.horizon).lerp(SKY_DUSK.horizon, k); // modeFog persists even when scene.fog is null (Calm)
  sun.color.copy(SKY_DAY.sun).lerp(SKY_DUSK.sun, k);
}

// --- Visibility by difficulty (Yusron: fog only on hard, easy stays clear) --
// Every contributor to the "foggy" feel is scaled per difficulty: scene.fog
// near/far, cloud-sea layer opacity, drifting-cloud opacity, CSS vignette,
// and bloom strength/threshold. Fog colour still follows updateSkyShift.
// Title screen always uses the clear (calm) settings.
// calmClear (Yusron feedback "kurang jernih"): Calm removes fog, cloud sea
// and vignette entirely, keeps only a whisper of bloom, caps the dusk shift
// and lifts exposure slightly — easy mode must read crisp, not hazy.
const fogByMode = {
  calm:    { fogOff: true, seaVisible: false, sea: 0, cloud: 0.25, vig: 0, bloom: 0.25, bloomThr: 0.95, skyShiftMax: 0.35, exposure: 1.38, label: 'CLEAR SKIES' },
  storm:   { near: 100, far: 340, sea: 0.70, cloud: 0.60, vig: 0.18, bloom: 0.45, bloomThr: 0.85, label: 'LIGHT HAZE' },
  tempest: { near: 60,  far: 230, sea: 1.00, cloud: 0.75, vig: 0.28, bloom: 0.55, bloomThr: 0.85, label: 'HEAVY FOG' },
};
let visMode = 'calm';
function applyVisibility(modeKey) {
  const v = fogByMode[modeKey] || fogByMode.storm;
  visMode = fogByMode[modeKey] ? modeKey : 'storm';
  // Calm (fogOff): detach fog entirely — zero fogging at any distance.
  // modeFog keeps its colour updated by updateSkyShift, so Storm/Tempest
  // restore instantly with the right tint when switching back.
  if (v.fogOff) { scene.fog = null; }
  else { scene.fog = modeFog; modeFog.near = v.near; modeFog.far = v.far; }
  cloudSea.visible = v.seaVisible !== false;
  for (const m of cloudSea.children) m.material.opacity = (m.userData.baseOpacity ?? 0.4) * (v.sea ?? 1);
  if (cloudMatShared) cloudMatShared.opacity = v.cloud;
  const vig = document.getElementById('vignette');
  if (vig) {
    vig.style.display = v.vig > 0 ? '' : 'none';
    vig.style.background = `radial-gradient(ellipse at center, rgba(20,10,50,0) 55%, rgba(20,10,50,${v.vig}) 100%)`;
  }
  if (bloomPass) { bloomPass.strength = v.bloom; bloomPass.threshold = v.bloomThr; }
  renderer.toneMappingExposure = v.exposure ?? 1.3;
}

// --- Floating "+N" pickup text (DOM pool, projected from 3D) ----------------
const floaterPool = [];
function spawnFloater(worldPos, text, css, big = false) {
  let f = floaterPool.find((x) => x.t <= 0);
  if (!f) {
    if (floaterPool.length >= 10) return;
    const el = document.createElement('div');
    el.className = 'floater';
    document.body.appendChild(el);
    f = { el, pos: new THREE.Vector3(), t: 0 };
    floaterPool.push(f);
  }
  f.pos.copy(worldPos); f.t = 1;
  f.el.textContent = text;
  f.el.style.color = css;
  f.el.style.fontSize = big ? '26px' : '17px';
  f.el.style.opacity = '1';
}
const _fv = new THREE.Vector3();
function updateFloaters(dt) {
  for (const f of floaterPool) {
    if (f.t <= 0) continue;
    f.t -= dt * 0.9;
    if (f.t <= 0) { f.el.style.opacity = '0'; continue; }
    f.pos.y += dt * 1.6;
    _fv.copy(f.pos).project(camera);
    const x = (_fv.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-_fv.y * 0.5 + 0.5) * window.innerHeight;
    f.el.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%,-50%)`;
    f.el.style.opacity = String(Math.min(1, f.t * 1.6));
  }
}

// --- Mid-run events -----------------------------------------------------------
// Crystal Rush spawns temporary golden crystals from a small pool; Storm Gust
// pushes every skiff sideways; Sentry Surge speeds the patrols up.
const rushCrystals = [];
let crystalProtoRef = null;
function buildRushPool() {
  if (!crystalProtoRef || rushCrystals.length) return;
  for (let i = 0; i < 4; i++) {
    const c = crystalProtoRef.clone();
    c.traverse((n) => { if (n.isMesh) n.material = goldCrystalMat; });
    c.scale.setScalar(1.18);
    c.userData = { taken: true, gold: true, value: GOLDEN_VALUE, baseY: 2.6, rush: true };
    c.visible = false;
    scene.add(c); rushCrystals.push(c);
  }
}
function startEvent(type) {
  state.activeEvent = type;
  state.activeEventT = EVENT_DEFS[type].dur;
  showToast(EVENT_DEFS[type].name + '!', EVENT_DEFS[type].css);
  if (type === 'rush') {
    buildRushPool();
    rushCrystals.forEach((c, i) => {
      c.userData.taken = false;
      c.position.set(skiff.position.x + (i - 1.5) * 7, 2.6, skiff.position.z - 14 - i * 8);
      c.userData.baseY = 2.6;
      c.visible = true;
    });
    sfx.gold();
  } else if (type === 'gust') {
    state.windX = (Math.random() < 0.5 ? -1 : 1) * 5.5;
    sfx.shock();
  } else if (type === 'surge') {
    sfx.hit();
  }
  updateHud();
}
function endEvent() {
  if (state.activeEvent === 'rush') rushCrystals.forEach((c) => { c.userData.taken = true; c.visible = false; });
  if (state.activeEvent === 'gust') state.windX = 0;
  state.activeEvent = null; state.activeEventT = 0;
  updateHud();
}
function updateEvents(dt) {
  if (state.activeEvent) {
    state.activeEventT -= dt;
    if (state.activeEventT <= 0) endEvent();
    return;
  }
  state.nextEventT -= dt;
  if (state.nextEventT <= 0) {
    startEvent(EVENT_CYCLE[state.eventIdx % EVENT_CYCLE.length]);
    state.eventIdx++;
    state.nextEventT = EVENT_INTERVAL;
  }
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
  map: makeStarTexture(),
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
// Speed-trail puffs emitted at the stern while dashing/turbo (same pool).
function spawnTrail(fwd) {
  const skin = SKINS[save.skin] || SKINS[0];
  _c.setHex(skin.sail);
  for (let n = 0; n < 2; n++) {
    const i = pCursor; pCursor = (pCursor + 1) % MAX_PARTICLES;
    pPos[i * 3] = skiff.position.x - fwd.x * 1.5 + (Math.random() - 0.5) * 0.5;
    pPos[i * 3 + 1] = skiff.position.y - 0.2 + (Math.random() - 0.5) * 0.4;
    pPos[i * 3 + 2] = skiff.position.z - fwd.z * 1.5 + (Math.random() - 0.5) * 0.5;
    pVel[i * 3] = -fwd.x * 3 + (Math.random() - 0.5);
    pVel[i * 3 + 1] = (Math.random() - 0.5) * 0.6;
    pVel[i * 3 + 2] = -fwd.z * 3 + (Math.random() - 0.5);
    pLife[i] = pMaxLife[i] = 0.35 + Math.random() * 0.2;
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

// --- Tiny WebAudio synth (no audio assets) ----------------------------------
// Created lazily on the first user gesture (start button). Every call is
// guarded so a browser without WebAudio just plays silently.
let audioCtx = null;
function ensureAudio() {
  if (!audioCtx) { try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch { audioCtx = null; } }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}
function beep(freq, dur, { type = 'sine', vol = 0.15, slideTo = null, delay = 0 } = {}) {
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime + delay;
  const osc = audioCtx.createOscillator(), g = audioCtx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(g).connect(audioCtx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}
function noiseBurst(dur, vol, freq) {
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime;
  const len = Math.max(1, Math.floor(audioCtx.sampleRate * dur));
  const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = audioCtx.createBufferSource(); src.buffer = buf;
  const f = audioCtx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.8;
  f.frequency.setValueAtTime(freq * 0.5, t0);
  f.frequency.exponentialRampToValueAtTime(freq * 2, t0 + dur * 0.7);
  const g = audioCtx.createGain(); g.gain.value = vol;
  src.connect(f).connect(g).connect(audioCtx.destination);
  src.start(t0);
}
const sfx = {
  dash() { noiseBurst(0.35, 0.22, 900); },
  pickup(mult) { beep(620 + mult * 70, 0.12, { vol: 0.16 }); },
  gold() { beep(880, 0.14, { type: 'triangle', vol: 0.2 }); beep(1320, 0.18, { type: 'triangle', vol: 0.16, delay: 0.07 }); },
  hit() { beep(150, 0.25, { type: 'sawtooth', vol: 0.18, slideTo: 55 }); },
  zap() { beep(1400, 0.22, { type: 'sawtooth', vol: 0.16, slideTo: 180 }); noiseBurst(0.18, 0.14, 2400); },
  itemGet() { beep(520, 0.09, { type: 'square', vol: 0.1 }); beep(780, 0.12, { type: 'square', vol: 0.1, delay: 0.08 }); },
  shock() { beep(220, 0.3, { type: 'sawtooth', vol: 0.16, slideTo: 60 }); noiseBurst(0.25, 0.15, 500); },
  snatch() { beep(980, 0.1, { type: 'triangle', vol: 0.16, slideTo: 520 }); },
  mine() { beep(110, 0.3, { type: 'square', vol: 0.18, slideTo: 40 }); noiseBurst(0.3, 0.2, 300); },
  turbo() { beep(330, 0.35, { type: 'sawtooth', vol: 0.12, slideTo: 880 }); },
  finish() { [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.22, { type: 'triangle', vol: 0.16, delay: i * 0.09 })); },
  charge() { beep(480, 0.35, { type: 'square', vol: 0.08, slideTo: 980 }); },
  launch() { beep(300, 0.18, { type: 'triangle', vol: 0.14, slideTo: 720 }); noiseBurst(0.12, 0.08, 1200); },
};

// --- Ship skins (hull + sail colour presets) --------------------------------
// The Meshy skiff GLB is a single untextured mesh, so two-tone colouring is
// done in the shader: fragments above the deck line (local Y) take the sail
// colour, below it the hull colour. The procedural fallback has named
// hull/sail meshes and gets plain materials instead.
const SKINS = [
  { name: 'Classic', hull: 0xd96f2e, sail: 0xffd98a },
  { name: 'Lagoon', hull: 0x1fa8a0, sail: 0xbffcff },
  { name: 'Crimson', hull: 0xc23b4e, sail: 0xffe3b3 },
  { name: 'Violet', hull: 0x7a4fd0, sail: 0xffb3ec },
  { name: 'Gold', hull: 0xd9a441, sail: 0xfff6d8 },
  { name: 'Mint', hull: 0x3fbf7f, sail: 0xeafff2 },
];
const skinUniforms = {
  uHull: { value: new THREE.Color(SKINS[0].hull) },
  uSail: { value: new THREE.Color(SKINS[0].sail) },
  uYMin: { value: -1 }, uYMax: { value: 1 },
};
const skinMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.8, metalness: 0.05 });
skinMat.onBeforeCompile = (sh) => {
  Object.assign(sh.uniforms, skinUniforms);
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying float vSkinY;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkinY = position.y;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vSkinY;\nuniform vec3 uHull;\nuniform vec3 uSail;\nuniform float uYMin;\nuniform float uYMax;')
    .replace('#include <color_fragment>', '#include <color_fragment>\nfloat skinT = smoothstep(0.53, 0.66, (vSkinY - uYMin) / max(uYMax - uYMin, 0.001));\ndiffuseColor.rgb = mix(uHull, uSail, skinT);');
};
const hullMat = flat(SKINS[0].hull);
const sailMat = flat(SKINS[0].sail, { emissive: SKINS[0].sail, emissiveIntensity: 0.25 });
let playerModel = null;
function applySkin() {
  const skin = SKINS[save.skin] || SKINS[0];
  skinUniforms.uHull.value.setHex(skin.hull);
  skinUniforms.uSail.value.setHex(skin.sail);
  hullMat.color.setHex(skin.hull);
  sailMat.color.setHex(skin.sail); sailMat.emissive.setHex(skin.sail);
  if (playerModel) {
    playerModel.traverse((n) => {
      if (!n.isMesh) return;
      if (n.name === 'sail') n.material = sailMat;
      else if (n.name === 'hull') n.material = hullMat;
      else if (n.name === 'lantern') { /* keep its glow */ }
      else {
        n.geometry.computeBoundingBox();
        const bb = n.geometry.boundingBox;
        if (bb) { skinUniforms.uYMin.value = bb.min.y; skinUniforms.uYMax.value = bb.max.y; }
        n.material = skinMat;
      }
    });
  }
  const dot = $('youDot');
  if (dot) dot.style.background = '#' + skin.hull.toString(16).padStart(6, '0');
  document.querySelectorAll('.skinBtn').forEach((b) => b.classList.toggle('sel', Number(b.dataset.skin) === save.skin));
}

// --- Game state -------------------------------------------------------------
const BASE_SPEED = 13;
const DASH_MULT = 1.8, DASH_TIME = 1.2, DASH_CD = 2.2; // burst 1.2s, then 2.2s recharge
const TURBO_MULT = 1.6, TURBO_TIME = 3;
const SLOW_MULT = 0.45, SLOW_TIME = 3.5;
const state = {
  running: false, score: 0, crystals: 0, playerMeshes: 0, shields: 3,
  timeLeft: MODES.storm.time, invulnerable: 0,
  dashT: 0, dashCd: 0, turboT: 0, slowT: 0, item: null,
  comboChain: 0, comboTimer: 0, comboMult: 1, maxComboMult: 1,
  magnetT: 0, freezeT: 0,
  finishPending: false, finishWon: false, finishRealT: 0,
  elapsed: 0, eventIdx: 0, nextEventT: EVENT_INTERVAL, activeEvent: null, activeEventT: 0,
  windX: 0, wasLeading: false,
  paralyzeT: 0, knockT: 0, sparkT: 0,
};
// Knockback impulse velocity (preallocated; no per-frame allocations).
const knockVel = new THREE.Vector3();
// Hit-stop (game-feel): brief real-time timescale dip on sentry impact.
// Only the newest call owns the restore, so overlapping hits can't unfreeze early.
let hitStopT = 0;
function hitStop(secs) { if (!REDUCED_MOTION) hitStopT = Math.max(hitStopT, secs); }
const finalStretchAnnounced = new Set();
let currentMode = 'storm';
let isDaily = false;
const skiff = new THREE.Group();
skiff.rotation.order = 'YXZ'; // yaw, then pitch, then roll (banking around local forward)
skiff.position.set(0, 2.2, 4);
skiff.rotation.y = Math.PI; // bow toward -Z (down the course); title camera sits behind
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

// Shared materials so golden/power-up tinting is a cheap material swap on
// cloned meshes (geometry stays shared with the prototypes).
const crystalMat = flat(PALETTE.crystal, { emissive: 0x18c8e8, emissiveIntensity: 1.9 });
const goldCrystalMat = flat(0xffd24a, { emissive: 0xffaa00, emissiveIntensity: 2.1 });
const POWERUP_MATS = {
  magnet: flat(0xb46bff, { emissive: 0x8a3cff, emissiveIntensity: 1.5 }),
  shield: flat(0x4dff88, { emissive: 0x18c85a, emissiveIntensity: 1.5 }),
  freeze: flat(0x7ae0ff, { emissive: 0x2ea8ff, emissiveIntensity: 1.5 }),
};
const pinePool = [];
const pillarPool = [];
const powerupMeshes = [];

// --- Attack items (separate from the instant power-ups above) ---------------
// Floating orbs grant a held item; the holder fires it with E / the ITEM
// button. Rivals can pick up and use them too. Orbs respawn so the course
// never runs dry.
const ITEM_DEFS = {
  shock: { name: 'Shockwave', color: 0xb46bff, css: '#d9a8ff' },
  snatch: { name: 'Crystal Snatch', color: 0xff5d8f, css: '#ff9ac0' },
  mine: { name: 'Sky Mine', color: 0xff7043, css: '#ffb08a' },
  turbo: { name: 'Turbo', color: 0xffc93c, css: '#ffd98a' },
};
const ITEM_MATS = {};
for (const [k, d] of Object.entries(ITEM_DEFS)) {
  ITEM_MATS[k] = flat(d.color, { emissive: d.color, emissiveIntensity: 1.6 });
}
const itemOrbs = [];
const mines = [];
const ITEM_RESPAWN = 12;

// Hand-placed course (normal modes). Golden pair = the two farthest spots.
const DEFAULT_LAYOUT = {
  islands: ISLANDS,
  crystals: CRYSTAL_SPOTS.map(([x, z], i) => ({ x, z, y: 2.4 + (i % 3) * 0.5, gold: i >= CRYSTAL_TOTAL - GOLDEN_COUNT })),
  sentries: [...SENTRY_LOOPS, { cx: 0, cz: -110, r: 11, speed: 0.5 }],
  powerups: [
    { x: -12, z: -28, type: 'magnet' }, { x: 14, z: -98, type: 'shield' },
    { x: -4, z: -126, type: 'freeze' }, { x: 6, z: -172, type: 'magnet' },
  ],
  items: [
    { x: -6, z: -36, type: 'turbo' }, { x: 10, z: -62, type: 'shock' },
    { x: -2, z: -84, type: 'mine' }, { x: 12, z: -116, type: 'snatch' },
    { x: -10, z: -144, type: 'shock' }, { x: 2, z: -162, type: 'turbo' },
  ],
  gate: { x: 4, z: -188 },
};

// Daily course: same corridor shape, generated from the date seed. Islands
// march monotonically down -Z with flyable gaps, so the course is valid by
// construction (no unreachable crystal, gate always past the last island).
function generateDailyLayout(dateStr) {
  const rng = mulberry32(hashString('aether-drift-daily-' + dateStr));
  const islands = [{ x: 0, z: 0, r: 9 }];
  let z = 0;
  for (let i = 1; i < 8; i++) {
    z -= 22 + rng() * 8;
    islands.push({ x: Math.round((rng() * 2 - 1) * 16), z: Math.round(z), r: 6.5 + rng() * 4 });
  }
  const crystals = [];
  const perIsland = [0, 2, 2, 1, 2, 2, 1, 2]; // sums to 12
  islands.forEach((isl, i) => {
    for (let k = 0; k < perIsland[i]; k++) {
      const a = rng() * Math.PI * 2, d = isl.r * (0.25 + rng() * 0.5);
      crystals.push({ x: Math.round(isl.x + Math.cos(a) * d), z: Math.round(isl.z + Math.sin(a) * d), y: 2.2 + rng() * 1.2, gold: false });
    }
  });
  [...crystals].sort((a, b) => a.z - b.z).slice(0, GOLDEN_COUNT).forEach((c) => { c.gold = true; });
  const sentries = [2, 4, 5, 7, 6].map((i) => ({ cx: islands[i].x, cz: islands[i].z - 6, r: 9 + rng() * 4, speed: 0.4 + rng() * 0.2 }));
  const types = ['magnet', 'shield', 'freeze', 'magnet'];
  const powerups = [1, 3, 5, 6].map((i, k) => ({ x: islands[i].x + Math.round((rng() * 2 - 1) * 3), z: islands[i].z + Math.round((rng() * 2 - 1) * 3), type: types[k] }));
  const itemTypes = ['turbo', 'shock', 'mine', 'snatch', 'shock', 'turbo'];
  const items = [1, 2, 3, 4, 5, 6].map((i, k) => ({ x: islands[i].x + Math.round((rng() * 2 - 1) * 4), z: islands[i].z - 8, type: itemTypes[k] }));
  const last = islands[islands.length - 1];
  return { islands, crystals, sentries, powerups, items, gate: { x: Math.round(last.x * 0.5), z: last.z - 12 } };
}

// Two extra fixed layouts that rotate per run alongside the standard course.
// Canyon Run: islands closer and tighter (more sentry pressure).
// Open Sky: islands farther apart with more golden crystals.
function generateFixedLayout(seedStr, { gapMin, gapMax, spread, golden }) {
  const rng = mulberry32(hashString(seedStr));
  const islands = [{ x: 0, z: 0, r: 9 }];
  let z = 0;
  for (let i = 1; i < 8; i++) {
    z -= gapMin + rng() * (gapMax - gapMin);
    islands.push({ x: Math.round((rng() * 2 - 1) * spread), z: Math.round(z), r: 6.5 + rng() * 3.5 });
  }
  const crystals = [];
  const perIsland = [0, 2, 2, 1, 2, 2, 1, 2];
  islands.forEach((isl, i) => {
    for (let k = 0; k < perIsland[i]; k++) {
      const a = rng() * Math.PI * 2, d = isl.r * (0.25 + rng() * 0.5);
      crystals.push({ x: Math.round(isl.x + Math.cos(a) * d), z: Math.round(isl.z + Math.sin(a) * d), y: 2.2 + rng() * 1.2, gold: false });
    }
  });
  [...crystals].sort((a, b) => a.z - b.z).slice(0, golden).forEach((c) => { c.gold = true; });
  const sentries = [2, 4, 5, 7, 6].map((i) => ({ cx: islands[i].x, cz: islands[i].z - 6, r: 8 + rng() * 4, speed: 0.45 + rng() * 0.2 }));
  const types = ['magnet', 'shield', 'freeze', 'magnet'];
  const powerups = [1, 3, 5, 6].map((i, k) => ({ x: islands[i].x, z: islands[i].z, type: types[k] }));
  const itemTypes = ['turbo', 'shock', 'mine', 'snatch', 'shock', 'turbo'];
  const items = [1, 2, 3, 4, 5, 6].map((i, k) => ({ x: islands[i].x, z: islands[i].z - 8, type: itemTypes[k] }));
  const last = islands[islands.length - 1];
  return { islands, crystals, sentries, powerups, items, gate: { x: Math.round(last.x * 0.5), z: last.z - 12 } };
}
const CANYON_LAYOUT = { ...generateFixedLayout('aether-drift-canyon', { gapMin: 15, gapMax: 20, spread: 10, golden: 2 }), name: 'Canyon Run', seed: 101 };
const OPEN_LAYOUT = { ...generateFixedLayout('aether-drift-opensky', { gapMin: 28, gapMax: 36, spread: 22, golden: 4 }), name: 'Open Sky', seed: 202 };
const ROTATION = [
  { ...DEFAULT_LAYOUT, name: 'Sky-Isle Salvage', seed: 7 },
  CANYON_LAYOUT,
  OPEN_LAYOUT,
];
let currentLayoutName = 'Sky-Isle Salvage';

function updateSentryVisibility() {
  const n = MODES[currentMode].sentryCount;
  sentries.forEach((s, i) => { s.visible = i < n; });
}

// Push a layout into the pooled scene objects. Called on every run start, so
// it also serves as the per-run reset for crystals/sentries/power-ups.
function applyLayout(layout) {
  currentLayoutName = layout.name || 'Sky-Isle Salvage';
  buildIslands(layout.islands, layout.seed ?? hashString(currentLayoutName));
  GATE_POS.set(layout.gate.x, 4, layout.gate.z);
  if (gateMesh) gateMesh.position.copy(GATE_POS);
  crystalMeshes.forEach((c, i) => {
    const s = layout.crystals[i];
    c.position.set(s.x, s.y, s.z);
    c.userData.taken = false;
    c.userData.gold = !!s.gold;
    c.userData.value = s.gold ? GOLDEN_VALUE : 1;
    c.userData.baseY = s.y;
    c.visible = true;
    const mat = s.gold ? goldCrystalMat : crystalMat;
    c.traverse((n) => { if (n.isMesh) n.material = mat; });
    c.scale.setScalar(s.gold ? 1.18 : 1);
  });
  sentries.forEach((s, i) => {
    const loop = layout.sentries[i % layout.sentries.length];
    s.userData = { ...loop, phase: s.userData.phase ?? Math.random() * Math.PI * 2 };
  });
  pinePool.forEach((p, idx) => {
    const isl = layout.islands[idx % layout.islands.length];
    const k = Math.floor(idx / layout.islands.length);
    if (k >= 3) { p.visible = false; return; }
    p.visible = true;
    const a = idx * 2.1;
    p.position.set(isl.x + Math.cos(a) * isl.r * 0.55, 0, isl.z + Math.sin(a) * isl.r * 0.55);
    p.scale.setScalar(0.8 + (idx % 3) * 0.25);
  });
  pillarPool.forEach((p, idx) => {
    const isl = layout.islands[idx * 2];
    if (!isl) { p.visible = false; return; }
    p.visible = true;
    p.position.set(isl.x - isl.r * 0.4, 0, isl.z + isl.r * 0.3);
  });
  powerupMeshes.forEach((p, i) => {
    const s = layout.powerups[i];
    if (!s) { p.visible = false; return; }
    p.visible = true;
    p.position.set(s.x, 2.6, s.z);
    p.userData = { type: s.type, taken: false, baseY: 2.6 };
    const mat = POWERUP_MATS[s.type];
    p.traverse((n) => { if (n.isMesh) n.material = mat; });
  });
  itemOrbs.forEach((o, i) => {
    const s = (layout.items || [])[i];
    if (!s) { o.visible = false; return; }
    o.visible = true;
    o.position.set(s.x, 2.6, s.z);
    o.userData = { type: s.type, taken: false, respawnT: 0, baseY: 2.6 };
    const mat = ITEM_MATS[s.type];
    o.traverse((n) => { if (n.isMesh) n.material = mat; });
  });
  mines.forEach((m) => { m.active = false; m.mesh.visible = false; });
  placeCats(layout);
  updateSentryVisibility();
}

// --- Cat launchers (kucing pelontar) ----------------------------------------
// Procedural cats sit on mid-course islands next to a tiny catapult and lob
// glowing yarn balls at the nearest racer in range. Ballistic arc with a
// telegraphed wind-up and deliberate inaccuracy, so a dash dodges it. A hit
// calls applyZapHit — identical punishment to a sentry hit. Everything is
// pooled (cats, yarn balls); no per-frame allocations in the update.
const CAT_COLORS = [0xffb454, 0x8a8fa3, 0x5b4a68, 0xf2e3c9, 0x3fbf7f];
const catLaunchers = [];
const yarnBalls = [];
let catToastShown = false;
const _catV = new THREE.Vector3(), _catV2 = new THREE.Vector3();
function buildCatLauncher(colorHex) {
  const g = new THREE.Group();
  const fur = flat(colorHex);
  const dark = flat(0x2b2438);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6), fur);
  body.scale.set(1, 0.85, 1.25); body.position.y = 0.5;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 6), fur);
  head.position.set(0, 1.05, 0.45);
  const earL = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.3, 4), fur);
  earL.position.set(-0.2, 1.38, 0.45);
  const earR = earL.clone(); earR.position.x = 0.2;
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), dark);
  eyeL.position.set(-0.13, 1.1, 0.8);
  const eyeR = eyeL.clone(); eyeR.position.x = 0.13;
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.9, 5), fur);
  tail.position.set(0.35, 0.75, -0.55); tail.rotation.x = -0.7;
  // Catapult: base + swinging arm with a cup.
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 1.1), flat(0x8a5a33));
  base.position.set(0.95, 0.15, 0.3);
  const arm = new THREE.Group();
  arm.position.set(0.95, 0.3, 0.3);
  const armBar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.1, 0.12), flat(0x6e4a2a));
  armBar.position.y = 0.5;
  const cup = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 5), flat(0xff5d8f, { emissive: 0xff5d8f, emissiveIntensity: 0.7 }));
  cup.position.y = 1.05;
  arm.add(armBar, cup);
  arm.rotation.x = 0.9; // loaded position
  g.add(body, head, earL, earR, eyeL, eyeR, tail, base, arm);
  shadowify(g, true, false);
  return { group: g, head, tail, arm, cup, cooldown: 2 + Math.random() * 3, chargeT: 0, targetWho: null, phase: Math.random() * Math.PI * 2 };
}
function buildCats() {
  if (catLaunchers.length) return;
  for (let i = 0; i < CAT_COUNT; i++) {
    const c = buildCatLauncher(CAT_COLORS[i % CAT_COLORS.length]);
    scene.add(c.group);
    catLaunchers.push(c);
  }
  const yarnMat = flat(0xff5d8f, { emissive: 0xff2e7e, emissiveIntensity: 1.9 });
  for (let i = 0; i < YARN_POOL; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), yarnMat);
    m.visible = false;
    scene.add(m);
    yarnBalls.push({ mesh: m, vel: new THREE.Vector3(), active: false, trailT: 0 });
  }
}
function placeCats(layout) {
  buildCats();
  const rng = mulberry32((layout.seed ?? 7) + 999);
  const idxs = layout.islands.map((_, i) => i).filter((i) => i > 0);
  for (let i = idxs.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [idxs[i], idxs[j]] = [idxs[j], idxs[i]]; }
  catLaunchers.forEach((c, k) => {
    const isl = layout.islands[idxs[k % idxs.length]];
    const a = rng() * Math.PI * 2;
    c.group.position.set(isl.x + Math.cos(a) * isl.r * 0.45, 0, isl.z + Math.sin(a) * isl.r * 0.45);
    c.group.rotation.y = rng() * Math.PI * 2;
    c.cooldown = 2.5 + rng() * 3.5;
    c.chargeT = 0; c.targetWho = null;
    c.arm.rotation.x = 0.9;
  });
  yarnBalls.forEach((b) => { b.active = false; b.mesh.visible = false; });
  catToastShown = false;
}
function catFireInterval() {
  const scale = currentMode === 'calm' ? 1.6 : currentMode === 'tempest' ? 0.75 : 1;
  return (CAT_FIRE_MIN + Math.random() * (CAT_FIRE_MAX - CAT_FIRE_MIN)) * scale;
}
function launchYarn(cat, who) {
  const ball = yarnBalls.find((b) => !b.active);
  if (!ball) return;
  const from = _catV.set(cat.group.position.x, 1.5, cat.group.position.z);
  const tp = racerPos(who);
  const vel = who === 'player' ? velocity : who.vel;
  const dist = from.distanceTo(tp);
  const T = Math.max(0.55, dist / YARN_SPEED);
  // Lead the target a little, then add deliberate inaccuracy: dodgeable.
  _catV2.copy(tp).addScaledVector(vel, T * 0.6);
  _catV2.x += (Math.random() - 0.5) * 5;
  _catV2.z += (Math.random() - 0.5) * 5;
  ball.mesh.position.copy(from);
  ball.vel.set((_catV2.x - from.x) / T, (_catV2.y - from.y) / T + 0.5 * YARN_GRAVITY * T, (_catV2.z - from.z) / T);
  ball.active = true; ball.trailT = 0;
  ball.mesh.visible = true;
  cat.arm.rotation.x = -0.9; // arm snaps forward on launch
  sfx.launch();
  if (!catToastShown) { catToastShown = true; showToast('CAT LAUNCHER!', '#ff9ac0'); }
}
function updateCatLaunchers(dt, t) {
  if (!catLaunchers.length) return;
  const racers = gameMode === 'race' ? ['player', ...rivals] : ['player'];
  for (const cat of catLaunchers) {
    // Idle life: tail sway, occasional head twitch.
    cat.tail.rotation.z = Math.sin(t * 2.2 + cat.phase) * 0.35;
    cat.head.rotation.y = Math.sin(t * 0.7 + cat.phase * 3) * 0.3;
    if (cat.arm.rotation.x < 0.9) cat.arm.rotation.x = Math.min(0.9, cat.arm.rotation.x + dt * 1.8); // reload
    if (!state.running) continue;
    if (cat.chargeT > 0) {
      cat.chargeT -= dt;
      if (cat.targetWho) {
        const tp = racerPos(cat.targetWho);
        cat.group.rotation.y = Math.atan2(tp.x - cat.group.position.x, tp.z - cat.group.position.z);
      }
      cat.cup.material.emissiveIntensity = 0.7 + Math.sin(t * 24) * 0.6; // telegraph flash
      if (cat.chargeT <= 0) {
        cat.cup.material.emissiveIntensity = 0.7;
        if (cat.targetWho) launchYarn(cat, cat.targetWho);
        cat.targetWho = null;
        cat.cooldown = catFireInterval();
      }
      continue;
    }
    cat.cooldown -= dt;
    if (cat.cooldown > 0) continue;
    // Pick the nearest racer in range (game-ai: cheap perceive step).
    let best = null, bd = MODES[currentMode].catRange || CAT_RANGE;
    for (const who of racers) {
      const d = racerPos(who).distanceTo(cat.group.position);
      if (d < bd) { bd = d; best = who; }
    }
    if (best) {
      cat.targetWho = best;
      cat.chargeT = CAT_TELEGRAPH;
      sfx.charge();
    } else {
      cat.cooldown = 0.6; // re-check soon, no target yet
    }
  }
  // Yarn ballistics + hits.
  for (const ball of yarnBalls) {
    if (!ball.active) continue;
    ball.vel.y -= YARN_GRAVITY * dt;
    ball.mesh.position.addScaledVector(ball.vel, dt);
    ball.mesh.rotation.x += dt * 6;
    ball.trailT -= dt;
    if (ball.trailT <= 0) { ball.trailT = 0.05; spawnBurst(ball.mesh.position, 0xff5d8f, 1, 0.4, 0.3); }
    if (ball.mesh.position.y < 0.2) { // ground/island splash
      spawnBurst(ball.mesh.position, 0xff9ac0, 6, 2, 0.35);
      ball.active = false; ball.mesh.visible = false;
      continue;
    }
    for (const who of racers) {
      if (racerPos(who).distanceTo(ball.mesh.position) < YARN_HIT_R) {
        if (applyZapHit(who, ball.mesh.position)) {
          spawnBurst(ball.mesh.position, 0xff5d8f, 10, 3.5, 0.45);
          ball.active = false; ball.mesh.visible = false;
        }
        break;
      }
    }
  }
}

// --- Rival AI skiffs ----------------------------------------------------------
// Layered per the game-ai skill: perceive/decide on a 5 Hz timer (nearest
// unclaimed crystal, goldens weighted by skill), steer every frame with
// priority truncation (sentry repulsion spends the force budget first, then
// seek + wander), plus an anti-stuck guard that retargets after 2 s without
// closing distance. Rivals cruise at crystal altitude, which keeps them clear
// of the islands below.
const RIVAL_DEFS = [
  { name: 'Vex', color: 0xff3fd8, css: '#ff3fd8', speed: 10.8, skill: 0.9 },
  { name: 'Moss', color: 0x9be15d, css: '#9be15d', speed: 10.6, skill: 0.9 },
];
const rivals = [];
function createRivals(skiffProto) {
  RIVAL_DEFS.forEach((def, i) => {
    const group = new THREE.Group();
    group.rotation.order = 'YXZ';
    const model = skiffProto.clone();
    const mat = flat(def.color, { emissive: def.color, emissiveIntensity: 0.25 });
    model.traverse((n) => { if (n.isMesh) { n.material = mat; n.castShadow = true; } });
    group.add(model);
    group.position.set(i === 0 ? -5 : 5, 2.4, 7);
    scene.add(group);
    rivals.push({
      ...def, group, mat, vel: new THREE.Vector3(), crystals: 0,
      target: null, retargetT: 0.1 + i * 0.1, wanderPhase: Math.random() * Math.PI * 2,
      stuckT: 0, lastDist: Infinity, boostT: 0, turnSmooth: 0,
      item: null, itemT: 0, slowT: 0, turboT: 0,
      paralyzeT: 0, knockT: 0, invulnT: 0, sparkT: 0, knockVel: new THREE.Vector3(),
    });
  });
}
function rivalPickTarget(r) {
  let best = null, bestScore = Infinity, second = null, secondScore = Infinity;
  for (const c of crystalMeshes) {
    if (c.userData.taken) continue;
    let score = r.group.position.distanceTo(c.position) - (c.userData.gold ? 14 * r.skill : 0);
    // Spread out: if the other rival is already heading for this crystal and
    // is closer, prefer a different one instead of losing the same race.
    for (const o of rivals) {
      if (o !== r && o.target === c && o.group.position.distanceTo(c.position) < r.group.position.distanceTo(c.position)) score += 18;
    }
    if (score < bestScore) { second = best; secondScore = bestScore; best = c; bestScore = score; }
    else if (score < secondScore) { second = c; secondScore = score; }
  }
  // Lower-skill rivals sometimes settle for the second-best crystal.
  if (second && Math.random() > r.skill) return second;
  return best;
}
const _rv = new THREE.Vector3();
// Sentry collision response shared by player and rivals: damped knockback
// impulse away from the sentry + paralyze + post-stun i-frames. The impulse
// integrates in the movement step and is clamped to the course bounds by the
// existing position clamps, so it can never push a ship out of the course.
function applySentryKnock(pos, sentryPos, outVel) {
  outVel.copy(pos).sub(sentryPos).setY(0);
  if (outVel.lengthSq() < 0.0001) outVel.set(0, 0, 1); // degenerate overlap: push back toward start
  outVel.normalize().multiplyScalar(KNOCK_V0);
}
// Shared zap bundle: sentry contact AND cat-launcher yarn hits both call
// this, so the punishment is identical (shield cost + 5-unit knockback +
// paralyze + post-stun i-frames + feedback). Returns true if a hit landed.
function applyZapHit(who, fromPos) {
  const para = MODES[currentMode].paralyze;
  if (who === 'player') {
    if (state.invulnerable > 0 || !state.running) return false;
    state.shields--;
    state.comboChain = 0; state.comboTimer = 0; state.comboMult = 1; // a hit breaks the chain
    state.dashT = 0; // cancel any active dash burst
    state.paralyzeT = para;
    state.invulnerable = para + IFRAMES_AFTER; // stun + post-stun i-frames
    state.knockT = KNOCKBACK_TIME;
    applySentryKnock(skiff.position, fromPos, knockVel);
    velocity.set(0, 0, 0); // thrust dies; only the impulse moves the ship
    updateHud();
    // Game-feel bundle (medium-large tier): hit-stop + trauma shake +
    // red edge flash + zap + sparks, all on the one impact event.
    hitStop(0.08);
    addTrauma(0.55); edgeFlash(FLASH_RED, 0.85);
    sfx.zap(); sfx.hit();
    spawnBurst(skiff.position, 0x9be7ff, 14, 4, 0.5);
    spawnBurst(skiff.position, PALETTE.sentryEye, 8, 3.5, 0.45);
    showToast('PARALYZED!', '#9be7ff');
    pulseHud('shields');
    if (state.shields <= 0) endRun(false);
    return true;
  }
  const r = who;
  if (r.invulnT > 0) return false;
  r.paralyzeT = para;
  r.invulnT = para + IFRAMES_AFTER;
  r.knockT = KNOCKBACK_TIME;
  applySentryKnock(r.group.position, fromPos, r.knockVel);
  r.vel.set(0, 0, 0);
  r.retargetT = 0; // re-decide cleanly after recovery (game-ai)
  spawnBurst(r.group.position, 0x9be7ff, 10, 3.5, 0.4);
  return true;
}
function updateRivals(dt) {
  const mode = MODES[currentMode];
  for (const r of rivals) {
    r.slowT = Math.max(0, r.slowT - dt);
    r.turboT = Math.max(0, r.turboT - dt);
    r.invulnT = Math.max(0, r.invulnT - dt);
    // Sentry collision (fairness: rivals get the same knockback + paralyze).
    if (r.invulnT === 0) {
      for (const s of sentries) {
        if (!s.visible) continue;
        if (s.position.distanceTo(r.group.position) < 2.0) { applyZapHit(r, s.position); break; }
      }
    }
    if (r.paralyzeT > 0) {
      // Paralyzed: no steering, no items; drift to a stop under the impulse.
      r.paralyzeT = Math.max(0, r.paralyzeT - dt);
      if (r.knockT > 0) {
        r.knockT = Math.max(0, r.knockT - dt);
        r.group.position.addScaledVector(r.knockVel, dt);
        r.knockVel.multiplyScalar(Math.exp(-KNOCK_DAMP * dt));
      }
      r.vel.lerp(_rv.set(0, 0, 0), 1 - Math.exp(-3 * dt));
      r.group.position.addScaledVector(r.vel, dt);
      r.sparkT -= dt;
      if (r.sparkT <= 0) { r.sparkT = 0.1; spawnBurst(r.group.position, 0x9be7ff, 3, 2.2, 0.3); }
      if (r.mat) r.mat.emissiveIntensity = 0.25 + (Math.sin(clock.elapsedTime * 30) > 0 ? 0.9 : 0);
      r.group.position.x = THREE.MathUtils.clamp(r.group.position.x, -42, 42);
      r.group.position.z = THREE.MathUtils.clamp(r.group.position.z, -196, 12);
      r.group.visible = r.paralyzeT > 0 || r.invulnT === 0 || (Math.floor(clock.elapsedTime * 10) % 2 === 0);
      continue;
    }
    if (r.mat) r.mat.emissiveIntensity = 0.25;
    r.group.visible = r.invulnT === 0 || (Math.floor(clock.elapsedTime * 10) % 2 === 0);
    // Item use: checked twice a second, fired when it actually helps.
    r.itemT -= dt;
    if (r.item && r.itemT <= 0) {
      r.itemT = 0.5;
      const opps = opponentsOf(r);
      const lead = leaderOf(opps);
      const behindBy = racerCrystals(lead) - r.crystals;
      if (r.item === 'shock' && behindBy >= 2) useItem(r);
      else if (r.item === 'snatch' && behindBy >= 1 && racerCrystals(lead) >= 2) useItem(r);
      else if (r.item === 'turbo' && behindBy >= 2) useItem(r);
      else if (r.item === 'mine' && opps.some((o) => racerPos(o).distanceTo(r.group.position) < 9 && racerPos(o).z > r.group.position.z)) useItem(r);
    }
    r.retargetT -= dt;
    if (r.retargetT <= 0 || (r.target && r.target.userData.taken)) {
      r.target = rivalPickTarget(r);
      r.retargetT = 0.2;
      r.lastDist = Infinity; r.stuckT = 0;
    }
    let targetPos = r.target ? r.target.position : GATE_POS;
    if (!r.item) {
      const orb = nearestOrb(r.group.position, 12);
      if (orb) targetPos = orb.position; // detour to grab an item orb
    }
    _rv.copy(targetPos).sub(r.group.position);
    const dist = _rv.length();
    if (dist < r.lastDist - 0.05) r.stuckT = 0; else r.stuckT += dt;
    r.lastDist = dist;
    if (r.stuckT > 2) { r.target = rivalPickTarget(r); r.boostT = 0.8; r.stuckT = 0; r.lastDist = Infinity; }
    r.boostT = Math.max(0, r.boostT - dt);
    const speed = r.speed * mode.rivalSpeed * (r.boostT > 0 ? 1.5 : 1) * (r.turboT > 0 ? TURBO_MULT : 1) * (r.slowT > 0 ? SLOW_MULT : 1);
    _rv.normalize().multiplyScalar(speed);
    r.wanderPhase += dt * 1.7;
    _rv.x += Math.sin(r.wanderPhase) * 1.6 * (1.3 - r.skill);
    _rv.z += Math.cos(r.wanderPhase * 0.8) * 1.2 * (1.3 - r.skill);
    for (const s of sentries) {
      if (!s.visible) continue;
      const d = r.group.position.distanceTo(s.position);
      if (d < 5 && d > 0.01) _rv.add(tmpV.copy(r.group.position).sub(s.position).setY(0).normalize().multiplyScalar((5 - d) * 3));
    }
    r.vel.lerp(_rv, 1 - Math.exp(-2.2 * dt));
    r.group.position.addScaledVector(r.vel, dt);
    if (state.windX !== 0) r.group.position.x += state.windX * dt; // Storm Gust
    const cruiseY = (r.target ? r.target.position.y : 3) + Math.sin(clock.elapsedTime * 1.6 + r.wanderPhase) * 0.25;
    r.group.position.y += (cruiseY - r.group.position.y) * (1 - Math.exp(-2 * dt));
    r.group.position.x = THREE.MathUtils.clamp(r.group.position.x, -42, 42);
    r.group.position.z = THREE.MathUtils.clamp(r.group.position.z, -196, 12);
    if (r.vel.lengthSq() > 0.5) {
      const targetYaw = Math.atan2(r.vel.x, r.vel.z);
      let dy = targetYaw - r.group.rotation.y;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      r.turnSmooth += (dy - r.turnSmooth) * (1 - Math.exp(-5 * dt));
      r.group.rotation.y += r.turnSmooth * Math.min(1, dt * 3);
      r.group.rotation.z += (-r.turnSmooth * 0.5 - r.group.rotation.z) * (1 - Math.exp(-5 * dt));
    }
    if (r.target && !r.target.userData.taken && r.group.position.distanceTo(r.target.position) < 2.2) {
      collectCrystal(r.target, r);
    }
    if (!r.item) {
      const orb = nearestOrb(r.group.position, 2.4);
      if (orb && grantItem(r, orb.userData.type)) {
        orb.userData.taken = true; orb.visible = false; orb.userData.respawnT = ITEM_RESPAWN;
      }
    }
  }
  // Separation so the two rivals don't fly through each other.
  if (rivals.length === 2) {
    const a = rivals[0].group.position, b = rivals[1].group.position;
    const d = a.distanceTo(b);
    if (d < 3 && d > 0.01) {
      _rv.copy(a).sub(b).setY(0).normalize().multiplyScalar((3 - d) * 0.5);
      a.add(_rv); b.sub(_rv);
    }
  }
}

// Shared pickup: the player gets combo scoring, rivals just bank the value.
function collectCrystal(c, who) {
  c.userData.taken = true; c.visible = false;
  const value = c.userData.value || 1;
  if (who === 'player') {
    state.crystals += value;
    state.playerMeshes++;
    state.comboChain = state.comboTimer > 0 ? state.comboChain + 1 : 1;
    state.comboTimer = COMBO_WINDOW;
    const mult = COMBO_MULTS[Math.min(state.comboChain, COMBO_MULTS.length) - 1];
    state.comboMult = mult;
    state.maxComboMult = Math.max(state.maxComboMult, mult);
    state.score += 100 * value * mult;
    spawnBurst(c.position, c.userData.gold ? 0xffd24a : PALETTE.crystal, c.userData.gold ? 18 : 10, 3.2, 0.5);
    spawnFloater(c.position, `+${value}`, c.userData.gold ? '#ffd24a' : '#aef7ff', c.userData.gold);
    pulseHud('crystals'); pulseHud('score');
    if (c.userData.gold) { showToast('GOLDEN CRYSTAL +3!', '#ffd24a'); sfx.gold(); }
    else { if (mult > 1) showToast(`COMBO ×${mult}`, '#54f2ff'); sfx.pickup(mult); }
  } else {
    who.crystals += value;
    spawnBurst(c.position, who.color, 8, 3, 0.45);
    who.target = null; who.retargetT = 0;
  }
  updateHud();
  const fsKey = who === 'player' ? 'player' : who.name;
  const fsTotal = who === 'player' ? state.crystals : who.crystals;
  if (fsTotal >= 12 && !finalStretchAnnounced.has(fsKey)) {
    finalStretchAnnounced.add(fsKey);
    showToast(who === 'player' ? 'FINAL STRETCH!' : `FINAL STRETCH — ${who.name}!`, '#ffd98a');
  }
}

// --- Item effects -----------------------------------------------------------
// `who` is 'player' or a rival object. Effects resolve opponents explicitly.
function racerPos(who) { return who === 'player' ? skiff.position : who.group.position; }
function racerCrystals(who) { return who === 'player' ? state.crystals : who.crystals; }
function addCrystals(who, delta) {
  if (who === 'player') state.crystals = Math.max(0, state.crystals + delta);
  else who.crystals = Math.max(0, who.crystals + delta);
}
function applySlow(who, secs) {
  if (who === 'player') {
    state.slowT = Math.max(state.slowT, secs);
    showToast('SLOWED!', '#ff9ac0'); addTrauma(0.25);
  } else who.slowT = Math.max(who.slowT, secs);
}
function opponentsOf(who) {
  if (gameMode !== 'race') return who === 'player' ? [] : ['player'];
  return who === 'player' ? rivals.slice() : ['player', ...rivals.filter((r) => r !== who)];
}
function leaderOf(list) { return list.reduce((best, w) => (racerCrystals(w) > racerCrystals(best) ? w : best), list[0]); }
function grantItem(who, type) {
  if (who === 'player') {
    if (state.item) return false;
    state.item = type;
    showToast(ITEM_DEFS[type].name.toUpperCase() + '!', ITEM_DEFS[type].css);
    sfx.itemGet();
  } else {
    if (who.item) return false;
    who.item = type;
  }
  updateHud();
  return true;
}
function useItem(who) {
  const type = who === 'player' ? state.item : who.item;
  if (!type) return;
  if (who === 'player') state.item = null; else who.item = null;
  const pos = racerPos(who);
  const opps = opponentsOf(who);
  if (type === 'shock') {
    opps.forEach((o) => applySlow(o, SLOW_TIME));
    spawnBurst(pos, ITEM_DEFS.shock.color, 26, 5, 0.6);
    if (who === 'player') { showToast('SHOCKWAVE!', ITEM_DEFS.shock.css); sfx.shock(); }
  } else if (type === 'snatch') {
    const target = leaderOf(opps);
    if (target && racerCrystals(target) > 0) {
      addCrystals(target, -1); addCrystals(who, 1);
      spawnBurst(racerPos(target), ITEM_DEFS.snatch.color, 14, 3.5, 0.5);
      if (who === 'player') { showToast('SNATCHED +1!', ITEM_DEFS.snatch.css); sfx.snatch(); }
      if (target === 'player') { showToast('SNATCHED FROM YOU!', ITEM_DEFS.snatch.css); sfx.snatch(); }
    } else if (who === 'player') showToast('NOTHING TO SNATCH', '#ffffff');
  } else if (type === 'mine') {
    const m = mines.find((x) => !x.active);
    if (m) {
      m.active = true; m.owner = who; m.armT = 1; m.life = 20;
      m.mesh.position.copy(pos); m.mesh.position.y = 2.2; m.mesh.visible = true;
      spawnBurst(pos, ITEM_DEFS.mine.color, 8, 2, 0.4);
    }
    if (who === 'player') { showToast('MINE DROPPED', ITEM_DEFS.mine.css); sfx.itemGet(); }
  } else if (type === 'turbo') {
    if (who === 'player') { state.turboT = TURBO_TIME; showToast('TURBO!', ITEM_DEFS.turbo.css); sfx.turbo(); }
    else who.turboT = TURBO_TIME;
    spawnBurst(pos, ITEM_DEFS.turbo.color, 16, 4, 0.5);
  }
  updateHud();
}
function nearestOrb(pos, maxDist) {
  let best = null, bd = maxDist;
  for (const o of itemOrbs) {
    if (o.userData.taken || !o.visible) continue;
    const d = o.position.distanceTo(pos);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}
function updateMines(dt) {
  for (const m of mines) {
    if (!m.active) continue;
    m.armT = Math.max(0, m.armT - dt);
    m.life -= dt;
    if (m.life <= 0) { m.active = false; m.mesh.visible = false; continue; }
    m.core.scale.setScalar(1 + Math.sin(clock.elapsedTime * 6) * 0.18);
    if (m.armT > 0) continue;
    for (const who of (gameMode === 'race' ? ['player', ...rivals] : ['player'])) {
      if (racerPos(who).distanceTo(m.mesh.position) < 2.3) {
        m.active = false; m.mesh.visible = false;
        spawnBurst(m.mesh.position, ITEM_DEFS.mine.color, 22, 5, 0.6);
        applySlow(who, 3);
        if (who === 'player') { addTrauma(0.45); edgeFlash(FLASH_RED, 0.7); sfx.mine(); showToast('MINE HIT!', ITEM_DEFS.mine.css); }
        break;
      }
    }
  }
}

const ACHIEVEMENTS = {
  perfect: { name: 'Perfect Run', desc: 'Win with all 3 shields' },
  speed: { name: 'Speed Demon', desc: 'Finish with 60s+ to spare' },
  haul: { name: 'Full Haul', desc: 'Collect every crystal' },
  combo: { name: 'Combo King', desc: 'Reach a ×5 combo' },
  champion: { name: 'Champion', desc: 'Beat both rivals' },
};

async function buildAssets() {
  const [skiffModel, crystalProto, sentryProto, pineProto, pillarProto, gateModel] = await Promise.all([
    loadModel('models/skiff.glb', fallbackSkiff, PALETTE.wood, { target: 2.6, alignLongAxisZ: true }),
    loadModel('models/crystal.glb', fallbackCrystal, PALETTE.crystal, { target: 1.9, matOpts: { emissive: 0x18c8e8, emissiveIntensity: 1.4 } }),
    loadModel('models/sentry.glb', fallbackSentry, PALETTE.sentry, { target: 1.6, matOpts: { metalness: 0.5, roughness: 0.4 } }),
    loadModel('models/pine.glb', fallbackPine, PALETTE.pine, { target: 2.9, ground: true }),
    loadModel('models/pillar.glb', fallbackPillar, PALETTE.stone, { target: 2.4, ground: true }),
    loadModel('models/gate.glb', fallbackGate, PALETTE.stone, { target: 7.2, matOpts: { emissive: 0xffb84d, emissiveIntensity: 1.0 } }),
  ]);
  skiff.add(skiffModel);
  playerModel = skiffModel;
  createRivals(skiffModel);
  // One shared crystal material so golden tinting is a per-mesh swap.
  crystalProtoRef = crystalProto;
  crystalProto.traverse((n) => { if (n.isMesh) n.material = crystalMat; });
  for (let i = 0; i < CRYSTAL_TOTAL; i++) {
    const c = crystalProto.clone();
    c.userData = { taken: false, gold: false, value: 1, baseY: 2.4 };
    scene.add(c); crystalMeshes.push(c);
  }
  for (let i = 0; i < 5; i++) { // pool of 5; modes use 4 or 5
    const s = sentryProto.clone();
    s.userData = { cx: 0, cz: -60, r: 10, speed: 0.5, phase: Math.random() * Math.PI * 2 };
    scene.add(s); sentries.push(s);
  }
  for (let i = 0; i < 24; i++) { const p = pineProto.clone(); scene.add(p); pinePool.push(p); }
  for (let i = 0; i < 8; i++) { const p = pillarProto.clone(); scene.add(p); pillarPool.push(p); }
  for (let i = 0; i < 4; i++) {
    const p = crystalProto.clone();
    p.scale.setScalar(0.8);
    p.userData = { type: 'magnet', taken: false, baseY: 2.6 };
    scene.add(p); powerupMeshes.push(p);
  }
  gateMesh = gateModel;
  scene.add(gateMesh);
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), ITEM_MATS.turbo);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.09, 8, 20), ITEM_MATS.turbo);
    ring.rotation.x = Math.PI / 2.4;
    shadowify(g, true, false);
    g.add(core, ring);
    g.userData = { type: 'turbo', taken: false, respawnT: 0, baseY: 2.6 };
    scene.add(g); itemOrbs.push(g);
  }
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), flat(0x3a3a44, { metalness: 0.5, roughness: 0.4 }));
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), flat(0xff4444, { emissive: 0xff2222, emissiveIntensity: 2 }));
    g.add(body, core);
    g.visible = false;
    scene.add(g);
    mines.push({ mesh: g, core, active: false, owner: null, armT: 0, life: 0 });
  }
  applyLayout(DEFAULT_LAYOUT);
  applySkin();
}

// --- Input ------------------------------------------------------------------
const keys = {};
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Space') e.preventDefault();
  if (e.code === 'KeyE' && state.running && state.item && state.paralyzeT <= 0) useItem('player');
});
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
  joy.addEventListener('touchcancel', () => { joyVec.x = 0; joyVec.y = 0; setKnob(0, 0); });
  const db = document.getElementById('dashBtn');
  db.addEventListener('touchstart', (e) => { touchDash = true; e.preventDefault(); }, { passive: false });
  db.addEventListener('touchend', () => { touchDash = false; });
  db.addEventListener('touchcancel', () => { touchDash = false; });
  const ib = document.getElementById('itemBtn');
  if (ib) ib.addEventListener('touchstart', (e) => { if (state.running && state.item && state.paralyzeT <= 0) useItem('player'); e.preventDefault(); }, { passive: false });
}

// --- HUD / flow -------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const hudCache = { score: -1, crystals: -1, time: -1, shields: -1, combo: -1, comboPct: -1, stYou: -1, stA: -1, stB: -1, fx: '', item: '', dashPct: -1, event: '' };
function updateHud() {
  // Only touch the DOM when a displayed value actually changed.
  if (hudCache.score !== state.score) { hudCache.score = state.score; $('score').textContent = state.score; }
  if (hudCache.crystals !== state.crystals) { hudCache.crystals = state.crystals; $('crystals').textContent = `${state.crystals} / ${CRYSTAL_VALUE_TOTAL}`; }
  const tLeft = gameMode === 'race' ? Math.max(0, Math.ceil(state.timeLeft)) : Math.floor(state.elapsed);
  if (hudCache.time !== tLeft) { hudCache.time = tLeft; $('time').textContent = tLeft; }
  if (hudCache.shields !== state.shields) {
    hudCache.shields = state.shields;
    $('shields').textContent = '◆'.repeat(Math.max(0, state.shields)) + '◇'.repeat(3 - Math.max(0, state.shields));
  }
  if (hudCache.combo !== state.comboMult) { hudCache.combo = state.comboMult; $('combo').textContent = `×${state.comboMult}`; }
  const pct = Math.round(Math.max(0, state.comboTimer) / COMBO_WINDOW * 100);
  if (hudCache.comboPct !== pct) { hudCache.comboPct = pct; $('comboFill').style.transform = `scaleX(${pct / 100})`; }
  if (hudCache.stYou !== state.crystals) { hudCache.stYou = state.crystals; $('stYou').textContent = state.crystals; }
  const ra = rivals[0] ? rivals[0].crystals : 0, rb = rivals[1] ? rivals[1].crystals : 0;
  if (hudCache.stA !== ra) { hudCache.stA = ra; $('stA').textContent = ra; }
  if (hudCache.stB !== rb) { hudCache.stB = rb; $('stB').textContent = rb; }
  const evEl = $('eventLine');
  if (evEl) {
    const evText = state.activeEvent
      ? `${EVENT_DEFS[state.activeEvent].name} ${Math.ceil(state.activeEventT)}s`
      : (state.running ? `Next event ${Math.ceil(state.nextEventT)}s` : '');
    if (hudCache.event !== evText) { hudCache.event = evText; evEl.textContent = evText; evEl.style.color = state.activeEvent ? EVENT_DEFS[state.activeEvent].css : '#cbb8ff'; }
  }
  const fxParts = [];
  if (state.paralyzeT > 0) fxParts.push(`⚡PARALYZED ${state.paralyzeT.toFixed(1)}s`);
  if (state.magnetT > 0) fxParts.push(`MAGNET ${Math.ceil(state.magnetT)}s`);
  if (state.freezeT > 0) fxParts.push(`FREEZE ${Math.ceil(state.freezeT)}s`);
  if (state.turboT > 0) fxParts.push(`TURBO ${Math.ceil(state.turboT)}s`);
  if (state.slowT > 0) fxParts.push(`SLOWED ${Math.ceil(state.slowT)}s`);
  const fx = fxParts.join(' · ');
  if (hudCache.fx !== fx) { hudCache.fx = fx; $('fx').textContent = fx; }
  const itemName = state.item ? ITEM_DEFS[state.item].name : '—';
  if (hudCache.item !== itemName) {
    hudCache.item = itemName;
    const el = $('item');
    el.textContent = itemName;
    el.style.color = state.item ? ITEM_DEFS[state.item].css : '';
    const ib = $('itemBtn');
    if (ib) ib.classList.toggle('hasItem', !!state.item);
  }
  const dashFrac = state.dashCd > 0 ? 1 - state.dashCd / (DASH_TIME + DASH_CD) : 1;
  const dashPct = Math.round(dashFrac * 100);
  if (hudCache.dashPct !== dashPct) {
    hudCache.dashPct = dashPct;
    $('dashFill').style.transform = `scaleX(${dashFrac})`;
    const db = $('dashBtn');
    if (db) db.style.setProperty('--cd', dashFrac.toFixed(2));
  }
}
function pulseHud(id) {
  if (REDUCED_MOTION) return;
  const el = $(id); if (!el) return;
  el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse');
}
let toastT = 0;
function showToast(text, color = '#fff') {
  const el = $('toast'); if (!el) return;
  el.textContent = text; el.style.color = color; el.style.opacity = '1';
  toastT = 1.6;
}
function endRun(won) {
  state.running = false;
  state.finishPending = false; // leave slow-mo with the run
  endEvent();
  if (gameMode === 'survival') state.score += Math.floor(state.elapsed) * 10;
  else if (won) state.score += Math.ceil(state.timeLeft) * 10;
  const racers = [
    { name: 'You', crystals: state.crystals, css: '#ffb454' },
    ...rivals.map((r) => ({ name: r.name, crystals: r.crystals, css: r.css })),
  ].sort((a, b) => b.crystals - a.crystals);
  const playerRank = racers.findIndex((r) => r.name === 'You') + 1;
  const beatRivals = rivals.every((r) => state.crystals > r.crystals);
  const earned = [];
  if (won && state.shields === 3) earned.push('perfect');
  if (won && state.timeLeft >= 60) earned.push('speed');
  if (state.playerMeshes >= CRYSTAL_TOTAL) earned.push('haul');
  if (state.maxComboMult >= 5) earned.push('combo');
  if (beatRivals) earned.push('champion');
  const newly = earned.filter((id) => !save.achievements.includes(id));
  newly.forEach((id) => save.achievements.push(id));
  const boardKey = isDaily ? 'daily' : (gameMode === 'race' ? currentMode : gameMode);
  const isBest = recordScore(boardKey, { score: state.score, crystals: state.crystals, date: todayKey() });
  if (isDaily && state.score > save.dailyBest.score) save.dailyBest = { date: todayKey(), score: state.score };
  if (gameMode === 'timetrial' && won && (save.bestTime === null || state.elapsed < save.bestTime)) save.bestTime = state.elapsed;
  persistSave();
  const rows = racers.map((r, i) => `<tr${r.name === 'You' ? ' class="you"' : ''}><td>${i + 1}.</td><td><span class="dot" style="background:${r.css}"></span>${r.name}</td><td>${r.crystals}</td></tr>`).join('');
  const topRows = save.best[boardKey].map((e, i) => `<tr><td>${i + 1}.</td><td>${e.score}</td><td>${e.crystals}◆</td><td>${e.date || ''}</td></tr>`).join('');
  const achHtml = newly.length
    ? `<p class="achTitle">🏅 New achievement${newly.length > 1 ? 's' : ''}!</p>` + newly.map((id) => `<p class="ach"><b>${ACHIEVEMENTS[id].name}</b> — ${ACHIEVEMENTS[id].desc}</p>`).join('')
    : '';
  const verdict = gameMode === 'timetrial'
    ? (won ? `⏱ Finished in ${state.elapsed.toFixed(1)}s${save.bestTime ? ` · best ${save.bestTime.toFixed(1)}s` : ''}` : 'Time Trial incomplete — reach the gate with 8+ crystals.')
    : gameMode === 'survival'
      ? `🛡 Survived ${Math.floor(state.elapsed)}s with ${state.crystals} crystals.`
      : (beatRivals ? '🏆 You beat both rivals!' : (playerRank === 1 ? 'Dead heat at the top!' : `${racers[0].name} takes this run.`));
  const msg = $('msg');
  msg.innerHTML = `<h1>${won ? 'RUN COMPLETE' : 'RUN OVER'}</h1>
    <p class="verdict">${verdict}</p>
    <p>Score <b>${state.score}</b>${isBest ? ' <span class="newbest">NEW BEST!</span>' : ''} · Crystals ${state.crystals}/${CRYSTAL_VALUE_TOTAL} · ${currentLayoutName}</p>
    ${gameMode === 'race' ? `<table class="resTable"><tr><th colspan="3">Standings</th></tr>${rows}</table>` : ''}
    ${achHtml}
    <table class="resTable"><tr><th colspan="4">${isDaily ? 'Daily' : (gameMode === 'race' ? MODES[currentMode].label : GAME_MODES[gameMode].label)} top 5</th></tr>${topRows}</table>
    <div class="btnRow"><button data-action="again">Play again</button><button data-action="title" class="ghost">Change mode</button></div>`;
  msg.classList.remove('hidden');
}
function startRun(modeKey = currentMode, daily = false, gm = 'race') {
  ensureAudio();
  currentMode = MODES[modeKey] ? modeKey : 'storm';
  gameMode = GAME_MODES[gm] ? gm : 'race';
  isDaily = daily;
  const layout = daily ? { ...generateDailyLayout(todayKey()), name: 'Daily Course', seed: hashString(todayKey()) } : ROTATION[save.runCount % ROTATION.length];
  applyLayout(layout);
  save.runCount++; persistSave();
  rivals.forEach((r) => { r.group.visible = gameMode === 'race'; });
  const stEl = $('standings');
  if (stEl) stEl.style.display = gameMode === 'race' ? '' : 'none';
  updateSkyShift(0);
  applyVisibility(currentMode);
  state.running = true; state.score = 0; state.crystals = 0; state.playerMeshes = 0; state.shields = 3;
  state.timeLeft = MODES[currentMode].time; state.invulnerable = 0;
  state.dashT = 0; state.dashCd = 0; state.turboT = 0; state.slowT = 0; state.item = null;
  state.finishPending = false; state.finishWon = false; state.finishRealT = 0;
  state.elapsed = 0; state.eventIdx = 0; state.nextEventT = EVENT_INTERVAL;
  state.activeEvent = null; state.activeEventT = 0; state.windX = 0; state.wasLeading = false;
  rushCrystals.forEach((c) => { c.userData.taken = true; c.visible = false; });
  finalStretchAnnounced.clear();
  showToast(`${currentLayoutName.toUpperCase()} · ${MODES[currentMode].label.toUpperCase()} — ${fogByMode[currentMode].label}`, '#ffd98a');
  camera.fov = 60; camera.updateProjectionMatrix();
  state.comboChain = 0; state.comboTimer = 0; state.comboMult = 1; state.maxComboMult = 1;
  state.magnetT = 0; state.freezeT = 0;
  state.paralyzeT = 0; state.knockT = 0; state.sparkT = 0; knockVel.set(0, 0, 0);
  hitStopT = 0; skiff.visible = true; setParalyzeTint(false);
  skiff.position.set(0, 2.2, 4); skiff.rotation.set(0, Math.PI, 0);
  velocity.set(0, 0, 0); turnSmooth = 0;
  rivals.forEach((r, i) => {
    r.crystals = 0; r.target = null; r.retargetT = 0.1 + i * 0.1; r.vel.set(0, 0, 0);
    r.group.position.set(i === 0 ? -5 : 5, 2.4, 7); r.group.rotation.set(0, Math.PI, 0);
    r.lastDist = Infinity; r.stuckT = 0; r.boostT = 0; r.turnSmooth = 0;
    r.item = null; r.itemT = 0; r.slowT = 0; r.turboT = 0;
    r.paralyzeT = 0; r.knockT = 0; r.invulnT = 0; r.sparkT = 0; r.knockVel.set(0, 0, 0);
    r.group.visible = true; if (r.mat) r.mat.emissiveIntensity = 0.25;
  });
  trauma = 0; flash = 0; if (flashEl) flashEl.style.opacity = '0';
  snapCamera(); // hard-cut the follow so a restart never slingshots the camera
  $('msg').classList.add('hidden');
  updateHud();
}
// Title screen: capture the static markup once, restore it on demand. One
// delegated click handler survives the innerHTML swaps (title <-> results).
const titleHTML = $('msg').innerHTML;
function refreshTitleBest() {
  const el = $('titleBest'); if (!el) return;
  const bestOf = (k) => (save.best[k][0] ? save.best[k][0].score : 0);
  el.innerHTML = `Best — Calm ${bestOf('calm')} · Storm ${bestOf('storm')} · Tempest ${bestOf('tempest')}` +
    (save.bestTime ? `<br>Time Trial best: ${save.bestTime.toFixed(1)}s` : '') +
    (save.best.survival[0] ? ` · Survival best: ${save.best.survival[0].score}` : '') +
    (save.dailyBest.score ? `<br>Daily best (${save.dailyBest.date}): ${save.dailyBest.score}` : '') +
    `<br>Next course: ${ROTATION[save.runCount % ROTATION.length].name}`;
}
function showTitle() {
  applyVisibility('calm'); // title screen stays crisp regardless of last mode
  const msg = $('msg');
  msg.innerHTML = titleHTML;
  msg.classList.remove('hidden');
  refreshTitleBest();
  applySkin(); // restore the selected-swatch highlight after the innerHTML swap
}
$('msg').addEventListener('click', (e) => {
  const btn = e.target.closest('button'); if (!btn) return;
  btn.blur(); // keep Space (dash) from re-triggering the focused button
  const a = btn.dataset.action;
  if (a === 'mode') startRun(btn.dataset.mode, false, 'race');
  else if (a === 'daily') startRun('storm', true, 'race');
  else if (a === 'timetrial') startRun('storm', false, 'timetrial');
  else if (a === 'survival') startRun('storm', false, 'survival');
  else if (a === 'again') startRun(currentMode, isDaily, gameMode);
  else if (a === 'title') showTitle();
  else if (a === 'skin') { save.skin = Number(btn.dataset.skin) || 0; persistSave(); applySkin(); }
});

// Paralyze tint: electric-blue emissive flash on the player skiff while
// stunned. Toggles shared materials only (no allocation, no material swaps).
let paralyzeTintOn = false;
function setParalyzeTint(on) {
  if (on === paralyzeTintOn) return;
  paralyzeTintOn = on;
  const hex = on ? 0x2ea8ff : 0x000000;
  skinMat.emissive.setHex(hex); skinMat.emissiveIntensity = on ? 0.9 : 1;
  hullMat.emissive.setHex(hex); hullMat.emissiveIntensity = on ? 0.9 : 1;
}

// --- Main loop --------------------------------------------------------------
const velocity = new THREE.Vector3();
const clock = new THREE.Clock();
const tmpV = new THREE.Vector3();
let turnSmooth = 0;
let sentryTime = 0; // patrol clock; pauses while Time Freeze is active

// Chase-camera scratch state (allocated once, reused every frame)
const UP = new THREE.Vector3(0, 1, 0);
const focusPoint = new THREE.Vector3();
const camDesired = new THREE.Vector3();
const lookTarget = new THREE.Vector3(0, 3.4, 4);
const shakeOffset = new THREE.Vector3();
let shakeT = 0;
function snapCamera() {
  focusPoint.copy(skiff.position);
  camDesired.set(0, 5.5, -10).applyAxisAngle(UP, skiff.rotation.y).add(focusPoint);
  camera.position.copy(camDesired);
  lookTarget.set(focusPoint.x, focusPoint.y + 1.2, focusPoint.z);
  camera.lookAt(lookTarget);
}

function animate() {
  requestAnimationFrame(animate);
  const rawDt = Math.min(clock.getDelta(), 0.05);
  if (hitStopT > 0) hitStopT = Math.max(0, hitStopT - rawDt); // real-time restore
  const dt = rawDt * (state.finishPending ? 0.3 : 1) * (hitStopT > 0 ? 0.08 : 1); // finish slow-mo + hit-stop
  const t = clock.elapsedTime;

  // Sentry patrols always animate (title screen backdrop too). Patrol phase
  // accumulates in sentryTime so a Time Freeze pauses them in place.
  if (state.freezeT <= 0) sentryTime += dt;
  sentries.forEach((s) => {
    if (!s.visible) return;
    const { cx, cz, r, speed, phase } = s.userData;
    const a = sentryTime * speed * MODES[currentMode].sentrySpeed * (state.activeEvent === 'surge' ? 1.8 : 1) + phase;
    s.position.set(cx + Math.cos(a) * r, 2.6 + Math.sin(sentryTime * 1.3 + phase) * 0.4, cz + Math.sin(a) * r);
    s.rotation.y = -a;
  });
  crystalMeshes.forEach((c, i) => { c.rotation.y += dt * 1.6; c.position.y = c.userData.baseY + Math.sin(t * 2 + i) * 0.3; });
  powerupMeshes.forEach((p) => {
    if (p.userData.taken) return;
    p.rotation.y += dt * 2;
    p.position.y = p.userData.baseY + Math.sin(t * 2.4 + p.position.x) * 0.25;
  });
  itemOrbs.forEach((o) => {
    if (o.userData.taken) {
      if (state.running && o.userData.respawnT > 0) {
        o.userData.respawnT -= dt;
        if (o.userData.respawnT <= 0) {
          o.userData.taken = false; o.visible = true;
          spawnBurst(o.position, ITEM_MATS[o.userData.type].color.getHex(), 8, 2.5, 0.4);
        }
      }
      return;
    }
    o.rotation.y += dt * 1.8;
    o.position.y = o.userData.baseY + Math.sin(t * 2.2 + o.position.z) * 0.25;
  });
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = '0'; }
  if (gateMesh) gateMesh.rotation.z += dt * 0.25;
  updateLivingSky(dt, t);
  updateFloaters(dt);
  rushCrystals.forEach((c, i) => { if (!c.userData.taken) { c.rotation.y += dt * 2.2; c.position.y = c.userData.baseY + Math.sin(t * 2.6 + i) * 0.3; } });
  updateBursts(dt);
  if (flash > 0 && flashEl) { flash = Math.max(0, flash - dt * 1.8); flashEl.style.opacity = flash.toFixed(3); }

  if (state.running) {
    state.elapsed += dt;
    if (gameMode === 'race') state.timeLeft -= dt;
    updateEvents(dt);
    updateSkyShift(gameMode === 'race' ? state.elapsed / MODES[currentMode].time : Math.min(1, state.elapsed / 240));
    state.dashT = Math.max(0, state.dashT - dt);
    state.dashCd = Math.max(0, state.dashCd - dt);
    state.turboT = Math.max(0, state.turboT - dt);
    state.slowT = Math.max(0, state.slowT - dt);
    state.invulnerable = Math.max(0, state.invulnerable - dt);
    state.magnetT = Math.max(0, state.magnetT - dt);
    state.freezeT = Math.max(0, state.freezeT - dt);
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) { state.comboChain = 0; state.comboMult = 1; state.comboTimer = 0; }
    }

    state.paralyzeT = Math.max(0, state.paralyzeT - dt);
    const paralyzed = state.paralyzeT > 0;
    // While paralyzed all input is ignored; the ship drifts to a stop.
    const fwd = paralyzed ? 0 : (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joyVec.y;
    const turn = paralyzed ? 0 : (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0) - joyVec.x;
    // Smooth the steering input, then bank into the turn. Exponential damping
    // (1 - exp(-rate*dt)) gives the same feel at any frame rate.
    turnSmooth += (turn - turnSmooth) * (1 - Math.exp(-8 * dt));
    skiff.rotation.y += turnSmooth * dt * 1.7;
    skiff.rotation.z += (-turnSmooth * 0.45 - skiff.rotation.z) * (1 - Math.exp(-6 * dt));

    // Dash: a timed burst (not a one-frame blip) with its own recharge.
    // dashCd starts at DASH_TIME + DASH_CD so the indicator refills over
    // the burst + recharge cycle and hits full exactly when ready again.
    const wantDash = !paralyzed && (keys.Space || touchDash);
    if (wantDash && state.dashT === 0 && state.dashCd === 0) {
      state.dashT = DASH_TIME;
      state.dashCd = DASH_TIME + DASH_CD;
      sfx.dash();
    }
    const boosting = state.dashT > 0;
    const speed = BASE_SPEED * (boosting ? DASH_MULT : 1) * (state.turboT > 0 ? TURBO_MULT : 1) * (state.slowT > 0 ? SLOW_MULT : 1);
    tmpV.set(Math.sin(skiff.rotation.y), 0, Math.cos(skiff.rotation.y)).multiplyScalar(fwd * speed);
    velocity.lerp(tmpV, 1 - Math.exp(-4 * dt));
    skiff.position.addScaledVector(velocity, dt);
    // Knockback impulse: damped velocity added on top of normal movement.
    if (state.knockT > 0) {
      state.knockT = Math.max(0, state.knockT - dt);
      skiff.position.addScaledVector(knockVel, dt);
      knockVel.multiplyScalar(Math.exp(-KNOCK_DAMP * dt));
    }
    // Paralyze feedback: electric sparks from the pooled burst system,
    // emissive tint flash; blink during post-stun i-frames.
    if (paralyzed) {
      state.sparkT -= dt;
      if (state.sparkT <= 0) { state.sparkT = 0.08; spawnBurst(skiff.position, 0x9be7ff, 4, 2.6, 0.3); }
      setParalyzeTint(Math.sin(t * 30) > 0);
      skiff.visible = true;
    } else {
      setParalyzeTint(false);
      skiff.visible = state.invulnerable === 0 || (Math.floor(t * 10) % 2 === 0);
    }
    if (state.windX !== 0) skiff.position.x += state.windX * dt; // Storm Gust
    if (boosting || state.turboT > 0) {
      tmpV.set(Math.sin(skiff.rotation.y), 0, Math.cos(skiff.rotation.y));
      spawnTrail(tmpV);
    }
    skiff.position.y = 2.2 + Math.sin(t * 1.8) * 0.18;
    skiff.position.x = THREE.MathUtils.clamp(skiff.position.x, -42, 42);
    skiff.position.z = THREE.MathUtils.clamp(skiff.position.z, -196, 12);

    // Magnet power-up: nearby crystals drift toward the skiff (x/z only;
    // the bob owns y via baseY).
    if (state.magnetT > 0) {
      for (const c of crystalMeshes) {
        if (c.userData.taken) continue;
        const d = c.position.distanceTo(skiff.position);
        if (d < 9 && d > 0.01) {
          tmpV.copy(skiff.position).sub(c.position).setY(0).normalize();
          c.position.addScaledVector(tmpV, Math.min(d, 7 * dt));
        }
      }
    }
    // Crystal pickup (shared with rivals; player path adds combo scoring)
    crystalMeshes.forEach((c) => {
      if (!c.userData.taken && c.position.distanceTo(skiff.position) < 2.2) collectCrystal(c, 'player');
    });
    rushCrystals.forEach((c) => {
      if (!c.userData.taken && c.position.distanceTo(skiff.position) < 2.2) collectCrystal(c, 'player');
    });
    // Survival: crystals respawn once the course is cleared, so the run can go on.
    if (gameMode === 'survival' && crystalMeshes.every((c) => c.userData.taken)) {
      crystalMeshes.forEach((c) => { c.userData.taken = false; c.visible = true; });
      showToast('CRYSTALS RESTOCKED!', '#54f2ff');
    }
    // Lead-change banner (race only)
    if (gameMode === 'race') {
      const leading = state.crystals > 0 && rivals.every((r) => state.crystals > r.crystals);
      if (leading && !state.wasLeading) showToast('YOU TAKE THE LEAD!', '#ffd98a');
      state.wasLeading = leading;
    }
    // Sentry hit (hidden pool sentries must never collide)
    if (state.invulnerable === 0) {
      for (const s of sentries) {
        if (!s.visible) continue;
        if (s.position.distanceTo(skiff.position) < 2.0) { applyZapHit('player', s.position); break; }
      }
    }
    // Power-up pickup (player only; rivals ignore them)
    if (state.running) {
      for (const p of powerupMeshes) {
        if (p.userData.taken || !p.visible) continue;
        if (p.position.distanceTo(skiff.position) < 2.4) {
          p.userData.taken = true; p.visible = false;
          const type = p.userData.type;
          if (type === 'magnet') { state.magnetT = 8; showToast('MAGNET!', '#d9a8ff'); }
          else if (type === 'shield') { state.shields = Math.min(3, state.shields + 1); showToast('SHIELD +1', '#4dff88'); }
          else if (type === 'freeze') { state.freezeT = 5; showToast('TIME FREEZE!', '#7ae0ff'); }
          spawnBurst(p.position, POWERUP_MATS[type].color.getHex(), 14, 3.6, 0.6);
          sfx.itemGet();
          pulseHud('shields');
          updateHud();
        }
      }
    }
    // Item orb pickup (player; rivals handled in updateRivals)
    if (state.running && !state.item) {
      const orb = nearestOrb(skiff.position, 2.4);
      if (orb && grantItem('player', orb.userData.type)) {
        orb.userData.taken = true; orb.visible = false; orb.userData.respawnT = ITEM_RESPAWN;
        spawnBurst(orb.position, ITEM_MATS[orb.userData.type].color.getHex(), 12, 3, 0.5);
      }
    }
    if (state.running) updateMines(dt);
    // Rival racers (race mode only; Time Trial / Survival are solo)
    if (state.running && gameMode === 'race') updateRivals(dt);
    if (state.running) updateCatLaunchers(dt, t);
    // Finish gate: brief slow-mo, then the results screen
    if (state.running && gameMode !== 'survival' && !state.finishPending && skiff.position.distanceTo(GATE_POS) < 4.2) {
      spawnBurst(GATE_POS, PALETTE.gate, 42, 6.5, 0.9); // large tier: gold burst + flash
      spawnBurst(GATE_POS, 0xff5d8f, 26, 5.5, 1.1); // confetti colours
      spawnBurst(GATE_POS, 0x54f2ff, 26, 5.5, 1.1);
      spawnBurst(GATE_POS, 0x9be15d, 26, 5.5, 1.1);
      addTrauma(0.22); edgeFlash(FLASH_GOLD, 0.8);
      sfx.finish();
      state.finishPending = true;
      state.finishWon = state.crystals >= GATE_NEED;
      state.finishRealT = 0.9;
    }
    if (state.running && state.finishPending) {
      state.finishRealT -= rawDt;
      if (state.finishRealT <= 0) endRun(state.finishWon);
    } else if (state.running && gameMode === 'race' && state.timeLeft <= 0) {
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
  camDesired.set(0, 5.5, -10).applyAxisAngle(UP, skiff.rotation.y).add(focusPoint);
  camera.position.lerp(camDesired, 1 - Math.exp(-4.5 * dt));
  lookTarget.lerp(tmpV.copy(focusPoint).setY(focusPoint.y + 1.2), 1 - Math.exp(-7 * dt));
  camera.lookAt(lookTarget);

  // FOV punch while dashing/turbo so the burst reads as speed
  const targetFov = (!REDUCED_MOTION && state.running && (state.dashT > 0 || state.turboT > 0)) ? 72 : 60;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-8 * dt));
    camera.updateProjectionMatrix();
  }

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

  // Galaxy sky: stars ride with the camera (at infinity, never far-clipped)
  // and the twinkle clock advances.
  starfield.position.copy(camera.position);
  starMat.uniforms.uTime.value = t;
  starMat.uniforms.uScale.value = renderer.getPixelRatio();

  // Rim light rides behind-top of the player skiff.
  rimLight.position.copy(skiff.position).add(tmpV.set(0, 10, 14));
  rimLight.target.position.copy(skiff.position);
  rimLight.target.updateMatrixWorld();

  if (composer) composer.render(); else renderer.render(scene, camera);
  camera.position.sub(shakeOffset);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (composer) {
    composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    composer.setSize(window.innerWidth, window.innerHeight);
  }
});

// --- Visual upgrade: bloom post-processing + environment lighting --------
// Addons are loaded dynamically; if anything fails (CDN hiccup, old browser)
// `composer` stays null and the loop falls back to plain renderer.render,
// so the game never breaks. OutputPass applies tone mapping + colour space
// at the end of the chain (three r160 pattern).
let composer = null;
let bloomPass = null;
async function initVisuals() {
  try {
    const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { RoomEnvironment }] = await Promise.all([
      import('three/addons/postprocessing/EffectComposer.js'),
      import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'),
      import('three/addons/postprocessing/OutputPass.js'),
      import('three/addons/environments/RoomEnvironment.js'),
    ]);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    composer = new EffectComposer(renderer);
    composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    composer.setSize(window.innerWidth, window.innerHeight);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.55, 0.6, 0.85);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
    applyVisibility(visMode); // match bloom to the mode/title already showing
  } catch (e) {
    composer = null; // plain rendering fallback
  }
}

snapCamera();
applyVisibility('calm');
refreshTitleBest();
applySkin();
Promise.all([buildAssets(), initVisuals()]).then(() => { updateHud(); animate(); });
