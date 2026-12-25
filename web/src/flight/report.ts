import { relative } from './encounters.ts';
import type { MissionDefinition } from './campaign.ts';
import { craftOf, orbit, primary, type Flight } from './model.ts';
import { speedOf, longitude, touchdown, CHUTE } from './entry.ts';
import { score, multiplier } from './scoring.ts';
import { clock } from './plot.ts';
export const row = (label: string, value: string) =>
  '<div class="row">' + label + '<b>' + value + '</b></div>';
export const ms = (v: number) => v.toFixed(1) + ' m/s';
export function readings(f: Flight, actual = true) {
  const g = f.objective;
  const measure = (label: string, value: string, goal: string) =>
    row(label, (actual ? value + ' / ' : '') + goal);
  let html = '';
  if (g.type === 'reach_orbit') {
    const el = orbit(f.world);
    const band = g.low + '–' + g.high + ' km';
    html =
      measure('Ap', el.ap.toFixed(1), band) +
      measure('Pe', el.pe.toFixed(1), band) +
      measure('Eccentricity', el.e.toFixed(4), '&lt; ' + g.eccentricity);
  }
  if (g.type === 'land') {
    const ship = craftOf(f.world),
      ref = primary(f.world);
    html =
      measure('Speed', speedOf(ship, ref).toFixed(1), '≤ ' + g.speed + ' m/s') +
      measure('Bonus zone', longitude(ship.pos, ref).toFixed(1) + '°', g.zone + '° ±' + g.tolerance + '°');
  }
  if (g.type === 'closest_approach' || g.type === 'capture') {
    const target = f.world.bodies.find((b) => b.id === g.target)!;
    const nav = relative(craftOf(f.world), target);
    if (g.type === 'closest_approach') {
      html =
        measure('CA', (f.progress.closest ?? nav.radii).toFixed(3), g.low + '–' + g.high + ' Rm') +
        measure('Speed', (f.progress.speed ?? nav.speed).toFixed(1), '≤ ' + g.speed + ' m/s');
    } else {
      const el = orbit(f.world);
      html =
        measure('Energy', nav.energy.toFixed(3), '&lt; 0 km²/s²') +
        measure('Pe', (1 + el.pe / target.radius).toFixed(3), '≥ ' + g.low + ' Rm') +
        measure('Ap', (1 + el.ap / target.radius).toFixed(3), '≤ ' + g.high + ' Rm') +
        measure('Eccentricity', el.e.toFixed(4), '≤ ' + g.eccentricity);
    }
  }
  if (g.type === 'rendezvous') {
    const nav = relative(
      craftOf(f.world),
      f.world.bodies.find((b) => b.id === g.target)!,
    );
    html =
      measure('Range', nav.km.toFixed(3), '≤ ' + g.km + ' km') +
      measure('Relative', nav.speed.toFixed(2), '≤ ' + g.speed + ' m/s');
  }
  if (g.type === 'escape') {
    const nav = relative(craftOf(f.world), primary(f.world));
    html =
      measure('C3', (nav.energy * 2).toFixed(2), '≥ ' + g.c3 + ' km²/s²') +
      measure('Radius', (nav.km / g.home).toFixed(4), '≥ ' + g.multiple + ' AU') +
      measure('Radial', nav.radial.toFixed(2), '&gt; 0 km/s');
  }
  if (g.type === 'flyby') {
    const p = f.progress;
    html =
      measure('Perijove', p.closest?.toFixed(2) ?? '—', g.low + '–' + g.high + ' RJ') +
      measure('Energy gain', p.gain?.toFixed(2) ?? '—', '&gt; ' + g.gain + ' km²/s²');
    if (actual)
      html += row(
        'In / out at ' + g.boundary + ' RJ',
        (p.inbound?.toFixed(2) ?? '—') + ' / ' + (p.outbound?.toFixed(2) ?? '—'),
      );
  }
  if ('hold' in g)
    html += measure('Hold', Math.floor(f.hold).toString(), (f.progress.requiredHold ?? g.hold) + ' s');
  return html;
}
export function report(f: Flight, m: MissionDefinition) {
  if (f.phase === 'briefing' || f.phase === 'flight')
    return (
      '<p>' +
      m.brief +
      '</p>' +
      readings(f, false) +
      row('Budget', ms(m.budget)) +
      row('Time limit', clock(m.deadline)) +
      '<p>' +
      m.lesson +
      '</p><small>Starts paused · Space to play</small>'
    );
  const result = score(f, m);
  const contact = touchdown(speedOf(craftOf(f.world), primary(f.world)));
  const chute = f.entry.deployment;
  const reason = {
    success: f.progress.captured
      ? 'Soft capture confirmed. Held position and velocity alongside Relay for 60 seconds.'
      : f.objective.type === 'land'
        ? contact + (f.progress.optional ? ' inside the recovery zone.' : ' outside the bonus zone.')
        : 'All required limits met.',
    impact: contact + '. Contact speed exceeded the safe limit.',
    landed: 'Safe landing. The orbital objective was incomplete.',
    burnup: 'Heating overwhelmed the shield. Try a shallower entry.',
    failed: f.progress.reason,
  }[f.phase];
  const p = result.parts;
  return (
    '<p>' +
    reason +
    '</p>' +
    (result.medal
      ? row(result.medal, result.total + ' / 1000') +
        '<small>Complete ' +
        p.completion +
        ' · Δv ' +
        p.fuel +
        ' · Time ' +
        p.time +
        '<br>Precision ' +
        p.precision +
        ' · Safety ' +
        p.safety +
        ' · Bonus ' +
        p.optional +
        '</small>'
      : '') +
    (f.assists ? row('Assist multiplier', Math.round(multiplier(f.assists) * 100) + '%') : '') +
    '<h3>ACTUAL / REQUIRED</h3>' +
    readings(f) +
    (f.objective.type === 'land'
      ? row(
          'Peak heat / shield',
          Math.round(f.entry.peak * 100) + '% / ' + Math.round(f.entry.shield * 100) + '%',
        ) +
        row('Chute', chute ? chute.height.toFixed(2) + ' km · ' + ms(chute.speed) : 'Closed') +
        row('Envelope', '≤ ' + CHUTE.height + ' km · ≤ ' + CHUTE.speed + ' m/s')
      : '') +
    row('Δv', f.used.toFixed(1) + ' / ' + m.budget + ' m/s') +
    row('Time', clock(f.world.time) + ' / ' + clock(m.deadline)) +
    (f.phase === 'landed' || f.phase === 'impact'
      ? row('Contact', ms(speedOf(craftOf(f.world), primary(f.world))))
      : '') +
    '<h3>FLIGHT LESSON</h3><p>' +
    m.lesson +
    '</p>'
  );
}
