# Editor โปรเจกต์และโดรนแต่งเอง

## ใช้งาน

- Studio → Code: เพิ่ม/เปลี่ยนชื่อ/ลบ `.ino`, `.cpp`, `.h`, `.hpp` ในโปรเจกต์เดียวกัน ไฟล์ C++ ที่อยู่โฟลเดอร์ย่อยให้วางใต้ `src/` ตาม Arduino CLI
- clangd ใช้ Arduino Nano ATmega328P, AVR core และ IRremote ของ toolchain จริง: hover, parameter hints, completion ตามชนิด, F12, Alt+F12, Shift+F12, F2, Quick Fix และ format ผ่าน Monaco การ rename/แก้หลายไฟล์มีตัวอย่างให้ตรวจก่อนใช้
- ปุ่มบล็อกแสดงโครงสร้าง C++ คู่กับโค้ด คลิกบล็อกเพื่อเลือกช่วงโค้ด หรือใช้ปุ่มแสดงบล็อกจากตำแหน่ง cursor ฟังก์ชัน/เงื่อนไข/ลูปมีช่องซ้อน ส่วน syntax อื่นเป็นบล็อก C++ ที่แก้ข้อความได้ เมื่อต้นฉบับยัง parse ไม่ผ่านจะเก็บบล็อกรุ่นก่อนและหยุดการเขียนทับ
- `/parts?mode=custom`: เลือกแม่แบบ เพิ่มกลไก นำเข้า GLB/STL ตั้งน้ำหนัก ขนาด จุดติดตั้ง กลุ่ม จุดหมุน แกน PORT พัลส์ มุมและความเร็ว เซ็นว่า “วัดจริง” เมื่อกรอกค่าจากฮาร์ดแวร์แล้ว
- ปุ่มใช้ใน Studio/ทดลองบินใช้ blueprint เดียวกัน โหมดบทเรียนเดิมยังเป็นค่าปริยายใน Simulator เลือกลำของฉันเพื่อใช้ฟิสิกส์ใหม่
- ฟิสิกส์ใช้ Rapier 120 Hz: มวลรวม/จุดศูนย์ถ่วง แรงมอเตอร์สี่ตัว การตอบสนองมอเตอร์ แรงต้าน การชน บอล/กระสุน และมวลบรรทุกที่ลดลง ควบคุมภารกิจและ manual ใช้ค่าลำเดียวกัน ผลเป็นแบบจำลอง ต้องวัดแรงยก/มวล/อัตราตอบสนองให้ตรงลำจริงก่อนเทียบผล
- คำสั่ง servo อ้าง PORT1–6 ตาม blueprint; drop/shoot เปิดกลไกที่ติดตั้งจริง คะแนนอ้างตำแหน่งจากฟิสิกส์ ส่วนความหมาย C++ ที่ต้องทำงานบน MCU ยังคอมไพล์ด้วย Arduino CLI การ preview แจ้งคำสั่งที่แปลงเข้าเครื่องจำลองไม่ได้
- `.droneproj` รุ่น 2 เป็น ZIP แบบ stored รวม manifest โค้ด การจูน blueprint และไฟล์โมเดลพร้อม SHA-256 เปิดได้ทั้งเว็บและแอป รองรับ JSON รุ่น 1 โดยไม่เปลี่ยนต้นฉบับ ขนาดรวม 100 MB, โมเดล 20 MB/ชิ้น, 100 ชิ้นส่วน/ลำ
- โปรเจกต์/โมเดลเก็บในเครื่องก่อนเสมอ เว็บใช้ IndexedDB แอปเพิ่มสำเนาใน `DRONE_STUDIO_USER_DATA/workspaces/<account hash>/` จึงไม่ผูกกับพอร์ต localhost ของรอบนั้น การซิงก์ใช้บัญชีโรงเรียนและ private bucket; ขัดแย้งจะสร้างสำเนา ประวัติบัญชีเปิดย้อนรุ่นได้

## เว็บที่ deploy ด้วย Compose

เพิ่ม environment ใน Komodo (เก็บค่าเดิมทั้งหมด):

```dotenv
STUDIO_LSP_SECRET=<สุ่มด้วย openssl rand -hex 32>
NEXT_PUBLIC_STUDIO_LSP_URL=wss://drone.dekgp.com/api/studio/lsp
STUDIO_ASSET_BUCKET=<ชื่อ R2 bucket ส่วนตัวที่ไม่ได้เปิด public access>
STUDIO_LSP_MAX_SESSIONS=4
STUDIO_LANGUAGE_ENABLED=1
```

`STUDIO_LSP_SECRET` ต้องตรงกันระหว่าง web และ language service ห้ามใช้ค่าตัวอย่างเป็น secret จริง ใช้ R2 credentials เดิมที่มีสิทธิ์ bucket ใหม่นี้ ไม่มี public URL ของโมเดลผู้ใช้ API ตรวจเจ้าของก่อนอ่านทุกครั้ง ตั้ง `STUDIO_LANGUAGE_ENABLED=0` เพื่อปิดเฉพาะ semantic service ชั่วคราวได้ โค้ดยังบันทึก/คอมไพล์ได้ตามเดิม

1. สำรองฐานข้อมูล จากนั้นใช้ migration `202612100001_studio_workspaces` ผ่านกระบวนการ migration ของเซิร์ฟเวอร์ (`bunx prisma migrate deploy` สำหรับฐานที่มี migration history ตรงแล้ว) อย่า `db push` ทับฐานที่มี drift โดยไม่ตรวจ
2. Build/redeploy Compose ซึ่งมี web, language และ gateway แล้วเปลี่ยน Cloudflare Public Hostname service จาก `http://drone-lukhamhan-web:3000` เป็น **`http://drone-lukhamhan-gateway:8080`** เพื่อให้ WebSocket ไป language service ได้
3. ตรวจ `GET /health` ของ language ภายในเครือข่าย และทดสอบเปิด Studio ด้วยบัญชีโรงเรียน ป้อน C++ แล้วดูสถานะ clangd พร้อม
4. language container ใช้ bubblewrap แยก temp workspace, mount toolchain แบบอ่านอย่างเดียว, ปิด network ของ clangd และไม่รับ DB/R2 secrets ต้องเป็น Linux ที่อนุญาต unprivileged user namespaces ทดสอบ sandbox บนเครื่อง deploy ก่อนเปิดใช้งาน ถ้า runtime ปิด user namespace จะไม่เปิด workspace ให้ ห้ามเอา sandbox ออกเพื่อแก้ให้ผ่าน

web image ยังคง target `runner`; language ใช้ target `language` แยกต่างหาก ไม่ควรรัน language เป็น public service โดยตรง ใช้ ticket อายุ 60 วินาทีจาก API เท่านั้น ticket ใช้ซ้ำไม่ได้ จำกัด session และตัดเมื่อ idle 5 นาที

## Desktop

`bun run desktop:rust:build` เตรียม Node sidecar, Arduino CLI/core/IRremote, clangd 23.1.0 และ grammar WASM ก่อนแพ็ก ตรึง SHA-256 จาก official clangd release ใน `tools/language/clangd-releases.json` ไฟล์ executable, headers และ license อยู่ใน resources/language บิลด์บน OS เป้าหมายตาม CI เดิม (Windows, macOS, Linux) ไม่ต้องติดตั้ง clangd เพิ่มภายหลัง

ระบบวิเคราะห์เปิดเฉพาะ loopback และใช้ token ในแอป บัญชีที่ใช้เข้าหน้า local ไม่ใช่หลักฐานสิทธิ์ของบัญชีเว็บ การซิงก์ต้องกดเชื่อมบัญชีโรงเรียน เปิด browser และอนุญาตรหัสอุปกรณ์ก่อน token มีอายุ 30 วัน

## ตรวจสอบ

```sh
bun test ./tools/drone/domain.test.js
STUDIO_CLANGD="$PWD/.desktop-resources/language/bin/clangd" node tools/language/tests/probe.mjs
TEST_SANDBOX=1 node tools/language/tests/probe.mjs
bun tools/language/tests/compile.ts
bun tools/language/tests/client-probe.ts
bun run typecheck
bun run desktop:build
node tools/language/tests/desktop.mjs
TAURI_CONFIG='{"bundle":{"resources":[]}}' cargo check --manifest-path src-tauri/Cargo.toml
```

การทดสอบโดเมนครอบคลุม mass/CG, schema, แพ็กเกจและ hash, Unicode C++ roundtrip, rigidbody สมดุล, payload mass loss, ฟิสิกส์ต่อเนื่องและ group transforms ส่วน UI ควรตรวจที่ desktop และ viewport แคบ: เพิ่ม/ลากโมเดล เปลี่ยนไฟล์ ลากบล็อก เปลี่ยนโค้ด รีเฟรช เปิดโปรเจกต์ และซิงก์ข้ามเครื่อง
