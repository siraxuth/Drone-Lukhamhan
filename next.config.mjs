import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createMDX } from 'fumadocs-mdx/next';

const withMDX = createMDX();
const containerBuild = Boolean(process.env.BUILD_STANDALONE && !process.env.DRONE_STUDIO_DESKTOP_BUILD);

/** @type {import('next').NextConfig} */
const config = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Let the phone load development assets from this computer's own LAN address.
  allowedDevOrigins: Object.values(networkInterfaces()).flatMap(addresses =>
    (addresses ?? []).filter(address => address.family === 'IPv4' && !address.internal &&
      /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address.address) &&
      address.netmask !== '255.255.255.255').map(address => address.address)).concat('127.0.0.1'),
  // Docker (Dockerfile) ตั้ง BUILD_STANDALONE=1 เพื่อได้โฟลเดอร์รันเดี่ยว · บน Vercel ไม่ตั้ง ไม่มีผล
  output: process.env.BUILD_STANDALONE ? 'standalone' : undefined,
  ...(process.env.DRONE_STUDIO_DESKTOP_BUILD ? {
    cacheMaxMemorySize: 0,
    cacheHandler: fileURLToPath(new URL('./desktop/cache-handler.cjs', import.meta.url)),
  } : {}),
  experimental: {
    // Share stylesheets across prerendered lessons in the web container.
    inlineCss: !containerBuild,
    // The desktop app starts one local server: load pages when they are opened, not all at launch.
    ...(process.env.DRONE_STUDIO_DESKTOP_BUILD ? { preloadEntriesOnStart: false } : {}),
  },
  // ไฟล์ที่อ่านด้วย fs ตอนรัน ต้องบอกให้ Vercel แพ็กไปกับฟังก์ชันด้วย
  outputFileTracingIncludes: {
    '/api/studio/firmware': ['./firmware/studio.avr.aes'],
    '/api/studio/firmware/source': ['./firmware/studio.avr.aes'],
    '/api/studio/language/session': ['./firmware/studio.avr.aes'],
    '/sitemap.xml': ['./CHANGELOG.md'],
    '/changelog': ['./CHANGELOG.md'],
    '/simulator/rescue': ['./content/rescue/**/*.json', './public/rescue/models/*.glb'],
    // ท้ายเว็บอ่าน CHANGELOG.md เพื่อโชว์ "มีอะไรใหม่" ทุกหน้า
    '/**': ['./CHANGELOG.md'],
  },
  outputFileTracingExcludes: {
    // The desktop download endpoint reads a large, locally-built release artifact.
    // Keep release packages out of the standalone app that contains this endpoint.
    '/api/studio/desktop-installer': ['./release/**/*'],
    // Desktop bundles are generated inside the repository; never copy them back into
    // Next's standalone tracing tree on a later build.
    '/**': ['./release/**/*', './src-tauri/**/*', './.tauri-resources/**/*', './.desktop-resources/**/*'],
  },
  async headers() {
    const security = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()' },
      { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
    ];
    return [
      { source: '/:path*', headers: security },
      // หลังบ้านและ API ห้ามเข้าผลค้นหา (ซ้ำกับ robots.txt เพื่อกันกรณีลิงก์หลุด)
      { source: '/simulator/controller', headers: [{ key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(), interest-cohort=()' }] },
      { source: '/admin/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      { source: '/api/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      { source: '/login', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      // ไฟล์โมเดล/ภาพ/ไฟล์โหลดเปลี่ยนไม่บ่อย: แคชที่เบราว์เซอร์ 7 วัน ตรวจใหม่ในพื้นหลัง
      { source: '/models/:path*', headers: [{ key: 'Cache-Control', value: process.env.NODE_ENV === 'development' ? 'no-store' : 'public, max-age=604800, stale-while-revalidate=86400' }] },
      { source: '/docs/:file(.+\\.webp)', headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' }] },
      { source: '/field/:file(.+\\.webp)', headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' }] },
    ];
  },
  async redirects() {
    return [
      { source: '/simulator/battle', destination: '/battle', permanent: true },
      { source: '/simulator/battle/:code', destination: '/battle/:code', permanent: true },
      { source: '/docs/code/write-a-mission', destination: '/docs/code/first-flight', permanent: true },
      { source: '/docs/protocol/layers', destination: '/docs/advanced/protocol', permanent: true },
      { source: '/docs/lettering/:path*', destination: '/docs/dronelightshow/:path*', permanent: true },
    ];
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    ...(containerBuild ? { maximumDiskCacheSize: 128 * 1024 * 1024 } : {}),
    // The app serves its own files over loopback; resizing them there only needs a large native library.
    unoptimized: Boolean(process.env.DRONE_STUDIO_DESKTOP_BUILD),
    // รูปทั้งหมดอยู่บน Cloudflare R2
    remotePatterns: process.env.R2_PUBLIC_URL
      ? [{ protocol: 'https', hostname: new URL(process.env.R2_PUBLIC_URL).hostname }]
      : [],
  },
};

export default withMDX(config);
