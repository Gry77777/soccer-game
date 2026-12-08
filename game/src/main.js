// main.js — Pocket League's bootstrap: the canvas, the game loop, the
// keys that work everywhere (Enter to start, P pause, M mute), the demo
// director, and the PocketLeague staging hooks the screenshots are taken
// through. Everything else lives in the module named for its job.

import { Match } from './match.js';
import { Input } from './input.js';
import { SoundEngine } from './audio.js';
import { DemoDirector, stageScene } from './demo.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const sound = new SoundEngine();
const match = new Match(sound);
const director = new DemoDirector(match);

function toWorld(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * canvas.width,
    y: ((clientY - rect.top) / rect.height) * canvas.height,
  };
}

const input = new Input(canvas, toWorld);

// Query switches: ?demo=1 starts the attract mode at once, and
// ?scene=cover|attack|goal|fulltime stages that scene for a screenshot.
const params = new URLSearchParams(location.search);
if (params.get('demo') === '1') {
  match.startMatch(true);
  sound.unlock();
}
if (params.has('scene')) {
  stageScene(match, params.get('scene'));
  sound.unlock();
}

// The staging surface: real game state only, the same calls demo.js makes.
window.PocketLeague = {
  match,
  stage: (name) => stageScene(match, name),
  startDemo: () => match.startMatch(true),
  startMatch: () => match.startMatch(false),
  state: () => ({
    state: match.state,
    score: { ...match.score },
    clock: Math.floor(match.clock),
    half: match.half,
    demo: match.demo,
  }),
};

let last = performance.now();
let soundTried = false;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.05) dt = 0.05; // a stalled tab must not teleport the players
  if (dt <= 0) return;

  if (input.anyGesture && !soundTried) {
    sound.unlock();
    soundTried = true;
  }
  if (input.mutePressed()) sound.setMuted(!sound.muted);

  // Keys that work in every state.
  if (match.state === 'title') {
    if (input.startPressed() || input.pressed.has('pointer')) {
      sound.unlock();
      sound.uiClick();
      match.startMatch(false);
    }
  } else if (match.state === 'fulltime') {
    if (input.startPressed() || input.pressed.has('pointer')) {
      sound.unlock();
      sound.uiClick();
      match.startMatch(match.demo);
    }
  } else if (input.pausePressed()) {
    match.paused = !match.paused;
  }

  director.update(dt);
  match.update(dt, input);
  match.draw(ctx, now / 1000);
  input.endFrame();
}

requestAnimationFrame(frame);
