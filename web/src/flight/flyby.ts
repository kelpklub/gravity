import type { Flight } from './model.ts';
import { relative } from './encounters.ts';

// Interpolate the specific heliocentric energy at exactly the same
// planetocentric radius on both legs. A burn starts a fresh segment.
export function sampleFlyby(f: Flight) {
  const g = f.objective,
    p = f.progress;
  if (g.type !== 'flyby' || p.gain !== undefined) return;
  const ship = f.world.bodies.find((b) => b.id === 'craft')!;
  const j = f.world.bodies.find((b) => b.id === g.target)!;
  const sun = f.world.bodies.find((b) => b.id === g.star)!;
  const r = relative(ship, j).radii,
    energy = relative(ship, sun).energy;
  const prev = p.previousRange,
    before = p.previousEnergy;
  if (prev !== undefined && before !== undefined && r < g.boundary !== prev < g.boundary) {
    const crossing = before + ((energy - before) * (g.boundary - prev)) / (r - prev);
    if (r < g.boundary) {
      p.inbound = crossing;
      p.entryCost = f.used;
    } else if (p.inbound !== undefined) {
      p.outbound = crossing;
      if (p.entryCost === f.used) p.gain = crossing - p.inbound;
      else p.reason = 'Powered pass. Coast between the two boundary crossings.';
    }
  }
  if (r < g.boundary) p.closest = Math.min(r, p.closest ?? Infinity);
  p.previousRange = r;
  p.previousEnergy = energy;
}
