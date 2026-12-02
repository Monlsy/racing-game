// The screenshot scenes behind ?shot=start|play|duel|finish. Each one plays the real rules
// forward from a fresh race for a fixed number of steps, steered by the same AI driver that
// steers the rivals (the player's car included), so the frame is what a real race looks like
// and the same seed always gives the same frame.
import { STEP } from './config.js';
import { resetRace, stepRace } from './race.js';
import { SCREEN_FINISHED, SCREEN_RACING, SCREEN_TITLE } from './render.js';

const SAMPLE = STEP;

/** Simulate `seconds` of race time with every car on autopilot. */
function simulate(race, seconds) {
  const steps = Math.round(seconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    stepRace(race, SAMPLE, { steer: 0, throttle: 0 }, true);
    if (race.player.finished && race.screen === 'racing') break;
  }
}

/**
 * Set `race` to the named scene (start, play, duel or finish; any other name is start) and
 * return the screen and HUD values to draw over it.
 */
export function stageShot(name, race) {
  resetRace(race);
  if (name !== 'play' && name !== 'duel' && name !== 'finish') {
    race.screen = 'title';
    return {
      screen: SCREEN_TITLE,
      raceTime: 0,
      countdown: 3,
      message: '',
      messageColor: '',
      bestLapMs: 0,
    };
  }
  if (name === 'play') {
    simulate(race, 50);
    return {
      screen: SCREEN_RACING,
      raceTime: race.raceTime,
      countdown: 0,
      message: '',
      messageColor: '',
      bestLapMs: race.bestLapMs,
    };
  }
  if (name === 'duel') {
    simulate(race, 42);
    return {
      screen: SCREEN_RACING,
      raceTime: race.raceTime,
      countdown: 0,
      message: '',
      messageColor: '',
      bestLapMs: race.bestLapMs,
    };
  }
  // finish: run the whole race until the player crosses the line, then let the field settle.
  const cap = Math.round(300 / SAMPLE);
  for (let i = 0; i < cap; i += 1) {
    stepRace(race, SAMPLE, { steer: 0, throttle: 0 }, true);
    if (race.player.finished) break;
  }
  const settle = Math.round(12 / SAMPLE);
  for (let i = 0; i < settle; i += 1) stepRace(race, SAMPLE, { steer: 0, throttle: 0 }, true);
  race.screen = 'finished';
  return {
    screen: SCREEN_FINISHED,
    raceTime: race.player.finishTime || race.raceTime,
    countdown: 0,
    message: '',
    messageColor: '',
    bestLapMs: race.bestLapMs,
  };
}
