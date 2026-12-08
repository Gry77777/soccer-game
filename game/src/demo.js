// demo.js — the attract mode of Pocket League. Left alone, the game starts
// an AI-versus-AI demo on its own and restarts it after full time, so the
// ground is never empty. This module also stages the scenes the entry's
// screenshots are taken from: each one is the game's real state (a live
// demo, a shot in flight, the real goal routine, the real full-time panel),
// never a picture pasted over the game.

import { PITCH, CENTER } from './pitch.js';
import { TEAMS } from './players.js';

export class DemoDirector {
  constructor(match) {
    this.match = match;
    this.fulltimeWait = 0;
  }

  update(dt) {
    const m = this.match;
    if (m.state === 'title' && m.idleTime > 9 && !m.demo) {
      m.startMatch(true);
    }
    if (m.state === 'fulltime' && m.demo) {
      this.fulltimeWait += dt;
      if (this.fulltimeWait > 6.5) {
        this.fulltimeWait = 0;
        m.startMatch(true);
      }
    }
  }
}

function freshDemo(match, emberScore, harborScore, clock) {
  match.startMatch(true);
  match.debugSetScore(emberScore, harborScore);
  match.debugSetClock(clock);
}

// A live demo moment: kickoff has just become open play, the scoreboard
// already tells a story (Ember lead 1–0 in the 64th minute of match time).
export function stageCover(match) {
  freshDemo(match, 1, 0, 63);
}

// A shot in flight: Ember's number 9 has just struck it from the edge of
// the box, the ball is rising towards the far corner, the Harbor keeper is
// off his line and diving, and two defenders are chasing back.
export function stageAttack(match) {
  freshDemo(match, 1, 0, 71);
  match.state = 'play';
  const ember = match.teamsOf('ember');
  const harbor = match.teamsOf('harbor');
  const fw = ember.find((p) => p.num === 9);
  fw.x = PITCH.x + PITCH.w * 0.795;
  fw.y = CENTER.y - 64;
  fw.face = 0;
  const support = ember.find((p) => p.num === 10);
  support.x = PITCH.x + PITCH.w * 0.83;
  support.y = CENTER.y + 96;
  const dfA = harbor.find((p) => p.num === 4);
  dfA.x = PITCH.x + PITCH.w * 0.885;
  dfA.y = CENTER.y + 58;
  dfA.face = Math.PI;
  const dfB = harbor.find((p) => p.num === 5);
  dfB.x = PITCH.x + PITCH.w * 0.9;
  dfB.y = CENTER.y - 128;
  dfB.face = Math.PI;
  const gk = harbor.find((p) => p.role === 'GK');
  gk.x = PITCH.x + PITCH.w - 22;
  gk.y = CENTER.y - 16;
  gk.face = Math.PI;
  gk.diveTimer = 0.45;
  const ball = match.ball;
  ball.placeAt(fw.x + 34, fw.y + 8);
  ball.vx = 880;
  ball.vy = 30;
  ball.z = 7;
  ball.vz = 150;
  ball.lastTouch = TEAMS.ember;
}

// The goal itself, through the game's own goal routine: banner, confetti,
// a bouncing crowd, and the score moved to 2–0.
export function stageGoal(match) {
  freshDemo(match, 1, 0, 74);
  match.debugGoal('ember');
}

// The end: the full-time panel over the pitch, Ember home 2–1.
export function stageFulltime(match) {
  freshDemo(match, 2, 1, 149);
  match.debugSetStats(8, 6, 81, 69);
  match.debugFulltime();
}

export function stageScene(match, name) {
  switch (name) {
    case 'cover':
      stageCover(match);
      break;
    case 'attack':
      stageAttack(match);
      break;
    case 'goal':
      stageGoal(match);
      break;
    case 'fulltime':
      stageFulltime(match);
      break;
    case 'kickoff':
      match.startMatch(true);
      break;
    default:
      stageCover(match);
  }
}
