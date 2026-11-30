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
