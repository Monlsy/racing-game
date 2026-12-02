// Every tuning number, colour and name in one place. The race is run in world units on a
// fixed 1280x720 logical screen; the renderer scales the canvas to the window, so no rule
// below depends on the screen size.
export const VIEW = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A race is this many laps of the circuit. */
export const LAPS = 3;

/** The circuit, as control points for a closed Catmull-Rom loop (world units, y down). The
 * start/finish straight runs along the bottom, from west to east. */
export const TRACK_POINTS = [
  [1350, 1875], [2250, 1875], [3075, 1875], [3420, 1725],
  [3480, 1350], [3330, 1020], [2925, 720], [2325, 570],
  [1575, 540], [1050, 630], [780, 930], [1050, 1230],
  [720, 1500], [495, 1725], [525, 1875],
];

/** Half the drivable asphalt width, in world units. */
export const TRACK_HALF_WIDTH = 85;

/** Where the speed pads sit, as arc distances along the track (filled in by track.js). */
export const BOOST_PADS = [
  { at: 0.18, label: 'BOOST' },
  { at: 0.52, label: 'BOOST' },
  { at: 0.82, label: 'BOOST' },
];

/** The four drivers. The player is first; the rest are AI rivals with different strengths. */
export const DRIVERS = [
  { name: 'YOU', color: '#ff5a1f', dark: '#b2320a', topSpeed: 560, accel: 430, grip: 8.5 },
  { name: 'NOVA', color: '#19b8ff', dark: '#0a6ea8', topSpeed: 572, accel: 400, grip: 8.0 },
  { name: 'VEX', color: '#9b5cff', dark: '#5b2ea8', topSpeed: 545, accel: 470, grip: 8.2 },
  { name: 'JUNO', color: '#7ee081', dark: '#3d8a44', topSpeed: 535, accel: 420, grip: 8.8 },
];

export const CAR = { length: 46, width: 22, brake: 950, reverseMax: 150, boostTime: 1.2 };

export const PALETTE = {
  grass: '#3f7a34',
  grassDark: '#356b2c',
  grassLight: '#4a8a3d',
  asphalt: '#3a3f47',
  asphaltEdge: '#e8e8e8',
  curbRed: '#d9382b',
  curbWhite: '#f2f2f2',
  sand: '#c9a86a',
  tree: '#2c5a24',
  treeLight: '#3a7030',
  grandstand: '#5a6270',
  grandstandRoof: '#c94f43',
  water: '#2f6f8f',
  text: '#f5f2ea',
  muted: '#b9c0c9',
  panel: 'rgba(12, 16, 24, 0.72)',
  panelEdge: 'rgba(255, 255, 255, 0.18)',
  gold: '#ffc93c',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const FONT_DISPLAY = '"Arial Black", "Segoe UI", system-ui, sans-serif';

/** Where the best lap is kept between visits (this browser only). */
export const BEST_KEY = 'ember-circuit-gp.best-lap-ms';
