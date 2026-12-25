import { cloneWorld } from '../engine/types.ts';
import type { Body, World, Vec } from '../engine/types.ts';
import { step, elements, soi } from '../engine/physics.ts';
import { acceptApsisMarker } from './markers.ts';
export type EventMark = {
  kind: string;
  at: number;
  pos: Vec;
  body: string;
  other?: string;
  distance?: number;
};
export type Forecast = {
  paths: Map<string, Vec[]>;
  events: EventMark[];
  steps: number;
  revision: number;
  partial: boolean;
  stride: number;
};
export function* predictionSteps(
  source: World,
  horizon: number,
  revision = 0,
  focus?: string,
  preview = false,
): Generator<void, Forecast> {
  let deadline = performance.now() + 3;
  const w = cloneWorld(source),
    paths = new Map<string, Vec[]>(),
    events: EventMark[] = [];
  for (const b of w.bodies) paths.set(b.id, [{ ...b.pos }]);
  const previous = new Map<string, number>(),
    lastR = new Map<string, number>(),
    lastSoi = new Map<string, number>(),
    lastApproach = new Map<string, number>(),
    seenApsis = new Set<string>(),
    seenApproach = new Set<string>();
  const requested = Math.max(1, Math.floor(horizon / w.dt)),
    count = Math.min(requested, preview ? 2048 : 100000),
    stride = Math.max(1, Math.ceil(count / (preview ? 220 : 3600)));
  if (!w.bodies.length) return { paths, events, steps: 0, revision, stride, partial: false };
  let before = cloneWorld(w).bodies;
  const soiRadii = new Map<string, number>();
  for (let k = 1; k <= count; k++) {
    if ((k & 15) === 0 && performance.now() >= deadline) {
      yield;
      deadline = performance.now() + 3;
    }
    if (before.length !== w.bodies.length) before = cloneWorld(w).bodies;
    for (let i = 0; i < before.length; i++) {
      const b = w.bodies[i],
        old = before[i];
      old.pos.x = b.pos.x;
      old.pos.y = b.pos.y;
      old.vel.x = b.vel.x;
      old.vel.y = b.vel.y;
    }
    step(w);
    if (k % stride === 0) {
      for (const b of w.bodies) paths.get(b.id)?.push({ ...b.pos });
    }
    for (const b of w.bodies) {
      const center = before.find((c) => c.id === b.parent);
      if (center) {
        const dx = b.pos.x - center.pos.x,
          dy = b.pos.y - center.pos.y,
          r = Math.hypot(dx, dy),
          old = lastR.get(b.id),
          radial = (dx * (b.vel.x - center.vel.x) + dy * (b.vel.y - center.vel.y)) / r;
        if (old !== undefined) {
          const was = previous.get(b.id) || 0;
          if ((was <= 0 && radial > 0) || (was >= 0 && radial < 0)) {
            const kind = was <= 0 && radial > 0 ? 'Pe' : 'Ap',
              ecc = elements(b, center, w.G).eccentricity;
            if (acceptApsisMarker(kind, b.id, ecc, seenApsis))
              events.push({ kind, at: w.time, pos: { ...b.pos }, body: b.id, other: center.id, distance: r });
          }
        }
        previous.set(b.id, radial);
        lastR.set(b.id, r);
      }
    }
    soiRadii.clear();
    for (const target of w.bodies) {
      if (!target.parent) continue;
      const primary = w.bodies.find((c) => c.id === target.parent);
      if (!primary || target.mass >= primary.mass) continue;
      const orbit = elements(target, primary, w.G),
        semiMajor =
          Number.isFinite(orbit.semimajorAxis) && orbit.semimajorAxis > 0
            ? orbit.semimajorAxis
            : Math.hypot(target.pos.x - primary.pos.x, target.pos.y - primary.pos.y);
      soiRadii.set(target.id, soi(semiMajor, target.mass, primary.mass));
    }
    for (const visitor of w.bodies)
      for (const target of w.bodies) {
        const radius = soiRadii.get(target.id);
        if (visitor.id === target.id || radius === undefined) continue;
        const distance = Math.hypot(visitor.pos.x - target.pos.x, visitor.pos.y - target.pos.y),
          d = distance - radius,
          key = `${visitor.id}:${target.id}`,
          prior = lastSoi.get(key);
        if (prior !== undefined && prior > 0 && d <= 0)
          events.push({
            kind: 'SOI entry',
            at: w.time,
            pos: { ...visitor.pos },
            body: visitor.id,
            other: target.id,
            distance,
          });
        if (prior !== undefined && prior < 0 && d >= 0)
          events.push({
            kind: 'SOI exit',
            at: w.time,
            pos: { ...visitor.pos },
            body: visitor.id,
            other: target.id,
            distance,
          });
        lastSoi.set(key, d);
      }
    for (const visitor of w.bodies)
      for (const target of w.bodies) {
        if (visitor.id === target.id || visitor.mass >= target.mass) continue;
        const dx = visitor.pos.x - target.pos.x,
          dy = visitor.pos.y - target.pos.y,
          distance = Math.hypot(dx, dy);
        if (distance === 0) continue;
        const radial = (dx * (visitor.vel.x - target.vel.x) + dy * (visitor.vel.y - target.vel.y)) / distance,
          key = `${visitor.id}:${target.id}`,
          prior = lastApproach.get(key);
        if (prior !== undefined && prior <= 0 && radial > 0 && !seenApproach.has(key)) {
          events.push({
            kind: 'Closest approach',
            at: w.time,
            pos: { ...visitor.pos },
            body: visitor.id,
            other: target.id,
            distance,
          });
          seenApproach.add(key);
        }
        lastApproach.set(key, radial);
      }
    if (w.bodies.length < before.length) {
      const survivors = new Set(w.bodies.map((body) => body.id));
      for (const removed of before.filter((body) => !survivors.has(body.id))) {
        const partner = before
            .filter((body) => body.id !== removed.id)
            .map((body) => ({
              body,
              distance: Math.hypot(body.pos.x - removed.pos.x, body.pos.y - removed.pos.y),
            }))
            .sort((a, b) => a.distance - b.distance)[0],
          survivor = partner && w.bodies.find((body) => body.id === partner.body.id);
        events.push({
          kind: 'Impact',
          at: w.time,
          pos: { ...(survivor?.pos || removed.pos) },
          body: removed.id,
          other: survivor?.id,
          distance: partner?.distance,
        });
      }
    }
  }
  events.push({
    kind: 'Horizon end',
    at: w.time,
    pos: { ...(w.bodies.find((b) => b.id === focus)?.pos || w.bodies[0].pos) },
    body: focus || w.bodies[0].id,
  });
  return { paths, events, steps: count, revision, stride, partial: count < requested };
}
// Synchronous adapter for deterministic offline checks.
export function predict(source: World, horizon: number, revision = 0, focus?: string): Forecast {
  const job = predictionSteps(source, horizon, revision, focus);
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
  }
}
