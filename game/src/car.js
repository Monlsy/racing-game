// One racing car: its physics, its place on the circuit and its race state. The car keeps a
// velocity vector separate from its heading, so hard steering at speed makes it drift instead
// of turning on rails; grip pulls the velocity back toward the heading.
import { CAR, LAPS, TRACK_HALF_WIDTH } from './config.js';
import { lateralOffset, nearestIndex, pointAt, sampleS, TRACK } from './track.js';

function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function createCar(driver, gridIndex) {
  const start = pointAt(0, -70 - gridIndex * 55);
  const lateral = gridIndex % 2 === 0 ? -34 : 34;
  const nx = -Math.sin(start.angle);
  const ny = Math.cos(start.angle);
  const car = {
    driver,
    x: start.x + nx * lateral,
    y: start.y + ny * lateral,
    angle: start.angle,
    vx: 0,
    vy: 0,
    speed: 0,
    steer: 0,
    throttle: 0,
    sampleIndex: nearestIndex(start.x, start.y, 0).index,
    s: 0,
    lap: 1,
    progress: 0,
    lastProgress: 0,
    wrongWay: 0,
    offTrack: false,
    drifting: false,
    boosting: 0,
    boostCooldown: 0,
    finished: false,
    finishTime: 0,
    lapTimes: [],
    lapStart: 0,
    raceTime: 0,
    position: gridIndex + 1,
    gridIndex,
  };
  return car;
}

/** Move the grid slot `gridIndex` behind the line, facing the start straight. */
export function placeOnGrid(car, gridIndex) {
  const start = pointAt(0, -70 - gridIndex * 55);
  const lateral = gridIndex % 2 === 0 ? -34 : 34;
  const nx = -Math.sin(start.angle);
  const ny = Math.cos(start.angle);
  car.x = start.x + nx * lateral;
  car.y = start.y + ny * lateral;
  car.angle = start.angle;
  car.vx = 0;
  car.vy = 0;
  car.speed = 0;
  car.sampleIndex = nearestIndex(car.x, car.y, 0).index;
  car.s = 0;
  car.lap = 1;
  car.progress = -70 - gridIndex * 55;
  car.lastProgress = car.progress;
  car.finished = false;
  car.finishTime = 0;
  car.lapTimes = [];
  car.lapStart = 0;
  car.raceTime = 0;
  car.boosting = 0;
  car.boostCooldown = 0;
  car.wrongWay = 0;
}

/**
 * One fixed step. `control` is { steer: -1..1, throttle: -1..1 } where throttle 1 is the gas
 * and -1 is brake/reverse. `raceTime` is the running clock; `boostPads` are arc distances.
 * Returns flags: { lap, finished, boost, scrape }.
 */
export function stepCar(car, control, dt, raceTime, boostPads) {
  const events = { lap: false, finished: false, boost: false, scrape: false };
  const driver = car.driver;
  car.steer = control.steer;
  car.throttle = control.throttle;

  const topSpeed = driver.topSpeed * (car.boosting > 0 ? 1.28 : 1);
  const forward = Math.cos(car.angle) * car.vx + Math.sin(car.angle) * car.vy;

  // Lengthwise: gas, brake, reverse, drag.
  if (control.throttle > 0) car.speed += driver.accel * control.throttle * dt;
  else if (control.throttle < 0) {
    if (forward > 20) car.speed -= CAR.brake * dt;
    else car.speed -= driver.accel * 0.55 * dt;
  }
  const drag = car.offTrack ? 1.5 : 0.32;
  car.speed -= car.speed * drag * dt;
  if (car.speed > topSpeed) car.speed = Math.max(topSpeed, car.speed - 1400 * dt);
  if (car.speed < -CAR.reverseMax) car.speed = -CAR.reverseMax;
  if (Math.abs(car.speed) < 4 && control.throttle === 0) car.speed = 0;

  // Steering: less bite the faster the car goes; at speed a hard steer breaks traction.
  const speedFactor = Math.min(1, Math.abs(car.speed) / 200);
  const gripFactor = car.offTrack ? 0.55 : 1;
  const turnRate = control.steer * 2.9 * speedFactor * gripFactor * (1 - Math.min(0.5, Math.abs(car.speed) / topSpeed) * 0.55);
  car.angle += turnRate * dt * (car.speed >= 0 ? 1 : -1);

  // Velocity chases the heading; the gap between them is the drift.
  const hx = Math.cos(car.angle);
  const hy = Math.sin(car.angle);
  const grip = car.drifting ? 3.2 : driver.grip;
  const blend = Math.min(1, grip * dt);
  car.vx += (hx * car.speed - car.vx) * blend;
  car.vy += (hy * car.speed - car.vy) * blend;
  const velAngle = Math.atan2(car.vy, car.vx);
  const slip = Math.abs(angleDiff(car.angle, velAngle));
  car.drifting = Math.abs(car.speed) > 380 && Math.abs(control.steer) > 0.65 && slip > 0.16;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Where the car is on the circuit, and whether it is on the asphalt.
  const near = nearestIndex(car.x, car.y, car.sampleIndex);
  car.sampleIndex = near.index;
  car.offTrack = near.distance > TRACK_HALF_WIDTH;
  const sNow = sampleS(car.sampleIndex);
  const prevS = car.s;
  car.s = sNow;
  let ds = sNow - prevS;
  if (ds > TRACK.length / 2) ds -= TRACK.length;
  if (ds < -TRACK.length / 2) ds += TRACK.length;
  car.progress += ds;
  if (car.progress < car.lastProgress - 2) car.wrongWay += dt;
  else car.wrongWay = Math.max(0, car.wrongWay - dt * 2);
  car.lastProgress = car.progress;

  // The wall: past the runoff the car is pushed back onto the track.
  const runOff = TRACK_HALF_WIDTH + 70;
  if (near.distance > runOff) {
    const p = TRACK.samples[car.sampleIndex];
    const dx = car.x - p.x;
    const dy = car.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    car.x = p.x + (dx / d) * runOff;
    car.y = p.y + (dy / d) * runOff;
    car.vx *= 0.55;
    car.vy *= 0.55;
    car.speed *= 0.6;
    events.scrape = true;
  }

  // Speed pads: a burst when the car crosses one (once per pad per lap, roughly).
  if (car.boostCooldown > 0) car.boostCooldown -= dt;
  if (car.boosting > 0) car.boosting -= dt;
  for (const pad of boostPads) {
    if (car.boostCooldown <= 0 && Math.abs(((car.s - pad) % TRACK.length + TRACK.length) % TRACK.length) < 26) {
      car.boosting = CAR.boostTime;
      car.boostCooldown = 4;
      events.boost = true;
    }
  }

  // Laps: crossing the line means progress passed a whole lap of the circuit.
  const lapLine = car.lap * TRACK.length;
  if (!car.finished && car.progress >= lapLine) {
    const lapTime = raceTime - car.lapStart;
    car.lapTimes.push(lapTime);
    car.lapStart = raceTime;
    if (car.lap >= LAPS) {
      car.finished = true;
      car.finishTime = raceTime;
      events.finished = true;
    } else {
      car.lap += 1;
      events.lap = true;
    }
  }
  car.raceTime = raceTime;
  return events;
}

/** Push two overlapping cars apart so they cannot drive through each other. */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = 44;
  if (d === 0 || d >= min) return false;
  const push = (min - d) / 2;
  const nx = dx / d;
  const ny = dy / d;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const damp = 0.82;
  a.vx *= damp;
  a.vy *= damp;
  b.vx *= damp;
  b.vy *= damp;
  return true;
}

/** Speed in km/h for the readout: the world's units read as roughly half a km/h each. */
export function kmh(car) {
  return Math.round(Math.abs(car.speed) * 0.5);
}

export { angleDiff, lateralOffset };
