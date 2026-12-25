import type { Body, Vec, World } from './types';
const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
const scale = (a: Vec, s: number): Vec => ({ x: a.x * s, y: a.y * s });
const norm = (a: Vec) => Math.hypot(a.x, a.y);
// Preserve the original pair order and grouping of every Float64 operation.
// The two acceleration fields are scratch space local to each simulation.
const workspace = new WeakMap<World, Float64Array>();
function forces(bodies: Body[], G: number, eps: number, a: Float64Array, offset: number) {
  a.fill(0, offset, offset + 2 * bodies.length);
  for (let i = 0; i < bodies.length; i++)
    for (let j = i + 1; j < bodies.length; j++) {
      const left = bodies[i],
        right = bodies[j],
        x = right.pos.x - left.pos.x,
        y = right.pos.y - left.pos.y;
      const r2 = x * x + y * y + eps * eps,
        inv = 1 / (r2 * Math.sqrt(r2));
      if (right.gravitationalSource !== false) {
        const s = G * right.mass * inv;
        a[offset + 2 * i] += x * s;
        a[offset + 2 * i + 1] += y * s;
      }
      if (left.gravitationalSource !== false) {
        const s = -G * left.mass * inv;
        a[offset + 2 * j] += x * s;
        a[offset + 2 * j + 1] += y * s;
      }
    }
}
export function accelerations(bodies: Body[], G: number, eps: number): Vec[] {
  const data = new Float64Array(bodies.length * 2);
  forces(bodies, G, eps, data, 0);
  return bodies.map((_, i) => ({ x: data[2 * i], y: data[2 * i + 1] }));
}
export function step(w: World) {
  const dt = w.dt,
    n = w.bodies.length,
    offset = 2 * n;
  let a = workspace.get(w);
  if (!a || a.length < 4 * n) {
    a = new Float64Array(4 * n);
    workspace.set(w, a);
  }
  forces(w.bodies, w.G, w.softening, a, 0);
  for (let i = 0; i < n; i++) {
    const b = w.bodies[i];
    b.pos.x += b.vel.x * dt + a[2 * i] * (0.5 * dt * dt);
    b.pos.y += b.vel.y * dt + a[2 * i + 1] * (0.5 * dt * dt);
  }
  forces(w.bodies, w.G, w.softening, a, offset);
  for (let i = 0; i < n; i++) {
    const b = w.bodies[i];
    b.vel.x += (a[2 * i] + a[offset + 2 * i]) * (0.5 * dt);
    b.vel.y += (a[2 * i + 1] + a[offset + 2 * i + 1]) * (0.5 * dt);
  }
  w.time += dt;
  if (w.collisions) mergeCollisions(w.bodies);
}
export function mergeCollisions(bs: Body[]): void {
  for (let i = 0; i < bs.length; i++)
    for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i],
        b = bs[j];
      if (norm(sub(a.pos, b.pos)) > a.radius + b.radius) continue;
      const m = a.mass + b.mass,
        p = { x: a.pos.x * a.mass + b.pos.x * b.mass, y: a.pos.y * a.mass + b.pos.y * b.mass },
        v = { x: a.vel.x * a.mass + b.vel.x * b.mass, y: a.vel.y * a.mass + b.vel.y * b.mass };
      a.pos = scale(p, 1 / m);
      a.vel = scale(v, 1 / m);
      a.mass = m;
      a.radius = Math.cbrt(a.radius ** 3 + b.radius ** 3);
      a.name = `${a.name} + ${b.name}`;
      bs.splice(j, 1);
      j--;
    }
}
export function diagnostics(bs: Body[], G: number, eps: number) {
  let energy = 0,
    px = 0,
    py = 0,
    L = 0;
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i];
    energy += 0.5 * b.mass * (b.vel.x ** 2 + b.vel.y ** 2);
    px += b.mass * b.vel.x;
    py += b.mass * b.vel.y;
    L += b.mass * (b.pos.x * b.vel.y - b.pos.y * b.vel.x);
    for (let j = i + 1; j < bs.length; j++) {
      const c = bs[j],
        r = Math.sqrt((c.pos.x - b.pos.x) ** 2 + (c.pos.y - b.pos.y) ** 2 + eps ** 2);
      energy -= (G * b.mass * c.mass) / r;
    }
  }
  return { energy, momentum: { x: px, y: py }, angularMomentum: L };
}
export function elements(b: Body, center: Body, G: number) {
  const r = { x: b.pos.x - center.pos.x, y: b.pos.y - center.pos.y },
    v = { x: b.vel.x - center.vel.x, y: b.vel.y - center.vel.y },
    R = norm(r),
    V = norm(v),
    mu = G * (b.mass + center.mass),
    h = r.x * v.y - r.y * v.x,
    evec = { x: (v.y * h) / mu - r.x / R, y: (-v.x * h) / mu - r.y / R },
    e = norm(evec),
    a = 1 / (2 / R - (V * V) / mu),
    rp = (h * h) / (mu * (1 + e)),
    ra = e < 1 ? (h * h) / (mu * (1 - e)) : Infinity,
    period = a > 0 ? 2 * Math.PI * Math.sqrt(a ** 3 / mu) : Infinity;
  return {
    eccentricity: e,
    semimajorAxis: a,
    periapsis: rp,
    apoapsis: ra,
    period,
    circularVelocity: Math.sqrt(mu / R),
    escapeVelocity: Math.sqrt((2 * mu) / R),
    radialVelocity: (r.x * v.x + r.y * v.y) / R,
  };
}
export const soi = (a: number, m: number, M: number) => a * Math.pow(m / M, 2 / 5);
