// Boot and the one loop: input is read every frame, the race advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The
// game moves between five screens: title, countdown, racing, paused and finished.
//
// ?seed=N fixes the random pattern. ?shot=start|play|duel|finish (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createRace, resetRace, stepRace } from './race.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import {
  BUTTONS,
  SCREEN_COUNTDOWN,
  SCREEN_FINISHED,
  SCREEN_PAUSED,
  SCREEN_RACING,
  SCREEN_TITLE,
  createRenderer,
} from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const race = createRace(seed);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, race);
  let painted = 0;
  function paint() {
    renderer.draw({
      screen: scene.screen,
      cars: race.cars,
      raceTime: scene.raceTime,
      countdown: scene.countdown,
      message: scene.message,
      messageColor: scene.messageColor,
      marks: race.marks,
      particles: race.particles.list,
      bestLapMs: scene.bestLapMs,
      pressedButtons: {},
      shake: 0,
      snap: true,
      now: performance.now(),
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput();
  input.bindButton(BUTTONS.left, 'left');
  input.bindButton(BUTTONS.right, 'right');
  input.bindButton(BUTTONS.brake, 'brake');
  input.bindButton(BUTTONS.gas, 'gas');
  let screen = SCREEN_TITLE;
  let bestLapMs = readBest();
  let accumulator = 0;
  let last = performance.now();
  let finishedShownAt = 0;

  canvas.addEventListener('pointerdown', (event) => {
    audio.unlock();
    const p = renderer.toLogical(event.clientX, event.clientY);
    input.press(p.x, p.y);
  });
  canvas.addEventListener('pointerup', (event) => {
    const p = renderer.toLogical(event.clientX, event.clientY);
    input.release(p.x, p.y);
  });
  canvas.addEventListener('pointercancel', () => input.release(-1, -1));

  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    resetRace(race);
    race.bestLapMs = bestLapMs;
    screen = SCREEN_COUNTDOWN;
    announce('Race starting. Three, two, one, go.');
  }

  function finishRace() {
    screen = SCREEN_FINISHED;
    finishedShownAt = race.raceTime;
    if (race.bestLapMs && (!bestLapMs || race.bestLapMs < bestLapMs)) {
      bestLapMs = race.bestLapMs;
      saveBest(bestLapMs);
    }
    const player = race.player;
    announce(`Race over. You finished P${player.position}. Best lap ${renderer.formatTime(bestLapMs)}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) startRace();
    else if (actions & ACTION_CONFIRM && screen === SCREEN_TITLE) startRace();
    else if (actions & ACTION_CONFIRM && screen === SCREEN_FINISHED) startRace();
    else if (actions & ACTION_PAUSE && (screen === SCREEN_RACING || screen === SCREEN_COUNTDOWN)) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PAUSED) {
      screen = race.countdownDone ? SCREEN_RACING : SCREEN_COUNTDOWN;
      announce('Racing.');
    }
  }

  function step() {
    if (screen !== SCREEN_COUNTDOWN && screen !== SCREEN_RACING) return;
    // During the countdown the race module holds the cars; racing starts on GO.
    const control = { steer: input.steer(), throttle: input.throttle() };
    const events = stepRace(race, STEP, control, false);
    // The race module owns the countdown: when it flips to racing, this loop's screen
    // follows, or the countdown lights would stay painted over the race.
    if (screen === SCREEN_COUNTDOWN && race.countdownDone) screen = SCREEN_RACING;
    if (events.go) {
      audio.countBeep(true);
      announce('Go!');
    }
    if (events.lap) audio.lapChime();
    if (events.boost) audio.boost();
    if (events.scrape) audio.scrape();
    if (events.finished) {
      audio.finish();
      // Confetti at the line for the player.
      for (let i = 0; i < 60; i += 1) {
        race.particles.add(
          race.player.x, race.player.y,
          ['#ffc93c', '#ff5a1f', '#19b8ff', '#7ee081'][i % 4],
          1, 320, 5, 1.4,
        );
      }
    }
    if (race.player.finished && race.raceTime - race.finishedAt > 1.6 && screen !== SCREEN_FINISHED) {
      finishRace();
    }
    // Keep the countdown beeps in step with the lights.
    const whole = Math.ceil(race.countdown);
    if (screen === SCREEN_COUNTDOWN && whole < 4 && whole !== step.lastBeep) {
      step.lastBeep = whole;
      if (whole > 0) audio.countBeep(false);
    }
  }
  step.lastBeep = 4;

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE) {
      // The title screen's backdrop: cars idle on the grid while the camera rests on the
      // start straight.
      race.screen = 'title';
    } else if (screen === SCREEN_COUNTDOWN || screen === SCREEN_RACING) {
      while (accumulator >= STEP && (screen === SCREEN_COUNTDOWN || screen === SCREEN_RACING)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const player = race.player;
    audio.update(player.speed, player.driver.topSpeed, input.throttle(), player.drifting, screen === SCREEN_RACING);
    renderer.draw({
      screen,
      cars: race.cars,
      raceTime: race.raceTime,
      countdown: race.countdown,
      message: race.message,
      messageColor: race.messageColor,
      marks: race.marks,
      particles: race.particles.list,
      bestLapMs,
      pressedButtons: input.buttons,
      shake: race.shake,
      now,
    });
    race.shake = 0;
  }

  // Leaving the tab pauses a running race rather than letting rivals drive unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (screen === SCREEN_RACING || screen === SCREEN_COUNTDOWN)) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  race.screen = 'title';
  announce('Ember Circuit GP. Press Enter or click to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
