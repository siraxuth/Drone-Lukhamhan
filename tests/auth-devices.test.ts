import assert from 'node:assert/strict';
import test from 'node:test';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { authOrigin, trustedWebOrigins } from '../src/lib/auth-origin';

test('production OAuth returns to the current school site even with stale deployment settings', () => {
  const old = 'https://drone.sirayuth.com';
  assert.equal(authOrigin(old, old, true), 'https://drone.dekgp.com');
  assert.equal(authOrigin('https://school.example/', old, true), 'https://school.example');
  assert.equal(authOrigin(old, 'http://localhost:3000', false), 'http://localhost:3000');
});

test('signing out one browser only revokes that session', async () => {
  const auth = betterAuth({
    baseURL: 'https://school.example',
    secret: crypto.randomUUID() + crypto.randomUUID(),
    database: memoryAdapter({ user: [], account: [], session: [], verification: [] }),
    emailAndPassword: { enabled: true },
    session: { cookieCache: { enabled: true, maxAge: 300 } },
  });
  const body = { email: 'student@school.example', password: crypto.randomUUID() };
  const first = await auth.api.signUpEmail({ body: { ...body, name: 'Student' }, asResponse: true });
  const second = await auth.api.signInEmail({ body, asResponse: true });
  const token = (response: Response) => {
    const cookie = response.headers.getSetCookie().find(c => c.includes('session_token='));
    if (!cookie) throw new Error('Missing session cookie');
    return new Headers({ cookie: cookie.split(';')[0] });
  };
  const a = token(first), b = token(second);
  const user = await auth.api.getSession({ headers: a });
  assert.equal(user?.user.email, body.email);
  assert.equal((await auth.api.getSession({ headers: b }))?.user.id, user?.user.id);
  const logout = await auth.api.signOut({ headers: a, asResponse: true });
  assert.equal(logout.headers.getSetCookie().some(c => c.includes('session_data=') && c.includes('Max-Age=0')), true);
  assert.equal(await auth.api.getSession({ headers: a }), null);
  assert.equal((await auth.api.getSession({ headers: b }))?.user.id, user?.user.id);
});

test('Google authorization URL points back to the same host as the login cookie', async () => {
  const old = 'https://drone.sirayuth.com';
  const auth = betterAuth({
    baseURL: authOrigin(old, old, true),
    secret: crypto.randomUUID() + crypto.randomUUID(),
    database: memoryAdapter({ verification: [] }),
    socialProviders: { google: { clientId: 'test', clientSecret: 'test' } },
  });
  const result = await auth.api.signInSocial({
    body: { provider: 'google', callbackURL: '/studio', disableRedirect: true },
  });
  assert.ok(result.url);
  assert.equal(new URL(result.url).searchParams.get('redirect_uri'), 'https://drone.dekgp.com/api/auth/callback/google');
});

test('production sign-out accepts the school origin behind a proxy and rejects unrelated origins', async () => {
  const school = 'https://drone.dekgp.com';
  assert.equal(authOrigin('https://build.example', school, true), school);
  const baseURL = 'https://build.example';
  assert.deepEqual(trustedWebOrigins(baseURL, false), [baseURL]);
  const auth = betterAuth({
    baseURL,
    trustedOrigins: trustedWebOrigins(baseURL, true),
    secret: crypto.randomUUID() + crypto.randomUUID(),
    database: memoryAdapter({ user: [], account: [], session: [], verification: [] }),
    logger: { disabled: true },
    advanced: { disableCSRFCheck: false, disableOriginCheck: false },
  });
  const post = (origin: string) => auth.handler(new Request('http://web:3000/api/auth/sign-out', {
    method: 'POST',
    headers: { origin, cookie: 'origin_check=1', 'content-type': 'application/json' },
    body: '{}',
  }));
  const ok = await post(school);
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { success: true });
  for (const origin of ['https://drone.dekgp.com.example', 'https://drone.sirayuth.com', 'http://drone.dekgp.com']) {
    const denied = await post(origin);
    assert.equal(denied.status, 403);
    assert.equal((await denied.json()).code, 'INVALID_ORIGIN');
  }
});
