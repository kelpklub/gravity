import test from 'node:test';
import assert from 'node:assert/strict';
import { AdaptiveQuality } from '../web/src/adaptive.ts';
import { TrailBuffer, TRAIL_LIMIT } from '../web/src/trails.ts';
import { pinEvents, stroke } from '../web/src/paths.ts';
import { presets } from '../web/src/presets/index.ts';
import { step } from '../web/src/engine/physics.ts';
import { forecast, MAX_POINTS } from '../web/src/flight/forecast.ts';
import { firstOrbit, plan, tick } from '../web/src/flight/model.ts';
import { PointPool, unpack } from '../web/src/flight/buffers.ts';
import { predictionSteps } from '../web/src/prediction/predict.ts';
import { PredictionQueue } from '../web/src/prediction/queue.ts';

const view = { x: 300, y: 300, scale: 1, flip: 1, width: 600, height: 600 };
function draw(points, projection = view) {
  const vertices = [];
  const save = (x, y) => vertices.push({ x, y });
  const ctx = { moveTo: save, lineTo: save, beginPath() {}, stroke() {} };
  stroke(ctx, points, projection, 'green');
  return vertices;
}
function finish(job) {
  let r;
  do r = job.next();
  while (!r.done);
  return r.value;
}

test('dense orbit drops over 70% of submitted points, retains pins and refreshes zoom and culling', () => {
  const ring = new TrailBuffer();
  const at = (i) => ({ x: 200 * Math.cos(i * 0.0015), y: 200 * Math.sin(i * 0.0015) });
  for (let i = 0; i < TRAIL_LIMIT; i++) ring.pushPoint(at(i), i === 2321);
  const before = draw(ring);
  assert.ok(before.length < TRAIL_LIMIT * 0.3);
  assert.ok(before.some((p) => p.x === 300 + at(2321).x && p.y === 300 + at(2321).y));
  assert.equal(draw(ring, { ...view, x: 1600 }).length, 0);
  assert.ok(
    draw(ring, { ...view, x: 3000, y: 3000, width: 6000, height: 6000, scale: 12 }).length > before.length,
  );
  ring.pushPoint(at(TRAIL_LIMIT));
  assert.ok(ring.length <= TRAIL_LIMIT);
  assert.deepEqual(draw(ring).at(-1), { x: 300 + at(TRAIL_LIMIT).x, y: 300 + at(TRAIL_LIMIT).y });
  ring.clear();
  ring.pushPoint({ x: 5, y: 9 });
  assert.deepEqual(draw(ring), [{ x: 305, y: 309 }]);
});

test('events and sharp reversals survive straight-line decimation', () => {
  const line = Array.from({ length: 100 }, (_, i) => ({ x: i, y: 0 }));
  line[51].x = 49;
  pinEvents(line, [line[31]]);
  const points = draw(line);
  for (const index of [0, 31, 50, 51, 99]) assert.ok(points.some((v) => v.x === 300 + line[index].x));
});

test('15 minutes of classic LAB steps at 60 Hz, 8x stay bounded and match original numerical results', () => {
  const world = presets['Classic Sun–Earth–Moon']();
  const tracks = world.bodies.map(() => new TrailBuffer());
  for (let i = 0; i < 432000; i++) {
    step(world);
    for (let j = 0; j < tracks.length; j++) tracks[j].pushPoint(world.bodies[j].pos);
  }
  for (const [i, track] of tracks.entries()) {
    assert.ok(track.length <= TRAIL_LIMIT);
    assert.equal(track.points.length, TRAIL_LIMIT * 2);
    assert.equal(track.x(track.length - 1), world.bodies[i].pos.x);
    assert.equal(track.y(track.length - 1), world.bodies[i].pos.y);
  }
  assert.deepEqual(
    world.bodies.map((b) => [b.pos.x, b.vel.y]),
    [
      [0.01168418139986441, 0.000006791530040971022],
      [36152.78514367918, 21.00396777542036],
      [36201.505553693096, 22.1172990847807],
    ],
  );
});

test('preview freezes the request origin, truncates, and yields to live simulation', () => {
  const f = firstOrbit();
  f.phase = 'flight';
  f.running = true;
  plan(f, { time: 100, prograde: 100 });
  const preview = forecast(f, undefined, true);
  const full = forecast(f);
  tick(f, 5);
  const a = finish(preview),
    b = finish(full);
  assert.ok(a.points.length >= 128 && a.points.length <= 256);
  assert.equal(a.points[0].time, 0);
  assert.equal(f.world.time, 5);
  assert.ok(a.partial && !b.partial);
  assert.equal(b.marks.length, 1);
  assert.deepEqual(a.marks, b.marks);
  const w = presets['Classic Sun–Earth–Moon']();
  const lab = finish(predictionSteps(w, w.dt * 5000, 32, 'earth', true));
  assert.ok(lab.partial && lab.steps === 2048 && lab.paths.get('earth').length <= 256);
});

test('new request discards an unfinished slice and a waiting replacement', async () => {
  const queue = new PredictionQueue(),
    completions = [];
  let notify;
  const started = new Promise((resolve) => {
    notify = resolve;
  });
  function* slow() {
    notify();
    yield;
    return 'stale';
  }
  function* fast() {
    return 'latest';
  }
  queue.run(slow, (v) => completions.push(v));
  await started;
  queue.run(slow, (v) => completions.push(v));
  await new Promise((resolve) =>
    queue.run(
      fast,
      (v) => {
        completions.push(v);
        resolve();
      },
      true,
    ),
  );
  assert.deepEqual(completions, ['latest']);
  assert.equal(queue.busy, false);
});

test('transferable prediction blocks round trip, detach, and reuse the returned storage', () => {
  const pool = new PointPool();
  const original = Array.from({ length: MAX_POINTS }, (_, i) => ({ x: i, y: -i, time: i + 0.375 }));
  const floats = pool.pack(original);
  const sent = structuredClone(floats, { transfer: [floats.buffer] });
  assert.equal(floats.byteLength, 0);
  assert.deepEqual(unpack(sent, []), original);
  pool.recycle(sent.buffer);
  const smaller = pool.pack(original.slice(0, 5));
  assert.equal(smaller.buffer, sent.buffer);
  assert.equal(smaller.length, 15);
});

test('quality controller requires sustained pressure, ignores sleep and recovers gradually', () => {
  const controller = new AdaptiveQuality();
  function frames(n, ms) {
    for (let i = 0; i < n; i++) controller.observe(ms);
  }
  frames(300, 1000);
  frames(119, 31);
  assert.equal(controller.stage, 0);
  frames(121, 31);
  assert.equal(controller.stage, 1);
  frames(2400, 30);
  assert.equal(controller.stage, 7);
  frames(599, 16);
  assert.equal(controller.stage, 7);
  frames(1, 16);
  assert.equal(controller.stage, 6);
  frames(4200, 16);
  assert.equal(controller.stage, 0);
});
