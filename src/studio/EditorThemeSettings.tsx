'use client';

import { StudioSelect, StudioOption } from '@/studio/StudioSelect';
import { useEffect, useRef, useState } from 'react';
import { Copy, Download, Plus, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { activeEditorTheme, editorColorLabels, editorThemes, parseEditorTheme, type EditorColor, type EditorTheme } from './editor-themes';
import type { DesktopSettings } from './desktop-settings';
import { studioTranslations } from './studio-locale';

const englishColors: Record<EditorColor, string> = {
  background: 'Background', foreground: 'Text', accent: 'Cursor and selection', keyword: 'Keyword',
  type: 'Type', function: 'Function', string: 'String', number: 'Number', comment: 'Comment',
  operator: 'Operator', directive: 'Preprocessor directive', constant: 'Constant',
};

function Preview({ theme }: { theme: EditorTheme }) {
  const { colors } = theme;
  return <div className="overflow-hidden whitespace-nowrap font-mono text-xs leading-5" style={{ background: colors.background, color: colors.foreground }}>
    <div><span style={{ color: colors.comment }}>// Arduino Nano</span></div>
    <div><span style={{ color: colors.type }}>void</span>{' '}<span style={{ color: colors.function }}>setup</span>() {'{'}</div>
    <div>{'  '}<span style={{ color: colors.keyword }}>const</span>{' '}<span style={{ color: colors.type }}>int</span> pin <span style={{ color: colors.operator }}>=</span> <span style={{ color: colors.number }}>5</span>;</div>
    <div>{'  '}<span style={{ color: colors.function }}>Serial.println</span>(<span style={{ color: colors.string }}>"Ready"</span>);</div>
    <div>{'}'}</div>
  </div>;
}

export function EditorThemeSettings({ settings, onChange, onPreview }: {
  settings: DesktopSettings;
  onChange(settings: DesktopSettings): void;
  onPreview?(theme: EditorTheme | null): void;
}) {
  const t = studioTranslations[settings.interfaceLanguage];
  const chosen = activeEditorTheme(settings);
  const [draft, setDraft] = useState<EditorTheme | null>(null);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const patch = (editorTheme: string, themes = settings.editorThemes) => onChange({ ...settings, editorTheme, editorThemes: themes });
  useEffect(() => { onPreview?.(draft); return () => onPreview?.(null); }, [draft, onPreview]);

  function save(theme: Omit<EditorTheme, 'id'>, id = '') {
    const valid = parseEditorTheme(theme);
    if (!valid) { setError(t("กรอกชื่อและสีรหัส HEX ให้ครบก่อนบันทึก", "Enter a name and valid hex colors before saving.")); return; }
    if (!id && settings.editorThemes.length >= 24) { setError(t("บันทึกได้สูงสุด 24 ธีม · ลบธีมเดิมก่อนเพิ่มธีมใหม่", "You can save up to 24 themes. Delete one to add a new theme.")); return; }
    const saved = { ...valid, id: id || `custom-${crypto.randomUUID()}` };
    patch(saved.id, id ? settings.editorThemes.map(item => item.id === id ? saved : item) : [...settings.editorThemes, saved]);
    setDraft(null);
    setError('');
  }

  async function importTheme(file: File) {
    try {
      if (file.size > 32_768) throw new Error(t("ไฟล์ธีมต้องมีขนาดไม่เกิน 32 KB", "Theme files must be 32 KB or smaller."));
      const data = JSON.parse(await file.text());
      const theme = parseEditorTheme(data);
      if (data?.format !== 'drone-studio-editor-theme' || data.version !== 1 || !theme) {
        throw new Error(t("เลือกไฟล์ JSON ที่ส่งออกจากเมนูธีมโค้ดของ Drone Studio", "Select a JSON theme exported by Drone Studio."));
      }
      save(theme);
    } catch (cause) {
      setError(cause instanceof SyntaxError ? t("อ่านไฟล์ JSON ไม่สำเร็จ", "Could not read the JSON file.") : (cause as Error).message);
    }
  }

  async function exportTheme() {
    const { name, base, colors } = chosen;
    const text = JSON.stringify({ format: 'drone-studio-editor-theme', version: 1, name, base, colors }, null, 2);
    const filename = `${name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'theme'}.drone-theme.json`;
    if (window.droneStudioDesktop?.saveEditorTheme) {
      try { await window.droneStudioDesktop.saveEditorTheme(filename, text); }
      catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
      return;
    }
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <section className="grid gap-3 border-t border-line pt-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h3 className="font-semibold">{t("ธีมโค้ด C++", "C++ editor theme")}</h3><p className="text-sm text-muted-foreground">{t("เปลี่ยนสีไฮไลท์ได้แยกจากธีมแอป", "Choose syntax colors separately from the app theme.")}</p></div>
      <Button variant="outline" size="sm" aria-pressed={settings.editorTheme === 'follow-app'} onClick={() => { patch('follow-app'); setDraft(null); }}>{t("ใช้ตามธีมแอป", "Follow app theme")}</Button>
    </div>
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
      {[...editorThemes, ...settings.editorThemes].map(theme => <button type="button" key={theme.id}
        aria-pressed={settings.editorTheme === theme.id} onClick={() => { patch(theme.id); setDraft(null); setError(''); }}
        className="min-w-0 overflow-hidden squircle-xl border border-line text-left outline-offset-2 aria-pressed:border-primary aria-pressed:ring-1 aria-pressed:ring-primary">
        <div className="truncate bg-surface-2 px-2 py-1.5 text-xs font-semibold">
          {theme.id === 'arduino-light' ? t('Arduino IDE 2 · สว่าง', 'Arduino IDE 2 · Light')
            : theme.id === 'arduino-dark' ? t('Arduino IDE 2 · มืด', 'Arduino IDE 2 · Dark') : theme.name}
        </div>
        <div style={{ background: theme.colors.background }} className="px-2 py-1.5"><Preview theme={theme} /></div>
      </button>)}
    </div>
    <div className="flex flex-wrap gap-2">
      <input className="sr-only" type="file" accept=".json,application/json" ref={input} aria-label={t("นำเข้าไฟล์ธีมโค้ด", "Import editor theme")}
        onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void importTheme(file); }} />
      <Button variant="outline" size="sm" onClick={() => { setDraft({ ...chosen, id: '', name: '' }); setError(''); }}><Plus aria-hidden />{t("สร้างธีม", "New theme")}</Button>
      {chosen.id.startsWith('custom-') && <Button variant="outline" size="sm" onClick={() => setDraft(chosen)}><Copy aria-hidden />{t("แก้ธีมนี้", "Edit theme")}</Button>}
      <Button variant="outline" size="sm" onClick={() => input.current?.click()}><Upload aria-hidden />{t("นำเข้า JSON", "Import JSON")}</Button>
      <Button variant="outline" size="sm" onClick={exportTheme}><Download aria-hidden />{t("ส่งออก JSON", "Export JSON")}</Button>
      {chosen.id.startsWith('custom-') && <Button variant="ghost" size="sm" onClick={() => {
        patch('follow-app', settings.editorThemes.filter(theme => theme.id !== chosen.id)); setDraft(null);
      }}><Trash2 aria-hidden />{t("ลบธีม", "Delete theme")}</Button>}
    </div>
    {draft && <div className="grid gap-3 squircle-2xl border border-line p-3">
      <div className="flex flex-wrap gap-2">
        <input aria-label={t("ชื่อธีมโค้ด", "Editor theme name")} value={draft.name} maxLength={48} placeholder={t("ชื่อธีม", "Theme name")}
          className="min-h-10 min-w-36 flex-1 squircle-xl border border-line bg-canvas px-3" onChange={event => setDraft({ ...draft, name: event.target.value })} />
        <StudioSelect aria-label={t("พื้นฐานของธีม", "Base theme")} value={draft.base} className="min-h-10 squircle-xl border border-line bg-canvas px-3"
          onChange={event => setDraft({ ...draft, base: event.target.value === 'light' ? 'light' : 'dark' })}>
          <StudioOption value="dark">พื้นฐานมืด</StudioOption><StudioOption value="light">พื้นฐานสว่าง</StudioOption>
        </StudioSelect>
      </div>
      <div style={{ background: draft.colors.background }} className="overflow-hidden squircle-xl p-3"><Preview theme={draft} /></div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {(Object.keys(editorColorLabels) as EditorColor[]).map(key => <label key={key} className="flex min-w-0 flex-wrap items-center gap-1 text-xs">
          <input type="color" value={draft.colors[key]} className="size-8 shrink-0 cursor-pointer bg-transparent"
            onChange={event => setDraft({ ...draft, colors: { ...draft.colors, [key]: event.target.value } })} />
          <span>{t(editorColorLabels[key], englishColors[key])} <code className="text-muted-foreground">{draft.colors[key]}</code></span>
        </label>)}
      </div>
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => { setDraft(null); setError(''); }}>{t("ยกเลิก", "Cancel")}</Button>
        <Button onClick={() => save(draft, draft.id)} disabled={!draft.name.trim()}>บันทึกธีม</Button></div>
    </div>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </section>;
}
