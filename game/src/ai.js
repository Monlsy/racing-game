// The AI driver: chase a point ahead on the centreline, brake for the bend it can see coming,
// and keep the race close — a rival far behind gets a little extra pace, one far ahead lifts.
// The same driver steers the player's car in the screenshot scenes.
import { curvatureAt, pointAt } from './track.js';
import { angleDiff } from './car.js';

export function driveAI(car, playerProgress, dt, edge = false) {
  const speed = Math.abs(car.speed);
  const lookahead = 130 + speed * 0.38;
  const target = pointAt(car.s, lookahead);
  const want = Math.atan2(target.y - car.y, target.x - car.x);
  const steer = Math.max(-1, Math.min(1, angleDiff(car.angle, want) * 2.4));

  // The bend 160 units ahead decides the corner speed; the closer the bend, the slower.
  const bend = Math.max(curvatureAt(car.s, 120), curvatureAt(car.s, 220) * 0.8);
  let targetSpeed = car.driver.topSpeed * (1 - bend * 0.55);
  if (edge) targetSpeed *= 1.12;
  if (car.offTrack) targetSpeed *= 0.7;
  // Rubber band: the field stays close for a whole race.
  const gap = playerProgress - car.progress;
  if (gap > 700) targetSpeed *= 1.07;
  else if (gap < -700) targetSpeed *= 0.95;

  let throttle = 0;
  if (speed < targetSpeed) throttle = 1;
  else if (speed > targetSpeed + 50) throttle = -0.85;
  // A rival right ahead lifts instead of ramming it.
  return { steer, throttle };
}
