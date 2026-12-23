# Production 3D assets

Drop optimized GLB files here and register them in `src/assets/manifest.ts`.
Until a slot has a file, the scene renders its built-in procedural model.

Recommended pipeline (Blender -> web):
1. Model and texture in Blender (PBR: base color, ORM, normal). Bake high-poly detail to normals.
2. Export glTF 2.0 (.glb), +Y up, apply modifiers.
3. Optimize: `npx @gltf-transform/cli optimize in.glb out.glb --texture-compress ktx2 --compress meshopt`
4. Export LOD variants as `name.glb` and `name.lod1.glb`; the loader picks one per quality tier.
