/* ============================================================
   scene.js — one persistent 3D scene behind the entire page.

   Rather than dropping a separate canvas into each section,
   the whole site shares a single fixed canvas. Scrolling flies
   the camera and drives the robot: it hangs in the hero, pulls
   apart into an exploded view through the robot chapter, then
   reassembles and recedes. Subsystems light up on demand.

   Two passes:
     1. the ambient vector field (additive lines, no depth)
     2. the robot: a depth-only pass, then shaded faces, then edges.
        Laying depth down first is what lets the whole machine fade
        as one object instead of showing its insides when it ghosts.

   The robot's geometry is a file (see geometry.js), so it arrives a
   moment after the field does and assembles itself when it lands.
   ============================================================ */

import { getContext, createProgram, createBuffer, bindAttrib, resizeToDisplay, hexToRgb } from './gl.js';
import { perspective, multiply, translation, rotationX, rotationY, transformPoint } from './m4.js';
import { loadRobot, UNIT, BASE_Y } from './geometry.js';

const ROBOT_URL = new URL('../../assets/robot-v3.bin', import.meta.url);

/* ------------------------------------------------------------ field */
const FIELD_VS = `
precision highp float;
attribute vec3 aCell;
attribute vec2 aMeta;

uniform mat4  uProj;
uniform float uTime, uAspect, uTanHalf, uCamZ, uZBack, uZSpan, uLen, uSpread, uFade;
uniform vec2  uMouse;
uniform float uPointer;

varying float vAlpha;
varying float vMix;

vec3 flow(vec3 p, float t){
  float a = sin(p.x * 0.58 + t * 0.32) + cos(p.z * 0.26 - t * 0.21);
  float b = cos(p.y * 0.54 - t * 0.27) + sin(p.x * 0.29 + t * 0.17);
  float c = sin(p.z * 0.41 + t * 0.24) + cos(p.y * 0.33 + t * 0.19);
  return normalize(vec3(a, b, c) + vec3(1e-5));
}

void main(){
  float role = aMeta.x, seed = aMeta.y;

  float t = fract(aCell.z + uTime * 0.021);
  float z = uZBack + t * uZSpan;
  float dist = uCamZ - z;
  float halfH = dist * uTanHalf * uSpread;
  vec2 cell = aCell.xy + vec2(seed - 0.5, fract(seed * 7.31) - 0.5) * 0.05;
  vec3 p = vec3(cell.x * halfH * uAspect, cell.y * halfH, z);

  // Cursor attraction, modelled on the flat original: a local pool of
  // attention rather than a field-wide pull. Two things keep it calm —
  // a tight radius, and the depth weight below, which limits the
  // response to the front layers. Letting all ~9 depth planes converge
  // on one point is what made this read as a vortex instead of a field.
  // (No backticks in here — this whole shader is a JS template literal.)
  vec2  scr  = vec2((cell.x - uMouse.x) * uAspect, cell.y - uMouse.y);
  float near = smoothstep(0.28, 0.86, t);
  float infl = uPointer * smoothstep(0.38, 0.0, length(scr)) * near;

  vec3 dir   = flow(p, uTime);
  vec3 toCur = normalize(vec3(-scr.x, -scr.y, 0.0) + vec3(1e-5));
  dir = normalize(mix(dir, toCur, infl * 0.9) + vec3(1e-6));

  float len = uLen * dist * (0.7 + 0.6 * seed) * (1.0 + 0.28 * infl);
  vec3 tip = p + dir * len;
  vec3 viewDir = normalize(vec3(0.0, 0.0, uCamZ) - p);
  vec3 cr = cross(dir, viewDir);
  float crl = length(cr);
  vec3 perp = crl > 0.001 ? cr / crl : vec3(1.0, 0.0, 0.0);

  vec3 pos;
  if      (role < 0.5) pos = p;
  else if (role < 2.5) pos = tip;
  else if (role < 3.5) pos = tip - dir * len * 0.28 + perp * len * 0.15;
  else if (role < 4.5) pos = tip;
  else                 pos = tip - dir * len * 0.28 - perp * len * 0.15;

  gl_Position = uProj * vec4(pos.x, pos.y, pos.z - uCamZ, 1.0);

  float fog   = 1.0 - smoothstep(uZSpan * 0.28, uZSpan * 1.02, dist);
  float birth = smoothstep(0.0, 0.15, t);
  float death = 1.0 - smoothstep(0.82, 1.0, t);

  // ease the field off behind the headline so type stays legible,
  // but only gently — over-damping this made it vanish entirely
  float r = length(vec2(cell.x * uAspect * 0.55, cell.y));
  float ring = mix(0.28, 1.0, smoothstep(0.08, 0.9, r));

  // most arrows sit quiet and a few carry weight; a uniform field
  // reads as noise rather than as something being measured
  float pop = 0.3 + 1.5 * seed * seed;

  // a modest lift near the cursor, not the spotlight it was before
  vAlpha = 0.62 * (1.0 + 0.70 * infl) * fog * birth * death * ring * pop * uFade;

  // a scattered minority is tinted lime regardless of the pointer, so
  // the brand reads in the field and the cursor isn't the only hot spot
  vMix   = max(smoothstep(0.86, 1.0, seed) * 0.85, infl * 0.7);
}
`;

const FIELD_FS = `
precision mediump float;
uniform vec3 uColorA, uColorB;
varying float vAlpha;
varying float vMix;
void main(){
  vec3 c = mix(uColorA, uColorB, clamp(vMix, 0.0, 1.0));
  gl_FragColor = vec4(c * vAlpha, vAlpha);
}
`;

/* ------------------------------------------------------------ robot */
/* GROUPS and LOOKS are filled in with the sizes of the tables in geometry.js */
const ROBOT_VS = `
precision highp float;
attribute vec3  aPos, aNrm;
attribute float aGroup, aLook, aOpen;

uniform mat4  uMVP, uView;
uniform vec4  uDrift[GROUPS];   // xyz drift, w order it appears in
uniform float uOwner[GROUPS];   // which subteam part it belongs to
uniform vec4  uFace[LOOKS];     // rgb, shine
uniform vec4  uEdge[LOOKS];     // rgb, strength
uniform vec2  uPlace;           // stored step size, height of the stored origin
uniform float uBuild, uExplode, uHighlight, uCamDist, uGhost, uHlMix, uLines, uLineFade;
uniform vec3  uFlash;

varying vec4 vCol;              // rgb, shine for faces or alpha for edges
varying vec3 vNrm, vEye;
varying vec3 vMix;              // openness, depth fade, spotlight tint

void main(){
  int g = int(aGroup + 0.5), k = int(aLook + 0.5);
  vec4 drift = uDrift[g];
  float edge = uBuild - drift.w;
  vNrm = vec3(0.0); vEye = vec3(0.0); vMix = vec3(0.0); vCol = vec4(0.0);
  if(edge < 0.0){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }

  // Each part carries its own exploded offset, and settles in from a little
  // way along it as the machine builds itself. The ground plane has none.
  // The last part appears at 0.90, so this has to be over within 0.10.
  float settle = 1.0 - smoothstep(0.0, 0.10, edge);
  vec4 p = vec4(aPos * uPlace.x + vec3(0.0, uPlace.y, 0.0) + drift.xyz * (uExplode + settle * 0.5), 1.0);
  vec4 clip = uMVP * p;
  gl_Position = clip;

  // only the back of the machine falls away, and not by much
  float depth = clamp((clip.w - uCamDist * 0.86) / (uCamDist * 0.42), 0.0, 1.0);
  float fade  = mix(1.0, 0.55, depth);

  // Subsystem spotlight. uHlMix scopes it to the team chapter — applied
  // globally it would dim the whole machine everywhere else on the page.
  float tint = 0.0;
  if(uHighlight >= 0.0 && uHlMix > 0.001){
    float on = step(abs(uOwner[g] - uHighlight), 0.5);
    fade *= mix(1.0, mix(0.16, 1.0, on), uHlMix);
    tint = on * uHlMix;
  }

  if(uLines > 0.5){
    vec4 e = uEdge[k];
    float a = e.a * uLineFade * fade * uGhost * smoothstep(0.0, 0.06, edge);
    if(uOwner[g] < 0.5) a *= 0.5;            // ground plane always recedes
    vCol = vec4(mix(e.rgb, uFlash, max(tint * 0.75, settle)), min(1.0, a * (1.0 + 0.5 * tint)));
    return;
  }
  vCol = uFace[k];
  vNrm = (uView * vec4(aNrm, 0.0)).xyz;
  vEye = -(uView * p).xyz;
  // with the parts spread apart, light reaches what used to be buried
  vMix = vec3(mix(aOpen, 1.0, uExplode * 0.45), fade, max(tint * 0.30, settle * 0.35));
}
`;

const ROBOT_FS = `
precision highp float;
uniform float uLines, uGhost;
uniform vec3  uFlash;
varying vec4 vCol;
varying vec3 vNrm, vEye;
varying vec3 vMix;

void main(){
  if(uLines > 0.5){ gl_FragColor = vec4(vCol.rgb * vCol.a, vCol.a); return; }

  // The lights belong to the camera, not the robot, so it reads clearly at
  // every angle it turns through. A few thin parts are open on one side;
  // there the normal is turned to face us rather than left dark.
  vec3 n = normalize(vNrm), v = normalize(vEye);
  float nv = dot(n, v);
  if(nv < 0.0){ n = -n; nv = -nv; }

  vec3 keyDir = normalize(vec3(-0.42, 0.78, 0.62));
  float open = vMix.x;
  float key  = max(dot(n, keyDir), 0.0);
  float side = max(dot(n, normalize(vec3(0.85, 0.12, 0.45))), 0.0);
  float sky  = 0.5 + 0.5 * n.y;

  vec3 light = mix(vec3(0.10, 0.13, 0.19), vec3(0.46, 0.52, 0.62), sky) * open
             + vec3(1.34, 1.30, 1.24) * key * mix(0.55, 1.0, open)
             + vec3(0.20, 0.34, 0.48) * side * open;

  float shine = vCol.a;
  vec3  albedo = vCol.rgb * vCol.rgb;        // rough sRGB to linear and back
  float spec = pow(max(dot(n, normalize(keyDir + v)), 0.0), mix(10.0, 60.0, shine)) * shine * open;
  float rim  = pow(1.0 - nv, 3.0) * open;    // keeps black parts off a black page

  vec3 c = albedo * light
         + vec3(0.55, 0.62, 0.70) * spec * 0.55
         + vec3(0.06, 0.17, 0.26) * rim
         + uFlash * uFlash * vMix.z * (0.18 + 0.55 * key * open);
  gl_FragColor = vec4(sqrt(c) * vMix.y * uGhost, uGhost);
}
`;

/* ------------------------------------------------------------ helpers */
const clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
const lerp = (a, b, t) => a + (b - a) * t;
function smoothstep(e0, e1, x){
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

const FOV = 42 * Math.PI / 180;
const CENTRE_Y = 3.4;      // height the robot turns about, in scene units

export function initScene(canvas, opts = {}){
  const { reduceMotion = false, calloutHost = null } = opts;

  const gl = getContext(canvas, { antialias: true, depth: true });
  if(!gl) return null;

  let fieldProg;
  try{
    fieldProg = createProgram(gl, FIELD_VS, FIELD_FS);
  }catch(err){
    console.warn('[scene] shader failed:', err.message);
    return null;
  }

  /* ---------------- field lattice ---------------- */
  const small = window.matchMedia('(max-width: 760px)').matches;
  const NX = small ? 14 : 22, NY = small ? 10 : 13, NZ = small ? 6 : 9;
  const arrows = NX * NY * NZ, fieldVerts = arrows * 6;
  const cells = new Float32Array(fieldVerts * 3);
  const metas = new Float32Array(fieldVerts * 2);

  let v = 0;
  for(let iz=0; iz<NZ; iz++) for(let iy=0; iy<NY; iy++) for(let ix=0; ix<NX; ix++){
    const u = NX > 1 ? (ix/(NX-1))*2 - 1 : 0;
    const w = NY > 1 ? (iy/(NY-1))*2 - 1 : 0;
    const layer = (iz + ((ix*0.37 + iy*0.19) % 1)) / NZ;
    const seed = Math.random();
    for(let r=0; r<6; r++){
      cells[v*3] = u; cells[v*3+1] = w; cells[v*3+2] = layer;
      metas[v*2] = r; metas[v*2+1] = seed;
      v++;
    }
  }
  const cellBuf = createBuffer(gl, cells);
  const metaBuf = createBuffer(gl, metas);

  /* ---------------- robot ---------------- */
  // null until the model has arrived; the page is complete without it
  let robot = null, callouts = [];
  const ready = loadRobot(ROBOT_URL).then(geo => {
    if(!gl.getExtension('OES_element_index_uint')) throw new Error('32-bit indices unsupported');
    const sized = (src) => src.replace(/GROUPS/g, geo.groups).replace(/LOOKS/g, geo.looks);
    const { program, attribs, uniforms } = createProgram(gl, sized(ROBOT_VS), sized(ROBOT_FS));

    gl.useProgram(program);
    gl.uniform4fv(uniforms.uDrift, geo.tables.drift);
    gl.uniform1fv(uniforms.uOwner, geo.tables.owner);
    gl.uniform4fv(uniforms.uFace, geo.tables.face);
    gl.uniform4fv(uniforms.uEdge, geo.tables.edge);
    gl.uniform2f(uniforms.uPlace, UNIT, BASE_Y);

    const indices = (data) => {
      const id = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, id);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data, gl.STATIC_DRAW);
      return { id, count: data.length };
    };
    robot = {
      program, attribs, uniforms, stride: geo.stride,
      verts: createBuffer(gl, geo.vertices),
      faces: indices(geo.faces), lines: indices(geo.lines)
    };
    if(calloutHost) callouts = geo.anchors.map(a => {
      const el = document.createElement('div');
      el.className = 'callout';
      el.innerHTML = `<span class="pip"></span><span class="txt">${a.label} <b>${a.value}</b></span>`;
      calloutHost.appendChild(el);
      return { ...a, el };
    });
    buildTarget = 1;
  });
  ready.catch(err => {
    console.warn('[scene] robot unavailable:', err.message);
    document.documentElement.classList.add('no-webgl');
  });

  function bindRobot(){
    const { attribs: a, stride, verts } = robot;
    const point = (loc, size, type, norm, offset) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, type, norm, stride, offset);
    };
    gl.bindBuffer(gl.ARRAY_BUFFER, verts);
    point(a.aPos,   3, gl.SHORT,         false, 0);
    point(a.aGroup, 1, gl.UNSIGNED_BYTE, false, 6);
    point(a.aLook,  1, gl.UNSIGNED_BYTE, false, 7);
    point(a.aNrm,   3, gl.BYTE,          true,  8);
    point(a.aOpen,  1, gl.UNSIGNED_BYTE, true,  11);
  }
  function drawRobot(mode, { id, count }){
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, id);
    gl.drawElements(mode, count, gl.UNSIGNED_INT, 0);
  }

  /* ---------------- matrices & colour ---------------- */
  const proj = new Float32Array(16), robotProj = new Float32Array(16), mv = new Float32Array(16);
  const tA = new Float32Array(16), tB = new Float32Array(16), mvp = new Float32Array(16);
  const clip = [0,0,0,0];
  const cyan = hexToRgb('#5cc8ff'), lime = hexToRgb('#c6ff3d');

  /* ---------------- animated state ---------------- */
  // `cur` chases `tgt` every frame, which is what keeps scroll-driven
  // changes feeling like camera moves rather than jump cuts.
  const tgt = { camDist: 46, offX: 0, offY: 0, pitch: 0.24, explode: 0, ghost: 1, field: 1, callouts: 0, hl: 0 };
  const cur = { ...tgt };

  let yaw = -0.6, build = 0, buildTarget = 0, highlight = -1, primed = false;
  let dragging = false, lastX = 0, lastY = 0, velYaw = 0, moved = false;
  let pitchUser = 0;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  let pointer = 0, pointerTarget = 0;
  let raf = 0, last = performance.now(), t0 = last, visible = true;

  /* ---------------- scroll model ---------------- */
  // Each chapter maps to a camera pose. Progress is measured from
  // element rects so it stays correct however the content reflows.
  let sections = {};
  function bindSections(){
    sections = {
      hero:  document.querySelector('.hero'),
      robot: document.querySelector('#robot'),
      team:  document.querySelector('#team'),
      tail:  document.querySelector('#journey')
    };
  }
  bindSections();

  function centreProgress(el){
    if(!el) return 0;
    const r = el.getBoundingClientRect();
    // a collapsed or display:none section has no rect; treating that as
    // "fully scrolled past" would wrongly dim the scene to its end state
    if(r.height < 1) return 0;
    return clamp01((window.innerHeight * 0.5 - r.top) / r.height);
  }

  function updateTargets(){
    const heroP  = centreProgress(sections.hero);
    const robotP = centreProgress(sections.robot);
    const teamP  = centreProgress(sections.team);
    const tailP  = centreProgress(sections.tail);

    // hero: robot sits right of the headline, far back and calm
    // robot chapter: camera closes in on the whole machine, then it pulls apart
    // team chapter: reassembled, one subsystem lit
    // beyond: recedes and dims out of the way of the content
    const intoRobot = smoothstep(0.0, 0.34, robotP);
    const outRobot  = smoothstep(0.55, 1.0, robotP);
    const apart     = smoothstep(0.29, 0.50, robotP) * (1 - outRobot);
    const intoTeam  = smoothstep(0.0, 0.5, teamP);
    const intoTail  = smoothstep(0.0, 0.45, tailP);

    // Hero: the robot sits in the open corner right of the wordmark. The
    // robot chapter is where it comes forward and opens up. Tall screens
    // see less width at the same distance, so the camera backs off to keep
    // the assembly in frame, and the robot drops behind the text there.
    const aspect = window.innerWidth / window.innerHeight;
    const wide = smoothstep(0.8, 1.35, aspect);
    const heroDist = 42 * Math.max(1, 0.8 / aspect);
    const openDist = 32 * Math.max(1, 1.2 / aspect);
    tgt.camDist = lerp(lerp(heroDist, openDist, intoRobot), 62, Math.max(outRobot * 0.6, intoTail));
    tgt.explode = apart;
    tgt.offX    = lerp(lerp(lerp(4, 9 * Math.min(aspect, 2), wide), lerp(0, 4.9, wide), intoRobot), 0, intoTeam);
    tgt.offY    = lerp(lerp(1.2, 5.2, wide), lerp(-2.7, 0.7, wide), intoRobot);
    tgt.pitch   = lerp(0.34, 0.42, intoRobot) + pitchUser;
    // on tall screens the text scrolls past in front, so stay faint until it has
    const solid = lerp(smoothstep(0.35, 0.46, robotP), intoRobot, wide);
    tgt.ghost   = lerp(lerp(lerp(0.45, 0.85, wide), 1, solid), 0.3, intoTail);
    tgt.field   = lerp(1, 0.10, smoothstep(0.55, 1.0, heroP));
    tgt.callouts= apart;
    // the spotlight only exists while the team chapter holds the frame
    tgt.hl      = intoTeam * (1 - smoothstep(0.72, 1.0, teamP));
  }

  /* ---------------- pointer: field attraction + drag to orbit ---------------- */
  function onMove(e){
    // the field follows a real cursor only — a touch drag shouldn't
    // light up the hero behind the finger
    if(e.pointerType !== 'touch' && e.pointerType !== 'pen'){
      mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.ty = -((e.clientY / window.innerHeight) * 2 - 1);
      pointerTarget = 1;
    }
    if(!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    if(Math.abs(dx) + Math.abs(dy) > 2) moved = true;
    velYaw = dx * 0.006;
    yaw += velYaw;
    pitchUser = Math.max(-0.5, Math.min(0.6, pitchUser + dy * 0.003));
  }
  // bound unconditionally: gating this on a fine pointer meant the robot
  // could never be dragged on a touch screen
  window.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('pointerleave', () => { pointerTarget = 0; }, { passive: true });
  window.addEventListener('blur', () => { pointerTarget = 0; });

  const stage = document.querySelector('[data-orbit]');
  if(stage){
    stage.addEventListener('pointerdown', (e) => {
      dragging = true; moved = false;
      lastX = e.clientX; lastY = e.clientY;
      stage.setPointerCapture?.(e.pointerId);
    });
    const release = (e) => {
      if(!dragging) return;
      dragging = false;
      stage.releasePointerCapture?.(e.pointerId);
      if(moved) stage.dispatchEvent(new CustomEvent('robot:interacted'));
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
  }

  /* ---------------- GL state ---------------- */
  gl.disable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.depthFunc(gl.LEQUAL);
  gl.polygonOffset(1, 1);      // faces sit just behind their own edges
  gl.clearColor(0, 0, 0, 0);

  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0 });
  io.observe(canvas);

  /* ---------------- frame ---------------- */
  function frame(now){
    raf = requestAnimationFrame(frame);
    if(!visible) return;

    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    const time = (now - t0) / 1000;

    updateTargets();

    // Snap to the correct pose on the first frame. Without this the
    // camera visibly flies in from its default whenever someone lands
    // mid-page — on a reload, or following a link straight to #robot.
    if(!primed){
      Object.assign(cur, tgt);
      primed = true;
    }

    // frame-rate independent easing
    const k = 1 - Math.pow(0.008, dt);
    for(const key in tgt) cur[key] += (tgt[key] - cur[key]) * k;

    // reduced motion gets the finished machine, not the assembly reveal
    if(reduceMotion) build = buildTarget;
    else build += (buildTarget - build) * (1 - Math.pow(1e-5, dt));

    // quick enough to feel attached to the cursor, eased enough not to snap
    const kf = 1 - Math.pow(1e-7, dt);
    mouse.x += (mouse.tx - mouse.x) * kf;
    mouse.y += (mouse.ty - mouse.y) * kf;
    pointer += (pointerTarget - pointer) * (1 - Math.pow(0.02, dt));

    if(!dragging){
      velYaw *= Math.pow(0.02, dt);
      yaw += velYaw;
      if(!reduceMotion) yaw += dt * 0.1;
      pitchUser *= Math.pow(0.5, dt);
    }

    resizeToDisplay(gl, canvas, 1.75);
    const aspect = canvas.width / canvas.height || 1;
    perspective(FOV, aspect, 0.1, 400, proj);
    // a tighter range for the robot, so close-set plates don't flicker
    perspective(FOV, aspect, 6, 120, robotProj);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    /* ---- pass 1: field (additive) ---- */
    if(cur.field > 0.01){
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(fieldProg.program);
      const { uniforms: u, attribs: a } = fieldProg;
      gl.uniformMatrix4fv(u.uProj, false, proj);
      gl.uniform1f(u.uTime, reduceMotion ? 0 : time);
      gl.uniform1f(u.uAspect, aspect);
      gl.uniform1f(u.uTanHalf, Math.tan(FOV / 2));
      gl.uniform1f(u.uCamZ, 16);
      gl.uniform1f(u.uZBack, -34);
      gl.uniform1f(u.uZSpan, 44);
      gl.uniform1f(u.uLen, 0.032);
      gl.uniform1f(u.uSpread, 1.08);
      gl.uniform1f(u.uFade, cur.field);
      gl.uniform2f(u.uMouse, mouse.x, mouse.y);
      gl.uniform1f(u.uPointer, pointer);
      gl.uniform3fv(u.uColorA, cyan);
      gl.uniform3fv(u.uColorB, lime);
      bindAttrib(gl, cellBuf, a.aCell, 3);
      bindAttrib(gl, metaBuf, a.aMeta, 2);
      gl.drawArrays(gl.LINES, 0, fieldVerts);
    }

    /* ---- pass 2: robot (premultiplied alpha) ---- */
    if(!robot) return;
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(robot.program);

    multiply(rotationY(yaw, tA), translation(0, -CENTRE_Y, 0, tB), mv);
    multiply(rotationX(cur.pitch, tA), mv, tB);
    multiply(translation(cur.offX, cur.offY, -cur.camDist, tA), tB, mv);
    multiply(robotProj, mv, mvp);

    const { uniforms: ru } = robot;
    gl.uniformMatrix4fv(ru.uMVP, false, mvp);
    gl.uniformMatrix4fv(ru.uView, false, mv);
    gl.uniform1f(ru.uBuild, build);
    gl.uniform1f(ru.uExplode, cur.explode);
    gl.uniform1f(ru.uHighlight, highlight);
    gl.uniform1f(ru.uHlMix, cur.hl);
    gl.uniform1f(ru.uCamDist, cur.camDist);
    gl.uniform1f(ru.uGhost, cur.ghost);
    // further off, the same edges crowd together, so they are drawn fainter
    gl.uniform1f(ru.uLineFade, clamp01(1.5 - cur.camDist / 60));
    gl.uniform3fv(ru.uFlash, lime);
    bindRobot();

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.uniform1f(ru.uLines, 0);
    gl.colorMask(false, false, false, false);
    drawRobot(gl.TRIANGLES, robot.faces);
    gl.colorMask(true, true, true, true);
    gl.depthMask(false);
    drawRobot(gl.TRIANGLES, robot.faces);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.uniform1f(ru.uLines, 1);
    drawRobot(gl.LINES, robot.lines);
    gl.depthMask(true);
    gl.disable(gl.DEPTH_TEST);

    /* ---- callouts follow their 3D anchors ---- */
    if(callouts.length){
      const show = cur.callouts > 0.55 && build > 0.97;
      const W = window.innerWidth, H = window.innerHeight;
      const placed = [];
      for(const c of callouts){
        if(!show){ c.el.classList.remove('is-on'); continue; }
        // ride along with the part, by the same offset ROBOT_VS applies
        const project = (s) => transformPoint(mvp, s.pos.map((v, i) => v + s.drift[i] * cur.explode), clip);
        // hold on to the current spot until another is clearly nearer, so
        // the label doesn't flicker between two at the same distance
        let best = Infinity;
        const held = c.at;
        for(const s of c.spots){
          const d = project(s)[3] - (s === held ? 1.2 : 0);
          if(d < best){ best = d; c.at = s; }
        }
        project(c.at);
        if(clip[3] <= 0.01){ c.el.classList.remove('is-on'); continue; }
        const px = ((clip[0] / clip[3]) * 0.5 + 0.5) * W;
        const py = (1 - ((clip[1] / clip[3]) * 0.5 + 0.5)) * H;
        // the dot lands on the anchor and the text runs off to its right,
        // unless that would leave the screen
        if(!c.w){ c.w = c.el.offsetWidth; c.h = c.el.offsetHeight; }
        const flip = px + c.w > W - 8;
        c.el.style.flexDirection = flip ? 'row-reverse' : 'row';
        const left = flip ? px - c.w + 4 : px - 4;
        // two labels on top of each other are worse than one missing
        const half = c.h / 2 + 2;
        if(placed.some(r => left < r[1] && left + c.w > r[0] && Math.abs(py - r[2]) < half + r[3])){
          c.el.classList.remove('is-on'); continue;
        }
        placed.push([left, left + c.w, py, half]);
        c.el.style.transform = `translate(0,-50%) translate(${left.toFixed(1)}px, ${py.toFixed(1)}px)`;
        c.el.classList.add('is-on');
      }
    }
  }

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); });
  window.addEventListener('resize', () => {
    bindSections();
    for(const c of callouts) c.w = 0;       // label sizes change with the breakpoint
  });
  raf = requestAnimationFrame(frame);

  return {
    /** Spotlight one PART id, or -1 to clear. */
    setHighlight(part){ highlight = typeof part === 'number' ? part : -1; },
    destroy(){
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener('pointermove', onMove);
    }
  };
}
