// Bump whenever the GLBs change: /models assets are cached for seven days.
const revision = 'rcsa-parts-flush-legs';
export const DRACO_DECODER_PATH = '/rescue/decoders/draco/';
export const FIELD_MAT_LOW = '/field/mat-1024.webp';
export const DRONE_MODEL = {
  high: `/models/drone.glb?v=${revision}`,
  low: `/models/drone-lite.glb?v=${revision}`,
} as const;
// Landing's exploded view needs separate named components, unlike the batched simulator.
export const LANDING_DRONE_MODEL = {
  high: `/models/drone-landing.glb?v=${revision}`,
  low: `/models/drone-landing-lite.glb?v=${revision}`,
} as const;
// Add-ons for the drone designer (assets/blender/build_accessories.py). Bump when the GLB changes.
export const ACCESSORY_MODEL = '/models/accessories.glb?v=cad-1';
