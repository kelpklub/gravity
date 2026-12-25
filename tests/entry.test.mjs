import test from 'node:test';
import assert from 'node:assert/strict';
import { altitudeOf, density, deployable, drag, exposure, speedOf } from '../web/src/flight/entry.ts';
import { arm, budget, craftOf, firstOrbit, plan, primary, tick } from '../web/src/flight/model.ts';
import { forecast, MAX_POINTS } from '../web/src/flight/forecast.ts';

function descent(prograde = -200) {
  const f = firstOrbit();
  f.phase = 'flight';
  f.running = true;
  arm(f, plan(f, { time: 180, prograde }));
  return f;
}
function predict(f) {
  const task = forecast(f);
  let r;
  do r = task.next();
  while (!r.done);
  return r.value;
}
function checkTerminal(f, expected) {
  const prediction = predict(f),
    end = prediction.terminal;
  assert.equal(end.outcome, expected);
  assert.ok(prediction.points.length <= MAX_POINTS);
  assert.deepEqual(prediction.points.at(-1), { x: end.x, y: end.y, time: end.time });
  tick(f, 18000);
  const ship = craftOf(f.world),
    ref = primary(f.world);
  assert.equal(f.phase, expected);
  assert.equal(f.running, false);
  assert.equal(f.world.time, end.time);
  assert.equal(speedOf(ship, ref), end.speed);
  assert.deepEqual(ship.pos, { x: end.x, y: end.y });
  if (expected !== 'burnup') assert.ok(Math.abs(altitudeOf(ship, ref)) < 1e-8);
  return prediction;
}

test('atmospheres belong to bodies, with increasing drag and heat at depth and no drag in vacuum', () => {
  const f = firstOrbit(),
    body = primary(f.world),
    ship = craftOf(f.world);
  assert.equal(density(body, 120), 0);
  assert.equal(density({ ...body, atmosphere: undefined }, 5), 0);
  assert.ok(density(body, 15) > density(body, 25));
  ship.vel = { x: 7.8, y: 0 };
  ship.pos = { x: body.radius + 75, y: 0 };
  exposure(ship, body, f.entry, 0.2);
  const high = f.entry.heat;
  ship.pos.x -= 15;
  exposure(ship, body, f.entry, 0.2);
  assert.ok(f.entry.heat > high);
  const hot = f.entry.heat;
  ship.vel.x /= 2;
  exposure(ship, body, f.entry, 0.2);
  assert.ok(f.entry.heat < hot);
  const old = ship.vel.x;
  drag(ship, body, f.entry, 0, 1);
  assert.equal(ship.vel.x, old);
  drag(ship, body, f.entry, density(body, 15), 1);
  assert.ok(ship.vel.x > 0 && ship.vel.x < old);
});

test('a safe canopy node costs no delta-v, predicts the landing spot, and descends at terminal speed', () => {
  const f = descent();
  const before = structuredClone(f);
  const crash = predict(f);
  assert.deepEqual(f, before);
  assert.equal(crash.terminal.outcome, 'impact');
  assert.ok(crash.chuteAt > crash.entryAt.time);
  const id = plan(f, { kind: 'chute', time: crash.chuteAt });
  assert.throws(() => plan(f, { kind: 'chute', time: crash.chuteAt + 5 }));
  assert.throws(() => plan(f, { radial: 3 }, id));
  arm(f, id);
  assert.equal(budget(f).planned, 200);
  const prediction = checkTerminal(f, 'landed');
  assert.equal(prediction.marks.at(-1).kind, 'chute');
  assert.ok(f.entry.deployed && f.entry.shield < 1);
  assert.ok(prediction.terminal.speed > 6 && prediction.terminal.speed < 8);
  assert.ok(crash.terminal.speed > 60);
  assert.ok(crash.terminal.time < prediction.terminal.time);
  assert.equal(f.used, 200);
  assert.equal(f.nodes[1].status, 'executed');
});

test('flight pauses for an unarmed chute, then resumes from its exact predicted deployment time', () => {
  const f = descent(-160);
  const time = predict(f).chuteAt;
  const id = plan(f, { kind: 'chute', time });
  tick(f, 5000);
  assert.equal(f.world.time, time);
  assert.equal(f.entry.deployed, false);
  assert.ok(!f.running);
  arm(f, id);
  f.running = true;
  checkTerminal(f, 'landed');
});

test('unsafe deployment does not consume a chute, even after an earlier burn changes the plan', () => {
  const f = descent();
  const time = predict(f).chuteAt;
  const id = plan(f, { kind: 'chute', time });
  arm(f, id);
  plan(f, { prograde: 0 }, 1);
  arm(f, 1);
  assert.equal(predict(f).rejected, id);
  tick(f, 5000);
  assert.equal(f.nodes[1].status, 'missed');
  assert.ok(!f.entry.deployed && !f.running);
  const ref = primary(f.world),
    ship = craftOf(f.world);
  ship.pos = { x: ref.radius + 4, y: 0 };
  ship.vel = { x: 0, y: 0.181 };
  assert.ok(!deployable(ship, ref, f.entry));
  ship.vel.y = 0.17;
  assert.ok(deployable(ship, ref, f.entry));
  ship.pos.x += 2;
  assert.ok(!deployable(ship, ref, f.entry));
});

test('steep entry overwhelms the shield and an exhausted shield fails at lower flux', () => {
  const steep = descent(-850);
  const p = checkTerminal(steep, 'burnup');
  assert.ok(p.peak >= 1);
  assert.equal(p.chuteAt, undefined);
  assert.ok(altitudeOf(craftOf(steep.world), primary(steep.world)) > 0);
  const unprotected = descent();
  unprotected.entry.shield = 0;
  assert.ok(checkTerminal(unprotected, 'burnup').peak < 1);
});

test('a bare capsule crashes and retry resets entry state', () => {
  const f = descent();
  checkTerminal(f, 'impact');
  assert.deepEqual(firstOrbit().entry, { deployed: false, heat: 0, peak: 0, shield: 1 });
});
