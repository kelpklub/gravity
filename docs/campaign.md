# FLIGHT OPS campaign

Choose a mission, read its limits and start paused. The header mission button reopens the briefing and pauses flight. From there you can return or abort to the list. **View → Retry mission** restores the exact starting world, budget, nodes, entry state, assists and objective progress. Best results survive retries and mode changes.

Completing First Orbit opens both Lunar Intercept and Reentry. Complete 02 through 06 in numerical order. Any successful flight opens its successors, including an assisted bronze.

## Planning a flight

Press **N** and click the dashed trajectory, or choose **Inspect → Data → + 60 s** and edit the absolute T+ time. Each of the three shared slots takes a burn or chute action. A burn uses local transverse prograde and outward radial velocity in m/s. Its cost is their vector length. Press **E** on each node to arm it. Changing a node disarms it. Press **W** to approach the next node or set a manual rate and play. The final ten seconds run at 1×. An unarmed node pauses exactly at its event.

The forecast includes planned actions. Success and failure use live measurements. Changing the tracking target only changes the display. Lunar and Jovian distances use centre-to-centre body radii. The Orbit panel also shows altitude above the surface in km. C3 is twice the specific orbital energy relative to the Sun.

Missions 05 and 06 allow up to 100000×. After a burn, increase warp for the long coast. The time step is 120 seconds in solar departure, 60 seconds on the Jovian approach and one second on short flights. Both live flight and forecast split at node boundaries and use 0.2-second steps near Earth's atmosphere.

## Scoring

A successful flight earns 400 points plus up to 250 for Δv, 100 for time, 150 for objective precision, 50 for safety and 50 for the optional goal. Efficiency and time earn full credit up to the mission's par, then scale by par divided by actual. A missed node costs the safety points. Gold starts at 950, silver at 800 and bronze at completion. Failures and aborts never replace a best.

**Inspect → Data → Flight assists** reveals the reference time, then velocity, then offers to load the unarmed burn into an empty plan. Each step subtracts five percentage points, down to 85%. The automatic tips and objective hint, CRT controls, mute, reduced motion, labels, grid and camera carry no penalty.

Scores live in this browser's `orbitsim-campaign` record. Version 2 stores the best score and medal per mission. A version 1 numeric `scores` map imports on load. If storage is unavailable, progress lasts for the session.

## Reference flights

These are spoilers. All burns use zero radial velocity. The regression in `tests/missions.test.mjs` replays each via the planner, arming and live time steps.

| Mission | T+ seconds | Prograde m/s | Optional goal | Score |
| --- | ---: | ---: | --- | ---: |
| 01 First Orbit | 180 | +575 | One burn | 990 |
| 02 Lunar Intercept | 60 | −160 | Central quarter of the approach band | 996 |
| 03 Lunar Capture | 1200 | −724 | Eccentricity ≤ 0.05 | 997 |
| 04 Rendezvous | 900 | +202.2 | Finish within 500 m of Relay | 990 |
| 05 System Escape | 600 | +725 | C3 between 4 and 8 km²/s² | 991 |
| 06 Jovian Assist | 600 | −1000 | Gain ≥ 150 km²/s² | 1000 |
| 07 Reentry | 120 | −275 | Land at longitude 150° ±6° | 1000 |

For 07, add and arm the chute with **C** and **E** after planning and arming the burn. Its first safe time in this plan is about T+2598 s. The recovery arc uses a non-rotating Earth and longitude measured counterclockwise from the positive x axis.

## Scenario model

Each mission starts from a deterministic local scenario. The lunar missions begin on approach under Earth and Moon gravity. Capture requires continuous valid elements for at least 12,600 seconds or one initial qualifying orbital period, whichever is longer. Soft capture ends at the measured separation after 60 seconds within 2 km and 2 m/s. System Escape starts at 1 AU near solar escape speed and requires an hour outbound beyond 1.2 AU. Jovian Assist integrates the Sun, Jupiter and Kestrel. It interpolates heliocentric specific energy at both crossings of 60 Jupiter radii and subtracts inbound from outbound. Spending Δv between crossings invalidates the assist.

To add a mission using an existing objective, add a definition in `web/src/flight/missions.ts`. Provide an initial world in km and seconds with G = 1, a massless craft named by ID `craft`, its reference body and any objective targets. Set the prerequisite, budget, deadline, objective limits, scoring par, reference burn, text and optional camera framing. The manifest, retry and worker use the same definition.
