// The game's rules and state, with no drawing and no browser in it: the player's ship, five
// kinds of foe (drone, weaver, diver, carrier, mothership boss), bullets both ways, power-up
// drops, waves that escalate in readable steps, combo scoring that pays for risk (chain kills,
// graze enemy shots) and a clear cause recorded for every death. step() advances one fixed
// step and returns what happened as bit flags, so the caller can play sounds without the world
// knowing about audio. Juice (sparks, floating texts, shake) is fed through the particles
// object handed in at creation, so screenshot staging plays the exact same game.

import { COMBO, DROP_CHANCE, FIELD, FOE, FOE_STATS, LIFE_DROP_CHANCE, LIVES, MAX_LIVES, PLAYER, POOLS, POWER, POWER_INFO, WAVE } from './config.js';

export const EVENT_KILL = 1;
export const EVENT_KILL_BIG = 2;
export const EVENT_HIT = 4;
export const EVENT_OVER = 8;
export const EVENT_WAVE = 16;
export const EVENT_BOSS = 32;
export const EVENT_POWER = 64;
export const EVENT_SHIELD_DOWN = 128;
export const EVENT_GRAZE = 256;
export const EVENT_LIFE_UP = 512;
export const EVENT_WAVE_CLEAR = 1024;
export const EVENT_FIRED = 2048;
export const EVENT_FOE_FIRED = 4096;

const EXTRA_LIFE_EVERY = 15000;

function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function createWorld(random, particles) {
  const player = {
    x: FIELD.width / 2,
    y: PLAYER.startY,
    radius: PLAYER.radius,
    invulnerable: 0,
    fireCooldown: 0,
    rapidLeft: 0,
    spreadLeft: 0,
    shield: false,
    alive: true,
    muzzle: 0,
  };
  const bullets = [];
  for (let i = 0; i < POOLS.bullets; i += 1) bullets.push({ active: false, x: 0, y: 0, vx: 0, vy: 0 });
  const foes = [];
  for (let i = 0; i < POOLS.foes; i += 1) {
    foes.push({
      active: false, kind: FOE.DRONE, x: 0, y: 0, vx: 0, vy: 0, hp: 1, maxHp: 1,
      t: 0, baseX: 0, phase: 0, state: 0, stateT: 0, fireT: 0, spawnT: 0, flash: 0, radius: 16,
    });
  }
  const shots = [];
  for (let i = 0; i < POOLS.shots; i += 1) shots.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, grazed: false });
  const pickups = [];
  for (let i = 0; i < POOLS.pickups; i += 1) pickups.push({ active: false, kind: POWER.RAPID, x: 0, y: 0, vy: 90, t: 0 });

  const state = {
    player, bullets, foes, shots, pickups,
    score: 0, lives: LIVES, wave: 0, elapsed: 0,
    combo: { chain: 0, timer: 0, multiplier: 1, best: 0 },
    kills: 0, shotsFired: 0, shotsHit: 0, grazes: 0,
    spawnQueue: [], spawnTimer: 0, banner: '', bannerT: 0, boss: null,
    lastDeathCause: '', deathT: 0, nextLifeAt: EXTRA_LIFE_EVERY, waveClearT: 0,
  };

  function freeOf(pool) {
    for (let i = 0; i < pool.length; i += 1) if (!pool[i].active) return pool[i];
    return null;
  }

  function activeFoes() {
    let count = 0;
    for (const foe of foes) if (foe.active) count += 1;
    return count;
  }

  function buildWave(wave) {
    const queue = [];
    if (wave % WAVE.bossEvery === 0) {
      queue.push(FOE.BOSS);
      for (let i = 0; i < 6 + wave; i += 1) queue.push(FOE.DRONE);
      return queue;
    }
    const push = (kind, count) => {
      for (let i = 0; i < count; i += 1) queue.push(kind);
    };
    push(FOE.DRONE, WAVE.drones(wave));
    push(FOE.WEAVER, WAVE.weavers(wave));
    push(FOE.DIVER, WAVE.divers(wave));
    push(FOE.CARRIER, WAVE.carriers(wave));
    // Interleave deterministically: stride through the list so kinds arrive mixed, not in blocks.
    const mixed = [];
    const stride = 3;
    let index = 0;
    while (queue.length > 0) {
      index = (index + stride) % queue.length;
      mixed.push(queue.splice(index, 1)[0]);
    }
    return mixed;
  }

  function startWave(wave) {
    state.wave = wave;
    state.spawnQueue = buildWave(wave);
    state.spawnTimer = 0.6;
    state.waveClearT = 0;
    const isBoss = wave % WAVE.bossEvery === 0;
    state.banner = isBoss ? 'WARNING — VOID MOTHERSHIP' : `WAVE ${wave}`;
    state.bannerT = WAVE.bannerSeconds;
    return isBoss ? EVENT_BOSS : EVENT_WAVE;
  }

  function spawnFoe(kind, x, y) {
    const foe = freeOf(foes);
    if (foe === null) return null;
    const stats = FOE_STATS[kind];
    const hpBonus = kind === FOE.BOSS ? Math.floor(state.wave / WAVE.bossEvery) * 25 : Math.floor((state.wave - 1) / WAVE.hpBonusEvery);
    foe.active = true;
    foe.kind = kind;
    foe.x = x;
    foe.y = y;
    foe.vx = 0;
    foe.vy = 0;
    foe.maxHp = stats.hp + hpBonus;
    foe.hp = foe.maxHp;
    foe.radius = stats.radius;
    foe.t = 0;
    foe.baseX = x;
    foe.phase = random() * Math.PI * 2;
    foe.state = 0;
    foe.stateT = 0;
    foe.fireT = 1 + random();
    foe.spawnT = 2.2;
    foe.flash = 0;
    if (kind === FOE.BOSS) state.boss = foe;
    return foe;
  }

  function spawnFromQueue() {
    const kind = state.spawnQueue.shift();
    if (kind === undefined) return;
    if (kind === FOE.BOSS) spawnFoe(kind, FIELD.width / 2, -80);
    else spawnFoe(kind, 60 + random() * (FIELD.width - 120), -30);
  }

  function fireBullet(x, y, vx, vy) {
    const bullet = freeOf(bullets);
    if (bullet === null) return;
    bullet.active = true;
    bullet.x = x;
    bullet.y = y;
    bullet.vx = vx;
    bullet.vy = vy;
  }

  function fireShot(x, y, vx, vy) {
    const shot = freeOf(shots);
    if (shot === null) return;
    shot.active = true;
    shot.x = x;
    shot.y = y;
    shot.vx = vx;
    shot.vy = vy;
    shot.grazed = false;
  }

  function aimedShot(foe, speed) {
    const dx = player.x - foe.x;
    const dy = player.y - foe.y;
    const length = Math.max(1, Math.hypot(dx, dy));
    fireShot(foe.x, foe.y + foe.radius * 0.6, (dx / length) * speed, (dy / length) * speed);
  }

  function dropPickup(x, y) {
    const pickup = freeOf(pickups);
    if (pickup === null) return;
    const roll = random();
    pickup.kind = roll < LIFE_DROP_CHANCE && state.lives < MAX_LIVES
      ? POWER.LIFE
      : Math.floor(random() * 3);
    pickup.active = true;
    pickup.x = x;
    pickup.y = y;
    pickup.vy = 95;
    pickup.t = 0;
  }

  function addScore(points, x, y, label) {
    const gained = points * state.combo.multiplier;
    state.score += gained;
    if (label) particles.floatText(x, y, `+${gained}`, '#ffe14d', 18);
    if (state.score >= state.nextLifeAt) {
      state.nextLifeAt += EXTRA_LIFE_EVERY;
      if (state.lives < MAX_LIVES) {
        state.lives += 1;
        particles.floatText(player.x, player.y - 40, 'EXTRA LIFE', '#ff8fb3', 24);
        return EVENT_LIFE_UP;
      }
    }
    return 0;
  }

  function killFoe(foe) {
    const stats = FOE_STATS[foe.kind];
    foe.active = false;
    if (state.boss === foe) state.boss = null;
    state.kills += 1;
    state.combo.chain += 1;
    state.combo.timer = COMBO.window;
    state.combo.multiplier = Math.min(COMBO.maxMultiplier, 1 + Math.floor(state.combo.chain / COMBO.perStep));
    if (state.combo.chain > state.combo.best) state.combo.best = state.combo.chain;
    const big = foe.kind === FOE.CARRIER || foe.kind === FOE.BOSS;
    particles.burst(foe.x, foe.y, big ? 46 : 16, stats.color, big ? 320 : 220, big ? 0.8 : 0.5, big ? 4 : 3);
    particles.burst(foe.x, foe.y, big ? 18 : 6, '#ffffff', 140, 0.3, 2);
    particles.addShake(big ? 12 : 3);
    let events = big ? EVENT_KILL_BIG : EVENT_KILL;
    events |= addScore(stats.points, foe.x, foe.y, true);
    if (random() < DROP_CHANCE || foe.kind === FOE.CARRIER) dropPickup(foe.x, foe.y);
    return events;
  }

  function hurtPlayer(cause) {
    if (player.invulnerable > 0 || !player.alive) return 0;
    if (player.shield) {
      player.shield = false;
      player.invulnerable = 1.2;
      particles.burst(player.x, player.y, 20, '#6ab8ff', 200, 0.4, 3);
      particles.floatText(player.x, player.y - 34, 'SHIELD DOWN', '#6ab8ff', 20);
      return EVENT_SHIELD_DOWN;
    }
    state.lives -= 1;
    state.lastDeathCause = cause;
    state.deathT = 1.6;
    state.combo.chain = 0;
    state.combo.multiplier = 1;
    state.combo.timer = 0;
    particles.burst(player.x, player.y, 44, '#59f7ff', 300, 0.8, 4);
    particles.burst(player.x, player.y, 16, '#ffffff', 160, 0.4, 3);
    particles.addShake(16);
    if (state.lives <= 0) {
      player.alive = false;
      return EVENT_HIT | EVENT_OVER;
    }
    player.invulnerable = PLAYER.invulnerable;
    player.x = FIELD.width / 2;
    player.y = PLAYER.startY;
    for (const shot of shots) shot.active = false;
    return EVENT_HIT;
  }

  function stepPlayer(dt, control, harmless) {
    if (!player.alive) return 0;
    let events = 0;
    const axisLength = Math.hypot(control.axisX, control.axisY);
    if (axisLength > 0) {
      player.x += (control.axisX / axisLength) * PLAYER.speed * dt;
      player.y += (control.axisY / axisLength) * PLAYER.speed * dt;
    } else if (control.pointer) {
      const dx = control.pointer.x - player.x;
      const dy = control.pointer.y - player.y;
      const distance = Math.hypot(dx, dy);
      const reach = PLAYER.speed * dt;
      if (distance <= reach) {
        player.x = control.pointer.x;
        player.y = control.pointer.y;
      } else if (distance > 0) {
        player.x += (dx / distance) * reach;
        player.y += (dy / distance) * reach;
      }
    }
    player.x = Math.min(FIELD.width - player.radius, Math.max(player.radius, player.x));
    player.y = Math.min(FIELD.height - player.radius - 6, Math.max(120, player.y));
    if (player.invulnerable > 0) player.invulnerable = Math.max(0, player.invulnerable - dt);
    if (player.rapidLeft > 0) player.rapidLeft = Math.max(0, player.rapidLeft - dt);
    if (player.spreadLeft > 0) player.spreadLeft = Math.max(0, player.spreadLeft - dt);
    if (player.muzzle > 0) player.muzzle = Math.max(0, player.muzzle - dt);
    // Engine trail.
    if (!harmless) {
      particles.trail(
        player.x + (random() * 6 - 3), player.y + player.radius + 4,
        random() * 30 - 15, 120 + random() * 60, 0.28, 3, '#59f7ff',
      );
    }
    player.fireCooldown -= dt;
    if (control.firing && player.fireCooldown <= 0) {
      const interval = player.rapidLeft > 0 ? PLAYER.rapidInterval : PLAYER.fireInterval;
      player.fireCooldown = interval;
      player.muzzle = 0.05;
      fireBullet(player.x, player.y - player.radius - 6, 0, -PLAYER.bulletSpeed);
      state.shotsFired += 1;
      if (player.spreadLeft > 0) {
        fireBullet(player.x - 8, player.y - player.radius, -130, -PLAYER.bulletSpeed * 0.96);
        fireBullet(player.x + 8, player.y - player.radius, 130, -PLAYER.bulletSpeed * 0.96);
        state.shotsFired += 2;
      }
      events |= EVENT_FIRED;
    }
    return events;
  }

  function stepFoe(foe, dt, harmless) {
    let events = 0;
    const stats = FOE_STATS[foe.kind];
    foe.t += dt;
    if (foe.flash > 0) foe.flash = Math.max(0, foe.flash - dt * 6);
    switch (foe.kind) {
      case FOE.DRONE: {
        foe.y += stats.speed * dt;
        foe.x += Math.sin(foe.t * 1.7 + foe.phase) * 26 * dt;
        break;
      }
      case FOE.WEAVER: {
        foe.y += stats.speed * dt;
        foe.x = foe.baseX + Math.sin(foe.t * 2.4 + foe.phase) * 90;
        break;
      }
      case FOE.DIVER: {
        if (foe.state === 0) {
          foe.y += stats.speed * dt;
          if (foe.y > 150 + (foe.phase % 1) * 90) {
            foe.state = 1;
            foe.stateT = 0.55;
          }
        } else if (foe.state === 1) {
          foe.stateT -= dt;
          foe.x += Math.sin(foe.t * 22) * 30 * dt;
          if (foe.stateT <= 0) {
            const dx = player.x - foe.x;
            const dy = player.y - foe.y;
            const length = Math.max(1, Math.hypot(dx, dy));
            foe.vx = (dx / length) * stats.diveSpeed;
            foe.vy = (dy / length) * stats.diveSpeed;
            foe.state = 2;
          }
        } else {
          foe.x += foe.vx * dt;
          foe.y += foe.vy * dt;
        }
        break;
      }
      case FOE.CARRIER: {
        if (foe.y < 110) foe.y += stats.speed * dt;
        else foe.x += Math.sin(foe.t * 0.5 + foe.phase) * 55 * dt;
        if (!harmless) {
          foe.spawnT -= dt;
          if (foe.spawnT <= 0 && activeFoes() < 14) {
            foe.spawnT = 2.4;
            spawnFoe(FOE.DRONE, foe.x - 20, foe.y + foe.radius);
            spawnFoe(FOE.DRONE, foe.x + 20, foe.y + foe.radius);
          }
          foe.fireT -= dt;
          if (foe.fireT <= 0) {
            foe.fireT = 2.8;
            aimedShot(foe, 190);
            events |= EVENT_FOE_FIRED;
          }
        }
        break;
      }
      case FOE.BOSS: {
        if (foe.y < 104) foe.y += 70 * dt;
        else {
          foe.x = FIELD.width / 2 + Math.sin(foe.t * 0.45) * 360;
          foe.y = 104 + Math.sin(foe.t * 0.9) * 16;
        }
        if (!harmless && foe.y >= 90) {
          const enraged = foe.hp < foe.maxHp * 0.4;
          foe.fireT -= dt;
          if (foe.fireT <= 0) {
            foe.fireT = enraged ? 0.8 : 1.15;
            aimedShot(foe, enraged ? 260 : 225);
            events |= EVENT_FOE_FIRED;
          }
          foe.spawnT -= dt;
          if (foe.spawnT <= 0) {
            foe.spawnT = enraged ? 2.6 : 3.4;
            for (let i = -2; i <= 2; i += 1) {
              fireShot(foe.x, foe.y + foe.radius * 0.7, i * 95, 205);
            }
            events |= EVENT_FOE_FIRED;
          }
        }
        break;
      }
      default:
        break;
    }
    foe.x = Math.min(FIELD.width - foe.radius * 0.5, Math.max(foe.radius * 0.5, foe.x));
    if (foe.y > FIELD.height + 60 || foe.x < -80 || foe.x > FIELD.width + 80) {
      foe.active = false;
      if (state.boss === foe) state.boss = null;
    }
    return events;
  }

  function stepBullets(dt) {
    let events = 0;
    for (const bullet of bullets) {
      if (!bullet.active) continue;
      bullet.x += bullet.vx * dt;
      bullet.y += bullet.vy * dt;
      if (bullet.y < -20 || bullet.x < -20 || bullet.x > FIELD.width + 20) {
        bullet.active = false;
        continue;
      }
      for (const foe of foes) {
        if (!foe.active) continue;
        const reach = foe.radius + PLAYER.bulletRadius;
        if (dist2(bullet.x, bullet.y, foe.x, foe.y) <= reach * reach) {
          bullet.active = false;
          state.shotsHit += 1;
          foe.hp -= 1;
          foe.flash = 1;
          particles.burst(bullet.x, bullet.y, 3, '#ffffff', 120, 0.18, 2);
          if (foe.hp <= 0) events |= killFoe(foe);
          break;
        }
      }
    }
    return events;
  }

  function stepShots(dt, harmless) {
    let events = 0;
    for (const shot of shots) {
      if (!shot.active) continue;
      shot.x += shot.vx * dt;
      shot.y += shot.vy * dt;
      if (shot.y > FIELD.height + 20 || shot.y < -20 || shot.x < -20 || shot.x > FIELD.width + 20) {
        shot.active = false;
        continue;
      }
      if (harmless || !player.alive) continue;
      const d2 = dist2(shot.x, shot.y, player.x, player.y);
      const hitReach = player.radius * 0.72 + 5;
      if (d2 <= hitReach * hitReach) {
        shot.active = false;
        events |= hurtPlayer('ENEMY FIRE');
      } else if (!shot.grazed && player.invulnerable === 0) {
        const grazeReach = COMBO.grazeRadius + player.radius;
        if (d2 <= grazeReach * grazeReach) {
          shot.grazed = true;
          state.grazes += 1;
          particles.floatText(player.x + 18, player.y - 18, 'GRAZE', '#bffcff', 13);
          events |= addScore(COMBO.grazePoints, 0, 0, false);
          events |= EVENT_GRAZE;
        }
      }
    }
    return events;
  }

  function stepPickups(dt) {
    let events = 0;
    for (const pickup of pickups) {
      if (!pickup.active) continue;
      pickup.t += dt;
      pickup.y += pickup.vy * dt;
      pickup.x += Math.sin(pickup.t * 3) * 24 * dt;
      if (pickup.y > FIELD.height + 30) {
        pickup.active = false;
        continue;
      }
      if (!player.alive) continue;
      const reach = player.radius + 16;
      if (dist2(pickup.x, pickup.y, player.x, player.y) <= reach * reach) {
        pickup.active = false;
        const info = POWER_INFO[pickup.kind];
        if (pickup.kind === POWER.RAPID) player.rapidLeft = info.seconds;
        else if (pickup.kind === POWER.SPREAD) player.spreadLeft = info.seconds;
        else if (pickup.kind === POWER.SHIELD) player.shield = true;
        else if (pickup.kind === POWER.LIFE) state.lives = Math.min(MAX_LIVES, state.lives + 1);
        particles.burst(pickup.x, pickup.y, 14, info.color, 160, 0.35, 3);
        particles.floatText(player.x, player.y - 36, info.name, info.color, 22);
        events |= EVENT_POWER;
      }
    }
    return events;
  }

  function reset() {
    player.x = FIELD.width / 2;
    player.y = PLAYER.startY;
    player.invulnerable = 0;
    player.fireCooldown = 0;
    player.rapidLeft = 0;
    player.spreadLeft = 0;
    player.shield = false;
    player.alive = true;
    player.muzzle = 0;
    for (const bullet of bullets) bullet.active = false;
    for (const foe of foes) foe.active = false;
    for (const shot of shots) shot.active = false;
    for (const pickup of pickups) pickup.active = false;
    particles.clear();
    state.score = 0;
    state.lives = LIVES;
    state.wave = 0;
    state.elapsed = 0;
    state.combo.chain = 0;
    state.combo.timer = 0;
    state.combo.multiplier = 1;
    state.combo.best = 0;
    state.kills = 0;
    state.shotsFired = 0;
    state.shotsHit = 0;
    state.grazes = 0;
    state.spawnQueue = [];
    state.spawnTimer = 0;
    state.banner = '';
    state.bannerT = 0;
    state.boss = null;
    state.lastDeathCause = '';
    state.deathT = 0;
    state.nextLifeAt = EXTRA_LIFE_EVERY;
    state.waveClearT = 0;
  }

  /** A living backdrop for the title screen: a few foes drift by, nothing can hurt or score. */
  function stepBackdrop(dt) {
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0 && activeFoes() < 6) {
      state.spawnTimer = 1.4;
      spawnFoe(random() < 0.5 ? FOE.DRONE : FOE.WEAVER, 60 + random() * (FIELD.width - 120), -30);
    }
    for (const foe of foes) if (foe.active) stepFoe(foe, dt, true);
    particles.step(dt);
  }

  /**
   * One fixed step. `control` is { axisX, axisY, firing, pointer } from input (or the shot
   * autopilot). With `harmless` set (the title backdrop) foes drift but nothing fires,
   * collides or scores.
   */
  function step(dt, control, harmless) {
    if (harmless) {
      stepBackdrop(dt);
      return 0;
    }
    let events = 0;
    state.elapsed += dt;
    if (state.bannerT > 0) state.bannerT = Math.max(0, state.bannerT - dt);
    if (state.deathT > 0) state.deathT = Math.max(0, state.deathT - dt);
    if (state.combo.timer > 0) {
      state.combo.timer -= dt;
      if (state.combo.timer <= 0) {
        state.combo.chain = 0;
        state.combo.multiplier = 1;
      }
    }

    if (state.wave === 0) events |= startWave(1);
    if (state.spawnQueue.length > 0) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        spawnFromQueue();
        state.spawnTimer = Math.max(0.35, WAVE.spawnGap - state.wave * 0.03);
      }
    } else if (activeFoes() === 0 && player.alive) {
      if (state.waveClearT === 0) {
        state.waveClearT = WAVE.bannerSeconds;
        state.banner = `WAVE ${state.wave} CLEAR`;
        state.bannerT = WAVE.bannerSeconds;
        events |= addScore(WAVE.clearBonus, FIELD.width / 2, 300, false);
        events |= EVENT_WAVE_CLEAR;
      }
      state.waveClearT -= dt;
      if (state.waveClearT <= 0) events |= startWave(state.wave + 1);
    }

    events |= stepPlayer(dt, control, false);
    for (const foe of foes) if (foe.active) events |= stepFoe(foe, dt, false);
    events |= stepBullets(dt);
    events |= stepShots(dt, false);
    events |= stepPickups(dt);

    if (player.alive && player.invulnerable === 0) {
      for (const foe of foes) {
        if (!foe.active) continue;
        const reach = foe.radius * 0.82 + player.radius * 0.8;
        if (dist2(foe.x, foe.y, player.x, player.y) <= reach * reach) {
          if (foe.kind !== FOE.BOSS) killFoe(foe);
          events |= hurtPlayer(FOE_STATS[foe.kind].name);
          break;
        }
      }
    }

    particles.step(dt);
    return events;
  }

  reset();
  return { state, reset, step, startWave, particles };
}
