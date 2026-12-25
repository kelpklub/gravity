import { AdaptiveQuality } from './adaptive';
// Samples use the browser's monotonic clock. No sorting or DOM work with the HUD closed.
const query = new URLSearchParams(location.search);
const effect = query.get('fx');
const adaptive = new AdaptiveQuality();
const automatic = !effect && !query.has('paths') && !query.has('dpr') && query.get('adaptive') !== '0';
let prev = 0;
export const quality = {
  onChange: () => {},
  get hz() {
    return this.level === 'full' && adaptive.stage < 2 ? 15 : 10;
  },
  get tolerance() {
    return adaptive.stage >= 5 ? 0.75 : 0.55;
  },
  get economy() {
    return adaptive.stage >= 6;
  },
  get staticGrain() {
    return automatic && adaptive.stage >= 1;
  },
  get tearing() {
    return !effect && adaptive.stage < 1;
  },
  level: 'full',
  get bloom() {
    return adaptive.stage < 4 && !effect && this.level !== 'off';
  },
  paths: query.get('paths') !== '0',
  get persistence() {
    return adaptive.stage < 3 && !['off', 'noise'].includes(effect ?? '');
  },
  noise: !['off', 'persistence'].includes(effect ?? ''),
  intensity(level: string) {
    return (this.level =
      effect === 'off' ? 'off' : effect === 'noise' || effect === 'persistence' ? 'full' : level);
  },
  ratio(level: string) {
    return Math.min(
      devicePixelRatio || 1,
      adaptive.stage >= 7 || query.get('dpr') === '1' || level !== 'full' ? 1 : 1.25,
    );
  },
};

class Samples {
  values = new Float64Array(300);
  count = 0;
  push(ms: number) {
    this.values[this.count++ % this.values.length] = ms;
  }
  stats() {
    const a = this.values.slice(0, this.count).sort();
    const q = (p: number) => a[Math.ceil(a.length * p) - 1] || 0;
    return { p50: q(0.5), p95: q(0.95), p99: q(0.99), mean: a.reduce((s, n) => s + n, 0) / (a.length || 1) };
  }
}
const series = {
  frame: new Samples(),
  work: new Samples(),
  physics: new Samples(),
  draw: new Samples(),
  paths: new Samples(),
  crt: new Samples(),
  ui: new Samples(),
  age: new Samples(),
  prediction: new Samples(),
};
type Metric = keyof typeof series;
let hud: HTMLElement | undefined,
  output: HTMLElement,
  enabled = false,
  last = 0,
  next = 0;
function toggle() {
  enabled = !enabled;
  if (!hud) {
    hud = document.createElement('aside');
    hud.style.cssText =
      'position:fixed;z-index:1000;top:84px;left:18px;padding:10px;background:#031106ed;color:#beffa5;border:1px solid #548b4c;font:17px VT323,monospace';
    output = document.createElement('pre');
    output.style.cssText = 'font:inherit;margin:0 0 6px';
    hud.append(output);
    for (const [name, key, value] of [
      ['ALL', '', ''],
      ['OFF', 'fx', 'off'],
      ['NOISE', 'fx', 'noise'],
      ['AFTERGLOW', 'fx', 'persistence'],
      ['NO PATHS', 'paths', '0'],
      ['1x', 'dpr', '1'],
    ]) {
      const link = document.createElement('a'),
        params = new URLSearchParams(location.search);
      for (const k of ['fx', 'paths', 'dpr']) params.delete(k);
      params.set('perf', '1');
      if (key) params.set(key, value);
      link.href = '?' + params;
      link.textContent = name;
      link.style.cssText = 'color:inherit;margin-right:8px';
      link.title = 'Reload scene with this test';
      hud.append(link);
    }
    document.body.append(hud);
  }
  hud.hidden = !enabled;
  last = next = 0;
  for (const s of Object.values(series)) s.count = 0;
}
if (effect) document.documentElement.dataset.ablation = effect;
if (query.get('perf') === '1') toggle();
window.addEventListener('keydown', (e) => {
  if (e.key === 'F8' && !e.repeat) {
    e.preventDefault();
    toggle();
  }
});
document.addEventListener('visibilitychange', () => {
  last = prev = 0;
});
export const perf = {
  stored: 0,
  drawn: 0,
  dpr: 1,
  start: () => (enabled ? performance.now() : 0),
  sample(key: Metric, ms: number) {
    if (enabled) series[key].push(ms);
  },
  end(key: Metric, start: number) {
    if (enabled && start) series[key].push(performance.now() - start);
  },
  frame(now: number, start: number) {
    if (automatic && prev && adaptive.observe(now - prev)) quality.onChange();
    prev = now;
    if (!enabled) return;
    if (last && now > last) series.frame.push(now - last);
    last = now;
    this.end('work', start);
    if (now < next) return;
    next = now + 500;
    const lines = [
      'F8  ' +
        Math.round(1000 / (series.frame.stats().mean || Infinity)) +
        ' FPS   Q' +
        adaptive.stage +
        ' DPR ' +
        this.dpr +
        '   DRAWN ' +
        this.drawn +
        '/' +
        this.stored,
      'ms             P50     P95     P99     AVG',
    ];
    for (const [key, s] of Object.entries(series)) {
      const v = s.stats();
      lines.push(
        key.padEnd(10) +
          (s.count
            ? Object.values(v)
                .map((x) => x.toFixed(2).padStart(8))
                .join('')
            : '       —'),
      );
    }
    output.textContent = lines.join('\n');
  },
};
