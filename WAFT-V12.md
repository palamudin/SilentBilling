# Waft and close-up smoke

The supplied 24-second Office Fart Stealth clip is a gameplay reference, not
a CFD calibration. Around 14–16 seconds its readout labels a 2.8 m ceiling,
1.2 m noses, 0.85 m release, a 0.55 s release and a 2.15 s pause. At 22 s it
shows the plume curling up below the supply and stretching laterally along
the desk bank; 1.80 m/s is the player's departure speed, not air speed. The
reported 7.10% return capture is for the route comparison on screen. The clip
does not expose floor dimensions, velocity vectors, or the underlying solver.

The same height references and conservative 0.1 s, 4,960-cell transport remain.
The 21.7×14×2.8 m field is ~850.6 m³ gross, not one instant-mix room.
The side rooms are 69.4/62.2 m³ gross (68.7/60.9 m³ free-voxel approximation).
Closed side rooms now recirculate gently instead of inheriting a scaled copy
of the hall current, with transport into the hall gated at actual door faces.
On both floors, representative measured face speeds are about 0.09–0.10 m/s
in the side room, 0.53–0.55 in the hall and ~1.0 by the supply. A same-dose
doorway test at 10 s kept 5.11/4.98 units inside closed, versus 3.91/3.18 open;
the open variants moved 0.94/1.18 into the hall. These are game units. A
2.6 m/s walking wake moves the tracer centroid 0.374 m farther than standing
after 1.2 s (0.325 m previously). Lunch, nose thresholds and film coefficients
are unchanged. QA: node qa-waft-v12.mjs, qa-wake.mjs, qa-perception.mjs.

The optical pass is separate from the game tracer. It keeps the coarse
raymarch but reconstructs with opaque depth at native output pixels on local
patches, instead of stretching a fixed 2× reconstruction across the crop.
Moving actor depth is also per output pixel. A bounded extra ray budget
handles discontinuities, with depth-aware filtering elsewhere; room-wide
smoke can resolve below full viewport resolution. Raster work stays sliced
over frames and does not alter density, pressure, or detection. Synthetic
diagonal and one-pixel masks verify no background smoke leaks onto the front
silhouette. QA: node qa-density-v7.mjs.
