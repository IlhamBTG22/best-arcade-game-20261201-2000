// VOID RUNNER — every tuning number, colour and label in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends on the
// screen size. Waves, enemy kinds, power-ups and the scoring rules are all described here and
// the simulation in world.js only reads them.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const PLAYER = {
  radius: 15,
  speed: 560,
  startY: 612,
  invulnerable: 2.0,
  fireInterval: 0.15,
  rapidInterval: 0.075,
  bulletSpeed: 780,
  bulletRadius: 4,
};

export const LIVES = 3;
export const MAX_LIVES = 5;

/** Enemy kinds, by the number world.js stores on each foe. */
export const FOE = { DRONE: 0, WEAVER: 1, DIVER: 2, CARRIER: 3, BOSS: 4 };

/** Per-kind numbers: hull points, score, size, speed and the colour the renderer draws it in. */
export const FOE_STATS = [
  { name: 'DRONE', hp: 1, points: 50, radius: 16, speed: 155, color: '#ff5d73' },
  { name: 'WEAVER', hp: 2, points: 80, radius: 17, speed: 140, color: '#ffb84d' },
  { name: 'DIVER', hp: 1, points: 100, radius: 14, speed: 85, diveSpeed: 430, color: '#c792ff' },
  { name: 'CARRIER', hp: 9, points: 300, radius: 34, speed: 42, color: '#4dd0e1' },
  { name: 'VOID MOTHERSHIP', hp: 60, points: 2000, radius: 62, speed: 55, color: '#ff4dd2' },
];

/** Power-up kinds: what a killed foe may drop, and how long each lasts. */
export const POWER = { RAPID: 0, SPREAD: 1, SHIELD: 2, LIFE: 3 };
export const POWER_INFO = [
  { name: 'RAPID', letter: 'R', color: '#ffe14d', seconds: 12 },
  { name: 'SPREAD', letter: 'S', color: '#7dff6a', seconds: 12 },
  { name: 'SHIELD', letter: 'O', color: '#6ab8ff', seconds: 0 },
  { name: '1UP', letter: '+', color: '#ff8fb3', seconds: 0 },
];
export const DROP_CHANCE = 0.16;
export const LIFE_DROP_CHANCE = 0.02;

/** Combo scoring: kills chained inside the window raise the multiplier; a graze pays for risk. */
export const COMBO = { window: 2.5, perStep: 4, maxMultiplier: 8, grazePoints: 25, grazeRadius: 30 };

/** How a wave is built from its number: counts per kind, spawn spacing and the boss cadence. */
export const WAVE = {
  bossEvery: 5,
  drones: (wave) => 4 + wave * 2,
  weavers: (wave) => Math.max(0, wave - 1),
  divers: (wave) => Math.max(0, wave - 2),
  carriers: (wave) => (wave >= 4 ? Math.floor((wave - 1) / 2) : 0),
  spawnGap: 0.85,
  hpBonusEvery: 3,
  clearBonus: 250,
  bannerSeconds: 2.2,
};

/** Pool sizes, allocated once at boot: bullets, foes, enemy shots, pickups, sparks, floaters. */
export const POOLS = { bullets: 128, foes: 64, shots: 256, pickups: 16, sparks: 512, floaters: 32, stars: 150 };

export const PALETTE = {
  backdrop: '#05060f',
  deep: '#0a0d24',
  nebula: '#16204d',
  grid: '#1b2450',
  player: '#59f7ff',
  playerCore: '#e8feff',
  bullet: '#bffcff',
  enemyShot: '#ff9de2',
  text: '#f2f6ff',
  muted: '#93a0c4',
  accent: '#ffe14d',
  danger: '#ff5d73',
  panel: 'rgba(8, 12, 34, 0.94)',
  panelEdge: '#3d5bff',
};

export const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
export const MONO = '"Consolas", "SF Mono", ui-monospace, monospace';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'void-runner.best';
