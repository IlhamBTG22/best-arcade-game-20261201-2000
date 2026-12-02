// The screenshot scenes behind ?shot=start|action|boss|end. Each one plays the real rules
// forward from a fresh world, steered by a simple autopilot (line up under the nearest foe,
// sidestep incoming fire, chase pickups when the lane is clear), so every frame is what a
// short game really looks like. The action scene runs twice: once to find the fullest moment
// of the fight (most foes on the field, combo up, ship alive and well framed), then again —
// the world is deterministic from its seed — stopping on that exact step. The end scene's
// pilot never dodges, so it is caught out as a hurried player is.

import { FIELD, STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const ACTION_HOLD_SECONDS = 5;
const ACTION_CAP_SECONDS = 30;
const BOSS_SECONDS = 9;
const END_LIMIT_SECONDS = 900;

/** The autopilot's control for one step: axis steering, always firing, no pointer. */
function autopilot(state, dodge) {
  const player = state.player;
  let targetX = FIELD.width / 2;
  let targetY = 600;
  let bestDistance = Infinity;
  for (const foe of state.foes) {
    if (!foe.active) continue;
    const distance = Math.abs(foe.x - player.x) + Math.max(0, player.y - foe.y) * 0.4;
    if (distance < bestDistance) {
      bestDistance = distance;
      targetX = foe.x;
    }
  }
  for (const pickup of state.pickups) {
    if (!pickup.active) continue;
    targetX = pickup.x;
    targetY = Math.max(430, pickup.y + 30);
    break;
  }
  let axisX = targetX > player.x + 10 ? 1 : targetX < player.x - 10 ? -1 : 0;
  let axisY = targetY > player.y + 12 ? 1 : targetY < player.y - 12 ? -1 : 0;
  if (dodge) {
    for (const shot of state.shots) {
      if (!shot.active) continue;
      const dx = shot.x - player.x;
      const dy = player.y - shot.y;
      if (dy > 0 && dy < 190 && Math.abs(dx) < 46) {
        axisX = dx >= 0 ? -1 : 1;
        axisY = 1;
        break;
      }
    }
    for (const foe of state.foes) {
      if (!foe.active) continue;
      const dx = foe.x - player.x;
      const dy = foe.y - player.y;
      if (Math.abs(dx) < 60 && Math.abs(dy) < 90) {
        axisX = dx >= 0 ? -1 : 1;
        axisY = 1;
        break;
      }
    }
  }
  // Edge guards: a good pilot never camps in a corner.
  if (player.x < 150) axisX = 1;
  else if (player.x > FIELD.width - 150) axisX = -1;
  if (player.y > 660) axisY = -1;
  return { axisX, axisY, firing: true, pointer: null };
}

function playFor(world, seconds, dodge, holdFireSeconds = 0) {
  const steps = Math.floor(seconds / STEP);
  const holdSteps = Math.floor(holdFireSeconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const control = autopilot(world.state, dodge);
    if (i < holdSteps) control.firing = false;
    if (world.step(STEP, control, false) & EVENT_OVER) break;
  }
}

/** Foes actually on the visible field, not still entering above the top edge. */
function countVisibleFoes(state) {
  let count = 0;
  for (const foe of state.foes) if (foe.active && foe.y > 110 && foe.y < 580) count += 1;
  return count;
}

/** How good a frame is for the cover: a full field, combo up, ship alive and well framed. */
function frameQuality(state) {
  const player = state.player;
  if (!player.alive || state.deathT > 0 || player.invulnerable > 0) return -1;
  let bullets = 0;
  for (const bullet of state.bullets) if (bullet.active) bullets += 1;
  let pickups = 0;
  for (const pickup of state.pickups) if (pickup.active) pickups += 1;
  let quality = countVisibleFoes(state) * 10 + state.combo.multiplier * 4 + Math.min(10, state.score / 400);
  if (bullets >= 3) quality += 3;
  if (pickups > 0) quality += 2;
  if (player.x > 300 && player.x < FIELD.width - 300 && player.y > 480) quality += 4;
  return quality;
}

/** One step of the action scene: hold fire while the swarm fills the screen, then open up. */
function actionStep(world, stepIndex) {
  const control = autopilot(world.state, true);
  if (stepIndex < ACTION_HOLD_SECONDS / STEP) control.firing = false;
  return world.step(STEP, control, false);
}

function stageAction(buildWorld) {
  const probe = buildWorld();
  probe.startWave(6);
  const cap = Math.floor(ACTION_CAP_SECONDS / STEP);
  let bestStep = 0;
  let bestQuality = -1;
  for (let i = 0; i < cap; i += 1) {
    if (actionStep(probe, i) & EVENT_OVER) break;
    if (i < ACTION_HOLD_SECONDS / STEP) continue;
    const quality = frameQuality(probe.state);
    if (quality > bestQuality) {
      bestQuality = quality;
      bestStep = i;
    }
  }
  // Replay the identical run (same seed, same controls) and stop on the best frame.
  const world = buildWorld();
  world.startWave(6);
  for (let i = 0; i <= bestStep; i += 1) {
    if (actionStep(world, i) & EVENT_OVER) break;
  }
  return { screen: SCREEN_PLAY, best: world.state.score, world };
}

/**
 * Build the named scene (start, action, boss or end; any other name is start) on a fresh
 * world from `buildWorld` and return the world, the screen to draw over it and the best
 * score to show.
 */
export function stageShot(name, buildWorld) {
  if (name === 'action') return stageAction(buildWorld);
  const world = buildWorld();
  if (name === 'boss') {
    world.startWave(5);
    playFor(world, BOSS_SECONDS, true);
    return { screen: SCREEN_PLAY, best: world.state.score, world };
  }
  if (name === 'end') {
    playFor(world, END_LIMIT_SECONDS, false);
    const over = world.state.lives <= 0;
    return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score, world };
  }
  for (let i = 0; i < START_SECONDS / STEP; i += 1) world.step(STEP, autopilot(world.state, true), true);
  return { screen: SCREEN_TITLE, best: 0, world };
}
