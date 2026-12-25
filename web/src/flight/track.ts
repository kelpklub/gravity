import type { Vec } from '../engine/types.ts';
import { recordPosition, TrailBuffer } from '../trails.ts';
import type { Forecast, Sample } from './forecast.ts';
import { craftOf } from './model.ts';
import type { Reply } from './protocol.ts';

export type FlightTrack = {
  trail: Vec[] | TrailBuffer;
  path?: Forecast;
  incoming?: Forecast;
  ghost?: Sample;
};

export function syncTrack(track: FlightTrack, { flight, burnedId }: Extract<Reply, { type: 'state' }>) {
  const reset = flight.phase === 'briefing';
  if (reset) {
    if (track.trail instanceof TrailBuffer) track.trail.clear();
    else track.trail.length = 0;
  }
  if (reset || burnedId !== undefined) {
    // Neither the normal prediction nor a cached time-drag preview belongs
    // to the new leg. Leave the map clear until its matching forecast arrives.
    track.path = track.incoming = track.ghost = undefined;
  }
  // Only live positions enter the trail. A burn at an unarmed hold can
  // repeat the last position, which recordPosition already deduplicates.
  recordPosition(track.trail, craftOf(flight.world).pos, burnedId !== undefined);
}
