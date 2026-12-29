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

# Reuse the dependency layer instead of copying the entire tree.
FROM deps AS build
COPY . .
RUN mkdir -p public/language && cp node_modules/@vscode/tree-sitter-wasm/wasm/tree-sitter-cpp.wasm public/language/ && cp node_modules/web-tree-sitter/web-tree-sitter.wasm public/language/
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
# Keep only the runtime copy of pages and assets in the build layer.
RUN bun run build && test -f .next/standalone/server.js && \
    rm -rf .next/cache .next/server .next/standalone/public

# Toolchain for the authenticated Drone Studio firmware build endpoint.
FROM node:22-alpine AS arduino
ARG TARGETARCH
RUN apk add --no-cache ca-certificates gcompat libstdc++
ENV ARDUINO_DIRECTORIES_DATA=/opt/arduino/data ARDUINO_DIRECTORIES_USER=/opt/arduino/user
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
    arduino-cli lib install IRremote@4.7.1; \
    mkdir /tmp/StudioSmoke; \
    printf '#include <Wire.h>\nvoid setup() { Wire.begin(); }\nvoid loop() {}\n' > /tmp/StudioSmoke/StudioSmoke.ino; \
    arduino-cli compile --fqbn arduino:avr:nano:cpu=atmega328old /tmp/StudioSmoke; \
    rm -rf /opt/arduino/data/staging "/tmp/$archive" /tmp/StudioSmoke

# clangd is isolated from the web app's database/storage credentials.
FROM node:22-bookworm-slim AS language
RUN apt-get update && apt-get install -y --no-install-recommends bubblewrap libusb-1.0-0 libzstd1 libtinfo6 ca-certificates unzip wget && rm -rf /var/lib/apt/lists/*
RUN wget -q https://github.com/clangd/clangd/releases/download/23.1.0/clangd-linux-23.1.0.zip -O /tmp/clangd.zip && echo "e53b1a96196095faedb7642cf64964f7fb9ad4a0c1f00dd2c172a3d9dcbafdfd  /tmp/clangd.zip" | sha256sum -c - && unzip -q /tmp/clangd.zip -d /tmp/clangd && cp /tmp/clangd/*/bin/clangd /usr/local/bin/clangd && cp -r /tmp/clangd/*/lib/* /usr/local/lib/ && rm -rf /tmp/clangd /tmp/clangd.zip
WORKDIR /app
COPY --from=deps /app/node_modules/ws ./node_modules/ws
COPY tools/language/service.mjs ./tools/language/service.mjs
# Identical linked layer for both runtimes (node is UID/GID 1000 in both).
COPY --link --from=arduino --chown=1000:1000 /opt/arduino /opt/arduino
ENV PORT=3101 STUDIO_TOOLCHAIN_ROOT=/opt/arduino
USER node
EXPOSE 3101
CMD ["node", "tools/language/service.mjs"]

FROM node:22-alpine AS runner
RUN apk add --no-cache gcompat libstdc++
ENV ARDUINO_DIRECTORIES_DATA=/opt/arduino/data ARDUINO_DIRECTORIES_USER=/opt/arduino/user
COPY --from=arduino /usr/local/bin/arduino-cli /usr/local/bin/arduino-cli
COPY --link --from=arduino --chown=1000:1000 /opt/arduino /opt/arduino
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
