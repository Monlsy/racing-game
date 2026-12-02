// Everything the eye sees: the circuit and its scenery (painted once to an offscreen canvas),
// the cars, skid marks and particles, the HUD (lap, speed, position, timer, minimap) and the
// title, countdown, pause and results screens. The game is drawn on a fixed 1280x720 logical
// canvas and scaled to the window, so screenshots always frame the same view.
import { BOOST_PADS, CAR, FONT, FONT_DISPLAY, LAPS, PALETTE, TRACK_HALF_WIDTH, VIEW } from './config.js';
import { createRandom } from './random.js';
import { pointAt, TRACK } from './track.js';
import { kmh } from './car.js';

export const SCREEN_TITLE = 0;
export const SCREEN_COUNTDOWN = 1;
export const SCREEN_RACING = 2;
export const SCREEN_PAUSED = 3;
export const SCREEN_FINISHED = 4;

/** On-screen drive buttons, in logical 1280x720 coordinates (also the pointer hit zones). */
export const BUTTONS = {
  left: { x: 24, y: 612, w: 92, h: 84 },
  right: { x: 128, y: 612, w: 92, h: 84 },
  brake: { x: 924, y: 612, w: 118, h: 84 },
  gas: { x: 1054, y: 612, w: 118, h: 84 },
};

const WORLD = { minX: 0, minY: 0, maxX: 4000, maxY: 2600 };

function formatTime(ms) {
  if (ms == null || !Number.isFinite(ms)) return '--:--.---';
  const total = Math.max(0, Math.floor(ms));
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const random = createRandom(20261203);
  let dpr = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    scale = Math.min(w / VIEW.width, h / VIEW.height);
    offsetX = (w - VIEW.width * scale) / 2;
    offsetY = (h - VIEW.height * scale) / 2;
  }
  window.addEventListener('resize', resize);
  resize();

  // ---- static world, painted once -------------------------------------------
  const worldCanvas = document.createElement('canvas');
  worldCanvas.width = WORLD.maxX - WORLD.minX;
  worldCanvas.height = WORLD.maxY - WORLD.minY;
  paintWorld(worldCanvas.getContext('2d'), random);

  function paintWorld(wc, rnd) {
    wc.save();
    wc.translate(-WORLD.minX, -WORLD.minY);
    // Grass with mowing stripes.
    wc.fillStyle = PALETTE.grass;
    wc.fillRect(WORLD.minX, WORLD.minY, WORLD.maxX - WORLD.minX, WORLD.maxY - WORLD.minY);
    wc.fillStyle = PALETTE.grassDark;
    for (let y = WORLD.minY; y < WORLD.maxY; y += 120) {
      if (((y / 120) | 0) % 2 === 0) wc.fillRect(WORLD.minX, y, WORLD.maxX - WORLD.minX, 60);
    }
    // Grass speckle.
    for (let i = 0; i < 2600; i += 1) {
      const x = WORLD.minX + rnd() * (WORLD.maxX - WORLD.minX);
      const y = WORLD.minY + rnd() * (WORLD.maxY - WORLD.minY);
      wc.fillStyle = rnd() > 0.5 ? PALETTE.grassLight : PALETTE.grassDark;
      wc.globalAlpha = 0.25 + rnd() * 0.3;
      wc.fillRect(x, y, 3 + rnd() * 5, 2 + rnd() * 3);
    }
    wc.globalAlpha = 1;

    // A lake in the infield, top-left.
    wc.fillStyle = PALETTE.water;
    wc.beginPath();
    wc.ellipse(1770, 960, 210, 110, -0.25, 0, Math.PI * 2);
    wc.fill();
    wc.fillStyle = 'rgba(255,255,255,0.18)';
    wc.beginPath();
    wc.ellipse(1700, 915, 120, 45, -0.25, 0, Math.PI * 2);
    wc.fill();

    // Sand run-off outside the hairpin (top-right) and the last corner.
    for (const [x, y, r] of [[3435, 1170, 150], [645, 1620, 110]]) {
      wc.fillStyle = PALETTE.sand;
      wc.beginPath();
      wc.arc(x, y, r, 0, Math.PI * 2);
      wc.fill();
    }

    // The asphalt: one wide stroke along the centreline, then its white edges.
    const pts = TRACK.samples;
    const trace = (width, style) => {
      wc.beginPath();
      wc.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i += 1) wc.lineTo(pts[i].x, pts[i].y);
      wc.closePath();
      wc.lineJoin = 'round';
      wc.lineCap = 'round';
      wc.lineWidth = width;
      wc.strokeStyle = style;
      wc.stroke();
    };
    trace(TRACK_HALF_WIDTH * 2 + 16, '#2c2f36');
    trace(TRACK_HALF_WIDTH * 2, PALETTE.asphalt);
    // Centre dashes.
    wc.setLineDash([34, 44]);
    trace(5, 'rgba(255,255,255,0.55)');
    wc.setLineDash([]);
    // Edge lines.
    trace(TRACK_HALF_WIDTH * 2 - 4, 'rgba(255,255,255,0.0)');
    wc.lineWidth = 4;
    wc.strokeStyle = PALETTE.asphaltEdge;
    for (const side of [-1, 1]) {
      wc.beginPath();
      for (let i = 0; i <= pts.length; i += 1) {
        const p = pts[i % pts.length];
        const nx = -Math.sin(p.angle) * side;
        const ny = Math.cos(p.angle) * side;
        const x = p.x + nx * (TRACK_HALF_WIDTH - 5);
        const y = p.y + ny * (TRACK_HALF_WIDTH - 5);
        if (i === 0) wc.moveTo(x, y);
        else wc.lineTo(x, y);
      }
      wc.closePath();
      wc.stroke();
    }

    // Red/white curbs where the track bends: short alternating blocks on both edges.
    for (let i = 0; i < pts.length; i += 6) {
      const p = pts[i];
      const ahead = pts[(i + 14) % pts.length];
      let turn = ahead.angle - p.angle;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      if (Math.abs(turn) < 0.16) continue;
      const side = turn > 0 ? -1 : 1;
      const nx = -Math.sin(p.angle) * side;
      const ny = Math.cos(p.angle) * side;
      const block = ((i / 6) | 0) % 2 === 0 ? PALETTE.curbRed : PALETTE.curbWhite;
      wc.fillStyle = block;
      wc.save();
      wc.translate(p.x + nx * (TRACK_HALF_WIDTH + 2), p.y + ny * (TRACK_HALF_WIDTH + 2));
      wc.rotate(p.angle);
      wc.fillRect(-14, -10, 28, 20);
      wc.restore();
    }

    // Start/finish: a checkered band across the asphalt.
    const start = pointAt(0, 0);
    wc.save();
    wc.translate(start.x, start.y);
    wc.rotate(start.angle);
    for (let row = -2; row < 2; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        wc.fillStyle = (row + col) % 2 === 0 ? '#111111' : '#f5f5f5';
        wc.fillRect(-14 + col * 3.5, row * 42.5, 3.5, 42.5);
      }
    }
    wc.restore();

    // Boost pads: chevrons on the asphalt.
    for (const pad of BOOST_PADS) {
      const p = pointAt(TRACK.length * pad.at, 0);
      wc.save();
      wc.translate(p.x, p.y);
      wc.rotate(p.angle);
      wc.fillStyle = 'rgba(255, 201, 60, 0.9)';
      for (let k = -1; k <= 1; k += 1) {
        wc.beginPath();
        wc.moveTo(-18 + k * 22, -52);
        wc.lineTo(4 + k * 22, 0);
        wc.lineTo(-18 + k * 22, 52);
        wc.lineTo(-30 + k * 22, 52);
        wc.lineTo(-8 + k * 22, 0);
        wc.lineTo(-30 + k * 22, -52);
        wc.closePath();
        wc.fill();
      }
      wc.restore();
    }

    // Trees: scattered where they cannot touch the track.
    for (let i = 0; i < 240; i += 1) {
      const x = WORLD.minX + 40 + rnd() * (WORLD.maxX - WORLD.minX - 80);
      const y = WORLD.minY + 40 + rnd() * (WORLD.maxY - WORLD.minY - 80);
      let clear = true;
      for (let k = 0; k < TRACK.samples.length; k += 12) {
        const p = TRACK.samples[k];
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < TRACK_HALF_WIDTH + 70) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      const r = 13 + rnd() * 14;
      wc.fillStyle = 'rgba(0,0,0,0.25)';
      wc.beginPath();
      wc.ellipse(x + 5, y + 7, r, r * 0.8, 0, 0, Math.PI * 2);
      wc.fill();
      wc.fillStyle = rnd() > 0.5 ? PALETTE.tree : PALETTE.treeLight;
      wc.beginPath();
      wc.arc(x, y, r, 0, Math.PI * 2);
      wc.fill();
      wc.fillStyle = 'rgba(255,255,255,0.12)';
      wc.beginPath();
      wc.arc(x - r * 0.3, y - r * 0.3, r * 0.55, 0, Math.PI * 2);
      wc.fill();
    }

    // Grandstands along the start straight, and tyre stacks at the hairpin.
    wc.fillStyle = PALETTE.grandstand;
    wc.fillRect(1320, 2030, 960, 60);
    wc.fillStyle = PALETTE.grandstandRoof;
    wc.fillRect(1320, 2018, 960, 16);
    wc.fillStyle = 'rgba(255,255,255,0.25)';
    for (let x = 1340; x < 2260; x += 26) wc.fillRect(x, 2042, 12, 36);
    for (const [x, y] of [[3510, 1050], [3540, 1620], [450, 1500]]) {
      for (let k = 0; k < 5; k += 1) {
        wc.fillStyle = k % 2 === 0 ? '#1c1e22' : '#d9382b';
        wc.beginPath();
        wc.arc(x + (k % 3) * 26, y + ((k / 3) | 0) * 26, 13, 0, Math.PI * 2);
        wc.fill();
      }
    }
    wc.restore();
  }

  // ---- per-frame state -------------------------------------------------------
  let camX = 1200;
  let camY = 1250;
  let camScale = 0.62;
  let shake = 0;

  function cameraFor(player) {
    const targetScale = 0.62 - Math.min(0.09, Math.abs(player.speed) / 640 * 0.09);
    camScale += (targetScale - camScale) * 0.06;
    camX += (player.x - camX) * 0.12;
    camY += (player.y - camY) * 0.12;
    clampCamera();
    if (shake > 0) shake *= 0.86;
  }

  /** Keep the view inside the painted world so no bare background shows at the edges. */
  function clampCamera() {
    const halfW = VIEW.width / 2 / camScale;
    const halfH = VIEW.height / 2 / camScale;
    camX = Math.max(WORLD.minX + halfW, Math.min(WORLD.maxX - halfW, camX));
    camY = Math.max(WORLD.minY + halfH, Math.min(WORLD.maxY - halfH, camY));
  }

  function drawCar(car, now) {
    const x = car.x;
    const y = car.y;
    ctx.save();
    ctx.translate(x, y);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(3, 5, CAR.length / 2 + 2, CAR.width / 2 + 3, car.angle, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(car.angle);
    // Wheels.
    ctx.fillStyle = '#14161a';
    for (const [wx, wy] of [[-14, -13], [14, -13], [-14, 13], [14, 13]]) {
      roundRect(ctx, wx - 7, wy - 4, 14, 8, 2);
      ctx.fill();
    }
    // Body.
    const grad = ctx.createLinearGradient(0, -CAR.width / 2, 0, CAR.width / 2);
    grad.addColorStop(0, car.driver.color);
    grad.addColorStop(0.5, car.driver.color);
    grad.addColorStop(1, car.driver.dark);
    ctx.fillStyle = grad;
    roundRect(ctx, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Nose stripe and cockpit.
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(CAR.length / 2 - 12, -3, 8, 6);
    ctx.fillStyle = '#10141c';
    roundRect(ctx, -6, -8, 16, 16, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(160,210,255,0.85)';
    roundRect(ctx, -4, -6, 9, 12, 3);
    ctx.fill();
    // Rear wing.
    ctx.fillStyle = car.driver.dark;
    roundRect(ctx, -CAR.length / 2 - 3, -CAR.width / 2 - 2, 7, CAR.width + 4, 3);
    ctx.fill();
    // Boost flame.
    if (car.boosting > 0) {
      const flick = 14 + Math.sin(now / 28) * 6;
      ctx.fillStyle = '#ffb02e';
      ctx.beginPath();
      ctx.moveTo(-CAR.length / 2 - 3, -8);
      ctx.lineTo(-CAR.length / 2 - 3 - flick, 0);
      ctx.lineTo(-CAR.length / 2 - 3, 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath();
      ctx.moveTo(-CAR.length / 2 - 3, -4);
      ctx.lineTo(-CAR.length / 2 - 3 - flick * 0.55, 0);
      ctx.lineTo(-CAR.length / 2 - 3, 4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // Name tag above the car.
    ctx.save();
    ctx.font = `700 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(car.driver.name, x + 1, y - CAR.width / 2 - 9);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(car.driver.name, x, y - CAR.width / 2 - 10);
    ctx.restore();
  }

  function drawSkids(marks) {
    ctx.save();
    ctx.lineCap = 'round';
    for (const m of marks) {
      ctx.strokeStyle = `rgba(15,15,18,${m.alpha})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(m.x1, m.y1);
      ctx.lineTo(m.x2, m.y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawParticles(particles) {
    ctx.save();
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = PALETTE.panel;
    roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawHUD(state) {
    const player = state.cars[0];
    ctx.save();
    // Lap + times, top-left.
    panel(20, 18, 250, 108);
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `900 34px ${FONT_DISPLAY}`;
    ctx.fillText(`LAP ${Math.min(player.lap, LAPS)}/${LAPS}`, 38, 58);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 19px ${FONT}`;
    ctx.fillText(`TIME  ${formatTime(state.raceTime * 1000)}`, 38, 88);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText(`BEST  ${formatTime(state.bestLapMs)}`, 38, 112);

    // Speed + position, top-right.
    panel(1010, 18, 250, 108);
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `900 44px ${FONT_DISPLAY}`;
    ctx.fillText(String(kmh(player)), 1180, 62);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `700 15px ${FONT}`;
    ctx.fillText('km/h', 1242, 62);
    ctx.fillStyle = player.position === 1 ? PALETTE.gold : PALETTE.text;
    ctx.font = `900 30px ${FONT_DISPLAY}`;
    ctx.fillText(`P${player.position}`, 1180, 104);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `700 16px ${FONT}`;
    ctx.fillText(`/ ${state.cars.length}`, 1242, 104);
    // Speed bar.
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    roundRect(ctx, 1028, 116, 214, 6, 3);
    ctx.fill();
    ctx.fillStyle = player.boosting > 0 ? PALETTE.gold : '#ff5a1f';
    const ratio = Math.min(1, Math.abs(player.speed) / player.driver.topSpeed);
    roundRect(ctx, 1028, 116, 214 * ratio, 6, 3);
    ctx.fill();

    // Minimap, right side under the speed panel.
    const mw = 250;
    const mh = 168;
    const mx = 1010;
    const my = 140;
    panel(mx, my, mw, mh);
    const sx = mw / (WORLD.maxX - WORLD.minX);
    const sy = mh / (WORLD.maxY - WORLD.minY);
    const s = Math.min(sx, sy) * 0.94;
    const ox = mx + (mw - (WORLD.maxX - WORLD.minX) * s) / 2;
    const oy = my + (mh - (WORLD.maxY - WORLD.minY) * s) / 2;
    ctx.save();
    ctx.beginPath();
    roundRect(ctx, mx, my, mw, mh, 12);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i <= TRACK.samples.length; i += 1) {
      const p = TRACK.samples[i % TRACK.samples.length];
      const x = ox + (p.x - WORLD.minX) * s;
      const y = oy + (p.y - WORLD.minY) * s;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    for (const car of state.cars) {
      ctx.fillStyle = car.driver.color;
      ctx.beginPath();
      ctx.arc(ox + (car.x - WORLD.minX) * s, oy + (car.y - WORLD.minY) * s, car === player ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `700 12px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('EMBER CIRCUIT', mx + 10, my + mh - 8);

    // Centre message (FINAL LAP, WRONG WAY, countdown handled separately).
    if (state.message) {
      ctx.textAlign = 'center';
      ctx.font = `900 44px ${FONT_DISPLAY}`;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillText(state.message, VIEW.width / 2 + 2, 152);
      ctx.fillStyle = state.messageColor || PALETTE.gold;
      ctx.fillText(state.message, VIEW.width / 2, 150);
    }

    // Countdown lights, top-centre.
    if (state.screen === SCREEN_COUNTDOWN) {
      const cx = VIEW.width / 2;
      const cy = 96;
      ctx.fillStyle = PALETTE.panel;
      roundRect(ctx, cx - 108, cy - 30, 216, 60, 30);
      ctx.fill();
      for (let i = 0; i < 3; i += 1) {
        const lit = state.countdown <= 3 - i;
        ctx.fillStyle = lit ? '#ff2e2e' : 'rgba(255,255,255,0.18)';
        ctx.beginPath();
        ctx.arc(cx - 72 + i * 72, cy, 22, 0, Math.PI * 2);
        ctx.fill();
        if (lit) {
          ctx.fillStyle = 'rgba(255,46,46,0.35)';
          ctx.beginPath();
          ctx.arc(cx - 72 + i * 72, cy, 28, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    if (state.screen === SCREEN_RACING && state.raceTime < 1) {
      ctx.textAlign = 'center';
      ctx.font = `900 64px ${FONT_DISPLAY}`;
      ctx.fillStyle = '#37e05a';
      ctx.fillText('GO!', VIEW.width / 2, 210);
    }

    // On-screen drive buttons (mouse / touch).
    const pressed = state.pressedButtons || {};
    for (const [name, r] of Object.entries(BUTTONS)) {
      const label = name === 'left' ? '◀' : name === 'right' ? '▶' : name === 'brake' ? 'BRAKE' : 'GAS';
      ctx.fillStyle = pressed[name] ? 'rgba(255,90,31,0.85)' : 'rgba(12,16,24,0.55)';
      roundRect(ctx, r.x, r.y, r.w, r.h, 16);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = name === 'left' || name === 'right' ? '900 34px sans-serif' : `900 20px ${FONT_DISPLAY}`;
      ctx.textAlign = 'center';
      ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + (name === 'left' || name === 'right' ? 12 : 7));
    }

    // Controls hint, bottom-centre.
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = `600 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('↑/W gas · ↓/S brake · ←/→ steer · P pause · R restart · M mute', VIEW.width / 2, 706);
    ctx.restore();
  }

  function drawTitle(state) {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 10, 16, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `700 22px ${FONT}`;
    ctx.fillText('M A K E . F U N   G R A N D   P R I X', VIEW.width / 2, 128);
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 84px ${FONT_DISPLAY}`;
    ctx.fillText('EMBER CIRCUIT GP', VIEW.width / 2, 212);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 24px ${FONT}`;
    ctx.fillText('3 laps · 4 drivers · boost pads · one sunset straight', VIEW.width / 2, 258);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 18px ${FONT}`;
    ctx.fillText('Out-brake NOVA into the hairpin. Mind the curbs. Mind the grass.', VIEW.width / 2, 290);
    const pulse = 0.65 + Math.sin(state.now / 300) * 0.35;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 30px ${FONT_DISPLAY}`;
    ctx.fillText('PRESS ENTER OR CLICK TO RACE', VIEW.width / 2, 520);
    ctx.globalAlpha = 1;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 16px ${FONT}`;
    ctx.fillText('Arrow keys / WASD to drive — or use the on-screen pedals', VIEW.width / 2, 558);
    if (state.bestLapMs) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = `700 18px ${FONT}`;
      ctx.fillText(`BEST LAP  ${formatTime(state.bestLapMs)}`, VIEW.width / 2, 594);
    }
    ctx.restore();
  }

  function drawPaused() {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 10, 16, 0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 64px ${FONT_DISPLAY}`;
    ctx.fillText('PAUSED', VIEW.width / 2, 330);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `700 20px ${FONT}`;
    ctx.fillText('P or Esc to resume · R to restart', VIEW.width / 2, 380);
    ctx.restore();
  }

  function drawFinished(state) {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 10, 16, 0.62)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const w = 620;
    const h = 420;
    const x = (VIEW.width - w) / 2;
    const y = 120;
    panel(x, y, w, h);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `900 40px ${FONT_DISPLAY}`;
    const player = state.cars[0];
    ctx.fillText(player.position === 1 ? 'YOU WIN!' : `P${player.position} — RACE OVER`, VIEW.width / 2, y + 58);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `700 16px ${FONT}`;
    ctx.fillText(`EMBER CIRCUIT · ${LAPS} LAPS · TOTAL ${formatTime((player.finishTime || state.raceTime) * 1000)}`, VIEW.width / 2, y + 88);
    const rows = [...state.cars].sort((a, b) => a.position - b.position);
    const leaderProgress = Math.max(...state.cars.map((c) => c.progress));
    ctx.textAlign = 'left';
    let ry = y + 132;
    for (const car of rows) {
      const best = car.lapTimes.length ? Math.min(...car.lapTimes) : null;
      ctx.fillStyle = car === player ? '#ffffff' : PALETTE.muted;
      ctx.font = `900 22px ${FONT_DISPLAY}`;
      ctx.fillText(`P${car.position}`, x + 36, ry);
      ctx.fillStyle = car.driver.color;
      ctx.beginPath();
      ctx.arc(x + 130, ry - 7, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = car === player ? '#ffffff' : PALETTE.text;
      ctx.font = `700 20px ${FONT}`;
      ctx.fillText(car.driver.name, x + 152, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = PALETTE.text;
      ctx.font = `700 19px ${FONT}`;
      const time = car.finished
        ? formatTime(car.finishTime * 1000)
        : `+${Math.max(0, Math.round(leaderProgress - car.progress))} m`;
      ctx.fillText(time, x + w - 158, ry);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 14px ${FONT}`;
      ctx.fillText(best ? `best ${formatTime(best * 1000)}` : '', x + w - 36, ry);
      ctx.textAlign = 'left';
      ry += 40;
    }
    ctx.textAlign = 'center';
    const pulse = 0.65 + Math.sin(state.now / 300) * 0.35;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 24px ${FONT_DISPLAY}`;
    ctx.fillText('PRESS R TO RACE AGAIN', VIEW.width / 2, y + h - 30);
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  return {
    /** Paint one frame. `state` carries screen, cars, raceTime, countdown, message, marks,
     * particles, bestLapMs, pressedButtons and now. */
    draw(state) {
      const player = state.cars[0];
      if (state.screen === SCREEN_TITLE) {
        camX = 1350;
        camY = 1875;
        camScale = 0.62;
        clampCamera();
      } else if (state.snap) {
        // Screenshot scenes: put the camera on the player at once instead of lerping
        // toward it over frames the staged scene never gets.
        camX = player.x;
        camY = player.y;
        camScale = 0.62;
        clampCamera();
      } else {
        cameraFor(player);
        if (state.shake) shake = Math.max(shake, state.shake);
      }
      const sx = shake > 0.3 ? (Math.random() - 0.5) * shake : 0;
      const sy = shake > 0.3 ? (Math.random() - 0.5) * shake : 0;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#10131a';
      ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offsetX, dpr * offsetY);

      // World space.
      ctx.save();
      ctx.translate(VIEW.width / 2 + sx, VIEW.height / 2 + sy);
      ctx.scale(camScale, camScale);
      ctx.translate(-camX, -camY);
      ctx.drawImage(worldCanvas, WORLD.minX, WORLD.minY);
      drawSkids(state.marks || []);
      for (const car of state.cars) drawCar(car, state.now);
      drawParticles(state.particles || []);
      ctx.restore();

      // HUD + screens, in logical coordinates.
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offsetX, dpr * offsetY);
      if (state.screen !== SCREEN_TITLE) drawHUD(state);
      if (state.screen === SCREEN_TITLE) drawTitle(state);
      else if (state.screen === SCREEN_PAUSED) drawPaused();
      else if (state.screen === SCREEN_FINISHED) drawFinished(state);
    },
    /** Convert a client (CSS pixel) pointer position to logical canvas coordinates. */
    toLogical(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (clientX - rect.left - offsetX) / scale,
        y: (clientY - rect.top - offsetY) / scale,
      };
    },
    formatTime,
  };
}
