// players.js — the two squads of Pocket League: Ember Athletic (amber and
// red, the player's team) and Harbor Rovers (teal and blue). Formations,
// per-role physical limits, stamina, movement, and how a player is drawn:
// a kit you can read at a glance, with number, direction and a running bob.

import { PITCH, clamp, dist } from './pitch.js';

export const TEAMS = {
  ember: {
    id: 'ember',
    name: 'EMBER ATHLETIC',
    short: 'EMB',
    shirt: '#e2483d',
    trim: '#f7b731',
    shorts: '#7f1d1d',
    socks: '#e2483d',
    textOnShirt: '#ffffff',
  },
  harbor: {
    id: 'harbor',
    name: 'HARBOR ROVERS',
    short: 'HAR',
    shirt: '#2e7fc2',
    trim: '#eaf6ff',
    shorts: '#123c63',
    socks: '#2e7fc2',
    textOnShirt: '#ffffff',
  },
};

// Formation spots as fractions of the pitch (x along length, y across),
// written for a team attacking +1 (to the right). Roles in order:
// GK, two defenders, two midfielders, two forwards.
const FORMATION = [
  { role: 'GK', fx: 0.045, fy: 0.50, num: 1 },
  { role: 'DF', fx: 0.24, fy: 0.28, num: 4 },
  { role: 'DF', fx: 0.24, fy: 0.72, num: 5 },
  { role: 'MF', fx: 0.45, fy: 0.38, num: 8 },
  { role: 'MF', fx: 0.45, fy: 0.62, num: 6 },
  { role: 'FW', fx: 0.68, fy: 0.34, num: 9 },
  { role: 'FW', fx: 0.68, fy: 0.66, num: 10 },
];

const ROLE_SPEED = { GK: 205, DF: 218, MF: 232, FW: 248 };

export class Player {
  constructor(team, spec, attackDir) {
    this.team = team;
    this.role = spec.role;
    this.num = spec.num;
    this.r = 13;
    this.attackDir = attackDir; // +1 attacks right, -1 attacks left
    this.homeFx = spec.fx;
    this.homeFy = spec.fy;
    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.face = attackDir > 0 ? 0 : Math.PI;
    this.stamina = 1;
    this.intent = null; // {tx, ty, effort, sprint, action?} set by AI or input
    this.excited = 0; // celebration timer after a goal
    this.kickCooldown = 0;
    this.stealCooldown = 0;
    this.diveTimer = 0; // goalkeeper dive animation/commitment
    this.bob = Math.random() * Math.PI * 2;
    this.resetToFormation();
  }

  // The formation spot in pitch pixels for this player's current direction.
  homeSpot() {
    const fx = this.attackDir > 0 ? this.homeFx : 1 - this.homeFx;
    return {
      x: PITCH.x + fx * PITCH.w,
      y: PITCH.y + this.homeFy * PITCH.h,
    };
  }

  resetToFormation() {
    const s = this.homeSpot();
    this.x = s.x;
    this.y = s.y;
    this.vx = 0;
    this.vy = 0;
    this.face = this.attackDir > 0 ? 0 : Math.PI;
  }

  maxSpeed() {
    return ROLE_SPEED[this.role];
  }

  // Steer towards a target point, accelerating and braking like a runner.
  // `effort` 0..1 scales top speed; sprinting drains stamina.
  moveTowards(tx, ty, dt, effort = 0.85, sprint = false) {
    const dx = tx - this.x;
    const dy = ty - this.y;
    const d = Math.hypot(dx, dy);
    let top = this.maxSpeed() * effort;
    if (sprint && this.stamina > 0.05) {
      top *= 1.28;
      this.stamina = Math.max(0, this.stamina - dt * 0.30);
    } else {
      this.stamina = Math.min(1, this.stamina + dt * 0.075);
    }
    const arrive = clamp(d / 60, 0.12, 1); // ease off as we arrive
    const want = top * arrive;
    const accel = 950;
    if (d > 2) {
      const ux = dx / d;
      const uy = dy / d;
      this.vx += clamp(ux * want - this.vx, -accel * dt, accel * dt);
      this.vy += clamp(uy * want - this.vy, -accel * dt, accel * dt);
      this.face = Math.atan2(this.vy, this.vx);
    } else {
      this.vx *= Math.exp(-8 * dt);
      this.vy *= Math.exp(-8 * dt);
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.bob += Math.hypot(this.vx, this.vy) * dt * 0.055;
    this.x = clamp(this.x, PITCH.x - 24, PITCH.x + PITCH.w + 24);
    this.y = clamp(this.y, PITCH.y - 10, PITCH.y + PITCH.h + 10);
  }

  speedNow() {
    return Math.hypot(this.vx, this.vy);
  }
}

export function buildTeam(teamId, attackDir) {
  const team = TEAMS[teamId];
  return FORMATION.map((spec) => new Player(team, spec, attackDir));
}

export function allPlayers(home, away) {
  return home.concat(away);
}

// Soft separation so players never stack into one blob.
export function separatePlayers(players, dt) {
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = a.r + b.r - 3;
      if (d > 0.01 && d < min) {
        const push = ((min - d) / 2) * Math.min(1, dt * 14);
        const ux = dx / d;
        const uy = dy / d;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
      }
    }
  }
}

export function nearestOf(players, x, y, exclude = null) {
  let best = null;
  let bd = Infinity;
  for (const p of players) {
    if (p === exclude || p.role === 'GK') continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

export function drawPlayer(ctx, p, isActive, time) {
  const runBob = Math.sin(p.bob) * (p.speedNow() > 20 ? 1.6 : 0.4);
  const jumpBob = p.excited > 0 ? -Math.abs(Math.sin(time * 9 + p.num * 1.7)) * 6.5 : 0;
  const bobY = runBob + jumpBob;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + p.r * 0.82, p.r * 0.95, p.r * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();

  if (isActive) {
    // The controlled player's marker ring and stamina arc.
    ctx.strokeStyle = '#ffd93b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y + bobY, p.r + 5.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = p.stamina > 0.3 ? '#7CFC98' : '#ff7847';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y + bobY, p.r + 5.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p.stamina);
    ctx.stroke();
  }

  const diving = p.diveTimer > 0;
  ctx.save();
  ctx.translate(p.x, p.y + bobY);
  if (diving) ctx.rotate(p.face + Math.PI / 2);
  // Legs (two studs of sock colour trailing the run direction).
  ctx.fillStyle = p.team.socks;
  const back = -p.r * 0.55;
  const fx = Math.cos(p.face);
  const fy = Math.sin(p.face);
  const px = -fy;
  const py = fx;
  ctx.beginPath();
  ctx.arc(back * fx + px * 6, back * fy + py * 6, 4, 0, Math.PI * 2);
  ctx.arc(back * fx - px * 6, back * fy - py * 6, 4, 0, Math.PI * 2);
  ctx.fill();
  // Shorts.
  ctx.fillStyle = p.team.shorts;
  ctx.beginPath();
  ctx.arc(-fx * 2, -fy * 2, p.r * 0.82, 0, Math.PI * 2);
  ctx.fill();
  // Shirt.
  ctx.fillStyle = p.team.shirt;
  ctx.beginPath();
  ctx.arc(fx * 2.5, fy * 2.5, p.r * 0.86, 0, Math.PI * 2);
  ctx.fill();
  // Trim sash.
  ctx.strokeStyle = p.team.trim;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(fx * 2.5, fy * 2.5, p.r * 0.62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Number.
  ctx.fillStyle = p.team.textOnShirt;
  ctx.font = 'bold 10px "Avenir Next", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), p.x + fx * 2.5, p.y + bobY + fy * 2.5 + 0.5);
}
