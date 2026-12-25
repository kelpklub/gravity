import type { Body } from '../engine/types.ts';

// Gameplay model. Altitude in km, body-relative speed in m/s. The atmosphere
// moves with its planet; the flight engine has no planetary spin.
export const EARTH_AIR = { height: 120, scaleHeight: 7.8, surfaceDensity: 1.225 };
export const CHUTE = { height: 5, speed: 180 };
export const SAFE_TOUCHDOWN = 10;
export type Entry = {
  deployment?: { height: number; speed: number };
  deployed: boolean;
  shield: number;
  heat: number;
  peak: number;
};
export type Outcome = 'burnup' | 'landed' | 'impact';

export function altitudeOf(ship: Body, ref: Body) {
  return Math.hypot(ship.pos.x - ref.pos.x, ship.pos.y - ref.pos.y) - ref.radius;
}
export function speedOf(ship: Body, ref: Body) {
  return 1000 * Math.hypot(ship.vel.x - ref.vel.x, ship.vel.y - ref.vel.y);
}
export function density(ref: Body, height: number) {
  const air = ref.atmosphere;
  return !air || height >= air.height
    ? 0
    : air.surfaceDensity * Math.exp(-Math.max(height, 0) / air.scaleHeight);
}
export function deployable(ship: Body, ref: Body, entry: Entry) {
  const h = altitudeOf(ship, ref);
  return (
    !entry.deployed && h > 0 && h <= CHUTE.height && density(ref, h) > 0 && speedOf(ship, ref) <= CHUTE.speed
  );
}

// Exact decay for dv/dt = -k |v| v at locally constant density. A half
// step either side of Verlet prevents even a freshly opened canopy reversing v.
export function drag(ship: Body, ref: Body, entry: Entry, rho: number, dt: number) {
  if (!rho) return;
  const k = 0.5 * rho * (entry.deployed ? 0.34 : 0.003);
  const factor = 1 / (1 + k * speedOf(ship, ref) * dt);
  ship.vel.x = ref.vel.x + (ship.vel.x - ref.vel.x) * factor;
  ship.vel.y = ref.vel.y + (ship.vel.y - ref.vel.y) * factor;
}
export function exposure(ship: Body, ref: Body, entry: Entry, dt: number): Outcome | undefined {
  const h = altitudeOf(ship, ref),
    rho = density(ref, h),
    speed = speedOf(ship, ref);
  // Normalised convective heating proxy. The ablator has both a finite
  // reserve and a peak load limit, independent of the parachute.
  const flux = Math.sqrt(rho / EARTH_AIR.surfaceDensity) * (speed / 7800) ** 3;
  entry.heat = flux / 0.04;
  entry.peak = Math.max(entry.peak, entry.heat);
  entry.shield = Math.max(0, entry.shield - (dt * Math.max(0, flux - 0.017)) / 0.75);
  if (flux > 0.04 || (entry.shield <= 0 && flux > 0.022)) return 'burnup';
  if (h <= 0) {
    const scale = ref.radius / (ref.radius + h || 1);
    ship.pos.x = ref.pos.x + (ship.pos.x - ref.pos.x) * scale;
    ship.pos.y = ref.pos.y + (ship.pos.y - ref.pos.y) * scale;
    return speed <= SAFE_TOUCHDOWN ? 'landed' : 'impact';
  }
}

// The surface is non-rotating. Measure east from the positive x axis.
export function longitude(pos: Body['pos'], ref: Body) {
  return ((Math.atan2(pos.y - ref.pos.y, pos.x - ref.pos.x) * 180) / Math.PI + 360) % 360;
}
export function zoneError(angle: number, zone: number) {
  return Math.abs(((angle - zone + 540) % 360) - 180);
}

export function touchdown(speed: number) {
  return speed <= SAFE_TOUCHDOWN ? 'SAFE LANDING' : speed <= 20 ? 'HARD LANDING' : 'CRASH';
}
