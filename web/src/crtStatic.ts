import { quality } from './perf';

// Ten immutable tiles form one oversized grain sheet. At refresh time the
// compositor moves this sheet. Only the two thin interference strips repaint.
function textures(random: () => number) {
  return Array.from({ length: 10 }, () => {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 128;
    const surface = tile.getContext('2d')!;
    const image = surface.createImageData(128, 128);
    const pixels = image.data;
    for (let i = 0; i < pixels.length; i += 4) {
      const x = random() * 2 - 1;
      pixels[i] = x > 0 ? 182 : 0;
      pixels[i + 1] = x > 0 ? 255 : 0;
      pixels[i + 2] = x > 0 ? 149 : 0;
      pixels[i + 3] = 255 * x * x;
    }
    surface.putImageData(image, 0, 0);
    const packet = document.createElement('canvas');
    packet.width = 256;
    packet.height = 42;
    const band = packet.getContext('2d')!;
    band.imageSmoothingEnabled = false;
    for (let j = 0; j < 32; j++) {
      band.globalAlpha = 0.15 + random() * 0.65;
      band.drawImage(
        tile,
        0,
        Math.floor(random() * 128),
        10 + random() * 118,
        1,
        0,
        Math.floor(21 + (random() - random()) * 21),
        256,
        1,
      );
    }
    return { tile, packet };
  });
}

export function createStatic(
  grain: HTMLCanvasElement,
  plot: HTMLCanvasElement,
  reduced: MediaQueryList,
  random = Math.random,
) {
  const screen = grain.parentElement!;
  const header = screen.querySelector('header')!,
    footer = screen.querySelector('footer')!;
  const inspector = screen.querySelector<HTMLElement>('#inspector')!;
  let next = 0,
    index = 0,
    top = 0,
    bottom = 0,
    right = 0,
    w = 0,
    h = 0;
  let fields: ReturnType<typeof textures> | undefined;
  grain.classList.add('crt-grain');
  function strip(height: number) {
    const band = document.createElement('canvas');
    band.className = 'crt-noise';
    band.setAttribute('aria-hidden', 'true');
    band.width = 640;
    band.height = height;
    band.style.height = height + 'px';
    screen.append(band);
    const ctx = band.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    return { band, ctx };
  }
  // Under sustained frame pressure, bake grain into the scanline layer.
  // This keeps the CRT texture without compositing a second moving sheet.
  let fixedGrain = false;
  function syncGrain() {
    if (fixedGrain === quality.staticGrain) return;
    fixedGrain = quality.staticGrain;
    if (fixedGrain && !screen.style.getPropertyValue('--fixed-grain')) {
      const tile = document.createElement('canvas');
      tile.width = tile.height = 256;
      const ctx = tile.getContext('2d')!;
      ctx.globalAlpha = 0.098;
      ctx.drawImage(grain, 0, 0);
      screen.style.setProperty('--fixed-grain', 'url(' + tile.toDataURL() + ')');
    }
    screen.classList.toggle('fixed-grain', fixedGrain);
  }
  const main = strip(42),
    secondary = strip(14);
  function prepare() {
    if (!w || !h || !quality.noise || reduced.matches || quality.level === 'off') return;
    fields ??= textures(random);
    const ratio = Math.min(1, 1440 / w, 900 / h);
    const width = Math.ceil((w + 128) * ratio),
      height = Math.ceil((h + 128) * ratio);
    if (grain.width === width && grain.height === height) return;
    grain.width = width;
    grain.height = height;
    const ctx = grain.getContext('2d')!;
    for (let x = 0; x < width; x += 128)
      for (let y = 0; y < height; y += 128)
        ctx.drawImage(fields[Math.floor(random() * fields.length)].tile, x, y);
  }
  function resize() {
    w = screen.clientWidth;
    h = screen.clientHeight;
    top = header.offsetHeight;
    bottom = h - footer.offsetHeight;
    right = w - inspector.offsetWidth;
    prepare();
    next = 0;
  }
  const observer = new ResizeObserver(resize);
  for (const el of [screen, header, footer, inspector]) observer.observe(el);
  queueMicrotask(resize);
  // Initial sizing may precede the first observer callback.
  return function paintStatic(now: number, intensity: string) {
    if (intensity === 'off' || reduced.matches || now < next || !quality.noise) return;
    if (!w) resize();
    if (!fields) prepare();
    if (!fields) return;
    next = now + 1000 / quality.hz - 1;
    const { packet } = fields[index++ % fields.length];
    const t = now / 1000;
    const y = Math.round((((t * 0.79 + 0.014 * Math.sin(t * 29)) % 1) * 1.14 - 0.07) * h);
    syncGrain();
    if (!fixedGrain)
      grain.style.transform =
        'translate(' + -Math.floor(random() * 128) + 'px,' + -Math.floor(random() * 128) + 'px)';
    main.band.style.transform = 'translateY(' + (y - 21) + 'px)';
    secondary.band.style.transform = 'translateY(' + Math.floor(((t * 1.23 + 0.47) % 1) * h) + 'px)';
    const ctx = main.ctx;
    ctx.clearRect(0, 0, 640, 42);
    if (
      intensity === 'full' &&
      quality.tearing &&
      now % 2600 < 340 &&
      right > 12 &&
      y > top + 10 &&
      y + 15 < bottom
    ) {
      const sx = plot.width / w,
        sy = plot.height / h;
      for (let i = 0; i < 2; i++) {
        const row = y + i * 9;
        const dx = Math.round(4 * Math.sin(t * 42 + i * 2));
        ctx.globalAlpha = 0.72;
        ctx.drawImage(
          plot,
          6 * sx,
          row * sy,
          (right - 12) * sx,
          5 * sy,
          ((6 + dx) * 640) / w,
          21 + i * 9,
          ((right - 12) * 640) / w,
          5,
        );
      }
    }
    ctx.globalAlpha = 0.37;
    ctx.drawImage(packet, 0, 0, 640, 42);
    secondary.ctx.clearRect(0, 0, 640, 14);
    secondary.ctx.globalAlpha = 0.23;
    secondary.ctx.drawImage(packet, 0, 0, 640, 14);
  };
}
