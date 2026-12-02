// The race itself: cars, laps, positions, countdown, skid marks and particles, with no
// drawing and no browser in it. main.js drives it live; shots.js drives it headlessly with
// the autopilot to stage the screenshots. step() advances one fixed step and returns the
// events of that step, so the caller can play sounds without the race knowing about audio.
import { BOOST_PADS, DRIVERS, LAPS, STEP, TRACK_HALF_WIDTH } from './config.js';
import { createRandom } from './random.js';
import { collideCars, createCar, kmh, placeOnGrid, stepCar } from './car.js';
import { driveAI } from './ai.js';
import { TRACK } from './track.js';

export const RACE_COUNTDOWN_SECONDS = 3.2;

const boostPadS = BOOST_PADS.map((p) => TRACK.length * p.at);

function makeParticles(random) {
  return {
    list: [],
    add(x, y, color, count, speed, size, life) {
      for (let i = 0; i < count; i += 1) {
        const a = random() * Math.PI * 2;
        const v = speed * (0.4 + random() * 0.8);
        this.list.push({
          x, y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          color, size: size * (0.6 + random() * 0.8),
          life: life * (0.6 + random() * 0.8),
          max: life,
        });
      }
      if (this.list.length > 420) this.list.splice(0, this.list.length - 420);
    },
    step(dt) {
      for (let i = this.list.length - 1; i >= 0; i -= 1) {
        const p = this.list[i];
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.94;
        if (p.life <= 0) this.list.splice(i, 1);
      }
    },
  };
}

export function createRace(seed) {
  const random = createRandom(seed);
  const cars = DRIVERS.map((driver, i) => createCar(driver, i));
  const particles = makeParticles(random);
  const race = {
    cars,
    player: cars[0],
    marks: [],
    particles,
    screen: 'title',
    raceTime: 0,
    countdown: RACE_COUNTDOWN_SECONDS,
    countdownDone: false,
    message: '',
    messageColor: '',
    messageUntil: 0,
    finishedAt: 0,
    bestLapMs: 0,
    shake: 0,
    random,
  };
  return race;
}

export function resetRace(race) {
  race.cars.forEach((car, i) => placeOnGrid(car, i));
  race.marks = [];
  race.particles.list = [];
  race.screen = 'countdown';
  race.raceTime = 0;
  race.countdown = RACE_COUNTDOWN_SECONDS;
  race.countdownDone = false;
  race.message = '';
  race.messageUntil = 0;
  race.finishedAt = 0;
  race.shake = 0;
}

function showMessage(race, text, color, seconds) {
  race.message = text;
  race.messageColor = color;
  race.messageUntil = race.raceTime + seconds;
}

function rankCars(race) {
  const sorted = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((car, i) => {
    car.position = i + 1;
  });
}

/**
 * One fixed step. `playerControl` is { steer, throttle } for the player's car; when
 * `autopilot` is true the player's car is driven by the AI instead (screenshot scenes).
 * Returns events: { lap, finished, boost, scrape, go }.
 */
export function stepRace(race, dt, playerControl, autopilot) {
  const events = { lap: false, finished: false, boost: false, scrape: false, go: false };
  if (race.screen === 'countdown') {
    race.countdown -= dt;
    if (race.countdown <= 0) {
      race.screen = 'racing';
      race.countdownDone = true;
      events.go = true;
    }
    return events;
  }
  if (race.screen !== 'racing') return events;

  race.raceTime += dt;
  const player = race.player;
  for (const car of race.cars) {
    const control = car === player && !autopilot
      ? playerControl
      : driveAI(car, player.progress, dt, car === player && autopilot);
    const before = { x: car.x, y: car.y };
    const ev = stepCar(car, control, dt, race.raceTime, boostPadS);
    if (car === player) {
      if (ev.lap) {
        events.lap = true;
        const lapMs = car.lapTimes[car.lapTimes.length - 1] * 1000;
        if (!race.bestLapMs || lapMs < race.bestLapMs) race.bestLapMs = lapMs;
        if (car.lap === LAPS) showMessage(race, 'FINAL LAP!', '#ffc93c', 2.5);
        else showMessage(race, `LAP ${car.lap}/${LAPS}`, '#ffffff', 1.6);
      }
      if (ev.finished) {
        events.finished = true;
        race.finishedAt = race.raceTime;
        showMessage(race, 'FINISH!', '#37e05a', 3);
      }
      if (ev.boost) {
        events.boost = true;
        race.particles.add(car.x, car.y, '#ffc93c', 14, 260, 5, 0.5);
      }
      if (ev.scrape) {
        events.scrape = true;
        race.shake = 7;
      }
      if (car.drifting) {
        race.marks.push({
          x1: before.x, y1: before.y, x2: car.x, y2: car.y, alpha: 0.5,
        });
        if (race.marks.length > 500) race.marks.splice(0, race.marks.length - 500);
        if (Math.random() < 0.5) race.particles.add(car.x, car.y, '#cfc4ae', 1, 60, 4, 0.7);
      } else if (car.offTrack && Math.abs(car.speed) > 120) {
        race.particles.add(car.x, car.y, '#b9a06a', 2, 90, 5, 0.8);
      }
      if (car.boosting > 0) {
        race.particles.add(
          car.x - Math.cos(car.angle) * 26, car.y - Math.sin(car.angle) * 26,
          '#ff8c1a', 2, 120, 4, 0.35,
        );
      }
    }
  }
  // Car-to-car contact.
  for (let i = 0; i < race.cars.length; i += 1) {
    for (let j = i + 1; j < race.cars.length; j += 1) {
      if (collideCars(race.cars[i], race.cars[j])) {
        if (race.cars[i] === player || race.cars[j] === player) race.shake = Math.max(race.shake, 4);
      }
    }
  }
  rankCars(race);
  race.particles.step(dt);
  for (let i = race.marks.length - 1; i >= 0; i -= 1) {
    race.marks[i].alpha -= dt * 0.22;
    if (race.marks[i].alpha <= 0.03) race.marks.splice(i, 1);
  }
  if (race.message && race.raceTime > race.messageUntil) race.message = '';
  if (race.player.wrongWay > 1.2) {
    showMessage(race, 'WRONG WAY!', '#ff2e2e', 0.5);
  }
  return events;
}

export { kmh, LAPS, STEP, TRACK_HALF_WIDTH };
