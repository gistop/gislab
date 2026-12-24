/**
 * 等高线 · 三维地形与水平切面
 * ------------------------------------------------------------
 * 数据：内联合成 DEM（几个高斯山包 + 噪声），不依赖外部文件。
 * 渲染：Three.js 三维地形 + 半透明切平面 + 等高线（Marching Squares）
 * 交互：OrbitControls 旋转 / 切面数量 / 等高距 / 当前高度 / 显示开关
 */

import * as THREE from '../../rs-cube/vendor/three.module.js';
import { OrbitControls } from '../../rs-cube/vendor/OrbitControls.js';

const $ = (id) => document.getElementById(id);

/* ═════════════════════════════════════════════════════════
   1. DEM：合成地形
   ═════════════════════════════════════════════════════════ */
const N = 96;                       // 网格分辨率
const MAX_M = 1500;                 // 最高海拔（米）

/* 值噪声（确定性哈希 → 平滑插值），用于分形起伏 */
function hash2(ix, iy) {
  let h = (ix * 374761393 + iy * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177 | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}
/* 分形布朗运动：多倍频叠加，越叠越细 */
function fbm(x, y, oct) {
  let v = 0, amp = 0.5, freq = 1, norm = 0;
  for (let o = 0; o < oct; o++) {
    v += vnoise(x * freq, y * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.07;
  }
  return v / norm;
}

/* 脊状噪声：真实山地有"脊线"的特征，用 1-|2n-1| 制造尖锐的脊 */
function ridged(x, y, oct) {
  let v = 0, amp = 0.5, freq = 1, norm = 0, prev = 1;
  for (let o = 0; o < oct; o++) {
    let n = vnoise(x * freq, y * freq);
    n = 1 - Math.abs(2 * n - 1);
    n *= n;
    v += n * amp * prev;
    prev = n;
    norm += amp;
    amp *= 0.5;
    freq *= 2.1;
  }
  return v / norm;
}

const DEM = (function build() {
  const main = { x: 0.46, y: 0.50, h: 1.0, s: 0.26 };
  const sub  = { x: 0.76, y: 0.70, h: 0.42, s: 0.20 };
  const sub2 = { x: 0.22, y: 0.74, h: 0.36, s: 0.18 };
  const sub3 = { x: 0.62, y: 0.24, h: 0.30, s: 0.16 };

  const g = [];
  for (let j = 0; j < N; j++) {
    const row = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const x = i / (N - 1), y = j / (N - 1);

      /* 1) 山体：用指数衰减 + 幂次让山顶尖锐、山坡陡 */
      const dx = x - main.x, dy = y - main.y;
      const r = Math.sqrt(dx * dx + dy * dy);
      let v = main.h * Math.exp(-r / main.s);

      const d2x = x - sub.x, d2y = y - sub.y;
      v += sub.h * Math.exp(-Math.sqrt(d2x * d2x + d2y * d2y) / sub.s);
      const d3x = x - sub2.x, d3y = y - sub2.y;
      v += sub2.h * Math.exp(-Math.sqrt(d3x * d3x + d3y * d3y) / sub2.s);
      const d4x = x - sub3.x, d4y = y - sub3.y;
      v += sub3.h * Math.exp(-Math.sqrt(d4x * d4x + d4y * d4y) / sub3.s);

      /* 2) 山脊噪声：叠出真实山地的脊线和沟谷 */
      const ridge = ridged(x * 4.2 + 1.7, y * 4.2 + 8.3, 5);
      v *= 0.72 + 0.55 * ridge;

      /* 3) 细节起伏 */
      const detail = fbm(x * 11 + 3.3, y * 11 + 5.1, 4);
      v += (detail - 0.5) * 0.18 * (0.3 + 0.7 * Math.min(1, v));

      /* 4) 微沟 */
      const gully = fbm(x * 26 + 13.7, y * 26 + 7.3, 3);
      v += (gully - 0.5) * 0.05;

      row[i] = Math.max(0, Math.min(1, v));
    }
    g.push(row);
  }
  /* 归一化，保留相对高差 */
  let mx = 0, mn = 1;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (g[j][i] > mx) mx = g[j][i];
    if (g[j][i] < mn) mn = g[j][i];
  }
  const span = (mx - mn) || 1;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) g[j][i] = (g[j][i] - mn) / span;
  return g;
})();

let DEM_MAX = 0, DEM_MIN = 1;
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  if (DEM[j][i] > DEM_MAX) DEM_MAX = DEM[j][i];
  if (DEM[j][i] < DEM_MIN) DEM_MIN = DEM[j][i];
}

/** 高程（米）→ 场景单位：0..1 对应平面边长 1 */
const elevToY = (v) => v * 0.55;
const elevMeters = (v) => v * MAX_M;

/* ═════════════════════════════════════════════════════════
   2. Marching Squares：等高线
   ═════════════════════════════════════════════════════════ */
function marchingSquares(g, level) {
  const n = g.length;
  const segs = [];
  const val = (i, j) => g[j][i];
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const v0 = val(i, j), v1 = val(i + 1, j);
      const v2 = val(i + 1, j + 1), v3 = val(i, j + 1);
      const idx = (v0 > level ? 1 : 0) | (v1 > level ? 2 : 0) |
                  (v2 > level ? 4 : 0) | (v3 > level ? 8 : 0);
      if (idx === 0 || idx === 15) continue;

      const t = (a, b) => (level - a) / (b - a);
      const px = [];
      if ((idx & 1) !== ((idx >> 1) & 1)) px.push([i + t(v0, v1), j]);
      if (((idx >> 1) & 1) !== ((idx >> 2) & 1)) px.push([i + 1, j + t(v1, v2)]);
      if (((idx >> 2) & 1) !== ((idx >> 3) & 1)) px.push([i + t(v3, v2), j + 1]);
      if (((idx >> 3) & 1) !== (idx & 1)) px.push([i, j + t(v0, v3)]);

      if (px.length >= 2) {
        segs.push([
          px[0][0] / (n - 1), px[0][1] / (n - 1),
          px[1][0] / (n - 1), px[1][1] / (n - 1),
        ]);
      }
    }
  }
  return segs;
}

/* ═════════════════════════════════════════════════════════
   3. Three.js 场景
   ═════════════════════════════════════════════════════════ */
const state = {
  count: 1,             // 切平面数量
  intervalIdx: 2,       // 等高距档位 0..3
  alti: 55,             // 当前切面高度 0..100
  zoom: 1.0,            // 模型缩放 0.2..3
  showTerrain: true,
  showPlanes: true,
  showContours: true,
  showBase: true,
};

const INTERVALS = [100, 150, 300, 600];   // 米

const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 60);
const HOME = { pos: new THREE.Vector3(2.15, 2.15, 2.15), target: new THREE.Vector3(0, -0.30, 0) };
camera.position.copy(HOME.pos);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.target.copy(HOME.target);
controls.minDistance = 0.8;
controls.maxDistance = 5;
controls.maxPolarAngle = Math.PI * 0.49;

/* 灯光 */
scene.add(new THREE.AmbientLight(0xffffff, 0.55));
const key = new THREE.DirectionalLight(0xfff4e0, 1.15);
key.position.set(-1.2, 1.8, 1.0);
scene.add(key);
const fill = new THREE.DirectionalLight(0x8fb8ff, 0.30);
fill.position.set(1.4, 0.6, -1.2);
scene.add(fill);
const rim = new THREE.DirectionalLight(0xa8c8ff, 0.22);
rim.position.set(0.3, 0.4, -1.6);
scene.add(rim);

/* ═════════════════════════════════════════════════════════
   4. 地形网格（PlaneGeometry 顶点置高）
   ═════════════════════════════════════════════════════════ */
const terrainGroup = new THREE.Group();
scene.add(terrainGroup);

const terrainGeo = new THREE.BufferGeometry();
{
  const positions = [];
  const colors = [];
  const indices = [];

  /* 顶部高程色带（jet 变体，和 gislab 一致） */
  /* 真实地表分带：低地植被 → 裸土 → 岩石 → 高山雪 */
  const colorOf = (v) => {
    const t = Math.max(0, Math.min(1, v));
    /* 关键色带（海拔从低到高） */
    const stops = [
      [0.00, 0.20, 0.34, 0.16],   /* 低地：深绿植被 */
      [0.22, 0.27, 0.42, 0.18],   /* 植被带 */
      [0.42, 0.45, 0.38, 0.21],   /* 过渡：灌丛 */
      [0.55, 0.52, 0.42, 0.28],   /* 裸土 */
      [0.70, 0.46, 0.42, 0.36],   /* 岩石 */
      [0.85, 0.62, 0.60, 0.56],   /* 高山裸岩 */
      [0.97, 0.94, 0.95, 0.96],   /* 山顶：雪 */
    ];
    for (let k = 0; k < stops.length - 1; k++) {
      if (t >= stops[k][0] && t <= stops[k + 1][0]) {
        const a = stops[k], b = stops[k + 1];
        const f = (t - a[0]) / (b[0] - a[0] || 1);
        return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f];
      }
    }
    return [stops[stops.length - 1][1], stops[stops.length - 1][2], stops[stops.length - 1][3]];
  };

  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = i / (N - 1) - 0.5;
      const z = j / (N - 1) - 0.5;
      const v = DEM[j][i];
      positions.push(x, elevToY(v), z);
      const c = colorOf(v);
      colors.push(c[0], c[1], c[2]);
    }
  }
  for (let j = 0; j < N - 1; j++) {
    for (let i = 0; i < N - 1; i++) {
      const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  terrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  terrainGeo.setIndex(indices);
  terrainGeo.computeVertexNormals();
}

const terrainMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.95,
  metalness: 0.0,
  side: THREE.DoubleSide,
  flatShading: false,
});
const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
terrainGroup.add(terrainMesh);

/* 底座（让地形像个"方块"） */
{
  const baseGeo = new THREE.BoxGeometry(1.0, 0.10, 1.0);
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x2b3a45, roughness: 0.95 });
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = -0.05;
  terrainGroup.add(base);
}

/* ═════════════════════════════════════════════════════════
   5. 切平面 + 等高线
   ═════════════════════════════════════════════════════════ */
const planeGroup = new THREE.Group();
scene.add(planeGroup);

const contourGroup = new THREE.Group();
scene.add(contourGroup);

const baseGroup = new THREE.Group();
scene.add(baseGroup);

/* 把一个等高线段列表转成 BufferGeometry（三维 y 固定） */
function segsToLineGeometry(segs, y) {
  const pos = [];
  for (const s of segs) {
    pos.push(s[0] - 0.5, y, s[1] - 0.5);
    pos.push(s[2] - 0.5, y, s[3] - 0.5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/* 清空并重建切平面 / 等高线 / 底面投影 */
function rebuild() {
  /* --- 清空 --- */
  while (planeGroup.children.length) {
    const c = planeGroup.children.pop();
    c.geometry?.dispose(); c.material?.dispose();
  }
  while (contourGroup.children.length) {
    const c = contourGroup.children.pop();
    c.geometry?.dispose(); c.material?.dispose();
  }
  while (baseGroup.children.length) {
    const c = baseGroup.children.pop();
    c.geometry?.dispose(); c.material?.dispose();
  }

  const interval = INTERVALS[state.intervalIdx] / MAX_M;   // 归一化
  const curLevel = 0.02 + state.alti / 100 * 0.96;

  /* --- 1) 切平面：按数量均分高度，当前高度那条高亮 --- */
  const planes = state.count;
  for (let k = 0; k < planes; k++) {
    /* 多层时：当前高度那层由滑杆驱动，其余层按均分固定 */
    let lv;
    if (planes === 1) {
      lv = curLevel;
    } else {
      const fixed = 0.08 + (k + 0.5) / planes * 0.86;
      /* 谁离滑杆最近，谁就是"当前层"（被滑杆拉动） */
      const nearest = Math.round((curLevel - 0.08) / 0.86 * planes - 0.5);
      lv = (k === Math.max(0, Math.min(planes - 1, nearest))) ? curLevel : fixed;
    }
    const y = elevToY(lv);

    const geo = new THREE.PlaneGeometry(1.06, 1.06);
    const isCur = planes === 1 || Math.abs(lv - curLevel) < 0.5 / planes;
    const mat = new THREE.MeshBasicMaterial({
      color: 0x7fd1e8,
      transparent: true,
      opacity: isCur ? 0.16 : 0.055,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const plane = new THREE.Mesh(geo, mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = y;
    planeGroup.add(plane);

    /* 平面边框，让"玻璃板"有边界感 */
    const edge = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: isCur ? 0x9ad9ec : 0x3d5968, transparent: true, opacity: isCur ? 0.7 : 0.35 })
    );
    edge.rotation.x = -Math.PI / 2;
    edge.position.y = y;
    planeGroup.add(edge);

    /* 这条切高度的等高线（贴在平面上的线） */
    const segs = marchingSquares(DEM, lv);
    if (segs.length) {
      const lg = segsToLineGeometry(segs, y + 0.002);
      const lm = new THREE.LineBasicMaterial({
        color: isCur ? 0xffd89a : 0xa8c6d4,
        transparent: true,
        opacity: isCur ? 1 : 0.72,
        depthTest: false,       /* 浮在切平面之上，不被透明面遮住 */
        depthWrite: false,
      });
      contourGroup.add(new THREE.LineSegments(lg, lm));
    }
  }

  /* --- 2) 地形上所有等高线（按等高距） --- */
  for (let lv = interval; lv < 1; lv += interval) {
    const segs = marchingSquares(DEM, lv);
    if (!segs.length) continue;
    const lg = segsToLineGeometry(segs, elevToY(lv) + 0.001);
    const lm = new THREE.LineBasicMaterial({
      color: 0xfff2d8, transparent: true, opacity: 0.5,
    });
    contourGroup.add(new THREE.LineSegments(lg, lm));
  }

  /* --- 3) 底面投影（压平）：明显隔开 + 垂线连接 --- */
  if (state.showBase) {
    const BASE_Y = -0.62;                      /* 底面平面高度（山体盒子底部是 -0.05） */
    const BASE_SIZE = 1.10;

    /* 底面平面（浅色，带一点边框） */
    const baseGeo = new THREE.PlaneGeometry(BASE_SIZE, BASE_SIZE);
    const baseMat = new THREE.MeshBasicMaterial({
      color: 0x0f161c, transparent: true, opacity: 0.94,
      side: THREE.DoubleSide, depthWrite: false,
    });
    const basePlane = new THREE.Mesh(baseGeo, baseMat);
    basePlane.rotation.x = -Math.PI / 2;
    basePlane.position.y = BASE_Y;
    baseGroup.add(basePlane);

    /* 底面边框 */
    const bEdge = new THREE.LineSegments(
      new THREE.EdgesGeometry(baseGeo),
      new THREE.LineBasicMaterial({ color: 0x4a6274, transparent: true, opacity: 0.8 })
    );
    bEdge.rotation.x = -Math.PI / 2;
    bEdge.position.y = BASE_Y + 0.001;
    baseGroup.add(bEdge);

    /* 四条垂直投影线：从山体四角垂到底面（参考图的虚线） */
    const half = 0.5;
    const corners = [[-half, -half], [half, -half], [half, half], [-half, half]];
    const dropPts = [];
    corners.forEach(([cx, cz]) => {
      dropPts.push(cx, -0.05, cz, cx, BASE_Y, cz);
    });
    const dropGeo = new THREE.BufferGeometry();
    dropGeo.setAttribute('position', new THREE.Float32BufferAttribute(dropPts, 3));
    const dropLine = new THREE.LineSegments(dropGeo,
      new THREE.LineDashedMaterial({ color: 0x54687a, dashSize: 0.03, gapSize: 0.03, transparent: true, opacity: 0.65 }));
    dropLine.computeLineDistances();
    baseGroup.add(dropLine);

    /* 平面上的等高线（所有级别） */
    for (let lv = interval; lv < 1; lv += interval) {
      const segs = marchingSquares(DEM, lv);
      if (!segs.length) continue;
      const lg = segsToLineGeometry(segs, BASE_Y + 0.004);
      const lm = new THREE.LineBasicMaterial({
        color: 0x8fb2c5, transparent: true, opacity: 0.85,
      });
      baseGroup.add(new THREE.LineSegments(lg, lm));
    }
    /* 当前高度那条高亮（金色） */
    const cur = marchingSquares(DEM, curLevel);
    if (cur.length) {
      const lg = segsToLineGeometry(cur, BASE_Y + 0.006);
      baseGroup.add(new THREE.LineSegments(lg,
        new THREE.LineBasicMaterial({ color: 0xe2b979, transparent: true, opacity: 1 })));
    }
  }

  /* --- 4) 可见性 --- */
  terrainGroup.visible = state.showTerrain;
  planeGroup.visible = state.showPlanes;
  contourGroup.visible = state.showContours;
}

/* ═════════════════════════════════════════════════════════
   6. 高程刻度轴（HTML 标签，跟着相机）
   ═════════════════════════════════════════════════════════ */
function buildElevTicks() {
  const el = $('elevTicks');
  if (!el) return;
  el.innerHTML = '<div class="elev-axis-line"></div>';
  const ticks = [0, 300, 600, 900, 1200, 1500];
  ticks.forEach((m) => {
    const d = document.createElement('div');
    d.className = 'elev-tick';
    d.textContent = m;
    el.appendChild(d);
  });
}

/* 刻度位置：把 3D 点 (-0.58, y, 0.52) 投到屏幕坐标 */
const _v = new THREE.Vector3();
function updateAxis() {
  const el = $('elevTicks');
  if (!el) return;
  const rect = canvas.getBoundingClientRect();
  const ticks = el.querySelectorAll('.elev-tick');
  const heights = [0, 300, 600, 900, 1200, 1500];
  const pts = [];
  heights.forEach((m, i) => {
    const y = elevToY(m / MAX_M);
    _v.set(-0.58, y, 0.52);
    _v.project(camera);
    const sx = (_v.x * 0.5 + 0.5) * rect.width;
    const sy = (-_v.y * 0.5 + 0.5) * rect.height;
    pts.push([sx, sy]);
    const t = ticks[i];
    if (t) {
      t.style.left = sx + 'px';
      t.style.top = sy + 'px';
    }
  });
  /* 连接刻度的轴线段 */
  const axisLine = el.querySelector('.elev-axis-line');
  if (axisLine && pts.length) {
    const a = pts[0], b = pts[pts.length - 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
    axisLine.style.left = a[0] + 'px';
    axisLine.style.top = a[1] + 'px';
    axisLine.style.width = len + 'px';
    axisLine.style.transform = 'rotate(' + ang + 'deg)';
  }
}

/* ═════════════════════════════════════════════════════════
   7. 渲染循环
   ═════════════════════════════════════════════════════════ */
function resize() {
  const w = canvas.clientWidth || 1;
  const h = canvas.clientHeight || 1;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

function tick() {
  controls.update();
  updateAxis();
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

/* 模型缩放：沿当前视线方向调整相机距离 */
const _dir = new THREE.Vector3();
function applyZoom() {
  _dir.copy(camera.position).sub(controls.target);
  const dist = _dir.length();
  /* 目标距离：以 HOME 距离为基准 ÷ zoom，并夹在 min/maxDistance 之间 */
  const base = HOME.pos.distanceTo(HOME.target);
  const want = Math.max(controls.minDistance, Math.min(controls.maxDistance, base / state.zoom));
  _dir.normalize();
  camera.position.copy(controls.target).addScaledVector(_dir, want);
  controls.update();
}

/* ═════════════════════════════════════════════════════════
   8. 控件
   ═════════════════════════════════════════════════════════ */
function bindUi() {
  /* 切平面数量 */
  $('segCount').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.count = Number(b.dataset.n);
    $('segCount').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    const hints = { 1: '一条切面：只看到当前高度的那条等高线', 3: '三块玻璃板：切成三层', 5: '五块：开始读得出“等高线密的地方坡陡”', 7: '七块：等高距变密，接近教科书插图' };
    $('countHint').textContent = hints[state.count] || '';
    rebuild();
  });

  /* 等高距 */
  $('segInterval').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.intervalIdx = Number(b.dataset.i);
    $('segInterval').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    rebuild();
  });

  /* 当前高度 */
  const alti = $('alti');
  alti.addEventListener('input', () => {
    state.alti = Number(alti.value);
    $('altiVal').textContent = Math.round((0.02 + state.alti / 100 * 0.96) * MAX_M) + ' m';
    rebuild();
  });

  /* 模型缩放：改相机到目标的距离，保持目标点不变 */
  const zoom = $('zoom');
  zoom.addEventListener('input', () => {
    state.zoom = Number(zoom.value) / 100;
    $('zoomVal').textContent = state.zoom.toFixed(1) + '×';
    applyZoom();
  });

  /* 显示开关 */
  $('ckTerrain').addEventListener('change', (e) => { state.showTerrain = e.target.checked; rebuild(); });
  $('ckPlanes').addEventListener('change', (e) => { state.showPlanes = e.target.checked; rebuild(); });
  $('ckContours').addEventListener('change', (e) => { state.showContours = e.target.checked; rebuild(); });
  $('ckBase').addEventListener('change', (e) => { state.showBase = e.target.checked; rebuild(); });

  /* 重置视角 */
  $('btnReset').addEventListener('click', () => {
    camera.position.copy(HOME.pos);
    controls.target.copy(HOME.target);
    controls.update();
    /* 滑杆也归位 */
    state.zoom = 1.0;
    zoom.value = '100';
    $('zoomVal').textContent = '1.0×';
  });

  window.addEventListener('resize', resize);
}

/* ═════════════════════════════════════════════════════════
   9. 启动
   ═════════════════════════════════════════════════════════ */
function boot() {
  bindUi();
  buildElevTicks();
  resize();
  rebuild();

  /* 数据摘要 */
  $('demMax').textContent = Math.round(elevMeters(DEM_MAX)) + ' m';
  $('demMin').textContent = Math.round(elevMeters(DEM_MIN)) + ' m';
  $('demGrid').textContent = N + ' × ' + N;
  $('altiVal').textContent = Math.round((0.02 + state.alti / 100 * 0.96) * MAX_M) + ' m';

  $('loading').classList.add('is-done');
  tick();
}

boot();

/* 调试口 */
window.__contour = { state, DEM, rebuild, camera, controls };
