/* ============================================================
   drive.js — the two-motor demo in the Outreach section.

   Differential drive on a 144in field: each slider is a motor
   power, the dashed line is where two seconds of that would take
   the robot, and Run plays it back along the same line.
   ============================================================ */

const FULL_SPEED = 28;   // inches per second at power 1; keeps every path on the field
const TRACK = 14;        // inches between left and right wheels
const SECONDS = 2;       // matches sleep(2000) in the code panel
const STEPS = 120;

const root = document.querySelector('[data-drive]');
if(root) initDrive(root);

function initDrive(root){
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const inputs = { l: root.querySelector('#drive-l'), r: root.querySelector('#drive-r') };
  const robot = root.querySelector('[data-drive-robot]');
  const line  = root.querySelector('[data-drive-path]');
  const say   = root.querySelector('[data-drive-say]');

  let poses = [];
  let raf = 0;

  function simulate(l, r){
    const v = (l + r) / 2 * FULL_SPEED;
    const w = (l - r) * FULL_SPEED / TRACK;      // positive turns right
    const dt = SECONDS / STEPS;
    let x = 72, y = 72, a = 0;
    const out = [{ x, y, a }];
    for(let i = 0; i < STEPS; i++){
      const mid = a + w * dt / 2;
      x += Math.sin(mid) * v * dt;
      y -= Math.cos(mid) * v * dt;
      a += w * dt;
      out.push({ x, y, a });
    }
    return out;
  }

  function describe(l, r){
    if(l === 0 && r === 0) return 'Stays put';
    if(l === r) return l > 0 ? 'Drives straight ahead' : 'Drives straight back';
    const side = l > r ? 'right' : 'left';
    if(l === -r) return `Spins ${side} on the spot`;
    // reversing swaps which way the path bends
    if(l + r < 0) return `Backs up, turning ${side}`;
    return `Curves ${side}`;
  }

  function place(p){
    robot.setAttribute('transform',
      `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${(p.a * 180 / Math.PI).toFixed(1)})`);
  }

  function update(){
    cancelAnimationFrame(raf);
    const l = parseFloat(inputs.l.value), r = parseFloat(inputs.r.value);
    for(const [k, n] of [['l', l], ['r', r]]){
      const text = n.toFixed(1).replace('-0.0', '0.0');
      root.querySelector(`[data-drive-out="${k}"]`).textContent = text;
      root.querySelector(`[data-drive-code="${k}"]`).textContent = text;
    }
    poses = simulate(l, r);
    line.setAttribute('points', poses.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
    say.textContent = describe(l, r);
    place(poses[0]);
  }

  function run(){
    cancelAnimationFrame(raf);
    if(reduce){ place(poses[STEPS]); return; }
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(Math.max(now - start, 0) / (SECONDS * 1000), 1);
      place(poses[Math.round(p * STEPS)]);
      if(p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  inputs.l.addEventListener('input', update);
  inputs.r.addEventListener('input', update);
  root.querySelector('[data-drive-run]').addEventListener('click', run);
  update();
}
