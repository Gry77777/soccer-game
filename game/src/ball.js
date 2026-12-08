// ball.js — the match ball: position, velocity, a little height so shots can
// rise, spin-free simple physics, and a drawing that stays readable at speed
// (a bright panelled ball, a ground shadow, and a streak when it flies).

import { PITCH, clamp } from './pitch.js';

export const BALL_R = 9;

export class Ball {
  constructor() {
    this.resetToSpot();
    this.owner = null; // the player dribbling it, or null when loose
    this.freeTimer = 0; // after a kick, a beat before anyone may collect it
    this.lastTouch = null; // team that last kicked it (for out-of-bounds calls)
  }

  resetToSpot() {
    this.x = PITCH.x + PITCH.w / 2;
    this.y = PITCH.y + PITCH.h / 2;
    this.vx = 0;
    this.vy = 0;
    this.z = 0; // height above the grass
    this.vz = 0;
    this.owner = null;
    this.freeTimer = 0;
  }

  placeAt(x, y) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.z = 0;
    this.vz = 0;
    this.owner = null;
    this.freeTimer = 0;
  }

  // A kick: direction in radians, speed in px/s, lift 0..1 adds height.
  kick(angle, speed, lift = 0, byTeam = null) {
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed;
    this.vz = lift * 340;
    this.owner = null;
    this.freeTimer = 0.18;
    if (byTeam) this.lastTouch = byTeam;
  }

  speed() {
    return Math.hypot(this.vx, this.vy);
  }

  update(dt) {
    if (this.freeTimer > 0) this.freeTimer -= dt;
    if (this.owner) {
      // Dribbled: the ball sits just ahead of its owner's stride.
      const o = this.owner;
      const fx = Math.cos(o.face);
      const fy = Math.sin(o.face);
      this.x = o.x + fx * (o.r + BALL_R - 2);
      this.y = o.y + fy * (o.r + BALL_R - 2);
      this.vx = o.vx;
      this.vy = o.vy;
      this.z = 0;
      this.vz = 0;
      return;
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    // Grass friction.
    const drag = Math.exp(-1.15 * dt);
    this.vx *= drag;
    this.vy *= drag;
    if (this.speed() < 6) {
      this.vx = 0;
      this.vy = 0;
    }
    // Height: gravity, a small bounce, then rest on the grass.
    if (this.z > 0 || this.vz > 0) {
      this.vz -= 1150 * dt;
      this.z += this.vz * dt;
      if (this.z <= 0) {
        this.z = 0;
        this.vz = this.vz < -140 ? -this.vz * 0.38 : 0;
      }
    }
    this.x = clamp(this.x, PITCH.x - 60, PITCH.x + PITCH.w + 60);
    this.y = clamp(this.y, PITCH.y - 40, PITCH.y + PITCH.h + 40);
  }

  draw(ctx) {
    const speed = this.speed();
    // Motion streak so a fast ball still reads.
    if (speed > 260 && !this.owner) {
      const len = Math.min(46, speed * 0.05);
      const nx = -this.vx / speed;
      const ny = -this.vy / speed;
      const grad = ctx.createLinearGradient(this.x, this.y, this.x + nx * len, this.y + ny * len);
      grad.addColorStop(0, 'rgba(255,255,255,0.5)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = BALL_R * 1.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(this.x, this.y - this.z * 0.45);
      ctx.lineTo(this.x + nx * len, this.y + ny * len - this.z * 0.45);
      ctx.stroke();
    }
    // Ground shadow (stays on the grass while the ball rises).
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath();
    ctx.ellipse(this.x, this.y + 4, BALL_R * (1 - this.z / 300), BALL_R * 0.55 * (1 - this.z / 300), 0, 0, Math.PI * 2);
    ctx.fill();
    // The ball itself, lifted by its height.
    const by = this.y - this.z * 0.45;
    const r = BALL_R * (1 + this.z / 420);
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(this.x, by, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Panels: one centre pentagon and a few seams, rotating with travel.
    const rot = (this.x + this.y) * 0.02;
    ctx.fillStyle = '#1f2937';
    ctx.beginPath();
    ctx.arc(this.x, by, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 5; i++) {
      const a = rot + (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(this.x + Math.cos(a) * r * 0.78, by + Math.sin(a) * r * 0.78, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
