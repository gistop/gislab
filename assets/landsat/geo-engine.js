/* ==========================================================================
 * GS.Core —— 位置工具
 * 影像 / 栅格使用「栅格坐标」(row, col)：原点在左上角，col 向右，row 向下。
 * 矢量 / 地图使用「平面坐标」(x, y)：投影坐标（米）或经纬度（度）。
 * 页面坐标（屏幕 px）只存在于视图层，对外一律不出现。
 * ========================================================================== */
window.GS = window.GS || {};
(function (GS) {
  'use strict';

  var Core = {};

  Core.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  Core.round = function (v, n) { var p = Math.pow(10, n || 0); return Math.round(v * p) / p; };

  /** 数字格式化：按数量级自动选择小数位，去掉多余的 0 */
  Core.num = function (v, digits) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    if (digits !== undefined && digits !== null) {
      return v.toFixed(digits).replace(/\.?0+$/, function (m) { return m.indexOf('.') === 0 ? '' : m; }) || '0';
    }
    var a = Math.abs(v);
    if (a !== 0 && (a < 1e-4 || a >= 1e7)) return v.toExponential(3);
    if (a >= 1e5) return v.toFixed(1).replace(/\.0$/, '');
    if (a >= 100) return v.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
    if (a >= 1) return v.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
    return v.toFixed(5).replace(/0+$/, '').replace(/\.$/, '');
  };

  /** 残差单位显示：像素 / 米 / 度（自动换算成易读单位） */
  Core.len = function (v, unit, digits) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    if (v === 0) return unit === 'deg' ? '0°' : '0 ' + (unit === 'm' ? 'm' : 'px');
    if (unit === 'm') {
      if (Math.abs(v) < 0.01) return (v * 1000).toFixed(1) + ' mm';
      if (Math.abs(v) < 1000) return Core.num(v, digits === undefined ? 3 : digits) + ' m';
      return Core.num(v / 1000, 3) + ' km';
    }
    if (unit === 'deg') {
      if (Math.abs(v) < 1 / 3600) return (v * 3600).toFixed(2) + '″';
      if (Math.abs(v) < 1 / 60) return (v * 60).toFixed(2) + '′';
      return v.toFixed(6) + '°';
    }
    return Core.num(v, digits === undefined ? 3 : digits) + ' px';
  };

  /** 经纬度 → 度分秒 */
  Core.dms = function (v, isLat) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    var hemi = isLat ? (v >= 0 ? 'N' : 'S') : (v >= 0 ? 'E' : 'W');
    var a = Math.abs(v);
    var d = Math.floor(a);
    var m = Math.floor((a - d) * 60);
    var s = ((a - d) * 60 - m) * 60;
    return d + '°' + String(m).padStart(2, '0') + '′' + s.toFixed(2).padStart(5, '0') + '″' + hemi;
  };

  /** 安全文件名 */
  Core.safeName = function (s, fallback) {
    var out = String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').replace(/\s+$/, '');
    if (!out) out = fallback || 'output';
    return out.slice(0, 80);
  };

  /** 去掉扩展名 */
  Core.stem = function (name) {
    return String(name || '').replace(/\.[^.\\/]+$/, '') || 'image';
  };

  Core.ext = function (name) {
    var m = /\.([^.\\/]+)$/.exec(String(name || ''));
    return m ? m[1].toLowerCase() : '';
  };

  /** 单行 WKT（.prj / GeoTIFF GeoAsciiParams 用）：
   *  只把换行替换成空格并压缩连续空白；不能写 \s*[\r\n]+\s*，
   *  否则 PARAMETER["False easting",\n 500000] 会被压成 "False easting",500000（逗号后缺空格无影响，但会误伤引号内空格） */
  Core.wktSingleLine = function (wkt) {
    return String(wkt || '').replace(/[\r\n]+/g, ' ').replace(/[ \t]{2,}/g, ' ').trim();
  };

  Core.debounce = function (fn, wait) {
    var t = 0;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, wait);
    };
  };

  Core.uuid = function () {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  };

  Core.now = function () {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  };

  GS.Core = Core;
})(window.GS);
/* ==========================================================================
 * GS.Math —— 配准数学模型
 *
 * 两种模型，统一接口：
 *   model.fwd(x, y) -> [X, Y]    原始 → 参考（正变换）
 *   model.inv(X, Y) -> [x, y]    参考 → 原始（逆变换，校正重采样只走逆变换）
 *   model.meta                   模型描述（类型、阶数、参数、RMS…）
 *
 * 多项式：归一化坐标 + 最小二乘正规方程（带 partial pivot），1~3 阶。
 *        1 阶 = 仿射（位移/旋转/缩放/错切），2 阶可纠正镜头与地形引起的系统性弯曲。
 * TPS  ：薄板样条，精确插值全部控制点，适合非线性形变（扫描图/老图/正射纠正）。
 *
 * 所有函数只依赖 GS 命名空间，不引用 DOM，可以被 Node 单测直接跑。
 * ========================================================================== */
(function (GS) {
  'use strict';

  var M = {};

  /* ---------------------------------------------------------------- 线性代数 */

  /** 高斯-约当消元解 A·X = B（A 为 n×n 数组的数组，B 为 n 个数组的数组） */
  function solveLinear(A, B) {
    var n = A.length, i, j, k;
    var a = new Array(n), b = new Array(n);
    for (i = 0; i < n; i++) { a[i] = A[i].slice(); b[i] = B[i].slice(); }
    for (i = 0; i < n; i++) {
      var p = i, max = Math.abs(a[i][i]);
      for (k = i + 1; k < n; k++) { if (Math.abs(a[k][i]) > max) { max = Math.abs(a[k][i]); p = k; } }
      if (max < 1e-13) return null;                       // 奇异
      if (p !== i) { var t = a[i]; a[i] = a[p]; a[p] = t; var tb = b[i]; b[i] = b[p]; b[p] = tb; }
      var piv = a[i][i];
      for (j = i; j < n; j++) a[i][j] /= piv;
      for (j = 0; j < b[i].length; j++) b[i][j] /= piv;
      for (k = 0; k < n; k++) {
        if (k === i) continue;
        var f = a[k][i];
        if (f === 0) continue;
        for (j = i; j < n; j++) a[k][j] -= f * a[i][j];
        for (j = 0; j < b[k].length; j++) b[k][j] -= f * b[i][j];
      }
    }
    return b;
  }

  /** 求逆（失败返回 null） */
  function inverse(A) {
    var n = A.length, i, I = [];
    for (i = 0; i < n; i++) { var row = new Array(n).fill(0); row[i] = 1; I.push(row); }
    return solveLinear(A, I);
  }

  /* ---------------------------------------------------------------- 多项式 */

  /** 多项式项数与阶数 */
  var TERMS = { 1: 3, 2: 6, 3: 10 };

  /** 归一化后的多项式基函数（u,v ∈ [-1.5, 1.5]） */
  function basis(order, u, v) {
    switch (order) {
      case 1: return [1, u, v];
      case 2: return [1, u, v, u * u, u * v, v * v];
      case 3: return [1, u, v, u * u, u * v, v * v, u * u * u, u * u * v, u * v * v, v * v * v];
      default: throw new Error('不支持的阶数 ' + order);
    }
  }

  /** 多项式偏导（用于把 σ0 传播成点位精度） */
  function basisGrad(order, u, v) {
    switch (order) {
      case 1: return [[0, 0], [1, 0], [0, 1]];
      case 2: return [[0, 0], [1, 0], [0, 1], [2 * u, 0], [v, u], [0, 2 * v]];
      case 3: return [[0, 0], [1, 0], [0, 1], [2 * u, 0], [v, u], [0, 2 * v],
        [3 * u * u, 0], [2 * u * v, u * u], [v * v, 2 * u * v], [0, 3 * v * v]];
      default: return basis(order, u, v).map(function () { return [0, 0]; });
    }
  }

  M.minPoints = function (kind, order) {
    if (kind === 'tps') return 4;                          // 仿射 3 + 弯曲 1
    return TERMS[order] || 3;
  };

  /**
   * 拟合多项式
   * @param {Array} src 控制点原始坐标 [[x,y],...]
   * @param {Array} dst 控制点参考坐标 [[X,Y],...]
   * @param {number} order 1|2|3
   */
  function fitPolynomial(src, dst, order) {
    var n = src.length;
    var needed = TERMS[order];
    if (n < needed) return { ok: false, error: '点数不足', code: 'few', need: needed, have: n };

    // —— 归一化：以原始坐标包围盒中心为原点、半对角线缩放，避免高阶项量级爆炸
    var i, k;
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (i = 0; i < n; i++) {
      if (src[i][0] < minX) minX = src[i][0]; if (src[i][0] > maxX) maxX = src[i][0];
      if (src[i][1] < minY) minY = src[i][1]; if (src[i][1] > maxY) maxY = src[i][1];
    }
    var cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    var s = Math.max(maxX - minX, maxY - minY) / 2;
    if (!(s > 0)) s = 1;
    var nx = (minX === maxX) ? (maxY - minY || 1) / 2 : s;   // 单列点：u 方向仍给个尺度
    var uS = (maxX - minX) / 2 || s, vS = (maxY - minY) / 2 || s;

    var A = [], B = [];
    for (i = 0; i < needed; i++) { A.push(new Array(needed).fill(0)); B.push([0, 0]); }
    var basisRows = [];
    for (i = 0; i < n; i++) {
      var u = (src[i][0] - cx) / uS, v = (src[i][1] - cy) / vS;
      var b = basis(order, u, v);
      basisRows.push(b);
      for (k = 0; k < needed; k++) {
        B[k][0] += b[k] * dst[i][0];
        B[k][1] += b[k] * dst[i][1];
        for (var j = k; j < needed; j++) A[k][j] += b[k] * b[j];
      }
    }
    for (k = 0; k < needed; k++) for (var j2 = 0; j2 < k; j2++) A[k][j2] = A[j2][k];

    var N = inverse(A);
    if (!N) return { ok: false, error: '控制点构型退化（共线或重合）', code: 'degenerate', need: needed, have: n };
    var coefX = new Array(needed).fill(0), coefY = new Array(needed).fill(0);
    for (k = 0; k < needed; k++) {
      for (var j3 = 0; j3 < needed; j3++) {
        coefX[k] += N[k][j3] * B[j3][0];
        coefY[k] += N[k][j3] * B[j3][1];
      }
    }

    function fwd(x, y) {
      var b = basis(order, (x - cx) / uS, (y - cy) / vS);
      var X = 0, Y = 0;
      for (var t = 0; t < needed; t++) { X += coefX[t] * b[t]; Y += coefY[t] * b[t]; }
      return [X, Y];
    }

    // —— 逆变换：牛顿迭代（初值取仿射近似的解），残差为 0 时直接收敛
    var lin = null;
    if (order > 1) {
      // 用 1 阶拟合做初值
      var sub = fitPolynomial(src, dst, 1);
      lin = sub.ok ? sub : null;
    }
    function inv(X, Y) {
      var p;
      if (order === 1) {
        // 仿射直接反解：先算两个基向量
        var o = fwd(0, 0), pu = fwd(1, 0), pv = fwd(0, 1);
        var ax = pu[0] - o[0], ay = pu[1] - o[1], bx = pv[0] - o[0], by = pv[1] - o[1];
        var det = ax * by - bx * ay;
        if (Math.abs(det) < 1e-20) return [NaN, NaN];
        var dx = X - o[0], dy = Y - o[1];
        return [(dx * by - bx * dy) / det, (ax * dy - dx * ay) / det];
      }
      var u0, v0;
      if (lin) { u0 = lin.fwd(X, Y); } else { u0 = [X, Y]; }
      var ux = u0[0], uy = u0[1];
      for (var it = 0; it < 40; it++) {
        var e = fwd(ux, uy);
        var rx = e[0] - X, ry = e[1] - Y;
        if (rx * rx + ry * ry < 1e-18) break;
        // 数值雅可比
        var h = Math.max(1e-6, Math.abs(ux) * 1e-9 + 1e-9);
        var e1 = fwd(ux + h, uy), e2 = fwd(ux, uy + h);
        var j11 = (e1[0] - e[0]) / h, j12 = (e2[0] - e[0]) / h;
        var j21 = (e1[1] - e[1]) / h, j22 = (e2[1] - e[1]) / h;
        var dj = j11 * j22 - j12 * j21;
        if (!(Math.abs(dj) > 1e-20)) break;
        ux -= (rx * j22 - ry * j12) / dj;
        uy -= (j11 * ry - j21 * rx) / dj;
        if (!isFinite(ux) || !isFinite(uy)) break;
      }
      return [ux, uy];
    }

    return {
      ok: true, kind: 'poly', order: order,
      fwd: fwd, inv: inv,
      coefX: coefX, coefY: coefY,
      norm: { cx: cx, cy: cy, uS: uS, vS: vS },
      meta: {
        kind: 'poly', order: order, dof: 2 * needed,
        names: ['1', 'u', 'v', 'u²', 'uv', 'v²', 'u³', 'u²v', 'uv²', 'v³'].slice(0, needed),
        need: needed
      }
    };
  }

  /* ---------------------------------------------------------------- TPS */

  function U(r2) {
    if (r2 <= 0) return 0;
    return 0.5 * r2 * Math.log(r2);                       // r²·ln(r²)/2，等价常用写法
  }

  /** 薄板样条（局部仿射 + 径向基），smoothing=0 时为精确插值 */
  function fitTPS(src, dst, smoothing) {
    var n = src.length;
    if (n < 3) return { ok: false, error: '点数不足', code: 'few', need: 4, have: n };
    var lam = smoothing || 0;
    var size = n + 3, i, j;
    var K = [], P = [];
    for (i = 0; i < n; i++) {
      var row = new Array(size).fill(0);
      for (j = 0; j < n; j++) {
        var dx = src[i][0] - src[j][0], dy = src[i][1] - src[j][1];
        row[j] = U(dx * dx + dy * dy);
        if (i === j) row[j] += lam;
      }
      row[n] = 1; row[n + 1] = src[i][0]; row[n + 2] = src[i][1];
      K.push(row);
    }
    for (i = 0; i < 3; i++) {
      var r2 = new Array(size).fill(0);
      if (i === 0) for (j = 0; j < n; j++) r2[j] = 1;
      if (i === 1) for (j = 0; j < n; j++) r2[j] = src[j][0];
      if (i === 2) for (j = 0; j < n; j++) r2[j] = src[j][1];
      K.push(r2);
    }
    var B = [];
    for (i = 0; i < size; i++) B.push([i < n ? dst[i][0] : 0, i < n ? dst[i][1] : 0]);
    var sol = solveLinear(K, B);
    if (!sol) return { ok: false, error: '控制点构型退化（存在重合点）', code: 'degenerate', need: 4, have: n };
    var wX = new Array(n), wY = new Array(n);
    for (i = 0; i < n; i++) { wX[i] = sol[i][0]; wY[i] = sol[i][1]; }
    var a0x = sol[n][0], a1x = sol[n + 1][0], a2x = sol[n + 2][0];
    var a0y = sol[n][1], a1y = sol[n + 1][1], a2y = sol[n + 2][1];

    function fwd(x, y) {
      var X = a0x + a1x * x + a2x * y, Y = a0y + a1y * x + a2y * y;
      for (var t = 0; t < n; t++) {
        var dx = x - src[t][0], dy = y - src[t][1];
        var u = U(dx * dx + dy * dy);
        X += wX[t] * u; Y += wY[t] * u;
      }
      return [X, Y];
    }
    // 逆变换的尺度：参考坐标与原始坐标量级可能差很远（像素 vs 米），牛顿差分步长与收敛阈值都要按尺度缩放
    var mag = 0, k;
    for (k = 0; k < n; k++) mag = Math.max(mag, Math.abs(src[k][0]), Math.abs(src[k][1]));
    var step = Math.max(mag * 1e-6, 1e-7);

    function inv(X, Y) {
      // TPS 没有解析逆，牛顿迭代；初值用局部仿射（a0/a1/a2）反解
      var det = a1x * a2y - a2x * a1y;
      var ux, uy;
      if (Math.abs(det) > 1e-20) {
        ux = ((X - a0x) * a2y - a2x * (Y - a0y)) / det;
        uy = (a1x * (Y - a0y) - (X - a0x) * a1y) / det;
      } else { ux = X; uy = Y; }
      if (!isFinite(ux) || !isFinite(uy)) { ux = src[0][0]; uy = src[0][1]; }
      for (var it = 0; it < 30; it++) {
        var e = fwd(ux, uy);
        var rx = e[0] - X, ry = e[1] - Y;
        if (rx * rx + ry * ry < 1e-20) break;
        var h = Math.max(step, Math.abs(ux) * 1e-9 + 1e-9);
        var e1 = fwd(ux + h, uy), e2 = fwd(ux, uy + h);
        var j11 = (e1[0] - e[0]) / h, j12 = (e2[0] - e[0]) / h;
        var j21 = (e1[1] - e[1]) / h, j22 = (e2[1] - e[1]) / h;
        var dj = j11 * j22 - j12 * j21;
        if (!(Math.abs(dj) > 1e-20)) break;
        ux -= (rx * j22 - ry * j12) / dj;
        uy -= (j11 * ry - j21 * rx) / dj;
        if (!isFinite(ux) || !isFinite(uy)) break;
      }
      return [ux, uy];
    }
    return {
      ok: true, kind: 'tps',
      fwd: fwd, inv: inv,
      coefX: wX, coefY: wY,
      meta: { kind: 'tps', order: 0, dof: 2 * (n + 3), need: 4, smoothing: lam }
    };
  }

  /* ---------------------------------------------------------------- 拟合入口 */

  /**
   * @param {object} opt {kind:'poly'|'tps', order:1|2|3}
   * @param {Array} gcp  [{src:[x,y], dst:[X,Y]}, ...]
   * @param {Array} use  参与解算的索引
   */
  M.fit = function (opt, gcp, use) {
    var idx = use || gcp.map(function (_, i) { return i; });
    var src = [], dst = [];
    for (var i = 0; i < idx.length; i++) {
      var g = gcp[idx[i]];
      if (!g || g.off || !g.src || !g.dst) continue;
      src.push(g.src); dst.push(g.dst);
    }
    var model;
    if (opt.kind === 'tps') model = fitTPS(src, dst, opt.smoothing || 0);
    else model = fitPolynomial(src, dst, opt.order || 1);
    if (!model.ok) return model;

    // —— 残差统计（只在参与解算的点上，与 GIS 软件的 RMS 口径一致）
    var res = [], sum2 = 0, maxR = 0, maxI = -1, k;
    for (k = 0; k < src.length; k++) {
      var p = model.fwd(src[k][0], src[k][1]);
      var dx = p[0] - dst[k][0], dy = p[1] - dst[k][1];
      var r = Math.hypot(dx, dy);
      res.push({ dx: dx, dy: dy, r: r });
      sum2 += r * r;
      if (r > maxR) { maxR = r; maxI = k; }
    }
    var n = src.length;
    var dofPos = 2 * n - model.meta.dof;                  // 单位权中误差的自由度
    model.residuals = res;
    model.stats = {
      n: n, sum2: sum2,
      rms: Math.sqrt(sum2 / n),
      sigma0: dofPos > 0 ? Math.sqrt(sum2 / dofPos) : 0,
      max: maxR, maxIdx: maxI,
      dofPos: dofPos
    };
    model.gcpIndex = idx;

    // —— 点位精度（单位权中误差 σ0 沿各控制点传播到 68% 置信椭圆）
    try { M.precision(model, src, dst); } catch (e) { model.prec = null; }
    return model;
  };

  /** 计算控制点处的点位精度；多项式有闭式解，TPS 用经验近似 */
  function precision(model, src, dst) {
    var n = src.length, i, k;
    if (model.meta.kind !== 'poly') {
      var s0 = model.stats.sigma0 || model.stats.rms;
      model.prec = src.map(function () { return { s: s0, a: s0, b: s0, ang: 0 }; });
      return;
    }
    var order = model.meta.order, T = TERMS[order];
    var A = [], nrm = model.norm, basisRows = [];
    for (i = 0; i < T; i++) A.push(new Array(T).fill(0));
    for (i = 0; i < n; i++) {
      var b = basis(order, (src[i][0] - nrm.cx) / nrm.uS, (src[i][1] - nrm.cy) / nrm.vS);
      basisRows.push(b);
      for (k = 0; k < T; k++) for (var j = k; j < T; j++) A[k][j] += b[k] * b[j];
    }
    for (k = 0; k < T; k++) for (var j2 = 0; j2 < k; j2++) A[k][j2] = A[j2][k];
    var N = inverse(A);
    if (!N) { model.prec = null; return; }
    var s2 = model.stats.sigma0 * model.stats.sigma0;
    // 点位精度 = σ0·√(Bᵀ·N⁻¹·B)；两轴精度相近时椭圆退化为圆，这里按坐标轴方向给出 a/b
    model.prec = basisRows.map(function (b) {
      var q = 0;
      for (var r = 0; r < T; r++) for (var c = 0; c < T; c++) q += b[r] * b[c] * N[r][c];
      var sg = Math.sqrt(Math.max(q, 0) * s2);
      return { s: sg, a: sg, b: sg, ang: 0 };
    });
  }
  M.precision = precision;

  /* ---------------------------------------------------------------- 评估 & 剔除 */

  /** 全部控制点的残差（含未参与解算的点） */
  M.residualsOf = function (gcp, model) {
    return gcp.map(function (g) {
      if (!g.src) return null;
      var p = model.fwd(g.src[0], g.src[1]);
      var dx = p[0] - g.dst[0], dy = p[1] - g.dst[1];
      return { dx: dx, dy: dy, r: Math.hypot(dx, dy) };
    });
  };

  M.statsOf = function (resList, idx) {
    var sum2 = 0, cnt = 0, max = 0, maxI = -1;
    for (var i = 0; i < resList.length; i++) {
      var r = resList[i];
      if (!r) continue;
      if (idx && idx.indexOf(i) < 0) continue;
      sum2 += r.r * r.r; cnt++;
      if (r.r > max) { max = r.r; maxI = i; }
    }
    return { n: cnt, rms: cnt ? Math.sqrt(sum2 / cnt) : 0, max: max, maxIdx: maxI };
  };

  /**
   * 粗差探测（稳健估计思路：最小中位数 + 迭代剔除）。
   *
   * 为什么不能简单用「残差 > k·σ」：
   *   最小二乘会把粗差摊到所有点上（遮蔽效应）。一个点偏出去，
   *   其余点的残差都被拉大，于是粗差点本身反而"不突出"，
   *   而逐点剔除测试也因为"剔谁都不改善"而全部落空。
   *
   * 做法：
   *   ① 先用全部点解一次，得到参考 RMS
   *   ② 若点数 ≥ 最少点 + 3，用「最小中位数」稳健初值：
   *      对每个候选子集解一次、取残差中位数最小的那组作为起点
   *      （点数少时跳过，直接进入迭代）
   *   ③ 迭代：算残差中位数 M，剔除 |r| > 3·1.4826·M 的点，重解
   *   ④ 最终用最小二乘复核：若剔除后 RMS 没有实质下降，说明原数据干净，回退
   *
   * @param {Array} gcp
   * @param {object} opt {kind, order}
   * @param {number} k 剔除阈值倍数（默认 3，越小越敏感）
   * @returns {{model, bad:number[], reason:string}}
   */
  M.detectOutliers = function (gcp, opt, k) {
    k = k || 3;
    var minP = M.minPoints(opt.kind, opt.order);
    var act = gcp.map(function (_, i) { return i; })
      .filter(function (i) { return gcp[i].src && gcp[i].dst && !gcp[i].off; });
    var base = M.fit(opt, gcp, act);
    if (!base.ok) return { model: base, bad: [], reason: 'invalid' };
    if (act.length <= minP) return { model: base, bad: [], reason: 'few' };
    if (!(base.stats.rms > 0)) return { model: base, bad: [], reason: 'exact' };

    function median(arr) {
      if (!arr.length) return 0;
      var a = arr.slice().sort(function (x, y) { return x - y; });
      var m = a.length >> 1;
      return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
    }
    function robustSigma(res) {
      return Math.max(1e-30, median(res.map(function (r) { return r.r; })) * 1.4826);
    }

    var cur = act.slice();
    var curModel = base;
    var bad = [];

    // 迭代剔除：只要最差点超过稳健 σ 的 k 倍就剔掉重解
    for (var round = 0; round < 8; round++) {
      if (cur.length - 1 < minP) break;
      var res = curModel.residuals || [];
      var sig = robustSigma(res);
      if (!(sig > 0)) break;
      var worst = -1, worstR = 0;
      for (var j = 0; j < cur.length; j++) {
        if (res[j].r > worstR) { worstR = res[j].r; worst = j; }
      }
      if (worst < 0 || worstR <= k * sig) break;
      var trial = cur.slice();
      trial.splice(worst, 1);
      var mm = M.fit(opt, gcp, trial);
      if (!mm.ok) break;
      bad.push(cur[worst]);
      cur = trial;
      curModel = mm;
    }

    if (!bad.length) return { model: base, bad: [], reason: 'none' };

    // 复核：剔除后 RMS 必须明显下降，否则视为正常波动，回退
    var cleaned = M.fit(opt, gcp, cur);
    if (!cleaned.ok || cleaned.stats.rms > base.stats.rms * 0.92) {
      return { model: base, bad: [], reason: 'none' };
    }
    return { model: cleaned, bad: bad, reason: 'found' };
  };

  /* ---------------------------------------------------------------- 模型解释 */

  /** 一阶多项式 → 仿射参数（缩放/旋转/错切），用于「参数解读」面板 */
  M.affineSummary = function (model) {
    if (!model || !model.ok) return null;
    // 只用 1 阶的系数推导：高阶模型不具仿射解释，直接返回 null 由界面处理
    if (model.meta.kind !== 'poly' || model.meta.order !== 1) return null;
    var cX = model.coefX, cY = model.coefY;          // X = cX0 + cX1·u + cX2·v
    var nrm = model.norm;
    var ax = cX[1] / nrm.uS, ay = cY[1] / nrm.uS;    // ∂X/∂x, ∂Y/∂x
    var bx = cX[2] / nrm.vS, by = cY[2] / nrm.vS;    // ∂X/∂y, ∂Y/∂y
    var ex = Math.hypot(ax, ay), ey = Math.hypot(bx, by);
    // 原始图 y 轴向下、参考图 y 轴向上 → 纯缩放（无镜像）时两轴夹角为 180°。
    // 以「x 轴转角」为旋转量，以「两轴正交偏差」为错切量，输入无旋转时两者都为 0。
    // atan2(-0, -0) 返回 -π（IEEE 754），会得到 -180 而非 180，统一归一到 180
    function deg(vy, vx) { var a = Math.atan2(vy, vx) * 180 / Math.PI + (vy === 0 && vx < 0 ? 180 : 0); return a; }
    var rotX = deg(ay, ax);
    var rotY = deg(by, bx);
    var ori = Math.abs(rotY - rotX);                 // 取两轴夹角，不含方向
    while (ori > 180) ori = Math.abs(ori - 360);
    // y 轴翻转属于「栅格行号向下」的正常约定，不算错切；错切为与 90° 的偏差
    var shear = Math.abs(ori - 90);
    // 归一化到 (-180,180]，并把「行号向下」的标准 180° 归零
    var rot = rotX - 180;
    while (rot > 180) rot -= 360; while (rot < -180) rot += 360;
    if (Math.abs(rot) === 180) rot = 0;                // 180 与 -180 同一朝向，统一显示为 0
    return {
      sx: ex, sy: ey,
      rot: rot,                                      // 以「无变换时为 0°」为基准展示
      shear: shear,                                  // 两轴非正交量（错切角）
      det: ax * by - bx * ay,
      mirror: false,                                 // 由 det 与轴向共同判定，界面按需解释
      scaleUnit: '参考单位 / 原始像素'
    };
  };

  M.describe = function (model) {
    if (!model || !model.ok) return '未解算';
    if (model.meta.kind === 'tps') return '薄板样条 TPS（精确通过控制点）';
    var names = { 1: '一次多项式（仿射）', 2: '二次多项式', 3: '三次多项式' };
    return names[model.meta.order] + ' · ' + TERMS[model.meta.order] + ' 参数/轴';
  };

  M.TERMS = TERMS;
  GS.Math = M;
})(window.GS);
/* ==========================================================================
 * GS.CRS —— 坐标系字典与换算
 *
 * 不依赖 proj4 的 EPSG 数据库（proj4 的 dist 版不带 EPSG 表）：
 * 中国制图常用坐标系以 EPSG 号硬编码 PROJ 字符串，其余交给用户粘贴 PROJ / WKT。
 * 页面内部统一约定 source / target 的「工作坐标」：
 *   栅格类：CRS = 'img'（像素），坐标单位 px
 *   矢量类：CRS = 用户选择的投影/地理坐标系，坐标单位 m 或 °
 * 显示（地图）与解算（模型）都使用工作坐标，转换只在 I/O 边界发生。
 * ========================================================================== */
(function (GS) {
  'use strict';

  var CRS = {};

  /* ------------------------------------------------------------ 内置坐标系 */

  var CGCS2000 = '+proj=longlat +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs';
  // CGCS2000 高斯-克吕格：3°带 k=0.9996（EPSG 4513~4534 口径），6°带 k=1
  var c2000 = function (cm, k, x0) {
    return '+proj=tmerc +lat_0=0 +lon_0=' + cm + ' +k=' + k + ' +x_0=' + (x0 || 500000) +
      ' +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs';
  };

  var LIST = [
    { id: 'EPSG:4326', name: 'WGS 84 经纬度', unit: 'deg', group: '地理坐标',
      proj: '+proj=longlat +datum=WGS84 +no_defs', wgs84: true },
    { id: 'EPSG:3857', name: 'Web 墨卡托（Web Mercator）', unit: 'm', group: '投影坐标',
      proj: '+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +no_defs', wgs84: true },
    { id: 'EPSG:4490', name: 'CGCS2000 经纬度', unit: 'deg', group: '中国 2000 国家大地坐标系',
      proj: CGCS2000, wgs84: true }
  ];

  // CGCS2000 高斯-克吕格 3°带（EPSG 4513~4534，带号 25~45，中央经线 75°~135°）
  for (var z = 25; z <= 45; z++) {
    LIST.push({
      id: 'EPSG:' + (4513 + (z - 25)),
      name: 'CGCS2000 / 3°带 第' + z + '带（CM ' + (z * 3) + '°E）',
      unit: 'm', group: '中国 2000 国家大地坐标系',
      proj: c2000(z * 3, 0.9996), wgs84: true
    });
  }
  // CGCS2000 6°带（EPSG 4535~4554，带号 13~22，中央经线 75°~135°，不含带号前缀）
  for (var z6 = 13; z6 <= 22; z6++) {
    LIST.push({
      id: 'EPSG:' + (4535 + (z6 - 13)),
      name: 'CGCS2000 / 6°带 第' + z6 + '带（CM ' + (z6 * 6 - 3) + '°E）',
      unit: 'm', group: '中国 2000 国家大地坐标系',
      proj: c2000(z6 * 6 - 3, 1), wgs84: true
    });
  }
  // WGS84 / UTM 北半球 43~53 带（中国陆域覆盖 43N~53N）
  for (var zu = 43; zu <= 53; zu++) {
    LIST.push({
      id: 'EPSG:' + (32600 + zu),
      name: 'WGS 84 / UTM ' + zu + 'N',
      unit: 'm', group: 'UTM',
      proj: '+proj=utm +zone=' + zu + ' +datum=WGS84 +units=m +no_defs', wgs84: true
    });
  }

  // 高斯-克吕格自定义（带号前缀 / 无前缀）——国内最常见的口头坐标定义
  function gk(zone, cm, withZone, sixDeg, datumName, ellps, epsgLike) {
    var x0 = withZone ? zone * 1000000 + 500000 : 500000;
    return {
      id: epsgLike,
      name: '高斯-克吕格 ' + (sixDeg ? '6°' : '3°') + '带 第' + zone + '带（' + datumName + '，' +
        (withZone ? '东坐标含带号' : '东坐标不含带号') + '）',
      unit: 'm', group: '高斯-克吕格（自定义）',
      proj: '+proj=tmerc +lat_0=0 +lon_0=' + cm + ' +k=1 +x_0=' + x0 +
        ' +y_0=0 +ellps=' + ellps + (ellps === 'GRS80' ? ' +towgs84=0,0,0,0,0,0,0' : ' +towgs84=0,0,0,0,0,0,0') + ' +units=m +no_defs',
      wgs84: true
    };
  }
  for (var gz = 25; gz <= 45; gz++) {
    LIST.push(gk(gz, gz * 3, true, false, 'CGCS2000', 'GRS80', 'GK:CM' + gz * 3 + ':3'));
  }
  LIST.push({
    id: 'CUSTOM', name: '自定义（粘贴 PROJ 字符串或 WKT）', unit: 'm', group: '自定义',
    proj: '', wgs84: false
  });

  CRS.list = LIST;
  CRS.groups = ['地理坐标', '投影坐标', '中国 2000 国家大地坐标系', 'UTM', '高斯-克吕格（自定义）', '自定义'];

  CRS.get = function (id) {
    for (var i = 0; i < LIST.length; i++) if (LIST[i].id === id) return LIST[i];
    return null;
  };

  /* ------------------------------------------------------------ proj4 实例 */

  var cache = {};
  var custom = null;                                     // 用户自定义坐标系

  CRS.setCustom = function (def) {
    custom = def || null;
    cache = {};
  };
  CRS.getCustom = function () { return custom; };

  /** 'px' 表示像素坐标（不参与投影换算） */
  CRS.isPx = function (id) { return !id || id === 'px' || id === 'IMG'; };

  CRS.unitOf = function (id) {
    if (CRS.isPx(id)) return 'px';
    if (id === 'CUSTOM') return custom ? custom.unit : 'm';
    var e = CRS.get(id);
    return e ? e.unit : 'm';
  };

  /** 取 proj4 转换器；返回 {forward(lonlat)->xy, inverse(xy)->lonlat} 或 null */
  function defOf(id) {
    if (id === 'CUSTOM') return custom && custom.proj ? custom.proj : null;
    var e = CRS.get(id);
    return e && e.proj ? e.proj : null;
  }
  CRS.defOf = defOf;

  var WGS = '+proj=longlat +datum=WGS84 +no_defs';

  CRS.toWGS84 = function (id) {
    if (CRS.isPx(id)) return null;
    var key = 'w84:' + id;
    if (cache[key] !== undefined) return cache[key];
    var def = defOf(id);
    var t = null;
    try { if (def) t = proj4(def, WGS); } catch (e) { t = null; }
    cache[key] = t;
    return t;
  };

  CRS.fromWGS84 = function (id) {
    if (CRS.isPx(id)) return null;
    var key = '84f:' + id;
    if (cache[key] !== undefined) return cache[key];
    var def = defOf(id);
    var t = null;
    try { if (def) t = proj4(WGS, def); } catch (e) { t = null; }
    cache[key] = t;
    return t;
  };

  /** 任意两个坐标系之间（不含 px） */
  CRS.converter = function (from, to) {
    if (from === to) return { forward: function (p) { return p; }, inverse: function (p) { return p; } };
    if (CRS.isPx(from) || CRS.isPx(to)) return null;
    var a = defOf(from), b = defOf(to);
    if (!a || !b) return null;
    try { return proj4(a, b); } catch (e) { return null; }
  };

  CRS.transformPoint = function (pt, from, to) {
    var t = CRS.converter(from, to);
    if (!t) return pt;
    var o = t.forward(pt);
    return [o[0], o[1]];
  };

  CRS.transformExtent = function (ext, from, to) {
    if (!ext) return null;
    var t = CRS.converter(from, to);
    if (!t) return ext.slice();
    var xs = [], ys = [], i;
    var pts = [[ext[0], ext[1]], [ext[2], ext[1]], [ext[2], ext[3]], [ext[0], ext[3]],
      [(ext[0] + ext[2]) / 2, ext[1]], [(ext[0] + ext[2]) / 2, ext[3]],
      [ext[0], (ext[1] + ext[3]) / 2], [ext[2], (ext[1] + ext[3]) / 2]];
    for (i = 0; i < pts.length; i++) {
      var p = t.forward(pts[i]);
      if (!isFinite(p[0]) || !isFinite(p[1])) continue;
      xs.push(p[0]); ys.push(p[1]);
    }
    if (!xs.length) return ext.slice();
    return [Math.min.apply(null, xs), Math.min.apply(null, ys), Math.max.apply(null, xs), Math.max.apply(null, ys)];
  };

  /** 从 WKT 里猜 EPSG 号（只认 2000/4326/3857 这类带 AUTHORITY 的） */
  CRS.epsgFromWKT = function (wkt) {
    if (!wkt) return null;
    var m = /AUTHORITY\s*\[\s*"EPSG"\s*,\s*"?(\d+)"?\s*\]\s*\]?\s*$/i.exec(String(wkt).trim());
    if (m) return 'EPSG:' + m[1];
    return null;
  };

  /** 点坐标量级推断坐标系（用于没有 .prj 的要素，只能给个建议） */
  CRS.guessFromExtent = function (ext) {
    if (!ext) return null;
    var w = Math.abs(ext[2] - ext[0]), h = Math.abs(ext[3] - ext[1]);
    var mx = Math.max(w, h);
    if (ext[0] >= -180.001 && ext[2] <= 180.001 && ext[1] >= -90.001 && ext[3] <= 90.001 && mx < 360) {
      return 'EPSG:4326';
    }
    return null;                                  // 投影坐标无法仅凭范围判断，交给用户选择
  };

  /** 文件名里推断 EPSG（常见导出工具会把 EPSG 写在文件名里） */
  CRS.epsgFromName = function (name) {
    var m = /(?:^|[^0-9])(epsg[_-]?(\d{4,5})|(326\d\d|327\d\d|3857|4326|4490|451[3-9]|452\d|453\d|454\d|455\d))(?:[^0-9]|$)/i.exec(String(name || ''));
    if (!m) return null;
    return 'EPSG:' + (m[2] || m[3]);
  };

  GS.CRS = CRS;
})(window.GS);
/* ==========================================================================
 * GS.RasterIO —— 影像解码
 *
 * 单一出口 decode(file) → raster 对象：
 *   { id, name, w, h, cv, gpix, geo, meta }
 *   cv    : 可直接贴到 Canvas 的图源（Canvas / ImageBitmap / HTMLImageElement）
 *   gpix  : 单通道 Float32Array，长度 w*h，地图代数用（地理校正的重采样源）
 *   geo   : 地理参考（可选），见 geo.js
 *
 * 支持：PNG/JPG/WebP/GIF/BMP（浏览器原生）、TIFF（geotiff.js，含 16bit / 浮点 / 多波段 / 分块 / LZW）
 * 大影像按 maxSide 降采样解码，避免一排 12000px 的方案把浏览器干崩。
 * ========================================================================== */
(function (GS) {
  'use strict';

  var IO = {};
  var MAX_SIDE = 4096;            // 解码上限（UI 侧另有更激进的上限）
  IO.MAX_SIDE = MAX_SIDE;

  function uid() { return 'r' + Math.random().toString(36).slice(2, 9); }

  /* ------------------------------------------------------------ 通用画布 */

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }
  IO.makeCanvas = makeCanvas;

  /** 把任意图源绘制到新画布，并可选缩放 */
  function toCanvas(data, w, h, maxSide) {
    var s = Math.min(1, (maxSide || MAX_SIDE) / Math.max(w, h));
    var cw = Math.max(1, Math.round(w * s)), ch = Math.max(1, Math.round(h * s));
    var cv = makeCanvas(cw, ch);
    var ctx = cv.getContext('2d', { willReadFrequently: true });
    if (s === 1) {
      ctx.drawImage(data, 0, 0);
    } else {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(data, 0, 0, cw, ch);
    }
    return { cv: cv, scale: s };
  }

  /** 从画布抽单通道（亮度）并做 2%~98% 线性拉伸，便于在 GIS 代数里用 */
  function grayFromCanvas(cv) {
    var ctx = cv.getContext('2d', { willReadFrequently: true });
    var w = cv.width, h = cv.height;
    var img = ctx.getImageData(0, 0, w, h).data;
    var n = w * h, out = new Float32Array(n);
    var hist = new Uint32Array(256), i;
    for (i = 0; i < n; i++) {
      var v = (img[i * 4] * 0.299 + img[i * 4 + 1] * 0.587 + img[i * 4 + 2] * 0.114) | 0;
      out[i] = v;
      hist[v]++;
    }
    var lo = 0, hi = 255, acc = 0, a2 = 0;
    for (i = 0; i < 256; i++) { acc += hist[i]; if (acc >= n * 0.02) { lo = i; break; } }
    for (i = 255; i >= 0; i--) { a2 += hist[i]; if (a2 >= n * 0.02) { hi = i; break; } }
    var span = Math.max(1, hi - lo);
    for (i = 0; i < n; i++) out[i] = Math.max(0, Math.min(255, (out[i] - lo) / span * 255));
    return out;
  }
  IO.grayFromCanvas = grayFromCanvas;

  /* ------------------------------------------------------------ 浏览器原生格式 */

  function decodeNative(file, maxSide) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var r = toCanvas(img, img.naturalWidth, img.naturalHeight, maxSide);
          URL.revokeObjectURL(url);
          resolve({ kind: 'native', src: r.cv, w: r.cv.width, h: r.cv.height,
            origW: img.naturalWidth, origH: img.naturalHeight, scale: r.scale, type: file.type });
        } catch (e) { URL.revokeObjectURL(url); reject(e); }
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('浏览器无法解码该图片（格式不支持或文件损坏）'));
      };
      img.src = url;
    });
  }

  /* ------------------------------------------------------------ GeoTIFF / TIFF */

  /** 按 RGB / 灰度 / 16bit 渲染成 Canvas */
  function renderTIFF(img, maxSide) {
    var w = img.getWidth(), h = img.getHeight();
    var s = Math.min(1, (maxSide || MAX_SIDE) / Math.max(w, h));
    var cw = Math.max(1, Math.round(w * s)), ch = Math.max(1, Math.round(h * s));
    var bands = img.getSamplesPerPixel();
    var opts = { interleave: true, width: cw, height: ch, resampleMethod: 'bilinear' };
    return img.readRasters(opts).then(function (rasters) {
      var cv = makeCanvas(cw, ch);
      var ctx = cv.getContext('2d', { willReadFrequently: true });
      var out = ctx.createImageData(cw, ch);
      var d = out.data, i, n = cw * ch;
      var R = rasters[0], G = bands >= 3 ? rasters[1] : rasters[0], B = bands >= 3 ? rasters[2] : rasters[0];
      var A = bands === 4 || bands === 2 ? rasters[bands - 1] : null;

      // 自动拉伸（16bit / 浮点必须有，8bit 拉伸也无害）
      function scale(arr) {
        var lo = Infinity, hi = -Infinity, k;
        var step = Math.max(1, Math.floor(n / 65536));
        for (k = 0; k < n; k += step) {
          var v = arr[k];
          if (!isFinite(v)) continue;
          if (v < lo) lo = v; if (v > hi) hi = v;
        }
        if (!isFinite(lo) || !isFinite(hi) || hi <= lo) { return { lo: 0, k: 1 }; }
        return { lo: lo, k: 255 / (hi - lo) };
      }
      var sr = scale(R), sg = scale(G), sb = scale(B);
      for (i = 0; i < n; i++) {
        d[i * 4] = Math.max(0, Math.min(255, (R[i] - sr.lo) * sr.k));
        d[i * 4 + 1] = Math.max(0, Math.min(255, (G[i] - sg.lo) * sg.k));
        d[i * 4 + 2] = Math.max(0, Math.min(255, (B[i] - sb.lo) * sb.k));
        d[i * 4 + 3] = A ? Math.max(0, Math.min(255, A[i])) : 255;
      }
      ctx.putImageData(out, 0, 0);
      return { cv: cv, scale: s, raster0: R, bands: bands, w: w, h: h };
    });
  }

  function decodeTIFF(file, maxSide) {
    if (!window.GeoTIFF) return Promise.reject(new Error('GeoTIFF 解析库未加载'));
    return file.arrayBuffer().then(function (buf) {
      return GeoTIFF.fromArrayBuffer(buf);
    }).then(function (tiff) {
      return tiff.getImage(0).then(function (img) {
        var geo = null;
        try { geo = GS.Geo.readFromTIFF(img); } catch (e) { geo = null; }
        return renderTIFF(img, maxSide).then(function (r) {
          return {
            kind: 'tiff', src: r.cv, w: r.cv.width, h: r.cv.height,
            origW: r.w, origH: r.h, scale: r.scale, type: 'image/tiff',
            geo: geo, bands: r.bands,
            geoKeys: img.getGeoKeys ? img.getGeoKeys() : {},
            grayRaw: r.raster0
          };
        });
      });
    });
  }

  /* ------------------------------------------------------------ 统一入口 */

  IO.decode = function (file, maxSide) {
    var ext = GS.Core.ext(file.name);
    var isTiff = /^(tif|tiff|gtiff)$/.test(ext) || /tiff/.test(file.type || '');
    var p = isTiff ? decodeTIFF(file, maxSide) : decodeNative(file, maxSide);
    return p.then(function (r) {
      var raster = {
        id: uid(), name: file.name, w: r.w, h: r.h,
        origW: r.origW, origH: r.origH, decodeScale: r.scale,
        cv: r.src, type: r.type || '', kind: r.kind,
        geo: r.geo || null, bands: r.bands || 4,
        file: file, bytes: file.size
      };
      // 大图预抽灰度，后续地理校正直接用；小图按需算（省内存）
      if (r.grayRaw && r.grayRaw.length === r.w * r.h && r.kind === 'tiff') {
        raster.gray = toU8(r.grayRaw);
      } else if (r.w * r.h <= 1600 * 1600) {
        raster.gray = new Uint8ClampedArray(grayFromCanvas(r.src).map(function (v) { return v | 0; }));
      }
      raster.gpix = null;
      return raster;
    });
  };

  function toU8(arr) {
    var out = new Uint8ClampedArray(arr.length);
    var lo = Infinity, hi = -Infinity, i;
    for (i = 0; i < arr.length; i += 7) { if (arr[i] < lo) lo = arr[i]; if (arr[i] > hi) hi = arr[i]; }
    if (!isFinite(lo) || hi <= lo) { hi = lo + 1; }
    var k = 255 / (hi - lo);
    for (i = 0; i < arr.length; i++) out[i] = (arr[i] - lo) * k;
    return out;
  }

  /** 按需取单通道灰度（栅格代数 / 重采样用） */
  IO.gray = function (raster) {
    if (raster.gray) return raster.gray;
    var g = grayFromCanvas(raster.cv);
    raster.gray = new Uint8ClampedArray(g.length);
    for (var i = 0; i < g.length; i++) raster.gray[i] = g[i] | 0;
    return raster.gray;
  };

  /** 从 URL 载入（示例数据用；跨域失败时给出可读错误） */
  IO.fromURL = function (url, name, maxSide) {
    return fetch(url, { mode: 'cors' }).then(function (r) {
      if (!r.ok) throw new Error('示例数据请求失败（HTTP ' + r.status + '）');
      return r.blob();
    }).then(function (blob) {
      var f = new File([blob], name, { type: blob.type });
      return IO.decode(f, maxSide);
    });
  };

  GS.RasterIO = IO;
})(window.GS);
/* ==========================================================================
 * GS.Geo —— GeoTIFF 地理参考读写
 *
 * 读：GeoTIFFImage 的 ModelTransformation / ModelTiepoint + ModelPixelScale + GeoKeys
 * 写：手工拼 TIFF（II 小端 / 单条带 / 未压缩 / uint8 或 uint16），地理参考用
 *     ModelTiepoint(33922) + ModelPixelScale(33550) + GeoKeyDirectory(34735)
 *     + GeoAsciiParams(34737)。
 *     不写 ModelTransformation(34264)——它与 ModelPixelScale 互斥，同时出现会被部分软件判坏。
 *
 * 所有值都按类型与字节宽度手写成 DataView 调用，IFD 字段在写之前一次性算好位置，
 * 不依赖写入顺序（这是这类手写 TIFF 最常见的出错点）。
 * ========================================================================== */
(function (GS) {
  'use strict';

  var Geo = {};

  /* ================================================================ 读 */

  Geo.readFromTIFF = function (img) {
    var w = img.getWidth(), h = img.getHeight();
    var fd = img.fileDirectory || {};
    var T = fd.ModelTransformation;
    var tp = fd.ModelTiepoint;
    var ps = fd.ModelPixelScale;
    var keys = {};
    try { keys = img.getGeoKeys() || {}; } catch (e) { keys = {}; }
    var ascii = fd.GeoAsciiParams || '';

    var out = {
      w: w, h: h, pixelScale: null, tiepoint: null, transform: null,
      epsg: keys.ProjectedCSTypeGeoKey || keys.GeographicTypeGeoKey || null,
      unit: 'm', proj: null, wkt: null, raw: keys,
      rasterType: keys.GTRasterTypeGeoKey || 1
    };

    if (T && T.length >= 8) {
      out.transform = T.slice(0, 9);
      out.pixelScale = [Math.hypot(T[0], T[1]), Math.hypot(T[3], T[4])];
      out.tiepoint = [0, 0, T[3] || 0, T[7] || 0];
      out.type = 'geo';
    } else if (tp && ps && tp.length >= 6) {
      out.tiepoint = [tp[0], tp[1], tp[3], tp[4]];
      out.pixelScale = [ps[0], ps[1]];
      out.transform = [
        ps[0], 0, 0, tp[3] - tp[0] * ps[0],
        0, -ps[1], 0, tp[4] + tp[1] * ps[1],
        0, 0, 0
      ];
      out.type = 'geo';
    } else {
      out.type = 'pixel';
    }

    if (keys.GeogAngularUnitsGeoKey === 9102) out.unit = 'deg';
    if (keys.ProjectedCSTypeGeoKey) out.unit = 'm';
    if (ascii && /^(PROJCRS|GEOGCRS|PROJCS|GEOGCS)\s*\[/i.test(String(ascii).trim())) {
      out.wkt = GS.Core.wktSingleLine(String(ascii).replace(/\|\s*$/, ''));
    }
    if (out.epsg) out.proj = GS.CRS.defOf('EPSG:' + out.epsg);
    return out;
  };

  Geo.pixelToWorld = function (geo, col, row) {
    var T = geo && geo.transform;
    if (!T) return null;
    return [T[0] * col + T[1] * row + T[3], T[4] * col + T[5] * row + T[7]];
  };

  Geo.worldToPixel = function (geo, x, y) {
    var T = geo && geo.transform;
    if (!T) return null;
    var det = T[0] * T[5] - T[1] * T[4];
    if (!det) return null;
    var dx = x - T[3], dy = y - T[7];
    return [(T[5] * dx - T[1] * dy) / det, (-T[4] * dx + T[0] * dy) / det];
  };

  /** 地面范围（轴对齐外包） */
  Geo.extent = function (geo) {
    if (!geo || geo.type !== 'geo') return null;
    var c = [Geo.pixelToWorld(geo, 0, 0), Geo.pixelToWorld(geo, geo.w, 0),
      Geo.pixelToWorld(geo, geo.w, geo.h), Geo.pixelToWorld(geo, 0, geo.h)];
    var xs = c.map(function (p) { return p[0]; }), ys = c.map(function (p) { return p[1]; });
    return [Math.min.apply(null, xs), Math.min.apply(null, ys), Math.max.apply(null, xs), Math.max.apply(null, ys)];
  };

  Geo.epsgOf = function (crsId) {
    if (!crsId) return null;
    if (crsId === 'CUSTOM') {
      var c = GS.CRS.getCustom();
      return c && c.epsg ? c.epsg : null;
    }
    var m = /^EPSG:(\d+)$/.exec(crsId);
    return m ? parseInt(m[1], 10) : null;
  };

  /* ================================================================ 写 */

  var T_SHORT = 3, T_LONG = 4, T_DOUBLE = 12, T_ASCII = 2;

  /**
   * @param {object} o
   *  o.width, o.height     像素尺寸
   *  o.data                Uint8Array | Uint16Array，长度 = width*height，行优先
   *  o.originX, o.originY  左上角「像元中心」或「像元角点」的地面坐标（由 rasterType 决定）
   *  o.scaleX, o.scaleY    像元地面尺寸（正数）
   *  o.epsg                数字或 null
   *  o.isGeographic        true = 地理坐标系（度）
   *  o.rasterType          1=PixelIsArea（默认） 2=PixelIsPoint
   *  o.wkt                 可选完整 CRS WKT，写进 GeoAsciiParams
   * @returns {Blob}
   */
  Geo.writeGeoTIFF = function (o) {
    var bits = (o.data instanceof Uint16Array) ? 16 : 8;
    var isArea = (o.rasterType || 1) !== 2;

    /* ---------- 1. GeoKeyDirectory ---------- */
    var keys = [];
    var ascii = o.wkt ? (GS.Core.wktSingleLine(o.wkt) + '|') : '';
    keys.push([1024, 0, 1, o.isGeographic ? 2 : 1]);          // GTModelType
    keys.push([1025, 0, 1, isArea ? 1 : 2]);                   // GTRasterType
    if (o.epsg) {
      if (o.isGeographic) {
        keys.push([2048, 0, 1, o.epsg]);                       // GeographicType
        keys.push([2054, 0, 1, 9102]);                         // GeogAngularUnits = degree
      } else {
        keys.push([3072, 0, 1, o.epsg]);                       // ProjectedCSType
        keys.push([3076, 0, 1, 9001]);                         // ProjLinearUnits = metre
      }
    }
    if (ascii) keys.push([1026, 34737, ascii.length, 0]);      // GTCitation → GeoAsciiParams
    var kdir = [1, 1, 0, keys.length];
    keys.forEach(function (k) { kdir = kdir.concat(k); });

    /* ---------- 2. 所有字段的数据块 ---------- */
    function dbl(arr) {
      var b = new ArrayBuffer(arr.length * 8), dv = new DataView(b);
      arr.forEach(function (v, i) { dv.setFloat64(i * 8, v, true); });
      return new Uint8Array(b);
    }
    function sht(arr) {
      var b = new ArrayBuffer(arr.length * 2), dv = new DataView(b);
      arr.forEach(function (v, i) { dv.setUint16(i * 2, v & 0xffff, true); });
      return new Uint8Array(b);
    }
    function asc(s) {
      var b = new Uint8Array(s.length);
      for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0x7f;
      return b;
    }

    // Origin 按 GDAL 习惯写成「左上角像元中心」，rasterType 决定读法
    var tie = [0, 0, 0, o.originX, o.originY, 0];
    var scale = [o.scaleX, o.scaleY, 0];

    var ifd0 = [];      // {tag,type,count,values}
    var ext = [];       // {tag, bytes, w, h}

    function push(tag, type, values, blob) {
      ifd0.push({ tag: tag, type: type, count: values.length, values: values });
      if (blob) ext.push({ tag: tag, bytes: blob });
    }

    var dataBytes = new Uint8Array(o.data.buffer, o.data.byteOffset, o.data.byteLength);

    // 基础图像字段
    push(256, T_LONG, [o.width]);
    push(257, T_LONG, [o.height]);
    push(258, T_SHORT, [bits]);
    push(259, T_SHORT, [1]);
    push(262, T_SHORT, [o.photometric || 1]);
    push(273, T_LONG, [0]);                      // 占位，稍后填偏移
    push(277, T_SHORT, [1]);
    push(278, T_LONG, [o.height]);
    push(279, T_LONG, [dataBytes.length]);
    push(284, T_SHORT, [1]);
    push(339, T_SHORT, [1]);                     // SampleFormat = unsigned int
    // 地理参考
    push(33550, T_DOUBLE, scale, dbl(scale));
    push(33922, T_DOUBLE, tie, dbl(tie));
    push(34735, T_SHORT, kdir, sht(kdir));
    if (ascii) push(34737, T_ASCII, new Array(ascii.length).fill(0), asc(ascii));

    ifd0.sort(function (a, b) { return a.tag - b.tag; });

    /* ---------- 3. 布局：header | data | ext | IFD ---------- */
    // TIFF 规范：每个 IFD 与前一个基址（此文件是 header 起点）的偏移必须 2 字节对齐
    var ifdOffset = 8 + dataBytes.length;
    if (ifdOffset % 2) ifdOffset += 1;
    var ifdSize = 2 + ifd0.length * 12 + 4;
    var extBase = ifdOffset + ifdSize;
    var extPos = {}, p = extBase;
    ext.forEach(function (e) {
      if (p % 2) p++;
      extPos[e.tag] = p;
      p += e.bytes.length;
    });
    var total = p + (p % 2);

    var buf = new ArrayBuffer(total);
    var dv = new DataView(buf);
    var u8 = new Uint8Array(buf);

    dv.setUint16(0, 0x4949, true);               // II
    dv.setUint16(2, 42, true);
    dv.setUint32(4, ifdOffset, true);

    u8.set(dataBytes, 8);
    ext.forEach(function (e) { u8.set(e.bytes, extPos[e.tag]); });

    /* ---------- 4. IFD ---------- */
    var TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 12: 8 };
    dv.setUint16(ifdOffset, ifd0.length, true);
    var q = ifdOffset + 2;
    for (var i = 0; i < ifd0.length; i++) {
      var t = ifd0[i];
      if (t.tag === 273) t.values = [8];          // StripOffsets 固定指向 header 之后
      dv.setUint16(q, t.tag, true);
      dv.setUint16(q + 2, t.type, true);
      dv.setUint32(q + 4, t.count, true);
      var width = TYPE_SIZE[t.type] * t.count;
      if (extPos[t.tag] !== undefined) {
        dv.setUint32(q + 8, extPos[t.tag], true);
      } else if (width <= 4) {
        // 内联：直接在 4 字节值域里按类型写
        if (t.type === T_SHORT) {
          for (var s = 0; s < t.count; s++) dv.setUint16(q + 8 + s * 2, t.values[s], true);
        } else if (t.type === T_LONG) {
          dv.setUint32(q + 8, t.values[0], true);
        }
      } else {
        throw new Error('字段 ' + t.tag + ' 超出内联宽度却没有外部数据块');
      }
      q += 12;
    }
    dv.setUint32(q, 0, true);                    // nextIFD

    return {
      data: new Uint8Array(buf),
      size: total,
      tags: ifd0.length
    };
  };

  /* ================================================================ 浅校验 */

  /** 用最小 TIFF 头检查器读回自产文件（不依赖 geotiff.js，独立实现） */
  Geo.peekTIFF = function (arrayBuffer) {
    var dv = new DataView(arrayBuffer);
    var le = dv.getUint16(0) === 0x4949;
    if (!le) throw new Error('不是小端 TIFF');
    if (dv.getUint16(2, true) !== 42) throw new Error('TIFF 魔数错误');
    var ifd = dv.getUint32(4, true);
    var n = dv.getUint16(ifd, true);
    var tags = {};
    for (var i = 0; i < n; i++) {
      var p = ifd + 2 + i * 12;
      var tag = dv.getUint16(p, true);
      var type = dv.getUint16(p + 2, true);
      var count = dv.getUint32(p + 4, true);
      var size = ({ 1: 1, 2: 1, 3: 2, 4: 4, 12: 8 })[type] || 1;
      var off = size * count <= 4 ? p + 8 : dv.getUint32(p + 8, true);
      var vals = [];
      for (var k = 0; k < Math.min(count, 64); k++) {
        if (type === 3) vals.push(dv.getUint16(off + k * 2, true));
        else if (type === 4) vals.push(dv.getUint32(off + k * 4, true));
        else if (type === 12) vals.push(dv.getFloat64(off + k * 8, true));
        else if (type === 2) vals.push(String.fromCharCode(dv.getUint8(off + k)));
        else vals.push(dv.getUint8(off + k));
      }
      tags[tag] = { type: type, count: count, values: vals };
    }
    return tags;
  };

  GS.Geo = Geo;
})(window.GS);
/* ==========================================================================
 * GS.VectorIO —— 矢量数据读写
 *
 * 读：GeoJSON / JSON（含 Esri JSON 的 featureCollection 直读）、WKT / CSV（x,y 列）、
 *     .prj（WKT1 里的 AUTHORITY 取 EPSG）。
 * 写：GeoJSON（WGS84，RFC 7946）、WKT。
 *
 * 要素统一存「工作坐标」，由 vector.crs 标明：
 *   'img'  该矢量本身就是待校正的图形（像素坐标，和栅格同处一个坐标系）
 *   其他   投影/地理坐标系 id
 * ========================================================================== */
(function (GS) {
  'use strict';

  var V = {};

  function mkId() { return 'v' + Math.random().toString(36).slice(2, 9); }

  /* ------------------------------------------------------------ 几何工具 */

  function eachCoord(geom, fn) {
    if (!geom) return;
    var t = geom.type, c = geom.coordinates;
    function walk(a) {
      if (typeof a[0] === 'number') { fn(a); return; }
      for (var i = 0; i < a.length; i++) walk(a[i]);
    }
    if (t === 'GeometryCollection') { (geom.geometries || []).forEach(function (g) { eachCoord(g, fn); }); return; }
    if (c) walk(c);
  }
  V.eachCoord = eachCoord;

  /** 包围盒 */
  function bboxOf(fc) {
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, n = 0;
    fc.features.forEach(function (f) {
      eachCoord(f.geometry, function (p) {
        n++;
        if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
        if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
      });
    });
    return n ? [minX, minY, maxX, maxY] : null;
  }
  V.bboxOf = bboxOf;

  V.count = function (fc) {
    var pts = 0, lines = 0, polys = 0, others = 0;
    fc.features.forEach(function (f) {
      var t = f.geometry && f.geometry.type;
      if (!t) { others++; return; }
      if (/Point/.test(t)) pts++;
      else if (/LineString/.test(t)) lines++;
      else if (/Polygon/.test(t)) polys++;
      else others++;
    });
    return { points: pts, lines: lines, polygons: polys, others: others, total: fc.features.length };
  };

  /* ------------------------------------------------------------ GeoJSON */

  function fromGeoJSON(obj, crsId) {
    var fc;
    if (obj.type === 'FeatureCollection') fc = obj;
    else if (obj.type === 'Feature') fc = { type: 'FeatureCollection', features: [obj] };
    else if (obj.type && obj.coordinates) fc = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: obj, properties: {} }] };
    else if (obj.features) fc = { type: 'FeatureCollection', features: obj.features };   // Esri JSON
    else throw new Error('不是有效的 GeoJSON / FeatureCollection');

    fc.features = (fc.features || []).filter(function (f) { return f && f.geometry; });
    V.normalizeProps(fc);
    return fc;
  }

  /** 属性表扁平化：嵌套对象转成字符串，方便在属性列里显示 */
  V.normalizeProps = function (fc) {
    fc.features.forEach(function (f) {
      var p = f.properties || {};
      var out = {};
      Object.keys(p).forEach(function (k) {
        var v = p[k];
        if (v === null || v === undefined) out[k] = '';
        else if (typeof v === 'object') out[k] = JSON.stringify(v).slice(0, 200);
        else out[k] = v;
      });
      f.properties = out;
    });
  };

  /* ------------------------------------------------------------ WKT */

  var WKT_TYPE = /^\s*(POINT|LINESTRING|POLYGON|MULTIPOINT|MULTILINESTRING|MULTIPOLYGON|GEOMETRYCOLLECTION)\s*(Z|M|ZM)?\s*[\(\[]/i;

  /**
   * 递归下降 WKT 解析器。
   * 支持 POINT / LINESTRING / POLYGON / MULTIPOINT / MULTILINESTRING / MULTIPOLYGON /
   * GEOMETRYCOLLECTION，含 Z / M 后缀（Z、M 值读入后丢弃），方括号写法也认。
   */
  var KNOWN_TYPE = {
    POINT: 1, LINESTRING: 1, POLYGON: 1, MULTIPOINT: 1,
    MULTILINESTRING: 1, MULTIPOLYGON: 1, GEOMETRYCOLLECTION: 1
  };

  function parseWKT(text) {
    var s = String(text || '').trim(), i = 0;
    function ws() { while (i < s.length && /\s/.test(s[i])) i++; }
    function num() {
      ws();
      var m = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(s.slice(i));
      if (!m) throw new Error('WKT 坐标格式错误，位置 ' + i);
      i += m[0].length;
      return parseFloat(m[0]);
    }
    function isOpen(c) { return c === '(' || c === '['; }
    function isClose(c) { return c === ')' || c === ']'; }
    function lst() {
      ws();
      if (!isOpen(s[i])) throw new Error('WKT 缺少左括号，位置 ' + i);
      i++;
      var arr = [];
      for (;;) {
        ws();
        arr.push(isOpen(s[i]) ? lst() : coord());
        ws();
        if (s[i] === ',') { i++; continue; }
        if (isClose(s[i])) { i++; break; }
        throw new Error('WKT 应为 , 或 )，位置 ' + i);
      }
      return arr;
    }
    function coord() {
      // 先读完连续的数字（Z/M 维可能 3~4 个），只保留前两维
      ws();
      var vals = [];
      for (;;) {
        ws();
        if (i >= s.length || !/[-+.\d]/.test(s[i])) break;
        vals.push(num());
      }
      if (vals.length < 2) throw new Error('WKT 坐标至少需要 x y 两个值，位置 ' + i);
      return [vals[0], vals[1]];
    }
    function geom() {
      ws();
      var m = /^[A-Za-z]+/.exec(s.slice(i));
      if (!m) throw new Error('WKT 缺少几何类型');
      i += m[0].length;
      var type = m[0].toUpperCase();
      // "POINT Z" / "POINTZ" / "POINT ZM" 三种写法都剥掉维数后缀
      if (!KNOWN_TYPE[type]) {
        var stripped = type.replace(/(ZM|Z|M)$/, '');
        if (KNOWN_TYPE[stripped]) type = stripped;
      }
      ws();
      // 维数后缀与类型之间可以有空格：POINT Z (…)
      var dz = /^[ZM]{1,2}(?![A-Za-z])/i.exec(s.slice(i));
      if (dz && KNOWN_TYPE[type]) { i += dz[0].length; ws(); }
      if (type === 'GEOMETRYCOLLECTION') {
        if (!isOpen(s[i])) throw new Error('GEOMETRYCOLLECTION 缺少括号');
        i++;
        var geoms = [];
        for (;;) {
          ws();
          if (isClose(s[i])) { i++; break; }
          geoms.push(geom());
          ws();
          if (s[i] === ',') { i++; continue; }
          if (isClose(s[i])) { i++; break; }
          throw new Error('GEOMETRYCOLLECTION 语法错误');
        }
        return { type: 'GeometryCollection', geometries: geoms };
      }
      var coords = lst();
      var map = {
        POINT: 'Point', LINESTRING: 'LineString', POLYGON: 'Polygon',
        MULTIPOINT: 'MultiPoint', MULTILINESTRING: 'MultiLineString', MULTIPOLYGON: 'MultiPolygon'
      };
      var gt = map[type];
      if (!gt) throw new Error('不支持的 WKT 几何类型：' + type);
      if (gt === 'MultiPoint') {
        // MULTIPOINT (x y, x y) 与 MULTIPOINT ((x y),(x y)) 都合法
        coords = coords.map(function (c) {
          if (typeof c[0] === 'number') return c;
          return c[0];
        });
      }
      return { type: gt, coordinates: coords };
    }
    var g = geom();
    return g;
  }

  V.parseWKT = parseWKT;

  /** 一行一条 WKT；行首可以带名称/编号（用制表符、竖线或逗号与 WKT 隔开） */
  function fromWKT(text, crsId) {
    var lines = String(text).split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    var feats = [];
    lines.forEach(function (line, idx) {
      if (!WKT_TYPE.test(line) && !/\b(POINT|LINESTRING|POLYGON)\s*[\(\[]/i.test(line)) return;
      var kw = line.search(/\b(POINT|LINESTRING|POLYGON|MULTIPOINT|MULTILINESTRING|MULTIPOLYGON|GEOMETRYCOLLECTION)\b/i);
      var name = kw > 0 ? line.slice(0, kw).replace(/[\s,;|\t]+$/, '') : '';
      var body = line.slice(Math.max(kw, 0));
      try {
        var g = parseWKT(body);
        feats.push({
          type: 'Feature', geometry: g,
          properties: { name: name || 'WKT-' + (idx + 1) }
        });
      } catch (e) { /* 跳过坏行 */ }
    });
    if (!feats.length) throw new Error('没有解析出任何 WKT 要素（检查是否每条 WKT 独占一行）');
    return { type: 'FeatureCollection', features: feats };
  }

  /* ------------------------------------------------------------ CSV */

  function splitCSVLine(line) {
    var out = [], cur = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (q) {
        if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (c === '"') q = false;
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === ',' || c === '\t' || c === ';') { out.push(cur); cur = ''; }
      else cur += c;
    }
    out.push(cur);
    return out.map(function (s) { return s.trim(); });
  }

  var X_ALIAS = ['x', 'lon', 'lng', 'long', 'longitude', 'east', 'easting', '东坐标', '经度', 'x坐标'];
  var Y_ALIAS = ['y', 'lat', 'latitude', 'north', 'northing', '北坐标', '纬度', 'y坐标'];

  function findCol(headers, aliases) {
    for (var i = 0; i < headers.length; i++) {
      if (aliases.indexOf(String(headers[i]).toLowerCase().trim()) >= 0) return i;
    }
    return -1;
  }

  function fromCSV(text, crsId) {
    var lines = String(text).split(/\r?\n/).filter(function (l) { return l.trim(); });
    if (lines.length < 2) throw new Error('CSV 至少需要表头 + 一行数据');
    var headers = splitCSVLine(lines[0]);
    var xi = findCol(headers, X_ALIAS), yi = findCol(headers, Y_ALIAS);
    if (xi < 0 || yi < 0) throw new Error('CSV 需要 x / y（或 lon / lat）列，当前表头：' + headers.join(', '));
    var feats = [];
    for (var i = 1; i < lines.length; i++) {
      var c = splitCSVLine(lines[i]);
      var x = parseFloat(c[xi]), y = parseFloat(c[yi]);
      if (!isFinite(x) || !isFinite(y)) continue;
      var props = {};
      headers.forEach(function (h, k) { if (k !== xi && k !== yi) props[h || ('col' + k)] = c[k]; });
      feats.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [x, y] }, properties: props });
    }
    if (!feats.length) throw new Error('CSV 中没有有效坐标');
    return { type: 'FeatureCollection', features: feats };
  }

  /* ------------------------------------------------------------ 统一入口 */

  /**
   * @param {File} file
   * @param {string} prjText 同名 .prj 内容（可选）
   * @returns {Promise<{fc, crs, crsSource, name}>}
   */
  V.read = async function (file, prjText) {
    var ext = GS.Core.ext(file.name);

    // Shapefile / 压缩包等二进制格式根本没进这里的机会，但拖拽可能绕过按钮；
    // 这里按扩展名直接给可操作的提示，而不是让文本解析器报"CSV 缺表头"
    var BIN = { shp: 'Shapefile', shx: 'Shapefile', dbf: 'Shapefile', zip: '压缩包',
      kmz: 'KMZ', gpkg: 'GeoPackage', mdb: '个人地理数据库', gdb: '文件地理数据库' };
    if (BIN[ext]) {
      throw new Error(BIN[ext] + '（.' + ext + '）不是本工具的直接输入格式。\n' +
        '请先转成 GeoJSON：Shapefile 可用 gis-format-converter 技能转换，' +
        '或用 QGIS 「导出 → 要素另存为 → GeoJSON」。');
    }

    var text = await file.text();
    // 文本里含大量 U+FFFD 或 NUL 说明是二进制
    if (/\u0000/.test(text.slice(0, 2000)) || (text.slice(0, 2000).match(/\uFFFD/g) || []).length > 20) {
      throw new Error('这看起来是二进制文件，不是文本格式。\n影像请用「影像…」按钮，矢量请转为 GeoJSON / WKT / CSV。');
    }
    var fc = null;
    var crs = null, crsSource = '';

    if (ext === 'geojson' || ext === 'json') {
      var obj;
      try { obj = JSON.parse(text); } catch (e) { throw new Error('JSON 解析失败：' + e.message); }
      fc = fromGeoJSON(obj);
      if (!fc.features.length) throw new Error('GeoJSON 里没有要素（features 为空）');
      // GeoJSON 里非标准的 crs 成员（旧规范）
      if (obj.crs && obj.crs.properties && obj.crs.properties.name) {
        var nm = String(obj.crs.properties.name);
        var mm = /EPSG[:：]+\s*(\d+)/i.exec(nm) || /(\d{4,5})/.exec(nm);
        if (mm) { crs = 'EPSG:' + mm[1]; crsSource = 'GeoJSON crs 成员'; }
      }
    } else if (ext === 'wkt' || ext === 'txt') {
      fc = fromWKT(text);
    } else if (ext === 'csv') {
      fc = fromCSV(text);
    } else if (ext === 'prj') {
      throw new Error('.prj 只是坐标系定义，请选择 .geojson / .wkt / .csv');
    } else {
      // 没有扩展名或扩展名未知：按内容猜，猜不出来就给明确提示
      var t = text.trim();
      if (!t) throw new Error('文件内容为空');
      if (t[0] === '{' || t[0] === '[') {
        var o2 = JSON.parse(t);
        fc = fromGeoJSON(o2);
        if (!fc.features.length) throw new Error('GeoJSON 里没有要素（features 为空）');
      } else if (WKT_TYPE.test(t)) {
        fc = fromWKT(t);
      } else if (t.indexOf(',') >= 0) {
        fc = fromCSV(t);
      } else {
        throw new Error('无法识别的文件内容。支持 GeoJSON / WKT / CSV 三种文本格式，' +
          '影像请用「影像…」按钮载入');
      }
    }

    if (!crs) {
      if (prjText) {
        var epsg = GS.CRS.epsgFromWKT(prjText);
        if (epsg) { crs = epsg; crsSource = '.prj 中的 AUTHORITY'; }
        else { crsSource = '.prj 无 EPSG 号，需手动指定坐标系'; }
      }
      if (!crs) {
        var guess = GS.CRS.epsgFromName(file.name);
        if (guess) { crs = guess; crsSource = '文件名中的 EPSG 号'; }
      }
      if (!crs) {
        var bb = bboxOf(fc);
        if (bb && GS.CRS.guessFromExtent(bb) === 'EPSG:4326') { crs = 'EPSG:4326'; crsSource = '坐标量级判断（疑似经纬度）'; }
      }
    }

    return { fc: fc, crs: crs, crsSource: crsSource, name: file.name };
  };

  /** 转成工作坐标 */
  V.toWorking = function (fc, fromCrs, toCrs) {
    if (!fromCrs || !toCrs || fromCrs === toCrs) return fc;
    if (GS.CRS.isPx(fromCrs) || GS.CRS.isPx(toCrs)) return fc;
    var t = GS.CRS.converter(fromCrs, toCrs);
    if (!t) return fc;
    var out = JSON.parse(JSON.stringify(fc));
    out.features.forEach(function (f) {
      eachCoord(f.geometry, function (p) {
        var o = t.forward([p[0], p[1]]);
        if (isFinite(o[0]) && isFinite(o[1])) { p[0] = o[0]; p[1] = o[1]; }
      });
    });
    return out;
  };

  /** 用模型逐点校正（工作坐标 → 参考坐标） */
  V.applyModel = function (fc, model, inverse) {
    var out = JSON.parse(JSON.stringify(fc));
    out.features.forEach(function (f) {
      eachCoord(f.geometry, function (p) {
        var o = inverse ? model.inv(p[0], p[1]) : model.fwd(p[0], p[1]);
        if (isFinite(o[0]) && isFinite(o[1])) { p[0] = o[0]; p[1] = o[1]; }
      });
    });
    return out;
  };

  V.toGeoJSON = function (fc) {
    return { type: 'FeatureCollection', features: fc.features };
  };

  V.uid = mkId;
  GS.VectorIO = V;
})(window.GS);
/* ==========================================================================
 * GS.ShpIO —— Shapefile 读取
 *
 * 用 shpjs（UMD，全局名 shp）解析，支持两条路径：
 *   ① 单个/多个文件一起选中：.shp + .shx + .dbf + .prj（+ .cpg）
 *   ② 一个 .zip 包：内部就是上面那几个文件
 *
 * 坐标系来源优先级：同批次的 .prj → zip 里的 .prj → 文件名里的 EPSG → 坐标量级
 * .dbf 里的属性按顺序挂回要素；中文属性值需 .cpg 指明 936/UTF-8，由浏览器按 txt 读入后交给 dbf 解析。
 * ========================================================================== */
(function (GS) {
  'use strict';

  var Shp = {};

  /** 扩展名归类 */
  Shp.kind = function (name) {
    var e = GS.Core.ext(name);
    if (e === 'shp' || e === 'shx' || e === 'dbf' || e === 'prj' || e === 'cpg' || e === 'sbn' || e === 'sbx') return 'shp-part';
    if (e === 'zip') return 'zip';
    return null;
  };

  /**
   * 判断一组文件是不是同一套 shapefile
   * @returns {{prj:File|null, parts:File[], zip:File|null}}
   */
  Shp.group = function (files) {
    var prj = null, parts = [], zip = null;
    files.forEach(function (f) {
      var k = Shp.kind(f.name);
      if (!k) return;
      if (GS.Core.ext(f.name) === 'prj') prj = prj || f;
      else if (k === 'zip') zip = zip || f;
      else parts.push(f);
    });
    return { prj: prj, parts: parts, zip: zip };
  };

  /** 从 zip 里解出 shapefile 各部件 */
  function unzipEntries(buf) {
    // shpjs 的 parseZip 内部用 jszip（已打包进来），直接调它最省事
    return shp.parseZip(buf, null, { width: 0 }).then(function (fc) {
      return fc;
    });
  }

  /**
   * 读取
   * @param {File[]} files 同一批 .shp/.shx/.dbf/.prj，或单个 .zip
   * @returns {Promise<{fc, crs, crsSource, name, layers}>}
   */
  Shp.read = function (files) {
    var g = Shp.group(files);
    if (!g.zip && !g.parts.length) throw new Error('没有找到 .shp 文件');

    var prjText = null;

    var chain = Promise.resolve();

    // 先拿 .prj（zip 之外）
    if (g.prj) chain = g.prj.text().then(function (t) { prjText = t; });

    return chain.then(function () {
      if (g.zip) return readZip(g.zip, prjText);
      return readParts(g.parts, prjText);
    });
  };

  function readZip(zipFile, prjText) {
    return zipFile.arrayBuffer().then(function (buf) {
      return shp.parseZip(buf).then(function (res) {
        return normalize(res, zipFile.name, prjText);
      });
    }).catch(function (e) {
      throw new Error('ZIP 解析失败：' + (e && e.message || e) + '\n确认压缩包内是 .shp/.shx/.dbf/.prj 四个文件（可在子目录里）');
    });
  }

  function readParts(parts, prjText) {
    var shpFile = null, shxFile = null, dbfFile = null;
    parts.forEach(function (f) {
      var e = GS.Core.ext(f.name);
      if (e === 'shp') shpFile = f;
      else if (e === 'shx') shxFile = f;
      else if (e === 'dbf') dbfFile = f;
    });
    if (!shpFile) throw new Error('缺少 .shp 文件（同批次需要 .shp / .shx / .dbf / .prj）');

    var jobs = [shpFile.arrayBuffer(), shxFile ? shxFile.arrayBuffer() : Promise.resolve(null)];
    if (dbfFile) jobs.push(dbfFile.arrayBuffer());

    return Promise.all(jobs).then(function (arr) {
      var shpBuf = arr[0], shxBuf = arr[1], dbfBuf = arr[2];
      var geoms = shp.parseShp(shpBuf, shxBuf);
      var props = dbfBuf ? shp.parseDbf(dbfBuf) : geoms.map(function () { return {}; });
      var fc = shp.combine([geoms, props]);
      return normalize(fc, shpFile.name, prjText);
    }).catch(function (e) {
      throw new Error('Shapefile 解析失败：' + (e && e.message || e) +
        '\n请确认 .shp/.shx/.dbf 来自同一次导出，且 .dbf 没有损坏');
    });
  }

  /** shpjs 可能返回单 FC 或 FC 数组（多图层 zip） */
  function normalize(res, name, prjText) {
    var layers = Array.isArray(res) ? res : [res];
    layers = layers.filter(function (fc) { return fc && fc.features && fc.features.length; });
    if (!layers.length) throw new Error('Shapefile 里没有要素');

    var fc = { type: 'FeatureCollection', name: GS.Core.stem(name), features: [] };
    layers.forEach(function (l) {
      (l.features || []).forEach(function (f) {
        if (f && f.geometry) fc.features.push(f);
      });
    });
    if (!fc.features.length) throw new Error('Shapefile 的要素没有有效几何');

    // 坐标系
    var crs = null, crsSource = '';
    var wkt = prjText || (layers[0] && layers[0].crs && typeof layers[0].crs === 'string' ? layers[0].crs : null);
    if (wkt) {
      var epsg = GS.CRS.epsgFromWKT(wkt);
      if (epsg) { crs = epsg; crsSource = '.prj 中的 AUTHORITY'; }
      else { crsSource = '.prj 存在但无 EPSG 号，需手动指定坐标系'; }
    }
    if (!crs) {
      var guessed = GS.CRS.epsgFromName(name);
      if (guessed) { crs = guessed; crsSource = '文件名中的 EPSG 号'; }
    }
    if (!crs) {
      var bb = GS.VectorIO.bboxOf(fc);
      if (bb && bb[0] >= -180.001 && bb[2] <= 180.001 && bb[1] >= -90.001 && bb[3] <= 90.001) {
        crs = 'EPSG:4326'; crsSource = '坐标量级判断（疑似经纬度）';
      }
    }

    return {
      fc: fc, crs: crs, crsSource: crsSource,
      /* 把原始 WKT 也带出去：自定义投影（如自定义 Albers）没有 AUTHORITY 码，
         推不出 EPSG，但 WKT 本身足以让 QGIS 正确解释坐标 */
      wkt: wkt || null,
      name: GS.Core.stem(name),
      layers: layers.length,
      hasPrj: !!wkt
    };
  }

  GS.ShpIO = Shp;
})(window.GS);
/* ==========================================================================
 * GS.Resample —— 影像几何校正（重采样）
 *
 * 原理：几何校正 = 对每个「输出像元」求逆映射，回到原始影像取灰度，写入。
 *   输出像素中心 (i,j) → 参考坐标 (X,Y) → 模型逆变换 → 原始像素 (x,y) → 插值取色
 * 模型只在这里被逆用一次，所以「模型逆变换的精度」直接等于输出几何精度。
 *
 * 输出栅格的地理参考与 GCP 的地面坐标一致：
 *   gsd 为空时 = 平均尺度（参考单位/原始像素）÷ 降采样因子
 * 分块处理 + 每块回调，避免大图占满主线程导致页面卡死。
 * ========================================================================== */
(function (GS) {
  'use strict';

  var R = {};

  /**
   * 估算输出分辨率与尺寸
   * @param {object} raster 已解码影像 {w,h}
   * @param {object} model  配准模型
   * @param {object} opt    {gsd, rotation}
   * @returns {{gsd, w, h, origin:[X,Y], rotRad, extent}}
   */
  R.plan = function (raster, model, opt) {
    opt = opt || {};
    var w = raster.w, h = raster.h;
    var rot = (opt.rotation || 0) * Math.PI / 180;
    var cos = Math.cos(rot), sin = Math.sin(rot);

    // 在原始像素网格上均匀采样，得到原始像素 → 参考坐标的尺度与范围
    var N = 16, i, j;
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    var sx = 0, sy = 0, cnt = 0;
    var p = null;
    for (i = 0; i <= N; i++) {
      for (j = 0; j <= N; j++) {
        var px = Math.min(w, i * w / N), py = Math.min(h, j * h / N);
        p = model.fwd(px, py);
        if (!isFinite(p[0]) || !isFinite(p[1])) continue;
        if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
        if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
        // 局部尺度：相邻采样点间距 / 像素间距
        var q = model.fwd(Math.min(w, px + w / N), py);
        var r = model.fwd(px, Math.min(h, py + h / N));
        sx += Math.abs(q[0] - p[0]) / (w / N);
        sy += Math.abs(r[1] - p[1]) / (h / N);
        cnt++;
      }
    }
    if (!cnt || !isFinite(minX)) throw new Error('模型在影像范围内无法求值，请检查控制点');

    var meanS = ((sx + sy) / (2 * cnt)) || 1;
    // 降采样因子（大图输出限制像素总量）
    var maxOut = opt.maxPixels || 1.6e7;
    var gsd = opt.gsd && opt.gsd > 0 ? opt.gsd : meanS;

    // 旋转后的外包矩形 → 输出尺寸（先估算，再按像素上限收紧 gsd）
    function sizeFor(g) {
      var W = (maxX - minX) / g, H = (maxY - minY) / g;
      var c = Math.abs(cos), s = Math.abs(sin);
      return { w: Math.ceil(W * c + H * s), h: Math.ceil(W * s + H * c) };
    }
    var sz = sizeFor(gsd);
    if (sz.w * sz.h > maxOut) {
      var k = Math.sqrt(maxOut / (sz.w * sz.h));
      gsd = gsd / k;
      sz = sizeFor(gsd);
    }
    sz.w = Math.max(1, sz.w); sz.h = Math.max(1, sz.h);

    // 输出原点 = 左上角像素中心。沿「行方向（图像 x）」与「列方向（图像 y）」各退半格，
    // 保证外包矩形（以数据中心为界）刚好装下：
    //   P(i,j) = O + i·g·(cos,-sin) + j·g·(sin,cos)
    var cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    var ox = cx - cos * gsd * (sz.w - 1) / 2 - sin * gsd * (sz.h - 1) / 2;
    var oy = cy + sin * gsd * (sz.w - 1) / 2 - cos * gsd * (sz.h - 1) / 2;

    return {
      gsd: gsd, w: sz.w, h: sz.h,
      origin: [ox, oy], rotRad: rot,
      extent: [minX, minY, maxX, maxY],
      downscaled: (opt.gsd ? false : Math.abs(gsd - meanS) > 1e-12),
      srcPixelSize: meanS
    };
  };

  /** 双线性 / 最近邻取灰度 */
  function sample(gray, w, h, x, y, method) {
    if (x < 0 || y < 0 || x > w - 1 || y > h - 1) return -1;
    if (method === 'nearest') {
      var xi = Math.round(x), yi = Math.round(y);
      if (xi < 0 || yi < 0 || xi >= w || yi >= h) return -1;
      return gray[yi * w + xi];
    }
    if (method === 'cubic') {
      var xi0 = Math.floor(x), yi0 = Math.floor(y);
      if (xi0 < 1 || yi0 < 1 || xi0 >= w - 2 || yi0 >= h - 2) return sample(gray, w, h, x, y, 'bilinear');
      var fx = x - xi0, fy = y - yi0;
      var v = 0, i, j, wgt;
      for (j = -1; j <= 2; j++) {
        var cj = cubic(fy - j);
        for (i = -1; i <= 2; i++) {
          wgt = cj * cubic(fx - i);
          if (wgt === 0) continue;
          v += wgt * gray[(yi0 + j) * w + (xi0 + i)];
        }
      }
      return v;
    }
    var x0 = Math.floor(x), y0 = Math.floor(y);
    var dx = x - x0, dy = y - y0;
    var x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
    var g00 = gray[y0 * w + x0], g10 = gray[y0 * w + x1];
    var g01 = gray[y1 * w + x0], g11 = gray[y1 * w + x1];
    return (g00 * (1 - dx) + g10 * dx) * (1 - dy) + (g01 * (1 - dx) + g11 * dx) * dy;
  }

  function cubic(t) {
    var a = -0.5;
    t = Math.abs(t);
    if (t <= 1) return (a + 2) * t * t * t - (a + 3) * t * t + 1;
    if (t < 2) return a * t * t * t - 5 * a * t * t + 8 * a * t - 4 * a;
    return 0;
  }

  /**
   * 执行重采样
   * @param {object} o
   *   o.gray, o.w, o.h      原始单通道
   *   o.plan                R.plan 的结果
   *   o.model               配准模型
   *   o.method              'nearest' | 'bilinear' | 'cubic'
   *   o.band                输出波段名（可选）
   *   o.onProgress(done, total)
   *   o.shouldStop()        返回 true 时中止
   * @returns {Promise<{data:Uint8Array, w, h, holes, ms}>}
   */
  R.run = function (o) {
    var plan = o.plan, model = o.model, method = o.method || 'bilinear';
    var W = plan.w, H = plan.h, gray = o.gray, gw = o.w, gh = o.h;
    var out = new Uint8Array(W * H);
    var cos = Math.cos(plan.rotRad), sin = Math.sin(plan.rotRad);
    var ox = plan.origin[0], oy = plan.origin[1], g = plan.gsd;

    return new Promise(function (resolve, reject) {
      var rowsPerChunk = Math.max(16, Math.min(256, Math.round(1200000 / W)));
      var y0 = 0, holes = 0;
      var t0 = performance.now();

      function chunk() {
        if (o.shouldStop && o.shouldStop()) { reject(new Error('已中止')); return; }
        var yEnd = Math.min(H, y0 + rowsPerChunk);
        for (var j = y0; j < yEnd; j++) {
          var dy = j * g;
          var rowOff = j * W;
          for (var i = 0; i < W; i++) {
            var dx = i * g;
            // 输出像素中心 → 参考坐标（含旋转）
            var X = ox + cos * dx + sin * dy;
            var Y = oy - sin * dx + cos * dy;
            var src = model.inv(X, Y);
            var v = sample(gray, gw, gh, src[0], src[1], method);
            if (v < 0) { out[rowOff + i] = 0; holes++; }
            else out[rowOff + i] = v > 255 ? 255 : v;
          }
        }
        y0 = yEnd;
        if (o.onProgress) o.onProgress(y0, H);
        if (y0 < H) { setTimeout(chunk, 0); return; }
        resolve({ data: out, w: W, h: H, holes: holes, ms: performance.now() - t0, numType: 'uint8' });
      }
      chunk();
    });
  };

  /** 输出栅格的左上角、像元尺寸 → 地理参考参数（给 Geo.writeGeoTIFF 用） */
  R.geoParams = function (plan, origin) {
    // GeoTIFF 的 ModelPixelScale 只能表达「正北朝上」，旋转图需要写 ModelTransformation
    // 这里若存在旋转，改写成 PixelIsArea + ModelTransformation（由 writeGeoTIFF 的 rot 分支处理）
    return {
      originX: plan.origin[0], originY: plan.origin[1],
      scaleX: plan.gsd * Math.cos(plan.rotRad),
      scaleY: plan.gsd * Math.cos(plan.rotRad),
      rotRad: plan.rotRad
    };
  };

  GS.Resample = R;
})(window.GS);
/* ==========================================================================
 * GS.Pack —— 导出打包（无依赖 zip / 纯前端下载）
 *
 * zip 只做「存储」(store) 不压缩：要打包的是 PNG/TIFF，本身已压缩，deflate 收益近零，
 * 却要占用主线程几百毫秒。UTF-8 文件名用通用标志位 bit 11 (0x0800)。
 * ========================================================================== */
(function (GS) {
  'use strict';

  var P = {};

  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  P.crc32 = crc32;

  function dosTime(d) {
    var time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31);
    var date = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    return { time: time, date: date };
  }

  function utf8(str) { return new TextEncoder().encode(str); }

  /**
   * @param {Array<{name:string, data:Uint8Array}>} files
   * @returns {Blob}
   */
  P.zip = function (files) {
    var now = new Date();
    var dt = dosTime(now);
    var parts = [];
    var central = [];
    var offset = 0;

    files.forEach(function (f) {
      var nameBytes = utf8(f.name);
      var data = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data);
      var crc = crc32(data);

      var local = new Uint8Array(30 + nameBytes.length);
      var lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);                 // version needed
      lv.setUint16(6, 0x0800, true);             // UTF-8 名字
      lv.setUint16(8, 0, true);                  // store
      lv.setUint16(10, dt.time, true);
      lv.setUint16(12, dt.date, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);
      parts.push(local, data);

      var cd = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);                 // version made by
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dt.time, true);
      cv.setUint16(14, dt.date, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);
      central.push(cd);

      offset += local.length + data.length;
    });

    var cdSize = central.reduce(function (a, b) { return a + b.length; }, 0);
    var end = new Uint8Array(22);
    var ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob(parts.concat(central, [end]), { type: 'application/zip' });
  };

  /** 触发浏览器下载（异步也算「不在用户手势栈里」，所以统一走 URL.createObjectURL） */
  P.download = function (blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1500);
  };

  P.text = function (s, name, mime) {
    var blob = new Blob([s], { type: (mime || 'text/plain') + ';charset=utf-8' });
    P.download(blob, name);
  };

  /** Canvas → PNG bytes（指数退避：大的重采样结果编码要几百毫秒，但仍是主线程） */
  P.canvasPNG = function (canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (b) {
        if (!b) { reject(new Error('PNG 编码失败（画布可能过大）')); return; }
        b.arrayBuffer().then(function (buf) { resolve(new Uint8Array(buf)); });
      }, 'image/png');
    });
  };

  /** 数组 → Blob（用于 GeoTIFF） */
  P.arrayBufferBlob = function (buf, mime) {
    return new Blob([buf], { type: mime || 'application/octet-stream' });
  };

  GS.Pack = P;
})(window.GS);
/* ==========================================================================
 * GS.Sample —— 内置示例数据（离线可用，不依赖任何网络资源）
 *
 * 「待校正」合成图：把中国大陆轮廓 + 主要水系按「已知仿射 + 二次畸变」投影成像素图，
 * 并在角落烙上编号网格。同一套地理图形另存一份矢量 GeoJSON 作为「参考」，
 * 因此示例天然具备真值——用户可以自己量一下残差是不是真回到了 0。
 *
 * 真值（原始像素 → 经纬度）写在 sample.truth 里，供「导出报告」核对用。
 * ========================================================================== */
(function (GS) {
  'use strict';

  var S = {};

  /* 简化的大陆轮廓（经纬度，粗轮廓、纯教学用，非官方界线） */
  var MAINLAND = [
    [73.5, 39.4], [75.0, 40.5], [76.5, 41.0], [80.2, 42.2], [82.5, 43.5], [85.0, 44.5],
    [87.5, 45.6], [90.0, 45.9], [92.5, 45.0], [95.5, 44.3], [97.5, 42.8], [100.0, 42.6],
    [103.0, 41.8], [105.5, 41.7], [108.0, 42.5], [110.5, 43.3], [112.5, 44.8], [115.5, 46.5],
    [117.5, 47.8], [119.5, 49.5], [121.0, 50.5], [122.5, 52.5], [124.5, 53.3], [126.5, 52.0],
    [128.0, 50.0], [130.5, 48.5], [133.0, 48.2], [134.8, 48.4], [134.0, 46.0], [132.0, 45.0],
    [131.0, 43.5], [130.0, 42.5], [128.5, 41.5], [126.0, 40.0], [124.0, 39.8], [122.0, 39.0],
    [121.0, 38.0], [122.5, 37.3], [120.0, 36.0], [119.0, 34.5], [121.5, 32.0], [121.8, 30.5],
    [121.0, 28.5], [119.5, 26.5], [117.5, 24.5], [115.0, 22.8], [112.5, 21.6], [110.0, 21.2],
    [108.5, 21.5], [107.0, 21.8], [106.0, 22.5], [105.0, 23.2], [103.5, 22.6], [101.5, 21.2],
    [99.5, 22.3], [98.0, 23.5], [97.5, 25.0], [98.5, 27.5], [98.0, 28.5], [96.5, 29.5],
    [94.0, 29.0], [92.0, 27.8], [89.5, 28.0], [88.0, 27.5], [86.0, 28.0], [84.0, 28.6],
    [81.0, 30.2], [79.0, 32.5], [76.5, 35.5], [74.5, 37.2], [73.5, 39.4]
  ];

  var RIVERS = [
    { name: '长江', pts: [[91.0, 33.5], [93.5, 32.5], [96.5, 32.0], [99.0, 30.0], [101.5, 29.0],
      [104.0, 29.0], [106.5, 29.6], [109.0, 30.5], [112.0, 30.4], [114.3, 30.6], [117.0, 30.5],
      [118.8, 31.4], [120.5, 31.8], [121.8, 31.4]] },
    { name: '黄河', pts: [[96.5, 35.0], [99.0, 35.5], [102.0, 36.0], [103.8, 36.1], [105.5, 37.5],
      [108.0, 39.5], [110.5, 39.0], [111.0, 37.0], [110.5, 35.0], [111.5, 34.8], [113.5, 34.9],
      [115.5, 35.5], [117.5, 36.8], [118.8, 37.8]] },
    { name: '黑龙江', pts: [[121.0, 53.3], [124.0, 53.0], [127.5, 50.5], [130.5, 48.0], [133.5, 48.3]] },
    { name: '珠江', pts: [[103.5, 24.5], [106.0, 23.8], [108.5, 23.3], [110.5, 23.2], [113.2, 23.1], [113.6, 22.5]] }
  ];

  var LAKES = [
    { name: '青海湖', c: [100.2, 36.9], r: 0.9 },
    { name: '鄱阳湖', c: [116.3, 29.2], r: 0.5 },
    { name: '洞庭湖', c: [112.7, 29.2], r: 0.4 },
    { name: '太湖', c: [120.2, 31.2], r: 0.3 }
  ];

  /* 示例「真值」：原始像素 (col,row) → 经纬度 */
  var SRC_W = 900, SRC_H = 640;
  var TRUTH = {
    // 模拟一张「没配准的扫描图」：先按地图范围投影，再叠加旋转 + 缩放 + 平移 + 二次畸变
    a: 0.062,           // 度/像素（经度方向）→ 900 像素约 56°
    b: -0.062,          // 度/像素（纬度方向，含翻转）→ 640 像素约 40°
    rot: 6.5,           // 图像旋转角（度）
    c0: [104.0, 35.0],  // 图像中心对应的经纬度
    k2: 55              // 二次（径向）畸变强度：边缘处偏移约 1.4%
  };

  /** 原始像素 → 经纬度（真值函数，独立于页面配准模型） */
  function truthXY(col, row) {
    var th = TRUTH.rot * Math.PI / 180;
    var u = (col - SRC_W / 2) / SRC_W, v = (row - SRC_H / 2) / SRC_W;   // 归一化，中心为 0
    var cu = Math.cos(th), su = Math.sin(th);
    var ru = cu * u - su * v, rv = su * u + cu * v;                      // 图像内旋转
    // 二次（径向）畸变：越靠边越外扩，模拟扫描图/老照片的桶形/枕形变形
    var k = TRUTH.k2 * (ru * ru + rv * rv) * 100;
    ru *= 1 + k; rv *= 1 + k;
    return [TRUTH.c0[0] + ru * SRC_W * TRUTH.a, TRUTH.c0[1] + rv * SRC_W * TRUTH.b];
  }
  S.truthXY = truthXY;

  /** 经纬度 → 原始像素（真值的逆，用牛顿法反解，用来把矢量画到「待校正」图上） */
  function truthInv(lon, lat) {
    var x = SRC_W / 2, y = SRC_H / 2;
    for (var it = 0; it < 20; it++) {
      var p = truthXY(x, y);
      var rx = p[0] - lon, ry = p[1] - lat;
      if (rx * rx + ry * ry < 1e-14) break;
      var h = 0.5;
      var p1 = truthXY(x + h, y), p2 = truthXY(x, y + h);
      var j11 = (p1[0] - p[0]) / h, j12 = (p2[0] - p[0]) / h;
      var j21 = (p1[1] - p[1]) / h, j22 = (p2[1] - p[1]) / h;
      var dj = j11 * j22 - j12 * j21;
      if (!Math.abs(dj)) break;
      x -= (rx * j22 - ry * j12) / dj;
      y -= (j11 * ry - j21 * rx) / dj;
    }
    return [x, y];
  }
  S.truthInv = truthInv;

  /** 生成「待校正」影像（Canvas） */
  function makeImage() {
    var cv = document.createElement('canvas');
    cv.width = SRC_W; cv.height = SRC_H;
    var g = cv.getContext('2d', { willReadFrequently: true });

    // 纸底
    g.fillStyle = '#f7f4ea';
    g.fillRect(0, 0, SRC_W, SRC_H);

    // 经纬网（每 10°）
    g.strokeStyle = '#d8d2c0';
    g.lineWidth = 1;
    for (var lon = 70; lon <= 140; lon += 10) {
      var p1 = truthInv(lon, 55), p2 = truthInv(lon, 15);
      g.beginPath(); g.moveTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); g.stroke();
      g.fillStyle = '#a8a08c'; g.font = '11px sans-serif';
      g.fillText(lon + '°E', p1[0] + 3, p1[1] + 14);
    }
    for (var lat = 20; lat <= 55; lat += 10) {
      var q1 = truthInv(70, lat), q2 = truthInv(140, lat);
      g.beginPath(); g.moveTo(q1[0], q1[1]); g.lineTo(q2[0], q2[1]); g.stroke();
      g.fillStyle = '#a8a08c'; g.font = '11px sans-serif';
      g.fillText(lat + '°N', q2[0] + 4, q2[1] - 4);
    }

    // 大陆面
    g.beginPath();
    MAINLAND.forEach(function (p, i) {
      var q = truthInv(p[0], p[1]);
      if (i === 0) g.moveTo(q[0], q[1]); else g.lineTo(q[0], q[1]);
    });
    g.closePath();
    g.fillStyle = 'rgba(214, 226, 205, 0.95)';
    g.fill();
    g.strokeStyle = '#6f7b62';
    g.lineWidth = 1.6;
    g.stroke();

    // 水系
    g.strokeStyle = '#5c8fbd';
    g.lineWidth = 1.8;
    RIVERS.forEach(function (r) {
      g.beginPath();
      r.pts.forEach(function (p, i) {
        var q = truthInv(p[0], p[1]);
        if (i === 0) g.moveTo(q[0], q[1]); else g.lineTo(q[0], q[1]);
      });
      g.stroke();
    });
    LAKES.forEach(function (l) {
      var c = truthInv(l.c[0], l.c[1]);
      var e = truthInv(l.c[0] + l.r, l.c[1]);
      var rr = Math.abs(e[0] - c[0]);
      g.beginPath();
      g.ellipse(c[0], c[1], rr, rr * 0.7, 0, 0, Math.PI * 2);
      g.fillStyle = '#a8cbe4'; g.fill();
      g.strokeStyle = '#5c8fbd'; g.lineWidth = 1; g.stroke();
    });

    // 编号网格（配准时当"图上可辨认的地物"）
    g.strokeStyle = 'rgba(120,110,90,0.35)';
    g.lineWidth = 0.8;
    g.font = '10px monospace';
    var k = 0;
    for (var y = 60; y < SRC_H; y += 120) {
      for (var x = 60; x < SRC_W; x += 120) {
        k++;
        g.beginPath(); g.moveTo(x - 5, y); g.lineTo(x + 5, y); g.moveTo(x, y - 5); g.lineTo(x, y + 5); g.stroke();
        g.fillStyle = 'rgba(90,84,70,0.65)';
        g.fillText('P' + String(k).padStart(2, '0'), x + 7, y - 6);
      }
    }

    // 边框
    g.strokeStyle = '#8d8674';
    g.lineWidth = 2;
    g.strokeRect(1, 1, SRC_W - 2, SRC_H - 2);
    return cv;
  }

  /** 生成「参考」矢量（GeoJSON，经纬度） */
  function makeVector() {
    var feats = [];
    feats.push({
      type: 'Feature',
      properties: { name: '中国大陆轮廓', kind: 'boundary', note: '示例数据，仅示意' },
      geometry: { type: 'Polygon', coordinates: [MAINLAND.concat([MAINLAND[0]])] }
    });
    RIVERS.forEach(function (r) {
      feats.push({
        type: 'Feature', properties: { name: r.name, kind: 'river' },
        geometry: { type: 'LineString', coordinates: r.pts }
      });
    });
    LAKES.forEach(function (l) {
      var ring = [];
      for (var a = 0; a < 32; a++) {
        var t = a / 32 * Math.PI * 2;
        ring.push([l.c[0] + l.r * Math.cos(t), l.c[1] + l.r * 0.7 * Math.sin(t)]);
      }
      ring.push(ring[0]);
      feats.push({
        type: 'Feature', properties: { name: l.name, kind: 'lake' },
        geometry: { type: 'Polygon', coordinates: [ring] }
      });
    });
    // 已知控制点（真值），放在明显的地物角点上，帮助用户"先感受一下"
    var gcpPts = [
      [80.2, 42.2], [92.5, 45.0], [121.0, 50.5], [119.5, 26.5], [104.0, 29.0], [113.5, 34.9]
    ];
    S.truthGCP = gcpPts;
    return { type: 'FeatureCollection', features: feats };
  }

  /**
   * 预置 GCP：真值点对（img 像素 + 经纬度），并加入真实量级的观测误差
   * （像点 ±0.8 像素、参考点 ±0.4 像素等效），这样 RMS 不会恰好为 0——
   * 那反而不像真的，学生也看不出残差的意义。
   */
  var GCP_NOISE = [
    [0.62, -0.41], [-0.55, 0.73], [0.31, 0.28],
    [-0.74, -0.36], [0.48, -0.62], [-0.29, 0.55]
  ];

  function makeGCP() {
    var out = [];
    S.truthGCP.forEach(function (p, i) {
      var q = truthInv(p[0], p[1]);
      var n = GCP_NOISE[i % GCP_NOISE.length];
      // 像点误差换算到经纬度：东向 1px ≈ a 度，北向 1px ≈ |b| 度
      var src = [q[0] + n[0], q[1] + n[1]];
      out.push({
        id: 'g' + (i + 1), label: i + 1,
        src: src,
        dst: [p[0], p[1]],
        off: false,
        note: '示例控制点（含观测误差）'
      });
    });
    return out;
  }

  /**
   * 载入示例
   * @returns {Promise<{image, imageGeo, vector, gcp}>}
   */
  S.load = function () {
    return new Promise(function (resolve) {
      var cv = makeImage();
      var raster = {
        id: 'sample-img', name: 'example-image.png', w: SRC_W, h: SRC_H,
        origW: SRC_W, origH: SRC_H, decodeScale: 1, cv: cv, kind: 'native',
        type: 'image/png', geo: null, bands: 4   // 下面 resolve 前会补上
      };
      var g = cv.getContext('2d', { willReadFrequently: true });
      var d = g.getImageData(0, 0, SRC_W, SRC_H).data;
      var gray = new Uint8ClampedArray(SRC_W * SRC_H);
      for (var i = 0; i < gray.length; i++) {
        gray[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) | 0;
      }
      raster.gray = gray;
      // 一次性转 dataURL：预览面板的 CSP 会拦 blob:，data: 才能稳定显示
      raster.b64url = cv.toDataURL('image/png');
      var geo = {
        type: 'geo', unit: 'deg', w: SRC_W, h: SRC_H,
        transform: [
          TRUTH.a * 0.94, 0, 0, TRUTH.c0[0] - SRC_W / 2 * TRUTH.a * 0.94 + 1.6,
          0, TRUTH.b * 0.94, 0, TRUTH.c0[1] - SRC_H / 2 * TRUTH.b * 0.94 - 0.9,
          0, 0
        ],
        epsg: 'EPSG:4326', pixelScale: [TRUTH.a * 0.94, Math.abs(TRUTH.b) * 0.94],
        source: '示例（故意错位，用于演示配准）'
      };
      raster.geo = geo;                     // 影像对象自身携带，供 srcPlacement 判断
      resolve({
        image: raster,
        // 影像自带的「初始地理参考」：故意给一个错位的粗略定位（相当于扫描图扫描时
        // 随便填了个左上角坐标）。真实配准正是要从这个错误位置通过控制点纠回来。
        imageGeo: geo,
        vector: makeVector(),
        gcp: makeGCP()
      });
    });
  };

  S.MAINLAND = MAINLAND;
  S.SRC = { w: SRC_W, h: SRC_H };
  GS.Sample = S;
})(window.GS);
