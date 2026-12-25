# OrbitSim — Flight Ops and Gravity Lab

![OrbitSim](https://img.shields.io/badge/OrbitSim-N--Body%20Gravity-10151f) ![TypeScript](https://img.shields.io/badge/TypeScript-Canvas%202D-blue) ![Physics](https://img.shields.io/badge/Physics-Newtonian%20N--Body-7ce5b1) ![Status](https://img.shields.io/badge/status-In%20Development-orange) ![License](https://img.shields.io/badge/license-MIT-green)

OrbitSim opens in **FLIGHT OPS**, a two-dimensional orbital maneuver game. Choose **LAB** in the mode selector to run the original sandbox. In LAB, use **View → Return to Flight Ops** to switch back. Switching modes starts a fresh flight. Campaign records stay in the browser.

The [seven-mission campaign](docs/campaign.md) covers orbit insertion, lunar interception and capture, rendezvous, system escape, a Jovian gravity assist and reentry. Finish First Orbit to unlock missions 02 and 07.

## First Orbit

Kestrel starts paused three minutes before the high point of a 600 × 3,500 km Earth orbit. Bring both apsides into the 3,450–3,550 km band with eccentricity below 0.01 for 60 simulated seconds. Only the live trajectory counts. The mission budget is 850 m/s.

1. Choose **01 First Orbit** and start the mission. Press **N** and click the dashed path at **AP**. The dim solid line records actual flight.
2. In **DATA**, increase prograde while watching the predicted Pe. Near T+180 s, +575 m/s prograde and zero radial is a working solution. Press Enter to leave a numeric field.
3. Press **E** to arm the selected burn, then **W** to approach the next node. For a faster manual approach, select 100× and press Play. The last ten seconds run at 1×. An unarmed burn stops the clock exactly at the node.
4. Use **ORBIT** to check the live hold. After the burn you can increase warp again. **View → Retry Mission** resets the flight.

| Flight control | Action |
|---|---|
| Space · [ / ] | Play or pause · decrease or increase warp |
| N · 1–3 · Delete · Esc | Place a node · select by time order · delete · cancel |
| Drag P or R · drag centre | Adjust prograde or radial impulse · move the time along the incoming trajectory |
| Shift / Ctrl while dragging | Fine / coarse sensitivity |
| Up / Down in a field | Adjust by 1, or by 10 with Shift and 0.1 with Ctrl |
| E · W | Arm or disarm selection · warp towards the next burn |
| C · + Parachute | Insert a chute at the next predicted deployment window |
| F8 | Toggle the [performance HUD](docs/performance.md) |
| T then click · TRACK | Select a target and inspect closest approach |
| F · Z · drag space · wheel | Follow Kestrel · fit · pan · zoom |

The flight worker uses kilometres and seconds, with impulses converted from m/s. Each scenario specifies its gravity sources. Kestrel and Relay are massless test particles. Forecasts clone the full world and apply up to three planned actions in time order. Each burn uses the local frame at its event time. Encounter forecasts run to the mission deadline. For First Orbit and Reentry a prediction covers two orbital periods with a six-hour minimum and a two-year maximum, subject to 100,000 integration steps and 1,600 displayed samples. Closest approach uses a quadratic fit around local minima in squared separation.

## Reentry and recovery

Choose **07 Reentry** after finishing First Orbit. Start from 1.15 Earth radii. Plan a burn at T+120 s with **−275 m/s prograde** and zero radial. Press Enter, then **E** to arm the burn. The inspector shows the predicted reentry and contact speed. Press **C** or **+ Parachute**, then **E** again to arm that node. Look for the landing marker. Press Play and use manual warp on each leg to speed up the coast and final descent.

Earth’s atmosphere extends to 120 km. The simulation uses a density profile, quadratic drag and a finite heat shield. A steep or unprotected entry can burn up. The canopy deploys only above the surface, at or below 5 km and 180 m/s. A chute occupies one of the three node slots and uses zero Δv. Conditions are checked again at execution. A missed deployment pauses the flight. A normal canopy descent slows to about 6.8 m/s, below the 10 m/s landing limit. Contact above 10 m/s through 20 m/s is a hard landing. Faster contact is a crash. Both fail recovery.

These are gameplay settings. Other flight bodies can define their own atmospheric height, scale height and density. LAB retains its original unit system and vacuum dynamics.

## What I Learned

- Building a stable pairwise gravity engine with fixed-step velocity Verlet integration.
- Turning future N-body states into readable trajectory previews and encounter markers.
- Keeping a full-screen canvas responsive while exposing useful orbital data in a compact inspector.

## LAB overview

OrbitSim is the web successor concept to the Pygame GravitySimulator project. Its interface takes cues from KSP and SimpleRockets/SFS trajectory planning: place a craft, drag a launch vector, inspect a predicted route, and watch for orbital events.

- **Physics Engine:** softened Newtonian gravity, pair-once equal-and-opposite acceleration, fixed-step velocity Verlet, merging collisions, orbital elements, and diagnostics.
- **Trajectory Prediction:** clone the current state and advance the same N-body engine over a bounded horizon; display future paths and sampled periapsis, apoapsis, and SOI events.
- **Rendering + Interaction:** Canvas 2D space view, body selection, add-body launch drag, camera pan and zoom, playback, presets, and Overview/Orbit/Encounters tabs.

## Features

### Implemented

- Live 2D gravity simulation with Classic units (`G = 0.8`, `dt = 0.5`, softening `1.0`).
- Velocity Verlet integrator and pairwise softened force calculation.
- Merge collisions that conserve total mass and linear momentum; merged radius follows volume addition.
- Momentum, angular momentum, and softened total energy diagnostics.
- Osculating eccentricity, semi-major axis, periapsis, apoapsis, period, circular speed, and escape speed.
- Numerical forecast, orbit trails, current and future body positions, periapsis/apoapsis markers, and Laplace SOI boundaries.
- Drag-to-launch craft placement maps 150 px to the local circular speed around the selected parent and inherits that parent’s velocity; the candidate path updates before release.
- Presets open framed to the full system and select a useful body or craft. Lunar transfer, Jupiter slingshot, and Earth flyby initial conditions are covered by encounter checks.
- In LAB, Space toggles playback, L selects Launch, S selects Select, and F fits the system.

### Planned for LAB

- A dedicated prediction worker, swept and interpolated event detection, closest-approach and escape events, and encounter-focused horizon controls.
- Relative/world launch-frame toggle, circular and match-velocity helpers, and editable speed/angle controls.
- Realistic Solar System preset after its units and encounter examples are validated.
- Mobile pinch camera, URL sharing, JSON import/export, persistence, and offline service worker.

## Physics Engine

For each unique pair, OrbitSim computes Plummer-softened gravity once and applies equal-and-opposite acceleration. The integrator uses a fixed timestep; playback speed changes the number of fixed steps advanced per animation frame. The softening-consistent potential is `-G m₁ m₂ / sqrt(r² + ε²)`. Default collisions merge into the first body in the pair, conserving mass and linear momentum.

Orbital elements are instantaneous two-body estimates around a displayed parent body. Every gravity source attracts every other body regardless of its displayed parent.

## Trajectory Prediction

The preview clones the live state and runs the numerical N-body integrator, then draws the returned paths. It is an approximation over a finite horizon, sampled to keep rendering responsive. During launch drag, OrbitSim also forecasts the candidate craft on a debounced snapshot; release commits the displayed launch conditions.

## SOI & Encounters

Laplace sphere-of-influence radii use `R = a (m/M)^(2/5)`. A visitor is checked against each orbiting target’s SOI, where `a` comes from the target’s osculating orbit around its parent. The forecast samples radial-velocity sign changes for Pe/Ap and distance changes for SOI entry/exit. It does not interpolate event times, perform swept checks, or calculate general closest-approach events; markers are useful planning cues, not mission-grade event solutions.

## Presets

Available presets are Lunar transfer, Classic Sun–Earth–Moon, Binary stars, Figure eight, Earth orbit, Earth flyby, Jupiter slingshot, Escape, and Empty. The Lunar transfer and Jupiter slingshot presets have asserted SOI entries; Earth flyby is asserted as a safe hyperbolic close pass. The Solar System preset is deferred.

## LAB controls

| Action | Control |
|---|---|
| Select a body | Click its marker or inspector row |
| Add a craft | Choose **Launch**, click a placement, drag in the desired velocity direction and release. 150 px gives local circular speed |
| Pan | Use **Select** and drag empty space |
| Zoom | Mouse wheel or trackpad over the canvas |
| Play/pause | Space or the playback button |
| Change playback rate | **1–4** select 1×, 2×, 4×, and 8× |
| Fit system | F or the **Fit** button |

## Project Structure

```text
web/                 Browser app and source modules
  src/flight/        Flight worker, prediction, mission, controls and map
  src/engine/        Gravity, integration, diagnostics, orbital elements
  src/prediction/    Numerical forecast and sampled event markers
  src/presets/       Initial-condition scenarios
  src/styles/        Responsive dark space UI
legacy/python/       11 original Python source files
tests/               Physics regression checks
docs/                Physics, prediction, controls, presets, validation notes
```

## Setup

Requires Node.js 22.6 or newer and npm. The Node test runner uses built-in experimental TypeScript stripping.

```bash
npm install
npm run dev
```

For a static build, run `npm run build`. The default Vite base is `/gravity/`; use `ORBITSIM_BASE=./ npm run build` for a relative-asset build. No remote fonts or runtime services are used.

## Testing

Run `npm test` for the Node test suite and `npm run typecheck` for TypeScript checking. Run `npm run build` to create the static site in `dist/`.

## Legacy Python Versions

The 11 original Python files are preserved in [legacy/python](legacy/python/) with their source filenames, including the original `spave_0_7.py` spelling. Windows executables are excluded; see [legacy/README.md](legacy/README.md) for the version table.

## Known Limitations

- This is a 2D sandbox simulator with arbitrary model units, not a real-world ephemeris.
- Numerical forecasts run on the main thread and use a finite sample horizon; a large body count can make refreshes slow.
- SOI and apsis events use sampled sign changes and can miss short events between samples.
- Collision handling supports merge only; no bounce or collision toggle is exposed in the UI.

## Roadmap

Add a worker-backed progressive forecast, validated flyby and slingshot initial conditions, candidate-body and perturbed-system previews, more complete encounter events, realistic solar-system data, and save/share and offline support.

## AI Declaration

GPT helped plan the project; Codex built this web implementation; Prince directed the project. Muse attempted browser screenshots and interaction verification, but the environment denied Chromium startup.

## License

MIT. See [LICENSE](LICENSE).
