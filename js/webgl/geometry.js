/* ============================================================
   geometry.js — the robot, generated as solid faces plus edges.

   No model file and no loader: the whole machine is described
   in code. Every face and edge carries the part it belongs to and
   the direction that part drifts, which is what lets the scene
   pull the assembly apart and highlight one subsystem at a time.

   The shape is measured from our own V3 CAD (Onshape, "Robot
   Beta 1"). Every dimension is in millimetres in that model's own
   frame; plate outlines live in plates.js. Fasteners, bolt holes
   and small brackets are left out on purpose.
   ============================================================ */

import { hexToRgb } from './gl.js';
import {
  OUTER_SIDE, INNER_SIDE, TURRET_CHEEK, DECK, BEARING, BELT_LEFT, BELT_RIGHT
} from './plates.js';

/* Numeric ids are shared with index.html (`data-part` on each subteam
   tab) and with the shader, so renumbering means updating both. */
export const PART = {
  GROUND: 0,
  CHASSIS: 1,
  DRIVE: 2,
  ELECTRONICS: 3,
  TURRET: 4,
  SHOOTER: 5,
  TRANSFER: 6,
  INTAKE: 7
};

/* edges */
const CYAN  = hexToRgb('#5cc8ff');
const LIME  = hexToRgb('#c6ff3d');
const STEEL = hexToRgb('#3f7fb8');
const WHITE = hexToRgb('#f2f6fa');
const MOSS  = hexToRgb('#8fbf33');   // lime for busy rubber, so it doesn't shout
const DIM   = hexToRgb('#16324f');
const AMBER_E = hexToRgb('#ffd479');

/* faces: the CAD's own materials, pulled towards the site palette */
const PLATE  = hexToRgb('#2b3f5c');
const DECKING = hexToRgb('#263751');
const PANEL  = hexToRgb('#3d83ad');
const RUBBER = hexToRgb('#151c28');
const BLACK  = hexToRgb('#1b2433');
const METAL  = hexToRgb('#8c9bb0');
const YELLOW = hexToRgb('#eda91c');
const ORANGE = hexToRgb('#e06c1b');
const NAVY   = hexToRgb('#24418f');
const LATEX  = hexToRgb('#d8a05a');   // surgical tubing
const GLASS  = hexToRgb('#0c1016');

/* CAD frame -> scene. In the CAD, +X runs to the robot's right, +Y from the
   intake to the back, and Z is up with the wheels touching down at Z = 26.
   The scene wants y up and the intake towards +z, centred on the frame.
   One scene unit is 48 mm, so the 439 mm frame is ~9.1 units — the scale
   the camera poses in scene.js are tuned for. */
const MM = 1 / 48;
const MID_X = -44, MID_Y = 85, FLOOR_Z = 26;
const P = (x, y, z) => [(x - MID_X) * MM, (z - FLOOR_Z) * MM, (MID_Y - y) * MM];

/* ------------------------------------------------ polygon filling */

const cross2 = (o, a, b) => (a[0]-o[0])*(b[1]-o[1]) - (a[1]-o[1])*(b[0]-o[0]);
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
function area2(p){
  let s = 0;
  for(let i=0, j=p.length-1; i<p.length; j=i++) s += p[j][0]*p[i][1] - p[i][0]*p[j][1];
  return s;
}
/** Do two segments properly cross? Shared endpoints don't count. */
function crosses(a, b, c, d){
  if(same(a,c) || same(a,d) || same(b,c) || same(b,d)) return false;
  const d1 = cross2(a,b,c), d2 = cross2(a,b,d), d3 = cross2(c,d,a), d4 = cross2(c,d,b);
  return d1*d2 <= 0 && d3*d4 <= 0;
}

/** Triangulate an outline with cut-outs: bridge each hole into the
    outside loop, then clip ears. Returns a flat list of 2D points. */
export function fillPolygon(outer, holes = []){
  let poly = area2(outer) > 0 ? outer.slice() : outer.slice().reverse();
  const rest = holes.map(h => area2(h) < 0 ? h.slice() : h.slice().reverse());
  rest.sort((a, b) => Math.max(...b.map(p => p[0])) - Math.max(...a.map(p => p[0])));

  while(rest.length){
    const h = rest.shift();
    let hi = 0;
    for(let i=1;i<h.length;i++) if(h[i][0] > h[hi][0]) hi = i;
    const from = h[hi];
    const order = poly.map((p, i) => [Math.hypot(p[0]-from[0], p[1]-from[1]), i]).sort((a, b) => a[0]-b[0]);
    const loops = [poly, h, ...rest];
    let at = order[0][1];
    for(const [, i] of order){
      const to = poly[i];
      // a corner already used by a bridge appears twice; only join where
      // the new bridge leaves through the solid side of that corner
      const a = poly[(i + poly.length - 1) % poly.length], b = poly[(i + 1) % poly.length];
      const inside = cross2(a, to, b) >= 0
        ? cross2(a, to, from) > 0 && cross2(to, b, from) > 0
        : cross2(a, to, from) > 0 || cross2(to, b, from) > 0;
      if(!inside) continue;
      if(!loops.some(l => l.some((p, j) => crosses(from, to, p, l[(j+1) % l.length])))){ at = i; break; }
    }
    poly = [...poly.slice(0, at + 1), ...h.slice(hi), ...h.slice(0, hi + 1), ...poly.slice(at)];
  }

  const out = [];
  let i = 0, stuck = 0;
  while(poly.length > 3 && stuck < poly.length){
    const n = poly.length, a = poly[(i + n - 1) % n], b = poly[i % n], c = poly[(i + 1) % n];
    const turn = cross2(a, b, c);
    const ear = turn > 0 && !poly.some(p => !same(p,a) && !same(p,b) && !same(p,c) &&
      cross2(a,b,p) >= 0 && cross2(b,c,p) >= 0 && cross2(c,a,p) >= 0);
    if(ear || turn === 0){
      if(ear) out.push(a, b, c);
      poly.splice(i % n, 1);
      i = i % n; stuck = 0;
      if(i >= poly.length) i = 0;
    }else{ i = (i + 1) % n; stuck++; }
  }
  if(poly.length === 3) out.push(...poly);
  return out;
}

/** Shrink a convex-ish loop inwards by d. */
function inset(loop, d){
  const s = area2(loop) > 0 ? 1 : -1, n = loop.length;
  return loop.map((p, i) => {
    const a = loop[(i + n - 1) % n], b = loop[(i + 1) % n];
    const l = Math.hypot(b[0]-a[0], b[1]-a[1]) || 1;
    return [p[0] - s*(b[1]-a[1])/l*d, p[1] + s*(b[0]-a[0])/l*d];
  });
}
const ringPts = (cx, cy, r, n, a0 = 0) => Array.from({ length:n }, (_, i) => {
  const a = a0 + i/n*Math.PI*2;
  return [cx + Math.cos(a)*r, cy + Math.sin(a)*r];
});

/* ------------------------------------------------ mesh builder */

/* 3D point from a plate's own plane plus the axis it is extruded along */
const LIFT = {
  x: (t, a, b) => [t, a, b],
  y: (t, a, b) => [a, t, b],
  z: (t, a, b) => [a, b, t]
};

class Mesh{
  constructor(){
    this.face = []; this.line = [];
    this.tag = [0, [0,0,0]]; this.ord = 0;
  }

  /** Everything after this belongs to `part`, drifts by `drift` (scene units)
      when the assembly explodes, and appears at `ord` (0–1) in the build. */
  group(part, drift, ord){
    this.tag = [part, drift]; this.ord = ord;
    return this;
  }

  _push(to, p, n, c, late){
    const [part, d] = this.tag;
    to.push(p[0],p[1],p[2], n[0],n[1],n[2], c[0],c[1],c[2], this.ord + late, part, d[0],d[1],d[2]);
  }

  /** CAD-space triangle; pass vertex normals to shade it as a curve. */
  tri(a, b, c, col, na, nb, nc){
    if(!na){
      const u = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], v = [c[0]-a[0], c[1]-a[1], c[2]-a[2]];
      const n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
      const l = Math.hypot(...n);
      if(l < 1e-9) return;
      na = nb = nc = n.map(q => q/l);
    }
    const N = (n) => [n[0], n[2], -n[1]];
    this._push(this.face, P(...a), N(na), col, 0.03);
    this._push(this.face, P(...b), N(nb), col, 0.03);
    this._push(this.face, P(...c), N(nc), col, 0.03);
  }
  quad(a, b, c, d, col, n1, n2){
    this.tri(a, b, c, col, n1, n2, n2);
    this.tri(a, c, d, col, n1, n2, n1);
  }

  seg(a, b, c){
    const z = [0,0,0];
    this._push(this.line, P(...a), z, c, 0);
    this._push(this.line, P(...b), z, c, 0);
  }
  loop(pts, c){
    for(let i=0;i<pts.length;i++) this.seg(pts[i], pts[(i+1) % pts.length], c);
  }

  /** Extrude an outline (first loop) with cut-outs along an axis, or along
      any direction if `axis` is a function (t, a, b) -> CAD point. */
  plate(axis, lo, hi, loops, fill, edge){
    const L = typeof axis === 'function' ? axis : LIFT[axis];
    const f = fillPolygon(loops[0], loops.slice(1));
    for(const t of [lo, hi]) for(let i=0;i<f.length;i+=3)
      this.tri(L(t, ...f[i]), L(t, ...f[i+1]), L(t, ...f[i+2]), fill);
    for(const l of loops){
      const n = l.length;
      for(let i=0;i<n;i++){
        const a = l[i], b = l[(i+1) % n], z = l[(i+n-1) % n];
        this.quad(L(lo, ...a), L(lo, ...b), L(hi, ...b), L(hi, ...a), fill);
        this.seg(L(lo, ...a), L(lo, ...b), edge);
        this.seg(L(hi, ...a), L(hi, ...b), edge);
        // tie the two faces together only at real corners, not along curves
        const turn = Math.abs(Math.atan2(cross2(z, a, b), (a[0]-z[0])*(b[0]-a[0]) + (a[1]-z[1])*(b[1]-a[1])));
        if(turn > 0.6) this.seg(L(lo, ...a), L(hi, ...a), edge);
      }
    }
  }

  /** Axis-aligned box from two opposite corners. */
  box(a, b, fill, edge){
    this.plate('z', a[2], b[2], [[[a[0],a[1]],[b[0],a[1]],[b[0],b[1]],[a[0],b[1]]]], fill, edge);
  }

  /** Solid of revolution. `profile` is [distance along dir, radius] pairs;
      an edge ring is drawn at every profile step listed in `rings`. */
  turned(at, dir, profile, n, fill, edge, rings = [0, profile.length - 1]){
    const l = Math.hypot(...dir), d = dir.map(v => v/l);
    const ref = Math.abs(d[2]) > 0.9 ? [1,0,0] : [0,0,1];
    let u = [d[1]*ref[2]-d[2]*ref[1], d[2]*ref[0]-d[0]*ref[2], d[0]*ref[1]-d[1]*ref[0]];
    const ul = Math.hypot(...u); u = u.map(v => v/ul);
    const w = [d[1]*u[2]-d[2]*u[1], d[2]*u[0]-d[0]*u[2], d[0]*u[1]-d[1]*u[0]];
    const rad = Array.from({ length:n }, (_, i) => {
      const a = i/n*Math.PI*2, c = Math.cos(a), s = Math.sin(a);
      return [u[0]*c + w[0]*s, u[1]*c + w[1]*s, u[2]*c + w[2]*s];
    });
    const pt = ([t, r], i) => rad[i].map((v, k) => at[k] + d[k]*t + v*r);
    for(let i=0;i<n;i++){
      const j = (i+1) % n;
      for(let k=0;k<profile.length-1;k++){
        const flat = profile[k][0] === profile[k+1][0];
        if(flat) this.quad(pt(profile[k],i), pt(profile[k],j), pt(profile[k+1],j), pt(profile[k+1],i), fill);
        else this.quad(pt(profile[k],i), pt(profile[k],j), pt(profile[k+1],j), pt(profile[k+1],i), fill, rad[i], rad[j]);
      }
      for(const e of [profile[0], profile[profile.length-1]])
        this.tri(at.map((v, k) => v + d[k]*e[0]), pt(e, i), pt(e, j), fill);
      if(edge) for(const k of rings) this.seg(pt(profile[k], i), pt(profile[k], j), edge);
    }
  }
  /** Plain cylinder along X between two X positions. */
  rod(x0, x1, y, z, r, n, fill, edge){
    this.turned([x0, y, z], [1,0,0], [[0,r],[x1 - x0,r]], n, fill, edge);
  }

  /** Ribbed roller along X; `twist` (radians) sweeps the ribs. */
  ribbed(x0, x1, y, z, rOut, rIn, ribs, twist, fill, edge){
    const n = ribs * 2;
    const at = (x, i, turn) => {
      const a = i/n*Math.PI*2 + turn, r = i % 2 ? rIn : rOut;
      return [x, y + Math.cos(a)*r, z + Math.sin(a)*r];
    };
    for(let i=0;i<n;i++){
      const a = at(x0, i, 0), b = at(x0, i+1, 0), c = at(x1, i+1, twist), d = at(x1, i, twist);
      this.quad(a, b, c, d, fill);
      this.tri([x0, y, z], a, b, fill);
      this.tri([x1, y, z], c, d, fill);
      this.seg(a, b, edge); this.seg(d, c, edge);
      if(i % 2 === 0) this.seg(a, d, edge);
    }
  }
}

/* ------------------------------------------------ sub-assemblies */

/** One mecanum drive pod: 11 barrel rollers at 45° between two lobed
    plates, with its ring gear outboard and motor inboard. `out` is +1 on
    the right of the robot; `lean` sets which way the rollers sweep. */
function drivePod(M, cx, cy, cz, out, lean){
  const N = 11, R = 52;
  for(const x of [-17.5, 17.5]){
    const lobes = [];
    for(let i=0;i<N*4;i++){
      const a = i/(N*4)*Math.PI*2 + Math.PI/2, k = i % 4;
      const r = k === 0 ? 49 : k === 2 ? 38 : 45;
      lobes.push([cy + Math.cos(a)*r, cz + Math.sin(a)*r]);
    }
    M.plate('x', cx + x - 1.5, cx + x + 1.5, [lobes], PLATE, STEEL);
  }
  M.rod(cx - 16, cx + 16, cy, cz, 34, 20, BLACK, null);
  for(let i=0;i<N;i++){
    const a = i/N*Math.PI*2 + Math.PI/2, c = Math.cos(a), s = Math.sin(a);
    const dir = [Math.SQRT1_2, -s*lean*Math.SQRT1_2, c*lean*Math.SQRT1_2];
    const half = 20;
    const at = [cx - dir[0]*half, cy + c*(R - 8) - dir[1]*half, cz + s*(R - 8) - dir[2]*half];
    // the middle of each barrel is what touches the floor
    M.turned(at, dir, [[0,4.6],[10,7],[20,8],[30,7],[40,4.6]], 8, RUBBER, MOSS, [0,2,4]);
  }
  // ring gear and drive plate, seen through the outer side plate
  const face = cx + out * 19;
  M.turned([face, cy, cz], [out,0,0], [[0,37],[6,37]], 28, BLACK, STEEL);
  for(const r of [26, 9]) M.loop(ringPts(cy, cz, r, 20).map(([y, z]) => [face + out*6.3, y, z]), STEEL);
  // motor, reaching in towards the middle of the robot
  const m0 = cx - out * 19;
  M.turned([m0, cy, cz], [-out,0,0], [[0,22],[20,22],[20,18.5],[56,18.5]], 20, BLACK, STEEL, [0,1,3]);
}

/** goBILDA Yellow Jacket: black encoder end, yellow gearbox, grey can.
    `dir` points out of the shaft end and `at` is the back of the motor. */
function yellowJacket(M, at, dir, back, gear, can, shaft){
  const step = (t) => at.map((v, k) => v + dir[k]*t);
  M.turned(step(0), dir, [[0,16],[4,18.5],[back,18.5]], 22, BLACK, STEEL);
  M.turned(step(back), dir, [[0,18.7],[gear,18.7]], 22, YELLOW, AMBER_E);
  M.turned(step(back + gear), dir, [[0,18.5],[can,18.5]], 22, METAL, STEEL);
  M.turned(step(back + gear + can), dir, [[0,4],[shaft,4]], 8, METAL, STEEL);
}

/** Transfer wheel: a hex hub on the shaft with three pegs around it, each
    carrying a length of surgical tubing. The tubing is what grips the game
    piece; it bends back as the wheel turns. */
function tubingWheel(M, x, y, z){
  M.turned([x - 7, y, z], [1,0,0], [[0,11],[14,11]], 6, NAVY, CYAN);
  for(let i=0;i<3;i++){
    const a = i/3*Math.PI*2;
    let at = [x, y + Math.cos(a)*9, z + Math.sin(a)*9], bend = a;
    for(const [len, turn, rings] of [[14, 0, [0]], [7, 0.32, []], [7, 0.34, [1]]]){
      bend += turn;
      const dir = [0, Math.cos(bend), Math.sin(bend)];
      M.turned(at, dir, [[0,4.4],[len,4.4]], 8, LATEX, AMBER_E, rings);
      at = at.map((v, k) => v + dir[k]*len*0.94);
    }
  }
}

/* just the letters the camera's front needs, as strokes on a 3 x 4 grid */
const GLYPH = {
  L:['0,4 0,0 2.4,0'], I:['0,4 0,0'], M:['0,0 0,4 1.6,1.6 3.2,4 3.2,0'], E:['2.4,4 0,4 0,0 2.4,0','0,2 2,2'],
  G:['2.8,3.3 2,4 .8,4 0,3 0,1 .8,0 2,0 2.8,.8 2.8,1.9 1.6,1.9'], H:['0,0 0,4','2.8,0 2.8,4','0,2 2.8,2'], T:['0,4 3,4','1.5,4 1.5,0']
};
const GLYPH_W = { L:2.4, I:0, M:3.2, E:2.4, G:2.8, H:2.8, T:3 };

/** Limelight 3A, bolted to the plate on top of the turret: 72.1 x 48.1 x
    17 mm, on the 64 x 40 mm holes the plate is drilled for. The plate leans
    back 30 degrees, so everything is placed in the plate's own axes: `a`
    across the robot, `b` up the plate, `c` out from its front face. */
function limelight(M){
  const [ox, oy, oz] = [-57, 216.6, 368.4];        // centre of the bolt pattern
  const up = [0.5, 0.866], out = [-0.866, 0.5];
  const at = (c, a, b) => [ox + a, oy + up[0]*b + out[0]*c, oz + up[1]*b + out[1]*c];
  const dir = [0, ...out], W = 36.05, H = 24.05, C = 4;

  const body = [];
  for(const [cx, cy, a0] of [[W-C,H-C,0],[C-W,H-C,1],[C-W,C-H,2],[W-C,C-H,3]])
    for(let i=0;i<=4;i++){
      const a = (a0 + i/4) * Math.PI/2;
      body.push([cx + Math.cos(a)*C, cy + Math.sin(a)*C]);
    }
  const bolts = [[-32,-20],[32,-20],[32,20],[-32,20]].map(([a, b]) => ringPts(a, b, 2.5, 10));
  M.plate(at, 0, 15, [body, ...bolts], GLASS, LIME);

  M.turned(at(15, 0, 5), dir, [[0,8.2],[2,8.2]], 24, BLACK, LIME);
  M.turned(at(17, 0, 5), dir, [[0,4.6],[0.4,4.6]], 18, GLASS, CYAN, [1]);
  for(const [a, b] of [[16,10],[16,0],[25,5]]) M.loop(ringPts(a, b, 1.5, 8).map(p => at(15.2, ...p)), CYAN);

  const size = 1.55, gap = 1.7;
  const text = [...'LIMELIGHT'];
  let x = -(text.reduce((w, ch) => w + GLYPH_W[ch], 0) + gap*(text.length - 1)) / 2;
  for(const ch of text){
    for(const stroke of GLYPH[ch]){
      const pts = stroke.split(' ').map(p => p.split(',').map(Number)).map(([u, v]) => at(15.3, (x + u)*size, -16 + v*size));
      for(let i=1;i<pts.length;i++) M.seg(pts[i-1], pts[i], WHITE);
    }
    x += GLYPH_W[ch] + gap;
  }
}

/** REV hub: a flat case with rows of ports along its top and bottom edges. */
function hub(M, x0, x1, fill){
  const [y0, y1, z0, z1] = [104, 246, 128, 230], mid = (x0 + x1) / 2;
  M.box([x0, y0, z0], [x1, y1, z1], fill, CYAN);
  for(let i=0;i<6;i++) for(const z of [z0 - 3, z1])
    M.box([mid - 6, y0 + 12 + i*21, z], [mid + 6, y0 + 24 + i*21, z + 3], METAL, STEEL);
}

/* ------------------------------------------------ the robot */

export function buildRobot(){
  const M = new Mesh();

  /* ---- ground reference plane ---- */
  M.group(PART.GROUND, [0,0,0], 0);
  const G = 7, step = 1.9 / MM;
  for(let i=-G;i<=G;i++){
    const t = i*step, e = G*step;
    M.seg([MID_X - e, MID_Y + t, FLOOR_Z], [MID_X + e, MID_Y + t, FLOOR_Z], DIM);
    M.seg([MID_X + t, MID_Y - e, FLOOR_Z], [MID_X + t, MID_Y + e, FLOOR_Z], DIM);
  }

  /* ---- chassis: two pocketed plates per side with the wheels between ---- */
  const slide = (loops, dy) => loops.map(l => l.map(([y, z]) => [y + dy, z]));
  M.group(PART.CHASSIS, [1.1, 0, 0], 0.08);
  M.plate('x', 125, 127, INNER_SIDE, PLATE, CYAN);
  M.group(PART.CHASSIS, [-1.1, 0, 0], 0.10);
  M.plate('x', -218, -216, slide(INNER_SIDE, -2), PLATE, CYAN);
  M.group(PART.CHASSIS, [4.0, 0, 0], 0.40);
  M.plate('x', 173, 178, OUTER_SIDE, PLATE, CYAN);
  M.group(PART.CHASSIS, [-4.0, 0, 0], 0.43);
  M.plate('x', -266, -261, slide(OUTER_SIDE, -2), PLATE, CYAN);

  // back panel, and the two guards ahead of the front wheels
  M.group(PART.CHASSIS, [0, 0, -3.2], 0.46);
  M.plate('y', 295, 298, [[[-266,246],[173,246],[173,36],[-266,36]]], PANEL, CYAN);
  M.group(PART.CHASSIS, [2.55, 0, 1.4], 0.48);
  M.plate('y', -76, -71, [[[173,156],[127,156],[127,36],[173,36]]], METAL, CYAN);
  M.group(PART.CHASSIS, [-2.55, 0, 1.4], 0.48);
  M.plate('y', -79, -74, [[[-218,156],[-264,156],[-264,36],[-218,36]]], METAL, CYAN);

  // top deck
  M.group(PART.CHASSIS, [0, 1.7, 0], 0.56);
  M.plate('z', 246, 251, DECK, DECKING, CYAN);

  /* ---- drivetrain: four independent pods, each leaving by its own side ---- */
  [[146, 6, 78, 1, -1], [146, 198, 78, 1, 1], [-237, 4, 79, -1, 1], [-237, 196, 79, -1, -1]]
    .forEach(([x, y, z, out, lean], i) => {
      M.group(PART.DRIVE, [out * 2.55, 0, y < 100 ? 0.4 : -0.4], 0.18 + i*0.05);
      drivePod(M, x, y, z, out, lean);
    });

  /* ---- transfer: floor, curved ramp and the chute walls up to the turret ---- */
  M.group(PART.TRANSFER, [0, 0, 0], 0.13);
  const floor = [[-52,34],[-14,39],[8,49],[84,53],[100,54]];
  const ramp = [[11,52],[30,71],[52,79],[75,85],[97,95],[116,109],[132,128],[138,138],[144,149],[152,175],[155,198],[155,208],[155,247]];
  for(const path of [floor, ramp]) for(let i=0;i<path.length;i++){
    const [y, z] = path[i];
    if(i === 0 || i === path.length - 1) M.seg([-216, y, z], [123, y, z], STEEL);
    if(!i) continue;
    const [py, pz] = path[i-1];
    // the upper ramp has a window either side of the chute
    const spans = path === ramp && pz >= 138 && z <= 208
      ? [[-216,-191],[-121,36],[106,123]] : [[-216,123]];
    for(const [x0, x1] of spans) M.quad([x0, py, pz], [x1, py, pz], [x1, y, z], [x0, y, z], PLATE);
    if(spans.length > 1) for(const x of [-191, -121, 36, 106]) M.seg([x, py, pz], [x, y, z], CYAN);
    for(const x of [-216, 123]) M.seg([x, py, pz], [x, y, z], STEEL);
  }
  for(const [y, z] of [[138,138],[155,208]]) for(const [x0, x1] of [[-191,-121],[36,106]])
    M.seg([x0, y, z], [x1, y, z], CYAN);
  const wall = [[16,134],[46,145],[88,215],[88,247],[155,247],[155,198],[152,175],[144,149],[132,128],[116,109],[97,95],[75,85],[48,79]];
  M.plate('x', 4, 10, [wall], PLATE, STEEL);
  M.plate('x', -96, -90, [wall], PLATE, STEEL);
  // guides that funnel game pieces from the full width into the chute
  for(const [x0, x1] of [[10, 69], [-96, -154]]){
    const a = [x0,16,134], b = [x1,-23,111], c = [x1 + (x1-x0)*0.9,-46,38], d = [x0,48,79], e = [x1,11,53];
    M.tri(a, b, e, PLATE); M.tri(a, e, d, PLATE); M.tri(b, c, e, PLATE);
    M.seg(a, b, CYAN); M.seg(b, c, CYAN); M.seg(c, e, STEEL); M.seg(e, d, STEEL); M.seg(d, a, STEEL);
  }

  // two rows of surgical-tubing wheels on their shafts, belted to a motor each
  M.group(PART.TRANSFER, [0, 0.9, 1.7], 0.62);
  M.rod(-224, 153, -38.9, 162.6, 4, 8, METAL, STEEL);
  M.rod(-233, 145, 72.3, 192.6, 4, 8, METAL, STEEL);
  for(const x of [-112, -84, -54, -25, 2]) tubingWheel(M, x, -38.9, 162.6);
  for(const x of [-84, -54, -25]) tubingWheel(M, x, 72.3, 192.6);
  M.plate('x', -155, -146, [BELT_LEFT, inset(BELT_LEFT, 3)], RUBBER, STEEL);
  M.plate('x', 29, 38, [BELT_RIGHT, inset(BELT_RIGHT, 3)], RUBBER, STEEL);
  for(const [x, y, z] of [[-150.5,-37,163],[33.5,-40,161],[-150.5,16,197],[33.5,14,197]]) M.rod(x - 6, x + 6, y, z, 10, 14, METAL, STEEL);
  yellowJacket(M, [-270, 13, 206.5], [1,0,0], 34, 35, 27, 35);
  yellowJacket(M, [147, 15.5, 197.5], [-1,0,0], 35, 34, 27, 35);
  M.plate('x', 38, 47, [[[-6,176],[37,176],[37,219],[-6,219]]], ORANGE, AMBER_E);
  M.rod(-273, 105, 36.5, 31, 4, 8, METAL, STEEL);

  /* ---- intake: one full-width roller carried ahead of the frame ---- */
  M.group(PART.INTAKE, [0, 0, 3.2], 0.70);
  const [iy, iz] = [-113.5, 104.5];
  M.rod(-246, 132, iy, iz, 4, 8, METAL, STEEL);
  // the swept rollers either side push game pieces in towards the middle
  for(let i=0;i<5;i++) for(const [x, s] of [[-5 + i*25, 1], [-105 - i*25, -1]]){
    M.ribbed(x - 12, x - 0.5, iy, iz, 22.8, 18, 8,  s*0.36, RUBBER, MOSS);
    M.ribbed(x + 0.5, x + 12, iy, iz, 22.8, 18, 8, -s*0.36, RUBBER, MOSS);
  }
  for(const x of [-80, -55, -30])
    M.turned([x - 8, iy, iz], [1,0,0], [[0,20],[2,24],[14,24],[16,20]], 22, BLACK, CYAN, [0,1,2,3]);
  for(const x of [-189, 113]) M.rod(x - 7, x + 7, iy, iz, 7.5, 12, ORANGE, AMBER_E);

  /* ---- electronics: REV hubs in the side bays, battery beside the chute ---- */
  M.group(PART.ELECTRONICS, [-2.3, 2.7, -1.6], 0.50);
  hub(M, -260, -231, PANEL);
  M.group(PART.ELECTRONICS, [2.3, 2.7, -1.6], 0.52);
  hub(M, 112, 141, BLACK);
  M.group(PART.ELECTRONICS, [0.4, 0, -2.0], 0.54);
  M.box([46, 179, 96], [110, 238, 231], BLACK, CYAN);
  M.box([43, 179, 96], [46, 238, 231], METAL, STEEL);

  /* ---- turret: geared slewing ring, cheeks, and the motor that turns it ---- */
  M.group(PART.TURRET, [0, 2.5, 0], 0.76);
  M.plate('z', 251, 254, [BEARING[0], BEARING[1]], PLATE, STEEL);
  const teeth = [];
  for(let i=0;i<105*2;i++){
    const a = i/210*Math.PI*2, r = i % 2 ? 69 : 66.4;
    teeth.push([-57 + Math.cos(a)*r, 118.5 + Math.sin(a)*r]);
  }
  M.plate('z', 255, 262, [teeth, ringPts(-57, 118.5, 48, 40)], BLACK, STEEL);
  const pinion = [];
  for(let i=0;i<76;i++){
    const a = i/76*Math.PI*2, r = i % 2 ? 26.5 : 24;
    pinion.push([10.5 + Math.cos(a)*r, 186.5 + Math.sin(a)*r]);
  }
  M.plate('z', 255, 261, [pinion], BLACK, CYAN);
  yellowJacket(M, [10.5, 186.5, 130], [0,0,1], 35, 34, 27, 35);

  M.group(PART.TURRET, [0, 3.3, 0], 0.80);
  M.plate('x', 0, 3, TURRET_CHEEK, PLATE, CYAN);
  M.plate('x', -118, -115, TURRET_CHEEK, PLATE, CYAN);
  M.plate('x', -115, 0, [[[52,262],[66,262],[60,281],[49,271]]], METAL, CYAN);

  /* ---- shooter: one flywheel between the cheeks ---- */
  M.group(PART.SHOOTER, [0, 3.3, 0], 0.86);
  const [fy, fz] = [163, 302];
  M.turned([-76, fy, fz], [1,0,0], [[0,30],[0,36],[32,36],[32,30]], 40, RUBBER, LIME, [0,1,2,3]);
  for(const x of [-76.4, -43.6]){
    M.loop(ringPts(fy, fz, 12, 16).map(([y, z]) => [x, y, z]), LIME);
    for(const [y, z] of ringPts(fy, fz, 1, 6)) M.seg(
      [x, fy + (y-fy)*12, fz + (z-fz)*12], [x, fy + (y-fy)*30, fz + (z-fz)*30], LIME);
  }
  M.rod(-118, 6, fy, fz, 4, 8, METAL, STEEL);
  // flywheel motor, hung off the left cheek
  yellowJacket(M, [-197, 163, 326], [1,0,0], 36, 34, 6, 38);

  /* ---- vision: the leaning plate on top of the turret holds a Limelight ---- */
  M.group(PART.TURRET, [0, 3.7, 0], 0.88);
  M.plate('x', -109, -5, [[[202,344],[231,393],[235,391],[207,341]]], PANEL, CYAN);
  for(const x of [-109, -37]){
    M.plate('x', x, x + 32, [[[179,349],[208,332],[225,362],[222,364],[206,336.5],[180.5,351.5]]], BLACK, CYAN);
    for(const e of [x, x + 29.5]) M.plate('x', e, e + 2.5, [[[181,350],[207,335],[222,361]]], BLACK, STEEL);
    // mounting block below each bracket, square to it
    const hx = x === -109 ? -115 : -43, u = [0.866, -0.5], v = [0.5, 0.866];
    const q = (a, b) => [184.5 + u[0]*a + v[0]*b, 339 + u[1]*a + v[1]*b];
    M.plate('x', hx, hx + 43, [[q(-20,-7), q(20,-7), q(20,7), q(-20,7)]], BLACK, STEEL);
  }
  // counted as electronics, so it lights up with the Software subteam
  M.group(PART.ELECTRONICS, [0, 4.0, 0.8], 0.92);
  limelight(M);

  return {
    /** interleaved: position 3, normal 3, colour 3, order, part, drift 3 */
    faces: new Float32Array(M.face),
    lines: new Float32Array(M.line),
    stride: 14,
    /** label anchors, keyed to the part they describe; `drift` matches the
        group the label points at so it travels with it. A part that appears
        more than once lists `spots`, and the label takes the nearest one */
    anchors: [
      { pos:P(3, 120, 280),     drift:[0, 3.3, 0],       label:'Turret',    value:'flywheel shooter', part:PART.TURRET },
      { pos:P(-21, 204, 376),   drift:[0, 4.0, 0.8],     label:'Limelight', value:'vision',           part:PART.ELECTRONICS },
      { pos:P(40, -39, 163),    drift:[0, 0.9, 1.7],     label:'Transfer',  value:'surgical tubing',  part:PART.TRANSFER },
      { pos:P(119, -113, 104),  drift:[0, 0, 3.2],       label:'Intake',    value:'full width',       part:PART.INTAKE },
      { spots:[[165, 6, 1, 0.4], [165, 198, 1, -0.4], [-256, 4, -1, 0.4], [-256, 196, -1, -0.4]]
          .map(([x, y, out, dz]) => ({ pos:P(x, y, 100), drift:[out*2.55, 0, dz] })),
        label:'Mecanum',   value:'×4',               part:PART.DRIVE },
      { spots:[[126, 1], [-245, -1]].map(([x, out]) => ({ pos:P(x, 175, 230), drift:[out*2.3, 2.7, -1.6] })),
        label:'Hubs',      value:'REV',              part:PART.ELECTRONICS }
    ]
  };
}
