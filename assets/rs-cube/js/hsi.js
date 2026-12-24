/**
 * hsi.js — 高光谱立方体渲染核心
 *
 * 设计要点（对齐 HyperCoast / PyVista 的视觉）：
 *  · 立方体 = 3 个可见面（顶面 + 前侧面 + 右侧面），top 是 RGB 或单波段，
 *    两个侧面是「波段沿 z 轴堆叠」的条带图 —— 每个侧像素列 = 一条光谱曲线。
 *  · 色带与 HyperCoast 一致：jet，clim 默认 0–0.5，nodata 透明。
 *  · 所有纹理都是 Canvas 现算的，改波段/阈值只重画纹理，不重建几何。
 */

import * as THREE from '../vendor/three.module.js';
import { OrbitControls } from '../vendor/OrbitControls.js';

const JET_STOPS = [
  [0.0, 0, 0, 131],
  [0.125, 0, 60, 255],
  [0.25, 0, 200, 255],
  [0.375, 0, 255, 190],
  [0.5, 60, 255, 100],
  [0.625, 190, 255, 0],
  [0.75, 255, 220, 0],
  [0.875, 255, 100, 0],
  [1.0, 190, 0, 0],
];

/** jet 色带查表，返回 [r,g,b] (0-255) */
export function jetLookup(t) {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  for (let i = 1; i < JET_STOPS.length; i++) {
    if (t <= JET_STOPS[i][0]) {
      const a = JET_STOPS[i - 1];
      const b = JET_STOPS[i];
      const f = (t - a[0]) / (b[0] - a[0] || 1);
      return [
        a[1] + (b[1] - a[1]) * f,
        a[2] + (b[2] - a[2]) * f,
        a[3] + (b[3] - a[3]) * f,
      ];
    }
  }
  return [190, 0, 0];
}

/** 生成 jet 色标图片（用于 HTML 色条） */
export function jetCssGradient() {
  const stops = JET_STOPS.map(([p, r, g, b]) => `rgb(${r},${g},${b}) ${(p * 100).toFixed(1)}%`);
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

export class HyperCube {
  constructor(canvas) {
    this.canvas = canvas;
    this.mode = 'cube';
    this.band = 0;
    this.threshold = 0.08;
    this.clim = [0, 0.5];
    this.gamma = 2.0;
    this.topMode = 'rgb'; // 'rgb' | 'band'
    this.waterMask = null;
    this.showWaterRing = false;

    this._initScene();
    this._initTextures();
    this._initMeshes();
    this._initOrtho();
    this._initPlaneClip();
    this._animate = this._animate.bind(this);
    requestAnimationFrame(this._animate);
  }

  // ---------------------------------------------------------------- 场景
  _initScene() {
    const w = () => this.canvas.clientWidth || 800;
    const h = () => this.canvas.clientHeight || 600;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
    });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(w(), h(), false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, w() / h(), 0.1, 400);
    this.camera.position.set(2.95, 2.35, 3.6);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2.2;
    this.controls.maxDistance = 12;
    this.controls.target.set(0, 0.02, 0);
    this.controls.autoRotate = false;
    this.controls.autoRotateSpeed = 0.45;

    this.scene.add(new THREE.AmbientLight(0xffffff, 1.0));
    const key = new THREE.DirectionalLight(0xffffff, 0.55);
    key.position.set(4, 8, 6);
    this.scene.add(key);

    new ResizeObserver(() => this._resize()).observe(this.canvas.parentElement);
  }

  _resize() {
    const p = this.canvas.parentElement;
    const w = p.clientWidth;
    const h = p.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------ 纹理画布
  _initTextures() {
    const size = 256; // 数据是 256²
    this.texSize = size;

    this.topCanvas = document.createElement('canvas');
    this.topCanvas.width = this.topCanvas.height = size;
    this.topCtx = this.topCanvas.getContext('2d');
    this.topImage = this.topCtx.createImageData(size, size);

    // 两侧面：各自一张纹理（取样方向不同，不能共用）
    this.frontCanvas = document.createElement('canvas');
    this.frontCanvas.width = size;
    this.frontCanvas.height = 1;
    this.frontCtx = this.frontCanvas.getContext('2d');

    this.rightCanvas = document.createElement('canvas');
    this.rightCanvas.width = size;
    this.rightCanvas.height = 1;
    this.rightCtx = this.rightCanvas.getContext('2d');

    this.frontTex = new THREE.CanvasTexture(this.frontCanvas);
    this.rightTex = new THREE.CanvasTexture(this.rightCanvas);
    for (const t of [this.frontTex, this.rightTex]) {
      t.colorSpace = THREE.SRGBColorSpace;
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearFilter;
    }

    this.topTex = new THREE.CanvasTexture(this.topCanvas);
    this.topTex.colorSpace = THREE.SRGBColorSpace;
    this.topTex.magFilter = THREE.LinearFilter;
    this.topTex.minFilter = THREE.LinearMipmapLinearFilter;

    this.rgbTex = new THREE.Texture();
    this.rgbTex.colorSpace = THREE.SRGBColorSpace;
    this.rgbTex.flipY = true;
  }

  // ---------------------------------------------------------------- 数据
  /**
   * @param {ArrayBuffer} buf   cube.bin（uint8，band-major）
   * @param {object} meta       meta.json
   */
  setData(buf, meta) {
    this.meta = meta;
    this.dims = { bands: meta.bands, rows: meta.rows, cols: meta.cols };
    this.raw = new Uint8Array(buf);
    this.wl = meta.wavelengths;
    this.clim = meta.defaults?.clim ?? [0, 0.5];
    this.gamma = meta.defaults?.gamma ?? 2.0;

    const { bands, rows, cols } = this.dims;
    // 每波段统计（用于阈值滑块与自动范围）
    this.bandStats = [];
    for (let b = 0; b < bands; b++) {
      const off = b * rows * cols;
      let n = 0;
      let sum = 0;
      let mx = 0;
      for (let i = 0; i < rows * cols; i++) {
        const v = this.raw[off + i];
        if (v > 0) { n++; sum += v; if (v > mx) mx = v; }
      }
      this.bandStats.push({ valid: n, mean: n ? sum / n / 255 : 0, max: mx / 255 });
    }

    // 侧面高度：波段数映射到像素（每波段 ≥3 px，保证条带清晰）
    // 每个波段至少 3 px，条带才看得清
    const sideH = bands * 3;
    for (const c of [this.frontCanvas, this.rightCanvas]) c.height = sideH;
    for (const t of [this.frontTex, this.rightTex]) t.dispose();
    this.frontTex = new THREE.CanvasTexture(this.frontCanvas);
    this.rightTex = new THREE.CanvasTexture(this.rightCanvas);
    for (const t of [this.frontTex, this.rightTex]) {
      t.colorSpace = THREE.SRGBColorSpace;
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearFilter;
    }
    this.sideMatFront.map = this.frontTex;
    this.sideMatRight.map = this.rightTex;
    this.sideMatFront.needsUpdate = true;
    this.sideMatRight.needsUpdate = true;

    this.redrawTop();
    this.redrawSides();

    // 正交切片 / 平面裁剪的纹理尺寸依赖真实数据维度，只能在拿到数据后初始化
    this._resizeOrthoCanvases();
    this.redrawOrthogonal();
    this._applyPlaneClip();
    this.redrawCap();
  }

  setRgbTexture(image) {
    this.rgbTex.image = image;
    this.rgbTex.needsUpdate = true;
    if (this.topMode === 'rgb') this.redrawTop();
  }

  setWaterMask(image) {
    this.waterMask = image;
  }

  _phys(v) {
    // uint8 → 物理反射率
    const [lo, hi] = this.clim;
    return lo + (v / 255) * (hi - lo);
  }

  // ----------------------------------------------------------- 顶面绘制
  redrawTop() {
    if (!this.raw) return;
    const { rows, cols } = this.dims;
    const img = this.topImage;
    const data = img.data;

    if (this.topMode === 'rgb' && this.rgbTex.image) {
      // 直接把 RGB 图铺到 canvas 再取像素
      this.topCtx.clearRect(0, 0, cols, rows);
      this.topCtx.drawImage(this.rgbTex.image, 0, 0, cols, rows);
      this.topTex.needsUpdate = true;
      return;
    }

    const off = this.band * rows * cols;
    const [lo, hi] = this.clim;
    const span = hi - lo || 1e-6;
    const isThr = this.mode === 'threshold';

    for (let i = 0; i < rows * cols; i++) {
      const v = this.raw[off + i];
      const p = i * 4;
      if (v === 0) {
        data[p] = 0; data[p + 1] = 0; data[p + 2] = 0; data[p + 3] = 0;
        continue;
      }
      // uint8 已是按 clim 归一化的结果，直接做色带映射
      let c;
      if (isThr) {
        c = lo + (v / 255) * span >= this.threshold ? jetLookup(0.8) : jetLookup(0.04);
      } else {
        c = jetLookup(v / 255);
      }
      data[p] = c[0]; data[p + 1] = c[1]; data[p + 2] = c[2]; data[p + 3] = 255;
    }
    this.topCtx.putImageData(img, 0, 0);
    this.topTex.needsUpdate = true;
  }

  // ----------------------------------------------------------- 侧面绘制
  /**
   * 侧面语义：水平方向 = 地面一条线（row 或 col 索引），
   *          垂直方向 = 波段（底=短波红外或近红外，顶=可见光，方向可切）。
   */
  /**
   * 侧面语义：水平方向 = 地面的一条线，垂直方向 = 波段（底=长波，顶=短波）。
   *
   * 两个面各自取一条切片线：
   *   front（面向观察者，沿 x）→ 取 rows 中线那一行，x 扫过 cols
   *   right（沿 z）           → 取 cols 中线那一列，z 扫过 rows
   * 为什么不用最外侧的行/列：航带边缘常落在阴影或空洞里，画出来是死黑一条，
   * 整面显得发脏。取中线更接近 PyVista orthogonal slice 的观感。
   */
  redrawSides() {
    if (!this.raw) return;
    const { bands, rows, cols } = this.dims;
    const midRow = Math.floor(rows / 2);
    const midCol = Math.floor(cols / 2);

    const paint = (ctx, getV) => {
      const h = ctx.canvas.height;
      const w = ctx.canvas.width;
      const img = ctx.createImageData(w, h);
      const d = img.data;
      const bw = h / bands;
      const isThr = this.mode === 'threshold';
      const [lo, hi] = this.clim;
      const span = hi - lo || 1e-6;

      for (let b = 0; b < bands; b++) {
        const y0 = Math.floor((bands - 1 - b) * bw);
        const y1 = Math.floor((bands - b) * bw);
        const boff = b * rows * cols;
        for (let x = 0; x < w; x++) {
          const v = this.raw[boff + getV(x)];
          let r, g, bl, a;
          if (v === 0) {
            r = g = bl = 0; a = 0;
          } else if (isThr) {
            const t = v / 255;
            if (lo + t * span >= this.threshold) {
              // 保留：按光谱原色显示，色相层次不丢
              const c = jetLookup(t);
              r = c[0]; g = c[1]; bl = c[2]; a = 255;
            } else {
              // 剔除：压成深蓝并降低亮度，与保留区形成明确对比
              r = 6; g = 16; bl = 92; a = 255;
            }
          } else {
            const c = jetLookup(v / 255);
            r = c[0]; g = c[1]; bl = c[2]; a = 255;
          }
          for (let y = y0; y < y1; y++) {
            const p = (y * w + x) * 4;
            d[p] = r; d[p + 1] = g; d[p + 2] = bl; d[p + 3] = a;
          }
        }
      }
      ctx.putImageData(img, 0, 0);
    };

    paint(this.frontCtx, (x) => midRow * cols + x);
    paint(this.rightCtx, (x) => x * cols + midCol);

    this.frontTex.needsUpdate = true;
    this.rightTex.needsUpdate = true;

    // 正交模式：三个切片面共用上面这套取样逻辑，只是取样线位置由滑块决定
    if (this.mode === 'orthogonal') this.redrawOrthogonal();
  }

  // ------------------------------------------------------- 正交三切片
  /**
   * 对应 PyVista 的 widget="orthogonal"：三个互相垂直的平面在立方体内部交叉。
   *
   *   xPlane（法线 +x）→ 纵剖面：横轴 = 列(col)，纵轴 = 波段，取样行 = orthoRow
   *   yPlane（法线 +y）→ 纵剖面：横轴 = 行(row)，纵轴 = 波段，取样列 = orthoCol
   *   zPlane（法线 +z）→ 平面切片：就是某个波段的地面图像，取样波段 = band
   *
   * 三个面用同一套 jet 色带，视觉上能直接看出「同一卷数据的不同切法」。
   */
  _initOrtho() {
    const { S, D } = this;
    const mk = (w, h) => {
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearFilter;
      const mat = new THREE.MeshBasicMaterial({
        map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      mesh.visible = false;
      this.scene.add(mesh);
      return { cv, ctx: cv.getContext('2d'), tex, mat, mesh };
    };

    // 纵剖面：宽 = 地面边长，高 = 波段维度
    this.oxPlane = mk(this.dims?.cols || 256, 288);
    this.oyPlane = mk(this.dims?.rows || 256, 288);
    // 水平切片：地面方形
    this.ozPlane = mk(this.dims?.cols || 256, this.dims?.rows || 256);

    this.orthoRow = 0.5;
    this.orthoCol = 0.5;
  }

  setOrtho(rowT, colT) {
    if (rowT != null) this.orthoRow = rowT;
    if (colT != null) this.orthoCol = colT;
    this.redrawOrthogonal();
  }

  /** 数据到位后按真实维度重设三张切片画布 */
  _resizeOrthoCanvases() {
    if (!this.oxPlane || !this.dims) return;
    const { bands, rows, cols } = this.dims;
    const set = (pl, w, h) => {
      if (pl.cv.width === w && pl.cv.height === h) return;
      pl.cv.width = w;
      pl.cv.height = h;
      pl.tex.dispose();
      pl.tex = new THREE.CanvasTexture(pl.cv);
      pl.tex.colorSpace = THREE.SRGBColorSpace;
      pl.tex.magFilter = THREE.LinearFilter;
      pl.tex.minFilter = THREE.LinearFilter;
      pl.mat.map = pl.tex;
      pl.mat.needsUpdate = true;
      pl.ctx = pl.cv.getContext('2d');
    };
    // 纵剖面高 = 波段数 × 3（保证每个波段至少 3px，条带清晰）
    set(this.oxPlane, cols, bands * 3);
    set(this.oyPlane, rows, bands * 3);
    set(this.ozPlane, cols, rows);
  }

  redrawOrthogonal() {
    if (!this.raw || !this.oxPlane) return;
    const { bands, rows, cols } = this.dims;
    const rowIdx = Math.min(rows - 1, Math.round(this.orthoRow * (rows - 1)));
    const colIdx = Math.min(cols - 1, Math.round(this.orthoCol * (cols - 1)));

    // ── xPlane：固定一行，横轴扫列，纵轴扫波段
    {
      const { ctx, tex } = this.oxPlane;
      const w = ctx.canvas.width;
      const h = ctx.canvas.height;
      const img = ctx.createImageData(w, h);
      const d = img.data;
      const bw = h / bands;
      for (let b = 0; b < bands; b++) {
        const y0 = Math.floor((bands - 1 - b) * bw);
        const y1 = Math.floor((bands - b) * bw);
        const boff = b * rows * cols + rowIdx * cols;
        for (let x = 0; x < w; x++) {
          const v = this.raw[boff + Math.floor((x / w) * cols)];
          const c = v ? jetLookup(v / 255) : [0, 0, 0];
          const a = v ? 255 : 0;
          for (let y = y0; y < y1; y++) {
            const p = (y * w + x) * 4;
            d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2]; d[p + 3] = a;
          }
        }
      }
      ctx.putImageData(img, 0, 0);
      tex.needsUpdate = true;
    }

    // ── yPlane：固定一列，横轴扫行，纵轴扫波段
    {
      const { ctx, tex } = this.oyPlane;
      const w = ctx.canvas.width;
      const h = ctx.canvas.height;
      const img = ctx.createImageData(w, h);
      const d = img.data;
      const bw = h / bands;
      for (let b = 0; b < bands; b++) {
        const y0 = Math.floor((bands - 1 - b) * bw);
        const y1 = Math.floor((bands - b) * bw);
        const boff = b * rows * cols + colIdx;
        for (let x = 0; x < w; x++) {
          const v = this.raw[boff + Math.floor((x / w) * rows) * cols];
          const c = v ? jetLookup(v / 255) : [0, 0, 0];
          const a = v ? 255 : 0;
          for (let y = y0; y < y1; y++) {
            const p = (y * w + x) * 4;
            d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2]; d[p + 3] = a;
          }
        }
      }
      ctx.putImageData(img, 0, 0);
      tex.needsUpdate = true;
    }

    // ── zPlane：当前波段的平面切片（复用 redrawSlice 的取样）
    {
      const { ctx, tex } = this.ozPlane;
      const w = ctx.canvas.width;
      const h = ctx.canvas.height;
      const img = ctx.createImageData(w, h);
      const d = img.data;
      const off = this.band * rows * cols;
      for (let y = 0; y < h; y++) {
        const sy = Math.floor((y / h) * rows);
        for (let x = 0; x < w; x++) {
          const v = this.raw[off + sy * cols + Math.floor((x / w) * cols)];
          const p = (y * w + x) * 4;
          if (!v) { d[p + 3] = 0; continue; }
          const c = jetLookup(v / 255);
          d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2]; d[p + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      tex.needsUpdate = true;
    }

    this._placeOrtho();
  }

  /** 三个面按滑块位置摆进立方体内部 */
  _placeOrtho() {
    if (!this.oxPlane) return;
    const { S, D } = this;
    const yMid = this.cube.position.y;

    // x 面（与 right 同朝向，法线 +x）：横轴 = 列，纵轴 = 波段
    this.oxPlane.mesh.scale.set(S, D, 1);
    this.oxPlane.mesh.rotation.y = Math.PI / 2;
    this.oxPlane.mesh.position.set((this.orthoRow - 0.5) * S, yMid, 0);

    // y 面（与 front 同朝向，法线 +z）：横轴 = 行，纵轴 = 波段
    this.oyPlane.mesh.scale.set(S, D, 1);
    this.oyPlane.mesh.position.set(0, yMid, (0.5 - this.orthoCol) * S);

    // z 面：水平，与顶面同样做 x 镜像，位于当前波段对应高度
    const bMax = Math.max(1, this.dims.bands - 1);
    const zy = yMid + D / 2 - (this.band / bMax) * D;
    this.ozPlane.mesh.scale.set(-S, S, 1);
    this.ozPlane.mesh.rotation.x = -Math.PI / 2;
    this.ozPlane.mesh.position.set(0, zy, 0);
  }

  // --------------------------------------------------------- 平面裁剪
  /**
   * 对应 PyVista 的 widget="plane"：一个倾斜平面把立方体切掉一块，露出内部。
   *
   * 实现要点（这里踩过坑）：
   *   顶面/侧面是三个独立 Plane，直接上 material.clippingPlanes 会得到
   *   「三个面各自被切」的空壳，切口是空的、看起来像坏了。
   *   正确做法是另建一个实体 Box 作为剖切体：六个面都贴图，让 clipping
   *   在盒子的三角面上生效，切口自然是实心剖面。
   *
   * 剖面颜色用「按波段深度着色」的实体材质——被切掉的部分能看出内部结构，
   * 而不是一片纯灰。
   */
  _initPlaneClip() {
    const { S, D } = this;
    this.clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0.0);
    this.planeEnabled = false;
    this.planeT = 0.5;
    this.planeTilt = 0.0;

    // 实体盒：六个面各用一张纹理
    const geo = new THREE.BoxGeometry(S, D, S);
    this.solidMats = [];
    const faces = [
      this.rightTex,   // +x
      this.rightTex,   // -x
      this.topTex,     // +y
      this.topTex,     // -y
      this.frontTex,   // +z
      this.frontTex,   // -z
    ];
    for (let i = 0; i < 6; i++) {
      const m = new THREE.MeshBasicMaterial({
        map: faces[i],
        transparent: true,
        side: THREE.DoubleSide,
        clippingPlanes: [this.clipPlane],
        clipShadows: false,
      });
      this.solidMats.push(m);
    }
    this.solid = new THREE.Mesh(geo, this.solidMats);
    this.solid.visible = false;
    this.scene.add(this.solid);

    // 切口的「盖面」：贴着裁剪平面画一张剖面纹理，让切面不空
    this.capCanvas = document.createElement('canvas');
    this.capCanvas.width = this.capCanvas.height = 256;
    this.capCtx = this.capCanvas.getContext('2d');
    this.capTex = new THREE.CanvasTexture(this.capCanvas);
    this.capTex.colorSpace = THREE.SRGBColorSpace;
    this.capMat = new THREE.MeshBasicMaterial({
      map: this.capTex,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.capMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.capMat);
    this.capMesh.visible = false;
    this.capMesh.renderOrder = -1;
    this.scene.add(this.capMesh);
  }

  setPlaneClip(t, tilt) {
    if (t != null) this.planeT = t;
    if (tilt != null) this.planeTilt = tilt;
    this._applyPlaneClip();
    this.redrawCap();
  }

  _applyPlaneClip() {
    if (!this.clipPlane) return;
    // three.js 的约定：平面保留 dot(normal, p) + constant > 0 的一侧。
    // 法线随倾斜角旋转；tilt=0 时正对 -z（从观察者这边切），tilt→1 时转到 -x。
    const ang = this.planeTilt * (Math.PI * 0.45);
    const n = new THREE.Vector3(-Math.sin(ang), 0, -Math.cos(ang)).normalize();
    this.clipPlane.normal.copy(n);

    // t=0 时平面在盒体 z=+S/2 处（几乎不切），t=1 时推进到 z=-S/2（切掉大半个）
    const half = this.S * 0.5;
    const along = half - this.planeT * this.S; // 沿法线方向的位置
    this.clipPlane.constant = -along;

    // 盖面贴在裁剪平面上，位置 = -constant * normal
    // 盖面中心：平面上的一点，竖直方向补到立方体中心
    const p = n.clone().multiplyScalar(-this.clipPlane.constant);
    p.y = this.cube.position.y;
    this.capMesh.position.copy(p);
    this.capMesh.lookAt(p.clone().add(n));

    // 盖面宽度随倾斜角变化：正交时 = S，斜切时 ≤ 对角线；略微收一点避免出界
    const capW = this.S * (1 + this.planeTilt * (Math.SQRT2 - 1)) * 0.985;
    this.capMesh.scale.set(capW, this.D * 0.995, 1);
  }

  /** 剖面纹理：沿「深度」方向渐变的波段剖面，让人看出内部有结构 */
  redrawCap() {
    if (!this.capCanvas) return;
    const w = this.capCanvas.width;
    const h = this.capCanvas.height;
    const img = this.capCtx.createImageData(w, h);
    const d = img.data;
    const { bands, rows, cols } = this.dims || { bands: 96, rows: 256, cols: 256 };
    const off = this.band * rows * cols;

    // 盖面 = 真剖面：横轴沿地面一条线，纵轴扫波段，和侧面语义一致。
    // 用当前波段平面糊上去会看不出「切开」的深度感。
    const lineIdx = Math.floor(this.orthoRow * (rows - 1));
    for (let y = 0; y < h; y++) {
      const b = Math.min(bands - 1, Math.floor(((h - 1 - y) / h) * bands));
      const boff = b * rows * cols + lineIdx * cols;
      for (let x = 0; x < w; x++) {
        const v = this.raw[boff + Math.floor((x / w) * cols)];
        const p = (y * w + x) * 4;
        if (!v) { d[p + 3] = 0; continue; }
        const c = jetLookup(v / 255);
        d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2]; d[p + 3] = 255;
      }
    }
    this.capCtx.putImageData(img, 0, 0);
    this.capTex.needsUpdate = true;
  }
  _initMeshes() {
    // 模型尺度：立方体整体放在 1 单位量级，配合相机距离避免被视口裁切
    const S = 1.62; // 边长（世界单位）
    const D = 1.0; // 高度（波段维度）
    this.S = S;
    this.D = D;

    const group = new THREE.Group();
    this.cube = group;

    const mkTop = () =>
      new THREE.MeshBasicMaterial({
        map: this.topTex,
        transparent: true,
        side: THREE.DoubleSide, // 顶面做了 x 轴镜像，双面渲染更稳
      });

    this.topMat = mkTop();

    this.sideMatFront = new THREE.MeshBasicMaterial({
      map: this.frontTex,
      transparent: true,
      side: THREE.FrontSide,
    });
    this.sideMatRight = this.sideMatFront.clone();
    this.sideMatRight.map = this.rightTex;

    // 顶面（xy 平面，法线 +z，绕 x 转 -90 变水平）
    // 注意：数据是 row0 = 北（图像顶行），映射到世界坐标时需绕 Y 轴翻一下，
    // 否则顶面纹理与两个侧面（按 row/col 索引取样）方向不一致。
    const topGeo = new THREE.PlaneGeometry(S, S);
    this.top = new THREE.Mesh(topGeo, this.topMat);
    this.top.rotation.x = -Math.PI / 2;
    this.top.scale.x = -1;
    this.top.position.y = D / 2;
    group.add(this.top);

    // 前面（+z 朝向观察者）
    const frontGeo = new THREE.PlaneGeometry(S, D);
    this.front = new THREE.Mesh(frontGeo, this.sideMatFront);
    this.front.position.set(0, 0, S / 2);
    group.add(this.front);

    // 右面
    const rightGeo = new THREE.PlaneGeometry(S, D);
    this.right = new THREE.Mesh(rightGeo, this.sideMatRight);
    this.right.rotation.y = Math.PI / 2;
    this.right.position.set(S / 2, 0, 0);
    group.add(this.right);

    // 地面阴影/描边：轻描边让方块有体积感
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(S, D, S)),
      new THREE.LineBasicMaterial({ color: 0x1a1f2b, transparent: true, opacity: 0.55 }),
    );
    group.add(edges);
    this.edges = edges;

    group.position.y = 0.12;
    this.cubeBaseY = 0.12;
    this.scene.add(group);

    // 坐标轴罗盘（独立视口）
    this._initCompassView();
    // 切片模式：上方浮动的单波段平面
    this._initSlicePlane();
    // 切片外框（虚线立方体）
    this._initSliceFrame();
  }

  _axisLabel(text, color, pos) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const c = cv.getContext('2d');
    c.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
    c.font = 'bold 44px ui-sans-serif, system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, 32, 34);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
    sp.position.copy(pos);
    sp.scale.setScalar(0.15);
    return sp;
  }

  /**
   * 罗盘用独立场景 + 独立视口左下角渲染。
   * 挂在主场景里做屏幕空间定位会随相机距离漂移，独立视口才是仪表盘的常规做法。
   */
  _initCompassView() {
    this.compassScene = new THREE.Scene();
    this.compassCam = new THREE.PerspectiveCamera(38, 1, 0.1, 20);
    this.compassCam.position.set(1.5, 1.15, 2.0);
    this.compassCam.lookAt(0, 0.06, 0);
    this.compassScene.add(new THREE.AmbientLight(0xffffff, 1.1));

    const g = new THREE.Group();
    const L = 0.5;
    const axes = [
      { dir: [1, 0, 0], color: 0xff5a5a, label: 'X' },
      { dir: [0, 0, 1], color: 0x22c55e, label: 'Y' },
      { dir: [0, 1, 0], color: 0x3b82f6, label: 'Z' },
    ];
    for (const a of axes) {
      const v = new THREE.Vector3(...a.dir).multiplyScalar(L);
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), v]);
      g.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: a.color })));
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.05, 0.14, 10),
        new THREE.MeshBasicMaterial({ color: a.color }),
      );
      cone.position.copy(v);
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize());
      g.add(cone);
      const sp = this._axisLabel(a.label, a.color, v.clone().multiplyScalar(1.28));
      sp.scale.setScalar(0.3);
      g.add(sp);
    }
    this.compassScene.add(g);
    this.compassRig = g;
  }

  /** 每帧把主相机的旋转同步给罗盘，罗盘随视角转但位置不动 */
  _drawCompass() {
    if (!this.compassScene) return;
    const dir = new THREE.Vector3()
      .subVectors(this.camera.position, this.controls.target)
      .normalize();
    this.compassCam.position.copy(dir.multiplyScalar(2.9));
    this.compassCam.lookAt(0, 0, 0);

    const S = 96;
    const r = this.renderer;
    r.setViewport(22, 22, S, S);
    r.setScissor(22, 22, S, S);
    r.setScissorTest(true);
    r.clearDepth();
    r.render(this.compassScene, this.compassCam);
    r.setScissorTest(false);
    r.setViewport(0, 0, this.canvas.clientWidth || 1, this.canvas.clientHeight || 1);
  }

  _initSlicePlane() {
    const S = this.S;
    this.sliceGeo = new THREE.PlaneGeometry(S, S);
    this.sliceCanvas = document.createElement('canvas');
    this.sliceCanvas.width = this.sliceCanvas.height = 256;
    this.sliceCtx = this.sliceCanvas.getContext('2d');
    this.sliceTex = new THREE.CanvasTexture(this.sliceCanvas);
    this.sliceTex.colorSpace = THREE.SRGBColorSpace;
    this.sliceMat = new THREE.MeshBasicMaterial({
      map: this.sliceTex,
      transparent: true,
      side: THREE.DoubleSide,
    });
    this.slicePlane = new THREE.Mesh(this.sliceGeo, this.sliceMat);
    this.slicePlane.rotation.x = -Math.PI / 2;
    this.slicePlane.position.set(0, this.D * 1.2, 0);
    this.slicePlane.visible = false;
    this.scene.add(this.slicePlane);
  }

  _initSliceFrame() {
    // 虚线外框：表示「整卷数据」的空间范围，切片平面在其中上下移动
    const FW = this.S;
    const FH = this.D * 1.9;
    const geo = new THREE.BoxGeometry(FW, FH, FW);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: 0x8b95a8, transparent: true, opacity: 0.5 }),
    );
    // 底面对齐立方体底面，向上延伸
    edges.position.y = FH / 2 - this.D / 2;
    this.frameBox = edges;
    this.frameHeightSingle = FH;
    this.frameBox.visible = false;
    this.scene.add(edges);
  }

  // ------------------------------------------------------------ 模式切换
  /** 'cube' | 'slice' | 'threshold' | 'orthogonal' | 'plane' */
  setMode(mode) {
    this.mode = mode;
    const isSlice = mode === 'slice';
    const isOrtho = mode === 'orthogonal';
    const isPlane = mode === 'plane';

    this.slicePlane.visible = isSlice;
    this.frameBox.visible = isSlice;

    // 正交三面
    if (this.oxPlane) {
      for (const pl of [this.oxPlane, this.oyPlane, this.ozPlane]) {
        pl.mesh.visible = isOrtho;
      }
    }

    // 平面裁剪：实体盒替换掉原来的三面壳
    this.planeEnabled = isPlane;
    if (this.solid) {
      this.solid.visible = isPlane;
      this.capMesh.visible = isPlane;
    }
    this.cube.visible = !isPlane;
    this.edges.visible = !isPlane;
    if (isPlane) {
      this.solid.scale.y = 1;
      this.solid.position.copy(this.cube.position);
      this.setPlaneClip(this.planeT, this.planeTilt);
    }
    // 裁剪需要 WebGL 的 localClipping
    this.renderer.localClippingEnabled = true;

    // 正交模式下把外壳压成半透明：三个切片面在盒体内部，
    // 不降透明度就全被外壳挡住，看不到交叉结构。
    const shellOpacity = isOrtho ? 0.28 : 1.0;
    this.topMat.opacity = shellOpacity;
    this.sideMatFront.opacity = shellOpacity;
    this.sideMatRight.opacity = shellOpacity;
    this.topMat.depthWrite = !isOrtho;
    this.sideMatFront.depthWrite = !isOrtho;
    this.sideMatRight.depthWrite = !isOrtho;
    this.topMat.needsUpdate = true;
    this.sideMatFront.needsUpdate = true;
    this.sideMatRight.needsUpdate = true;

    // 阈值模式：立方体收矮，给上方滑条腾空间（对齐 PyVista 效果）
    const D = mode === 'threshold' ? this.D * 0.82 : this.D;
    this.cube.position.y = -(D - this.D) / 2;
    this.scaleY = D / this.D;
    this.cube.scale.y = this.scaleY;

    if (mode === 'threshold') {
      this.topMode = 'band';
      this.redrawTop();
    }

    this.redrawSides();
    if (isSlice) this.redrawSlice();

    // 相机：切片/阈值模式需要更大的取景范围，否则外框与浮层会跑出视口
    const view = {
      cube: { pos: [2.95, 2.35, 3.6], target: [0, 0.02, 0] },
      slice: { pos: [2.62, 2.82, 4.62], target: [0, 0.56, 0] },
      threshold: { pos: [2.88, 2.5, 4.0], target: [0, 0.2, 0] },
      orthogonal: { pos: [3.1, 2.5, 3.8], target: [0, 0.06, 0] },
      plane: { pos: [3.15, 2.45, 3.85], target: [0, 0.04, 0] },
    }[mode];
    this._flyTo(view.pos, view.target);
  }

  /** 相机平滑过渡，避免模式切换时画面跳变；用户一动鼠标就让位 */
  _flyTo(pos, target) {
    this._targetStart = {
      pos: this.camera.position.clone(),
      target: this.controls.target.clone(),
    };
    this._targetEnd = {
      pos: new THREE.Vector3(...pos),
      target: new THREE.Vector3(...target),
    };
    this._flyT = 0;
    // 用户手动操作时立即放弃动画，别跟人抢镜头
    const cancel = () => { this._flyT = 1; };
    this.controls.addEventListener('start', cancel, { once: true });
    if (this._flyLoop) return;
    this._flyLoop = true;
    const step = () => {
      this._flyT = Math.min(1, this._flyT + 0.055);
      const e = 1 - Math.pow(1 - this._flyT, 3);
      this.camera.position.lerpVectors(this._targetStart.pos, this._targetEnd.pos, e);
      this.controls.target.lerpVectors(this._targetStart.target, this._targetEnd.target, e);
      if (this._flyT < 1) requestAnimationFrame(step);

      else this._flyLoop = false;
    };
    requestAnimationFrame(step);
  }

  setBand(i) {
    this.band = Math.max(0, Math.min(this.dims.bands - 1, i));
    if (this.topMode === 'band') this.redrawTop();
    if (this.mode === 'slice') this.redrawSlice();
    return this.band;
  }

  setTopMode(m) {
    this.topMode = m;
    this.redrawTop();
  }

  setThreshold(v) {
    this.threshold = v;
    this.redrawSides();
    if (this.mode === 'threshold') this.redrawTop();
  }

  setClim(lo, hi) {
    this.clim = [lo, hi];
    this.redrawTop();
    this.redrawSides();
    if (this.mode === 'slice') this.redrawSlice();
  }

  redrawSlice() {
    if (!this.raw) return;
    const { rows, cols } = this.dims;
    const ctx = this.sliceCtx;
    const img = ctx.createImageData(cols, rows);
    const d = img.data;
    const off = this.band * rows * cols;
    const [lo, hi] = this.clim;
    const span = hi - lo || 1e-6;
    for (let i = 0; i < rows * cols; i++) {
      const v = this.raw[off + i];
      const p = i * 4;
      if (v === 0) { d[p + 3] = 0; continue; }
      const c = jetLookup((v / 255));
      d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2]; d[p + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    this.sliceTex.needsUpdate = true;
  }

  /** 切片平面沿外框上下移动，t ∈ [0,1] */
  setSliceHeight(t) {
    const lo = this.D / 2 + 0.14;
    const hi = this.D * 1.18;
    this.slicePlane.position.y = lo + (hi - lo) * t;
  }

  /** 切片模式下，立方体与切片之间画一条竖直引导线，暗示「同一条光谱」 */
  _ensureSliceLink() {
    if (this.sliceLink) return;
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 1, 0),
    ]);
    this.sliceLink = new THREE.Line(
      geo,
      new THREE.LineDashedMaterial({
        color: 0x9aa4b5, dashSize: 0.06, gapSize: 0.05,
        transparent: true, opacity: 0.7,
      }),
    );
    this.scene.add(this.sliceLink);
  }

  setAutoRotate(on) {
    this.controls.autoRotate = on;
  }

  resetView() {
    this.camera.position.set(2.95, 2.35, 3.6);
    this.controls.target.set(0, 0.02, 0);
    this.controls.update();
  }

  _animate() {
    requestAnimationFrame(this._animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this._drawCompass();
  }
}
