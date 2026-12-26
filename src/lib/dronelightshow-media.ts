export const LIGHTSHOW_VIDEO_BASE = `${(process.env.R2_PUBLIC_URL || 'https://cdn.dekgp.com').replace(/\/+$/, '')}/drone_lukhamhan/lessons/lettering`;
export const LIGHTSHOW_LESSON_MEDIA = process.env.DRONE_STUDIO_LOCAL === '1'
  ? '/desktop-docs/lettering'
  : LIGHTSHOW_VIDEO_BASE;

export const LIGHTSHOW_LION_IMAGE = '/docs/lightshow-lion.webp';
