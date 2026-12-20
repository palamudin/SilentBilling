# Orthographic path tracing lab

The existing play renderer remains the default. The lab is a separate WebGPU canvas,
with up to six path interactions, progressive accumulation, shadowed finite area lights,
textured triangles, approximate rough specular transport and dielectric refraction through
glass. A normal/depth-aware neighborhood filter runs before presentation. This is not RTX
hardware ray tracing or an unmodified Vulkan renderer. The integrator uses Schlick/GGX in
next-event shading, an approximate rough lobe for bounce sampling, straight attenuation
for glass shadow rays, and bounded firefly radiance.

- Beauty, Direct, Indirect, and Emission views consume the same scene and seed. Only Beauty
  draws odor, so it cannot fake a positive indirect/emissive result. Source switches control
  all lamps, sky, or an individual analytic emitter. Depth-one Indirect should be black.
- The Scent input consumes the game’s RoomVolume mass directly where present, reordering it
  and converting mass to display optical density. Green scatter is deliberate art direction.
- Local glTF actor meshes selected by the player stay in their browser and are used in a
  frozen pose. Actor BVH is separate. This is not an imported skinning/animation pass.
- Tevy desk and chair plus the attributed Prop Commons reception model use actual
  ray-intersected textured triangles. Current imports do not promise full glTF material
  parity. Selected reception-side stone tiles use the actual Matter Lab granite Basecolor
  and Roughness; no claim that the bake’s normal/height maps are sampled yet.
- EnglandRPG and Hearth & Levy are lighting references by SamG-Coder, both MIT for app code
  with separate third-party terms. Their art and shaders are not embedded. Source decomposition
  follows the intent of EnglandRPG’s lighting studio, not its Vulkan plumbing.

Dawn null checks WGSL, bind layouts, and submission. Dawn on Mesa lavapipe provides CPU-Vulkan
WebGPU pixel verification. Neither is a 3090/4090 performance measurement.

Primary references:
- [EnglandRPG light-transport studio](https://github.com/SamG-Coder/EnglandRPG/blob/main/docs/engineering/studio.md):
  pinned camera/geometry/emitters; source isolation, depth controls, and linear-buffer checks.
- [Hearth & Levy light pass](https://github.com/SamG-Coder/hearth-and-levy/blob/9ab0a4a/engine/shaders/light.slang):
  sun/direct and bounce carried separately, with stable progressive history. Its short near
  ray plus cached far radiance and established-history tile skipping are not implemented here.
  The Office still runs independent scene intersections for new path samples.
