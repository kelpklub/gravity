import { MAX_POINTS, type Sample } from './forecast.ts';

// One transferable block per forecast. The UI returns the block immediately
// after decoding, including when it drops a superseded request.
const bytes = MAX_POINTS * 3 * Float64Array.BYTES_PER_ELEMENT;
export class PointPool {
  private free: ArrayBuffer[] = [];
  recycle(buffer: ArrayBuffer) {
    if (buffer.byteLength === bytes && this.free.length < 2) this.free.push(buffer);
  }
  pack(points: Sample[]) {
    const values = new Float64Array(this.free.pop() ?? new ArrayBuffer(bytes), 0, 3 * points.length);
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      values[3 * i] = p.x;
      values[3 * i + 1] = p.y;
      values[3 * i + 2] = p.time;
    }
    return values;
  }
}

export function unpack(data: Float64Array, arena: Sample[]) {
  const points: Sample[] = [];
  for (let i = 0; i < data.length; i += 3) {
    const p = (arena[i / 3] ??= { x: 0, y: 0, time: 0 });
    p.x = data[i];
    p.y = data[i + 1];
    p.time = data[i + 2];
    points.push(p);
  }
  // A new array key invalidates cached geometry. Point slots are reused.
  return points;
}
