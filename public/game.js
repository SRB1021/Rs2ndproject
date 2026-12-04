import * as THREE from 'three';
import { EffectComposer }  from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass }      from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OrbitControls }   from 'three/addons/controls/OrbitControls.js';
import { music }           from './audio.js';

// Must match server COLORS array exactly
const COLORS = ['#00e5ff', '#ff1744', '#ffea00', '#00e676'];

// ── Constants ──────────────────────────────────────────────────────────────
const TRAIL_H     = 1.5;
const CAM_H       = 0.55;
const BIRDS_EYE_H = 30;

// Camera faces -Z by default. These Y-rotations point it toward each direction.
const CAM_ANGLE = { UP: 0, RIGHT: -Math.PI / 2, DOWN: Math.PI, LEFT: Math.PI / 2 };
const BIKE_ROT  = { UP: 0, RIGHT: -Math.PI / 2, DOWN: Math.PI, LEFT: Math.PI / 2 };
const OPP       = { UP: 'DOWN', DOWN: 'UP', LEFT: 'RIGHT', RIGHT: 'LEFT' };

// ── Renderer ───────────────────────────────────────────────────────────────
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ReinhardToneMapping;
renderer.toneMappingExposure = 1.2;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x010108);
scene.fog = new THREE.Fog(0x010108, 14, 75);

// FPS camera — YXZ order prevents gimbal lock for first-person
const camera = new THREE.PerspectiveCamera(80, 1, 0.05, 200);
camera.rotation.order = 'YXZ';
camera.rotation.x = -0.05; // subtle downward tilt

// Bloom — gives all neon objects the TRON glow
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(
  new THREE.Vector2(innerWidth, innerHeight), 1.5, 0.5, 0.05
);
composer.addPass(bloom);

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
resize();
window.addEventListener('resize', resize);

// ── Bike models — three styles ─────────────────────────────────────────────
function createBike(hexColor, style = 'blade', customParts = null) {
  if (customParts && customParts.length > 0) return createCustomBike(hexColor, customParts);
  if (style === 'tank')    return createTankBike(hexColor);
  if (style === 'speeder') return createSpeederBike(hexColor);
  return createBladeBike(hexColor);
}

function createBladeBike(hexColor) {
  const group = new THREE.Group();
  const col   = new THREE.Color(hexColor);
  const dark  = () => new THREE.MeshBasicMaterial({ color: 0x060612 });
  const glow  = () => new THREE.MeshBasicMaterial({ color: col });
  const glass = () => new THREE.MeshBasicMaterial({ color: 0x001c38, transparent: true, opacity: 0.9 });

  function part(w, h, d, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz); group.add(m);
  }

  part(0.56, 0.13, 1.80, dark(),  0, 0.13,  0);
  part(0.36, 0.17, 1.32, dark(),  0, 0.32,  0.04);
  part(0.28, 0.13, 0.58, glass(), 0, 0.46, -0.10);
  part(0.58, 0.022, 1.82, glow(),  0,     0.022, 0);
  part(0.38, 0.022, 1.34, glow(),  0,     0.412, 0.04);
  part(0.022, 0.15, 1.82, glow(), -0.29,  0.13,  0);
  part(0.022, 0.15, 1.82, glow(),  0.29,  0.13,  0);
  part(0.58, 0.15, 0.022, glow(),  0,     0.13, -0.91);
  part(0.58, 0.15, 0.022, glow(),  0,     0.13,  0.91);

  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.07, 28), dark());
  wheel.rotation.z = Math.PI / 2; wheel.position.set(0, 0.23, 0.1); group.add(wheel);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.018, 8, 28), glow());
  rim.rotation.y = Math.PI / 2; rim.position.set(0, 0.23, 0.1); group.add(rim);
  for (let i = 0; i < 4; i++) part(0.014, 0.46, 0.014, glow(), 0, 0.23, 0.1, (i / 4) * Math.PI, 0, 0);

  return group;
}

function createTankBike(hexColor) {
  const group = new THREE.Group();
  const col  = new THREE.Color(hexColor);
  const dark = () => new THREE.MeshBasicMaterial({ color: 0x040410 });
  const glow = () => new THREE.MeshBasicMaterial({ color: col });
  const armor= () => new THREE.MeshBasicMaterial({ color: 0x080820 });

  function part(w, h, d, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); group.add(m);
  }

  // Wide armored body
  part(0.95, 0.18, 2.0,  dark(), 0, 0.18, 0);
  part(0.75, 0.22, 1.55, dark(), 0, 0.4,  0);
  // Side armor plates
  part(0.1,  0.42, 1.6, armor(), -0.52, 0.22, 0);
  part(0.1,  0.42, 1.6, armor(),  0.52, 0.22, 0);
  // Cockpit block
  part(0.5,  0.18, 0.55, dark(), 0, 0.6, -0.15);

  // Glow lines — thick and bold
  part(0.97, 0.03, 2.02, glow(),  0,     0.03,   0);    // bottom edge
  part(0.03, 0.44, 2.02, glow(), -0.48,  0.22,   0);    // left edge
  part(0.03, 0.44, 2.02, glow(),  0.48,  0.22,   0);    // right edge
  part(0.97, 0.03, 0.03, glow(),  0,     0.44,  -1.0);  // front top
  part(0.97, 0.03, 0.03, glow(),  0,     0.44,   1.0);  // back top

  // Two wheels (front and back)
  for (const wz of [-0.55, 0.65]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.09, 24), dark());
    w.rotation.z = Math.PI / 2; w.position.set(0, 0.26, wz); group.add(w);
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.022, 8, 24), glow());
    r.rotation.y = Math.PI / 2; r.position.set(0, 0.26, wz); group.add(r);
  }

  return group;
}

function createSpeederBike(hexColor) {
  const group = new THREE.Group();
  const col  = new THREE.Color(hexColor);
  const dark = () => new THREE.MeshBasicMaterial({ color: 0x060614 });
  const glow = () => new THREE.MeshBasicMaterial({ color: col });

  function part(w, h, d, mat, x = 0, y = 0, z = 0, rx = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.rotation.x = rx; group.add(m);
  }

  // Ultra-slim fuselage, lifted
  part(0.22, 0.09, 2.1, dark(), 0, 0.35, 0);
  part(0.14, 0.07, 1.6, dark(), 0, 0.44, 0);

  // Glow trim
  part(0.24, 0.015, 2.12, glow(),  0,     0.31, 0);    // belly glow
  part(0.015, 0.1, 2.12, glow(), -0.12,  0.38, 0);    // left side
  part(0.015, 0.1, 2.12, glow(),  0.12,  0.38, 0);    // right side
  part(0.24, 0.015, 0.015, glow(), 0,     0.44,-1.05); // nose glow

  // Rear wing (horizontal spoiler)
  part(0.9, 0.025, 0.28, dark(), 0, 0.52, 0.85);
  part(0.9, 0.015, 0.28, glow(), 0, 0.54, 0.85);

  // Single wheel (front)
  const w = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.055, 24), dark());
  w.rotation.z = Math.PI / 2; w.position.set(0, 0.19, -0.75); group.add(w);
  const r = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.014, 8, 24), glow());
  r.rotation.y = Math.PI / 2; r.position.set(0, 0.19, -0.75); group.add(r);

  // Rear engine nozzle glow
  part(0.18, 0.06, 0.08, glow(), 0, 0.36, 1.1);

  return group;
}

// ── Custom bike from saved part definition ─────────────────────────────────
function createCustomBike(hexColor, parts) {
  if (!parts || parts.length === 0) return createBladeBike(hexColor);
  const group = new THREE.Group();
  const col = new THREE.Color(hexColor);
  for (const p of parts) {
    const D2R = Math.PI / 180;
    const rot = [(p.rx||0)*D2R, (p.ry||0)*D2R, (p.rz||0)*D2R];
    const geo = makeShapeGeo(p);
    const isHollow = p.hollow || p.c === 'hollow';

    if (isHollow) {
      // Faint transparent outer + edge cage
      const outerM = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.08, side: THREE.FrontSide, depthWrite: false }));
      outerM.position.set(p.x, p.y, p.z); outerM.rotation.set(...rot);
      group.add(outerM);
      const cage = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: col }));
      cage.position.set(p.x, p.y, p.z); cage.rotation.set(...rot);
      group.add(cage);
    } else {
      const mat = p.c === 'glow'  ? new THREE.MeshBasicMaterial({ color: col }) :
                  p.c === 'glass' ? new THREE.MeshBasicMaterial({ color: 0x001c38, transparent: true, opacity: 0.85 }) :
                                    new THREE.MeshBasicMaterial({ color: 0x060612 });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(p.x, p.y, p.z); m.rotation.set(...rot);
      group.add(m);
    }
  }
  return group;
}

// ── Trail wall ─────────────────────────────────────────────────────────────
// Thin flat wall, oriented along the direction of travel (TRON Legacy style)
function makeWall(hexColor, dir) {
  const isX = dir === 'RIGHT' || dir === 'LEFT';
  const geo  = new THREE.BoxGeometry(isX ? 1.0 : 0.08, TRAIL_H, isX ? 0.08 : 1.0);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(hexColor) }));
}

// ── Arena ──────────────────────────────────────────────────────────────────
let GRID = 64;

function buildArena(g) {
  GRID = g;
  const cx = g / 2, cz = g / 2;

  scene.fog = new THREE.Fog(0x010108, 20, 110);

  // ── Main floor
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(g + 36, g + 36),
    new THREE.MeshBasicMaterial({ color: 0x010108 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, 0, cz);
  scene.add(floor);

  // ── Grid lines (main arena)
  function addGrid(step, color) {
    const pts = [];
    const n = Math.round(g / step);
    for (let i = 0; i <= n; i++) {
      const v = i * step;
      pts.push(v, 0.003, 0, v, 0.003, g);
      pts.push(0, 0.003, v, g, 0.003, v);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    scene.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color })));
  }
  addGrid(1,   0x0033bb);
  addGrid(0.5, 0x001155);

  // ── Tall arena border walls
  const wallMat = new THREE.MeshBasicMaterial({ color: 0x010115 });
  const wh = 14;
  function addWall(w, h, d, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    m.position.set(x, y, z);
    scene.add(m);
  }
  addWall(g + 1, wh, 0.12,   cx,        wh/2, -0.06);
  addWall(g + 1, wh, 0.12,   cx,        wh/2,  g + 0.06);
  addWall(0.12,  wh, g + 1,  -0.06,     wh/2,  cz);
  addWall(0.12,  wh, g + 1,   g + 0.06, wh/2,  cz);

  // Wall glow lines (top + base)
  function seg(pts, col) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    scene.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: col })));
  }
  seg([0,wh,0, g,wh,0], 0x0055ff); seg([0,wh,g, g,wh,g], 0x0055ff);
  seg([0,wh,0, 0,wh,g], 0x0055ff); seg([g,wh,0, g,wh,g], 0x0055ff);
  seg([0,0.01,0, g,0.01,0], 0x0033aa); seg([0,0.01,g, g,0.01,g], 0x0033aa);
  seg([0,0.01,0, 0,0.01,g], 0x0033aa); seg([g,0.01,0, g,0.01,g], 0x0033aa);

  // ── Elevated side platforms (TRON Legacy upper tier)
  const platH   = 6;
  const platW   = 11;
  const platCxL = -(platW / 2 + 2);    // left platform center X
  const platCxR =  g + platW / 2 + 2;  // right platform center X
  const platMat = new THREE.MeshBasicMaterial({ color: 0x010110 });

  function addBox(w, h, d, x, y, z, mat) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    scene.add(m);
    return m;
  }

  addBox(platW, 0.3, g + 2, platCxL, platH, cz, platMat);
  addBox(platW, 0.3, g + 2, platCxR, platH, cz, platMat);

  // Platform grid lines
  function addPlatGrid(cxPlat, col) {
    const pts = [];
    const nSteps = Math.round((g + 2) / 4);
    for (let i = 0; i <= nSteps; i++) {
      const v = -1 + i * 4;
      pts.push(cxPlat - platW/2, platH+0.16, v, cxPlat + platW/2, platH+0.16, v);
    }
    seg(pts, col);
  }
  addPlatGrid(platCxL, 0x002288);
  addPlatGrid(platCxR, 0x002288);

  // Platform inner edge glow
  seg([platCxL+platW/2, platH+0.16, 0, platCxL+platW/2, platH+0.16, g], 0x0044cc);
  seg([platCxR-platW/2, platH+0.16, 0, platCxR-platW/2, platH+0.16, g], 0x0044cc);
  seg([platCxL-platW/2, platH+0.16, 0, platCxL-platW/2, platH+0.16, g], 0x002299);
  seg([platCxR+platW/2, platH+0.16, 0, platCxR+platW/2, platH+0.16, g], 0x002299);

  // ── Ramps from ground (y=0) to platforms (y=platH)
  const rampRun = 9;
  const rampLen = Math.sqrt(rampRun * rampRun + platH * platH);
  const rampAng = Math.atan2(platH, rampRun);

  function addRamp(px, frontOfArena) {
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(platW, 0.28, rampLen), platMat);
    ramp.rotation.x = frontOfArena ? -rampAng : rampAng;
    // Center of ramp sits midway between y=0 and y=platH
    ramp.position.set(px, platH / 2, frontOfArena ? -rampRun / 2 : g + rampRun / 2);
    scene.add(ramp);
  }
  addRamp(platCxL, true);  addRamp(platCxL, false);
  addRamp(platCxR, true);  addRamp(platCxR, false);

  // ── Support columns under platforms
  const nCols = Math.max(3, Math.round(g / 18));
  const colMat = new THREE.MeshBasicMaterial({ color: 0x020218 });
  for (let i = 0; i < nCols; i++) {
    const colZ = 2 + (i / (nCols - 1)) * (g - 4);
    for (const colX of [platCxL, platCxR]) {
      const col = addBox(0.5, platH, 0.5, colX, platH / 2, colZ, colMat);
      const lineGeo = new THREE.EdgesGeometry(col.geometry);
      const line = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x002299 }));
      line.position.copy(col.position);
      scene.add(line);
    }
  }

  // ── Corner towers
  const tH = 22;
  const towerMat = new THREE.MeshBasicMaterial({ color: 0x010108 });
  for (const [tx, tz] of [[-1.5,-1.5],[g+1.5,-1.5],[-1.5,g+1.5],[g+1.5,g+1.5]]) {
    const tw = addBox(1.6, tH, 1.6, tx, tH / 2, tz, towerMat);
    const te = new THREE.LineSegments(
      new THREE.EdgesGeometry(tw.geometry),
      new THREE.LineBasicMaterial({ color: 0x0055ff })
    );
    te.position.copy(tw.position);
    scene.add(te);
  }

  // ── Overhead light bridges across the arena at wall height
  const nBridges = Math.max(3, Math.round(g / 20));
  const bridgeMat = new THREE.MeshBasicMaterial({ color: 0x0033aa });
  for (let i = 1; i < nBridges; i++) {
    const bz = (i / nBridges) * g;
    addBox(g + 30, 0.1, 0.09, cx, wh, bz, bridgeMat);
  }

  // ── Inner upper catwalk (second floor ring, y=10)
  const walkH = 10, walkW = 2.5;
  const walkMat = new THREE.MeshBasicMaterial({ color: 0x010115 });
  addBox(g - 8, 0.25, walkW, cx, walkH, walkW / 2 + 1,       walkMat);
  addBox(g - 8, 0.25, walkW, cx, walkH, g - walkW / 2 - 1,   walkMat);
  addBox(walkW, 0.25, g - 8, walkW / 2 + 1,     walkH, cz, walkMat);
  addBox(walkW, 0.25, g - 8, g - walkW / 2 - 1, walkH, cz, walkMat);
  // Catwalk glow edges
  seg([4, walkH+0.13, 1,   g-4, walkH+0.13, 1  ], 0x0066ff);
  seg([4, walkH+0.13, g-1, g-4, walkH+0.13, g-1], 0x0066ff);
  seg([1, walkH+0.13, 4,   1,   walkH+0.13, g-4], 0x0066ff);
  seg([g-1, walkH+0.13, 4, g-1, walkH+0.13, g-4], 0x0066ff);
  // Vertical pillars from side platforms up to second floor
  for (const [px2, pz2] of [[cx*0.5, cz*0.5],[cx*1.5, cz*0.5],[cx*0.5, cz*1.5],[cx*1.5, cz*1.5]]) {
    addBox(0.4, walkH - platH, 0.4, px2, platH + (walkH - platH) / 2, pz2, colMat);
  }
}

// ── Game state ─────────────────────────────────────────────────────────────
let myId        = null;
let myBikeStyle = 'blade';
let isHost      = false;
let gameMode    = 'ffa';
let myTeam      = 0;
let players   = {};
let lastTick  = 0;
let tickMs    = 80;
let gameActive    = false;
let isPaused      = false;
let spectating    = false;
let spectateTarget = null;
let trailOn   = true;
let camAngleY = 0;
let viewMode  = 'first'; // 'first' | 'top'

// ── Camera + bike interpolation ────────────────────────────────────────────
function updateScene() {
  const t = Math.min(1, (performance.now() - lastTick) / tickMs);

  for (const [id, p] of Object.entries(players)) {
    if (!p.alive) continue;

    const wx = p.prevX + (p.targetX - p.prevX) * t;
    const wz = p.prevZ + (p.targetZ - p.prevZ) * t;

    // Camera follows own bike normally; follows spectate target when spectating
    const isCamera = spectating ? (id === spectateTarget) : (id === myId);

    if (isCamera && viewMode === 'first') {
      camera.position.set(wx, CAM_H, wz);
      camera.rotation.x = -0.05;
      camera.rotation.z = 0;
      const target = CAM_ANGLE[p.dir] ?? camAngleY;
      let diff = target - camAngleY;
      while (diff >  Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      camAngleY += diff * 0.8;
      camera.rotation.y = camAngleY;
      // Mesh hidden in first-person (camera IS the bike)
    } else if (isCamera && viewMode === 'top') {
      camera.position.set(wx, BIRDS_EYE_H, wz);
      camera.rotation.x = -Math.PI / 2;
      camera.rotation.y = 0;
      camera.rotation.z = 0;
      p.mesh.position.set(wx, 0, wz);
      p.mesh.rotation.y = BIKE_ROT[p.dir];
    } else {
      p.mesh.position.set(wx, 0, wz);
    }
  }
}

// ── Socket.io ──────────────────────────────────────────────────────────────
const socket = io();

socket.on('room-created',  d   => { isHost = true;  showWaiting(d, true);  });
socket.on('room-joined',   d   => { isHost = false; showWaiting(d, false); });
socket.on('room-error',    msg => { document.getElementById('lobby-error').textContent = msg; });
socket.on('lobby-update',  d   => {
  refreshPlayerList(d.players);
  updateGridSizeUI(d.gridSize || 64, isHost);
  const me = d.players.find(p => p.id === socket.id);
  if (me) { myBikeStyle = me.bikeStyle || 'blade'; updateBikeStyleUI(myBikeStyle); }
  updateReadyUI(d);
  updateTeamModeUI(d, isHost);
  // When host restarts, bring everyone back to the waiting room
  if (d.state === 'lobby' && !gameActive &&
      document.getElementById('game-container').style.display !== 'none') {
    document.getElementById('game-container').style.display = 'none';
    document.getElementById('end-screen').style.display     = 'none';
    showWaiting(d, isHost);
  }
});

socket.on('game-start', data => {
  myId    = data.myId;
  tickMs  = data.tickMs;
  trailOn = true;
  gameMode = data.gameMode || 'ffa';
  const me = data.players.find(p => p.id === data.myId);
  myTeam = me?.team || 0;
  startGame(data);
  music.start();
  initVoice().then(() => connectVoiceToTeammates());
});

socket.on('tick', data => {
  if (!gameActive) return;
  const now = performance.now();

  for (const pd of data.players) {
    const p = players[pd.id];
    if (!p) continue;

    // Place trail wall at the cell the bike just left
    if (pd.newTrail && p.alive) {
      const wall = makeWall(p.color, pd.dir);
      wall.position.set(pd.newTrail.x, TRAIL_H / 2, pd.newTrail.y);
      scene.add(wall);
      p.trailMeshes.push(wall);
    }

    // ── Smooth corner fix ───────────────────────────────────────────────────
    // On a straight segment: start from current visual position (no jump).
    // On a turn: snap prevX/Z to the exact grid corner — otherwise the
    // interpolation takes a diagonal path through the corner (looks glitchy).
    const turned = p.dir !== pd.dir;
    if (turned) {
      // Bike just turned: align to exact corner before interpolating new dir
      p.prevX = p.targetX;
      p.prevZ = p.targetZ;
    } else {
      // Straight: continue from wherever the camera already is visually
      const tNow = Math.min(1, (now - lastTick) / tickMs);
      p.prevX = p.prevX + (p.targetX - p.prevX) * tNow;
      p.prevZ = p.prevZ + (p.targetZ - p.prevZ) * tNow;
    }

    p.targetX   = pd.x;
    p.targetZ   = pd.y;
    p.dir       = pd.dir;
    p.serverDir = pd.dir;
    p.alive     = pd.alive;

    if (!pd.alive) {
      p.mesh.visible = false;
      document.getElementById('chip-' + pd.id)?.classList.add('dead');
      if (pd.id === myId && !spectating) startSpectating();
      if (pd.id === spectateTarget)       cycleSpectateTarget();
    } else if (pd.id !== myId) {
      p.mesh.rotation.y = BIKE_ROT[pd.dir];
    }
  }

  lastTick = now;
});

socket.on('game-paused', () => {
  isPaused = true;
  document.getElementById('pause-screen').style.display = 'flex';
  document.getElementById('pause-btn').textContent = '▶';
  document.getElementById('mb-pause').textContent  = '▶';
});

socket.on('countdown', ({ count }) => {
  const overlay = document.getElementById('countdown-overlay');
  const num     = document.getElementById('countdown-num');
  overlay.style.display = 'flex';
  num.textContent = count;
  // Re-trigger animation
  num.style.animation = 'none';
  num.offsetHeight; // reflow
  num.style.animation = '';
});

socket.on('game-resumed', () => {
  isPaused = false;
  document.getElementById('pause-screen').style.display   = 'none';
  document.getElementById('countdown-overlay').style.display = 'none';
  document.getElementById('pause-btn').textContent = '⏸';
  document.getElementById('mb-pause').textContent  = '⏸';
});

socket.on('trail-status', ({ active }) => {
  trailOn = active;
  updateTrailBtn();
});

socket.on('game-over', data => {
  gameActive = false;
  spectating = false; spectateTarget = null;
  document.getElementById('spectate-hud').style.display = 'none';
  music.stop();
  teardownVoice();
  const msgEl = document.getElementById('end-msg');
  const w = data.winner;
  if (!w) {
    msgEl.innerHTML = 'DRAW';
    msgEl.style.color = '#aaa';
    msgEl.style.textShadow = 'none';
  } else if (w.team) {
    const isMyTeam = w.team === myTeam;
    msgEl.innerHTML = `<span style="color:${w.color};text-shadow:0 0 20px ${w.color}">${isMyTeam ? 'YOUR TEAM WINS' : 'TEAM ' + w.team + ' WINS'}</span>` +
      (w.members ? `<br><small style="font-size:.7rem;letter-spacing:2px;color:#aab">${w.members.join('  ·  ')}</small>` : '');
    msgEl.style.color = '';
    msgEl.style.textShadow = '';
  } else {
    msgEl.innerHTML = w.id === myId ? 'YOU WIN' : `${w.name} WINS`;
    msgEl.style.color = w.color;
    msgEl.style.textShadow = `0 0 20px ${w.color}`;
  }
  document.getElementById('play-again-btn').style.display = isHost ? 'inline-block' : 'none';
  document.getElementById('leave-btn').style.display      = 'inline-block';
  document.getElementById('end-screen').style.display = 'flex';
});

// ── Game init ──────────────────────────────────────────────────────────────
function startGame(data) {
  while (scene.children.length) scene.remove(scene.children[0]);
  buildArena(data.gridSize);

  viewMode       = 'first';
  spectating     = false;
  spectateTarget = null;
  players   = {};
  lastTick  = performance.now();
  document.getElementById('spectate-hud').style.display = 'none';

  for (const pd of data.players) {
    const mesh = createBike(pd.color, pd.bikeStyle || 'blade', pd.customBike || null);
    mesh.position.set(pd.x, 0, pd.y);
    mesh.rotation.y = BIKE_ROT[pd.dir];
    mesh.visible = pd.id !== myId; // always hide own bike in first-person at start
    scene.add(mesh);

    if (pd.id === myId) {
      camAngleY         = CAM_ANGLE[pd.dir];
      camera.rotation.x = -0.05; // restore downward tilt
      camera.rotation.y = camAngleY;
      camera.rotation.z = 0;
    }

    players[pd.id] = {
      name: pd.name, color: pd.color, dir: pd.dir, serverDir: pd.dir,
      targetX: pd.x, targetZ: pd.y,
      prevX:   pd.x, prevZ:   pd.y,
      mesh, trailMeshes: [], alive: true,
      team: pd.team || 0,
    };
  }

  // Build HUD player chips
  const hp = document.getElementById('hud-players');
  hp.innerHTML = '';
  for (const pd of data.players) {
    const chip = document.createElement('div');
    chip.className = 'hud-chip' + (pd.id === myId ? ' me' : '');
    chip.id = 'chip-' + pd.id;
    chip.style.color = pd.color;
    chip.textContent = (pd.isBot ? '[CPU] ' : '') + pd.name;
    hp.appendChild(chip);
  }

  isPaused = false;
  document.getElementById('pause-screen').style.display = 'none';
  document.getElementById('pause-btn').textContent = '⏸';
  document.getElementById('mb-pause').textContent  = '⏸';
  document.getElementById('mb-view').textContent   = 'CAM';
  updateTrailBtn();
  document.getElementById('lobby').style.display          = 'none';
  document.getElementById('waiting-room').style.display   = 'none';
  document.getElementById('game-container').style.display = 'block';
  document.getElementById('end-screen').style.display     = 'none';
  gameActive = true;
}

// ── Input ──────────────────────────────────────────────────────────────────
// Relative turn maps — A/left always turns left from YOUR perspective,
// D/right always turns right, regardless of absolute grid direction.
// (Absolute-direction mapping breaks: A=grid-LEFT is blocked when going RIGHT.)
const TURN_LEFT  = { UP:'LEFT',  LEFT:'DOWN',  DOWN:'RIGHT', RIGHT:'UP'   };
const TURN_RIGHT = { UP:'RIGHT', RIGHT:'DOWN', DOWN:'LEFT',  LEFT:'UP'    };

document.addEventListener('keydown', e => {
  if (e.repeat) return;

  if ((e.key === 't' || e.key === 'T') && gameActive && !chatOpen) { openChat(); return; }
  if (chatOpen) return; // let chat-input's own keydown handle it

  if (e.key === 'm' || e.key === 'M') { music.toggleMute(); return; }

  if (e.key === ' ' && gameActive) { e.preventDefault(); socket.emit('toggle-trail'); return; }

  if ((e.key === 'c' || e.key === 'C') && gameActive) { toggleView(); return; }

  if (e.key === 'p' || e.key === 'P') { if (gameActive) togglePause(); return; }
  if (e.key === 'Tab') { e.preventDefault(); if (spectating) cycleSpectateTarget(); return; }

  if (!gameActive || isPaused) return;
  const me = players[myId];
  if (!me || !me.alive) return;

  const cur = me.serverDir || me.dir;
  let dir = null;

  // A/D = relative turn (left/right from your facing direction) in both views.
  // W/S = absolute grid UP/DOWN in both views — intuitive in bird's eye,
  //       and still useful in first-person as "steer toward north/south".
  // Pressing the exact opposite of current direction is always blocked.
  if      (e.key === 'ArrowLeft'  || e.key === 'a' || e.key === 'A') dir = TURN_LEFT[cur];
  else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') dir = TURN_RIGHT[cur];
  else if (e.key === 'ArrowUp'    || e.key === 'w' || e.key === 'W') dir = 'UP';
  else if (e.key === 'ArrowDown'  || e.key === 's' || e.key === 'S') dir = 'DOWN';

  if (!dir || dir === cur || dir === OPP[cur]) return; // no turn or reversal
  e.preventDefault();

  me.dir = dir;
  socket.emit('turn', { dir });
});

// ── Trail HUD button ───────────────────────────────────────────────────────
function updateTrailBtn() {
  const btn = document.getElementById('trail-toggle-btn');
  if (!btn) return;
  btn.textContent      = trailOn ? 'TRAIL: ON' : 'TRAIL: OFF';
  btn.style.borderColor = trailOn ? '#00e5ff' : '#ff1744';
  btn.style.color       = trailOn ? '#00e5ff' : '#ff1744';
  btn.style.boxShadow   = trailOn ? '0 0 8px #00e5ff' : '0 0 8px #ff1744';
}

// ── UI helpers ─────────────────────────────────────────────────────────────
function showWaiting(data, host) {
  document.getElementById('lobby').style.display        = 'none';
  document.getElementById('waiting-room').style.display = 'flex';
  document.getElementById('room-code-display').textContent = data.code;
  document.getElementById('bot-controls').style.display = host ? 'flex'  : 'none';
  document.getElementById('grid-size-picker').style.display = host ? 'block' : 'none';
  document.getElementById('grid-size-display').style.display = host ? 'none' : 'block';
  updateGridSizeUI(data.gridSize || 64, host);
  const me = data.players.find(p => p.id === socket.id);
  if (me) { myBikeStyle = me.bikeStyle || 'blade'; }
  updateBikeStyleUI(myBikeStyle);
  refreshPlayerList(data.players);
  updateReadyUI(data);
  updateTeamModeUI(data, host);
}

function updateTeamModeUI(data, host) {
  const modeRow = document.getElementById('game-mode-row');
  const teamSel = document.getElementById('team-selector');
  const colorPicker = document.getElementById('color-picker');
  modeRow.style.display = host ? 'flex' : 'none';
  document.querySelectorAll('.mode-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.mode === (data.gameMode || 'ffa')));
  const isTeams = data.gameMode === 'teams';
  teamSel.style.display = isTeams ? 'block' : 'none';
  colorPicker.style.display = isTeams ? 'none' : 'block';
  if (isTeams) {
    const me = data.players.find(p => p.id === socket.id);
    document.querySelectorAll('.team-btn').forEach(b =>
      b.classList.toggle('active', Number(b.dataset.team) === (me?.team || 0)));
  }
}

function updateReadyUI(data) {
  const me = data.players.find(p => p.id === socket.id);
  const amReady = me?.ready || false;
  const btn = document.getElementById('ready-btn');
  btn.textContent   = amReady ? '✓ READY' : 'READY UP';
  btn.classList.toggle('is-ready', amReady);

  // Host sees Start Game; only blocked by OTHER humans not ready
  const startBtn = document.getElementById('start-btn');
  const waitMsg  = document.getElementById('waiting-msg');
  if (isHost) {
    startBtn.style.display = 'block';
    const others = data.players.filter(p => !p.isBot && p.id !== socket.id);
    const othersReady = others.length === 0 || others.every(p => p.ready);
    startBtn.disabled      = !othersReady;
    startBtn.style.opacity = othersReady ? '1' : '0.35';
    waitMsg.style.display  = 'none';
  } else {
    startBtn.style.display = 'none';
    waitMsg.style.display  = data.allReady ? 'none' : 'block';
    waitMsg.textContent    = data.allReady ? '' : 'Waiting for everyone to ready up…';
  }
}

function updateBikeStyleUI(style) {
  document.querySelectorAll('.bike-style-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.style === style);
  });
}

function updateGridSizeUI(size, host) {
  // Update active button for host
  document.querySelectorAll('.grid-size-btn').forEach(btn => {
    btn.classList.toggle('active', Number(btn.dataset.size) === size);
  });
  // Update label for guests
  const label = size === 64 ? 'Small' : size === 96 ? 'Medium' : 'Large';
  document.getElementById('grid-size-display').textContent = `Grid: ${label}`;
}

function refreshPlayerList(list) {
  const ul = document.getElementById('player-list');
  ul.innerHTML = '';
  for (const p of list) {
    const li = document.createElement('li');
    li.style.color = p.color;
    li.textContent = (p.isBot ? '[CPU] ' : '') + p.name;
    if (p.team) {
      const tt = document.createElement('span');
      tt.className = 'ready-tag';
      tt.style.marginLeft = '4px';
      tt.textContent = 'T' + p.team;
      li.appendChild(tt);
    }
    if (p.ready) {
      const tag = document.createElement('span');
      tag.className = 'ready-tag';
      tag.textContent = 'READY';
      li.appendChild(tag);
    }
    ul.appendChild(li);
  }
  updateColorSwatches(list);
}

function updateColorSwatches(list) {
  const wrap = document.getElementById('color-swatches');
  if (!wrap) return;
  wrap.innerHTML = '';
  for (const hex of COLORS) {
    const owner = list.find(p => p.color === hex);
    const isMe    = owner?.id === socket.id;
    const isTaken = owner && !isMe;

    const div = document.createElement('div');
    div.className = 'color-swatch' + (isMe ? ' mine' : '') + (isTaken ? ' taken' : '');
    div.style.background = hex;
    div.style.setProperty('--sw-color', hex);

    if (isTaken) {
      const label = document.createElement('span');
      label.className = 'swatch-owner';
      label.textContent = owner.name;
      div.appendChild(label);
    }

    if (!isTaken) {
      div.addEventListener('click', () => socket.emit('pick-color', { color: hex }));
    }
    wrap.appendChild(div);
  }
}

// ── Lobby / HUD events ─────────────────────────────────────────────────────
document.getElementById('create-btn').addEventListener('click', () => {
  document.getElementById('lobby-error').textContent = '';
  socket.emit('create-room', { name: document.getElementById('name-input').value.trim() || 'Player' });
});
document.getElementById('join-btn').addEventListener('click', () => {
  const code = document.getElementById('code-input').value.trim().toUpperCase();
  if (!code) { document.getElementById('lobby-error').textContent = 'Enter a room code'; return; }
  document.getElementById('lobby-error').textContent = '';
  socket.emit('join-room', { code, name: document.getElementById('name-input').value.trim() || 'Player' });
});
document.getElementById('code-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('join-btn').click();
});
document.getElementById('start-btn').addEventListener('click',       () => socket.emit('start-game'));
document.querySelectorAll('.grid-size-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    socket.emit('set-grid-size', { size: Number(btn.dataset.size) });
  });
});
document.getElementById('add-bot-btn').addEventListener('click',    () => socket.emit('add-bot'));
document.getElementById('remove-bot-btn').addEventListener('click', () => socket.emit('remove-bot'));
document.getElementById('ready-btn').addEventListener('click', () => {
  const btn = document.getElementById('ready-btn');
  const nowReady = !btn.classList.contains('is-ready');
  socket.emit('player-ready', { ready: nowReady });
});
document.querySelectorAll('.mode-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (!isHost) return;
    socket.emit('set-game-mode', { mode: btn.dataset.mode });
  });
});
document.querySelectorAll('.team-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    socket.emit('set-team', { team: Number(btn.dataset.team) });
  });
});
document.getElementById('design-bike-btn').addEventListener('click', openDesigner);
document.getElementById('trail-toggle-btn').addEventListener('click',() => { if (gameActive) socket.emit('toggle-trail'); });
document.getElementById('pause-btn').addEventListener('click',       () => { if (gameActive) togglePause(); });
document.getElementById('resume-btn').addEventListener('click',      () => togglePause());
document.getElementById('mute-btn').addEventListener('click',        () => music.toggleMute());

// ── Mobile buttons ─────────────────────────────────────────────────────────
// Turn buttons use touchstart (fires on finger-down, not after release)
// e.preventDefault() stops the ~300ms-delayed click from also firing
['mb-left', 'mb-right'].forEach(id => {
  const side = id === 'mb-left' ? 'left' : 'right';
  document.getElementById(id).addEventListener('touchstart', e => {
    e.preventDefault();
    sendRelativeTurn(side);
  }, { passive: false });
  // Fallback for desktop/mouse
  document.getElementById(id).addEventListener('click', () => sendRelativeTurn(side));
});
document.getElementById('mb-trail').addEventListener('click', () => { if (gameActive && !isPaused) socket.emit('toggle-trail'); });
document.getElementById('mb-view').addEventListener('click',  () => { if (gameActive) toggleView(); });
document.getElementById('mb-pause').addEventListener('click', () => { if (gameActive) togglePause(); });

function togglePause() {
  socket.emit(isPaused ? 'resume-game' : 'pause-game');
}

function toggleView() {
  viewMode = viewMode === 'first' ? 'top' : 'first';
  // The "camera subject" is the spectate target when spectating, own bike otherwise
  const subjectId = spectating ? spectateTarget : myId;
  const p = players[subjectId];
  if (p && p.mesh) {
    p.mesh.visible = viewMode === 'top';
    if (viewMode === 'first') {
      camAngleY = CAM_ANGLE[p.dir];
      camera.rotation.y = camAngleY;
      camera.rotation.x = -0.05;
      camera.rotation.z = 0;
    }
  }
  const btn = document.getElementById('mb-view');
  if (btn) btn.textContent = viewMode === 'top' ? '1ST' : 'CAM';
}

// ── Spectator mode ─────────────────────────────────────────────────────────
function startSpectating() {
  const aliveEntry = Object.entries(players).find(([id, p]) => p.alive && id !== myId);
  if (!aliveEntry) return; // no one left to watch — game-over will fire anyway
  spectating = true;
  spectateTarget = aliveEntry[0];
  if (viewMode === 'first') players[spectateTarget].mesh.visible = false;
  camAngleY = CAM_ANGLE[players[spectateTarget].dir];
  updateSpectateHUD();
}

function cycleSpectateTarget() {
  // Restore mesh of previous target (if still alive and in first-person mode)
  if (spectateTarget && players[spectateTarget]?.alive && viewMode === 'first') {
    players[spectateTarget].mesh.visible = true;
  }
  const aliveIds = Object.entries(players)
    .filter(([id, p]) => p.alive && id !== myId)
    .map(([id]) => id);
  if (aliveIds.length === 0) { spectating = false; return; }
  const idx = aliveIds.indexOf(spectateTarget);
  spectateTarget = aliveIds[(idx + 1) % aliveIds.length];
  if (viewMode === 'first') players[spectateTarget].mesh.visible = false;
  camAngleY = CAM_ANGLE[players[spectateTarget].dir];
  updateSpectateHUD();
}

function updateSpectateHUD() {
  const p = players[spectateTarget];
  if (!p) return;
  const hud = document.getElementById('spectate-hud');
  const nameEl = document.getElementById('spectate-name');
  hud.style.display = 'flex';
  nameEl.textContent = 'SPECTATING: ' + p.name;
  nameEl.style.color = p.color;
  nameEl.style.textShadow = `0 0 8px ${p.color}`;
}

function sendRelativeTurn(side) {
  if (!gameActive || isPaused) return;
  const me = players[myId];
  if (!me || !me.alive) return;
  const cur = me.serverDir || me.dir;
  const dir = side === 'left' ? TURN_LEFT[cur] : TURN_RIGHT[cur];
  if (!dir || dir === cur) return;
  me.dir = dir;
  socket.emit('turn', { dir });
}

// ── Swipe controls ─────────────────────────────────────────────────────────
let touchStartX = 0, touchStartY = 0;
document.addEventListener('touchstart', e => {
  touchStartX = e.touches[0].clientX;
  touchStartY = e.touches[0].clientY;
}, { passive: true });

document.addEventListener('touchend', e => {
  if (!gameActive || isPaused) return;
  const dx = e.changedTouches[0].clientX - touchStartX;
  const dy = e.changedTouches[0].clientY - touchStartY;
  const dist = Math.max(Math.abs(dx), Math.abs(dy));
  if (dist < 30) {
    // Tap: cycle spectate target when dead
    if (spectating) cycleSpectateTarget();
    return;
  }
  // Swipe: turn (only when alive)
  if (!spectating && Math.abs(dx) >= Math.abs(dy)) {
    sendRelativeTurn(dx > 0 ? 'right' : 'left');
  }
}, { passive: true });
document.getElementById('play-again-btn').addEventListener('click', () => {
  // Host restarts: server resets room → triggers lobby-update → all clients see waiting room
  socket.emit('restart-game');
});
document.getElementById('leave-btn').addEventListener('click', () => {
  teardownVoice();
  document.getElementById('end-screen').style.display     = 'none';
  document.getElementById('game-container').style.display = 'none';
  document.getElementById('lobby').style.display          = 'flex';
  gameActive = false; spectating = false; spectateTarget = null;
  myId = null; isHost = false;
});

// ── Bike Designer ──────────────────────────────────────────────────────────
const SAVE_KEY = 'tron-bike-v1';

// Preset part definitions (matches the existing bike functions' geometry)
const PRESETS = {
  blade: [
    { w:0.56, h:0.13, d:1.80, x:0,     y:0.13,  z:0,     c:'dark'  },
    { w:0.36, h:0.17, d:1.32, x:0,     y:0.32,  z:0.04,  c:'dark'  },
    { w:0.28, h:0.13, d:0.58, x:0,     y:0.46,  z:-0.10, c:'glass' },
    { w:0.58, h:0.022,d:1.82, x:0,     y:0.022, z:0,     c:'glow'  },
    { w:0.38, h:0.022,d:1.34, x:0,     y:0.412, z:0.04,  c:'glow'  },
    { w:0.022,h:0.15, d:1.82, x:-0.29, y:0.13,  z:0,     c:'glow'  },
    { w:0.022,h:0.15, d:1.82, x:0.29,  y:0.13,  z:0,     c:'glow'  },
    { w:0.58, h:0.15, d:0.022,x:0,     y:0.13,  z:-0.91, c:'glow'  },
    { w:0.58, h:0.15, d:0.022,x:0,     y:0.13,  z:0.91,  c:'glow'  },
  ],
  tank: [
    { w:0.95, h:0.18, d:2.0,  x:0,     y:0.18,  z:0,     c:'dark'  },
    { w:0.75, h:0.22, d:1.55, x:0,     y:0.4,   z:0,     c:'dark'  },
    { w:0.1,  h:0.42, d:1.6,  x:-0.52, y:0.22,  z:0,     c:'dark'  },
    { w:0.1,  h:0.42, d:1.6,  x:0.52,  y:0.22,  z:0,     c:'dark'  },
    { w:0.5,  h:0.18, d:0.55, x:0,     y:0.6,   z:-0.15, c:'dark'  },
    { w:0.97, h:0.03, d:2.02, x:0,     y:0.03,  z:0,     c:'glow'  },
    { w:0.03, h:0.44, d:2.02, x:-0.48, y:0.22,  z:0,     c:'glow'  },
    { w:0.03, h:0.44, d:2.02, x:0.48,  y:0.22,  z:0,     c:'glow'  },
  ],
  speeder: [
    { w:0.22, h:0.09, d:2.1,  x:0,     y:0.35,  z:0,     c:'dark'  },
    { w:0.14, h:0.07, d:1.6,  x:0,     y:0.44,  z:0,     c:'dark'  },
    { w:0.9,  h:0.025,d:0.28, x:0,     y:0.52,  z:0.85,  c:'dark'  },
    { w:0.24, h:0.015,d:2.12, x:0,     y:0.31,  z:0,     c:'glow'  },
    { w:0.015,h:0.1,  d:2.12, x:-0.12, y:0.38,  z:0,     c:'glow'  },
    { w:0.015,h:0.1,  d:2.12, x:0.12,  y:0.38,  z:0,     c:'glow'  },
    { w:0.9,  h:0.015,d:0.28, x:0,     y:0.54,  z:0.85,  c:'glow'  },
    { w:0.18, h:0.06, d:0.08, x:0,     y:0.36,  z:1.1,   c:'glow'  },
  ],
  scratch: [],   // truly empty — start from nothing
};

// ── Shape library ───────────────────────────────────────────────────────────
const SHAPES = [
  { id:'box',          label:'Box',           keys:'cube block rect slab flat square' },
  { id:'sphere',       label:'Sphere',         keys:'ball round orb globe circle egg' },
  { id:'cylinder',     label:'Cylinder',       keys:'tube pipe column pillar round rod' },
  { id:'cone',         label:'Cone',           keys:'spike tip point pyramid arrow' },
  { id:'torus',        label:'Ring',           keys:'ring torus donut circle hoop loop band' },
  { id:'capsule',      label:'Capsule',        keys:'pill oval bean rounded stretched' },
  { id:'tetrahedron',  label:'Tetrahedron',    keys:'pyramid triangle 4 spike gem' },
  { id:'octahedron',   label:'Octahedron',     keys:'diamond gem crystal 8 facet' },
  { id:'icosahedron',  label:'Icosahedron',    keys:'sphere low poly ball 20 facet' },
  { id:'dodecahedron', label:'Dodecahedron',   keys:'pentagon 12 facet sphere' },
  { id:'torusknot',    label:'Torus Knot',     keys:'knot twist pretzel braid loop' },
  { id:'wedge',        label:'Wedge / Ramp',   keys:'slope ramp wedge angle triangle' },
  { id:'wheel',        label:'Tron Wheel',     keys:'wheel tron cycle tire rim disc ring flat' },
  { id:'curve',        label:'Curve / Arc',    keys:'curve arc bend arc sweep pipe tube curved' },
];

// Map shape id → { axis labels [W,H,D], which sliders are relevant }
const SHAPE_AXES = {
  box:          ['W','H','D'],
  sphere:       ['R','—','—'],
  cylinder:     ['R','H','—'],
  cone:         ['R','H','—'],
  torus:        ['R','Tube','—'],
  capsule:      ['R','Len','—'],
  tetrahedron:  ['R','—','—'],
  octahedron:   ['R','—','—'],
  icosahedron:  ['R','—','—'],
  dodecahedron: ['R','—','—'],
  torusknot:    ['R','Tube','—'],
  wedge:        ['W','H','D'],
  wheel:        ['R','Thk','—'],
  curve:        ['R','Tube','—'],
};

function makeShapeGeo(p) {
  const s = p.shape || 'box';
  switch (s) {
    case 'sphere':       return new THREE.SphereGeometry(Math.max(0.01, p.w / 2), 18, 12);
    case 'cylinder':     return new THREE.CylinderGeometry(Math.max(0.01,p.w/2), Math.max(0.01,p.w/2), Math.max(0.01,p.h), 20);
    case 'cone':         return new THREE.ConeGeometry(Math.max(0.01,p.w/2), Math.max(0.01,p.h), 18);
    case 'torus':        return new THREE.TorusGeometry(Math.max(0.05,p.w/2), Math.max(0.01, Math.min(p.h/2, p.w/3)), 10, 32);
    case 'capsule':      return new THREE.CapsuleGeometry(Math.max(0.01,p.w/2), Math.max(0,p.h), 8, 16);
    case 'tetrahedron':  return new THREE.TetrahedronGeometry(Math.max(0.01,p.w/2));
    case 'octahedron':   return new THREE.OctahedronGeometry(Math.max(0.01,p.w/2));
    case 'icosahedron':  return new THREE.IcosahedronGeometry(Math.max(0.01,p.w/2));
    case 'dodecahedron': return new THREE.DodecahedronGeometry(Math.max(0.01,p.w/2));
    case 'torusknot':    return new THREE.TorusKnotGeometry(Math.max(0.05,p.w/3), Math.max(0.01,p.h/4), 80, 10);
    case 'wedge': {
      // A wedge is a box sheared so the front face tapers to zero height
      const geo = new THREE.BufferGeometry();
      const w=p.w/2, h=p.h, d=p.d/2;
      const verts = new Float32Array([
        -w,0,-d,  w,0,-d,  w,0,d,  -w,0,d,   // bottom 4
        -w,h,-d,  w,h,-d,                       // back top 2 (front is 0)
      ]);
      const idx = new Uint16Array([
        0,1,2, 0,2,3,                 // bottom
        4,1,0, 4,5,1,                 // back face
        0,3,4,                        // left tri
        1,5,2,                        // right tri
        3,2,5, 3,5,4,                 // top slope
      ]);
      geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.computeVertexNormals();
      return geo;
    }
    case 'wheel': {
      // Flat disc ring (like a Tron wheel) — LatheGeometry profile: outer rim, flat on both sides
      const outerR = Math.max(0.05, p.w / 2);
      const innerR = Math.max(0.01, outerR * 0.52);
      const half   = Math.max(0.004, p.h / 2);
      const pts = [
        new THREE.Vector2(innerR, -half),
        new THREE.Vector2(outerR, -half),
        new THREE.Vector2(outerR,  half),
        new THREE.Vector2(innerR,  half),
        new THREE.Vector2(innerR, -half),
      ];
      return new THREE.LatheGeometry(pts, 36);
    }
    case 'curve':
      // Curved tube arc (half-circle sweep)
      return new THREE.TorusGeometry(Math.max(0.05,p.w/2), Math.max(0.01, Math.min(p.h/2, p.w/3)), 10, 24, Math.PI);
    default:             return new THREE.BoxGeometry(Math.max(0.01,p.w), Math.max(0.01,p.h), Math.max(0.01,p.d));
  }
}

let designerParts   = [];
let dScene = null, dCamera = null, dRenderer = null, dGroup = null;
let dAnimId = null, dControls = null, selectedPartIdx = -1;
let designerColor   = '#00e5ff';

function openDesigner() {
  designerColor = players[myId]?.color || '#00e5ff';
  selectedPartIdx = -1;
  const saved = loadSavedBike();
  designerParts = saved || JSON.parse(JSON.stringify(PRESETS[myBikeStyle] || PRESETS.blade));
  document.getElementById('bike-designer').style.display = 'flex';
  initDesignerScene();
  renderPartsList();
}

function closeDesigner() {
  document.getElementById('bike-designer').style.display = 'none';
  if (dAnimId) { cancelAnimationFrame(dAnimId); dAnimId = null; }
  if (dControls) { dControls.dispose(); dControls = null; }
  if (dRenderer) { dRenderer.dispose(); dRenderer = null; }
  dScene = null; dCamera = null; dGroup = null;
}

function initDesignerScene() {
  const canvas = document.getElementById('bike-preview-canvas');
  dRenderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  dRenderer.setSize(340, 340);
  dRenderer.shadowMap.enabled = true;
  dScene  = new THREE.Scene();
  dScene.background = new THREE.Color(0x010108);
  dCamera = new THREE.PerspectiveCamera(45, 1, 0.01, 50);
  dCamera.position.set(0, 2.0, 4.0);
  dCamera.lookAt(0, 0.3, 0);

  // Lighting for 3-D print preview feel
  const ambient = new THREE.AmbientLight(0xffffff, 0.35);
  dScene.add(ambient);
  const key = new THREE.DirectionalLight(0xffffff, 1.1);
  key.position.set(3, 6, 4);
  key.castShadow = true;
  dScene.add(key);
  const fill = new THREE.DirectionalLight(0x8899ff, 0.4);
  fill.position.set(-3, 2, -2);
  dScene.add(fill);

  // Grid floor reference
  const grid = new THREE.GridHelper(6, 24, 0x1a2a3a, 0x0d1a24);
  grid.position.y = -0.01;
  dScene.add(grid);

  dGroup = new THREE.Group();
  dScene.add(dGroup);

  dControls = new OrbitControls(dCamera, canvas);
  dControls.enableDamping = true;
  dControls.dampingFactor = 0.1;
  dControls.minDistance   = 1.5;
  dControls.maxDistance   = 10;
  dControls.target.set(0, 0.3, 0);
  dControls.update();

  rebuildDesignerMesh();
  animateDesigner();
}

function _partMat(c, col, side = THREE.FrontSide) {
  // c can still be legacy 'hollow' — treat as dark
  const realC = c === 'hollow' ? 'dark' : c;
  if (realC === 'glow')  return new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.4, roughness: 0.3, metalness: 0.6, side });
  if (realC === 'glass') return new THREE.MeshStandardMaterial({ color: 0x003c66, transparent: true, opacity: 0.75, roughness: 0.05, metalness: 0.0, side });
  return new THREE.MeshStandardMaterial({ color: 0x0a0a1a, roughness: 0.7, metalness: 0.3, side });
}

function rebuildDesignerMesh() {
  if (!dGroup) return;
  while (dGroup.children.length) dGroup.remove(dGroup.children[0]);
  const col = new THREE.Color(designerColor);
  designerParts.forEach((p, i) => {
    const isSelected = i === selectedPartIdx;
    const D2R = Math.PI / 180;
    const rot = [(p.rx||0)*D2R, (p.ry||0)*D2R, (p.rz||0)*D2R];
    const isHollow = p.hollow || p.c === 'hollow'; // legacy compat
    const geo = makeShapeGeo(p);

    if (isHollow) {
      // Hollow: faint transparent outer skin + visible inner wall + always-on edges
      const t = Math.max(0.005, p.thickness || 0.1);
      const outerMat = new THREE.MeshStandardMaterial({ color: col, transparent: true, opacity: 0.08, side: THREE.FrontSide, depthWrite: false });
      const outerM = new THREE.Mesh(geo, outerMat);
      outerM.position.set(p.x, p.y, p.z); outerM.rotation.set(...rot);
      dGroup.add(outerM);

      // Inner wall (shrunk by thickness, BackSide so it faces inward)
      const innerP = { ...p, w: Math.max(0.01, p.w - t*2), h: Math.max(0.01, p.h - t*2), d: Math.max(0.01, p.d - t*2) };
      const innerGeo = makeShapeGeo(innerP);
      const innerMat = _partMat(p.c, col, THREE.BackSide);
      const innerM = new THREE.Mesh(innerGeo, innerMat);
      innerM.position.set(p.x, p.y, p.z); innerM.rotation.set(...rot);
      dGroup.add(innerM);
    } else {
      // Solid outer mesh
      const m = new THREE.Mesh(geo, _partMat(p.c, col, THREE.FrontSide));
      m.position.set(p.x, p.y, p.z);
      m.rotation.set(...rot);
      m.castShadow = true; m.receiveShadow = true;
      dGroup.add(m);
    }

    // Edge lines: selected = white, glow = team colour, hollow = always coloured
    const edgeColor = isSelected ? 0xffffff : (p.c === 'glow' || isHollow ? col : null);
    if (edgeColor !== null) {
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo),
        new THREE.LineBasicMaterial({ color: edgeColor })
      );
      edges.position.set(p.x, p.y, p.z);
      edges.rotation.set(...rot);
      dGroup.add(edges);
    }
  });
}

function animateDesigner() {
  dAnimId = requestAnimationFrame(animateDesigner);
  dControls?.update();
  dRenderer?.render(dScene, dCamera);
}

function renderPartsList() {
  const list = document.getElementById('parts-list');
  list.innerHTML = '';
  document.getElementById('parts-count').textContent = `${designerParts.length}/20`;
  document.getElementById('add-part-btn').disabled = designerParts.length >= 20;

  designerParts.forEach((p, i) => {
    const card = document.createElement('div');
    card.className = 'part-card';
    const isSelected = i === selectedPartIdx;
    const shapeAxes = SHAPE_AXES[p.shape || 'box'] || ['W','H','D'];
    const shapeName = SHAPES.find(s => s.id === (p.shape||'box'))?.label || 'Box';
    card.innerHTML = `
      <div class="part-card-header${isSelected ? ' selected' : ''}">
        <span>PART ${i + 1} <span class="part-shape-tag">${shapeName}</span></span>
        <button class="part-action-btn part-sel-btn" data-i="${i}">${isSelected ? '★' : 'SEL'}</button>
        <button class="part-action-btn part-dup-btn" data-i="${i}">DUP</button>
        <button class="part-action-btn part-ctr-btn" data-i="${i}">CTR</button>
        <button class="part-del-btn" data-i="${i}">DEL</button>
      </div>
      ${['w','h','d'].map((ax, ai) => `
        <div class="part-row${shapeAxes[ai]==='—'?' dim-row':''}">
          <label>${shapeAxes[ai]}</label>
          <input type="range" data-i="${i}" data-ax="${ax}" min="0.01" max="2.5" step="0.01" value="${p[ax].toFixed(2)}"${shapeAxes[ai]==='—'?' disabled':''}>
          <span>${p[ax].toFixed(2)}</span>
        </div>`).join('')}
      ${['x','y','z'].map(ax => `
        <div class="part-row">
          <label>${ax.toUpperCase()}</label>
          <input type="range" data-i="${i}" data-ax="${ax}" min="-1.5" max="1.5" step="0.01" value="${p[ax].toFixed(2)}">
          <span>${p[ax].toFixed(2)}</span>
        </div>`).join('')}
      <div class="part-row-sep"></div>
      ${['rx','ry','rz'].map(ax => `
        <div class="part-row rot-row">
          <label>${ax.toUpperCase()}</label>
          <input type="range" data-i="${i}" data-ax="${ax}" min="-180" max="180" step="1" value="${(p[ax]||0).toFixed(0)}">
          <span>${(p[ax]||0).toFixed(0)}°</span>
        </div>`).join('')}
      <div class="part-color-row">
        <label>MAT</label>
        ${['dark','glow','glass'].map(c => `<button class="part-color-btn${p.c===c?' active':''}" data-i="${i}" data-c="${c}">${c.toUpperCase()}</button>`).join('')}
        <button class="part-hollow-btn${p.hollow?' active':''}" data-i="${i}">◈ HOLLOW</button>
      </div>
      ${p.hollow ? `<div class="part-row thickness-row">
        <label>THK</label>
        <input type="range" data-i="${i}" data-ax="thickness" min="0.01" max="0.4" step="0.01" value="${(p.thickness||0.1).toFixed(2)}">
        <span>${(p.thickness||0.1).toFixed(2)}</span>
      </div>` : ''}`;
    list.appendChild(card);
  });

  // Delegate events
  list.querySelectorAll('.part-sel-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.i);
      selectedPartIdx = selectedPartIdx === idx ? -1 : idx;
      rebuildDesignerMesh(); renderPartsList();
    });
  });
  list.querySelectorAll('.part-dup-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (designerParts.length >= 20) return;
      const idx = Number(btn.dataset.i);
      const copy = { ...designerParts[idx], x: designerParts[idx].x + 0.1, y: designerParts[idx].y + 0.05 };
      designerParts.splice(idx + 1, 0, copy);
      selectedPartIdx = idx + 1;
      rebuildDesignerMesh(); renderPartsList();
    });
  });
  list.querySelectorAll('.part-ctr-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.i);
      Object.assign(designerParts[idx], { x:0, y:0, z:0, rx:0, ry:0, rz:0 });
      rebuildDesignerMesh(); renderPartsList();
    });
  });
  list.querySelectorAll('.part-del-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.i);
      designerParts.splice(idx, 1);
      if (selectedPartIdx === idx) selectedPartIdx = -1;
      else if (selectedPartIdx > idx) selectedPartIdx--;
      rebuildDesignerMesh(); renderPartsList();
    });
  });
  list.querySelectorAll('input[type=range]').forEach(inp => {
    inp.addEventListener('input', () => {
      const i = Number(inp.dataset.i), ax = inp.dataset.ax;
      const val = parseFloat(inp.value);
      designerParts[i][ax] = val;
      const isRot = ax.startsWith('r') && ax.length === 2;
      inp.nextElementSibling.textContent = isRot ? `${val.toFixed(0)}°` : val.toFixed(2);
      rebuildDesignerMesh();
    });
  });
  list.querySelectorAll('.part-color-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.i);
      designerParts[i].c = btn.dataset.c;
      rebuildDesignerMesh(); renderPartsList();
    });
  });
  list.querySelectorAll('.part-hollow-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.i);
      designerParts[i].hollow = !designerParts[i].hollow;
      if (!designerParts[i].thickness) designerParts[i].thickness = 0.1;
      rebuildDesignerMesh(); renderPartsList();
    });
  });
}

document.getElementById('add-part-btn').addEventListener('click', () => {
  if (designerParts.length >= 20) return;
  designerParts.push({ shape:'box', w:0.4, h:0.1, d:1.0, x:0, y:0.1, z:0, rx:0, ry:0, rz:0, c:'dark' });
  selectedPartIdx = designerParts.length - 1;
  rebuildDesignerMesh(); renderPartsList();
});

// ── Shape search ────────────────────────────────────────────────────────────
const shapeSearchInput   = document.getElementById('shape-search');
const shapeResultsEl     = document.getElementById('shape-results');

function renderShapeResults(query) {
  const q = query.trim().toLowerCase();
  const matches = q === ''
    ? SHAPES
    : SHAPES.filter(s => s.label.toLowerCase().includes(q) || s.keys.includes(q));
  shapeResultsEl.innerHTML = '';
  matches.forEach(s => {
    const btn = document.createElement('button');
    btn.className = 'shape-result-btn';
    btn.textContent = s.label;
    btn.addEventListener('click', () => {
      if (designerParts.length >= 20) return;
      designerParts.push({ shape:s.id, w:0.4, h:0.4, d:0.4, x:0, y:0.2, z:0, rx:0, ry:0, rz:0, c:'dark' });
      selectedPartIdx = designerParts.length - 1;
      rebuildDesignerMesh(); renderPartsList();
      shapeSearchInput.value = '';
      shapeResultsEl.style.display = 'none';
    });
    shapeResultsEl.appendChild(btn);
  });
  shapeResultsEl.style.display = matches.length ? 'flex' : 'none';
}

shapeSearchInput.addEventListener('focus', () => renderShapeResults(shapeSearchInput.value));
shapeSearchInput.addEventListener('input', () => renderShapeResults(shapeSearchInput.value));
shapeSearchInput.addEventListener('blur', () => {
  // Delay hide so clicks on results register first
  setTimeout(() => { shapeResultsEl.style.display = 'none'; }, 180);
});

document.querySelectorAll('.preset-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.preset;
    designerParts = JSON.parse(JSON.stringify(PRESETS[key] || PRESETS.blade));
    document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    rebuildDesignerMesh(); renderPartsList();
  });
});

document.getElementById('designer-save-btn').addEventListener('click', () => {
  saveBike(designerParts);
  socket.emit('set-custom-bike', { parts: designerParts });
  socket.emit('player-ready', { ready: true });
  closeDesigner();
});

document.getElementById('designer-cancel-btn').addEventListener('click', closeDesigner);
document.getElementById('designer-close-btn').addEventListener('click', closeDesigner);

function saveBike(parts) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(parts)); } catch (_) {}
}
function loadSavedBike() {
  try {
    const s = localStorage.getItem(SAVE_KEY);
    return s ? JSON.parse(s) : null;
  } catch (_) { return null; }
}

// ── Team chat ──────────────────────────────────────────────────────────────
let chatOpen = false;

function openChat() {
  if (gameMode !== 'teams') return;
  chatOpen = true;
  const panel = document.getElementById('chat-panel');
  panel.classList.add('open');
  document.getElementById('chat-input').focus();
}

function closeChat() {
  chatOpen = false;
  document.getElementById('chat-panel').classList.remove('open');
  document.getElementById('chat-input').value = '';
}

function appendChatMsg(name, text, color) {
  const msgs = document.getElementById('chat-messages');
  const div = document.createElement('div');
  div.className = 'chat-msg';
  div.innerHTML = `<span style="color:${color || '#aaa'}">${name}:</span> ${text}`;
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
}

socket.on('team-chat', ({ name, text, color }) => {
  appendChatMsg(name, text, color);
});

document.getElementById('chat-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    const text = e.target.value.trim();
    if (text) socket.emit('team-chat', { text });
    closeChat();
  } else if (e.key === 'Escape') {
    closeChat();
  }
  e.stopPropagation();
});


// ── WebRTC voice chat ──────────────────────────────────────────────────────
const STUN = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
let localStream = null;
const peers = {};  // id → RTCPeerConnection
let voiceReady = false;

async function initVoice() {
  if (gameMode !== 'teams') return;
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    // Start muted — user must hold V to talk
    localStream.getAudioTracks().forEach(t => { t.enabled = false; });
    voiceReady = true;
    const btn = document.getElementById('voice-btn');
    btn.style.display = 'inline-block';
    btn.textContent = '🎤 OFF';
  } catch (_) {
    voiceReady = false;
  }
}

function getOrCreatePeer(remoteId) {
  if (peers[remoteId]) return peers[remoteId];
  const pc = new RTCPeerConnection(STUN);
  peers[remoteId] = pc;
  if (localStream) localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
  pc.onicecandidate = e => {
    if (e.candidate) socket.emit('webrtc-signal', { to: remoteId, payload: { ice: e.candidate } });
  };
  pc.ontrack = e => {
    const audio = new Audio();
    audio.srcObject = e.streams[0];
    audio.play().catch(() => {});
  };
  return pc;
}

async function connectVoiceToTeammates() {
  if (!voiceReady) return;
  for (const [id, p] of Object.entries(players)) {
    if (id === myId || !p.alive || (gameMode === 'teams' && p.team !== myTeam)) continue;
    const pc = getOrCreatePeer(id);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket.emit('webrtc-signal', { to: id, payload: { sdp: pc.localDescription } });
  }
}

socket.on('webrtc-signal', async ({ from, payload }) => {
  if (gameMode !== 'teams') return;
  const pc = getOrCreatePeer(from);
  if (payload.sdp) {
    await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
    if (payload.sdp.type === 'offer') {
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('webrtc-signal', { to: from, payload: { sdp: pc.localDescription } });
    }
  } else if (payload.ice) {
    pc.addIceCandidate(new RTCIceCandidate(payload.ice)).catch(() => {});
  }
});

function teardownVoice() {
  for (const pc of Object.values(peers)) { try { pc.close(); } catch (_) {} }
  for (const k of Object.keys(peers)) delete peers[k];
  if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; }
  voiceReady = false;
  const btn = document.getElementById('voice-btn');
  if (btn) { btn.style.display = 'none'; btn.textContent = '🎤 OFF'; }
}

function setPTT(active) {
  if (!voiceReady || !localStream) return;
  localStream.getAudioTracks().forEach(t => { t.enabled = active; });
  const btn = document.getElementById('voice-btn');
  if (btn) {
    btn.textContent = active ? '🎤 ON' : '🎤 OFF';
    btn.classList.toggle('active', active);
  }
}

// PTT keyboard (hold V)
document.addEventListener('keydown', e => {
  if (e.key === 'v' || e.key === 'V') {
    if (!chatOpen) setPTT(true);
  }
});
document.addEventListener('keyup', e => {
  if (e.key === 'v' || e.key === 'V') setPTT(false);
});

// PTT button
const voiceBtn = document.getElementById('voice-btn');
voiceBtn.addEventListener('mousedown',  () => setPTT(true));
voiceBtn.addEventListener('touchstart', () => setPTT(true), { passive: true });
voiceBtn.addEventListener('mouseup',    () => setPTT(false));
voiceBtn.addEventListener('touchend',   () => setPTT(false), { passive: true });
voiceBtn.addEventListener('mouseleave', () => setPTT(false));

// ── Render loop ────────────────────────────────────────────────────────────
function animate() {
  requestAnimationFrame(animate);
  if (gameActive && !isPaused) updateScene();
  composer.render();
}
animate();
