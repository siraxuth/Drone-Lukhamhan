const tokenKey = (user: string) => 'drone-studio:cloud-token:' + user;
const origin = () =>
  process.env.NEXT_PUBLIC_STUDIO_CLOUD_URL || 'https://drone.dekgp.com';
export function cloudFetch(user: string | undefined, path: string, init: RequestInit = {}) {
  const desktop = !!window.droneStudioDesktop;
  const headers = new Headers(init.headers);
  if (desktop) {
    const token = user && localStorage.getItem(tokenKey(user));
    if (!token) return Promise.resolve(Response.json({ error: "เชื่อมบัญชีโรงเรียนก่อนซิงก์" }, { status: 401 }));
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }
  return fetch((desktop ? origin() : '') + path, { ...init, headers });
}
export async function connectCloud(
  user: string | undefined,
  onCode: (code: string, url: string) => void,
  signal: AbortSignal,
) {
  if (!user) throw new Error('กรุณาเปิดโปรไฟล์ใน Studio ก่อน');
  const response = await fetch(origin() + '/api/studio/connect', {
    signal,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'start' }),
  });
  const challenge = await response.json();
  if (!response.ok) throw new Error(challenge.error || 'เริ่มเชื่อมบัญชีไม่ได้');
  signal.throwIfAborted();
  onCode(challenge.code, challenge.url);
  await window.droneStudioDesktop?.openAccountLink?.(challenge.code);
  const expires = Date.now() + 10 * 60 * 1000;
  while (!signal.aborted && Date.now() < expires) {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    if (signal.aborted) return;
    const poll = await fetch(origin() + '/api/studio/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'poll',
        id: challenge.id,
        secret: challenge.secret,
      }),
      signal,
    });
    const data = await poll.json();
    if (data.token) {
      signal.throwIfAborted();
      localStorage.setItem(tokenKey(user), data.token);
      return;
    }
    if (!poll.ok) throw new Error(data.error || 'เชื่อมบัญชีไม่สำเร็จ');
  }
  if (!signal.aborted) throw new Error('หมดเวลาเชื่อมบัญชี · กดเชื่อมใหม่');
}

export async function disconnectCloud(user: string) {
  const token = localStorage.getItem(tokenKey(user));
  localStorage.removeItem(tokenKey(user));
  localStorage.removeItem('drone-studio:cloud-token');
  if (!token) return;
  // Offline sign-out must still remove the local credential.
  await fetch(origin() + '/api/studio/connect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ action: 'disconnect' }),
    signal: AbortSignal.timeout(3000),
  }).catch(() => {});
}
