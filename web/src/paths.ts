import type { Vec } from './engine/types.ts';
import { TrailBuffer } from './trails.ts';

type Source = Vec[] | TrailBuffer;
export type View = {
  tolerance?: number;
  x: number;
  y: number;
  scale: number;
  flip: number;
  width: number;
  height: number;
};
const SIZE = 128;
const scratch = new Uint16Array(SIZE + 1);
const keep = new Uint8Array(SIZE + 1);

class Chunk {
  x = new Float64Array(SIZE + 1);
  y = new Float64Array(SIZE + 1);
  indices = new Uint16Array(SIZE + 1);
  count = 0;
  length = 0;
  loX = 0;
  hiX = 0;
  loY = 0;
  hiY = 0;

  // Ramer–Douglas–Peucker within a bounded chunk. Use segment distance
  // so that doubles back along a straight line survive simplification.
  simplify(a: number, b: number, limit: number) {
    const { x, y } = this;
    const i = scratch[a],
      j = scratch[b];
    const dx = x[j] - x[i],
      dy = y[j] - y[i],
      den = dx * dx + dy * dy || 1;
    let best = limit,
      pivot = -1;
    for (let k = a + 1; k < b; k++) {
      const u = x[scratch[k]] - x[i],
        v = y[scratch[k]] - y[i];
      const t = Math.max(0, Math.min(1, (u * dx + v * dy) / den));
      const d = (u - t * dx) ** 2 + (v - t * dy) ** 2;
      if (d > best) {
        pivot = k;
        best = d;
      }
    }
    if (pivot < 0) return;
    keep[scratch[pivot]] = 1;
    this.simplify(a, pivot, limit);
    this.simplify(pivot, b, limit);
  }

  build(src: Source, offset: number, n: number, scale: number, tolerance: number, pins?: Set<number>) {
    const { x, y } = this;
    this.length = n;
    this.loX = this.loY = Infinity;
    this.hiX = this.hiY = -Infinity;
    const spacing2 = (0.8 / scale) ** 2,
      error2 = (tolerance / scale) ** 2;
    keep.fill(0);
    for (let i = 0; i < n; i++) {
      const index = offset + i;
      if (src instanceof TrailBuffer) {
        x[i] = src.x(index);
        y[i] = src.y(index);
        if (src.pinned(index)) keep[i] = 1;
      } else {
        x[i] = src[index].x;
        y[i] = src[index].y;
        if (pins?.has(index)) keep[i] = 1;
      }
      this.loX = Math.min(this.loX, x[i]);
      this.hiX = Math.max(this.hiX, x[i]);
      this.loY = Math.min(this.loY, y[i]);
      this.hiY = Math.max(this.hiY, y[i]);
    }
    keep[0] = keep[n - 1] = 1;
    let last = 0,
      anchor = 0,
      m = 1;
    scratch[0] = 0;
    for (let i = 1; i < n; i++) {
      const dx = x[i] - x[i - 1],
        dy = y[i] - y[i - 1];
      if (i + 1 < n) {
        const ux = x[i + 1] - x[i],
          uy = y[i + 1] - y[i];
        if (Math.abs(dx * uy - dy * ux) > 0.5 * (dx * ux + dy * uy)) keep[i] = 1;
      }
      if (!keep[i] && (x[i] - x[last]) ** 2 + (y[i] - y[last]) ** 2 < spacing2) continue;
      scratch[m++] = i;
      last = i;
      if (keep[i]) {
        this.simplify(anchor, m - 1, error2);
        anchor = m - 1;
      }
    }
    this.count = 0;
    for (let i = 0; i < n; i++) if (keep[i]) this.indices[this.count++] = i;
  }
}

// The chunks overlap by one point so clipping an invisible chunk cannot
// introduce a chord. Zoom changes geometry. Panning only changes the offset.
type Cache = { tolerance?: number; scale: number; generation: number; chunks: Chunk[]; pins?: Set<number> };
const cache = new WeakMap<Source, Cache>();
export function pinEvents(points: Vec[], events: Vec[]) {
  if (!events.length) return;
  const pins = new Set<number>();
  for (const event of events) {
    let closest = Infinity,
      index = 0;
    for (let i = 0; i < points.length; i++) {
      const d = (points[i].x - event.x) ** 2 + (points[i].y - event.y) ** 2;
      if (d < closest) {
        index = i;
        closest = d;
      }
    }
    pins.add(index);
  }
  cache.set(points, { scale: 0, generation: 0, chunks: [], pins });
}

export function stroke(
  ctx: CanvasRenderingContext2D,
  src: Source,
  view: View,
  color: string,
  first = 0,
  end = src.length,
  start?: Vec,
  dash?: number[],
) {
  if (first >= end) return 0;
  const { x, y, scale, width, height } = view,
    sy = scale * view.flip;
  const gen = src instanceof TrailBuffer ? src.generation : 0;
  let data = cache.get(src);
  if (!data) {
    data = { scale, generation: gen, chunks: [] };
    cache.set(src, data);
  }
  if (data.scale !== scale || data.generation !== gen || data.tolerance !== view.tolerance) {
    data.tolerance = view.tolerance;
    data.scale = scale;
    data.generation = gen;
    for (const c of data.chunks) if (c) c.length = 0;
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = dash ? 1.55 : 1.35;
  ctx.lineJoin = 'round';
  if (dash) ctx.setLineDash(dash);
  let submitted = 0,
    connected = false,
    age = -1,
    lastX = 0,
    lastY = 0;
  ctx.beginPath();
  if (start) {
    lastX = x + start.x * scale;
    lastY = y + start.y * sy;
    ctx.moveTo(lastX, lastY);
    connected = true;
  }
  for (let k = Math.floor(first / SIZE); k * SIZE < end; k++) {
    const offset = k * SIZE,
      chunk = (data.chunks[k] ??= new Chunk());
    const n = Math.min(SIZE + 1, src.length - offset);
    if (chunk.length !== n) chunk.build(src, offset, n, scale, view.tolerance ?? 0.55, data.pins);
    const y0 = y + chunk.loY * sy,
      y1 = y + chunk.hiY * sy;
    if (
      (!start || offset > first) &&
      (x + chunk.loX * scale > width + 2 ||
        x + chunk.hiX * scale < -2 ||
        Math.min(y0, y1) > height + 2 ||
        Math.max(y0, y1) < -2)
    ) {
      connected = false;
      continue;
    }
    const bucket = dash ? 3 : Math.min(3, Math.floor((4 * (offset + n - 1)) / end));
    if (bucket !== age) {
      if (age >= 0) {
        ctx.stroke();
        ctx.beginPath();
        if (connected) ctx.moveTo(lastX, lastY);
      }
      age = bucket;
      ctx.globalAlpha = 0.64 + bucket * 0.12;
    }
    for (let j = 0; j < chunk.count; j++) {
      const i = chunk.indices[j];
      if (offset + i < first || offset + i >= end || (i === 0 && offset > first && connected)) continue;
      lastX = x + chunk.x[i] * scale;
      lastY = y + chunk.y[i] * sy;
      if (connected) ctx.lineTo(lastX, lastY);
      else ctx.moveTo(lastX, lastY);
      connected = true;
      submitted++;
    }
  }
  if (submitted) ctx.stroke();
  ctx.globalAlpha = 1;
  if (dash) ctx.setLineDash([]);
  return submitted;
}
