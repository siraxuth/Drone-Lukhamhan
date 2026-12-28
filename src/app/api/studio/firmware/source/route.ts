import { getSession } from '@/lib/session';
import { isAllowedEmail } from '@/lib/school';
import { readStudioFirmwareFiles } from '@/studio/build';

export const runtime = 'nodejs';

export async function GET() {
  const session = await getSession();
  if (!session || (process.env.DRONE_STUDIO_LOCAL !== '1' && !isAllowedEmail(session.user.email))) {
    return Response.json({ error: 'ต้องเข้าสู่ระบบด้วยอีเมลโรงเรียนเพื่อดูซอร์สเฟิร์มแวร์' }, { status: 401 });
  }
  try {
    const files = await readStudioFirmwareFiles();
    return Response.json(files, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Studio firmware source could not be opened', error);
    return Response.json({ error: 'เปิดซอร์สเฟิร์มแวร์ไม่ได้ · ตรวจชุดไฟล์เฟิร์มแวร์ที่ติดตั้ง' }, { status: 503 });
  }
}
