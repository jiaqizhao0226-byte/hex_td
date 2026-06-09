// ============================================================================
// hexgrid.js — 对应 scripts/HexGrid.lua
// Axial 坐标系 (q, r)，平顶 Flat-Top 六边形 + 透视压缩
// ============================================================================
const HexGrid = {
  HEX_SIZE: 36,
  HEX_WIDTH: 0,
  HEX_HEIGHT: 0,
  PERSPECTIVE_Y: 0.76,

  // 平顶六边形 6 邻居（axial）
  DIRECTIONS: [
    [ 1,  0], [ 1, -1], [ 0, -1],
    [-1,  0], [-1,  1], [ 0,  1],
  ],

  Init(hexSize) {
    this.HEX_SIZE = hexSize || 28;
    this.HEX_WIDTH = this.HEX_SIZE * 2;
    this.HEX_HEIGHT = this.HEX_SIZE * Math.sqrt(3);
  },

  // axial -> 像素（平顶，含纵向透视压缩）
  AxialToPixel(q, r) {
    const size = this.HEX_SIZE;
    const px = size * (3.0 / 2.0 * q);
    let py = size * (Math.sqrt(3) / 2.0 * q + Math.sqrt(3) * r);
    py = py * this.PERSPECTIVE_Y;
    return [px, py];
  },

  // 像素 -> axial（点击检测，反推透视）
  PixelToAxial(px, py) {
    const size = this.HEX_SIZE;
    const realPy = py / this.PERSPECTIVE_Y;
    const q = (2.0 / 3.0 * px) / size;
    const r = (-1.0 / 3.0 * px + Math.sqrt(3) / 3.0 * realPy) / size;
    return this.AxialRound(q, r);
  },

  AxialRound(q, r) {
    const s = -q - r;
    let rq = Math.floor(q + 0.5);
    let rr = Math.floor(r + 0.5);
    let rs = Math.floor(s + 0.5);
    const qd = Math.abs(rq - q), rd = Math.abs(rr - r), sd = Math.abs(rs - s);
    if (qd > rd && qd > sd) rq = -rr - rs;
    else if (rd > sd) rr = -rq - rs;
    return [rq, rr];
  },

  GetNeighbors(q, r) {
    const out = [];
    for (let i = 0; i < 6; i++) {
      const d = this.DIRECTIONS[i];
      out.push([q + d[0], r + d[1]]);
    }
    return out;
  },

  Distance(q1, r1, q2, r2) {
    const dq = Math.abs(q1 - q2);
    const dr = Math.abs(r1 - r2);
    const ds = Math.abs((-q1 - r1) - (-q2 - r2));
    return Math.max(dq, dr, ds);
  },

  Key(q, r) { return q + "," + r; },

  FromKey(key) {
    const p = key.split(",");
    return [parseInt(p[0], 10), parseInt(p[1], 10)];
  },

  // 平顶六边形 6 顶点（相对中心，含透视压缩）
  GetHexCorners(cx, cy, size) {
    const corners = [];
    const yScale = this.PERSPECTIVE_Y;
    for (let i = 0; i < 6; i++) {
      const angle = Math.PI / 3 * i;
      corners.push([
        cx + size * Math.cos(angle),
        cy + size * Math.sin(angle) * yScale,
      ]);
    }
    return corners;
  },
};
HexGrid.Init();


if (typeof globalThis !== 'undefined') globalThis.HexGrid = HexGrid;
if (typeof module !== 'undefined') module.exports = HexGrid;
