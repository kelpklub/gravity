import { relative } from './encounters.ts';
import { altitudeOf, deployable, speedOf, type Outcome } from './entry.ts';
import { cloneWorld, type Vec, type World } from '../engine/types.ts';
import {
  coast,
  cost,
  craftOf,
  flightStep,
  applyNode,
  nextBoundary,
  orbit,
  pending,
  primary,
  type Flight,
  type Mark,
} from './model.ts';

export type Sample = Vec & { time: number };
export type Approach = Sample & { distance: number; speed: number };
export type Forecast = {
  points: Sample[];
  marks: Mark[];
  partial: boolean;
  peak: number;
  impact: boolean;
  entryAt?: Sample;
  chuteAt?: number;
  rejected?: number;
  terminal?: Sample & { outcome: Outcome; speed: number };
  result: ReturnType<typeof orbit>;
  ap?: Sample;
  pe?: Sample;
  ca?: Approach;
  c3?: number;
  assist?: { gain?: number; reason?: string; pe?: number };
  afterBurn?: ReturnType<typeof relative>;
  drawUntil: number;
};
export const MAX_STEPS = 100000,
  MAX_POINTS = 1600;

type Range = Sample & { d2: number; vx: number; vy: number };
function separation(w: World, target: string, reuse?: Range): Range {
  const ship = craftOf(w),
    body = w.bodies.find((b) => b.id === target)!;
  const dx = ship.pos.x - body.pos.x,
    dy = ship.pos.y - body.pos.y;
  const vx = ship.vel.x - body.vel.x,
    vy = ship.vel.y - body.vel.y;
  const r = reuse ?? { x: 0, y: 0, time: 0, d2: 0, vx: 0, vy: 0 };
  r.x = ship.pos.x;
  r.y = ship.pos.y;
  r.time = w.time;
  r.d2 = dx * dx + dy * dy;
  r.vx = vx;
  r.vy = vy;
  return r;
}
// Three unequally spaced samples (a burn can shorten a step). Fit squared
// distance and interpolate velocity and map position at its vertex.
function minimum(a: Range, b: Range, c: Range): Approach | undefined {
  if (b.d2 > a.d2 || b.d2 > c.d2) return;
  const left = b.time - a.time,
    right = c.time - b.time;
  const m = (b.d2 - a.d2) / left,
    n = (c.d2 - b.d2) / right;
  const curvature = (n - m) / (left + right);
  if (!(curvature > 0)) return;
  const delta = -(m + curvature * left) / (2 * curvature);
  const side = delta < 0 ? a : c,
    frac = delta / (side.time - b.time);
  const at = (key: 'x' | 'y' | 'vx' | 'vy') => b[key] + frac * (side[key] - b[key]);
  return {
    time: b.time + delta,
    x: at('x'),
    y: at('y'),
    distance: Math.sqrt(Math.max(0, b.d2 - curvature * delta * delta)),
    speed: 1000 * Math.hypot(at('vx'), at('vy')),
  };
}

export function forecast(f: Flight, beforeId?: number, preview = false): Generator<void, Forecast> {
  // Freeze the origin before yielding to the clock or another input message.
  const snapshot = {
    ...f,
    entry: { ...f.entry },
    progress: { ...f.progress },
    world: cloneWorld(f.world),
    nodes: pending(f).map((n) => ({ ...n })),
  };
  return integrate(snapshot, beforeId, preview);
}
function* integrate(f: Flight, beforeId: number | undefined, preview: boolean): Generator<void, Forecast> {
  const stepLimit = preview ? 4096 : MAX_STEPS;
  const pointLimit = preview ? 224 : MAX_POINTS;
  let deadline = performance.now() + 3.5;
  const w = f.world,
    ship = craftOf(w),
    ref = primary(w);
  const sample = () => ({ ...ship.pos, time: w.time });
  const el = orbit(w),
    start = w.time;
  const end =
    f.objective.type !== 'reach_orbit' && f.objective.type !== 'land'
      ? f.deadline
      : start + Math.max(21600, Math.min(2 * 365.25 * 86400, 2 * el.period));
  const stride = Math.ceil(Math.min(stepLimit, (end - start) / w.dt) / (pointLimit - 10));
  // A time drag follows the incoming trajectory, excluding this and later burns.
  const plans = pending(f);
  const nodes =
    beforeId === undefined
      ? plans
      : plans.slice(
          0,
          plans.findIndex((n) => n.id === beforeId),
        );
  const out: Forecast = {
    points: [sample()],
    marks: [],
    result: el,
    partial: false,
    peak: f.entry.peak,
    impact: false,
    drawUntil: start + el.period,
  };
  const radial = () =>
    (ship.pos.x - ref.pos.x) * (ship.vel.x - ref.vel.x) + (ship.pos.y - ref.pos.y) * (ship.vel.y - ref.vel.y);
  let spare: Range | undefined,
    a: Range | undefined,
    b = f.target ? separation(w, f.target) : undefined;
  let steps = 0,
    nextSample = start + stride * w.dt;
  const checkAir = () => {
    if (!ref.atmosphere || altitudeOf(ship, ref) > ref.atmosphere.height) return;
    if (!out.entryAt) {
      out.entryAt = sample();
      out.drawUntil = Infinity;
    }
    if (
      out.chuteAt === undefined &&
      w.time >= start + 2 &&
      deployable(ship, ref, f.entry) &&
      nodes.every((n) => Math.abs(n.time - w.time) >= 1)
    )
      out.chuteAt = w.time;
  };
  checkAir();
  while (w.time < end && steps < stepLimit) {
    const node = nodes[0];
    if (node && node.time <= w.time) {
      nodes.shift();
      if (node.time === w.time) {
        const mark = applyNode(f, node);
        if (!mark) {
          out.rejected = node.id;
          continue;
        }
        f.used += cost(node);
        out.marks.push(mark);
        const goal = f.objective;
        if (goal.type === 'rendezvous')
          out.afterBurn = relative(
            ship,
            w.bodies.find((b) => b.id === goal.target)!,
          );
        out.result = orbit(w);
        out.drawUntil = out.entryAt ? Infinity : w.time + out.result.period;
        out.ap = out.pe = undefined;
        if (f.target) b = separation(w, f.target);
      }
      continue;
    }
    const prev = radial();
    const dt = Math.min(flightStep(w), end - w.time, nextBoundary(w.time, node?.time ?? Infinity) - w.time);
    const outcome = coast(f, dt);
    checkAir();
    steps++;
    const now = radial();
    if (prev > 0 && now <= 0) out.ap ??= sample();
    if (prev < 0 && now >= 0) out.pe ??= sample();
    if (b) {
      const c = separation(w, f.target, spare);
      const ca = a && minimum(a, b, c);
      if (ca && (!out.ca || ca.distance < out.ca.distance)) out.ca = ca;
      spare = a;
      a = b;
      b = c;
    }
    if (outcome) {
      out.terminal = { ...sample(), outcome, speed: speedOf(ship, ref) };
      out.impact = outcome === 'impact';
      out.pe = undefined;
      out.drawUntil = w.time;
    }
    if (w.time >= nextSample || w.time === node?.time || outcome || w.time >= end || steps === stepLimit)
      out.points.push(sample());
    if (w.time >= nextSample) nextSample += stride * w.dt;
    if (outcome) break;
    if ((steps & 63) === 0 && performance.now() >= deadline) {
      yield;
      deadline = performance.now() + 3.5;
    }
  }
  if (f.objective.type === 'flyby')
    out.assist = { gain: f.progress.gain, reason: f.progress.reason, pe: f.progress.closest };
  if (f.objective.type === 'escape') out.c3 = relative(ship, ref).energy * 2;
  out.peak = f.entry.peak;
  out.partial = !out.terminal && (w.time < end || nodes.length > 0);
  return out;
}

export function hitPath(points: Sample[], p: Vec, screen: (v: Vec) => Vec, until = Infinity) {
  let best: Sample | undefined,
    limit = 100;
  for (let i = 1; i < points.length && points[i - 1].time < until; i++) {
    const a = points[i - 1],
      b = points[i],
      u = screen(a),
      v = screen(b);
    const dx = v.x - u.x,
      dy = v.y - u.y;
    const t = Math.max(0, Math.min(1, ((p.x - u.x) * dx + (p.y - u.y) * dy) / (dx * dx + dy * dy || 1)));
    const d = (p.x - u.x - t * dx) ** 2 + (p.y - u.y - t * dy) ** 2;
    if (d > limit || (best && d >= limit - 1e-6)) continue;
    limit = d;
    best = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), time: a.time + t * (b.time - a.time) };
  }
  return best;
}
