// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred. Sprites are drawn once into offscreen
// canvases at boot (glow baked in) and blitted each frame, over a pre-rendered nebula and a
// three-layer scrolling starfield. The HUD keeps the arcade layout the game is judged by:
// score across the top, lives counted in the top-left corner, the wave in the top-right, the
// combo multiplier under the score, and a game-over panel with the final score and the run's
// stats. Text that holds a number is rebuilt only when the number changes.

import { COMBO, FIELD, FOE, FOE_STATS, FONT, LIVES, MAX_LIVES, PALETTE, POOLS, POWER_INFO } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 680, line: 32 };

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

function makeSprite(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.translate(size / 2, size / 2);
  draw(ctx);
  return canvas;
}

function shipPath(ctx, scale) {
  ctx.beginPath();
  ctx.moveTo(0, -18 * scale);
  ctx.lineTo(5 * scale, -6 * scale);
  ctx.lineTo(16 * scale, 10 * scale);
  ctx.lineTo(16 * scale, 15 * scale);
  ctx.lineTo(6 * scale, 11 * scale);
  ctx.lineTo(3 * scale, 16 * scale);
  ctx.lineTo(-3 * scale, 16 * scale);
  ctx.lineTo(-6 * scale, 11 * scale);
  ctx.lineTo(-16 * scale, 15 * scale);
  ctx.lineTo(-16 * scale, 10 * scale);
  ctx.lineTo(-5 * scale, -6 * scale);
  ctx.closePath();
}

function buildSprites() {
  const sprites = {};
  sprites.player = makeSprite(64, (ctx) => {
    ctx.shadowColor = PALETTE.player;
    ctx.shadowBlur = 14;
    shipPath(ctx, 1);
    ctx.fillStyle = '#0d3a4d';
    ctx.fill();
    ctx.strokeStyle = PALETTE.player;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(0, -4, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.playerCore;
    ctx.fill();
  });
  sprites.lifeIcon = makeSprite(36, (ctx) => {
    shipPath(ctx, 0.55);
    ctx.fillStyle = PALETTE.player;
    ctx.fill();
  });
  const foeShapes = [
    // DRONE: a sharp downward dart.
    (ctx, color) => {
      ctx.beginPath();
      ctx.moveTo(0, 16);
      ctx.lineTo(12, -8);
      ctx.lineTo(4, -4);
      ctx.lineTo(0, -12);
      ctx.lineTo(-4, -4);
      ctx.lineTo(-12, -8);
      ctx.closePath();
      ctx.fillStyle = '#2a0f16';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 2, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    },
    // WEAVER: a wide crescent.
    (ctx, color) => {
      ctx.beginPath();
      ctx.moveTo(-18, -6);
      ctx.quadraticCurveTo(0, 14, 18, -6);
      ctx.quadraticCurveTo(8, -2, 0, 2);
      ctx.quadraticCurveTo(-8, -2, -18, -6);
      ctx.closePath();
      ctx.fillStyle = '#2a1a08';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -1, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    },
    // DIVER: a hooked claw.
    (ctx, color) => {
      ctx.beginPath();
      ctx.moveTo(0, 15);
      ctx.lineTo(6, 2);
      ctx.lineTo(13, -10);
      ctx.lineTo(4, -7);
      ctx.lineTo(0, -13);
      ctx.lineTo(-4, -7);
      ctx.lineTo(-13, -10);
      ctx.lineTo(-6, 2);
      ctx.closePath();
      ctx.fillStyle = '#1d0f2e';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    },
    // CARRIER: a broad hangar hull with two launch bays.
    (ctx, color) => {
      ctx.beginPath();
      ctx.moveTo(-34, -12);
      ctx.lineTo(34, -12);
      ctx.lineTo(26, 14);
      ctx.lineTo(10, 20);
      ctx.lineTo(-10, 20);
      ctx.lineTo(-26, 14);
      ctx.closePath();
      ctx.fillStyle = '#08222a';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillRect(-24, 4, 10, 8);
      ctx.fillRect(14, 4, 10, 8);
      ctx.beginPath();
      ctx.arc(0, -2, 5, 0, Math.PI * 2);
      ctx.fill();
    },
    // BOSS: the mothership — layered hull, core and side pods.
    (ctx, color) => {
      ctx.beginPath();
      ctx.moveTo(-62, -18);
      ctx.lineTo(-30, -30);
      ctx.lineTo(30, -30);
      ctx.lineTo(62, -18);
      ctx.lineTo(48, 22);
      ctx.lineTo(16, 34);
      ctx.lineTo(-16, 34);
      ctx.lineTo(-48, 22);
      ctx.closePath();
      ctx.fillStyle = '#2a0a24';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(-40, 6, 7, 0, Math.PI * 2);
      ctx.arc(40, 6, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 2, 11, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd7f4';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
    },
  ];
  sprites.foes = foeShapes.map((shape, kind) => {
    const stats = FOE_STATS[kind];
    const size = Math.ceil(stats.radius * 2.6);
    const normal = makeSprite(size, (ctx) => {
      ctx.shadowColor = stats.color;
      ctx.shadowBlur = 12;
      shape(ctx, stats.color);
    });
    const flash = makeSprite(size, (ctx) => {
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 10;
      shape(ctx, '#ffffff');
    });
    return { normal, flash, size };
  });
  sprites.bullet = makeSprite(24, (ctx) => {
    ctx.shadowColor = PALETTE.bullet;
    ctx.shadowBlur = 8;
    ctx.fillStyle = PALETTE.bullet;
    ctx.beginPath();
    ctx.ellipse(0, 0, 3, 8, 0, 0, Math.PI * 2);
    ctx.fill();
  });
  sprites.shot = makeSprite(24, (ctx) => {
    ctx.shadowColor = PALETTE.enemyShot;
    ctx.shadowBlur = 9;
    ctx.fillStyle = PALETTE.enemyShot;
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 2, 0, Math.PI * 2);
    ctx.fill();
  });
  sprites.pickups = POWER_INFO.map((info) => makeSprite(44, (ctx) => {
    ctx.shadowColor = info.color;
    ctx.shadowBlur = 10;
    ctx.strokeStyle = info.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = info.color;
    ctx.font = `bold 16px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(info.letter, 0, 1);
  }));
  return sprites;
}

function buildBackdrop() {
  const canvas = document.createElement('canvas');
  canvas.width = FIELD.width;
  canvas.height = FIELD.height;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, FIELD.height);
  gradient.addColorStop(0, '#070a1e');
  gradient.addColorStop(0.55, '#0a0d24');
  gradient.addColorStop(1, '#05060f');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  const nebulas = [
    [260, 150, 320, 'rgba(43, 64, 170, 0.20)'],
    [1020, 240, 380, 'rgba(120, 40, 150, 0.16)'],
    [640, 560, 420, 'rgba(20, 110, 140, 0.14)'],
    [180, 600, 260, 'rgba(90, 30, 110, 0.12)'],
  ];
  for (const [x, y, r, color] of nebulas) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, color);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return canvas;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const sprites = buildSprites();
  const backdrop = buildBackdrop();
  const scoreLabel = cachedLabel('');
  const bestLabel = cachedLabel('HI ');
  const waveLabel = cachedLabel('WAVE ');
  const finalLabel = cachedLabel('');
  const fonts = new Map();

  // The starfield: fixed stars on three layers scrolling at different speeds, wrapped.
  const stars = [];
  {
    let seed = 1234567;
    const rand = () => {
      seed = (Math.imul(seed, 1103515245) + 12345) | 0;
      return ((seed >>> 0) % 100000) / 100000;
    };
    for (let i = 0; i < POOLS.stars; i += 1) {
      const layer = i % 3;
      stars.push({
        x: rand() * FIELD.width,
        y: rand() * FIELD.height,
        layer,
        size: layer === 2 ? 2.2 : layer === 1 ? 1.5 : 1,
        twinkle: rand() * Math.PI * 2,
      });
    }
  }
  let starScroll = 0;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  /** A window point in field coordinates, for pointer steering. */
  function toField(clientX, clientY) {
    const ratio = window.devicePixelRatio || 1;
    return {
      x: (clientX * ratio - view.x) / view.scale,
      y: (clientY * ratio - view.y) / view.scale,
    };
  }

  function text(value, x, y, size, color, align, weight = 'bold') {
    const key = `${weight} ${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function drawStars(dt) {
    starScroll += dt;
    for (const star of stars) {
      const speed = [14, 34, 68][star.layer];
      const y = (star.y + starScroll * speed) % FIELD.height;
      const alpha = 0.35 + 0.3 * Math.sin(starScroll * 2 + star.twinkle) + star.layer * 0.15;
      context.globalAlpha = Math.max(0.08, Math.min(0.95, alpha));
      context.fillStyle = star.layer === 2 ? '#cfe8ff' : '#8fa3d9';
      context.fillRect(star.x, y, star.size, star.size);
    }
    context.globalAlpha = 1;
  }

  function drawSprite(sprite, x, y, size) {
    context.drawImage(sprite, x - size / 2, y - size / 2, size, size);
  }

  function drawField(state, particles, dt) {
    context.drawImage(backdrop, 0, 0);
    drawStars(dt);

    for (const pickup of state.pickups) {
      if (!pickup.active) continue;
      const bob = Math.sin(pickup.t * 4) * 3;
      drawSprite(sprites.pickups[pickup.kind], pickup.x, pickup.y + bob, 44);
    }

    for (const foe of state.foes) {
      if (!foe.active) continue;
      const sprite = sprites.foes[foe.kind];
      const warning = foe.kind === FOE.DIVER && foe.state === 1 && Math.floor(foe.t * 10) % 2 === 0;
      drawSprite(foe.flash > 0.75 || warning ? sprite.flash : sprite.normal, foe.x, foe.y, sprite.size);
      if ((foe.kind === FOE.CARRIER || foe.kind === FOE.BOSS) && foe.hp < foe.maxHp) {
        const width = foe.radius * 1.7;
        context.fillStyle = 'rgba(255,255,255,0.18)';
        context.fillRect(foe.x - width / 2, foe.y - foe.radius - 14, width, 5);
        context.fillStyle = FOE_STATS[foe.kind].color;
        context.fillRect(foe.x - width / 2, foe.y - foe.radius - 14, width * (foe.hp / foe.maxHp), 5);
      }
    }

    for (const bullet of state.bullets) {
      if (bullet.active) drawSprite(sprites.bullet, bullet.x, bullet.y, 24);
    }
    for (const shot of state.shots) {
      if (shot.active) drawSprite(sprites.shot, shot.x, shot.y, 24);
    }

    const player = state.player;
    if (player.alive) {
      const blink = player.invulnerable > 0 && Math.floor(player.invulnerable * 10) % 2 === 0;
      if (!blink) {
        drawSprite(sprites.player, player.x, player.y, 64);
        if (player.muzzle > 0) {
          context.fillStyle = 'rgba(191, 252, 255, 0.85)';
          context.beginPath();
          context.arc(player.x, player.y - player.radius - 10, 6, 0, Math.PI * 2);
          context.fill();
        }
        if (player.shield) {
          context.strokeStyle = 'rgba(106, 184, 255, 0.8)';
          context.lineWidth = 2;
          context.beginPath();
          context.arc(player.x, player.y, player.radius + 9 + Math.sin(state.elapsed * 5) * 1.5, 0, Math.PI * 2);
          context.stroke();
        }
      }
    }

    for (const spark of particles.sparks) {
      if (!spark.active) continue;
      context.globalAlpha = Math.max(0, spark.life / spark.maxLife);
      context.fillStyle = spark.color;
      context.fillRect(spark.x - spark.size / 2, spark.y - spark.size / 2, spark.size, spark.size);
    }
    context.globalAlpha = 1;

    context.textBaseline = 'middle';
    for (const floater of particles.floaters) {
      if (!floater.active) continue;
      context.globalAlpha = Math.max(0, Math.min(1, floater.life / (floater.maxLife * 0.6)));
      text(floater.text, floater.x, floater.y, floater.size, floater.color, 'center');
    }
    context.globalAlpha = 1;
  }

  function drawHud(state, best, screen) {
    context.textBaseline = 'top';
    // Score across the top, hi-score beneath it.
    text('SCORE', FIELD.width / 2, 10, 15, PALETTE.muted, 'center');
    text(scoreLabel(state.score), FIELD.width / 2, 28, 36, PALETTE.text, 'center');
    text(bestLabel(Math.max(best, state.score)), FIELD.width / 2, 68, 15, PALETTE.muted, 'center');
    // Lives counted in the top-left corner.
    text('LIVES', 22, 12, 15, PALETTE.muted, 'left');
    for (let life = 0; life < MAX_LIVES; life += 1) {
      context.globalAlpha = life < state.lives ? 1 : 0.14;
      drawSprite(sprites.lifeIcon, 40 + life * 34, 52, 36);
    }
    context.globalAlpha = 1;
    // Wave in the top-right corner.
    text(waveLabel(Math.max(1, state.wave)), FIELD.width - 22, 14, 26, PALETTE.text, 'right');
    // Combo multiplier under the score, with its draining timer.
    if (state.combo.multiplier > 1 || state.combo.chain >= 2) {
      const label = `x${state.combo.multiplier} COMBO ${state.combo.chain}`;
      text(label, FIELD.width / 2, 92, 20, PALETTE.accent, 'center');
      const width = 180;
      context.fillStyle = 'rgba(255,255,255,0.15)';
      context.fillRect(FIELD.width / 2 - width / 2, 118, width, 5);
      context.fillStyle = PALETTE.accent;
      context.fillRect(FIELD.width / 2 - width / 2, 118, width * Math.max(0, state.combo.timer / COMBO.window), 5);
    }
    // Active power-ups, bottom-left.
    let slot = 0;
    const powers = [
      ['RAPID', state.player.rapidLeft, POWER_INFO[0].color],
      ['SPREAD', state.player.spreadLeft, POWER_INFO[1].color],
    ];
    for (const [name, left, color] of powers) {
      if (left <= 0) continue;
      const y = FIELD.height - 34 - slot * 26;
      text(name, 22, y, 16, color, 'left');
      context.fillStyle = 'rgba(255,255,255,0.15)';
      context.fillRect(108, y + 3, 90, 8);
      context.fillStyle = color;
      context.fillRect(108, y + 3, 90 * (left / 12), 8);
      slot += 1;
    }
    if (state.player.shield) {
      text('SHIELD UP', 22, FIELD.height - 34 - slot * 26, 16, POWER_INFO[2].color, 'left');
    }
    // Boss health across the top of the field (not behind the game-over panel).
    if (screen !== SCREEN_OVER && state.boss && state.boss.active) {
      const width = 520;
      const x = FIELD.width / 2 - width / 2;
      text(FOE_STATS[FOE.BOSS].name, FIELD.width / 2, 140, 16, FOE_STATS[FOE.BOSS].color, 'center');
      context.fillStyle = 'rgba(255,255,255,0.15)';
      context.fillRect(x, 160, width, 9);
      context.fillStyle = FOE_STATS[FOE.BOSS].color;
      context.fillRect(x, 160, width * Math.max(0, state.boss.hp / state.boss.maxHp), 9);
    }
    // Wave banner and the death notice, centre screen (the game-over panel replaces them).
    context.textBaseline = 'middle';
    if (screen !== SCREEN_OVER && state.bannerT > 0 && state.banner) {
      context.globalAlpha = Math.min(1, state.bannerT / 0.5);
      text(state.banner, FIELD.width / 2, 250, 44, PALETTE.text, 'center');
      context.globalAlpha = 1;
    }
    if (screen !== SCREEN_OVER && state.deathT > 0 && state.lastDeathCause) {
      context.globalAlpha = Math.min(1, state.deathT / 0.4);
      text('SHIP LOST', FIELD.width / 2, 300, 34, PALETTE.danger, 'center');
      text(`HIT BY ${state.lastDeathCause}`, FIELD.width / 2, 336, 18, PALETTE.muted, 'center');
      context.globalAlpha = 1;
    }
  }

  function drawPanel(title, titleColor, lines, prompt, height) {
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 72, 46, titleColor, 'center');
    for (let i = 0; i < lines.length; i += 1) {
      const [line, color, size] = lines[i];
      text(line, FIELD.width / 2, y + 122 + i * PANEL.line, size ?? 20, color ?? PALETTE.muted, 'center', 'normal');
    }
    text(prompt, FIELD.width / 2, y + height - 34, 22, PALETTE.accent, 'center');
  }

  function titleLines(best) {
    return [
      ['Blast the void swarm. Chain kills, graze fire, survive the waves.', PALETTE.text, 20],
      ['Move: WASD / arrows / mouse    Fire: hold Space or mouse', PALETTE.muted, 19],
      ['Pause: P    Restart: Space', PALETTE.muted, 19],
      ['', PALETTE.muted, 19],
      ['DRONE 50   WEAVER 80   DIVER 100   CARRIER 300   MOTHERSHIP 2000', PALETTE.muted, 17],
      ['Power-ups: RAPID, SPREAD, SHIELD, 1UP — chain kills for up to x8', PALETTE.muted, 17],
      [bestLabel(best), PALETTE.accent, 19],
    ];
  }

  function overLines(state, best, isBest) {
    const accuracy = state.shotsFired > 0 ? Math.round((state.shotsHit / state.shotsFired) * 100) : 0;
    return [
      ['FINAL SCORE', PALETTE.muted, 18],
      ['', PALETTE.muted, 18],
      [finalLabel(state.score), PALETTE.text, 52],
      [isBest ? 'NEW BEST!' : bestLabel(best), PALETTE.accent, 20],
      ['', PALETTE.muted, 18],
      [`Wave reached ${Math.max(1, state.wave)}    Kills ${state.kills}    Accuracy ${accuracy}%`, PALETTE.muted, 19],
      [`Best combo x${Math.min(COMBO.maxMultiplier, 1 + Math.floor(state.combo.best / COMBO.perStep))} (${state.combo.best} chain)    Grazes ${state.grazes}`, PALETTE.muted, 19],
    ];
  }

  /** Paint one frame: the field, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best, particles, dt) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(
      view.scale, 0, 0, view.scale,
      view.x + particles.shake.x * view.scale,
      view.y + particles.shake.y * view.scale,
    );
    drawField(state, particles, dt);
    if (screen === SCREEN_TITLE) {
      drawPanel('VOID RUNNER', PALETTE.player, titleLines(best), 'Press Space or click to launch', 430);
      return;
    }
    drawHud(state, best, screen);
    if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', PALETTE.text, [['The swarm waits for no one. Well, just this once.', PALETTE.muted, 20]], 'Press P to resume', 240);
    } else if (screen === SCREEN_OVER) {
      drawPanel('GAME OVER', PALETTE.danger, overLines(state, best, state.score >= best && state.score > 0), 'Press Space or click to fly again', 420);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toField };
}
