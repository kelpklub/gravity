# Trajectory Prediction

## Flight Ops

The worker freezes a full system snapshot. Forecasts and live flight share event boundaries, atmospheric drag, shield use, canopy checks and touchdown handling. Each completed maneuver clears old geometry and starts a new forecast at the live position. Drag edits request a short preview of up to 4,096 steps, with a detailed calculation on release. The inspector and map flag truncated paths.

## LAB

The forecast clones a world snapshot and advances it using the same fixed-step pairwise N-body engine. The path is sampled at no more than roughly 3,600 points per body for display. Revisions discard results from superseded requests. Canvas camera movement does not alter the world state.

During launch drag, a short candidate-body preview is also integrated and shown as a dashed path. Release commits the same candidate position and velocity. The latest request supersedes older work between short slices. A steady pointer triggers the detailed path.

Pe and Ap are inferred from sampled radial-velocity sign changes. Each visitor is checked against orbiting targets’ Laplace SOIs, computed from each target’s osculating semi-major axis around its parent. Sampling can miss fast crossings and reported marker time is the sampled step time.

The candidate launch velocity is relative to its selected parent. A 150 px drag maps to the local circular speed at the clicked radius, and the parent’s current velocity is added to create the world-space state. Forecast horizon follows roughly 1.2 selected-body orbital periods when the period is finite, capped at 5,000 steps; otherwise it uses a fixed bounded horizon.
