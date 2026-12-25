import { PredictionQueue } from './prediction/queue';
import { stroke, pinEvents } from './paths';
import { perf, quality } from './perf';
import './styles/app.css';
import { TrailBuffer } from './trails';
import { createStatic } from './crtStatic';
import { presets } from './presets';
import { diagnostics, elements, step, soi } from './engine/physics';
import type { Body, Vec, World } from './engine/types';

import { predictionSteps, type Forecast } from './prediction/predict';
import { launchVelocityForDrag, worldVelocityFromRelative } from './input/launch';
import { cameraForWorld } from './input/camera';
import { defaultFocusId } from './presets/focus';

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `<div class="crt-shell" data-intensity="full"><div class="crt-bezel"><div class="crt-screen"><canvas id="space" aria-label="Orbital display"></canvas>
<header class="top-chassis">
  <div class="brand-lockup"><span class="station-mark" aria-hidden="true">◉</span><h1>ORBITSIM</h1></div>
  <select id="preset" aria-label="Simulation preset"></select>
  <div class="mode-switch" role="group" aria-label="Input mode"><button type="button" data-mode="select" class="active" aria-pressed="true">Select</button><button type="button" data-mode="launch" aria-pressed="false">Launch</button></div>
  <button id="view-toggle" type="button" aria-expanded="false">View</button>
  <button id="bodies-toggle" type="button" aria-expanded="false">Bodies</button>
</header>
<div id="view-menu" class="view-menu" hidden>
  <label><input id="view-prediction" type="checkbox" checked> Prediction</label>
  <label><input id="view-soi" type="checkbox" checked> SOI markers</label>
  <label><input id="view-labels" type="checkbox" checked> Labels</label>
  <label><input id="view-trails" type="checkbox" checked> Trails</label>
  <label><input id="view-grid" type="checkbox"> Grid</label>
  <label><input id="view-scale" type="checkbox"> Scale bar</label>
  <label class="crt-setting">CRT <select id="crt-intensity" aria-label="CRT intensity"><option value="full">Full</option><option value="low">Reduced</option><option value="off">Off</option></select></label>
  <button id="reset" type="button">Reset view / reference</button>
  <button id="flight-mode" type="button">Return to Flight Ops</button>
  <small>Space pause · . step · 1–4 speed · S select · L launch · F fit · B bodies · G grid · Esc cancel · ? help</small>
</div>
<aside class="instrument-rack" id="inspector" aria-label="Inspector" hidden>
  <nav class="inspector-tabs" aria-label="Inspector pages"><button data-tab="track" class="active" aria-pressed="true">TRACK</button><button data-tab="orbit" aria-pressed="false">ORBIT</button><button data-tab="data" aria-pressed="false">DATA</button></nav>
  <div class="rack-content" id="panel-body"></div>
</aside>
<div id="launch-hint" class="launch-hint" hidden>Drag to set velocity · Esc to cancel</div>
<footer class="front-panel">
  <button id="play" type="button">Pause</button><button id="step" type="button">Step</button>
  <div class="rate-steps" role="group" aria-label="Simulation speed"><button data-speed="1" class="active" aria-pressed="true">1x</button><button data-speed="2" aria-pressed="false">2x</button><button data-speed="4" aria-pressed="false">4x</button><button data-speed="8" aria-pressed="false">8x</button></div>
  <strong id="time">T+ 0.00</strong>
  <div class="view-zoom"><button id="zoom-out" aria-label="Zoom out">−</button><button id="zoom-in" aria-label="Zoom in">+</button><button id="fit">Fit</button></div>
</footer>
<canvas class="crt-noise" aria-hidden="true"></canvas>
</div><div class="crt-glass" aria-hidden="true"></div><div id="crt-boot"><strong>ORBITSIM</strong><span>MEMORY CHECK.... OK</span><span>EPHEMERIS DATABASE.... LOADED</span><span>GRAVITY CORE.... ONLINE</span><span>TRACKING ARRAY.... READY</span><b>SYSTEM READY</b><span>&gt; INITIALISING DISPLAY<span class="boot-cursor">_</span></span></div></div></div>`;
document.querySelector('#flight-mode')!.addEventListener('click', () => location.assign('?mode=flight'));
const canvas = document.querySelector<HTMLCanvasElement>('#space')!,
  ctx = canvas.getContext('2d', { alpha: false })!;
const presetSelect = document.querySelector<HTMLSelectElement>('#preset')!;
for (const name of Object.keys(presets)) presetSelect.add(new Option(name, name));
presetSelect.value = 'Classic Sun–Earth–Moon';

let world: World = presets[presetSelect.value](),
  running = true,
  selected = 'earth',
  tab = 'track',
  tool = 'select',
  speed = 1,
  forecast: Forecast | undefined,
  revision = 0,
  launchPoint: Vec | null = null,
  launchStartScreen: Vec = { x: 0, y: 0 },
  launchDragPixels: Vec = { x: 0, y: 0 },
  launchVelocity: Vec = { x: 0, y: 0 },
  candidate: Body | null = null,
  draggingCamera = false,
  lastPointer: Vec = { x: 0, y: 0 },
  inspectorOpen = false,
  followSelected = false,
  spaceHeld = false,
  draggedBody: Body | null = null,
  downPoint: Vec = { x: 0, y: 0 },
  panStarted = false,
  highlightedEvent = -1;
const viewPrefs = { prediction: true, soi: true, labels: true, trails: true, grid: false, scale: false };
const activePointers = new Map<number, Vec>();
let pinchDistance = 0;
try {
  const saved = JSON.parse(localStorage.getItem('orbitsim-view') || '{}');
  for (const key of Object.keys(viewPrefs) as (keyof typeof viewPrefs)[])
    if (typeof saved[key] === 'boolean') viewPrefs[key] = saved[key];
} catch {}
let camera = { x: 0, y: 0, zoom: 3.2 };
const palette = ['#a8f078', '#548b4c', '#a8f078', '#d0ffad'];
let baselineEnergy = 0,
  candidatePath: Vec[] | undefined,
  lastForecastTime = 0,
  autoFitPrediction = false;
const dpr = () => quality.ratio(shell.dataset.intensity!);

let persistenceStrength = 0.42;
function resize() {
  const d = (perf.dpr = dpr());
  canvas.width = innerWidth * d;
  canvas.height = innerHeight * d;
  canvas.style.width = innerWidth + 'px';
  canvas.style.height = innerHeight + 'px';
  ctx.setTransform(d, 0, 0, d, 0, 0);
  document.documentElement.style.setProperty('--crt-px', `${1 / (devicePixelRatio || 1)}px`);

  resetPersistence();
  draw();
}
addEventListener('resize', resize);
function plotBounds() {
  const panel = inspectorOpen ? Math.min(304, Math.max(264, innerWidth * 0.2)) : 0;
  return { left: 0, top: 64, right: Math.max(1, innerWidth - panel), bottom: Math.max(65, innerHeight - 64) };
}
function plotCenter() {
  const b = plotBounds();
  return { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 };
}
function screen(p: Vec): Vec {
  const c = plotCenter();
  return { x: c.x + (p.x - camera.x) * camera.zoom, y: c.y + (p.y - camera.y) * camera.zoom };
}
function bodyScreen(body: Body): Vec {
  const p = screen(body.pos);
  if (body.name !== 'Moon') return p;
  const parent = world.bodies.find((x) => x.id === body.parent);
  if (parent?.name !== 'Earth') return p;
  const anchor = screen(parent.pos),
    dx = p.x - anchor.x,
    dy = p.y - anchor.y,
    distance = Math.hypot(dx, dy);
  if (distance >= 20) return p;
  const angle = distance > 0.01 ? Math.atan2(dy, dx) : -Math.PI / 2;
  return { x: anchor.x + Math.cos(angle) * 20, y: anchor.y + Math.sin(angle) * 20 };
}
function worldPoint(p: Vec): Vec {
  const c = plotCenter();
  return { x: camera.x + (p.x - c.x) / camera.zoom, y: camera.y + (p.y - c.y) / camera.zoom };
}
function cameraForCurrentLayout(prediction: Vec[] = []) {
  const bounds = plotBounds();
  return cameraForWorld(
    world.bodies,
    innerWidth,
    innerHeight,
    innerWidth - bounds.right,
    prediction,
    bounds.top,
    innerHeight - bounds.bottom,
  );
}
const predictions = new PredictionQueue();
let forecastStart = 0,
  forecastStride = 1,
  settle = 0;
function invalidate() {
  forecast = undefined;
  partial = false;
  revision++;
  scheduleForecast(false, true);
}

function scheduleForecast(preview = false, immediate = false) {
  if (!quality.paths || !viewPrefs.prediction) {
    predictions.cancel();
    return;
  }
  const rev = revision,
    focus = candidate?.id ?? selected;
  let origin = 0;
  predictions.run(
    () => {
      const source = candidate ? { ...world, bodies: [...world.bodies, candidate] } : world;
      origin = lastForecastTime = world.time;
      const b = source.bodies.find((body) => body.id === focus);
      const primary = source.bodies.find((body) => body.id === b?.parent);
      const period = b && primary ? elements(b, primary, world.G).period : Infinity;
      const horizon = Number.isFinite(period)
        ? Math.min(
            candidate ? 2500 : 5000,
            Math.max(candidate ? 300 : 200, Math.ceil((period * 1.2) / world.dt)),
          ) * world.dt
        : candidate
          ? Math.min(2500, Math.max(800, world.dt * 1800))
          : Math.min(5000, Math.max(1200, world.dt * 4200));
      return predictionSteps(source, horizon, rev, focus, preview);
    },
    (result, ms) => {
      if (rev !== revision) return;
      perf.sample('prediction', ms);
      if (candidate) {
        candidatePath = result.paths.get(focus);
      } else {
        forecastStart = origin;
        forecastStride = result.stride;
        for (const [id, points] of result.paths)
          pinEvents(
            points,
            result.events.filter((e) => e.body === id).map((e) => e.pos),
          );
        forecast = result;
        if (autoFitPrediction) {
          Object.assign(camera, cameraForCurrentLayout(result.paths.get(focus)));
          autoFitPrediction = false;
        }
        renderPanel();
      }
      partial = result.partial;
      draw();
    },
    immediate,
  );
}
let partial = false;
function previewDrag() {
  if (!quality.paths || !viewPrefs.prediction) return;
  revision++;
  scheduleForecast(true);
  clearTimeout(settle);
  settle = window.setTimeout(() => scheduleForecast(false, true), 200);
}
// Five short phosphor echoes per body instead of a viewport-sized feedback buffer.
const echoes = new WeakMap<Body, { data: Float64Array; head: number; count: number }>();
function resetPersistence() {
  for (const b of world.bodies) echoes.delete(b);
}
function deposit(body: Body) {
  let echo = echoes.get(body);
  if (!echo) {
    echo = { data: new Float64Array(10), head: 0, count: 0 };
    echoes.set(body, echo);
  }
  echo.data[echo.head] = body.pos.x;
  echo.data[echo.head + 1] = body.pos.y;
  echo.head = (echo.head + 2) % 10;
  echo.count = Math.min(5, echo.count + 1);
}
function paintEchoes() {
  if (!quality.persistence || !persistenceStrength) return;
  const center = plotCenter();
  ctx.fillStyle = '#c4ff9b';
  for (const body of world.bodies) {
    const echo = echoes.get(body);
    if (!echo) continue;
    for (let i = 0; i < echo.count; i++) {
      const k = (echo.head + 8 - i * 2) % 10;
      ctx.globalAlpha = (persistenceStrength * (5 - i)) / 5;
      ctx.beginPath();
      ctx.arc(
        center.x + (echo.data[k] - camera.x) * camera.zoom,
        center.y + (echo.data[k + 1] - camera.y) * camera.zoom,
        1.6,
        0,
        2 * Math.PI,
      );
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}
const isReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const shell = document.querySelector<HTMLElement>('.crt-shell')!;
const paintStatic = createStatic(
  document.querySelector<HTMLCanvasElement>('.crt-noise')!,
  canvas,
  isReducedMotion,
);
function initCRT() {
  const select = document.querySelector<HTMLSelectElement>('#crt-intensity')!;
  let savedIntensity = 'full';
  try {
    savedIntensity = localStorage.getItem('orbitsim-crt-intensity') || 'full';
  } catch {}
  select.value = savedIntensity;
  shell.dataset.intensity = savedIntensity = quality.intensity(savedIntensity);

  persistenceStrength = savedIntensity === 'full' ? 0.42 : savedIntensity === 'low' ? 0.2 : 0;
  select.onchange = () => {
    const level = quality.intensity(select.value);
    shell.dataset.intensity = level;

    persistenceStrength = level === 'full' ? 0.42 : level === 'low' ? 0.2 : 0;
    resize();
    try {
      localStorage.setItem('orbitsim-crt-intensity', level);
    } catch {}
  };
  if (isReducedMotion.matches) document.querySelector('#crt-boot')?.remove();
  else {
    const boot = document.querySelector<HTMLDivElement>('#crt-boot')!;
    let finished = false,
      lines = 0;
    const sequence = Array.from(boot.querySelectorAll<HTMLElement>('span,b'));
    boot.style.display = 'flex';
    sequence.forEach((line) => (line.style.visibility = 'hidden'));
    const finish = () => {
      if (finished) return;
      finished = true;
      clearInterval(interval);
      clearTimeout(timeout);
      boot.style.display = 'none';
      boot.removeEventListener('click', finish);
      window.removeEventListener('keydown', skip, true);
      try {
        localStorage.setItem('orbitsim-crt-booted', '1');
      } catch {}
    };
    const skip = (event: KeyboardEvent) => {
      event.preventDefault();
      finish();
    };
    let interval = 0;
    const timeout = window.setTimeout(finish, 1200);
    try {
      if (localStorage.getItem('orbitsim-crt-booted')) finish();
      else {
        window.addEventListener('keydown', skip, true);
        boot.addEventListener('click', finish, { once: true });
        interval = window.setInterval(() => {
          if (lines < sequence.length) sequence[lines++].style.visibility = 'visible';
        }, 150);
      }
    } catch {
      window.addEventListener('keydown', skip, true);
      interval = window.setInterval(() => {
        if (lines < sequence.length) sequence[lines++].style.visibility = 'visible';
      }, 150);
    }
  }
}

function gridStep(zoom: number) {
  const raw = 74 / Math.max(zoom, 0.0001),
    power = Math.pow(10, Math.floor(Math.log10(raw))),
    ratio = raw / power,
    multiplier = ratio < 1.5 ? 1 : ratio < 3.5 ? 2 : 5;
  return multiplier * power;
}
function bodyInk(body: Body) {
  return body.name === 'Sun' ? '#d0ffad' : body.name === 'Moon' ? '#548b4c' : '#a8f078';
}
const trails = new WeakMap<Body, TrailBuffer>();
function trailFor(b: Body) {
  let result = trails.get(b);
  if (!result) {
    result = new TrailBuffer();
    trails.set(b, result);
  }
  return result;
}
const selectedDash = [6, 5],
  otherDash = [4, 6];
function drawPaths() {
  ctx.save();
  const center = plotCenter(),
    scale = camera.zoom;
  const view = {
    tolerance: quality.tolerance,
    x: center.x - camera.x * scale,
    y: center.y - camera.y * scale,
    scale,
    flip: 1,
    width: innerWidth,
    height: innerHeight,
  };
  if (viewPrefs.trails)
    for (const body of world.bodies) {
      const history = trailFor(body);
      if (history.length > 1) perf.drawn += stroke(ctx, history, view, 'rgba(168,240,120,.39)');
    }
  if (viewPrefs.prediction && forecast) {
    const first = 1 + Math.floor(Math.round((world.time - forecastStart) / world.dt) / forecastStride);
    for (const b of world.bodies) {
      const points = forecast.paths.get(b.id);
      if (!points) continue;
      const active = b.id === selected;
      stroke(
        ctx,
        points,
        view,
        active ? 'rgba(168,240,120,.82)' : 'rgba(168,240,120,.55)',
        first,
        points.length,
        b.pos,
        active ? selectedDash : otherDash,
      );
    }
  }
  if (candidate && candidatePath)
    stroke(ctx, candidatePath, view, '#c4ff9b', 1, candidatePath.length, candidate.pos, selectedDash);
  ctx.restore();
}
let dirty = true;
function draw() {
  dirty = true;
}
function paint() {
  if (!ctx) return;

  ctx.fillStyle = '#030a05';
  ctx.fillRect(0, 0, innerWidth, innerHeight);
  const bounds = plotBounds();
  if (bounds.right <= bounds.left || bounds.bottom <= bounds.top) return;
  ctx.fillStyle = '#07130a';
  ctx.fillRect(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top);
  ctx.save();
  ctx.beginPath();
  ctx.rect(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top);
  ctx.clip();
  if (viewPrefs.grid) {
    const stepSize = gridStep(camera.zoom),
      left = worldPoint({ x: bounds.left, y: bounds.top }),
      right = worldPoint({ x: bounds.right, y: bounds.bottom });
    ctx.strokeStyle = 'rgba(168,240,120,.10)';
    ctx.lineWidth = 1;
    for (let i = Math.floor(left.x / stepSize); i <= Math.ceil(right.x / stepSize); i++) {
      const p = screen({ x: i * stepSize, y: 0 });
      ctx.beginPath();
      ctx.moveTo(p.x, bounds.top);
      ctx.lineTo(p.x, bounds.bottom);
      ctx.stroke();
    }
    for (let i = Math.floor(left.y / stepSize); i <= Math.ceil(right.y / stepSize); i++) {
      const p = screen({ x: 0, y: i * stepSize });
      ctx.beginPath();
      ctx.moveTo(bounds.left, p.y);
      ctx.lineTo(bounds.right, p.y);
      ctx.stroke();
    }
  }
  paintEchoes();
  const pathStart = perf.start();
  perf.stored = perf.drawn = 0;
  for (const b of world.bodies) perf.stored += trailFor(b).length;
  if (quality.paths) drawPaths();
  perf.end('paths', pathStart);
  if (viewPrefs.soi)
    for (const body of world.bodies) {
      const parent = world.bodies.find((x) => x.id === body.parent);
      if (!parent) continue;
      const d = Math.hypot(body.pos.x - parent.pos.x, body.pos.y - parent.pos.y),
        radius = soi(d, body.mass, parent.mass) * camera.zoom;
      if (radius < 9 || radius > Math.max(innerWidth, innerHeight) * 2) continue;
      const p = screen(body.pos);
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = 'rgba(168,240,120,.24)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  if (viewPrefs.prediction && viewPrefs.soi && forecast) {
    const events = forecast.events
      .map((event, index) => ({ event, index, p: screen(event.pos) }))
      .filter(
        (x) =>
          ['SOI entry', 'SOI exit', 'Closest approach'].includes(x.event.kind) &&
          x.p.x >= bounds.left &&
          x.p.x <= bounds.right &&
          x.p.y >= bounds.top &&
          x.p.y <= bounds.bottom,
      );
    const clusters = new Map<string, typeof events>();
    for (const item of events) {
      const key = `${Math.round(item.p.x / 18)},${Math.round(item.p.y / 18)}`;
      const group = clusters.get(key);
      if (group) group.push(item);
      else clusters.set(key, [item]);
    }
    for (const group of clusters.values()) {
      const p = {
          x: group.reduce((n, x) => n + x.p.x, 0) / group.length,
          y: group.reduce((n, x) => n + x.p.y, 0) / group.length,
        },
        active = group.some((x) => x.index === highlightedEvent);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.strokeStyle = active ? '#d0ffad' : '#a8f078';
      ctx.lineWidth = active ? 2 : 1.4;
      ctx.beginPath();
      if (group.some((x) => x.event.kind === 'SOI entry' || x.event.kind === 'SOI exit')) {
        ctx.moveTo(0, -5);
        ctx.lineTo(5, 0);
        ctx.lineTo(0, 5);
        ctx.lineTo(-5, 0);
        ctx.closePath();
      } else ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.stroke();
      if (group.length > 1) {
        ctx.font = '18px VT323';
        ctx.fillStyle = '#d0ffad';
        ctx.fillText(String(group.length), 7, -6);
      }
      if (active) {
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  const labels: { body: Body; point: Vec; radius: number }[] = [];
  for (const body of world.bodies) {
    const p = bodyScreen(body),
      radius = Math.max(4, Math.min(24, body.radius * camera.zoom)),
      ink = bodyInk(body);
    if (quality.bloom)
      for (const halo of [
        { grow: 9, alpha: 0.08 },
        { grow: 4, alpha: 0.16 },
      ]) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius + halo.grow, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(168,240,120,${body.name === 'Sun' ? halo.alpha * 1.25 : halo.alpha})`;
        ctx.fill();
      }
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = ink;
    ctx.fill();
    if (body.name === 'Moon') {
      const actual = screen(body.pos);
      if (Math.hypot(actual.x - p.x, actual.y - p.y) > 1) {
        ctx.beginPath();
        ctx.moveTo(actual.x, actual.y);
        ctx.lineTo(p.x, p.y);
        ctx.strokeStyle = 'rgba(84,139,76,.55)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    if (body.id === selected) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius + 8, 0, Math.PI * 2);
      ctx.strokeStyle = '#d0ffad';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    labels.push({ body, point: p, radius });
  }
  if (viewPrefs.labels) {
    labels.sort((a, b) => Number(b.body.id === selected) - Number(a.body.id === selected));
    const boxes: { left: number; right: number; top: number; bottom: number }[] = [];
    for (const { body, point: p, radius } of labels) {
      const active = body.id === selected;
      ctx.font = `18px VT323`;
      const width = ctx.measureText(body.name).width;
      const options = [
        {
          x: p.x + radius + 7,
          y: p.y + 4,
          left: p.x + radius + 5,
          right: p.x + radius + 9 + width,
          top: p.y - 10,
          bottom: p.y + 7,
        },
        {
          x: p.x - width / 2,
          y: p.y - radius - 8,
          left: p.x - width / 2 - 3,
          right: p.x + width / 2 + 3,
          top: p.y - radius - 22,
          bottom: p.y - radius - 6,
        },
        {
          x: p.x - width / 2,
          y: p.y + radius + 17,
          left: p.x - width / 2 - 3,
          right: p.x + width / 2 + 3,
          top: p.y + radius + 3,
          bottom: p.y + radius + 18,
        },
        {
          x: p.x - radius - 8 - width,
          y: p.y + 4,
          left: p.x - radius - 10 - width,
          right: p.x - radius - 6,
          top: p.y - 10,
          bottom: p.y + 7,
        },
      ];
      const fit = (q: (typeof options)[number]) =>
        q.left >= bounds.left &&
        q.right <= bounds.right &&
        q.top >= bounds.top &&
        q.bottom <= bounds.bottom &&
        boxes.every((x) => q.right < x.left || q.left > x.right || q.bottom < x.top || q.top > x.bottom);
      const choice = options.find(fit);
      if (!choice) continue;
      ctx.fillStyle = active ? '#d0ffad' : '#548b4c';
      const endX = choice.x > p.x ? choice.left : choice.right;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(endX, choice.y - 3);
      ctx.strokeStyle = active ? 'rgba(208,255,173,.65)' : 'rgba(84,139,76,.5)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillText(body.name, choice.x, choice.y);
      boxes.push(choice);
    }
  }
  if (viewPrefs.scale) {
    const value = gridStep(camera.zoom),
      pixels = value * camera.zoom;
    if (pixels > 24 && pixels < 180) {
      const x = bounds.left + 18,
        y = bounds.bottom - 16;
      ctx.strokeStyle = '#a8f078';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + pixels, y);
      ctx.moveTo(x, y - 4);
      ctx.lineTo(x, y + 4);
      ctx.moveTo(x + pixels, y - 4);
      ctx.lineTo(x + pixels, y + 4);
      ctx.stroke();
      ctx.font = '18px VT323';
      ctx.fillStyle = '#a8f078';
      ctx.fillText(`${fmt(value)} u`, x, y - 7);
    }
  }
  if (partial && viewPrefs.prediction) {
    ctx.fillStyle = '#a8f078';
    ctx.font = '18px VT323';
    ctx.fillText('PARTIAL FORECAST', 18, bounds.top + 24);
  }
  if (candidate && launchPoint) {
    const origin = screen(launchPoint),
      tip = { x: launchStartScreen.x + launchDragPixels.x, y: launchStartScreen.y + launchDragPixels.y },
      angle = Math.atan2(launchDragPixels.y, launchDragPixels.x);
    ctx.strokeStyle = '#a8f078';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.lineTo(tip.x, tip.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(tip.x - 8 * Math.cos(angle - 0.45), tip.y - 8 * Math.sin(angle - 0.45));
    ctx.lineTo(tip.x - 8 * Math.cos(angle + 0.45), tip.y - 8 * Math.sin(angle + 0.45));
    ctx.closePath();
    ctx.fillStyle = '#a8f078';
    ctx.fill();
    ctx.font = '18px VT323';
    ctx.fillStyle = '#d0ffad';
    ctx.fillText(`${Math.hypot(launchVelocity.x, launchVelocity.y).toFixed(2)} u/s`, tip.x + 9, tip.y - 8);
  }
  ctx.restore();
}
function fmt(n: number) {
  if (!Number.isFinite(n)) return '∞';
  const a = Math.abs(n);
  return a >= 10000 ? n.toExponential(2) : a >= 100 ? n.toFixed(0) : a >= 10 ? n.toFixed(1) : n.toFixed(2);
}
function stat(label: string, value: string) {
  return `<div class="readout"><span>${label}</span><strong>${value}</strong></div>`;
}
function driftPercent() {
  const diag = diagnostics(world.bodies, world.G, world.softening);
  return baselineEnergy ? Math.abs((diag.energy - baselineEnergy) / baselineEnergy) * 100 : 0;
}
let lastPanel = '';
function renderPanel() {
  if (!inspectorOpen) return;
  let html: string;
  const panel = document.querySelector<HTMLDivElement>('#panel-body')!,
    body = world.bodies.find((x) => x.id === selected) || world.bodies[0];
  if (!body) {
    panel.innerHTML = lastPanel = '<p class="empty">No bodies in this system.</p>';
    return;
  }
  const parent = world.bodies.find((x) => x.id === body.parent),
    orbital = parent ? elements(body, parent, world.G) : null;
  const trackRows = world.bodies
    .map(
      (x) =>
        `<button class="body-card ${x.id === selected ? 'selected' : ''}" data-body="${x.id}"><i class="dot" style="color:${bodyInk(x)};background:${bodyInk(x)}"></i><span>${x.name}</span></button>`,
    )
    .join('');
  const events = (forecast?.events || [])
    .map((event, index) => ({ event, index }))
    .filter(
      (x) => x.event.body === body.id && ['SOI entry', 'SOI exit', 'Closest approach'].includes(x.event.kind),
    );
  if (tab === 'track')
    html = `<div class="inspector-actions"><button id="focus-body" type="button">Focus ${body.name}</button><button id="follow-body" type="button" aria-pressed="${followSelected}">${followSelected ? 'Following' : 'Follow'}</button></div><div class="body-list">${trackRows}</div>`;
  else if (tab === 'orbit') {
    const rows = orbital
      ? [
          stat('Distance', `${fmt(Math.hypot(body.pos.x - parent!.pos.x, body.pos.y - parent!.pos.y))} u`),
          stat('Speed', `${fmt(Math.hypot(body.vel.x - parent!.vel.x, body.vel.y - parent!.vel.y))} u/s`),
          stat('Eccentricity', fmt(orbital.eccentricity)),
          ...(Number.isFinite(orbital.period) ? [stat('Period', `${fmt(orbital.period)} s`)] : []),
        ].join('')
      : `<p class="empty">No orbit relative to another body.</p>`;
    html = `<h2>${body.name}${parent ? ` <span>/ relative to ${parent.name}</span>` : ' <span>/ system primary</span>'}</h2><div class="readouts">${rows}</div><h3>Upcoming events</h3><div class="event-list">${events.map(({ event, index }) => `<button class="event-row ${highlightedEvent === index ? 'selected' : ''}" data-event-index="${index}"><span>${event.kind}</span><span>T+ ${fmt(event.at - world.time)} s</span></button>`).join('') || '<p class="empty">No upcoming events.</p>'}</div>`;
  } else
    html = `<h2>${body.name}</h2><div class="readouts">${stat('Mass', `${fmt(body.mass)} M`)}${stat('Energy drift', `${driftPercent().toFixed(3)}%`)}</div>`;
  if (html === lastPanel) return;
  panel.innerHTML = lastPanel = html;
  panel.querySelectorAll<HTMLButtonElement>('[data-body]').forEach(
    (row) =>
      (row.onclick = () => {
        selected = row.dataset.body!;
        highlightedEvent = -1;
        invalidate();
        renderPanel();
        draw();
      }),
  );
  panel.querySelector<HTMLButtonElement>('#focus-body')?.addEventListener('click', () => {
    camera.x = body.pos.x;
    camera.y = body.pos.y;
    draw();
  });
  panel.querySelector<HTMLButtonElement>('#follow-body')?.addEventListener('click', () => {
    followSelected = !followSelected;
    if (followSelected) {
      camera.x = body.pos.x;
      camera.y = body.pos.y;
    }
    renderPanel();
    draw();
  });
  panel.querySelectorAll<HTMLButtonElement>('[data-event-index]').forEach(
    (row) =>
      (row.onclick = () => {
        highlightedEvent = Number(row.dataset.eventIndex);
        draw();
      }),
  );
}
function syncMode() {
  document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((button) => {
    const active = button.dataset.mode === (tool === 'add' ? 'launch' : 'select');
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  document.querySelector('#launch-hint')!.toggleAttribute('hidden', tool !== 'add');
}
function fitSystem() {
  autoFitPrediction = false;
  Object.assign(camera, cameraForCurrentLayout(viewPrefs.prediction ? forecast?.paths.get(selected) : []));
  draw();
}
function setWorld(name: string) {
  world = presets[name]();
  resetPersistence();
  selected = defaultFocusId(name, world.bodies);
  running = true;
  followSelected = false;
  highlightedEvent = -1;
  baselineEnergy = diagnostics(world.bodies, world.G, world.softening).energy;
  world.bodies.forEach((b) => (b.trail = []));
  document.querySelector<HTMLButtonElement>('#play')!.textContent = 'Pause';
  fitSystem();
  autoFitPrediction = true;
  invalidate();
  renderPanel();
  draw();
}
presetSelect.onchange = () => setWorld(presetSelect.value);
const inspector = document.querySelector<HTMLElement>('#inspector')!,
  bodiesButton = document.querySelector<HTMLButtonElement>('#bodies-toggle')!,
  viewMenu = document.querySelector<HTMLDivElement>('#view-menu')!,
  viewButton = document.querySelector<HTMLButtonElement>('#view-toggle')!;
try {
  inspectorOpen = localStorage.getItem('orbitsim-inspector') === 'true';
} catch {}
inspector.hidden = !inspectorOpen;
bodiesButton.setAttribute('aria-expanded', String(inspectorOpen));
function setInspector(open: boolean) {
  inspectorOpen = open;
  inspector.hidden = !open;
  if (open) renderPanel();
  bodiesButton.setAttribute('aria-expanded', String(open));
  try {
    localStorage.setItem('orbitsim-inspector', String(open));
  } catch {}

  draw();
}
bodiesButton.onclick = () => setInspector(!inspectorOpen);
viewButton.onclick = () => {
  viewMenu.hidden = !viewMenu.hidden;
  viewButton.setAttribute('aria-expanded', String(!viewMenu.hidden));
};
document.querySelector('#reset')!.addEventListener('click', () => {
  viewMenu.hidden = true;
  setWorld(presetSelect.value);
});
document.querySelectorAll<HTMLInputElement>('.view-menu input[type="checkbox"]').forEach((input) => {
  const key = input.id.replace('view-', '') as keyof typeof viewPrefs;
  input.checked = viewPrefs[key];
  input.onchange = () => {
    viewPrefs[key] = input.checked;
    if (key === 'prediction') invalidate();
    try {
      localStorage.setItem('orbitsim-view', JSON.stringify(viewPrefs));
    } catch {}

    draw();
  };
});
document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(
  (button) =>
    (button.onclick = () => {
      document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((item) => {
        const active = item === button;
        item.classList.toggle('active', active);
        item.setAttribute('aria-pressed', String(active));
      });
      tab = button.dataset.tab!;
      renderPanel();
    }),
);
document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(
  (button) =>
    (button.onclick = () => {
      tool = button.dataset.mode === 'launch' ? 'add' : 'select';
      syncMode();
    }),
);
document.querySelector('#play')!.addEventListener('click', () => {
  running = !running;
  document.querySelector('#play')!.textContent = running ? 'Pause' : 'Resume';
});
function advance(emit = false) {
  // Record even while hidden, so re-enabling Trails never bridges a gap.
  for (const body of world.bodies) {
    const trail = trailFor(body);
    if (!trail.length) trail.pushPoint(body.pos);
  }
  step(world);
  for (const body of world.bodies) {
    const trail = trailFor(body);

    trail.pushPoint(body.pos);
    if (emit && quality.persistence && persistenceStrength) deposit(body);
  }
}

document.querySelector('#step')!.addEventListener('click', () => {
  advance();
  invalidate();
  draw();
  renderPanel();
});
document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach(
  (button) =>
    (button.onclick = () => {
      speed = Number(button.dataset.speed);
      document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((item) => {
        const active = item === button;
        item.classList.toggle('active', active);
        item.setAttribute('aria-pressed', String(active));
      });
    }),
);
document.querySelector('#fit')!.addEventListener('click', fitSystem);
document.querySelector('#zoom-out')!.addEventListener('click', () => {
  camera.zoom = Math.max(0.001, camera.zoom / 1.25);
  draw();
});
document.querySelector('#zoom-in')!.addEventListener('click', () => {
  camera.zoom = Math.min(20, camera.zoom * 1.25);
  draw();
});

for (const key of Object.keys(viewPrefs)) {
  const input = document.querySelector<HTMLInputElement>(`#view-${key}`);
  if (input) input.checked = viewPrefs[key as keyof typeof viewPrefs];
}
function pointer(e: { clientX: number; clientY: number }): Vec {
  return { x: e.clientX, y: e.clientY };
}

canvas.addEventListener('pointerdown', (e) => {
  autoFitPrediction = false;
  canvas.setPointerCapture(e.pointerId);
  lastPointer = pointer(e);
  activePointers.set(e.pointerId, { ...lastPointer });
  if (activePointers.size === 2) {
    const pts = [...activePointers.values()];
    pinchDistance = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    draggingCamera = false;
    draggedBody = null;
    return;
  }
  downPoint = { ...lastPointer };
  panStarted = false;
  const p = worldPoint(lastPointer);
  if (tool === 'add' && !spaceHeld && e.button !== 1) {
    launchPoint = p;
    launchStartScreen = { ...lastPointer };
    launchDragPixels = { x: 0, y: 0 };
    candidate = {
      id: 'probe-' + Date.now(),
      name: 'Probe',
      mass: 0.08,
      radius: 1.5,
      color: palette[world.bodies.length % palette.length],
      pos: { ...p },
      vel: { x: 0, y: 0 },
      parent: world.bodies.find((b) => b.id === selected)?.id,
      trail: [],
    };
    launchVelocity = { x: 0, y: 0 };
    draw();
    return;
  }
  if (spaceHeld || e.button === 1) {
    draggingCamera = true;
    return;
  }
  const hit = world.bodies.find(
    (b) =>
      Math.hypot(bodyScreen(b).x - lastPointer.x, bodyScreen(b).y - lastPointer.y) <
      Math.max(12, b.radius * camera.zoom + 5),
  );
  if (hit) {
    selected = hit.id;
    draggedBody = hit;
    highlightedEvent = -1;
    invalidate();
    renderPanel();
    draw();
  } else draggingCamera = true;
});
canvas.addEventListener('pointermove', (e) => {
  const p = pointer(e);
  if (activePointers.has(e.pointerId)) {
    activePointers.set(e.pointerId, p);
    if (activePointers.size >= 2) {
      const pts = [...activePointers.values()],
        center = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
        distance = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinchDistance > 0) {
        const before = worldPoint(center);
        camera.zoom = Math.min(20, Math.max(0.001, camera.zoom * (distance / pinchDistance)));
        const after = worldPoint(center);
        camera.x += before.x - after.x;
        camera.y += before.y - after.y;
        draw();
      }
      pinchDistance = distance;
      return;
    }
  }
  if (candidate && launchPoint) {
    launchDragPixels = { x: p.x - launchStartScreen.x, y: p.y - launchStartScreen.y };
    launchVelocity = launchVelocityForDrag(world, candidate.parent, launchPoint, launchDragPixels);
    candidate.vel = worldVelocityFromRelative(world, candidate.parent, launchVelocity);
    previewDrag();
    draw();
    lastPointer = p;
    return;
  }
  const dx = p.x - lastPointer.x,
    dy = p.y - lastPointer.y;
  if (draggedBody) {
    if (Math.hypot(p.x - downPoint.x, p.y - downPoint.y) > 5) {
      draggedBody.pos = worldPoint(p);
      trailFor(draggedBody).clear();
      echoes.delete(draggedBody);
      followSelected = false;
      previewDrag();
      draw();
    }
    lastPointer = p;
    return;
  }
  if (draggingCamera && Math.hypot(p.x - downPoint.x, p.y - downPoint.y) > 5) {
    panStarted = true;
    camera.x -= dx / camera.zoom;
    camera.y -= dy / camera.zoom;
    draw();
  }
  lastPointer = p;
});
function finishPointer(cancel = false) {
  clearTimeout(settle);
  if (candidate && launchPoint) {
    if (!cancel) {
      candidate.vel = { ...launchVelocity };
      world.bodies.push(candidate);
      selected = candidate.id;
    }
    candidate = null;
    launchPoint = null;
    candidatePath = undefined;
    partial = false;
    invalidate();
    syncMode();
    renderPanel();
    draw();
  }
  if (draggedBody) {
    draggedBody = null;
    invalidate();
    renderPanel();
  }
  draggingCamera = false;
  panStarted = false;
}
canvas.addEventListener('pointerup', (e) => {
  activePointers.delete(e.pointerId);
  if (activePointers.size < 2) pinchDistance = 0;
  finishPointer();
});
canvas.addEventListener('pointercancel', (e) => {
  activePointers.delete(e.pointerId);
  pinchDistance = 0;
  finishPointer(true);
});
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const before = worldPoint(pointer(e));
    camera.zoom = Math.min(20, Math.max(0.001, camera.zoom * Math.exp(-e.deltaY * 0.001)));
    const after = worldPoint(pointer(e));
    camera.x += before.x - after.x;
    camera.y += before.y - after.y;
    draw();
  },
  { passive: false },
);
canvas.addEventListener('dblclick', () => document.documentElement.requestFullscreen?.());
addEventListener('keydown', (e) => {
  const target = e.target;
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
  )
    return;
  if (e.code === 'Space') {
    spaceHeld = true;
    if (!e.repeat) {
      e.preventDefault();
      (document.querySelector('#play') as HTMLButtonElement).click();
    }
    return;
  }
  if (e.key === '.') {
    e.preventDefault();
    (document.querySelector('#step') as HTMLButtonElement).click();
    return;
  }
  if (e.key >= '1' && e.key <= '4') {
    (
      document.querySelector(`[data-speed="${Math.pow(2, Number(e.key) - 1)}"]`) as HTMLButtonElement
    )?.click();
    return;
  }
  if (e.key === 'Escape') {
    if (candidate) finishPointer(true);
    else if (!viewMenu.hidden) {
      viewMenu.hidden = true;
      viewButton.setAttribute('aria-expanded', 'false');
    } else if (inspectorOpen) setInspector(false);
    return;
  }
  const key = e.key.toLowerCase();
  if (key === 's') {
    tool = 'select';
    syncMode();
  }
  if (key === 'l') {
    tool = 'add';
    syncMode();
  }
  if (key === 'f') fitSystem();
  if (key === 'b') setInspector(!inspectorOpen);
  if (key === 'g') {
    const input = document.querySelector<HTMLInputElement>('#view-grid')!;
    input.checked = !input.checked;
    input.dispatchEvent(new Event('change'));
  }
  if (e.key === '?') {
    viewMenu.hidden = false;
    viewButton.setAttribute('aria-expanded', 'true');
  }
});
addEventListener('keyup', (e) => {
  if (e.code === 'Space') spaceHeld = false;
});
const timeOutput = document.querySelector('#time')!;
let lastDisplay = NaN,
  lastUI = -Infinity,
  lastGlow = 0;
function animate(now = performance.now()) {
  const start = perf.start();

  if (running && world.bodies.length) {
    dirty = true;
    const glow = quality.persistence && !!persistenceStrength && now - lastGlow >= 1000 / 25;
    if (glow) {
      lastGlow = now;
    }
    const phys = perf.start();
    for (let i = 0; i < speed; i++) advance(glow && i === speed - 1);
    perf.end('physics', phys);
    // Retain the valid future while refreshing it, including at 8x playback.
    if (
      world.time - lastForecastTime > 20 &&
      !predictions.busy &&
      !candidate &&
      !draggedBody &&
      quality.paths &&
      viewPrefs.prediction
    ) {
      scheduleForecast();
    }
  }
  if (followSelected) {
    const body = world.bodies.find((x) => x.id === selected);
    if (body) {
      camera.x = body.pos.x;
      camera.y = body.pos.y;
    }
  }
  if (now - lastUI >= 100 && lastDisplay !== world.time) {
    lastDisplay = world.time;
    const ui = perf.start();
    lastUI = now;
    timeOutput.textContent = 'T+ ' + fmt(world.time);
    renderPanel();
    perf.end('ui', ui);
  }
  if (dirty) {
    dirty = false;
    const drawStart = perf.start();
    paint();
    perf.end('draw', drawStart);
  }
  const crt = perf.start();
  if (quality.noise) paintStatic(now, shell.dataset.intensity!);
  perf.end('crt', crt);
  perf.frame(now, start);
  requestAnimationFrame(animate);
}
quality.onChange = () => {
  predictions.economy = quality.economy;
  resetPersistence();
  if (dpr() !== perf.dpr) resize();
  else draw();
};
initCRT();
setWorld(presetSelect.value);
resize();
renderPanel();
syncMode();
animate();
