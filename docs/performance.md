# Measuring OrbitSim

Press **F8** or use `?perf=1` in Flight Ops and `?mode=lab&perf=1` in LAB. The overlay refreshes twice a second. Each row covers its last 300 samples in milliseconds. F8 closes the overlay and resets the samples.

- **frame** measures intervals between browser animation callbacks. Compare P95 and P99 to 16.67 ms for a 60 Hz screen. **work** measures time inside the callback.
- **draw** includes **paths**, which measures trail and prediction strokes. **DRAWN** counts trail vertices submitted versus stored. The display caches geometry in 128-segment chunks and keeps up to 4,096 positions per body.
- **physics**, **ui** and **crt** measure step batches, telemetry and overlay preparation. **prediction** measures elapsed computation including cooperative yields. **age** measures the clock message round trip to the flight worker when a state arrives. LAB runs locally.
- **Q0** uses the selected ceiling. Two consecutive 120-frame windows above 5% slow frames reduce quality by one step. Five clean windows recover one step. The order is tearing, noise frequency, echoes, bloom, path tolerance, prediction cadence and pixel ratio. Input, integration and event timing stay fixed.

The comparison links restart the current mode. The corresponding URL switches are `fx=off`, `fx=noise`, `fx=persistence`, `paths=0` and `dpr=1`. Persistence is a LAB effect. The paths switch also stops forecasting, so it disables node placement for that measurement. Use `adaptive=0` for a fixed ceiling. Comparison switches disable adaptation automatically.

## Regression procedure

Compare the same camera, window size, intensity and scene on both builds. Let startup finish, then collect at least 300 frames for each case. Include Classic at 8×, a three-node flight, dragging, paused stationary scenes and extreme zoom. Inspect OFF, LOW and FULL. Check for a continuous solid history and a dashed future with the correct markers. Run `npm test` for fixed-step, trail retention, preview cancellation, transfer and adaptive quality checks.


## Local measurements, 23 December 2026

Chromium startup failed at a sandbox operation. The figures below measure CPU time inside the rendering callback using a temporary Node/Cairo Canvas adapter at 1280 × 720, native DPR 1.5, FULL. Each run used 20 warm-up callbacks and 180 measured callbacks. LAB used Classic with dense history. Flight used three planned maneuvers and forced a redraw each sample. These are proxy costs. They exclude browser composition, CSS, display scheduling and concurrent prediction. They cannot establish 60 FPS on the laptop.

| Sequential phase | LAB P95 / P99 ms | Flight P95 / P99 ms |
| --- | --- | --- |
| Baseline | 23.24 / 25.92 | 38.52 / 44.23 |
| 0 · counters | 26.23 / 30.10 | 40.29 / 43.82 |
| 1 · cadence and resolution | 17.63 / 18.77 | 38.87 / 57.49 |
| 2 · CRT and cached artwork | 21.34 / 24.88 | 23.40 / 42.37 |
| 3 · paths | 15.90 / 17.67 | 18.56 / 21.36 |
| 4 · scheduling | 16.42 / 18.45 | 18.54 / 20.36 |
| 5 · memory | 16.11 / 17.49 | 17.82 / 21.49 |
| 6 · adaptive quality and transform-only grain motion | 6.43 / 7.68 | 9.96 / 12.11 |

Host timings varied. A final back-to-back run of the saved baseline and optimized code yielded LAB P95 14.67 → 3.62 ms and Flight 25.42 → 5.81 ms. Path P95 was 0.77 and 2.06 ms respectively. CRT preparation averaged 0.09 ms in each. Total submitted line segments per dense frame fell from about 9,100 to 66 in LAB and 3,450 to 145 in Flight.

A separate 100× flight replay with edits reduced worker round-trip P95 from 35.96 to 3.65 ms. The 432,000-step LAB check simulates 15 minutes of 8× playback at 60 Hz. It checks the trail bound and baseline state. Browser heap and GPU memory still need measurement on hardware.

## Recheck with reentry enabled

Using the same paired CPU benchmark, LAB P95 went from 14.16 to 4.00 ms and P99 from 14.83 to 4.99 ms. Flight P95 went from 24.59 to 7.04 ms and P99 from 26.70 to 8.52 ms. In a separate production worker replay, the parachute landing matched the forecast position and time at 6.80 m/s.

## Stage 2 campaign check

Local headless Chromium, 1366 × 768, DPR 1, Full CRT with adaptive quality, F8 open. The HUD reports up to 300 recent samples per metric. LAB ran at 8× with an 8.5-second warmup before enabling F8. The two flights used a 1.5-second warmup. Each HUD reading was taken after nine seconds of sampling.

| Scene | Tier | Frame P95 / P99 ms | Work P95 ms | Paths P95 ms | Worker age P95 ms |
| --- | --- | --- | ---: | ---: | ---: |
| First Orbit at 100× | Q0 | 16.8 / 16.8 | 1.1 | 0.5 | 8.8 |
| Jovian Assist at 10000× | Q0 | 16.8 / 16.8 | 1.5 | 0.5 | 6.6 |
| LAB Classic at 8× | Q1 | 16.8 / 33.2 | 2.5 | 2.2 | — |

The initial campaign runs in the same browser measured 66.7 ms frame P95 on First Orbit and 83.3 ms on Jovian Assist. The CRT now uses ordinary alpha compositing and restricts the opacity flicker to the heading. At Q1, static grain, the grid of phosphor lines and the vignette share one overlay. The moving interference strips remain. Other adaptive tiers continue to use the existing thresholds. Timing varies with the compositor and hardware. LAB still occasionally missed a refresh in this run.
