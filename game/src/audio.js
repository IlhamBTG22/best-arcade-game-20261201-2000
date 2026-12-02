// Every sound in the game, synthesised with WebAudio: no audio files, no network. The context
// is created on the first user gesture (browsers require one) and each effect is a short
// oscillator or noise burst shaped by an envelope. Sounds are throttled per kind so a busy
// screen never stacks a hundred lasers into one frame.

const MIN_GAP = { laser: 0.05, boom: 0.05, hit: 0.1, power: 0.1, graze: 0.08, shot: 0.12 };

export function createAudio() {
  let context = null;
  let master = null;
  let noiseBuffer = null;
  const lastPlayed = Object.create(null);

  function ensure() {
    if (context !== null) {
      if (context.state === 'suspended') context.resume();
      return true;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    context = new AudioCtor();
    master = context.createGain();
    master.gain.value = 0.35;
    master.connect(context.destination);
    const length = Math.floor(context.sampleRate * 0.5);
    noiseBuffer = context.createBuffer(1, length, context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    return true;
  }

  function allowed(kind) {
    const now = context.currentTime;
    if (lastPlayed[kind] !== undefined && now - lastPlayed[kind] < (MIN_GAP[kind] ?? 0)) return false;
    lastPlayed[kind] = now;
    return true;
  }

  function tone(kind, type, from, to, seconds, volume, delay = 0) {
    if (!ensure() || !allowed(kind)) return;
    const start = context.currentTime + delay;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + seconds);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    osc.connect(gain).connect(master);
    osc.start(start);
    osc.stop(start + seconds + 0.02);
  }

  function noise(kind, seconds, volume, filterFrom, filterTo, delay = 0) {
    if (!ensure() || !allowed(kind)) return;
    const start = context.currentTime + delay;
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFrom, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, filterTo), start + seconds);
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    source.connect(filter).connect(gain).connect(master);
    source.start(start);
    source.stop(start + seconds + 0.02);
  }

  return {
    /** Call from any key or pointer handler so the context may start. */
    unlock() {
      ensure();
    },
    laser() {
      tone('laser', 'square', 880, 240, 0.09, 0.12);
    },
    enemyShot() {
      tone('shot', 'sawtooth', 320, 140, 0.12, 0.05);
    },
    boom(big) {
      noise('boom', big ? 0.55 : 0.28, big ? 0.5 : 0.3, big ? 2600 : 1800, 60);
      tone('boom', 'sine', big ? 160 : 200, 40, big ? 0.5 : 0.25, 0.35);
    },
    hit() {
      noise('hit', 0.4, 0.5, 3000, 80);
      tone('hit', 'sawtooth', 220, 40, 0.4, 0.3);
    },
    power() {
      tone('power', 'triangle', 523, 523, 0.09, 0.2);
      tone('power', 'triangle', 784, 784, 0.09, 0.2, 0.08);
      tone('power', 'triangle', 1046, 1046, 0.14, 0.22, 0.16);
    },
    graze() {
      tone('graze', 'sine', 1560, 2100, 0.07, 0.08);
    },
    waveStart() {
      tone('power', 'triangle', 392, 392, 0.1, 0.18);
      tone('power', 'triangle', 587, 587, 0.16, 0.18, 0.1);
    },
    bossAlarm() {
      for (let i = 0; i < 3; i += 1) {
        tone('power', 'square', 196, 196, 0.16, 0.16, i * 0.24);
        tone('power', 'square', 147, 147, 0.16, 0.16, i * 0.24 + 0.12);
      }
    },
    gameOver() {
      tone('power', 'triangle', 392, 392, 0.18, 0.2);
      tone('power', 'triangle', 311, 311, 0.18, 0.2, 0.18);
      tone('power', 'triangle', 233, 233, 0.4, 0.2, 0.36);
    },
  };
}
