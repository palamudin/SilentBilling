# Coworker reactions

The default office and recovery hallway now share the same cinematic cast.
Seven coworkers have distinct responses to the existing whiff/exposure
signal: examples include covering their nose with a sleeve or hand, leaning
away, and recoiling at the desk. Four use a seated and standing bank; the
three textured Meshy-based coworkers use standing reactions. The default
browser draw is still an animated, lit atlas with baked poses, not live
skeletal deformation. The existing walking and evacuation cycles take
priority as soon as a character moves.

The seven atlases contain 352 direction/pose images. Atlas alignment tests
check foot contact against the original idle poses. Atlas loading is lazy
and visual-only: it does not alter odor detection, routing, pressure,
or evacuation scores. The pause menu freezes the game clock used to choose
reaction poses. No source actor models or textures are included.
