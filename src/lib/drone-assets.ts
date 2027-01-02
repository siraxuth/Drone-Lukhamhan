// Bump whenever the GLBs change: /models assets are cached for seven days.
const revision = 'rcsa-parts-flush-legs';
export const DRACO_DECODER_PATH = '/rescue/decoders/draco/';
export const FIELD_MAT_LOW = '/field/mat-1024.webp';
export const STUDIO_AIRFRAME = {
  high: '/models/rcsa-cad.glb?v=arm3',
  low: '/models/rcsa-cad-lite.glb?v=arm3',
} as const;
export const DRONE_MODEL = {
  high: `/models/drone.glb?v=${revision}`,
  low: `/models/drone-lite.glb?v=${revision}`,
} as const;
// Hero and course share this asset. Keep the simulator and parts viewer independent.
export const FLIGHT_MODEL = {
  high: DRONE_MODEL.high,
  low: '/models/drone-flight-mobile.glb?v=1',
} as const;
// The parts viewer needs separate named components.
export const LANDING_DRONE_MODEL = {
  high: `/models/drone-landing.glb?v=${revision}`,
  low: `/models/drone-landing-lite.glb?v=${revision}`,
} as const;
// Add-ons for the drone designer (assets/blender/build_accessories.py). Bump when the GLB changes.
export const ACCESSORY_MODEL = '/models/accessories.glb?v=cad-1';
