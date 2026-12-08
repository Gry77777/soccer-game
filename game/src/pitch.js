// pitch.js — the ground Pocket League is played on: geometry constants for
// every module, the striped pitch with its markings and goals, and the crowd
// in the stands whose excitement the match can raise.

export const VIEW_W = 1280;
export const VIEW_H = 800;
export const HUD_H = 64;

// The pitch itself, inside the stands. Play uses these bounds everywhere.
export const PITCH = { x: 96, y: 128, w: 1088, h: 608 };
export const GOAL = { mouth: 168, depth: 30, postR: 5 };
export const CENTER = { x: PITCH.x + PITCH.w / 2, y: PITCH.y + PITCH.h / 2 };

export function goalY() {
  return CENTER.y;
}

export function goalLineX(side) {
  // side -1: goal on the left edge; +1: goal on the right edge.
  return side < 0 ? PITCH.x : PITCH.x + PITCH.w;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function dist(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.hypot(dx, dy);
}

// A small seeded random generator so demo scenes and the crowd are stable
// from run to run (mulberry32).
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The crowd: a fixed field of dots in the stands, each with a home position,
// a colour drawn from both clubs' palettes plus neutrals, and a bounce phase.
// Excitement (0..1) is set by the match: goals send the whole ground up.
export class Crowd {
  constructor(seed = 20261208) {
    const rng = makeRng(seed);
    this.fans = [];
    const palette = ['#e2483d', '#f2a03d', '#f5f0e6', '#2e7fc2', '#39b5a8', '#d9d3c3', '#8d9db6', '#c94f7c'];
    const step = 17;
    for (let y = HUD_H + 10; y < VIEW_H - 8; y += step) {
      for (let x = 14; x < VIEW_W - 10; x += step) {
        const inPitch = x > PITCH.x - 26 && x < PITCH.x + PITCH.w + 26 && y > PITCH.y - 26 && y < PITCH.y + PITCH.h + 26;
        if (inPitch) continue;
        this.fans.push({
          x: x + rng() * 6,
          y: y + rng() * 6,
          r: 3.4 + rng() * 1.8,
          c: palette[(rng() * palette.length) | 0],
          ph: rng() * Math.PI * 2,
          sp: 0.6 + rng() * 0.9,
        });
      }
    }
    this.excitement = 0.12;
    this.time = 0;
  }

  excite(amount) {
    this.excitement = Math.min(1, this.excitement + amount);
  }

  update(dt) {
    this.time += dt;
    // Settle back towards the resting murmur of a match in progress.
    this.excitement += (0.12 - this.excitement) * Math.min(1, dt * 0.25);
  }

  draw(ctx) {
    const t = this.time;
    for (const f of this.fans) {
      const bounce = Math.abs(Math.sin(t * (2 + this.excitement * 7) * f.sp + f.ph)) * (1.5 + this.excitement * 7);
      ctx.fillStyle = f.c;
      ctx.beginPath();
      ctx.arc(f.x, f.y - bounce, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawGoals(ctx) {
  ctx.save();
  for (const side of [-1, 1]) {
    const lx = goalLineX(side);
    const x0 = side < 0 ? lx - GOAL.depth : lx;
    const y0 = CENTER.y - GOAL.mouth / 2;
    // Net box.
    ctx.fillStyle = 'rgba(240, 244, 248, 0.28)';
    ctx.fillRect(x0, y0, GOAL.depth, GOAL.mouth);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      const gx = x0 + (GOAL.depth / 5) * i;
      ctx.beginPath(); ctx.moveTo(gx, y0); ctx.lineTo(gx, y0 + GOAL.mouth); ctx.stroke();
    }
    for (let i = 1; i < 7; i++) {
      const gy = y0 + (GOAL.mouth / 7) * i;
      ctx.beginPath(); ctx.moveTo(x0, gy); ctx.lineTo(x0 + GOAL.depth, gy); ctx.stroke();
    }
    // Frame and posts.
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 3;
    ctx.strokeRect(x0, y0, GOAL.depth, GOAL.mouth);
    ctx.fillStyle = '#ffffff';
    for (const py of [y0, y0 + GOAL.mouth]) {
      ctx.beginPath(); ctx.arc(lx, py, GOAL.postR, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

// The pitch: alternating mowing stripes, a soft vignette, and every marking
// a real ground has — halfway line, centre circle, boxes, spots, corner arcs.
export function drawPitch(ctx) {
  ctx.save();
  // Surround (track/apron between stands and grass).
  ctx.fillStyle = '#3f6212';
  ctx.fillRect(0, HUD_H, VIEW_W, VIEW_H - HUD_H);
  ctx.fillStyle = '#2f4d0e';
  ctx.fillRect(PITCH.x - 30, PITCH.y - 30, PITCH.w + 60, PITCH.h + 60);

  // Mowing stripes along the length.
  const stripes = 12;
  const sw = PITCH.w / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#3d9950' : '#359547';
    ctx.fillRect(PITCH.x + i * sw, PITCH.y, sw + 1, PITCH.h);
  }

  // Markings.
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 3;
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
  // Halfway line and centre circle.
  ctx.beginPath();
  ctx.moveTo(CENTER.x, PITCH.y);
  ctx.lineTo(CENTER.x, PITCH.y + PITCH.h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(CENTER.x, CENTER.y, 78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(CENTER.x, CENTER.y, 4.5, 0, Math.PI * 2);
  ctx.fill();

  for (const side of [-1, 1]) {
    const lx = goalLineX(side);
    const inward = -side; // direction into the pitch
    const boxDepth = 132;
    const boxW = 356;
    const sixDepth = 48;
    const sixW = 196;
    // Penalty box and six-yard box.
    ctx.strokeRect(
      Math.min(lx, lx + inward * boxDepth),
      CENTER.y - boxW / 2,
      boxDepth,
      boxW,
    );
    ctx.strokeRect(
      Math.min(lx, lx + inward * sixDepth),
      CENTER.y - sixW / 2,
      sixDepth,
      sixW,
    );
    // Penalty spot and arc.
    const spotX = lx + inward * 92;
    ctx.beginPath();
    ctx.arc(spotX, CENTER.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(spotX, CENTER.y, 62, side < 0 ? -0.98 : Math.PI - 0.98, side < 0 ? 0.98 : Math.PI + 0.98, side < 0 ? false : true);
    ctx.stroke();
    // Corner arcs.
    for (const cy of [PITCH.y, PITCH.y + PITCH.h]) {
      ctx.beginPath();
      ctx.arc(lx, cy, 14, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
  drawGoals(ctx);
}
