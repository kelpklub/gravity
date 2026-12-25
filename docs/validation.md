# Validation

The current automated suite checks pairwise force symmetry; energy and momentum behavior; analytical elliptical periapsis, apoapsis, and period; hyperbolic element handling; SOI scaling and crossings; merge conservation; snapshot cloning; launch speed scaling; camera framing; preset focus; and safe close encounters. It does not cover full forecast/live agreement, stale-request rejection, or browser pointer gestures. These checks validate chosen small systems and do not establish accuracy for every encounter regime.

The production build and TypeScript check pass. Muse could not capture a screenshot because Chromium and Playwright terminate with sandbox `EPERM`; browser interactions therefore remain unverified.
