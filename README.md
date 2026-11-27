# ชมรมโดรน ลือคำหาญฯ — drone.dekgp.com

เว็บเรียนโดรนของชมรมโดรน โรงเรียนลือคำหาญวารินชำราบ: บทเรียนภาษาไทยตั้งแต่หลักการบินจนถึงเขียนโค้ดสั่งโดรน, ตัวจำลองการบิน 3 มิติขนาดสนามจริง, สนามและกติกาแข่งขัน, และหลังบ้านจัดการเนื้อหา

เวอร์ชันปัจจุบัน: ดู [CHANGELOG.md](CHANGELOG.md) (และหน้า `/changelog` บนเว็บ)

## เทคโนโลยี

Next.js 16 (App Router, Turbopack) · React 19 · Tailwind CSS v4 · shadcn/ui (Base UI) · Fumadocs (บทเรียน MDX) · React Three Fiber (โดรน/สนาม 3 มิติ) · Prisma 7 + Neon Postgres · Better Auth · Cloudflare R2 · Tiptap · ใช้ Bun

## เริ่มพัฒนา

```bash
bun install
cp .env.example .env.local     # แล้วใส่ค่าจริง
bun run db:push                # สร้างตารางในฐานข้อมูล
bun run prisma/seed-challenges.ts   # (ไม่บังคับ) ใส่โจทย์ฝึกตัวอย่าง 14 ข้อ
bun run dev                    # http://localhost:3000
```

## โครงสร้างโฟลเดอร์

| พาธ | อะไร |
| --- | --- |
| `content/docs/` | บทเรียน (MDX) แยกหมวด `meta.json` กำหนดลำดับ |
| `src/app/` | หน้าและ API (หน้าแรก, `/docs`, `/simulator`, `/field`, `/works`, `/changelog`, `/team`, `/admin`) |
| `src/flight/` | เอนจินและตัวจำลองการบิน |
| `src/field/` | สนาม 3 มิติ/2 มิติ |
| `src/scene/` | โดรน 3 มิติบนหน้าแรก |
| `src/rules/` | กติกาแข่งขันรายปี (ข้อมูล ไม่ใช่ UI) |
| `src/lib/` | ฐานข้อมูล, auth, SEO (`site.ts`, `schema.ts`, `og.tsx`) |
| `prisma/` | schema และ seed |
| `assets/blender/` | ไฟล์ต้นฉบับโมเดลโดรน (ไม่เสิร์ฟสาธารณะ) |
| `.claude/skills/` | สกิลผู้ช่วยเขียน (`humanizer-th` ขัดข้อความภาษาไทย) |

## ขึ้นเว็บ

สองสาขา: `main` (รวมงาน → ลิงก์ทดลอง) และ `release` (→ drone.dekgp.com) อ่านขั้นตอนเต็มใน [DEPLOY.md](DEPLOY.md)

## ที่มาและเครดิต

- กติกาและขนาดสนามอ้างอิงเอกสารการแข่งขัน ปี ๒๕๖๙ ของสมาคมกีฬาเครื่องบินจำลองและวิทยุบังคับ
- ภาพจากคู่มือ RCSA EDU ในบทเรียนเป็นลิขสิทธิ์ของ RCSA ใช้เพื่อการศึกษาและใส่เครดิตไว้ที่แต่ละภาพ (รายการใน `docs-images.md`)
- `humanizer-th` ดัดแปลงจาก [blader/humanizer](https://github.com/blader/humanizer) (MIT)

## ภารกิจบินกู้ภัย

หน้า `/simulator/rescue` อ่านแผนที่จาก `content/rescue/maps/<map-id>/map.json` และภารกิจจาก `content/rescue/missions/<mission-id>.json` ตอน build เพิ่มไฟล์แล้วใช้ `bun run build` เพื่อให้รายการบนเว็บอัปเดต

1. ทำแผนที่จากตัวอย่าง `river` กำหนด `id` ให้ตรงกับชื่อโฟลเดอร์ ระบุจุดขึ้นบิน `spawn` ขอบเขต `bounds` และจุดสำคัญ `poi` พิกัด X/Z และความสูงใช้เมตร เลือก `riverside` สำหรับแผนที่ริมแม่น้ำที่มีช่องน้ำ สะพาน ท่าเรือ และกลุ่มต้นไม้ หรือ `legacyLayout` สำหรับฉากพื้นราบเดิม ภารกิจริมแม่น้ำทั้งหกใช้แผนที่ `river` ร่วมกัน ระบบวัดความสูงจากพื้นหรือผิวน้ำใต้โดรน
2. ทำภารกิจโดยให้ `id` ตรงกับชื่อไฟล์ ใช้ `mapId` อ้างแผนที่และกำหนด `order` ให้ไม่ซ้ำ ขั้นภารกิจอ้าง `poi:<id>` และระบุรัศมีกับช่วงความสูง ขั้นสุดท้ายใช้ `return_and_land` ที่ `home`
3. ใช้ `bun test tests/rescue-mission-engine.test.ts` เพื่อตรวจการโหลดข้อมูลและกติกา แล้วเข้า Rescue เลือกงาน อ่านสรุปก่อนขึ้นบิน และลองบินด้วยรีโมท USB หรือจับคู่มือถือ

โมเดลโดรน RCSA EDU ของสนามเดิมมีวิธี export ใน [คู่มือ Blender](assets/blender/README.md)
