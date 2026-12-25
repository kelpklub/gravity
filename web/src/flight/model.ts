import { sampleFlyby } from './flyby.ts';
import { relative } from './encounters.ts';
import {
  zoneError,
  longitude,
  speedOf,
  altitudeOf,
  density,
  drag,
  deployable,
  exposure,
  type Entry,
  type Outcome,
} from './entry.ts';
import { elements, step } from '../engine/physics.ts';
import { holdFor, unit, freshProgress, type MissionDefinition, type Progress } from './campaign.ts';
import { cloneWorld } from '../engine/types.ts';
import type { Vec, World } from '../engine/types.ts';

import { mission } from './missions.ts';
export { BUDGET, GOAL } from './missions.ts';
export const RATES = [1, 2, 10, 100, 1000];
const CRUISE_RATES = [...RATES, 10000, 100000];
export const ratesFor = (f: Flight) => (f.world.dt > 1 ? CRUISE_RATES : RATES);
export type Maneuver = {
  kind: 'burn' | 'chute';
  id: number;
  time: number;
  prograde: number;
  radial: number;
  referenceBodyId: string;
  status: 'planned' | 'armed' | 'executed' | 'missed' | 'invalid';
};
export type Flight = {
  mission: string;
  assists: number;
  objective: MissionDefinition['objective'];
  deadline: number;
  progress: Progress;
  limit: number;
  world: World;
  nodes: Maneuver[];
  nextId: number;
  used: number;
  phase: 'briefing' | 'flight' | 'success' | 'failed' | Outcome;
  entry: Entry;
  hold: number;
  target: string;
  running: boolean;
  auto: boolean;
  warpReason: string;
  rate: number;
  credit: number;
};

export const firstOrbit = () => createFlight(mission('01'));

export function createFlight(def: MissionDefinition): Flight {
  const target = 'target' in def.objective ? def.objective.target : '';
  return {
    mission: def.id,
    assists: 0,
    objective: { ...def.objective },
    deadline: def.deadline,
    limit: def.budget,
    progress: freshProgress(),
    world: cloneWorld(def.world),
    nodes: [],
    nextId: 1,
    used: 0,
    hold: 0,
    phase: 'briefing',
    entry: { deployed: false, heat: 0, peak: 0, shield: 1 },
    target,
    running: false,
    auto: false,
    warpReason: '',
    rate: def.world.dt > 1 ? 1000 : 1,
    credit: 0,
  };
}

export const craftOf = (w: World) => w.bodies.find((b) => b.id === 'craft')!;
export function primary(w: World) {
  const parent = craftOf(w).parent;
  return w.bodies.find((b) => b.id === parent)!;
}
export function orbit(w: World) {
  const ref = primary(w),
    el = elements(craftOf(w), ref, w.G);
  return {
    ap: el.apoapsis - ref.radius,
    pe: el.periapsis - ref.radius,
    e: el.eccentricity,
    period: el.period,
  };
}
export const pending = (f: Flight) => f.nodes.filter((n) => n.status !== 'executed' && n.status !== 'missed');
export const cost = (n: Maneuver) => Math.hypot(n.prograde, n.radial);
export function budget(f: Flight) {
  const planned = pending(f).reduce((sum, n) => sum + cost(n), 0);
  const available = f.limit - f.used;
  return { available, planned, after: available - planned, used: f.used };
}

type Change = Partial<Pick<Maneuver, 'kind' | 'time' | 'radial' | 'prograde'>>;
export function plan(f: Flight, change: Change, id?: number) {
  const nodes = pending(f),
    existing = nodes.find((n) => n.id === id);
  if (id !== undefined && !existing) throw Error('Node unavailable');
  if (!existing && nodes.length >= 3) throw Error('Three nodes maximum');
  const node: Maneuver = {
    kind: 'burn',
    id: f.nextId,
    time: NaN,
    prograde: 0,
    radial: 0,
    referenceBodyId: primary(f.world).id,
    ...existing,
    ...change,
    status: 'planned',
  };
  if (existing && existing.kind !== node.kind) throw Error('Node type is fixed');
  if (node.kind === 'chute') {
    if (f.entry.deployed || nodes.some((n) => n.kind === 'chute' && n.id !== id))
      throw Error('One parachute available');
    if (node.prograde || node.radial) throw Error('Parachute has no impulse');
  }
  if (![node.time, node.prograde, node.radial, cost(node)].every(Number.isFinite))
    throw Error('Enter finite values');
  if (change.time !== undefined || !existing) {
    if (node.time < f.world.time + 2) throw Error('Place at least 2 s ahead');
    if (nodes.some((n) => n.id !== id && Math.abs(n.time - node.time) < 1))
      throw Error('Separate nodes by 1 s');
  }
  if (existing) Object.assign(existing, node);
  else {
    f.nodes.push(node);
    f.nextId++;
  }
  f.nodes.sort((a, b) => a.time - b.time);
  validateBudget(f);
  return node.id;
}

function validateBudget(f: Flight) {
  const over = budget(f).after < 0;
  for (const n of pending(f)) {
    if (over) n.status = 'invalid';
    else if (n.status === 'invalid') n.status = 'planned';
  }
}

export function deleteNode(f: Flight, id: number) {
  const node = pending(f).find((n) => n.id === id);
  if (!node) return;
  f.nodes.splice(f.nodes.indexOf(node), 1);
  validateBudget(f);
  if (!pending(f).length && f.auto) {
    f.auto = false;
    f.rate = 1;
  }
}

export function arm(f: Flight, id: number) {
  const n = pending(f).find((n) => n.id === id);
  if (!n || n.time < f.world.time) throw Error('Node unavailable');
  if (budget(f).after < 0) throw Error('Over budget');
  n.status = n.status === 'armed' ? 'planned' : 'armed';
}

export function basis(w: World, id: string) {
  const ship = craftOf(w),
    ref = w.bodies.find((b) => b.id === id)!;
  const x = ship.pos.x - ref.pos.x,
    y = ship.pos.y - ref.pos.y,
    r = Math.hypot(x, y);
  const vx = ship.vel.x - ref.vel.x,
    vy = ship.vel.y - ref.vel.y;
  const sign = x * vy - y * vx < 0 ? -1 : 1;
  return {
    radial: { x: x / r, y: y / r },
    prograde: { x: (-sign * y) / r, y: (sign * x) / r },
    speed: 1000 * Math.hypot(vx, vy),
  };
}
export type Mark = ReturnType<typeof basis> & { kind?: Maneuver['kind']; pos: Vec; id: number; time: number };

export function impulse(w: World, n: Maneuver): Mark {
  const ship = craftOf(w),
    axes = basis(w, n.referenceBodyId);
  for (const k of ['x', 'y'] as const)
    ship.vel[k] += (n.prograde * axes.prograde[k] + n.radial * axes.radial[k]) / 1000;
  return { ...axes, pos: { ...ship.pos }, id: n.id, time: w.time };
}

export function warpRate(seconds: number) {
  return seconds > 86400 ? 1000 : seconds > 3600 ? 100 : seconds > 600 ? 10 : seconds >= 30 ? 2 : 1;
}
export function applyNode(f: Flight, n: Maneuver): Mark | undefined {
  const w = f.world;
  if (n.kind === 'burn') {
    const mark = impulse(w, n);
    if (f.objective.type === 'flyby') sampleFlyby(f);
    return mark;
  }
  const ship = craftOf(w);
  if (!deployable(ship, primary(w), f.entry)) return;
  f.entry.deployment = { height: altitudeOf(ship, primary(w)), speed: speedOf(ship, primary(w)) };
  f.entry.deployed = true;
  return { ...basis(w, n.referenceBodyId), kind: 'chute', pos: { ...ship.pos }, id: n.id, time: w.time };
}

export function flightStep(w: World) {
  const ref = primary(w);
  if (ref.atmosphere && altitudeOf(craftOf(w), ref) < ref.atmosphere.height + 15) return Math.min(0.2, w.dt);
  return w.dt;
}

// Shared live/prediction step. Above the atmospheric boundary the original
// Verlet operation order and timestep are unchanged.
export function coast(f: Flight, dt: number): Outcome | undefined {
  const w = f.world,
    ship = craftOf(w),
    ref = primary(w),
    base = w.dt;
  if (f.objective.type === 'flyby' && f.progress.previousRange === undefined) sampleFlyby(f);
  const rho = density(ref, altitudeOf(ship, ref));
  // A high-speed impulse in dense air must not evade the heat limit by
  // losing most of its velocity during the first half drag step.
  if (rho && exposure(ship, ref, f.entry, 0) === 'burnup') return 'burnup';
  drag(ship, ref, f.entry, rho, dt / 2);
  w.dt = dt;
  step(w);
  w.dt = base;
  if (f.objective.type === 'flyby') sampleFlyby(f);
  const h = altitudeOf(ship, ref);
  if (!ref.atmosphere && h <= 0) return 'impact';
  if (!rho && h >= (ref.atmosphere?.height ?? 0) && h > 0) {
    f.entry.heat = 0;
    return;
  }
  drag(ship, ref, f.entry, density(ref, h), dt / 2);
  return exposure(ship, ref, f.entry, dt);
}

export function nextBoundary(now: number, event: number) {
  return event - now > 10 ? event - 10 : event;
}

export function tick(f: Flight, elapsed: number, { stopAtBurn = false } = {}) {
  const w = f.world;
  if (f.phase !== 'flight' || !f.running) return;
  f.credit += elapsed;
  const nodes = pending(f);
  for (;;) {
    const next = nodes[0],
      left = next ? next.time - w.time : Infinity;
    if (left < 0) {
      next.status = 'missed';
      nodes.shift();
      continue;
    }
    const stepSize = flightStep(w);
    if (left <= 10) {
      f.warpReason = next.kind === 'chute' ? 'Chute countdown' : 'Burn countdown';
      f.rate = 1;
    } else {
      if (f.auto) {
        f.rate =
          w.dt > 1 ? Math.min(100000, Math.max(100, 10 ** Math.floor(Math.log10(left)))) : warpRate(left);
        f.warpReason = 'Approaching node';
      } else if (f.warpReason !== 'Atmosphere') f.warpReason = '';
      if (stepSize < w.dt && f.rate > 100) {
        f.rate = 100;
        f.warpReason = 'Atmosphere';
      }
    }
    if (left === 0) {
      f.auto = false;
      if (next.status !== 'armed' || cost(next) > f.limit - f.used) {
        f.running = false;
        f.credit = 0;
        return;
      }
      if (!applyNode(f, next)) {
        next.status = 'missed';
        f.running = false;
        f.credit = 0;
        return;
      }
      f.warpReason = '';
      f.used += cost(next);
      next.status = 'executed';
      // The worker publishes the exact post-impulse state before spending
      // any remaining wall-time credit on the next leg.
      if (stopAtBurn) return next.id;
      nodes.shift();
      continue;
    }
    // Spend wall time at the current rate. Split at countdown entry as well
    // as at the impulse, even when a single frame spans many simulation steps.
    const dt = Math.min(stepSize, f.deadline - w.time, nextBoundary(w.time, next?.time ?? Infinity) - w.time);
    if (f.credit + 1e-12 < dt / f.rate) return;
    f.credit = Math.max(0, f.credit - dt / f.rate);
    // A step crossing the outward radius or entering the rendezvous
    // envelope cannot count as a full interval on station.
    const g = f.objective;
    let onStation = true;
    if (g.type === 'escape') {
      const nav = relative(craftOf(w), primary(w));
      onStation = nav.radial > 0 && nav.km >= g.home * g.multiple && 2 * nav.energy >= g.c3;
    } else if (g.type === 'rendezvous') {
      const nav = relative(
        craftOf(w),
        w.bodies.find((b) => b.id === g.target)!,
      );
      onStation = nav.km <= g.km && nav.speed <= g.speed;
    }
    const outcome = coast(f, dt);
    evaluate(f, onStation ? dt : 0, outcome);
    if (f.phase !== 'flight') {
      f.running = false;
      f.auto = false;
      return;
    }
  }
}

export function evaluate(f: Flight, dt: number, outcome?: Outcome) {
  const goal = f.objective,
    p = f.progress;
  if (goal.type === 'land' && outcome === 'landed') {
    const ship = craftOf(f.world),
      ref = primary(f.world);
    const error = zoneError(longitude(ship.pos, ref), goal.zone);
    p.optional = error <= goal.tolerance;
    p.precision = unit(1 - error / 90);
    f.phase = speedOf(ship, ref) <= goal.speed ? 'success' : 'impact';
  } else if (outcome) f.phase = outcome;
  else if (goal.type === 'closest_approach' || goal.type === 'capture') {
    const ship = craftOf(f.world),
      target = f.world.bodies.find((b) => b.id === goal.target)!;
    const nav = relative(ship, target);
    if (goal.type === 'closest_approach') {
      if (p.closest === undefined || nav.radii < p.closest) {
        p.closest = nav.radii;
        p.speed = nav.speed;
      }
      if (nav.radial >= 0) {
        const error = Math.abs((p.closest - goal.low) / (goal.high - goal.low) - 0.5) * 2;
        p.precision = unit(1 - error);
        p.optional = error <= 0.25;
        if (p.closest < goal.low || p.closest > goal.high)
          p.reason = 'Closest approach fell outside the lunar corridor.';
        else if (p.speed! > goal.speed) p.reason = 'Relative speed at closest approach exceeded the limit.';
        f.phase = p.reason ? 'failed' : 'success';
      }
    } else {
      const el = elements(ship, target, f.world.G);
      const valid =
        nav.energy < 0 &&
        el.periapsis >= goal.low * target.radius &&
        el.apoapsis <= goal.high * target.radius &&
        el.eccentricity <= goal.eccentricity;
      if (valid && !p.hold) p.requiredHold = Math.max(goal.hold, Math.ceil(el.period));
      if (!valid) p.requiredHold = undefined;
      if (holdFor(p, valid, p.requiredHold ?? goal.hold, dt)) {
        f.phase = 'success';
        p.precision = unit(1 - el.eccentricity / goal.eccentricity);
        p.optional = el.eccentricity <= 0.05;
      }
    }
  } else if (goal.type === 'rendezvous') {
    const target = f.world.bodies.find((b) => b.id === goal.target)!;
    const nav = relative(craftOf(f.world), target);
    if (holdFor(p, nav.km <= goal.km && nav.speed <= goal.speed, goal.hold, dt)) {
      // Soft capture latches the pair at the measured separation without a free impulse.
      p.captured = goal.target;
      p.precision = unit(1 - 0.5 * (nav.km / goal.km + nav.speed / goal.speed));
      p.optional = nav.km <= 0.5;
      f.phase = 'success';
    }
  } else if (goal.type === 'escape') {
    const nav = relative(craftOf(f.world), primary(f.world));
    const c3 = 2 * nav.energy;
    if (holdFor(p, c3 >= goal.c3 && nav.radial > 0 && nav.km >= goal.multiple * goal.home, goal.hold, dt)) {
      p.precision = unit(1 - (c3 - goal.c3) / 40);
      p.optional = c3 <= 2 * goal.c3;
      f.phase = 'success';
    }
  } else if (goal.type === 'flyby' && p.outbound !== undefined) {
    const pe = p.closest!;
    if (pe < goal.low || pe > goal.high) p.reason = 'Perijove fell outside the required corridor.';
    else if (p.gain !== undefined && p.gain <= goal.gain) p.reason = 'No net heliocentric energy gain.';
    p.precision = unit(1 - Math.abs((2 * (pe - goal.low)) / (goal.high - goal.low) - 1));
    p.optional = (p.gain ?? 0) >= 150;
    f.phase = p.reason ? 'failed' : 'success';
  } else if (goal.type === 'reach_orbit') {
    const { ap, pe, e } = orbit(f.world);
    if (holdFor(p, pe >= goal.low && ap <= goal.high && e < goal.eccentricity, goal.hold, dt)) {
      f.phase = 'success';
      p.precision = unit(1 - e / goal.eccentricity);
      p.optional = f.nodes.filter((n) => n.status === 'executed').length === 1;
    }
  }
  f.hold = p.hold;
  if (f.phase === 'flight' && f.world.time >= f.deadline) {
    p.reason = 'Time limit reached before the objective was complete.';
    f.phase = 'failed';
  }
}

export function requestAssist(f: Flight) {
  if (f.phase !== 'flight' || f.assists >= 3) throw Error('No more assists');
  const reference = mission(f.mission).reference;
  if (f.world.time + 2 > reference.time || f.used) throw Error('Retry to use the opening burn');
  let added: number | undefined;
  if (f.assists === 2) {
    if (pending(f).length) throw Error('Clear the plan before loading a burn');
    added = plan(f, reference);
  }
  f.assists++;
  f.running = f.auto = false;
  return added;
}
