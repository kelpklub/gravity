---
version: 1
slug: "web-src-main-ts"
primary_target: "web/src/main.ts"
related_targets: []
---

# OrbitSim Ground Station

## Scope

Full replacement visual system for the browser simulator. Keep all current simulation and inspection workflows.

## Mode

Operate.

## Audience

Working assumption: hobbyists exploring orbital motion; the project owner builds amateur radio telescope hardware.

## Job

Track bodies, read orbital state and encounters, and deploy a target with a predictable launch vector.

## Proof

The live N-body plot, target telemetry, encounter detection, and integration health are visible and working together in the first view.

## Constraints

Preserve physics, coordinate transforms, presets, launch prediction, selection, playback, speed, pan, zoom, fit, and add-body. Do not push or deploy. Use the Ground Station brief's exact palette, vocabulary, layout, and bans. The requested font families could not be downloaded in this sandbox; use bundled local Noto Sans and Noto Sans Mono fallbacks with their license.

## Direction contract

**THESIS:** Treat the simulator as a gravitational telemetry receiver, not a space dashboard.

**OWN-WORLD:** Carbon-black hardware, deep-green plotting glass, phosphor measurements, amber predictions, cyan SOI signals, red impacts, squared instrument controls, and locally bundled mono/sans fallbacks.

**STORY:** Read the current target, inspect its elements, detect a future interaction, then deploy a body and tune its velocity while seeing the forecast change.

**FIRST VIEWPORT:** A roughly 75% oscilloscope canvas plots the full system and selected prediction. A hard-edged right equipment rack holds target tracking, elements, detection log, and telemetry. A physical control strip carries acquire/hold, simulation time, speed steps, and integration health.

**FORM:** `seed: none (pinned)` — “amateur radio telescope instrumentation × Soviet-era scientific console × modern SDR receiver” and “OrbitSim = orbital telemetry receiver listening to gravitational interactions.”

**FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
