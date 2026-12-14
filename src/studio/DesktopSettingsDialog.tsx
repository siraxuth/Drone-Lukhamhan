'use client';

import { useState } from 'react';
import { Palette, Keyboard, Code2, RotateCcw, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { defaultSettings, type DesktopSettings, type ThemeColor } from './desktop-settings';
import { EditorThemeSettings } from './EditorThemeSettings';
import type { EditorTheme } from './editor-themes';

const shortcutLabels: Record<string, string> = {
  save: 'บันทึกโปรเจกต์', find: 'ค้นหาในไฟล์', openSettings: 'เปิดการตั้งค่า', selectNext: 'เลือกข้อความซ้ำถัดไป', selectAllMatches: 'เลือกข้อความที่ตรงกันทั้งหมด',
  copyLineDown: 'คัดลอกบรรทัดลง', copyLineUp: 'คัดลอกบรรทัดขึ้น', deleteLine: 'ลบบรรทัด', toggleComment: 'สลับคอมเมนต์', suggestions: 'เปิดคำแนะนำโค้ด',
  compile: 'คอมไพล์โค้ดใน Studio', upload: 'อัปโหลดลงบอร์ดใน Studio',
};
const shortcutOptions = ['Ctrl+S', 'Ctrl+F', 'Ctrl+,', 'Ctrl+D', 'Ctrl+Shift+D', 'Ctrl+Shift+L', 'Alt+Shift+↓', 'Alt+Shift+↑', 'Ctrl+Shift+K', 'Ctrl+/', 'Ctrl+Space', 'Ctrl+R', 'Ctrl+U', 'Ctrl+Shift+R', 'Ctrl+Shift+U'];

export function DesktopSettingsDialog({ open, onOpenChange, settings, onChange, onEditorThemePreview, desktopMode = true, initialTab = 'appearance' }: {
  open: boolean;
  onOpenChange(open: boolean): void;
  settings: DesktopSettings;
  onChange(settings: DesktopSettings): void;
  onEditorThemePreview?(theme: EditorTheme | null): void;
  desktopMode?: boolean;
  initialTab?: 'appearance' | 'editor';
}) {
  const [themeName, setThemeName] = useState('');
  const [draftTheme, setDraftTheme] = useState<Omit<ThemeColor, 'id' | 'name'>>({ background: '#15211f', surface: '#1e302b', foreground: '#e8f2e9', accent: '#82e3a1' });
  const currentTheme = settings.customThemes.find(item => item.id === settings.theme);
  const shortcutCounts = Object.values(settings.shortcuts).reduce<Record<string, number>>((counts, value) => ({ ...counts, [value]: (counts[value] ?? 0) + 1 }), {});
  const hasShortcutConflict = Object.values(shortcutCounts).some(count => count > 1);
  const patch = (changes: Partial<DesktopSettings>) => onChange({ ...settings, ...changes });
  const patchShortcut = (name: string, value: string) => patch({ shortcuts: { ...settings.shortcuts, [name]: value } });

  function addTheme() {
    const name = themeName.trim();
    if (!name || settings.customThemes.length >= 12) return;
    const theme: ThemeColor = { id: crypto.randomUUID(), name, ...draftTheme };
    patch({ customThemes: [...settings.customThemes, theme], theme: theme.id });
    setThemeName('');
  }

  function updateTheme(changes: Partial<ThemeColor>) {
    if (!currentTheme) return;
    const customThemes = settings.customThemes.map(theme => theme.id === currentTheme.id ? { ...theme, ...changes } : theme);
    patch({ customThemes });
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="flex h-[min(90dvh,52rem)] w-[min(96vw,58rem)] max-w-none flex-col overflow-hidden p-0 sm:max-w-[58rem]">
      <DialogHeader className="shrink-0 border-b border-line px-6 py-5 pr-14">
        <DialogTitle className="text-xl">การตั้งค่า Drone Studio</DialogTitle>
        <DialogDescription>ตั้งค่าเก็บไว้ในเบราว์เซอร์หรือแอปนี้ · ใช้ได้แม้ไม่มีอินเทอร์เน็ต</DialogDescription>
      </DialogHeader>
      <Tabs key={initialTab} defaultValue={initialTab} className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <TabsList className="mx-5 mt-4 grid shrink-0 grid-cols-3">
          <TabsTrigger value="appearance"><Palette aria-hidden /> รูปลักษณ์</TabsTrigger>
          <TabsTrigger value="keyboard"><Keyboard aria-hidden /> คีย์ลัด</TabsTrigger>
          <TabsTrigger value="editor"><Code2 aria-hidden /> ตัวแก้โค้ด</TabsTrigger>
        </TabsList>
        <TabsContent value="appearance" className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-5">
          <div className="grid gap-6">
            <section className="grid gap-3">
              <div><h3 className="font-semibold">ธีมแอป</h3><p className="text-sm text-muted-foreground">เลือกสีของหน้าต่างและเมนู</p></div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { id: 'dark', name: 'Dark', colors: ['#18181b', '#27272a', '#f4f4f5', '#a1a1aa'] },
                  { id: 'light', name: 'Light', colors: ['#f4f4f5', '#ffffff', '#18181b', '#52525b'] },
                  ...settings.customThemes.map(theme => ({ id: theme.id, name: theme.name, colors: [theme.background, theme.surface, theme.foreground, theme.accent] })),
                ].map(theme => <button key={theme.id} type="button" onClick={() => patch({ theme: theme.id })} aria-pressed={settings.theme === theme.id} className={`rounded-2xl border p-2 text-left transition ${settings.theme === theme.id ? 'border-primary ring-2 ring-primary/30' : 'border-line hover:border-foreground/30'}`}>
                  <div className="mb-2 flex h-12 overflow-hidden rounded-xl" style={{ backgroundColor: theme.colors[0] }}><span className="m-1 flex-1 rounded-lg" style={{ backgroundColor: theme.colors[1] }} /><span className="my-1 mr-1 w-2 rounded-full" style={{ backgroundColor: theme.colors[3] }} /></div>
                  <span className="px-1 text-sm font-medium">{theme.name}</span>
                </button>)}
              </div>
            </section>
            {currentTheme && <section className="grid gap-3 rounded-2xl border border-line p-4">
              <div className="flex items-center justify-between"><div><h3 className="font-semibold">ปรับธีม {currentTheme.name}</h3><p className="text-sm text-muted-foreground">เปลี่ยนสีแล้วเห็นผลทันที</p></div>
                <Button variant="ghost" size="sm" aria-label="ลบธีมนี้" onClick={() => patch({ customThemes: settings.customThemes.filter(theme => theme.id !== currentTheme.id), theme: 'dark' })}><Trash2 aria-hidden /> ลบธีม</Button></div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[
                ['background', 'พื้นหลัง'], ['surface', 'แผง'], ['foreground', 'ตัวอักษร'], ['accent', 'สีเน้น'],
              ].map(([key, label]) => <label key={key} className="grid gap-2 text-sm">{label}<span className="flex items-center gap-2 rounded-xl border border-line p-2"><input type="color" value={currentTheme[key as keyof ThemeColor] as string} onChange={event => updateTheme({ [key]: event.target.value } as Partial<ThemeColor>)} className="size-9 cursor-pointer rounded-lg border-0 bg-transparent" /><code>{currentTheme[key as keyof ThemeColor] as string}</code></span></label>)}</div>
            </section>}
            <section className="grid gap-3 rounded-2xl border border-line p-4">
              <div><h3 className="font-semibold">สร้างธีมสีของฉัน</h3><p className="text-sm text-muted-foreground">บันทึกธีมได้สูงสุด 12 แบบ</p></div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[
                ['background', 'พื้นหลัง'], ['surface', 'แผง'], ['foreground', 'ตัวอักษร'], ['accent', 'สีเน้น'],
              ].map(([key, label]) => <label key={key} className="grid gap-2 text-sm">{label}<input aria-label={label} type="color" value={draftTheme[key as keyof typeof draftTheme]} onChange={event => setDraftTheme(previous => ({ ...previous, [key]: event.target.value }))} className="h-10 w-full cursor-pointer rounded-lg border border-line bg-canvas p-1" /></label>)}</div>
              <div className="flex flex-wrap gap-2"><input value={themeName} onChange={event => setThemeName(event.target.value)} maxLength={32} placeholder="ชื่อธีม เช่น Forest" className="min-h-10 min-w-48 flex-1 rounded-xl border border-line bg-canvas px-3" /><Button type="button" onClick={addTheme} disabled={!themeName.trim() || settings.customThemes.length >= 12}><Plus aria-hidden /> เพิ่มธีม</Button></div>
            </section>
          </div>
        </TabsContent>
        <TabsContent value="keyboard" className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-5">
          <div className="mb-4"><h3 className="font-semibold">คีย์ลัดตัวแก้โค้ด</h3><p className="text-sm text-muted-foreground">เปลี่ยนชุดปุ่มได้ · Ctrl จะใช้เป็น Command บน macOS · Alt+คลิก เพิ่มตำแหน่งเคอร์เซอร์</p></div>
          {hasShortcutConflict && <p role="status" className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">มีคีย์ลัดซ้ำกัน · เลือกชุดปุ่มที่ไม่ซ้ำเพื่อให้คำสั่งทำงานตรงตามที่ตั้งไว้</p>}
          <div className="divide-y divide-line rounded-2xl border border-line">{Object.entries(shortcutLabels).map(([name, label]) => <label key={name} className="flex min-h-14 items-center justify-between gap-4 px-4 py-2 text-sm"><span>{label}</span><select aria-label={`คีย์ลัด ${label}`} value={settings.shortcuts[name] ?? ''} onChange={event => patchShortcut(name, event.target.value)} className="min-h-10 min-w-36 rounded-xl border border-line bg-canvas px-3 font-mono text-xs">
            {shortcutOptions.map(shortcut => <option value={shortcut} key={shortcut}>{shortcut}</option>)}
          </select></label>)}</div>
          <Button variant="outline" className="mt-4" onClick={() => patch({ shortcuts: defaultSettings.shortcuts })}><RotateCcw aria-hidden /> คืนคีย์ลัดเริ่มต้น</Button>
        </TabsContent>
        <TabsContent value="editor" className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-5">
          <div className="grid gap-5">
            <EditorThemeSettings settings={settings} onChange={onChange} onPreview={onEditorThemePreview} />
            <div><h3 className="font-semibold">ตัวแก้โค้ด C++</h3><p className="text-sm text-muted-foreground">ตั้งขนาดตัวอักษร การเยื้อง และการจัดบรรทัดให้เหมาะกับการเขียนโค้ด</p></div>
            <label className="grid gap-2 text-sm">ขนาดตัวอักษร · {settings.fontSize} px<input type="range" min="11" max="28" value={settings.fontSize} onChange={event => patch({ fontSize: Number(event.target.value) })} /></label>
            <label className="grid gap-2 text-sm">จำนวนช่องว่างเมื่อกด Tab<select className="min-h-11 rounded-xl border border-line bg-canvas px-3" value={settings.tabSize} onChange={event => patch({ tabSize: Number(event.target.value) as 2 | 4 })}><option value={2}>2 ช่อง</option><option value={4}>4 ช่อง</option></select></label>
            {[
              ['wordWrap', 'ตัดบรรทัดยาวให้พอดีกับหน้าต่าง'], ['minimap', 'แสดงแผนที่โค้ดด้านขวา'],
              ...(desktopMode ? [['updateChecks', 'ตรวจหาอัปเดตอัตโนมัติเมื่อออนไลน์']] : []),
              ['autoIndent', 'จัดย่อหน้าอัตโนมัติ'],
            ].map(([key, label]) => <label key={key} className="flex items-center justify-between gap-4 rounded-xl border border-line px-4 py-3 text-sm"><span>{label}</span><input type="checkbox" checked={settings[key as keyof DesktopSettings] as boolean} onChange={event => patch({ [key]: event.target.checked } as Partial<DesktopSettings>)} className="size-5 accent-primary" /></label>)}
            <p className="rounded-xl bg-surface-2 p-4 text-sm leading-relaxed text-muted-foreground">Ctrl+D เลือกคำถัดไป · Alt+คลิกเพิ่ม cursor · Alt+Shift+↑/↓ คัดลอกบรรทัด · Ctrl+Shift+L เลือกทุกตำแหน่ง · Ctrl+Space เปิดคำแนะนำ</p>
          </div>
        </TabsContent>
      </Tabs>
    </DialogContent>
  </Dialog>;
}
