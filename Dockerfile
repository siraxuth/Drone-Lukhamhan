# syntax=docker/dockerfile:1.7
# เว็บชมรมโดรน ลือคำหาญฯ สำหรับรันเองบนเซิร์ฟเวอร์ (Komodo) · ขั้นตอนเต็มดู DEPLOY-KOMODO.md
# build บน Vercel ไม่ได้ใช้ไฟล์นี้

# Bun ใช้เฉพาะตอนติดตั้งแพ็กเกจและ build ส่วนเว็บ production รันด้วย Node.js
FROM oven/bun:1.3.14-alpine AS bun

# Alpine ลดขนาด image ฐานทั้งขั้น build และ runtime; ใช้ Node จริงเพราะ Next.js 16
# ต้องพึ่ง Node ตอน build และไม่ควรใช้ Bun shim แทน Node
FROM node:22-alpine AS base
RUN apk add --no-cache libc6-compat libstdc++
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app

FROM base AS deps
COPY package.json bun.lock ./
RUN --mount=type=cache,id=drone-lukhamhan-bun-alpine-v2,target=/root/.bun/install/cache,sharing=locked \
    if ! bun install --frozen-lockfile; then \
      echo "Dependency install failed; retrying with a fresh Bun cache"; \
      retry_cache="$(mktemp -d)" || exit 1; \
      trap 'rm -rf "$retry_cache"' EXIT; \
      bun install --frozen-lockfile --force --cache-dir "$retry_cache"; \
    fi

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# ค่าสองตัวนี้ฝังตอน build (รูปจาก R2 และลิงก์ canonical) ส่งผ่าน build args จาก compose.yaml
ARG NEXT_PUBLIC_SITE_URL=https://drone.dekgp.com
ARG R2_PUBLIC_URL=
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    R2_PUBLIC_URL=$R2_PUBLIC_URL \
    BUILD_STANDALONE=1 \
    NEXT_TELEMETRY_DISABLED=1
# ค่าหลอกแบบเดียวกับ CI (.github/workflows/ci.yml): build ไม่ต่อฐานข้อมูลจริง
# และเป็น ENV ของ stage นี้เท่านั้น ไม่ติดไปกับ image ที่ใช้รัน
ENV DATABASE_URL=postgresql://ci:ci@localhost/ci \
    BETTER_AUTH_SECRET=ci-secret-ci-secret-ci-secret-1234 \
    BETTER_AUTH_URL=http://localhost:3000
RUN bun run build

# Toolchain for the authenticated Drone Studio firmware build endpoint.
FROM node:22-alpine AS arduino
ARG TARGETARCH
RUN apk add --no-cache ca-certificates gcompat libstdc++
ENV ARDUINO_DIRECTORIES_DATA=/opt/arduino/data
RUN set -eu; \
    case "$TARGETARCH" in \
      amd64) arch=64bit; sha=683cf2a6b8953e3d632e7e4512c36667839d2073349c4b6d312e4c67592359bd ;; \
      arm64) arch=ARM64; sha=93159a5e27af6dab03bd3b5a441c86092d83c0422a5c17d0afc2ac21aee83612 ;; \
      *) exit 1 ;; \
    esac; \
    archive="arduino-cli_1.4.1_Linux_${arch}.tar.gz"; \
    wget -q -O "/tmp/$archive" "https://downloads.arduino.cc/arduino-cli/$archive"; \
    printf '%s  %s\n' "$sha" "/tmp/$archive" | sha256sum -c -; \
    tar -xzf "/tmp/$archive" -C /usr/local/bin arduino-cli; \
    arduino-cli core update-index; \
    arduino-cli core install arduino:avr@1.8.8; \
    mkdir /tmp/StudioSmoke; \
    printf '#include <Wire.h>\nvoid setup() { Wire.begin(); }\nvoid loop() {}\n' > /tmp/StudioSmoke/StudioSmoke.ino; \
    arduino-cli compile --fqbn arduino:avr:nano:cpu=atmega328old /tmp/StudioSmoke; \
    rm -rf /opt/arduino/data/staging "/tmp/$archive" /tmp/StudioSmoke

FROM node:22-alpine AS runner
RUN apk add --no-cache gcompat libstdc++
ENV ARDUINO_DIRECTORIES_DATA=/opt/arduino/data
COPY --from=arduino /usr/local/bin/arduino-cli /usr/local/bin/arduino-cli
COPY --from=arduino --chown=node:node /opt/arduino /opt/arduino
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# ท้ายเว็บอ่าน CHANGELOG.md จาก process.cwd() ตอนรัน (src/lib/changelog.ts)
COPY --from=build --chown=node:node /app/CHANGELOG.md ./CHANGELOG.md
USER node
EXPOSE 3000
CMD ["node", "server.js"]
