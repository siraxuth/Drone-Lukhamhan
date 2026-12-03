import type { Metadata } from 'next';
import { shareMetadata } from '@/lib/og';
import { Studio } from '@/lightshow/Studio';

const path = '/simulator/dronelightshow';
const title = 'สตูดิโอโดรนแปรอักษร';
const description = 'จัดจุดโดรนเป็นรูป 3 มิติ ทำแอนิเมชันและสีไฟ พร้อมบทฝึกทีละขั้นและส่งงานไปเปิดต่อใน Blender';

export const metadata: Metadata = {
  title, description, alternates: { canonical: path }, ...shareMetadata({ title, description, path }),
};

export default function Page() {
  return <Studio />;
}
