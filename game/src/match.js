// match.js — a Pocket League match from first whistle to last: the state
// machine (title, kickoff, play, set pieces, goal celebrations, half time,
// full time), the clock and score, the rules (goals, throw-ins, corners,
// goal kicks, tackles), the player's own controls, and everything drawn
// over the pitch — scoreboard, banners, panels and confetti.

import { PITCH, CENTER, GOAL, VIEW_W, HUD_H, clamp, dist, drawPitch, goalLineX, makeRng, Crowd } from './pitch.js';
import { Ball, BALL_R } from './ball.js';
import { buildTeam, allPlayers, separatePlayers, nearestOf, drawPlayer, TEAMS } from './players.js';
import { decideTeam, choosePassTarget, attackGoalX } from './ai.js';

export const HALF_LEN = 75; // seconds a half lasts; two halves a match

export class Match {
  constructor(sound) {
    this.sound = sound;
    this.rng = makeRng(20261208);
    this.ember = buildTeam('ember', 1);
    this.harbor = buildTeam('harbor', -1);
    this.teams = { ember: this.ember, harbor: this.harbor };
    this.ball = new Ball();
    this.crowd = new Crowd();
    this.state = 'title';
    this.stateTimer = 0;
    this.score = { ember: 0, harbor: 0 };
    this.clock = 0;
    this.half = 1;
    this.stats = {
      shots: { ember: 0, harbor: 0 },
      poss: { ember: 0, harbor: 0 },
    };
    this.controlled = null;
    this.demo = false;
    this.paused = false;
    this.charge = 0;
    this.charging = false;
    this.banner = null;
    this.tag = null; // small pill under the scoreboard: KICK OFF, CORNER...
    this.confetti = [];
    this.setpiece = null;
    this.ownerTimer = 0;
    this.pressureTime = 0;
    this.idleTime = 0; // time on the title screen (demo starts itself)
    this.resetForKickoff('ember');
    this.state = 'title';
  }

  teamsOf(id) {
    return this.teams[id];
  }

  foesOf(id) {
    return id === 'ember' ? this.harbor : this.ember;
  }

  players() {
    return allPlayers(this.ember, this.harbor);
  }

  startMatch(demo) {
    this.demo = demo;
    this.score = { ember: 0, harbor: 0 };
    this.clock = 0;
    this.half = 1;
    this.stats = { shots: { ember: 0, harbor: 0 }, poss: { ember: 0, harbor: 0 } };
    for (const p of this.ember) p.attackDir = 1;
    for (const p of this.harbor) p.attackDir = -1;
    this.resetForKickoff('ember');
    this.sound.whistle(2);
  }

  resetForKickoff(teamId) {
    for (const p of this.players()) {
      p.resetToFormation();
      p.intent = null;
      p.excited = 0;
    }
    // Everyone but the taker starts in their own half.
    const taker = this.teamsOf(teamId).find((p) => p.num === 9);
    for (const p of this.players()) {
      if (p === taker) continue;
      const rel = (p.x - CENTER.x) * p.attackDir;
      if (rel > -12) p.x = CENTER.x - p.attackDir * (12 + (p.num % 3) * 14);
    }
    taker.x = CENTER.x - taker.attackDir * 20;
    taker.y = CENTER.y;
    taker.face = taker.attackDir > 0 ? 0 : Math.PI;
    const partner = this.teamsOf(teamId).find((p) => p.num === 10);
    partner.x = CENTER.x - partner.attackDir * 56;
    partner.y = CENTER.y + 34;
    this.ball.resetToSpot();
    this.ball.owner = taker;
    this.state = 'kickoff';
    this.stateTimer = 1.15;
    this.tag = { text: 'KICK OFF', t: 0, dur: 1.6 };
  }

  // ---- the tick -----------------------------------------------------------

  update(dt, input) {
    this.crowd.update(dt);
    this.updateConfetti(dt);
    if (this.banner) {
      this.banner.t += dt;
      if (this.banner.t > this.banner.dur) this.banner = null;
    }
    if (this.tag) {
      this.tag.t += dt;
      if (this.tag.t > this.tag.dur) this.tag = null;
    }
    for (const p of this.players()) {
      if (p.kickCooldown > 0) p.kickCooldown -= dt;
      if (p.diveTimer > 0) p.diveTimer -= dt;
      if (p.excited > 0) p.excited -= dt;
    }
    if (this.paused) return;

    switch (this.state) {
      case 'title':
        this.idleTime += dt;
        break;
      case 'kickoff':
        this.stateTimer -= dt;
        this.ball.update(dt);
        if (this.stateTimer <= 0) {
          this.state = 'play';
          this.sound.whistle(1);
        }
        break;
      case 'play':
        this.updatePlay(dt, input);
        break;
      case 'setpiece':
        this.updateSetpiece(dt);
        break;
      case 'goal':
        this.stateTimer -= dt;
        this.ball.update(dt);
        this.celebrate(dt);
        if (this.stateTimer <= 0) this.afterGoal();
        break;
      case 'halftime':
        this.stateTimer -= dt;
        if (this.stateTimer <= 0) this.startSecondHalf();
        break;
      case 'fulltime':
        break;
    }
    separatePlayers(this.players(), dt);
  }

  updatePlay(dt, input) {
    this.clock += dt;
    const ball = this.ball;
    if (ball.owner) {
      this.stats.poss[ball.owner.team.id] += dt;
      this.ownerTimer += dt;
    } else {
      this.ownerTimer = 0;
    }

    // Decisions: the keyboard drives one Ember player (unless this is a
    // demo); the AI runs everyone else on both sides.
    if (this.demo) {
      decideTeam(this, this.ember, this.harbor, null);
      decideTeam(this, this.harbor, this.ember, null);
    } else {
      this.updateControlled(dt, input);
      decideTeam(this, this.ember, this.harbor, this.controlled);
      decideTeam(this, this.harbor, this.ember, null);
    }

    // Carry out intents.
    for (const p of this.players()) {
      const it = p.intent;
      if (!it) continue;
      if (it.action && ball.owner === p && p.kickCooldown <= 0) {
        if (it.action.type === 'pass') this.executePass(p, it.action.mate);
        else if (it.action.type === 'shoot') this.executeShoot(p, it.action.aim, 0.55 + this.rng() * 0.4);
        it.action = null;
      }
      p.moveTowards(it.tx, it.ty, dt, it.effort, it.sprint);
    }

    // A keeper who has claimed the ball punts it long after a beat.
    if (ball.owner && ball.owner.role === 'GK' && this.ownerTimer > 0.8 && ball.owner.kickCooldown <= 0) {
      this.executePunt(ball.owner);
    }

    ball.update(dt);
    this.checkCaptures();
    this.checkTackle(dt);
    this.checkBoundaries();

    // The clock ends halves and matches.
    if (this.state === 'play') {
      if (this.half === 1 && this.clock >= HALF_LEN) this.enterHalftime();
      else if (this.half === 2 && this.clock >= HALF_LEN * 2) this.enterFulltime();
    }
  }

  // ---- the player's own controls ------------------------------------------

  updateControlled(dt, input) {
    const ball = this.ball;
    const mine = this.ember;
    // Who am I? The carrier, else the Ember man nearest the ball.
    if (ball.owner && ball.owner.team.id === 'ember') {
      this.controlled = ball.owner;
    } else if (!this.controlled || this.controlled.team.id !== 'ember' || input.switchPressed()) {
      const sorted = mine
        .filter((p) => p.role !== 'GK')
        .slice()
        .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
      if (input.switchPressed() && this.controlled) {
        const i = sorted.indexOf(this.controlled);
        this.controlled = sorted[(i + 1) % Math.min(3, sorted.length)];
      } else if (!this.controlled || this.controlled.role === 'GK' || !ball.owner) {
        this.controlled = sorted[0];
      }
    }
    const p = this.controlled;
    if (!p) return;
    const mv = input.moveVector();
    const sprint = input.sprinting();

    if (ball.owner === p) {
      // With the ball: pass, or charge a shot and let it fly.
      if (input.clickPass) {
        this.executePassToPoint(p, input.clickPass);
      } else if (input.passPressed() && p.kickCooldown <= 0) {
        const mate = this.userPassTarget(p, mv);
        if (mate) this.executePass(p, mate);
      }
      if (input.shootHeld) {
        this.charging = true;
        this.charge = Math.min(1, this.charge + dt * 1.5);
      }
      if (input.shootReleased) {
        if (p.kickCooldown <= 0) {
          const goalX = attackGoalX(p);
          const farPost = CENTER.y + (p.y < CENTER.y ? 1 : -1) * 54;
          const aim = { x: goalX, y: farPost + mv.y * 42 };
          this.executeShoot(p, aim, 0.35 + 0.65 * this.charge);
        }
        this.charge = 0;
        this.charging = false;
      }
    } else if (input.passPressed()) {
      input.pressed.delete('j');
      input.pressed.delete('z');
      // Without the ball, the pass key switches the controlled player.
      const sorted = mine
        .filter((q) => q.role !== 'GK' && q !== p)
        .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
      if (sorted[0]) this.controlled = sorted[0];
    }

    if (mv.x !== 0 || mv.y !== 0) {
      const effort = this.charging ? 0.45 : 1;
      p.intent = { tx: p.x + mv.x * 110, ty: p.y + mv.y * 110, effort, sprint: sprint && !this.charging };
      p.face = Math.atan2(mv.y, mv.x);
    } else {
      p.intent = { tx: p.x, ty: p.y, effort: 0.1, sprint: false };
    }
  }

  userPassTarget(p, mv) {
    const mates = this.ember;
    let best = null;
    let bestScore = -Infinity;
    for (const m of mates) {
      if (m === p || m.role === 'GK') continue;
      const d = dist(p.x, p.y, m.x, m.y);
      if (d < 40 || d > 520) continue;
      let score = -Math.abs(d - 200) * 0.3;
      if (mv.x !== 0 || mv.y !== 0) {
        const align = ((m.x - p.x) * mv.x + (m.y - p.y) * mv.y) / (d || 1);
        score += align * 160;
      }
      score += (attackGoalX(p) - m.x) * p.attackDir * -0.12; // reward runners ahead
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }
    return best || choosePassTarget(this, p, mates);
  }

  // ---- kicks ----------------------------------------------------------------

  executePass(passer, mate) {
    const ball = this.ball;
    const lead = clamp(dist(passer.x, passer.y, mate.x, mate.y) / 480, 0.1, 0.5);
    const tx = mate.x + mate.vx * lead;
    const ty = mate.y + mate.vy * lead;
    const d = dist(ball.x, ball.y, tx, ty);
    const angle = Math.atan2(ty - ball.y, tx - ball.x);
    ball.kick(angle, clamp(320 + d * 1.05, 400, 660), 0.02, passer.team);
    passer.kickCooldown = 0.55;
    this.sound.pass();
  }

  executePassToPoint(passer, pt) {
    const ball = this.ball;
    const d = dist(ball.x, ball.y, pt.x, pt.y);
    if (d < 30) return;
    const angle = Math.atan2(pt.y - ball.y, pt.x - ball.x);
    ball.kick(angle, clamp(300 + d * 1.1, 380, 680), 0.03, passer.team);
    passer.kickCooldown = 0.5;
    this.sound.pass();
  }

  executeShoot(shooter, aim, power) {
    const ball = this.ball;
    const angle = Math.atan2(aim.y - ball.y, aim.x - ball.x);
    const lift = power > 0.55 ? (power - 0.55) * 1.15 : 0.05;
    ball.kick(angle, 600 + 400 * power, lift, shooter.team);
    shooter.kickCooldown = 0.7;
    this.stats.shots[shooter.team.id] += 1;
    this.sound.kick(power);
  }

  executePunt(keeper) {
    const ball = this.ball;
    const mates = this.teamsOf(keeper.team.id).filter((p) => p.role === 'FW');
    const target = mates[(this.rng() * mates.length) | 0] || keeper;
    const tx = target.x + keeper.attackDir * 60;
    const ty = target.y + (this.rng() - 0.5) * 90;
    const angle = Math.atan2(ty - ball.y, tx - ball.x);
    ball.kick(angle, 760, 0.55, keeper.team);
    keeper.kickCooldown = 0.9;
    this.sound.kick(0.7);
  }

  // ---- contests for the ball --------------------------------------------------

  checkCaptures() {
    const ball = this.ball;
    if (ball.owner || ball.freeTimer > 0) return;
    const speed = ball.speed();
    for (const p of this.players()) {
      const d = dist(p.x, p.y, ball.x, ball.y);
      if (d > p.r + BALL_R + 5) continue;
      if (speed > 430) {
        // Too hot to hold: a keeper parries, an outfielder blocks.
        if (p.role === 'GK') {
          const away = Math.atan2(ball.y - p.y, ball.x - p.x);
          ball.kick(away, speed * 0.42, 0.12, p.team);
          p.diveTimer = 0.4;
          this.sound.kick(0.4);
        } else {
          const away = Math.atan2(ball.y - p.y, ball.x - p.x);
          ball.vx = Math.cos(away) * speed * 0.4;
          ball.vy = Math.sin(away) * speed * 0.4;
          ball.freeTimer = 0.1;
          this.sound.bounce();
        }
        return;
      }
      ball.owner = p;
      p.kickCooldown = Math.max(p.kickCooldown, 0.15);
      this.pressureTime = 0;
      return;
    }
  }

  checkTackle(dt) {
    const ball = this.ball;
    const owner = ball.owner;
    if (!owner || owner.role === 'GK') {
      this.pressureTime = 0;
      return;
    }
    const foes = this.foesOf(owner.team.id);
    let nearest = Infinity;
    let tackler = null;
    for (const f of foes) {
      const d = dist(f.x, f.y, owner.x, owner.y);
      if (d < nearest) {
        nearest = d;
        tackler = f;
      }
    }
    if (nearest < 24 && tackler) {
      const shield = 1 - clamp(owner.speedNow() / owner.maxSpeed(), 0, 1) * 0.45;
      this.pressureTime += dt * shield;
      if (this.pressureTime > 0.5) {
        // Poked loose: the press wins the ball, nobody owns the rebound.
        const away = Math.atan2(ball.y - tackler.y, ball.x - tackler.x);
        ball.owner = null;
        ball.vx = Math.cos(away) * 210;
        ball.vy = Math.sin(away) * 210;
        ball.freeTimer = 0.12;
        this.pressureTime = 0;
        this.sound.bounce();
      }
    } else {
      this.pressureTime = Math.max(0, this.pressureTime - dt * 2);
    }
  }

  // ---- boundaries, goals, set pieces -------------------------------------------

  checkBoundaries() {
    const ball = this.ball;
    if (this.state !== 'play') return;
    const leftX = PITCH.x;
    const rightX = PITCH.x + PITCH.w;
    if (ball.x < leftX - 2 || ball.x > rightX + 2) {
      const side = ball.x < leftX ? -1 : 1;
      const lineX = side < 0 ? leftX : rightX;
      if (Math.abs(ball.y - CENTER.y) <= GOAL.mouth / 2 && ball.z < 90) {
        // Over the line inside the posts: a goal for whoever attacks it —
        // the side whose attack direction points at this line.
        const scorer = this.ember[0].attackDir === side ? 'ember' : 'harbor';
        this.onGoal(scorer, side);
        return;
      }
      // Past the line wide of the goal: corner or goal kick.
      const attacking = this.ember[0].attackDir === side ? 'ember' : 'harbor';
      const defending = attacking === 'ember' ? 'harbor' : 'ember';
      if (ball.lastTouch && ball.lastTouch.id === attacking) {
        this.startGoalKick(defending, lineX);
      } else {
        this.startCorner(attacking, lineX);
      }
      return;
    }
    if (ball.y < PITCH.y - 2 || ball.y > PITCH.y + PITCH.h + 2) {
      const top = ball.y < PITCH.y;
      const touchId = ball.lastTouch ? ball.lastTouch.id : 'ember';
      const takerTeam = touchId === 'ember' ? 'harbor' : 'ember';
      this.startThrowIn(takerTeam, clamp(ball.x, PITCH.x + 20, PITCH.x + PITCH.w - 20), top);
    }
  }

  startThrowIn(teamId, x, top) {
    const y = top ? PITCH.y + 4 : PITCH.y + PITCH.h - 4;
    this.ball.placeAt(x, y);
    const taker = nearestOf(this.teamsOf(teamId), x, y);
    taker.x = x;
    taker.y = top ? y + 16 : y - 16;
    this.setpiece = { kind: 'throw', teamId, taker };
    this.state = 'setpiece';
    this.stateTimer = 0.85;
    this.tag = { text: 'THROW-IN', t: 0, dur: 1.2 };
  }

  startCorner(teamId, lineX) {
    const top = this.ball.y < CENTER.y;
    const x = lineX;
    const y = top ? PITCH.y + 6 : PITCH.y + PITCH.h - 6;
    this.ball.placeAt(x, y);
    const taker = nearestOf(this.teamsOf(teamId), x, y);
    taker.x = x + (lineX < CENTER.x ? 14 : -14);
    taker.y = y + (top ? 10 : -10);
    this.setpiece = { kind: 'corner', teamId, taker };
    this.state = 'setpiece';
    this.stateTimer = 1.0;
    this.tag = { text: 'CORNER', t: 0, dur: 1.3 };
  }

  startGoalKick(teamId, lineX) {
    const inside = lineX < CENTER.x ? 1 : -1;
    const x = lineX + inside * 58;
    const y = CENTER.y + (this.rng() > 0.5 ? -44 : 44);
    this.ball.placeAt(x, y);
    const gk = this.teamsOf(teamId).find((p) => p.role === 'GK');
    gk.x = x - inside * 10;
    gk.y = y;
    this.setpiece = { kind: 'goalkick', teamId, taker: gk };
    this.state = 'setpiece';
    this.stateTimer = 0.85;
    this.tag = { text: 'GOAL KICK', t: 0, dur: 1.2 };
  }

  updateSetpiece(dt) {
    this.stateTimer -= dt;
    const sp = this.setpiece;
    // Everyone else drifts back to shape while the taker composes himself.
    for (const p of this.players()) {
      if (sp && p === sp.taker) continue;
      const home = p.homeSpot();
      const slideX = (this.ball.x - CENTER.x) * 0.3;
      p.moveTowards(home.x + slideX, home.y, dt, 0.66, false);
    }
    if (this.stateTimer > 0 || !sp) return;
    if (sp.kind === 'throw' || sp.kind === 'goalkick') {
      this.ball.owner = sp.taker;
      sp.taker.kickCooldown = sp.kind === 'goalkick' ? 0 : 0.25;
    } else if (sp.kind === 'corner') {
      // Swing it into the box.
      const boxX = this.ball.x + (this.ball.x < CENTER.x ? 120 : -120);
      const angle = Math.atan2(CENTER.y + (this.rng() - 0.5) * 90 - this.ball.y, boxX - this.ball.x);
      this.ball.kick(angle, 560, 0.38, sp.taker.team);
      sp.taker.kickCooldown = 0.6;
      this.sound.kick(0.5);
    }
    this.setpiece = null;
    this.state = 'play';
  }

  // ---- goals and the ends of halves ----------------------------------------------

  onGoal(teamId, side) {
    this.score[teamId] += 1;
    const team = TEAMS[teamId];
    this.state = 'goal';
    this.stateTimer = 3.0;
    this.banner = {
      title: 'GOAL!',
      sub: `${team.name} SCORE — EMB ${this.score.ember} : ${this.score.harbor} HAR`,
      color: team.shirt,
      t: 0,
      dur: 2.7,
    };
    // Park the ball in the net it crossed into.
    this.ball.owner = null;
    this.ball.x = goalLineX(side) + (side < 0 ? -16 : 16);
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.z = 0;
    for (const p of this.teamsOf(teamId)) p.excited = 2.6;
    this.crowd.excite(1);
    this.spawnConfetti(team);
    this.sound.goalCheer();
    this.lastScorer = teamId;
  }

  celebrate(dt) {
    // The scorers bounce around the centre; the conceders trudge to shape.
    for (const p of this.players()) {
      if (p.team.id === this.lastScorer) {
        const dx = CENTER.x - p.x;
        const dy = CENTER.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d > 130) p.moveTowards(CENTER.x - (dx / d) * 90, CENTER.y - (dy / d) * 90, dt, 0.7, false);
        else p.moveTowards(p.x + Math.sin(p.bob * 3) * 8, p.y, dt, 0.3, false);
      } else {
        const home = p.homeSpot();
        p.moveTowards(home.x, home.y, dt, 0.45, false);
      }
    }
  }

  afterGoal() {
    if (this.half === 1 && this.clock >= HALF_LEN) return this.enterHalftime();
    if (this.half === 2 && this.clock >= HALF_LEN * 2) return this.enterFulltime();
    const conceded = this.lastScorer === 'ember' ? 'harbor' : 'ember';
    this.resetForKickoff(conceded);
  }

  enterHalftime() {
    this.state = 'halftime';
    this.stateTimer = 2.6;
    this.banner = { title: 'HALF TIME', sub: `Ember Athletic ${this.score.ember} — ${this.score.harbor} Harbor Rovers`, color: '#f8fafc', t: 0, dur: 2.5 };
    this.ball.owner = null;
    this.sound.whistle(2, true);
  }

  startSecondHalf() {
    this.half = 2;
    for (const p of this.players()) p.attackDir *= -1;
    this.resetForKickoff('harbor');
  }

  enterFulltime() {
    this.state = 'fulltime';
    this.ball.owner = null;
    this.sound.whistle(3, true);
    this.crowd.excite(0.7);
    if (this.score.ember !== this.score.harbor) {
      const winner = this.score.ember > this.score.harbor ? 'ember' : 'harbor';
      this.spawnConfetti(TEAMS[winner]);
    }
  }

  resultLine() {
    if (this.score.ember > this.score.harbor) return this.demo ? 'EMBER ATHLETIC TAKE IT' : 'YOU WIN — EMBER TAKE IT';
    if (this.score.harbor > this.score.ember) return this.demo ? 'HARBOR ROVERS TAKE IT' : 'HARBOR TAKE IT — REMATCH?';
    return 'HONOURS EVEN';
  }

  // ---- confetti ---------------------------------------------------------------------

  spawnConfetti(team) {
    const colors = [team.shirt, team.trim, '#f8fafc', '#ffd93b'];
    for (let i = 0; i < 130; i++) {
      this.confetti.push({
        x: CENTER.x + (this.rng() - 0.5) * PITCH.w * 0.9,
        y: PITCH.y - 20 - this.rng() * 130,
        vx: (this.rng() - 0.5) * 60,
        vy: 60 + this.rng() * 130,
        rot: this.rng() * Math.PI,
        vr: (this.rng() - 0.5) * 9,
        c: colors[(this.rng() * colors.length) | 0],
        life: 2.6 + this.rng(),
      });
    }
  }

  updateConfetti(dt) {
    for (const c of this.confetti) {
      c.x += c.vx * dt + Math.sin(c.rot * 2) * 22 * dt;
      c.y += c.vy * dt;
      c.rot += c.vr * dt;
      c.life -= dt;
    }
    this.confetti = this.confetti.filter((c) => c.life > 0 && c.y < PITCH.y + PITCH.h + 30);
  }

  // ---- drawing -------------------------------------------------------------------------

  draw(ctx, time) {
    // The room: dark surround, crowd, then the ground itself.
    ctx.fillStyle = '#17202a';
    ctx.fillRect(0, HUD_H, 1280, 800 - HUD_H);
    this.crowd.draw(ctx);
    drawPitch(ctx);

    const ps = this.players().slice().sort((a, b) => a.y - b.y);
    for (const p of ps) drawPlayer(ctx, p, p === this.controlled && !this.demo, time);
    this.ball.draw(ctx);

    // Confetti over the pitch.
    for (const c of this.confetti) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.c;
      ctx.fillRect(-4, -2.4, 8, 4.8);
      ctx.restore();
    }

    if (this.charging && this.controlled) this.drawChargeBar(ctx);
    this.drawHUD(ctx);
    if (this.tag) this.drawTag(ctx);
    if (this.banner) this.drawBanner(ctx);
    if (this.state === 'title') this.drawTitle(ctx);
    if (this.state === 'fulltime') this.drawFulltime(ctx);
    if (this.paused) this.drawCenterNote(ctx, 'PAUSED');
  }

  drawChargeBar(ctx) {
    const p = this.controlled;
    const w = 58;
    const x = p.x - w / 2;
    const y = p.y - p.r - 24;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x - 2, y - 2, w + 4, 10);
    const hue = 110 - this.charge * 110;
    ctx.fillStyle = `hsl(${hue} 90% 55%)`;
    ctx.fillRect(x, y, w * this.charge, 6);
  }

  drawHUD(ctx) {
    ctx.save();
    const grad = ctx.createLinearGradient(0, 0, 0, HUD_H);
    grad.addColorStop(0, '#1b2635');
    grad.addColorStop(1, '#10161f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW_W, HUD_H);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(0, HUD_H - 2, VIEW_W, 2);

    const drawSide = (team, score, left) => {
      const chipX = left ? 26 : VIEW_W - 26 - 30;
      ctx.fillStyle = team.shirt;
      ctx.beginPath();
      ctx.roundRect(chipX, 14, 30, 36, 6);
      ctx.fill();
      ctx.fillStyle = team.trim;
      ctx.fillRect(chipX, 28, 30, 4);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 21px "Avenir Next", sans-serif';
      ctx.textAlign = left ? 'left' : 'right';
      ctx.textBaseline = 'middle';
      const nameX = left ? 68 : VIEW_W - 68;
      ctx.fillText(team.name, nameX, 26);
      ctx.font = 'bold 30px "Avenir Next", sans-serif';
      const scoreX = left ? 68 : VIEW_W - 68;
      ctx.fillText(String(score), scoreX, 52 - 4);
      ctx.font = '600 11px "Avenir Next", sans-serif';
      ctx.fillStyle = '#8fa3b8';
      const label = team.id === 'ember' ? (this.demo ? 'CPU' : 'YOU') : 'CPU';
      ctx.fillText(label, left ? 100 : VIEW_W - 100, 52 - 4);
    };
    drawSide(TEAMS.ember, this.score.ember, true);
    drawSide(TEAMS.harbor, this.score.harbor, false);

    // The clock in the middle.
    const mm = String(Math.floor(this.clock / 60)).padStart(2, '0');
    const ss = String(Math.floor(this.clock % 60)).padStart(2, '0');
    ctx.fillStyle = '#ffd93b';
    ctx.font = 'bold 30px "SF Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${mm}:${ss}`, VIEW_W / 2, 30);
    ctx.fillStyle = '#8fa3b8';
    ctx.font = '600 11px "Avenir Next", sans-serif';
    const phase = this.state === 'fulltime' ? 'FULL TIME' : this.half === 1 ? 'FIRST HALF' : 'SECOND HALF';
    ctx.fillText(phase, VIEW_W / 2, 52);
    if (this.demo && this.state !== 'title') {
      ctx.fillStyle = '#39b5a8';
      ctx.font = 'bold 12px "Avenir Next", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('AUTO DEMO', VIEW_W - 330, 30);
    }
    ctx.restore();
  }

  drawTag(ctx) {
    const a = clamp(1 - Math.abs(this.tag.t / this.tag.dur - 0.5) * 2.4, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = 'bold 15px "Avenir Next", sans-serif';
    const w = ctx.measureText(this.tag.text).width + 30;
    ctx.fillStyle = 'rgba(10, 15, 22, 0.82)';
    ctx.beginPath();
    ctx.roundRect(VIEW_W / 2 - w / 2, HUD_H + 12, w, 30, 15);
    ctx.fill();
    ctx.fillStyle = '#ffd93b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.tag.text, VIEW_W / 2, HUD_H + 28);
    ctx.restore();
  }

  drawBanner(ctx) {
    const b = this.banner;
    const inT = clamp(b.t / 0.28, 0, 1);
    const outT = clamp((b.dur - b.t) / 0.35, 0, 1);
    const a = Math.min(inT, outT);
    const scale = 0.8 + 0.2 * inT;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(VIEW_W / 2, 400);
    ctx.scale(scale, scale);
    ctx.font = '900 96px "Avenir Next", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 14;
    ctx.strokeStyle = 'rgba(8, 12, 18, 0.85)';
    ctx.strokeText(b.title, 0, 0);
    ctx.fillStyle = b.color;
    ctx.fillText(b.title, 0, 0);
    ctx.font = 'bold 25px "Avenir Next", sans-serif';
    ctx.lineWidth = 8;
    ctx.strokeText(b.sub, 0, 74);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(b.sub, 0, 74);
    ctx.restore();
  }

  drawCenterNote(ctx, text) {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 12, 18, 0.55)';
    ctx.fillRect(0, HUD_H, VIEW_W, 800 - HUD_H);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 54px "Avenir Next", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, VIEW_W / 2, 420);
    ctx.restore();
  }

  drawTitle(ctx) {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 13, 20, 0.62)';
    ctx.fillRect(0, HUD_H, VIEW_W, 800 - HUD_H);
    // A ball crest.
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(VIEW_W / 2, 268, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1f2937';
    ctx.beginPath();
    ctx.arc(VIEW_W / 2, 268, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 74px "Avenir Next", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('POCKET LEAGUE', VIEW_W / 2, 356);
    ctx.fillStyle = '#ffd93b';
    ctx.font = '600 21px "Avenir Next", sans-serif';
    ctx.fillText('A tiny browser soccer game — Ember Athletic vs Harbor Rovers', VIEW_W / 2, 396);
    ctx.fillStyle = '#cfd8dc';
    ctx.font = '17px "Avenir Next", sans-serif';
    const lines = [
      'WASD or arrows — move your player (he switches automatically)',
      'J — pass     ·     hold K — charge a shot, release to fire     ·     Shift — sprint on stamina',
      'Click any spot on the pitch to pass the ball there',
      'Two halves of 75 seconds. Most goals when the clock runs out wins.',
    ];
    lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 452 + i * 27));
    const blink = Math.sin(performance.now() / 380) > -0.2;
    if (blink) {
      ctx.fillStyle = '#7CFC98';
      ctx.font = 'bold 23px "Avenir Next", sans-serif';
      ctx.fillText('PRESS ENTER OR CLICK TO KICK OFF', VIEW_W / 2, 596);
    }
    ctx.fillStyle = '#8fa3b8';
    ctx.font = '14px "Avenir Next", sans-serif';
    ctx.fillText('Just watching? The teams play an auto demo on their own.', VIEW_W / 2, 630);
    ctx.restore();
  }

  drawFulltime(ctx) {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 13, 20, 0.66)';
    ctx.fillRect(0, HUD_H, VIEW_W, 800 - HUD_H);
    const w = 560;
    const h = 330;
    const x = VIEW_W / 2 - w / 2;
    const y = 250;
    ctx.fillStyle = '#141d29';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd93b';
    ctx.font = '900 40px "Avenir Next", sans-serif';
    ctx.fillText('FULL TIME', VIEW_W / 2, y + 58);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 30px "Avenir Next", sans-serif';
    ctx.fillText(`EMBER ${this.score.ember} — ${this.score.harbor} HARBOR`, VIEW_W / 2, y + 112);
    ctx.fillStyle = '#7CFC98';
    ctx.font = 'bold 21px "Avenir Next", sans-serif';
    ctx.fillText(this.resultLine(), VIEW_W / 2, y + 152);
    const possTotal = Math.max(1, this.stats.poss.ember + this.stats.poss.harbor);
    const possE = Math.round((this.stats.poss.ember / possTotal) * 100);
    ctx.fillStyle = '#cfd8dc';
    ctx.font = '17px "Avenir Next", sans-serif';
    ctx.fillText(`Shots — Ember ${this.stats.shots.ember} · Harbor ${this.stats.shots.harbor}`, VIEW_W / 2, y + 202);
    ctx.fillText(`Possession — Ember ${possE}% · Harbor ${100 - possE}%`, VIEW_W / 2, y + 234);
    ctx.fillStyle = '#8fa3b8';
    ctx.font = '600 16px "Avenir Next", sans-serif';
    ctx.fillText('Press ENTER or click to play again', VIEW_W / 2, y + 288);
    ctx.restore();
  }

  // ---- staging hooks for screenshots (used by demo.js) ------------------------------

  debugSetClock(seconds) {
    this.clock = seconds;
    this.half = seconds < HALF_LEN ? 1 : 2;
  }

  debugSetScore(ember, harbor) {
    this.score.ember = ember;
    this.score.harbor = harbor;
  }

  debugSetStats(shotsEmber, shotsHarbor, possEmber, possHarbor) {
    this.stats.shots.ember = shotsEmber;
    this.stats.shots.harbor = shotsHarbor;
    this.stats.poss.ember = possEmber;
    this.stats.poss.harbor = possHarbor;
  }

  debugGoal(teamId) {
    const side = this.teamsOf(teamId)[0].attackDir;
    this.onGoal(teamId, side);
  }

  debugFulltime() {
    this.enterFulltime();
  }
}
