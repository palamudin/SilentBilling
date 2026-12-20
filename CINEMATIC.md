# Cinematic play renderer

The fixed isometric architecture is a Cycles render, not a real-time path tracing claim. The Cycles plate includes measured camera alignment, bevel geometry, bounce lighting, real props, glazing, and Matter Lab granite maps. An aligned opaque depth pass is packed into the red and green channels. The WebGL-independent play compositor keeps the input, people, occlusion, foot contact shadows, and simulation live. The original seven-vertex/WASM path is retained as a fallback, and Shader Lab remains the separate real-time WebGPU tracer.

The cast uses original procedural characters and three variations baked from the owner’s Meshy source. At rest, characters use the existing standing or seated pose as appropriate. All eight characters use a separately authored eight-pose stride with eight yaw views, advanced by actual distance traveled on the collision-resolved path. The renderer interpolates world transforms from 60 Hz simulation poses and updates its camera at display rate. This is a pose atlas, not a new production skeletal rig. The release does not carry licensed scans, the supplied reference upload, or user-local model source files. CC0 furniture credits are in dist/ASSET-CREDITS.txt.

Floor 1 is the north office. Floor 2 is the Studio annex: different walls, desk orientations, routes, HVAC locations, and late-day lighting. Each runs against its own geometry and matched beauty/depth pair. The lift advances after the floor clears; a loss retries the current floor. Hold-to-release, exposure, and surface transfer are shared. Body-driven wakes carry the existing concentration between free cells; they do not add odor mass.

## Update the plate

From this checkout:
```sh
node --input-type=module -e 'import {makeWorld} from "./dist/world.mjs"; console.log(JSON.stringify({...makeWorld(true),people:[]}))' > /tmp/sbb-world.json
blender -b -P tools/lookdev/bake-office.py -- /tmp/sbb-world.json /tmp/plate.png 26 2160
blender -b -P tools/lookdev/read-depth.py -- /tmp/depth-0001.exr /tmp/depth.npy
# Denoise plate.png in image space with OIDN before packaging.
python tools/lookdev/package-plate.py /tmp/plate.png /tmp/depth.npy dist/assets/cinematic
node --test qa-plate.mjs
node qa-held.mjs
node qa.mjs --hold
node qa.mjs --hold --second-floor
node qa-wake.mjs
node --test qa-motion.mjs
```
The wall depth is opaque-only by design: glazing veils the architecture in the bake but does not hide figures as an opaque wall. Cast shading uses separate per-position direct tint / contact shadows; the animated figures aren't included in the static multi-bounce bake. The fixed camera is shared by the plate, props, sprite rig, HUD, effects and projection. Orbiting the baked plate is not supported.

For the Studio annex, export with import {makeFloor} from "./dist/floors.mjs"; and JSON.stringify(makeFloor(1,true)). Keep the id field for the alternate lighting and vegetation placements. Run the same depth extraction and packaging steps in a separate output directory, then install office.webp as dist/assets/cinematic/floor2.webp and depth.png as dist/assets/cinematic/floor2-depth.png.

## Production lighting layers (v6)

- The beauty pair is precomputed path tracing; the depth grid shares the same fixed orthographic camera. Solid geometry, coated surfaces, fixture bounces, and glass transmission are in the bake. This is not a claim of live path tracing in play.
- Live sprite receivers sample a small cached area-light/occlusion field from each floor's light rig. The camera sees reflected actor silhouettes through geometric planar clipping against the scene depth, plus a rough weak reflection on the polished circulation aisle. The renderer adds bounded directional footprints and emissive pickup spill separately from the baked room.
- A depth-limited, low-opacity sunlight haze cache and a bright-pass glare cache are floor-local. UI remains ungraded.
- The play plume is a cropped Beer–Lambert raymarch of the real solver, with 3D sampling and occlusion by solid geometry and moving actors. It is time-sliced and reprojects its last completed layer if the camera moves; it does not change transport, dose, exposure, or material behavior.
- Browser fallback, controls and the Shader Lab remain separate. Run node --test qa-density-layer.mjs qa-film-light.mjs qa-motion.mjs qa-plate.mjs and node qa.mjs --hold [--second-floor] for regression.

The checked-in v6 recipes are bake-office-north-v6.py and bake-office-annex-v6.py; pass OFFICE_ASSET_ROOT as the checkout root for the Annex. North: 2880×1920, 20 samples, denoised; Annex: 2160×1440, 10 adaptive samples, denoised. Annex reuses the bit-identical v5 opaque depth. Use restore-stage-v6.py with unmirrored new beauty, mirrored v5 WebP, unmirrored opaque depth NumPy array, exported floor JSON, and unmirrored composite destination. Mirror/package as usual. This composites the prior dark outer stage only, preserving the new interior and partial transmission across the glass boundary.
