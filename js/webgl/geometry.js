/* ============================================================
   geometry.js — the robot, straight from our V3 CAD.

   The shapes come out of the Onshape assembly ("Robot Beta 1")
   already thinned down and packed into assets/robot-v3.bin; this
   file unpacks them and says how they look and how they come apart.
   Nothing about a part's shape lives here — only its finish, the
   subteam it belongs to, and where it drifts in the exploded view.

   Two things differ from the CAD on purpose: the right outer plate
   follows the plates we actually ordered, and the Limelight and
   surgical tubing are added because the CAD leaves them out.
   ============================================================ */

import { hexToRgb } from './gl.js';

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

/* Finishes: [face colour, shine 0–1, edge colour, edge strength 0–1].
   The CAD's own part colours were never set with care, so these are
   ours: matte carbon, steel and rubber, with the site's lime and cyan
   kept for the parts worth noticing. Strength 0 draws no edges. */
const LOOK = {
  carbon:   ['#39424f', .30, '#5cc8ff', .62],
  print:    ['#465365', .18, '#5cc8ff', .34],
  alu:      ['#93a3b8', .75, '#5cc8ff', .16],
  black:    ['#2c333e', .55, '#5cc8ff', .34],
  can:      ['#6d7a8c', .80, '#5cc8ff', .20],
  plastic:  ['#262d38', .35, '#5cc8ff', .22],
  rubber:   ['#20252d', .12, '#5cc8ff', 0],
  ring:     ['#b5ee35', .45, '#e2ff8a', .35],
  hub3:     ['#2f7fb0', .40, '#5cc8ff', .35],
  tube:     ['#c6ff3d', .35, '#e2ff8a', .25],
  pcb:      ['#12324a', .30, '#5cc8ff', .10],
  conn:     ['#c3cedd', .20, '#5cc8ff', 0],
  hubcase:  ['#24405c', .35, '#5cc8ff', .34],
  limebody: ['#1a1f27', .45, '#c6ff3d', .60],
  glass:    ['#0e2230', .95, '#c6ff3d', .60],
  lens:     ['#5cc8ff', .95, '#5cc8ff', .60],
  ground:   ['#000000', 0,   '#16324f', 1]
};

/* Sub-assemblies: [subteam part, drift when exploded, order it appears in].
   Drift is in scene units: x towards the robot's left, y up, z forwards. */
const GROUP = {
  core:      [PART.TRANSFER,    [0, 0, 0],         .10],
  innerL:    [PART.CHASSIS,     [ .95, 0, 0],      .06],
  innerR:    [PART.CHASSIS,     [-.95, 0, 0],      .08],
  podLF:     [PART.DRIVE,       [ 2.1, 0,  .35],   .18],
  podLB:     [PART.DRIVE,       [ 2.1, 0, -.35],   .22],
  podRF:     [PART.DRIVE,       [-2.1, 0,  .35],   .26],
  podRB:     [PART.DRIVE,       [-2.1, 0, -.35],   .30],
  guardL:    [PART.CHASSIS,     [ 2.1, 0, 1.2],    .36],
  guardR:    [PART.CHASSIS,     [-2.1, 0, 1.2],    .36],
  outerL:    [PART.CHASSIS,     [ 3.3, 0, 0],      .42],
  outerR:    [PART.CHASSIS,     [-3.3, 0, 0],      .45],
  back:      [PART.CHASSIS,     [0, 0, -2.6],      .48],
  hubL:      [PART.ELECTRONICS, [ 1.9, 2.3, -1.3], .51],
  hubR:      [PART.ELECTRONICS, [-1.9, 2.3, -1.3], .53],
  battery:   [PART.ELECTRONICS, [ .35, 0, -1.7],   .55],
  transfer:  [PART.TRANSFER,    [0, .75, 1.4],     .60],
  intake:    [PART.INTAKE,      [0, 0, 2.6],       .66],
  deck:      [PART.CHASSIS,     [0, 1.4, 0],       .71],
  servo:     [PART.TRANSFER,    [0, 1.4, 0],       .69],
  ring:      [PART.TURRET,      [0, 2.1, 0],       .76],
  turret:    [PART.TURRET,      [0, 2.8, 0],       .81],
  shooter:   [PART.SHOOTER,     [0, 2.8, 0],       .85],
  limelight: [PART.ELECTRONICS, [0, 3.3, .35],     .90],
  ground:    [PART.GROUND,      [0, 0, 0],         0]
};

/* CAD frame -> scene. In the CAD, +X is the robot's left, +Y runs from the
   intake to the back, and Z is up with the wheels touching down at Z = 22.
   The scene wants y up and the intake towards +z, centred on the frame.
   One scene unit is 48 mm, so the robot is ~9.3 units across — the scale the
   camera poses in scene.js are tuned for. Vertices are held in hundredths of
   a millimetre, which fits the whole robot in 16 bits. */
const MM = 1 / 48, FINE = 100;
const MID_X = -45.5, MID_Y = 85, FLOOR_Z = 22, LIFT = 250;
export const UNIT = MM / FINE;                   // stored step -> scene units
export const BASE_Y = LIFT * MM;                 // height of the stored origin
const P = (x, y, z) => [(x - MID_X) * MM, (z - FLOOR_Z) * MM, (MID_Y - y) * MM];

/* ------------------------------------------------ unpacking */

async function fetchBytes(url){
  const res = await fetch(url);
  if(!res.ok) throw new Error(`robot model: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // gzipped on disk; some servers will already have unwrapped it for us
  if(bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  const plain = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(plain).arrayBuffer());
}

/** Reads the packed streams back in the order they were written. Numbers are
    stored as differences from the one before, low bytes and high bytes apart. */
function reader(bytes, at){
  return {
    wide(n){
      const out = new Int32Array(n);
      for(let i=0, p=0; i<n; i++){
        const z = bytes[at + i] | bytes[at + n + i] << 8;
        out[i] = p = (p + ((z >> 1) ^ -(z & 1))) << 16 >> 16;
      }
      at += n * 2;
      return out;
    },
    narrow(n){
      const out = new Uint8Array(n);
      for(let i=0, p=0; i<n; i++) out[i] = p = (p + bytes[at + i]) & 255;
      at += n;
      return out;
    }
  };
}

/**
 * Fetch the robot and lay every part out in place.
 *
 * Vertex layout, 12 bytes: position int16 x3, group uint8, finish uint8,
 * normal int8 x3, openness uint8 (how much light reaches that spot).
 */
export async function loadRobot(url){
  const bytes = await fetchBytes(url);
  const headLen = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + headLen)));

  const read = reader(bytes, 4 + headLen);
  const meshes = head.meshes.map(([v, i, e]) => ({
    x: read.wide(v), y: read.wide(v), z: read.wide(v),
    nx: read.narrow(v), ny: read.narrow(v), nz: read.narrow(v), ao: read.narrow(v),
    tri: read.wide(i), edge: read.wide(e)
  }));

  const groupNames = Object.keys(GROUP), lookNames = Object.keys(LOOK);
  const groupId = head.groups.map(g => groupNames.indexOf(g));
  const lookId = head.mats.map(m => lookNames.indexOf(m));
  const hasEdges = head.mats.map(m => LOOK[m][3] > 0);

  const G = 7, gridVerts = (G*2 + 1) * 4;
  let verts = gridVerts, tris = 0, edges = gridVerts;
  for(const p of head.parts){
    const m = meshes[p[0]];
    verts += m.x.length; tris += m.tri.length;
    if(hasEdges[p[2]]) edges += m.edge.length;
  }

  const buf = new ArrayBuffer(verts * 12);
  const pos = new Int16Array(buf), tag = new Uint8Array(buf), nrm = new Int8Array(buf);
  const faces = new Uint32Array(tris), lines = new Uint32Array(edges);
  let v = 0, f = 0, l = 0;

  /* ground reference plane */
  const put = (x, y, z) => {
    pos[v*6] = x; pos[v*6+1] = y; pos[v*6+2] = z;
    tag[v*12+6] = groupNames.indexOf('ground'); tag[v*12+7] = lookNames.indexOf('ground');
    lines[l++] = v++;
  };
  const cell = 91.2 * FINE / 2, down = -LIFT * FINE;
  for(let i=-G;i<=G;i++){
    put(-G*cell, down, i*cell); put(G*cell, down, i*cell);
    put(i*cell, down, -G*cell); put(i*cell, down, G*cell);
  }

  /* every placed part: turn, move, swap to scene axes */
  for(const [mesh, group, look, tx, ty, tz, a, b, c, d, e, g, h, i, j] of head.parts){
    const m = meshes[mesh], n = m.x.length, first = v, s = head.step;
    for(let k=0;k<n;k++, v++){
      const x = m.x[k]*s, y = m.y[k]*s, z = m.z[k]*s;
      pos[v*6]   = (a*x + b*y + c*z + tx - MID_X) * FINE;
      pos[v*6+1] = (h*x + i*y + j*z + tz - FLOOR_Z - LIFT) * FINE;
      pos[v*6+2] = (MID_Y - (d*x + e*y + g*z + ty)) * FINE;
      const nx = m.nx[k] << 24 >> 24, ny = m.ny[k] << 24 >> 24, nz = m.nz[k] << 24 >> 24;
      nrm[v*12+8]  = a*nx + b*ny + c*nz;
      nrm[v*12+9]  = h*nx + i*ny + j*nz;
      nrm[v*12+10] = -(d*nx + e*ny + g*nz);
      tag[v*12+6] = groupId[group]; tag[v*12+7] = lookId[look]; tag[v*12+11] = m.ao[k];
    }
    for(const q of m.tri) faces[f++] = first + (q & 65535);
    if(hasEdges[look]) for(const q of m.edge) lines[l++] = first + (q & 65535);
  }

  /* per-group and per-finish tables, handed to the shader as uniforms */
  const drift = new Float32Array(groupNames.flatMap(g => [...GROUP[g][1], GROUP[g][2]]));
  const owner = new Float32Array(groupNames.map(g => GROUP[g][0]));
  const face = new Float32Array(lookNames.flatMap(n => [...hexToRgb(LOOK[n][0]), LOOK[n][1]]));
  const edge = new Float32Array(lookNames.flatMap(n => [...hexToRgb(LOOK[n][2]), LOOK[n][3]]));

  const label = (group, spot, name, value) => ({ spots:[].concat(spot), label:name, value });
  const at = (group, x, y, z) => ({ pos:P(x, y, z), drift:GROUP[group][1] });
  return {
    vertices: buf, stride: 12, faces, lines,
    tables: { drift, owner, face, edge },
    groups: groupNames.length, looks: lookNames.length,
    /** label anchors in CAD millimetres. A part that appears more than once
        lists every spot, and the label takes whichever is nearest */
    anchors: [
      label('turret',    at('turret', 3, 120, 300),       'Turret',    'flywheel shooter'),
      label('limelight', at('limelight', -57, 202, 377),  'Limelight', 'vision'),
      label('transfer',  at('transfer', 2, -52, 172),     'Transfer',  'surgical tubing'),
      label('intake',    at('intake', 95, -125, 108),     'Intake',    'full width'),
      label('drive',     [at('podLF', 160, 6, 118), at('podLB', 160, 198, 118), at('podRF', -252, 4, 118), at('podRB', -252, 196, 118)], 'Mecanum', '×4'),
      label('hubs',      [at('hubL', 128, 175, 228), at('hubR', -246, 175, 228)], 'Hubs', 'REV')
    ]
  };
}
