# Lighting and shaders — Alexandru

Reserved for Alexandru (`TechnicalTortuga`): shader lighting, AO response, shadows, atmosphere and restrained speed effects. Omar owns meshing and integrates rendering; agree mesh attributes together. The lighting system includes stone/wood/metal shaders, torch illumination, PSX post-processing and selectable scenery. See [ownership](../../docs/collaboration/OWNERSHIP.md).

## Neon Horizon (seed 1984)

A visual theme for the existing reachable seeded tower. It uses cylindrical cyan cell shading, a perspective magenta ground grid, a striped procedural sunset, and a depth-tested overhead lattice of three 3D grid planes with vertical ties. The sunset fades into night over heights 16–58; the lattice emerges over heights 25–65. Normal seeds retain the stone and landscape theme. No generator, collisions, or gameplay objects are changed.

Neon Horizon now uses its own 144 BPM soundtrack. A measured quarter-note intensity map follows the arrangement, with a quieter intro and a stronger entry around 13.37 seconds. The shared pulse only adjusts neon line brightness/glow and the overhead lattice opacity; it does not flash the whole scene or alter gameplay. Audio currentTime suspends the pulse during fanfares and keeps it aligned across playback loops.
