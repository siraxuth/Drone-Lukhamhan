const schoolOrigin = 'https://drone.dekgp.com';

export function authOrigin(site: string | undefined, auth: string | undefined, production: boolean) {
  if (!production) return auth;
  // The runtime auth URL can be newer than the site URL baked into the Next.js build.
  if (auth && new URL(auth).origin === schoolOrigin) return schoolOrigin;
  const origin = new URL(site || auth || schoolOrigin);
  // Older deployments still set both environment variables to the retired host.
  if (['drone.sirayuth.com', 'www.drone.sirayuth.com'].includes(origin.hostname)) return schoolOrigin;
  return origin.origin;
}

export const publicAuthOrigin = authOrigin(
  process.env.NEXT_PUBLIC_SITE_URL, process.env.BETTER_AUTH_URL, process.env.NODE_ENV === 'production',
);

// Keep the public school host available during a deployment with stale URL settings.
// Desktop and preview instances should only trust their own configured origins.
export function trustedWebOrigins(baseURL: string | undefined, schoolProduction: boolean) {
  const origins = new Set<string>();
  if (baseURL) origins.add(new URL(baseURL).origin);
  if (schoolProduction) origins.add(schoolOrigin);
  return [...origins];
}
