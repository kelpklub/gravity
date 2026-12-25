import test from 'node:test';
import assert from 'node:assert/strict';
import { accelerations } from '../web/src/engine/physics.ts';
import {
  arm,
  basis,
  budget,
  craftOf,
  deleteNode,
  firstOrbit,
  orbit,
  pending,
  plan,
  tick,
  warpRate,
} from '../web/src/flight/model.ts';
import { forecast, hitPath, MAX_POINTS } from '../web/src/flight/forecast.ts';
import { matches } from '../web/src/flight/protocol.ts';
import { syncTrack } from '../web/src/flight/track.ts';
import { mission } from '../web/src/flight/missions.ts';
import { createFlight } from '../web/src/flight/model.ts';

function flying() {
  return { ...firstOrbit(), phase: 'flight', running: true };
}
function predict(f, before) {
  const job = forecast(f, before);
  let result;
  do result = job.next();
  while (!result.done);
  return result.value;
}

test('burn clears both forecast views immediately and joins the live trail at the exact impulse', () => {
  const flight = flying();
  const id = plan(flight, { time: 12.375, radial: 150 });
  const later = plan(flight, { time: 900, prograde: 60 });
  arm(flight, id);
  const track = { trail: [] };
  syncTrack(track, { flight });
  tick(flight, 10);
  syncTrack(track, { flight });
  const history = structuredClone(track.trail);
  track.path = predict(flight);
  track.incoming = predict(flight, id);
  track.ghost = track.incoming.points[1];
  const burn = track.path.marks[0];
  assert.equal(burn.id, id);

  // Simulate a queued clock update spanning the impulse and more coast time.
  const burnedId = tick(flight, 5, { stopAtBurn: true });
  assert.equal(burnedId, id);
  assert.equal(flight.world.time, burn.time);
  syncTrack(track, { flight, burnedId });
  assert.equal(track.path, undefined);
  assert.equal(track.incoming, undefined);
  assert.equal(track.ghost, undefined);
  assert.deepEqual(track.trail, [...history, burn.pos]);

  const fresh = predict(flight);
  assert.deepEqual(fresh.points[0], { ...burn.pos, time: burn.time });
  assert.deepEqual(fresh.marks.map((m) => m.id), [later]);
  assert.ok(fresh.points.every((p) => p.time >= burn.time));
  track.path = fresh;
  tick(flight, 0);
  syncTrack(track, { flight });
  assert.equal(flight.world.time, burn.time + 2);
  assert.deepEqual(track.trail, [...history, burn.pos, craftOf(flight.world).pos]);
  assert.equal(track.path, fresh);
});

test('executing a zero-cost node at a hold retires its marker without duplicating the trail endpoint', () => {
  const flight = flying();
  const id = plan(flight, { time: 4 });
  tick(flight, 10);
  const track = { trail: [], path: predict(flight) };
  syncTrack(track, { flight });
  assert.equal(track.path.marks[0].id, id);
  arm(flight, id);
  flight.running = true;
  const burnedId = tick(flight, 0, { stopAtBurn: true });
  syncTrack(track, { flight, burnedId });
  assert.equal(flight.used, 0);
  assert.equal(track.path, undefined);
  assert.equal(track.trail.length, 1);
  assert.deepEqual(predict(flight).marks, []);
});

test('flight round-trips, test particles feel gravity without sourcing it in either ordering', () => {
  const f = firstOrbit();
  assert.deepEqual(JSON.parse(JSON.stringify(f)), f);
  assert.equal(f.running, false);
  const [earth, craft] = f.world.bodies;
  assert.equal(craft.mass, 0);
  for (const bodies of [
    [earth, craft],
    [craft, earth],
  ]) {
    const a = accelerations(bodies, 1, 0);
    assert.deepEqual(a[bodies.indexOf(earth)], { x: 0, y: 0 });
    assert.ok(a[bodies.indexOf(craft)].x > 0);
  }
  const axes = basis(f.world, 'earth');
  craft.vel = { x: -craft.vel.x, y: -craft.vel.y };
  const reverse = basis(f.world, 'earth');
  assert.equal(reverse.prograde.x, -axes.prograde.x);
  assert.deepEqual(reverse.radial, axes.radial);
});

test('time and spacing constraints apply to moves and placement, nodes sort and cap at three', () => {
  const f = flying();
  tick(f, 5);
  for (const time of [0, 6.9, NaN, Infinity]) assert.throws(() => plan(f, { time }));
  const last = plan(f, { time: 30 });
  plan(f, { time: 7 });
  assert.throws(() => plan(f, { time: 7.99 }));
  plan(f, { time: 8 });
  assert.deepEqual(
    pending(f).map((n) => n.time),
    [7, 8, 30],
  );
  assert.throws(() => plan(f, { time: 40 }));
  assert.throws(() => plan(f, { time: 8.5 }, last));
  plan(f, { time: 9 }, last);
  assert.equal(pending(f)[2].time, 9);
});

test('hit test is a 10 CSS pixel corridor, interpolates time and ignores subsequent laps', () => {
  const points = [
    { time: 2, x: 0, y: 2 },
    { time: 42, x: 40, y: 2 },
    { time: 82, x: 80, y: 2 },
  ];
  const screen = ({ x, y }) => ({ x: 3 * x + 100, y: 3 * y });
  assert.equal(hitPath(points, { x: 133, y: 16 }, screen).time, 13);
  assert.equal(hitPath(points, { x: 133, y: 16.01 }, screen), undefined);
  assert.equal(hitPath(points, { x: 240, y: 6 }, screen, 42), undefined);
});

test('budget uses vector length, overages disarm and remain editable, spent craft can coast', () => {
  const f = flying(),
    id = plan(f, { time: 5, prograde: 300, radial: 400 });
  arm(f, id);
  const two = plan(f, { time: 10, prograde: 351 });
  assert.deepEqual(budget(f), { available: 850, planned: 851, after: -1, used: 0 });
  assert.ok(pending(f).every((n) => n.status === 'invalid'));
  assert.throws(() => arm(f, id));
  plan(f, { prograde: 350 }, two);
  arm(f, two);
  arm(f, id);
  tick(f, 50);
  assert.equal(f.used, 850);
  assert.equal(f.world.time, 50);
  assert.equal(f.phase, 'flight');
  assert.equal(f.running, true);
});

test('deleting excess plans restores valid status without rearming', () => {
  const f = flying(),
    id = plan(f, { time: 5, prograde: 800 });
  arm(f, id);
  const second = plan(f, { time: 15, radial: -120 });
  deleteNode(f, second);
  assert.equal(pending(f)[0].status, 'planned');
  assert.equal(budget(f).after, 50);
  tick(f, 12);
  assert.equal(f.world.time, 5);
});

test('manual warp enters 1x countdown and stops at the fractional unarmed event', () => {
  const f = flying();
  const id = plan(f, { time: 110.375, prograde: 5 });
  f.rate = 1000;
  tick(f, 0.2);
  assert.equal(f.rate, 1);
  assert.equal(f.world.time, 100.375);
  tick(f, 12);
  assert.equal(f.world.time, 110.375);
  assert.equal(f.running, false);
  assert.equal(f.used, 0);
  arm(f, id);
  f.running = true;
  tick(f, 2);
  tick(f, 2);
  assert.equal(f.used, 5);
  assert.equal(f.nodes[0].status, 'executed');
  assert.equal(f.world.time, 114.375);
  assert.deepEqual([90000, 4000, 650, 240, 29].map(warpRate), [1000, 100, 10, 2, 1]);
});

test('missed burns never fire retroactively', () => {
  const f = flying();
  arm(f, plan(f, { time: 5, prograde: 25 }));
  f.world.time = 10;
  tick(f, 5);
  assert.equal(f.nodes[0].status, 'missed');
  assert.equal(f.used, 0);
  assert.throws(() => arm(f, 1));
});

test('forecast clones full state, refines closest approach and matches live multiburn frames', () => {
  const f = { ...createFlight(mission('04')), phase: 'flight', running: true };
  f.target = 'beacon';
  const original = predict(f);
  assert.ok(original.ca.speed > 0 && original.ca.distance > 0);
  assert.ok(!Number.isInteger(original.ca.time));
  const second = plan(f, { time: 1900.125, prograde: 110, radial: 32 });
  const first = plan(f, { time: 95.25, prograde: 83, radial: 80 });
  arm(f, first);
  arm(f, second);
  const start = structuredClone(f);
  const result = predict(f);
  assert.deepEqual(f, start);
  assert.ok(result.points.length <= MAX_POINTS);
  assert.equal(result.partial, false);
  assert.ok(result.points.at(-1).time >= mission('04').deadline);
  assert.notEqual(result.ca.distance, original.ca.distance);
  assert.deepEqual(
    result.marks.map((m) => m.id),
    [first, second],
  );
  assert.deepEqual(
    predict(f, second).marks.map((m) => m.id),
    [first],
  );
  assert.notDeepEqual(result.marks[0].radial, result.marks[1].radial);
  tick(f, 1900.125);
  assert.deepEqual(craftOf(f.world).pos, result.marks[1].pos);
  assert.deepEqual(orbit(f.world), result.result);
});

test('escape holds no finite Ap or period, forecast respects step cap and cancels between chunks', () => {
  const f = flying();
  craftOf(f.world).vel.x *= 2;
  craftOf(f.world).vel.y *= 2;
  assert.equal(orbit(f.world).ap, Infinity);
  assert.equal(orbit(f.world).period, Infinity);
  const job = forecast(f);
  assert.equal(job.next().done, false);
  assert.equal(job.return().done, true);
  const result = predict(f);
  assert.ok(result.partial);
  assert.equal(result.points.at(-1).time, 100000);
  assert.ok(result.points.length <= MAX_POINTS);
  const key = { requestId: 4, stateVersion: 2, revision: 10 };
  for (const field of Object.keys(key)) assert.ok(!matches(key, { ...key, [field]: 0 }));
});

test('First Orbit completes only after holding a live circularised orbit for 60 seconds', () => {
  const f = flying();
  const path = predict(f);
  const ap = hitPath(path.points, path.ap, (p) => p, path.drawUntil);
  const id = plan(f, { time: ap.time, prograde: 575 });
  const predicted = predict(f);
  assert.ok(predicted.result.e < 0.01 && predicted.result.pe >= 3450 && predicted.result.ap <= 3550);
  assert.equal(f.hold, 0);
  arm(f, id);
  f.auto = true;
  while (!f.used && f.world.time < 300) tick(f, 0.25);
  assert.equal(f.used, 575);
  assert.equal(f.auto, false);
  tick(f, 59);
  assert.equal(f.phase, 'flight');
  tick(f, 1);
  assert.equal(f.phase, 'success');
  assert.equal(f.running, false);
  assert.equal(budget(f).available, 275);
});

test('impact is predicted, then terminates the live mission, retry has a fresh budget', () => {
  const f = flying();
  arm(f, plan(f, { time: 2, prograde: -200 }));
  assert.ok(predict(f).impact);
  assert.equal(f.phase, 'flight');
  tick(f, 5000);
  assert.equal(f.phase, 'impact');
  assert.equal(f.running, false);
  assert.equal(firstOrbit().used, 0);
});
