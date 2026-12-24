/**
 * app.js — 页面装配层：数据加载、控件绑定、图表联动
 */

import { HyperCube, jetCssGradient } from './hsi.js';

const $ = (id) => document.getElementById(id);

const state = {
  mode: 'cube',
  top: 'rgb',
  band: 0,
  threshold: 0.08,
};

const cube = new HyperCube($('view'));
// 挂到 window 方便调试与二次开发（不参与业务逻辑）
window.__cube = cube;

/* ═══════════════ 数据加载 ═══════════════ */

/* 数据基址：发布到 OSS 时在宿主页里设
     window.RS_CUBE_BASE = 'https://your-bucket.oss-cn-xxx.aliyuncs.com/rs-cube/'
   留空 = 用本地相对路径（开发与离线场景） */
function dataBase() {
  const b = (typeof window !== 'undefined' && window.RS_CUBE_BASE) || '';
  if (!b) return './data/';
  return b.endsWith('/') ? b + 'data/' : b + '/data/';
}

async function boot() {
  try {
    const BASE = dataBase();
    const meta = await fetch(BASE + 'meta.json', { cache: 'no-cache' }).then((r) => {
      if (!r.ok) throw new Error(`meta.json ${r.status}`);
      return r.json();
    });

    const [buf, rgbImg] = await Promise.all([
      fetch(BASE + 'cube.bin').then((r) => {
        if (!r.ok) throw new Error(`cube.bin ${r.status}`);
        return r.arrayBuffer();
      }),
      loadImage(BASE + 'rgb.jpg'),
    ]);

    cube.setData(buf, meta);
    cube.setRgbTexture(rgbImg);

    hydrateUi(meta);
    buildSpectrum();
    $('loading').classList.add('is-done');
  } catch (err) {
    console.error(err);
    $('loading').innerHTML =
      `<p style="color:#be0000;max-width:380px;text-align:center;line-height:1.6">
        数据载入失败：${err.message}<br/>
        <span style="color:#7a8496">请确认页面通过本地服务器打开（不能直接双击 file://）</span>
      </p>`;
  }
}

function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error(src));
    img.src = src;
  });
}

/* ═══════════════ UI 初始化 ═══════════════ */

function hydrateUi(meta) {
  $('dsName').textContent = meta.name;
  $('dsSrc').textContent = meta.source;
  $('badge').textContent = `${meta.bands} bands × ${meta.rows} × ${meta.cols}`;
  $('bandSlider').max = String(meta.bands - 1);
  $('bandRange').textContent = `/ ${meta.bands}`;

  // 阈值以物理反射率为单位，默认落在 clim 的 16% 处
  const [lo, hi] = meta.defaults.clim;
  state.threshold = +(lo + (hi - lo) * 0.4).toFixed(3);

  // 默认落在短波红外（约 1650 nm）：植被与裸地反射率差异大，且不像近红外那样
  // 大面积打满 clim 上限，阈值分割、单波段预览都更好看
  const swir = meta.wavelengths.reduce(
    (best, v, i) => (Math.abs(v - 1650) < Math.abs(meta.wavelengths[best] - 1650) ? i : best), 0);
  cube.setBand(swir);

  renderLegend(meta.defaults.clim);
  syncBandLabel();
  syncThresholdUI();

  $('legendBar').style.background = jetCssGradient();
}

function renderLegend([lo, hi]) {
  const ticks = [lo, lo + (hi - lo) * 0.25, lo + (hi - lo) * 0.5, lo + (hi - lo) * 0.75, hi];
  $('legendTicks').innerHTML = ticks
    .map((v, i) => {
      const pct = (i / (ticks.length - 1)) * 100;
      const text = v === 0 ? '0.000' : v.toFixed(3);
      return `<span style="left:${pct}%">${text}</span>`;
    })
    .join('');
}

/* ═══════════════ 波段读数 ═══════════════ */

function syncBandLabel() {
  const meta = cube.meta;
  if (!meta) return;
  const i = cube.band;
  const wl = meta.wavelengths[i];
  $('bandWl').textContent = `${wl.toFixed(0)} nm`;
  $('bandIndex').textContent = `B${String(i + 1).padStart(2, '0')}`;
  $('bandSlider').value = String(i);

  const pct = (i / (meta.bands - 1)) * 100;
  $('spectrumCursor').style.left = `calc(${pct}% - 0.75px)`;
}

/** 阈值跟随当前波段的 P75，用户手动拖动后就不再自动改 */
function autoThresholdForBand() {
  if (state.thresholdTouched) return;
  const bp = cube.meta.bandPercentiles?.[cube.band];
  if (!bp) return;
  state.threshold = +bp[2].toFixed(3);
  cube.setThreshold(state.threshold);
  syncThresholdUI();
}

function syncThresholdUI() {
  const [lo, hi] = cube.meta.defaults.clim;
  const t = (state.threshold - lo) / (hi - lo);
  $('thrValue').textContent = state.threshold.toFixed(3);
  $('thrBubble').textContent = state.threshold.toFixed(3);
  const box = $('thrFloat');
  box.style.setProperty('--fill', `${(t * 100).toFixed(2)}%`);
  const sl = $('thrFloatSlider');
  if (document.activeElement !== sl) sl.value = String(t);
}

/* ═══════════════ 光谱预览条 ═══════════════ */
/**
 * 绘制「区域平均光谱」作为背景曲线：让用户看到 96 个波段整体是什么形状，
 * 拖动时那条竖线扫过曲线，直觉上等同于 PyVista 里切片平面的位置。
 */
function buildSpectrum() {
  const cv = $('spectrumCanvas');
  const meta = cube.meta;
  const { bands, rows, cols } = cube.dims;
  const dpr = Math.min(devicePixelRatio, 2);
  const w = cv.clientWidth || 276;
  const h = cv.clientHeight || 42;
  cv.width = w * dpr;
  cv.height = h * dpr;

  const ctx = cv.getContext('2d');
  ctx.scale(dpr, dpr);

  // 计算区域平均光谱（跳过 nodata）
  const means = new Float32Array(bands);
  for (let b = 0; b < bands; b++) {
    const off = b * rows * cols;
    let s = 0;
    let n = 0;
    for (let i = 0; i < rows * cols; i += 3) {
      const v = cube.raw[off + i];
      if (v > 0) { s += v; n++; }
    }
    means[b] = n ? s / n / 255 : 0;
  }

  const max = Math.max(...means, 0.4);
  const pts = [];
  for (let b = 0; b < bands; b++) {
    const x = (b / (bands - 1)) * (w - 4) + 2;
    const y = h - 4 - (means[b] / max) * (h - 10);
    pts.push([x, y]);
  }

  // 面积填充
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const c = jetCssAt(t);
    grad.addColorStop(t, c);
  }
  ctx.beginPath();
  ctx.moveTo(pts[0][0], h);
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.lineTo(pts[pts.length - 1][0], h);
  ctx.closePath();
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = grad;
  ctx.fill();

  // 曲线
  ctx.globalAlpha = 1;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.strokeStyle = 'rgba(16,21,31,.42)';
  ctx.lineWidth = 1.25;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 波长刻度：400 / 1000 / 1600 / 2200
  ctx.fillStyle = 'rgba(16,21,31,.35)';
  ctx.font = '9px ui-monospace, monospace';
  const marks = [400, 900, 1400, 1900, 2400];
  for (const nm of marks) {
    const b = nearestBand(nm);
    if (b < 0) continue;
    const x = (b / (bands - 1)) * (w - 4) + 2;
    ctx.fillRect(x, h - 3, 1, 3);
    const label = `${nm}`;
    const tw = ctx.measureText(label).width;
    ctx.fillText(label, Math.min(Math.max(x - tw / 2, 1), w - tw - 1), h - 5.5);
  }
}

function nearestBand(nm) {
  const wl = cube.meta.wavelengths;
  let best = -1;
  let d = Infinity;
  wl.forEach((v, i) => {
    const dd = Math.abs(v - nm);
    if (dd < d) { d = dd; best = i; }
  });
  return d < 120 ? best : -1;
}

function jetCssAt(t) {
  const stops = [
    [0, [0, 0, 131]], [0.125, [0, 60, 255]], [0.25, [0, 200, 255]],
    [0.375, [0, 255, 190]], [0.5, [60, 255, 100]], [0.625, [190, 255, 0]],
    [0.75, [255, 220, 0]], [0.875, [255, 100, 0]], [1, [190, 0, 0]],
  ];
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const [p0, c0] = stops[i - 1];
      const [p1, c1] = stops[i];
      const f = (t - p0) / (p1 - p0 || 1);
      const c = c0.map((v, k) => Math.round(v + (c1[k] - v) * f));
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    }
  }
  return 'rgb(190,0,0)';
}

/* ═══════════════ 交互绑定 ═══════════════ */

// 模式
document.querySelectorAll('.mode').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.mode;
    state.mode = mode;
    document.querySelectorAll('.mode').forEach((b) =>
      b.setAttribute('aria-selected', String(b === btn)));

    cube.setMode(mode);

    $('block-threshold').hidden = mode !== 'threshold';
    $('block-slice').hidden = mode !== 'slice';
    $('thrFloat').hidden = mode !== 'threshold';
    $('block-ortho').hidden = mode !== 'orthogonal';
    $('block-plane').hidden = mode !== 'plane';
    if (mode === 'threshold') autoThresholdForBand();
    // 阈值/切片模式强制单波段
    $('block-top').hidden = mode === 'threshold';
    if (mode !== 'cube') {
      cube.setTopMode('band');
      document.querySelectorAll('.seg-btn').forEach((b) =>
        b.classList.toggle('is-on', b.dataset.top === 'band'));
      state.top = 'band';
    }

    const titles = {
      cube: ['全卷立方体', '顶面真彩色 · 侧面为波段剖面 · 拖动旋转'],
      slice: ['波段切片', '上方平面即当前波段，拖动滑块切换'],
      threshold: ['阈值分割', '按反射率阈值二值化整卷数据'],
      orthogonal: ['正交三切片', '三个互相垂直的切片在立方体内交叉'],
      plane: ['平面裁剪', '倾斜平面切掉一块，露出内部剖面'],
    };
    $('stageTitle').textContent = titles[mode][0];
    $('stageSub').textContent = titles[mode][1];

    // 阈值模式是二值输出，色标换成 discrete 两色，别继续挂连续 jet
    if (mode === 'threshold') {
      $('legendLabel').textContent = 'Masked reflectance';
      $('legendBar').style.background =
        'linear-gradient(90deg,#0a0f9c 0%,#0a0f9c 49.6%,#ff7a00 50.4%,#ff7a00 100%)';
      $('legendTicks').innerHTML =
        '<span style="left:0%">below</span>' +
        '<span style="left:50%;transform:translateX(-50%)">threshold</span>' +
        '<span style="left:100%;transform:translateX(-100%)">above</span>';
      $('legendTicks').style.fontSize = '10.5px';
    } else {
      $('legendLabel').textContent = 'Reflectance';
      $('legendBar').style.background = jetCssGradient();
      renderLegend(cube.meta.defaults.clim);
    }

    // 新模式切过去时强制单波段顶面（正交的 Z 面、裁剪的盖面都依赖当前波段）
    if ((mode === 'orthogonal' || mode === 'plane') && state.top === 'rgb') {
      // 保持用户选择，不强制改顶面：立方体本身已隐藏/另有色彩来源
    }
  });
});

// 顶面渲染方式
document.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.top = btn.dataset.top;
    document.querySelectorAll('.seg-btn').forEach((b) =>
      b.classList.toggle('is-on', b === btn));
    cube.setTopMode(state.top);
  });
});

// 波段
$('bandSlider').addEventListener('input', (e) => {
  cube.setBand(+e.target.value);
  syncBandLabel();
  if (state.mode === 'threshold') autoThresholdForBand();
});

// 阈值（浮动滑条）
$('thrFloatSlider').addEventListener('input', (e) => {
  state.thresholdTouched = true;
  const [lo, hi] = cube.meta.defaults.clim;
  state.threshold = lo + (+e.target.value) * (hi - lo);
  cube.setThreshold(state.threshold);
  syncThresholdUI();
});

// 正交三切片
$('orthoRow').addEventListener('input', (e) => cube.setOrtho(+e.target.value, null));
$('orthoCol').addEventListener('input', (e) => cube.setOrtho(null, +e.target.value));

// 平面裁剪
$('planeT').addEventListener('input', (e) => cube.setPlaneClip(+e.target.value, null));
$('planeTilt').addEventListener('input', (e) => cube.setPlaneClip(null, +e.target.value));

// 切片高度
$('sliceSlider').addEventListener('input', (e) => {
  cube.setSliceHeight(+e.target.value);
});

// 视图
let rotating = false;
$('btnRotate').addEventListener('click', () => {
  rotating = !rotating;
  cube.setAutoRotate(rotating);
  $('btnRotate').classList.toggle('is-on', rotating);
});

$('btnReset').addEventListener('click', () => cube.resetView());

// 键盘：左右切波段
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    const d = e.key === 'ArrowRight' ? 1 : -1;
    cube.setBand(cube.band + d);
    syncBandLabel();
    e.preventDefault();
  }
});

// 窗口尺寸变化时重绘光谱条
let rt;
addEventListener('resize', () => {
  clearTimeout(rt);
  rt = setTimeout(() => { if (cube.meta) buildSpectrum(); }, 180);
});

boot();
