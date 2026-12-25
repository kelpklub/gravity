import { sound, randomSource } from './effects';
import { Guidance } from './guidance';
import { relative } from './encounters';
import { Campaign } from './campaign';
import { mission, missions } from './missions';
import { migrate, remember, SAVE_KEY, score } from './scoring';
import { report, ms, readings, row } from './report';
import {
  altitudeOf,
  longitude,
  touchdown,
  CHUTE,
  speedOf,
  deployable,
} from './entry';
import { unpack } from './buffers';
import type { Sample } from './forecast';
import { TrailBuffer } from '../trails';
import { perf, quality } from '../perf';
import '../styles/app.css';
import './flight.css';
import { createStatic } from '../crtStatic';
import { syncTrack, type FlightTrack } from './track';
import type { Vec } from '../engine/types';
import {
  budget,
  craftOf,
  firstOrbit,
  orbit,
  pending,
  primary,
  ratesFor,
} from './model';
import { hitPath } from './forecast';
import { altitude, clock, createPlot, distance, type Handle } from './plot';
import { matches, type Command, type Reply, type Stamp } from './protocol';
import { terminal } from './terminal';

const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const input = (id: string) => $<HTMLInputElement>(id);
const select = (id: string) => $<HTMLSelectElement>(id);
const button = (id: string) => $<HTMLButtonElement>(id);
const bind = (id: string, fn: () => void) => ($(id).onclick = fn);
const pressed = (id: string, on: boolean) =>
  $(id).setAttribute('aria-pressed', String(on));
$('app').innerHTML = terminal;
const playSound = sound(input('mute'));
const canvas = $<HTMLCanvasElement>('map'),
  plot = createPlot(canvas);
const shell = document.querySelector<HTMLElement>('.flight')!;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const paintStatic = createStatic(
  document.querySelector('.crt-noise')!,
  canvas,
  reduced,
  randomSource(17),
);
const worker = new Worker(new URL('./worker.ts', import.meta.url), {
  type: 'module',
});
const send = (cmd: Command) => worker.postMessage(cmd);
let flight = firstOrbit(),
  stamp: Stamp;
let selected: number | undefined;
const track: FlightTrack = { trail: new TrailBuffer() };
let tool: 'node' | 'target' | undefined,
  follow = false,
  tab = 'orbit',
  dirty = true;
let message = '',
  messageUntil = 0;
let drag:
  | {
      start: Vec;
      last: Vec;
      handle?: Handle;
      initial: number;
      moved: boolean;
      released?: boolean;
    }
  | undefined;
const current = () => pending(flight).find((n) => n.id === selected);
const missionOpen = () => !$('mission').hidden;
const countdown = () =>
  pending(flight).find((n) => n.time - flight.world.time <= 10);
const guidance = new Guidance();
const toast = (label: string, duration = 2400) => {
  message = label;
  messageUntil = performance.now() + duration;
  notice();
};
function tip(topic: Parameters<Guidance['tooltip']>[0]) {
  if (!input('tips').checked || missionOpen()) return;
  const text = guidance.tooltip(topic);
  if (text) toast(text, 6100);
}
function notice() {
  const hint =
    tool === 'node'
      ? 'Pick the dashed path  /  Esc cancel'
      : tool === 'target'
        ? 'Pick a target  /  Esc cancel'
        : flight.warpReason && flight.running
          ? flight.rate +
            'x · ' +
            flight.warpReason +
            (flight.auto && pending(flight).length
              ? ' T−' + clock(pending(flight)[0].time - flight.world.time)
              : '')
          : track.path?.terminal?.outcome === 'burnup'
            ? 'BURN-UP PREDICTED'
            : track.path?.rejected
              ? 'CHUTE OUTSIDE LIMITS'
              : track.path?.impact
                ? track.path.chuteAt !== undefined
                  ? 'IMPACT  /  C FOR CHUTE'
                  : 'PREDICTED IMPACT'
                : track.path?.partial
                  ? 'PARTIAL FORECAST'
                  : flight.auto && pending(flight).length
                    ? 'WARP TO NODE  T−' +
                      clock(pending(flight)[0].time - flight.world.time)
                    : '';
  setText('notice', message || hint);
  $('notice').hidden = missionOpen() || (!message && !hint);
}

function initCRT() {
  const boot = $('crt-boot');
  let skip = reduced.matches;
  try {
    select('intensity').value =
      localStorage.getItem('orbitsim-crt-intensity') || 'full';
    skip ||= !!localStorage.getItem('orbitsim-crt-booted');
  } catch {}
  shell.dataset.intensity = quality.intensity(select('intensity').value);
  select('intensity').onchange = () => {
    const value = select('intensity').value;
    shell.dataset.intensity = quality.intensity(value);
    layout();
    try {
      localStorage.setItem('orbitsim-crt-intensity', value);
    } catch {}
  };
  let timeout = 0;
  const finish = () => {
    clearTimeout(timeout);
    boot.onclick = null;
    boot.hidden = true;
    window.removeEventListener('keydown', skipKey, true);
    try {
      localStorage.setItem('orbitsim-crt-booted', '1');
    } catch {}
  };
  function skipKey(e: KeyboardEvent) {
    e.stopImmediatePropagation();
    e.preventDefault();
    finish();
  }
  if (skip) {
    finish();
    return;
  }
  boot
    .querySelectorAll<HTMLElement>('span,b')
    .forEach((el, i) => el.style.setProperty('--delay', i * 160 + 'ms'));
  boot.onclick = finish;
  window.addEventListener('keydown', skipKey, true);
  timeout = window.setTimeout(finish, 1200);
}

let bounds = canvas.getBoundingClientRect();
function layout() {
  bounds = canvas.getBoundingClientRect();
  const panel = missionOpen() ? $('mission') : $('inspector');
  const stacked = matchMedia('(max-width:790px)').matches;
  const side =
    stacked || panel.hidden ? 0 : canvas.clientWidth - panel.offsetLeft;
  const bottom = stacked ? panel.offsetHeight : 0;
  shell.style.setProperty('--mid', (canvas.clientWidth - side) / 2 + 'px');
  shell.style.setProperty('--lower', bottom + 'px');
  plot.resize(side, bottom);
  dirty = true;
}
function inspect(page?: string) {
  $('inspector').hidden = !page;
  $('options').hidden = true;
  if (page && page !== tab) $('inspector').scrollTop = 0;
  if (page) tab = page;
  for (const name of ['track', 'orbit', 'data']) $(name).hidden = name !== tab;
  document
    .querySelectorAll<HTMLElement>('[data-tab]')
    .forEach((el) =>
      el.setAttribute('aria-pressed', String(el.dataset.tab === tab)),
    );
  pressed('inspect', !!page);
  update();
  layout();
}
function choose(id: number) {
  selected = id;
  dirty = true;
  inspect('data');
}

let save = migrate(null),
  storageWarning = false;
try {
  save = migrate(localStorage.getItem(SAVE_KEY));
} catch {
  storageWarning = true;
}
const campaign = new Campaign(missions, Object.keys(save.best));
let selecting = true,
  loading = false;
campaign.events.subscribe(({ id, to }) => {
  if (to === 'BRIEFING') {
    loading = true;
    guidance.reset();
    $<HTMLDetailsElement>('assistance').open = false;
    send({ type: 'reset', id });
  }
  if (to === 'SUCCESS' && remember(save, id, score(flight, mission(id)))) {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch {
      storageWarning = true;
    }
  }
});
function panel(title: string, html: string) {
  shell.classList.toggle('selecting', selecting);
  shell.classList.add('panel-open');
  setText(
    'progress',
    missions.filter((m) => save.best[m.id]).length +
      ' / ' +
      missions.length +
      ' COMPLETE',
  );
  $('mission').hidden = false;
  $('inspector').hidden = $('options').hidden = true;
  $('mission').querySelector('h2')!.textContent = title;
  $('report').innerHTML =
    html +
    (storageWarning
      ? '<small>Storage unavailable. Progress lasts for this session.</small>'
      : '');
  $('begin').hidden = $('manifest').hidden = selecting;
  $('hud').hidden = $('countdown').hidden = true;
  pressed('inspect', false);
  $('mission').scrollTop = 0;
  $('inspector').scrollTop = 0;
  $('brief').setAttribute('disabled', '');
  $('mission').focus({ preventScroll: true });
  layout();
  notice();
}
function manifest() {
  if (loading) return;
  if (campaign.state(flight.mission) === 'ACTIVE') campaign.finish('ABORTED');
  selecting = true;
  panel(
    'Mission select',
    missions
      .map((m) => {
        const locked = campaign.state(m.id) === 'LOCKED';
        const best = save.best[m.id];
        return (
          '<button class="assignment" data-mission="' +
          m.id +
          '" ' +
          (locked ? 'disabled' : '') +
          '><span>' +
          m.id +
          '</span><span>' +
          m.name +
          '<small>' +
          m.difficulty +
          '</small></span><span>' +
          (locked
            ? 'LOCKED<small>Finish ' + m.requires + '</small>'
            : best
              ? 'COMPLETE<small>' + best.medal + ' ' + best.score + '</small>'
              : 'AVAILABLE') +
          '</span></button>'
        );
      })
      .join(''),
  );
}
$('report').onclick = (e) => {
  const id = (e.target as HTMLElement).closest('button')?.dataset.mission;
  if (!id || loading) return;
  campaign.select(id);
};
function briefing() {
  selecting = false;
  select('rate').replaceChildren(
    ...ratesFor(flight).map((v) => new Option(v + 'x', String(v))),
  );
  const targets = select('target');
  targets.replaceChildren(
    ...flight.world.bodies
      .filter((b) => b.id !== 'craft')
      .reverse()
      .map((b) => new Option(b.name.toUpperCase(), b.id)),
  );
  if (flight.target) targets.value = flight.target;
  document.querySelector('.primary span')!.textContent =
    'REF / ' + primary(flight.world).name.toUpperCase();
  const m = mission(flight.mission),
    active = flight.phase === 'flight',
    end = !active && flight.phase !== 'briefing';
  $('begin').textContent = end
    ? 'RETRY >'
    : active
      ? 'RETURN TO FLIGHT >'
      : 'START MISSION >';
  $('manifest').textContent = active ? 'ABORT TO MISSIONS' : 'MISSIONS';
  panel(
    end
      ? flight.phase === 'success'
        ? 'Success'
        : 'Mission failed'
      : m.id + ' ' + m.name,
    report(flight, m),
  );
}
function elementsHTML(el: ReturnType<typeof orbit>) {
  return (
    row('Ap', altitude(el.ap)) +
    row('Pe', altitude(el.pe)) +
    row('Eccentricity', el.e.toFixed(5)) +
    (Number.isFinite(el.period)
      ? row('BOUND · period', clock(el.period))
      : row('Trajectory', 'ESCAPE'))
  );
}
function setHTML(id: string, value: string) {
  const el = $(id);
  if (el.dataset.content !== value) {
    el.innerHTML = value;
    el.dataset.content = value;
  }
}
let nextTelemetry = 0,
  refresh = false;
function update() {
  refresh = false;
  nextTelemetry = performance.now() + 100;
  const start = perf.start();
  updateControls();
  perf.end('ui', start);
}
function setText(id: string, value: string) {
  const el = $(id);
  if (el.textContent !== value) el.textContent = value;
}
function updateControls() {
  const { world, rate, running, target } = flight,
    time = world.time,
    nodes = pending(flight);
  const funds = budget(flight),
    over = funds.after < 0,
    n = current();

  const m = mission(flight.mission);
  $('hud').hidden = false;
  const goal = flight.objective;
  const nav =
    goal.type === 'rendezvous'
      ? relative(
          craftOf(world),
          world.bodies.find((b) => b.id === goal.target)!,
        )
      : undefined;
  const solar =
    goal.type === 'escape'
      ? relative(craftOf(world), primary(world))
      : undefined;
  const line =
    solar && goal.type === 'escape'
      ? 'C3 ' +
        (solar.energy * 2).toFixed(1) +
        '/4 · ' +
        (solar.km / goal.home).toFixed(3) +
        '/1.2 AU'
      : nav && goal.type === 'rendezvous'
        ? 'Relay ' +
          nav.km.toFixed(2) +
          '/' +
          goal.km +
          ' km · ' +
          nav.speed.toFixed(1) +
          '/' +
          goal.speed +
          ' m/s'
        : m.hud;
  setText(
    'hud',
    line +
      (flight.hold && 'hold' in goal
        ? ' · ' +
          Math.floor(flight.hold) +
          '/' +
          (flight.progress.requiredHold ?? goal.hold) +
          ' s'
        : ''),
  );
  setHTML('brief', m.id + '<span> / ' + m.name.toUpperCase() + '</span>');
  $('brief').setAttribute('aria-label', 'Mission ' + m.id + ' ' + m.name);
  setText('fuel', 'Δv ' + Math.floor(funds.available) + ' m/s');
  setText('play', running ? 'PAUSE' : 'PLAY');
  setText('elapsed', 'T+ ' + clock(time));
  if (select('rate').value !== String(rate))
    select('rate').value = String(rate);
  const due = countdown();
  $('countdown').hidden = !due || missionOpen();
  if (due) {
    $('countdown').querySelector('span')!.textContent =
      'T−' + (due.time - time).toFixed(1) + ' s';
    $('execute').textContent =
      due.status === 'armed'
        ? 'DISARM'
        : due.kind === 'chute'
          ? 'DEPLOY'
          : 'EXECUTE';
    button('execute').disabled = over;
  }
  pressed('place', tool === 'node');
  pressed('follow', follow);
  notice();
  if ($('inspector').hidden) return;
  const { path } = track;
  const ca = path?.ca;
  const ship = craftOf(world),
    ref = primary(world),
    height = altitudeOf(ship, ref);
  const inside = !!ref.atmosphere && height <= ref.atmosphere.height;
  const chute = nodes.find((item) => item.kind === 'chute');
  const warning = inside || !!path?.entryAt || !!chute;
  $('entry-alert').hidden = !warning;
  if (warning) {
    const bad = path?.terminal?.outcome === 'burnup' || !!path?.rejected;
    const heading = path?.rejected
      ? 'CHUTE OUTSIDE LIMITS'
      : flight.entry.deployed
        ? 'CANOPY OPEN'
        : inside
          ? 'REENTRY'
          : path?.entryAt
            ? 'REENTRY AHEAD'
            : 'NO ATMOSPHERE';
    $('air-data').classList.toggle('danger', bad);
    setHTML(
      'air-data',
      row(
        heading,
        inside
          ? height.toFixed(2) + ' km'
          : path?.entryAt
            ? 'T−' + clock(Math.max(0, path.entryAt.time - time))
            : '',
      ) +
        (inside
          ? row('Air speed', ms(speedOf(ship, ref))) +
            row(
              'Heat / shield',
              Math.round(flight.entry.heat * 100) +
                '% / ' +
                Math.round(flight.entry.shield * 100) +
                '%',
            )
          : '') +
        (path?.terminal
          ? row(
              path.terminal.outcome === 'burnup'
                ? 'BURN-UP'
                : touchdown(path.terminal.speed),
              ms(path.terminal.speed),
            )
          : '') +
        (!flight.entry.deployed
          ? '<small>Chute ≤ ' +
            CHUTE.height +
            ' km and ≤ ' +
            CHUTE.speed +
            ' m/s</small>'
          : ''),
    );
    $('chute').hidden =
      !!chute || flight.entry.deployed || path?.chuteAt === undefined;
    button('chute').disabled = nodes.length >= 3;
  }
  const caRange = (km: number) =>
    target === 'jupiter'
      ? (km / ref.radius).toFixed(2) + ' RJ'
      : target === 'moon'
        ? (km / ref.radius).toFixed(3) + ' Rm'
        : km.toFixed(2) + ' km';
  const assist = path?.assist;
  const prediction = path
    ? path.terminal
      ? row('Event time', 'T+' + clock(path.terminal.time)) +
        row('Peak heat', Math.round(path.peak * 100) + '%') +
        (flight.objective.type === 'land' && path.terminal.outcome !== 'burnup'
          ? row('Longitude', longitude(path.terminal, ref).toFixed(1) + '°')
          : '')
      : (path.c3 !== undefined
          ? row('C3', path.c3.toFixed(2) + ' km²/s²')
          : '') + elementsHTML(path.result)
    : 'Computing…';
  const predicted = assist
    ? row(
        'Perijove',
        assist.pe !== undefined ? assist.pe.toFixed(2) + ' RJ' : 'No crossing',
      ) +
      row(
        'Energy gain',
        assist.gain !== undefined
          ? assist.gain.toFixed(2) + ' km²/s²'
          : assist.reason
            ? 'Powered pass'
            : '—',
      )
    : prediction;
  setHTML('elements', elementsHTML(orbit(world)));
  setHTML('objective', readings(flight));
  setHTML('projected', predicted);
  setHTML(
    'preview',
    predicted +
      (path?.afterBurn
        ? row('Burn range', path.afterBurn.km.toFixed(3) + ' km') +
          row('After burn', ms(path.afterBurn.speed))
        : '') +
      (target && ca
        ? row(
            'CA · ' + clock(Math.max(0, ca.time - time)),
            caRange(ca.distance),
          ) + row('Relative speed', ms(ca.speed))
        : ''),
  );
  const targetName = world.bodies.find((b) => b.id === target)?.name;
  setHTML(
    'approach',
    row('Target', targetName ?? 'None') +
      (nav
        ? row('Relay range', nav.km.toFixed(3) + ' km') +
          row('Relative speed', ms(nav.speed)) +
          row('Closing', ms(-nav.radial * 1000))
        : '') +
      (target
        ? ca
          ? row('Closest approach', caRange(ca.distance)) +
            row('T−', clock(Math.max(0, ca.time - time))) +
            row('Relative speed', ms(ca.speed))
          : '<p>No minimum in forecast</p>'
        : ''),
  );
  setHTML(
    'nodes',
    nodes
      .map(
        (node, i) =>
          '<button data-node="' +
          node.id +
          '" aria-pressed="' +
          (node.id === selected) +
          '">' +
          (node.kind === 'chute' ? 'CHUTE' : 'N' + (i + 1)) +
          '</button>',
      )
      .join('') + (nodes.length < 3 ? '<button data-add>+ 60 s</button>' : ''),
  );
  setHTML(
    'quick-actions',
    (n
      ? '<button id="quick-arm">' +
        (n.status === 'armed' ? 'DISARM' : 'ARM') +
        '</button>'
      : '') +
      '<button id="quick-warp" ' +
      (!nodes.length ? 'disabled' : '') +
      '>WARP TO NODE</button>' +
      '<label class="quick-rate">RATE <select id="quick-rate"></select></label>' +
      (n
        ? '<small>Drag the numbered marker to change T+. Drag +P/−P prograde or +R/−R radial handles. Or edit the values above.</small>'
        : '<small>Place a node on the dashed orbit, then adjust its P/R handles.</small>'),
  );
  const quickRate = $<HTMLSelectElement>('quick-rate');
  quickRate.replaceChildren(
    ...ratesFor(flight).map((value) => new Option(value + '×', String(value))),
  );
  quickRate.value = String(rate);
  quickRate.onchange = () => setRate(Number(quickRate.value));
  $('quick-warp').onclick = warp;
  if (n) $('quick-arm').onclick = () => armNode(n.id);
  setText(
    'next-step',
    flight.phase === 'briefing'
      ? '1  START MISSION   →   2  PLACE NODE   →   3  SET BURN   →   4  ARM   →   5  WARP'
      : n
        ? n.status === 'armed'
          ? 'Node armed. WARP TO NODE follows this event.'
          : 'Adjust the burn values, ARM it, then WARP TO NODE.'
        : nodes.length
          ? 'Select a node to edit its burn, or place another node.'
          : tool === 'node'
            ? 'Click the dashed orbit to place a node.'
            : 'Choose + NODE, then click the dashed orbit to place a burn.',
  );
  $('editor').hidden = !n;
  if (n) {
    const isChute = n.kind === 'chute';
    $('prograde-field').hidden =
      $('radial-field').hidden =
      $('node-hint').hidden =
        isChute;
    $('node-status').textContent =
      (isChute ? 'CHUTE / ' : '') +
      n.status.toUpperCase() +
      '  /  T−' +
      clock(n.time - time);
    for (const key of ['time', 'prograde', 'radial'] as const) {
      const el = input(key === 'time' ? 'burn-time' : key);
      if (document.activeElement !== el) el.value = String(+n[key].toFixed(3));
    }
    $('arm').textContent = n.status === 'armed' ? 'DISARM' : 'ARM [E]';
    button('arm').disabled =
      over || (isChute && path?.rejected === n.id && n.status !== 'armed');
  }
  const refBurn = m.reference;
  setHTML(
    'guidance',
    (flight.assists >= 1 ? row('Burn time', 'T+' + refBurn.time + ' s') : '') +
      (flight.assists >= 2 ? row('Prograde', ms(refBurn.prograde)) : ''),
  );
  $('assist').hidden = flight.assists >= 3;
  setText(
    'assist',
    ['Reveal time', 'Reveal velocity', 'Load burn'][flight.assists] + ' (−5%)',
  );
  $('balance').classList.toggle('danger', over);
  setHTML(
    'balance',
    row('Available', ms(funds.available)) +
      row('Planned', ms(funds.planned)) +
      row(over ? 'OVER BUDGET' : 'After burns', ms(funds.after)) +
      row('Used', ms(funds.used)),
  );
}

const forecastArena: Sample[] = [],
  dragArena: Sample[] = [];
worker.onmessage = ({ data }: MessageEvent<Reply>) => {
  if (data.type === 'forecast') {
    const valid = matches(data, stamp);
    if (valid)
      data.path.points = unpack(
        data.samples,
        data.beforeId === undefined ? forecastArena : dragArena,
      );
    const buffer = data.samples.buffer;
    worker.postMessage({ type: 'recycle', buffer }, [buffer]);
    if (!valid) return;
    perf.sample('prediction', data.duration);
    if (data.beforeId !== undefined) {
      if (drag?.handle?.id === data.beforeId) {
        track.incoming = data.path;
        track.ghost = pick(drag.last, track.incoming);
        if (drag.released) finishDrag();
      }
    } else if (quality.paths) {
      track.path = data.path;
      if (input('tips').checked && !missionOpen() && !drag && !tool) {
        const text = guidance.hint(flight, track.path);
        if (text) toast(text, 6000);
      }
    }
  } else {
    const previous = flight;
    stamp = data;
    if (data.sentAt !== undefined)
      perf.sample('age', performance.now() - data.sentAt);
    if (data.physics !== undefined) perf.sample('physics', data.physics);
    flight = data.flight;
    syncTrack(track, data);
    if (data.burnedId !== undefined) {
      plot.handles.length = 0;
      if (drag?.handle) drag = undefined;
      const burn = flight.nodes.find((n) => n.id === data.burnedId)!;
      if (burn.kind === 'chute') playSound('chute');
      else if (previous.used < flight.used) {
        playSound('burn');
        const before = craftOf(previous.world),
          after = craftOf(flight.world);
        if (!reduced.matches)
          plot.plume.burst(
            performance.now(),
            false,
            Math.atan2(after.vel.y - before.vel.y, before.vel.x - after.vel.x),
          );
      }
    }
    if (data.error) toast(data.error);
    if (previous.phase === 'briefing' && flight.phase === 'flight') {
      inspect('data');
      fit();
      tip('map');
    }
    const reset =
      loading &&
      flight.phase === 'briefing' &&
      campaign.state(flight.mission) === 'BRIEFING';
    const ended =
      previous.phase === 'flight' &&
      flight.phase !== 'flight' &&
      flight.phase !== 'briefing';
    if (reset || ended) {
      if (reset) plot.plume.reset();
      if (ended && (flight.phase === 'impact' || flight.phase === 'burnup')) {
        playSound('impact');
        if (!reduced.matches) plot.plume.burst(performance.now(), true, 0);
      }
      loading = false;
      if (ended && campaign.state(flight.mission) === 'ACTIVE')
        campaign.finish(flight.phase === 'success' ? 'SUCCESS' : 'FAILED');
      track.path = undefined;
      selected = undefined;
      cancel();
      follow = false;
      plot.fit();
      briefing();
    }
    if (flight.phase === 'briefing') selected = undefined;
    if (selected && !current()) selected = pending(flight)[0]?.id;
    if (data.added) {
      tool = undefined;
      choose(data.added);
      tip('editor');
    }
    if (previous.target !== flight.target && track.path)
      track.path.ca = undefined;
    if (!previous.entry.deployed && flight.entry.deployed) toast('CANOPY OPEN');
    if (
      previous.nodes.some(
        (n) =>
          n.status === 'armed' &&
          flight.nodes.some((m) => n.id === m.id && m.status === 'missed'),
      )
    )
      toast('DEPLOYMENT MISSED  /  CHECK LIMITS');
    if (previous.used < flight.used) {
      toast('BURN COMPLETE  /  ' + ms(flight.used - previous.used));
      tip('coast');
    }
    if (
      flight.running &&
      flight.warpReason === 'Atmosphere' &&
      previous.warpReason !== flight.warpReason
    )
      toast('Warp limited to 100x in atmosphere');
    if (previous.running && !flight.running && countdown())
      toast('HOLD  /  Execute or delete node');
  }
  dirty = true;
  if (
    data.type === 'state' &&
    data.physics !== undefined &&
    data.burnedId === undefined &&
    flight.running &&
    !countdown()
  )
    refresh = true;
  else update();
};
worker.onerror = () => {
  shell.classList.remove('panel-open');
  $('brief').removeAttribute('disabled');
  $('options').hidden = true;
  $('mission').hidden = true;
  toast('Flight worker offline — reload to retry');
};

function cancel() {
  if (drag?.handle && !drag.handle.axis && drag.moved)
    send({ type: 'incoming' });
  drag = undefined;
  track.ghost = undefined;
  track.incoming = undefined;
  tool = undefined;
  canvas.style.cursor = 'grab';
  message = '';
  dirty = true;
  update();
}
function setTool(next: 'node' | 'target') {
  if (missionOpen()) return;
  const old = tool;
  cancel();
  if (next === old) return;
  if (next === 'node' && pending(flight).length >= 3) {
    toast('Three nodes maximum');
    return;
  }
  send({ type: 'pause' });
  tool = next;
  selected = undefined;
  canvas.style.cursor = 'crosshair';
  inspect();
}
function togglePlay() {
  if (!missionOpen()) {
    cancel();
    send({ type: flight.running ? 'pause' : 'play' });
  }
}
function setRate(value: number) {
  if (missionOpen()) {
    update();
    return;
  }
  send({ type: 'rate', value });
}
function shiftRate(delta: number) {
  const RATES = ratesFor(flight);
  setRate(
    RATES[
      Math.max(
        0,
        Math.min(RATES.length - 1, RATES.indexOf(flight.rate) + delta),
      )
    ],
  );
}
function armNode(id = selected, execute = false) {
  const node = pending(flight).find((n) => n.id === id);
  if (!node) {
    toast('Select a node');
    return;
  }
  if (budget(flight).after < 0) {
    toast('Over budget');
    return;
  }
  if (
    node.kind === 'chute' &&
    node.status !== 'armed' &&
    (node.time === flight.world.time
      ? !deployable(craftOf(flight.world), primary(flight.world), flight.entry)
      : track.path?.rejected === node.id)
  ) {
    toast('Chute outside deployment limits');
    return;
  }
  send({ type: 'arm', id: node.id });
  if (node.status !== 'armed' && (execute || node.time === flight.world.time))
    send({ type: 'play' });
}
function warp() {
  if (!missionOpen()) {
    cancel();
    send({ type: 'warp' });
  }
}
function remove() {
  if (selected) {
    cancel();
    send({ type: 'delete', id: selected });
  }
}
function target(value: string) {
  cancel();
  send({ type: 'target', value });
  if (value) select('target').value = value;
  inspect('track');
}
function fit() {
  follow = false;
  plot.fit();
  dirty = true;
  update();
}
function toggleFollow() {
  follow = !follow;
  dirty = true;
  update();
}
function zoom(factor: number) {
  dirty = true;
  plot.zoom(factor);
}
function retry() {
  cancel();
  fit();
  inspect();
  if (!selecting && !loading) campaign.retry();
}
function start() {
  if (selecting || loading || !missionOpen()) return;
  if (flight.phase !== 'flight' && flight.phase !== 'briefing') {
    retry();
    return;
  }
  shell.classList.remove('panel-open');
  $('brief').removeAttribute('disabled');
  $('options').hidden = true;
  $('mission').hidden = true;
  if (flight.phase === 'briefing') {
    campaign.start();
    send({ type: 'start' });
  }
  layout();
  update();
}
function planChute() {
  if (missionOpen()) return;
  const existing = pending(flight).find((n) => n.kind === 'chute');
  if (existing) {
    choose(existing.id);
    return;
  }
  if (flight.entry.deployed) {
    toast('Canopy already open');
    return;
  }
  const time = track.path?.chuteAt;
  if (time === undefined) {
    toast('No safe chute window in forecast');
    return;
  }
  cancel();
  send({ type: 'pause' });
  send({
    type: 'plan',
    change: { kind: 'chute', time: Math.max(flight.world.time + 2, time) },
  });
}
bind('assist', () => send({ type: 'assist' }));
bind('chute', planChute);
bind('begin', start);
bind('manifest', manifest);
bind('retry', retry);
bind('brief', () => {
  if (!missionOpen()) {
    cancel();
    send({ type: 'pause' });
    briefing();
  }
});
bind('place', () => setTool('node'));
bind('view', () => {
  $('options').hidden = !$('options').hidden;
});
bind('inspect', () => {
  if (!missionOpen()) {
    cancel();
    inspect($('inspector').hidden ? tab : undefined);
  }
});
bind('close', () => {
  selected = undefined;
  dirty = true;
  inspect();
});
bind('play', togglePlay);
bind('slower', () => shiftRate(-1));
bind('faster', () => shiftRate(1));
bind('out', () => zoom(0.8));
bind('in', () => zoom(1.25));
bind('fit', fit);
bind('follow', toggleFollow);
bind('lock', () => target(select('target').value));
bind('clear', () => target(''));
bind('arm', () => armNode());
bind('execute', () => armNode(countdown()?.id, true));
bind('warp', warp);
bind('remove', remove);
$('inspector').querySelector('nav')!.onclick = (e) => {
  const page = (e.target as HTMLElement).dataset.tab;
  if (page) inspect(page);
};
$('nodes').onclick = (e) => {
  const el = e.target as HTMLElement;
  if (el.dataset.node) choose(Number(el.dataset.node));
  if (el.hasAttribute('data-add')) {
    send({ type: 'pause' });
    const time =
      Math.max(flight.world.time, ...pending(flight).map((n) => n.time)) + 60;
    send({ type: 'plan', change: { time } });
  }
};
for (const v of ratesFor(flight))
  select('rate').add(new Option(v + 'x', String(v)));
select('rate').onchange = () => {
  setRate(Number(select('rate').value));
  select('rate').blur();
};
select('mode').onchange = () => {
  if (select('mode').value === 'LAB') location.assign('?mode=lab');
};
for (const key of ['labels', 'traces', 'grid'])
  input(key).onchange = () => {
    dirty = true;
  };
for (const key of ['time', 'prograde', 'radial'] as const) {
  const el = input(key === 'time' ? 'burn-time' : key);
  const commit = () => {
    if (selected && Number.isFinite(el.valueAsNumber))
      send({ type: 'plan', id: selected, change: { [key]: el.valueAsNumber } });
  };
  el.onfocus = () => {
    if (flight.running) send({ type: 'pause' });
  };
  el.oninput = () => {
    if (key !== 'time') commit();
  };
  el.onchange = () => {
    if (key === 'time') commit();
  };
  el.onblur = () => {
    setTimeout(update, 0);
  };
  el.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === 'Escape') el.blur();
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const step = e.shiftKey ? 10 : e.ctrlKey ? 0.1 : 1;
      el.value = String(
        +(
          (el.valueAsNumber || 0) + (e.key === 'ArrowUp' ? step : -step)
        ).toFixed(3),
      );
      commit();
    }
  };
}

window.addEventListener('keydown', (e) => {
  if (
    e.defaultPrevented ||
    e.target instanceof HTMLInputElement ||
    e.target instanceof HTMLSelectElement ||
    e.altKey ||
    e.metaKey ||
    e.ctrlKey
  )
    return;
  if (missionOpen()) {
    if (e.key === 'Escape' && !selecting) {
      if (flight.phase === 'flight') start();
      else manifest();
      return;
    }
    if (e.target instanceof HTMLButtonElement) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      start();
    }
    return;
  }
  const key = e.key.toLowerCase();
  if (
    e.target instanceof HTMLButtonElement &&
    key === ' ' &&
    e.target.matches(':focus-visible')
  )
    return;
  if (e.repeat && !['[', ']'].includes(key)) return;
  if (['1', '2', '3'].includes(key)) {
    const n = pending(flight)[Number(key) - 1];
    if (n) choose(n.id);
  } else
    switch (key) {
      case ' ':
        togglePlay();
        break;
      case 'c':
        planChute();
        break;
      case 'n':
        setTool('node');
        break;
      case 't':
        setTool('target');
        break;
      case 'e':
        armNode(selected ?? countdown()?.id);
        break;
      case 'w':
        warp();
        break;
      case 'f':
        toggleFollow();
        break;
      case 'z':
        fit();
        break;
      case '[':
        shiftRate(-1);
        break;
      case ']':
        shiftRate(1);
        break;
      case 'delete':
        remove();
        break;
      case 'escape':
        cancel();
        selected = undefined;
        inspect();
        break;
      default:
        return;
    }
  e.preventDefault();
});

function pointer(e: MouseEvent) {
  const rect = bounds;
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}
function pick(p: Vec, curve = track.path) {
  return curve && hitPath(curve.points, p, plot.screen, curve.drawUntil);
}
function atHandle(p: Vec) {
  return plot.handles.find((h) => distance(h.point, p) <= (h.axis ? 15 : 12));
}
canvas.onpointerdown = (e) => {
  if (e.button !== 0 || missionOpen()) return;
  $('options').hidden = true;
  const p = pointer(e);
  if (tool === 'node') {
    const at = pick(p);
    if (!at || at.time < flight.world.time + 2) {
      toast('Pick the orbit at least 2 s ahead');
      return;
    }
    cancel();
    send({ type: 'plan', change: { time: at.time } });
    return;
  }
  const w = flight.world,
    earth = primary(w),
    center = plot.screen(earth.pos);
  const hit =
    w.bodies.find((b) => b !== earth && distance(plot.screen(b.pos), p) < 16) ??
    (distance(p, center) <=
    distance(
      center,
      plot.screen({ x: earth.pos.x + earth.radius, y: earth.pos.y }),
    )
      ? earth
      : undefined);
  if (tool === 'target') {
    if (hit && hit.id !== 'craft') target(hit.id);
    else toast('Pick a target');
    return;
  }
  const handle = atHandle(p),
    node = pending(flight).find((n) => n.id === handle?.id);
  if (handle && node) {
    send({ type: 'pause' });
    if (selected !== node.id || $('inspector').hidden) {
      choose(node.id);
      return;
    }
  } else if (hit) {
    if (hit.id === 'craft') inspect('orbit');
    else {
      select('target').value = hit.id;
      inspect('track');
    }
    return;
  }
  canvas.setPointerCapture(e.pointerId);
  drag = {
    start: p,
    last: p,
    handle,
    moved: false,
    initial: handle?.axis && node ? node[handle.axis] : 0,
  };
};
canvas.onpointermove = (e) => {
  const p = pointer(e);
  if (tool === 'node') {
    track.ghost = pick(p);
    dirty = true;
    return;
  }
  if (!drag) {
    if (!tool) canvas.style.cursor = atHandle(p) ? 'move' : 'grab';
    return;
  }
  if (drag.released || (!drag.moved && distance(p, drag.start) < 2)) return;
  const h = drag.handle;
  if (!h) {
    follow = false;
    plot.pan(p.x - drag.last.x, p.y - drag.last.y);
  } else if (h.axis) {
    const along =
      (p.x - drag.start.x) * h.direction.x +
      (p.y - drag.start.y) * h.direction.y;
    const value =
      drag.initial +
      along * h.sensitivity * (e.shiftKey ? 0.1 : e.ctrlKey ? 10 : 1);
    send({
      type: 'plan',
      preview: true,
      id: h.id,
      change: { [h.axis]: +value.toFixed(2) },
    });
  } else {
    if (!drag.moved) send({ type: 'incoming', id: h.id });
    track.ghost = track.incoming ? pick(p, track.incoming) : undefined;
  }
  drag.moved = true;
  drag.last = p;
  dirty = true;
};
function finishDrag() {
  if (!drag) return;
  const h = drag.handle;
  if (h?.axis && drag.moved) send({ type: 'refine' });
  if (h && !h.axis && drag.moved) {
    if (!track.incoming) {
      drag.released = true;
      return;
    }
    if (track.ghost)
      send({
        type: 'plan',
        preview: true,
        id: h.id,
        change: { time: track.ghost.time },
      });
    else toast('Drop on the incoming orbit');
    send({ type: 'incoming' });
  }
  track.incoming = undefined;
  drag = undefined;
  track.ghost = undefined;
  dirty = true;
}
canvas.onpointerup = finishDrag;
canvas.onpointercancel = cancel;
canvas.onwheel = (e) => {
  e.preventDefault();
  follow = false;
  plot.zoom(Math.exp(-e.deltaY * 0.001), pointer(e));
  dirty = true;
};

function frame(now: number) {
  const start = perf.start();
  if (now - last >= 32) {
    if (flight.running && !document.hidden)
      send({
        type: 'tick',
        sentAt: performance.now(),
        elapsed: (now - last) / 1000,
      });
    last = now;
  }
  if (reduced.matches && plot.plume.active(now)) plot.plume.reset();
  if (refresh && now >= nextTelemetry) update();
  if (message && now > messageUntil) {
    message = '';
    notice();
  }
  if (dirty) {
    const drawStart = perf.start();
    plot.draw({
      flight,
      path: track.incoming ?? track.path,
      selection: selected,
      ghost: track.ghost,
      trail: track.trail,
      follow,
      labels: input('labels').checked,
      traces: input('traces').checked,
      grid: input('grid').checked,
    });
    perf.end('draw', drawStart);
    dirty = plot.plume.active(now);
  }
  const crt = perf.start();
  if (quality.noise) paintStatic(now, shell.dataset.intensity!);
  perf.end('crt', crt);
  perf.frame(now, start);
  requestAnimationFrame(frame);
}
let last = performance.now();
quality.onChange = () => {
  send({ type: 'economy', enabled: quality.economy });
  if (quality.ratio(quality.level) !== perf.dpr) layout();
  dirty = true;
};
if (!quality.paths) send({ type: 'paths', enabled: false });
initCRT();
manifest();
update();
const observer = new ResizeObserver(layout);
for (const el of [canvas, $('mission'), $('inspector')]) observer.observe(el);
window.addEventListener('resize', layout);
document.fonts.ready.then(layout);
requestAnimationFrame(frame);
