// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The
// game moves between four screens: title, play, paused and game over. Restarting is instant —
// one press from the game-over screen and a fresh run is already flying. A two-frame hitstop
// on big kills and on losing a ship sells the impact; sounds follow the world's event flags.
//
// ?seed=N fixes the waves. ?shot=start|action|boss|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.

import { BEST_KEY, LIVES, STEP } from './config.js';
import { createRandom } from './random.js';
import { createParticles } from './particles.js';
import {
  createWorld, EVENT_BOSS, EVENT_FIRED, EVENT_FOE_FIRED, EVENT_GRAZE, EVENT_HIT, EVENT_KILL,
  EVENT_KILL_BIG, EVENT_LIFE_UP, EVENT_OVER, EVENT_POWER, EVENT_SHIELD_DOWN, EVENT_WAVE,
  EVENT_WAVE_CLEAR,
} from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
/** Hitstop: frames the simulation holds still after a big kill or a lost ship. */
const HITSTOP_KILL = 2;
const HITSTOP_HIT = 5;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const audio = createAudio();

/** A fresh world from the seed: its own RNG and particles, so a run replays exactly. */
function buildWorld() {
  const random = createRandom(seed);
  return createWorld(random, createParticles(random));
}

const world = buildWorld();
const particles = world.particles;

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
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, buildWorld);
  let painted = 0;
  function paint() {
    renderer.draw(scene.world.state, scene.screen, scene.best, scene.world.particles, STEP);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, renderer.toField);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let hitstop = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    hitstop = 0;
    screen = SCREEN_PLAY;
    announce(`Playing. ${LIVES} lives.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    audio.gameOver();
    announce(`Game over. Score ${world.state.score}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions !== 0) audio.unlock();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function playSounds(events) {
    if (events & EVENT_FIRED) audio.laser();
    if (events & EVENT_FOE_FIRED) audio.enemyShot();
    if (events & EVENT_KILL) audio.boom(false);
    if (events & EVENT_KILL_BIG) audio.boom(true);
    if (events & EVENT_HIT) audio.hit();
    if (events & EVENT_SHIELD_DOWN) audio.power();
    if (events & EVENT_POWER) audio.power();
    if (events & EVENT_LIFE_UP) audio.power();
    if (events & EVENT_GRAZE) audio.graze();
    if (events & EVENT_WAVE) audio.waveStart();
    if (events & EVENT_WAVE_CLEAR) audio.waveStart();
    if (events & EVENT_BOSS) audio.bossAlarm();
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { axisX: 0, axisY: 0, firing: false, pointer: null }, true);
      return;
    }
    const axis = input.axis();
    const control = {
      axisX: axis.x,
      axisY: axis.y,
      firing: input.firing(),
      pointer: input.pointerTarget(),
    };
    const events = world.step(STEP, control, false);
    playSounds(events);
    if (events & EVENT_HIT) {
      hitstop = Math.max(hitstop, HITSTOP_HIT);
      if (!(events & EVENT_OVER)) {
        announce(world.state.lives === 1 ? 'Ship lost. 1 life left.' : `Ship lost. ${world.state.lives} lives left.`);
      }
    } else if (events & EVENT_KILL_BIG) {
      hitstop = Math.max(hitstop, HITSTOP_KILL);
    }
    if (events & EVENT_OVER) endGame();
    else if (events & EVENT_WAVE) announce(`Wave ${world.state.wave}.`);
    else if (events & EVENT_BOSS) announce('Warning. Void mothership.');
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const frameSeconds = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      if (hitstop > 0 && screen === SCREEN_PLAY) {
        hitstop -= 1;
        accumulator = 0;
      } else {
        accumulator += frameSeconds;
        while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
          step();
          accumulator -= STEP;
        }
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, particles, frameSeconds);
  }

  // Leaving the tab pauses a running game rather than letting the swarm fly unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Void Runner. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
