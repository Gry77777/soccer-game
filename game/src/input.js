// input.js — keyboard and mouse for the player's team. Movement on WASD or
// arrows, J (or Z) passes, K (or X) shoots with a charge, Shift (or L)
// sprints, Space switches the controlled player, and a mouse click passes
// the ball to that spot on the pitch. Also the global keys: Enter starts or
// restarts, P pauses, M mutes.

export class Input {
  constructor(canvas, toWorld) {
    this.keys = new Set();
    this.canvas = canvas;
    this.toWorld = toWorld; // (clientX, clientY) -> pitch pixels
    this.clickPass = null; // {x, y} pitch point queued by a mouse click
    this.pressed = new Set(); // keys that went down this frame
    this.anyGesture = false; // for audio unlock
    this.shootHeld = false;
    this.shootReleased = false;

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!this.keys.has(k)) this.pressed.add(k);
      this.keys.add(k);
      this.anyGesture = true;
      if (k === 'k' || k === 'x') this.shootHeld = true;
    });
    window.addEventListener('keyup', (e) => {
      const k = e.key.toLowerCase();
      this.keys.delete(k);
      if (k === 'k' || k === 'x') {
        this.shootHeld = false;
        this.shootReleased = true;
      }
    });
    canvas.addEventListener('pointerdown', (e) => {
      this.anyGesture = true;
      const p = this.toWorld(e.clientX, e.clientY);
      this.clickPass = p;
      this.pressed.add('pointer');
    });
    canvas.addEventListener('pointermove', (e) => {
      this.pointer = this.toWorld(e.clientX, e.clientY);
    });
  }

  endFrame() {
    this.pressed.clear();
    this.shootReleased = false;
    this.clickPass = null;
  }

  // Movement vector in pitch space, -1..1 on each axis.
  moveVector() {
    let x = 0;
    let y = 0;
    if (this.keys.has('a') || this.keys.has('arrowleft')) x -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) x += 1;
    if (this.keys.has('w') || this.keys.has('arrowup')) y -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) y += 1;
    if (x !== 0 && y !== 0) {
      x *= Math.SQRT1_2;
      y *= Math.SQRT1_2;
    }
    return { x, y };
  }

  sprinting() {
    return this.keys.has('shift') || this.keys.has('l');
  }

  passPressed() {
    return this.pressed.has('j') || this.pressed.has('z');
  }

  switchPressed() {
    return this.pressed.has(' ');
  }

  startPressed() {
    return this.pressed.has('enter');
  }

  pausePressed() {
    return this.pressed.has('p');
  }

  mutePressed() {
    return this.pressed.has('m');
  }
}
