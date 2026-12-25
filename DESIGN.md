---
name: OrbitSim Ground Station
description: A phosphor instrument for tracking gravity-driven motion.
colors:
  housing: "#090e10"
  display: "#101b18"
  phosphor: "#a8f078"
  phosphor-dim: "#547e60"
  warning: "#ffba64"
  alert: "#ff594d"
  signal: "#72d9db"
  muted: "#788a81"
  grid: "#263b30"
  warm: "#e4eadc"
typography:
  display:
    fontFamily: "StationMono, Noto Sans Mono, monospace"
    fontSize: "24px"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "0.055em"
  title:
    fontFamily: "StationMono, Noto Sans Mono, monospace"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "0.055em"
  body:
    fontFamily: "StationSans, Noto Sans, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "StationMono, Noto Sans Mono, monospace"
    fontSize: "10px"
    fontWeight: 400
    lineHeight: 1.35
    letterSpacing: "0.105em"
rounded:
  none: "0px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "18px"
  xl: "28px"
components:
  hardware-button:
    backgroundColor: "#17241c"
    textColor: "#a8f078"
    rounded: "{rounded.none}"
    height: "34px"
    padding: "0 13px"
  instrument-panel:
    backgroundColor: "{colors.display}"
    textColor: "{colors.warm}"
    rounded: "{rounded.none}"
    padding: "12px 13px"
  scenario-select:
    backgroundColor: "{colors.display}"
    textColor: "{colors.phosphor}"
    rounded: "{rounded.none}"
    height: "34px"
    padding: "0 9px"
---

# Design System: OrbitSim Ground Station

## Overview

**Creative North Star: “The Gravitational Receiver”**

OrbitSim reads like a physical station tuned to orbital motion. A dark receiver housing frames a phosphor plotting display, with compact reference labels, calibration marks, and deliberate signal colors that separate the live track from predictions and detections.

The surface favors precise, inspectable readouts and square mechanical controls. The canvas carries the motion; the surrounding rack explains the selected target and the state of the forecast. Keep ornament attached to measurement, control, or station identity.

**Key Characteristics:**
- Carbon housing around a deep green-black plotting surface.
- Phosphor, amber, cyan, and red communicate distinct signal states.
- Tight monospaced labels and numerals carry instrument information.
- Hard-edged panels and controls use borders for structure.

## Colors

The palette uses phosphor as the reference signal and reserves secondary colors for specific states.

### Primary
- **Housing Carbon** (#090e10): Main page and hardware shell.
- **Display Green-Black** (#101b18): Plot surface and instrument rack.
- **Reference Phosphor** (#a8f078): Active target, primary traces, and selected controls.
- **Dim Phosphor** (#547e60): Secondary grid lines and structural accents.

### Secondary
- **Warning Amber** (#ffba64): Predicted paths, closest approach, and hold or recalibration controls.
- **Signal Cyan** (#72d9db): Secondary object tracks and sphere-of-influence signals.

### Tertiary
- **Alert Red** (#ff594d): Impact and critical state only.

### Neutral
- **Muted Grey-Green** (#788a81): Secondary labels and calibration values.
- **Warm Instrument White** (#e4eadc): Primary body labels and restrained high-contrast readouts.
- **Grid Olive** (#263b30): Fine world divisions and low-contrast structure.

### Named Rules
**The Signal Color Rule.** Green identifies the selected reference; amber marks forecast or warning; cyan marks secondary signals; red marks impact. Do not reuse these colors decoratively.

## Typography

**Display / Body / Label-Mono Fonts:** StationMono uses locally bundled Noto Sans Mono; StationSans uses locally bundled Noto Sans. They provide legible numeric readouts and compact interface copy. The requested IBM Plex Mono, Share Tech Mono, Space Grotesk, and Oxanium files were unavailable in the build environment.

### Hierarchy
- **Display** (400, 24px/1, 0.055em): Large simulation clock.
- **Title** (600, 16px/1.1, 0.055em): Station name and active object.
- **Body** (400, 14px/1.45): General interface text where space allows.
- **Label** (400, 8–10px/1.35, 0.045–0.105em): Instrument labels, calibration, and compact state metadata.

## Layout

The plotting area and its annotation frame occupy the left side; a 360px telemetry rack occupies the right on desktop. A 104px control strip spans the lower edge. At 760px and below, the telemetry rack moves above a two-column 95px control strip, leaving the plot in the central area. The shell uses 4, 8, 12, 18, and 28px spacing steps, with denser 5–13px panel padding.

## Elevation & Depth

The surface uses tonal layering and thin borders rather than ambient glow. The chassis and rack have restrained structural shadows (`0 5px 12px #0007`, `0 8px 18px #0006`); the control strip uses a matching short upward shadow. Focus remains a 2px amber outline, and active hardware controls use inset edges.

## Shapes

Controls, panels, tabs, and instrument frames use square corners (0px radius). Thin olive-green borders define modules; inset borders identify selected tabs, active bodies, and controls. Canvas markers use circles for bodies, a reticle for selection, a crosshair for closest approach, triangles for SOI transitions, and a square for impact.

## Components

- **Hardware controls:** Square, border-defined controls with a dark green face; selected rates fill with phosphor, HOLD uses amber, focus uses a visible amber outline, and press depresses the control by 1–2px.
- **Scenario selector:** A squared display-colored select with phosphor text and a distinct recalibration command.
- **Instrument rack:** A framed display surface broken into labeled modules by thin dividers. The active target leads, tracking data gets the flexible center, and detector and telemetry sections sit at the base.
- **Tracking cards:** Compact rows use a small signal-color mark, uppercase body name, secondary relationship text, and aligned mass readout. Selection adds a dim phosphor border and background.
- **Control strip:** A full-width physical panel groups simulation transport, large model-time readout, and stepped time multiplier.

## Do's and Don'ts

### Do:
- **Do** use the established signal color roles when communicating state.
- **Do** keep instrument corners square and structure modules with thin borders.
- **Do** reserve the warm white for important readouts and body identification.

### Don't:
- **Don't** use signal colors as undifferentiated decoration.
- **Don't** add rounded cards, translucent glass surfaces, or ambient glow as a general panel treatment.
- **Don't** add decorative controls that have no working interaction.
