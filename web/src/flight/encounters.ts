import type { Body, World } from '../engine/types.ts';
import { step } from '../engine/physics.ts';
import { speedOf } from './entry.ts';

export function body(
  id: string,
  name: string,
  mass: number,
  radius: number,
  x = 0,
  y = 0,
  vx = 0,
  vy = 0,
): Body {
  return {
    id,
    name,
    mass,
    radius,
    color: '#a8f078',
    pos: { x, y },
    vel: { x: vx, y: vy },
    trail: [],
    gravitationalSource: mass > 0,
  };
}
export function scene(primary: Body, craft: Body, others: Body[], dt = 1): World {
  craft.parent = primary.id;
  return { bodies: [primary, craft, ...others], G: 1, time: 0, dt, softening: 0, collisions: false };
}
// Construct initial conditions only. All forward motion uses the ordinary
// live integrator. The target keeps moving, including during the encounter.
export function rewind(w: World, seconds: number) {
  w.dt = -w.dt;
  while (w.time > -seconds) step(w);
  w.dt = -w.dt;
  w.time = 0;
  return w;
}
export function lunar(capture: boolean) {
  const moon = body('moon', 'Moon', 4902.8, 1737.4);
  const earth = body(
    'earth',
    'Earth',
    398600.44,
    6371,
    -384400,
    0,
    0,
    -Math.sqrt((moon.mass + 398600.44) / 384400),
  );
  const pe = moon.radius * (capture ? 1.55 : 1.275);
  const craft = body('craft', 'Kestrel', 0, 0, pe, 0, 0, Math.sqrt((2 * moon.mass) / pe + 0.8 ** 2));
  const world = rewind(scene(moon, craft, [earth]), capture ? 1200 : 5400);
  if (!capture) {
    // Outbound miss distance is too large without a course correction.
    const r = Math.hypot(craft.pos.x, craft.pos.y);
    craft.vel.x -= (0.16 * craft.pos.y) / r;
    craft.vel.y += (0.16 * craft.pos.x) / r;
  }
  return world;
}
export function relative(ship: Body, ref: Body) {
  const x = ship.pos.x - ref.pos.x,
    y = ship.pos.y - ref.pos.y;
  const km = Math.hypot(x, y),
    speed = speedOf(ship, ref);
  return {
    km,
    speed,
    radii: ref.radius ? km / ref.radius : 0,
    energy: 0.5 * (speed / 1000) ** 2 - ref.mass / (km || 1),
    radial: ((ship.vel.x - ref.vel.x) * x + (ship.vel.y - ref.vel.y) * y) / (km || 1),
  };
}

export const AU = 149597870.7;
export const sun = () => body('sun', 'Sun', 132712440018, 696340);
export function solarDeparture() {
  const star = sun();
  const ship = body('craft', 'Kestrel', 0, 0, AU, 0, 0, Math.sqrt((2 * star.mass) / AU) - 0.65);
  return scene(star, ship, [], 120);
}

export function jovian() {
  const j = body('jupiter', 'Jupiter', 126686534, 71492);
  const star = sun();
  star.pos.x = -5.2 * AU;
  star.vel.y = -Math.sqrt((j.mass + star.mass) / -star.pos.x);
  const pe = 14 * j.radius;
  const ship = body('craft', 'Kestrel', 0, 0, 0, -pe, Math.sqrt(100 + (2 * j.mass) / pe), 0);
  const world = rewind(scene(j, ship, [star], 60), 600000);
  const x = ship.pos.x - j.pos.x,
    y = ship.pos.y - j.pos.y,
    r = Math.hypot(x, y);
  ship.vel.x -= y / r;
  ship.vel.y += x / r;
  return world;
}
