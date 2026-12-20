# Cinematic volume compositor

This presentation lane reads the true RoomVolume mass buffer and its previous
solver state. It does not evolve the model or derive smoke from particle
billboards. For each occupied screen ray, it trilinearly samples interpolated
values on the 31 × 20 × 8 mesh, clips the entry/exit pair to the sealed
mesh bounds, and clamps ray end against per-pixel decoded scene depth.

At a ray step lengths of at most 0.17 m:

    σ = 2.57 max(ρ − 0.0032, 0) × (0.89 + 0.11 × world-noise)
    attenuation = exp(−σ Δs)
    C += T × scatteringRGB × (1 − attenuation)
    T *= attenuation

The plate receives compositing color C / (1 − T) and opacity 1 − T.
Scattering is an artistic sRGB color gradient with low-frequency lamp
weight; it is not HDR relighting, secondary scattering, or a new CFD
simulation. Occlusion is depth-based, not screen puffs. Quality trades
edge precision for CPU predictability when magnified; camera only
changes orthographic zoom/translation. Output respects full source
image depth precision but is composited at a reduced ray raster.

Steady state starts a new job at most every 42 ms, scales to roughly
7,400 rays per occupied crop, time-slices scanlines at a nominal 3.2 ms
per display frame (a single unavoidable scanline may exceed the timer),
and uses the last completed frame during partial work. Old pixels stay
attached to orthographic framing on pan/zoom. First visible gas can
lag a few frames and a diffuse full-room update can lag longer. Node
benchmark numbers for total loop time are arithmetic only: no claims
of 120 Hz renderer, exact browser/GPU budget, or volumetric GI.

## Hook

In the cinematic plate constructor, instantiate `new DensityLayer()`; after
opaque surroundings and actor/surface/pickup composition, call:

```js
layer.draw(ctx,cam,plateRect,volume,
    (x,y,rect)=>this.depthAt(x,y,rect),canvas.width,canvas.height);
```

Pass real `sim.volume`; skip old kind-1 haze billboards only when it exists.
A single callback should return the nearest opaque depth in the existing
camera's linear units (70 × camera NDC depth), or Infinity outside the scene.
An optional dynamic actor mask may supply another depth buffer if it matches
the captured camera and pose across the time slice.

QA: `node qa-density-layer.mjs` verifies trilinear interpolation, camera
roundtrip, occupied crop and foreground/intersection/background depth;
`node qa-density-performance.mjs` reports local/widespread CPU math timing.
