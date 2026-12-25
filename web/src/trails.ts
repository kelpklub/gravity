import type { Vec } from './engine/types.ts';

export const TRAIL_LIMIT = 4096;
const RECENT = 256;

// Compact in batches, keeping the exact recent track and sharp turns at flybys.
// Skipping at most every other point prevents a single pass flattening a curve.
function compact(points: Vec[]) {
  let write = 1;
  for (let i = 1; i < points.length; i++) {
    if (i < points.length - RECENT) {
      const a = points[i - 1],
        b = points[i],
        c = points[i + 1];
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const ux = c.x - b.x,
        uy = c.y - b.y;
      // |cross| / dot = tan(turn angle). Only coalesce turns under ~1.4°.
      if (Math.abs(dx * uy - dy * ux) < 0.025 * (dx * ux + dy * uy)) i++;
    }
    points[write++] = points[i];
  }
  points.length = write;
  // Once the older arcs are already sparse, retire the oldest section instead
  // of drawing increasingly long chords across successive revolutions.
  if (write > TRAIL_LIMIT - RECENT) points.splice(0, write - (TRAIL_LIMIT - RECENT));
}

export function recordPosition(points: Vec[] | TrailBuffer, position: Vec, pin = false) {
  if (points instanceof TrailBuffer) return points.pushPoint(position, pin);
  const last = points[points.length - 1];
  if (last && last.x === position.x && last.y === position.y) return;
  if (points.length >= TRAIL_LIMIT) compact(points);
  points.push({ x: position.x, y: position.y });
}

// A fixed-capacity flight recorder. History is thinned in chronological order
// under pressure, retaining the latest 256 samples and discontinuities.
export class TrailBuffer {
  readonly points = new Float64Array(TRAIL_LIMIT * 2);
  readonly pins = new Uint8Array(TRAIL_LIMIT);
  length = 0;
  generation = 0;
  private head = 0;
  private slot(i: number) {
    return (this.head + i) % TRAIL_LIMIT;
  }
  x(i: number) {
    return this.points[this.slot(i) * 2];
  }
  y(i: number) {
    return this.points[this.slot(i) * 2 + 1];
  }
  pinned(i: number) {
    return this.pins[this.slot(i)] !== 0;
  }
  private write(i: number, x: number, y: number, pin: boolean) {
    const k = this.slot(i);
    this.points[k * 2] = x;
    this.points[k * 2 + 1] = y;
    this.pins[k] = +pin;
  }
  pushPoint(p: Vec, pin = false) {
    if (this.length && this.x(this.length - 1) === p.x && this.y(this.length - 1) === p.y) {
      if (pin) {
        this.pins[this.slot(this.length - 1)] = 1;
        this.generation++;
      }
      return;
    }
    if (this.length === TRAIL_LIMIT) this.compact();
    this.write(this.length++, p.x, p.y, pin);
  }
  private compact() {
    let dest = 1;
    for (let i = 1; i < this.length; i++) {
      if (i < this.length - RECENT && !this.pinned(i)) {
        const dx = this.x(i) - this.x(i - 1),
          dy = this.y(i) - this.y(i - 1);
        const ux = this.x(i + 1) - this.x(i),
          uy = this.y(i + 1) - this.y(i);
        if (Math.abs(dx * uy - dy * ux) < 0.025 * (dx * ux + dy * uy)) i++;
      }
      this.write(dest++, this.x(i), this.y(i), this.pinned(i));
    }
    const retire = Math.max(0, dest - (TRAIL_LIMIT - RECENT));
    this.head = this.slot(retire);
    this.length = dest - retire;
    this.generation++;
  }
  clear() {
    this.length = this.head = 0;
    this.generation++;
  }
}
