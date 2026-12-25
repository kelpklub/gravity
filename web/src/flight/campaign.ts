import type { World } from '../engine/types.ts';

// Distances are centre-to-centre in body radii unless explicitly in km.
// Speeds are m/s, energies km²/s², times simulation seconds.
export type Objective =
  | { type: 'reach_orbit'; low: number; high: number; eccentricity: number; hold: number }
  | { type: 'closest_approach'; target: string; low: number; high: number; speed: number }
  | { type: 'capture'; target: string; low: number; high: number; eccentricity: number; hold: number }
  | { type: 'rendezvous'; target: string; km: number; speed: number; hold: number }
  | { type: 'land'; speed: number; zone: number; tolerance: number }
  | { type: 'escape'; home: number; multiple: number; c3: number; hold: number }
  | {
      type: 'flyby';
      star: string;
      target: string;
      low: number;
      high: number;
      boundary: number;
      gain: number;
    };

export type MissionDefinition = {
  id: string;
  name: string;
  difficulty: string;
  requires?: string;
  brief: string;
  lesson: string;
  hud: string;
  objective: Objective;
  world: World;
  budget: number;
  reference: { time: number; prograde: number; radial?: number };
  par: { seconds: number; dv: number };
  deadline: number;
  view?: { radius: number; x: number; y: number };
};

export type MissionState = 'LOCKED' | 'AVAILABLE' | 'BRIEFING' | 'ACTIVE' | 'SUCCESS' | 'FAILED' | 'ABORTED';
type Change = { id: string; from: MissionState; to: MissionState; attempt: number };
export class EventBus<T> {
  private listeners = new Set<(event: T) => void>();
  subscribe(fn: (event: T) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  publish(event: T) {
    for (const fn of this.listeners) fn(event);
  }
}

// Own the lifecycle outside the physics worker. Only completed objectives
// open a branch. Replaying or aborting never revokes an earlier completion.
export class Campaign {
  readonly events = new EventBus<Change>();
  private completed: Set<string>;
  private current?: string;
  private phase: MissionState = 'AVAILABLE';
  attempt = 0;
  readonly definitions: MissionDefinition[];
  constructor(definitions: MissionDefinition[], completed: Iterable<string> = []) {
    this.definitions = definitions;
    this.completed = new Set(completed);
  }
  state(id: string): MissionState {
    const mission = this.definitions.find((m) => m.id === id);
    if (!mission) throw Error('Unknown mission');
    if (id === this.current) return this.phase;
    return mission.requires && !this.completed.has(mission.requires) ? 'LOCKED' : 'AVAILABLE';
  }
  private transition(id: string, to: MissionState) {
    const from = this.state(id);
    this.current = id;
    this.phase = to;
    if (to === 'SUCCESS') this.completed.add(id);
    if (to === 'BRIEFING') this.attempt++;
    this.events.publish({ id, from, to, attempt: this.attempt });
  }
  select(id: string) {
    if (this.phase === 'ACTIVE' || this.state(id) === 'LOCKED') throw Error('Mission unavailable');
    this.transition(id, 'BRIEFING');
  }
  start() {
    if (!this.current || this.phase !== 'BRIEFING') throw Error('Briefing required');
    this.transition(this.current, 'ACTIVE');
  }
  finish(to: 'SUCCESS' | 'FAILED' | 'ABORTED') {
    if (!this.current || this.phase !== 'ACTIVE') throw Error('No active mission');
    this.transition(this.current, to);
  }
  retry() {
    if (!this.current) throw Error('Select a mission');
    if (this.phase === 'ACTIVE') this.finish('ABORTED');
    this.select(this.current);
  }
}

export type Progress = {
  hold: number;
  precision: number;
  optional: boolean;
  reason?: string;
  requiredHold?: number;
  captured?: string;
  closest?: number;
  speed?: number;
  inbound?: number;
  gain?: number;
  outbound?: number;
  previousRange?: number;
  previousEnergy?: number;
  entryCost?: number;
};
export const freshProgress = (): Progress => ({ hold: 0, precision: 0, optional: false });
export const unit = (n: number) => Math.max(0, Math.min(1, n));
export function holdFor(progress: Progress, valid: boolean, seconds: number, dt: number) {
  progress.hold = valid ? progress.hold + dt : 0;
  return progress.hold >= seconds;
}
