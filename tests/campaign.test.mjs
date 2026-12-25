import test from 'node:test';
import assert from 'node:assert/strict';
import { Campaign, freshProgress, holdFor } from '../web/src/flight/campaign.ts';

test('campaign rejects illegal transitions and publishes one event per transition', () => {
  const campaign = new Campaign([{ id: '01' }, { id: '02', requires: '01' }, { id: '07', requires: '01' }]);
  const events = [];
  const off = campaign.events.subscribe((e) => events.push(e.to));
  assert.equal(campaign.state('02'), 'LOCKED');
  assert.throws(() => campaign.select('02'));
  assert.throws(() => campaign.start());
  campaign.select('01');
  campaign.start();
  assert.throws(() => campaign.select('01'));
  campaign.retry();
  assert.equal(campaign.attempt, 2);
  campaign.start();
  campaign.finish('FAILED');
  assert.equal(campaign.state('02'), 'LOCKED');
  campaign.retry();
  campaign.start();
  campaign.finish('SUCCESS');
  assert.throws(() => campaign.finish('SUCCESS'));
  off();
  campaign.select('07');
  assert.equal(campaign.state('02'), 'AVAILABLE');
  assert.deepEqual(events, [
    'BRIEFING',
    'ACTIVE',
    'ABORTED',
    'BRIEFING',
    'ACTIVE',
    'FAILED',
    'BRIEFING',
    'ACTIVE',
    'SUCCESS',
  ]);
});
test('hold is continuous and attempt telemetry is isolated', () => {
  const p = freshProgress();
  assert.equal(holdFor(p, true, 60, 59), false);
  holdFor(p, false, 60, 1);
  assert.equal(holdFor(p, true, 60, 1), false);
  assert.equal(holdFor(p, true, 60, 59), true);
  assert.equal(freshProgress().hold, 0);
});
import { createFlight, firstOrbit, plan, budget } from '../web/src/flight/model.ts';
test('config-only attempt resets world, target, budget, nodes and progress', () => {
  const def = {
    id: 'test',
    budget: 45,
    world: firstOrbit().world,
    objective: { type: 'rendezvous', target: 'beacon' },
  };
  const f = createFlight(def);
  plan(f, { time: 4, radial: 12 });
  f.progress.hold = 23;
  f.world.bodies[1].pos.x = 0;
  f.used = 4;
  const retry = createFlight(def);
  assert.equal(retry.target, 'beacon');
  assert.equal(retry.progress.hold, 0);
  assert.equal(budget(retry).after, 45);
  assert.equal(retry.nodes.length, 0);
  assert.notEqual(retry.world.bodies[1].pos.x, 0);
});
import { mission } from '../web/src/flight/missions.ts';
import { arm, tick } from '../web/src/flight/model.ts';
import { migrate, score, remember } from '../web/src/flight/scoring.ts';
test('First Orbit reference earns gold, saves only an improvement and unlocks on completion', () => {
  const f = firstOrbit();
  const m = mission('01');
  const save = migrate(null);
  assert.equal(remember(save, '01', score(f, m)), false);
  arm(f, plan(f, { time: 180, prograde: 575 }));
  f.running = true;
  f.phase = 'flight';
  tick(f, 360);
  const result = score(f, m);
  assert.equal(result.medal, 'GOLD');
  assert.ok(result.total >= 950 && result.total <= 1000);
  assert.equal(remember(save, '01', result), true);
  assert.equal(remember(save, '01', { total: 700, medal: 'BRONZE' }), false);
  assert.deepEqual(migrate(JSON.stringify(save)), save);
});
test('migrate v1 score map, ignore invalid and future data', () => {
  assert.deepEqual(migrate('{"version":1,"scores":{"1":630,"2":900,"3":9999}}').best, {
    '01': { score: 630, medal: 'BRONZE' },
    '02': { score: 900, medal: 'SILVER' },
  });
  for (const s of ['{', 'null', '{"version":3}']) assert.deepEqual(migrate(s).best, {});
});
import { Guidance } from '../web/src/flight/guidance.ts';
import { requestAssist } from '../web/src/flight/model.ts';
import { multiplier } from '../web/src/flight/scoring.ts';
test('concepts persist once, free hints require a trigger and reset on retry', () => {
  const seen = new Map(),
    storage = { getItem: (key) => seen.get(key), setItem: (k, v) => seen.set(k, v) };
  const tips = new Guidance(),
    f = firstOrbit();
  assert.ok(tips.tooltip('map', storage));
  assert.equal(new Guidance().tooltip('map', storage), undefined);
  f.phase = 'flight';
  assert.equal(tips.hint(f, {}), undefined);
  plan(f, { time: 45, prograde: 999 });
  assert.ok(tips.hint(f, {}));
  assert.equal(tips.hint(f, { rejected: 3 }), undefined);
  tips.reset();
  assert.ok(tips.hint(f, {}));
  assert.equal(f.assists, 0);
});
test('optional assists charge only on success, cap the penalty and never arm a burn', () => {
  const f = firstOrbit();
  f.phase = 'flight';
  requestAssist(f);
  requestAssist(f);
  const id = requestAssist(f);
  assert.equal(f.nodes[0].status, 'planned');
  assert.throws(() => requestAssist(f));
  arm(f, id);
  f.running = true;
  tick(f, 400);
  const assisted = score(f, mission('01'));
  const full = score({ ...f, assists: 0 }, mission('01'));
  assert.equal(assisted.total, Math.round(full.total * 0.85));
  assert.deepEqual([0, 1, 2, 3, 4].map(multiplier), [1, 0.95, 0.9, 0.85, 0.85]);
  assert.equal(firstOrbit().assists, 0);
});
import { Plume, randomSource } from '../web/src/flight/effects.ts';
test('effects use repeatable seeds, a bounded pool and a short shake', () => {
  const a = randomSource(12),
    b = randomSource(12);
  const plume = new Plume();
  const pool = plume.particles;
  for (let i = 0; i < 200; i++) {
    assert.equal(a(), b());
    plume.burst(5, true, 0);
  }
  assert.equal(plume.particles, pool);
  assert.equal(pool.length, 48);
  assert.ok(plume.shake(5) < 3);
  assert.equal(plume.shake(300), 0);
  assert.equal(plume.active(610), false);
});
