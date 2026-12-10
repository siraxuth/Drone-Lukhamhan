import { getSession } from '@/lib/auth';
import { isAllowedEmail } from '@/lib/school';
import {
  languageTicket,
  startLanguageService,
} from '../../../../../../tools/language/service.mjs';
import { readStudioFirmwareFiles } from '@/studio/build';
import { defaultConfig } from '@/studio/catalog';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
export const runtime = 'nodejs';
const state = globalThis as typeof globalThis & {
  studioLanguage?: Promise<{ port: number; secret: string }>;
};
export async function POST(request: Request) {
  if (process.env.STUDIO_LANGUAGE_ENABLED === '0')
    return Response.json(
      { error: 'ปิดบริการวิเคราะห์ C++ ชั่วคราว · ยังแก้ไขและคอมไพล์ได้' },
      { status: 503 },
    );
  const session = await getSession();
  if (!session || !isAllowedEmail(session.user.email))
    return Response.json(
      { error: 'เข้าสู่ระบบด้วยอีเมลโรงเรียนเพื่อวิเคราะห์โปรเจกต์' },
      { status: 401 },
    );
  try {
    const body = await request.json().catch(() => ({}));
    const runtimeFiles = await readStudioFirmwareFiles();
    for (const [key, value] of Object.entries({
      ...defaultConfig,
      ...body.config,
    })) {
      if (
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        !(key in defaultConfig)
      )
        continue;
      const name = key.startsWith('SERVO_') ? 'Servo.ino' : 'config.hpp';
      runtimeFiles[name] = runtimeFiles[name].replace(
        new RegExp(`(\\b${key}\\s*=\\s*)[^;]+`),
        (_match, prefix) => prefix + value,
      );
    }
    if (process.env.DRONE_STUDIO_LOCAL === '1') {
      state.studioLanguage ??= (async () => {
        const secret = randomBytes(32).toString('hex');
        const local = await startLanguageService({
          secret,
          toolchain: join(
            /* turbopackIgnore: true */ process.env.DRONE_STUDIO_RESOURCES ||
              '.desktop-resources',
            'arduino',
          ),
          clangd:
            process.env.STUDIO_CLANGD ||
            (process.env.DRONE_STUDIO_RESOURCES
              ? join(
                  process.env.DRONE_STUDIO_RESOURCES,
                  'language',
                  'bin',
                  process.platform === 'win32' ? 'clangd.exe' : 'clangd',
                )
              : 'clangd'),
        });
        return { port: local.port, secret };
      })().catch((error) => {
        state.studioLanguage = undefined;
        throw error;
      });
      const local = await state.studioLanguage;
      return Response.json({
        url: `ws://127.0.0.1:${local.port}/?ticket=${languageTicket(local.secret, session.user.id)}`,
        runtimeFiles,
      });
    }
    const secret = process.env.STUDIO_LSP_SECRET;
    const endpoint =
      process.env.NEXT_PUBLIC_STUDIO_LSP_URL ||
      new URL('/api/studio/lsp', request.url).href.replace(/^http/, 'ws');
    if (!secret)
      return Response.json(
        {
          error:
            'บริการวิเคราะห์ยังไม่เปิด · ตั้ง STUDIO_LSP_SECRET และ proxy /api/studio/lsp',
        },
        { status: 503 },
      );
    return Response.json({
      url: `${endpoint}?ticket=${languageTicket(secret, session.user.id)}`,
      runtimeFiles,
    });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : 'เริ่ม clangd ไม่สำเร็จ' },
      { status: 503 },
    );
  }
}
