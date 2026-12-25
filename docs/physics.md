# Physics

Bodies have position, velocity, mass, radius, color, and optional display parent. The parent does not exclude any pairwise force.

For displacement `d = xⱼ − xᵢ`, acceleration uses `G m d / (|d|² + ε²)^(3/2)`. Each pair is visited once and both accelerations are updated. Position and velocity advance with velocity Verlet at fixed `dt`. Playback speed advances more steps rather than changing `dt`.

Potential energy uses the same softened distance as the acceleration. Momentum and angular momentum are summed from body states. Merging uses a mass-weighted position and velocity and `r = (r₁³ + r₂³)^(1/3)`.

Osculating elements use `μ = G(M + m)`. For bound orbits, periapsis, apoapsis, and period use the standard Kepler two-body relations. Hyperbolic apoapsis and period are infinite.
