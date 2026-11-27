# RCSA EDU visual model

Editable source: `drone.blend`. Rebuild and export both web models:

```sh
blender -b --python assets/blender/build_drone.py
```

Reference: [RCSA EDU User manual](https://www.rcsadrone.com/drone_edu/RCSA%20EDU%20User%20manual.pdf), printed pages 03–08 (PDF pages 5–10): specifications, motor assembly, controller mounts, battery, ports and underside sensors.

- Published dimensions: 231 × 231 × 107 mm, 206 mm diagonal motor wheelbase.
- User-specified controller footprint: 90 × 90 mm with 45° corners.
- Socket depth, beam pitch, housing height, wiring and material colours are visual estimates. This is a simulator asset, not a dimensionally certified CAD model.
- Blender front is -Y; exported glTF front is +Z. Mesh units are mm / 160 to preserve the existing runtime scale of 0.16.
- `Prop_1` through `Prop_4` retain independent origins at their motor shafts for runtime rotation.
- The Blender source keeps all components separate. Export batches stationary components to reduce web draw calls; the lite export additionally reduces polygons.
- Generator overwrites the source blend and the four GLBs; make hand-edited changes in the generator or save them in a separate file before rebuilding.

## Rescue simulator assets

The editable quadcopter and four map landmarks are in `rescue/*.blend`. All five contain LOD0 through LOD2. Units are meters. The runtime rotates `PROP_0` through `PROP_3` and the gimbal independently. For map files, `POI_*` empties supply scene coordinates and `COL_*` empties describe collider radius and height through custom properties.

To rebuild the delivered assets, install the Basis Universal `basisu` encoder on your PATH and run from the repository root.

```sh
bun tools/rescue/blender-layout.ts > /tmp/rescue-layout.json
blender -b -t 6 -P tools/blender/build_rescue_assets.py -- /tmp/rescue-layout.json --basisu "$(command -v basisu)"
```

The authoring script generates the shared color atlas, bakes AO and diffuse light to a second UV atlas on each static landmark, and exports Y-up GLBs with Draco and a Basis KTX2 color atlas. The adjacent `-ao.png` and `-light.png` files use UV channel 1. The loader serves the matching decoders from the site.

To export hand edits and validate an individual asset, keep the adjacent baked maps if the secondary UVs are unchanged.

```sh
blender -b assets/blender/rescue/river.blend -P tools/blender/export_glb.py -- public/rescue/models/river.glb
blender -b assets/blender/rescue/river.blend -P tools/blender/validate_scene.py -- --glb public/rescue/models/river.glb
```

For edits that change the landmark geometry or UV layout, rebake the landmark with `bake_landmark` in `tools/blender/bake_static.py` before exporting. For POI edits, update the named point in the map JSON and regenerate its Blender placement. The content validator checks that the exported coordinate matches the terrain.
