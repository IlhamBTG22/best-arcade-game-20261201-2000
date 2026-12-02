// The juice, kept as data: a fixed pool of sparks for explosions, muzzle flashes and engine
// trails, and a pool of floating score texts that rise and fade where a foe died. Both pools
// are allocated once; step() advances them and render.js draws what is alive. Screen shake
// lives here too: addShake() feeds it, step() decays it, and the renderer offsets the field
// by the current amount.

import { POOLS } from './config.js';

export function createParticles(random) {
  const sparks = [];
  for (let i = 0; i < POOLS.sparks; i += 1) {
    sparks.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, color: '#ffffff', drag: 0 });
  }
  const floaters = [];
  for (let i = 0; i < POOLS.floaters; i += 1) {
    floaters.push({ active: false, x: 0, y: 0, life: 0, maxLife: 1, text: '', color: '#ffffff', size: 18 });
  }
  const shake = { amount: 0, x: 0, y: 0 };

  function freeSpark() {
    for (let i = 0; i < sparks.length; i += 1) if (!sparks[i].active) return sparks[i];
    return null;
  }

  /** A burst of sparks from a point: explosions, hits, pickups. */
  function burst(x, y, count, color, speed, life, size) {
    for (let i = 0; i < count; i += 1) {
      const spark = freeSpark();
      if (spark === null) return;
      const angle = random() * Math.PI * 2;
      const velocity = speed * (0.25 + random() * 0.75);
      spark.active = true;
      spark.x = x;
      spark.y = y;
      spark.vx = Math.cos(angle) * velocity;
      spark.vy = Math.sin(angle) * velocity;
      spark.maxLife = life * (0.5 + random() * 0.5);
      spark.life = spark.maxLife;
      spark.size = size * (0.6 + random() * 0.8);
      spark.color = color;
      spark.drag = 2.2;
    }
  }

  /** One short-lived spark with an explicit velocity: engine trails and muzzle flashes. */
  function trail(x, y, vx, vy, life, size, color) {
    const spark = freeSpark();
    if (spark === null) return;
    spark.active = true;
    spark.x = x;
    spark.y = y;
    spark.vx = vx;
    spark.vy = vy;
    spark.maxLife = life;
    spark.life = life;
    spark.size = size;
    spark.color = color;
    spark.drag = 0.4;
  }

  /** A rising score or event text at a point. */
  function floatText(x, y, text, color, size = 18) {
    for (let i = 0; i < floaters.length; i += 1) {
      const floater = floaters[i];
      if (floater.active) continue;
      floater.active = true;
      floater.x = x;
      floater.y = y;
      floater.maxLife = 0.9;
      floater.life = floater.maxLife;
      floater.text = text;
      floater.color = color;
      floater.size = size;
      return;
    }
  }

  function addShake(amount) {
    shake.amount = Math.min(22, shake.amount + amount);
  }

  function step(dt) {
    for (let i = 0; i < sparks.length; i += 1) {
      const spark = sparks[i];
      if (!spark.active) continue;
      spark.life -= dt;
      if (spark.life <= 0) {
        spark.active = false;
        continue;
      }
      const damp = Math.max(0, 1 - spark.drag * dt);
      spark.vx *= damp;
      spark.vy *= damp;
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
    }
    for (let i = 0; i < floaters.length; i += 1) {
      const floater = floaters[i];
      if (!floater.active) continue;
      floater.life -= dt;
      if (floater.life <= 0) {
        floater.active = false;
        continue;
      }
      floater.y -= 46 * dt;
    }
    shake.amount = Math.max(0, shake.amount - 46 * dt);
    shake.x = (random() * 2 - 1) * shake.amount;
    shake.y = (random() * 2 - 1) * shake.amount;
  }

  function clear() {
    for (const spark of sparks) spark.active = false;
    for (const floater of floaters) floater.active = false;
    shake.amount = 0;
    shake.x = 0;
    shake.y = 0;
  }

  return { sparks, floaters, shake, burst, trail, floatText, addShake, step, clear };
}
