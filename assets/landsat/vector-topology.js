/* ============================================================
   矢量编辑 · 拓扑服务（移植自 CTEarth digitize/services）
   ------------------------------------------------------------
   三个服务，全部纯函数，不依赖 OL：
   1. geometryTopologyService —— 线段求交、最近点、环拓扑校验
   2. boundaryNodingService    —— 环打断（在交点处拆边，保证节点共享）
   3. sharedBoundaryService    —— 公共边自动补齐（Dijkstra 找最短路）

   坐标统一用 EPSG:3857（米），容差 boundaryNodeTolerance = 1e-6 米
   （CTEarth 原值，在投影坐标下等价于亚毫米级，实际起「精确相等」作用）。
   ============================================================ */
(function (global) {
'use strict';

var VT = {};

var NODE_TOL = 1e-6;

function samePosition(a, b, tol) {
  tol = tol || 0;
  return Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol;
}

/* 点到线段最近点 */
function closestSegmentPosition(p, start, end) {
  var dx = end[0] - start[0], dy = end[1] - start[1];
  var len2 = dx * dx + dy * dy;
  var t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - start[0]) * dx + (p[1] - start[1]) * dy) / len2));
  var coord = t === 0 ? [start[0], start[1]]
            : t === 1 ? [end[0], end[1]]
            : [start[0] + dx * t, start[1] + dy * t];
  return { coordinate: coord, ratio: t, distance: Math.hypot(p[0] - coord[0], p[1] - coord[1]) };
}

/* 线段接触：touch（端点接触）/ overlap（共线重叠）/ cross（内部相交） */
function segmentContact(a1, a2, b1, b2, tol) {
  if (Math.max(a1[0], a2[0]) + tol < Math.min(b1[0], b2[0]) ||
      Math.max(b1[0], b2[0]) + tol < Math.min(a1[0], a2[0]) ||
      Math.max(a1[1], a2[1]) + tol < Math.min(b1[1], b2[1]) ||
      Math.max(b1[1], b2[1]) + tol < Math.min(a1[1], a2[1])) return null;

  var contacts = [];
  [[a1, b1, b2], [a2, b1, b2], [b1, a1, a2], [b2, a1, a2]].forEach(function (t) {
    var pos = t[0], s = t[1], e = t[2];
    if (closestSegmentPosition(pos, s, e).distance <= tol &&
        !contacts.some(function (c) { return samePosition(pos, c, tol); })) {
      contacts.push([pos[0], pos[1]]);
    }
  });
  if (contacts.length) {
    return { kind: contacts.length > 1 ? 'overlap' : 'touch', points: contacts };
  }
  var ax = a2[0] - a1[0], ay = a2[1] - a1[1];
  var bx = b2[0] - b1[0], by = b2[1] - b1[1];
  var den = ax * by - ay * bx;
  if (den === 0 || !isFinite(den)) return null;
  var dx2 = b1[0] - a1[0], dy2 = b1[1] - a1[1];
  var ta = (dx2 * by - dy2 * bx) / den;
  var tb = (dx2 * ay - dy2 * ax) / den;
  if (ta <= 0 || ta >= 1 || tb <= 0 || tb >= 1) return null;
  return { kind: 'cross', points: [[a1[0] + ta * ax, a1[1] + ta * ay]] };
}

function ringTolerance(ring) {
  var m = 1;
  ring.forEach(function (p) { m = Math.max(m, Math.abs(p[0]), Math.abs(p[1])); });
  return m * Number.EPSILON * 32;
}

/* 环拓扑校验：闭合、无退化边、无自交 */
function validateRingTopology(ring, tol) {
  tol = tol || ringTolerance(ring);
  if (ring.length < 4 ||
      !ring.every(function (p) { return p.length >= 2 && isFinite(p[0]) && isFinite(p[1]); }) ||
      !samePosition(ring[0], ring[ring.length - 1], tol)) {
    throw new Error('多边形边界未闭合或坐标无效。');
  }
  var o = ring[0], area = 0;
  for (var i = 0; i < ring.length - 1; i++) {
    var s = ring[i], e = ring[i + 1];
    if (samePosition(s, e, tol)) throw new Error('多边形存在重复节点或退化边。');
    area += (s[0] - o[0]) * (e[1] - o[1]) - (e[0] - o[0]) * (s[1] - o[1]);
  }
  if (!isFinite(area) || Math.abs(area) <= tol * tol) throw new Error('多边形边界退化或自交，无法提交。');
  for (var a = 0; a < ring.length - 1; a++) {
    for (var b = a + 1; b < ring.length - 1; b++) {
      var c = segmentContact(ring[a], ring[a + 1], ring[b], ring[b + 1], tol);
      if (!c) continue;
      var adjacent = (b === a + 1) || (a === 0 && b === ring.length - 2);
      if (!adjacent || c.kind !== 'touch') {
        throw new Error('多边形第 ' + (a + 1) + ' 与第 ' + (b + 1) + ' 条边存在自交、折返或重复边，未提交。');
      }
    }
  }
}

/* ---------- 打断：在交点处拆边，建立共享节点 ---------- */
function nodeBoundaryRings(input, insertions) {
  insertions = insertions || [];
  var canonical = new Map(), nodes = [];

  function register(coord) {
    var gx = Math.floor(coord[0] / NODE_TOL), gy = Math.floor(coord[1] / NODE_TOL);
    for (var ox = -1; ox <= 1; ox++) {
      for (var oy = -1; oy <= 1; oy++) {
        var bucket = canonical.get((gx + ox) + ',' + (gy + oy));
        if (bucket) {
          for (var k = 0; k < bucket.length; k++) {
            if (samePosition(bucket[k], coord, NODE_TOL)) return bucket[k];
          }
        }
      }
    }
    var node = [coord[0], coord[1]];
    var key = gx + ',' + gy;
    if (!canonical.has(key)) canonical.set(key, []);
    canonical.get(key).push(node);
    nodes.push(node);
    return node;
  }

  var rings = input.map(function (ring) {
    var open = (ring.length > 1 && samePosition(ring[0], ring[ring.length - 1], NODE_TOL)) ? ring.slice(0, -1) : ring;
    return open.map(function (c) { return register(c).concat(c.slice(2)); });
  });
  insertions.forEach(register);

  var segments = rings.map(function (ring) {
    return ring.map(function (start, idx) {
      var end = ring[(idx + 1) % ring.length];
      return {
        start: start, end: end,
        minX: Math.min(start[0], end[0]), maxX: Math.max(start[0], end[0]),
        minY: Math.min(start[1], end[1]), maxY: Math.max(start[1], end[1])
      };
    });
  });
  var ordered = [].concat.apply([], segments).sort(function (a, b) { return a.minX - b.minX; });
  for (var i = 0; i < ordered.length; i++) {
    var f = ordered[i];
    for (var j = i + 1; j < ordered.length; j++) {
      var s2 = ordered[j];
      if (s2.minX > f.maxX + NODE_TOL) break;
      var ct = segmentContact(f.start, f.end, s2.start, s2.end, NODE_TOL);
      if (ct && ct.kind === 'cross') ct.points.forEach(register);
    }
  }
  nodes.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });

  function lowerBound(v) {
    var lo = 0, hi = nodes.length;
    while (lo < hi) {
      var mid = Math.floor((lo + hi) / 2);
      if (nodes[mid][0] < v) lo = mid + 1; else hi = mid;
    }
    return lo;
  }

  return segments.map(function (ringSegs) {
    var result = [];
    ringSegs.forEach(function (seg) {
      var positions = [];
      for (var idx = lowerBound(seg.minX - NODE_TOL);
           idx < nodes.length && nodes[idx][0] <= seg.maxX + NODE_TOL; idx++) {
        var coord = nodes[idx];
        if (coord[1] < seg.minY - NODE_TOL || coord[1] > seg.maxY + NODE_TOL) continue;
        var loc = closestSegmentPosition(coord, seg.start, seg.end);
        if (loc.distance <= NODE_TOL && loc.ratio < 1) positions.push({ ratio: loc.ratio, coordinate: coord });
      }
      positions.sort(function (a, b) { return a.ratio - b.ratio; });
      positions.forEach(function (p) {
        if (result.length && samePosition(result[result.length - 1], p.coordinate, NODE_TOL)) return;
        var extra = seg.start.slice(2).map(function (v, k) {
          return v + p.ratio * ((seg.end[k + 2] != null ? seg.end[k + 2] : v) - v);
        });
        result.push(p.coordinate.concat(extra));
      });
    });
    return result.length ? result.concat([result[0].slice()]) : [];
  });
}

/* ---------- 最小堆优先队列（Dijkstra 用） ---------- */
function MinQueue() { this.items = []; }
MinQueue.prototype.size = function () { return this.items.length; };
MinQueue.prototype.push = function (key, priority) {
  this.items.push({ key: key, priority: priority });
  var i = this.items.length - 1;
  while (i > 0) {
    var p = Math.floor((i - 1) / 2);
    if (this.items[p].priority <= this.items[i].priority) break;
    var t = this.items[p]; this.items[p] = this.items[i]; this.items[i] = t;
    i = p;
  }
};
MinQueue.prototype.pop = function () {
  if (!this.items.length) return undefined;
  var first = this.items[0], last = this.items.pop();
  if (this.items.length) { this.items[0] = last; this._sink(0); }
  return first;
};
MinQueue.prototype._sink = function (i) {
  var n = this.items.length;
  while (true) {
    var l = i * 2 + 1, r = i * 2 + 2, smallest = i;
    if (l < n && this.items[l].priority < this.items[smallest].priority) smallest = l;
    if (r < n && this.items[r].priority < this.items[smallest].priority) smallest = r;
    if (smallest === i) break;
    var t = this.items[i]; this.items[i] = this.items[smallest]; this.items[smallest] = t;
    i = smallest;
  }
};

/* ---------- 公共边缓存与补齐 ---------- */
function createBoundaryCache(ringList) {
  var valid = ringList.filter(function (r) {
    return r.length >= 3 && r.every(function (p) {
      return p.length >= 2 && isFinite(p[0]) && isFinite(p[1]);
    });
  });
  return { rings: nodeBoundaryRings(valid).filter(function (r) { return r.length >= 4; }) };
}

function coordKey(c) { return c[0] + ',' + c[1]; }
function sameCoord(a, b) { return !!(a && b && a[0] === b[0] && a[1] === b[1]); }
function withoutClosing(ring) {
  return sameCoord(ring[0], ring[ring.length - 1]) ? ring.slice(0, -1) : ring.slice();
}
function mapDistance(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

function findClosestBoundaryLocation(coord, rings) {
  var best;
  rings.forEach(function (ring) {
    for (var i = 0; i < ring.length - 1; i++) {
      var loc = closestSegmentPosition(coord, ring[i], ring[i + 1]);
      if (!best || loc.distance < best.distance) best = loc;
    }
  });
  return best;
}

function getNode(graph, key, coord) {
  if (!graph.has(key)) graph.set(key, { coordinate: coord, edges: [] });
  return graph.get(key);
}
function addGraphEdge(graph, from, to) {
  if (samePosition(from, to)) return;
  var fk = coordKey(from), tk = coordKey(to);
  var fn = getNode(graph, fk, from);
  getNode(graph, tk, to);
  if (!fn.edges.some(function (e) { return e.key === tk; })) {
    fn.edges.push({ key: tk, weight: mapDistance(from, to) });
  }
}
function buildGraph(rings) {
  var g = new Map();
  rings.forEach(function (ring) {
    for (var i = 0; i < ring.length - 1; i++) {
      addGraphEdge(g, ring[i], ring[i + 1]);
      addGraphEdge(g, ring[i + 1], ring[i]);
    }
  });
  return g;
}
function shortestPath(graph, startKey, endKey) {
  if (!graph.has(startKey) || !graph.has(endKey)) return undefined;
  var dist = new Map([[startKey, 0]]);
  var prev = new Map();
  var visited = new Set();
  var q = new MinQueue();
  q.push(startKey, 0);
  while (q.size()) {
    var cur = q.pop();
    if (!cur || visited.has(cur.key)) continue;
    if (cur.key === endKey) break;
    visited.add(cur.key);
    var cd = dist.get(cur.key) != null ? dist.get(cur.key) : Infinity;
    graph.get(cur.key).edges.forEach(function (e) {
      if (visited.has(e.key)) return;
      var nd = cd + e.weight;
      if (nd < (dist.get(e.key) != null ? dist.get(e.key) : Infinity)) {
        dist.set(e.key, nd); prev.set(e.key, cur.key); q.push(e.key, nd);
      }
    });
  }
  if (!dist.has(endKey)) return undefined;
  var path = [], k = endKey;
  while (k !== undefined) {
    path.unshift(graph.get(k).coordinate);
    k = prev.get(k);
  }
  return path;
}
/* 检查该边界边与绘制线是否安全（不交叉/不重叠，只在端点点触） */
function isSafeEdge(start, end, stroke) {
  for (var i = 0; i < stroke.length - 1; i++) {
    var c = segmentContact(start, end, stroke[i], stroke[i + 1], NODE_TOL);
    if (!c) continue;
    if (c.kind !== 'touch') return false;
    var endpoint = i === 0 ? stroke[0] : (i === stroke.length - 2 ? stroke[stroke.length - 1] : undefined);
    if (!endpoint || !c.points.every(function (p) { return samePosition(p, endpoint, NODE_TOL); })) return false;
  }
  return true;
}

/* 主函数：drawend 时调用。ring 是绘制面的外环（闭合），
   若首尾端点都贴近已有边界且中间可沿边界走通，就补齐为共用边。 */
function completeSharedBoundary(ring, cache, tolerance) {
  if (!isFinite(tolerance) || tolerance < 0) throw new Error('公共边容差必须是非负有限数值。');
  if (ring.length < 4 || !ring.every(function (p) { return p.length >= 2 && isFinite(p[0]) && isFinite(p[1]); })) return null;

  var open = withoutClosing(ring);
  var start = findClosestBoundaryLocation(open[0], cache.rings);
  var end = findClosestBoundaryLocation(open[open.length - 1], cache.rings);
  if (!start || !end || start.distance > tolerance || end.distance > tolerance ||
      samePosition(start.coordinate, end.coordinate, NODE_TOL)) return null;

  var graph = buildGraph(nodeBoundaryRings(cache.rings, [start.coordinate, end.coordinate]));
  var nodes = Array.from(graph.values());
  var firstNode = nodes.filter(function (nd) { return samePosition(nd.coordinate, start.coordinate, NODE_TOL); })[0];
  var lastNode = nodes.filter(function (nd) { return samePosition(nd.coordinate, end.coordinate, NODE_TOL); })[0];
  if (!firstNode || !lastNode) return null;

  var startKey = coordKey(lastNode.coordinate);
  var endKey = coordKey(firstNode.coordinate);
  if (!shortestPath(graph, startKey, endKey)) return null;

  var stroke = open.map(function (c) { return c.slice(); });
  var dim = stroke[0].length;
  if (stroke.some(function (p) { return p.length !== dim; })) throw new Error('绘制线的坐标维度不一致。');

  stroke[0] = [firstNode.coordinate[0], firstNode.coordinate[1]].concat(stroke[0].slice(2));
  stroke[stroke.length - 1] = [lastNode.coordinate[0], lastNode.coordinate[1]].concat(stroke[stroke.length - 1].slice(2));

  graph.forEach(function (nd) {
    nd.edges = nd.edges.filter(function (e) {
      return isSafeEdge(nd.coordinate, graph.get(e.key).coordinate, stroke);
    });
  });

  var path = shortestPath(graph, startKey, endKey);
  if (!path || path.length < 2) throw new Error('公共边无法安全补齐：绘制线与边界相交或重合，请调整绘制路径。');

  var boundary = path.slice(1, -1).map(function (c) {
    if (c.length < dim) throw new Error('公共边缺少与绘制线一致的附加坐标，无法安全补齐。');
    return c.slice(0, dim);
  });
  var coords = stroke.concat(boundary, [stroke[0].slice()]);
  validateRingTopology(coords);
  return coords;
}

/* 同步相邻面的公共边界：新面加入后，与它共享边的既有面一起重新打断，
   保证两侧顶点一致（拓扑一致）。返回被修改的要素列表。 */
function synchronizeSharedBoundaries(existingFeatures, completedFeature) {
  var entries = [];
  existingFeatures.forEach(function (f) {
    if (f === completedFeature) return;
    var g = f.getGeometry();
    if (!g || g.getType() !== 'Polygon') return;
    entries.push({ feature: f, geometry: g, polygons: [g.getCoordinates()], changed: false });
  });
  var cg = completedFeature.getGeometry();
  if (cg && cg.getType() === 'Polygon') {
    entries.push({ feature: completedFeature, geometry: cg, polygons: [cg.getCoordinates()], changed: false });
  }

  var rings = [];
  entries.forEach(function (entry) {
    entry.polygons.forEach(function (poly, pi) {
      poly.forEach(function (coords, ri) {
        rings.push({ entry: entry, coordinates: coords, polygonIndex: pi, ringIndex: ri });
      });
    });
  });

  var focus = rings.filter(function (r) { return r.entry.feature === completedFeature; });
  var neighbors = rings.filter(function (r) {
    if (r.entry.feature === completedFeature) return false;
    return focus.some(function (t) { return shareEdge(r.coordinates, t.coordinates); });
  });
  if (!neighbors.length) return [];

  var selected = neighbors.concat(focus);
  var noded = nodeBoundaryRings(selected.map(function (r) { return r.coordinates; }));
  noded.forEach(function (r) { validateRingTopology(r); });
  selected.forEach(function (r, i) {
    if (JSON.stringify(r.coordinates) === JSON.stringify(noded[i])) return;
    r.entry.polygons[r.polygonIndex][r.ringIndex] = noded[i];
    r.entry.changed = true;
  });

  var changed = [];
  entries.forEach(function (entry) {
    if (!entry.changed) return;
    var geo = entry.geometry.clone();
    geo.setCoordinates(entry.polygons[0], geo.getLayout());
    entry.feature.setGeometry(geo);
    changed.push(entry.feature);
  });
  return changed;
}

function shareEdge(a, b) {
  for (var i = 0; i < a.length - 1; i++) {
    for (var j = 0; j < b.length - 1; j++) {
      if (segmentContact(a[i], a[i + 1], b[j], b[j + 1], NODE_TOL) &&
          segmentContact(a[i], a[i + 1], b[j], b[j + 1], NODE_TOL).kind === 'overlap') return true;
    }
  }
  return false;
}

/* 从要素集合收集所有外环（供 createBoundaryCache 使用） */
function collectRings(features) {
  var out = [];
  features.forEach(function (f) {
    var g = f.getGeometry ? f.getGeometry() : f;
    if (!g || g.getType() !== 'Polygon') return;
    g.getCoordinates().forEach(function (ring) { out.push(ring); });
  });
  return out;
}

VT.NODE_TOL = NODE_TOL;
VT.samePosition = samePosition;
VT.closestSegmentPosition = closestSegmentPosition;
VT.segmentContact = segmentContact;
VT.validateRingTopology = validateRingTopology;
VT.nodeBoundaryRings = nodeBoundaryRings;
VT.createBoundaryCache = createBoundaryCache;
VT.completeSharedBoundary = completeSharedBoundary;
VT.synchronizeSharedBoundaries = synchronizeSharedBoundaries;
VT.collectRings = collectRings;

global.VectorTopology = VT;
})(window);
