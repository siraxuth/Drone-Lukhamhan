'use client';

import { StudioSelect, StudioOption } from '@/studio/StudioSelect';
import { useState } from 'react';
import { Palette, Keyboard, Code2, RotateCcw, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { defaultSettings, type DesktopSettings, type ThemeColor } from './desktop-settings';
import { EditorThemeSettings } from './EditorThemeSettings';
import type { EditorTheme } from './editor-themes';
import { studioTranslations } from './studio-locale';

const shortcutLabels: Record<string, [string, string]> = {
  save: ['บันทึกโปรเจกต์', 'Save project'], find: ['ค้นหาในไฟล์', 'Find in file'], openSettings: ['เปิดการตั้งค่า', 'Open settings'], selectNext: ['เลือกข้อความซ้ำถัดไป', 'Select next match'], selectAllMatches: ['เลือกข้อความที่ตรงกันทั้งหมด', 'Select all matches'],
  copyLineDown: ['คัดลอกบรรทัดลง', 'Duplicate line down'], copyLineUp: ['คัดลอกบรรทัดขึ้น', 'Duplicate line up'], deleteLine: ['ลบบรรทัด', 'Delete line'], toggleComment: ['สลับคอมเมนต์', 'Toggle comment'], suggestions: ['เปิดคำแนะนำโค้ด', 'Show code suggestions'],
  compile: ['คอมไพล์โค้ดใน Studio', 'Verify sketch'], upload: ['อัปโหลดลงบอร์ดใน Studio', 'Upload to board'],
};
const shortcutOptions = ['Ctrl+S', 'Ctrl+F', 'Ctrl+,', 'Ctrl+D', 'Ctrl+Shift+D', 'Ctrl+Shift+L', 'Alt+Shift+↓', 'Alt+Shift+↑', 'Ctrl+Shift+K', 'Ctrl+/', 'Ctrl+Space', 'Ctrl+R', 'Ctrl+U', 'Ctrl+Shift+R', 'Ctrl+Shift+U'];

export function DesktopSettingsDialog({ open, onOpenChange, settings, onChange, onEditorThemePreview, desktopMode = true, initialTab = 'appearance', chrome }: {
  open: boolean;
  onOpenChange(open: boolean): void;
  settings: DesktopSettings;
  onChange(settings: DesktopSettings): void;
  onEditorThemePreview?(theme: EditorTheme | null): void;
  desktopMode?: boolean;
  initialTab?: 'appearance' | 'editor';
  chrome?: 'light' | 'dark' | 'custom';
}) {
  const t = studioTranslations[settings.interfaceLanguage];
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
    <DialogContent data-studio-chrome={chrome} lang={settings.interfaceLanguage} className="flex h-[min(90dvh,52rem)] w-[min(96vw,58rem)] max-w-none flex-col overflow-hidden p-0 sm:max-w-[58rem]">
      <DialogHeader className="shrink-0 border-b border-line px-6 py-5 pr-14">
        <DialogTitle className="text-xl">{t("การตั้งค่า Drone Studio", "Drone Studio settings")}</DialogTitle>
        <DialogDescription>{t("ตั้งค่าเก็บไว้ในเบราว์เซอร์หรือแอปนี้ · ใช้ได้แม้ไม่มีอินเทอร์เน็ต", "Settings are saved on this device and available offline.")}</DialogDescription>
      </DialogHeader>
      <Tabs key={initialTab} defaultValue={initialTab} className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <TabsList className="mx-5 mt-4 grid shrink-0 grid-cols-3">
          <TabsTrigger value="appearance"><Palette aria-hidden />{t("รูปลักษณ์", "Appearance")}</TabsTrigger>
          <TabsTrigger value="keyboard"><Keyboard aria-hidden />{t("คีย์ลัด", "Shortcuts")}</TabsTrigger>
          <TabsTrigger value="editor"><Code2 aria-hidden />{t("ตัวแก้โค้ด", "Editor")}</TabsTrigger>
        </TabsList>
        <TabsContent value="appearance" className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-5">
          <div className="grid gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span id="studio-interface-language" className="font-semibold">{t('ภาษาเมนู', 'Interface language')}</span>
              <div role="group" aria-labelledby="studio-interface-language" className="flex gap-1 squircle-xl border border-line p-1">
                <Button type="button" size="sm" variant={settings.interfaceLanguage === 'th' ? 'default' : 'ghost'} aria-pressed={settings.interfaceLanguage === 'th'}
                  lang="th" onClick={() => patch({ interfaceLanguage: 'th' })}>ไทย</Button>
                <Button type="button" size="sm" variant={settings.interfaceLanguage === 'en' ? 'default' : 'ghost'} aria-pressed={settings.interfaceLanguage === 'en'}
                  lang="en" onClick={() => patch({ interfaceLanguage: 'en' })}>English</Button>
              </div>
            </div>
            <section className="grid gap-3">
              <div><h3 className="font-semibold">{t("ธีมแอป", "App theme")}</h3><p className="text-sm text-muted-foreground">{t("เลือกสีของหน้าต่างและเมนู", "Choose the colors of windows and menus.")}</p></div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { id: 'dark', name: t('มืด', 'Dark'), colors: ['#18181b', '#27272a', '#f4f4f5', '#a1a1aa'] },
                  { id: 'light', name: t('สว่าง', 'Light'), colors: ['#f4f4f5', '#ffffff', '#18181b', '#52525b'] },
                  ...settings.customThemes.map(theme => ({ id: theme.id, name: theme.name, colors: [theme.background, theme.surface, theme.foreground, theme.accent] })),
                ].map(theme => <button key={theme.id} type="button" onClick={() => patch({ theme: theme.id })} aria-pressed={settings.theme === theme.id} className={`rounded-2xl border p-2 text-left transition ${settings.theme === theme.id ? 'border-primary ring-2 ring-primary/30' : 'border-line hover:border-foreground/30'}`}>
                  <div className="mb-2 flex h-12 overflow-hidden rounded-xl" style={{ backgroundColor: theme.colors[0] }}><span className="m-1 flex-1 rounded-lg" style={{ backgroundColor: theme.colors[1] }} /><span className="my-1 mr-1 w-2 rounded-full" style={{ backgroundColor: theme.colors[3] }} /></div>
                  <span className="px-1 text-sm font-medium">{theme.name}</span>
                </button>)}
              </div>
            </section>
            {currentTheme && <section className="grid gap-3 rounded-2xl border border-line p-4">
              <div className="flex items-center justify-between"><div><h3 className="font-semibold">{t("ปรับธีม", "Edit theme")}{currentTheme.name}</h3><p className="text-sm text-muted-foreground">{t("เปลี่ยนสีแล้วเห็นผลทันที", "Changes apply immediately.")}</p></div>
                <Button variant="ghost" size="sm" aria-label={t("ลบธีมนี้", "Delete this theme")} onClick={() => patch({ customThemes: settings.customThemes.filter(theme => theme.id !== currentTheme.id), theme: 'dark' })}><Trash2 aria-hidden />{t("ลบธีม", "Delete theme")}</Button></div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[
                ['background', t("พื้นหลัง", "Background")], ['surface', t("แผง", "Panel")], ['foreground', t("ตัวอักษร", "Text")], ['accent', t("สีเน้น", "Accent")],
              ].map(([key, label]) => <label key={key} className="grid gap-2 text-sm">{label}<span className="flex items-center gap-2 rounded-xl border border-line p-2"><input type="color" value={currentTheme[key as keyof ThemeColor] as string} onChange={event => updateTheme({ [key]: event.target.value } as Partial<ThemeColor>)} className="size-9 cursor-pointer rounded-lg border-0 bg-transparent" /><code>{currentTheme[key as keyof ThemeColor] as string}</code></span></label>)}</div>
            </section>}
            <section className="grid gap-3 rounded-2xl border border-line p-4">
              <div><h3 className="font-semibold">{t("สร้างธีมสีของฉัน", "Create a custom theme")}</h3><p className="text-sm text-muted-foreground">{t("บันทึกธีมได้สูงสุด 12 แบบ", "Save up to 12 themes.")}</p></div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[
                ['background', t("พื้นหลัง", "Background")], ['surface', t("แผง", "Panel")], ['foreground', t("ตัวอักษร", "Text")], ['accent', t("สีเน้น", "Accent")],
              ].map(([key, label]) => <label key={key} className="grid gap-2 text-sm">{label}<input aria-label={label} type="color" value={draftTheme[key as keyof typeof draftTheme]} onChange={event => setDraftTheme(previous => ({ ...previous, [key]: event.target.value }))} className="h-10 w-full cursor-pointer rounded-lg border border-line bg-canvas p-1" /></label>)}</div>
              <div className="flex flex-wrap gap-2"><input value={themeName} onChange={event => setThemeName(event.target.value)} maxLength={32} placeholder={t("ชื่อธีม เช่น Forest", "Theme name, e.g. Forest")} className="min-h-10 min-w-48 flex-1 rounded-xl border border-line bg-canvas px-3" /><Button type="button" onClick={addTheme} disabled={!themeName.trim() || settings.customThemes.length >= 12}><Plus aria-hidden />{t("เพิ่มธีม", "Add theme")}</Button></div>
            </section>
          </div>
        </TabsContent>
        <TabsContent value="keyboard" className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-5">
          <div className="mb-4"><h3 className="font-semibold">{t("คีย์ลัดตัวแก้โค้ด", "Editor shortcuts")}</h3><p className="text-sm text-muted-foreground">{t("เปลี่ยนชุดปุ่มได้ · Ctrl จะใช้เป็น Command บน macOS · Alt+คลิก เพิ่มตำแหน่งเคอร์เซอร์", "Customize the shortcuts. Use Command for Ctrl on macOS. Alt+click adds a cursor.")}</p></div>
          {hasShortcutConflict && <p role="status" className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">{t("มีคีย์ลัดซ้ำกัน · เลือกชุดปุ่มที่ไม่ซ้ำเพื่อให้คำสั่งทำงานตรงตามที่ตั้งไว้", "Some actions share a shortcut. Assign a different shortcut to each action.")}</p>}
          <div className="divide-y divide-line rounded-2xl border border-line">{Object.entries(shortcutLabels).map(([name, label]) => <label key={name} className="flex min-h-14 items-center justify-between gap-4 px-4 py-2 text-sm"><span>{t(...label)}</span><StudioSelect aria-label={t(`คีย์ลัด ${label[0]}`, `${label[1]} shortcut`)} value={settings.shortcuts[name] ?? ''} onChange={event => patchShortcut(name, event.target.value)} className="min-h-10 min-w-36 rounded-xl border border-line bg-canvas px-3 font-mono text-xs">
            {shortcutOptions.map(shortcut => <StudioOption value={shortcut} key={shortcut}>{shortcut}</StudioOption>)}
          </StudioSelect></label>)}</div>
          <Button variant="outline" className="mt-4" onClick={() => patch({ shortcuts: defaultSettings.shortcuts })}><RotateCcw aria-hidden />{t("คืนคีย์ลัดเริ่มต้น", "Restore default shortcuts")}</Button>
        </TabsContent>
        <TabsContent value="editor" className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-5">
          <div className="grid gap-5">
            <EditorThemeSettings settings={settings} onChange={onChange} onPreview={onEditorThemePreview} />
            <div><h3 className="font-semibold">{t("ตัวแก้โค้ด C++", "C++ editor")}</h3><p className="text-sm text-muted-foreground">{t("ตั้งขนาดตัวอักษร การเยื้อง และการจัดบรรทัดให้เหมาะกับการเขียนโค้ด", "Adjust text size, indentation, and line wrapping.")}</p></div>
            <label className="grid gap-2 text-sm">{t("ขนาดตัวอักษร ·", "Font size ·")}{settings.fontSize} px<input type="range" min="11" max="28" value={settings.fontSize} onChange={event => patch({ fontSize: Number(event.target.value) })} /></label>
            <label className="grid gap-2 text-sm">{t("จำนวนช่องว่างเมื่อกด Tab", "Tab width")}<StudioSelect className="min-h-11 rounded-xl border border-line bg-canvas px-3" value={settings.tabSize} onChange={event => patch({ tabSize: Number(event.target.value) as 2 | 4 })}><StudioOption value={2}>{t("2 ช่อง", "2 spaces")}</StudioOption><StudioOption value={4}>{t("4 ช่อง", "4 spaces")}</StudioOption></StudioSelect></label>
            {[
              ['wordWrap', t("ตัดบรรทัดยาวให้พอดีกับหน้าต่าง", "Wrap long lines")], ['minimap', t("แสดงแผนที่โค้ดด้านขวา", "Show minimap")],
              ...(desktopMode ? [['updateChecks', t("ตรวจหาอัปเดตอัตโนมัติเมื่อออนไลน์", "Check for updates automatically")]] : []),
              ['autoIndent', t("จัดย่อหน้าอัตโนมัติ", "Auto-indent")],
            ].map(([key, label]) => <label key={key} className="flex items-center justify-between gap-4 rounded-xl border border-line px-4 py-3 text-sm"><span>{label}</span><input type="checkbox" checked={settings[key as keyof DesktopSettings] as boolean} onChange={event => patch({ [key]: event.target.checked } as Partial<DesktopSettings>)} className="size-5 accent-primary" /></label>)}
          </div>
        </TabsContent>
      </Tabs>
    </DialogContent>
  </Dialog>;
}
