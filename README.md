# Uzbekistan Bus Simulator

A mobile-first 3D bus simulator project.

## First playable milestone: v0.1
- 100 x 100 metre Uzbekistan-style test road
- Isuzu SAZ HC 40 bus
- FPP and TPP cameras with smooth 360-degree look
- Mobile touch controls
- Loading progress from 0% to 100%
- Android browser performance optimization

## Long-term roadmap
- Full Uzbekistan map
- Multiplayer
- Multiple bus and car models
- Walking and pedestrian exploration
- International travel routes

## Asset layout
- `assets/bus.glb`
- `assets/textures/`

The supplied archive contains `source/Untitled.glb` and a separate `textures/` directory. Keep the textures alongside the model when importing it.

## Model inspection
- glTF 2.0 binary model
- 49 nodes, 38 meshes, 55 materials
- 9 external textures in the supplied archive
- Four separately named wheel parts: `wheel_lf`, `wheel_rf`, `wheel_lb`, `wheel_rb`
- Door-related parts include `doors` and `qapi.acan`
- No ready-made animation clips were found

Wheel rotation, steering, and door movement will need to be implemented in game code. The supplied model and textures still need to be committed under `assets/`.
