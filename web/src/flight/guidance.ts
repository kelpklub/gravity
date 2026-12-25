import type { Flight } from './model.ts';
import type { Forecast } from './forecast.ts';

const tips = {
  map: 'Press N to place a node or use Inspect → Data → +60 s.',
  editor: 'Edit T+ in seconds. Arm each node with E.',
  coast: 'Use ] to increase warp. Space pauses the clock.',
};
type Topic = keyof typeof tips;
export class Guidance {
  private seen = new Set<Topic>();
  private hinted = false;
  reset() {
    this.hinted = false;
  }
  tooltip(topic: Topic, storage?: Pick<Storage, 'getItem' | 'setItem'>) {
    if (this.seen.has(topic)) return;
    this.seen.add(topic);
    const key = 'orbitsim-tip-' + topic;
    try {
      const store = storage ?? localStorage;
      if (store.getItem(key)) return;
      store.setItem(key, '1');
    } catch {}
    return tips[topic];
  }
  hint(f: Flight, path?: Forecast) {
    if (this.hinted || f.phase !== 'flight' || f.hold || !path || path.partial) return;
    const g = f.objective;
    let text = '';
    if (f.nodes.some((n) => n.status === 'invalid')) text = 'Over budget. Reduce the burn or delete a node.';
    else if (path.rejected) text = 'Move the chute below 5 km and 180 m/s.';
    else if (path.terminal?.outcome === 'burnup') text = 'Reduce retrograde for a shallower entry.';
    else if (
      g.type === 'land' &&
      path.chuteAt &&
      !f.entry.deployed &&
      !f.nodes.some((n) => n.kind === 'chute')
    )
      text = 'Press C to add the first safe chute window.';
    else if (f.nodes.some((n) => n.status === 'planned' && (n.prograde || n.radial))) {
      switch (g.type) {
        case 'reach_orbit':
          if (path.result.pe < g.low) text = 'Raise PE with more prograde at AP.';
          break;
        case 'closest_approach':
          if (path.ca && path.ca.distance > g.high * f.world.bodies[0].radius)
            text = 'CA is wide. Try more retrograde early.';
          break;
        case 'capture':
          if (!Number.isFinite(path.result.ap)) text = 'Still unbound. Brake closer to PE.';
          break;
        case 'rendezvous':
          if (path.afterBurn && path.afterBurn.speed > g.speed)
            text = 'Match velocity at AP. Tune prograde in 0.1 m/s steps.';
          break;
        case 'escape':
          if ((path.c3 ?? 0) < g.c3) text = 'C3 is low. Add prograde near perihelion.';
          break;
        case 'flyby':
          if (path.assist?.reason) text = 'Move your correction outside 60 RJ.';
          else if ((path.assist?.pe ?? 0) > g.high) text = 'Pass too wide. Reduce prograde before entry.';
          break;
      }
    }
    if (text) {
      this.hinted = true;
      return text;
    }
  }
}
