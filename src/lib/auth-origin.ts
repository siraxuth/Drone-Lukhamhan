export function authOrigin(site: string | undefined, auth: string | undefined, production: boolean) {
  if (!production) return auth;
  const origin = new URL(site || auth || 'https://drone.dekgp.com');
  // Older deployments still set both environment variables to the retired host.
  if (['drone.sirayuth.com', 'www.drone.sirayuth.com'].includes(origin.hostname)) return 'https://drone.dekgp.com';
  return origin.origin;
}

export const publicAuthOrigin = authOrigin(
  process.env.NEXT_PUBLIC_SITE_URL, process.env.BETTER_AUTH_URL, process.env.NODE_ENV === 'production',
);
