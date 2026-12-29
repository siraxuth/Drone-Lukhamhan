<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Push, Release โปรแกรม และ deploy เว็บ

เมื่อผู้ใช้สั่งให้ push ให้ commit และ push ขึ้นสาขาที่กำลังทำงานหรือสาขาที่ผู้ใช้ระบุ ตรวจว่า commit ถึง remote แล้วรายงานสาขาและ commit ให้ผู้ใช้ทราบ

เมื่อผู้ใช้สั่ง push ให้ปล่อย Release ของโปรแกรม Drone Studio Desktop ด้วย เว้นแต่ผู้ใช้ระบุให้ push อย่างเดียว ตรวจเลขเวอร์ชันและ CHANGELOG ให้ตรงกัน รอให้ CI ของ commit ที่จะเผยแพร่บน `main` ผ่าน แล้วรัน `gh workflow run release.yml --ref main -f confirm=desktop` ติดตามจนเผยแพร่สำเร็จ ตรวจตัวติดตั้งและไฟล์อัปเดต แล้วส่งลิงก์ GitHub Release ให้ผู้ใช้ หาก commit ยังไม่อยู่บน `main` ให้แจ้งผู้ใช้และอย่าปล่อยโปรแกรมจากโค้ดคนละรุ่น

ผู้ใช้จะกด deploy เว็บเอง ห้ามอัปเดตสาขา `release` ใช้ `confirm=release` หรือกด deploy เว็บใน Komodo หรือระบบอื่นจากคำสั่ง push ไม่ต้องขอ URL หรือข้อมูลเข้าระบบ deploy เว็บ

## Skills ของ repo นี้

skill อยู่ที่ `.agents/skills/<ชื่อ>/SKILL.md` (Codex และ agent ที่รองรับมาตรฐาน Agent Skills อ่านจากที่นี่ · Claude Code เห็นผ่าน symlink ใน `.claude/skills/`) ถ้า agent ของคุณไม่โหลด skill เอง ให้เปิดอ่าน `SKILL.md` ที่ตรงกับงานก่อนเริ่ม

- `remotion-skill` — ทำ/แก้คลิปวิดีโอด้วย Remotion ในโฟลเดอร์ `video/` (16:9 และ 9:16, motion แน่นแต่คลีน, เสียงสังเคราะห์, เรนเดอร์และตรวจ)
