// ai.js — the brains of Pocket League. Every non-controlled player gets an
// intent each tick: where to run, how hard, and — when they own the ball —
// whether to dribble, pass or shoot. The ideas are simple and visible:
// shape slides with the ball, the nearest man presses, the second contains,
// forwards run beyond the ball, and a carrier who is pressed looks for a
// pass instead of running into trouble. Shaping a move beats chasing it.

import { PITCH, CENTER, GOAL, clamp, dist } from './pitch.js';

export function attackGoalX(player) {
  return player.attackDir > 0 ? PITCH.x + PITCH.w : PITCH.x;
}

export function ownGoalX(player) {
  return player.attackDir > 0 ? PITCH.x : PITCH.x + PITCH.w;
}

function nearestFoe(foes, x, y) {
  let best = null;
  let bd = Infinity;
  for (const f of foes) {
    const d = dist(f.x, f.y, x, y);
    if (d < bd) {
      bd = d;
      best = f;
    }
  }
  return { foe: best, d: bd };
}

// Pick the pass a coach would shout for: a mate who is open, not too close,
// not impossibly far, and preferably further up the pitch than the passer.
export function choosePassTarget(match, passer, mates) {
  const goalX = attackGoalX(passer);
  let best = null;
  let bestScore = -Infinity;
  for (const m of mates) {
    if (m === passer || m.role === 'GK') continue;
    const d = dist(passer.x, passer.y, m.x, m.y);
    if (d < 55 || d > 470) continue;
    const openness = nearestFoe(match.foesOf(passer.team.id), m.x, m.y).d;
    const progress = (goalX - passer.x) * passer.attackDir - (goalX - m.x) * passer.attackDir;
    const forward = clamp(progress / 220, -0.6, 1.4);
    const score = openness * 0.9 + forward * 90 - Math.abs(d - 210) * 0.22;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

// Should this carrier shoot now? Returns an aim point or null. Shots come
// from range and a lane; a carrier under no pressure from distance holds on.
export function shootAim(match, carrier) {
  const goalX = attackGoalX(carrier);
  const dGoal = Math.abs(goalX - carrier.x);
  const laneY = clamp(carrier.y, CENTER.y - GOAL.mouth / 2, CENTER.y + GOAL.mouth / 2);
  const offLine = Math.abs(carrier.y - CENTER.y);
  if (dGoal > 330) return null;
  if (dGoal > 200 && offLine > 190) return null; // too wide to trouble the keeper
  const pressure = nearestFoe(match.foesOf(carrier.team.id), carrier.x, carrier.y).d;
  const eagerness = dGoal < 170 ? 0.95 : dGoal < 240 ? 0.62 : 0.34;
  if (pressure < 60) return null; // time to take another touch
  if (match.rng() > eagerness && pressure > 110) return null;
  // Aim inside a post, away from the middle where the keeper stands.
  const aimY = CENTER.y + (carrier.y > CENTER.y ? -1 : 1) * (GOAL.mouth / 2 - 26) * (0.55 + match.rng() * 0.4);
  return { x: goalX, y: aimY, laneY };
}

// One tick of decisions for a whole team. `skip` is the user-controlled
// player (or null in demo mode): his intent comes from the keyboard instead.
export function decideTeam(match, players, foes, skip) {
  const ball = match.ball;
  const owner = ball.owner;
  const weHaveBall = owner && owner.team === players[0].team;
  const theyHaveBall = owner && owner.team !== players[0].team;

  // Rank our outfielders by distance to the ball for pressing duties.
  const byBall = players
    .filter((p) => p.role !== 'GK')
    .slice()
    .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));

  for (const p of players) {
    if (p === skip) continue;
    if (p.role === 'GK') {
      decideKeeper(match, p, foes);
      continue;
    }
    if (owner === p) {
      decideCarrier(match, p, foes);
      continue;
    }

    const home = p.homeSpot();
    // The whole shape slides towards the ball's side of the pitch.
    const slideX = (ball.x - CENTER.x) * 0.34;
    const slideY = (ball.y - CENTER.y) * 0.30;
    let tx = home.x + slideX;
    let ty = home.y + slideY;
    let effort = 0.62;
    let sprint = false;

    if (!owner) {
      // Loose ball: the two nearest go and win it, the rest hold shape.
      const rank = byBall.indexOf(p);
      if (rank === 0) {
        tx = ball.x; ty = ball.y; effort = 1; sprint = dist(p.x, p.y, ball.x, ball.y) > 130;
      } else if (rank === 1) {
        tx = ball.x - p.attackDir * 46; ty = ball.y; effort = 0.9;
      }
    } else if (weHaveBall) {
      // In possession: forwards stretch the pitch beyond the ball,
      // midfielders offer a lane, defenders stay as the safety net.
      if (p.role === 'FW') {
        tx = home.x + slideX + p.attackDir * 120;
        ty = home.y + slideY * 0.4 + (p.num % 2 === 0 ? -26 : 26);
        effort = 0.8;
      } else if (p.role === 'MF') {
        tx = home.x + slideX * 1.25;
        effort = 0.7;
      }
    } else if (theyHaveBall) {
      const rank = byBall.indexOf(p);
      if (rank === 0) {
        // Press the carrier, hard.
        tx = owner.x; ty = owner.y; effort = 1;
        sprint = dist(p.x, p.y, owner.x, owner.y) > 120;
      } else if (rank === 1) {
        // Contain: stand on the line between ball and our goal.
        const gx = ownGoalX(p);
        tx = owner.x + (gx - owner.x) * 0.30;
        ty = owner.y + (CENTER.y - owner.y) * 0.30;
        effort = 0.92;
      } else {
        // Everyone else gets goal-side and keeps the shape compact.
        tx = home.x + slideX * 1.2 - p.attackDir * 26;
        ty = home.y + slideY * 1.15;
        effort = 0.74;
      }
    }
    p.intent = { tx, ty, effort, sprint };
  }
}

function decideCarrier(match, p, foes) {
  const ball = match.ball;
  const goalX = attackGoalX(p);
  const aim = p.kickCooldown <= 0 ? shootAim(match, p) : null;
  if (aim) {
    p.intent = { tx: p.x, ty: p.y, effort: 0.2, sprint: false, action: { type: 'shoot', aim } };
    return;
  }
  const press = nearestFoe(foes, p.x, p.y);
  const dGoal = Math.abs(goalX - p.x);
  if (p.kickCooldown <= 0 && press.d < 62) {
    const mate = choosePassTarget(match, p, match.teamsOf(p.team.id));
    if (mate) {
      p.intent = { tx: p.x, ty: p.y, effort: 0.3, sprint: false, action: { type: 'pass', mate } };
      return;
    }
  }
  // Dribble: at the goal, bending away from the nearest presser.
  let tx = goalX;
  let ty = CENTER.y + (p.y - CENTER.y) * 0.55;
  if (press.foe && press.d < 130) {
    const away = Math.sign(p.y - press.foe.y) || 1;
    ty = p.y + away * 120;
    tx = p.x + p.attackDir * 190;
  }
  const sprint = dGoal < 330 && press.d > 90;
  p.intent = { tx, ty, effort: sprint ? 1 : 0.88, sprint };
}

function decideKeeper(match, p, foes) {
  const ball = match.ball;
  const gx = ownGoalX(p);
  const inside = gx < CENTER.x ? 1 : -1; // direction from his line into the pitch
  const homeX = gx + inside * 20;
  void foes;

  // A shot on its way: dive at the line it will cross.
  if (!ball.owner && ball.freeTimer <= 0.4) {
    const toward = (gx < CENTER.x && ball.vx < -60) || (gx > CENTER.x && ball.vx > 60);
    if (toward) {
      const t = (gx - ball.x) / ball.vx;
      if (t > 0 && t < 1.1) {
        const crossY = ball.y + ball.vy * t;
        if (Math.abs(crossY - CENTER.y) < GOAL.mouth / 2 + 44 && Math.abs(ball.x - gx) < 330) {
          p.intent = { tx: homeX, ty: crossY, effort: 1, sprint: true, dive: true };
          p.diveTimer = Math.max(p.diveTimer, 0.4);
          return;
        }
      }
    }
  }

  // Loose ball on his doorstep and he is the closest of his team: come and claim it.
  const dBall = dist(p.x, p.y, ball.x, ball.y);
  if (!ball.owner && dBall < 120 && Math.abs(ball.x - gx) < 170) {
    p.intent = { tx: ball.x, ty: ball.y, effort: 1, sprint: false };
    return;
  }
  if (ball.owner === p) {
    p.intent = { tx: p.x, ty: p.y, effort: 0.1, sprint: false };
    return;
  }
  // Track the ball's height on his line, shaded towards the near post.
  const ty = CENTER.y + clamp(ball.y - CENTER.y, -1, 1) * (GOAL.mouth / 2 - 18) * 0.82;
  const advance = clamp(1 - Math.abs(ball.x - gx) / 700, 0, 0.5) * 26;
  p.intent = { tx: homeX + inside * advance, ty, effort: 0.85, sprint: false };
}
