import { AU, jovian, solarDeparture, lunar, rewind } from './encounters.ts';
import type { MissionDefinition } from './campaign.ts';
import { EARTH_AIR, SAFE_TOUCHDOWN } from './entry.ts';
import { step } from '../engine/physics.ts';
import type { Body, World } from '../engine/types.ts';
export const BUDGET = 850;
export const GOAL = { low: 3450, high: 3550, eccentricity: 0.01, hold: 60 };
// Units are km and seconds. With G = 1 the source mass stores mu in km³/s².
function satellite(id: string, name: string, r: number, v: number, angle: number): Body {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    return {
      id,
      name,
      parent: 'earth',
      mass: 0,
      gravitationalSource: false,
      radius: 0,
      color: '#d0ffad',
      pos: { x: r * c, y: r * s },
      vel: { x: -v * s, y: v * c },
      trail: [],
    };
}
function initialOrbit(): World {
  const mu = 398600.44,
    radius = 6371,
    ap = radius + 3500,
    pe = radius + 600;
  const speed = Math.sqrt(mu * (2 / ap - 2 / (ap + pe)));
  const earth: Body = {
    id: 'earth',
    name: 'Earth',
    atmosphere: { ...EARTH_AIR },
    mass: mu,
    radius,
    color: '#548b4c',
    pos: { x: 0, y: 0 },
    vel: { x: 0, y: 0 },
    trail: [],
  };
  const craft = satellite('craft', 'Kestrel', ap, speed, 2.68);
  const world: World = {
    bodies: [earth, craft],
    G: 1,
    dt: -1,
    time: 0,
    softening: 0,
    collisions: false,
  };
  // Begin three minutes before apoapsis, with space to pick the burn on the plot.
  for (let i = 0; i < 180; i++) step(world);
  world.dt = 1;
  world.time = 0;
  return world;
}

function reentry() {
  const world = initialOrbit();
  const [earth, craft] = world.bodies;
  const radius = 1.15 * earth.radius;
  craft.pos = { x: radius, y: 0 };
  craft.vel = { x: 0, y: Math.sqrt(earth.mass / radius) };
  return world;
}

function rendezvous() {
  const w = initialOrbit();
  const [earth, ship] = w.bodies;
  const relay = satellite('beacon', 'Relay', 9500, Math.sqrt(earth.mass / 9500), 0.55);
  w.bodies.push(relay);
  const ap = 9500,
    pe = 8400;
  ship.pos = { x: ap, y: 0 };
  ship.vel = { x: 0, y: Math.sqrt(earth.mass * (2 / ap - 2 / (ap + pe))) };
  relay.pos = { x: ap, y: 0.25 };
  relay.vel = { x: 0, y: Math.sqrt(earth.mass / ap) };
  return rewind(w, 900);
}
export const missions: MissionDefinition[] = [
  {
    id: '01',
    reference: { time: 180, prograde: 575 },
    name: 'First Orbit',
    difficulty: 'Basic',
    world: initialOrbit(),
    budget: BUDGET,
    objective: { type: 'reach_orbit', ...GOAL },
    par: { seconds: 245, dv: 580 },
    deadline: 21600,
    brief:
      'Circularise Kestrel’s 600 × 3500 km orbit around Earth. Keep both apsides inside the band. For a bonus, use a single burn.',
    hud: 'Ap & Pe 3450–3550 km · e < .01',
    lesson:
      'Press N and pick AP on the orbit. Add prograde to raise PE. Arm with E and warp with W. Use ] to speed up the hold.',
  },
  {
    id: '02',
    reference: { time: 60, prograde: -160 },
    name: 'Lunar Intercept',
    difficulty: 'Intermediate',
    requires: '01',
    world: lunar(false),
    budget: 300,
    objective: { type: 'closest_approach', target: 'moon', low: 1.05, high: 1.5, speed: 2400 },
    par: { seconds: 5500, dv: 165 },
    deadline: 12000,
    view: { radius: 9000, x: 0, y: 0 },
    brief:
      'Correct an incoming lunar pass. Cross closest approach inside the corridor at low relative speed. One lunar radius is 1737.4 km.',
    hud: 'CA 1.05–1.50 Rm · ≤ 2400 m/s',
    lesson:
      'Place an early retrograde burn. Watch the CA range and relative speed in Data. Aim for the middle of the band for a bonus.',
  },
  {
    id: '03',
    reference: { time: 1200, prograde: -724 },
    name: 'Lunar Capture',
    difficulty: 'Advanced',
    requires: '02',
    world: lunar(true),
    budget: 1000,
    objective: { type: 'capture', target: 'moon', low: 1.15, high: 3, eccentricity: 0.35, hold: 12600 },
    par: { seconds: 14000, dv: 750 },
    deadline: 40000,
    view: { radius: 5000, x: 0, y: 0 },
    brief:
      'Brake into a bound lunar orbit. Keep both apsides in the corridor for at least one orbit. Earn a bonus below 0.05 eccentricity.',
    hud: 'Pe ≥ 1.15 Rm · Ap ≤ 3 Rm · e ≤ .35',
    lesson:
      'Burn retrograde at lunar PE. Negative energy binds the orbit. Keep braking until the forecast becomes nearly circular.',
  },
  {
    id: '04',
    reference: { time: 900, prograde: 202.2 },
    name: 'Rendezvous',
    difficulty: 'Advanced',
    requires: '03',
    world: rendezvous(),
    budget: 310,
    objective: { type: 'rendezvous', target: 'beacon', km: 2, speed: 2, hold: 60 },
    par: { seconds: 1000, dv: 205 },
    deadline: 11000,
    brief:
      'Soft capture Relay. Stay close and match its velocity for a full minute. Finish within 500 m for the bonus.',
    hud: 'Relay',
    lesson:
      'At AP, burn prograde to match Relay’s circular speed. Check the relative speed after the burn in Data. A close pass alone is too fast.',
  },
  {
    id: '05',
    reference: { time: 600, prograde: 725 },
    name: 'System Escape',
    difficulty: 'Expert',
    requires: '04',
    world: solarDeparture(),
    budget: 950,
    objective: { type: 'escape', home: AU, multiple: 1.2, c3: 4, hold: 3600 },
    par: { seconds: 3600000, dv: 725 },
    deadline: 6000000,
    view: { radius: AU * 1.35, x: 0, y: 0 },
    brief:
      'Leave the Sun on an outbound trajectory. Cross 1.2 home orbital radii and sustain positive escape energy. Aim for C3 between 4 and 8 for a bonus.',
    hud: 'C3 ≥ 4 · Outward · ≥ 1.2 AU',
    lesson:
      'Burn prograde near perihelion. Check predicted C3 in Data. After the burn, choose 100000x to coast to the outer ring.',
  },
  {
    id: '06',
    reference: { time: 600, prograde: -1000 },
    name: 'Jovian Assist',
    difficulty: 'Expert',
    requires: '05',
    world: jovian(),
    budget: 1500,
    objective: { type: 'flyby', target: 'jupiter', star: 'sun', low: 8, high: 20, boundary: 60, gain: 0 },
    par: { seconds: 920000, dv: 1010 },
    deadline: 1300000,
    view: { radius: 8100000, x: 0, y: 0 },
    brief:
      'Use Jupiter’s motion to gain heliocentric energy. Coast from 60 Jupiter radii inbound to 60 outbound. Gain 150 km²/s² for the bonus.',
    hud: 'Pe 8–20 RJ · Gain energy · Coast inside 60 RJ',
    lesson:
      'Reduce prograde early to move the pass closer. Target 14 RJ and check the energy change in Data. A burn inside the boundary invalidates the assist.',
  },
  {
    id: '07',
    reference: { time: 120, prograde: -275 },
    name: 'Reentry',
    difficulty: 'Intermediate',
    requires: '01',
    world: reentry(),
    budget: 450,
    objective: { type: 'land', speed: SAFE_TOUCHDOWN, zone: 150, tolerance: 6 },
    par: { seconds: 3250, dv: 275 },
    deadline: 12500,
    brief:
      'Bring Kestrel home from a circular orbit at 1.15 Earth radii. Land inside the marked recovery arc for a bonus.',
    hud: 'Touchdown ≤ 10 m/s · Zone 150° ±6°',
    lesson:
      'Use negative prograde to lower PE into the atmosphere. When the forecast shows a chute window, press C. Arm each node with E.',
  },
];
export function mission(id: string) {
  const def = missions.find((m) => m.id === id);
  if (!def) throw Error('Unknown mission');
  return def;
}
