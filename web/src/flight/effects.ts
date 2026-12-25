export type Cue = 'ui' | 'burn' | 'chute' | 'impact';
export function randomSource(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// A single user-activated graph. Noise is generated once and filtered
// differently for the engine, canopy and impact transients.
export function sound(toggle: HTMLInputElement) {
  let audio: AudioContext | undefined, output: GainNode, noise: AudioBuffer;
  const key = 'orbitsim-mute';
  try {
    toggle.checked = localStorage.getItem(key) === '1';
  } catch {}
  function unlock() {
    if (toggle.checked || !window.AudioContext) return;
    try {
      if (!audio) {
        audio = new AudioContext();
        output = audio.createGain();
        output.connect(audio.destination);
        noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
        const data = noise.getChannelData(0),
          random = randomSource(29);
        for (let i = 0; i < data.length; i++) data[i] = 2 * random() - 1;
      }
      if (audio.state === 'suspended') void audio.resume().catch(() => {});
    } catch {
      audio = undefined;
    }
  }
  toggle.onchange = () => {
    try {
      localStorage.setItem(key, toggle.checked ? '1' : '0');
    } catch {}
    unlock();
    if (audio) output.gain.value = toggle.checked ? 0 : 1;
  };
  function play(cue: Cue) {
    if (!audio || toggle.checked || audio.state === 'closed') return;
    const t = audio.currentTime,
      env = audio.createGain();
    const length = { ui: 0.055, burn: 0.65, chute: 0.32, impact: 0.49 }[cue];
    env.connect(output);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(cue === 'ui' ? 0.035 : 0.32, t + 0.009);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    let source: AudioScheduledSourceNode;
    if (cue === 'ui') {
      const beep = audio.createOscillator();
      beep.frequency.setValueAtTime(880, t);
      beep.frequency.exponentialRampToValueAtTime(540, t + length);
      beep.connect(env);
      source = beep;
    } else {
      const filter = audio.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime({ burn: 680, chute: 3600, impact: 1800 }[cue], t);
      filter.frequency.exponentialRampToValueAtTime(cue === 'chute' ? 550 : 65, t + length * 0.6);
      filter.connect(env);
      const burst = audio.createBufferSource();
      burst.buffer = noise;
      burst.connect(filter);
      source = burst;
    }
    source.start(t);
    source.stop(t + length);
    source.onended = () => {
      source.disconnect();
      env.disconnect();
    };
  }
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
  window.addEventListener('click', (e) => {
    if ((e.target as Element)?.closest('button')) play('ui');
  });
  return play;
}

export class Plume {
  private particles = Array.from({ length: 48 }, () => ({ x: 0, y: 0, life: 0 }));
  private start = -Infinity;
  private impact = false;
  reset() {
    this.start = -Infinity;
  }
  burst(now: number, impact: boolean, angle: number) {
    this.impact = impact;
    this.start = now;
    const random = randomSource(76);
    for (const p of this.particles) {
      const a = angle + (random() - 0.5) * (impact ? Math.PI * 2 : 0.57);
      const speed = 45 + random() * 135;
      p.x = speed * Math.cos(a);
      p.y = speed * Math.sin(a);
      p.life = 0.15 + 0.42 * random();
    }
  }
  active(now: number) {
    return now - this.start < 600;
  }
  shake(now: number) {
    return (this.impact ? 2.4 : 1.3) * Math.max(0, 1 - (now - this.start) / 255);
  }
  draw(ctx: CanvasRenderingContext2D, x: number, y: number, now: number) {
    const t = Math.max(0, (now - this.start) / 1000);
    ctx.fillStyle = this.impact ? '#ffba64' : '#dcffc2';
    for (const p of this.particles) {
      if (t >= p.life) continue;
      ctx.globalAlpha = 1 - t / p.life;
      ctx.fillRect(x + t * p.x, y + t * p.y, 2, 2);
    }
    ctx.globalAlpha = 1;
  }
}
