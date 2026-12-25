import { Plume, randomSource } from './effects';
import { mission } from './missions';
import { touchdown } from './entry';
import { stroke, pinEvents } from '../paths';
import type { TrailBuffer } from '../trails';
import { perf, quality } from '../perf';
import { craftOf, pending, primary, type Flight, type Mark } from './model.ts';
import type { Forecast, Sample } from './forecast.ts';
import type { Vec } from '../engine/types.ts';

const ink = '#a8f078',
  bright = '#dcffc2',
  muted = '#77ba64',
  dark = '#040d07';
export const distance = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);
export const clock = (t: number) =>
  [Math.floor(t / 3600), Math.floor(t / 60) % 60, Math.floor(t) % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':');
export const altitude = (n: number) => (Number.isFinite(n) ? Math.round(n) + ' km' : 'ESCAPE');
export type Axis = 'radial' | 'prograde';
export type Handle = { id: number; point: Vec; axis?: Axis; direction: Vec; sensitivity: number };
export type Scene = {
  flight: Flight;
  path?: Forecast;
  selection?: number;
  ghost?: Sample;
  trail: Vec[] | TrailBuffer;
  labels: boolean;
  traces: boolean;
  follow: boolean;
  grid: boolean;
};

// Orthographic outline of the Atlantic hemisphere in a unit disc.
const land = new Path2D(`
 M -98 -12 L -92 -35 -82 -52 -69 -68 -54 -76 -43 -73 -45 -66 -31 -65
 -39 -53 -31 -49 -26 -53 -22 -44 -34 -40 -35 -33 -42 -30 -46 -20 -51 -17
 -52 -10 -56 -17 -64 -16 -66 -10 -59 -4 -58 1 -49 4 -58 6 -68 -1 -76 -5 -83 -18 Z
 M -48 2 L -39 0 -31 3 -25 4 -21 10 -11 12 -8 18 -14 27 -15 35 -23 38
 -28 48 -34 51 -34 57 -39 66 -37 76 -31 81 -40 80 -47 70 -50 56 -51 42
 -53 36 -59 28 -62 20 -58 13 -58 8 Z
 M -34 -78 L -21 -87 1 -91 10 -85 0 -74 -11 -71 -16 -63 -22 -61 Z
 M 17 -24 L 24 -34 38 -36 41 -32 52 -31 57 -25 64 -26 72 -11 83 -13
 79 -2 72 6 72 18 67 21 68 30 62 38 57 44 50 45 45 35 44 28 39 21
 42 15 38 7 40 0 33 -3 25 -1 15 -4 11 -13 Z
 M 23 -38 L 25 -46 33 -47 28 -51 40 -53 46 -60 36 -62 42 -73 55 -76
 70 -67 82 -54 92 -33 95 -18 84 -18 78 -14 70 -23 66 -30 56 -34
 58 -39 51 -41 47 -36 40 -44 36 -45 37 -40 32 -37 Z
 M 24 -55 L 23 -64 27 -65 30 -56 Z M 75 25 L 79 21 77 33 73 35 Z
 M -57 81 Q -13 99 37 87 L 45 90 Q 0 118 -57 81 Z`);

function globe(ctx: CanvasRenderingContext2D, p: Vec, r: number) {
  const { x, y } = p;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.22);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, 2 * Math.PI);
  ctx.shadowBlur = quality.bloom ? 16 : 0;
  ctx.shadowColor = '#508d45';
  ctx.fillStyle = '#091b10';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#93da77';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.clip();
  ctx.save();
  ctx.scale(r / 100, r / 100);
  ctx.fillStyle = '#285132';
  ctx.fill(land);
  ctx.strokeStyle = '#4c8047';
  ctx.lineWidth = 75 / r;
  ctx.stroke(land);
  ctx.restore();
  ctx.strokeStyle = '#86d97850';
  ctx.lineWidth = 1;
  for (let i = -5; i <= 5; i++) {
    const a = (i * Math.PI) / 12;
    ctx.beginPath();
    ctx.ellipse(0, r * Math.sin(a), r * Math.cos(a), r * 0.075 * Math.cos(a), 0, 0, 2 * Math.PI);
    ctx.stroke();
    if (i > 0) {
      ctx.beginPath();
      ctx.ellipse(0, 0, r * Math.sin(a), r, 0, 0, 2 * Math.PI);
      ctx.stroke();
    }
  }
  const shade = ctx.createLinearGradient(-r, 0, r, 0);
  shade.addColorStop(0, '#9ddd7222');
  shade.addColorStop(0.55, '#05100838');
  shade.addColorStop(1, '#030c07ec');
  ctx.fillStyle = shade;
  ctx.fillRect(-r, -r, 2 * r, 2 * r);
  ctx.restore();
}

export function createPlot(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const camera = { x: 0, y: 0, scale: 1 };
  let width = 0,
    height = 0,
    cx = 0,
    cy = 0,
    base = 1;
  let viewRadius = 10400,
    origin = { x: 0, y: 0 },
    lastMission = '';
  let briefing = false;
  const updateScale = () => (base = Math.max(25, Math.min(cx - 40, cy - 100)) / viewRadius);
  const handles: Handle[] = [];
  const screen = ({ x, y }: Vec) => ({
    x: cx + (x - camera.x) * base * camera.scale,
    y: cy - (y - camera.y) * base * camera.scale,
  });
  const random = randomSource(31),
    plume = new Plume();
  const stars = Array.from({ length: 800 }, () => [random(), random(), random()]);
  const sky = document.createElement('canvas'),
    planet = document.createElement('canvas');
  const glow = document.createElement('canvas');
  glow.width = glow.height = 48;
  const light = glow.getContext('2d')!;
  const gradient = light.createRadialGradient(24, 24, 1, 24, 24, 22);
  gradient.addColorStop(0, '#a8f07888');
  gradient.addColorStop(1, '#a8f07800');
  light.fillStyle = gradient;
  light.fillRect(0, 0, 48, 48);
  let lastBloom = false;
  function drawEarth(center: Vec, r: number) {
    if (
      center.x + r + 24 < 0 ||
      center.x - r - 24 > width ||
      center.y + r + 24 < 0 ||
      center.y - r - 24 > height
    )
      return;
    const px = Math.max(128, Math.min(1536, Math.ceil((r * perf.dpr) / 64) * 128));
    if (planet.width !== px + 48 || lastBloom !== quality.bloom) {
      planet.width = planet.height = px + 48;
      lastBloom = quality.bloom;
      globe(planet.getContext('2d')!, { x: px / 2 + 24, y: px / 2 + 24 }, px / 2);
    }
    const size = (r * planet.width) / px;
    ctx.drawImage(planet, center.x - size, center.y - size, size * 2, size * 2);
  }
  function resize(right: number, bottom: number) {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const ratio = (perf.dpr = quality.ratio(quality.level));
    if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
    if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (sky.width !== canvas.width || sky.height !== canvas.height) {
      sky.width = canvas.width;
      sky.height = canvas.height;
      const back = sky.getContext('2d', { alpha: false })!;
      back.setTransform(ratio, 0, 0, ratio, 0, 0);
      back.fillStyle = '#030a05';
      back.fillRect(0, 0, width, height);
      for (const [x, y, v] of stars) {
        back.fillStyle = v > 0.93 ? '#7eb675' : '#325538';
        back.fillRect(x * width, y * height, 1 + v * v, 1 + v * v);
      }
    }
    cx = (width - right) / 2;
    cy = (height - bottom) / 2;
    updateScale();
  }
  function zoom(factor: number, p: Vec = { x: cx, y: cy }) {
    const old = camera.scale;
    camera.scale = Math.max(0.15, Math.min(25, old * factor));
    const shift = (1 / old - 1 / camera.scale) / base;
    camera.x += (p.x - cx) * shift;
    camera.y -= (p.y - cy) * shift;
  }
  function pan(x: number, y: number) {
    camera.x -= x / (base * camera.scale);
    camera.y += y / (base * camera.scale);
  }
  function fit() {
    camera.x = origin.x;
    camera.y = origin.y;
    camera.scale = 1;
  }
  function line(a: Vec, b: Vec, color: string, w = 1) {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.stroke();
  }
  function dot(p: Vec, r: number, color: string, fill = dark) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  function text(p: Vec, label: string, color = ink, align: CanvasTextAlign = 'center') {
    ctx.font = '20px VT323, monospace';
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = dark;
    ctx.lineWidth = 4;
    if (color !== dark) ctx.strokeText(label, p.x, p.y);
    ctx.fillStyle = color;
    ctx.fillText(label, p.x, p.y);
  }
  const dash = [7, 5];
  let pinned: Forecast | undefined;
  function gizmo(mark: Mark, selected: boolean, index: number) {
    const p = screen(mark.pos);
    if (mark.kind === 'chute') {
      dot(p, 10, bright, selected ? bright : dark);
      text(p, 'C', selected ? dark : bright);
      handles.push({ id: mark.id, point: p, direction: { x: 0, y: 0 }, sensitivity: 1 });
      return;
    }
    if (selected) {
      for (const axis of ['prograde', 'radial'] as const) {
        const direction = { x: mark[axis].x, y: -mark[axis].y };
        for (const sign of [-1, 1]) {
          const point = { x: p.x + direction.x * sign * 54, y: p.y + direction.y * sign * 54 };
          const color = axis === 'radial' ? ink : bright;
          line(p, point, color, 1.5);
          dot(point, 12, color);
          text(point, (sign > 0 ? '+' : '-') + (axis === 'radial' ? 'R' : 'P'), color);
          handles.push({
            id: mark.id,
            point,
            axis,
            direction,
            sensitivity: Math.max(0.1, Math.min(20, 0.002 * mark.speed)),
          });
        }
      }
    }
    dot(p, 10, bright, selected ? bright : dark);
    text(p, String(index + 1), selected ? dark : bright);
    handles.push({ id: mark.id, point: p, direction: { x: 0, y: 0 }, sensitivity: 1 });
  }
  function draw(scene: Scene) {
    const { flight: f, path, selection, ghost } = scene,
      w = f.world,
      earth = primary(w),
      ship = craftOf(w);
    if (f.mission !== lastMission) {
      lastMission = f.mission;
      briefing = false;
      const view = mission(f.mission).view;
      origin = view ?? { x: 0, y: 0 };
      viewRadius = view?.radius ?? 10400;
      updateScale();
      fit();
    }
    if (f.phase === 'briefing' && !briefing && earth.id === 'earth') {
      Object.assign(camera, ship.pos);
      camera.scale = 1.8;
    }
    briefing = f.phase === 'briefing';
    if (scene.follow) Object.assign(camera, ship.pos);
    const center = screen(earth.pos),
      r = earth.radius * base * camera.scale;
    handles.length = 0;
    ctx.drawImage(sky, 0, 0, width, height);
    const now = performance.now();
    const shaking = plume.active(now);
    if (shaking) {
      ctx.save();
      const amount = plume.shake(now);
      ctx.translate(amount * Math.sin(now * 0.15), amount * Math.cos(now * 0.18));
    }
    if (scene.grid) {
      for (let x = center.x % 72; x < width; x += 72) line({ x, y: 0 }, { x, y: height }, '#17331c');
      for (let y = center.y % 72; y < height; y += 72) line({ x: 0, y }, { x: width, y }, '#17331c');
    }
    for (const body of w.bodies) {
      if (!body.radius) continue;
      const p = screen(body.pos),
        radius = Math.max(3, body.radius * base * camera.scale);
      if (body.id === 'earth') drawEarth(p, radius);
      else {
        dot(p, radius, muted, '#19341e');
        if (body.id === 'moon') {
          for (const [x, y, size] of [
            [-0.38, -0.36, 0.22],
            [0.29, 0.33, 0.26],
            [0.41, -0.49, 0.12],
            [-0.06, 0.65, 0.11],
            [-0.64, 0.15, 0.14],
          ])
            dot({ x: p.x + radius * x, y: p.y + radius * y }, radius * size, '#3e613b', '#122718');
        }
      }
      if (scene.labels && radius > 40) text(p, '+ ' + body.name.toUpperCase(), muted);
    }
    const goal = f.objective;
    if (goal.type === 'flyby') {
      ctx.beginPath();
      ctx.arc(center.x, center.y, r * goal.boundary, 0, 2 * Math.PI);
      ctx.strokeStyle = muted;
      ctx.lineWidth = 1;
      ctx.stroke();
      if (scene.labels) text({ x: center.x, y: center.y - r * goal.boundary + 14 }, '60 RJ', muted);
      if (scene.labels && r <= 40) text({ x: center.x, y: center.y - 20 }, 'JUPITER', ink);
    }
    if (goal.type === 'escape') {
      ctx.beginPath();
      ctx.arc(center.x, center.y, goal.multiple * goal.home * base * camera.scale, 0, 2 * Math.PI);
      ctx.strokeStyle = muted;
      ctx.lineWidth = 1;
      ctx.stroke();
      if (scene.labels) text({ x: center.x, y: center.y + 24 }, 'SUN', muted);
    }
    if (goal.type === 'land') {
      const angle = (-goal.zone * Math.PI) / 180,
        half = (goal.tolerance * Math.PI) / 180;
      ctx.beginPath();
      ctx.arc(center.x, center.y, r + 4, angle - half, angle + half);
      ctx.lineWidth = 5;
      ctx.strokeStyle = bright;
      ctx.stroke();
      if (scene.labels)
        text(
          { x: center.x + (r - 32) * Math.cos(angle), y: center.y + (r - 32) * Math.sin(angle) },
          'ZONE',
          bright,
        );
    }
    // The edge follows the physical interface at every zoom.
    for (const b of w.bodies) {
      if (!b.atmosphere) continue;
      const origin = screen(b.pos),
        unit = base * camera.scale;
      const thickness = b.atmosphere.height * unit;
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, b.radius * unit + thickness / 2, 0, Math.PI * 2);
      ctx.lineWidth = thickness;
      ctx.strokeStyle = '#8efa7b38';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, (b.radius + b.atmosphere.height) * unit, 0, Math.PI * 2);
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#99e88399';
      ctx.stroke();
    }

    const pathStart = perf.start();
    perf.stored = scene.trail.length;
    const scale = base * camera.scale;
    const view = {
      tolerance: quality.tolerance,
      x: cx - camera.x * scale,
      y: cy + camera.y * scale,
      scale,
      flip: -1,
      width,
      height,
    };
    perf.drawn = quality.paths && scene.traces ? stroke(ctx, scene.trail, view, '#659f57') : 0;
    if (quality.paths && path) {
      if (pinned !== path) {
        const events = path.marks.map((m) => m.pos);
        if (path.ap) events.push(path.ap);
        if (path.pe) events.push(path.pe);
        if (path.ca) events.push(path.ca);
        if (path.entryAt) events.push(path.entryAt);
        if (path.terminal) events.push(path.terminal);
        pinEvents(path.points, events);
        pinned = path;
      }
      const points = path.points;
      let first = 0,
        end = points.length;
      while (first < end && points[first].time < w.time) first++;
      while (end > first && points[end - 1].time > path.drawUntil + 15) end--;
      stroke(ctx, points, view, ink, first, end, ship.pos, dash);
    }
    perf.end('paths', pathStart);
    if (quality.paths && path) {
      for (const key of ['ap', 'pe'] as const) {
        const at = path[key];
        if (goal.type === 'flyby' || goal.type === 'closest_approach') continue;
        if (!at || !scene.labels || at.time < w.time) continue;
        if (
          selection &&
          path.marks.some((m) => m.id === selection && distance(screen(m.pos), screen(at)) < 75)
        )
          continue;
        const p = screen(at),
          sign = p.x < center.x ? -1 : 1;
        dot(p, 4, ink);
        const anchor = { x: p.x + sign * 19, y: p.y + (p.y < center.y ? -32 : 32) };
        line(p, anchor, muted);
        const align =
          anchor.x < 112 ? 'left' : anchor.x > 2 * cx - 112 ? 'right' : sign < 0 ? 'right' : 'left';
        text(anchor, key.toUpperCase() + ' ' + altitude(path.result[key]), ink, align);
      }
      if (path.terminal) {
        const p = screen(path.terminal);
        const live = screen(ship.pos),
          near = distance(live, p) < 110;
        const dir = near ? (p.x >= live.x ? 1 : -1) : p.x < cx ? 1 : -1;
        const anchor = {
          x: p.x + dir * 42,
          y: p.y + (near ? (p.y >= live.y ? 52 : -52) : p.y < cy ? 44 : -44),
        };
        const label = path.terminal.outcome === 'burnup' ? 'BURN-UP' : touchdown(path.terminal.speed);
        line(p, anchor, ink);
        if (path.terminal.outcome === 'landed') {
          for (const side of [-1, 1]) {
            line({ x: p.x + side * 10, y: p.y }, { x: p.x + side * 16, y: p.y }, bright, 1.5);
            line({ x: p.x, y: p.y + side * 10 }, { x: p.x, y: p.y + side * 16 }, bright, 1.5);
          }
        }
        ctx.strokeStyle = bright;
        ctx.lineWidth = 2;
        ctx.strokeRect(p.x - 6, p.y - 6, 12, 12);
        text(anchor, label, bright, dir > 0 ? 'left' : 'right');
      }
      if (path.ca && f.target && path.ca.time >= w.time) {
        const p = screen(path.ca);
        dot(p, 5, bright);
        text(
          { x: p.x, y: p.y - 21 },
          'CA ' +
            (goal.type === 'flyby' && f.target === goal.target
              ? (path.ca.distance / earth.radius).toFixed(2) + ' RJ'
              : altitude(path.ca.distance)),
          bright,
        );
      }
    }

    for (const b of w.bodies) {
      const p = screen(b.pos);
      if (b.id === 'beacon') {
        ctx.fillStyle = muted;
        ctx.fillRect(p.x - 4, p.y - 4, 8, 8);
        if (scene.labels) text({ x: p.x, y: p.y - 18 }, 'RELAY', muted);
      }
      if (f.target === b.id && b !== earth) {
        ctx.strokeStyle = bright;
        ctx.lineWidth = 2;
        ctx.strokeRect(p.x - 13, p.y - 13, 26, 26);
        text({ x: p.x, y: p.y + 28 }, 'TGT', bright);
      }
    }
    const craft = screen(ship.pos);
    if (shaking) plume.draw(ctx, craft.x, craft.y, now);
    ctx.save();
    if (quality.bloom) ctx.drawImage(glow, craft.x - 24, craft.y - 24);
    ctx.translate(craft.x, craft.y);
    ctx.rotate(Math.atan2(earth.vel.y - ship.vel.y, ship.vel.x - earth.vel.x));
    if (f.entry.deployed) {
      ctx.strokeStyle = bright;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(-28, 0, 17, Math.PI / 2, Math.PI * 1.5);
      ctx.lineTo(-28, 17);
      ctx.fillStyle = '#193e24';
      ctx.fill();
      ctx.stroke();
      for (const y of [-17, 0, 17]) line({ x: -28, y }, { x: -5, y: 0 }, ink, 1.2);
    }
    const heat = Math.min(1, f.entry.heat);
    if (heat > 0.015) {
      ctx.save();
      ctx.globalAlpha = Math.sqrt(heat);
      if (quality.bloom) ctx.drawImage(glow, -40, -40, 80, 80);
      for (let i = -3; i <= 3; i++) {
        const length =
          (26 + heat * 74) * (1 - 0.1 * Math.abs(i)) * (0.88 + 0.12 * Math.sin(i * 8 + w.time * 3));
        line(
          { x: 7 - Math.abs(i) * 3, y: i * 2.8 },
          { x: -length, y: i * (3 + heat * 2) },
          i === 0 ? bright : ink,
          1.4 + heat * 1.4,
        );
      }
      ctx.beginPath();
      ctx.arc(0, 0, 14, -1.4, 1.4);
      ctx.lineWidth = 2 + heat * 3;
      ctx.strokeStyle = bright;
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.moveTo(13, 0);
    ctx.lineTo(-9, -8);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-9, 8);
    ctx.closePath();
    ctx.fillStyle = bright;

    ctx.fill();
    ctx.restore();
    if (scene.labels && !path?.terminal && !selection && !ghost && !f.entry.deployed && heat < 0.12)
      text({ x: craft.x + 16, y: craft.y - 10 }, 'KESTREL', bright, 'left');
    const nodes = pending(f);
    for (const mark of path?.marks ?? []) {
      const index = nodes.findIndex((n) => n.id === mark.id);
      if (index >= 0) gizmo(mark, selection === mark.id, index);
    }
    if (ghost) {
      const p = screen(ghost);
      dot(p, 8, bright);
      const below = p.y < 126 || (p.y < center.y && p.y < 2 * cy - 124);
      text(
        { x: Math.max(65, Math.min(2 * cx - 65, p.x)), y: p.y + (below ? 30 : -30) },
        'T+' + clock(ghost.time),
        bright,
      );
    }
    if (shaking) ctx.restore();
  }
  return { screen, draw, fit, pan, zoom, resize, handles, plume };
}
