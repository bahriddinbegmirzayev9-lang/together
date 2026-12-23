# TOGETHER — Asset manifest

All assets below are **CC0** (public domain) from [Poly Haven](https://polyhaven.com), downloaded via its public API
on 2026-12-19 and verified on disk. Raw sources live in `assets-src/` (git-ignored, not served);
web-ready files live in `public/`.

## New Year scene

| Asset | Source | Local file (served) | Format | Textures | Triangles | Use | Optimization |
|---|---|---|---|---|---|---|---|
| Fir sapling (hero tree, variants a+b+c composited) | https://polyhaven.com/a/fir_sapling_medium | `public/models/web/fir_sapling_full.glb` (22 MB) | GLB, meshopt, WebP | 1k PBR (diff/nor/arm) | 1.53 M (untouched scan geometry) | Hero Christmas tree on Ultra/High | Lossless: quantize + meshopt + WebP; **no simplification** |
| Fir sapling LOD1 | same | `public/models/web/fir_sapling_lod1.glb` (8.5 MB) | GLB | 1k | ~306 k (20 %) | Hero on Balanced/Performance; young trees in the forest | Simplified 20 %, meshopt, WebP |
| Fir tree (tall, 3 variants) | https://polyhaven.com/a/fir_tree_01 | `public/models/web/fir_tree_01_high.glb` (11 MB) | GLB | 1k | ~334 k (5 % of 7.4 M) | Background forest on Ultra/High | Simplified 5 % — the 465 MB source cannot run in a browser |
| Fir tree low | same | `public/models/web/fir_tree_01_low.glb` (4.4 MB) | GLB | 1k | ~100 k (1.5 %) | Background forest on Balanced/Performance | Simplified 1.5 % |
| Street lamp | https://polyhaven.com/a/street_lamp_01 | `public/models/street_lamp_01/` | glTF | 1k | as source | Plaza lamps | None needed |
| Wooden lantern | https://polyhaven.com/a/wooden_lantern_01 | `public/models/wooden_lantern_01/` | glTF | 1k | as source | Candle lanterns in the snow | None needed |
| Tree stump | https://polyhaven.com/a/tree_stump_01 | `public/models/tree_stump_01/` | glTF | 1k | as source | Set dressing | None needed |
| Snow 02 (PBR) | https://polyhaven.com/a/snow_02 | `public/textures/snow_02/` | WebP | 1k diff/nor/rough/disp | — | Ground | Tiled 36×, displacement on a 420² grid |
| Snow 01 (PBR) | https://polyhaven.com/a/snow_01 | `assets-src/unused-public/textures/snow_01/` (not served) | JPG | 1k | — | Spare | — |
| Kloppenheim 02 pure sky | https://polyhaven.com/a/kloppenheim_02_puresky | `public/hdr/kloppenheim_02_puresky_2k.hdr` | HDR | 2k | — | Night sky + image-based lighting | — |
| Winter evening | https://polyhaven.com/a/winter_evening | `assets-src/unused-public/hdr/` (not served) | HDR | 2k | — | Spare | — |
| Snowy forest | https://polyhaven.com/a/snowy_forest | `assets-src/unused-public/hdr/` (not served) | HDR | 2k | — | Spare | — |

Ornaments, fairy lights, falling snow and fireworks are generated in code; ornaments and lights are placed
by sampling the real needle geometry of the scanned trees, so they hang on actual branches.

## Home, Couples, Games, Memory Box, Party Rooms

All CC0 from Poly Haven, downloaded 2026-12-23. Props keep their full scanned geometry (meshopt + WebP, 2K textures).

### Scanned props (`public/models/props/`)

| Asset | Source | Size | Used in |
|---|---|---|---|
| ArmChair_01 | https://polyhaven.com/a/ArmChair_01 | 1.7 MB | Couples |
| GreenChair_01 | https://polyhaven.com/a/GreenChair_01 | 1.1 MB | Games |
| boombox | https://polyhaven.com/a/boombox | 1.1 MB | Party |
| brass_candleholders | https://polyhaven.com/a/brass_candleholders | 5.6 MB | Home, Couples, Games |
| brass_goblets | https://polyhaven.com/a/brass_goblets | 2.1 MB | Couples, Games, Party |
| chess_set | https://polyhaven.com/a/chess_set | 2.2 MB | Games |
| fancy_picture_frame_01 | https://polyhaven.com/a/fancy_picture_frame_01 | 1.2 MB | Home, Memory Box |
| fancy_picture_frame_02 | https://polyhaven.com/a/fancy_picture_frame_02 | 1.9 MB | Memory Box |
| gothic_coffee_table | https://polyhaven.com/a/gothic_coffee_table | 1.3 MB | Games |
| marble_bust_01 | https://polyhaven.com/a/marble_bust_01 | 0.8 MB | Memory Box |
| modern_coffee_table_01 | https://polyhaven.com/a/modern_coffee_table_01 | 0.6 MB | Party |
| potted_plant_01 | https://polyhaven.com/a/potted_plant_01 | 3.0 MB | Couples |
| potted_plant_02 | https://polyhaven.com/a/potted_plant_02 | 1.9 MB | Party |
| round_wooden_table_01 | https://polyhaven.com/a/round_wooden_table_01 | 0.4 MB | Couples |
| sofa_02 | https://polyhaven.com/a/sofa_02 | 0.4 MB | Games, Party |
| wine_bottles_01 | https://polyhaven.com/a/wine_bottles_01 | 2.3 MB | Couples, Games, Party |

### Photographed locations (`public/places/*_{8k,4k}.webp`, lighting in `public/hdr/*_1k.hdr`)

The 360° photo is projected onto a flat floor; 8K on Ultra/High, 4K on Balanced/Performance.

| Location | Source | Used in |
|---|---|---|
| old_hall | https://polyhaven.com/a/old_hall | Home |
| venice_sunset | https://polyhaven.com/a/venice_sunset | Couples (Golden hour) |
| the_sky_is_on_fire | https://polyhaven.com/a/the_sky_is_on_fire | Couples (Rose dusk) |
| lakeside_night | https://polyhaven.com/a/lakeside_night | Couples (Moonlit) |
| billiard_hall | https://polyhaven.com/a/billiard_hall | Games |
| ballroom | https://polyhaven.com/a/ballroom | Memory Box |
| dancing_hall | https://polyhaven.com/a/dancing_hall | Party Rooms |

`public/memories/` holds sample photos cropped from Poly Haven panoramas (also symmetrical_garden_02, snowy_forest_path_01, kiara_1_dawn, lilienstein). `public/previews/` holds screenshots of the finished scenes, shown in the hall's frames.

Made in code: playing cards, rose petals, mirror ball, light beams, confetti, exhibition panels and plinth (surfaces use the scanned velvet and walnut).

## Cinema scene

| Asset | Source | Local file (served) | Format | Textures | Use | Notes |
|---|---|---|---|---|---|---|
| Velour velvet (PBR) | https://polyhaven.com/a/velour_velvet | `public/textures/velour_velvet/` | WebP | 2k diff/nor/rough/disp | Recliner upholstery, curtains | CC0 |
| Black walnut veneer 01 (PBR) | https://polyhaven.com/a/black_walnut_veneer_01 | `public/textures/black_walnut_veneer_01/` | WebP | 2k diff/nor/rough/disp | Armrests, acoustic wall slats | CC0 |
| Carpet012 (PBR) | https://ambientcg.com/view?id=Carpet012 | `public/textures/carpet012/` | WebP | 2k color/normalGL/rough/AO | Floor and risers | CC0 (ambientCG) |
| Cinema hall HDRI | https://polyhaven.com/a/cinema_hall | `public/hdr/cinema_hall_2k.hdr` | HDR | 2k | Reflections and soft fill (never shown as background) | CC0 |

The slat walls, sconces and curtain folds are modelled in code;
all of their surfaces use the scanned materials above. Raw ambientCG downloads (incl. Carpet004/016) are in
`assets-src/acg/`. When no video is loaded, the screen plays a slow Ken Burns move over
`public/refs/ref_newyear_village.webp`.

## Art-direction references

| File | Source | Purpose |
|---|---|---|
| `public/refs/ref_newyear_village.webp` | Generated with ChatGPT (user's account) on 2026-12-19 | Mood reference for New Year; also the default picture on the cinema screen. |
| (not downloaded) private-cinema image | Generated with ChatGPT on 2026-12-19, in the same chat | Art direction for the Cinema scene: wall sconces, velvet, walnut. ChatGPT's image viewer crashed on download, so it was studied on screen only. |

## Not available as free CC0 assets (still needed)

- Snow-covered houses / cottages, a decorated church or village buildings.
- Hand-made ornaments, tree topper, garlands with real bulbs.

Candidate sources (need an account, and a per-asset licence check): Fab, Sketchfab, BlenderKit.
