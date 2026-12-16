# Brace HD assets: provenance and licences

Every 3D asset in this app is **generated in this repository** by
`tools/assets/build_kit.py` (Blender 5.3.1, headless `bpy`), from primitives
in code. Nothing was downloaded: no CC0 kits (Kenney, Quaternius, Poly Haven), no
AI-generated meshes, no textures, no Google Photorealistic 3D Tiles. Licence for
every part: **CC0-1.0** (public-domain dedication by the project; the generator
code is MIT like the rest of the repository).

Rebuild: `cd apps/brace-hd && npm run assets` (bpy -> raw .glb -> gltf-transform
dedup, prune, weld, quantize, meshopt), then `node tools/assets/write_assets_md.mjs`.
worldlint rule `licence` fails the build if a part used in a scene has no licence
or source in `assets/kit.json`, or its kit file has no entry here.

| File | Parts | Triangles | Size (meshopt) |
|---|---|---|---|
| `assets/kit-city.glb` | 28 | 4664 | 122.0 KB |
| `assets/kit-grove.glb` | 28 | 3472 | 113.6 KB |

Risk-feature parts carry their FEMA P-154 / GEM tag as glTF node extras
(`fema_cls`, `fema_key`, `gem`, `p154`), so the scene's ground truth is checked
against the model itself (worldlint rule `label_truth`).

| Skin | Part | Role | Real-world class | Risk tag | Licence | Source |
|---|---|---|---|---|---|---|
| city | `city.ac` | ac | ac_unit |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.ambulance` | ambulance | ambulance |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.balcony` | balcony | balcony |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.bench` | bench | bench |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.bird` | bird | bird |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.car_a` | car_a | car |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.car_b` | car_b | car |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.column` | column | column | IRVP:SOS | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.coping` | coping | roof_edge |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.debris_a` | debris_a | rubble |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.debris_b` | debris_b | rubble |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.door` | door | door |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.goal` | goal | football_goal |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.hosp_sign` | hosp_sign | hospital_sign |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.lamp` | lamp | street_lamp |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.leg` | leg | stand_leg |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.parapet` | parapet | parapet | ~NSTR:parapet | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.person` | person | person |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.plant` | plant | roof_tank | ~ROOF:heavy_equipment | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.pole` | pole | utility_pole |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.seam` | seam | building_joint | BP1|BP2+height_diff | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.shop` | shop | shopfront |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.sign` | sign | rooftop_sign | ~NSTR:parapet | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.tree_a` | tree_a | tree |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.tree_b` | tree_b | tree |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.truck` | truck | truck |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.win` | win | window |  | CC0-1.0 | tools/assets/build_kit.py |
| city | `city.win_added` | win_added | window |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.ac` | ac | flower_box |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.balcony` | balcony | balcony |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.bench` | bench | bench |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.bird` | bird | bird |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.car_a` | car_a | hand_cart |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.column` | column | stilt | IRVP:SOS | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.coping` | coping | roof_edge |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.debris_a` | debris_a | rubble |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.debris_b` | debris_b | rubble |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.door` | door | door |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.goal` | goal | hay_bale |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.hosp_sign` | hosp_sign | healer_sign |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.lamp` | lamp | lantern_post |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.leg` | leg | stand_leg |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.mushcap` | mushcap | mushroom_roof |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.parapet` | parapet | parapet | ~NSTR:parapet | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.person` | person | villager |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.plant` | plant | honey_pot | ~ROOF:heavy_equipment | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.roofcap` | roofcap | thatch_roof |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.seam` | seam | building_joint | BP1|BP2+height_diff | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.sheep` | animal | sheep |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.shop` | shop | shopfront |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.sign` | sign | banner | ~NSTR:parapet | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.tree_a` | tree_a | tree |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.tree_b` | tree_b | tree |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.truck` | truck | supply_wagon |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.win` | win | window |  | CC0-1.0 | tools/assets/build_kit.py |
| grove | `grove.win_added` | win_added | window |  | CC0-1.0 | tools/assets/build_kit.py |
