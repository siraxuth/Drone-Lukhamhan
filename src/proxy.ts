import { NextResponse, type NextRequest } from 'next/server';
import { getSessionCookie } from 'better-auth/cookies';

/**
 * ด่านแรกของ /learn: ไม่มีคุกกี้ session → ไปหน้า login แล้วกลับมาที่หน้าเดิม
 * (ตรวจแค่การมีคุกกี้ เพื่อความเร็ว การตรวจจริงอยู่ที่ layout ของ /learn ฝั่งเซิร์ฟเวอร์)
 */
export function proxy(request: NextRequest) {
  if (process.env.DRONE_STUDIO_LOCAL === '1') {
    const { pathname } = request.nextUrl;
    if (pathname === '/') return NextResponse.redirect(new URL('/studio', request.url));
    const page = ['/studio', '/simulator', '/docs', '/login'].some(path => pathname === path || pathname.startsWith(`${path}/`));
    const api = pathname.startsWith('/api/studio/') || pathname === '/api/search'
      || ['/api/simulator/phone', '/api/simulator/workspace', '/api/simulator/rescue'].includes(pathname);
    const asset = pathname.startsWith('/_next/') || pathname === '/studio-worker.js'
      || pathname.startsWith('/blockly/') || pathname.startsWith('/downloads/') || pathname.startsWith('/desktop-docs/')
      || pathname.startsWith('/rescue/decoders/')
      || /\.(?:avif|webp|png|jpe?g|svg|glb|gltf|stl|wasm|mp4|woff2?|ico|webmanifest|json)$/.test(pathname);
    // Every other page belongs to the website: stay inside the app instead of showing a dead end.
    if (!page && !api && !asset) return pathname.startsWith('/api/')
      ? new NextResponse('Not Found', { status: 404 })
      : NextResponse.redirect(new URL('/studio', request.url));
    return NextResponse.next();
  }
  if (request.nextUrl.pathname !== '/learn' && !request.nextUrl.pathname.startsWith('/learn/')) return NextResponse.next();
  if (getSessionCookie(request)) return NextResponse.next();
  const url = new URL('/login', request.url);
  url.searchParams.set('next', request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(url);
}

export const config = { matcher: ['/:path*'] };
