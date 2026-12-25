# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Plain TypeScript, Canvas 2D, and Vite; no UI framework or physics library.

## Users

Working assumption from the project brief: spaceflight and physics hobbyists who want to explore gravity-driven motion and predict trajectories. Prince is the project owner and built the TeleRad radio telescope project.

## Product Purpose

OrbitSim simulates 2D N-body gravity and lets users explore orbital motion, launch trajectories, and encounters. Success means users can change initial conditions and understand the resulting paths and events through a responsive visual simulator.

## Positioning

The project frames orbital prediction as telemetry: users track bodies and read gravity-driven interactions as signals, detections, and system measurements.

## Operating Context

Users choose a preset, inspect and track a body, run or hold the simulation, and add a body by placing it and dragging an initial velocity. The app runs as a local browser application and can be built as a static site.

## Capabilities and Constraints

The product uses pairwise Newtonian gravity, velocity Verlet integration, fixed time steps, numerical N-body forecasts, sampled orbital events, presets, and Canvas 2D rendering. The Ground Station redesign changes the interface and render styling only; it must preserve existing physics and interactions. There is no backend, and no push or deployment is part of this work.

## Brand Commitments

OrbitSim name. The Ground Station brief commits the product to amateur radio instrumentation, a Soviet-era scientific console, and modern SDR receiver references. The interface must use the brief's exact semantic palette and console vocabulary.

## Evidence on Hand

The repository contains the TypeScript simulator and 11 original Python source files under `legacy/python/`. No real-world ephemeris or performance claim is established.

## Product Principles

- Make orbital state and future interactions legible as measurements.
- Keep launch preview and committed initial conditions consistent.
- Preserve physical and numeric honesty in presets and readouts.
- Keep the simulator responsive while showing bounded numerical forecasts.

## Accessibility & Inclusion

Use accessible names, keyboard-operable controls, readable contrast, and motion that respects `prefers-reduced-motion`.
