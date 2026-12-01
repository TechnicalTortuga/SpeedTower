# Menu and presentation feature branch

Baseline: integrated gameplay branch at ebbd05b. Original main and playtest worktrees remain unchanged. This local branch is not pushed.

## Play flow

Main menu → Play → Seeded Towers (fixed selectable/custom seed, ends at the existing exit portal) or Endless Ascent (deterministic infinite sequence of independently generated towers, keeping cumulative height across portals). Finite mode offers a result screen, retry and tower selection; existing loop option is a practice override. Endless uses the existing validated generator and preloads the next stage, so there is no finite stage cap. It is not seamless chunk streaming; that remains a future integration with Adrian. Existing ghosts, records, boosts, controls and pause/restart remain intact.

## Art handoff

The local preview uses Pizza Doggy Stone repeats on the core and terrain; ladders use wood tint; hazard and one-way colors remain distinct; pads/chests use separate texture tiles. Lighting vectors and texture sampling use consistent world space.

Sprite: src/rendering/player_view.ts uses a transparent horizontal 6-cell atlas (idle/run/rise/fall/climb/wall in that order), nearest filtering, a feet-origin plane and horizontal facing. Replace the temporary atlas with Alex's supplied sprite sheet and extend pose frame sequencing if it has multiple frames for a state. Collision remains the existing 0.7×1.6 block controller shape. The ghost uses the same visual with lower opacity and an idle fallback because exact pose is not recorded.

Sky: procedural camera-centered sky dome transitions from golden overcast to dusk to deep night/stars using cumulative altitude. It is a placeholder for imported sky box/cubemap art, not external art. Texture locations and art direction are ready to iterate.

Audio: master volume and mute persist locally, with simple generated UI/gameplay cues. No music track is present; future music should belong to one app-level audio controller, not individual runs.

## Next review

- Omar: review material mappings, sprite presentation, particle draw order, and actual art import.
- Adrian: review seamless endless chunk streaming versus portal-based ascent and any finite authored endings beyond the generated summit.
- Alex: bring the final sprite and texture pack; verify key movement and visual read against real assets.

## Dedicated title scene and world atmosphere

The title menu now renders its own non-playable scene and camera using the shared viewport/renderer. Its tower is a decorative composition (not a generated run). Home, mode choice, seed selection, Options and results share a full-screen menu vocabulary, with visible focus, Enter/arrow navigation, and Escape/back. Starting a run switches to the existing gameplay scene; leaving or completing a run restores the title scene.

Runtime plains are flattened at the tower foundation and tessellated as a low-poly terrain grid. Two hazed mountain ridge bands and four altitude-based banks of original pixelated clouds are presentation-only. The landscape is offset by the completed stages' height in endless mode, so the terrain and clouds recede below higher portal-linked towers. It is not new collision geometry or seamless streaming. The title composition uses a farther ridge layout to leave its base in view.

Jump pads now use shared ring and column geometries with a reusable additive, depth-tested effects shader (src/lighting/effects.ts and shaders/effect.*.glsl). No collision, pad trigger, boost power, or generator logic changed. Materials share the existing clock and are disposed with level assets. This shader can be adapted for future energy effects without touching gameplay.

Existing local licensed PSX art remains ignored; no new third-party art was added. Sprite and music still await the project assets.

## Player art, post processing and torch lighting

Alexandru's original five 32×32 PNG strips are kept in src/assets/sprites with a normalized 16-frame atlas. The player and ghost clone the shared atlas texture so UV frames are independent. Idle and run loop, jump uses one supplied frame for each velocity phase (rise, apex, fall), slide is a render-only pose, wall-slide follows actual wall contact, and climb reuses the run strip pending climb art. All sprites anchor their feet at the unchanged collider origin.

The scene uses EffectComposer with a scene render, OutputPass, and the PSX final-screen shader (ordered dither, 42-level color quantization, subtle vignette). The HUD remains native DOM outside the viewport. The height sky's authored display-space colors are converted to linear before composition.

Authorized decorative torch integration: the generator appends non-solid TORCH entities only after the existing reachability gate, without consuming route randomness or altering the voxel grid. The existing worker entity path carries the markers. LevelView places shared bracket/flame meshes via towerPosition, and a six-light pool drives both Three.js standard materials and the block shader's warm distance falloff. No dynamic shadow maps or new gameplay mechanic. Rendering and generation changes are limited to these handoffs and should be reviewed by Omar and Adrian before integration.
