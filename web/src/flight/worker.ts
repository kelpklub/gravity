import { mission } from './missions.ts';
import { PointPool } from './buffers.ts';
import { PredictionQueue } from '../prediction/queue.ts';
import {
  requestAssist,
  createFlight,
  arm,
  deleteNode,
  firstOrbit,
  pending,
  plan,
  ratesFor,
  tick,
} from './model.ts';
import { forecast } from './forecast.ts';
import { matches, type Command, type Reply } from './protocol.ts';

let flight = firstOrbit(),
  beforeId: number | undefined;
const stamp = { requestId: 0, revision: 0, stateVersion: 0 };
const pool = new PointPool();
const send = (reply: Reply) =>
  self.postMessage(reply, reply.type === 'forecast' ? { transfer: [reply.samples.buffer] } : {});
const queue = new PredictionQueue();
let paths = true,
  stateVersion = 0,
  settle = 0;

// Normal coast ticks are compatible with the current prediction. Its stamp
// identifies the origin state. Edits and burns invalidate it synchronously.
function schedule(immediate = false, preview = false) {
  stamp.requestId++;
  stamp.stateVersion = stateVersion;
  const key = { ...stamp },
    incoming = beforeId;
  if (!paths || (flight.phase !== 'flight' && flight.phase !== 'briefing')) {
    queue.cancel();
    return;
  }
  const snapshot = flight.world.time;
  const job = forecast(flight, incoming, preview);
  queue.run(
    () => job,
    (path, duration) => {
      if (!matches(key, stamp)) return;
      const samples = pool.pack(path.points);
      path.points = [];
      send({ ...key, type: 'forecast', path, samples, duration, beforeId: incoming });
      if (snapshot !== flight.world.time && !flight.running && !preview) {
        schedule();
        send({ ...stamp, type: 'state', flight });
      }
    },
    immediate,
  );
}

function advance(seconds: number, sentAt: number) {
  if (!flight.running) return;
  const start = performance.now(),
    time = flight.world.time,
    count = pending(flight).length;
  const burnedId = tick(flight, seconds, { stopAtBurn: true });
  const physics = performance.now() - start;
  const changed = count !== pending(flight).length;
  if (flight.world.time === time && flight.running && !changed) return;
  stateVersion++;
  if (changed || flight.phase !== 'flight') {
    stamp.revision++;
    beforeId = undefined;
    clearTimeout(settle);
    schedule(true);
  } else if (!queue.busy) schedule();
  send({ ...stamp, type: 'state', flight, burnedId, sentAt, physics });
}

self.onmessage = ({ data: cmd }: MessageEvent<Command>) => {
  if (cmd.type === 'recycle') {
    pool.recycle(cmd.buffer);
    return;
  }
  if (cmd.type === 'economy') {
    queue.economy = cmd.enabled;
    return;
  }
  if (cmd.type === 'tick') {
    advance(Math.min(0.25, cmd.elapsed), cmd.sentAt);
    return;
  }
  let added: number | undefined, error: string | undefined;
  try {
    switch (cmd.type) {
      case 'paths':
        paths = cmd.enabled;
        break;
      case 'refine':
        break;
      case 'reset':
        flight = createFlight(mission(cmd.id));
        beforeId = undefined;
        break;
      case 'assist':
        added = requestAssist(flight);
        break;
      case 'start':
        flight.phase = 'flight';
        break;
      case 'pause':
        flight.warpReason = '';
        flight.running = flight.auto = false;
        break;
      case 'play':
        flight.running = true;
        break;
      case 'rate':
        flight.warpReason = '';
        if (ratesFor(flight).includes(cmd.value)) flight.rate = cmd.value;
        flight.auto = false;
        flight.credit = 0;
        break;
      case 'warp':
        if (!pending(flight).length) throw Error('Place a node first');
        flight.auto = flight.running = true;
        flight.credit = 0;
        break;
      case 'plan': {
        const id = plan(flight, cmd.change, cmd.id);
        if (cmd.id === undefined) added = id;
        break;
      }
      case 'arm':
        arm(flight, cmd.id);
        break;
      case 'delete':
        deleteNode(flight, cmd.id);
        break;
      case 'target':
        flight.target = cmd.value;
        break;
      case 'incoming':
        beforeId = cmd.id;
        break;
    }
    stamp.revision++;
    clearTimeout(settle);
    const preview = cmd.type === 'plan' && !!cmd.preview;
    schedule(cmd.type === 'refine' || cmd.type === 'incoming', preview);
    if (preview)
      settle = self.setTimeout(() => {
        schedule(true);
        send({ ...stamp, type: 'state', flight });
      }, 200);
  } catch (e) {
    error = (e as Error).message;
  }
  send({ ...stamp, type: 'state', flight, added, error });
};
schedule();
send({ ...stamp, type: 'state', flight });
